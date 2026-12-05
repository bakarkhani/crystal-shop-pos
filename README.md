# Crystal Shop POS

Next.js Pages Router application. The public price list works without accounts; POS is a device-local log. Shared inventory and cloud writes are disabled. This is not a production release.

## Safe local development

Run commands from this directory (the folder containing package.json):

```powershell
npm ci
npm test
npm run build
npm run dev
```

For isolated testing, leave NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY blank in your local environment file. Restart/rebuild after changing them. Use a fresh browser profile or unused localhost port and synthetic data. Do not connect production. No SQL is run by the app or build. Development does not register a service worker; use a fresh origin to avoid a previously installed worker. `npm start` serves a completed production build. There is no lint script or configured standalone linter.

Only a separate, verified test project may be configured later. `.env.example` documents the two optional public variables. Use only the publishable/anon key. Never place a privileged key, password or database credential in a NEXT_PUBLIC variable. Never share environment files or backups in Git/chat. Remove obsolete NEXT_PUBLIC_ADMIN_* variables: they are unused. There is no default login and no password-hashing setup command.

## Implemented behavior

- Public search groups active device-catalog products by category and shows selling prices. Internal notes, costs, stock and sales are not rendered. This catalog is local, not a reconciled cloud catalog; existing seed prices have not been changed or certified as approved.
- POS snapshots product identity, name and price into receipt lines. Quantity controls, rounded totals, cash and change are checked before saving. Empty, invalid and underpaid checkouts are blocked. The save boundary checks amounts again and reports blocked/full storage without clearing the cart.
- A checkout uses one stable sale ID, including across refreshes via tab session storage. Retrying that ID returns the original receipt. No automatic submission occurs on refresh. Separate tabs are separate checkouts; localStorage is not a transactional multi-device database. Concurrent different-tab saves remain a release blocker.
- Owner UI: product creation/editing, archive/restore, CSV import preview, CSV export, device backup, Sales History filters/summaries/receipts, pending-sales export and staff listing. Staff UI: operational POS only. Financial history, costs, catalog editing and staff controls are owner-only in the UI.
- Historical sale snapshots are never repriced or migrated by display code. Damaged sale records show warnings. Unreadable collections block writes rather than replacing them with seeds or empty data.
- Cloud catalog upload, sales upload, staff mutations and background replay are disabled in code, regardless of environment configuration. Read-only owner cloud downloads still offer review/backup and merge products without deleting device-only products or touching sales. Do not configure cloud before its security review.

## Explicit demo loading

Catalog reads never insert sample records. Missing/empty catalogs stay empty, and existing catalogs (even records named like samples) remain business data until the owner explicitly manages them.

Open **Demo settings** > **Load Demo Data**, review the confirmation, then load the existing sample catalog into separate storage. The tab reloads in **Demo Mode**, with a visible indicator. Public demo setup/price viewing is available without accounts; POS, financial history and private management still require their existing sign-in/role checks. Demo Mode does not bypass authentication or create accounts. Authentication/staff membership remain real account infrastructure, not demo records.

- Business collections retain `crystal_items`, `crystal_sales` and all existing inventory/settings/recovery keys. Demo products and sales use only `localStorage["crystal_demo_workspace_v1"]`, with an explicit app/version marker. No inventory operations are implemented or activated.
- `sessionStorage["crystal_demo_mode_v1"]` selects the dataset for the next full page load. Mode stays fixed for a document's lifetime, so pending callbacks keep their original boundary. Demo carts use `crystal_demo_checkout_v1`; business carts retain `crystal_checkout`. Switching back restores business views without merging records.
- Sample IDs are copied into `demo-...` IDs and sample names get `[Demo]` labels. No existing business IDs are renamed. Repeated loading adds only missing samples and keeps demo edits/sales. No units, costs, conversions or stock quantities are guessed.
- **Clear Demo Data** requires confirmation and clears only the recognized demo document's product/sales arrays and this tab's demo cart. Business records/settings/recovery are untouched. Unreadable/unrecognized demo documents are preserved rather than overwritten; recovery requires manual review. Other open demo tabs can retain their own carts; reload them after reset.
- Demo transactions never enter pending-sale exports/business sync queues. Cloud catalog/sales operations and CSV import are blocked in Demo Mode. Demo CSV export is disabled to avoid confusing it with a business catalog export. Demo backups contain only demo storage and have a `DEMO-` filename; business backups exclude demo storage. Cloud mutations and automatic replay remain disabled globally.

