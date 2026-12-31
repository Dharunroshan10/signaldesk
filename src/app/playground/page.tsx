"use client";

import { Bell, CheckCheck, Send, Zap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { formatRelativeTime } from "@/lib/format";

interface UserOption {
  id: string;
  externalId: string;
  name: string | null;
  email: string | null;
  plan: string;
  billingStatus: string;
}

interface WidgetNotif {
  id: string;
  category: string;
  title: string;
  body: string;
  actionUrl: string | null;
  status: string;
  createdAt: string;
}

interface WidgetPrefs {
  inApp: boolean;
  email: boolean;
  webPush?: boolean;
  categories: { product: boolean; billing: boolean; system: boolean; marketing: boolean };
}

export default function PlaygroundPage() {
  const [publicKey, setPublicKey] = useState("");
  const [users, setUsers] = useState<UserOption[]>([]);
  const [selectedExtId, setSelectedExtId] = useState("");
  const [notifications, setNotifications] = useState<WidgetNotif[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<WidgetPrefs>({
    inApp: true,
    email: true,
    webPush: true,
    categories: { product: true, billing: true, system: true, marketing: true },
  });
  const [alsoSendPush, setAlsoSendPush] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [bellOpen, setBellOpen] = useState(true);
  const [bellTab, setBellTab] = useState<"inbox" | "prefs">("inbox");
  const [streamStatus, setStreamStatus] = useState("idle");

  const [title, setTitle] = useState("Your AI render is ready");
  const [body, setBody] = useState("Exported 4 high-resolution frames to your workspace.");
  const [category, setCategory] = useState<"product" | "billing" | "system" | "marketing">("product");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/settings", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/users", { cache: "no-store" }).then((r) => r.json()),
    ]).then(([sJson, uJson]) => {
      setPublicKey(sJson.workspace?.publicKey ?? "");
      const list = uJson.users ?? [];
      setUsers(list);
      if (list[0]) setSelectedExtId(list[0].externalId);
    });
  }, []);

  const fetchWidget = useCallback(async () => {
    if (!publicKey || !selectedExtId) return;
    const url = `/api/v1/widget/notifications?publicKey=${encodeURIComponent(
      publicKey
    )}&userId=${encodeURIComponent(selectedExtId)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setNotifications(json.notifications ?? []);
      setUnreadCount(json.unreadCount ?? 0);
      if (json.preferences) setPrefs(json.preferences);
    }
  }, [publicKey, selectedExtId]);

  useEffect(() => {
    fetchWidget();
  }, [fetchWidget]);

  useEffect(() => {
    if (!publicKey || !selectedExtId) {
      setStreamStatus("idle");
      return;
    }
    setStreamStatus("connecting");
    const es = new EventSource(
      `/api/v1/widget/stream?publicKey=${encodeURIComponent(
        publicKey
      )}&userId=${encodeURIComponent(selectedExtId)}`
    );
    es.addEventListener("ready", () => setStreamStatus("live"));
    es.onmessage = () => fetchWidget();
    es.onerror = () => setStreamStatus("reconnecting");
    return () => {
      es.close();
    };
  }, [publicKey, selectedExtId, fetchWidget]);

  async function updateNotif(id: string, status: "read" | "archived") {
    await fetch(`/api/v1/widget/notifications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicKey, userId: selectedExtId, status }),
    });
    await fetchWidget();
  }

  async function markAllRead() {
    await fetch("/api/v1/widget/notifications/mark-all-read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicKey, userId: selectedExtId }),
    });
    await fetchWidget();
  }

  async function savePrefs(next: WidgetPrefs) {
    setPrefs(next);
    await fetch("/api/v1/widget/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicKey, userId: selectedExtId, preferences: next }),
    });
  }

  async function enableBrowserPush() {
    if (!publicKey || !selectedExtId) return;
    setPushStatus("Requesting permission…");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setPushStatus("Browser does not support Web Push.");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatus("Notification permission denied.");
        return;
      }
      const vapidRes = await fetch(
        `/api/v1/widget/push/vapid-key?publicKey=${encodeURIComponent(publicKey)}`
      );
      const { vapidPublicKey } = await vapidRes.json();
      if (!vapidPublicKey) throw new Error("Missing VAPID key");

      const padding = "=".repeat((4 - (vapidPublicKey.length % 4)) % 4);
      const base64 = (vapidPublicKey + padding).replace(/-/g, "+").replace(/_/g, "/");
      const rawData = window.atob(base64);
      const appServerKey = new Uint8Array(rawData.length);
      for (let i = 0; i < rawData.length; i++) appServerKey[i] = rawData.charCodeAt(i);

      await navigator.serviceWorker.register("/sw.js");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey,
      });

      const saveRes = await fetch("/api/v1/widget/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicKey,
          userId: selectedExtId,
          subscription: sub.toJSON(),
        }),
      });
      if (!saveRes.ok) throw new Error("Failed to save subscription");
      setPushStatus("Subscribed! Enable 'Also send Web Push' below to test.");
      setAlsoSendPush(true);
    } catch (err) {
      setPushStatus(err instanceof Error ? err.message : "Push setup failed");
    }
  }

  async function sendInstant(e: React.FormEvent) {
    e.preventDefault();
    const targetUser = users.find((u) => u.externalId === selectedExtId);
    if (!targetUser) return;
    setSending(true);
    setFeedback(null);
    try {
      const channels = ["in_app", ...(alsoSendPush ? ["web_push"] : [])];
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `Playground: ${title}`,
          audienceType: "user",
          endUserId: targetUser.id,
          channels,
          category,
          title,
          body,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setFeedback(
          `Dispatched: ${json.summary.deliveredCount} delivered, ${json.summary.skippedCount} skipped, ${json.summary.failedCount} failed.`
        );
        await fetchWidget();
      }
    } finally {
      setSending(false);
    }
  }

  async function fireSampleEvent(eventName: string) {
    setFeedback(null);
    const res = await fetch("/api/automations/test-event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventName, externalUserId: selectedExtId }),
    });
    const json = await res.json();
    if (res.ok) {
      setFeedback(`Event "${eventName}" triggered ${json.triggeredCount} rule(s).`);
      await fetchWidget();
    }
  }

  const activeUser = users.find((u) => u.externalId === selectedExtId);

  return (
    <>
      <div className="page-header">
        <div className="page-header-copy">
          <h1>Live bell playground</h1>
          <p className="page-subtitle">
            Preview how end users experience your embeddable SignalDesk Bell with real SSE updates.
          </p>
        </div>
        <span className={streamStatus === "live" ? "chip chip-ok" : "chip chip-cool"}>
          Stream: {streamStatus}
        </span>
      </div>

      {feedback && <div className="state-ok" role="status">{feedback}</div>}

      <div className="split-compose">
        <section className="host-frame">
          <div className="host-bar">
            <div className="row-wrap">
              <span style={{ color: "var(--color-ink)", fontWeight: 500, fontSize: "var(--text-sm)" }}>
                Host SaaS app preview
              </span>
              <select
                className="select"
                style={{ width: "auto", minWidth: "200px" }}
                value={selectedExtId}
                disabled={users.length === 0}
                onChange={(e) => setSelectedExtId(e.target.value)}
                aria-label="Impersonate synced user"
              >
                {users.length === 0 ? (
                  <option value="">No users synced yet</option>
                ) : (
                  users.map((u) => (
                    <option key={u.id} value={u.externalId}>
                      {u.name || u.externalId} ({u.plan})
                    </option>
                  ))
                )}
              </select>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Toggle notification bell"
              onClick={() => setBellOpen((o) => !o)}
            >
              <Bell size={14} aria-hidden="true" />
              <span className="mono-value">{unreadCount}</span>
            </button>
          </div>

          <div className="host-content">
            {activeUser && (
              <div className="row-wrap">
                <span className="chip">{activeUser.plan} plan</span>
                <span className="chip chip-cool">{activeUser.billingStatus.replace(/_/g, " ")}</span>
                <span className="measured">{activeUser.externalId}</span>
              </div>
            )}

            {bellOpen && (
              <div className="panel" style={{ maxWidth: "460px", width: "100%", marginLeft: "auto" }}>
                <div className="panel-head">
                  <span className="panel-title">Notifications ({unreadCount} unread)</span>
                  <div className="row-wrap">
                    <button
                      type="button"
                      className={`btn btn-sm ${bellTab === "inbox" ? "btn-primary" : "btn-ghost"}`}
                      onClick={() => setBellTab("inbox")}
                    >
                      Inbox
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${bellTab === "prefs" ? "btn-primary" : "btn-ghost"}`}
                      onClick={() => setBellTab("prefs")}
                    >
                      Prefs
                    </button>
                    {bellTab === "inbox" && unreadCount > 0 && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={markAllRead}>
                        <CheckCheck size={14} aria-hidden="true" />
                        <span>Read all</span>
                      </button>
                    )}
                  </div>
                </div>

                {bellTab === "inbox" ? (
                  <div className="panel-pad stack-xs" style={{ maxHeight: "360px", overflowY: "auto" }}>
                    {notifications.length === 0 ? (
                      <div className="state-box">
                        {users.length === 0
                          ? "Connect your app or add a user first to test the live notification bell."
                          : "No in-app notifications for this user yet."}
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className="bell-preview-shell"
                          style={{
                            background:
                              n.status === "delivered"
                                ? "var(--color-accent-soft)"
                                : "var(--color-paper-2)",
                            borderColor:
                              n.status === "delivered"
                                ? "var(--color-accent-border)"
                                : "var(--color-rule)",
                          }}
                        >
                          <div className="row-between">
                            <span style={{ color: "var(--color-ink)", fontWeight: 500, fontSize: "var(--text-sm)" }}>
                              {n.title}
                            </span>
                            <span className="measured">{formatRelativeTime(n.createdAt)}</span>
                          </div>
                          <span style={{ color: "var(--color-ink-2)", fontSize: "var(--text-xs)", lineHeight: 1.5 }}>
                            {n.body}
                          </span>
                          <div className="row-between">
                            <span className="chip chip-cool">{n.category}</span>
                            <div className="row-wrap">
                              {n.status === "delivered" && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => updateNotif(n.id, "read")}
                                >
                                  Mark read
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => updateNotif(n.id, "archived")}
                              >
                                Archive
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="panel-pad stack-sm">
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={prefs.inApp}
                        onChange={(e) => savePrefs({ ...prefs, inApp: e.target.checked })}
                      />
                      <span>In-app notifications</span>
                    </label>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={prefs.email}
                        onChange={(e) => savePrefs({ ...prefs, email: e.target.checked })}
                      />
                      <span>Email notifications</span>
                    </label>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={prefs.webPush !== false}
                        onChange={(e) => savePrefs({ ...prefs, webPush: e.target.checked })}
                      />
                      <span>Phone / browser push</span>
                    </label>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!selectedExtId}
                      onClick={enableBrowserPush}
                    >
                      Enable browser push
                    </button>
                    {pushStatus && <span className="field-hint">{pushStatus}</span>}
                    <hr className="divider" />
                    {(["product", "billing", "system", "marketing"] as const).map((cat) => (
                      <label key={cat} className="switch">
                        <input
                          type="checkbox"
                          checked={prefs.categories[cat]}
                          onChange={(e) =>
                            savePrefs({
                              ...prefs,
                              categories: { ...prefs.categories, [cat]: e.target.checked },
                            })
                          }
                        />
                        <span>Allow {cat} notifications</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">Send live event</span>
          </div>
          <div className="panel-pad stack-md">
            <form className="stack-sm" onSubmit={sendInstant}>
              <div className="field">
                <label htmlFor="pg-cat">Category</label>
                <select
                  id="pg-cat"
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
              <div className="field">
                <label htmlFor="pg-title">Notification title</label>
                <input
                  id="pg-title"
                  className="input"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="pg-body">Message</label>
                <textarea
                  id="pg-body"
                  className="textarea"
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={alsoSendPush}
                  onChange={(e) => setAlsoSendPush(e.target.checked)}
                />
                <span>Also send Web Push (phone/desktop banner)</span>
              </label>
              <button type="submit" className="btn btn-primary" disabled={sending || !selectedExtId}>
                <Send size={14} aria-hidden="true" />
                <span>{sending ? "Pushing…" : "Push to bell now"}</span>
              </button>
            </form>

            <hr className="divider" />

            <div className="stack-xs">
              <span className="field-label">Trigger real automation events</span>
              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!selectedExtId}
                  onClick={() => fireSampleEvent("stripe.payment_failed")}
                >
                  <Zap size={13} aria-hidden="true" />
                  <span>stripe.payment_failed</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!selectedExtId}
                  onClick={() => fireSampleEvent("credits.depleted")}
                >
                  <Zap size={13} aria-hidden="true" />
                  <span>credits.depleted</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!selectedExtId}
                  onClick={() => fireSampleEvent("supabase.user_created")}
                >
                  <Zap size={13} aria-hidden="true" />
                  <span>supabase.user_created</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
