> **Implementation update, 2026-10-27:** README.md describes current behavior. Older chunk narratives below are historical snapshots. Safe local foundations are implemented; server security and live cloud/inventory remain blocked. No SQL was executed.

# Crystal Shop POS — Project Implementation Checklist

This is the master checklist for the phased development of Crystal Shop POS.
Progress, handover notes and test logs are kept in [`PROJECT_PROGRESS.md`](PROJECT_PROGRESS.md).
The original v1 design write-up is kept in [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md).

> Audit baseline: commit `199ae1f` ("Initial commit: Shop POS project"), branch `main`, audited 2026-10-27.
> Updated after Chunk 2 (Sales History) on 2026-10-27. Changed rows are marked *(Chunk 2)*.
> Updated on 2026-10-27 with the **approved owner decisions D1–D10** and the **Chunk 4 blocked status** (no test environment).
> Updated after Chunk 3 (inventory design, a **proposal only**) on 2026-10-27, and again for **revision 2** (server-authoritative design for 3 devices): roadmap §C rewritten and renumbered (security now Chunk 4), §D rewritten, §F and §E replaced.
> All statuses below come from reading the source code. Only the checks listed in
> `PROJECT_PROGRESS.md` → *Testing and verification* were actually executed. The app itself
> was **not** run, built, or connected to Supabase.

---

## A. Project overview

**Purpose.** This is an installable, offline-first PWA for a single retail shop. It has three parts:
- a public price-lookup page,
- a staff-only page for managing the price catalog,
- a staff-only Point of Sale (POS) screen. The POS builds a cart, totals it, and computes change from the cash received.

**Framework and dependencies** (`package.json`):
- `next` 14.2.35 (Pages Router), `react` / `react-dom` 18.3.1, `@supabase/supabase-js` ^2.45.0.
- No other runtime or dev dependencies. There is no test framework, linter, TypeScript, or CSS framework.
- **No lockfile** (`package-lock.json`) is committed. `node_modules/` is not present.
- Scripts: `dev`, `build`, `start`, `hash-password` (`scripts/hash-password.js`).

**Architecture.**
- Everything runs client-side. There are no API routes, no `getServerSideProps`, and no server code.
- Pages: `pages/index.js` (search, public), `pages/login.js`, `pages/pos.js` (protected), `pages/manage.js` (protected), `pages/_app.js`, `pages/_document.js`.
- Shared UI: `components/Nav.js` (header, links, sync status bar) and `components/RequireAuth.js` (client-side guard).
- Data layer: `lib/store.js` reads and writes `localStorage` synchronously. `lib/seedData.js` holds the first-run catalog.
- Cloud (optional): `lib/supabase.js` wraps the client and does push/pull. `lib/sync.js` runs the background auto-sync.
- Auth: `lib/auth.js` compares a SHA-256 hash in the browser and stores the session in `localStorage`.
- PWA: `public/manifest.json`, `public/sw.js` (stale-while-revalidate). The service worker is registered in `_app.js`.
- Styling: one plain CSS file, `styles/globals.css`.

**Where data is stored.**

| Data | Primary store (source of truth) | Cloud mirror (only if Supabase env vars are set) |
|---|---|---|
| Catalog items | `localStorage["crystal_items"]` (JSON array) | `items` table. Upserted by Sync ↑ and by every auto-sync. Replaced locally by Sync ↓. |
| Sales | `localStorage["crystal_sales"]` (JSON array, newest first) | `sales` table. Unsynced sales are upserted by auto-sync. |
| Staff session | `localStorage["crystal_session"]` (`{user, expiresAt}`) | — |

Item shape: `{ id, name, brand, category, size, price, note, updatedAt }`.
Sale shape: `{ id: "sale-<ms>-<rand>", dateISO, synced, lines: [{ itemId, name, size, qty, unitPrice, lineTotal }], total, amountReceived, change }`.

---

## B. Current feature audit

