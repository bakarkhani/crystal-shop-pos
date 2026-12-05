\set ON_ERROR_STOP on
begin;

do $$
declare
  v_owner uuid; v_cashier uuid; v_created jsonb; v_replay jsonb; v_updated jsonb; v_archived jsonb;
  v_inventory bigint; v_movements bigint; v_costs bigint; v_sales bigint;
begin
  select user_id into v_owner from public.staff where role='owner' and active order by created_at limit 1;
  select user_id into v_cashier from public.staff where role='staff' and active order by created_at limit 1;
  if v_owner is null or v_cashier is null then raise exception 'active owner and cashier fixtures are required'; end if;
  perform set_config('request.jwt.claim.sub',v_owner::text,true);

  select count(*) into v_inventory from public.inventory_balances;
  select count(*) into v_movements from public.inventory_movements;
  select count(*) into v_costs from public.inventory_cost_pools;
  select count(*) into v_sales from public.sales;

  v_created:=public.trusted_manage_product('{"operation_id":"20000000-0000-0000-0000-000000000201","action":"create","name":"Synthetic Baby Test","category":"Baby Care","brand":"Test Brand","size":"Small","pieces_per_pack":12,"sku":"PHASE8D3-SKU-0201","barcode":"PHASE8D3-BAR-0201","selling_unit":"pack","selling_price":1200,"active":true}'::jsonb);
  v_replay:=public.trusted_manage_product('{"operation_id":"20000000-0000-0000-0000-000000000201","action":"create","name":"Synthetic Baby Test","category":"Baby Care","brand":"Test Brand","size":"Small","pieces_per_pack":12,"sku":"PHASE8D3-SKU-0201","barcode":"PHASE8D3-BAR-0201","selling_unit":"pack","selling_price":1200,"active":true}'::jsonb);
  if v_created<>v_replay then raise exception 'identical replay changed result'; end if;
  if (select count(*) from public.items where id=v_created->>'item_id')<>1
     or (select count(*) from public.product_variants where id=(v_created->>'product_variant_id')::uuid)<>1
     or (select count(*) from public.product_prices where product_variant_id=(v_created->>'product_variant_id')::uuid)<>1 then raise exception 'create was not singular'; end if;

  begin
    perform public.trusted_manage_product(jsonb_build_object(
      'operation_id','20000000-0000-0000-0000-000000000209','action','update',
      'item_id',v_created->>'item_id','product_variant_id',v_created->>'product_variant_id',
      'expected_item_updated_at','2000-01-01T00:00:00Z','expected_variant_updated_at','2000-01-01T00:00:00Z',
      'name','Stale concurrent edit','category','Baby Care','pieces_per_pack',12,'selling_unit','pack','selling_price',1400,'active',true));
    raise exception 'stale product edit was accepted';
  exception when sqlstate '40908' then null; end;

  v_updated:=public.trusted_manage_product(jsonb_build_object(
    'operation_id','20000000-0000-0000-0000-000000000202','action','update',
    'item_id',v_created->>'item_id','product_variant_id',v_created->>'product_variant_id',
    'expected_item_updated_at',(select updated_at from public.items where id=v_created->>'item_id'),
    'expected_variant_updated_at',(select updated_at from public.product_variants where id=(v_created->>'product_variant_id')::uuid),
    'name','Synthetic Baby Test Updated','category','Baby Care','brand','Test Brand','size','Medium','pieces_per_pack',16,
    'sku','PHASE8D3-SKU-0201','barcode','PHASE8D3-BAR-0201','selling_unit','pack','selling_price',1300,'active',true));
  if v_updated->>'item_id'<>v_created->>'item_id' or v_updated->>'product_variant_id'<>v_created->>'product_variant_id' then raise exception 'update changed stable IDs'; end if;
  if (select regular_pack from public.product_prices where product_variant_id=(v_created->>'product_variant_id')::uuid)<>1300 then raise exception 'price was not updated'; end if;

  begin
    perform public.trusted_manage_product('{"operation_id":"20000000-0000-0000-0000-000000000203","action":"create","name":"Duplicate SKU","category":"Baby Care","size":"Large","pieces_per_pack":10,"sku":"phase8d3-sku-0201","selling_unit":"pack","selling_price":900,"active":true}'::jsonb);
    raise exception 'duplicate SKU was accepted';
  exception when unique_violation then null; end;
  begin
    perform public.trusted_manage_product('{"operation_id":"20000000-0000-0000-0000-000000000204","action":"create","name":"Bad Price","category":"Baby Care","selling_unit":"unit","selling_price":0,"active":true}'::jsonb);
    raise exception 'zero price was accepted';
  exception when sqlstate '22023' then null; end;

  perform set_config('request.jwt.claim.sub',v_cashier::text,true);
  begin
    perform public.trusted_manage_product('{"operation_id":"20000000-0000-0000-0000-000000000205","action":"create","name":"Cashier Product","category":"Baby Care","selling_unit":"unit","selling_price":10,"active":true}'::jsonb);
    raise exception 'cashier product mutation was accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',v_owner::text,true);

  v_archived:=public.trusted_manage_product(jsonb_build_object(
    'operation_id','20000000-0000-0000-0000-000000000206','action','update',
    'item_id',v_created->>'item_id','product_variant_id',v_created->>'product_variant_id',
    'expected_item_updated_at',(select updated_at from public.items where id=v_created->>'item_id'),
    'expected_variant_updated_at',(select updated_at from public.product_variants where id=(v_created->>'product_variant_id')::uuid),
    'name','Synthetic Baby Test Updated','category','Baby Care','brand','Test Brand','size','Medium','pieces_per_pack',16,
    'sku','PHASE8D3-SKU-0201','barcode','PHASE8D3-BAR-0201','selling_unit','pack','selling_price',1300,'active',false));
  if (v_archived->>'active')::boolean or (select active from public.product_variants where id=(v_created->>'product_variant_id')::uuid) then raise exception 'archive failed'; end if;

  if (select count(*) from public.inventory_balances)<>v_inventory or (select count(*) from public.inventory_movements)<>v_movements
     or (select count(*) from public.inventory_cost_pools)<>v_costs or (select count(*) from public.sales)<>v_sales then raise exception 'product administration changed stock or financial state'; end if;
end $$;

do $$ begin
  if not has_function_privilege('authenticated','public.trusted_manage_product(jsonb)','EXECUTE')
     or has_function_privilege('anon','public.trusted_manage_product(jsonb)','EXECUTE')
     or has_function_privilege('service_role','public.trusted_manage_product(jsonb)','EXECUTE') then raise exception 'product RPC grants are unsafe'; end if;
end $$;

rollback;
select 'PHASE 8D.3 PRODUCT ADMIN 020: PASS' as result;
