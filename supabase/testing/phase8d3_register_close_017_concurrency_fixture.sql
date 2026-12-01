\set ON_ERROR_STOP on
insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values ('72000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','close-race-owner@acceptance.invalid','',now(),'{}','{}',now(),now())
on conflict(id) do nothing;
insert into public.staff(user_id,display_name,role,active)
values ('72000000-0000-0000-0000-000000000001','Register Race Owner','owner',true)
on conflict(user_id) do update set role='owner',active=true;
insert into public.register_sessions(id,register_reference,opening_cash,opened_by,status)
values ('72000000-0000-0000-0000-000000000010','8d3-close-concurrent',30,'72000000-0000-0000-0000-000000000001','open');
