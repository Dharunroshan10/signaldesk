import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultWorkspace, prisma } from "@/lib/db";
import { parseJsonSafe } from "@/lib/segments";

const patchRuleSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  enabled: z.boolean().optional(),
  triggerEvent: z.string().min(1).optional(),
  segmentId: z.string().optional().nullable(),
  channels: z.array(z.enum(["in_app", "email", "web_push"])).min(1).optional(),
  category: z.enum(["product", "billing", "system", "marketing"]).optional(),
  titleTemplate: z.string().min(1).optional(),
  bodyTemplate: z.string().min(1).optional(),
  actionUrlTemplate: z.string().optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const workspace = await getDefaultWorkspace();
    const existing = await prisma.automationRule.findFirst({
      where: { id, workspaceId: workspace.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Automation not found" }, { status: 404 });
    }
    const body = await req.json();
    const parsed = patchRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid automation update", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const updated = await prisma.automationRule.update({
      where: { id: existing.id },
      data: {
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.enabled !== undefined ? { enabled: d.enabled } : {}),
        ...(d.triggerEvent !== undefined ? { triggerEvent: d.triggerEvent.trim() } : {}),
        ...(d.segmentId !== undefined ? { segmentId: d.segmentId || null } : {}),
        ...(d.channels !== undefined ? { channelsJson: JSON.stringify(d.channels) } : {}),
        ...(d.category !== undefined ? { category: d.category } : {}),
        ...(d.titleTemplate !== undefined ? { titleTemplate: d.titleTemplate } : {}),
        ...(d.bodyTemplate !== undefined ? { bodyTemplate: d.bodyTemplate } : {}),
        ...(d.actionUrlTemplate !== undefined
          ? { actionUrlTemplate: d.actionUrlTemplate || null }
          : {}),
      },
      include: { segment: { select: { id: true, name: true } } },
    });

    return NextResponse.json({
      automation: {
        ...updated,
        channels: parseJsonSafe<string[]>(updated.channelsJson, ["in_app"]),
      },
    });
  } catch (err) {
    console.error("PATCH /api/automations/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update automation" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const workspace = await getDefaultWorkspace();
    const existing = await prisma.automationRule.findFirst({
      where: { id, workspaceId: workspace.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Automation not found" }, { status: 404 });
    }
    await prisma.automationRule.delete({ where: { id: existing.id } });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("DELETE /api/automations/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to delete automation" },
      { status: 500 }
    );
  }
}