| Feature | Status | Evidence / files | Missing work or limitations |
|---|---|---|---|
| 1. Product search & public price lookup | COMPLETE | `pages/index.js`, `searchItems()` in `lib/store.js` | Searches name, brand, category, size and note (substring, case-insensitive). Results are grouped by category and need no login. There is no item detail view, although the plan mentions "tap an item for details". |
| 2a. Product create / edit | COMPLETE | `pages/manage.js` `handleSave`/`handleEdit`, `upsertItem()` | Name and price are required. Price input has `step="1"`, so the form blocks decimal prices (CSV import allows them). Nothing prevents duplicate name+size entries. |
| 2b. Product delete | COMPLETE | `handleDelete` → `deleteItem()` | Asks for `confirm()` and deletes from local storage only. **Deletion never reaches Supabase**, so a later Sync ↓ brings deleted items back. |
| 3. Product fields & seed data | COMPLETE | `lib/seedData.js` (88 items in 6 categories: Diapers, Skincare, Feeding, Pads, Tissue, Misc) | Seeded only when `crystal_items` is missing. 71 of the 88 seed items have notes, some flagging ambiguous prices from the paper sheets. **No stock/quantity, cost, SKU or barcode fields.** |
| 4a. CSV export | COMPLETE | `itemsToCSV()`, `handleExportCSV` | Fixed header order `id,name,brand,category,size,price,note,updatedAt`. Values are quoted for `"`, `,` and `\n`. |
| 4b. CSV import | BROKEN (edge cases) | `csvToItems()`, `parseCSVLine()`, `handleImportFile` | Merges by `id`. **Defect (tested):** the file is split on newlines *before* quote parsing, so a quoted field containing a newline (which export produces) splits into two corrupt rows. Header names are not trimmed (` name ` → name lost, tested). Prices that aren't numbers silently become 0, and rows without a name are accepted. There is no preview or validation report. |
| 5a. POS cart & quantity controls | COMPLETE | `pages/pos.js` `addToCart`, `changeQty`, `removeLine` | Search shows the top 8 matches. Tapping a match adds 1 (or increments an existing line). The − button stops at 1, and ✕ removes the line. Quantity can't be typed directly. |
| 5b. Totals, received cash & change | PARTIAL | `pages/pos.js` lines 50–55, 145–167 | Total, received amount and change are computed, with a "short" warning. **Defect:** "Complete Sale" is enabled even when the cash received is blank or too little. The sale is saved with `amountReceived: 0` / a negative `change`, and the receipt shows a negative "Change Given". There is no discount, tax or payment-method support. |
| 6a. Sale creation | PARTIAL | `addSale()` in `lib/store.js` | Saves an `id`, an ISO `dateISO`, `synced:false`, and line snapshots of name, size and unitPrice. **Defect (tested):** if the `localStorage` write fails (for example, quota exceeded), `addSale` still returns the record. The POS then says "Sale recorded — saved on this device" although nothing was saved. |
| 6b. Receipt display | PARTIAL | `pages/pos.js` "Last Receipt" block; `pages/sales.js` *(Chunk 2)* | The POS still shows only the last sale, in React state, without date or id. *(Chunk 2)* Any past receipt can now be reopened on `/sales`, with date/time, sale id, lines, total, received and change. Nothing can be printed or shared. |
| 7. Historical sales retrieval | COMPLETE: build passes, 83/83 browser checks pass, including corrupted-data regressions *(Chunk 2)* | `pages/sales.js`, `lib/salesHistory.js`, `getSales()` | Protected `/sales` page with these filters: All / Today / Yesterday / a picked date / a date range (inclusive, either end optional), all in local time. Summary of revenue, transactions, units, average, cash received and change returned, from the stored values. Newest-first list with expandable receipts. Malformed records are shown with warnings. Read-only: the page never writes to storage. Not done: pagination, CSV export of sales, and sales from other devices (sales are per-device). |
| 8. Local storage persistence & error handling | PARTIAL | `read()`/`write()` in `lib/store.js`; `getSalesReadError()` *(Chunk 2)* | Errors are caught and only `console.error`'d, so the UI is never told. **Defects (tested):** (1) write failures are silent (see 6a); (2) if `crystal_sales` JSON is corrupt, `getSales()` returns `[]`, and the next sale overwrites the corrupt-but-maybe-recoverable data. If `crystal_items` is corrupt, the catalog is silently reseeded. No schema version or backup/export of sales exists. *(Chunk 2)* The new read-only `getSalesReadError()` lets `/sales` show an error instead of an empty list (browser-verified). It doesn't fix (1) or (2). **Crash defects 8 and 10: FIXED in Chunk 2** (user-approved null-safety in `lib/sync.js` and `markSalesSynced()`). A non-array `crystal_sales`, or `null` entries inside it, no longer crash Nav, `/pos`, `/manage`, `/` or `/sales`. Corrupted data is never overwritten, and corrupted entries are preserved. **Still open:** with a non-array collection, `addSale()` throws, so the POS can't save a sale and shows no message (legacy local path; retired for new sales in Chunk 9, remainder Chunk 12). |
| 9. Supabase sync & retry | UNVERIFIED (code present) | `lib/sync.js`, `lib/supabase.js`, `Nav.js` sync bar | Sync runs on app load, on the `online` event, when the tab becomes visible, every 5 minutes, and after each sale. Only unsynced sales are pushed, and only pushed IDs are marked synced. There is an in-memory re-entrancy guard. **Limitations:** the whole catalog is upserted on every sync, and the result is ignored, so item push errors are silent. Last write wins, so a device with a stale catalog overwrites newer cloud prices. Deletes never propagate. Sync ↓ replaces the local catalog wholesale. Sales are never pulled down, so each device only sees its own sales. No real Supabase project was available to test. |
| 10. Offline support & service worker | UNVERIFIED | `public/sw.js`, `pages/_app.js`, `public/manifest.json` | The app shell is precached (`/`, `/login`, `/pos`, `/manage`, icons). Same-origin GETs are served stale-while-revalidate. **Limitations:** `/_next/static` chunks are only cached once fetched while the service worker is in control, so the first visit may not be fully offline-ready. `addAll` failures are swallowed. `CACHE_NAME` is fixed at `v1`, so updates appear one load late. The service worker is also registered in `next dev`. Requests that aren't cached fail offline with no fallback page. |
| 11a. Login & session | PARTIAL (insecure by design) | `lib/auth.js`, `pages/login.js` | Compares SHA-256 in the browser against `NEXT_PUBLIC_ADMIN_PASS_HASH`, which is inlined into the public JS bundle. If the env vars are missing, it falls back to the hardcoded default credentials in `lib/auth.js`. The session is an **unsigned** `{user, expiresAt}` JSON in localStorage valid for 12 h, so it can be forged from devtools. (Correction to `IMPLEMENTATION_PLAN.md` §4, which says "signed session token".) Login always redirects to `/pos`, with no return-to. There is no rate limiting. |
| 11b. Route protection | PARTIAL | `components/RequireAuth.js` used by `pos.js`, `manage.js` | The guard is client-side only. HTML and JS for the protected pages are publicly served (and precached by the SW). It protects the UI, not the data. |
| 12a. Navigation | PARTIAL | `components/Nav.js` | Links to Search, POS, Sales *(Chunk 2, logged-in only)* and Manage, plus Logout. Below 480 px the header now wraps instead of overflowing. **Defect (browser-confirmed in the Chunk 2 verification):** `loggedIn` is computed during render from `window`, so on `/` a logged-in user triggers React hydration errors #418/#423/#425. The page recovers by client-rendering. A 360 px layout has no overflow on `/`, `/pos`, `/manage` or `/sales`. |
| 12b. Responsive styling | PARTIAL / UNVERIFIED | `styles/globals.css`, `pages/_document.js` | Mobile-first single column (max 720 px). There are no media queries. `.form-grid` always has 2 columns, and the header has a title plus 4 nav items in one flex row, which may crowd small phones (not checked visually). The viewport sets `maximum-scale=1`, which blocks pinch-zoom (an accessibility issue). |
| 13a. DB schema & constraints | PARTIAL | `supabase_schema.sql` | Two tables, `items` and `sales`, with text PKs. `sales.lines` is jsonb. There are no CHECK constraints (price/total ≥ 0), no indexes on `date_iso`, no stock/inventory tables, and no migrations folder. |
| 13b. DB access policies | BROKEN (security) | `supabase_schema.sql` lines 27–34 | RLS is enabled, but `for all using (true) with check (true)` applies to **every role including `anon`**. The anon key is shipped in the public bundle, so anyone can read, modify or delete all items and sales. This must be fixed before production use and before any inventory data (**Chunk 4**, the security prerequisite). |
| 14a. Build scripts & dependencies | PARTIAL *(updated in Chunk 2 verification)* | `package.json`, `next.config.js`, `package-lock.json` (new, uncommitted) | `npm install` created the first lockfile (v3; supabase-js resolved to 2.118.0). `npm run build` **passes** (7 static pages). There is no test or lint script, no ESLint config, and no CI. `npm audit` not run. |
| 14b. Deployment setup | PARTIAL (docs only) | `README.md`, `.env.example` | Vercel instructions and env var names are documented. There is no `vercel.json` and no CI. Whether a live deployment exists is unknown. |
| — Inventory / stock tracking | MISSING *(design proposed in Chunk 3, revision 2)* | `INVENTORY_DESIGN.md` (proposal only) | Confirmed absent. Items have no quantity field, and sales don't change stock. This matches `IMPLEMENTATION_PLAN.md` §10. Nothing is implemented. See §F below for the proposed architecture. |
| — Stock receiving / purchases | MISSING | — | No code. |
| — Low/out-of-stock indicators | MISSING | — | No code. |
| — Reports (sales/inventory) | MISSING | — | No code. |
| — Returns / refunds | MISSING | — | No code. Designed in `INVENTORY_DESIGN.md` §11 (Chunk 10). |
| — Purchase costs / unit conversions | MISSING | — | No code. Items have only a selling `price`. Designed in `INVENTORY_DESIGN.md` §6–§7 (Chunks 6–8). |
| — Multi-user roles | MISSING | — | Single shared login only. Three Supabase Auth accounts with owner/staff roles designed for Chunk 4. |

