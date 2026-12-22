import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import { app } from "../app.js";
import { env } from "../config/env.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { assertIsolatedVerificationDatabase } from "./assert-test-database.js";

if (env.NODE_ENV === "production") throw new Error("Use a development database.");
assertIsolatedVerificationDatabase(env.DATABASE_URL);

app.get("/_verification/admin", requireAuth, requireRoles("ADMIN"), (_request, response) => response.json({ allowed: true }));
app.get("/_verification/donor", requireAuth, requireRoles("DONOR"), (_request, response) => response.json({ allowed: true }));
app.get("/_verification/ngo", requireAuth, requireRoles("NGO"), (_request, response) => response.json({ allowed: true }));
app.get("/_verification/partner", requireAuth, requireRoles("DELIVERY_PARTNER"), (_request, response) => response.json({ allowed: true }));

const server = createServer(app);
const key = new TextEncoder().encode(env.JWT_SECRET);
const nonce = randomUUID();
const email = `verify-${nonce}@example.test`;
const password = `${randomUUID()}Aa!`;
let userId: string | undefined;
let organizationId: string | undefined;
let adminId: string | undefined;
const testUserIds: string[] = [];
const testOrganizationIds: string[] = [];
let address = "";

function assertStatus(response: Response, expected: number, name: string) {
  assert.equal(response.status, expected, `${name}: expected HTTP ${expected}, received ${response.status}`);
}

async function request(path: string, init?: RequestInit) {
  return fetch(`${address}${path}`, init);
}

