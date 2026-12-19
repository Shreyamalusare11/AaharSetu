import { useEffect, useState } from "react";
import { Locations } from "./Locations";
import { Feedback } from "../ui";
import { date, done, useAction, words, type Allocation } from "./data";
import { Confirm, ShowProof, type Proof } from "./Proof";

export default function Pickup({
  item,
  history,
  partner = false,
}: {
  partner?: boolean;
  item: Allocation;
  history: boolean;
}) {
  const { donor, request, run, busy, error } = useAction();
  const [proof, setProof] = useState<Proof>();
  const [success, setSuccess] = useState("");
  const food = item.donation;
  const delivery = item.deliveries[0];
  const recipient = donor ? item.user : food.donor;
  const me = partner ? delivery.partnerId : donor ? food.donorId : item.userId;
  const targets = partner
    ? [
        { id: item.userId, name: item.user.displayName },
        { id: food.donorId, name: food.donor.displayName },
      ]
    : [
        { id: donor ? item.userId : food.donorId, name: recipient.displayName },
        ...(delivery?.partnerId
          ? [{ id: delivery.partnerId, name: delivery.partner?.displayName || "Delivery partner" }]
          : []),
      ];
  const stage = delivery?.status;
  const distribution = done(item);
  const blocked = food.rejected
    ? "Rejected"
    : food.safetyHold
      ? "Safety hold"
      : Date.parse(food.expiresAt) <= Date.now()
        ? "Expired"
        : "";
  const status =
    item.status === "CANCELLED"
      ? "Cancelled"
      : distribution
        ? "Distributed"
        : blocked ||
          (stage === "PENDING" ? "Delivery requested" : stage ? words(stage) : "Awaiting pickup choice");
  useEffect(() => {
    if (!delivery?.inspected || blocked) setProof(undefined);
  }, [delivery?.inspected, blocked]);
  function act(action: string, extra: object = {}) {
    setSuccess("");
    void run(async () => {
      const result = await request<Proof>("operations/allocations/" + item.id, "POST", { action, ...extra });
      if (action === "ISSUE") setProof(result);
      else setSuccess(action === "RATE" ? "Rating saved." : "Status updated.");
    });
  }
  const active = !history && !blocked && !distribution && item.status === "ACCEPTED";
  const issue =
    !partner && active && delivery?.inspected && (donor ? stage === "ASSIGNED" : stage === "IN_TRANSIT");
  return (
    <article className="card stack">
      <div className="row">
        <h2>{food.title}</h2>
        <span className="badge">{status}</span>
      </div>
      <strong>
        {item.quantity} {food.unit.toLowerCase()} · {recipient.displayName}
      </strong>
      <p>
        {food.pickupAddress}
        <br />
        Claimed {date(item.createdAt)} · Consume by {date(food.expiresAt)}
      </p>
      {delivery && (
        <p>
          {delivery.selfPickup
            ? "NGO self-pickup"
            : delivery.partner?.displayName || "Waiting for partner assignment"}
          {delivery.inspected && " · Inspection approved"}
        </p>
      )}
      {delivery?.pickedUpAt && (
        <p>
          Collected {date(delivery.pickedUpAt)}
          {delivery.deliveredAt && " · Delivered " + date(delivery.deliveredAt)}
        </p>
      )}
      {partner && <p>Deliver to {item.user.displayName}</p>}
      {partner && active && <Locations id={delivery.id} />}
      {partner && active && stage === "PICKED_UP" && delivery.inspected && (
        <button className="btn" disabled={busy} onClick={() => act("TRANSIT")}>
          Start transit
        </button>
      )}
      {distribution && <p>Distribution confirmed {date(distribution.distributedAt)}</p>}
      {active && !partner && !donor && (!delivery || stage === "PENDING") && (
        <div className="tools">
          <button disabled={busy} className="btn" onClick={() => act("SELF_PICKUP")}>
            Self-pickup
          </button>
          {!delivery && (
            <button disabled={busy} className="btn secondary" onClick={() => act("REQUEST_DELIVERY")}>
              Request delivery
            </button>
          )}
          <button
            className="minor"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Cancel this claim and restore its quantity?"))
                void run(async () => {
                  await request("claims/" + item.id, "DELETE");
                });
            }}
          >
            Cancel claim
          </button>
        </div>
      )}
      {active && donor && !delivery && (
        <p>The NGO chooses pickup or delivery. Check back for their selection.</p>
      )}
      {active && delivery && !delivery.inspected && !partner && (donor || !delivery.selfPickup) && (
        <p>Waiting for physical inspection before handover.</p>
      )}
      {active && !donor && (partner || delivery?.selfPickup) && !delivery.inspected && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const outcome = data.get("outcome");
            if (outcome !== "REJECTED" || window.confirm("Permanently reject this entire donation?"))
              act("INSPECT", { outcome, physical: data.has("physical"), notes: data.get("notes") });
          }}
        >
          <p>
            Storage: {food.storageDetails} · Allergens: {food.allergens.join(", ") || "None declared"}
          </p>
          <label className="tick">
            <input type="checkbox" required name="physical" />I physically inspected this food in person.
          </label>
          <label>
            Inspection notes
            <input name="notes" required minLength={5} maxLength={500} />
          </label>
          <label>
            Inspection decision
            <select name="outcome" required defaultValue="">
              <option value="">Choose a decision</option>
              <option value="APPROVED">Approve</option>
              <option value="NEEDS_REVIEW">Hold for review</option>
              <option value="REJECTED">Reject entire donation</option>
            </select>
          </label>
          <button className="btn" disabled={busy}>
            Record inspection
          </button>
        </form>
      )}
      {issue && (
        <>
          <button className="btn" disabled={busy} onClick={() => act("ISSUE")}>
            {proof ? "Replace code" : donor ? "Issue pickup code" : "Issue delivery code"}
          </button>
          {proof && <ShowProof key={proof.expiresAt} proof={proof} />}
        </>
      )}
      {active &&
        !donor &&
        (partner || delivery?.selfPickup) &&
        (stage === "ASSIGNED" || stage === "IN_TRANSIT") &&
        delivery.inspected && (
          <Confirm
            key={stage}
            dropoff={stage === "IN_TRANSIT"}
            id={item.id}
            busy={busy}
            confirm={(otp) => act("CONFIRM", { otp })}
          />
        )}
      {active && !partner && !donor && delivery?.inspected && stage === "DELIVERED" && (
        <button
          className="btn"
          disabled={busy}
          onClick={() => {
            if (
              window.confirm(
                "Confirm all " + item.quantity + " " + food.unit.toLowerCase() + " were distributed?",
              )
            )
              act("DISTRIBUTE", { quantity: Number(item.quantity) });
          }}
        >
          Confirm distribution
        </button>
      )}
      {stage === "DELIVERED" &&
        targets.map((target) => {
          const existing = delivery.reviews.find((r) => r.authorId === me && r.subjectUserId === target.id);
          return existing ? (
            <p key={target.id}>
              You rated {target.name} {existing.rating}/5
            </p>
          ) : (
            <form
              key={target.id}
              onSubmit={(e) => {
                e.preventDefault();
                act("RATE", {
                  subjectUserId: target.id,
                  rating: Number(new FormData(e.currentTarget).get("rating")),
                });
              }}
            >
              <label>
                Rate {target.name}
                <select name="rating" defaultValue="" required>
                  <option value="">Select rating</option>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn secondary" disabled={busy}>
                Submit rating
              </button>
            </form>
          );
        })}
      {item.status === "ACCEPTED" && !food.safetyHold && (
        <details>
          <summary>Report a safety concern</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act("REPORT", { summary: f.get("summary"), severity: f.get("severity") });
            }}
          >
            <label>
              Concern
              <input name="summary" minLength={5} maxLength={240} required />
            </label>
            <label>
              Severity
              <select name="severity">
                {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <button className="btn" disabled={busy}>
              Report and hold batch
            </button>
          </form>
        </details>
      )}
      {success && <p role="status">{success}</p>}
      <Feedback error={error} />
    </article>
  );
}
