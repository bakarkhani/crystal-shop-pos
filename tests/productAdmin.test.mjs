import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const read = (path) => fs.readFile(new URL(path, import.meta.url), "utf8");

test("migration 020 is owner-only, idempotent and never mutates inventory or finance", async () => {
  const sql = await read("../supabase/phase-8d/020_trusted_product_administration.sql");
  assert.match(sql, /trusted_require_owner\(\)/);
  assert.match(sql, /trusted_reserve_operation/);
  assert.match(sql, /trusted_complete_operation/);
  assert.match(sql, /SKU is already assigned/);
  assert.match(sql, /barcode is already assigned/);
  assert.match(sql, /product_variant_id/);
  assert.match(sql, /product_variants_sku_ci_unique/);
  assert.match(sql, /product_variants_barcode_ci_unique/);
  assert.match(sql, /expected_item_updated_at/);
  assert.match(sql, /product changed by another device/);
  assert.match(sql, /pack quantity cannot change after stock or transaction history exists/);
  assert.match(sql, /drop policy if exists items_staff_read/);
  assert.match(sql, /drop policy if exists variants_staff_read/);
  assert.doesNotMatch(sql, /(insert into|update|delete from) public\.(inventory_balances|inventory_movements|inventory_cost_pools|sales|purchase_invoices|expenses)/i);
  assert.match(sql, /revoke all on function public\.trusted_manage_product\(jsonb\) from public,anon,authenticated,service_role/);
});

test("product acceptance assertions cover stable IDs, retries, authorization and unchanged stock", async () => {
  const sql = await read("../supabase/testing/phase8d3_product_admin_020_assertions.sql");
  assert.match(sql, /identical replay changed result/);
  assert.match(sql, /update changed stable IDs/);
  assert.match(sql, /duplicate SKU was accepted/);
  assert.match(sql, /cashier product mutation was accepted/);
  assert.match(sql, /product administration changed stock or financial state/);
  assert.match(sql, /rollback;/);
});

test("shared product UI uses protected reads and the dedicated default-off gateway", async () => {
  const page = await read("../pages/manage.js");
  const client = await read("../lib/supabase.js");
  const server = await read("../lib/server/trustedRpc.js");
  assert.match(page, /fetchSharedProducts\(\)/);
  assert.match(page, /callProductAdminOperation\(request\)/);
  assert.match(page, /Retry uses the same operation ID/);
  assert.doesNotMatch(page, /Shared product editing is not enabled yet/);
  assert.match(client, /NEXT_PUBLIC_POS_PRODUCT_ADMIN_ENABLED/);
  assert.match(server, /POS_PRODUCT_ADMIN_ENABLED/);
});

test("stock receiving uses authoritative inventory read and existing trusted receive/finalize contracts", async () => {
  const page = await read("../pages/inventory.js");
  const purchase = await read("../pages/purchases.js");
  const server = await read("../lib/server/access.js");
  assert.match(page, /fetchInventoryData/);
  assert.match(page, /callTrustedOperation\(trustedOperation, request\)/);
  assert.match(page, /Inventory movement committed and cost recorded/);
  assert.match(purchase, /callTrustedOperation\("finalize-purchase"/);
  assert.match(purchase, /callTrustedOperation\("create-supplier"/);
  assert.match(server, /operation === "inventory"/);
  assert.match(server, /inventory_cost_pools/);
  assert.match(server, /purchase_invoice_lines/);
});

test("launch backup uses owner-only shared database export and restore tooling", async () => {
  const server = await read("../lib/server/access.js");
  const api = await read("../pages/api/backup.js");
  const manage = await read("../pages/manage.js");
  const script = await read("../scripts/verify-backup-restore.ps1");
  assert.match(api, /createProtectedReadHandler\("backup"\)/);
  assert.match(server, /operation === "backup"/);
  assert.match(server, /inventory_cost_pools/);
  assert.match(server, /purchase_invoice_lines/);
  assert.match(server, /customer_returns/);
  assert.match(manage, /Download shared database backup/);
  assert.match(script, /Restored counts do not match source counts/);
});
