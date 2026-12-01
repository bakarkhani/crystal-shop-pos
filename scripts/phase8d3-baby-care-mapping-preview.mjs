import fs from "node:fs/promises";
import path from "node:path";
import { mapEcommerceProduct } from "../lib/server/ecommerceCatalog.js";

const source = process.env.ECOMMERCE_CATALOG_PATH || "C:/projects/e-com-nextjs/data/products.json";
const parsed = JSON.parse(await fs.readFile(path.resolve(source), "utf8"));
if (!Array.isArray(parsed)) throw new Error("The e-commerce product source must be an array.");

const rows = parsed
  .map(mapEcommerceProduct)
  .filter((item) => item?.category === "baby-care")
  .map((item) => ({
    externalProductId: item.externalId,
    sourceName: item.name,
    sourceBrand: item.brand || null,
    sourceSku: item.sku,
    sourcePackPrice: item.price,
    sourceAvailable: item.available,
    sourceImageRef: item.imageRef,
    posProductId: null,
    posVariantId: null,
    approvedSize: null,
    approvedPiecesPerPack: null,
    approvedLoosePrice: null,
    openingInventory: null,
    acquisitionCost: null,
    supplierId: null,
    importReady: false,
    blockers: [
      "POS product and variant identities are not approved",
      "size and pieces-per-pack are not structured in the canonical product record",
      "loose-piece price is not supplied",
      "opening inventory and acquisition cost must be entered by the owner",
    ],
  }));

process.stdout.write(`${JSON.stringify({ source: path.resolve(source), mode: "dry-run", count: rows.length, rows }, null, 2)}\n`);
