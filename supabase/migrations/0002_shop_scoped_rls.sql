-- 0002 — Shop-scoped row-level security
--
-- Replaces the open anon policies from 0001 (`using (true)`), which let anyone
-- holding the public anon key read and write EVERY shop's products, bills
-- (incl. customer ledger: names, phones, balances) and settings (bank details).
--
-- Model: the shop's random Shop ID (UUID, already stored on each phone and used
-- to link the second phone) is the shop's secret. The app sends it on every
-- request in the `x-shop-id` header; PostgREST exposes request headers to SQL,
-- and the policies below only allow rows whose shop_id equals that header.
-- Without the header a client sees nothing and cannot write.
--
-- !! DO NOT APPLY until EVERY app that talks to this Supabase project sends the
-- !! x-shop-id header. Project uvmjgrcmwdimvthqtttb is shared by Japan Mobiles
-- !! AND Hisabok. Applying this before both are updated breaks their sync.
--
-- Pre-flight audit (run first, read-only): Shop IDs that are short/guessable are
-- weak secrets. Rotate any that show up before relying on this policy.
--   select shop_id, length(shop_id) from public.settings where length(shop_id) < 32;
--   select distinct shop_id from public.bills where length(shop_id) < 32;

create or replace function public.request_shop_id()
returns text
language sql
stable
as $$
  select nullif(
    coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-shop-id',
    ''
  )
$$;

comment on function public.request_shop_id() is
  'Shop ID sent by the app in the x-shop-id request header (null if absent).';

-- products
drop policy if exists anon_all_products on public.products;
drop policy if exists shop_scoped_products on public.products;
create policy shop_scoped_products on public.products
  for all to anon, authenticated
  using (shop_id = public.request_shop_id())
  with check (shop_id = public.request_shop_id());

-- bills (sales + ledger/purchase/customer record rows)
drop policy if exists anon_all_bills on public.bills;
drop policy if exists shop_scoped_bills on public.bills;
create policy shop_scoped_bills on public.bills
  for all to anon, authenticated
  using (shop_id = public.request_shop_id())
  with check (shop_id = public.request_shop_id());

-- settings
drop policy if exists anon_all_settings on public.settings;
drop policy if exists shop_scoped_settings on public.settings;
create policy shop_scoped_settings on public.settings
  for all to anon, authenticated
  using (shop_id = public.request_shop_id())
  with check (shop_id = public.request_shop_id());

alter table public.products enable row level security;
alter table public.bills enable row level security;
alter table public.settings enable row level security;

-- Rollback (restores the old open behaviour — only for emergencies):
--   drop policy shop_scoped_products on public.products;
--   drop policy shop_scoped_bills on public.bills;
--   drop policy shop_scoped_settings on public.settings;
--   create policy anon_all_products on public.products for all using (true) with check (true);
--   create policy anon_all_bills on public.bills for all using (true) with check (true);
--   create policy anon_all_settings on public.settings for all using (true) with check (true);
