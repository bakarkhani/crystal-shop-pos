-- =============================================================================
-- Crystal Shop POS · Chunk 4 · BOOTSTRAP STAFF (TEMPLATE)
-- STATUS: TEMPLATE, NOT EXECUTED. It fails on purpose until you replace the placeholders.
--
-- When: after phase-a.sql, after creating the three users in
--       Dashboard → Authentication → Users ("Add user", email + password,
--       auto-confirm). Never type passwords into this file.
-- Why SQL and not set_staff_member()? That function requires a signed-in OWNER,
--       and no owner exists yet. The SQL Editor runs as postgres, which may
--       insert directly. Every later change goes through set_staff_member().
--
-- Steps:
--   1. In Authentication → Users, copy each user's "User UID".
--   2. Copy this file's text into the SQL Editor (don't save real ids into the repo).
--   3. Replace the three PASTE-… placeholders. Replace the display names if you like.
--   4. Run it. The owner row is listed first, and inserts don't trigger the last-owner check.
-- An unreplaced placeholder isn't a valid UUID, so the script stops with
-- "invalid input syntax for type uuid" and inserts nothing.
-- =============================================================================

begin;

insert into public.staff (user_id, display_name, role, active) values
  ('PASTE-OWNER-USER-UID'::uuid,   'Owner',   'owner', true),
  ('PASTE-STAFF-1-USER-UID'::uuid, 'Staff 1', 'staff', true),
  ('PASTE-STAFF-2-USER-UID'::uuid, 'Staff 2', 'staff', true)
on conflict (user_id) do nothing;   -- re-running never changes existing rows

commit;

-- Check (no emails shown): expected 1 owner, 2 staff, all active.
select role, active, count(*) from public.staff group by role, active order by role;
