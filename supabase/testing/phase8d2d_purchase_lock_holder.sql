\set ON_ERROR_STOP on
set lock_timeout='20s'; set statement_timeout='45s';
select set_config('application_name','crystal-pos-8d2d-holder-'||:'operation_id',false);
begin; set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select pg_backend_pid() as backend_pid;
-- Inventory sorts before supplier in the RPC's shared lock set. Holding the
-- earliest shared key avoids creating an artificial holder/contender cycle.
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:inventory:'||:'variant_id',0));
select pg_sleep(8);
select public.trusted_finalize_purchase(jsonb_build_object('operation_id',(:'operation_id')::uuid,'supplier_id',(:'supplier_id')::uuid,'payment_method','digital','amount_paid',0,'due_date',current_date+30,'lines',jsonb_build_array(jsonb_build_object('product_variant_id',(:'variant_id')::uuid,'selling_unit','pack','quantity',1,'unit_cost',10))));
commit;
