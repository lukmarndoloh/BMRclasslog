import React, { useState, useMemo, useEffect, Suspense } from 'react';
import {
  Calendar,
  Filter,
  BarChart3,
  Users,
  Clock,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  Download,
  ExternalLink,
  Search,
  Eye,
  RefreshCw,
  X,
  FileSpreadsheet,
  Printer,
  FileText,
  GraduationCap,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  UserCheck,
  Sparkles,
  Lock,
} from 'lucide-react';
import { TeachingLog, AppConfig, Classroom, Period, Teacher } from '../types';
import { updateTeachingLogInSheet } from '../services/googleSheets';
import { TeacherRadarChart } from './TeacherRadarChart';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const DailyReportA4Modal = lazyWithRetry(() =>
  import('./DailyReportA4Modal').then((m) => ({ default: m.DailyReportA4Modal }))
);

interface AdminDashboardProps {
  logs: TeachingLog[];
  classrooms: Classroom[];
  subjects: string[];
  periods: Period[];
  teachers?: Teacher[];
  config: AppConfig;
  accessToken: string | null;
  isAdmin?: boolean;
  isHomeroomTeacher?: boolean;
  homeroomClassroomId?: string;
  currentTeacherName?: string;
  onUpdateLog: (
    updatedLog: TeachingLog,
    options?: { skipSheetSync?: boolean }
  ) => Promise<{ sheetSynced: boolean; sheetError?: string } | void> | void;
  onDeleteLog: (id: string) => Promise<{ sheetDeleted: boolean; queuedForAdmin: boolean } | void> | void;
  onRefreshLogs?: () => Promise<void>;
  onGoogleSignIn?: () => void;
  firestoreQuotaExhausted?: boolean;
}

