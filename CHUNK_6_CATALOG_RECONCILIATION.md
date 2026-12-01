# Chunk 6: Three-Device Catalog Reconciliation Procedure

> **Status (2026-10-27): PROCEDURE ONLY. No export has been collected and no comparison has been run.**
> - The goal is to find out what the **real** product catalog is: three devices, each with its own browser copy, plus the cloud `items` table. Nothing may be overwritten while doing so.
> - The seed list in `CHUNK_6_PRODUCT_DECISIONS.md` is only a starting point. It **doesn't prove** what the real catalog contains.
> - No secrets are needed for any step. **Never paste keys, passwords or connection strings anywhere in this process.**

---

## 1. Why this needs care (current app behavior)
- Each device keeps its catalog in its own browser storage (`crystal_items`). It isn't shared between devices.
- **Opening the app while online can push that device's whole catalog to the cloud** (`lib/sync.js`; risk 17). It runs on load, on tab focus, when coming back online and every 5 minutes. A public visitor can do the same with the seed list.
- **"Sync ↓" (Manage) replaces the device's catalog with the cloud copy.** "Sync ↑" overwrites the cloud. **Don't use either button during this procedure.**
- CSV **import** merges into the device catalog. **Don't import anything during this procedure.**

## 2. Rules for the whole procedure
1. **Read-only:** export only. No edits, imports, Sync ↑/↓, deletions or price changes until reconciliation is finished and the decisions are recorded.
2. **Originals never change:** every export is copied to a backup location *before* anyone opens it, and only copies are analyzed.
3. **Don't open originals in Excel and save them.** Excel can change number formats, encodings and quotes. Open a **copy** to view, and never re-save over an original.
4. **Keep the files out of the git repository.** They're business data. Store them in a separate folder, for example `Documents/crystal-catalog-2026-10/`.
5. **Production cloud data is only read**, in the Supabase dashboard, by the owner. The **test** project isn't part of this procedure.

## 3. Collect the exports

### 3.1 Cloud (do this FIRST, before opening the app on any device that day)
Opening any device online may overwrite the cloud catalog (risk 17), so capture it first.
1. Supabase dashboard → the **production** project → Table editor → `items` → **Export → CSV**.
2. Name the file `cloud-items-YYYY-MM-DD-HHMM.csv`.
3. Write down the time. The cloud copy reflects whichever device or visitor pushed last, so treat it as **one more source, not the truth**.
4. *(Optional, also read-only:)* run `select count(*) from items;` in the production SQL editor and note the count.

If production Supabase isn't configured (there's no sync status bar under the app header), skip 3.1 and note "no cloud catalog".

### 3.2 Each device (A = owner, B = brother 1, C = brother 2)
The safest method avoids triggering the automatic upload:
1. **Turn on airplane mode** (or switch off Wi-Fi and data) **before** opening the app.
2. Open the installed app or the site from the home screen. It works offline once it has been opened before.
3. Log in → **Manage** → **Export CSV (open in Excel)**. The download is created on the device, and no network is used.
4. **Close the app completely** before turning the network back on. The upload runs only while the app is open.
5. Rename the file `device-A-YYYY-MM-DD.csv` (and likewise for B and C), and transfer it to the reconciliation folder (USB, Bluetooth or a cable). Don't use a shared online sheet.

**If the app won't open offline** (it was never cached on that device), don't fight it. Open it online, export immediately, close it, and note "exported online at HH:MM (upload may have run)". That's no worse than normal daily use.

### 3.3 Record what was collected
| Source | File | Time | Exported offline? | Row count (by eye) | Notes |
|---|---|---|---|---|---|
| Cloud | | | n/a | | |
| Device A | | | | | |
| Device B | | | | | |
| Device C | | | | | |

## 4. Back up before analysis
1. Make a folder `originals/` and copy all exports there. Then set the folder to **read-only** (Windows: right-click → Properties → Read-only).
2. Record a fingerprint of each original, so any later change can be detected:
   - Windows PowerShell: `Get-FileHash .\originals\* -Algorithm SHA256`
   - Save the output as `originals/SHA256SUMS.txt`.
3. Make a second copy of `originals/` on a different medium (a USB stick, or a second computer).
4. Do all analysis on copies in a `working/` folder.

## 5. How to compare

