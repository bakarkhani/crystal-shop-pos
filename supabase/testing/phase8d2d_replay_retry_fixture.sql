-- Fresh synthetic replay retry fixture. Never use this to restore consumed data.
begin;
insert into public.items(id,name,brand,category,size,price,active)
values('8d2d-replay-retry-item','Synthetic 8D2D Replay Retry Item','Synthetic','Verification','One',10,true)
on conflict(id) do update set active=true;
insert into public.product_variants(id,item_id,brand,family,pack_type,pieces_per_pack,approval_status,active)
values('40000000-0000-0000-0000-000000000041','8d2d-replay-retry-item','Synthetic','ReplayRetry','sealed',10,'approved',true)
on conflict(id) do update set approval_status='approved',active=true,pieces_per_pack=10;
insert into public.product_prices(product_variant_id,regular_pack,minimum_pack,regular_loose,minimum_loose,approved)
values('40000000-0000-0000-0000-000000000041',10,10,1,1,true)
on conflict(product_variant_id) do update set regular_pack=10,minimum_pack=10,regular_loose=1,minimum_loose=1,approved=true;
insert into public.inventory_balances(product_variant_id,sealed_packs,loose_pieces,individual_units,confirmation_status)
values('40000000-0000-0000-0000-000000000041',1,0,0,'confirmed')
on conflict(product_variant_id) do update set sealed_packs=1,loose_pieces=0,individual_units=0,confirmation_status='confirmed';
insert into public.inventory_cost_pools(product_variant_id,selling_unit,known_quantity,unknown_quantity,known_value,average_unit_cost)
values('40000000-0000-0000-0000-000000000041','pack',1,0,10,10)
on conflict(product_variant_id,selling_unit) do update set known_quantity=1,unknown_quantity=0,known_value=10,average_unit_cost=10;
commit;
