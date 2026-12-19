import type { z } from "zod";
import { type claimInputSchema, validateDonationDates } from "../lib/food-validation.js";
import { prisma } from "../lib/prisma.js";

type Actor = { userId: string; organizationId: string };

export function allocateClaim(actor: Actor, input: z.infer<typeof claimInputSchema>, idempotencyKey: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`${actor.userId}:${idempotencyKey}`}, 0))`;
    const previous = await tx.claim.findUnique({ where: { userId_idempotencyKey: { userId: actor.userId, idempotencyKey } } });
    if (previous) {
      if (previous.donationId !== input.donationId || previous.requirementId !== input.requirementId || !previous.quantity.equals(input.quantity)) return { error: "IDEMPOTENCY_CONFLICT" as const };
      return { claim: previous, replay: true };
    }

    const donationLock = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "FoodDonation" WHERE "id" = ${input.donationId}::uuid FOR UPDATE`;
    if (!donationLock.length) return { error: "NOT_FOUND" as const };
    const requirementLock = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "NGORequirement" WHERE "id" = ${input.requirementId}::uuid FOR UPDATE`;
    if (!requirementLock.length) return { error: "NOT_FOUND" as const };

    const currentUser = await tx.user.findFirst({ where: {
      id: actor.userId, role: "NGO", status: "ACTIVE",
      organization: { is: { id: actor.organizationId, type: "NGO", status: "VERIFIED" } },
    }, select: { id: true } });
    if (!currentUser) return { error: "UNVERIFIED" as const };

    const [donation, requirement] = await Promise.all([
      tx.foodDonation.findUnique({ where: { id: input.donationId }, include: { donor: { select: { role: true, status: true, organization: { select: { type: true, status: true } } } } } }),
      tx.nGORequirement.findFirst({ where: { id: input.requirementId, organizationId: actor.organizationId } }),
    ]);
    if (!donation || !requirement) return { error: "NOT_FOUND" as const };
    if (donation.donor.role !== "DONOR" || donation.donor.status !== "ACTIVE" || donation.donor.organization?.type !== "DONOR" || donation.donor.organization.status !== "VERIFIED") return { error: "DONOR_UNVERIFIED" as const };
    if (donation.safetyHold || donation.rejected || donation.status !== "AVAILABLE" || donation.remaining.lessThanOrEqualTo(0)) return { error: "UNAVAILABLE" as const };
    if (validateDonationDates({ preparedAt: donation.preparedAt, expiresAt: donation.expiresAt })) return { error: "EXPIRED" as const };
    if (!donation.safetyDeclarationAccepted || !donation.allergenDeclarationAccepted) return { error: "DECLARATIONS" as const };
    if (!["OPEN", "PARTIALLY_FULFILLED"].includes(requirement.status) || requirement.remaining.lessThanOrEqualTo(0)) return { error: "CAPACITY" as const };
    if (requirement.neededBy && requirement.neededBy <= new Date()) return { error: "DEADLINE" as const };
    if (donation.category !== requirement.category || donation.unit !== requirement.unit) return { error: "MISMATCH" as const };
    if (donation.remaining.lessThan(input.quantity) || requirement.remaining.lessThan(input.quantity)) return { error: "CAPACITY" as const };

    // Both rows are locked, so competing keys cannot create a second allocation.
    const existing = await tx.claim.findFirst({
      where: { donationId: donation.id, requirementId: requirement.id, status: "ACCEPTED" },
      select: { id: true },
    });
    if (existing) return { error: "DUPLICATE" as const };

    const donationRemaining = donation.remaining.minus(input.quantity);
    const requirementRemaining = requirement.remaining.minus(input.quantity);
    await tx.foodDonation.update({ where: { id: donation.id }, data: {
      remaining: donationRemaining,
      status: donationRemaining.isZero() ? "RESERVED" : "AVAILABLE",
    } });
    await tx.nGORequirement.update({ where: { id: requirement.id }, data: {
      remaining: requirementRemaining,
      status: requirementRemaining.isZero() ? "FULFILLED" : "PARTIALLY_FULFILLED",
    } });
    const claim = await tx.claim.create({ data: {
      donationId: donation.id,
      requirementId: requirement.id,
      userId: actor.userId,
      quantity: input.quantity,
      status: "ACCEPTED",
      idempotencyKey,
    } });
    await tx.notification.create({ data: { userId: donation.donorId, type: "CLAIM", title: "Food claimed", body: donation.title } });
    return { claim, replay: false };
  }, { maxWait: 10_000, timeout: 20_000 });
}

export function cancelClaim(actor: Actor, claimId: string) {
  return prisma.$transaction(async (tx) => {
    const claimLock = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Claim" WHERE "id" = ${claimId}::uuid FOR UPDATE`;
    if (!claimLock.length) return { error: "NOT_FOUND" as const };
    const claim = await tx.claim.findUnique({ where: { id: claimId } });
    if (!claim) return { error: "NOT_FOUND" as const };
    if (claim.userId !== actor.userId) return { error: "FORBIDDEN" as const };
    if (claim.status !== "ACCEPTED" || !claim.requirementId) return { error: "INELIGIBLE" as const };

    const donationLock = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "FoodDonation" WHERE "id" = ${claim.donationId}::uuid FOR UPDATE`;
    const requirementLock = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "NGORequirement" WHERE "id" = ${claim.requirementId}::uuid FOR UPDATE`;
    if (!donationLock.length || !requirementLock.length) return { error: "INELIGIBLE" as const };
    const [donation, requirement] = await Promise.all([
      tx.foodDonation.findUnique({ where: { id: claim.donationId }, include: { donor: { select: { role: true, status: true, organization: { select: { type: true, status: true } } } } } }),
      tx.nGORequirement.findFirst({ where: { id: claim.requirementId, organizationId: actor.organizationId } }),
    ]);
    if (!donation || donation.safetyHold || !requirement || !["AVAILABLE", "RESERVED"].includes(donation.status)) return { error: "INELIGIBLE" as const };
    if (validateDonationDates({ preparedAt: donation.preparedAt, expiresAt: donation.expiresAt }) || (requirement.neededBy && requirement.neededBy <= new Date())) return { error: "EXPIRED" as const };
    if (donation.donor.role !== "DONOR" || donation.donor.status !== "ACTIVE" || donation.donor.organization?.type !== "DONOR" || donation.donor.organization.status !== "VERIFIED") return { error: "INELIGIBLE" as const };
    if (!["OPEN", "PARTIALLY_FULFILLED", "FULFILLED"].includes(requirement.status)) return { error: "INELIGIBLE" as const };
    const [activeDeliveries, distributions] = await Promise.all([
      tx.delivery.count({ where: { claimId: claim.id, status: { in: ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"] } } }),
      tx.distribution.count({ where: { claimId: claim.id, status: { not: "CANCELLED" } } }),
    ]);
    if (activeDeliveries || distributions) return { error: "INELIGIBLE" as const };

    const donationRemaining = donation.remaining.plus(claim.quantity);
    const requirementRemaining = requirement.remaining.plus(claim.quantity);
    if (donationRemaining.greaterThan(donation.quantity) || requirementRemaining.greaterThan(requirement.quantity)) return { error: "INELIGIBLE" as const };
    await tx.foodDonation.update({ where: { id: donation.id }, data: { remaining: donationRemaining, status: "AVAILABLE" } });
    await tx.nGORequirement.update({ where: { id: requirement.id }, data: {
      remaining: requirementRemaining,
      status: requirementRemaining.equals(requirement.quantity) ? "OPEN" : "PARTIALLY_FULFILLED",
    } });
    await tx.delivery.updateMany({ where: { claimId, status: "PENDING" }, data: { status: "CANCELLED" } });
    await tx.notification.create({ data: { userId: donation.donorId, type: "CLAIM", title: "Claim cancelled", body: donation.title } });
    const cancelled = await tx.claim.update({ where: { id: claim.id }, data: { status: "CANCELLED" } });
    return { claim: cancelled };
  }, { maxWait: 10_000, timeout: 20_000 });
}
