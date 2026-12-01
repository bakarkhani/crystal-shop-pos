# Chunk 5: Product Audit (88 seed products)

> **Status (2026-10-27): audit complete for the SEED catalog. Owner decisions are pending.**
> - Read-only analysis of `lib/seedData.js`, run on a scratchpad copy. **No price, product, id or sale was changed.**
> - **Nothing here infers a unit, a conversion or a price.** Every uncertain value is *flagged* for the owner.
> - **Scope limit:** this covers the 88 products the app *seeds*. Each of the three devices may hold a different, edited catalog in its own browser storage, and the cloud `items` table (if production Supabase is configured) may differ again. **The real catalogs haven't been audited** (see §5).
>
> Related: [`CHUNK_5_INVENTORY_FOUNDATION.md`](CHUNK_5_INVENTORY_FOUNDATION.md) (data model and migration), [`INVENTORY_DESIGN.md`](INVENTORY_DESIGN.md) Appendix A (the earlier D10 summary that this audit replaces in detail).

---

## 1. How the seed products are stored today (verified from source)

| Fact | Evidence | Consequence |
|---|---|---|
| 88 products: Diapers 59, Skincare 8, Feeding 4, Pads 5, Tissue 9, Misc 3 | `buildSeedItems()` | — |
| Fields: `id, name, brand, category, size, price, note, updatedAt` | `lib/seedData.js`, `lib/store.js` | There is **no unit, pack size, stock, cost, threshold or active flag**. |
| **Diapers:** `name` = `brand` (e.g. "Care Baby"). The product line or grade goes into `note` (e.g. "Large Pack / Best"). `category` = "Diapers". | `buildSeedItems()` diaper branch | The name alone doesn't identify a product. "Care Baby S" exists twice. |
| **Other products:** `brand` is empty; variants are written into the name ("Hair Shay - Small") | `buildSeedItems()` other branch | Sizes are inconsistent between categories. |
| **Ids are positional:** `seed-1`…`seed-88` from a module counter, in array order | `let id = 1; const next = () => id++;` | Reordering or inserting rows in `seedData.js` changes which product an id means on a **newly seeded** device. Existing devices keep their stored ids. |
| The counter isn't reset: a second `buildSeedItems()` call in the same session yields `seed-89…` | Node check (Chunk 3) | It only happens if seeding runs twice in one page session. Ids are still unique, but not the "same" products. |
| All 88 ids are unique. All prices are positive integers. No name is missing. | This audit | — |
| 12 prices were written as **ranges** on the paper sheets. One value within the range is stored (not always the midpoint: Camera Pad has 120–150 and stores Rs. 150), with "verify" in `note` | `note` values | The stored price is an estimate. |
| Sale lines store `itemId`, `name`, `size`, `qty`, `unitPrice` and `lineTotal`. **Not** `note`. | `pages/pos.js` | Historical sale lines for "Care Baby S" can be told apart only by `itemId`. |

## 2. Issue codes

| Code | Meaning | Products |
|---|---|---|
| **U1** | **Selling unit not stated.** Nothing says whether the price is per piece, pack or carton. | **all 88** |
| **I1** | **Positional seed id.** It must be frozen as a literal before go-live (the values are kept). | **all 88** |
| U2 | The note says "Large Pack", but whether the *price* is per pack or per piece is unknown | 14 |
| U3 | The name states pack contents, "(2 pc)" or "(300/500/600 sheet)". Confirm the price is for that pack. | 6 |
| P1 | The price was a **range** on the paper sheet. One value from the range is stored (see Details). | 12 |
| P2 | The price **rises** from one size to the next, unlike the rest of the sheet (where prices fall as size rises). It may be a data-entry slip or a different unit. | 4 |
| G1 | The product line skips a size (Langot has no XL). Informational: confirm it's not missing. | 4 |
| D1 | **Same name and size as another product.** Only `note` (Best vs Standard / Medium vs Large Pack) separates them. Confirm they're really two different products. | 14 (7 pairs) |
| D2 | The name looks related to another product. Confirm they're different products. **Never merged automatically.** | 11 |
| N1 | Size or variant is written in the name instead of the size field (informational) | 7 |
| N2 | The name contains "/" (two brands or aliases). Confirm what exactly is sold. | 2 |
| N3 | Diaper whose name is only the brand. The display name needs the line or grade (for receipts and stock lists). | 59 |
| N4 | Generic or unclear name. A clearer description is needed. | 8 |
| S1 | Adult diaper with no size. Confirm it's sold in one size only. | 2 |

