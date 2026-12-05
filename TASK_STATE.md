# Current Task State

## Single-device offline conversion — 2026-12-04

- Added a local-only runtime mode, enabled by default in `.env.example`. The
  browser no longer requires Supabase, Auth, shared-shop access or sync for
  normal operation; `RequireAuth` and the shell bypass those cloud gates.
- Added versioned IndexedDB persistence in `lib/localDatabase.js`. Existing
  demo/local documents are migrated once when structurally valid; no seed
  products are created. Page rendering waits for IndexedDB hydration.
- Routed the existing inventory, checkout, returns, costing, purchases,
  register and expense transaction modules through the local document while
  preserving their idempotency, stock, historical-price and weighted-cost
  rules. Supabase migrations/contracts remain in the repository for history
  and are not used by local-only runtime.
- Added checksummed local backup/restore with pre-restore export and explicit
  confirmation in the Products & backup screen. Service-worker cache was
  versioned for the local shell; IndexedDB is not cleared on updates.
- Static/unit validation: focused transaction tests passed; full serial suite
  passed 287/287; production build passed; `git diff --check` passed.
- Pending runtime acceptance: real Chromium offline install, reload/restart,
  full local workflow, duplicate/insufficient-stock checks and clean-profile
  backup restore. No browser financial acceptance has been claimed.
- Browser probe on 2026-12-05 confirmed the service worker controls a fresh
  profile and serves the local shell offline without console errors after the
  hydration fix. The first complete business-flow probe was intentionally not
  accepted: its sale assertion used an invalid/no-stock fixture and did not
  prove persisted sales/reports. A valid stock-backed offline sale, reload,
  backup/restore and duplicate/return acceptance remain required.

Updated: 2026-12-03

## Completed code state

- Phase 8D.3 secure foundation remains default-off.
- Application tests: 262/262 passed at the latest full run.
- Focused Auth/staff security tests: 40/40 passed.
- Production build passed.
- Migrations 016-019 are applied only to the isolated integration database and
  the isolated register-read acceptance clone.
- Approved Baby Care catalog snapshot is empty; no product, stock or cost import occurred.
- Secure owner-only employee invitations are implemented through a server-only
  Supabase Auth administration boundary. Browser code receives no administrative
  credential; membership activation still uses migration 016's actor-bound,
  idempotent and audited `trusted_manage_staff` RPC.
- The Staff page supports employee invitation, setup-email resend and the
  existing audited activation/deactivation and role controls. Invitations are
  restricted to the `staff` role and cannot reactivate or alter an existing
  membership.

## Runtime findings

- Exact target verified as local project/container `crystal-pos-db-integration` / `supabase_db_crystal-pos-db-integration`, database `postgres`, ports 56421/56422, expected image/workdir labels and healthy PostgreSQL/Auth/Kong/PostgREST services.
- A verified custom-format pre-migration backup is stored at `C:\projects\crystal-pos-db-integration\backups\pre-016-20261127-194050.dump` (625610 bytes).
- Migration 016 committed successfully. Its staff table grants authenticated
  SELECT only; self-or-owner RLS is active; anonymous and direct authenticated
  mutations are denied; cashier direct/RPC escalation is denied; owner
  visibility, cashier self-only visibility, inactive self status and nonstaff
  zero-row visibility passed rollback-only SQL assertions. Migration 017 was
  subsequently applied under the controlled evidence recorded below.
- Genuine signed Auth/PostgREST/default-off gateway smoke **PASSED**: owner and cashier profiles, inactive/nonstaff rejection, missing/malformed/expired token rejection, owner-only catalog/staff listing, cashier denial of owner reads, cashier-safe checkout catalog and disabled owner/cashier mutations.
- Database remains synthetic with 0 products, variants and sales. Staff invitation
  acceptance intentionally added only synthetic Auth/staff, idempotency and audit
  evidence. `POS_TRUSTED_WRITES_ENABLED=false` remains set.
