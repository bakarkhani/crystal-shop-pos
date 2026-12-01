\set ON_ERROR_STOP on
set lock_timeout='20s'; set statement_timeout='45s';
select pg_backend_pid() as backend_pid;
begin; set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select public.trusted_open_register(jsonb_build_object('operation_id',(:'operation_id')::uuid,'register_reference',:'register_reference','opening_cash',(:'opening_cash')::numeric));
commit;
