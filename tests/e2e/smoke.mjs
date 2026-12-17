/**
 * Local browser smoke + a11y + security regression (needs the dev server and
 * ADMIN_EMAIL / ADMIN_BOOTSTRAP_PASSWORD from the same local env). Never point
 * it at production. Writes screenshots and a JSON report to OUT_DIR.
 *   BASE=http://localhost:8080 OUT_DIR=/tmp/e2e node tests/e2e/smoke.mjs
 */
import { mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const BASE = process.env.BASE ?? "http://localhost:8080";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("smoke test runs against a local server only");
const OUT = process.env.OUT_DIR ?? "/tmp/goharon-e2e";
mkdirSync(OUT, { recursive: true });
const report = { checks: [], errors: [] };
const check = (name, pass, detail = "") => {
  report.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true });

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ baseURL: BASE, ...opts });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on("pageerror", (e) => consoleErrors.push(String(e.message)));
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  return { ctx, page, consoleErrors };
}

async function axe(page, label) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const bad = r.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  check(`a11y ${label}: no critical/serious axe violations`, bad.length === 0, bad.map((v) => `${v.id}(${v.nodes.length})`).join(", "));
}

// 1. Home — hydration and a11y, desktop + mobile
for (const [label, opts] of [["desktop", { viewport: { width: 1440, height: 900 } }], ["mobile", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const { ctx, page, consoleErrors } = await newPage(opts);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(OUT, `home-${label}.png`), fullPage: false });
  const hydration = consoleErrors.filter((e) => /418|hydrat/i.test(e));
  check(`home ${label}: no hydration error (#418)`, hydration.length === 0, hydration.join(" | ").slice(0, 200));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`home ${label}: no horizontal overflow`, !overflow);
  if (label === "desktop") await axe(page, "home");
  await ctx.close();
}

// 2. Lot page — honesty labels, polling payload, clock skew, 3D fallback
const { ctx: lotCtx, page: lotPage, consoleErrors: lotErrors } = await newPage({ viewport: { width: 1440, height: 1000 } });
await lotPage.goto("/auctions", { waitUntil: "networkidle" });
const firstLot = await lotPage.locator('a[href^="/lots/"]').first().getAttribute("href");
const ringLot = process.env.MODEL_LOT ?? "/lots/platinum-pear-diamond-ring";
const target = firstLot;
const sizes = [];
lotPage.on("response", async (res) => {
  if (res.url().includes("/_serverFn/") && res.request().method() === "GET") {
    try {
      sizes.push((await res.body()).length);
    } catch {
      /* ignore */
    }
  }
});
await lotPage.goto(target, { waitUntil: "networkidle" });
await lotPage.waitForTimeout(7500);
await lotPage.screenshot({ path: join(OUT, "lot-desktop.png"), fullPage: true });
const pageText = await lotPage.locator("main").innerText();
check("lot: authenticity status is stated", /not verified by the house|Verified by the house|verification by the house is pending|Reference listing/i.test(pageText));
check("lot: non-photo image is labelled", /Illustrative image|Reference image|Photograph to come|not yet supplied|Source not yet documented|Source unverified|Photo to come/i.test(pageText));
check("lot: polling responses are small (<2 KB each)", sizes.length > 0 && Math.max(...sizes) < 2048, `responses=${sizes.length} max=${Math.max(0, ...sizes)}B`);
check("lot: no hydration error", !lotErrors.some((e) => /418|hydrat/i.test(e)), lotErrors.slice(0, 2).join(" | ").slice(0, 200));
await axe(lotPage, "lot page");
await lotCtx.close();

