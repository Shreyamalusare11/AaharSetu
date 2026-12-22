import {lazy} from "react";
const Admin=lazy(()=>import("./Admin"));
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Bell, Building2, Check, CircleUserRound, PackageCheck, ShieldAlert, Utensils, Plus, RefreshCw } from "lucide-react";
import { label, type User } from "../auth";
import { Feedback } from "../ui";
import { ConfirmationDialog, WorkspaceImage } from "../workspace/components";
import {
  api,
  Context,
  date,
  done,
  useAction,
  words,
  type Food,
  type Need,
  type Notice,
  type Allocation,
} from "./data";
import ListingForm from "./ListingForm";
import { Discover } from "./Discover";
import Pickup from "./Pickup";
import { PartnerAssignments, PartnerOverview } from "./Partner";
import { RoleOverview } from "./RoleOverview";
import "./dashboard.css";

type Summary = { donations: Food[]; impact: Record<string, string> };
type Data = { donorData?: Summary; availableFoods: Food[]; needs: Need[]; notices: Notice[]; unreadCount: number; allocations: Allocation[] };
function Inbox({ items, unreadCount }: { items: Notice[]; unreadCount: number }) {
  const { request, run, busy, error, refresh } = useAction();
  const [view, setView] = useState<"ALL" | "UNREAD">("ALL");
  const visible = items.filter(n => view === "ALL" || n.status === "UNREAD");
  const groups = visible.reduce<Record<string, Notice[]>>((all, notice) => {
    const age = Math.floor((Date.now() - Date.parse(notice.createdAt)) / 86400000);
    const group = age < 1 ? "Today" : age < 2 ? "Yesterday" : age < 7 ? "This week" : "Earlier";
    (all[group] ||= []).push(notice);
    return all;
  }, {});
  const icon = (kind = "") => kind.includes("SAFETY") ? ShieldAlert : kind.includes("CLAIM") || kind.includes("DONATION") ? Utensils : kind.includes("DELIVERY") ? PackageCheck : kind.includes("ORGANIZATION") ? Building2 : kind.includes("ACCOUNT") ? CircleUserRound : Bell;
  return (
    <section className="notification-centre">
      <header className="notification-heading"><div><p className="workspace-eyebrow">Updates</p><h2>Your notifications</h2><p>{unreadCount} unread · newest first · showing up to 100 recent records</p></div><span className="workspace-status workspace-status-info">{items.length} shown</span></header>
      <div className="notification-filters" role="group" aria-label="Filter notifications"><button className={view === "ALL" ? "is-active" : ""} aria-pressed={view === "ALL"} onClick={() => setView("ALL")}>All recent notifications</button><button className={view === "UNREAD" ? "is-active" : ""} aria-pressed={view === "UNREAD"} onClick={() => setView("UNREAD")}>Unread ({unreadCount})</button></div>
      <Feedback error={error}/>
      {error && <button className="minor" onClick={refresh}>Retry loading</button>}
      {!visible.length && <section className="workspace-empty-state"><Bell size={22}/><h2>{view === "UNREAD" && unreadCount > 0 ? "Older unread notifications" : items.length ? "No unread notifications" : "You’re all caught up"}</h2><p>{view === "UNREAD" && unreadCount > 0 ? "Your unread total includes older notifications beyond the 100 most recent records shown here." : items.length ? "Read notifications are available in the All recent notifications view." : "New donation, delivery, and account updates will appear here."}</p></section>}
      {Object.entries(groups).map(([group, notices]) => <section key={group} className="notification-group"><h3>{group}</h3>{notices.map(n => { const Icon = icon(n.type); return <article className={"notification-record" + (n.status === "UNREAD" ? " is-unread" : "")} key={n.id}><span className="notification-icon"><Icon size={18}/></span><div className="notification-copy"><div className="notification-title-row"><h4>{n.title}</h4>{n.status === "UNREAD" && <span className="notification-unread-label"><span aria-hidden="true"/>Unread</span>}</div><p>{n.body}</p><time dateTime={n.createdAt}>{date(n.createdAt)}</time></div>{n.status === "UNREAD" && <button className="notification-read-button" disabled={busy} onClick={() => void run(async () => { await request("operations/notifications/" + n.id + "/read", "PATCH"); })} aria-label={"Mark read: “" + n.title + "”"}><Check size={16}/><span>Mark read</span></button>}</article>; })}</section>)}
    </section>
  );
}

