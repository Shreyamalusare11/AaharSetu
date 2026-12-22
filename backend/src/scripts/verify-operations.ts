import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { app } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { assertIsolatedVerificationDatabase } from "./assert-test-database.js";

if (env.NODE_ENV === "production") throw new Error("Use a development database.");
assertIsolatedVerificationDatabase(env.DATABASE_URL);
const server = app.listen(0, "127.0.0.1");
const password = randomUUID() + "Aa!";
const users: string[] = [];
const orgs: string[] = [];
let url = "";
const ops = "/operations";
async function request(token: string, path: string, body?: unknown, expected = 200, method = body ? "POST" : "GET") {
  const response = await fetch(url + path, { method, headers: { authorization: "Bearer " + token,
    "content-type": "application/json", "Idempotency-Key": randomUUID() }, body: JSON.stringify(body) });
  assert.equal(response.status, expected, path + " expected " + expected + " got " + response.status);
  return expected === 204 ? null : response.json();
}
async function register(role: string) {
  const { user, accessToken } = await request("", "/auth/register", { role, displayName: "Participant",
    organizationName: "Temporary operations test", email: randomUUID() + "@example.test", password }, 201);
  users.push(user.id);
  orgs.push(user.organization.id);
  return { token: accessToken as string, id: user.id as string, org: user.organization.id as string };
}
try {
  await new Promise(resolve => server.once("listening", resolve));
  const address = server.address();
  assert(address && typeof address !== "string");
  url = "http://127.0.0.1:" + address.port + "/api";
  const admin = await prisma.user.create({ data: { email: randomUUID() + "@example.test", displayName: "Test admin",
    role: "ADMIN", credential: { create: { passwordHash: await bcrypt.hash(password, 12) } } } });
  users.push(admin.id);
  const { accessToken: root } = await request("", "/auth/login", { email: admin.email, password });
  const donor = await register("DONOR");
  const ngo = await register("NGO");
  const driver = await register("DELIVERY_PARTNER");
  const stranger = await register("NGO");
  async function invalidUpload(token: string, status: number) {
    const response = await fetch(url + "/photos", {
      method: "POST", headers: { authorization: "Bearer " + token, "content-type": "image/jpeg" },
      body: "Invalid test image",
    });
    assert.equal(response.status, status);
  }
  await invalidUpload(ngo.token, 403);
  await invalidUpload(donor.token, 403);
  const review = (org: string, status: string, token = root, expected = 200) =>
    request(token, ops + "/organizations/" + org + "/review", { status, registrationId: org, reviewNotes: "Fixture credential" }, expected);
  await review(ngo.org, "VERIFIED", ngo.token, 403);
  await request(root, ops + "/organizations");
  for (const org of orgs) await review(org, "VERIFIED");
  await invalidUpload(donor.token, 400);
  await request("", ops + "/analytics", undefined, 401);
  await request(ngo.token, ops + "/analytics", undefined, 403);
  const before = await request(root, ops + "/analytics");
  const location = { latitude: 19, longitude: 73 };
  const base = { title: "Test meals", unit: "SERVINGS", quantity: 10, category: "PREPARED_MEALS" };
  const { donation } = await request(donor.token, "/donations", { ...base, dietClassification: "VEGETARIAN",
    preparedAt: new Date(Date.now()-600000), consumptionDeadline: new Date(Date.now()+3600000),
    photoUrls: ["https://example.test/meal"], storageDetails: "Fixture only", allergens: [],
    safetyDeclarationAccepted: true, allergenDeclarationAccepted: true, pickupAddress: "Test address", pickupLocation: location }, 201);
  async function allocate() {
    const { requirement } = await request(ngo.token, "/requirements", { ...base, location }, 201);
    const { claim } = await request(ngo.token, "/claims", { requirementId: requirement.id, donationId: donation.id, quantity: 3 }, 201);
    return ops + "/allocations/" + claim.id;
  }
  const self = await allocate();
  const route = await allocate();
  const inspect = { action: "INSPECT", physical: true, notes: "In-person test", outcome: "APPROVED" };
  const issue = { action: "ISSUE" };
  const confirm = (otp: string) => ({ action: "CONFIRM", otp });
  const distribute = { action: "DISTRIBUTE", quantity: 3 };
  await request(ngo.token, route, { action: "REPORT", severity: "MEDIUM", summary: "Pre-assignment incident" });
  await request(ngo.token, self, { action: "SELF_PICKUP" }, 409);
  await request(root, route, inspect);
  await request(stranger.token, self, { action: "SELF_PICKUP" }, 403);
  await request(ngo.token, self, { action: "SELF_PICKUP" });
  await request(donor.token, self, issue, 409);
  await request(ngo.token, self, { ...inspect, physical: false }, 400);
  await request(ngo.token, self, inspect);
  await request(ngo.token, self, { ...inspect, outcome: "NEEDS_REVIEW" });
  await request(donor.token, self, issue, 409);
  await request(root, self, inspect);
  const first = await request(donor.token, self, issue);
  await request(stranger.token, self, confirm(first.otp), 403);
  await request(ngo.token, self, { action: "REPORT", severity: "HIGH", summary: "Damaged package" });
  const reports=await request(root, ops + "/incidents");
  const incident=reports.find((item:{donationId:string;status:string})=>item.donationId===donation.id && item.status==="OPEN");
  const close=ops+"/incidents/"+incident.id+"/close";
  await request(ngo.token,close,{notes:"Reviewed report"},403,"PATCH");
  await request(root,close,{notes:"Reviewed report"},204,"PATCH");
  await request(root,close,{notes:"Reviewed report"},409,"PATCH");
  await request(ngo.token, self, confirm(first.otp), 409);
  await request(ngo.token, self, inspect, 403);
  await request(root, self, inspect);
  await request(ngo.token, self, confirm(first.otp), 409);
  const code = await request(donor.token, self, issue);
  assert.equal(JSON.parse(code.qrPayload).otp, code.otp);
  const wrong = code.otp === "11111111" ? "22222222" : "11111111";
  for (let i = 0; i < 5; i++) await request(ngo.token, self, confirm(wrong), 403);
  await request(ngo.token, self, confirm(code.otp), 409);
  const fresh = await request(donor.token, self, issue);
  async function race(body: unknown) {
    const responses = await Promise.all([1,2].map(() => fetch(url + self, { method: "POST",
      headers: { authorization: "Bearer " + ngo.token, "content-type": "application/json" }, body: JSON.stringify(body) })));
    assert.deepEqual(responses.map(r => r.status).sort(), [200,409]);
  }
  await race(confirm(fresh.otp));
  await request(ngo.token, self, { ...distribute, quantity: 4 }, 409);
  await race(distribute);
  const deliveryRequest = { action: "REQUEST_DELIVERY" };
  await request(stranger.token, route, deliveryRequest, 403);
  await request(donor.token, route, deliveryRequest, 403);
  const pending = await request(ngo.token, route, deliveryRequest);
  assert.equal(pending.status, "PENDING");
  await request(ngo.token, route, deliveryRequest, 409);
  const assign = { action: "ASSIGN", partnerId: driver.id };
  await request(ngo.token, route, assign, 403);
  await review(driver.org, "SUSPENDED");
  await request(root, route, assign, 403);
  await review(driver.org, "VERIFIED");
  const { deliveryId } = await request(root, route, assign);
  assert.equal(deliveryId, pending.deliveryId);
  const locations = ops + "/deliveries/" + deliveryId + "/locations";
  assert.deepEqual((await request(driver.token, locations)).destination.coordinates, [73,19]);
  await request(stranger.token, locations, undefined, 404);
  await review(driver.org, "SUSPENDED");
  await request(driver.token, locations, undefined, 404);
  await request(driver.token, ops + "/allocations", undefined, 403);
  await review(driver.org, "VERIFIED");
  await request(driver.token, route, { action: "TRANSIT" }, 409);
  await request(driver.token, route, inspect);
  const old = await request(donor.token, route, issue);
  await prisma.delivery.update({ where: { id: deliveryId }, data: { proofExpiry: new Date(0) } });
  await request(driver.token, route, confirm(old.otp), 409);
  const pickup = await request(donor.token, route, issue);
  await request(driver.token, route, confirm(pickup.otp));
  await request(driver.token, route, { action: "TRANSIT" });
  await request(donor.token, route, issue, 403);
  const drop = await request(ngo.token, route, issue);
  await request(driver.token, route, confirm(drop.otp));
  await request(driver.token, route, distribute, 403);
  await request(ngo.token, route, distribute);
  const rating = { action: "RATE", subjectUserId: driver.id, rating: 5 };
  await request(stranger.token, route, rating, 403);
  await request(driver.token, route, rating, 403);
  await request(ngo.token, route, rating);
  await request(ngo.token, route, rating, 409);
  assert.deepEqual(await request(stranger.token, ops + "/allocations"), []);
  assert(!JSON.stringify(await request(driver.token, ops + "/allocations")).includes("proofHash"));
  const [notification] = await request(driver.token, ops + "/notifications");
  const read = ops + "/notifications/" + notification.id + "/read";
  await request(stranger.token, read, {}, 404, "PATCH");
  await request(driver.token, read, {}, 204, "PATCH");
  const after = await request(root, ops + "/analytics");
  assert.equal(Number(after.distributedMeals) - Number(before.distributedMeals), 6);
  assert.equal(Number(after.donatedMeals) - Number(before.donatedMeals), 10);
  assert.equal(after.activeDonations, before.activeDonations + 1);
  assert(after.averageTransitMinutes >= 0);
  const blocked = await allocate();
  await request(ngo.token, blocked, { action: "SELF_PICKUP" });
  await request(ngo.token, blocked, inspect);
  const final = await request(donor.token, blocked, issue);
  await prisma.foodDonation.update({ where: { id: donation.id }, data: { expiresAt: new Date(Date.now()-1000) } });
  await request(ngo.token, blocked, confirm(final.otp), 409);
  await request(ngo.token, blocked, { ...inspect, outcome: "REJECTED" });
  await prisma.foodDonation.update({ where: { id: donation.id }, data: { expiresAt: new Date(donation.consumptionDeadline) } });
  await request(root, blocked, inspect, 409);
  await request(donor.token, blocked, issue, 409);
} finally {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  const owned = { in: users };
  try {
    const claimIds = await prisma.claim.findMany({ where: { userId: owned }, select: { id: true } });
    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { title: "Delivery requested", body: { in: claimIds.map(c => "Claim " + c.id) } } }),
      prisma.review.deleteMany({ where: { authorId: owned } }),
      prisma.incident.deleteMany({ where: { reporterId: owned } }),
      prisma.inspection.deleteMany({ where: { inspectorId: owned } }),
      prisma.distribution.deleteMany({ where: { recordedById: owned } }),
      prisma.delivery.deleteMany({ where: { donation: { donorId: owned } } }),
      prisma.claim.deleteMany({ where: { userId: owned } }),
      prisma.foodDonation.deleteMany({ where: { donorId: owned } }),
      prisma.nGORequirement.deleteMany({ where: { organizationId: { in: orgs } } }),
      prisma.user.deleteMany({ where: { id: owned } }),
      prisma.organization.deleteMany({ where: { id: { in: orgs } } }),
    ]);
  } finally { await prisma.$disconnect(); }
}
console.log("PASS operations, concurrent handovers and distributions, authorization, safety, analytics and cleanup");
