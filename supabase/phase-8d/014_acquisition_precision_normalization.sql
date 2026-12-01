-- Phase 8D.2C additive acquisition precision normalization.
-- Apply after 013_transaction_financial_integrity.sql.
begin;

-- External acquisition values are valid when their numeric value is exactly
-- representable at the declared storage precision. PostgreSQL numeric scale
-- includes insignificant trailing zeros, so scale() is not a validity test.
create or replace function public.trusted_unit_cost(p_amount numeric,p_allow_zero boolean default true)
returns numeric language plpgsql immutable security invoker set search_path=pg_catalog,public as $$
begin
  if p_amount is null or p_amount<0 or (not p_allow_zero and p_amount=0)
     or p_amount<>round(p_amount,8) or p_amount>=1e12 then
    raise exception 'invalid acquisition unit cost' using errcode='22023';
  end if;
  return round(p_amount,8);
end $$;

create or replace function public.trusted_acquisition_value(p_amount numeric,p_allow_zero boolean default true)
returns numeric language plpgsql immutable security invoker set search_path=pg_catalog,public as $$
begin
  if p_amount is null or p_amount<0 or (not p_allow_zero and p_amount=0)
     or p_amount<>round(p_amount,6) or p_amount>=1e14 then
    raise exception 'invalid acquisition value' using errcode='22023';
  end if;
  return round(p_amount,6);
end $$;

-- These helpers are for calculations performed inside trusted SQL functions.
-- Unit cost is normalized to 8 decimals, but total acquisition value remains
-- independently authoritative at 6 decimals and carries the rounding residual.
create or replace function public.trusted_normalize_unit_cost(p_amount numeric)
returns numeric language plpgsql immutable security invoker set search_path=pg_catalog,public as $$
begin
  if p_amount is null or p_amount<0 or p_amount>=1e12 then raise exception 'invalid internally calculated unit cost' using errcode='22023';end if;
  return round(p_amount,8);
end $$;

create or replace function public.trusted_normalize_acquisition_value(p_amount numeric)
returns numeric language plpgsql immutable security invoker set search_path=pg_catalog,public as $$
begin
  if p_amount is null or p_amount<0 or p_amount>=1e14 then raise exception 'invalid internally calculated acquisition value' using errcode='22023';end if;
  return round(p_amount,6);
end $$;

create or replace function public.trusted_restore_inventory_cost(
  p_product_variant_id uuid,p_selling_unit text,p_quantity numeric,p_unit_cost numeric default null,p_total_value numeric default null)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_qty numeric:=public.trusted_quantity(p_quantity);v_unit numeric;v_value numeric;
begin
  if p_product_variant_id is null or p_selling_unit not in('pack','loose','unit') then raise exception 'invalid cost restoration request' using errcode='22023';end if;
  if p_unit_cost is null and p_total_value is not null then raise exception 'total value requires a known unit cost' using errcode='22023';end if;
  if p_unit_cost is not null then
    v_unit:=public.trusted_normalize_unit_cost(p_unit_cost);
    v_value:=public.trusted_normalize_acquisition_value(coalesce(p_total_value,v_unit*v_qty));
  end if;
  perform public.trusted_lock_entities(array['cost:'||p_product_variant_id::text||':'||p_selling_unit]);
  insert into public.inventory_cost_pools(product_variant_id,selling_unit,known_quantity,unknown_quantity,known_value,average_unit_cost)
  values(p_product_variant_id,p_selling_unit,case when v_unit is null then 0 else v_qty end,case when v_unit is null then v_qty else 0 end,coalesce(v_value,0),v_unit)
  on conflict(product_variant_id,selling_unit) do update set
    known_quantity=public.inventory_cost_pools.known_quantity+excluded.known_quantity,
    unknown_quantity=public.inventory_cost_pools.unknown_quantity+excluded.unknown_quantity,
    known_value=public.inventory_cost_pools.known_value+excluded.known_value,
    average_unit_cost=case when public.inventory_cost_pools.known_quantity+excluded.known_quantity>0 then
      (public.inventory_cost_pools.known_value+excluded.known_value)/(public.inventory_cost_pools.known_quantity+excluded.known_quantity) end,
    updated_at=clock_timestamp();
end $$;

-- Reassert the internal boundary after creating/replacing functions. Business
-- RPC ACLs are unchanged.
revoke all on function public.trusted_unit_cost(numeric,boolean) from public,anon,authenticated;
revoke all on function public.trusted_acquisition_value(numeric,boolean) from public,anon,authenticated;
revoke all on function public.trusted_normalize_unit_cost(numeric) from public,anon,authenticated;
revoke all on function public.trusted_normalize_acquisition_value(numeric) from public,anon,authenticated;
revoke all on function public.trusted_restore_inventory_cost(uuid,text,numeric,numeric,numeric) from public,anon,authenticated;

commit;
