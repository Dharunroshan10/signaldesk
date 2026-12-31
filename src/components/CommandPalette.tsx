"use client";

import {
  Bell,
  Cable,
  Filter,
  LayoutDashboard,
  Play,
  ScrollText,
  Search,
  Send,
  Settings,
  Users,
  Zap,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const COMMANDS = [
  { href: "/", label: "Go to Overview", group: "Navigation", keywords: "home dashboard metrics", icon: LayoutDashboard },
  { href: "/users", label: "Go to Users CRM", group: "Navigation", keywords: "customers audience crm", icon: Users },
  { href: "/segments", label: "Go to Segments", group: "Navigation", keywords: "groups filters rules paid free", icon: Filter },
  { href: "/campaigns", label: "Compose new notification", group: "Actions", keywords: "campaigns broadcast email send", icon: Send },
  { href: "/automations", label: "Manage Automations", group: "Navigation", keywords: "triggers events rules webhooks", icon: Zap },
  { href: "/connectors", label: "Connect web app or backend", group: "Actions", keywords: "connectors supabase firebase stripe sdk api key", icon: Cable },
  { href: "/playground", label: "Open Live Bell Playground", group: "Actions", keywords: "test bell sse widget preview", icon: Play },
  { href: "/logs", label: "Inspect Delivery Logs", group: "Navigation", keywords: "events webhooks history debug", icon: ScrollText },
  { href: "/settings", label: "Workspace API Keys & Email Settings", group: "System", keywords: "keys secrets smtp resend clear reset", icon: Settings },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && open) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const filtered = COMMANDS.filter((c) =>
    `${c.label} ${c.group} ${c.keywords} ${c.href}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="cmd-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-input-row">
          <Search size={16} aria-hidden="true" style={{ color: "var(--color-muted)" }} />
          <input
            type="text"
            className="cmd-input"
            autoFocus
            placeholder="Jump to page or action…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search commands"
          />
          <button type="button" className="kbd" onClick={onClose} style={{ cursor: "pointer" }}>
            Esc
          </button>
        </div>
        <div className="cmd-list">
          {filtered.length === 0 ? (
            <div className="state-box" style={{ padding: "var(--space-md)" }}>
              No matching commands.
            </div>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.href}
                  type="button"
                  className="cmd-item"
                  onClick={() => {
                    router.push(item.href);
                    onClose();
                  }}
                >
                  <span className="nav-link-inner">
                    <Icon size={15} aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  <span className="measured">{item.group}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function BellBrandMark() {
  return (
    <span className="brand-glyph" aria-hidden="true">
      <Bell size={14} />
    </span>
  );
}
