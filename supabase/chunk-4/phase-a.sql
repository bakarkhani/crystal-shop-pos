-- =============================================================================
-- Crystal Shop POS · Chunk 4 · PHASE A: additive security foundation
-- STATUS: PREPARED, NOT EXECUTED, NOT PARSER-CHECKED. Must be reviewed before use.
-- Revision 2 (independent audit, 2026-10-27): baseline capture, compatibility
-- checks, concurrency-safe last-owner guard, TRUNCATE guard.
--
-- Where:  run in the Supabase TEST project FIRST (approved decision D9),
--         via Dashboard → SQL Editor, as the default `postgres` role.
--         Production only after the test checks pass (see README.md).
-- Before: run 00-capture-baseline.sql and save its output (human-readable record).
-- Safety: the whole script runs in ONE transaction. Any error rolls back everything.
--         Re-runnable. It aborts if it finds an incompatible existing schema instead
--         of silently skipping. It drops nothing that holds data and changes no
--         existing business rows.
--
-- WHAT PHASE A DOES
--   A0. Compatibility checks (abort on anything unexpected), then saves a MACHINE-
--       READABLE BASELINE of the items/sales privileges, the items/sales policies and
--       postgres's default privileges into the private schema chunk4_backup, ONCE.
--       The rollback scripts restore from this capture instead of assuming defaults.
--   A1. Hardens DEFAULT privileges for objects created LATER by `postgres`:
--       new tables, sequences and functions in `public` are no longer auto-granted
--       to anon / authenticated, and new functions in ANY schema are no longer
--       executable by PUBLIC (that default is global in Postgres). Existing objects
--       (items, sales) are NOT affected by this.
--   A2. Adds two non-destructive columns:
--         items.active      boolean not null default true   (soft delete, used in Phase B)
--         sales.created_by  uuid default auth.uid()         (who uploaded the sale)
--       Existing rows get active = true and created_by = NULL. No data is rewritten.
--   A3. Creates public.staff (Auth user id, display name, role owner|staff, active),
--       with RLS. Signed-in users read only their own row; the owner reads all rows.
--       anon has no access.
--   A4. Creates role helpers: is_active_staff(), is_owner(), require_staff().
--   A5. Creates owner-only staff management, set_staff_member(), plus guards that
--       block any change leaving ZERO active owners (concurrency-safe) and block
--       TRUNCATE of staff.
--   A6. Creates the public price list, get_public_price_list(). It returns ONLY
--       name, brand, category, size, note and price of active products: no ids,
--       stock, costs or profit.
--
-- WHAT PHASE A DELIBERATELY DOES NOT DO (transitional state)
--   * The legacy policies "Allow all on items" and "Allow all on sales" REMAIN.
--   * anon and authenticated KEEP their existing privileges on items and sales.
--   => After Phase A, anyone holding the public key can still read, insert,
--      update and delete items and sales (and set any created_by value), EXACTLY
--      AS TODAY. No access is lost.
--   Why: devices still running the OLD app upload sales with the anon key.
--   Removing that access before every device has switched to the new app and
--   finished syncing could strand unsynced sales. Phase B removes it, under
--   strict preconditions. Keep the Phase A → Phase B window as short as practical.
--   * Adding restrictive policies now wouldn't help. Postgres ORs permissive
--     policies together, so the open legacy policies would still allow everything.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- A0a. Compatibility checks. Abort, changing nothing, on anything unexpected.
-- -----------------------------------------------------------------------------
do $$
declare
  v_rerun boolean := to_regclass('chunk4_backup.capture_info') is not null;
  v_missing text;