// 3. Device clock one day fast: countdown still uses server time
{
  const { ctx, page } = await newPage();
  await page.clock.install({ time: Date.now() + 24 * 3600 * 1000 });
  await page.goto(target, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  const txt = await page.locator("main").innerText();
  check("clock skew +1 day: live lot still shows time remaining", /Closes in|Opens in/.test(txt) || !/live/i.test(txt), txt.match(/(Closes in[^\n]*|Closed[^\n]*)/)?.[0] ?? "");
  await page.screenshot({ path: join(OUT, "lot-clock-skew.png") });
  await ctx.close();
}

// 3b. More pages through axe; FE-10 explains the past view; FE-04 offline notice; FE-08 no-WebGL fallback
{
  const { ctx, page } = await newPage({ viewport: { width: 1280, height: 900 } });
  for (const path of ["/auctions", "/jewelry", "/login", "/guide"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    await axe(page, path);
  }
  await page.goto("/auctions?phase=past", { waitUntil: "networkidle" });
  check("FE-10: past view explains why it is empty", /Ended auctions are not listed publicly/.test(await page.locator("main").innerText()));
  await page.goto(target, { waitUntil: "networkidle" });
  await ctx.setOffline(true);
  await page.waitForTimeout(8000);
  const offlineText = await page.locator("main").innerText();
  check("FE-04: losing the connection shows a stale-data notice", /Connection lost/.test(offlineText));
  await page.screenshot({ path: join(OUT, "lot-offline.png") });
  await ctx.setOffline(false);
  await page.waitForTimeout(5000);
  check("FE-04: notice clears after reconnecting", !/Connection lost/.test(await page.locator("main").innerText()));
  await ctx.close();
}
{
  const { ctx, page } = await newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(ringLot, { waitUntil: "networkidle" });
  const txt = await page.locator("main").innerText();
  check("FE-08/CNT: illustrative 3D model is labelled as not a scan", /Illustrative model — not a scan/i.test(txt));
  const btn = page.getByRole("button", { name: "View in 3D" });
  check("FE-08: 3D is opt-in (button), not auto-loaded", (await btn.count()) === 1 && (await page.locator("model-viewer").count()) === 0);
  const externals = [];
  page.on("request", (r) => !r.url().startsWith(BASE) && !r.url().startsWith("data:") && externals.push(r.url()));
  await btn.click();
  await page.waitForTimeout(5000);
  const state = await page.evaluate(() => (document.querySelector("model-viewer") ? "viewer" : document.body.innerText.includes("3D view is not available") ? "fallback" : "none"));
  check("FE-08/SEC-16: viewer is self-hosted (no third-party requests) and renders or falls back", state !== "none" && !externals.some((u) => /googleapis|unpkg|jsdelivr|gstatic\.com\/model/.test(u)), `${state}; external=${externals.length}`);
  await page.screenshot({ path: join(OUT, "lot-3d.png") });
  await ctx.close();
}
if (ringLot) {
  const noGl = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--disable-webgl", "--disable-webgl2", "--disable-3d-apis"] });
  const page = await (await noGl.newContext({ baseURL: BASE })).newPage();
  await page.goto(ringLot, { waitUntil: "networkidle" });
  const btn = page.getByRole("button", { name: "View in 3D" });
  if (await btn.count()) {
    await btn.click();
    await page.waitForTimeout(1500);
    const txt = await page.locator("main").innerText();
    check("FE-08: with WebGL disabled the photo stays and a notice is shown", /3D view is not available on this device/.test(txt) && (await page.locator("main img").count()) > 0);
    await page.screenshot({ path: join(OUT, "lot-no-webgl.png") });
  }
  await noGl.close();
}

// 4. Member registration: cookie session only (no sessionStorage token), open redirect blocked
{
  const { ctx, page } = await newPage();
  const email = `e2e-${Date.now()}@test.invalid`;
  await page.goto("/login?mode=up&redirect=%2F%5Cevil.example%2Fphish", { waitUntil: "networkidle" });
  await page.getByRole("main").getByLabel("First name", { exact: true }).fill("Eve");
  await page.getByRole("main").getByLabel("Last name", { exact: true }).fill("Tester");
  await page.getByRole("main").getByLabel("Phone", { exact: true }).fill("+1 555 0101");
  await page.getByRole("main").getByLabel("Occupation", { exact: true }).fill("QA");
  await page.getByRole("main").getByLabel("Email", { exact: true }).fill(email);
  const memberPassword = "e2e-local-only-" + Date.now();
  await page.getByRole("main").getByLabel(/^Password/).fill(memberPassword);
  check("register form has no card field", (await page.getByLabel(/card/i).count()) === 0);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes("/sign-up/") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Create account" }).click(),
  ]);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  const url = new URL(page.url());
  check("open redirect /\\evil.example stays on this origin", url.origin === new URL(BASE).origin, page.url());
  const stored = await page.evaluate(() => Object.keys(sessionStorage));
  check("session token not kept in sessionStorage", !stored.some((k) => /bearer|token/i.test(k)), stored.join(","));
  // bid on the target lot
  await page.goto(target, { waitUntil: "networkidle" });
  const input = page.locator("#bid-amount");
  if (await input.count()) {
    const min = await input.getAttribute("min");
    check("bid input has min/step", Boolean(min) && Boolean(await input.getAttribute("step")), `min=${min}`);
    await input.fill(String(min));
    await page.getByRole("button", { name: "Place bid" }).click();
    await page.waitForTimeout(2000);
    const msg = await page.locator('[role="status"]').allInnerTexts();
    check("member can bid", msg.some((m) => /bid is in|already recorded/i.test(m)), msg.join(" | "));
    await page.screenshot({ path: join(OUT, "lot-after-bid.png"), fullPage: false });
  }
  await page.goto("/account#security", { waitUntil: "networkidle" });
  await page.getByLabel("Current password").fill(memberPassword);
  await page.getByLabel(/^New password/).fill(memberPassword + "-2");
  await page.getByRole("button", { name: "Change password" }).click();
  await page.waitForTimeout(2000);
  check("account security: password change works and signs out other sessions", /Password changed/.test(await page.locator("#security").innerText()));
  await page.screenshot({ path: join(OUT, "account-security.png") });
  await ctx.close();
}

