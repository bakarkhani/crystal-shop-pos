-- Crystal Shop POS Phase 8D.1A shared trusted PostgreSQL infrastructure.
-- PREPARED ONLY. Apply only to the approved persistent synthetic database.
-- Depends on phase-8a/001_schema.sql, 004_domain_completion.sql, 002_security.sql.
-- This migration does not implement business endpoints and is not connected to
-- the application. Phase 8D.1B will build those endpoints on these helpers.

begin;

do $$
begin
  if to_regclass('public.operation_idempotency') is null
     or to_regclass('public.inventory_balances') is null
     or to_regclass('public.inventory_movements') is null
     or to_regclass('public.cash_movements') is null
     or to_regclass('public.register_sessions') is null
     or to_regclass('public.audit_events') is null then
    raise exception 'Phase 8D.1A prerequisite missing: apply Phase 8A schema/domain/security assets first';
  end if;
end $$;

-- Existing idempotency infrastructure is extended, not replaced.
alter table public.operation_idempotency
  add column if not exists status text not null default 'reserved',
  add column if not exists result jsonb,
  add column if not exists completed_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'operation_idempotency_status_check') then
    alter table public.operation_idempotency
      add constraint operation_idempotency_status_check
      check (status in ('reserved','completed'));
  end if;
end $$;

-- Reconcile rows created by the earlier Phase 8A shape before the constraint is used.
update public.operation_idempotency
set status = case when result_id is not null then 'completed' else 'reserved' end,
    completed_at = case when result_id is not null then coalesce(completed_at, created_at) else completed_at end
where status is null;

alter table public.register_reconciliations
  add column if not exists operation_id uuid;
create unique index if not exists register_reconciliations_operation_idx
  on public.register_reconciliations(operation_id)
  where operation_id is not null;

create index if not exists cash_movements_source_idx
  on public.cash_movements(source_type, source_id);
create index if not exists operation_idempotency_actor_idx
  on public.operation_idempotency(actor, operation_type, created_at);

-- Trusted authentication context. These helpers never accept an actor ID from
-- the client; the actor always comes from auth.uid().
create or replace function public.trusted_current_actor()
returns uuid
language sql stable security invoker
set search_path = pg_catalog, public, auth
as $$ select auth.uid() $$;

create or replace function public.trusted_require_active_staff()
returns uuid
language plpgsql stable security invoker
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null or not public.is_active_staff() then
    raise exception 'active staff authorization required' using errcode = '42501';
  end if;
  return v_actor;
end $$;

create or replace function public.trusted_require_owner()
returns uuid
language plpgsql stable security invoker
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null or not public.is_owner() then
    raise exception 'owner authorization required' using errcode = '42501';
  end if;
  return v_actor;
end $$;

-- One global lock primitive. All Phase 8D.1B functions must pass every row or
-- absent-row key they will use in one call; the helper sorts keys before taking
-- transaction-scoped advisory locks. This handles concurrent row creation
-- without serializing unrelated keys.
create or replace function public.trusted_lock_entities(p_keys text[])
returns void
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_key text;
begin
  if p_keys is null or cardinality(p_keys) = 0 then
    raise exception 'at least one lock key is required' using errcode = '22023';
  end if;
  for v_key in select distinct key from unnest(p_keys) as u(key) where key is not null order by key loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('crystal-shop-pos:' || v_key, 0));
  end loop;
end $$;

-- Common numeric validation. Monetary values are nonnegative with at most two
-- decimal places; quantities are positive with at most three decimal places.
create or replace function public.trusted_money(p_amount numeric, p_allow_zero boolean default false)
returns numeric
language plpgsql immutable security invoker
set search_path = pg_catalog, public
as $$
begin
  if p_amount is null or p_amount < 0 or (not p_allow_zero and p_amount = 0) or scale(p_amount) > 2 then
    raise exception 'invalid monetary amount' using errcode = '22023';
  end if;
  return round(p_amount, 2);
end $$;

create or replace function public.trusted_quantity(p_quantity numeric)
returns numeric
language plpgsql immutable security invoker
set search_path = pg_catalog, public
as $$
begin
  if p_quantity is null or p_quantity <= 0 or scale(p_quantity) > 3 then
    raise exception 'invalid positive quantity' using errcode = '22023';
  end if;
  return p_quantity;
end $$;

