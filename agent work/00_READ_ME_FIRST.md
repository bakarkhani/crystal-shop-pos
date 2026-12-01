# Crystal Shop POS — Agent Work Pack

## Purpose
Finish the POS program using synthetic/demo data shaped like the real inventory. The owner will replace demo inventory after the program is complete.

## Important starting point
- Repository: `C:\Users\abuba\Downloads\crystal-shop-pos\crystal-shop-pos`
- Stack: Next.js 14 Pages Router, React 18, Supabase JS v2, localStorage cache.
- Current known status from the latest review: `npm test` passed 45/45; an earlier build passed; cloud writes and automatic replay are disabled. Production is NOT ready.
- The repo already contains changes and 12-chunk planning documents. Do not recreate the project or paste the old 12 chunks again.

## How to use this pack
Run **one prompt file at a time** in Copilot/your coding agent, in numerical order. The agent must read this file and `PROJECT_PROGRESS.md` first, then read only the relevant phase file. Stop and review the report before moving to the next phase.

## Global rules for every phase
1. Work only in the current repository. Preserve existing work and business records.
2. Use synthetic fixtures for testing. Demo database contents are disposable, but do not reset/drop/overwrite a database unless the owner explicitly asks.
3. Do not inspect, print, copy, or expose `.env.local` secrets. Do not add credentials to tracked files.
4. Do not connect to Supabase, run SQL, run migrations/rollbacks, create accounts, deploy, commit, or push unless the owner explicitly authorizes that exact action.
5. Do not enable cloud writes or automatic offline replay during development.
6. Never claim production readiness based only on unit tests or source-text checks.
7. Make the smallest coherent change; avoid unrelated refactors and huge planning documents.
8. Run relevant tests and report exact commands/results. If a command could alter business data or external systems, stop and ask first.
9. If a phase depends on an unresolved design decision, record it and stop rather than inventing business rules.
10. At the end of each phase, update `PROJECT_PROGRESS.md` with: changed files, behavior completed, tests run, remaining blockers, and the next exact task.

## What “done” means
The app works with realistic synthetic inventory and sales data, workflows are tested, and production-only integration is clearly gated. It does **not** mean real inventory has been entered or Supabase has been safely migrated.
