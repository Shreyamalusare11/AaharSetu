import { Router } from "express";
import { z } from "zod";
import { foodCategories } from "../lib/food-validation.js";
import { getVerifiedOrganization } from "../lib/verified-organization.js";
import { requireAuth, requireRoles, type AuthContext } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";

export const matchingRouter = Router();
matchingRouter.use(requireAuth, requireRoles("NGO"));

const querySchema = z.object({
  radiusKm: z.coerce.number().finite().gt(0).max(100).default(25),
  category: z.enum(foodCategories).optional(),
}).strict();

type DonationMatch = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  dietClassification: string;
  quantity: string;
  remaining: string;
  unit: string;
  photoUrls: string[];
  preparedAt: Date;
  consumptionDeadline: Date;
  storageDetails: string;
  allergens: string[];
  safetyDeclarationAccepted: boolean;
  allergenDeclarationAccepted: boolean;
  pickupAddress: string;
  distanceKm: number;
  requirementCapacity: string;
  maxClaimable: string;
};

matchingRouter.get("/requirements/:requirementId/donations", async (request, response) => {
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "NGO", "NGO");
  if (!actor) { response.status(403).json({ error: "A verified NGO organization is required." }); return; }
  const requirementIdResult = z.uuid().safeParse(request.params.requirementId);
  if (!requirementIdResult.success) { response.status(400).json({ error: "Invalid requirement ID." }); return; }
  const requirementId = requirementIdResult.data;
  const query = querySchema.safeParse(request.query);
  if (!query.success) { response.status(400).json({ error: "Invalid matching filters." }); return; }
  const requirement = await prisma.nGORequirement.findFirst({
    where: { id: requirementId, organizationId: actor.organizationId },
    select: { id: true, status: true, remaining: true, neededBy: true },
  });
  if (!requirement) { response.status(404).json({ error: "Requirement not found." }); return; }
  if (!["OPEN", "PARTIALLY_FULFILLED"].includes(requirement.status) || requirement.remaining.lessThanOrEqualTo(0) || (requirement.neededBy && requirement.neededBy <= new Date())) {
    response.json({ matches: [] });
    return;
  }

  const category = query.data.category ?? null;
  const matches = await prisma.$queryRaw<DonationMatch[]>`
    SELECT d."id", d."title", d."description", d."category"::text AS "category",
      d."dietClassification"::text AS "dietClassification", d."quantity"::text AS "quantity",
      d."remaining"::text AS "remaining", d."unit"::text AS "unit", d."photoUrls",
      d."preparedAt", d."expiresAt" AS "consumptionDeadline", d."storageDetails", d."allergens",
      d."safetyDeclarationAccepted", d."allergenDeclarationAccepted", d."pickupAddress",
      ST_Distance(d."pickupLocation", r."location") / 1000.0 AS "distanceKm",
      r."remaining"::text AS "requirementCapacity",
      LEAST(d."remaining", r."remaining")::text AS "maxClaimable"
    FROM "FoodDonation" d
    JOIN "User" donor ON donor."id" = d."donorId"
    JOIN "Organization" donor_org ON donor_org."id" = donor."organizationId"
    JOIN "NGORequirement" r ON r."id" = ${requirement.id}::uuid
    WHERE r."organizationId" = ${actor.organizationId}::uuid
      AND r."status" IN ('OPEN', 'PARTIALLY_FULFILLED')
      AND (r."neededBy" IS NULL OR r."neededBy" > CURRENT_TIMESTAMP)
      AND r."remaining" > 0
      AND d."status" = 'AVAILABLE'
      AND NOT d."safetyHold" AND NOT d."rejected"
      AND d."remaining" > 0
      AND d."expiresAt" > CURRENT_TIMESTAMP
      AND d."preparedAt" <= CURRENT_TIMESTAMP
      AND d."unit" = r."unit"
      AND NOT EXISTS (
        SELECT 1 FROM "Claim" c WHERE c."donationId" = d."id"
          AND c."requirementId" = r."id" AND c."status" = 'ACCEPTED'
      )
      AND d."category" = r."category"
      AND (${category}::"FoodCategory" IS NULL OR d."category" = ${category}::"FoodCategory")
      AND d."safetyDeclarationAccepted" = TRUE
      AND d."allergenDeclarationAccepted" = TRUE
      AND donor."role" = 'DONOR' AND donor."status" = 'ACTIVE'
      AND donor_org."type" = 'DONOR' AND donor_org."status" = 'VERIFIED'
      AND d."pickupLocation" IS NOT NULL AND r."location" IS NOT NULL
      AND ST_DWithin(d."pickupLocation", r."location", ${query.data.radiusKm * 1000})
    ORDER BY ST_Distance(d."pickupLocation", r."location") ASC, d."createdAt" ASC
    LIMIT 100`;

  response.json({ matches, radiusKm: query.data.radiusKm, category: query.data.category ?? null });
});