-- Canonical proportional allocation. The final row receives the remainder so
-- allocated cents always reconcile exactly to p_total.
create or replace function public.trusted_allocate_proportional(p_total numeric, p_weights numeric[])
returns table(line_no integer, allocated numeric)
language plpgsql immutable security invoker
set search_path = pg_catalog, public
as $$
declare v_total numeric := public.trusted_money(p_total, true); v_weight numeric := 0; v_allocated numeric := 0; v_index integer := 0; v_value numeric;
begin
  if p_weights is null or cardinality(p_weights) = 0 or exists (select 1 from unnest(p_weights) w where w is null or w < 0) then
    raise exception 'invalid allocation weights' using errcode = '22023';
  end if;
  select coalesce(sum(w),0) into v_weight from unnest(p_weights) w;
  if v_weight <= 0 then raise exception 'allocation weights must have a positive total' using errcode = '22023'; end if;
  foreach v_value in array p_weights loop
    v_index := v_index + 1;
    if v_index = cardinality(p_weights) then
      v_value := v_total - v_allocated;
    else
      v_value := round(v_total * v_value / v_weight, 2);
    end if;
    if v_value < 0 then raise exception 'allocation produced a negative value' using errcode = '22023'; end if;
    v_allocated := v_allocated + v_value;
    line_no := v_index; allocated := v_value; return next;
  end loop;
end $$;

-- Operation lifecycle. Reservation and completion are actor-bound and locked
-- before any business row is touched. A failed outer transaction rolls back
-- the reservation automatically.
create or replace function public.trusted_reserve_operation(
  p_operation_id uuid, p_operation_type text, p_request_fingerprint text
)
returns table(already_completed boolean, stored_result jsonb, reservation_state text)
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := public.trusted_require_active_staff(); v_row public.operation_idempotency%rowtype;
begin
  if p_operation_id is null or nullif(trim(p_operation_type),'') is null or nullif(p_request_fingerprint,'') is null then
    raise exception 'operation ID, type and fingerprint are required' using errcode = '22023';
  end if;
  perform public.trusted_lock_entities(array['operation:' || p_operation_id::text]);
  select * into v_row from public.operation_idempotency where operation_id = p_operation_id for update;
  if not found then
    insert into public.operation_idempotency(operation_id, operation_type, actor, request_fingerprint, status)
    values (p_operation_id, p_operation_type, v_actor, p_request_fingerprint, 'reserved');
    already_completed := false; stored_result := null; reservation_state := 'reserved'; return next; return;
  end if;
  if v_row.actor <> v_actor then raise exception 'operation is not available' using errcode = '42501'; end if;
  if v_row.operation_type <> p_operation_type or v_row.request_fingerprint <> p_request_fingerprint then
    raise exception 'operation ID was reused with a different request' using errcode = '23505';
  end if;
  already_completed := v_row.status = 'completed'; stored_result := v_row.result; reservation_state := v_row.status; return next;
end $$;

create or replace function public.trusted_complete_operation(
  p_operation_id uuid, p_result jsonb, p_result_type text default null, p_result_id text default null
)
returns void
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := public.trusted_require_active_staff(); v_count integer;
begin
  perform public.trusted_lock_entities(array['operation:' || p_operation_id::text]);
  update public.operation_idempotency
  set status = 'completed', result = coalesce(p_result, '{}'::jsonb), result_type = p_result_type,
      result_id = p_result_id, completed_at = clock_timestamp()
  where operation_id = p_operation_id and actor = v_actor and status = 'reserved';
  get diagnostics v_count = row_count;
  if v_count <> 1 then raise exception 'operation is not reserved by the current actor' using errcode = '42501'; end if;
end $$;

create or replace function public.trusted_record_audit(
  p_operation_id uuid, p_event_type text, p_entity_type text, p_entity_id text, p_details jsonb default '{}'::jsonb
)
returns bigint
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := public.trusted_require_active_staff(); v_id bigint;
begin
  insert into public.audit_events(actor, operation_id, event_type, entity_type, entity_id, details)
  values (v_actor, p_operation_id, p_event_type, p_entity_type, p_entity_id, coalesce(p_details,'{}'::jsonb))
  returning id into v_id;
  return v_id;
end $$;

