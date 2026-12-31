import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultWorkspace, prisma } from "@/lib/db";
import { evaluateSegment, parseJsonSafe, type SegmentRule } from "@/lib/segments";

const ruleSchema = z.object({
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
});

const createSegmentSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
  matchType: z.enum(["all", "any"]).default("all"),
  rules: z.array(ruleSchema).default([]),
});

export async function GET() {
  try {
    const workspace = await getDefaultWorkspace();
    const [segments, users] = await Promise.all([
      prisma.segment.findMany({
        where: { workspaceId: workspace.id },
        orderBy: { createdAt: "desc" },
      }),
      prisma.endUser.findMany({ where: { workspaceId: workspace.id } }),
    ]);

    const enriched = segments.map((seg) => {
      const rules = parseJsonSafe<SegmentRule[]>(seg.rulesJson, []);
      const matchCount = users.filter((u) =>
        evaluateSegment(u, seg.matchType, rules)
      ).length;
      return {
        ...seg,
        rules,
        matchCount,
      };
    });

    return NextResponse.json({ segments: enriched, totalUsers: users.length });
  } catch (err) {
    console.error("GET /api/segments error:", err);
    return NextResponse.json({ error: "Failed to load segments" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const body = await req.json();
    const parsed = createSegmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid segment payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const segment = await prisma.segment.create({
      data: {
        workspaceId: workspace.id,
        name: parsed.data.name,
        description: parsed.data.description,
        matchType: parsed.data.matchType,
        rulesJson: JSON.stringify(parsed.data.rules),
      },
    });

    const users = await prisma.endUser.findMany({
      where: { workspaceId: workspace.id },
    });
    const matchCount = users.filter((u) =>
      evaluateSegment(u, segment.matchType, parsed.data.rules)
    ).length;

    return NextResponse.json(
      { segment: { ...segment, rules: parsed.data.rules, matchCount } },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/segments error:", err);
    return NextResponse.json({ error: "Failed to create segment" }, { status: 500 });
  }
}
