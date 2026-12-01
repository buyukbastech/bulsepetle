import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  CategoryId,
  Supplier,
  Product,
  BuyerRequest,
  Offer,
  PreApplication,
  ApplicationRole,
  ApplicationStatus,
  UserProfile,
  ConversationThread,
  NotificationItem,
} from './types';
import {
  CATEGORIES,
  CITIES,
  POPULAR_TAGS,
  INITIAL_SUPPLIERS,
  INITIAL_PRODUCTS,
  INITIAL_REQUESTS,
  INITIAL_PRE_APPLICATIONS,
  INITIAL_PROFILES,
  INITIAL_CONVERSATIONS,
  INITIAL_NOTIFICATIONS,
} from './data/mockData';
import {
  ALL_81_PROVINCES,
  getDistrictsForProvince,
  TURKEY_REGIONS,
  TurkeyRegion,
  getRegionForProvince,
  calculateLocationMatch,
} from './data/turkeyLocations';
import {
  getSupabaseConfig,
  saveSupabaseConfig,
  isSupabaseConfigured,
  testSupabaseConnection,
  fetchPreApplicationsFromDb,
  insertPreApplicationToDb,
  updatePreApplicationStatusInDb,
  fetchBuyerRequestsFromDb,
  insertBuyerRequestToDb,
  updateBuyerRequestInDb,
  fetchProductsFromDb,
  insertProductToDb,
  deleteProductFromDb,
  SUPABASE_SQL_SCHEMA,
} from './lib/supabase';
import ImageUploader from './components/ImageUploader';
import ProfileDashboardModal from './components/ProfileDashboardModal';

type DiscoveryTab = 'suppliers' | 'products' | 'requests';
type SortOption = 'recommended' | 'nearest' | 'fastest' | 'price-asc' | 'price-desc';
type ActiveModal =
  | null
  | 'create-request'
  | 'add-product'
  | 'supplier-detail'
  | 'request-detail'
  | 'pre-register'
  | 'sepet-detail'
  | 'profile-dashboard'
  | 'login'
  | 'guide';

const STORAGE_KEYS = {
  SUPPLIERS: 'bulsepetle_suppliers_v4',
  PRODUCTS: 'bulsepetle_products_v4',
  REQUESTS: 'bulsepetle_requests_v4',
  SAVED_IDS: 'bulsepetle_saved_v4',
  APPLICATIONS: 'bulsepetle_pre_applications_v4',
  PROFILES: 'bulsepetle_profiles_v4',
  ACTIVE_SESSION: 'bulsepetle_active_session_v1',
  CONVERSATIONS: 'bulsepetle_conversations_v4',
  NOTIFICATIONS: 'bulsepetle_notifications_v4',
};

function readStoredValue<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
}

function persistStoredValue(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable or full (for example, after image uploads).
  }
}

