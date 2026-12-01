# Chunk 6: Product Decision Worksheet (owner)

> **Status (2026-10-27): BLANK WORKSHEET. Every decision is UNRESOLVED.**
> - It lists the **88 seed products**, generated read-only from a copy of `lib/seedData.js`. **The seed list is not proof of the real catalog.** The devices and the cloud may hold edited, added or removed products. They're reconciled with `CHUNK_6_CATALOG_RECONCILIATION.md`, and any product found there but missing here gets a row added at that point.
> - Nothing in this file changes any product, price or sale. Decisions take effect only later, through the owner verification screens (after Chunk 4 security is verified and the catalog work is done).
>
> Background: [`CHUNK_5_PRODUCT_AUDIT.md`](CHUNK_5_PRODUCT_AUDIT.md) (issue codes and details), [`CHUNK_5_INVENTORY_FOUNDATION.md`](CHUNK_5_INVENTORY_FOUNDATION.md) (data model).

## How to fill it in
- Replace `UNRESOLVED` only with a value you've **checked**: on the shelf, the box or the supplier invoice. Leave it `UNRESOLVED` if you're not sure. An unresolved product stays **flagged** and **can't be counted or sold under inventory** (D2/D10).
- **Name / description:** keep the current text, or write a clearer one (for example "Care Baby Large Pack, Best, size S"). Product **ids never change**.
- **Base unit:** the smallest unit you count and sell this product in: `piece`, `pack`, `bottle`, `roll`, … Nothing is assumed; *piece* is not a default.
- **Current price refers to:** what the stored price buys today (for example "1 piece" or "1 pack of 40"). If it isn't the base unit, say so. The price is then re-entered per base unit during verification, never converted automatically.
- **Pack/carton conversion:** for each bigger unit you **buy or sell**, give the exact count in base units (for example `carton = 144 pieces`), checked on the box or invoice. Write `NONE` if there isn't one. Packs that are discounted get their own selling price later, which isn't calculated.
- **Cost per base unit:** what you pay, if known. Otherwise `UNKNOWN`, which is allowed (D4): the product stays flagged "cost missing" and is left out of profit.
- **Low-stock threshold:** a whole number in **base units**. `NONE` means no alert.
- **Active / Inactive:** `Inactive` = no longer sold. It's hidden, but kept with its history. **Use this, never deletion**, also for a product you consider a duplicate.
- **Price verification:** `CONFIRMED`, or the **correct** price with its unit (for example "Rs. 160 per piece"). This is mandatory for every **EST-PRICE** and **PRICE-JUMP** row.

## Flags used in the table
| Flag | Meaning | What to decide |
|---|---|---|
| **EST-PRICE** | The paper sheet showed a **range**; one value was stored (12 products) | Confirm or correct the price |
| **PRICE-JUMP** | The price **rises** from size S to M, unlike the rest of the sheet: Rocket Good (`seed-31/32`) and Bona Papa Medium (`seed-53/54`), both 46 → 88 | Confirm both prices and their units |
| **SAME-NAME P1–P7** | Same name and size as another row. Only the note differs (7 pairs, 14 rows) | Confirm they're separate products. If one is a mistake, set it to Inactive. |
| **RELATED G1–G3** | Possibly related names: **G1** Rocket diapers vs Rocket Tissue, **G2** Rahat (tissue) vs Rahat Tissue (300 sheet) vs Adult Pamper - Rahat, **G3** Johnson Soap vs Johnsons / Dettol | Confirm they're different products, and give clear names |

### Same-name pairs (reference)
| Pair | Rows | Distinguished only by note |
|---|---|---|
| P1 | `seed-2` / `seed-14` | Care Baby S: Large Pack / Best vs Large Pack / Standard |
| P2 | `seed-3` / `seed-15` | Care Baby M: same |
| P3 | `seed-4` / `seed-16` | Care Baby L: same |
| P4 | `seed-5` / `seed-17` | Care Baby XL: same |
| P5 | `seed-6` / `seed-18` | Care Baby XXL: same |
| P6 | `seed-45` / `seed-47` | Nana XL: Medium vs Large Pack / Medium |
| P7 | `seed-46` / `seed-48` | Nana XXL: same |

## Worksheet (88 seed products)

