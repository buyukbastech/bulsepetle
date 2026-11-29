import React, { useRef, useState } from 'react';

interface ImageUploaderProps {
  images: string[];
  onChange: (newImages: string[]) => void;
}

export default function ImageUploader({ images, onChange }: ImageUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = Math.max(0, 4 - images.length);
    if (remainingSlots === 0) return;
    setIsProcessing(true);

    const processed: string[] = [];
    try {
      for (let i = 0; i < Math.min(files.length, remainingSlots); i++) {
        const file = files[i];
        if (!file.type.startsWith('image/')) continue;

        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onerror = () => resolve('');
          reader.onload = (ev) => {
            const img = new Image();
            img.onload = () => {
              const canvas = document.createElement('canvas');
              const maxDim = 800;
              let w = img.width;
              let h = img.height;
              if (w > maxDim || h > maxDim) {
                if (w > h) {
                  h = Math.round((h * maxDim) / w);
                  w = maxDim;
                } else {
                  w = Math.round((w * maxDim) / h);
                  h = maxDim;
                }
              }
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              if (!ctx) return resolve('');
              ctx.drawImage(img, 0, 0, w, h);
              resolve(canvas.toDataURL('image/jpeg', 0.82));
            };
            img.onerror = () => resolve('');
            img.src = String(ev.target?.result || '');
          };
          reader.readAsDataURL(file);
        });

        if (dataUrl) processed.push(dataUrl);
      }
    } finally {
      setIsProcessing(false);
    }

    onChange([...images, ...processed].slice(0, 4));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAddUrl = () => {
    if (!urlInput.trim()) return;
    if (images.length >= 4) return;
    try {
      const parsed = new URL(urlInput.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
    } catch {
      return;
    }
    onChange([...images, urlInput.trim()]);
    setUrlInput('');
  };

  const handleRemoveImage = (idx: number) => {
    onChange(images.filter((_, i) => i !== idx));
  };

  return (
    <div style={{ display: 'grid', gap: '10px' }}>
      <div
        onClick={() => images.length < 4 && !isProcessing && fileInputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!isProcessing) handleFilesSelected(e.dataTransfer.files);
        }}
        style={{
          border: '2px dashed #0F766E',
          background: '#F3F7F6',
          borderRadius: '14px',
          padding: '18px',
          textAlign: 'center',
          cursor: 'pointer',
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          disabled={images.length >= 4 || isProcessing}
          onChange={(e) => handleFilesSelected(e.target.files)}
          style={{ display: 'none' }}
        />
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#0F766E"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ margin: '0 auto 6px', display: 'block' }}
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
        <div style={{ fontSize: '14px', fontWeight: 700, color: '#0F3D3A' }}>
          {isProcessing ? 'Görseller İşleniyor...' : 'Bilgisayar / Telefondan Ürün Görseli Yükle'}
        </div>
        <div style={{ fontSize: '12px', color: '#4B5563', marginTop: '3px' }}>
          Tıklayın veya fotoğrafları buraya sürükleyin (JPG, PNG, WEBP · Maks 4 fotoğraf)
        </div>
      </div>

      {/* Optional direct image URL input */}
      <div style={{ display: 'flex', gap: '8px' }}>
        <input
          type="url"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="Veya görsel bağlantısı (URL) yapıştırın..."
          style={{
            flex: 1,
            padding: '9px 12px',
            borderRadius: '10px',
            border: '1px solid #D1D5DB',
            fontSize: '13px',
          }}
        />
        <button
          type="button"
          onClick={handleAddUrl}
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
          Görsel Ekle
        </button>
      </div>

      {/* Uploaded image thumbnails */}
      {images.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '4px' }}>
          {images.map((src, idx) => (
            <div
              key={idx}
              style={{
                position: 'relative',
                width: '84px',
                height: '84px',
                borderRadius: '12px',
                overflow: 'hidden',
                border: idx === 0 ? '2px solid #EA580C' : '1px solid #D1D5DB',
              }}
            >
              <img
                src={src}
                alt={`Ürün görseli ${idx + 1}`}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
              {idx === 0 && (
                <span
                  style={{
                    position: 'absolute',
                    bottom: '3px',
                    left: '3px',
                    background: '#EA580C',
                    color: '#FFFFFF',
                    fontSize: '9px',
                    fontWeight: 800,
                    padding: '1px 5px',
                    borderRadius: '4px',
                  }}
                >
                  Kapak
                </span>
              )}
              <button
                type="button"
                onClick={() => handleRemoveImage(idx)}
                style={{
                  position: 'absolute',
                  top: '3px',
                  right: '3px',
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  background: 'rgba(17,24,39,0.8)',
                  color: '#FFFFFF',
                  border: 0,
                  fontSize: '11px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
