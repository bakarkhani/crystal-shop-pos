# Phase 8 — Server/database integration (defer until local workflows are stable)

## Status
Design/review only until the owner explicitly approves test-database changes. The current demo database is not a reason to skip the architecture, but it is not necessary to run migrations while building local workflows.

## Agent prompt
Read `00_READ_ME_FIRST.md`, `AGENT_HANDOFF.md`, and the security/inventory design docs. Produce an implementation design, not an applied migration.

Design:
1. Server-side session/authentication approach using secure HttpOnly cookies.
2. Server-protected operations for checkout, catalog mutations, staff management, inventory movements, and returns.
3. Least-privilege database roles/RLS: staff must not read owner-only costs/profit or unrestricted financial history.
4. Transactional checkout/stock movements with row locking or equivalent concurrency protection and idempotency keys.
5. Safe migration strategy, preflight checks, backup/restore plan, and rollback that cannot restore public “allow all” policies.
6. Integration tests against a disposable test project only after separate owner approval.
7. A migration sequence and explicit data-loss risks.

Critical known issue to account for: the prepared Phase B policy was reported to let all active staff read all sales and allow direct inserts without server validation. Do not reuse it unchanged. Do not assume old permissive policies are gone. Do not run SQL, connect to Supabase, create accounts, inspect `.env.local`, or enable cloud writes.

Return a reviewable design and list the exact approval needed before any database action.