---

## C. Planned implementation roadmap

> **Revised in Chunk 3, revision 2 (2026-10-27).** The confirmed owner requirements (three devices with shared stock, blocked sales, costs, returns) make Supabase the authoritative store. **Security and shared-catalog work therefore moves ahead of all inventory work**, and the old chunks 4–11 were renumbered.
> **Old → new numbering:**
> - security 9 → **4**;
> - catalog, sync and CSV parts of 10 → **5**;
> - deduction 6 → **9**;
> - thresholds 7 → **7**;
> - reports 8 → **11**;
> - final 11 → **12**.
>
> Chunk references in §B and in `PROJECT_PROGRESS.md` follow the **new** numbering. Details: [`INVENTORY_DESIGN.md`](INVENTORY_DESIGN.md) §4, §13.

Status legend: ☐ not started · ◐ in progress · ☑ complete.

| # | Chunk | Status | Scope (in) | Explicitly out of scope |
|---|---|---|---|---|
| 1 | Audit & documentation | ☑ | Inspect code; create `PROJECT_IMPLEMENTATION.md` and `PROJECT_PROGRESS.md`; add a status note to `IMPLEMENTATION_PLAN.md`. | Any application code, schema or auth change. |
| 2 | Sales History page | ☑ complete (2026-10-27). Build passes; 83/83 browser, 37/37 logic and 30/30 sync regression checks pass (see `PROJECT_PROGRESS.md`). | Protected `/sales` page over the existing `crystal_sales` records, with filters, summary and expandable receipts. Null-safety for corrupted sales data. | Changing the sale format, inventory, auth. |
| 3 | Inventory design (revision 2) | ☑ design delivered 2026-10-27; **approved by the owner, D1–D10 recorded (2026-10-27)** | Server-authoritative design: architecture, data model, units, WAC costing, atomic sale/return/receive functions, opening count, identity/CSV/legacy data, offline rules and a go-live order. See `INVENTORY_DESIGN.md`. Documentation only. | Any code, schema, RLS, function or data change. |
| 4 | **Security foundation (prerequisite)** | ◐ **Preparation only** (2026-10-27). The test project exists (Auth health HTTP 200; URL confirmed by the owner). **SQL prepared, not executed or syntax-checked** (`supabase/chunk-4/`: baseline capture, Phase A additive, Phase B lockdown, both rollbacks, staff bootstrap template, rollback-only SQL checks A-01…A-16 / B-01…B-35; revision 2 after an independent static audit added a baseline capture for exact rollback, compatibility aborts, a concurrency-safe last-owner guard and stricter Phase B preconditions). App plan in `CHUNK_4_SECURITY_PLAN.md`. **Awaiting owner review.** No app code changed. | *(Revised 2026-10-27: two-phase lockdown, A additive then B lockdown after the device preconditions; **sync containment S1–S10 pulled in from Chunk 5**, because public visitors can currently overwrite cloud prices.)* Confirm the production Supabase state first (configured? data? backup). Supabase Auth for 3 accounts with public sign-up disabled; a `staff` table with roles (D1); replace `lib/auth.js` (remove the public hash and default credentials); drop the `Allow all` policies; no anon access except an optional public price view (D5); revoke direct writes; route guard on the real session; check that no service-role key is in the bundle; automated access tests. | Inventory tables, the stock UI. |
| 5 | **Shared catalog & stable ids** | ☐ | Freeze seed ids as explicit literals (same values); make the catalog server-authoritative (devices read from Supabase, with local copy as cache only); *(auto-push removal and owner-only product upload moved to Chunk 4)*; per-item catalog changes replacing the owner's whole-catalog manual push; owner-only catalog edits; soft delete; an id-only CSV import with a preview, duplicate warnings and id-less rows skipped by default (fixes defect 4b); a per-device JSON backup download; a consolidation report across devices and cloud; a one-time, idempotent legacy-sales upload (`kind='legacy'`). | Stock, units, costs. |
| 6 | **Inventory database layer** | ☐ | Reviewed, additive SQL migrations for the `INVENTORY_DESIGN.md` §5 tables, plus functions `set_opening_stock`, `receive_stock`, `adjust_stock`, `set_item_unit`, `set_threshold`, `record_sale`, `record_return`, `get_sale_status`. Applied to a **staging** project first (D9). SQL tests for concurrency (two sessions), idempotent retries, insufficient stock, price change, over-return and permissions. A reconciliation query. Then production, after a verified backup. | UI (except a minimal test page if needed). |
| 7 | Units, opening stock & thresholds UI | ☐ | The `/stock` page: list, status (Not counted / Out / Low / OK), owner unit setup with verification, per-product *Set opening stock* with confirmation, per-product low thresholds. Exercised on staging; the production opening count only happens in the go-live session. | Receiving, POS changes. |
| 8 | Receiving, costs & adjustments UI | ☐ | Receive delivery (multiple products, units, cost per unit, WAC preview), owner adjustments with reasons, receipt history. | Supplier management. |
| 9 | POS server sales with stock deduction | ☐ | The POS calls `record_sale`: live availability; blocking on insufficient stock; idempotent `sale_id`; timeout and crash recovery (`get_sale_status`); offline disables Complete Sale; cash validation (defect 4); the price-changed flow; Sales History reads server sales (v2 + legacy); the local `addSale` path retired for new sales; `/stock` added to the SW shell. | Returns UI, reports. |
| 10 | Returns & refunds | ☐ | **Return items** on v2 sales: restock/damaged quantities, refund amount, over-return protection through `record_return`, receipt of the return. | Exchanges, store credit, legacy-sale returns (D3). |
| 11 | Reports | ☐ | Current stock (value at average cost for the owner), low/Not-counted lists, receipts and costs, sales/returns/net, estimated gross profit from stored line costs, the reconciliation check, CSV export. | Accounting integration. |
| 12 | Final integration & go-live | ☐ | Full regression (build, browser suite, SQL tests); deployment docs and the go-live runbook (`INVENTORY_DESIGN.md` §13.2) executed with the owner; the remaining defects (hydration 12a, SW fallback, remaining local-storage defects 6a/8 for legacy data). | New features. |

