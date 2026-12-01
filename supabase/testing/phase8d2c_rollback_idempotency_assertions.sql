-- Phase 8D.2C checkpoint D: post-write rollback and sequential idempotency.
-- All fixtures and successful effects are rolled back.
begin;

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','owner-rollback@example.invalid','',now(),'{}','{}',now(),now())
on conflict(id) do nothing;
insert into public.staff(user_id,display_name,role,active)
values('30000000-0000-0000-0000-000000000001','Rollback Owner','owner',true)
on conflict(user_id) do update set role='owner',active=true;
insert into public.expense_categories(id,name,active)
values('30000000-0000-0000-0000-000000000010','8D2C Rollback Expense',true)
on conflict(id) do update set active=true;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"30000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select public.trusted_open_register('{"operation_id":"30000000-0000-0000-0000-000000000101","register_reference":"8d2c-rollback-register","opening_cash":20}');
-- Retry of register opening must not create another session or opening movement.
select public.trusted_open_register('{"operation_id":"30000000-0000-0000-0000-000000000101","register_reference":"8d2c-rollback-register","opening_cash":20}');
-- trusted_expected_cash() is an internal helper and is intentionally not
-- executable by authenticated clients. Inspect its result only as the
-- privileged verification role, then restore the authenticated context before
-- invoking the remaining business RPCs.
reset role;
do $$ declare v_session_id uuid; begin
  select rs.id into v_session_id from public.register_sessions as rs where rs.register_reference='8d2c-rollback-register';
  if public.trusted_expected_cash(v_session_id)<>20 then raise exception 'opening cash expected exactly 20, actual %',public.trusted_expected_cash(v_session_id); end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"30000000-0000-0000-0000-000000000001","role":"authenticated"}',true);

do $$ declare v_session_id uuid; begin
  select rs.id into v_session_id from public.register_sessions as rs where rs.register_reference='8d2c-rollback-register';
  begin
    -- The expense row is inserted before the cash helper detects insufficient
    -- cash. The function statement must roll back the row and reservation.
    perform public.trusted_record_expense(jsonb_build_object(
      'operation_id','30000000-0000-0000-0000-000000000102',
      'category_id','30000000-0000-0000-0000-000000000010',
      'description','must roll back after expense insert','amount',50,
      'payment_method','cash','register_session_id',v_session_id));
    raise exception 'insufficient-cash expense unexpectedly succeeded';
  exception when check_violation then null; end;
end $$;

select public.trusted_record_expense('{"operation_id":"30000000-0000-0000-0000-000000000103","category_id":"30000000-0000-0000-0000-000000000010","description":"idempotent noncash expense","amount":5,"payment_method":"bank"}');
select public.trusted_record_expense('{"operation_id":"30000000-0000-0000-0000-000000000103","category_id":"30000000-0000-0000-0000-000000000010","description":"idempotent noncash expense","amount":5,"payment_method":"bank"}');
do $$ begin
  begin
    perform public.trusted_record_expense('{"operation_id":"30000000-0000-0000-0000-000000000103","category_id":"30000000-0000-0000-0000-000000000010","description":"changed replay","amount":6,"payment_method":"bank"}');
    raise exception 'conflicting expense replay unexpectedly succeeded';
  exception when unique_violation then null; end;
end $$;
reset role;

do $$ begin
  if (select count(*) from public.register_sessions where register_reference='8d2c-rollback-register')<>1 then raise exception 'register retry duplicated session'; end if;
  if (select count(*) from public.cash_movements where operation_id='30000000-0000-0000-0000-000000000101')<>1 then raise exception 'register retry duplicated opening movement'; end if;
  if exists(select 1 from public.expenses where operation_id='30000000-0000-0000-0000-000000000102') then raise exception 'failed cash expense left an expense row'; end if;
  if exists(select 1 from public.cash_movements where operation_id='30000000-0000-0000-0000-000000000102') then raise exception 'failed cash expense left a cash movement'; end if;
  if exists(select 1 from public.audit_events where operation_id='30000000-0000-0000-0000-000000000102') then raise exception 'failed cash expense left an audit row'; end if;
  if exists(select 1 from public.operation_idempotency where operation_id='30000000-0000-0000-0000-000000000102') then raise exception 'failed cash expense left an idempotency reservation'; end if;
  if (select count(*) from public.expenses where operation_id='30000000-0000-0000-0000-000000000103')<>1 then raise exception 'expense retry duplicated or omitted expense'; end if;
  if (select count(*) from public.audit_events where operation_id='30000000-0000-0000-0000-000000000103')<>1 then raise exception 'expense retry duplicated or omitted audit'; end if;
  if not exists(select 1 from public.operation_idempotency where operation_id='30000000-0000-0000-0000-000000000103' and status='completed') then raise exception 'successful expense idempotency result missing'; end if;
end $$;

rollback;
