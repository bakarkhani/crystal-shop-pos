-- Phase 8D.2A post-migration smoke assertions.
-- Verification asset only; never install as a migration.
begin;

do $$
declare
  v_name text;
  v_tables text[] := array[
    'product_variants','inventory_balances','inventory_movements','inventory_cost_pools',
    'operation_idempotency','suppliers','purchase_invoices','purchase_invoice_lines',
    'supplier_payments','audit_events','product_prices','sale_lines','sale_payments',
    'customer_returns','return_lines','refunds','expense_categories','expenses',
    'register_sessions','cash_movements','register_reconciliations'
  ];
  v_rpcs text[] := array[
    'trusted_opening_stock(jsonb)','trusted_receive_stock(jsonb)',
    'trusted_open_pack(jsonb)','trusted_adjust_inventory(jsonb)',
    'trusted_checkout(jsonb)','trusted_return(jsonb)',
    'trusted_create_supplier(jsonb)','trusted_update_supplier(jsonb)',
    'trusted_archive_supplier(jsonb)','trusted_create_purchase_draft(jsonb)',
    'trusted_update_purchase_draft(jsonb)','trusted_finalize_purchase(jsonb)',
    'trusted_supplier_payment(jsonb)','trusted_open_register(jsonb)',
    'trusted_record_expense(jsonb)','trusted_create_expense_category(jsonb)',
    'trusted_archive_expense_category(jsonb)','trusted_cash_adjustment(jsonb)',
    'trusted_close_register(uuid,uuid,numeric,text)'
  ];
begin
  foreach v_name in array v_tables loop
    if to_regclass('public.' || v_name) is null then
      raise exception 'missing required table: %', v_name;
    end if;
  end loop;

  foreach v_name in array v_rpcs loop
    if to_regprocedure('public.' || v_name) is null then
      raise exception 'missing required function: %', v_name;
    end if;
    if not has_function_privilege('authenticated', 'public.' || v_name, 'EXECUTE') then
      raise exception 'authenticated EXECUTE missing: %', v_name;
    end if;
    if has_function_privilege('anon', 'public.' || v_name, 'EXECUTE') then
      raise exception 'anonymous EXECUTE unexpectedly present: %', v_name;
    end if;
  end loop;

  if has_function_privilege('authenticated',
       'public.trusted_apply_inventory_delta(uuid,uuid,text,numeric,numeric,numeric,text,text,text)',
       'EXECUTE') then
    raise exception 'internal inventory helper is executable by authenticated';
  end if;

  if not exists (select 1 from pg_indexes where schemaname='public' and indexname='operation_idempotency_actor_idx') then
    raise exception 'operation idempotency actor index missing';
  end if;
  if not exists (select 1 from pg_indexes where schemaname='public' and indexname='register_reconciliations_operation_idx') then
    raise exception 'register reconciliation operation index missing';
  end if;
end $$;

rollback;
