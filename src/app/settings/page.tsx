"use client";

import { Eye, EyeOff, RefreshCw, RotateCcw, Send, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { CopyButton } from "@/components/CopyButton";

interface WorkspaceSettings {
  id: string;
  name: string;
  slug: string;
  publicKey: string;
  secretKey: string;
  webhookSecret: string;
  emailProvider: "sandbox" | "resend" | "smtp";
  emailFrom: string;
  vapidPublicKey?: string;
  pushDeviceCount?: number;
  emailConfig: {
    resendApiKey: string;
    smtpHost: string;
    smtpPort: number;
    smtpUser: string;
    smtpPass: string;
    smtpSecure: boolean;
  };
}

export default function SettingsPage() {
  const [ws, setWs] = useState<WorkspaceSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealSecret, setRevealSecret] = useState(false);
  const [testTo, setTestTo] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setWs(json.workspace);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!ws) return;
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: ws.name,
          emailProvider: ws.emailProvider,
          emailFrom: ws.emailFrom,
          emailConfig: ws.emailConfig,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setWs(json.workspace);
      window.dispatchEvent(new Event("signaldesk:workspace-updated"));
      setFeedback("Settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  async function rotateKey(target: "publicKey" | "secretKey" | "webhookSecret") {
    if (!confirm(`Rotate ${target}? Existing integrations using the old value must be updated.`)) return;
    const res = await fetch("/api/settings/rotate-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target }),
    });
    if (res.ok) {
      const keys = await res.json();
      setWs((prev) => (prev ? { ...prev, ...keys } : prev));
      setFeedback(`${target} rotated.`);
    }
  }

  async function handleTestEmail() {
    setFeedback(null);
    setError(null);
    const res = await fetch("/api/settings/test-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: testTo }),
    });
    const json = await res.json();
    if (json.ok) {
      setFeedback(`Test email ${json.status.replace(/_/g, " ")} via ${json.provider}.`);
    } else {
      setError(json.errorMessage || json.error || "Test email failed");
    }
  }

  async function handleClearAllData() {
    if (!confirm("Delete all users, segments, automations, campaigns, notifications, and event logs? Your API keys and settings will be kept.")) return;
    setFeedback(null);
    setError(null);
    const res = await fetch("/api/settings/clear-data", { method: "POST" });
    if (res.ok) {
      setFeedback("All data cleared. Your workspace is ready for your app.");
      await load();
    } else {
      setError("Failed to clear workspace data.");
    }
  }

  async function handleResetDemo() {
    if (!confirm("Load sample demo data into the database? This will replace current records.")) return;
    const res = await fetch("/api/settings/reset-demo", { method: "POST" });
    if (res.ok) {
      window.dispatchEvent(new Event("signaldesk:workspace-updated"));
      setFeedback("Sample demo data loaded.");
      await load();
    }
  }

  if (loading || !ws) {
    return <div className="skeleton-row" />;
  }

  return (
    <>
      <div className="page-header">
        <div className="page-header-copy">
          <h1>Settings</h1>
          <p className="page-subtitle">
            Manage workspace API keys, webhook signing secret, and bring-your-own email delivery rail.
          </p>
        </div>
      </div>

      {feedback && <div className="state-ok" role="status">{feedback}</div>}
      {error && <div className="state-error" role="alert"><span>{error}</span></div>}

      <div className="split-2">
        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">API keys and webhook secret</span>
          </div>
          <div className="panel-pad stack-md">
            <div className="field">
              <span className="field-label">Public key (Bell SDK widget)</span>
              <div className="row-wrap">
                <input className="input mono-value" readOnly value={ws.publicKey} style={{ flex: 1 }} />
                <CopyButton value={ws.publicKey} />
                <button type="button" className="btn btn-sm" onClick={() => rotateKey("publicKey")}>
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>Rotate</span>
                </button>
              </div>
            </div>

            <div className="field">
              <span className="field-label">Secret key (REST API v1)</span>
              <div className="row-wrap">
                <input
                  className="input mono-value"
                  readOnly
                  type={revealSecret ? "text" : "password"}
                  value={ws.secretKey}
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label="Toggle secret visibility"
                  onClick={() => setRevealSecret((v) => !v)}
                >
                  {revealSecret ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
                <CopyButton value={ws.secretKey} />
                <button type="button" className="btn btn-sm" onClick={() => rotateKey("secretKey")}>
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>Rotate</span>
                </button>
              </div>
            </div>

            <div className="field">
              <span className="field-label">Webhook signing secret</span>
              <div className="row-wrap">
                <input
                  className="input mono-value"
                  readOnly
                  type={revealSecret ? "text" : "password"}
                  value={ws.webhookSecret}
                  style={{ flex: 1 }}
                />
                <CopyButton value={ws.webhookSecret} />
                <button type="button" className="btn btn-sm" onClick={() => rotateKey("webhookSecret")}>
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>Rotate</span>
                </button>
              </div>
            </div>

            <div className="field">
              <span className="field-label">Web push VAPID public key (100% free, auto-generated)</span>
              <div className="row-wrap">
                <input
                  className="input mono-value"
                  readOnly
                  value={ws.vapidPublicKey ?? ""}
                  style={{ flex: 1 }}
                  aria-label="VAPID public key"
                />
                {ws.vapidPublicKey && <CopyButton value={ws.vapidPublicKey} />}
              </div>
              <span className="field-hint">
                {ws.pushDeviceCount ?? 0} subscribed browser/phone device(s). No Twilio or Meta account required.
              </span>
            </div>

            <hr className="divider" />

            <div className="stack-xs">
              <div className="row-between" style={{ flexWrap: "nowrap" }}>
                <span className="field-hint">Clear all users, rules, campaigns, and logs (keeps keys).</span>
                <button type="button" className="btn btn-danger btn-sm" onClick={handleClearAllData}>
                  <Trash2 size={13} aria-hidden="true" />
                  <span>Clear all data</span>
                </button>
              </div>
              <div className="row-between" style={{ flexWrap: "nowrap" }}>
                <span className="field-hint">Load sample records for quick exploration.</span>
                <button type="button" className="btn btn-sm" onClick={handleResetDemo}>
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>Load sample data</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">Email delivery provider (BYOP)</span>
          </div>
          <form className="panel-pad stack-md" onSubmit={handleSave}>
            <div className="field">
              <label htmlFor="s-name">Workspace name</label>
              <input
                id="s-name"
                className="input"
                value={ws.name}
                onChange={(e) => setWs({ ...ws, name: e.target.value })}
              />
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="s-prov">Email provider</label>
                <select
                  id="s-prov"
                  className="select"
                  value={ws.emailProvider}
                  onChange={(e) =>
                    setWs({ ...ws, emailProvider: e.target.value as "sandbox" | "resend" | "smtp" })
                  }
                >
                  <option value="sandbox">Sandbox capture (local preview)</option>
                  <option value="resend">Resend API</option>
                  <option value="smtp">Custom SMTP</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-from">From address</label>
                <input
                  id="s-from"
                  className="input"
                  value={ws.emailFrom}
                  onChange={(e) => setWs({ ...ws, emailFrom: e.target.value })}
                />
              </div>
            </div>

            {ws.emailProvider === "resend" && (
              <div className="field">
                <label htmlFor="s-resend">Resend API key</label>
                <input
                  id="s-resend"
                  type="password"
                  className="input"
                  placeholder="re_..."
                  value={ws.emailConfig.resendApiKey}
                  onChange={(e) =>
                    setWs({
                      ...ws,
                      emailConfig: { ...ws.emailConfig, resendApiKey: e.target.value },
                    })
                  }
                />
              </div>
            )}

            {ws.emailProvider === "smtp" && (
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="s-host">SMTP host</label>
                  <input
                    id="s-host"
                    className="input"
                    value={ws.emailConfig.smtpHost}
                    onChange={(e) =>
                      setWs({
                        ...ws,
                        emailConfig: { ...ws.emailConfig, smtpHost: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="s-port">SMTP port</label>
                  <input
                    id="s-port"
                    type="number"
                    className="input"
                    value={ws.emailConfig.smtpPort}
                    onChange={(e) =>
                      setWs({
                        ...ws,
                        emailConfig: { ...ws.emailConfig, smtpPort: Number(e.target.value) },
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="s-user">SMTP username</label>
                  <input
                    id="s-user"
                    className="input"
                    value={ws.emailConfig.smtpUser}
                    onChange={(e) =>
                      setWs({
                        ...ws,
                        emailConfig: { ...ws.emailConfig, smtpUser: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="s-pass">SMTP password</label>
                  <input
                    id="s-pass"
                    type="password"
                    className="input"
                    value={ws.emailConfig.smtpPass}
                    onChange={(e) =>
                      setWs({
                        ...ws,
                        emailConfig: { ...ws.emailConfig, smtpPass: e.target.value },
                      })
                    }
                  />
                </div>
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving…" : "Save settings"}
            </button>

            <div className="field">
              <span className="field-label">Web push VAPID public key (100% free, auto-generated)</span>
              <div className="row-wrap">
                <input
                  className="input mono-value"
                  readOnly
                  value={ws.vapidPublicKey ?? ""}
                  style={{ flex: 1 }}
                  aria-label="VAPID public key"
                />
                {ws.vapidPublicKey && <CopyButton value={ws.vapidPublicKey} />}
              </div>
              <span className="field-hint">
                {ws.pushDeviceCount ?? 0} subscribed browser/phone device(s). No Twilio or Meta account required.
              </span>
            </div>

            <hr className="divider" />

            <div className="row-wrap">
              <input
                type="email"
                className="input"
                style={{ flex: 1 }}
                placeholder="you@yourdomain.com"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                aria-label="Test email recipient"
              />
              <button type="button" className="btn" onClick={handleTestEmail} disabled={!testTo.trim()}>
                <Send size={14} aria-hidden="true" />
                <span>Send test email</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
}
