-- Phase 8D.2C additive transaction and financial-integrity corrections.
-- Apply after 012. Never rewrite already-applied migrations 000-012.
begin;

-- Settlement money remains two-decimal currency. Internal acquisition unit
-- costs use the schema's numeric(20,8) precision; extended scale is not a
-- license to pass a negative, null, or out-of-range value.
create or replace function public.trusted_unit_cost(p_amount numeric, p_allow_zero boolean default true)
returns numeric language plpgsql immutable security invoker
set search_path=pg_catalog,public as $$
begin
  if p_amount is null or p_amount<0 or (not p_allow_zero and p_amount=0)
     or scale(p_amount)>8 or p_amount>=1e12 then
    raise exception 'invalid acquisition unit cost' using errcode='22023';
  end if;
  return round(p_amount,8);
end $$;

create or replace function public.trusted_acquisition_value(p_amount numeric, p_allow_zero boolean default true)
returns numeric language plpgsql immutable security invoker
set search_path=pg_catalog,public as $$
begin
  if p_amount is null or p_amount<0 or (not p_allow_zero and p_amount=0)
     or scale(p_amount)>6 or p_amount>=1e14 then
    raise exception 'invalid acquisition value' using errcode='22023';
  end if;
  return round(p_amount,6);
end $$;

-- Consume a cost pool without inventing a missing cost. Known quantity is
-- consumed first, matching the existing JavaScript costing contract. Missing
-- pool quantity is explicitly classified as unknown before consumption.
create or replace function public.trusted_consume_inventory_cost(
  p_product_variant_id uuid,p_selling_unit text,p_quantity numeric)
returns table(unit_cost numeric,cogs numeric,cost_complete boolean)
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_pool public.inventory_cost_pools%rowtype; v_qty numeric:=public.trusted_quantity(p_quantity);
  v_known_take numeric; v_unknown_take numeric; v_unit numeric; v_value_take numeric;
begin
  if p_product_variant_id is null or p_selling_unit not in ('pack','loose','unit') then raise exception 'invalid cost consumption request' using errcode='22023'; end if;
  perform public.trusted_lock_entities(array['cost:'||p_product_variant_id::text||':'||p_selling_unit]);
  select * into v_pool from public.inventory_cost_pools where product_variant_id=p_product_variant_id and selling_unit=p_selling_unit for update;
  if not found then
    insert into public.inventory_cost_pools(product_variant_id,selling_unit,unknown_quantity)
    values(p_product_variant_id,p_selling_unit,v_qty) returning * into v_pool;
  elsif v_pool.known_quantity+v_pool.unknown_quantity<v_qty then
    update public.inventory_cost_pools set unknown_quantity=unknown_quantity+(v_qty-v_pool.known_quantity-v_pool.unknown_quantity),updated_at=clock_timestamp()
    where product_variant_id=p_product_variant_id and selling_unit=p_selling_unit returning * into v_pool;
  end if;
  v_known_take:=least(v_qty,v_pool.known_quantity); v_unknown_take:=v_qty-v_known_take;
  v_unit:=case when v_pool.known_quantity>0 then v_pool.known_value/v_pool.known_quantity end;
  v_value_take:=case when v_unit is null then 0 else least(v_pool.known_value,round(v_unit*v_known_take,6)) end;
  update public.inventory_cost_pools set
    known_quantity=known_quantity-v_known_take, unknown_quantity=unknown_quantity-v_unknown_take,
    known_value=known_value-v_value_take,
    average_unit_cost=case when known_quantity-v_known_take>0 then (known_value-v_value_take)/(known_quantity-v_known_take) else null end,
    updated_at=clock_timestamp()
  where product_variant_id=p_product_variant_id and selling_unit=p_selling_unit;
  unit_cost:=case when v_unknown_take=0 then round(v_unit,8) end;
  cogs:=case when v_unknown_take=0 then v_value_take end;
  cost_complete:=v_unknown_take=0; return next;
end $$;

create or replace function public.trusted_restore_inventory_cost(
  p_product_variant_id uuid,p_selling_unit text,p_quantity numeric,p_unit_cost numeric default null,p_total_value numeric default null)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_qty numeric:=public.trusted_quantity(p_quantity); v_unit numeric; v_value numeric;
