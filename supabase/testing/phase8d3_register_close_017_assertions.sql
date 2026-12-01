-- Migration 017 sequential security and idempotency acceptance.
-- Run only in the disposable acceptance database created by the companion runner.
\set ON_ERROR_STOP on
begin;

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('71000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','close-owner@acceptance.invalid','',now(),'{}','{}',now(),now()),
 ('71000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','close-cashier@acceptance.invalid','',now(),'{}','{}',now(),now())
on conflict(id) do nothing;
insert into public.staff(user_id,display_name,role,active) values
 ('71000000-0000-0000-0000-000000000001','Register Close Owner','owner',true),
 ('71000000-0000-0000-0000-000000000002','Register Close Cashier','staff',true)
on conflict(user_id) do update set role=excluded.role,active=true;

insert into public.register_sessions(id,register_reference,opening_cash,opened_by,status)
values
 ('71000000-0000-0000-0000-000000000010','8d3-close-sequential',20,'71000000-0000-0000-0000-000000000002','open'),
 ('71000000-0000-0000-0000-000000000011','8d3-close-unauthorized',10,'71000000-0000-0000-0000-000000000002','open');
insert into public.cash_movements(id,operation_id,session_id,movement_type,amount,signed_amount,source_type,source_id,reason,actor)
values ('71000000-0000-0000-0000-000000000020','71000000-0000-0000-0000-000000000021','71000000-0000-0000-0000-000000000010','deposit',5,5,'acceptance','close-sequential','acceptance deposit','71000000-0000-0000-0000-000000000001');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
do $$
declare
  v_request jsonb := '{"operation_id":"71000000-0000-0000-0000-000000000030","session_id":"71000000-0000-0000-0000-000000000010","counted_cash":25}';
  v_first jsonb; v_second jsonb;
begin
  v_first := public.trusted_close_register(v_request);
  v_second := public.trusted_close_register(v_request);
  if v_first <> v_second then raise exception 'identical retry changed its stored result: first %, second %',v_first,v_second; end if;
  if (v_first->>'expected_cash')::numeric <> 25 or (v_first->>'discrepancy')::numeric <> 0 then
    raise exception 'expected cash result mismatch: %',v_first;
  end if;
  begin
    perform public.trusted_close_register(v_request || '{"counted_cash":26,"reason":"changed"}'::jsonb);
    raise exception 'conflicting register close retry unexpectedly succeeded';
  exception when unique_violation then
    if sqlerrm <> 'operation ID was reused with a different request' then raise; end if;
  end;
  begin
    perform public.trusted_close_register(v_request || '{"actor_id":"71000000-0000-0000-0000-000000000002"}'::jsonb);
    raise exception 'unknown authoritative field unexpectedly accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;

select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
do $$ begin
  begin
    perform public.trusted_close_register('{"operation_id":"71000000-0000-0000-0000-000000000031","session_id":"71000000-0000-0000-0000-000000000011","counted_cash":10}');
    raise exception 'cashier register close unexpectedly succeeded';
  exception when insufficient_privilege then
    if sqlerrm <> 'owner authorization required' then raise; end if;
  end;
end $$;
reset role;

do $$ begin
  if has_function_privilege('authenticated','public.trusted_close_register(uuid,uuid,numeric,text)','execute') then
    raise exception 'legacy positional register close remains executable';
  end if;
  if has_function_privilege('anon','public.trusted_close_register(jsonb)','execute')
     or has_function_privilege('service_role','public.trusted_close_register(jsonb)','execute') then
    raise exception 'register close JSON RPC has an unauthorized executable role';
  end if;
  if not has_function_privilege('authenticated','public.trusted_close_register(jsonb)','execute') then
    raise exception 'authenticated register close JSON RPC grant is missing';
  end if;
  if (select count(*) from public.register_reconciliations where operation_id='71000000-0000-0000-0000-000000000030') <> 1 then
    raise exception 'register close retry duplicated reconciliation';
  end if;
  if (select count(*) from public.audit_events where operation_id='71000000-0000-0000-0000-000000000030' and event_type='register_close' and actor='71000000-0000-0000-0000-000000000001') <> 1 then
    raise exception 'register close retry duplicated or misattributed audit';
  end if;
  if not exists(select 1 from public.operation_idempotency where operation_id='71000000-0000-0000-0000-000000000030' and actor='71000000-0000-0000-0000-000000000001' and status='completed') then
    raise exception 'register close completion record is missing';
  end if;
  if exists(select 1 from public.operation_idempotency where operation_id='71000000-0000-0000-0000-000000000031') then
    raise exception 'unauthorized close left an operation reservation';
  end if;
  if not exists(select 1 from public.register_sessions where id='71000000-0000-0000-0000-000000000010' and status='closed' and opened_by='71000000-0000-0000-0000-000000000002' and closed_by='71000000-0000-0000-0000-000000000001') then
    raise exception 'register ownership/close attribution is incorrect';
  end if;
end $$;

rollback;
\echo PHASE 8D.3 MIGRATION 017 SEQUENTIAL ASSERTIONS: PASS