try {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const binding = server.address();
  assert(binding && typeof binding !== "string");
  address = `http://127.0.0.1:${binding.port}`;

  const health = await request("/api/health");
  assertStatus(health, 200, "database-backed health");
  assert.equal((await health.json() as { database: string }).database, "connected");

  const unauthenticatedAdmin = await request("/_verification/admin");
  assertStatus(unauthenticatedAdmin, 401, "unauthenticated admin route");
  const adminRegistration = await request("/api/auth/register", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "ADMIN" }),
  });
  assertStatus(adminRegistration, 403, "public admin registration");

  const registration = await request("/api/auth/register", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, displayName: "Integration Donor", organizationName: "Temporary Verification Donor", role: "DONOR" }),
  });
  assertStatus(registration, 201, "donor registration");
  const registered = await registration.json() as { user: { id: string; organization: { id: string } }; accessToken: string };
  userId = registered.user.id;
  organizationId = registered.user.organization.id;
  testUserIds.push(userId);
  testOrganizationIds.push(organizationId);
  assert(!JSON.stringify(registered).includes("passwordHash"), "Registration response must not include credential hashes");

  const duplicate = await request("/api/auth/register", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, displayName: "Integration Donor", organizationName: "Duplicate", role: "DONOR" }),
  });
  assertStatus(duplicate, 409, "duplicate email registration");

  const wrongPassword = await request("/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "wrong password value" }),
  });
  assertStatus(wrongPassword, 401, "invalid password login");
  const login = await request("/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  assertStatus(login, 200, "valid login");
  const loggedIn = await login.json() as { accessToken: string };
  const profileHeaders = { authorization: `Bearer ${loggedIn.accessToken}` };

  const profile = await request("/api/auth/profile", { headers: profileHeaders });
  assertStatus(profile, 200, "profile read");
  const update = await request("/api/auth/profile", {
    method: "PATCH", headers: { ...profileHeaders, "content-type": "application/json" },
    body: JSON.stringify({ displayName: "Updated Verification Donor" }),
  });
  assertStatus(update, 200, "profile update");
  assert.equal(((await update.json()) as { user: { displayName: string } }).user.displayName, "Updated Verification Donor");

  const forbiddenNgo = await request("/_verification/ngo", { headers: profileHeaders });
  assertStatus(forbiddenNgo, 403, "donor denied NGO-only route");
  const forbiddenAdmin = await request("/_verification/admin", { headers: profileHeaders });
  assertStatus(forbiddenAdmin, 403, "donor denied admin-only route");
  assertStatus(await request("/_verification/donor", { headers: profileHeaders }), 200, "donor allowed on donor route");

  for (const roleCase of [
    { role: "NGO", endpoint: "/_verification/ngo", name: "NGO" },
    { role: "DELIVERY_PARTNER", endpoint: "/_verification/partner", name: "delivery partner" },
  ]) {
    const roleRegistration = await request("/api/auth/register", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: `verify-${roleCase.role.toLowerCase()}-${nonce}@example.test`, password,
        displayName: `Integration ${roleCase.name}`, organizationName: `Temporary ${roleCase.name}`, role: roleCase.role,
      }),
    });
    assertStatus(roleRegistration, 201, `${roleCase.name} registration`);
    const roleAccount = await roleRegistration.json() as { user: { id: string; organization: { id: string } }; accessToken: string };
    testUserIds.push(roleAccount.user.id);
    testOrganizationIds.push(roleAccount.user.organization.id);
    const roleHeaders = { authorization: `Bearer ${roleAccount.accessToken}` };
    assertStatus(await request(roleCase.endpoint, { headers: roleHeaders }), 200, `${roleCase.name} allowed on its role route`);
    assertStatus(await request("/_verification/admin", { headers: roleHeaders }), 403, `${roleCase.name} denied admin route`);
  }

  const invalidDonationId = randomUUID();
  let constraintRejected = false;
  try {
    await prisma.foodDonation.create({ data: {
      donorId: userId!, title: "Invalid quantity integrity check", category: "OTHER",
      quantity: -1, remaining: -1, unit: "ITEMS", expiresAt: new Date(Date.now() + 60_000), pickupAddress: "Test only",
    } });
  } catch { constraintRejected = true; }
  assert(constraintRejected, "PostgreSQL must reject donation quantities below the positive/bounds checks");
  const absentDonation = await prisma.foodDonation.findUnique({ where: { id: invalidDonationId } });
  assert.equal(absentDonation, null);

  const rollbackNotificationId = randomUUID();
  await assert.rejects(prisma.$transaction(async (tx) => {
    await tx.notification.create({ data: { id: rollbackNotificationId, userId: userId!, type: "SYSTEM", title: "Rollback verification", body: "Temporary transaction row" } });
    throw new Error("verification rollback");
  }));
  assert.equal(await prisma.notification.count({ where: { id: rollbackNotificationId } }), 0, "Transaction rollback must remove the temporary notification");

  const adminPasswordHash = await bcrypt.hash(password, 12);
  const adminUser = await prisma.user.create({ data: { email: `verify-admin-${nonce}@example.test`, displayName: "Temporary Admin", role: "ADMIN", credential: { create: { passwordHash: adminPasswordHash } } } });
  adminId = adminUser.id;
  const sessionId = randomUUID();
  const tokenId = randomUUID();
  await prisma.authSession.create({ data: {
    id: sessionId, userId: adminId, tokenHash: createHash("sha256").update(tokenId).digest("hex"),
    expiresAt: new Date(Date.now() + 60_000),
  } });
  const adminToken = await new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" }).setIssuer("aaharsetu").setAudience("aaharsetu-api")
    .setSubject(adminId).setJti(tokenId).setIssuedAt().setExpirationTime("1m").sign(key);
  assertStatus(await request("/_verification/admin", { headers: { authorization: `Bearer ${adminToken}` } }), 200, "admin allowed on admin route");

  let rateLimitObserved = false;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const limited = await request("/api/auth/login", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `rate-limit-${nonce}@example.test`, password }),
    });
    if (limited.status === 429) { rateLimitObserved = true; break; }
  }
  assert(rateLimitObserved, "Repeated login attempts must be rate limited");

  const logout = await request("/api/auth/logout", { method: "POST", headers: profileHeaders });
  assertStatus(logout, 204, "logout");
  assertStatus(await request("/api/auth/profile", { headers: profileHeaders }), 401, "revoked token denied after logout");

  console.log("PASS: database health, registration/admin signup guard, bcrypt login, profile read/update, role permissions, auth rate limiting, logout revocation, PostgreSQL constraints, and transaction rollback.");
} finally {
  const userIds = [...new Set([...testUserIds, ...(userId ? [userId] : [])])];
  const organizationIds = [...new Set([...testOrganizationIds, ...(organizationId ? [organizationId] : [])])];
  if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  if (organizationIds.length) await prisma.organization.deleteMany({ where: { id: { in: organizationIds } } });
  if (adminId) await prisma.user.deleteMany({ where: { id: adminId } });
  await prisma.$disconnect();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
