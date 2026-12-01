> **Current application gate (2026-10-27):** Cloud writes and automatic replay are disabled in code. The historical "all synced" and automatic-upload steps below cannot be used as release evidence. Export pending records for manual reconciliation instead. Do not re-enable writes merely after applying Phase B: server-validated transactional sales, catalog concurrency checks and restricted financial access are also required. Phase B currently allows every active staff member to read all sales, so it does not yet satisfy owner-only sensitive financial access. No SQL has been executed or verified by this implementation pass.

# Chunk 4 SQL: security hardening (PREPARED, NOT EXECUTED)

> **Status (2026-10-27, revision 2 after an independent static audit):**
> - **None of these files has been executed** in any Supabase project.
> - **None has been checked by a PostgreSQL parser.** The review was static: reading plus structural checks (balanced transactions and `$$` blocks).
> - Your review comes first, then the test-project run, which is the first real syntax and behavior check.
>
> Design: [`../../INVENTORY_DESIGN.md`](../../INVENTORY_DESIGN.md) §4. App-side plan and acceptance tests: [`../../CHUNK_4_SECURITY_PLAN.md`](../../CHUNK_4_SECURITY_PLAN.md).

## Files

| File | Changes data? | Purpose |
|---|---|---|
| `00-capture-baseline.sql` | **No** (read-only) | Human-readable record: tables and views, columns, owners and RLS, policies, privileges, default privileges, row **counts**, name collisions, Auth user count, views, anon-executable functions, triggers. Answers "is this project empty?". |
| `phase-a.sql` | Schema only, additive | Compatibility checks (aborts on anything unexpected). A **machine-readable baseline** saved once in the private schema `chunk4_backup`. Staff table, role helpers, owner-only staff management, concurrency-safe last-owner guard plus a TRUNCATE guard. Public price-list function. Hardened default privileges. New columns `items.active` and `sales.created_by`. **Legacy open access is kept.** |
| `bootstrap-staff.template.sql` | Inserts 3 staff rows | Links the three Auth users to roles. It fails until you replace the placeholders. **Don't commit real ids.** |
| `phase-b.sql` | Permissions only | Final lockdown. Aborts unless Phase A and its baseline exist, there's at least 1 active owner and at least 2 active staff (all email-confirmed, not banned), there are no unexpected items/sales policies, and there are no views in `public`. |
| `phase-b-rollback.sql` | Permissions only | Restores the **captured** baseline privileges and policies exactly. **⚠ With the original schema, that is the insecure open access.** |
| `phase-a-rollback.sql` | Schema only | Removes Phase A's functions and policies and restores the **captured** default privileges. **Keeps** the staff table, the new columns, `chunk4_backup` and all rows. |
| `tests/phase-a-checks.sql` | **No** (ends in ROLLBACK, then verifies nothing persisted) | 16 check groups (A-01…A-16). |
| `tests/phase-b-checks.sql` | **No** (same) | 34 check groups (B-01…B-35; there is no B-29). |

## What each phase leaves in place

| | Before Chunk 4 | After Phase A | After Phase B |
|---|---|---|---|
| Public (anon) on `items`/`sales` | read, insert, update, delete | **unchanged (still open)** | **none** |
| Public price list | (device only) | `get_public_price_list()`: name, brand, category, size, note, price | same |
| Signed-in active **staff** | n/a | as before (open) | read items; read and insert sales |
| Signed-in **owner** | n/a | as before (open) + manage staff | staff rights + insert/update items (archive, no delete) + manage staff |
| Signed in but **not** a staff row | n/a | open (legacy) | nothing |
| Edit or delete existing sales | anyone | anyone (legacy) | **nobody** (except `postgres`/`service_role` in the dashboard) |
| Hard-delete or truncate products/sales | anyone | anyone (legacy) | **nobody** (soft delete via `active`) |
| Change `staff` (roles, active) | n/a | only the owner, via `set_staff_member`; never zero active owners | same |

**Why Phase A keeps the open access:** the old app uploads sales with the public key. Closing that before every device runs the new app and has synced could strand sales on a device. Postgres combines permissive policies with OR, so stricter policies next to the legacy "Allow all" ones would restrict nothing. The restriction is Phase B, under strict preconditions. **Keep the window between Phase A and Phase B short.**

## Prerequisites (test project)
1. A separate test project, confirmed in the dashboard (done 2026-10-27).
2. **Authentication settings:** Email provider enabled. **"Allow new users to sign up" OFF.** **Anonymous sign-ins OFF.** Set a sensible minimum password length.
3. Run **`00-capture-baseline.sql`** and save every result grid. **Don't assume the project is empty.** Check Q1 and Q7.
4. If `items`/`sales` don't exist yet, run the repo's `supabase_schema.sql` to mirror production. Only do this after confirming the test project holds **no real data**: that script creates fully open tables.
5. Q8, Q10, Q11 and Q12 should return **no rows**. Q4 should show only the two "Allow all" policies. Q3 should show owner `postgres` and `rls_forced = false`. **Phase A or B aborts otherwise.** Review any mismatch with me before continuing.

