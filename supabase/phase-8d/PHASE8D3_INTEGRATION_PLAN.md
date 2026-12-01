# Phase 8D.3 protected application integration

This plan reflects the current code, not a replacement architecture. Database
writes remain disabled until signed-token acceptance tests and operational
integration acceptance pass. Phase 8D.2D is complete.

## Current boundary

- `pages/pos.js` saves ordinary business sales to device storage through
  `lib/store.js`; pack/loose checkout is demo-only.
- Inventory, returns, purchases, expenses, register and financial pages use
  local or isolated demo modules. They do not call trusted PostgreSQL RPCs.
- `lib/trustedTransactions.js`, `lib/trustedReturns.js`,
  `lib/trustedPurchases.js` and `lib/trustedFinance.js` are synthetic contract
  references used by tests, not production persistence.
- `/api/auth/profile`, `/api/catalog` and `/api/staff` are read-only bearer-token
  routes. `/api/transactions/[operation]` is a default-off, allowlisted server
  gateway for the verified RPCs; no application workflow calls it yet.
- `lib/trustedRpcClient.js` is the fail-closed browser transport. It refuses
  disabled, demo, offline and unauthenticated writes, retains the caller's
  operation ID and performs no automatic retry or local fallback.
- `lib/supabase.js` hard-disables cloud writes and `lib/sync.js` installs no
  automatic replay.
- The public price list now reads a server-side, read-only projection of
  `C:\projects\e-com-nextjs\data\products.json`. This is catalog display only:
  it creates no POS products, variants, stock or costs.
- Both browser and server Supabase clients reject remote URLs by default. The
  dedicated local integration target is separate from all verified databases.
- The catalog adapter and local HTTP endpoint are agent-verified with 23
  available source products. Signed Auth/PostgREST remains unexecuted because
  the isolated integration stack has not completed its first startup.

## Required sequence

1. **Close database gates.** Complete: concurrency, security, fresh installation
   and populated synthetic legacy preservation are host-verified. Resolve the
   register-close idempotency/audit decision before that operation is enabled.
2. **Verify real signed authentication.** Against the isolated local Supabase
   stack, use real owner, cashier, inactive and unauthorized JWTs through
   PostgREST/RPC. Confirm expiry, refresh, logout/revocation behavior, RLS,
   function ACLs and sanitized confidential responses.
   `scripts/phase8d3-auth-gateway-smoke.ps1` now provides the first
   non-mutating owner/cashier/expired/missing-token and default-off gateway
   checkpoint; host execution is still required.
   `scripts/phase8d3-auth-gateway-smoke.ps1` now provides the first
   non-mutating owner/cashier/expired/missing-token and default-off gateway
   checkpoint; host execution is still required.
3. **Add a disabled server mutation gateway.** Implemented. The Pages Router
   gateway creates request-scoped Supabase clients using only the publishable
   key plus the caller's bearer token. `POS_TRUSTED_WRITES_ENABLED` is
   server-only and defaults off. Client actor, role and authoritative timestamp
   fields are rejected.
4. **Map narrow operations.** Add one route/adapter per trusted RPC family:
   inventory, checkout, returns, purchases/payments, expenses and register.
   Validate request shape, preserve operation IDs, call the existing RPC
   signature, whitelist response fields and map SQLSTATEs to safe UI errors.
5. **Integrate incrementally.** Start with register opening and checkout in the
   isolated environment, then returns, purchases/payments, inventory and
   expenses. Keep demo storage isolated. Do not replay local historical sales
   automatically or merge them with trusted server records.
6. **Replace reads deliberately.** Add authorized server projections for
   inventory, sale history, supplier liabilities, register state and owner
   financial reports. Do not expose acquisition costs, minimum prices, audit
   payloads or supplier balances to cashier views.
7. **UI transaction states.** Disable duplicate submits while pending, retain a
   stable operation ID across retry, distinguish committed replay from new
   success, preserve forms after failure and refresh authoritative state after
   commit. Never infer success from a network timeout.
8. **Acceptance testing.** Test real JWT/RPC calls, route error mapping,
   idempotent retry after connection loss, multi-device contention, closed
   register behavior, offline refusal, PWA cache exclusions and rollback. Keep
   `CLOUD_WRITES_ENABLED` false until owner acceptance and migration backup/
   recovery rehearsals pass.

## Known blockers

- Phase 8D.2D is host-verified, including fresh database
  `crystal_pos_fresh_8d2d` and populated legacy database
  `crystal_pos_legacy_8d2d`.
- `trusted_finalize_purchase(jsonb)` creates an invoice and accepts no draft
  purchase ID. The current UI draft is local form state, so initial integration
  can submit it directly. A persisted-server-draft workflow requires a separate
  approved contract extension.
- `trusted_close_register(uuid,uuid,numeric,text)` has a unique reconciliation
  operation ID and locking, but unlike other public RPCs it does not use the
  shared operation-result table or create an audit event. This must be accepted
  or corrected additively before operational integration.
- Final cashier permissions, manual cash movement approval, discrepancy
  accounting, refund exceptions and acquisition-accounting policy remain owner
  decisions.
- The legacy source schema has no historical supplier/purchase model, so no
  migration mapping for those nonexistent source records is claimed.
- There is no approved mapping from e-commerce numeric product IDs to POS
  product-variant UUIDs. E-commerce owns public descriptions/images/prices;
  POS owns stock, acquisition cost, sales and returns. Order-to-stock sync is
  not implemented, so e-commerce orders must not independently mutate POS
  inventory.
- The isolated Phase 8D.3 stack and synthetic Auth accounts are prepared by
  script but not yet created; initial startup stopped during image downloads.

Production remains NO-GO until these gates close.

## 2026-11-27 integration checkpoint

- Isolated schema/Auth provisioning is complete through migration 015. The
  business database is empty and remains synthetic-only.
- Runtime catalog input is a POS-owned approved export. Its current approved
  count is zero; 14 known Baby Care source records still lack approved POS
  mapping/stock/cost inputs. Sports and Furniture are excluded.
- Password recovery is implemented. Signed Auth acceptance is still pending
  because Docker Desktop was unavailable on the last corrected smoke attempt.
- Staff account creation and role/activation updates require an audited
  owner-only additive contract; migrations 001-015 do not provide it.
- Register close idempotency/audit and persisted purchase drafts remain the
  previously documented contract decisions. Operational writes stay disabled.

## Prepared continuation contracts (2026-11-27)

- `016_trusted_staff_administration.sql` is prepared and unapplied. It covers membership only; GoTrue invitation remains a recoverable server-only workflow because Auth creation and membership mutation are not one PostgreSQL transaction.
- `017_register_close_idempotency_audit.sql` is prepared and unapplied. The gateway stays blocked until replay, conflict, audit and permission checks pass on the isolated integration target.
- Register opening and checkout UI paths now use the caller-token RPC gateway and never fall back to local financial persistence. `POS_TRUSTED_WRITES_ENABLED=false`, `NEXT_PUBLIC_POS_TRUSTED_WRITES_ENABLED=false`, `POS_STAFF_ADMIN_ENABLED=false` and `NEXT_PUBLIC_STAFF_ADMIN_ENABLED=false` remain required defaults.
- Non-empty catalog exports require explicit envelope and record approval. No approved variants exist, so operational checkout remains intentionally unavailable.
- Acceptance order: restore Docker Desktop Linux engine; resume and verify the isolated stack; run signed Auth smoke; apply/test 016 only on that target; apply/test 017 separately; then enable one test-only gate at a time for register and checkout acceptance.
