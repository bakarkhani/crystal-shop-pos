-- Phase 8D.1B.5: narrow future RPC boundary.
-- PREPARED ONLY. This does not connect application routes or enable cloud writes.
begin;

do $$
declare v_name text;
begin
  foreach v_name in array array[
    'trusted_opening_stock(jsonb)','trusted_receive_stock(jsonb)','trusted_open_pack(jsonb)','trusted_adjust_inventory(jsonb)','trusted_checkout(jsonb)',
    'trusted_return(jsonb)','trusted_create_supplier(jsonb)','trusted_update_supplier(jsonb)','trusted_archive_supplier(jsonb)','trusted_create_purchase_draft(jsonb)','trusted_update_purchase_draft(jsonb)','trusted_finalize_purchase(jsonb)','trusted_supplier_payment(jsonb)',
    'trusted_open_register(jsonb)','trusted_record_expense(jsonb)','trusted_create_expense_category(jsonb)','trusted_archive_expense_category(jsonb)','trusted_cash_adjustment(jsonb)',
    'trusted_close_register(uuid,uuid,numeric,text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', v_name);
    execute format('grant execute on function public.%s to authenticated', v_name);
  end loop;
end $$;

-- Internal helpers are never callable by client roles.
revoke all on function public.trusted_current_actor() from public,anon,authenticated;
revoke all on function public.trusted_require_active_staff() from public,anon,authenticated;
revoke all on function public.trusted_require_owner() from public,anon,authenticated;
revoke all on function public.trusted_lock_entities(text[]) from public,anon,authenticated;
revoke all on function public.trusted_money(numeric,boolean) from public,anon,authenticated;
revoke all on function public.trusted_quantity(numeric) from public,anon,authenticated;
revoke all on function public.trusted_allocate_proportional(numeric,numeric[]) from public,anon,authenticated;
revoke all on function public.trusted_reserve_operation(uuid,text,text) from public,anon,authenticated;
revoke all on function public.trusted_complete_operation(uuid,jsonb,text,text) from public,anon,authenticated;
revoke all on function public.trusted_record_audit(uuid,text,text,text,jsonb) from public,anon,authenticated;
revoke all on function public.trusted_apply_inventory_delta(uuid,uuid,text,numeric,numeric,numeric,text,text,text) from public,anon,authenticated;
revoke all on function public.trusted_record_cash_movement(uuid,uuid,text,numeric,numeric,text,text,text) from public,anon,authenticated;
revoke all on function public.trusted_expected_cash(uuid) from public,anon,authenticated;

comment on function public.trusted_checkout(jsonb) is 'Future authenticated RPC. Server derives actor, prices, totals, inventory and cash effects. Does not expose costs.';
comment on function public.trusted_return(jsonb) is 'Future authenticated RPC. Refunds use immutable sale-line snapshots.';
comment on function public.trusted_finalize_purchase(jsonb) is 'Future owner RPC. Finalizes supplier invoice and receives stock atomically.';
comment on function public.trusted_supplier_payment(jsonb) is 'Future owner RPC. Applies one installment without receiving stock.';
comment on function public.trusted_close_register(uuid,uuid,numeric,text) is 'Future owner RPC. Closes an open session and records reconciliation.';

commit;
