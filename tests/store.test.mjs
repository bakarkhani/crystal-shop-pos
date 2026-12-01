import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installMemoryStorage } from "./helpers.mjs";

const env = installMemoryStorage();
const store = await import("../lib/store.js");
const { planCatalogPull } = await import("../lib/catalogSync.js");
const { buildSeedItems, SEED_PRODUCTS } = await import("../lib/seedData.js");
const { planPreparedCatalogImport } = await import("../lib/catalogImport.js");

beforeEach(() => {
  env.reset();
  // Explicit synthetic fixture setup; application reads never seed records.
  env.mem.set("crystal_items", JSON.stringify(buildSeedItems()));
});

test("seed ids are frozen literals identical to the pre-change baseline", () => {
  const baseline = JSON.parse(fs.readFileSync(new URL("./fixtures/seed-baseline.json", import.meta.url), "utf8"));
  const now = buildSeedItems().map(({ updatedAt, ...rest }) => rest);
  assert.deepEqual(now, baseline);
  assert.equal(new Set(SEED_PRODUCTS.map((p) => p.id)).size, 88);
  // Calling twice must not shift ids (the old module counter produced seed-89…).
  assert.deepEqual(buildSeedItems().map((i) => i.id), buildSeedItems().map((i) => i.id));
  const src = fs.readFileSync(new URL("../lib/seedData.js", import.meta.url), "utf8");
  assert.ok(!/next\(\)|let id = 1/.test(src), "no positional id counter");
  assert.ok(!/piece/i.test(src.replace(/\/\/.*$/gm, "")), "seed data assigns no selling unit");
});

test("explicit product fixtures normalize without inventing units; unreadable data is untouched", () => {
  const items = store.getItems();
  assert.equal(items.length, 88);
  assert.ok(items.every((i) => i.active === true && i.baseUnit === null && i.unitVerifiedAt === null && i.cost === null));
  assert.equal(store.productReadiness(items[0]).code, "unit_unverified");
  env.mem.set("crystal_items", "{broken");
  assert.deepEqual(store.getItems(), []);
  assert.equal(env.mem.get("crystal_items"), "{broken", "unreadable data left untouched");
  assert.equal(store.upsertItem({ name: "X", price: 1 }).ok, false);
  assert.equal(env.mem.get("crystal_items"), "{broken");
});

test("invalid stored price is null (not sellable), never 0", () => {
  env.mem.set("crystal_items", JSON.stringify([{ id: "a", name: "A", price: "abc" }]));
  assert.equal(store.getItems()[0].price, null);
});

test("editing one product leaves every other stored record exactly as it was", () => {
  const raw = [
    { id: "a", name: "A", price: "abc", weird: 1 },
    { id: "b", name: "B", price: 5 },
  ];
  env.mem.set("crystal_items", JSON.stringify(raw));
  assert.equal(store.upsertItem({ id: "b", name: "B2", price: 6 }).ok, true);
  const after = JSON.parse(env.mem.get("crystal_items"));
  assert.deepEqual(after[0], raw[0]);
  assert.equal(after[1].name, "B2");
});

test("unit verification is explicit and is cleared when the unit changes", () => {
  store.getItems();
  let r = store.upsertItem({ id: "seed-1", baseUnit: "piece" });
  assert.equal(r.item.unitVerifiedAt, null, "setting a unit alone doesn't verify it");
  r = store.upsertItem({ id: "seed-1", unitVerified: true });
  assert.ok(r.item.unitVerifiedAt);
  assert.equal(store.productReadiness(r.item).code, "unit_verified");
  r = store.upsertItem({ id: "seed-1", baseUnit: "pack" });
  assert.equal(r.item.unitVerifiedAt, null);
});

test("archive/restore instead of delete; archived products hidden from search", () => {
  store.getItems();
  store.setItemActive("seed-1", false);
  assert.equal(store.getItems().length, 88, "nothing deleted");
  assert.ok(!store.searchItems("").some((i) => i.id === "seed-1"));
  assert.ok(store.searchItems("", { includeInactive: true }).some((i) => i.id === "seed-1"));
  assert.equal(store.productReadiness(store.getItems()[0]).code, "inactive");
  store.setItemActive("seed-1", true);
  assert.ok(store.searchItems("").some((i) => i.id === "seed-1"));
  assert.equal("deleteItem" in store, false, "no hard delete export");
});

