import { ArrowRight, Bell, ClipboardList, PackageCheck, Plus, Search, Utensils } from "lucide-react";
import type { User } from "../auth";
import { MetricCard, StatusPill, WorkspaceImage } from "../workspace/components";
import { date, done, words, type Allocation, type Food, type Need, type Notice } from "./data";

export function RoleOverview({ user, donorData, needs, availableFoods, allocations, notices, go }: {
  user: User; donorData?: { donations: Food[]; impact: Record<string, string> }; needs: Need[];
  availableFoods: Food[]; allocations: Allocation[]; notices: Notice[]; go: (tab: string) => void;
}) {
  const donor = user.role === "DONOR";
  const activeNeeds = needs.filter(n => ["OPEN", "PARTIALLY_FULFILLED"].includes(n.status) && (!n.neededBy || Date.parse(n.neededBy) > Date.now()));
  const activeDonations = donorData?.donations.filter(d => d.status === "AVAILABLE" && !d.safetyHold && !d.rejected && Date.parse(d.consumptionDeadline) > Date.now()) ?? [];
  const current = allocations.filter(a => !done(a) && !["CANCELLED", "FAILED", "DELIVERED"].includes(a.deliveries[0]?.status || ""));
  const recent = [...allocations].sort((a,b) => Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,3);
  const image = donor ? "/images/workspace/donor-indian-meal.webp" : "/images/workspace/ngo-community-meal.webp";
  const imageAlt = donor ? "Illustrative Indian meal with rice, lentils and vegetables" : "Illustrative volunteer preparing donated groceries for a community pantry";
  return <div className="role-overview">
    <section className="role-welcome">
      <div className="role-welcome-copy"><p className="workspace-eyebrow">{donor ? "Food donor workspace" : "Community organization workspace"}</p><h2>{donor ? "Good food, thoughtfully shared." : "Meet your community’s food needs."}</h2><p>{donor ? "Publish safe, clearly documented food and follow each pickup through distribution." : "Keep your needs current, compare nearby food and coordinate safe collection."}</p><div className="role-welcome-actions"><button className="btn" onClick={() => go(donor ? "list" : "discover")}>{donor ? <><Plus size={16}/> Create a donation</> : <><Search size={16}/> Find available food</>}</button><span><StatusPill tone="success">{words(user.organization?.status || "Account active")}</StatusPill></span></div></div>
      <div className="role-welcome-image"><WorkspaceImage src={image} alt={imageAlt} loading="eager" fetchPriority="high"/><span>Illustrative photo · not a platform donation</span></div>
    </section>
    <section className="role-metrics" aria-label={donor ? "Donation impact" : "Community food activity"}>
      {donor ? <>
        <MetricCard label="Meals offered" value={donorData?.impact.offered ?? "—"} detail="Serving units recorded"/>
        <MetricCard label="Meals allocated" value={donorData?.impact.allocated ?? "—"} detail="Accepted claims"/>
        <MetricCard label="Meals distributed" value={donorData?.impact.distributed ?? "—"} detail="Completed distributions"/>
        <MetricCard label="Active donations" value={activeDonations.length} detail="Eligible and before deadline"/>
      </> : <>
        <MetricCard label="Open requirements" value={activeNeeds.length} detail="Still accepting matches"/>
        <MetricCard label="Available food" value={availableFoods.length} detail="Eligible listings · API returns up to 100"/>
        <MetricCard label="Active pickups" value={current.length} detail="Claims not yet completed"/>
        <MetricCard label="Notifications" value={notices.filter(n => n.status === "UNREAD").length} detail="Unread updates"/>
      </>}
    </section>
    <section className="role-overview-grid">
      <article className="card role-priorities"><div className="role-section-heading"><div><p className="workspace-eyebrow">Action queue</p><h2>{donor ? "Donation priorities" : "Your next steps"}</h2></div><button className="minor" onClick={() => go(donor ? "list" : "list")}>Manage <ArrowRight size={15}/></button></div>
        {donor ? activeDonations.slice(0,3).map(d => <button className="role-priority-row" key={d.id} onClick={() => go("list")}><span className="role-priority-icon"><Utensils size={17}/></span><span><strong>{d.title}</strong><small>{d.remaining} {d.unit.toLowerCase()} available · consume by {date(d.consumptionDeadline)}</small></span><ArrowRight size={16}/></button>) : activeNeeds.slice(0,3).map(n => <button className="role-priority-row" key={n.id} onClick={() => go("discover")}><span className="role-priority-icon"><ClipboardList size={17}/></span><span><strong>{n.title}</strong><small>{n.remaining} {n.unit.toLowerCase()} still needed · {words(n.status)}</small></span><ArrowRight size={16}/></button>)}
        {!(donor ? activeDonations.length : activeNeeds.length) && <p className="role-empty">{donor ? "No eligible donations are currently active." : "Create a requirement to start finding compatible food."}</p>}
      </article>
      <article className="card role-recent"><div className="role-section-heading"><div><p className="workspace-eyebrow">Live operations</p><h2>Recent activity</h2></div><button className="minor" onClick={() => go("history")}>History <ArrowRight size={15}/></button></div>
        {recent.map(a => <button className="role-activity-row" key={a.id} onClick={() => go("pickups")}><span className="role-priority-icon"><PackageCheck size={17}/></span><span><strong>{a.donation.title}</strong><small>{a.quantity} {a.donation.unit.toLowerCase()} · {words(a.deliveries[0]?.status || a.status)}</small></span><time>{date(a.createdAt)}</time></button>)}
        {!recent.length && <p className="role-empty">Transactions will appear here when a claim is created.</p>}
        <button className="role-notice-link" onClick={() => go("inbox")}><Bell size={16}/> View notifications <ArrowRight size={15}/></button>
      </article>
    </section>
  </div>;
}
