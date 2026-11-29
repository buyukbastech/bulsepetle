-- ============================================================================
-- BULSEPETLE · SUPABASE (PostgreSQL) CANLI VERİTABANI & GÜVENLİK (RLS) ŞEMASI
-- Bu SQL kodunu Supabase Dashboard -> SQL Editor ekranına yapıştırıp "Run" ile çalıştırın.
-- ============================================================================

-- 1. Alıcı & Satıcı (Tedarikçi) Ön Kayıt Başvuruları Tablosu
create table if not exists public.pre_applications (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null,
  role text not null check (role in ('alici', 'tedarikci')),
  company_name text not null,
  contact_name text not null,
  email text not null,
  phone text not null,
  city text not null,
  district text default '',
  category text not null,
  business_or_supplier_type text default '',
  tax_info text default '',
  monthly_volume text default '',
  notes text default '',
  status text not null default 'Beklemede' check (status in ('Beklemede', 'İnceleniyor', 'Onaylandı')),
  created_at timestamptz not null default now()
);

-- 2. Alıcı Talepleri Tablosu
create table if not exists public.buyer_requests (
  id text primary key,
  title text not null,
  category text not null,
  city text not null,
  district text not null,
  quantity text not null,
  target_delivery_days integer not null default 7,
  buyer_type text not null,
  description text not null,
  budget_range text default 'Teklife Açık',
  status text not null default 'Acik',
  offers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 3. Toptan Ürünler Vitrin Tablosu
create table if not exists public.products (
  id text primary key,
  title text not null,
  category text not null,
  supplier_id text not null,
  supplier_name text not null,
  city text not null,
  district text not null,
  min_order text not null,
  unit_price text not null,
  unit text not null,
  delivery_days integer not null default 3,
  badge text,
  description text not null,
  tags jsonb not null default '[]'::jsonb,
  image_url text not null,
  in_stock boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. Mesajlaşma (Soru-Cevap) ve Bildirim Tabloları
create table if not exists public.conversations (
  id text primary key,
  buyer_id text not null,
  buyer_name text not null,
  buyer_city text not null,
  buyer_district text not null,
  supplier_id text not null,
  supplier_name text not null,
  supplier_city text not null,
  supplier_district text not null,
  subject text not null,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id text primary key,
  recipient_role text not null,
  recipient_id text not null,
  recipient_name text not null,
  title text not null,
  body text not null,
  type text not null,
  conversation_id text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- Row Level Security (RLS) Güvenlik Politikaları
alter table public.pre_applications enable row level security;
alter table public.buyer_requests enable row level security;
alter table public.products enable row level security;
alter table public.conversations enable row level security;
alter table public.notifications enable row level security;

-- KRİTİK GÜVENLİK: pre_applications tablosuna dışarıdan SADECE INSERT (Başvuru Gönderme) yapılabilir.
-- SELECT / UPDATE / DELETE dışarıya kapalıdır; başvuruları yalnızca proje sahibi Supabase Dashboard'dan görür.
drop policy if exists "Public select pre_applications" on public.pre_applications;
drop policy if exists "Public update pre_applications" on public.pre_applications;
drop policy if exists "Public all pre_applications" on public.pre_applications;
drop policy if exists "Public insert pre_applications" on public.pre_applications;
drop policy if exists "Only insert pre_applications" on public.pre_applications;

create policy "Only insert pre_applications"
  on public.pre_applications
  for insert
  with check (true);

drop policy if exists "Public all buyer_requests" on public.buyer_requests;
drop policy if exists "Public read buyer_requests" on public.buyer_requests;
drop policy if exists "Public insert buyer_requests" on public.buyer_requests;
create policy "Public read buyer_requests" on public.buyer_requests for select using (true);
create policy "Public insert buyer_requests" on public.buyer_requests for insert with check (true);

drop policy if exists "Public all products" on public.products;
drop policy if exists "Public read products" on public.products;
drop policy if exists "Public insert products" on public.products;
create policy "Public read products" on public.products for select using (true);
create policy "Public insert products" on public.products for insert with check (true);

drop policy if exists "Public all conversations" on public.conversations;
drop policy if exists "Public all notifications" on public.notifications;
