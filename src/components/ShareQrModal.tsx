import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, X, Copy, Check, Download, ExternalLink, School } from 'lucide-react';
import schoolLogo from '../assets/school_logo.png';

interface ShareQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  schoolName: string;
}

export const APP_TARGET_URL = 'https://ai.studio/apps/7b62faff-8f44-41f1-9153-34b26fd75ff5';

export const ShareQrModal: React.FC<ShareQrModalProps> = ({
  isOpen,
  onClose,
  schoolName,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const generateQr = async () => {
      try {
        const url = await QRCode.toDataURL(APP_TARGET_URL, {
          width: 320,
          margin: 2,
          color: {
            dark: '#1e3a8a',
            light: '#ffffff',
          },
        });
        setQrDataUrl(url);
      } catch (err) {
        console.error('Failed to generate QR Code:', err);
      }
    };
    generateQr();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopy = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(APP_TARGET_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `QRCode_BMRClasslogs_${schoolName}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl text-center space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-800">
              QR Code เข้าใช้งานระบบบันทึกการสอน
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* School badge */}
        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-700">
          <div className="w-6 h-6 rounded-full overflow-hidden border border-slate-200">
            <img
              src={schoolLogo}
              alt="Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <span>{schoolName}</span>
        </div>

        {/* QR Code Container */}
        <div className="p-3 bg-gradient-to-b from-blue-50/50 to-slate-50 border-2 border-dashed border-blue-200 rounded-2xl flex flex-col items-center justify-center">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="QR Code สำหรับเข้าใช้งาน"
              className="w-56 h-56 rounded-xl shadow-xs"
            />
          ) : (
            <div className="w-56 h-56 flex items-center justify-center text-slate-400 text-xs">
              กำลังสร้าง QR Code...
            </div>
          )}
          <span className="text-[10px] text-blue-800 font-semibold mt-2">
            สแกนเพื่อเปิดแอปพลิเคชันบนสมาร์ทโฟน
          </span>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          ใช้กล้องสมาร์ทโฟนหรือ LINE สแกน QR Code นี้ เพื่อเปิดใช้งานบนโทรศัพท์มือถือ หรือแชร์ให้คุณครูท่านอื่น
        </p>

        {/* URL Box & Copy */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs">
            <span className="flex-1 truncate text-left text-blue-900 font-mono text-[11px] font-semibold">
              {APP_TARGET_URL}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold flex items-center gap-1 transition active:scale-95 cursor-pointer flex-shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>คัดลอกแล้ว</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>คัดลอกลิงก์</span>
                </>
              )}
            </button>
          </div>

          {/* Action buttons */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleDownloadQr}
              className="flex-1 py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>บันทึกรูป QR Code</span>
            </button>

            <a
              href={APP_TARGET_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 transition active:scale-95"
            >
              <span>เปิดลิงก์</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
