import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createEcommerceCatalogHandler, mapEcommerceProduct, readEcommerceCatalog } from "../lib/server/ecommerceCatalog.js";
import { fetchEcommerceCatalog, filterCatalog } from "../lib/ecommerceCatalogClient.js";

const product = { id: 7, title: "Safe Product", sku: "SAFE-7", inStock: true, price: { max: 125 }, brand: [{ type: "Brand" }], category: [{ type: "baby-care" }], imgf: "/safe.png", acquisitionCost: 80 };

test("e-commerce mapping preserves source identity and excludes costs and stock quantities", () => {
  assert.deepEqual(mapEcommerceProduct(product), { id: "ecommerce:7", externalId: "7", name: "Safe Product", brand: "Brand", category: "baby-care", price: 125, sku: "SAFE-7", imageRef: "/safe.png", available: true, source: "ecommerce-read-only" });
  assert.equal(mapEcommerceProduct({ ...product, price: { max: null } }), null);
});

test("catalog reader exposes only available Baby Care products and rejects unrelated categories", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "crystal-catalog-")); const file = path.join(dir, "products.json");
  await fs.writeFile(file, JSON.stringify([product, { ...product, id: 8, inStock: false }, { ...product, id: 9, category: [{ type: "furniture" }] }]));
  const result = await readEcommerceCatalog({ catalogPath: file });
  assert.equal(result.ok, true); assert.equal(result.scope, "baby-care"); assert.equal(result.items.length, 1); assert.equal(result.unavailableCount, 1); assert.equal(result.excludedCategoryCount, 1);
  assert.ok(result.items.every((item) => item.category === "baby-care"));
  await fs.writeFile(file, JSON.stringify([product, product])); assert.equal((await readEcommerceCatalog({ catalogPath: file })).ok, false);
  await fs.rm(dir, { recursive: true, force: true });
});

test("approved export envelope is supported without a sibling-repository runtime dependency", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "crystal-approved-catalog-")); const file = path.join(dir, "approved.json");
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, source: "tazzbazar-approved-export", approvalStatus: "approved", products: [{ ...product, approvalStatus: "approved" }] }));
  const result = await readEcommerceCatalog({ catalogPath: file });
  assert.equal(result.ok, true); assert.equal(result.items.length, 1); assert.equal(result.source, "approved-export-read-only");
  await fs.rm(dir, { recursive: true, force: true });
});

test("approved export rejects pending records and unrelated source envelopes", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "crystal-unapproved-catalog-")); const file = path.join(dir, "approved.json");
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, source: "tazzbazar-approved-export", approvalStatus: "approved", products: [product] }));
  assert.equal((await readEcommerceCatalog({ catalogPath: file })).ok, false);
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, source: "unknown", approvalStatus: "approved", products: [] }));
  assert.equal((await readEcommerceCatalog({ catalogPath: file })).ok, false);
  await fs.rm(dir, { recursive: true, force: true });
});

test("catalog endpoint distinguishes unavailable source and invalid methods", async () => {
  const invoke = async (handler, method = "GET") => { const res = { statusCode: 200, headers: {}, setHeader(k,v){this.headers[k]=v;}, status(n){this.statusCode=n;return this;}, json(v){this.body=v;return this;} }; await handler({ method }, res); return res; };
  assert.equal((await invoke(createEcommerceCatalogHandler({ catalogPath: "Z:/missing/products.json" }))).statusCode, 503);
  assert.equal((await invoke(createEcommerceCatalogHandler(), "POST")).statusCode, 405);
});

test("browser filtering handles empty, matching and no-match searches", async () => {
  const items = [mapEcommerceProduct(product)];
  assert.equal(filterCatalog(items, "").length, 1); assert.equal(filterCatalog(items, "brand").length, 1); assert.equal(filterCatalog(items, "missing").length, 0);
  const fetched = await fetchEcommerceCatalog(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, source: "ecommerce-read-only", items }) }));
  assert.equal(fetched.items[0].id, "ecommerce:7");
});

test("the canonical category must be explicit and keyword-like unrelated products never leak", () => {
  const furniture = mapEcommerceProduct({ ...product, id: 10, title: "Baby changing furniture", category: [{ type: "furniture" }] });
  assert.equal(furniture.category, "furniture");
  assert.equal(filterCatalog([furniture], "baby").length, 1, "search is not a category authorization boundary");
});
