-- Phase 8D.3: register-close retry result and dedicated audit event.
-- PREPARED ONLY. Apply after 016 to an explicitly approved isolated target.
begin;

do $$
begin
  if to_regprocedure('public.trusted_manage_staff(jsonb)') is null
     or to_regprocedure('public.trusted_reserve_operation(uuid,text,text)') is null
     or to_regprocedure('public.trusted_complete_operation(uuid,jsonb,text,text)') is null
     or to_regprocedure('public.trusted_record_audit(uuid,text,text,text,jsonb)') is null
     or to_regprocedure('public.trusted_expected_cash(uuid)') is null
     or to_regclass('public.register_sessions') is null
     or to_regclass('public.register_reconciliations') is null then
    raise exception 'Phase 8D.3 migration 017 prerequisites are missing';
  end if;
end $$;

create or replace function public.trusted_close_register(p_request jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := public.trusted_require_owner();
  v_operation uuid;
  v_session_id uuid;
  v_counted numeric;
  v_reason text;
  v_session public.register_sessions%rowtype; v_expected numeric; v_difference numeric;
  v_reconciliation public.register_reconciliations%rowtype; v_reserved record; v_result jsonb;
begin
  if p_request is null or jsonb_typeof(p_request) <> 'object'
     or exists (
       select 1 from jsonb_object_keys(p_request) as k(key)
       where k.key not in ('operation_id','session_id','counted_cash','reason')
     ) then
    raise exception 'invalid register close request' using errcode = '22023';
  end if;
  begin
    v_operation := nullif(p_request->>'operation_id', '')::uuid;
    v_session_id := nullif(p_request->>'session_id', '')::uuid;
    v_counted := public.trusted_money((p_request->>'counted_cash')::numeric, true);
  exception when invalid_text_representation then
    raise exception 'invalid register close request' using errcode = '22023';
  end;
  v_reason := nullif(pg_catalog.btrim(p_request->>'reason'), '');
  if v_operation is null or v_session_id is null or (v_reason is not null and length(v_reason) > 500) then
    raise exception 'invalid register close request' using errcode = '22023';
  end if;
  select * into v_reserved from public.trusted_reserve_operation(v_operation, 'register.close', md5(p_request::text));
  if v_reserved.already_completed then return v_reserved.stored_result; end if;
  perform public.trusted_lock_entities(array['register:' || v_session_id::text]);
  select * into v_session from public.register_sessions where id = v_session_id for update;
  if not found or v_session.status <> 'open' then raise exception 'register session is not open' using errcode = '55000'; end if;
  v_expected := public.trusted_expected_cash(v_session_id); v_difference := v_counted - v_expected;
  if v_difference <> 0 and v_reason is null then raise exception 'discrepancy reason is required' using errcode = '22023'; end if;
  update public.register_sessions set status='closed', actual_closing_cash=v_counted, expected_closing_cash=v_expected,
    discrepancy=v_difference, closed_by=v_actor, closed_at=clock_timestamp() where id=v_session_id;
  insert into public.register_reconciliations(operation_id,session_id,expected_cash,counted_cash,discrepancy,reason,actor)
  values(v_operation,v_session_id,v_expected,v_counted,v_difference,v_reason,v_actor) returning * into v_reconciliation;
  v_result := jsonb_build_object('operation_id',v_operation,'session_id',v_session_id,'expected_cash',v_expected,
    'counted_cash',v_counted,'discrepancy',v_difference,'reason',v_reason,'created_at',v_reconciliation.created_at);
  perform public.trusted_record_audit(v_operation,'register_close','register_session',v_session_id::text,
    jsonb_build_object('opened_by',v_session.opened_by,'closed_by',v_actor,
      'expected_cash',v_expected,'counted_cash',v_counted,'discrepancy',v_difference));
  perform public.trusted_complete_operation(v_operation,v_result,'register_reconciliation',v_reconciliation.id::text);
  return v_result;
end $$;

revoke all on function public.trusted_close_register(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.trusted_close_register(jsonb) to authenticated;
revoke all on function public.trusted_close_register(uuid,uuid,numeric,text) from public, anon, authenticated, service_role;
comment on function public.trusted_close_register(jsonb) is 'Owner-only idempotent register close with immutable reconciliation and dedicated audit event.';
commit;
