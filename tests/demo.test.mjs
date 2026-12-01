import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installMemoryStorage } from "./helpers.mjs";

const env = installMemoryStorage();
const tab = installMemoryStorage();
// installMemoryStorage replaces window; keep independent local/tab stores.
globalThis.window = { localStorage: env.storage, sessionStorage: tab.storage };
tab.storage.setItem("crystal_demo_mode_v1", "demo");
const { DEMO_KEY, MODE_KEY, DEMO_CHECKOUT_KEY, isDemoMode, selectDataMode, checkoutStorageKey } = await import("../lib/dataMode.js");
const { createDemoStorage } = await import("../lib/demoStorage.js");
const store = await import("../lib/store.js");
const { syncEngine } = await import("../lib/sync.js");
const cloud = await import("../lib/supabase.js");
const { summarizeSales, normalizeSale } = await import("../lib/salesHistory.js");

function businessSnapshot() { return [...env.mem].filter(([k]) => k !== DEMO_KEY); }
let before;
beforeEach(() => {
  env.reset(); tab.reset();
  env.mem.set("crystal_items", JSON.stringify([{ id: "seed-1", name: "Existing", price: 999, active: false, sku: "SYNTHETIC-SKU", quantity: 17 }]));
  env.mem.set("crystal_inventory", "{malformed but preserve");
  env.mem.set("crystal_sales", JSON.stringify([{ id: "live-sale", synced: false, lines: [{ itemId: "seed-1", unitPrice: 321, qty: 2 }], total: 642 }]));
  for (const key of ["crystal_pending_ops", "crystal_checkout", "crystal_settings", "crystal_catalog_conflicts", "unknown-settings"]) env.mem.set(key, `raw-${key}`);
  tab.mem.set("crystal_checkout", "raw business cart");
  tab.mem.set(MODE_KEY, "demo");
  before = businessSnapshot();
});

const valid = { id: "fixture", name: "Synthetic", price: 10, active: true };

test("demo reads never initialize data or copy business records", () => {
  assert.equal(isDemoMode(), true);
  assert.deepEqual(store.getItems(), []);
  assert.deepEqual(store.getSales(), []);
  assert.equal(env.mem.has(DEMO_KEY), false);
  assert.deepEqual(businessSnapshot(), before);
});

test("explicit loading reuses sample data in its own boundary; repeating does not duplicate or overwrite demo edits", () => {
  assert.equal(store.loadDemoData().added, 88);
  const items = store.getItems();
  assert.ok(items.every((r) => r.id.startsWith("demo-") && r.name.startsWith("[Demo]") && r.baseUnit === null));
  store.upsertItem({ id: items[0].id, price: 11, active: false });
  assert.equal(store.loadDemoData().added, 0);
  assert.equal(store.getItems().length, 88);
  assert.equal(store.getItems()[0].price, 11);
  assert.equal(store.getItems()[0].active, false);
  assert.deepEqual(businessSnapshot(), before);
});

test("demo sales, snapshots, edits and backups are isolated from business totals and queues", async () => {
  store.loadDemoData([valid]);
  const result = store.addSale({ id: store.newSaleId(), lines: [{ itemId: "demo-fixture", name: "Synthetic", qty: 1, unitPrice: 10, lineTotal: 10 }], total: 10, amountReceived: 20, change: 10 });
  assert.equal(result.ok, true);
  assert.equal(result.record.demo, true);
  assert.ok(result.record.id.startsWith("demo-sale-"));
  assert.equal(summarizeSales(store.getSales().map(normalizeSale)).revenue, 10);
  assert.equal(summarizeSales(store.getBusinessSales().map(normalizeSale)).revenue, 642);
  assert.deepEqual(store.getPendingSales(), []);
  assert.equal(syncEngine.pendingCount(), 1, "only the one business sale is in the real queue");
  store.markSalesSynced(["live-sale", result.record.id]);
  assert.equal(cloud.CLOUD_WRITES_ENABLED, false);
  for (const r of await Promise.all([cloud.fetchCloudItems(), cloud.upsertCloudItems(store.getItems()), cloud.insertSalesIgnoringDuplicates(store.getSales()), cloud.fetchExistingSaleIds([result.record.id]), syncEngine.syncNow()])) assert.equal(r.ok, false);
  assert.equal(store.applyCloudPull({ added: [valid], changed: [] }).ok, false);
  assert.equal(store.applyItemsImport({ updates: [], creates: [], noId: [] }).ok, false);
  assert.deepEqual(Object.keys(store.exportBackup().keys), [DEMO_KEY]);
  assert.equal(store.exportBackup().app, "crystal-shop-pos-demo");
  assert.deepEqual(businessSnapshot(), before);
});

