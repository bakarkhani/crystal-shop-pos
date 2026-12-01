# Phase 3B — Least-Privilege Database and Trusted Sales Contract

**Status: review proposal only (2026-11-16).** This is a read-only audit and future contract. No SQL or migration was executed, no Supabase project was contacted, and cloud writes/replay remain disabled. The executable contract tests are synthetic; they do not prove PostgreSQL, JWT, RLS, locking, or production state.

## Actual local architecture

Local schema files describe two legacy JSON-backed tables:

| Table | Local shape | Integrity limitations |
|---|---|---|
| `public.items` | `id TEXT` primary key; name; brand/category/size/note; `price NUMERIC NOT NULL DEFAULT 0`; `updated_at` | no SKU, unit, stock, cost, ownership or finite-price constraint |
| `public.sales` | `id TEXT` primary key; `date_iso`; `lines JSONB`; `total NUMERIC`; amount received/change; created_at | no relational lines, product FK, quantity/price validation, immutable snapshots, idempotency payload or stock link |
| `public.staff` (Phase A) | `user_id` FK to `auth.users`; display name; role owner/staff; active; timestamps | local design only; deployed state unverified |

The local sequence is baseline capture (`00-capture-baseline.sql`), compatibility/security objects (`phase-a.sql`), then intended policy replacement/grants (`phase-b.sql`). The original schema and Phase A include permissive `FOR ALL USING (true) WITH CHECK (true)` policies. Phase B drops policies by expected names, revokes broad grants, adds staff checks, immutable item IDs, and direct sales INSERT/SELECT policies. Exact deployed schema, ownership, role memberships, default ACLs and migration history remain unknown until an owner-approved read-only test-database inspection.

Phase A defines `is_active_staff`, `is_owner`, `require_staff`, `set_staff_member`, owner-preservation triggers and `get_public_price_list()` as `SECURITY DEFINER` functions. Their deployed bodies, owners and effective ACLs require verification. `created_by` is additive and nullable; it cannot establish historical cashier attribution.

The app is local-first. `store.addSale` validates arithmetic/payment only, stores JSON snapshots locally, and does not validate catalog state, units, stock, staff, costs or trusted server time. There is no inventory deduction, relational sale endpoint, pack/loose selector, discount or return workflow. `CLOUD_WRITES_ENABLED = false`; automatic replay is disabled.

## Critical findings

| Finding | Affected object | Risk | Required correction |
|---|---|---|---|
| Legacy open policies may remain effective | `items`, `sales`, original/Phase A policies | Anonymous/authenticated clients could read/write/delete all rows | Inspect effective policies/grants, then replace old policies atomically. |
| Phase B staff-wide sales read | `sales_select_active_staff` | Staff can read historical and financial rows | Owner-only history/financial access; staff get only an approved operational projection. |
| Direct sale insert trusts caller content | `sales_insert_active_staff` and INSERT grant | Forged totals, lines, prices, timestamps, costs and stock meaning | Revoke ordinary INSERT; use one validated trusted operation. |
| RLS is not column secrecy | whole-row `items`/`sales` grants | Future costs/margins/supplier data can leak | Use safe projections/views or trusted functions and column grants. |
| No trusted inventory transaction | JSON lines; no stock tables in current schema | Sale and stock can diverge; concurrent checkouts can oversell | Add approved relational stock/line/movement design with row locking and one commit. |
| ID-only duplicate confirmation | local sync helpers/legacy IDs | Different payload under an existing ID may be marked synced | Bind canonical payload, actor and operation kind to an idempotency key. |
| Definer functions may be over-privileged | Phase A functions | Role escalation or unsafe resolution path | Pin search path, schema-qualify, restrict exact EXECUTE ACLs, audit owners/bodies. |
| Rollback can reopen access | Phase B rollback | Restoring captured grants may expose data | Prefer disabling mutation/fix-forward; permission-opening rollback requires approval. |

## Least-privilege matrix

“Current” is what local app/SQL shows; “proposed” is for review and does not silently expand staff rights.

| Operation | Current local position | Owner | Staff | Anonymous |
|---|---|---:|---:|---:|
| Own active profile | Protected read API; DB unverified | allow | allow | deny |
| Cashier catalog/readiness | Local catalog; Phase B whole-row read if applied | allow | required fields only | deny except approved public projection |
| Manage products/prices/archive | Owner API/UI; DB deployment unverified | allow via validated op | deny unless separately approved | deny |
| Costs/margins/supplier data | No safe cashier projection | allow | deny | deny |
| Staff accounts | Owner-only API/design | allow | deny | deny |
| Confirmed sale | No server operation; local unconfirmed | trusted operation | trusted operation | deny |
| All sales/financial reports | Local device-readable; Phase B would allow staff rows | allow | deny unless approved | deny |
| Exact own receipt/status recovery | No cloud contract yet | allow | only operation result | deny |
| Receiving/adjustment/returns | Not implemented | allow; staff scope needs decision | deny pending approval | deny |
| Restore/import/recovery | Local backup exists | owner review only | deny | deny |
| Demo mode | Isolated local storage | never cloud privilege | never cloud privilege | no business access |

The public list must be a deliberate safe projection (approved name/price and any approved display fields), never costs, stock, sales, staff or internal data. Whether `note` is public remains an owner decision.

