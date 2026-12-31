import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { processEventAndTriggerAutomations } from "@/lib/automations";
import { getDefaultWorkspace, prisma } from "@/lib/db";

const testEventSchema = z.object({
  eventName: z.string().min(1),
  externalUserId: z.string().min(1),
  payload: z.record(z.unknown()).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const body = await req.json();
    const parsed = testEventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid test event payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const user = await prisma.endUser.findFirst({
      where: {
        workspaceId: workspace.id,
        OR: [
          { externalId: parsed.data.externalUserId },
          { id: parsed.data.externalUserId },
        ],
      },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const result = await processEventAndTriggerAutomations({
      workspace,
      endUser: user,
      externalUserId: user.externalId,
      source: "test",
      eventName: parsed.data.eventName.trim(),
      payload: parsed.data.payload ?? { simulated: true, triggeredAt: new Date().toISOString() },
    });

    return NextResponse.json({
      eventLogId: result.eventLogId,
      triggeredCount: result.triggered.length,
      triggered: result.triggered,
      user: { id: user.id, externalId: user.externalId, name: user.name },
    });
  } catch (err) {
    console.error("POST /api/automations/test-event error:", err);
    return NextResponse.json({ error: "Failed to fire test event" }, { status: 500 });
  }
}
