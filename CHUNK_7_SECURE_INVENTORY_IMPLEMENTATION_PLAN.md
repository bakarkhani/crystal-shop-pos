# Chunk 7: Secure Shared Inventory, Implementation Plan

> **Status (2026-10-27): PLAN ONLY. Inventory is NOT implemented, NOT live and NOT secure yet.**
> - No code, SQL, schema, product, price or sale was created or changed for this plan.
> - **Hard prerequisites:**
>   - Chunk 4 security implemented **and verified** (test, then production);
>   - the catalog reconciled across the 3 devices and the cloud;
>   - owner decisions recorded for every active product.
>
>   None of these is met today (gates G1–G8 in `CHUNK_6_CATALOG_RECONCILIATION.md` §7).
> - **Sources (consistent with):**
>   - `INVENTORY_DESIGN.md` v2 (approved D1–D10; `base_unit` corrected to nullable);
>   - `CHUNK_4_SECURITY_PLAN.md` and `supabase/chunk-4/*` (Phase A/B);
>   - `CHUNK_5_INVENTORY_FOUNDATION.md`;
>   - `CHUNK_6_*`.
>
>   Where this plan adds detail, the earlier documents still decide policy.
> - **Roadmap mapping:** this plan specifies roadmap rows 6–11 in `PROJECT_IMPLEMENTATION.md` §C (database layer, units/opening, receiving, POS sales, returns, reports). "Chunk 7" here is the planning step in the requested sequence, not roadmap row 7.

---

## 1. Architecture

```
 3 shop devices (browser/PWA, Next.js pages on Vercel)
   ├─ Supabase Auth session (owner / staff)          ← signed-in identity
   ├─ localStorage: display cache ONLY (catalog prices, last-seen stock with timestamp),
   │                pending-operation records (request id + payload, NOT confirmed),
   │                legacy sales (read-only), session (managed by supabase-js)
   └─ supabase.rpc('<function>', …) with the user JWT
                         │  HTTPS
 Supabase ───────────────▼───────────────────────────────────────────────
   PostgREST → PostgreSQL functions (SECURITY DEFINER, one transaction per call)
   Tables (RLS on; no direct client writes to stock/sales/receipts/returns/audit)
   Public: get_public_price_list() only
```

**Principles (non-negotiable):**
1. **PostgreSQL is the only authority for stock, prices, totals, costs and roles.** The browser never decides any of them.
2. **Every stock change is one function call, which is one transaction.** It authorizes, validates, locks, writes the balance plus movement plus business record plus audit event, and returns a result. Several client calls are never combined to make one change.
3. **The client sends intent, never truth.** Item ids, units, quantities, cash received, an operation id, and the price the user *saw* (only to detect a price change). The server recomputes everything else.
4. **localStorage never authorizes anything.** A cached stock figure is shown as "last confirmed HH:MM", and is never used to allow a sale.
5. **No service-role key in the browser or in Vercel env.** It isn't needed at all for this plan.

## 2. Roles and permissions (approved D1; enforced on the server)

| Capability | Public (anon) | Staff (×2) | Owner |
|---|---|---|---|
| Public price list (name, brand, category, size, note, price of active products) | ✅ `get_public_price_list()` | ✅ | ✅ |
| Read catalog (incl. inactive, unit status) | ❌ | ✅ | ✅ |
| Create/edit products, archive (inactive), set verified units/conversions | ❌ | ❌ | ✅ |
| See stock quantities and low-stock status | ❌ | ✅ `get_stock_levels()` (no cost fields) | ✅ |
| Record a sale (stock-controlled) | ❌ | ✅ | ✅ |
| Enter a paper-slip sale (outage reconciliation, D6) | ❌ | ✅ (flagged `kind='paper'`) | ✅ |
| Receive stock (enter delivery quantity and cost) | ❌ | ✅ | ✅ |
| See average cost, stock value, profit, receipt-cost history | ❌ | ❌ | ✅ |
| Process returns/refunds on v2 sales | ❌ | ✅ within the **return policy** (§2.1) | ✅ |
| Stock adjustments (damage, loss, found, correction), opening count, cost correction | ❌ | ❌ | ✅ |
| Low-stock thresholds | ❌ | ❌ | ✅ |
| Manage staff (activate/deactivate, role) | ❌ | ❌ | ✅ `set_staff_member()` |
| Read sales history | ❌ | ✅ (all shop sales) | ✅ |
| Read audit events | ❌ | ❌ | ✅ |

