# Final Roadmap Audit (2026-10-27)

> **Verdict: the project is NOT ready for production inventory.** Only roadmap rows 1–3 are complete. Security (row 4) is prepared but not executed. Rows 5–12 are blocked or not started.
> - **Roadmap check:** `PROJECT_IMPLEMENTATION.md` §C row **12** is *Final integration & go-live*: full regression, deployment docs, executing the go-live runbook, and the remaining defects. That **execution** can't happen yet. This audit and `FINAL_IMPLEMENTATION_AND_GO_LIVE_PLAN.md` are **preparation for row 12**, not its completion. **Discrepancy reported.**
> - **Numbering:** the requested "Chunks" 5–10 were planning steps and don't correspond to roadmap rows 5–10. **No "Chunk 11" document exists.**
> - This audit is based on files in the repository and the recorded logs in `PROJECT_PROGRESS.md`. Nothing was executed for it: no app, SQL or database.

---

## 1. Roadmap rows (status uses only Complete / In Progress / Blocked / Not Started)

| Row | Approved objective | Actually completed | Evidence | Outstanding / prerequisites | Status |
|---|---|---|---|---|---|
| 1 | Audit and documentation | Code audit, master checklist, progress log | `PROJECT_IMPLEMENTATION.md`, `PROJECT_PROGRESS.md` | — | **Complete** |
| 2 | Sales History page | `/sales` page, filters and summary, null-safety fix | Code in `pages/sales.js`, `lib/salesHistory.js` and guards in `lib/sync.js`/`lib/store.js`; build passed; 83/83 browser + 37/37 + 30/30 Node checks (logged) | ⚠ The tests live in the session scratchpad, **not the repo**. **All code is uncommitted.** | **Complete** (with these caveats) |
| 3 | Inventory design | Design v2; owner decisions D1–D10 approved; the `base_unit` default corrected | `INVENTORY_DESIGN.md` §15 and §5.2 | Chunk 7/9/10 refinements await approval (§3) | **Complete** (design) |
| 4 | Security foundation | SQL prepared and statically audited (baseline, Phase A/B, rollbacks, bootstrap, checks); app plan; test project created and reachable (Auth health 200) | `supabase/chunk-4/*`, `CHUNK_4_SECURITY_PLAN.md`, progress log | **Baseline not run**; Phase A/B not run; no test users; app auth and sync containment **not implemented**; no security tests run; production untouched | **Blocked** (on the owner running the test baseline, then approval to implement) |
| 5 | Shared catalog and stable ids | Seed audit (88), decision worksheet, reconciliation procedure, validation checks | `CHUNK_5_*`, `CHUNK_6_*`, `CHUNK_8_CATALOG_RECONCILIATION_REPORT.md` | No exports; 0/88 decisions; implementation not started (seed-id freeze, server catalog, CSV fixes, legacy upload) | **Blocked** (exports, decisions, row 4) |
| 6 | Inventory database layer | Specification only | `CHUNK_7_…PLAN.md` §3–4 | No SQL written; gated on rows 4–5 | **Not Started** |
| 7 | Units, opening stock and thresholds UI | Specification only | Chunk 7 §4.7–4.8; foundation §2.4 | Gated on row 6 | **Not Started** |
| 8 | Receiving, costs and adjustments | Specification only | `CHUNK_10_STOCK_OPERATIONS_PLAN.md` | Gated on row 6 | **Not Started** |
| 9 | POS server sales with stock deduction | Specification only | `CHUNK_9_SECURE_SALES_PLAN.md` | Gated on rows 6–8 | **Not Started** |
| 10 | Returns and refunds | Specification at summary level only | Chunk 7 §4.5; `INVENTORY_DESIGN.md` §11 | Detailed plan not written; gated on row 9 | **Not Started** |
| 11 | Reports | Partial specification (stock reports) | Chunk 10 §6; Chunk 7 §4.9 | Sales/profit report details; gated on rows 6–10 | **Not Started** |
| 12 | Final integration and go-live | This audit and the go-live plan (preparation) | This file, `FINAL_IMPLEMENTATION_AND_GO_LIVE_PLAN.md` | Everything above | **Not Started** |

## 2. Safety and security blockers (documented status, with evidence)

| Item | Status | Evidence |
|---|---|---|
| Test Supabase project baseline (`00-capture-baseline.sql`) | ❌ **Not run** | No results recorded in `PROJECT_PROGRESS.md` |
| Chunk 4 preparation | ✅ Prepared and statically audited (**not parser-checked**) | `supabase/chunk-4/README.md` revision 2 |
| Chunk 4 migration (test / production) | ❌ Not executed | Progress log |
| Chunk 4 rollback | ❌ Not drilled (prepared only) | README T9 not done |
| Chunk 4 verification (SQL/API/browser tests) | ❌ Not run | — |
| Unsynced sales on the 3 devices | ❌ **Unknown.** Not checked; device-local sales **can't be exported** with the current app | `CHUNK_8_…REPORT.md` §4 |
| Product and sales exports; backup verification | ❌ None provided; no fingerprints | `CHUNK_8_…REPORT.md` §1 |
| 88-product audit | ✅ Done for the **seed** list only | `CHUNK_5_PRODUCT_AUDIT.md` |
| Owner-approved units, prices, conversions | ❌ 0/88 | `CHUNK_6_PRODUCT_DECISIONS.md` (all `UNRESOLVED`) |
| Device vs cloud catalog reconciliation | ❌ Blocked (no exports) | `CHUNK_8_…REPORT.md` |
| Authentication | ❌ **Still the client-side hash login, with the default hash in code** (`lib/auth.js:13-14`) | Source |
| Owner/staff permissions | ❌ Not implemented (no `staff` table, no roles in the app) | Source; SQL not run |
| Automatic-sync risk (public visitors push the seed catalog) | ❌ **Still active in code**: `pages/_app.js:12` (`initAutoSync()` for every visitor), `lib/sync.js:68` (whole-catalog push) | Source |
| Public price list isolation | ⚠ Today the public page reads the device catalog (no stock exists). The Supabase `items` table is **open to anon** (`supabase_schema.sql` policies) | Source |
| Server-side atomic sale / receiving / return / adjustment | ❌ Specified only (Chunks 7, 9, 10). No SQL, no code | — |

## 3. Owner decisions and approvals outstanding
- **Per product (88+):** base unit, price unit, conversions, cost, threshold, active, price verification (`CHUNK_6_PRODUCT_DECISIONS.md`).
- **OD-1** staff refund limit · **OD-2** `inventory_live` switch · **OD-3** staff paper-slip entry · **OD-4** device labels · **OD-5** maximum paper-slip age · **OD-6** paper-slip price mismatch · **OD-7** staff access to movement history · **OD-8** count-variance flag threshold.
- **Design refinements awaiting approval:**
  - a shared `operations` idempotency table;
  - the `inventory_live` switch;
  - `audit_events`;
  - a staff stock view without costs;
  - operator-initiated re-submission;
  - `balance_before` / `corrects_movement_id` / append-only triggers.

## 4. Process risks found by this audit
1. **Nothing is committed.** Only `199ae1f` (initial) exists; 23 paths are new or modified. All Chunk 1–10 work could be lost with the working folder. *(Recommendation: you commit on a branch; I didn't, per instructions.)*
2. **No tests in the repository.** The Chunk 2 evidence can't be reproduced from the repo.
3. **Planning has outpaced execution.** Ten documents exist, but no security or inventory change has been executed. The blocking actions are owner-side (baseline, exports, decisions).
