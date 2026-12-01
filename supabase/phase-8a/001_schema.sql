-- Crystal Shop POS Phase 8A schema preparation
-- PREPARED ONLY. Execute only after a disposable database baseline is verified.
-- This migration is additive and does not import, rewrite, or delete business rows.

begin;

do $$
begin
  if to_regclass('public.items') is null or to_regclass('public.sales') is null
     or to_regclass('public.staff') is null
     or to_regprocedure('public.is_active_staff()') is null
     or to_regprocedure('public.is_owner()') is null then
    raise exception 'Phase 8A prerequisite missing: run the reviewed Phase A foundation first';
  end if;
end $$;

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  item_id text not null references public.items(id) on delete restrict,
  brand text, family text, diaper_style text, pack_type text, diaper_size text,
  pieces_per_pack integer check (pieces_per_pack is null or pieces_per_pack > 0),
  sku text, barcode text, image_url text,
  approval_status text not null default 'pending' check (approval_status in ('pending','approved','archived')),
  active boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (item_id)
);

create table if not exists public.inventory_balances (
  product_variant_id uuid primary key references public.product_variants(id) on delete restrict,
  sealed_packs numeric(18,3) not null default 0 check (sealed_packs >= 0),
  loose_pieces numeric(18,3) not null default 0 check (loose_pieces >= 0),
  individual_units numeric(18,3) not null default 0 check (individual_units >= 0),
  confirmation_status text not null default 'unconfirmed' check (confirmation_status in ('unconfirmed','confirmed')),
  last_movement_id uuid, updated_at timestamptz not null default now()
);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(), operation_id uuid not null unique,
  product_variant_id uuid not null references public.product_variants(id) on delete restrict,
  movement_type text not null check (movement_type in ('opening','received','pack_opened','adjustment','sale','return','supplier_return','damaged','missing')),
  sealed_pack_delta numeric(18,3) not null default 0,
  loose_piece_delta numeric(18,3) not null default 0,
  individual_unit_delta numeric(18,3) not null default 0,
  previous_state jsonb not null, resulting_state jsonb not null,
  reason text, source_type text, source_id text,
  actor uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.inventory_cost_pools (
  product_variant_id uuid not null references public.product_variants(id) on delete restrict,
  selling_unit text not null check (selling_unit in ('pack','loose','unit')),
  known_quantity numeric(18,6) not null default 0 check (known_quantity >= 0),
  unknown_quantity numeric(18,6) not null default 0 check (unknown_quantity >= 0),
  known_value numeric(20,6) not null default 0 check (known_value >= 0),
  average_unit_cost numeric(20,8), updated_at timestamptz not null default now(),
  primary key (product_variant_id, selling_unit)
);

create table if not exists public.operation_idempotency (
  operation_id uuid primary key, operation_type text not null,
  actor uuid not null references auth.users(id) on delete restrict,
  request_fingerprint text not null, result_type text, result_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(), name text not null,
  contact_person text, phone text, whatsapp text, email text, address text, reference text, notes text,
  active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.purchase_invoices (
  id uuid primary key default gen_random_uuid(), operation_id uuid not null unique,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  supplier_snapshot jsonb not null, supplier_invoice_reference text, purchase_date date not null,
  subtotal numeric(20,2) not null check (subtotal >= 0), supplier_discount numeric(20,2) not null default 0 check (supplier_discount >= 0),
  additional_charges numeric(20,2) not null default 0 check (additional_charges >= 0), total numeric(20,2) not null check (total >= 0),
  amount_paid numeric(20,2) not null default 0 check (amount_paid >= 0 and amount_paid <= total), outstanding numeric(20,2) generated always as (total - amount_paid) stored,
  due_date date, payment_status text not null check (payment_status in ('unpaid','partially_paid','fully_paid')),
  status text not null check (status in ('draft','finalized','voided')), receiving_status text not null check (receiving_status in ('not_received','received','partial')),
  actor uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(), finalized_at timestamptz,
  check (amount_paid = total or due_date is not null)
);

create table if not exists public.purchase_invoice_lines (
  id uuid primary key default gen_random_uuid(), purchase_id uuid not null references public.purchase_invoices(id) on delete restrict,
  product_variant_id uuid not null references public.product_variants(id) on delete restrict,
  product_snapshot jsonb not null, selling_unit text not null check (selling_unit in ('pack','loose','unit')),
  quantity numeric(18,3) not null check (quantity > 0), unit_cost numeric(20,8) not null check (unit_cost >= 0),
  allocated_cost numeric(20,8) not null check (allocated_cost >= 0), pieces_per_pack integer,
  received_quantity numeric(18,3) not null default 0 check (received_quantity >= 0 and received_quantity <= quantity)
);

create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(), operation_id uuid not null unique,
  purchase_id uuid not null references public.purchase_invoices(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  amount numeric(20,2) not null check (amount > 0), payment_method text not null check (payment_method in ('cash','bank','digital')),
  payment_date date not null, transaction_reference text, register_session_id uuid, actor uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id bigint generated always as identity primary key, actor uuid references auth.users(id) on delete restrict,
  operation_id uuid, event_type text not null, entity_type text, entity_id text, details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists purchase_invoices_supplier_date_idx on public.purchase_invoices (supplier_id, purchase_date);
create index if not exists inventory_movements_variant_date_idx on public.inventory_movements (product_variant_id, created_at);
create index if not exists audit_events_entity_idx on public.audit_events (entity_type, entity_id, created_at);

commit;
