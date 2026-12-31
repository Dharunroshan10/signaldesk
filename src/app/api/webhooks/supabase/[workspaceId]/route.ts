import { NextRequest, NextResponse } from "next/server";
import { handleSupabaseWebhook } from "@/lib/connectors";
import { safeEqual, verifyHmacSignature } from "@/lib/crypto";
import { getWorkspaceById } from "@/lib/db";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ workspaceId: string }> }
) {
  try {
    const { workspaceId } = await context.params;
    const workspace = await getWorkspaceById(workspaceId);
    if (!workspace) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    const rawBody = await req.text();
    const secretHeader = req.headers.get("x-webhook-secret");
    const sigHeader = req.headers.get("x-signaldesk-signature");

    if (secretHeader && !safeEqual(secretHeader, workspace.webhookSecret)) {
      return NextResponse.json({ error: "Invalid webhook secret" }, { status: 401 });
    }
    if (sigHeader && !verifyHmacSignature(rawBody, sigHeader, workspace.webhookSecret)) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody || "{}") as Record<string, unknown>;
    const result = await handleSupabaseWebhook(workspace, payload);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("supabase webhook error:", err);
    return NextResponse.json({ error: "Invalid Supabase webhook payload" }, { status: 400 });
  }
}
