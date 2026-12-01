-- =============================================================================
-- Crystal Shop POS · Chunk 4 · PHASE B ROLLBACK
-- STATUS: PREPARED, NOT EXECUTED, NOT PARSER-CHECKED.
-- Revision 2 (independent audit, 2026-10-27): restores from the baseline that
-- Phase A captured, instead of assuming Supabase defaults.
--
-- ⚠ WARNING: THIS RESTORES THE PRE-CHUNK-4 ACCESS, WHICH WAS INSECURE ⚠
--   With the original supabase_schema.sql baseline, anyone holding the public key
--   can again read, insert, update and delete ALL items and sales. Use it only to
--   recover from a Phase B problem (for example, staff locked out), and plan to
--   re-apply Phase B as soon as possible.
--
-- WHAT IT REVERSES (everything Phase B added, nothing else)
--   * Drops the policies items_select_active_staff, items_insert_owner,
--     items_update_owner, sales_select_active_staff and sales_insert_active_staff.
--   * Drops the trigger items_block_id_change and its function.
--   * Revokes all items/sales privileges from PUBLIC, anon and authenticated, then
--     re-grants EXACTLY the privileges saved in chunk4_backup.table_privileges.
--   * Recreates EXACTLY the items/sales policies saved in chunk4_backup.policies
--     (name, permissive/restrictive, command, roles, USING, WITH CHECK).
--
-- WHAT IT DOES NOT TOUCH
--   * No rows are deleted, updated or re-numbered in items, sales or staff.
--   * No table or column is dropped (items.active and sales.created_by stay).
--   * Phase A objects (staff table, helpers, staff management, price list, the
--     chunk4_backup schema) stay. To remove them too, run phase-a-rollback.sql
--     AFTER this script.
--
-- ASSUMPTIONS
--   * Phase A (revision 2) ran first and filled chunk4_backup. Otherwise this script
--     aborts and changes nothing.
--   * Run as postgres in the SQL Editor of the SAME project you're rolling back.
--   * The saved policy expressions (qual / with_check) are re-applied as text. They
--     were produced by pg_policies, so they're valid SQL for this database.
-- =============================================================================

begin;

do $$
begin
  if to_regclass('chunk4_backup.capture_info') is null
     or not exists (select 1 from chunk4_backup.capture_info) then
    raise exception 'No Chunk 4 baseline capture found. Restore manually from the 00-capture-baseline.sql output. Nothing was changed.';
  end if;
end $$;

-- 1. Remove Phase B objects
drop policy if exists items_select_active_staff on public.items;
drop policy if exists items_insert_owner on public.items;
drop policy if exists items_update_owner on public.items;
drop policy if exists sales_select_active_staff on public.sales;
drop policy if exists sales_insert_active_staff on public.sales;

drop trigger if exists items_block_id_change on public.items;
drop function if exists public.items_block_id_change();

-- 2. Restore the baseline privileges exactly
revoke all on table public.items from public, anon, authenticated;
revoke all on table public.sales from public, anon, authenticated;

do $$
declare
  r record;
begin
  for r in select table_name, grantee, privilege_type from chunk4_backup.table_privileges order by 1, 2, 3 loop
    execute format('grant %s on table public.%I to %s',
                   r.privilege_type, r.table_name,
                   case when r.grantee = 'PUBLIC' then 'public' else quote_ident(r.grantee) end);
  end loop;
end $$;

-- 3. Restore the baseline policies exactly
do $$
declare
  r record;
begin
  for r in select * from chunk4_backup.policies order by table_name, policy_name loop
    execute format('drop policy if exists %I on public.%I', r.policy_name, r.table_name);
    execute format('create policy %I on public.%I as %s for %s to %s%s%s',
                   r.policy_name, r.table_name, r.permissive, r.cmd,
                   (select string_agg(case when x = 'public' then 'public' else quote_ident(x) end, ', ')
                    from unnest(r.roles) as x),
                   case when r.qual is not null then ' using (' || r.qual || ')' else '' end,
                   case when r.with_check is not null then ' with check (' || r.with_check || ')' else '' end);
  end loop;
end $$;

commit;

-- =============================================================================
-- VERIFICATION (read-only)
-- =============================================================================

-- R1. Current vs saved policies. Expected: identical sets (with the original schema, the two "Allow all" policies).
select 'current' as source, tablename as table_name, policyname as policy_name, permissive, roles::text[] as roles, cmd, qual, with_check
from pg_policies where schemaname = 'public' and tablename in ('items', 'sales')
union all
select 'saved', table_name, policy_name, permissive, roles, cmd, qual, with_check
from chunk4_backup.policies
order by table_name, policy_name, source;

-- R2. Privilege differences against the saved baseline. Expected: NO rows.
with current_privs as (
  select distinct c.relname as table_name,
         case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
         a.privilege_type
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
  where n.nspname = 'public' and c.relname in ('items', 'sales')
    and (a.grantee = 0 or a.grantee in ('anon'::regrole, 'authenticated'::regrole))
)
select 'missing after rollback' as problem, s.* from chunk4_backup.table_privileges s
where not exists (select 1 from current_privs c where c.table_name = s.table_name and c.grantee = s.grantee and c.privilege_type = s.privilege_type)
union all
select 'extra after rollback', c.* from current_privs c
where not exists (select 1 from chunk4_backup.table_privileges s where s.table_name = c.table_name and s.grantee = c.grantee and s.privilege_type = c.privilege_type);

-- R3. Trigger removed. Expected: no rows.
select tgname from pg_trigger where tgrelid = 'public.items'::regclass and tgname = 'items_block_id_change';

-- R4. Row counts unchanged.
select (select count(*) from public.items) as items_rows,
       (select count(*) from public.sales) as sales_rows,
       (select count(*) from public.staff) as staff_rows;
