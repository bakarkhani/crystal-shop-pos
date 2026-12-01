# Phase 8C.1 trusted return verification plan

This plan is for the future persistent synthetic PostgreSQL environment. The
application contract is pure and does not establish database-level guarantees.

Required database scenarios:

1. Full, partial and repeated returns against immutable sale lines.
2. Historical effective-price and rounding allocation checks.
3. Selling-unit preservation for packs, loose pieces and retail units.
4. Resellable inventory and historical-cost restoration.
5. Damaged/opened/unsuitable returns excluded from sellable inventory.
6. Cash-register balance and noncash refund behavior.
7. Rollback across return, inventory, cost, refund, cash and audit records.
8. Idempotent retry and conflicting operation replay.
9. Concurrent full/partial returns cannot exceed sold quantities.
10. Function authorization, RLS, grants and confidential-cost protection.

Every scenario requires positive fixtures and assertions that the original sale
remains unchanged. PostgreSQL locks, rollback, RLS, grants, function ACLs and
concurrent return protection remain unexecuted until the isolated database is
available.
