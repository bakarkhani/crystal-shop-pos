import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCSV } from "../lib/store.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const review = JSON.parse(fs.readFileSync(path.join(here, "..", "catalog-review", "PHASE_4A_CATALOG_REVIEW.json"), "utf8"));
const preview = fs.readFileSync(path.join(here, "..", "catalog-review", "PHASE_4B_APPROVAL_PREVIEW.csv"), "utf8");

test("Phase 4A review is a traceable, non-activating catalog boundary", () => {
  assert.equal(review.status, "owner-review-only; not imported or activated");
  assert.equal(review.records.length, 121);
  assert.equal(review.imageMatches.length, 17);
  assert.equal(review.approvedOnlineReferences.length, 14);
  assert.ok(review.records.every((r) => r.proposedPosId === null));
  assert.ok(review.records.every((r) => r.inventory?.openingQuantity === null));
  assert.ok(review.records.every((r) => r.purchaseCostPKR === null));
  assert.ok(review.records.every((r) => r.regularShopPricePKR === null));
  assert.ok(review.records.every((r) => r.source?.file));
});

test("Phase 4A keeps online references separate from shop and loose-piece prices", () => {
  assert.ok(review.approvedOnlineReferences.every((r) => Object.hasOwn(r, "onlineReferencePricePKR")));
  assert.ok(review.records.every((r) => Object.hasOwn(r, "regularShopPricePKR")));
  assert.ok(review.records.every((r) => Object.hasOwn(r, "loosePieceSellingPricePKR")));
  assert.ok(review.records.every((r) => !Object.hasOwn(r, "sku") && !Object.hasOwn(r, "id")));
});

test("Phase 4A excludes unrelated TazzBazar categories from the review", () => {
  assert.deepEqual(review.sourceFiles["data/products.json"].includedCategories.sort(), ["baby-care", "furniture", "sports"]);
  assert.equal(review.sourceFiles["data/products.json"].excludedAsUnrelated, true);
  assert.ok(!review.categorySummary.includes("sports"));
  assert.ok(!review.categorySummary.includes("furniture"));
});

test("Phase 4A preserves unresolved approval fields instead of inventing values", () => {
  assert.ok(review.unresolvedFields.includes("purchase costs"));
  assert.ok(review.unresolvedFields.includes("opening inventory"));
  assert.ok(review.unresolvedFields.includes("unit/conversion approval"));
  assert.ok(review.records.some((r) => r.regularShopPricePKR === null));
  assert.ok(review.records.some((r) => r.piecesPerPack === null));
});

test("Phase 4A records seed corrections as review candidates, never automatic edits", () => {
  assert.equal(review.existingSeedComparisons.length, 12);
  assert.ok(review.existingSeedComparisons.every((r) => r.seedIds && r.candidateFamilies && r.issue));
  assert.ok(review.existingSeedComparisons.some((r) => r.currentNames.includes("Tifel") && r.candidateFamilies.includes("Tifal")));
});

test("Phase 4B preview is grouped, stable-ID and blank-safe", () => {
  const parsed = parseCSV(preview);
  assert.equal(parsed.length, 122);
  const header = parsed[0].values;
  assert.equal(header[0], "productFamily");
  assert.ok(header.includes("proposedPosId"));
  assert.ok(header.includes("openingSealedPackStock"));
  assert.ok(!preview.includes(",0,0,"), "missing values must not become zero stock");
  const idIndex = header.indexOf("proposedPosId");
  const ids = parsed.slice(1).map((row) => row.values[idIndex]);
  assert.equal(new Set(ids).size, ids.length);
});
