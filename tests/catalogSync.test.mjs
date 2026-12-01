import { test } from "node:test";
import assert from "node:assert/strict";
import { planCatalogPush, planCatalogPull, applyCatalogPull } from "../lib/catalogSync.js";

const item = (id, price, updatedAt, extra = {}) => ({ id, name: id, brand: "", category: "C", size: "", price, note: "", updatedAt, ...extra });
const cloud = (id, price, updated_at) => ({ id, name: id, brand: "", category: "C", size: "", price, note: "", updated_at, active: true });

test("push: only new or clearly newer products; seeds and conflicts never uploaded", () => {
  const local = [
    item("new", 5, "2026-01-02T00:00:00Z"),
    item("newer", 6, "2026-01-03T00:00:00Z"),
    item("older", 7, "2026-01-01T00:00:00Z"),
    item("same", 8, "2026-01-01T00:00:00Z"),
    item("seed-1", 84, "2026-10-27T00:00:00Z"),
    item("noTime", 9, "garbage"),
    item("badPrice", null, "2026-01-05T00:00:00Z"),
  ];
  const cloudRows = [cloud("newer", 1, "2026-01-02T00:00:00Z"), cloud("older", 1, "2026-01-02T00:00:00Z"), cloud("same", 8, "2025-01-01T00:00:00Z"), cloud("seed-1", 90, "2026-01-01T00:00:00Z"), cloud("noTime", 1, "2026-01-01T00:00:00Z")];
  const plan = planCatalogPush(local, cloudRows, (i) => i.id === "seed-1");
  assert.deepEqual(plan.toPush.map((i) => i.id), ["new", "newer"]);
  assert.deepEqual(plan.conflicts.map((c) => c.id), ["older", "noTime"]);
  assert.deepEqual(plan.skippedSeed, ["seed-1"], "an unedited seed never overwrites the cloud price");
  assert.equal(plan.unchanged, 1);
  assert.deepEqual(plan.invalid.map((i) => i.id), ["badPrice"]);
});

test("pull: valid new records preserve IDs, archive state and unverified local metadata", () => {
  const raw = [item("local", 3, "t", { active: false, cost: 2, extra: "keep" }), null, "broken"];
  const before = JSON.stringify(raw);
  const rows = [cloud("new", "4.25", "2026-01-01T00:00:00Z"), { ...cloud("archived", 0, "t"), active: false }];
  const plan = planCatalogPull(raw, rows);
  const out = applyCatalogPull(raw, plan);
  assert.equal(plan.added.length, 2);
  assert.equal(JSON.stringify(raw), before);
  assert.deepEqual(out.slice(0, 3), raw);
  assert.deepEqual(out.slice(3).map((i) => [i.id, i.price, i.active]), [["new", 4.25, true], ["archived", 0, false]]);
  assert.equal(out[3].baseUnit, null);
  assert.equal(out[3].cost, null);
  assert.equal(applyCatalogPull(out, plan).length, out.length, "reapplying never duplicates IDs");
});

test("pull: malformed records and invalid prices are isolated, with sanitized reasons", () => {
  const badPrices = [undefined, null, "", "  ", true, false, [], {}, -1, "-2", NaN, Infinity, "Infinity", "NaN", "oops", "0x10"];
  const rows = badPrices.map((price, n) => ({ ...cloud(`bad-${n}`, price, "t") }));
  rows.push(null, "junk", [], { ...cloud("noName", 1, "t"), name: {} }, cloud("good", 5, "t"));
  const plan = planCatalogPull([], rows);
  assert.deepEqual(plan.added.map((r) => r.id), ["good"]);
  assert.equal(plan.invalid.length, badPrices.length + 4);
  assert.ok(plan.invalid.every((r) => typeof r.reason === "string" && r.row > 0));
  assert.ok(!JSON.stringify(plan.invalid).includes("oops"));
  for (const malformed of [null, {}, "bad response"]) {
    assert.equal(planCatalogPull([], malformed).invalid.length, 1);
  }
});

test("pull: archive representations are explicit; absent or invalid state never activates additions", () => {
  for (const active of [false, 0, "0", "false", " FALSE "]) {
    assert.equal(applyCatalogPull([], planCatalogPull([], [{ ...cloud("a", 1, "t"), active }]))[0].active, false);
  }
  for (const active of [true, 1, "1", "true"]) {
    assert.equal(planCatalogPull([], [{ ...cloud("a", 1, "t"), active }]).added[0].active, true);
  }
  for (const active of [null, undefined, "", "archived", {}, 2]) {
    assert.equal(planCatalogPull([], [{ ...cloud("a", 1, "t"), active }]).invalid.length, 1);
  }
  const missing = cloud("a", 1, "t");
  delete missing.active;
  assert.equal(planCatalogPull([], [missing]).invalid.length, 1);
  const local = [item("a", 1, "t", { active: false })];
  const plan = planCatalogPull(local, [missing]);
  assert.equal(plan.same, 1);
  assert.deepEqual(applyCatalogPull(local, plan), local);
  const reactivation = planCatalogPull(local, [cloud("a", 1, "2099-01-01T00:00:00Z")]);
  assert.equal(reactivation.conflicts.length, 1);
  assert.equal(applyCatalogPull(local, reactivation)[0].active, false);
});

test("pull: differing existing records are conflicts regardless of device clock ordering", () => {
  const local = [item("a", 2, "2026-01-02T00:00:00Z", { cost: 7, active: false, baseUnit: "synthetic-unit" })];
  for (const updated of ["2026-01-01T00:00:00Z", "2026-01-02T00:00:00Z", "2026-01-03T00:00:00Z", undefined, "invalid"]) {
    const plan = planCatalogPull(local, [{ ...cloud("a", 3, updated), active: false }]);
    assert.equal(plan.changed.length, 0);
    assert.equal(plan.conflicts.length, 1);
    assert.deepEqual(applyCatalogPull(local, plan), local);
  }
});

test("pull: duplicate IDs and missing IDs cannot corrupt valid additions", () => {
  const rows = [cloud("dupe", 1, "t"), cloud("dupe", 2, "t"), cloud("", 3, "t"), { ...cloud("n", 1, "t"), id: 42 }, cloud("good", 4, "t")];
  const plan = planCatalogPull([], rows);
  assert.equal(plan.invalid.length, 4);
  assert.deepEqual(plan.added.map((r) => r.id), ["good"]);
  assert.equal(planCatalogPull([item("dupe", 1, "t"), item("dupe", 2, "t")], [cloud("dupe", 4, "t")]).invalid.length, 1);
});

test("apply: revalidates downloaded data and preserves IDs created after preview", () => {
  const plan = planCatalogPull([], [cloud("a", 2, "t"), cloud("b", 3, "t")]);
  const localAfterPreview = [item("a", 99, "later", { active: false, cost: 8 })];
  const out = applyCatalogPull(localAfterPreview, plan);
  assert.deepEqual(out[0], localAfterPreview[0]);
  assert.equal(out.length, 2);
  assert.equal(out[1].id, "b");
  plan.added[1].price = null;
  assert.deepEqual(applyCatalogPull(localAfterPreview, plan), localAfterPreview);
});


test("pull: a missing local price is not reported as equal to a genuine cloud zero", () => {
  const local = [item("a", null, "t", { active: true })];
  const plan = planCatalogPull(local, [cloud("a", 0, "t")]);
  assert.equal(plan.same, 0);
  assert.equal(plan.conflicts.length, 1);
  assert.deepEqual(applyCatalogPull(local, plan), local);
});