### 2.1 Return policy for staff ("permitted returns"). **Owner decision OD-1**
- **Proposed default:** staff may process returns on any v2 sale (D8: no deadline), with a refund capped at what was paid for those units.
- **Optional owner setting:** `staff_refund_limit` (Rs.). Above it, the function rejects with `owner_approval_required`, and the owner processes the return. Default: no limit (until the owner decides).

### 2.2 Enforcement layers
1. **Supabase Auth:** email/password, sign-ups off, anonymous sign-ins off.
2. **`staff` table:** an active row plus a role. It's checked **inside every function** (`require_staff(owner_only)`), and by RLS through `is_active_staff()`/`is_owner()` (Chunk 4 Phase A).
3. **Grants:**
   - `anon` may only EXECUTE `get_public_price_list`;
   - `authenticated` may SELECT the catalog, and EXECUTE the staff/owner functions (roles are checked inside);
   - **no INSERT/UPDATE/DELETE grants on stock, sales, receipts, returns, adjustments, operations or audit tables**;
   - cost-bearing tables have **no SELECT** for `authenticated`. Staff read stock through `get_stock_levels()`, which omits costs; the owner reads costs through owner-only functions.
4. **Functions:** `SECURITY DEFINER`, owned by `postgres`, `set search_path = ''`, every name schema-qualified, `revoke all … from public, anon, authenticated` then explicit grants. Inputs are validated. `set local lock_timeout = '5s'` and `statement_timeout` are set per function.
5. **Credentials:**
   - only the publishable key in the browser;
   - the service-role key only in the Supabase dashboard (never in code, `NEXT_PUBLIC_*`, Vercel or the repo);
   - test-project keys only in git-ignored `.env.local` on the development machine. **Production and test are separate projects with separate keys.**

## 3. Data model

Existing ids and history are preserved. New items are **additive**. ★ marks objects that already exist or come from Chunk 4.

| Object | Key fields | Notes |
|---|---|---|
| ★ `items` | `id` (existing text ids, immutable), `name`, `brand`, `category`, `size`, `note`, `price` (per **base unit** once verified), ★`active`, **new**: `base_unit` (nullable), `unit_verified_by`, `unit_verified_at` | Sellable under inventory only if `active` **and** the unit is verified **and** a `stock_items` row exists. Price edits are owner-only, each one written to `audit_events`. |
| `item_units` | `item_id`, `unit_name`, `base_qty int ≥ 2`, `can_receive`, `can_sell`, `sale_price` (required if `can_sell`), `verified_by/at`, `active` | Owner-created and verified. `base_qty` is immutable once used. |
| `stock_items` | `item_id` (pk), `qty_on_hand int ≥ 0` (check), `avg_cost numeric(12,4) null`, `low_threshold int null`, `opened_by/at`, `updated_at` | A row exists ⇔ the product is counted. **The balance is authoritative.** |
| `stock_movements` | `id`, `item_id`, `type` (`opening`, `receive`, `sale`, `return`, `adjust`, `cost_correction`), `qty_base` (signed), `unit_name`, `unit_base_qty`, `qty_in_unit`, `unit_cost`, `balance_after`, `reason`, `note`, `operation_id`, `ref_receipt_id` / `ref_sale_line_id` / `ref_return_line_id`, `created_by`, `created_at` | Append-only audit of every balance change, written in the same transaction. Uniqueness: one `opening` per item; one `sale` per sale line; one `return` per return line. |
| `operations` | `id uuid` (pk, client-generated), `kind` (`sale`, `paper_sale`, `receive`, `return`, `adjust`, `opening`, `unit`, `threshold`, `cost`), `request_hash`, `status`, `result jsonb`, `created_by`, `created_at` | **One idempotency table for every mutating function** (§4.1). Status lookup is `get_operation_status(id)`. |
| `stock_receipts` | `id` (= operation id), `received_at`, `supplier_text`, `note`, `created_by` | The receipt lines are its `receive` movements. |
| ★ `sales` (extended) | existing columns + `kind` (`legacy`, `v2`, `paper`), `operation_id`, `created_by`, `occurred_at` (paper slip time), `paper_ref`, `device_label`, server-computed `total`/`amount_received`/`change` | Legacy rows are untouched and never stock-affecting. |
| `sale_lines` | `id`, `sale_id`, `line_no`, `item_id`, snapshots of `item_name`/`size`/`note`, `unit_name`, `unit_base_qty`, `qty_in_unit`, `qty_base`, `unit_price` (server price at sale), `line_total`, `unit_cost_base` (null if unknown), `returned_qty_base`, `refunded_amount` (with check constraints) | Return counters only increase, and are capped by constraints. |
| `returns`, `return_lines` | `returns.id` (= operation id), `sale_id`, `reason`, `refund_total`, `created_by`; lines: `sale_line_id`, `qty_restock_base`, `qty_damaged_base`, `refund_amount` | The original sale is never edited. |
| `audit_events` | `id`, `at`, `actor`, `action`, `entity`, `entity_id`, `details jsonb` | Written by every function, and by a trigger on owner catalog edits (old/new price). Owner-readable only. |
| `app_settings` | `inventory_live boolean` (default **false**), `staff_refund_limit numeric null` | Owner-only writes through a function. **Inventory stays off until the owner turns it on in the go-live session** (OD-2). |

