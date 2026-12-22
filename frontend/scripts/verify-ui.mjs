import { dashboardFlow } from "./dashboard-flow.mjs";

const photos = new Set();
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import axe from "axe-core";
import { createServer } from "vite";
import bcrypt from "bcryptjs";
import { app } from "../../backend/src/app.ts";
import { env } from "../../backend/src/config/env.ts";
import { prisma } from "../../backend/src/lib/prisma.ts";
import { assertIsolatedVerificationDatabase } from "../../backend/src/scripts/assert-test-database.ts";

if (env.NODE_ENV === "production") throw new Error("Use a development database.");
assertIsolatedVerificationDatabase(env.DATABASE_URL);
const evidenceDir = fileURLToPath(new URL("../evidence/round07/", import.meta.url));
if (process.env.UI_SCREENSHOTS) mkdirSync(evidenceDir, { recursive: true });
const api = app.listen(0, "127.0.0.1");
const prefix = "ui-" + randomUUID();
const password = randomUUID() + "Aa1!";
const emails = ["donor", "ngo", "delivery-partner", "admin"].map(role => prefix + role + "@example.test");
let browser, vite;
try {
  await once(api, "listening");
  vite = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    server: { host: "127.0.0.1", port: 0, proxy: { "/api": "http://127.0.0.1:" + api.address().port } },
  });
  await vite.listen();
  const url = vite.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.name));
  page.on("requestfailed", request => {
    const reason = request.failure()?.errorText || "request failed";
    // Chromium reports navigation-cancelled requests as failed even when the destination page loads the same asset.
    if (reason !== "net::ERR_ABORTED") errors.push(`${request.method()} ${request.url()}: ${reason}`);
  });
  page.on("console", message => {
    const text = message.text();
    // Expected negative authentication checks deliberately produce browser HTTP 401 console messages.
    if (message.type() === "error" && !/status of 401 \(Unauthorized\)/.test(text)) errors.push(`console: ${text}`);
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const field = name => page.locator('input[name="' + name + '"]');
  async function check(name, width, height) {
    await page.setViewportSize({ width, height });
    await page.locator("main h1").waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " overflow at " + width);
    if (name === "home") {
      const brand = await page.locator("header .brand").boundingBox();
      const actions = await page.locator(".actions").boundingBox();
      assert(brand.x + brand.width < actions.x, "Header collision at " + width);
      assert.equal(await page.locator(".signup").isVisible(), width >= 580);
    }
    if (process.env.UI_SCREENSHOTS) await page.screenshot({ path: evidenceDir + name + width + ".png", timeout: 30000 });
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => (await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    })).violations.map(v => [v.id, v.nodes.map(n => ({ target: n.target, html: n.html, failureSummary: n.failureSummary }))]));
    assert.deepEqual(violations, [], name + " " + width + " " + JSON.stringify(violations));
  }
  // Allow Vite to build dependencies without extending interaction timeouts.
  await page.goto(url, { timeout: 60000 });
  for (const width of [1440,1024,820,768,600,590,580,579,390,320]) await check("home", width, 900);
  await button("Main menu").click();
  await page.locator("#public-nav a:focus").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await button("Main menu").getAttribute("aria-expanded"), "false");
  await page.goto(url + "dashboard/admin");
  await page.waitForURL("**/login");
  await check("login", 390, 844);
  await check("login", 1440, 900);
  await field("email").fill(emails[0]);
  await field("password").fill(password);
  await button("Log in").click();
  await page.getByRole("alert").waitFor();
  await page.getByText("Create an account", { exact: true }).click();
  await check("register", 390, 844);
  await check("register", 1280, 900);
  assert.equal(await page.getByRole("radio").count(), 3);
  await field("password").fill("short");
  assert.equal(await field("password").evaluate(el => el.validity.tooShort), true);
  for (const [i, role] of ["donor", "ngo", "delivery-partner", "admin"].entries()) {
    if (role === "admin") {
      await prisma.user.create({ data: { email: emails[i], displayName: "Test administrator", role: "ADMIN",
        credential: { create: { passwordHash: await bcrypt.hash(password, 12) } } } });
    } else {
      if (i) await page.goto(url + "register");
      await page.locator(".choice").nth(i).click();
      await field("displayName").fill("Test member");
      await field("organizationName").fill("Temporary test organization");
    }
    await field("email").fill(emails[i]);
    await field("password").fill(password);
    await button(i === 3 ? "Log in" : "Create account").click();
    try {
      await page.waitForURL("**/dashboard/" + role, { timeout: 20000 });
    } catch (error) {
      const state = await page.evaluate(() => ({ url: location.href, alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent?.trim()),
        invalid: [...document.querySelectorAll("form input")].filter(node => !node.checkValidity()).map(node => ({name:node.name,validity:node.validity.tooShort?"tooShort":node.validationMessage})),
        submitDisabled: document.querySelector("form button[type=submit]")?.disabled }));
      throw new Error(`Registration/login did not reach ${role}: ${JSON.stringify(state)}`, { cause: error });
    }
    await check("overview", i === 0 ? 390 : 1024, 800);
    const cookie=(await page.context().cookies()).find(c=>c.name==="aaharsetu");
    assert(cookie?.httpOnly && cookie.sameSite==="Strict");
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    await page.reload();
    if (i === 0) {
      await button("Open navigation").click();
      await page.getByRole("dialog", { name: "Workspace navigation" }).waitFor();
      await page.getByRole("navigation", { name: "Workspace navigation" }).waitFor();
      await page.keyboard.press("Escape");
    } else {
      await page.getByRole("navigation", { name: "Workspace navigation" }).waitFor();
    }
    if (i === 0) {
      assert.equal((await page.request.post(url+"api/auth/logout")).status(),403);
      assert.equal((await page.request.get(url+"api/auth/profile",{headers:{"X-AaharSetu":"web","X-Account":randomUUID()}})).status(),401);
      assert.equal((await page.request.get(url+"api/auth/profile",{headers:{"X-AaharSetu":"web","Sec-Fetch-Site":"cross-site"}})).status(),403);
      await page.evaluate(() => {
        history.pushState({}, "", "/dashboard/admin");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      await page.waitForURL("**/dashboard/donor");
      await button("Open navigation").click();
      await page.getByRole("navigation", { name: "Workspace navigation" }).getByRole("link", { name: "Profile", exact: true }).click();
      await check("profile", 390, 844);
      await field("displayName").fill("Updated name");
      await field("phone").fill("1234567890");
      await button("Save personal information").click();
      await page.getByText("Profile saved successfully.").waitFor();
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { email: emails[i] } })).displayName, "Updated name");
      await page.setViewportSize({ width: 1280, height: 900 });
      await check("profile", 1280, 900);
    }
    await page.locator(".workspace-account-menu > summary").click();
    await button("Sign out").click();
    await page.waitForURL("**/login");
    assert(!(await page.context().cookies()).some(c=>c.name==="aaharsetu"));
    assert.equal(await prisma.authSession.count({ where: { user: { email: emails[i] }, revokedAt: null } }), 0);
  }
  await field("email").fill(emails[0]);
  await field("password").fill(password);
  await button("Log in").click();
  await page.waitForURL("**/dashboard/donor");
  await prisma.authSession.updateMany({ where: { user: { email: emails[0] } }, data: { revokedAt: new Date() } });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForURL("**/login");
  assert.deepEqual(errors, []);
  await dashboardFlow(browser,url,emails,password,prisma,photos);
} finally {
  await browser?.close();
  await vite?.close();
  await new Promise((resolve, reject) => api.close(error => error ? reject(error) : resolve()));
  try {
    await prisma.$transaction(async tx => {
      const users = await tx.user.findMany({ where: { email: { in: emails } }, select: { id: true, organizationId: true } });
      const ids = { in: users.map(u=>u.id) };
      const claims = await tx.claim.findMany({where:{userId:ids},select:{id:true}});
      await tx.notification.deleteMany({where:{title:"Delivery requested",body:{in:claims.map(c=>"Claim "+c.id)}}});
      await tx.incident.deleteMany({where:{reporterId:ids}});
      await tx.review.deleteMany({where:{authorId:ids}});
      await tx.inspection.deleteMany({where:{inspectorId:ids}});
      await tx.distribution.deleteMany({where:{recordedById:ids}});
      await tx.delivery.deleteMany({where:{donation:{donorId:ids}}});
      await tx.claim.deleteMany({where:{userId:ids}});
      await tx.foodDonation.deleteMany({where:{donorId:ids}});
      await tx.nGORequirement.deleteMany({where:{organizationId:{in:users.map(u=>u.organizationId).filter(Boolean)}}});
      await tx.user.deleteMany({ where: { id: { in: users.map(u => u.id) } } });
      await tx.organization.deleteMany({ where: { id: { in: users.map(u => u.organizationId).filter(Boolean) } } });
    });
    for(const url of photos) {
      assert.match(url,/^\/api\/photos\/[a-f0-9-]{36}\.webp$/);
      await prisma.donationPhoto.delete({where:{id:url.split("/").pop().slice(0,-5)}});
    }
  } finally { await prisma.$disconnect(); }
}
console.log("PASS responsive layouts, axe WCAG checks, registration, role routing, profile, logout and revoked sessions");
