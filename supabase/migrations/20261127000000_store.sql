-- AbiMart store schema.
-- Money is stored in the currency's major unit (naira) as numeric(12,2).
-- The browser may only READ active products, store settings, and INSERT
-- newsletter sign-ups. Orders are written only by Edge Functions using the
-- service role key, which bypasses row level security.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- settings
create table public.store_settings (
  id                 boolean primary key default true check (id), -- single row
  currency           text          not null default 'NGN',
  free_shipping_over numeric(12,2) not null default 100000,
  shipping_fee       numeric(12,2) not null default 3500,
  tax_rate           numeric(5,4)  not null default 0.075 check (tax_rate between 0 and 1)
);

-- ---------------------------------------------------------------- products
create table public.products (
  id          text primary key,
  name        text          not null,
  category    text          not null,
  description text          not null default '',
  price       numeric(12,2) not null check (price >= 0),
  old_price   numeric(12,2)          check (old_price is null or old_price > price),
  rating      numeric(2,1)  not null default 0 check (rating between 0 and 5),
  reviews     integer       not null default 0 check (reviews >= 0),
  stock       integer       not null default 0 check (stock >= 0),
  art         text          not null default 'bag',  -- illustration key used by the shop
  hue         integer       not null default 250 check (hue between 0 and 360),
  active      boolean       not null default true,
  sort_order  integer       not null default 0,
  created_at  timestamptz   not null default now()
);

-- ---------------------------------------------------------------- promo codes
create table public.promo_codes (
  code       text primary key check (code = upper(code)),
  rate       numeric(4,3) not null check (rate > 0 and rate < 1),
  active     boolean      not null default true,
  expires_at timestamptz
);

-- ---------------------------------------------------------------- orders
create table public.orders (
  id            uuid primary key default gen_random_uuid(),
  reference     text unique not null,               -- Paystack transaction reference
  status        text not null default 'pending'
                check (status in ('pending', 'paid', 'failed', 'amount_mismatch', 'cancelled')),
  customer_name text not null,
  email         text not null,
  phone         text,
  address       jsonb not null,                     -- { line, city, zip, country }
  currency      text not null,
  subtotal      numeric(12,2) not null,
  discount      numeric(12,2) not null default 0,
  shipping      numeric(12,2) not null default 0,
  tax           numeric(12,2) not null default 0,
  total         numeric(12,2) not null,
  promo_code    text,
  paystack      jsonb,                              -- verified transaction payload
  created_at    timestamptz not null default now(),
  paid_at       timestamptz
);
create index orders_status_created_idx on public.orders (status, created_at desc);
create index orders_email_idx on public.orders (lower(email));

create table public.order_items (
  id         bigint generated always as identity primary key,
  order_id   uuid not null references public.orders (id) on delete cascade,
  product_id text not null references public.products (id),
  name       text not null,                         -- snapshot at purchase time
  unit_price numeric(12,2) not null,
  quantity   integer not null check (quantity between 1 and 99)
);
create index order_items_order_idx on public.order_items (order_id);

-- ---------------------------------------------------------------- newsletter
create table public.newsletter_subscribers (
  email      text primary key check (email = lower(email) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and length(email) <= 254),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- row level security
alter table public.store_settings         enable row level security;
alter table public.products               enable row level security;
alter table public.promo_codes            enable row level security;
alter table public.orders                 enable row level security;
alter table public.order_items            enable row level security;
alter table public.newsletter_subscribers enable row level security;

create policy "Anyone can read store settings"
  on public.store_settings for select to anon, authenticated using (true);

create policy "Anyone can read active products"
  on public.products for select to anon, authenticated using (active);

create policy "Anyone can subscribe to the newsletter"
  on public.newsletter_subscribers for insert to anon, authenticated with check (true);

-- promo_codes, orders and order_items have no policies: the browser cannot
-- read or write them. Edge Functions use the service role.

-- Column-level grants: the browser can only insert an email.
revoke all on public.newsletter_subscribers from anon, authenticated;
grant insert (email) on public.newsletter_subscribers to anon, authenticated;

-- ---------------------------------------------------------------- functions
-- Lets the shop preview a promo code without exposing the table.
create or replace function public.check_promo(p_code text)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select rate from public.promo_codes
  where code = upper(trim(p_code))
    and active
    and (expires_at is null or expires_at > now());
$$;
revoke all on function public.check_promo(text) from public;
grant execute on function public.check_promo(text) to anon, authenticated, service_role;

-- Marks an order paid after Paystack confirms the charge, and takes the items
-- out of stock. Safe to call more than once (webhook + browser callback):
-- only the first call changes anything.
-- p_amount is what Paystack actually charged, in kobo (minor units).
create or replace function public.mark_order_paid(p_reference text, p_amount bigint, p_payload jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where reference = p_reference for update;
  if not found then
    return 'not_found';
  end if;
  if v_order.status <> 'pending' then
    return v_order.status;            -- already handled
  end if;

  if p_amount <> round(v_order.total * 100)::bigint then
    update public.orders set status = 'amount_mismatch', paystack = p_payload where id = v_order.id;
    return 'amount_mismatch';
  end if;

  update public.orders
     set status = 'paid', paid_at = now(), paystack = p_payload
   where id = v_order.id;

  update public.products p
     set stock = greatest(p.stock - i.qty, 0)
    from (select product_id, sum(quantity) as qty
            from public.order_items where order_id = v_order.id
           group by product_id) i
   where p.id = i.product_id;

  return 'paid';
end;
$$;
revoke all on function public.mark_order_paid(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.mark_order_paid(text, bigint, jsonb) to service_role;

-- Marks a still-pending order as failed (payment declined or abandoned).
create or replace function public.mark_order_failed(p_reference text, p_payload jsonb)
returns text
language sql
security definer
set search_path = ''
as $$
  update public.orders set status = 'failed', paystack = p_payload
   where reference = p_reference and status = 'pending'
  returning status;
$$;
revoke all on function public.mark_order_failed(text, jsonb) from public, anon, authenticated;
grant execute on function public.mark_order_failed(text, jsonb) to service_role;