function Listings({ data, find }: { data: Data; find: (id: string) => void }) {
  const { request, run, busy, error, donor } = useAction();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [confirmation, setConfirmation] = useState<{ path: string; title: string; description: string }>();
  const edit = params.get("edit");
  const need = data.needs.find((n) => n.id === edit);
  const donation = data.donorData?.donations.find(d => d.id === edit);
  const filteredNeeds = data.needs.filter(n => (!search || `${n.title} ${n.category}`.toLowerCase().includes(search.toLowerCase())) && (statusFilter === "ALL" || n.status === statusFilter));
  if (edit === "new" || need || donation) return <ListingForm need={need} donation={donation} close={() => setParams({ tab: "list" })} />;
  return (
    <>
      <div>
        <button className="btn" onClick={() => setParams({ tab: "list", edit: "new" })}>
          <Plus /> {donor ? "New donation" : "New requirement"}
        </button>
      </div>
      <Feedback error={error} />
      {donor && <div className="role-list-filters"><label>Search donations<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Food, address or category"/></label><label>Status<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="ALL">All statuses</option><option value="AVAILABLE">Available</option><option value="DRAFT">Draft</option><option value="CANCELLED">Cancelled</option><option value="REJECTED">Rejected</option></select></label><span>{data.donorData?.donations.filter(d=>(!search || `${d.title} ${d.pickupAddress} ${d.category}`.toLowerCase().includes(search.toLowerCase())) && (statusFilter==="ALL" || d.status===statusFilter || statusFilter==="REJECTED"&&d.rejected)).length ?? 0} records</span></div>}
      {!donor && <div className="role-list-filters"><label>Search requirements<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Requirement or category"/></label><label>Status<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="ALL">All statuses</option><option value="OPEN">Open</option><option value="PARTIALLY_FULFILLED">Partially fulfilled</option><option value="FULFILLED">Fulfilled</option><option value="CANCELLED">Cancelled</option></select></label><span>{filteredNeeds.length} records</span></div>}
      {data.donorData?.donations.filter(d=>(!search || `${d.title} ${d.pickupAddress} ${d.category}`.toLowerCase().includes(search.toLowerCase())) && (statusFilter==="ALL" || d.status===statusFilter || statusFilter==="REJECTED"&&d.rejected)).map((d) => {
        const status = d.rejected
          ? "Rejected"
          : d.safetyHold
            ? "Safety hold"
            : Date.parse(d.consumptionDeadline) <= Date.now()
              ? "Expired"
              : words(d.status);
        const allocated = +(Number(d.quantity) - Number(d.remaining)).toFixed(3);
        return (
          <article key={d.id} className="card stack">
            <div className="row">
              <h2>{d.title}</h2>
              <span className="badge">{status}</span>
            </div>
            <div className="photos">
              {d.photoUrls.map((src, i) => (
                <WorkspaceImage
                  key={i}
                  src={src}
                  alt={d.title + " photo " + (i + 1)}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                />
              ))}
            </div>
            <strong>
              {d.quantity} {d.unit.toLowerCase()} · {status === "Available" ? d.remaining : 0} available ·{" "}
              {allocated} allocated
            </strong>
            <p>
              {words(d.category)} · {words(d.dietClassification)}
              <br />
              {d.pickupAddress}
              <br />
              Prepared {date(d.preparedAt)} · Consume by {date(d.consumptionDeadline)}
            </p>
            <p>
              {d.storageDetails} · Allergens: {d.allergens.join(", ") || "None declared"}
            </p>
            {allocated === 0 && d.status === "AVAILABLE" && (
              <button className="minor" disabled={busy} onClick={() => setParams({tab:"list",edit:d.id})}>Edit donation</button>
            )}
            {allocated === 0 && d.status === "AVAILABLE" && (
              <button className="minor" disabled={busy} onClick={() => setConfirmation({path:"donations/" + d.id,title:"Delete unused donation?",description:`“${d.title}” will be removed. This action cannot be undone.`})}>
                Delete unused donation
              </button>
            )}
          </article>
        );
      })}
      {filteredNeeds.map((n) => (
        <article key={n.id} className="card stack">
          <div className="row">
            <h2>{n.title}</h2>
            <span className="badge">
              {n.neededBy && Date.parse(n.neededBy) <= Date.now() ? "Past deadline" : words(n.status)}
            </span>
          </div>
          <strong>
            {n.remaining} of {n.quantity} {n.unit.toLowerCase()} still needed
          </strong>
          <p>
            {words(n.category)} · {n.location?.latitude}, {n.location?.longitude}
            {n.neededBy && " · Needed by " + date(n.neededBy)}
          </p>
          {["OPEN", "PARTIALLY_FULFILLED"].includes(n.status) && (
            <div className="tools">
              {(!n.neededBy || Date.parse(n.neededBy) > Date.now()) && (
                <button className="btn" onClick={() => find(n.id)}>
                  Find food
                </button>
              )}
              <button className="minor" onClick={() => setParams({ tab: "list", edit: n.id })}>
                Edit
              </button>
              {n.remaining === n.quantity && (
                <button className="minor" disabled={busy} onClick={() => setConfirmation({path:"requirements/" + n.id,title:"Delete requirement?",description:`“${n.title}” will be removed because it has no allocations. This action cannot be undone.`})}>
                  Delete
                </button>
              )}
            </div>
          )}
        </article>
      ))}
      {!data.donorData?.donations.length && !data.needs.length && (
        <p className="card">No {donor ? "donations" : "requirements"} yet. Add your first one above.</p>
      )}
      {!!data.needs.length && !donor && !filteredNeeds.length && <p className="card">No requirements match these filters.</p>}
      <ConfirmationDialog open={!!confirmation} title={confirmation?.title || "Confirm deletion"} description={confirmation?.description || ""} confirmLabel="Delete" danger busy={busy} error={error} onClose={() => setConfirmation(undefined)} onConfirm={() => { if (confirmation) void run(async () => { await request(confirmation.path, "DELETE"); }).then(ok => { if (ok) setConfirmation(undefined); }); }}/>
    </>
  );
}

export default function Dashboard({ account, user, onUnread }: { account: string; user: User; onUnread: (count: number) => void }) {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<Data>();
  const [failure, setFailure] = useState("");
  const [tick, setTick] = useState(0);
  const [recordSearch, setRecordSearch] = useState("");
  const [recordStatus, setRecordStatus] = useState("ALL");
  const request = useMemo(() => api(account), [account]);
  const donor = user.role === "DONOR";
  const admin = user.role === "ADMIN";
  const partner = user.role === "DELIVERY_PARTNER";
  const verified = admin || user.organization?.status === "VERIFIED";
  const refresh = () => setTick((v) => v + 1);
  const go = (tab: string) => setParams({ tab });
  const links = [
    { id: "overview", title: "Overview" },
    ...(admin
      ? [
          { id: "organizations", title: "Organizations" },
          { id: "incidents", title: "Safety" },
        ]
      : partner
        ? []
        : [{ id: "list", title: donor ? "Donations" : "Requirements" }]),
    ...(user.role === "NGO" ? [{ id: "discover", title: "Discover" }] : []),
    { id: "pickups", title: admin ? "Assignments" : partner ? "Deliveries" : "Pickups" },
    { id: "history", title: "History" },
    { id: "inbox", title: "Notifications" },
  ].filter((l) => verified || ["overview", "inbox"].includes(l.id));
  const current = links.find((l) => l.id === params.get("tab")) || links[0];
  const tab = current.id;
  useEffect(() => {
    const main = document.getElementById("main");
    main?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [params]);
  useEffect(() => {
    let live = true;
    let timer: number;
    const resume = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", resume);
    async function load() {
      const [notices, unreadResult, allocations, donorData, requirements, foodListings] = await Promise.all([
        request<Notice[]>("operations/notifications"),
        request<{count:number}>("operations/notifications/unread-count"),
        verified && (["history","pickups","incidents"].includes(tab) || (tab==="overview"&&!admin))
          ? request<Allocation[]>("operations/allocations"+(tab==="history"||tab==="overview"?"?history=1":"")) : [],
        verified && donor && ["list","overview"].includes(tab) ? request<Summary>("donations") : undefined,
        verified && !admin && !partner && !donor && ["list","overview","discover"].includes(tab)
          ? request<{ requirements: Need[] }>("requirements")
          : undefined,
        verified && user.role === "NGO" && ["overview", "discover"].includes(tab) ? request<{ donations: Food[] }>("donations") : undefined,
      ]);
      if (live) {
        setData({ notices, allocations, donorData, availableFoods: foodListings?.donations ?? [], needs: requirements?.requirements ?? [], unreadCount: unreadResult.count });
        setFailure("");
      }
    }
    void load()
      .catch((e) => {
        if (live) setFailure(e.message);
      })
      .finally(() => {
        if (live)
          timer = window.setTimeout(() => {
            if (!document.hidden) refresh();
          }, 5000);
      });
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [tick, verified, request, donor, partner, admin, tab]);
  const pending =
    data?.allocations.filter(
      (a) => a.status === "ACCEPTED" && !done(a) && (!partner || a.deliveries[0]?.status !== "DELIVERED"),
    ) ?? [];
  const unread = data?.unreadCount || 0;
  useEffect(() => onUnread(unread), [onUnread, unread]);
  const history = tab === "history";
  const activities = history ? (data?.allocations ?? []) : pending;
  const recordRows = activities.filter(a => {
    const stage = a.deliveries[0]?.status || a.status;
    const text = [a.donation.title, a.donation.pickupAddress, a.donation.donor.displayName, a.donation.donor.organization?.name, a.user.displayName, a.user.organization?.name, stage].join(" ").toLowerCase();
    return (recordStatus === "ALL" || stage === recordStatus) && text.includes(recordSearch.trim().toLowerCase());
  });
  return (
    <Context.Provider value={{ request, refresh, go, donor }}>
      <div className="workspace-dashboard">
        <main id="main" className="workspace-content hub workspace-stack">
          {!(tab === "overview" && (partner || admin)) && <div className="row">
            <div>
              <p className="eyebrow">{label(user.role)} workspace</p>
              <h1>{tab === "overview" ? "Welcome, " + user.displayName : current.title}</h1>
            </div>
            <button className="minor" aria-label="Refresh data" onClick={refresh}>
              <RefreshCw size={18} />
            </button>
          </div>}
          <Feedback error={failure} />
          {failure && <button className="minor" onClick={refresh}>Retry loading</button>}
          {!data && !failure && tab === "inbox" && <div className="notification-loading" role="status" aria-label="Loading notifications"><span/><span/><span/></div>}
          {!data && !failure && <p role="status">Loading workspace…</p>}
          {admin && data && tab !== "inbox" && <Admin tick={tick} tab={tab} items={data.allocations} />}
          {partner && tab === "overview" && data && <PartnerOverview user={user} items={data.allocations} notices={data.notices} onOpen={() => go("pickups")}/>}
          {!admin && !partner && tab === "overview" && (
              <>
                {!verified && <section className="org row">
                <strong>{user.organization?.name}</strong>
                <span className="badge">{words(user.organization?.status || "Pending")}</span>
                {!verified && (
                  <p>
                    {user.organization?.status === "PENDING"
                      ? "Your organization is awaiting admin review."
                      : "Contact an administrator to review your credentials."}
                  </p>
                )}
                </section>}
              {verified && data && (
                <>
                  <RoleOverview user={user} donorData={data.donorData} needs={data.needs} availableFoods={data.availableFoods} allocations={data.allocations} notices={data.notices} go={go}/>
                </>
              )}
            </>
          )}
          {data && tab === "inbox" && <Inbox items={data.notices} unreadCount={data.unreadCount} />}
          {verified && data && tab === "list" && (
            <Listings data={data} find={(id) => setParams({ tab: "discover", need: id })} />
          )}
          {verified && data && tab === "discover" && (
              <Discover needs={data.needs} tick={tick} selected={params.get("need") || ""} availableFoods={data.availableFoods} />
          )}
          {partner && verified && data && (tab === "pickups" || history) && <PartnerAssignments items={data.allocations} history={history}/>}
          {!admin && !partner && verified && data && (tab === "pickups" || history) && (
            <>
              {!!activities.length && <div className="role-list-filters"><label>Search records<input value={recordSearch} onChange={event => setRecordSearch(event.target.value)} placeholder="Food, organization, address"/></label><label>Status<select value={recordStatus} onChange={event => setRecordStatus(event.target.value)}><option value="ALL">All statuses</option>{[...new Set(activities.map(a => a.deliveries[0]?.status || a.status))].map(status => <option key={status} value={status}>{words(status)}</option>)}</select></label><span>{recordRows.length} records</span></div>}
              {!recordRows.length && (
                <p className="card">
                  {activities.length ? "No records match these filters." : history
                    ? "No transactions yet."
                    : "No pending pickups. Completed distributions appear in history."}
                </p>
              )}
              {recordRows.map((a) => (
                <Pickup partner={partner} key={a.id} item={a} history={history} />
              ))}
            </>
          )}
        </main>
      </div>
    </Context.Provider>
  );
}
