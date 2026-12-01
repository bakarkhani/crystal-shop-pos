begin;
do $$
declare v_sales integer; v_movements integer; v_stock numeric; v_qty numeric; v_value numeric;
begin
  select count(*) into v_sales from public.sales as s where s.id in ('sale-40000000-0000-0000-0000-000000000301','sale-40000000-0000-0000-0000-000000000302');
  if v_sales<>1 then raise exception 'retry contention expected one sale, observed %',v_sales; end if;
  select count(*) into v_movements from public.inventory_movements as im where im.product_variant_id='40000000-0000-0000-0000-000000000040' and im.movement_type='sale';
  if v_movements<>1 then raise exception 'retry contention expected one sale movement, observed %',v_movements; end if;
  select ib.sealed_packs into v_stock from public.inventory_balances as ib where ib.product_variant_id='40000000-0000-0000-0000-000000000040';
  if v_stock<>0 or v_stock<0 then raise exception 'retry contention expected sealed stock zero, observed %',v_stock; end if;
  select icp.known_quantity,icp.known_value into v_qty,v_value from public.inventory_cost_pools as icp where icp.product_variant_id='40000000-0000-0000-0000-000000000040' and icp.selling_unit='pack';
  if v_qty<>0 or v_value<>0 then raise exception 'retry contention expected depleted cost pool, observed quantity %, value %',v_qty,v_value; end if;
end $$;
rollback;
