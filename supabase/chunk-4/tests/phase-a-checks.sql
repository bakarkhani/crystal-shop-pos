-- =============================================================================
-- Crystal Shop POS · Chunk 4 · PHASE A CHECKS (TEST PROJECT ONLY)
-- STATUS: PREPARED, NOT EXECUTED.
--
-- Runs entirely inside BEGIN … ROLLBACK: the test rows, temporary objects and
-- staff changes it makes are all UNDONE at the end. It never commits.
-- Run it ONLY in the TEST project, after phase-a.sql and bootstrap-staff.template.sql.
--
-- How to read the result:
--   * Success: the last result grid shows "ALL PHASE A CHECKS PASSED".
--   * Failure: the editor stops with an error starting "FAIL[A-xx]" or "SETUP".
--     Nothing was saved, because the transaction never commits.
-- Assumes the TEST project has exactly ONE active owner, for the last-owner test.
--
-- Personas are simulated the way Supabase evaluates requests: SET LOCAL ROLE plus
-- the JWT claims that auth.uid() reads. No passwords or keys are used.
-- =============================================================================

begin;

-- >>> Replace the three placeholders with the TEST users' UIDs (Authentication → Users).
select set_config('chunk4.owner_id',  'PASTE-OWNER-USER-UID',   true);
select set_config('chunk4.staff1_id', 'PASTE-STAFF-1-USER-UID', true);
select set_config('chunk4.staff2_id', 'PASTE-STAFF-2-USER-UID', true);

do $$
begin
  begin
    perform current_setting('chunk4.owner_id')::uuid, current_setting('chunk4.staff1_id')::uuid,
            current_setting('chunk4.staff2_id')::uuid;
  exception when invalid_text_representation then
    raise exception 'SETUP: replace the three PASTE-… placeholders with real TEST user UIDs';
  end;
  if (select count(*) from public.staff
      where active and user_id in (current_setting('chunk4.owner_id')::uuid,
                                   current_setting('chunk4.staff1_id')::uuid,
                                   current_setting('chunk4.staff2_id')::uuid)) <> 3 then
    raise exception 'SETUP: the three ids must be ACTIVE staff rows (run the bootstrap first)';
  end if;
  if not exists (select 1 from public.staff where user_id = current_setting('chunk4.owner_id')::uuid and role = 'owner')
     or (select count(*) from public.staff where role = 'owner' and active) <> 1 then
    raise exception 'SETUP: expected exactly one active owner, and it must be chunk4.owner_id';
  end if;
end $$;

-- Fixtures (postgres; rolled back at the end)
insert into public.items (id, name, brand, category, size, price, note, active) values
  ('chunk4-test-active',   'Chunk4 Test Active',   'TestBrand', 'TestCat', 'M', 10, 'test row', true),
  ('chunk4-test-archived', 'Chunk4 Test Archived', 'TestBrand', 'TestCat', 'L', 20, 'test row', false);

-- A-01. The price-list function exposes exactly the approved columns
do $$
begin
  if (select array_to_string(proargnames, ',') from pg_proc
      where oid = 'public.get_public_price_list()'::regprocedure) <> 'name,brand,category,size,note,price' then
    raise exception 'FAIL[A-01]: get_public_price_list returns unexpected columns';
  end if;
end $$;

-- A-02. Default privileges: objects created LATER aren't auto-granted to anon/authenticated/PUBLIC
create table public.chunk4_tmp_default_acl (x int);
create function public.chunk4_tmp_default_fn() returns int language sql as 'select 1';
do $$
begin
  if has_table_privilege('anon', 'public.chunk4_tmp_default_acl', 'SELECT')
     or has_table_privilege('authenticated', 'public.chunk4_tmp_default_acl', 'SELECT') then
    raise exception 'FAIL[A-02]: new tables are still auto-granted to anon/authenticated';
  end if;
  if has_function_privilege('anon', 'public.chunk4_tmp_default_fn()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.chunk4_tmp_default_fn()', 'EXECUTE') then
    raise exception 'FAIL[A-02]: new functions are still auto-executable by anon/authenticated/PUBLIC';
  end if;
end $$;

-- ---------------------------------------------------------------- persona: anon
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

-- A-03. anon cannot read staff
do $$
declare ok boolean := false;
begin
  begin perform 1 from public.staff limit 1; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[A-03]: anon can read public.staff'; end if;
end $$;

