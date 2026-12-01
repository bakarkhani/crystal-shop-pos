# Crystal Shop POS: current audit and completion handoff

## Phase 7B - demo expenses, cash register and reconciliation (2026-11-16)

Added `lib/cashRegister.js` with idempotent owner-demo expense records, default category snapshots, open/close register sessions, append-only cash movements, deposits, withdrawals, cash refunds/sales and expected-cash reconciliation. Cash expenses require an open session; external payment expenses do not affect physical cash. Closed sessions reject further ordinary movements and discrepancies require reasons.

Demo checkout/refund paths accept optional register sessions and record only retained cash (payable after change) or actual cash refunds. Added owner-only `/register` and `/expenses` pages and extended `/financials` with operating expenses and operating profit while keeping cash reporting separate from profit.

Verification: full suite **152/152 passed**; focused register/financial tests passed **21/21**; isolated production build **passed** (12 pages, 3 dynamic APIs; non-fatal webpack cache warning); `git diff --check` passed. No business expenses, register sessions, cloud writes, SQL, migrations or deployment occurred.

Limitations: register-linked checkout/refunds are optional in legacy tests and remain Demo Mode only; local actor authorization and localStorage concurrency are not production guarantees. Supplier settlement, accounting ledgers, tax, historical corrections, browser verification and live synchronization remain deferred. Production remains **NO-GO**.

## Phase 7A - demo purchase costs, COGS and valuation (2026-11-16)

Added `lib/costing.js` with separate product/variant/selling-unit cost pools and perpetual weighted-average costing. Known and unknown quantities are tracked independently; missing costs remain incomplete and never become zero. Costed demo receiving records supplier/invoice references, quantity and acquisition cost. Pack opening transfers total cost from sealed packs to loose pieces without creating revenue, COGS or value.

Demo checkout now consumes cost pools and stores historical line COGS snapshots, sale-level COGS completeness and gross profit. Demo resellable returns restore historical cost; non-resellable conditions do not restore sellable cost. Added owner-only `/financials` with demo valuation, missing-cost quantities, potential retail value and gross-sales/discount/refund/COGS/gross-profit summaries.

Verification: full suite **147/147 passed**; focused costing/financial/checkout tests passed; isolated production build **passed** (10 pages including `/financials`, 3 dynamic APIs; non-fatal webpack cache warning); `git diff --check` passed. No business costs, inventory, cloud writes, SQL, migrations or deployments were used.

Costing remains demo-only and local. Actor/owner authorization is not production-enforced, localStorage is not cross-tab transactional, historical cost corrections and full dated profitability reports remain deferred, and production remains **NO-GO**.

## Phase 6B - demo sales history, receipts and returns (2026-11-16)

Added `lib/returns.js` and extended the versioned demo document with a separate `returns` collection. Demo returns preserve the original sale, calculate refunds from historical effective line totals, enforce remaining returnable quantities and mandatory reasons, classify returned conditions, restore only explicitly resellable stock, and create linked return movements. Repeated return operation IDs are idempotent; conflicting requests and failed persistence are rejected.

Sales History now supports receipt/product search, return-status filtering, refund/net display, transaction status, returnable quantities, demo line returns and receipt reprinting. Added `lib/receipt.js` for printable receipt HTML/text with demo labeling and no costs/minimums/profit. No shop contact details were invented.

Verification: full suite **141/141 passed**; return-focused tests **4/4 passed**; isolated production build **passed** (9 pages, 3 dynamic APIs; non-fatal webpack cache warning); `git diff --check` passed. Browser and physical-printer verification remain unavailable. Returns/refunds are demo-only; business-mode mutation, cloud writes and replay remain disabled.

Remaining limitations: owner approval and actor identity are synthetic in Demo Mode; localStorage is not cross-tab transactional; opened/damaged returns remain non-sellable; exchanges, accounting, COGS/profit and trusted database return transactions remain deferred. Production remains **NO-GO**.

## Phase 6A - integrated demo checkout and inventory deductions (2026-11-16)

Added `lib/checkoutTransaction.js` and integrated the POS with the existing pricing engine for isolated Demo Mode transactions. Demo checkout supports pack, loose-piece and individual-unit lines, mixed carts, negotiated prices, fixed/percentage bill discounts, deterministic totals, full-payment enforcement, linked sale/movement snapshots and operation-id replay protection. It rejects inactive/unresolved products, missing prices, unknown stock and insufficient unit-specific stock; it never opens packs automatically.

The mutation boundary is deliberately demo-only: one versioned demo document write updates the sale, inventory and movement arrays together. Business-mode integrated pack/loose checkout is blocked until trusted authorization and an atomic server/database transaction exist. Existing business `addSale` behavior remains unchanged for legacy unit-only local use. No cloud writes, replay, SQL, migration or business transaction occurred.

Added `tests/checkoutTransaction.test.mjs` and a prepared-catalog price-transfer regression. Final verification: full suite **137/137 passed**, isolated production build **passed** (9 pages, 3 dynamic APIs; non-fatal webpack cache warning), and `git diff --check` passed. Browser/printer verification remains unavailable.

Remaining blockers: local actor/owner approval is synthetic only; client pricing and demo storage are not production authorization; localStorage is not cross-tab transactional; trusted sale/RLS/database idempotency and concurrency remain unverified. Credit sales remain disabled.

## Phase 5A - physical inventory and stock movement foundation (2026-11-16)

Implemented a local-only inventory foundation in `lib/inventory.js` with separate sealed-pack, loose-piece and individual-unit balances. Owner inventory UI is available at `/inventory` and is linked from owner navigation. It supports explicit opening stock, stock receiving, pack opening (only with confirmed pieces-per-pack), positive/negative adjustments with required reasons, low-stock/status display and recent movement history.

Inventory movements are append-only local records with operation IDs, product/variant snapshots, before/after balances, changes, references, actor labels and timestamps. Repeated operation IDs are idempotent; opening stock can only be recorded once per product; negative resulting balances, invalid quantities, missing conversion data and failed persistence are rejected without reporting success. Demo storage now carries isolated inventory/movement collections and demo reset clears only those collections.

Added `tests/inventory.test.mjs` covering opening, receiving, pack conversion, adjustments, unknown quantities, duplicate operations and failed writes. Verification: full `npm test` **130/130 passed**; isolated production build **passed** (9 pages including `/inventory`, 3 dynamic APIs; non-fatal webpack cache warning); `git diff --check` passed. No live Supabase, SQL, cloud write, replay, business inventory or deployment was used.

Limitations: localStorage read/modify/write is not cross-tab transactional; actor labels are not server authorization; sales deductions, trusted atomic checkout, returns, valuation, COGS/profit and supplier accounting remain deferred. Existing legacy stock values are not reinterpreted or migrated. Production remains **NO-GO** until trusted database transaction/RLS work is approved and verified.

**Next exact task:** review the inventory contract and owner approval workflow, then implement isolated pack/loose-piece checkout integration only after trusted sale authorization and atomic inventory transaction design are approved.

## Phase 4C completion — catalog and product-management workflow (2026-11-16)

Completed the outstanding local catalog foundation without importing business records. `lib/store.js` now preserves independent product-family, diaper-style, pack-type, size, pieces-per-pack, SKU/barcode, image/source-reference and pending-review metadata alongside the flexible pricing fields. Owner Manage supports editing these fields and filtering by category, brand, pack type and size; existing archive behavior and IDs remain unchanged.

Added `lib/catalogImport.js` and Manage’s **Preview prepared catalog** workflow. It reads the prepared Phase 4B CSV, validates approved POS categories, explicit physical-shop price, proposed/matched IDs and approval status, reports deferred/conflicting rows, and applies only explicitly approved new rows as inactive pending drafts. Existing records require an explicit stable `existingPosId` and are never overwritten by default. No row becomes sellable automatically; units, stock, costs and minimums remain independently reviewable.

Added catalog import/storage tests. Final verification: full suite **125/125 passed**, isolated production build **passed** (8 pages, 3 dynamic APIs; non-fatal webpack snapshot warning), and `git diff --check` passed. Cloud writes and automatic replay remain disabled; no Supabase, SQL, deployment, commit or push occurred.

The 23 approved pack and 52 approved loose rates remain preserved in the review artifacts and can be entered as regular product prices through the owner workflow. No minimum prices were invented. Negotiated checkout, trusted server sale, stock deduction, returns, COGS/profit and credit ledger remain later phases.

**Next exact task:** owner edits the prepared CSV to mark selected rows `APPROVED`, supplies any remaining physical-shop prices/units/stock decisions, then uses the owner-only preview/import flow. Keep imported drafts inactive until unit and inventory activation gates are separately approved.

## Phase 4C — flexible pricing and discount foundation (2026-11-16)

Added a nullable local pricing foundation without changing existing regular prices: regular/minimum pack price, regular/minimum loose-piece price, authorized discount percentage/amount, plus existing optional cost. Owner-only Manage now exposes these fields; blank values remain unknown. Minimums cannot exceed regular prices and percentages are bounded to 0–100. CSV export/import preserves the original 11 columns first and appends the new pricing columns.

Added `lib/pricing.js`, a pure transaction-preview engine for negotiated prices, fixed/percentage discounts, complete-pack or loose-piece lines, bill-level proportional allocation, deterministic cents rounding, minimum/cost warnings, and owner-approval gating. It never mutates regular product prices. Existing `addSale` remains local-only and no trusted server sale endpoint or inventory deduction was added.

Credit balances, partial-payment settlement, returns, COGS/profit, inventory movement and cloud confirmation remain unimplemented. A cash shortfall is not converted into a discount by this foundation. Client role/approval values are not a security boundary; the future trusted sale operation must revalidate them server-side.

Tests added: `tests/pricing.test.mjs` (7 cases). Full suite: **120/120 passed**. Isolated production build: **passed** (Next 14.2.35, 8 static pages, 3 dynamic APIs; only non-fatal webpack snapshot warning). `git diff --check` passed. Cloud writes and automatic replay remain disabled.

**Next exact task:** integrate the pricing preview into the approved trusted sale contract and inventory transaction only after owner discount limits/credit policy are approved. Do not enable local confirmation as a substitute for server authorization.

