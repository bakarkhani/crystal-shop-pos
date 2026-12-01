import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright-core";

const mode = process.argv[2];
const base = process.env.POS_E2E_BASE_URL || "http://127.0.0.1:3100";
const credentialsPath = process.env.POS_E2E_CREDENTIALS;
const evidencePath = process.env.POS_E2E_EVIDENCE;
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
if (!credentialsPath || !evidencePath || !["disabled", "close"].includes(mode)) throw new Error("Missing isolated register-close acceptance configuration.");
const credentials = JSON.parse((await fs.readFile(credentialsPath, "utf8")).replace(/^\uFEFF/, ""));
const browser = await chromium.launch({ executablePath: chrome, headless: true });

async function login(page, email, password, tokenSink) {
  page.on("request", (request) => {
    if (request.url().endsWith("/api/auth/profile")) {
      const value = request.headers().authorization;
      if (value?.startsWith("Bearer ")) tokenSink.value = value;
    }
  });
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#email").fill(email); await page.locator("#password").fill(password);
  await Promise.all([page.waitForURL(`${base}/pos`, { timeout: 20_000 }), page.getByRole("button", { name: "Sign in" }).click()]);
  await page.waitForFunction(() => document.body.innerText.includes("Point of Sale"));
  if (!tokenSink.value) await page.waitForTimeout(250);
  assert.match(tokenSink.value || "", /^Bearer [^.]+\.[^.]+\.[^.]+$/, "signed browser bearer token was not observed");
}

async function post(token, request) {
  const response = await fetch(`${base}/api/transactions/close-register`, {
    method: "POST", headers: { Authorization: token, "Content-Type": "application/json" },
    body: JSON.stringify({ request }),
  });
  return { status: response.status, body: await response.json() };
}

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage(); const ownerToken = { value: "" };
  await login(page, credentials.ownerEmail, credentials.ownerPassword, ownerToken);

  if (mode === "disabled") {
    const fakeSession = "78000000-0000-0000-0000-000000000001";
    await page.evaluate((sessionId) => sessionStorage.setItem("crystal_operational_register_session_detail", JSON.stringify({ id: sessionId, registerReference: "disabled-gate-check", openingCash: 20, openingAt: new Date().toISOString(), status: "open" })), fakeSession);
    await page.goto(`${base}/register`, { waitUntil: "domcontentloaded" });
    await page.getByLabel("Counted cash").fill("20"); await page.getByRole("button", { name: "Close register" }).click();
    await page.getByText(/Trusted database writes are disabled/i).waitFor();
    await fs.writeFile(evidencePath, JSON.stringify({ disabledGate: true }), "utf8");
    console.log(JSON.stringify({ ok: true, mode, disabledGate: 503 }));
  } else {
    const reference = `e2e-register-${Date.now()}`;
    await page.goto(`${base}/register`, { waitUntil: "domcontentloaded" });
    await page.getByLabel("Register reference").fill(reference); await page.getByLabel("Opening cash").fill("20");
    await page.getByRole("button", { name: "Open register" }).click();
    await page.getByText(/Register opened by the trusted transaction service/i).waitFor();

    const closeRequests = []; let closeToken = ""; let abortFirst = true;
    page.on("request", (request) => {
      if (request.url().endsWith("/api/transactions/close-register")) {
        closeRequests.push(request.postDataJSON().request); closeToken = request.headers().authorization || closeToken;
      }
    });
    await page.route("**/api/transactions/close-register", async (route) => {
      if (abortFirst) { abortFirst = false; return route.abort("connectionfailed"); }
      return route.continue();
    });
    await page.getByLabel("Counted cash").fill("19"); await page.getByLabel(/Discrepancy reason/).fill("Synthetic acceptance discrepancy");
    await page.getByRole("button", { name: "Close register" }).click();
    await page.getByText(/Network error.*same operation ID/i).waitFor();
    await page.getByRole("button", { name: "Retry same close request" }).click();
    await page.getByText("Register closed and reconciled by the trusted transaction service.").waitFor();
    assert.equal(closeRequests.length, 2); assert.equal(closeRequests[0].operation_id, closeRequests[1].operation_id, "network retry changed operation identity");
    const request = closeRequests[1]; assert.match(closeToken, /^Bearer /);
    const reconciliation = page.getByLabel("Register reconciliation");
    await reconciliation.getByText("Rs. 20", { exact: true }).waitFor(); await reconciliation.getByText("Rs. 19", { exact: true }).waitFor(); await reconciliation.getByText("Rs. -1", { exact: true }).waitFor();

    const replay = await post(closeToken, request);
    assert.equal(replay.status, 200); assert.equal(replay.body.result.operation_id, request.operation_id); assert.equal(Number(replay.body.result.discrepancy), -1);
    const conflict = await post(closeToken, { ...request, counted_cash: 18, reason: "Different valid payload" });
    assert.equal(conflict.status, 409); assert.equal(conflict.body.code, "23505");
    const secondClose = await post(closeToken, { ...request, operation_id: crypto.randomUUID() });
    assert.equal(secondClose.status, 409); assert.equal(secondClose.body.code, "55000");

    const cashierContext = await browser.newContext(); const cashierPage = await cashierContext.newPage(); const cashierToken = { value: "" };
    await login(cashierPage, credentials.cashierEmail, credentials.cashierPassword, cashierToken);
    const denied = await post(cashierToken.value, { ...request, operation_id: crypto.randomUUID() });
    assert.equal(denied.status, 403);
    await cashierContext.close();

    const evidence = { mode, reference, sessionId: request.session_id, operationId: request.operation_id, expectedCash: 20, countedCash: 19, discrepancy: -1, replayStatus: replay.status, conflictStatus: conflict.status, conflictCode: conflict.body.code, secondCloseCode: secondClose.body.code, cashierStatus: denied.status, browserRequests: closeRequests.length };
    await fs.writeFile(evidencePath, JSON.stringify(evidence, null, 2), "utf8");
    console.log(JSON.stringify({ ok: true, mode, reference, operationId: request.operation_id, replay: 200, conflict: "23505", cashier: 403, networkRetryStable: true }));
  }
  await context.close();
} catch (error) {
  console.error(JSON.stringify({ ok: false, mode, failure: error?.stack || String(error) })); process.exitCode = 1;
} finally { await browser.close(); }
