import React from 'react';
import {
  CheckCircle2,
  Calendar,
  Clock,
  BookOpen,
  Users,
  Printer,
  ExternalLink,
  PlusCircle,
  X,
  School,
  AlertCircle,
  FileCheck2,
} from 'lucide-react';
import { TeachingLog, AppConfig } from '../types';
import { openPrinterSelectionPopup } from '../utils/printReport';

interface TeachingSummaryModalProps {
  isOpen: boolean;
  log: TeachingLog | null;
  sheetSynced: boolean;
  sheetError?: string;
  config: AppConfig;
  onClose: () => void;
  onNewRecord: () => void;
}

export const TeachingSummaryModal: React.FC<TeachingSummaryModalProps> = ({
  isOpen,
  log,
  sheetSynced,
  sheetError,
  config,
  onClose,
  onNewRecord,
}) => {
  if (!isOpen || !log) return null;

  const handlePrint = () => {
    openPrinterSelectionPopup({
      elementId: 'teaching-summary-printable',
      documentTitle: `รายงานการสอน_${log.subject}_${log.classroomName}_${log.date}`,
      orientation: 'portrait',
      marginMm: '8mm',
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in print:p-0 print:bg-white print:static">
      <div id="teaching-summary-printable" className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden border border-slate-200 my-auto print:border-none print:shadow-none print:max-w-none print:w-full print:rounded-none print:pt-[50pt]">
        {/* Printable Section Header - NO LOGO per user request */}
        <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-blue-950 text-white p-5 text-center relative print:bg-white print:text-black print:p-2 print:border-b-2 print:border-slate-800">
          {/* Prominent Close Button at Header */}
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 px-3 py-1.5 bg-white/15 hover:bg-white/25 rounded-xl text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer print:hidden"
            title="ปิดรายงานสรุป"
          >
            <X className="w-4 h-4" />
            <span>ปิดรายงานสรุป</span>
          </button>

          <h2 className="text-lg font-bold text-white tracking-tight print:text-slate-900 print:text-xl">
            {config.schoolName}
          </h2>
          <p className="text-xs text-blue-200 print:text-slate-700">
            {config.subDistrict}
          </p>
          <p className="text-xs font-bold text-amber-300 mt-1 print:text-slate-800">
            แบบรายงานสรุปการบันทึกการสอนรายคาบ (A4)
          </p>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-semibold mt-2 print:hidden">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>บันทึกข้อมูลการสอนเรียบร้อยแล้ว</span>
          </div>
        </div>

        {/* Modal Body / Summary Details Card - Adjusted for A4 Paper */}
        <div className="p-5 sm:p-6 space-y-4 max-h-[72vh] overflow-y-auto text-xs print:max-h-none print:overflow-visible print:p-4 print:space-y-3">
          {/* Database & Google Sheets Sync Status Alert (Hidden in Print) */}
          <div className="space-y-2 print:hidden">
            {/* 1. Firebase & Central Database Status (Always Saved) */}
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between text-emerald-800">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <div className="flex flex-col">
                  <span className="font-bold text-xs">
                    บันทึกลงฐานข้อมูล Firebase & ระบบส่วนกลางเรียบร้อยแล้ว
                  </span>
                  <span className="text-[11px] text-emerald-700">
                    ข้อมูลอัปเดตแบบ Real-time เข้าแดชบอร์ดและรายงานสรุปประจำวันของแอดมินทันที
                  </span>
                </div>
              </div>
            </div>

            {/* 2. Google Sheets Status */}
            <div
              className={`p-2.5 rounded-xl flex items-center justify-between border text-xs ${
                sheetSynced
                  ? 'bg-blue-50 border-blue-200 text-blue-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-2">
                {sheetSynced ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                )}
                <div>
                  <span className="font-semibold text-[11px]">
                    {sheetSynced
                      ? 'บันทึกลง Google Sheet กลางอัตโนมัติแล้ว'
                      : sheetError || 'Google Sheet: บันทึกเก็บไว้ใน Firebase แล้ว (แอดมินสามารถกดส่งออกเข้า Google Sheet ได้ทุกเมื่อ)'}
                  </span>
                </div>
              </div>
              {config.spreadsheetUrl && sheetSynced && (
                <a
                  href={config.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-700 hover:text-blue-900 underline font-bold flex items-center gap-1 flex-shrink-0 ml-2"
                >
                  เปิด Sheet <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          {/* Key Details Grid - A4 Optimized */}
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-2.5 print:bg-white print:border-slate-300 print:p-3">
            <div className="grid grid-cols-2 gap-3 pb-2 border-b border-slate-200 print:border-slate-300">
              <div>
                <span className="text-slate-500 font-medium block">วันที่และเวลาสอน:</span>
                <span className="font-bold text-slate-900 text-sm">
                  {log.date} ({log.time} น.)
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-medium block">คาบเรียน:</span>
                <span className="font-bold text-blue-700 print:text-black text-sm">
                  {log.periodName} ({log.periodTime})
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pb-2 border-b border-slate-200 print:border-slate-300">
              <div>
                <span className="text-slate-500 font-medium block">วิชาที่สอน:</span>
                <span className="font-bold text-slate-900 text-sm">{log.subject}</span>
              </div>
              <div>
                <span className="text-slate-500 font-medium block">ห้องเรียน/ชั้น:</span>
                <span className="font-bold text-blue-700 print:text-black text-sm">{log.classroomName}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pb-2 border-b border-slate-200 print:border-slate-300">
              <div>
                <span className="text-slate-500 font-medium block">ครูผู้สอน:</span>
                <span className="font-bold text-slate-900 text-sm">{log.teacherName}</span>
              </div>
              <div>
                <span className="text-slate-500 font-medium block">ประเภทการสอน:</span>
                <span
                  className={`inline-block font-bold px-2 py-0.5 rounded-full text-[11px] ${
                    log.teachingType === 'substitute'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {log.teachingType === 'substitute'
                    ? `สอนแทน ${log.substituteForTeacherName ? `(แทน ${log.substituteForTeacherName})` : ''}`
                    : 'สอนปกติ'}
                </span>
              </div>
            </div>

            <div>
              <span className="text-slate-500 font-medium block mb-1">หัวข้อเรื่องที่สอน (Topic):</span>
              <div className="p-2.5 bg-white rounded-xl border border-slate-200 text-slate-800 font-medium print:border-slate-300">
                {log.topic || '-'}
              </div>
            </div>
          </div>

          {/* Attendance Box */}
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-2 print:bg-white print:border-slate-300 print:p-3">
            <div className="flex justify-between font-bold text-xs">
              <span className="text-slate-800">นักเรียนทั้งหมด: {log.totalStudents} คน</span>
              <span className="text-emerald-700 print:text-black">มาเรียน: {log.presentStudents} คน</span>
              <span className="text-rose-700 print:text-black">ขาดเรียน: {log.absentStudentIds.length} คน</span>
            </div>

            {log.absentStudentNames.length > 0 ? (
              <div className="pt-2 border-t border-slate-200 print:border-slate-300">
                <span className="text-[11px] text-rose-700 print:text-black font-semibold block mb-1">
                  รายชื่อนักเรียนที่ขาดเรียน:
                </span>
                <div className="flex flex-wrap gap-1">
                  {log.absentStudentNames.map((name, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 bg-rose-100 text-rose-800 rounded-md text-[11px] print:bg-slate-100 print:text-black border print:border-slate-300"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-emerald-700 print:text-black pt-1 border-t border-slate-200 print:border-slate-300">
                ✓ นักเรียนเข้าเรียนครบทุกคนในคาบนี้
              </p>
            )}
          </div>

          {/* Photo & Signature Preview */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-700 block">
                ภาพถ่ายบรรยากาศห้องเรียน:
              </span>
              {log.photoUrl ? (
                <div className="rounded-xl overflow-hidden border border-slate-200 h-28 bg-slate-900 print:border-slate-400">
                  <img
                    src={log.photoUrl}
                    alt="บรรยากาศการสอน"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="h-28 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 text-[10px] print:border-slate-300">
                  ไม่มีรูปถ่าย
                </div>
              )}
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-700 block">
                ลายเซ็นครูผู้สอน:
              </span>
              {log.signatureUrl ? (
                <div className="rounded-xl border border-slate-200 h-28 bg-white p-2 flex items-center justify-center print:border-slate-400">
                  <img
                    src={log.signatureUrl}
                    alt="ลายเซ็น"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ) : (
                <div className="h-28 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 text-[10px] print:border-slate-300">
                  ไม่มีลายเซ็น
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer Controls with Explicit "ปิดรายงานสรุป" Button */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row gap-2 print:hidden">
          {/* SPECIAL REQUEST: ปุ่มปิดรายงานสรุป เพื่อกลับสู่หน้าหลัก */}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 px-4 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>ปิดรายงานสรุป</span>
          </button>

          <button
            type="button"
            onClick={onNewRecord}
            className="flex-1 py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/20 transition active:scale-95 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>บันทึกคาบต่อไป</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="py-3 px-4 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>พิมพ์รายงาน (A4)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