## Phase 4B — business approval preview (2026-11-16)

Converted the Phase 4A artifact into [`catalog-review/PHASE_4B_APPROVAL_PREVIEW.csv`](catalog-review/PHASE_4B_APPROVAL_PREVIEW.csv), a grouped 121-row spreadsheet-compatible preview. It has 121 unique deterministic review IDs/SKUs, keeps existing POS IDs blank for manual matching, separates online/source/shop/loose prices, and leaves costs, stock, barcodes and units blank. No row was imported or activated.

Grouped counts: Baby Diapers 72, Adult Diapers 3, Baby Care 5, Mother Care 5, Other Products 36. Pack types: Full 62, Economy/Small 6, Large 2, Half 1, Pants 4, unspecified 46. Obvious non-diaper classifications were proposed from names; ambiguous items remain flagged.

The preview records 36 explicit single-price proposals, 33 lower-range discounted candidates and 52 loose-piece rates, while all rows remain `OWNER REVIEW`. Online values are reference-only; no purchase cost, inventory quantity, discount or conversion was inferred. Existing seed IDs/corrections remain review candidates only.

Added a CSV/artifact boundary test. Focused catalog-review tests pass **6/6**; full suite passes **113/113**. `git diff --check` passes. No runtime application code changed, so no build rerun was required. Cloud writes/replay remain disabled.

**Next exact task:** owner reviews the CSV and approves catalog identity/pricing/unit decisions. Then prepare a separately approved import-apply step that preserves existing IDs and keeps inventory activation disabled until stock/cost approvals exist.

## Phase 4A — business catalog and pricing reconciliation (2026-11-16)

The authorized TazzBazar preparation files were inspected read-only and reconciled into `catalog-review/PHASE_4A_CATALOG_REVIEW.json`. The artifact contains 121 traceable manifest records, 17 image/package matches and 14 online identity references. It deliberately assigns no POS IDs, does not activate products, does not provide stock/costs, and has no external runtime dependency.

Recovered evidence includes diaper families/variants, NB through XXL plus manufacturer-specific labels, adult diaper records, pack classifications (Economy/Small, Large, Half, Pants and Full), source loose-piece rates, pack prices and source-page/conflict notes. Sports and furniture products from `data/products.json` were excluded. Existing `seed-*` identities, sales, recovery data, demo storage and cloud safeguards were not changed.

The remaining owner gate is consolidated in `CHUNK_8_CATALOG_RECONCILIATION_REPORT.md`: physical-shop prices for conflicting ranges, pack quantities where image/manifest disagree, spelling/size mappings, pack type, categories for unclassified non-diaper products, loose rates where absent, POS IDs/SKUs, costs, opening stock, units/conversions and image/copy approvals. No price was inferred from online data or profit margins.

Added `tests/catalogReview.test.mjs` to verify the artifact is traceable, non-activating, separates online/shop/loose prices, excludes unrelated categories and preserves unresolved values.

**Next exact task:** owner reviews the single JSON review artifact and records approvals/corrections. Only then should a separate preview/import workflow create stable POS IDs for genuinely new variants; existing IDs and historical references must remain untouched. Inventory activation and database migration remain blocked.

## Phase 3B — database contract review (2026-11-16)

Completed as a read-only contract review. `CHUNK_9_SECURE_SALES_PLAN.md` now supersedes its older sales-plan text with the cumulative local schema/RLS audit, least-privilege matrix, trusted sale request, atomic inventory/idempotency requirements, migration order and owner decisions. No SQL, migration, Supabase connection, cloud write, replay, runtime sale endpoint or business-data change occurred.

Added test-only synthetic references: `tests/contracts/trustedSale.reference.mjs` and `tests/trustedSaleContract.test.mjs` (20 cases). They reject forged identity/role/time, unknown fields, invalid products/units/quantities/prices/totals/cash, demo submissions and replay conflicts; they cover independent pack/piece pricing, stock aggregation, immutable snapshots and no mutation on failure. They are not PostgreSQL/RLS/JWT/concurrency evidence.

Critical release blockers remain: local SQL contains legacy permissive policy risk; Phase B permits staff-wide sales reads and direct unvalidated sale inserts; there is no trusted atomic stock/sale operation; deployed schema/ACLs/RLS are unverified; browser host is unavailable; localStorage is not confidential or transactional. Cloud writes and automatic replay remain disabled. Production is **NO-GO**.

**Next exact task (approval required):** owner reviews the contract and unresolved permission/unit/price/offline decisions; then run only the read-only baseline against an isolated test Supabase project. Do not author/apply migrations or enable writes until that baseline matches.

Current through Phase 3A, 2026-11-16. Phase 1 audit retained below; later phases require approval.

## Phase 3A: authentication and server access boundary (2026-11-16)

### Architecture and scope

Before this phase there were no API routes, middleware or SSR auth handlers. Supabase Auth email/password sign-in was real integration code (not a local password system); browser `getSession` supplied locally persisted session/user data, and profile/catalog/staff reads went directly to Supabase. Role-based React guards protected only UI. No real authentication/database configuration has been verified.

Now login/refresh/logout still use the existing Supabase SDK and its browser session storage. Three GET-only Pages Router API routes replace the existing remote reads: `/api/auth/profile` (active staff/owner), `/api/catalog` (owner), `/api/staff` (owner). These are functional reads, not artificial test endpoints. There is no local business-data API, checkout API, middleware, SSR page authorization, second login system, custom cryptography or cookie session. Protected page shells remain public static UI; private local contents remain behind UI guards, not server-confidential storage.

`lib/server/access.js:authorizeRequest` accepts only a bounded bearer JWT-shaped Authorization header, delegates actual token validation to the installed SDK's `auth.getUser(token)`, then fetches current staff membership using the verified user ID. Role claims, user metadata, cookies, body/query user IDs, cached profiles and demo selection never grant access. A request-scoped anon-key client forwards the caller token; session persistence and auto-refresh are off. No service-role key is used. Role/membership queries are repeated per request, without an authorization-result cache. Malformed/missing credentials return 401; known inactive/non-staff/wrong-role accounts 403; missing configuration/provider failures 503; non-GET methods 405. Responses use private/no-store, Vary Authorization and fixed safe errors/projections.

Threat model: an attacker may change URLs, request headers/query/body, localStorage or demo markers; those values cannot establish verified API identity/role. Stolen valid bearer tokens and browser/XSS access to local data remain distinct risks. A client read facade cannot repair an externally accessible database with open RLS.

### Findings, changes and evidence

| Affected files | Weakness / risk | Correction and verification |
|---|---|---|
| `lib/auth.js`, `lib/supabase.js` | Browser-session user ID selected membership; trusted UI role could diverge from actual identity. | Identity/profile now come from the protected profile API; no caller ID parameter. Auth tests forge cached/local owner data and verify server-returned staff identity wins. |
| `lib/server/access.js`, `pages/api/auth/profile.js`, `pages/api/catalog.js`, `pages/api/staff.js` | No server boundary for existing cloud reads; hiding links could not authorize direct requests. | Central fresh token+membership verification, owner checks and safe projections. Actual route exports reject unauthenticated calls; injected-provider handler tests cover valid, expired/invalid/revoked-provider responses, unknown/inactive/wrong roles, forged identities/demo requests and no mutations. These tests do not independently validate JWT signatures or actual RLS. |
| `lib/protectedRead.js`, `lib/auth.js` | Logout races could expose pending read results or reauthorize the UI after SDK failures. | Logout locks current-document transport, invalidates pending responses/sign-ins and clears only role cache plus SDK auth session. Tests cover pending profile/login/read races, further reads after logout, failed SDK logout and business/demo/recovery/settings preservation. Ordinary auth-event refresh during login still succeeds. |
| `lib/auth.js`, `components/RequireAuth.js`, `pages/_app.js` | Role helpers accepted incomplete/inactive identity state; profile UI could remain stale until SDK events. | Role predicates require an active profile bound to the verified user. Signed-in sessions recheck on focus, visibility, online events and a 60-second timer; SDK auth events still apply. Local UI checks remain bypassable by someone controlling the page; remote handlers reauthorize independently. |
| `lib/supabase.js` | Legacy sale-ID confirmation lookup was callable outside the disabled sync engine. | It now fails closed under the same disabled cloud-write gate. No new server sale lookup endpoint or confirmed-sale path was added. Safety tests exercise the disabled helper. |
| `lib/protectedRead.js`, `public/sw.js` | Private remote responses must not be served from browser/shared cache or sent through redirects. | Fixed same-origin paths, Authorization header, credentials omitted, redirect errors, no-store fetch; service worker still excludes `/api/` and data requests, cache version advanced to v5. No cookies are created; cookie attributes are not applicable to this implementation. |

### Access-boundary coverage

| Operation | Client guard | Server authorization | Database protection | Verification status |
|---|---|---|---|---|
| Sign-in/session profile | Supabase login UI; no cached-role grant | Fresh getUser + active staff/owner profile | Prepared staff self/owner policy; actual state unknown | Controller/transport/handler mocks verified; real Auth unverified |
| Catalog download | Owner Manage; blocked in demo | Owner GET `/api/catalog`; explicit product projection, no cost fields | Local Phase B allows active staff item reads; actual state unknown | Mocked handler + Phase 2A regressions verified |
| Staff listing | Owner UI; business read blocked in demo | Owner GET `/api/staff`; selected fields only | Prepared staff self/owner policy; actual state unknown | Mocked owner/staff/anonymous API cases verified |
| Product CRUD/CSV/cost metadata | Owner UI | N/A: browser-local, no mutation endpoint | N/A for local records | Storage tests verified; UI/browser unverified |
| POS checkout | Staff/owner UI | N/A: local sale log only | N/A for local records; future sale transaction pending | Arithmetic/idempotency tests verified; trusted confirmation absent |
| Sales history/reports/backup/recovery | Owner UI; demo dataset kept separate | N/A: local storage/export; restore absent | N/A for local records | Legacy totals/raw preservation tests verified; local confidentiality unresolved |
| Demo setup/reset | Public intentional controls; confirmation; private screens still guarded | N/A: isolated local document; demo cannot grant API roles | N/A | 9 demo tests retained; API demo-bypass tests verified |
| Staff mutations/cloud writes/replay | Disabled controls/helpers/engine | No mutation API introduced | Existing direct DB policies still require review | Disabled-path tests verified; no live operations |
| Inventory/returns/profit transactions | Not implemented | N/A | Planned only | No implementation/integration claim |

