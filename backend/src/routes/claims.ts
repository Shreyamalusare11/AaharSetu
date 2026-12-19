import { Router } from "express";
import { z } from "zod";
import { claimInputSchema } from "../lib/food-validation.js";
import { getVerifiedOrganization } from "../lib/verified-organization.js";
import { requireAuth, requireRoles, type AuthContext } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";

import { allocateClaim, cancelClaim } from "../services/claims.js";

export const claimsRouter = Router();
claimsRouter.use(requireAuth, requireRoles("NGO"));

claimsRouter.get("/", async (_request, response) => {
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "NGO", "NGO");
  if (!actor) { response.status(403).json({ error: "A verified NGO organization is required." }); return; }
  const claims = await prisma.claim.findMany({
    where: { userId: actor.userId },
    include: { donation: { select: { id: true, title: true, category: true, dietClassification: true, unit: true, expiresAt: true } }, requirement: { select: { id: true, title: true, status: true } } },
    orderBy: { createdAt: "desc" }, take: 100,
  });
  response.json({ claims });
});

claimsRouter.post("/", async (request, response) => {
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "NGO", "NGO");
  if (!actor) { response.status(403).json({ error: "A verified NGO organization is required." }); return; }
  const idempotencyKey = request.header("Idempotency-Key") ?? "";
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) { response.status(400).json({ error: "Idempotency-Key must be 16 to 128 safe characters." }); return; }
  const parsed = claimInputSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: "Invalid claim request.", fields: parsed.error.issues.map(({ path, message }) => ({ path, message })) }); return; }
  const input = parsed.data;
  const result = await allocateClaim(actor, input, idempotencyKey);
  if (result.error !== undefined) {
    const status = result.error === "NOT_FOUND" ? 404 : result.error === "UNVERIFIED" || result.error === "DONOR_UNVERIFIED" ? 403 : 409;
    const messages: Record<typeof result.error, string> = {
      DUPLICATE: "This requirement already has an active claim for this donation.",
      NOT_FOUND: "Donation or requirement not found.",
      UNVERIFIED: "A verified NGO organization is required.",
      DONOR_UNVERIFIED: "The donor organization is not currently verified.",
      IDEMPOTENCY_CONFLICT: "This idempotency key was already used for a different claim.",
      UNAVAILABLE: "This donation is no longer available.",
      EXPIRED: "This listing has expired or has invalid preparation dates.",
      DECLARATIONS: "Required donor food handling and allergen declarations are missing.",
      CAPACITY: "Requested quantity exceeds available donation or requirement capacity.",
      DEADLINE: "The requirement deadline has passed.",
      MISMATCH: "Donation category and unit must match the NGO requirement.",
    };
    response.status(status).json({ error: messages[result.error] });
    return;
  }
  response.status(result.replay ? 200 : 201).json({ claim: result.claim, replayed: result.replay });
});

claimsRouter.delete("/:claimId", async (request, response) => {
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "NGO", "NGO");
  if (!actor) { response.status(403).json({ error: "A verified NGO organization is required." }); return; }
  const claimIdResult = z.uuid().safeParse(request.params.claimId);
  if (!claimIdResult.success) { response.status(400).json({ error: "Invalid claim ID." }); return; }
  const claimId = claimIdResult.data;
  const result = await cancelClaim(actor, claimId);
  if ("error" in result) {
    const status = result.error === "NOT_FOUND" ? 404 : result.error === "FORBIDDEN" ? 403 : 409;
    const message = result.error === "NOT_FOUND" ? "Claim not found." : result.error === "FORBIDDEN" ? "Only the NGO member who placed this claim may cancel it." : result.error === "EXPIRED" ? "Expired donations or requirements cannot restore allocated quantity." : "This claim is no longer eligible for cancellation and quantity restoration.";
    response.status(status).json({ error: message });
    return;
  }
  response.json({ claim: result.claim, restored: true });
});
