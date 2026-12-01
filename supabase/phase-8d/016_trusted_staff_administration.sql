-- Phase 8D.3: audited, idempotent owner-only staff membership administration.
-- PREPARED ONLY. Apply after 015 to an explicitly approved isolated target.
-- Auth identity creation remains a separate GoTrue administrative operation.
begin;

do $$
begin
  if to_regclass('public.staff') is null
     or to_regclass('public.operation_idempotency') is null
     or to_regclass('public.audit_events') is null
     or to_regclass('auth.users') is null then
    raise exception 'Phase 8D.3 staff administration prerequisites are missing';
  end if;
end $$;

-- Direct table writes remain unavailable. All changes pass through the trusted RPC.
revoke insert, update, delete, truncate on public.staff from public, anon, authenticated;
grant select on public.staff to authenticated;

drop policy if exists staff_select_self_or_owner on public.staff;
create policy staff_select_self_or_owner on public.staff
for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_owner()));

create or replace function public.staff_keep_active_owner()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('crystal-shop-pos:staff-owner-guard', 0));
  if not exists (select 1 from public.staff s where s.role = 'owner' and s.active) then
    raise exception 'last active owner must remain' using errcode = '23514';
  end if;
  return null;
end $$;

create or replace function public.staff_block_truncate()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception 'staff history cannot be truncated' using errcode = '42501';
end $$;

revoke all on function public.staff_keep_active_owner() from public, anon, authenticated;
revoke all on function public.staff_block_truncate() from public, anon, authenticated;

drop trigger if exists staff_keep_active_owner on public.staff;
create trigger staff_keep_active_owner
after update or delete on public.staff
for each statement execute function public.staff_keep_active_owner();

drop trigger if exists staff_block_truncate on public.staff;
create trigger staff_block_truncate
before truncate on public.staff
for each statement execute function public.staff_block_truncate();

create or replace function public.trusted_manage_staff(p_request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := public.trusted_require_owner();
  v_operation uuid := nullif(p_request->>'operation_id', '')::uuid;
  v_target uuid := nullif(p_request->>'user_id', '')::uuid;
  v_name text := nullif(pg_catalog.btrim(p_request->>'display_name'), '');
  v_role text := p_request->>'role';
  v_active boolean;
  v_reason text := nullif(pg_catalog.btrim(p_request->>'reason'), '');
  v_reserved record;
  v_previous public.staff%rowtype;
  v_existing boolean := false;
  v_result jsonb;
begin
  if p_request is null or jsonb_typeof(p_request) <> 'object'
     or v_operation is null or v_target is null or v_name is null
     or pg_catalog.char_length(v_name) > 80
     or v_role not in ('owner', 'staff')
     or not (p_request ? 'active') or jsonb_typeof(p_request->'active') <> 'boolean'
     or v_reason is null or pg_catalog.char_length(v_reason) > 240 then
    raise exception 'invalid staff administration request' using errcode = '22023';
  end if;
  v_active := (p_request->>'active')::boolean;

  select * into v_reserved
  from public.trusted_reserve_operation(v_operation, 'staff.manage', md5(p_request::text));
  if v_reserved.already_completed then return v_reserved.stored_result; end if;

  perform public.trusted_lock_entities(array['staff-owner-guard', 'staff:' || v_target::text]);
  if not exists (select 1 from auth.users u where u.id = v_target) then
    raise exception 'Auth identity does not exist' using errcode = '22023';
  end if;

  select * into v_previous from public.staff s where s.user_id = v_target for update;
  v_existing := found;
  if v_existing and v_previous.role = 'owner' and v_previous.active
     and (v_role <> 'owner' or not v_active)
     and not exists (
       select 1 from public.staff s
       where s.user_id <> v_target and s.role = 'owner' and s.active
     ) then
    raise exception 'last active owner must remain' using errcode = '23514';
  end if;

  v_result := jsonb_build_object(
    'user_id', v_target, 'display_name', v_name, 'role', v_role,
    'active', v_active, 'updated', v_existing
  );

  -- Record and complete while the actor is still active. If the following
  -- upsert or owner guard fails, PostgreSQL rolls all three effects back.
  perform public.trusted_record_audit(
    v_operation, 'staff_membership_changed', 'staff', v_target::text,
    jsonb_build_object(
      'previous_role', case when v_existing then v_previous.role else null end,
      'previous_active', case when v_existing then v_previous.active else null end,
      'new_role', v_role, 'new_active', v_active, 'reason', v_reason
    )
  );
  perform public.trusted_complete_operation(v_operation, v_result, 'staff', v_target::text);

  insert into public.staff as s(user_id, display_name, role, active)
  values(v_target, v_name, v_role, v_active)
  on conflict(user_id) do update
  set display_name = excluded.display_name,
      role = excluded.role,
      active = excluded.active,
      updated_at = clock_timestamp();

  return v_result;
end $$;

revoke all on function public.trusted_manage_staff(jsonb) from public, anon;
grant execute on function public.trusted_manage_staff(jsonb) to authenticated;

-- Remove the legacy unaudited mutation surface if an earlier installation has it.
do $$
begin
  if to_regprocedure('public.set_staff_member(uuid,text,text,boolean)') is not null then
    revoke all on function public.set_staff_member(uuid,text,text,boolean) from public, anon, authenticated;
  end if;
end $$;

comment on function public.trusted_manage_staff(jsonb) is
  'Owner-only, actor-bound and idempotent staff membership mutation. Auth identity creation is intentionally out of scope.';

commit;
