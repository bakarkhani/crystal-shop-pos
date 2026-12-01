-- Phase 8D.2B additive cashier catalog boundary correction.
-- Apply after 011_security_hardening.sql. Do not repeat migrations 000-011.
begin;

-- 002 created variants_staff_read but omitted ENABLE ROW LEVEL SECURITY for
-- product_variants. The policy therefore had no effect.
alter table public.product_variants enable row level security;

-- SECURITY DEFINER predicates avoid recursive RLS evaluation between items and
-- variants while returning only a boolean eligibility decision.
create or replace function public.catalog_variant_is_sellable(p_variant_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists(
    select 1 from public.product_variants pv
    join public.items i on i.id=pv.item_id
    join public.product_prices pp on pp.product_variant_id=pv.id
    where pv.id=p_variant_id and pv.active and pv.approval_status='approved'
      and coalesce(i.active,true) and pp.approved
  )
$$;
create or replace function public.catalog_item_is_sellable(p_item_id text)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists(
    select 1 from public.items i
    join public.product_variants pv on pv.item_id=i.id
    join public.product_prices pp on pp.product_variant_id=pv.id
    where i.id=p_item_id and coalesce(i.active,true)
      and pv.active and pv.approval_status='approved' and pp.approved
  )
$$;
revoke all on function public.catalog_variant_is_sellable(uuid) from public,anon,authenticated;
revoke all on function public.catalog_item_is_sellable(text) from public,anon,authenticated;
grant execute on function public.catalog_variant_is_sellable(uuid) to authenticated;
grant execute on function public.catalog_item_is_sellable(text) to authenticated;

drop policy if exists variants_staff_read on public.product_variants;
drop policy if exists variants_cashier_sellable_read on public.product_variants;
drop policy if exists variants_owner_read on public.product_variants;
create policy variants_cashier_sellable_read on public.product_variants
  for select to authenticated
  using (
    (select public.is_active_staff())
    and public.catalog_variant_is_sellable(id)
  );
create policy variants_owner_read on public.product_variants
  for select to authenticated using ((select public.is_owner()));

-- Cashier item rows must also be sellable through an approved active variant
-- and approved prices. Owners retain management visibility of inactive/pending
-- catalog records through a separate policy.
drop policy if exists items_staff_read on public.items;
drop policy if exists items_cashier_sellable_read on public.items;
drop policy if exists items_owner_read on public.items;
create policy items_cashier_sellable_read on public.items
  for select to authenticated
  using (
    (select public.is_active_staff())
    and public.catalog_item_is_sellable(id)
  );
create policy items_owner_read on public.items
  for select to authenticated using ((select public.is_owner()));

-- Minimum prices are authorization limits and are not cashier catalog data.
-- Keep direct product_prices reads owner-only and expose a safe projection for
-- active staff. Trusted checkout continues to read authoritative limits under
-- its controlled SECURITY DEFINER execution context.
drop policy if exists prices_staff_read on public.product_prices;
drop policy if exists prices_owner_read on public.product_prices;
create policy prices_owner_read on public.product_prices
  for select to authenticated using ((select public.is_owner()));

create or replace function public.get_cashier_catalog()
returns table (
  product_variant_id uuid, item_id text, name text, brand text, category text,
  size text, pack_type text, diaper_size text, pieces_per_pack integer,
  regular_pack numeric, regular_loose numeric, regular_unit numeric
)
language sql stable security definer
set search_path=''
as $$
  select pv.id, i.id, i.name, i.brand, i.category, i.size,
         pv.pack_type, pv.diaper_size, pv.pieces_per_pack,
         pp.regular_pack, pp.regular_loose, pp.regular_unit
  from public.items i
  join public.product_variants pv on pv.item_id=i.id
  join public.product_prices pp on pp.product_variant_id=pv.id
  where public.is_active_staff()
    and coalesce(i.active,true)
    and pv.active
    and pv.approval_status='approved'
    and pp.approved
  order by i.name,pv.id
$$;
revoke all on function public.get_cashier_catalog() from public,anon,authenticated;
grant execute on function public.get_cashier_catalog() to authenticated;

commit;
