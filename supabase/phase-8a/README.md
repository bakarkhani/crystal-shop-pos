# Phase 8A database preparation

Status: **prepared, not executed**.

Files:

1. `001_schema.sql` — additive schema for variants, inventory, costing, idempotency, suppliers, purchases and audit events.
2. `004_domain_completion.sql` — additive schema for prices, sale/return snapshots, expenses, register accounting and legacy mappings.
3. `002_security.sql` — removes legacy open item/sale policies, denies direct client mutations, and prepares staff/owner RLS projections for all Phase 8A tables.
4. `003_verification.sql` — read-only checks for objects, grants, policies, constraints and function ACLs.

Execution gate:

- First run the existing `supabase/chunk-4/00-capture-baseline.sql` against a disposable test project and save its results.
- Confirm the Phase A staff/helper foundation is present and that no production or business rows are in the target.
- Review the generated SQL and baseline differences before applying `001`, `004`, then `002` in one reviewed test migration.
- Run `003` and the Phase 8B transactional tests. Do not execute these files against production.

Current verification status (2026-11-17): execution is blocked in the Codex sandbox. Docker CLI is present, but Docker context metadata and the named pipe are denied by the sandbox; Supabase CLI resolution did not complete. No stack or SQL was run. This must be re-run from a terminal that can access Docker Desktop's `desktop-linux` context.

Manual fallback: from a normal Windows PowerShell terminal run `powershell -ExecutionPolicy Bypass -File .\\scripts\\phase8b1-local-verify.ps1`. The script uses synthetic fixtures only, never links a remote project, and writes its report to a unique `%TEMP%` directory.

The scripts are additive and do not import catalog, sales, inventory, supplier or credential data. They do not create trusted sale/purchase functions yet; those are Phase 8B/8C work. Public price-list access remains through the existing reviewed function, while confidential tables are owner-readable only through RLS and are not directly writable by clients.

Rollback: no automatic rollback is supplied for the new domain tables because dropping them could destroy test data. In a disposable test database, restore the database snapshot or use a separately reviewed compensating migration after confirming no dependent records. Never use `DROP ... CASCADE` on a business database.
