import { NextResponse } from "next/server";
import { ensureDefaultConnectors, getDefaultWorkspace, prisma } from "@/lib/db";

export async function GET() {
  try {
    const workspace = await getDefaultWorkspace();
    await ensureDefaultConnectors(workspace.id);

    const [
      totalUsers,
      paidUsers,
      mrrAgg,
      activeAutomations,
      connectors,
      notificationsByStatus,
      notificationsByChannel,
      recentNotifications,
      recentEvents,
    ] = await Promise.all([
      prisma.endUser.count({ where: { workspaceId: workspace.id } }),
      prisma.endUser.count({
        where: {
          workspaceId: workspace.id,
          billingStatus: "active",
          mrrCents: { gt: 0 },
        },
      }),
      prisma.endUser.aggregate({
        where: { workspaceId: workspace.id, billingStatus: "active" },
        _sum: { mrrCents: true },
      }),
      prisma.automationRule.count({
        where: { workspaceId: workspace.id, enabled: true },
      }),
      prisma.connector.findMany({
        where: { workspaceId: workspace.id },
        orderBy: { name: "asc" },
      }),
      prisma.notification.groupBy({
        by: ["status"],
        where: { workspaceId: workspace.id },
        _count: { _all: true },
      }),
      prisma.notification.groupBy({
        by: ["channel"],
        where: { workspaceId: workspace.id },
        _count: { _all: true },
      }),
      prisma.notification.findMany({
        where: { workspaceId: workspace.id },
        include: {
          endUser: { select: { id: true, name: true, email: true, externalId: true, plan: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.eventLog.findMany({
        where: { workspaceId: workspace.id },
        include: {
          endUser: { select: { id: true, name: true, email: true, externalId: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const row of notificationsByStatus) {
      statusCounts[row.status] = row._count._all;
    }

    const totalNotifications = Object.values(statusCounts).reduce((a, b) => a + b, 0);
    const deliveredTotal =
      (statusCounts.delivered ?? 0) +
      (statusCounts.read ?? 0) +
      (statusCounts.archived ?? 0) +
      (statusCounts.sandbox_captured ?? 0);
    const inAppDelivered = notificationsByChannel.find((c) => c.channel === "in_app")?._count._all ?? 0;
    const emailDelivered = notificationsByChannel.find((c) => c.channel === "email")?._count._all ?? 0;
    const pushDelivered = notificationsByChannel.find((c) => c.channel === "web_push")?._count._all ?? 0;

    const inAppReadCount = await prisma.notification.count({
      where: {
        workspaceId: workspace.id,
        channel: "in_app",
        status: { in: ["read", "archived"] },
      },
    });
    const inAppTotal = await prisma.notification.count({
      where: {
        workspaceId: workspace.id,
        channel: "in_app",
        status: { in: ["delivered", "read", "archived"] },
      },
    });
    const readRate =
      inAppTotal > 0 ? Math.round((inAppReadCount / inAppTotal) * 100) : 0;

    return NextResponse.json({
      workspace: {
        id: workspace.id,
        name: workspace.name,
        emailProvider: workspace.emailProvider,
      },
      metrics: {
        totalUsers,
        paidUsers,
        mrrCents: mrrAgg._sum.mrrCents ?? 0,
        totalNotifications,
        deliveredTotal,
        readCount: inAppReadCount,
        readRate,
        failedCount: statusCounts.failed ?? 0,
        skippedCount: statusCounts.skipped_preference ?? 0,
        activeAutomations,
        connectedSources: connectors.filter((c) => c.status === "connected").length,
      },
      channels: {
        in_app: inAppDelivered,
        email: emailDelivered,
        web_push: pushDelivered,
      },
      connectors,
      recentNotifications,
      recentEvents,
    });
  } catch (err) {
    console.error("overview error:", err);
    return NextResponse.json(
      { error: "Failed to load dashboard overview" },
      { status: 500 }
    );
  }
}
