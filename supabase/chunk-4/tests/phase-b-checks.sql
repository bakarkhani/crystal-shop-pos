-- =============================================================================
-- Crystal Shop POS · Chunk 4 · PHASE B CHECKS (TEST PROJECT ONLY)
-- STATUS: PREPARED, NOT EXECUTED.
--
-- Runs entirely inside BEGIN … ROLLBACK and never commits. Every test row and
-- staff change is undone. Run it ONLY in the TEST project, after phase-b.sql.
-- Success: the last result shows "ALL PHASE B CHECKS PASSED".
-- Failure: the editor stops with "FAIL[B-xx]" or "SETUP". Nothing was saved.
-- Assumes exactly ONE active owner (the last-owner test).
-- =============================================================================

begin;

-- >>> Replace the three placeholders with the TEST users' UIDs.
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
    raise exception 'SETUP: the three ids must be ACTIVE staff rows';
  end if;
  if (select count(*) from public.staff where role = 'owner' and active) <> 1
     or not exists (select 1 from public.staff where user_id = current_setting('chunk4.owner_id')::uuid and role = 'owner') then
    raise exception 'SETUP: expected exactly one active owner, and it must be chunk4.owner_id';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and policyname in ('Allow all on items', 'Allow all on sales')) then
    raise exception 'SETUP: legacy open policies still exist. Phase B is not applied';
  end if;
end $$;

-- Fixtures (postgres; rolled back)
insert into public.items (id, name, brand, category, size, price, note, active) values
  ('chunk4-test-active',   'Chunk4 Test Active',   'TestBrand', 'TestCat', 'M', 10, 'test row', true),
  ('chunk4-test-archived', 'Chunk4 Test Archived', 'TestBrand', 'TestCat', 'L', 20, 'test row', false);
insert into public.sales (id, date_iso, lines, total, amount_received, change, created_by)
values ('chunk4-test-sale-existing', now(), '[]'::jsonb, 100, 100, 0, current_setting('chunk4.owner_id')::uuid);

-- ---------------------------------------------------------------- persona: anon (public visitor)
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

-- B-01..B-07. anon has no access to the underlying tables
do $$
declare ok boolean;
begin
  ok := false; begin perform 1 from public.items limit 1; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-01]: anon can read items'; end if;
  ok := false; begin perform 1 from public.sales limit 1; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-02]: anon can read sales'; end if;
  ok := false; begin insert into public.items (id, name, price) values ('chunk4-anon', 'x', 1); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-03]: anon can insert items'; end if;
  ok := false; begin insert into public.sales (id, lines, total) values ('chunk4-anon', '[]', 1); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-04]: anon can insert sales'; end if;
  ok := false; begin update public.items set price = 0 where id = 'chunk4-test-active'; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-05]: anon can update items'; end if;
  ok := false; begin delete from public.sales where id = 'chunk4-test-sale-existing'; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-06]: anon can delete sales'; end if;
  ok := false; begin perform 1 from public.staff limit 1; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-07]: anon can read staff'; end if;
end $$;

-- B-08. anon can read ONLY the approved public price list (active products)
do $$
begin
  if not exists (select 1 from public.get_public_price_list() where name = 'Chunk4 Test Active') then
    raise exception 'FAIL[B-08a]: public price list does not show the active product';
  end if;
  if exists (select 1 from public.get_public_price_list() where name = 'Chunk4 Test Archived') then
    raise exception 'FAIL[B-08b]: public price list shows an archived product';
  end if;
end $$;

-- B-09. anon cannot execute privileged functions
do $$
declare ok boolean;
begin
  ok := false; begin perform public.set_staff_member(gen_random_uuid(), 'x', 'staff', true); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-09a]: anon can execute set_staff_member'; end if;
  ok := false; begin perform public.require_staff(false); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-09b]: anon can execute require_staff'; end if;
  ok := false; begin perform public.is_owner(); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-09c]: anon can execute is_owner'; end if;
end $$;

reset role;

-- ---------------------------------------------------------------- persona: signed in, but NOT a staff member
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', (current_setting('request.jwt.claims')::jsonb ->> 'sub'), true);
set local role authenticated;

-- B-10/B-11. Any Auth user without an active staff row sees nothing and can insert nothing
do $$
declare ok boolean := false;
begin
  if exists (select 1 from public.items) or exists (select 1 from public.sales) then
    raise exception 'FAIL[B-10]: a non-staff authenticated user can read items or sales';
  end if;
  begin insert into public.sales (id, lines, total) values ('chunk4-nonstaff', '[]', 1);
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-11]: a non-staff authenticated user can insert a sale'; end if;
end $$;

reset role;

