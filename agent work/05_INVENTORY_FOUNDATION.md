# Phase 5 — Inventory foundation using demo data

## Goal
Build inventory workflows with synthetic data, without requiring the owner to enter actual counts yet.

## Agent prompt
Read `00_READ_ME_FIRST.md`, `AGENT_HANDOFF.md`, `INVENTORY_DESIGN.md`, `CHUNK_5_INVENTORY_FOUNDATION.md`, and `CHUNK_6_PRODUCT_DECISIONS.md` if present. Reconcile these documents with the current code before implementing.

Build only the smallest complete inventory foundation that fits the existing architecture:
1. Separate product/catalog data from inventory quantities and stock movements.
2. Keep stable product IDs and distinguish “not counted” from a counted quantity of zero.
3. Represent quantities in explicitly defined base units; do not guess pack conversions or units for products whose units are unknown.
4. Track missing cost distinctly from zero cost.
5. Keep cost/profit information owner-only.
6. Use clearly labeled synthetic fixtures and tests.
7. Do not make public price-list pages expose stock, cost, or profit.
8. Do not activate live inventory enforcement until the transaction path can reliably prevent overselling.

Do not invent the unit or conversion of any of the 88 products. Do not enter real opening stock, change production data, execute SQL, or enable cloud writes. If the current phase requires transactional database functions, stop and provide the required interface/schema design for review rather than pretending localStorage is authoritative across devices.