### Session and database limits

The bearer credential remains in the existing Supabase browser session store; the role snapshot is non-authoritative. There is no HttpOnly cookie. Browser expiration/refresh is managed by the SDK; each protected read delegates expiry/signature verification to Auth. Mock expired-token rejection is not proof of production token settings. Current-document logout prevents normal subsequent client requests and rejects stale responses; the server rejects a subsequent request with no token. **A copied access token may remain usable until expiry or provider invalidation; immediate server-side revocation was not implemented or tested.** If both SDK logout attempts fail, a later reload may recover the still-persisted session. Configure/test production expiry/revocation separately. No custom local revocation database was introduced.

Business/demo products, IDs, inventory, historical/unsynced sale snapshots, carts, settings, conflicts and pending records are never erased on logout/expiration. They remain readable to a person controlling the browser profile. Before real shared-device use, separately design a secure server-backed private-data lifecycle or encrypted/managed device storage; do not solve this by deleting unsynced records. Cross-tab data writes remain nontransactional.

Read-only SQL assessment: `supabase_schema.sql` still defines open public all-operation item/sale policies. Phase A adds staff/self-or-owner role helpers and public price RPC but retains legacy openness. Phase B restricts anonymous table grants, owner product writes and immutable sale updates/IDs; however it still permits all active staff to SELECT all sales and INSERT caller-supplied lines/totals. That violates the intended financial/trusted-checkout boundary. Future costs cannot be added to broadly selected item rows without restricted projections/grants. Public RPC includes notes; approve its public fields. Rollback B may restore open grants. **No SQL policy was executed or tested in PostgreSQL; API role mocks are not RLS tests.** Baseline, role/grant/API tests, accounts/signup configuration and rollback drill require an explicitly approved separate test project before production.

### Verification and next gate

- Focused: `node --test --import ./tests/register.mjs tests/auth.test.mjs tests/serverAccess.test.mjs tests/protectedRead.test.mjs` **29/29**. Catalog/storage/demo combined **42/42**. Full `npm test` **87/87**, including all Phase 2A/2B cases. Supabase variables removed from test child processes; mocked providers/in-memory data only.
- Build: isolated source/config/public copy with existing dependencies via junction, no environment files, Supabase variables removed and telemetry disabled. Final `npm run build` passed (exit 0), 8 static pages + 3 dynamic API routes; application source hashes match. Existing module-type warnings, intentional quota diagnostics and non-fatal webpack dependency-snapshot cache warnings remain. `git diff --check` passed.
- Browser probe returned exactly **"The browser access host is unavailable"**. No app server/browser login, UI navigation/logout, session-expiration or mobile tests ran. No real service/account/database was accessed. No SQL, deployment, commit, push or external-project work occurred.
- Configuration still uses only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, also on the server. No administrative/server secret was added. Server code imports only through API routes; 15 isolated client JavaScript bundles were scanned: no server-boundary markers or credential-pattern matches, and no environment files were present in the build root. Production environment values were neither read nor certified.
- Files changed: new `lib/server/access.js`, `lib/protectedRead.js`, `pages/api/auth/profile.js`, `pages/api/catalog.js`, `pages/api/staff.js`, `tests/serverAccess.test.mjs`, `tests/protectedRead.test.mjs`; modified `lib/auth.js`, `lib/supabase.js`, `components/RequireAuth.js`, `pages/_app.js`, `public/sw.js`, `tests/auth.test.mjs`, `tests/securitySafeguards.test.mjs`, `README.md`, `AGENT_HANDOFF.md`, `PROJECT_PROGRESS.md`. No business storage, demo architecture, catalog conflict rules, dependency or SQL changes.
- **Next exact task (approval required): review a least-privilege migration/trusted-sale contract that removes direct confirmed-sale inserts and restricts financial reads; add isolated contract tests and an explicit separate-test-project verification runbook.** Do not execute SQL or enable writes. Browser authentication verification remains a release gate when tooling and authorized test accounts are available. Production remains NO-GO.

## Phase 2B: explicit isolated demo data (2026-11-16)

- Before this phase, `readRawItems` automatically wrote 88 seed products whenever `crystal_items` was absent. There was no dataset boundary. It now reads without writing; missing and empty business catalogs stay empty. Existing records are never reclassified using their IDs, names, prices or timestamps.
- Explicit **Demo settings > Load Demo Data** confirms before copying the existing sample catalog into `localStorage["crystal_demo_workspace_v1"]`, an app/version-marked document with separate product/sale arrays. Sample IDs get a `demo-` prefix and sample names a `[Demo]` label. No original IDs, SKUs, archives, prices, inventory quantities or records are changed. Units/costs/thresholds remain unknown; stock operations remain absent.
- `sessionStorage["crystal_demo_mode_v1"]` selects the dataset on the next full document load. Dataset selection stays fixed throughout a document's lifetime; mode switching reloads to avoid old callbacks changing their storage target. Demo checkout recovery uses `crystal_demo_checkout_v1`; business checkout recovery keeps `crystal_checkout`. Existing business settings/conflicts/pending recovery keys remain untouched. Tab mode selection does not affect other tabs.
- Demo setup controls are available on Manage without unlocking the protected business management component. Public users can load/view isolated sample prices. POS/private catalog editing/history keep the existing auth/role guards; there is no local demo sign-in bypass. Real account authentication/membership remains separate infrastructure.
- Reads never create demo data. Repeated explicit load adds missing sample IDs only, retaining demo edits/sales. Invalid/duplicate input fails before writing. Unrecognized or malformed demo documents are preserved and block load/edit/reset; they require manual recovery rather than an overwrite. Confirmed reset clears only recognized demo products/sales and the current tab's demo cart. It never calls localStorage.clear or removes business keys.
- Product CRUD, sale creation, Sales History and receipts use the selected boundary. Demo sale IDs/receipts and visible Demo Mode banners identify demonstrations. Demo sales do not enter business totals or pending-sale exports; the real sync engine reads business sales explicitly. Demo catalog/sales network helpers and demo CSV import are blocked; demo CSV export is disabled. Demo backups contain only the demo document and use DEMO filenames; business backups exclude it. Global cloud writes and automatic replay remain disabled.
- Verification: focused `tests/demo.test.mjs` **9/9**, catalog/storage **33/33** (all Phase 2A cases plus new empty/business-isolation cases), full `npm test` **66/66**. Synthetic in-memory fixtures only, Supabase variables removed, no environment files loaded by tests. The existing fixture-dependent storage tests now explicitly install their sample records instead of relying on application auto-seeding.
- `npm run build` **passed, exit 0**, 8 pages, in a temporary source/config/public copy without environment files and using the existing node_modules via junction. Supabase variables removed; telemetry off. Non-fatal webpack dependency-snapshot cache warnings occurred; tests still emit module-type warnings and intentional quota-failure diagnostics. `git diff --check` passed with existing line-ending notices.
- Browser checks: browser host unavailable; selecting native Chrome timed out waiting for app access approval. No page interaction occurred, no browser data was inspected/modified, and no application server was started. No UI/mobile/real-auth/Supabase verification is claimed. The attempted UI check used the computer-use skill; it did not access either external project.
- Files changed: `lib/dataMode.js` (new), `lib/demoStorage.js` (new), `components/DemoControls.js` (new), `lib/store.js`, `lib/seedData.js` (comments only), `lib/sync.js`, `lib/supabase.js`, `lib/download.js`, `components/Nav.js`, `pages/manage.js`, `pages/pos.js`, `pages/sales.js`, `tests/demo.test.mjs` (new), `tests/store.test.mjs`, `README.md`, `AGENT_HANDOFF.md`, `PROJECT_PROGRESS.md`. Phase 2A catalog logic and fixtures remain unchanged. No dependency/schema/auth-guard changes.
- Limits: one storage-key replacement is atomic, but read/modify/write across concurrent tabs is not transactional. Demo reset in one tab cannot clear another tab's cart; reload other demo tabs after reset. Failed or interrupted demo operations can require checking the demo document; business keys are never part of those operations. This boundary is functional separation, not a security boundary against a person editing browser storage. Future inventory/recovery code must explicitly join the boundary before being offered in Demo Mode. Production/test-database provenance and all release security gates remain unresolved.
- **Next exact task (approval required): Phase 3 authentication and server access boundaries, first using isolated test doubles and a documented owner/staff/public permission contract.** No live database, migration, demo auth bypass, automatic replay or conflict reconciliation should be added as a shortcut.

## Phase 2A implementation update