## 3. Owner decision codes

| Code | Decision | For |
|---|---|---|
| **B** | **Baseline decisions for every product:**<br>(a) **base unit**, the smallest unit you count and sell (piece, pack, …);<br>(b) **what the current price refers to**;<br>(c) any **pack/carton conversion** used for buying or selling, as an exact count verified on the box or invoice, or "none";<br>(d) **low-stock threshold** in base units;<br>(e) **cost per base unit**, optional (D4: "unknown" is allowed and stays flagged);<br>(f) **active** (still sold) or **inactive**. | all 88 |
| O4 | Confirm or correct the **price** (range on sheet, or the unusual price pattern) | P1, P2 |
| O5 | Confirm these are **separate products**. If one is an accidental duplicate, mark it **inactive**. Ids are never merged or rewritten, so old sales keep their links. | D1, D2 |
| O8 | Give a clear **display name or description** (and the size, if it's in the name) | N1–N4, S1, U3 |

## 4. Summary of findings

1. **No product has a verified selling unit (88/88).** Inventory can't start for any product until the owner confirms the base unit and what the price refers to (decision D10).
2. **Diaper pricing needs confirmation first (59 products).** Prices fall as size rises in almost every line (e.g. Care Baby Best NB Rs. 84 → XXXL Rs. 35). That's consistent with several unit interpretations, so **none is assumed**.
3. **Two price-pattern breaks:** Rocket "Good" S Rs. 46 → M Rs. 88 (`seed-31`, `seed-32`) and Bona Papa "Medium" S Rs. 46 → M Rs. 88 (`seed-53`, `seed-54`). Both show the identical 46 → 88 jump. Possible data-entry error or a different unit. **Not corrected; flagged O4.**
4. **Seven name+size pairs** are distinguished only by `note`: Care Baby S/M/L/XL/XXL (Best vs Standard; `seed-2…6` vs `seed-14…18`) and Nana XL/XXL (Medium vs Large Pack / Medium; `seed-45/46` vs `seed-47/48`). They're treated as **separate products** until the owner says otherwise.
5. **12 prices are estimates** (ranges on the paper sheet): `seed-67, 68, 72, 77, 79, 80, 81, 82, 83, 84, 85, 86` (taken from the generated table below).
6. **Possible relationships to confirm:**
   - "Rahat" (Tissue, Rs. 57) vs "Rahat Tissue (300 sheet)" vs "Adult Pamper - Rahat";
   - "Johnson Soap" vs "Johnsons / Dettol" (both Rs. 250);
   - diaper brand "Rocket" vs "Rocket Tissue".
7. **Pack contents are stated** for 6 products ("(2 pc)", "(300/500/600 sheet)"). Those are product descriptions, **not** conversions. A conversion such as "1 carton = N packs" is still unknown for every product.
8. **No pack or carton conversion exists anywhere** in the data. Every conversion must come from the owner, verified on the box or invoice.
9. **Ids:** unique, but positional. Freezing them as literals (same values) is required before go-live. Existing stored ids on devices and in the cloud are kept as they are.

## 5. What this audit can't see (blockers for a complete product list)

| Gap | Why it matters | How to close it (owner) |
|---|---|---|
| The **live catalog on each of the 3 devices** | Products may have been added (`local-…` ids), edited, deleted or imported from CSV. Those are the real products sold today. | On each device: **Manage → Export CSV**, then keep the 3 files. ⚠ Opening the app on a device triggers today's automatic sync (risk 17), which already happens in normal daily use. **Don't** use "Sync ↓". |
| The **cloud `items` table** (if production Supabase is configured) | It may hold a mix of device catalogs, or the seed list re-uploaded by a public visitor (risk 17). | Supabase dashboard → Table editor → `items` → Export CSV (read-only), **production project only, by the owner**. |
| **Physical packs and invoices** | Conversions and base units can only be verified physically. | Owner, during the review. |

The consolidated, per-device audit is planned as part of the catalog work (`CHUNK_5_INVENTORY_FOUNDATION.md` §6). **No catalog may go live for inventory until every active product has a confirmed base unit and price unit.**

## 6. Full product list (all 88, current data as stored)

The legend is in §2 and §3. "Details" explains P1, P2, D1 and D2 flags. An em dash means the field is empty.

| # | Seed id | Name | Brand | Category | Size | Note (as stored) | Price (Rs.) | Issues | Owner decisions | Details |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | seed-1 | Care Baby | Care Baby | Diapers | NB | Large Pack / Best | 84 | U1 I1 U2 N3 | B O8 | — |
| 2 | seed-2 | Care Baby | Care Baby | Diapers | S | Large Pack / Best | 70 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-14 (Large Pack / Standard) |
| 3 | seed-3 | Care Baby | Care Baby | Diapers | M | Large Pack / Best | 56 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-15 (Large Pack / Standard) |
| 4 | seed-4 | Care Baby | Care Baby | Diapers | L | Large Pack / Best | 50 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-16 (Large Pack / Standard) |
| 5 | seed-5 | Care Baby | Care Baby | Diapers | XL | Large Pack / Best | 44 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-17 (Large Pack / Standard) |
| 6 | seed-6 | Care Baby | Care Baby | Diapers | XXL | Large Pack / Best | 38 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-18 (Large Pack / Standard) |
| 7 | seed-7 | Care Baby | Care Baby | Diapers | XXXL | Large Pack / Best | 35 | U1 I1 U2 N3 | B O8 | — |
| 8 | seed-8 | Molfix | Molfix | Diapers | NB | Best | 84 | U1 I1 N3 | B O8 | — |
| 9 | seed-9 | Molfix | Molfix | Diapers | S | Best | 64 | U1 I1 N3 | B O8 | — |
| 10 | seed-10 | Molfix | Molfix | Diapers | M | Best | 56 | U1 I1 N3 | B O8 | — |
| 11 | seed-11 | Molfix | Molfix | Diapers | L | Best | 50 | U1 I1 N3 | B O8 | — |
| 12 | seed-12 | Molfix | Molfix | Diapers | XL | Best | 44 | U1 I1 N3 | B O8 | — |
| 13 | seed-13 | Molfix | Molfix | Diapers | XXL | Best | 38 | U1 I1 N3 | B O8 | — |
| 14 | seed-14 | Care Baby | Care Baby | Diapers | S | Large Pack / Standard | 96 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-2 (Large Pack / Best) |
| 15 | seed-15 | Care Baby | Care Baby | Diapers | M | Large Pack / Standard | 88 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-3 (Large Pack / Best) |
| 16 | seed-16 | Care Baby | Care Baby | Diapers | L | Large Pack / Standard | 80 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-4 (Large Pack / Best) |
| 17 | seed-17 | Care Baby | Care Baby | Diapers | XL | Large Pack / Standard | 72 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-5 (Large Pack / Best) |
| 18 | seed-18 | Care Baby | Care Baby | Diapers | XXL | Large Pack / Standard | 60 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-6 (Large Pack / Best) |
| 19 | seed-19 | Langot | Langot | Diapers | S | Good | 92 | U1 I1 N3 G1 | B O8 | line has no XL |
| 20 | seed-20 | Langot | Langot | Diapers | M | Good | 84 | U1 I1 N3 G1 | B O8 | line has no XL |
| 21 | seed-21 | Langot | Langot | Diapers | L | Good | 70 | U1 I1 N3 G1 | B O8 | line has no XL |
| 22 | seed-22 | Langot | Langot | Diapers | XXL | Good | 70 | U1 I1 N3 G1 | B O8 | line has no XL |
| 23 | seed-23 | Guddu | Guddu | Diapers | S | Good | 48 | U1 I1 N3 | B O8 | — |
| 24 | seed-24 | Guddu | Guddu | Diapers | M | Good | 44 | U1 I1 N3 | B O8 | — |
| 25 | seed-25 | Guddu | Guddu | Diapers | L | Good | 40 | U1 I1 N3 | B O8 | — |
| 26 | seed-26 | Guddu | Guddu | Diapers | XL | Good | 36 | U1 I1 N3 | B O8 | — |
| 27 | seed-27 | Rompers | Rompers | Diapers | S | Good | 48 | U1 I1 N3 | B O8 | — |
| 28 | seed-28 | Rompers | Rompers | Diapers | M | Good | 44 | U1 I1 N3 | B O8 | — |
| 29 | seed-29 | Rompers | Rompers | Diapers | L | Good | 40 | U1 I1 N3 | B O8 | — |
| 30 | seed-30 | Rompers | Rompers | Diapers | XL | Good | 36 | U1 I1 N3 | B O8 | — |
| 31 | seed-31 | Rocket | Rocket | Diapers | S | Good | 46 | U1 I1 N3 P2 D2 | B O4 O5 O8 | S Rs. 46 → M Rs. 88; diaper brand "Rocket" vs "Rocket Tissue" |
| 32 | seed-32 | Rocket | Rocket | Diapers | M | Good | 88 | U1 I1 N3 P2 D2 | B O4 O5 O8 | S Rs. 46 → M Rs. 88; diaper brand "Rocket" vs "Rocket Tissue" |
| 33 | seed-33 | Rocket | Rocket | Diapers | L | Good | 80 | U1 I1 N3 D2 | B O5 O8 | diaper brand "Rocket" vs "Rocket Tissue" |
| 34 | seed-34 | Rocket | Rocket | Diapers | XL | Good | 72 | U1 I1 N3 D2 | B O5 O8 | diaper brand "Rocket" vs "Rocket Tissue" |
| 35 | seed-35 | Rocket | Rocket | Diapers | XXL | Good | 52 | U1 I1 N3 D2 | B O5 O8 | diaper brand "Rocket" vs "Rocket Tissue" |
| 36 | seed-36 | Tifel | Tifel | Diapers | S | Good | 48 | U1 I1 N3 | B O8 | — |
| 37 | seed-37 | Tifel | Tifel | Diapers | M | Good | 44 | U1 I1 N3 | B O8 | — |
| 38 | seed-38 | Tifel | Tifel | Diapers | L | Good | 40 | U1 I1 N3 | B O8 | — |
| 39 | seed-39 | Tifel | Tifel | Diapers | XL | Good | 36 | U1 I1 N3 | B O8 | — |
| 40 | seed-40 | Tifel | Tifel | Diapers | XXL | Good | 30 | U1 I1 N3 | B O8 | — |
| 41 | seed-41 | Nana | Nana | Diapers | NB | Medium | 50 | U1 I1 N3 | B O8 | — |
| 42 | seed-42 | Nana | Nana | Diapers | S | Medium | 44 | U1 I1 N3 | B O8 | — |
| 43 | seed-43 | Nana | Nana | Diapers | M | Medium | 44 | U1 I1 N3 | B O8 | — |
| 44 | seed-44 | Nana | Nana | Diapers | L | Medium | 40 | U1 I1 N3 | B O8 | — |
| 45 | seed-45 | Nana | Nana | Diapers | XL | Medium | 36 | U1 I1 N3 D1 | B O5 O8 | same name+size as seed-47 (Large Pack / Medium) |
| 46 | seed-46 | Nana | Nana | Diapers | XXL | Medium | 30 | U1 I1 N3 D1 | B O5 O8 | same name+size as seed-48 (Large Pack / Medium) |
| 47 | seed-47 | Nana | Nana | Diapers | XL | Large Pack / Medium | 72 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-45 (Medium) |
| 48 | seed-48 | Nana | Nana | Diapers | XXL | Large Pack / Medium | 60 | U1 I1 U2 N3 D1 | B O5 O8 | same name+size as seed-46 (Medium) |
| 49 | seed-49 | Good Care | Good Care | Diapers | M | Medium | 84 | U1 I1 N3 | B O8 | — |
| 50 | seed-50 | Good Care | Good Care | Diapers | L | Medium | 72 | U1 I1 N3 | B O8 | — |
| 51 | seed-51 | Good Care | Good Care | Diapers | XL | Medium | 60 | U1 I1 N3 | B O8 | — |
| 52 | seed-52 | Good Care | Good Care | Diapers | XXL | Medium | 56 | U1 I1 N3 | B O8 | — |
| 53 | seed-53 | Bona Papa | Bona Papa | Diapers | S | Medium | 46 | U1 I1 N3 P2 | B O4 O8 | S Rs. 46 → M Rs. 88 |
| 54 | seed-54 | Bona Papa | Bona Papa | Diapers | M | Medium | 88 | U1 I1 N3 P2 | B O4 O8 | S Rs. 46 → M Rs. 88 |
| 55 | seed-55 | Bona Papa | Bona Papa | Diapers | L | Medium | 80 | U1 I1 N3 | B O8 | — |
| 56 | seed-56 | Bona Papa | Bona Papa | Diapers | XL | Medium | 72 | U1 I1 N3 | B O8 | — |
| 57 | seed-57 | Dry Pex | Dry Pex | Diapers | XXXL | Medium | 40 | U1 I1 N3 | B O8 | — |
| 58 | seed-58 | Adult Pamper - Rahat | Adult Pamper - Rahat | Diapers | — | Adult | 90 | U1 I1 S1 N3 D2 | B O5 O8 | "Rahat" (Tissue, no size/sheet count) vs other Rahat products |
| 59 | seed-59 | Adult Pamper - SmartCare | Adult Pamper - SmartCare | Diapers | — | Adult | 95 | U1 I1 S1 N3 | B O8 | — |
| 60 | seed-60 | Pond Face Wash | — | Skincare | — | — | 550 | U1 I1 | B | — |
| 61 | seed-61 | Blenca | — | Skincare | — | — | 550 | U1 I1 N4 | B O8 | — |
| 62 | seed-62 | Johnson Soap | — | Skincare | — | — | 250 | U1 I1 D2 | B O5 | "Johnson Soap" vs "Johnsons / Dettol" (same price Rs. 250) |
| 63 | seed-63 | Baby Fruit Feeding | — | Feeding | — | — | 250 | U1 I1 | B | — |
| 64 | seed-64 | Vaseline Song | — | Skincare | — | — | 300 | U1 I1 | B | — |
| 65 | seed-65 | Hair Shay - Small | — | Skincare | — | — | 350 | U1 I1 N1 | B O8 | — |
| 66 | seed-66 | Hair Shay - Big | — | Skincare | — | — | 450 | U1 I1 N1 | B O8 | — |
| 67 | seed-67 | Camera Pad | — | Pads | — | range seen 120-150, verify | 150 | U1 I1 P1 | B O4 | paper sheet: "range seen 120-150, verify" |
| 68 | seed-68 | Cleopatra Pad | — | Pads | — | range seen 180-200, verify | 190 | U1 I1 P1 | B O4 | paper sheet: "range seen 180-200, verify" |
| 69 | seed-69 | Molped | — | Pads | — | — | 350 | U1 I1 N4 | B O8 | — |
| 70 | seed-70 | Sensitive - Small | — | Pads | — | — | 100 | U1 I1 N1 | B O8 | — |
| 71 | seed-71 | Sensitive - Big | — | Pads | — | — | 120 | U1 I1 N1 | B O8 | — |
| 72 | seed-72 | Soft Creme | — | Skincare | — | range seen 140-150, verify | 145 | U1 I1 P1 N4 | B O4 O8 | paper sheet: "range seen 140-150, verify" |
| 73 | seed-73 | Johnsons / Dettol | — | Skincare | — | — | 250 | U1 I1 N2 D2 | B O5 O8 | "Johnson Soap" vs "Johnsons / Dettol" (same price Rs. 250) |
| 74 | seed-74 | China Tissue KIZS (600 sheet) | — | Tissue | — | — | 450 | U1 I1 U3 | B O8 | — |
| 75 | seed-75 | Nipple - Small (2 pc) | — | Feeding | — | — | 100 | U1 I1 U3 N1 | B O8 | — |
| 76 | seed-76 | Nipple - Large (2 pc) | — | Feeding | — | — | 150 | U1 I1 U3 N1 | B O8 | — |
| 77 | seed-77 | Nipple Double Lock - Large (2 pc) | — | Feeding | — | range seen 180-200, verify | 190 | U1 I1 U3 P1 N1 | B O4 O8 | paper sheet: "range seen 180-200, verify" |
| 78 | seed-78 | Limex Sheet | — | Tissue | — | — | 100 | U1 I1 N4 | B O8 | — |
| 79 | seed-79 | Rocket Tissue | — | Tissue | — | range seen 40-50, verify | 45 | U1 I1 P1 D2 | B O4 O5 | paper sheet: "range seen 40-50, verify"; diaper brand "Rocket" vs "Rocket Tissue" |
| 80 | seed-80 | Rahat Tissue (300 sheet) | — | Tissue | — | range seen 160-170, verify | 165 | U1 I1 U3 P1 D2 | B O4 O5 O8 | paper sheet: "range seen 160-170, verify"; "Rahat" (Tissue, no size/sheet count) vs other Rahat products |
| 81 | seed-81 | Nallya Tissue (500 sheet) | — | Tissue | — | range seen 440-450, verify | 445 | U1 I1 U3 P1 | B O4 O8 | paper sheet: "range seen 440-450, verify" |
| 82 | seed-82 | Kitchen Roll | — | Tissue | — | range seen 230-250, verify | 240 | U1 I1 P1 | B O4 | paper sheet: "range seen 230-250, verify" |
| 83 | seed-83 | Tissue Roll (Wales Silk) | — | Tissue | — | range seen 70-80, verify | 75 | U1 I1 P1 | B O4 | paper sheet: "range seen 70-80, verify" |
| 84 | seed-84 | Roll (Montob) | — | Tissue | — | range seen 140-150, verify | 145 | U1 I1 P1 N4 | B O4 O8 | paper sheet: "range seen 140-150, verify" |
| 85 | seed-85 | Rahat | — | Tissue | — | range seen 55-60, verify | 57 | U1 I1 P1 D2 | B O4 O5 | paper sheet: "range seen 55-60, verify"; "Rahat" (Tissue, no size/sheet count) vs other Rahat products |
| 86 | seed-86 | Rider | — | Misc | — | range seen 50-70, verify | 60 | U1 I1 P1 N4 | B O4 O8 | paper sheet: "range seen 50-70, verify" |
| 87 | seed-87 | Touch-Sathi / Tosh | — | Misc | — | — | 150 | U1 I1 N2 N4 | B O8 | — |
| 88 | seed-88 | Treat Hygiene | — | Misc | — | — | 70 | U1 I1 N4 | B O8 | — |
