\set ON_ERROR_STOP on
set application_name='phase8d3-close-holder';
set statement_timeout='25s';
set lock_timeout='20s';
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"72000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select pg_advisory_xact_lock(hashtextextended('crystal-shop-pos:register:72000000-0000-0000-0000-000000000010',0));
select pg_sleep(10);
select public.trusted_close_register('{"operation_id":"72000000-0000-0000-0000-000000000020","session_id":"72000000-0000-0000-0000-000000000010","counted_cash":30}');
commit;
