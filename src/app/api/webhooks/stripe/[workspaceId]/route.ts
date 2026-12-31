import { NextRequest, NextResponse } from "next/server";
import { handleStripeWebhook } from "@/lib/connectors";
import { safeEqual, verifyStripeSignature } from "@/lib/crypto";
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
    const stripeSig = req.headers.get("stripe-signature");
    const secretHeader = req.headers.get("x-webhook-secret");

    if (stripeSig && !verifyStripeSignature(rawBody, stripeSig, workspace.webhookSecret)) {
      return NextResponse.json({ error: "Invalid Stripe signature" }, { status: 401 });
    }
    if (secretHeader && !safeEqual(secretHeader, workspace.webhookSecret)) {
      return NextResponse.json({ error: "Invalid webhook secret" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody || "{}") as Record<string, unknown>;
    const result = await handleStripeWebhook(workspace, payload);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("stripe webhook error:", err);
    return NextResponse.json({ error: "Invalid Stripe webhook payload" }, { status: 400 });
  }
}
