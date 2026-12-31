"use client";

import { Play, Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { formatRelativeTime } from "@/lib/format";

interface AutomationItem {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  triggerEvent: string;
  segmentId: string | null;
  segment?: { id: string; name: string } | null;
  channels: string[];
  category: string;
  titleTemplate: string;
  bodyTemplate: string;
  actionUrlTemplate: string | null;
  runsCount: number;
  lastRunAt: string | null;
}

interface SegmentOption {
  id: string;
  name: string;
}

interface UserOption {
  id: string;
  externalId: string;
  name: string | null;
  plan: string;
}

export default function AutomationsPage() {
  const [rules, setRules] = useState<AutomationItem[]>([]);
  const [segments, setSegments] = useState<SegmentOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: "",
    description: "",
    triggerEvent: "ai.job_completed",
    segmentId: "",
    category: "product",
    inApp: true,
    email: false,
    webPush: false,
    titleTemplate: "Your job finished, {{name}}",
    bodyTemplate: "Result is ready in your {{plan}} workspace.",
    actionUrlTemplate: "/jobs",
  });

  const [simEvent, setSimEvent] = useState("stripe.payment_failed");
  const [simUser, setSimUser] = useState("");
  const [simRunning, setSimRunning] = useState(false);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [aRes, sRes, uRes] = await Promise.all([
        fetch("/api/automations", { cache: "no-store" }),
        fetch("/api/segments", { cache: "no-store" }),
        fetch("/api/users", { cache: "no-store" }),
      ]);
      const [aJson, sJson, uJson] = await Promise.all([aRes.json(), sRes.json(), uRes.json()]);
      setRules(aJson.automations ?? []);
      setSegments(sJson.segments ?? []);
      setUsers(uJson.users ?? []);
      if (!simUser && uJson.users?.[0]) setSimUser(uJson.users[0].externalId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load automations");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function toggleRule(rule: AutomationItem) {
    const res = await fetch(`/api/automations/${rule.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !rule.enabled }),
    });
    if (res.ok) {
      setRules((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, enabled: !rule.enabled } : r))
      );
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const channels = [
      ...(form.inApp ? ["in_app"] : []),
      ...(form.email ? ["email"] : []),
      ...(form.webPush ? ["web_push"] : []),
    ];
    if (channels.length === 0) {
      setError("Pick at least one channel.");
      return;
    }
    const res = await fetch("/api/automations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        description: form.description,
        triggerEvent: form.triggerEvent,
        segmentId: form.segmentId || null,
        channels,
        category: form.category,
        titleTemplate: form.titleTemplate,
        bodyTemplate: form.bodyTemplate,
        actionUrlTemplate: form.actionUrlTemplate || null,
      }),
    });
    if (res.ok) {
      setShowCreate(false);
      setForm({ ...form, name: "", description: "" });
      setFeedback("Automation rule created.");
      await loadAll();
    } else {
      const json = await res.json().catch(() => ({}));
      setError(json.error || "Failed to create rule");
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this automation rule?")) return;
    const res = await fetch(`/api/automations/${id}`, { method: "DELETE" });
    if (res.ok) await loadAll();
  }

  async function handleSimulate(e: React.FormEvent) {
    e.preventDefault();
    setSimRunning(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/automations/test-event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventName: simEvent, externalUserId: simUser }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setFeedback(
        `Event "${simEvent}" fired for ${json.user.name || json.user.externalId}. Rules triggered: ${json.triggeredCount}.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fire test event");
    } finally {
      setSimRunning(false);
    }
  }

  return (
    <>
      <div className="page-header">
        <div className="page-header-copy">
          <h1>Automations</h1>
          <p className="page-subtitle">
            Trigger personalized in-app or email notifications automatically from backend and Stripe events.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
          <Plus size={14} aria-hidden="true" />
          <span>New rule</span>
        </button>
      </div>

      {feedback && <div className="state-ok" role="status">{feedback}</div>}
      {error && <div className="state-error" role="alert"><span>{error}</span></div>}

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">Simulate backend event</span>
          <span className="field-hint">Tests matching rules and segment filters immediately.</span>
        </div>
        <form className="panel-pad filter-bar" onSubmit={handleSimulate}>
          <input
            className="input"
            value={simEvent}
            onChange={(e) => setSimEvent(e.target.value)}
            placeholder="Event name"
            aria-label="Event name to simulate"
          />
          <select
            className="select"
            value={simUser}
            onChange={(e) => setSimUser(e.target.value)}
            aria-label="Target user for test event"
          >
            {users.map((u) => (
              <option key={u.id} value={u.externalId}>
                {u.name || u.externalId} ({u.plan})
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-primary" disabled={simRunning || !simUser}>
            <Play size={14} aria-hidden="true" />
            <span>{simRunning ? "Firing…" : "Fire test event"}</span>
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">Automation rules</span>
          <span className="measured">{rules.filter((r) => r.enabled).length} enabled</span>
        </div>
        {loading && rules.length === 0 ? (
          <div className="panel-pad"><div className="skeleton-row" /></div>
        ) : rules.length === 0 ? (
          <div className="state-box">No automation rules yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Trigger event</th>
                  <th>Segment filter</th>
                  <th>Channels</th>
                  <th>Runs</th>
                  <th>Enabled</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="stack-xs" style={{ gap: "2px" }}>
                        <span style={{ color: "var(--color-ink)", fontWeight: 500 }}>{r.name}</span>
                        <span className="field-hint">{r.titleTemplate}</span>
                      </div>
                    </td>
                    <td>
                      <span className="chip chip-cool mono-value">{r.triggerEvent}</span>
                    </td>
                    <td>{r.segment?.name || "Any user"}</td>
                    <td>
                      <div className="row-wrap">
                        {r.channels.map((ch) => (
                          <span key={ch} className="chip">
                            {ch === "in_app" ? "In-app" : ch === "web_push" ? "Web push" : "Email"}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <div className="stack-xs" style={{ gap: "2px" }}>
                        <span className="mono-value">{r.runsCount}</span>
                        <span className="measured">{formatRelativeTime(r.lastRunAt)}</span>
                      </div>
                    </td>
                    <td>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={r.enabled}
                          onChange={() => toggleRule(r)}
                          aria-label={`Toggle ${r.name}`}
                        />
                        <span>{r.enabled ? "On" : "Off"}</span>
                      </label>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Delete ${r.name}`}
                        onClick={() => handleDelete(r.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showCreate && (
        <div className="drawer-backdrop" onClick={() => setShowCreate(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <h2>New automation rule</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Close"
                onClick={() => setShowCreate(false)}
              >
                <X size={16} />
              </button>
            </div>
            <form className="drawer-body" onSubmit={handleCreate}>
              <div className="field">
                <label htmlFor="a-name">Rule name</label>
                <input
                  id="a-name"
                  className="input"
                  required
                  placeholder="Notify when AI job finishes"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="a-ev">Trigger event</label>
                  <input
                    id="a-ev"
                    className="input"
                    required
                    value={form.triggerEvent}
                    onChange={(e) => setForm({ ...form, triggerEvent: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="a-seg">Segment filter (optional)</label>
                  <select
                    id="a-seg"
                    className="select"
                    value={form.segmentId}
                    onChange={(e) => setForm({ ...form, segmentId: e.target.value })}
                  >
                    <option value="">Any user</option>
                    {segments.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="row-wrap">
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={form.inApp}
                    onChange={(e) => setForm({ ...form, inApp: e.target.checked })}
                  />
                  <span>In-app bell</span>
                </label>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.checked })}
                  />
                  <span>Email</span>
                </label>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={form.webPush}
                    onChange={(e) => setForm({ ...form, webPush: e.target.checked })}
                  />
                  <span>Web push</span>
                </label>
              </div>
              <div className="field">
                <label htmlFor="a-title">Title template</label>
                <input
                  id="a-title"
                  className="input"
                  required
                  value={form.titleTemplate}
                  onChange={(e) => setForm({ ...form, titleTemplate: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="a-body">Body template</label>
                <textarea
                  id="a-body"
                  className="textarea"
                  required
                  value={form.bodyTemplate}
                  onChange={(e) => setForm({ ...form, bodyTemplate: e.target.value })}
                />
              </div>
              <button type="submit" className="btn btn-primary">
                Save rule
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
