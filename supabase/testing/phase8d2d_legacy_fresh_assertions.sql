\set ON_ERROR_STOP on
begin;
do $$
declare v_table text; v_function text;
begin
  if to_regclass('public.items') is null or to_regclass('public.sales') is null or to_regclass('public.product_variants') is null
     or to_regclass('public.operation_idempotency') is null or to_regclass('public.audit_events') is null
     or to_regprocedure('public.trusted_checkout(jsonb)') is null then
    raise exception 'fresh target missing required foundation or trusted function';
  end if;
  foreach v_function in array array[
    'trusted_opening_stock(jsonb)','trusted_receive_stock(jsonb)','trusted_open_pack(jsonb)','trusted_adjust_inventory(jsonb)',
    'trusted_checkout(jsonb)','trusted_return(jsonb)','trusted_finalize_purchase(jsonb)','trusted_supplier_payment(jsonb)',
    'trusted_open_register(jsonb)','trusted_record_expense(jsonb)','trusted_cash_adjustment(jsonb)','trusted_close_register(uuid,uuid,numeric,text)'
  ] loop
    if to_regprocedure('public.'||v_function) is null then raise exception 'fresh target missing trusted function %',v_function; end if;
  end loop;
  foreach v_table in array array['items','sales','staff','product_variants','inventory_balances','inventory_cost_pools','operation_idempotency','purchase_invoices','supplier_payments','audit_events','cash_movements','register_reconciliations'] loop
    if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=v_table and c.relrowsecurity) then
      raise exception 'fresh target RLS is not enabled on %',v_table;
    end if;
    if has_table_privilege('authenticated','public.'||v_table,'INSERT') or has_table_privilege('authenticated','public.'||v_table,'UPDATE') or has_table_privilege('authenticated','public.'||v_table,'DELETE') or has_table_privilege('authenticated','public.'||v_table,'TRUNCATE') then
      raise exception 'fresh target exposes direct authenticated mutation on %',v_table;
    end if;
  end loop;
  if has_function_privilege('anon','public.trusted_checkout(jsonb)','EXECUTE') or not has_function_privilege('authenticated','public.trusted_checkout(jsonb)','EXECUTE') then
    raise exception 'fresh target checkout RPC ACL is incorrect';
  end if;
  if has_function_privilege('authenticated','public.trusted_lock_entities(text[])','EXECUTE') or has_function_privilege('authenticated','public.trusted_expected_cash(uuid)','EXECUTE') then
    raise exception 'fresh target exposes internal trusted helpers';
  end if;
  if exists(select 1 from public.items) or exists(select 1 from public.sales) or exists(select 1 from public.inventory_balances) or exists(select 1 from public.inventory_cost_pools) or exists(select 1 from public.cash_movements) or exists(select 1 from public.audit_events) then
    raise exception 'fresh target contains fabricated business or financial rows';
  end if;
end $$;
rollback;
