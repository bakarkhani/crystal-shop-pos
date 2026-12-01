-- Deterministic contention holder for limited-stock checkout.
-- The advisory locks match the shared helper's canonical keys. The bounded
-- sleep is only a hold window; the coordinator must observe pg_locks waiting
-- state before accepting the contention evidence.
\set ON_ERROR_STOP on
set lock_timeout='20s';
set statement_timeout='30s';
begin;
set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select pg_backend_pid() as backend_pid;
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:cost:'||:'variant_id'||':pack',0));
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:inventory:'||:'variant_id',0));
select pg_sleep(8);
select public.trusted_checkout(jsonb_build_object(
  'operation_id',(:'operation_id')::uuid,
  'payment_method','digital','amount_received',0,
  'lines',jsonb_build_array(jsonb_build_object(
    'product_variant_id',(:'variant_id')::uuid,
    'selling_unit','pack','quantity',1,'unit_price',10))));
commit;
