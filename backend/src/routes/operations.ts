import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRoles, type AuthContext } from "../middleware/auth.js";
import { actionSchema, notify, operate, WorkflowError } from "../services/fulfillment.js";

export const operations = Router();
operations.use(requireAuth);
const admin = requireRoles("ADMIN");

operations.get("/organizations", admin, async (_req, res) => {
  res.json(await prisma.organization.findMany({ select: { id: true, name: true, type: true,
    registrationId: true, status: true, reviewedAt: true, reviewedBy: true, reviewNotes: true,
    users: { select: { id: true, displayName: true, role: true, status: true } } } }));
});

operations.post("/organizations/:id/review", admin, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const data = z.strictObject({ status: z.enum(["VERIFIED","REJECTED","SUSPENDED"]),
    registrationId: z.string().trim().min(3).max(100).toUpperCase(),
    reviewNotes: z.string().trim().min(5).max(500) }).parse(req.body);
  const result = await prisma.$transaction(async tx => {
    const org = await tx.organization.update({ where: { id }, data: { ...data,
      reviewedBy: res.locals.auth.userId, reviewedAt: new Date() },
      select: { id: true, status: true, users: { select: { id: true } } } });
    await notify(tx, org.users.map(u => u.id), "Organization review", org.status);
    return { id, status: org.status };
  });
  res.json(result);
});

operations.get("/allocations", async (req, res) => {
  const { userId, role } = res.locals.auth as AuthContext;
  if (role !== "ADMIN" && !await prisma.user.findFirst({
    where: { id: userId, organization: { status: "VERIFIED" } }, select: { id: true },
  })) throw new WorkflowError(403, "Verified organization required.");
  res.json(await prisma.claim.findMany({
    where: { status: req.query.history === "1" ? { in: ["ACCEPTED", "CANCELLED"] } : "ACCEPTED", ...(role === "ADMIN" ? {} : { OR: [
      { userId }, { donation: { donorId: userId } }, { deliveries: { some: { partnerId: userId } } }
    ] }) },
    select: { id: true, status: true, createdAt: true, userId: true, user: { select: { displayName: true, organization: { select: { name: true } } } }, quantity: true, donation: { select: { id: true, title: true,
      photoUrls: true, donorId: true, donor: { select: { displayName: true, organization: { select: { name: true } } } }, allergens: true, storageDetails: true, unit: true, pickupAddress: true, expiresAt: true, safetyHold: true, rejected: true } },
      deliveries: { select: { id: true, partner: { select: { displayName: true } }, partnerId: true, status: true, selfPickup: true, inspected: true,
        pickedUpAt: true, deliveredAt: true, createdAt: true, inspections: true, reviews: true } },
      distributions: true }, orderBy: { createdAt: "desc" },
  }));
});

operations.get("/deliveries/:id/locations", requireRoles("ADMIN", "DELIVERY_PARTNER", "NGO"), async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const { userId, role } = res.locals.auth as AuthContext;
  const [locations] = await prisma.$queryRaw`
    SELECT ST_AsGeoJSON(d."pickupLocation")::json AS pickup, ST_AsGeoJSON(d."dropoffLocation")::json AS destination
    FROM "Delivery" d JOIN "Claim" c ON c.id = d."claimId"
    JOIN "User" u ON u.id = ${userId}::uuid
    LEFT JOIN "Organization" o ON o.id = u."organizationId"
    WHERE d.id = ${id}::uuid AND (${role} = 'ADMIN' OR
      (o.status = 'VERIFIED' AND (d."partnerId" = u.id OR c."userId" = u.id)))` as unknown[];
  if (!locations) throw new WorkflowError(404, "Delivery not found.");
  res.json(locations);
});

operations.post("/allocations/:id", async (req, res) => {
  const result = await operate(res.locals.auth, z.uuid().parse(req.params.id), actionSchema.parse(req.body));
  res.set("Cache-Control", "no-store").status("error" in result ? 403 : 200).json(result);
});

operations.patch("/incidents/:id/close", admin, async (req,res)=>{
  const id=z.uuid().parse(req.params.id);
  const {notes}=z.strictObject({notes:z.string().trim().min(5).max(500)}).parse(req.body);
  await prisma.$transaction(async tx=>{
    const incident=await tx.incident.findUnique({where:{id}});
    if(!incident) throw new WorkflowError(404,"Incident not found.");
    const result=await tx.incident.updateMany({where:{id,status:{in:["OPEN","INVESTIGATING"]}},
      data:{status:"CLOSED",resolvedAt:new Date(),details:[incident.details,"Closed by "+res.locals.auth.userId+" - "+notes].filter(Boolean).join("\n")}});
    if(!result.count)throw new WorkflowError(409,"Incident already closed.");
    await notify(tx,[incident.reporterId],"Incident closed",incident.summary);
  });
  res.sendStatus(204);
});

operations.get("/incidents", admin, async (_req, res) => {
  res.json(await prisma.incident.findMany({ orderBy: { createdAt: "desc" } }));
});

operations.get("/notifications", async (_req, res) => {
  res.json(await prisma.notification.findMany({ where: { userId: res.locals.auth.userId },
    orderBy: { createdAt: "desc" }, take: 100 }));
});

operations.get("/notifications/unread-count", async (_req, res) => {
  const count = await prisma.notification.count({ where: { userId: res.locals.auth.userId, status: "UNREAD" } });
  res.set("Cache-Control", "no-store").json({ count });
});

operations.patch("/notifications/:id/read", async (req, res) => {
  await prisma.notification.update({ where: { id: z.uuid().parse(req.params.id), userId: res.locals.auth.userId },
    data: { status: "READ", readAt: new Date() } });
  res.sendStatus(204);
});

operations.get("/analytics", admin, async (_req, res) => {
  const [donated, distributed, activeDonations, performance, duration] = await prisma.$transaction([
    prisma.foodDonation.aggregate({ where: { unit: "SERVINGS", status: { notIn: ["DRAFT","CANCELLED"] },
      rejected: false }, _sum: { quantity: true } }),
    prisma.distribution.aggregate({ where: { unit: "SERVINGS", status: "COMPLETED" }, _sum: { quantity: true } }),
    prisma.foodDonation.count({ where: { status: "AVAILABLE", remaining: { gt: 0 }, safetyHold: false,
      rejected: false, expiresAt: { gt: new Date() } } }),
    prisma.delivery.groupBy({ by: ["status","selfPickup"], _count: true }),
    prisma.$queryRaw<{ minutes: number | null }[]>`SELECT AVG(EXTRACT(EPOCH FROM ("deliveredAt" - "pickedUpAt")) / 60)::float8 AS minutes
      FROM "Delivery" WHERE status = 'DELIVERED' AND NOT "selfPickup"`,
  ], { isolationLevel: "RepeatableRead" });
  res.json({ donatedMeals: String(donated._sum.quantity ?? 0), distributedMeals: String(distributed._sum.quantity ?? 0),
    activeDonations, performance, averageTransitMinutes: duration[0].minutes });
});

const errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (err instanceof z.ZodError) res.status(400).json({ error: "Invalid operation data." });
  else if (err instanceof WorkflowError) res.status(err.status).json({ error: err.message });
  else if (err.code === "P2002") res.status(409).json({ error: "Record already exists." });
  else if (err.code === "P2025") res.status(404).json({ error: "Record not found." });
  else next(err);
};
operations.use(errors);
