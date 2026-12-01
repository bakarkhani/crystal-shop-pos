# Phase 8D.2D concurrency and legacy verification

This file records current execution status. It does not replace actual host
evidence and does not authorize migration replay or database reset.

## Final concurrency status

**PASSED on the actual Windows-host PostgreSQL environment.** The initial
limited-stock and pack-conversion races, replay `...0701`, and all eight rows
of the remaining batch passed with exact contention/business/final-state
assertions. The runner printed `PHASE 8D.2D REMAINING BATCH: PASS`. Every
fixture is committed evidence and must not be executed again.

The independent purchase-finalization scenario verified shared-resource
serialization for two new purchases. It did not verify same-draft finalization;
the deployed RPC accepts no draft purchase ID.

## Host-verified checkpoints

- Limited-stock checkout: one commit, one `23514 / insufficient inventory`,
  exact blocker relationship and committed-state assertions passed.
- Pack conversion versus checkout: conversion committed, competing checkout
  returned `23514`, stock and acquisition-value assertions passed.
- Identical replay `...0701`: PIDs 67780/67801, blocker pair `67801|67780`,
  both RPC calls returned the same sale, and read-only final-state verification
  passed with one underlying mutation.

These fixtures are consumed and must not be run again.

## Host-passed remaining batch evidence

The host-executed batch covered:

1. Read-only replay `0701` regression.
2. Conflicting payload retry `...0612` on variant `...0062`: valid digital
   holder commits; valid bank contender must return `23505 / operation ID was
   reused with a different request`. The earlier `...0502` holder committed,
   but malformed command-line JSON gave its contender `22P02`; it is preserved
   and verified read-only, not counted as a conflict PASS. The first retry
   holder `...0611` also committed, but its contender hit `22P02` while casting
   an empty optional second variant; it is likewise preserved, not a PASS.
3. Cross-actor reuse `...0503`: holder commits; other actor must return
   `42501 / operation is not available`.
4. Returns `...0509/...0510`: the first two-pack return commits; the second must
   return `23514 / return quantity exceeds sold quantity`.
5. Supplier payments `...0504/...0505`: payment 7 commits against outstanding
   10; the competitor must return `23514 / payment exceeds outstanding balance`.
6. Independent purchase finalizations `...0506/...0614`: both valid operations
   serialize and create two invoices/receipts. The RPC accepts no draft ID, so
   same-draft finalization is not representable and is not claimed as passed.
7. Register opening `...0507/...0508`: one session/opening movement commits;
   the competitor must return `23505 / active register session already exists`.
8. Register close/cash movement `...0511` through `...0516`: close-first
   rejects the later withdrawal with `55000`; cash-first includes the committed
   withdrawal in expected cash and closes exactly.
9. Reversed multi-product checkout `...0601/...0602`: one sale consumes both
   products; the competitor must return `23514` with no negative stock or cost.

Each holder sets a unique `application_name`, exposes its backend PID and holds
the earliest shared canonical advisory key. The runner queries
`pg_stat_activity`, `pg_locks` and `pg_blocking_pids()` separately. It rejects
missing contention, mismatched PIDs, timeout, deadlock, connection failure,
wrong SQLSTATE/message and incorrect committed state.

Historical command that produced the recorded PASS; **do not execute it
again**:

```powershell
& 'C:\projects\crystal-shop-pos\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all -ResumeFrom conflict -PrepareConflictRetry
```

No concurrency resume remains. Every operation and fixture in this section is
consumed evidence.

## Lock-order scope

Return and purchase holders lock the earliest shared inventory key. The
multi-product holder locks the earliest shared cost-pool key. This avoids
manufacturing holder/contender cycles while still requiring observable
contention. The earlier pack-conversion checkpoint is the targeted nested
inventory/cost-pool probe. These finite scenarios do not establish universal
deadlock freedom.

## Legacy targets

- Fresh: apply `phase8d2d_empty_prerequisite.sql`, then 001, 004, 002 and
  005-015 once, followed by `phase8d2d_legacy_fresh_assertions.sql`.
- Populated synthetic: apply `legacy_synthetic_baseline.sql`, then the same
  migrations once, followed by `phase8d2d_legacy_assertions.sql`.

Fresh assertions cover objects, RPCs, RLS, ACLs and no fabricated state.
Populated assertions cover product/sale IDs, timestamps, payment values,
archived status, no silent approval, and no fabricated stock, costs, movements,
payments, audit or replay effects. Historical supplier/purchase migration is
not covered because the actual legacy schema/migrations define no such source
mapping.

Phase 8D.2D is complete. The Windows host passed both isolated legacy targets:
`crystal_pos_fresh_8d2d` and `crystal_pos_legacy_8d2d`. Preserve these databases
and all committed concurrency evidence; do not rerun their migrations or
fixtures. Production remains NO-GO pending Phase 8D.3 and final acceptance.
## Conflict retry correction

The original conflict holders `...0502` and `...0611` committed, while their
contenders failed with `22P02` before idempotency validation—first from damaged
command-line JSON, then from an empty optional UUID cast. The corrected test
preserves and verifies both read-only, then uses operation `...0612` and variant
`...0062`. Both requests are independently valid for the same actor and stock
line; only payment method differs (`digital` versus `bank`). The single-line
session accepts one required variant; the dual-line session requires two.

Historical command; host execution passed and it must not be repeated:

```powershell
& '.\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all -ResumeFrom conflict -PrepareConflictRetry
```
