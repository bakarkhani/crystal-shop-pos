-- =============================================================================
-- Crystal Shop POS · Chunk 4 · PHASE B: final lockdown
-- STATUS: PREPARED, NOT EXECUTED, NOT PARSER-CHECKED. Must be reviewed before use.
-- Revision 2 (independent audit, 2026-10-27): role-specific account checks,
-- Auth-account usability checks, baseline-capture check.
--
-- Where:  TEST project first, then production ONLY after every manual
--         precondition in README.md (section "Phase B preconditions") is met.
-- Safety: one transaction. The built-in checks abort, changing nothing, unless:
--           Phase A is applied and its baseline capture exists;
--           at least 1 active OWNER and at least 2 active STAFF (role 'staff') exist;
--           every active staff row belongs to an Auth user that is email-confirmed
--           and not banned.
--         Re-runnable. Deletes no rows and drops no tables or columns.
--
-- MANUAL PRECONDITIONS. The script CANNOT check these, so confirm them yourself:
--   [ ] The new app (Supabase Auth + sync containment) is deployed and verified.
--   [ ] All three people have signed in successfully with the new app.
--   [ ] Every device runs the new app, and has shown "all synced" (or its pending
--       sales are exported and safely recovered).
--   [ ] A verified export of items and sales exists (production).
--   After Phase B, OLD app versions can no longer upload anything. Their
--   unsynced sales would stay on the device, not lost, but stuck until the
--   device runs the new app.
--
-- WHAT PHASE B DOES
--   B1. Drops the legacy open policies "Allow all on items" / "Allow all on sales".
--   B2. Revokes ALL privileges on items and sales from PUBLIC, anon and authenticated.
--       Revoking table privileges also revokes the column privileges. It then grants
--       back ONLY:
--         authenticated: SELECT on items and sales;
--                        INSERT on items (listed columns) and UPDATE on items
--                        (listed columns), effective only for the OWNER, via RLS;
--                        INSERT on sales (listed columns; NOT created_by/created_at).
--         No UPDATE or DELETE on sales for anyone. No DELETE or TRUNCATE on items
--         or sales for anyone (soft delete via items.active only).
--   B3. Adds role-based RLS policies:
--         items: SELECT = active staff; INSERT/UPDATE = active owner.
--         sales: SELECT = active staff; INSERT = active staff, with created_by = caller.
--   B4. Adds a trigger making items.id immutable. UPDATE on id is granted only
--       because the app's owner upsert may name it in its SET list; the trigger
--       blocks real changes.
--   anon keeps ONLY get_public_price_list() (granted in Phase A).
--   service_role and postgres are untouched. Both bypass RLS and are dashboard/
--   server-only. Neither must ever be used in browser code.
--   Known, accepted until Chunk 9: active staff can insert sales with any amounts
--   and lines (the values come from the device). Integrity of sale contents arrives
--   with server-side sale functions.
-- =============================================================================

begin;

-- Built-in preconditions (abort without changes if any fails)
do $$
begin
  if to_regclass('public.staff') is null
     or to_regprocedure('public.is_active_staff()') is null
     or to_regprocedure('public.is_owner()') is null
     or to_regprocedure('public.get_public_price_list()') is null
     or to_regclass('chunk4_backup.capture_info') is null then
    raise exception 'Phase B precondition failed: Phase A (with its baseline capture) is not applied. Nothing was changed.';
  end if;
  if not exists (select 1 from chunk4_backup.capture_info) then
    raise exception 'Phase B precondition failed: the Phase A baseline capture is empty, so a rollback could not restore it. Nothing was changed.';
  end if;
  if (select count(*) from public.staff s where s.active and s.role = 'owner') < 1 then
    raise exception 'Phase B precondition failed: no active owner. Nothing was changed.';
  end if;
  if (select count(*) from public.staff s where s.active and s.role = 'staff') < 2 then
    raise exception 'Phase B precondition failed: fewer than 2 active accounts with role staff. Nothing was changed.';
  end if;
  if exists (select 1 from public.staff s
             join auth.users u on u.id = s.user_id
             where s.active
               and (u.email_confirmed_at is null
                    or (u.banned_until is not null and u.banned_until > now()))) then
    raise exception 'Phase B precondition failed: an active staff row belongs to an unconfirmed or banned Auth user. Nothing was changed.';
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'items' and column_name = 'active')
     or not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'sales' and column_name = 'created_by') then
    raise exception 'Phase B precondition failed: Phase A columns missing. Nothing was changed.';
  end if;
  -- Any OTHER policy on items/sales would still apply after the lockdown (permissive policies are ORed),
  -- so they must be reviewed and removed or approved first.
  if exists (select 1 from pg_policies p
             where p.schemaname = 'public' and p.tablename in ('items', 'sales')
               and p.policyname not in ('Allow all on items', 'Allow all on sales',
                                        'items_select_active_staff', 'items_insert_owner', 'items_update_owner',
                                        'sales_select_active_staff', 'sales_insert_active_staff')) then
    raise exception 'Phase B precondition failed: unexpected policies exist on items/sales (see baseline Q4). Review them first. Nothing was changed.';
  end if;
  -- Views over items/sales readable by anon or authenticated would bypass the table lockdown.
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind in ('v', 'm')) then
    raise exception 'Phase B precondition failed: views exist in schema public (see baseline Q10). Review them first. Nothing was changed.';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- B1. Remove legacy open policies
