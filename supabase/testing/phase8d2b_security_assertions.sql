-- Phase 8D.2B security assertions for the persistent synthetic database.
-- Uses PostgreSQL role/JWT-claim simulation, not the Supabase REST/Auth API.
-- All fixtures and successful trusted calls are rolled back.
begin;

do $$ begin
  if exists(select 1 from public.items where id like 'security-%')
     or exists(select 1 from public.product_variants where id in
       ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000013'))
     or exists(select 1 from public.operation_idempotency where operation_id='00000000-0000-0000-0000-000000000104') then
    raise exception 'prior security fixtures remain; the failed assertion transaction did not roll back';
  end if;
end $$;

-- Synthetic Auth identities are required because trusted audit/idempotency rows
-- reference auth.users. No usable password or production identity is created.
insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','cashier-security@example.invalid','',now(),'{}','{}',now(),now()),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','owner-security@example.invalid','',now(),'{}','{}',now(),now()),
 ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','disabled-security@example.invalid','',now(),'{}','{}',now(),now())
on conflict (id) do nothing;

insert into public.staff(user_id,display_name,role,active) values
 ('00000000-0000-0000-0000-000000000001','Synthetic Cashier','staff',true),
 ('00000000-0000-0000-0000-000000000002','Synthetic Owner','owner',true),
 ('00000000-0000-0000-0000-000000000003','Synthetic Disabled','staff',false)
on conflict (user_id) do update set display_name=excluded.display_name,role=excluded.role,active=excluded.active;

insert into public.items(id,name,brand,category,size,price,note,active) values
 ('security-approved','Synthetic Approved Item','Synthetic','Test','One',100,'private note',true),
 ('security-pending','Synthetic Pending Item','Synthetic','Test','Two',200,'hidden note',true),
 ('security-inactive-variant','Synthetic Inactive Variant Item','Synthetic','Test','Three',300,'hidden note',true),
 ('security-inactive-parent','Synthetic Inactive Parent Item','Synthetic','Test','Four',400,'hidden note',false)
on conflict (id) do update set name=excluded.name,price=excluded.price,note=excluded.note,active=excluded.active;

insert into public.product_variants(id,item_id,pieces_per_pack,approval_status,active) values
 ('00000000-0000-0000-0000-000000000010','security-approved',10,'approved',true),
 ('00000000-0000-0000-0000-000000000011','security-pending',10,'pending',true),
 ('00000000-0000-0000-0000-000000000012','security-inactive-variant',10,'approved',false),
 ('00000000-0000-0000-0000-000000000013','security-inactive-parent',10,'approved',true)
on conflict (id) do update set pieces_per_pack=excluded.pieces_per_pack,approval_status=excluded.approval_status,active=excluded.active;

insert into public.product_prices(product_variant_id,regular_pack,minimum_pack,regular_loose,minimum_loose,approved) values
 ('00000000-0000-0000-0000-000000000010',100,90,12,10,true),
 ('00000000-0000-0000-0000-000000000011',200,180,25,20,true),
 ('00000000-0000-0000-0000-000000000012',300,280,35,30,true),
 ('00000000-0000-0000-0000-000000000013',400,380,45,40,true)
on conflict (product_variant_id) do update set regular_pack=excluded.regular_pack,minimum_pack=excluded.minimum_pack,regular_loose=excluded.regular_loose,minimum_loose=excluded.minimum_loose,approved=excluded.approved;

insert into public.inventory_balances(product_variant_id,sealed_packs,loose_pieces,confirmation_status) values
 ('00000000-0000-0000-0000-000000000010',5,0,'confirmed')
on conflict (product_variant_id) do update set sealed_packs=5,loose_pieces=0,confirmation_status='confirmed';
insert into public.inventory_cost_pools(product_variant_id,selling_unit,known_quantity,known_value,average_unit_cost) values
 ('00000000-0000-0000-0000-000000000010','pack',5,250,50)
on conflict (product_variant_id,selling_unit) do update set known_quantity=5,known_value=250,average_unit_cost=50;
insert into public.suppliers(id,name,active) values ('00000000-0000-0000-0000-000000000020','Synthetic Security Supplier',true) on conflict (id) do nothing;
insert into public.expense_categories(id,name,active) values ('00000000-0000-0000-0000-000000000030','Synthetic Security Expense',true) on conflict (id) do nothing;

