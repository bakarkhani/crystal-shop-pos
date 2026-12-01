-- =============================================================================
-- Crystal Shop POS · Chunk 4 · 00 CAPTURE BASELINE (READ-ONLY)
-- STATUS: PREPARED, NOT EXECUTED, NOT PARSER-CHECKED.
-- Revision 2 (independent audit, 2026-10-27): adds table types, owners, views,
-- anon-executable functions and triggers; fixes the label for global defaults.
--
-- Purpose: a HUMAN-READABLE record of the current state before Phase A, so you can
--   (a) see whether the project is empty or holds data,
--   (b) check for name collisions and unexpected policies, views or triggers, and
--   (c) compare against the state after any rollback.
--   Phase A also saves a machine-readable copy in chunk4_backup, used by the rollbacks.
--
-- This script only SELECTs. It makes no changes, and needs no tables to exist
-- (missing tables simply produce empty grids or NULL counts).
-- Run it in the SQL Editor of the project you're about to change (test first).
-- Save or copy every result grid. Output contains no passwords or keys, and Q7/Q9
-- show COUNTS only.
-- =============================================================================

-- Q1. Tables and views in the public schema.
select table_name, table_type
from information_schema.tables
where table_schema = 'public'
order by table_name;

-- Q2. Columns of items, sales and staff (staff should NOT exist before Phase A).
select table_name, ordinal_position, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name in ('items', 'sales', 'staff')
order by table_name, ordinal_position;

-- Q3. Owner and row-level security status. Phase A requires items/sales to be owned by the role
--     running it (normally postgres), and not to use FORCE ROW LEVEL SECURITY.
select c.relname as table_name, pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
order by 1;

-- Q4. All policies in the public schema. With the original supabase_schema.sql: exactly
--     "Allow all on items" and "Allow all on sales". Phase B refuses to run if any other policy exists on items/sales.
select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- Q5. Effective table privileges for anon and authenticated.
select t.tbl as table_name, r.role,
       has_table_privilege(r.role, t.tbl, 'SELECT') as can_select,
       has_table_privilege(r.role, t.tbl, 'INSERT') as can_insert,
       has_table_privilege(r.role, t.tbl, 'UPDATE') as can_update,
       has_table_privilege(r.role, t.tbl, 'DELETE') as can_delete,
       has_table_privilege(r.role, t.tbl, 'TRUNCATE') as can_truncate
from (select format('public.%I', table_name) as tbl
      from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE') t
cross join (values ('anon'), ('authenticated')) r(role)
order by 1, 2;

-- Q6. Default privileges (affect objects created LATER). Phase A changes the postgres rows
--     for schema public, and the postgres GLOBAL function row.
select pg_get_userbyid(d.defaclrole) as owner_role,
       case when d.defaclnamespace = 0 then '(global)' else d.defaclnamespace::regnamespace::text end as scope,
       case d.defaclobjtype when 'r' then 'tables' when 'S' then 'sequences'
                            when 'f' then 'functions' when 'T' then 'types' when 'n' then 'schemas'
                            else d.defaclobjtype::text end as object_type,
       d.defaclacl::text as acl
from pg_default_acl d
order by 1, 2, 3;

-- Q7. Row counts only (no contents). Tells you whether the project holds data.
--     If a table doesn't exist, its count is shown as NULL.
select 'items' as table_name,
       case when to_regclass('public.items') is null then null
            else (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.items', false, true, '')))[1]::text::bigint end as row_count
union all
select 'sales',
       case when to_regclass('public.sales') is null then null
            else (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.sales', false, true, '')))[1]::text::bigint end
union all
select 'staff',
       case when to_regclass('public.staff') is null then null
            else (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.staff', false, true, '')))[1]::text::bigint end;

-- Q8. Name-collision check. Phase A aborts if any of these exist before its first run.
select n.nspname as schema, p.proname as function_name, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('is_active_staff', 'is_owner', 'require_staff', 'set_staff_member',
                    'staff_keep_active_owner', 'staff_block_truncate', 'get_public_price_list',
                    'items_block_id_change')
order by 2;

-- Q9. Number of Auth users (count only, no emails). Phase B needs at least 3 confirmed users with staff rows.
select count(*) as auth_user_count from auth.users;

-- Q10. Views / materialized views in public. Expected: none. Phase B refuses to run if any exist.
select c.relname as view_name, c.relkind, pg_get_userbyid(c.relowner) as owner
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('v', 'm')
order by 1;

-- Q11. Existing functions in public that anon can execute. Expected: none before Phase A.
--      Review any SECURITY DEFINER function listed: it could expose items or sales.
select p.proname as function_name, pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer, pg_get_userbyid(p.proowner) as owner
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')
order by 1;

-- Q12. Existing (non-internal) triggers on items/sales. Expected: none.
select c.relname as table_name, t.tgname as trigger_name
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('items', 'sales') and not t.tgisinternal
order by 1, 2;
