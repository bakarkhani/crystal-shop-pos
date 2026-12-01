# Crystal Shop — Price List & POS App
## Implementation Plan

> **Status note (2026-10-27):** This is the original v1 design. It is kept for architectural context.
> The current feature audit and the phased roadmap (sales history, inventory, security) are in
> [`PROJECT_IMPLEMENTATION.md`](PROJECT_IMPLEMENTATION.md). Progress and agent handover notes are in
> [`PROJECT_PROGRESS.md`](PROJECT_PROGRESS.md).
>
> Corrections from the audit: the session token in §4 is **not signed**. It is plain JSON in
> `localStorage`. The Supabase helper in §7 is named `pushSalesToSupabase()`, not `pushSale()`.
> The limitations in §10 still apply. Inventory tracking is **not** implemented yet.

## 1. Goal
A simple, installable web app (PWA) for the shop that:
- Works fully **offline** once installed on a phone ("Add to Home Screen").
- Has a **search bar** to look up any item and see its price instantly.
- Has a **protected dashboard** (hardcoded login) to add/edit/delete items and prices.
- Has a **Point of Sale (POS)** screen: search item → add to cart → set quantity →
  see total → enter cash received → see change due.
- Stores data **locally on the device** (works with zero internet) and can
  **sync to Supabase** (cloud) when internet is available, so data isn't lost
  if the phone is lost/reset and multiple devices can share the same catalog.
- Is **simple to deploy**: push to GitHub, import into Vercel, done. No backend
  server to maintain — Supabase is the only external service, and it's optional.

## 2. Tech stack (kept deliberately small)
| Concern | Choice | Why |
|---|---|---|
| Framework | Next.js (Pages Router) + React | One command deploy to Vercel, file-based routing, easy to understand |
| Styling | Plain CSS (`styles/globals.css`) | No build-step surprises, small bundle, fast offline load |
| Local storage | Browser `localStorage` | Zero-config, works fully offline, instant |
| Cloud sync (optional) | Supabase (Postgres + REST) | Free tier, simple JS client, no server code needed |
| Offline installability | Web App Manifest + Service Worker (cache-first for app shell) | Native "Add to Home Screen" + offline load |
| Auth | Hardcoded username + hashed password (env vars), session token in localStorage with expiry | Matches "simple, not complicated" — good enough for a single shop, not multi-tenant/enterprise |

## 3. Data model

**Item** (the price list, replaces the Excel/paper sheets)
```
{
  id, name, brand, category,      // e.g. "Diapers", "Tissue", "Skincare"
  size,                           // NB / S / M / L / XL / XXL / "" for non-sized items
  price,                          // number, in Rs.
  note,                           // free text (optional)
  updatedAt
}
```

**Sale** (POS transaction log)
```
{
  id, dateISO,
  lines: [{ itemId, name, size, qty, unitPrice, lineTotal }],
  total, amountReceived, change,
  synced (bool)
}
```

Both are kept in `localStorage` (`crystal_items`, `crystal_sales`) as the source of
truth for offline use, and mirrored to Supabase tables (`items`, `sales`) when the
user taps **Sync**, or automatically in the background whenever the device is online.

## 4. Pages
- `/login` — username + password, sets a signed session token (localStorage) valid 12h.
- `/` — Search dashboard: search bar, live-filtered price list, tap an item for details.
  This is the page that works **without login** so anyone in the shop can quickly
  look up a price (matches "search bar to search item, show its pricing").
- `/manage` — **protected**. Add / edit / delete items, CSV import/export
  (so the shop can keep editing prices in Excel and import the CSV back in,
  or export the current catalog to open in Excel), Supabase sync button.
- `/pos` — **protected**. The point-of-sale screen described above.

## 5. Offline / installable behavior
- `public/manifest.json` — app name, icons, `display: standalone`, theme color.
- `public/sw.js` — on install, caches the app shell (`/`, `/pos`, `/manage`, `/login`,
  built JS/CSS). On fetch, serves from cache first, falls back to network, and
  updates the cache in the background (stale-while-revalidate). Because all real
  data lives in `localStorage`, the app is 100% usable offline after first load —
  only the Supabase sync step needs a connection.
- Registered once in `pages/_app.js`.

## 6. Security note (honest tradeoff)
This is a small single-shop tool, not a bank. The login is a hardcoded
username/password pair (hashed with SHA-256, compared in the browser) — enough to
stop a casual customer from opening `/manage` or `/pos`, but **not** meant to
resist a determined attacker with access to the device. If real financial data
sensitivity grows, moving auth to a real backend (e.g. Supabase Auth) is a small
follow-up step, and the plan leaves room for it (`lib/auth.js` is the single
place that would change).

## 7. Supabase (optional cloud backup / multi-device sync)
- Two tables: `items`, `sales` (SQL in `supabase_schema.sql`).
- `lib/supabase.js` — thin wrapper: `pushItems()`, `pullItems()`, `pushSale()`.
- Nothing breaks if Supabase env vars are absent — the app detects that and
  simply stays local-only, with the Sync button hidden.

## 8. Deployment
1. `npm install`
2. Push the folder to a GitHub repo.
3. Import the repo in Vercel → framework auto-detected as Next.js → Deploy.
4. (Optional) In Vercel → Settings → Environment Variables, add:
   - `NEXT_PUBLIC_ADMIN_USER`
   - `NEXT_PUBLIC_ADMIN_PASS_HASH` (SHA-256 hash — a helper script is included)
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
5. On a phone, open the Vercel URL in Chrome/Safari → "Add to Home Screen" →
   the app now opens full-screen, works offline.

## 9. Build order (what gets implemented, in this order)
1. Project scaffold, manifest, service worker, global styles.
2. `lib/store.js` — localStorage CRUD + seed data from the extracted price list.
3. `lib/auth.js` + `/login` + route protection.
4. `/` — search dashboard (read-only, public).
5. `/manage` — add/edit/delete + CSV import/export.
6. `/pos` — cart, totals, change calculation, sale log.
7. `lib/supabase.js` + Sync buttons on `/manage`.
8. `supabase_schema.sql` + README with setup/deploy steps.

## 10. Known limitations / next steps (not built now, by design — keep v1 simple)
- No multi-user roles (single shared login).
- No stock/inventory quantity tracking (prices only, quantity is per-sale not per-stock).
- Sync is manual-trigger + best-effort background push, not real-time multi-device
  collaboration (no conflict resolution beyond "last write wins").
- No receipt printing (screen total only) — can be added later if needed.
