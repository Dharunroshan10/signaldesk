import { NextRequest } from "next/server";
import { z } from "zod";
import { corsJson, corsOptions } from "@/lib/cors";
import { getWorkspaceByPublicKey, prisma } from "@/lib/db";
import { emitBellEvent } from "@/lib/events-bus";

const schema = z.object({
  publicKey: z.string().min(1),
  userId: z.string().min(1),
});

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return corsJson({ error: "publicKey and userId are required" }, 400);
    }

    const workspace = await getWorkspaceByPublicKey(parsed.data.publicKey);
    if (!workspace) {
      return corsJson({ error: "Invalid publicKey" }, 401);
    }

    const user = await prisma.endUser.findUnique({
      where: {
        workspaceId_externalId: {
          workspaceId: workspace.id,
          externalId: parsed.data.userId,
        },
      },
    });
    if (!user) {
      return corsJson({ ok: true, updatedCount: 0, unreadCount: 0 });
    }

    const result = await prisma.notification.updateMany({
      where: {
        workspaceId: workspace.id,
        endUserId: user.id,
        channel: "in_app",
        status: "delivered",
      },
      data: {
        status: "read",
        readAt: new Date(),
      },
    });

    emitBellEvent(workspace.id, user.externalId, {
      type: "notifications.cleared",
      unreadCount: 0,
    });

    return corsJson({ ok: true, updatedCount: result.count, unreadCount: 0 });
  } catch (err) {
    console.error("POST /api/v1/widget/notifications/mark-all-read error:", err);
    return corsJson({ error: "Failed to mark notifications read" }, 500);
  }
}
