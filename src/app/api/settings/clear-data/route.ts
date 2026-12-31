import { NextResponse } from "next/server";
import { ensureDefaultConnectors, getDefaultWorkspace, prisma } from "@/lib/db";

export async function POST() {
  try {
    const workspace = await getDefaultWorkspace();

    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { workspaceId: workspace.id } }),
      prisma.campaign.deleteMany({ where: { workspaceId: workspace.id } }),
      prisma.automationRule.deleteMany({ where: { workspaceId: workspace.id } }),
      prisma.eventLog.deleteMany({ where: { workspaceId: workspace.id } }),
      prisma.segment.deleteMany({ where: { workspaceId: workspace.id } }),
      prisma.endUser.deleteMany({ where: { workspaceId: workspace.id } }),
    ]);

    await ensureDefaultConnectors(workspace.id);
    await prisma.connector.updateMany({
      where: { workspaceId: workspace.id },
      data: {
        status: "not_configured",
        eventsReceived: 0,
        lastSyncedAt: null,
      },
    });

    return NextResponse.json({
      ok: true,
      workspaceId: workspace.id,
      cleared: true,
    });
  } catch (err) {
    console.error("POST /api/settings/clear-data error:", err);
    return NextResponse.json({ error: "Failed to clear data" }, { status: 500 });
  }
}
