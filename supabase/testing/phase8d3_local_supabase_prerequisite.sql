-- Empty Phase 8D.3 prerequisite for a genuine local Supabase stack.
-- Supabase owns auth.users and auth.uid(); never recreate or replace them.
begin;
create extension if not exists pgcrypto;

do $$
begin
  if to_regclass('auth.users') is null or to_regprocedure('auth.uid()') is null then
    raise exception 'genuine local Supabase Auth prerequisite is missing';
  end if;
end $$;

create table if not exists public.items(
  id text primary key, name text not null, brand text, category text, size text,
  price numeric not null default 0, note text, updated_at timestamptz default now(),
  active boolean not null default true
);
create table if not exists public.sales(
  id text primary key, date_iso timestamptz not null default now(), lines jsonb not null,
  total numeric not null, amount_received numeric, change numeric,
  created_at timestamptz default now(), created_by uuid
);
create table if not exists public.staff(
  user_id uuid primary key, display_name text not null,
  role text not null check(role in ('owner','staff')),
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.items enable row level security;
alter table public.sales enable row level security;
alter table public.staff enable row level security;
revoke all on all tables in schema public from anon, authenticated;
create or replace function public.is_active_staff() returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.staff where user_id=auth.uid() and active);
$$;
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.staff where user_id=auth.uid() and active and role='owner');
$$;
grant execute on function public.is_active_staff() to authenticated;
grant execute on function public.is_owner() to authenticated;
commit;
