import { NextRequest } from "next/server";
import { z } from "zod";
import { processEventAndTriggerAutomations } from "@/lib/automations";
import { corsJson, corsOptions } from "@/lib/cors";
import { ensureDefaultConnectors, getWorkspaceByPublicKey, prisma } from "@/lib/db";
import { parseAttributes, parseTags } from "@/lib/segments";

const identifySchema = z.object({
  publicKey: z.string().min(1),
  userId: z.string().min(1).max(160),
  email: z.string().email().optional().nullable().or(z.literal("")),
  name: z.string().max(120).optional().nullable(),
  plan: z.string().max(60).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  attributes: z.record(z.unknown()).optional(),
});

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = identifySchema.safeParse(body);
    if (!parsed.success) {
      return corsJson(
        { error: "Invalid identify payload", issues: parsed.error.issues },
        400
      );
    }

    const d = parsed.data;
    const workspace = await getWorkspaceByPublicKey(d.publicKey);
    if (!workspace) {
      return corsJson({ error: "Invalid publicKey" }, 401);
    }

    const existing = await prisma.endUser.findUnique({
      where: {
        workspaceId_externalId: {
          workspaceId: workspace.id,
          externalId: d.userId,
        },
      },
    });

    const mergedTags = Array.from(
      new Set([
        ...parseTags(existing?.tagsJson),
        "web",
        ...(d.tags ?? []).map((t) => t.trim()).filter(Boolean),
      ])
    );

    const mergedAttrs = {
      ...parseAttributes(existing?.attributesJson),
      ...(d.attributes ?? {}),
    };

    const cleanEmail = d.email && d.email.trim() ? d.email.trim() : undefined;

    const user = await prisma.endUser.upsert({
      where: {
        workspaceId_externalId: {
          workspaceId: workspace.id,
          externalId: d.userId,
        },
      },
      create: {
        workspaceId: workspace.id,
        externalId: d.userId,
        email: cleanEmail ?? null,
        name: d.name?.trim() || null,
        source: "web_sdk",
        plan: d.plan?.trim() || "free",
        billingStatus: "none",
        mrrCents: 0,
        tagsJson: JSON.stringify(mergedTags),
        attributesJson: JSON.stringify(mergedAttrs),
        lastActiveAt: new Date(),
      },
      update: {
        ...(cleanEmail !== undefined ? { email: cleanEmail } : {}),
        ...(d.name !== undefined && d.name?.trim() ? { name: d.name.trim() } : {}),
        ...(d.plan !== undefined && d.plan.trim() && existing?.source === "web_sdk"
          ? { plan: d.plan.trim() }
          : {}),
        tagsJson: JSON.stringify(mergedTags),
        attributesJson: JSON.stringify(mergedAttrs),
        lastActiveAt: new Date(),
      },
    });

    await ensureDefaultConnectors(workspace.id);
    await prisma.connector.update({
      where: { workspaceId_type: { workspaceId: workspace.id, type: "custom_api" } },
      data: {
        status: "connected",
        eventsReceived: { increment: 1 },
        lastSyncedAt: new Date(),
      },
    });

    let automationsTriggered = 0;
    if (!existing) {
      const res = await processEventAndTriggerAutomations({
        workspace,
        endUser: user,
        externalUserId: user.externalId,
        source: "web_sdk",
        eventName: "web.user_created",
        payload: {
          userId: user.externalId,
          email: user.email,
          name: user.name,
          plan: user.plan,
          attributes: mergedAttrs,
        },
      });
      automationsTriggered = res.triggered.length;
    }

    return corsJson({
      ok: true,
      action: existing ? "updated" : "created",
      userId: user.externalId,
      id: user.id,
      automationsTriggered,
    });
  } catch (err) {
    console.error("POST /api/v1/widget/identify error:", err);
    return corsJson({ error: "Failed to register web user" }, 500);
  }
}