test("isUnmodifiedSeed recognises untouched seed products only", () => {
  const items = store.getItems();
  assert.equal(store.isUnmodifiedSeed(items[0]), true);
  store.upsertItem({ id: "seed-1", price: 85 });
  assert.equal(store.isUnmodifiedSeed(store.getItems()[0]), false);
  assert.equal(store.isUnmodifiedSeed({ id: "local-1", name: "x", price: 1 }), false);
});

test("variant metadata and pricing limits persist without activating inventory", () => {
  const result = store.upsertItem({
    id: "seed-1",
    productFamily: "Care Baby",
    diaperStyle: "taped",
    packType: "Large Pack",
    piecesPerPack: 72,
    sku: "POS-CARE-1",
    regularPackPrice: 2450,
    minimumPackPrice: 2400,
    regularLoosePrice: 35,
    minimumLoosePrice: 30,
    pendingReview: true,
  });
  assert.equal(result.ok, true);
  const item = store.getItems().find((i) => i.id === "seed-1");
  assert.equal(item.piecesPerPack, 72);
  assert.equal(item.packType, "Large Pack");
  assert.equal(item.regularPackPrice, 2450);
  assert.equal(item.minimumPackPrice, 2400);
  assert.equal(item.pendingReview, true);
  assert.equal(item.active, true, "editing metadata does not silently change archive state");
  assert.equal(store.upsertItem({ id: "seed-1", minimumPackPrice: 2500 }).ok, false);
});

test("prepared catalog apply creates inactive drafts and preserves existing IDs", () => {
  const csv = [
    "productFamily,brand,category,diaperStyle,packType,size,manufacturerVariant,piecesPerPack,proposedPhysicalShopPricePKR,loosePieceSellingPricePKR,existingPosId,proposedPosId,proposedSku,barcode,imageStatus,approvalStatus,conflictNotes,sourceReference",
    "Synthetic Family,Synthetic,Baby Diapers,,Full Pack,XL,,72,2450,35,,review-synthetic-xl,POS-SYNTHETIC-XL,,placeholder,APPROVED,,fixture",
    "Care Baby,Care Baby,Baby Diapers,,Full Pack,NB,,84,100,25,seed-1,review-seed-1,POS-SEED-1,,placeholder,APPROVED,,fixture",
  ].join("\n");
  const plan = planPreparedCatalogImport(store.getItems(), csv);
  assert.equal(plan.approved.length, 1);
  assert.equal(plan.conflicts.length, 1);
  const applied = store.applyPreparedCatalogImport(plan);
  assert.deepEqual(applied, { ok: true, created: 1, updated: 0, skipped: 1 });
  const draft = store.getItems().find((i) => i.id === "review-synthetic-xl");
  assert.equal(draft.active, false);
  assert.equal(draft.pendingReview, true);
  assert.equal(draft.regularPackPrice, 2450);
  assert.equal(draft.regularLoosePrice, 35);
  assert.equal(store.getItems().find((i) => i.id === "seed-1").name, "Care Baby");
});

test("CSV parser: quotes, embedded newlines, CRLF, BOM", () => {
  const rows = store.parseCSV('﻿id,name\r\n1,"Line1\nLine2"\r\n2,"He said ""hi"", ok"\n');
  assert.deepEqual(rows.map((r) => r.values), [["id", "name"], ["1", "Line1\nLine2"], ["2", 'He said "hi", ok']]);
  assert.equal(rows[2].line, 4, "line numbers account for embedded newlines");
});

test("CSV export keeps the 8 legacy columns first and round-trips tricky values", () => {
  const items = [{ id: "x", name: 'A, "B"', brand: "", category: "C", size: "", price: 12.5, note: "n1\nn2", updatedAt: "t" }];
  const csv = store.itemsToCSV(items);
  assert.equal(csv.split("\n")[0], "id,name,brand,category,size,price,note,updatedAt,active,base_unit,unit_status,regular_pack_price,minimum_pack_price,regular_loose_price,minimum_loose_price,authorized_discount_percent,authorized_discount_amount");
  const rows = store.parseCSV(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].values[1], 'A, "B"');
  assert.equal(rows[1].values[6], "n1\nn2");
  assert.equal(rows[1].values[10], "unverified");
});

