"use client";

import { Plus, Send, Trash2, X } from "lucide-react";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { formatMoney, formatRelativeTime, statusChipClass } from "@/lib/format";

interface EndUserRow {
  id: string;
  externalId: string;
  email: string | null;
  name: string | null;
  source: string;
  plan: string;
  billingStatus: string;
  mrrCents: number;
  credits: number | null;
  tagsJson: string;
  lastActiveAt: string | null;
  _count?: { notifications: number; eventLogs: number };
}

interface UserDetail extends EndUserRow {
  tags: string[];
  attributes: Record<string, unknown>;
  preferences: {
    inApp: boolean;
    email: boolean;
    categories: { product: boolean; billing: boolean; system: boolean; marketing: boolean };
  };
  notifications: Array<{
    id: string;
    channel: string;
    category: string;
    title: string;
    body: string;
    status: string;
    createdAt: string;
  }>;
  eventLogs: Array<{
    id: string;
    source: string;
    eventName: string;
    createdAt: string;
  }>;
}

interface SegmentOption {
  id: string;
  name: string;
  matchCount: number;
}

function UsersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [users, setUsers] = useState<EndUserRow[]>([]);
  const [segments, setSegments] = useState<SegmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [plan, setPlan] = useState(searchParams.get("plan") ?? "");
  const [source, setSource] = useState(searchParams.get("source") ?? "");
  const [billingStatus, setBillingStatus] = useState(searchParams.get("billingStatus") ?? "");
  const [segmentId, setSegmentId] = useState(searchParams.get("segmentId") ?? "");

  const [selectedUser, setSelectedUser] = useState<UserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [newUser, setNewUser] = useState({
    externalId: "",
    name: "",
    email: "",
    source: "manual",
    plan: "free",
    billingStatus: "none",
    mrrCents: "0",
    credits: "100",
    tags: "",
  });

  const [directMsg, setDirectMsg] = useState({
    title: "",
    body: "",
    category: "product",
    inApp: true,
    email: true,
  });
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (plan) params.set("plan", plan);
    if (source) params.set("source", source);
    if (billingStatus) params.set("billingStatus", billingStatus);
    if (segmentId) params.set("segmentId", segmentId);

    const qs = params.toString();
    router.replace(qs ? `/users?${qs}` : "/users", { scroll: false });

    try {
      const [uRes, sRes] = await Promise.all([
        fetch(`/api/users?${qs}`, { cache: "no-store" }),
        fetch("/api/segments", { cache: "no-store" }),
      ]);
      if (!uRes.ok) throw new Error(`HTTP ${uRes.status}`);
      const uJson = await uRes.json();
      const sJson = await sRes.json();
      setUsers(uJson.users ?? []);
      setSegments(sJson.segments ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [q, plan, source, billingStatus, segmentId, router]);

  useEffect(() => {
    const timer = setTimeout(loadUsers, 150);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  async function openUser(id: string) {
    setDetailLoading(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/users/${id}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok) setSelectedUser(json.user);
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        externalId: newUser.externalId.trim(),
        name: newUser.name.trim() || null,
        email: newUser.email.trim() || null,
        source: newUser.source,
        plan: newUser.plan,
        billingStatus: newUser.billingStatus,
        mrrCents: Number(newUser.mrrCents) || 0,
        credits: newUser.credits ? Number(newUser.credits) : null,
        tags: newUser.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      }),
    });
    if (res.ok) {
      setShowAdd(false);
      setNewUser({
        externalId: "",
        name: "",
        email: "",
        source: "manual",
        plan: "free",
        billingStatus: "none",
        mrrCents: "0",
        credits: "100",
        tags: "",
      });
      await loadUsers();
      setFeedback("User added to CRM.");
    } else {
      const errJson = await res.json().catch(() => ({}));
      setError(errJson.error || "Failed to add user");
    }
  }

  async function handleSendDirect(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedUser) return;
    const channels = [
      ...(directMsg.inApp ? ["in_app"] : []),
      ...(directMsg.email ? ["email"] : []),
    ];
    if (channels.length === 0) return;

    const res = await fetch("/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `Direct: ${directMsg.title}`,
        audienceType: "user",
        endUserId: selectedUser.id,
        channels,
        category: directMsg.category,
        title: directMsg.title,
        body: directMsg.body,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      setDirectMsg({ ...directMsg, title: "", body: "" });
      setFeedback(
        `Sent ${json.summary.deliveredCount} delivered, ${json.summary.skippedCount} skipped by preference.`
      );
      await openUser(selectedUser.id);
      await loadUsers();
    }
  }

  async function handleDeleteUser(id: string) {
    if (!confirm("Delete this user and their notification history?")) return;
    const res = await fetch(`/api/users/${id}`, { method: "DELETE" });
    if (res.ok) {
      setSelectedUser(null);
      await loadUsers();
    }
  }

  return (
    <>
      <div className="page-header">
        <div className="page-header-copy">
          <h1>Users CRM</h1>
          <p className="page-subtitle">
            Unified profiles synced across Supabase, Firebase, Stripe, and REST API.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowAdd(true)}>
          <Plus size={14} aria-hidden="true" />
          <span>Add user</span>
        </button>
      </div>

      {feedback && <div className="state-ok" role="status">{feedback}</div>}
      {error && (
        <div className="state-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-sm" onClick={loadUsers}>Retry</button>
        </div>
      )}

      <section className="panel">
        <div className="panel-head">
          <div className="filter-bar" style={{ width: "100%" }}>
            <input
              type="search"
              className="input"
              placeholder="Search name, email, id, or tag…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search users"
            />
            <select
              className="select"
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
              aria-label="Filter by plan"
            >
              <option value="">All plans</option>
              <option value="free">Free</option>
              <option value="starter">Starter</option>
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
            </select>
            <select
              className="select"
              value={billingStatus}
              onChange={(e) => setBillingStatus(e.target.value)}
              aria-label="Filter by billing status"
            >
              <option value="">All billing states</option>
              <option value="active">Active</option>
              <option value="trialing">Trialing</option>
              <option value="past_due">Past due</option>
              <option value="canceled">Canceled</option>
              <option value="none">None</option>
            </select>
            <select
              className="select"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              aria-label="Filter by backend source"
            >
              <option value="">All sources</option>
              <option value="supabase">Supabase</option>
              <option value="firebase">Firebase</option>
              <option value="stripe">Stripe</option>
              <option value="api">API</option>
              <option value="manual">Manual</option>
            </select>
            <select
              className="select"
              value={segmentId}
              onChange={(e) => setSegmentId(e.target.value)}
              aria-label="Filter by segment"
            >
              <option value="">All segments</option>
              {segments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.matchCount})
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading && users.length === 0 ? (
          <div className="panel-pad stack-xs">
            <div className="skeleton-row" />
            <div className="skeleton-row" />
            <div className="skeleton-row" />
          </div>
        ) : users.length === 0 ? (
          <div className="state-box">
            <span>No users match these filters.</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setQ("");
                setPlan("");
                setSource("");
                setBillingStatus("");
                setSegmentId("");
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Source</th>
                  <th>Plan</th>
                  <th>Billing</th>
                  <th>MRR</th>
                  <th>Credits</th>
                  <th>Last active</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr
                    key={u.id}
                    className="is-clickable"
                    onClick={() => openUser(u.id)}
                  >
                    <td>
                      <div className="stack-xs" style={{ gap: "2px" }}>
                        <span style={{ color: "var(--color-ink)", fontWeight: 500 }}>
                          {u.name || u.externalId}
                        </span>
                        <span className="measured">{u.email || u.externalId}</span>
                      </div>
                    </td>
                    <td>
                      <span className="chip chip-cool">{u.source}</span>
                    </td>
                    <td style={{ color: "var(--color-ink)" }}>{u.plan}</td>
                    <td>
                      <span className={statusChipClass(u.billingStatus)}>
                        {u.billingStatus.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="mono-value">{formatMoney(u.mrrCents)}</td>
                    <td className="mono-value">{u.credits ?? "—"}</td>
                    <td className="measured">{formatRelativeTime(u.lastActiveAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showAdd && (
        <div className="drawer-backdrop" onClick={() => setShowAdd(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <h2>Add user</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Close"
                onClick={() => setShowAdd(false)}
              >
                <X size={16} />
              </button>
            </div>
            <form className="drawer-body" onSubmit={handleCreateUser}>
              <div className="field">
                <label htmlFor="u-ext">External user ID</label>
                <input
                  id="u-ext"
                  className="input"
                  required
                  placeholder="usr_123"
                  value={newUser.externalId}
                  onChange={(e) => setNewUser({ ...newUser, externalId: e.target.value })}
                />
              </div>
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="u-name">Name</label>
                  <input
                    id="u-name"
                    className="input"
                    value={newUser.name}
                    onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="u-email">Email</label>
                  <input
                    id="u-email"
                    type="email"
                    className="input"
                    value={newUser.email}
                    onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="u-plan">Plan</label>
                  <select
                    id="u-plan"
                    className="select"
                    value={newUser.plan}
                    onChange={(e) => setNewUser({ ...newUser, plan: e.target.value })}
                  >
                    <option value="free">Free</option>
                    <option value="starter">Starter</option>
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="u-bill">Billing status</label>
                  <select
                    id="u-bill"
                    className="select"
                    value={newUser.billingStatus}
                    onChange={(e) => setNewUser({ ...newUser, billingStatus: e.target.value })}
                  >
                    <option value="none">None</option>
                    <option value="trialing">Trialing</option>
                    <option value="active">Active</option>
                    <option value="past_due">Past due</option>
                    <option value="canceled">Canceled</option>
                  </select>
                </div>
              </div>
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="u-mrr">MRR (cents)</label>
                  <input
                    id="u-mrr"
                    type="number"
                    className="input"
                    value={newUser.mrrCents}
                    onChange={(e) => setNewUser({ ...newUser, mrrCents: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="u-credits">Credits</label>
                  <input
                    id="u-credits"
                    type="number"
                    className="input"
                    value={newUser.credits}
                    onChange={(e) => setNewUser({ ...newUser, credits: e.target.value })}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="u-tags">Tags (comma separated)</label>
                <input
                  id="u-tags"
                  className="input"
                  placeholder="paid, beta"
                  value={newUser.tags}
                  onChange={(e) => setNewUser({ ...newUser, tags: e.target.value })}
                />
              </div>
              <button type="submit" className="btn btn-primary">
                Save user
              </button>
            </form>
          </div>
        </div>
      )}

      {(selectedUser || detailLoading) && (
        <div className="drawer-backdrop" onClick={() => setSelectedUser(null)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <h2>{selectedUser?.name || selectedUser?.externalId || "Loading…"}</h2>
                {selectedUser && (
                  <span className="measured">{selectedUser.email || selectedUser.externalId}</span>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Close"
                onClick={() => setSelectedUser(null)}
              >
                <X size={16} />
              </button>
            </div>

            {selectedUser && (
              <div className="drawer-body">
                <div className="row-wrap">
                  <span className="chip chip-cool">{selectedUser.source}</span>
                  <span className="chip">{selectedUser.plan}</span>
                  <span className={statusChipClass(selectedUser.billingStatus)}>
                    {selectedUser.billingStatus.replace(/_/g, " ")}
                  </span>
                  <span className="mono-value">{formatMoney(selectedUser.mrrCents)} MRR</span>
                  <span className="mono-value">{selectedUser.credits ?? "—"} credits</span>
                </div>

                <div className="stack-xs">
                  <span className="field-label">Tags</span>
                  <div className="row-wrap">
                    {selectedUser.tags.length === 0 ? (
                      <span className="field-hint">No tags</span>
                    ) : (
                      selectedUser.tags.map((t) => (
                        <span key={t} className="chip chip-accent">
                          {t}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="stack-xs">
                  <span className="field-label">Preferences</span>
                  <div className="row-wrap">
                    <span className={selectedUser.preferences.inApp ? "chip chip-ok" : "chip chip-bad"}>
                      In-app {selectedUser.preferences.inApp ? "on" : "muted"}
                    </span>
                    <span className={selectedUser.preferences.email ? "chip chip-ok" : "chip chip-bad"}>
                      Email {selectedUser.preferences.email ? "on" : "muted"}
                    </span>
                  </div>
                </div>

                <hr className="divider" />

                <form className="stack-sm" onSubmit={handleSendDirect}>
                  <span className="panel-title">Send direct notification</span>
                  <div className="field">
                    <label htmlFor="dm-title">Title</label>
                    <input
                      id="dm-title"
                      className="input"
                      required
                      placeholder="Hi {{name}}, quick update"
                      value={directMsg.title}
                      onChange={(e) => setDirectMsg({ ...directMsg, title: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="dm-body">Message</label>
                    <textarea
                      id="dm-body"
                      className="textarea"
                      required
                      placeholder="Your {{plan}} account has new credits."
                      value={directMsg.body}
                      onChange={(e) => setDirectMsg({ ...directMsg, body: e.target.value })}
                    />
                  </div>
                  <div className="row-between">
                    <div className="row-wrap">
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={directMsg.inApp}
                          onChange={(e) => setDirectMsg({ ...directMsg, inApp: e.target.checked })}
                        />
                        <span>In-app bell</span>
                      </label>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={directMsg.email}
                          onChange={(e) => setDirectMsg({ ...directMsg, email: e.target.checked })}
                        />
                        <span>Email</span>
                      </label>
                    </div>
                    <button type="submit" className="btn btn-primary btn-sm">
                      <Send size={14} aria-hidden="true" />
                      <span>Send</span>
                    </button>
                  </div>
                </form>

                <hr className="divider" />

                <div className="stack-xs">
                  <span className="panel-title">Notification history</span>
                  {selectedUser.notifications.length === 0 ? (
                    <span className="field-hint">No notifications sent to this user yet.</span>
                  ) : (
                    <div className="stack-xs">
                      {selectedUser.notifications.map((n) => (
                        <div key={n.id} className="bell-preview-shell">
                          <div className="row-between">
                            <span style={{ color: "var(--color-ink)", fontWeight: 500, fontSize: "var(--text-sm)" }}>
                              {n.title}
                            </span>
                            <span className={statusChipClass(n.status)}>{n.status.replace(/_/g, " ")}</span>
                          </div>
                          <span className="field-hint">{n.body}</span>
                          <span className="measured">
                            {n.channel} · {formatRelativeTime(n.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <hr className="divider" />

                <div className="row-between">
                  <span className="field-hint">Attributes: {JSON.stringify(selectedUser.attributes)}</span>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleDeleteUser(selectedUser.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Delete user</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={<div className="skeleton-row" />}>
      <UsersContent />
    </Suspense>
  );
}