- Real local invitation acceptance **PASSED** against the isolated integration
  stack: active owner invitation, Mailpit delivery, invite-token verification,
  password setup, employee sign-in/profile, duplicate no-op retry, recovery
  resend, deactivation/revoked-session rejection, reactivation, cashier and
  inactive-owner denial, last-active-owner protection, invalid-token rejection,
  and owner-attributed audit/idempotency records. No product, sale or financial
  row was created. A genuine time-expired invitation was not waited out; expired
  signed-session rejection remains covered by the signed Auth smoke.
- The local untracked environment is configured for staff administration only.
  Both trusted financial-write gates remain false. Migration 017 is installed,
  but register-close UI/gateway execution remains explicitly blocked.
- Application suite: 250/250 passed; focused Auth/staff suite: 40/40 passed.
  Production build, PowerShell syntax validation and `git diff --check` passed.
- Real headless Chromium Staff Management acceptance **PASSED** all 12 scripted
  scenarios on desktop and 390px mobile: owner login/listing, form validation
  and keyboard order, pending-state lockout, Mailpit invitation, password setup,
  fresh employee login, cashier owner-page denial, deactivation and existing/new
  access denial, reactivation, safe resend, duplicate membership prevention,
  invalid-link handling, expired-provider-error recovery UI, responsive layout,
  and no unexpected console/HTTP errors. A real invalid Auth link was exercised;
  the expiry UI used Supabase's exact `otp_expired` redirect shape because the
  local stack has no isolated per-link clock/expiry override.
- Browser acceptance found and fixed two Auth UI defects: stale verified role
  state could briefly start a cancelled POS navigation during a new denied
  sign-in, and successful invite password setup retained bearer tokens in the
  URL fragment. New sign-ins now clear prior role state; password setup clears
  the URL, signs out the recovery session and requires a fresh login.
- Staff-browser checkpoint regression: 250/250 application tests, Chromium
  acceptance PASS and production build PASS. One final synthetic browser employee remains active as
  evidence; superseded fixtures were deactivated through the audited RPC.
- Register closing is now integrated into the existing operational register UI
  through the signed trusted gateway. The client freezes and persists one
  operation UUID and payload across uncertain retries, synchronously suppresses
  duplicate clicks, validates the authoritative reconciliation response, and
  never invokes the demo close path in operational mode. Activation requires
  both the general trusted-write gate and a separate register-close gate; both
  remain false by default and the local integration environment still has
  `POS_TRUSTED_WRITES_ENABLED=false`.
- Headless Chromium register-close acceptance **PASSED** eight UI/security
  scenarios using genuine local owner/cashier sign-in: owner access, cashier
  denial, duplicate-submit suppression, stable retry after disabled/network
  failures, authoritative expected/count/discrepancy rendering, closed-state
  lockout, desktop/mobile layout and no unexpected page errors. The transaction
  endpoint was deliberately intercepted, so this is browser-contract acceptance
  with no PostgreSQL mutation, not browser-to-database financial acceptance.
- Read-only post-test inspection confirmed the expected migration-017 JSON RPC
  comment and zero sales, register sessions, reconciliations and cash movements
  in local integration `postgres`. Focused close UI/gateway tests passed 19/19;
  the full application suite passed 254/254; production build and
  `git diff --check` passed.
- Genuine register-close end-to-end acceptance **PASSED** in the dedicated local
  Supabase project `crystal-pos-db-register-close-e2e` (API 57421, PostgreSQL
  57422, database `postgres`). A validated pre-mutation custom backup is retained
  under its workspace. Real owner browser login opened a synthetic register,
  preserved the close operation UUID across an intentionally aborted request,
  then committed through the signed HTTP gateway and `trusted_close_register`.
  Persisted evidence is exactly one closed session, reconciliation, close audit,
  completed close operation, opening movement and completed open operation;
  expected/count/discrepancy are 20.00/19.00/-1.00 and sales remain zero.
  Identical replay returned 200 without duplicates; conflicting replay returned
  SQLSTATE 23505, a new close returned 55000, cashier access returned 403, and
  the real disabled gateway returned 503. No successful response was mocked.