begin
  -- The baseline tables must exist. This script never creates them.
  if to_regclass('public.items') is null or to_regclass('public.sales') is null then
    raise exception 'Phase A precondition failed: public.items and public.sales must already exist. Nothing was changed.';
  end if;

  -- The columns that Phase B's grants and the app rely on must exist.
  select string_agg(req.tbl || '.' || req.col, ', ') into v_missing
  from (values ('items','id'), ('items','name'), ('items','brand'), ('items','category'), ('items','size'),
               ('items','price'), ('items','note'), ('items','updated_at'),
               ('sales','id'), ('sales','date_iso'), ('sales','lines'), ('sales','total'),
               ('sales','amount_received'), ('sales','change'), ('sales','created_at')) req(tbl, col)
  where not exists (select 1 from information_schema.columns c
                    where c.table_schema = 'public' and c.table_name = req.tbl and c.column_name = req.col);
  if v_missing is not null then
    raise exception 'Phase A precondition failed: expected columns missing: %. Nothing was changed.', v_missing;
  end if;

  -- The tables must be owned by the role running this script. Security-definer functions
  -- owned by it then read them as table owner. RLS must not be FORCEd.
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relname in ('items', 'sales')
               and (c.relowner <> current_user::text::regrole::oid or c.relforcerowsecurity)) then
    raise exception 'Phase A precondition failed: items/sales must be owned by % and must not use FORCE ROW LEVEL SECURITY. Nothing was changed.', current_user;
  end if;

  -- Pre-existing objects with Chunk 4 names are accepted only if an earlier Phase A run created them.
  if not v_rerun then
    if to_regclass('public.staff') is not null then
      raise exception 'Phase A precondition failed: public.staff already exists but was not created by Chunk 4. Review it first. Nothing was changed.';
    end if;
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'items' and column_name = 'active')
       or exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'sales' and column_name = 'created_by') then
      raise exception 'Phase A precondition failed: items.active or sales.created_by already exists but was not created by Chunk 4. Nothing was changed.';
    end if;
    if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public'
                 and p.proname in ('is_active_staff', 'is_owner', 'require_staff', 'set_staff_member',
                                   'staff_keep_active_owner', 'staff_block_truncate',
                                   'get_public_price_list', 'items_block_id_change')) then
      raise exception 'Phase A precondition failed: a function with a Chunk 4 name already exists (see baseline Q8). Nothing was changed.';
    end if;
  else
    -- Re-run: the existing objects must still have the expected shape.
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'items' and column_name = 'active' and data_type <> 'boolean')
       or exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'sales' and column_name = 'created_by' and data_type <> 'uuid') then
      raise exception 'Phase A precondition failed: items.active / sales.created_by have unexpected types. Nothing was changed.';
    end if;
    if to_regclass('public.staff') is not null and (
         select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'staff'
           and (column_name::text, data_type::text) in (('user_id','uuid'), ('display_name','text'), ('role','text'),
                                            ('active','boolean'), ('created_at','timestamp with time zone'),
                                            ('updated_at','timestamp with time zone'))) <> 6 then
      raise exception 'Phase A precondition failed: public.staff has an unexpected shape. Nothing was changed.';
    end if;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- A0b. Machine-readable baseline (captured ONCE; later runs never overwrite it)
--      Schema chunk4_backup isn't in the Data API by default and gets no grants.
-- -----------------------------------------------------------------------------
create schema if not exists chunk4_backup;
revoke all on schema chunk4_backup from public, anon, authenticated;

create table if not exists chunk4_backup.capture_info (
  singleton                    boolean primary key default true check (singleton),
  captured_at                  timestamptz not null default now(),
  captured_by                  text not null default current_user,
  global_function_acl_present  boolean not null    -- did postgres have a GLOBAL default ACL for functions?
);
create table if not exists chunk4_backup.table_privileges (
  table_name     text not null,
  grantee        text not null,      -- 'PUBLIC', 'anon' or 'authenticated'
  privilege_type text not null,
  primary key (table_name, grantee, privilege_type)
);
create table if not exists chunk4_backup.policies (
  table_name  text not null,
  policy_name text not null,
  permissive  text not null,         -- PERMISSIVE / RESTRICTIVE
  roles       text[] not null,
  cmd         text not null,         -- ALL / SELECT / INSERT / UPDATE / DELETE
  qual        text,
  with_check  text,
  primary key (table_name, policy_name)
);
create table if not exists chunk4_backup.default_privileges (
  scope          text not null,      -- 'public' (schema) or 'global'
  object_type    text not null,      -- r = tables, S = sequences, f = functions
  grantee        text not null,
  privilege_type text not null,
  primary key (scope, object_type, grantee, privilege_type)
);
revoke all on all tables in schema chunk4_backup from public, anon, authenticated;