## Execution order: TEST project
| Step | Action | Expected result |
|---|---|---|
| T1 | `00-capture-baseline.sql` | Results saved |
| T2 | `phase-a.sql` | No error. Verification V0–V6 as described in the file. |
| T3 | Dashboard → Authentication → Users → **Add user** ×3 (owner, staff 1, staff 2; auto-confirm). Choose passwords there. **Never in chat or files.** | 3 users |
| T4 | `bootstrap-staff.template.sql`, with the 3 UIDs pasted **in the editor only** | 1 owner + 2 staff, all active |
| T5 | `tests/phase-a-checks.sql`, with the same 3 UIDs | `ALL PHASE A CHECKS PASSED (verified: no test data persisted)` |
| T6 | *(App changes from `CHUNK_4_SECURITY_PLAN.md`, implemented and tested against the test project. Separate approval needed.)* | |
| T7 | `phase-b.sql` | No error. V1–V6 as described. |
| T8 | `tests/phase-b-checks.sql` | `ALL PHASE B CHECKS PASSED (verified: no test data persisted)` |
| T9 | **Rollback drill:** `phase-b-rollback.sql` (R1 identical, R2 no rows) → `phase-a-rollback.sql` (R1 no rows, R3 no rows) → re-apply `phase-a.sql` and `phase-b.sql` → re-run both test files | No differences against the baseline. Tests pass again. |

If a test file prints **"WARNING … test data PERSISTED"**, the SQL Editor didn't honour BEGIN/ROLLBACK. Stop and tell me before running anything else.

## Execution order: PRODUCTION (only after the test project is fully green, and with your explicit go-ahead)
1. **Export** `items` and `sales` (Table editor → Export → CSV), open the files, and check row counts against baseline Q7. Record the date in `PROJECT_PROGRESS.md`.
2. `00-capture-baseline.sql` → save. Check prerequisite 5 for production too.
3. `phase-a.sql`. Old app versions keep working, because nothing is restricted yet.
4. Create the **real** three users. Disable sign-ups and anonymous sign-ins first. Run the bootstrap with the real UIDs.
5. Deploy the new app (Chunk 4 app changes) on Vercel. The Vercel env keeps only the URL and the publishable key. **No service-role key**, and the `NEXT_PUBLIC_ADMIN_*` variables removed.
6. **Phase B manual preconditions.** Confirm and record each one:
   - [ ] All three people have signed in on their own device with the new app (reload twice so the service worker serves the new version).
   - [ ] Each device shows **"all synced"**, or its pending sales were exported and recovered (see the plan's recovery procedure).
   - [ ] No device still runs the old app.
   - [ ] A verified export from step 1 exists.
7. `phase-b.sql` (its built-in checks also run) → verification.
8. Smoke test on each device: sign in, open POS, make one test sale, see it synced. Then sign out.
9. If something is wrong, use the rollback below.

## Rollback
- **Phase B problem** (for example, staff can't sync): `phase-b-rollback.sql`. It restores exactly the captured privileges and policies. ⚠ With the original schema, that **reopens public access** until Phase B is re-applied.
- **Phase A problem:** `phase-a-rollback.sql`. It refuses to run while Phase B is applied, or without the capture. It keeps the staff table, the new columns, `chunk4_backup` and all rows.
- **App problem:** Vercel → Deployments → *Instant Rollback*. The previous (old) app can't upload after Phase B, so roll back Phase B too, or fix forward.
- **Data:** none of these scripts deletes or rewrites product or sale rows. The CSV export is the last resort if data was damaged by something else.

## How to review before running
1. Read the header block of each file. It lists everything the script changes and keeps.
2. Check that every `create policy` is preceded by `drop policy if exists`, and that no `drop table`, `truncate`, `delete` or `update` of business rows appears. The only drops are commented out: `public.staff` and `chunk4_backup`, in phase-a-rollback.
3. Check that every `security definer` function has `set search_path = ''`, schema-qualified object names, an explicit `revoke … from public, anon, authenticated` and only the intended `grant`.
4. Check the grant lists in `phase-b.sql` B2 against the column lists in baseline Q2.
5. Run everything in the **test** project first and keep the result grids.

## Known limitations and assumptions
- **Not parser-checked.** Each script is one transaction, so an error rolls everything back. The test files never commit.
- **SQL Editor transaction handling:** this assumes the Dashboard SQL Editor honours explicit `BEGIN … COMMIT/ROLLBACK` in a multi-statement script. The test files' last query **verifies** that no test data persisted.
- **Roles and ownership:** this assumes the SQL Editor runs as `postgres` and that `postgres` owns `items` and `sales`. Phase A checks the ownership. Security-definer functions are owned by `postgres` and read the tables as their owner (RLS isn't forced).
- **Default privileges:** this assumes Supabase sets per-schema default grants to anon/authenticated for `postgres`. The PUBLIC-execute revoke is **global** for `postgres`, so it also affects functions that `postgres` creates later in other schemas (for example, by `CREATE EXTENSION`). Test A-02 checks the effect, and phase-a-rollback restores the captured state.
- **Simulated users:** the tests use `SET LOCAL ROLE` plus the JWT claim settings that `auth.uid()` reads. That reproduces how RLS and grants are evaluated, but **not** a real Supabase Auth request (sign-in, token signature, PostgREST endpoints and headers). End-to-end tests through supabase-js are required. See the plan.
- **Concurrency:** the last-owner guard uses an advisory lock and relies on READ COMMITTED (the Supabase default). A single SQL session can't exercise concurrent demotions; that needs a two-session test (see the plan).
- `staff.user_id` uses `on delete restrict`: deleting an Auth user who has a staff row fails. **Deactivate them instead.**
- The last-owner check fires on UPDATE/DELETE, and TRUNCATE is blocked. Bootstrap must insert the owner row first, as the template does.
- During Phase A the database still allows everything (legacy), including spoofed `created_by` values. Role rules are enforced by the database only from Phase B.
- After Phase B, active staff can still insert sales with **any** amounts and lines, because the values come from the device. Validating sale contents on the server arrives with Chunk 9's sale functions.
