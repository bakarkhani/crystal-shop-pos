import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("business checkout uses the trusted gateway and has no device-local sale fallback", async () => {
  const page = await fs.readFile(new URL("../pages/pos.js", import.meta.url), "utf8");
  assert.match(page, /callTrustedOperation\("checkout", request\)/);
  assert.match(page, /fetchCheckoutCatalog\(\)/);
  assert.doesNotMatch(page, /\baddSale\s*\(/);
  assert.match(page, /product_variant_id:/);
  assert.match(page, /No approved Baby Care variants are configured for sale/);
});

test("register opening and closing use trusted RPCs while demo close stays isolated", async () => {
  const page = await fs.readFile(new URL("../pages/register.js", import.meta.url), "utf8");
  assert.match(page, /callTrustedOperation\("open-register"/);
  assert.match(page, /callTrustedOperation\("close-register", request\)/);
  assert.match(page, /NEXT_PUBLIC_POS_REGISTER_CLOSE_ENABLED/);
  assert.match(page, /Retry uses the same operation ID and values/);
  assert.match(page, /function closeDemo\(\)/);
  assert.doesNotMatch(page, /function close\(\).*closeRegister/s);
});

test("shared-shop mode hides staff administration and offline checkout never claims a commit", async () => {
  const nav = await fs.readFile(new URL("../components/Nav.js", import.meta.url), "utf8");
  const login = await fs.readFile(new URL("../pages/login.js", import.meta.url), "utf8");
  const pos = await fs.readFile(new URL("../pages/pos.js", import.meta.url), "utf8");
  assert.doesNotMatch(nav, /href="\/staff"/);
  assert.match(login, /Unlock Shop/); assert.match(login, /sharedShopAccessEnabled/);
  assert.match(pos, /Sale saved as pending\. It is not committed and stock is not deducted/);
  assert.match(pos, /queue\.enqueue\("checkout", request\)/);
});

test("operational inventory uses trusted operations and never records a device-local business movement", async () => {
  const page = await fs.readFile(new URL("../pages/inventory.js", import.meta.url), "utf8");
  assert.match(page, /callTrustedOperation\(trustedOperation, request\)/);
  assert.match(page, /Movement saved as pending\. Inventory is unchanged until synchronization commits it/);
  assert.match(page, /if \(isDemoMode\(\) && operation === "opening"\)/);
  assert.doesNotMatch(page, /recorded locally/);
  assert.match(page, /fetchInventoryData\(\)/);
  assert.match(page, /Cost layers/);
  assert.match(page, /Purchase history/);
  assert.match(page, /positive received quantity/);
});

test("the normal shop shell has four sections and groups secondary workflows", async () => {
  const nav = await fs.readFile(new URL("../components/Nav.js", import.meta.url), "utf8");
  const links = await fs.readFile(new URL("../components/SectionLinks.js", import.meta.url), "utf8");
  assert.match(nav, /href="\/inventory">Inventory/);
  assert.match(nav, /href="\/pos">Sales/);
  assert.match(nav, /href="\/finance">Finance/);
  assert.match(nav, /href="\/financials">Reports/);
  assert.doesNotMatch(nav, /href="\/(staff|register|expenses|purchases)"/);
  assert.match(links, /Purchases & receiving/);
  assert.match(links, /Sales & returns/);
  assert.match(links, /Expenses/);
  assert.match(links, /Cash register/);
});

test("operational product editing uses the shared product boundary instead of device-only products", async () => {
  const page = await fs.readFile(new URL("../pages/manage.js", import.meta.url), "utf8");
  assert.match(page, /fetchSharedProducts\(\)/);
  assert.match(page, /callProductAdminOperation\(request\)/);
  assert.match(page, /if \(supabaseEnabled && !isDemoMode\(\)\)/);
});

test("operational expenses use signed reads and trusted idempotent writes", async () => {
  const page = await fs.readFile(new URL("../pages/expenses.js", import.meta.url), "utf8");
  assert.match(page, /fetchFinanceData\(\)/);
  assert.match(page, /callTrustedOperation\("record-expense", request\)/);
  assert.match(page, /Retry uses the same operation ID/);
  assert.match(page, /It is not recorded until synchronization commits it/);
});

test("operational sales and financial reports use shared authoritative reads", async () => {
  const pos = await fs.readFile(new URL("../pages/pos.js", import.meta.url), "utf8");
  const sales = await fs.readFile(new URL("../pages/sales.js", import.meta.url), "utf8");
  const financials = await fs.readFile(new URL("../pages/financials.js", import.meta.url), "utf8");
  const server = await fs.readFile(new URL("../lib/server/access.js", import.meta.url), "utf8");
  assert.doesNotMatch(pos, /pack\/loose checkout is restricted/);
  assert.match(sales, /fetchFinancialData/);
  assert.match(sales, /callTrustedOperation\("return"/);
  assert.match(financials, /fetchFinancialData/);
  assert.match(financials, /Authoritative owner view/);
  assert.match(server, /operation === "financials"/);
  assert.match(server, /sale_lines/);
  assert.match(server, /customer_returns/);
});