do $$
begin
  if exists (select 1 from chunk4_backup.capture_info) then
    return;   -- already captured by an earlier run. Never overwrite the original baseline.
  end if;

  insert into chunk4_backup.table_privileges (table_name, grantee, privilege_type)
  select distinct c.relname,
         case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
         a.privilege_type
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
  where n.nspname = 'public' and c.relname in ('items', 'sales')
    and (a.grantee = 0 or a.grantee in ('anon'::regrole, 'authenticated'::regrole));

  insert into chunk4_backup.policies (table_name, policy_name, permissive, roles, cmd, qual, with_check)
  select p.tablename, p.policyname, p.permissive, p.roles::text[], p.cmd, p.qual, p.with_check
  from pg_policies p
  where p.schemaname = 'public' and p.tablename in ('items', 'sales');

  insert into chunk4_backup.default_privileges (scope, object_type, grantee, privilege_type)
  select distinct case when d.defaclnamespace = 0 then 'global' else 'public' end,
         d.defaclobjtype::text,
         case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
         a.privilege_type
  from pg_default_acl d
  cross join lateral aclexplode(d.defaclacl) a
  where d.defaclrole = 'postgres'::regrole
    and (d.defaclnamespace = 0 or d.defaclnamespace = 'public'::regnamespace)
    and d.defaclobjtype in ('r', 'S', 'f');

  insert into chunk4_backup.capture_info (global_function_acl_present)
  values (exists (select 1 from pg_default_acl d
                  where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f'));
end $$;

-- -----------------------------------------------------------------------------
-- A1. Default privileges for FUTURE objects created by postgres
-- -----------------------------------------------------------------------------
-- Supabase grants anon/authenticated per schema, so per-schema revokes undo them:
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
-- Postgres's built-in "PUBLIC may EXECUTE new functions" default is GLOBAL. A per-schema
-- revoke can't remove it, so this one is global: it applies to functions that postgres
-- creates later in ANY schema, including functions created by a future CREATE EXTENSION
-- run as postgres. Every Chunk 4 function grants EXECUTE explicitly where needed.
alter default privileges for role postgres revoke execute on functions from public;

-- -----------------------------------------------------------------------------
-- A2. Additive columns (no rewrite of existing values)
-- -----------------------------------------------------------------------------
alter table public.items add column if not exists active boolean not null default true;
alter table public.sales add column if not exists created_by uuid default auth.uid();

comment on column public.items.active is
  'Chunk 4: false = archived product (soft delete). Products are never hard-deleted after Phase B.';
comment on column public.sales.created_by is
  'Chunk 4: Auth user id of the signed-in staff member who uploaded the sale (NULL for legacy anon uploads).';

-- -----------------------------------------------------------------------------
-- A3. Staff table
-- -----------------------------------------------------------------------------
create table if not exists public.staff (
  user_id      uuid primary key references auth.users (id) on delete restrict,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  role         text not null check (role in ('owner', 'staff')),
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.staff is
  'Chunk 4: shop accounts and roles. Deactivate (active = false) instead of deleting. Deleting the Auth user is blocked while a staff row exists (on delete restrict).';

alter table public.staff enable row level security;
revoke all on table public.staff from public, anon, authenticated;
grant select on table public.staff to authenticated;   -- rows filtered by the policy below. No write grants.

-- -----------------------------------------------------------------------------
-- A4. Role helpers (security definer, owned by postgres, fixed empty search_path,
--     every object schema-qualified; pg_catalog is always searched first)
-- -----------------------------------------------------------------------------
create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = auth.uid() and s.active
  );
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = auth.uid() and s.active and s.role = 'owner'
  );
$$;

-- Used INSIDE future security-definer functions (stock, sales). Not callable by clients.
create or replace function public.require_staff(p_owner_only boolean default false)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1 from public.staff s
    where s.user_id = v_uid
      and s.active
      and (not coalesce(p_owner_only, false) or s.role = 'owner')
  ) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

