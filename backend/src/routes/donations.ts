import { Router } from "express";
import { z } from "zod";
import { getVerifiedOrganization } from "../lib/verified-organization.js";
import { requireAuth, requireRoles, type AuthContext } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { donationInputSchema, donationPatchSchema, validateDonationDates } from "../lib/food-validation.js";

export const donationsRouter = Router();
donationsRouter.use(requireAuth, requireRoles("DONOR", "NGO"));

const listingInclude = { donor: { select: { displayName: true } } } as const;
function presentDonation<T extends { expiresAt: Date }>(donation: T) {
  const { expiresAt, ...fields } = donation;
  return { ...fields, consumptionDeadline: expiresAt };
}

donationsRouter.get("/", async (_request, response) => {
  const auth = response.locals.auth as AuthContext;
  if (auth.role === "DONOR") {
    const actor = await getVerifiedOrganization(auth.userId, "DONOR", "DONOR");
    if (!actor) { response.status(403).json({ error: "A verified donor organization is required." }); return; }
    const donations = await prisma.foodDonation.findMany({ where: { donorId: actor.userId }, include: listingInclude, orderBy: { createdAt: "desc" }, take: 100 });
    const [offered, allocated, distributed] = await prisma.$transaction([
      prisma.foodDonation.aggregate({ where: { donorId: actor.userId, unit: "SERVINGS", status: { notIn: ["CANCELLED","DRAFT"] }, rejected: false }, _sum: { quantity: true } }),
      prisma.claim.aggregate({ where: { donation: { donorId: actor.userId, unit: "SERVINGS", rejected: false }, status: "ACCEPTED" }, _sum: { quantity: true } }),
      prisma.distribution.aggregate({ where: { donation: { donorId: actor.userId }, unit: "SERVINGS", status: "COMPLETED" }, _sum: { quantity: true } }),
    ], { isolationLevel: "RepeatableRead" });
    response.json({ donations: donations.map(presentDonation), impact: {
      offered: offered._sum.quantity ?? 0, allocated: allocated._sum.quantity ?? 0, distributed: distributed._sum.quantity ?? 0,
    } });
    return;
  }
  const actor = await getVerifiedOrganization(auth.userId, "NGO", "NGO");
  if (!actor) { response.status(403).json({ error: "A verified NGO organization is required." }); return; }
  const donations = await prisma.foodDonation.findMany({
    where: { safetyHold: false, rejected: false, status: "AVAILABLE", remaining: { gt: 0 }, expiresAt: { gt: new Date() } },
    include: listingInclude, orderBy: { expiresAt: "asc" }, take: 100,
  });
  response.json({ donations: donations.map(presentDonation) });
});

donationsRouter.get("/:donationId", async (request, response) => {
  const idResult = z.uuid().safeParse(request.params.donationId);
  if (!idResult.success) { response.status(400).json({ error: "Invalid donation ID." }); return; }
  const donationId = idResult.data;
  const auth = response.locals.auth as AuthContext;
  const donation = await prisma.foodDonation.findUnique({ where: { id: donationId }, include: listingInclude });
  if (!donation) { response.status(404).json({ error: "Donation not found." }); return; }
  if (auth.role === "DONOR") {
    const actor = await getVerifiedOrganization(auth.userId, "DONOR", "DONOR");
    if (!actor) { response.status(403).json({ error: "A verified donor organization is required." }); return; }
    if (donation.donorId !== actor.userId) { response.status(403).json({ error: "You cannot access this donation." }); return; }
  } else {
    const actor = await getVerifiedOrganization(auth.userId, "NGO", "NGO");
    if (!actor) { response.status(403).json({ error: "A verified NGO organization is required." }); return; }
    if (donation.safetyHold || donation.rejected || donation.status !== "AVAILABLE" || donation.remaining.lessThanOrEqualTo(0) || donation.expiresAt <= new Date()) { response.status(404).json({ error: "Donation not found." }); return; }
  }
  response.json({ donation: presentDonation(donation) });
});

donationsRouter.post("/", requireRoles("DONOR"), async (request, response) => {
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "DONOR", "DONOR");
  if (!actor) { response.status(403).json({ error: "A verified donor organization is required." }); return; }
  const parsed = donationInputSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: "Invalid food listing.", fields: parsed.error.issues.map(({ path, message }) => ({ path, message })) }); return; }
  const input = parsed.data;
  const donation = await prisma.$transaction(async (tx) => {
    const created = await tx.foodDonation.create({ data: {
      donorId: actor.userId,
      organizationId: actor.organizationId,
      title: input.title,
      description: input.description ?? null,
      category: input.category,
      dietClassification: input.dietClassification,
      quantity: input.quantity,
      remaining: input.quantity,
      unit: input.unit,
      photoUrls: input.photoUrls,
      preparedAt: input.preparedAt,
      expiresAt: input.consumptionDeadline,
      storageDetails: input.storageDetails,
      allergens: input.allergens,
      safetyDeclarationAccepted: input.safetyDeclarationAccepted,
      allergenDeclarationAccepted: input.allergenDeclarationAccepted,
      pickupAddress: input.pickupAddress,
      status: "AVAILABLE",
    }, include: listingInclude });
    await tx.$executeRaw`UPDATE "FoodDonation" SET "pickupLocation" = ST_SetSRID(ST_MakePoint(${input.pickupLocation.longitude}, ${input.pickupLocation.latitude}), 4326)::geography WHERE "id" = ${created.id}::uuid`;
    return created;
  });
  response.status(201).json({ donation: presentDonation(donation) });
});

