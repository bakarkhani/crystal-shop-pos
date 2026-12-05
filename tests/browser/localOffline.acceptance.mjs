import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { accessSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const base = process.env.POS_OFFLINE_BASE_URL || "http://127.0.0.1:3101";
const candidates = [process.env.POS_CHROMIUM, chromium.executablePath(), path.join(process.env.LOCALAPPDATA || "", "ms-playwright", "chromium-1254", "chrome-win64", "chrome.exe")].filter(Boolean);
const chrome = candidates.find((candidate) => { try { accessSync(candidate); return true; } catch { return false; } });
assert.ok(chrome, "a local Chromium executable is required for browser acceptance");
const root = await fs.mkdtemp(path.join(os.tmpdir(), "crystal-pos-offline-"));
const profileA = path.join(root, "profile-a");
const profileB = path.join(root, "profile-b");
const backupPath = path.join(root, "local-backup.json");
const name = `Offline Baby Care ${Date.now()}`;
const errors = [];

async function waitReady(page) {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForFunction(() => document.body?.textContent?.includes("Local device") || document.body?.textContent?.includes("Preparing local database") === false, null, { timeout: 15000 });
}
async function goto(page, route) { await page.goto(`${base}${route}`, { waitUntil: "domcontentloaded" }); await waitReady(page); }
async function warm(page) {
  for (const route of ["/", "/manage", "/inventory", "/pos", "/sales", "/expenses", "/financials", "/finance", "/register", "/purchases"]) await goto(page, route);
  await page.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker?.ready, null, { timeout: 15000 });
  await page.reload({ waitUntil: "domcontentloaded" }); await waitReady(page);
}
function capture(page) {
  page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
  page.on("pageerror", (error) => errors.push(`page: ${error.message}`));
}
async function createProduct(page) {
  await goto(page, "/manage");
  await page.getByLabel("Name *").fill(name);
  await page.getByLabel("Brand", { exact: true }).fill("Synthetic Brand");
  await page.getByLabel("Category", { exact: true }).fill("Baby Care");
  await page.getByLabel("Size", { exact: true }).fill("M");
  await page.getByLabel("Pack type", { exact: true }).fill("Standard pack");
  await page.getByLabel("Pieces per pack", { exact: true }).fill("10");
  await page.getByLabel("Selling price (Rs.) *", { exact: true }).fill("100");
  await page.getByLabel("Regular pack price (optional)", { exact: true }).fill("100");
  await page.getByLabel("Regular loose-piece price (optional)", { exact: true }).fill("12");
  await page.getByRole("button", { name: "Add Product" }).click();
  await page.getByText("Saved on this device.", { exact: true }).waitFor({ timeout: 15000 });
}
async function receive(page) {
  await goto(page, "/inventory");
  await page.getByText(name, { exact: false }).first().click();
  await page.getByRole("combobox", { name: "Operation" }).selectOption("receive");
  await page.getByRole("combobox", { name: "Receiving unit" }).selectOption("pack");
  await page.getByLabel("Sealed packs").fill("2");
  await page.getByLabel("Purchase cost per unit").fill("40");
  await page.getByRole("button", { name: "Record movement" }).click();
  await page.getByText("receive recorded in Demo Mode.", { exact: true }).waitFor({ timeout: 15000 });
  await page.getByRole("combobox", { name: "Receiving unit" }).selectOption("loose");
  await page.getByLabel("Loose pieces").fill("10");
  await page.getByLabel("Purchase cost per unit").fill("5");
  await page.getByRole("button", { name: "Record movement" }).click();
  await page.getByText("receive recorded in Demo Mode.", { exact: true }).waitFor({ timeout: 15000 });
}
async function sell(page) {
  await goto(page, "/register");
  if (await page.getByLabel("Register reference").count() === 0) throw new Error(`register form missing: ${await page.locator("body").innerText()}`);
  await page.getByLabel("Register reference").fill("OFFLINE-ACCEPTANCE");
  await page.getByLabel("Opening cash").fill("1000");
  await page.getByRole("button", { name: "Open register" }).click();
  await page.getByText("Register opened.", { exact: true }).waitFor({ timeout: 15000 });
  await goto(page, "/pos");
  await page.getByPlaceholder("Search item to add…").fill(name);
  const result = page.locator(".result-row").first();
  await result.waitFor();
  await result.getByRole("button", { name: /Loose/ }).click();
  await page.getByPlaceholder("Search item to add…").fill("");
  await page.getByPlaceholder("Search item to add…").fill(name);
  await page.locator(".result-row").first().getByRole("button").first().click();
  await page.getByLabel("Payment method", { exact: true }).selectOption("cash");
  await page.getByLabel("Amount Received (Rs.)").fill("112");
  await page.getByRole("button", { name: "Complete Sale" }).dblclick();
  try { await page.getByText("Demo sale and stock movement saved", { exact: false }).waitFor({ timeout: 15000 }); }
  catch (error) { throw new Error(`${error.message}; status=${await page.locator("body").innerText()}`); }
  await goto(page, "/sales");
  await page.getByText("1 sale", { exact: true }).waitFor({ timeout: 15000 });
}
async function guards(page) {
  await goto(page, "/pos");
  await page.getByPlaceholder("Search item to add…").fill(name);
  const result = page.locator(".result-row").first();
  await result.waitFor();
  await result.getByRole("button").first().click();
  await page.getByRole("button", { name: "Increase quantity" }).click();
  await page.getByLabel("Amount Received (Rs.)").fill("224");
  await page.getByRole("button", { name: "Complete Sale" }).click();
  await page.getByText(/Insufficient confirmed pack stock/i).waitFor({ timeout: 15000 });
  await goto(page, "/sales");
  await page.getByText("1 sale", { exact: true }).waitFor({ timeout: 15000 });
}
async function returnSale(page) {
  const sale = page.locator(".sale-summary").first();
  await sale.click();
  const button = page.getByRole("button", { name: "Return" }).first();
  await button.waitFor({ timeout: 15000 });
  const onDialog = async (dialog) => { if (dialog.type() === "prompt") await dialog.accept(dialog.message().startsWith("Quantity") ? "1" : dialog.message().startsWith("Condition") ? "unopened_resellable" : "Offline acceptance return"); else await dialog.dismiss(); };
  page.on("dialog", onDialog);
  await button.click();
  await page.getByText("Refunded", { exact: true }).waitFor({ timeout: 15000 });
  page.off("dialog", onDialog);
}
async function expense(page) {
  await goto(page, "/expenses");
  await page.getByRole("combobox", { name: "Category" }).selectOption({ index: 1 });
  await page.getByLabel("Description").fill("Offline acceptance expense");
  await page.getByLabel("Amount PKR").fill("10");
  await page.getByLabel("Payment method").selectOption("digital");
  await page.getByRole("button", { name: "Record expense" }).click();
  await page.getByText("Expense recorded in Demo Mode.", { exact: true }).waitFor({ timeout: 15000 });
}
async function reports(page) {
  await goto(page, "/financials");
  for (const label of ["Gross sales", "Known COGS", "Gross profit", "Operating expenses", "Net profit"]) await page.getByText(label, { exact: true }).waitFor();
  const text = await page.locator("body").innerText();
  assert.match(text, /Refunds[\s\S]{0,20}Rs\. 12/);
  assert.match(text, /Known COGS[\s\S]{0,20}Rs\. 40/);
  assert.match(text, /Gross profit[\s\S]{0,20}Rs\. 60/);
  assert.match(text, /Net profit[\s\S]{0,20}Rs\. 50/);
  return text;
}
async function backup(page) {
  await goto(page, "/manage");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download backup" }).click();
  await (await download).saveAs(backupPath);
  assert.ok((await fs.stat(backupPath)).size > 100, "backup must contain the local document");
}

