import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright-core";

const base = process.env.POS_PRODUCT_ACCEPTANCE_BASE || "http://127.0.0.1:3000";
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const credentialsPath = "C:\\projects\\crystal-pos-db-integration\\.local-test-credentials.json";
const credentials = JSON.parse((await fs.readFile(credentialsPath, "utf8")).replace(/^\uFEFF/, ""));
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const failures = [];
const stamp = Date.now();
const name = `Synthetic Browser Product ${stamp}`;
const sku = `SYNTH-BROWSER-${stamp}`;
const barcode = `SYNTHBAR${stamp}`;

async function login(page, email, password) {
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await Promise.all([
    page.waitForURL(`${base}/pos`, { timeout: 20_000 }),
    page.getByRole("button", { name: "Sign in" }).click(),
  ]);
}

function watch(page) {
  page.on("pageerror", (error) => {
    if (!/Abort fetching component for route/.test(error.message)) failures.push(error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error"
        && !/status of 409/.test(message.text())) failures.push(message.text());
  });
}

async function openProducts(page) {
  await page.goto(`${base}/inventory`, { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: "Products & backup" }).click();
  await page.waitForURL(`${base}/manage`);
}

async function rowFor(page, text) {
  await page.getByPlaceholder("Filter products…").fill(text);
  return page.locator(".card.item-row").filter({ hasText: text }).first();
}

try {
  const contextA = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const contextB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const a = await contextA.newPage();
  const b = await contextB.newPage();
  watch(a);
  watch(b);

  await login(a, credentials.ownerEmail, credentials.ownerPassword);
  await openProducts(a);
  await a.locator("#f-name").fill(name);
  await a.locator("#f-brand").fill("Synthetic Brand");
  await a.locator("#f-category").fill("Baby Care");
  await a.locator("#f-size").fill("XL");
  await a.locator("#f-pieces").fill("62");
  await a.locator("#f-sku").fill(sku);
  await a.locator("#f-barcode").fill(barcode);
  await a.locator("#f-price").fill("2750");
  await a.locator("#f-selling-unit").selectOption("pack");
  await a.getByRole("button", { name: "Add Product" }).click();
  await a.getByText("Shared product saved.").waitFor({ timeout: 20_000 });
  await a.reload({ waitUntil: "domcontentloaded" });
  await a.getByPlaceholder("Filter products…").fill(name);
  await a.getByText(name, { exact: false }).waitFor();

  await login(b, credentials.ownerEmail, credentials.ownerPassword);
  await openProducts(b);
  await b.getByPlaceholder("Filter products…").fill(name);
  await b.getByText(name, { exact: false }).waitFor();
  await b.getByText("Rs. 2750", { exact: false }).waitFor();

  const rowA = await rowFor(a, name);
  await rowA.getByRole("button", { name: "Edit" }).click();
  await a.locator("#f-price").fill("2800");
  await a.getByRole("button", { name: "Save Changes" }).click();
  await a.getByText("Shared product saved.").waitFor({ timeout: 20_000 });
  await b.reload({ waitUntil: "domcontentloaded" });
  await b.getByPlaceholder("Filter products…").fill(name);
  await b.getByText("Rs. 2800", { exact: false }).waitFor();

  const rowA2 = await rowFor(a, name);
  await rowA2.getByRole("button", { name: "Edit" }).click();
  const rowB2 = await rowFor(b, name);
  await rowB2.getByRole("button", { name: "Edit" }).click();
  await a.locator("#f-name").fill(`${name} Updated by A`);
  await a.getByRole("button", { name: "Save Changes" }).click();
  await a.getByText("Shared product saved.").waitFor({ timeout: 20_000 });
  await b.locator("#f-name").fill(`${name} Stale by B`);
  await b.getByRole("button", { name: "Save Changes" }).click();
  await b.getByText(/changed on another device/i).waitFor({ timeout: 20_000 });

  await b.reload({ waitUntil: "domcontentloaded" });
  await b.getByPlaceholder("Filter products…").fill(`${name} Updated by A`);
  await b.getByText(`${name} Updated by A`, { exact: false }).waitFor();

  await b.getByPlaceholder("Filter products…").fill(`${name} Updated by A`);
  const activeRow = await rowFor(b, `${name} Updated by A`);
  b.once("dialog", (dialog) => dialog.accept());
  await activeRow.getByRole("button", { name: "Archive" }).click();
  await b.getByText("Shared product archived.").waitFor({ timeout: 20_000 });
  await b.getByRole("button", { name: "Archived" }).click();
  await b.getByText(`${name} Updated by A`, { exact: false }).waitFor();

  const archivedRow = await rowFor(b, `${name} Updated by A`);
  b.once("dialog", (dialog) => dialog.accept());
  await archivedRow.getByRole("button", { name: "Restore" }).click();
  await b.getByText("Shared product activated.").waitFor({ timeout: 20_000 });

  await a.reload({ waitUntil: "domcontentloaded" });
  await a.goto(`${base}/pos`, { waitUntil: "domcontentloaded" });
  await a.getByPlaceholder("Search item to add…").fill(`${name} Updated by A`);
  await a.getByText(`${name} Updated by A`, { exact: false }).waitFor({ timeout: 20_000 });

  assert.deepEqual(failures, [], `unexpected browser errors: ${failures.join(" | ")}`);
  console.log(JSON.stringify({
    ok: true,
    createdInBrowser: true,
    profiles: 2,
    staleRevisionRejected: true,
    archiveReactivate: true,
    posEligible: true,
  }));
  await contextA.close();
  await contextB.close();
} catch (error) {
  console.error(JSON.stringify({ ok: false, failure: error?.stack || String(error), browserErrors: failures }));
  process.exitCode = 1;
} finally {
  await browser.close();
}
