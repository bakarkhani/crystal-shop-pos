import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright-core";

const base = "http://127.0.0.1:3000";
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const credentialsPath = "C:\\projects\\crystal-pos-db-integration\\.local-test-credentials.json";
const credentials = JSON.parse((await fs.readFile(credentialsPath, "utf8")).replace(/^\uFEFF/, ""));
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const failures = [];

async function login(page) {
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.locator("#email").fill(credentials.ownerEmail);
  await page.locator("#password").fill(credentials.ownerPassword);
  await Promise.all([
    page.waitForURL(`${base}/pos`, { timeout: 30_000 }),
    page.getByRole("button", { name: "Sign in" }).click(),
  ]);
}

function watch(page) {
  page.on("pageerror", (error) => {
    if (!/Abort fetching component/.test(error.message)) failures.push(error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error" && !/status of 409/.test(message.text())) failures.push(message.text());
  });
}

try {
  const contextA = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const contextB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const a = await contextA.newPage();
  const b = await contextB.newPage();
  watch(a);
  watch(b);
  await login(a);
  await login(b);

  await a.goto(`${base}/inventory`, { waitUntil: "domcontentloaded" });
  const product = a.getByText("Synthetic Shared Acceptance 20261203 Updated", { exact: false }).first();
  await product.waitFor({ timeout: 30_000 });
  await product.locator("xpath=ancestor::tr").click();
  await a.getByRole("combobox", { name: "Operation" }).selectOption("receive");
  await a.getByRole("combobox", { name: "Receiving unit" }).selectOption("pack");
  await a.getByLabel("Sealed packs").fill("1");
  await a.getByLabel("Supplier reference").fill("SYNTH-BROWSER-SUPPLIER");
  await a.getByLabel("Invoice/reference").fill("SYNTH-BROWSER-RECEIPT");
  await a.getByLabel("Purchase cost per unit").fill("220");
  await a.getByText(/totals Rs\. 220/i).waitFor();
  await a.getByRole("button", { name: "Record movement" }).click();
  await a.getByText("Inventory movement committed and cost recorded.", { exact: false }).waitFor({ timeout: 30_000 });
  await a.reload({ waitUntil: "domcontentloaded" });

  await b.goto(`${base}/inventory`, { waitUntil: "domcontentloaded" });
  await b.getByText("Synthetic Shared Acceptance 20261203 Updated", { exact: false }).waitFor({ timeout: 30_000 });
  await b.getByText(/5/, { exact: false }).first().waitFor();
  await b.getByText("Cost layers", { exact: false }).waitFor();
  await b.getByText("Purchase history", { exact: false }).waitFor();

  assert.equal(await b.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
  assert.deepEqual(failures, [], `unexpected browser errors: ${failures.join(" | ")}`);
  console.log(JSON.stringify({ ok: true, profiles: 2, browserReceiveCommitted: true, refreshObserved: true, mobileOverflow: false }));
  await contextA.close();
  await contextB.close();
} catch (error) {
  console.error(JSON.stringify({ ok: false, failure: error?.stack || String(error), browserErrors: failures }));
  process.exitCode = 1;
} finally {
  await browser.close();
}