-- Inventory mutation helper. It locks an absent-row key before attempting the
-- insert, then locks the balance and records an immutable movement.
create or replace function public.trusted_apply_inventory_delta(
  p_operation_id uuid, p_product_variant_id uuid, p_movement_type text,
  p_sealed_pack_delta numeric, p_loose_piece_delta numeric,
  p_individual_unit_delta numeric, p_reason text default null,
  p_source_type text default null, p_source_id text default null
)
returns public.inventory_balances
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := public.trusted_require_active_staff(); v_before public.inventory_balances%rowtype; v_after public.inventory_balances%rowtype; v_movement uuid;
begin
  if p_operation_id is null or p_product_variant_id is null or p_movement_type not in ('opening','received','pack_opened','adjustment','sale','return','supplier_return','damaged','missing') then
    raise exception 'invalid inventory movement request' using errcode = '22023';
  end if;
  if p_sealed_pack_delta is null or p_loose_piece_delta is null or p_individual_unit_delta is null then raise exception 'inventory deltas are required' using errcode = '22023'; end if;
  perform public.trusted_lock_entities(array['operation:' || p_operation_id::text, 'inventory:' || p_product_variant_id::text]);
  select * into v_before from public.inventory_balances where product_variant_id = p_product_variant_id for update;
  if not found then
    insert into public.inventory_balances(product_variant_id) values (p_product_variant_id) on conflict (product_variant_id) do nothing;
    select * into v_before from public.inventory_balances where product_variant_id = p_product_variant_id for update;
  end if;
  if v_before.sealed_packs + p_sealed_pack_delta < 0 or v_before.loose_pieces + p_loose_piece_delta < 0 or v_before.individual_units + p_individual_unit_delta < 0 then
    raise exception 'inventory cannot become negative' using errcode = '23514';
  end if;
  insert into public.inventory_movements(operation_id, product_variant_id, movement_type, sealed_pack_delta, loose_piece_delta, individual_unit_delta, previous_state, resulting_state, reason, source_type, source_id, actor)
  values (p_operation_id, p_product_variant_id, p_movement_type, p_sealed_pack_delta, p_loose_piece_delta, p_individual_unit_delta,
    jsonb_build_object('sealed_packs',v_before.sealed_packs,'loose_pieces',v_before.loose_pieces,'individual_units',v_before.individual_units),
    jsonb_build_object('sealed_packs',v_before.sealed_packs+p_sealed_pack_delta,'loose_pieces',v_before.loose_pieces+p_loose_piece_delta,'individual_units',v_before.individual_units+p_individual_unit_delta),
    p_reason, p_source_type, p_source_id, v_actor) returning id into v_movement;
  update public.inventory_balances set sealed_packs = sealed_packs + p_sealed_pack_delta, loose_pieces = loose_pieces + p_loose_piece_delta,
    individual_units = individual_units + p_individual_unit_delta, last_movement_id = v_movement, confirmation_status = 'confirmed', updated_at = clock_timestamp()
  where product_variant_id = p_product_variant_id returning * into v_after;
  return v_after;
end $$;

-- Register helper used by all future trusted business functions. It validates
-- source classification, open-session state, available cash and uniqueness.
create or replace function public.trusted_record_cash_movement(
  p_operation_id uuid, p_session_id uuid, p_movement_type text, p_amount numeric,
  p_signed_amount numeric, p_source_type text default null, p_source_id text default null,
  p_reason text default null
)
returns uuid
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := public.trusted_require_active_staff(); v_session public.register_sessions%rowtype; v_existing public.cash_movements%rowtype; v_id uuid; v_expected numeric;
begin
  if p_operation_id is null or p_session_id is null or p_movement_type not in ('opening','sale','refund','expense','deposit','withdrawal','supplier_payment','correction') then raise exception 'invalid cash movement request' using errcode = '22023'; end if;
  perform public.trusted_lock_entities(array['operation:' || p_operation_id::text, 'register:' || p_session_id::text]);
  select * into v_existing from public.cash_movements where operation_id = p_operation_id for update;
  if found then
    if v_existing.session_id <> p_session_id or v_existing.movement_type <> p_movement_type or v_existing.amount <> public.trusted_money(p_amount, true) or v_existing.signed_amount <> p_signed_amount or coalesce(v_existing.source_id,'') <> coalesce(p_source_id,'') then raise exception 'cash operation ID conflict' using errcode = '23505'; end if;
    return v_existing.id;
  end if;
  select * into v_session from public.register_sessions where id = p_session_id for update;
  if not found or v_session.status <> 'open' then raise exception 'register session is not open' using errcode = '55000'; end if;
  if p_amount is null or p_amount < 0 or p_signed_amount = 0 or abs(p_signed_amount) <> public.trusted_money(p_amount, true) then raise exception 'invalid cash amount' using errcode = '22023'; end if;
  if p_movement_type in ('sale','deposit','opening') and p_signed_amount < 0 then raise exception 'cash movement sign is invalid' using errcode = '22023'; end if;
  if p_movement_type in ('refund','expense','withdrawal','supplier_payment') and p_signed_amount > 0 then raise exception 'cash movement sign is invalid' using errcode = '22023'; end if;
  if p_movement_type in ('sale','refund','expense','supplier_payment') and (p_source_type is null or p_source_id is null) then raise exception 'linked cash source is required' using errcode = '22023'; end if;
  v_expected := v_session.opening_cash + coalesce((select sum(signed_amount) from public.cash_movements where session_id = p_session_id),0);
  if p_signed_amount < 0 and v_expected < abs(p_signed_amount) then raise exception 'insufficient register cash' using errcode = '23514'; end if;
  insert into public.cash_movements(operation_id, session_id, movement_type, amount, signed_amount, source_type, source_id, reason, actor)
  values (p_operation_id, p_session_id, p_movement_type, public.trusted_money(p_amount, true), p_signed_amount, p_source_type, p_source_id, p_reason, v_actor)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.trusted_expected_cash(p_session_id uuid)
