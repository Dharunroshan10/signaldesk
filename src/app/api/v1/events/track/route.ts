import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { processEventAndTriggerAutomations } from "@/lib/automations";
import { ensureDefaultConnectors, getWorkspaceBySecretKey, prisma } from "@/lib/db";

const trackSchema = z.object({
  userId: z.string().min(1),
  event: z.string().min(1),
  properties: z.record(z.unknown()).optional(),
});

function extractBearer(req: NextRequest): string {
  const auth = req.headers.get("authorization") ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return req.headers.get("x-api-key")?.trim() ?? "";
}

export async function POST(req: NextRequest) {
  try {
    const key = extractBearer(req);
    const workspace = await getWorkspaceBySecretKey(key);
    if (!workspace) {
      return NextResponse.json({ error: "Invalid or missing secret API key" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = trackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid track payload", issues: parsed.error.issues },
        { status: 400 }
      );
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

    const user = await prisma.endUser.findUnique({
      where: {
        workspaceId_externalId: {
          workspaceId: workspace.id,
          externalId: parsed.data.userId,
        },
      },
    });
    if (user) {
      await prisma.endUser.update({
        where: { id: user.id },
        data: { lastActiveAt: new Date() },
      });
    }

    const result = await processEventAndTriggerAutomations({
      workspace,
      endUser: user,
      externalUserId: parsed.data.userId,
      source: "api",
      eventName: parsed.data.event.trim(),
      payload: parsed.data.properties ?? {},
    });

    return NextResponse.json({
      ok: true,
      eventLogId: result.eventLogId,
      automationsTriggered: result.triggered.length,
      triggered: result.triggered,
    });
  } catch (err) {
    console.error("POST /api/v1/events/track error:", err);
    return NextResponse.json({ error: "Failed to track event" }, { status: 500 });
  }
}
