\set ON_ERROR_STOP on
do $$ begin
  if (select count(*) from public.register_reconciliations where session_id='72000000-0000-0000-0000-000000000010') <> 1 then raise exception 'concurrent close expected one reconciliation'; end if;
  if (select count(*) from public.audit_events where event_type='register_close' and entity_id='72000000-0000-0000-0000-000000000010') <> 1 then raise exception 'concurrent close expected one audit'; end if;
  if (select count(*) from public.operation_idempotency where operation_id in ('72000000-0000-0000-0000-000000000020','72000000-0000-0000-0000-000000000021')) <> 1 then raise exception 'losing concurrent close left an operation record'; end if;
  if not exists(select 1 from public.register_sessions where id='72000000-0000-0000-0000-000000000010' and status='closed' and expected_closing_cash=30 and discrepancy=0) then raise exception 'concurrent close final session state is incorrect'; end if;
end $$;
\echo PHASE 8D.3 MIGRATION 017 CONCURRENCY ASSERTIONS: PASS
