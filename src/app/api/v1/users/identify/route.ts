import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { processEventAndTriggerAutomations } from "@/lib/automations";
import { ensureDefaultConnectors, getWorkspaceBySecretKey, prisma } from "@/lib/db";

const identifySchema = z.object({
  userId: z.string().min(1),
  email: z.string().email().optional().nullable(),
  name: z.string().optional().nullable(),
  plan: z.string().optional(),
  billingStatus: z.enum(["none", "trialing", "active", "past_due", "canceled"]).optional(),
  mrrCents: z.number().int().min(0).optional(),
  credits: z.number().int().optional().nullable(),
  tags: z.array(z.string()).optional(),
  attributes: z.record(z.unknown()).optional(),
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
    const parsed = identifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid identify payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const existing = await prisma.endUser.findUnique({
      where: {
        workspaceId_externalId: {
          workspaceId: workspace.id,
          externalId: d.userId,
        },
      },
    });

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
        email: d.email ?? null,
        name: d.name ?? null,
        source: "api",
        plan: d.plan ?? "free",
        billingStatus: d.billingStatus ?? "none",
        mrrCents: d.mrrCents ?? 0,
        credits: d.credits ?? null,
        tagsJson: JSON.stringify(d.tags ?? ["api"]),
        attributesJson: JSON.stringify(d.attributes ?? {}),
        lastActiveAt: new Date(),
      },
      update: {
        ...(d.email !== undefined ? { email: d.email } : {}),
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.plan !== undefined ? { plan: d.plan } : {}),
        ...(d.billingStatus !== undefined ? { billingStatus: d.billingStatus } : {}),
        ...(d.mrrCents !== undefined ? { mrrCents: d.mrrCents } : {}),
        ...(d.credits !== undefined ? { credits: d.credits } : {}),
        ...(d.tags !== undefined ? { tagsJson: JSON.stringify(d.tags) } : {}),
        ...(d.attributes !== undefined ? { attributesJson: JSON.stringify(d.attributes) } : {}),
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

    let triggeredCount = 0;
    if (!existing) {
      const res = await processEventAndTriggerAutomations({
        workspace,
        endUser: user,
        externalUserId: user.externalId,
        source: "api",
        eventName: "user.identified",
        payload: d as Record<string, unknown>,
      });
      triggeredCount = res.triggered.length;
    }

    return NextResponse.json({
      ok: true,
      action: existing ? "updated" : "created",
      userId: user.externalId,
      id: user.id,
      automationsTriggered: triggeredCount,
    });
  } catch (err) {
    console.error("POST /api/v1/users/identify error:", err);
    return NextResponse.json({ error: "Failed to identify user" }, { status: 500 });
  }
}
