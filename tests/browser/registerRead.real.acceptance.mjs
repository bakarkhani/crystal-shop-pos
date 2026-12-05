import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright-core";

const base = process.env.POS_REGISTER_ACCEPTANCE_BASE || "http://127.0.0.1:3000";
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const credentialsPath = "C:\\projects\\crystal-pos-db-integration\\.local-test-credentials.json";
const credentials = JSON.parse((await fs.readFile(credentialsPath, "utf8")).replace(/^\uFEFF/, ""));
const expectedState = process.env.POS_REGISTER_EXPECT_STATE
  || (process.env.POS_REGISTER_EXPECT_OPEN === "true" ? "open" : "empty");
if (!["empty", "open", "closed"].includes(expectedState)) throw new Error("Invalid expected register state.");
const expectOpen = expectedState === "open";
const expectClosed = expectedState === "closed";
const expectEmpty = expectedState === "empty";
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const failures = [];
let expectedApiNetworkFailure = false;

async function login(page, email, password) {
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await Promise.all([
    page.waitForURL(`${base}/pos`, { timeout: 20_000 }),
    page.getByRole("button", { name: "Sign in" }).click(),
  ]);
}

function watchPage(page) {
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error"
        && !(expectedApiNetworkFailure && message.text().includes("net::ERR_CONNECTION_FAILED"))) {
      failures.push(message.text());
    }
  });
}

async function readOperationalRegister(page, { empty = expectEmpty } = {}) {
  const pending = page.waitForResponse((response) => response.url() === `${base}/api/register`, { timeout: 15_000 });
  await page.goto(`${base}/register`, { waitUntil: "domcontentloaded" });
  const response = await pending;
  assert.equal(response.status(), 200, "protected register read should succeed");
  const data = await response.json();
  assert.equal(data.ok, true);
  if (empty) {
    assert.equal(data.session, null);
    assert.equal(data.expected_cash, null);
    assert.deepEqual(data.movements, []);
    assert.equal(data.reconciliation, null);
    await page.getByText("No register session has been recorded.").waitFor();
    await page.getByRole("heading", { name: "Open cash register" }).waitFor();
    await page.waitForLoadState("networkidle");
  } else {
    assert.equal(data.session?.status, expectedState);
    assert.equal(data.session?.register_reference, "read-e2e-register");
    assert.equal(typeof data.session.opened_by_name, "string");
    assert.ok(data.session.opened_by_name.length > 0);
    await page.getByText("read-e2e-register").waitFor();
    if (expectOpen) {
      assert.equal(data.expected_cash, 120);
      assert.match(await page.locator(".totals-row.grand").first().innerText(), /120/);
    }
    if (expectOpen) {
      assert.equal(JSON.parse(await page.evaluate(() => sessionStorage.getItem("crystal_operational_register_session_detail"))).id, data.session.id);
    } else {
      assert.equal(await page.evaluate(() => sessionStorage.getItem("crystal_operational_register_session")), null);
      assert.equal(await page.evaluate(() => sessionStorage.getItem("crystal_operational_register_session_detail")), null);
    }
  }
  return data;
}

