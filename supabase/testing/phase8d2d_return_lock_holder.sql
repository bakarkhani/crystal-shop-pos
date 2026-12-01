\set ON_ERROR_STOP on
set lock_timeout='20s'; set statement_timeout='45s';
select set_config('application_name','crystal-pos-8d2d-holder-'||:'operation_id',false);
begin; set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select pg_backend_pid() as backend_pid;
-- Inventory is the earliest shared canonical key used by trusted_return.
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:inventory:'||:'variant_id',0));
select pg_sleep(8);
select public.trusted_return(jsonb_build_object('operation_id',(:'operation_id')::uuid,'sale_id',:'sale_id','refund_method','digital','reason','8D2D concurrent return','lines',jsonb_build_array(jsonb_build_object('sale_line_id',(:'sale_line_id')::uuid,'selling_unit','pack','quantity',(:'quantity')::numeric,'condition','unopened_resellable'))));
commit;
