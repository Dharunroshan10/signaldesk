"use client";

import { Play } from "lucide-react";
import { useEffect, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { formatRelativeTime, statusChipClass } from "@/lib/format";

interface ConnectorItem {
  id: string;
  type: "supabase" | "firebase" | "stripe" | "custom_api";
  name: string;
  status: string;
  eventsReceived: number;
  lastSyncedAt: string | null;
  config: Record<string, unknown>;
}

interface WorkspaceInfo {
  id: string;
  name: string;
  publicKey: string;
  webhookSecretPreview: string;
}

export default function ConnectorsPage() {
  const [connectors, setConnectors] = useState<ConnectorItem[]>([]);
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [activeTab, setActiveTab] = useState<"supabase" | "firebase" | "stripe" | "custom_api">("supabase");
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/connectors", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setConnectors(json.connectors ?? []);
      setWorkspace(json.workspace ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load connectors");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
    load();
  }, []);

  async function runTest(type: string) {
    setTesting(true);
    setTestResult(null);
    setError(null);
    try {
      const res = await fetch(`/api/connectors/${type}/test`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setTestResult(JSON.stringify(json.result ?? json, null, 2));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test webhook failed");
    } finally {
      setTesting(false);
    }
  }

  const wsId = workspace?.id ?? "<workspaceId>";
  const pk = workspace?.publicKey ?? "pk_live_...";

  const webhookUrls: Record<string, string> = {
    supabase: `${origin}/api/webhooks/supabase/${wsId}`,
    firebase: `${origin}/api/webhooks/firebase/${wsId}`,
    stripe: `${origin}/api/webhooks/stripe/${wsId}`,
    custom_api: `${origin}/api/v1/users/identify`,
  };

  const oneTagSnippet = `<script
  src="${origin}/api/sdk/bell.js"
  data-public-key="${pk}"
  data-api-base="${origin}"
  async
></script>`;

  const snippets: Record<string, { label: string; code: string }> = {
    supabase: {
      label: "Supabase Database Webhook (profiles INSERT / UPDATE)",
      code: `// Supabase Dashboard → Database → Webhooks → Create Webhook
// Table: public.profiles · Events: INSERT, UPDATE
// URL: ${webhookUrls.supabase}
// Header: x-webhook-secret: <your whsec_ secret from Settings>

// Example payload sent automatically by Supabase:
{
  "type": "INSERT",
  "table": "profiles",
  "record": {
    "id": "YOUR_USER_ID",
    "email": "user@yourdomain.com",
    "full_name": "Full Name",
    "plan": "pro",
    "credits": 500
  }
}`,
    },
    firebase: {
      label: "Firebase Cloud Function v2 (Auth onCreate / Firestore)",
      code: `import { onRequest } from "firebase-functions/v2/https";
import * as functions from "firebase-functions/v1";

export const syncUserToSignalDesk = functions.auth.user().onCreate(async (user) => {
  await fetch("${webhookUrls.firebase}", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-webhook-secret": process.env.SIGNALDESK_WEBHOOK_SECRET!
    },
    body: JSON.stringify({
      eventType: "auth.user.created",
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      customClaims: { plan: "free", credits: 50 }
    })
  });
});`,
    },
    stripe: {
      label: "Stripe Webhook (checkout, subscriptions, failed invoices)",
      code: `// Stripe Dashboard → Developers → Webhooks → Add endpoint
// Endpoint URL: ${webhookUrls.stripe}
// Events to select:
//   - checkout.session.completed
//   - customer.subscription.created / updated / deleted
//   - invoice.payment_failed
//   - invoice.paid
//
// Pass client_reference_id or metadata.userId = your app user ID
// so SignalDesk matches the Stripe customer to your Supabase/Firebase user.`,
    },
    custom_api: {
      label: "Embeddable Notification Bell (<script> tag) + REST API",
      code: `<!-- 1. Drop the real-time Notification Bell into any SaaS app -->
<div id="notification-bell"></div>
<script src="${origin}/api/sdk/bell.js"></script>
<script>
  window.SignalDeskBell.init({
    publicKey: "${pk}",
    userId: "YOUR_USER_ID",
    apiBase: "${origin}",
    container: "#notification-bell"
  });
</script>

// 2. Sync users or track events from Node / Python / Go
await fetch("${origin}/api/v1/users/identify", {
  method: "POST",
  headers: {
    "Authorization": "Bearer sk_live_...",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    userId: "YOUR_USER_ID",
    email: "user@yourdomain.com",
    name: "User Name",
    plan: "pro",
    billingStatus: "active",
    credits: 500
  })
});

await fetch("${origin}/api/v1/events/track", {
  method: "POST",
  headers: {
    "Authorization": "Bearer sk_live_...",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    userId: "YOUR_USER_ID",
    event: "credits.depleted",
    properties: { remaining: 0 }
  })
});`,
    },
  };

  const activeConnector = connectors.find((c) => c.type === activeTab);

  return (
    <>
      <div className="page-header">
        <div className="page-header-copy">
          <h1>Connectors</h1>
          <p className="page-subtitle">
            Connect Supabase, Firebase, Stripe, or any backend via webhook and drop in the Bell SDK.
          </p>
        </div>
      </div>

      {error && <div className="state-error" role="alert"><span>{error}</span></div>}

      <section className="panel">
        <div className="panel-head">
          <div className="row-wrap">
            <span className="panel-title">No backend? 1-tag web install (public key only)</span>
            <span className="chip chip-ok">Zero server setup</span>
          </div>
          <CopyButton value={oneTagSnippet} label="Copy tag" />
        </div>
        <div className="panel-pad stack-sm">
          <p className="field-hint" style={{ color: "var(--color-ink-2)" }}>
            Paste this single script into any website or frontend app (HTML, React, Next.js, Webflow, Framer). No Supabase, Firebase, or backend required. It auto-assigns a unique visitor ID, syncs the user into your CRM, and mounts a real-time floating notification bell.
          </p>
          <pre className="code-block">{oneTagSnippet}</pre>
          <span className="field-hint">
            Optional attributes: <code>data-user-id</code>, <code>data-user-email</code>, <code>data-user-name</code>, <code>data-plan</code>, <code>data-container=&quot;#my-bell&quot;</code>. Trigger events anytime with <code>window.SignalDeskBell.track(&quot;button_clicked&quot;)</code>.
          </span>
        </div>
      </section>

      <section className="panel-grid stat-strip" aria-label="Connector status">
        {connectors.map((c) => (
          <button
            key={c.id}
            type="button"
            className="stat-cell"
            onClick={() => {
              setActiveTab(c.type);
              setTestResult(null);
            }}
            style={{
              textAlign: "left",
              cursor: "pointer",
              background:
                activeTab === c.type ? "var(--color-accent-soft)" : "var(--color-paper-2)",
              borderColor:
                activeTab === c.type ? "var(--color-accent-border)" : "var(--color-rule)",
            }}
          >
            <div className="row-between" style={{ width: "100%", flexWrap: "nowrap", gap: "var(--space-xs)" }}>
              <span className="stat-label" style={{ color: "var(--color-ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {c.name}
              </span>
              <span className={statusChipClass(c.status)}>{c.status.replace(/_/g, " ")}</span>
            </div>
            <span className="stat-value">{c.eventsReceived}</span>
            <span className="stat-note">last sync: {formatRelativeTime(c.lastSyncedAt)}</span>
          </button>
        ))}
      </section>

      {loading && !activeConnector ? (
        <div className="skeleton-row" />
      ) : (
        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">{activeConnector?.name} setup</span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={testing}
              onClick={() => runTest(activeTab)}
            >
              <Play size={14} aria-hidden="true" />
              <span>{testing ? "Sending…" : "Send test webhook"}</span>
            </button>
          </div>
          <div className="panel-pad stack-md">
            <div className="field">
              <span className="field-label">
                {activeTab === "custom_api" ? "REST endpoint" : "Webhook URL"}
              </span>
              <div className="row-wrap" style={{ width: "100%" }}>
                <input
                  className="input mono-value"
                  readOnly
                  value={webhookUrls[activeTab]}
                  style={{ flex: 1 }}
                  aria-label="Connector endpoint URL"
                />
                <CopyButton value={webhookUrls[activeTab]} label="Copy URL" />
              </div>
              <span className="field-hint">
                Verify webhook requests with header <code>x-webhook-secret</code> ({workspace?.webhookSecretPreview}).
              </span>
            </div>

            <div className="stack-xs">
              <div className="row-between">
                <span className="field-label">{snippets[activeTab].label}</span>
                <CopyButton value={snippets[activeTab].code} label="Copy snippet" />
              </div>
              <pre className="code-block">{snippets[activeTab].code}</pre>
            </div>

            {testResult && (
              <div className="stack-xs">
                <span className="field-label">Live test response</span>
                <pre className="code-block">{testResult}</pre>
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