begin
  if p_product_variant_id is null or p_selling_unit not in ('pack','loose','unit') then raise exception 'invalid cost restoration request' using errcode='22023'; end if;
  if p_unit_cost is null and p_total_value is not null then raise exception 'total value requires a known unit cost' using errcode='22023'; end if;
  if p_unit_cost is not null then
    v_unit:=public.trusted_unit_cost(p_unit_cost,true);
    v_value:=public.trusted_acquisition_value(coalesce(p_total_value,round(v_unit*v_qty,6)),true);
  end if;
  perform public.trusted_lock_entities(array['cost:'||p_product_variant_id::text||':'||p_selling_unit]);
  insert into public.inventory_cost_pools(product_variant_id,selling_unit,known_quantity,unknown_quantity,known_value,average_unit_cost)
  values(p_product_variant_id,p_selling_unit,case when v_unit is null then 0 else v_qty end,case when v_unit is null then v_qty else 0 end,coalesce(v_value,0),v_unit)
  on conflict(product_variant_id,selling_unit) do update set
    known_quantity=public.inventory_cost_pools.known_quantity+excluded.known_quantity,
    unknown_quantity=public.inventory_cost_pools.unknown_quantity+excluded.unknown_quantity,
    known_value=public.inventory_cost_pools.known_value+excluded.known_value,
    average_unit_cost=case when public.inventory_cost_pools.known_quantity+excluded.known_quantity>0 then
      (public.inventory_cost_pools.known_value+excluded.known_value)/(public.inventory_cost_pools.known_quantity+excluded.known_quantity) end,
    updated_at=clock_timestamp();
end $$;

create or replace function public.trusted_opening_stock(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner();v_op uuid:=(p_request->>'operation_id')::uuid;v_variant uuid:=(p_request->>'product_variant_id')::uuid;
  v_reserved record;v_balance public.inventory_balances%rowtype;v_sealed numeric:=coalesce((p_request->>'sealed_packs')::numeric,0);
  v_loose numeric:=coalesce((p_request->>'loose_pieces')::numeric,0);v_units numeric:=coalesce((p_request->>'individual_units')::numeric,0);
  v_reason text:=nullif(trim(p_request->>'reason'),'');v_result jsonb;
begin
  if v_op is null or v_variant is null or v_sealed<0 or v_loose<0 or v_units<0 or v_reason is null then raise exception 'invalid opening stock request' using errcode='22023';end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'inventory.opening',md5(p_request::text));if v_reserved.already_completed then return v_reserved.stored_result;end if;
  perform public.trusted_lock_entities(array['inventory:'||v_variant::text,'cost:'||v_variant::text||':loose','cost:'||v_variant::text||':pack','cost:'||v_variant::text||':unit']);
  if exists(select 1 from public.inventory_movements where product_variant_id=v_variant and movement_type='opening') then raise exception 'opening stock already exists' using errcode='23505';end if;
  select * into v_balance from public.trusted_apply_inventory_delta(v_op,v_variant,'opening',v_sealed,v_loose,v_units,v_reason,'opening',v_op::text);
  if v_sealed>0 then perform public.trusted_restore_inventory_cost(v_variant,'pack',v_sealed,null,null);end if;
  if v_loose>0 then perform public.trusted_restore_inventory_cost(v_variant,'loose',v_loose,null,null);end if;
  if v_units>0 then perform public.trusted_restore_inventory_cost(v_variant,'unit',v_units,null,null);end if;
  perform public.trusted_record_audit(v_op,'inventory_opening','product_variant',v_variant::text,jsonb_build_object('reason',v_reason,'cost_known',false));
  v_result:=jsonb_build_object('product_variant_id',v_variant,'balance',to_jsonb(v_balance));perform public.trusted_complete_operation(v_op,v_result,'inventory_balance',v_variant::text);return v_result;
end $$;

