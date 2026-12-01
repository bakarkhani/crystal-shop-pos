-- Phase 8D.2C checkpoint C: real cross-module PostgreSQL workflow.
-- Synthetic only; all effects are rolled back.
begin;
create temporary table phase8d2c_results(name text primary key, result jsonb) on commit drop;
grant all on phase8d2c_results to authenticated;

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','workflow-owner@example.invalid','',now(),'{}','{}',now(),now())
on conflict(id) do nothing;
insert into public.staff(user_id,display_name,role,active)
values('20000000-0000-0000-0000-000000000001','Workflow Owner','owner',true)
on conflict(user_id) do update set role='owner',active=true;
insert into public.items(id,name,brand,category,size,price,note,active)
values('8d2c-workflow-item','Synthetic Workflow Item','Synthetic','Verification','One',100,null,true)
on conflict(id) do update set active=true;
insert into public.product_variants(id,item_id,brand,family,pack_type,pieces_per_pack,approval_status,active)
values('20000000-0000-0000-0000-000000000010','8d2c-workflow-item','Synthetic','Workflow','sealed',10,'approved',true)
on conflict(id) do update set pieces_per_pack=10,approval_status='approved',active=true;
insert into public.product_prices(product_variant_id,regular_pack,minimum_pack,regular_loose,minimum_loose,approved)
values('20000000-0000-0000-0000-000000000010',100,90,12,10,true)
on conflict(product_variant_id) do update set regular_pack=100,minimum_pack=90,regular_loose=12,minimum_loose=10,approved=true;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
insert into phase8d2c_results values('register',public.trusted_open_register('{"operation_id":"20000000-0000-0000-0000-000000000101","register_reference":"8d2c-workflow-register","opening_cash":500}'));
insert into phase8d2c_results values('supplier',public.trusted_create_supplier('{"operation_id":"20000000-0000-0000-0000-000000000102","name":"Synthetic Workflow Supplier"}'));
insert into phase8d2c_results
select 'purchase',public.trusted_finalize_purchase(jsonb_build_object(
  'operation_id','20000000-0000-0000-0000-000000000103','supplier_id',result->>'supplier_id',
  'invoice_reference','SYN-8D2C-1','supplier_discount',0,'additional_charges',0.01,
  'amount_paid',20,'payment_method','bank','due_date',(current_date+30)::text,
  'lines',jsonb_build_array(jsonb_build_object('product_variant_id','20000000-0000-0000-0000-000000000010','selling_unit','pack','quantity',3,'unit_cost',33.33))))
from phase8d2c_results where name='supplier';
insert into phase8d2c_results
select 'installment',public.trusted_supplier_payment(jsonb_build_object(
  'operation_id','20000000-0000-0000-0000-000000000104','purchase_id',result->>'purchase_id','amount',20,'payment_method','cash',
  'register_session_id',(select result->>'session_id' from phase8d2c_results where name='register')))
from phase8d2c_results where name='purchase';
insert into phase8d2c_results values('pack',public.trusted_open_pack('{"operation_id":"20000000-0000-0000-0000-000000000105","product_variant_id":"20000000-0000-0000-0000-000000000010","pack_count":1,"reason":"workflow conversion"}'));
insert into phase8d2c_results
select 'checkout',public.trusted_checkout(jsonb_build_object(
  'operation_id','20000000-0000-0000-0000-000000000106','payment_method','cash','amount_received',150,
  'register_session_id',(select result->>'session_id' from phase8d2c_results where name='register'),
  'lines',jsonb_build_array(
    jsonb_build_object('product_variant_id','20000000-0000-0000-0000-000000000010','selling_unit','pack','quantity',1,'unit_price',100),
    jsonb_build_object('product_variant_id','20000000-0000-0000-0000-000000000010','selling_unit','loose','quantity',2,'unit_price',12))));
