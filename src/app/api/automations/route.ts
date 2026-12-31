import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultWorkspace, prisma } from "@/lib/db";
import { parseJsonSafe } from "@/lib/segments";

const createRuleSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
  enabled: z.boolean().default(true),
  triggerEvent: z.string().min(1),
  segmentId: z.string().optional().nullable(),
  channels: z.array(z.enum(["in_app", "email", "web_push"])).min(1),
  category: z.enum(["product", "billing", "system", "marketing"]).default("system"),
  titleTemplate: z.string().min(1),
  bodyTemplate: z.string().min(1),
  actionUrlTemplate: z.string().optional().nullable(),
});

export async function GET() {
  try {
    const workspace = await getDefaultWorkspace();
    const rules = await prisma.automationRule.findMany({
      where: { workspaceId: workspace.id },
      include: { segment: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      automations: rules.map((r) => ({
        ...r,
        channels: parseJsonSafe<string[]>(r.channelsJson, ["in_app"]),
      })),
    });
  } catch (err) {
    console.error("GET /api/automations error:", err);
    return NextResponse.json(
      { error: "Failed to load automations" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const body = await req.json();
    const parsed = createRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid automation payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }
    const d = parsed.data;
    const rule = await prisma.automationRule.create({
      data: {
        workspaceId: workspace.id,
        name: d.name,
        description: d.description,
        enabled: d.enabled,
        triggerEvent: d.triggerEvent.trim(),
        segmentId: d.segmentId || null,
        channelsJson: JSON.stringify(d.channels),
        category: d.category,
        titleTemplate: d.titleTemplate,
        bodyTemplate: d.bodyTemplate,
        actionUrlTemplate: d.actionUrlTemplate || null,
      },
      include: { segment: { select: { id: true, name: true } } },
    });
    return NextResponse.json(
      { automation: { ...rule, channels: d.channels } },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/automations error:", err);
    return NextResponse.json(
      { error: "Failed to create automation" },
      { status: 500 }
    );
  }
}
