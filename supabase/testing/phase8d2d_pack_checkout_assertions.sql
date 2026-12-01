-- Post-contention assertions for pack conversion versus pack checkout.
begin;
do $$
declare
  v_successes integer;
  v_sealed numeric;
  v_loose numeric;
  v_pack_value numeric;
  v_loose_value numeric;
begin
  select count(*) into v_successes
  from public.audit_events as ae
  where ae.operation_id in ('40000000-0000-0000-0000-000000000201','40000000-0000-0000-0000-000000000202');
  if v_successes <> 1 then raise exception 'pack/checkout contention expected exactly one successful operation, observed %',v_successes; end if;
  select ib.sealed_packs,ib.loose_pieces into v_sealed,v_loose
  from public.inventory_balances as ib
  where ib.product_variant_id='40000000-0000-0000-0000-000000000030';
  if v_sealed < 0 or v_loose < 0 or v_sealed <> 0 then raise exception 'pack/checkout contention produced invalid stock sealed %, loose %',v_sealed,v_loose; end if;
  select coalesce(icp.known_value,0) into v_pack_value from public.inventory_cost_pools as icp where icp.product_variant_id='40000000-0000-0000-0000-000000000030' and icp.selling_unit='pack';
  select coalesce(icp.known_value,0) into v_loose_value from public.inventory_cost_pools as icp where icp.product_variant_id='40000000-0000-0000-0000-000000000030' and icp.selling_unit='loose';
  if abs((v_pack_value+v_loose_value)-case when exists(select 1 from public.audit_events where operation_id='40000000-0000-0000-0000-000000000201') then 10 else 0 end)>0.000001 then
    raise exception 'pack/checkout cost value is inconsistent; pack %, loose %',v_pack_value,v_loose_value;
  end if;
end $$;
rollback;