## Trusted sale contract

The future request contains only:

```json
{"version":1,"operationId":"uuid-v4","lines":[{"itemId":"stable-product-id","unitName":"approved-unit","qtyInUnit":2,"seenUnitPrice":"50.00"}],"amountReceived":"100.00","seenTotal":"100.00"}
```

The caller supplies no role, user ID, timestamp, cost, conversion, stock, discount, line total or demo authority. Unknown fields are rejected. The operation obtains the verified subject, checks active membership/permission, resolves authoritative catalog/unit rows, rejects archived/unverified/non-sellable units, validates positive safe-integer quantities and canonical money, then recomputes price, total, payment/change and any approved discount. A client “seen” price/total is compare-and-confirm only. Pack price is independent from loose-piece price; no factor multiplication/division is inferred. Missing or ambiguous unit, conversion, shop price or stock remains unverified.

One database operation must atomically claim unique `(business, operation_id, operation_kind)` with canonical payload and actor binding; lock product/unit/stock rows in deterministic order; recheck membership/catalog; aggregate base-unit deductions; verify stock; insert immutable sale header and relational lines with product/unit/name/price/cost snapshots; append movements; and store a safe result. Any failure rolls back all writes. A same-actor, same-kind, byte-equivalent retry returns the stored receipt without repricing or a second deduction. Changed payload or different actor is rejected; an old legacy ID collision is not proof of success. An unknown timeout is unresolved, not permission to mint a new ID or auto-replay.

Receipts exclude costs/private fields. Historical lines are never recalculated from current catalog prices. Unknown cost remains `NULL`, never zero. Legacy rows are preserved and never retroactively assigned cashier, conversion, cost or stock meaning.

Suggested errors: `401` missing/invalid auth; `403` inactive/insufficient role; `409` replay conflict, catalog conflict or insufficient stock; `422` invalid product/unit/quantity/price/total/cash; `503` unavailable trusted dependency. Error bodies must not include tokens, private rows or SQL. An ambiguous network response must remain recoverable by querying the same operation key.

## Inventory and offline boundaries

Local storage is not transactional across tabs/devices and cannot provide stock locking. The future database transaction needs one stock source of truth, row locks or equivalent serializable reservations, append-only movements and a defined checkout-versus-deactivation linearization rule. All writers must use the same path.

Offline local sales remain unconfirmed. Auth failure, catalog changes, deactivated staff or stock disagreement must not auto-confirm/replay them. A later owner-controlled ingestion workflow may compare an exact operation payload and produce a manual conflict report, but must not silently deduct stock. Demo sales stay in the demo namespace and never enter the business queue.

## Proposed database changes (not executable here)

1. Read-only baseline the test database: schema owners, exact policy bodies, grants/default ACLs, roles, functions/views/triggers, constraints and row counts. Prove preconditions; do not assume names or emptiness.
2. Replace legacy/Phase A open policies and broad grants with explicit owner/staff/public projections. Remove direct sales INSERT/UPDATE/DELETE and broad financial SELECT. Preserve rows.
3. Add approved relational sale-line, unit, stock, movement, operation-key and audit structures. Do not invent real units, conversions, prices, costs or opening stock.
4. Implement one narrowly granted trusted function/endpoint with verified `auth.uid()`, active membership, fixed search path, schema-qualified SQL, bounded inputs and explicit EXECUTE ACLs. Audit every `SECURITY DEFINER` owner/body/overload.
5. Add immutable snapshot/operation constraints, finite money checks, positive quantities, unit uniqueness/FKs, nonnegative stock and append-only movements. Avoid dual writable JSON and relational sources.
6. In an approved test database, run JWT/RLS, concurrency, last-unit, deactivation-vs-checkout, duplicate/replay, rollback and projection tests before production planning.

Rollback must preserve rows and operation keys, disable mutation execution or fix-forward, and keep safe reads. Existing rollback scripts can restore permissive access and are not automatic production rollback.

## Owner decisions required

- Exact owner/staff activation and recovery process; no credentials are invented.
- Staff access to receipts/history/inventory actions.
- Base-unit-only versus configured whole-pack sale; each unit’s independent shop price/conversion.
- Decimal precision/rounding, discounts, returns, paper/offline entry, negative-stock policy and deactivation behavior.
- Approved public fields (especially notes), catalog provenance, audit retention and conflict ownership.
- Real opening stock, thresholds, costs and supplier data; these remain intentionally unactivated.

## Verification and scope

`tests/contracts/trustedSale.reference.mjs` and `tests/trustedSaleContract.test.mjs` are **test-only** pure synthetic references. They cover 20 cases: forged identity/role/time/extra fields, invalid products/units/quantities/prices/totals/cash, independent pack/piece prices, aggregate stock, atomic no-mutation-on-failure, demo rejection, identical retry, conflicting replay, legacy ID collision, immutable snapshots, unknown provenance and canonical money/UUID handling. They do not prove PostgreSQL locking, RLS or JWT verification.

The 29 authentication/API and 42 catalog/storage/demo tests remain the regression baseline. No runtime, SQL, dependency or business-record changes were made by this phase. The prior isolated build is the last build evidence; a new build is unnecessary without app-code changes. Browser verification remains blocked by the previously reported unavailable browser host. SQL files remain text-only and unexecuted.
