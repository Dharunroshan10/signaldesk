import { describe, expect, it } from "vitest";

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";

describe("SignalDesk API E2E", () => {
  let workspaceId = "";
  let publicKey = "";
  let secretKey = "";
  let webhookSecret = "";
  let createdSegmentId = "";
  const runId = Date.now().toString(36);
  const supaUserId = `e2e_supa_${runId}`;
  const fbUserId = `e2e_fb_${runId}`;
  const apiUserId = `e2e_api_${runId}`;

  it("loads overview and settings with keys", async () => {
    const ov = await fetch(`${BASE}/api/dashboard/overview`);
    expect(ov.status).toBe(200);
    const ovJson = await ov.json();
    expect(ovJson.metrics.totalUsers).toBeGreaterThanOrEqual(8);

    const st = await fetch(`${BASE}/api/settings`);
    expect(st.status).toBe(200);
    const stJson = await st.json();
    workspaceId = stJson.workspace.id;
    publicKey = stJson.workspace.publicKey;
    secretKey = stJson.workspace.secretKey;
    webhookSecret = stJson.workspace.webhookSecret;
    expect(publicKey.startsWith("pk_live_")).toBe(true);
    expect(secretKey.startsWith("sk_live_")).toBe(true);
  });

  it("ingests Supabase webhook and triggers welcome automation", async () => {
    const res = await fetch(`${BASE}/api/webhooks/supabase/${workspaceId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-secret": webhookSecret,
      },
      body: JSON.stringify({
        type: "INSERT",
        table: "profiles",
        record: {
          id: supaUserId,
          email: `${supaUserId}@example.com`,
          full_name: "Ananya Rao",
          plan: "pro",
          credits: 300,
        },
      }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.action).toBe("created");
    expect(json.eventName).toBe("supabase.user_created");
    expect(json.triggered.length).toBeGreaterThanOrEqual(1);
  });

  it("ingests Firebase webhook", async () => {
    const res = await fetch(`${BASE}/api/webhooks/firebase/${workspaceId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-secret": webhookSecret,
      },
      body: JSON.stringify({
        eventType: "auth.user.created",
        uid: fbUserId,
        email: `${fbUserId}@example.com`,
        displayName: "Vikram Dev",
        customClaims: { plan: "free", credits: 0 },
      }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.action).toBe("created");
  });

  it("updates billing status via Stripe invoice.payment_failed webhook", async () => {
    const res = await fetch(`${BASE}/api/webhooks/stripe/${workspaceId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-secret": webhookSecret,
      },
      body: JSON.stringify({
        type: "invoice.payment_failed",
        data: {
          object: {
            customer_email: `${supaUserId}@example.com`,
            amount_due: 4900,
            metadata: { userId: supaUserId, plan: "pro" },
          },
        },
      }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.eventName).toBe("stripe.payment_failed");
    expect(json.user.billingStatus).toBe("past_due");
  });

  it("rejects bad secret key and allows valid REST API v1 calls", async () => {
    const bad = await fetch(`${BASE}/api/v1/users/identify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer sk_live_wrong",
      },
      body: JSON.stringify({ userId: apiUserId }),
    });
    expect(bad.status).toBe(401);

    const ok = await fetch(`${BASE}/api/v1/users/identify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secretKey}`,
      },
      body: JSON.stringify({
        userId: apiUserId,
        email: `${apiUserId}@example.com`,
        name: "API OptOut User",
        plan: "enterprise",
        billingStatus: "active",
        mrrCents: 19900,
        tags: [`tag_${runId}`],
      }),
    });
    expect(ok.status).toBe(200);

    const prefRes = await fetch(`${BASE}/api/v1/widget/preferences`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        publicKey,
        userId: apiUserId,
        preferences: {
          inApp: true,
          email: false,
          categories: { product: true, billing: true, system: true, marketing: true },
        },
      }),
    });
    expect(prefRes.status).toBe(200);
  });

  it("previews segment, creates segment, dispatches campaign respecting preferences", async () => {
    const rules = [{ field: "tag", operator: "has_tag", value: `tag_${runId}` }];
    const preview = await fetch(`${BASE}/api/segments/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matchType: "all", rules }),
    });
    expect(preview.status).toBe(200);
    const pJson = await preview.json();
    expect(pJson.matchCount).toBe(1);

    const createSeg = await fetch(`${BASE}/api/segments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: `E2E ${runId}`, matchType: "all", rules }),
    });
    expect(createSeg.status).toBe(201);
    const segJson = await createSeg.json();
    createdSegmentId = segJson.segment.id;

    const sendCamp = await fetch(`${BASE}/api/campaigns`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `E2E Broadcast ${runId}`,
        audienceType: "segment",
        segmentId: createdSegmentId,
        channels: ["in_app", "email"],
        category: "product",
        title: "Hello {{name}}",
        body: "Plan is {{plan}}",
      }),
    });
    expect(sendCamp.status).toBe(201);
    const campJson = await sendCamp.json();
    expect(campJson.summary.recipientCount).toBe(1);
    expect(campJson.summary.deliveredCount).toBe(1); // in_app delivered
    expect(campJson.summary.skippedCount).toBe(1); // email muted
  });

  it("serves widget notifications, marks read, and serves bell.js SDK", async () => {
    const listRes = await fetch(
      `${BASE}/api/v1/widget/notifications?publicKey=${encodeURIComponent(
        publicKey
      )}&userId=${encodeURIComponent(apiUserId)}`
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.unreadCount).toBe(1);
    expect(listJson.notifications[0].title).toBe("Hello API OptOut User");
    expect(listJson.notifications[0].body).toBe("Plan is enterprise");

    const notifId = listJson.notifications[0].id;
    const readRes = await fetch(`${BASE}/api/v1/widget/notifications/${notifId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicKey, userId: apiUserId, status: "read" }),
    });
    expect(readRes.status).toBe(200);
    const readJson = await readRes.json();
    expect(readJson.unreadCount).toBe(0);

    const sdkRes = await fetch(`${BASE}/api/sdk/bell.js`);
    expect(sdkRes.status).toBe(200);
    const sdkText = await sdkRes.text();
    expect(sdkText).toContain("SignalDeskBell");
  });

  it("cleans up E2E test records", async () => {
    if (createdSegmentId) {
      await fetch(`${BASE}/api/segments/${createdSegmentId}`, { method: "DELETE" });
    }
    const uRes = await fetch(`${BASE}/api/users?q=${encodeURIComponent(runId)}`);
    const uJson = await uRes.json();
    for (const u of uJson.users ?? []) {
      await fetch(`${BASE}/api/users/${u.id}`, { method: "DELETE" });
    }
  });
});