reset role;
insert into phase8d2c_results
select 'loose_sale_line',jsonb_build_object('id',id) from public.sale_lines
where sale_id='sale-20000000-0000-0000-0000-000000000106' and selling_unit='loose';

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
insert into phase8d2c_results
select 'return',public.trusted_return(jsonb_build_object(
  'operation_id','20000000-0000-0000-0000-000000000107','sale_id','sale-20000000-0000-0000-0000-000000000106',
  'refund_method','digital','reason','workflow partial return','lines',jsonb_build_array(jsonb_build_object(
    'sale_line_id',(select result->>'id' from phase8d2c_results where name='loose_sale_line'),'quantity',1,'selling_unit','loose','condition','unopened_resellable'))));
insert into phase8d2c_results
select 'return-2',public.trusted_return(jsonb_build_object(
  'operation_id','20000000-0000-0000-0000-000000000112','sale_id','sale-20000000-0000-0000-0000-000000000106',
  'refund_method','digital','reason','workflow second partial return','lines',jsonb_build_array(jsonb_build_object(
    'sale_line_id',(select result->>'id' from phase8d2c_results where name='loose_sale_line'),'quantity',1,'selling_unit','loose','condition','unopened_resellable'))));
insert into phase8d2c_results values('category',public.trusted_create_expense_category('{"operation_id":"20000000-0000-0000-0000-000000000108","name":"Synthetic Workflow Expense"}'));
insert into phase8d2c_results
select 'expense',public.trusted_record_expense(jsonb_build_object(
  'operation_id','20000000-0000-0000-0000-000000000109','category_id',(select result->>'category_id' from phase8d2c_results where name='category'),
  'description','workflow expense','amount',24,'payment_method','cash','register_session_id',(select result->>'session_id' from phase8d2c_results where name='register')));
insert into phase8d2c_results
select 'deposit',public.trusted_cash_adjustment(jsonb_build_object(
  'operation_id','20000000-0000-0000-0000-000000000110','session_id',(select result->>'session_id' from phase8d2c_results where name='register'),
  'movement_type','deposit','amount',10,'reason','workflow float top-up'));
reset role;

