-- Phase 8A additive domain completion.
-- PREPARED ONLY; execute after 001/002 on a disposable target.
begin;

create table if not exists public.product_prices (
  product_variant_id uuid primary key references public.product_variants(id) on delete restrict,
  regular_pack numeric(20,2) check (regular_pack is null or regular_pack >= 0),
  minimum_pack numeric(20,2) check (minimum_pack is null or minimum_pack >= 0),
  regular_loose numeric(20,2) check (regular_loose is null or regular_loose >= 0),
  minimum_loose numeric(20,2) check (minimum_loose is null or minimum_loose >= 0),
  regular_unit numeric(20,2) check (regular_unit is null or regular_unit >= 0),
  approved boolean not null default false,
  check (minimum_pack is null or regular_pack is not null and minimum_pack <= regular_pack),
  check (minimum_loose is null or regular_loose is not null and minimum_loose <= regular_loose),
  updated_at timestamptz not null default now()
);

create table if not exists public.sale_lines (
  id uuid primary key default gen_random_uuid(), sale_id text not null references public.sales(id) on delete restrict,
  product_variant_id uuid references public.product_variants(id) on delete restrict,
  product_snapshot jsonb not null, selling_unit text not null check (selling_unit in ('pack','loose','unit')),
  quantity numeric(18,3) not null check (quantity > 0), regular_unit_price numeric(20,2) not null check (regular_unit_price >= 0),
  actual_unit_price numeric(20,2) not null check (actual_unit_price >= 0), discount_amount numeric(20,2) not null default 0 check (discount_amount >= 0),
  line_total numeric(20,2) not null check (line_total >= 0), purchase_cost_snapshot numeric(20,8), cogs numeric(20,8),
  cost_complete boolean not null default false
);

create table if not exists public.sale_payments (
  id uuid primary key default gen_random_uuid(), sale_id text not null references public.sales(id) on delete restrict,
  payment_method text not null check (payment_method in ('cash','bank','digital')), amount numeric(20,2) not null check (amount >= 0),
  received_at timestamptz not null default now()
);

create table if not exists public.customer_returns (
  id uuid primary key default gen_random_uuid(), operation_id uuid not null unique, sale_id text not null references public.sales(id) on delete restrict,
  reason text not null, refund_method text not null check (refund_method in ('cash','bank','digital')),
  refund_total numeric(20,2) not null check (refund_total >= 0), actor uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.return_lines (
  id uuid primary key default gen_random_uuid(), return_id uuid not null references public.customer_returns(id) on delete restrict,
  sale_line_id uuid not null references public.sale_lines(id) on delete restrict, quantity numeric(18,3) not null check (quantity > 0),
  condition text not null check (condition in ('unopened_resellable','opened_inspection','damaged','unsuitable')),
  refund_amount numeric(20,2) not null check (refund_amount >= 0), cost_reversal numeric(20,8),
  snapshot jsonb not null
);

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(), operation_id uuid not null unique, return_id uuid not null references public.customer_returns(id) on delete restrict,
  amount numeric(20,2) not null check (amount >= 0), refund_method text not null check (refund_method in ('cash','bank','digital')),
  actor uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now()
);

create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(), name text not null unique, active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(), operation_id uuid not null unique,
  category_id uuid references public.expense_categories(id) on delete restrict, category_snapshot text not null,
  description text not null, amount numeric(20,2) not null check (amount > 0), expense_date date not null,
  payment_method text not null check (payment_method in ('cash','bank','digital')), register_session_id uuid,
  actor uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now()
);

create table if not exists public.register_sessions (
  id uuid primary key default gen_random_uuid(), register_reference text not null, opening_cash numeric(20,2) not null check (opening_cash >= 0),
  opened_by uuid not null references auth.users(id) on delete restrict, opened_at timestamptz not null default now(),
  status text not null check (status in ('open','closed')), actual_closing_cash numeric(20,2) check (actual_closing_cash is null or actual_closing_cash >= 0),
  expected_closing_cash numeric(20,2), discrepancy numeric(20,2), closed_by uuid references auth.users(id) on delete restrict, closed_at timestamptz
);

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(), operation_id uuid not null unique, session_id uuid not null references public.register_sessions(id) on delete restrict,
  movement_type text not null check (movement_type in ('opening','sale','refund','expense','deposit','withdrawal','supplier_payment','correction')),
  amount numeric(20,2) not null check (amount >= 0), signed_amount numeric(20,2) not null, source_type text, source_id text,
  reason text, actor uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now()
);

create table if not exists public.register_reconciliations (
  id uuid primary key default gen_random_uuid(), session_id uuid not null unique references public.register_sessions(id) on delete restrict,
  expected_cash numeric(20,2) not null, counted_cash numeric(20,2) not null check (counted_cash >= 0), discrepancy numeric(20,2) not null,
  reason text, actor uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now()
);

create table if not exists public.legacy_id_mappings (
  legacy_type text not null, legacy_id text not null, target_type text not null, target_id text not null,
  review_status text not null default 'pending' check (review_status in ('pending','approved','rejected')),
  notes text, created_at timestamptz not null default now(), primary key (legacy_type, legacy_id)
);

create index if not exists sale_lines_sale_idx on public.sale_lines (sale_id);
create index if not exists return_lines_return_idx on public.return_lines (return_id);
create index if not exists cash_movements_session_idx on public.cash_movements (session_id, created_at);

commit;
