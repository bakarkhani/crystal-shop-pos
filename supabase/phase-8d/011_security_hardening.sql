-- Phase 8D.2B additive security hardening.
-- Apply after 010_trusted_rpc_permissions.sql on the persistent synthetic DB.
begin;

-- Direct client mutation is never required: trusted SECURITY DEFINER RPCs own
-- all future business writes. TRUNCATE is explicitly revoked because RLS does
-- not mediate it.
revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public from public, anon, authenticated;

-- product_variants was granted SELECT without first clearing privileges that
-- existed through the local Supabase defaults. Rebuild its client ACL narrowly.
revoke all on table public.product_variants from public, anon, authenticated;
grant select on table public.product_variants to authenticated;

-- Future tables/functions created by the migration owner must not inherit
-- broad client privileges or PUBLIC function execution.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public;

-- Role predicates are RLS helpers for authenticated sessions. Anonymous callers
-- do not need to invoke them directly. Authenticated RLS evaluation still does.
revoke all on function public.is_active_staff() from public, anon, authenticated;
revoke all on function public.is_owner() from public, anon, authenticated;
grant execute on function public.is_active_staff() to authenticated;
grant execute on function public.is_owner() to authenticated;

-- Keep the existing public function signature, but expose only active items
-- backed by an active approved variant and approved prices. Internal notes are
-- suppressed until their public disclosure is explicitly approved.
create or replace function public.get_public_price_list()
returns table (name text, brand text, category text, size text, note text, price numeric)
language sql stable security definer
set search_path = ''
as $$
  select i.name, i.brand, i.category, i.size, null::text as note, i.price
  from public.items i
  join public.product_variants pv on pv.item_id = i.id
  join public.product_prices pp on pp.product_variant_id = pv.id
  where coalesce(i.active,true)
    and pv.active
    and pv.approval_status = 'approved'
    and pp.approved
  order by i.name
$$;
revoke all on function public.get_public_price_list() from public, anon, authenticated;
grant execute on function public.get_public_price_list() to anon, authenticated;

commit;
