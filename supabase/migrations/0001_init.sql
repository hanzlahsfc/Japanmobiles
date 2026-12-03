-- Hisabok schema — single-shop POS, anon access (MVP; add auth later for multi-user)

create table if not exists public.products (
  id text not null,
  shop_id text not null,
  name text not null,
  barcode text,
  price numeric not null default 0,
  cost numeric not null default 0,
  unit text not null default 'piece',
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (shop_id, id)
);
create index if not exists products_shop_idx on public.products (shop_id);

create table if not exists public.bills (
  id text not null,
  shop_id text not null,
  no integer not null,
  date timestamptz not null,
  items jsonb not null default '[]',
  subtotal numeric not null default 0,
  discount_type text not null default 'none',
  discount_value numeric not null default 0,
  discount_amount numeric not null default 0,
  total numeric not null default 0,
  pay_method text not null default 'cash',
  customer text,
  updated_at timestamptz not null default now(),
  primary key (shop_id, id)
);
create index if not exists bills_shop_no_idx on public.bills (shop_id, no desc);

create table if not exists public.settings (
  shop_id text primary key,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.products enable row level security;
alter table public.bills enable row level security;
alter table public.settings enable row level security;

drop policy if exists anon_all_products on public.products;
create policy anon_all_products on public.products for all using (true) with check (true);
drop policy if exists anon_all_bills on public.bills;
create policy anon_all_bills on public.bills for all using (true) with check (true);
drop policy if exists anon_all_settings on public.settings;
create policy anon_all_settings on public.settings for all using (true) with check (true);
