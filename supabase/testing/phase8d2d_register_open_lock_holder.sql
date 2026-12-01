\set ON_ERROR_STOP on
set lock_timeout='20s'; set statement_timeout='45s';
select set_config('application_name','crystal-pos-8d2d-holder-'||:'operation_id',false);
begin; set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select pg_backend_pid() as backend_pid;
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:register-reference:'||:'register_reference',0));
select pg_sleep(8);
select public.trusted_open_register(jsonb_build_object('operation_id',(:'operation_id')::uuid,'register_reference',:'register_reference','opening_cash',(:'opening_cash')::numeric));
commit;