Writes to the single demo document are atomic at the individual storage-key level; read/modify/write sequences are not cross-tab transactions. Concurrent demo edits/resets may conflict, just as existing business localStorage writes can. Use one tab per dataset while testing. All future inventory/recovery features must explicitly use the same boundary before being offered in Demo Mode. No real Supabase or browser integration pass is implied by unit tests.

## Authentication and security gate

Supabase email/password sign-in remains the only authentication mechanism. Its SDK persists the user session in browser storage. Local session/user data is used only to transport the access token; `GET /api/auth/profile` verifies it with Supabase `auth.getUser(token)` and looks up current staff membership using the verified ID. Cached/browser-supplied roles are not proof. Missing/deactivated membership, missing tokens and verification failures deny access.

Existing remote reads now use server-authorized GET routes: `/api/catalog` and `/api/staff` require owner membership on every request. Requests need an Authorization bearer header; missing/invalid credentials return 401, unauthorized roles 403, unavailable verification/configuration 503 and unsupported methods 405. Responses and browser fetches are no-store; APIs are excluded from service-worker caches. The API client uses the same publishable/anon configuration with session persistence disabled. No service-role key, custom password system, signing secret or cookie was added. Browser requests omit cookies and refuse redirects. Demo selection grants no privileges; demo business reads remain blocked.

Logout blocks further current-document protected reads, discards pending read/profile/login responses, clears only the role snapshot and invokes SDK global/local logout. Business, demo, unsynced and recovery data are preserved. SDK auth events plus focus/visibility/online and a signed-in 60-second recheck update the UI. Previously copied bearer tokens may remain usable until expiry/provider invalidation; immediate server revocation is not implemented. If SDK logout fails completely, a reload can recover a still-persisted session. Real expiry/refresh/revocation must be verified against an approved test project.

**Server authorization is locally tested for these remote read routes, not certified against real Auth/RLS.** Page shells remain publicly served static UI. Checkout, catalog editing, Sales History, costs, CSV and backup/recovery remain browser-local with role-based UI guards; no artificial business-data API was introduced. Someone controlling the browser profile can still read or alter local data, including after logout. Private shared-device storage/server migration is a separate design task; do not delete unsynced data to hide it. Direct database API protection still depends on verified RLS: a pre-existing open database remains exposed regardless of the app's read facade/write switches.

One owner and two staff accounts must be created manually by the owner in a separate approved test project, with signup and anonymous sign-in disabled. Do not create accounts from guessed credentials. Follow [the exact baseline, migration, bootstrap, test and rollback procedure](supabase/chunk-4/README.md). Run only its read-only baseline first and review every result before any schema script. No migration or account creation was performed in this implementation pass. Phase A alone retains legacy open policies. Phase B is essential but its prepared policies still permit staff-wide sales reads; refine that policy to approved operational access and restrict future cost fields before claiming least privilege. Cloud writes must remain disabled until reviewed APIs provide server validation, atomic idempotency and catalog compare-and-set concurrency.

## Product model and inventory

Stable IDs and legacy fields remain compatible: `id,name,brand,category,size,price,note,updatedAt`. Optional fields are `active`, nullable `baseUnit`, `unitVerifiedAt`, nullable `cost` and `lowStockThreshold`. Unknown units stay null. Editing a unit clears verification unless explicitly confirmed by the owner; CSV never verifies a unit. Verification of a unit is not inventory readiness: conversions and reconciled stock remain unresolved. Archive instead of deleting IDs used by receipts.