-- -----------------------------------------------------------------------------
drop policy if exists "Allow all on items" on public.items;
drop policy if exists "Allow all on sales" on public.sales;

alter table public.items enable row level security;
alter table public.sales enable row level security;

-- -----------------------------------------------------------------------------
-- B2. Least-privilege grants
-- -----------------------------------------------------------------------------
revoke all on table public.items from public, anon, authenticated;
revoke all on table public.sales from public, anon, authenticated;

grant select on table public.items to authenticated;
grant insert (id, name, brand, category, size, price, note, updated_at, active)
  on table public.items to authenticated;
grant update (id, name, brand, category, size, price, note, updated_at, active)
  on table public.items to authenticated;

grant select on table public.sales to authenticated;
grant insert (id, date_iso, lines, total, amount_received, change)
  on table public.sales to authenticated;
-- Intentionally NOT granted: UPDATE/DELETE on sales; DELETE/TRUNCATE on items or sales;
-- anything to anon or PUBLIC.

-- -----------------------------------------------------------------------------
-- B3. Role-based policies
-- -----------------------------------------------------------------------------
drop policy if exists items_select_active_staff on public.items;
create policy items_select_active_staff on public.items
  for select to authenticated
  using ((select public.is_active_staff()));

drop policy if exists items_insert_owner on public.items;
create policy items_insert_owner on public.items
  for insert to authenticated
  with check ((select public.is_owner()));

drop policy if exists items_update_owner on public.items;
create policy items_update_owner on public.items
  for update to authenticated
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

drop policy if exists sales_select_active_staff on public.sales;
create policy sales_select_active_staff on public.sales
  for select to authenticated
  using ((select public.is_active_staff()));

drop policy if exists sales_insert_active_staff on public.sales;
create policy sales_insert_active_staff on public.sales
  for insert to authenticated
  with check ((select public.is_active_staff()) and created_by = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- B4. Product ids are immutable (ids are the stable identity, R12)
-- -----------------------------------------------------------------------------
create or replace function public.items_block_id_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'item_id_immutable: product ids cannot be changed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.items_block_id_change() from public, anon, authenticated;

drop trigger if exists items_block_id_change on public.items;
create trigger items_block_id_change
  before update on public.items
  for each row
  execute function public.items_block_id_change();

commit;

-- =============================================================================
-- VERIFICATION (read-only). Run after the COMMIT above and save the results.
-- =============================================================================

-- V1. Policies. Expected: NO "Allow all" policies; the 5 new policies plus staff_select_self_or_owner.
--     Any OTHER policy on items/sales came from the baseline and must be reviewed: it would still apply.
select tablename, policyname, permissive, roles, cmd
from pg_policies
where schemaname = 'public' and tablename in ('items', 'sales', 'staff')
order by tablename, policyname;

-- V2. Table privileges. Expected:
--   anon:          all false on items, sales and staff
--   authenticated: items select/insert/update true, delete/truncate false;
--                  sales select/insert true, update/delete/truncate false; staff select only
select t.tbl as table_name, r.role,
       has_table_privilege(r.role, t.tbl, 'SELECT') as can_select,
       has_table_privilege(r.role, t.tbl, 'INSERT') as can_insert,
       has_table_privilege(r.role, t.tbl, 'UPDATE') as can_update,
       has_table_privilege(r.role, t.tbl, 'DELETE') as can_delete,
       has_table_privilege(r.role, t.tbl, 'TRUNCATE') as can_truncate
from (values ('public.items'), ('public.sales'), ('public.staff')) t(tbl)
cross join (values ('anon'), ('authenticated')) r(role)
order by 1, 2;

-- V3. Sales column insert privileges. Expected: created_by and created_at = false.
select column_name,
       has_column_privilege('authenticated', 'public.sales', column_name::text, 'INSERT') as authenticated_can_insert
from information_schema.columns
where table_schema = 'public' and table_name = 'sales'
order by ordinal_position;

-- V4. Functions in schema public callable by anon. Expected: only get_public_price_list.
--     Any other name was created before Chunk 4 (default PUBLIC execute). Review it before production.
select p.proname as function_name, p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')
order by 1;

-- V5. Views in schema public readable by anon. Expected: none. A view over items/sales would bypass this lockdown.
select c.relname as view_name
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('v', 'm')
  and has_table_privilege('anon', c.oid, 'SELECT')
order by 1;

-- V6. Row counts unchanged.
select (select count(*) from public.items) as items_rows,
       (select count(*) from public.sales) as sales_rows,
       (select count(*) from public.staff) as staff_rows;
