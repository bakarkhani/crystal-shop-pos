> **Implementation update, 2026-10-27:** README.md describes current behavior. Older chunk narratives below are historical snapshots. Safe local foundations are implemented; server security and live cloud/inventory remain blocked. No SQL was executed.

## Phase 7B - shop expenses, cash register and daily reconciliation - 2026-11-16

- Added `lib/cashRegister.js` and demo-document collections for expenses, register sessions, cash movements and category snapshots. Implemented idempotent expense recording, cash/external payment separation, register opening/closing, expected cash, deposits, withdrawals, supplier-payment movement types and discrepancy reasons.
- Optional register-linked Demo checkout/refunds record retained cash and actual cash refunds without double-counting change. Closed sessions reject ordinary new movements. Cash and profit reporting remain separate.
- Added owner-only `/register` and `/expenses` interfaces. Financial reporting now includes operating expenses and operating profit while preserving incomplete-cost behavior.
- Added register, expense and financial regression tests. Full `npm test`: **152/152 passed**. Isolated production build: **passed** (12 pages, 3 APIs; non-fatal webpack snapshot warning). `git diff --check`: **passed**.
- Deferred: production authorization/database transactions, supplier balances, full accounting/tax, historical correction workflows, browser verification and cloud synchronization. Credit sales remain disabled.

## Phase 7A - purchase costs, inventory valuation, COGS and gross profit - 2026-11-16

- Added `lib/costing.js` with separate weighted-average cost pools by product variant and selling unit. Known/unknown quantities remain explicit; unknown costs never become zero. Demo receiving records actual optional supplier/invoice references and acquisition costs.
- Pack opening transfers total known cost to loose pieces without revenue, COGS or artificial inventory value. Demo checkout consumes cost pools and snapshots line COGS, sale COGS completeness and gross profit. Demo resellable returns restore historical cost; damaged/opened/unsuitable returns do not restore sellable cost.
- Added owner-only demo `/financials` valuation/reporting view for quantities, known/missing cost, potential retail value, gross sales, discounts, refunds, known COGS and incomplete gross-profit status. Added financial summary and costing regression tests.
- Verification: full `npm test` **147/147 passed**; isolated production build **passed** (10 pages, 3 APIs; non-fatal webpack snapshot warning); `git diff --check` **passed**.
- Deferred: business-mode cost mutations, trusted database transactions/RLS, dated/product profitability reporting, historical cost corrections, accounting and browser verification. Cloud writes/replay remain disabled.

## Phase 6B - sales history, receipts, returns and refunds - 2026-11-16

- Added demo-only `lib/returns.js` with linked return/refund records, historical-price refund calculations, cumulative quantity limits, mandatory reasons, condition classification and linked resellable-stock movements. Original sales are immutable; damaged/opened/unsuitable returns do not increase sellable stock.
- Extended demo storage with isolated `returns`; reset clears only demo collections. Duplicate return operations are idempotent and conflicting reuse is rejected.
- Improved Sales History with receipt/product search, return-status filtering, refund/net amounts, transaction status, returnable quantities, demo return controls and receipt reprinting. Added `lib/receipt.js` for printable HTML/text receipts with demo labeling and no confidential cost/profit fields.
- Verification: return tests **4/4**; full `npm test` **141/141**; isolated production build **passed** (9 pages, 3 APIs; non-fatal webpack snapshot warning); `git diff --check` **passed**.
- Deferred: business-mode refunds, trusted server authorization/database transactions, exchanges, accounting/COGS/profit, browser and physical-printer verification. Cloud writes and replay remain disabled.

## Phase 6A - integrated checkout and inventory deductions - 2026-11-16

- Added `lib/checkoutTransaction.js` and wired `/pos` to the existing pricing engine for Demo Mode. Supports pack, loose-piece and individual-unit lines, mixed carts, negotiated prices, bill discounts, payment/change validation and immutable sale snapshots.
- Demo checkout validates active/resolved products, approved unit prices, confirmed unit-specific stock and aggregate duplicate-line requirements. It deducts sealed packs, loose pieces or individual units independently, creates linked `pack_sale`/`loose_sale`/`retail_sale` movements, rejects underpayment and never opens packs automatically.
- A single demo workspace transaction updates sale, inventory and movement arrays together. Operation IDs return identical retries and reject conflicting payloads. Business-mode integrated checkout remains blocked until trusted server authorization and atomic storage exist; legacy unit-only local sales were not rewritten.
- Added six checkout transaction tests and a catalog price-transfer regression. Full suite: **137/137 passed**. Isolated production build: **passed** (9 pages, 3 APIs; non-fatal webpack cache warning). `git diff --check`: **passed**.
- Deferred: production checkout mutations, trusted sale/RLS/database transactions, cross-tab concurrency, returns, COGS/profit, valuation, supplier accounting and credit. Cloud writes/replay remain disabled; browser/printer verification unavailable.

## Phase 5A - physical inventory and stock movement foundation - 2026-11-16

- Added `lib/inventory.js` and owner-only `/inventory` UI. Stock is represented independently as sealed packs, loose pieces and individual units; diaper equivalent pieces are derived only when pieces-per-pack is confirmed.
- Implemented explicit opening stock, receiving, pack-opening conversion, positive/negative adjustments, low-stock/status reporting and append-only movement snapshots. Opening stock is one-time per product; operation IDs are idempotent; invalid/negative results, unknown conversions, missing adjustment reasons and persistence failures fail closed.
- Extended the versioned demo document with isolated inventory/movement collections and reset handling. Business products, sales, recovery and legacy stock values are not rewritten or reinterpreted. Cloud writes and replay remain disabled.
- Verification: inventory tests **5/5**; full `npm test` **130/130**; isolated production build **passed** (9 pages, 3 APIs; non-fatal webpack snapshot warning); `git diff --check` **passed**.
- Deferred: checkout/sale deductions, trusted server/database atomicity, returns, valuation, COGS/profit, supplier accounting and cross-tab concurrency. Browser verification remains unavailable.

## Phase 4C completion — catalog and product-management workflow - 2026-11-16

- Added a safe local prepared-catalog import boundary in `lib/catalogImport.js` and `lib/store.js`. It validates the Phase 4B CSV, accepts only explicit `APPROVED` rows with a physical-shop price, preserves stable existing IDs as conflicts, and creates only inactive pending drafts. Existing records are never overwritten by default; demo mode, cloud writes and replay remain blocked.
- Extended product metadata for family, diaper style, pack type, pieces per pack, SKU/barcode, image/source references and pending review. Manage now edits the identity/variant fields and filters by category, brand, pack type and size while retaining archive and flexible-pricing behavior.
- Existing Phase 4A/4B artifacts remain the source of truth for the 121-row review, including the 23 approved pack and 52 approved loose rates. No minimum prices, costs, stock, units or conversions were invented; no business record was imported or activated.
- Verification: focused catalog/import/store/pricing tests **37/37**; full `npm test` **125/125**; isolated production build **passed** (8 pages, 3 dynamic APIs; non-fatal webpack snapshot warning); `git diff --check` **passed**. Browser verification remains unavailable; no Supabase, SQL, secrets, deployment, commit or push was used.
- Remaining: owner must mark selected CSV rows `APPROVED` and provide genuinely missing units, pack quantities, costs, stock and minimum-price decisions. Negotiated checkout/trusted server sales, inventory, returns, COGS/profit and credit remain deferred.

## Phase 3A: authentication and server read authorization - 2026-11-16

- Inspected Pages Router routes, Supabase login/session/logout code, guards, demo/storage/backup/recovery paths and local SQL as text. Initially there were no API routes, middleware or SSR auth handlers. Business features were browser-local; staff-profile/catalog/staff-list reads were direct browser Supabase calls. Current user instructions authorize the small server boundary implemented here; no broader session/database architecture or business endpoint was added.
- Added actual GET-only `/api/auth/profile`, `/api/catalog`, `/api/staff` routes for those existing remote reads. Central `lib/server/access.js` checks bearer header shape, calls Supabase SDK `auth.getUser(token)`, and selects fresh active membership by the verified user ID. Browser-supplied role/user IDs, user metadata, cookies and demo selection cannot authorize requests. Profile permits active owner/staff; catalog/staff listing require owner. Missing/invalid tokens return 401, non-staff/inactive/forbidden roles 403, unavailable verification/configuration 503, unsupported methods 405. Provider validation is mocked in tests, not verified against live Auth.
- Browser transport uses fixed same-origin paths, no cookies, no-store, no redirects. APIs respond private/no-store and project explicit fields; catalog excludes costs. Demo business reads remain blocked, while own-profile verification still uses real account auth. All direct catalog/staff table reads moved out of browser helpers. Legacy sale-ID confirmation helper is disabled under the existing cloud-write gate; no new sales endpoint was created.
- Client identity/profile comes from the protected server response, not local session user IDs. UI role predicates require active profile/user identity consistency. Logout invalidates pending profile/read/sign-in responses, blocks current-document transport and invokes SDK logout/fallback, clearing only role/auth state. Tests preserve products, snapshots, unsynced/recovery/demo/settings values. Focus/visibility/online and a signed-in 60-second timer recheck membership; this is not synchronization/replay. Service worker cache advanced to v5; API/data exclusions remain.
- Local POS, product CRUD/CSV, costs/history/backups/recovery remain local with UI guards; no server mutation/checkout/restore endpoint or cookie session exists. Static page shells remain publicly served. Browser localStorage remains accessible to someone controlling the profile and is not erased on logout. A copied bearer may remain valid until expiry/provider invalidation; immediate server revocation is not implemented. A complete SDK logout failure can allow a stored session to return after reload. Production expiry/logout/session policy requires real approved test verification.
- Read-only RLS assessment: legacy schema open all-operation item/sale policies; Phase A preserves openness; Phase B still permits all-active-staff sales SELECT and direct INSERT of untrusted lines/totals. Staff self/owner policy and role helpers are prepared, not applied/verified. No PostgreSQL/RLS test was executed; mocked API checks do not certify policies. All live grants/functions/views/default privileges, account settings, public RPC fields and rollback exposure remain release gates.
- Changed: new `lib/server/access.js`, `lib/protectedRead.js`, `pages/api/auth/profile.js`, `pages/api/catalog.js`, `pages/api/staff.js`, `tests/serverAccess.test.mjs`, `tests/protectedRead.test.mjs`; modified `lib/auth.js`, `lib/supabase.js`, `components/RequireAuth.js`, `pages/_app.js`, `public/sw.js`, `tests/auth.test.mjs`, `tests/securitySafeguards.test.mjs`, `README.md`, `AGENT_HANDOFF.md`, `PROJECT_PROGRESS.md`. Existing uncommitted work, business data, Phase 2A catalog logic and Phase 2B demo boundaries were preserved. No dependency, schema or business storage changes.
- Verification commands: `node --test --import ./tests/register.mjs tests/auth.test.mjs tests/serverAccess.test.mjs tests/protectedRead.test.mjs` **29 passed / 0 failed**; `node --test --import ./tests/register.mjs tests/catalogSync.test.mjs tests/store.test.mjs tests/demo.test.mjs` **42 passed / 0 failed**; full `npm test` **87 passed / 0 failed**, repeated successfully after disabling the residual legacy sale-ID helper. Synthetic fixtures/mocked providers only, Supabase variables removed from child environments.
- `npm run build` **PASS, exit 0** in the temporary source/config/public copy, existing node_modules via junction, no environment files, Supabase variables removed and telemetry disabled. Generated 8 static pages and 3 dynamic API routes. Source hashes match repository application files. Scan of 15 client JS bundles found no server-boundary markers or credential-pattern matches. No actual production configuration was inspected or certified. Module-type notices, intentional quota-failure diagnostics and non-fatal webpack dependency-snapshot cache warnings were observed. `git diff --check` **PASS**, with existing line-ending notices.
- Browser probe failed with exact error `The browser access host is unavailable`. No app/server start or browser authentication/navigation/logout/demo/expiry test was run. No external project, live Supabase, secrets, SQL, accounts, deployment, commit or push was involved. Cloud writes and automatic offline replay remain disabled.
- Full authentication/access coverage table, findings/corrections and risk assessment are in `AGENT_HANDOFF.md` Phase 3A. Next exact task, awaiting approval: review the least-privilege migration and trusted-sale contract (owner-only financial reads, no direct confirmed-sale inserts), add isolated contract tests and a separate-test-project verification runbook. Do not execute SQL, enable writes or implement reconciliation. Production remains NO-GO.

## Phase 2B: safe isolated demo loading - 2026-11-16

- Replaced automatic first-read seeding with a read-only empty-catalog state. Existing records (including seed-like names/IDs), SKUs, archive flags, quantities, historical/unsynced sales and recovery/settings/conflict keys are not classified, migrated, reset or rewritten.
- Added explicit confirmed Load Demo Data and Clear Demo Data controls in Manage. They touch only the recognized versioned `crystal_demo_workspace_v1` localStorage document. Sample data comes from the existing POS seed list, with new demo-prefixed copies/labels and no guessed units, costs or stock. Invalid/duplicate inputs fail before writing; repeated loading preserves demo edits and avoids duplicate sample IDs. Corrupt/unrecognized demo documents block operations for manual recovery.
- Demo products/sales share one dedicated envelope, isolated from business `crystal_items`/`crystal_sales`. Per-tab `crystal_demo_mode_v1` session selection requires full reload; the active document's mode never changes. Demo drafts use `crystal_demo_checkout_v1`; business `crystal_checkout` and other recovery data are untouched. Confirmed reset clears demo arrays/current-tab demo draft only. No unrestricted clear/delete exists.
- Mode-aware CRUD/POS/history/backup paths, visible indicators and explicit demo transaction wording were added. Public demo setup never unlocks protected management/POS/history. Auth and staff membership remain real, guarded infrastructure. Demo CSV import/export and cloud catalog/sales operations are blocked. Demo pending-sale exports are empty; actual sync queue reads only business sales. Cloud writes and automatic replay stay disabled; Phase 2A download safeguards remain intact.
- Changed files: new `lib/dataMode.js`, `lib/demoStorage.js`, `components/DemoControls.js`, `tests/demo.test.mjs`; modified `lib/store.js`, `lib/seedData.js` (comments only), `lib/sync.js`, `lib/supabase.js`, `lib/download.js`, `components/Nav.js`, `pages/manage.js`, `pages/pos.js`, `pages/sales.js`, `tests/store.test.mjs`, `README.md`, `AGENT_HANDOFF.md`, `PROJECT_PROGRESS.md`. Existing storage tests now explicitly install fixtures; no business data or sample baseline changed.
- Actual commands/results: `node --test --import ./tests/register.mjs tests/demo.test.mjs` **9 passed / 0 failed**; `node --test --import ./tests/register.mjs tests/catalogSync.test.mjs tests/store.test.mjs` **33 passed / 0 failed**; `npm test` **66 passed / 0 failed**; `npm run build` **PASS, exit 0**, 8 pages, in an isolated source/config/public copy without environment files, using existing dependencies by junction. Supabase variables removed from test/build child environments; telemetry disabled for build. `git diff --check` **PASS**. Node module-type warnings, deliberate quota diagnostics and non-fatal webpack dependency-snapshot cache warnings were observed.
- Browser result: direct browser host unavailable; native Chrome selection approval timed out. No browser UI actions or app server start occurred. Browser mode switching/reset/mobile behavior therefore remains unverified. No secrets, live Supabase, SQL, real accounts or either external project were accessed; no dependency changes, deployment, commit or push.
- Remaining limits: localStorage operations are not cross-tab transactions. Other demo tabs retain their drafts after a reset; reload them. Demo storage corruption requires manual recovery, not reset-overwrite. Functional isolation does not protect against deliberate developer-tools tampering. Existing server-auth/RLS/direct-sale/concurrency release blockers remain. Future inventory/recovery operations need explicit boundary integration before demo use.
- Single best next task, awaiting approval: Phase 3 server authentication/access-boundary implementation and isolated permission tests. No conflict reconciliation or live integration is included in this phase. Production remains NO-GO.

## Phase 2A: catalog download integrity - 2026-10-27

- Implemented only catalog download validation/planning/apply/reporting and synthetic regressions. Changed: `lib/catalogSync.js`, `lib/store.js`, `lib/supabase.js`, `pages/manage.js`, `tests/catalogSync.test.mjs`, `tests/store.test.mjs`, `AGENT_HANDOFF.md`, `PROJECT_PROGRESS.md`. Existing unrelated dirty work was preserved.
- Invalid shapes/IDs/duplicate IDs, missing/blank/malformed/negative/nonfinite prices and invalid product text are rejected individually with row numbers and fixed safe reasons. Valid separate additions survive. Explicit zero is valid; missing local prices are not mistaken for zero when comparing records.
- Download select now includes the existing `active` field. Boolean/0/1/true/false representations are normalized; absent status preserves an existing product's status, but quarantines new products. Invalid explicit status is rejected. Legacy schemas lacking `active` fail closed at fetch; no fallback query/default reactivates products.
- Without a common server revision or known shared baseline, every differing existing record is reported as a conflict and left unchanged, even with an apparently newer cloud timestamp. Valid new IDs can be added after review. No automatic reactivation, update, deletion or timestamp-based winner is chosen. Owner reconciliation remains necessary; this is containment, not a complete two-way sync protocol.
- Apply revalidates additions against current raw records and preserves an ID created/edited after preview. It rejects legacy overwrite plans, keeps unrelated malformed records/local metadata and does not write on no-op downloads. Catalog refresh touches only catalog storage, never historical sales, sale lines, unsynced sales or recovery records. Tests verify raw preservation. Residual limitation: localStorage read/write is not atomic against an actually simultaneous other-tab write; server transactions/locking remain a separate task.
- `CLOUD_WRITES_ENABLED=false`, application sync disabled and automatic replay unchanged. No actual user/business data, `.env.local`, Supabase connection, SQL, accounts, app start, deployment, commit or push was involved. Synthetic tests only use in-memory storage.
- Commands/results: `node --test --import ./tests/register.mjs tests/catalogSync.test.mjs tests/store.test.mjs` **30 passed / 0 failed**; `npm test` **54 passed / 0 failed**. Supabase variables were removed from child-process environments. Node module-type warnings and the intentional quota-failure diagnostic remain.
- Production-build verification: `npm run build` is run in a temporary copy of `pages`, `lib`, `components`, `styles`, `public`, package files and Next config, using the existing dependencies via a node_modules junction. No environment files are copied; Supabase variables are removed and telemetry disabled. Final production build **passed, exit 0**, with 8 pages generated. Non-fatal webpack dependency-snapshot cache warnings occurred in the isolated build. SHA-256 comparison confirmed the built application files match the repository; the temporary copy contained no environment files.
- `git diff --check` passed (pre-existing line-ending notices). Browser and real Supabase/RLS integration tests were not run and are not claimed. Server authorization, financial RLS/direct sale validation and production readiness remain blocked.
- Single best next task, awaiting approval: define and test an explicit opt-in isolated synthetic demo fixture/loading boundary without replacing existing storage/IDs, enabling cloud writes/replay or adding a demo authentication bypass. Real inventory remains later owner onboarding work.

## Phase 1: read-only audit and finalization handoff - 2026-10-27

