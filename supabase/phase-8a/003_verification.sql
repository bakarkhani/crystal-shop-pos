-- Phase 8A verification queries. Read-only; run only after a disposable test migration.
-- These checks do not prove production state.

select table_name from information_schema.tables
where table_schema = 'public' and table_name in
('product_variants','inventory_balances','inventory_movements','inventory_cost_pools',
 'operation_idempotency','suppliers','purchase_invoices','purchase_invoice_lines','supplier_payments','audit_events')
order by table_name;

select tablename, policyname, roles, cmd from pg_policies
where schemaname = 'public'
  and tablename in ('items','sales','product_variants','inventory_balances','inventory_movements','inventory_cost_pools','suppliers','purchase_invoices','purchase_invoice_lines','supplier_payments','audit_events')
order by tablename, policyname;

select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon','authenticated')
  and table_name in ('items','sales','product_variants','inventory_balances','inventory_movements','inventory_cost_pools','suppliers','purchase_invoices','purchase_invoice_lines','supplier_payments','audit_events')
order by table_name, grantee, privilege_type;

select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid in ('public.purchase_invoices'::regclass,'public.supplier_payments'::regclass,
                    'public.inventory_movements'::regclass,'public.operation_idempotency'::regclass);

select proname, has_function_privilege('anon', oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', oid, 'EXECUTE') as authenticated_execute
from pg_proc where pronamespace = 'public'::regnamespace
  and proname in ('get_public_price_list','is_active_staff','is_owner','require_staff');
