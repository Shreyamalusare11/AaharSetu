import {lazy} from "react";
const Admin=lazy(()=>import("./Admin"));
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Bell,
  ClipboardList,
  History,
  LayoutDashboard,
  MapPin,
  Plus,
  RefreshCw,
  Truck,
  UserRound,
} from "lucide-react";
import { label, type User } from "../auth";
import { Feedback } from "../ui";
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
import "./dashboard.css";

type Summary = { donations: Food[]; impact: Record<string, string> };
type Data = { donorData?: Summary; needs: Need[]; notices: Notice[]; allocations: Allocation[] };
function Inbox({ items }: { items: Notice[] }) {
  const { request, run, busy, error } = useAction();
  return (
    <>
      <Feedback error={error} />
      {!items.length && <p className="card">No notifications yet.</p>}
      {items.map((n) => (
        <article className="card" key={n.id}>
          <div className="row">
            <strong>{n.title}</strong>
            <small>{date(n.createdAt)}</small>
          </div>
          <p>{n.body}</p>
          {n.status === "UNREAD" && (
            <button
              className="minor"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await request("operations/notifications/" + n.id + "/read", "PATCH");
                })
              }
            >
              Mark as read
            </button>
          )}
        </article>
      ))}
    </>
  );
}

function Listings({ data, find }: { data: Data; find: (id: string) => void }) {
  const { request, run, busy, error, donor } = useAction();
  const [params, setParams] = useSearchParams();
  const edit = params.get("edit");
  const need = data.needs.find((n) => n.id === edit);
  if (edit === "new" || need) return <ListingForm need={need} close={() => setParams({ tab: "list" })} />;
  return (
    <>
      <div>
        <button className="btn" onClick={() => setParams({ tab: "list", edit: "new" })}>
          <Plus /> {donor ? "New donation" : "New requirement"}
        </button>
      </div>
      <Feedback error={error} />
      {data.donorData?.donations.map((d) => {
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
                <img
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
              <button
                className="minor"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Delete this unused listing?"))
                    void run(async () => {
                      await request("donations/" + d.id, "DELETE");
                    });
                }}
              >
                Delete unused donation
              </button>
            )}
          </article>
        );
      })}
      {data.needs.map((n) => (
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
                <button
                  className="minor"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Delete this requirement?"))
                      void run(async () => {
                        await request("requirements/" + n.id, "DELETE");
                      });
                  }}
                >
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
    </>
  );
}