-- ---------------------------------------------------------------- persona: staff 1
select set_config('request.jwt.claims', json_build_object('sub', current_setting('chunk4.staff1_id'), 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', current_setting('chunk4.staff1_id'), true);
set local role authenticated;

do $$
declare ok boolean; n int;
begin
  -- B-12. Staff can read products
  if not exists (select 1 from public.items where id = 'chunk4-test-active') then
    raise exception 'FAIL[B-12]: staff cannot read products';
  end if;
  -- B-13. Staff cannot create products
  ok := false; begin insert into public.items (id, name, price) values ('chunk4-staff-item', 'x', 1); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-13]: staff can create products'; end if;
  -- B-14. Staff cannot update products (RLS filters the row: 0 rows updated)
  update public.items set price = 999 where id = 'chunk4-test-active';
  get diagnostics n = row_count;
  if n <> 0 or (select price from public.items where id = 'chunk4-test-active') <> 10 then
    raise exception 'FAIL[B-14]: staff changed a product price';
  end if;
  -- B-14b. Staff cannot overwrite products through an upsert
  ok := false;
  begin
    insert into public.items (id, name, price) values ('chunk4-test-active', 'Overwritten', 1)
    on conflict (id) do update set name = excluded.name, price = excluded.price;
  exception when insufficient_privilege then ok := true; end;
  if not ok or (select name from public.items where id = 'chunk4-test-active') <> 'Chunk4 Test Active' then
    raise exception 'FAIL[B-14b]: staff overwrote a product via upsert';
  end if;
  -- B-15. Staff cannot delete products
  ok := false; begin delete from public.items where id = 'chunk4-test-active'; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-15]: staff can delete products'; end if;
end $$;

-- B-16. Staff can create a sale; created_by is the caller
insert into public.sales (id, date_iso, lines, total, amount_received, change)
values ('chunk4-test-sale-new', now(), '[{"itemId":"chunk4-test-active","qty":1}]'::jsonb, 10, 10, 0);

do $$
declare ok boolean; n int;
begin
  if (select created_by from public.sales where id = 'chunk4-test-sale-new') is distinct from auth.uid() then
    raise exception 'FAIL[B-16]: created_by is not the staff member who inserted the sale';
  end if;
  -- B-17. A duplicate sale id with "ignore duplicates" (the planned app upload) changes nothing
  insert into public.sales (id, date_iso, lines, total, amount_received, change)
  values ('chunk4-test-sale-existing', now(), '[]'::jsonb, 1, 1, 0)
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  if n <> 0 or (select total from public.sales where id = 'chunk4-test-sale-existing') <> 100 then
    raise exception 'FAIL[B-17]: a duplicate sale id changed the existing sale';
  end if;
  -- B-17b. A plain duplicate insert fails with unique_violation (never overwrites)
  ok := false;
  begin insert into public.sales (id, lines, total) values ('chunk4-test-sale-existing', '[]', 1);
  exception when unique_violation then ok := true; end;
  if not ok then raise exception 'FAIL[B-17b]: a duplicate sale id did not raise unique_violation'; end if;
  -- B-17c. The old "merge duplicates" upsert can't overwrite a sale (no UPDATE privilege)
  ok := false;
  begin
    insert into public.sales (id, lines, total) values ('chunk4-test-sale-existing', '[]', 1)
    on conflict (id) do update set total = excluded.total;
  exception when insufficient_privilege then ok := true; end;
  if not ok or (select total from public.sales where id = 'chunk4-test-sale-existing') <> 100 then
    raise exception 'FAIL[B-17c]: an upsert overwrote an existing sale';
  end if;
  -- B-18/B-19. Staff cannot edit or delete existing sales
  ok := false; begin update public.sales set total = 0 where id = 'chunk4-test-sale-existing'; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-18]: staff can update a sale'; end if;
  ok := false; begin delete from public.sales where id = 'chunk4-test-sale-existing'; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-19]: staff can delete a sale'; end if;
  -- B-20. Staff cannot set created_by themselves (no column privilege), so no impersonation
  ok := false;
  begin insert into public.sales (id, lines, total, created_by) values ('chunk4-spoof', '[]', 1, current_setting('chunk4.owner_id')::uuid);
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-20]: staff could set created_by'; end if;
  -- B-21. Staff cannot manage staff
  ok := false;
  begin perform public.set_staff_member(current_setting('chunk4.staff2_id')::uuid, 'x', 'staff', false);
  exception when insufficient_privilege then ok := (sqlerrm = 'not_authorized'); end;
  if not ok then raise exception 'FAIL[B-21]: staff can call set_staff_member'; end if;
  -- B-34. Staff cannot TRUNCATE products or sales
  ok := false; begin truncate public.sales; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-34a]: staff can truncate sales'; end if;
  ok := false; begin truncate public.items; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-34b]: staff can truncate items'; end if;
  -- B-35. Staff cannot archive or re-activate products (owner-only UPDATE: 0 rows)
  update public.items set active = false where id = 'chunk4-test-active';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL[B-35]: staff changed a product''s active flag'; end if;