### 3.1 Units and unresolved products
- Integer stock in the **base unit**. Larger units come **only** from owner-verified `item_units`.
- **First release:** receive in packs/cartons; sell in the base unit.
- **Products with `base_unit` NULL or no `unit_verified_at`:** they can't be counted, received or sold under inventory (`unit_unverified`). They stay visible in the public price list (decision D5; price only).
- **Inactive products:** rejected for sale and receiving (`inactive`). They're kept for history and returns of past sales.

### 3.2 Costing (weighted average, D4)
- **Receive:** `new_avg = (on_hand × avg + qty × cost_per_base) / (on_hand + qty)`, where `cost_per_base = cost_per_unit / unit_base_qty`, stored to 4 decimals.
- **Unknown cost** (`avg_cost` NULL with `on_hand > 0`): the receipt cost is still recorded, but the average stays NULL. If `on_hand = 0`, the average becomes the receipt cost.
- **Correction:** the owner calls `set_item_cost` (a `cost_correction` movement with `qty_base = 0`). Nothing is re-averaged retroactively.
- **Sale:** `unit_cost_base` = the current average, or NULL. NULL lines are **excluded from profit** and counted as "profit unreliable".
- **Return (restock):** at the original line's cost, re-averaged. Damaged units leave their cost in COGS (a loss).
- **Staff** enter the delivery cost (a fact they see on the invoice), validated (≥ 0, bounded, numeric). They can't read averages or profit afterwards.

## 4. Transaction flows

### 4.1 Common skeleton (every mutating function)
1. `require_staff(owner_only?)` → `not_authorized`.
2. If `inventory_live` is required and false → `inventory_not_live`. This applies to sales, receiving and returns of stock-controlled lines. The opening count and units are allowed beforehand for setup.
3. **Claim the operation:** `insert into operations (id, kind, request_hash, created_by, status='pending') on conflict (id) do nothing`.
   - If the row exists **and the hash matches**, return the stored `result` (`already_recorded`), changing nothing.
   - If the hash differs → `operation_id_reused`.
   - Concurrent duplicates serialize on the primary key.
4. Validate the inputs: active and verified items/units, positive integer quantities, bounds.
5. Lock: `select … from stock_items where item_id = any($ids) order by item_id for update` (a fixed order prevents deadlocks). `lock_timeout` → `busy_retry`.
6. Check (stock, caps). Any failure **raises**, which rolls back everything, including the claimed operation.
7. Write the business rows, balance updates, movements and an audit event. Set `operations.status='done'` and `result`.
8. Return a structured result. **Named errors:**
   - `not_authorized`, `inventory_not_live`, `operation_id_reused`, `busy_retry`;
   - `inactive`, `unit_unverified`, `not_tracked`, `invalid_unit`, `invalid_quantity`;
   - `price_changed`, `insufficient_stock` (detail: item, requested, available), `insufficient_cash`;
   - `over_return`, `owner_approval_required`.

### 4.2 Sale: `record_sale(op_id, lines[{item_id, unit_name, qty_in_unit, seen_unit_price}], amount_received, seen_total)`
- The server computes each line's price from `items.price` (or `item_units.sale_price`). If any differs from `seen_unit_price` → `price_changed`, returning the current prices (the user reviews, and a **new** op_id is used).
- Every line needs `active`, a verified unit and a `stock_items` row (D2) → else `inactive` / `unit_unverified` / `not_tracked`.
- Lock and check `qty_on_hand ≥ Σ qty_base` per item, otherwise `insufficient_stock`. Check `amount_received ≥ total`, otherwise `insufficient_cash`.
- Write: `sales` (kind `v2`, server `created_at`, total, change), `sale_lines` (price and cost snapshots), the decrement, `sale` movements, an audit event.
- **Concurrency (3 devices, last unit):** device 1 locks the row, deducts and commits. Device 2 waits on the lock, re-reads `qty_on_hand = 0` → `insufficient_stock` ("only 0 left"). `check (qty_on_hand >= 0)` is the final backstop.

