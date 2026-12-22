import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Feedback } from "../ui";
import { useAction, words, date, done, type Allocation } from "./data";
import { Locations } from "./Locations";
import { ConfirmationDialog, WorkspaceImage, MetricCard } from "../workspace/components";

type Org = {
  id: string;
  name: string;
  type: string;
  registrationId: string | null;
  status: string;
  reviewNotes: string | null;
  reviewedAt: string | null;
  users: { id: string; displayName: string; role: string; status: string }[];
};
type Incident = {
  id: string;
  donationId: string;
  summary: string;
  details: string | null;
  status: string;
  severity: string;
  createdAt: string;
};
type Stats = {
  donatedMeals: string;
  distributedMeals: string;
  activeDonations: number;
  averageTransitMinutes: number | null;
  performance: { status: string; selfPickup: boolean; _count: number }[];
};

function AdminOverview({ stats, pendingOrganizations }: { stats: Stats; pendingOrganizations: number }) {
  const max = Math.max(...stats.performance.map(row => row._count), 1);
  return <div className="admin-overview">
    <section className="admin-welcome">
      <div><p className="workspace-eyebrow">Network operations</p><h1>Administrator control room</h1><p>Monitor food rescue activity, organization readiness, and delivery operations from one place.</p><div className="admin-welcome-actions"><Link className="btn" to="?tab=organizations">Review organizations <ArrowRight size={15}/></Link><Link className="admin-text-link" to="?tab=pickups">Open assignments</Link></div></div>
      <div className="admin-welcome-image"><WorkspaceImage src="/images/workspace/admin-food-rescue.webp" alt="Illustrative food rescue volunteers organizing community donations" loading="eager" fetchPriority="high"/><span>Illustrative photo · not a platform donation</span></div>
    </section>
    <section className="admin-kpi-grid" aria-label="Network impact metrics">
      <MetricCard label="Meals offered" value={stats.donatedMeals} detail="All non-cancelled servings"/>
      <MetricCard label="Meals distributed" value={stats.distributedMeals} detail="Completed serving distributions"/>
      <MetricCard label="Active donations" value={stats.activeDonations} detail="Available, eligible listings"/>
      <MetricCard label="Organizations pending review" value={pendingOrganizations} detail="Awaiting administrator review"/>
    </section>
    <section className="card admin-performance">
      <div className="admin-section-heading"><div><p className="workspace-eyebrow">Operational throughput</p><h2>Delivery performance</h2></div><span className="admin-average"><strong>{stats.averageTransitMinutes === null ? "—" : stats.averageTransitMinutes.toFixed(1)}</strong><small>{stats.averageTransitMinutes === null ? "No completed partner trips" : "average transit minutes"}</small></span></div>
      {stats.performance.length ? <div className="admin-performance-list" role="list" aria-label="Delivery statuses by pickup type">{stats.performance.map(row => <div className="admin-performance-row" role="listitem" key={row.status + row.selfPickup}><span>{row.selfPickup ? "Self-pickup" : "Delivery partner"}<strong>{words(row.status)}</strong></span><div className="admin-bar-track" aria-hidden="true"><span style={{ width: `${Math.max(4, row._count / max * 100)}%` }}/></div><b>{row._count}</b></div>)}</div> : <p className="admin-chart-empty">No delivery activity has been recorded yet.</p>}
      <div className="tools"><Link className="btn secondary" to="?tab=pickups">Review assignments</Link><Link className="btn secondary" to="?tab=incidents">Review safety reports</Link></div>
    </section>
  </div>;
}

