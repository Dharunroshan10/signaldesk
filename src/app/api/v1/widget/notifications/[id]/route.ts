import { NextRequest } from "next/server";
import { z } from "zod";
import { corsJson, corsOptions } from "@/lib/cors";
import { getWorkspaceByPublicKey, prisma } from "@/lib/db";
import { emitBellEvent } from "@/lib/events-bus";

const patchSchema = z.object({
  publicKey: z.string().min(1),
  userId: z.string().min(1),
  status: z.enum(["read", "delivered", "archived"]),
});

export async function OPTIONS() {
  return corsOptions();
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return corsJson({ error: "Invalid widget update payload" }, 400);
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
      return corsJson({ error: "User not found" }, 404);
    }

    const notif = await prisma.notification.findFirst({
      where: {
        id,
        workspaceId: workspace.id,
        endUserId: user.id,
        channel: "in_app",
      },
    });
    if (!notif) {
      return corsJson({ error: "Notification not found" }, 404);
    }

    const updated = await prisma.notification.update({
      where: { id: notif.id },
      data: {
        status: parsed.data.status,
        ...(parsed.data.status === "read" ? { readAt: new Date() } : {}),
        ...(parsed.data.status === "delivered" ? { readAt: null } : {}),
        ...(parsed.data.status === "archived"
          ? { archivedAt: new Date(), readAt: notif.readAt ?? new Date() }
          : {}),
      },
    });

    const unreadCount = await prisma.notification.count({
      where: {
        workspaceId: workspace.id,
        endUserId: user.id,
        channel: "in_app",
        status: "delivered",
      },
    });

    emitBellEvent(workspace.id, user.externalId, {
      type: "notification.updated",
      notificationId: updated.id,
      status: updated.status,
      unreadCount,
    });

    return corsJson({ ok: true, notification: updated, unreadCount });
  } catch (err) {
    console.error("PATCH /api/v1/widget/notifications/[id] error:", err);
    return corsJson({ error: "Failed to update notification" }, 500);
  }
}
