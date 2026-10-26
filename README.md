# Crystal Shop — Price List & POS (offline PWA)

A small, installable web app for the shop:
- **Search** (public, no login) — look up any item's price instantly.
- **Manage** (staff login) — add/edit/delete items, export/import via CSV (Excel-compatible), optional Supabase cloud sync.
- **POS** (staff login) — search, add to cart, adjust quantity, see total, enter cash received, see change due.
- Works **fully offline** once opened once and "Added to Home Screen" — all data lives in the browser's local storage on the device.

See `IMPLEMENTATION_PLAN.md` for the full design write-up.

## 1. Run locally

```bash
npm install
npm run dev
```
Open http://localhost:3000

Default staff login: **admin / crystal123** — change this before real use (see below).

## 2. Change the staff password

```bash
npm run hash-password "your-new-password"
```
Copy the printed hash into `NEXT_PUBLIC_ADMIN_PASS_HASH` in `.env.local`
(copy `.env.example` to `.env.local` first) and set `NEXT_PUBLIC_ADMIN_USER`
to whatever username you want.

## 3. Deploy to Vercel

1. Push this folder to a new GitHub repository.
2. Go to https://vercel.com → **Add New Project** → import that repo.
   Vercel auto-detects Next.js — no config needed.
3. Before the first deploy (or right after, then redeploy), add these
   Environment Variables in Vercel → Project → Settings → Environment Variables:
   - `NEXT_PUBLIC_ADMIN_USER`
   - `NEXT_PUBLIC_ADMIN_PASS_HASH`
   - `NEXT_PUBLIC_SUPABASE_URL` (optional)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (optional)
4. Deploy. You'll get a URL like `crystal-shop-pos.vercel.app`.

## 4. Install it on your phone (offline mode)

1. Open the Vercel URL in Chrome (Android) or Safari (iPhone).
2. Tap the browser menu → **Add to Home Screen**.
3. Open it from your home screen — it now runs full-screen and keeps
   working with **no internet connection**, because the price list and
   sales are stored on the device.


## 4b. How offline + auto-sync works
- Every sale is saved to the device's local storage the instant you tap **Complete Sale** — no internet needed.
- `lib/sync.js` watches for the browser coming back online (plus page focus and a 5-minute retry) and automatically pushes any unsynced sales, and the current price catalog, to Supabase.
- A status bar under the header shows **Online · all synced**, or **Offline — N sales waiting**, with a manual **Sync now** button.

## 5. Optional: cloud backup with Supabase

1. Create a free project at https://supabase.com.
2. Open its SQL Editor, paste the contents of `supabase_schema.sql`, run it.
3. In the Supabase dashboard, go to Project Settings → API, copy the
   **Project URL** and **anon public key**.
4. Set them as `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   in Vercel (and `.env.local` for local dev), then redeploy.
5. On the **Manage** page you'll now see **Sync ↑** / **Sync ↓** buttons to
   push the local catalog to the cloud, or pull it back down on another device.

Without these variables, the app just runs local-only — nothing breaks.

## 6. Updating prices from Excel

- **Manage → Export CSV** downloads the current catalog as a `.csv` file,
  which opens directly in Excel.
- Edit prices in Excel, save as CSV again.
- **Manage → Import CSV** to load it back in — rows with a matching `id`
  are updated, new rows are added.

## 7. Data model recap
- Items: `id, name, brand, category, size, price, note, updatedAt`
- Sales: `id, dateISO, lines[], total, amountReceived, change, synced`

## 8. Folder structure
```
pages/          Next.js pages (index=Search, login, manage, pos)
components/     Nav bar, auth guard
lib/            store.js (localStorage), sync.js (auto-sync), auth.js, supabase.js, seedData.js
public/         manifest.json, sw.js (service worker), icons
scripts/        hash-password.js helper
supabase_schema.sql
```
