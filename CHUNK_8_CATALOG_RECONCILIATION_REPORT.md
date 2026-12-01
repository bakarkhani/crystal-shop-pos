# Chunk 8: Catalog Reconciliation Report

## Phase 4A update — source-backed physical-shop review (2026-11-16)

## Phase 4B update — owner-friendly approval preview (2026-11-16)

The review is now exported as [`catalog-review/PHASE_4B_APPROVAL_PREVIEW.csv`](catalog-review/PHASE_4B_APPROVAL_PREVIEW.csv), a grouped 121-row spreadsheet-compatible preview. It has deterministic proposed review IDs/SKUs only; no ID is applied to POS storage.

### Grouped counts

| Category | Rows |
|---|---:|
| Baby Diapers | 72 |
| Adult Diapers | 3 |
| Baby Care | 5 |
| Mother Care | 5 |
| Other Products | 36 |

Pack classifications: Full Pack 62, Economy/Small Pack 6, Large Pack 2, Half Pack 1, Pants 4, unspecified 46. The 46 unspecified rows are the source `otherProducts` entries and do not receive invented pack data.

The preview separates source pack prices, online references, proposed regular/discounted shop candidates, loose-piece rates, cost, sealed-pack stock, loose stock, IDs, barcode, image status, conflicts and source references. Costs and stock remain blank. Every row remains `OWNER REVIEW` because identity approval, unit/conversion and/or business-record approval is still required.

### Proposed classifications and implementation order

Pads/Molped/Sensitive are proposed as Mother Care; nipples/feeding/feeder items as Baby Care; tissue/rolls and clearly non-care goods as Other Products. Ambiguous names such as Rider, Touch/Sathi/Tosh, Treat Hygiene, Limex/Liner and unclear tissue entries remain flagged. The future implementation order is: approve catalog/IDs → add sealed-pack/loose inventory model → receiving/ledger → trusted pack/loose checkout → returns/adjustments → cost/COGS/profit/valuation → barcode support.

### Phase 4B unresolved decisions

Only genuine open decisions remain: final physical-shop prices for ranges, conflicts between image and manifest quantities, manufacturer size/name mappings, pack type for variants, missing loose rates, classification of ambiguous other products, POS IDs/SKUs/barcodes, costs, opening inventory, units/conversions and image/copy reuse. Online prices are not used as POS prices automatically.

The earlier blocked export audit is supplemented by the authorized read-only TazzBazar preparation files. The single consolidated review artifact is [`catalog-review/PHASE_4A_CATALOG_REVIEW.json`](catalog-review/PHASE_4A_CATALOG_REVIEW.json). It is owner-review-only: it assigns no POS IDs, activates no products, supplies no stock/costs, and has no runtime dependency on TazzBazar.

### Evidence recovered

| Source | Recovered evidence | Treatment |
|---|---:|---|
| `data/diapers-product-data.json` | 23 diaper/adult product entries plus 46 other-product entries; expanded to 121 traceable review records | Included with source pages, notes, ranges and nulls preserved |
| `data/diapers-matched-products.json` | 17 image/package matches (14 baby-diaper, 3 adult-diaper) | Included as linked image-match evidence; conflicts remain explicit |
| `data/diapers-ecommerce-ready.json` | 14 online identity references | Kept separate from physical-shop prices; readiness/missing fields preserved |
| `data/products.json` | 37 e-commerce products | Only category inventory was inspected; sports/furniture excluded from POS review |

The manifest provides baby diaper families/variants including Langot, Rocket, Care Baby, Good Care Natural/Pants, Nana small/large packs, Guddu, Rompers, Tifal, Bona Papa, Molfix, Canbebe, Dry Pex, Best and Care Baby Junior; adult entries include Smart Care, Rahat Adult and Max Dry Adult. Sizes include NB, S, M, L, XL, XXL, XXXL, manufacturer labels such as `4 / L maxi`, `5 / X-Large Junior`, `6 / Extra Dry`, and adult XL/Extra Large/M. Pack classifications represented are Economy/Small Pack, Large Pack, Half Pack, Pants and Full Pack. No size or quantity was invented when the source was blank or contradictory.

### Recoverable pricing

