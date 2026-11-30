import React, { useRef, useState, useEffect } from 'react';
import { Camera, RefreshCw, X, Image as ImageIcon, CheckCircle2, SwitchCamera } from 'lucide-react';
import {
  ensureCameraPermissionOnce,
  getRememberedCameraPermission,
  setRememberedCameraPermission,
  RememberedCameraState,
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
  const [isLiveOpen, setIsLiveOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraPermState, setCameraPermState] = useState<RememberedCameraState | null>(() =>
    getRememberedCameraPermission()
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Stop camera stream
  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    ensureCameraPermissionOnce().then((state) => {
      if (!cancelled) {
        setCameraPermState(state);
      }
    });
    return () => {
      cancelled = true;
      stopStream();
    };
  }, []);

  const startCamera = async () => {
    try {
      stopStream();
      setIsLiveOpen(true);
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: facingMode,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      setRememberedCameraPermission('granted');
      setCameraPermState('granted');
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err: any) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setRememberedCameraPermission('denied');
        setCameraPermState('denied');
      }
      console.warn('Cannot open live web camera, falling back to file picker:', err);
      setIsLiveOpen(false);
      // Trigger file input camera
      if (fileInputRef.current) {
        fileInputRef.current.click();
      }
    }
  };

  const toggleCameraFacing = async () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    try {
      stopStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode },
      });
      setRememberedCameraPermission('granted');
      setCameraPermState('granted');
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (e: any) {
      if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError') {
        setRememberedCameraPermission('denied');
        setCameraPermState('denied');
      }
      console.error(e);
    }
  };

  const stampWatermarkAndSave = (imageSource: HTMLImageElement | HTMLVideoElement, width: number, height: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(imageSource, 0, 0, width, height);

    // Add professional semi-transparent watermark badge at bottom
    const now = new Date();
    const dateStr = now.toLocaleDateString('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const timeStr = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const fullText = watermarkText ? `📷 บันทึกการสอนจริง: ${watermarkText} | ${dateStr} ${timeStr}` : `📷 ยืนยันการสอนจริง: ${dateStr} ${timeStr}`;

    const badgeHeight = Math.max(36, Math.floor(height * 0.08));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(0, height - badgeHeight, width, badgeHeight);

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.max(14, Math.floor(badgeHeight * 0.4))}px sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(fullText, 16, height - badgeHeight / 2);

    const stampedDataUrl = canvas.toDataURL('image/jpeg', 0.72);
    onCapture(stampedDataUrl);
  };

  const captureLivePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const maxDimension = 960;
    let width = video.videoWidth || 640;
    let height = video.videoHeight || 480;
    if (width > maxDimension || height > maxDimension) {
      if (width > height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }
    stampWatermarkAndSave(video, width, height);
    stopStream();
    setIsLiveOpen(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        // Resize if too large so document stays well under Firestore 1MB limit
        const maxDimension = 960;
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

  return (
    <div className="w-full flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs font-medium">
        <span className="flex items-center gap-1.5 text-slate-700">
          <Camera className="w-3.5 h-3.5 text-blue-600" />
          ภาพถ่ายบรรยากาศในห้องเรียน (ยืนยันสอนจริง)
        </span>
        {photoUrl ? (
          <span className="flex items-center gap-1 text-emerald-600 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" /> มีรูปถ่ายแล้ว
          </span>
        ) : cameraPermState === 'granted' ? (
          <span className="flex items-center gap-1 text-blue-600 font-semibold bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
            <CheckCircle2 className="w-3 h-3" /> จำสิทธิ์กล้องแล้ว
          </span>
        ) : null}
      </div>

      {/* Hidden file input for native camera */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />

      {photoUrl ? (
        <div className="relative rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-900 group">
          <img
            src={photoUrl}
            alt="บรรยากาศการสอน"
            className="w-full h-48 object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30 flex items-end justify-between p-3">
            <span className="text-xs text-white/90 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> รูปถ่ายยืนยันการสอน
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 bg-white/90 hover:bg-white text-slate-800 rounded-lg text-xs font-medium flex items-center gap-1 shadow-sm backdrop-blur-sm active:scale-95 transition"
              >
                <RefreshCw className="w-3 h-3 text-blue-600" /> ถ่ายใหม่
              </button>
              {onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  className="p-1.5 bg-rose-600/90 hover:bg-rose-700 text-white rounded-lg text-xs font-medium shadow-sm backdrop-blur-sm active:scale-95 transition"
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

          {/* Upload / In-app Live Camera Button */}
          <button
            type="button"
            onClick={startCamera}
            className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-200 hover:border-slate-300 bg-slate-50 hover:bg-slate-100 rounded-2xl text-slate-700 transition active:scale-98 group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-slate-200 flex items-center justify-center mb-1 group-hover:scale-110 transition">
              <ImageIcon className="w-5 h-5 text-slate-600" />
            </div>
            <span className="text-xs font-semibold">เปิดกล้องสด / อัลบั้ม</span>
            <span className="text-[10px] text-slate-500">เลือกจากเครื่อง</span>
          </button>
        </div>
      )}

      {/* Live camera stream modal */}
      {isLiveOpen && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col justify-between p-4">
          <div className="flex items-center justify-between text-white">
            <span className="text-sm font-medium">📷 ถ่ายรูปยืนยันบรรยากาศการสอน</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={toggleCameraFacing}
                className="p-2 bg-white/20 rounded-full hover:bg-white/30 text-white"
                title="สลับกล้องหน้า/หลัง"
              >
                <SwitchCamera className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  setIsLiveOpen(false);
                }}
                className="p-2 bg-white/20 rounded-full hover:bg-white/30 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="relative flex-1 flex items-center justify-center overflow-hidden my-4 rounded-2xl bg-slate-900">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover rounded-2xl"
            />
          </div>

          <div className="flex items-center justify-center pb-6">
            <button
              type="button"
              onClick={captureLivePhoto}
              className="w-18 h-18 rounded-full border-4 border-white bg-red-600 hover:bg-red-500 shadow-xl flex items-center justify-center active:scale-95 transition"
            >
              <div className="w-14 h-14 rounded-full bg-white/90"></div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
