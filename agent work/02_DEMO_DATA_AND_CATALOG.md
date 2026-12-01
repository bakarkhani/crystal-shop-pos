# Phase 2 — Demo data and catalog correctness

## Goal
Make the product catalog reliable using local synthetic data. Real stock counts and real costs are entered only after the program is complete.

## Agent prompt
First read `00_READ_ME_FIRST.md` and `AGENT_HANDOFF.md`. Inspect the current catalog, seed data, import/export, and catalog sync code. Implement only catalog correctness gaps that can be tested without connecting to Supabase.

Priorities:
1. Fix the known catalog-download defect: `price: null, active: false` must not silently become `price: 0, active: true`.
2. Preserve `active`/archive state and distinguish missing/invalid price from a valid zero price.
3. Prevent malformed or stale catalog data from overwriting newer local edits; if reliable conflict/version information does not exist, fail safely and document the limitation rather than guessing.
4. Protect CSV exports against spreadsheet formula injection in untrusted text fields, without corrupting ordinary names.
5. Keep product IDs stable. Archive rather than hard-delete products where that is already the chosen design.
6. Add focused regression tests with synthetic fixtures.

Do not implement live cloud writes, change the database schema, or enter real inventory. Keep `CLOUD_WRITES_ENABLED=false`.

## Verification
Run relevant tests and `npm test`. Run build only if safe and available; report exact results. Do not claim a build passed unless it was run in this phase.

## Stop conditions
If safe conflict resolution requires a database revision/version field or migration, document the requirement and stop that part for a later explicitly approved phase.
