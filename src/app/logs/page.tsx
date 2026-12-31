"use client";

import { X } from "lucide-react";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { formatTimestamp, statusChipClass } from "@/lib/format";

interface NotifLog {
  id: string;
  channel: string;
  category: string;
  title: string;
  body: string;
  status: string;
  errorMessage: string | null;
  providerMessageId: string | null;
  createdAt: string;
  metadata: { emailHtml?: string; emailTo?: string; emailProvider?: string };
  endUser: { name: string | null; email: string | null; externalId: string };
}

interface EventLogItem {
  id: string;
  source: string;
  eventName: string;
  externalUserId: string | null;
  automationsTriggered: number;
  payload: Record<string, unknown>;
  createdAt: string;
  endUser: { name: string | null; externalId: string } | null;
}

function LogsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = (searchParams.get("tab") ?? "notifications") as "notifications" | "events";

  const [notifications, setNotifications] = useState<NotifLog[]>([]);
  const [events, setEvents] = useState<EventLogItem[]>([]);
  const [channel, setChannel] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewNotif, setPreviewNotif] = useState<NotifLog | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set("type", tab);
    if (channel && tab === "notifications") params.set("channel", channel);
    if (status && tab === "notifications") params.set("status", status);
    if (q) params.set("q", q);
    try {
      const res = await fetch(`/api/logs?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (tab === "events") setEvents(json.events ?? []);
      else setNotifications(json.notifications ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load logs");
    } finally {
      setLoading(false);
    }
  }, [tab, channel, status, q]);

  useEffect(() => {
    const timer = setTimeout(load, 150);
    return () => clearTimeout(timer);
  }, [load]);

  function switchTab(next: "notifications" | "events") {
    router.replace(next === "events" ? "/logs?tab=events" : "/logs", { scroll: false });
  }

  return (
    <>
      <div className="page-header">
        <div className="page-header-copy">
          <h1>Delivery logs</h1>
          <p className="page-subtitle">
            Inspect sent in-app messages, captured sandbox emails, and incoming backend webhooks.
          </p>
        </div>
      </div>

      <div className="tab-row" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "notifications"}
          className={`tab-btn ${tab === "notifications" ? "is-active" : ""}`}
          onClick={() => switchTab("notifications")}
        >
          Notification deliveries
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "events"}
          className={`tab-btn ${tab === "events" ? "is-active" : ""}`}
          onClick={() => switchTab("events")}
        >
          Incoming events
        </button>
      </div>

      {error && (
        <div className="state-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-sm" onClick={load}>Retry</button>
        </div>
      )}

      <section className="panel">
        <div className="panel-head">
          <div className="filter-bar">
            <input
              type="search"
              className="input"
              placeholder="Search logs…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search logs"
            />
            {tab === "notifications" && (
              <>
                <select
                  className="select"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  aria-label="Filter by channel"
                >
                  <option value="">All channels</option>
                  <option value="in_app">In-app</option>
                  <option value="email">Email</option>
                  <option value="web_push">Web push</option>
                </select>
                <select
                  className="select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  aria-label="Filter by status"
                >
                  <option value="">All statuses</option>
                  <option value="delivered">Delivered</option>
                  <option value="read">Read</option>
                  <option value="sandbox_captured">Sandbox captured</option>
                  <option value="skipped_preference">Skipped preference</option>
                  <option value="failed">Failed</option>
                </select>
              </>
            )}
          </div>
        </div>

        {loading ? (
          <div className="panel-pad"><div className="skeleton-row" /></div>
        ) : tab === "notifications" ? (
          notifications.length === 0 ? (
            <div className="state-box">No notification logs match this filter.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Message</th>
                    <th>Recipient</th>
                    <th>Channel</th>
                    <th>Status</th>
                    <th>Sent at</th>
                  </tr>
                </thead>
                <tbody>
                  {notifications.map((n) => (
                    <tr
                      key={n.id}
                      className="is-clickable"
                      onClick={() => setPreviewNotif(n)}
                    >
                      <td>
                        <div className="stack-xs" style={{ gap: "2px" }}>
                          <span style={{ color: "var(--color-ink)", fontWeight: 500 }}>{n.title}</span>
                          <span className="field-hint">{n.errorMessage || n.category}</span>
                        </div>
                      </td>
                      <td>{n.endUser.name || n.endUser.email || n.endUser.externalId}</td>
                      <td><span className="chip chip-cool">{n.channel === "in_app" ? "In-app" : n.channel === "web_push" ? "Web push" : "Email"}</span></td>
                      <td><span className={statusChipClass(n.status)}>{n.status.replace(/_/g, " ")}</span></td>
                      <td className="measured">{formatTimestamp(n.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : events.length === 0 ? (
          <div className="state-box">No incoming events logged yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Source</th>
                  <th>User</th>
                  <th>Automations</th>
                  <th>Received</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="mono-value" style={{ color: "var(--color-ink)" }}>{ev.eventName}</td>
                    <td><span className="chip chip-cool">{ev.source}</span></td>
                    <td>{ev.endUser?.name || ev.externalUserId || "—"}</td>
                    <td className="mono-value">{ev.automationsTriggered}</td>
                    <td className="measured">{formatTimestamp(ev.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {previewNotif && (
        <div className="drawer-backdrop" onClick={() => setPreviewNotif(null)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <h2>Delivery detail</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Close"
                onClick={() => setPreviewNotif(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="drawer-body">
              <div className="row-wrap">
                <span className="chip chip-cool">{previewNotif.channel}</span>
                <span className={statusChipClass(previewNotif.status)}>
                  {previewNotif.status.replace(/_/g, " ")}
                </span>
                <span className="measured">{formatTimestamp(previewNotif.createdAt)}</span>
              </div>
              <div className="stack-xs">
                <span className="field-label">Recipient</span>
                <span>{previewNotif.endUser.name} ({previewNotif.endUser.email || previewNotif.endUser.externalId})</span>
              </div>
              <div className="stack-xs">
                <span className="field-label">Content</span>
                <strong style={{ color: "var(--color-ink)" }}>{previewNotif.title}</strong>
                <p style={{ color: "var(--color-ink-2)", fontSize: "var(--text-sm)" }}>{previewNotif.body}</p>
              </div>
              {previewNotif.errorMessage && (
                <div className="state-error">{previewNotif.errorMessage}</div>
              )}
              {previewNotif.metadata.emailHtml && (
                <div className="stack-xs">
                  <span className="field-label">Captured email preview</span>
                  <iframe
                    title="Email HTML preview"
                    className="email-preview-frame"
                    sandbox=""
                    srcDoc={previewNotif.metadata.emailHtml}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function LogsPage() {
  return (
    <Suspense fallback={<div className="skeleton-row" />}>
      <LogsContent />
    </Suspense>
  );
}
