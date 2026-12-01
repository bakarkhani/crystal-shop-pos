-- Phase 8D.2C checkpoint B: real trusted-business assertions.
-- PostgreSQL role/JWT simulation only. All fixtures and effects are rolled back.
begin;
create temporary table phase8d2c_business_state(name text primary key, value text) on commit drop;
grant all on phase8d2c_business_state to authenticated;

do $$ declare n text; begin
  foreach n in array array['trusted_opening_stock(jsonb)','trusted_receive_stock(jsonb)',
    'trusted_open_pack(jsonb)','trusted_adjust_inventory(jsonb)','trusted_checkout(jsonb)',
    'trusted_return(jsonb)','trusted_finalize_purchase(jsonb)','trusted_supplier_payment(jsonb)',
    'trusted_open_register(jsonb)','trusted_record_expense(jsonb)','trusted_cash_adjustment(jsonb)'] loop
    if to_regprocedure('public.'||n) is null then raise exception 'missing trusted RPC: %',n; end if;
    if not has_function_privilege('authenticated','public.'||n,'EXECUTE') then raise exception 'authenticated EXECUTE missing: %',n; end if;
    if has_function_privilege('anon','public.'||n,'EXECUTE') then raise exception 'anonymous EXECUTE present: %',n; end if;
  end loop;
end $$;

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','owner-8d2c@example.invalid','',now(),'{}','{}',now(),now()),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','cashier-8d2c@example.invalid','',now(),'{}','{}',now(),now())
on conflict(id) do nothing;
insert into public.staff(user_id,display_name,role,active) values
 ('10000000-0000-0000-0000-000000000001','8D2C Owner','owner',true),
 ('10000000-0000-0000-0000-000000000002','8D2C Cashier','staff',true)
on conflict(user_id) do update set role=excluded.role,active=excluded.active;
insert into public.items(id,name,brand,category,size,price,note,active)
values('8d2c-business-item','Synthetic Transaction Item','Synthetic','Verification','One',100,null,true)
on conflict(id) do update set active=true;
insert into public.product_variants(id,item_id,brand,family,pack_type,pieces_per_pack,approval_status,active)
values('10000000-0000-0000-0000-000000000010','8d2c-business-item','Synthetic','Verification','sealed',10,'approved',true)
on conflict(id) do update set pieces_per_pack=10,approval_status='approved',active=true;
insert into public.product_prices(product_variant_id,regular_pack,minimum_pack,regular_loose,minimum_loose,approved)
values('10000000-0000-0000-0000-000000000010',100,90,12,10,true)
on conflict(product_variant_id) do update set regular_pack=100,minimum_pack=90,regular_loose=12,minimum_loose=10,approved=true;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select public.trusted_opening_stock('{"operation_id":"10000000-0000-0000-0000-000000000101","product_variant_id":"10000000-0000-0000-0000-000000000010","sealed_packs":2,"loose_pieces":5,"individual_units":0,"reason":"synthetic opening"}');
select public.trusted_receive_stock('{"operation_id":"10000000-0000-0000-0000-000000000102","product_variant_id":"10000000-0000-0000-0000-000000000010","selling_unit":"pack","quantity":1,"unit_cost":40,"purchase_id":"synthetic-direct-receipt","reason":"synthetic receipt"}');
select public.trusted_adjust_inventory('{"operation_id":"10000000-0000-0000-0000-000000000103","product_variant_id":"10000000-0000-0000-0000-000000000010","loose_piece_delta":2,"reason":"synthetic count correction"}');
do $$ begin
  begin
    perform public.trusted_adjust_inventory('{"operation_id":"10000000-0000-0000-0000-000000000104","product_variant_id":"10000000-0000-0000-0000-000000000010","sealed_pack_delta":-99,"reason":"negative control"}');
    raise exception 'negative inventory adjustment unexpectedly succeeded';
  exception when check_violation then null; end;
end $$;