const context = await chromium.launchPersistentContext(profileA, { headless: true, executablePath: chrome, acceptDownloads: true, viewport: { width: 1366, height: 900 } });
const page = context.pages()[0] || await context.newPage(); capture(page);
await warm(page);
await createProduct(page);
await receive(page);
await context.setOffline(true);
assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker?.controller)), true, "service worker must control the offline profile");
await sell(page);
await guards(page);
await page.reload({ waitUntil: "domcontentloaded" }); await waitReady(page);
await goto(page, "/sales");
const saleText = await page.locator("body").innerText();
assert.match(saleText, /1 SALE/);
await returnSale(page);
await expense(page);
const reportText = await reports(page);
await backup(page);
await page.setViewportSize({ width: 390, height: 844 });
for (const route of ["/inventory", "/pos", "/financials"]) { await goto(page, route); const dimensions = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, bodyWidth: document.body.scrollWidth, offenders: [...document.querySelectorAll("body *")].map((node) => ({ node: node.tagName, className: node.className, right: node.getBoundingClientRect().right, width: node.getBoundingClientRect().width })).filter((row) => row.right > document.documentElement.clientWidth + 1).sort((a, b) => b.right - a.right).slice(0, 5) })); assert.ok(dimensions.scrollWidth <= dimensions.clientWidth + 1, `${route} must not overflow on mobile: ${JSON.stringify(dimensions)}`); }
await context.close();

const clean = await chromium.launchPersistentContext(profileB, { headless: true, executablePath: chrome, acceptDownloads: true, viewport: { width: 1366, height: 900 } });
const restorePage = clean.pages()[0] || await clean.newPage(); capture(restorePage);
await warm(restorePage);
await clean.setOffline(true);
await goto(restorePage, "/manage");
restorePage.once("dialog", (dialog) => dialog.accept());
await restorePage.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(backupPath);
await restorePage.getByText(/Backup restored/i).waitFor({ timeout: 15000 });
await goto(restorePage, "/sales");
assert.match(await restorePage.locator("body").innerText(), /1 SALE/);
await goto(restorePage, "/inventory");
assert.match(await restorePage.locator("body").innerText(), new RegExp(name));
await goto(restorePage, "/financials");
assert.match(await restorePage.locator("body").innerText(), /Gross profit/);
await clean.close();

assert.equal(errors.length, 0, `browser errors: ${errors.join(" | ")}`);
console.log(JSON.stringify({ ok: true, product: name, report: reportText.match(/Gross profit[\s\S]{0,120}/)?.[0] || null, backup: backupPath, profiles: root }));