### 4.3 Paper-slip sale (outage, D6): `record_paper_sale(op_id, paper_ref, occurred_at, lines, amount_received)`
The same as 4.2, except: `kind='paper'`, the slip number, and the slip time are recorded. It's **still validated against current stock**. On a shortfall it's rejected, and the owner resolves it first with a recount/adjustment and a reason. `paper_ref` is unique, so the same slip can't be entered twice.

### 4.4 Receiving: `receive_stock(op_id, received_at, supplier_text, lines[{item_id, unit_name, qty_in_unit, cost_per_unit}])`
The products must be tracked, active and verified; units `can_receive`. Lock, then `qty_on_hand += qty_base`. Recompute the average (§3.2). Write a `receive` movement (with cost) and the `stock_receipts` header. Return the new balances (without costs for staff).

### 4.5 Return: `record_return(op_id, sale_id, lines[{sale_line_id, qty_restock_base, qty_damaged_base, refund_amount?}], reason)`
- v2 or paper sales only. Legacy sales are rejected (D3: manual process).
- Lock the referenced `sale_lines` and the `stock_items` rows. Check `returned + new ≤ qty_base`, and the refund ≤ the remaining refundable amount (by default, the price paid × quantity). The staff refund limit applies (OD-1).
- Restock only `qty_restock_base`, at the line cost. Damaged units don't change stock. Cash refund (D7). The original sale is never edited, except for the capped counters.

### 4.6 Adjustment (owner): `adjust_stock(op_id, item_id, delta, reason, note)`
Reasons: `damaged`, `expired`, `lost`, `found`, `correction`, `other` (a note is required for `other`). The result can't go below 0 (`insufficient_stock`). The average is unchanged for decreases, and the current average is used for `found`.

### 4.7 Opening count (owner): `set_opening_stock(op_id, item_id, qty_in_unit, unit_name, cost_per_unit?, low_threshold?)`
The unit must be verified. It creates the `stock_items` row and an `opening` movement **once** (primary key plus unique movement). A repeat → `already_counted`. Cost is optional, and a missing one is flagged. This is allowed before `inventory_live`.

### 4.8 Setup (owner)
- `set_item_unit` (create/verify/deactivate a conversion);
- `verify_item_unit(item_id, base_unit)`, which records who and when;
- `set_threshold`;
- `set_item_cost`;
- `set_app_setting` (`inventory_live`, `staff_refund_limit`). Each writes an audit event.

### 4.9 Reads
- `get_stock_levels()`: staff and owner. Qty, threshold, status (Out/Low/OK/Not counted/Unverified/Inactive). **No cost.**
- `get_operation_status(op_id)`: the caller's own operation, or any for the owner.
- `owner_stock_valuation()`, `owner_profit_report(from, to)`, `owner_receipt_history(from, to)`, `owner_audit_events(from, to)`: **owner-only**.
- `get_public_price_list()` (★): anon. **Never** stock, cost or sales.

### 4.10 Network interruption and retries (client)
1. Before sending, the client stores `{op_id, kind, payload, status:'unconfirmed'}` in `localStorage`, and locks the cart.
2. **On a timeout or network error:** it shows "**Not confirmed. Checking…**", then retries **the same op_id and payload** with backoff. Once online, it calls `get_operation_status(op_id)`:
   - `done` → show the stored result/receipt;
   - not found → it's safe to retry or discard;
   - `pending` → wait, then re-check.
3. **On reopen after a crash:** unconfirmed operations are listed and resolved through `get_operation_status`. **Nothing is ever shown as confirmed without a server result.**
4. **Offline:** stock-controlled actions are disabled ("Offline: can't confirm"). Cached prices stay viewable, with a timestamp.

## 5. Migration and recovery