test("reset requires confirmation and clears only recognized demo collections", () => {
  store.loadDemoData([valid]);
  const raw = env.mem.get(DEMO_KEY);
  assert.equal(store.resetDemoData().ok, false);
  assert.equal(env.mem.get(DEMO_KEY), raw);
  assert.equal(store.resetDemoData({ confirmed: true }).ok, true);
  assert.deepEqual(store.getItems(), []);
  assert.deepEqual(store.getSales(), []);
  assert.equal(tab.mem.get("crystal_checkout"), "raw business cart");
  assert.deepEqual(businessSnapshot(), before);
  assert.equal(store.loadDemoData([valid]).added, 1);
});

test("invalid or duplicate demo records fail without partial loading", () => {
  for (const rows of [[valid, { ...valid }], [{ ...valid, price: null }], [{ ...valid, price: -1 }], [null], {}, [{ ...valid, active: "unknown" }]]) {
    const result = store.loadDemoData(rows);
    assert.equal(result.ok, false);
    assert.equal(env.mem.has(DEMO_KEY), false);
    assert.deepEqual(businessSnapshot(), before);
  }
});

test("malformed or unrecognized demo storage is preserved on load, edit, sale and reset", () => {
  for (const raw of ["{broken", "[]", JSON.stringify({ items: [], sales: [] }), JSON.stringify({ app: "crystal-shop-pos-demo", version: 1, items: {}, sales: [] })]) {
    env.mem.set(DEMO_KEY, raw);
    assert.equal(store.loadDemoData().ok, false);
    assert.equal(store.upsertItem({ name: "Test", price: 1 }).ok, false);
    assert.equal(store.resetDemoData({ confirmed: true }).ok, false);
    assert.ok(store.getSalesReadError());
    assert.equal(env.mem.get(DEMO_KEY), raw);
    assert.deepEqual(businessSnapshot(), before);
  }
});

test("failed demo writes/reset leave prior demo and all business data intact", () => {
  store.loadDemoData([valid]);
  const demoBefore = env.mem.get(DEMO_KEY);
  env.setFailWrites(true);
  assert.equal(store.loadDemoData([{ ...valid, id: "other" }]).ok, false);
  assert.equal(store.upsertItem({ id: "demo-fixture", price: 50 }).ok, false);
  assert.equal(store.resetDemoData({ confirmed: true }).ok, false);
  env.setFailWrites(false);
  assert.equal(env.mem.get(DEMO_KEY), demoBefore);
  assert.deepEqual(businessSnapshot(), before);
});

test("mode selection never changes this document's dataset; switching preserves business carts", () => {
  assert.equal(checkoutStorageKey(), DEMO_CHECKOUT_KEY);
  assert.equal(selectDataMode("business", tab.storage).ok, true);
  assert.equal(isDemoMode(), true, "old pending callbacks remain bound to demo until a reload");
  store.loadDemoData([valid]);
  assert.equal(store.getItems()[0].id, "demo-fixture");
  assert.equal(tab.mem.get("crystal_checkout"), "raw business cart");
  tab.setFailWrites(true);
  assert.equal(selectDataMode("demo", tab.storage).ok, false);
  tab.setFailWrites(false);
  assert.equal(selectDataMode("invalid", tab.storage).ok, false);
  assert.deepEqual(businessSnapshot(), before);
});

test("demo reset/load use only one dedicated key, with no live initialization", () => {
  const log = [];
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { log.push(k); mem.set(k, v); } };
  const demo = createDemoStorage(storage);
  assert.deepEqual(demo.read("items"), []);
  assert.equal(log.length, 0);
  demo.load([valid]);
  demo.reset({ confirmed: true });
  assert.deepEqual(log, [DEMO_KEY, DEMO_KEY]);
});
