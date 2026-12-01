# Phase 8B.2 transaction verification plan

This is a test plan for the persistent synthetic PostgreSQL environment. It is
not a migration and must not be treated as evidence that database execution
has passed.

## Required database scenarios

Run only after reviewed trusted database functions exist and the local testing
database has been initialized with synthetic data:

1. Opening stock, receiving, pack opening, adjustments and stock deductions.
2. Single-line, multi-line and mixed pack/loose checkout.
3. Authoritative price and discount validation, including owner approval.
4. Cash settlement, change, open-register requirements and underpayment denial.
5. Idempotent retry, conflicting operation replay and unauthorized replay access.
6. Rollback after a forced intermediate failure.
7. Immutable sale and cost snapshots after catalog changes.
8. Two concurrent checkouts against one remaining stock unit.
9. Checkout versus adjustment on the same inventory pool.
10. Append-only movement, cash and audit records.

Each scenario requires positive fixtures before testing denied access. Every
assertion must verify both the expected result and the unchanged state after a
rejected transaction. PostgreSQL-level locking, rollback, RLS, grants,
function ACLs and idempotency remain unexecuted until the persistent local
database is available.

## Application contract boundary

`lib/trustedTransactions.js` is a pure state-transition contract used by
synthetic tests only. It has no persistence or network path, and
`trustedTransactionTestBoundary` explicitly reports `writesEnabled: false` and
`databaseVerified: false`. It is not connected to POS, inventory, checkout,
Supabase, or cloud synchronization.
