-- Phase 8D.1B.2: trusted returns and refunds.
-- PREPARED ONLY. Depends on 005 and 006.
begin;

create or replace function public.trusted_return(p_request jsonb)
returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := public.trusted_require_active_staff(); v_op uuid := (p_request->>'operation_id')::uuid; v_sale text:=p_request->>'sale_id'; v_reason text:=nullif(trim(p_request->>'reason'),''); v_method text:=coalesce(p_request->>'refund_method','cash'); v_reserved record; v_return uuid:=gen_random_uuid(); v_total numeric:=0; v_line jsonb; v_source public.sale_lines%rowtype; v_qty numeric; v_prior numeric; v_requested numeric; v_refund numeric; v_unit text; v_line_id uuid; v_balance public.inventory_balances%rowtype; v_return_line uuid;
begin
  if v_op is null or nullif(trim(v_sale),'') is null or v_reason is null or v_method not in ('cash','bank','digital') or jsonb_typeof(p_request->'lines')<>'array' or jsonb_array_length(p_request->'lines')=0 then raise exception 'invalid return request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'return',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  perform public.trusted_lock_entities(array['operation:'||v_op::text,'sale:'||v_sale] || array(select distinct 'inventory:'||sl.product_variant_id::text from public.sale_lines sl where sl.sale_id=v_sale order by 'inventory:'||sl.product_variant_id::text));
  if not exists(select 1 from public.sales where id=v_sale) then raise exception 'completed sale is required' using errcode='22023'; end if;
  for v_line_id, v_requested in select (value->>'sale_line_id')::uuid, sum((value->>'quantity')::numeric) from jsonb_array_elements(p_request->'lines') group by value->>'sale_line_id' loop
    select quantity into v_qty from public.sale_lines where id=v_line_id and sale_id=v_sale;
    if v_qty is null then raise exception 'sale line is invalid' using errcode='22023'; end if;
    select coalesce(sum(rl.quantity),0) into v_prior from public.return_lines rl join public.customer_returns cr on cr.id=rl.return_id where rl.sale_line_id=v_line_id;
    if v_prior+v_requested>v_qty then raise exception 'return quantity exceeds sold quantity' using errcode='23514'; end if;
  end loop;
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    select * into v_source from public.sale_lines where id=(v_line->>'sale_line_id')::uuid and sale_id=v_sale for share;
    if not found then raise exception 'sale line is invalid' using errcode='22023'; end if;
    v_qty:=public.trusted_quantity((v_line->>'quantity')::numeric); v_unit:=v_line->>'selling_unit';
    if v_unit is distinct from v_source.selling_unit then raise exception 'selling unit mismatch' using errcode='22023'; end if;
    select coalesce(sum(rl.quantity),0) into v_prior from public.return_lines rl join public.customer_returns cr on cr.id=rl.return_id where rl.sale_line_id=v_source.id;
    if v_prior+v_qty>v_source.quantity then raise exception 'return quantity exceeds sold quantity' using errcode='23514'; end if;
    v_refund:=public.trusted_money(v_source.actual_unit_price*v_qty,true); v_total:=v_total+v_refund;
    if (v_line->>'condition') not in ('unopened_resellable','opened_inspection','damaged','unsuitable') then raise exception 'invalid return condition' using errcode='22023'; end if;
  end loop;
  v_total:=public.trusted_money(v_total,true);
  if v_method='cash' and (p_request->>'register_session_id') is null then raise exception 'cash refund requires register session' using errcode='22023'; end if;
  insert into public.customer_returns(id,operation_id,sale_id,reason,refund_method,refund_total,actor) values(v_return,v_op,v_sale,v_reason,v_method,v_total,v_actor);
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    select * into v_source from public.sale_lines where id=(v_line->>'sale_line_id')::uuid for share; v_qty:=(v_line->>'quantity')::numeric; v_refund:=public.trusted_money(v_source.actual_unit_price*v_qty,true);
    insert into public.return_lines(return_id,sale_line_id,quantity,condition,refund_amount,cost_reversal,snapshot) values(v_return,v_source.id,v_qty,v_line->>'condition',v_refund,v_source.purchase_cost_snapshot,jsonb_build_object('product_snapshot',v_source.product_snapshot,'selling_unit',v_source.selling_unit,'historical_unit_price',v_source.actual_unit_price)) returning id into v_return_line;
    if v_line->>'condition'='unopened_resellable' then
      v_balance:=public.trusted_apply_inventory_delta(gen_random_uuid(),v_source.product_variant_id,'return',case when v_source.selling_unit='pack' then v_qty else 0 end,case when v_source.selling_unit='loose' then v_qty else 0 end,case when v_source.selling_unit='unit' then v_qty else 0 end,'customer return','return',v_return::text);
    end if;
  end loop;
  insert into public.refunds(operation_id,return_id,amount,refund_method,actor) values(v_op,v_return,v_total,v_method,v_actor);
  if v_method='cash' then perform public.trusted_record_cash_movement(v_op,(p_request->>'register_session_id')::uuid,'refund',v_total,-v_total,'refund',v_return::text,v_reason); end if;
  perform public.trusted_record_audit(v_op,'return','customer_return',v_return::text,jsonb_build_object('sale_id',v_sale,'refund_total',v_total));
  v_line:=jsonb_build_object('return_id',v_return,'sale_id',v_sale,'refund_total',v_total,'refund_method',v_method);
  perform public.trusted_complete_operation(v_op,v_line,'return',v_return::text); return v_line;
end $$;

commit;