**Gating rules:**
- **No real inventory data before Chunk 4 is verified on production.**
- The production opening count happens only in the go-live session, after Chunks 4–8 are on production. Chunks 9–11 are deployed during that session, right after the count (`INVENTORY_DESIGN.md` §13.2), so no sale can happen between counting and live deduction. Uncounted products are unsellable (D2).
- **No database or security change is applied to production before it has passed on the separate Supabase test project (D9).** Production RLS lockdown requires every device to be fully synced first, or an authenticated legacy-upload path (`INVENTORY_DESIGN.md` §4 item 10).
- Each chunk is a separate unit of work. Finish, verify and record one chunk in `PROJECT_PROGRESS.md` before starting the next.

---

## D. Risks and dependencies

**Security (must be fixed before real inventory data; Chunk 4):**
1. **Open Supabase policies.** The anon key plus the `using (true)` policies give anyone full read, write and delete on `items` and `sales`.
2. **Client-side auth.** The password hash is public in the bundle. Unsalted SHA-256 can be brute-forced offline. The session can be forged in devtools. Default credentials apply if the env vars are missing.
3. Protected pages are only hidden in the UI. Every `localStorage` value can be read and edited by whoever holds the device. After Chunk 9, local data is no longer authoritative for stock or new sales.

**Data integrity:**
4. Until Chunk 5, `localStorage` is each device's source of truth, and sales are per-device (never pulled). A lost or cleared phone loses its unsynced sales. *(Chunk 5: legacy upload and backups.)*
5. Write failures are silent, and a corrupt sales value can be overwritten (tested; audit rows 6a and 8). These affect the legacy local path until Chunk 9 retires it for new sales; the rest is in Chunk 12.
6. **⚠ Critical existing issue: whole-catalog auto-push.** `syncNow()` upserts each device's **entire** local catalog on load, on focus, when coming online, every 5 minutes and after every sale (last write wins). With three devices, stale prices on one device silently overwrite price edits from another, **today**, if production Supabase is configured.
   - *Interim advice:* edit prices on one device only, until Chunk 4 (RLS blocks anon writes) and Chunk 5 (the push is removed).
