-- Phase 8A least-privilege grants and RLS preparation.
-- PREPARED ONLY; requires 001_schema.sql and the reviewed Phase A helpers.

begin;

-- Remove legacy open policies and direct mutation privileges. Future writes use trusted functions.
drop policy if exists "Allow all on items" on public.items;
drop policy if exists "Allow all on sales" on public.sales;
revoke all on table public.items, public.sales from anon, authenticated;
grant select on table public.items to authenticated;
grant select on table public.product_variants to authenticated;

create policy items_staff_read on public.items for select to authenticated
  using ((select public.is_active_staff()) and coalesce(active, true));
create policy variants_staff_read on public.product_variants for select to authenticated
  using ((select public.is_active_staff()) and approval_status = 'approved' and active);

-- Sales are owner-read only; no direct client INSERT/UPDATE/DELETE.
alter table public.sales enable row level security;
create policy sales_owner_read on public.sales for select to authenticated
  using ((select public.is_owner()));

-- Private tables are owner-readable and inaccessible to anon/cashiers.
do $$
declare t text;
begin
  foreach t in array array['inventory_balances','inventory_movements','inventory_cost_pools','operation_idempotency','suppliers','purchase_invoices','purchase_invoice_lines','supplier_payments','audit_events','product_prices','sale_lines','sale_payments','customer_returns','return_lines','refunds','expense_categories','expenses','register_sessions','cash_movements','register_reconciliations','legacy_id_mappings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;

grant select on table public.inventory_balances, public.inventory_movements, public.inventory_cost_pools,
  public.suppliers, public.purchase_invoices, public.purchase_invoice_lines, public.supplier_payments,
  public.product_prices, public.sale_lines, public.sale_payments, public.customer_returns, public.return_lines,
  public.refunds, public.expense_categories, public.expenses, public.register_sessions, public.cash_movements,
  public.register_reconciliations, public.legacy_id_mappings to authenticated;

create policy inventory_owner_read on public.inventory_balances for select to authenticated using ((select public.is_owner()));
create policy movements_owner_read on public.inventory_movements for select to authenticated using ((select public.is_owner()));
create policy costs_owner_read on public.inventory_cost_pools for select to authenticated using ((select public.is_owner()));
create policy suppliers_owner_read on public.suppliers for select to authenticated using ((select public.is_owner()));
create policy purchases_owner_read on public.purchase_invoices for select to authenticated using ((select public.is_owner()));
create policy purchase_lines_owner_read on public.purchase_invoice_lines for select to authenticated using ((select public.is_owner()));
create policy supplier_payments_owner_read on public.supplier_payments for select to authenticated using ((select public.is_owner()));
create policy audit_owner_read on public.audit_events for select to authenticated using ((select public.is_owner()));
create policy prices_staff_read on public.product_prices for select to authenticated using ((select public.is_active_staff()) and approved);
create policy sale_lines_owner_read on public.sale_lines for select to authenticated using ((select public.is_owner()));
create policy sale_payments_owner_read on public.sale_payments for select to authenticated using ((select public.is_owner()));
create policy returns_owner_read on public.customer_returns for select to authenticated using ((select public.is_owner()));
create policy return_lines_owner_read on public.return_lines for select to authenticated using ((select public.is_owner()));
create policy refunds_owner_read on public.refunds for select to authenticated using ((select public.is_owner()));
create policy categories_owner_read on public.expense_categories for select to authenticated using ((select public.is_owner()));
create policy expenses_owner_read on public.expenses for select to authenticated using ((select public.is_owner()));
create policy registers_owner_read on public.register_sessions for select to authenticated using ((select public.is_owner()));
create policy cash_owner_read on public.cash_movements for select to authenticated using ((select public.is_owner()));
create policy reconciliation_owner_read on public.register_reconciliations for select to authenticated using ((select public.is_owner()));
create policy mappings_owner_read on public.legacy_id_mappings for select to authenticated using ((select public.is_owner()));

-- No anonymous access to business tables or prepared mutation records.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
-- Keep the reviewed public price-list function available to anonymous visitors;
-- privileged helper functions remain explicitly revoked by the Phase A foundation.

-- Future trusted operations must be explicitly granted EXECUTE by their own migration.
revoke all on table public.operation_idempotency from authenticated;
revoke all on table public.audit_events from authenticated;

commit;
