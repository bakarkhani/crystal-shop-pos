\set ON_ERROR_STOP on
set lock_timeout='20s'; set statement_timeout='45s';
select set_config('application_name','crystal-pos-8d2d-holder-'||:'operation_id',false);
begin; set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select pg_backend_pid() as backend_pid;
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:register:'||:'session_id',0));
select pg_sleep(8);
select public.trusted_cash_adjustment(jsonb_build_object('operation_id',(:'operation_id')::uuid,'session_id',(:'session_id')::uuid,'movement_type','withdrawal','amount',1,'reason','8D2D close race'));
commit;
