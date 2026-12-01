# Chunk 5: Inventory Foundation (data model, migration, CSV)

> **Status (2026-10-27): DESIGN ONLY. Nothing implemented. No SQL, schema, migration, product, price or sale was created or changed.**
> **Gate:** live inventory and all stock-changing operations stay **disabled** until Chunk 4 security is completed **and verified** (see `supabase/chunk-4/README.md`). As of today Chunk 4 is still at the *preparation* stage: no SQL has been executed, and the baseline results haven't been reviewed.
> Inputs: [`CHUNK_5_PRODUCT_AUDIT.md`](CHUNK_5_PRODUCT_AUDIT.md), [`INVENTORY_DESIGN.md`](INVENTORY_DESIGN.md) (approved design v2, D1–D10), [`CHUNK_4_SECURITY_PLAN.md`](CHUNK_4_SECURITY_PLAN.md).

---

## 1. Inspection summary (verified from source)

| Area | Current behavior | Relevance for inventory |
|---|---|---|
| Product records (`lib/store.js`, `lib/seedData.js`) | `{id, name, brand, category, size, price, note, updatedAt}` in `localStorage["crystal_items"]`, seeded once per device | No unit, conversion, threshold, cost or active flag |
| Product ids | Seeds are positional (`seed-N`). Manual adds use `local-<ms>-<rand>`. CSV rows without an id get `local-<ms>-<row>` **on every import** | Ids are the only identity. The seed list order must be frozen. |
| Edit / delete (`pages/manage.js`) | Edit keeps the id. Delete removes the item from the device only (the cloud copy stays; Sync ↓ brings it back) | Inventory needs soft delete (`active`) instead |
| CSV export | The 8 columns above, in a fixed order | It must stay compatible (§5) |
| CSV import | Merges by `id`. Known defects: a newline inside quotes breaks rows, header names aren't trimmed, non-numeric prices become 0 silently | It must be fixed before units are imported (§5) |
| Sales (`crystal_sales`, `pages/pos.js`) | Lines store `itemId` plus a snapshot of `name`, `size` and `unitPrice` | History stays linked through `itemId`. It is never rewritten. |
| Supabase sync (`lib/sync.js`, `lib/supabase.js`) | Every visitor's device pushes its **whole** catalog (risk 17). Sales are pushed with upsert. Nothing is pulled automatically. | Chunk 4 S1–S10 must contain this **before** any shared catalog or inventory |
| Public price list (`pages/index.js`) | Reads the device catalog. Shows name, size, price, and brand/note | It must never show stock, cost or profit (§4) |
| Tests | **None in the repository.** Chunks 1–4 used scratchpad-only Node, browser and SQL checks | Chunk 5 implementation must add repo tests (§7) |

## 2. Product data model (proposed)

Server-authoritative (Supabase), following `INVENTORY_DESIGN.md` §5. Field meaning:

### 2.1 `items`: the catalog (existing table, additive columns only)
| Field | Type | Rule |
|---|---|---|
| `id` | text, primary key | **Stable forever.** Existing values are kept verbatim (`seed-N`, `local-…`). New products get `item-<uuid>`. It can't be changed (Chunk 4 Phase B trigger). Never derived from a name or position. |
| `name`, `brand`, `category`, `size`, `note` | text | As today. The owner may improve names (audit O8). History keeps its own snapshot. |
| `price` | numeric | **Price per base unit**, once the unit is verified. Until then it's the *legacy price*: shown publicly as today, but flagged internally as unverified. Never changed by any migration. |
| `active` | boolean, default true | Soft delete (archive). Added by Chunk 4 Phase A. Inactive products are hidden from the POS and the public list, and kept for history. |
| `base_unit` | text, **nullable** | The smallest unit counted and sold (e.g. `piece`, `pack`, `bottle`). **NULL = unverified.** ⚠ This **corrects** `INVENTORY_DESIGN.md` §5.2, which proposed `not null default 'piece'`. That default would silently assume a unit, contrary to D10. *(`INVENTORY_DESIGN.md` was corrected to match on 2026-10-27, Chunk 6.)* |
| `unit_verified_by` / `unit_verified_at` | uuid / timestamptz, nullable | Set only when the **owner** confirms the base unit **and** that `price` is per that base unit. NULL = **flagged for review**. |

