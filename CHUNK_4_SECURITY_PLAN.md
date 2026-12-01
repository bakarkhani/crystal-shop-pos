# Chunk 4: Security Implementation Plan (app side)

> **Status (2026-10-27): PLAN ONLY. Nothing here is implemented or tested yet.**
> - The SQL side is prepared in [`supabase/chunk-4/`](supabase/chunk-4/README.md) and not executed.
> - Implementation needs your explicit approval, and runs against the **test** project only (D9).
>
> Design source: [`INVENTORY_DESIGN.md`](INVENTORY_DESIGN.md) §4, decisions D1, D5 and D9.

---

## 1. Current state (verified from source)

| Area | Today | Problem |
|---|---|---|
| Login (`lib/auth.js`, `pages/login.js`) | Username plus a SHA-256 hash compared **in the browser**, against `NEXT_PUBLIC_ADMIN_PASS_HASH` (public bundle). Default credentials if unset. Session = unsigned `{user, expiresAt}` in `localStorage`. | Forgeable. The hash can be brute-forced offline. It protects no data. |
| Route guard (`components/RequireAuth.js`) | Calls `isLoggedIn()` in a `useEffect`. | Client-only. |
| Supabase client (`lib/supabase.js`) | `createClient(URL, KEY)` with the publishable key. No Supabase Auth. | Every request runs as **anon**. |
| Sync start (`pages/_app.js`) | `initAutoSync()` for **every visitor**, signed in or not. | **Public visitors push their device's (seed) catalog to the cloud.** |
| Sync (`lib/sync.js`) | On load, focus, coming online, every 5 minutes and after each sale: upload unsynced sales (`upsert`) + **upload the whole local catalog** (`upsert`, last write wins). | Overwrites cloud prices. Sales upsert can overwrite. |
| Manage (`pages/manage.js`) | Manual "Sync ↑" (whole catalog) and "Sync ↓" (**replaces** the local catalog after one `confirm()`). | Silent wholesale replacement. Deleted items come back. |
| POS (`pages/pos.js`) | Saves locally. Status says "Sale recorded…"; sync is attempted afterwards. | Shows a local save as if it were complete. |

## 2. Target authentication and roles

1. **Supabase Auth, email and password.** Three accounts, created by you in the dashboard. Public sign-up **disabled**. No local fallback login.
2. **`lib/auth.js` (rewritten):**
   - `signIn(email, password)` → `supabase.auth.signInWithPassword`;
   - `signOut()` → `supabase.auth.signOut()`, which clears the session and stops sync;
   - `getStaffProfile()` reads the caller's own `staff` row (RLS allows only their own) and returns `{ role, active, displayName }`;
   - `onAuthStateChange` keeps the state current.
3. **Session validation:** a page is "signed in" only when **both** are true:
   - supabase-js has a valid session (it refreshes tokens automatically);
   - the `staff` row is **active**.

   If the session is missing or invalid, the app redirects to `/login`. If the row is inactive or missing, it signs out and shows "This account is disabled".
4. **`RequireAuth`** gains an `ownerOnly` prop. `/manage` (product changes) is **owner-only**. `/pos` and `/sales` are open to active staff.
5. **Nav:**
   - owner: Search · POS · Sales · Manage · Logout;
   - staff: Search · POS · Sales · Logout;
   - public: Search · Staff Login.

   The sync bar is shown only to signed-in staff.
6. **Removed:** `NEXT_PUBLIC_ADMIN_USER`, `NEXT_PUBLIC_ADMIN_PASS_HASH`, the default hash, `scripts/hash-password.js` and its `package.json` script. The README is updated.
7. **Offline:** signing in requires internet. An existing session can open the app offline, but its staff check is then "last verified at …". **Sync and any server write require online plus a freshly verified active role.**
8. **The database enforces every rule independently** (Phase B). The UI checks are a convenience only.
9. **Keys:** the browser keeps only `NEXT_PUBLIC_SUPABASE_URL` and the publishable key in `NEXT_PUBLIC_SUPABASE_ANON_KEY`. A service-role key is **never** used in the app, `NEXT_PUBLIC_*` or committed files. After each build, check `.next/static` for `sb_secret_` and `service_role`.

## 3. Sync containment (part of Chunk 4)