create or replace function public.trusted_adjust_inventory(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner();v_op uuid:=(p_request->>'operation_id')::uuid;v_variant uuid:=(p_request->>'product_variant_id')::uuid;
  v_reserved record;v_balance public.inventory_balances%rowtype;v_reason text:=nullif(trim(p_request->>'reason'),'');
  v_pack numeric:=coalesce((p_request->>'sealed_pack_delta')::numeric,0);v_loose numeric:=coalesce((p_request->>'loose_piece_delta')::numeric,0);
  v_unit numeric:=coalesce((p_request->>'individual_unit_delta')::numeric,0);v_result jsonb;
begin
  if v_op is null or v_variant is null or v_reason is null then raise exception 'adjustment reason is required' using errcode='22023';end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'inventory.adjust',md5(p_request::text));if v_reserved.already_completed then return v_reserved.stored_result;end if;
  perform public.trusted_lock_entities(array['inventory:'||v_variant::text,'cost:'||v_variant::text||':loose','cost:'||v_variant::text||':pack','cost:'||v_variant::text||':unit']);
  v_balance:=public.trusted_apply_inventory_delta(v_op,v_variant,'adjustment',v_pack,v_loose,v_unit,v_reason,'adjustment',v_variant::text);
  if v_pack>0 then perform public.trusted_restore_inventory_cost(v_variant,'pack',v_pack,null,null);elsif v_pack<0 then perform public.trusted_consume_inventory_cost(v_variant,'pack',-v_pack);end if;
  if v_loose>0 then perform public.trusted_restore_inventory_cost(v_variant,'loose',v_loose,null,null);elsif v_loose<0 then perform public.trusted_consume_inventory_cost(v_variant,'loose',-v_loose);end if;
  if v_unit>0 then perform public.trusted_restore_inventory_cost(v_variant,'unit',v_unit,null,null);elsif v_unit<0 then perform public.trusted_consume_inventory_cost(v_variant,'unit',-v_unit);end if;
  perform public.trusted_record_audit(v_op,'inventory_adjustment','product_variant',v_variant::text,jsonb_build_object('reason',v_reason));
  v_result:=jsonb_build_object('product_variant_id',v_variant,'balance',to_jsonb(v_balance));perform public.trusted_complete_operation(v_op,v_result,'inventory_balance',v_variant::text);return v_result;
end $$;