-- CREATE OR REPLACE keeps existing ACLs, so privileges are always reset explicitly:
revoke all on function public.is_active_staff() from public, anon, authenticated;
revoke all on function public.is_owner() from public, anon, authenticated;
revoke all on function public.require_staff(boolean) from public, anon, authenticated;
-- RLS policies call these two as the signed-in user, so `authenticated` needs EXECUTE.
-- They only reveal a true/false fact about the caller.
grant execute on function public.is_active_staff() to authenticated;
grant execute on function public.is_owner() to authenticated;

drop policy if exists staff_select_self_or_owner on public.staff;
create policy staff_select_self_or_owner on public.staff
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_owner()));

-- -----------------------------------------------------------------------------
-- A5. Owner-only staff management + "last active owner" guards
-- -----------------------------------------------------------------------------
create or replace function public.set_staff_member(
  p_user_id      uuid,
  p_display_name text,
  p_role         text,
  p_active       boolean
)
returns public.staff
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.staff;
begin
  perform public.require_staff(true);   -- active owner only; raises not_authorized (42501)

  if p_user_id is null then
    raise exception 'unknown_user' using errcode = '22023';
  end if;
  if p_role is null or p_role not in ('owner', 'staff') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  if p_active is null then
    raise exception 'invalid_active' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'unknown_user' using errcode = '22023';
  end if;

  insert into public.staff as s (user_id, display_name, role, active)
  values (p_user_id, btrim(p_display_name), p_role, p_active)
  on conflict (user_id) do update
    set display_name = excluded.display_name,
        role         = excluded.role,
        active       = excluded.active,
        updated_at   = now()
  returning s.* into v_row;

  return v_row;
end;
$$;

revoke all on function public.set_staff_member(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.set_staff_member(uuid, text, text, boolean) to authenticated;  -- owner check is inside

-- After any UPDATE/DELETE statement on staff (including the UPDATE part of an upsert),
-- at least one active owner must remain.
-- Concurrency: a transaction-scoped advisory lock serializes the check. Under READ
-- COMMITTED (the PostgREST/Supabase default), the check query then sees any concurrent
-- owner change that committed first, so two simultaneous demotions of DIFFERENT owners
-- can't both pass. Under REPEATABLE READ/SERIALIZABLE the snapshot is older; such a
-- transaction would need to retry. Not used by this app.
-- Bootstrap note: insert the owner row FIRST (see README). Inserts don't fire this check.
create or replace function public.staff_keep_active_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('crystal_shop_pos.staff_owner_guard'));
  if not exists (select 1 from public.staff s where s.role = 'owner' and s.active) then
    raise exception 'last_active_owner: at least one active owner must remain' using errcode = 'P0001';
  end if;
  return null;
end;
$$;

-- TRUNCATE skips UPDATE/DELETE triggers, so it's blocked explicitly.
create or replace function public.staff_block_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'last_active_owner: truncating staff is not allowed. Deactivate accounts instead' using errcode = 'P0001';
end;
$$;

revoke all on function public.staff_keep_active_owner() from public, anon, authenticated;
revoke all on function public.staff_block_truncate() from public, anon, authenticated;

