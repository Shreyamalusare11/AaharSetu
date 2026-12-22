import { useMemo, useState } from "react";
import { ArrowRight, Box, CheckCircle2, Clock3, PackageCheck, Search, ShieldAlert, Truck } from "lucide-react";
import { Link } from "react-router-dom";
import type { User } from "../auth";
import { StatusPill, WorkspaceImage } from "../workspace/components";
import { date, done, words, type Allocation, type Notice } from "./data";
import Pickup from "./Pickup";

function deliveryOf(item: Allocation) { return item.deliveries.find(delivery => delivery.partnerId); }
function isClosed(item: Allocation) {
  const status = deliveryOf(item)?.status;
  return !!done(item) || ["DELIVERED", "FAILED", "CANCELLED"].includes(status || "");
}
function isHeld(item: Allocation) { return item.donation.safetyHold || item.donation.rejected || (!isClosed(item) && Date.parse(item.donation.expiresAt) <= Date.now()); }
function nextAction(item: Allocation) {
  const delivery = deliveryOf(item);
  if (!delivery || isClosed(item) || isHeld(item)) return "";
  if (delivery.status === "ASSIGNED" && !delivery.inspected) return "Physical inspection required";
  if (delivery.status === "PICKED_UP" && delivery.inspected) return "Start transit";
  if (delivery.status === "IN_TRANSIT") return "Confirm delivery handover";
  if (delivery.status === "ASSIGNED" && delivery.inspected) return "Waiting for pickup code";
  return "";
}
function stageTitle(status?: string) {
  if (status === "DELIVERED") return "Delivery confirmed";
  if (status === "IN_TRANSIT") return "In transit";
  if (status === "PICKED_UP") return "Pickup verified";
  if (status === "ASSIGNED") return "Partner assigned";
  if (status === "PENDING") return "Delivery requested";
  return status ? words(status) : "Awaiting delivery assignment";
}
function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
function organization(item: Allocation, destination: boolean) {
  return destination
    ? item.user.organization?.name || item.user.displayName
    : item.donation.donor.organization?.name || item.donation.donor.displayName;
}

export function PartnerOverview({ user, items, notices, onOpen }: {
  user: User; items: Allocation[]; notices: Notice[]; onOpen: () => void;
}) {
  const mine = items.filter(item => deliveryOf(item));
  const active = mine.filter(item => !isClosed(item));
  const pendingPickup = active.filter(item => ["PENDING", "ASSIGNED"].includes(deliveryOf(item)?.status || ""));
  const inTransit = mine.filter(item => deliveryOf(item)?.status === "IN_TRANSIT");
  const complete = mine.filter(item => deliveryOf(item)?.status === "DELIVERED");
  const needsAction = active.filter(item => {
    const action = nextAction(item);
    return action === "Physical inspection required" || action === "Start transit" || action === "Confirm delivery handover";
  });
  const safetyItems = mine.filter(item => item.donation.safetyHold || item.donation.rejected);
  const priorityItems = [...safetyItems, ...needsAction].slice(0, 4);
  const recent = [...notices].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 3);
  return <div className="partner-dashboard">
    <section className="partner-welcome">
      <div className="partner-welcome-copy"><p className="workspace-eyebrow">Delivery operations</p><h1>{greeting()}, {user.displayName.split(" ")[0]}.</h1><p>Keep each handover safe and every delivery moving.</p><div className="partner-welcome-actions"><button className="btn" onClick={onOpen}>Open assigned deliveries <ArrowRight size={16}/></button><span className="partner-account-state"><span aria-hidden="true">✓</span> {user.organization?.status === "VERIFIED" ? "Verified partner" : words(user.organization?.status || "Account active")}</span></div></div>
      <div className="partner-welcome-image"><WorkspaceImage src="/images/workspace/delivery-operations.webp" alt="Volunteers carefully loading donated produce boxes into a truck" loading="eager" fetchPriority="high"/><span>Illustrative food bank logistics photo</span></div>
    </section>
    <section className="partner-metrics" aria-label="Delivery metrics">
      <article><span className="partner-metric-icon"><Box size={18}/></span><p>Awaiting pickup</p><strong>{pendingPickup.length}</strong><small>Requested or assigned</small></article>
      <article><span className="partner-metric-icon"><Truck size={18}/></span><p>In transit</p><strong>{inTransit.length}</strong><small>Pickup has been verified</small></article>
      <article><span className="partner-metric-icon"><CheckCircle2 size={18}/></span><p>Delivered</p><strong>{complete.length}</strong><small>Handover confirmed</small></article>
      <article className={needsAction.length ? "needs-action" : ""}><span className="partner-metric-icon"><Clock3 size={18}/></span><p>Needs your action</p><strong>{needsAction.length}</strong><small>Inspection, transit, or handover</small></article>
    </section>
    <section className="partner-overview-grid">
      <div className="card partner-priorities"><div className="partner-section-title"><div><p className="workspace-eyebrow">Next steps</p><h2>Current priorities</h2></div><button className="minor" onClick={onOpen}>View all <ArrowRight size={15}/></button></div>
        {priorityItems.length ? priorityItems.map(item => {
          const delivery = deliveryOf(item)!;
          const safetyBlocked = item.donation.safetyHold || item.donation.rejected;
          const action = item.donation.rejected ? "Food rejected — stop handover" : item.donation.safetyHold ? "Safety hold — contact admin" : nextAction(item);
          return <button className="partner-priority-row" key={item.id} onClick={onOpen}><span className={safetyBlocked ? "partner-priority-icon is-danger" : "partner-priority-icon"}>{safetyBlocked ? <ShieldAlert size={17}/> : <PackageCheck size={17}/>}</span><span className="partner-priority-copy"><strong>{item.donation.title}</strong><small>{organization(item, true)} · {item.quantity} {item.donation.unit.toLowerCase()}</small></span><span className={safetyBlocked ? "partner-priority-action is-danger" : "partner-priority-action"}>{action}{!safetyBlocked && <ArrowRight size={14}/>}</span><span className="sr-only">Delivery status: {stageTitle(delivery.status)}</span></button>;
        }) : <div className="partner-no-priority"><CheckCircle2 size={19}/><span><strong>Nothing needs attention right now</strong><small>New assignments will appear here.</small></span></div>}
      </div>
      <div className="card partner-activity"><div className="partner-section-title"><div><p className="workspace-eyebrow">Latest updates</p><h2>Recent activity</h2></div></div>
        {recent.length ? recent.map(notice => <article className="partner-activity-row" key={notice.id}><span className="partner-activity-dot" aria-hidden="true"/><div><strong>{notice.title}</strong><p>{notice.body}</p><small>{date(notice.createdAt)}</small></div></article>) : <div className="partner-activity-empty">Delivery updates and notifications will appear here.</div>}
      </div>
    </section>
  </div>;
}

