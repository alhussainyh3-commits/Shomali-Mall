-- ============================================================================
-- Shomali Mall (شوملي مول) — Production Supabase Schema
-- Run this SQL once in Supabase SQL Editor to initialize all tables,
-- Storage bucket, and Realtime publications.
-- ============================================================================

create table if not exists public.customers (
  id text primary key,
  name text not null,
  phone text not null unique,
  access_code text not null,
  address text not null default '',
  street_name text,
  landmark text,
  backup_phone text,
  coords jsonb,
  bio text,
  saved_addresses jsonb not null default '[]'::jsonb,
  active_address_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.merchants (
  id text primary key,
  store_name text not null,
  owner_name text not null,
  phone text not null,
  access_code text not null,
  store_type text,
  category text not null default 'supermarket',
  image text not null default '',
  status text not null default 'pending' check (status in ('approved', 'pending', 'rejected', 'blocked')),
  rating numeric(3, 2) not null default 5.0,
  rating_count integer not null default 1,
  wallet_balance integer not null default 0,
  today_sales integer not null default 0,
  address text not null default '',
  coords jsonb,
  bio text,
  is_open boolean not null default true,
  working_hours jsonb,
  settlement_cycle text not null default 'weekly' check (settlement_cycle in ('daily', 'weekly')),
  last_settled_at timestamptz,
  is_verified boolean not null default false,
  commission_rate_percent numeric(5, 2),
  billing_plan text not null default 'commission' check (billing_plan in ('subscription', 'commission')),
  subscription_started_at timestamptz,
  subscription_expires_at timestamptz,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  rejection_reason text,
  store_photos jsonb not null default '[]'::jsonb
);

create table if not exists public.couriers (
  id text primary key,
  name text not null,
  phone text not null,
  access_code text not null,
  image text not null default '',
  vehicle_info text,
  plate_number text,
  residence_address text,
  national_id_front_image text,
  national_id_back_image text,
  residence_card_image text,
  residence_card_back_image text,
  zone text,
  is_available boolean not null default true,
  current_coords jsonb,
  rating numeric(3, 2) not null default 5.0,
  rating_count integer not null default 1,
  deliveries_count integer not null default 0,
  wallet_balance integer not null default 0,
  collected_cash_total integer not null default 0,
  delivery_wages_taken integer not null default 0,
  cash_due_to_admin integer not null default 0,
  status text not null default 'pending' check (status in ('approved', 'pending', 'rejected', 'blocked')),
  is_blocked boolean not null default false,
  settlement_cycle text not null default 'daily',
  last_settled_at timestamptz,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  rejection_reason text
);

create table if not exists public.products (
  id text primary key,
  merchant_id text not null references public.merchants(id) on delete cascade,
  name text not null,
  price integer not null check (price >= 0),
  category text not null default 'supermarket',
  image text not null default '',
  images jsonb not null default '[]'::jsonb,
  video_url text,
  video_duration_sec integer,
  description text,
  is_available boolean not null default true,
  is_pinned boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.products
  add column if not exists is_pinned boolean not null default false;
alter table public.products
  add column if not exists sub_category text;

create table if not exists public.orders (
  id text primary key,
  customer_name text not null,
  customer_phone text not null,
  customer_address text not null default '',
  customer_coords jsonb,
  buyer_merchant_id text,
  buyer_courier_id text,
  merchant_id text not null,
  merchant_name text not null,
  courier_id text,
  courier_name text,
  items jsonb not null default '[]'::jsonb,
  subtotal integer not null default 0,
  delivery_fee integer not null default 1000,
  courier_share integer not null default 800,
  app_commission integer not null default 0,
  delivery_app_commission integer not null default 0,
  distance_km numeric(6, 2),
  merchant_billing_plan text,
  total integer not null default 0,
  payment_method text not null default 'cash',
  status text not null default 'pending_courier' check (status in ('pending_courier', 'at_store', 'on_the_way', 'delivered', 'cancelled')),
  created_at timestamptz not null default now(),
  date_key text not null,
  merchant_confirmed boolean not null default false,
  merchant_rated integer,
  courier_rated integer,
  settled boolean not null default false,
  courier_admin_settled boolean not null default false,
  order_type text not null default 'standard',
  is_external boolean not null default false,
  is_prepaid_to_merchant boolean not null default false,
  prescription_image text,
  prescription_notes text,
  grocery_list_text text,
  prescription_approval_status text,
  cancellation_reason text,
  cancelled_at timestamptz,
  cancelled_by text,
  rejected_courier_ids jsonb not null default '[]'::jsonb,
  dispatch_target_courier_id text,
  dispatch_offer_started_at timestamptz
);

alter table public.orders
  add column if not exists is_external boolean not null default false;
alter table public.orders
  add column if not exists is_prepaid_to_merchant boolean not null default false;
alter table public.orders
  add column if not exists rejected_courier_ids jsonb not null default '[]'::jsonb;
alter table public.orders
  add column if not exists dispatch_target_courier_id text;
alter table public.orders
  add column if not exists dispatch_offer_started_at timestamptz;

create table if not exists public.product_reviews (
  id text primary key,
  product_id text not null,
  merchant_id text not null,
  order_id text not null,
  customer_name text not null,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.product_reels (
  id text primary key,
  merchant_id text not null references public.merchants(id) on delete cascade,
  product_id text references public.products(id) on delete set null,
  video_url text not null,
  poster_url text,
  caption text not null default '',
  duration_seconds integer not null check (duration_seconds > 0 and duration_seconds <= 45),
  created_at timestamptz not null default now()
);

alter table public.product_reels
  alter column product_id drop not null;

create table if not exists public.reel_likes (
  id text primary key,
  reel_id text not null references public.product_reels(id) on delete cascade,
  user_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.product_likes (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  user_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.settlement_history (
  id text primary key,
  account_type text not null check (account_type in ('merchant', 'courier')),
  account_id text not null,
  account_name text not null,
  cycle text not null check (cycle in ('daily', 'weekly')),
  amount integer not null default 0,
  remaining_balance integer,
  cash_collected_amount integer,
  delivery_wages_deducted integer,
  admin_handover_amount integer,
  settled_at timestamptz not null default now(),
  date_key text not null
);

alter table public.settlement_history
  add column if not exists remaining_balance integer;

create table if not exists public.courier_withdrawal_requests (
  id text primary key,
  courier_id text not null,
  courier_name text not null,
  courier_phone text not null,
  amount integer not null check (amount > 0),
  method text not null default 'cash_office',
  destination_note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  date_key text not null
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  recipient_role text not null check (recipient_role in ('merchant', 'courier', 'customer', 'admin')),
  order_id text not null,
  event_type text not null,
  title text not null,
  body text not null,
  data jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id text primary key default 'global',
  delivery_fee integer not null default 1000,
  extra_km_fee integer not null default 250,
  max_delivery_fee integer not null default 5000,
  max_coverage_km integer not null default 20,
  delivery_app_share_percent numeric(5, 2) not null default 20,
  courier_debt_limit_iqd integer not null default 150000,
  pricing_schema_version integer not null default 2,
  support_phone_1 text not null default '07748061798',
  support_phone_2 text not null default '07712864979',
  is_app_paused boolean not null default false,
  auto_approve_merchants boolean not null default false,
  admin_credentials jsonb,
  updated_at timestamptz not null default now()
);

-- Idempotent column upgrades for existing deployments
alter table public.merchants
  add column if not exists billing_plan text not null default 'commission',
  add column if not exists subscription_started_at timestamptz,
  add column if not exists subscription_expires_at timestamptz;

alter table public.orders
  add column if not exists delivery_app_commission integer not null default 0,
  add column if not exists distance_km numeric(6, 2),
  add column if not exists merchant_billing_plan text;

alter table public.app_settings
  add column if not exists max_delivery_fee integer not null default 5000,
  add column if not exists delivery_app_share_percent numeric(5, 2) not null default 20,
  add column if not exists courier_debt_limit_iqd integer not null default 150000,
  add column if not exists pricing_schema_version integer not null default 2,
  add column if not exists auto_approve_merchants boolean not null default false;

-- Provision official Shomali Mall Admin account (salted SHA-256 hash only)
insert into public.app_settings (
  id,
  delivery_fee,
  extra_km_fee,
  max_delivery_fee,
  max_coverage_km,
  delivery_app_share_percent,
  courier_debt_limit_iqd,
  pricing_schema_version,
  support_phone_1,
  support_phone_2,
  is_app_paused,
  auto_approve_merchants,
  admin_credentials
)
values (
  'global',
  1000,
  250,
  5000,
  20,
  20,
  150000,
  2,
  '07748061798',
  '07712864979',
  false,
  false,
  '{"email":"alhussainyh3@gmail.com","phone":"07748061798","password":"sha256$dc74d5bd0ad360f19bd16552eb2d996b$450644d0800e4f38fdec0ed4279efa57695ea1442d00b0a92fa69e890280ed99"}'::jsonb
)
on conflict (id) do update
set
  delivery_fee = 1000,
  extra_km_fee = 250,
  max_delivery_fee = 5000,
  max_coverage_km = 20,
  delivery_app_share_percent = 20,
  courier_debt_limit_iqd = 150000,
  pricing_schema_version = 2,
  admin_credentials = coalesce(public.app_settings.admin_credentials, excluded.admin_credentials);

-- Partial unique phone indexes: active/pending/blocked accounts hold unique phones,
-- while rejected applications immediately release their phone number for re-registration.
create unique index if not exists merchants_active_phone_unique_idx
  on public.merchants (phone)
  where status <> 'rejected';

create unique index if not exists couriers_active_phone_unique_idx
  on public.couriers (phone)
  where status <> 'rejected';

-- Storage bucket for merchant product photos, store logos, KYC docs, prescriptions, and reels
insert into storage.buckets (id, name, public)
values ('shomali-media', 'shomali-media', true)
on conflict (id) do nothing;

-- ============================================================================
-- Row Level Security (RLS) & Access Policies for Cross-Device Sync
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

do $$
declare
  tbl text;
  all_tables text[] := array[
    'customers',
    'merchants',
    'couriers',
    'products',
    'orders',
    'product_reviews',
    'product_reels',
    'reel_likes',
    'product_likes',
    'settlement_history',
    'courier_withdrawal_requests',
    'notifications',
    'app_settings'
  ];
begin
  foreach tbl in array all_tables loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('alter table public.%I replica identity full;', tbl);
    execute format('drop policy if exists "shomali_public_access" on public.%I;', tbl);
    execute format(
      'create policy "shomali_public_access" on public.%I for all to anon, authenticated using (true) with check (true);',
      tbl
    );
  end loop;
end $$;

-- Storage bucket policies for public marketplace media & KYC uploads
drop policy if exists "shomali_media_select" on storage.objects;
create policy "shomali_media_select"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'shomali-media');

drop policy if exists "shomali_media_insert" on storage.objects;
create policy "shomali_media_insert"
  on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'shomali-media');

drop policy if exists "shomali_media_update" on storage.objects;
create policy "shomali_media_update"
  on storage.objects for update to anon, authenticated
  using (bucket_id = 'shomali-media')
  with check (bucket_id = 'shomali-media');

drop policy if exists "shomali_media_delete" on storage.objects;
create policy "shomali_media_delete"
  on storage.objects for delete to anon, authenticated
  using (bucket_id = 'shomali-media');

-- ============================================================================
-- Enable Supabase Realtime on all shared live tables (idempotent)
-- ============================================================================
do $$
declare
  tbl text;
  realtime_tables text[] := array[
    'merchants',
    'couriers',
    'customers',
    'products',
    'orders',
    'product_reels',
    'product_reviews',
    'settlement_history',
    'courier_withdrawal_requests',
    'notifications',
    'app_settings'
  ];
begin
  foreach tbl in array realtime_tables loop
    begin
      execute format('alter publication supabase_realtime add table public.%I;', tbl);
    exception
      when duplicate_object then
        null;
    end;
  end loop;
end $$;

