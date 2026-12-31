import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultWorkspace, prisma } from "@/lib/db";
import {
  dispatchNotifications,
  type NotificationCategory,
  type NotificationChannel,
} from "@/lib/dispatcher";
import { filterUsersBySegment, parseJsonSafe } from "@/lib/segments";

const createCampaignSchema = z.object({
  name: z.string().min(1).optional(),
  audienceType: z.enum(["all", "segment", "user"]).default("all"),
  segmentId: z.string().optional().nullable(),
  endUserId: z.string().optional().nullable(),
  channels: z.array(z.enum(["in_app", "email", "web_push"])).min(1),
  category: z.enum(["product", "billing", "system", "marketing"]).default("product"),
  title: z.string().min(1),
  body: z.string().min(1),
  actionUrl: z.string().optional().nullable(),
});

export async function GET() {
  try {
    const workspace = await getDefaultWorkspace();
    const campaigns = await prisma.campaign.findMany({
      where: { workspaceId: workspace.id },
      include: {
        segment: { select: { id: true, name: true } },
        automationRule: { select: { id: true, name: true, triggerEvent: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const campaignIds = campaigns.map((c) => c.id);
    const readRows =
      campaignIds.length > 0
        ? await prisma.notification.groupBy({
            by: ["campaignId"],
            where: {
              workspaceId: workspace.id,
              campaignId: { in: campaignIds },
              channel: "in_app",
              status: { in: ["read", "archived"] },
            },
            _count: { _all: true },
          })
        : [];
    const readMap = new Map(readRows.map((r) => [r.campaignId, r._count._all]));

    return NextResponse.json({
      campaigns: campaigns.map((c) => ({
        ...c,
        channels: parseJsonSafe<string[]>(c.channelsJson, ["in_app"]),
        readCount: readMap.get(c.id) ?? c.readCount,
      })),
    });
  } catch (err) {
    console.error("GET /api/campaigns error:", err);
    return NextResponse.json({ error: "Failed to load campaigns" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const body = await req.json();
    const parsed = createCampaignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid campaign payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    let recipients = [];
    let resolvedSegmentId: string | null = null;
    let campaignType: "broadcast" | "direct" = "broadcast";

    if (d.audienceType === "user") {
      if (!d.endUserId) {
        return NextResponse.json({ error: "endUserId is required" }, { status: 400 });
      }
      const u = await prisma.endUser.findFirst({
        where: {
          workspaceId: workspace.id,
          OR: [{ id: d.endUserId }, { externalId: d.endUserId }],
        },
      });
      if (!u) {
        return NextResponse.json({ error: "Recipient user not found" }, { status: 404 });
      }
      recipients = [u];
      campaignType = "direct";
    } else if (d.audienceType === "segment") {
      if (!d.segmentId) {
        return NextResponse.json({ error: "segmentId is required" }, { status: 400 });
      }
      const seg = await prisma.segment.findFirst({
        where: { id: d.segmentId, workspaceId: workspace.id },
      });
      if (!seg) {
        return NextResponse.json({ error: "Segment not found" }, { status: 404 });
      }
      resolvedSegmentId = seg.id;
      const allUsers = await prisma.endUser.findMany({
        where: { workspaceId: workspace.id },
      });
      recipients = filterUsersBySegment(allUsers, seg);
    } else {
      recipients = await prisma.endUser.findMany({
        where: { workspaceId: workspace.id },
      });
    }

    if (recipients.length === 0) {
      return NextResponse.json(
        { error: "No matching recipients found for this audience." },
        { status: 400 }
      );
    }

    const campaign = await prisma.campaign.create({
      data: {
        workspaceId: workspace.id,
        name: d.name?.trim() || d.title.trim(),
        type: campaignType,
        segmentId: resolvedSegmentId,
        channelsJson: JSON.stringify(d.channels),
        category: d.category,
        title: d.title,
        body: d.body,
        actionUrl: d.actionUrl || null,
        status: "sent",
      },
    });

    const summary = await dispatchNotifications({
      workspace,
      recipients,
      channels: d.channels as NotificationChannel[],
      category: d.category as NotificationCategory,
      title: d.title,
      body: d.body,
      actionUrl: d.actionUrl || null,
      campaignId: campaign.id,
    });

    const updated = await prisma.campaign.findUnique({ where: { id: campaign.id } });
    return NextResponse.json(
      {
        campaign: {
          ...updated,
          channels: d.channels,
        },
        summary,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/campaigns error:", err);
    return NextResponse.json({ error: "Failed to send campaign" }, { status: 500 });
  }
}
