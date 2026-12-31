import { NextRequest } from "next/server";
import { z } from "zod";
import { corsJson, corsOptions } from "@/lib/cors";
import { getWorkspaceByPublicKey, prisma } from "@/lib/db";

const unsubscribeSchema = z.object({
  publicKey: z.string().min(1),
  endpoint: z.string().url(),
});

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = unsubscribeSchema.safeParse(body);
    if (!parsed.success) {
      return corsJson({ error: "Invalid unsubscribe payload" }, 400);
    }

    const workspace = await getWorkspaceByPublicKey(parsed.data.publicKey);
    if (!workspace) {
      return corsJson({ error: "Invalid publicKey" }, 401);
    }

    await prisma.pushSubscription.deleteMany({
      where: {
        workspaceId: workspace.id,
        endpoint: parsed.data.endpoint,
      },
    });

    return corsJson({ ok: true });
  } catch (err) {
    console.error("POST /api/v1/widget/push/unsubscribe error:", err);
    return corsJson({ error: "Failed to unsubscribe device" }, 500);
  }
}
