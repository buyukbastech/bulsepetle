import React, { useState } from 'react';
import {
  UserProfile,
  NotificationItem,
  ConversationThread,
  Product,
  BuyerRequest,
  Supplier,
} from '../types';
import { calculateLocationMatch, getRegionForProvince } from '../data/turkeyLocations';

interface ProfileDashboardModalProps {
  currentUser: UserProfile;
  onLogout: () => void;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  conversations: ConversationThread[];
  onSendMessageInThread: (conversationId: string, text: string) => void;
  products: Product[];
  onDeleteProduct: (productId: string) => void;
  requests: BuyerRequest[];
  suppliers: Supplier[];
  onOpenAddProduct: () => void;
  onOpenCreateRequest: () => void;
  onOpenRequestDetail: (req: BuyerRequest) => void;
  onOpenSupplierDetail: (sup: Supplier) => void;
  onClose: () => void;
}

export default function ProfileDashboardModal({
  currentUser,
  onLogout,
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  conversations,
  onSendMessageInThread,
  products,
  onDeleteProduct,
  requests,
  suppliers,
  onOpenAddProduct,
  onOpenCreateRequest,
  onOpenRequestDetail,
  onOpenSupplierDetail,
  onClose,
}: ProfileDashboardModalProps) {
  const isSupplier = currentUser.role === 'tedarikci';

  const [activeSection, setActiveSection] = useState<'overview' | 'messages' | 'notifications' | 'matches'>(
    'overview',
  );
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  // Filter notifications for current user
  const myNotifications = notifications.filter((n) =>
    isSupplier
      ? n.recipientRole === 'tedarikci' &&
        (n.recipientId === currentUser.id ||
          n.recipientId === currentUser.supplierId ||
          n.recipientName === currentUser.companyName)
      : n.recipientRole === 'alici' &&
        (n.recipientId === currentUser.id || n.recipientName === currentUser.companyName),
  );

  const unreadCount = myNotifications.filter((n) => !n.read).length;

  // Filter conversations for current user
  const myConversations = conversations.filter((c) =>
    isSupplier
      ? c.supplierId === currentUser.supplierId ||
        c.supplierId === currentUser.id ||
        c.supplierName === currentUser.companyName
      : c.buyerId === currentUser.id || c.buyerName === currentUser.companyName,
  );

  const activeConversation =
    myConversations.find((c) => c.id === selectedConvId) || myConversations[0] || null;

  // Supplier's own products (ONLY real products belonging to this supplier, no fake sample products)
  const mySupplierProducts = products.filter(
    (p) => p.supplierId === currentUser.supplierId || p.supplierName === currentUser.companyName,
  );

  // Buyer's own requests (ONLY requests created by this buyer!)
  const myBuyerRequests = requests.filter(
    (r) => r.buyerId === currentUser.id || r.buyerCompanyName === currentUser.companyName,
  );

  // Location & Region matched items for current user
  const matchedRequestsForSupplier = requests
    .map((req) => ({
      req,
      match: calculateLocationMatch(
        currentUser.city,
        currentUser.district,
        currentUser.category,
        req.city,
        req.district,
        req.category,
      ),
    }))
    .sort((a, b) => b.match.score - a.match.score);

  const matchedSuppliersForBuyer = suppliers
    .map((sup) => ({
      sup,
      match: calculateLocationMatch(
        currentUser.city,
        currentUser.district,
        currentUser.category,
        sup.city,
        sup.district,
        sup.category,
      ),
    }))
    .sort((a, b) => b.match.score - a.match.score);

  const handleReplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversation || !replyText.trim()) return;
    onSendMessageInThread(activeConversation.id, replyText.trim());
    setReplyText('');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: '940px' }} onClick={(e) => e.stopPropagation()}>
        {/* Header with Role Badge & Quick Profile Switcher for testing Buyer <-> Supplier */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            paddingBottom: '16px',
            borderBottom: '1px solid #E5E7EB',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '14px',
                background: isSupplier ? '#0F766E' : '#EA580C',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '18px',
              }}
            >
              {currentUser.companyName.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    background: isSupplier ? '#E6F2F0' : '#FFF1E7',
                    color: isSupplier ? '#0F766E' : '#EA580C',
                    fontSize: '11px',
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: '999px',
                    textTransform: 'uppercase',
                  }}
                >
                  {isSupplier ? 'SATICI (ÜRÜN TEDARİKÇİSİ) PANELİ' : 'KURUMSAL ALICI PANELİ'}
                </span>
                <span
                  style={{
                    background: '#F3F7F6',
                    color: '#0F3D3A',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '4px 10px',
                    borderRadius: '999px',
                  }}
                >
                  {getRegionForProvince(currentUser.city)} · {currentUser.city} / {currentUser.district}
                </span>
              </div>
              <h2 style={{ margin: '4px 0 0', fontSize: '21px', fontWeight: 800 }}>
                {currentUser.companyName}
              </h2>
              <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '2px' }}>
                Yetkili: {currentUser.contactName} · Açık Adres: {currentUser.fullAddress}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={onLogout}
              style={{
                padding: '8px 14px',
                borderRadius: '10px',
                border: '1px solid #D1D5DB',
                fontSize: '12px',
                fontWeight: 700,
                background: '#FFFFFF',
                color: '#374151',
                cursor: 'pointer',
              }}
            >
              Oturumu Kapat
            </button>

            <button
              type="button"
              onClick={onClose}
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
        </div>

        {/* Navigation Tabs (Different for Supplier vs Buyer) */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            marginTop: '16px',
            background: '#F3F7F6',
            padding: '6px',
            borderRadius: '14px',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveSection('overview')}
            style={{
              border: 0,
              borderRadius: '10px',
              padding: '10px 16px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              background: activeSection === 'overview' ? '#0F3D3A' : 'transparent',
              color: activeSection === 'overview' ? '#FFFFFF' : '#374151',
            }}
          >
            {isSupplier
              ? `Vitrin Ürünlerim (${mySupplierProducts.length})`
              : `Açtığım Talepler & Teklifler (${myBuyerRequests.length})`}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('matches')}
            style={{
              border: 0,
              borderRadius: '10px',
              padding: '10px 16px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              background: activeSection === 'matches' ? '#0F3D3A' : 'transparent',
              color: activeSection === 'matches' ? '#FFFFFF' : '#374151',
            }}
          >
            {isSupplier
              ? `Bölgemdeki Eşleşen Talepler (${matchedRequestsForSupplier.length})`
              : `Bölgemdeki Eşleşen Tedarikçiler (${matchedSuppliersForBuyer.length})`}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('messages')}
            style={{
              border: 0,
              borderRadius: '10px',
              padding: '10px 16px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              background: activeSection === 'messages' ? '#0F3D3A' : 'transparent',
              color: activeSection === 'messages' ? '#FFFFFF' : '#374151',
            }}
          >
            {isSupplier
              ? `Alıcı Soruları & Mesajlar (${myConversations.length})`
              : `Tedarikçi Yanıtları & Mesajlarım (${myConversations.length})`}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('notifications')}
            style={{
              border: 0,
              borderRadius: '10px',
              padding: '10px 16px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              background: activeSection === 'notifications' ? '#EA580C' : 'transparent',
              color: activeSection === 'notifications' ? '#FFFFFF' : '#374151',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            Bildirimlerim
            {unreadCount > 0 && (
              <span
                style={{
                  background: activeSection === 'notifications' ? '#FFFFFF' : '#EA580C',
                  color: activeSection === 'notifications' ? '#EA580C' : '#FFFFFF',
                  fontSize: '11px',
                  fontWeight: 800,
                  padding: '2px 7px',
                  borderRadius: '999px',
                }}
              >
                {unreadCount} Yeni
              </span>
            )}
          </button>
        </div>

        {/* SECTION 1: OVERVIEW (SUPPLIER PRODUCTS vs BUYER REQUESTS) */}
        {activeSection === 'overview' && (
          <div style={{ marginTop: '20px' }}>
            {isSupplier ? (
              <div>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    marginBottom: '14px',
                  }}
                >
                  <div>
                    <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
                      Firmanıza Ait Gerçek Vitrin Ürünleri
                    </h3>
                    <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#4B5563' }}>
                      Profilinizde yalnızca kendi yüklediğiniz ürünler gösterilir; örnek/demo ürün eklenmez.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenAddProduct}
                    style={{
                      background: '#0F766E',
                      color: '#FFFFFF',
                      border: 0,
                      borderRadius: '12px',
                      padding: '11px 18px',
                      fontSize: '13px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    + Yeni Ürün & Görsel Yükle
                  </button>
                </div>

                {mySupplierProducts.length === 0 ? (
                  <div
                    style={{
                      background: '#F3F7F6',
                      borderRadius: '18px',
                      padding: '32px 20px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#0F3D3A' }}>
                      Henüz vitrininize ürün eklemediniz.
                    </div>
                    <p style={{ fontSize: '13px', color: '#4B5563', margin: '6px 0 14px' }}>
                      Bilgisayarınızdan veya telefonunuzdan ürün fotoğraflarınızı yükleyerek ilk ürününüzü hemen
                      yayınlayın.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenAddProduct}
                      style={{
                        background: '#EA580C',
                        color: '#FFFFFF',
                        border: 0,
                        borderRadius: '10px',
                        padding: '11px 18px',
                        fontSize: '13px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      + İlk Ürünümü ve Fotoğrafını Yükle
                    </button>
                  </div>
                ) : (
                  <div className="form-grid-2">
                    {mySupplierProducts.map((p) => (
                      <div
                        key={p.id}
                        style={{
                          border: '1px solid #E5E7EB',
                          borderRadius: '16px',
                          padding: '14px',
                          display: 'flex',
                          gap: '14px',
                          alignItems: 'center',
                        }}
                      >
                        <img
                          src={p.imageUrl}
                          alt={p.title}
                          style={{
                            width: '76px',
                            height: '76px',
                            borderRadius: '12px',
                            objectFit: 'cover',
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '15px' }}>{p.title}</div>
                          <div style={{ fontSize: '13px', color: '#0F766E', fontWeight: 800, marginTop: '3px' }}>
                            {p.unitPrice} / {p.unit} · Min: {p.minOrder}
                          </div>
                          <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '3px' }}>
                            Sevk Konumu: {p.fullAddress || `${p.district} / ${p.city}`}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteProduct(p.id)}
                          style={{
                            background: '#FEE2E2',
                            color: '#DC2626',
                            border: 0,
                            borderRadius: '8px',
                            padding: '7px 10px',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          Sil
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    marginBottom: '14px',
                  }}
                >
                  <div>
                    <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
                      Alım Taleplerim & Gelen Tedarikçi Teklifleri
                    </h3>
                    <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#4B5563' }}>
                      Açtığınız taleplere tedarikçilerden gelen fiyat tekliflerini karşılaştırın.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenCreateRequest}
                    style={{
                      background: '#EA580C',
                      color: '#FFFFFF',
                      border: 0,
                      borderRadius: '12px',
                      padding: '11px 18px',
                      fontSize: '13px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    + Yeni Alım Talebi Oluştur
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {myBuyerRequests.map((req) => (
                    <div
                      key={req.id}
                      style={{
                        border: '1px solid #E5E7EB',
                        borderRadius: '16px',
                        padding: '16px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '16px' }}>{req.title}</div>
                        <div style={{ fontSize: '13px', color: '#4B5563', marginTop: '4px' }}>
                          Miktar: <strong>{req.quantity}</strong> · Teslimat Adresi:{' '}
                          {req.fullAddress || `${req.district} / ${req.city}`}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span
                          style={{
                            background: '#FFF1E7',
                            color: '#EA580C',
                            padding: '6px 12px',
                            borderRadius: '999px',
                            fontSize: '12px',
                            fontWeight: 800,
                          }}
                        >
                          {req.offers.length} Teklif Geldi
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenRequestDetail(req)}
                          style={{
                            background: '#0F3D3A',
                            color: '#FFFFFF',
                            border: 0,
                            borderRadius: '10px',
                            padding: '9px 14px',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Teklifleri İncele ›
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SECTION 2: REGIONAL & LOCATION MATCHING ENGINE */}
        {activeSection === 'matches' && (
          <div style={{ marginTop: '20px' }}>
            <div
              style={{
                background: '#E6F2F0',
                border: '1px solid #0F766E',
                borderRadius: '14px',
                padding: '12px 16px',
                marginBottom: '16px',
                fontSize: '13px',
                color: '#0F3D3A',
              }}
            >
              <strong>Akıllı Konum & Bölge Eşleştirme Motoru:</strong> Kayıtlı konumunuz (
              <strong>
                {currentUser.district} / {currentUser.city} — {getRegionForProvince(currentUser.city)}
              </strong>
              ) baz alınarak size en yakın {isSupplier ? 'alıcı talepleri' : 'ürün tedarikçileri'} eşleşme puanına göre
              sıralanmıştır.
            </div>

            {isSupplier ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {matchedRequestsForSupplier.map(({ req, match }) => (
                  <div
                    key={req.id}
                    style={{
                      border: match.level === 'exact' || match.level === 'city' ? '2px solid #0F766E' : '1px solid #E5E7EB',
                      borderRadius: '16px',
                      padding: '16px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            background: '#0F3D3A',
                            color: '#34D399',
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '3px 10px',
                            borderRadius: '999px',
                          }}
                        >
                          %{match.score} Eşleşme · {match.label}
                        </span>
                        <span style={{ fontSize: '12px', color: '#4B5563', fontWeight: 700 }}>
                          {req.buyerType}
                        </span>
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: 800, marginTop: '6px' }}>{req.title}</div>
                      <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '4px' }}>
                        Teslimat Adresi: <strong>{req.fullAddress || `${req.district} / ${req.city}`}</strong> · Miktar:{' '}
                        <strong>{req.quantity}</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenRequestDetail(req)}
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
                      Hemen Teklif Ver ›
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {matchedSuppliersForBuyer.map(({ sup, match }) => (
                  <div
                    key={sup.id}
                    style={{
                      border: match.level === 'exact' || match.level === 'city' ? '2px solid #0F766E' : '1px solid #E5E7EB',
                      borderRadius: '16px',
                      padding: '16px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            background: '#0F3D3A',
                            color: '#34D399',
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '3px 10px',
                            borderRadius: '999px',
                          }}
                        >
                          %{match.score} Eşleşme · {match.label}
                        </span>
                        {sup.verified && (
                          <span style={{ fontSize: '12px', color: '#0F766E', fontWeight: 700 }}>
                            ✓ Doğrulanmış Tedarikçi
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: 800, marginTop: '6px' }}>{sup.name}</div>
                      <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '4px' }}>
                        Konum & Adres: <strong>{sup.fullAddress}</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenSupplierDetail(sup)}
                      style={{
                        background: '#0F766E',
                        color: '#FFFFFF',
                        border: 0,
                        borderRadius: '10px',
                        padding: '10px 16px',
                        fontSize: '13px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Soru Sor / Vitrini Gör ›
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SECTION 3: TWO-WAY CONVERSATIONS & Q&A */}
        {activeSection === 'messages' && (
          <div style={{ marginTop: '20px' }}>
            {myConversations.length === 0 ? (
              <div
                style={{
                  background: '#F3F7F6',
                  borderRadius: '18px',
                  padding: '32px 20px',
                  textAlign: 'center',
                  color: '#4B5563',
                }}
              >
                Henüz mesaj veya soru-cevap konuşmanız bulunmuyor.
              </div>
            ) : (
              <div className="form-grid-2" style={{ gridTemplateColumns: '1fr 1.6fr', alignItems: 'start' }}>
                {/* Conversation List */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {myConversations.map((conv) => {
                    const isSelected = activeConversation?.id === conv.id;
                    return (
                      <div
                        key={conv.id}
                        onClick={() => setSelectedConvId(conv.id)}
                        style={{
                          border: isSelected ? '2px solid #0F766E' : '1px solid #E5E7EB',
                          background: isSelected ? '#E6F2F0' : '#FFFFFF',
                          borderRadius: '14px',
                          padding: '12px 14px',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F766E' }}>
                          {isSupplier ? `Alıcı: ${conv.buyerName}` : `Tedarikçi: ${conv.supplierName}`}
                        </div>
                        <div style={{ fontSize: '11px', color: '#4B5563', marginTop: '2px' }}>
                          {isSupplier
                            ? `${conv.buyerDistrict} / ${conv.buyerCity}`
                            : `${conv.supplierDistrict} / ${conv.supplierCity}`}
                        </div>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#111827', marginTop: '4px' }}>
                          {conv.subject}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Active Conversation Messages & Reply Box */}
                {activeConversation && (
                  <div
                    style={{
                      border: '1px solid #E5E7EB',
                      borderRadius: '16px',
                      padding: '16px',
                      background: '#F9FAFB',
                    }}
                  >
                    <div
                      style={{
                        borderBottom: '1px solid #E5E7EB',
                        paddingBottom: '10px',
                        marginBottom: '12px',
                      }}
                    >
                      <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F3D3A' }}>
                        {activeConversation.subject}
                      </div>
                      <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '2px' }}>
                        Alıcı: <strong>{activeConversation.buyerName}</strong> ({activeConversation.buyerDistrict}/
                        {activeConversation.buyerCity}) ↔ Tedarikçi:{' '}
                        <strong>{activeConversation.supplierName}</strong> ({activeConversation.supplierDistrict}/
                        {activeConversation.supplierCity})
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                        maxHeight: '260px',
                        overflowY: 'auto',
                        paddingRight: '4px',
                      }}
                    >
                      {activeConversation.messages.map((m) => {
                        const isMine = m.senderRole === currentUser.role;
                        return (
                          <div
                            key={m.id}
                            style={{
                              alignSelf: isMine ? 'flex-end' : 'flex-start',
                              maxWidth: '85%',
                              background: isMine ? '#0F3D3A' : '#FFFFFF',
                              color: isMine ? '#FFFFFF' : '#111827',
                              border: isMine ? '0' : '1px solid #E5E7EB',
                              borderRadius: '14px',
                              padding: '10px 14px',
                            }}
                          >
                            <div
                              style={{
                                fontSize: '11px',
                                fontWeight: 800,
                                color: isMine ? '#FDBA74' : '#0F766E',
                                marginBottom: '4px',
                              }}
                            >
                              {m.senderName} ({m.senderRole === 'alici' ? 'Alıcı' : 'Tedarikçi'}) · {m.createdAt}
                            </div>
                            <div style={{ fontSize: '13px', lineHeight: 1.5 }}>{m.text}</div>
                          </div>
                        );
                      })}
                    </div>

                    <form onSubmit={handleReplySubmit} style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
                      <input
                        type="text"
                        required
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={
                          isSupplier
                            ? 'Alıcının sorusuna cevabınızı yazın (Alıcıya anında bildirim gider)...'
                            : 'Tedarikçiye mesajınızı veya sorunuzu yazın (Tedarikçiye anında bildirim gider)...'
                        }
                        style={{
                          flex: 1,
                          padding: '11px 14px',
                          borderRadius: '10px',
                          border: '1px solid #D1D5DB',
                          fontSize: '13px',
                          background: '#FFFFFF',
                        }}
                      />
                      <button
                        type="submit"
                        style={{
                          background: isSupplier ? '#0F766E' : '#EA580C',
                          color: '#FFFFFF',
                          border: 0,
                          borderRadius: '10px',
                          padding: '11px 18px',
                          fontSize: '13px',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {isSupplier ? 'Alıcıya Cevap Gönder' : 'Mesaj Gönder'}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* SECTION 4: NOTIFICATIONS CENTER */}
        {activeSection === 'notifications' && (
          <div style={{ marginTop: '20px' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '12px',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
                {isSupplier ? 'Satıcı Bildirim Merkezi' : 'Alıcı Bildirim Merkezi'} ({myNotifications.length})
              </h3>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllNotificationsRead}
                  style={{
                    background: '#F3F7F6',
                    color: '#0F3D3A',
                    border: '1px solid #D1D5DB',
                    borderRadius: '8px',
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Tümünü Okundu İşaretle
                </button>
              )}
            </div>

            {myNotifications.length === 0 ? (
              <div
                style={{
                  background: '#F3F7F6',
                  borderRadius: '16px',
                  padding: '28px',
                  textAlign: 'center',
                  color: '#4B5563',
                }}
              >
                Henüz bildiriminiz bulunmuyor.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {myNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    onClick={() => {
                      onMarkNotificationRead(notif.id);
                      if (notif.conversationId) {
                        setSelectedConvId(notif.conversationId);
                        setActiveSection('messages');
                      }
                    }}
                    style={{
                      border: notif.read ? '1px solid #E5E7EB' : '2px solid #EA580C',
                      background: notif.read ? '#FFFFFF' : '#FFF1E7',
                      borderRadius: '14px',
                      padding: '14px 16px',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {!notif.read && (
                          <span
                            style={{
                              width: '8px',
                              height: '8px',
                              borderRadius: '50%',
                              background: '#EA580C',
                            }}
                          />
                        )}
                        <strong style={{ fontSize: '14px', color: '#111827' }}>{notif.title}</strong>
                        <span style={{ fontSize: '11px', color: '#6B7280' }}>{notif.createdAt}</span>
                      </div>
                      <div style={{ fontSize: '13px', color: '#374151', marginTop: '4px' }}>{notif.body}</div>
                    </div>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 800,
                        color: '#0F766E',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Konuşmayı Aç ›
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