### 2.2 `item_units`: verified pack/carton conversions (new table)
| Field | Rule |
|---|---|
| `item_id`, `unit_name` (`pack`, `carton`, …) | Unique per active product. |
| `base_qty` | Integer ≥ 2: how many **base units** one of this unit contains, stated **directly** (carton = 144 pieces, not "12 packs of 12"). |
| `can_receive`, `can_sell` | Explicit per unit. `can_sell` also requires a `sale_price`, because a pack price isn't assumed to be `base_qty × price`. |
| `verified_by`, `verified_at` | Required, from the **owner** (D1), after checking the box or invoice. Unverified rows can't be used. |
| Immutability | Once used in a movement or sale, `base_qty` can't change. Deactivate it and add a new row instead. |

**Nothing is created for any product until the owner provides it.** The audit found **zero** conversions in the current data (the pack contents in 6 names describe the product, and aren't conversions).

### 2.3 Stock-related fields (designed now, created in the inventory chunks)
| Field (in `stock_items`, one row per **tracked** product) | Rule |
|---|---|
| Row exists? | **No row means *Not counted*.** That's never 0, never unlimited, and it can't be sold once inventory is live (D2). |
| `qty_on_hand` | Integer, in base units, ≥ 0 (database check). Changed only by the server functions. |
| `low_threshold` | Integer ≥ 0, in base units, **per product** (R8). NULL means no low-stock alert. |
| `avg_cost` | **Optional** (D4). NULL means **cost missing**, flagged and excluded from profit. Owner-only visibility (D1). |

### 2.4 Readiness states per product (derived, for the owner's review screen)
1. **Unverified**: `base_unit` or `unit_verified_at` is NULL. It's flagged and **can't be counted**.
2. **Verified, not counted**: the unit is confirmed, with no `stock_items` row. It can be counted at go-live.
3. **Tracked**: an opening count was applied. It's sellable under stock control.
4. **Inactive**: archived. Hidden, and kept for history.

All 88 seed products are currently in state 1 (see the audit).

## 3. Identity and history rules
- Existing ids are **never** regenerated, renumbered, merged or matched by name.
- **Duplicates suspected by the owner** (audit D1/D2) are resolved by marking one product **inactive**. Its id and history remain.
- **Freeze the seed ids:** `lib/seedData.js` gets explicit literal ids identical to today's (`seed-1`…`seed-88`). After that, seeding only bootstraps an empty catalog and never runs against the server catalog. *(Code change; roadmap catalog chunk.)*
- **Historical sales** (`crystal_sales` and the cloud `sales` rows) are never edited. They're kept as `kind='legacy'`, never deduct stock (D3) and stay visible in Sales History and reports.

## 4. Public price list (customers)
- Public visitors read only `get_public_price_list()` (Chunk 4 Phase A). It returns **name, brand, category, size, note, price** of **active** products. **No ids, stock quantities, thresholds, costs, conversions or profit.**
- Until a unit is verified, the public list shows the price exactly as today. Once verified, it may show "Rs. X / <base unit>" (UI decision for the catalog chunk; still no stock).
- Stock tables (`stock_items`, `stock_movements`) and cost fields get **no anon access** (Chunk 4 default privileges plus explicit grants). Costs are owner-only (D1).

## 5. CSV compatibility

### 5.1 Catalog CSV (products)
- **Export (backward compatible):** the 8 existing columns stay **first and in the same order** (`id,name,brand,category,size,price,note,updatedAt`). Appended, informational columns: `active`, `base_unit`, `unit_verified` (yes/no).
- **Import rules (owner-only, with a preview before applying):**
  1. Match **by id only**. A row without an id is shown as "new product?", with a duplicate warning if name+size+note matches, and is **skipped by default**.
  2. **Old 8-column files still import.** A column that's absent leaves that field **unchanged**; no new default is invented.
  3. `active` and `base_unit` may be imported, but `unit_verified` is **ignored on import**. Verification happens only in the app, by the owner, with user and time recorded.
  4. **Stock, cost, thresholds and conversions are never imported through the catalog CSV.**
  5. Parser fixes first: a newline inside quoted fields, trimmed headers, a BOM, and a **rejected (not zeroed)** non-numeric price.
  6. Unknown columns are ignored with a warning. Every applied import is preceded by an automatic catalog backup download.

### 5.2 Conversions CSV (optional, owner-only)
`item_id, unit_name, base_qty, can_receive, can_sell, sale_price`. Imported rows arrive **unverified**, and the owner verifies each one in the app. This is a convenience for entering many conversions; it never bypasses verification.

### 5.3 Never in any CSV
Stock quantities, movements and opening counts (entered only through the counted, confirmed flows), and profit.

## 6. Migration plan (no step rewrites prices, products or sales)

| Step | When / gate | What | Data effect |
|---|---|---|---|
| M0 | **Now (owner, no code)** | (1) Review `CHUNK_5_PRODUCT_AUDIT.md` and answer decisions B, O4, O5 and O8 per product. (2) On each device: **Manage → Export CSV**. (3) Cloud `items` export from the dashboard (production, read-only). **Don't use "Sync ↓".** | None |
| M1 | After Chunk 4 is verified (test, then production) | **Catalog chunk (roadmap Chunk 5 implementation):** freeze the seed ids; a consolidation report across the 3 device CSVs and the cloud (by id: same / differs / only-here / possible duplicates); a server-authoritative catalog (devices read from Supabase, with the local copy as cache); owner-only edits with soft delete; CSV import per §5; legacy-sales upload (idempotent, `kind='legacy'`); per-device backup download | Additive. Ids are kept. Conflicts are shown to the owner and **never auto-resolved**. |
| M2 | After M1, test project first (D9) | **Inventory database layer:** additive columns `base_unit` (nullable), `unit_verified_by` and `unit_verified_at`; tables `item_units`, `stock_items` and `stock_movements`, plus the functions from `INVENTORY_DESIGN.md` §8–§11. Reviewed SQL, baseline and rollback, as in Chunk 4. | Additive. Existing rows get NULL (unverified). |
| M3 | After M2 | **Owner verification UI:** per product, confirm the base unit and what the price refers to, add verified conversions, set the threshold. Unverified products stay flagged and can't be counted. | Only the owner's explicit entries |
| M4 | Go-live session (`INVENTORY_DESIGN.md` §13.2) | Opening count per product (with a backup first), then stock-controlled POS | Opening balances only |

**Products that aren't verified stay flagged at every step.** Inventory goes live only for verified, counted, active products. Every other active product can't be sold under inventory (D2). The owner should therefore verify every product they still sell before go-live, or mark it inactive.

## 7. Implementation plan and tests (for the later chunks; not done now)
- Pure helpers (`lib/catalog.js`): readiness state, a CSV parser/serializer (fixed), a consolidation diff. Tested by **Node unit tests committed to the repo** (no network). These are the first repo tests.
- Server: the M2 SQL plus rollback-only SQL checks: anon can't read `item_units`/`stock_*`; staff can't verify units or see costs; an unverified product can't get an opening count; `base_qty` is immutable after use.
- API tests (supabase-js, test project): the public list returns only the 6 fields; staff reads of cost columns fail.
- Browser tests: the owner verification flow; an old 8-column CSV imports without changing absent fields; an id-less row is skipped by default.

## 8. Open owner decisions (from the audit)
1. **Per product (all 88):** base unit · what the current price refers to · verified pack/carton conversions (or none) · low-stock threshold · cost (optional) · active or inactive.
2. **Prices to confirm or correct:** 12 range prices (P1), and the Rocket and Bona Papa S→M jumps (P2).
3. **Separate products or duplicates:** 7 name+size pairs (D1), and the Rahat, Johnson and Rocket relationships (D2).
4. **Clearer names or descriptions (O8)** for 59 diaper rows (name = brand only) and 19 other products (size in the name, compound or unclear names, or pack contents in the name). These counts come from the audit table.
5. **Live catalogs:** provide the 3 device CSV exports (and the cloud export) so the real product list can be audited.

## 9. Risks
- The real device catalogs may differ from the seed list. This audit is a **baseline, not the final list** (M0/M1).
- Risk 17 (public visitors overwrite cloud prices) stays active until the Chunk 4 app changes ship. The cloud `items` export may therefore contain seed prices, not real ones. **Compare it with the device exports before trusting it.**
- Diaper price units are the biggest unknown (59 products). They must be confirmed before any count, because a wrong base unit would make every stock number wrong.
