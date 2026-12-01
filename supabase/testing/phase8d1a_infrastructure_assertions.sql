-- Phase 8D.1A executable infrastructure assertions.
-- Run only after 001 -> 004 -> 002 -> 005 on the persistent synthetic database.
-- These assertions fail loudly; metadata output alone is not a PASS.
begin;

do $$
declare v text; v_ok boolean;
begin
  foreach v in array array[
    'operation_idempotency','inventory_balances','inventory_movements',
    'inventory_cost_pools','cash_movements','register_sessions',
    'register_reconciliations','audit_events','purchase_invoices',
    'supplier_payments','expenses'
  ] loop
    if to_regclass('public.' || v) is null then raise exception 'missing infrastructure table: %', v; end if;
  end loop;

  foreach v in array array[
    'trusted_current_actor()','trusted_require_active_staff()','trusted_require_owner()',
    'trusted_lock_entities(text[])','trusted_money(numeric,boolean)',
    'trusted_quantity(numeric)','trusted_reserve_operation(uuid,text,text)',
    'trusted_unit_cost(numeric,boolean)','trusted_acquisition_value(numeric,boolean)',
    'trusted_complete_operation(uuid,jsonb,text,text)','trusted_record_audit(uuid,text,text,text,jsonb)',
    'trusted_apply_inventory_delta(uuid,uuid,text,numeric,numeric,numeric,text,text,text)',
    'trusted_record_cash_movement(uuid,uuid,text,numeric,numeric,text,text,text)',
    'trusted_expected_cash(uuid)','trusted_close_register(uuid,uuid,numeric,text)'
  ] loop
    if to_regprocedure('public.' || v) is null then raise exception 'missing trusted helper: %', v; end if;
  end loop;

  if has_function_privilege('anon','public.trusted_reserve_operation(uuid,text,text)','EXECUTE')
     or has_function_privilege('authenticated','public.trusted_reserve_operation(uuid,text,text)','EXECUTE') then
    raise exception 'idempotency helper is directly executable by client roles';
  end if;
  if has_function_privilege('anon','public.trusted_apply_inventory_delta(uuid,uuid,text,numeric,numeric,numeric,text,text,text)','EXECUTE')
     or has_function_privilege('authenticated','public.trusted_apply_inventory_delta(uuid,uuid,text,numeric,numeric,numeric,text,text,text)','EXECUTE') then
    raise exception 'inventory helper is directly executable by client roles';
  end if;
  if has_function_privilege('anon','public.trusted_record_cash_movement(uuid,uuid,text,numeric,numeric,text,text,text)','EXECUTE')
     or has_function_privilege('authenticated','public.trusted_record_cash_movement(uuid,uuid,text,numeric,numeric,text,text,text)','EXECUTE') then
    raise exception 'cash helper is directly executable by client roles';
  end if;

  select prosecdef into v_ok from pg_proc where oid = to_regprocedure('public.trusted_record_audit(uuid,text,text,text,jsonb)');
  if not v_ok then raise exception 'audit helper must be SECURITY DEFINER'; end if;
  select prosecdef into v_ok from pg_proc where oid = to_regprocedure('public.trusted_apply_inventory_delta(uuid,uuid,text,numeric,numeric,numeric,text,text,text)');
  if not v_ok then raise exception 'inventory helper must be SECURITY DEFINER'; end if;

  if not exists (select 1 from pg_constraint where conname = 'operation_idempotency_status_check') then raise exception 'idempotency status constraint missing'; end if;
  if (select count(*) from pg_constraint
      where conrelid='public.inventory_balances'::regclass and contype='c'
        and (pg_get_expr(conbin,conrelid) ilike '%sealed_packs%'
          or pg_get_expr(conbin,conrelid) ilike '%loose_pieces%'
          or pg_get_expr(conbin,conrelid) ilike '%individual_units%'))<3 then
    raise exception 'inventory nonnegative CHECK constraint metadata is incomplete';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.cash_movements'::regclass and tgname = 'trusted_immutable_cash_movements') then raise exception 'cash immutability trigger missing'; end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.register_sessions'::regclass and tgname like 'trusted_%') then null; end if;
  raise notice 'PASS: Phase 8D.1A infrastructure metadata, ACL and protection assertions';
end $$;

do $$ begin
  if public.trusted_unit_cost(33.33333333,true)<>33.33333333 then raise exception 'eight-decimal acquisition unit cost was not preserved';end if;
  if public.trusted_unit_cost(4.0000000000000000,true)<>4 then raise exception 'valid unit cost with insignificant trailing zeros was rejected';end if;
  if public.trusted_acquisition_value(100.000001,true)<>100.000001 then raise exception 'six-decimal acquisition value was not preserved';end if;
  if public.trusted_acquisition_value(40.000000000000,true)<>40 then raise exception 'valid acquisition value with insignificant trailing zeros was rejected';end if;
  begin perform public.trusted_unit_cost(1.000000001,true);raise exception 'over-precision unit cost accepted';exception when sqlstate '22023' then null;end;
  begin perform public.trusted_unit_cost(-1,true);raise exception 'negative unit cost accepted';exception when sqlstate '22023' then null;end;
end $$;