7. Sale lines store only `itemId` plus name/size/price snapshots, without the variant `note`. Names and name+size pairs aren't unique. *(Design: v2 sale lines are relational, with snapshots; no matching by name; reconciliation and soft delete.)*
8. **Seed ids are positional** (`seed-N` by array order). *(Chunk 5 freezes them as literals.)* CSV rows without ids create duplicates. *(Chunk 5 import rules.)*
9. Item fields beyond the 8 known ones are dropped by the current push/pull and by CSV. *(Design: inventory lives in separate server tables. The catalog code is replaced in Chunk 5.)*
10. Device clocks don't matter for v2 sales and movements, which use server `now()`. Legacy `dateISO` values keep their device time.

**Technical / process:**
11. There is no test suite or CI. Chunk 6 adds SQL tests; Chunks 7–12 extend the browser and Node suites (which today live in the session scratchpad, not in the repo). The lockfile exists, uncommitted.
12. New pages need adding to `APP_SHELL` with a bumped `CACHE_NAME`. Old cached bundles can run once after a deploy, so the server (RLS and functions) must reject anything old code might send.
13. Testing SQL functions safely needs a **separate Supabase test project** (approved D9; **not yet available**, blocking Chunk 4) and a way to run SQL tests (Supabase SQL editor, or the CLI with psql). Choosing that tooling is part of Chunk 6, and no dependency is added before then.
14. It is unknown whether a production deployment and Supabase data exist (checked first in Chunk 4).
15. **⚠ Lockdown sequencing hazard:** the current sync uploads sales with the anon key. Once production RLS blocks anon writes, devices with unsynced sales can no longer upload them, although the sales stay on the device. Every device must show "Online · all synced" before lockdown, or an authenticated, insert-only legacy upload must exist first. Nothing on any device may be deleted.
16. **Selling units are unverified for every product** (D10 audit, `INVENTORY_DESIGN.md` Appendix A: all 88 seed products flagged). Owner sign-off per product is a go-live prerequisite.
17. **⚠ Public visitors trigger sync (found in the Chunk 4 preflight):** `pages/_app.js` starts the auto-sync for every visitor. A first-time visitor's device seeds the 88 seed products and uploads them to `items`, which can reset cloud prices whenever production Supabase is configured. *(Fixed by Chunk 4 S1/S2, not yet implemented. Interim: don't use "Sync ↓" on any device.)*

