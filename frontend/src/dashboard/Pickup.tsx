import { useEffect, useState } from "react";
import { Locations } from "./Locations";
import { Feedback } from "../ui";
import { date, done, useAction, words, type Allocation } from "./data";
import { Confirm, ShowProof, type Proof } from "./Proof";
import { ConfirmationDialog, WorkspaceImage, StatusPill } from "../workspace/components";
import { ShieldAlert } from "lucide-react";

function DeliveryTimeline({ item, delivery }: { item: Allocation; delivery: Allocation["deliveries"][number] }) {
  const approved = [...delivery.inspections].reverse().find(entry => entry.outcome === "APPROVED");
  const steps = [
    { label: delivery.status === "PENDING" ? "Delivery requested" : "Partner assignment", complete: ["PENDING", "ASSIGNED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"].includes(delivery.status), time: delivery.createdAt },
    { label: "Physical food inspection", complete: delivery.inspected, time: approved?.inspectedAt },
    { label: "Pickup verification", complete: !!delivery.pickedUpAt, time: delivery.pickedUpAt },
    ...(!delivery.selfPickup ? [{ label: "In transit", complete: ["IN_TRANSIT", "DELIVERED"].includes(delivery.status), time: null as string | null }] : []),
    { label: delivery.selfPickup ? "Pickup handover completed" : "Delivery handover completed", complete: !!delivery.deliveredAt, time: delivery.deliveredAt },
  ];
  const activeIndex = steps.findIndex(step => !step.complete);
  const terminal = ["FAILED", "CANCELLED"].includes(delivery.status) || item.status === "CANCELLED";
  return <section className="partner-timeline" aria-label="Delivery progress"><div className="partner-timeline-heading"><strong>Delivery progress</strong>{terminal ? <StatusPill tone="danger">{words(delivery.status === "FAILED" ? "Failed" : "Cancelled")}</StatusPill> : <StatusPill tone={delivery.status === "DELIVERED" ? "success" : "info"}>{stageTitleForTimeline(delivery.status)}</StatusPill>}</div><ol>{steps.map((step, index) => <li key={step.label} className={step.complete ? "is-complete" : index === activeIndex && !terminal ? "is-current" : "is-upcoming"}><span className="partner-timeline-node" aria-hidden="true">{step.complete ? "✓" : index + 1}</span><span><strong>{step.label}</strong>{step.time && <small>{date(step.time)}</small>}</span></li>)}</ol></section>;
}

function stageTitleForTimeline(status: string) {
  return status === "PENDING" ? "Assignment requested" : status === "ASSIGNED" ? "Pickup preparation" : status === "PICKED_UP" ? "Pickup complete" : status === "IN_TRANSIT" ? "En route" : words(status);
}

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
  const [confirmation, setConfirmation] = useState<{ title: string; description: string; label: string; danger?: boolean; execute: () => Promise<void> }>();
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
    <article className={"card stack" + (partner ? " partner-pickup-card" : "")}>
      <div className="row">
        <h2>{food.title}</h2>
        <StatusPill tone={status === "Distributed" || status === "Delivered" ? "success" : blocked ? "danger" : stage === "IN_TRANSIT" ? "info" : "pending"}>{status}</StatusPill>
      </div>
      {partner && !!food.photoUrls.length && <div className="partner-pickup-photos" aria-label="Donor-provided donation photographs">{food.photoUrls.slice(0, 2).map((src, index) => <WorkspaceImage key={src + index} src={src} alt={`${food.title}, donor-provided food photograph ${index + 1}`}/>)}</div>}
      {partner && <p className="partner-organization-flow"><span><small>Pickup organization</small><strong>{food.donor.organization?.name || food.donor.displayName}</strong></span><span aria-hidden="true">→</span><span><small>Receiving organization</small><strong>{item.user.organization?.name || item.user.displayName}</strong></span></p>}
      {partner && blocked && <div className="partner-safety-alert" role="alert"><ShieldAlert size={18}/><span><strong>{blocked}. Stop this handover.</strong> Contact the administrator before collecting or transferring this food.</span></div>}
      {partner && <section className="partner-safety-details" aria-label="Food safety details"><h3>Food safety details</h3><p><strong>Storage:</strong> {food.storageDetails}</p><p><strong>Allergens:</strong> {food.allergens.join(", ") || "None declared"}</p><p><strong>Consume by:</strong> {date(food.expiresAt)}</p></section>}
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
      {partner && delivery && <DeliveryTimeline item={item} delivery={delivery} />}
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
              setConfirmation({ title: "Cancel this claim?", description: `Cancel ${item.quantity} ${food.unit.toLowerCase()} of “${food.title}”. The allocation will be released and its quantity restored if the claim is still eligible.`, label: "Cancel claim", danger: true, execute: async () => { await request("claims/" + item.id, "DELETE"); setSuccess("Claim cancelled and quantity restored."); } });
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
            const outcome = String(data.get("outcome"));
            const payload = { outcome, physical: data.has("physical"), notes: data.get("notes") };
            setConfirmation({ title: outcome === "REJECTED" ? "Reject this entire donation?" : "Record food inspection?", description: outcome === "REJECTED" ? `Rejecting “${food.title}” permanently blocks this donation for every claim. Record only after the required physical inspection.` : `Record the ${words(outcome).toLowerCase()} inspection outcome for “${food.title}”?`, label: outcome === "REJECTED" ? "Reject donation" : "Record inspection", danger: outcome === "REJECTED", execute: async () => { await request("operations/allocations/" + item.id, "POST", { action: "INSPECT", ...payload }); setSuccess("Inspection decision recorded."); } });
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
          onClick={() => setConfirmation({ title: "Confirm full distribution?", description: `Confirm that all ${item.quantity} ${food.unit.toLowerCase()} of “${food.title}” reached the community. The current backend records distribution for the full claim only.`, label: "Confirm distribution", execute: async () => { await request("operations/allocations/" + item.id, "POST", { action: "DISTRIBUTE", quantity: Number(item.quantity) }); setSuccess("Distribution confirmed."); } })}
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
      <ConfirmationDialog open={!!confirmation} title={confirmation?.title || "Confirm action"} description={confirmation?.description || ""} confirmLabel={confirmation?.label || "Confirm"} danger={confirmation?.danger} busy={busy} error={error} onClose={() => setConfirmation(undefined)} onConfirm={() => { if (confirmation) void run(confirmation.execute).then(ok => { if (ok) setConfirmation(undefined); }); }}/>
    </article>
  );
}
