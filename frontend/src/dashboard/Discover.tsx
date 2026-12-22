import { useEffect, useRef, useState } from "react";
import { Feedback } from "../ui";
import { date, useAction, words, type Food, type Match, type Need } from "./data";
import { Options } from "./ListingForm";

export function Discover({ needs, tick, selected, availableFoods = [] }: { needs: Need[]; tick: number; selected: string; availableFoods?: Food[] }) {
  const { request, go, run, error, busy } = useAction();
  const [category, setCategory] = useState("");
  const [choice, setChoice] = useState(selected);
  const [radius, setRadius] = useState("25");
  const [results, setResults] = useState<{ path: string; matches: Match[] }>();
  const [failure, setFailure] = useState("");
  const [pendingClaim, setPendingClaim] = useState<{ food: Match; quantity: number }>();
  const keys = useRef(new Map<string, string>());
  const open = needs.filter(
    (n) =>
      ["OPEN", "PARTIALLY_FULFILLED"].includes(n.status) &&
      (!n.neededBy || Date.parse(n.neededBy) > Date.now()),
  );
  const filtered = open.filter((n) => !category || n.category === category);
  const need = filtered.find((n) => n.id === choice) ?? filtered[0];
  const path = need
    ? "matching/requirements/" + need.id + "/donations?radiusKm=" + radius + "&category=" + need.category
    : "";
  useEffect(() => {
    let live = true;
    if (path)
      request<{ matches: Match[] }>(path)
        .then(({ matches }) => {
          if (live) {
            setResults({ path, matches });
            setFailure("");
          }
        })
        .catch((e) => {
          if (live) setFailure(e.message);
        });
    return () => {
      live = false;
    };
  }, [path, request, tick]);
  const matches = results?.path === path ? results.matches : undefined;
  function claim(food: Match, quantity: number) {
    setPendingClaim({ food, quantity });
  }
  function confirmClaim(food: Match, quantity: number) {
    const data = { donationId: food.id, requirementId: need.id, quantity };
    const identity = JSON.stringify(data);
    const key = keys.current.get(identity) ?? crypto.randomUUID();
    keys.current.set(identity, key);
    void run(async () => {
      await request("claims", "POST", data, key);
      go("pickups");
    });
  }
  if (open.length && !need)
    return (
      <button className="btn" onClick={() => setCategory("")}>
        Reset unavailable category
      </button>
    );
  if (!open.length)
    return (
      <div className="card">
        <Feedback error={error} />
        <p>Add an open requirement to find compatible food nearby.</p>
        <button className="btn mt-4" onClick={() => go("list")}>
          Manage requirements
        </button>
      </div>
    );
  return (
    <>
      <section className="card stack">
        <div className="pair">
          <label>
            Category
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All requested categories</option>
              <Options items={[...new Set(open.map((n) => n.category))]} />
            </select>
          </label>
          <label>
            Search radius
            <select value={radius} onChange={(e) => setRadius(e.target.value)}>
              {[1, 5, 10, 25, 50, 100].map((k) => (
                <option key={k} value={k}>
                  {k} km
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Requirement and location
          <select value={need.id} onChange={(e) => setChoice(e.target.value)}>
            {filtered.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title}
              </option>
            ))}
          </select>
        </label>
        <strong>
          {need.remaining} {need.unit.toLowerCase()} needed at {need.location?.latitude},{" "}
          {need.location?.longitude}
        </strong>
        <small>{availableFoods.length} eligible donation listings currently available across the network.</small>
        <p>
          Matches use your requirement’s location, category and unit. Claims are first come, first served.
        </p>
        <Feedback error={failure || error} />
      </section>
      {!failure && !matches && <p role="status">Finding nearby donations…</p>}
      {!matches?.length && matches && (
        <p className="card">No matches nearby. Try a wider radius or another requirement.</p>
      )}
      {matches?.map((food) => (
        <article key={need.id + food.id} className="card stack">
          <div className="photos">
            {food.photoUrls.map((src, i) => (
              <img
                loading="lazy"
                referrerPolicy="no-referrer"
                src={src}
                alt={food.title + " photo " + (i + 1)}
                key={i}
              />
            ))}
          </div>
          <div>
            <p className="eyebrow">
              {food.distanceKm.toFixed(1)} km · {words(food.dietClassification)}
            </p>
            <h2>{food.title}</h2>
            <p>{food.description}</p>
          </div>
          <p>
            {food.pickupAddress}
            <br />
            Prepared {date(food.preparedAt)} · Consume by {date(food.consumptionDeadline)}
          </p>
          <p>
            Storage: {food.storageDetails}
            <br />
            Allergens: {food.allergens.join(", ") || "None declared"}
          </p>
          <strong>
            {Number(food.remaining)} available · Up to {Number(food.maxClaimable)} {food.unit.toLowerCase()}{" "}
            for you
          </strong>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              claim(food, Number(new FormData(e.currentTarget).get("amount")));
            }}
          >
            <label>
              Claim quantity
              <input
                key={food.maxClaimable}
                name="amount"
                type="number"
                required
                step=".001"
                min=".001"
                max={food.maxClaimable}
                defaultValue={food.maxClaimable}
              />
            </label>
            <button className="btn" disabled={busy || !!failure}>
              {busy ? "Claiming…" : "Claim food"}
            </button>
          </form>
        </article>
      ))}
      {pendingClaim && <div className="workspace-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPendingClaim(undefined); }}><section className="workspace-dialog" role="alertdialog" aria-modal="true" aria-labelledby="claim-dialog-title" aria-describedby="claim-dialog-description"><p className="workspace-eyebrow">Confirm allocation</p><h2 id="claim-dialog-title">Claim {pendingClaim.quantity} {pendingClaim.food.unit.toLowerCase()}?</h2><p id="claim-dialog-description">This first come, first served claim reserves {pendingClaim.food.title} for “{need.title}”. Check pickup location, preparation time, consumption deadline, storage and declared allergens before continuing.</p><div className="tools"><button className="btn" disabled={busy} onClick={() => { const claim = pendingClaim; setPendingClaim(undefined); confirmClaim(claim.food, claim.quantity); }}>Confirm claim</button><button className="minor" disabled={busy} onClick={() => setPendingClaim(undefined)}>Go back</button></div></section></div>}
    </>
  );
}
