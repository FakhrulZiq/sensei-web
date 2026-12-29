"use client";

import Image from "next/image";
import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { UiIcon, type IconName } from "../ui-icon";
import { Dialog } from "./dialog";
import { groups, isPlanScreen, morePlanningNav, planNav, primaryNav, screenPath } from "./navigation";
import type { Screen } from "./types";

export function ScreenLink({ screen, onNavigate, className, current, title, children }: {
  screen: Screen;
  onNavigate: (screen: Screen) => void;
  className?: string;
  current?: boolean;
  title?: string;
  children: ReactNode;
}) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(screen);
  };
  return <a href={screenPath(screen)} className={className} title={title} aria-current={current ? "page" : undefined} onClick={follow}>{children}</a>;
}

export function WorkspaceShell({
  screen, pageName, userName, userEmail, privacyMode, darkMode, busy, unread,
  onNavigate, onSync, onSignOut, onTheme, onAddTransaction, onSearch, children,
}: {
  screen: Screen;
  pageName: string;
  userName: string;
  userEmail: string;
  privacyMode: boolean;
  darkMode: boolean;
  busy: boolean;
  unread: number;
  onNavigate: (screen: Screen) => void;
  onSync: () => void;
  onSignOut: () => void;
  onTheme: () => void;
  onAddTransaction: () => void;
  onSearch: () => void;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarOverride, setSidebarExpanded] = useState<boolean | null>(null);
  const expandToggle = useRef<HTMLButtonElement>(null);
  const collapseToggle = useRef<HTMLButtonElement>(null);
  const toggleSidebar = (expanded: boolean) => {
    setSidebarExpanded(expanded);
    requestAnimationFrame(() => (expanded ? collapseToggle : expandToggle).current?.focus());
  };
  const planActive = isPlanScreen(screen);
  const navigate = (next: Screen) => {
    setMenuOpen(false);
    onNavigate(next);
  };
  const active = (id: Screen) => id === screen || (id === "plan" && screen === "budgets");
  const fullNavigation = (inline = false) => (
    <>
      <nav className="sidebar-nav" aria-label="Workspace navigation">
        {groups.map((group, index) => {
          const links = group.items.map((item) => (
            <ScreenLink key={item.id} screen={item.id} onNavigate={navigate} className={`nav-item${active(item.id) ? " active" : ""}`} current={active(item.id)}>
              <UiIcon name={item.symbol} />{item.label}
            </ScreenLink>
          ));
          return index === 0 || !inline ? (
            <div className="nav-group" key={group.title}>
              <div className={inline && index === 0 ? "nav-label sidebar-heading" : "nav-label"}>
                {group.title}
                {inline && index === 0 && <button type="button" className="icon-button sidebar-close" aria-label="Collapse navigation" title="Collapse sidebar" onClick={() => toggleSidebar(false)}><UiIcon name="chevron" size={17} /></button>}
              </div>
              {links}
            </div>
          ) : (
            <details className="nav-disclosure" key={group.title} open={group.items.some((item) => active(item.id)) || undefined}>
              <summary><span>{group.title}</span><UiIcon name="chevron" size={15} /></summary>
              <div className="nav-group">{links}</div>
            </details>
          );
        })}
      </nav>
      <div className="sidebar-bottom">
        <button className="nav-item" onClick={onSync} disabled={busy}><UiIcon name="refresh" />{busy ? "Syncing…" : "Sync now"}</button>
        <button className="nav-item" onClick={onSignOut}><UiIcon name="logout" />Sign out</button>
      </div>
    </>
  );
  const shortcut = (label: string, icon: IconName, onClick: () => void, badge?: number) => (
    <button className="icon-button" aria-label={badge ? `${label}, ${badge} unread` : label} title={label} onClick={onClick}>
      <UiIcon name={icon} size={21} />
      {!!badge && <span className="notification-count" aria-hidden="true">{badge > 9 ? "9+" : badge}</span>}
    </button>
  );

  return (
    <div data-sidebar={sidebarOverride === null ? "auto" : sidebarOverride ? "expanded" : "collapsed"} className={`shell${screen === "map" ? " map-shell" : ""}${privacyMode ? " privacy-mode" : ""}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar">
        <div className="topbar-leading">
          <button type="button" className="workspace-menu-button desktop-sidebar-toggle sidebar-wide icon-button" ref={collapseToggle}
            aria-label="Collapse sidebar" aria-controls="workspace-sidebar" aria-expanded="true" onClick={() => toggleSidebar(false)}>
            <UiIcon name="menu" size={20} />
          </button>
          <button type="button" className="workspace-menu-button desktop-sidebar-toggle sidebar-narrow icon-button" ref={expandToggle}
            aria-label="Expand sidebar" aria-controls="workspace-sidebar" aria-expanded="false" onClick={() => toggleSidebar(true)}>
            <UiIcon name="menu" size={20} />
          </button>
          <button type="button" className="workspace-menu-button mobile-sidebar-toggle icon-button" aria-label="Open navigation"
            aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><UiIcon name="menu" size={20} /></button>
          <ScreenLink screen="summary" onNavigate={navigate} className="workspace-wordmark" title="SakuTera Home">
            <Image src="/sakutera-mark.svg" alt="" width={28} height={28} unoptimized />
            <span>SakuTera</span>
          </ScreenLink>
          <span className="topbar-title">{planActive ? "Plan" : pageName}</span>
        </div>
        <button type="button" className="workspace-search" aria-label="Search transactions" onClick={onSearch}>
          <UiIcon name="search" size={18} /> <span>Search transactions</span>
        </button>
        <div className="topbar-actions">
          <div className="header-shortcuts">
            {shortcut("Notifications", "notifications", () => navigate("notifications"), unread)}
            {shortcut("Add entry", "plus", onAddTransaction)}
          </div>
          <button className="icon-button theme-shortcut" aria-label={darkMode ? "Use light theme" : "Use dark theme"} title={darkMode ? "Use light theme" : "Use dark theme"} onClick={onTheme}><UiIcon name={darkMode ? "sun" : "moon"} /></button>
          <ScreenLink screen="profile" onNavigate={navigate} className="profile-control" title="Profile">
            <span className="avatar" aria-hidden="true">{(userName || userEmail || "S").slice(0, 2).toUpperCase()}</span>
            <span className="user-meta">{userName || "Profile"}</span>
          </ScreenLink>
        </div>
      </header>
      <aside className="sidebar" id="workspace-sidebar">
        <div className="sidebar-wide">{fullNavigation(true)}</div>
        <div className="sidebar-narrow">
          <button type="button" className="sidebar-expand-surface" title="Expand sidebar" aria-label="Expand sidebar from the navigation rail"
            aria-controls="workspace-sidebar" aria-expanded={false} onClick={() => toggleSidebar(true)}>
            <span><UiIcon name="chevron" size={18} /></span>
          </button>
          <nav className="workspace-rail" aria-label="Quick workspace navigation">
            {[groups[0], { title: "Planning", items: planNav }].map((group) => (
              <div className="rail-group" key={group.title}>
                {group.items.map((item) => (
                  <ScreenLink key={item.id} screen={item.id} onNavigate={navigate} title={item.label}
                    className={`rail-item${active(item.id) ? " active" : ""}`} current={active(item.id)}>
                    <UiIcon name={item.symbol} size={20} /><span className="sr-title">{item.label}</span>
                  </ScreenLink>
                ))}
              </div>
            ))}
            <div className="rail-group">
              <ScreenLink screen="preferences" onNavigate={navigate} title="Settings"
                className={`rail-item${active("preferences") ? " active" : ""}`} current={active("preferences")}>
                <UiIcon name="preferences" size={20} /><span className="sr-title">Settings</span>
              </ScreenLink>
            </div>
          </nav>
        </div>
      </aside>
      {menuOpen && <Dialog className="navigation-dialog" label="Workspace navigation" onClose={() => setMenuOpen(false)}>
        <div className="brand">
          <ScreenLink screen="summary" onNavigate={navigate} className="brand-link">
            <Image className="brand-mark" src="/sakutera-mark.svg" alt="" width={32} height={32} unoptimized /> SakuTera
          </ScreenLink>
          <button type="button" className="icon-button" aria-label="Close navigation" onClick={() => setMenuOpen(false)}><UiIcon name="close" /></button>
        </div>
        {fullNavigation()}
      </Dialog>}
      <div className="content">
        <main className={screen === "map" ? "page map-page" : planActive ? "page planning-page" : "page"} id="main-content" tabIndex={-1}>
          {planActive && (
            <nav className="planning-nav" aria-label="Planning pages">
              <div className="planning-nav-main">{planNav.map((item) =>
                <ScreenLink key={item.id} screen={item.id} onNavigate={navigate} className="planning-nav-link" current={active(item.id)}>
                  <UiIcon name={item.symbol} size={17} />{item.label}
                </ScreenLink>)}</div>
              <details key={screen} className="planning-nav-more" onKeyDown={(event) => {
                if (event.key !== "Escape" || !event.currentTarget.open) return;
                event.preventDefault();
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }}>
                <summary className="planning-nav-link" data-current={morePlanningNav.some((item) => active(item.id)) || undefined}>
                  {morePlanningNav.find((item) => active(item.id))?.label ?? "More planning"}
                  <UiIcon name="chevron-down" size={15} />
                </summary>
                <div className="planning-nav-menu">{morePlanningNav.map((item) =>
                  <ScreenLink key={item.id} screen={item.id} onNavigate={navigate} className="planning-nav-link" current={active(item.id)}>
                    <UiIcon name={item.symbol} size={17} />{item.label}
                  </ScreenLink>)}</div>
              </details>
            </nav>
          )}
          {children}
        </main>
      </div>
      <nav className="mobile-bottom-nav" aria-label="Quick navigation">
        {primaryNav.map((item) => (
          <ScreenLink key={item.id} screen={item.id} onNavigate={navigate} className={active(item.id) || (item.id === "plan" && planActive) ? "active" : ""} current={active(item.id)}>
            <UiIcon name={item.symbol} size={21} /><span>{item.label}</span>
          </ScreenLink>
        ))}
      </nav>
    </div>
  );
}
