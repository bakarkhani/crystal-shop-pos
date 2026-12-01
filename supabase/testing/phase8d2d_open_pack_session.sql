-- Parameterized independent-session pack conversion for the lock-order probe.
\set ON_ERROR_STOP on
set lock_timeout='20s';
set statement_timeout='30s';
select pg_backend_pid() as backend_pid;
begin;
set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select public.trusted_open_pack(jsonb_build_object(
  'operation_id',(:'operation_id')::uuid,
  'product_variant_id',(:'variant_id')::uuid,
  'pack_count',1,
  'reason','8D2D lock-order probe'));
commit;
