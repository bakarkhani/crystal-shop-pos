-- Deterministic contention holder for pack conversion versus checkout.
\set ON_ERROR_STOP on
set lock_timeout='20s';
set statement_timeout='30s';
begin;
set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select pg_backend_pid() as backend_pid;
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:cost:'||:'variant_id'||':pack',0));
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:cost:'||:'variant_id'||':loose',0));
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:inventory:'||:'variant_id',0));
select pg_sleep(8);
select public.trusted_open_pack(jsonb_build_object(
  'operation_id',(:'operation_id')::uuid,
  'product_variant_id',(:'variant_id')::uuid,
  'pack_count',1,'reason','8D2D lock-order probe'));
commit;