returns numeric
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select rs.opening_cash + coalesce(sum(cm.signed_amount),0)
  from public.register_sessions rs left join public.cash_movements cm on cm.session_id = rs.id
  where rs.id = p_session_id group by rs.id, rs.opening_cash
$$;

create or replace function public.trusted_close_register(
  p_operation_id uuid, p_session_id uuid, p_counted_cash numeric, p_reason text default null
)
returns public.register_reconciliations
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare v_actor uuid := public.trusted_require_owner(); v_session public.register_sessions%rowtype; v_expected numeric; v_counted numeric; v_diff numeric; v_reconciliation public.register_reconciliations%rowtype;
begin
  perform public.trusted_lock_entities(array['operation:' || p_operation_id::text, 'register:' || p_session_id::text]);
  select * into v_session from public.register_sessions where id = p_session_id for update;
  if not found or v_session.status <> 'open' then raise exception 'register session is not open' using errcode = '55000'; end if;
  v_counted := public.trusted_money(p_counted_cash, true); v_expected := public.trusted_expected_cash(p_session_id); v_diff := v_counted - v_expected;
  if v_diff <> 0 and nullif(trim(p_reason),'') is null then raise exception 'discrepancy reason is required' using errcode = '22023'; end if;
  update public.register_sessions set status='closed', actual_closing_cash=v_counted, expected_closing_cash=v_expected, discrepancy=v_diff, closed_by=v_actor, closed_at=clock_timestamp() where id=p_session_id;
  insert into public.register_reconciliations(operation_id, session_id, expected_cash, counted_cash, discrepancy, reason, actor)
  values (p_operation_id, p_session_id, v_expected, v_counted, v_diff, nullif(trim(p_reason),''), v_actor) returning * into v_reconciliation;
  return v_reconciliation;
end $$;

-- Immutable operational history. Draft purchase invoices and approved fix-forward
-- workflows remain mutable; finalized financial rows are protected.
create or replace function public.trusted_immutable_history()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$ begin raise exception '% records are immutable', tg_table_name using errcode = '55000'; end $$;

do $$
declare v_table text;
begin
  foreach v_table in array array['inventory_movements','supplier_payments','customer_returns','return_lines','refunds','expenses','cash_movements','register_reconciliations','audit_events'] loop
    execute format('drop trigger if exists %I on public.%I', 'trusted_immutable_' || v_table, v_table);
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.trusted_immutable_history()', 'trusted_immutable_' || v_table, v_table);
  end loop;
end $$;

create or replace function public.trusted_protect_finalized_invoice()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$ begin if tg_op = 'DELETE' or old.status <> 'draft' then raise exception 'finalized purchase invoices are immutable' using errcode = '55000'; end if; return new; end $$;
drop trigger if exists trusted_protect_purchase_invoice on public.purchase_invoices;
create trigger trusted_protect_purchase_invoice before update or delete on public.purchase_invoices for each row execute function public.trusted_protect_finalized_invoice();

-- New helpers are callable only by future SECURITY DEFINER business functions.
revoke all on function public.trusted_current_actor() from public, anon, authenticated;
revoke all on function public.trusted_require_active_staff() from public, anon, authenticated;
revoke all on function public.trusted_require_owner() from public, anon, authenticated;
revoke all on function public.trusted_lock_entities(text[]) from public, anon, authenticated;
revoke all on function public.trusted_money(numeric, boolean) from public, anon, authenticated;
revoke all on function public.trusted_quantity(numeric) from public, anon, authenticated;
revoke all on function public.trusted_allocate_proportional(numeric, numeric[]) from public, anon, authenticated;
revoke all on function public.trusted_reserve_operation(uuid, text, text) from public, anon, authenticated;
revoke all on function public.trusted_complete_operation(uuid, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.trusted_record_audit(uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.trusted_apply_inventory_delta(uuid, uuid, text, numeric, numeric, numeric, text, text, text) from public, anon, authenticated;
revoke all on function public.trusted_record_cash_movement(uuid, uuid, text, numeric, numeric, text, text, text) from public, anon, authenticated;
revoke all on function public.trusted_expected_cash(uuid) from public, anon, authenticated;
revoke all on function public.trusted_close_register(uuid, uuid, numeric, text) from public, anon, authenticated;
revoke all on function public.trusted_immutable_history() from public, anon, authenticated;
revoke all on function public.trusted_protect_finalized_invoice() from public, anon, authenticated;

commit;