function parsePriceNumber(priceStr: string): number {
  const cleaned = priceStr.replace(/[^\d,]/g, '').replace(',', '.');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

export default function App() {
  // Persistent state initialized from LocalStorage or mockData
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => {
    const storedSuppliers = readStoredValue(STORAGE_KEYS.SUPPLIERS, INITIAL_SUPPLIERS);
    return Array.isArray(storedSuppliers)
      ? storedSuppliers.filter((supplier) => supplier.name.trim() !== 'Ahmet Lojistik')
      : INITIAL_SUPPLIERS;
  });

  const [products, setProducts] = useState<Product[]>(() => {
    return readStoredValue(STORAGE_KEYS.PRODUCTS, INITIAL_PRODUCTS);
  });

  const [requests, setRequests] = useState<BuyerRequest[]>(() => {
    return readStoredValue(STORAGE_KEYS.REQUESTS, INITIAL_REQUESTS);
  });

  const [sepetIds, setSepetIds] = useState<string[]>(() => {
    return readStoredValue(STORAGE_KEYS.SAVED_IDS, ['prd-1']);
  });

  const [applications, setApplications] = useState<PreApplication[]>(() => {
    return readStoredValue(STORAGE_KEYS.APPLICATIONS, INITIAL_PRE_APPLICATIONS);
  });

  const [profiles, setProfiles] = useState<UserProfile[]>(() => {
    return readStoredValue(STORAGE_KEYS.PROFILES, INITIAL_PROFILES);
  });

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    return readStoredValue<UserProfile | null>(STORAGE_KEYS.ACTIVE_SESSION, null);
  });
  const [loginInput, setLoginInput] = useState<string>('');

  const [conversations, setConversations] = useState<ConversationThread[]>(() => {
    return readStoredValue(STORAGE_KEYS.CONVERSATIONS, INITIAL_CONVERSATIONS);
  });

  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    return readStoredValue(STORAGE_KEYS.NOTIFICATIONS, INITIAL_NOTIFICATIONS);
  });

  // Live Supabase Connection States
  const [sbUrl, setSbUrl] = useState<string>(() => getSupabaseConfig().url);
  const [sbAnonKey, setSbAnonKey] = useState<string>(() => getSupabaseConfig().anonKey);
  const [dbConnected, setDbConnected] = useState<boolean>(() => isSupabaseConfigured());
  const [dbStatusMsg, setDbStatusMsg] = useState<string>('');
  const [isSyncingDb, setIsSyncingDb] = useState<boolean>(false);
  const [showSqlSchema, setShowSqlSchema] = useState<boolean>(false);

  // Hydrate images & fullAddress on HMR
  useEffect(() => {
    setSuppliers((prev) =>
      prev.map((s) => {
        const init = INITIAL_SUPPLIERS.find((is) => is.id === s.id);
        return {
          ...s,
          fullAddress: s.fullAddress || init?.fullAddress || `${s.district} / ${s.city}`,
          sampleImages: s.sampleImages && s.sampleImages.length > 0 ? s.sampleImages : init?.sampleImages || [],
        };
      }),
    );
    setProducts((prev) =>
      prev.map((p) => {
        const init = INITIAL_PRODUCTS.find((ip) => ip.id === p.id);
        return {
          ...p,
          imageUrl:
            p.imageUrl ||
            init?.imageUrl ||
            'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=700&q=80',
        };
      }),
    );
    setRequests((prev) =>
      prev.map((r) => {
        const init = INITIAL_REQUESTS.find((ir) => ir.id === r.id);
        return {
          ...r,
          fullAddress: r.fullAddress || init?.fullAddress || `${r.district} / ${r.city}`,
        };
      }),
    );
  }, []);

  // Load live data from Supabase on mount / HMR if configured
  useEffect(() => {
    const cfg = getSupabaseConfig();
    if (cfg.url && cfg.anonKey) {
      setSbUrl(cfg.url);
      setSbAnonKey(cfg.anonKey);
    }
    if (isSupabaseConfigured()) {
      setDbConnected(true);
      fetchProductsFromDb().then(({ data, error }) => {
        if (!error && data && data.length > 0) {
          setProducts((prev) => {
            const dbIds = new Set(data.map((d) => d.id));
            return [...data, ...prev.filter((p) => !dbIds.has(p.id))];
          });
        }
      });
      fetchBuyerRequestsFromDb().then(({ data, error }) => {
        if (!error && data && data.length > 0) {
          setRequests((prev) => {
            const dbIds = new Set(data.map((d) => d.id));
            return [...data, ...prev.filter((r) => !dbIds.has(r.id))];
          });
        }
      });
    }
  }, [dbConnected]);

  useEffect(() => {
    persistStoredValue(STORAGE_KEYS.PROFILES, profiles);
  }, [profiles]);

  useEffect(() => {
    if (currentUser) {
      persistStoredValue(STORAGE_KEYS.ACTIVE_SESSION, currentUser);
    } else {
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
    }
  }, [currentUser]);

  useEffect(() => {
    persistStoredValue(STORAGE_KEYS.CONVERSATIONS, conversations);
  }, [conversations]);

  useEffect(() => {
    persistStoredValue(STORAGE_KEYS.NOTIFICATIONS, notifications);
  }, [notifications]);

  useEffect(() => {
    persistStoredValue(STORAGE_KEYS.SUPPLIERS, suppliers);
  }, [suppliers]);

  useEffect(() => {
    persistStoredValue(STORAGE_KEYS.PRODUCTS, products);
  }, [products]);

  useEffect(() => {
    persistStoredValue(STORAGE_KEYS.REQUESTS, requests);
  }, [requests]);

  useEffect(() => {
    persistStoredValue(STORAGE_KEYS.SAVED_IDS, sepetIds);
  }, [sepetIds]);

  useEffect(() => {
    persistStoredValue(STORAGE_KEYS.APPLICATIONS, applications);
  }, [applications]);

  // Filter, Region, District, Sort & Discovery states
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>('tumu');
  const [selectedRegion, setSelectedRegion] = useState<TurkeyRegion>('Tüm Bölgeler');
  const [selectedCity, setSelectedCity] = useState<string>('Tüm şehirler');
  const [selectedDistrictFilter, setSelectedDistrictFilter] = useState<string>('Tüm ilçeler');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeTab, setActiveTab] = useState<DiscoveryTab>('suppliers');
  const [nearbyOnly, setNearbyOnly] = useState<boolean>(false);
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [matchMyLocationOnly, setMatchMyLocationOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortOption>('recommended');
  const [showAdvancedDiscoveryFilters, setShowAdvancedDiscoveryFilters] = useState(false);

  // Hero interactive request preview index
  const [heroRequestIdx, setHeroRequestIdx] = useState<number>(0);
  const [showRealPricesInHero, setShowRealPricesInHero] = useState<boolean>(true);

  // Modals & selected entities
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<BuyerRequest | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Close modal on Escape key (QA accessibility improvement)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeModal) {
        if (activeModal === 'pre-register') closePreRegModal();
        else setActiveModal(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal]);

  // Pre-Registration Application Form States
  const [appRole, setAppRole] = useState<ApplicationRole>('alici');
  const [appCompanyName, setAppCompanyName] = useState('');
  const [appContactName, setAppContactName] = useState('');
  const [appEmail, setAppEmail] = useState('');
  const [appPhone, setAppPhone] = useState('');
  const [appCity, setAppCity] = useState('İstanbul');
  const [appDistrict, setAppDistrict] = useState('Kadıköy');
  const [appFullAddress, setAppFullAddress] = useState('');
  const [appCategory, setAppCategory] = useState<CategoryId>('ambalaj');
  const [appBusinessType, setAppBusinessType] = useState('Kafe & Restoran');
  const [appTaxInfo, setAppTaxInfo] = useState('');
  const [appMonthlyVolume, setAppMonthlyVolume] = useState('50.000 ₺ - 150.000 ₺ / Ay');
  const [appNotes, setAppNotes] = useState('');
  const [appKvkkAccepted, setAppKvkkAccepted] = useState(true);
  const [isSubmittingApp, setIsSubmittingApp] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [lastSubmittedRef, setLastSubmittedRef] = useState<{
    code: string;
    role: ApplicationRole;
    company: string;
    locationText: string;
    synced: boolean;
  } | null>(null);

  // Instagram and other campaign links can open the relevant registration form directly.
  useEffect(() => {
    const role = new URLSearchParams(window.location.search).get('kayit');
    if (role === 'alici' || role === 'tedarikci') {
      handleSelectAppRole(role);
      setLastSubmittedRef(null);
      setActiveModal('pre-register');
    }
  }, []);

  // Admin Applications filter
  const [adminRoleFilter, setAdminRoleFilter] = useState<'all' | ApplicationRole>('all');

  // Form states: Create Buyer Request
  const [reqTitle, setReqTitle] = useState('');
  const [reqCategory, setReqCategory] = useState<CategoryId>('ambalaj');
  const [reqCity, setReqCity] = useState('İstanbul');
  const [reqDistrict, setReqDistrict] = useState('Kadıköy');
  const [reqFullAddress, setReqFullAddress] = useState('');
  const [reqQuantity, setReqQuantity] = useState('');
  const [reqDeliveryDays, setReqDeliveryDays] = useState('10');
  const [reqBuyerType, setReqBuyerType] = useState('Kafe için');
  const [reqBudget, setReqBudget] = useState('');
  const [reqDescription, setReqDescription] = useState('');

  // Form states: Add Supplier Product (including uploaded product photos)
  const [prdTitle, setPrdTitle] = useState('');
  const [prdCategory, setPrdCategory] = useState<CategoryId>('ambalaj');
  const [prdSupplierName, setPrdSupplierName] = useState('');
  const [prdCity, setPrdCity] = useState('İstanbul');
  const [prdDistrict, setPrdDistrict] = useState('Başakşehir (İkitelli OSB)');
  const [prdFullAddress, setPrdFullAddress] = useState('');
  const [prdMinOrder, setPrdMinOrder] = useState('');
  const [prdUnitPrice, setPrdUnitPrice] = useState('');
  const [prdUnit, setPrdUnit] = useState('adet');
  const [prdDeliveryDays, setPrdDeliveryDays] = useState('5');
  const [prdDescription, setPrdDescription] = useState('');
  const [prdUploadedImages, setPrdUploadedImages] = useState<string[]>([]);

  // Form states: Submit Offer to a Request
  const [offerSupplierName, setOfferSupplierName] = useState('');
  const [offerTotalPrice, setOfferTotalPrice] = useState('');
  const [offerUnitPrice, setOfferUnitPrice] = useState('');
  const [offerDeliveryDays, setOfferDeliveryDays] = useState('7');
  const [offerNote, setOfferNote] = useState('');

  // Quick message state in Supplier modal
  const [directMessageText, setDirectMessageText] = useState('');

  const discoveryRef = useRef<HTMLElement | null>(null);
  const howItWorksRef = useRef<HTMLElement | null>(null);
  const preRegSectionRef = useRef<HTMLElement | null>(null);

  const scrollSectionIntoView = (section: HTMLElement | null) => {
    if (!section) return;
    const headerHeight = document.querySelector('header')?.getBoundingClientRect().height ?? 0;
    const availableHeight = window.innerHeight - headerHeight - 24;
    const sectionHeight = section.getBoundingClientRect().height;
    const verticalGap = Math.max(0, (availableHeight - sectionHeight) / 2);
    const targetTop =
      window.scrollY + section.getBoundingClientRect().top - headerHeight - verticalGap - 12;
    window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  };

  useEffect(() => {
    const path = window.location.pathname.replace(/\/+$/, '');
    if (path === '/on_basvuru' && window.matchMedia('(max-width: 760px)').matches) {
      const role = new URLSearchParams(window.location.search).get('kayit');
      if (role === 'alici' || role === 'tedarikci') handleSelectAppRole(role);
      setLastSubmittedRef(null);
      setActiveModal('pre-register');
      return;
    }
    const target = path === '/on_basvuru'
      ? preRegSectionRef.current
      : path === '/nasil_calisir'
        ? howItWorksRef.current
        : null;
    if (!target) return;
    const frame = window.requestAnimationFrame(() => scrollSectionIntoView(target));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  // Dynamic Province -> District synchronization handlers
  const handleAppCityChange = (newCity: string) => {
    setAppCity(newCity);
    const districts = getDistrictsForProvince(newCity);
    setAppDistrict(districts[0] || 'Merkez');
  };

  const handleReqCityChange = (newCity: string) => {
    setReqCity(newCity);
    const districts = getDistrictsForProvince(newCity);
    setReqDistrict(districts[0] || 'Merkez');
  };

  const handlePrdCityChange = (newCity: string) => {
    setPrdCity(newCity);
    const districts = getDistrictsForProvince(newCity);
    setPrdDistrict(districts[0] || 'Merkez');
  };

  // Auto-detect or format user location into text address
  const handleDetectLocationText = (target: 'app' | 'req' | 'prd') => {
    const applyFallbackText = () => {
      if (target === 'app') {
        const text = `${appDistrict} Merkez Mah. Ticaret Cad. No: 12 · ${appDistrict} / ${appCity}`;
        setAppFullAddress(text);
      } else if (target === 'req') {
        const text = `${reqDistrict} Mah. Teslimat Noktası No: 8 · ${reqDistrict} / ${reqCity}`;
        setReqFullAddress(text);
      } else {
        const text = `${prdDistrict} Sanayi Bölgesi Depo Blok No: 4 · ${prdDistrict} / ${prdCity}`;
        setPrdFullAddress(text);
      }
      setIsLocating(false);
      showToast('Seçili il ve ilçeye göre konum metni oluşturuldu.');
    };

    if (!navigator.geolocation) {
      applyFallbackText();
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=tr`,
          );
          if (res.ok) {
            const data = await res.json();
            const addr = data.address || {};
            const detectedCity = addr.province || addr.city || addr.state || '';
            const matchedProvince = ALL_81_PROVINCES.find(
              (p) => p.toLowerCase() === detectedCity.toLowerCase(),
            );
            const detectedDistrict = addr.town || addr.county || addr.suburb || addr.city_district || '';
            const displayText =
              data.display_name ||
              `${addr.road || ''} ${addr.neighbourhood || ''} ${detectedDistrict} / ${detectedCity} (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`;

            if (target === 'app') {
              if (matchedProvince) {
                setAppCity(matchedProvince);
                const dList = getDistrictsForProvince(matchedProvince);
                const mDist = dList.find((d) => d.toLowerCase().includes(detectedDistrict.toLowerCase()));
                setAppDistrict(mDist || dList[0]);
              }
              setAppFullAddress(displayText);
            } else if (target === 'req') {
              if (matchedProvince) {
                setReqCity(matchedProvince);
                const dList = getDistrictsForProvince(matchedProvince);
                const mDist = dList.find((d) => d.toLowerCase().includes(detectedDistrict.toLowerCase()));
                setReqDistrict(mDist || dList[0]);
              }
              setReqFullAddress(displayText);
            } else {
              if (matchedProvince) {
                setPrdCity(matchedProvince);
                const dList = getDistrictsForProvince(matchedProvince);
                const mDist = dList.find((d) => d.toLowerCase().includes(detectedDistrict.toLowerCase()));
                setPrdDistrict(mDist || dList[0]);
              }
              setPrdFullAddress(displayText);
            }
            setIsLocating(false);
            showToast('Canlı GPS konumunuz metin adres olarak yazıldı!');
          } else {
            applyFallbackText();
          }
        } catch {
          applyFallbackText();
        }
      },
      () => {
        applyFallbackText();
      },
      { timeout: 6000 },
    );
  };

  // Switch default business type & volume when toggling Alıcı vs Tedarikçi
  const handleSelectAppRole = (role: ApplicationRole) => {
    setAppRole(role);
    if (role === 'alici') {
      setAppBusinessType('Kafe & Restoran');
      setAppMonthlyVolume('50.000 ₺ - 150.000 ₺ / Ay');
    } else {
      setAppBusinessType('Üretici Fabrika / İmalatçı');
      setAppMonthlyVolume('250.000 ₺+ Sevkiyat Kapasitesi');
    }
  };

  // Submit Pre-Registration Application (Saves to Live Supabase DB + LocalStorage)
  const handlePreApplicationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !appCompanyName.trim() ||
      !appContactName.trim() ||
      !appEmail.trim() ||
      !appPhone.trim() ||
      !appFullAddress.trim()
    ) {
      showToast('Lütfen firma, iletişim ve açık adres / konum alanlarını doldurun.');
      return;
    }

    const digitsOnlyPhone = appPhone.replace(/\D/g, '');
    if (digitsOnlyPhone.length < 10) {
      showToast('Lütfen geçerli bir telefon numarası girin (En az 10 rakam, örn: 05XX XXX XX XX).');
      return;
    }

    if (appRole === 'tedarikci' && !appTaxInfo.trim()) {
      showToast('Tedarikçi başvurularında Vergi Dairesi ve Vergi No alanı zorunludur.');
      return;
    }

    setIsSubmittingApp(true);
    const refCode = `BS-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const formattedLocationText = `${appFullAddress.trim()} (${appDistrict} / ${appCity})`;

    const baseApp: Omit<PreApplication, 'id' | 'createdAt' | 'syncedToSupabase'> = {
      referenceCode: refCode,
      role: appRole,
      companyName: appCompanyName.trim(),
      contactName: appContactName.trim(),
      email: appEmail.trim(),
      phone: appPhone.trim(),
      city: appCity,
      district: appDistrict,
      fullAddress: appFullAddress.trim(),
      category: appCategory,
      businessOrSupplierType: appBusinessType.trim(),
      taxInfo: appTaxInfo.trim(),
      monthlyVolume: appMonthlyVolume.trim(),
      notes:
        appNotes.trim() ||
        (appRole === 'alici'
          ? 'Kurumsal alıcı olarak ön kayıt başvurusu.'
          : 'Doğrulanmış tedarikçi olarak ön kayıt başvurusu.'),
      status: 'Beklemede',
    };

    let savedApp: PreApplication = {
      ...baseApp,
      id: `app-${Date.now()}`,
      createdAt: 'Şimdi',
      syncedToSupabase: false,
    };

    if (isSupabaseConfigured()) {
      const { data, error } = await insertPreApplicationToDb(baseApp);
      if (!error && data) {
        savedApp = data;
        setDbConnected(true);
      }
    }

    setApplications((prev) => [savedApp, ...prev]);

    // Create distinct UserProfile for the registered Buyer or Supplier & auto-login
    const newSupplierId = appRole === 'tedarikci' ? `sup-${Date.now()}` : undefined;
    const newProfile: UserProfile = {
      id: `usr-${Date.now()}`,
      role: appRole,
      companyName: savedApp.companyName,
      contactName: savedApp.contactName,
      email: savedApp.email,
      phone: savedApp.phone,
      city: savedApp.city,
      district: savedApp.district,
      fullAddress: savedApp.fullAddress,
      category: savedApp.category,
      businessOrSupplierType: savedApp.businessOrSupplierType,
      taxInfo: savedApp.taxInfo,
      supplierId: newSupplierId,
      createdAt: 'Şimdi',
    };

    setProfiles((prev) => [newProfile, ...prev]);
    setCurrentUser(newProfile);

    // If Supplier registered, add them directly to the live Suppliers showcase in their region WITHOUT fake sample products
    if (appRole === 'tedarikci' && newSupplierId) {
      const initials = savedApp.companyName
        .split(' ')
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || 'T')
        .join('');

      const newLiveSupplier: Supplier = {
        id: newSupplierId,
        name: savedApp.companyName,
        initials: initials || 'TD',
        category: savedApp.category,
        city: savedApp.city,
        district: savedApp.district,
        fullAddress: savedApp.fullAddress,
        rating: 5.0,
        reviewCount: 1,
        verified: Boolean(savedApp.taxInfo),
        responseTime: '15 dk içinde',
        deliveryDays: '1-5 gün',
        minOrderAmount: 'Teklife Açık',
        description: savedApp.notes,
        specialties: [getCategoryLabel(savedApp.category), savedApp.businessOrSupplierType],
        completedDeals: 0,
        phone: savedApp.phone,
        email: savedApp.email,
        taxInfo: savedApp.taxInfo,
        distanceKm: 1.0,
        sampleImages: [], // No fake sample images for newly registered suppliers!
        isUserCreated: true,
      };
      setSuppliers((prev) => [newLiveSupplier, ...prev]);

      // Notify the newly registered supplier about matching requests in their region
      const regionName = getRegionForProvince(savedApp.city);
      const welcomeNotif: NotificationItem = {
        id: `notif-${Date.now()}`,
        recipientRole: 'tedarikci',
        recipientId: newSupplierId,
        recipientName: savedApp.companyName,
        title: `${savedApp.city} (${regionName}) Tedarikçi Profiliniz Aktif!`,
        body: `Hoş geldiniz! Vitrininize ürün görsellerinizi yükleyebilir ve bölgenizdeki açık alıcı taleplerine teklif verebilirsiniz.`,
        type: 'match',
        read: false,
        createdAt: 'Şimdi',
      };
      setNotifications((prev) => [welcomeNotif, ...prev]);
    } else {
      // Notify the newly registered buyer about matching suppliers in their region
      const regionName = getRegionForProvince(savedApp.city);
      const welcomeNotif: NotificationItem = {
        id: `notif-${Date.now()}`,
        recipientRole: 'alici',
        recipientId: newProfile.id,
        recipientName: savedApp.companyName,
        title: `${savedApp.city} (${regionName}) Alıcı Profiliniz Aktif!`,
        body: `Bölgenizdeki doğrulanmış tedarikçilerle eşleştirildiniz. Tedarikçilere soru sorabilir ve yanıtları buradan takip edebilirsiniz.`,
        type: 'match',
        read: false,
        createdAt: 'Şimdi',
      };
      setNotifications((prev) => [welcomeNotif, ...prev]);
    }

    // Automatically match & filter the showcase to the user's registered Region & City
    setSelectedRegion(getRegionForProvince(savedApp.city));
    setSelectedCity(savedApp.city);
    setSelectedDistrictFilter('Tüm ilçeler');

    setIsSubmittingApp(false);
    setLastSubmittedRef({
      code: refCode,
      role: appRole,
      company: savedApp.companyName,
      locationText: formattedLocationText,
      synced: Boolean(savedApp.syncedToSupabase),
    });

    setAppCompanyName('');
    setAppContactName('');
    setAppEmail('');
    setAppPhone('');
    setAppFullAddress('');
    setAppTaxInfo('');
    setAppNotes('');

    showToast(
      `Ön kayıt başvurunuz (${refCode}) başarıyla alındı! ${
        appRole === 'tedarikci' ? 'Satıcı' : 'Alıcı'
      } profiliniz oluşturuldu.`,
    );
  };

  // Connect & Test Supabase from UI
  const handleSaveAndTestSupabase = async (e: React.FormEvent) => {
    e.preventDefault();
    saveSupabaseConfig({ url: sbUrl, anonKey: sbAnonKey });
    setIsSyncingDb(true);
    const res = await testSupabaseConnection();
    setDbStatusMsg(res.message);
    setDbConnected(res.ok);

    if (res.ok) {
      const { data } = await fetchPreApplicationsFromDb();
      if (data) {
        setApplications((prev) => {
          const dbCodes = new Set(data.map((d) => d.referenceCode));
          const unsyncedLocal = prev.filter((p) => !dbCodes.has(p.referenceCode));
          return [...data, ...unsyncedLocal];
        });
      }
      showToast('Canlı Supabase veritabanı bağlantısı doğrulandı!');
    }
    setIsSyncingDb(false);
  };

  // Sync unsynced local applications to Supabase
  const handleSyncLocalApplicationsToDb = async () => {
    if (!isSupabaseConfigured()) {
      showToast('Önce Supabase Project URL ve Anon Key bilgilerini kaydedin.');
      return;
    }
    setIsSyncingDb(true);
    let syncedCount = 0;
    const updatedList: PreApplication[] = [];

    for (const app of applications) {
      if (app.syncedToSupabase) {
        updatedList.push(app);
        continue;
      }
      const { data, error } = await insertPreApplicationToDb({
        referenceCode: app.referenceCode,
        role: app.role,
        companyName: app.companyName,
        contactName: app.contactName,
        email: app.email,
        phone: app.phone,
        city: app.city,
        district: app.district,
        fullAddress: app.fullAddress,
        category: app.category,
        businessOrSupplierType: app.businessOrSupplierType,
        taxInfo: app.taxInfo,
        monthlyVolume: app.monthlyVolume,
        notes: app.notes,
        status: app.status,
      });
      if (!error && data) {
        updatedList.push(data);
        syncedCount++;
      } else {
        updatedList.push(app);
      }
    }

    setApplications(updatedList);
    setIsSyncingDb(false);
    showToast(`${syncedCount} başvuru canlı Supabase veritabanına senkronize edildi.`);
  };

  const handleUpdateApplicationStatus = async (app: PreApplication, newStatus: ApplicationStatus) => {
    setApplications((prev) =>
      prev.map((item) => (item.id === app.id ? { ...item, status: newStatus } : item)),
    );
    if (app.syncedToSupabase && isSupabaseConfigured()) {
      await updatePreApplicationStatusInDb(app.id, newStatus);
    }
    showToast(`${app.companyName} başvuru durumu "${newStatus}" olarak güncellendi.`);
  };

  const activeUserCity = currentUser?.city || (selectedCity !== 'Tüm şehirler' ? selectedCity : 'İstanbul');
  const activeUserDistrict =
    currentUser?.district || (selectedDistrictFilter !== 'Tüm ilçeler' ? selectedDistrictFilter : 'Kadıköy');
  const activeUserCategory = currentUser?.category || selectedCategory;

  // Two-way Messaging & Notification Handlers (Buyer <-> Supplier)
  const handleAskQuestionToSupplier = (supplier: Supplier, messageText: string) => {
    if (!messageText.trim()) return;

    const buyerId = currentUser?.role === 'alici' ? currentUser.id : 'usr-guest-buyer';
    const buyerName =
      currentUser?.role === 'alici' ? currentUser.companyName : 'Kurumsal Alıcı İşletme';
    const buyerCity = currentUser?.role === 'alici' ? currentUser.city : activeUserCity;
    const buyerDistrict = currentUser?.role === 'alici' ? currentUser.district : activeUserDistrict;

    // Check if a conversation already exists between this buyer and supplier
    const existingConv = conversations.find(
      (c) => c.supplierId === supplier.id && c.buyerName === buyerName,
    );

    const newMsgId = `msg-${Date.now()}`;
    let targetConvId = existingConv?.id || `conv-${Date.now()}`;

    if (existingConv) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === existingConv.id
            ? {
                ...c,
                updatedAt: 'Şimdi',
                messages: [
                  ...c.messages,
                  {
                    id: newMsgId,
                    conversationId: existingConv.id,
                    senderId: buyerId,
                    senderName: buyerName,
                    senderRole: 'alici',
                    text: messageText.trim(),
                    createdAt: 'Şimdi',
                  },
                ],
              }
            : c,
        ),
      );
    } else {
      const newConv: ConversationThread = {
        id: targetConvId,
        buyerId,
        buyerName,
        buyerCity,
        buyerDistrict,
        supplierId: supplier.id,
        supplierName: supplier.name,
        supplierCity: supplier.city,
        supplierDistrict: supplier.district,
        subject: `${supplier.name} · Ürün & Toptan Fiyat Sorusu`,
        updatedAt: 'Şimdi',
        messages: [
          {
            id: newMsgId,
            conversationId: targetConvId,
            senderId: buyerId,
            senderName: buyerName,
            senderRole: 'alici',
            text: messageText.trim(),
            createdAt: 'Şimdi',
          },
        ],
      };
      setConversations((prev) => [newConv, ...prev]);
    }

    // Create unread notification for the Supplier!
    const supplierNotif: NotificationItem = {
      id: `notif-${Date.now()}`,
      recipientRole: 'tedarikci',
      recipientId: supplier.id,
      recipientName: supplier.name,
      title: `Yeni Alıcı Sorusu (${buyerDistrict} / ${buyerCity})`,
      body: `${buyerName} size soru gönderdi: "${messageText.trim().slice(0, 90)}"`,
      type: 'question',
      conversationId: targetConvId,
      read: false,
      createdAt: 'Şimdi',
    };

    setNotifications((prev) => [supplierNotif, ...prev]);
    showToast(`${supplier.name} tedarikçisine sorunuz iletildi ve satıcı paneline bildirim düştü!`);
  };

  const handleSendMessageInThread = (conversationId: string, text: string) => {
    const conv = conversations.find((c) => c.id === conversationId);
    if (!conv || !text.trim() || !currentUser) return;

    const senderRole = currentUser.role;
    const senderName = currentUser.companyName;

    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? {
              ...c,
              updatedAt: 'Şimdi',
              messages: [
                ...c.messages,
                {
                  id: `msg-${Date.now()}`,
                  conversationId,
                  senderId: currentUser.id,
                  senderName,
                  senderRole,
                  text: text.trim(),
                  createdAt: 'Şimdi',
                },
              ],
            }
          : c,
      ),
    );

    if (senderRole === 'tedarikci') {
      // Supplier answered Buyer -> Notify Buyer in their profile!
      const buyerNotif: NotificationItem = {
        id: `notif-${Date.now()}`,
        recipientRole: 'alici',
        recipientId: conv.buyerId,
        recipientName: conv.buyerName,
        title: `Tedarikçi Yanıtı: ${conv.supplierName}`,
        body: `${conv.supplierName} sorunuzu yanıtladı: "${text.trim().slice(0, 90)}"`,
        type: 'reply',
        conversationId,
        read: false,
        createdAt: 'Şimdi',
      };
      setNotifications((prev) => [buyerNotif, ...prev]);
      showToast(`Cevabınız ${conv.buyerName} alıcı profiline bildirim olarak gönderildi!`);
    } else {
      // Buyer replied to Supplier -> Notify Supplier in their profile!
      const supNotif: NotificationItem = {
        id: `notif-${Date.now()}`,
        recipientRole: 'tedarikci',
        recipientId: conv.supplierId,
        recipientName: conv.supplierName,
        title: `Alıcıdan Yeni Mesaj: ${conv.buyerName}`,
        body: `${conv.buyerName}: "${text.trim().slice(0, 90)}"`,
        type: 'question',
        conversationId,
        read: false,
        createdAt: 'Şimdi',
      };
      setNotifications((prev) => [supNotif, ...prev]);
      showToast(`Mesajınız ${conv.supplierName} satıcı profiline bildirim olarak gönderildi!`);
    }
  };

  const handleMarkNotificationRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const handleMarkAllNotificationsRead = () => {
    if (!currentUser) return;
    setNotifications((prev) =>
      prev.map((n) => (n.recipientRole === currentUser.role ? { ...n, read: true } : n)),
    );
  };

  // Filtered & Location-Matched Lists
  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = suppliers.filter((s) => {
      const catMatch = selectedCategory === 'tumu' || s.category === selectedCategory;
      const regionMatch =
        selectedRegion === 'Tüm Bölgeler' || getRegionForProvince(s.city) === selectedRegion;
      const cityMatch = selectedCity === 'Tüm şehirler' || s.city === selectedCity;
      const distMatch =
        selectedDistrictFilter === 'Tüm ilçeler' || s.district === selectedDistrictFilter;
      const myLocMatch =
        !matchMyLocationOnly ||
        s.city === activeUserCity ||
        getRegionForProvince(s.city) === getRegionForProvince(activeUserCity);
      const verMatch = !verifiedOnly || s.verified;
      const queryMatch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q) ||
        (s.fullAddress && s.fullAddress.toLowerCase().includes(q)) ||
        s.specialties.some((sp) => sp.toLowerCase().includes(q));
      return catMatch && regionMatch && cityMatch && distMatch && myLocMatch && verMatch && queryMatch;
    });

    if (nearbyOnly || sortBy === 'nearest' || matchMyLocationOnly) {
      list = [...list].sort((a, b) => {
        const matchA = calculateLocationMatch(
          activeUserCity,
          activeUserDistrict,
          activeUserCategory,
          a.city,
          a.district,
          a.category,
        ).score;
        const matchB = calculateLocationMatch(
          activeUserCity,
          activeUserDistrict,
          activeUserCategory,
          b.city,
          b.district,
          b.category,
        ).score;
        if (matchB !== matchA) return matchB - matchA;
        return (a.distanceKm ?? 99) - (b.distanceKm ?? 99);
      });
    } else if (sortBy === 'price-asc') {
      list = [...list].sort((a, b) => parsePriceNumber(a.minOrderAmount) - parsePriceNumber(b.minOrderAmount));
    } else if (sortBy === 'price-desc') {
      list = [...list].sort((a, b) => parsePriceNumber(b.minOrderAmount) - parsePriceNumber(a.minOrderAmount));
    } else {
      list = [...list].sort((a, b) => b.rating - a.rating);
    }
    return list;
  }, [
    suppliers,
    selectedCategory,
    selectedRegion,
    selectedCity,
    selectedDistrictFilter,
    matchMyLocationOnly,
    activeUserCity,
    activeUserDistrict,
    activeUserCategory,
    searchQuery,
    nearbyOnly,
    verifiedOnly,
    sortBy,
  ]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = products.filter((p) => {
      const catMatch = selectedCategory === 'tumu' || p.category === selectedCategory;
      const regionMatch =
        selectedRegion === 'Tüm Bölgeler' || getRegionForProvince(p.city) === selectedRegion;
      const cityMatch = selectedCity === 'Tüm şehirler' || p.city === selectedCity;
      const distMatch =
        selectedDistrictFilter === 'Tüm ilçeler' || p.district === selectedDistrictFilter;
      const myLocMatch =
        !matchMyLocationOnly ||
        p.city === activeUserCity ||
        getRegionForProvince(p.city) === getRegionForProvince(activeUserCity);
      const queryMatch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.district.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q));
      return catMatch && regionMatch && cityMatch && distMatch && myLocMatch && queryMatch;
    });

    if (sortBy === 'price-asc') {
      list = [...list].sort((a, b) => parsePriceNumber(a.unitPrice) - parsePriceNumber(b.unitPrice));
    } else if (sortBy === 'price-desc') {
      list = [...list].sort((a, b) => parsePriceNumber(b.unitPrice) - parsePriceNumber(a.unitPrice));
    } else if (sortBy === 'fastest') {
      list = [...list].sort((a, b) => a.deliveryDays - b.deliveryDays);
    }
    return list;
  }, [
    products,
    selectedCategory,
    selectedRegion,
    selectedCity,
    selectedDistrictFilter,
    matchMyLocationOnly,
    activeUserCity,
    searchQuery,
    sortBy,
  ]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      const catMatch = selectedCategory === 'tumu' || r.category === selectedCategory;
      const regionMatch =
        selectedRegion === 'Tüm Bölgeler' || getRegionForProvince(r.city) === selectedRegion;
      const cityMatch = selectedCity === 'Tüm şehirler' || r.city === selectedCity;
      const distMatch =
        selectedDistrictFilter === 'Tüm ilçeler' || r.district === selectedDistrictFilter;
      const myLocMatch =
        !matchMyLocationOnly ||
        r.city === activeUserCity ||
        getRegionForProvince(r.city) === getRegionForProvince(activeUserCity);
      const queryMatch =
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q) ||
        (r.fullAddress && r.fullAddress.toLowerCase().includes(q)) ||
        r.buyerType.toLowerCase().includes(q);
      return catMatch && regionMatch && cityMatch && distMatch && myLocMatch && queryMatch;
    });
  }, [
    requests,
    selectedCategory,
    selectedRegion,
    selectedCity,
    selectedDistrictFilter,
    matchMyLocationOnly,
    activeUserCity,
    searchQuery,
  ]);

  const filteredApplications = useMemo(() => {
    if (adminRoleFilter === 'all') return applications;
    return applications.filter((a) => a.role === adminRoleFilter);
  }, [applications, adminRoleFilter]);

  const activeAdvancedFilterCount = [
    selectedDistrictFilter !== 'Tüm ilçeler',
    matchMyLocationOnly,
    verifiedOnly,
    Boolean(searchQuery.trim()),
  ].filter(Boolean).length;

  const scrollToDiscovery = (tab?: DiscoveryTab) => {
    if (tab) setActiveTab(tab);
    setTimeout(() => {
      discoveryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const scrollToPreReg = (role: ApplicationRole) => {
    handleSelectAppRole(role);
    setLastSubmittedRef(null);
    setIsMobileMenuOpen(false);
    navigateToPagePath('/on_basvuru');
    if (window.matchMedia('(max-width: 760px)').matches) {
      setActiveModal('pre-register');
      return;
    }
    setTimeout(() => {
      scrollSectionIntoView(preRegSectionRef.current);
    }, 50);
  };

  const navigateToPagePath = (path: string) => {
    const url = new URL(window.location.href);
    url.pathname = path;
    url.searchParams.delete('kayit');
    if (window.location.pathname !== path || window.location.search !== url.search) {
      window.history.pushState({}, '', url);
    }
  };

  const scrollToHowItWorks = () => {
    navigateToPagePath('/nasil_calisir');
    howItWorksRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openPreRegModal = (role: ApplicationRole) => {
    handleSelectAppRole(role);
    setLastSubmittedRef(null);
    const url = new URL(window.location.href);
    url.searchParams.set('kayit', role);
    window.history.replaceState({}, '', url);
    setActiveModal('pre-register');
  };

  const closePreRegModal = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('kayit');
    window.history.replaceState({}, '', url);
    setActiveModal(null);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    scrollToDiscovery();
  };

  const handlePopularTagClick = (tag: string) => {
    setSearchQuery(tag);
    setSelectedCategory('tumu');
    setActiveTab('products');
    scrollToDiscovery('products');
  };

  const handleNearbyClick = () => {
    setNearbyOnly(true);
    setSortBy('nearest');
    setActiveTab('suppliers');
    scrollToDiscovery('suppliers');
    showToast('Konuma göre en yakın toptancılar sıralandı');
  };

  const toggleSepetItem = (id: string, title: string) => {
    setSepetIds((prev) => {
      if (prev.includes(id)) {
        showToast(`"${title}" talep sepetinden çıkarıldı`);
        return prev.filter((item) => item !== id);
      } else {
        showToast(`"${title}" talep sepetine eklendi`);
        return [...prev, id];
      }
    });
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqTitle.trim() || !reqQuantity.trim()) return;

    const fullAddr =
      reqFullAddress.trim() || `${reqDistrict} Merkez Teslimat Adresi · ${reqDistrict} / ${reqCity}`;

    const newReq: BuyerRequest = {
      id: `req-${Date.now()}`,
      title: reqTitle.trim(),
      category: reqCategory,
      buyerId: currentUser?.id,
      buyerCompanyName: currentUser?.companyName,
      city: reqCity,
      district: reqDistrict,
      fullAddress: fullAddr,
      quantity: reqQuantity.trim(),
      targetDeliveryDays: Number(reqDeliveryDays) || 7,
      buyerType: reqBuyerType.trim() || 'İşletme için',
      description:
        reqDescription.trim() ||
        `${fullAddr} konumundaki işletmemiz için ${reqQuantity} ${reqTitle} teklifi bekliyoruz.`,
      budgetRange: reqBudget.trim() || 'Teklife Açık',
      createdAt: 'Şimdi',
      status: 'Acik',
      offers: [],
      isUserCreated: true,
    };

    setRequests((prev) => [newReq, ...prev]);
    const syncToDatabase = isSupabaseConfigured();
    let syncError: string | null = null;
    if (syncToDatabase) {
      const result = await insertBuyerRequestToDb(newReq);
      syncError = result.error;
    }

    setActiveModal(null);
    setReqTitle('');
    setReqQuantity('');
    setReqFullAddress('');
    setReqDescription('');
    setReqBudget('');
    setSelectedCategory('tumu');
    setActiveTab('requests');
    scrollToDiscovery('requests');
    showToast(
      !syncToDatabase || syncError
        ? 'Talebiniz bu cihazda yayınlandı; veritabanına kaydedilemedi.'
        : 'Talebiniz açık teslimat adresiyle yayınlandı ve veritabanına kaydedildi!',
    );
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prdTitle.trim() || !prdUnitPrice.trim()) return;

    const supplierNameFinal =
      prdSupplierName.trim() ||
      (currentUser?.role === 'tedarikci' ? currentUser.companyName : 'Doğrulanmış Tedarikçi Firma');
    const supplierIdFinal =
      currentUser?.role === 'tedarikci' && currentUser.supplierId ? currentUser.supplierId : 'sup-1';
    const fullAddr = prdFullAddress.trim() || `${prdDistrict} Depo / Fabrika · ${prdDistrict} / ${prdCity}`;
    const coverImage =
      prdUploadedImages[0] ||
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=700&q=80';

    const newProduct: Product = {
      id: `prd-${Date.now()}`,
      title: prdTitle.trim(),
      category: prdCategory,
      supplierId: supplierIdFinal,
      supplierName: supplierNameFinal,
      city: prdCity,
      district: prdDistrict,
      fullAddress: fullAddr,
      minOrder: prdMinOrder.trim() || '100 Adet',
      unitPrice: prdUnitPrice.trim().includes('₺') ? prdUnitPrice.trim() : `${prdUnitPrice.trim()} ₺`,
      unit: prdUnit.trim() || 'adet',
      deliveryDays: Number(prdDeliveryDays) || 3,
      badge: 'Yeni Ürün',
      description:
        prdDescription.trim() ||
        `Sevkiyat Konumu: ${fullAddr}. Doğrudan üreticiden toptan satışa uygun kurumsal ürün.`,
      tags: [CATEGORIES.find((c) => c.id === prdCategory)?.label || 'Toptan'],
      inStock: true,
      imageUrl: coverImage,
      galleryUrls: prdUploadedImages.length > 0 ? prdUploadedImages : [coverImage],
      isUserCreated: true,
    };

    setProducts((prev) => [newProduct, ...prev]);

    // Also attach this real uploaded product image to the supplier's vitrin card!
    setSuppliers((prev) =>
      prev.map((s) =>
        s.id === supplierIdFinal || s.name === supplierNameFinal
          ? {
              ...s,
              sampleImages: [
                { title: newProduct.title, price: newProduct.unitPrice, imageUrl: newProduct.imageUrl },
                ...(s.sampleImages || []),
              ].slice(0, 3),
            }
          : s,
      ),
    );

    const syncToDatabase = isSupabaseConfigured();
    let syncError: string | null = null;
    if (syncToDatabase) {
      const result = await insertProductToDb(newProduct);
      syncError = result.error;
    }

    setActiveModal(null);
    setPrdTitle('');
    setPrdUnitPrice('');
    setPrdMinOrder('');
    setPrdFullAddress('');
    setPrdDescription('');
    setPrdUploadedImages([]);
    setSelectedCategory('tumu');
    setActiveTab('products');
    scrollToDiscovery('products');
    showToast(
      !syncToDatabase || syncError
        ? 'Ürününüz bu cihazda yayınlandı; veritabanına kaydedilemedi.'
        : 'Ürününüz ve görselleri toptancı vitrinine eklendi!',
    );
  };

  const handleSubmitOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest || !offerTotalPrice.trim() || !offerSupplierName.trim()) return;

    const initials = offerSupplierName
      .trim()
      .split(' ')
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || 'T')
      .join('');

    const newOffer: Offer = {
      id: `off-${Date.now()}`,
      requestId: selectedRequest.id,
      supplierId: currentUser?.supplierId || 'sup-custom',
      supplierName: offerSupplierName.trim(),
      supplierInitials: initials || 'T',
      rating: 4.9,
      deliveryDays: Number(offerDeliveryDays) || 5,
      totalPrice: offerTotalPrice.trim().includes('₺') ? offerTotalPrice.trim() : `${offerTotalPrice.trim()} ₺`,
      unitPrice: offerUnitPrice.trim() || 'Özel Teklif',
      note: offerNote.trim() || 'Stoktan hemen sevk, faturalı ve garantili teslimat.',
      badge: 'Yeni Teklif',
      isBestOffer: selectedRequest.offers.length === 0,
      createdAt: 'Şimdi',
    };

    const updatedOffers = [newOffer, ...selectedRequest.offers];
    const updatedRequests = requests.map((r) => {
      if (r.id !== selectedRequest.id) return r;
      const updated = {
        ...r,
        status: 'Teklif Toplandı' as const,
        offers: updatedOffers,
      };
      setSelectedRequest(updated);
      return updated;
    });

    setRequests(updatedRequests);
    if (isSupabaseConfigured()) {
      updateBuyerRequestInDb(selectedRequest.id, 'Teklif Toplandı', updatedOffers);
    }

    // Notify the buyer who owns the request
    if (selectedRequest.buyerId || selectedRequest.buyerCompanyName) {
      const offerNotif: NotificationItem = {
        id: `notif-${Date.now()}`,
        recipientRole: 'alici',
        recipientId: selectedRequest.buyerId || 'usr-buyer-1',
        recipientName: selectedRequest.buyerCompanyName || 'Alıcı İşletme',
        title: `Talebinize Yeni Teklif Geldi: ${newOffer.totalPrice}`,
        body: `${newOffer.supplierName}, "${selectedRequest.title}" talebinize ${newOffer.totalPrice} (${newOffer.deliveryDays} günde teslim) teklif verdi.`,
        type: 'offer',
        requestId: selectedRequest.id,
        read: false,
        createdAt: 'Şimdi',
      };
      setNotifications((prev) => [offerNotif, ...prev]);
    }

    setOfferSupplierName('');
    setOfferTotalPrice('');
    setOfferUnitPrice('');
    setOfferNote('');
    showToast('Teklifiniz alıcıya iletildi ve veritabanında güncellendi!');
  };

  const handleAcceptOffer = (req: BuyerRequest, off: Offer) => {
    const updatedOffers = req.offers.map((o) =>
      o.id === off.id ? { ...o, badge: 'Kabul Edilen Teklif', isBestOffer: true } : o,
    );
    const updatedRequests = requests.map((r) => {
      if (r.id !== req.id) return r;
      const updated = {
        ...r,
        status: 'Anlaşıldı' as const,
        offers: updatedOffers,
      };
      setSelectedRequest(updated);
      return updated;
    });

    setRequests(updatedRequests);
    if (isSupabaseConfigured()) {
      updateBuyerRequestInDb(req.id, 'Anlaşıldı', updatedOffers);
    }

    // Notify the supplier that their offer was accepted!
    const acceptNotif: NotificationItem = {
      id: `notif-${Date.now()}`,
      recipientRole: 'tedarikci',
      recipientId: off.supplierId,
      recipientName: off.supplierName.split(' (')[0],
      title: `Teklifiniz Kabul Edildi! (${req.title})`,
      body: `Alıcı (${req.city}/${req.district}), ${off.totalPrice} tutarındaki teklifinizi kabul etti ve anlaşmayı onayladı.`,
      type: 'offer',
      requestId: req.id,
      read: false,
      createdAt: 'Şimdi',
    };
    setNotifications((prev) => [acceptNotif, ...prev]);
    showToast(`${off.supplierName} teklifi kabul edildi! Tedarikçiye onay bildirimi gönderildi.`);
  };

  const handleDeleteProduct = (productId: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    if (isSupabaseConfigured()) {
      deleteProductFromDb(productId);
    }
    showToast('Ürün vitrininizden kaldırıldı.');
  };

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = loginInput.trim().toLowerCase();
    if (!q) return;

    const found = profiles.find(
      (p) =>
        p.email.toLowerCase() === q ||
        p.phone.replace(/\D/g, '') === q.replace(/\D/g, '') ||
        p.companyName.toLowerCase().includes(q),
    );

    if (!found) {
      showToast('Bu e-posta veya telefonla kayıtlı profil bulunamadı. Lütfen önce Ön Kayıt oluşturun.');
      return;
    }

    setCurrentUser(found);
    setLoginInput('');
    setActiveModal('profile-dashboard');
    showToast(`Hoş geldiniz, ${found.companyName}!`);
  };

  const currentHeroRequest = requests[heroRequestIdx] || requests[0];
  const appDistricts = useMemo(() => getDistrictsForProvince(appCity), [appCity]);
  const reqDistricts = useMemo(() => getDistrictsForProvince(reqCity), [reqCity]);
  const prdDistricts = useMemo(() => getDistrictsForProvince(prdCity), [prdCity]);

  const getCategoryLabel = (id: CategoryId) =>
    CATEGORIES.find((c) => c.id === id)?.label || id;

  // Reusable Pre-Registration Form Component (with all 81 provinces, dynamic districts, and text address/location)
  const renderPreRegistrationForm = () => (
    <div>
      {/* Role Selector Tabs: Alıcı vs Satıcı (Tedarikçi) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '8px',
          background: '#F3F7F6',
          padding: '6px',
          borderRadius: '14px',
          marginBottom: '18px',
        }}
      >
        <button
          type="button"
          onClick={() => handleSelectAppRole('alici')}
          style={{
            border: 0,
            borderRadius: '10px',
            padding: '12px 14px',
            fontSize: '14px',
            fontWeight: 800,
            cursor: 'pointer',
            background: appRole === 'alici' ? '#EA580C' : 'transparent',
            color: appRole === 'alici' ? '#FFFFFF' : '#0F3D3A',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <path d="M16 10a4 4 0 0 1-8 0" />
          </svg>
          Alıcı Ön Kaydı
        </button>
        <button
          type="button"
          onClick={() => handleSelectAppRole('tedarikci')}
          style={{
            border: 0,
            borderRadius: '10px',
            padding: '12px 14px',
            fontSize: '14px',
            fontWeight: 800,
            cursor: 'pointer',
            background: appRole === 'tedarikci' ? '#0F766E' : 'transparent',
            color: appRole === 'tedarikci' ? '#FFFFFF' : '#0F3D3A',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 9l9-6 9 6v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <path d="M9 22V12h6v10" />
          </svg>
          Satıcı (Tedarikçi) Ön Kaydı
        </button>
      </div>

      {lastSubmittedRef ? (
        <div
          style={{
            background: '#E6F2F0',
            border: '2px solid #0F766E',
            borderRadius: '18px',
            padding: '24px',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              background: '#0F766E',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '24px',
              fontWeight: 800,
            }}
          >
            ✓
          </div>
          <h3 style={{ margin: '14px 0 6px', fontSize: '21px', fontWeight: 800, color: '#0F3D3A' }}>
            Ön Kayıt Başvurunuz Alındı!
          </h3>
          <p style={{ margin: 0, fontSize: '14px', color: '#374151', lineHeight: 1.55 }}>
            <strong>{lastSubmittedRef.company}</strong> için{' '}
            <strong>{lastSubmittedRef.role === 'alici' ? 'Kurumsal Alıcı' : 'Doğrulanmış Tedarikçi'}</strong> ön kayıt
            talebiniz başarıyla oluşturuldu.
          </p>
          <div
            style={{
              marginTop: '10px',
              fontSize: '13px',
              color: '#0F3D3A',
              background: 'rgba(255,255,255,0.7)',
              padding: '8px 12px',
              borderRadius: '10px',
            }}
          >
            <strong>Kayıtlı Konum & Açık Adres:</strong> {lastSubmittedRef.locationText}
          </div>
          <div
            style={{
              marginTop: '14px',
              display: 'inline-block',
              background: '#FFFFFF',
              border: '1px dashed #0F766E',
              borderRadius: '12px',
              padding: '10px 18px',
              fontSize: '15px',
              fontWeight: 800,
              color: '#0F3D3A',
            }}
          >
            Başvuru Kodu: <span style={{ color: '#EA580C' }}>{lastSubmittedRef.code}</span>
          </div>
          <div style={{ marginTop: '8px', fontSize: '12px', color: '#0F766E', fontWeight: 700 }}>
            ✓ Başvurunuz alındı ve değerlendirilmek üzere Bulsepetle ekibine iletildi.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px', marginTop: '18px' }}>
            <button
              type="button"
              onClick={() => setActiveModal('profile-dashboard')}
              style={{
                background: '#EA580C',
                color: '#FFFFFF',
                border: 0,
                borderRadius: '10px',
                padding: '11px 18px',
                fontSize: '13px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {lastSubmittedRef.role === 'tedarikci'
                ? 'Satıcı Profilimi & Panelimi Aç ›'
                : 'Alıcı Profilimi & Panelimi Aç ›'}
            </button>
            <button
              type="button"
              onClick={() => setLastSubmittedRef(null)}
              style={{
                background: '#0F3D3A',
                color: '#FFFFFF',
                border: 0,
                borderRadius: '10px',
                padding: '10px 16px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Yeni Başvuru Gönder
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handlePreApplicationSubmit} style={{ display: 'grid', gap: '12px' }}>
          <div className="form-grid-2">
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
                {appRole === 'alici' ? 'İşletme / Firma Adı *' : 'Tedarikçi Firma Ünvanı *'}
              </label>
              <input
                type="text"
                required
                value={appCompanyName}
                onChange={(e) => setAppCompanyName(e.target.value)}
                placeholder={
                  appRole === 'alici' ? 'Örn: Moda Kahve & Bistro' : 'Örn: Marmara EkoPak Ambalaj A.Ş.'
                }
                style={{
                  width: '100%',
                  padding: '11px 13px',
                  borderRadius: '10px',
                  border: '1px solid #D1D5DB',
                  fontSize: '14px',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
                Yetkili Adı Soyadı *
              </label>
              <input
                type="text"
                required
                value={appContactName}
                onChange={(e) => setAppContactName(e.target.value)}
                placeholder="Örn: Ahmet Yılmaz"
                style={{
                  width: '100%',
                  padding: '11px 13px',
                  borderRadius: '10px',
                  border: '1px solid #D1D5DB',
                  fontSize: '14px',
                }}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
                Kurumsal E-posta *
              </label>
              <input
                type="email"
                required
                value={appEmail}
                onChange={(e) => setAppEmail(e.target.value)}
                placeholder="isim@firma.com.tr"
                style={{
                  width: '100%',
                  padding: '11px 13px',
                  borderRadius: '10px',
                  border: '1px solid #D1D5DB',
                  fontSize: '14px',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
                Telefon / WhatsApp *
              </label>
              <input
                type="tel"
                required
                value={appPhone}
                onChange={(e) => setAppPhone(e.target.value)}
                placeholder="05XX XXX XX XX"
                style={{
                  width: '100%',
                  padding: '11px 13px',
                  borderRadius: '10px',
                  border: '1px solid #D1D5DB',
                  fontSize: '14px',
                }}
              />
            </div>
          </div>

          {/* 81 Provinces & Dynamic Districts */}
          <div className="form-grid-3">
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
                Şehir (81 İl) *
              </label>
              <select
                value={appCity}
                onChange={(e) => handleAppCityChange(e.target.value)}
                style={{
                  width: '100%',
                  padding: '11px 13px',
                  borderRadius: '10px',
                  border: '1px solid #D1D5DB',
                  fontSize: '14px',
                }}
              >
                {ALL_81_PROVINCES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
                İlçe ({appCity}) *
              </label>
              <select
                value={appDistrict}
                onChange={(e) => setAppDistrict(e.target.value)}
                style={{
                  width: '100%',
                  padding: '11px 13px',
                  borderRadius: '10px',
                  border: '1px solid #D1D5DB',
                  fontSize: '14px',
                }}
              >
                {appDistricts.map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
                {appRole === 'alici' ? 'İlgilenilen Kategori' : 'Ana Tedarik Kategorisi'}
              </label>
              <select
                value={appCategory}
                onChange={(e) => setAppCategory(e.target.value as CategoryId)}
                style={{
                  width: '100%',
                  padding: '11px 13px',
                  borderRadius: '10px',
                  border: '1px solid #D1D5DB',
                  fontSize: '14px',
                }}
              >
                {CATEGORIES.filter((c) => c.id !== 'tumu').map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Open Address & Written Location Text Field */}
          <div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '6px',
                marginBottom: '5px',
              }}
            >
              <label style={{ fontSize: '12px', fontWeight: 700 }}>
                {appRole === 'alici'
                  ? 'İşletme Açık Adresi & Teslimat Konumu (Metin Olarak) *'
                  : 'Fabrika / Depo Açık Adresi & Sevkiyat Konumu (Metin Olarak) *'}
              </label>
              <button
                type="button"
                disabled={isLocating}
                onClick={() => handleDetectLocationText('app')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  background: '#E6F2F0',
                  color: '#0F766E',
                  border: '1px solid #0F766E',
                  borderRadius: '999px',
                  padding: '3px 10px',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                  <circle cx="12" cy="9.5" r="2.5" />
                </svg>
                {isLocating ? 'Konum Bulunuyor...' : 'Konumumu Otomatik Yaz'}
              </button>
            </div>
            <input
              type="text"
              required
              value={appFullAddress}
              onChange={(e) => setAppFullAddress(e.target.value)}
              placeholder={
                appRole === 'alici'
                  ? `Örn: Mahalle, Cadde/Sokak, Bina & Kapı No (${appDistrict} / ${appCity})`
                  : `Örn: OSB / Sanayi Sitesi, Cadde, Blok & Kapı No (${appDistrict} / ${appCity})`
              }
              style={{
                width: '100%',
                padding: '11px 13px',
                borderRadius: '10px',
                border: '1px solid #D1D5DB',
                fontSize: '14px',
              }}
            />
            <div
              style={{
                marginTop: '5px',
                fontSize: '12px',
                color: '#0F766E',
                background: '#F3F7F6',
                padding: '6px 10px',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#0F766E"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ flexShrink: 0 }}
              >
                <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                <circle cx="12" cy="9.5" r="2.5" />
              </svg>
              <span>
                <strong>Yazılı Konum:</strong>{' '}
                {appFullAddress.trim()
                  ? `${appFullAddress.trim()} — ${appDistrict} / ${appCity}`
                  : `${appDistrict} / ${appCity} (Açık adresinizi yukarıya yazın)`}
              </span>
            </div>
          </div>

          <div className="form-grid-2">
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
                {appRole === 'alici' ? 'İşletme Türü' : 'Tedarikçi Türü'}
              </label>
              {appRole === 'alici' ? (
                <select
                  value={appBusinessType}
                  onChange={(e) => setAppBusinessType(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '11px 13px',
                    borderRadius: '10px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                  }}
                >
                  <option>Kafe & Restoran</option>
                  <option>Otel & Turizm Tesisi</option>
                  <option>Kurumsal Ofis & Ajans</option>
                  <option>Fabrika & Üretim Tesisi</option>
                  <option>Market & Perakende Mağaza</option>
                  <option>E-Ticaret Satıcısı</option>
                </select>
              ) : (
                <select
                  value={appBusinessType}
                  onChange={(e) => setAppBusinessType(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '11px 13px',
                    borderRadius: '10px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                  }}
                >
                  <option>Üretici Fabrika / İmalatçı</option>
                  <option>Ana Toptancı / Distribütör</option>
                  <option>İthalatçı Firma</option>
                  <option>Bölgesel Tedarikçi</option>
                </select>
              )}
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
                {appRole === 'alici' ? 'Aylık Tahmini Alım Hacmi' : 'Vergi Dairesi & Vergi No (Doğrulama İçin)'}
              </label>
              {appRole === 'alici' ? (
                <select
                  value={appMonthlyVolume}
                  onChange={(e) => setAppMonthlyVolume(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '11px 13px',
                    borderRadius: '10px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                  }}
                >
                  <option>10.000 ₺ - 50.000 ₺ / Ay</option>
                  <option>50.000 ₺ - 150.000 ₺ / Ay</option>
                  <option>150.000 ₺ - 500.000 ₺ / Ay</option>
                  <option>500.000 ₺+ / Ay</option>
                </select>
              ) : (
                <input
                  type="text"
                  value={appTaxInfo}
                  onChange={(e) => setAppTaxInfo(e.target.value)}
                  placeholder="Örn: Marmara Kurumlar VD · 1234567890"
                  style={{
                    width: '100%',
                    padding: '11px 13px',
                    borderRadius: '10px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                  }}
                />
              )}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
              {appRole === 'alici'
                ? 'Öncelikli Tedarik Etmek İstediğiniz Ürünler'
                : 'Toptan Satışını Yaptığınız Ana Ürün Grupları & Min. Sipariş Bilginiz'}
            </label>
            <textarea
              rows={2}
              value={appNotes}
              onChange={(e) => setAppNotes(e.target.value)}
              placeholder={
                appRole === 'alici'
                  ? 'Örn: Baskılı karton bardak, kraft paket servis çantası, espresso kahve çekirdeği...'
                  : 'Örn: Baskılı kraft çanta, oluklu koli ve gıda ambalajı üreticisiyiz. 81 ile sevkiyatımız mevcut.'
              }
              style={{
                width: '100%',
                padding: '11px 13px',
                borderRadius: '10px',
                border: '1px solid #D1D5DB',
                fontSize: '14px',
                fontFamily: 'inherit',
              }}
            />
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              color: '#4B5563',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              required
              checked={appKvkkAccepted}
              onChange={(e) => setAppKvkkAccepted(e.target.checked)}
              style={{ width: '16px', height: '16px', accentColor: '#0F766E' }}
            />
            KVKK Aydınlatma Metni’ni okudum; ön kayıt başvurumun değerlendirilmesi için tarafımla iletişime geçilmesini
            onaylıyorum.
          </label>

          <button
            type="submit"
            disabled={isSubmittingApp}
            style={{
              background: appRole === 'alici' ? '#EA580C' : '#0F766E',
              color: '#FFFFFF',
              border: 0,
              borderRadius: '12px',
              padding: '15px 22px',
              fontSize: '15px',
              fontWeight: 800,
              cursor: 'pointer',
              marginTop: '4px',
            }}
          >
            {isSubmittingApp
              ? 'Canlı Veritabanına Kaydediliyor...'
              : appRole === 'alici'
              ? 'Alıcı Ön Kayıt Başvurusunu Gönder ›'
              : 'Tedarikçi Ön Kayıt Başvurusunu Gönder ›'}
          </button>
        </form>
      )}
    </div>
  );

  return (
    <div style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: '#111827', background: '#FFFFFF' }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            left: '24px',
            maxWidth: '480px',
            marginLeft: 'auto',
            background: '#0F3D3A',
            color: '#FFFFFF',
            padding: '14px 20px',
            borderRadius: '14px',
            boxShadow: '0 14px 32px rgba(15,61,58,0.28)',
            zIndex: 2000,
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '14px',
            fontWeight: 600,
            border: '1px solid rgba(255,255,255,0.15)',
          }}
        >
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: '#34D399', flexShrink: 0 }} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* HEADER (Responsive full-width layout with all 81 provinces in Nerede?) */}
      <header style={{ borderBottom: '1px solid #E5E7EB', position: 'sticky', top: 0, background: '#FFFFFF', zIndex: 100 }}>
        <div className="header-inner">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setSelectedCategory('tumu');
              setSelectedCity('Tüm şehirler');
              setSearchQuery('');
              setNearbyOnly(false);
              setIsMobileMenuOpen(false);
              navigateToPagePath('/');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="Bulsepetle ana sayfa"
            style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none' }}
          >
            <svg width="40" height="40" viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="30" r="17" fill="none" stroke="#EA580C" strokeWidth="9" />
              <path d="M73 43 L82 52" stroke="#EA580C" strokeWidth="9" strokeLinecap="round" />
              <rect x="8" y="50" width="104" height="13" rx="6.5" fill="#0F3D3A" />
              <path d="M16 63 H104 L95 102 Q93 110 85 110 H35 Q27 110 25 102 Z" fill="#0F766E" />
              <path
                d="M44 72 V100 M60 72 V100 M76 72 V100"
                stroke="#FFFFFF"
                strokeOpacity="0.4"
                strokeWidth="6"
                strokeLinecap="round"
              />
            </svg>
            <span style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '-0.5px' }}>
              <span style={{ color: '#EA580C' }}>bul</span>
              <span style={{ color: '#0F3D3A' }}>sepetle</span>
            </span>
          </a>

          <button
            type="button"
            className="mobile-menu-toggle"
            aria-label={isMobileMenuOpen ? 'Menüyü kapat' : 'Menüyü aç'}
            aria-expanded={isMobileMenuOpen}
            aria-controls="site-navigation"
            onClick={() => setIsMobileMenuOpen((open) => !open)}
          >
            <span />
            <span />
            <span />
          </button>

          <form onSubmit={handleSearchSubmit} className="search-form">
            <label style={{ flex: '1 1 200px', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#111827' }}>Ne arıyorsunuz?</span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ürün, tedarikçi, ilçe veya açık adres ara"
                style={{
                  border: 0,
                  outline: 'none',
                  font: 'inherit',
                  fontSize: '14px',
                  color: '#111827',
                  padding: '2px 0',
                  background: 'transparent',
                  minWidth: 0,
                }}
              />
            </label>
            <span
              className="search-divider"
              style={{ width: '1px', height: '34px', background: '#E5E7EB', margin: '0 16px' }}
            />
            <label
              className="search-city-label"
              style={{ flex: '0 1 185px', display: 'flex', flexDirection: 'column', minWidth: 0 }}
            >
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#111827' }}>Nerede? (81 İl)</span>
              <select
                value={selectedCity}
                onChange={(e) => {
                  setSelectedCity(e.target.value);
                  scrollToDiscovery();
                }}
                style={{
                  border: 0,
                  outline: 'none',
                  font: 'inherit',
                  fontSize: '14px',
                  color: '#4B5563',
                  background: 'transparent',
                  padding: '2px 0',
                  cursor: 'pointer',
                }}
              >
                {CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="search-submit-btn"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: '#0F766E',
                color: '#FFFFFF',
                border: 0,
                borderRadius: '999px',
                padding: '0 22px',
                height: '46px',
                font: 'inherit',
                fontSize: '15px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-4-4" />
              </svg>
              Ara
            </button>
          </form>

          <nav
            id="site-navigation"
            aria-label="Ana menü"
            className={`nav-menu${isMobileMenuOpen ? ' is-open' : ''}`}
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <a
              href="#on-kayit"
              onClick={(e) => {
                e.preventDefault();
                scrollToPreReg('alici');
              }}
              style={{
                color: '#0F766E',
                background: '#E6F2F0',
                textDecoration: 'none',
                borderRadius: '999px',
                padding: '10px 16px',
                fontSize: '13px',
                fontWeight: 800,
                whiteSpace: 'nowrap',
              }}
            >
              Ön Başvuru
            </a>
            <a
              href="#nasil-calisir"
              onClick={(e) => {
                e.preventDefault();
                scrollToHowItWorks();
              }}
              style={{ color: '#111827', textDecoration: 'none' }}
            >
              Nasıl çalışır?
            </a>
            <a
              href="#talep-olustur"
              onClick={(e) => {
                e.preventDefault();
                setActiveModal('create-request');
              }}
              style={{ color: '#111827', textDecoration: 'none' }}
            >
              Ücretsiz talep oluştur
            </a>
            {currentUser ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveModal('profile-dashboard')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    background: currentUser.role === 'tedarikci' ? '#0F766E' : '#0F3D3A',
                    color: '#FFFFFF',
                    border: 0,
                    borderRadius: '999px',
                    padding: '9px 16px',
                    fontSize: '13px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <span>
                    {currentUser.role === 'tedarikci' ? 'Satıcı Panelim:' : 'Alıcı Panelim:'}{' '}
                    {currentUser.companyName.split(' ')[0]}
                  </span>
                  {(() => {
                    const unread = notifications.filter(
                      (n) =>
                        !n.read &&
                        n.recipientRole === currentUser.role &&
                        (n.recipientId === currentUser.id ||
                          n.recipientId === currentUser.supplierId ||
                          n.recipientName === currentUser.companyName),
                    ).length;
                    return (
                      <span
                        style={{
                          background: unread > 0 ? '#EA580C' : 'rgba(255,255,255,0.2)',
                          color: '#FFFFFF',
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: '999px',
                        }}
                      >
                        {unread > 0 ? `${unread} Bildirim` : 'Mesajlar'}
                      </span>
                    );
                  })()}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentUser(null);
                    setActiveModal(null);
                    showToast('Oturumunuz kapatıldı.');
                  }}
                  title="Oturumu Kapat"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: '#FFF1E7',
                    color: '#EA580C',
                    border: '1.5px solid #FDBA74',
                    borderRadius: '999px',
                    padding: '9px 15px',
                    fontSize: '13px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  Çıkış Yap
                </button>
              </>
            ) : (
              <>
                <a
                  href="#giris-yap"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveModal('login');
                  }}
                  style={{
                    color: '#0F3D3A',
                    background: '#F3F7F6',
                    textDecoration: 'none',
                    borderRadius: '999px',
                    padding: '9px 16px',
                    fontSize: '13px',
                    fontWeight: 700,
                  }}
                >
                  Giriş Yap
                </a>
                <a
                  href="#alici-on-kayit"
                  onClick={(e) => {
                    e.preventDefault();
                    openPreRegModal('alici');
                  }}
                  style={{
                    color: '#111827',
                    textDecoration: 'none',
                    border: '1.5px solid #111827',
                    borderRadius: '999px',
                    padding: '9px 15px',
                    fontSize: '13px',
                  }}
                >
                  Alıcı Kayıt
                </a>
                <a
                  href="#tedarikci-on-kayit"
                  onClick={(e) => {
                    e.preventDefault();
                    openPreRegModal('tedarikci');
                  }}
                  style={{
                    color: '#FFFFFF',
                    background: '#EA580C',
                    textDecoration: 'none',
                    borderRadius: '999px',
                    padding: '10px 16px',
                    fontSize: '13px',
                  }}
                >
                  Tedarikçi Kayıt
                </a>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* CATEGORY BAR */}
      <div style={{ borderBottom: '1px solid #E5E7EB', background: '#FFFFFF' }}>
        <div className="category-scroll category-strip">
          {CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <a
                key={cat.id}
                href={`#${cat.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  setSelectedCategory(cat.id);
                  scrollToDiscovery();
                }}
                style={{
                  flex: '1 1 auto',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '6px 14px 14px',
                  textDecoration: 'none',
                  color: isActive ? '#0F766E' : '#374151',
                  borderBottom: isActive ? '3px solid #0F766E' : '3px solid transparent',
                  fontSize: '13px',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                <svg
                  width="26"
                  height="26"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={cat.svgPath} />
                </svg>
                {cat.label}
              </a>
            );
          })}
        </div>
      </div>

      {/* MAIN CONTENT */}
      <main className="main-container">
        {/* HERO SECTION */}
        <section className="hero-section">
          <div style={{ flex: '1 1 520px', minWidth: 0, color: '#FFFFFF' }}>
            <a
              href="#on-kayit"
              onClick={(e) => {
                e.preventDefault();
                scrollToPreReg('alici');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px',
                border: '1px solid rgba(255,255,255,0.35)',
                borderRadius: '999px',
                padding: '8px 16px',
                color: '#FFFFFF',
                textDecoration: 'none',
                fontSize: '14px',
                fontWeight: 600,
              }}
            >
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#34D399', flexShrink: 0 }} />
              <span>81 İl & Tüm İlçelerde Ön Kayıtlar Açıldı! Alıcı veya Tedarikçi olarak hemen başvur ›</span>
            </a>

            <h1 className="hero-title">
              Alıcı mısın? Tedarikçi mi?
              <br />
              <span style={{ color: '#FDBA74' }}>Bul, sepetle!</span>
            </h1>

            <p
              style={{
                margin: '20px 0 0',
                fontSize: '19px',
                lineHeight: 1.55,
                color: '#D1E7E4',
                maxWidth: '600px',
              }}
            >
              İhtiyacını sepetle, doğru tedarikçiler en iyi teklif için yarışsın. İstersen şehrindeki toptancıların
              vitrinine ve açık adreslerine bak, aracısız anlaş.
            </p>

            <div className="hero-cta-group">
              <a
                href="#on-kayit-alici"
                onClick={(e) => {
                  e.preventDefault();
                  openPreRegModal('alici');
                }}
                style={{
                  background: '#EA580C',
                  color: '#FFFFFF',
                  textDecoration: 'none',
                  borderRadius: '12px',
                  padding: '16px 22px',
                  fontSize: '16px',
                  fontWeight: 700,
                }}
              >
                Alıcı Ön Kayıt Başvurusu
              </a>
              <a
                href="#on-kayit-tedarikci"
                onClick={(e) => {
                  e.preventDefault();
                  openPreRegModal('tedarikci');
                }}
                style={{
                  background: '#0F766E',
                  color: '#FFFFFF',
                  textDecoration: 'none',
                  borderRadius: '12px',
                  padding: '16px 22px',
                  fontSize: '16px',
                  fontWeight: 700,
                }}
              >
                + Tedarikçi Ön Kayıt Başvurusu
              </a>
              <a
                href="#talep-olustur"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveModal('create-request');
                }}
                style={{
                  background: '#FFFFFF',
                  color: '#0F3D3A',
                  textDecoration: 'none',
                  borderRadius: '12px',
                  padding: '16px 22px',
                  fontSize: '16px',
                  fontWeight: 700,
                }}
              >
                Ücretsiz Talep Oluştur
              </a>
              <a
                href="#yakinimdaki"
                onClick={(e) => {
                  e.preventDefault();
                  handleNearbyClick();
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  border: '1px solid rgba(255,255,255,0.4)',
                  color: '#FFFFFF',
                  textDecoration: 'none',
                  borderRadius: '12px',
                  padding: '15px 20px',
                  fontSize: '16px',
                  fontWeight: 700,
                }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                  <circle cx="12" cy="9.5" r="2.5" />
                </svg>
                Yakınımdaki toptancılar
              </a>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginTop: '28px' }}>
              <span style={{ fontSize: '14px', color: '#D1E7E4', marginRight: '4px' }}>Popüler:</span>
              {POPULAR_TAGS.map((tag) => (
                <a
                  key={tag}
                  href={`#tag-${tag}`}
                  onClick={(e) => {
                    e.preventDefault();
                    handlePopularTagClick(tag);
                  }}
                  style={{
                    border: '1px solid rgba(255,255,255,0.35)',
                    borderRadius: '999px',
                    padding: '7px 14px',
                    color: '#FFFFFF',
                    textDecoration: 'none',
                    fontSize: '14px',
                    background: searchQuery === tag ? 'rgba(255,255,255,0.18)' : 'transparent',
                  }}
                >
                  {tag}
                </a>
              ))}
            </div>
          </div>

          {/* Right side: Sample Request & Competing Supplier Offers card */}
          <div style={{ flex: '1 1 360px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div
              onClick={() => {
                setSelectedRequest(currentHeroRequest);
                setActiveModal('request-detail');
              }}
              style={{
                background: '#FFFFFF',
                borderRadius: '18px',
                padding: '20px 22px',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#0F766E',
                    textTransform: 'uppercase',
                    letterSpacing: '0.8px',
                  }}
                >
                  Canlı Alıcı Talebi ({heroRequestIdx + 1}/{requests.length})
                </span>
                <span style={{ fontSize: '12px', color: '#4B5563', fontWeight: 600 }}>
                  {currentHeroRequest.city} · {currentHeroRequest.district}
                </span>
              </div>
              <div style={{ fontSize: '18px', fontWeight: 700, marginTop: '8px', color: '#111827' }}>
                {currentHeroRequest.title}
              </div>
              {currentHeroRequest.fullAddress && (
                <div style={{ fontSize: '12px', color: '#0F766E', marginTop: '4px', fontWeight: 600 }}>
                  Konum: {currentHeroRequest.fullAddress}
                </div>
              )}
              <div
                style={{
                  fontSize: '14px',
                  color: '#4B5563',
                  marginTop: '4px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span>
                  {currentHeroRequest.buyerType} · Teslim: {currentHeroRequest.targetDeliveryDays} gün içinde
                </span>
                <span style={{ color: '#0F766E', fontWeight: 700, fontSize: '12px' }}>Detay & Teklif Ver ›</span>
              </div>
            </div>

            {currentHeroRequest.offers.slice(0, 3).map((offer, idx) => {
              const isHighlighted = offer.isBestOffer || idx === 0;
              return (
                <div
                  key={offer.id}
                  onClick={() => {
                    setSelectedRequest(currentHeroRequest);
                    setActiveModal('request-detail');
                  }}
                  style={{
                    background: '#FFFFFF',
                    border: isHighlighted ? '2px solid #EA580C' : '2px solid #FFFFFF',
                    borderRadius: '16px',
                    padding: '14px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    cursor: 'pointer',
                  }}
                >
                  <div
                    style={{
                      width: '42px',
                      height: '42px',
                      flex: '0 0 auto',
                      borderRadius: '12px',
                      background: '#E6F2F0',
                      color: '#0F766E',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                    }}
                  >
                    {offer.supplierInitials}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '15px', fontWeight: 700, color: '#111827' }}>
                      {offer.supplierName.split(' (')[0]}
                    </div>
                    <div style={{ fontSize: '13px', color: '#4B5563', marginTop: '2px' }}>
                      ★ {offer.rating.toString().replace('.', ',')} · {offer.deliveryDays} günde teslim
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '17px', fontWeight: 800, color: '#111827' }}>
                      {showRealPricesInHero ? offer.totalPrice : '[FİYAT]'}
                    </div>
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 700,
                        color: isHighlighted ? '#EA580C' : '#0F766E',
                      }}
                    >
                      {offer.badge || 'Teklif'}
                    </div>
                  </div>
                </div>
              );
            })}

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                fontSize: '13px',
                color: '#D1E7E4',
                padding: '2px 4px',
              }}
            >
              <span>Tedarikçiler teklif veriyor, seçim senin.</span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setShowRealPricesInHero((v) => !v)}
                  style={{
                    background: 'rgba(255,255,255,0.12)',
                    color: '#FFFFFF',
                    border: '1px solid rgba(255,255,255,0.25)',
                    borderRadius: '999px',
                    padding: '4px 10px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {showRealPricesInHero ? 'Fiyatı Gizle' : 'Fiyatları Göster'}
                </button>
                <button
                  type="button"
                  onClick={() => setHeroRequestIdx((prev) => (prev + 1) % requests.length)}
                  style={{
                    background: 'rgba(255,255,255,0.12)',
                    color: '#FFFFFF',
                    border: '1px solid rgba(255,255,255,0.25)',
                    borderRadius: '999px',
                    padding: '4px 10px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Sonraki Talep ›
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* INTERACTIVE DISCOVERY & SHOWCASE SECTION */}
        <section ref={discoveryRef} className="discovery-section" style={{ padding: '56px 0 0' }}>
          <div
            className="discovery-heading"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: '20px',
              borderBottom: '1px solid #E5E7EB',
              paddingBottom: '20px',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    background: '#E6F2F0',
                    color: '#0F766E',
                    fontSize: '12px',
                    fontWeight: 800,
                    padding: '5px 12px',
                    borderRadius: '999px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.6px',
                  }}
                >
                  Dijital Çarşı Vitrini · 81 İl
                </span>
                {(selectedCategory !== 'tumu' ||
                  selectedRegion !== 'Tüm Bölgeler' ||
                  selectedCity !== 'Tüm şehirler' ||
                  selectedDistrictFilter !== 'Tüm ilçeler' ||
                  matchMyLocationOnly ||
                  searchQuery ||
                  nearbyOnly) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('tumu');
                      setSelectedRegion('Tüm Bölgeler');
                      setSelectedCity('Tüm şehirler');
                      setSelectedDistrictFilter('Tüm ilçeler');
                      setMatchMyLocationOnly(false);
                      setSearchQuery('');
                      setNearbyOnly(false);
                      setVerifiedOnly(false);
                      setSortBy('recommended');
                    }}
                    style={{
                      background: '#FFF1E7',
                      color: '#EA580C',
                      border: 0,
                      borderRadius: '999px',
                      padding: '5px 12px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Filtreleri Temizle ✕
                  </button>
                )}
              </div>
              <h2 style={{ margin: '10px 0 0', fontSize: '32px', fontWeight: 800, letterSpacing: '-0.8px' }}>
                {selectedCategory === 'tumu' ? 'Toptancı & Ürün Keşfi' : `${getCategoryLabel(selectedCategory)} Vitrini`}
                {selectedCity !== 'Tüm şehirler' ? ` · ${selectedCity}` : ''}
              </h2>
              <p style={{ margin: '6px 0 0', fontSize: '16px', color: '#4B5563' }}>
                Doğrulanmış toptancıları açık adresleriyle incele, vitrin ürünlerini sepetle veya açık taleplere teklif ver.
              </p>
            </div>

            {/* Tabs */}
            <div
              className="discovery-tabs"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '8px',
                background: '#F3F7F6',
                padding: '6px',
                borderRadius: '14px',
              }}
            >
              <button
                type="button"
                onClick={() => setActiveTab('suppliers')}
                style={{
                  border: 0,
                  borderRadius: '10px',
                  padding: '10px 18px',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: activeTab === 'suppliers' ? '#0F3D3A' : 'transparent',
                  color: activeTab === 'suppliers' ? '#FFFFFF' : '#374151',
                }}
              >
                Toptancılar ({filteredSuppliers.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('products')}
                style={{
                  border: 0,
                  borderRadius: '10px',
                  padding: '10px 18px',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: activeTab === 'products' ? '#0F3D3A' : 'transparent',
                  color: activeTab === 'products' ? '#FFFFFF' : '#374151',
                }}
              >
                Toptan Ürünler ({filteredProducts.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('requests')}
                style={{
                  border: 0,
                  borderRadius: '10px',
                  padding: '10px 18px',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: activeTab === 'requests' ? '#EA580C' : 'transparent',
                  color: activeTab === 'requests' ? '#FFFFFF' : '#374151',
                }}
              >
                Açık Talepler ({filteredRequests.length})
              </button>
            </div>
          </div>

          {/* Sub-filter, Region/City/District Matching & Sort bar */}
          <div
            className="discovery-toolbar"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              marginTop: '18px',
            }}
          >
            <div className="discovery-filter-group" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
              {/* Region Selector (7 Geographic Regions) */}
              <div
                className="discovery-filter-control"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: selectedRegion !== 'Tüm Bölgeler' ? '1.5px solid #0F766E' : '1px solid #D1D5DB',
                  borderRadius: '999px',
                  padding: '6px 12px',
                  fontSize: '13px',
                  background: selectedRegion !== 'Tüm Bölgeler' ? '#E6F2F0' : '#FFFFFF',
                }}
              >
                <span style={{ color: '#6B7280', fontWeight: 600 }}>Bölge:</span>
                <select
                  value={selectedRegion}
                  onChange={(e) => {
                    setSelectedRegion(e.target.value as TurkeyRegion);
                    setSelectedCity('Tüm şehirler');
                    setSelectedDistrictFilter('Tüm ilçeler');
                  }}
                  style={{
                    border: 0,
                    outline: 'none',
                    background: 'transparent',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#0F3D3A',
                    cursor: 'pointer',
                  }}
                >
                  {TURKEY_REGIONS.map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}
                    </option>
                  ))}
                </select>
              </div>

              {/* Province (81 İl) Selector */}
              <div
                className="discovery-filter-control"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: selectedCity !== 'Tüm şehirler' ? '1.5px solid #0F766E' : '1px solid #D1D5DB',
                  borderRadius: '999px',
                  padding: '6px 12px',
                  fontSize: '13px',
                  background: selectedCity !== 'Tüm şehirler' ? '#E6F2F0' : '#FFFFFF',
                }}
              >
                <span style={{ color: '#6B7280', fontWeight: 600 }}>İl:</span>
                <select
                  value={selectedCity}
                  onChange={(e) => {
                    const c = e.target.value;
                    setSelectedCity(c);
                    setSelectedDistrictFilter('Tüm ilçeler');
                    if (c !== 'Tüm şehirler') {
                      setSelectedRegion(getRegionForProvince(c));
                    }
                  }}
                  style={{
                    border: 0,
                    outline: 'none',
                    background: 'transparent',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#0F3D3A',
                    cursor: 'pointer',
                  }}
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                className="discovery-more-filters"
                aria-expanded={showAdvancedDiscoveryFilters}
                onClick={() => setShowAdvancedDiscoveryFilters((open) => !open)}
              >
                {showAdvancedDiscoveryFilters ? 'Daha az filtre' : 'Daha fazla filtre'}
                {activeAdvancedFilterCount > 0 && <span className="filter-count">{activeAdvancedFilterCount}</span>}
                <span className="filter-toggle-icon" aria-hidden="true">{showAdvancedDiscoveryFilters ? '−' : '+'}</span>
              </button>

              {showAdvancedDiscoveryFilters && <div className="discovery-advanced-filters">
              {/* District (İlçe) Selector when a city is selected */}
              {selectedCity !== 'Tüm şehirler' && (
                <div
                  className="discovery-filter-control"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    border: selectedDistrictFilter !== 'Tüm ilçeler' ? '1.5px solid #EA580C' : '1px solid #D1D5DB',
                    borderRadius: '999px',
                    padding: '6px 12px',
                    fontSize: '13px',
                    background: selectedDistrictFilter !== 'Tüm ilçeler' ? '#FFF1E7' : '#FFFFFF',
                  }}
                >
                  <span style={{ color: '#6B7280', fontWeight: 600 }}>İlçe:</span>
                  <select
                    value={selectedDistrictFilter}
                    onChange={(e) => setSelectedDistrictFilter(e.target.value)}
                    style={{
                      border: 0,
                      outline: 'none',
                      background: 'transparent',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: '#0F3D3A',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="Tüm ilçeler">Tüm ilçeler ({selectedCity})</option>
                    {getDistrictsForProvince(selectedCity).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Match My Registered Location Button */}
              <button
                className="discovery-filter-button"
                type="button"
                onClick={() => {
                  const next = !matchMyLocationOnly;
                  setMatchMyLocationOnly(next);
                  if (next) {
                    showToast(
                      `Seçili konumunuza (${activeUserDistrict} / ${activeUserCity}) göre eşleştirme aktif!`,
                    );
                  }
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: matchMyLocationOnly ? '1.5px solid #EA580C' : '1px solid #D1D5DB',
                  background: matchMyLocationOnly ? '#FFF1E7' : '#FFFFFF',
                  color: matchMyLocationOnly ? '#EA580C' : '#374151',
                  borderRadius: '999px',
                  padding: '7px 14px',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                  <circle cx="12" cy="9.5" r="2.5" />
                </svg>
                Bölgeme Göre Eşleştir ({activeUserCity})
              </button>

              <button
                className="discovery-filter-button"
                type="button"
                onClick={() => setVerifiedOnly((v) => !v)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: verifiedOnly ? '1.5px solid #0F766E' : '1px solid #D1D5DB',
                  background: verifiedOnly ? '#E6F2F0' : '#FFFFFF',
                  color: verifiedOnly ? '#0F3D3A' : '#374151',
                  borderRadius: '999px',
                  padding: '7px 14px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                ✓ Vergi Levhası Doğrulanmış
              </button>

              <div
                className="discovery-filter-control discovery-sort-control"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: '1px solid #D1D5DB',
                  borderRadius: '999px',
                  padding: '5px 12px',
                  fontSize: '13px',
                  background: '#FFFFFF',
                }}
              >
                <span style={{ color: '#6B7280', fontWeight: 600 }}>Sırala:</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  style={{
                    border: 0,
                    outline: 'none',
                    background: 'transparent',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#0F3D3A',
                    cursor: 'pointer',
                  }}
                >
                  <option value="recommended">En Yüksek Puan</option>
                  <option value="nearest">Bölge & Konum Eşleşmesi</option>
                  <option value="fastest">En Hızlı Teslimat</option>
                  <option value="price-asc">Tutar: Düşükten Yükseğe</option>
                  <option value="price-desc">Tutar: Yüksekten Düşüğe</option>
                </select>
              </div>

              {searchQuery && (
                <span
                  style={{
                    fontSize: '13px',
                    color: '#0F766E',
                    fontWeight: 600,
                    background: '#F3F7F6',
                    padding: '7px 14px',
                    borderRadius: '999px',
                  }}
                >
                  Arama: &ldquo;{searchQuery}&rdquo;
                </span>
              )}
              </div>}
            </div>

            <div className="discovery-actions" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="discovery-cart-button"
                onClick={() => setActiveModal('sepet-detail')}
                style={{
                  background: '#F3F7F6',
                  border: '1px solid #D1D5DB',
                  borderRadius: '999px',
                  padding: '7px 14px',
                  fontSize: '13px',
                  color: '#111827',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Sepetim <strong>{sepetIds.length}</strong>
              </button>
              {sepetIds.length > 0 && (
                <button
                  type="button"
                  className="discovery-quote-button"
                  onClick={() => {
                    const selectedTitles = products
                      .filter((p) => sepetIds.includes(p.id))
                      .map((p) => p.title)
                      .join(', ');
                    setReqTitle(selectedTitles || 'Toplu Toptan Ürün Talebi');
                    setActiveModal('create-request');
                  }}
                  style={{
                    background: '#EA580C',
                    color: '#FFFFFF',
                    border: 0,
                    borderRadius: '999px',
                    padding: '7px 14px',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Sepetten talep oluştur ›
                </button>
              )}
            </div>
          </div>

          {/* TAB 1: SUPPLIERS GRID */}
          {activeTab === 'suppliers' && (
            <div className="discovery-grid-suppliers">
              {filteredSuppliers.length === 0 ? (
                <div
                  style={{
                    gridColumn: '1 / -1',
                    textAlign: 'center',
                    padding: '48px 24px',
                    background: '#F3F7F6',
                    borderRadius: '20px',
                  }}
                >
                  <div style={{ fontSize: '18px', fontWeight: 700, color: '#0F3D3A' }}>
                    {selectedCity !== 'Tüm şehirler'
                      ? `${selectedCity} ilinde bu filtreye uygun kayıtlı toptancı henüz vitrinde yok.`
                      : 'Bu filtreye uygun toptancı bulunamadı.'}
                  </div>
                  <p style={{ color: '#4B5563', marginTop: '8px' }}>
                    {selectedCity !== 'Tüm şehirler'
                      ? `${selectedCity} için hemen ücretsiz talep açabilir veya ${selectedCity} bölgesindeki firmanız için ön kayıt başvurusu yapabilirsiniz.`
                      : 'Farklı bir şehir veya kategori seçebilir ya da doğrudan ücretsiz talep oluşturabilirsiniz.'}
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', marginTop: '14px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedCity !== 'Tüm şehirler') handleReqCityChange(selectedCity);
                        setActiveModal('create-request');
                      }}
                      style={{
                        background: '#EA580C',
                        color: '#FFFFFF',
                        border: 0,
                        borderRadius: '12px',
                        padding: '12px 20px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {selectedCity !== 'Tüm şehirler' ? `${selectedCity} İçin Talep Oluştur` : 'Ücretsiz Talep Oluştur'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedCity !== 'Tüm şehirler') handleAppCityChange(selectedCity);
                        openPreRegModal('tedarikci');
                      }}
                      style={{
                        background: '#0F766E',
                        color: '#FFFFFF',
                        border: 0,
                        borderRadius: '12px',
                        padding: '12px 20px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Tedarikçi Ön Kaydı Yap
                    </button>
                  </div>
                </div>
              ) : (
                filteredSuppliers.map((sup) => (
                  <div
                    key={sup.id}
                    className="interactive-card supplier-card"
                    style={{
                      border: '1px solid #E5E7EB',
                      borderRadius: '20px',
                      padding: '24px',
                      background: '#FFFFFF',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '16px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
                        <div
                          style={{
                            width: '50px',
                            height: '50px',
                            borderRadius: '14px',
                            background: '#E6F2F0',
                            color: '#0F766E',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '18px',
                            fontWeight: 800,
                            flex: '0 0 auto',
                          }}
                        >
                          {sup.initials}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#111827' }}>
                              {sup.name}
                            </h3>
                            {sup.verified && (
                              <span
                                title="Vergi levhası doğrulanmış tedarikçi"
                                style={{
                                  background: '#E6F2F0',
                                  color: '#0F766E',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                }}
                              >
                                ✓ Doğrulanmış
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '13px', color: '#4B5563', marginTop: '4px' }}>
                            {sup.city} · {sup.district} ·{' '}
                            <strong style={{ color: '#111827' }}>★ {sup.rating.toString().replace('.', ',')}</strong> (
                            {sup.reviewCount} yorum)
                          </div>
                          {(() => {
                            const match = calculateLocationMatch(
                              activeUserCity,
                              activeUserDistrict,
                              activeUserCategory,
                              sup.city,
                              sup.district,
                              sup.category,
                            );
                            return (
                              <div style={{ marginTop: '5px' }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    background:
                                      match.level === 'exact' || match.level === 'city' ? '#0F3D3A' : '#F3F7F6',
                                    color:
                                      match.level === 'exact' || match.level === 'city' ? '#34D399' : '#0F766E',
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                  }}
                                >
                                  %{match.score} Eşleşme · {match.label}
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                      </div>

                      {/* Written Location & Open Address Box */}
                      <div
                        className="supplier-address"
                        style={{
                          marginTop: '12px',
                          background: '#F9FAFB',
                          border: '1px solid #E5E7EB',
                          borderRadius: '10px',
                          padding: '8px 10px',
                          fontSize: '12px',
                          color: '#374151',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '6px',
                          lineHeight: 1.4,
                        }}
                      >
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#0F766E"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{ flexShrink: 0, marginTop: '1px' }}
                        >
                          <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                          <circle cx="12" cy="9.5" r="2.5" />
                        </svg>
                        <span>
                          <strong style={{ color: '#0F3D3A' }}>Konum & Adres:</strong>{' '}
                          {sup.fullAddress || `${sup.district} / ${sup.city}`}
                        </span>
                      </div>

                      <p style={{ margin: '12px 0 0', fontSize: '14px', lineHeight: 1.55, color: '#4B5563' }}>
                        {sup.description}
                      </p>

                      {/* Vitrin Ürünleri Strip (Shows real uploaded products for registered suppliers, no "Örnek" label!) */}
                      {(() => {
                        const supplierRealProducts = products
                          .filter((p) => p.supplierId === sup.id || p.supplierName === sup.name)
                          .map((p) => ({ title: p.title, price: p.unitPrice, imageUrl: p.imageUrl }));

                        const imgs =
                          supplierRealProducts.length > 0
                            ? supplierRealProducts.slice(0, 3)
                            : sup.isUserCreated
                            ? []
                          : sup.sampleImages && sup.sampleImages.length > 0
                            ? sup.sampleImages
                            : INITIAL_SUPPLIERS.find((is) => is.id === sup.id)?.sampleImages || [];

                        if (imgs.length === 0) {
                          return (
                            <div
                              style={{
                                marginTop: '12px',
                                background: '#F3F7F6',
                                borderRadius: '12px',
                                padding: '12px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '10px',
                              }}
                            >
                              <span style={{ fontSize: '12px', color: '#4B5563', fontWeight: 600 }}>
                                Bu tedarikçi henüz vitrin ürünü yüklemedi.
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setPrdSupplierName(sup.name);
                                  handlePrdCityChange(sup.city);
                                  setPrdDistrict(sup.district);
                                  setPrdFullAddress(sup.fullAddress);
                                  setPrdCategory(sup.category);
                                  setActiveModal('add-product');
                                }}
                                style={{
                                  background: '#0F766E',
                                  color: '#FFFFFF',
                                  border: 0,
                                  borderRadius: '8px',
                                  padding: '6px 10px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                + Ürün & Görsel Yükle
                              </button>
                            </div>
                          );
                        }

                        return (
                          <div style={{ marginTop: '14px' }}>
                            <div
                              style={{
                                fontSize: '11px',
                                fontWeight: 700,
                                color: '#0F766E',
                                textTransform: 'uppercase',
                                letterSpacing: '0.5px',
                                marginBottom: '8px',
                              }}
                            >
                              Vitrin Ürünleri
                            </div>
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(3, 1fr)',
                                gap: '8px',
                              }}
                            >
                              {imgs.slice(0, 2).map((img, i) => (
                                <div
                                  key={i}
                                  onClick={() => {
                                    setSelectedSupplier(sup);
                                    setActiveModal('supplier-detail');
                                  }}
                                  style={{
                                    borderRadius: '12px',
                                    overflow: 'hidden',
                                    border: '1px solid #E5E7EB',
                                    background: '#F9FAFB',
                                    cursor: 'pointer',
                                    position: 'relative',
                                  }}
                                >
                                  <div style={{ position: 'relative', height: '82px', width: '100%', overflow: 'hidden' }}>
                                    <img
                                      src={img.imageUrl}
                                      alt={img.title}
                                      loading="lazy"
                                      style={{
                                        width: '100%',
                                        height: '100%',
                                        objectFit: 'cover',
                                        display: 'block',
                                      }}
                                    />
                                    <span
                                      style={{
                                        position: 'absolute',
                                        bottom: '5px',
                                        right: '5px',
                                        background: 'rgba(15, 61, 58, 0.9)',
                                        color: '#FFFFFF',
                                        fontSize: '11px',
                                        fontWeight: 800,
                                        padding: '2px 6px',
                                        borderRadius: '6px',
                                      }}
                                    >
                                      {img.price}
                                    </span>
                                  </div>
                                  <div
                                    style={{
                                      padding: '6px 7px',
                                      fontSize: '11px',
                                      fontWeight: 600,
                                      color: '#111827',
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                    title={img.title}
                                  >
                                    {img.title}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '14px' }}>
                        {sup.specialties.slice(0, 3).map((sp) => (
                          <span
                            key={sp}
                            style={{
                              background: '#F3F7F6',
                              color: '#0F3D3A',
                              fontSize: '12px',
                              fontWeight: 600,
                              padding: '4px 10px',
                              borderRadius: '999px',
                            }}
                          >
                            {sp}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div
                      className="supplier-card-footer"
                      style={{
                        borderTop: '1px solid #F3F4F6',
                        paddingTop: '14px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                      }}
                    >
                      <div style={{ fontSize: '12px', color: '#4B5563' }}>
                        <div>
                          Min. sipariş: <strong style={{ color: '#111827' }}>{sup.minOrderAmount}</strong>
                        </div>
                        <div>Yanıt: {sup.responseTime}</div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSupplier(sup);
                            setActiveModal('supplier-detail');
                          }}
                          style={{
                            background: '#F3F7F6',
                            color: '#0F3D3A',
                            border: 0,
                            borderRadius: '10px',
                            padding: '10px 14px',
                            fontSize: '13px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Vitrini Gör
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReqCategory(sup.category);
                            handleReqCityChange(sup.city);
                            setReqTitle(`${sup.specialties[0] || 'Toptan Ürün'} Talebi`);
                            setActiveModal('create-request');
                          }}
                          style={{
                            background: '#0F766E',
                            color: '#FFFFFF',
                            border: 0,
                            borderRadius: '10px',
                            padding: '10px 14px',
                            fontSize: '13px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Teklif İste
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 2: PRODUCTS GRID */}
          {activeTab === 'products' && (
            <div className="discovery-grid-products">
              {filteredProducts.map((prd) => {
                const inSepet = sepetIds.includes(prd.id);
                const supplierObj = suppliers.find((s) => s.id === prd.supplierId);
                const locationText =
                  prd.fullAddress || supplierObj?.fullAddress || `${prd.district} / ${prd.city}`;
                return (
                  <div
                    key={prd.id}
                    className="interactive-card"
                    style={{
                      border: '1px solid #E5E7EB',
                      borderRadius: '20px',
                      overflow: 'hidden',
                      background: '#FFFFFF',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <div style={{ position: 'relative', height: '190px', width: '100%', background: '#F3F7F6' }}>
                        <img
                          src={
                            prd.imageUrl ||
                            INITIAL_PRODUCTS.find((ip) => ip.id === prd.id)?.imageUrl ||
                            'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=700&q=80'
                          }
                          alt={prd.title}
                          loading="lazy"
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            display: 'block',
                          }}
                        />
                        <div
                          style={{
                            position: 'absolute',
                            top: '12px',
                            left: '12px',
                            right: '12px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <span
                            style={{
                              fontSize: '12px',
                              fontWeight: 700,
                              color: '#0F3D3A',
                              background: 'rgba(255, 255, 255, 0.94)',
                              padding: '5px 11px',
                              borderRadius: '999px',
                              boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                            }}
                          >
                            {getCategoryLabel(prd.category)}
                          </span>
                          {prd.badge && (
                            <span
                              style={{
                                fontSize: '12px',
                                fontWeight: 700,
                                color: '#FFFFFF',
                                background: '#EA580C',
                                padding: '5px 11px',
                                borderRadius: '999px',
                                boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
                              }}
                            >
                              {prd.badge}
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ padding: '18px 22px 0' }}>
                        <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, lineHeight: 1.35 }}>
                          {prd.title}
                        </h3>

                        <div style={{ fontSize: '13px', color: '#0F766E', fontWeight: 700, marginTop: '6px' }}>
                          {prd.supplierName}
                        </div>

                        <div
                          style={{
                            fontSize: '12px',
                            color: '#4B5563',
                            marginTop: '4px',
                            background: '#F9FAFB',
                            padding: '6px 8px',
                            borderRadius: '8px',
                          }}
                        >
                          <strong style={{ color: '#111827' }}>Sevk Konumu:</strong> {locationText}
                        </div>

                        <p style={{ margin: '10px 0 0', fontSize: '14px', color: '#4B5563', lineHeight: 1.5 }}>
                          {prd.description}
                        </p>
                      </div>
                    </div>

                    <div style={{ padding: '14px 22px 22px', marginTop: '14px' }}>
                      <div
                        style={{
                          borderTop: '1px solid #F3F4F6',
                          paddingTop: '14px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'baseline',
                        }}
                      >
                        <div>
                          <span style={{ fontSize: '22px', fontWeight: 800, color: '#111827' }}>{prd.unitPrice}</span>
                          <span style={{ fontSize: '13px', color: '#4B5563' }}> / {prd.unit}</span>
                        </div>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: '#4B5563' }}>
                          Min: {prd.minOrder}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
                        <button
                          type="button"
                          onClick={() => toggleSepetItem(prd.id, prd.title)}
                          style={{
                            flex: 1,
                            background: inSepet ? '#0F3D3A' : '#FFF1E7',
                            color: inSepet ? '#FFFFFF' : '#EA580C',
                            border: 0,
                            borderRadius: '10px',
                            padding: '11px 14px',
                            fontSize: '13px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {inSepet ? '✓ Sepetlendi' : '+ İhtiyacı Sepetle'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReqTitle(`${prd.minOrder} ${prd.title}`);
                            setReqCategory(prd.category);
                            handleReqCityChange(prd.city);
                            setReqQuantity(prd.minOrder);
                            setActiveModal('create-request');
                          }}
                          style={{
                            background: '#0F766E',
                            color: '#FFFFFF',
                            border: 0,
                            borderRadius: '10px',
                            padding: '11px 14px',
                            fontSize: '13px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Teklif Topla
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: OPEN BUYER REQUESTS */}
          {activeTab === 'requests' && (
            <div className="discovery-grid-suppliers">
              {filteredRequests.map((req) => (
                <div
                  key={req.id}
                  className="interactive-card"
                  style={{
                    border: '1px solid #E5E7EB',
                    borderRadius: '20px',
                    padding: '24px',
                    background: '#FFFFFF',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '16px',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#0F766E',
                          textTransform: 'uppercase',
                          letterSpacing: '0.6px',
                        }}
                      >
                        {getCategoryLabel(req.category)} · {req.city} ({req.district})
                      </span>
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          background: '#FFF1E7',
                          color: '#EA580C',
                          padding: '4px 10px',
                          borderRadius: '999px',
                        }}
                      >
                        {req.offers.length} Teklif Geldi
                      </span>
                    </div>

                    <h3 style={{ margin: '12px 0 0', fontSize: '19px', fontWeight: 700, color: '#111827' }}>
                      {req.title}
                    </h3>

                    <div
                      style={{
                        marginTop: '8px',
                        background: '#F9FAFB',
                        border: '1px solid #E5E7EB',
                        borderRadius: '10px',
                        padding: '7px 10px',
                        fontSize: '12px',
                        color: '#374151',
                      }}
                    >
                      <strong style={{ color: '#0F3D3A' }}>Teslimat Adresi & Konum:</strong>{' '}
                      {req.fullAddress || `${req.district} / ${req.city}`}
                    </div>

                    <div style={{ fontSize: '13px', color: '#4B5563', marginTop: '8px' }}>
                      {req.buyerType} · Miktar: <strong style={{ color: '#111827' }}>{req.quantity}</strong> · Teslim:{' '}
                      {req.targetDeliveryDays} gün içinde
                    </div>

                    <p style={{ margin: '10px 0 0', fontSize: '14px', color: '#4B5563', lineHeight: 1.55 }}>
                      {req.description}
                    </p>
                  </div>

                  <div
                    style={{
                      borderTop: '1px solid #F3F4F6',
                      paddingTop: '14px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                    }}
                  >
                    <div style={{ fontSize: '13px', color: '#4B5563' }}>
                      Bütçe: <strong style={{ color: '#111827' }}>{req.budgetRange || 'Teklife Açık'}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRequest(req);
                        setActiveModal('request-detail');
                      }}
                      style={{
                        background: '#EA580C',
                        color: '#FFFFFF',
                        border: 0,
                        borderRadius: '10px',
                        padding: '10px 16px',
                        fontSize: '13px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Teklifleri Gör / Teklif Ver ›
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ÖN KAYIT & ERKEN ERİŞİM BAŞVURU BÖLÜMÜ (Both Buyers & Suppliers, connected to Live DB) */}
        <section ref={preRegSectionRef} id="on-kayit" className="pre-reg-section">
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                background: 'rgba(255,255,255,0.12)',
                border: '1px solid rgba(255,255,255,0.25)',
                borderRadius: '999px',
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 700,
                color: '#FDBA74',
                textTransform: 'uppercase',
                letterSpacing: '0.6px',
              }}
            >
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#34D399' }} />
              81 İl & Tüm İlçeler · Canlı Ön Kayıt Merkezi
            </div>

            <h2 style={{ margin: '18px 0 0', fontSize: '38px', lineHeight: 1.12, fontWeight: 800, letterSpacing: '-1px' }}>
              Alıcı veya Tedarikçi Olarak
              <br />
              <span style={{ color: '#FDBA74' }}>Ön Kayıt Başvurunu Hemen Yap!</span>
            </h2>

            <p style={{ margin: '16px 0 0', fontSize: '17px', lineHeight: 1.6, color: '#D1E7E4' }}>
              Bulsepetle lansman döneminde Türkiye’nin 81 ilindeki tüm ilçe ve OSB’lerden hem kurumsal alıcıları hem de
              doğrulanmış üretici ve toptancıları açık adres ve konumlarıyla sisteme dahil ediyoruz.
            </p>

            <div style={{ display: 'grid', gap: '14px', marginTop: '26px' }}>
              <div
                style={{
                  background: 'rgba(255,255,255,0.08)',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '16px',
                  padding: '16px 18px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '16px',
                    fontWeight: 800,
                    color: '#FDBA74',
                  }}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <path d="M16 10a4 4 0 0 1-8 0" />
                  </svg>
                  Alıcı İşletmeler İçin Avantajlar
                </div>
                <p style={{ margin: '6px 0 0', fontSize: '14px', color: '#D1E7E4', lineHeight: 1.5 }}>
                  Teslimat adresinize ve ilçenize en yakın doğrulanmış üreticilerden doğrudan fabrika fiyatına teklif
                  toplama ve sıfır komisyonla anlaşma hakkı.
                </p>
              </div>

              <div
                style={{
                  background: 'rgba(255,255,255,0.08)',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '16px',
                  padding: '16px 18px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '16px',
                    fontWeight: 800,
                    color: '#34D399',
                  }}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 9l9-6 9 6v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    <path d="M9 22V12h6v10" />
                  </svg>
                  Satıcı (Tedarikçi) Firmalar İçin Avantajlar
                </div>
                <p style={{ margin: '6px 0 0', fontSize: '14px', color: '#D1E7E4', lineHeight: 1.5 }}>
                  Fabrika/depo açık adresinizle &ldquo;Yakınımdaki Toptancılar&rdquo; aramalarında üst sırada çıkma, ilk
                  6 ay ücretsiz kurumsal vitrin ve açık taleplere öncelikli teklif verme imkânı.
                </p>
              </div>
            </div>

            <div
              style={{
                marginTop: '22px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '14px',
                fontSize: '13px',
                color: '#D1E7E4',
              }}
            >
              <span>
                ✓ Başvurunuz doğrudan Bulsepetle kurumsal onay merkezine iletilir ve bilgileriniz gizli tutulur.
              </span>
            </div>
          </div>

          <div className="pre-reg-card">{renderPreRegistrationForm()}</div>
        </section>

        {/* NASIL ÇALIŞIR? */}
        <section ref={howItWorksRef} id="nasil-calisir" style={{ padding: '72px 0 0' }}>
          <h2 style={{ margin: 0, fontSize: '36px', fontWeight: 800, letterSpacing: '-0.8px' }}>Nasıl çalışır?</h2>
          <p style={{ margin: '10px 0 0', fontSize: '17px', color: '#4B5563' }}>
            Üç adımda doğru tedarikçiyle buluş.
          </p>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '20px',
              marginTop: '32px',
            }}
          >
            <div style={{ border: '1px solid #E5E7EB', borderRadius: '20px', padding: '28px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  background: '#FFF1E7',
                  color: '#EA580C',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '20px',
                  fontWeight: 800,
                }}
              >
                1
              </div>
              <h3 style={{ margin: '18px 0 0', fontSize: '21px', fontWeight: 700 }}>İhtiyacını sepetle</h3>
              <p style={{ margin: '8px 0 0', fontSize: '16px', lineHeight: 1.55, color: '#4B5563' }}>
                Ne aradığını, kaç adet istediğini, il/ilçe ve teslimat adresini yaz. Talep oluşturmak ücretsiz.
              </p>
            </div>

            <div style={{ border: '1px solid #E5E7EB', borderRadius: '20px', padding: '28px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  background: '#FFF1E7',
                  color: '#EA580C',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '20px',
                  fontWeight: 800,
                }}
              >
                2
              </div>
              <h3 style={{ margin: '18px 0 0', fontSize: '21px', fontWeight: 700 }}>Tedarikçiler yarışsın</h3>
              <p style={{ margin: '8px 0 0', fontSize: '16px', lineHeight: 1.55, color: '#4B5563' }}>
                Doğrulanmış toptancılar talebini ve konumunu görür, sana en iyi nakliye dahil teklifini gönderir.
              </p>
            </div>

            <div style={{ border: '1px solid #E5E7EB', borderRadius: '20px', padding: '28px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  background: '#FFF1E7',
                  color: '#EA580C',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '20px',
                  fontWeight: 800,
                }}
              >
                3
              </div>
              <h3 style={{ margin: '18px 0 0', fontSize: '21px', fontWeight: 700 }}>Seç ve anlaş</h3>
              <p style={{ margin: '8px 0 0', fontSize: '16px', lineHeight: 1.55, color: '#4B5563' }}>
                Fiyatı, teslim süresini ve puanları karşılaştır. Sana uyan tedarikçiyle aracısız anlaş.
              </p>
            </div>
          </div>
        </section>

        {/* NEDEN BULSEPETLE? */}
        <section style={{ padding: '72px 0 0' }}>
          <h2 style={{ margin: 0, fontSize: '36px', fontWeight: 800, letterSpacing: '-0.8px' }}>Neden Bulsepetle?</h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '20px',
              marginTop: '32px',
            }}
          >
            <div style={{ background: '#F3F7F6', borderRadius: '20px', padding: '26px' }}>
              <svg
                width="30"
                height="30"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#0F766E"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5" />
              </svg>
              <h3 style={{ margin: '14px 0 0', fontSize: '19px', fontWeight: 700 }}>Doğrulanmış tedarikçiler</h3>
              <p style={{ margin: '8px 0 0', fontSize: '15px', lineHeight: 1.55, color: '#4B5563' }}>
                Her tedarikçinin vergi levhası ve açık üretim/depo adresi kontrol edilir.
              </p>
            </div>

            <div style={{ background: '#F3F7F6', borderRadius: '20px', padding: '26px' }}>
              <svg
                width="30"
                height="30"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#0F766E"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 5h16v11H8l-4 4zM8 9h8M8 12h5" />
              </svg>
              <h3 style={{ margin: '14px 0 0', fontSize: '19px', fontWeight: 700 }}>Tek talep, çok teklif</h3>
              <p style={{ margin: '8px 0 0', fontSize: '15px', lineHeight: 1.55, color: '#4B5563' }}>
                Tek tek aramak yok. Bir kez yaz, teklifler sana gelsin.
              </p>
            </div>

            <div style={{ background: '#F3F7F6', borderRadius: '20px', padding: '26px' }}>
              <svg
                width="30"
                height="30"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#0F766E"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
              </svg>
              <h3 style={{ margin: '14px 0 0', fontSize: '19px', fontWeight: 700 }}>Puan ve yorumlar</h3>
              <p style={{ margin: '8px 0 0', fontSize: '15px', lineHeight: 1.55, color: '#4B5563' }}>
                Diğer alıcıların deneyimlerini gör, doğru kararı ver.
              </p>
            </div>

            <div style={{ background: '#F3F7F6', borderRadius: '20px', padding: '26px' }}>
              <svg
                width="30"
                height="30"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#0F766E"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M7 11l4-4 3 3 3-3 4 4-7 7zM3 11l4 0M17 11l4 0" />
              </svg>
              <h3 style={{ margin: '14px 0 0', fontSize: '19px', fontWeight: 700 }}>Aracısız anlaşma</h3>
              <p style={{ margin: '8px 0 0', fontSize: '15px', lineHeight: 1.55, color: '#4B5563' }}>
                Tedarikçiyle doğrudan konuş, fiyatı birlikte belirleyin.
              </p>
            </div>
          </div>
        </section>

        {/* SUPPLIER CTA BANNER */}
        <section className="supplier-cta-banner">
          <div style={{ flex: '1 1 480px', minWidth: 0 }}>
            <h2
              style={{
                margin: 0,
                fontSize: '32px',
                fontWeight: 800,
                letterSpacing: '-0.6px',
                color: '#0F3D3A',
              }}
            >
              Tedarikçi misin? Yeni alıcılar seni arıyor.
            </h2>
            <p style={{ margin: '10px 0 0', fontSize: '17px', lineHeight: 1.55, color: '#4B5563' }}>
              81 ildeki işletmelere ürünlerini sun, açık taleplere teklif ver, işletmeni büyüt. Ön kayıt ücretsiz.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
            <a
              href="#tedarikci-katil"
              onClick={(e) => {
                e.preventDefault();
                openPreRegModal('tedarikci');
              }}
              style={{
                background: '#0F3D3A',
                color: '#FFFFFF',
                textDecoration: 'none',
                borderRadius: '12px',
                padding: '16px 26px',
                fontSize: '16px',
                fontWeight: 700,
              }}
            >
              Tedarikçi Ön Kayıt Başvurusu
            </a>
            <a
              href="#alici-katil"
              onClick={(e) => {
                e.preventDefault();
                openPreRegModal('alici');
              }}
              style={{
                background: '#EA580C',
                color: '#FFFFFF',
                textDecoration: 'none',
                borderRadius: '12px',
                padding: '16px 26px',
                fontSize: '16px',
                fontWeight: 700,
              }}
            >
              Alıcı Ön Kayıt Başvurusu
            </a>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer style={{ marginTop: '72px', background: '#0F3D3A', color: '#D1E7E4' }}>
        <div className="footer-inner">
          <div style={{ flex: '1 1 280px', minWidth: 0 }}>
            <div style={{ fontSize: '26px', fontWeight: 800 }}>
              <span style={{ color: '#FDBA74' }}>bul</span>
              <span style={{ color: '#FFFFFF' }}>sepetle</span>
            </div>
            <p style={{ margin: '10px 0 0', fontSize: '15px', lineHeight: 1.55, maxWidth: '340px' }}>
               Türkiye’nin 81 ili ve tüm ilçelerinde alıcılar ile ürün tedarikçilerinin bir araya geldiği dijital çarşı.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '48px', fontSize: '15px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <strong style={{ color: '#FFFFFF' }}>Alıcılar</strong>
              <a
                href="#alici-on-kayit"
                onClick={(e) => {
                  e.preventDefault();
                  openPreRegModal('alici');
                }}
                style={{ color: '#D1E7E4', textDecoration: 'none' }}
              >
                Alıcı ön kayıt başvurusu
              </a>
              <a
                href="#talep-olustur"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveModal('create-request');
                }}
                style={{ color: '#D1E7E4', textDecoration: 'none' }}
              >
                Talep oluştur
              </a>
              <a
                href="#toptancilar"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToDiscovery('suppliers');
                }}
                style={{ color: '#D1E7E4', textDecoration: 'none' }}
              >
                Toptancıları keşfet
              </a>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <strong style={{ color: '#FFFFFF' }}>Tedarikçiler</strong>
              <a
                href="#tedarikci-on-kayit"
                onClick={(e) => {
                  e.preventDefault();
                  openPreRegModal('tedarikci');
                }}
                style={{ color: '#D1E7E4', textDecoration: 'none' }}
              >
                Tedarikçi ön kayıt başvurusu
              </a>
              <a
                href="#urun-ekle"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveModal('add-product');
                }}
                style={{ color: '#D1E7E4', textDecoration: 'none' }}
              >
                Ürün ekle
              </a>
              <a
                href="#acik-talepler"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToDiscovery('requests');
                }}
                style={{ color: '#D1E7E4', textDecoration: 'none' }}
              >
                Açık talepler
              </a>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <strong style={{ color: '#FFFFFF' }}>Bulsepetle</strong>
              <a
                href="#hakkimizda"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveModal('guide');
                }}
                style={{ color: '#D1E7E4', textDecoration: 'none' }}
              >
                Hakkımızda
              </a>
              <a
                href="#rehber"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveModal('guide');
                }}
                style={{ color: '#D1E7E4', textDecoration: 'none' }}
              >
                Rehber
              </a>
              <a
                href="#iletisim"
                onClick={(e) => {
                  e.preventDefault();
                  showToast('İletişim: destek@bulsepetle.com · 0850 555 00 00');
                }}
                style={{ color: '#D1E7E4', textDecoration: 'none' }}
              >
                İletişim
              </a>
            </div>
          </div>
        </div>
        <div className="footer-bottom">© 2026 Bulsepetle · KVKK · Çerez politikası</div>
      </footer>

      {/* MODAL: TALEP SEPETİM DETAY MODALI (QA Improvement) */}
      {activeModal === 'sepet-detail' && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  background: '#FFF1E7',
                  color: '#EA580C',
                  fontSize: '12px',
                  fontWeight: 800,
                  padding: '5px 12px',
                  borderRadius: '999px',
                }}
              >
                TALEP SEPETİM ({sepetIds.length} ÜRÜN)
              </span>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                style={{
                  background: '#F3F4F6',
                  border: 0,
                  borderRadius: '50%',
                  width: '34px',
                  height: '34px',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>

            <h2 style={{ margin: '12px 0 4px', fontSize: '24px', fontWeight: 800 }}>
              Sepetlediğiniz Toptan Ürünler
            </h2>
            <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#4B5563' }}>
              Sepetinizdeki tüm ürünler için tek seferde toplu fiyat teklifi talebi oluşturabilirsiniz.
            </p>

            {sepetIds.length === 0 ? (
              <div
                style={{
                  padding: '32px 20px',
                  textAlign: 'center',
                  background: '#F3F7F6',
                  borderRadius: '16px',
                  color: '#4B5563',
                }}
              >
                Talep sepetinizde henüz ürün bulunmuyor.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {products
                  .filter((p) => sepetIds.includes(p.id))
                  .map((p) => (
                    <div
                      key={p.id}
                      style={{
                        border: '1px solid #E5E7EB',
                        borderRadius: '14px',
                        padding: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <img
                          src={p.imageUrl}
                          alt={p.title}
                          style={{ width: '50px', height: '50px', borderRadius: '10px', objectFit: 'cover' }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '14px' }}>{p.title}</div>
                          <div style={{ fontSize: '12px', color: '#4B5563' }}>
                            {p.supplierName} · Min: {p.minOrder} · {p.unitPrice} / {p.unit}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleSepetItem(p.id, p.title)}
                        style={{
                          background: '#FEE2E2',
                          color: '#DC2626',
                          border: 0,
                          borderRadius: '8px',
                          padding: '6px 10px',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Çıkar
                      </button>
                    </div>
                  ))}

                <button
                  type="button"
                  onClick={() => {
                    const selectedProducts = products.filter((p) => sepetIds.includes(p.id));
                    setReqTitle(selectedProducts.map((p) => p.title).join(' + '));
                    setReqQuantity(selectedProducts.map((p) => p.minOrder).join(' / '));
                    setActiveModal('create-request');
                  }}
                  style={{
                    marginTop: '10px',
                    background: '#EA580C',
                    color: '#FFFFFF',
                    border: 0,
                    borderRadius: '12px',
                    padding: '14px 20px',
                    fontSize: '15px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  Bu Ürünler İçin Ücretsiz Teklif Talebi Oluştur ›
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: ÖN KAYIT BAŞVURU MODALI (Alıcı & Tedarikçi) */}
      {activeModal === 'pre-register' && (
        <div className="modal-backdrop" onClick={closePreRegModal}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  background: appRole === 'alici' ? '#FFF1E7' : '#E6F2F0',
                  color: appRole === 'alici' ? '#EA580C' : '#0F766E',
                  fontSize: '12px',
                  fontWeight: 800,
                  padding: '5px 12px',
                  borderRadius: '999px',
                }}
              >
                {appRole === 'alici' ? 'KURUMSAL ALICI ÖN KAYIT FORMU' : 'DOĞRULANMIŞ TEDARİKÇİ ÖN KAYIT FORMU'}
              </span>
              <button
                type="button"
                onClick={closePreRegModal}
                style={{
                  background: '#F3F4F6',
                  border: 0,
                  borderRadius: '50%',
                  width: '34px',
                  height: '34px',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>

            <h2 style={{ margin: '12px 0 4px', fontSize: '24px', fontWeight: 800 }}>
              Bulsepetle Ön Kayıt & Erken Erişim Başvurusu
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: '14px', color: '#4B5563' }}>
              81 il ve tüm ilçelerden açık adres ve konum bilginizle ön kaydınızı oluşturun; doğrudan canlı
              veritabanımıza kaydedilsin.
            </p>

            {renderPreRegistrationForm()}
          </div>
        </div>
      )}

      {/* MODAL 1: ÜCRETSİZ TALEP OLUŞTUR (With 81 Provinces, Dynamic Districts, and Open Address) */}
      {activeModal === 'create-request' && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  background: '#FFF1E7',
                  color: '#EA580C',
                  fontSize: '12px',
                  fontWeight: 800,
                  padding: '5px 12px',
                  borderRadius: '999px',
                }}
              >
                ÜCRETSİZ ALICI TALEBİ
              </span>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                style={{
                  background: '#F3F4F6',
                  border: 0,
                  borderRadius: '50%',
                  width: '34px',
                  height: '34px',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>

            <h2 style={{ margin: '12px 0 4px', fontSize: '26px', fontWeight: 800 }}>
              İhtiyacını sepetle, teklifler yarışsın
            </h2>
            <p style={{ margin: 0, fontSize: '14px', color: '#4B5563' }}>
              Talebiniz ve teslimat konumunuz ilgili kategorideki doğrulanmış toptancılara anında iletilir.
            </p>

            <form onSubmit={handleCreateRequest} style={{ marginTop: '20px', display: 'grid', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                  Ne arıyorsunuz? (Talep Başlığı) *
                </label>
                <input
                  type="text"
                  required
                  value={reqTitle}
                  onChange={(e) => setReqTitle(e.target.value)}
                  placeholder="Örn: 5.000 adet baskılı kraft kese kâğıdı"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                  }}
                />
              </div>

              <div className="form-grid-2">
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Kategori
                  </label>
                  <select
                    value={reqCategory}
                    onChange={(e) => setReqCategory(e.target.value as CategoryId)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  >
                    {CATEGORIES.filter((c) => c.id !== 'tumu').map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Miktar / Adet *
                  </label>
                  <input
                    type="text"
                    required
                    value={reqQuantity}
                    onChange={(e) => setReqQuantity(e.target.value)}
                    placeholder="Örn: 5.000 Adet veya 100 Koli"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  />
                </div>
              </div>

              <div className="form-grid-3">
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Şehir (81 İl)
                  </label>
                  <select
                    value={reqCity}
                    onChange={(e) => handleReqCityChange(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  >
                    {ALL_81_PROVINCES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    İlçe ({reqCity})
                  </label>
                  <select
                    value={reqDistrict}
                    onChange={(e) => setReqDistrict(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  >
                    {reqDistricts.map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Hedef Teslim (Gün)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={reqDeliveryDays}
                    onChange={(e) => setReqDeliveryDays(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  />
                </div>
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '6px',
                  }}
                >
                  <label style={{ fontSize: '13px', fontWeight: 700 }}>
                    Teslimat Açık Adresi & Konum Metni *
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDetectLocationText('req')}
                    style={{
                      background: '#E6F2F0',
                      color: '#0F766E',
                      border: '1px solid #0F766E',
                      borderRadius: '999px',
                      padding: '3px 10px',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Konumumu Otomatik Yaz
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={reqFullAddress}
                  onChange={(e) => setReqFullAddress(e.target.value)}
                  placeholder={`Örn: Mahalle, Cadde/Sokak, Bina No (${reqDistrict} / ${reqCity})`}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                  }}
                />
              </div>

              <div className="form-grid-2">
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    İşletme Türü
                  </label>
                  <input
                    type="text"
                    value={reqBuyerType}
                    onChange={(e) => setReqBuyerType(e.target.value)}
                    placeholder="Kafe için, Otel için, Ofis için..."
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Tahmini Bütçe (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    value={reqBudget}
                    onChange={(e) => setReqBudget(e.target.value)}
                    placeholder="Örn: 15.000 ₺ - 20.000 ₺"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                  Teknik Detaylar & Özel Notlar
                </label>
                <textarea
                  rows={2}
                  value={reqDescription}
                  onChange={(e) => setReqDescription(e.target.value)}
                  placeholder="Ölçü, gramaj, baskı rengi, sevkiyat tercihi gibi detayları belirtin..."
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                    fontFamily: 'inherit',
                  }}
                />
              </div>

              <button
                type="submit"
                style={{
                  background: '#EA580C',
                  color: '#FFFFFF',
                  border: 0,
                  borderRadius: '12px',
                  padding: '15px 24px',
                  fontSize: '16px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  marginTop: '6px',
                }}
              >
                Ücretsiz Talebi Yayınla ve Teklifleri Topla
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: TEDARİKÇİ ÜRÜN EKLE (With 81 Provinces, Dynamic Districts, and Open Address) */}
      {activeModal === 'add-product' && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  background: '#E6F2F0',
                  color: '#0F766E',
                  fontSize: '12px',
                  fontWeight: 800,
                  padding: '5px 12px',
                  borderRadius: '999px',
                }}
              >
                TEDARİKÇİ VİTRİNİ
              </span>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                style={{
                  background: '#F3F4F6',
                  border: 0,
                  borderRadius: '50%',
                  width: '34px',
                  height: '34px',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>

            <h2 style={{ margin: '12px 0 4px', fontSize: '26px', fontWeight: 800 }}>Toptan Ürün Ekle</h2>
            <p style={{ margin: 0, fontSize: '14px', color: '#4B5563' }}>
              Ürününüzü depo/sevkiyat adresiyle vitrine ekleyin, 81 ildeki kurumsal alıcılar doğrudan size ulaşsın.
            </p>

            <form onSubmit={handleAddProduct} style={{ marginTop: '20px', display: 'grid', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                  Ürün Adı *
                </label>
                <input
                  type="text"
                  required
                  value={prdTitle}
                  onChange={(e) => setPrdTitle(e.target.value)}
                  placeholder="Örn: 12 oz Çift Duvarlı Logolu Karton Bardak"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                  }}
                />
              </div>

              <div className="form-grid-2">
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Tedarikçi Firma Adı
                  </label>
                  <input
                    type="text"
                    value={prdSupplierName}
                    onChange={(e) => setPrdSupplierName(e.target.value)}
                    placeholder="Örn: Marmara EkoPak Ambalaj"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Kategori
                  </label>
                  <select
                    value={prdCategory}
                    onChange={(e) => setPrdCategory(e.target.value as CategoryId)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  >
                    {CATEGORIES.filter((c) => c.id !== 'tumu').map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-grid-3">
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Birim Fiyat (₺) *
                  </label>
                  <input
                    type="text"
                    required
                    value={prdUnitPrice}
                    onChange={(e) => setPrdUnitPrice(e.target.value)}
                    placeholder="Örn: 2,40 ₺"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Birim
                  </label>
                  <input
                    type="text"
                    value={prdUnit}
                    onChange={(e) => setPrdUnit(e.target.value)}
                    placeholder="adet, kg, koli..."
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Min. Sipariş
                  </label>
                  <input
                    type="text"
                    value={prdMinOrder}
                    onChange={(e) => setPrdMinOrder(e.target.value)}
                    placeholder="3.000 Adet"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  />
                </div>
              </div>

              <div className="form-grid-3">
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Şehir (81 İl)
                  </label>
                  <select
                    value={prdCity}
                    onChange={(e) => handlePrdCityChange(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  >
                    {ALL_81_PROVINCES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    İlçe ({prdCity})
                  </label>
                  <select
                    value={prdDistrict}
                    onChange={(e) => setPrdDistrict(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  >
                    {prdDistricts.map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    Teslim Süresi (Gün)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={prdDeliveryDays}
                    onChange={(e) => setPrdDeliveryDays(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid #D1D5DB',
                      fontSize: '14px',
                    }}
                  />
                </div>
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '6px',
                  }}
                >
                  <label style={{ fontSize: '13px', fontWeight: 700 }}>
                    Fabrika / Depo Açık Adresi & Sevkiyat Konumu *
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDetectLocationText('prd')}
                    style={{
                      background: '#E6F2F0',
                      color: '#0F766E',
                      border: '1px solid #0F766E',
                      borderRadius: '999px',
                      padding: '3px 10px',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Konumumu Otomatik Yaz
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={prdFullAddress}
                  onChange={(e) => setPrdFullAddress(e.target.value)}
                  placeholder={`Örn: OSB / Sanayi Sitesi, Cadde, Blok No (${prdDistrict} / ${prdCity})`}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                  Ürün Görselleri Yükle (Bilgisayar / Telefon)
                </label>
                <ImageUploader images={prdUploadedImages} onChange={setPrdUploadedImages} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                  Ürün Açıklaması
                </label>
                <textarea
                  rows={2}
                  value={prdDescription}
                  onChange={(e) => setPrdDescription(e.target.value)}
                  placeholder="Ürün kalitesi, kolileme bilgisi ve özel üretim seçeneklerini yazın..."
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                    fontFamily: 'inherit',
                  }}
                />
              </div>

              <button
                type="submit"
                style={{
                  background: '#0F766E',
                  color: '#FFFFFF',
                  border: 0,
                  borderRadius: '12px',
                  padding: '15px 24px',
                  fontSize: '16px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                + Ürünü Toptancı Vitrinine Ekle
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: TALEP DETAYI & TEKLİF YARIŞI */}
      {activeModal === 'request-detail' && selectedRequest && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  background: '#E6F2F0',
                  color: '#0F766E',
                  fontSize: '12px',
                  fontWeight: 800,
                  padding: '5px 12px',
                  borderRadius: '999px',
                }}
              >
                CANLI TEKLİF YARIŞI · {selectedRequest.city} ({selectedRequest.district})
              </span>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                style={{
                  background: '#F3F4F6',
                  border: 0,
                  borderRadius: '50%',
                  width: '34px',
                  height: '34px',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>

            <h2 style={{ margin: '12px 0 6px', fontSize: '24px', fontWeight: 800 }}>{selectedRequest.title}</h2>
            <div style={{ fontSize: '14px', color: '#4B5563' }}>
              {selectedRequest.buyerType} · Miktar: <strong>{selectedRequest.quantity}</strong> · Hedef Teslim:{' '}
              <strong>{selectedRequest.targetDeliveryDays} gün içinde</strong> · Bütçe:{' '}
              <strong>{selectedRequest.budgetRange || 'Teklife Açık'}</strong>
            </div>
            <div
              style={{
                marginTop: '10px',
                background: '#E6F2F0',
                color: '#0F3D3A',
                padding: '10px 14px',
                borderRadius: '12px',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              <strong>Teslimat Açık Adresi & Konum:</strong>{' '}
              {selectedRequest.fullAddress || `${selectedRequest.district} / ${selectedRequest.city}`}
            </div>
            <p
              style={{
                marginTop: '10px',
                background: '#F3F7F6',
                padding: '14px 16px',
                borderRadius: '14px',
                fontSize: '14px',
                color: '#374151',
                lineHeight: 1.55,
              }}
            >
              {selectedRequest.description}
            </p>

            <h3 style={{ margin: '22px 0 12px', fontSize: '17px', fontWeight: 800 }}>
              Gelen Tedarikçi Teklifleri ({selectedRequest.offers.length})
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {selectedRequest.offers.length === 0 ? (
                <div
                  style={{
                    padding: '20px',
                    textAlign: 'center',
                    background: '#FFF1E7',
                    borderRadius: '14px',
                    color: '#EA580C',
                    fontWeight: 600,
                  }}
                >
                  Henüz teklif verilmemiş. İlk teklifi veren tedarikçi olun!
                </div>
              ) : (
                selectedRequest.offers.map((off, idx) => (
                  <div
                    key={off.id}
                    style={{
                      border: off.isBestOffer || idx === 0 ? '2px solid #EA580C' : '1px solid #E5E7EB',
                      borderRadius: '16px',
                      padding: '16px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '14px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: '1 1 240px' }}>
                      <div
                        style={{
                          width: '44px',
                          height: '44px',
                          borderRadius: '12px',
                          background: '#E6F2F0',
                          color: '#0F766E',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          flexShrink: 0,
                        }}
                      >
                        {off.supplierInitials}
                      </div>
                      <div>
                        <div style={{ fontSize: '15px', fontWeight: 700 }}>{off.supplierName}</div>
                        <div style={{ fontSize: '13px', color: '#4B5563' }}>
                          ★ {off.rating} · {off.deliveryDays} günde teslim · {off.unitPrice}
                        </div>
                        <div style={{ fontSize: '13px', color: '#374151', marginTop: '4px' }}>{off.note}</div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '20px', fontWeight: 800, color: '#111827' }}>{off.totalPrice}</div>
                      {off.badge && (
                        <div
                          style={{
                            fontSize: '12px',
                            fontWeight: 700,
                            color: off.isBestOffer ? '#EA580C' : '#0F766E',
                          }}
                        >
                          {off.badge}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAcceptOffer(selectedRequest, off)}
                        style={{
                          marginTop: '8px',
                          background: off.badge === 'Kabul Edilen Teklif' ? '#0F766E' : '#0F3D3A',
                          color: '#FFFFFF',
                          border: 0,
                          borderRadius: '8px',
                          padding: '7px 12px',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {off.badge === 'Kabul Edilen Teklif' ? '✓ Anlaşıldı' : 'Seç ve Anlaş'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Tedarikçi olarak teklif ver formu */}
            <form
              onSubmit={handleSubmitOffer}
              style={{
                marginTop: '24px',
                background: '#F9FAFB',
                border: '1px solid #E5E7EB',
                borderRadius: '18px',
                padding: '20px',
              }}
            >
              <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F3D3A', marginBottom: '12px' }}>
                Tedarikçi misiniz? Bu Talebe Hemen Teklif Verin
              </div>
              <div className="form-grid-2">
                <input
                  type="text"
                  required
                  value={offerSupplierName}
                  onChange={(e) => setOfferSupplierName(e.target.value)}
                  placeholder="Firma Adınız *"
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D1D5DB',
                    fontSize: '13px',
                  }}
                />
                <input
                  type="text"
                  required
                  value={offerTotalPrice}
                  onChange={(e) => setOfferTotalPrice(e.target.value)}
                  placeholder="Toplam Teklif Fiyatı (Örn: 15.900 ₺) *"
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D1D5DB',
                    fontSize: '13px',
                  }}
                />
                <input
                  type="text"
                  value={offerUnitPrice}
                  onChange={(e) => setOfferUnitPrice(e.target.value)}
                  placeholder="Birim Fiyat (Örn: 3,18 ₺ / adet)"
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D1D5DB',
                    fontSize: '13px',
                  }}
                />
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={offerDeliveryDays}
                  onChange={(e) => setOfferDeliveryDays(e.target.value)}
                  placeholder="Teslim Süresi (Gün)"
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D1D5DB',
                    fontSize: '13px',
                  }}
                />
              </div>
              <input
                type="text"
                value={offerNote}
                onChange={(e) => setOfferNote(e.target.value)}
                placeholder="Teklif notunuz (Örn: Klişe ve sevkiyat dahil, 80 gr kraft...)"
                style={{
                  width: '100%',
                  marginTop: '10px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid #D1D5DB',
                  fontSize: '13px',
                }}
              />
              <button
                type="submit"
                style={{
                  marginTop: '12px',
                  background: '#0F766E',
                  color: '#FFFFFF',
                  border: 0,
                  borderRadius: '10px',
                  padding: '11px 18px',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Teklifi Gönder
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: TEDARİKÇİ VİTRİN / DETAY & ARACISIZ MESAJ */}
      {activeModal === 'supplier-detail' && selectedSupplier && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" style={{ maxWidth: '680px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div style={{ display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div
                  style={{
                    width: '56px',
                    height: '56px',
                    borderRadius: '16px',
                    background: '#0F3D3A',
                    color: '#FDBA74',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '20px',
                    fontWeight: 800,
                    flexShrink: 0,
                  }}
                >
                  {selectedSupplier.initials}
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 800 }}>{selectedSupplier.name}</h2>
                    {selectedSupplier.verified && (
                      <span
                        style={{
                          background: '#E6F2F0',
                          color: '#0F766E',
                          fontSize: '12px',
                          fontWeight: 700,
                          padding: '3px 10px',
                          borderRadius: '999px',
                        }}
                      >
                        ✓ Vergi Levhası Doğrulanmış
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '14px', color: '#4B5563', marginTop: '4px' }}>
                    {selectedSupplier.city} · {selectedSupplier.district} · ★ {selectedSupplier.rating} (
                    {selectedSupplier.reviewCount} değerlendirme)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                style={{
                  background: '#F3F4F6',
                  border: 0,
                  borderRadius: '50%',
                  width: '34px',
                  height: '34px',
                  cursor: 'pointer',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                marginTop: '14px',
                background: '#E6F2F0',
                color: '#0F3D3A',
                padding: '10px 14px',
                borderRadius: '12px',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              <strong>Fabrika / Depo Açık Adresi & Konum:</strong>{' '}
              {selectedSupplier.fullAddress || `${selectedSupplier.district} / ${selectedSupplier.city}`}
            </div>

            <p style={{ marginTop: '12px', fontSize: '15px', color: '#374151', lineHeight: 1.55 }}>
              {selectedSupplier.description}
            </p>

            <div
              className="stats-grid-4"
              style={{
                background: '#F3F7F6',
                padding: '16px',
                borderRadius: '16px',
                marginTop: '16px',
                textAlign: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: '12px', color: '#4B5563' }}>Min. Sipariş</div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F3D3A', marginTop: '2px' }}>
                  {selectedSupplier.minOrderAmount}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: '#4B5563' }}>Teslim Süresi</div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F3D3A', marginTop: '2px' }}>
                  {selectedSupplier.deliveryDays}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: '#4B5563' }}>Ort. Yanıt</div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F3D3A', marginTop: '2px' }}>
                  {selectedSupplier.responseTime}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: '#4B5563' }}>Başarılı Anlaşma</div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F3D3A', marginTop: '2px' }}>
                  {selectedSupplier.completedDeals}+
                </div>
              </div>
            </div>

            <h3 style={{ margin: '20px 0 10px', fontSize: '16px', fontWeight: 800 }}>
              Tedarikçinin Vitrin Ürünleri
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {products
                .filter((p) => p.supplierId === selectedSupplier.id)
                .map((p) => (
                  <div
                    key={p.id}
                    style={{
                      border: '1px solid #E5E7EB',
                      borderRadius: '14px',
                      padding: '12px 16px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <img
                        src={
                          p.imageUrl ||
                          INITIAL_PRODUCTS.find((ip) => ip.id === p.id)?.imageUrl ||
                          'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=700&q=80'
                        }
                        alt={p.title}
                        style={{
                          width: '52px',
                          height: '52px',
                          borderRadius: '10px',
                          objectFit: 'cover',
                          border: '1px solid #E5E7EB',
                        }}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '14px' }}>{p.title}</div>
                        <div style={{ fontSize: '12px', color: '#4B5563' }}>
                          Min: {p.minOrder} · {p.deliveryDays} günde teslim
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <strong style={{ fontSize: '16px', color: '#0F3D3A' }}>
                        {p.unitPrice} / {p.unit}
                      </strong>
                      <button
                        type="button"
                        onClick={() => toggleSepetItem(p.id, p.title)}
                        style={{
                          background: '#FFF1E7',
                          color: '#EA580C',
                          border: 0,
                          borderRadius: '8px',
                          padding: '7px 12px',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Sepetle
                      </button>
                    </div>
                  </div>
                ))}
            </div>

            {/* Aracısız mesajlaşma kutusu */}
            <div
              style={{
                marginTop: '20px',
                background: '#FFF1E7',
                borderRadius: '16px',
                padding: '16px',
              }}
            >
              <div style={{ fontSize: '14px', fontWeight: 800, color: '#0F3D3A' }}>
                Aracısız Doğrudan İletişim ({selectedSupplier.phone})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
                <input
                  type="text"
                  value={directMessageText}
                  onChange={(e) => setDirectMessageText(e.target.value)}
                  placeholder="Tedarikçiye mesajınızı veya numune talebinizi yazın..."
                  style={{
                    flex: '1 1 220px',
                    padding: '11px 14px',
                    borderRadius: '10px',
                    border: '1px solid #FDBA74',
                    fontSize: '13px',
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!directMessageText.trim()) return;
                    handleAskQuestionToSupplier(selectedSupplier, directMessageText);
                    setDirectMessageText('');
                  }}
                  style={{
                    background: '#0F3D3A',
                    color: '#FFFFFF',
                    border: 0,
                    borderRadius: '10px',
                    padding: '11px 18px',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Soru Sor / Mesaj Gönder
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: AYRIŞTIRILMIŞ ALICI & SATICI PROFİL / BİLDİRİM / MESAJLAŞMA PANELİ */}
      {activeModal === 'profile-dashboard' && currentUser && (
        <ProfileDashboardModal
          currentUser={currentUser}
          onLogout={() => {
            setCurrentUser(null);
            setActiveModal(null);
            showToast('Oturumunuz güvenli şekilde kapatıldı.');
          }}
          notifications={notifications}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          conversations={conversations}
          onSendMessageInThread={handleSendMessageInThread}
          products={products}
          onDeleteProduct={handleDeleteProduct}
          requests={requests}
          suppliers={suppliers}
          onOpenAddProduct={() => {
            if (currentUser.role === 'tedarikci') {
              setPrdSupplierName(currentUser.companyName);
              handlePrdCityChange(currentUser.city);
              setPrdDistrict(currentUser.district);
              setPrdFullAddress(currentUser.fullAddress);
              setPrdCategory(currentUser.category);
            }
            setActiveModal('add-product');
          }}
          onOpenCreateRequest={() => {
            handleReqCityChange(currentUser.city);
            setReqDistrict(currentUser.district);
            setReqFullAddress(currentUser.fullAddress);
            setActiveModal('create-request');
          }}
          onOpenRequestDetail={(req) => {
            setSelectedRequest(req);
            setActiveModal('request-detail');
          }}
          onOpenSupplierDetail={(sup) => {
            setSelectedSupplier(sup);
            setActiveModal('supplier-detail');
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* MODAL 8: KURUMSAL GİRİŞ YAP (Kayıtlı E-posta veya Telefon İle) */}
      {activeModal === 'login' && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  background: '#E6F2F0',
                  color: '#0F766E',
                  fontSize: '12px',
                  fontWeight: 800,
                  padding: '5px 12px',
                  borderRadius: '999px',
                }}
              >
                ALICI & TEDARİKÇİ GİRİŞİ
              </span>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                style={{
                  background: '#F3F4F6',
                  border: 0,
                  borderRadius: '50%',
                  width: '34px',
                  height: '34px',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>
            <h2 style={{ margin: '12px 0 4px', fontSize: '24px', fontWeight: 800 }}>
              Profilinize Giriş Yapın
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: '14px', color: '#4B5563' }}>
              Ön kayıt sırasında kullandığınız kurumsal e-posta adresinizi veya telefon numaranızı girerek kendi
              panelinize erişebilirsiniz.
            </p>
            <form onSubmit={handleLoginSubmit} style={{ display: 'grid', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>
                  Kayıtlı E-posta veya Telefon Numaranız *
                </label>
                <input
                  type="text"
                  required
                  value={loginInput}
                  onChange={(e) => setLoginInput(e.target.value)}
                  placeholder="Örn: isim@firma.com.tr veya 05XX XXX XX XX"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: '1px solid #D1D5DB',
                    fontSize: '14px',
                  }}
                />
              </div>
              <button
                type="submit"
                style={{
                  background: '#0F3D3A',
                  color: '#FFFFFF',
                  border: 0,
                  borderRadius: '12px',
                  padding: '14px',
                  fontSize: '15px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Panelime Giriş Yap ›
              </button>
              <div style={{ textAlign: 'center', fontSize: '13px', color: '#4B5563', marginTop: '4px' }}>
                Henüz başvurunuz yok mu?{' '}
                <a
                  href="#alici-kayit"
                  onClick={(e) => {
                    e.preventDefault();
                    openPreRegModal('alici');
                  }}
                  style={{ fontWeight: 700, color: '#EA580C' }}
                >
                  Alıcı Kaydı
                </a>{' '}
                veya{' '}
                <a
                  href="#tedarikci-kayit"
                  onClick={(e) => {
                    e.preventDefault();
                    openPreRegModal('tedarikci');
                  }}
                  style={{ fontWeight: 700, color: '#0F766E' }}
                >
                  Tedarikçi Kaydı
                </a>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 6: TOPTAN TİCARET REHBERİ */}
      {activeModal === 'guide' && (
        <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  background: '#E6F2F0',
                  color: '#0F766E',
                  fontSize: '12px',
                  fontWeight: 800,
                  padding: '5px 12px',
                  borderRadius: '999px',
                }}
              >
                BULSEPETLE REHBER
              </span>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                style={{
                  background: '#F3F4F6',
                  border: 0,
                  borderRadius: '50%',
                  width: '34px',
                  height: '34px',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>
            <h2 style={{ margin: '12px 0 8px', fontSize: '24px', fontWeight: 800 }}>
              Toptan Alım & Tedarikçi Rehberi
            </h2>
            <div style={{ display: 'grid', gap: '14px', fontSize: '14px', color: '#374151', lineHeight: 1.6 }}>
              <div style={{ background: '#F3F7F6', padding: '16px', borderRadius: '14px' }}>
                <strong style={{ color: '#0F3D3A', display: 'block', marginBottom: '4px' }}>
                  1. Doğru Miktar, İl/İlçe ve Açık Adres Belirtin
                </strong>
                Baskılı ambalaj, gıda veya sarf malzemesi talebi açarken gramaj, ölçü ve açık teslimat adresini net
                yazmak tedarikçilerden nakliye dahil %25’e varan daha rekabetçi fiyatlar almanızı sağlar.
              </div>
              <div style={{ background: '#F3F7F6', padding: '16px', borderRadius: '14px' }}>
                <strong style={{ color: '#0F3D3A', display: 'block', marginBottom: '4px' }}>
                  2. Komisyonsuz & Aracısız Anlaşma
                </strong>
                Bulsepetle alıcı ve satıcı arasındaki ticari anlaşmadan komisyon almaz. Teklifleri karşılaştırdıktan
                sonra tedarikçiyle doğrudan iletişime geçip fatura ve sevkiyat sürecini başlatabilirsiniz.
              </div>
              <div style={{ background: '#FFF1E7', padding: '16px', borderRadius: '14px' }}>
                <strong style={{ color: '#EA580C', display: 'block', marginBottom: '4px' }}>
                  3. Tedarikçi Doğrulama Sistemi
                </strong>
                Platformdaki tüm üretici ve toptancıların vergi levhası, ticaret sicil kaydı ve açık üretim/depo adresi
                ekibimizce kontrol edilerek &ldquo;Doğrulanmış Tedarikçi&rdquo; rozeti verilir.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
