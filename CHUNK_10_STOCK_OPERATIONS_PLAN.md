# Chunk 10 (requested): Stock Receiving, Adjustments and Audit Trail, Plan

> **Status (2026-10-27): PLAN ONLY.** No live stock, product, price, sale, schema or SQL was changed. The app wasn't started. No database was contacted.
> **Roadmap mapping (discrepancy reported):** `PROJECT_IMPLEMENTATION.md` §C row **10** is *Returns & refunds*. This document instead plans roadmap row **8** (*Receiving, costs & adjustments*) and the stock-report part of row **11** (*Reports*), as the owner chose on 2026-10-27. The roadmap itself isn't changed. Returns stay specified only at the level of `CHUNK_7_SECURE_INVENTORY_IMPLEMENTATION_PLAN.md` §4.5.
> It builds on Chunk 7 (§3 data model, §4.1 transaction skeleton). Where it adds detail, it says so.

---

## 1. Readiness assessment (verified 2026-10-27)

| Area | Actual status | Evidence | Unresolved prerequisite |
|---|---|---|---|
| Security (Chunk 4) | **Preparation only.** SQL written and statically audited; **nothing executed**. App auth and sync containment **not implemented** | `PROJECT_PROGRESS.md` (Chunk 4 block); `supabase/chunk-4/README.md` | G1 test baseline (not run) → G2–G5 |
| Catalog reconciliation | **Blocked.** No exports provided; no canonical catalog | `CHUNK_8_CATALOG_RECONCILIATION_REPORT.md` | Cloud and 3 device exports; G6 |
| Product decisions | **0/88 resolved** | `CHUNK_6_PRODUCT_DECISIONS.md` | G7 |
| Secure sales processing | **Plan only** | `CHUNK_9_SECURE_SALES_PLAN.md` | G8 (inventory database layer not written) |
| Inventory database layer | **Not written** | — | G8 |
| Owner decisions | OD-1…OD-6 open; OD-7 and OD-8 new (§8) | Chunk 7/9 plans | Owner |

**No stock-operation feature exists in the code** (`lib/`, `pages/` have no receiving, adjustment or stock tables). Design documents aren't implementations.

## 2. Permissions (D1; enforced on the server)

| Operation / data | Public | Staff | Owner |
|---|---|---|---|
| Receive stock (`receive_stock`) | ❌ | ✅ | ✅ |
| Enter a delivery cost on a receipt | ❌ | ✅ (input only) | ✅ |
| Stock adjustments, count corrections (`adjust_stock`, `correct_stock_count`) | ❌ | ❌ **(rejected `not_authorized`)** | ✅ |
| Cost corrections (`set_item_cost`), receipt data-entry corrections | ❌ | ❌ | ✅ |
| Stock-on-hand and low-stock report (quantities only) | ❌ | ✅ | ✅ |
| Movement history: quantities, type, time, operator | ❌ | **OD-7** (proposed: ✅ quantities only, no costs) | ✅ |
| Costs, stock value, receipt costs, audit events, reconciliation | ❌ | ❌ | ✅ |
| Public price list | ✅ name, brand, category, size, note, price **only** | ✅ | ✅ |

Enforcement:
- functions check `require_staff(owner_only)`;
- there are no table write grants;
- cost-bearing tables and audit tables have no `authenticated` SELECT, and are read only through owner functions;
- staff reads go through functions that **omit** cost columns.

## 3. Data additions (refining Chunk 7 §3)

| Object | Addition | Reason |
|---|---|---|
| `stock_movements` | `balance_before int` (beside `balance_after`), `reason` (enum below), `counted_qty int null` (count corrections), **`corrects_movement_id`** (link to the movement being corrected), `source_kind`/`source_id` (sale, receipt, return, adjustment, opening, cost) | Full before/change/after record. Corrections are new events linked to the original. |
| Adjustment reasons | `damaged`, `expired`, `lost`, `found`, `count_correction`, `data_entry_correction`, `other` (note required for `other` and `data_entry_correction`) | As requested. Fixed list. |
| `stock_receipts` | `id` (= operation id), `received_at` (server time), `delivery_date` (operator-entered, ≤ today), `supplier_text`, `reference` (invoice no.), `note`, `created_by` | The receipt header. Its lines are its `receive` movements. |
| Append-only guards | `before update or delete` triggers on `stock_movements`, `stock_receipts` and `audit_events` that **raise**. `operations` rows may change only `pending → done` inside the claiming transaction. | Movements are never edited or deleted, not even by owner functions. |

## 4. Transaction flows

All flows use the Chunk 7 §4.1 skeleton:
- authorize;
- `inventory_live` check (receiving, adjustments);
- **claim the operation id** (idempotent: same id + same hash → stored result; different hash → `operation_id_reused`);
- validate;
- **lock `stock_items` rows `FOR UPDATE` in ascending `item_id`** (`lock_timeout` 5 s → `busy_retry`);
- check;
- write the balance + movement + business row + audit event;
- mark the operation done;
- return the result.

Any failure **raises**, which rolls back everything, including the operation claim.

