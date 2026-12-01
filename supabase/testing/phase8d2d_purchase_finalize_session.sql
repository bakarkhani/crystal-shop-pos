\set ON_ERROR_STOP on
set lock_timeout='20s'; set statement_timeout='45s';
select pg_backend_pid() as backend_pid;
begin; set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select public.trusted_finalize_purchase(jsonb_build_object('operation_id',(:'operation_id')::uuid,'supplier_id',(:'supplier_id')::uuid,'payment_method','digital','amount_paid',0,'due_date',current_date+30,'lines',jsonb_build_array(jsonb_build_object('product_variant_id',(:'variant_id')::uuid,'selling_unit','pack','quantity',1,'unit_cost',10))));
commit;
