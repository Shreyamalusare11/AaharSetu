import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { app } from "../app.js";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { assertIsolatedVerificationDatabase } from "./assert-test-database.js";

if (env.NODE_ENV === "production") throw new Error("Use a development database.");
assertIsolatedVerificationDatabase(env.DATABASE_URL);

const server = createServer(app);
const suffix = randomUUID();
const emailFor = (role: string) => `workflow-${role}-${randomUUID()}@example.test`;
const password = `${randomUUID()}Aa!`;
const createdUsers: string[] = [];
const createdOrganizations: string[] = [];
const createdDonations: string[] = [];
const createdRequirements: string[] = [];
const createdClaims: string[] = [];
let baseUrl = "";
let donorToken = "";
let ngoOneToken = "";
let ngoTwoToken = "";
let outsiderToken = "";

async function call(path: string, options: { method?: string; token?: string; body?: unknown; idempotencyKey?: string } = {}) {
  const headers: Record<string, string> = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  return fetch(`${baseUrl}${path}`, { method: options.method ?? "GET", headers, ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}) });
}

function expectStatus(response: Response, expected: number, label: string) {
  assert.equal(response.status, expected, `${label}: expected ${expected}; received ${response.status}`);
}

async function register(role: string) {
  const response = await call("/api/auth/register", { method: "POST", body: {
    email: emailFor(role.toLowerCase()), password, displayName: `Workflow ${role}`, organizationName: `Workflow ${role} Org`, role,
  } });
  expectStatus(response, 201, `${role} test registration`);
  const result = await response.json() as { user: { id: string; organization: { id: string } }; accessToken: string };
  createdUsers.push(result.user.id);
  createdOrganizations.push(result.user.organization.id);
  return result;
}

const center = { latitude: 12.9716, longitude: 77.5946 };
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
const listing = (title: string, quantity: number, category = "PREPARED_MEALS", pickupLocation = center) => ({
  title, description: "Synthetic workflow verification listing", category, dietClassification: "VEGETARIAN", quantity, unit: "SERVINGS",
  photoUrls: ["https://example.test/synthetic-meal.jpg"], preparedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  consumptionDeadline: hoursFromNow(4), storageDetails: "Synthetic test fixture storage note", allergens: ["peanuts"],
  safetyDeclarationAccepted: true, allergenDeclarationAccepted: true, pickupAddress: "Synthetic test address, Bengaluru", pickupLocation,
});
const requirement = (title: string, quantity: number, neededBy = hoursFromNow(2)) => ({
  title, category: "PREPARED_MEALS", quantity, unit: "SERVINGS", neededBy, location: center,
});