### 5.1 Gates (all required, in order)
| Gate | Requirement | Evidence to record in `PROJECT_PROGRESS.md` |
|---|---|---|
| G1–G4 | Chunk 4 on the **test** project: baseline, Phase A, test users, app auth and sync containment, Phase B, all SQL/Node/API/browser tests, rollback drill | Test result grids, test logs |
| G5 | Chunk 4 on **production**: verified export, baseline, Phase A, real accounts, deploy, **all 3 devices synced or their pending sales recovered**, Phase B | Export file names, hashes and row counts; per-device sync confirmation |
| G6 | Catalog reconciliation (3 devices + cloud) complete | Reconciliation report, decisions |
| G7 | Every **active** product decided: unit, price unit, conversions, price verification | Completed worksheet |
| G8 | Inventory SQL (this plan) applied to **test**, with all tests passing, then to production after a fresh verified backup | Test logs; backup evidence |
| G9 | Go-live session (shop closed): backup, opening counts, smoke test, **`inventory_live = true`** | Session log |

### 5.2 Unsynced-sales protection before any lockdown
Per device:
- the status bar shows "all synced"; **or**
- staff use "Download pending sales" (Chunk 4 S8) and the owner uploads them through the idempotent legacy upload (insert-only, by sale id), **and** the uploaded count is checked against the file.

Local sales are never deleted. Legacy sales remain `kind='legacy'`, never deduct stock, and are visible in history.

### 5.3 Backups
- Before every production SQL step: a CSV export of `items`, `sales` and (after inventory exists) `stock_items`, `stock_movements`, `sale_lines`, `returns`, `operations` and `audit_events`. Plus the SHA-256 fingerprints and row counts, kept off-repo in two places.
- Each SQL step also saves its own machine-readable baseline (as Chunk 4 Phase A does).

### 5.4 Rollback layers (fastest first; none deletes history)
| Layer | Trigger conditions | Action | Data effect |
|---|---|---|---|
| R-1 | Wrong stock numbers, unexpected errors, staff confused | **`inventory_live = false`** (owner). The POS stops stock-controlled sales; the shop uses paper slips (D6). | None |
| R-2 | A bad app release | Vercel Instant Rollback | None. A stale client can't bypass the server (functions plus RLS). |
| R-3 | A defect in an inventory function | Revoke EXECUTE / replace the function from the reviewed rollback script | None. Tables and rows are kept. |
| R-4 | Inventory schema must be withdrawn | Drop **only** the new functions and policies. **Keep every table with movements, sales, returns, receipts, operations and audit events** (archive, never drop). | None |
| R-5 | Security lockdown problem | `supabase/chunk-4/phase-b-rollback.sql` (⚠ reopens access), then fix forward | None |

### 5.5 Validation checks (run after every step, and nightly once live, by the owner)
- **Balance vs ledger:** `qty_on_hand = Σ movements.qty_base` per item, with an unbroken `balance_after` chain. A mismatch is reported and **never auto-fixed**.
- No negative stock (constraint); no `operations` stuck in `pending` for more than 5 minutes; no sale without lines; no `sale` movement without a sale line, and vice versa; `returned_qty_base ≤ qty_base`.
- Counts after a migration equal the counts before it (items, sales). Every historical sale is still present.

## 6. Acceptance tests

Types:
- **SQL-T**: rollback-only scripts in the **test** project;
- **API-T**: supabase-js with real test accounts against the **test** project;
- **Node**: local unit tests, no network;
- **Browser-T**: headless browser against the test project.

