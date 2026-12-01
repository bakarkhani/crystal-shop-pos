-- Disposable local-test baseline only. Never run against production.
begin;
create extension if not exists pgcrypto;
create schema if not exists auth;
create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub',true),'')::uuid,
    nullif((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub'),'')::uuid
  );
$$;
create table if not exists public.items(id text primary key,name text not null,brand text,category text,size text,price numeric not null default 0,note text,updated_at timestamptz default now(),active boolean not null default true);
create table if not exists public.sales(id text primary key,date_iso timestamptz not null default now(),lines jsonb not null,total numeric not null,amount_received numeric,change numeric,created_at timestamptz default now(),created_by uuid);
create table if not exists public.staff(user_id uuid primary key,display_name text not null,role text not null check(role in ('owner','staff')),active boolean not null default true,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
alter table public.items enable row level security;
alter table public.sales enable row level security;
alter table public.staff enable row level security;
revoke all on all tables in schema public from anon,authenticated;
create or replace function public.is_active_staff() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.staff where user_id=auth.uid() and active); $$;
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.staff where user_id=auth.uid() and active and role='owner'); $$;
grant execute on function public.is_active_staff() to authenticated;
grant execute on function public.is_owner() to authenticated;
insert into public.items(id,name,brand,category,size,price,note,updated_at,active) values
 ('legacy-synthetic','Synthetic Legacy Product','Legacy Brand','Legacy Category','Legacy Size',100,'Synthetic preservation fixture','2024-01-02T03:04:05Z',true),
 ('legacy-synthetic-archived','Synthetic Archived Legacy Product','Legacy Brand','Legacy Category','Legacy Size',75,'Synthetic archived fixture','2023-06-07T08:09:10Z',false),
 ('legacy-synthetic-incomplete','Synthetic Incomplete Legacy Product',null,null,null,0,null,'2022-05-06T07:08:09Z',false)
on conflict do nothing;
insert into public.sales(id,date_iso,lines,total,amount_received,change,created_at) values
 ('legacy-sale-synthetic','2024-02-03T04:05:06Z','[{"product_id":"legacy-synthetic","name":"Synthetic Legacy Product","quantity":1,"unit_price":100}]'::jsonb,100,120,20,'2024-02-03T04:05:07Z')
on conflict do nothing;
create or replace function public.get_public_price_list()
returns table (name text, brand text, category text, size text, note text, price numeric)
language sql stable security definer set search_path=public as $$
  select i.name, i.brand, i.category, i.size, i.note, i.price
  from public.items i where i.active order by i.name;
$$;
revoke all on function public.get_public_price_list() from public,anon,authenticated;
grant execute on function public.get_public_price_list() to anon,authenticated;
commit;
