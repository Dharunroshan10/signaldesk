import { NextRequest } from "next/server";
import { corsJson, corsOptions } from "@/lib/cors";
import { getWorkspaceByPublicKey } from "@/lib/db";
import { ensureVapidKeys } from "@/lib/web-push";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const publicKey = searchParams.get("publicKey") ?? req.headers.get("x-public-key") ?? "";
    if (!publicKey) {
      return corsJson({ error: "publicKey is required" }, 400);
    }

    const workspace = await getWorkspaceByPublicKey(publicKey);
    if (!workspace) {
      return corsJson({ error: "Invalid publicKey" }, 401);
    }

    const vapid = await ensureVapidKeys(workspace);
    return corsJson({ vapidPublicKey: vapid.publicKey });
  } catch (err) {
    console.error("GET /api/v1/widget/push/vapid-key error:", err);
    return corsJson({ error: "Failed to load VAPID public key" }, 500);
  }
}
