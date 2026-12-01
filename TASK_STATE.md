# Current Task State

Updated: 2026-11-30

## Completed code state

- Phase 8D.3 secure foundation remains default-off.
- Application tests: 257/257 passed at the latest full run.
- Focused Auth/staff security tests: 40/40 passed.
- Production build passed.
- Migrations 016 and 017 are applied only to the isolated integration database.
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

## Next action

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
