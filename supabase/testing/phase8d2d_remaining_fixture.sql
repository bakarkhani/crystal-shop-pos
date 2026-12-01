-- Committed synthetic fixtures for the remaining Phase 8D.2D scenarios.
-- Run once on the isolated concurrency database only. Never reset or clean up
-- committed evidence; use the next unused suffix for a retry.
begin;

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('40000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','d2d-owner-a@example.invalid','',now(),'{}','{}',now(),now()),
 ('40000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','d2d-owner-b@example.invalid','',now(),'{}','{}',now(),now())
on conflict(id) do update set email=excluded.email;
insert into public.staff(user_id,display_name,role,active)
values ('40000000-0000-0000-0000-000000000001','8D2D Remaining A','owner',true),('40000000-0000-0000-0000-000000000002','8D2D Remaining B','owner',true)
on conflict(user_id) do update set role='owner',active=true;

insert into public.suppliers(id,name,active)
values ('40000000-0000-0000-0000-000000000090','8D2D Synthetic Supplier',true)
on conflict(id) do update set active=true,name=excluded.name;

insert into public.items(id,name,brand,category,size,price,active)
values
 ('8d2d-replay-item','8D2D Replay Item','Synthetic','Verification','One',10,true),
 ('8d2d-conflict-item','8D2D Conflict Item','Synthetic','Verification','One',10,true),
 ('8d2d-actor-item','8D2D Actor Item','Synthetic','Verification','One',10,true),
 ('8d2d-return-item','8D2D Return Item','Synthetic','Verification','One',10,true),
 ('8d2d-purchase-item','8D2D Purchase Item','Synthetic','Verification','One',10,true),
 ('8d2d-multi-a','8D2D Multi A','Synthetic','Verification','One',10,true),
 ('8d2d-multi-b','8D2D Multi B','Synthetic','Verification','One',10,true)
on conflict(id) do update set active=true;

insert into public.product_variants(id,item_id,brand,family,pack_type,pieces_per_pack,approval_status,active)
values
 ('40000000-0000-0000-0000-000000000050','8d2d-replay-item','Synthetic','Replay','sealed',10,'approved',true),
 ('40000000-0000-0000-0000-000000000060','8d2d-conflict-item','Synthetic','Conflict','sealed',10,'approved',true),
 ('40000000-0000-0000-0000-000000000070','8d2d-actor-item','Synthetic','Actor','sealed',10,'approved',true),
 ('40000000-0000-0000-0000-000000000080','8d2d-return-item','Synthetic','Return','sealed',10,'approved',true),
 ('40000000-0000-0000-0000-000000000090','8d2d-purchase-item','Synthetic','Purchase','sealed',10,'approved',true),
 ('40000000-0000-0000-0000-0000000000a0','8d2d-multi-a','Synthetic','MultiA','sealed',10,'approved',true),
 ('40000000-0000-0000-0000-0000000000b0','8d2d-multi-b','Synthetic','MultiB','sealed',10,'approved',true)
on conflict(id) do update set approval_status='approved',active=true,pieces_per_pack=10;

insert into public.product_prices(product_variant_id,regular_pack,minimum_pack,regular_loose,minimum_loose,approved)
select id,10,10,1,1,true from public.product_variants
where id in ('40000000-0000-0000-0000-000000000050','40000000-0000-0000-0000-000000000060','40000000-0000-0000-0000-000000000070','40000000-0000-0000-0000-000000000080','40000000-0000-0000-0000-000000000090','40000000-0000-0000-0000-0000000000a0','40000000-0000-0000-0000-0000000000b0')
on conflict(product_variant_id) do update set regular_pack=10,minimum_pack=10,regular_loose=1,minimum_loose=1,approved=true;

insert into public.inventory_balances(product_variant_id,sealed_packs,loose_pieces,individual_units,confirmation_status)
select id,case when id='40000000-0000-0000-0000-000000000080' then 2 else 1 end,0,0,'confirmed'
from public.product_variants where id in ('40000000-0000-0000-0000-000000000050','40000000-0000-0000-0000-000000000060','40000000-0000-0000-0000-000000000070','40000000-0000-0000-0000-000000000080','40000000-0000-0000-0000-000000000090','40000000-0000-0000-0000-0000000000a0','40000000-0000-0000-0000-0000000000b0')
on conflict(product_variant_id) do update set sealed_packs=excluded.sealed_packs,loose_pieces=0,individual_units=0,confirmation_status='confirmed';

insert into public.inventory_cost_pools(product_variant_id,selling_unit,known_quantity,unknown_quantity,known_value,average_unit_cost)
select id,'pack',case when id='40000000-0000-0000-0000-000000000080' then 2 else 1 end,0,case when id='40000000-0000-0000-0000-000000000080' then 20 else 10 end,10
from public.product_variants where id in ('40000000-0000-0000-0000-000000000050','40000000-0000-0000-0000-000000000060','40000000-0000-0000-0000-000000000070','40000000-0000-0000-0000-000000000080','40000000-0000-0000-0000-000000000090','40000000-0000-0000-0000-0000000000a0','40000000-0000-0000-0000-0000000000b0')
on conflict(product_variant_id,selling_unit) do update set known_quantity=excluded.known_quantity,unknown_quantity=0,known_value=excluded.known_value,average_unit_cost=10;
commit;