- Read the instruction pack at `agent work/00_READ_ME_FIRST.md` (the directory uses a space), its Phase 1 prompt, current documentation, application/test sources and relevant SQL/chunk specifications.
- Created `AGENT_HANDOFF.md` with the actual feature classifications, routes/data flow, ranked defects, deployment prerequisites, demo/real separation, decisions and phased acceptance criteria. Only these two documentation files changed in this phase; no features or tests were implemented.
- Status correction: the earlier final-roadmap documents predate Supabase sign-in/UI roles, disabled sync, frozen IDs, CSV improvements and in-repo tests/backups. They must not be used as current implementation claims or as instructions to wait for “all synced.”
- Additional source-confirmed gaps: Phase B still permits staff-wide sales reads and direct unvalidated sale inserts; local sales are not cross-tab transactional; catalog download coerces null/blank prices to zero and does not preserve cloud archive state. No live database state was inspected.
- Verification in this phase: source/Git review and documentation diff checks only. No tests/build/app start, secret-file read, Supabase connection, SQL, account creation, deployment, commit or push. Previous 45/45 tests and successful build remain prior evidence, not new Phase 1 results. Current browser/RLS/integration acceptance is still missing.
- Next exact task, awaiting approval: Phase 2 synthetic catalog-download regression tests and fixes for invalid prices, archive state and stale-edit conflicts, with cloud mutations/replay kept disabled. Real business inventory remains a later owner onboarding gate.
- Readiness remains unchanged: isolated synthetic local testing only; test integration needs explicit baseline/security approval; production is NO-GO.


## Phase 4C — flexible pricing and discount foundation (2026-11-16)

- **Implemented safely:** nullable `regularPackPrice`, `minimumPackPrice`, `regularLoosePrice`, `minimumLoosePrice`, `authorizedDiscountPercent` and `authorizedDiscountAmount` fields. Existing `price` values and approved regular rates remain unchanged; no real minimums or costs were inserted.
- **Owner configuration:** Manage (already owner-only) validates and stores these optional limits. CSV keeps the original 11 columns first and appends pricing fields for compatibility.
- **Pricing engine:** `lib/pricing.js` calculates negotiated unit prices, fixed/percentage discounts, complete-pack/loose-piece discounts, deterministic bill-level allocation, below-minimum/below-cost warnings and owner-approval requirements. It preserves original prices and distinguishes discounts from payment shortfalls.
- **Not implemented:** trusted server sale, inventory deduction, credit ledger, returns, COGS/profit and cloud confirmation. Client-controlled role/approval remains non-authoritative by design.
- **Verification:** pricing tests **7/7**; full `npm test` **120/120**; isolated production build passed (Next 14.2.35, 8 static pages, 3 APIs); `git diff --check` passed. Non-fatal module-type and webpack snapshot warnings remain.
- **Next exact task:** owner approves discount limits/credit policy, then integrate pricing into the trusted atomic sale contract and inventory transaction. Cloud writes/replay remain disabled.

## Phase 4B — business approval and import preview (2026-11-16)

- **Status: owner-review preview complete; nothing imported or activated.** `catalog-review/PHASE_4B_APPROVAL_PREVIEW.csv` contains 121 grouped rows with deterministic review IDs/SKUs only. Existing POS IDs remain for manual matching; no historical record is overwritten.
- **Grouped counts:** Baby Diapers 72, Adult Diapers 3, Baby Care 5, Mother Care 5, Other Products 36. Pack types: Full 62, Economy/Small 6, Large 2, Half 1, Pants 4, unspecified 46.
- **Pricing handling:** source/online/shop/discounted/loose fields are distinct. 36 explicit single-price proposals and 33 lower-range candidates are shown for approval; 52 loose-piece rates are preserved. Costs, stock, barcode and units remain blank. No online price was silently used as POS price.
- **Safety:** no seed IDs, sales, snapshots, recovery data, demo data, Supabase data, SQL or runtime catalog code changed. Cloud writes and automatic replay remain disabled.
- **Verification:** Phase 4B/catalog tests **6/6**; full `npm test` **113/113**; `git diff --check` passed. Build not rerun because no runtime app code changed.
- **Next exact task:** owner reviews the CSV, approves identities/prices/units, then authorizes a separate import-apply preview. Inventory activation remains blocked pending stock/cost approvals.

## Phase 4A — business catalog and pricing reconciliation (2026-11-16)

- **Status: review artifact complete; catalog import/activation intentionally not started.** Authorized TazzBazar source files were read-only inspected. `catalog-review/PHASE_4A_CATALOG_REVIEW.json` is the single consolidated dataset: 121 traceable manifest records, 17 image/package matches and 14 online identity references.
- **Recovered:** diaper families, adult diaper products, NB/S/M/L/XL/XXL/XXXL and manufacturer-specific labels, Economy/Small, Large, Half, Pants and Full pack classifications, source pack quantities, explicit loose-piece rates, source pack prices, image references and source-page/conflict notes. Sports/furniture products were excluded.
- **Preservation:** no `seed-*` ID, existing product, historical sale, snapshot, recovery record, demo key, inventory value or cloud record was modified. No TazzBazar SKU became a POS ID. Online reference prices remain separate from physical-shop prices; no cost or stock was invented.
- **Validation:** `tests/catalogReview.test.mjs` verifies 121 records, 17 matches, 14 online references, null cost/opening stock/POS IDs, source traceability, category exclusion and unresolved approval fields.
- **Owner gate:** approve conflicting physical-shop prices, pack quantities, size/brand mappings, pack types, categories, missing loose rates, POS IDs/SKUs, costs, opening stock, units/conversions and image/copy reuse. The existing reconciliation report contains one consolidated unresolved table.
- **Next exact task:** owner reviews the JSON artifact; afterward prepare a separate stable-ID import preview. Do not import/activate products, run SQL, enable cloud writes/replay or modify historical records in this phase.

## Phase 3B — least-privilege and trusted-sale contract (2026-11-16)

- **Status: review proposal complete; implementation/database work intentionally not started.** `CHUNK_9_SECURE_SALES_PLAN.md` is the canonical consolidated audit and contract. It documents the cumulative local schema and migration sequence, legacy/Phase A/Phase B policy risks, current-versus-proposed permission matrix, trusted sale request, atomic inventory boundary, immutable snapshots, idempotency/replay handling, offline limits, migration order and rollback cautions.
- **Test-only additions:** `tests/contracts/trustedSale.reference.mjs` and `tests/trustedSaleContract.test.mjs`, synthetic pure contract model with 20 focused cases. They cannot prove live JWT, PostgreSQL transaction, locking or RLS behavior.
- **No SQL or runtime/database mutation:** no migration was authored/applied, no Supabase/live database was accessed, no cloud writes or automatic replay were enabled, and no business records were changed. Existing Phase 2A/2B/3A safeguards remain the baseline.
- **Release blockers:** deployed schema/ACL/RLS state is unknown; local legacy open policies, staff-wide sales reads and direct unvalidated sale inserts remain unsafe until an approved test-project baseline and trusted operation exist. Browser verification remains blocked by the unavailable browser host. Production remains **NO-GO**.
- **Next exact task (approval gate):** owner reviews the contract and permission/unit/price/offline decisions, then executes only the read-only baseline against an isolated test Supabase project. Do not create/apply migrations or enable cloud writes before that evidence.
- **Reference-data note:** with the later read-only authorization, the separate TazzBazar preparation files were inspected without modification. `diapers-product-data.json` contains 23 primary and 46 other draft entries; `diapers-matched-products.json` contains 17 reconciliation drafts; `diapers-ecommerce-ready.json` contains 14 entries, but only one is marked ready and the remainder require business/price/variant confirmation. No TazzBazar data, image, price or product record was copied or activated in Phase 3B; doing so belongs to the separately gated catalog-reconciliation phase.

## Latest implementation pass - 2026-10-27

This pass implemented application changes in the existing dirty working tree. Earlier uncommitted work was preserved; no commit, push, deployment, account creation, SQL execution or database connection was performed. Environment values were not printed. A local .env.local exists; Next build loaded it, but no running app/server was launched.

### Actually changed in this pass

- Cloud writes fail closed in the exported catalog, sales and staff mutation entry points. The application sync instance is disabled, automatic start/replay listeners were removed, checkout no longer uploads, and UI upload/staff mutation buttons are disabled. Existing pure catalog plans and injected mock-sync tests are retained, not certified for live use.
- Financial history and navigation are owner-only in the UI. Supabase sign-in already existed at the start of this pass; offline cached roles no longer grant access. Profile errors fail closed, logout invalidates in-flight profile responses, and local sign-out is attempted when remote logout fails. These UI changes do not secure localStorage or replace server authorization.
- Checkout rechecks numeric validity at the save boundary; null/blank prices, oversized arithmetic, inconsistent totals, underpayment and invalid lines cannot become new sales. Stable tab checkout IDs/drafts recover after refresh and recognize already saved receipts. The same ID returns the original sale. LocalStorage is not transactional: concurrent different-tab writes and confidential browser storage remain production blockers.
- Invalid new products or unknown archive IDs no longer invent records. Missing/malformed numeric fields remain unknown. Unclosed CSV quotes and duplicate headers report errors without producing updates. Existing stable seed IDs, archival behavior, CSV previews/backups and legacy-sales normalization were preserved and tested.
- Public category grouping tolerates object-prototype names; internal notes are omitted. Sales History refreshes on storage/focus changes. Pinch zoom is enabled. Service worker version advanced, excludes API/data requests and is registered only in production.
- README and .env.example replace obsolete default-password/auto-sync setup. Security migration README now explains the disabled-write gate and the staff-wide sales-read policy gap. Historical roadmap/progress narratives are marked as superseded snapshots.

### Files touched by this pass

`.env.example`, `README.md`, `PROJECT_IMPLEMENTATION.md`, `PROJECT_PROGRESS.md`, `supabase/chunk-4/README.md`; `components/Nav.js`; `lib/auth.js`, `lib/cart.js`, `lib/store.js`, `lib/supabase.js`, `lib/sync.js`, `lib/salesHistory.js`; `pages/_app.js`, `pages/_document.js`, `pages/index.js`, `pages/manage.js`, `pages/pos.js`, `pages/sales.js`, `pages/staff.js`; `public/sw.js`; `tests/auth.test.mjs`, `tests/cart.test.mjs`, `tests/store.test.mjs`, `tests/securitySafeguards.test.mjs` (new). Other dirty files predate this pass.

### Verification actually performed

- `npm test`: **45 passed, 0 failed**. Node emits module-type performance warnings; the quota-failure test intentionally exercises a logged storage exception. All data is synthetic, with in-memory storage and mocked network functions. No database-permission test was run.
- `npm run build`: **PASS, exit 0**, including the final post-cleanup build; 8 static pages generated. Next 14.2.35 compiled successfully and completed page optimization/build tracing. No separate lint script exists.
- `git diff --check`: passed; Git emitted line-ending conversion notices for pre-existing working files.
- Browser surface discovery returned no available browsers; requesting the in-app browser reported unavailable. **No interactive browser, responsive/mobile, authenticated end-to-end, phone/PWA or real Supabase tests were run.** Existing earlier browser reports below are historical evidence for earlier versions only.
- Read-only source review covered every cloud from/rpc call, automatic-start path, Phase B policy/privilege section, migration prerequisites and both rollback headers. SQL was not parser-checked or executed. The baseline has not been inspected against a real test database.

### Remaining gates / next actions

1. Owner exports cloud items/sales and each device's raw local backups/pending records. Keep copies private and reconcile identities and records before any import or upload.
2. In the separate test project, manually run only `supabase/chunk-4/00-capture-baseline.sql` first. Save all grids; verify project identity, schema, grants, policies, views/functions, owners and counts against `supabase/chunk-4/README.md`. Stop on mismatches. Do not run the legacy open schema against an unknown/nonempty project.
3. After baseline review and explicit manual approval, follow the existing Phase A, three Auth accounts (one owner/two staff), bootstrap, tests, Phase B and rollback drill procedure. Phase A retains open policies; Phase B currently still grants staff-wide sales reads and must be refined to approved operational access. Future cost fields need restricted reads. Rollback B restores potentially public access, so it cannot be used as a secure steady state.
4. Implement/verify server sessions and protected server data operations, atomic validated/idempotent checkout and optimistic catalog concurrency. Keep all cloud writes disabled until this and catalog reconciliation are complete. No automatic offline-sale confirmation or replay.
5. Test real owner/staff/public boundaries, token revocation, multiple devices/tabs, responsive navigation, PWA updates and data recovery in isolation. A successful build does not replace those tests.
6. Owner finalizes approved public catalog, selling units, conversions, costs, thresholds and opening counts. Stock deduction, receiving, returns, adjustments and inventory activation remain disabled pending separate approval.

**Readiness:** safe for isolated local testing with synthetic data and cloud variables blank; test-project integration is gated on baseline/security approval and is not yet certified; production is **NO-GO**. Staff pages intentionally fail closed without Supabase configuration. The requested server-enforced security and full end-to-end acceptance remain blocked, not complete.


# Crystal Shop POS — Progress & Agent Handover

The master checklist and roadmap are in [`PROJECT_IMPLEMENTATION.md`](PROJECT_IMPLEMENTATION.md).
This file records **what has actually been done and verified**. Update it at the end of every chunk.

---

## Current project state

- **Project:** Crystal Shop POS. An offline-first PWA for price lookup and point of sale.
- **Stack:** Next.js 14.2.35 (Pages Router), React 18.3.1, `@supabase/supabase-js` ^2.45.0 (optional), plain CSS, `localStorage`.
- **Git branch:** `main` (tracking `origin/main`). Last commit `199ae1f`.
  - Chunk 1, 2 and 3 work is **uncommitted** in the working tree. Nothing has been staged or committed by an agent.
- **Working tree at start of Chunk 3:** exactly the uncommitted Chunk 1–2 files (5 modified, 5 untracked). There were no other user changes.
- **Working tree at start of Chunk 2:** only Chunk 1's uncommitted docs. There were no other user changes.
  - Chunk 1: `IMPLEMENTATION_PLAN.md` modified; `PROJECT_IMPLEMENTATION.md` and `PROJECT_PROGRESS.md` new.
  - An empty untracked directory literally named `{pages,lib,public,styles,components}` is still in the repo root. It is harmless and has not been touched.
- **Dependencies installed locally:** yes, since the Chunk 2 verification on 2026-10-27.
  - The user approved `npm install`, which created `package-lock.json` (lockfileVersion 3). It is **uncommitted** for the user to review and commit.
  - Resolved versions: `next` 14.2.35, `react`/`react-dom` 18.3.1, `@supabase/supabase-js` **2.118.0** (the range is ^2.45.0), 37 packages in total.
  - `node_modules/` and `.next/` are git-ignored.
- **Build:** `npm run build` **passes** (see *Testing and verification*).
- **Features confirmed by code inspection:**
  - public search;
  - item add, edit and delete;
  - CSV export and import (with defects);
  - POS cart, quantity controls, total and change;
  - local sale logging with `dateISO`;
  - last receipt on the POS;
  - **Sales History page (Chunk 2)**;
  - client-side login and route guard;
  - Supabase push/pull and auto-sync code;
  - service worker and manifest.

  See `PROJECT_IMPLEMENTATION.md` §B.

---

## Completed chunks

| Chunk | Title | Status | Notes |
|---|---|---|---|
| 1 | Audit & documentation | ☑ Complete (2026-10-27) | Audit done. `PROJECT_IMPLEMENTATION.md` and `PROJECT_PROGRESS.md` created. Status note added to `IMPLEMENTATION_PLAN.md`. No application code was changed. |
| 2 | Sales History page | ☑ Complete (2026-10-27) | The page was implemented, then verified. The user approved a minimal null-safety fix in `lib/sync.js` and `markSalesSynced()` for defects 8 and 10. After it: the build passes, **83/83** headless-browser checks pass (the original 48 plus 35 regression checks), 37/37 sales-history logic checks pass, and 30/30 sync regression checks pass. |
| 3 | Inventory design (revision 2) | ☑ Design delivered and **approved by the owner** (2026-10-27; D1–D10 recorded) | Revision 2 replaces revision 1 after the owner confirmed requirements (3 devices with shared stock, blocked sales, costs, returns). `INVENTORY_DESIGN.md` rewritten; `PROJECT_IMPLEMENTATION.md` §C/§D/§E/§F revised, with security moved to Chunk 4. Documentation only. Nothing implemented. |

## Current chunk

### Final roadmap audit (requested "Chunk 12"; 2026-10-27; review only)
- **Roadmap discrepancy (reported):** roadmap row 12 is *Final integration & go-live*, which means **execution**. This review is **preparation** for row 12; row 12 itself is **Not Started**. No "Chunk 11" document exists.
- **Done:**
  - `FINAL_ROADMAP_AUDIT.md`: an evidence-based status for rows 1–12 and the safety/security blockers;
  - `FINAL_IMPLEMENTATION_AND_GO_LIVE_PLAN.md`: safe-now actions N1–N6, blocked work, phases P1–P9 with tests, backups and rollbacks, release gates R1–R8, the NO-GO checklist, and the 17-item acceptance checklist.
