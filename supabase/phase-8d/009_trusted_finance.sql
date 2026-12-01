-- Phase 8D.1B.4: trusted expenses and register operations.
-- PREPARED ONLY. Depends on 005 and the business migrations above.
begin;

create or replace function public.trusted_open_register(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_active_staff(); v_op uuid:=(p_request->>'operation_id')::uuid; v_ref text:=nullif(trim(p_request->>'register_reference'),''); v_open numeric:=public.trusted_money((p_request->>'opening_cash')::numeric,true); v_id uuid:=gen_random_uuid(); v_reserved record; v_result jsonb;
begin
  if v_op is null or v_ref is null then raise exception 'invalid register opening request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'register.open',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  perform public.trusted_lock_entities(array['register-reference:'||v_ref]); if exists(select 1 from public.register_sessions where register_reference=v_ref and status='open') then raise exception 'active register session already exists' using errcode='23505'; end if;
  insert into public.register_sessions(id,register_reference,opening_cash,opened_by,status) values(v_id,v_ref,v_open,v_actor,'open');
  perform public.trusted_record_cash_movement(v_op,v_id,'opening',v_open,v_open,'register_session',v_id::text,'opening cash');
  v_result:=jsonb_build_object('session_id',v_id,'register_reference',v_ref,'opening_cash',v_open); perform public.trusted_record_audit(v_op,'register_open','register_session',v_id::text,'{}'); perform public.trusted_complete_operation(v_op,v_result,'register_session',v_id::text); return v_result;
end $$;

create or replace function public.trusted_record_expense(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_cat uuid:=(p_request->>'category_id')::uuid; v_amount numeric:=public.trusted_money((p_request->>'amount')::numeric); v_method text:=coalesce(p_request->>'payment_method','bank'); v_session uuid:=nullif(p_request->>'register_session_id','')::uuid; v_name text; v_id uuid:=gen_random_uuid(); v_reserved record; v_result jsonb;
begin
  if v_op is null or v_cat is null or nullif(trim(p_request->>'description'),'') is null or v_method not in ('cash','bank','digital') then raise exception 'invalid expense request' using errcode='22023'; end if;
  if v_method='cash' and v_session is null then raise exception 'cash expense requires register session' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'expense.record',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  select name into v_name from public.expense_categories where id=v_cat and active for share; if not found then raise exception 'active expense category is required' using errcode='22023'; end if;
  insert into public.expenses(id,operation_id,category_id,category_snapshot,description,amount,expense_date,payment_method,register_session_id,actor) values(v_id,v_op,v_cat,v_name,p_request->>'description',v_amount,current_date,v_method,case when v_method='cash' then v_session else null end,v_actor);
  if v_method='cash' then perform public.trusted_record_cash_movement(v_op,v_session,'expense',v_amount,-v_amount,'expense',v_id::text,p_request->>'description'); end if;
  perform public.trusted_record_audit(v_op,'expense','expense',v_id::text,jsonb_build_object('category',v_name,'amount',v_amount)); v_result:=jsonb_build_object('expense_id',v_id,'amount',v_amount,'payment_method',v_method); perform public.trusted_complete_operation(v_op,v_result,'expense',v_id::text); return v_result;
end $$;

create or replace function public.trusted_create_expense_category(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_name text:=nullif(trim(p_request->>'name'),''); v_id uuid:=gen_random_uuid(); v_reserved record; v_result jsonb;
begin
  if v_op is null or v_name is null then raise exception 'expense category name is required' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'expense_category.create',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  insert into public.expense_categories(id,name) values(v_id,v_name); v_result:=jsonb_build_object('category_id',v_id,'name',v_name); perform public.trusted_record_audit(v_op,'expense_category_create','expense_category',v_id::text,'{}'); perform public.trusted_complete_operation(v_op,v_result,'expense_category',v_id::text); return v_result;
end $$;

create or replace function public.trusted_archive_expense_category(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_id uuid:=(p_request->>'category_id')::uuid; v_reserved record; v_result jsonb;
begin
  if v_op is null or v_id is null then raise exception 'expense category archive request is invalid' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'expense_category.archive',md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  update public.expense_categories set active=false where id=v_id and active; if not found then raise exception 'active expense category is required' using errcode='22023'; end if;
  v_result:=jsonb_build_object('category_id',v_id,'active',false); perform public.trusted_record_audit(v_op,'expense_category_archive','expense_category',v_id::text,'{}'); perform public.trusted_complete_operation(v_op,v_result,'expense_category',v_id::text); return v_result;
end $$;

create or replace function public.trusted_cash_adjustment(p_request jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth as $$
declare v_actor uuid:=public.trusted_require_owner(); v_op uuid:=(p_request->>'operation_id')::uuid; v_session uuid:=(p_request->>'session_id')::uuid; v_type text:=p_request->>'movement_type'; v_amount numeric:=public.trusted_money((p_request->>'amount')::numeric); v_reason text:=nullif(trim(p_request->>'reason'),''); v_reserved record; v_id uuid; v_result jsonb;
begin
  if v_op is null or v_session is null or v_type not in ('deposit','withdrawal') or v_reason is null then raise exception 'invalid cash adjustment request' using errcode='22023'; end if;
  select * into v_reserved from public.trusted_reserve_operation(v_op,'register.'||v_type,md5(p_request::text)); if v_reserved.already_completed then return v_reserved.stored_result; end if;
  v_id:=public.trusted_record_cash_movement(v_op,v_session,v_type,v_amount,case when v_type='deposit' then v_amount else -v_amount end,'manual_cash',v_session::text,v_reason); perform public.trusted_record_audit(v_op,'cash_'||v_type,'register_session',v_session::text,jsonb_build_object('amount',v_amount,'reason',v_reason)); v_result:=jsonb_build_object('movement_id',v_id,'session_id',v_session,'amount',v_amount,'movement_type',v_type); perform public.trusted_complete_operation(v_op,v_result,'cash_movement',v_id::text); return v_result;
end $$;

-- The shared close helper is an intentional trusted RPC boundary after 010.
commit;
