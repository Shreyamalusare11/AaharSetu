import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Bell, ChevronLeft, ChevronRight, ClipboardList, History, LayoutDashboard, LogOut, MapPin, Menu, Truck, UserRound } from "lucide-react";
import type { Role, User } from "../auth";
import { label } from "../auth";
import "./workspace.css";

type Item = { id: string; title: string; icon: typeof LayoutDashboard };
const roleItems = (role: Role, verified: boolean): Item[] => [
  { id: "overview", title: "Overview", icon: LayoutDashboard },
  ...(role === "ADMIN" ? [
    { id: "organizations", title: "Organizations", icon: ClipboardList },
    { id: "incidents", title: "Safety", icon: MapPin },
  ] : role === "DELIVERY_PARTNER" ? [] : [
    { id: "list", title: role === "DONOR" ? "Donations" : "Requirements", icon: ClipboardList },
  ]),
  ...(role === "NGO" ? [{ id: "discover", title: "Discover", icon: MapPin }] : []),
  { id: "pickups", title: role === "ADMIN" ? "Assignments" : role === "DELIVERY_PARTNER" ? "Deliveries" : "Pickups", icon: Truck },
  { id: "history", title: "History", icon: History },
  { id: "inbox", title: "Notifications", icon: Bell },
].filter(item => verified || ["overview", "inbox"].includes(item.id));

function initials(user: User) {
  return user.displayName.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "AS";
}

export default function WorkspaceShell({ user, profile, unread, dashboardPath, logout, children }: {
  user: User; profile: boolean; unread: number; dashboardPath: string; logout: () => Promise<void>; children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const location = useLocation();
  const [params] = useSearchParams();
  const verified = user.role === "ADMIN" || user.organization?.status === "VERIFIED";
  const items = useMemo(() => roleItems(user.role, verified), [user.role, verified]);
  const active = profile ? "profile" : items.find(item => item.id === params.get("tab"))?.id ?? "overview";
  useEffect(() => setMobileOpen(false), [location.pathname, location.search]);
  useEffect(() => {
    if (!mobileOpen) return;
    navigation.current?.querySelector<HTMLElement>("a")?.focus();
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") { setMobileOpen(false); mobileTrigger.current?.focus(); } };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [mobileOpen]);
  async function signOut() {
    setLoggingOut(true);
    try { await logout(); } catch { setLoggingOut(false); }
  }
  function trapDrawerFocus(event: ReactKeyboardEvent<HTMLElement>) {
    if (!mobileOpen || event.key !== "Tab") return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), summary'));
    if (!controls.length) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  const nav = <nav ref={navigation} aria-label="Workspace navigation" className="workspace-nav">
    {items.map(({ id, title, icon: Icon }) => <Link key={id} to={dashboardPath + (id === "overview" ? "" : "?tab=" + id)} aria-current={active === id ? "page" : undefined} title={collapsed ? title : undefined} className={active === id ? "workspace-nav-link is-active" : "workspace-nav-link"}>
      <Icon size={19} aria-hidden="true"/><span>{title}</span>{id === "inbox" && unread > 0 && <span className="workspace-nav-count" aria-label={`${unread} unread`}>{unread > 99 ? "99+" : unread}</span>}
    </Link>)}
    <Link to="/profile" aria-current={active === "profile" ? "page" : undefined} title={collapsed ? "Profile" : undefined} className={active === "profile" ? "workspace-nav-link is-active" : "workspace-nav-link"}><UserRound size={19} aria-hidden="true"/><span>Profile</span></Link>
  </nav>;
  return <div className={"workspace-root" + (collapsed ? " is-collapsed" : "") + (profile ? " is-profile" : "")}>
    {mobileOpen && <button className="workspace-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)}/>}
    <aside id="workspace-sidebar" role={mobileOpen ? "dialog" : undefined} aria-modal={mobileOpen || undefined} aria-label={mobileOpen ? "Workspace navigation" : "Application sidebar"} onKeyDown={trapDrawerFocus} className={"workspace-sidebar" + (mobileOpen ? " is-mobile-open" : "")}>
      <Link className="workspace-brand" to={dashboardPath} aria-label="AaharSetu workspace"><img src="/mark.svg" width="38" height="38" alt=""/><span>AaharSetu</span></Link>
      <div className="workspace-identity"><span className="workspace-org-mark" aria-hidden="true">{initials(user)}</span><span className="workspace-identity-copy"><strong>{user.organization?.name || user.displayName}</strong><small>{label(user.role)}</small></span><span className={"workspace-verification" + (verified ? " is-verified" : "")} title={verified ? "Verified organization" : "Organization pending review"} aria-label={verified ? "Verified organization" : "Organization pending review"}>{verified ? "✓" : "…"}</span></div>
      <p className="workspace-nav-label">WORKSPACE</p>{nav}
      <div className="workspace-sidebar-bottom"><button className="workspace-collapse" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed(value => !value)}>{collapsed ? <ChevronRight size={18}/> : <><ChevronLeft size={18}/><span>Collapse sidebar</span></>}</button><div className="workspace-sidebar-account"><span className="workspace-avatar">{initials(user)}</span><span className="workspace-identity-copy"><strong>{user.displayName}</strong><small>{user.email}</small></span></div></div>
    </aside>
    <div className="workspace-main-column">
      <header className="workspace-header">
        <div className="workspace-header-context"><button ref={mobileTrigger} className="workspace-icon-button workspace-mobile-toggle" aria-label="Open navigation" aria-expanded={mobileOpen} aria-controls="workspace-sidebar" onClick={() => setMobileOpen(true)}><Menu size={20}/></button><button className="workspace-icon-button workspace-desktop-toggle" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed(value => !value)}>{collapsed ? <ChevronRight size={19}/> : <ChevronLeft size={19}/>}</button><div><span className="workspace-header-kicker">AaharSetu workspace</span><strong>{profile ? "Profile and security" : items.find(item => item.id === active)?.title || "Overview"}</strong></div></div>
        <div className="workspace-header-actions"><Link to={dashboardPath + "?tab=inbox"} className="workspace-icon-button workspace-notification-link" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}><Bell size={19}/>{unread > 0 && <span className="workspace-notification-count" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}</Link><details className="workspace-account-menu"><summary aria-label={`${user.displayName} account menu`}><span className="workspace-avatar" aria-hidden="true"><UserRound size={16}/></span><span className="workspace-account-name">{user.displayName}</span></summary><div className="workspace-account-popover"><p><strong>{user.displayName}</strong><span>{user.email}</span></p><Link to="/profile"><UserRound size={16}/>Profile and security</Link><button onClick={() => void signOut()} disabled={loggingOut}><LogOut size={16}/>{loggingOut ? "Signing out…" : "Sign out"}</button></div></details></div>
      </header>
      <div className="workspace-content-wrap">{children}</div>
    </div>
  </div>;
}
