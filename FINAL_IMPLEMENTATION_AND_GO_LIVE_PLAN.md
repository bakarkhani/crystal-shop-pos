# Final Implementation and Go-Live Plan

> **Status (2026-10-27): PLAN. The project is NOT production-ready, and inventory must NOT be activated.** See `FINAL_ROADMAP_AUDIT.md` for the evidence-based status.
> Every step below needs your explicit approval. Steps marked 🧑 are owner actions; 🤖 are agent work. Test-project work always comes before production.

---

## 1. What can safely proceed now
| # | Action | Who | Risk | Unblocks |
|---|---|---|---|---|
| N1 | **Run `supabase/chunk-4/00-capture-baseline.sql` (Q1–Q12, one query at a time) in the TEST project.** Share the results without ids or credentials. | 🧑 | None (read-only, test project) | Step P1 |
| N2 | Collect the catalog exports (cloud `items` + `sales` first, then 3 devices in airplane mode). Back them up with SHA-256 (`CHUNK_6_CATALOG_RECONCILIATION.md` §3–4). Share the `working/` path. | 🧑 | None if the procedure is followed | P3 |
| N3 | Fill in `CHUNK_6_PRODUCT_DECISIONS.md`, and decide OD-1…OD-8 and the design refinements | 🧑 | None | P3, P4 |
| N4 | **Commit the current work** on a branch, after your review | 🧑 (or 🤖 on request) | None. It protects ten documents plus the Chunk 2 code | — |
| N5 | *(Optional, needs approval)* **Interim sync hotfix:** don't start auto-sync for signed-out visitors, and remove the automatic whole-catalog upload (`pages/_app.js:12`, `lib/sync.js:68`). Node tests and build, then you deploy. | 🤖 + 🧑 deploy | Low. Stops public visitors from overwriting cloud prices **now**. It's **not** a security fix. | Reduces risk 17 before Chunk 4 |
| N6 | *(Optional)* Move the scratchpad test suites into the repo (`tests/`, no new dependencies, Node built-ins) | 🤖 | None | Reproducible evidence |

## 2. Blocked work
| Blocked item | Blocked on |
|---|---|
| Phase A on test | N1 results reviewed (no collisions, owner `postgres`, RLS not forced, only the expected policies) |
| Chunk 4 app changes (auth, roles, S1–S10) | Approval; test users (owner + 2 staff, created by you in the test project) |
| Any production security change | All test steps green, plus a verified production export, plus **all 3 devices synced or their pending sales recovered** |
| Catalog reconciliation and canonical catalog | N2 exports |
| Inventory database layer and everything after it | Chunk 4 verified on production, the reconciled and approved catalog, N3 decisions |
| Inventory activation | All of the gates below |

## 3. Ordered implementation path
Each phase lists its tests, backup and rollback. "Test" means the separate Supabase **test** project. "Prod" means production.

