import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultWorkspace, prisma } from "@/lib/db";
import { evaluateSegment, type SegmentRule } from "@/lib/segments";

const previewSchema = z.object({
  matchType: z.enum(["all", "any"]).default("all"),
  rules: z
    .array(
      z.object({
        field: z.string().min(1),
        operator: z.string().min(1),
        value: z.string().default(""),
      })
    )
    .default([]),
});

export async function POST(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const body = await req.json();
    const parsed = previewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid preview rules", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const users = await prisma.endUser.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { updatedAt: "desc" },
    });

    const rules = parsed.data.rules as SegmentRule[];
    const matches = users.filter((u) =>
      evaluateSegment(u, parsed.data.matchType, rules)
    );

    return NextResponse.json({
      matchCount: matches.length,
      totalUsers: users.length,
      users: matches.slice(0, 20).map((u) => ({
        id: u.id,
        externalId: u.externalId,
        name: u.name,
        email: u.email,
        plan: u.plan,
        billingStatus: u.billingStatus,
        source: u.source,
        credits: u.credits,
        mrrCents: u.mrrCents,
      })),
    });
  } catch (err) {
    console.error("POST /api/segments/preview error:", err);
    return NextResponse.json({ error: "Failed to preview segment" }, { status: 500 });
  }
}