- The persistent integration database was checked afterward and remains at zero
  sales, register sessions, reconciliations and cash movements. Its tracked
  `POS_TRUSTED_WRITES_ENABLED=false` setting was not changed. The disposable
  evidence stack and its financial fixtures are preserved for inspection.
- E2E backup `pre-register-close-e2e-20261130205603.dump` (626122 bytes)
  passed `pg_restore -l` validation before mutation. Final focused close tests
  passed 22/22, the full suite passed 257/257, production build passed and
  `git diff --check` passed.
## Current-register read acceptance — 2026-12-02

- Migration 018 provides the authoritative current-register projection.
  Additive migration 019 wraps that read to include the opening staff display
  name; it does not change write contracts or calculate balances. Both were
  applied only to local integration `postgres` and disposable database
  `crystal_pos_read_acceptance_20261202`. Authenticated execution is granted;
  anon and service-role execution are denied.
- The previous host-connectivity failure was environmental: the integration
  Kong container has no host port mapping, and Windows excludes ports
  56418-56517, including configured 56421. The configured project URL/key were
  validated by genuine Auth. Temporary loopback routing to the correct
  integration Kong resolved access; temporary acceptance services are stopped.
- Genuine owner/cashier Chromium sign-in and signed API reads passed on the
  persistent integration DB's real empty state (10 successful database-backed
  reads). The UI showed no register, invented balance, stale session, or demo
  fallback. Refresh, network error, Demo Mode isolation/denial, desktop/mobile
  layout, and zero financial write requests passed.
- Non-empty browser acceptance used only disposable database
  `crystal_pos_read_acceptance_20261202`. Its synthetic open session and
  movements returned expected cash 120.00 and opener name to the owner; cashier
  received no movement history. The fixture was then closed through the
  existing trusted RPC in that clone only: expected/count/discrepancy were
  120.00/119.00/-1.00. Owner reconciliation and cashier redaction both passed
  Chromium acceptance (10 successful reads each for open and closed runs).
- Missing/malformed credentials returned 401; inactive and nonstaff identities
  returned safe 403 responses in genuine HTTP checks. Expired-token HTTP
  rejection was not independently exercised. Owner/cashier role isolation was
  confirmed from the actual response as well as the UI. No transaction write
  endpoint was called by browser acceptance.
- Persistent integration `postgres` remains at zero sales, register sessions,
  cash movements and reconciliations. No other database workspace was touched.
  `ALLOW_REMOTE_SUPABASE=false` and
  `POS_TRUSTED_WRITES_ENABLED=false`; register-close activation remains
  disabled by default.
- Final regression: full suite 262/262 passed, production build passed,
  focused read/auth tests 29/29 passed, browser acceptance script syntax and
  `git diff --check` passed.

## Previous checkpoint next action (2026-12-02)

1. Keep financial-write gates disabled; review and apply read migrations
   018-019 through the approved rollout process to the intended non-production
   environment, then repeat signed owner/cashier acceptance there before any
   production rollout.

## Simplified shared-shop/offline foundation — 2026-12-03

- The verified PostgreSQL transaction contracts and historical evidence remain
  intact. No migration, database mutation, catalog import or deployment ran.
- A new optional `shared` access mode replaces employee-facing login with one
  server-verified shop passcode. The server exchanges server-only shared-account
  credentials for ordinary signed Supabase user tokens and requires that
  identity to retain an active owner membership. It does not use a service-role
  client for business transactions. Staff administration is no longer linked
  from normal navigation; legacy staff contracts remain preserved until the
  replacement receives runtime acceptance.
- Shared access and offline synchronization are default-off. Configuration now
  requires a scrypt passcode hash, one dedicated shared Auth identity, an
  approved managed Supabase target and explicit remote/write gates.
- IndexedDB now has a durable operation queue and catalog snapshot store.
  Requests retain their original operation UUID, reject conflicting UUID reuse,
  keep network failures pending, mark business conflicts for attention, retain
  synchronized results and support recovery export. Reconnect and visibility
  events trigger bounded sequential replay through the existing trusted RPC
  gateway; the UI exposes Online/Offline/Syncing/Sync Failed state and manual
  retry for retryable pending operations.