function Organizations({ orgs }: { orgs: Org[] }) {
  const { request, run, error, busy } = useAction();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [saved, setSaved] = useState("");
  const [confirmation, setConfirmation] = useState<{ id: string; name: string; status: string; registrationId: FormDataEntryValue | null; reviewNotes: FormDataEntryValue | null }>();
  const rows = orgs.filter(
    (o) =>
      (!filter || o.status === filter) &&
      [o.name, o.registrationId, o.type].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <>
      <section className="card pair">
        <label>
          Search organizations
          <input value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>
          Review status
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All statuses</option>
            {["PENDING", "VERIFIED", "SUSPENDED", "REJECTED"].map((v) => (
              <option key={v} value={v}>
                {words(v)}
              </option>
            ))}
          </select>
        </label>
      </section>
      <Feedback error={error} />
      {saved && <p role="status">{saved}</p>}
      {!rows.length && <p>No matching organizations.</p>}
      {rows.map((o) => (
        <article className="card stack" key={o.id}>
          <div className="row">
            <h2>{o.name}</h2>
            <span className="badge">{words(o.status)}</span>
          </div>
          <p>
            {words(o.type)} · {o.users.map((u) => u.displayName).join(", ")}
          </p>
          {o.reviewedAt && (
            <p>
              {date(o.reviewedAt)} · {o.registrationId} · {o.reviewNotes}
            </p>
          )}
          <details>
            <summary>Review credentials</summary>
            <form
              key={o.reviewedAt}
              onSubmit={(e) => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget);
                setSaved("");
                setConfirmation({ id: o.id, name: o.name, status: String(fields.get("status")), registrationId: fields.get("registrationId"), reviewNotes: fields.get("reviewNotes") });
              }}
            >
              <p>
                Check the original credentials before recording your decision. Never enter passwords or
                document images.
              </p>
              <label>
                Registration reference
                <input
                  name="registrationId"
                  required
                  minLength={3}
                  maxLength={100}
                  defaultValue={o.registrationId ?? ""}
                />
              </label>
              <label>
                Review notes
                <input name="reviewNotes" required minLength={5} maxLength={500} />
              </label>
              <label>
                Decision
                <select name="status" required defaultValue="">
                  <option value="">Choose decision</option>
                  <option value="VERIFIED">Approve</option>
                  <option value="REJECTED">Reject</option>
                  <option value="SUSPENDED">Suspend</option>
                </select>
              </label>
              <button className="btn" disabled={busy}>
                Save review
              </button>
            </form>
          </details>
        </article>
      ))}
      <ConfirmationDialog open={!!confirmation} title={confirmation ? `${words(confirmation.status)} ${confirmation.name}?` : "Confirm organization review"} description={confirmation ? `This records ${words(confirmation.status).toLowerCase()} for ${confirmation.name} and updates organization access. Review notes will be attached to this record.` : ""} confirmLabel={confirmation ? words(confirmation.status) : "Confirm"} danger={confirmation?.status !== "VERIFIED"} busy={busy} error={error} onClose={() => setConfirmation(undefined)} onConfirm={() => { if (confirmation) void run(async () => { await request("operations/organizations/" + confirmation.id + "/review", "POST", { status: confirmation.status, registrationId: confirmation.registrationId, reviewNotes: confirmation.reviewNotes }); setSaved(confirmation.name + " · " + words(confirmation.status)); }).then(ok => { if (ok) setConfirmation(undefined); }); }}/>
    </>
  );
}

