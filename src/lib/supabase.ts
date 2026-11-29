import { PreApplication, BuyerRequest, Product, CategoryId } from '../types';

const CONFIG_STORAGE_KEY = 'bulsepetle_supabase_config_v1';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

const DEFAULT_SUPABASE_URL = '';
const DEFAULT_SUPABASE_ANON_KEY = '';

export function getSupabaseConfig(): SupabaseConfig {
  const envUrl =
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL;
  const envKey =
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_ANON_KEY;

  try {
    const saved = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as SupabaseConfig;
      if (parsed.url && parsed.anonKey) {
        return { url: parsed.url.replace(/\/$/, ''), anonKey: parsed.anonKey.trim() };
      }
    }
  } catch {
    // ignore storage errors
  }

  return {
    url: envUrl.replace(/\/$/, ''),
    anonKey: envKey.trim(),
  };
}

export function saveSupabaseConfig(config: SupabaseConfig): void {
  localStorage.setItem(
    CONFIG_STORAGE_KEY,
    JSON.stringify({
      url: config.url.trim().replace(/\/$/, ''),
      anonKey: config.anonKey.trim(),
    }),
  );
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(
    url &&
      anonKey &&
      url.startsWith('http') &&
      !url.includes('YOUR_PROJECT_ID') &&
      !anonKey.includes('YOUR_SUPABASE_ANON'),
  );
}

