-- Phase 8D.1B.1: trusted inventory and checkout transactions.
-- PREPARED ONLY. Depends on Phase 8A and 005_trusted_infrastructure.sql.
begin;

create or replace function public.trusted_opening_stock(p_request jsonb)
returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := public.trusted_require_owner();
  v_op uuid := (p_request->>'operation_id')::uuid;
  v_variant uuid := (p_request->>'product_variant_id')::uuid;
  v_reserved record;
  v_balance public.inventory_balances%rowtype;
  v_sealed numeric := coalesce((p_request->>'sealed_packs')::numeric,0);
  v_loose numeric := coalesce((p_request->>'loose_pieces')::numeric,0);
  v_units numeric := coalesce((p_request->>'individual_units')::numeric,0);
  v_reason text := nullif(trim(p_request->>'reason'),'');
begin
  if v_op is null or v_variant is null or v_sealed < 0 or v_loose < 0 or v_units < 0 or v_reason is null then
    raise exception 'invalid opening stock request' using errcode='22023';
  end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'inventory.opening',md5(p_request::text));
  if v_reserved.already_completed then return v_reserved.stored_result; end if;
  perform public.trusted_lock_entities(array['inventory:'||v_variant::text]);
  select * into v_balance from public.trusted_apply_inventory_delta(v_op,v_variant,'opening',v_sealed,v_loose,v_units,v_reason,'opening',v_op::text);
  perform public.trusted_record_audit(v_op,'inventory_opening','product_variant',v_variant::text,jsonb_build_object('reason',v_reason));
  perform public.trusted_complete_operation(v_op,jsonb_build_object('product_variant_id',v_variant,'balance',to_jsonb(v_balance)),'inventory_balance',v_variant::text);
  return jsonb_build_object('product_variant_id',v_variant,'balance',to_jsonb(v_balance));
end $$;

create or replace function public.trusted_receive_stock(p_request jsonb)
returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := public.trusted_require_owner(); v_op uuid := (p_request->>'operation_id')::uuid;
  v_variant uuid := (p_request->>'product_variant_id')::uuid; v_unit text := p_request->>'selling_unit';
  v_quantity numeric := public.trusted_quantity((p_request->>'quantity')::numeric);
  v_cost numeric := public.trusted_money((p_request->>'unit_cost')::numeric,true);
  v_reserved record; v_balance public.inventory_balances%rowtype; v_pieces integer;
begin
  if v_op is null or v_variant is null or v_unit not in ('pack','loose','unit') then raise exception 'invalid receiving request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'inventory.receive',md5(p_request::text));
  if v_reserved.already_completed then return v_reserved.stored_result; end if;
  select pieces_per_pack into v_pieces from public.product_variants where id=v_variant and active and approval_status='approved' for share;
  if not found or (v_unit='pack' and v_pieces is null) then raise exception 'approved variant or pack size is missing' using errcode='22023'; end if;
  v_balance := public.trusted_apply_inventory_delta(v_op,v_variant,'received',case when v_unit='pack' then v_quantity else 0 end,case when v_unit='loose' then v_quantity else 0 end,case when v_unit='unit' then v_quantity else 0 end,coalesce(nullif(trim(p_request->>'reason'),''),'supplier receipt'),'purchase',p_request->>'purchase_id');
  insert into public.inventory_cost_pools(product_variant_id,selling_unit,known_quantity,known_value,average_unit_cost)
  values(v_variant,v_unit,v_quantity,v_quantity*v_cost,v_cost)
  on conflict(product_variant_id,selling_unit) do update set known_value=public.inventory_cost_pools.known_value+excluded.known_value, known_quantity=public.inventory_cost_pools.known_quantity+excluded.known_quantity, average_unit_cost=case when public.inventory_cost_pools.known_quantity+excluded.known_quantity=0 then null else (public.inventory_cost_pools.known_value+excluded.known_value)/(public.inventory_cost_pools.known_quantity+excluded.known_quantity) end, updated_at=clock_timestamp();
  perform public.trusted_record_audit(v_op,'inventory_receive','product_variant',v_variant::text,jsonb_build_object('selling_unit',v_unit,'quantity',v_quantity));
  perform public.trusted_complete_operation(v_op,jsonb_build_object('product_variant_id',v_variant,'selling_unit',v_unit,'quantity',v_quantity,'balance',to_jsonb(v_balance)),'inventory_balance',v_variant::text);
  return jsonb_build_object('product_variant_id',v_variant,'selling_unit',v_unit,'quantity',v_quantity,'balance',to_jsonb(v_balance));
end $$;