- Operational checkout can use the last synchronized catalog while offline and
  queue an offline sale. It explicitly reports that the sale is pending and
  does not claim stock deduction or a committed receipt until the server accepts
  it. No local financial fallback was added.
- The service worker caches the simplified application shell but never API or
  Supabase responses. Product/business snapshots remain in IndexedDB.
- Focused shared-access/offline tests passed 31/31. Full application suite
  passed 273/273 and the production build passed.
- Real two-profile, managed-database, offline/reconnect and simultaneous-sale
  acceptance has **not** run. Current gates remain disabled, the approved Baby
  Care catalog is empty, and no operational stock/cost data exists. The server
  passcode limiter is process-local; deployment needs platform/WAF or managed
  durable rate limiting before public exposure.

## Next action (updated 2026-12-03)

1. Provision an isolated managed Supabase acceptance project and one dedicated
   shared-shop Auth identity, apply the already-reviewed migrations through 019
   once, configure the shared/passcode/offline gates only there, and run genuine
   two-browser online/offline/reconnect conflict acceptance before enabling any
   production write gate.

## Inventory + Finance simplification — 2026-12-03

- Normal authenticated navigation now exposes only Inventory, Sales, Finance
  and Reports. Products/backup and purchasing/receiving are grouped under
  Inventory; sales history/returns are grouped under Sales; expenses and cash
  register tools are grouped under Finance. Staff, technical audit and advanced
  register routes remain preserved but are not normal navigation entries.
- Operational expenses now use an owner-authorized, narrowly projected signed
  read endpoint plus the existing `trusted_record_expense` and expense-category
  RPCs. A retry retains its operation UUID; offline/network submissions may be
  durably queued only when the existing offline feature flag is enabled, and
  the UI never reports a pending expense as committed.
- Shared-mode product editing now fails closed. The existing device-local
  editor remains available only for isolated/demo use until a reviewed shared
  product/item/variant/price mutation contract exists. No product, price, stock
  or database record was created in this pass.
- Focused core/security checks passed 36/36. Full application tests passed
  276/276, the production build passed and `git diff --check` passed.
- Real managed-database expense acceptance, authoritative inventory/history and
  report reads, product administration, purchases/returns UI integration and
  two-device synchronization acceptance remain pending. All financial write
  gates remain disabled by default.

## Shared product/variant/price administration — 2026-12-03

- Existing device-local product editing remains isolated to Demo/local mode.
  Operational shared editing now uses the owner-authorized
  `trusted_manage_product` contract and protected `/api/products` reads.
- Migration 020 is prepared as a minimal forward-only product contract. It
  preserves item and variant IDs, performs idempotent create/update retries,
  adds case-insensitive authoritative SKU/barcode indexes, exposes inactive
  records only to owner reads, and rejects stale item/variant revisions.
  Pack-quantity changes are rejected when inventory, purchase, sale or movement
  history exists.
- The Inventory product editor sends optimistic revision timestamps for edits
  and activation changes. It refreshes from the shared database after a
  committed result and does not mutate stock or acquisition cost.
- The dedicated product-admin and general trusted-write gates remain disabled.
  Disposable acceptance passes stable IDs, identical replay, price updates,
  duplicate validation, owner authorization, cashier denial, stale-edit conflict
  and unchanged stock/financial counts.
- Cross-device browser persistence, real signed owner HTTP mutations and real
  non-empty managed database acceptance remain not run. No operational product,
  stock, cost or sale record was created.

## Shared database product acceptance — 2026-12-03

- Persistent isolated target: local Docker project
  `crystal-pos-db-integration`, database `postgres`, container
  `supabase_db_crystal-pos-db-integration`, API port 56421 and PostgreSQL port
  56422. The 56421 host port was reached through a temporary loopback proxy
  because the integration Kong container has no host port mapping. The proxy
  and test dev server were stopped after acceptance.
- Pre-migration custom backups were created before migration 020:
  `pre-020-20261203-231513-full.dump`,
  `pre-020-20261203-231513-public.dump`, and
  `pre-020-20261203-231513-auth-users.dump`. `pg_restore --list` validation
  passed. Migration 020 was applied once to this isolated integration database.
