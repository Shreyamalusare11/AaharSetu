import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { chromium } from "playwright-core";

// Never connect this static smoke test to an actual deployment.
Object.assign(process.env, {
  NODE_ENV: "production",
  SMTP_HOST: "",
  CLIENT_URL: "https://example.test",
  JWT_SECRET: randomBytes(48).toString("hex"),
  DATABASE_URL: "postgresql://localhost:1/smoke",
  TRUST_PROXY_HOPS: "0",
});
const { app } = await import("../../backend/dist/app.js");
const server = app.listen(0, "127.0.0.1");
let browser;
try {
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  for (const path of ["/forgot-password", "/reset-password"])
    assert.equal((await fetch(base + path)).status, 200);
  const disabled = await fetch(base + "/api/auth/forgot-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "disabled@example.test" }),
  });
  assert.equal(disabled.status, 503);
  const deep = await fetch(base + "/dashboard/admin");
  assert.equal(deep.status, 200);
  assert.match(deep.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal((await fetch(base + "/api/missing")).status, 404);
  assert.equal(
    (await fetch(base + "/api/auth/session", { headers: { Origin: "https://other.test" } })).status,
    403,
  );
  const dashboardImages = [
    "/images/workspace/donor-indian-meal.webp",
    "/images/workspace/ngo-community-meal.webp",
    "/images/workspace/delivery-operations.webp",
    "/images/workspace/admin-food-rescue.webp",
  ];
  for (const path of dashboardImages) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path + " must be served by the production app");
    assert.match(response.headers.get("content-type") || "", /image\/webp/);
    assert((await response.arrayBuffer()).byteLength > 10000, path + " must contain image data");
  }
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.name));
  await page.goto(base + "/");
  const decodedImages = await page.evaluate(async (paths) => Promise.all(paths.map(async (path) => {
    const image = new Image();
    image.src = path;
    await image.decode();
    return { path, width: image.naturalWidth, height: image.naturalHeight };
  })), dashboardImages);
  assert(decodedImages.every((image) => image.width > 0 && image.height > 0), "dashboard photos must decode in Chromium");
  await page.locator("main h1").waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const manifest = await (await fetch(base + "/manifest.webmanifest")).json();
  for (const icon of manifest.icons) assert.equal((await fetch(base + icon.src)).status, 200);
  await page.goto(base + "/profile");
  await page.waitForURL("**/login");
  await page.context().setOffline(true);
  await page.goto(base + "/dashboard/ngo");
  await page.getByText("AaharSetu is offline").waitFor();
  const stored = await page.evaluate(async () =>
    Promise.all(
      (await caches.keys()).map(async (key) =>
        (await (await caches.open(key)).keys()).map((r) => new URL(r.url).pathname),
      ),
    ),
  );
  assert.deepEqual(stored.flat(), ["/offline.html"]);
  assert.deepEqual(errors, []);
  console.log(
    "PASS production origin checks, security headers, SPA routing, manifest icons, service worker and offline cache isolation",
  );
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
}
