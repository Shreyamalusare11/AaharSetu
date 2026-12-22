import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";
import bcrypt from "bcryptjs";
import { SMTPServer } from "smtp-server";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import axe from "axe-core";
import { env } from "../src/config/env.ts";
import { prisma } from "../src/lib/prisma.ts";
import { assertIsolatedVerificationDatabase } from "../src/scripts/assert-test-database.ts";

if (env.NODE_ENV === "production") throw new Error("Use a development database.");
assertIsolatedVerificationDatabase(env.DATABASE_URL);
const evidenceDir = fileURLToPath(new URL("../../frontend/evidence/round07/", import.meta.url));
if (process.env.UI_SCREENSHOTS) mkdirSync(evidenceDir, { recursive: true });
const inbox = [];
const smtp = new SMTPServer({
  logger: false,
  disabledCommands: ["AUTH", "STARTTLS"],
  authOptional: true,
  onData(stream, session, cb) {
    let body = "";
    stream.on("data", (chunk) => (body += chunk.toString()));
    stream.on("end", () => {
      const text = body.replace(/=\r?\n/g, "").replaceAll("=3D", "=");
      inbox.push({
        to: session.envelope.rcptTo[0].address,
        token: text.match(/http:\/\/127\.0\.0\.1:5173\/reset-password#token=([\w-]{43})/)?.[1],
      });
      cb();
    });
  },
});
const ids = [];
let api, vite, browser, base;
const secret = () => randomUUID() + "Aa!";
async function post(path, body, status, access) {
  const response = await fetch(base + "/api/auth/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(access && { Authorization: "Bearer " + access }) },
    body: JSON.stringify(body),
  });
  if (status) assert.equal(response.status, status, path);
  return response;
}
async function readMail(email, index) {
  for (let attempt = 0; attempt < 100 && !inbox[index]; attempt++)
    await new Promise((resolve) => setTimeout(resolve, 100));
  const mail = inbox[index];
  assert(mail?.to === email && mail.token?.length === 43, "Missing local recovery email");
  return mail.token;
}
try {
  smtp.listen(0, "127.0.0.1");
  await once(smtp.server, "listening");
  Object.assign(process.env, {
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(smtp.server.address().port),
    SMTP_MODE: "local",
    SMTP_USER: "",
    SMTP_PASSWORD: "",
    SMTP_FROM: "support@example.test",
  });
  env.CLIENT_URL = "http://127.0.0.1:5173";
  const { app } = await import("../src/app.ts");
  api = app.listen(0, "127.0.0.1");
  await once(api, "listening");
  base = "http://127.0.0.1:" + api.address().port;
  const absent = randomUUID() + "@example.test";
  const forgot = "forgot-password",
    reset = "reset-password",
    change = "change-password";
  const generic = await (await post(forgot, { email: absent }, 202)).text();
  await post(forgot, { email: "invalid" }, 400);
  await post(reset, { token: secret(), newPassword: secret() }, 400);
  await post(change, { currentPassword: secret(), newPassword: secret() }, 401);
  for (const role of ["DONOR", "NGO", "DELIVERY_PARTNER", "ADMIN"]) {
    const email = randomUUID() + "@example.test";
    const password = secret(),
      newPassword = secret(),
      finalPassword = secret();
    const user = await prisma.user.create({
      data: {
        email,
        displayName: "Recovery test",
        role,
        credential: { create: { passwordHash: await bcrypt.hash(password, 12) } },
      },
    });
    ids.push(user.id);
    const login = async (password) =>
      (await (await post("login", { email, password }, 200)).json()).accessToken;
    const access = await login(password);
    async function send() {
      const index = inbox.length;
      const response = await post(forgot, { email }, 202);
      assert((await response.text()) === generic, "Recovery response disclosed account state");
      const token = await readMail(email, index);
      const cred = await prisma.credential.findUniqueOrThrow({ where: { userId: user.id } });
      assert(cred.resetHash === createHash("sha256").update(token).digest("hex"));
      return token;
    }
    if (role === "DONOR") {
      const expired = await send();
      await prisma.credential.update({ where: { userId: user.id }, data: { resetExpiresAt: new Date(0) } });
      await post(reset, { token: expired, newPassword }, 400);
    }
    const token = await send();
    if (role === "DONOR") await post(reset, { token, newPassword: "short" }, 400);
    if (role === "NGO") await post(reset, { token, newPassword: "é".repeat(40) }, 400);
    if (role === "DONOR") {
      const results = await Promise.all([1, 2].map(() => post(reset, { token, newPassword })));
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
    } else await post(reset, { token, newPassword }, 200);
    await post(reset, { token, newPassword: secret() }, 400);
    await post("logout", {}, 401, access);
    const next = await login(newPassword);
    await post(change, { currentPassword: password, newPassword: finalPassword }, 400, next);
    const previousLink = role === "NGO" ? await send() : null;
    await post(change, { currentPassword: newPassword, newPassword: finalPassword }, 200, next);
    if (previousLink) await post(reset, { token: previousLink, newPassword: secret() }, 400);
    await post("logout", {}, 401, next);
    const cred = await prisma.credential.findUniqueOrThrow({ where: { userId: user.id } });
    assert(
      !cred.resetHash && !cred.resetExpiresAt && (await bcrypt.compare(finalPassword, cred.passwordHash)),
    );
    assert.equal(await prisma.authSession.count({ where: { userId: user.id, revokedAt: null } }), 0);
    console.log("PASS", role, "recovery, single use, password change and revocation");
  }
  await post(forgot, { email: absent }, 202);
  await post(forgot, { email: absent }, 202);
  await post(forgot, { email: absent }, 429);
  assert(!inbox.some((mail) => mail.to === absent));

  vite = await createServer({
    root: fileURLToPath(new URL("../../frontend/", import.meta.url)),
    server: { host: "127.0.0.1", port: 0, proxy: { "/api": base } },
  });
  await vite.listen();
  const url = vite.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
  const page = await browser.newPage({ viewport: { width: 360, height: 820 } });
  page.setDefaultTimeout(12000);
  const fill = (name, value) => page.locator('input[name="' + name + '"]').fill(value);
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  async function check(name) {
    await page.evaluate(() => document.fonts.ready);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.UI_SCREENSHOTS) await page.screenshot({ path: evidenceDir + `password-${name}.png` });
    await page.addScriptTag({ content: axe.source });
    const issues = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
        })
      ).violations.map((v) => v.id),
    );
    assert.deepEqual(issues, []);
  }
  const user = await prisma.user.findUniqueOrThrow({ where: { id: ids[3] } });
  // The first navigation includes Vite's cold dependency build on Windows.
  await page.goto(url + "login", { timeout: 60000 });
  if (process.env.UI_SCREENSHOTS) await page.screenshot({ path: evidenceDir + "password-login.png" });
  await page.getByText("Forgot password?", { exact: true }).click();
  await fill("email", user.email);
  await check("forgot-password");
  const index = inbox.length;
  await click("Send reset link");
  const token = await readMail(user.email, index);
  await page.goto(url + "reset-password#token=" + token).catch(() => {
    throw new Error("Reset navigation failed");
  });
  const replacement = secret();
  await fill("newPassword", replacement);
  await fill("confirmPassword", replacement);
  assert(!page.url().includes("#"));
  await check("reset-password");
  await click("Reset password");
  await fill("email", user.email);
  await fill("password", replacement);
  await click("Log in");
  await page.getByRole("button", { name: "Open navigation", exact: true }).click();
  const navigationDrawer = page.getByRole("dialog", { name: "Workspace navigation" });
  await navigationDrawer.waitFor({ state: "visible" });
  const profileLink = navigationDrawer.getByRole("link", { name: "Profile", exact: true });
  await profileLink.waitFor({ state: "visible" });
  await profileLink.click();
  await fill("currentPassword", replacement);
  const changed = secret();
  await fill("newPassword", changed);
  await fill("confirmPassword", changed);
  await check("profile-security");
  await click("Change password");
  await page.waitForURL("**/login");
  assert(!(await page.context().cookies()).some((c) => c.name === "aaharsetu"));
  await post("login", { email: user.email, password: replacement }, 401);
  console.log(
    "PASS email privacy, throttling, expiry, concurrent consumption, browser recovery and settings",
  );
} finally {
  await browser?.close();
  await vite?.close();
  if (api) await new Promise((resolve) => api.close(resolve));
  await new Promise((resolve) => smtp.close(resolve));
  try {
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  } finally {
    await prisma.$disconnect();
  }
}
