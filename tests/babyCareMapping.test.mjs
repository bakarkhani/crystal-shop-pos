import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("Baby Care mapping preview is dry-run and refuses to invent POS stock or costs", async () => {
  const source = await fs.readFile(new URL("../scripts/phase8d3-baby-care-mapping-preview.mjs", import.meta.url), "utf8");
  assert.match(source, /mode: "dry-run"/);
  for (const field of ["posProductId", "posVariantId", "openingInventory", "acquisitionCost", "supplierId"]) {
    assert.match(source, new RegExp(`${field}: null`));
  }
  assert.doesNotMatch(source, /insert\s+into|\.rpc\(|fetch\(/i);
});