| Phase | Work | Tests that must pass | Backup before | Rollback |
|---|---|---|---|---|
| **P1** Security on test | 🧑 Phase A → 3 test users → bootstrap → `phase-a-checks` | A-01…A-16, "no test data persisted" | Baseline grids (N1) | `phase-a-rollback.sql` |
| **P2** Security app changes | 🤖 Supabase Auth login, roles, nav, S1–S10 (sync containment, insert-only sales upload, pending-sales download, backup download) | Node S-unit tests; build plus bundle secret scan; API-T (anon/staff/owner/non-staff); Browser-T (signed-out makes no table requests; login and roles) | Git commit | Git revert |
| **P3** Lockdown on test, plus drill | 🧑 Phase B → `phase-b-checks` → rollback drill (T9) → re-apply | B-01…B-35; R1/R2/R3 show no differences | — | `phase-b-rollback.sql` (⚠ reopens access) |
| **P4** Security on prod | 🧑 Export `items`/`sales` + SHA-256 → baseline → Phase A → real accounts → deploy the P2 app → **every device signed in and "all synced"** (or pending sales downloaded and uploaded) → Phase B → smoke test | Prod V-queries; one sale per device synced; anon can't read `sales` | Verified CSV exports, fingerprints | Vercel rollback; phase-b, then phase-a rollback |
| **P5** Catalog | 🤖 Read-only reconciliation of the N2 exports → report plus proposal CSV → 🧑 approval with SHA-256 sign-off → 🤖 catalog implementation (frozen seed ids, server catalog, id-only CSV import, soft delete, legacy-sales upload) → test → 🧑 prod import with preview | V1–V8; CSV tests (§5 #13) | Fresh exports | Owner restores from the export; ids unchanged |
| **P6** Inventory database | 🤖 SQL per the Chunk 7/9/10 plans, with a baseline-capture section and rollback; static audit → 🧑 test project | T1–T30, S1–S19, K1–K21 (SQL/API) | Exports, plus the capture inside the script | Drop functions only. **Never drop tables holding movements or sales.** |
| **P7** Inventory UI | 🤖 Owner setup (units, verification, thresholds, opening count), receiving, adjustments, POS server sales, paper slips, returns, reports, merged Sales History | Browser-T suites; full regression | Git | Git revert, plus `inventory_live = false` |
| **P8** Prod inventory schema | 🧑 Apply P6 to prod after a verified backup. `inventory_live` stays **false** | Prod V-queries | Exports + fingerprints | As P6 |
| **P9** Go-live session (shop closed) | 🧑 Backup → verify every active product's unit → opening counts → smoke sale/return → `inventory_live = true` → open | T1, T3, T10, T29 smoke on prod | Exports + fingerprints | `inventory_live = false` → paper slips |

## 4. Production release gates
| Gate | Pass condition (all evidence recorded in `PROJECT_PROGRESS.md`) |
|---|---|
| R1 Security | P1–P4 done. Anon can't read or write `items`/`sales`. Only the 3 accounts can sign in. No default credentials or hash in the bundle. No service-role key anywhere in the app or Vercel. |
| R2 Unsynced sales | Each of the 3 devices recorded as "all synced", or its pending-sales file uploaded with a matching count |
| R3 Backups | Exports of all relevant tables, with SHA-256, stored in two places, and checked by re-opening them |
| R4 Catalog | Reconciliation report V1–V8 passed. The owner signed off the canonical CSV (hash recorded) |
| R5 Products | Every **active** product has its base unit, price unit, conversions and price verified. Unverified products are inactive or explicitly excluded |
| R6 Inventory tests | All T/S/K suites pass on test, with logs |
| R7 Rollback | Rollback drills performed on test (security and inventory), with no data loss |
| R8 Operations | Paper-slip book ready. Staff briefed on the unconfirmed and offline procedure. Go-live runbook rehearsed |

## 5. NO-GO checklist (any "yes" means no go-live)
- [ ] Is any Chunk 4 test step (A/B checks, rollback drill) not passed?
- [ ] Can anon read `sales`, `stock_*`, costs, or write any table?
- [ ] Does any device still run the old app, or hold unsynced sales that haven't been recovered?
- [ ] Is any backup missing, unverified or stored in only one place?
- [ ] Is any active product's unit, price or conversion unverified?
- [ ] Is any reconciliation conflict unresolved?
- [ ] Does any of T1–T30 / S1–S19 / K1–K21 fail or not exist?
- [ ] Is the automatic whole-catalog upload, or sync for signed-out visitors, still present?
- [ ] Is a service-role or secret key present in the repo, the bundle or the Vercel env?
- [ ] Is the owner unavailable for the closed-shop go-live session?

## 6. Final acceptance checklist (every item testable)
| # | Item | Pass condition | Test ref |
|---|---|---|---|
| 1 | Accounts | Exactly 1 active owner + 2 active staff. Sign-up and anonymous sign-in disabled. A fourth Auth user without a staff row gets no data. A deactivated user loses access on their next request. The last owner can't be removed. | A-11/14/15, B-10/11/30/32, T27 |
| 2 | Public price list isolation | Signed-out `/` lists products. `get_public_price_list` returns only the 6 approved fields of active products. Anon reads of `items`/`sales`/stock/cost/audit tables fail. Signed-out pages make no table requests. | B-01…B-09, T10, T29, S19 |
| 3 | Shared stock accuracy (3 devices) | After a mixed run on 3 sessions, every item's `qty_on_hand` = opening + received + returned − sold ± adjustments. The reconciliation invariants are clean. | K3, K16, T28 |
| 4 | Concurrent sales and duplicates | Two sales racing for the last unit: exactly one succeeds. The same op_id twice gives one sale and one deduction. A changed payload with the same id is rejected. | T1–T4, S1–S3 |
| 5 | Units and conversions | Unverified, inactive or `can_receive/can_sell=false` units are rejected. A client-sent base qty is ignored. A verified carton converts exactly. | T20, K5, K8 |
| 6 | Receiving | Receipt atomic and idempotent. Unknown cost stays NULL. WAC exact. Staff get no cost fields back. | K1–K9, K19, T14–T15 |
| 7 | Adjustments | Owner-only. A reason (and note where required) is mandatory. No negative stock. Before/after recorded. Corrections link to the original. | K10–K15, T19 |
| 8 | Returns and cash refunds | Can't exceed what was sold or paid. Only usable units restocked. Damaged units not restocked. Legacy-sale returns refused (manual). The original sale unchanged. Idempotent. | T16–T18 |
| 9 | Sales History and legacy compatibility | Legacy local, legacy cloud, v2 and paper sales each shown once with correct labels and dates. Malformed legacy rows flagged without crashing. No legacy value altered. | S16, Chunk 2 suites |
| 10 | Server-side price and total authority | A tampered price, total, role or cost has no effect. `price_changed` / `insufficient_cash` / `insufficient_stock` leave nothing written. | S4–S8, T8 |
| 11 | Offline paper-slip procedure | Offline disables confirmation. Slip entry records `occurred_at` and `paper_ref`, validates stock, and refuses duplicates and future times. | S14–S15, T25 |
| 12 | Unconfirmed and recovery | Timeout before or after commit is resolved by the status check. No automatic re-submission. No duplicate. | S11–S13, K17, T5–T6 |
| 13 | CSV import/export | Export keeps the 8 legacy columns first. Old 8-column files import without changing absent fields. Id-less rows are skipped by default. A newline in a quoted field round-trips. Stock and costs are never imported. | Foundation §5; new CSV tests (P5) |
| 14 | Backups | Pre-step exports exist for every production step, with matching SHA-256 on re-check | R3 evidence |
| 15 | Audit history | Movements, receipts and audit events can't be updated or deleted. Every quantity change has a movement with an operator. Owner-only access. | K14, K16 |
| 16 | Rollback | Security and inventory rollback drills restore the captured baseline with unchanged row counts. `inventory_live = false` stops stock operations immediately. | T9 (Chunk 4), T30, T24 |
| 17 | Production verification | After each production step: the V-queries match expectations; a smoke sale per device; anon checks fail as expected | P4/P8/P9 logs |

## 7. Single safest next action
**N1:** run the read-only baseline queries Q1–Q12 in the **test** Supabase project and share the results (no ids or credentials). It changes nothing, and it's the prerequisite for every security step.
