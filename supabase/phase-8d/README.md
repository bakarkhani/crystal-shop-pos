# Phase 8D.1 — trusted PostgreSQL infrastructure and business functions

Prepared-only SQL assets. They are not connected to the application and must
not be applied to a live or remote project.

## Application order

On the approved persistent synthetic database, after capturing a baseline:

1. `phase-8a/001_schema.sql`
2. `phase-8a/004_domain_completion.sql`
3. `phase-8a/002_security.sql`
4. `phase-8d/005_trusted_infrastructure.sql`
5. `phase-8d/006_trusted_inventory_checkout.sql`
6. `phase-8d/007_trusted_returns.sql`
7. `phase-8d/008_trusted_purchases.sql`
8. `phase-8d/009_trusted_finance.sql`
9. `phase-8d/010_trusted_rpc_permissions.sql`
10. `phase-8d/011_security_hardening.sql`
11. `phase-8d/012_cashier_catalog_boundary.sql`
12. `phase-8d/013_transaction_financial_integrity.sql`
13. `phase-8d/014_acquisition_precision_normalization.sql`
14. `phase-8d/015_monetary_validation_consistency.sql`
15. `phase-8a/003_verification.sql`
16. `testing/phase8d1a_infrastructure_assertions.sql`
17. `testing/phase8d1b_business_assertions.sql`
18. `testing/phase8d1b_cross_module_workflow.sql`
19. `testing/phase8d2b_security_assertions.sql`

Phase 8D.2D multi-session and legacy verification assets are separate from the
schema migration order. See `testing/PHASE8D2D_CONCURRENCY_TEST_PLAN.md` and
the Phase 8D.2D section of `testing/README.md`.

The 006–009 migrations add actual business functions. Migration 010 grants
only the narrow future RPC entry points. These migrations remain prepared-only
and are not connected to application routes.

## Shared contract

All trusted functions must:

- derive the actor from `auth.uid()` and recheck active membership;
- reserve idempotency before business writes and complete it in the same transaction;
- call `trusted_lock_entities()` with every operation and business-row key;
- use `trusted_money()` and `trusted_quantity()` for numeric validation;
- record audit data only after the business operation succeeds;
- use `trusted_record_cash_movement()` for linked cash effects;
- use `trusted_apply_inventory_delta()` for balance/movement atomicity;
- never expose helper functions directly to `anon` or `authenticated`;
- use explicit SECURITY DEFINER search paths and qualified objects.

The global lock key convention is `operation:<uuid>`, `register:<uuid>`,
`inventory:<uuid>`, `sale:<id>`, `purchase:<uuid>`, and `supplier:<uuid>`.
Keys are acquired together and sorted by the helper. Absent rows are protected
by the advisory key before initialization.

## Activation boundary

The SQL is implementation-ready but not runtime-verified. Application routes
must remain disconnected until the persistent local database executes the
migrations and all assertion/workflow files successfully, including
multi-session concurrency checks.

Host execution has applied migrations through 012 and passed the 8D.2A smoke and 8D.2B SQL-role security assertions. The 8D.2C business, workflow and rollback/idempotency files under `supabase/testing/` are verification assets, not migrations. Multi-session concurrency remains a later checkpoint.
