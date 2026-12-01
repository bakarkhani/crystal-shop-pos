-- Run after the baseline and Phase 8A migrations on the persistent local test DB.
begin;
do $$
declare
  required text[] := array['items','sales','staff','product_variants','inventory_balances','inventory_movements','inventory_cost_pools','operation_idempotency','suppliers','purchase_invoices','purchase_invoice_lines','supplier_payments','audit_events','product_prices','sale_lines','sale_payments','customer_returns','return_lines','refunds','expense_categories','expenses','register_sessions','cash_movements','register_reconciliations','legacy_id_mappings'];
  missing text;
begin
  select string_agg(x, ', ' order by x) into missing
  from unnest(required) x
  where to_regclass('public.' || x) is null;
  if missing is not null then raise exception 'Schema assertion failed; missing tables: %', missing; end if;
end $$;
do $$
begin
  if to_regprocedure('public.is_active_staff()') is null or to_regprocedure('public.is_owner()') is null then raise exception 'Schema assertion failed; required role functions are missing'; end if;
  if to_regprocedure('public.get_public_price_list()') is null then raise exception 'Schema assertion failed; public price-list function is missing'; end if;
  if to_regclass('public.product_variants') is null then raise exception 'Schema assertion failed; product_variants is missing'; end if;
end $$;
do $$
begin
  if not exists (select 1 from pg_indexes where schemaname='public' and indexname='inventory_movements_variant_date_idx') then raise exception 'Schema assertion failed; inventory movement index is missing'; end if;
  if not exists (select 1 from pg_constraint where conrelid='public.product_variants'::regclass and contype='u') then raise exception 'Constraint assertion failed; product variant uniqueness is missing'; end if;
  if not exists (select 1 from pg_constraint where conrelid='public.inventory_balances'::regclass and contype='c') then raise exception 'Constraint assertion failed; inventory checks are missing'; end if;
end $$;
do $$
begin
  if not exists (select 1 from information_schema.role_table_grants where table_schema='public' and table_name='items' and grantee='authenticated' and privilege_type='SELECT') then raise exception 'Grant assertion failed; authenticated catalog read grant is missing'; end if;
  if exists (select 1 from information_schema.role_table_grants where table_schema='public' and table_name='items' and grantee='anon' and privilege_type in ('SELECT','INSERT','UPDATE','DELETE')) then raise exception 'Grant assertion failed; anon has direct items access'; end if;
end $$;
do $$
begin
  if not exists (select 1 from public.items where id='legacy-synthetic' and price=100) then raise exception 'Legacy assertion failed; synthetic item was not preserved'; end if;
  if not exists (select 1 from public.sales where id='legacy-sale-synthetic' and total=100) then raise exception 'Legacy assertion failed; synthetic sale was not preserved'; end if;
end $$;
rollback;
