-- Positive-control authorization assertions for the persistent local test DB.
-- Run as the local postgres role with psql -X -v ON_ERROR_STOP=1.
begin;
insert into public.staff(user_id,display_name,role,active) values
 ('00000000-0000-0000-0000-000000000001','Synthetic Cashier','staff',true),
 ('00000000-0000-0000-0000-000000000002','Synthetic Owner','owner',true),
 ('00000000-0000-0000-0000-000000000003','Synthetic Disabled','staff',false)
on conflict (user_id) do update set display_name=excluded.display_name,role=excluded.role,active=excluded.active;
insert into public.product_variants(id,item_id,approval_status,active,pieces_per_pack) values ('00000000-0000-0000-0000-000000000010','legacy-synthetic','approved',true,10) on conflict (id) do nothing;
insert into public.product_prices(product_variant_id,regular_pack,minimum_pack,approved) values ('00000000-0000-0000-0000-000000000010',100,90,true) on conflict (product_variant_id) do nothing;
insert into public.inventory_balances(product_variant_id,sealed_packs,confirmation_status) values ('00000000-0000-0000-0000-000000000010',5,'confirmed') on conflict (product_variant_id) do nothing;
insert into public.inventory_cost_pools(product_variant_id,selling_unit,known_quantity,known_value) values ('00000000-0000-0000-0000-000000000010','pack',5,250) on conflict (product_variant_id,selling_unit) do nothing;
insert into public.suppliers(id,name) values ('00000000-0000-0000-0000-000000000020','Synthetic Supplier') on conflict (id) do nothing;
insert into public.expense_categories(id,name) values ('00000000-0000-0000-0000-000000000030','Synthetic Expense') on conflict (id) do nothing;

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
do $$ begin
  if (select count(*) from public.get_public_price_list()) <> 1 then raise exception 'RLS assertion failed; public price list positive control failed'; end if;
  begin perform 1 from public.items; raise exception 'RLS assertion failed; anon can read items'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.product_prices; raise exception 'RLS assertion failed; anon can read prices'; exception when insufficient_privilege then null; end;
end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
do $$ declare n integer; begin
  select count(*) into n from public.items; if n <> 0 then raise exception 'RLS assertion failed; unauthorized authenticated user can read items'; end if;
  select count(*) into n from public.sales; if n <> 0 then raise exception 'RLS assertion failed; unauthorized authenticated user can read sales'; end if;
end $$;

select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
do $$ declare n integer; begin
  select count(*) into n from public.items; if n <> 1 then raise exception 'RLS assertion failed; cashier catalog access missing'; end if;
  select count(*) into n from public.product_variants; if n <> 1 then raise exception 'RLS assertion failed; cashier variant access missing'; end if;
  select count(*) into n from public.product_prices; if n <> 1 then raise exception 'RLS assertion failed; cashier approved price access missing'; end if;
  select count(*) into n from public.inventory_cost_pools; if n <> 0 then raise exception 'RLS assertion failed; cashier can read costs'; end if;
  select count(*) into n from public.suppliers; if n <> 0 then raise exception 'RLS assertion failed; cashier can read suppliers'; end if;
  select count(*) into n from public.expense_categories; if n <> 0 then raise exception 'RLS assertion failed; cashier can read financial categories'; end if;
end $$;
do $$ begin
  begin insert into public.items(id,name,price) values ('unauthorized-insert','Unauthorized',1); raise exception 'RLS assertion failed; cashier insert succeeded'; exception when insufficient_privilege then null; end;
  begin update public.items set price=999 where id='legacy-synthetic'; raise exception 'RLS assertion failed; cashier update succeeded'; exception when insufficient_privilege then null; end;
  begin delete from public.items where id='legacy-synthetic'; raise exception 'RLS assertion failed; cashier delete succeeded'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}',true);
do $$ declare n integer; begin select count(*) into n from public.items; if n <> 0 then raise exception 'RLS assertion failed; disabled staff retained access'; end if; end $$;

select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
do $$ declare n integer; begin
  select count(*) into n from public.inventory_cost_pools; if n <> 1 then raise exception 'RLS assertion failed; owner cost access missing'; end if;
  select count(*) into n from public.suppliers; if n <> 1 then raise exception 'RLS assertion failed; owner supplier access missing'; end if;
  select count(*) into n from public.expense_categories; if n <> 1 then raise exception 'RLS assertion failed; owner financial access missing'; end if;
end $$;
reset role;
do $$ begin
  begin insert into public.product_variants(item_id,pieces_per_pack) values ('legacy-synthetic',10); raise exception 'Constraint assertion failed; duplicate variant allowed'; exception when unique_violation then null; end;
  begin update public.inventory_balances set sealed_packs=-1 where product_variant_id='00000000-0000-0000-0000-000000000010'; raise exception 'Constraint assertion failed; negative inventory allowed'; exception when check_violation then null; end;
  if not exists (select 1 from public.items where id='legacy-synthetic' and price=100) then raise exception 'Legacy assertion failed; synthetic item changed'; end if;
  if not exists (select 1 from public.sales where id='legacy-sale-synthetic' and total=100) then raise exception 'Legacy assertion failed; synthetic sale changed'; end if;
end $$;
rollback;