test("CSV import plan: match by id, absent columns unchanged, id-less skipped, invalid reported", () => {
  const existing = store.getItems();
  const csv = [
    " ID , Price ", // only id + price columns, padded headers
    "seed-1,90",
    "seed-2,abc",
    "seed-3,56",
    "seed-4,70",
    "seed-4,71",
    ",10",
  ].join("\n");
  const plan = store.planItemsImport(existing, csv);
  assert.equal(plan.updates.length, 1);
  assert.deepEqual(plan.updates[0], { line: 2, id: "seed-1", label: "(no name)", changes: { price: 90 } });
  assert.equal(plan.unchanged, 1, "seed-3 already 56");
  assert.equal(plan.invalid.length, 4, "abc price, duplicate seed-4 ×2, id-less without name");
  const res = store.applyItemsImport(plan);
  assert.equal(res.ok, true);
  const after = store.getItems().find((i) => i.id === "seed-1");
  assert.equal(after.price, 90);
  assert.equal(after.name, "Care Baby", "absent name column left unchanged");
  assert.equal(after.note, "Large Pack / Best");
  assert.equal(store.getItems().find((i) => i.id === "seed-2").price, 70, "invalid row not applied, not zeroed");
});

test("CSV import: id-less rows added only when explicitly requested; CSV units never verified", () => {
  const existing = store.getItems();
  const csv = "id,name,price,base_unit\n,New Thing,15,piece\nseed-1,Care Baby,84,pack";
  const plan = store.planItemsImport(existing, csv);
  assert.equal(plan.noId.length, 1);
  store.applyItemsImport(plan, { includeNoId: false });
  assert.equal(store.getItems().length, 88);
  store.applyItemsImport(store.planItemsImport(store.getItems(), csv), { includeNoId: true });
  const all = store.getItems();
  assert.equal(all.length, 89);
  assert.ok(all.find((i) => i.name === "New Thing").id.startsWith("item-"));
  const s1 = all.find((i) => i.id === "seed-1");
  assert.equal(s1.baseUnit, "pack");
  assert.equal(s1.unitVerifiedAt, null);
});

test("CSV without an id column is rejected as a whole", () => {
  const plan = store.planItemsImport(store.getItems(), "name,price\nA,1");
  assert.equal(plan.invalid.length, 1);
  assert.equal(plan.updates.length + plan.creates.length + plan.noId.length, 0);
});

test("addSale is idempotent per checkout id and verifies the write", () => {
  const sale = { id: "sale-fixed", lines: [{ itemId: "seed-1", qty: 1, unitPrice: 84, lineTotal: 84 }], total: 84, amountReceived: 100, change: 16 };
  const a = store.addSale(sale);
  const b = store.addSale(sale);
  assert.equal(a.ok, true);
  assert.equal(b.duplicate, true);
  assert.equal(store.getSales().length, 1);
  env.setFailWrites(true);
  const c = store.addSale({ ...sale, id: "sale-2" });
  env.setFailWrites(false);
  assert.equal(c.ok, false, "write failure reported, not pretended");
  assert.equal(store.getSales().length, 1);
});

test("addSale never writes over unreadable sales data", () => {
  env.mem.set("crystal_sales", "{not json");
  const r = store.addSale({ lines: [], total: 1, amountReceived: 1, change: 0 });
  assert.equal(r.ok, false);
  assert.equal(env.mem.get("crystal_sales"), "{not json");
  env.mem.set("crystal_sales", "{}");
  assert.equal(store.addSale({ lines: [], total: 1, amountReceived: 1, change: 0 }).ok, false);
  assert.equal(env.mem.get("crystal_sales"), "{}");
});

test("pending sales skip corrupted entries; backup keeps raw data and excludes sessions", () => {
  env.reset();
  env.mem.set("crystal_sales", JSON.stringify([{ id: "s1", synced: false }, null, "junk", { id: "s2", synced: true }]));
  env.mem.set("crystal_session", "secret-session");
  env.mem.set("crystal_staff_profile", "{}");
  env.mem.set("sb-abc-auth-token", "token");
  assert.deepEqual(store.getPendingSales().map((s) => s.id), ["s1"]);
  const b = store.exportBackup();
  assert.deepEqual(Object.keys(b.keys).sort(), ["crystal_sales"]);
  assert.equal(b.keys.crystal_sales, env.mem.get("crystal_sales"), "raw string, unchanged");
});

