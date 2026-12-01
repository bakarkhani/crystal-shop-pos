import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import { chromium } from "playwright-core";

const base = "http://127.0.0.1:3000";
const mailpit = "http://127.0.0.1:56424";
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const credentials = JSON.parse((await fs.readFile("C:\\projects\\crystal-pos-db-integration\\.local-test-credentials.json", "utf8")).replace(/^\uFEFF/, ""));
const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
const employee = { email: `browser-staff-${suffix}@local.invalid`, name: `Browser Staff ${suffix.slice(0, 6)}`, password: `${crypto.randomBytes(18).toString("base64")}Aa1!` };
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const consoleErrors = [];
const httpErrors = [];
let currentStep = "startup";

function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push(`${label}/${currentStep}: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(`${label}/${currentStep}: ${message.text()}`); });
  page.on("response", (response) => { if (response.status() >= 400) httpErrors.push(`${label}: ${response.status()} ${response.url()}`); });
}

async function login(page, email, password) {
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await Promise.all([page.waitForURL(`${base}/pos`, { timeout: 15_000 }), page.getByRole("button", { name: "Sign in" }).click()]);
}

async function mailFor(email, after = 0) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const payload = await (await fetch(`${mailpit}/api/v1/messages`)).json();
    const matches = (payload.messages || []).filter((message) => JSON.stringify(message.To || []).toLowerCase().includes(email.toLowerCase()));
    if (matches.length > after) return { count: matches.length, message: matches[0] };
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Mailpit did not receive expected local message for ${email}`);
}

function actionLink(html) {
  const match = String(html || "").match(/href="([^"]*\/auth\/v1\/verify[^"]*)"/i);
  if (!match) throw new Error("Mailpit invitation did not contain an Auth verification link");
  return match[1].replaceAll("&amp;", "&");
}

const ownerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
let employeeContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const owner = await ownerContext.newPage();
let employeePage = await employeeContext.newPage();
watch(owner, "owner"); watch(employeePage, "employee");

