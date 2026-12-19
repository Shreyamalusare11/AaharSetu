import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { validateDonationDates } from "../lib/food-validation.js";
import type { AuthContext } from "../middleware/auth.js";

const notes = z.string().trim().min(5).max(500);
export const actionSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("REQUEST_DELIVERY") }),
  z.strictObject({ action: z.literal("SELF_PICKUP") }),
  z.strictObject({ action: z.literal("ASSIGN"), partnerId: z.uuid() }),
  z.strictObject({ action: z.literal("INSPECT"), physical: z.literal(true), notes,
    outcome: z.enum(["APPROVED", "NEEDS_REVIEW", "REJECTED"]) }),
  z.strictObject({ action: z.literal("REPORT"), severity: z.enum(["LOW","MEDIUM","HIGH","CRITICAL"]), summary: notes.max(240) }),
  z.strictObject({ action: z.literal("ISSUE") }),
  z.strictObject({ action: z.literal("CONFIRM"), otp: z.string().regex(/^\d{8}$/) }),
  z.strictObject({ action: z.literal("TRANSIT") }),
  z.strictObject({ action: z.literal("DISTRIBUTE"), quantity: z.number().positive().max(999999999) }),
  z.strictObject({ action: z.literal("RATE"), subjectUserId: z.uuid(), rating: z.int().min(1).max(5), comment: notes.optional() }),
]);

export class WorkflowError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
function authorize(valid: boolean): asserts valid {
  if (!valid) throw new WorkflowError(403, "Not authorized for this operation.");
}
function check(valid: unknown): asserts valid {
  if (!valid) throw new WorkflowError(409, "Operation conflicts with the current allocation or safety state.");
}
export async function notify(tx: Prisma.TransactionClient, ids: string[], title: string, body: string) {
  await tx.notification.createMany({ data: [...new Set(ids)].map(userId => ({ userId, title, body, type: "SYSTEM" })) });
}

const clearProof = { proofHash: null, proofExpiry: null, attempts: 0 };
function digest(id: string, stage: string, otp: string) {
  return createHmac("sha256", env.JWT_SECRET).update(["handover", id, stage, otp].join(":")).digest("hex");
}

