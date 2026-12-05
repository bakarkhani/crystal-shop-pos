import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright-core";

const base = "http://127.0.0.1:3000";
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const credentials = JSON.parse((await fs.readFile("C:\\projects\\crystal-pos-db-integration\\.local-test-credentials.json", "utf8")).replace(/^\uFEFF/, ""));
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
    if (message.type() === "error"
        && !/status of 409/.test(message.text())
        && !/Abort fetching component/.test(message.text())) failures.push(message.text());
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

  await a.goto(`${base}/pos`, { waitUntil: "domcontentloaded" });
  await a.getByPlaceholder("Search item to add…").fill("Synthetic Multi-Layer");
  await a.getByText("Synthetic Multi-Layer Diaper Pack", { exact: false }).waitFor({ timeout: 30_000 });
  await a.locator(".item-row.result-row").first().getByRole("button").first().click();
  await a.getByLabel("Payment method").selectOption("bank");
  await a.getByRole("button", { name: "Complete Sale" }).click();
  await a.getByText("Sale committed by the trusted transaction service.", { exact: false }).waitFor({ timeout: 30_000 });

  await b.goto(`${base}/sales`, { waitUntil: "domcontentloaded" });
  await b.getByText("sale-", { exact: false }).first().waitFor({ timeout: 30_000 });
  const newestSale = b.locator(".card").filter({ hasText: "sale-" }).first();
  await newestSale.locator("button.sale-summary").click();
  const returnButton = newestSale.getByRole("button", { name: "Return" }).first();
  let dialogCount = 0;
  const dialogHandler = async (dialog) => {
    dialogCount++;
    const values = ["1", "Synthetic browser return", "unopened_resellable"];
    await dialog.accept(values[dialogCount - 1]);
  };
  b.on("dialog", dialogHandler);
  await returnButton.click();
  b.off("dialog", dialogHandler);
  await b.getByText("sale-", { exact: false }).first().waitFor({ timeout: 30_000 });
  await b.goto(`${base}/financials`, { waitUntil: "domcontentloaded" });
  await b.getByText("Authoritative owner view", { exact: false }).waitFor({ timeout: 30_000 });
  await b.getByText("Net profit", { exact: false }).waitFor();

  await b.goto(`${base}/inventory`, { waitUntil: "domcontentloaded" });
  await b.getByText("Synthetic Multi-Layer Diaper Pack", { exact: false }).waitFor({ timeout: 30_000 });
  assert.equal(await b.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
  assert.deepEqual(failures, [], `unexpected browser errors: ${failures.join(" | ")}`);
  console.log(JSON.stringify({ ok: true, profiles: 2, saleCommitted: true, financialRefresh: true, inventoryRefresh: true, mobileOverflow: false }));
  await contextA.close();
  await contextB.close();
} catch (error) {
  console.error(JSON.stringify({ ok: false, failure: error?.stack || String(error), browserErrors: failures }));
  process.exitCode = 1;
} finally {
  await browser.close();
}