create or replace function public.trusted_receive_stock(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid;
  v_variant uuid:=(p_request->>'product_variant_id')::uuid; v_unit text:=p_request->>'selling_unit';
  v_quantity numeric:=public.trusted_quantity((p_request->>'quantity')::numeric); v_unit_cost numeric; v_total numeric;
  v_reserved record; v_balance public.inventory_balances%rowtype; v_pieces integer; v_result jsonb;
begin
  if v_op is null or v_variant is null or v_unit not in ('pack','loose','unit') then raise exception 'invalid receiving request' using errcode='22023'; end if;
  if p_request ? 'unit_cost' and p_request->>'unit_cost' is not null then v_unit_cost:=public.trusted_unit_cost((p_request->>'unit_cost')::numeric,true); end if;
  if p_request ? 'total_cost' and p_request->>'total_cost' is not null then v_total:=public.trusted_acquisition_value((p_request->>'total_cost')::numeric,true);
  elsif v_unit_cost is not null then v_total:=public.trusted_acquisition_value(round(v_unit_cost*v_quantity,6),true); end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'inventory.receive',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  select pieces_per_pack into v_pieces from public.product_variants where id=v_variant and active and approval_status='approved' for share;
  if not found or (v_unit='pack' and v_pieces is null) then raise exception 'approved variant or pack size is missing' using errcode='22023'; end if;
  v_balance:=public.trusted_apply_inventory_delta(v_op,v_variant,'received',case when v_unit='pack' then v_quantity else 0 end,case when v_unit='loose' then v_quantity else 0 end,case when v_unit='unit' then v_quantity else 0 end,coalesce(nullif(trim(p_request->>'reason'),''),'supplier receipt'),'purchase',p_request->>'purchase_id');
  perform public.trusted_restore_inventory_cost(v_variant,v_unit,v_quantity,v_unit_cost,v_total);
  perform public.trusted_record_audit(v_op,'inventory_receive','product_variant',v_variant::text,jsonb_build_object('selling_unit',v_unit,'quantity',v_quantity,'cost_known',v_unit_cost is not null));
  v_result:=jsonb_build_object('product_variant_id',v_variant,'selling_unit',v_unit,'quantity',v_quantity,'balance',to_jsonb(v_balance));
  perform public.trusted_complete_operation(v_op,v_result,'inventory_balance',v_variant::text); return v_result;
end $$;

create or replace function public.trusted_open_pack(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_active_staff(); v_op uuid:=(p_request->>'operation_id')::uuid;
  v_variant uuid:=(p_request->>'product_variant_id')::uuid; v_count numeric:=public.trusted_quantity((p_request->>'pack_count')::numeric);
  v_pieces integer; v_reserved record; v_balance public.inventory_balances%rowtype; v_cost record; v_result jsonb;
begin
  if v_op is null or v_variant is null then raise exception 'invalid pack conversion request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'inventory.open_pack',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  perform public.trusted_lock_entities(array['inventory:'||v_variant::text,'cost:'||v_variant::text||':loose','cost:'||v_variant::text||':pack']);
  select pieces_per_pack into v_pieces from public.product_variants where id=v_variant and active and approval_status='approved' for share;
  if not found or v_pieces is null then raise exception 'known pack size is required' using errcode='22023'; end if;
  v_balance:=public.trusted_apply_inventory_delta(v_op,v_variant,'pack_opened',-v_count,v_count*v_pieces,0,coalesce(nullif(trim(p_request->>'reason'),''),'pack opened'),'pack_conversion',v_variant::text);
  select * into v_cost from public.trusted_consume_inventory_cost(v_variant,'pack',v_count);
  perform public.trusted_restore_inventory_cost(v_variant,'loose',v_count*v_pieces,case when v_cost.cost_complete then v_cost.cogs/(v_count*v_pieces) end,case when v_cost.cost_complete then v_cost.cogs end);
  perform public.trusted_record_audit(v_op,'inventory_pack_opened','product_variant',v_variant::text,jsonb_build_object('packs',v_count,'pieces_per_pack',v_pieces,'cost_complete',v_cost.cost_complete));
  v_result:=jsonb_build_object('product_variant_id',v_variant,'packs',v_count,'pieces_per_pack',v_pieces,'balance',to_jsonb(v_balance));
  perform public.trusted_complete_operation(v_op,v_result,'inventory_balance',v_variant::text); return v_result;
end $$;

create or replace function public.trusted_checkout(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_active_staff(); v_op uuid:=(p_request->>'operation_id')::uuid;
  v_reserved record; v_sale_id text:='sale-'||v_op::text; v_payment text:=coalesce(p_request->>'payment_method','cash');
  v_received numeric:=public.trusted_money(coalesce((p_request->>'amount_received')::numeric,0),true);
  v_total numeric:=0; v_change numeric:=0; v_line jsonb; v_variant public.product_variants%rowtype;
  v_price public.product_prices%rowtype; v_unit text; v_qty numeric; v_regular numeric; v_actual numeric; v_min numeric;
  v_line_total numeric; v_snapshot jsonb; v_line_id uuid; v_balance public.inventory_balances%rowtype; v_cost record;
begin
  if v_op is null or jsonb_typeof(p_request->'lines')<>'array' or jsonb_array_length(p_request->'lines')=0 or v_payment not in ('cash','bank','digital') then raise exception 'invalid checkout request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'checkout',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  perform public.trusted_lock_entities(array['operation:'||v_op::text]||array(select distinct 'inventory:'||(x->>'product_variant_id') from jsonb_array_elements(p_request->'lines') x order by 'inventory:'||(x->>'product_variant_id'))||array(select distinct 'cost:'||(x->>'product_variant_id')||':'||(x->>'selling_unit') from jsonb_array_elements(p_request->'lines') x order by 'cost:'||(x->>'product_variant_id')||':'||(x->>'selling_unit')));
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    v_unit:=v_line->>'selling_unit'; v_qty:=public.trusted_quantity((v_line->>'quantity')::numeric);
    if v_unit not in ('pack','loose','unit') then raise exception 'unsupported selling unit' using errcode='22023'; end if;
    select * into v_variant from public.product_variants where id=(v_line->>'product_variant_id')::uuid and active and approval_status='approved' for share;
    if not found then raise exception 'approved product variant is required' using errcode='22023'; end if;
    select * into v_price from public.product_prices where product_variant_id=v_variant.id and approved;
    if v_unit='pack' then v_regular:=v_price.regular_pack;v_min:=v_price.minimum_pack; elsif v_unit='loose' then v_regular:=v_price.regular_loose;v_min:=v_price.minimum_loose; else v_regular:=v_price.regular_unit;v_min:=null; end if;
    if v_regular is null then raise exception 'approved price is missing' using errcode='22023'; end if;
    v_actual:=public.trusted_money(coalesce((v_line->>'unit_price')::numeric,v_regular),true);
    if v_actual>v_regular or (v_min is not null and v_actual<v_min) or (v_min is null and v_actual<v_regular and not public.is_owner()) then raise exception 'price is outside authorization' using errcode='42501'; end if;
    v_total:=v_total+public.trusted_money(v_actual*v_qty,true);
    select * into v_balance from public.inventory_balances where product_variant_id=v_variant.id for update;
    if not found or (v_unit='pack' and v_balance.sealed_packs<v_qty) or (v_unit='loose' and v_balance.loose_pieces<v_qty) or (v_unit='unit' and v_balance.individual_units<v_qty) then raise exception 'insufficient inventory' using errcode='23514'; end if;
  end loop;
  v_total:=public.trusted_money(v_total,true);
  if v_payment='cash' then
    if (p_request->>'register_session_id') is null then raise exception 'cash checkout requires register session' using errcode='22023'; end if;
    if v_received<v_total then raise exception 'underpayment is not allowed' using errcode='22023'; end if; v_change:=v_received-v_total;
  end if;
  insert into public.sales(id,date_iso,lines,total,amount_received,change,created_by) values(v_sale_id,clock_timestamp(),p_request->'lines',v_total,v_received,v_change,v_actor);
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    v_unit:=v_line->>'selling_unit';v_qty:=(v_line->>'quantity')::numeric;
    select * into v_variant from public.product_variants where id=(v_line->>'product_variant_id')::uuid;
    select * into v_price from public.product_prices where product_variant_id=v_variant.id;
    if v_unit='pack' then v_regular:=v_price.regular_pack; elsif v_unit='loose' then v_regular:=v_price.regular_loose; else v_regular:=v_price.regular_unit; end if;
    v_actual:=public.trusted_money(coalesce((v_line->>'unit_price')::numeric,v_regular),true);v_line_total:=public.trusted_money(v_actual*v_qty,true);
    select * into v_cost from public.trusted_consume_inventory_cost(v_variant.id,v_unit,v_qty);
    v_snapshot:=jsonb_build_object('item_id',v_variant.item_id,'variant_id',v_variant.id,'brand',v_variant.brand,'family',v_variant.family,'pack_type',v_variant.pack_type,'diaper_size',v_variant.diaper_size);
    insert into public.sale_lines(sale_id,product_variant_id,product_snapshot,selling_unit,quantity,regular_unit_price,actual_unit_price,discount_amount,line_total,purchase_cost_snapshot,cogs,cost_complete)
    values(v_sale_id,v_variant.id,v_snapshot,v_unit,v_qty,v_regular,v_actual,public.trusted_money((v_regular-v_actual)*v_qty,true),v_line_total,v_cost.unit_cost,v_cost.cogs,v_cost.cost_complete) returning id into v_line_id;
    v_balance:=public.trusted_apply_inventory_delta(gen_random_uuid(),v_variant.id,'sale',case when v_unit='pack' then -v_qty else 0 end,case when v_unit='loose' then -v_qty else 0 end,case when v_unit='unit' then -v_qty else 0 end,'checkout','sale',v_sale_id);
  end loop;
  insert into public.sale_payments(sale_id,payment_method,amount) values(v_sale_id,v_payment,v_total);
  if v_payment='cash' then perform public.trusted_record_cash_movement(v_op,(p_request->>'register_session_id')::uuid,'sale',v_total,v_total,'sale',v_sale_id,'cash sale'); end if;
  perform public.trusted_record_audit(v_op,'checkout','sale',v_sale_id,jsonb_build_object('total',v_total,'payment_method',v_payment));
  v_snapshot:=jsonb_build_object('sale_id',v_sale_id,'total',v_total,'change',v_change,'payment_method',v_payment);
  perform public.trusted_complete_operation(v_op,v_snapshot,'sale',v_sale_id);return v_snapshot;
end $$;

-- Return-line insertion restores the historical cost snapshot only for
-- resellable goods. Unknown historical cost remains explicitly unknown.
create or replace function public.trusted_restore_return_line_cost()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_line public.sale_lines%rowtype;
begin
  if new.condition='unopened_resellable' then
    select * into v_line from public.sale_lines where id=new.sale_line_id;
    perform public.trusted_restore_inventory_cost(v_line.product_variant_id,v_line.selling_unit,new.quantity,case when v_line.cost_complete then v_line.purchase_cost_snapshot end,case when v_line.cost_complete then round(v_line.purchase_cost_snapshot*new.quantity,6) end);
  end if;
  return new;
end $$;
drop trigger if exists trusted_restore_return_cost on public.return_lines;
create trigger trusted_restore_return_cost after insert on public.return_lines for each row execute function public.trusted_restore_return_line_cost();

create or replace function public.trusted_finalize_purchase(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner();v_op uuid:=(p_request->>'operation_id')::uuid;v_supplier uuid:=(p_request->>'supplier_id')::uuid;
  v_invoice uuid:=gen_random_uuid();v_reserved record;v_result jsonb;v_line jsonb;v_variant public.product_variants%rowtype;
  v_unit text;v_qty numeric;v_cost numeric;v_subtotal numeric:=0;v_discount numeric:=public.trusted_money(coalesce((p_request->>'supplier_discount')::numeric,0),true);
  v_charges numeric:=public.trusted_money(coalesce((p_request->>'additional_charges')::numeric,0),true);v_total numeric;
  v_paid numeric:=public.trusted_money(coalesce((p_request->>'amount_paid')::numeric,0),true);v_method text:=coalesce(p_request->>'payment_method','bank');
  v_due date:=nullif(p_request->>'due_date','')::date;v_supplier_snapshot jsonb;v_alloc numeric;v_weights numeric[]:='{}';v_allocations numeric[];v_index integer:=0;
begin
  if v_op is null or v_supplier is null or jsonb_typeof(p_request->'lines')<>'array' or jsonb_array_length(p_request->'lines')=0 then raise exception 'invalid purchase request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'purchase.finalize',md5(p_request::text));if v_reserved.already_completed then return v_reserved.stored_result;end if;
  perform public.trusted_lock_entities(array['supplier:'||v_supplier::text]||array(select distinct 'inventory:'||(x->>'product_variant_id') from jsonb_array_elements(p_request->'lines') x order by 'inventory:'||(x->>'product_variant_id')));
  select to_jsonb(s) into v_supplier_snapshot from public.suppliers s where s.id=v_supplier and s.active for share;if not found then raise exception 'active supplier is required' using errcode='22023';end if;
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    v_qty:=public.trusted_quantity((v_line->>'quantity')::numeric);v_cost:=public.trusted_unit_cost((v_line->>'unit_cost')::numeric,true);v_unit:=v_line->>'selling_unit';
    if v_unit not in('pack','loose','unit') then raise exception 'unsupported purchase unit' using errcode='22023';end if;
    select * into v_variant from public.product_variants where id=(v_line->>'product_variant_id')::uuid and active and approval_status='approved' for share;
    if not found or (v_unit='pack' and v_variant.pieces_per_pack is null) then raise exception 'approved variant and pack size are required' using errcode='22023';end if;
    v_alloc:=public.trusted_money(v_qty*v_cost,true);v_weights:=array_append(v_weights,v_alloc);v_subtotal:=v_subtotal+v_alloc;
  end loop;
  v_subtotal:=public.trusted_money(v_subtotal,true);v_total:=public.trusted_money(v_subtotal-v_discount+v_charges,true);
  if v_discount>v_subtotal+v_charges or v_paid>v_total or (v_paid<v_total and v_due is null) or v_method not in('cash','bank','digital') then raise exception 'invalid purchase settlement' using errcode='22023';end if;
  select array_agg(allocated order by line_no) into v_allocations from public.trusted_allocate_proportional(v_total,v_weights);
  insert into public.purchase_invoices(id,operation_id,supplier_id,supplier_snapshot,supplier_invoice_reference,purchase_date,subtotal,supplier_discount,additional_charges,total,amount_paid,due_date,payment_status,status,receiving_status,actor,finalized_at)
  values(v_invoice,v_op,v_supplier,v_supplier_snapshot,p_request->>'invoice_reference',coalesce(nullif(p_request->>'purchase_date','')::date,current_date),v_subtotal,v_discount,v_charges,v_total,v_paid,v_due,case when v_paid=v_total then'fully_paid'when v_paid=0 then'unpaid'else'partially_paid'end,'finalized','received',v_actor,clock_timestamp());
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    v_index:=v_index+1;v_qty:=(v_line->>'quantity')::numeric;v_cost:=(v_line->>'unit_cost')::numeric;v_unit:=v_line->>'selling_unit';v_alloc:=v_allocations[v_index];
    select * into v_variant from public.product_variants where id=(v_line->>'product_variant_id')::uuid;
    insert into public.purchase_invoice_lines(purchase_id,product_variant_id,product_snapshot,selling_unit,quantity,unit_cost,allocated_cost,pieces_per_pack,received_quantity)
    values(v_invoice,v_variant.id,jsonb_build_object('item_id',v_variant.item_id,'brand',v_variant.brand,'family',v_variant.family,'pack_type',v_variant.pack_type,'diaper_size',v_variant.diaper_size),v_unit,v_qty,v_cost,v_alloc,v_variant.pieces_per_pack,v_qty);
    perform public.trusted_receive_stock(jsonb_build_object('operation_id',gen_random_uuid(),'product_variant_id',v_variant.id,'selling_unit',v_unit,'quantity',v_qty,'unit_cost',round(v_alloc/v_qty,8),'total_cost',v_alloc,'purchase_id',v_invoice::text,'reason','supplier purchase receipt'));
  end loop;
  if v_paid>0 then
    insert into public.supplier_payments(operation_id,purchase_id,supplier_id,amount,payment_method,payment_date,transaction_reference,register_session_id,actor)
    values(gen_random_uuid(),v_invoice,v_supplier,v_paid,v_method,current_date,p_request->>'transaction_reference',nullif(p_request->>'register_session_id','')::uuid,v_actor);
    if v_method='cash' then perform public.trusted_record_cash_movement(gen_random_uuid(),(p_request->>'register_session_id')::uuid,'supplier_payment',v_paid,-v_paid,'supplier_payment',v_invoice::text,'supplier purchase payment');end if;
  end if;
  perform public.trusted_record_audit(v_op,'purchase_finalized','purchase_invoice',v_invoice::text,jsonb_build_object('total',v_total,'amount_paid',v_paid));
  v_result:=jsonb_build_object('purchase_id',v_invoice,'total',v_total,'amount_paid',v_paid,'outstanding',v_total-v_paid,'payment_status',case when v_paid=v_total then'fully_paid'when v_paid=0 then'unpaid'else'partially_paid'end);
  perform public.trusted_complete_operation(v_op,v_result,'purchase_invoice',v_invoice::text);return v_result;
end $$;

-- Opening cash is represented both on the session and by an immutable audit
-- movement. Exclude the opening movement from arithmetic so it is counted once.
create or replace function public.trusted_expected_cash(p_session_id uuid)
returns numeric language sql stable security definer set search_path=pg_catalog,public as $$
  select rs.opening_cash+coalesce(sum(cm.signed_amount) filter(where cm.movement_type<>'opening'),0)
  from public.register_sessions rs left join public.cash_movements cm on cm.session_id=rs.id
  where rs.id=p_session_id group by rs.id,rs.opening_cash
$$;

create or replace function public.trusted_record_cash_movement(
  p_operation_id uuid,p_session_id uuid,p_movement_type text,p_amount numeric,p_signed_amount numeric,
  p_source_type text default null,p_source_id text default null,p_reason text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_active_staff(); v_session public.register_sessions%rowtype;
  v_existing public.cash_movements%rowtype; v_id uuid; v_expected numeric;
begin
  if p_operation_id is null or p_session_id is null or p_movement_type not in ('opening','sale','refund','expense','deposit','withdrawal','supplier_payment','correction') then raise exception 'invalid cash movement request' using errcode='22023'; end if;
  perform public.trusted_lock_entities(array['operation:'||p_operation_id::text,'register:'||p_session_id::text]);
  select * into v_existing from public.cash_movements where operation_id=p_operation_id for update;
  if found then
    if v_existing.session_id<>p_session_id or v_existing.movement_type<>p_movement_type or v_existing.amount<>public.trusted_money(p_amount,true) or v_existing.signed_amount<>p_signed_amount or coalesce(v_existing.source_id,'')<>coalesce(p_source_id,'') then raise exception 'cash operation ID conflict' using errcode='23505'; end if;
    return v_existing.id;
  end if;
  select * into v_session from public.register_sessions where id=p_session_id for update;
  if not found or v_session.status<>'open' then raise exception 'register session is not open' using errcode='55000'; end if;
  if p_amount is null or p_amount<0 or p_signed_amount=0 or abs(p_signed_amount)<>public.trusted_money(p_amount,true) then raise exception 'invalid cash amount' using errcode='22023'; end if;
  if p_movement_type in ('sale','deposit','opening') and p_signed_amount<0 or p_movement_type in ('refund','expense','withdrawal','supplier_payment') and p_signed_amount>0 then raise exception 'cash movement sign is invalid' using errcode='22023'; end if;
  if p_movement_type in ('sale','refund','expense','supplier_payment') and (p_source_type is null or p_source_id is null) then raise exception 'linked cash source is required' using errcode='22023'; end if;
  v_expected:=public.trusted_expected_cash(p_session_id);
  if p_signed_amount<0 and v_expected<abs(p_signed_amount) then raise exception 'insufficient register cash' using errcode='23514'; end if;
  insert into public.cash_movements(operation_id,session_id,movement_type,amount,signed_amount,source_type,source_id,reason,actor)
  values(p_operation_id,p_session_id,p_movement_type,public.trusted_money(p_amount,true),p_signed_amount,p_source_type,p_source_id,p_reason,v_actor) returning id into v_id;
  return v_id;
end $$;

-- New helpers are internal. Replaced RPCs retain their existing ACLs, but the
-- statements are repeated below as an executable security regression guard.
revoke all on function public.trusted_unit_cost(numeric,boolean) from public,anon,authenticated;
revoke all on function public.trusted_acquisition_value(numeric,boolean) from public,anon,authenticated;
revoke all on function public.trusted_consume_inventory_cost(uuid,text,numeric) from public,anon,authenticated;
revoke all on function public.trusted_restore_inventory_cost(uuid,text,numeric,numeric,numeric) from public,anon,authenticated;
revoke all on function public.trusted_restore_return_line_cost() from public,anon,authenticated;
revoke all on function public.trusted_record_cash_movement(uuid,uuid,text,numeric,numeric,text,text,text) from public,anon,authenticated;
revoke all on function public.trusted_expected_cash(uuid) from public,anon,authenticated;
revoke all on function public.trusted_receive_stock(jsonb) from public,anon;
revoke all on function public.trusted_open_pack(jsonb) from public,anon;
grant execute on function public.trusted_receive_stock(jsonb) to authenticated;
grant execute on function public.trusted_open_pack(jsonb) to authenticated;
revoke all on function public.trusted_opening_stock(jsonb) from public,anon;
revoke all on function public.trusted_adjust_inventory(jsonb) from public,anon;
grant execute on function public.trusted_opening_stock(jsonb) to authenticated;
grant execute on function public.trusted_adjust_inventory(jsonb) to authenticated;
revoke all on function public.trusted_checkout(jsonb) from public,anon;
revoke all on function public.trusted_finalize_purchase(jsonb) from public,anon;
grant execute on function public.trusted_checkout(jsonb) to authenticated;
grant execute on function public.trusted_finalize_purchase(jsonb) to authenticated;

commit;