- **Verified status:**
  - rows 1–3 **Complete** (row 2 caveat: its tests aren't in the repo, and all code is uncommitted);
  - row 4 **Blocked** (prepared; test baseline not run);
  - row 5 **Blocked** (no exports; 0/88 decisions);
  - rows 6–12 **Not Started** (specifications only).
- **Not production-ready.** Inventory must not be activated.
- **Highest-priority blockers:**
  1. The test baseline hasn't been run.
  2. The public-visitor auto-sync and whole-catalog push are still in code (`pages/_app.js:12`, `lib/sync.js:68`).
  3. Unsynced device sales are unknown and can't be exported yet.
  4. No catalog or sales exports.
  5. 0/88 product decisions.
  6. Nothing committed beyond the initial commit.
- **Single safest next action:** N1, running the test-project baseline queries.

### Chunk 10 (requested): stock receiving, adjustments and audit trail, plan (2026-10-27; planning only)
- **Roadmap discrepancy (reported to the owner):** `PROJECT_IMPLEMENTATION.md` §C row 10 is *Returns & refunds*. The request described roadmap row 8 (receiving/adjustments) and part of row 11 (reports). The owner chose to proceed with the stock-operations plan, **mapped to rows 8 and 11**. The roadmap is unchanged; row 10 (returns) still has only the Chunk 7 §4.5 level of detail. The requested chunk numbers have drifted from the roadmap rows since Chunk 5: requested Chunks 5–10 were planning steps, and roadmap rows 4–12 are all unimplemented.
- **Status: ◐ the plan document is complete.** No live stock or business data changed. App not started; no database contacted. Gates G1–G9 open.
- **Done:** `CHUNK_10_STOCK_OPERATIONS_PLAN.md`:
  - readiness assessment;
  - permissions;
  - data additions: `balance_before`, reason enum, `counted_qty`, `corrects_movement_id`, source links, append-only triggers;
  - receiving, adjustment, count-correction and data-entry-correction flows;
  - retry and timeout behavior;
  - the audit model with 5 integrity invariants and an owner investigation workflow;
  - stock reports with cost restrictions;
  - 21 acceptance tests (K1–K21).
- **New decisions:** OD-7 (staff access to movement history and the inactive list, without costs), OD-8 (count-variance flag threshold).
- **Blockers (unchanged):** Chunk 4 not implemented or verified (test baseline not run); no catalog exports; 88/88 decisions unresolved; inventory database layer not written.

### Chunk 9: secure sales processing plan (2026-10-27; planning only)
- **Status: ◐ the plan document is complete.** No live sale, stock, price, product, schema or SQL was changed. App not started; no database contacted. Gates G1–G9 remain open.
- **Done:** `CHUNK_9_SECURE_SALES_PLAN.md`:
  - the current-flow audit with line references: the price is copied from the local catalog at add-to-cart (`pages/pos.js:31`); totals and change are computed in the browser with negative change allowed (`pages/pos.js:50-55`); the sale id and time are generated on the device, with an unverified write (`lib/store.js:172-181`); the receipt is shown before any upload; the upload upserts with anon (`lib/supabase.js:46-58`); history is local-only;
  - the `record_sale` contract and server steps; new id format `sale-<uuid>`;
  - client states and recovery; timeout matrix; the paper-slip procedure;
  - the legacy/v2/paper Sales History merge;
  - error sanitization; 19 acceptance tests S1–S19.
- **Refinement of the Chunk 7 plan (needs approval):** after an unconfirmed checkout, the **status check is automatic, but re-submission is operator-initiated only** ("Try again" / "Cancel sale"). Chunk 7 §4.10 proposed automatic retries.
- **New open decisions:** OD-5 (maximum paper-slip age for staff), OD-6 (slip price differs from the current price).
- **Blockers (unchanged):** Chunk 4 not implemented or verified; no catalog exports; 88/88 decisions unresolved; inventory database layer not written.

### Chunk 8: catalog reconciliation and migration preparation (2026-10-27): **BLOCKED**
- **Reconciliation was not possible.** No cloud or device catalog export has been provided (a name-only search of the repository and the Downloads folder found none), and there's no cloud sales export. The only evidence is the seed list, which isn't proof of the real catalog.
- **Not created:** `CHUNK_8_CANONICAL_CATALOG_PROPOSAL.csv`. There's no traceable source data, and a seed-only proposal would be guessing.
- **Done:** `CHUNK_8_CATALOG_RECONCILIATION_REPORT.md`. It contains the evidence inventory, the exact files needed, validation checks V1–V8 (counts, duplicate ids, id stability, price validation, duplicate candidates, historical-sale references, readiness flags, fingerprints), the future proposal CSV format with source references, and the owner approval and sign-off procedure. No migration SQL was generated.
- **New gap found:** the current app can't export device-local (unsynced) sales; only products can be exported. The historical-sale check can cover only cloud sales until Chunk 4 S8 ("Download pending sales / backup") exists.
- **Blockers:** the owner's cloud `items` and `sales` exports and the 3 device catalog exports (procedure §3–4, outside the repo, with the `working/` path shared); owner decisions (88/88 unresolved); Chunk 4 security before any import.

### Chunk 7: secure shared inventory, implementation plan (2026-10-27; planning only)
- **Status: ◐ the plan document is complete. Nothing is implemented, live or secured.** All gates G1–G9 are open.
- **Done:** `CHUNK_7_SECURE_INVENTORY_IMPLEMENTATION_PLAN.md`. It covers:
  - architecture (PostgreSQL authoritative; localStorage cache only);
  - role matrix (public / staff / owner);
  - enforcement layers;
  - the data model (existing ids and history preserved);
  - transaction flows for sale, paper-slip sale, receiving, return, adjustment, opening count, setup and reads, with a common lock/idempotency skeleton and named errors;
  - client retry and recovery;
  - migration gates G1–G9, unsynced-sales protection, backups, rollback layers R-1…R-5, validation checks;
  - 30 acceptance tests (T1–T30).
- **Refinements beyond the approved `INVENTORY_DESIGN.md`. They need owner approval before implementation, and the design doc isn't updated:**
  1. One `operations` table for idempotency across every mutating function (the design used per-table client ids);
  2. an `app_settings.inventory_live` switch (default off) as the go-live and emergency-stop mechanism (OD-2);
  3. an optional staff refund limit (OD-1);
  4. an `audit_events` table;
  5. a staff stock read via `get_stock_levels()` without cost fields.
- **Open decisions:** OD-1…OD-4 (plan §8), plus the per-product worksheet, exports and baseline results from earlier chunks.
- **Blockers (unchanged):** Chunk 4 not implemented or verified; catalog not reconciled; no product decisions; test baseline not run.

### Chunk 6: inventory readiness and safe migration preparation (2026-10-27; documentation only)
- **Status: ◐ the documentation deliverables are complete. Readiness is NOT achieved**: every gate G1–G8 in `CHUNK_6_CATALOG_RECONCILIATION.md` §7 is open.
- **State audit:**

  | Chunk | Complete | Incomplete |
  |---|---|---|
  | 4 | SQL prepared and statically audited (revision 2); app-side plan; baseline script reviewed as read-only | Baseline not run on test; Phase A/B not run; no test users; app auth and sync containment not implemented; no tests run; production untouched. **Not complete.** |
  | 5 | Seed audit (88 products) and foundation design | Live catalogs not exported or audited; no owner decisions; the roadmap row 5 implementation (frozen seed ids, server catalog, CSV fixes, legacy upload) not started. **Not complete.** |
- **Done in this chunk:**
  - `CHUNK_6_PRODUCT_DECISIONS.md`: all 88 seed products, every decision field `UNRESOLVED`. It flags 12 EST-PRICE, 4 PRICE-JUMP rows, 7 SAME-NAME pairs and 3 RELATED groups (G1 Rocket ×6, G2 Rahat ×3, G3 Johnson ×2). Generated read-only from a scratchpad copy of the seed list.
  - `CHUNK_6_CATALOG_RECONCILIATION.md`: export collection (cloud first; devices exported **offline** to avoid the auto-upload), backup and SHA-256 fingerprints, comparison categories R1–R8, report layout, and readiness gates G1–G8.
- **Design correction applied (authorized):** `INVENTORY_DESIGN.md` §5.2 now reads `base_unit text` **nullable, no default** (NULL = unverified), plus `unit_verified_by/at`. It previously read `not null default 'piece'`, which conflicted with D10. The source of truth is D10, recorded as approved in the same document's §6 and §15. `CHUNK_5_INVENTORY_FOUNDATION.md` §2.1 has a note updated to say the correction was applied. No other content changed.
- **Blockers:**
  1. Owner: product decisions (worksheet).
  2. Owner: cloud and 3 device exports (procedure §3).
  3. Owner: run the test baseline and share the results (G1).
  4. Chunk 4 implementation and verification (G2–G5).

### Chunk 5: inventory foundation and product audit (requested 2026-10-27; design and audit only)
- **Status: ◐ the documentation deliverables are complete, but the chunk is NOT closed.** It waits for owner decisions and the live-catalog exports.
  - Nothing was implemented.
  - No SQL was executed and no schema was changed.
  - No product, price, id or sale was changed.
  - The app wasn't started.
- **Order note:** the user requested this while **Chunk 4 is still preparation-only** (no SQL executed; baseline results not yet reviewed). This work is documentation only and enables nothing live. Live inventory and stock operations remain gated on a verified Chunk 4.
- **Scope vs roadmap:** this covers the product-audit and data-model part of roadmap row 5 (`PROJECT_IMPLEMENTATION.md` §C). The row's **implementation** items are **not started**: frozen seed ids, server-authoritative catalog, consolidation report, CSV import fixes, legacy-sales upload and backup download. See `CHUNK_5_INVENTORY_FOUNDATION.md` §6 (M1).
- **Deliverables:**
  - `CHUNK_5_PRODUCT_AUDIT.md`: all 88 seed products with their current data, issue codes and owner decisions;
  - `CHUNK_5_INVENTORY_FOUNDATION.md`: data model, readiness states, identity rules, public-list rule, CSV compatibility, migration M0–M4, test plan.
- **Key findings:**
  - **0/88** products have a verified selling unit, and **0** pack/carton conversions exist;
  - 12 prices are paper-sheet ranges;
  - 2 identical price-pattern breaks: Rocket S/M (`seed-31/32`) and Bona Papa S/M (`seed-53/54`), both Rs. 46 → 88;
  - 7 name+size pairs are separated only by `note`;
  - 3 possible name relationships (Rahat, Johnson, Rocket);
  - ids are unique but positional.
- **Correction found:** `INVENTORY_DESIGN.md` §5.2 proposes `items.base_unit … not null default 'piece'`, which would silently assume a unit (it conflicts with D10). `CHUNK_5_INVENTORY_FOUNDATION.md` §2.1 specifies **nullable, NULL = unverified**. **`INVENTORY_DESIGN.md` itself isn't updated yet** (this task allowed updating only this progress file); it's pending owner approval.
- **Blockers:**
  1. Owner decisions per product (audit §3, foundation §8).
  2. **The live catalogs aren't audited.** It needs the three device CSV exports (Manage → Export CSV) and a read-only cloud `items` export. Don't use "Sync ↓".
  3. Chunk 4 must be verified before any implementation step M1–M4.

### Chunk 4 (still preparation-only)

- **Chunk 4: Security foundation** (mandatory prerequisite for inventory).
- **Status: ◐ PREPARATION ONLY (2026-10-27). Awaiting owner review and explicit approval.** **No application code, schema, RLS policy, auth setting or database data was changed. No SQL was executed anywhere.**
  - **Test environment** (updates the check below):
    - the owner created a separate test project, with credentials in git-ignored `.env.local` under the names the app reads (values never printed);
    - the publishable key format (`sb_publishable_`) is recognized by the installed supabase-js 2.118.0 (source inspection);
    - **one read-only GET to `/auth/v1/health` returned HTTP 200 (GoTrue)**;
    - the owner confirmed the URL in the dashboard.

    This does **not** verify tables, permissions or app behavior. **The test project's tables and data are unverified** (run `supabase/chunk-4/00-capture-baseline.sql`).
  - **SQL method:** the owner runs reviewed files in the Dashboard SQL Editor (option a).
  - **Prepared files** (not executed):
    - `supabase/chunk-4/`: `README.md`, `00-capture-baseline.sql`, `phase-a.sql`, `phase-a-rollback.sql`, `phase-b.sql`, `phase-b-rollback.sql`, `bootstrap-staff.template.sql`, `tests/phase-a-checks.sql` (A-01…A-16) and `tests/phase-b-checks.sql` (B-01…B-35, 34 check groups);
    - `CHUNK_4_SECURITY_PLAN.md` (auth transition, sync containment S1–S10 with acceptance tests, recovery procedure, test matrix).
  - **Not syntax-checked:** no Postgres is available locally. The first test-project run is the syntax check, and each script is a single transaction.
  - **Independent static audit (2026-10-27), revision 2 of the SQL.** Fixed:
    - (critical) no machine-readable baseline, so the rollbacks assumed Supabase defaults → Phase A now captures privileges, policies and default privileges once into the private schema `chunk4_backup`, and both rollbacks restore from it;
    - (critical) incompatible pre-existing objects were silently accepted (`create … if not exists`) → Phase A now aborts on an unexpected staff table, columns, function names, table owner or forced RLS;
    - (high) the last-owner guard had a write-skew race and a TRUNCATE bypass → advisory lock plus a TRUNCATE trigger;
    - (high) Phase B checked only "3 active rows" → now at least 1 active owner and at least 2 active staff, all email-confirmed and not banned;
    - (high) Phase B ignored unexpected policies or views → it now aborts;
    - (medium) the tests couldn't prove the rollback → the final query verifies no test data persisted; tests added for self-escalation, direct staff writes, truncate, private backup and archive;
    - (low) baseline global-default label, extra baseline queries, explicit casts.

    Still **static only**. Details: final audit report (2026-10-27) and `supabase/chunk-4/README.md` → limitations.
  - **New finding (preflight):** `pages/_app.js` starts sync for **every visitor**, so a first-time public visitor can upload the 88 seed products over the cloud prices (`PROJECT_IMPLEMENTATION.md` §D risk 17). Sync containment is therefore **pulled into Chunk 4**.
- **Owner decisions D1–D10: APPROVED (2026-10-27)** and recorded in `INVENTORY_DESIGN.md` §15, which is updated to match. In particular:
  - D2 removes the transition mode, so uncounted products are unsellable;
  - D4 makes the opening cost optional, with missing costs flagged;
  - D6 adds explicit paper-slip reconciliation;
  - D10 adds the selling-unit audit in Appendix A, which flags all 88 seed products.

### Test environment check (D9), 2026-10-27 (first check, before the test project existed; superseded above)

| Check | Result |
|---|---|
| `.env*` files in the repo | Only `.env.example`. There is **no `.env.local`**, so no Supabase URL or key (test or production) is available locally. |
| Environment variables named like `SUPABASE`/`VERCEL`/`PG`/`DATABASE_URL` (names only) | None |
| Supabase CLI, `psql`, Vercel CLI | Not installed |
| `~/.supabase`, `%APPDATA%/supabase`, `.vercel/` (linked projects) | None |
| Docker | Installed, but the **daemon is not running**, so a local Supabase stack isn't possible right now |
| Git remote | `github.com/bakarkhani/crystal-shop-pos`. Nothing was pushed. |

**Conclusion:** no Supabase test project is available or reachable, and the **production Supabase state** (is it configured on Vercel, what data does it hold, is there a backup?) **can't be verified** from here.

### How production data and unsynced sales will be protected (plan; nothing executed)
1. **Production stays untouched** until every Chunk 4 change has passed on the **test project** (D9). Changes go in as reviewed SQL files, never ad-hoc edits.
2. **Before any production change:**
   - export the production `items` and `sales` tables (Supabase dashboard → Table editor → export CSV, or `pg_dump` via the CLI) and the current policies and schema;
   - check that the export opens;
   - record the date and who did it here.
3. **Unsynced sales on the three devices:**
   - today they live only in each device's `localStorage` until the anon-key sync uploads them;
   - **don't clear browser data, uninstall the PWA or use private mode**;
   - before the production RLS lockdown, each device must show **"Online · all synced"** in the status bar, or an authenticated, insert-only legacy upload must be deployed first (`INVENTORY_DESIGN.md` §4 item 10);
   - if a device shows **no** status bar, Supabase isn't configured in that build, so its sales exist **only on that device**. It needs the Chunk 5 backup/upload before any device change;
   - nothing on any device is deleted at any point.
4. **Secrets:**
   - test and production keys go only in git-ignored `.env.local` (covered by the existing `.env.*` rule) or in Vercel env vars, and are never pasted into chat or committed;
   - only the public URL/anon key may use `NEXT_PUBLIC_`;
   - any **test-project** service-role key, if used for automated tests, stays in a non-public variable used only by local Node test scripts. It never goes into the app bundle and is never the production key.
5. **Rollback for Chunk 4:** the policy and auth changes are scripted with a matching revert script, tested on the test project. Production gets them only after a verified export.

### What the owner needed to provide (items 1, 2a and the test project are now done; 3 and 4 still open)
1. **Create a separate free Supabase test project.**
   - Disable public sign-ups (Authentication → Providers/Settings).
   - Run the existing `supabase_schema.sql` there to mirror production.
   - Put its **URL and anon key** in a local `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Don't paste them into chat.
2. **Choose how SQL is applied to the test project:**
   - **(a)** the agent writes SQL files and the owner runs them in the dashboard SQL editor, then reports the output; or
   - **(b)** approve installing the Supabase CLI (a dev tool, e.g. via `npx supabase`) and put the test project's database connection string in `.env.local` as `SUPABASE_TEST_DB_URL`; or
   - **(c)** start Docker Desktop and approve a local Supabase stack (also needs the CLI).
3. **Create three test users** in the test project (owner, staff 1, staff 2), or allow automated tests to create them with the **test project's** service-role key in `.env.local` as `SUPABASE_TEST_SERVICE_ROLE_KEY`.
4. **Answer the production facts:**
   - Does the live site show the sync status bar under the header? That shows Supabase is configured.
   - Does each of the three devices show "Online · all synced"?
   - Who has access to the Vercel and Supabase dashboards?

### Chunk 3 revision 2 record (approved 2026-10-27)

- **Chunk 3: Inventory design, revision 2** (documentation only). Server-authoritative design for three devices.
- **Status:** ☑ design delivered, documents checked for consistency, and **approved by the owner on 2026-10-27** (D1–D10, `INVENTORY_DESIGN.md` §15). Nothing in the design is implemented.
- **Why revision 2:** the owner confirmed requirements R1–R14 (`INVENTORY_DESIGN.md` §1):
  - 3 devices with **shared** stock;
  - **blocked** sales when stock is short;
  - pieces, packs and cartons with per-product conversions;
  - per-product thresholds;
  - **purchase costs**;
  - opening count while closed;
  - **stable ids**;
  - **returns**.

  Revision 1 (a device-local ledger, offline sales, warn-only) can't meet R5 or R11, so it's superseded (§16 keeps the history).
- **Files inspected:**
  - docs: `PROJECT_IMPLEMENTATION.md`, `PROJECT_PROGRESS.md`, `INVENTORY_DESIGN.md` (rev 1), `IMPLEMENTATION_PLAN.md`;
  - code: `lib/store.js`, `lib/sync.js`, `lib/supabase.js`, `lib/auth.js`, `lib/seedData.js`, `pages/manage.js`, `pages/pos.js`, `pages/sales.js`;
  - schema: `supabase_schema.sql`.
  - Also checked: no `pages/api`, no `supabase/` folder, no migrations, no `vercel.json`, and only `.env.example` locally (no `.env.local`; values not read).
- **New findings from source:**
  - **There is no server code and Supabase Auth isn't used.** The only Supabase calls are `items` upsert/select and `sales` upsert, using the anon key.
  - **⚠ Critical existing issue:** `syncNow()` pushes each device's **entire local catalog** (last write wins) on load, on focus, when coming online, every 5 minutes and after each sale. With three devices, stale prices can overwrite another device's edits. This is documented, **not fixed** (out of scope). It's blocked by Chunk 4 RLS and removed in Chunk 5. *Interim advice: edit prices on one device only.*
- **Technical recommendations (proposed, not approved):**
  1. Keep Vercel and Next.js. **Supabase PostgreSQL is authoritative.** Stock-changing operations are **PostgreSQL functions** (`supabase.rpc`, one transaction each, authorized by `auth.uid()` against a `staff` table). Direct table writes are revoked. No separate server and no service-role key.
  2. **Move security to Chunk 4**, ahead of all inventory work, as a mandatory prerequisite. The roadmap is renumbered (see `PROJECT_IMPLEMENTATION.md` §C).
  3. Minimal model: `items` (+ `base_unit`, `active`), `item_units`, `stock_items` (authoritative balance; a row exists ⇔ tracked), `stock_movements` (audit in the same transaction), `stock_receipts`, `sales` (+ `kind`), `sale_lines`, `returns` / `return_lines`, `staff`.
  4. Integer base unit per product. Owner-verified pack/carton conversions are never invented. First release: receive in packs/cartons, sell in the base unit.
  5. Weighted average cost, with the sale-time cost stored on each sale line.
  6. `record_sale`: a client `sale_id` with a request hash (idempotent), row locks in `item_id` order, check-and-deduct in one transaction, a `qty_on_hand >= 0` constraint, named errors, and timeout/crash recovery through `get_sale_status`. **No offline confirmed sales.**
  7. Returns are linked to sale lines, with over-return blocked by locks and constraints. Only usable units are restocked, at the original line cost. Refunds are capped.
  8. Opening stock: per product, confirmed, once only, backup first, done in a closed-shop **go-live session** right after Chunks 4–9 are deployed.
  9. Identity: existing ids kept verbatim; seed ids frozen as literals; id-only CSV import with id-less rows skipped by default; soft delete; a consolidation report; legacy sales uploaded idempotently as `kind='legacy'`, never stock-affecting.
- **Owner decisions pending:** D1–D10 (roles, sales of untracked products, legacy returns, mandatory opening cost, public price list, outage fallback, refund method, return time limit, staging project, base unit per product). Facts to confirm: is production Supabase configured, does it hold data, and which devices hold unsynced sales.

### Chunk 3 revision 1 (superseded, kept for history)
- Revision 1 proposed a device-local append-only ledger, with sale deductions derived from `stockV`-marked lines, offline sales, negative stock allowed and a single device. Its open questions Q1–Q8 have been replaced by D1–D10.
- The findings from source verified in revision 1 (product identity, positional seed ids, CSV id behavior, field-dropping sync) are still valid and are carried into `INVENTORY_DESIGN.md` §2.

### Chunk 2 record (complete)

- **Chunk 2: Protected Sales History page using the existing sales records.**
- **Status:** ☑ **COMPLETE.** All Chunk 2 acceptance criteria pass, including "malformed records don't crash the page".
- **Verification history (2026-10-27):**
  1. The first attempt stopped before installing, because no lockfile existed in the repo or its history. The user then chose `npm install` and to keep the generated lockfile.
  2. `npm install` succeeded.
  3. `npm run build` succeeded.
  4. The headless-browser suite passed 48/48. It also showed that a `null` entry or `{}` in `crystal_sales` crashed every page with Nav (defects 8 and 10).
  5. The user approved a minimal null-safety fix (details below).
  6. After the fix, the build passes again, the browser suite passes 83/83 (48 original + 35 regression), and the Node suites pass 37/37 and 30/30. Chunk 2 was then marked ☑.

### Null-safety fix (closes Chunk 2; defects 8 and 10)
- **`lib/sync.js`:** a new private helper, `unsyncedSales()`.
  - It returns `null` if the stored collection isn't an array. Otherwise it returns the unsynced entries, skipping any that aren't objects (`null`, strings, numbers).
  - `pendingSalesCount()` uses it, returning 0 for a non-array collection.
  - `syncNow()` uses it. For a non-array collection it now returns `{ ok: false, reason: "Saved sales data is not a list of sales" }` and notifies `error` **before pushing anything**. Previously it threw `.filter is not a function` and was caught, so the outcome was also `ok: false`. The `finally` block still releases the `syncing` flag.
- **`lib/store.js` → `markSalesSynced()`:**
  - It returns without writing if the collection isn't an array or `getSalesReadError()` reports unreadable data, so it can never overwrite data it couldn't read.
  - It skips non-object entries when matching ids. Corrupted entries are kept in place, not deleted.
- **Unchanged behavior for valid data:** the same unsynced sales are pushed. Only successfully pushed ids are marked synced, and a failed push marks nothing. The item catalog is still pushed after the sales. Unparseable JSON still reads as `[]`.
- **Not changed:**
  - `addSale()`: defects 1 and 2 stay open;
  - `getSales()`/`read()`;
  - `lib/supabase.js`;
  - the sync triggers and the sale record format.

### Features implemented in Chunk 2
- **`/sales` page** (`pages/sales.js`):
  - wrapped in `RequireAuth`;
  - reads the existing `crystal_sales` records via `getSales()`, once on mount and again when auto-sync reports `done`, so the "synced" labels stay current;
  - **never writes to storage**.
- **Filters:**
  - All, Today, Yesterday, Pick a date (`<input type="date">`, defaults to today), and Date range (From/To). Either end of a range may be blank, which makes it open-ended. The end date is inclusive (the whole day).
  - All filtering uses **local** date keys (`YYYY-MM-DD` from the device clock).
  - Invalid inputs show a message: start after end, no date picked.
  - Sales with a missing or invalid `dateISO` appear only under All (and under a range with both ends blank), with a hint showing their count.
- **Summary** for the filtered set: revenue (sum of stored `total`), transactions, units (sum of stored line `qty`), average (revenue ÷ count, or 0 when empty), cash received, and change returned.
  - Negative stored change, which the POS can record when a customer pays short, counts as 0.
  - All numbers go through `toNumber()` and `formatRs()`, so `NaN`/`Infinity` never appear (a dash is shown instead).
- **Transaction list:**
  - newest first; undated sales go last in stored order;
  - each card shows date/time (local), sale id, item and unit counts, received, change and total;
  - tapping a card expands the receipt: each line's name, size, qty, unit price and line total, then total, cash received and change (negative change shows as "Rs. 0 (short Rs. X)"), sale id, and the synced/unsynced state when Supabase is configured.
  - Receipts use only the stored line snapshots, so changing a product's current name or price doesn't change history.
  - Empty state: "No sales recorded on this device yet" or "No sales match this filter".
- **Malformed records** (`null`, strings, arrays, missing or invalid `dateISO`/`lines`/`total`, string numbers, numeric ids) are normalized into a display-safe *copy* with a list of issues shown in the expanded card. The page doesn't crash.
  - A missing `total` falls back to the sum of the stored line totals, and the card says so.
- **Read errors:** the new read-only `getSalesReadError()` in `lib/store.js` detects when the data can't be parsed, isn't a list, or storage is blocked.
  - In those cases `/sales` shows an error card instead of an empty list, and warns that completing a new sale may overwrite the unreadable data (known defect 2).
- **Navigation:** a `Sales` link is added in `components/Nav.js` between POS and Manage, inside the existing logged-in branch. Other links are unchanged.
- **Offline:** `/sales` is added to the service worker `APP_SHELL`, and `CACHE_NAME` is bumped from `crystal-shop-v1` to `crystal-shop-v2`. The old cache is deleted on activate and re-fetched (existing behavior).
- **Styles:** added `.summary-grid`, `.summary-tile`, `.sale-summary`, `.sale-details` and `.amount`. Existing classes are reused: `card`, `item-name`, `item-meta`, `item-price`, `totals-row`, `btn`, `toolbar`, `form-grid`, `empty-state`, `hint`, `error-text`.
  - One `@media (max-width: 480px)` block makes the summary 2 columns and lets the header wrap. With five links for logged-in staff it would otherwise overflow narrow phones.

---

## Important findings

**Architecture and decisions**
- **Today:** everything runs client-side. There are no API routes or server code. `localStorage` is the source of truth, and Supabase is an optional mirror.
- **Proposed (Chunk 3 revision 2, not implemented):** Supabase PostgreSQL becomes authoritative for the catalog, stock, sales, receipts and returns. Stock-changing operations become PostgreSQL functions called with `supabase.rpc()` under Supabase Auth. `localStorage` becomes a cache only. See `INVENTORY_DESIGN.md` §3.
- All storage access goes through `lib/store.js`. New features should add functions there rather than touching `localStorage` directly.
- *(Chunk 2)* Display/aggregation logic that doesn't touch storage lives in pure modules (`lib/salesHistory.js`) so it can be tested under plain Node without dependencies. Follow this pattern for the inventory and report logic.
- Protected pages wrap their content in `<RequireAuth>` (see `pages/pos.js`, `pages/manage.js`, `pages/sales.js`) and render `<Nav title="…" />`.
- Hydration safety: pages read storage inside `useEffect`, never during render.
- New pages must be added to `APP_SHELL` in `public/sw.js`, with `CACHE_NAME` bumped.

**Storage keys** (do not rename. Real devices may already hold data under them):

| Key | Contents | Read/written by |
|---|---|---|
| `crystal_items` | Item array, seeded from `lib/seedData.js` (88 items) on first run | `getItems`, `saveItems`, `upsertItem`, `deleteItem` |
| `crystal_sales` | Sale array, **newest first** (`unshift`) | `getSales`, `addSale`, `markSalesSynced`; read-only by `getSalesReadError` and `/sales` |
| `crystal_session` | `{ user, expiresAt }`, 12 h | `lib/auth.js` |

**Sale record (unchanged by Chunk 2):** `{ id, dateISO, synced, lines[{itemId,name,size,qty,unitPrice,lineTotal}], total, amountReceived, change }`.
- `dateISO` is ISO-8601 UTC, and Sales History displays and filters it in local time.
- `amountReceived` can be `0` and `change` can be negative (defect 4).

**Known defects and limitations** (not fixed. Each is assigned to a chunk in `PROJECT_IMPLEMENTATION.md`; chunk numbers follow the **revision 2 roadmap**):
1. `addSale` reports success even when the `localStorage` write fails. *(tested in Chunk 1. Legacy local path: new sales move to the server in Chunk 9; the remainder is Chunk 12)*
2. If `crystal_sales` is corrupt, `getSales()` reads it as `[]`, and the next sale overwrites it. `/sales` now *detects and reports* this but doesn't prevent the overwrite. *(Chunk 9 retires the local path for new sales; the remainder is Chunk 12)*
3. CSV import breaks on newlines inside quoted fields, and header names aren't trimmed. *(tested; Chunk 5)*
4. A sale can be completed with blank or insufficient cash, which stores a negative change. `/sales` displays this as "short". *(Chunk 9: `record_sale` rejects insufficient cash)*
5. Item deletes never reach Supabase. Item push errors during auto-sync are ignored. *(Chunk 5: server-authoritative catalog, soft delete)*
6. Hydration mismatch in `Nav.js` on `/` for logged-in users. **Confirmed in the browser during Chunk 2 verification:** React production errors #418, #423 and #425 were thrown on `/`. The page still rendered, because React recovers by client-rendering. No errors occurred on `/sales`. *(Chunk 12)*
7. Open Supabase RLS policies and client-side auth. *(**Chunk 4**, the mandatory prerequisite before inventory)*
8. ☑ **FIXED (Chunk 2 null-safety fix; browser- and Node-verified).** Original description, kept for history: if `crystal_sales` holds **valid JSON that is not an array** (e.g. `{}` or `null`), `pendingSalesCount()` in `lib/sync.js` calls `.filter` on it and throws inside `Nav`'s effect. That would crash every page that renders `Nav`, including `/sales`. Unparseable JSON doesn't have this problem (it reads as `[]`). `/sales` itself handles the non-array case, but Nav can't be protected without changing `lib/sync.js`/`getSales()`. **Confirmed in the browser:** `{}` produced Next's "Application error: a client-side exception has occurred" with `.filter is not a function`. Now `{}`, `null`, `"text"` and `{"0":…}` all render `/sales` (with the "not a list" error card), `/pos`, `/manage` and `/` without crashing, and the stored value is left byte-identical. **Remaining, still open (Chunk 9 for new sales / Chunk 12 for legacy):** in that state `addSale()` throws when you complete a sale on `/pos`. The sale isn't saved and the click shows no message, though the page doesn't crash and the data isn't overwritten.
10. ☑ **FIXED (Chunk 2 null-safety fix; browser- and Node-verified).** Original description: a `null` (or `undefined`) **entry inside** the `crystal_sales` array crashes **every page that renders Nav**, including `/pos` and `/sales`, with "Application error" and `Cannot read properties of null (reading 'synced')`.
    - Cause: `getSales().filter((s) => !s.synced)` in `pendingSalesCount()` (`lib/sync.js:68`). The same pattern is in `syncNow()` (`lib/sync.js:39`), and `markSalesSynced()` (`lib/store.js`) reads `s.id`.
    - The app never writes `null` itself, so this needs corruption or manual editing. But when it happens, it locks staff out of the POS until storage is repaired.
    - `pages/sales.js` handles `null` correctly (Node-tested). The crash comes from `Nav`.
    - Now: with `null` and string entries present, all four pages render. `/sales` lists them as "Record is not a sale". The POS completes a new sale and keeps every existing record, including the corrupted ones. Sync pushes only the valid unsynced sales and leaves corrupted entries in place.
9. *(Chunk 2 limitations)* No pagination: all matching sales render at once, which may be slow after many thousands of sales. Sales are per-device (sales are never pulled from Supabase). The page doesn't live-update if a sale is made in another tab until the next auto-sync or a reload. `toLocaleString` formatting depends on the device locale.

11. **⚠ Critical, found in Chunk 3 revision 2 (not fixed: out of scope):** `syncNow()` (`lib/sync.js:68`) upserts each device's **entire local catalog** to Supabase on load, on focus, when coming online, every 5 minutes and after each sale, with last write winning. With three devices, a stale catalog on one device can silently overwrite price edits made on another, if production Supabase is configured. *(Blocked at the database by Chunk 4 RLS; the push is removed in Chunk 5. Interim: edit prices on one device only.)*

**Unresolved questions** (ask the shop owner or check the deployment. Don't assume):
- Is there a live deployment with Supabase configured, and what data does it hold? Has `supabase_schema.sql` been applied? *(First step of Chunk 4.)*
- Which of the three devices hold unsynced sales in `crystal_sales`? *(Before the Chunk 5 legacy upload.)*
- *(Resolved 2026-10-27: owner decisions D1–D10 approved, see `INVENTORY_DESIGN.md` §15.)*
- Is a Supabase **test** project available, and how will SQL be applied to it? *(Blocks Chunk 4. See "What the owner needs to provide".)*
- Owner verification of the selling unit for every product (D10; `INVENTORY_DESIGN.md` Appendix A).
- *(Answered by the owner in revision 2: 3 devices, shared stock, block when short, costs recorded, count while closed, per-product thresholds, packs/cartons, returns.)*

---

## Files changed

**Final roadmap audit (2026-10-27; review only)**: `FINAL_ROADMAP_AUDIT.md` and `FINAL_IMPLEMENTATION_AND_GO_LIVE_PLAN.md` **created**; `PROJECT_PROGRESS.md` **modified**. No existing document deleted or overwritten. No application code, SQL, database, product, price, sale, dependency or lockfile was changed. Nothing was committed or pushed.

**Chunk 10 (requested; 2026-10-27; planning only)**: `CHUNK_10_STOCK_OPERATIONS_PLAN.md` **created**; `PROJECT_PROGRESS.md` **modified**. No application code, SQL, database, product, price, id, sale, dependency or lockfile was changed. Nothing was committed or pushed.

**Chunk 9 (2026-10-27; planning only)**: `CHUNK_9_SECURE_SALES_PLAN.md` **created**; `PROJECT_PROGRESS.md` **modified**. No application code, SQL, database, product, price, id, sale, dependency or lockfile was changed. Nothing was committed or pushed.

**Chunk 8 (2026-10-27; blocked, documentation only)**: `CHUNK_8_CATALOG_RECONCILIATION_REPORT.md` **created**; `PROJECT_PROGRESS.md` **modified**. `CHUNK_8_CANONICAL_CATALOG_PROPOSAL.csv` was **not created** (no source exports). No application code, SQL, database, product, price, id, sale, dependency or lockfile was changed. Nothing was committed or pushed.

**Chunk 7 (2026-10-27; planning only)**

| File | Change |
|---|---|
| `CHUNK_7_SECURE_INVENTORY_IMPLEMENTATION_PLAN.md` | **Created.** |
| `PROJECT_PROGRESS.md` | **Modified.** This entry. |

No application code, SQL, schema, `.env*`, dependencies, lockfile, products, prices or sales were changed. No database was contacted. Nothing was committed or pushed.

**Chunk 6 (2026-10-27; documentation only)**

| File | Change |
|---|---|
| `CHUNK_6_PRODUCT_DECISIONS.md` | **Created.** |
| `CHUNK_6_CATALOG_RECONCILIATION.md` | **Created.** |
| `INVENTORY_DESIGN.md` | **Modified, one table cell** (§5.2 `items` row): the `base_unit` default `'piece'` was replaced by nullable/unverified. |
| `CHUNK_5_INVENTORY_FOUNDATION.md` | **Modified, one note** (§2.1): "pending update" was replaced by "corrected on 2026-10-27". |
| `PROJECT_PROGRESS.md` | **Modified.** This entry. |

No application code, SQL, schema, `.env*`, dependencies, lockfile, products, prices, ids or sales were changed. Nothing was committed or pushed.

**Chunk 5 (design and audit, 2026-10-27; documentation only)**

| File | Change |
|---|---|
| `CHUNK_5_PRODUCT_AUDIT.md` | **Created.** The 88-product table was generated by a read-only Node script on a scratchpad copy of `lib/seedData.js`. |
| `CHUNK_5_INVENTORY_FOUNDATION.md` | **Created.** |
| `PROJECT_PROGRESS.md` | **Modified.** This entry. |

No application code, SQL, schema, `.env*`, dependencies, lockfile, products, prices or sales were changed. Nothing was committed or pushed.

**Chunk 4 preparation (2026-10-27; SQL and docs only, nothing executed)**

| File | Change |
|---|---|
| `supabase/chunk-4/README.md` | **Created.** Execution order (test, then production), prerequisites, Phase B preconditions, rollback, review guide, limitations. |
| `supabase/chunk-4/00-capture-baseline.sql` | **Created.** Read-only state capture. |
| `supabase/chunk-4/phase-a.sql` / `phase-a-rollback.sql` | **Created.** |
| `supabase/chunk-4/phase-b.sql` / `phase-b-rollback.sql` | **Created.** |
| `supabase/chunk-4/bootstrap-staff.template.sql` | **Created.** Placeholders only, no real ids. |
| `supabase/chunk-4/tests/phase-a-checks.sql`, `tests/phase-b-checks.sql` | **Created.** Rollback-only checks. |
| `CHUNK_4_SECURITY_PLAN.md` | **Created.** App-side plan and acceptance tests. |
| `.env.example` | **Modified** in the previous step (owner-approved): the blank key placeholder was renamed back to `NEXT_PUBLIC_SUPABASE_ANON_KEY`. |
| `PROJECT_IMPLEMENTATION.md`, `PROJECT_PROGRESS.md` | **Modified.** Chunk 4 status, new risk 17, next task, test log. |

No application source, `supabase_schema.sql`, `.env.local`, dependencies, lockfile, Vercel settings or database were changed. Nothing was committed or pushed.

**Owner decisions + Chunk 4 attempt (2026-10-27; documentation only. Chunk 4 itself is blocked)**

| File | Change |
|---|---|
| `INVENTORY_DESIGN.md` | Status line; §4 (D1 roles, D5 view, D9 test project, new item 10 on the lockdown sequencing hazard); §5.2 (nullable `avg_cost`, `cost_correction` movement, `sales.kind` adds `paper` with `occurred_at` and `paper_ref`); §6 (D10); §7 (D4 unknown-cost rules, `set_item_cost`); §8.1 (D2 rejects uncounted products); §9 (optional cost, unit confirmation); §11 (D3, D7, D8); §12 (D1); §13 (D6 paper reconciliation; go-live deploy order and app-version check); §14 (test project); **§15 replaced with the approved decisions**; **new Appendix A** (D10 audit, 88 rows). |
| `PROJECT_IMPLEMENTATION.md` | Header note; §C row 3 (approved) and row 4 (**blocked**); gating rules; §D risks 13 (test project), 15 (lockdown hazard) and 16 (selling units); §F decisions; §E criterion 2 ☑. |
| `PROJECT_PROGRESS.md` | This file. |

**No application code, SQL, schema, RLS, auth configuration, dependencies, lockfile or data was changed. Nothing was run against any Supabase project. Nothing was committed or pushed.**

**Chunk 3 revision 2 (documentation only)**

| File | Change |
|---|---|
| `INVENTORY_DESIGN.md` | **Rewritten** as v2 (server-authoritative). It covers: owner requirements R1–R14; verified current system; architecture; the security prerequisite; data model; units; WAC costing; the atomic sale function (illustrative sketch, not applied); opening stock; receiving; returns; thresholds, reports and UI; internet behavior and go-live order; identity, CSV and legacy data; decisions D1–D10; the superseded v1 summary; acceptance criteria. |
| `PROJECT_IMPLEMENTATION.md` | **Modified.** Header note; §B 13b and storage-row chunk references renumbered; new audit rows for returns and costs/units; roles row updated; **§C roadmap rewritten** (12 chunks, security moved to 4, gating rules); **§D rewritten** (adds the critical catalog auto-push risk); **§F replaced** (v2 summary); **§E replaced** (12 criteria). |
| `PROJECT_PROGRESS.md` | **Modified.** This file. |

**Chunk 3 revision 1:** `INVENTORY_DESIGN.md` created (since rewritten); `PROJECT_IMPLEMENTATION.md` and `PROJECT_PROGRESS.md` updated.

No application code, `supabase_schema.sql`, migrations, RLS, functions, `localStorage` data, dependencies or lockfile were changed in either revision. No SQL was run. Nothing was committed or pushed.

**Chunk 2**

| File | Change |
|---|---|
| `pages/sales.js` | **Created.** The Sales History page. |
| `lib/salesHistory.js` | **Created.** Pure helpers: `normalizeSale`, `sortNewestFirst`, `getDateRange`, `filterSales`, `summarizeSales`, `formatRs`, `localDateKey`, `toNumber`, `parseSaleDate`. |
| `lib/store.js` | **Modified (additive only).** New read-only `getSalesReadError()`. Existing functions are unchanged. |
| `components/Nav.js` | **Modified.** One line: the `Sales` link in the logged-in branch. |
| `styles/globals.css` | **Modified (additive only).** Sales History classes plus one `max-width: 480px` media block. |
| `public/sw.js` | **Modified.** `/sales` added to `APP_SHELL`; `CACHE_NAME` set to `v2`. |
| `PROJECT_IMPLEMENTATION.md` | **Modified.** Audit rows 6b, 7, 8 and 12a; roadmap Chunk 2 status; risk 9; acceptance criterion 1. |
| `PROJECT_PROGRESS.md` | **Modified.** This file. |

**Chunk 2 verification (2026-10-27):**

| File | Change |
|---|---|
| `package-lock.json` | **Created** by `npm install`, as approved by the user. Uncommitted. |
| `PROJECT_PROGRESS.md`, `PROJECT_IMPLEMENTATION.md` | **Modified** with the verification results. |

No application code was changed during the first verification pass. Test scripts, the throwaway browser profile and screenshots live in the session scratchpad, outside the repo.

**Chunk 2 null-safety fix (2026-10-27, user-approved):**

| File | Change |
|---|---|
| `lib/sync.js` | **Modified.** New private `unsyncedSales()` helper; `pendingSalesCount()` and `syncNow()` use it; `syncNow()` returns early with a reason for a non-array collection. 17 lines added, 2 removed. |
| `lib/store.js` | **Modified.** `markSalesSynced()` now has an array/read-error guard and skips non-object entries (3 lines changed). |
| `PROJECT_PROGRESS.md`, `PROJECT_IMPLEMENTATION.md` | **Modified** with the results. |

**Chunk 1:** `PROJECT_IMPLEMENTATION.md` (created), `PROJECT_PROGRESS.md` (created), `IMPLEMENTATION_PLAN.md` (status note added at the top).

**Not changed in Chunk 2:**
- authentication (`lib/auth.js`, `pages/login.js`, `RequireAuth.js`);
- the sale record format and storage keys;
- the sync system's behavior for valid data. `lib/sync.js` received only the approved null-safety guards; `lib/supabase.js` was not changed;
- `supabase_schema.sql`, `pages/pos.js`, `pages/manage.js`, `pages/index.js`;
- `package.json`, `IMPLEMENTATION_PLAN.md` (in Chunk 2).

The only dependency install was the user-approved `npm install` (no new dependencies were added). No migration or destructive operation was performed.

---

## Next task

1. **Owner review** of `supabase/chunk-4/*` and `CHUNK_4_SECURITY_PLAN.md`, then explicit approval.
2. With approval, the **owner** runs, in the **test** project's SQL Editor: `00-capture-baseline.sql` (it shows whether the test project is empty), then `phase-a.sql`; creates 3 test users; runs the bootstrap template, then `tests/phase-a-checks.sql`. The owner reports the results without credentials or UIDs. The agent fixes any SQL error found.
3. Then the Chunk 4 **app** changes (auth + S1–S10), with local Node tests, the build and browser tests against the test project. That needs separate approval and test-only credentials set by the owner.
4. Then Phase B on the test project, the Phase B checks and the rollback drill. Production only with explicit go-ahead.
5. **Chunk 4: Security foundation** stays on the **test project first** (D9). Scope: `PROJECT_IMPLEMENTATION.md` §C row 4, `INVENTORY_DESIGN.md` §4, `supabase/chunk-4/README.md`, `CHUNK_4_SECURITY_PLAN.md`.
   - Re-check the test environment and the production state at the start, without printing secrets.
   - Production changes come only after the tests pass, a production export is verified, and every device is fully synced.
   - No inventory tables, stock UI or opening stock.

(Owner review of the design is **done**: D1–D10 were approved on 2026-10-27.)

(The earlier "Chunk 4: opening stock" next task is replaced. Opening stock is now Chunk 7, and the production count happens only in the go-live session.)

Before starting, the next agent must:
- read `INVENTORY_DESIGN.md`, `PROJECT_IMPLEMENTATION.md` and this file;
- inspect the current code and `git status`, without discarding any user changes;
- implement only the next chunk.

---

## Testing and verification

**Final roadmap audit (2026-10-27):** read-only checks only.
- Roadmap row 12 read.
- Document inventory (no Chunk 11 document).
- CSV search: no exports.
- Worksheet: still `UNRESOLVED`.
- No `tests/` folder.
- `git log`: only `199ae1f`; 23 uncommitted paths.
- Source checks: `initAutoSync()` at `pages/_app.js:12`; whole-catalog push at `lib/sync.js:68`; default hash at `lib/auth.js:13-14`.

No app, build, SQL or database was run.

**Chunk 10 (requested; 2026-10-27):** a roadmap check (`grep` of `PROJECT_IMPLEMENTATION.md` rows 8–11) found the discrepancy, and the owner decided how to proceed. A read-only check that `lib/` and `pages/` contain no stock-operation code. None of the K1–K21 tests can run yet. No app, build, SQL or database was run.

**Chunk 9 (2026-10-27):** a read-only `grep` and inspection of `pages/pos.js`, `lib/store.js`, `lib/sync.js`, `lib/supabase.js` and `lib/salesHistory.js` for the flow audit; `git status` unchanged. None of the S1–S19 tests can run yet (nothing implemented). No app, build, SQL or database was run.

**Chunk 8 (2026-10-27):** a name-only search for export files (`*.csv` in the repository; `crystal-shop-prices-*`, `device-[abc]-*`, `cloud-items-*` and `items_rows*` CSVs under Downloads to depth 3; `Documents/crystal-catalog-*`) found **none**. The worksheet still has every decision `UNRESOLVED`. No comparison, validation check, app, build, SQL or database was run.

**Chunk 7 (2026-10-27):** planning only.
- **Checks performed:** `git status` (unchanged since Chunk 6); confirmation that no owner decisions, exports or baseline results had arrived (worksheet still all `UNRESOLVED`; gates G1–G8 open); a consistency review of the plan against D1–D10, the Chunk 4 SQL and the Chunk 5/6 rules.
- **Not run:** any of the 30 acceptance tests (none can run before implementation), app, build, SQL, database.

**Chunk 6 (2026-10-27): checks actually performed**

| Check | Result |
|---|---|
| `git status` before starting | The same files as at the end of Chunk 5. There were no new user changes. |
| Read-only worksheet generation (a script file on a scratchpad copy of `lib/seedData.js`) | 88 rows. Flags: EST-PRICE 12, PRICE-JUMP 4, SAME-NAME 14 (7 pairs), RELATED G1 6 / G2 3 / G3 2. They match the Chunk 5 audit. The pair numbering was cross-checked against the reference table. |
| `grep` for `default 'piece'` after the correction | Only historical "previously read …" notes remain. |
| Procedure claims checked against the code | Export is a local Blob download; `/manage` is in the SW `APP_SHELL`; the current login is local (works offline); sync runs only while the app is open. These confirm the offline export method. |
| App, build, SQL, database | **Not run** (documentation-only chunk). |

**Chunk 5 (2026-10-27): checks actually performed**

| Check | Result |
|---|---|
| `git status` before starting | The same files as at the end of the Chunk 4 preparation. There were no new user changes. |
| Read-only Node audit on a **scratchpad copy** of `lib/seedData.js` (deterministic flags; no inference) | 88 products; unique ids; 0 non-integer, 0 zero and 0 missing prices. U2 14, U3 6, P1 12, P2 4, G1 4, D1 14 (7 pairs), D2 11, N1 7, N2 2, N3 59, N4 8, S1 2. |
| Spot-checks of the cited ids against the generated table | Hand-typed errors were caught and fixed before finishing: the P1 id list (72/77, not 73/76), the claim that range prices were stored as midpoints (Camera Pad stores the top of its range), and the O8 count (19, not 13). |
| Shell incident | One progress-file update command was quoted wrongly, so the shell tried to execute the backtick-quoted file names. Each attempt failed ("not a directory", "not found"); no command ran, and no file changed (verified by `git status`, timestamps and file listing). The entry was then added with the editor tool. |
| App, build, SQL, database | **Not run** (design-only chunk). |

**Chunk 4 preparation (2026-10-27): checks actually performed**

| Check | Result |
|---|---|
| Env audit (names and patterns only, values never printed) | `.env.local` present, git-ignored, never committed. It has the URL and an `sb_publishable_` key under the names `lib/supabase.js` reads. No secret or service-role key. `.env.example` placeholders are blank; the key name was corrected to `NEXT_PUBLIC_SUPABASE_ANON_KEY` with owner approval. |
| supabase-js 2.118.0 source inspection | It recognizes `sb_publishable_` and `sb_secret_` keys (`isNewApiKey`). |
| One read-only GET `/auth/v1/health` on the **test** project (URL confirmed by the owner first) | **HTTP 200, GoTrue.** Reachability only. No tables, permissions or app behavior verified. |
| SQL static review (by reading, plus a grep for destructive statements) | No `drop table`, `truncate`, `delete` or `update` of business rows in the migration and rollback files. The only `drop table` is a **commented-out** staff-table drop in `phase-a-rollback.sql`. Every test ID referenced in the plan exists in the test files. Self-review fixes: the global PUBLIC execute revoke, and a `::text` cast in a verification query. |
| **SQL execution or syntax check** | **NOT run.** No database access by design; no local Postgres. |
| **Auth/authorization boundary tests** | **NOT run.** Prepared as `tests/phase-a-checks.sql` and `tests/phase-b-checks.sql`, which need the owner to run them in the test project. |
| App start, sync, build | **NOT run.** The app wasn't started (its sync would write to the test project). |

**Owner decisions + Chunk 4 attempt (2026-10-27): checks actually performed** (all read-only)

| Check | Result |
|---|---|
| `git status --porcelain` before starting | The same 6 modified + 6 untracked files as at the end of Chunk 3. There were no new user changes. |
| Test-environment discovery (see *Current chunk*) | No test project, no credentials, no CLI or `psql`, no linked project, Docker daemon not running. **Chunk 4 was stopped before any change.** |
| D10 audit: a Node script on a **scratchpad copy** of `lib/seedData.js` | 88 products (Diapers 59, Skincare 8, Feeding 4, Pads 5, Tissue 9, Misc 3). 0 state a selling unit. 6 state pack contents in the name. 12 have prices flagged "verify". Diaper prices are Rs. 30–96. The table was written to `INVENTORY_DESIGN.md` Appendix A. |
| Final `git status`, diff stat, timestamps, secret scan | See the final report. Only the three docs changed. |

**Authentication and authorization boundary tests were NOT run**, because there is no test environment and no new auth code exists. None are claimed.

**Chunk 3 revision 2: verification actually performed** (read-only; documentation only)

| Check | Result |
|---|---|
| `git status --porcelain` before starting | The same 6 modified + 6 untracked files as at the end of revision 1. There were no new user changes. |
| Inspection of `pages/`, `lib/`, `supabase_schema.sql`; `ls` for `pages/api`, `supabase/`, `migrations/`, `vercel.json`, `.env*`; `grep` for `supabase.from/rpc/auth` and `process.env` | No API routes, no migrations folder, no `vercel.json`. Only `.env.example` exists locally (values not read). Supabase is used only for `items` upsert/select and `sales` upsert. No Supabase Auth. Env vars are only `NEXT_PUBLIC_ADMIN_USER`, `NEXT_PUBLIC_ADMIN_PASS_HASH`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. `lib/sync.js:68` pushes the whole catalog on every sync. |
| Consistency review across the three documents | Same architecture, model, units, costing, atomic-sale rules, security-first roadmap (Chunk 4), go-live gating and decision list D1–D10. Old chunk references in §B and in the defect list were renumbered. |
| Final `git status` / `git diff --stat` and file timestamps | Only `INVENTORY_DESIGN.md`, `PROJECT_IMPLEMENTATION.md` and `PROJECT_PROGRESS.md` were touched (see the final report). Application files are unchanged since the Chunk 2 fix. |
| Secret scan of the docs | Clean. |

The design is not implemented, so there is no build, browser or SQL test. The SQL in the design is an illustrative sketch and was not run anywhere.

**Chunk 3 revision 1: verification actually performed** (read-only; no app was run or built; nothing in the repo or `localStorage` was modified)

| Check | Result |
|---|---|
| `git status --porcelain` before starting | The 5 modified + 5 untracked files from Chunks 1–2 only. |
| Source inspection and `grep` of every id-generation and sync-mapping site (`lib/store.js:53,110,175`, `lib/seedData.js:11,125,137`, `lib/supabase.js`, `pages/pos.js`, `pages/manage.js`) | The facts were recorded in `INVENTORY_DESIGN.md` §1 (revision 1); in revision 2 they are in §2. |
| Node script on **copies** of `lib/seedData.js` + `lib/store.js` in the scratchpad (in-memory `localStorage`) | 88 seed items, `seed-1`…`seed-88`. A second `buildSeedItems()` yields `seed-89`…`seed-176`. 10 duplicate-name groups, 7 duplicate name+size pairs, 0 duplicate name+size+note. All prices are integers. A CSV without an id column, imported twice, gives different `local-…` ids each time. CSV round-trip keeps ids. New items get `local-<ms>-<rand>`. |
| Final `git status` / `git diff --stat` | Only `INVENTORY_DESIGN.md` (new), `PROJECT_IMPLEMENTATION.md` and `PROJECT_PROGRESS.md` changed in Chunk 3. Application files have the same diff as at the end of Chunk 2. |
| Secret scan of the docs (default hash, password, JWT prefix) | Clean. |

Nothing in the design is implemented, so there is no build or browser test for Chunk 3.

**Chunk 2: commands actually executed**

| Command / check | Result |
|---|---|
| `git branch --show-current`, `git status --porcelain`, `git diff --stat` (before editing) | `main`. Only Chunk 1's three doc files were changed or untracked, so there were no other user changes. |
| `ls node_modules` | Absent, so **`npm run build` was NOT run**. Exact reason: dependencies aren't installed and there's no lockfile. Installing was out of scope for this chunk without approval. |
| Syntax/JSX check with the esbuild 0.28.1 binary bundled in the globally installed `wrangler` package (transform only, output discarded) on `pages/sales.js`, `components/Nav.js`, `lib/store.js`, `lib/salesHistory.js`, `public/sw.js` | All 5 parse cleanly. This is **not** a substitute for `next build`: there was no import resolution, type check or page render. |
| Node script (in a temp scratch directory) running **copies** of `lib/salesHistory.js` and `lib/store.js` against an in-memory `localStorage` shim with synthetic sales, never the user's real storage | **37/37 PASS** in each of UTC, `America/New_York` (DST, −4), `Asia/Karachi` (+5), `Pacific/Kiritimati` (+14) and `America/St_Johns` (−2:30). See the coverage list below. |

The Node checks covered:
- newest-first sort; All, Today and Yesterday, including the 00:00 and 23:59 boundaries;
- a selected date, with and without matching sales;
- an inclusive end date; open-ended ranges; start after end; blank or invalid date inputs;
- Yesterday across a month boundary, a year boundary and a DST-change day;
- summary figures for a known set (65 / 2 / 5 / 32.5 / 50 / 20, with negative change ignored);
- an empty summary that is all finite zeros, and `formatRs` on `NaN`/`Infinity`/float rounding;
- 8 malformed record shapes: no throw, no mutation, issues flagged, total fallback, string numbers, numeric `dateISO`/id;
- unique React keys; undated records sorted last and excluded from date filters;
- `getSalesReadError` for a missing key, `[]`, a valid array, unparseable JSON, `{}`, `null`, a string, and blocked storage, without ever modifying storage.

**Chunk 2 verification (2026-10-27), commands actually executed**

| Command / check | Result |
|---|---|
| Lockfile check (`package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lock(b)`, plus `git log` for them) | None found. Stopped and asked the user, who chose `npm install` and to keep the lockfile. |
| `npm install --no-audit --no-fund` | Exit 0, "added 37 packages". `npm ls`: next 14.2.35, react 18.3.1, react-dom 18.3.1, @supabase/supabase-js 2.118.0. No global packages installed. (`npm audit` was not run.) |
| `npm run build` (Next.js 14.2.35, telemetry disabled) | **Exit 0.** "Compiled successfully". 7 static pages generated; `/sales` is 4.32 kB (153 kB first load). No build warnings were printed. The "Linting and checking validity of types" step ran without output; there is no ESLint config or TypeScript in the project. |
| Headless **Microsoft Edge** (`--headless=new`, throwaway `--user-data-dir` in the scratchpad) driven over the Chrome DevTools Protocol from a Node 24 script (built-in `WebSocket`, no packages), against `next start -p 3100` on the production build | **48/48 PASS** (details below). The user's real browser profile and storage were never touched. All sales data was synthetic and written only to the throwaway profile. |

What the browser checks covered:
- **Auth:**
  - logged out, `/sales` redirects to `/login` and no sales content renders;
  - logging in through the real form lands on `/pos`;
  - the staff nav reads exactly `Search,POS,Sales,Manage,Logout`, and clicking Sales opens `/sales`;
  - Logout goes to `/login`, and `/sales` redirects again afterwards.
- **Empty state:** "No sales recorded on this device yet". All six tiles are zero (`Rs. 0 | 0 | 0 | Rs. 0 | Rs. 0 | Rs. 0`), with no NaN or Infinity.
- **Filters and summary**, using 6 synthetic sales (today 00:01, today now, yesterday 23:59 short-paid, 2 days ago with total missing, 5 days ago, invalid date):

  | Filter | Revenue \| sales \| units \| average \| received \| change |
  |---|---|
  | All | `Rs. 366 \| 6 \| 12 \| Rs. 61 \| Rs. 415 \| Rs. 59` |
  | Today (00:01 included) | `Rs. 220 \| 2 \| 6 \| Rs. 110 \| Rs. 220 \| Rs. 0` |
  | Yesterday (23:59 included) | `Rs. 50 \| 1 \| 1 \| Rs. 50 \| Rs. 40 \| Rs. 0` |
  | Pick a date (defaults to today, set to 5 days ago) | `Rs. 51 \| 1 \| 2 \| Rs. 51 \| Rs. 100 \| Rs. 49` |
  | Range 5 days ago → yesterday (inclusive) | `Rs. 141 \| 3 \| 5 \| Rs. 47 \| Rs. 190 \| Rs. 59` |

  - The range with no dates shows a prompt. Start after end shows an error and "0 sales" / "No sales match this filter".
  - The undated-sale hint appears on the date filters.
  - Ordering is newest first, with the undated sale last.
- **Receipts:**
  - cards start collapsed;
  - expanding shows the saved lines (`Care Baby (S) × 1 @ Rs. 70`, `Tissue Box × 3 @ Rs. 10`), total, cash received, change and sale ID, with `aria-expanded` set; collapsing hides them;
  - the stored historical price is shown (Molfix M @ Rs. 60, while the catalog has 56);
  - a short payment shows "Rs. 0 (short Rs. 10)";
  - the missing total is summed from the lines and flagged;
  - the invalid date shows "Unknown date" plus the issue;
  - no NaN or Infinity with damaged records;
  - **the page did not modify `crystal_sales`** (the raw string is identical after all interactions).
- **Mobile (360×740, mobile emulation):**
  - `scrollWidth == innerWidth` (no horizontal overflow) on `/sales`, both collapsed and with all cards expanded plus the range inputs open;
  - the header wraps to 75 px tall, with the nav's right edge at 246 px;
  - no overflow on `/pos`, `/manage` or `/` either;
  - the screenshots were reviewed visually.
- **Damaged storage:**
  - unparseable `crystal_sales` shows the error card (not the empty state), and the data is left byte-identical;
  - `{}` (non-array) **crashes the app** (defect 8, confirmed);
  - a `null` entry inside the array **crashes `/sales` and `/pos`** (defect 10, new).

  These two were recorded as observations, not passes.
- **Console:**
  - no console errors on `/sales` with valid data;
  - on `/` while logged in, React hydration errors #418, #423 and #425 (defect 6, confirmed).
- **Offline:**
  - the service worker is active, the only cache is `crystal-shop-v2`, and it contains `/sales`;
  - after **stopping the Next server**, reloading `/sales` still rendered all 6 sales, and the Today filter still produced the correct summary.

Test-script fixes during the run (test bugs, not app bugs):
- an ordering selector was corrected;
- heading text checks were made case-insensitive, because `.section-title` uses `text-transform: uppercase`;
- leftover headless-Edge helper processes, identified by their scratchpad profile path only, were stopped between runs.

**Chunk 2 null-safety fix: commands actually executed**

| Command / check | Result |
|---|---|
| New Node regression suite: copies of `lib/sync.js` + `lib/store.js` in the scratchpad, with a **stub** `supabase` module that records pushes (no real Supabase) and an in-memory `localStorage` | **30/30 PASS** (on the second run; see the note below). |
| Re-run of the Chunk 2 sales-history Node suite against the updated `lib/store.js` | 37/37 PASS. |
| `npm run build` | **Exit 0**, 7 static pages; `/sales` still 4.32 kB. |
| Headless-Edge suite (same harness as before) | **83/83 PASS**: all 48 original checks plus 35 regression checks. The original *observations* of the `{}` and `null` crashes are now real assertions. |
| `git diff` review of `lib/sync.js` and `lib/store.js` | Only the guards described above. |

What the 30 sync regression checks covered:
- **`null`/string/number entries mixed into a valid array:** `pendingSalesCount` counts only the valid unsynced records. `syncNow` pushes only those (`["a","c"]`) and marks only them synced. Corrupted entries are preserved in place and valid records are otherwise unchanged.
- **A failed push:** `ok:false`, with storage byte-identical, so nothing is falsely marked synced.
- **Malformed collections** `{}`, `null`, `"text"`, `7` and `{"0":{…}}`:
  - `pendingSalesCount` returns 0;
  - `syncNow` returns `ok:false` with a reason and pushes nothing;
  - `markSalesSynced` doesn't throw;
  - storage stays byte-identical.
- **Unparseable JSON:** `syncNow` behaves as before (reads as `[]`, so ok with nothing pushed). `markSalesSynced` no longer overwrites it with `[]`.
- **The `syncing` flag** is released after the early return. A malformed collection notifies `syncing,error`, not `done`.
- **Valid data:** the same push, mark-synced and item-push behavior as before.

The first run of the sync suite failed 1 check: `markSalesSynced` overwrote unparseable JSON with `[]`. No current caller can reach this, because `syncNow` only calls it after pushing at least one sale, and unparseable data has none. The `getSalesReadError()` guard was added anyway, and the second run passed 30/30.

What the 35 browser regression checks covered:
- for each of `{}`, `null`, `"text"` and `{"0":{"id":"x"}}`: `/sales`, `/pos`, `/manage` and `/` render with no "Application error" and no crash exceptions; `/sales` shows the "not a list of sales" error card; the stored value stays byte-identical;
- `null` and `"junk"` entries added to the 6 synthetic sales:
  - all four pages render;
  - `/sales` lists 8 records with the summary `Rs. 366 | 8 | 12 | Rs. 45.75 | Rs. 415 | Rs. 59`, showing both corrupted entries as "Record is not a sale" and leaving storage byte-identical;
  - **the POS completes a real sale** through the UI (search, add, cash received, Complete Sale). The status says "Sale recorded", the new sale is unshifted with `synced:false`, and all 8 previous entries, including the corrupted ones, are preserved exactly;
  - the new sale appears on `/sales` (9 records).

Hydration errors #418, #423 and #425 on `/` (defect 6, still open) were filtered out of the crash check. They are still reported as a NOTE.

**Still not tested:**
- `next dev`;
- a real phone or PWA installation;
- iOS Safari;
- Supabase sync and the "synced" labels (no project configured);
- a sale made in another tab while `/sales` is open.

There is still no automated test suite in the repository. The scratch test scripts are not committed.

**Chunk 1** (summary): git checks, JSON validity of the manifest and `package.json`, a code grep, and a Node test of a `lib/store.js` copy that confirmed defects 1–3 above. No build was run.

---

## Handover instructions

1. **Read first:** `PROJECT_PROGRESS.md` (this file), then `PROJECT_IMPLEMENTATION.md`. Use `IMPLEMENTATION_PLAN.md` for the original v1 design context.
2. **Must remain unchanged unless the active chunk explicitly says otherwise:**
   - the storage keys `crystal_items`, `crystal_sales` and `crystal_session`;
   - the existing item and sale record shapes, which must stay backward compatible;
   - the Supabase table and column names;
   - the public (no-login) status of `/`;
   - local-only mode keeping working when the Supabase env vars are absent;
   - `/sales` staying read-only.
3. **Verify before proceeding:**
   - `git status`, to see whether the user changed or committed anything since this chunk;
   - that Chunk 2's build/browser verification has been done (or do it first, with approval);
   - that the code still matches the audit for anything your chunk touches.
4. **Do not** install dependencies, run migrations, write to a real Supabase project, or print `.env*` values unless the chunk requires it and the user approves.
5. **When finishing a chunk:**
   - update the roadmap status in `PROJECT_IMPLEMENTATION.md` §C (and §B rows if a status changed);
   - add a row to *Completed chunks* here;
   - replace *Current chunk*, *Files changed*, *Next task* and *Testing and verification* with what was **actually** done and run.
## Phase 7C completion — suppliers and purchase accounting (2026-11-16)

Implemented Demo Mode supplier records, archive-safe history, draft/finalized purchase invoices, acquisition-cost receiving through the existing inventory/costing/movement modules, owner-authorized supplier credit with mandatory due dates, installment payments, payment-status tracking, and cash-register linkage. Drafts do not mutate stock; later payments do not receive inventory again. Customer credit remains disabled and cloud/replay paths remain disabled.

Verification: `node --test --import ./tests/register.mjs tests/purchases.test.mjs` 4/4; `npm test` 156/156; `npm run build` exit 0 with 13 static pages and 3 API routes; `git diff --check` completed with only existing CRLF warnings. No live services, SQL, migrations, business records or credentials were accessed.

Remaining limitations: Demo-only synthetic authorization; no cross-tab localStorage transactions; compact purchase UI currently submits one line at a time despite model-level multi-line support; supplier returns, correction/audit workflows and production trusted purchase transactions remain deferred. Invoice-level supplier discount/charge cost allocation needs explicit implementation before production accounting. Production remains NO-GO.
## Phase 8A completion — database architecture and security preparation (2026-11-16)

Prepared additive PostgreSQL artifacts under `supabase/phase-8a/`: domain schema, least-privilege grants/RLS, and read-only verification queries. Coverage includes variants, inventory/movements, costing, idempotency, suppliers, purchase invoices/payments and audit events. Legacy open item/sale policies are explicitly removed in the prepared security migration; direct client mutations remain denied. Public price-list access remains through the existing reviewed function.

Application regression verification: `npm test` **156/156 passed**; `git diff --check` completed with existing line-ending warnings. Migration execution status: **not executed**. No live Supabase access, SQL execution, business-data access, cloud writes, replay, commit or deployment occurred.

Remaining gates: disposable database baseline capture, SQL parser/execution checks, RLS/grant/function-ACL tests, trusted transactional operations and concurrency tests. Production remains NO-GO.
## Phase 8B.1 status — blocked by missing disposable database (2026-11-17)

Local inspection found Docker CLI 29.4.3 but no running Docker daemon; Supabase CLI, PostgreSQL client utilities and local database containers are unavailable. No remote or live Supabase target was contacted, and no credentials or `.env.local` values were read. SQL execution is therefore blocked under the safety gate.

Added `supabase/phase-8a/004_domain_completion.sql` to cover missing pricing, sale/return, expense, register and legacy-mapping structures. The prepared order is `001` → `004` → `002` → `003`. Synthetic database fixtures and RLS/constraint tests remain unexecuted.

Application regression: `npm test` **156/156 passed**; `npm run build` **passed** (13 static pages, 3 APIs); `git diff --check` completed with existing line-ending warnings. Phase 8B.1 is **blocked, not complete** until a disposable local database is available and migration/security tests execute successfully.
## Phase 8B.1 resume status — sandbox permission boundary (2026-11-17)

The host reports Docker Desktop/Engine available, but this execution context cannot read Docker config/context metadata or access the Docker named pipe (`Access is denied`). `docker version` shows the CLI but cannot contact the daemon; `docker ps` fails similarly. `npx --yes supabase --version` did not complete in the restricted context. No local stack, migration or database test was run.

Phase 8B.1 remains blocked rather than verified. Run the documented commands in a terminal with access to the host Docker context (`desktop-linux`) and local Supabase CLI, then execute `001` → `004` → `002` → `003` plus synthetic RLS/constraint tests. Do not use a remote project.
## Phase 8B.1 host-terminal fallback (2026-11-17)

The platform rejected an elevated Docker request because sandbox approval is disabled. Added `scripts/phase8b1-local-verify.ps1` as the required manual fallback. Run it from ordinary Windows PowerShell with Docker Desktop's `desktop-linux` context. It creates a uniquely named disposable Supabase project, synthetic legacy fixtures, executes migrations `001` → `004` → `002`, runs local verification queries, records a report in `%TEMP%`, and stops only its own stack.

No database verification has been claimed from this sandbox. Production remains NO-GO until the script completes successfully and its report is reviewed.

## Phase 8B.2 isolated trusted transaction foundation (2026-11-17)

Added `lib/trustedTransactions.js`, a pure non-persistent contract for synthetic testing. It models server-authoritative inventory operations and atomic checkout transitions without browser storage, Supabase access or operational writes. It enforces active staff/owner identity, server timestamps, business provenance, explicit units and quantities, nonnegative stock, verified pack sizes, authoritative prices, discount authorization, register-session checks, underpayment rejection, deterministic lock ordering, immutable sale/cost snapshots, append-only movements/audit records, and retry/conflicting-operation behavior.

Added `tests/trustedTransactions.test.mjs` and `supabase/testing/PHASE8B2_TRANSACTION_TEST_PLAN.md`. These tests are synthetic application contracts only; PostgreSQL row locks, RLS, grants, function ACLs, rollback, idempotency and concurrency remain unexecuted. `trustedTransactionTestBoundary` explicitly reports `writesEnabled: false` and `databaseVerified: false`; POS and inventory screens remain disconnected.

Phase 8B.1 remains **DEFERRED — REQUIRED DATABASE VERIFICATION BEFORE INTEGRATION AND PRODUCTION**. Isolated Phase 8B.2 development may continue, but operational database writes and production integration remain disabled.

## Phase 8C.1 isolated trusted returns and refunds (2026-11-17)

Added `lib/trustedReturns.js`, a pure non-persistent return/refund contract. It validates active authenticated actors, server-authoritative time, completed immutable sales, original selling units, positive and cumulative quantities, historical effective prices, deterministic partial-refund rounding, required reasons, refund methods, cash-register sessions and register cash. Resellable returns restore only the original inventory pool and known historical acquisition cost; opened, damaged and unsuitable returns never become sellable stock. Cash refunds create an outflow; noncash refunds do not change physical cash. Return, movement, cost, audit and idempotency records are produced atomically in a new state snapshot, while rejected operations leave the input unchanged.

Added `tests/trustedReturns.test.mjs` and `supabase/testing/PHASE8C1_RETURN_TEST_PLAN.md`. Focused tests cover full/partial/multiple returns, rounding, historical pricing, unit preservation, resellable/damaged handling, cost restoration, cash/noncash settlement, authorization, replay protection and atomic rejection. PostgreSQL locking, RLS, grants, ACLs, rollback and database concurrency remain unexecuted. Operational writes remain disabled.

## Phase 8C.2 isolated trusted supplier purchases and payments (2026-11-17)

Added `lib/trustedPurchases.js`, a pure non-persistent contract for owner-authorized supplier management, draft purchase creation/modification, multi-line finalization, deterministic discount/charge allocation, inventory receiving, weighted-average acquisition-cost pools, supplier-credit due dates, initial settlement, installment payments, cash-register integration, derived supplier statements, immutable snapshots and idempotent retries. Drafts have no inventory, cost, liability or cash effects. Supplier payments never receive inventory again; cash and noncash methods remain distinct; customer credit, interest and unsupported supplier-finance features remain disabled.

Added `tests/trustedPurchases.test.mjs` and `supabase/testing/PHASE8C2_PURCHASE_TEST_PLAN.md`. Focused tests cover full/partial/credit purchases, multiple pools, allocation rounding, known/unknown costs, register outflows, due dates, installment settlement, invalid requests, rollback-by-rejection, replay protection and confidential authorization boundaries. PostgreSQL locking, RLS, grants, ACLs, rollback and database concurrency remain unexecuted. Operational writes remain disabled.

## Phase 8C.3 isolated trusted expenses, cash register and reconciliation (2026-11-17)

Added `lib/trustedFinance.js`, a pure non-persistent finance contract for owner-managed expense categories, immutable expenses, register opening/closing, deposits, withdrawals, authoritative expected-cash calculation, discrepancy reconciliation, closed-session protection and financial summaries. Cash movements use explicit classifications; noncash expenses do not change physical cash; supplier payments, refunds and sales remain distinct from operating expenses and revenue. Existing trusted checkout, return and purchase contracts now add cash-sale movements or use the shared register state for the synthetic integration workflow.

Added `tests/trustedFinance.test.mjs` and `supabase/testing/PHASE8C3_FINANCE_TEST_PLAN.md`. Tests cover categories, cash/noncash expenses, opening, deposits, withdrawals, closing, discrepancy reasons, insufficient cash, closed-session denial, authorization, idempotency and a complete purchase-sale-return-expense-deposit-reconciliation scenario. PostgreSQL rollback, RLS, grants, ACLs and concurrency remain unexecuted. Operational writes remain disabled.

## Phase 8D.1A — shared PostgreSQL trusted transaction infrastructure (2026-11-17)

Added the actual additive migration `supabase/phase-8d/005_trusted_infrastructure.sql`. It extends the existing Phase 8A idempotency table, adds operation status/result lifecycle, server-derived active staff/owner helpers, sorted advisory transaction locks, currency/quantity validation, deterministic proportional allocation, audit insertion, inventory delta/movement locking, cash movement/session validation, expected-cash calculation, register closure/reconciliation and immutable-history protections. New helper functions are SECURITY DEFINER only where required, use controlled search paths, and are revoked from `anon` and `authenticated`; Phase 8D.1B will provide narrowly scoped business-function grants.

## Phase 8D.1B — actual PostgreSQL business transaction functions (2026-11-17)

Added prepared-only executable SQL migrations `006_trusted_inventory_checkout.sql`, `007_trusted_returns.sql`, `008_trusted_purchases.sql`, `009_trusted_finance.sql` and `010_trusted_rpc_permissions.sql`. These implement actual trusted entry points for inventory, checkout, returns/refunds, suppliers, purchase finalization, supplier payments, expenses and register operations on top of the shared 8D.1A helpers. Actor identity comes from `auth.uid()`, idempotency is actor-bound, history is protected, cash/inventory effects use shared helpers, and only narrow future RPC functions receive authenticated EXECUTE grants. Application routes remain disconnected and operational writes remain disabled.

Added executable assertion/workflow assets under `supabase/testing/` and `supabase/phase-8d/INTEGRATION_MAPPING.md`. The migration order now runs through 010. SQL was statically reviewed only; PostgreSQL execution, RLS behavior, actual function ACLs, rollback and multi-session concurrency remain unexecuted. `npm test` passed 184/184 and `npm run build` passed. `git diff --check` completed with existing line-ending warnings. Phase 8B.1 remains **DEFERRED — REQUIRED DATABASE VERIFICATION BEFORE INTEGRATION AND PRODUCTION**.

## Phase 8D.2A — persistent migration execution passed (2026-11-17)

Owner-provided host evidence confirms the persistent synthetic project at `C:\projects\crystal-pos-db-testing` ran migrations 000–010 successfully through COMMIT in the healthy fixed container `supabase_db_crystal-pos-db-testing`. `900_schema_verification.sql` and rollback-safe `901_phase8d2a_migration_smoke.sql` also passed. No production or remote project was used. Phase 8D.2A is complete.

## Phase 8D.2B — database security verification in progress (2026-11-17)

Actual verification exposed excessive authenticated privileges on `product_variants`, including TRUNCATE. Root cause: 002 granted SELECT without first clearing existing/default privileges and omitted that table from its revocation loop. The old constraint query also compared schema-qualified literals to search-path-shortened `regclass::text`, yielding zero rows. Anonymous helper execution resulted from default PUBLIC EXECUTE.

Host execution confirmed `011_security_hardening.sql` committed. The first security run then proved `product_variants` RLS had never been enabled: the policy existed but both approved and pending fixtures were visible, producing the cashier boundary failure. Prepared additive `012_cashier_catalog_boundary.sql` to enable variant RLS, enforce active/approved parent/variant/price eligibility, preserve owner management visibility, move confidential minimum prices behind owner-only table RLS, and expose only regular prices through `get_cashier_catalog()`. The assertion file now uses scoped fixture IDs and condition-specific diagnostics. Actual execution of 012 and the revised assertions remains pending host results.

## Phase 8D.1B — actual PostgreSQL business transaction functions (2026-11-17)

Added prepared-only executable SQL migrations `006_trusted_inventory_checkout.sql`, `007_trusted_returns.sql`, `008_trusted_purchases.sql`, `009_trusted_finance.sql` and `010_trusted_rpc_permissions.sql`. These implement actual trusted entry points for inventory, checkout, returns/refunds, suppliers, purchase finalization, supplier payments, expenses and register operations on top of the shared 8D.1A helpers. Actor identity comes from `auth.uid()`, idempotency is actor-bound, history is protected, cash/inventory effects use shared helpers, and only narrow future RPC functions receive authenticated EXECUTE grants. Application routes remain disconnected and operational writes remain disabled.

Added executable assertion/workflow assets under `supabase/testing/` and `supabase/phase-8d/INTEGRATION_MAPPING.md`. The migration order now runs through 010. SQL was statically reviewed only; PostgreSQL execution, RLS behavior, actual function ACLs, rollback and multi-session concurrency remain unexecuted. `npm test` passed 184/184 and `npm run build` passed. `git diff --check` completed with existing line-ending warnings. Phase 8B.1 remains **DEFERRED — REQUIRED DATABASE VERIFICATION BEFORE INTEGRATION AND PRODUCTION**.

Added `supabase/phase-8d/README.md` with the exact order `001 → 004 → 002 → 005 → 003`, and executable `supabase/testing/phase8d1a_infrastructure_assertions.sql` plus persistent-runbook updates. SQL was statically reviewed only; it was not applied or executed because database verification remains deferred. JavaScript application verification remains synthetic and operational writes remain disabled.

## Phase 8D.2B complete; Phase 8D.2C waiting for host execution (2026-11-17)

Owner-provided host evidence confirms migrations 011 and 012 committed and the revised rollback-safe security assertions passed. Phase 8D.2B is complete for PostgreSQL role/JWT simulation; signed Supabase Auth/REST behavior remains an integration gate.

The business and cross-module assets now execute real trusted functions with populated synthetic fixtures. A separate checkpoint tests rollback after an expense insert but before its required cash movement, plus sequential retry/conflict behavior. All fixtures roll back. Docker remains inaccessible in this sandbox, so Phase 8D.2C is **WAITING FOR HOST EXECUTION**, not complete. Pack-cost transfer, checkout cost snapshots and opening-cash counting are explicit runtime assertions.

## Phase 8D.2C consolidated financial-integrity correction (2026-11-17)

Host execution passed security checkpoint 902 and business checkpoint 904. Infrastructure checkpoint 903 failed only because its constraint query compared fragile deparsed CHECK text; the schema already defines all three nonnegative inventory constraints. The corrected assertion now identifies the relation by OID and proves behavior with rollback-safe negative updates.

Cross-module checkpoint 905 failed in purchase finalization because an allocated unit cost such as `40.00000000` was sent to the two-decimal settlement validator. Added fix-forward migration `013_transaction_financial_integrity.sql`: settlement money remains two-decimal, while internal unit cost/value validators use the existing 8/6-decimal cost-pool scales. The migration also implements exact allocated-total receiving, pack-to-piece cost transfer, known/unknown cost alignment for openings and adjustments, checkout COGS snapshots/consumption, resellable-return cost restoration, and opening-cash de-duplication. Runtime execution of 013 and corrected checkpoints remains pending host evidence; Phase 8D.2C is not complete.

## Phase 8D.2C acquisition precision normalization (2026-11-17)

Host evidence confirms migration 013 committed and checkpoint 903 passed. Checkpoint 904 then failed during pack conversion because PostgreSQL represented the valid derived piece cost as `4.0000000000000000`; `scale()` treated insignificant trailing zeros as excess precision. Added migration `014_acquisition_precision_normalization.sql`. External acquisition inputs are now validated by value equivalence to the 8/6-decimal storage precision, while internal non-terminating calculations use separate deterministic normalizers and retain authoritative total acquisition value independently. Assertions cover trailing zeros, significant over-precision rejection, `100/3`, repeated depletion, unknown cost, repeated partial returns and value conservation. Host execution of 014 and checkpoints remains pending; Phase 8D.2C is incomplete.

## Phase 8D.2C monetary validation consistency (2026-11-18)

Host evidence showed 014, 903 and 904 passing, then 905 failing in `trusted_finalize_purchase()` at the shared `trusted_money()` boundary. The fixture's quantity-times-normalized-unit-cost calculation produced the exact intermediate `99.99000000`, numerically equal to the valid settlement amount `99.99`; the pre-015 implementation rejected it using `scale(p_amount) > 2`. This is a representation defect, not invalid purchase data.

Prepared additive migration `015_monetary_validation_consistency.sql`. Settlement validation now compares numeric value to `round(value, 2)`, accepts equivalent trailing-zero representations, rejects significant third-decimal input, negative values and storage-range overflow. Quantity validation uses the same value-based approach at three decimals. No database execution of 015 or the remaining 905/906/902 checkpoints has occurred in this sandbox; Phase 8D.2C remains incomplete and production remains NO-GO.

## Phase 8D.2D confirmed first checkpoints and final batch preparation (2026-11-18)

Owner host evidence confirms the corrected limited-stock checkout checkpoint passed: holder PID 8346, contender PID 8367, blocker pair `8367|8346`, holder exit 0, contender exit 3 with SQLSTATE `23514 / insufficient inventory`, successful sale `sale-...301`, and final-state assertions passed. The pack-conversion versus checkout checkpoint also passed: holder PID 8596, contender PID 8624, blocker pair `8624|8596`, successful pack opening on variant `...0030`, contender `23514 / insufficient inventory`, and acquisition-cost assertions passed. These are scenario-specific concurrency passes, not universal deadlock proof.

Prepared the remaining Phase 8D.2D batch: identical/conflicting/cross-actor replay, concurrent returns, supplier payments, purchase finalization, register opening, register close versus cash movement and reversed multi-product locking. Added a bounded PowerShell 5.1 runner with identity validation, operation-ID reuse protection, independent sessions, native exit capture and scenario assertions. Populated legacy checks remain isolated from committed concurrency evidence; fresh installation uses the empty prerequisite target. Phase 8D.2D remains WAITING FOR HOST EXECUTION for the remaining batch and legacy targets.

## Phase 8D.2D runner false-positive correction (2026-11-18)

The owner reported that a parameterless runner invocation printed `PHASE 8D.2D : PASS` without executing a scenario. Corrected the runner to default explicitly to `all`, dispatch all nine named scenarios, reject unknown/unexecuted branches, use `Write-Host` for diagnostics, preserve structured pair results, and print a batch PASS only when every scenario completes successfully. Added fixture preflight and consumed-operation protection for safe resume.

The runner now explicitly stops as **NOT EXECUTED** for two confirmed contract gaps instead of passing: `trusted_finalize_purchase(jsonb)` has no existing draft `purchase_id` input for a same-draft finalization race, and the register close/cash order fixtures require fresh per-order references. These are remaining verification blockers, not database passes. Phase 8D.2D remains WAITING FOR HOST EXECUTION.

The runner-level regression tests now cover the explicit `all` default, false-PASS prevention and not-executed guards. The runner validates individual native exit codes, exact expected SQLSTATE/messages, backend PIDs, actual `pg_blocking_pids()` pairing and replay mutation counts. No PostgreSQL execution of the corrected remaining batch has occurred in this sandbox.

The runner-level regression tests now cover the explicit `all` default, false-PASS prevention and not-executed guards. The runner validates individual native exit codes, exact expected SQLSTATE/messages, backend PIDs, actual `pg_blocking_pids()` pairing and replay mutation counts. No PostgreSQL execution of the corrected remaining batch has occurred in this sandbox.

## Phase 8D.2D runner false-positive correction (2026-11-18)

The owner reported that a parameterless runner invocation printed `PHASE 8D.2D : PASS` without executing a scenario. Corrected the runner to default explicitly to `all`, dispatch all nine named scenarios, reject unknown/unexecuted branches, use `Write-Host` for diagnostics, preserve structured pair results, and print a batch PASS only when every scenario completes successfully. Added fixture preflight and consumed-operation protection for safe resume.

The runner now explicitly stops as **NOT EXECUTED** for two confirmed contract gaps instead of passing: `trusted_finalize_purchase(jsonb)` has no existing draft `purchase_id` input for a same-draft finalization race, and the register close/cash order fixtures require fresh per-order references. These are remaining verification blockers, not database passes. Phase 8D.2D remains WAITING FOR HOST EXECUTION.

## Phase 8D.2D checkout contention partial pass and retry (2026-11-18)

The first isolated checkout race proved independent PostgreSQL sessions and an actual `pg_blocking_pids()` relationship (`755|725`). The holder committed successfully and final-state integrity assertions passed. The contender returned SQLSTATE `55P03` because the original 5-second lock timeout expired before the holder's deliberate 8-second test hold released the lock; the required `23514` / `insufficient inventory` business rejection was not verified. This is recorded as **PARTIAL PASS**, not a completed concurrency scenario.

Prepared a new unique retry fixture and fail-fast host block using 20-second lock and 30-second statement limits, exact backend-PID/blocking-pair validation, native exit-code checks and a final assertion exit check. The pack-conversion/checkout probe was corrected to pass its parameters and use the same evidence requirements. No migration 016 or production transaction change is warranted. Phase 8D.2D remains WAITING FOR HOST EXECUTION; returns, supplier payments, purchase finalization, register races and reversed multi-product scenarios remain unverified.

## Phase 8D.2D checkout contention partial pass and retry (2026-11-18)

The first isolated checkout race proved independent PostgreSQL sessions and an actual `pg_blocking_pids()` relationship (`755|725`). The holder committed successfully and final-state integrity assertions passed. The contender returned SQLSTATE `55P03` because the original 5-second lock timeout expired before the holder's deliberate 8-second test hold released the lock; the required `23514` / `insufficient inventory` business rejection was not verified. This is recorded as **PARTIAL PASS**, not a completed concurrency scenario.

Prepared a new unique retry fixture and fail-fast host block using 20-second lock and 30-second statement limits, exact backend-PID/blocking-pair validation, native exit-code checks and a final assertion exit check. The pack-conversion/checkout probe was corrected to pass its parameters and use the same evidence requirements. No migration 016 or production transaction change is warranted. Phase 8D.2D remains WAITING FOR HOST EXECUTION; returns, supplier payments, purchase finalization, register races and reversed multi-product scenarios remain unverified.

## Phase 8D.2C assertion identifier correction (2026-11-18)

Host execution reached checkpoint 905 after migration 015, then failed in the assertion block rather than business SQL: local variables named `purchase_id` and `session_id` collided with table columns. Corrected `phase8d1b_cross_module_workflow.sql` to use `v_purchase_id`/`v_session_id` and explicit aliases for purchase lines, invoices, payments, inventory, sales, returns, cash movements and temporary result rows. The rollback/idempotency assertions now use the same prefixed session-variable convention. Financial assertions were preserved; no migration change is required. Phase 8D.2C remains WAITING FOR HOST EXECUTION.

The next host run confirmed checkpoint 905 passed, including register reconciliation at expected/actual cash `590.00` with zero discrepancy. Checkpoint 906 then failed only because its authenticated assertion context called the intentionally restricted internal helper `trusted_expected_cash()`. The assertion now resets to the privileged verification role for that private inspection and restores the authenticated role and JWT claims before all subsequent business RPC calls. No grant or migration change is required.

## Phase 8D.2C complete; Phase 8D.2D prepared (2026-11-18)

Owner-provided host evidence confirms all Phase 8D.2C checkpoints passed: 905 cross-module workflow, 906 rollback/idempotency, 903 infrastructure, 904 business transactions and 902 security regression. All assertion transactions intentionally rolled back. Verified results include register expected/actual cash `590.00`, zero discrepancy, successful sequential register/expense/checkout replay, inventory and pack conversion, acquisition precision, purchase finalization, returns, rollback and security assertions. Phase 8D.2C is PASS for this synthetic local database; signed Auth/REST behavior, multi-session concurrency and production readiness remain open.

Phase 8D.2D assets are prepared under `supabase/testing/`: a committed synthetic concurrency fixture, parameterized independent-session checkout, bounded post-contention assertions and synthetic legacy-preservation assertions. The existing lock review identified a potential inventory-versus-cost-pool lock-order risk in nested workflows; no corrective migration was added without runtime evidence. Phase 8D.2D remains WAITING FOR HOST EXECUTION on a separate isolated local target.

## Phase 8D.2D isolated environment and execution plan (2026-11-18)

The runbook now defines a separate local Supabase target at `C:\projects\crystal-pos-db-concurrency`, project ID `crystal-pos-db-concurrency`, container `supabase_db_crystal-pos-db-concurrency`, and nonconflicting ports 55421/55422. It stages and applies the authoritative 000-015 sequence only on that new target, leaving the completed `crystal-pos-db-testing` database unchanged. The first runtime checkpoint is two independent authenticated checkout sessions against one pack, with backend PID capture, bounded lock/statement timeouts, native exit-code capture and privileged final-state assertions.

The lock-order probe and synthetic legacy targets are documented separately. Only the limited-stock checkout and pack-conversion probe assets are currently executable; returns, supplier-payment, purchase-finalization, register-race and multi-product scenarios remain prepared in the test plan but are not verified. Phase 8D.2D remains WAITING FOR HOST EXECUTION.

## Phase 8D.2D isolated environment and execution plan (2026-11-18)

The runbook now defines a separate local Supabase target at `C:\projects\crystal-pos-db-concurrency`, project ID `crystal-pos-db-concurrency`, container `supabase_db_crystal-pos-db-concurrency`, and nonconflicting ports 55421/55422. It stages and applies the authoritative 000-015 sequence only on that new target, leaving the completed `crystal-pos-db-testing` database unchanged. The first runtime checkpoint is two independent authenticated checkout sessions against one pack, with backend PID capture, bounded lock/statement timeouts, native exit-code capture and privileged final-state assertions.

The lock-order probe and synthetic legacy targets are documented separately. Only the limited-stock checkout and pack-conversion probe assets are currently executable; returns, supplier-payment, purchase-finalization, register-race and multi-product scenarios remain prepared in the test plan but are not verified. Phase 8D.2D remains WAITING FOR HOST EXECUTION.

## Phase 8D.2C complete; Phase 8D.2D prepared (2026-11-18)

Owner-provided host evidence confirms all Phase 8D.2C checkpoints passed: 905 cross-module workflow, 906 rollback/idempotency, 903 infrastructure, 904 business transactions and 902 security regression. All assertion transactions intentionally rolled back. Verified results include register expected/actual cash `590.00`, zero discrepancy, successful sequential register/expense/checkout replay, inventory and pack conversion, acquisition precision, purchase finalization, returns, rollback and security assertions. Phase 8D.2C is PASS for this synthetic local database; signed Auth/REST behavior, multi-session concurrency and production readiness remain open.

Phase 8D.2D assets are prepared under `supabase/testing/`: a committed synthetic concurrency fixture, parameterized independent-session checkout, bounded post-contention assertions and synthetic legacy-preservation assertions. The existing lock review identified a potential inventory-versus-cost-pool lock-order risk in nested workflows; no corrective migration was added without runtime evidence. Phase 8D.2D remains WAITING FOR HOST EXECUTION on a separate isolated local target.

The next host run confirmed checkpoint 905 passed, including register reconciliation at expected/actual cash `590.00` with zero discrepancy. Checkpoint 906 then failed only because its authenticated assertion context called the intentionally restricted internal helper `trusted_expected_cash()`. The assertion now resets to the privileged verification role for that private inspection and restores the authenticated role and JWT claims before all subsequent business RPC calls. No grant or migration change is required.

## Phase 8D.2C assertion identifier correction (2026-11-18)

Host execution reached checkpoint 905 after migration 015, then failed in the assertion block rather than business SQL: local variables named `purchase_id` and `session_id` collided with table columns. Corrected `phase8d1b_cross_module_workflow.sql` to use `v_purchase_id`/`v_session_id` and explicit aliases for purchase lines, invoices, payments, inventory, sales, returns, cash movements and temporary result rows. The rollback/idempotency assertions now use the same prefixed session-variable convention. Financial assertions were preserved; no migration change is required. Phase 8D.2C remains WAITING FOR HOST EXECUTION.

## Phase 8D.2C assertion identifier correction (2026-11-18)

Host execution reached checkpoint 905 after migration 015, then failed in the assertion block rather than business SQL: local variables named `purchase_id` and `session_id` collided with table columns. Corrected `phase8d1b_cross_module_workflow.sql` to use `v_purchase_id`/`v_session_id` and explicit aliases for purchase lines, invoices, payments, inventory, sales, returns, cash movements and temporary result rows. The rollback/idempotency assertions now use the same prefixed session variable convention. The financial assertions were preserved and the ambiguous predicates were not weakened. Phase 8D.2C remains WAITING FOR HOST EXECUTION.

## Phase 8D.2C monetary validation consistency (2026-11-18)

Host evidence showed 014, 903 and 904 passing, then 905 failing in `trusted_finalize_purchase()` at the shared `trusted_money()` boundary. The fixture's quantity-times-normalized-unit-cost calculation produced the exact intermediate `99.99000000`, numerically equal to the valid settlement amount `99.99`; the pre-015 implementation rejected it using `scale(p_amount) > 2`. This is a representation defect, not invalid purchase data.

Prepared additive migration `015_monetary_validation_consistency.sql`. Settlement validation now compares numeric value to `round(value, 2)`, accepts equivalent trailing-zero representations, rejects significant third-decimal input, negative values and storage-range overflow. Quantity validation uses the same value-based approach at three decimals. No database execution of 015 or the remaining 905/906/902 checkpoints has occurred in this sandbox; Phase 8D.2C remains incomplete and production remains NO-GO.

## Phase 8D.2C monetary validation consistency (2026-11-18)

Host evidence showed 014, 903 and 904 passing, then 905 failing in `trusted_finalize_purchase()` at the shared `trusted_money()` boundary. The fixture's quantity-times-unit-cost calculation produced a numerically valid settlement amount with insignificant trailing scale (`99.9900`), but the pre-015 implementation rejected it using `scale(p_amount) > 2`. This is a representation defect, not invalid purchase data.

Prepared additive migration `015_monetary_validation_consistency.sql`. Settlement validation now compares numeric value to `round(value, 2)`, accepts equivalent trailing-zero representations, rejects significant third-decimal input, negative values and storage-range overflow. Quantity validation uses the same value-based approach at three decimals. No database execution of 015 or the remaining 905/906/902 checkpoints has occurred in this sandbox; Phase 8D.2C remains incomplete and production remains NO-GO.
## Phase 8D.2D remaining-batch contention correction (2026-11-19)

The first execution of `phase8d2d-remaining-concurrency.ps1 -Scenario all -Prepare`
committed the batch fixture, setup checkout and setup purchase, then stopped at
replay because two fast sessions produced no observable `pg_blocking_pids()`
pair. This was a test-coordination failure, not a database defect. The runner
now uses explicit advisory-lock holder sessions for identical replay and
supplier purchase serialization, captures session evidence before cleanup on
no-contention/timeout failures, and validates backend-PID blocker pairs.
Purchase finalization executes two independent serialized invoices; the
deployed RPC has no same-draft input, so that narrower requirement remains a
documented contract limitation. Register close versus cash movement executes
fresh fixtures in both close-first and cash-first orders. No migration 016 or
production transaction change was introduced. Phase 8D.2D remains WAITING FOR
HOST EXECUTION.
## Phase 8D.2D replay failure diagnostics correction (2026-11-22)

The owner executed the remaining runner on the isolated PostgreSQL environment.
The replay scenario failed closed: both sessions returned native exit code 3 and
no `pg_blocking_pids()` pair was observed. The earlier runner formatted the
background-job objects too coarsely and raised the generic contention message
before classifying completed SQL failures, so the exact PostgreSQL error was
not preserved in the reported output. The runner now captures complete native
stdout/stderr, command arguments, exit codes and job states before cleanup, and
reports `session SQL failure before contention` before any generic contention
failure. Replay also uses the proven scalar `variant_id` session contract and
constructs its JSON inside SQL, avoiding the PowerShell-to-psql JSON argument
boundary. Actual host re-execution is required to confirm the resulting SQL
error and contention evidence. Phase 8D.2D remains WAITING FOR HOST EXECUTION.
## Phase 8D.2D replay failure diagnostics correction (2026-11-22)

The owner executed the remaining runner on the isolated PostgreSQL environment.
The replay scenario failed closed: both sessions returned native exit code 3 and
no `pg_blocking_pids()` pair was observed. The earlier runner formatted the
background-job objects too coarsely and raised the generic contention message
before classifying completed SQL failures, so the exact PostgreSQL error was
not preserved in the reported output. The runner now captures complete native
stdout/stderr, command arguments, exit codes and job states before cleanup, and
reports SQL failure before any generic contention failure. Replay also uses the
proven scalar `variant_id` session contract and constructs its JSON inside SQL,
avoiding the PowerShell-to-psql JSON argument boundary. Actual host re-execution
is required to confirm the resulting SQL error and contention evidence. Phase
8D.2D remains WAITING FOR HOST EXECUTION.
## Phase 8D.2D replay failure diagnostics correction (2026-11-22)

The owner executed the remaining runner on the isolated PostgreSQL environment.
The replay scenario failed closed: both sessions returned native exit code 3 and
no `pg_blocking_pids()` pair was observed. The earlier runner formatted the
background-job objects too coarsely and raised the generic contention message
before classifying completed SQL failures, so the exact PostgreSQL error was
not preserved in the reported output. The runner now captures complete native
stdout/stderr, command arguments, exit codes and job states before cleanup, and
reports SQL failure before any generic contention failure. Replay also uses the
proven scalar `variant_id` session contract and constructs its JSON inside SQL,
avoiding the PowerShell-to-psql JSON argument boundary. Actual host re-execution
is required to confirm the resulting SQL error and contention evidence. Phase
8D.2D remains WAITING FOR HOST EXECUTION.
## Phase 8D.2D replay readiness correction (2026-11-23)

Host evidence showed the replay holder acquired its advisory lock, printed
`holder_ready`, completed checkout for operation `...0501`, and exited 0, but
PowerShell did not surface the buffered readiness marker while the transaction
was live. No contender ran and no replay contention was verified. The runner now
uses a unique `application_name`, verifies the holder backend PID and granted
advisory lock through `pg_stat_activity`/`pg_locks`, then starts the contender
and requires `pg_blocking_pids()` to identify that exact holder PID. A fresh
synthetic retry fixture uses variant `...0041` and operation `...0701`; the
consumed `...0501` records are preserved and inspected read-only. Phase 8D.2D
remains WAITING FOR HOST EXECUTION.

## Phase 8D.2D replay 0701 runtime evidence (2026-11-23)

Actual host execution verified concurrent identical replay at the PostgreSQL
level. Holder PID 67780 and contender PID 67801 both exited 0; blocker pair
`67801|67780` was observed; both returned sale `...0701`, total `10.00`, change
`0`, payment method `digital`, and committed. The runner then failed only
because it counted `sale_id` text in combined PowerShell output rather than
parsing each result structurally. The database race passed; final committed
state remained pending.

The runner now parses each session independently, compares typed checkout
fields, and provides read-only `-Scenario replay-verify` assertions over
idempotency, sale, line, payment, inventory, cost pool, movement, cash and audit
tables. Parser tests cover multiline psql output, equivalent numeric scales,
unequal/missing/malformed results, duplicate mutation counts and failed final
state. Operation `...0701` must not be executed again. Phase 8D.2D remains in
progress until read-only final-state and all other mandatory scenarios pass.

## Phase 8D.2D replay readiness fail-closed correction (2026-11-23)

The runner now passes the holder job into its live-lock wait and prints
complete holder stdout/stderr, command, native exit code and state if the
holder exits before exposing a granted advisory lock. Holder SQL failures are
reported before generic contention errors. Replay retry preparation prints
read-only evidence for the consumed `...0501` operation, sale, movement, audit
and cost records, refuses reuse of `...0701`, and requires
`-Scenario replay-retry`.

Local verification passed: PowerShell parse, runner tests 5/5, application
suite 189/189, production build, and `git diff --check` (pre-existing
line-ending warnings only). Docker/PostgreSQL host execution was unavailable
in this sandbox. Phase 8D.2D remains WAITING FOR HOST EXECUTION and production
remains NO-GO.

## Phase 8D.2D replay readiness fail-closed correction (2026-11-23)

The runner now passes the holder job into its live-lock wait and prints
complete holder stdout/stderr, command, native exit code and state if the
holder exits before exposing a granted advisory lock. Holder SQL failures are
reported before generic contention errors. Replay retry preparation prints
read-only evidence for the consumed `...0501` operation, sale, movement, audit
and cost records, refuses reuse of `...0701`, and requires
`-Scenario replay-retry`.

Local verification passed: PowerShell parse, runner tests 5/5, application
suite 189/189, production build, and `git diff --check` (pre-existing
line-ending warnings only). Docker/PostgreSQL host execution was unavailable
in this sandbox. Phase 8D.2D remains WAITING FOR HOST EXECUTION and production
remains NO-GO.
## Phase 8D.2D replay readiness correction (2026-11-23)

Host evidence showed the replay holder acquired its advisory lock, printed
`holder_ready`, completed checkout for operation `...0501`, and exited 0, but
PowerShell did not surface the buffered readiness marker while the transaction
was live. No contender ran and no replay contention was verified. The runner now
uses a unique `application_name`, verifies the holder backend PID and granted
advisory lock through `pg_stat_activity`/`pg_locks`, then starts the contender
and requires `pg_blocking_pids()` to identify that exact holder PID. A fresh
synthetic retry fixture uses variant `...0041` and operation `...0701`; the
consumed `...0501` records are preserved and inspected read-only. Phase 8D.2D
remains WAITING FOR HOST EXECUTION.
## Phase 8D.2D consolidated completion preparation (2026-11-23)

Host-verified checkpoints are limited-stock checkout, pack conversion versus
checkout, and identical replay operation `...0701` (including its read-only
final-state verification). Those committed fixtures must not be rerun.

The remaining runner is now fail-closed and defaults to the eight unverified
scenarios after a read-only replay check: conflicting payloads, cross-actor
reuse, partial returns, supplier payments, independent purchase finalizations,
register opening, register close versus movement in both orders, and reversed
multi-product checkout. Each executable race uses a live PostgreSQL holder,
requires the exact `pg_blocking_pids()` relationship, checks native outcomes
and SQLSTATEs, and then verifies committed business, cost, cash, idempotency and
audit state. Safe batch resume starts at the first `NOT_EXECUTED` scenario and
refuses consumed operation IDs. No migration 016 was required.

Fresh-install and populated synthetic-legacy assertions were strengthened for
objects, ACLs, RLS, fixed IDs/timestamps/payment values, archived records and
the absence of fabricated stock, cost, sale-payment, cash, audit or replay
effects. They require isolated targets and have not been executed by this
agent. The legacy source schema has no supplier/purchase history model, so that
mapping remains a pre-integration blocker rather than a verified preservation
claim.

Phase 8D.2D remains **WAITING FOR HOST EXECUTION** for the remaining batch and
both legacy targets. Production remains **NO-GO**. Phase 8D.3 preparation is
documented in `supabase/phase-8d/PHASE8D3_INTEGRATION_PLAN.md`; operational
writes remain disabled.

Agent-side regression for this preparation passed: PowerShell syntax, focused
runner/SQL asset checks 13/13, full application suite 198/198, production
build, and `git diff --check` (only pre-existing line-ending warnings). These
checks are not PostgreSQL concurrency or migration-execution evidence.

## Phase 8D.2D conflict JSON boundary correction (2026-11-23)

Actual host execution preserved replay verification, then committed the
conflict holder as operation `...0502`/sale `sale-...0502`. Its contender never
reached idempotency because Windows PowerShell/Docker/psql stripped JSON string
quoting from a full `-v lines=...` argument, producing SQLSTATE `22P02`. This is
a test-runner serialization defect, not conflicting-replay evidence.

All remaining session assets were audited. The only full-JSON command-line
boundaries were the generic dual checkout session and multi-product holder;
both now accept scalar variant IDs and construct arrays with
`jsonb_build_array/jsonb_build_object` inside PostgreSQL. Operation `...0502`
is never replayed: the runner first checks its single committed sale, line,
digital payment, inventory/cost deduction, audit and absence of cash effects.
A one-time retry uses variant `...0061` and operation `...0611`, with valid
digital versus bank payloads. Fixture preparation detects absent, complete,
partial and consumed states and fails closed.

Resume command: `-Scenario all -ResumeFrom conflict -PrepareConflictRetry`.
Host execution then committed retry holder `...0611`, but the contender hit
`22P02` because a CASE branch still contained an empty second-variant UUID cast
that PostgreSQL planned before branch execution. Both `...0502` and `...0611`
are now read-only prerequisites. Single-product sessions require exactly one
variant; multi-product sessions require exactly two. The next retry is variant
`...0062`, operation `...0612`. Actual retry and the seven later scenarios
remain **WAITING FOR HOST EXECUTION**. Production remains **NO-GO**.

Agent-side correction checks passed before the optional-variant follow-up:
scalar-argument audit, PowerShell syntax, focused runner/SQL tests 17/17, full
application suite 202/202, production build and `git diff --check`.
Docker/PostgreSQL remains unavailable to this agent, so read-only verification
of `...0502`/`...0611` and retry `...0612` remain host-pending.

Final agent regression after the explicit one-line/two-line contract split:
focused runner/SQL contract tests 21/21, full application suite 206/206,
production build, PowerShell syntax and `git diff --check` passed. These are
code-level checks only; operation `...0612` still requires host execution.

## Phase 8D.2D concurrency host PASS and legacy checkpoint (2026-11-23)

Actual Windows-host PostgreSQL execution now confirms the complete concurrency
batch. Limited stock, pack conversion versus checkout, identical replay
`...0701`, conflicting payloads, cross-actor isolation, partial returns,
supplier payments, independent purchase finalizations, register opening,
register close versus movement in both orders, and reversed multi-product
checkout all passed. The final runner reported `PHASE 8D.2D REMAINING BATCH:
PASS`; all eight remaining scenario rows reported PASS/exit code 0. These
committed fixtures must not be rerun.

The purchase test covered two independent purchase creations sharing supplier
and inventory resources. It did **not** test same-draft finalization because
`trusted_finalize_purchase(jsonb)` accepts no existing draft identifier.

Concurrency verification is complete. Phase 8D.2D remains open only for fresh
installation and populated synthetic-legacy execution. Dedicated verification
now creates `crystal_pos_fresh_8d2d` and `crystal_pos_legacy_8d2d` inside the
isolated concurrency container, never touching its existing `postgres`
database. Historical supplier/purchase migration remains outside the verified
scope because the source schema has no such records. Production remains NO-GO.

Agent-side legacy preparation and regression passed: focused runner/legacy
checks 23/23, full application suite 208/208, production build, PowerShell
syntax and `git diff --check`. The two legacy databases have not been executed
by this agent and remain waiting for the Windows host.
## Phase 8D.2D COMPLETE; Phase 8D.3 foundation started (2026-11-23)

Owner-reported Windows-host evidence confirms every planned concurrency checkpoint passed: limited-stock checkout, pack conversion versus checkout, identical replay, conflicting replay, cross-actor isolation, partial returns, supplier payments, independent purchase finalizations, register opening, register close versus cash movement in both orders, and reversed multi-product checkout. Fresh installation `crystal_pos_fresh_8d2d` and populated legacy preservation `crystal_pos_legacy_8d2d` also passed. These committed synthetic fixtures and migrations must not be rerun. The purchase race exercised independent finalizations sharing resources; it did not test same-draft finalization because the RPC creates a new invoice and accepts no draft ID. **Phase 8D.2D is COMPLETE.**

Phase 8D.3 now has a default-off secure mutation foundation: `lib/server/trustedRpc.js`, `/api/transactions/[operation]`, and `lib/trustedRpcClient.js`. It uses the request bearer token and current staff membership, has no service-role path, rejects forged authority fields and demo/offline writes, preserves stable operation IDs, maps SQLSTATEs safely, and projects confidential fields out of responses. `POS_TRUSTED_WRITES_ENABLED=false` remains the default and no UI workflow invokes the gateway. Register closing is explicitly unavailable through the gateway pending the idempotency/audit acceptance decision. Signed Auth/PostgREST execution and workflow integration remain pending; production is NO-GO.

Agent regression after the foundation change: application suite 219/219 passed, production build passed, and `git diff --check` passed. `scripts/phase8d3-auth-gateway-smoke.ps1` is prepared for non-mutating real-token verification but has not been executed in this sandbox.
## Phase 8D.3 database-first catalog/Auth audit (2026-11-23)

Read-only inspection confirmed `supabase_db_crystal-pos-db-concurrency` is the healthy local PostgreSQL 17.12 verification container. Its `postgres` database contains 14 items, 13 approved variants/prices/balances, 11 sales and other committed 8D.2D evidence; all names/IDs identify synthetic concurrency or legacy fixtures. Its two Auth rows are synthetic owners with no password hashes, and there is no cashier. They are not operational accounts or inventory. The verified fresh and legacy databases remain untouched.

The actual e-commerce repository is `C:\projects\e-com-nextjs`. Its canonical active product source is static `data/products.json` (37 records: 23 available and 14 unavailable); MongoDB stores order/form data, not products. POS now exposes a validated, read-only server projection from the configured external file and the public price page distinguishes loading, unavailable, empty-catalog and no-search-match states. IDs are namespaced as `ecommerce:<id>`. No product, stock, cost, supplier or financial record was imported into PostgreSQL. POS remains authoritative for physical stock, acquisition cost and transactions; cross-system order/stock synchronization is not implemented.

The previous `.env.local` pointed to a remote Supabase project. Browser and server clients now refuse remote Supabase by default. A separate `crystal-pos-db-integration` setup script was added for migrations and genuine synthetic Auth accounts without touching verified databases. Its first execution was stopped during missing Docker image downloads; no integration containers, migrations or accounts were created, so signed Auth/PostgREST verification remains pending. Operational writes remain disabled.

Final agent verification for this checkpoint passed: 224/224 application tests,
the Next.js production build, Windows PowerShell 5.1 syntax for both Phase 8D.3
scripts, and `git diff --check` (line-ending warnings only). A live local HTTP
request to `/api/catalog/ecommerce` returned 200 with 23 sanitized available
products, 14 unavailable products excluded and zero invalid products. This is
catalog integration evidence, not signed Auth or operational-write evidence.

## Phase 8D.3 integration recovery and Baby Care boundary (2026-11-27)

The isolated integration stack was recovered without resetting verified data.
The real-Supabase prerequisite preserves Supabase ownership of the `auth`
schema; migrations 001-015 committed once. Four synthetic Auth identities and
owner/cashier/inactive staff links were created. The last successful runtime
inspection showed healthy PostgreSQL, Auth, PostgREST and Kong with zero POS
products, variants, sales or idempotency rows. Optional analytics/vector and
absent seeding are disabled without Docker TCP exposure.

The catalog now requires canonical `baby-care` classification and reads the
POS-owned `data/catalog/baby-care-approved.json` export. It is intentionally
empty. The last stable source audit found 14 Baby Care records, all unavailable,
and 23 Sports/Furniture records now excluded. Dry-run mapping reports missing
POS UUIDs, structured pack mapping, loose prices, stock, costs and suppliers;
it writes nothing and runtime no longer depends on the sibling repository.

Password recovery was added to the existing Supabase login/session flow.
Signed Auth smoke remains pending: its PowerShell GET-body defect was fixed,
but Docker Desktop became unavailable before runtime completion. Staff listing
is owner-only; account/membership mutations remain disabled because migrations
001-015 lack the audited management contract referenced by the old UI.

Agent checks: 230/230 tests and production build passed. Operational writes
remain disabled and no product/import transaction was performed.

## Phase 8D.3 secure operational continuation (2026-11-27)

- Docker context `desktop-linux` is selected, but the `dockerDesktopLinuxEngine` named pipe is absent. This is an unavailable Docker Desktop Linux engine, not database-corruption evidence. No container, volume, migration, Auth record or historical fixture was changed; signed Auth/PostgREST acceptance remains pending.
- Prepared but did not apply migrations `016_trusted_staff_administration.sql` and `017_register_close_idempotency_audit.sql`. Migration 016 adds owner-only, actor-bound and audited membership changes with last-active-owner protection. Migration 017 adds register-close operation-result replay and a dedicated audit event. Both UI/server capabilities remain default-off pending isolated runtime acceptance.
- Business checkout no longer falls back to device-local sale storage. It loads the cashier-safe approved-variant projection and submits through the signed caller-token trusted gateway. Register opening uses the same gateway. Public and server write gates remain false, and no transaction was executed.
- Catalog envelopes and records now require explicit TazzBazar approval when non-empty. Import planning accepts only Baby Care/Baby Diapers and requires size, pack quantity, SKU/barcode, positive price, image and source evidence. The approved snapshot remains empty; no product, stock, cost or supplier data was imported.
- Verification: focused security/integration tests **26/26 passed**, full application suite **239/239 passed**, production build **passed**. Actual Auth, migration 016/017 SQL, staff mutations, register opening and checkout remain unverified. Production remains **NO-GO**.