create or replace function public.trusted_open_pack(p_request jsonb)
returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := public.trusted_require_active_staff(); v_op uuid := (p_request->>'operation_id')::uuid; v_variant uuid := (p_request->>'product_variant_id')::uuid; v_count numeric := public.trusted_quantity((p_request->>'pack_count')::numeric); v_pieces integer; v_reserved record; v_balance public.inventory_balances%rowtype;
begin
  if v_op is null or v_variant is null then raise exception 'invalid pack conversion request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'inventory.open_pack',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  select pieces_per_pack into v_pieces from public.product_variants where id=v_variant and active and approval_status='approved' for share;
  if not found or v_pieces is null then raise exception 'known pack size is required' using errcode='22023'; end if;
  v_balance := public.trusted_apply_inventory_delta(v_op,v_variant,'pack_opened',-v_count,v_count*v_pieces,0,coalesce(nullif(trim(p_request->>'reason'),''),'pack opened'),'pack_conversion',v_variant::text);
  update public.inventory_cost_pools set known_quantity=known_quantity+v_count*v_pieces, known_value=known_value+coalesce(average_unit_cost,0)*v_count*v_pieces, average_unit_cost=case when known_quantity+v_count*v_pieces=0 then null else (known_value+coalesce(average_unit_cost,0)*v_count*v_pieces)/(known_quantity+v_count*v_pieces) end, updated_at=clock_timestamp() where product_variant_id=v_variant and selling_unit='loose';
  perform public.trusted_record_audit(v_op,'inventory_pack_opened','product_variant',v_variant::text,jsonb_build_object('packs',v_count,'pieces_per_pack',v_pieces));
  perform public.trusted_complete_operation(v_op,jsonb_build_object('product_variant_id',v_variant,'packs',v_count,'pieces_per_pack',v_pieces,'balance',to_jsonb(v_balance)),'inventory_balance',v_variant::text);
  return jsonb_build_object('product_variant_id',v_variant,'packs',v_count,'pieces_per_pack',v_pieces,'balance',to_jsonb(v_balance));
end $$;

create or replace function public.trusted_adjust_inventory(p_request jsonb)
returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := public.trusted_require_owner(); v_op uuid := (p_request->>'operation_id')::uuid; v_variant uuid := (p_request->>'product_variant_id')::uuid; v_reserved record; v_balance public.inventory_balances%rowtype; v_reason text:=nullif(trim(p_request->>'reason'),'');
begin
  if v_op is null or v_variant is null or v_reason is null then raise exception 'adjustment reason is required' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'inventory.adjust',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  v_balance := public.trusted_apply_inventory_delta(v_op,v_variant,'adjustment',coalesce((p_request->>'sealed_pack_delta')::numeric,0),coalesce((p_request->>'loose_piece_delta')::numeric,0),coalesce((p_request->>'individual_unit_delta')::numeric,0),v_reason,'adjustment',v_variant::text);
  perform public.trusted_record_audit(v_op,'inventory_adjustment','product_variant',v_variant::text,jsonb_build_object('reason',v_reason));
  perform public.trusted_complete_operation(v_op,jsonb_build_object('product_variant_id',v_variant,'balance',to_jsonb(v_balance)),'inventory_balance',v_variant::text);
  return jsonb_build_object('product_variant_id',v_variant,'balance',to_jsonb(v_balance));
end $$;