export function operate(actor: AuthContext, id: string, input: z.infer<typeof actionSchema>) {
  return prisma.$transaction(async tx => {
    // Same lock order as cancellation. All allocations of a batch share its safety decision.
    await tx.$queryRaw`SELECT id FROM "Claim" WHERE id = ${id}::uuid FOR UPDATE`;
    const claim = await tx.claim.findUnique({ where: { id } });
    if (!claim) throw new WorkflowError(404, "Claim not found.");
    const donationId = claim.donationId;
    await tx.$queryRaw`SELECT id FROM "FoodDonation" WHERE id = ${donationId}::uuid FOR UPDATE`;
    const food = await tx.foodDonation.findUniqueOrThrow({ where: { id: donationId } });
    const delivery = await tx.delivery.findUnique({ where: { claimId: id } });
    const partner = input.action === "ASSIGN" ? input.partnerId : delivery?.partnerId;
    const participants = [food.donorId, claim.userId, ...(partner ? [partner] : [])];
    const admin = actor.role === "ADMIN";
    const ngo = actor.role === "NGO" && actor.userId === claim.userId;
    authorize(admin || participants.includes(actor.userId));
    check(claim.status === "ACCEPTED");
    const announce = (title: string) => notify(tx, participants, title, "Claim " + id);

    // Lock credential records against a concurrent admin suspension until commit.
    const participantIds = participants.map(uid => Prisma.sql`${uid}::uuid`);
    await tx.$queryRaw`SELECT o.id FROM "Organization" o JOIN "User" u ON u."organizationId" = o.id
      WHERE u.id IN (${Prisma.join(participantIds)}) ORDER BY o.id FOR SHARE OF o, u`;

    if (input.action === "REPORT") {
      const incident = await tx.incident.create({ data: { donationId, deliveryId: delivery?.id,
        reporterId: actor.userId, severity: input.severity, summary: input.summary } });
      await hold(false);
      return { incident };
    }
    async function hold(rejected: boolean) {
      await tx.foodDonation.update({ where: { id: donationId }, data: { safetyHold: true, ...(rejected && { rejected: true }) } });
      await tx.delivery.updateMany({ where: { donationId }, data: { inspected: false, ...clearProof } });
      const claims = await tx.claim.findMany({ where: { donationId, status: "ACCEPTED" },
        select: { userId: true, deliveries: { select: { partnerId: true } } } });
      const recipients = claims.flatMap(c => [c.userId, ...c.deliveries.flatMap(d => d.partnerId ? [d.partnerId] : [])]);
      await notify(tx, [food.donorId, ...recipients], rejected ? "Food rejected" : "Food on safety hold", "Donation " + donationId);
    }

    if (input.action === "ASSIGN") authorize(admin);
    if (input.action === "REQUEST_DELIVERY" || input.action === "SELF_PICKUP") authorize(ngo);
    const users = await tx.user.findMany({ where: { id: { in: participants }, status: "ACTIVE" },
      select: { id: true, role: true, organization: { select: { status: true, type: true } } } });
    authorize(participants.every((uid, i) => users.some(u => u.id === uid && u.role === ["DONOR","NGO","DELIVERY_PARTNER"][i]
      && u.organization?.status === "VERIFIED" && u.organization.type === u.role)));
    if (input.action === "RATE") {
      authorize(!admin && participants.includes(input.subjectUserId) && actor.userId !== input.subjectUserId);
      check(delivery?.status === "DELIVERED");
      const review = await tx.review.create({ data: { deliveryId: delivery.id, authorId: actor.userId,
        subjectUserId: input.subjectUserId, target: "USER", rating: input.rating, comment: input.comment } });
      await notify(tx, [input.subjectUserId], "New rating", "Claim " + id);
      return { review };
    }
    check(!food.rejected && ["AVAILABLE","RESERVED"].includes(food.status));
    if (input.action !== "INSPECT") check(!food.safetyHold);
    const eligible = () => check(!validateDonationDates(food) && food.safetyDeclarationAccepted && food.allergenDeclarationAccepted);
    if (input.action === "REQUEST_DELIVERY" || input.action === "SELF_PICKUP" || input.action === "ASSIGN") {
      eligible();
      const pending = input.action === "REQUEST_DELIVERY";
      check(!delivery || (delivery.status === "PENDING" && !pending));
      const data = { selfPickup: input.action === "SELF_PICKUP", partnerId: partner,
        status: pending ? "PENDING" as const : "ASSIGNED" as const };
      const created = delivery ? await tx.delivery.update({ where: { id: delivery.id }, data }) :
        await tx.delivery.create({ data: { donationId, claimId: id, ...data } });
      const copied = await tx.$executeRaw`
        UPDATE "Delivery" SET "pickupLocation" = d."pickupLocation", "dropoffLocation" = r.location
        FROM "FoodDonation" d, "NGORequirement" r
        WHERE "Delivery".id = ${created.id}::uuid AND d.id = ${donationId}::uuid
          AND r.id = ${claim.requirementId}::uuid AND r.location IS NOT NULL AND d."pickupLocation" IS NOT NULL`;
      check(copied === 1);
      await announce(pending ? "Delivery requested" : "Pickup assigned");
      if (pending) {
        const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
        if (admins.length) await notify(tx, admins.map(a => a.id), "Delivery requested", "Claim " + id);
      }
      return { deliveryId: created.id, status: created.status };
    }
    const collector = delivery?.selfPickup ? claim.userId : delivery?.partnerId;
    if (input.action === "INSPECT") {
      authorize(admin || (!food.safetyHold && actor.userId === collector));
      const batchReview = admin && food.safetyHold;
      check(batchReview || (delivery && !await tx.distribution.findUnique({ where: { claimId: id } })));
      if (input.outcome === "APPROVED") {
        eligible();
        if (food.safetyHold) {
          await tx.incident.updateMany({ where: { donationId, status: { in: ["OPEN","INVESTIGATING"] } },
            data: { status: "RESOLVED", resolvedAt: new Date() } });
          await tx.foodDonation.update({ where: { id: donationId }, data: { safetyHold: false } });
        }
        if (delivery) await tx.delivery.update({ where: { id: delivery.id }, data: { inspected: true, ...clearProof } });
        await announce("Physical inspection approved");
      } else await hold(input.outcome === "REJECTED");
      const inspection = await tx.inspection.create({ data: { donationId, deliveryId: delivery?.id,
        inspectorId: actor.userId, outcome: input.outcome, notes: input.notes } });
      return { inspection };
    }
    eligible();
    check(delivery && delivery.donationId === donationId && delivery.inspected);
    const where = { id: delivery.id };
    if (input.action === "DISTRIBUTE") {
      authorize(ngo);
      check(delivery.status === "DELIVERED" && claim.quantity.equals(input.quantity));
      const distribution = await tx.distribution.create({ data: { donationId, deliveryId: delivery.id, claimId: id,
        recordedById: actor.userId, quantity: claim.quantity, unit: food.unit, status: "COMPLETED", distributedAt: new Date() } });
      await announce("Distribution confirmed");
      return { distribution };
    }
    if (input.action === "TRANSIT") {
      authorize(actor.userId === delivery.partnerId);
      check(delivery.status === "PICKED_UP");
      await tx.delivery.update({ where, data: { status: "IN_TRANSIT" } });
      await announce("In transit");
      return { status: "IN_TRANSIT" };
    }
    const pickup = delivery.status === "ASSIGNED";
    check(pickup || delivery.status === "IN_TRANSIT");
    const stage = delivery.status;
    if (input.action === "ISSUE") {
      authorize(actor.userId === (pickup ? food.donorId : claim.userId));
      const otp = randomInt(100000000).toString().padStart(8, "0");
      const proofExpiry = new Date(Math.min(Date.now() + 300000, food.expiresAt.getTime()));
      await tx.delivery.update({ where, data: { proofHash: digest(delivery.id, stage, otp), proofExpiry, attempts: 0 } });
      return { otp, qrPayload: JSON.stringify({ claimId: id, stage, otp }), expiresAt: proofExpiry };
    }
    authorize(actor.userId === collector);
    check(delivery.proofHash && delivery.proofExpiry && delivery.proofExpiry > new Date() && delivery.attempts < 5);
    if (!timingSafeEqual(Buffer.from(delivery.proofHash), Buffer.from(digest(delivery.id, stage, input.otp)))) {
      // Return normally to commit the failed attempt.
      await tx.delivery.update({ where, data: { attempts: { increment: 1 } } });
      return { error: "Invalid handover code." };
    }
    const complete = !pickup || delivery.selfPickup;
    const updated = await tx.delivery.update({ where, data: { ...clearProof,
      status: complete ? "DELIVERED" : "PICKED_UP",
      ...(pickup && { pickedUpAt: new Date() }), ...(complete && { deliveredAt: new Date() }) } });
    await announce(updated.status);
    return { status: updated.status };
  });
}
