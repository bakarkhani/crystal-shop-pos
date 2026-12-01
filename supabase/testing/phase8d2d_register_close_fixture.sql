\set ON_ERROR_STOP on
begin; set local role authenticated;
select set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select public.trusted_open_register(jsonb_build_object('operation_id',(:'operation_id')::uuid,'register_reference',:'register_reference','opening_cash',20));
commit;