- Catalog downloads now validate record shape, stable string IDs, duplicate IDs, selling prices and text/archive fields. Invalid rows are quarantined from the plan with fixed reasons and row numbers; other valid additions survive. Explicit zero remains valid; missing/blank/boolean/negative/nonfinite prices never become zero. No rejected raw payload is displayed.
- `fetchCloudItems` explicitly selects the existing migration's `active` column. Boolean and explicit 0/1/true/false representations normalize to booleans. Existing products keep their archive state when the field is absent. New products missing explicit archive state are quarantined. Legacy servers without `active` fail the query safely; no fallback defaults products to active.
- Differing existing records are always conflicts, including apparently newer cloud timestamps. Without a common server revision/last-synced baseline, cross-device clock comparisons cannot safely authorize overwrite. Downloads can add validated new IDs, but cannot update/reactivate existing IDs. The owner must reconcile conflicts separately; no destructive resolution UI was added. Timestamps explain conflicts only.
- Apply-time validation rechecks additions against current raw storage; IDs added/edited after preview are preserved. Raw malformed records, costs/units, existing products, all sales/snapshots and recovery keys are retained. No-op downloads do not rewrite storage. This is not a cross-tab atomic transaction: a simultaneous write between storage read and write still requires later locking/server transactions.
- Manage reports rejected/conflicting counts and sample safe reasons before applying additions. Cloud mutation guards and automatic replay were not changed. No Supabase connection, SQL, environment-secret read, business-data access, app start, deployment, commit or push occurred.
- Changed implementation/test files: `lib/catalogSync.js`, `lib/store.js`, `lib/supabase.js`, `pages/manage.js`, `tests/catalogSync.test.mjs`, `tests/store.test.mjs`. Handoff/progress updated as well. No schema/dependencies or seed fixtures changed.
- Verification: final focused catalog/store tests passed 30/30; full `npm test` passed 54/54. Both ran with Supabase variables removed from the child process; Node does not load environment files. Final isolated `npm run build` passed, exit 0, with 8 pages and non-fatal webpack cache-snapshot warnings; source hashes matched the repository. Build uses a temporary copy of application source/config/public files only, existing node_modules via junction, no environment files and no Supabase variables. Earlier recorded build results below are historical.
- Remaining release blockers: server sessions/authorization, financial RLS/direct-sale validation, local concurrency, isolated demo/real provenance and real browser/database integration. CSV formula/quote issues remain outside Phase 2A. The disabled upload planner still uses timestamps and is not certified for live writes.
- **Single best next task (approval required): define and test an explicit isolated synthetic demo catalog fixture/loading boundary without replacing existing storage, altering seed IDs, enabling cloud writes or adding a demo auth bypass.** This is the remaining demo/real-separation part of Phase 2; detailed inventory decisions remain owner onboarding work later.

## Scope and evidence

The instruction pack is actually at `agent work/00_READ_ME_FIRST.md` (space), not `agent-work/`. Its Phase 1 prompt was read. Preserve Next.js Pages Router and the existing dirty working tree. The earlier numbered chunks include specifications, not twelve completed implementation stages.

This audit inspected source, tests, Git status, SQL as text, current README/progress and relevant catalog/security/inventory/sales/stock plans. No application, test runner, build, SQL, account setup, database connection or deployment was run in this phase. No environment-secret file was read. Only this file and the Phase 1 entry in `PROJECT_PROGRESS.md` changed.

Prior evidence: 45/45 Node tests passed in the preceding read-only review, which also corroborated the recorded successful build using existing artifacts. These are not new execution results or proof of browser/database security. Current scripts are `dev`, `build`, `start`, `test`; no lint script exists.

## Actual implementation map

“Implemented and verified” below refers only to the identified local logic and prior unit-test evidence, never to a complete secured deployed workflow.

| Area | Classification | Source and remaining work |
|---|---|---|
| Catalog create/edit/archive/search/pricing/CSV | Partially implemented | `pages/manage.js`; `lib/store.js`: `upsertItem`, `setItemActive`, `searchItems`, `planItemsImport`, `applyItemsImport`, `itemsToCSV`. Local CRUD, id-based previews, multiline CSV and archival have unit coverage. Phase 2A adds safe download validation and addition-only conflict quarantine. No authoritative shared catalog, optimistic version enforcement or complete CSV validation. |
| Cart, quantities, cash and change | Implemented and verified (local arithmetic only) | `lib/cart.js`: `computeCheckout`, `lineTotal`; `tests/cart.test.mjs`. Empty/invalid/short payments and unsafe amounts are blocked. `pages/pos.js` provides quantity controls and snapshots selling prices. Browser behavior remains unverified. |
| Sale creation, duplicate prevention, refresh recovery | Partially implemented | `lib/store.js:addSale` validates totals and detects repeated IDs; writes fail visibly without overwriting unreadable collections. `pages/pos.js:handleCompleteSale` uses a checkout ID/ref and `sessionStorage` draft. No cross-tab transaction, server confirmation or browser refresh/retry tests. |
| Sales History and financial access | Partially implemented | `pages/sales.js`; `lib/salesHistory.js`: `normalizeSale`, `getDateRange`, `filterSales`, `summarizeSales`. Local receipts/filters and malformed legacy records have unit coverage; stored totals are preferred, missing totals are derived only for display. UI is owner-only; no secured shared history or owner-only database read boundary. |
| Login/logout/roles/sessions | Partially implemented | `lib/auth.js:createAuthController`, `useAuth`, `components/RequireAuth.js`. Supabase password sign-in, staff-profile checks, fail-closed offline/missing configuration, logout race guards and mocked tests exist. Sessions persist in browser storage; there is no protected server session/data layer. Staff role changes are disabled. |
| Supabase and synchronization | Blocked or unsafe | `lib/supabase.js:CLOUD_WRITES_ENABLED=false` blocks product/sales/staff mutations; `lib/sync.js` application engine is disabled and `start` does nothing; `_app.js` starts auth only. Auth/profile and manual catalog reads can still contact a configured project. Prepared SQL is unverified, and client switches do not secure the database API. |
| Inventory fields/readiness | Partially implemented | `normalizeItem`, `productReadiness`, Manage fields: nullable unit/cost/threshold, explicit unit verification and active flag. This is metadata only; a verified unit is not inventory readiness. |
| Opening stock/conversions/receiving/adjustments/low-stock alerts | Planned but not implemented | `INVENTORY_DESIGN.md`, `CHUNK_7_SECURE_INVENTORY_IMPLEMENTATION_PLAN.md`, `CHUNK_10_STOCK_OPERATIONS_PLAN.md`. No balances, conversion engine, ledger, stock mutations or live alerts exist. A stored threshold is not an alert system. |
| Returns/refunds | Planned but not implemented | Inventory design section 11 and Chunk 7 section 4.5. No return/refund UI, transaction or enforcement exists. |
| IDs/history/costs/corruption | Partially implemented | Literal seed IDs in `lib/seedData.js`; `store` preserves raw unrelated records and archives IDs; history uses sale snapshots. Raw JSON/pending-sales exports exist. Costs remain local metadata; no trusted cost/profit ledger, backup-restore workflow or concurrent-write protection. |
| Navigation/errors/responsiveness/accessibility | Partially implemented | `components/Nav.js`, page loading/empty/error states, labeled controls, keyboard POS result buttons, `styles/globals.css` mobile rules, zoom enabled in `_document.js`. No current browser/mobile/keyboard end-to-end verification. Service worker caches page shells; future authenticated HTML must not enter a shared cache. |
| Automated tests | Implemented and verified (unit scope) | `tests/{auth,cart,catalogSync,salesHistory,securitySafeguards,store,sync}.test.mjs`, in-memory helpers and seed baseline. Prior 45 passes; Phase 2A expands coverage (see latest progress results); some security assertions are source-text checks. Missing: real JWT/RLS/API, concurrent transactions, browser refresh/logout/roles, responsive/PWA and recovery integration tests. |

Routes/data flow (updated Phase 2B): `/` reads the selected catalog without seeding and renders active public prices; `/login` uses Supabase Auth/profile lookup; `/pos` creates local sale snapshots; `/sales` reads local sales only; `/manage` owns local catalog/CSV/backups and reviewed cloud downloads; `/staff` lists membership but mutations are disabled. Manage, Sales and Staff have owner UI guards; POS permits staff/owner. Phase 3A adds protected remote-read API endpoints; local page data remains browser-only. Logout does not erase device business records.

## Defects and blockers, in priority order

1. **P0 release blocker: no server-enforced private-data boundary.** Browser guards and localStorage cannot protect costs/history from someone controlling the same profile. A signed-out public visitor on another device gets no local sales, but shared-device confidentiality is not solved. Server operations must derive user/role from verified credentials, not client claims.
2. **P0 release blocker: SQL permissions do not meet the target.** `supabase_schema.sql` has public `FOR ALL USING(true) WITH CHECK(true)` policies. Phase A deliberately leaves these open. Phase B (`supabase/chunk-4/phase-b.sql`, B2/B3) grants authenticated SELECT/INSERT on sales, with SELECT allowed for all active staff and INSERT checking membership/`created_by`, not trusted prices, quantities, totals or payment. A direct API request bypasses disabled client buttons. Restrict financial reads and remove direct confirmed-sale inserts in favor of a validated transaction. Actual database state is unknown. Rollback B can restore open access and is not a secure steady state.
3. **P1: local sale writes can lose concurrent transactions.** `addSale` reads/modifies/writes one array without cross-tab locking; duplicate IDs alone do not solve that. The future operations/idempotency layer must reject changed payloads for an existing key and handle commit-with-lost-response recovery.
4. **Resolved/contained in Phase 2A; historical finding: catalog download could invent valid zero prices and active products.** `planCatalogPull` accepts `Number(null)`/blank as zero; `applyCatalogPull` defaults additions to active and shared fields omit `active`; `fetchCloudItems` does not select archive state. Downloads can replace newer device edits; push planning uses device timestamps, not atomic server compare-and-set. See the Phase 2A update for the implemented validation and addition-only policy; real Supabase integration remains unverified.
5. **Locally resolved in Phase 2B; remaining server-onboarding concern:** First read seeds `crystal_items` when missing. No explicit demo dataset/environment boundary or safe real-catalog onboarding exists. Never let a new visitor/device seed the authoritative server catalog.
6. **P2: CSV and recovery gaps.** `csvEscape` does not neutralize spreadsheet formulas. Parser accepts some malformed quote/column arrangements. Re-including id-less rows can create additional IDs. Pre-import downloads are attempted, not verified backups. Preserve original data while defining safe interchange and restoration behavior.
7. **P2: remaining authorization/integration gaps.** No explicit periodic role-revocation check beyond auth events. Prepared public RPC returns `note`, while current UI hides notes; approve its public field list. Broad item SELECT would expose future cost columns if added there. Staff-count SQL prerequisites are minimums, not enforcement of exactly one owner/two staff. Browser security and concurrent last-owner changes remain untested.

## Completion roadmap and acceptance gates

Reuse the existing chunk specifications for details; this sequence supersedes their obsolete implementation statuses and production-before-development dependencies. Each later database/account/deployment action requires separate explicit authorization. Cloud writes and automatic offline replay stay disabled during development.