test("cloud pull keeps device-only products and local fields; never touches sales", () => {
  store.getItems();
  store.upsertItem({ id: "seed-2", baseUnit: "piece", unitVerified: true, cost: 30 });
  env.mem.set("crystal_sales", JSON.stringify([{ id: "keep", synced: false }]));
  env.mem.set("crystal_pending_ops", "raw pending recovery");
  env.mem.set("crystal_checkout", "raw checkout recovery");
  const plan = planCatalogPull(store.getItems(), [
    { id: "cloud-1", name: "Cloud", price: 5, active: false, updated_at: "2026-01-01T00:00:00Z" },
    { id: "seed-2", name: "Care Baby", price: 72, active: true, updated_at: "2026-01-02T00:00:00Z" },
    { id: "bad", name: "Bad", price: null, active: true },
  ]);
  assert.equal(store.applyCloudPull(plan).ok, true);
  const items = store.getItems();
  assert.equal(items.length, 89);
  const s2 = items.find((i) => i.id === "seed-2");
  assert.equal(s2.price, 70, "differing local product is not overwritten");
  assert.equal(s2.baseUnit, "piece");
  assert.equal(s2.cost, 30);
  assert.equal(items.find((i) => i.id === "cloud-1").active, false);
  assert.equal(env.mem.get("crystal_pending_ops"), "raw pending recovery");
  assert.equal(env.mem.get("crystal_checkout"), "raw checkout recovery");
  assert.equal(env.mem.get("crystal_sales"), JSON.stringify([{ id: "keep", synced: false }]));
});


test("malformed CSV and duplicate headers cannot change products", () => {
  const before = JSON.stringify(store.getItems());
  for (const csv of ['id,name,price\nseed-1,"unfinished,9', 'id,name,price,price\nseed-1,A,9,8']) {
    const plan = store.planItemsImport(store.getItems(), csv);
    assert.equal(plan.invalid.length, 1);
    assert.equal(plan.updates.length, 0);
  }
  assert.equal(JSON.stringify(store.getItems()), before);
});

test("sale boundary rejects invalid or inconsistent new amounts, keeps legacy data", () => {
  env.mem.set("crystal_sales", JSON.stringify([null, { id: "legacy", total: -1 }]));
  const before = env.mem.get("crystal_sales");
  const valid = { id: "new", lines: [{ itemId: "seed-1", qty: 1, unitPrice: 10 }], total: 10, amountReceived: 10, change: 0 };
  for (const bad of [{ ...valid, total: 1 }, { ...valid, amountReceived: 2 }, { ...valid, lines: [] }, { ...valid, change: -9 }]) {
    assert.equal(store.addSale(bad).ok, false);
    assert.equal(env.mem.get("crystal_sales"), before);
  }
});


test("unknown archive IDs and invalid new products never create invented records", () => {
  const before = JSON.stringify(store.getItems());
  assert.equal(store.setItemActive("missing", false).ok, false);
  for (const item of [{ name: "Missing price" }, { name: "Bad price", price: -1 }, { price: 5 }]) {
    assert.equal(store.upsertItem(item).ok, false);
  }
  assert.equal(JSON.stringify(store.getItems()), before);
});


test("cloud apply detects IDs added after preview and never overwrites recovery or raw damaged records", () => {
  env.mem.set("crystal_items", JSON.stringify([null, "damaged", { id: "existing", name: "Keep", price: 9, active: false, custom: "keep" }]));
  env.mem.set("crystal_sales", "[null,{\"id\":\"pending\",\"synced\":false,\"lines\":[{\"unitPrice\":99}]}]");
  env.mem.set("crystal_pending_ops", "do not touch");
  const plan = planCatalogPull(store.getItems(), [{ id: "new", name: "New", price: 4, active: true }]);
  const raw = JSON.parse(env.mem.get("crystal_items"));
  raw.push({ id: "new", name: "Local edit after preview", price: 12, active: false });
  env.mem.set("crystal_items", JSON.stringify(raw));
  const before = [...env.mem];
  const res = store.applyCloudPull(plan);
  assert.equal(res.ok, true);
  assert.equal(res.added, 0);
  assert.equal(res.conflicts, 1);
  assert.deepEqual([...env.mem], before, "no storage writes when nothing can be added");
});

