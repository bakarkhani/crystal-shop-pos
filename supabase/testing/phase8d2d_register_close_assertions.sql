\set ON_ERROR_STOP on
begin;
do $$
declare v_session uuid; v_reconciliations integer; v_movements integer; v_expected numeric;
begin
 select id into v_session from public.register_sessions where register_reference='8d2d-register-close' and status='closed' order by closed_at desc limit 1;
 if v_session is null then raise exception 'register close race produced no closed session'; end if;
 select count(*) into v_reconciliations from public.register_reconciliations where session_id=v_session;
 if v_reconciliations<>1 then raise exception 'register close race expected one reconciliation, observed %',v_reconciliations; end if;
 select count(*) into v_movements from public.cash_movements where session_id=v_session and movement_type='withdrawal';
 select expected_cash into v_expected from public.register_reconciliations where session_id=v_session;
 if v_movements>1 then raise exception 'register close race duplicated withdrawal'; end if;
 if v_movements=0 and v_expected<>20 then raise exception 'close-before-movement expected 20, observed %',v_expected; end if;
 if v_movements=1 and v_expected<>19 then raise exception 'movement-before-close expected 19, observed %',v_expected; end if;
end $$;
rollback;