- Verified migration 020 state: `trusted_manage_product(jsonb)` exists;
  authenticated EXECUTE is granted; anon and service-role EXECUTE are denied;
  both case-insensitive SKU/barcode indexes exist; owner/cashier item and
  variant read policies are enforced. Persistent catalog counts are 4 items,
  4 variants and 4 price rows. Synthetic test rows only; inventory balances,
  inventory movements, sales, sale lines and cost pools remain zero.
- Genuine owner HTTP acceptance passed create, price update, deactivate,
  reactivate, identical replay and persisted readback. Cashier, outsider and
  missing-bearer mutations returned 403/403/401. Duplicate SKU and barcode
  returned 409. Stale revision updates returned 409. Browser profile A created
  synthetic products; profile B read the same records; A price changes appeared
  after B refresh; simultaneous stale edits were rejected; archive/reactivate
  passed; the reactivated product appeared in POS search. Browser mobile layout
  remained within the isolated 390px acceptance profile.
- Migration 020 and browser acceptance did not change stock, historical sales,
  sale lines or acquisition/cost pools. The direct synthetic rows remain clearly
  identified in the isolated database only. Product gates and general trusted
  write gates were restored to disabled after acceptance.
- Real managed Supabase deployment, cross-device public network synchronization,
  and expired-token acceptance remain blocked. The next task is provisioned
  managed acceptance infrastructure and Stock Receiving may begin only after
  that approval.

## Final launch-readiness audit — 2026-12-04

- Deployment remains not configured for Vercel or a managed Supabase project.
  The minimum approved configuration is the publishable Supabase URL/key,
  shared-shop passcode hash and dedicated owner Auth identity, with
  `ALLOW_REMOTE_SUPABASE=true` and write gates disabled until managed acceptance.
  `next.config.js` now adds no-store-independent security headers for
  no-sniffing, frame denial, referrer policy and restricted browser sensors.
- Added an owner-only authenticated shared-database JSON backup endpoint and
  Manage Products download. Its scope covers products, variants, prices,
  inventory, movements, cost pools, suppliers, purchases, sales, returns,
  refunds, expenses, register/cash records and idempotency/audit data.
  Browser JSON/CSV backups remain supplemental; Supabase/PITR is still the
  external managed restore authority.
- Added a disposable PostgreSQL backup/restore verification script. It creates
  an isolated clone and proved source/restored item, inventory, sales, return
  and expense counts match. It does not reset or mutate the source database.
- Shared passcode unlock uses server-side scrypt verification, owner identity
  membership checks, ordinary signed sessions and no service-role/browser
  secret path. Vercel forwarded address is preferred for IP buckets. The
  process-local limiter is not durable/public-DDoS protection and remains a
  launch blocker for public deployment. Supabase session refresh/revocation
  and server expiry need managed acceptance.
- Remaining launch blockers are configuration and business data, not a
  completed code blocker: approved managed Supabase/Vercel environment,
  dedicated shared owner Auth identity and passcode hash, applied migrations
  005-020 in managed order, real backup/PITR policy, public DNS/domain,
  approved opening stock/prices/costs and final owner decision on write-gate
  activation. No managed public cross-device, expiry or concurrent-sale
  acceptance has been claimed.

## Managed deployment preparation — 2026-12-04

- No approved managed Supabase project or Vercel account/project is available
  in the local repository/CLI environment. Supabase and Vercel CLIs are not
  installed locally; no managed resource was created or modified.
- Repeated migration rehearsal passed on a fresh disposable database:
  baseline plus migrations 001, 004, 002, 005-020 were applied sequentially
  with no parser or prerequisite error. Core checkout, product, register,
  register-open staff and staff-admin RPCs were present after rehearsal.
  A later legacy 8D.2A smoke asset stopped on a positional close-RPC grant
  expectation superseded by migration 017 and was not counted as migration
  failure or production deployment evidence.