test("cloud apply rejects legacy overwrite plans and corrupted collections without writing", () => {
  store.getItems();
  const before = env.mem.get("crystal_items");
  assert.equal(store.applyCloudPull({ added: [], changed: [{ id: "seed-1", after: { price: 0 } }] }).ok, false);
  assert.equal(env.mem.get("crystal_items"), before);
  env.mem.set("crystal_items", "{broken");
  assert.equal(store.applyCloudPull({ added: [], changed: [] }).ok, false);
  assert.equal(env.mem.get("crystal_items"), "{broken");
});


test("valid cloud additions preserve every unrelated raw record and recovery key byte-for-byte", () => {
  const existing = [null, "damaged", { id: "keep", name: "Keep", price: 7, active: false, custom: { keep: true }, cost: 3 }];
  env.mem.set("crystal_items", JSON.stringify(existing));
  env.mem.set("crystal_sales", JSON.stringify([{ id: "legacy", total: 13, lines: [{ itemId: "keep", unitPrice: 13 }], synced: false }, null]));
  env.mem.set("crystal_pending_ops", "{unparsed recovery");
  env.mem.set("crystal_checkout", "unparsed checkout");
  const otherKeys = [...env.mem].filter(([k]) => k !== "crystal_items");
  const plan = planCatalogPull(store.getItems(), [
    { id: "new", name: "New", price: "2.5", active: false },
    { id: "bad", name: "Bad", price: null, active: true },
  ]);
  assert.equal(plan.invalid.length, 1);
  assert.equal(store.applyCloudPull(plan).added, 1);
  const after = JSON.parse(env.mem.get("crystal_items"));
  assert.deepEqual(after.slice(0, existing.length), existing);
  assert.equal(after.at(-1).id, "new");
  assert.equal(after.at(-1).active, false);
  assert.deepEqual([...env.mem].filter(([k]) => k !== "crystal_items"), otherKeys);
});


test("missing and empty live catalogs remain empty without automatic writes", () => {
  env.reset();
  assert.deepEqual(store.getItems(), []);
  assert.deepEqual([...env.mem], []);
  env.mem.set("crystal_items", "[]");
  assert.deepEqual(store.getItems(), []);
  assert.equal(env.mem.get("crystal_items"), "[]");
});


test("business views and backup never merge a demo workspace into existing records", () => {
  env.mem.set("crystal_demo_workspace_v1", JSON.stringify({ app: "crystal-shop-pos-demo", version: 1, items: [{ id: "demo-only", name: "[Demo] Test", price: 1 }], sales: [{ id: "demo-sale", total: 1 }] }));
  const catalog = env.mem.get("crystal_items");
  env.mem.set("crystal_sales", JSON.stringify([{ id: "business", total: 25, synced: false }]));
  assert.equal(store.getItems().length, 88);
  assert.ok(!store.getItems().some((i) => i.id === "demo-only"));
  assert.deepEqual(store.getSales().map((s) => s.id), ["business"]);
  assert.equal(env.mem.get("crystal_items"), catalog);
  assert.ok(!Object.hasOwn(store.exportBackup().keys, "crystal_demo_workspace_v1"));
});


test("explicit demo load/reset from business mode never switches or overwrites business storage", () => {
  env.mem.set("crystal_sales", "[null,{\"id\":\"pending\",\"synced\":false}]");
  env.mem.set("crystal_inventory", "raw inventory");
  env.mem.set("crystal_pending_ops", "raw recovery");
  const before = [...env.mem];
  assert.equal(store.loadDemoData().added, 88);
  assert.equal(store.getItems()[0].id, "seed-1", "still reading business dataset until explicit mode switch/reload");
  assert.deepEqual([...env.mem].filter(([k]) => k !== "crystal_demo_workspace_v1"), before);
  assert.equal(store.resetDemoData({ confirmed: true }).ok, true);
  assert.deepEqual([...env.mem].filter(([k]) => k !== "crystal_demo_workspace_v1"), before);
});