| Phase | Work | Acceptance before advancing |
|---|---|---|
| 2. Demo catalog and data integrity | Fix catalog download validation/archive/conflict handling using synthetic fixtures; specify an explicit opt-in isolated demo dataset and safe legacy CSV boundaries. Preserve existing seeds/IDs. | Null/blank/invalid prices never become zero; archives survive; stale/ambiguous changes are blocked/reported; unsynced sales and unrelated raw records remain unchanged; tests require no credentials/network. No reset of existing storage. |
| 3. Authentication/access boundaries | Implement a server-session and authorization boundary within Pages Router, public-safe catalog projection and owner-only financial/cost/staff operations; use injected test doubles for local tests, never a production auth bypass. | Signed-out/non-staff/deactivated/staff/owner cases tested at the server boundary; staff receive only approved operational fields; secure cookie/expiry/logout/CSRF behavior verified; no privileged browser key. Real revocation/JWT verification stays gated on test integration. |
| 4. Checkout and shared catalog reliability | Implement trusted sale transaction contracts, status recovery, idempotency and optimistic catalog writes; preserve legacy prices/totals. Before stock exists, keep any demo-only local results explicitly separate from confirmed transactions. | Tampered amounts rejected; same key/same request returns same receipt, changed request rejected; concurrent saves cannot lose records; timeouts resolve without replay; history deduplicates without rewriting legacy data. Mock tests first, real transaction tests later. |
| 5. Inventory and returns with synthetic data | Build the approved unit/conversion/opening/ledger/receiving/adjustment/low-stock/return workflows from Chunk 7/9/10 designs; use explicitly fictional fixture units/costs, never assumptions about seed products. | Opening once; correct conversions; no negative stock; stock/payment/refund limits; append-only movements and audit; unknown cost stays unknown; permission and retry/concurrency tests pass. No production stock activation. Unresolved policy decisions gate dependent features only. |
| 6. Isolated integration and release candidate | After approval: inspect separate test baseline, revise migrations/grants and their tests, manually create approved test accounts, apply reviewed SQL, then exercise the complete synthetic app. | Actual anon/staff/owner/non-staff API tests; no direct confirmed-sale inserts; financial/cost restrictions; real concurrent transaction and last-owner tests; browser/mobile/PWA/refresh/logout/recovery checks; clean install, tests and build; backup/rollback drill with unchanged historical data. No client write switch enabled just to make tests pass: test server transactions through an explicitly approved isolated route/harness. |
| 7. Vercel deployment and later real-data onboarding | After separate authorization: preview deployment against test only, verify runtime/env/auth URLs, rehearse rollout/rollback; production deployment and subsequent real inventory onboarding are separate owner gates. | Preview cannot access production; all security/workflow tests pass in preview; production catalog/sales backed up; no default demo seeding in production; compatible app/database rollback; owner signs off release evidence. Real units/prices/conversions/costs/opening counts are entered later through reviewed import/setup; no blanket delete/reset or historical ID reuse. Inventory remains off until real readiness is explicitly approved. |

## Vercel/Supabase requirements

- Current code reads only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`; no values were inspected. Old `NEXT_PUBLIC_ADMIN_*` variables are unused. Use a publishable/anon key only; never a browser service-role key. Future server-session variables must be documented with the chosen implementation; do not invent a signing secret or introduce privileged credentials for convenience.
- Set Vercel root to the folder containing this `package.json`. The lock resolves Next 14.2.35 and Supabase JS/auth 2.118.0. Supabase packages declare Node >=22: select and test a compatible supported Node runtime, not just Next's lower minimum. Use the lockfile for clean-install reproducibility. Review framework/dependency security support before release; this audit did not check current advisories.
- Use independent local/demo, preview/test and production configuration. Configure Supabase Auth site/redirect URLs for the intended trusted origins, disable public signup/anonymous sign-in, and set up one owner/two staff manually without committing credentials. Verify session behavior on Vercel, not just locally.
- Review `items`, `sales`, proposed `staff`, every exposed view/function/default privilege and future inventory/cost/operation tables. Expose only approved public prices. Review membership, operator IDs, protected cost projections, immutable history, foreign keys, constraints and explicit EXECUTE grants. Tables/RLS on a real project are not inferred from these files.
- Atomic database transactions are required for sale header/lines/server price/payment/idempotency and, once inventory exists, stock balance/movements/cost effects; also opening counts, receiving, adjustments, returns/refund caps and last-owner changes. A sequence of client requests is not a transaction.
- Follow `supabase/chunk-4/README.md` for the baseline/backup/rollback structure, not its obsolete “all synced” release steps. Stop on baseline mismatches. Review revised migrations before approval; practice on synthetic test data first. Never execute legacy open-schema SQL against an unknown/nonempty database. Prefer compatible fix-forward security changes over reopening public access. Vercel application rollback must not restore an insecure old client or require reopening RLS.
- Separate demo data by explicit environment/dataset provenance, isolated test storage/project and opt-in fixture loading. No current provenance field is implemented. Do not repurpose real IDs, infer real units from demo data, clear existing records, auto-upload seeds or replay offline sales. Classify/export existing device/cloud records before real onboarding. An unconfigured staff UI currently fails closed; do not add permissive demo login to the production auth boundary.

## Owner decisions and planning conflicts

- Confirm the operational scope for staff receipts/history, receiving cost entry and returns/refund limits. Resolve OD-1..OD-8 and shared operations/inventory switch/audit/retry design refinements in existing plans before implementing dependent workflows. Do not assume proposed values are approved.
- Confirm isolated test/production project identities, account operators, Vercel project/domain and approval points outside chat credentials. Existing records must be classified/backed up before any reset/import; “demo is disposable” is not reset authorization.
- Actual business product details can wait until the program works with synthetic data. Later supply verified real catalog IDs/mappings, units, selling prices, conversions, optional costs/thresholds and opening counts. Do not require all 88 historical seed decisions just to test generic program behavior.
- `FINAL_ROADMAP_AUDIT.md` and `FINAL_IMPLEMENTATION_AND_GO_LIVE_PLAN.md` predate current auth, sync containment, frozen IDs, CSV fixes and in-repo tests/exports; their claims that these are absent are stale. Their “all synced” rollout condition is incompatible with current write containment. `IMPLEMENTATION_PLAN.md` is original architectural context, not current behavior. Older stock plans gate all implementation on production migration; synthetic implementation can proceed independently, while real integration/activation cannot.

## Single next implementation task (approval required)

Phase 3A's existing remote-read authorization boundary is implemented and locally tested with mocks. Next: the least-privilege database/trusted-sale contract review described above, without executing SQL or enabling writes. Browser/live Auth/RLS verification and private local-storage confidentiality remain release gates.
## Phase 7C — Supplier and purchase foundation (Demo Mode only)

Implemented `lib/purchases.js`, `pages/purchases.js`, supplier/purchase collections in `lib/demoStorage.js`, navigation, and focused tests. Suppliers can be created/archived; purchase invoices support draft and finalized states, multiple model-level lines, acquisition costs, supplier discounts/charges, owner-authorized credit with mandatory due dates, partial payments, payment-status derivation, and cash-register linkage. Finalized receiving updates the existing inventory/costing/movement boundaries; draft invoices do not mutate stock. All mutations fail closed outside Demo Mode and customer credit remains disabled.

Verification: focused supplier tests 4/4; full `npm test` 156/156; `npm run build` exit 0 (13 static pages, including `/purchases`); `git diff --check` clean apart from existing line-ending warnings. No Supabase, SQL, migrations, cloud writes, replay, deployment, commit or push were performed.

Limitations: owner authorization is synthetic in Demo Mode; localStorage is not cross-tab transactional; the compact UI currently enters one line per invoice although the model supports multiple lines; supplier returns and historical correction workflows are deferred; live RLS/server authorization and browser/printer verification remain unverified. Acquisition-cost allocation for invoice-level supplier discounts/charges and production trusted purchase transactions require the future database phase. Production remains NO-GO.
## Phase 8A — production database preparation (prepared, not executed)

Added `supabase/phase-8a/001_schema.sql`, `002_security.sql`, `003_verification.sql`, and `README.md`. The additive schema covers product variants, inventory balances/movements, cost pools, idempotency, suppliers, purchase invoices/lines, supplier payments and audit events. Security preparation removes legacy open item/sale policies, denies direct client mutations, permits staff catalog projections, and restricts inventory/cost/supplier/purchase/audit reads to active owners through RLS. The existing public price-list function is intentionally preserved.

Verification: existing application suite remains **156/156 passed**; `git diff --check` completed with only pre-existing line-ending warnings. No SQL was executed, no database was contacted, and no cloud writes, credentials, migrations, commits or deployments occurred. SQL syntax/RLS behavior remains unverified until an isolated disposable PostgreSQL/Supabase target is approved.

Phase 8B blockers: review the migration against a captured test baseline; resolve legacy `items`/`sales` policy state; implement trusted transactional functions for sales, inventory, purchases, returns, expenses and register operations; add database-level concurrency/idempotency tests; implement deterministic invoice discount/charge allocation; preserve legacy identifier mappings. Production remains **NO-GO**.
## Phase 8B.1 — isolated database verification status (blocked)

Environment detection found Docker CLI 29.4.3, but the Docker daemon is not running. Supabase CLI, `psql`, `pg_isready`, and local database containers are unavailable. No database target could therefore be proven local/disposable, and no SQL was executed. The `.env.local` file and credential values were not read.

Phase 8A artifacts were expanded with `004_domain_completion.sql` for pricing, sale/return snapshots, expenses, register accounting and legacy mappings. The documented execution order is `001_schema.sql`, `004_domain_completion.sql`, then `002_security.sql`, followed by `003_verification.sql`.

Application verification remains **156/156 tests passed**, production build **passed** (13 pages, 3 APIs), and `git diff --check` completed with only existing line-ending warnings. Database migration, constraint, RLS, grants, ACL, authentication-identity and legacy-upgrade tests are **unexecuted**. Phase 8B.1 is not verified; next action is to start Docker Desktop or provide an explicitly disposable local PostgreSQL/Supabase environment, then run the documented migrations and synthetic tests. Production remains **NO-GO**.
## Phase 8B.1 resume — execution sandbox still blocked (2026-11-17)

Rechecked from the Codex execution context. Docker CLI 29.4.3 is installed, but `docker version` and `docker ps` fail before daemon access because the sandbox cannot read `C:\Users\abuba\.docker\config.json`/context metadata and cannot access `npipe:////./pipe/docker_engine` (`Access is denied`). The command resolves the default context rather than the host's reported `desktop-linux` context. `npx --yes supabase --version` could not complete in this restricted context.

