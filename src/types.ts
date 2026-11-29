export type CategoryId =
  | 'tumu'
  | 'gida-icecek'
  | 'kafe-restoran'
  | 'ambalaj'
  | 'temizlik'
  | 'tekstil'
  | 'kozmetik'
  | 'kirtasiye'
  | 'hirdavat'
  | 'elektrik'
  | 'ev-mutfak'
  | 'ofis';

export interface Category {
  id: CategoryId;
  label: string;
  svgPath: string;
}

export interface Product {
  id: string;
  title: string;
  category: CategoryId;
  supplierId: string;
  supplierName: string;
  city: string;
  district: string;
  fullAddress?: string;
  minOrder: string;
  unitPrice: string;
  unit: string;
  deliveryDays: number;
  badge?: string;
  description: string;
  tags: string[];
  inStock: boolean;
  imageUrl: string;
  galleryUrls?: string[];
  isUserCreated?: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  initials: string;
  category: CategoryId;
  city: string;
  district: string;
  fullAddress: string;
  rating: number;
  reviewCount: number;
  verified: boolean;
  responseTime: string;
  deliveryDays: string;
  minOrderAmount: string;
  description: string;
  specialties: string[];
  completedDeals: number;
  phone: string;
  email?: string;
  taxInfo?: string;
  distanceKm?: number;
  sampleImages: { title: string; price: string; imageUrl: string }[];
  isUserCreated?: boolean;
}

export interface Offer {
  id: string;
  requestId: string;
  supplierId: string;
  supplierName: string;
  supplierInitials: string;
  rating: number;
  deliveryDays: number;
  totalPrice: string;
  unitPrice: string;
  note: string;
  badge?: string;
  isBestOffer?: boolean;
  createdAt: string;
}

export interface BuyerRequest {
  id: string;
  title: string;
  category: CategoryId;
  buyerId?: string;
  buyerCompanyName?: string;
  city: string;
  district: string;
  fullAddress?: string;
  quantity: string;
  targetDeliveryDays: number;
  buyerType: string;
  description: string;
  budgetRange?: string;
  createdAt: string;
  status: 'Acik' | 'Teklif Toplandı' | 'Anlaşıldı';
  offers: Offer[];
  isUserCreated?: boolean;
}

export type ApplicationRole = 'alici' | 'tedarikci';
export type ApplicationStatus = 'Beklemede' | 'İnceleniyor' | 'Onaylandı';

export interface PreApplication {
  id: string;
  referenceCode: string;
  role: ApplicationRole;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  city: string;
  district: string;
  fullAddress: string;
  category: CategoryId;
  businessOrSupplierType: string;
  taxInfo?: string;
  monthlyVolume: string;
  notes: string;
  status: ApplicationStatus;
  createdAt: string;
  syncedToSupabase?: boolean;
}

export interface UserProfile {
  id: string;
  role: ApplicationRole;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  city: string;
  district: string;
  fullAddress: string;
  category: CategoryId;
  businessOrSupplierType: string;
  taxInfo?: string;
  supplierId?: string; // Links supplier profile to their Supplier showcase card
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: ApplicationRole;
  text: string;
  createdAt: string;
}

export interface ConversationThread {
  id: string;
  buyerId: string;
  buyerName: string;
  buyerCity: string;
  buyerDistrict: string;
  supplierId: string;
  supplierName: string;
  supplierCity: string;
  supplierDistrict: string;
  subject: string;
  relatedProductId?: string;
  relatedRequestId?: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface NotificationItem {
  id: string;
  recipientRole: ApplicationRole;
  recipientId: string; // matches UserProfile.id or supplierId or buyerId
  recipientName: string;
  title: string;
  body: string;
  type: 'question' | 'reply' | 'offer' | 'match';
  conversationId?: string;
  requestId?: string;
  read: boolean;
  createdAt: string;
}