- Disposable backup/restore verification passed with source/restored counts
  matched for items, inventory, sales, returns and expenses. The reusable
  restore script recreates auth.uid() before public policy restore.
- Controlled Vercel variables are documented in `.env.example` and README:
  remote Supabase URL/anon key, shared-shop passcode hash and server-only
  shared Auth credentials, with all trusted write gates initially false.
  No secret value is stored in the app or printed. Server-only
  `SUPABASE_SERVICE_ROLE_KEY` is not required for the shared-passcode path
  and must not be exposed as a `NEXT_PUBLIC_*` value.
- Security blockers remain durable public rate limiting, expiration/revocation
  acceptance and public DNS/domain approval. The current in-process passcode
  limiter is test-only protection, not a durable multi-instance Vercel limiter.
- Controlled deployment sequence: owner configures managed Supabase and Vercel,
  captures/restores a managed backup, creates the owner identity and passcode,
  rehearses migrations 001-020 in an isolated managed database, enables only
  the tested write gates in a staging environment, executes the managed
  product-to-profit acceptance flow, then disables or enables the exact final
  gate set in production. No deployment or production write is ready until
  those approvals and a successful managed acceptance are recorded.

## Managed staging access stop — 2026-12-04

- No managed Supabase access token or project ref is configured. A direct
  `supabase projects list` check returned: access token not provided.
- Supabase CLI and Vercel CLI are not installed as system commands. No
  `.vercel` project link or Vercel project IDs exist in the repository.
- `npx vercel projects ls` could not start because the npm cache reported a
  compromised lock; it is not evidence of Vercel authentication or access.
- No managed project was created, linked, migrated, deployed or written.
- The only remaining owner actions are:
  1. provide/authorize an approved Supabase staging project and access token;
  2. approve and link an existing Vercel staging project;
  3. supply project-scoped public environment values and server-only secrets
     through the hosting dashboards, never through chat or repository files;
  4. approve staging write-gate activation and synthetic acceptance.

## Sales, COGS, returns and profit acceptance — 2026-12-04

- Reused existing `trusted_checkout`, `trusted_return`,
  `trusted_consume_inventory_cost`, `trusted_restore_inventory_cost`,
  `inventory_cost_pools`, sale/line, return/refund, expense and idempotency
  contracts. No duplicate financial tables or calculation engine was added.
- Operational Sales, Financials and POS integration now reads shared
  PostgreSQL state. Pack/loose checkout restriction was removed because the
  existing trusted checkout RPC already authorizes pack, loose and unit lines.
  Sales returns use the trusted operation for operational mode. Reports now
  calculate net sales, refunds, COGS, COGS restored by resellable returns,
  gross profit and operating/net profit from committed database records.
- In an isolated clone, a weighted-average scenario committed 10 packs at 100
  plus 10 packs at 120, sold 12 packs at 180, and returned 2 resellable packs.
  Independent database verification passed: one sale, revenue 2160.00, COGS
  1320.00, refund 360.00, remaining cost pool 10 packs at 110.00 average,
  adjusted COGS 1100.00, net sales 1800.00, synthetic expense 50.00 and net
  profit 650.00. Checkout and return replay preserved one record and one refund.
- Signed owner checkout, replay, return, replay and financial reads passed
  through the isolated app/API/clone. Cashier checkout was denied 403.
  Insufficient-stock and unauthorized mutation unit boundaries remain covered
  by focused and SQL/RPC tests.
- Two Chromium profiles passed owner sale commit, shared Sales and Financials
  refresh, a real browser partial resellable return, inventory refresh, and
  desktop/390px layout. Browser return replay was not separately rerun.
- Test write gates were restored disabled and temporary REST/Auth/app services
  were stopped. The persistent integration database and historical sales/COGS
  evidence were not modified by browser or signed acceptance.
- Managed/public cross-device deployment, expired-token browser acceptance,
  damaged/full-return browser acceptance and concurrent dual-sale browser
  contention remain unexecuted. The next smallest launch task is managed
  environment approval and one final browser-to-managed-database lifecycle.

## Stock receiving and purchase acceptance — 2026-12-03