drop trigger if exists staff_keep_active_owner on public.staff;
create trigger staff_keep_active_owner
  after update or delete on public.staff
  for each statement
  execute function public.staff_keep_active_owner();

drop trigger if exists staff_block_truncate on public.staff;
create trigger staff_block_truncate
  before truncate on public.staff
  for each statement
  execute function public.staff_block_truncate();

-- -----------------------------------------------------------------------------
-- A6. Public price list: approved fields only (approved decision D5)
-- -----------------------------------------------------------------------------
create or replace function public.get_public_price_list()
returns table (name text, brand text, category text, size text, note text, price numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select i.name, i.brand, i.category, i.size, i.note, i.price
  from public.items i
  where i.active
  order by i.category nulls last, i.name, i.size nulls first;
$$;

comment on function public.get_public_price_list() is
  'Chunk 4: the ONLY public (anon) data interface. Returns name, brand, category, size, note and price of active products. Never stock, cost or profit.';

revoke all on function public.get_public_price_list() from public, anon, authenticated;
grant execute on function public.get_public_price_list() to anon, authenticated;

commit;

-- =============================================================================
-- VERIFICATION (read-only). Run after the COMMIT above and save the results.
-- =============================================================================

-- V0. Baseline capture present. Expected: 1 row, plus non-zero counts if items/sales had grants/policies.
select ci.captured_at, ci.captured_by, ci.global_function_acl_present,
       (select count(*) from chunk4_backup.table_privileges) as saved_table_privileges,
       (select count(*) from chunk4_backup.policies) as saved_policies,
       (select count(*) from chunk4_backup.default_privileges) as saved_default_privileges
from chunk4_backup.capture_info ci;

-- V1. Policies. Expected: both legacy "Allow all" policies STILL present, plus staff_select_self_or_owner.
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public' and tablename in ('items', 'sales', 'staff')
order by tablename, policyname;

-- V2. Table privileges. Expected: items/sales unchanged from the baseline (transitional);
--     staff: anon = all false, authenticated = select only.
select t.tbl as table_name, r.role,
       has_table_privilege(r.role, t.tbl, 'SELECT') as can_select,
       has_table_privilege(r.role, t.tbl, 'INSERT') as can_insert,
       has_table_privilege(r.role, t.tbl, 'UPDATE') as can_update,
       has_table_privilege(r.role, t.tbl, 'DELETE') as can_delete,
       has_table_privilege(r.role, t.tbl, 'TRUNCATE') as can_truncate
from (values ('public.items'), ('public.sales'), ('public.staff')) t(tbl)
cross join (values ('anon'), ('authenticated')) r(role)
order by 1, 2;

-- V3. Function security and EXECUTE privileges. Expected:
--     security_definer = true for all except the two trigger functions; settings = {search_path=""};
--     anon may execute ONLY get_public_price_list;
--     authenticated may execute is_active_staff, is_owner, set_staff_member, get_public_price_list;
--     owner = postgres.
select p.proname as function_name,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer,
       p.proconfig as settings,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('is_active_staff', 'is_owner', 'require_staff', 'set_staff_member',
                    'staff_keep_active_owner', 'staff_block_truncate', 'get_public_price_list')
order by 1;

-- V4. New columns present. Expected: items.active (boolean, NO, true) and sales.created_by (uuid, YES, auth.uid()).
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and ((table_name = 'items' and column_name = 'active') or (table_name = 'sales' and column_name = 'created_by'));

-- V5. Row counts unchanged. Compare with 00-capture-baseline.sql Q7 (staff is new, so 0).
select (select count(*) from public.items) as items_rows,
       (select count(*) from public.sales) as sales_rows,
       (select count(*) from public.staff) as staff_rows;

-- V6. The backup schema is private. Expected: all false.
select has_schema_privilege('anon', 'chunk4_backup', 'USAGE') as anon_usage,
       has_schema_privilege('authenticated', 'chunk4_backup', 'USAGE') as authenticated_usage;