export default function Dashboard({ account, user }: { account: string; user: User }) {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<Data>();
  const [failure, setFailure] = useState("");
  const [tick, setTick] = useState(0);
  const request = useMemo(() => api(account), [account]);
  const donor = user.role === "DONOR";
  const admin = user.role === "ADMIN";
  const partner = user.role === "DELIVERY_PARTNER";
  const verified = admin || user.organization?.status === "VERIFIED";
  const refresh = () => setTick((v) => v + 1);
  const go = (tab: string) => setParams({ tab });
  const links = [
    { id: "overview", title: "Overview", icon: LayoutDashboard },
    ...(admin
      ? [
          { id: "organizations", title: "Organizations", icon: ClipboardList },
          { id: "incidents", title: "Safety", icon: MapPin },
        ]
      : partner
        ? []
        : [{ id: "list", title: donor ? "Donations" : "Requirements", icon: ClipboardList }]),
    ...(user.role === "NGO" ? [{ id: "discover", title: "Discover", icon: MapPin }] : []),
    { id: "pickups", title: admin ? "Assignments" : partner ? "Deliveries" : "Pickups", icon: Truck },
    { id: "history", title: "History", icon: History },
    { id: "inbox", title: "Notifications", icon: Bell },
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
      const [notices, allocations, donorData, requirements] = await Promise.all([
        request<Notice[]>("operations/notifications"),
        verified && (["history","pickups","incidents"].includes(tab) || (tab==="overview"&&!admin))
          ? request<Allocation[]>("operations/allocations"+(tab==="history"||tab==="overview"?"?history=1":"")) : [],
        verified && donor && ["list","overview"].includes(tab) ? request<Summary>("donations") : undefined,
        verified && !admin && !partner && !donor && ["list","overview","discover"].includes(tab)
          ? request<{ requirements: Need[] }>("requirements")
          : undefined,
      ]);
      if (live) {
        setData({ notices, allocations, donorData, needs: requirements?.requirements ?? [] });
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
  const unread = data?.notices.filter((n) => n.status === "UNREAD").length || 0;
  const history = tab === "history";
  const activities = history ? (data?.allocations ?? []) : pending;
  const ratings =
    data?.allocations.flatMap((a) =>
      a.deliveries.flatMap((d) =>
        d.reviews.filter((r) => r.subjectUserId === d.partnerId).map((r) => r.rating),
      ),
    ) ?? [];
  const stats = partner
    ? {
        active: pending.length,
        delivered: data?.allocations.filter((a) => a.deliveries[0]?.status === "DELIVERED").length,
        rating: ratings.length
          ? (ratings.reduce((sum, n) => sum + n, 0) / ratings.length).toFixed(1) + "/5"
          : "Unrated",
      }
    : donor
      ? data?.donorData?.impact
      : {
          requirements: data?.needs.length,
          pickups: pending.length,
          distributed: data?.allocations.filter(done).length,
        };
  return (
    <Context.Provider value={{ request, refresh, go, donor }}>
      <div className="wrap layout hub">
        <nav aria-label="Workspace">
          {links.map(({ id, title, icon: Icon }) => (
            <Link
              key={id}
              to={"?tab=" + id}
              aria-current={tab === id ? "page" : undefined}
              className={tab === id ? "active" : ""}
            >
              <Icon size={18} />
              {title}
              {id === "inbox" && unread > 0 && <span className="badge">{unread}</span>}
            </Link>
          ))}
          <Link to="/profile">
            <UserRound size={18} />
            Profile
          </Link>
        </nav>
        <main id="main" className="stack">
          <div className="row">
            <div>
              <p className="eyebrow">{label(user.role)} workspace</p>
              <h1>{tab === "overview" ? "Welcome, " + user.displayName : current.title}</h1>
            </div>
            <button className="minor" aria-label="Refresh data" onClick={refresh}>
              <RefreshCw size={18} />
            </button>
          </div>
          <Feedback error={failure} />
          {!data && !failure && <p role="status">Loading workspace…</p>}
          {admin && data && tab !== "inbox" && <Admin tick={tick} tab={tab} items={data.allocations} />}
          {!admin && tab === "overview" && (
            <>
              <section className="org row">
                <strong>{user.organization?.name}</strong>
                <span className="badge">{words(user.organization?.status || "Pending")}</span>
                {!verified && (
                  <p>
                    {user.organization?.status === "PENDING"
                      ? "Your organization is awaiting admin review."
                      : "Contact an administrator to review your credentials."}
                  </p>
                )}
              </section>
              {verified && data && (
                <>
                  <section className="card stack">
                    <h2>{partner ? "Delivery performance" : donor ? "Meal impact" : "Activity"}</h2>
                    <div className="totals">
                      {Object.entries(stats ?? {}).map(([key, value]) => (
                        <div key={key}>
                          <strong>{value}</strong>
                          {words(key)}
                        </div>
                      ))}
                    </div>
                    <p>
                      {partner
                        ? "Assigned deliveries, completed handovers and average rating."
                        : donor
                          ? "All-time servings only. Weights and packages are counted separately on each listing."
                          : "Requirements, pending pickups and completed distributions."}
                    </p>
                    {partner ? (
                      <Link className="btn" to="?tab=pickups">
                        View deliveries
                      </Link>
                    ) : (
                      <div className="tools">
                        <Link className="btn" to="?tab=list&edit=new">
                          <Plus />
                          {donor ? "New donation" : "New requirement"}
                        </Link>
                        <button className="btn secondary" onClick={() => go(donor ? "pickups" : "discover")}>
                          {donor ? "Manage pickups" : "Find food"}
                        </button>
                      </div>
                    )}
                  </section>
                  <section className="card">
                    <h2>Recent activity</h2>
                    {data.allocations.slice(0, 4).map((a) => (
                      <Link className="row activity" key={a.id} to="?tab=history">
                        <strong>{a.donation.title}</strong>
                        <span>
                          {a.quantity} {a.donation.unit.toLowerCase()} ·{" "}
                          {done(a) ? "Distributed" : words(a.deliveries[0]?.status || a.status)}
                        </span>
                      </Link>
                    ))}
                    {!data.allocations.length && <p>Your transactions will appear here.</p>}
                  </section>
                </>
              )}
            </>
          )}
          {data && tab === "inbox" && <Inbox items={data.notices} />}
          {verified && data && tab === "list" && (
            <Listings data={data} find={(id) => setParams({ tab: "discover", need: id })} />
          )}
          {verified && data && tab === "discover" && (
            <Discover needs={data.needs} tick={tick} selected={params.get("need") || ""} />
          )}
          {!admin && verified && data && (tab === "pickups" || history) && (
            <>
              {!activities.length && (
                <p className="card">
                  {history
                    ? "No transactions yet."
                    : "No pending pickups. Completed distributions appear in history."}
                </p>
              )}
              {activities.map((a) => (
                <Pickup partner={partner} key={a.id} item={a} history={history} />
              ))}
            </>
          )}
        </main>
      </div>
    </Context.Provider>
  );
}