| # | Seed id | Current name | Size | Category | Note (as stored) | Current price (Rs.) | Flags | Name / description (confirm or rewrite) | Base unit | Current price refers to | Pack/carton conversion (verified; or NONE) | Cost per base unit (or UNKNOWN) | Low-stock threshold (base units) | Active / Inactive | Price verification (CONFIRMED or corrected value) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | seed-1 | Care Baby | NB | Diapers | Large Pack / Best | 84 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 2 | seed-2 | Care Baby | S | Diapers | Large Pack / Best | 70 | **SAME-NAME P1** (with seed-14) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 3 | seed-3 | Care Baby | M | Diapers | Large Pack / Best | 56 | **SAME-NAME P2** (with seed-15) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 4 | seed-4 | Care Baby | L | Diapers | Large Pack / Best | 50 | **SAME-NAME P3** (with seed-16) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 5 | seed-5 | Care Baby | XL | Diapers | Large Pack / Best | 44 | **SAME-NAME P4** (with seed-17) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 6 | seed-6 | Care Baby | XXL | Diapers | Large Pack / Best | 38 | **SAME-NAME P5** (with seed-18) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 7 | seed-7 | Care Baby | XXXL | Diapers | Large Pack / Best | 35 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 8 | seed-8 | Molfix | NB | Diapers | Best | 84 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 9 | seed-9 | Molfix | S | Diapers | Best | 64 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 10 | seed-10 | Molfix | M | Diapers | Best | 56 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 11 | seed-11 | Molfix | L | Diapers | Best | 50 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 12 | seed-12 | Molfix | XL | Diapers | Best | 44 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 13 | seed-13 | Molfix | XXL | Diapers | Best | 38 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 14 | seed-14 | Care Baby | S | Diapers | Large Pack / Standard | 96 | **SAME-NAME P1** (with seed-2) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 15 | seed-15 | Care Baby | M | Diapers | Large Pack / Standard | 88 | **SAME-NAME P2** (with seed-3) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 16 | seed-16 | Care Baby | L | Diapers | Large Pack / Standard | 80 | **SAME-NAME P3** (with seed-4) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 17 | seed-17 | Care Baby | XL | Diapers | Large Pack / Standard | 72 | **SAME-NAME P4** (with seed-5) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 18 | seed-18 | Care Baby | XXL | Diapers | Large Pack / Standard | 60 | **SAME-NAME P5** (with seed-6) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 19 | seed-19 | Langot | S | Diapers | Good | 92 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 20 | seed-20 | Langot | M | Diapers | Good | 84 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 21 | seed-21 | Langot | L | Diapers | Good | 70 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 22 | seed-22 | Langot | XXL | Diapers | Good | 70 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 23 | seed-23 | Guddu | S | Diapers | Good | 48 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 24 | seed-24 | Guddu | M | Diapers | Good | 44 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 25 | seed-25 | Guddu | L | Diapers | Good | 40 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 26 | seed-26 | Guddu | XL | Diapers | Good | 36 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 27 | seed-27 | Rompers | S | Diapers | Good | 48 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 28 | seed-28 | Rompers | M | Diapers | Good | 44 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 29 | seed-29 | Rompers | L | Diapers | Good | 40 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 30 | seed-30 | Rompers | XL | Diapers | Good | 36 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 31 | seed-31 | Rocket | S | Diapers | Good | 46 | **PRICE-JUMP** (S 46 → M 88)<br>**RELATED G1 Rocket** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 32 | seed-32 | Rocket | M | Diapers | Good | 88 | **PRICE-JUMP** (S 46 → M 88)<br>**RELATED G1 Rocket** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 33 | seed-33 | Rocket | L | Diapers | Good | 80 | **RELATED G1 Rocket** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 34 | seed-34 | Rocket | XL | Diapers | Good | 72 | **RELATED G1 Rocket** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 35 | seed-35 | Rocket | XXL | Diapers | Good | 52 | **RELATED G1 Rocket** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 36 | seed-36 | Tifel | S | Diapers | Good | 48 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 37 | seed-37 | Tifel | M | Diapers | Good | 44 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 38 | seed-38 | Tifel | L | Diapers | Good | 40 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 39 | seed-39 | Tifel | XL | Diapers | Good | 36 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 40 | seed-40 | Tifel | XXL | Diapers | Good | 30 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 41 | seed-41 | Nana | NB | Diapers | Medium | 50 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 42 | seed-42 | Nana | S | Diapers | Medium | 44 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 43 | seed-43 | Nana | M | Diapers | Medium | 44 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 44 | seed-44 | Nana | L | Diapers | Medium | 40 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 45 | seed-45 | Nana | XL | Diapers | Medium | 36 | **SAME-NAME P6** (with seed-47) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 46 | seed-46 | Nana | XXL | Diapers | Medium | 30 | **SAME-NAME P7** (with seed-48) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 47 | seed-47 | Nana | XL | Diapers | Large Pack / Medium | 72 | **SAME-NAME P6** (with seed-45) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 48 | seed-48 | Nana | XXL | Diapers | Large Pack / Medium | 60 | **SAME-NAME P7** (with seed-46) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 49 | seed-49 | Good Care | M | Diapers | Medium | 84 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 50 | seed-50 | Good Care | L | Diapers | Medium | 72 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 51 | seed-51 | Good Care | XL | Diapers | Medium | 60 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 52 | seed-52 | Good Care | XXL | Diapers | Medium | 56 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 53 | seed-53 | Bona Papa | S | Diapers | Medium | 46 | **PRICE-JUMP** (S 46 → M 88) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 54 | seed-54 | Bona Papa | M | Diapers | Medium | 88 | **PRICE-JUMP** (S 46 → M 88) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 55 | seed-55 | Bona Papa | L | Diapers | Medium | 80 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 56 | seed-56 | Bona Papa | XL | Diapers | Medium | 72 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 57 | seed-57 | Dry Pex | XXXL | Diapers | Medium | 40 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 58 | seed-58 | Adult Pamper - Rahat | — | Diapers | Adult | 90 | **RELATED G2 Rahat** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 59 | seed-59 | Adult Pamper - SmartCare | — | Diapers | Adult | 95 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 60 | seed-60 | Pond Face Wash | — | Skincare | — | 550 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 61 | seed-61 | Blenca | — | Skincare | — | 550 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 62 | seed-62 | Johnson Soap | — | Skincare | — | 250 | **RELATED G3 Johnson** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 63 | seed-63 | Baby Fruit Feeding | — | Feeding | — | 250 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 64 | seed-64 | Vaseline Song | — | Skincare | — | 300 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 65 | seed-65 | Hair Shay - Small | — | Skincare | — | 350 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 66 | seed-66 | Hair Shay - Big | — | Skincare | — | 450 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 67 | seed-67 | Camera Pad | — | Pads | range seen 120-150, verify | 150 | **EST-PRICE** (sheet range 120–150, stored 150) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 68 | seed-68 | Cleopatra Pad | — | Pads | range seen 180-200, verify | 190 | **EST-PRICE** (sheet range 180–200, stored 190) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 69 | seed-69 | Molped | — | Pads | — | 350 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 70 | seed-70 | Sensitive - Small | — | Pads | — | 100 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 71 | seed-71 | Sensitive - Big | — | Pads | — | 120 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 72 | seed-72 | Soft Creme | — | Skincare | range seen 140-150, verify | 145 | **EST-PRICE** (sheet range 140–150, stored 145) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 73 | seed-73 | Johnsons / Dettol | — | Skincare | — | 250 | **RELATED G3 Johnson** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 74 | seed-74 | China Tissue KIZS (600 sheet) | — | Tissue | — | 450 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 75 | seed-75 | Nipple - Small (2 pc) | — | Feeding | — | 100 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 76 | seed-76 | Nipple - Large (2 pc) | — | Feeding | — | 150 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 77 | seed-77 | Nipple Double Lock - Large (2 pc) | — | Feeding | range seen 180-200, verify | 190 | **EST-PRICE** (sheet range 180–200, stored 190) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 78 | seed-78 | Limex Sheet | — | Tissue | — | 100 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 79 | seed-79 | Rocket Tissue | — | Tissue | range seen 40-50, verify | 45 | **EST-PRICE** (sheet range 40–50, stored 45)<br>**RELATED G1 Rocket** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 80 | seed-80 | Rahat Tissue (300 sheet) | — | Tissue | range seen 160-170, verify | 165 | **EST-PRICE** (sheet range 160–170, stored 165)<br>**RELATED G2 Rahat** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 81 | seed-81 | Nallya Tissue (500 sheet) | — | Tissue | range seen 440-450, verify | 445 | **EST-PRICE** (sheet range 440–450, stored 445) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 82 | seed-82 | Kitchen Roll | — | Tissue | range seen 230-250, verify | 240 | **EST-PRICE** (sheet range 230–250, stored 240) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 83 | seed-83 | Tissue Roll (Wales Silk) | — | Tissue | range seen 70-80, verify | 75 | **EST-PRICE** (sheet range 70–80, stored 75) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 84 | seed-84 | Roll (Montob) | — | Tissue | range seen 140-150, verify | 145 | **EST-PRICE** (sheet range 140–150, stored 145) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 85 | seed-85 | Rahat | — | Tissue | range seen 55-60, verify | 57 | **EST-PRICE** (sheet range 55–60, stored 57)<br>**RELATED G2 Rahat** | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 86 | seed-86 | Rider | — | Misc | range seen 50-70, verify | 60 | **EST-PRICE** (sheet range 50–70, stored 60) | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 87 | seed-87 | Touch-Sathi / Tosh | — | Misc | — | 150 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
| 88 | seed-88 | Treat Hygiene | — | Misc | — | 70 | — | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED | UNRESOLVED |
