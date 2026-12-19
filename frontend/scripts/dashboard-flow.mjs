import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import axe from "axe-core";

export async function dashboardFlow(browser, url, emails, password, prisma, photos) {
  const users = await prisma.user.findMany({ where: { email: { in: emails.slice(0, 2) } } });
  await prisma.organization.updateMany({
    where: { id: { in: users.map((u) => u.organizationId) } },
    data: { status: "VERIFIED" },
  });
  const errors = [];
  const btn = (p, name) => p.getByRole("button", { name, exact: true });
  const nav = (p, name) => p.getByRole("link", { name, exact: true }).click();
  const input = (p, name) => p.locator('[name="' + name + '"]');
  async function check(p, name) {
    await p.evaluate(() => document.fonts.ready);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " overflow");
    if (process.env.UI_SCREENSHOTS) await p.screenshot({ path: "frontend/dist/" + name + ".png" });
    await p.addScriptTag({ content: axe.source });
    const issues = await p.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
        })
      ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
    );
    assert.deepEqual(issues, [], name + JSON.stringify(issues));
  }
  async function login(i, width) {
    const p = await browser.newPage({ viewport: { width, height: 900 } });
    p.setDefaultTimeout(12000);
    p.on("pageerror", (e) => errors.push(e.name));
    p.on("dialog", (dialog) => dialog.accept());
    p.on("response", (response) => {
      if (response.url().endsWith("/api/photos") && response.status() === 201)
        photos.add(response.headers().location);
      if (
        response.status() >= 400 &&
        response.url().includes("/api/") &&
        !(response.status() === 409 && response.url().endsWith("/claims"))
      )
        errors.push(response.status());
    });
    await p.goto(url + "login");
    await input(p, "email").fill(emails[i]);
    await input(p, "password").fill(password);
    await btn(p, "Log in").click();
    if (i === 3) await p.getByText("Network impact").waitFor();
    else await p.getByText("Verified", { exact: true }).waitFor();
    return p;
  }
  const donor = await login(0, 1280);
  const ngo = await login(1, 390);
  const time = (offset) => {
    const d = new Date(Date.now() + offset * 60000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  async function fill(p, fields) {
    for (const [name, value] of Object.entries(fields)) await input(p, name).fill(value);
  }
  const title = "Community lunch " + Date.now();
  const coords = { latitude: "18.512", longitude: "73.84" };
  await check(donor, "donor");
  await nav(donor, "New donation");
  await fill(donor, {
    title,
    quantity: "20",
    preparedAt: time(-30),
    consumptionDeadline: time(120),
    storageDetails: "Test container",
    pickupAddress: "Temporary test kitchen",
    ...coords,
  });
  await input(donor, "dietClassification").selectOption("VEGETARIAN");
  await input(donor, "photos").setInputFiles(
    fileURLToPath(new URL("../public/rescue.webp", import.meta.url)),
  );
  await input(donor, "safety").check();
  await input(donor, "declare").check();
  await check(donor, "publish");
  await btn(donor, "Publish donation").click();
  await donor.getByText(title, { exact: true }).waitFor();
  assert(
    await donor.locator(".photos img").evaluate(async (img) => {
      await img.decode();
      return img.naturalWidth > 0;
    }),
  );
  await donor.setViewportSize({ width: 820, height: 900 });
  await check(donor, "listing");
  await nav(ngo, "New requirement");
  await fill(ngo, { title: "Lunch portions", quantity: "10", ...coords });
  await ngo.setViewportSize({ width: 320, height: 860 });
  await check(ngo, "requirement");
  await ngo.setViewportSize({ width: 390, height: 900 });
  await btn(ngo, "Save requirement").click();
  await btn(ngo, "Edit").click();
  await input(ngo, "quantity").fill("12");
  await btn(ngo, "Save requirement").click();
  await btn(ngo, "Find food").click();
  await ngo.getByLabel("Search radius").selectOption("1");
  await ngo.getByLabel("Category").selectOption("PREPARED_MEALS");
  const listing = ngo.locator("article").filter({ hasText: title });
  await listing.waitFor();
  await listing.getByLabel("Claim quantity").fill("7");
  await check(ngo, "discovery");
  // A second writer reduces capacity after the browser has chosen a quantity.
  await ngo.route(
    "**/api/claims",
    async (route) => {
      const claim = route.request();
      const update = await ngo.request.patch(url + "api/requirements/" + claim.postDataJSON().requirementId, {
        headers: { "X-AaharSetu": "web", "X-Account": await claim.headerValue("X-Account") },
        data: { quantity: 8 },
      });
      assert.equal(update.status(), 200);
      await route.continue();
    },
    { times: 1 },
  );
  await listing.getByLabel("Claim quantity").fill("10");
  await btn(listing, "Claim food").click();
  await ngo.getByRole("alert").filter({ hasText: "being refreshed" }).waitFor();
  await listing.getByText(/Up to 8 /).waitFor();
  await listing.getByLabel("Claim quantity").fill("7");
  await btn(listing, "Claim food").click();
  await btn(ngo, "Self-pickup").click();
  await input(ngo, "physical").check();
  await input(ngo, "notes").fill("Temporary inspection fixture");
  await input(ngo, "outcome").selectOption("APPROVED");
  await btn(ngo, "Record inspection").click();
  await nav(donor, "Pickups");
  await btn(donor, "Issue pickup code").click();
  const qr = donor.getByAltText("Single-use handover QR code");
  await qr.waitFor();
  const png = Buffer.from((await qr.getAttribute("src")).split(",")[1], "base64");
  await ngo
    .locator("input[type=file]")
    .setInputFiles({ name: "code.png", mimeType: "image/png", buffer: png });
  await ngo.waitForFunction(() => document.querySelector("input[inputmode=numeric]")?.value.length === 8);
  await btn(ngo, "Confirm pickup").click();
  await btn(ngo, "Confirm distribution").click();
  await nav(ngo, "History");
  await ngo.getByText("Distributed", { exact: true }).waitFor();
  await ngo.getByLabel(/^Rate /).selectOption("5");
  await btn(ngo, "Submit rating").click();
  await ngo.getByText(/You rated/).waitFor();
  await check(ngo, "history");
  await nav(donor, "Overview");
  await donor.locator(".totals div:last-child strong").getByText("7", { exact: true }).waitFor();
  await donor.getByRole("link", { name: /Notifications/ }).click();
  await btn(donor, "Mark as read").first().click();
  await nav(donor, "Donations");
  await donor.getByText(/13 available/).waitFor();
  assert.equal(
    await prisma.distribution.count({
      where: { recordedBy: { email: emails[1] }, status: "COMPLETED", quantity: 7 },
    }),
    1,
  );
  const admin = await login(3, 1280);
  await check(admin, "admin");
  const driverUser = await prisma.user.findUniqueOrThrow({ where: { email: emails[2] } });
  await prisma.organization.update({
    where: { id: driverUser.organizationId },
    data: { name: "Transport " + title },
  });
  await nav(admin, "Organizations");
  const org = admin.locator("article").filter({ hasText: "Transport " + title });
  await org.getByText("Review credentials").click();
  await org.getByLabel("Registration reference").fill(driverUser.organizationId);
  await org.getByLabel("Review notes").fill("Checked test credentials");
  await org.getByLabel("Decision").selectOption("VERIFIED");
  await btn(org, "Save review").click();
  await org.getByText("Verified", { exact: true }).waitFor();
  const driver = await login(2, 390);
  await check(driver, "partner");
  await nav(ngo, "Requirements");
  await btn(ngo, "New requirement").click();
  await fill(ngo, { title: "Transport request", quantity: "3", ...coords });
  await btn(ngo, "Save requirement").click();
  await btn(ngo.locator("article").filter({ hasText: "Transport request" }), "Find food").click();
  await btn(listing, "Claim food").click();
  await btn(ngo, "Request delivery").click();
  await ngo.getByText("Delivery requested", { exact: true }).waitFor();
  await nav(admin, "Assignments");
  const job = admin.locator("article").filter({ hasText: title }).filter({ hasText: "Requested" });
  await job.getByLabel("Delivery partner").selectOption(driverUser.id);
  await btn(job, "Assign partner").click();
  await nav(driver, "Deliveries");
  await btn(driver, "Show route coordinates").click();
  await driver.getByRole("link", { name: /Destination/ }).waitFor();
  await input(driver, "physical").check();
  await input(driver, "notes").fill("Checked packaging in person");
  await input(driver, "outcome").selectOption("APPROVED");
  await btn(driver, "Record inspection").click();
  await nav(donor, "Pickups");
  await btn(donor, "Issue pickup code").click();
  const readCode = async (p) => p.locator(".notice strong").innerText();
  await driver.getByLabel("Pickup code").fill(await readCode(donor));
  await btn(driver, "Confirm pickup").click();
  await btn(driver, "Start transit").click();
  await btn(ngo, "Issue delivery code").click();
  await driver.getByLabel("Delivery code").fill(await readCode(ngo));
  await btn(driver, "Confirm delivery").click();
  await btn(ngo, "Confirm distribution").click();
  await ngo.getByText(/No pending pickups/).waitFor();
  await nav(driver, "History");
  await driver
    .getByLabel(/^Rate /)
    .first()
    .selectOption("4");
  await btn(driver, "Submit rating").first().click();
  await driver.getByText(/You rated/).waitFor();
  await check(driver, "deliveryHistory");
  await driver.close();
  await admin.close();
  console.log("PASS admin review, assignment, route, driver inspection, two OTPs, distribution and rating");
  assert.deepEqual(errors, []);
  await donor.close();
  await ngo.close();
  console.log(
    "PASS donor upload, nearby matching, partial claim, inspection, QR pickup, distribution, review, impact and inbox",
  );
}