-- A-04. anon cannot execute privileged functions
do $$
declare ok boolean;
begin
  ok := false; begin perform public.set_staff_member(gen_random_uuid(), 'x', 'staff', true); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[A-04a]: anon can execute set_staff_member'; end if;
  ok := false; begin perform public.require_staff(false); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[A-04b]: anon can execute require_staff'; end if;
  ok := false; begin perform public.is_owner(); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[A-04c]: anon can execute is_owner'; end if;
  ok := false; begin perform public.is_active_staff(); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[A-04d]: anon can execute is_active_staff'; end if;
end $$;

-- A-05. anon CAN read the public price list: active products only
do $$
begin
  if not exists (select 1 from public.get_public_price_list() where name = 'Chunk4 Test Active') then
    raise exception 'FAIL[A-05a]: active test product missing from the public price list';
  end if;
  if exists (select 1 from public.get_public_price_list() where name = 'Chunk4 Test Archived') then
    raise exception 'FAIL[A-05b]: archived product visible in the public price list';
  end if;
end $$;

-- A-06. TRANSITIONAL (expected during Phase A): anon can still read items via the legacy policy.
--       If this fails, Phase A removed legacy access it was supposed to keep.
do $$
begin
  if not exists (select 1 from public.items where id = 'chunk4-test-active') then
    raise exception 'FAIL[A-06]: legacy anon read of items no longer works. Phase A must not restrict items yet';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------- persona: staff 1
