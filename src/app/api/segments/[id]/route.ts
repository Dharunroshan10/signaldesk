import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultWorkspace, prisma } from "@/lib/db";
import { evaluateSegment, parseJsonSafe, type SegmentRule } from "@/lib/segments";

const patchSegmentSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  matchType: z.enum(["all", "any"]).optional(),
  rules: z
    .array(
      z.object({
        field: z.string().min(1),
        operator: z.enum([
          "equals",
          "not_equals",
          "contains",
          "gt",
          "gte",
          "lt",
          "lte",
          "in",
          "has_tag",
          "not_has_tag",
          "exists",
        ]),
        value: z.string().default(""),
      })
    )
    .optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const workspace = await getDefaultWorkspace();
    const segment = await prisma.segment.findFirst({
      where: { id, workspaceId: workspace.id },
    });
    if (!segment) {
      return NextResponse.json({ error: "Segment not found" }, { status: 404 });
    }
    const users = await prisma.endUser.findMany({ where: { workspaceId: workspace.id } });
    const rules = parseJsonSafe<SegmentRule[]>(segment.rulesJson, []);
    const matched = users.filter((u) => evaluateSegment(u, segment.matchType, rules));
    return NextResponse.json({
      segment: { ...segment, rules, matchCount: matched.length },
      users: matched,
    });
  } catch (err) {
    console.error("GET /api/segments/[id] error:", err);
    return NextResponse.json({ error: "Failed to load segment" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const workspace = await getDefaultWorkspace();
    const existing = await prisma.segment.findFirst({
      where: { id, workspaceId: workspace.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Segment not found" }, { status: 404 });
    }
    const body = await req.json();
    const parsed = patchSegmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid segment update", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const updated = await prisma.segment.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description }
          : {}),
        ...(parsed.data.matchType !== undefined
          ? { matchType: parsed.data.matchType }
          : {}),
        ...(parsed.data.rules !== undefined
          ? { rulesJson: JSON.stringify(parsed.data.rules) }
          : {}),
      },
    });
    return NextResponse.json({
      segment: {
        ...updated,
        rules: parseJsonSafe<SegmentRule[]>(updated.rulesJson, []),
      },
    });
  } catch (err) {
    console.error("PATCH /api/segments/[id] error:", err);
    return NextResponse.json({ error: "Failed to update segment" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const workspace = await getDefaultWorkspace();
    const existing = await prisma.segment.findFirst({
      where: { id, workspaceId: workspace.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Segment not found" }, { status: 404 });
    }
    await prisma.segment.delete({ where: { id: existing.id } });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("DELETE /api/segments/[id] error:", err);
    return NextResponse.json({ error: "Failed to delete segment" }, { status: 500 });
  }
}
