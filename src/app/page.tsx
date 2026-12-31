"use client";

import {
  Activity,
  Cable,
  CheckCircle2,
  Code2,
  CreditCard,
  Database,
  Flame,
  MailCheck,
  Send,
  Users,
  Zap,
} from "lucide-react";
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
  channels: { in_app: number; email: number; web_push?: number };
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

function connectorIcon(type: string) {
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

  const paidPct =
    data && data.metrics.totalUsers > 0
      ? Math.round((data.metrics.paidUsers / data.metrics.totalUsers) * 100)
      : 0;
  const totalCh = data
    ? data.channels.in_app + data.channels.email + (data.channels.web_push ?? 0)
    : 0;
  const inAppPct =
    data && totalCh > 0 ? Math.round((data.channels.in_app / totalCh) * 100) : 0;
  const sourcePct = data ? Math.round((data.metrics.connectedSources / 4) * 100) : 0;
  const isFresh =
    data &&
    data.metrics.totalUsers === 0 &&
    data.metrics.totalNotifications === 0;

  return (
    <>
      <div className="page-header">
        <div className="page-header-copy">
          <h1>Overview</h1>
          <p className="page-subtitle">
            Real-time notification delivery, audience health, and connected backend telemetry.
          </p>
        </div>
        <div className="row-wrap">
          <Link href="/connectors" className="btn">
            <Cable size={14} aria-hidden="true" />
            <span>Connect app</span>
          </Link>
          <Link href="/campaigns" className="btn btn-primary">
            <Send size={14} aria-hidden="true" />
            <span>New notification</span>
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
          {isFresh && (
            <section className="setup-banner" aria-label="Getting started">
              <div className="row-between">
                <div className="stack-xs" style={{ gap: "2px" }}>
                  <h2 style={{ fontSize: "var(--text-lg)", fontWeight: 600 }}>
                    Connect your first app
                  </h2>
                  <p className="page-subtitle">
                    Paste one script tag for a frontend-only site, or plug in Supabase, Firebase, or Stripe webhooks.
                  </p>
                </div>
                <span className="chip chip-cool">Ready to integrate</span>
              </div>
              <div className="setup-grid">
                <Link href="/connectors" className="setup-step">
                  <div className="stack-xs">
                    <span className="setup-step-num">01</span>
                    <span className="setup-step-title">Connect a source</span>
                    <span className="setup-step-desc">
                      Use the 1-tag web SDK or configure Supabase, Firebase, or Stripe webhooks.
                    </span>
                  </div>
                  <span className="btn btn-sm" style={{ alignSelf: "flex-start" }}>
                    Open connectors
                  </span>
                </Link>
                <Link href="/segments" className="setup-step">
                  <div className="stack-xs">
                    <span className="setup-step-num">02</span>
                    <span className="setup-step-title">Build segments</span>
                    <span className="setup-step-desc">
                      Group paid users, trial accounts, or zero-credit users with AND/OR rules.
                    </span>
                  </div>
                  <span className="btn btn-sm" style={{ alignSelf: "flex-start" }}>
                    Create segment
                  </span>
                </Link>
                <Link href="/campaigns" className="setup-step">
                  <div className="stack-xs">
                    <span className="setup-step-num">03</span>
                    <span className="setup-step-title">Send notification</span>
                    <span className="setup-step-desc">
                      Deliver targeted messages through the live Bell widget or email.
                    </span>
                  </div>
                  <span className="btn btn-sm" style={{ alignSelf: "flex-start" }}>
                    Compose message
                  </span>
                </Link>
              </div>
            </section>
          )}

          <section className="panel-grid stat-strip" aria-label="Workspace metrics">
            <div className="stat-cell">
              <div className="stat-head">
                <span className="stat-label">Synced users</span>
                <span className="stat-icon" aria-hidden="true">
                  <Users size={14} />
                </span>
              </div>
              <div className="stack-xs" style={{ gap: "4px" }}>
                <span className="stat-value">{data.metrics.totalUsers}</span>
                <div className="meter-track" aria-hidden="true">
                  <div
                    className="meter-fill meter-fill-ok"
                    style={{ transform: `scaleX(${paidPct / 100})` }}
                  />
                </div>
                <span className="stat-note">
                  {data.metrics.paidUsers} paid active ({paidPct}%)
                </span>
              </div>
            </div>

            <div className="stat-cell">
              <div className="stat-head">
                <span className="stat-label">Active MRR</span>
                <span className="stat-icon" aria-hidden="true">
                  <CreditCard size={14} />
                </span>
              </div>
              <div className="stack-xs" style={{ gap: "4px" }}>
                <span className="stat-value">{formatMoney(data.metrics.mrrCents)}</span>
                <div className="meter-track" aria-hidden="true">
                  <div
                    className="meter-fill meter-fill-cool"
                    style={{ transform: `scaleX(${sourcePct / 100})` }}
                  />
                </div>
                <span className="stat-note">
                  {data.metrics.connectedSources} of 4 sources connected
                </span>
              </div>
            </div>

            <div className="stat-cell">
              <div className="stat-head">
                <span className="stat-label">Delivered</span>
                <span className="stat-icon" aria-hidden="true">
                  <MailCheck size={14} />
                </span>
              </div>
              <div className="stack-xs" style={{ gap: "4px" }}>
                <span className="stat-value">{data.metrics.deliveredTotal}</span>
                <div className="meter-track" aria-hidden="true">
                  <div
                    className="meter-fill meter-fill-cool"
                    style={{ transform: `scaleX(${inAppPct / 100})` }}
                  />
                </div>
                <span className="stat-note">
                  {data.channels.in_app} in-app, {data.channels.email} email, {data.channels.web_push ?? 0} push
                </span>
              </div>
            </div>

            <div className="stat-cell">
              <div className="stat-head">
                <span className="stat-label">In-app read rate</span>
                <span className="stat-icon" aria-hidden="true">
                  <Activity size={14} />
                </span>
              </div>
              <div className="stack-xs" style={{ gap: "4px" }}>
                <span className="stat-value">{data.metrics.readRate}%</span>
                <div className="meter-track" aria-hidden="true">
                  <div
                    className="meter-fill"
                    style={{ transform: `scaleX(${data.metrics.readRate / 100})` }}
                  />
                </div>
                <span className="stat-note">
                  {data.metrics.readCount} read, {data.metrics.activeAutomations} rules live
                </span>
              </div>
            </div>
          </section>

          <div className="split-aside">
            <section className="panel">
              <div className="panel-head">
                <span className="panel-title">Delivery stream</span>
                <Link href="/logs" className="btn btn-ghost btn-sm">
                  View logs
                </Link>
              </div>
              <div className="panel-pad">
                {data.recentNotifications.length === 0 ? (
                  <div className="state-box">
                    <CheckCircle2 size={20} aria-hidden="true" style={{ color: "var(--color-muted)" }} />
                    <span>No notifications delivered yet. Once you connect your app and send a message, delivery status appears here live.</span>
                    <div className="row-wrap">
                      <Link href="/playground" className="btn btn-sm">
                        Open playground
                      </Link>
                      <Link href="/campaigns" className="btn btn-primary btn-sm">
                        Send first notification
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="trail-list">
                    {data.recentNotifications.map((n) => (
                      <div key={n.id} className="trail-item">
                        <div className="trail-meta">
                          <span className="trail-actor">
                            {n.endUser.name || n.endUser.email || n.endUser.externalId}
                          </span>
                          <span className="chip chip-cool">{n.channel === "in_app" ? "In-app" : n.channel === "web_push" ? "Web push" : "Email"}</span>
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
                  <span className="panel-title">Integrations</span>
                  <Link href="/connectors" className="btn btn-ghost btn-sm">
                    Configure
                  </Link>
                </div>
                <div className="panel-pad integration-grid">
                  {data.connectors.map((c) => {
                    const Icon = connectorIcon(c.type);
                    return (
                      <Link key={c.id} href="/connectors" className="integration-tile">
                        <div className="nav-link-inner">
                          <span className="stat-icon" aria-hidden="true">
                            <Icon size={14} />
                          </span>
                          <div className="stack-xs" style={{ gap: "2px" }}>
                            <span style={{ fontSize: "var(--text-sm)", fontWeight: 500, color: "var(--color-ink)" }}>
                              {c.type === "custom_api" ? "Web / API" : c.name}
                            </span>
                            <span className="measured">{c.eventsReceived} events</span>
                          </div>
                        </div>
                        <span className={statusChipClass(c.status)}>
                          {c.status === "connected" ? "live" : "idle"}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>

              <section className="panel">
                <div className="panel-head">
                  <span className="panel-title">Recent events</span>
                  <Link href="/automations" className="btn btn-ghost btn-sm">
                    <Zap size={13} aria-hidden="true" />
                    <span>Rules</span>
                  </Link>
                </div>
                <div className="panel-pad">
                  {data.recentEvents.length === 0 ? (
                    <div className="state-box" style={{ padding: "var(--space-md) 0" }}>
                      <span>No webhook or SDK events received yet.</span>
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