select set_config('request.jwt.claims', json_build_object('sub', current_setting('chunk4.staff1_id'), 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', current_setting('chunk4.staff1_id'), true);
set local role authenticated;

-- A-07. Staff sees only their own staff row; helper answers are correct
do $$
begin
  if (select count(*) from public.staff) <> 1
     or not exists (select 1 from public.staff where user_id = auth.uid()) then
    raise exception 'FAIL[A-07a]: staff should see exactly their own staff row';
  end if;
  if not public.is_active_staff() or public.is_owner() then
    raise exception 'FAIL[A-07b]: helpers wrong for staff (expected active_staff = true, owner = false)';
  end if;
end $$;

-- A-08. Staff cannot manage staff, and cannot call require_staff directly
do $$
declare ok boolean;
begin
  ok := false;
  begin perform public.set_staff_member(current_setting('chunk4.staff2_id')::uuid, 'x', 'staff', false);
  exception when insufficient_privilege then ok := (sqlerrm = 'not_authorized'); end;
  if not ok then raise exception 'FAIL[A-08a]: staff could call set_staff_member (or got an unexpected error)'; end if;
  ok := false; begin perform public.require_staff(false); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[A-08b]: authenticated can execute require_staff directly'; end if;
  -- A-08c. Staff cannot promote themselves
  ok := false;
  begin perform public.set_staff_member(auth.uid(), 'Me', 'owner', true);
  exception when insufficient_privilege then ok := (sqlerrm = 'not_authorized'); end;
  if not ok then raise exception 'FAIL[A-08c]: staff could promote themselves to owner'; end if;
  -- A-08d. Staff cannot write the staff table directly (no INSERT/UPDATE/DELETE/TRUNCATE grants)
  ok := false; begin update public.staff set role = 'owner' where user_id = auth.uid(); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[A-08d1]: staff could update the staff table'; end if;
  ok := false; begin insert into public.staff (user_id, display_name, role) values (auth.uid(), 'x', 'owner'); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[A-08d2]: staff could insert into the staff table'; end if;
  ok := false; begin delete from public.staff where user_id = auth.uid(); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[A-08d3]: staff could delete from the staff table'; end if;
  ok := false; begin truncate public.staff; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[A-08d4]: staff could truncate the staff table'; end if;
end $$;

-- A-09. sales.created_by defaults to the signed-in user (legacy insert path still open in Phase A)
insert into public.sales (id, date_iso, lines, total, amount_received, change)
values ('chunk4-test-sale-a', now(), '[]'::jsonb, 1, 1, 0);
do $$
begin
  if (select created_by from public.sales where id = 'chunk4-test-sale-a') is distinct from auth.uid() then
    raise exception 'FAIL[A-09]: sales.created_by did not default to auth.uid()';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------- persona: owner
select set_config('request.jwt.claims', json_build_object('sub', current_setting('chunk4.owner_id'), 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', current_setting('chunk4.owner_id'), true);
set local role authenticated;

-- A-10. Owner sees all staff rows and can deactivate a staff member
do $$
begin
  if (select count(*) from public.staff) < 3 then raise exception 'FAIL[A-10a]: owner should see all staff rows'; end if;
  perform public.set_staff_member(current_setting('chunk4.staff2_id')::uuid, 'Staff 2 (test)', 'staff', false);
  if (select active from public.staff where user_id = current_setting('chunk4.staff2_id')::uuid) then
    raise exception 'FAIL[A-10b]: owner could not deactivate staff 2';
  end if;
end $$;

-- A-11. The last active owner cannot be demoted or deactivated through the function
do $$
declare ok boolean;
begin
  ok := false;
  begin perform public.set_staff_member(auth.uid(), 'Owner', 'staff', true);
  exception when others then ok := sqlerrm like 'last_active_owner%'; end;
  if not ok then raise exception 'FAIL[A-11a]: the last active owner could be demoted'; end if;
  ok := false;
  begin perform public.set_staff_member(auth.uid(), 'Owner', 'owner', false);
  exception when others then ok := sqlerrm like 'last_active_owner%'; end;
  if not ok then raise exception 'FAIL[A-11b]: the last active owner could be deactivated'; end if;
end $$;

-- A-12. Input validation
do $$
declare ok boolean;
begin
  ok := false; begin perform public.set_staff_member(gen_random_uuid(), 'Nobody', 'staff', true);
  exception when others then ok := (sqlerrm = 'unknown_user'); end;
  if not ok then raise exception 'FAIL[A-12a]: unknown user id was accepted'; end if;
  ok := false; begin perform public.set_staff_member(current_setting('chunk4.staff1_id')::uuid, 'x', 'admin', true);
  exception when others then ok := (sqlerrm = 'invalid_role'); end;
  if not ok then raise exception 'FAIL[A-12b]: invalid role was accepted'; end if;
end $$;

reset role;

-- ---------------------------------------------------------------- persona: staff 2 (now disabled inside this test)
select set_config('request.jwt.claims', json_build_object('sub', current_setting('chunk4.staff2_id'), 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', current_setting('chunk4.staff2_id'), true);
set local role authenticated;

-- A-13. A disabled staff member is no longer active staff and can't manage staff
--       (their table access is removed in Phase B. See phase-b-checks.sql B-30/B-31)
do $$
declare ok boolean := false;
begin
  if public.is_active_staff() then raise exception 'FAIL[A-13a]: disabled staff still reported as active'; end if;
  begin perform public.set_staff_member(auth.uid(), 'x', 'owner', true);
  exception when insufficient_privilege then ok := (sqlerrm = 'not_authorized'); end;
  if not ok then raise exception 'FAIL[A-13b]: disabled staff could call set_staff_member'; end if;
end $$;

reset role;

-- A-14. Direct deletion of the last owner row is blocked, even for postgres
do $$
declare ok boolean := false;
begin
  begin delete from public.staff where user_id = current_setting('chunk4.owner_id')::uuid;
  exception when others then ok := sqlerrm like 'last_active_owner%'; end;
  if not ok then raise exception 'FAIL[A-14]: the last active owner row could be deleted'; end if;
end $$;

-- A-15. TRUNCATE of staff is blocked, even for postgres (TRUNCATE skips UPDATE/DELETE triggers)
do $$
declare ok boolean := false;
begin
  begin truncate public.staff;
  exception when others then ok := sqlerrm like 'last_active_owner%'; end;
  if not ok then raise exception 'FAIL[A-15]: public.staff could be truncated'; end if;
end $$;

-- A-16. The baseline backup schema is private and populated
do $$
begin
  if has_schema_privilege('anon', 'chunk4_backup', 'USAGE') or has_schema_privilege('authenticated', 'chunk4_backup', 'USAGE') then
    raise exception 'FAIL[A-16a]: chunk4_backup is reachable by anon/authenticated';
  end if;
  if not exists (select 1 from chunk4_backup.capture_info) then
    raise exception 'FAIL[A-16b]: the baseline capture is missing';
  end if;
end $$;

rollback;

-- Proves the rollback: no test rows or test staff changes may remain.
select case
         when exists (select 1 from public.items where id like 'chunk4-%')
           or exists (select 1 from public.sales where id like 'chunk4-%')
           or exists (select 1 from public.staff where display_name like '%(test)%' or not active)
           or to_regclass('public.chunk4_tmp_default_acl') is not null
         then 'WARNING: checks passed, but test data PERSISTED. The editor did not roll back. Clean up the chunk4-% rows and inactive staff by hand.'
         else 'ALL PHASE A CHECKS PASSED (verified: no test data persisted)'
       end as result;
