-- Empty fresh-install prerequisite for Phase 8D.2D.
-- This provides the Phase 8A foundation expected by 001_schema.sql without
-- importing any legacy product or sale rows.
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
commit;
