# Crystal Shop POS — Inventory Design v2 (PROPOSAL)

> **Status: design revision 2 (Chunk 3, 2026-10-27). Owner decisions D1–D10 were APPROVED on 2026-10-27 (§15), and the design below is updated to match them. Nothing here is implemented.**
> - No table, column, function, RLS policy or migration described here exists yet.
> - SQL in this document is an **illustrative sketch, not a migration. Do not run it.**
> - **v2 supersedes the v1 proposal** (an offline-first local ledger, single device). The owner has now confirmed three devices with shared stock, blocked sales when stock is short, purchase costs and returns. v1's offline, device-local model can't guarantee any of those. See §15.
>
> Roadmap: [`PROJECT_IMPLEMENTATION.md`](PROJECT_IMPLEMENTATION.md) · Progress: [`PROJECT_PROGRESS.md`](PROJECT_PROGRESS.md)

**Labels used in this document:**
- **[R#]** = a confirmed owner requirement;
- **[T]** = a technical recommendation;
- **[D#]** = an owner decision. All of D1–D10 are **approved**, as listed in §15.

---

## 1. Confirmed owner requirements

| # | Requirement |
|---|---|
| R1 | About 100 products. |
| R2 | Three devices/users: the owner and two brothers. |
| R3 | The existing Next.js app, hosted on Vercel. |
| R4 | Supabase is part of the project. |
| R5 | **Stock is shared consistently across all three devices.** |
| R6 | Products are sold as pieces, packs or cartons, with **different conversions per product**. |
| R7 | Stock ranges from 5–6 pieces to 3–4 cartons per product. |
| R8 | **Per-product** low-stock thresholds. |
| R9 | **Purchase costs must be recorded.** |
| R10 | The opening stock is counted **while the shop is closed**. |
| R11 | **A sale is blocked if the requested quantity is unavailable.** |
| R12 | **Product IDs stay stable** when the product list is reordered. |
| R13 | **Basic returns and refunds** are included. |
| R14 | Suited to a small shop: no warehouse or enterprise features. |

---

## 2. Current system, verified from source (unchanged facts that drive the design)

- **Hosting and runtime:**
  - every page is statically prerendered;
  - there are **no API routes**, no server code, no `supabase/` folder and no migrations;
  - the Supabase client uses **only** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`lib/supabase.js`);
  - **Supabase Auth isn't used anywhere.**
- **Supabase usage today:**
  - `items` upsert/select and `sales` upsert from the browser with the anon key;
  - RLS is enabled with `for all using (true) with check (true)` on both tables, so **anyone with the public anon key can read, change or delete everything**.
- **Login:** client-side SHA-256 compare against a public env var, plus an unsigned `localStorage` session. It falls back to default credentials when the env vars are unset.
- **Catalog:**
  - `localStorage["crystal_items"]` is the source of truth on each device;
  - **⚠ critical existing issue:** `syncNow()` (`lib/sync.js`) upserts the **whole local catalog** to Supabase on app load, on tab focus, when coming back online, every 5 minutes and after each sale, with last write winning. **With three devices, a device holding stale prices silently overwrites price edits made on another device.** This isn't fixed in this chunk; it's addressed in roadmap Chunk 5 and blocked at the database level by Chunk 4.
- **Product identity:**
  - `id` is the only reliable key;
  - the seed data has 10 repeated names and 7 repeated name+size pairs, separated only by `note`;
  - seed ids are generated from **array position** (`seed-1`…`seed-88`, module counter);
  - manual adds get `local-<ms>-<rand>`;
  - CSV rows without an id get a **new id on every import**;
  - push/pull and CSV carry only the 8 known item fields.
- **Sales:**
  - `localStorage["crystal_sales"]`: `{ id, dateISO, synced, lines[{itemId,name,size,qty,unitPrice,lineTotal}], total, amountReceived, change }`;
  - they are pushed to the `sales` table (lines as jsonb) and **never pulled**, so each device only knows its own sales;
  - the variant `note` isn't snapshotted on lines.
- **Whether production currently has Supabase configured, and what data it holds, is unknown.** It must be checked at the start of roadmap Chunk 4.

---

## 3. Recommended architecture

```
 ┌──────────── 3 phones/tablets (browser / installed PWA) ─────────────┐
 │  Next.js pages (existing, served by Vercel)                         │
 │  supabase-js client, logged in with Supabase Auth (staff session)   │
 │  localStorage: UI cache only (catalog prices for display, session,  │
 │  in-flight request id, legacy sales kept read-only)                 │
 └───────────────┬─────────────────────────────────────────────────────┘
                 │ HTTPS: supabase.rpc('record_sale', …) etc. with the user's JWT
 ┌───────────────▼─────────────────────────────────────────────────────┐
 │ Supabase                                                            │
 │  Auth (3 accounts, no public sign-up)                               │
 │  PostgREST → PostgreSQL functions (one transaction per call)        │
 │  Tables with RLS: items, item_units, stock_items, stock_movements,  │
 │  stock_receipts, sales, sale_lines, returns, return_lines, staff    │
 └─────────────────────────────────────────────────────────────────────┘
```

- **[T] Vercel** keeps hosting the existing Next.js app. No change of host and **no separate backend server.**
- **[T] Supabase PostgreSQL is the single authoritative store** for products, stock, movements, receipts, sales and returns.
- **[T] Stock-changing operations are PostgreSQL functions** called with `supabase.rpc()`:
  - `record_sale`, `record_return`, `receive_stock`, `set_opening_stock`, `adjust_stock`, `set_item_unit`, `set_threshold`.
  - **Atomicity comes from the database function, not from the caller.** PostgREST runs each function call in **one transaction**, so either every statement in it commits or none does.
  - Ordinary client-side table writes (`.insert()`, `.update()`, several in a row) are **not** atomic together and must **not** be used for stock. Table write privileges are revoked so they can't be.
- **[T] Why not Next.js API routes for this?**
  - The functions already give a transaction, authorization through `auth.uid()`, and constraints. An API route would add a network hop and a second place for logic.
  - It would also need a privileged key on Vercel, without a benefit for these operations.
  - API routes remain an option for future admin-only tasks. If they're ever added, a service-role key may only live in a **server-only** Vercel env var (never `NEXT_PUBLIC_*`) and is **not needed for v1**.
- **[T] `localStorage` is not authoritative for inventory.** It keeps:
  - a display cache of the catalog and prices (labelled with its time);
  - the Supabase Auth session (managed by supabase-js);
  - the id of an in-flight sale or return request (for timeout recovery, §10);
  - the existing legacy sales, read-only.
- **[T] Static pages stay static.** All data is fetched in the browser after login, as now.

---

## 4. Security prerequisite (MANDATORY before live inventory)

Shared inventory, costs and refunds on the current open database would let anyone with the public anon key rewrite stock, sales and costs. **No real inventory data may be entered until all of the items below are done and verified.** In the roadmap this is **Chunk 4**, moved ahead of all inventory work.

1. **Staff authentication:** Supabase Auth with email and password for exactly three accounts. The owner creates them in the Supabase dashboard, and **public sign-ups are disabled**.
   - This replaces `lib/auth.js` (the public hash, the unsigned session and the default credentials).
   - Logging in needs internet; supabase-js keeps the session (with refresh) on the device.
2. **Roles:** a `staff` table (`user_id`, `display_name`, `role` = `owner` | `staff`, `active`). Each function checks `auth.uid()` against it. Permissions follow **approved D1**:
   - **owner:** view purchase costs and profit, adjust stock, manage units and thresholds, **manage staff** (activate or deactivate accounts and change roles through owner-only functions; logins are created in the Supabase dashboard);
   - **staff:** sell, receive stock (entering the delivery cost) and process returns.

   Costs, profit and administrative actions are restricted on the server, not just hidden in the UI.
3. **RLS and privileges:**
   - **drop** the `Allow all` policies;
   - `anon` gets **no access** to any table. Its only access is read-only access to a restricted public price view (**approved D5**: name, brand, category, size, note and price only; **never** stock quantities, costs or profit);
   - `authenticated` gets `SELECT` only where its role allows;
   - **no `INSERT/UPDATE/DELETE` grants on stock, sales, receipts or returns tables.** Those change only through functions.
4. **Functions:**
   - `SECURITY DEFINER` with a fixed `search_path`;
   - `EXECUTE` granted to `authenticated` only, never `anon`;
   - each one checks the role first;
   - inputs are validated inside the function.
5. **Costs and margins:** **owner-only** (approved D1), enforced through owner-only tables, views or functions, not just hidden in the UI. Staff enter a delivery's cost when receiving, but can't read stored average costs, sale-line costs or profit.
6. **Keys:**
   - only the anon key is in the browser (it's public by design, so safety comes from RLS);
   - **no service-role key** anywhere in the client bundle or in `NEXT_PUBLIC_*` vars;
   - verify by searching the built `.next/static` output.
7. **Retire legacy anon writes:**
   - the old browser code (`pushItemsToSupabase`, `pushSalesToSupabase` with the anon key) must stop writing;
   - after RLS lockdown, the database refuses those writes even from stale cached clients (the service worker can serve an old bundle once after a deploy);
   - the **auto catalog push** is removed or replaced in Chunk 5.
8. **Verification (in Chunk 4):** automated checks that:
   - anon can't read sales or costs and can't write anything;
   - a staff account can't call owner-only functions;
   - a signed-out browser can't reach protected data.
9. **Test environment first (approved D9):** every database and security change is applied and tested on a **separate Supabase test project** before production.
   - Production credentials are never put in the browser beyond the public anon URL/key pair the app already uses.
   - Secrets are never committed: `.env.local` is git-ignored by the existing `.env.*` rule. Any test-only service-role key lives only in a non-`NEXT_PUBLIC_` variable used by local test scripts.
10. **⚠ Lockdown sequencing hazard (protects unsynced sales):** today's sync pushes sales with the **anon** key.
    - Once production RLS blocks anon writes, any device still holding **unsynced** sales can no longer upload them, although they stay safe in that device's `localStorage`.
    - So, before production lockdown, each of the three devices must either show **"Online · all synced"**, or an authenticated, insert-only legacy upload path must be live first.
    - Either way, nothing on the device is deleted.

**Dependency chain:** Chunk 4 (security) → Chunk 5 (shared catalog) → Chunk 6 (inventory database layer) → Chunks 7–11 (features). See §13.

---

## 5. Data model: the smallest set that meets the requirements

### 5.1 Is each piece needed?

| Element | Needed? | Why |
|---|---|---|
| Products with stable ids | **Yes** | R12. The existing `items` table is kept, with existing ids reused verbatim. |
| Current balance per tracked product | **Yes** | R11 and R5 need a fast, lockable number to check and deduct inside a transaction. |
| Movement history | **Yes, simple** | An audit of every balance change (who, when, why). Used to reconcile the balance. |
| Receiving records with cost | **Yes** | R9. A small header plus `receive` movements that carry the cost. |
| Sale lines referencing product and deduction | **Yes** | Returns (R13) must point at a line, and profit needs the sale-time cost. jsonb lines can't be constrained or locked. |
| Return records linked to sale lines | **Yes** | R13, to stop over-returning and to keep history. |
| Warehouses, batches, serials, suppliers module, accounting | **No** | R14. Not required. |

### 5.2 Tables (proposed; created by reviewed migrations in Chunk 6)

| Table | Key columns | Notes |
|---|---|---|
| `staff` | `user_id` (pk → `auth.users`), `display_name`, `role`, `active` | Chunk 4 |
| `items` *(existing, extended additively)* | `id text pk` (existing values kept), `name`, `brand`, `category`, `size`, `price` (= price per **base unit**), `note`, `updated_at` + **new**: `base_unit text` (**nullable, no default**; NULL = unverified until the owner confirms it, per D10), `unit_verified_by`, `unit_verified_at`, `active boolean not null default true`, `created_at` | Soft delete via `active=false`. Hard delete is blocked once sale lines reference the item. A product with `base_unit` NULL (or no `unit_verified_at`) can't be counted or sold under inventory. *(Corrected 2026-10-27, Chunk 6: this previously read `not null default 'piece'`, which conflicted with D10.)* |
| `item_units` | `id`, `item_id`, `unit_name` (e.g. `pack`, `carton`), `base_qty int check (base_qty >= 2)`, `sale_price numeric null`, `can_sell bool`, `can_receive bool`, `verified_by`, `verified_at`, `active`; `unique(item_id, unit_name) where active` | Per-product conversions (§6). |
| `stock_items` | `item_id pk → items`, `qty_on_hand int not null check (qty_on_hand >= 0)`, `avg_cost numeric(12,4) null check (avg_cost is null or avg_cost >= 0)` (null = **cost unknown**, approved D4), `low_threshold int null check (low_threshold >= 0)`, `opened_at`, `opened_by`, `updated_at` | **A row exists ⇔ the product is tracked.** No row means *Not tracked*. This is the **authoritative balance** used for validation. |
| `stock_movements` | `id`, `item_id`, `type` (`opening` / `receive` / `sale` / `return` / `adjust` / `cost_correction`), `qty_base int` (signed; 0 for `cost_correction`), `unit_name`, `unit_base_qty`, `qty_in_unit`, `unit_cost numeric(12,4)`, `balance_after int`, `reason`, `note`, `receipt_id`, `sale_line_id`, `return_line_id`, `created_by`, `created_at default now()` | Append-only audit. **Uniqueness backstops:** one `opening` per item; one `sale` movement per `sale_line_id`; one `return` per `return_line_id`; one `receive` per receipt and item. |
| `stock_receipts` | `id uuid pk` (client-generated, used for idempotency), `received_at`, `supplier_text null`, `note`, `created_by`, `created_at` | Receiving header. No supplier module. |
| `sales` *(existing, extended additively)* | existing columns + **new**: `kind` (`legacy` / `v2` / `paper`), `created_by`, `request_hash`, `status`, `device_label`, `occurred_at` (paper slip time; D6), `paper_ref` | Legacy rows keep jsonb `lines` and are never stock-affecting. v2 and paper rows use `sale_lines`. |
| `sale_lines` | `id`, `sale_id`, `line_no`, `item_id → items`, snapshot `item_name`/`size`/`note`, `unit_name`, `unit_base_qty`, `qty_in_unit`, `qty_base`, `unit_price` (per sale unit), `line_total`, `unit_cost_base numeric(12,4) null` (cost at sale time), `stock_controlled bool`, `returned_qty_base int default 0 check (returned_qty_base between 0 and qty_base)`, `refunded_amount numeric default 0 check (refunded_amount between 0 and line_total)` | The check constraints are the backstop against over-returning and over-refunding. |
| `returns` / `return_lines` | `returns.id uuid pk` (client-generated), `sale_id`, `reason`, `refund_total`, `created_by`, `created_at`; `return_lines`: `sale_line_id`, `qty_restock_base`, `qty_damaged_base`, `refund_amount` | §8. |

**Balance vs ledger [T]:**
- `stock_items.qty_on_hand` is **authoritative for validation**. `stock_movements` is the **audit trail**.
- They stay consistent because **both are written only by the same function, in the same transaction**. No other write path exists (privileges are revoked).
- A reconciliation query checks that `qty_on_hand` equals the sum of `qty_base` over each item's movements, and that `balance_after` forms an unbroken chain.
- A mismatch is **reported to the owner and never auto-corrected**. A correction is an explicit owner `adjust`.

---

## 6. Stock units: pieces, packs and cartons (R6, R7)

- **[T] Each product has one base unit**, the smallest unit the shop sells or counts that product in, such as `piece` or `pack`. **All stock and thresholds are integers in the base unit.** `items.price` is the price per base unit (today's meaning).
  - A product only ever sold as whole packs can simply use `pack` as its base unit and needs no conversion.
- **Larger units** are optional rows in `item_units`. Each one states how many base units it holds, **directly** (e.g. `carton = 144 pieces`), not as a chain like "carton = 12 packs = …". That avoids compounding mistakes.
  - Each row has `can_receive` and `can_sell` flags, and a `sale_price` that's required for `can_sell`. A pack price isn't assumed to be `base_qty × piece price`, because packs are often discounted.
- **Verification:**
  - only the owner can create or verify a unit, after checking the physical pack or the invoice;
  - an unverified or inactive unit can't be used;
  - the app **never invents** a conversion: a product without a verified unit can only be received and sold in its base unit.
- **Immutability:**
  - once a unit has been used, its `base_qty` can't change;
  - a corrected size means deactivating it and creating a new unit;
  - every movement and sale line stores `unit_name`, `unit_base_qty` and `qty_in_unit` as used, so history never depends on later edits.
- **Validation in functions:**
  - `qty_in_unit` is a positive integer;
  - `qty_base = qty_in_unit × unit_base_qty` must fit an int;
  - an unknown, unverified or inactive unit is rejected (`invalid_unit`).
- **Display:** "50 pieces (= 2 cartons + 2 pieces)" is computed only from verified units.
- **Current price unit (approved D10):** nothing in the existing data states whether a price is per piece, pack or carton. Appendix A audits every seed product and flags **all 88** for owner verification.
  - The live catalogs on the devices may differ from the seed list, so the Chunk 5 consolidation report repeats this audit on the real catalog.
  - No product is counted or sold under inventory until its base unit, and the unit its current price refers to, are confirmed.
- **Minimum viable release [T]:** **receiving** in packs or cartons, with conversion, plus **selling in the base unit only**. Selling a whole pack or carton of a piece-based product is enabled per product later, by adding `can_sell` and a `sale_price` to that unit.
  - This keeps checkout simple and removes price ambiguity.
  - Trade-off: until then, selling a pack of a piece-based product means entering N pieces.
  - The data model supports both from the start.

---

## 7. Costing: weighted average cost (R9)

- **FIFO** tracks the cost of each purchase lot separately. It's more exact when prices change, but it needs lot records and per-sale lot consumption, which is too much for this shop (R14).
- **Weighted average cost (WAC) [T, recommended default]** keeps one `avg_cost` per base unit per product, updated on every receipt. It's simple, standard for small retail, and accurate enough here.
- **On receive:**

  `new_avg = (qty_on_hand × avg_cost + qty_received_base × cost_per_base) / (qty_on_hand + qty_received_base)`

  where `cost_per_base = cost_per_received_unit / unit_base_qty`. The result is stored to 4 decimals. If `qty_on_hand = 0`, then `new_avg = cost_per_base`.
  - *Example:* there are 10 pieces on hand at Rs. 20. Two cartons of 24 pieces arrive at Rs. 528 per carton, so Rs. 22 per piece for 48 pieces. The new average is (10×20 + 48×22) / 58 = **Rs. 21.6552 per piece**.
- **Opening stock cost is optional (approved D4).** The quantity can be recorded when the cost is unknown, and `avg_cost` stays **null**, flagged **"cost missing"** on the stock page and in reports.
  - **Receiving while the cost is unknown:** if `qty_on_hand > 0` and `avg_cost` is null, the receipt's own cost is still stored on its movement, but the average **stays unknown**, because averaging with an unknown can't be reliable. If `qty_on_hand = 0`, the average becomes the received cost.
  - **Correction:** the owner can set a known cost through the owner-only `set_item_cost(item_id, cost_per_base, note)`, which records an audit movement with `qty_base = 0`. From then on the average is known. Nothing is re-averaged retroactively.
  - **Profit:** sale lines recorded while the cost was unknown have `unit_cost_base = null`. They are **excluded from profit** and counted as "profit unreliable for N lines". They are never valued at 0.
- **Sale time:** `record_sale` copies the current `avg_cost` into `sale_lines.unit_cost_base`. **Profit reports always use that stored value**, never today's average, so history is stable.
- **Selling doesn't change the average. A restocking return** puts units back at the **original line's** `unit_cost_base` and re-averages with the same formula. A **decreasing adjustment** keeps the average. An **increasing adjustment** (a "found" item) uses the current average.

---

## 8. Atomic shared-stock sale (R5, R11)

### 8.1 Flow
1. When the POS starts a checkout, it creates `sale_id = crypto.randomUUID()`, kept for that cart until it's confirmed or discarded.
2. Complete Sale calls `supabase.rpc('record_sale', { p_sale_id, p_lines: [{item_id, unit_name, qty_in_unit, expected_unit_price}], p_amount_received, p_expected_total })`.
3. The function runs as **one transaction**:
   1. **Authorize:** `auth.uid()` must be an active staff member. Otherwise it raises `not_authorized`.
   2. **Claim the id:** `insert into sales (id, kind='v2', status='pending', request_hash, created_by) … on conflict (id) do nothing`.
      - If the id already exists and its `request_hash` matches, it **returns the stored result** (`already_recorded`) and deducts nothing.
      - If the hash differs, it raises `request_id_reused`.
      - Two identical requests at the same moment serialize on the primary key: the second waits, sees the first's commit, and returns `already_recorded`.
   3. **Resolve lines:** items must be active; units must be verified, active and sellable; quantities must be positive integers. It computes `qty_base`.
      - The current server price must equal `expected_unit_price`, otherwise it raises `price_changed` with the new prices. Prices are never taken from the client unchecked.
   4. **Lock stock:** `select … from stock_items where item_id = any(…) order by item_id for update`. The fixed order prevents deadlocks.
   5. **Check stock:** every stock-controlled line needs `qty_on_hand ≥ qty_base`, summed per item if it appears twice. On any shortfall it raises `insufficient_stock` with a detail listing `{item_id, requested, available}`. **The whole transaction rolls back**, including the claimed id, so nothing is recorded or deducted.
   6. **Uncounted items:** these are **rejected** with `not_tracked` (**approved D2**). There's no transition mode: unknown stock is never treated as unlimited or as zero. A product becomes sellable only after its opening quantity has been set and verified (§9).
   7. **Cash:** `p_amount_received ≥ total` (fixes defect 4); otherwise `insufficient_cash`. `p_expected_total` must equal the server total.
   8. **Write:**
      - insert `sale_lines` with `unit_cost_base = avg_cost`;
      - `update stock_items set qty_on_hand = qty_on_hand - x` (with the `check (qty_on_hand >= 0)` constraint as a final backstop);
      - insert a `sale` movement per stock-controlled line (unique per `sale_line_id`);
      - set `sales.status = 'completed'`, the totals, the change and `created_at = now()`.
   9. It returns `{status: 'recorded', sale_id, lines, total, change, created_at}`.
4. The POS shows the receipt **only** after `recorded` or `already_recorded`.

### 8.2 Guarantees and where they come from

| Guarantee | Mechanism |
|---|---|
| No oversell between devices | Row locks (`for update`) plus a check-then-update inside one transaction, with the `check (qty_on_hand >= 0)` constraint as a backstop |
| Sale and deduction succeed or fail together | A single function call means a single transaction. Any exception rolls back everything. |
| Retry never deducts twice | A client-generated `sale_id` primary key with request-hash comparison, plus a unique `sale` movement per `sale_line_id` |
| Failed sale deducts nothing | An exception rolls back, and no movement exists without a line |
| Clear result | A structured return, or a named error (`insufficient_stock`, `price_changed`, `not_tracked`, `invalid_unit`, `insufficient_cash`, `not_authorized`, `request_id_reused`) that the POS maps to plain messages |

**Not guaranteed:** browser-only checks, `localStorage` or several separate client calls, which is why none of them are used for stock.

### 8.3 Sketch (illustrative only; NOT a migration; not applied)
```sql
-- SKETCH ONLY. Real code is written, reviewed and tested in Chunk 6 on the separate Supabase test project first (D9).
create function record_sale(p_sale_id uuid, p_lines jsonb, p_amount_received numeric, p_expected_total numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_hash text := md5(p_lines::text || p_amount_received::text || p_expected_total::text);
begin
  perform require_role('staff');                                   -- raises not_authorized
  insert into sales (id, kind, status, request_hash, created_by)
       values (p_sale_id, 'v2', 'pending', v_hash, auth.uid())
       on conflict (id) do nothing;
  if not found then return existing_sale_result(p_sale_id, v_hash); end if;  -- or raises request_id_reused
  -- resolve lines, validate units/prices, lock stock_items rows ORDER BY item_id FOR UPDATE,
  -- raise insufficient_stock (with detail) if any shortfall  → full rollback
  -- insert sale_lines, update stock_items, insert stock_movements, finalize sales row
  return jsonb_build_object('status', 'recorded', 'sale_id', p_sale_id /* , … */);
end $$;
revoke all on function record_sale from public, anon;
grant execute on function record_sale to authenticated;
```

The other stock functions follow the same pattern: authorize, claim the client id (idempotent), lock rows in a fixed order, validate, write the balance and movement together, return a structured result.

---

## 9. Opening stock (R10)

**Preconditions:**
- Chunks 4–6 are verified on production;
- the POS stock path (Chunk 9) is **deployed in the same go-live window** (§13.2);
- the shop is closed.

1. **Recovery point:**
   - take an export of the Supabase tables (`items`, `sales`, plus any new tables) and **verify it opens**;
   - each device downloads its JSON backup (from Chunk 5);
   - record the time and who did it in `PROJECT_PROGRESS.md`.
2. **Set up units (owner):** add any verified pack or carton conversions needed for counting or receiving.
3. **Count** each product (the stock page lists *Not counted* products):
   - enter the quantity, in the base unit or a verified larger unit, which converts and shows "= N pieces";
   - enter the cost per base unit if it's known; leaving it blank flags **cost missing** (D4);
   - enter an optional low threshold;
   - confirm the **selling unit** of the current price from the D10 audit (Appendix A). Products whose unit is still unverified can't be counted.
4. **Confirm per product:** a dialog shows "Set opening stock for *Care Baby S (Large Pack / Standard)*: 42 pieces at Rs. 21.50 = Rs. 903. This can't be repeated; later corrections are adjustments." Tapping **Apply** calls `set_opening_stock(p_request_id, item_id, qty, unit, cost, threshold)`.
5. **Atomic per product:** the function creates the `stock_items` row and the `opening` movement in one transaction, recording `opened_by = auth.uid()` and `opened_at = now()`.
   - A second attempt for the same item fails (the `stock_items` primary key and the unique opening movement), and the UI shows "already counted".
   - **An interruption** only ever leaves whole products counted or not counted; the checklist shows which remain.
6. **Zero is explicit:** counting 0 creates a tracked, out-of-stock product. *Not counted* (no row) is **never** shown or treated as 0 or as unlimited.
7. **History:** legacy sales and all sales made before a product's opening row never touch stock, because they have no stock-controlled lines for it. **Nothing is deducted retroactively.**
8. **Corrections after opening** are owner `adjust` movements with a reason, never a second opening.

---

## 10. Receiving stock and costs (R9)

The **Receive stock** screen records:
- date (defaults to today);
- optional supplier text and note;
- lines of product, unit (base or a verified `can_receive` unit), quantity, and **cost per that unit**.

The screen previews "= N base units at Rs. X per base unit" and the resulting balance.

- `receive_stock(p_receipt_id, …)` runs in one transaction:
  - authorize;
  - claim the receipt id, so a retry returns the stored result;
  - lock the `stock_items` rows in order;
  - for each line, add `qty_base`, recompute `avg_cost` (§7), and insert a `receive` movement with `unit_cost`, `balance_after`, `created_by` and `created_at`.
- Receiving is **only for tracked products**. Untracked products must be counted first, which avoids an unknown baseline.
- Corrections are owner `adjust` movements with the reason `correction` and a note referencing the receipt. Receipts are never edited.

---

## 11. Returns and refunds (R13)

**Start a return:** from a **v2** sale in Sales History, choose **Return items**. For each line:
- quantity to restock (usable);
- quantity damaged (not restockable);
- refund amount.

The refund defaults to the price paid per base unit × quantity. It may be lower, never higher.

`record_return(p_return_id, sale_id, lines, reason)` runs in one transaction:
1. Authorize (staff or owner, per approved D1) and claim `p_return_id` (idempotent: a retry returns the stored result).
2. Lock the referenced `sale_lines` rows `for update`. Check that each belongs to the sale, and that `returned_qty_base + new ≤ qty_base` and `refunded_amount + new ≤ line_total`. The table checks are the backstop. Otherwise it raises `over_return`.
3. Write:
   - insert `return_lines` and update the line's `returned_qty_base` and `refunded_amount`;
   - for **restockable** quantity on a tracked product, add it back to `stock_items` at the line's `unit_cost_base`, re-average, and insert a `return` movement;
   - **damaged** quantity doesn't change stock and is recorded only on the return line.
4. The original sale and its lines are **never edited**, except for the two running counters, which only increase and are constrained.

**Reporting:**
- **net sales** = sales − refunds;
- **COGS** = Σ sold `qty_base × unit_cost_base` − Σ restocked `qty × unit_cost_base`;
- damaged returns keep their cost in COGS, so they show as a loss.

**Legacy (pre-inventory) sales (approved D3):** these have no line ids, so they can't be safely linked. **The app doesn't process returns for them, and no historical stock deduction is ever invented for them.** The owner handles them manually: refund in cash and, if the item goes back on the shelf, make an owner `adjust` (+qty, reason `correction`, note "return of legacy sale <id>").

**Return deadline (approved D8):** the software enforces no deadline in the first release. Every return keeps its full audit record (who, when, sale and line, quantities, refund), and the owner manages the policy.

**Out of scope:** exchanges, store credit and card refunds. Refunds are **cash only** in the first release (**approved D7**).

---

## 12. Low stock, reports and the UI

**Thresholds:**
- `stock_items.low_threshold` is set **per product, in base units** (R8). The screen shows its equivalent ("≤ 24 pieces = 1 carton") when a verified unit exists.
- Status: **Out** (0) · **Low** (≤ threshold) · **OK** · **No threshold** (null) · **Not counted** (no row; listed separately, never alerted as low or out).

**First-release reports** (Chunk 11):
1. Current stock, with value at average cost (owner only).
2. Products at or below threshold, plus the *Not counted* list.
3. Stock received, with costs, by date range.
4. Sales and returns by date: gross, refunds, net. Legacy sales are included as sales and labelled.
5. Estimated gross profit (owner only) from the stored line costs. Lines without a cost (untracked or legacy) are excluded and counted as "profit unknown for N lines".
6. A reconciliation check of balance vs movements (owner).

**UI, kept small** (mobile-first, existing styles):
- **POS** (existing page): live availability next to each search result, "Complete Sale" calls the server, and the clear states from §13.1.
- **Stock** (one new page, nav link "Stock"): a list with search and a status filter. Actions per product:
  - *Set opening stock* (only while not counted);
  - *Receive*;
  - *Adjust* (owner);
  - *Units* (owner);
  - *Threshold*.

  The page also offers a "Receive delivery" button for several products at once.
- **Sales** (existing page): reads from the server and adds **Return items** on v2 sales.
- **Reports:** one page with a few sections. No new menus beyond **Stock** and **Reports**.

**Permissions (approved D1):**
- **owner:** everything, including costs, profit, adjustments, units, thresholds and staff management;
- **staff:** sell, receive stock (entering cost), view stock quantities and process returns. Cost and profit data is blocked on the server for staff.

---

## 13. Internet, devices and go-live

### 13.1 Behavior

| Situation | Behavior |
|---|---|
| All devices online | Each sale goes through `record_sale`. Availability on screen is refreshed after every sale and when the POS opens. |
| Two devices sell the last units at the same time | Row locks serialize them. The first commits. The second gets `insufficient_stock` with the true remaining quantity: "Only 2 left. Adjust the cart." |
| Request reaches the server but the response is lost (timeout) | The POS shows **"Not confirmed. Checking…"** and re-sends the **same `sale_id` and payload**. The server returns `already_recorded` (with the receipt) or records it now. The cart is locked during this, so it can't be edited into a different request. |
| App closed or crashed while unconfirmed | The pending `sale_id` and payload are kept in `localStorage`. On reopen, the POS calls `get_sale_status(id)` and shows the receipt, or **"This sale was NOT recorded. Retry or discard."** |
| Internet or Supabase down | **Stock-controlled sales can't be completed.** The POS shows "Offline: sales can't be confirmed" and disables Complete Sale. **Offline sales are never queued as confirmed.** Cached prices and the public price list stay viewable, labelled "prices as of HH:MM, stock not confirmed". |
| Retry after a definite failure | Insufficient stock or a price change means the cart is edited and a **new** `sale_id` is used. A network failure means the **same** `sale_id` is retried. |
| Outage fallback (**approved D6**) | **No sale is confirmed offline.** Staff write each sale on a numbered paper slip (time, items, quantities, cash). When the system is back, each slip is **reconciled explicitly** through an **"Enter paper sale"** form (Chunk 9). It records `kind='paper'`, the paper slip number, and the **time written on the slip** (`occurred_at`) as well as the server time (`created_at`). It is **still validated against current stock**, so it's never a blind replay or a stock bypass. If stock is insufficient, the entry is refused, and the owner resolves the difference first with a recount or an adjustment with a reason. Reports show paper sales by their slip time, with a "paper" flag. |

### 13.2 Go-live order (one closed-shop session)
1. Chunks 4–11 are deployed and verified on the test project; Chunks 4–8 also on production. Chunks 9–11 (the POS server path, returns and reports) are deployed to production **during** this session, after step 4.
2. The shop is closed. Every device is online and **has uploaded its legacy sales** (Chunk 5). Every device's pending-sales count is 0.
3. Make the backups (§9, step 1).
4. Set up units, then count and apply opening stock for **every product that should be sellable** (§9). Uncounted products **can't be sold** (D2), and every counted product's selling unit must be verified (D10).
5. On each device, reload the app **twice** and confirm the version label, so the service worker isn't still serving the old bundle with the legacy local sale path.
6. Do a test sale and a test return on one product, then reverse them with an adjustment, or record them as real.
7. Open the shop. From then on every sale deducts stock on the server.

There is **no window** where real sales happen after counting but before deduction is live.

---

## 14. Product identity, CSV and existing data (R12)

1. **Existing ids are kept verbatim** (`seed-N`, `local-…`, any cloud ids). They are never regenerated, renumbered or matched by name.
2. **Freeze the seed list (Chunk 5):** replace the position counter in `lib/seedData.js` with **explicit literal ids**, identical to today's assignments (`seed-1`…`seed-88`), so reordering can't change identity.
   - Once the server catalog exists, seeding never runs against the server again. It remains only as an empty-database bootstrap.
3. **New products** get `item-<uuid>`, created through an authorized insert.
4. **Catalog consolidation before go-live (Chunk 5):** a read-only report merges the cloud `items` with each device's exported local catalog. It lists:
   - same id, same content → fine;
   - **same id, different content** → the owner picks the correct version;
   - ids found on only one device → added;
   - **different ids with the same name+size+note** → possible duplicates. The owner keeps both, or marks one `active=false`. **Ids are never rewritten**, so old sale lines keep pointing at their original id.
5. **CSV import (Chunk 5):**
   - matched **by id only**, through an authorized function;
   - re-importing the same file is idempotent;
   - rows **without an id** are shown in a preview as "new product?", with a duplicate warning if name+size+note matches an existing item, and are **skipped by default**;
   - CSV never sets stock, costs, units or thresholds;
   - export always includes ids.
6. **Deletes** become soft (`active=false`). A product with stock or sales history can't be hard-deleted.
7. **Historical sales:**
   - existing cloud `sales` rows are marked `kind='legacy'` (an additive column with a default; no data rewritten);
   - unsynced local sales on each device are uploaded once through `import_legacy_sales` (insert-only, `on conflict (id) do nothing`, never overwrites);
   - local copies are **not deleted** by the app;
   - legacy lines keep their `itemId` links and are never stock-affecting.
8. **Migrations (Chunk 6):**
   - reviewed SQL files in the repo;
   - **additive only** (new tables and columns with defaults, no drops or renames);
   - applied to the separate Supabase **test** project first (**approved D9**), then to production after a verified backup;
   - rollback means dropping only the newly added objects, since existing data isn't touched.
9. **Corrupted local data:** after go-live, local storage is only a cache. A corrupt cache is ignored and refetched. Legacy local sales that can't be parsed are reported and left untouched (as Chunk 2 does now).

---

## 15. Owner decisions (APPROVED 2026-10-27)

| # | Approved decision | Effect on the design |
|---|---|---|
| D1 | Owner and staff roles. **Owner:** view purchase costs and profit, adjust stock, manage staff. **Staff:** sell, receive stock, process returns. Sensitive costs and admin actions restricted. | §4 items 2 and 5, §12 permissions. Enforced on the server (functions and RLS), not only in the UI. |
| D2 | **No sales of uncounted products** once inventory is live. Unknown stock is never treated as unlimited or as zero. | §8.1 step 6 rejects `not_tracked`. There is no transition mode. Go-live counts every sellable product (§13.2). |
| D3 | Returns of pre-inventory sales are handled **manually**, without inventing historical deductions. | §11. An owner `adjust` is made only if the item goes back on the shelf. |
| D4 | Opening stock can be recorded **without a cost**. Missing costs are flagged, and affected items are excluded from reliable profit until corrected. | §5.2 `avg_cost` is nullable; §7 adds unknown-cost rules and `set_item_cost`; §9 step 3. |
| D5 | The public price list stays, but **never** exposes stock, costs or profit. | §4 item 3: a restricted anon view of name, brand, category, size, note and price. |
| D6 | **No offline confirmation.** Paper slips during an outage, then **explicit reconciliation**: no blind replay as current-time sales, no stock bypass. | §13.1: the "Enter paper sale" form, with `kind='paper'`, `occurred_at` and `paper_ref`, still validated against stock. |
| D7 | Cash refunds only (first release). | §11. |
| D8 | No software-enforced return deadline. Audit records are kept and the owner manages the policy. | §11. |
| D9 | A **separate Supabase test project** before any production database or security change. No production credentials in the browser beyond the existing public URL/anon key, and no committed secrets. | §4 item 9. Chunk 4 can't start until the test project exists (see `PROJECT_PROGRESS.md`). |
| D10 | **Audit the selling unit of every product.** Assume nothing, and flag ambiguous products before go-live. | §6, Appendix A (seed baseline: all 88 flagged). The audit is repeated on the real catalog in Chunk 5. |

Facts still to confirm (not decisions; these block Chunk 4):
- Is a Supabase **test** project available, and how can the agent run SQL against it? (None was found on this machine on 2026-10-27.)
- Is production Supabase configured on Vercel today, and what does it hold?
- Does each of the three devices show "Online · all synced", or does it hold unsynced sales?

---

## 16. Superseded: v1 proposal (for history)

v1 (first draft of Chunk 3):
- a device-local append-only ledger, with sale deductions derived from `stockV`-marked lines;
- offline sales allowed;
- negative stock allowed;
- one device assumed.

It was dropped because the confirmed requirements (R5 shared stock, R11 blocking, R9 costs, R13 returns) need an **authoritative server balance and transactional checks**, which an offline device-local design can't provide. Ideas carried forward:
- immutable movement records;
- client-generated idempotency ids;
- the *Not tracked* state;
- legacy sales never deducting;
- backups before the first write;
- never matching products by name.

---

## 17. Chunk 3 acceptance criteria (this revision)

| Criterion | Where |
|---|---|
| Owner requirements separated from recommendations and decisions (D1–D10 now approved) | §1, labels throughout, §15 |
| Architecture that fits the existing Next.js, Vercel and Supabase setup, with no new server | §3 |
| Atomic, idempotent, oversell-proof shared-stock sale | §8, §13.1 |
| Security as a mandatory prerequisite, moved earlier in the roadmap | §4, `PROJECT_IMPLEMENTATION.md` §C |
| Minimal data model, with balance-vs-ledger authority explained | §5 |
| Per-product unit conversions with no invented sizes, and a minimum release | §6 |
| Opening stock, costing (WAC), receiving, returns, thresholds, reports | §7, §9–§12 |
| Stable ids, CSV safety, legacy sales preserved, backups and migrations | §14 |
| Offline limits and retry behavior | §13 |
| Only documentation changed | `PROJECT_PROGRESS.md` verification |

---

## Appendix A: D10 selling-unit audit (seed baseline, read-only)

**Source:** the 88 products generated by `lib/seedData.js` (`buildSeedItems()`), analyzed on a scratchpad copy on 2026-10-27.

**Result: none of the 88 prices states whether it's per piece, pack or carton, so every product needs owner verification before go-live.** The "why" column only helps the owner prioritize; it is **not** an inferred unit.

- **Diapers** (59): prices run from Rs. 30 to 96, which could be per piece or per small pack. Several notes say "Large Pack", which may describe the grade rather than the selling unit.
- **6 products state pack contents in the name** ("(2 pc)", "(300/500/600 sheet)"). Confirm the price applies to that pack.
- **12 prices are themselves flagged "verify"** (a range was written on the paper sheet).
- **The live device catalogs may contain edits, additions or deletions** compared with this seed list. The Chunk 5 consolidation report repeats this audit on the real catalog, and the owner signs off per product there.

For each product the owner records:
- the **base unit**;
- the **unit the current price refers to**;
- any **verified larger units** (pack or carton with its base quantity);
- **verified (yes/no)**.

| Seed id | Name | Size | Category | Note | Price (Rs.) | Why owner verification is needed |
|---|---|---|---|---|---|---|
| seed-1 | Care Baby | NB | Diapers | Large Pack / Best | 84 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-2 | Care Baby | S | Diapers | Large Pack / Best | 70 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-3 | Care Baby | M | Diapers | Large Pack / Best | 56 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-4 | Care Baby | L | Diapers | Large Pack / Best | 50 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-5 | Care Baby | XL | Diapers | Large Pack / Best | 44 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-6 | Care Baby | XXL | Diapers | Large Pack / Best | 38 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-7 | Care Baby | XXXL | Diapers | Large Pack / Best | 35 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-8 | Molfix | NB | Diapers | Best | 84 | diaper: piece vs pack not stated |
| seed-9 | Molfix | S | Diapers | Best | 64 | diaper: piece vs pack not stated |
| seed-10 | Molfix | M | Diapers | Best | 56 | diaper: piece vs pack not stated |
| seed-11 | Molfix | L | Diapers | Best | 50 | diaper: piece vs pack not stated |
| seed-12 | Molfix | XL | Diapers | Best | 44 | diaper: piece vs pack not stated |
| seed-13 | Molfix | XXL | Diapers | Best | 38 | diaper: piece vs pack not stated |
| seed-14 | Care Baby | S | Diapers | Large Pack / Standard | 96 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-15 | Care Baby | M | Diapers | Large Pack / Standard | 88 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-16 | Care Baby | L | Diapers | Large Pack / Standard | 80 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-17 | Care Baby | XL | Diapers | Large Pack / Standard | 72 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-18 | Care Baby | XXL | Diapers | Large Pack / Standard | 60 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-19 | Langot | S | Diapers | Good | 92 | diaper: piece vs pack not stated |
| seed-20 | Langot | M | Diapers | Good | 84 | diaper: piece vs pack not stated |
| seed-21 | Langot | L | Diapers | Good | 70 | diaper: piece vs pack not stated |
| seed-22 | Langot | XXL | Diapers | Good | 70 | diaper: piece vs pack not stated |
| seed-23 | Guddu | S | Diapers | Good | 48 | diaper: piece vs pack not stated |
| seed-24 | Guddu | M | Diapers | Good | 44 | diaper: piece vs pack not stated |
| seed-25 | Guddu | L | Diapers | Good | 40 | diaper: piece vs pack not stated |
| seed-26 | Guddu | XL | Diapers | Good | 36 | diaper: piece vs pack not stated |
| seed-27 | Rompers | S | Diapers | Good | 48 | diaper: piece vs pack not stated |
| seed-28 | Rompers | M | Diapers | Good | 44 | diaper: piece vs pack not stated |
| seed-29 | Rompers | L | Diapers | Good | 40 | diaper: piece vs pack not stated |
| seed-30 | Rompers | XL | Diapers | Good | 36 | diaper: piece vs pack not stated |
| seed-31 | Rocket | S | Diapers | Good | 46 | diaper: piece vs pack not stated |
| seed-32 | Rocket | M | Diapers | Good | 88 | diaper: piece vs pack not stated |
| seed-33 | Rocket | L | Diapers | Good | 80 | diaper: piece vs pack not stated |
| seed-34 | Rocket | XL | Diapers | Good | 72 | diaper: piece vs pack not stated |
| seed-35 | Rocket | XXL | Diapers | Good | 52 | diaper: piece vs pack not stated |
| seed-36 | Tifel | S | Diapers | Good | 48 | diaper: piece vs pack not stated |
| seed-37 | Tifel | M | Diapers | Good | 44 | diaper: piece vs pack not stated |
| seed-38 | Tifel | L | Diapers | Good | 40 | diaper: piece vs pack not stated |
| seed-39 | Tifel | XL | Diapers | Good | 36 | diaper: piece vs pack not stated |
| seed-40 | Tifel | XXL | Diapers | Good | 30 | diaper: piece vs pack not stated |
| seed-41 | Nana | NB | Diapers | Medium | 50 | diaper: piece vs pack not stated |
| seed-42 | Nana | S | Diapers | Medium | 44 | diaper: piece vs pack not stated |
| seed-43 | Nana | M | Diapers | Medium | 44 | diaper: piece vs pack not stated |
| seed-44 | Nana | L | Diapers | Medium | 40 | diaper: piece vs pack not stated |
| seed-45 | Nana | XL | Diapers | Medium | 36 | diaper: piece vs pack not stated |
| seed-46 | Nana | XXL | Diapers | Medium | 30 | diaper: piece vs pack not stated |
| seed-47 | Nana | XL | Diapers | Large Pack / Medium | 72 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-48 | Nana | XXL | Diapers | Large Pack / Medium | 60 | diaper: piece vs pack not stated; note says 'Large Pack' |
| seed-49 | Good Care | M | Diapers | Medium | 84 | diaper: piece vs pack not stated |
| seed-50 | Good Care | L | Diapers | Medium | 72 | diaper: piece vs pack not stated |
| seed-51 | Good Care | XL | Diapers | Medium | 60 | diaper: piece vs pack not stated |
| seed-52 | Good Care | XXL | Diapers | Medium | 56 | diaper: piece vs pack not stated |
| seed-53 | Bona Papa | S | Diapers | Medium | 46 | diaper: piece vs pack not stated |
| seed-54 | Bona Papa | M | Diapers | Medium | 88 | diaper: piece vs pack not stated |
| seed-55 | Bona Papa | L | Diapers | Medium | 80 | diaper: piece vs pack not stated |
| seed-56 | Bona Papa | XL | Diapers | Medium | 72 | diaper: piece vs pack not stated |
| seed-57 | Dry Pex | XXXL | Diapers | Medium | 40 | diaper: piece vs pack not stated |
| seed-58 | Adult Pamper - Rahat | — | Diapers | Adult | 90 | adult diaper: piece vs pack not stated |
| seed-59 | Adult Pamper - SmartCare | — | Diapers | Adult | 95 | adult diaper: piece vs pack not stated |
| seed-60 | Pond Face Wash | — | Skincare | — | 550 | unit not stated |
| seed-61 | Blenca | — | Skincare | — | 550 | unit not stated |
| seed-62 | Johnson Soap | — | Skincare | — | 250 | unit not stated |
| seed-63 | Baby Fruit Feeding | — | Feeding | — | 250 | unit not stated |
| seed-64 | Vaseline Song | — | Skincare | — | 300 | unit not stated |
| seed-65 | Hair Shay - Small | — | Skincare | — | 350 | size variant in name; unit not stated |
| seed-66 | Hair Shay - Big | — | Skincare | — | 450 | size variant in name; unit not stated |
| seed-67 | Camera Pad | — | Pads | range seen 120-150, verify | 150 | price itself flagged for verification (range on paper sheet) |
| seed-68 | Cleopatra Pad | — | Pads | range seen 180-200, verify | 190 | price itself flagged for verification (range on paper sheet) |
| seed-69 | Molped | — | Pads | — | 350 | unit not stated |
| seed-70 | Sensitive - Small | — | Pads | — | 100 | size variant in name; unit not stated |
| seed-71 | Sensitive - Big | — | Pads | — | 120 | size variant in name; unit not stated |
| seed-72 | Soft Creme | — | Skincare | range seen 140-150, verify | 145 | price itself flagged for verification (range on paper sheet) |
| seed-73 | Johnsons / Dettol | — | Skincare | — | 250 | unit not stated |
| seed-74 | China Tissue KIZS (600 sheet) | — | Tissue | — | 450 | name states pack contents; confirm price is per that pack |
| seed-75 | Nipple - Small (2 pc) | — | Feeding | — | 100 | name states pack contents; confirm price is per that pack; size variant in name; unit not stated |
| seed-76 | Nipple - Large (2 pc) | — | Feeding | — | 150 | name states pack contents; confirm price is per that pack; size variant in name; unit not stated |
| seed-77 | Nipple Double Lock - Large (2 pc) | — | Feeding | range seen 180-200, verify | 190 | name states pack contents; confirm price is per that pack; size variant in name; unit not stated; price itself flagged for verification (range on paper sheet) |
| seed-78 | Limex Sheet | — | Tissue | — | 100 | roll/tissue: single vs multipack not stated |
| seed-79 | Rocket Tissue | — | Tissue | range seen 40-50, verify | 45 | roll/tissue: single vs multipack not stated; price itself flagged for verification (range on paper sheet) |
| seed-80 | Rahat Tissue (300 sheet) | — | Tissue | range seen 160-170, verify | 165 | name states pack contents; confirm price is per that pack; price itself flagged for verification (range on paper sheet) |
| seed-81 | Nallya Tissue (500 sheet) | — | Tissue | range seen 440-450, verify | 445 | name states pack contents; confirm price is per that pack; price itself flagged for verification (range on paper sheet) |
| seed-82 | Kitchen Roll | — | Tissue | range seen 230-250, verify | 240 | roll/tissue: single vs multipack not stated; price itself flagged for verification (range on paper sheet) |
| seed-83 | Tissue Roll (Wales Silk) | — | Tissue | range seen 70-80, verify | 75 | roll/tissue: single vs multipack not stated; price itself flagged for verification (range on paper sheet) |
| seed-84 | Roll (Montob) | — | Tissue | range seen 140-150, verify | 145 | roll/tissue: single vs multipack not stated; price itself flagged for verification (range on paper sheet) |
| seed-85 | Rahat | — | Tissue | range seen 55-60, verify | 57 | price itself flagged for verification (range on paper sheet) |
| seed-86 | Rider | — | Misc | range seen 50-70, verify | 60 | price itself flagged for verification (range on paper sheet) |
| seed-87 | Touch-Sathi / Tosh | — | Misc | — | 150 | unit not stated |
| seed-88 | Treat Hygiene | — | Misc | — | 70 | unit not stated |