| # | Scenario | Expected | Type |
|---|---|---|---|
| T1 | Two devices sell the **last unit** at the same moment (`Promise.all` of two `record_sale` calls) | Exactly one `recorded`, one `insufficient_stock`. Final `qty_on_hand = 0`. One movement. | API-T |
| T2 | Three concurrent sales of 1 unit with 2 in stock | 2 recorded, 1 rejected. Balance 0. | API-T |
| T3 | The same op_id submitted twice (sequentially, and concurrently) | One sale, one deduction. The second call returns `already_recorded` with the same result. | API-T + SQL-T |
| T4 | The same op_id with a different payload | `operation_id_reused`. Nothing written. | SQL-T |
| T5 | Timeout simulation: the request commits, the response is dropped, the client retries | The retry returns `already_recorded`. The UI shows the receipt once. | Browser-T (network throttling/abort) |
| T6 | App closed while unconfirmed, then reopened | The pending operation is resolved through `get_operation_status`. No duplicate. | Browser-T |
| T7 | Offline | Complete Sale disabled. No local "confirmed" sale. Cached prices labelled. | Browser-T |
| T8 | Client tampers with price/total/cost/role in the request | Server prices used; `price_changed` if different. The role is ignored (taken from `staff`). Cost fields ignored on sale. | API-T |
| T9 | Anon calls any function except the price list, or reads any table | Permission denied | API-T + SQL-T (Chunk 4 B-01…B-09) |
| T10 | Anon price list | Only the 6 approved fields, active products only. **No stock or cost.** | API-T |
| T11 | Staff call owner functions (adjust, opening, units, thresholds, cost, settings, staff management, valuation, profit, audit) | `not_authorized` | API-T + SQL-T |
| T12 | Staff read cost columns or tables directly | Permission denied. `get_stock_levels` has no cost fields. | API-T |
| T13 | Owner valuation and profit | Correct against fixture data. Unknown-cost lines excluded and counted. | SQL-T |
| T14 | Receiving: units, conversion and WAC (worked example in `INVENTORY_DESIGN.md` §7) | Balance and average exact (4 dp). Movement with cost. | SQL-T |
| T15 | Receiving into an unknown-cost item with stock on hand | The average stays NULL. The receipt cost is recorded. | SQL-T |
| T16 | Return: restock 1, damaged 1, refund ≤ paid | Stock +1 only. Counters updated. Over-return → `over_return`. A second identical op → `already_recorded`. | SQL-T + API-T |
| T17 | Return above the staff refund limit (if set) | `owner_approval_required`. The owner succeeds. | SQL-T |
| T18 | Return of a legacy sale | Rejected (manual, D3). | SQL-T |
| T19 | Adjustments: each reason; below zero rejected; `other` without a note rejected | As specified | SQL-T |
| T20 | Unverified unit / missing conversion / `can_sell = false` unit | `unit_unverified` / `invalid_unit` on count, receive and sale | SQL-T |
| T21 | Inactive product | Rejected for sale and receive; absent from the public list; past sales still returnable | SQL-T |
| T22 | Uncounted (no `stock_items`) product while live | `not_tracked` (D2) | SQL-T |
| T23 | A second opening count | `already_counted` | SQL-T |
| T24 | `inventory_live = false` | Stock-controlled sale, receive and return → `inventory_not_live`. Setup functions are allowed. | SQL-T |
| T25 | Paper-slip sale: same slip twice; slip when stock is short | Duplicate rejected (unique `paper_ref`); shortage rejected | SQL-T |
| T26 | Lock timeout under contention | `busy_retry`. The client retries the same op_id. No duplicate. | API-T |
| T27 | Deactivated staff with a still-valid session | All functions → `not_authorized` immediately | API-T |
| T28 | Validation checks (§5.5) after the full test suite | All clean | SQL-T |
| T29 | Public price page (`/`) signed-out | Works. Shows no stock/cost. Makes no table requests (Chunk 4 S1). | Browser-T |
| T30 | Rollback drill: R-1 flag off/on; R-3 function revoke; R-4 drop functions only | No data lost. Counts unchanged. | SQL-T |

**Exit criteria for go-live:** every test passes on the **test** project, with logs recorded in `PROJECT_PROGRESS.md`. Then the production steps under the gates, and T1/T3/T10/T29 re-run as smoke tests after go-live.

## 7. Implementation order (each step needs separate approval)
1. Finish Chunk 4 (G1–G5).
2. Catalog implementation (roadmap 5 / foundation M1) and reconciliation (G6); owner decisions (G7).
3. Inventory SQL: tables, functions and `app_settings`. Write it with a baseline-capture section and a rollback script (pattern from `supabase/chunk-4`). Static audit, then the **test** project (G8, SQL-T).
4. Owner setup screens (units, verification, thresholds, opening counts) + `get_stock_levels` UI.
5. Receiving UI; POS on `record_sale` with the pending-operation recovery; paper-slip entry; returns UI; owner reports.
6. API-T and Browser-T suites, committed to the repo. Full regression.
7. Production migration with backups (G8), then the go-live session (G9).

## 8. Open owner decisions
- **OD-1** Staff return policy: is a refund limit for staff required, and how much?
- **OD-2** Approve the `inventory_live` switch (default off; flipped only in the go-live session) as the go-live and emergency-stop mechanism.
- **OD-3** May staff enter paper-slip sales, or only the owner? (Proposed: staff may; every entry is audited.)
- **OD-4** Device labels for sales (for example "Counter", "Device B"): optional, used only for troubleshooting.
- Still open from earlier chunks: per-product decisions (`CHUNK_6_PRODUCT_DECISIONS.md`), exports for reconciliation, and the test-project baseline results.