try {
  currentStep = "owner-login";
  await login(owner, credentials.ownerEmail, credentials.ownerPassword);
  await owner.goto(`${base}/staff`, { waitUntil: "domcontentloaded" });
  await owner.getByRole("heading", { name: "Invite employee" }).waitFor();

  await owner.getByRole("button", { name: "Invite employee" }).click();
  assert.equal(await owner.locator("#staff-name").evaluate((element) => element.validationMessage.length > 0), true, "empty invitation form must fail browser validation");
  await owner.locator("#staff-name").focus();
  await owner.keyboard.press("Tab");
  assert.equal(await owner.evaluate(() => document.activeElement?.id), "staff-email", "keyboard order must reach email after display name");

  await owner.locator("#staff-name").fill(employee.name);
  await owner.locator("#staff-email").fill(employee.email);
  let delayed = true;
  await owner.route("**/api/staff/invite", async (route) => { if (delayed) { delayed = false; await new Promise((resolve) => setTimeout(resolve, 700)); } await route.continue(); });
  await owner.getByRole("button", { name: "Invite employee" }).click();
  await owner.getByRole("button", { name: "Please wait…" }).waitFor();
  assert.equal(await owner.getByRole("button", { name: "Please wait…" }).isDisabled(), true, "invitation submit must disable while pending");
  await owner.getByText("Invitation prepared.", { exact: false }).waitFor({ timeout: 15_000 });
  await owner.unroute("**/api/staff/invite");

  currentStep = "employee-onboarding";
  const firstMail = await mailFor(employee.email);
  const message = await (await fetch(`${mailpit}/api/v1/message/${firstMail.message.ID}`)).json();
  await employeePage.goto(actionLink(message.HTML), { waitUntil: "domcontentloaded" });
  await employeePage.getByRole("heading", { name: "Set a new password" }).waitFor({ timeout: 15_000 });
  await employeePage.locator("#password").fill(employee.password);
  await employeePage.getByRole("button", { name: "Set new password" }).click();
  await employeePage.getByText("Password updated. Sign in with the new password.").waitFor({ timeout: 10_000 });
  assert.equal(employeePage.url(), `${base}/login`, "password setup must end at a fresh login screen");
  assert.equal(new URL(employeePage.url()).hash, "", "password setup must remove Auth tokens from the URL");
  await login(employeePage, employee.email, employee.password);

  currentStep = "cashier-owner-denial";
  await employeePage.goto(`${base}/staff`, { waitUntil: "domcontentloaded" });
  await employeePage.getByText("Owner only").waitFor({ timeout: 10_000 });
  assert.equal(await employeePage.locator("#staff-name").count(), 0, "cashier must not receive owner staff controls");

  currentStep = "deactivation";
  await owner.goto(`${base}/staff`, { waitUntil: "domcontentloaded" });
  owner.on("dialog", async (dialog) => { await dialog.accept(dialog.type() === "prompt" ? "Browser staff acceptance" : undefined); });
  let card = owner.locator(".card.item-row").filter({ hasText: employee.name }).first();
  await card.getByRole("button", { name: "Deactivate" }).click();
  await owner.getByText("Saved.").waitFor({ timeout: 10_000 });
  await card.getByText("Deactivated").waitFor();

  await employeePage.reload({ waitUntil: "domcontentloaded" });
  await employeePage.getByText(/No access|Staff Login/).waitFor({ timeout: 10_000 });
  await employeePage.getByRole("button", { name: "Sign out" }).click();
  await employeePage.waitForURL(`${base}/login`, { timeout: 10_000 });
  await employeePage.locator("#email").fill(employee.email);
  await employeePage.locator("#password").fill(employee.password);
  const deniedProfile = employeePage.waitForResponse((response) => response.url() === `${base}/api/auth/profile` && response.status() === 403, { timeout: 10_000 });
  await employeePage.getByRole("button", { name: "Sign in" }).click();
  await deniedProfile;
  await employeePage.waitForTimeout(500);
  assert.equal(await employeePage.getByRole("button", { name: "Complete Sale" }).count(), 0, "deactivated employee must not receive operational POS controls");

  currentStep = "reactivation";
  card = owner.locator(".card.item-row").filter({ hasText: employee.name }).first();
  await card.getByRole("button", { name: "Reactivate" }).click();
  await owner.getByText("Saved.").waitFor({ timeout: 10_000 });
  await card.getByText("Active").waitFor();
  await employeeContext.close();
  employeeContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  employeePage = await employeeContext.newPage();
  watch(employeePage, "employee-reactivated");
  await login(employeePage, employee.email, employee.password);

  currentStep = "resend-and-duplicate";
  await owner.locator("#staff-name").fill(employee.name);
  await owner.locator("#staff-email").fill(employee.email);
  await owner.getByRole("checkbox", { name: /Resend password setup/ }).check();
  await owner.getByRole("button", { name: "Invite employee" }).click();
  await owner.getByText("Invitation prepared.", { exact: false }).waitFor({ timeout: 15_000 });
  await mailFor(employee.email, firstMail.count);

  await owner.getByRole("checkbox", { name: /Resend password setup/ }).uncheck();
  await owner.locator("#staff-name").fill(employee.name);
  await owner.locator("#staff-email").fill(employee.email);
  await owner.getByRole("button", { name: "Invite employee" }).click();
  await owner.getByText("already active", { exact: false }).waitFor({ timeout: 10_000 });
  assert.equal(await owner.locator(".card.item-row").filter({ hasText: employee.name }).count(), 1, "duplicate invitation must not create duplicate membership");

  currentStep = "invalid-expired-link";
  const invalidLink = `http://127.0.0.1:56421/auth/v1/verify?token=${"0".repeat(64)}&type=invite&redirect_to=${encodeURIComponent(`${base}/login?recovery=1`)}`;
  await employeePage.goto(invalidLink, { waitUntil: "domcontentloaded" });
  await employeePage.getByText("invalid or expired", { exact: false }).waitFor();
  await employeePage.getByRole("button", { name: "Forgot password" }).waitFor();
  await employeePage.goto(`${base}/login?recovery=1#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`, { waitUntil: "domcontentloaded" });
  await employeePage.getByText("invalid or expired", { exact: false }).waitFor();
  await employeePage.getByRole("button", { name: "Forgot password" }).waitFor();

  currentStep = "mobile-layout";
  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.goto(`${base}/staff`, { waitUntil: "domcontentloaded" });
  assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true, "mobile staff page must not overflow horizontally");
  await owner.getByRole("heading", { name: "Invite employee" }).waitFor();

  const unexpectedHttpErrors = httpErrors.filter((entry) => !/ (401 http:\/\/127\.0\.0\.1:56421\/auth\/v1\/user|403 http:\/\/127\.0\.0\.1:3000\/api\/auth\/profile)$/.test(entry));
  assert.deepEqual(unexpectedHttpErrors, [], `unexpected browser HTTP errors: ${unexpectedHttpErrors.join(" | ")}`);
  const unexpectedConsoleErrors = consoleErrors.filter((entry) => !/Failed to load resource: the server responded with a status of (401|403)/.test(entry));
  assert.deepEqual(unexpectedConsoleErrors, [], `browser console errors: ${unexpectedConsoleErrors.join(" | ")}`);
  console.log(JSON.stringify({ ok: true, scenarios: 12, employee: employee.email, expectedAuth401s: httpErrors.length - unexpectedHttpErrors.length }));
} catch (error) {
  console.error(JSON.stringify({ ok: false, failure: error?.stack || String(error), consoleErrors, httpErrors }));
  process.exitCode = 1;
} finally {
  await ownerContext.close(); await employeeContext.close(); await browser.close();
}
