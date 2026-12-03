import React, { useState, useRef } from 'react';
import {
  Calendar,
  Clock,
  BookOpen,
  Users,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Search,
  Eye,
  RefreshCw,
  X,
  FileSpreadsheet,
  WifiOff,
  Wifi,
  CloudUpload,
  GraduationCap,
  Pencil,
  Trash2,
  Save,
  Camera,
  Check,
  UserCheck,
  UserX,
  ArrowDownAZ,
  ListOrdered,
} from 'lucide-react';
import { TeachingLog, AppConfig, Student, Teacher, Classroom, Period } from '../types';
import {
  DEFAULT_PERIODS,
  deduplicateStudents,
  deduplicateTeachers,
  sortClassroomStudents,
  StudentSortBy,
} from '../data/initialData';
import { updateTeachingLogInSheet } from '../services/googleSheets';

interface TeacherLogHistoryProps {
  logs: TeachingLog[];
  config: AppConfig;
  periods?: Period[];
  students?: Student[];
  subjects?: string[];
  teachers?: Teacher[];
  classrooms?: Classroom[];
  accessToken: string | null;
  currentTeacherName?: string;
  isAdmin?: boolean;
  onUpdateLog: (
    updatedLog: TeachingLog,
    options?: { skipSheetSync?: boolean }
  ) => Promise<{ sheetSynced: boolean; sheetError?: string } | void> | void;
  onDeleteLog: (id: string) => Promise<{ sheetDeleted: boolean; queuedForAdmin: boolean } | void> | void;
  onGoToForm: () => void;
}

