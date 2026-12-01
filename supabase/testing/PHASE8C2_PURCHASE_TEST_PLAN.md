# Phase 8C.2 trusted purchase verification plan

This plan targets the future persistent synthetic PostgreSQL environment. The
application contracts are pure state transitions and do not prove database
atomicity or authorization.

Required database scenarios:

1. Draft creation/modification has no inventory, cost, liability or cash effect.
2. Finalization receives multiple variants and independent inventory pools.
3. Discount/charge allocation reconciles exactly with invoice totals.
4. Known and unknown acquisition-cost pools remain explicit.
5. Supplier credit requires owner authorization and a valid due date.
6. Installments derive outstanding balances from immutable payment rows.
7. Cash and noncash settlements have distinct register effects.
8. Finalization/payment rollback leaves no partial records.
9. Idempotent retries and conflicting operation IDs are safe.
10. Concurrent finalization, invoice payments, receiving and checkout use
    deterministic lock ordering and cannot overspend or double-receive.
11. RLS, function grants, ACLs, supplier confidentiality and audit integrity
    are verified with nonprivileged identities.

Supplier returns, credit notes, reversals, advances, overpayment credits,
interest, taxes and historical cost corrections remain out of scope until
explicitly approved.
