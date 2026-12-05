-- Read-only current register projection for active owners and cashiers.
begin;

do $$
begin
  if to_regclass('public.register_sessions') is null
     or to_regclass('public.cash_movements') is null
     or to_regclass('public.register_reconciliations') is null
     or to_regprocedure('public.trusted_expected_cash(uuid)') is null
     or to_regprocedure('public.trusted_require_active_staff()') is null
     or to_regprocedure('public.is_owner()') is null then
    raise exception 'current register read prerequisites are missing';
  end if;
end $$;

create or replace function public.get_current_register()
returns jsonb
language plpgsql stable security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_session public.register_sessions%rowtype;
  v_owner boolean := public.is_owner();
  v_expected numeric;
  v_movements jsonb := '[]'::jsonb;
  v_reconciliation jsonb;
begin
  perform public.trusted_require_active_staff();

  select * into v_session
  from public.register_sessions
  where status = 'open'
  order by opened_at desc, id
  limit 1;

  if not found then
    select * into v_session
    from public.register_sessions
    order by opened_at desc, id
    limit 1;
  end if;

  if v_session.id is null then
    return jsonb_build_object(
      'session', null,
      'expected_cash', null,
      'movements', v_movements,
      'reconciliation', null
    );
  end if;

  if v_session.status = 'open' then
    v_expected := public.trusted_expected_cash(v_session.id);
  elsif v_owner then
    v_expected := v_session.expected_closing_cash;
  end if;

  if v_owner then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', cm.id,
      'movement_type', cm.movement_type,
      'signed_amount', cm.signed_amount,
      'created_at', cm.created_at
    ) order by cm.created_at, cm.id), '[]'::jsonb)
    into v_movements
    from public.cash_movements cm
    where cm.session_id = v_session.id;

    select jsonb_build_object(
      'expected_cash', rr.expected_cash,
      'counted_cash', rr.counted_cash,
      'discrepancy', rr.discrepancy,
      'reason', rr.reason,
      'created_at', rr.created_at
    )
    into v_reconciliation
    from public.register_reconciliations rr
    where rr.session_id = v_session.id;
  end if;

  return jsonb_build_object(
    'session', jsonb_build_object(
      'id', v_session.id,
      'register_reference', v_session.register_reference,
      'opening_cash', v_session.opening_cash,
      'opened_at', v_session.opened_at,
      'status', v_session.status,
      'actual_closing_cash', case when v_owner then v_session.actual_closing_cash end,
      'expected_closing_cash', case when v_owner then v_session.expected_closing_cash end,
      'discrepancy', case when v_owner then v_session.discrepancy end,
      'closed_at', case when v_owner then v_session.closed_at end
    ),
    'expected_cash', v_expected,
    'movements', v_movements,
    'reconciliation', v_reconciliation
  );
end $$;

revoke all on function public.get_current_register() from public, anon, authenticated, service_role;
grant execute on function public.get_current_register() to authenticated;
comment on function public.get_current_register() is
  'Read-only current register projection; active staff may read session and expected cash, owners alone receive movement and reconciliation details.';

commit;
