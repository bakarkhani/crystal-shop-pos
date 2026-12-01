-- Parameterized independent-session checkout.
-- Required scalar inputs: operation_id, actor_id, payment_method, variant_id.
\set ON_ERROR_STOP on
set lock_timeout='20s';
set statement_timeout='30s';
select pg_backend_pid() as backend_pid;
begin;
set local role authenticated;
select set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',:'actor_id'),true);
select public.trusted_checkout(jsonb_build_object(
  'operation_id',(:'operation_id')::uuid,
  'payment_method',:'payment_method',
  'amount_received',0,
  'lines',jsonb_build_array(jsonb_build_object(
    'product_variant_id',(:'variant_id')::uuid,
    'selling_unit','pack',
    'quantity',1,
    'unit_price',10))));
commit;
