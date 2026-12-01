-- Privileged assertions for committed remaining-scenario outcomes.
\set ON_ERROR_STOP on
begin;
do $$
declare v_count integer; v_stock numeric; v_payments integer; v_sessions integer; v_audits integer;
begin
  select count(*) into v_count from public.sales where id in ('sale-40000000-0000-0000-0000-000000000501','sale-40000000-0000-0000-0000-000000000502','sale-40000000-0000-0000-0000-000000000611','sale-40000000-0000-0000-0000-000000000612');
  if v_count>4 then raise exception 'checkout evidence contains duplicate sales: %',v_count; end if;
  select count(*) into v_audits from public.audit_events where operation_id in ('40000000-0000-0000-0000-000000000501','40000000-0000-0000-0000-000000000502','40000000-0000-0000-0000-000000000503','40000000-0000-0000-0000-000000000509','40000000-0000-0000-0000-000000000510');
  if v_audits>5 then raise exception 'replay/return audit duplication detected: %',v_audits; end if;
  select count(*) into v_count from public.customer_returns where operation_id in ('40000000-0000-0000-0000-000000000509','40000000-0000-0000-0000-000000000510');
  if v_count>1 then raise exception 'concurrent returns duplicated return records: %',v_count; end if;
  select count(*) into v_payments from public.supplier_payments where purchase_id=(select id from public.purchase_invoices where operation_id='40000000-0000-0000-0000-000000000402');
  if v_payments>1 then raise exception 'supplier payment race produced duplicate/overpayment records: %',v_payments; end if;
  select count(*) into v_count from public.purchase_invoices where operation_id='40000000-0000-0000-0000-000000000506';
  if v_count>1 then raise exception 'purchase finalization duplicated invoice'; end if;
  select count(*) into v_sessions from public.register_sessions where register_reference='8d2d-register-race';
  if v_sessions>1 then raise exception 'register opening race produced duplicate sessions: %',v_sessions; end if;
  select sealed_packs into v_stock from public.inventory_balances where product_variant_id='40000000-0000-0000-0000-0000000000a0';
  if v_stock<0 then raise exception 'multi-product race produced negative stock: %',v_stock; end if;
end $$;
rollback;
