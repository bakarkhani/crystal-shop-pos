-- Add the authorized opener display name without changing the existing read/write contracts.
begin;

do $$
begin
  if to_regprocedure('public.get_current_register()') is null
     or to_regclass('public.register_sessions') is null
     or to_regclass('public.staff') is null then
    raise exception 'current register opener projection prerequisites are missing';
  end if;
end $$;

create or replace function public.get_current_register_projection()
returns jsonb
language plpgsql stable security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_result jsonb;
  v_session_id uuid;
  v_opened_by_name text;
begin
  v_result := public.get_current_register();
  if v_result->'session' is null or v_result->'session' = 'null'::jsonb then
    return v_result;
  end if;

  v_session_id := (v_result#>>'{session,id}')::uuid;
  select s.display_name into v_opened_by_name
  from public.register_sessions rs
  join public.staff s on s.user_id = rs.opened_by
  where rs.id = v_session_id;

  return jsonb_set(
    v_result,
    '{session,opened_by_name}',
    coalesce(to_jsonb(v_opened_by_name), 'null'::jsonb),
    true
  );
end $$;

revoke all on function public.get_current_register_projection() from public, anon, authenticated, service_role;
grant execute on function public.get_current_register_projection() to authenticated;
comment on function public.get_current_register_projection() is
  'Extends the owner/cashier-safe current register read with the opener display name; authorization and financial projections remain delegated to get_current_register().';

commit;
