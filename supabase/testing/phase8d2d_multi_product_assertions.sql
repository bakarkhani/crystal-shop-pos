\set ON_ERROR_STOP on
begin;
do $$
declare a numeric; b numeric; n integer;
begin
 select sealed_packs into a from public.inventory_balances where product_variant_id='40000000-0000-0000-0000-0000000000a0';
 select sealed_packs into b from public.inventory_balances where product_variant_id='40000000-0000-0000-0000-0000000000b0';
 if a<0 or b<0 then raise exception 'multi-product stock negative: %, %',a,b; end if;
 select count(*) into n from public.sales where id in ('sale-40000000-0000-0000-0000-000000000601','sale-40000000-0000-0000-0000-000000000602');
 if n<>1 then raise exception 'multi-product race expected one committed sale, observed %',n; end if;
end $$;
rollback;