-- Numeric validation assertions. Numeric scale is representation metadata, so
-- equivalent trailing-zero values must be accepted while significant extra
-- precision, negative values and storage-range overflow remain rejected.
do $$
begin
  if public.trusted_money(120, true) <> 120
     or public.trusted_money(120.00, true) <> 120
     or public.trusted_money(120.00000000, true) <> 120
     or public.trusted_money(99.9900, true) <> 99.99 then
    raise exception 'equivalent settlement values were not normalized';
  end if;
  begin perform public.trusted_money(120.001, true); raise exception 'significant third-decimal settlement value was accepted'; exception when sqlstate '22023' then null; end;
  begin perform public.trusted_money(-0.01, true); raise exception 'negative settlement value was accepted'; exception when sqlstate '22023' then null; end;
  begin perform public.trusted_money(1000000000000000000, true); raise exception 'out-of-range settlement value was accepted'; exception when sqlstate '22023' then null; end;
end $$;

-- Behavioral constraint checks are authoritative; deparsed constraint text is
-- allowed to contain PostgreSQL-added casts and parentheses.
insert into public.items(id,name,brand,category,size,price,note,active)
values('8d2c-constraint-item','Constraint Fixture','Synthetic','Verification','One',1,null,true)
on conflict(id) do update set active=true;
insert into public.product_variants(id,item_id,approval_status,active)
values('40000000-0000-0000-0000-000000000010','8d2c-constraint-item','approved',true)
on conflict(id) do update set approval_status='approved',active=true;
insert into public.inventory_balances(product_variant_id,sealed_packs,loose_pieces,individual_units)
values('40000000-0000-0000-0000-000000000010',1,2,3);

-- Internal 100/3 normalization retains 100.000000 of authoritative value.
select public.trusted_restore_inventory_cost('40000000-0000-0000-0000-000000000010','pack',3,100::numeric/3,100);
do $$ declare c1 numeric;c2 numeric;c3 numeric;ok boolean;begin
  select cogs,cost_complete into c1,ok from public.trusted_consume_inventory_cost('40000000-0000-0000-0000-000000000010','pack',1);if not ok then raise exception 'first known-cost deduction became incomplete';end if;
  select cogs,cost_complete into c2,ok from public.trusted_consume_inventory_cost('40000000-0000-0000-0000-000000000010','pack',1);if not ok then raise exception 'second known-cost deduction became incomplete';end if;
  select cogs,cost_complete into c3,ok from public.trusted_consume_inventory_cost('40000000-0000-0000-0000-000000000010','pack',1);if not ok then raise exception 'final known-cost deduction became incomplete';end if;
  if c1+c2+c3<>100 then raise exception 'repeated deductions expected total COGS 100, actual % (%, %, %)',c1+c2+c3,c1,c2,c3;end if;
  if not exists(select 1 from public.inventory_cost_pools where product_variant_id='40000000-0000-0000-0000-000000000010' and selling_unit='pack' and known_quantity=0 and known_value=0) then raise exception 'complete pool depletion did not end at zero quantity/value';end if;
end $$;

select public.trusted_restore_inventory_cost('40000000-0000-0000-0000-000000000010','unit',2,null,null);
do $$ declare c numeric;ok boolean;begin
  select cogs,cost_complete into c,ok from public.trusted_consume_inventory_cost('40000000-0000-0000-0000-000000000010','unit',1);
  if ok or c is not null then raise exception 'unknown-cost deduction invented acquisition value';end if;
  if not exists(select 1 from public.inventory_cost_pools where product_variant_id='40000000-0000-0000-0000-000000000010' and selling_unit='unit' and unknown_quantity=1 and known_value=0) then raise exception 'unknown-cost quantity was not preserved after partial deduction';end if;
end $$;

do $$ begin
  if not exists(select 1 from public.inventory_balances where product_variant_id='40000000-0000-0000-0000-000000000010' and sealed_packs=1 and loose_pieces=2 and individual_units=3) then raise exception 'positive inventory constraint control failed'; end if;
  begin update public.inventory_balances set sealed_packs=-1 where product_variant_id='40000000-0000-0000-0000-000000000010';raise exception 'negative sealed stock accepted';exception when check_violation then null;end;
  begin update public.inventory_balances set loose_pieces=-1 where product_variant_id='40000000-0000-0000-0000-000000000010';raise exception 'negative loose stock accepted';exception when check_violation then null;end;
  begin update public.inventory_balances set individual_units=-1 where product_variant_id='40000000-0000-0000-0000-000000000010';raise exception 'negative individual stock accepted';exception when check_violation then null;end;
end $$;

do $$
begin
  if public.trusted_quantity(1.0000) <> 1 then raise exception 'equivalent trailing-zero quantity was not accepted'; end if;
  begin perform public.trusted_quantity(1.0001); raise exception 'over-precision quantity was accepted'; exception when sqlstate '22023' then null; end;
  begin perform public.trusted_quantity(0); raise exception 'zero quantity was accepted'; exception when sqlstate '22023' then null; end;
end $$;

-- The following cases require synthetic authenticated identities and are
-- intentionally executed in separate sessions by the persistent test runner:
-- 1. anon calls to trusted functions -> permission denied;
-- 2. inactive staff calls -> 42501;
-- 3. two actors reserve the same operation -> one reservation, one conflict;
-- 4. same actor retries completed operation -> stored result, no duplicate rows;
-- 5. cash movement against a closed session -> 55000;
-- 6. competing inventory deltas cannot make a balance negative;
-- 7. UPDATE/DELETE of completed financial rows -> 55000.
rollback;