create or replace function public.trusted_checkout(p_request jsonb)
returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := public.trusted_require_active_staff(); v_op uuid := (p_request->>'operation_id')::uuid; v_reserved record; v_sale_id text := 'sale-'||v_op::text; v_payment text:=coalesce(p_request->>'payment_method','cash'); v_received numeric:=public.trusted_money(coalesce((p_request->>'amount_received')::numeric,0),true); v_total numeric:=0; v_change numeric:=0; v_line jsonb; v_variant public.product_variants%rowtype; v_price public.product_prices%rowtype; v_unit text; v_qty numeric; v_regular numeric; v_actual numeric; v_min numeric; v_line_total numeric; v_snapshot jsonb; v_line_id uuid; v_balance public.inventory_balances%rowtype; v_cash_op uuid;
begin
  if v_op is null or jsonb_typeof(p_request->'lines')<>'array' or jsonb_array_length(p_request->'lines')=0 or v_payment not in ('cash','bank','digital') then raise exception 'invalid checkout request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'checkout',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  perform public.trusted_lock_entities(array['operation:'||v_op::text] || array(select distinct 'inventory:'||(x->>'product_variant_id') from jsonb_array_elements(p_request->'lines') x order by 'inventory:'||(x->>'product_variant_id')));
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    v_unit:=v_line->>'selling_unit'; v_qty:=public.trusted_quantity((v_line->>'quantity')::numeric);
    if v_unit not in ('pack','loose','unit') then raise exception 'unsupported selling unit' using errcode='22023'; end if;
    select * into v_variant from public.product_variants where id=(v_line->>'product_variant_id')::uuid and active and approval_status='approved' for share;
    if not found then raise exception 'approved product variant is required' using errcode='22023'; end if;
    select * into v_price from public.product_prices where product_variant_id=v_variant.id and approved;
    if v_unit='pack' then v_regular:=v_price.regular_pack; v_min:=v_price.minimum_pack; elsif v_unit='loose' then v_regular:=v_price.regular_loose; v_min:=v_price.minimum_loose; else v_regular:=v_price.regular_unit; v_min:=null; end if;
    if v_regular is null then raise exception 'approved price is missing' using errcode='22023'; end if;
    v_actual:=coalesce((v_line->>'unit_price')::numeric,v_regular); v_actual:=public.trusted_money(v_actual,true);
    if v_actual>v_regular or (v_min is not null and v_actual<v_min) or (v_min is null and v_actual<v_regular and not public.is_owner()) then raise exception 'price is outside authorization' using errcode='42501'; end if;
    v_line_total:=public.trusted_money(v_actual*v_qty,true); v_total:=v_total+v_line_total;
    select * into v_balance from public.inventory_balances where product_variant_id=v_variant.id for update;
    if not found or (v_unit='pack' and v_balance.sealed_packs<v_qty) or (v_unit='loose' and v_balance.loose_pieces<v_qty) or (v_unit='unit' and v_balance.individual_units<v_qty) then raise exception 'insufficient inventory' using errcode='23514'; end if;
  end loop;
  v_total:=public.trusted_money(v_total,true); if v_payment='cash' then if (p_request->>'register_session_id') is null then raise exception 'cash checkout requires register session' using errcode='22023'; end if; if v_received<v_total then raise exception 'underpayment is not allowed' using errcode='22023'; end if; v_change:=v_received-v_total; end if;
  insert into public.sales(id,date_iso,lines,total,amount_received,change,created_by) values(v_sale_id,clock_timestamp(),p_request->'lines',v_total,v_received,v_change,v_actor);
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    v_unit:=v_line->>'selling_unit'; v_qty:=(v_line->>'quantity')::numeric; select * into v_variant from public.product_variants where id=(v_line->>'product_variant_id')::uuid; select * into v_price from public.product_prices where product_variant_id=v_variant.id;
    if v_unit='pack' then v_regular:=v_price.regular_pack; elsif v_unit='loose' then v_regular:=v_price.regular_loose; else v_regular:=v_price.regular_unit; end if; v_actual:=public.trusted_money(coalesce((v_line->>'unit_price')::numeric,v_regular),true); v_line_total:=public.trusted_money(v_actual*v_qty,true);
    v_snapshot:=jsonb_build_object('item_id',v_variant.item_id,'variant_id',v_variant.id,'brand',v_variant.brand,'family',v_variant.family,'pack_type',v_variant.pack_type,'diaper_size',v_variant.diaper_size);
    insert into public.sale_lines(sale_id,product_variant_id,product_snapshot,selling_unit,quantity,regular_unit_price,actual_unit_price,discount_amount,line_total,cost_complete) values(v_sale_id,v_variant.id,v_snapshot,v_unit,v_qty,v_regular, v_actual,public.trusted_money((v_regular-v_actual)*v_qty,true),v_line_total,false) returning id into v_line_id;
    v_balance:=public.trusted_apply_inventory_delta(gen_random_uuid(),v_variant.id,'sale',case when v_unit='pack' then -v_qty else 0 end,case when v_unit='loose' then -v_qty else 0 end,case when v_unit='unit' then -v_qty else 0 end,'checkout','sale',v_sale_id);
  end loop;
  insert into public.sale_payments(sale_id,payment_method,amount) values(v_sale_id,v_payment,v_total);
  if v_payment='cash' and (p_request->>'register_session_id') is not null then v_cash_op:=v_op; perform public.trusted_record_cash_movement(v_cash_op,(p_request->>'register_session_id')::uuid,'sale',v_total,v_total,'sale',v_sale_id,'cash sale'); end if;
  perform public.trusted_record_audit(v_op,'checkout','sale',v_sale_id,jsonb_build_object('total',v_total,'payment_method',v_payment));
  v_snapshot:=jsonb_build_object('sale_id',v_sale_id,'total',v_total,'change',v_change,'payment_method',v_payment);
  perform public.trusted_complete_operation(v_op,v_snapshot,'sale',v_sale_id); return v_snapshot;
end $$;

commit;