select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select public.trusted_open_pack('{"operation_id":"10000000-0000-0000-0000-000000000105","product_variant_id":"10000000-0000-0000-0000-000000000010","pack_count":1,"reason":"synthetic conversion"}');
select public.trusted_checkout('{"operation_id":"10000000-0000-0000-0000-000000000106","payment_method":"digital","amount_received":0,"lines":[{"product_variant_id":"10000000-0000-0000-0000-000000000010","selling_unit":"pack","quantity":1,"unit_price":100},{"product_variant_id":"10000000-0000-0000-0000-000000000010","selling_unit":"loose","quantity":2,"unit_price":12}]}');
-- An identical successful retry must return the stored result without new rows.
select public.trusted_checkout('{"operation_id":"10000000-0000-0000-0000-000000000106","payment_method":"digital","amount_received":0,"lines":[{"product_variant_id":"10000000-0000-0000-0000-000000000010","selling_unit":"pack","quantity":1,"unit_price":100},{"product_variant_id":"10000000-0000-0000-0000-000000000010","selling_unit":"loose","quantity":2,"unit_price":12}]}');
do $$ begin
  begin
    perform public.trusted_checkout('{"operation_id":"10000000-0000-0000-0000-000000000106","payment_method":"digital","amount_received":0,"lines":[{"product_variant_id":"10000000-0000-0000-0000-000000000010","selling_unit":"pack","quantity":2,"unit_price":100}]}');
    raise exception 'conflicting checkout replay unexpectedly succeeded';
  exception when unique_violation then null; end;
end $$;
reset role;
insert into phase8d2c_business_state
select 'loose_sale_line',id::text from public.sale_lines
where sale_id='sale-10000000-0000-0000-0000-000000000106' and selling_unit='loose';

do $$ begin
  if not exists(select 1 from public.inventory_balances where product_variant_id='10000000-0000-0000-0000-000000000010' and sealed_packs=1 and loose_pieces=15) then raise exception 'inventory sequence expected sealed=1 loose=15'; end if;
  if (select count(*) from public.inventory_movements where product_variant_id='10000000-0000-0000-0000-000000000010')<>6 then raise exception 'expected six inventory movements through checkout'; end if;
  if not exists(select 1 from public.sales where id='sale-10000000-0000-0000-0000-000000000106' and total=124) then raise exception 'authoritative checkout total expected 124'; end if;
  if (select count(*) from public.sale_lines where sale_id='sale-10000000-0000-0000-0000-000000000106')<>2 then raise exception 'checkout expected two sale lines'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select public.trusted_return(jsonb_build_object(
  'operation_id','10000000-0000-0000-0000-000000000107',
  'sale_id','sale-10000000-0000-0000-0000-000000000106','refund_method','digital',
  'reason','synthetic partial return','lines',jsonb_build_array(jsonb_build_object(
    'sale_line_id',(select value from phase8d2c_business_state where name='loose_sale_line'),
    'quantity',1,'selling_unit','loose','condition','unopened_resellable'))));
reset role;

do $$ begin
  if not exists(select 1 from public.inventory_balances where product_variant_id='10000000-0000-0000-0000-000000000010' and loose_pieces=16) then raise exception 'resellable return did not restore loose inventory'; end if;
  if (select count(*) from public.refunds where operation_id='10000000-0000-0000-0000-000000000107')<>1 then raise exception 'refund missing or duplicated'; end if;
  if not exists(select 1 from public.customer_returns where operation_id='10000000-0000-0000-0000-000000000107' and refund_total=12) then raise exception 'historical partial refund expected 12'; end if;
  if not exists(select 1 from public.inventory_cost_pools where product_variant_id='10000000-0000-0000-0000-000000000010' and selling_unit='pack' and known_quantity=0 and unknown_quantity=1 and known_value=0) then raise exception 'pack known/unknown cost quantities are not aligned with remaining stock'; end if;
  if not exists(select 1 from public.inventory_cost_pools where product_variant_id='10000000-0000-0000-0000-000000000010' and selling_unit='loose' and known_quantity=9 and unknown_quantity=7 and known_value=36) then raise exception 'loose known/unknown cost quantities or value are incorrect after conversion, checkout and return'; end if;
  if not exists(select 1 from public.sale_lines where sale_id='sale-10000000-0000-0000-0000-000000000106' and selling_unit='pack' and not cost_complete and purchase_cost_snapshot is null and cogs is null) then raise exception 'unknown-cost pack sale was not preserved as incomplete'; end if;
  if not exists(select 1 from public.sale_lines where sale_id='sale-10000000-0000-0000-0000-000000000106' and selling_unit='loose' and cost_complete and purchase_cost_snapshot=4 and cogs=8) then raise exception 'known loose sale cost snapshot expected unit=4 cogs=8'; end if;
  if exists(select 1 from public.operation_idempotency where operation_id='10000000-0000-0000-0000-000000000104') then raise exception 'failed adjustment left an idempotency row'; end if;
  if (select count(*) from public.audit_events where operation_id in ('10000000-0000-0000-0000-000000000101','10000000-0000-0000-0000-000000000102','10000000-0000-0000-0000-000000000103','10000000-0000-0000-0000-000000000105','10000000-0000-0000-0000-000000000106','10000000-0000-0000-0000-000000000107'))<>6 then raise exception 'audit rows missing or duplicated'; end if;
end $$;

rollback;