The review preserves separate fields for listed/online references, regular or approved shop price, approved discounted shop price, loose-piece price, purchase cost and inventory. Explicit source values include loose-piece rates such as Rocket S–XL Rs. 24/26/29/32, Care Baby S–XXL Rs. 26/29/31/35/42, Tifal S–XXL Rs. 26/28/31/35/41, Best S–XXL Rs. 25/27/30/33/40, and adult Smart Care Rs. 95 and Rahat Rs. 90. Manifest pack prices such as Smart Care Rs. 950, Rocket Rs. 2300, Good Care Natural/Pants Rs. 2250, Guddu Rs. 940, Tifal Rs. 1200 and Max Dry Adult Rs. 750 remain source values, not automatic POS approvals. Ranges (for example Bona Papa 2250/2300, Molfix 2500/2550, Rompers 980/1000 and Rahat Adult 900/950) remain unresolved.

The 14 online identity references match the previously supplied online prices. They are not copied into the POS selling-price field. The review artifact keeps these online values separate and does not infer profit, purchase cost or a shop discount.

### Proposed review scope (not applied)

- Baby Diapers and Baby Care are the only confirmed source categories for the baby manifest; Adult Diapers remain separate. Mother Care/other shop products have no authoritative category in the source and remain unclassified for owner review.
- Existing `seed-*` IDs and historical records are untouched. No TazzBazar SKU or product ID is used as a POS ID.
- Existing POS seed records are treated as demo/sample history, not silently reconciled to real business products.
- Image paths are references only. Missing images do not block review; no assets were copied.

### Existing seed-record correction candidates

The review artifact records 12 grouped candidates without changing any `seed-*` row: Care Baby/Best identity overlap (`seed-1..18`), Molfix size/quantity review (`seed-8..13`), Langot missing XL quantity, Guddu image/manifest quantity conflict, Rompers price/variant review, Rocket size mapping, `Tifel` → packaging spelling `Tifal`, Nana Small/Large pack separation, Good Care Natural versus Pants, Bona Papa Magic naming/price range, Dry Pex versus Drypex Gold ambiguity, and adult Rahat/SmartCare category/size/pack review. These are proposals only; historical references and current stored values remain unchanged.

### Single unresolved-owner table

| Unresolved field | Affected evidence | Why approval is required |
|---|---|---|
| Stable POS ID/SKU/barcode | All proposed records | Source identifiers must not replace POS historical identities |
| Physical-shop pack price | Bona Papa, Carebaby, Drypex, Molfix, Rompers, Rahat Adult and other ranges | Multiple values or online-only references exist |
| Pack quantity | Tifal XXL, Good Care Pants, Molfix/Canbebe/Guddu image-vs-manifest conflicts, Dry Pex/Best sizes | Source image and manifest disagree or are blank |
| Size/brand spelling | Canbebe/Can Baby, Tifal/Tifel, Molfix size 6 vs XXL, Drypex/Dry Pex, Bona Papa spelling | Numeric sizes are not interchangeable across brands |
| Pack classification | Best half pack, Nana small/large, Canbebe Economy, Pants | A pack type must be approved per sellable variant |
| Loose-piece rate | Rows with null loose rate, adult MaxDry and many other products | No rate may be inferred from pack price |
| Category/family | 46 `otherProducts`, adult category approval in image matches, Mother Care candidates | Source category is null or ambiguous |
| Purchase cost | All records | No purchase costs are supplied; no margin is guessed |
| Opening stock/threshold | All records | No inventory quantities or thresholds are supplied |
| Unit/conversion readiness | All records | Pack/piece conversions require explicit owner verification |
| Public copy/images | Image-matched records | Reuse/second-image and final copy approval remain open |

No catalog correction was applied to localStorage, seed data, historical sales, demo storage, cloud data or database schema.

### Essential POS capability assessment

| Capability | Current status | Phase 4A implication |
|---|---|---|
| Complete-pack checkout | Implemented as one generic selling unit | Pack type/price remains review metadata; no stock deduction |
| Loose-piece checkout | Not implemented | Source loose rates are preserved but cannot be activated |
| Opening packs, mixed pack/piece, replenishment, supplier purchases | Not implemented | Opening stock/costs intentionally remain null |
| Adjustments, damaged/missing stock, low-stock alerts | Readiness fields only; no stock ledger | Do not activate from this artifact |
| Receipts and historical price snapshots | Local receipts/snapshots implemented | Existing sales remain unchanged |
| Returns/exchanges | Not implemented | Owner workflow required later |
| COGS, gross profit, valuation | Not implemented/trusted | Purchase costs are not supplied or guessed |
| Barcode scanning | Not implemented | SKU/barcode approval remains open |
| Backup/recovery | Local backup/recovery safeguards implemented | Review artifact is separate from business backups |


