"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Cable,
  ChevronRight,
  Filter,
  LayoutDashboard,
  Menu,
  Play,
  ScrollText,
  Search,
  Send,
  Settings,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { BellBrandMark, CommandPalette } from "./CommandPalette";

interface NavCounts {
  users: number;
  automations: number;
  connectors: number;
}

const NAV_GROUPS = [
  {
    title: "Monitor",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard, countKey: null },
      { href: "/playground", label: "Live playground", icon: Play, countKey: null },
      { href: "/logs", label: "Delivery logs", icon: ScrollText, countKey: null },
    ],
  },
  {
    title: "Audience",
    items: [
      { href: "/users", label: "Users CRM", icon: Users, countKey: "users" as const },
      { href: "/segments", label: "Segments", icon: Filter, countKey: null },
    ],
  },
  {
    title: "Messaging",
    items: [
      { href: "/campaigns", label: "Campaigns", icon: Send, countKey: null },
      { href: "/automations", label: "Automations", icon: Zap, countKey: "automations" as const },
    ],
  },
  {
    title: "System",
    items: [
      { href: "/connectors", label: "Connectors", icon: Cable, countKey: "connectors" as const },
      { href: "/settings", label: "Settings", icon: Settings, countKey: null },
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
  const [cmdOpen, setCmdOpen] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("My Workspace");
  const [counts, setCounts] = useState<NavCounts>({ users: 0, automations: 0, connectors: 0 });

  useEffect(() => {
    let active = true;
    const loadShellData = () => {
      fetch("/api/dashboard/overview", { cache: "no-store" })
        .then((r) => r.json())
        .then((json) => {
          if (!active) return;
          if (json?.workspace?.name) setWorkspaceName(json.workspace.name);
          if (json?.metrics) {
            setCounts({
              users: json.metrics.totalUsers ?? 0,
              automations: json.metrics.activeAutomations ?? 0,
              connectors: json.metrics.connectedSources ?? 0,
            });
          }
        })
        .catch(() => {});
    };
    loadShellData();
    window.addEventListener("signaldesk:workspace-updated", loadShellData);
    return () => {
      active = false;
      window.removeEventListener("signaldesk:workspace-updated", loadShellData);
    };
  }, [pathname]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const pageTitle = ROUTE_TITLES[pathname] ?? "SignalDesk";
  const initial = (workspaceName.trim()[0] || "W").toUpperCase();

  return (
    <div className="app-frame">
      <div
        className={`mobile-nav-backdrop ${navOpen ? "is-open" : ""}`}
        onClick={() => setNavOpen(false)}
      />

      <aside className={`sidebar ${navOpen ? "is-open" : ""}`} aria-label="Primary navigation">
        <div className="brand-row">
          <Link href="/" className="brand-mark" aria-label="SignalDesk home">
            <BellBrandMark />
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

        <Link href="/settings" className="workspace-pill" onClick={() => setNavOpen(false)}>
          <span className="nav-link-inner">
            <span className="workspace-avatar" aria-hidden="true">{initial}</span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {workspaceName}
            </span>
          </span>
          <ChevronRight size={14} aria-hidden="true" style={{ color: "var(--color-muted)" }} />
        </Link>

        <nav className="stack-sm">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="nav-group">
              <div className="nav-section-title">{group.title}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                const badgeVal = item.countKey ? counts[item.countKey] : null;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`nav-link ${active ? "is-active" : ""}`}
                    onClick={() => setNavOpen(false)}
                  >
                    <span className="nav-link-inner">
                      <Icon size={15} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {badgeVal !== null && badgeVal > 0 && (
                      <span className="nav-count">{badgeVal}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-card">
          <span className="sidebar-card-title">1-tag web install</span>
          <span className="sidebar-card-copy">
            No Supabase or backend? Connect any site with one script tag and your public key.
          </span>
          <Link href="/connectors" className="btn btn-sm" onClick={() => setNavOpen(false)}>
            Get snippet
          </Link>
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
            <nav className="breadcrumb" aria-label="Breadcrumb">
              <Link href="/" className="breadcrumb-root">
                {workspaceName}
              </Link>
              <span className="breadcrumb-sep" aria-hidden="true">/</span>
              <span className="breadcrumb-current">{pageTitle}</span>
            </nav>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="cmd-trigger"
              onClick={() => setCmdOpen(true)}
              aria-label="Open command palette"
            >
              <span className="nav-link-inner">
                <Search size={13} aria-hidden="true" />
                <span>Jump to…</span>
              </span>
              <span className="kbd">Ctrl K</span>
            </button>
            <Link href="/playground" className="btn btn-sm">
              <Bell size={14} aria-hidden="true" />
              <span>Test bell</span>
            </Link>
            <Link href="/campaigns" className="btn btn-primary btn-sm">
              <Send size={14} aria-hidden="true" />
              <span>Send</span>
            </Link>
          </div>
        </header>

        <main className="page-body">{children}</main>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}