end $$;

reset role;

-- ---------------------------------------------------------------- persona: owner
select set_config('request.jwt.claims', json_build_object('sub', current_setting('chunk4.owner_id'), 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', current_setting('chunk4.owner_id'), true);
set local role authenticated;

do $$
declare ok boolean; n int;
begin
  -- B-22. Owner can create a product
  begin
    insert into public.items (id, name, brand, category, size, price, note) values ('chunk4-owner-item', 'Owner Item', 'B', 'TestCat', '', 5, '');
  exception when others then
    raise exception 'FAIL[B-22]: owner could not create a product: %', sqlerrm;
  end;
  -- B-23. Owner can update a product
  update public.items set price = 11 where id = 'chunk4-test-active';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL[B-23]: owner could not update a product'; end if;
  -- B-23b. Owner upsert that includes id in the SET list (as the app's push does) works without changing the id
  insert into public.items (id, name, price) values ('chunk4-test-active', 'Chunk4 Test Active', 12)
  on conflict (id) do update set id = excluded.id, name = excluded.name, price = excluded.price;
  if (select price from public.items where id = 'chunk4-test-active') <> 12 then
    raise exception 'FAIL[B-23b]: owner upsert did not update the product';
  end if;
  -- B-24. Product ids are immutable
  ok := false;
  begin update public.items set id = 'chunk4-renamed' where id = 'chunk4-test-active';
  exception when others then ok := sqlerrm like 'item_id_immutable%'; end;
  if not ok then raise exception 'FAIL[B-24]: a product id could be changed'; end if;
  -- B-25. Nobody hard-deletes products, not even the owner
  ok := false; begin delete from public.items where id = 'chunk4-owner-item'; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-25]: owner can hard-delete a product'; end if;
  -- B-26. Owner archives a product (soft delete)
  update public.items set active = false where id = 'chunk4-owner-item';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL[B-26]: owner could not archive a product'; end if;
  -- B-27. Owner cannot edit or delete existing sales either
  ok := false; begin update public.sales set total = 0 where id = 'chunk4-test-sale-existing'; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-27a]: owner can update a sale'; end if;
  ok := false; begin delete from public.sales where id = 'chunk4-test-sale-existing'; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-27b]: owner can delete a sale'; end if;
  -- B-28. Owner sees all staff and can deactivate staff 2
  if (select count(*) from public.staff) < 3 then raise exception 'FAIL[B-28a]: owner should see all staff rows'; end if;
  perform public.set_staff_member(current_setting('chunk4.staff2_id')::uuid, 'Staff 2 (test)', 'staff', false);
  -- B-32. The last active owner cannot be demoted
  ok := false;
  begin perform public.set_staff_member(auth.uid(), 'Owner', 'staff', true);
  exception when others then ok := sqlerrm like 'last_active_owner%'; end;
  if not ok then raise exception 'FAIL[B-32]: the last active owner could be demoted'; end if;
end $$;

reset role;

-- ---------------------------------------------------------------- persona: staff 2 (disabled by the owner above)
select set_config('request.jwt.claims', json_build_object('sub', current_setting('chunk4.staff2_id'), 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', current_setting('chunk4.staff2_id'), true);
set local role authenticated;

-- B-30/B-31. A disabled staff member loses access immediately
do $$
declare ok boolean := false;
begin
  if exists (select 1 from public.items) or exists (select 1 from public.sales) then
    raise exception 'FAIL[B-30]: disabled staff can still read products or sales';
  end if;
  begin insert into public.sales (id, lines, total) values ('chunk4-disabled', '[]', 1);
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FAIL[B-31]: disabled staff can still create a sale'; end if;
end $$;

reset role;

-- ---------------------------------------------------------------- persona: anon again
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

-- B-33. The product archived by the owner has left the public price list
do $$
begin
  if exists (select 1 from public.get_public_price_list() where name = 'Owner Item') then
    raise exception 'FAIL[B-33]: an archived product is still in the public price list';
  end if;
end $$;

reset role;
rollback;

-- Proves the rollback: no test rows or test staff changes may remain.
select case
         when exists (select 1 from public.items where id like 'chunk4-%')
           or exists (select 1 from public.sales where id like 'chunk4-%')
           or exists (select 1 from public.staff where display_name like '%(test)%' or not active)
         then 'WARNING: checks passed, but test data PERSISTED. The editor did not roll back. Clean up the chunk4-% rows and inactive staff by hand.'
         else 'ALL PHASE B CHECKS PASSED (verified: no test data persisted)'
       end as result;
