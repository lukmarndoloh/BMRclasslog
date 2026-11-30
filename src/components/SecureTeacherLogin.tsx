import React from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  School,
  CalendarCheck,
  Camera,
  PenTool,
  FileSpreadsheet,
  QrCode,
  Sparkles,
} from 'lucide-react';
import { GoogleAuthButton } from './GoogleAuthButton';
import { ALLOWED_DOMAIN } from '../services/firebase';
import schoolLogo from '../assets/school_logo.jpg';

interface SecureTeacherLoginProps {
  onSignIn: () => Promise<void>;
  isLoading: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  schoolName: string;
  subDistrict: string;
  developerName: string;
  onOpenQrModal?: () => void;
}

export const SecureTeacherLogin: React.FC<SecureTeacherLoginProps> = ({
  onSignIn,
  isLoading,
  errorMessage,
  onClearError,
  schoolName,
  subDistrict,
  developerName,
  onOpenQrModal,
}) => {
  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-950 via-indigo-950 to-slate-900 text-slate-100 flex flex-col justify-between p-4 sm:p-6 relative overflow-hidden">
      {/* Background glow effects */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[500px] h-[500px] bg-blue-600/15 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-0 right-0 w-80 h-80 bg-purple-600/10 rounded-full blur-3xl pointer-events-none"></div>

      {/* Top Bar with School Jurisdiction */}
      <div className="w-full max-w-md mx-auto pt-4 text-center z-10 space-y-1">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs font-semibold text-blue-200 shadow-sm">
          <School className="w-3.5 h-3.5 text-amber-300" />
          <span>{subDistrict}</span>
        </div>
      </div>

      {/* Main Login Card */}
      <div className="w-full max-w-md mx-auto my-auto z-10 py-4">
        <div className="bg-white/95 backdrop-blur-xl text-slate-900 rounded-3xl p-6 sm:p-8 shadow-2xl border border-white/60 space-y-5">
          {/* Official School Logo */}
          <div className="text-center space-y-3">
            <div className="relative inline-block">
              <div className="w-24 h-24 mx-auto rounded-full bg-white p-1.5 shadow-xl shadow-blue-500/20 border-2 border-amber-300/60 ring-4 ring-blue-100 overflow-hidden">
                <img
                  src={schoolLogo}
                  alt="ตราสัญลักษณ์โรงเรียนบ้านบางมะรวด"
                  className="w-full h-full object-contain rounded-full"
                />
              </div>
            </div>

            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-blue-950">
                {schoolName}
              </h1>
              <p className="text-xs font-bold text-blue-700 mt-0.5">
                {subDistrict}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 font-medium">
                ระบบบันทึกการสอนของคุณครู (Teacher Class Logs)
              </p>
            </div>
          </div>

          {/* Security Notice / Domain Restriction Banner */}
          <div className="p-3.5 rounded-2xl bg-blue-50/80 border border-blue-200/80 text-xs space-y-1">
            <div className="flex items-center gap-1.5 text-blue-950 font-bold">
              <ShieldCheck className="w-4 h-4 text-blue-600 flex-shrink-0" />
              <span>ความปลอดภัยของข้อมูลสถานศึกษา</span>
            </div>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              กรุณาเข้าสู่ระบบด้วยบัญชี Google Workspace ของโรงเรียนโดเมน{' '}
              <span className="font-bold text-blue-700 bg-blue-100 px-1 py-0.5 rounded">
                @{ALLOWED_DOMAIN}
              </span>
            </p>
          </div>

          {/* Error Message if non-school email tried to login */}
          {errorMessage && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-rose-700">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>การเข้าสู่ระบบถูกปฏิเสธ</span>
              </div>
              <p className="text-[11px] leading-relaxed">{errorMessage}</p>
              <button
                type="button"
                onClick={onClearError}
                className="text-[10px] text-rose-600 underline font-semibold mt-1"
              >
                ลองใหม่อีกครั้ง
              </button>
            </div>
          )}

          {/* Google Sign In Action */}
          <div className="space-y-2.5 pt-1">
            <GoogleAuthButton
              onClick={onSignIn}
              isLoading={isLoading}
              text={`เข้าสู่ระบบด้วยบัญชี @${ALLOWED_DOMAIN}`}
            />
            <p className="text-center text-[10px] text-slate-500 leading-relaxed">
              เมื่ออนุญาตเข้าใช้แอปและกล้องในครั้งแรก ระบบจะจดจำสิทธิ์ไว้ให้อัตโนมัติในการเปิดใช้งานครั้งถัดไป
            </p>
          </div>

          {/* QR Code Share Quick Trigger */}
          {onOpenQrModal && (
            <div className="pt-2 border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={onOpenQrModal}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl transition cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>แสดง QR Code สำหรับสแกนเข้าใช้งานบนมือถือ</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Footer with Developer Credit */}
      <div className="w-full max-w-md mx-auto text-center pb-3 text-xs text-blue-200/80 z-10 space-y-1">
        <p className="font-semibold text-blue-100">
          ผู้พัฒนาระบบ: {developerName}
        </p>
        <p className="text-[11px] text-slate-400">
          © {schoolName} • {subDistrict}
        </p>
      </div>
    </div>
  );
};
