import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Feedback } from "../ui";
import { useAction, words, date, done, type Allocation } from "./data";
import { Locations } from "./Locations";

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

function Organizations({ orgs }: { orgs: Org[] }) {
  const { request, run, error, busy } = useAction();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [saved, setSaved] = useState("");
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
                void run(async () => {
                  await request(
                    "operations/organizations/" + o.id + "/review",
                    "POST",
                    Object.fromEntries(fields),
                  );
                  setSaved(o.name + " · " + words(String(fields.get("status"))));
                });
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
  function act(body: object) {
    void run(async () => {
      await request("operations/allocations/" + a.id, "POST", body);
    });
  }
  return (
    <article className="card stack">
      <div className="row">
        <h2>{food.title}</h2>
        <span className="badge">{status}</span>
      </div>
      <strong>
        {food.donor.displayName} → {a.user.displayName} · {a.quantity} {food.unit.toLowerCase()}
      </strong>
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
              act({ action: "ASSIGN", partnerId: new FormData(e.currentTarget).get("partner") });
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
                    void run(async () => {
                      await request("operations/incidents/" + i.id + "/close", "PATCH", { notes });
                    });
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
                if (window.confirm("Record this physical decision for the donation?"))
                  act({
                    action: "INSPECT",
                    physical: fields.has("physical"),
                    outcome: fields.get("outcome"),
                    notes: fields.get("notes"),
                  });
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
    </article>
  );
}

export default function Admin({ items, tab, tick }: { items: Allocation[]; tab: string; tick: number }) {
  const { request } = useAction();
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [issues, setIssues] = useState<Incident[]>([]);
  const [stats, setStats] = useState<Stats>();
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState("");
  useEffect(() => {
    let live = true;
    async function load() {
      if (tab === "overview") {
        const value = await request<Stats>("operations/analytics");
        if (live) setStats(value);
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
  if (tab === "overview" && stats)
    return (
      <>
        <section className="card stack">
          <h2>Network impact</h2>
          <div className="totals">
            {[
              ["Meals offered", stats.donatedMeals],
              ["Distributed", stats.distributedMeals],
              ["Active donations", stats.activeDonations],
            ].map(([k, v]) => (
              <div key={k}>
                <strong>{v}</strong>
                {k}
              </div>
            ))}
          </div>
          <div className="tools">
            <Link className="btn" to="?tab=pickups">
              Review assignments
            </Link>
            <Link className="btn secondary" to="?tab=organizations">
              Manage organizations
            </Link>
          </div>
        </section>
        <section className="card stack">
          <h2>Delivery performance</h2>
          <p>
            {stats.averageTransitMinutes === null
              ? "No completed partner trips yet."
              : stats.averageTransitMinutes.toFixed(1) + " min average transit"}
          </p>
          {stats.performance.map((row) => (
            <div key={row.status + row.selfPickup} className="row activity">
              <span>
                {row.selfPickup ? "Self-pickup" : "Partner"} · {words(row.status)}
              </span>
              <strong>{row._count}</strong>
            </div>
          ))}
        </section>
      </>
    );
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
  );
  rows.sort((a, b) =>
    tab === "incidents"
      ? Number(b.donation.safetyHold) - Number(a.donation.safetyHold)
      : Number(b.deliveries[0]?.status === "PENDING") - Number(a.deliveries[0]?.status === "PENDING"),
  );
  return rows.length ? (
    <>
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
    <p className="card">No records to show.</p>
  );
}