do $$ declare v_purchase_id uuid; v_session_id uuid; begin
  select (r.result->>'purchase_id')::uuid into v_purchase_id from phase8d2c_results as r where r.name='purchase';
  select (r.result->>'session_id')::uuid into v_session_id from phase8d2c_results as r where r.name='register';
  if not exists(select 1 from public.inventory_balances as ib where ib.product_variant_id='20000000-0000-0000-0000-000000000010' and ib.sealed_packs=1 and ib.loose_pieces=10) then raise exception 'workflow stock expected sealed=1 loose=10 after two partial returns'; end if;
  if not exists(select 1 from public.purchase_invoice_lines as pil where pil.purchase_id=v_purchase_id and pil.allocated_cost=100 and pil.quantity=3) then raise exception 'non-terminating purchase allocation expected allocated value 100 over quantity 3 (purchase %)',v_purchase_id; end if;
  if not exists(select 1 from public.inventory_cost_pools as icp where icp.product_variant_id='20000000-0000-0000-0000-000000000010' and icp.selling_unit='pack' and icp.known_quantity=1 and abs(icp.known_value-33.333333)<=0.000001) then raise exception 'pack conversion/checkout cost pool expected quantity 1 and value 33.333333'; end if;
  if not exists(select 1 from public.inventory_cost_pools as icp where icp.product_variant_id='20000000-0000-0000-0000-000000000010' and icp.selling_unit='loose' and icp.known_quantity=10 and abs(icp.known_value-33.333332)<=0.000002) then raise exception 'loose cost pool expected quantity 10 and conserved value near 33.333332'; end if;
  if not exists(select 1 from public.purchase_invoices as pi where pi.id=v_purchase_id and pi.subtotal=99.99 and pi.additional_charges=0.01 and pi.total=100 and pi.amount_paid=40 and pi.outstanding=60 and pi.payment_status='partially_paid') then raise exception 'workflow supplier balance expected subtotal=99.99 total=100 paid=40 outstanding=60 (purchase %)',v_purchase_id; end if;
  if (select count(*) from public.supplier_payments as sp where sp.purchase_id=v_purchase_id)<>2 then raise exception 'workflow expected initial and installment supplier payments for purchase %',v_purchase_id; end if;
  if not exists(select 1 from public.sales as s where s.id='sale-20000000-0000-0000-0000-000000000106' and s.total=124 and s.change=26) then raise exception 'workflow sale total/change expected 124/26'; end if;
  if not exists(select 1 from public.sale_lines as sl where sl.sale_id='sale-20000000-0000-0000-0000-000000000106' and sl.selling_unit='pack' and abs(sl.purchase_cost_snapshot-33.33333350)<=0.00000001 and abs(sl.cogs-33.333334)<=0.000001 and sl.cost_complete) then raise exception 'pack sale historical cost snapshot is incomplete'; end if;
  if not exists(select 1 from public.sale_lines as sl where sl.sale_id='sale-20000000-0000-0000-0000-000000000106' and sl.selling_unit='loose' and abs(sl.purchase_cost_snapshot-3.33333330)<=0.00000001 and abs(sl.cogs-6.666667)<=0.000001 and sl.cost_complete) then raise exception 'loose sale historical cost snapshot is incomplete'; end if;
  if not exists(select 1 from public.customer_returns as cr where cr.sale_id='sale-20000000-0000-0000-0000-000000000106' and cr.refund_total=12) then raise exception 'workflow refund expected 12'; end if;
  if (select coalesce(sum(rl.quantity),0) from public.return_lines as rl join public.customer_returns as cr on cr.id=rl.return_id where cr.sale_id='sale-20000000-0000-0000-0000-000000000106' and rl.sale_line_id=(select (r.result->>'id')::uuid from phase8d2c_results as r where r.name='loose_sale_line'))<>2 then raise exception 'two partial returns did not cumulatively restore quantity 2';end if;
  if (select coalesce(sum(cr.refund_total),0) from public.customer_returns as cr where cr.sale_id='sale-20000000-0000-0000-0000-000000000106')<>24 then raise exception 'two partial returns expected cumulative refund 24';end if;
  if public.trusted_expected_cash(v_session_id)<>590 then raise exception 'workflow expected physical cash 590, actual %',public.trusted_expected_cash(v_session_id); end if;
  if (select count(*) from public.cash_movements as cm where cm.session_id=v_session_id)<>5 then raise exception 'workflow expected opening, supplier payment, sale, expense and deposit cash movements'; end if;
  if (select count(*) from public.audit_events where operation_id in (
    '20000000-0000-0000-0000-000000000101','20000000-0000-0000-0000-000000000102','20000000-0000-0000-0000-000000000103','20000000-0000-0000-0000-000000000104','20000000-0000-0000-0000-000000000105',
    '20000000-0000-0000-0000-000000000106','20000000-0000-0000-0000-000000000107','20000000-0000-0000-0000-000000000108','20000000-0000-0000-0000-000000000109','20000000-0000-0000-0000-000000000110','20000000-0000-0000-0000-000000000112'))<>11 then raise exception 'workflow audit count expected 11'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select public.trusted_close_register(
 '20000000-0000-0000-0000-000000000111',
 (select (result->>'session_id')::uuid from phase8d2c_results where name='register'),590,null);
reset role;
do $$ begin
  if not exists(select 1 from public.register_reconciliations where operation_id='20000000-0000-0000-0000-000000000111' and expected_cash=590 and counted_cash=590 and discrepancy=0) then raise exception 'workflow exact register reconciliation missing'; end if;
  if exists(select 1 from public.sales where id='sale-20000000-0000-0000-0000-000000000106' and total<>124) then raise exception 'original sale was mutated by return'; end if;
end $$;

rollback;