try {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const binding = server.address();
  assert(binding && typeof binding !== "string");
  baseUrl = `http://127.0.0.1:${binding.port}`;

  const donor = await register("DONOR");
  donorToken = donor.accessToken;
  const ngoOne = await register("NGO");
  ngoOneToken = ngoOne.accessToken;
  const ngoTwo = await register("NGO");
  ngoTwoToken = ngoTwo.accessToken;
  const outsider = await register("DONOR");
  outsiderToken = outsider.accessToken;

  const unverifiedCreate = await call("/api/donations", { method: "POST", token: donorToken, body: listing("Blocked unverified listing", 1) });
  expectStatus(unverifiedCreate, 403, "unverified donor listing access");
  await prisma.organization.updateMany({ where: { id: { in: createdOrganizations } }, data: { status: "VERIFIED" } });

  const invalidDeadline = await call("/api/requirements", { method: "POST", token: ngoOneToken, body: requirement("Past deadline", 5, hoursFromNow(-1)) });
  expectStatus(invalidDeadline, 400, "expired requirement deadline validation");
  const createdRequirementOne = await call("/api/requirements", { method: "POST", token: ngoOneToken, body: requirement("Meal requirement one", 10) });
  expectStatus(createdRequirementOne, 201, "NGO requirement creation");
  const reqOne = (await createdRequirementOne.json() as { requirement: { id: string } }).requirement.id;
  createdRequirements.push(reqOne);
  const createdRequirementTwo = await call("/api/requirements", { method: "POST", token: ngoTwoToken, body: requirement("Meal requirement two", 10) });
  expectStatus(createdRequirementTwo, 201, "second NGO requirement creation");
  const reqTwo = (await createdRequirementTwo.json() as { requirement: { id: string } }).requirement.id;
  createdRequirements.push(reqTwo);
  const updateRequirement = await call(`/api/requirements/${reqOne}`, { method: "PATCH", token: ngoOneToken, body: { title: "Updated meal requirement one" } });
  expectStatus(updateRequirement, 200, "requirement update");

  const createdListing = await call("/api/donations", { method: "POST", token: donorToken, body: listing("Synthetic meal listing", 10) });
  expectStatus(createdListing, 201, "verified donor listing creation");
  const donation = (await createdListing.json() as { donation: { id: string; photoUrls: string[] } }).donation;
  createdDonations.push(donation.id);
  assert.equal(donation.photoUrls.length, 1, "photo URL should be stored");

  const invalidListing = await call("/api/donations", { method: "POST", token: donorToken, body: { ...listing("Expired meal listing", 1), consumptionDeadline: hoursFromNow(-1) } });
  expectStatus(invalidListing, 400, "expired listing creation validation");
  const falseDeclaration = await call("/api/donations", { method: "POST", token: donorToken, body: { ...listing("Missing declaration", 1), safetyDeclarationAccepted: false } });
  expectStatus(falseDeclaration, 400, "safety declaration validation");

  const categoryMismatch = await call("/api/donations", { method: "POST", token: donorToken, body: listing("Non-matching category", 2, "PANTRY") });
  expectStatus(categoryMismatch, 201, "different category listing creation");
  const categoryDonationId = (await categoryMismatch.json() as { donation: { id: string } }).donation.id;
  createdDonations.push(categoryDonationId);
  const farListing = await call("/api/donations", { method: "POST", token: donorToken, body: listing("Outside radius listing", 2, "PREPARED_MEALS", { latitude: 13.0716, longitude: 77.5946 }) });
  expectStatus(farListing, 201, "far listing creation");
  const farDonationId = (await farListing.json() as { donation: { id: string } }).donation.id;
  createdDonations.push(farDonationId);

  const matches = await call(`/api/matching/requirements/${reqOne}/donations?radiusKm=1`, { token: ngoOneToken });
  expectStatus(matches, 200, "PostGIS matching query");
  const matchResult = await matches.json() as { matches: Array<{ id: string; maxClaimable: string }> };
  assert.deepEqual(matchResult.matches.map(({ id }) => id), [donation.id], "matching should filter by category and radius");
  assert.equal(Number(matchResult.matches[0]?.maxClaimable), 10, "matching returns capacity-limited allocatable quantity");
  const unauthorizedMatch = await call(`/api/matching/requirements/${reqOne}/donations`, { token: donorToken });
  expectStatus(unauthorizedMatch, 403, "donor denied NGO matching route");
  const unauthorizedListingRead = await call(`/api/donations/${donation.id}`, { token: outsiderToken });
  expectStatus(unauthorizedListingRead, 403, "donor cannot read another donor's listing");

  const claimOneKey = `claim-one-${suffix}`;
  const claimTwoKey = `claim-two-${suffix}`;
  const [claimOneResponse, claimTwoResponse] = await Promise.all([
    call("/api/claims", { method: "POST", token: ngoOneToken, idempotencyKey: claimOneKey, body: { donationId: donation.id, requirementId: reqOne, quantity: 7 } }),
    call("/api/claims", { method: "POST", token: ngoTwoToken, idempotencyKey: claimTwoKey, body: { donationId: donation.id, requirementId: reqTwo, quantity: 7 } }),
  ]);
  const claimResponses = [claimOneResponse, claimTwoResponse];
  assert.equal(claimResponses.filter((item) => item.status === 201).length, 1, "only one concurrent claim should be allocated");
  assert.equal(claimResponses.filter((item) => item.status === 409).length, 1, "over-capacity concurrent claim should be rejected");
  const winnerIndex = claimOneResponse.status === 201 ? 0 : 1;
  const winningResponse = claimResponses[winnerIndex];
  const losingResponse = claimResponses[1 - winnerIndex];
  const winningToken = winnerIndex === 0 ? ngoOneToken : ngoTwoToken;
  const losingToken = winnerIndex === 0 ? ngoTwoToken : ngoOneToken;
  const winningRequirementId = winnerIndex === 0 ? reqOne : reqTwo;
  const winningKey = winnerIndex === 0 ? claimOneKey : claimTwoKey;
  const winner = (await winningResponse.json() as { claim: { id: string }; replayed: boolean }).claim;
  createdClaims.push(winner.id);
  expectStatus(losingResponse, 409, "concurrent claim capacity protection");
  const duplicate = await call("/api/claims", { method: "POST", token: winningToken, idempotencyKey: randomUUID(), body: { donationId: donation.id, requirementId: winningRequirementId, quantity: 1 } });
  expectStatus(duplicate, 409, "different key cannot duplicate an active allocation");
  const overCapacity = await call("/api/claims", { method: "POST", token: winningToken, idempotencyKey: `too-large-${suffix}`, body: { donationId: donation.id, requirementId: winningRequirementId, quantity: 4 } });
  expectStatus(overCapacity, 409, "over-capacity claim rejected");
  const replay = await call("/api/claims", { method: "POST", token: winningToken, idempotencyKey: winningKey, body: { donationId: donation.id, requirementId: winningRequirementId, quantity: 7 } });
  expectStatus(replay, 200, "idempotent claim retry");
  assert.equal((await replay.json() as { claim: { id: string }; replayed: boolean }).claim.id, winner.id);
  assert.equal((await prisma.foodDonation.findUniqueOrThrow({ where: { id: donation.id } })).remaining.toString(), "3");
  const unauthorizedCancel = await call(`/api/claims/${winner.id}`, { method: "DELETE", token: losingToken });
  expectStatus(unauthorizedCancel, 403, "only claimant may cancel");
  const cancellation = await call(`/api/claims/${winner.id}`, { method: "DELETE", token: winningToken });
  expectStatus(cancellation, 200, "eligible claim cancellation");
  assert.equal((await cancellation.json() as { restored: boolean }).restored, true);
  assert.equal((await prisma.foodDonation.findUniqueOrThrow({ where: { id: donation.id } })).remaining.toString(), "10", "cancel must restore donation quantity");
  assert.equal((await prisma.nGORequirement.findUniqueOrThrow({ where: { id: winningRequirementId } })).remaining.toString(), "10", "cancel must restore NGO capacity");

  const expiredListingResponse = await call("/api/donations", { method: "POST", token: donorToken, body: listing("Synthetic expired after publication", 2) });
  expectStatus(expiredListingResponse, 201, "temporary expiry fixture creation");
  const expiredDonationId = (await expiredListingResponse.json() as { donation: { id: string } }).donation.id;
  createdDonations.push(expiredDonationId);
  await prisma.foodDonation.update({ where: { id: expiredDonationId }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  const afterExpiryMatches = await call(`/api/matching/requirements/${reqOne}/donations?radiusKm=1`, { token: ngoOneToken });
  expectStatus(afterExpiryMatches, 200, "matching excludes expired listing");
  assert(!(await afterExpiryMatches.json() as { matches: Array<{ id: string }> }).matches.some((item) => item.id === expiredDonationId));
  const expiredClaim = await call("/api/claims", { method: "POST", token: ngoOneToken, idempotencyKey: `expired-claim-${suffix}`, body: { donationId: expiredDonationId, requirementId: reqOne, quantity: 1 } });
  expectStatus(expiredClaim, 409, "claim rejects expired listing");

  const unusedListingResponse = await call("/api/donations", { method: "POST", token: donorToken, body: listing("Unused listing CRUD fixture", 1) });
  expectStatus(unusedListingResponse, 201, "unused listing creation");
  const unusedListingId = (await unusedListingResponse.json() as { donation: { id: string } }).donation.id;
  createdDonations.push(unusedListingId);
  expectStatus(await call("/api/donations/" + unusedListingId, { method: "PATCH", token: outsiderToken, body: { quantity: 2 } }), 404, "foreign donor edit");
  expectStatus(await call("/api/donations/" + unusedListingId, { method: "PATCH", token: donorToken, body: { allergens: ["Milk", "milk"] } }), 400, "duplicate allergens");
  const edit = await call(`/api/donations/${unusedListingId}`, { method: "PATCH", token: donorToken, body: { title: "Edited listing CRUD fixture", unit: "BOXES" } });
  expectStatus(edit, 200, "donation update");
  const filtered = await call("/api/matching/requirements/" + reqOne + "/donations", { token: ngoOneToken });
  expectStatus(filtered, 200, "unit filter");
  assert(!(await filtered.json() as { matches: { id: string }[] }).matches.some(item => item.id === unusedListingId));
  const removal = await call(`/api/donations/${unusedListingId}`, { method: "DELETE", token: donorToken });
  expectStatus(removal, 204, "unused donation delete");

  console.log("PASS: verified participant gates, donation and requirement CRUD, safety/deadline validation, parameterized PostGIS radius/category matching, location filtering, concurrent FCFS partial claims, idempotent retries, over-allocation protection, cancellation permissions/restoration, and expiry rejection. No automated safety certification is performed.");
} finally {
  if (createdClaims.length) await prisma.claim.deleteMany({ where: { id: { in: createdClaims } } });
  if (createdDonations.length) await prisma.foodDonation.deleteMany({ where: { id: { in: createdDonations } } });
  if (createdRequirements.length) await prisma.nGORequirement.deleteMany({ where: { id: { in: createdRequirements } } });
  if (createdUsers.length) await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
  if (createdOrganizations.length) await prisma.organization.deleteMany({ where: { id: { in: createdOrganizations } } });
  await prisma.$disconnect();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
