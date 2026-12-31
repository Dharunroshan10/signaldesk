"use client";

import { Bell, Mail, Send, Smartphone } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { formatRelativeTime } from "@/lib/format";
import { renderTemplate } from "@/lib/templates";

interface SegmentOption {
  id: string;
  name: string;
  matchCount: number;
}

interface UserOption {
  id: string;
  externalId: string;
  name: string | null;
  email: string | null;
  plan: string;
  credits: number | null;
}

interface CampaignRow {
  id: string;
  name: string;
  type: string;
  category: string;
  channels: string[];
  recipientCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  createdAt: string;
  segment?: { name: string } | null;
}

function CampaignsContent() {
  const searchParams = useSearchParams();
  const initialSegment = searchParams.get("segmentId") ?? "";

  const [segments, setSegments] = useState<SegmentOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [audienceType, setAudienceType] = useState<"all" | "segment" | "user">(
    initialSegment ? "segment" : "all"
  );
  const [segmentId, setSegmentId] = useState(initialSegment);
  const [endUserId, setEndUserId] = useState("");
  const [inApp, setInApp] = useState(true);
  const [email, setEmail] = useState(true);
  const [webPush, setWebPush] = useState(false);
  const [category, setCategory] = useState<"product" | "billing" | "system" | "marketing">("product");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("New update for {{plan}} plans");
  const [body, setBody] = useState(
    "Hi {{name}}, your workspace now supports priority batch runs. Remaining credits: {{credits}}."
  );
  const [actionUrl, setActionUrl] = useState("/changelog");

  async function loadAll() {
    setLoading(true);
    try {
      const [sRes, uRes, cRes] = await Promise.all([
        fetch("/api/segments", { cache: "no-store" }),
        fetch("/api/users", { cache: "no-store" }),
        fetch("/api/campaigns", { cache: "no-store" }),
      ]);
      const [sJson, uJson, cJson] = await Promise.all([sRes.json(), uRes.json(), cRes.json()]);
      setSegments(sJson.segments ?? []);
      setUsers(uJson.users ?? []);
      setCampaigns(cJson.campaigns ?? []);
      if (!segmentId && sJson.segments?.[0]) setSegmentId(sJson.segments[0].id);
      if (!endUserId && uJson.users?.[0]) setEndUserId(uJson.users[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load campaigns");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const previewUser =
    audienceType === "user"
      ? users.find((u) => u.id === endUserId) ?? users[0]
      : users[0];

  const recipientEstimate =
    audienceType === "all"
      ? users.length
      : audienceType === "segment"
      ? segments.find((s) => s.id === segmentId)?.matchCount ?? 0
      : endUserId
      ? 1
      : 0;

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const channels = [
      ...(inApp ? ["in_app"] : []),
      ...(email ? ["email"] : []),
      ...(webPush ? ["web_push"] : []),
    ];
    if (channels.length === 0) {
      setError("Select at least one delivery channel.");
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || title.trim(),
          audienceType,
          segmentId: audienceType === "segment" ? segmentId : null,
          endUserId: audienceType === "user" ? endUserId : null,
          channels,
          category,
          title,
          body,
          actionUrl: actionUrl.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setFeedback(
        `Dispatched to ${json.summary.recipientCount} users: ${json.summary.deliveredCount} delivered, ${json.summary.skippedCount} skipped by preference, ${json.summary.failedCount} failed.`
      );
      setName("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send campaign");
    } finally {
      setSending(false);
    }
  }

  function insertVar(token: string) {
    setBody((prev) => `${prev} ${token}`);
  }

  return (
    <>
      <div className="page-header">
        <div className="page-header-copy">
          <h1>Campaigns</h1>
          <p className="page-subtitle">
            Send targeted broadcasts to segments or direct notifications across in-app bell and email.
          </p>
        </div>
      </div>

      {feedback && <div className="state-ok" role="status">{feedback}</div>}
      {error && <div className="state-error" role="alert"><span>{error}</span></div>}

      <div className="split-compose">
        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">Compose notification</span>
            <span className="chip chip-accent">{recipientEstimate} recipients</span>
          </div>
          <form className="panel-pad stack-md" onSubmit={handleSend}>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="c-audience">Audience</label>
                <select
                  id="c-audience"
                  className="select"
                  value={audienceType}
                  onChange={(e) => setAudienceType(e.target.value as "all" | "segment" | "user")}
                >
                  <option value="all">All synced users ({users.length})</option>
                  <option value="segment">Specific segment</option>
                  <option value="user">Single user</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="c-category">Category</label>
                <select
                  id="c-category"
                  className="select"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as "product" | "billing" | "system" | "marketing")
                  }
                >
                  <option value="product">Product</option>
                  <option value="billing">Billing</option>
                  <option value="system">System</option>
                  <option value="marketing">Marketing</option>
                </select>
              </div>
            </div>

            {audienceType === "segment" && (
              <div className="field">
                <label htmlFor="c-seg">Target segment</label>
                <select
                  id="c-seg"
                  className="select"
                  value={segmentId}
                  onChange={(e) => setSegmentId(e.target.value)}
                >
                  {segments.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.matchCount} users)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {audienceType === "user" && (
              <div className="field">
                <label htmlFor="c-user">Target user</label>
                <select
                  id="c-user"
                  className="select"
                  value={endUserId}
                  onChange={(e) => setEndUserId(e.target.value)}
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name || u.externalId} ({u.plan})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="row-wrap">
              <span className="field-label" style={{ marginRight: "8px" }}>Channels</span>
              <label className="switch">
                <input type="checkbox" checked={inApp} onChange={(e) => setInApp(e.target.checked)} />
                <Bell size={14} aria-hidden="true" />
                <span>In-app bell</span>
              </label>
              <label className="switch">
                <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} />
                <Mail size={14} aria-hidden="true" />
                <span>Email</span>
              </label>
              <label className="switch">
                <input type="checkbox" checked={webPush} onChange={(e) => setWebPush(e.target.checked)} />
                <Smartphone size={14} aria-hidden="true" />
                <span>Web push (phone/desktop)</span>
              </label>
            </div>

            <div className="field">
              <label htmlFor="c-name">Internal campaign name (optional)</label>
              <input
                id="c-name"
                className="input"
                placeholder="Pro release announcement"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="c-title">Title / email subject</label>
              <input
                id="c-title"
                className="input"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="c-body">Body</label>
              <textarea
                id="c-body"
                className="textarea"
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
              <div className="row-wrap">
                {["{{name}}", "{{plan}}", "{{credits}}", "{{billingStatus}}"].map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    className="chip chip-btn chip-cool"
                    onClick={() => insertVar(tok)}
                  >
                    {tok}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor="c-url">Action URL (optional)</label>
              <input
                id="c-url"
                className="input"
                placeholder="/changelog"
                value={actionUrl}
                onChange={(e) => setActionUrl(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={sending || recipientEstimate === 0}
            >
              <Send size={14} aria-hidden="true" />
              <span>{sending ? "Sending…" : `Send to ${recipientEstimate} users`}</span>
            </button>
          </form>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">Live preview</span>
            <span className="measured">
              as {previewUser?.name || "sample user"}
            </span>
          </div>
          <div className="panel-pad stack-md">
            <div className="stack-xs">
              <span className="field-label">In-app bell item</span>
              <div className="bell-preview-shell">
                <div className="row-between">
                  <span style={{ color: "var(--color-ink)", fontWeight: 500, fontSize: "var(--text-sm)" }}>
                    {renderTemplate(title, { user: previewUser })}
                  </span>
                  <span className="measured">just now</span>
                </div>
                <span className="field-hint" style={{ color: "var(--color-ink-2)" }}>
                  {renderTemplate(body, { user: previewUser })}
                </span>
                <div className="row-between">
                  <span className="chip chip-cool">{category}</span>
                  {actionUrl && <span className="measured">{actionUrl}</span>}
                </div>
              </div>
            </div>

            <div className="stack-xs">
              <span className="field-label">Email summary</span>
              <div className="bell-preview-shell">
                <span className="measured">To: {previewUser?.email || "user@example.com"}</span>
                <span style={{ color: "var(--color-ink)", fontWeight: 500 }}>
                  {renderTemplate(title, { user: previewUser })}
                </span>
                <span style={{ color: "var(--color-ink-2)", fontSize: "var(--text-sm)", lineHeight: 1.5 }}>
                  {renderTemplate(body, { user: previewUser })}
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">Campaign history</span>
          <span className="measured">{campaigns.length} sent</span>
        </div>
        {loading && campaigns.length === 0 ? (
          <div className="panel-pad"><div className="skeleton-row" /></div>
        ) : campaigns.length === 0 ? (
          <div className="state-box">No campaigns sent yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Audience</th>
                  <th>Channels</th>
                  <th>Recipients</th>
                  <th>Delivered</th>
                  <th>Read</th>
                  <th>Sent</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="stack-xs" style={{ gap: "2px" }}>
                        <span style={{ color: "var(--color-ink)", fontWeight: 500 }}>{c.name}</span>
                        <span className="field-hint">{c.type} · {c.category}</span>
                      </div>
                    </td>
                    <td>{c.segment?.name || (c.type === "direct" ? "Single user" : "All users")}</td>
                    <td>
                      <div className="row-wrap">
                        {c.channels.map((ch) => (
                          <span key={ch} className="chip chip-cool">
                            {ch === "in_app" ? "In-app" : "Email"}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="mono-value">{c.recipientCount}</td>
                    <td className="mono-value">{c.deliveredCount}</td>
                    <td className="mono-value">{c.readCount}</td>
                    <td className="measured">{formatRelativeTime(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export default function CampaignsPage() {
  return (
    <Suspense fallback={<div className="skeleton-row" />}>
      <CampaignsContent />
    </Suspense>
  );
}
