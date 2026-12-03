import React, { useRef, useState, useEffect } from 'react';
import { Camera, RefreshCw, X, Image as ImageIcon, CheckCircle2, ShieldCheck } from 'lucide-react';
import {
  ensureCameraPermissionOnce,
  getRememberedCameraPermission,
  RememberedCameraState,
  getRememberedPhotoPermission,
  setRememberedPhotoPermission,
  RememberedPhotoState,
} from '../utils/cameraPermission';

interface CameraCaptureProps {
  onCapture: (photoDataUrl: string) => void;
  photoUrl?: string;
  onRemove?: () => void;
  watermarkText?: string;
}

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  onCapture,
  photoUrl,
  onRemove,
  watermarkText,
}) => {
  const [cameraPermState, setCameraPermState] = useState<RememberedCameraState | null>(() =>
    getRememberedCameraPermission()
  );
  const [photoPermState, setPhotoPermState] = useState<RememberedPhotoState | null>(() =>
    getRememberedPhotoPermission()
  );
  const [showAlbumPermissionModal, setShowAlbumPermissionModal] = useState(false);

  // fileInputRef: native camera capture; albumInputRef: saved photos / gallery picker
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const albumInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    ensureCameraPermissionOnce().then((state) => {
      if (!cancelled) {
        setCameraPermState(state);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const stampWatermarkAndSave = (imageSource: HTMLImageElement, width: number, height: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(imageSource, 0, 0, width, height);

    // Add crisp semi-transparent watermark badge at bottom
    const now = new Date();
    const dateStr = now.toLocaleDateString('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const timeStr = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const fullText = watermarkText
      ? `📷 บันทึกการสอนจริง: ${watermarkText} | ${dateStr} ${timeStr}`
      : `📷 ยืนยันการสอนจริง: ${dateStr} ${timeStr}`;

    const badgeHeight = Math.max(26, Math.floor(height * 0.09));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(0, height - badgeHeight, width, badgeHeight);

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.max(10, Math.floor(badgeHeight * 0.42))}px sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(fullText, 10, height - badgeHeight / 2);

    // Adaptive JPEG compression (keeps payload ~15-28 KB & safely under Google Sheets 50k cell limit)
    let stampedDataUrl = canvas.toDataURL('image/jpeg', 0.5);
    for (const quality of [0.42, 0.34, 0.28]) {
      if (stampedDataUrl.length <= 42000) break;
      stampedDataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    onCapture(stampedDataUrl);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, source: 'camera' | 'album') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (source === 'album' && photoPermState !== 'granted') {
      setRememberedPhotoPermission('granted');
      setPhotoPermState('granted');
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        // Compact 480px resize (~15-28KB) minimizes Firestore quota units and fits Google Sheet backup cells
        const maxDimension = 480;
        let width = img.width;
        let height = img.height;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        stampWatermarkAndSave(img, width, height);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleAlbumButtonClick = () => {
    if (photoPermState === 'granted') {
      albumInputRef.current?.click();
      return;
    }
    setShowAlbumPermissionModal(true);
  };

  const handleGrantPhotoPermissionAndOpenAlbum = () => {
    setRememberedPhotoPermission('granted');
    setPhotoPermState('granted');
    setShowAlbumPermissionModal(false);
    albumInputRef.current?.click();
  };

  const permissionStatusLabel = (() => {
    if (cameraPermState === 'granted' && photoPermState === 'granted') {
      return 'จำสิทธิ์กล้องและอัลบั้มแล้ว';
    }
    if (photoPermState === 'granted') {
      return 'จำสิทธิ์อัลบั้มแล้ว';
    }
    if (cameraPermState === 'granted') {
      return 'จำสิทธิ์กล้องแล้ว';
    }
    return null;
  })();

  return (
    <div className="w-full flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-xs font-medium">
        <span className="flex items-center gap-1.5 text-slate-700">
          <Camera className="w-3.5 h-3.5 text-blue-600" />
          ภาพถ่ายบรรยากาศในห้องเรียน (ยืนยันสอนจริง)
        </span>
        {photoUrl ? (
          <span className="flex items-center gap-1 text-emerald-600 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex-shrink-0">
            <CheckCircle2 className="w-3 h-3" /> มีรูปถ่ายแล้ว
          </span>
        ) : permissionStatusLabel ? (
          <span className="flex items-center gap-1 text-blue-600 font-semibold bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200 flex-shrink-0">
            <CheckCircle2 className="w-3 h-3" /> {permissionStatusLabel}
          </span>
        ) : null}
      </div>

      {/* Hidden file input for native camera */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => handleFileChange(e, 'camera')}
        className="hidden"
      />

      {/* Hidden file input for device photo album / gallery (no capture attribute) */}
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => handleFileChange(e, 'album')}
        className="hidden"
      />

      {photoUrl ? (
        <div className="relative rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-900 group">
          <img
            src={photoUrl}
            alt="บรรยากาศการสอน"
            className="w-full h-48 object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30 flex items-end justify-between p-3 gap-2">
            <span className="text-xs text-white/90 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> รูปถ่ายยืนยันการสอน
            </span>
            <div className="flex flex-wrap justify-end gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 bg-white/90 hover:bg-white text-slate-800 rounded-lg text-xs font-medium flex items-center gap-1 shadow-sm backdrop-blur-sm active:scale-95 transition cursor-pointer"
              >
                <RefreshCw className="w-3 h-3 text-blue-600" /> ถ่ายใหม่
              </button>
              <button
                type="button"
                onClick={handleAlbumButtonClick}
                className="px-2.5 py-1.5 bg-white/90 hover:bg-white text-slate-800 rounded-lg text-xs font-medium flex items-center gap-1 shadow-sm backdrop-blur-sm active:scale-95 transition cursor-pointer"
              >
                <ImageIcon className="w-3 h-3 text-indigo-600" /> เลือกจากอัลบั้ม
              </button>
              {onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  className="p-1.5 bg-rose-600/90 hover:bg-rose-700 text-white rounded-lg text-xs font-medium shadow-sm backdrop-blur-sm active:scale-95 transition cursor-pointer"
                  title="ลบรูป"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {/* Mobile Camera Direct Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-blue-200 hover:border-blue-400 bg-blue-50/50 hover:bg-blue-50 rounded-2xl text-blue-700 transition active:scale-98 group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center mb-1 group-hover:scale-110 transition">
              <Camera className="w-5 h-5 text-blue-600" />
            </div>
            <span className="text-xs font-semibold">เปิดกล้องมือถือ</span>
            <span className="text-[10px] text-slate-500">ถ่ายภาพห้องเรียนทันที</span>
          </button>

          {/* Device Photo Album Button (One-time remembered permission) */}
          <button
            type="button"
            onClick={handleAlbumButtonClick}
            className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-200 hover:border-indigo-300 bg-slate-50 hover:bg-indigo-50/50 rounded-2xl text-slate-700 transition active:scale-98 group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center mb-1 group-hover:scale-110 transition">
              <ImageIcon className="w-5 h-5 text-indigo-600" />
            </div>
            <span className="text-xs font-semibold">แนบไฟล์จากอัลบั้ม</span>
            <span className="text-[10px] text-slate-500">
              {photoPermState === 'granted' ? 'จำสิทธิ์แล้ว • เลือกรูปในเครื่อง' : 'เลือกรูปที่บันทึกในเครื่อง'}
            </span>
          </button>
        </div>
      )}

      {/* One-time Photo Album Access Confirmation Modal */}
      {showAlbumPermissionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-800">
                  อนุญาตเข้าถึงอัลบั้มรูปภาพในเครื่อง
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  ระบบขออนุญาตเข้าถึงรูปภาพที่บันทึกไว้ในเครื่องของคุณเพื่อนำมาแนบเป็นหลักฐานการสอน โดยจะจดจำสิทธิ์นี้ไว้ (ยืนยันเพียงครั้งเดียว)
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAlbumPermissionModal(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleGrantPhotoPermissionAndOpenAlbum}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>อนุญาตและเลือกรูป</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