export function PartnerAssignments({ items, history }: { items: Allocation[]; history: boolean }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const rows = useMemo(() => items.filter(item => {
    const delivery = deliveryOf(item);
    if (!delivery) return false;
    if (history && !isClosed(item)) return false;
    if (!history && isClosed(item)) return false;
    if (status !== "ALL" && delivery.status !== status) return false;
    const search = [item.donation.title, item.donation.donor.displayName, item.donation.donor.organization?.name,
      item.user.displayName, item.user.organization?.name, item.donation.pickupAddress, delivery.status].join(" ").toLowerCase();
    return search.includes(query.trim().toLowerCase());
  }), [items, history, query, status]);
  return <section className="partner-assignment-panel">
    <div className="partner-assignment-heading"><div><p className="workspace-eyebrow">{history ? "Completed work" : "Your route queue"}</p><h2>{history ? "Delivery history" : "Assigned deliveries"}</h2><p>{history ? "Review completed and closed partner assignments." : "Review delivery status and complete the next required handover step."}</p></div><StatusPill tone={history ? "neutral" : "info"}>{rows.length} {history ? "records" : "active"}</StatusPill></div>
    <div className="partner-assignment-filters"><label className="partner-search"><Search size={17}/><span className="sr-only">Search deliveries</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search food, organization, address"/></label><label className="partner-status-filter">Status<select value={status} onChange={event => setStatus(event.target.value)}><option value="ALL">All statuses</option><option value="ASSIGNED">Assigned</option><option value="PICKED_UP">Picked up</option><option value="IN_TRANSIT">In transit</option><option value="DELIVERED">Delivered</option><option value="FAILED">Failed</option><option value="CANCELLED">Cancelled</option></select></label></div>
    {rows.length ? <div className="partner-delivery-list">{rows.map(item => <article className="partner-delivery-record" key={item.id}><div className="partner-delivery-record-meta"><StatusPill tone={isHeld(item) ? "danger" : deliveryOf(item)?.status === "DELIVERED" ? "success" : deliveryOf(item)?.status === "IN_TRANSIT" ? "info" : "pending"}>{isHeld(item) ? item.donation.rejected ? "Food rejected" : item.donation.safetyHold ? "Safety hold" : "Expired" : stageTitle(deliveryOf(item)?.status)}</StatusPill><span>Claimed {date(item.createdAt)}</span></div><Pickup partner item={item} history={history}/></article>)}</div> : <div className="partner-empty"><Truck size={24}/><h3>{query || status !== "ALL" ? "No matching deliveries" : history ? "No delivery history yet" : "No active assignments"}</h3><p>{query || status !== "ALL" ? "Try another search or status filter." : history ? "Completed handovers will be available here." : "When an administrator assigns a delivery to your organization, it will appear here."}</p>{!history && <Link to="?tab=overview" className="btn secondary">Back to overview</Link>}</div>}
  </section>;
}