try {
  const ownerContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const owner = await ownerContext.newPage();
  watchPage(owner);
  const transactionRequests = [];
  let ownerReadRequests = 0;
  let ownerSuccessfulReads = 0;
  owner.on("request", (request) => {
    if (request.url().includes("/api/transactions/")) transactionRequests.push(request.url());
    if (request.url() === `${base}/api/register`) ownerReadRequests++;
  });
  owner.on("response", (response) => {
    if (response.url() === `${base}/api/register` && response.status() === 200) ownerSuccessfulReads++;
  });
  await login(owner, credentials.ownerEmail, credentials.ownerPassword);
  await owner.getByRole("link", { name: "Register" }).waitFor();
  await owner.evaluate(() => {
    sessionStorage.setItem("crystal_operational_register_session", "f1000000-0000-4000-8000-000000000001");
    sessionStorage.setItem("crystal_operational_register_session_detail", JSON.stringify({
      id: "f1000000-0000-4000-8000-000000000001", registerReference: "stale-cache",
      openingCash: 500, openingAt: "2020-01-01T00:00:00Z", status: "open",
    }));
  });
  const ownerData = await readOperationalRegister(owner);
  if (expectOpen) {
    assert.equal(ownerData.movements.length, 3);
    await owner.getByText("Cash movement history").waitFor();
  } else if (expectClosed) {
    assert.equal(ownerData.expected_cash, 120);
    assert.equal(ownerData.session.actual_closing_cash, 119);
    assert.equal(ownerData.session.expected_closing_cash, 120);
    assert.equal(ownerData.session.discrepancy, -1);
    assert.ok(ownerData.session.closed_at);
    assert.equal(ownerData.reconciliation.expected_cash, 120);
    assert.equal(ownerData.reconciliation.counted_cash, 119);
    assert.equal(ownerData.reconciliation.discrepancy, -1);
    await owner.getByRole("heading", { name: "Register reconciliation" }).waitFor();
    await owner.getByText("Reason: Synthetic acceptance discrepancy").waitFor();
  } else {
    assert.equal(await owner.getByText("Open register session").count(), 0, "stale browser session data must not replace the database empty state");
    assert.equal(await owner.evaluate(() => sessionStorage.getItem("crystal_operational_register_session")), null);
  }
  assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);

  await owner.route("**/api/register", (route) => route.abort("connectionfailed"));
  expectedApiNetworkFailure = true;
  await owner.reload({ waitUntil: "domcontentloaded" });
  await owner.getByRole("alert").getByText(/Network error|unavailable/i).waitFor();
  expectedApiNetworkFailure = false;
  await owner.unroute("**/api/register");
  await readOperationalRegister(owner);

  const readsBeforeDemo = ownerReadRequests;
  await owner.evaluate(() => sessionStorage.setItem("crystal_demo_mode_v1", "demo"));
  await owner.reload({ waitUntil: "domcontentloaded" });
  await owner.getByText("Demo Mode").waitFor();
  assert.equal(ownerReadRequests, readsBeforeDemo, "Demo Mode must not call the operational register API");
  await owner.evaluate(() => sessionStorage.removeItem("crystal_demo_mode_v1"));
  await readOperationalRegister(owner);

  const cashierContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const cashier = await cashierContext.newPage();
  watchPage(cashier);
  let cashierReadRequests = 0;
  let cashierSuccessfulReads = 0;
  cashier.on("request", (request) => {
    if (request.url() === `${base}/api/register`) cashierReadRequests++;
    if (request.url().includes("/api/transactions/")) transactionRequests.push(request.url());
  });
  cashier.on("response", (response) => {
    if (response.url() === `${base}/api/register` && response.status() === 200) cashierSuccessfulReads++;
  });
  await login(cashier, credentials.cashierEmail, credentials.cashierPassword);
  await cashier.getByRole("link", { name: "Register" }).waitFor();
  const cashierData = await readOperationalRegister(cashier);
  assert.equal(await cashier.getByRole("button", { name: /Close register/i }).count(), 0);
  assert.equal(await cashier.getByText("Cash movement history").count(), 0);
  if (expectOpen) {
    assert.equal(cashierData.session?.status, "open");
    assert.equal(cashierData.expected_cash, 120);
    assert.equal(cashierData.session?.actual_closing_cash, null);
    assert.equal(cashierData.session?.expected_closing_cash, null);
    assert.equal(cashierData.session?.discrepancy, null);
    assert.deepEqual(cashierData.movements, []);
    assert.equal(cashierData.reconciliation, null);
  } else if (expectClosed) {
    assert.equal(cashierData.session?.status, "closed");
    assert.equal(cashierData.expected_cash, null);
    assert.equal(cashierData.session?.actual_closing_cash, null);
    assert.equal(cashierData.session?.expected_closing_cash, null);
    assert.equal(cashierData.session?.discrepancy, null);
    assert.equal(cashierData.session?.closed_at, null);
    assert.deepEqual(cashierData.movements, []);
    assert.equal(cashierData.reconciliation, null);
    assert.equal(await cashier.getByRole("heading", { name: "Register reconciliation" }).count(), 0);
  } else {
    assert.deepEqual(cashierData, {
      ok: true, session: null, expected_cash: null, movements: [], reconciliation: null,
    });
  }
  assert.equal(await cashier.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);

  await cashier.evaluate(() => sessionStorage.setItem("crystal_demo_mode_v1", "demo"));
  const cashierReadsBeforeDemo = cashierReadRequests;
  await cashier.reload({ waitUntil: "domcontentloaded" });
  await cashier.getByText("Owner only").waitFor();
  assert.equal(cashierReadRequests, cashierReadsBeforeDemo, "cashier Demo Mode must not read operational register data");
  await cashier.evaluate(() => sessionStorage.removeItem("crystal_demo_mode_v1"));
  await readOperationalRegister(cashier);
  assert.equal(transactionRequests.length, 0, "read and Demo Mode scenarios must not call financial write endpoints");
  assert.deepEqual(failures, [], `unexpected browser errors: ${failures.join(" | ")}`);

  console.log(JSON.stringify({
    ok: true,
    actualDatabaseReads: ownerSuccessfulReads + cashierSuccessfulReads,
    scenarios: [expectOpen ? "owner open register and movement projection" : expectClosed ? "owner closed register reconciliation" : "owner empty state", expectOpen ? "cashier open register and redaction" : expectClosed ? "cashier closed register redaction" : "cashier empty state and response projection", "refresh", "network error", "owner Demo Mode isolation", "cashier Demo Mode denial", "desktop layout", "mobile layout"],
    writes: 0,
  }));
  await ownerContext.close();
  await cashierContext.close();
} catch (error) {
  console.error(JSON.stringify({ ok: false, failure: error?.stack || String(error), browserErrors: failures }));
  process.exitCode = 1;
} finally {
  await browser.close();
}
