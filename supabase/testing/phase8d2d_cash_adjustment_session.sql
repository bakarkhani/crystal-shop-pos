\set ON_ERROR_STOP on
set lock_timeout='20s'; set statement_timeout='45s';
select pg_backend_pid() as backend_pid;
begin; set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select public.trusted_cash_adjustment(jsonb_build_object('operation_id',(:'operation_id')::uuid,'session_id',(:'session_id')::uuid,'movement_type',:'movement_type','amount',(:'amount')::numeric,'reason','8D2D concurrent cash movement'));
commit;
