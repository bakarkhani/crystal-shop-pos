-- =============================================================================
-- Crystal Shop POS · Chunk 4 · PHASE A ROLLBACK
-- STATUS: PREPARED, NOT EXECUTED, NOT PARSER-CHECKED.
-- Revision 2 (independent audit, 2026-10-27): default privileges are restored
-- from the Phase A baseline capture instead of assumed Supabase defaults.
--
-- ORDER: if Phase B is applied, run phase-b-rollback.sql FIRST. This script
--        refuses to run while Phase B policies exist, because those depend on
--        the helper functions removed here.
--
-- Security note: Phase A did NOT reduce access to items or sales, so this rollback
--   doesn't restore insecure TABLE access by itself. It does restore the
--   pre-Chunk-4 DEFAULT privileges for FUTURE objects (step R-A4). If the baseline
--   auto-granted new tables and functions to anon/authenticated/PUBLIC, that becomes
--   true again.
--
-- WHAT IT REVERSES
--   R-A1. Drops get_public_price_list(): the public price list via Supabase stops.
--         The app's existing public page reads the device catalog and is unaffected.
--   R-A2. Drops set_staff_member() and the triggers/functions staff_keep_active_owner
--         and staff_block_truncate.
--   R-A3. Drops the staff policy and the helpers is_active_staff(), is_owner(), require_staff().
--   R-A4. Re-grants the default privileges that Phase A revoked, EXACTLY as saved in
--         chunk4_backup.default_privileges / capture_info:
--           * schema public: tables, sequences and functions for anon/authenticated;
--           * global: EXECUTE on functions for PUBLIC. If postgres had no global
--             function entry, the built-in default (PUBLIC may execute) is restored.
--
-- WHAT IT KEEPS ON PURPOSE (no data loss)
--   * Table public.staff and its rows (role assignments). With its policy gone,
--     RLS on and no grants, it's unreachable for anon/authenticated.
--   * Columns items.active and sales.created_by, with their values. The old app
--     ignores them. Dropping them would erase archive flags and uploader ids.
--   * Schema chunk4_backup (the saved baseline). It's needed if Phase A is re-applied
--     later, and serves as an audit record.
--   * All rows in items and sales: nothing is deleted, updated or re-numbered.
--   OPTIONAL drops (role data and baseline only, never products or sales) are at the
--   end, commented out.
--
-- ASSUMPTIONS
--   * Phase A (revision 2) was applied (same object names, baseline captured).
--   * Run as postgres in the SQL Editor of the SAME project.
-- =============================================================================

begin;

do $$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and policyname in ('items_select_active_staff', 'items_insert_owner', 'items_update_owner',
                         'sales_select_active_staff', 'sales_insert_active_staff')
  ) then
    raise exception 'Phase B is still applied. Run phase-b-rollback.sql first. Nothing was changed.';
  end if;
  if to_regclass('chunk4_backup.capture_info') is null
     or not exists (select 1 from chunk4_backup.capture_info) then
    raise exception 'No Chunk 4 baseline capture found, so default privileges cannot be restored exactly. Nothing was changed.';
  end if;
end $$;

-- R-A1
drop function if exists public.get_public_price_list();

-- R-A2
drop function if exists public.set_staff_member(uuid, text, text, boolean);
drop trigger if exists staff_keep_active_owner on public.staff;
drop trigger if exists staff_block_truncate on public.staff;
drop function if exists public.staff_keep_active_owner();
drop function if exists public.staff_block_truncate();

-- R-A3 (the policy first, because it references is_owner())
drop policy if exists staff_select_self_or_owner on public.staff;
revoke all on table public.staff from public, anon, authenticated;
drop function if exists public.require_staff(boolean);
drop function if exists public.is_owner();
drop function if exists public.is_active_staff();

-- R-A4. Restore exactly what Phase A revoked, from the saved baseline
do $$
declare
  r record;
  v_kind text;
begin
  -- schema public: anon/authenticated on tables (r), sequences (S) and functions (f)
  for r in select object_type, grantee, privilege_type
           from chunk4_backup.default_privileges
           where scope = 'public' and grantee in ('anon', 'authenticated') and object_type in ('r', 'S', 'f')
           order by 1, 2, 3 loop
    v_kind := case r.object_type when 'r' then 'tables' when 'S' then 'sequences' else 'functions' end;
    execute format('alter default privileges for role postgres in schema public grant %s on %s to %I',
                   r.privilege_type, v_kind, r.grantee);
  end loop;

  -- global: EXECUTE on functions for PUBLIC
  if not (select global_function_acl_present from chunk4_backup.capture_info)
     or exists (select 1 from chunk4_backup.default_privileges
                where scope = 'global' and object_type = 'f' and grantee = 'PUBLIC' and privilege_type = 'EXECUTE') then
    execute 'alter default privileges for role postgres grant execute on functions to public';
  end if;
end $$;

-- OPTIONAL, NOT business data. Leave commented unless you're sure.
-- Removes the record of which Auth user is owner/staff (products and sales are untouched):
-- drop table if exists public.staff;
-- Removes the saved baseline. Only do this after Phase A is fully abandoned:
-- drop schema if exists chunk4_backup cascade;

commit;

-- =============================================================================
-- VERIFICATION (read-only)
-- =============================================================================

-- R1. Expected: no rows (all Chunk 4 functions removed).
select p.proname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('is_active_staff', 'is_owner', 'require_staff', 'set_staff_member',
                    'staff_keep_active_owner', 'staff_block_truncate', 'get_public_price_list');

-- R2. Expected: the baseline items/sales policies (normally the two "Allow all"); nothing on staff.
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public' and tablename in ('items', 'sales', 'staff')
order by tablename, policyname;

-- R3. Default-privilege differences against the saved baseline (postgres; schema public and global;
--     tables/sequences/functions). Expected: NO rows.
--     Exception: if the baseline had NO global function entry, Postgres may keep a global entry equal to the
--     built-in default (rows: global f PUBLIC EXECUTE + global f postgres EXECUTE). That's equivalent to the
--     original state.
with current_defaults as (
  select distinct case when d.defaclnamespace = 0 then 'global' else 'public' end as scope,
         d.defaclobjtype::text as object_type,
         case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
         a.privilege_type
  from pg_default_acl d
  cross join lateral aclexplode(d.defaclacl) a
  where d.defaclrole = 'postgres'::regrole
    and (d.defaclnamespace = 0 or d.defaclnamespace = 'public'::regnamespace)
    and d.defaclobjtype in ('r', 'S', 'f')
)
select 'missing after rollback' as problem, s.* from chunk4_backup.default_privileges s
where not exists (select 1 from current_defaults c where c.scope = s.scope and c.object_type = s.object_type
                  and c.grantee = s.grantee and c.privilege_type = s.privilege_type)
union all
select 'extra after rollback', c.* from current_defaults c
where not exists (select 1 from chunk4_backup.default_privileges s where s.scope = c.scope and s.object_type = c.object_type
                  and s.grantee = c.grantee and s.privilege_type = c.privilege_type);

-- R4. Row counts unchanged.
select (select count(*) from public.items) as items_rows,
       (select count(*) from public.sales) as sales_rows;
