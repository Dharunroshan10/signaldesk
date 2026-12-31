import { NextRequest, NextResponse } from "next/server";
import { getDefaultWorkspace, prisma } from "@/lib/db";
import { parseJsonSafe } from "@/lib/segments";

export async function GET(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") ?? "notifications";
    const q = (searchParams.get("q") ?? "").trim().toLowerCase();

    if (type === "events") {
      const source = (searchParams.get("source") ?? "").trim();
      let events = await prisma.eventLog.findMany({
        where: {
          workspaceId: workspace.id,
          ...(source ? { source } : {}),
        },
        include: {
          endUser: { select: { id: true, name: true, email: true, externalId: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 150,
      });

      if (q) {
        events = events.filter((e) =>
          [e.eventName, e.source, e.externalUserId ?? "", e.payloadJson]
            .join(" ")
            .toLowerCase()
            .includes(q)
        );
      }

      return NextResponse.json({
        events: events.map((e) => ({
          ...e,
          payload: parseJsonSafe<Record<string, unknown>>(e.payloadJson, {}),
        })),
      });
    }

    const channel = (searchParams.get("channel") ?? "").trim();
    const status = (searchParams.get("status") ?? "").trim();

    let notifications = await prisma.notification.findMany({
      where: {
        workspaceId: workspace.id,
        ...(channel ? { channel } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        endUser: { select: { id: true, name: true, email: true, externalId: true, plan: true } },
        campaign: { select: { id: true, name: true, type: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 150,
    });

    if (q) {
      notifications = notifications.filter((n) =>
        [
          n.title,
          n.body,
          n.category,
          n.status,
          n.endUser.name ?? "",
          n.endUser.email ?? "",
          n.endUser.externalId,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q)
      );
    }

    return NextResponse.json({
      notifications: notifications.map((n) => ({
        ...n,
        metadata: parseJsonSafe<Record<string, unknown>>(n.metadataJson, {}),
      })),
    });
  } catch (err) {
    console.error("GET /api/logs error:", err);
    return NextResponse.json({ error: "Failed to load logs" }, { status: 500 });
  }
}
