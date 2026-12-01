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