- Reused the existing `trusted_receive_stock`, `trusted_finalize_purchase`,
  `trusted_apply_inventory_delta`, `inventory_cost_pools`, purchase invoice,
  supplier and idempotency contracts. No duplicate stock ledger, costing system,
  migration or historical table was added.
- Inventory now has a protected owner-only `/api/inventory` read projection for
  balances, movements, cost pools, suppliers, purchase invoices and invoice
  lines. The Inventory and Purchases pages refresh committed database data after
  authoritative receive/finalize operations. Offline receiving remains queueable
  through the existing operation queue and never claims a commit before replay.
- Genuine isolated owner HTTP acceptance passed direct pack receiving, identical
  receive replay, finalization as a purchase, purchase replay, purchase
  history/readback, and conflicting/invalid/cashier rejection. A direct 3-pack
  receive and a separate 4-pack receive plus a 2-pack finalized purchase
  produced a persisted 9-pack synthetic balance and acquisition cost 1820.00
  for one clearly synthetic variant. No sales or sale lines were created.
- Two Chromium profiles passed real owner browser receiving, refresh visibility,
  cost/purchase-history rendering and 390px mobile containment. The Inventory
  table wrapper was corrected to prevent horizontal page overflow.
- Test write gates were restored to disabled. Temporary integration proxy/dev
  server are stopped. Source integration data retains synthetic catalog/stock
  evidence only; no historical sale or COGS record was changed.
- A pre-stock custom backup was created and `pg_restore --list` validated. Full
  real purchase browser finalization, cross-device public network acceptance,
  and pack-to-piece sale-cost consumption remain pending managed/infrastructure
  blockers. The next smallest task is a managed stock/purchase acceptance
  environment, then Sale-to-COGS/return verification.

## Historical register-close checkpoint details

1. Keep all persistent/production financial-write gates disabled. Register-close
   browser-to-gateway-to-PostgreSQL acceptance is complete in the dedicated
   disposable stack; the next safe task is an activation decision plus an
   authoritative current-register read model before any persistent rollout.
2. Migration 017 review, disposable acceptance and controlled isolated
   integration application are complete. The
   migration now validates its prerequisites and exact JSON envelope before
   typed parsing, rejects client-authoritative extra fields, attributes the
   opener/closer in the audit, and explicitly denies anon/service-role access
   plus authenticated access to the legacy positional function.
3. `scripts/phase8d3-accept-register-close-017.ps1` now
   verifies the healthy local integration identity and 016/017 state, clones
   `postgres` with `pg_dump` into a uniquely named disposable database, applies
   only 017 there, and runs rollback-only replay/conflict/ACL assertions plus a
   bounded two-session `pg_blocking_pids()` close race. It never drops a
   database and leaves the integration source untouched.
4. Runtime acceptance on 2026-11-30 created disposable evidence database
   `crystal_pos_close_017_20261130113106` and passed sequential and concurrent
   PostgreSQL assertions. Sequential coverage verified successful close,
   identical replay, conflict SQLSTATE 23505, cashier denial SQLSTATE 42501,
   invalid authoritative input SQLSTATE 22023, expected cash, one audit and
   reconciliation, owner attribution, and legacy/service-role denial. The
   concurrent loser returned SQLSTATE 55000 (`register session is not open`),
   blocker pair `21659|21631` was observed, and no deadlock/timeout occurred.
   Final committed evidence is one reconciliation, one audit, one completed
   operation, expected cash 30.00 and discrepancy 0.00.
5. Before applying 017, a timestamped full custom archive and application
   recovery set were created under
   `C:\projects\crystal-pos-db-integration\backups` with prefix
   `pre-017-20261130-114846`. SHA-256: full
   `B5117BC55BFE6D86E1CFD29A9BB49B4C69AC68F3335301476B90048A6DC4E4C0`,
   public `115D3DBAEB110BA3784E8407B547ACB9A8678B02906EF17ED69BBD28E3F83CD7`,
   auth-users `D4912608B36425E03C51C94922DBDC23688094F604B16FD7008CA5C6365845CA`.
   Recovery was proven in preserved database
   `crystal_pos_pre017_restore_20261130114846` (016 present, 017 absent, zero
   sales).