### 4.1 Receive stock: `receive_stock(op_id, delivery_date, supplier_text, reference, lines[{item_id, unit_name, qty_in_unit, cost_per_unit?}])`
1. Lines: 1–100. Each item is **active**, **unit verified** and **counted** (`stock_items` row), otherwise `inactive` / `unit_unverified` / `not_tracked`.
2. Unit = the base unit, or an `item_units` row that is **owner-verified, active and `can_receive`**, otherwise `invalid_unit`. Never inferred: an unknown unit name or an unverified conversion is rejected.
3. `qty_in_unit` is an integer 1…100 000. `qty_base = qty_in_unit × unit_base_qty`, using the **stored verified** `base_qty`, never a client value.
4. `cost_per_unit` is optional, a number ≥ 0 with an upper sanity bound. **Absent means unknown (NULL).** Never defaulted to 0 or estimated.
5. For each line (under lock):
   - `balance_before = qty_on_hand`, `qty_on_hand += qty_base`, `balance_after`;
   - average cost per Chunk 7 §3.2: known cost and known average → weighted; on-hand 0 → the receipt cost; **unknown on either side with stock on hand → the average stays or becomes NULL** ("cost missing").
6. Insert `stock_receipts` and one `receive` movement per line (`unit_name`, `unit_base_qty`, `qty_in_unit`, `unit_cost` = `cost_per_unit / unit_base_qty` or NULL, `source_kind='receipt'`). Insert an audit event.
7. Return the receipt id and the new balances. **Staff get no cost or average fields back.**

**Atomicity:** a delivery with several lines succeeds or fails as a whole. A rejected line means the operator fixes it and submits again with a **new** op_id.

### 4.2 Adjustment (owner): `adjust_stock(op_id, item_id, delta, reason, note)`
- `delta` is a non-zero integer. The result must stay ≥ 0, otherwise `insufficient_stock`, with the current quantity.
- The movement records `balance_before`, `qty_base = delta`, `balance_after`, `reason`, `note`, operator and server time.
- The average is unchanged for decreases. `found` uses the current average (unknown stays unknown).

### 4.3 Count correction (owner): `correct_stock_count(op_id, item_id, counted_qty, note)`
- The owner enters the **physically counted** quantity. Under lock, the server computes `delta = counted_qty − qty_on_hand` and writes an `adjust` movement with `reason='count_correction'`, `counted_qty` and `balance_before`/`after`.
- A sale committing just before the lock is already reflected in `qty_on_hand`; a sale arriving just after waits for the lock. The count applies to the balance at that moment. The **report shows the variance** (delta) for investigation.
- `delta = 0` is still recorded (a confirmed count).

### 4.4 Data-entry correction of a receipt (owner)
A wrong quantity on a receipt is corrected with `adjust_stock(…, reason='data_entry_correction', note)`, with `corrects_movement_id` = the original `receive` movement. A wrong cost uses `set_item_cost` (a `cost_correction` movement with `qty_base = 0`) linked the same way. **The original receipt and movement stay unchanged.**

### 4.5 Retries and timeouts (as Chunk 9 §3)
- The client saves `{op_id, payload}` as **unconfirmed** before sending, and locks the form.
- On an error or timeout, `get_operation_status(op_id)` is checked automatically:
  - `done` → show the stored result;
  - `not_found` → the operator chooses **Try again** (same op_id) or **Cancel**;
  - `pending` → keep checking.
- **Never automatic re-submission. Never "saved locally" as a completed receipt or adjustment.**
- Offline: receiving and adjustment forms are disabled. A delivery is written on paper and entered when online (`delivery_date` keeps the real date).

## 5. Audit model

### 5.1 What's recorded
- **`stock_movements`** (append-only): **every** change of `qty_on_hand`, including opening, receive, sale, return, adjust (all reasons) and `cost_correction` (qty 0). Each row records the operator, server time, before/after, unit details, operation id and source link.
- **`audit_events`** (append-only): everything that isn't a quantity change:
  - product create/edit (old → new price, name, active);
  - unit or conversion verification and deactivation;
  - threshold changes;
  - staff role and active changes;
  - `app_settings` changes;
  - rejected privileged attempts by signed-in users (`not_authorized`, with code only).
- **`operations`:** the request hash and final result of every mutating call, for idempotency and for explaining what the client was told.

### 5.2 Integrity invariants (checked by `owner_stock_reconciliation()`)
1. `qty_on_hand = Σ qty_base` of the item's movements.
2. For each item, movements ordered by (`created_at`, `id`) form an unbroken chain: `balance_before(n) = balance_after(n−1)` and `balance_after = balance_before + qty_base`.
3. Every `sale`, `receive` and `return` movement references an existing source row, and vice versa (no orphan sale line without a movement).
4. No movement for an untracked product before its `opening` movement. Exactly one `opening` per item.
5. No `operations` row stuck in `pending` for more than 5 minutes.

A violation is **reported and never auto-corrected**. A fix is always a new, reasoned owner adjustment.