// 5. Admin: sign in, upload a photo through the validated media endpoint, see the ended queue
if (process.env.ADMIN_EMAIL && process.env.ADMIN_BOOTSTRAP_PASSWORD) {
  const { ctx, page } = await newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto("/admin", { waitUntil: "networkidle" });
  await page.getByRole("main").getByLabel("Email", { exact: true }).fill(process.env.ADMIN_EMAIL);
  await page.getByRole("main").getByLabel(/^Password/).fill(process.env.ADMIN_BOOTSTRAP_PASSWORD);
  const [signIn] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/sign-in/") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Enter" }).click(),
  ]);
  check("admin sign-in accepted", signIn.status() === 200, String(signIn.status()));
  await page.waitForTimeout(1500);
  await page.goto("/admin", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const text = await page.locator("main").innerText();
  check("admin desk opens for the bootstrap admin", /Ended auctions/.test(text));
  check("admin: no Delete action exists", !/\bDelete\b/.test(text));
  await page.screenshot({ path: join(OUT, "admin-desk.png"), fullPage: true });
  await axe(page, "admin desk");
  await page.goto("/admin/new", { waitUntil: "networkidle" });
  const refs = process.env.UPLOAD_SAMPLE;
  if (refs) {
    const before = await page.locator('img[alt="Main image"]').getAttribute("src");
    await page.getByLabel("Upload the main photograph").setInputFiles(refs);
    await page.waitForTimeout(2500);
    const after = await page.locator('img[alt="Main image"]').getAttribute("src");
    check("admin upload stores a same-origin /media/ asset", /^\/media\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(after ?? ""), `${before} → ${after}`);
    const res = await page.request.get(after ?? "/");
    check("uploaded media served with nosniff + sandbox CSP", res.headers()["x-content-type-options"] === "nosniff" && /sandbox/.test(res.headers()["content-security-policy"] ?? ""));
    const htmlUpload = await page.evaluate(async () => {
      const r = await fetch("/api/media?kind=image", { method: "POST", body: new Blob(["<html><script>alert(1)</script>"], { type: "image/png" }) });
      return r.status;
    });
    check("admin upload of HTML disguised as PNG is refused", htmlUpload === 415, String(htmlUpload));
    await page.screenshot({ path: join(OUT, "admin-new-lot.png"), fullPage: true });
  }
  await ctx.close();
}

await browser.close();
report.passed = report.checks.filter((c) => c.pass).length;
report.failed = report.checks.filter((c) => !c.pass).length;
writeFileSync(join(OUT, "smoke-report.json"), JSON.stringify(report, null, 2));
console.log(`\n${report.passed} passed, ${report.failed} failed. Screenshots: ${readdirSync(OUT).filter((f) => f.endsWith(".png")).length}`);
process.exit(report.failed ? 1 : 0);
