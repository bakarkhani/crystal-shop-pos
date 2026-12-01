-- Phase 8D.1B.3: trusted suppliers, purchase finalization and payments.
-- PREPARED ONLY. Depends on 005 and 006.
begin;

-- Controlled trusted functions may advance the derived settlement amount on a
-- finalized invoice; ordinary callers remain blocked by 005's trigger.
create or replace function public.trusted_protect_finalized_invoice()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if tg_op='DELETE' or (old.status <> 'draft' and coalesce(current_setting('crystal_pos.trusted_mutation',true),'off') <> 'on') then
    raise exception 'finalized purchase invoices are immutable' using errcode='55000';
  end if;
  return new;
end $$;

create or replace function public.trusted_create_supplier(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_id uuid:=gen_random_uuid(); v_name text:=nullif(trim(p_request->>'name'),''); v_reserved record; v_result jsonb;
begin
  if v_op is null or v_name is null then raise exception 'supplier name and operation ID are required' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'supplier.create',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  insert into public.suppliers(id,name,contact_person,phone,whatsapp,email,address,reference,notes) values(v_id,v_name,p_request->>'contact_person',p_request->>'phone',p_request->>'whatsapp',p_request->>'email',p_request->>'address',p_request->>'reference',p_request->>'notes');
  v_result:=jsonb_build_object('supplier_id',v_id,'name',v_name); perform public.trusted_record_audit(v_op,'supplier_create','supplier',v_id::text,'{}'); perform public.trusted_complete_operation(v_op,v_result,'supplier',v_id::text); return v_result;
end $$;

create or replace function public.trusted_archive_supplier(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_id uuid:=(p_request->>'supplier_id')::uuid; v_reserved record; v_result jsonb;
begin
  if v_op is null or v_id is null then raise exception 'supplier archive request is invalid' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'supplier.archive',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  update public.suppliers set active=false,updated_at=clock_timestamp() where id=v_id and active; if not found then raise exception 'active supplier is required' using errcode='22023'; end if;
  v_result:=jsonb_build_object('supplier_id',v_id,'active',false); perform public.trusted_record_audit(v_op,'supplier_archive','supplier',v_id::text,'{}'); perform public.trusted_complete_operation(v_op,v_result,'supplier',v_id::text); return v_result;
end $$;

create or replace function public.trusted_update_supplier(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_id uuid:=(p_request->>'supplier_id')::uuid; v_name text:=nullif(trim(p_request->>'name'),''); v_reserved record; v_result jsonb;
begin
  if v_op is null or v_id is null or v_name is null then raise exception 'supplier update request is invalid' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'supplier.update',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  update public.suppliers set name=v_name,contact_person=p_request->>'contact_person',phone=p_request->>'phone',whatsapp=p_request->>'whatsapp',email=p_request->>'email',address=p_request->>'address',reference=p_request->>'reference',notes=p_request->>'notes',updated_at=clock_timestamp() where id=v_id and active; if not found then raise exception 'active supplier is required' using errcode='22023'; end if;
  v_result:=jsonb_build_object('supplier_id',v_id,'name',v_name); perform public.trusted_record_audit(v_op,'supplier_update','supplier',v_id::text,'{}'); perform public.trusted_complete_operation(v_op,v_result,'supplier',v_id::text); return v_result;
end $$;

create or replace function public.trusted_create_purchase_draft(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_supplier uuid:=(p_request->>'supplier_id')::uuid; v_id uuid:=gen_random_uuid(); v_reserved record; v_line jsonb; v_variant public.product_variants%rowtype; v_result jsonb;
begin
  if v_op is null or v_supplier is null or jsonb_typeof(p_request->'lines')<>'array' then raise exception 'invalid purchase draft request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'purchase.draft.create',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  if not exists(select 1 from public.suppliers where id=v_supplier and active) then raise exception 'active supplier is required' using errcode='22023'; end if;
  insert into public.purchase_invoices(id,operation_id,supplier_id,supplier_snapshot,purchase_date,subtotal,total,amount_paid,payment_status,status,receiving_status,actor) select v_id,v_op,s.id,to_jsonb(s),current_date,0,0,0,'unpaid','draft','not_received',v_actor from public.suppliers s where s.id=v_supplier and s.active;
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    select * into v_variant from public.product_variants where id=(v_line->>'product_variant_id')::uuid and active and approval_status='approved' for share; if not found then raise exception 'approved product variant is required' using errcode='22023'; end if;
    if v_line->>'selling_unit' not in ('pack','loose','unit') or (v_line->>'quantity')::numeric<=0 or (v_line->>'unit_cost')::numeric<0 then raise exception 'invalid purchase draft line' using errcode='22023'; end if;
    insert into public.purchase_invoice_lines(purchase_id,product_variant_id,product_snapshot,selling_unit,quantity,unit_cost,allocated_cost,pieces_per_pack) values(v_id,v_variant.id,jsonb_build_object('item_id',v_variant.item_id,'brand',v_variant.brand,'family',v_variant.family),v_line->>'selling_unit',(v_line->>'quantity')::numeric,(v_line->>'unit_cost')::numeric,0,v_variant.pieces_per_pack);
  end loop;
  v_result:=jsonb_build_object('purchase_id',v_id,'status','draft'); perform public.trusted_record_audit(v_op,'purchase_draft_create','purchase_invoice',v_id::text,'{}'); perform public.trusted_complete_operation(v_op,v_result,'purchase_invoice',v_id::text); return v_result;
end $$;

create or replace function public.trusted_update_purchase_draft(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_id uuid:=(p_request->>'purchase_id')::uuid; v_reserved record; v_line jsonb; v_variant public.product_variants%rowtype; v_result jsonb;
begin
  if v_op is null or v_id is null or jsonb_typeof(p_request->'lines')<>'array' then raise exception 'invalid purchase draft update' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'purchase.draft.update',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  perform public.trusted_lock_entities(array['purchase:'||v_id::text]); if not exists(select 1 from public.purchase_invoices where id=v_id and status='draft' for update) then raise exception 'draft purchase is required' using errcode='22023'; end if;
  delete from public.purchase_invoice_lines where purchase_id=v_id;
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    select * into v_variant from public.product_variants where id=(v_line->>'product_variant_id')::uuid and active and approval_status='approved' for share; if not found then raise exception 'approved product variant is required' using errcode='22023'; end if;
    if v_line->>'selling_unit' not in ('pack','loose','unit') or (v_line->>'quantity')::numeric<=0 or (v_line->>'unit_cost')::numeric<0 then raise exception 'invalid purchase draft line' using errcode='22023'; end if;
    insert into public.purchase_invoice_lines(purchase_id,product_variant_id,product_snapshot,selling_unit,quantity,unit_cost,allocated_cost,pieces_per_pack) values(v_id,v_variant.id,jsonb_build_object('item_id',v_variant.item_id,'brand',v_variant.brand,'family',v_variant.family),v_line->>'selling_unit',(v_line->>'quantity')::numeric,(v_line->>'unit_cost')::numeric,0,v_variant.pieces_per_pack);
  end loop;
  v_result:=jsonb_build_object('purchase_id',v_id,'status','draft'); perform public.trusted_record_audit(v_op,'purchase_draft_update','purchase_invoice',v_id::text,'{}'); perform public.trusted_complete_operation(v_op,v_result,'purchase_invoice',v_id::text); return v_result;
end $$;

create or replace function public.trusted_finalize_purchase(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare
  v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_supplier uuid:=(p_request->>'supplier_id')::uuid; v_invoice uuid:=gen_random_uuid(); v_reserved record; v_result jsonb; v_line jsonb; v_variant public.product_variants%rowtype; v_unit text; v_qty numeric; v_cost numeric; v_subtotal numeric:=0; v_discount numeric:=public.trusted_money(coalesce((p_request->>'supplier_discount')::numeric,0),true); v_charges numeric:=public.trusted_money(coalesce((p_request->>'additional_charges')::numeric,0),true); v_total numeric; v_paid numeric:=public.trusted_money(coalesce((p_request->>'amount_paid')::numeric,0),true); v_method text:=coalesce(p_request->>'payment_method','bank'); v_due date:=nullif(p_request->>'due_date','')::date; v_supplier_snapshot jsonb; v_purchase_line uuid; v_alloc numeric; v_line_cost numeric; v_first boolean:=true;
begin
  if v_op is null or v_supplier is null or jsonb_typeof(p_request->'lines')<>'array' or jsonb_array_length(p_request->'lines')=0 then raise exception 'invalid purchase request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'purchase.finalize',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  perform public.trusted_lock_entities(array['supplier:'||v_supplier::text]);
  select to_jsonb(s) into v_supplier_snapshot from public.suppliers s where s.id=v_supplier and s.active for share; if not found then raise exception 'active supplier is required' using errcode='22023'; end if;
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    v_qty:=public.trusted_quantity((v_line->>'quantity')::numeric); v_cost:=public.trusted_money((v_line->>'unit_cost')::numeric,true); v_unit:=v_line->>'selling_unit'; if v_unit not in ('pack','loose','unit') then raise exception 'unsupported purchase unit' using errcode='22023'; end if;
    select * into v_variant from public.product_variants where id=(v_line->>'product_variant_id')::uuid and active and approval_status='approved' for share; if not found then raise exception 'approved product variant is required' using errcode='22023'; end if;
    if v_unit='pack' and v_variant.pieces_per_pack is null then raise exception 'pack size is required' using errcode='22023'; end if;
    v_subtotal:=v_subtotal+public.trusted_money(v_qty*v_cost,true);
  end loop;
  v_subtotal:=public.trusted_money(v_subtotal,true); v_total:=public.trusted_money(v_subtotal-v_discount+v_charges,true);
  if v_total=0 and v_paid<>0 or v_paid>v_total or (v_paid<v_total and v_due is null) or v_method not in ('cash','bank','digital') then raise exception 'invalid purchase settlement' using errcode='22023'; end if;
  insert into public.purchase_invoices(id,operation_id,supplier_id,supplier_snapshot,supplier_invoice_reference,purchase_date,subtotal,supplier_discount,additional_charges,total,amount_paid,due_date,payment_status,status,receiving_status,actor,finalized_at) values(v_invoice,v_op,v_supplier,v_supplier_snapshot,p_request->>'invoice_reference',coalesce(nullif(p_request->>'purchase_date','')::date,current_date),v_subtotal,v_discount,v_charges,v_total,v_paid,v_due,case when v_paid=v_total then 'fully_paid' when v_paid=0 then 'unpaid' else 'partially_paid' end,'finalized','received',v_actor,clock_timestamp());
  for v_line in select value from jsonb_array_elements(p_request->'lines') loop
    v_qty:=(v_line->>'quantity')::numeric; v_cost:=(v_line->>'unit_cost')::numeric; v_unit:=v_line->>'selling_unit'; v_line_cost:=public.trusted_money(v_qty*v_cost,true); v_alloc:=round(v_line_cost*(v_total/nullif(v_subtotal,0)),8);
    select * into v_variant from public.product_variants where id=(v_line->>'product_variant_id')::uuid;
    insert into public.purchase_invoice_lines(purchase_id,product_variant_id,product_snapshot,selling_unit,quantity,unit_cost,allocated_cost,pieces_per_pack,received_quantity) values(v_invoice,v_variant.id,jsonb_build_object('item_id',v_variant.item_id,'brand',v_variant.brand,'family',v_variant.family,'pack_type',v_variant.pack_type,'diaper_size',v_variant.diaper_size),v_unit,v_qty,v_cost,v_alloc,v_variant.pieces_per_pack,v_qty) returning id into v_purchase_line;
    perform public.trusted_receive_stock(jsonb_build_object('operation_id',gen_random_uuid(),'product_variant_id',v_variant.id,'selling_unit',v_unit,'quantity',v_qty,'unit_cost',v_alloc/nullif(v_qty,0),'purchase_id',v_invoice::text,'reason','supplier purchase receipt'));
  end loop;
  if v_paid>0 then insert into public.supplier_payments(operation_id,purchase_id,supplier_id,amount,payment_method,payment_date,transaction_reference,register_session_id,actor) values(gen_random_uuid(),v_invoice,v_supplier,v_paid,v_method,current_date,p_request->>'transaction_reference',nullif(p_request->>'register_session_id','')::uuid,v_actor); if v_method='cash' then perform public.trusted_record_cash_movement(gen_random_uuid(),(p_request->>'register_session_id')::uuid,'supplier_payment',v_paid,-v_paid,'supplier_payment',v_invoice::text,'supplier purchase payment'); end if; end if;
  perform public.trusted_record_audit(v_op,'purchase_finalized','purchase_invoice',v_invoice::text,jsonb_build_object('total',v_total,'amount_paid',v_paid)); v_result:=jsonb_build_object('purchase_id',v_invoice,'total',v_total,'amount_paid',v_paid,'outstanding',v_total-v_paid,'payment_status',case when v_paid=v_total then 'fully_paid' when v_paid=0 then 'unpaid' else 'partially_paid' end); perform public.trusted_complete_operation(v_op,v_result,'purchase_invoice',v_invoice::text); return v_result;
end $$;

create or replace function public.trusted_supplier_payment(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_purchase uuid:=(p_request->>'purchase_id')::uuid; v_amount numeric:=public.trusted_money((p_request->>'amount')::numeric); v_method text:=coalesce(p_request->>'payment_method','bank'); v_reserved record; v_invoice public.purchase_invoices%rowtype; v_result jsonb; v_new numeric; v_status text;
begin
  if v_op is null or v_purchase is null or v_method not in ('cash','bank','digital') then raise exception 'invalid supplier payment request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'supplier.payment',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  perform public.trusted_lock_entities(array['purchase:'||v_purchase::text]); select * into v_invoice from public.purchase_invoices where id=v_purchase and status='finalized' for update; if not found then raise exception 'finalized purchase is required' using errcode='22023'; end if;
  if v_amount>v_invoice.outstanding then raise exception 'payment exceeds outstanding balance' using errcode='23514'; end if; v_new:=v_invoice.amount_paid+v_amount; v_status:=case when v_new=v_invoice.total then 'fully_paid' else 'partially_paid' end;
  perform set_config('crystal_pos.trusted_mutation','on',true); update public.purchase_invoices set amount_paid=v_new,payment_status=v_status where id=v_purchase;
  insert into public.supplier_payments(operation_id,purchase_id,supplier_id,amount,payment_method,payment_date,transaction_reference,register_session_id,actor) values(v_op,v_purchase,v_invoice.supplier_id,v_amount,v_method,current_date,p_request->>'transaction_reference',nullif(p_request->>'register_session_id','')::uuid,v_actor);
  if v_method='cash' then perform public.trusted_record_cash_movement(v_op,(p_request->>'register_session_id')::uuid,'supplier_payment',v_amount,-v_amount,'supplier_payment',v_purchase::text,'supplier installment'); end if;
  perform public.trusted_record_audit(v_op,'supplier_payment','purchase_invoice',v_purchase::text,jsonb_build_object('amount',v_amount)); v_result:=jsonb_build_object('purchase_id',v_purchase,'amount_paid',v_new,'outstanding',v_invoice.total-v_new,'payment_status',v_status); perform public.trusted_complete_operation(v_op,v_result,'supplier_payment',v_purchase::text); return v_result;
end $$;

commit;