function Job({
  a,
  orgs,
  incidents,
  tab,
}: {
  a: Allocation;
  orgs: Org[];
  incidents: Incident[];
  tab: string;
}) {
  const { request, run, busy, error } = useAction();
  const [confirmation, setConfirmation] = useState<{ title: string; description: string; label: string; danger?: boolean; path: string; method: string; body: object }>();
  const d = a.deliveries[0],
    food = a.donation;
  const expired = Date.parse(food.expiresAt) <= Date.now();
  const active = a.status === "ACCEPTED" && !food.rejected && !expired;
  const drivers = orgs
    .filter((o) => o.status === "VERIFIED" && o.type === "DELIVERY_PARTNER")
    .flatMap((o) =>
      o.users
        .filter((u) => u.status === "ACTIVE" && u.role === "DELIVERY_PARTNER")
        .map((u) => ({ ...u, org: o.name })),
    );
  const status =
    a.status === "CANCELLED"
      ? "Cancelled"
      : done(a)
        ? "Distributed"
        : food.rejected
          ? "Rejected"
          : expired
            ? "Expired"
            : food.safetyHold
              ? "On hold"
              : d?.status === "PENDING"
                ? "Requested"
                : words(d?.status || "AWAITING_SELECTION");
  return (
    <article className="card stack">
      <div className="row">
        <h2>{food.title}</h2>
        <span className="badge">{status}</span>
      </div>
      {!!food.photoUrls.length && <div className="admin-donation-photos" aria-label="Donor-provided donation photographs">{food.photoUrls.slice(0, 3).map((src, index) => <WorkspaceImage key={src + index} src={src} alt={`${food.title}, donor-provided food photograph ${index + 1}`}/>)}</div>}
      <strong>
        {food.donor.displayName} → {a.user.displayName} · {a.quantity} {food.unit.toLowerCase()}
      </strong>
      <p className="admin-participant-organizations"><span><small>Donor organization</small><strong>{food.donor.organization?.name || "Organization unavailable"}</strong></span><span><small>Recipient organization</small><strong>{a.user.organization?.name || "Organization unavailable"}</strong></span></p>
      <p>
        {food.pickupAddress}
        <br />
        Consume by {date(food.expiresAt)}
      </p>
      {d && (
        <>
          <p>
            {d.selfPickup ? "Self-pickup" : d.partner?.displayName || "Awaiting assignment"}
            {d.pickedUpAt && " · Collected " + date(d.pickedUpAt)}
            {d.deliveredAt && " · Delivered " + date(d.deliveredAt)}
          </p>
          <Locations id={d.id} />
          {d.inspections.map((i, index) => (
            <p key={index}>
              {date(i.inspectedAt)} · {words(i.outcome)} · {i.notes}
            </p>
          ))}
          {d.reviews.length > 0 && (
            <p>Participant ratings · {d.reviews.map((r) => r.rating + "/5").join(", ")}</p>
          )}
        </>
      )}
      {tab === "pickups" &&
        active &&
        !food.safetyHold &&
        (!d || d.status === "PENDING") &&
        (drivers.length ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const partnerId = String(new FormData(e.currentTarget).get("partner"));
              const partner = drivers.find(driver => driver.id === partnerId);
              setConfirmation({ title: "Assign delivery partner?", description: `Assign ${partner?.displayName || "the selected partner"} from ${partner?.org || "the verified organization"} to “${food.title}” for ${a.user.organization?.name || a.user.displayName}.`, label: "Assign partner", path: "operations/allocations/" + a.id, method: "POST", body: { action: "ASSIGN", partnerId } });
            }}
          >
            <label>
              Delivery partner
              <select required defaultValue="" name="partner">
                <option value="">Select a verified partner</option>
                {drivers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.displayName} · {u.org}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn" disabled={busy}>
              Assign partner
            </button>
          </form>
        ) : (
          <p>No verified partners available.</p>
        ))}
      {tab === "incidents" && (
        <>
          {incidents.map((i) => (
            <div key={i.id} className="notice">
              <strong>
                {words(i.severity)} · {words(i.status)}
              </strong>
              <p>
                {date(i.createdAt)} · {i.summary}
              </p>
              <p>{i.details}</p>
              {["OPEN", "INVESTIGATING"].includes(i.status) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const notes = new FormData(e.currentTarget).get("notes");
                    setConfirmation({ title: "Close this incident?", description: `Close “${i.summary}” with the supplied resolution notes. The donation safety hold will remain until an administrator records the required physical food decision.`, label: "Close incident", path: "operations/incidents/" + i.id + "/close", method: "PATCH", body: { notes: String(notes) } });
                  }}
                >
                  <label>
                    Closure notes
                    <input name="notes" required minLength={5} maxLength={500} />
                  </label>
                  <button disabled={busy} className="btn secondary">
                    Close report without releasing food
                  </button>
                </form>
              )}
            </div>
          ))}
          {active && (food.safetyHold || (d && !done(a))) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget);
                const outcome = String(fields.get("outcome"));
                setConfirmation({ title: outcome === "REJECTED" ? "Reject this food batch?" : "Record physical safety decision?", description: outcome === "REJECTED" ? `Permanently reject “${food.title}”. It will remain unavailable to all claims.` : `Record ${words(outcome).toLowerCase()} for “${food.title}”. Approval clears the batch hold and resolves open reports.`, label: outcome === "REJECTED" ? "Reject batch" : "Record decision", danger: outcome === "REJECTED", path: "operations/allocations/" + a.id, method: "POST", body: { action: "INSPECT", physical: fields.has("physical"), outcome, notes: fields.get("notes") } });
              }}
            >
              <p>
                Approval clears the batch hold and resolves all open reports. Rejection permanently blocks
                this batch.
              </p>
              <label className="tick">
                <input name="physical" type="checkbox" required />I reviewed all reports and physically
                inspected this food.
              </label>
              <label>
                Inspection notes
                <input name="notes" minLength={5} maxLength={500} required />
              </label>
              <label>
                Safety decision
                <select name="outcome" defaultValue="" required>
                  <option value="">Select decision</option>
                  <option value="APPROVED">Approve</option>
                  <option value="NEEDS_REVIEW">Keep on hold</option>
                  <option value="REJECTED">Reject batch</option>
                </select>
              </label>
              <button className="btn" disabled={busy}>
                Record inspection
              </button>
            </form>
          )}
        </>
      )}
      <Feedback error={error} />
      <ConfirmationDialog open={!!confirmation} title={confirmation?.title || "Confirm operational action"} description={confirmation?.description || ""} confirmLabel={confirmation?.label || "Confirm"} danger={confirmation?.danger} busy={busy} error={error} onClose={() => setConfirmation(undefined)} onConfirm={() => { if (confirmation) void run(async () => { await request(confirmation.path, confirmation.method, confirmation.body); }).then(ok => { if (ok) setConfirmation(undefined); }); }}/>
    </article>
  );
}