**Prerequisites:**
- Node.js and `npm install` for builds;
- access to the Supabase dashboard (production, plus a staging project);
- Vercel project settings (env vars);
- the owner available for decisions D1–D10 and for the go-live session;
- real phones for testing.

---

## F. Inventory architecture (revision 2; owner decisions D1–D10 APPROVED 2026-10-27; not implemented)

The full proposal is in [`INVENTORY_DESIGN.md`](INVENTORY_DESIGN.md). It supersedes revision 1, which was device-local. Summary:
- **Architecture:**
  - Vercel keeps hosting the existing Next.js app;
  - **Supabase PostgreSQL is authoritative**, with no separate backend server;
  - **stock-changing operations are PostgreSQL functions** called with `supabase.rpc()` using the logged-in staff member's JWT. Each call is one transaction, authorized by `auth.uid()` against a `staff` table;
  - direct table writes are revoked;
  - no service-role key is used in v1.
- **Data model:**
  - `items` (existing, kept ids, adds base unit and `active`);
  - `item_units` (verified per-product conversions);
  - `stock_items` (**authoritative balance**; a row exists only for tracked products, so no row means *Not tracked*);
  - `stock_movements` (audit, written in the same transaction);
  - `stock_receipts`;
  - `sales` (existing, adds `kind`) with relational `sale_lines` (sale-time cost, return counters);
  - `returns` / `return_lines`;
  - `staff`.