> **Historical status (2026-10-27): BLOCKED.** Superseded by the Phase 4A/4B source-backed review and approval preview above; retained only as historical context.
> - None of the required catalog exports has been provided. Without them, no real catalog can be compared or proposed, so **no canonical catalog CSV was created.** Building one from the seed list would be guessing: the seed list isn't proof of what the devices or the cloud actually hold.
> - **Nothing was changed:** no products, prices, ids or sales, no database contact, and the app wasn't started.
>
> Procedure: [`CHUNK_6_CATALOG_RECONCILIATION.md`](CHUNK_6_CATALOG_RECONCILIATION.md). Decisions: [`CHUNK_6_PRODUCT_DECISIONS.md`](CHUNK_6_PRODUCT_DECISIONS.md). Plan: [`CHUNK_7_SECURE_INVENTORY_IMPLEMENTATION_PLAN.md`](CHUNK_7_SECURE_INVENTORY_IMPLEMENTATION_PLAN.md) §5.

---

## 1. Evidence inventory (checked 2026-10-27)

| Source | Expected file | Available? | How it was checked |
|---|---|---|---|
| Seed list (code) | `lib/seedData.js` | ✅ Yes: 88 products (analyzed in `CHUNK_5_PRODUCT_AUDIT.md`) | Read-only, from a scratchpad copy |
| Cloud `items` (production) | `cloud-items-YYYY-MM-DD-HHMM.csv` | ❌ **Not provided** | Name search of the repository and the Downloads folder (depth 3); no contents read |
| Device A (owner) | `device-A-YYYY-MM-DD.csv` (or the app default `crystal-shop-prices-YYYY-MM-DD.csv`) | ❌ **Not provided** | Same |
| Device B (brother 1) | `device-B-YYYY-MM-DD.csv` | ❌ **Not provided** | Same |
| Device C (brother 2) | `device-C-YYYY-MM-DD.csv` | ❌ **Not provided** | Same |
| Cloud `sales` (production), for the historical-sale reference check | `cloud-sales-YYYY-MM-DD-HHMM.csv` | ❌ **Not provided** | Same |
| Device-local sales (never synced) | (no export function exists yet) | ❌ **Can't be exported with the current app** | See §4 |
| Owner decisions | `CHUNK_6_PRODUCT_DECISIONS.md` | ❌ All 88 rows still `UNRESOLVED` | File check |

If any of these files exists somewhere other than the repository or Downloads, its location hasn't been shared. **No export is assumed to exist.**

## 2. What was NOT done (and why)
- **No comparison** of ids, names, sizes, prices or duplicates across devices and the cloud: there's nothing to compare.
- **No canonical catalog proposal** (`CHUNK_8_CANONICAL_CATALOG_PROPOSAL.csv`). Every proposed value must cite a real export row, and none exists. A seed-only "canonical" list would hide any products added, edited or removed on the devices.
- **No price was chosen and no duplicate was merged.** Those always need the owner, even after the exports exist.

## 3. What's needed to unblock (owner)
Follow `CHUNK_6_CATALOG_RECONCILIATION.md` §3 and §4 exactly:
1. **Cloud first:** production dashboard → Table editor → `items` → Export CSV → `cloud-items-YYYY-MM-DD-HHMM.csv`. Also export `sales` → `cloud-sales-YYYY-MM-DD-HHMM.csv` (read-only; needed for §5 check V6). Skip this if production Supabase isn't configured, and say so.
2. **Each device, in airplane mode:** open the app → Manage → Export CSV → close the app before reconnecting → rename to `device-A/B/C-YYYY-MM-DD.csv`.
3. **Back up before analysis:** copy everything into a read-only `originals/` folder **outside the repository**, record SHA-256 fingerprints (`Get-FileHash … -Algorithm SHA256` → `SHA256SUMS.txt`), make a second copy elsewhere, and put working copies in `working/`.
4. **Tell me the path of the `working/` folder** (not the originals). Don't paste file contents, keys or passwords. I'll run a read-only local comparison on the copies only, with no network and no writes except the report.
5. **Then fill in** `CHUNK_6_PRODUCT_DECISIONS.md` for every product the report lists (including any new R8 products).

