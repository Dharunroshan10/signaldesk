import { NextRequest } from "next/server";
import { corsJson, corsOptions } from "@/lib/cors";
import { getWorkspaceByPublicKey, prisma } from "@/lib/db";
import { parsePreferences } from "@/lib/preferences";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const publicKey = searchParams.get("publicKey") ?? req.headers.get("x-public-key") ?? "";
    const userId = searchParams.get("userId") ?? "";

    if (!publicKey || !userId) {
      return corsJson({ error: "publicKey and userId are required" }, 400);
    }

    const workspace = await getWorkspaceByPublicKey(publicKey);
    if (!workspace) {
      return corsJson({ error: "Invalid publicKey" }, 401);
    }

    const user = await prisma.endUser.findUnique({
      where: {
        workspaceId_externalId: { workspaceId: workspace.id, externalId: userId },
      },
    });

    if (!user) {
      return corsJson({
        notifications: [],
        unreadCount: 0,
        preferences: parsePreferences(null),
      });
    }

    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: {
          workspaceId: workspace.id,
          endUserId: user.id,
          channel: "in_app",
          status: { in: ["delivered", "read"] },
        },
        select: {
          id: true,
          channel: true,
          category: true,
          title: true,
          body: true,
          actionUrl: true,
          status: true,
          readAt: true,
          archivedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.notification.count({
        where: {
          workspaceId: workspace.id,
          endUserId: user.id,
          channel: "in_app",
          status: "delivered",
        },
      }),
    ]);

    return corsJson({
      user: {
        externalId: user.externalId,
        name: user.name,
        email: user.email,
        plan: user.plan,
        billingStatus: user.billingStatus,
      },
      notifications,
      unreadCount,
      preferences: parsePreferences(user.preferencesJson),
    });
  } catch (err) {
    console.error("GET /api/v1/widget/notifications error:", err);
    return corsJson({ error: "Failed to load notifications" }, 500);
  }
}
