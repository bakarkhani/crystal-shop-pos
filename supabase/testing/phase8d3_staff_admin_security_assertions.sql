\set ON_ERROR_STOP on
begin;

do $$
declare v_policy_count integer;
begin
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='staff' and c.relrowsecurity and not c.relforcerowsecurity
  ) then raise exception 'staff RLS must be enabled without FORCE RLS'; end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='is_owner' and p.prosecdef
      and pg_get_userbyid(p.proowner)='postgres'
  ) then raise exception 'is_owner must remain postgres-owned SECURITY DEFINER'; end if;
  select count(*) into v_policy_count from pg_policies
  where schemaname='public' and tablename='staff' and policyname='staff_select_self_or_owner'
    and cmd='SELECT' and 'authenticated'=any(roles);
  if v_policy_count <> 1 then raise exception 'staff self-or-owner SELECT policy missing'; end if;
  if not has_table_privilege('authenticated','public.staff','SELECT')
     or has_table_privilege('authenticated','public.staff','INSERT')
     or has_table_privilege('authenticated','public.staff','UPDATE')
     or has_table_privilege('authenticated','public.staff','DELETE')
     or has_table_privilege('authenticated','public.staff','TRUNCATE') then
    raise exception 'authenticated staff table ACL mismatch';
  end if;
  if has_table_privilege('anon','public.staff','SELECT')
     or has_table_privilege('anon','public.staff','INSERT')
     or has_table_privilege('anon','public.staff','UPDATE')
     or has_table_privilege('anon','public.staff','DELETE') then
    raise exception 'anonymous staff privilege detected';
  end if;
  if not has_function_privilege('authenticated','public.trusted_manage_staff(jsonb)','EXECUTE')
     or has_function_privilege('anon','public.trusted_manage_staff(jsonb)','EXECUTE') then
    raise exception 'trusted_manage_staff ACL mismatch';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', :'owner_id', true);
do $$ begin
  if (select count(*) from public.staff) <> 3 then raise exception 'owner cannot see all staff'; end if;
end $$;

select set_config('request.jwt.claim.sub', :'cashier_id', true);
do $$ begin
  if (select count(*) from public.staff) <> 1
     or not exists(select 1 from public.staff where user_id=auth.uid()) then
    raise exception 'cashier staff visibility is not self-only';
  end if;
  begin
    update public.staff set role='owner' where user_id=auth.uid();
    raise exception 'cashier direct escalation unexpectedly succeeded';
  exception when insufficient_privilege then null; end;
  begin
    perform public.trusted_manage_staff(jsonb_build_object(
      'operation_id',gen_random_uuid(),'user_id',auth.uid(),'display_name','Denied',
      'role','owner','active',true,'reason','negative authorization assertion'));
    raise exception 'cashier trusted escalation unexpectedly succeeded';
  exception when sqlstate '42501' then null; end;
end $$;

select set_config('request.jwt.claim.sub', :'inactive_id', true);
do $$ begin
  if (select count(*) from public.staff) <> 1
     or not exists(select 1 from public.staff where user_id=auth.uid() and not active) then
    raise exception 'inactive member cannot inspect own status';
  end if;
end $$;

select set_config('request.jwt.claim.sub', :'outsider_id', true);
do $$ begin
  if (select count(*) from public.staff) <> 0 then raise exception 'nonstaff row exposure detected'; end if;
end $$;

reset role;
set local role anon;
do $$ begin
  begin
    perform count(*) from public.staff;
    raise exception 'anonymous staff SELECT unexpectedly succeeded';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

rollback;
\echo 'PHASE 8D.3 STAFF ADMIN SECURITY: PASS'