No local Supabase project was initialized, no container was started, and no SQL/migration/security test was executed. This is a permission boundary, not evidence that Docker or Supabase is uninstalled. Application tests/build from the previous verification remain 156/156 and build-passing; they do not satisfy database verification. Phase 8B.1 remains blocked until the commands are run in a context with Docker named-pipe and Supabase CLI access. Production remains NO-GO.
## Phase 8B.2 isolated transaction contracts (2026-11-17)

The frozen Phase 8B.1 verifier was not modified. `lib/trustedTransactions.js` is a pure synthetic state-transition contract for future trusted inventory and checkout database functions. It is not imported by POS or inventory screens and has no persistence or network path. `tests/trustedTransactions.test.mjs` covers authoritative actor/time, inventory opening/receiving/pack conversion/adjustment rules, atomic checkout, mixed stock pools, pricing/discounts, cash/change, register validation, idempotency, replay conflicts, immutable cost snapshots, rejection atomicity, and deterministic lock order. `supabase/testing/PHASE8B2_TRANSACTION_TEST_PLAN.md` records the pending PostgreSQL scenarios.

The boundary remains explicit: writes are disabled and database verification is false. Phase 8B.1 status is **DEFERRED — REQUIRED DATABASE VERIFICATION BEFORE INTEGRATION AND PRODUCTION**. Do not connect these contracts to operational workflows until the persistent synthetic PostgreSQL environment proves schema, grants, RLS, rollback, idempotency and concurrency behavior.

## Phase 8C.1 isolated trusted returns and refunds (2026-11-17)

Added `lib/trustedReturns.js` and `tests/trustedReturns.test.mjs`. The pure contract validates immutable historical sales and lines, aggregates and limits cumulative returns, preserves selling units, allocates partial refunds from historical effective prices, restores only resellable inventory and historical known costs, records non-resellable conditions separately, validates cash/noncash settlement, requires reasons and active authorization, and prevents duplicate/conflicting replay. `supabase/testing/PHASE8C1_RETURN_TEST_PLAN.md` records the required future PostgreSQL tests.

No return workflow is connected to POS, Supabase or operational storage. Database-level rollback, locking, RLS, grants, ACLs, concurrent return protection and financial confidentiality remain unverified. Phase 8B.1 remains **DEFERRED — REQUIRED DATABASE VERIFICATION BEFORE INTEGRATION AND PRODUCTION**.

## Phase 8C.2 isolated trusted supplier purchases and payments (2026-11-17)

Added `lib/trustedPurchases.js` and `tests/trustedPurchases.test.mjs`. The pure contract supports owner-controlled supplier records, non-mutating drafts, immutable multi-line finalization, deterministic acquisition discount/charge allocation, independent inventory pools, weighted-average known/unknown cost status, supplier-credit due dates, installment settlement, register cash outflows, derived supplier statements, immutable snapshots and idempotent/conflicting replay handling. It is not connected to the purchase UI, Supabase or operational storage.

`supabase/testing/PHASE8C2_PURCHASE_TEST_PLAN.md` records required database tests for finalization, payments, rollback, locking, RLS, grants, ACLs, audit and financial confidentiality. Supplier returns, credit notes, reversals, advances, overpayment credits, interest, taxes and historical cost corrections remain explicit out-of-scope policy decisions. Phase 8B.1 remains **DEFERRED — REQUIRED DATABASE VERIFICATION BEFORE INTEGRATION AND PRODUCTION**.

## Phase 8C.3 isolated trusted finance and reconciliation (2026-11-17)

Added `lib/trustedFinance.js` and `tests/trustedFinance.test.mjs`. The pure contract provides owner-controlled expense categories, immutable expenses, register opening/closing, deposits, withdrawals, expected-cash calculation, discrepancy reconciliation, closed-session protection and financial summaries. Cash movements are classified explicitly; noncash expenses do not affect physical cash; withdrawals require available cash; discrepancies require reasons. Trusted checkout now emits a synthetic cash-sale movement, allowing the cross-module contract workflow to exercise purchase, sale, return, expense, deposit and reconciliation together.

`supabase/testing/PHASE8C3_FINANCE_TEST_PLAN.md` records the consolidated PostgreSQL requirements across inventory, checkout, returns, purchases, payments, expenses, register sessions and reconciliation. Database rollback, RLS, grants, ACLs, shared lock ordering, concurrent cash protection, audit integrity and financial confidentiality remain unverified. Phase 8B.1 remains **DEFERRED — REQUIRED DATABASE VERIFICATION BEFORE INTEGRATION AND PRODUCTION**.

## Phase 8D.1A shared PostgreSQL infrastructure (2026-11-17)

Added the actual additive migration `supabase/phase-8d/005_trusted_infrastructure.sql`. It reuses Phase 8A tables and adds shared auth checks from `auth.uid()`, active staff/owner validation, atomic actor-bound idempotency reservation/completion, lexicographically sorted advisory locks for a global lock order, currency/quantity validators, proportional allocation, audit insertion, immutable financial-history triggers, inventory delta locking/nonnegative enforcement, cash movement/session validation, expected cash and register close/reconciliation helpers.

All new helper functions are explicitly secured and revoked from client roles; Phase 8D.1B must add the business functions and intended `EXECUTE` grants. Migration order is `001_schema.sql`, `004_domain_completion.sql`, `002_security.sql`, `005_trusted_infrastructure.sql`, `003_verification.sql`, then `testing/phase8d1a_infrastructure_assertions.sql`. SQL has not been executed against PostgreSQL. The frozen PowerShell harness and operational application writes remain unchanged/disabled.

## Phase 8D.1B handoff (2026-11-17)

The PostgreSQL business transaction implementation is prepared in `supabase/phase-8d/006_trusted_inventory_checkout.sql` through `010_trusted_rpc_permissions.sql`. Functions are not connected to application routes and no operational or remote database writes were performed. Use the persistent synthetic workspace in `supabase/testing/README.md`; capture its baseline, apply the documented migration order, then run the 8D.1A/8D.1B assertions and cross-module workflow. Required scenarios include owner/cashier/inactive/anonymous authorization, direct mutation denial, idempotency/replay, inventory and cash invariants, return limits, supplier balance locking, rollback and independent-session concurrency.

Known activation gates: PostgreSQL execution has not occurred here; expense/manual-cash permissions remain conservative owner-only pending approval; supplier invoice settlement uses a controlled trusted mutation context because finalized invoices are otherwise immutable; acquisition allocation and weighted-average costing remain implementation strategies pending accounting approval; application integration is intentionally deferred. Production remains NO-GO and Phase 8B.1 remains deferred.

## Phase 8D.2A host-execution handoff (2026-11-17)

The persistent workspace was not present and the sandbox could not access Docker Desktop's `desktop-linux` context because host Docker configuration files are denied. No migration or smoke assertion has run. Follow `supabase/testing/README.md` from ordinary Windows PowerShell. It stages SQL under `C:\projects\crystal-pos-db-testing\sql`, not the Supabase migrations directory, starts the fixed project, verifies `supabase_db_crystal-pos-db-testing`, and executes migration Groups A–D directly through container `psql` with `ON_ERROR_STOP=1`. Stop on the first PostgreSQL error and keep the stack running. Phase 8D.2A remains waiting for actual host evidence.

### Phase 8D.2A status supersession and 8D.2B next action

The preceding waiting note is superseded by owner-provided host evidence: migrations 000–010, `900_schema_verification.sql`, and rollback-safe `901_phase8d2a_migration_smoke.sql` passed on the persistent synthetic database. Phase 8D.2A is complete.

Phase 8D.2B is in progress. Apply only `011_security_hardening.sql`, then execute `phase8d2b_security_assertions.sql` with the fixed-container commands in `supabase/testing/README.md`. Do not repeat 000–010 or reset the database. The assertions use PostgreSQL `anon` and `authenticated` roles with synthetic JWT claims; REST/Auth gateway verification remains separate.

### Phase 8D.2B cashier-boundary correction

Migration 011 committed. The first assertion run failed because `product_variants` had a SELECT policy but RLS itself was disabled, exposing both the approved and pending fixtures. Apply only `012_cashier_catalog_boundary.sql`, then rerun the revised security assertions. Migration 012 also enforces parent-item and approved-price eligibility, preserves owner visibility of pending/inactive catalog records, and moves minimum prices out of the cashier table boundary. The failed assertion transaction should have rolled back; the revised test verifies fixture absence before setup.

## Host-terminal fallback for Phase 8B.1

Escalated execution is unavailable under the current approval policy (`sandbox_approval=false`). Added `scripts/phase8b1-local-verify.ps1` for manual execution from a normal Windows PowerShell terminal with Docker Desktop access. It verifies the `desktop-linux` context, Docker daemon and Supabase CLI, creates a uniquely named temporary Supabase project directory, installs a synthetic legacy baseline plus migrations in order, runs local reset/query checks, writes a report under `%TEMP%`, and stops only its own temporary stack. It does not link a remote project, print credentials, access business data, or remove unrelated containers/volumes.

## Phase 8D.2C business verification handoff

Migration 012 and the revised 8D.2B security assertions passed on the host. Do not repeat migrations 000-012. Run checkpoints 903-906 from `supabase/testing/README.md`, stop on the first verbose PostgreSQL error, and keep the persistent database intact.

The business and cross-module files are now executable rollback-safe tests. `phase8d2c_rollback_idempotency_assertions.sql` tests a failure after an expense row is inserted plus retry/conflict behavior. Source review predicts possible defects in pack-cost transfer, checkout cost snapshots and opening-cash calculation; these are not runtime findings until host execution. Fix confirmed defects with an additive migration after 012. Multi-session races are Phase 8D.2D; operational writes remain disabled.

### Phase 8D.2C correction after host checkpoints 903-905