### 5.1 Normalization (copies only; for comparison, not for storage)
- Parse with a real CSV parser. The app's export quotes fields that contain commas, quotes or line breaks.
- Columns from the app: `id, name, brand, category, size, price, note, updatedAt`. Cloud columns use `updated_at`. Treat them as the same field.
- For matching only: trim spaces, compare text case-insensitively, compare `price` as a number. **Keep the original text for the report.**
- **`updatedAt` is not authoritative.** Device clocks differ, and the cloud value is overwritten by every push. Show it as a hint only.

### 5.2 Result categories (keyed by product `id`)
| Code | Meaning | Owner decision |
|---|---|---|
| **R1** | Same id, identical fields in every source where it exists | None (just confirm it's still sold) |
| **R2** | Same id, **different** values between sources (name, brand, category, size, **price** or note). The report shows every source's value side by side. | Pick the correct value. A price picked here is still verified per unit in the worksheet. |
| **R3** | Id present in **some** sources only: added on one device, or deleted on another | Active or Inactive. **Never delete.** |
| **R4** | **Different ids**, same normalized name + size + note: likely duplicates, for example a CSV imported twice without ids | Keep both, or set one Inactive. **Ids are never merged or rewritten.** |
| **R5** | Same name + size, **different note** (like the 7 seed pairs) | Confirm they're separate products |
| **R6** | A seed id (`seed-N`) whose content differs from the seed list, or a seed id missing from a device | Shows local edits or deletions. Decide as R2/R3. |
| **R7** | Invalid row: missing id, missing name, price not a positive number, or the same id twice within one file | Fix only through the later catalog tools. Flag it now. |
| **R8** | Product **not in the seed list at all** (`local-…` or other ids) | Add a row to `CHUNK_6_PRODUCT_DECISIONS.md` with the same decision fields |

### 5.3 Report layout (one table, every id once)
`id | in Cloud | in A | in B | in C | name (per source) | size (per source) | price (per source) | note (per source) | categories (R1–R8) | owner decision`

Summary counts: per source (row count, invalid rows), and per category.

### 5.4 Who runs the comparison
- **Option 1 (recommended):** you put the `working/` copies in a folder **outside the repository** and tell me its path. I then run a **read-only** local comparison script. It never connects to any database, never changes the files, and writes only the report. Nothing is sent anywhere.
- **Option 2:** compare them yourself in a spreadsheet, using copies only.

## 6. After reconciliation (later; not now)
- The owner's choices go into `CHUNK_6_PRODUCT_DECISIONS.md` (one row per real product, R8 rows included).
- Decisions are **applied** only by the catalog implementation (roadmap Chunk 5 / foundation M1). That needs **Chunk 4 security to be verified** first: an owner-only catalog upload, ids kept, a backup first, and conflicts confirmed one by one. **Nothing is written back to any device or the cloud by this procedure.**

## 7. Implementation readiness gates (all must be met; none is today)

| Gate | Required before | Status (2026-10-27) |
|---|---|---|
| G1 Baseline captured on the **test** project (`00-capture-baseline.sql`), with results reviewed | Running Phase A on test | ☐ Not run |
| G2 Phase A on test, plus 3 test users, bootstrap and `phase-a-checks` passing (and no test data persisted) | Chunk 4 app changes | ☐ |
| G3 Chunk 4 app changes (Supabase Auth, roles, sync containment S1–S10) implemented, with Node, API and browser tests passing against **test** | Phase B on test; any production change | ☐ Not started |
| G4 Phase B on test, plus `phase-b-checks` and the rollback drill passing | Production security migration | ☐ |
| G5 Production: verified export, baseline, Phase A, real accounts, new app deployed, **all 3 devices synced**, then Phase B | **Any shared catalog or inventory work in production** | ☐ |
| G6 Catalog reconciliation complete (this procedure), with every real product decided | Catalog implementation (M1) | ☐ No exports collected |
| G7 Product decisions complete for every **active** product: base unit, price unit, verified conversions, price verification | Opening count (inventory go-live) | ☐ All UNRESOLVED |
| G8 Inventory database layer (M2) on test, then production, with SQL and API tests passing | Inventory UI and go-live | ☐ Not designed as SQL yet |

**Rule (unchanged):** Chunk 4 security must be implemented **and verified** before live inventory or any stock-changing operation. The seed data is never accepted as proof of the real catalog.
