import React, { useState, useEffect, Suspense } from 'react';
import {
  Calendar,
  Clock,
  BookOpen,
  Users,
  UserCheck,
  UserX,
  FileText,
  Send,
  AlertCircle,
  ExternalLink,
  Plus,
  X,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  User,
  GraduationCap,
  RefreshCw,
  ArrowDownAZ,
  ListOrdered,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Period, Classroom, Student, Teacher, TeachingLog, AppConfig } from '../types';
import { SignaturePad } from './SignaturePad';
import { CameraCapture } from './CameraCapture';
import { appendTeachingLogToSheet, createNewSpreadsheet } from '../services/googleSheets';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const TeachingSummaryModal = lazyWithRetry(() =>
  import('./TeachingSummaryModal').then((m) => ({ default: m.TeachingSummaryModal }))
);
import {
  deduplicateTeachers,
  deduplicateStudents,
  sortClassroomStudents,
  StudentSortBy,
} from '../data/initialData';

interface TeacherLogFormProps {
  periods: Period[];
  subjects: string[];
  classrooms: Classroom[];
  students: Student[];
  teachers: Teacher[];
  config: AppConfig;
  onUpdateConfig: (newConfig: Partial<AppConfig>) => void;
  onSaveLog: (log: TeachingLog) => void;
  teacherName: string;
  onChangeTeacherName: (name: string) => void;
  googleUser: any;
  accessToken: string | null;
  onGoogleSignIn: () => Promise<void>;
  isSigningIn: boolean;
  onSyncStudentsFromAdmin?: () => Promise<{ success: boolean; count: number; message: string }>;
}

