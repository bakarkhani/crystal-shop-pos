\set ON_ERROR_STOP on
set lock_timeout='20s';
set statement_timeout='45s';
select set_config('application_name','crystal-pos-8d2d-holder-'||:'operation_id',false);
begin;
set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select pg_backend_pid() as backend_pid;
-- Cost keys sort before inventory/operation keys in the RPC's shared lock set.
-- Hold the first shared cost key so coordination cannot manufacture a cycle.
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:cost:'||:'lock_variant_id'||':pack',0));
select pg_sleep(8);
select public.trusted_checkout(jsonb_build_object(
  'operation_id',(:'operation_id')::uuid,
  'payment_method','digital',
  'amount_received',0,
  'lines',jsonb_build_array(
    jsonb_build_object('product_variant_id',(:'variant_id_1')::uuid,'selling_unit','pack','quantity',1,'unit_price',10),
    jsonb_build_object('product_variant_id',(:'variant_id_2')::uuid,'selling_unit','pack','quantity',1,'unit_price',10))));
commit;