6. Migration 017 SHA-256
   `08058D6688CB661F0AB0C3E0291538031671B10F7E51158A62C19FE84B1FB966`
   committed once to local integration `postgres`. Post-application ACL/RLS
   checks passed: exactly one JSON RPC, authenticated execute only, anon and
   service-role denied, legacy positional RPC denied, register/reconciliation
   RLS retained. All baseline counts were unchanged: zero items, variants,
   sales, sessions, cash movements and reconciliations; audit/idempotency counts
   remained 38.
7. Genuine signed runtime checks passed after application. Direct PostgREST RPC
   proved owner authorization via non-mutating SQLSTATE 22023 and cashier denial
   via 42501. The existing signed Auth smoke passed. Application close-register
   gateway results were missing 401, malformed 401, signed owner disabled 503,
   cashier denied 403. No financial transaction was created. The gateway's
   migration block and both trusted-write environment gates remain disabled.
8. Read-only post-application inspection confirmed container
   `supabase_db_crystal-pos-db-integration` healthy, database `postgres`, 016
   and 017 present and zero sales. Focused
   migration/gateway tests passed, PowerShell syntax passed, and the full
   application suite passed 250/250. The close-register gateway remains blocked
   and trusted financial-write gates remain disabled. Earlier failed disposable
   clone attempts were preserved for diagnostics; no database was dropped.
# Final single-device offline browser acceptance — 2026-12-05

## Release installation and backup instructions

- Build and serve the production app with `npm run build` followed by `npm run start -- -p 3101`, or deploy the reviewed build to the approved HTTPS host. Open the site once while online, visit the required Inventory, Sales, Finance and Reports screens, and wait for the service worker to become active before disconnecting the network.
- The installable manifest uses standalone display mode and includes verified 192x192 and 512x512 PNG icons. The service worker caches the application shell and assets; IndexedDB remains separate and is not cleared by service-worker updates. A browser/PWA can then reopen the warmed app offline.
- Business data is device-local in IndexedDB. Use Products & backup → Download backup regularly and store the JSON outside the browser/device. Restore only a validated Crystal Shop backup: the UI shows record counts, requires explicit confirmation, downloads a pre-restore backup first, then persists and reloads the restored document.
- There is no cloud synchronization, account system or cross-device consistency in this release. A browser-profile/device loss without an external backup is unrecoverable; native OS installation-prompt behavior depends on the HTTPS/browser host and was not separately automated.

- Real Chromium acceptance passed with two fresh persistent profiles against the local production build at `127.0.0.1:3101`; no API mocks, Supabase, Docker or cloud services were used.
- Online warm-up cached the PWA shell, then the primary profile was taken offline. The UI created a synthetic Baby Care product/variant with pack and loose prices, received 2 packs at Rs. 40 and 10 loose pieces at Rs. 5, sold one pack plus one loose piece, and persisted the sale in IndexedDB.
- Verified financial report after a partial loose-piece return and Rs. 10 digital expense: gross sales Rs. 112, known COGS Rs. 40, refunds Rs. 12, gross profit Rs. 60, operating expenses Rs. 10 and net profit Rs. 50. Inventory remained 1 pack and 9 loose pieces with cost layers intact.
- Double-submit protection produced one sale; an attempted two-pack sale against one remaining pack was rejected for insufficient confirmed stock with no second sale. Offline reload and mobile (390px) Inventory/POS/Financials layouts passed without horizontal overflow.
- Full JSON backup downloaded from the first profile and restored into a clean second profile while offline. Restored sales, inventory and financial report were verified. Profiles and backup evidence remain under the OS temp directory for inspection.
- Confirmed UI fixes: local-only register actions are allowed without an Auth owner; local return/expense/purchase/register success states now await IndexedDB persistence; POS cart metadata wraps on mobile.
- Browser acceptance script: `tests/browser/localOffline.acceptance.mjs`. Static/unit and production validation remain required after this final change; cloud/account runtime remains intentionally unused in single-device mode.