Checkpoint 904 passed. Checkpoint 903's stock-constraint failure was an assertion-format defect, not a missing CHECK constraint; it now combines OID-based catalog checks with actual negative-value violations. Checkpoint 905 exposed the exact scale mismatch: purchase allocation produced an eight-scale unit cost (for example `40.00000000`) and passed it to the two-scale settlement validator.

Apply only new migration 013, then run corrected 903, regression 904, corrected 905, 906 and security regression 902 using `supabase/testing/README.md`. Migration 013 separates settlement and acquisition precision, preserves allocated invoice value, aligns cost pools through opening/adjustment/conversion/checkout/return, and counts register opening cash once. Do not repeat 000-012. Phase 8D.2C remains waiting for these host results; multi-session concurrency remains Phase 8D.2D.

### Phase 8D.2C migration 014 precision handoff

Migration 013 committed and checkpoint 903 passed. Checkpoint 904 failed because the derived pack-to-piece unit cost was numerically `4` but represented as `4.0000000000000000`; the 013 validator incorrectly used numeric `scale()`. Apply only migration 014, then run 904 first, followed by 903, 905, 906 and 902. Migration 014 validates external acquisition inputs by whether their value fits the declared precision and uses private internal normalization for divisions, retaining the authoritative 6-decimal total value separately from the rounded 8-decimal unit cost. Do not repeat 000-013.

### Phase 8D.2C migration 015 monetary-validation handoff

Host evidence showed 014, 903 and 904 passing, then 905 failing in `trusted_finalize_purchase()` because `trusted_money()` still used `scale(p_amount) > 2`. The synthetic line amount was exactly `99.99000000` after quantity/cost multiplication, numerically equal to valid `99.99` but carrying insignificant trailing scale. Prepared `015_monetary_validation_consistency.sql`, which changes settlement and quantity validation to value-based precision checks, preserving strict rejection of significant extra decimals, negative values, zero where disallowed and storage-range overflow. Updated infrastructure assertions cover trailing-zero equivalence and invalid external values. Apply only 015, then run 905, 906, 903, 904 and 902 in that order using the persistent container. PostgreSQL execution remains pending here; do not claim Phase 8D.2C complete.

### Phase 8D.2C assertion ambiguity correction

Checkpoint 905 progressed past purchase finalization after migration 015, then failed at its own assertion `where purchase_id=purchase_id`: PostgreSQL correctly reported ambiguity between a PL/pgSQL variable and the table column. The cross-module assertion block now uses `v_purchase_id` and `v_session_id`, qualifies all referenced tables, and uses distinct aliases for temporary result rows. The rollback/idempotency assertion's local session variables were also prefixed and its register queries aliased. No migration change is required. Copy the corrected assertion files and rerun 905, 906, 903, 904 and 902; this phase remains waiting for host execution.

### Phase 8D.2C rollback authorization-context correction

Host evidence confirms 905 passed fully, including `590.00` expected cash, `590.00` actual cash and zero discrepancy. Checkpoint 906 failed at its private inspection of `trusted_expected_cash()` under `authenticated`; migration 013/005 intentionally revokes that helper from client roles. The rollback assertion now performs that one inspection after `RESET ROLE`, then restores `SET LOCAL ROLE authenticated` and the synthetic JWT claims before continuing the rollback and idempotency business calls. No database migration or ACL change is required. Run 906, 903, 904 and 902 next; Phase 8D.2C remains waiting for host execution.

### Phase 8D.2C completion and 8D.2D handoff

Owner host evidence confirms 905, 906, 903, 904 and 902 all passed with intentional rollback. Phase 8D.2C is complete for the persistent synthetic database, including cross-module financial reconciliation (`590.00` expected and actual cash, zero discrepancy), sequential replay, rollback, business and security assertions. Do not describe this as production verification.

Phase 8D.2D is now the active gate. Use a separate isolated local target for committed multi-session fixtures. Prepared assets: `phase8d2d_concurrency_fixture.sql`, `phase8d2d_checkout_session.sql`, `phase8d2d_concurrency_assertions.sql`, `phase8d2d_legacy_assertions.sql` and `PHASE8D2D_CONCURRENCY_TEST_PLAN.md`. The shared advisory lock helper sorts keys, but nested inventory/cost-pool acquisition patterns require actual contention testing; no migration 016 is justified yet. Run the bounded independent-session scenarios from `supabase/testing/README.md`, then perform fresh and populated synthetic legacy migration checks. Phase 8D.2D remains waiting for host execution.

### Phase 8D.2D environment handoff

The owner has not confirmed a second environment yet. The runbook now provides complete setup for `C:\projects\crystal-pos-db-concurrency` with project ID `crystal-pos-db-concurrency`, fixed container `supabase_db_crystal-pos-db-concurrency`, ports 55421/55422 and the full authoritative migration sequence through 015. This separate container is recommended over a second database in the existing instance because it isolates roles, RLS, auth fixtures, volumes and committed contention state. Do not reset or modify `crystal-pos-db-testing`.

The first executable race is limited-stock checkout with two independent authenticated sessions and distinct backend PIDs. The pack-conversion/checkout race probes the suspected inventory/cost-pool lock order. Other required races (returns, supplier payments, purchase finalization, register open/close and reversed multi-product ordering) remain unexecuted and are explicitly listed in `PHASE8D2D_CONCURRENCY_TEST_PLAN.md`. Fresh and populated synthetic legacy migration instructions and assertions are also prepared. Phase 8D.2D remains WAITING FOR HOST EXECUTION; production remains NO-GO.

### Phase 8D.2D host contention correction

The first host checkout race is a **PARTIAL PASS** only: PIDs 725 and 755 were independent, `pg_blocking_pids()` showed `755|725`, the holder committed, and final-state checks passed. The contender timed out with `55P03` because the test used a 5-second lock timeout against an 8-second holder window; it did not reach the required `23514` insufficient-inventory rejection. The production lock strategy was not changed.

Retry assets use a new variant/operation fixture, 20-second lock and 30-second statement timeouts, exact PID/blocking-pair checks and fail-fast PowerShell handling. The pack probe now passes all parameters and applies the same requirements. Run the copy-ready blocks in `supabase/testing/README.md`; do not rerun or clean the consumed original fixture. No migration 016 is warranted. Phase 8D.2D remains waiting for host execution, and the other mandatory multi-session scenarios remain pending.

### Phase 8D.2D confirmed checkpoints and remaining runner

Owner host evidence confirms both initial races passed. Checkout used holder PID 8346 and contender PID 8367 with blocker pair `8367|8346`; one sale committed for `10.00` and the contender returned `23514 / insufficient inventory`. Pack conversion used holder PID 8596 and contender PID 8624 with blocker pair `8624|8596`; one pack became ten loose pieces and the competing checkout returned the same expected rejection. No timeout or deadlock occurred. These results do not establish universal deadlock freedom.

The remaining scenarios are staged in `supabase/testing/` and coordinated by `scripts/phase8d2d-remaining-concurrency.ps1`. It covers replay, conflicting payloads, cross-actor reuse, returns, supplier payments, duplicate purchase finalization, register opening, register close versus withdrawal and reversed multi-product checkout. It validates the fixed local container, stages assets without migrations, refuses consumed operation IDs and stops on unexpected errors. Run each scenario from `supabase/testing/README.md`; populated legacy assertions require a separate synthetic legacy target, and fresh installation requires the empty prerequisite target. Phase 8D.2D remains waiting for host execution of this final batch.

### Runner false-positive correction

A parameterless invocation previously skipped the switch body and still printed a generic PASS. The runner now defaults to explicit `all`, dispatches all nine scenario names, requires structured session results and exact scenario validation, and fails for empty/unknown/unexecuted paths. Fixture preparation is read-only checked first and refuses consumed or partial operation state. Use `-Scenario all -Prepare` only for first-time setup; resume with one unconsumed named scenario without `-Prepare`.

The purchase-finalization branch now reports NOT EXECUTED because the current trusted SQL function creates a new invoice and does not accept an existing draft reference; it cannot honestly verify same-draft contention. Register close-versus-cash also reports NOT EXECUTED until fresh per-order register-reference fixtures are prepared. No migration or production function was changed.

Runner-level tests pass for default `all` dispatch, empty/unknown scenario rejection and explicit not-executed guards. The host command is now `& 'C:\projects\crystal-shop-pos\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all -Prepare`; safe resume uses one named unconsumed scenario without `-Prepare`. The previous parameterless false PASS must not be treated as database evidence.
### Phase 8D.2D remaining-batch contention correction

The first remaining-batch run committed setup but replay stopped because the
sessions were too fast to produce an observable `pg_blocking_pids()` pair. The
runner now coordinates replay through an explicit operation-lock holder,
captures complete session evidence on failure, stages a supplier-lock holder,
runs serialized independent purchase finalizations, and executes register
close/movement races in both orders with fresh references. Same-draft purchase
finalization remains unverified because the deployed RPC creates a new invoice
and has no draft purchase identifier. Resume with `-Scenario all` and no
`-Prepare`; consumed operation IDs are refused. Phase 8D.2D remains waiting for
host execution and production remains NO-GO.
### Phase 8D.2D replay failure diagnostics correction (2026-11-22)

The owner’s isolated host run reached replay, but both sessions exited with
native code 3 and no blocker pair was observed. This is not a concurrency PASS.
The exact SQL output was not retained by the previous runner because its
PowerShell job-object formatting was lossy and it raised the generic contention
error first. The runner now prints complete stdout/stderr, command arguments,
exit codes and job states, classifies SQL failure before contention failure, and
uses the proven scalar `variant_id` replay session path instead of passing a
full JSON argument through the background job. Run replay independently first;
do not use `-Prepare` or reset the committed environment. Phase 8D.2D remains
waiting for actual host execution and production remains NO-GO.
### Phase 8D.2D replay readiness correction (2026-11-23)

The replay holder genuinely acquired its operation advisory lock and committed
sale `...0501`, but the background job did not expose the buffered readiness
marker before the runner concluded that the holder had ended. This was an
orchestration failure; no contender execution was observed. The corrected
runner identifies the holder with a unique `application_name`, verifies a live
granted advisory lock using `pg_stat_activity` and `pg_locks`, starts the
contender only after that database-observable check, and requires
`pg_blocking_pids()` to name the holder PID. A separate synthetic retry fixture
uses variant `...0041` and operation `...0701`; operation `...0501` and its sale
remain immutable. Host command: `.\scripts\phase8d2d-remaining-concurrency.ps1 -Scenario replay-retry -PrepareReplayRetry`. Phase 8D.2D remains waiting for host execution; production remains NO-GO.