| # | Change | Acceptance test |
|---|---|---|
| S1 | **Public visitors never sync.** Remove `initAutoSync()` from `_app.js`. Start sync only after sign-in **and** a verified active staff role. Stop it on sign-out. | **Browser test:** a fresh profile opens `/`, `/login` and the public search. CDP network capture shows **zero** requests to `/rest/v1/items` or `/rest/v1/sales`. |
| S2 | **No automatic whole-catalog upload.** Delete `pushItemsToSupabase(getItems())` from `syncNow()`. | **Node test (stubbed Supabase):** `syncNow()` never calls the items push, whatever the data. |
| S3 | **No automatic cloud-to-local pull.** Nothing pulls automatically (confirmed today). Keep it that way. | Node test plus a code check: no pull call outside the owner's manual action. |
| S4 | **Product upload is owner-only and deliberate.** "Sync ↑" is shown only to the owner. It shows "Upload N products to the shared catalog" and requires confirmation. Staff never upload products, and the database rejects staff writes too (B-13/B-14). Whole-catalog overwrite risk remains for the **owner's manual** push until Chunk 5 (server-authoritative catalog, per-item changes). | Browser: staff don't see the button. SQL B-13/B-14/B-14b. Node: the push only runs from the owner action. |
| S5 | **Sales upload is insert-only.** `upsert(rows, { onConflict: 'id', ignoreDuplicates: true })` (insert … on conflict do nothing). Don't send `created_by`, because the database sets it. A sale is marked `synced` **only** after its id is confirmed present on the server (read back the ids). | Node: the payload has no `created_by` and uses `ignoreDuplicates`; only confirmed ids are marked. SQL: B-16, B-17, B-17b, B-17c. |
| S6 | **Sync needs a real, active staff session.** `syncNow()` returns `{ok:false, reason:'not signed in'}` without a session or with an inactive role. | Node: no session means no network calls. Browser: signed-out means no REST calls. |
| S7 | **No sale is "safely completed" offline.** The POS message becomes: "Saved on this device. **Not uploaded yet.**" A sale only shows "Uploaded ✓" after S5 confirmation. Sales History shows per-sale **Pending / Uploaded** and the last failure. (Stock-controlled server sales come in Chunk 9.) | Browser: an offline sale shows Pending and never Uploaded. |
| S8 | **Preserve and recover unsynced sales.** Never delete local sales. Add **"Download backup"** (all `crystal_*` keys except the session, as JSON) and **"Download pending sales"** to Sales History, for staff. Include the recovery procedure in §4. | Browser: after a failed sync the sales still exist and the backup contains them. Node: corrupted or unreadable data is never overwritten (existing Chunk 2 guards). |
| S9 | **Never silently replace the local product list.** "Sync ↓" becomes owner-only. It first downloads a backup, then shows added/changed/missing counts and requires explicit confirmation. No automatic pull anywhere. | Browser: staff have no Sync ↓. The owner sees counts and a backup is created before replacement. |
| S10 | **Clear sync states.** One status model: `idle`, `syncing`, `ok` (with time), `failed` (with a plain reason: offline, not signed in, permission denied, server error), and `pending N`. Store the last result under `crystal_sync_status`; sale records keep their format. | Node: each outcome maps to the right state. Browser: the bar shows Pending, Uploaded and Failed correctly. |

**Not changed in Chunk 4:** the sale record format, the storage keys, Sales History filters, inventory, and the catalog model (Chunk 5).

## 4. Unsynced-sales recovery procedure (for staff)
1. Don't clear browser data, uninstall the app or use private mode.
2. Sign in on the device and go online. Sync runs automatically for signed-in staff. Wait for **"all synced"**.
3. If it keeps failing: Sales History → **Download pending sales** → send the file to the owner.
4. Owner: fix the cause (account inactive, Phase B not yet allowing the action, network), then sync again on that device. Pending sales stay on the device until they're confirmed uploaded.
5. As a last resort, the owner imports the downloaded file using the Chunk 5 legacy-upload tool, which is idempotent by sale id.

## 5. Implementation order (after approval)
1. Test project: T1–T5 from `supabase/chunk-4/README.md` (baseline, Phase A, 3 test users, bootstrap, Phase A checks). **You run the SQL**, and I review the outputs.
2. App: §2 auth/roles and §3 S1–S10. Node unit tests (local, stubbed Supabase, no network).
3. Build (`npm run build`), plus a bundle scan for secrets.
4. Browser tests against the **test** project. This needs **test-only** credentials for the 3 test users in `.env.local`, set by you, never shown. S1 makes the dev server safe to start, because it no longer syncs for visitors.
5. Test project: T7–T9 (Phase B, Phase B checks, rollback drill). Re-run the browser tests after Phase B.
6. Production: only with your explicit go-ahead, following the README's production order. That includes the device preconditions before Phase B.

## 6. Test checklist

Legend:
- **SQL-T**: the `supabase/chunk-4/tests/*.sql` files, run by you in the **test** project (no network from my side);
- **Node**: local unit tests with a stubbed Supabase (I can run these locally);
- **Browser-T**: headless browser against the **test** project (needs test credentials);
- **Manual**: on the three real devices;
- **API-T**: a Node script using supabase-js against the **test** project with real sign-ins (needs test-only credentials in `.env.local`, plus a 4th test user without a staff row). It proves what the SQL simulations can't.

