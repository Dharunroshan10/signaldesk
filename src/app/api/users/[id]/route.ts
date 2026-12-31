import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultWorkspace, prisma } from "@/lib/db";
import { parseJsonSafe } from "@/lib/segments";

const patchUserSchema = z.object({
  email: z.string().email().optional().nullable().or(z.literal("")),
  name: z.string().optional().nullable(),
  plan: z.string().optional(),
  billingStatus: z.enum(["none", "trialing", "active", "past_due", "canceled"]).optional(),
  mrrCents: z.number().int().min(0).optional(),
  credits: z.number().int().optional().nullable(),
  tags: z.array(z.string()).optional(),
  attributes: z.record(z.unknown()).optional(),
  preferences: z
    .object({
      inApp: z.boolean(),
      email: z.boolean(),
      webPush: z.boolean().default(true),
      categories: z.object({
        product: z.boolean(),
        billing: z.boolean(),
        system: z.boolean(),
        marketing: z.boolean(),
      }),
    })
    .optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const workspace = await getDefaultWorkspace();
    const user = await prisma.endUser.findFirst({
      where: { id, workspaceId: workspace.id },
      include: {
        notifications: {
          orderBy: { createdAt: "desc" },
          take: 30,
        },
        eventLogs: {
          orderBy: { createdAt: "desc" },
          take: 20,
        },
      },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    return NextResponse.json({
      user: {
        ...user,
        tags: parseJsonSafe<string[]>(user.tagsJson, []),
        attributes: parseJsonSafe<Record<string, unknown>>(user.attributesJson, {}),
        preferences: parseJsonSafe(user.preferencesJson, {
          inApp: true,
          email: true,
          webPush: true,
          categories: { product: true, billing: true, system: true, marketing: true },
        }),
      },
    });
  } catch (err) {
    console.error("GET /api/users/[id] error:", err);
    return NextResponse.json({ error: "Failed to load user" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const workspace = await getDefaultWorkspace();
    const existing = await prisma.endUser.findFirst({
      where: { id, workspaceId: workspace.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = patchUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const updated = await prisma.endUser.update({
      where: { id: existing.id },
      data: {
        ...(d.email !== undefined ? { email: d.email || null } : {}),
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.plan !== undefined ? { plan: d.plan } : {}),
        ...(d.billingStatus !== undefined ? { billingStatus: d.billingStatus } : {}),
        ...(d.mrrCents !== undefined ? { mrrCents: d.mrrCents } : {}),
        ...(d.credits !== undefined ? { credits: d.credits } : {}),
        ...(d.tags !== undefined ? { tagsJson: JSON.stringify(d.tags) } : {}),
        ...(d.attributes !== undefined ? { attributesJson: JSON.stringify(d.attributes) } : {}),
        ...(d.preferences !== undefined
          ? { preferencesJson: JSON.stringify(d.preferences) }
          : {}),
      },
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    console.error("PATCH /api/users/[id] error:", err);
    return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const workspace = await getDefaultWorkspace();
    const existing = await prisma.endUser.findFirst({
      where: { id, workspaceId: workspace.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    await prisma.endUser.delete({ where: { id: existing.id } });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("DELETE /api/users/[id] error:", err);
    return NextResponse.json({ error: "Failed to delete user" }, { status: 500 });
  }
}
