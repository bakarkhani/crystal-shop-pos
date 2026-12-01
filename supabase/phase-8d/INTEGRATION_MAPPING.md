# Phase 8D.1B RPC integration boundary

The application remains disconnected from these functions until persistent
local PostgreSQL verification passes. This mapping is for the later protected
integration phase; it is not an activation instruction.

| Current operation | Future RPC | Required caller | Response boundary |
| --- | --- | --- | --- |
| Opening/receiving/adjusting inventory | `trusted_opening_stock`, `trusted_receive_stock`, `trusted_adjust_inventory` | owner | balance and movement identity; no costs for cashier |
| Pack conversion | `trusted_open_pack` | active staff | balance only |
| Checkout | `trusted_checkout` | active staff | sale ID, total, change, payment status; never acquisition cost |
| Return/refund | `trusted_return` | active staff with approved return policy | return ID, refund amount, movement status |
| Supplier administration | `trusted_create_supplier`, `trusted_archive_supplier` | owner | supplier identity/status |
| Purchase finalization | `trusted_finalize_purchase` | owner | invoice ID, totals, outstanding status |
| Supplier installment | `trusted_supplier_payment` | owner | payment ID/status and outstanding balance |
| Register opening | `trusted_open_register` | active staff | session ID and opening amount |
| Expense | `trusted_record_expense` | owner pending policy approval | expense ID and classification |
| Manual cash adjustment | `trusted_cash_adjustment` | owner pending policy approval | movement ID and session |
| Register close | `trusted_close_register` | owner | reconciliation result |

Inputs are transformed to the documented JSONB request shape. Actor identity,
timestamps, prices, totals, balances and authorization are derived inside
PostgreSQL. Client totals and actor/timestamp fields are ignored or rejected.

Application routes must map SQLSTATE errors to safe user messages without
exposing acquisition costs, supplier balances or internal audit details to
cashier-facing callers. The current demo routes must continue using their
existing isolated state and must not call these functions.

Outstanding activation dependencies are actual migration execution, role/RLS
verification, multi-session concurrency tests, owner approval of expense and
cash-adjustment permissions, and reconciliation of any schema incompatibilities
found by the persistent test database.
