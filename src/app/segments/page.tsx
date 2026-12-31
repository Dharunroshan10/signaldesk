"use client";

import Link from "next/link";
import { Plus, Send, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  SEGMENT_FIELD_OPTIONS,
  SEGMENT_OPERATOR_OPTIONS,
  type SegmentRule,
} from "@/lib/segments";
import { statusChipClass } from "@/lib/format";

interface SegmentItem {
  id: string;
  name: string;
  description: string;
  matchType: "all" | "any";
  rules: SegmentRule[];
  matchCount: number;
}

interface PreviewUser {
  id: string;
  externalId: string;
  name: string | null;
  email: string | null;
  plan: string;
  billingStatus: string;
  source: string;
  credits: number | null;
}

export default function SegmentsPage() {
  const [segments, setSegments] = useState<SegmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [matchType, setMatchType] = useState<"all" | "any">("all");
  const [rules, setRules] = useState<SegmentRule[]>([
    { field: "plan", operator: "equals", value: "pro" },
  ]);

  const [previewCount, setPreviewCount] = useState<number>(0);
  const [totalUsers, setTotalUsers] = useState<number>(0);
  const [previewUsers, setPreviewUsers] = useState<PreviewUser[]>([]);

  async function loadSegments() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/segments", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setSegments(json.segments ?? []);
      setTotalUsers(json.totalUsers ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load segments");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSegments();
  }, []);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/segments/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ matchType, rules }),
        });
        if (res.ok) {
          const json = await res.json();
          setPreviewCount(json.matchCount ?? 0);
          setTotalUsers(json.totalUsers ?? 0);
          setPreviewUsers(json.users ?? []);
        }
      } catch {
        // ignore transient preview error
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [matchType, rules]);

  function updateRule(idx: number, patch: Partial<SegmentRule>) {
    setRules((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/segments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description, matchType, rules }),
    });
    if (res.ok) {
      setName("");
      setDescription("");
      setFeedback("Segment saved.");
      await loadSegments();
    } else {
      const errJson = await res.json().catch(() => ({}));
      setError(errJson.error || "Failed to create segment");
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this segment?")) return;
    const res = await fetch(`/api/segments/${id}`, { method: "DELETE" });
    if (res.ok) await loadSegments();
  }

  return (
    <>
      <div className="page-header">
        <div className="page-header-copy">
          <h1>Segments</h1>
          <p className="page-subtitle">
            Group synced users dynamically by plan, billing state, credits, backend source, or tags.
          </p>
        </div>
      </div>

      {feedback && <div className="state-ok" role="status">{feedback}</div>}
      {error && (
        <div className="state-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-sm" onClick={loadSegments}>Retry</button>
        </div>
      )}

      <div className="split-aside">
        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">Rule builder</span>
            <span className="chip chip-cool">
              Matches {previewCount} of {totalUsers} users
            </span>
          </div>
          <form className="panel-pad stack-md" onSubmit={handleSave}>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="seg-name">Segment name</label>
                <input
                  id="seg-name"
                  className="input"
                  required
                  placeholder="Pro users low on credits"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="seg-match">Match logic</label>
                <select
                  id="seg-match"
                  className="select"
                  value={matchType}
                  onChange={(e) => setMatchType(e.target.value as "all" | "any")}
                >
                  <option value="all">Match all rules (AND)</option>
                  <option value="any">Match any rule (OR)</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="seg-desc">Description</label>
              <input
                id="seg-desc"
                className="input"
                placeholder="Used for targeted upgrade alerts or feature announcements."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="stack-xs">
              <div className="row-between">
                <span className="field-label">Filter rules</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setRules((prev) => [
                      ...prev,
                      { field: "billingStatus", operator: "equals", value: "active" },
                    ])
                  }
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Add rule</span>
                </button>
              </div>

              {rules.map((rule, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) auto",
                    gap: "var(--space-xs)",
                    alignItems: "center",
                  }}
                >
                  <select
                    className="select"
                    value={rule.field}
                    aria-label="Rule field"
                    onChange={(e) => updateRule(idx, { field: e.target.value })}
                  >
                    {SEGMENT_FIELD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select"
                    value={rule.operator}
                    aria-label="Rule operator"
                    onChange={(e) =>
                      updateRule(idx, {
                        operator: e.target.value as SegmentRule["operator"],
                      })
                    }
                  >
                    {SEGMENT_OPERATOR_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input"
                    aria-label="Rule value"
                    placeholder={rule.operator === "exists" ? "optional" : "value"}
                    disabled={rule.operator === "exists"}
                    value={rule.value}
                    onChange={(e) => updateRule(idx, { value: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label="Remove rule"
                    onClick={() => setRules((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            <div className="row-between">
              <span className="field-hint">
                Preview updates live against your SQLite user records.
              </span>
              <button type="submit" className="btn btn-primary">
                Save segment
              </button>
            </div>
          </form>

          <hr className="divider" />
          <div className="panel-head">
            <span className="panel-title">Matching preview ({previewCount})</span>
          </div>
          {previewUsers.length === 0 ? (
            <div className="state-box">No users currently match these rules.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Plan</th>
                    <th>Billing</th>
                    <th>Credits</th>
                  </tr>
                </thead>
                <tbody>
                  {previewUsers.map((u) => (
                    <tr key={u.id}>
                      <td>{u.name || u.email || u.externalId}</td>
                      <td>{u.plan}</td>
                      <td>
                        <span className={statusChipClass(u.billingStatus)}>
                          {u.billingStatus.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="mono-value">{u.credits ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">Saved segments</span>
            <span className="measured">{segments.length} total</span>
          </div>
          <div className="panel-pad stack-sm">
            {loading && segments.length === 0 ? (
              <div className="skeleton-row" />
            ) : segments.length === 0 ? (
              <div className="state-box">Create your first segment using the builder.</div>
            ) : (
              segments.map((seg) => (
                <div key={seg.id} className="bell-preview-shell">
                  <div className="row-between">
                    <span style={{ color: "var(--color-ink)", fontWeight: 500 }}>
                      {seg.name}
                    </span>
                    <span className="chip chip-accent">{seg.matchCount} users</span>
                  </div>
                  {seg.description && <span className="field-hint">{seg.description}</span>}
                  <div className="row-wrap">
                    {seg.rules.map((r, i) => (
                      <span key={i} className="chip chip-cool">
                        {r.field} {r.operator.replace(/_/g, " ")} {r.value}
                      </span>
                    ))}
                  </div>
                  <div className="row-between" style={{ marginTop: "4px" }}>
                    <Link
                      href={`/users?segmentId=${seg.id}`}
                      className="btn btn-ghost btn-sm"
                    >
                      View users
                    </Link>
                    <div className="row-wrap">
                      <Link
                        href={`/campaigns?segmentId=${seg.id}`}
                        className="btn btn-sm"
                      >
                        <Send size={13} aria-hidden="true" />
                        <span>Send message</span>
                      </Link>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Delete ${seg.name}`}
                        onClick={() => handleDelete(seg.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </>
  );
}
