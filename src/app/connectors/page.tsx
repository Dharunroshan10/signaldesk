"use client";

import { Code2, CreditCard, Database, Flame, Play, Terminal } from "lucide-react";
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

function getConnectorIcon(type: string) {
  switch (type) {
    case "supabase":
      return Database;
    case "firebase":
      return Flame;
    case "stripe":
      return CreditCard;
    default:
      return Code2;
  }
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
      label: "Firebase Cloud Function (Auth onCreate / Firestore)",
      code: `import * as functions from "firebase-functions/v1";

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
// Events:
//   - checkout.session.completed
//   - customer.subscription.created / updated / deleted
//   - invoice.payment_failed
//   - invoice.paid
//
// Pass client_reference_id or metadata.userId = your app user ID`,
    },
    custom_api: {
      label: "Server REST API (Node / Python / Go)",
      code: `await fetch("${origin}/api/v1/users/identify", {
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
            Connect any frontend site with one script tag, or wire up Supabase, Firebase, Stripe, and REST APIs.
          </p>
        </div>
      </div>

      {error && <div className="state-error" role="alert"><span>{error}</span></div>}

      <section className="panel">
        <div className="panel-head">
          <div className="row-wrap">
            <span className="stat-icon" aria-hidden="true">
              <Terminal size={14} />
            </span>
            <span className="panel-title">No backend? 1-tag web install</span>
            <span className="chip chip-ok">Public key only</span>
          </div>
          <CopyButton value={oneTagSnippet} label="Copy tag" />
        </div>
        <div className="panel-pad stack-sm">
          <p className="field-hint" style={{ color: "var(--color-ink-2)" }}>
            Paste before <code>&lt;/body&gt;</code> on any HTML, React, Next.js, Webflow, or Framer site. Automatically creates a unique visitor ID, syncs the user into your CRM, and renders a live floating notification bell.
          </p>
          <pre className="code-block">{oneTagSnippet}</pre>
          <span className="field-hint">
            Optional: <code>data-user-id</code>, <code>data-user-email</code>, <code>data-user-name</code>, <code>data-plan</code>, <code>data-container=&quot;#my-bell&quot;</code>. Track events via <code>window.SignalDeskBell.track(&quot;event_name&quot;)</code>. For free phone/desktop lock-screen push alerts, place <a href="/api/sdk/sw.js" target="_blank" rel="noreferrer" style={{ color: "var(--color-cool)" }}><code>sw.js</code></a> at your site root (<code>/sw.js</code>) and call <code>window.SignalDeskBell.enablePush()</code>.
          </span>
        </div>
      </section>

      <section className="panel-grid stat-strip" aria-label="Backend connectors">
        {connectors.map((c) => {
          const Icon = getConnectorIcon(c.type);
          const isSelected = activeTab === c.type;
          return (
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
                background: isSelected ? "var(--color-paper-3)" : "var(--color-paper-2)",
                borderColor: isSelected ? "var(--color-accent)" : "var(--color-rule)",
              }}
            >
              <div className="stat-head">
                <div className="nav-link-inner">
                  <span className="stat-icon" aria-hidden="true">
                    <Icon size={14} />
                  </span>
                  <span className="stat-label" style={{ color: "var(--color-ink)", whiteSpace: "nowrap" }}>
                    {c.type === "custom_api" ? "REST API" : c.name}
                  </span>
                </div>
                <span className={statusChipClass(c.status)}>
                  {c.status === "connected" ? "live" : "idle"}
                </span>
              </div>
              <div className="stack-xs" style={{ gap: "2px" }}>
                <span className="stat-value">{c.eventsReceived}</span>
                <span className="stat-note">last sync: {formatRelativeTime(c.lastSyncedAt)}</span>
              </div>
            </button>
          );
        })}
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
                Verify requests using header <code>x-webhook-secret</code> ({workspace?.webhookSecretPreview}).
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
