import test from "node:test";
import assert from "node:assert/strict";
import { planPreparedCatalogImport } from "../lib/catalogImport.js";

const headers = "productFamily,brand,category,diaperStyle,packType,size,manufacturerVariant,piecesPerPack,proposedPhysicalShopPricePKR,loosePieceSellingPricePKR,existingPosId,proposedPosId,proposedSku,barcode,imageStatus,approvalStatus,conflictNotes,sourceReference";
const row = ({ family = "Carebaby XL", category = "Baby Diapers", price = "2450", approval = "APPROVED", id = "review-carebaby-xl", existing = "", pieces = "72" } = {}) => `${family},Carebaby,${category},,Full Pack,XL,,${pieces},${price},35,${existing},${id},POS-carebaby-xl,,placeholder,${approval},,source`;

test("prepared catalog planner keeps deferred rows out of the approved set", () => {
  const plan = planPreparedCatalogImport([], `${headers}\n${row()}\n${row({ family: "Pending", approval: "OWNER REVIEW", id: "review-pending" })}`);
  assert.equal(plan.approved.length, 1);
  assert.equal(plan.pending.length, 1);
  assert.equal(plan.approved[0].item.active, false);
  assert.equal(plan.approved[0].item.pendingReview, false);
});

test("prepared catalog planner rejects invalid categories, missing prices and duplicate IDs", () => {
  const plan = planPreparedCatalogImport([], `${headers}\n${row({ category: "Sports" })}\n${row({ price: "", id: "review-dup" })}\n${row({ id: "review-dup" })}`);
  assert.equal(plan.approved.length, 0);
  assert.equal(plan.pending.length, 3);
  assert.ok(plan.pending.some((r) => r.reasons.includes("category is not an approved POS category")));
  assert.ok(plan.pending.some((r) => r.reasons.includes("approved physical-shop price is missing")));
  assert.ok(plan.pending.some((r) => r.reasons.includes("duplicate proposed POS ID")));
});

test("only approved Baby Care categories with structured variant identity are import candidates", () => {
  const adult = planPreparedCatalogImport([], `${headers}\n${row({ category: "Adult Diapers" })}`);
  assert.equal(adult.approved.length, 0);
  assert.ok(adult.pending[0].reasons.includes("category is not an approved POS category"));
  const missing = row().replace(",XL,,72,", ",,,,").replace("POS-carebaby-xl", "");
  const plan = planPreparedCatalogImport([], `${headers}\n${missing}`);
  assert.equal(plan.approved.length, 0);
  assert.ok(plan.pending[0].reasons.some((reason) => /size|pieces|SKU/.test(reason)));
});

test("existing matches require an existing stable ID and remain a conflict for explicit review", () => {
  const existing = [{ id: "seed-1", name: "Care Baby", price: 84 }];
  const plan = planPreparedCatalogImport(existing, `${headers}\n${row({ existing: "seed-1", id: "review-existing" })}`);
  assert.equal(plan.approved.length, 0);
  assert.equal(plan.conflicts.length, 1);
  assert.equal(plan.conflicts[0].item.id, "seed-1");
});

test("approved pack and loose prices transfer into inactive drafts without activation", () => {
  const csv = [
    "productFamily,brand,category,diaperStyle,packType,size,manufacturerVariant,piecesPerPack,proposedPhysicalShopPricePKR,loosePieceSellingPricePKR,existingPosId,proposedPosId,proposedSku,barcode,imageStatus,approvalStatus,conflictNotes,sourceReference",
    "Approved Family,Approved,Baby Diapers,,Large Pack,XL,,72,2450,35,,approved-xl,POS-APPROVED-XL,,placeholder,APPROVED,,source-fixture",
  ].join("\n");
  const plan = planPreparedCatalogImport([], csv);
  assert.equal(plan.approved[0].item.regularPackPrice, 2450);
  assert.equal(plan.approved[0].item.regularLoosePrice, 35);
  assert.equal(plan.approved[0].item.active, false);
  assert.equal(plan.approved[0].item.pendingReview, false);
});