## 4. Gap found: device-local unsynced sales can't be exported today
- The current app has a CSV export for **products only**. Sales live in each device's `crystal_sales` and leave the device only through the automatic cloud upload, if Supabase is configured.
- A device that shows **no sync status bar**, or "N sales waiting", holds sales that **can't currently be exported** without browser developer tools, which isn't practical on phones.
- **Consequence:** the historical-sale reference check (V6 below) can only cover sales in the cloud. Unsynced device sales stay unverified until the planned **"Download pending sales / Download backup"** feature (Chunk 4 S8) exists.
- **Until then:** don't clear browser data, don't uninstall the app, and don't use private mode on any device.

## 5. Migration validation checks (ready to run once exports exist; all read-only)

| # | Check | Pass criteria | Inputs |
|---|---|---|---|
| V1 | **Record counts** per source | Report each count. Check that the sum over the canonical proposal = unique ids across all sources (none lost) | All catalog exports |
| V2 | **Duplicate ids within a file** | 0 per file. Any duplicate → R7, owner decision | Each export |
| V3 | **Id stability** | Every proposed id exists verbatim in at least one source. No new id is invented for an existing product. `seed-N` ids keep their values. | Proposal vs sources |
| V4 | **Price validation** | Every price is a positive number. Every price that differs between sources is shown side by side and marked **owner decision**. No price is chosen automatically. EST-PRICE and PRICE-JUMP rows stay flagged until verified. | All catalog exports + worksheet |
| V5 | **Duplicate candidates** | Different ids with the same normalized name+size+note are listed (R4). **Never merged.** The owner keeps both, or sets one inactive. | All catalog exports |
| V6 | **Historical-sale references** | Every `itemId` in sale lines exists in the canonical proposal (active **or** inactive). Missing ids are listed and **kept as inactive products**, so history stays linked. Sales themselves are never edited. | `cloud-sales` export (+ device sales once exportable) |
| V7 | **Inventory readiness flags** | Every row has `unit_status`, `price_status` and `decision_status`. A row is eligible for inventory only if all are resolved **and** it's active. | Proposal + worksheet |
| V8 | **Fingerprints unchanged** | Re-hashing `originals/` matches `SHA256SUMS.txt` after the analysis | originals |

## 6. Format of the future canonical proposal (`CHUNK_8_CANONICAL_CATALOG_PROPOSAL.csv`)
Created **only** after the exports exist. One row per unique product id, from all sources:

```
id,name,brand,category,size,note,price,
name_source,price_source,                    # e.g. "device-A row 14" / "cloud row 9" / "device-A=84;device-B=90 (CONFLICT)"
in_cloud,in_device_a,in_device_b,in_device_c,
reconciliation_codes,                        # R1–R8 from the procedure
price_status,                                # CONFLICT | EST-PRICE | PRICE-JUMP | SINGLE-SOURCE | AGREED (still unverified per unit)
unit_status,                                 # UNVERIFIED (until owner verification in the app)
proposed_active,                             # OWNER-DECISION unless all sources agree it exists
decision_status,                             # UNRESOLVED | OWNER-APPROVED (filled only by the owner)
eligible_for_inventory                       # always NO until unit, price and decision are resolved
```

**Rules:**
- No cell is filled without a traceable source reference.
- A conflicting value is written as `CONFLICT`, with every source value listed. It is **not** resolved.
- `unit_status` is always `UNVERIFIED` in the proposal. Verification happens only in the app, by the owner, with user and time recorded.

## 7. Owner approval before any import
1. I deliver the reconciliation report and the proposal CSV, with V1–V8 results.
2. The owner reviews every `CONFLICT`, R3/R4/R8 row and flagged price, records decisions in the worksheet, and sets `decision_status = OWNER-APPROVED` per row (in a copy).
3. I re-run V1–V8 on the approved copy. Every check must pass, and every row is either `OWNER-APPROVED` or explicitly `inactive`.
4. **Written owner sign-off**, recorded in `PROJECT_PROGRESS.md` with the date, file name and SHA-256 of the approved CSV.
5. The import happens **only later**, through the catalog implementation (roadmap row 5 / foundation M1). That requires **verified Chunk 4 security** on production, an owner-only import with a preview, a backup first, ids preserved, and no automatic conflict resolution. **No migration SQL is generated in this chunk.**

## 8. Status summary
| Item | Status |
|---|---|
| Evidence available | Seed list only |
| Reconciliation | **Blocked**: the cloud and 3 device exports are missing |
| Canonical catalog proposal | **Not created**: no traceable source data |
| Historical-sale reference check | **Blocked**: cloud sales export missing; device-local sales not exportable yet |
| Owner decisions | **Blocked**: 88/88 unresolved |
| Migration | **Not started** (also gated on Chunk 4 security) |
