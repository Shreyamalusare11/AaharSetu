import { Router } from "express";
import { z } from "zod";
import { getVerifiedOrganization } from "../lib/verified-organization.js";
import { requireAuth, requireRoles, type AuthContext } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { requirementInputSchema, requirementPatchSchema } from "../lib/food-validation.js";

export const requirementsRouter = Router();
requirementsRouter.use(requireAuth, requireRoles("NGO"));

requirementsRouter.get("/", async (_request, response) => {
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "NGO", "NGO");
  if (!actor) { response.status(403).json({ error: "A verified NGO organization is required." }); return; }
  const requirements = await prisma.nGORequirement.findMany({ where: { organizationId: actor.organizationId }, orderBy: { createdAt: "desc" }, take: 100 });
  const points = await prisma.$queryRaw<{ id: string; latitude: number; longitude: number }[]>`
    SELECT id, ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude
    FROM "NGORequirement" WHERE "organizationId" = ${actor.organizationId}::uuid AND location IS NOT NULL ORDER BY "createdAt" DESC LIMIT 100`;
  const locations=new Map(points.map(point=>[point.id,point]));
  response.json({ requirements: requirements.map(r => ({ ...r, location: locations.get(r.id) })) });
});

requirementsRouter.post("/", async (request, response) => {
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "NGO", "NGO");
  if (!actor) { response.status(403).json({ error: "A verified NGO organization is required." }); return; }
  const parsed = requirementInputSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: "Invalid requirement details.", fields: parsed.error.issues.map(({ path, message }) => ({ path, message })) }); return; }
  const input = parsed.data;
  const requirement = await prisma.$transaction(async (tx) => {
    const created = await tx.nGORequirement.create({ data: {
      organizationId: actor.organizationId,
      title: input.title,
      category: input.category,
      quantity: input.quantity,
      remaining: input.quantity,
      unit: input.unit,
      neededBy: input.neededBy ?? null,
    } });
    await tx.$executeRaw`UPDATE "NGORequirement" SET "location" = ST_SetSRID(ST_MakePoint(${input.location.longitude}, ${input.location.latitude}), 4326)::geography WHERE "id" = ${created.id}::uuid`;
    return created;
  });
  response.status(201).json({ requirement });
});

requirementsRouter.patch("/:requirementId", async (request, response) => {
  const requirementIdResult = z.uuid().safeParse(request.params.requirementId);
  if (!requirementIdResult.success) { response.status(400).json({ error: "Invalid requirement ID." }); return; }
  const requirementId = requirementIdResult.data;
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "NGO", "NGO");
  if (!actor) { response.status(403).json({ error: "A verified NGO organization is required." }); return; }
  const parsed = requirementPatchSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: "Invalid requirement details.", fields: parsed.error.issues.map(({ path, message }) => ({ path, message })) }); return; }
  const patch = parsed.data;
  const updated = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "NGORequirement" WHERE "id" = ${requirementId}::uuid FOR UPDATE`;
    if (!locked.length) return { error: "NOT_FOUND" as const };
    const current = await tx.nGORequirement.findFirst({ where: { id: requirementId, organizationId: actor.organizationId } });
    if (!current) return { error: "NOT_FOUND" as const };
    if (!["OPEN", "PARTIALLY_FULFILLED"].includes(current.status)) return { error: "CLOSED" as const };
    const activeClaims = await tx.claim.count({ where: { requirementId: current.id, status: "ACCEPTED" } });
    if (activeClaims > 0 && ((patch.category && patch.category !== current.category) || (patch.unit && patch.unit !== current.unit))) return { error: "ALLOCATED" as const };
    const allocated = current.quantity.minus(current.remaining);
    const quantity = patch.quantity ?? Number(current.quantity);
    if (allocated.gt(quantity)) return { error: "CAPACITY" as const };
    const remaining = allocated.negated().plus(quantity);
    const updatedRequirement = await tx.nGORequirement.update({
      where: { id: current.id },
      data: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.category !== undefined ? { category: patch.category } : {}),
        ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
        ...(patch.neededBy !== undefined ? { neededBy: patch.neededBy } : {}),
        quantity,
        remaining,
        status: remaining.isZero() ? "FULFILLED" : allocated.gt(0) ? "PARTIALLY_FULFILLED" : "OPEN",
      },
    });
    if (patch.location) await tx.$executeRaw`UPDATE "NGORequirement" SET "location" = ST_SetSRID(ST_MakePoint(${patch.location.longitude}, ${patch.location.latitude}), 4326)::geography WHERE "id" = ${current.id}::uuid`;
    return { requirement: updatedRequirement };
  });
  if ("error" in updated) {
    const status = updated.error === "NOT_FOUND" ? 404 : 409;
    response.status(status).json({ error: updated.error === "NOT_FOUND" ? "Requirement not found." : updated.error === "CAPACITY" ? "New capacity cannot be lower than existing allocations." : updated.error === "ALLOCATED" ? "Category or unit cannot change while claims are allocated." : "Requirement is closed." });
    return;
  }
  response.json({ requirement: updated.requirement });
});

requirementsRouter.delete("/:requirementId", async (request, response) => {
  const requirementIdResult = z.uuid().safeParse(request.params.requirementId);
  if (!requirementIdResult.success) { response.status(400).json({ error: "Invalid requirement ID." }); return; }
  const requirementId = requirementIdResult.data;
  const auth = response.locals.auth as AuthContext;
  const actor = await getVerifiedOrganization(auth.userId, "NGO", "NGO");
  if (!actor) { response.status(403).json({ error: "A verified NGO organization is required." }); return; }
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "NGORequirement" WHERE "id" = ${requirementId}::uuid FOR UPDATE`;
    if (!locked.length) return "NOT_FOUND" as const;
    const requirement = await tx.nGORequirement.findFirst({ where: { id: requirementId, organizationId: actor.organizationId } });
    if (!requirement) return "NOT_FOUND" as const;
    if (await tx.claim.count({ where: { requirementId: requirement.id } })) return "IN_USE" as const;
    await tx.nGORequirement.delete({ where: { id: requirement.id } });
    return "DELETED" as const;
  });
  if (result !== "DELETED") { response.status(result === "NOT_FOUND" ? 404 : 409).json({ error: result === "NOT_FOUND" ? "Requirement not found." : "A requirement referenced by claims cannot be deleted." }); return; }
  response.status(204).end();
});
