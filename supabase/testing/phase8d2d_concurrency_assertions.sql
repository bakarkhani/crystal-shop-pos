-- Phase 8D.2D post-contention assertions for the isolated checkout fixture.
-- Execute as the privileged verification role after both session scripts.
begin;
do $$
declare
  v_sales integer;
  v_movements integer;
  v_stock numeric;
  v_known_quantity numeric;
  v_known_value numeric;
begin
  select count(*) into v_sales
  from public.sales as s
  where s.id in ('sale-40000000-0000-0000-0000-000000000101','sale-40000000-0000-0000-0000-000000000102');
  if v_sales <> 1 then raise exception 'concurrent checkout expected exactly one sale, observed %',v_sales; end if;

  select count(*) into v_movements
  from public.inventory_movements as im
  where im.product_variant_id='40000000-0000-0000-0000-000000000020' and im.movement_type='sale';
  if v_movements <> 1 then raise exception 'concurrent checkout expected one sale movement, observed %',v_movements; end if;

  select ib.sealed_packs into v_stock
  from public.inventory_balances as ib
  where ib.product_variant_id='40000000-0000-0000-0000-000000000020';
  if v_stock <> 0 or v_stock < 0 then raise exception 'concurrent checkout expected sealed stock 0, observed %',v_stock; end if;

  select icp.known_quantity,icp.known_value into v_known_quantity,v_known_value
  from public.inventory_cost_pools as icp
  where icp.product_variant_id='40000000-0000-0000-0000-000000000020' and icp.selling_unit='pack';
  if v_known_quantity <> 0 or v_known_value <> 0 then raise exception 'concurrent checkout expected depleted known cost pool, observed quantity %, value %',v_known_quantity,v_known_value; end if;
end $$;
rollback;
