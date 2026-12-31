export function getBellSdkScript(): string {
  return `/* SignalDesk Embeddable Notification Bell SDK v1.1.0 (Works with or without a backend) */
(function () {
  if (typeof window === "undefined") return;

  var currentScript = document.currentScript || null;
  var activeInstance = null;

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function timeAgo(iso) {
    var d = new Date(iso);
    var diff = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    if (diff < 60) return "just now";
    if (diff < 3600) return Math.floor(diff / 60) + "m ago";
    if (diff < 86400) return Math.floor(diff / 3600) + "h ago";
    return Math.floor(diff / 86400) + "d ago";
  }

  function getOrCreateVisitorId(publicKey) {
    var key = "sd_visitor_id_" + String(publicKey).slice(0, 16);
    try {
      var saved = window.localStorage.getItem(key);
      if (saved) return saved;
      var rand = (typeof crypto !== "undefined" && crypto.randomUUID)
        ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
      var id = "web_" + rand;
      window.localStorage.setItem(key, id);
      return id;
    } catch (e) {
      return "web_" + Math.random().toString(36).slice(2, 12);
    }
  }

  function inferApiBase(scriptEl) {
    try {
      if (scriptEl && scriptEl.src) {
        return new URL(scriptEl.src).origin;
      }
    } catch (e) {}
    return "";
  }

  function init(options) {
    var cfg = options || {};
    var publicKey = cfg.publicKey;
    if (!publicKey) {
      console.error("[SignalDesk] publicKey is required.");
      return null;
    }

    var userId = cfg.userId || getOrCreateVisitorId(publicKey);
    var apiBase = (cfg.apiBase || inferApiBase(currentScript) || window.location.origin).replace(/\\/$/, "");
    var floating = !cfg.container;
    var mount = typeof cfg.container === "string"
      ? document.querySelector(cfg.container)
      : cfg.container;

    if (!mount) {
      mount = document.createElement("div");
      mount.style.position = "fixed";
      mount.style.bottom = "20px";
      mount.style.right = "20px";
      mount.style.zIndex = "99999";
      document.body.appendChild(mount);
    }

    var shadow = mount.shadowRoot || mount.attachShadow({ mode: "open" });
    var state = {
      open: false,
      tab: "inbox",
      notifications: [],
      unreadCount: 0,
      preferences: {
        inApp: true,
        email: true,
        categories: { product: true, billing: true, system: true, marketing: true }
      }
    };

    var panelPosition = floating
      ? "bottom: calc(100% + 8px); right: 0;"
      : "top: calc(100% + 8px); right: 0;";

    var style = [
      ":host { font-family: Inter, system-ui, -apple-system, sans-serif; color: #181c24; display: inline-block; position: relative; }",
      "* { box-sizing: border-box; }",
      ".sd-wrap { position: relative; display: inline-block; }",
      ".sd-btn { position: relative; width: 40px; height: 40px; border-radius: 10px; border: 1px solid #d7dce5; background: #ffffff; color: #181c24; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 1px 2px rgba(15,23,42,0.06); }",
      ".sd-btn:hover { background: #f4f6fa; border-color: #bcc4d3; }",
      ".sd-btn:focus-visible { outline: 2px solid #3c5ce5; outline-offset: 2px; }",
      ".sd-badge { position: absolute; top: -6px; right: -6px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 99px; background: #3c5ce5; color: #ffffff; font-size: 11px; font-weight: 600; display: flex; align-items: center; justify-content: center; font-variant-numeric: tabular-nums; box-shadow: 0 1px 2px rgba(15,23,42,0.16); }",
      ".sd-panel { position: absolute; " + panelPosition + " width: 352px; max-width: calc(100vw - 24px); background: #ffffff; border: 1px solid #e1e5ed; border-radius: 12px; overflow: hidden; z-index: 99999; box-shadow: 0 12px 32px rgba(15,23,42,0.12); }",
      ".sd-head { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-bottom: 1px solid #e9edf3; background: #fafbfd; }",
      ".sd-title { font-size: 14px; font-weight: 600; margin: 0; color: #181c24; }",
      ".sd-actions { display: flex; gap: 4px; align-items: center; }",
      ".sd-link { background: none; border: 0; color: #5c6678; font-size: 12px; font-weight: 500; cursor: pointer; padding: 4px 8px; border-radius: 6px; }",
      ".sd-link:hover, .sd-link.active { color: #3c5ce5; background: #eef1fd; }",
      ".sd-list { max-height: 360px; overflow-y: auto; }",
      ".sd-item { padding: 12px 14px; border-bottom: 1px solid #eef1f6; display: flex; flex-direction: column; gap: 4px; }",
      ".sd-item.unread { background: #f6f8ff; }",
      ".sd-item-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }",
      ".sd-item-title { font-size: 13px; font-weight: 600; color: #181c24; }",
      ".sd-item-time { font-size: 11px; color: #717c8f; white-space: nowrap; font-variant-numeric: tabular-nums; }",
      ".sd-item-body { font-size: 13px; line-height: 1.48; color: #465063; }",
      ".sd-item-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 6px; }",
      ".sd-cat { font-size: 11px; font-weight: 500; color: #3c5ce5; border: 1px solid #cfd9fb; background: #eef1fd; border-radius: 999px; padding: 2px 8px; }",
      ".sd-empty { padding: 32px 16px; text-align: center; font-size: 13px; color: #717c8f; }",
      ".sd-prefs { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }",
      ".sd-pref-row { display: flex; justify-content: space-between; align-items: center; font-size: 13px; color: #313949; }"
    ].join("\\n");

    function render() {
      var unreadBadge = state.unreadCount > 0
        ? '<span class="sd-badge">' + (state.unreadCount > 99 ? "99+" : state.unreadCount) + "</span>"
        : "";

      var bodyHtml = "";
      if (state.tab === "inbox") {
        if (state.notifications.length === 0) {
          bodyHtml = '<div class="sd-empty">No notifications yet.</div>';
        } else {
          bodyHtml = state.notifications.map(function (n) {
            var isUnread = n.status === "delivered";
            return '<div class="sd-item ' + (isUnread ? "unread" : "") + '" data-id="' + escapeHtml(n.id) + '">'
              + '<div class="sd-item-top">'
              + '<span class="sd-item-title">' + escapeHtml(n.title) + "</span>"
              + '<span class="sd-item-time">' + escapeHtml(timeAgo(n.createdAt)) + "</span>"
              + "</div>"
              + '<div class="sd-item-body">' + escapeHtml(n.body) + "</div>"
              + '<div class="sd-item-foot">'
              + '<span class="sd-cat">' + escapeHtml(n.category) + "</span>"
              + '<div>'
              + (isUnread ? '<button type="button" class="sd-link" data-act="read" data-id="' + escapeHtml(n.id) + '">Mark read</button>' : "")
              + '<button type="button" class="sd-link" data-act="archive" data-id="' + escapeHtml(n.id) + '">Archive</button>'
              + "</div>"
              + "</div>"
              + "</div>";
          }).join("");
        }
      } else {
        var p = state.preferences;
        bodyHtml = '<div class="sd-prefs">'
          + '<label class="sd-pref-row"><span>In-app notifications</span><input type="checkbox" data-pref="inApp" ' + (p.inApp ? "checked" : "") + "></label>"
          + '<label class="sd-pref-row"><span>Email notifications</span><input type="checkbox" data-pref="email" ' + (p.email ? "checked" : "") + "></label>"
          + '<label class="sd-pref-row"><span>Product updates</span><input type="checkbox" data-pref="cat:product" ' + (p.categories.product ? "checked" : "") + "></label>"
          + '<label class="sd-pref-row"><span>Billing alerts</span><input type="checkbox" data-pref="cat:billing" ' + (p.categories.billing ? "checked" : "") + "></label>"
          + '<label class="sd-pref-row"><span>System alerts</span><input type="checkbox" data-pref="cat:system" ' + (p.categories.system ? "checked" : "") + "></label>"
          + '<label class="sd-pref-row"><span>Marketing</span><input type="checkbox" data-pref="cat:marketing" ' + (p.categories.marketing ? "checked" : "") + "></label>"
          + "</div>";
      }

      var panel = state.open
        ? '<div class="sd-panel" role="dialog" aria-label="Notifications">'
          + '<div class="sd-head">'
          + '<h3 class="sd-title">Notifications</h3>'
          + '<div class="sd-actions">'
          + '<button type="button" class="sd-link ' + (state.tab === "inbox" ? "active" : "") + '" data-tab="inbox">Inbox</button>'
          + '<button type="button" class="sd-link ' + (state.tab === "prefs" ? "active" : "") + '" data-tab="prefs">Prefs</button>'
          + (state.tab === "inbox" && state.unreadCount > 0 ? '<button type="button" class="sd-link" data-act="read-all">Read all</button>' : "")
          + "</div>"
          + "</div>"
          + '<div class="sd-list">' + bodyHtml + "</div>"
          + "</div>"
        : "";

      shadow.innerHTML = "<style>" + style + "</style>"
        + '<div class="sd-wrap">'
        + '<button type="button" class="sd-btn" aria-label="Open notifications" data-act="toggle">'
        + '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>'
        + unreadBadge
        + "</button>"
        + panel
        + "</div>";

      var toggleBtn = shadow.querySelector('[data-act="toggle"]');
      if (toggleBtn) toggleBtn.addEventListener("click", function () { state.open = !state.open; render(); });

      shadow.querySelectorAll("[data-tab]").forEach(function (el) {
        el.addEventListener("click", function () { state.tab = el.getAttribute("data-tab"); render(); });
      });

      var readAll = shadow.querySelector('[data-act="read-all"]');
      if (readAll) readAll.addEventListener("click", markAllRead);

      shadow.querySelectorAll('[data-act="read"]').forEach(function (el) {
        el.addEventListener("click", function () { updateStatus(el.getAttribute("data-id"), "read"); });
      });
      shadow.querySelectorAll('[data-act="archive"]').forEach(function (el) {
        el.addEventListener("click", function () { updateStatus(el.getAttribute("data-id"), "archived"); });
      });
      shadow.querySelectorAll("[data-pref]").forEach(function (el) {
        el.addEventListener("change", function () {
          var key = el.getAttribute("data-pref");
          if (key.indexOf("cat:") === 0) {
            state.preferences.categories[key.slice(4)] = el.checked;
          } else {
            state.preferences[key] = el.checked;
          }
          savePreferences();
        });
      });
    }

    function identify(profile) {
      var p = profile || {};
      return fetch(apiBase + "/api/v1/widget/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicKey: publicKey,
          userId: p.userId || userId,
          email: p.email !== undefined ? p.email : cfg.email,
          name: p.name !== undefined ? p.name : cfg.name,
          plan: p.plan !== undefined ? p.plan : cfg.plan,
          tags: p.tags || cfg.tags,
          attributes: p.attributes || cfg.attributes
        })
      }).catch(function (err) { console.error("[SignalDesk] identify failed:", err); });
    }

    function track(eventName, properties) {
      return fetch(apiBase + "/api/v1/widget/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicKey: publicKey,
          userId: userId,
          event: eventName,
          properties: properties || {}
        })
      }).catch(function (err) { console.error("[SignalDesk] track failed:", err); });
    }

    function fetchNotifications() {
      var url = apiBase + "/api/v1/widget/notifications?publicKey=" + encodeURIComponent(publicKey) + "&userId=" + encodeURIComponent(userId);
      fetch(url)
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (data && Array.isArray(data.notifications)) {
            state.notifications = data.notifications;
            state.unreadCount = data.unreadCount || 0;
            if (data.preferences) state.preferences = data.preferences;
            render();
          }
        })
        .catch(function (err) { console.error("[SignalDesk] fetch failed:", err); });
    }

    function updateStatus(id, status) {
      fetch(apiBase + "/api/v1/widget/notifications/" + encodeURIComponent(id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicKey: publicKey, userId: userId, status: status })
      }).then(fetchNotifications);
    }

    function markAllRead() {
      fetch(apiBase + "/api/v1/widget/notifications/mark-all-read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicKey: publicKey, userId: userId })
      }).then(fetchNotifications);
    }

    function savePreferences() {
      fetch(apiBase + "/api/v1/widget/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicKey: publicKey, userId: userId, preferences: state.preferences })
      }).then(render);
    }

    render();

    if (cfg.autoIdentify !== false) {
      identify({}).then(fetchNotifications);
    } else {
      fetchNotifications();
    }

    var streamUrl = apiBase + "/api/v1/widget/stream?publicKey=" + encodeURIComponent(publicKey) + "&userId=" + encodeURIComponent(userId);
    var es = null;
    if (typeof EventSource !== "undefined") {
      es = new EventSource(streamUrl);
      es.onmessage = function () { fetchNotifications(); };
    }

    activeInstance = {
      userId: userId,
      refresh: fetchNotifications,
      identify: identify,
      track: track,
      destroy: function () { if (es) es.close(); }
    };
    return activeInstance;
  }

  window.SignalDeskBell = {
    init: init,
    identify: function (profile) { return activeInstance ? activeInstance.identify(profile) : null; },
    track: function (eventName, props) { return activeInstance ? activeInstance.track(eventName, props) : null; },
    getUserId: function () { return activeInstance ? activeInstance.userId : null; }
  };

  /* Auto-init when loaded with data-public-key attribute (zero extra JS needed) */
  if (currentScript && currentScript.getAttribute("data-public-key")) {
    var autoStart = function () {
      init({
        publicKey: currentScript.getAttribute("data-public-key"),
        userId: currentScript.getAttribute("data-user-id") || undefined,
        email: currentScript.getAttribute("data-user-email") || undefined,
        name: currentScript.getAttribute("data-user-name") || undefined,
        plan: currentScript.getAttribute("data-plan") || undefined,
        apiBase: currentScript.getAttribute("data-api-base") || inferApiBase(currentScript),
        container: currentScript.getAttribute("data-container") || undefined
      });
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", autoStart);
    } else {
      autoStart();
    }
  }
})();
`;
}