-- Effective table ACLs: no client role may mutate or truncate any public table.
do $$
declare v_table regclass; v_priv text;
begin
  if exists (
    select 1 from information_schema.role_table_grants
    where table_schema='public' and grantee in ('PUBLIC','anon','authenticated')
      and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')
  ) then raise exception 'effective client mutation privilege remains on a public table'; end if;
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p')
      and pg_get_userbyid(c.relowner) in ('anon','authenticated')
  ) then raise exception 'client role owns a public table'; end if;
  for v_table in
    select c.oid::regclass from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p')
  loop
    foreach v_priv in array array['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
      if has_table_privilege('authenticated',v_table,v_priv) or has_table_privilege('anon',v_table,v_priv) then
        raise exception 'effective % privilege remains on %',v_priv,v_table;
      end if;
    end loop;
  end loop;
end $$;

-- Function ACLs, including privileges inherited from PUBLIC.
do $$
declare v_rpc text;
begin
  if not has_function_privilege('anon','public.get_public_price_list()','EXECUTE') then raise exception 'anon public price-list execution missing'; end if;
  if has_function_privilege('anon','public.is_active_staff()','EXECUTE') or has_function_privilege('anon','public.is_owner()','EXECUTE') then raise exception 'anon can execute authenticated role helpers'; end if;
  if not has_function_privilege('authenticated','public.is_active_staff()','EXECUTE') or not has_function_privilege('authenticated','public.is_owner()','EXECUTE') then raise exception 'authenticated RLS helper execution missing'; end if;
  if not has_function_privilege('authenticated','public.get_cashier_catalog()','EXECUTE') or has_function_privilege('anon','public.get_cashier_catalog()','EXECUTE') then raise exception 'cashier catalog function ACL is incorrect'; end if;
  if has_function_privilege('authenticated','public.trusted_apply_inventory_delta(uuid,uuid,text,numeric,numeric,numeric,text,text,text)','EXECUTE') then raise exception 'authenticated can execute internal inventory helper'; end if;
  foreach v_rpc in array array['trusted_checkout(jsonb)','trusted_return(jsonb)','trusted_finalize_purchase(jsonb)','trusted_record_expense(jsonb)'] loop
    if not has_function_privilege('authenticated','public.'||v_rpc,'EXECUTE') then raise exception 'authenticated RPC execution missing: %',v_rpc; end if;
    if has_function_privilege('anon','public.'||v_rpc,'EXECUTE') then raise exception 'anon business RPC execution present: %',v_rpc; end if;
  end loop;
end $$;

-- Constraint existence: inspect object OIDs directly rather than schema-qualified
-- regclass text rendering, which caused the old verification query to return 0.
do $$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.product_variants'::regclass and contype='f' and confrelid='public.items'::regclass) then raise exception 'product variant item FK missing'; end if;
  if not exists(select 1 from pg_constraint where conrelid='public.product_variants'::regclass and contype='u') then raise exception 'product variant uniqueness missing'; end if;
  if not exists(select 1 from pg_constraint where conrelid='public.inventory_balances'::regclass and contype='f' and confrelid='public.product_variants'::regclass) then raise exception 'inventory variant FK missing'; end if;
  if (select count(*) from pg_constraint where conrelid='public.inventory_balances'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%>= (0)%') < 3 then raise exception 'inventory nonnegative constraints missing'; end if;
  if not exists(select 1 from pg_constraint where conrelid='public.inventory_movements'::regclass and contype='u' and pg_get_constraintdef(oid) ilike '%operation_id%') then raise exception 'inventory movement operation uniqueness missing'; end if;
  if not exists(select 1 from pg_constraint where conrelid='public.operation_idempotency'::regclass and contype='p') then raise exception 'idempotency primary key missing'; end if;
  if not exists(select 1 from pg_constraint where conrelid='public.operation_idempotency'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%status%') then raise exception 'idempotency status constraint missing'; end if;
  if not exists(select 1 from pg_constraint where conrelid='public.purchase_invoices'::regclass and contype='f' and confrelid='public.suppliers'::regclass) then raise exception 'purchase supplier FK missing'; end if;
  if not exists(select 1 from pg_constraint where conrelid='public.purchase_invoices'::regclass and contype='u' and pg_get_constraintdef(oid) ilike '%operation_id%') then raise exception 'purchase operation uniqueness missing'; end if;
  if not exists(select 1 from pg_constraint where conrelid='public.supplier_payments'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%amount%') then raise exception 'supplier payment amount constraint missing'; end if;
  if not exists(select 1 from pg_constraint where conrelid='public.cash_movements'::regclass and contype='u' and pg_get_constraintdef(oid) ilike '%operation_id%') then raise exception 'cash movement operation uniqueness missing'; end if;
end $$;

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
do $$
declare v_count integer; v_note_count integer;
begin
  select count(*),count(note) into v_count,v_note_count from public.get_public_price_list();
  if v_count<>1 or v_note_count<>0 then raise exception 'public price list is not limited to one approved, note-free fixture'; end if;
  begin perform public.is_active_staff(); raise exception 'anon executed is_active_staff'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.product_variants; raise exception 'anon read private variants'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.inventory_cost_pools; raise exception 'anon read acquisition costs'; exception when insufficient_privilege then null; end;
  begin perform public.trusted_checkout('{}'::jsonb); raise exception 'anon executed checkout'; exception when insufficient_privilege then null; end;
end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
do $$ declare v_count integer; begin
  select count(*) into v_count from public.items; if v_count<>0 then raise exception 'non-staff authenticated user read catalog'; end if;
  select count(*) into v_count from public.suppliers; if v_count<>0 then raise exception 'non-staff authenticated user read suppliers'; end if;
  begin perform public.trusted_adjust_inventory('{"operation_id":"00000000-0000-0000-0000-000000000100","product_variant_id":"00000000-0000-0000-0000-000000000010","sealed_pack_delta":1,"reason":"forged","actor_id":"00000000-0000-0000-0000-000000000002"}'::jsonb); raise exception 'forged owner request succeeded'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}',true);
do $$ declare v_count integer; begin
  select count(*) into v_count from public.items; if v_count<>0 then raise exception 'disabled staff read catalog'; end if;
  begin perform public.trusted_open_pack('{"operation_id":"00000000-0000-0000-0000-000000000101","product_variant_id":"00000000-0000-0000-0000-000000000010","pack_count":1}'::jsonb); raise exception 'disabled staff executed trusted RPC'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
do $$ declare v_count integer; begin
  select count(*) into v_count from public.items where id='security-approved'; if v_count<>1 then raise exception 'expected approved parent item security-approved; actual count %',v_count; end if;
  select count(*) into v_count from public.items where id='security-pending'; if v_count<>0 then raise exception 'pending variant parent security-pending was visible; actual count %',v_count; end if;
  select count(*) into v_count from public.items where id='security-inactive-variant'; if v_count<>0 then raise exception 'inactive variant parent security-inactive-variant was visible; actual count %',v_count; end if;
  select count(*) into v_count from public.items where id='security-inactive-parent'; if v_count<>0 then raise exception 'inactive parent security-inactive-parent was visible; actual count %',v_count; end if;
  select count(*) into v_count from public.product_variants where id='00000000-0000-0000-0000-000000000010'; if v_count<>1 then raise exception 'expected approved variant 00000000-0000-0000-0000-000000000010; actual count %',v_count; end if;
  select count(*) into v_count from public.product_variants where id='00000000-0000-0000-0000-000000000011'; if v_count<>0 then raise exception 'pending variant 00000000-0000-0000-0000-000000000011 was visible; actual count %',v_count; end if;
  select count(*) into v_count from public.product_variants where id='00000000-0000-0000-0000-000000000012'; if v_count<>0 then raise exception 'inactive variant 00000000-0000-0000-0000-000000000012 was visible; actual count %',v_count; end if;
  select count(*) into v_count from public.product_variants where id='00000000-0000-0000-0000-000000000013'; if v_count<>0 then raise exception 'variant with inactive parent 00000000-0000-0000-0000-000000000013 was visible; actual count %',v_count; end if;
  select count(*) into v_count from public.product_prices; if v_count<>0 then raise exception 'cashier directly read confidential product_prices rows; actual count %',v_count; end if;
  select count(*) into v_count from public.get_cashier_catalog() where product_variant_id='00000000-0000-0000-0000-000000000010'; if v_count<>1 then raise exception 'safe cashier catalog omitted approved variant; actual count %',v_count; end if;
  select count(*) into v_count from public.get_cashier_catalog() where product_variant_id in ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000013'); if v_count<>0 then raise exception 'safe cashier catalog exposed ineligible variants; actual count %',v_count; end if;
  select count(*) into v_count from public.inventory_cost_pools; if v_count<>0 then raise exception 'cashier read acquisition costs'; end if;
  select count(*) into v_count from public.suppliers; if v_count<>0 then raise exception 'cashier read suppliers'; end if;
  begin insert into public.product_variants(item_id,approval_status,active) values('security-approved','approved',true); raise exception 'cashier INSERT succeeded'; exception when insufficient_privilege then null; end;
  begin update public.product_variants set active=false where id='00000000-0000-0000-0000-000000000010'; raise exception 'cashier UPDATE succeeded'; exception when insufficient_privilege then null; end;
  begin delete from public.product_variants where id='00000000-0000-0000-0000-000000000010'; raise exception 'cashier DELETE succeeded'; exception when insufficient_privilege then null; end;
  begin truncate table public.product_variants; raise exception 'cashier TRUNCATE succeeded'; exception when insufficient_privilege then null; end;
  begin perform * from public.operation_idempotency; raise exception 'cashier read idempotency records'; exception when insufficient_privilege then null; end;
  begin perform * from public.audit_events; raise exception 'cashier read audit records'; exception when insufficient_privilege then null; end;
  begin perform public.trusted_apply_inventory_delta('00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000010','adjustment',1,0,0,'forged',null,null); raise exception 'cashier executed internal helper'; exception when insufficient_privilege then null; end;
  begin perform public.trusted_adjust_inventory('{"operation_id":"00000000-0000-0000-0000-000000000103","product_variant_id":"00000000-0000-0000-0000-000000000010","sealed_pack_delta":1,"reason":"forged owner"}'::jsonb); raise exception 'cashier executed owner RPC'; exception when insufficient_privilege then null; end;
end $$;

-- Positive trusted RPC control as active cashier; effects remain inside rollback.
select public.trusted_open_pack('{"operation_id":"00000000-0000-0000-0000-000000000104","product_variant_id":"00000000-0000-0000-0000-000000000010","pack_count":1,"reason":"security positive control"}'::jsonb);
reset role;
do $$ begin
  if not exists(select 1 from public.inventory_movements where operation_id='00000000-0000-0000-0000-000000000104') then raise exception 'cashier trusted RPC positive control produced no movement'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
do $$ declare v_count integer; begin
  select count(*) into v_count from public.items where id like 'security-%'; if v_count<>4 then raise exception 'owner item management visibility expected 4 fixtures, actual %',v_count; end if;
  select count(*) into v_count from public.product_variants where id in ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000013'); if v_count<>4 then raise exception 'owner variant management visibility expected 4 fixtures, actual %',v_count; end if;
  select count(*) into v_count from public.product_prices where product_variant_id in ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000013'); if v_count<>4 then raise exception 'owner confidential price visibility expected 4 fixtures, actual %',v_count; end if;
  select count(*) into v_count from public.inventory_cost_pools; if v_count<1 then raise exception 'owner cost positive control failed'; end if;
  select count(*) into v_count from public.suppliers; if v_count<1 then raise exception 'owner supplier positive control failed'; end if;
  select count(*) into v_count from public.expense_categories; if v_count<1 then raise exception 'owner financial positive control failed'; end if;
  begin perform * from public.operation_idempotency; raise exception 'owner directly read confidential idempotency records'; exception when insufficient_privilege then null; end;
  begin perform * from public.audit_events; raise exception 'owner directly read protected audit records'; exception when insufficient_privilege then null; end;
end $$;

reset role;
-- Superuser bypasses ACL/RLS, so trigger immutability is asserted separately.
do $$ begin
  begin update public.audit_events set details='{}'::jsonb where operation_id='00000000-0000-0000-0000-000000000104'; raise exception 'audit update bypassed immutable trigger'; exception when sqlstate '55000' then null; end;
  begin delete from public.audit_events where operation_id='00000000-0000-0000-0000-000000000104'; raise exception 'audit delete bypassed immutable trigger'; exception when sqlstate '55000' then null; end;
end $$;

rollback;