export default function Admin({ items, tab, tick }: { items: Allocation[]; tab: string; tick: number }) {
  const { request } = useAction();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [issues, setIssues] = useState<Incident[]>([]);
  const [stats, setStats] = useState<Stats>();
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState("");
  useEffect(() => {
    let live = true;
    async function load() {
      if (tab === "overview") {
        const [value, organizations] = await Promise.all([
          request<Stats>("operations/analytics"), request<Org[]>("operations/organizations"),
        ]);
        if (live) { setStats(value); setOrgs(organizations); }
      }
      if (tab === "organizations" || tab === "pickups") {
        const value = await request<Org[]>("operations/organizations");
        if (live) setOrgs(value);
      }
      if (tab === "incidents") {
        const value = await request<Incident[]>("operations/incidents");
        if (live) setIssues(value);
      }
      if (live) {
        setLoaded(tab);
        setError("");
      }
    }
    void load().catch((e) => {
      if (live) setError(e.message);
    });
    return () => {
      live = false;
    };
  }, [request, tick, tab]);
  if (error) return <Feedback error={error} />;
  if (loaded !== tab) return <p role="status">Loading records…</p>;
  if (tab === "overview" && stats) return <AdminOverview stats={stats} pendingOrganizations={orgs.filter(org => org.status === "PENDING").length} />;
  if (tab === "organizations") return <Organizations orgs={orgs} />;
  const rows = items.filter(
    (a) =>
      tab === "history" ||
      (a.status === "ACCEPTED" &&
        (tab === "incidents"
          ? a.donation.safetyHold ||
            !!a.deliveries.length ||
            issues.some((i) => i.donationId === a.donation.id)
          : a.deliveries[0]?.status !== "DELIVERED")),
  ).filter(a => {
    const delivery = a.deliveries[0];
    const current = a.status === "CANCELLED" ? "CANCELLED" : done(a) ? "DELIVERED" : a.donation.rejected ? "REJECTED" : a.donation.safetyHold ? "SAFETY_HOLD" : delivery?.status || "AWAITING_SELECTION";
    if (statusFilter !== "ALL" && current !== statusFilter) return false;
    const text = [a.donation.title, a.donation.donor.displayName, a.user.displayName, a.donation.pickupAddress,
      ...issues.filter(issue => issue.donationId === a.donation.id).map(issue => issue.summary)].join(" ").toLowerCase();
    return text.includes(search.trim().toLowerCase());
  });
  rows.sort((a, b) =>
    tab === "incidents"
      ? Number(b.donation.safetyHold) - Number(a.donation.safetyHold)
      : Number(b.deliveries[0]?.status === "PENDING") - Number(a.deliveries[0]?.status === "PENDING"),
  );
  return rows.length ? (
    <>
      {tab !== "organizations" && <div className="admin-queue-toolbar"><label><span>Search operations</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Food, participant, pickup address"/></label><label><span>Status</span><select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="ALL">All statuses</option><option value="AWAITING_SELECTION">Awaiting pickup choice</option><option value="PENDING">Delivery requested</option><option value="ASSIGNED">Assigned</option><option value="PICKED_UP">Picked up</option><option value="IN_TRANSIT">In transit</option><option value="DELIVERED">Delivered</option><option value="SAFETY_HOLD">Safety hold</option><option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option></select></label><span>{rows.length} records</span></div>}
      {rows.map((a) => (
        <Job
          key={a.id}
          a={a}
          orgs={orgs}
          tab={tab}
          incidents={issues.filter((i) => i.donationId === a.donation.id)}
        />
      ))}
    </>
  ) : (
    <><div className="admin-queue-toolbar"><label><span>Search operations</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Food, participant, pickup address"/></label><label><span>Status</span><select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="ALL">All statuses</option><option value="AWAITING_SELECTION">Awaiting pickup choice</option><option value="PENDING">Delivery requested</option><option value="ASSIGNED">Assigned</option><option value="PICKED_UP">Picked up</option><option value="IN_TRANSIT">In transit</option><option value="DELIVERED">Delivered</option><option value="SAFETY_HOLD">Safety hold</option><option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option></select></label><span>0 records</span></div><div className="admin-empty-state"><h2>{search || statusFilter !== "ALL" ? "No matching operations" : "No records to show"}</h2><p>{search || statusFilter !== "ALL" ? "Try a different search or status." : "No assignments or safety records are available in this view."}</p></div></>
  );
}
