"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Cable,
  Filter,
  LayoutDashboard,
  Menu,
  Play,
  ScrollText,
  Send,
  Settings,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";

const NAV_GROUPS = [
  {
    title: "Monitor",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard },
      { href: "/playground", label: "Live playground", icon: Play },
      { href: "/logs", label: "Delivery logs", icon: ScrollText },
    ],
  },
  {
    title: "Audience",
    items: [
      { href: "/users", label: "Users CRM", icon: Users },
      { href: "/segments", label: "Segments", icon: Filter },
    ],
  },
  {
    title: "Messaging",
    items: [
      { href: "/campaigns", label: "Campaigns", icon: Send },
      { href: "/automations", label: "Automations", icon: Zap },
    ],
  },
  {
    title: "System",
    items: [
      { href: "/connectors", label: "Connectors", icon: Cable },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  "/": "Overview",
  "/users": "Users CRM",
  "/segments": "Segments",
  "/campaigns": "Campaigns",
  "/automations": "Automations",
  "/connectors": "Connectors",
  "/logs": "Delivery logs",
  "/playground": "Live bell playground",
  "/settings": "Settings",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("My Workspace");

  useEffect(() => {
    let active = true;
    const loadWorkspace = () => {
      fetch("/api/settings", { cache: "no-store" })
        .then((r) => r.json())
        .then((json) => {
          if (active && json?.workspace?.name) {
            setWorkspaceName(json.workspace.name);
          }
        })
        .catch(() => {});
    };
    loadWorkspace();
    window.addEventListener("signaldesk:workspace-updated", loadWorkspace);
    return () => {
      active = false;
      window.removeEventListener("signaldesk:workspace-updated", loadWorkspace);
    };
  }, []);

  const pageTitle = ROUTE_TITLES[pathname] ?? "SignalDesk";

  return (
    <div className="app-frame">
      <div
        className={`mobile-nav-backdrop ${navOpen ? "is-open" : ""}`}
        onClick={() => setNavOpen(false)}
      />

      <aside className={`sidebar ${navOpen ? "is-open" : ""}`} aria-label="Primary navigation">
        <div className="row-between">
          <Link href="/" className="brand-mark" aria-label="SignalDesk home">
            <span className="brand-glyph" aria-hidden="true">
              <Bell size={14} />
            </span>
            <span>SignalDesk</span>
          </Link>
          <button
            type="button"
            className="btn btn-ghost btn-sm mobile-menu-btn"
            aria-label="Close navigation"
            onClick={() => setNavOpen(false)}
          >
            <X size={16} />
          </button>
        </div>

        <nav className="stack-md">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="nav-group">
              <div className="nav-section-title">{group.title}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`nav-link ${active ? "is-active" : ""}`}
                    onClick={() => setNavOpen(false)}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <span className="workspace-label">Active workspace</span>
          <span className="workspace-name">{workspaceName}</span>
        </div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-sm mobile-menu-btn"
              aria-label="Open navigation"
              onClick={() => setNavOpen(true)}
            >
              <Menu size={16} />
            </button>
            <span className="topbar-title">{pageTitle}</span>
          </div>
          <div className="topbar-actions">
            <Link href="/playground" className="btn btn-sm">
              <Bell size={14} aria-hidden="true" />
              <span>Test bell</span>
            </Link>
            <Link href="/campaigns" className="btn btn-primary btn-sm">
              <Send size={14} aria-hidden="true" />
              <span>New notification</span>
            </Link>
          </div>
        </header>

        <main className="page-body">{children}</main>
      </div>
    </div>
  );
}