### 5.3 Owner investigation workflow
1. The **Reconciliation** screen shows the invariant results (green, or a list of problems).
2. The **Movement history** can be filtered by product, date range, type, reason and operator. Each row opens its source: sale receipt, delivery, adjustment note, or count variance.
3. **Unusual-change flags**, for the owner to review:
   - count corrections with |variance| ≥ a threshold (OD-8; proposed: 5 base units or 10 %);
   - repeated `lost`/`damaged` on one product within 30 days;
   - adjustments outside opening hours;
   - receipts with cost far from the current average (> ±30 %).
4. Resolution is recorded as a new adjustment or cost correction with a note, linked through `corrects_movement_id`. The investigated rows stay as they were.

## 6. Reports (roadmap row 11, stock part)

| Report | Content | Who |
|---|---|---|
| Stock on hand | Product, base unit, qty, status (OK / Low / Out), last movement time | Staff + owner. **The owner also sees** average cost and stock value. |
| Low stock | `qty ≤ low_threshold` (incl. 0), sorted by shortfall; *Not counted* and *Unverified* listed separately | Staff + owner |
| Inactive products | Archived products, with last sale and current qty (should be 0) | Owner (staff OD-7) |
| Stock movements | Filterable history (§5.3). Cost columns are owner-only | Owner; staff per OD-7 (no costs) |
| Receipts / deliveries | Date, supplier text, reference, lines, quantities; **costs owner-only** | Staff (no costs) + owner |
| Adjustments and count variances | Reason, delta, before/after, operator, note | Owner |
| Reconciliation | Invariants §5.2 | Owner |

- CSV export of cost-bearing reports is **owner-only**.
- **The public price list (`get_public_price_list()`) never includes stock, thresholds, movements or costs.** No report function is granted to `anon`.

## 7. Acceptance tests

Types: SQL-T (rollback-only, test project), API-T (supabase-js, real test accounts, test project), Browser-T.

| # | Test | Expected | Type |
|---|---|---|---|
| K1 | The same receiving op_id submitted twice (sequential, and concurrent) | One receipt and one set of movements. The second returns `already_recorded` | API-T |
| K2 | The same op_id with different lines | `operation_id_reused`. Nothing written | SQL-T |
| K3 | A receipt while two sales of the same item commit concurrently | The final qty = start + received − sold. The movement chain is unbroken | API-T |
| K4 | Two concurrent receipts of the same item | Both recorded. Qty and average correct regardless of order | API-T |
| K5 | Unit not verified / `can_receive=false` / unknown unit name / client-supplied base_qty | `invalid_unit` / `unit_unverified`. A client base_qty is ignored | SQL-T + API-T |
| K6 | Quantity 0, negative, fractional, above the bound | `invalid_quantity` | SQL-T |
| K7 | Receipt without cost, with stock on hand and a known average | The average becomes NULL ("cost missing"). Movement `unit_cost` NULL. Never 0 | SQL-T |
| K8 | Weighted-average example (`INVENTORY_DESIGN.md` §7) | 21.6552 exact | SQL-T |
| K9 | Receiving an inactive or uncounted product | `inactive` / `not_tracked` | SQL-T |
| K10 | Staff, signed-in non-staff, and anon call `adjust_stock` / `correct_stock_count` / `set_item_cost` | `not_authorized` / permission denied. An audit event is recorded for signed-in attempts | API-T |
| K11 | Adjustment below zero | `insufficient_stock`. Nothing written | SQL-T |
| K12 | Adjustment without a reason, `other` / `data_entry_correction` without a note | Rejected | SQL-T |
| K13 | Count correction racing a sale | Exactly one consistent order. `balance_before` equals the committed balance. Variance reported | API-T |
| K14 | UPDATE/DELETE on `stock_movements` / `stock_receipts` / `audit_events` as authenticated, and through any function | Permission denied / trigger raises | SQL-T |
| K15 | Correction links | A data-entry correction references the original movement. The original is unchanged | SQL-T |
| K16 | Reconciliation after a mixed run (opening, receipts, sales, adjustments, corrections) | All invariants pass. A manually broken fixture is detected | SQL-T |
| K17 | Timeout before commit / after commit on `receive_stock` | `not_found` → Try again once / `done` → stored result. No duplicate | Browser-T |
| K18 | Lock timeout under contention | `busy_retry`. Retrying the same op_id succeeds once | API-T |
| K19 | Staff reports | No cost, average, value or audit fields in any staff response | API-T |
| K20 | Anon | No report or stock function callable. The price list has only the 6 fields | API-T |
| K21 | `inventory_live = false` | Receiving and adjustments → `inventory_not_live` | SQL-T |

## 8. Blockers and decisions
- **Blockers:** G1 (test baseline not run) through G8. Specifically: Chunk 4 not implemented or verified; no catalog exports; 88/88 product decisions unresolved; inventory database layer not written.
- **New decisions:**
  - **OD-7:** may staff see movement history and the inactive-products list (quantities only, never costs)? Proposed: yes.
  - **OD-8:** the variance threshold for flagging count corrections. Proposed: 5 base units or 10 %.
- **Still open:** OD-1…OD-6; approval of the Chunk 7/9 refinements (shared `operations` table, `inventory_live` switch, `audit_events`, operator-initiated re-submission).
