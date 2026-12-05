import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright-core";

const base = "http://127.0.0.1:3000";
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const credentials = JSON.parse((await fs.readFile("C:\\projects\\crystal-pos-db-integration\\.local-test-credentials.json", "utf8")).replace(/^\uFEFF/, ""));
const sessionId = "75000000-0000-0000-0000-000000000001";
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const errors = [];
const openedRegister = () => ({
  session: { id: sessionId, register_reference: "browser-acceptance", opening_cash: 20, opened_at: "2026-11-30T00:00:00Z", status: "open", actual_closing_cash: null, expected_closing_cash: null, discrepancy: null, closed_at: null },
  expected_cash: 20, movements: [], reconciliation: null,
});
const closedRegister = (countedCash = 19, reason = "Till short") => ({
  session: { id: sessionId, register_reference: "browser-acceptance", opening_cash: 20, opened_at: "2026-11-30T00:00:00Z", status: "closed", actual_closing_cash: countedCash, expected_closing_cash: 20, discrepancy: countedCash - 20, closed_at: "2026-11-30T01:00:00Z" },
  expected_cash: 20, movements: [], reconciliation: { expected_cash: 20, counted_cash: countedCash, discrepancy: countedCash - 20, reason, created_at: "2026-11-30T01:00:00Z" },
});

async function login(page, email, password) {
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#email").fill(email); await page.locator("#password").fill(password);
  await Promise.all([page.waitForURL(`${base}/pos`, { timeout: 15_000 }), page.getByRole("button", { name: "Sign in" }).click()]);
}

async function prepareOwnerPage(context) {
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page, credentials.ownerEmail, credentials.ownerPassword);
  let registerState = openedRegister();
  await page.route("**/api/register", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, ...registerState }) }));
  await page.goto(`${base}/register`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Open register session" }).waitFor();
  return { page, setRegisterState(value) { registerState = value; } };
}

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ownerPage = await prepareOwnerPage(context);
  const page = ownerPage.page;
  await page.getByText("Expected cash", { exact: true }).waitFor();
  await page.getByText("Rs. 20", { exact: true }).waitFor();
  const requests = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/transactions/close-register")) requests.push(request.postDataJSON().request);
  });
  await page.getByLabel("Counted cash").fill("19"); await page.getByLabel(/Discrepancy reason/).fill("Till short");
  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((entry) => entry.textContent === "Close register");
    button.click(); button.click();
  });
  await page.getByText(/Register not closed:.*disabled.*Retry uses the same operation ID/i).waitFor();
  assert.equal(requests.length, 1, "duplicate clicks must issue one request");
  assert.equal(await page.getByLabel("Counted cash").isDisabled(), true, "uncertain payload must be frozen");
  const operationId = requests[0].operation_id;
  await page.route("**/api/transactions/close-register", async (route) => {
    const request = route.request().postDataJSON().request;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, operation: "close-register", result: { operation_id: request.operation_id, session_id: request.session_id, expected_cash: 20, counted_cash: 19, discrepancy: -1, reason: "Till short", created_at: "2026-11-30T00:00:00Z" } }) });
  });
  ownerPage.setRegisterState(closedRegister());
  await page.getByRole("button", { name: "Retry same close request" }).click();
  await page.getByText("Register closed and reconciled by the trusted transaction service.").waitFor();
  assert.equal(requests[1].operation_id, operationId, "retry must retain operation identity");
  assert.equal(requests[1].counted_cash, 19); assert.equal(requests[1].reason, "Till short");
  const reconciliation = page.getByLabel("Register reconciliation");
  await reconciliation.getByText("Rs. 20", { exact: true }).waitFor(); await reconciliation.getByText("Rs. 19", { exact: true }).waitFor(); await reconciliation.getByText("Rs. -1", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: /Close register|Retry same close request/ }).count(), 0, "closed register cannot be submitted again");
  assert.equal(await page.evaluate(() => sessionStorage.getItem("crystal_operational_register_close_attempt")), null);
  assert.equal(await page.evaluate(() => sessionStorage.getItem("crystal_operational_register_session")), null);

  const networkContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const networkOwner = await prepareOwnerPage(networkContext);
  const networkPage = networkOwner.page; const networkRequests = []; let failNetwork = true;
  await networkPage.route("**/api/transactions/close-register", async (route) => {
    const request = route.request().postDataJSON().request; networkRequests.push(request);
    if (failNetwork) { failNetwork = false; return route.abort("connectionfailed"); }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, operation: "close-register", result: { operation_id: request.operation_id, session_id: request.session_id, expected_cash: 20, counted_cash: 20, discrepancy: 0, reason: null, created_at: "2026-11-30T00:00:00Z" } }) });
  });
  await networkPage.getByLabel("Counted cash").fill("20"); await networkPage.getByRole("button", { name: "Close register" }).click();
  await networkPage.getByText(/Network error.*same operation ID/i).waitFor();
  networkOwner.setRegisterState(closedRegister(20, null));
  await networkPage.getByRole("button", { name: "Retry same close request" }).click();
  await networkPage.getByText("Register closed and reconciled by the trusted transaction service.").waitFor();
  assert.equal(networkRequests.length, 2); assert.equal(networkRequests[0].operation_id, networkRequests[1].operation_id);
  assert.equal(await networkPage.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true, "mobile register page must not overflow");

  const cashierContext = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const cashier = await cashierContext.newPage();
  await login(cashier, credentials.cashierEmail, credentials.cashierPassword);
  await cashier.route("**/api/register", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, ...openedRegister() }) }));
  await cashier.goto(`${base}/register`, { waitUntil: "domcontentloaded" });
  await cashier.getByRole("heading", { name: "Open register session" }).waitFor();
  await cashier.getByText("Only an owner can close and reconcile this register.").waitFor();
  await cashier.getByRole("link", { name: "Register" }).waitFor();
  assert.equal(await cashier.getByRole("button", { name: "Close register" }).count(), 0);

  assert.deepEqual(errors, [], `unexpected page errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ ok: true, scenarios: 8, initialCloseRequests: 1, stableRetry: operationId, mutationTarget: "real-default-off-gateway-plus-intercepted-success" }));
  await context.close(); await networkContext.close(); await cashierContext.close();
} catch (error) {
  console.error(JSON.stringify({ ok: false, failure: error?.stack || String(error), errors })); process.exitCode = 1;
} finally { await browser.close(); }
