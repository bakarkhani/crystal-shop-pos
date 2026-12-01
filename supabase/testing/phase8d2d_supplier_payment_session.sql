\set ON_ERROR_STOP on
set lock_timeout='20s'; set statement_timeout='45s';
select pg_backend_pid() as backend_pid;
begin; set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select public.trusted_supplier_payment(jsonb_build_object('operation_id',(:'operation_id')::uuid,'purchase_id',(:'purchase_id')::uuid,'amount',(:'amount')::numeric,'payment_method','digital','transaction_reference','8D2D concurrent payment'));
commit;
