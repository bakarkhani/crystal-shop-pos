-- Run this once in your Supabase project's SQL Editor.
-- Two simple tables mirroring the app's local data.

create table if not exists items (
  id text primary key,
  name text not null,
  brand text,
  category text,
  size text,
  price numeric not null default 0,
  note text,
  updated_at timestamptz default now()
);

create table if not exists sales (
  id text primary key,
  date_iso timestamptz not null default now(),
  lines jsonb not null,
  total numeric not null,
  amount_received numeric,
  change numeric,
  created_at timestamptz default now()
);

-- Basic open policies for a single-shop app using the anon key.
-- Tighten these if you add real user accounts later.
alter table items enable row level security;
alter table sales enable row level security;

create policy "Allow all on items" on items
  for all using (true) with check (true);

create policy "Allow all on sales" on sales
  for all using (true) with check (true);