type CalendarFilterMode = 'daily' | 'weekly' | 'monthly' | 'custom' | 'all';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  logs,
  classrooms,
  subjects,
  periods,
  teachers = [],
  config,
  accessToken,
  isAdmin = false,
  isHomeroomTeacher = false,
  homeroomClassroomId,
  currentTeacherName,
  onUpdateLog,
  onDeleteLog,
  onRefreshLogs,
  onGoogleSignIn,
  firestoreQuotaExhausted = false,
}) => {
  const getTodayDateStr = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  };

  // Determine if viewing as restricted Homeroom Teacher (locked to one room) vs unassigned test homeroom role
  const isHomeroomOnly = !isAdmin && isHomeroomTeacher && Boolean(homeroomClassroomId);
  const isUnassignedHomeroomTester = !isAdmin && isHomeroomTeacher && !homeroomClassroomId;

  const [calendarMode, setCalendarMode] = useState<CalendarFilterMode>('daily');
  // Daily mode state
  const [selectedDayDate, setSelectedDayDate] = useState<string>(getTodayDateStr());
  // Weekly mode state (anchor date)
  const [selectedWeekDate, setSelectedWeekDate] = useState<string>(getTodayDateStr());
  // Monthly mode state
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  // Custom range state
  const [customStartDate, setCustomStartDate] = useState<string>(getTodayDateStr());
  const [customEndDate, setCustomEndDate] = useState<string>(getTodayDateStr());

  // Additional filters (homeroom teachers default and locked to their own room)
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedClassroom, setSelectedClassroom] = useState<string>(
    isHomeroomOnly && homeroomClassroomId ? homeroomClassroomId : 'all'
  );

  // Sync selectedClassroom if homeroom credentials resolve
  useEffect(() => {
    if (isHomeroomOnly && homeroomClassroomId) {
      setSelectedClassroom(homeroomClassroomId);
    }
  }, [isHomeroomOnly, homeroomClassroomId]);

  const effectiveClassroomId = isHomeroomOnly && homeroomClassroomId ? homeroomClassroomId : selectedClassroom;
  const scopedLogs = useMemo(() => {
    if (isHomeroomOnly && homeroomClassroomId) {
      return logs.filter((l) => l.classroomId === homeroomClassroomId);
    }
    return logs;
  }, [logs, isHomeroomOnly, homeroomClassroomId]);
  const targetClass = classrooms.find((c) => c.id === effectiveClassroomId);
  const targetHomeroomTeacher = teachers.find((t) => t.homeroomClassroomId === effectiveClassroomId) ||
    (targetClass?.homeroomTeacherName ? { name: targetClass.homeroomTeacherName, roleTitle: `ครูประจำชั้น ${targetClass.name}` } : null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDetailLog, setSelectedDetailLog] = useState<TeachingLog | null>(null);
  const [syncingLogId, setSyncingLogId] = useState<string | null>(null);
  const [a4ModalOpen, setA4ModalOpen] = useState<boolean>(false);
  const [a4ModalClassroomId, setA4ModalClassroomId] = useState<string>(
    isHomeroomOnly && homeroomClassroomId ? homeroomClassroomId : 'all'
  );
  const [a4ModalMode, setA4ModalMode] = useState<'daily' | 'weekly'>('daily');
  const [showHomeroomRoster, setShowHomeroomRoster] = useState<boolean>(false);
  const [deleteConfirmLogId, setDeleteConfirmLogId] = useState<string | null>(null);
  const [isRefreshingLogs, setIsRefreshingLogs] = useState<boolean>(false);
  const [dashboardToast, setDashboardToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  // Keep detail modal reactive when logs update in real-time
  const activeDetailLog = useMemo(() => {
    if (!selectedDetailLog) return null;
    return logs.find((l) => l.id === selectedDetailLog.id) || selectedDetailLog;
  }, [logs, selectedDetailLog]);

  const handleRefreshDashboard = async () => {
    if (!onRefreshLogs || isRefreshingLogs) return;
    setIsRefreshingLogs(true);
    try {
      await onRefreshLogs();
      showToast('อัพเดตข้อมูลบันทึกการสอนล่าสุดเรียบร้อยแล้ว');
    } catch {
      showToast('ไม่สามารถดึงข้อมูลล่าสุดได้ในขณะนี้', 'error');
    } finally {
      setIsRefreshingLogs(false);
    }
  };

  const openReportModal = (roomId?: string, mode?: 'daily' | 'weekly') => {
    const finalRoom = isHomeroomOnly && homeroomClassroomId ? homeroomClassroomId : (roomId || selectedClassroom);
    setA4ModalClassroomId(finalRoom);
    setA4ModalMode(mode || (calendarMode === 'weekly' ? 'weekly' : 'daily'));
    setA4ModalOpen(true);
  };

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setDashboardToast({ message, type });
    setTimeout(() => setDashboardToast(null), 4000);
  };

  // Helper Thai Month names
  const thaiMonths = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
  ];

  // Helper to format date to Thai string
  const formatThaiDate = (dateStr: string) => {
    try {
      const [y, m, d] = dateStr.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      return date.toLocaleDateString('th-TH', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  // Calculate start & end date for the selected week (Monday to Friday, school days)
  const weekRange = useMemo(() => {
    try {
      const [y, m, d] = selectedWeekDate.split('-').map(Number);
      const anchor = new Date(y, m - 1, d);
      const day = anchor.getDay() || 7; // 1 (Mon) to 7 (Sun)
      const monday = new Date(anchor);
      monday.setDate(anchor.getDate() - day + 1);
      monday.setHours(0, 0, 0, 0);

      // Friday = Monday + 4 days
      const friday = new Date(monday);
      friday.setDate(monday.getDate() + 4);
      friday.setHours(23, 59, 59, 999);

      const formatYMD = (dt: Date) =>
        `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
          dt.getDate()
        ).padStart(2, '0')}`;

      return {
        startDate: formatYMD(monday),
        endDate: formatYMD(friday),
        mondayDate: monday,
        fridayDate: friday,
        displayLabel: `จันทร์ ${monday.getDate()} ${thaiMonths[monday.getMonth()]} – ศุกร์ ${friday.getDate()} ${thaiMonths[friday.getMonth()]} พ.ศ. ${friday.getFullYear() + 543}`,
      };
    } catch {
      return {
        startDate: selectedWeekDate,
        endDate: selectedWeekDate,
        mondayDate: new Date(),
        fridayDate: new Date(),
        displayLabel: selectedWeekDate,
      };
    }
  }, [selectedWeekDate]);

  // Navigate Days
  const handleShiftDay = (days: number) => {
    try {
      const [y, m, d] = selectedDayDate.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      dt.setDate(dt.getDate() + days);
      const newStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      setSelectedDayDate(newStr);
    } catch {
      // ignore
    }
  };

  // Navigate Weeks
  const handleShiftWeek = (weeks: number) => {
    try {
      const [y, m, d] = selectedWeekDate.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      dt.setDate(dt.getDate() + weeks * 7);
      const newStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      setSelectedWeekDate(newStr);
    } catch {
      // ignore
    }
  };

  // Navigate Months
  const handleShiftMonth = (months: number) => {
    let newM = selectedMonth + months;
    let newY = selectedYear;
    while (newM > 12) {
      newM -= 12;
      newY += 1;
    }
    while (newM < 1) {
      newM += 12;
      newY -= 1;
    }
    setSelectedMonth(newM);
    setSelectedYear(newY);
  };

  // Main Filtered Logs by Calendar criteria & search filters
  const filteredLogs = useMemo(() => {
    return scopedLogs.filter((log) => {
      // 1. Calendar Filter
      if (calendarMode === 'daily') {
        if (log.date !== selectedDayDate) return false;
      } else if (calendarMode === 'weekly') {
        if (log.date < weekRange.startDate || log.date > weekRange.endDate) return false;
      } else if (calendarMode === 'monthly') {
        const [y, m] = log.date.split('-').map(Number);
        if (y !== selectedYear || m !== selectedMonth) return false;
      } else if (calendarMode === 'custom') {
        if (log.date < customStartDate || log.date > customEndDate) return false;
      }

      // 2. Subject filter
      if (selectedSubject !== 'all' && log.subject !== selectedSubject) return false;

      // 3. Classroom filter (Strictly locked to homeroom room for homeroom teachers)
      if (isHomeroomOnly && homeroomClassroomId) {
        if (log.classroomId !== homeroomClassroomId) return false;
      } else if (selectedClassroom !== 'all' && log.classroomId !== selectedClassroom) {
        return false;
      }

      // 4. Search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchTeacher = log.teacherName.toLowerCase().includes(query);
        const matchTopic = log.topic.toLowerCase().includes(query);
        const matchClass = log.classroomName.toLowerCase().includes(query);
        const matchSubject = log.subject.toLowerCase().includes(query);
        if (!matchTeacher && !matchTopic && !matchClass && !matchSubject) return false;
      }

      return true;
    });
  }, [
    scopedLogs,
    calendarMode,
    selectedDayDate,
    weekRange,
    selectedYear,
    selectedMonth,
    customStartDate,
    customEndDate,
    selectedSubject,
    selectedClassroom,
    searchQuery,
    isHomeroomOnly,
    homeroomClassroomId,
  ]);

  // Summary statistics
  const stats = useMemo(() => {
    const totalPeriods = filteredLogs.length;
    let sumTotalStudents = 0;
    let sumPresentStudents = 0;
    let sumAbsentCount = 0;
    const teacherSet = new Set<string>();

    filteredLogs.forEach((l) => {
      sumTotalStudents += l.totalStudents;
      sumPresentStudents += l.presentStudents;
      sumAbsentCount += l.absentStudentIds.length;
      if (l.teacherName) teacherSet.add(l.teacherName);
    });

    const attendanceRate =
      sumTotalStudents > 0 ? Math.round((sumPresentStudents / sumTotalStudents) * 100) : 100;

    // Breakdown by subject
    const subjectMap: Record<string, number> = {};
    filteredLogs.forEach((l) => {
      subjectMap[l.subject] = (subjectMap[l.subject] || 0) + 1;
    });

    // Breakdown of absent students with subjects missed (SPECIAL REQUEST: ระบุวิชาที่ขาดเรียน)
    const absentStudentMap: Record<string, { count: number; subjects: Set<string> }> = {};
    filteredLogs.forEach((l) => {
      l.absentStudentNames.forEach((name) => {
        if (!absentStudentMap[name]) {
          absentStudentMap[name] = { count: 0, subjects: new Set() };
        }
        absentStudentMap[name].count += 1;
        absentStudentMap[name].subjects.add(l.subject);
      });
    });

    const topAbsentStudents = Object.entries(absentStudentMap)
      .map(([name, data]) => ({
        name,
        count: data.count,
        subjects: Array.from(data.subjects),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    return {
      totalPeriods,
      sumTotalStudents,
      sumPresentStudents,
      sumAbsentCount,
      attendanceRate,
      uniqueTeachers: teacherSet.size,
      subjectBreakdown: Object.entries(subjectMap).sort((a, b) => b[1] - a[1]),
      topAbsentStudents,
    };
  }, [filteredLogs]);

  // Re-sync single log (in-place update prevents duplicate rows)
  const handleResyncLog = async (log: TeachingLog) => {
    if (!accessToken || !config.spreadsheetId) {
      showToast('กรุณาเข้าสู่ระบบ Google และกำหนด Google Spreadsheet ก่อน', 'error');
      return;
    }
    setSyncingLogId(log.id);
    try {
      await updateTeachingLogInSheet(
        accessToken,
        config.spreadsheetId,
        log,
        config.sheetName || 'บันทึกการสอน'
      );
      const updated = { ...log, syncedToGoogleSheets: true };
      await onUpdateLog(updated, { skipSheetSync: true });
      if (selectedDetailLog?.id === log.id) {
        setSelectedDetailLog(updated);
      }
      showToast('อัปเดตข้อมูลลง Google Sheet สำเร็จแล้ว!');
    } catch (err: any) {
      showToast(`ซิงค์ไม่สำเร็จ: ${err.message}`, 'error');
    } finally {
      setSyncingLogId(null);
    }
  };

  // Batch sync all unsynced logs within current user's scope to Google Sheets
  const unsyncedLogs = useMemo(() => scopedLogs.filter((l) => !l.syncedToGoogleSheets), [scopedLogs]);
  const [isBatchSyncing, setIsBatchSyncing] = useState<boolean>(false);

  const handleBatchSyncAllToSheet = async () => {
    if (!accessToken || !config.spreadsheetId) {
      showToast('กรุณาลงชื่อเข้าใช้ Google และตั้งค่า Google Sheet ในเมนูตั้งค่าก่อน', 'error');
      return;
    }
    if (unsyncedLogs.length === 0) {
      showToast('ข้อมูลการสอนของครูทุกคนถูกซิงค์ลง Google Sheet ครบถ้วนแล้ว', 'info');
      return;
    }

    setIsBatchSyncing(true);
    let successCount = 0;
    for (const log of unsyncedLogs) {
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
      } catch (err: any) {
        console.warn('Batch sync log failed:', log.id, err);
      }
    }

    setIsBatchSyncing(false);
    if (successCount > 0) {
      showToast(`อัปเดตข้อมูลการสอนลง Google Sheet สำเร็จ ${successCount} คาบ!`);
    } else {
      showToast('ไม่สามารถซิงค์ข้อมูลลง Google Sheet ได้ โปรดตรวจสอบว่าได้เปิดสิทธิ์แชร์ชีตเป็น "ผู้แก้ไข" แล้วหรือยัง', 'error');
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (filteredLogs.length === 0) {
      showToast('ไม่มีข้อมูลที่ตรงตามเงื่อนไขสำหรับส่งออก', 'info');
      return;
    }

    const headers = [
      'วันที่',
      'เวลา',
      'คาบที่',
      'ช่วงเวลา',
      'ประเภท',
      'วิชา',
      'ห้องเรียน',
      'ครูผู้สอน',
      'นักเรียนทั้งหมด',
      'มาเรียน',
      'ขาดเรียน',
      'รายชื่อคนขาด',
      'หัวข้อเรื่อง',
    ];

    const rows = filteredLogs.map((l) => [
      `"${l.date}"`,
      `"${l.time}"`,
      `"${l.periodName}"`,
      `"${l.periodTime}"`,
      `"${l.teachingType === 'substitute' ? 'สอนแทน' : 'สอนปกติ'}"`,
      `"${l.subject}"`,
      `"${l.classroomName}"`,
      `"${l.teacherName}"`,
      l.totalStudents,
      l.presentStudents,
      l.absentStudentIds.length,
      `"${l.absentStudentNames.join(', ')}"`,
      `"${(l.topic || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const roomTag = targetClass ? `${targetClass.name}_` : '';
    link.download = `teaching_logs_${roomTag}${calendarMode}_${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const getLogRevisionMs = (log: TeachingLog) => {
    const iso = log.updatedAt || log.createdAt || '';
    const ts = iso ? new Date(iso).getTime() : 0;
    return Number.isFinite(ts) ? ts : 0;
  };

  const isSingleRoomDailyMatrix = calendarMode === 'daily' && effectiveClassroomId !== 'all';

  // Period-by-period rows when viewing a specific classroom on a single day
  const dailyPeriodSlots = useMemo(() => {
    return periods.map((period) => {
      const matchedLogs = filteredLogs
        .filter((l) => l.periodId === period.id)
        .sort((a, b) => getLogRevisionMs(b) - getLogRevisionMs(a));
      return {
        period,
        logs: matchedLogs,
      };
    });
  }, [filteredLogs, periods]);

  // Flat sorted list of all matching logs (used when viewing all rooms or multi-day ranges)
  const sortedFilteredLogs = useMemo(() => {
    return [...filteredLogs].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      if (a.periodId !== b.periodId) return a.periodId - b.periodId;
      const roomCmp = (a.classroomName || '').localeCompare(b.classroomName || '', 'th');
      if (roomCmp !== 0) return roomCmp;
      return getLogRevisionMs(b) - getLogRevisionMs(a);
    });
  }, [filteredLogs]);

  const summaryTableTitle = useMemo(() => {
    const roomSuffix = targetClass ? ` • ห้อง ${targetClass.name}` : ' • รวมทุกห้องเรียน';
    if (calendarMode === 'daily') {
      return `สรุปรายละเอียดการสอนประจำวัน (${selectedDayDate})${roomSuffix}`;
    }
    if (calendarMode === 'weekly') {
      return `สรุปรายละเอียดการสอนประจำสัปดาห์ (${weekRange.startDate} ถึง ${weekRange.endDate})${roomSuffix}`;
    }
    if (calendarMode === 'monthly') {
      return `สรุปรายละเอียดการสอนประจำเดือน ${thaiMonths[selectedMonth - 1]} ${selectedYear + 543}${roomSuffix}`;
    }
    if (calendarMode === 'custom') {
      return `สรุปรายละเอียดการสอนช่วงวันที่ ${customStartDate} ถึง ${customEndDate}${roomSuffix}`;
    }
    return `สรุปรายละเอียดการสอนทั้งหมดในระบบ${roomSuffix}`;
  }, [calendarMode, selectedDayDate, weekRange, selectedMonth, selectedYear, customStartDate, customEndDate, targetClass]);

  return (
    <div className="w-full max-w-4xl mx-auto space-y-4 pb-24">
      {/* Dashboard Top Header */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`p-1.5 rounded-lg ${
                isHomeroomOnly ? 'bg-indigo-100 text-indigo-700' : 'bg-blue-100 text-blue-700'
              }`}
            >
              <BarChart3 className="w-5 h-5" />
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-800">
                  {isHomeroomOnly
                    ? `แดชบอร์ดสรุปการสอนประจำชั้น ${targetClass?.name || ''}`
                    : isUnassignedHomeroomTester
                    ? 'แดชบอร์ดครูประจำชั้น (ไม่ระบุชั้น • ทดสอบระบบ)'
                    : 'แดชบอร์ดสรุปการเข้าสอน (Admin Dashboard)'}
                </h2>
                {isHomeroomOnly && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    <Lock className="w-3 h-3 text-indigo-600" />
                    <span>เฉพาะห้อง {targetClass?.name}</span>
                  </span>
                )}
                {isUnassignedHomeroomTester && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    <UserCheck className="w-3 h-3 text-blue-600" />
                    <span>บทบาทครูประจำชั้น (ทดสอบดูได้ทุกห้อง)</span>
                  </span>
                )}
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isHomeroomOnly
              ? `${config.schoolName} • สรุปสถิติการเรียนการสอนเฉพาะห้องเรียน ${targetClass?.name || ''} • ครูประจำชั้น: ${targetHomeroomTeacher?.name || currentTeacherName}`
              : isUnassignedHomeroomTester
              ? `${config.schoolName} • บัญชีทดสอบบทบาทครูประจำชั้น (${currentTeacherName}) • เลือกดูและพิมพ์รายงานได้ทุกห้องเรียน`
              : `${config.schoolName} • สรุปสถิติการสอน คัดกรองตามปฏิทิน และรายงานสรุป`}
          </p>
        </div>

        {/* Action Buttons: Refresh, Print Preview / Save as PDF & Google Sheet & CSV */}
        <div className="flex items-center flex-wrap gap-2">
          {onRefreshLogs && (
            <button
              type="button"
              onClick={handleRefreshDashboard}
              disabled={isRefreshingLogs}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl border border-slate-200 transition active:scale-95 cursor-pointer disabled:opacity-60"
              title="ดึงข้อมูลบันทึกการสอนและการปรับปรุงล่าสุดทันที"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isRefreshingLogs ? 'animate-spin' : ''}`} />
              <span>{isRefreshingLogs ? 'กำลังอัพเดต...' : 'รีเฟรชข้อมูลล่าสุด'}</span>
            </button>
          )}

          {/* PRIMARY ACTION 1: พิมพ์รายงาน / Print Preview */}
          <button
            type="button"
            onClick={() => openReportModal(effectiveClassroomId)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm transition active:scale-95 cursor-pointer"
            title={isHomeroomOnly && targetClass ? `เปิดหน้า Preview รายงานเฉพาะห้อง ${targetClass.name}` : 'เปิดหน้า Preview รายงานก่อนสั่ง Print หรือบันทึกเป็น PDF'}
          >
            <Printer className="w-4 h-4" />
            <span>{isHomeroomOnly && targetClass ? `พิมพ์รายงานห้อง ${targetClass.name} (A4)` : 'พิมพ์รายงาน / Preview (A4)'}</span>
          </button>

          {/* PRIMARY ACTION 2: Save as PDF */}
          <button
            type="button"
            onClick={() => openReportModal(effectiveClassroomId)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition active:scale-95 cursor-pointer"
            title={isHomeroomOnly && targetClass ? `บันทึกรายงานเฉพาะห้อง ${targetClass.name} เป็น PDF` : 'บันทึกรายงานสรุปเป็นไฟล์ PDF (A4)'}
          >
            <Download className="w-4 h-4" />
            <span>Save as PDF</span>
          </button>

          {config.spreadsheetUrl && (
            <a
              href={config.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-xs rounded-xl border border-emerald-200 transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Google Sheet</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}

          {unsyncedLogs.length > 0 && (
            <button
              type="button"
              onClick={handleBatchSyncAllToSheet}
              disabled={isBatchSyncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-bold text-xs rounded-xl shadow-sm transition active:scale-95 cursor-pointer"
              title="ส่งข้อมูลที่บันทึกไว้ของครูทุกคนลง Google Sheet ของแอดมินทันที"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBatchSyncing ? 'animate-spin' : ''}`} />
              <span>{isBatchSyncing ? 'กำลังซิงค์...' : `ซิงค์ลง Google Sheet (${unsyncedLogs.length} คาบ)`}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs rounded-xl shadow-sm transition active:scale-95 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Free Google Sheet Fallback Notice inside Dashboard (Admin only) */}
      {isAdmin && firestoreQuotaExhausted && (
        <div className="bg-gradient-to-r from-amber-50 to-emerald-50 border border-amber-300 rounded-2xl p-4 shadow-sm space-y-2 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="space-y-1.5 flex-1">
              <h3 className="font-bold text-sm text-amber-950">
                โหมดใช้งานฟรีผ่าน Google Sheet 100% (โควตาอ่านฟรี Firestore รายวันครบชั่วคราว)
              </h3>
              <p className="text-amber-900 leading-relaxed">
                {accessToken && config.spreadsheetId
                  ? 'ครูทุกคนยังบันทึกข้อมูลได้ตามปกติ • ระบบกำลังดึงข้อมูลสรุปรายวันและรายห้องจาก Google Sheet ของโรงเรียนมาแสดงให้อัตโนมัติฟรี โดยไม่เสียค่าใช้จ่ายรายเดือน (โควตา Firestore ฟรีจะรีเซ็ตใหม่ในวันถัดไป)'
                  : 'ครูทุกคนยังบันทึกข้อมูลได้ตามปกติ • กดปุ่ม "เชื่อม Google Sheet เพื่อดูข้อมูลฟรี" เพื่อดึงรายการที่ครูบันทึกทั้งหมดจาก Google Sheet มาแสดงบนแดชบอร์ดนี้ฟรีทันที'}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!accessToken && onGoogleSignIn && config.spreadsheetId && (
                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>เชื่อม Google Sheet เพื่อดูข้อมูลฟรี</span>
                  </button>
                )}
                {accessToken && onRefreshLogs && (
                  <button
                    type="button"
                    onClick={handleRefreshDashboard}
                    disabled={isRefreshingLogs}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingLogs ? 'animate-spin' : ''}`} />
                    <span>ดึงข้อมูลจาก Google Sheet ฟรีทันที</span>
                  </button>
                )}
                {config.spreadsheetUrl && (
                  <a
                    href={config.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-900 font-semibold rounded-xl border border-amber-300 transition"
                  >
                    <span>เปิด Google Sheet กลาง</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Calendar Filter Controls: รายวัน / รายสัปดาห์ / รายเดือน / กำหนดเอง */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-3">
        {/* Calendar Mode Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs">
            <span className="text-[11px] font-bold text-slate-700 px-1 flex items-center gap-1 flex-shrink-0">
              <Calendar className="w-3.5 h-3.5 text-blue-600" /> ปฏิทินแสดงผล:
            </span>

            <button
              type="button"
              onClick={() => setCalendarMode('daily')}
              className={`px-3 py-1.5 rounded-xl font-bold flex-shrink-0 transition cursor-pointer ${
                calendarMode === 'daily'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              รายวัน (Daily)
            </button>

            <button
              type="button"
              onClick={() => setCalendarMode('weekly')}
              className={`px-3 py-1.5 rounded-xl font-bold flex-shrink-0 transition cursor-pointer ${
                calendarMode === 'weekly'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              รายสัปดาห์ (Weekly)
            </button>

            <button
              type="button"
              onClick={() => setCalendarMode('monthly')}
              className={`px-3 py-1.5 rounded-xl font-bold flex-shrink-0 transition cursor-pointer ${
                calendarMode === 'monthly'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              รายเดือน (Monthly)
            </button>

            <button
              type="button"
              onClick={() => setCalendarMode('custom')}
              className={`px-3 py-1.5 rounded-xl font-bold flex-shrink-0 transition cursor-pointer ${
                calendarMode === 'custom'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              กำหนดช่วงเอง
            </button>

            <button
              type="button"
              onClick={() => setCalendarMode('all')}
              className={`px-3 py-1.5 rounded-xl font-bold flex-shrink-0 transition cursor-pointer ${
                calendarMode === 'all'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              ทั้งหมด (All)
            </button>
          </div>
        </div>

        {/* Detailed Calendar Sub-Selector based on Mode */}
        <div className="p-3 bg-slate-50/80 rounded-xl border border-slate-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          {/* Mode 1: DAILY PICKER */}
          {calendarMode === 'daily' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-600">เลือกวันที่:</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleShiftDay(-1)}
                  className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-600 cursor-pointer"
                  title="วันก่อนหน้า"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="date"
                  value={selectedDayDate}
                  onChange={(e) => setSelectedDayDate(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-slate-800 font-bold focus:ring-2 focus:ring-blue-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleShiftDay(1)}
                  className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-600 cursor-pointer"
                  title="วันถัดไป"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDayDate(getTodayDateStr())}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-blue-700 font-bold rounded-lg cursor-pointer"
              >
                วันนี้
              </button>

              <span className="text-blue-700 font-semibold pl-1">
                ({formatThaiDate(selectedDayDate)})
              </span>
            </div>
          )}

          {/* Mode 2: WEEKLY PICKER */}
          {calendarMode === 'weekly' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-600">สัปดาห์:</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleShiftWeek(-1)}
                  className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-600 cursor-pointer"
                  title="สัปดาห์ก่อนหน้า"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="date"
                  value={selectedWeekDate}
                  onChange={(e) => setSelectedWeekDate(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-slate-800 font-bold focus:ring-2 focus:ring-blue-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleShiftWeek(1)}
                  className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-600 cursor-pointer"
                  title="สัปดาห์ถัดไป"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSelectedWeekDate(getTodayDateStr())}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-blue-700 font-bold rounded-lg cursor-pointer"
              >
                สัปดาห์นี้
              </button>

              <span className="text-blue-700 font-bold pl-1">
                {weekRange.displayLabel}
              </span>
            </div>
          )}

          {/* Mode 3: MONTHLY PICKER (ANY MONTH / YEAR) */}
          {calendarMode === 'monthly' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-600">เดือน/ปี:</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleShiftMonth(-1)}
                  className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-600 cursor-pointer"
                  title="เดือนก่อนหน้า"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                {/* Month Dropdown */}
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-slate-800 font-bold focus:ring-2 focus:ring-blue-500 outline-none cursor-pointer"
                >
                  {thaiMonths.map((m, idx) => (
                    <option key={idx} value={idx + 1}>
                      {m}
                    </option>
                  ))}
                </select>

                {/* Year Dropdown */}
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-slate-800 font-bold focus:ring-2 focus:ring-blue-500 outline-none cursor-pointer"
                >
                  {[2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030].map((y) => (
                    <option key={y} value={y}>
                      พ.ศ. {y + 543} ({y})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => handleShiftMonth(1)}
                  className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-600 cursor-pointer"
                  title="เดือนถัดไป"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const curr = new Date();
                  setSelectedYear(curr.getFullYear());
                  setSelectedMonth(curr.getMonth() + 1);
                }}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-blue-700 font-bold rounded-lg cursor-pointer"
              >
                เดือนปัจจุบัน
              </button>

              <span className="text-blue-700 font-bold pl-1">
                (ประจำ{thaiMonths[selectedMonth - 1]} พ.ศ. {selectedYear + 543})
              </span>
            </div>
          )}

          {/* Mode 4: CUSTOM RANGE */}
          {calendarMode === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-600">ตั้งแต่วันที่:</span>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-slate-800 font-bold"
              />
              <span className="font-semibold text-slate-600">ถึงวันที่:</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-slate-800 font-bold"
              />
            </div>
          )}

          {/* Mode 5: ALL */}
          {calendarMode === 'all' && (
            <div className="text-slate-600 font-medium">
              {isHomeroomOnly && targetClass
                ? `แสดงข้อมูลบันทึกการสอนทั้งหมดของห้อง ${targetClass.name} (${scopedLogs.length} รายการ)`
                : `แสดงข้อมูลบันทึกการสอนทั้งหมดในระบบ (${scopedLogs.length} รายการ)`}
            </div>
          )}

          <div className="text-[11px] font-bold text-slate-500 self-end sm:self-auto">
            ผลลัพธ์: <span className="text-blue-700 font-bold">{filteredLogs.length}</span> คาบ
          </div>
        </div>

        {/* Secondary Filters (Search, Subject, Classroom) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="ค้นหาชื่อครู, เรื่องที่สอน..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-slate-800 focus:bg-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-800 focus:bg-white focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="all">-- ทุกวิชาที่สอน --</option>
              {subjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>

          <div>
            {isHomeroomOnly ? (
              <div className="w-full bg-indigo-50 border border-indigo-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-indigo-900 flex items-center justify-between gap-1 shadow-xs">
                <div className="flex items-center gap-1.5 truncate">
                  <Lock className="w-3.5 h-3.5 text-indigo-600 flex-shrink-0" />
                  <span className="truncate">ห้องประจำชั้น: {targetClass?.name}</span>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-200/70 text-indigo-800 font-bold whitespace-nowrap">
                  ล็อกเฉพาะห้อง
                </span>
              </div>
            ) : (
              <select
                value={selectedClassroom}
                onChange={(e) => setSelectedClassroom(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-800 focus:bg-white focus:outline-none focus:border-blue-500 cursor-pointer font-medium"
              >
                <option value="all">-- ทุกห้องเรียน (ป.1/1 - ม.3/2) --</option>
                {classrooms.map((c) => {
                  const teacher = teachers.find((t) => t.homeroomClassroomId === c.id);
                  const teacherName = teacher?.name || c.homeroomTeacherName;
                  return (
                    <option key={c.id} value={c.id}>
                      ห้อง {c.name} {teacherName ? `(ครู${teacherName.replace(/^(นางสาว|นาง|นาย)/, '')})` : ''}
                    </option>
                  );
                })}
              </select>
            )}
          </div>
        </div>

        {/* Selected Classroom Homeroom Teacher Info Banner */}
        {(isHomeroomOnly || selectedClassroom !== 'all') && targetClass && (() => {
          return (
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[10px]">
                  {targetClass.name}
                </span>
                <span className="text-slate-600">
                  ครูประจำชั้น: <b className="text-slate-900">{targetHomeroomTeacher?.name || targetClass.homeroomTeacherName || currentTeacherName || '-'}</b>
                  {targetHomeroomTeacher?.roleTitle ? ` (${targetHomeroomTeacher.roleTitle})` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => openReportModal(targetClass.id, calendarMode === 'weekly' ? 'weekly' : 'daily')}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition cursor-pointer self-start sm:self-auto text-[11px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>พิมพ์รายงาน{calendarMode === 'weekly' ? 'ประจำสัปดาห์' : 'ประจำวัน'}ห้อง {targetClass.name}</span>
              </button>
            </div>
          );
        })()}
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-semibold">คาบสอนที่บันทึก</span>
            <Clock className="w-4 h-4 text-blue-600" />
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-800">{stats.totalPeriods}</span>
            <span className="text-xs text-slate-500">คาบ</span>
          </div>
          <span className="text-[10px] text-blue-600 font-medium">
            จากครูผู้สอน {stats.uniqueTeachers} ท่าน
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-emerald-700 mb-1">
            <span className="text-xs font-semibold">อัตราการเข้าเรียน</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-bold text-emerald-700">{stats.attendanceRate}%</span>
          </div>
          <span className="text-[10px] text-slate-500 font-medium">
            มาเรียน {stats.sumPresentStudents}/{stats.sumTotalStudents} คนครั้ง
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-rose-700 mb-1">
            <span className="text-xs font-semibold">ยอดนักเรียนขาดเรียน</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-bold text-rose-700">{stats.sumAbsentCount}</span>
            <span className="text-xs text-slate-500">คนครั้ง</span>
          </div>
          <span className="text-[10px] text-rose-600 font-medium">
            {(stats.sumTotalStudents > 0
              ? (stats.sumAbsentCount / stats.sumTotalStudents) * 100
              : 0
            ).toFixed(1)}
            % ขาดเรียน
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-purple-700 mb-1">
            <span className="text-xs font-semibold">วิชาที่สอน</span>
            <BookOpen className="w-4 h-4 text-purple-600" />
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-bold text-purple-700">
              {stats.subjectBreakdown.length}
            </span>
            <span className="text-xs text-slate-500">รายวิชา</span>
          </div>
          <span className="text-[10px] text-slate-500 font-medium truncate">
            {stats.subjectBreakdown[0] ? `ยอดนิยม: ${stats.subjectBreakdown[0][0]}` : '-'}
          </span>
        </div>
      </div>

      {/* SPECIAL REQUEST: RADAR CHART - แสดงผลการสอนปกติและสอนแทนของครูแต่ละคน */}
      <TeacherRadarChart logs={filteredLogs} teachers={teachers} />

      {/* Summary Table of Recorded Teaching Logs (always reflects filtered & updated records) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50/50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span>{summaryTableTitle}</span>
            </h3>
            <p className="text-[11px] text-slate-500">
              แสดงข้อมูลการสอนจริงล่าสุด ({filteredLogs.length} คาบ) พร้อมวิชา ครูผู้สอน เรื่องที่สอน การมาเรียน หลักฐานภาพถ่าย และลายเซ็น
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => openReportModal(effectiveClassroomId)}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isHomeroomOnly && targetClass ? `พิมพ์รายงานห้อง ${targetClass.name} (A4)` : 'พิมพ์รายงาน / Preview (A4)'}</span>
            </button>
            <button
              type="button"
              onClick={() => openReportModal(effectiveClassroomId)}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save as PDF</span>
            </button>
          </div>
        </div>

        {/* Summary Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
              <tr>
                {!isSingleRoomDailyMatrix && calendarMode !== 'daily' && (
                  <th className="px-3 py-2.5">วันที่สอน</th>
                )}
                <th className="px-3 py-2.5">คาบที่ / เวลา</th>
                <th className="px-3 py-2.5">วิชา / ห้อง</th>
                <th className="px-3 py-2.5">ชื่อครูผู้สอน</th>
                <th className="px-3 py-2.5">เรื่องที่สอน (Topic)</th>
                <th className="px-3 py-2.5">นักเรียน (มา/ขาด)</th>
                <th className="px-2 py-2.5 text-center">หลักฐานภาพถ่าย</th>
                <th className="px-2 py-2.5 text-center">ลายเซ็น</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isSingleRoomDailyMatrix ? (
                dailyPeriodSlots.flatMap(({ period, logs: slotLogs }) => {
                  if (slotLogs.length === 0) {
                    return [
                      <tr key={`empty-${period.id}`} className="hover:bg-slate-50/40 text-slate-400">
                        <td className="px-3 py-3 font-semibold text-slate-600">
                          <span>{period.name}</span>
                          <span className="block text-[10px] text-slate-400">{period.time}</span>
                        </td>
                        <td colSpan={6} className="px-3 py-3 text-center italic text-[11px]">
                          ไม่มีการบันทึกการสอนในคาบนี้
                        </td>
                      </tr>,
                    ];
                  }

                  return slotLogs.map((log) => (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedDetailLog(log)}
                      className="hover:bg-blue-50/40 transition cursor-pointer"
                    >
                      <td className="px-3 py-3 font-bold text-slate-900">
                        <span className="text-blue-700">{log.periodName || period.name}</span>
                        <span className="block text-[10px] text-slate-500 font-normal">
                          {log.periodTime || period.time}
                        </span>
                      </td>

                      <td className="px-3 py-3">
                        <span className="font-bold text-slate-800 block">{log.subject}</span>
                        <span className="text-[10px] px-1.5 py-0.2 bg-blue-50 text-blue-700 rounded font-semibold border border-blue-200">
                          ห้อง {log.classroomName}
                        </span>
                      </td>

                      <td className="px-3 py-3">
                        <span className="font-bold text-slate-800 block">{log.teacherName}</span>
                        <span
                          className={`text-[9px] px-1.5 py-0.2 rounded font-semibold inline-block mt-0.5 ${
                            log.teachingType === 'substitute'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {log.teachingType === 'substitute'
                            ? `สอนแทน ${
                                log.substituteForTeacherName ? `(${log.substituteForTeacherName})` : ''
                              }`
                            : 'สอนปกติ'}
                        </span>
                      </td>

                      <td className="px-3 py-3 font-medium text-slate-800 max-w-xs truncate">
                        {log.topic || '-'}
                      </td>

                      <td className="px-3 py-3 align-top">
                        <span className="text-emerald-700 font-bold block">
                          มา {log.presentStudents}/{log.totalStudents}
                        </span>
                        {(log.absentStudentIds?.length > 0 || log.absentStudentNames?.length > 0) && (
                          <span className="text-rose-600 text-[10px] block whitespace-normal break-words leading-snug mt-0.5 max-w-[220px]">
                            ขาด {Math.max(log.absentStudentIds?.length || 0, log.absentStudentNames?.length || 0)} คน:{' '}
                            {log.absentStudentNames && log.absentStudentNames.length > 0
                              ? log.absentStudentNames.join(', ')
                              : `${log.absentStudentIds.length} คน`}
                          </span>
                        )}
                      </td>

                      <td className="px-2 py-3 text-center">
                        {log.photoUrl ? (
                          <div className="w-14 h-10 mx-auto rounded-lg overflow-hidden border border-slate-200 bg-slate-900 shadow-xs">
                            <img
                              src={log.photoUrl}
                              alt="หลักฐาน"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : (
                          <span className="text-slate-300 text-xs">-</span>
                        )}
                      </td>

                      <td className="px-2 py-3 text-center">
                        {log.signatureUrl ? (
                          <div className="w-14 h-9 mx-auto rounded border border-slate-200 bg-white p-0.5 flex items-center justify-center shadow-xs">
                            <img
                              src={log.signatureUrl}
                              alt="ลายเซ็น"
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        ) : (
                          <span className="text-slate-300 text-xs">-</span>
                        )}
                      </td>
                    </tr>
                  ));
                })
              ) : sortedFilteredLogs.length > 0 ? (
                sortedFilteredLogs.map((log) => (
                  <tr
                    key={log.id}
                    onClick={() => setSelectedDetailLog(log)}
                    className="hover:bg-blue-50/40 transition cursor-pointer"
                  >
                    {calendarMode !== 'daily' && (
                      <td className="px-3 py-3 text-slate-700 font-semibold whitespace-nowrap">
                        <span>{log.date}</span>
                        <span className="block text-[10px] text-slate-400 font-normal">
                          {log.time ? `${log.time} น.` : ''}
                        </span>
                      </td>
                    )}

                    <td className="px-3 py-3 font-bold text-slate-900 whitespace-nowrap">
                      <span className="text-blue-700">{log.periodName || `คาบที่ ${log.periodId}`}</span>
                      <span className="block text-[10px] text-slate-500 font-normal">
                        {log.periodTime || '-'}
                      </span>
                    </td>

                    <td className="px-3 py-3">
                      <span className="font-bold text-slate-800 block">{log.subject}</span>
                      <span className="text-[10px] px-1.5 py-0.2 bg-blue-50 text-blue-700 rounded font-semibold border border-blue-200">
                        ห้อง {log.classroomName}
                      </span>
                    </td>

                    <td className="px-3 py-3">
                      <span className="font-bold text-slate-800 block">{log.teacherName}</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.2 rounded font-semibold inline-block mt-0.5 ${
                          log.teachingType === 'substitute'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {log.teachingType === 'substitute'
                          ? `สอนแทน ${
                              log.substituteForTeacherName ? `(${log.substituteForTeacherName})` : ''
                            }`
                          : 'สอนปกติ'}
                      </span>
                    </td>

                    <td className="px-3 py-3 font-medium text-slate-800 max-w-xs truncate">
                      {log.topic || '-'}
                    </td>

                    <td className="px-3 py-3 align-top">
                      <span className="text-emerald-700 font-bold block">
                        มา {log.presentStudents}/{log.totalStudents}
                      </span>
                      {(log.absentStudentIds?.length > 0 || log.absentStudentNames?.length > 0) && (
                        <span className="text-rose-600 text-[10px] block whitespace-normal break-words leading-snug mt-0.5 max-w-[220px]">
                          ขาด {Math.max(log.absentStudentIds?.length || 0, log.absentStudentNames?.length || 0)} คน:{' '}
                          {log.absentStudentNames && log.absentStudentNames.length > 0
                            ? log.absentStudentNames.join(', ')
                            : `${log.absentStudentIds.length} คน`}
                        </span>
                      )}
                    </td>

                    <td className="px-2 py-3 text-center">
                      {log.photoUrl ? (
                        <div className="w-14 h-10 mx-auto rounded-lg overflow-hidden border border-slate-200 bg-slate-900 shadow-xs">
                          <img
                            src={log.photoUrl}
                            alt="หลักฐาน"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : (
                        <span className="text-slate-300 text-xs">-</span>
                      )}
                    </td>

                    <td className="px-2 py-3 text-center">
                      {log.signatureUrl ? (
                        <div className="w-14 h-9 mx-auto rounded border border-slate-200 bg-white p-0.5 flex items-center justify-center shadow-xs">
                          <img
                            src={log.signatureUrl}
                            alt="ลายเซ็น"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      ) : (
                        <span className="text-slate-300 text-xs">-</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={calendarMode !== 'daily' ? 8 : 7}
                    className="px-4 py-8 text-center text-slate-400 italic text-xs"
                  >
                    ยังไม่มีข้อมูลบันทึกการสอนที่ตรงตามเงื่อนไขที่เลือก
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Visual Analytics Row: Subject breakdown & Frequent Absent Students */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Subject breakdown */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
          <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-blue-600" />
            สถิติจำนวนคาบแยกตามรายวิชา
          </h3>
          {stats.subjectBreakdown.length > 0 ? (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {stats.subjectBreakdown.map(([subj, count]) => {
                const percent = Math.round((count / (stats.totalPeriods || 1)) * 100);
                return (
                  <div key={subj} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">{subj}</span>
                      <span className="text-slate-500">
                        {count} คาบ ({percent}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full transition-all"
                        style={{ width: `${percent}%` }}
                      ></div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-6 text-center">ไม่มีข้อมูลบันทึกในเงื่อนไขนี้</p>
          )}
        </div>

        {/* Top Absent Students */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
          <h3 className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            นักเรียนที่ขาดเรียนสูงสุด (ต้องการการดูแล)
          </h3>
          {stats.topAbsentStudents.length > 0 ? (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {stats.topAbsentStudents.map((item, idx) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-rose-50/70 border border-rose-100 text-xs gap-2"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-full bg-rose-200 text-rose-800 text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <span className="font-bold text-slate-800 block truncate">{item.name}</span>
                      <span className="text-[10px] text-slate-500 block">
                        วิชาที่ขาด: <span className="text-rose-700 font-semibold">{item.subjects.join(', ')}</span>
                      </span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-rose-200 text-rose-800 font-bold text-[11px] flex-shrink-0 whitespace-nowrap">
                    ขาด {item.count} คาบ
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-emerald-600">
              <CheckCircle2 className="w-6 h-6 mx-auto mb-1 text-emerald-500" />
              ยอดเยี่ยม! ไม่มีรายการนักเรียนขาดเรียนในช่วงนี้
            </div>
          )}
        </div>
      </div>

      {/* Detail Modal (live synced via activeDetailLog) */}
      {activeDetailLog && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white w-full max-w-lg rounded-3xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs text-blue-600 font-bold">
                  {activeDetailLog.periodName} • {activeDetailLog.periodTime}
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {activeDetailLog.subject} (ห้อง {activeDetailLog.classroomName})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailLog(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Teaching Details */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50">
                <span className="text-[10px] text-slate-400 block">ครูผู้สอน</span>
                <span className="font-bold text-slate-800">{activeDetailLog.teacherName}</span>
                {activeDetailLog.teachingType === 'substitute' && (
                  <span className="text-[10px] text-amber-700 block font-semibold">
                    (สอนแทน: {activeDetailLog.substituteForTeacherName || '-'})
                  </span>
                )}
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50">
                <span className="text-[10px] text-slate-400 block">วันเวลาบันทึก</span>
                <span className="font-bold text-slate-800">
                  {activeDetailLog.date} ({activeDetailLog.time} น.)
                </span>
              </div>
            </div>

            {/* Topic */}
            <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 text-xs">
              <span className="text-[10px] font-bold text-blue-700 block mb-0.5">
                หัวข้อเรื่องที่สอน (Topic):
              </span>
              <p className="text-slate-900 font-semibold">{activeDetailLog.topic || '-'}</p>
            </div>

            {/* Attendance & Absent List */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
              <div className="flex justify-between font-semibold">
                <span>นักเรียนทั้งหมด: {activeDetailLog.totalStudents} คน</span>
                <span className="text-emerald-600">
                  มาเรียน: {activeDetailLog.presentStudents} คน
                </span>
                <span className="text-rose-600">
                  ขาด: {activeDetailLog.absentStudentIds.length} คน
                </span>
              </div>

              {activeDetailLog.absentStudentNames.length > 0 ? (
                <div>
                  <span className="text-[10px] text-rose-600 font-semibold block mb-1">
                    รายชื่อนักเรียนที่ขาดเรียน:
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {activeDetailLog.absentStudentNames.map((name, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 bg-rose-100 text-rose-800 rounded-md text-[11px]"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <span className="text-emerald-600 text-[11px] block">
                  ✓ นักเรียนมาเรียนครบทุกคน
                </span>
              )}
            </div>

            {/* Classroom Photo */}
            <div>
              <span className="text-[11px] font-bold text-slate-700 block mb-1">
                รูปถ่ายบรรยากาศในห้องเรียน (ยืนยันสอนจริง):
              </span>
              {activeDetailLog.photoUrl ? (
                <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm max-h-56">
                  <img
                    src={activeDetailLog.photoUrl}
                    alt="บรรยากาศการสอน"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="p-4 bg-slate-100 text-slate-400 rounded-xl text-center text-xs">
                  ไม่มีรูปถ่ายบรรยากาศในคาบนี้
                </div>
              )}
            </div>

            {/* Teacher Signature */}
            <div>
              <span className="text-[11px] font-bold text-slate-700 block mb-1">
                ลายเซ็นครูผู้สอน:
              </span>
              {activeDetailLog.signatureUrl ? (
                <div className="h-24 bg-white border border-slate-200 rounded-xl p-2 flex items-center justify-center">
                  <img
                    src={activeDetailLog.signatureUrl}
                    alt="ลายเซ็น"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ) : (
                <div className="p-3 bg-slate-100 text-slate-400 rounded-xl text-center text-xs">
                  ไม่มีลายเซ็น
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              {deleteConfirmLogId === activeDetailLog.id ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-rose-700 font-semibold">ยืนยันลบ?</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const targetId = activeDetailLog.id;
                      setSelectedDetailLog(null);
                      setDeleteConfirmLogId(null);
                      const result = await onDeleteLog(targetId);
                      if (result && typeof result === 'object' && 'sheetDeleted' in result && result.sheetDeleted) {
                        showToast('ลบบันทึกการสอนในระบบแอดมินและ Google Sheet แล้ว');
                      } else {
                        showToast('ลบบันทึกการสอนในระบบแอดมินแล้ว (ส่งคำสั่งลบเข้าคิว Google Sheet อัตโนมัติ)');
                      }
                    }}
                    className="text-xs px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold cursor-pointer"
                  >
                    ลบทันที
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmLogId(null)}
                    className="text-xs px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setDeleteConfirmLogId(activeDetailLog.id)}
                  className="text-xs text-rose-600 hover:text-rose-700 font-medium px-2 py-1 cursor-pointer"
                >
                  ลบบันทึกคาบนี้
                </button>
              )}

              <div className="flex gap-2">
                {!activeDetailLog.syncedToGoogleSheets && (
                  <button
                    type="button"
                    onClick={() => handleResyncLog(activeDetailLog)}
                    disabled={syncingLogId === activeDetailLog.id}
                    className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    ซิงค์ Google Sheet
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedDetailLog(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Official A4 Printable PDF Modal (TH Sarabun) */}
      {a4ModalOpen && (
        <Suspense fallback={null}>
          <DailyReportA4Modal
            isOpen={a4ModalOpen}
            onClose={() => setA4ModalOpen(false)}
            selectedDate={calendarMode === 'weekly' ? selectedWeekDate : selectedDayDate}
            logs={scopedLogs}
            periods={periods}
            teachers={teachers}
            classrooms={classrooms}
            initialClassroomId={isHomeroomOnly && homeroomClassroomId ? homeroomClassroomId : a4ModalClassroomId}
            initialMode={a4ModalMode}
            lockedClassroomId={isHomeroomOnly ? homeroomClassroomId : undefined}
            isHomeroomOnly={isHomeroomOnly}
            config={config}
            onRefreshLogs={onRefreshLogs}
          />
        </Suspense>
      )}

      {/* Floating Toast Notification */}
      {dashboardToast && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm animate-bounce">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl text-sm font-semibold text-white flex items-center gap-2 border ${
              dashboardToast.type === 'error'
                ? 'bg-rose-600 border-rose-700'
                : dashboardToast.type === 'info'
                ? 'bg-blue-600 border-blue-700'
                : 'bg-emerald-600 border-emerald-700'
            }`}
          >
            <span>{dashboardToast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
};