- **Units:** integer base unit per product. Packs and cartons are explicit, owner-verified `base_qty` conversions, never invented. Minimum release: receive in packs/cartons, sell in the base unit.
- **Costing:** weighted average cost per base unit. The sale-time cost is stored on each sale line for profit.
- **Sale:** `record_sale` uses a client `sale_id` (idempotent, with a request hash), row locks in a fixed order, check and deduct in one transaction, and a `check (qty_on_hand >= 0)` backstop. Insufficient stock **blocks** with a clear error.
- **Returns:** linked to the sale line, with over-return blocked by locks and constraints. Restocked or damaged, refund capped. History is never rewritten.
- **Opening stock:** per product, confirmed, once only (primary key and unique opening movement), with a backup first, while the shop is closed, in the go-live session.
- **Offline:** stock-controlled sales need the server. There is no offline queueing of confirmed sales. Cached prices are labelled.
- **Approved decisions (2026-10-27), full text in `INVENTORY_DESIGN.md` §15:**
  - D1 owner/staff roles (costs, profit, adjustments and staff management owner-only);
  - D2 no sales of uncounted products;
  - D3 legacy returns handled manually;
  - D4 opening cost optional, with missing costs flagged and excluded from profit;
  - D5 public price list with no stock, cost or profit;
  - D6 no offline confirmation, with explicit paper-slip reconciliation;
  - D7 cash refunds;
  - D8 no software return deadline;
  - D9 a separate Supabase test project before any production change;
  - D10 a selling-unit audit with owner verification.

---

## E. Acceptance criteria (whole project)

The project is complete only when **all** of the following are true. As of 2026-10-27, criteria 1 and 2 are met. Chunk 4 is blocked on the test environment.

1. ☑ Staff can view, filter and expand historical sales on a protected page (Chunk 2, verified by build plus 83 browser checks).
2. ☑ The inventory design (revision 2) is approved by the owner, with decisions D1–D10 recorded (2026-10-27). Implementation hasn't started.
3. ☐ Only the three staff accounts can sign in. No default credentials or public hash remain. Anon can't read sales or costs and can't write anything. Stock and sales change only through authorized functions. No service-role key is in the client (Chunk 4).
4. ☐ One shared catalog with stable ids. Seed ids are frozen. Repeated CSV imports don't create duplicates. Legacy sales from all devices are uploaded without loss (Chunk 5).
5. ☐ The database functions pass tests for concurrency, idempotent retry, insufficient stock, over-return and permissions on staging, and are applied to production after a verified backup (Chunk 6).
6. ☐ Every product is either *Not counted* or has an opening balance set exactly once, with verified units and per-product thresholds (Chunk 7).
7. ☐ Receiving records quantity, unit, cost and user, and updates the average cost correctly (Chunk 8).
8. ☐ A sale either records and deducts atomically or fails with a clear message. Two devices can't oversell. Retries never double-deduct. Offline sales are never confirmed (Chunk 9).
9. ☐ Returns can't exceed what was sold, restock only usable units, and leave the original sale intact (Chunk 10).
10. ☐ Stock, low-stock, receiving, sales/returns and gross-profit reports are correct against the test data (Chunk 11).
11. ☐ The go-live runbook has been executed. The build, browser and SQL suites pass. Deployment docs are current (Chunk 12).
12. ☐ `PROJECT_PROGRESS.md` records every chunk as complete, with the tests that were actually run.
