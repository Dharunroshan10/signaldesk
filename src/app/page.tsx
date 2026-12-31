"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatMoney, formatRelativeTime, statusChipClass } from "@/lib/format";

interface OverviewData {
  workspace: { id: string; name: string; emailProvider: string };
  metrics: {
    totalUsers: number;
    paidUsers: number;
    mrrCents: number;
    totalNotifications: number;
    deliveredTotal: number;
    readCount: number;
    readRate: number;
    failedCount: number;
    skippedCount: number;
    activeAutomations: number;
    connectedSources: number;
  };
  channels: { in_app: number; email: number };
  connectors: Array<{
    id: string;
    type: string;
    name: string;
    status: string;
    eventsReceived: number;
    lastSyncedAt: string | null;
  }>;
  recentNotifications: Array<{
    id: string;
    channel: string;
    category: string;
    title: string;
    body: string;
    status: string;
    createdAt: string;
    endUser: { id: string; name: string | null; email: string | null; externalId: string; plan: string };
  }>;
  recentEvents: Array<{
    id: string;
    source: string;
    eventName: string;
    automationsTriggered: number;
    createdAt: string;
    endUser: { name: string | null; externalId: string } | null;
  }>;
}

export default function OverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard/overview", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as OverviewData;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load overview");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <>
      <div className="page-header">
        <div className="page-header-copy">
          <h1>Notification operations</h1>
          <p className="page-subtitle">
            Synced user records, delivery health, and live backend events for your workspace.
          </p>
        </div>
        <div className="row-wrap">
          <Link href="/connectors" className="btn">
            Configure backends
          </Link>
          <Link href="/campaigns" className="btn btn-primary">
            Compose broadcast
          </Link>
        </div>
      </div>

      {error && (
        <div className="state-error" role="alert">
          <span>Could not load dashboard metrics: {error}</span>
          <button type="button" className="btn btn-sm" onClick={load}>
            Retry
          </button>
        </div>
      )}

      {loading && !data && (
        <div className="stack-sm">
          <div className="skeleton-row" />
          <div className="skeleton-row" />
          <div className="skeleton-row" />
        </div>
      )}

      {data && (
        <>
          <section className="panel-grid stat-strip" aria-label="Workspace metrics">
            <div className="stat-cell">
              <span className="stat-label">Synced users</span>
              <span className="stat-value">{data.metrics.totalUsers}</span>
              <span className="stat-note">{data.metrics.paidUsers} paid active</span>
            </div>
            <div className="stat-cell">
              <span className="stat-label">Active MRR</span>
              <span className="stat-value">{formatMoney(data.metrics.mrrCents)}</span>
              <span className="stat-note">{data.metrics.connectedSources} connected sources</span>
            </div>
            <div className="stat-cell">
              <span className="stat-label">Delivered messages</span>
              <span className="stat-value">{data.metrics.deliveredTotal}</span>
              <span className="stat-note">
                {data.channels.in_app} in-app, {data.channels.email} email
              </span>
            </div>
            <div className="stat-cell">
              <span className="stat-label">In-app read rate</span>
              <span className="stat-value">{data.metrics.readRate}%</span>
              <span className="stat-note">
                {data.metrics.readCount} read, {data.metrics.activeAutomations} rules live
              </span>
            </div>
          </section>

          <div className="split-aside">
            <section className="panel">
              <div className="panel-head">
                <span className="panel-title">Delivery trail</span>
                <Link href="/logs" className="btn btn-ghost btn-sm">
                  View all logs
                </Link>
              </div>
              <div className="panel-pad">
                {data.recentNotifications.length === 0 ? (
                  <div className="state-box">
                    <span>No notifications delivered yet.</span>
                    <Link href="/campaigns" className="btn btn-primary btn-sm">
                      Send first notification
                    </Link>
                  </div>
                ) : (
                  <div className="trail-list">
                    {data.recentNotifications.map((n) => (
                      <div key={n.id} className="trail-item">
                        <div className="trail-meta">
                          <span className="trail-actor">
                            {n.endUser.name || n.endUser.email || n.endUser.externalId}
                          </span>
                          <span className="chip chip-cool">{n.channel === "in_app" ? "In-app" : "Email"}</span>
                          <span className={statusChipClass(n.status)}>
                            {n.status.replace(/_/g, " ")}
                          </span>
                          <span className="trail-time">{formatRelativeTime(n.createdAt)}</span>
                        </div>
                        <div className="trail-title">{n.title}</div>
                        <div className="trail-body">{n.body}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <div className="stack-md">
              <section className="panel">
                <div className="panel-head">
                  <span className="panel-title">Connected backends</span>
                  <Link href="/connectors" className="btn btn-ghost btn-sm">
                    Manage
                  </Link>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Source</th>
                        <th>Status</th>
                        <th>Events</th>
                        <th>Last sync</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.connectors.map((c) => (
                        <tr key={c.id}>
                          <td style={{ color: "var(--color-ink)", fontWeight: 500 }}>{c.name}</td>
                          <td>
                            <span className={statusChipClass(c.status)}>
                              {c.status.replace(/_/g, " ")}
                            </span>
                          </td>
                          <td className="mono-value">{c.eventsReceived}</td>
                          <td className="measured">{formatRelativeTime(c.lastSyncedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="panel">
                <div className="panel-head">
                  <span className="panel-title">Recent backend events</span>
                  <Link href="/automations" className="btn btn-ghost btn-sm">
                    Rules
                  </Link>
                </div>
                <div className="panel-pad">
                  {data.recentEvents.length === 0 ? (
                    <div className="state-box">
                      <span>No events ingested yet.</span>
                      <Link href="/connectors" className="btn btn-sm">
                        Send test webhook
                      </Link>
                    </div>
                  ) : (
                    <div className="stack-sm">
                      {data.recentEvents.map((ev) => (
                        <div key={ev.id} className="row-between">
                          <div className="stack-xs" style={{ gap: "2px" }}>
                            <span className="mono-value" style={{ color: "var(--color-ink)" }}>
                              {ev.eventName}
                            </span>
                            <span className="field-hint">
                              {ev.source} · {ev.endUser?.name || ev.endUser?.externalId || "unlinked"}
                            </span>
                          </div>
                          <div className="row-wrap">
                            <span className="chip chip-cool">
                              {ev.automationsTriggered} triggered
                            </span>
                            <span className="measured">{formatRelativeTime(ev.createdAt)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </>
  );
}
