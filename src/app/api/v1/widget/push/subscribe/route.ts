import { NextRequest } from "next/server";
import { z } from "zod";
import { corsJson, corsOptions } from "@/lib/cors";
import { getWorkspaceByPublicKey, prisma } from "@/lib/db";

const subscribeSchema = z.object({
  publicKey: z.string().min(1),
  userId: z.string().min(1).max(160),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }),
});

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      return corsJson(
        { error: "Invalid push subscription payload", issues: parsed.error.issues },
        400
      );
    }

    const d = parsed.data;
    const workspace = await getWorkspaceByPublicKey(d.publicKey);
    if (!workspace) {
      return corsJson({ error: "Invalid publicKey" }, 401);
    }

    let user = await prisma.endUser.findUnique({
      where: {
        workspaceId_externalId: {
          workspaceId: workspace.id,
          externalId: d.userId,
        },
      },
    });

    if (!user) {
      user = await prisma.endUser.create({
        data: {
          workspaceId: workspace.id,
          externalId: d.userId,
          source: "web_sdk",
          plan: "free",
          billingStatus: "none",
          tagsJson: JSON.stringify(["web", "push"]),
          lastActiveAt: new Date(),
        },
      });
    }

    const userAgent = req.headers.get("user-agent") ?? null;

    const saved = await prisma.pushSubscription.upsert({
      where: { endpoint: d.subscription.endpoint },
      create: {
        workspaceId: workspace.id,
        endUserId: user.id,
        endpoint: d.subscription.endpoint,
        p256dh: d.subscription.keys.p256dh,
        auth: d.subscription.keys.auth,
        userAgent,
      },
      update: {
        workspaceId: workspace.id,
        endUserId: user.id,
        p256dh: d.subscription.keys.p256dh,
        auth: d.subscription.keys.auth,
        userAgent,
      },
    });

    return corsJson({
      ok: true,
      subscriptionId: saved.id,
      userId: user.externalId,
    });
  } catch (err) {
    console.error("POST /api/v1/widget/push/subscribe error:", err);
    return corsJson({ error: "Failed to save push subscription" }, 500);
  }
}