### Phase 8D.2D replay readiness fail-closed correction (2026-11-23)

The runner now passes the holder job into its live-lock wait and reports
complete holder stdout/stderr, command, native exit code and state if the
holder exits before exposing a granted advisory lock. `Wait-HolderLock` uses
`pg_stat_activity`/`pg_locks`, while `Pair` requires the exact
`pg_blocking_pids()` relationship. The consumed `...0501` replay records remain
untouched; `-PrepareReplayRetry` performs read-only inspection and creates only
the unique `...0041`/`...0701` retry fixture.

Local checks passed: PowerShell parse, runner tests 5/5, application suite
189/189, production build, and `git diff --check` (pre-existing line-ending
warnings only). Actual host replay execution remains pending because this
sandbox cannot access Docker Desktop. Recommended command:

```powershell
& 'C:\projects\crystal-shop-pos\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario replay-retry -PrepareReplayRetry
```

Phase 8D.2D remains waiting for host execution; production remains NO-GO.

### Phase 8D.2D replay 0701 passed; final-state read pending

Host evidence confirms the replay contention itself: holder PID 67780,
contender PID 67801, blocker pair `67801|67780`, native exit codes 0/0, and
identical checkout result for sale `...0701` totaling `10.00`. Both
transactions committed. The prior failure was solely the runner's fragile
combined-output `sale_id` count. Do not rerun operation `...0701` or use either
preparation switch.

The runner now parses each session's checkout JSON independently, compares
sale ID, total, change and payment method structurally, and exposes a read-only
verification path for the committed state:

```powershell
& 'C:\projects\crystal-shop-pos\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario replay-verify
```

The replay checkpoint is not fully closed until that final-state command
passes. Remaining Phase 8D.2D concurrency and legacy checks are also pending;
production remains NO-GO.
## Current authoritative handoff — Phase 8D.2D remaining batch

- Preserve the three host-passed races: limited stock, pack conversion versus
  checkout, and replay `...0701`. Never rerun their fixtures.
- Run the remaining batch without either preparation switch:
  `& '.\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all`.
- If it stops, resume only from the first scenario reported `NOT_EXECUTED`, for
  example `-Scenario all -ResumeFrom returns`. The runner rejects consumed IDs.
- Every scenario requires distinct backend PIDs, a live advisory-lock holder,
  an exact blocker/waiter pair, bounded timeouts, exact native/SQLSTATE results,
  and scenario-specific committed-state assertions.
- Purchase coverage is two independent finalizations sharing inventory and
  supplier resources. `trusted_finalize_purchase(jsonb)` has no draft ID, so a
  same-draft race is not representable and remains a contract limitation.
- Register close/movement covers close-first and movement-first with separate
  register references. `trusted_close_register` still lacks the shared
  idempotency/audit contract; review before Phase 8D.3 activation.
- Legacy tests must run on separate fresh targets. The populated legacy source
  has no supplier/purchase history model; do not claim that preservation.
- No migration 016 exists or is justified by the current test-runner work.
- Docker/PostgreSQL was inaccessible to this agent. Remaining database and
  legacy results are pending host execution; production is NO-GO.
- Phase 8D.3 sequencing is in
  `supabase/phase-8d/PHASE8D3_INTEGRATION_PLAN.md`. The app still uses local/demo
  mutations, and cloud writes remain disabled.

### Conflict retry after host SQLSTATE 22P02

The conflict holder `...0502` committed and must remain immutable. The old
contender passed a complete JSON array through PowerShell `-v lines=...`; quote
loss caused `22P02`, so no conflict protection was verified. Corrected SQL
accepts only scalar variant IDs and builds JSON inside PostgreSQL. The same
correction covers reversed multi-product checkout; the other remaining session
contracts were already scalar-only.

Use the one-time explicit resume command:

```powershell
& '.\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all -ResumeFrom conflict -PrepareConflictRetry
```

The `...0611` holder subsequently committed too; its contender failed with
`22P02` because the dual-line SQL planned an empty optional UUID cast. The
runner now verifies both `...0502` and `...0611` read-only, creates only variant
`...0062` if wholly absent, and races valid digital/bank payloads under
operation `...0612`. Do not reuse the switch after `...0612` commits; resume
from the first reported `NOT_EXECUTED` scenario without a preparation switch.

## Authoritative Phase 8D.2D status after host batch PASS

All mandatory concurrency scenarios have now passed on the Windows host. Do
not run `phase8d2d-remaining-concurrency.ps1` again and do not recreate any of
its committed fixtures. The PASS includes the initial checkout and pack races,
replay `...0701`, and the final eight-scenario batch through reversed
multi-product ordering.

The purchase checkpoint is explicitly limited to independent purchase
creations sharing resources; same-draft finalization is not expressible by the
current RPC. Remaining Phase 8D.2D work is only isolated legacy verification:

```powershell
& '.\scripts\phase8d2d-legacy-verify.ps1' -Target fresh
& '.\scripts\phase8d2d-legacy-verify.ps1' -Target populated
```

Each command creates a distinct database inside the verified local concurrency
container, applies the prerequisite/baseline plus migrations 001-015 once, and
retains failures for inspection. Existing databases are refused. No supplier
or purchase history can be verified because none exists in the legacy source
model. Production remains NO-GO.
## Authoritative handoff — Phase 8D.2D complete; 8D.3 foundation (2026-11-23)

The owner confirmed actual Windows PostgreSQL PASS for all planned Phase 8D.2D concurrency scenarios and both legacy targets: `crystal_pos_fresh_8d2d` and `crystal_pos_legacy_8d2d`. Preserve all databases and committed synthetic evidence; do not rerun migrations or fixtures. Phase 8D.2D is COMPLETE. The legacy source has no historical supplier/purchase model, so no mapping for records that never existed was invented. The purchase-finalization race used independent finalizations sharing locked resources; `trusted_finalize_purchase(jsonb)` still cannot finalize an existing draft ID.

Phase 8D.3 foundation is implemented but not activated. `lib/server/trustedRpc.js` and `pages/api/transactions/[operation].js` provide an allowlisted, server-only default-off gateway using the caller's verified bearer token. `lib/trustedRpcClient.js` refuses demo/offline/unauthenticated writes and never falls back to local persistence. Do not enable `POS_TRUSTED_WRITES_ENABLED` or wire UI workflows yet. Signed local Auth/PostgREST acceptance remains pending. Register close is deliberately blocked because its reconciliation uniqueness/locking is not equivalent to shared operation-result idempotency and it emits no audit event. Decide whether to accept or add the smallest migration before integrating close.

Agent regression is 219/219 tests plus a passing production build and `git diff --check`. Run `scripts/phase8d3-auth-gateway-smoke.ps1` with real local owner, cashier and expired tokens while the write gate remains false. This is the next host checkpoint; it is not yet a recorded PASS.
## Phase 8D.3 database/catalog/Auth handoff (2026-11-23)

Do not use the concurrency database as an operational target: its catalog, stock, staff and transactions are synthetic evidence. It has two passwordless synthetic owners and no cashier. The e-commerce source is `C:\projects\e-com-nextjs\data\products.json`; the POS reads a sanitized server-side projection only and does not import it into trusted inventory. Exactly 23 available products pass the adapter and 14 unavailable products remain excluded. Stable display IDs are `ecommerce:<numeric-id>`; no POS variant UUID mapping has been approved.

Remote Supabase is refused by default in both browser and API clients. Run `scripts/phase8d3-create-local-integration.ps1` to resume the new isolated stack after image download, then start Next and run `scripts/phase8d3-auth-gateway-smoke.ps1`. Credentials are generated into the untracked integration workspace and tokens stay in memory. The setup has not completed and signed Auth is not yet verified. Do not enable `POS_TRUSTED_WRITES_ENABLED`. Also review the e-commerce repository's `init` file before running its npm scripts: source inspection found a large unexpected obfuscated payload appended after the ordinary initializer.

Latest agent checks: 224/224 tests, production build, both PowerShell parser
checks and `git diff --check` passed. The local catalog endpoint returned HTTP
200 with 23 sanitized products. These are not signed Auth/PostgREST results.

## Current Phase 8D.3 handoff (2026-11-27)

The integration database has migrations 001-015 plus synthetic owner, cashier,
inactive and nonstaff Auth identities. Its business tables were empty at the
last read-only inspection. Docker Desktop later became unavailable, so the
corrected signed-token smoke still needs one host run; no Auth PASS is claimed.

Runtime catalog input is now the POS-owned approved export, currently zero
products. Fourteen known Baby Care source records were all unavailable; all 23
unrelated available products are excluded. Do not point runtime back at the
active TazzBazar tree or infer stock/cost from catalog availability.

Login, role revalidation, logout and password recovery are implemented. Staff
listing is implemented; employee creation and membership mutation are blocked
until an audited owner-only additive database contract is approved. Keep all
trusted writes default-off. Latest agent regression: 230/230 plus build PASS.

### Latest secure-integration continuation

Docker now fails specifically because the `dockerDesktopLinuxEngine` named pipe is absent while context `desktop-linux` is selected. Do not reset the integration workspace; start Docker Desktop's Linux engine and use the existing resumable setup script.

Prepared-only migrations 016 (audited/idempotent staff membership and last-owner guard) and 017 (idempotent audited register close) have not been applied anywhere. Staff changes and register close remain gated off. Auth invitation/account creation is still separate: it requires a narrowly scoped server-only GoTrue administration workflow with recoverable cross-system state and must never become a browser/direct-table write.

The business POS now uses the caller-token gateway for register opening and checkout and has no local financial fallback. Both write gates remain false and the approved catalog is empty. Current checks: focused **26/26**, full suite **239/239**, build PASS. Signed Auth/PostgREST and all new SQL/UI paths await local runtime acceptance. Production is NO-GO.
