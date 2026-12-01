# Phase 4 — Checkout and sales reliability

## Goal
Make local/demo checkout robust and prevent ordinary duplicate or malformed sales. True cross-device atomicity remains a server/database responsibility.

## Agent prompt
Read `00_READ_ME_FIRST.md` and `AGENT_HANDOFF.md`. Review cart, checkout, store persistence, sales history, and existing tests. Implement and test local checkout behavior using synthetic data.

Requirements:
1. Validate quantities, unit prices, totals, amount received, and change at the point of sale.
2. Preserve a stable sale ID through refresh/retry recovery; duplicate retries must not create duplicate local sales.
3. Handle corrupted localStorage safely without silently erasing recoverable records.
4. Avoid read-modify-write races where feasible in the current browser architecture; if cross-tab correctness cannot be guaranteed by localStorage, add an explicit limitation and design for server-side transactional checkout.
5. Never auto-replay unconfirmed/offline sales to the cloud.
6. Keep cloud writes disabled.
7. Add tests for refresh recovery, duplicate submission, malformed data, payment validation, and concurrent-save limitations where practical.

Do not claim localStorage provides database transactions. Do not connect to Supabase or run SQL.

## Acceptance criteria
Tests exercise behavior rather than only source text where practical. Report exactly which guarantees are local-only and which require a future server/database transaction.
