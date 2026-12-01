# Phase 7 — End-to-end checks and release gate

## Goal
Test the completed local program and document what remains before real data or multi-device use.

## Agent prompt
Read `00_READ_ME_FIRST.md`, `AGENT_HANDOFF.md`, and `PROJECT_PROGRESS.md`. Review the whole app against actual code and user-facing workflows.

Add/execute practical tests for:
- Product create/edit/archive and CSV import/export.
- Cart quantity/price validation and checkout.
- Refresh/retry recovery and duplicate submission.
- Owner/staff page access and financial visibility.
- Sales history totals and malformed record handling.
- Inventory receiving/adjustment/return behavior if implemented.
- Mobile/responsive layout and browser workflows where tooling is available.

Use synthetic fixtures only. If browser automation is not installed, report that honestly; do not claim browser coverage. Run `npm test`, `npm run build`, and `git diff --check` when safe. Do not inspect `.env.local`, start external integrations, or change business data.

Update `PROJECT_PROGRESS.md` and `AGENT_HANDOFF.md` with:
1. Exact commands and results.
2. Known bugs and untested cases.
3. What is safe for local demo use.
4. What blocks real inventory / multi-device use.
5. The next single task.

Production release requires separately reviewed server-side authorization, least-privilege database policies, transactional/idempotent checkout and stock movements, and explicit approval for database changes. Do not mark production “ready” without those gates.