| Requirement | Tests | Type |
|---|---|---|
| Public can't read or modify the underlying product and sales tables | B-01…B-07 | SQL-T |
| Public can read only the approved price fields | A-01, A-05, B-08, B-33 | SQL-T |
| Staff can read products and create sales | B-12, B-16 | SQL-T |
| Staff can't modify products or existing sales | B-13, B-14, B-14b, B-15, B-17c, B-18, B-19, B-20 | SQL-T |
| Owner has the intended permissions (and no more) | A-10, B-22, B-23, B-23b, B-24, B-25, B-26, B-27, B-28 | SQL-T |
| Unauthorized users can't call privileged functions | A-04, A-08, B-09, B-21 | SQL-T |
| Staff can't promote themselves or write `staff` directly | A-08c, A-08d | SQL-T |
| Non-staff signed-in users get nothing | B-10, B-11 | SQL-T |
| Disabled staff lose access | A-13, B-30, B-31 | SQL-T |
| The last active owner can't be removed (update, delete, truncate) | A-11, A-14, A-15, B-32 | SQL-T |
| **Last owner under concurrency** (two owners demoted at the same moment) | Two separate sessions: each runs `begin; update staff set active=false where user_id=<a different owner>;`. Then commit one; the other must fail | **SQL-T, two sessions** (not yet written) |
| Products/sales can't be truncated; staff can't archive products | B-34, B-35 | SQL-T |
| Baseline backup is private and present | A-16, phase-a V0/V6 | SQL-T |
| Duplicate sale ids don't overwrite | B-17, B-17b, B-17c; S5 | SQL-T + Node |
| New objects aren't auto-exposed | A-02 | SQL-T |
| Public visitors never sync | S1 | Browser-T |
| Product list never overwritten automatically | S2, S3, S9 | Node + Browser-T |
| Sales marked uploaded only after confirmation; clear states | S5, S7, S10 | Node + Browser-T |
| Unsynced sales remain recoverable | S8; recovery drill | Node + Browser-T + Manual |
| Existing public price list still works | Browser: `/` lists products signed-out (it reads the device catalog); B-08 for the Supabase function | Browser-T + SQL-T |
| Login, role navigation, owner-only `/manage`, sign-out | §2 items 3–5 | Browser-T |
| No secret in the bundle | Build scan for `sb_secret_` and `service_role` | Local |
| All three accounts work after migration | Sign-in and one test sale per device | Manual (production) |
| Rollback works without data loss, and restores the captured baseline | T9 rollback drill (phase-b-rollback R1/R2, phase-a-rollback R3) | SQL-T |
| **End-to-end through the real API** (required: the SQL tests only simulate requests) | **API-T** (supabase-js against the test project, with the publishable key and the 3 test accounts): anon `from('items').select()` / `from('sales').select()` / insert / update / delete are all refused; `rpc('get_public_price_list')` returns only the 6 fields; non-staff sign-in (a 4th test user without a staff row) gets empty results and failed inserts; staff `upsert(..., {ignoreDuplicates:true})` on an existing sale id leaves it unchanged; staff `upsert` without `ignoreDuplicates` is refused; owner `upsert` of items works and an id change is refused; staff `rpc('set_staff_member')` fails; a deactivated account fails immediately with its existing session | API-T (Node script, test project only) |

**Tests that could pass despite a real problem, and their mitigations:**
- The SQL tests run as `postgres` switching roles. If the Data API exposed another schema, or PostgREST mapped the publishable key differently, the SQL tests wouldn't notice. Mitigation: **API-T**.
- The SQL tests can't detect that the editor auto-committed. Mitigation: the final "no test data persisted" query.
- Single-session SQL can't show write-skew between two owners. Mitigation: the two-session test above.
- Simulated `auth.uid()` (JWT claims set by hand) doesn't prove token validation or expiry. Mitigation: **API-T** with real sign-ins.

## 7. Risks and open points
- **Unverified SQL:** the first test-project run is the syntax and behavior check. Each script is one transaction, so a failure changes nothing.
- **Owner's manual "Sync ↑" is still whole-catalog** until Chunk 5. It's limited to the owner and confirmed, but stale data on the owner's device could still overwrite newer cloud prices. Recommendation: one device for price edits until Chunk 5.
- **Old app versions after Phase B** can't upload, so their sales wait on the device. That's why Phase B has device preconditions.
- **The service worker** serves the old bundle once after a deploy. Users reload twice, and the version label is checked (go-live step).
- **Default-privilege behavior** depends on how Supabase configured the project. Test A-02 detects a mismatch.
- **Deleting an Auth user** with a staff row is blocked (`on delete restrict`). Deactivate instead.
- The browser tests need **test-only** passwords on the development machine. They must never be production passwords.