donationsRouter.patch("/:donationId", requireRoles("DONOR"), async (request, response) => {
  const idResult = z.uuid().safeParse(request.params.donationId);
  if (!idResult.success) { response.status(400).json({ error: "Invalid donation ID." }); return; }
  const donationId = idResult.data;
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "DONOR", "DONOR");
  if (!actor) { response.status(403).json({ error: "A verified donor organization is required." }); return; }
  const parsed = donationPatchSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: "Invalid food listing update.", fields: parsed.error.issues.map(({ path, message }) => ({ path, message })) }); return; }
  const patch = parsed.data;
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "FoodDonation" WHERE "id" = ${donationId}::uuid FOR UPDATE`;
    if (!locked.length) return { error: "NOT_FOUND" as const };
    const current = await tx.foodDonation.findFirst({ where: { id: donationId, donorId: actor.userId } });
    if (!current) return { error: "NOT_FOUND" as const };
    if (!["DRAFT", "AVAILABLE"].includes(current.status)) return { error: "CLOSED" as const };
    if (await tx.claim.count({ where: { donationId: current.id, status: "ACCEPTED" } })) return { error: "ALLOCATED" as const };
    const preparedAt = patch.preparedAt ?? current.preparedAt;
    const expiresAt = patch.consumptionDeadline ?? current.expiresAt;
    const dateError = validateDonationDates({ preparedAt, expiresAt });
    if (dateError) return { error: "DEADLINE" as const, message: dateError };
    const quantity = patch.quantity ?? Number(current.quantity);
    const updated = await tx.foodDonation.update({ where: { id: current.id }, data: {
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.dietClassification !== undefined ? { dietClassification: patch.dietClassification } : {}),
      quantity,
      remaining: quantity,
      ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
      ...(patch.photoUrls !== undefined ? { photoUrls: patch.photoUrls } : {}),
      preparedAt,
      expiresAt,
      ...(patch.storageDetails !== undefined ? { storageDetails: patch.storageDetails } : {}),
      ...(patch.allergens !== undefined ? { allergens: patch.allergens } : {}),
      ...(patch.safetyDeclarationAccepted !== undefined ? { safetyDeclarationAccepted: patch.safetyDeclarationAccepted } : {}),
      ...(patch.allergenDeclarationAccepted !== undefined ? { allergenDeclarationAccepted: patch.allergenDeclarationAccepted } : {}),
      ...(patch.pickupAddress !== undefined ? { pickupAddress: patch.pickupAddress } : {}),
    }, include: listingInclude });
    if (patch.pickupLocation) await tx.$executeRaw`UPDATE "FoodDonation" SET "pickupLocation" = ST_SetSRID(ST_MakePoint(${patch.pickupLocation.longitude}, ${patch.pickupLocation.latitude}), 4326)::geography WHERE "id" = ${current.id}::uuid`;
    return { donation: updated };
  });
  if ("error" in result) {
    const status = result.error === "NOT_FOUND" ? 404 : result.error === "DEADLINE" ? 400 : 409;
    const message = result.error === "NOT_FOUND" ? "Donation not found." : result.error === "DEADLINE" ? result.message : result.error === "ALLOCATED" ? "A listing with accepted claims cannot be edited." : "This donation can no longer be edited.";
    response.status(status).json({ error: message });
    return;
  }
  response.json({ donation: presentDonation(result.donation) });
});

donationsRouter.delete("/:donationId", requireRoles("DONOR"), async (request, response) => {
  const idResult = z.uuid().safeParse(request.params.donationId);
  if (!idResult.success) { response.status(400).json({ error: "Invalid donation ID." }); return; }
  const donationId = idResult.data;
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "DONOR", "DONOR");
  if (!actor) { response.status(403).json({ error: "A verified donor organization is required." }); return; }
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "FoodDonation" WHERE "id" = ${donationId}::uuid FOR UPDATE`;
    if (!locked.length) return "NOT_FOUND" as const;
    const donation = await tx.foodDonation.findFirst({ where: { id: donationId, donorId: actor.userId } });
    if (!donation) return "NOT_FOUND" as const;
    if (!["DRAFT", "AVAILABLE"].includes(donation.status)) return "CLOSED" as const;
    const [claims, deliveries, distributions, inspections, incidents] = await Promise.all([
      tx.claim.count({ where: { donationId: donation.id } }),
      tx.delivery.count({ where: { donationId: donation.id } }),
      tx.distribution.count({ where: { donationId: donation.id } }),
      tx.inspection.count({ where: { donationId: donation.id } }),
      tx.incident.count({ where: { donationId: donation.id } }),
    ]);
    if (claims + deliveries + distributions + inspections + incidents > 0) return "IN_USE" as const;
    await tx.foodDonation.delete({ where: { id: donation.id } });
    return "DELETED" as const;
  });
  if (result !== "DELETED") { response.status(result === "NOT_FOUND" ? 404 : 409).json({ error: result === "NOT_FOUND" ? "Donation not found." : result === "IN_USE" ? "A donation with linked operational records cannot be deleted." : "This donation can no longer be deleted." }); return; }
  response.status(204).end();
});
