# Phase 8C.3 trusted finance verification plan

This plan is for the future persistent synthetic PostgreSQL environment. The
application contracts are pure state transitions and do not prove database
atomicity, RLS or concurrency.

Required database scenarios:

1. Expense categories and immutable expense snapshots.
2. Cash expense, noncash expense, deposits and withdrawals.
3. Register opening/closing, exact reconciliation and discrepancy reasons.
4. Cross-module cash movements from checkout, returns, purchases and expenses.
5. Closed-session mutation denial and duplicate-operation handling.
6. Financial totals, incomplete-cost reporting, supplier liabilities and
   physical cash classification.
7. Rollback across expense/category, register, movement, audit and idempotency
   records.
8. Concurrent register opening, closing, withdrawals and cash operations.
9. Consistent locks across inventory, checkout, returns, purchases, payments,
   expenses and register sessions.
10. Nonprivileged RLS, function grants/ACLs, financial confidentiality and
    immutable audit verification.

The shared PostgreSQL implementation must use one documented lock order for
register session, idempotency, invoice/sale/return and inventory rows. Cash
movements must be created only by their originating trusted transaction or by
the explicitly authorized deposit/withdrawal functions.

## Current isolated boundary

`lib/trustedFinance.js` provides synthetic category, expense, register,
deposit/withdrawal, reconciliation and financial-summary contracts. It is not
connected to operational UI, Supabase or cloud synchronization. Database
verification remains pending.
