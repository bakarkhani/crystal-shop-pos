-- Phase 8D.2C additive correction. Apply after 014_acquisition_precision_normalization.sql.
-- PostgreSQL numeric scale includes insignificant trailing zeroes. These
-- validators compare numeric value to canonical storage precision instead.
begin;

create or replace function public.trusted_money(p_amount numeric, p_allow_zero boolean default false)
returns numeric language plpgsql immutable security invoker
set search_path = pg_catalog, public
as $$
begin
  if p_amount is null
     or p_amount < 0
     or (not p_allow_zero and p_amount = 0)
     or p_amount <> round(p_amount, 2)
     or p_amount >= 1000000000000000000 then
    raise exception 'invalid monetary amount' using errcode = '22023';
  end if;
  return round(p_amount, 2);
end $$;

create or replace function public.trusted_quantity(p_quantity numeric)
returns numeric language plpgsql immutable security invoker
set search_path = pg_catalog, public
as $$
begin
  if p_quantity is null
     or p_quantity <= 0
     or p_quantity <> round(p_quantity, 3)
     or p_quantity >= 1000000000000000 then
    raise exception 'invalid positive quantity' using errcode = '22023';
  end if;
  return p_quantity;
end $$;

-- Internal helpers remain inaccessible to client roles. Public RPC ACLs are
-- granted separately by 010_trusted_rpc_permissions.sql and are unchanged.
revoke all on function public.trusted_money(numeric, boolean) from public, anon, authenticated;
revoke all on function public.trusted_quantity(numeric) from public, anon, authenticated;

commit;