No stock deduction, receiving, return, adjustment, opening stock or live inventory is enabled. Owner decisions on actual selling units, prices, costs, conversions, opening counts and thresholds remain open. See INVENTORY_DESIGN.md and CHUNK_6_PRODUCT_DECISIONS.md; do not infer them from seed data.

## Backups and CSV

Owner Manage > Export CSV preserves the original eight columns first, followed by active/base_unit/unit_status. Keep IDs unchanged when editing. Import previews updates, new IDs, missing IDs and errors; missing columns preserve existing values. Missing-ID rows require explicit inclusion. Duplicate IDs, invalid prices, duplicate headers and unclosed quotes are rejected/reported. Quoted commas, quotes and multiline fields are supported. CSV is a catalog interchange file, not a full backup: costs and thresholds are excluded.

Use Manage > Download backup or Sales > Download full backup before catalog changes. Business JSON files preserve raw crystal_* values, including malformed data, excluding legacy sessions, staff-role cache and the separate demo document. Supabase auth tokens are excluded because they use separate keys. Sales > Download pending sales exports local unconfirmed records for manual reconciliation; export does not upload or confirm them. Store backups privately. There is no automatic backup restore or automatic legacy-sales replay. Recover damaged data from copies under owner review; do not clear browser storage.

## Launch configuration

Deploy only after a managed Supabase project and dedicated shared-shop owner identity are approved. Configure on Vercel:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_ALLOW_REMOTE_SUPABASE=true`
- `ALLOW_REMOTE_SUPABASE=true`
- `POS_SHARED_ACCESS_ENABLED=true`
- `NEXT_PUBLIC_POS_ACCESS_MODE=shared`
- `POS_SHOP_PASSCODE_HASH`
- `POS_SHARED_AUTH_EMAIL`
- `POS_SHARED_AUTH_PASSWORD`
- `POS_TRUSTED_WRITES_ENABLED=false` until isolated acceptance
- `NEXT_PUBLIC_POS_TRUSTED_WRITES_ENABLED=false` until isolated acceptance
- `POS_PRODUCT_ADMIN_ENABLED=false` until isolated acceptance
- `NEXT_PUBLIC_POS_PRODUCT_ADMIN_ENABLED=false` until isolated acceptance
- `NEXT_PUBLIC_POS_OFFLINE_SYNC_ENABLED=false` until managed acceptance

Do not add `SUPABASE_SERVICE_ROLE_KEY` or any secret database credential to a
`NEXT_PUBLIC_*` variable. Keep write gates disabled until migrations 005-020
and the dedicated managed acceptance project are verified.

Before first deployment, create a pre-deployment database backup in Supabase,
run `scripts/verify-backup-restore.ps1` only against an isolated database, and
download the owner-only shared database backup from Manage Products. Browser
JSON/CSV exports supplement shared database backups; they do not replace
managed PostgreSQL point-in-time backups.

## Tests and remaining release work

`npm test` uses Node's built-in runner and synthetic in-memory storage; no real database is contacted. Tests cover auth controller failures/roles/logout, stable seeds, cart and payment validation, idempotent local save, CSV, legacy sales, sync planning and disabled application cloud entry points. Mock sync-engine tests are not proof of real database permissions or confirmed transactions. Build and verification results are recorded in PROJECT_PROGRESS.md.

Before production: review test baseline; export cloud and every device catalog/sales; reconcile IDs and pending records; manually approve migrations/accounts; verify all RLS/role/rollback tests; verify bearer-session expiry/logout behavior and implement financial database access restrictions; implement transactional sale API and optimistic catalog writes; test concurrent tabs/devices, account revocation and real role boundaries; approve the canonical public catalog; test phone/PWA/offline updates. Inventory activation is a separate owner gate after all product decisions and security prerequisites. Do not deploy the current app as secured production software.
