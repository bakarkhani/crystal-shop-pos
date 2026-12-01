-- One-time retry fixture after operation ...0502 committed before its malformed
-- contender reached trusted idempotency validation. Never reapply this file.
begin;
do $$
begin
  if exists(select 1 from public.items where id='8d2d-conflict-retry-item')
     or exists(select 1 from public.product_variants where id='40000000-0000-0000-0000-000000000061') then
    raise exception 'conflict retry fixture already exists' using errcode='23505';
  end if;
end $$;

insert into public.items(id,name,brand,category,size,price,active)
values ('8d2d-conflict-retry-item','8D2D Conflict Retry Item','Synthetic','Verification','One',10,true);
insert into public.product_variants(id,item_id,brand,family,pack_type,pieces_per_pack,approval_status,active)
values ('40000000-0000-0000-0000-000000000061','8d2d-conflict-retry-item','Synthetic','ConflictRetry','sealed',10,'approved',true);
insert into public.product_prices(product_variant_id,regular_pack,minimum_pack,regular_loose,minimum_loose,approved)
values ('40000000-0000-0000-0000-000000000061',10,10,1,1,true);
insert into public.inventory_balances(product_variant_id,sealed_packs,loose_pieces,individual_units,confirmation_status)
values ('40000000-0000-0000-0000-000000000061',1,0,0,'confirmed');
insert into public.inventory_cost_pools(product_variant_id,selling_unit,known_quantity,unknown_quantity,known_value,average_unit_cost)
values ('40000000-0000-0000-0000-000000000061','pack',1,0,10,10);
commit;
