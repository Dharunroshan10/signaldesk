import { NextRequest } from "next/server";
import { z } from "zod";
import { processEventAndTriggerAutomations } from "@/lib/automations";
import { corsJson, corsOptions } from "@/lib/cors";
import { ensureDefaultConnectors, getWorkspaceByPublicKey, prisma } from "@/lib/db";

const trackSchema = z.object({
  publicKey: z.string().min(1),
  userId: z.string().min(1).max(160),
  event: z.string().min(1).max(120),
  properties: z.record(z.unknown()).optional(),
});

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = trackSchema.safeParse(body);
    if (!parsed.success) {
      return corsJson(
        { error: "Invalid track payload", issues: parsed.error.issues },
        400
      );
    }

    const d = parsed.data;
    const workspace = await getWorkspaceByPublicKey(d.publicKey);
    if (!workspace) {
      return corsJson({ error: "Invalid publicKey" }, 401);
    }

    await ensureDefaultConnectors(workspace.id);
    await prisma.connector.update({
      where: { workspaceId_type: { workspaceId: workspace.id, type: "custom_api" } },
      data: {
        status: "connected",
        eventsReceived: { increment: 1 },
        lastSyncedAt: new Date(),
      },
    });

    let user = await prisma.endUser.findUnique({
      where: {
        workspaceId_externalId: {
          workspaceId: workspace.id,
          externalId: d.userId,
        },
      },
    });

    if (!user) {
      user = await prisma.endUser.create({
        data: {
          workspaceId: workspace.id,
          externalId: d.userId,
          source: "web_sdk",
          plan: "free",
          billingStatus: "none",
          tagsJson: JSON.stringify(["web"]),
          lastActiveAt: new Date(),
        },
      });
    } else {
      await prisma.endUser.update({
        where: { id: user.id },
        data: { lastActiveAt: new Date() },
      });
    }

    const res = await processEventAndTriggerAutomations({
      workspace,
      endUser: user,
      externalUserId: user.externalId,
      source: "web_sdk",
      eventName: d.event.trim(),
      payload: d.properties ?? {},
    });

    return corsJson({
      ok: true,
      eventLogId: res.eventLogId,
      automationsTriggered: res.triggered.length,
      triggered: res.triggered,
    });
  } catch (err) {
    console.error("POST /api/v1/widget/track error:", err);
    return corsJson({ error: "Failed to track event" }, 500);
  }
}