export const TeacherLogForm: React.FC<TeacherLogFormProps> = ({
  periods,
  subjects,
  classrooms,
  students,
  teachers,
  config,
  onUpdateConfig,
  onSaveLog,
  teacherName,
  onChangeTeacherName,
  googleUser,
  accessToken,
  onGoogleSignIn,
  isSigningIn,
  onSyncStudentsFromAdmin,
}) => {
  // Deduplicated teachers roster: prevents duplicates between homeroom and other teachers
  const dedupedTeachers = React.useMemo(() => deduplicateTeachers(teachers), [teachers]);

  // 1. Auto Date & Time
  const getTodayDateStr = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getCurrentTimeStr = () => {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  // Auto-detect current period
  const detectCurrentPeriodId = (): number => {
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    for (const p of periods) {
      const [sh, sm] = p.startTime.split(':').map(Number);
      const [eh, em] = p.endTime.split(':').map(Number);
      const startMin = sh * 60 + sm;
      const endMin = eh * 60 + em;

      if (currentMinutes >= startMin && currentMinutes <= endMin) {
        return p.id;
      }
    }
    return periods[0]?.id || 1;
  };

  const [date, setDate] = useState<string>(getTodayDateStr());
  const [time, setTime] = useState<string>(getCurrentTimeStr());
  const [periodId, setPeriodId] = useState<number>(detectCurrentPeriodId());

  // 2. สอนปกติ หรือ สอนแทน
  const [teachingType, setTeachingType] = useState<'normal' | 'substitute'>('normal');
  const [substituteForTeacherName, setSubstituteForTeacherName] = useState<string>('');

  const [selectedSubject, setSelectedSubject] = useState<string>(subjects[0] || 'ภาษาไทย');
  const [selectedClassroomId, setSelectedClassroomId] = useState<string>(classrooms[0]?.id || '');

  useEffect(() => {
    if (subjects.length > 0 && !subjects.includes(selectedSubject)) {
      setSelectedSubject(subjects[0]);
    }
  }, [subjects, selectedSubject]);
  
  // 3. หัวข้อเรื่องที่สอน (Topic)
  const [topic, setTopic] = useState<string>('');

  // 4. Attendance
  const [absentStudentIds, setAbsentStudentIds] = useState<string[]>([]);
  const [selectedAbsentPicker, setSelectedAbsentPicker] = useState<string>('');
  const [studentSortBy, setStudentSortBy] = useState<StudentSortBy>('code');
  const [showClassroomRoster, setShowClassroomRoster] = useState<boolean>(false);

  // 5. Media (บังคับ)
  const [signatureUrl, setSignatureUrl] = useState<string>('');
  const [photoUrl, setPhotoUrl] = useState<string>('');

  // Submission & Validation state
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [summaryModalOpen, setSummaryModalOpen] = useState<boolean>(false);
  const [completedLog, setCompletedLog] = useState<TeachingLog | null>(null);
  const [sheetSyncedStatus, setSheetSyncedStatus] = useState<boolean>(false);
  const [sheetErrorMessage, setSheetErrorMessage] = useState<string | undefined>(undefined);

  // Sync students from admin state
  const [isSyncingStudents, setIsSyncingStudents] = useState<boolean>(false);
  const [studentSyncSuccessMsg, setStudentSyncSuccessMsg] = useState<string | null>(null);

  const handleTriggerSyncStudents = async () => {
    setIsSyncingStudents(true);
    setStudentSyncSuccessMsg(null);
    try {
      if (onSyncStudentsFromAdmin) {
        const res = await onSyncStudentsFromAdmin();
        if (res.success) {
          setStudentSyncSuccessMsg(res.message);
          setTimeout(() => setStudentSyncSuccessMsg(null), 5000);
        } else {
          setStudentSyncSuccessMsg(res.message);
          setTimeout(() => setStudentSyncSuccessMsg(null), 5000);
        }
      } else {
        const res = await fetch('/api/admin-students');
        const data = await res.json();
        if (Array.isArray(data.students)) {
          setStudentSyncSuccessMsg(`ลิงก์ข้อมูลนักเรียนสำเร็จ ${data.students.length} คน จากแอดมิน (lukmarn.doloh@bangmaruad.ac.th)`);
          setTimeout(() => setStudentSyncSuccessMsg(null), 5000);
        }
      }
    } catch (err: any) {
      console.error('Failed to sync students from admin:', err);
      setStudentSyncSuccessMsg('เกิดข้อผิดพลาดในการดึงข้อมูลจากแอดมิน');
      setTimeout(() => setStudentSyncSuccessMsg(null), 5000);
    } finally {
      setIsSyncingStudents(false);
    }
  };

  // Update time periodically
  useEffect(() => {
    const interval = setInterval(() => {
      setTime(getCurrentTimeStr());
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // Filter & deduplicate students for the current classroom, then sort by user preference
  const currentClassStudents = React.useMemo(
    () => deduplicateStudents(students).filter((s) => s.classroomId === selectedClassroomId),
    [students, selectedClassroomId]
  );
  const sortedClassStudents = React.useMemo(
    () => sortClassroomStudents(currentClassStudents, studentSortBy),
    [currentClassStudents, studentSortBy]
  );
  const totalStudents = currentClassStudents.length;
  const presentStudents = Math.max(0, totalStudents - absentStudentIds.length);

  // Current Period object
  const currentPeriod = periods.find((p) => p.id === periodId) || periods[0];
  const currentClassroom = classrooms.find((c) => c.id === selectedClassroomId) || classrooms[0];

  // Add absent student
  const handleAddAbsent = (studentId: string) => {
    if (!studentId) return;
    if (!absentStudentIds.includes(studentId)) {
      setAbsentStudentIds([...absentStudentIds, studentId]);
    }
    setSelectedAbsentPicker('');
  };

  // Remove absent student
  const handleRemoveAbsent = (studentId: string) => {
    setAbsentStudentIds(absentStudentIds.filter((id) => id !== studentId));
  };

  // Reset absent students when changing classroom
  const handleClassroomChange = (cid: string) => {
    setSelectedClassroomId(cid);
    setAbsentStudentIds([]);
  };

  // Format Thai date for display
  const thaiDateDisplay = (() => {
    try {
      const [y, m, d] = date.split('-').map(Number);
      const thaiDate = new Date(y, m - 1, d);
      return thaiDate.toLocaleDateString('th-TH', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      return date;
    }
  })();

  // Handle Form Submit with Strict Validation
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing: string[] = [];

    if (!date) missing.push('วันที่สอน');
    if (!time) missing.push('เวลาบันทึก');
    if (!periodId) missing.push('คาบสอน');
    if (teachingType === 'substitute' && !substituteForTeacherName.trim()) {
      missing.push('ระบุชื่อครูที่สอนแทน');
    }
    if (!selectedSubject) missing.push('วิชาที่สอน');
    if (!selectedClassroomId) missing.push('ห้องเรียน/ชั้น');
    if (!teacherName.trim()) missing.push('ชื่อครูผู้สอน');
    if (!topic.trim()) missing.push('หัวข้อเรื่องที่สอน (Topic)');
    if (!photoUrl) missing.push('ภาพถ่ายบรรยากาศในห้องเรียน (ยืนยันสอนจริง)');
    if (!signatureUrl) missing.push('ลายเซ็นรับรองของครูผู้สอน');

    if (missing.length > 0) {
      setMissingFields(missing);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setMissingFields([]);
    setIsSubmitting(true);

    const absentStudentNames = absentStudentIds
      .map((id) => {
        const st = currentClassStudents.find((s) => s.id === id);
        return st ? `เลขที่ ${st.code}: ${st.name}` : '';
      })
      .filter(Boolean);

    const newLog: TeachingLog = {
      id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
      date,
      time,
      periodId: currentPeriod.id,
      periodName: currentPeriod.name,
      periodTime: currentPeriod.time,
      teachingType,
      substituteForTeacherName: teachingType === 'substitute' ? substituteForTeacherName.trim() : undefined,
      subject: selectedSubject,
      classroomId: selectedClassroomId,
      classroomName: currentClassroom?.name || '',
      teacherName: teacherName.trim(),
      teacherEmail: googleUser?.email || '',
      totalStudents,
      presentStudents,
      absentStudentIds,
      absentStudentNames,
      topic: topic.trim(),
      photoUrl,
      signatureUrl,
      syncedToGoogleSheets: false,
    };

    let sheetSynced = false;
    let sheetErrorMsg: string | undefined;

    // Sync strictly to central school Google Sheets (ครูทุกคนบันทึกลงชีตกลางนี้เท่านั้น)
    const centralSheetId = config.spreadsheetId;
    const userEmail = (googleUser?.email || '').toLowerCase().trim();
    const isAdmin = userEmail === 'lukmarn.doloh@bangmaruad.ac.th';

    if (accessToken) {
      try {
        let sheetId = centralSheetId;
        // Only admin can auto-create the central school sheet if not yet set
        if (!sheetId && isAdmin) {
          const newSheet = await createNewSpreadsheet(
            accessToken,
            `บันทึกการสอนคุณครู - ${config.schoolName}`,
            config.sheetName || 'บันทึกการสอน',
            classrooms.map((c) => c.name)
          );
          sheetId = newSheet.id;
          onUpdateConfig({
            spreadsheetId: newSheet.id,
            spreadsheetUrl: newSheet.url,
          });
        }

        if (sheetId) {
          await appendTeachingLogToSheet(accessToken, sheetId, newLog, config.sheetName || 'บันทึกการสอน');
          sheetSynced = true;
          newLog.syncedToGoogleSheets = true;
        } else {
          sheetErrorMsg = 'บันทึกในระบบเรียบร้อย (รอผู้ดูแลระบบกำหนด Google Sheet กลางของโรงเรียน)';
        }
      } catch (err: any) {
        console.error('Failed to append to central Google Sheets:', err);
        const errStr = String(err?.message || '');
        if (
          errStr.includes('403') ||
          errStr.toLowerCase().includes('permission') ||
          errStr.toLowerCase().includes('caller does not have permission')
        ) {
          sheetErrorMsg =
            'บันทึกในระบบโรงเรียนเรียบร้อยแล้ว (แอดมินมองเห็นข้อมูลทันที) แต่ Google Sheet แจ้งว่าแอดมินยังไม่ได้เปิดสิทธิ์แชร์ชีตเป็น "ผู้แก้ไข (Editor)" ให้กับคุณครูใน @bangmaruad.ac.th โดยแอดมินสามารถกดปุ่ม "ซิงค์ลง Google Sheet" ที่หน้าแดชบอร์ดเพื่อส่งข้อมูลเข้าชีตได้ทุกเมื่อ';
        } else {
          sheetErrorMsg = err?.message || 'ไม่สามารถส่งข้อมูลไปยัง Google Sheets กลางได้ในขณะนี้';
        }
      }
    }

    // Save locally
    onSaveLog(newLog);

    // Confetti effect (loaded lazily so startup stays fast)
    import('canvas-confetti')
      .then(({ default: confetti }) => {
        confetti({
          particleCount: 85,
          spread: 70,
          origin: { y: 0.6 },
        });
      })
      .catch(() => {});

    setIsSubmitting(false);
    setCompletedLog(newLog);
    setSheetSyncedStatus(sheetSynced);
    setSheetErrorMessage(sheetErrorMsg);
    setSummaryModalOpen(true);
  };

  const handleResetForNext = () => {
    setSummaryModalOpen(false);
    setCompletedLog(null);
    setTopic('');
    setAbsentStudentIds([]);
    setPhotoUrl('');
    setSignatureUrl('');
    setTime(getCurrentTimeStr());
    setTeachingType('normal');
    setSubstituteForTeacherName('');
    setMissingFields([]);
  };

  return (
    <div className="w-full max-w-xl mx-auto pb-24">
      {/* Top Banner / Welcome Card */}
      <div className="bg-gradient-to-br from-blue-900 via-indigo-900 to-slate-900 text-white p-5 rounded-3xl shadow-xl mb-4 relative overflow-hidden border border-blue-800/40">
        <div className="flex items-center justify-between mb-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-semibold text-blue-100">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
            <span>ครูผู้สอน: {teacherName}</span>
          </div>
          <span className="text-xs text-blue-200/90 font-medium">
            {config.currentSemester} / {config.academicYear}
          </span>
        </div>
        <h1 className="text-xl font-bold tracking-tight text-white mb-0.5">
          บันทึกการสอนรายคาบ
        </h1>
        <p className="text-xs text-blue-200/80">
          {config.schoolName} • {config.subDistrict}
        </p>

        {/* Google Sheet Sync Indicator */}
        <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                accessToken ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            ></span>
            <span className="text-white/90 text-[11px]">
              {accessToken ? 'เชื่อมต่อ Google Sheets พร้อมซิงค์ทันที' : 'โหมดบันทึกลงเครื่อง (ซิงค์ภายหลังได้)'}
            </span>
          </div>
          {config.spreadsheetUrl && (
            <a
              href={config.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-200 hover:text-white underline flex items-center gap-1 font-medium text-[11px]"
            >
              เปิดชีต <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {/* Missing Fields Error Alert */}
      {missingFields.length > 0 && (
        <div className="p-4 bg-rose-50 border-2 border-rose-300 text-rose-800 text-xs rounded-2xl mb-4 space-y-1.5 animate-shake shadow-sm">
          <div className="flex items-center gap-1.5 font-bold text-rose-700 text-sm">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>กรุณากรอกข้อมูลให้ครบทุกช่องก่อนบันทึก:</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px] font-semibold text-rose-700">
            {missingFields.map((field, idx) => (
              <li key={idx}>ยังไม่ได้ระบุ: {field}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Main Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Card 1: วันและเวลาที่สอน (Auto generated) */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span>วันเวลาที่สอน <span className="text-rose-500">*</span></span>
            </div>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold border border-blue-200">
              อัตโนมัติ
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                วันที่สอน <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:bg-white focus:border-blue-500 focus:outline-none transition"
                required
              />
              <p className="text-[10px] text-blue-600 mt-1 font-medium truncate">
                {thaiDateDisplay}
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                เวลาที่บันทึก <span className="text-rose-500">*</span>
              </label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:bg-white focus:border-blue-500 focus:outline-none transition"
                required
              />
              <p className="text-[10px] text-slate-400 mt-1">
                อิงตามเวลาจริงของเครื่อง
              </p>
            </div>
          </div>
        </div>

        {/* Card 2: รายละเอียดคาบสอน (8 คาบ) */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
              <Clock className="w-4 h-4 text-indigo-600" />
              <span>รายละเอียด คาบสอน <span className="text-rose-500">*</span></span>
            </div>
            <span className="text-[11px] text-slate-500">
              {currentPeriod.name} ({currentPeriod.time})
            </span>
          </div>

          {/* Quick Period Buttons Slider / Grid */}
          <div className="grid grid-cols-4 gap-2">
            {periods.map((p) => {
              const isSelected = p.id === periodId;
              return (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setPeriodId(p.id)}
                  className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl text-xs font-medium border transition active:scale-95 cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-200'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  <span className="font-bold text-[11px]">{p.name}</span>
                  <span
                    className={`text-[9px] mt-0.5 ${
                      isSelected ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    {p.time}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Card 3: ประเภทการสอน (สอนปกติ / สอนแทน) */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100 text-slate-800 font-bold text-sm">
            <GraduationCap className="w-4 h-4 text-emerald-600" />
            <span>ประเภทการสอน <span className="text-rose-500">*</span></span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setTeachingType('normal');
                setSubstituteForTeacherName('');
              }}
              className={`py-3 px-4 rounded-xl border font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer ${
                teachingType === 'normal'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-200'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <span>🟢 สอนปกติ</span>
            </button>

            <button
              type="button"
              onClick={() => setTeachingType('substitute')}
              className={`py-3 px-4 rounded-xl border font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer ${
                teachingType === 'substitute'
                  ? 'bg-amber-500 text-white border-amber-500 shadow-sm ring-2 ring-amber-200'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <span>🟡 สอนแทน</span>
            </button>
          </div>

          {teachingType === 'substitute' && (
            <div className="p-3.5 bg-gradient-to-br from-amber-50 to-orange-50 rounded-2xl border-2 border-amber-300 space-y-2.5 animate-fade-in shadow-sm">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-amber-950">
                  เลือกครูที่ท่านสอนแทน <span className="text-rose-500">*</span>
                </label>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-900 font-semibold">
                  อ้างอิงจากรายชื่อครูของโรงเรียน ({dedupedTeachers.length} ท่าน)
                </span>
              </div>

              {/* Select Dropdown referencing teachers list from admin (homeroom teachers first) */}
              <select
                value={substituteForTeacherName}
                onChange={(e) => setSubstituteForTeacherName(e.target.value)}
                className="w-full bg-white border border-amber-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer shadow-sm"
                required
              >
                <option value="">-- กรุณาเลือกครูที่ท่านสอนแทน --</option>
                {dedupedTeachers.some((t) => Boolean(t.homeroomClassroomId)) && (
                  <optgroup label="ครูประจำชั้น">
                    {dedupedTeachers
                      .filter((t) => Boolean(t.homeroomClassroomId))
                      .map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name}{t.homeroomClassName ? ` (${t.homeroomClassName})` : ''}
                        </option>
                      ))}
                  </optgroup>
                )}
                {dedupedTeachers.some((t) => !t.homeroomClassroomId) && (
                  <optgroup label="ครูทั่วไป">
                    {dedupedTeachers
                      .filter((t) => !t.homeroomClassroomId)
                      .map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>

              {/* Quick Select Teacher Pills (homeroom teachers first) */}
              {dedupedTeachers.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-amber-900 block">
                    หรือแตะเลือกคุณครูอย่างรวดเร็ว:
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-white/80 rounded-xl border border-amber-200">
                    {dedupedTeachers.map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => setSubstituteForTeacherName(t.name)}
                        className={`text-[11px] px-2.5 py-1 rounded-lg font-medium transition cursor-pointer border ${
                          substituteForTeacherName === t.name
                            ? 'bg-amber-500 text-white border-amber-600 shadow-sm font-bold'
                            : 'bg-white hover:bg-amber-100 text-slate-700 border-amber-200'
                        }`}
                      >
                        {t.name}{t.homeroomClassName ? ` (${t.homeroomClassName})` : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Card 4: วิชาที่สอน และ ห้องเรียน (ป.1/1 - ม.3/2) */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100 text-slate-800 font-bold text-sm">
            <BookOpen className="w-4 h-4 text-blue-600" />
            <span>วิชาที่สอน และ ห้องเรียน</span>
          </div>

          <div className="space-y-3">
            {/* Subject Dropdown (all 22 subjects) */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                วิชาที่สอน <span className="text-rose-500">*</span>
              </label>
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="w-full text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:bg-white focus:border-blue-500 focus:outline-none transition cursor-pointer"
                required
              >
                {subjects.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* Classroom Dropdown (ป.1/1 ถึง ม.3/2 รวม 18 ห้อง) */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  ห้องเรียน / ชั้น <span className="text-rose-500">*</span>
                </label>
                <select
                  value={selectedClassroomId}
                  onChange={(e) => handleClassroomChange(e.target.value)}
                  className="w-full text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:bg-white focus:border-blue-500 focus:outline-none transition cursor-pointer"
                  required
                >
                  {classrooms.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      ห้อง {cls.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Teacher Name (Thai language from Google Workspace) */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  ชื่อครูผู้สอน <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={teacherName}
                  onChange={(e) => onChangeTeacherName(e.target.value)}
                  placeholder="เช่น นายลุกมาน ดอเลาะ"
                  className="w-full text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:bg-white focus:border-blue-500 focus:outline-none transition"
                  required
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 5: เช็คชื่อการเข้าเรียนของนักเรียน */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 flex-wrap gap-2">
            <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
              <Users className="w-4 h-4 text-purple-600" />
              <span>การเข้าเรียนของนักเรียน (ห้อง {currentClassroom?.name})</span>
            </div>

            <button
              type="button"
              onClick={handleTriggerSyncStudents}
              disabled={isSyncingStudents}
              className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 border border-purple-200 transition active:scale-95 cursor-pointer disabled:opacity-50"
              title="ลิงก์ข้อมูลนักเรียนจากแอดมิน (lukmarn.doloh@bangmaruad.ac.th)"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncingStudents ? 'animate-spin' : ''}`} />
              <span>{isSyncingStudents ? 'กำลังดึงข้อมูล...' : 'ลิงก์ข้อมูลนักเรียนจากแอดมิน'}</span>
            </button>
          </div>

          {/* Admin Student Linking Status Banner */}
          <div className="p-2.5 bg-gradient-to-r from-purple-50/80 to-blue-50/80 border border-purple-100 rounded-xl flex items-center justify-between text-[11px] text-purple-900 flex-wrap gap-1">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
              <span>
                ข้อมูลนักเรียนเชื่อมโยงจากแอดมิน: <strong>นายลุกมาน ดอเลาะ</strong> (lukmarn.doloh@bangmaruad.ac.th)
              </span>
            </div>
            <span className="font-semibold text-purple-700 bg-white/80 px-2 py-0.5 rounded-md border border-purple-200/60">
              ห้อง {currentClassroom?.name}: {totalStudents} คน
            </span>
          </div>

          {studentSyncSuccessMsg && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center gap-1.5 animate-fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>{studentSyncSuccessMsg}</span>
            </div>
          )}

          {totalStudents === 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 space-y-1">
              <p className="font-bold flex items-center gap-1">
                <span>⚠️ ยังไม่พบรายชื่อนักเรียนในห้อง {currentClassroom?.name}</span>
              </p>
              <p className="text-[11px]">
                ท่านสามารถกดปุ่ม <strong>"ลิงก์ข้อมูลนักเรียนจากแอดมิน"</strong> ด้านบนเพื่อดึงข้อมูลที่แอดมิน (lukmarn.doloh@bangmaruad.ac.th) กำหนดไว้ได้ทันที
              </p>
            </div>
          )}

          {/* Attendance Stats Cards */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
              <span className="block text-[10px] text-slate-500 font-medium">ทั้งหมด</span>
              <span className="text-base font-bold text-slate-800">{totalStudents}</span>
              <span className="block text-[9px] text-slate-400">คน</span>
            </div>
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl">
              <span className="block text-[10px] text-emerald-700 font-medium flex items-center justify-center gap-0.5">
                <UserCheck className="w-3 h-3 text-emerald-600" /> มาเรียน
              </span>
              <span className="text-base font-bold text-emerald-700">{presentStudents}</span>
              <span className="block text-[9px] text-emerald-600">
                {totalStudents > 0 ? `${Math.round((presentStudents / totalStudents) * 100)}%` : '0%'}
              </span>
            </div>
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl">
              <span className="block text-[10px] text-rose-700 font-medium flex items-center justify-center gap-0.5">
                <UserX className="w-3 h-3 text-rose-600" /> ขาดเรียน
              </span>
              <span className="text-base font-bold text-rose-700">{absentStudentIds.length}</span>
              <span className="block text-[9px] text-rose-600">คน</span>
            </div>
          </div>

          {/* Sort Controls & Toggleable Classroom Roster */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setStudentSortBy('code')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                  studentSortBy === 'code'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5" />
                <span>เรียงตามลำดับที่</span>
              </button>
              <button
                type="button"
                onClick={() => setStudentSortBy('name')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                  studentSortBy === 'name'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                <ArrowDownAZ className="w-3.5 h-3.5" />
                <span>เรียงตามชื่อ (ก-ฮ)</span>
              </button>
            </div>

            {totalStudents > 0 && (
              <button
                type="button"
                onClick={() => setShowClassroomRoster((prev) => !prev)}
                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200/80 text-slate-700 rounded-xl text-[11px] font-bold flex items-center gap-1 border border-slate-200 transition cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-blue-600" />
                <span>{showClassroomRoster ? 'ซ่อนรายชื่อทั้งห้อง' : `แสดงรายชื่อทั้งห้อง (${totalStudents})`}</span>
                {showClassroomRoster ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          {showClassroomRoster && sortedClassStudents.length > 0 && (
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-600 px-1">
                <span className="font-bold">
                  รายชื่อนักเรียนห้อง {currentClassroom?.name} ({sortedClassStudents.length} คน)
                </span>
                <span className="text-[10px] text-slate-400">
                  แตะที่ชื่อเพื่อสลับ มาเรียน/ขาดเรียน
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-60 overflow-y-auto pr-0.5">
                {sortedClassStudents.map((student, idx) => {
                  const isAbsent = absentStudentIds.includes(student.id);
                  return (
                    <button
                      key={student.id}
                      type="button"
                      onClick={() =>
                        isAbsent ? handleRemoveAbsent(student.id) : handleAddAbsent(student.id)
                      }
                      className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between border text-xs transition cursor-pointer ${
                        isAbsent
                          ? 'bg-rose-50 border-rose-300 text-rose-800'
                          : 'bg-white border-slate-200 text-slate-800 hover:bg-blue-50/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-700 font-bold flex items-center justify-center text-[11px] flex-shrink-0">
                          {studentSortBy === 'name' ? idx + 1 : student.code}
                        </span>
                        <div className="min-w-0">
                          <span className="font-semibold block truncate">{student.name}</span>
                          {studentSortBy === 'name' && (
                            <span className="text-[10px] text-slate-400">เลขที่ {student.code}</span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex-shrink-0 ${
                          isAbsent ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {isAbsent ? 'ขาด' : 'มา'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Absent Students Dropdown Selector */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              เลือกนักเรียนที่ขาดเรียน หรือไม่เข้าห้องเรียน (Dropdown):
            </label>
            <select
              value={selectedAbsentPicker}
              onChange={(e) => handleAddAbsent(e.target.value)}
              className="w-full text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:bg-white focus:border-rose-400 focus:outline-none transition cursor-pointer"
            >
              <option value="">-- คลิกเลือกรายชื่อนักเรียนที่ขาดเรียน --</option>
              {sortedClassStudents
                .filter((s) => !absentStudentIds.includes(s.id))
                .map((student) => (
                  <option key={student.id} value={student.id}>
                    เลขที่ {student.code} : {student.name}
                  </option>
                ))}
            </select>
          </div>

          {/* Selected Absent Students Chips */}
          {absentStudentIds.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] text-rose-700 font-medium">
                <span>รายชื่อนักเรียนที่ขาด ({absentStudentIds.length} คน):</span>
                <button
                  type="button"
                  onClick={() => setAbsentStudentIds([])}
                  className="text-[10px] text-slate-500 hover:text-rose-600 underline cursor-pointer"
                >
                  ล้างรายการขาดทั้งหมด
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {absentStudentIds.map((id) => {
                  const student = currentClassStudents.find((s) => s.id === id);
                  if (!student) return null;
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 text-xs font-medium border border-rose-200"
                    >
                      <span>เลขที่ {student.code}: {student.name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAbsent(id)}
                        className="text-rose-500 hover:text-rose-800 hover:bg-rose-200 rounded p-0.5"
                        title="เอาออก (มาเรียน)"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-2.5 bg-emerald-50/60 rounded-xl border border-emerald-100 flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>มาเรียนครบทุกคน (ไม่มีนักเรียนขาดเรียนในคาบนี้)</span>
            </div>
          )}
        </div>

        {/* Card 6: หัวข้อเรื่องที่สอน (Topic) - Only Topic, Notes removed as requested */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-2">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100 text-slate-800 font-bold text-sm">
            <FileText className="w-4 h-4 text-amber-600" />
            <span>หัวข้อเรื่องที่สอน (Topic) <span className="text-rose-500">*</span></span>
          </div>

          <div>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="เช่น การบวกลบเศษส่วน, อาหารหลัก 5 หมู่, กฎเกณฑ์อัลกุรอาน"
              className="w-full text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-3 focus:bg-white focus:border-blue-500 focus:outline-none transition"
              required
            />
            <p className="text-[10px] text-slate-400 mt-1">
              ระบุหัวข้อเรื่องหรือบทเรียนที่ทำการจัดการเรียนรู้ในคาบนี้
            </p>
          </div>
        </div>

        {/* Card 7: ถ่ายรูปบรรยากาศในห้องเรียน (บังคับ) */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
          <CameraCapture
            photoUrl={photoUrl}
            onCapture={(url) => setPhotoUrl(url)}
            onRemove={() => setPhotoUrl('')}
            watermarkText={`${config.schoolName} ${currentPeriod.name} ${selectedSubject} (${currentClassroom?.name})`}
          />
        </div>

        {/* Card 8: ลายเซ็นคุณครูผู้สอน (บังคับ) */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
          <SignaturePad
            initialSignature={signatureUrl}
            onSave={(url) => setSignatureUrl(url)}
            onClear={() => setSignatureUrl('')}
          />
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 hover:from-blue-800 hover:to-indigo-900 text-white font-bold text-sm shadow-xl shadow-blue-600/25 flex items-center justify-center gap-2 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                <span>กำลังบันทึกข้อมูล...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>บันทึกการสอน</span>
              </>
            )}
          </button>
          <p className="text-center text-[11px] text-slate-400 mt-2">
            บันทึกครบทุกช่อง • แสดงผลสรุปที่สวยงามเพื่อตรวจสอบทันที
          </p>
        </div>
      </form>

      {/* Teaching Summary Inspection Modal */}
      {summaryModalOpen && (
        <Suspense fallback={null}>
          <TeachingSummaryModal
            isOpen={summaryModalOpen}
            log={completedLog}
            sheetSynced={sheetSyncedStatus}
            sheetError={sheetErrorMessage}
            config={config}
            onClose={() => setSummaryModalOpen(false)}
            onNewRecord={handleResetForNext}
          />
        </Suspense>
      )}
    </div>
  );
};