export const TeacherLogHistory: React.FC<TeacherLogHistoryProps> = ({
  logs,
  config,
  periods = DEFAULT_PERIODS,
  students = [],
  subjects = [],
  teachers = [],
  classrooms = [],
  accessToken,
  currentTeacherName,
  isAdmin = false,
  onUpdateLog,
  onDeleteLog,
  onGoToForm,
}) => {
  const [search, setSearch] = useState('');
  const [filterUnsyncedOnly, setFilterUnsyncedOnly] = useState(false);
  const [teachingTypeTab, setTeachingTypeTab] = useState<'all' | 'normal' | 'substitute'>('all');
  const [adminScopeAll, setAdminScopeAll] = useState<boolean>(false);
  const [selectedLog, setSelectedLog] = useState<TeachingLog | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [isBatchSyncing, setIsBatchSyncing] = useState(false);
  const [batchSyncProgress, setBatchSyncProgress] = useState<string | null>(null);

  // In-app delete confirmation state
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // In-app Edit Modal State (ปรับปรุงการบันทึกข้อมูลการสอน)
  const [editingLog, setEditingLog] = useState<TeachingLog | null>(null);
  const [editDate, setEditDate] = useState<string>('');
  const [editPeriodId, setEditPeriodId] = useState<number>(1);
  const [editClassroomId, setEditClassroomId] = useState<string>('');
  const [editTopic, setEditTopic] = useState<string>('');
  const [editSubject, setEditSubject] = useState<string>('');
  const [editTeachingType, setEditTeachingType] = useState<'normal' | 'substitute'>('normal');
  const [editSubstituteFor, setEditSubstituteFor] = useState<string>('');
  const [editAbsentIds, setEditAbsentIds] = useState<string[]>([]);
  const [editStudentSortBy, setEditStudentSortBy] = useState<StudentSortBy>('code');
  const [editPhotoUrl, setEditPhotoUrl] = useState<string>('');
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  const editPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Helper to match Thai teacher name flexibly
  const cleanThaiName = (name?: string) =>
    (name || '')
      .replace(/^(นางสาว|นาง|นาย|ว่าที่ร้อยตรี|ดร\.|ครู)/, '')
      .trim()
      .toLowerCase();

  const isMyLog = (logTeacher?: string) => {
    if (!currentTeacherName || currentTeacherName === 'ครูผู้สอน') return true;
    const c1 = cleanThaiName(logTeacher);
    const c2 = cleanThaiName(currentTeacherName);
    if (!c1 || !c2) return true;
    return c1 === c2 || c1.includes(c2) || c2.includes(c1);
  };

  // Scoped logs: Non-admins (and admins viewing self) see ONLY their own logs
  // User Requirement: "ประวัติการสอนแทน ให้แสดงรายการเฉพาะการบันทึกการสอนของครูนั้นๆ ไม่ต้องแสดงรายการบันทึกของครูคนอื่นๆ"
  const scopedLogs = logs.filter((log) => {
    if (isAdmin && adminScopeAll) return true;
    return isMyLog(log.teacherName);
  });

  const substituteLogsCount = scopedLogs.filter((l) => l.teachingType === 'substitute').length;
  const normalLogsCount = scopedLogs.filter((l) => l.teachingType === 'normal').length;
  const unsyncedLogs = scopedLogs.filter((l) => !l.syncedToGoogleSheets);

  const filteredLogs = scopedLogs.filter((log) => {
    // 1. Filter by teaching type tab ('all' | 'normal' | 'substitute')
    if (teachingTypeTab === 'normal' && log.teachingType === 'substitute') return false;
    if (teachingTypeTab === 'substitute' && log.teachingType !== 'substitute') return false;

    // 2. Filter unsynced only
    if (filterUnsyncedOnly && log.syncedToGoogleSheets) return false;

    // 3. Search query
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      log.subject.toLowerCase().includes(q) ||
      log.classroomName.toLowerCase().includes(q) ||
      log.teacherName.toLowerCase().includes(q) ||
      (log.substituteForTeacherName && log.substituteForTeacherName.toLowerCase().includes(q)) ||
      log.topic.toLowerCase().includes(q) ||
      log.date.includes(q)
    );
  });

  const [toastNotification, setToastNotification] = useState<{
    message: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToastNotification({ message, type });
    setTimeout(() => setToastNotification(null), 4000);
  };

  // Open Edit Modal
  const handleOpenEdit = (log: TeachingLog) => {
    setEditingLog(log);
    setEditDate(log.date);
    setEditPeriodId(log.periodId);
    setEditClassroomId(log.classroomId);
    setEditTopic(log.topic || '');
    setEditSubject(log.subject);
    setEditTeachingType(log.teachingType);
    setEditSubstituteFor(log.substituteForTeacherName || '');
    setEditAbsentIds([...log.absentStudentIds]);
    setEditPhotoUrl(log.photoUrl || '');
    setDeleteConfirmId(null);
  };

  // Toggle student absent status during edit
  const toggleAbsentStudent = (studentId: string) => {
    setEditAbsentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  // Handle Edit Photo Change (compress & resize to guarantee Firestore & Sheet compatibility)
  const handleEditPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      showToast('ไฟล์ภาพมีขนาดใหญ่เกิน 10MB กรุณาเลือกภาพใหม่', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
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
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          let compactUrl = canvas.toDataURL('image/jpeg', 0.5);
          for (const quality of [0.42, 0.34, 0.28]) {
            if (compactUrl.length <= 42000) break;
            compactUrl = canvas.toDataURL('image/jpeg', quality);
          }
          setEditPhotoUrl(compactUrl);
        } else {
          setEditPhotoUrl(event.target?.result as string);
        }
        showToast('อัพเดตภาพถ่ายบรรยากาศเรียบร้อย');
      };
      img.onerror = () => {
        showToast('ไม่สามารถอ่านไฟล์ภาพนี้ได้ กรุณาลองใหม่อีกครั้ง', 'error');
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // Save Edit Changes (ปรับปรุงการบันทึก)
  const handleSaveEdit = async () => {
    if (!editingLog) return;
    if (!editTopic.trim()) {
      showToast('กรุณากรอกหัวข้อเรื่องที่สอน', 'error');
      return;
    }
    if (editTeachingType === 'substitute' && !editSubstituteFor.trim()) {
      showToast('กรุณาเลือกครูที่สอนแทน', 'error');
      return;
    }

    setIsSavingEdit(true);

    const activePeriod = periods.find((p) => p.id === editPeriodId) || {
      id: editPeriodId,
      name: `คาบที่ ${editPeriodId}`,
      time: editingLog.periodTime,
    };
    const activeClassroom = classrooms.find((c) => c.id === editClassroomId);
    const resolvedClassroomId = activeClassroom?.id || editClassroomId || editingLog.classroomId;
    const resolvedClassroomName = activeClassroom?.name || editingLog.classroomName;

    // Resolve deduplicated students for this classroom
    const classStudents = deduplicateStudents(students).filter(
      (s) => s.classroomId === resolvedClassroomId
    );
    const total = classStudents.length > 0 ? classStudents.length : editingLog.totalStudents;
    const validAbsentIds =
      classStudents.length > 0
        ? editAbsentIds.filter((id) => classStudents.some((s) => s.id === id))
        : editAbsentIds;
    const absentNames: string[] = [];

    validAbsentIds.forEach((id) => {
      const st = classStudents.find((s) => s.id === id);
      if (st) {
        absentNames.push(`เลขที่ ${st.code}: ${st.name}`);
      } else {
        absentNames.push(id);
      }
    });

    const present = Math.max(0, total - validAbsentIds.length);
    const nowIso = new Date().toISOString();

    const updatedLog: TeachingLog = {
      ...editingLog,
      updatedAt: nowIso,
      date: editDate || editingLog.date,
      periodId: activePeriod.id,
      periodName: activePeriod.name,
      periodTime: activePeriod.time,
      classroomId: resolvedClassroomId,
      classroomName: resolvedClassroomName,
      topic: editTopic.trim(),
      subject: editSubject || editingLog.subject,
      teachingType: editTeachingType,
      substituteForTeacherName:
        editTeachingType === 'substitute' ? editSubstituteFor.trim() : undefined,
      totalStudents: total,
      presentStudents: present,
      absentStudentIds: validAbsentIds,
      absentStudentNames: absentNames,
      photoUrl: editPhotoUrl,
      syncedToGoogleSheets: false, // Will be re-synced by onUpdateLog if accessToken exists
    };

    const result = await onUpdateLog(updatedLog);
    const finalLog =
      result && typeof result === 'object' && 'sheetSynced' in result && result.sheetSynced
        ? { ...updatedLog, syncedToGoogleSheets: true }
        : updatedLog;
    if (selectedLog?.id === finalLog.id) {
      setSelectedLog(finalLog);
    }

    setIsSavingEdit(false);
    setEditingLog(null);
    if (result && typeof result === 'object' && 'sheetSynced' in result && result.sheetSynced) {
      showToast('ปรับปรุงข้อมูลในระบบแอดมินและ Google Sheet เรียบร้อยแล้ว!');
    } else {
      showToast('ปรับปรุงข้อมูลในระบบแอดมินเรียบร้อยแล้ว (ส่งเข้าคิวอัปเดต Google Sheet อัตโนมัติ)');
    }
  };

  // Delete Log (ลบการบันทึก)
  const handleDeleteLogAction = async (id: string) => {
    if (selectedLog?.id === id) {
      setSelectedLog(null);
    }
    if (editingLog?.id === id) {
      setEditingLog(null);
    }
    setDeleteConfirmId(null);
    const result = await onDeleteLog(id);
    if (result && typeof result === 'object' && 'sheetDeleted' in result && result.sheetDeleted) {
      showToast('ลบบันทึกการสอนในระบบแอดมินและ Google Sheet เรียบร้อยแล้ว');
    } else {
      showToast('ลบบันทึกการสอนในระบบแอดมินแล้ว (ส่งคำสั่งลบเข้าคิว Google Sheet อัตโนมัติ)');
    }
  };

  // Single log sync (uses updateTeachingLogInSheet so existing rows update in-place without duplicates)
  const handleSyncToSheets = async (log: TeachingLog) => {
    if (!accessToken || !config.spreadsheetId) {
      showToast('ระบบกำลังรอผู้ดูแลระบบเชื่อมต่อ Google Sheet กลางของโรงเรียน', 'info');
      return;
    }
    setSyncingId(log.id);
    try {
      await updateTeachingLogInSheet(
        accessToken,
        config.spreadsheetId,
        log,
        config.sheetName || 'บันทึกการสอน'
      );
      const updated = { ...log, syncedToGoogleSheets: true };
      await onUpdateLog(updated, { skipSheetSync: true });
      if (selectedLog?.id === log.id) setSelectedLog(updated);
      showToast('อัปเดตข้อมูลลง Google Sheet กลางของโรงเรียนสำเร็จแล้ว!');
    } catch (e: any) {
      showToast(`บันทึกลง Google Sheet ไม่สำเร็จ: ${e.message}`, 'error');
    } finally {
      setSyncingId(null);
    }
  };

  // Batch sync all unsynced logs (เมื่อมีเน็ตภายหลัง)
  const handleBatchSyncAll = async () => {
    if (unsyncedLogs.length === 0) return;
    if (!accessToken || !config.spreadsheetId) {
      showToast('ระบบกำลังรอผู้ดูแลระบบเชื่อมต่อ Google Sheet กลางของโรงเรียน', 'info');
      return;
    }

    setIsBatchSyncing(true);
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < unsyncedLogs.length; i++) {
      const log = unsyncedLogs[i];
      setBatchSyncProgress(`กำลังซิงค์รายการที่ ${i + 1} จาก ${unsyncedLogs.length} คาบ...`);
      try {
        await updateTeachingLogInSheet(
          accessToken,
          config.spreadsheetId,
          log,
          config.sheetName || 'บันทึกการสอน'
        );
        const updated = { ...log, syncedToGoogleSheets: true };
        await onUpdateLog(updated, { skipSheetSync: true });
        successCount++;
      } catch (err) {
        console.error('Batch sync error for log:', log.id, err);
        failCount++;
      }
    }

    setIsBatchSyncing(false);
    setBatchSyncProgress(null);
    showToast(
      `ผลการซิงค์ข้อมูล: สำเร็จ ${successCount} คาบ, ไม่สำเร็จ ${failCount} คาบ`,
      successCount > 0 ? 'success' : 'error'
    );
  };

  // Active classroom students for edit modal
  const activeEditClassroomId = editClassroomId || editingLog?.classroomId || '';
  const activeEditClassroomName =
    classrooms.find((c) => c.id === activeEditClassroomId)?.name || editingLog?.classroomName || '';
  const activeEditPeriod = periods.find((p) => p.id === editPeriodId);
  const conflictingLogInEdit = editingLog
    ? logs.find(
        (l) =>
          l.id !== editingLog.id &&
          l.date === editDate &&
          l.classroomId === activeEditClassroomId &&
          l.periodId === editPeriodId
      )
    : undefined;
  const editingClassStudents = editingLog
    ? sortClassroomStudents(
        deduplicateStudents(students).filter((s) => s.classroomId === activeEditClassroomId),
        editStudentSortBy
      )
    : [];

  return (
    <div className="w-full max-w-xl mx-auto space-y-4 pb-24">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-800">
            ประวัติการบันทึกการสอน
          </h2>
          <p className="text-xs text-slate-500">
            ข้อมูลการสอนทั้งหมดจะบันทึกลง Google Sheet กลางของโรงเรียนบ้านบางมะรวดอัตโนมัติ
          </p>
        </div>

        {config.spreadsheetUrl && (
          <a
            href={config.spreadsheetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-xs rounded-xl border border-emerald-200 self-start sm:self-auto"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>เปิด Google Sheet กลาง</span>
          </a>
        )}
      </div>

      {/* Offline Sync Banner if there are unsynced records */}
      {unsyncedLogs.length > 0 && (
        <div className="p-4 bg-gradient-to-r from-amber-500/10 via-amber-500/15 to-orange-500/10 border border-amber-300 rounded-2xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-amber-700" />
              <span className="text-xs font-bold text-amber-900">
                มี {unsyncedLogs.length} รายการที่บันทึกไว้ในเครื่อง (ยังไม่ได้ซิงค์ลง Google Sheet กลาง)
              </span>
            </div>
          </div>
          <p className="text-[11px] text-amber-800">
            เมื่อมีสัญญาณอินเทอร์เน็ตแล้ว สามารถกดปุ่มด้านล่างเพื่อส่งข้อมูลทั้งหมดเข้า Google Sheet กลางพร้อมกันได้ทันที
          </p>

          <button
            type="button"
            onClick={handleBatchSyncAll}
            disabled={isBatchSyncing}
            className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition active:scale-95 cursor-pointer disabled:opacity-50"
          >
            <CloudUpload className={`w-4 h-4 ${isBatchSyncing ? 'animate-bounce' : ''}`} />
            <span>
              {isBatchSyncing
                ? batchSyncProgress || 'กำลังซิงค์...'
                : `กดซิงค์ทั้งหมด ${unsyncedLogs.length} คาบลง Google Sheet กลางทันที`}
            </span>
          </button>
        </div>
      )}

      {/* Teacher Scope Badge & Admin Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/80 p-2.5 rounded-2xl border border-slate-200 text-xs">
        <div className="flex items-center gap-1.5 text-slate-700">
          <GraduationCap className="w-4 h-4 text-blue-600 flex-shrink-0" />
          <span className="font-semibold text-slate-800">
            {isAdmin && adminScopeAll
              ? 'กำลังแสดง: บันทึกของครูทุกคนในโรงเรียน'
              : `กำลังแสดง: เฉพาะบันทึกของ ${currentTeacherName || 'ครูผู้สอน'}`}
          </span>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-1 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => setAdminScopeAll(false)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                !adminScopeAll
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              เฉพาะของฉัน
            </button>
            <button
              type="button"
              onClick={() => setAdminScopeAll(true)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                adminScopeAll
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              ครูทุกคน ({logs.length})
            </button>
          </div>
        )}
      </div>

      {/* Search Bar & Filter Tabs */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="ค้นหาตามวิชา, ห้อง, เรื่องที่สอน, หรือวันที่..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-white border border-slate-200 rounded-2xl pl-9 pr-3 py-2.5 text-xs text-slate-800 shadow-sm focus:outline-none focus:border-blue-500"
          />
        </div>

        {/* Tab Filters: ทั้งหมด / สอนปกติ / ประวัติการสอนแทน / รอซิงค์ */}
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setTeachingTypeTab('all');
              setFilterUnsyncedOnly(false);
            }}
            className={`px-3 py-1.5 rounded-xl font-semibold transition ${
              teachingTypeTab === 'all' && !filterUnsyncedOnly
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            ทั้งหมด ({scopedLogs.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setTeachingTypeTab('normal');
              setFilterUnsyncedOnly(false);
            }}
            className={`px-3 py-1.5 rounded-xl font-semibold transition ${
              teachingTypeTab === 'normal' && !filterUnsyncedOnly
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            สอนปกติ ({normalLogsCount})
          </button>

          {/* SPECIAL USER REQUEST: ประวัติการสอนแทน ให้แสดงรายการเฉพาะการบันทึกการสอนของครูนั้นๆ */}
          <button
            type="button"
            onClick={() => {
              setTeachingTypeTab('substitute');
              setFilterUnsyncedOnly(false);
            }}
            className={`px-3 py-1.5 rounded-xl font-semibold transition flex items-center gap-1.5 ${
              teachingTypeTab === 'substitute' && !filterUnsyncedOnly
                ? 'bg-amber-600 text-white shadow-xs font-bold'
                : 'bg-amber-50/70 text-amber-900 border border-amber-200 hover:bg-amber-100/70'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>ประวัติการสอนแทน</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                teachingTypeTab === 'substitute' && !filterUnsyncedOnly
                  ? 'bg-white text-amber-900'
                  : 'bg-amber-200/80 text-amber-900'
              }`}
            >
              {substituteLogsCount}
            </span>
          </button>

          {unsyncedLogs.length > 0 && (
            <button
              type="button"
              onClick={() => setFilterUnsyncedOnly(!filterUnsyncedOnly)}
              className={`px-3 py-1.5 rounded-xl font-semibold transition flex items-center gap-1 ${
                filterUnsyncedOnly
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-white text-rose-800 border border-rose-200 hover:bg-rose-50'
              }`}
            >
              <span>รอซิงค์</span>
              <span className="px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-800 text-[10px]">
                {unsyncedLogs.length}
              </span>
            </button>
          )}
        </div>

        {/* If substitute tab selected, show helper context */}
        {teachingTypeTab === 'substitute' && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-xs text-amber-900 flex items-center justify-between">
            <span className="font-medium">
              แสดงเฉพาะรายการบันทึกการสอนแทนของ: <b>{currentTeacherName || 'ครูผู้สอน'}</b> ({filteredLogs.length} คาบ)
            </span>
            <span className="text-[10px] bg-amber-200/70 text-amber-900 px-2 py-0.5 rounded-full font-bold">
              เฉพาะของครูท่านนี้
            </span>
          </div>
        )}
      </div>

      {/* List of cards */}
      {filteredLogs.length > 0 ? (
        <div className="space-y-3">
          {filteredLogs.map((log) => (
            <div
              key={log.id}
              className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm hover:border-blue-300 transition space-y-3"
            >
              <div className="flex items-start justify-between">
                <div
                  className="cursor-pointer flex-1"
                  onClick={() => setSelectedLog(log)}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">{log.subject}</span>
                    <span className="text-[10px] px-2 py-0.5 bg-blue-50 text-blue-700 font-semibold rounded-md border border-blue-200">
                      ห้อง {log.classroomName}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md">
                      {log.periodName}
                    </span>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                        log.teachingType === 'substitute'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {log.teachingType === 'substitute' ? 'สอนแทน' : 'สอนปกติ'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 font-medium">
                    ผู้สอน: {log.teacherName}{' '}
                    {log.substituteForTeacherName ? `(แทน ${log.substituteForTeacherName})` : ''}
                  </p>
                  {log.topic && (
                    <p className="text-xs text-slate-800 font-semibold mt-0.5">
                      เรื่อง: {log.topic}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 ml-2 flex-shrink-0">
                  {log.syncedToGoogleSheets ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" /> ซิงค์แล้ว
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSyncToSheets(log)}
                      disabled={syncingId === log.id}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 px-2.5 py-1.5 rounded-xl border border-amber-300 transition active:scale-95 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${syncingId === log.id ? 'animate-spin' : ''}`} />
                      <span>ซิงค์</span>
                    </button>
                  )}

                  {/* Quick Edit button */}
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(log)}
                    title="ปรับปรุง/แก้ไขข้อมูล"
                    className="p-1.5 bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-blue-600 rounded-xl border border-slate-200 hover:border-blue-200 transition cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  {/* Quick Delete button */}
                  {deleteConfirmId === log.id ? (
                    <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => handleDeleteLogAction(log.id)}
                        className="px-2 py-0.5 bg-rose-600 text-white text-[10px] font-bold rounded-lg cursor-pointer hover:bg-rose-700"
                      >
                        ลบ
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(null)}
                        className="px-1.5 py-0.5 bg-white text-slate-600 text-[10px] rounded-lg cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(log.id)}
                      title="ลบบันทึกคาบนี้"
                      className="p-1.5 bg-slate-50 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-xl border border-slate-200 hover:border-rose-200 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Attendance and Photos */}
              <div
                className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100 cursor-pointer"
                onClick={() => setSelectedLog(log)}
              >
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" /> {log.date}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" /> {log.time} น.
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-emerald-600 font-semibold">มา {log.presentStudents}</span>
                  {log.absentStudentIds.length > 0 ? (
                    <span className="text-rose-600 font-semibold">
                      ขาด {log.absentStudentIds.length}
                    </span>
                  ) : (
                    <span className="text-slate-400">ครบ</span>
                  )}
                  {log.photoUrl && (
                    <span className="px-1.5 py-0.5 bg-blue-50 text-blue-600 rounded text-[9px] font-bold">
                      📷 มีรูป
                    </span>
                  )}
                  {log.signatureUrl && (
                    <span className="px-1.5 py-0.5 bg-indigo-50 text-indigo-600 rounded text-[9px] font-bold">
                      ✍ มีลายเซ็น
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-3xl p-10 text-center border border-slate-200/80 shadow-sm space-y-3">
          <BookOpen className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-sm font-bold text-slate-700">ไม่พบประวัติการบันทึก</h3>
          <p className="text-xs text-slate-400">
            {filterUnsyncedOnly
              ? 'ไม่มีรายการที่รอซิงค์ ข้อมูลทั้งหมดอยู่ใน Google Sheet แล้ว'
              : 'ยังไม่มีประวัติการบันทึกในเงื่อนไขนี้'}
          </p>
          <button
            type="button"
            onClick={onGoToForm}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl shadow-sm transition active:scale-95 cursor-pointer"
          >
            เริ่มบันทึกการสอน
          </button>
        </div>
      )}

      {/* Detail Modal */}
      {selectedLog && !editingLog && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs text-blue-600 font-bold">
                  {selectedLog.periodName} ({selectedLog.periodTime})
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedLog.subject} • ห้อง {selectedLog.classroomName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedLog(null);
                  setDeleteConfirmId(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between p-2.5 bg-slate-50 rounded-xl">
                <span className="text-slate-500">ประเภทการสอน:</span>
                <span className="font-bold text-slate-800">
                  {selectedLog.teachingType === 'substitute'
                    ? `สอนแทน (แทน ${selectedLog.substituteForTeacherName || '-'})`
                    : 'สอนปกติ'}
                </span>
              </div>
              <div className="flex justify-between p-2.5 bg-slate-50 rounded-xl">
                <span className="text-slate-500">ครูผู้สอน:</span>
                <span className="font-bold text-slate-800">{selectedLog.teacherName}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-slate-50 rounded-xl">
                <span className="text-slate-500">วันเวลา:</span>
                <span className="font-bold text-slate-800">
                  {selectedLog.date} เวลา {selectedLog.time} น.
                </span>
              </div>
              <div className="flex justify-between p-2.5 bg-slate-50 rounded-xl">
                <span className="text-slate-500">สถานะซิงค์:</span>
                <span
                  className={`font-bold ${
                    selectedLog.syncedToGoogleSheets ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {selectedLog.syncedToGoogleSheets ? 'ซิงค์ลง Google Sheet แล้ว' : 'บันทึกในเครื่อง (รอซิงค์)'}
                </span>
              </div>
            </div>

            {/* Topic */}
            <div className="p-3 bg-blue-50/60 border border-blue-100 rounded-2xl space-y-1">
              <span className="text-[11px] font-bold text-blue-900 block">
                หัวข้อเรื่องที่สอน (Topic):
              </span>
              <p className="text-xs text-slate-800 whitespace-pre-wrap">
                {selectedLog.topic || '-'}
              </p>
            </div>

            {/* Attendance breakdown */}
            <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">การเช็คชื่อเข้าเรียน:</span>
                <div className="flex gap-2">
                  <span className="text-emerald-700 font-bold">
                    มา {selectedLog.presentStudents}
                  </span>
                  <span className="text-rose-700 font-bold">
                    ขาด {selectedLog.absentStudentIds.length}
                  </span>
                  <span className="text-slate-500">
                    / ทั้งหมด {selectedLog.totalStudents} คน
                  </span>
                </div>
              </div>

              {selectedLog.absentStudentNames.length > 0 && (
                <div className="pt-2 border-t border-slate-200 space-y-1">
                  <span className="text-[11px] font-semibold text-rose-700 block">
                    รายชื่อนักเรียนที่ขาดเรียน:
                  </span>
                  <div className="space-y-1">
                    {selectedLog.absentStudentNames.map((name, i) => (
                      <span
                        key={i}
                        className="inline-block text-[11px] bg-rose-50 text-rose-800 px-2 py-0.5 rounded-lg border border-rose-200 mr-1 mb-1 font-medium"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Photo preview */}
            {selectedLog.photoUrl && (
              <div>
                <span className="text-[11px] font-bold text-slate-700 block mb-1">
                  รูปถ่ายบรรยากาศในห้องเรียน (ยืนยันสอนจริง):
                </span>
                <div className="rounded-2xl overflow-hidden border border-slate-200">
                  <img
                    src={selectedLog.photoUrl}
                    alt="บรรยากาศ"
                    className="w-full object-cover max-h-56"
                  />
                </div>
              </div>
            )}

            {/* Signature preview */}
            {selectedLog.signatureUrl && (
              <div>
                <span className="text-[11px] font-bold text-slate-700 block mb-1">
                  ลายเซ็นครูผู้สอน:
                </span>
                <div className="h-20 bg-white border border-slate-200 rounded-xl p-2 flex items-center justify-center">
                  <img
                    src={selectedLog.signatureUrl}
                    alt="ลายเซ็น"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              </div>
            )}

            {/* Modal Actions (ลบ & ปรับปรุง) */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              {deleteConfirmId === selectedLog.id ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-rose-700 font-bold">ยืนยันลบคาบนี้?</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteLogAction(selectedLog.id)}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    ลบทันที
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmId(null)}
                    className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(selectedLog.id)}
                  className="text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1.5 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ลบบันทึก</span>
                </button>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(selectedLog)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>ปรับปรุง/แก้ไข</span>
                </button>

                {!selectedLog.syncedToGoogleSheets && (
                  <button
                    type="button"
                    onClick={() => handleSyncToSheets(selectedLog)}
                    disabled={syncingId === selectedLog.id}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingId === selectedLog.id ? 'animate-spin' : ''}`} />
                    <span>ซิงค์</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSelectedLog(null);
                    setDeleteConfirmId(null);
                  }}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT MODAL (ปรับปรุงการบันทึกข้อมูลการสอน) */}
      {editingLog && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    ปรับปรุงการบันทึกข้อมูลการสอน
                  </h3>
                  <p className="text-xs text-slate-500">
                    {activeEditPeriod ? `${activeEditPeriod.name} (${activeEditPeriod.time})` : editingLog.periodName} • ห้อง {activeEditClassroomName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Date, Classroom, and Period Selector (แก้ไขวันที่ ห้องเรียน และคาบเรียน) */}
              <div className="p-3 bg-blue-50/60 border border-blue-200/80 rounded-2xl space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      วันที่สอน:
                    </label>
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      ห้องเรียน / ชั้น:
                    </label>
                    <select
                      value={activeEditClassroomId}
                      onChange={(e) => {
                        const nextRoom = e.target.value;
                        setEditClassroomId(nextRoom);
                        if (nextRoom !== editingLog.classroomId) {
                          setEditAbsentIds([]);
                        } else {
                          setEditAbsentIds([...editingLog.absentStudentIds]);
                        }
                      }}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
                    >
                      {classrooms.length > 0 ? (
                        classrooms.map((c) => (
                          <option key={c.id} value={c.id}>
                            ห้อง {c.name}
                          </option>
                        ))
                      ) : (
                        <option value={editingLog.classroomId}>ห้อง {editingLog.classroomName}</option>
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-blue-600" />
                      <span>เลือกคาบเรียนที่สอน (แก้ไขได้เมื่อเลือกคาบซ้ำ):</span>
                    </span>
                    {activeEditPeriod && (
                      <span className="text-[11px] text-blue-700 font-bold">
                        {activeEditPeriod.name} ({activeEditPeriod.time})
                      </span>
                    )}
                  </label>
                  <select
                    value={editPeriodId}
                    onChange={(e) => setEditPeriodId(Number(e.target.value))}
                    className="w-full bg-white border border-blue-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-blue-500 cursor-pointer mb-2"
                  >
                    {periods.map((p) => {
                      const isOccupied = logs.some(
                        (l) =>
                          l.id !== editingLog.id &&
                          l.date === editDate &&
                          l.classroomId === activeEditClassroomId &&
                          l.periodId === p.id
                      );
                      return (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.time}){isOccupied ? ' — [มีบันทึกแล้ว]' : ''}
                        </option>
                      );
                    })}
                  </select>

                  <div className="grid grid-cols-4 gap-1.5">
                    {periods.map((p) => {
                      const isSelected = editPeriodId === p.id;
                      const isOccupied = logs.some(
                        (l) =>
                          l.id !== editingLog.id &&
                          l.date === editDate &&
                          l.classroomId === activeEditClassroomId &&
                          l.periodId === p.id
                      );
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setEditPeriodId(p.id)}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition cursor-pointer text-center ${
                            isSelected
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : isOccupied
                              ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                          title={isOccupied ? 'มีบันทึกการสอนอื่นในคาบนี้แล้ว' : p.time}
                        >
                          <span className="block">{p.name}</span>
                          <span className={`block text-[9px] font-normal ${isSelected ? 'text-blue-100' : 'text-slate-400'}`}>
                            {isOccupied ? 'มีข้อมูลแล้ว' : p.time}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {conflictingLogInEdit && (
                    <div className="mt-2 p-2 bg-amber-100/90 border border-amber-300 rounded-xl text-[11px] text-amber-900 flex items-start gap-1.5 font-medium">
                      <AlertCircle className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
                      <span>
                        พบข้อมูลบันทึกอื่นของห้อง {activeEditClassroomName} ใน {activeEditPeriod?.name} แล้ว ({conflictingLogInEdit.subject} โดย {conflictingLogInEdit.teacherName}) แนะนำให้เลือกคาบที่ว่างเพื่อไม่ให้คาบซ้ำกัน
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Teaching Type */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  ประเภทการสอน:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditTeachingType('normal')}
                    className={`py-2 px-3 rounded-xl font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                      editTeachingType === 'normal'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Check className={`w-3.5 h-3.5 ${editTeachingType === 'normal' ? 'opacity-100' : 'opacity-0'}`} />
                    <span>สอนปกติ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditTeachingType('substitute')}
                    className={`py-2 px-3 rounded-xl font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                      editTeachingType === 'substitute'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Check className={`w-3.5 h-3.5 ${editTeachingType === 'substitute' ? 'opacity-100' : 'opacity-0'}`} />
                    <span>สอนแทน</span>
                  </button>
                </div>

                {editTeachingType === 'substitute' && (() => {
                  const sortedEditTeachers = deduplicateTeachers(teachers);
                  const homeroomEditTeachers = sortedEditTeachers.filter((t) => Boolean(t.homeroomClassroomId));
                  const generalEditTeachers = sortedEditTeachers.filter((t) => !t.homeroomClassroomId);
                  return (
                  <div className="mt-2.5 p-3 bg-amber-50/90 rounded-xl border border-amber-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-amber-950 text-xs">
                        เลือกครูที่สอนแทน (อ้างอิงจากรายชื่อครู):
                      </label>
                      <span className="text-[10px] text-amber-800">
                        {sortedEditTeachers.length} ท่าน
                      </span>
                    </div>

                    <select
                      value={editSubstituteFor}
                      onChange={(e) => setEditSubstituteFor(e.target.value)}
                      className="w-full bg-white border border-amber-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-amber-500 cursor-pointer shadow-sm"
                      required
                    >
                      <option value="">-- กรุณาเลือกครูที่สอนแทน --</option>
                      {homeroomEditTeachers.length > 0 && (
                        <optgroup label="ครูประจำชั้น">
                          {homeroomEditTeachers.map((t) => (
                            <option key={t.id} value={t.name}>
                              {t.name}{t.homeroomClassName ? ` (${t.homeroomClassName})` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {generalEditTeachers.length > 0 && (
                        <optgroup label="ครูทั่วไป">
                          {generalEditTeachers.map((t) => (
                            <option key={t.id} value={t.name}>
                              {t.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>

                    {sortedEditTeachers.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {sortedEditTeachers.map((t) => (
                          <button
                            type="button"
                            key={t.id}
                            onClick={() => setEditSubstituteFor(t.name)}
                            className={`text-[10px] px-2 py-0.5 rounded-md border transition cursor-pointer ${
                              editSubstituteFor === t.name
                                ? 'bg-amber-500 text-white border-amber-600 font-bold'
                                : 'bg-white hover:bg-amber-100 text-slate-700 border-amber-200'
                            }`}
                          >
                            {t.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  );
                })()}
              </div>

              {/* Subject */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  วิชาที่สอน:
                </label>
                <select
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
                >
                  {subjects.length > 0 ? (
                    subjects.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))
                  ) : (
                    <option value={editingLog.subject}>{editingLog.subject}</option>
                  )}
                </select>
              </div>

              {/* Topic */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  หัวข้อเรื่องที่สอน (Topic):
                </label>
                <textarea
                  value={editTopic}
                  onChange={(e) => setEditTopic(e.target.value)}
                  rows={3}
                  placeholder="กรอกหัวข้อหรือเนื้อหาการเรียนรู้ในคาบนี้..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Attendance Checklist */}
              <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-blue-600" />
                    <span>เช็คชื่อนักเรียน (ห้อง {activeEditClassroomName})</span>
                  </span>
                  <div className="flex gap-2 text-[11px] font-bold">
                    <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                      มา {Math.max(0, (editingClassStudents.length || editingLog.totalStudents) - editAbsentIds.length)}
                    </span>
                    <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded-lg border border-rose-200">
                      ขาด {editAbsentIds.length}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-500">
                    แตะที่ชื่อนักเรียนเพื่อสลับสถานะ "มาเรียน (สีเขียว)" หรือ "ขาดเรียน (สีแดง)"
                  </p>
                  <div className="inline-flex items-center bg-white p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setEditStudentSortBy('code')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 transition cursor-pointer ${
                        editStudentSortBy === 'code'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:text-slate-800'
                      }`}
                    >
                      <ListOrdered className="w-3 h-3" />
                      <span>ลำดับที่</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditStudentSortBy('name')}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 transition cursor-pointer ${
                        editStudentSortBy === 'name'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:text-slate-800'
                      }`}
                    >
                      <ArrowDownAZ className="w-3 h-3" />
                      <span>ตามชื่อ</span>
                    </button>
                  </div>
                </div>

                {editingClassStudents.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto p-1 bg-white rounded-xl border border-slate-200">
                    {editingClassStudents.map((st) => {
                      const isAbsent = editAbsentIds.includes(st.id);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => toggleAbsentStudent(st.id)}
                          className={`p-2 rounded-lg text-left flex items-center justify-between border transition cursor-pointer ${
                            isAbsent
                              ? 'bg-rose-50 border-rose-300 text-rose-800'
                              : 'bg-emerald-50/50 border-emerald-200 text-slate-800 hover:bg-emerald-50'
                          }`}
                        >
                          <span className="font-medium truncate">
                            <span className="font-mono font-bold mr-1.5 text-slate-500">{st.code}.</span>
                            {st.name}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              isAbsent ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {isAbsent ? 'ขาด' : 'มา'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 p-2 bg-white rounded-xl border border-slate-200 text-center">
                    (ไม่มีรายชื่อนักเรียนในฐานข้อมูลห้องนี้ สามารถแก้ไขตัวเลขผู้มาเรียน/ขาดเรียนได้)
                  </div>
                )}
              </div>

              {/* Classroom Photo */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  รูปถ่ายบรรยากาศในห้องเรียน:
                </label>
                {editPhotoUrl ? (
                  <div className="relative rounded-2xl overflow-hidden border border-slate-200 max-h-48">
                    <img src={editPhotoUrl} alt="บรรยากาศ" className="w-full object-cover max-h-48" />
                    <div className="absolute bottom-2 right-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => editPhotoInputRef.current?.click()}
                        className="px-2.5 py-1 bg-black/70 hover:bg-black/90 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Camera className="w-3 h-3" /> เปลี่ยนรูป
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditPhotoUrl('')}
                        className="px-2.5 py-1 bg-rose-600/90 hover:bg-rose-700 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> ลบรูป
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => editPhotoInputRef.current?.click()}
                    className="w-full py-4 border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-2xl flex flex-col items-center justify-center gap-1 text-slate-500 hover:text-blue-600 bg-slate-50 hover:bg-blue-50/50 transition cursor-pointer"
                  >
                    <Camera className="w-5 h-5 text-slate-400" />
                    <span className="font-semibold text-xs">แตะเพื่อถ่ายรูปหรืออัพโหลดภาพบรรยากาศ</span>
                  </button>
                )}
                <input
                  ref={editPhotoInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleEditPhotoChange}
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={isSavingEdit}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingEdit ? 'กำลังบันทึก...' : 'บันทึกการปรับปรุง'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toastNotification && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm animate-bounce">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl text-sm font-semibold text-white flex items-center gap-2 border ${
              toastNotification.type === 'error'
                ? 'bg-rose-600 border-rose-700'
                : toastNotification.type === 'info'
                ? 'bg-blue-600 border-blue-700'
                : 'bg-emerald-600 border-emerald-700'
            }`}
          >
            <span>{toastNotification.message}</span>
          </div>
        </div>
      )}
    </div>
  );
};