async function supabaseFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ data: T | null; error: string | null }> {
  const { url, anonKey } = getSupabaseConfig();
  if (!isSupabaseConfigured()) {
    return { data: null, error: 'Supabase bağlantısı henüz yapılandırılmadı.' };
  }

  try {
    const response = await fetch(`${url}/rest/v1/${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        Prefer: 'return=representation',
        ...(options.headers || {}),
      },
    });

    if (!response.ok) {
      const errText = await response.text();
      return { data: null, error: `Supabase Hatası (${response.status}): ${errText}` };
    }

    const text = await response.text();
    const data = text ? (JSON.parse(text) as T) : null;
    return { data, error: null };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Bilinmeyen ağ hatası',
    };
  }
}

export async function testSupabaseConnection(): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: 'Lütfen geçerli bir Supabase Project URL ve Anon Key girin.' };
  }
  const { error } = await supabaseFetch<unknown[]>('products?select=id&limit=1', {
    method: 'GET',
  });

  if (error) {
    if (error.includes('42P01') || error.includes('relation') || error.includes('does not exist')) {
      return {
        ok: false,
        message:
          'Supabase sunucusuna ulaşıldı ancak tablolar henüz oluşturulmamış. Aşağıdaki SQL şemasını kopyalayıp Supabase SQL Editor ekranında çalıştırın.',
      };
    }
    return { ok: false, message: error };
  }

  return { ok: true, message: 'Canlı Supabase (PostgreSQL) veritabanı bağlantısı aktif ve tablolar hazır!' };
}

// --- PRE-APPLICATIONS (ÖN KAYIT BAŞVURULARI) ---

interface DbPreApplicationRow {
  id: string;
  reference_code: string;
  role: 'alici' | 'tedarikci';
  company_name: string;
  contact_name: string;
  email: string;
  phone: string;
  city: string;
  district: string;
  category: string;
  business_or_supplier_type: string;
  tax_info: string;
  monthly_volume: string;
  notes: string;
  status: 'Beklemede' | 'İnceleniyor' | 'Onaylandı';
  created_at: string;
}

function mapRowToPreApplication(row: DbPreApplicationRow): PreApplication {
  // Extract fullAddress if stored inside district as "İlçe | Adres: ..."
  const rawDistrict = row.district || '';
  const [districtPart, addressPart] = rawDistrict.includes(' | ')
    ? rawDistrict.split(' | ')
    : [rawDistrict, ''];

  return {
    id: row.id,
    referenceCode: row.reference_code,
    role: row.role,
    companyName: row.company_name,
    contactName: row.contact_name,
    email: row.email,
    phone: row.phone,
    city: row.city,
    district: districtPart || 'Merkez',
    fullAddress: addressPart || `${districtPart || 'Merkez'} / ${row.city}`,
    category: (row.category as CategoryId) || 'ambalaj',
    businessOrSupplierType: row.business_or_supplier_type || '',
    taxInfo: row.tax_info || '',
    monthlyVolume: row.monthly_volume || '',
    notes: row.notes || '',
    status: row.status || 'Beklemede',
    createdAt: new Date(row.created_at).toLocaleString('tr-TR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
    syncedToSupabase: true,
  };
}

export async function fetchPreApplicationsFromDb(): Promise<{
  data: PreApplication[] | null;
  error: string | null;
}> {
  const { data, error } = await supabaseFetch<DbPreApplicationRow[]>(
    'pre_applications?select=*&order=created_at.desc',
    { method: 'GET' },
  );
  if (error || !data) return { data: null, error };
  return { data: data.map(mapRowToPreApplication), error: null };
}

export async function insertPreApplicationToDb(
  app: Omit<PreApplication, 'id' | 'createdAt' | 'syncedToSupabase'>,
): Promise<{ data: PreApplication | null; error: string | null }> {
  const combinedDistrictAndAddress = app.fullAddress
    ? `${app.district} | ${app.fullAddress}`
    : app.district;

  const payload = {
    reference_code: app.referenceCode,
    role: app.role,
    company_name: app.companyName,
    contact_name: app.contactName,
    email: app.email,
    phone: app.phone,
    city: app.city,
    district: combinedDistrictAndAddress,
    category: app.category,
    business_or_supplier_type: app.businessOrSupplierType,
    tax_info: app.taxInfo || '',
    monthly_volume: app.monthlyVolume,
    notes: app.notes,
    status: app.status,
  };

  const { error } = await supabaseFetch<unknown>('pre_applications', {
    method: 'POST',
    headers: {
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(payload),
  });

  if (error) {
    return { data: null, error };
  }
  return {
    data: {
      ...app,
      id: `app-${Date.now()}`,
      createdAt: 'Şimdi',
      syncedToSupabase: true,
    },
    error: null,
  };
}

export async function updatePreApplicationStatusInDb(
  id: string,
  status: 'Beklemede' | 'İnceleniyor' | 'Onaylandı',
): Promise<{ error: string | null }> {
  const { error } = await supabaseFetch<DbPreApplicationRow[]>(
    `pre_applications?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  );
  return { error };
}

// --- BUYER REQUESTS & PRODUCTS LIVE SYNC ---

interface DbBuyerRequestRow {
  id: string;
  title: string;
  category: string;
  city: string;
  district: string;
  quantity: string;
  target_delivery_days: number;
  buyer_type: string;
  description: string;
  budget_range: string;
  status: 'Acik' | 'Teklif Toplandı' | 'Anlaşıldı';
  offers: BuyerRequest['offers'];
  created_at: string;
}

export async function fetchBuyerRequestsFromDb(): Promise<{
  data: BuyerRequest[] | null;
  error: string | null;
}> {
  const { data, error } = await supabaseFetch<DbBuyerRequestRow[]>(
    'buyer_requests?select=*&order=created_at.desc',
    { method: 'GET' },
  );
  if (error || !data) return { data: null, error };
  return {
    data: data.map((r) => {
      const [distPart, addrPart] = (r.district || '').includes(' | ')
        ? r.district.split(' | ')
        : [r.district, ''];
      return {
        id: r.id,
        title: r.title,
        category: (r.category as CategoryId) || 'ambalaj',
        city: r.city,
        district: distPart || 'Merkez',
        fullAddress: addrPart || `${distPart || 'Merkez'} / ${r.city}`,
        quantity: r.quantity,
        targetDeliveryDays: r.target_delivery_days || 7,
        buyerType: r.buyer_type,
        description: r.description,
        budgetRange: r.budget_range || 'Teklife Açık',
        createdAt: new Date(r.created_at).toLocaleString('tr-TR', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
        status: r.status || 'Acik',
        offers: Array.isArray(r.offers) ? r.offers : [],
        isUserCreated: true,
      };
    }),
    error: null,
  };
}

export async function insertBuyerRequestToDb(req: BuyerRequest): Promise<{ error: string | null }> {
  const combinedDistrict = req.fullAddress ? `${req.district} | ${req.fullAddress}` : req.district;
  const payload = {
    id: req.id,
    title: req.title,
    category: req.category,
    city: req.city,
    district: combinedDistrict,
    quantity: req.quantity,
    target_delivery_days: req.targetDeliveryDays,
    buyer_type: req.buyerType,
    description: req.description,
    budget_range: req.budgetRange || 'Teklife Açık',
    status: req.status,
    offers: req.offers,
  };
  const { error } = await supabaseFetch('buyer_requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { error };
}

export async function updateBuyerRequestInDb(
  id: string,
  status: BuyerRequest['status'],
  offers: BuyerRequest['offers'],
): Promise<{ error: string | null }> {
  const { error } = await supabaseFetch(`buyer_requests?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, offers }),
  });
  return { error };
}

export async function deleteProductFromDb(id: string): Promise<{ error: string | null }> {
  const { error } = await supabaseFetch(`products?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return { error };
}

interface DbProductRow {
  id: string;
  title: string;
  category: string;
  supplier_id: string;
  supplier_name: string;
  city: string;
  district: string;
  min_order: string;
  unit_price: string;
  unit: string;
  delivery_days: number;
  badge: string | null;
  description: string;
  tags: string[];
  image_url: string;
  in_stock: boolean;
  created_at: string;
}

export async function fetchProductsFromDb(): Promise<{
  data: Product[] | null;
  error: string | null;
}> {
  const { data, error } = await supabaseFetch<DbProductRow[]>(
    'products?select=*&order=created_at.desc',
    { method: 'GET' },
  );
  if (error || !data) return { data: null, error };
  return {
    data: data.map((p) => {
      const [distPart, addrPart] = (p.district || '').includes(' | ')
        ? p.district.split(' | ')
        : [p.district, ''];
      return {
        id: p.id,
        title: p.title,
        category: (p.category as CategoryId) || 'ambalaj',
        supplierId: p.supplier_id,
        supplierName: p.supplier_name,
        city: p.city,
        district: distPart || 'Merkez',
        fullAddress: addrPart || `${distPart || 'Merkez'} / ${p.city}`,
        minOrder: p.min_order,
        unitPrice: p.unit_price,
        unit: p.unit,
        deliveryDays: p.delivery_days || 3,
        badge: p.badge || undefined,
        description: p.description,
        tags: Array.isArray(p.tags) ? p.tags : [],
        imageUrl: p.image_url,
        inStock: p.in_stock ?? true,
        isUserCreated: true,
      };
    }),
    error: null,
  };
}

export async function insertProductToDb(prd: Product): Promise<{ error: string | null }> {
  const combinedDistrict = prd.fullAddress ? `${prd.district} | ${prd.fullAddress}` : prd.district;
  const payload = {
    id: prd.id,
    title: prd.title,
    category: prd.category,
    supplier_id: prd.supplierId,
    supplier_name: prd.supplierName,
    city: prd.city,
    district: combinedDistrict,
    min_order: prd.minOrder,
    unit_price: prd.unitPrice,
    unit: prd.unit,
    delivery_days: prd.deliveryDays,
    badge: prd.badge || null,
    description: prd.description,
    tags: prd.tags,
    image_url: prd.imageUrl,
    in_stock: prd.inStock,
  };
  const { error } = await supabaseFetch('products', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { error };
}

export const SUPABASE_SQL_SCHEMA = `-- Bulsepetle Supabase (PostgreSQL) Kurulum SQL Kodu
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
  status text not null default 'Beklemede',
  created_at timestamptz not null default now()
);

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

alter table public.pre_applications enable row level security;
alter table public.buyer_requests enable row level security;
alter table public.products enable row level security;

drop policy if exists "Public select pre_applications" on public.pre_applications;
drop policy if exists "Public update pre_applications" on public.pre_applications;
drop policy if exists "Public all pre_applications" on public.pre_applications;
drop policy if exists "Public insert pre_applications" on public.pre_applications;
drop policy if exists "Only insert pre_applications" on public.pre_applications;
create policy "Only insert pre_applications" on public.pre_applications for insert with check (true);

drop policy if exists "Public all buyer_requests" on public.buyer_requests;
drop policy if exists "Public read buyer_requests" on public.buyer_requests;
drop policy if exists "Public insert buyer_requests" on public.buyer_requests;
create policy "Public read buyer_requests" on public.buyer_requests for select using (true);
create policy "Public insert buyer_requests" on public.buyer_requests for insert with check (true);

drop policy if exists "Public all products" on public.products;
drop policy if exists "Public read products" on public.products;
drop policy if exists "Public insert products" on public.products;
create policy "Public read products" on public.products for select using (true);
create policy "Public insert products" on public.products for insert with check (true);`;
