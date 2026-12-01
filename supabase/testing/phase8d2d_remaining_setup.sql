-- One-time committed setup for return, supplier-payment and register races.
-- Run only after phase8d2d_remaining_fixture.sql on the isolated target.
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select public.trusted_checkout(jsonb_build_object('operation_id','40000000-0000-0000-0000-000000000401'::uuid,'payment_method','digital','amount_received',0,'lines',jsonb_build_array(jsonb_build_object('product_variant_id','40000000-0000-0000-0000-000000000080'::uuid,'selling_unit','pack','quantity',2,'unit_price',10))));
select public.trusted_finalize_purchase(jsonb_build_object('operation_id','40000000-0000-0000-0000-000000000402'::uuid,'supplier_id','40000000-0000-0000-0000-000000000090'::uuid,'payment_method','digital','amount_paid',0,'due_date',current_date+30,'lines',jsonb_build_array(jsonb_build_object('product_variant_id','40000000-0000-0000-0000-000000000090'::uuid,'selling_unit','pack','quantity',1,'unit_cost',10))));
commit;
