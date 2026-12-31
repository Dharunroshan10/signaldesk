import { NextRequest, NextResponse } from "next/server";
import {
  handleFirebaseWebhook,
  handleStripeWebhook,
  handleSupabaseWebhook,
} from "@/lib/connectors";
import { processEventAndTriggerAutomations } from "@/lib/automations";
import { ensureDefaultConnectors, getDefaultWorkspace, prisma } from "@/lib/db";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ type: string }> }
) {
  try {
    const { type } = await context.params;
    const workspace = await getDefaultWorkspace();
    await ensureDefaultConnectors(workspace.id);

    const stamp = Date.now().toString(36);

    if (type === "supabase") {
      const payload = {
        type: "INSERT",
        table: "profiles",
        schema: "public",
        record: {
          id: `supa_test_${stamp}`,
          email: `supa.${stamp}@example.com`,
          full_name: "Priya Sundaram",
          plan: "pro",
          credits: 500,
        },
      };
      const result = await handleSupabaseWebhook(workspace, payload);
      return NextResponse.json({ ok: true, payload, result });
    }

    if (type === "firebase") {
      const payload = {
        eventType: "providers/firebase.auth/eventTypes/user.create",
        uid: `fb_test_${stamp}`,
        email: `fb.${stamp}@example.com`,
        displayName: "Daniel Brooks",
        customClaims: { plan: "free", credits: 25 },
      };
      const result = await handleFirebaseWebhook(workspace, payload);
      return NextResponse.json({ ok: true, payload, result });
    }

    if (type === "stripe") {
      const payload = {
        id: `evt_test_${stamp}`,
        type: "invoice.payment_failed",
        data: {
          object: {
            customer: "cus_test_elena",
            customer_email: "elena.rossi@example.com",
            amount_due: 4900,
            metadata: { userId: "usr_elena_04", plan: "pro" },
          },
        },
      };
      const result = await handleStripeWebhook(workspace, payload);
      return NextResponse.json({ ok: true, payload, result });
    }

    if (type === "custom_api") {
      const user = await prisma.endUser.upsert({
        where: {
          workspaceId_externalId: {
            workspaceId: workspace.id,
            externalId: `api_test_${stamp}`,
          },
        },
        create: {
          workspaceId: workspace.id,
          externalId: `api_test_${stamp}`,
          email: `api.${stamp}@example.com`,
          name: "API Test User",
          source: "api",
          plan: "free",
          credits: 0,
          tagsJson: JSON.stringify(["api"]),
          lastActiveAt: new Date(),
        },
        update: { lastActiveAt: new Date() },
      });
      await prisma.connector.update({
        where: { workspaceId_type: { workspaceId: workspace.id, type: "custom_api" } },
        data: { status: "connected", eventsReceived: { increment: 1 }, lastSyncedAt: new Date() },
      });
      const result = await processEventAndTriggerAutomations({
        workspace,
        endUser: user,
        externalUserId: user.externalId,
        source: "api",
        eventName: "credits.depleted",
        payload: { model: "video-gen-v2", remaining: 0 },
      });
      return NextResponse.json({ ok: true, result, user });
    }

    return NextResponse.json({ error: "Unknown connector type" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/connectors/[type]/test error:", err);
    return NextResponse.json({ error: "Failed to run test webhook" }, { status: 500 });
  }
}
