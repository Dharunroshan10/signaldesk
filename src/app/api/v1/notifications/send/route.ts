import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getWorkspaceBySecretKey, prisma } from "@/lib/db";
import {
  dispatchNotifications,
  type NotificationCategory,
  type NotificationChannel,
} from "@/lib/dispatcher";
import { filterUsersBySegment } from "@/lib/segments";

const sendSchema = z.object({
  userId: z.string().optional(),
  segmentId: z.string().optional(),
  channels: z.array(z.enum(["in_app", "email", "web_push"])).min(1).default(["in_app"]),
  category: z.enum(["product", "billing", "system", "marketing"]).default("product"),
  title: z.string().min(1),
  body: z.string().min(1),
  actionUrl: z.string().optional().nullable(),
  data: z.record(z.unknown()).optional(),
});

function extractBearer(req: NextRequest): string {
  const auth = req.headers.get("authorization") ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return req.headers.get("x-api-key")?.trim() ?? "";
}

export async function POST(req: NextRequest) {
  try {
    const key = extractBearer(req);
    const workspace = await getWorkspaceBySecretKey(key);
    if (!workspace) {
      return NextResponse.json({ error: "Invalid or missing secret API key" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = sendSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid send payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (!d.userId && !d.segmentId) {
      return NextResponse.json(
        { error: "Provide either userId or segmentId" },
        { status: 400 }
      );
    }

    let recipients = [];
    if (d.userId) {
      const u = await prisma.endUser.findUnique({
        where: {
          workspaceId_externalId: {
            workspaceId: workspace.id,
            externalId: d.userId,
          },
        },
      });
      if (!u) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      recipients = [u];
    } else {
      const seg = await prisma.segment.findFirst({
        where: { id: d.segmentId, workspaceId: workspace.id },
      });
      if (!seg) {
        return NextResponse.json({ error: "Segment not found" }, { status: 404 });
      }
      const allUsers = await prisma.endUser.findMany({
        where: { workspaceId: workspace.id },
      });
      recipients = filterUsersBySegment(allUsers, seg);
    }

    const campaign = await prisma.campaign.create({
      data: {
        workspaceId: workspace.id,
        name: d.title,
        type: d.userId ? "direct" : "broadcast",
        segmentId: d.segmentId ?? null,
        channelsJson: JSON.stringify(d.channels),
        category: d.category,
        title: d.title,
        body: d.body,
        actionUrl: d.actionUrl ?? null,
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
      actionUrl: d.actionUrl ?? null,
      campaignId: campaign.id,
      eventContext: d.data,
    });

    return NextResponse.json({ ok: true, campaignId: campaign.id, summary });
  } catch (err) {
    console.error("POST /api/v1/notifications/send error:", err);
    return NextResponse.json({ error: "Failed to send notification" }, { status: 500 });
  }
}
