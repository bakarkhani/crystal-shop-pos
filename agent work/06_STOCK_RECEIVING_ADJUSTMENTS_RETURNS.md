# Phase 6 — Stock receiving, adjustments, and returns

## Goal
Implement the workflows only after Phase 5's data model is reviewed and tested.

## Agent prompt
Read `00_READ_ME_FIRST.md`, `AGENT_HANDOFF.md`, `INVENTORY_DESIGN.md`, and the existing stock/returns plans. Confirm that the inventory foundation is complete; if not, stop and report blockers.

Implement demo-data workflows with auditable stock movements:
1. Receive stock with quantity, unit, date, and cost where known.
2. Support controlled stock adjustments with reason and actor.
3. Link returns to the original sale line; cap returns at quantity sold minus prior returns.
4. Restock only items marked usable; do not restock damaged/opened goods automatically.
5. Refund amount cannot exceed the refundable amount for the returned quantity.
6. Preserve original sales and historical sale-time cost; never rewrite history to fabricate profit.
7. Unknown cost remains unknown and excluded from reliable profit calculations.
8. Add focused tests for boundary cases.

Do not infer return windows, pack conversions, or product units. Do not enable live stock deduction unless checkout/stock movement is atomic on the authoritative server/database. No SQL execution, cloud writes, deployment, commit, or push.
