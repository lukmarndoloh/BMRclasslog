import React, { useState, useEffect, useMemo } from 'react';
import {
  Printer,
  Download,
  X,
  Calendar,
  Clock,
  School,
  Loader2,
  CheckCircle2,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Layers,
  BookOpen,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { TeachingLog, AppConfig, Period, Teacher, Classroom } from '../types';
import { deduplicateTeachers } from '../data/initialData';
import { openPrinterSelectionPopup } from '../utils/printReport';
import signatureLukmarn from '../assets/signature_lukmarn.png';
import schoolLogo from '../assets/school_logo.png';

interface DailyReportA4ModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDate: string;
  logs: TeachingLog[];
  periods: Period[];
  teachers?: Teacher[];
  classrooms?: Classroom[];
  initialClassroomId?: string;
  initialMode?: 'daily' | 'weekly';
  lockedClassroomId?: string;
  isHomeroomOnly?: boolean;
  config: AppConfig;
  onRefreshLogs?: () => Promise<void>;
}

export const DailyReportA4Modal: React.FC<DailyReportA4ModalProps> = ({
  isOpen,
  onClose,
  selectedDate,
  logs,
  periods,
  teachers = [],
  classrooms = [],
  initialClassroomId = 'all',
  initialMode = 'daily',
  lockedClassroomId,
  isHomeroomOnly = false,
  config,
  onRefreshLogs,
}) => {
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [downloadSuccess, setDownloadSuccess] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [printFallbackOpen, setPrintFallbackOpen] = useState<boolean>(false);

  // Report Mode: Daily (รายวัน) vs Weekly (รายสัปดาห์)
  const [reportMode, setReportMode] = useState<'daily' | 'weekly'>(initialMode);
  // Active Date Filter (Admin can choose any date)
  const [currentDate, setCurrentDate] = useState<string>(selectedDate || new Date().toISOString().split('T')[0]);
  // Selected Classroom Filter (all or specific room like p1_1, m3_2)
  const [selectedClassroomId, setSelectedClassroomId] = useState<string>(
    isHomeroomOnly && lockedClassroomId ? lockedClassroomId : initialClassroomId || 'all'
  );
  const effectiveClassroomId = isHomeroomOnly && lockedClassroomId ? lockedClassroomId : selectedClassroomId;
  const scopedLogs = useMemo(
    () => (isHomeroomOnly && lockedClassroomId ? logs.filter((l) => l.classroomId === lockedClassroomId) : logs),
    [logs, isHomeroomOnly, lockedClassroomId]
  );

  // Sorted teachers: homeroom teachers first (ป.1/1 - ม.3/2), then general teachers
  const orderedAllTeachers = useMemo(() => deduplicateTeachers(teachers), [teachers]);

  // Homeroom teachers: strictly the 18 official homeroom teachers in classroom order, deduplicated
  const homeroomTeachers = useMemo(() => {
    const seen = new Set<string>();
    const list: Teacher[] = [];
    orderedAllTeachers.forEach((t) => {
      if (t.homeroomClassroomId) {
        const clean = t.name.replace(/^(นางสาว|นาง|นาย|ว่าที่ร้อยตรี|ดร\.|ครู)/, '').trim();
        if (!seen.has(clean) && !seen.has(t.homeroomClassroomId)) {
          seen.add(clean);
          seen.add(t.homeroomClassroomId);
          list.push(t);
        }
      }
    });
    return list;
  }, [orderedAllTeachers]);

  // Selected Homeroom teacher for signature/preparer
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const wasOpenRef = React.useRef<boolean>(false);

  // Sync state strictly when modal opens & refresh latest logs in background
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      if (selectedDate) setCurrentDate(selectedDate);
      if (initialMode) setReportMode(initialMode);
      const targetRoom = isHomeroomOnly && lockedClassroomId ? lockedClassroomId : initialClassroomId || 'all';
      setSelectedClassroomId(targetRoom);

      if (targetRoom !== 'all') {
        const matched = teachers.find((t) => t.homeroomClassroomId === targetRoom);
        if (matched) {
          setSelectedTeacherId(matched.id);
        }
      } else {
        const adminTeacher = teachers.find((t) => t.id === 't-admin') || teachers[0];
        setSelectedTeacherId(adminTeacher?.id || '');
      }

      if (onRefreshLogs) {
        onRefreshLogs().catch(() => {});
      }
    } else if (!isOpen) {
      wasOpenRef.current = false;
    }
  }, [isOpen, selectedDate, initialClassroomId, initialMode, isHomeroomOnly, lockedClassroomId, teachers, onRefreshLogs]);

  // Enforce lock if homeroom-only prop changes while open
  useEffect(() => {
    if (isOpen && isHomeroomOnly && lockedClassroomId) {
      setSelectedClassroomId(lockedClassroomId);
      const matched = teachers.find((t) => t.homeroomClassroomId === lockedClassroomId);
      if (matched) setSelectedTeacherId(matched.id);
    }
  }, [isOpen, isHomeroomOnly, lockedClassroomId, teachers]);

  // Handle classroom change: auto switch homeroom teacher
  const handleClassroomChange = (roomId: string) => {
    if (isHomeroomOnly && lockedClassroomId) return;
    setSelectedClassroomId(roomId);
    if (roomId !== 'all') {
      const match = teachers.find((t) => t.homeroomClassroomId === roomId);
      if (match) {
        setSelectedTeacherId(match.id);
      } else {
        setSelectedTeacherId('');
      }
    } else {
      const adminTeacher = teachers.find((t) => t.id === 't-admin') || teachers[0];
      if (adminTeacher) setSelectedTeacherId(adminTeacher.id);
    }
  };

  // Helper: Format Date string to Date object
  const parseDate = (dStr: string): Date => {
    const [y, m, d] = dStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  const formatDateStr = (date: Date): string => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  // Quick Day/Week shift navigation
  const shiftDate = (amount: number) => {
    const curr = parseDate(currentDate);
    curr.setDate(curr.getDate() + amount);
    setCurrentDate(formatDateStr(curr));
  };

  const setDateToToday = () => {
    setCurrentDate(formatDateStr(new Date()));
  };

  // Calculate Monday to Friday of the week containing currentDate
  const weekDays = useMemo(() => {
    const curr = parseDate(currentDate);
    const day = curr.getDay(); // 0 Sun, 1 Mon, ... 6 Sat
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(curr);
    monday.setDate(curr.getDate() + diffToMonday);

    const thaiDays = ['วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์'];
    const thaiMonthsShort = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const thaiMonthsFull = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

    const days = [];
    for (let i = 0; i < 5; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      days.push({
        dateStr: formatDateStr(d),
        dayName: thaiDays[i],
        shortDate: `${d.getDate()} ${thaiMonthsShort[d.getMonth()]} ${d.getFullYear() + 543}`,
        fullDateThai: `${thaiDays[i]}ที่ ${d.getDate()} ${thaiMonthsFull[d.getMonth()]} ${d.getFullYear() + 543}`,
        dayNumber: d.getDate(),
        monthIndex: d.getMonth(),
        yearBuddhist: d.getFullYear() + 543,
      });
    }
    return days;
  }, [currentDate]);

  // Week range Thai description
  const weekRangeThaiText = useMemo(() => {
    if (weekDays.length < 5) return '';
    const start = weekDays[0];
    const end = weekDays[4];
    const thaiMonthsFull = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

    if (start.monthIndex === end.monthIndex) {
      return `วันจันทร์ที่ ${start.dayNumber} - วันศุกร์ที่ ${end.dayNumber} ${thaiMonthsFull[start.monthIndex]} ${start.yearBuddhist}`;
    }
    return `วันจันทร์ที่ ${start.dayNumber} ${thaiMonthsFull[start.monthIndex]} - วันศุกร์ที่ ${end.dayNumber} ${thaiMonthsFull[end.monthIndex]} ${end.yearBuddhist}`;
  }, [weekDays]);

  const selectedClass = classrooms.find((c) => c.id === effectiveClassroomId);

  // Selected Homeroom teacher object (strictly aligned with effectiveClassroomId)
  const currentHomeroomTeacher = useMemo(() => {
    if (effectiveClassroomId !== 'all') {
      const match = teachers.find((t) => t.homeroomClassroomId === effectiveClassroomId);
      if (match) return match;
      if (selectedClass?.homeroomTeacherName) {
        const cleanTarget = selectedClass.homeroomTeacherName
          .replace(/^(นางสาว|นาง|นาย|ว่าที่ร้อยตรี|ดร\.|ครู)/, '')
          .trim();
        const matchByName = teachers.find(
          (t) =>
            t.name.replace(/^(นางสาว|นาง|นาย|ว่าที่ร้อยตรี|ดร\.|ครู)/, '').trim() === cleanTarget
        );
        if (matchByName) return matchByName;
        return {
          id: `hr-${selectedClass.id}`,
          name: selectedClass.homeroomTeacherName,
          homeroomClassroomId: selectedClass.id,
          homeroomClassName: selectedClass.name,
          roleTitle: `ครูประจำชั้น ${selectedClass.name}`,
        } as Teacher;
      }
    }
    return teachers.find((t) => t.id === selectedTeacherId) || teachers.find((t) => t.id === 't-admin') || teachers[0];
  }, [effectiveClassroomId, selectedTeacherId, teachers, selectedClass]);

  const homeroomRoleTitle =
    effectiveClassroomId === 'all'
      ? currentHomeroomTeacher?.roleTitle || 'ผู้จัดทำรายงานฝ่ายวิชาการ'
      : currentHomeroomTeacher?.roleTitle ||
        (selectedClass ? `ครูประจำชั้น ${selectedClass.name}` : 'ครูประจำชั้น');

  const selectedClassroomName = selectedClass
    ? `ชั้น ${selectedClass.name}`
    : effectiveClassroomId === 'all'
    ? 'ทุกชั้นเรียน (รวมทั้งโรงเรียน)'
    : currentHomeroomTeacher?.homeroomClassName
    ? `ชั้น ${currentHomeroomTeacher.homeroomClassName}`
    : 'ทุกชั้นเรียน';

  // Format date to Thai format
  const formatThaiDate = (dateStr: string) => {
    try {
      const [y, m, d] = dateStr.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      return date.toLocaleDateString('th-TH', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const getLogRevisionMs = (log: TeachingLog) => {
    const iso = log.updatedAt || log.createdAt || '';
    const ts = iso ? new Date(iso).getTime() : 0;
    return Number.isFinite(ts) ? ts : 0;
  };

  // Filter logs for selected day (newest revision first on ties)
  const dayLogs = useMemo(() => {
    return scopedLogs
      .filter((l) => l.date === currentDate && (effectiveClassroomId === 'all' || l.classroomId === effectiveClassroomId))
      .sort((a, b) => {
        if (a.periodId !== b.periodId) return a.periodId - b.periodId;
        const roomCmp = (a.classroomName || '').localeCompare(b.classroomName || '', 'th');
        if (roomCmp !== 0) return roomCmp;
        return getLogRevisionMs(b) - getLogRevisionMs(a);
      });
  }, [scopedLogs, currentDate, effectiveClassroomId]);

  // Filter logs for selected week (newest revision first on ties)
  const weekDateSet = useMemo(() => new Set(weekDays.map((w) => w.dateStr)), [weekDays]);
  const weeklyLogs = useMemo(() => {
    return scopedLogs
      .filter((l) => weekDateSet.has(l.date) && (effectiveClassroomId === 'all' || l.classroomId === effectiveClassroomId))
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        if (a.periodId !== b.periodId) return a.periodId - b.periodId;
        const roomCmp = (a.classroomName || '').localeCompare(b.classroomName || '', 'th');
        if (roomCmp !== 0) return roomCmp;
        return getLogRevisionMs(b) - getLogRevisionMs(a);
      });
  }, [scopedLogs, weekDateSet, effectiveClassroomId]);

  if (!isOpen) return null;

  const handleDownloadPdf = async () => {
    const element = document.getElementById('a4-printable-report');
    if (!element) return;
    setIsGeneratingPdf(true);
    setDownloadSuccess(false);

    try {
      const scrollContainer = document.getElementById('daily-report-modal-scroll');
      if (scrollContainer) scrollContainer.scrollTop = 0;
      window.scrollTo(0, 0);

      await new Promise((r) => setTimeout(r, 80));

      // Measure breakable row/block positions BEFORE rendering canvas
      const rootRect = element.getBoundingClientRect();
      const rootWidth = rootRect.width || element.offsetWidth || 1100;

      const letterheadEl = element.querySelector('#a4-report-letterhead');
      const letterheadRect = letterheadEl ? letterheadEl.getBoundingClientRect() : null;
      const theadEl = element.querySelector('thead');
      const theadRect = theadEl ? theadEl.getBoundingClientRect() : null;
      const tbodyEl = element.querySelector('tbody');
      const tbodyRect = tbodyEl ? tbodyEl.getBoundingClientRect() : null;

      const breakBlocks: Array<{ top: number; bottom: number; isTableRow: boolean }> = [];
      element.querySelectorAll('thead, tbody tr, .pdf-keep-together').forEach((node) => {
        const r = node.getBoundingClientRect();
        if (r.height > 0) {
          breakBlocks.push({
            top: r.top - rootRect.top,
            bottom: r.bottom - rootRect.top,
            isTableRow: node.tagName.toLowerCase() === 'tr' && Boolean(node.closest('tbody')),
          });
        }
      });

      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas-pro'),
        import('jspdf'),
      ]);

      let sourceCanvas: HTMLCanvasElement;
      try {
        sourceCanvas = await html2canvas(element, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          windowWidth: 1200,
          scrollX: 0,
          scrollY: 0,
          x: 0,
          y: 0,
        });
      } catch (proErr) {
        console.warn('html2canvas-pro failed, using fallback:', proErr);
        const { toJpeg } = await import('html-to-image');
        const fallbackDataUrl = await toJpeg(element, {
          quality: 0.95,
          backgroundColor: '#ffffff',
          pixelRatio: 2,
        });
        const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = reject;
          im.src = fallbackDataUrl;
        });
        const fallbackCanvas = document.createElement('canvas');
        fallbackCanvas.width = imgEl.naturalWidth || imgEl.width;
        fallbackCanvas.height = imgEl.naturalHeight || imgEl.height;
        const fCtx = fallbackCanvas.getContext('2d');
        fCtx?.drawImage(imgEl, 0, 0);
        sourceCanvas = fallbackCanvas;
      }

      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidthMm = pdf.internal.pageSize.getWidth(); // 297mm
      const pageHeightMm = pdf.internal.pageSize.getHeight(); // 210mm
      const marginX = 6;
      const marginY = 7;
      const contentWidthMm = pageWidthMm - marginX * 2; // 285mm
      const maxContentHeightMm = pageHeightMm - marginY * 2; // 196mm

      const domToCanvasScale = sourceCanvas.width / rootWidth;
      const canvasPxPerMm = sourceCanvas.width / contentWidthMm;
      const maxPageCanvasPx = Math.floor(maxContentHeightMm * canvasPxPerMm);

      // Capture full Page 1 letterhead band so Page 2+ gets the exact same header as Page 1
      const letterheadTopPx = letterheadRect
        ? Math.max(0, Math.floor((letterheadRect.top - rootRect.top) * domToCanvasScale))
        : 0;
      const letterheadHeightPx = letterheadRect
        ? Math.max(0, Math.ceil(letterheadRect.height * domToCanvasScale))
        : 0;

      // Capture thead band so Page 2+ also repeats table column headers when splitting across a table
      const theadTopPx = theadRect ? Math.max(0, Math.floor((theadRect.top - rootRect.top) * domToCanvasScale)) : 0;
      const theadHeightPx = theadRect ? Math.max(0, Math.ceil(theadRect.height * domToCanvasScale)) : 0;
      const tbodyTopPx = tbodyRect ? Math.floor((tbodyRect.top - rootRect.top) * domToCanvasScale) : 0;
      const tbodyBottomPx = tbodyRect ? Math.ceil((tbodyRect.bottom - rootRect.top) * domToCanvasScale) : 0;

      const scaledBlocks = breakBlocks
        .map((b) => ({
          top: Math.max(0, Math.floor(b.top * domToCanvasScale)),
          bottom: Math.min(sourceCanvas.height, Math.ceil(b.bottom * domToCanvasScale)),
          isTableRow: b.isTableRow,
        }))
        .sort((a, b) => a.bottom - b.bottom);

      // Build clean non-overlapping page slices snapped to row/block boundaries
      interface PageSlice {
        startY: number;
        endY: number;
        repeatLetterhead: boolean;
        repeatTableHeader: boolean;
      }
      const slices: PageSlice[] = [];
      let cursorY = 0;
      const letterheadGapPx = Math.round(12 * domToCanvasScale);

      while (cursorY < sourceCanvas.height) {
        const isFirstPage = slices.length === 0;
        const repeatLetterhead = !isFirstPage && letterheadHeightPx > 0;
        const cutInsideTable =
          !isFirstPage && theadHeightPx > 0 && cursorY >= tbodyTopPx && cursorY < tbodyBottomPx - 4;
        const headerReservePx =
          (repeatLetterhead ? letterheadHeightPx + letterheadGapPx : 0) +
          (cutInsideTable ? theadHeightPx : 0);
        const availablePx = Math.max(120, maxPageCanvasPx - headerReservePx);
        const limitY = cursorY + availablePx;

        if (sourceCanvas.height <= limitY) {
          slices.push({
            startY: cursorY,
            endY: sourceCanvas.height,
            repeatLetterhead,
            repeatTableHeader: cutInsideTable,
          });
          break;
        }

        // Snap page break to the bottom of the last complete block that fits within limitY
        let bestCutY = -1;
        for (const blk of scaledBlocks) {
          if (blk.bottom > cursorY + 40 && blk.bottom <= limitY) {
            bestCutY = blk.bottom;
          }
        }

        if (bestCutY <= cursorY) {
          bestCutY = Math.min(sourceCanvas.height, limitY);
        }

        slices.push({
          startY: cursorY,
          endY: bestCutY,
          repeatLetterhead,
          repeatTableHeader: cutInsideTable,
        });
        cursorY = bestCutY;
      }

      const totalPages = Math.max(1, slices.length);

      slices.forEach((slice, idx) => {
        if (idx > 0) {
          pdf.addPage('a4', 'landscape');
        }

        const bodyHeightPx = Math.max(1, slice.endY - slice.startY);
        const repeatedLetterheadPx = slice.repeatLetterhead ? letterheadHeightPx : 0;
        const repeatedLetterheadGap = slice.repeatLetterhead ? letterheadGapPx : 0;
        const repeatedTableHeaderPx = slice.repeatTableHeader ? theadHeightPx : 0;
        const combinedHeightPx =
          repeatedLetterheadPx + repeatedLetterheadGap + repeatedTableHeaderPx + bodyHeightPx;

        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = sourceCanvas.width;
        pageCanvas.height = combinedHeightPx;
        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);

          let drawY = 0;

          if (slice.repeatLetterhead && letterheadHeightPx > 0) {
            ctx.drawImage(
              sourceCanvas,
              0,
              letterheadTopPx,
              sourceCanvas.width,
              letterheadHeightPx,
              0,
              drawY,
              sourceCanvas.width,
              letterheadHeightPx
            );
            drawY += letterheadHeightPx + letterheadGapPx;
          }

          if (slice.repeatTableHeader && theadHeightPx > 0) {
            ctx.drawImage(
              sourceCanvas,
              0,
              theadTopPx,
              sourceCanvas.width,
              theadHeightPx,
              0,
              drawY,
              sourceCanvas.width,
              theadHeightPx
            );
            drawY += theadHeightPx;
          }

          ctx.drawImage(
            sourceCanvas,
            0,
            slice.startY,
            sourceCanvas.width,
            bodyHeightPx,
            0,
            drawY,
            sourceCanvas.width,
            bodyHeightPx
          );
        }

        const pageImgData = pageCanvas.toDataURL('image/jpeg', 0.94);
        const renderHeightMm = (pageCanvas.height * contentWidthMm) / pageCanvas.width;
        const topOffsetMm =
          totalPages === 1 && renderHeightMm < maxContentHeightMm
            ? Math.max(marginY, (pageHeightMm - renderHeightMm) / 2)
            : marginY;

        pdf.addImage(pageImgData, 'JPEG', marginX, topOffsetMm, contentWidthMm, Math.min(renderHeightMm, maxContentHeightMm));

        if (totalPages > 1) {
          pdf.setFontSize(8);
          pdf.setTextColor(100, 116, 139);
          pdf.text(`${idx + 1} / ${totalPages}`, pageWidthMm - marginX - 10, pageHeightMm - 3);
        }
      });

      const modeLabel = reportMode === 'weekly' ? 'รายสัปดาห์' : 'รายวัน';
      const roomLabel = selectedClass ? `ห้อง${selectedClass.name}` : 'รวมทุกห้อง';
      pdf.save(`รายงานการสอน_${modeLabel}_${roomLabel}_${currentDate}.pdf`);

      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 4000);
    } catch (err) {
      console.error('Error generating PDF:', err);
      handlePrint();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handlePrint = () => {
    const modeLabel = reportMode === 'weekly' ? 'รายสัปดาห์' : 'รายวัน';
    const roomLabel = selectedClass ? `ห้อง${selectedClass.name}` : 'รวมทุกห้อง';
    openPrinterSelectionPopup({
      elementId: 'a4-printable-report',
      documentTitle: `รายงานสรุปการสอน_${modeLabel}_${roomLabel}_${currentDate}`,
      orientation: 'landscape',
      marginMm: '6mm 8mm',
      repeatHeaderElementId: 'a4-report-letterhead',
      onBlocked: () => setPrintFallbackOpen(true),
    });
  };

  return (
    <div
      id="daily-report-modal-scroll"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static print:overflow-visible"
    >
      {/* Print Style override to force Landscape A4 across 1 or multiple pages */}
      <style>{`
        @page {
          size: A4 landscape;
          margin: 6mm 8mm;
        }
        @media print {
          html, body {
            width: 297mm !important;
            height: auto !important;
            overflow: visible !important;
          }
          body.printing-isolated-report * {
            visibility: hidden !important;
          }
          body.printing-isolated-report #a4-printable-report,
          body.printing-isolated-report #a4-printable-report * {
            visibility: visible !important;
          }
          body.printing-isolated-report #a4-printable-report {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
          }
        }
      `}</style>

      <div className="bg-white w-full max-w-[1280px] rounded-3xl shadow-2xl overflow-hidden print:shadow-none print:w-full print:max-w-none print:rounded-none">
        {/* Print Preview Header Toolbar (Hidden during paper print) */}
        <div className="p-4 bg-slate-900 text-white flex flex-col gap-3 print:hidden border-b border-slate-800">
          {/* Row 1: Title and Main Action Buttons */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-blue-600/30 text-blue-400 rounded-xl border border-blue-500/30">
                <Printer className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-white">
                    ตัวอย่างก่อนพิมพ์รายงาน (A4 แนวนอน Landscape)
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-[10px] font-semibold">
                    {reportMode === 'daily' ? 'รายงานรายวัน' : 'รายงานรายสัปดาห์'}
                  </span>
                </div>
                <p className="text-slate-400 text-xs">
                  {config.schoolName} • สามารถเลือกวัน ห้องเรียน และสลับโหมดรายวัน/สัปดาห์ได้ตามต้องการ
                </p>
              </div>
            </div>

            {/* Action Buttons: Refresh, Print, PDF, Cancel */}
            <div className="flex items-center flex-wrap gap-2">
              {onRefreshLogs && (
                <button
                  type="button"
                  disabled={isRefreshing}
                  onClick={async () => {
                    setIsRefreshing(true);
                    try {
                      await onRefreshLogs();
                    } finally {
                      setIsRefreshing(false);
                    }
                  }}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl flex items-center gap-1.5 border border-slate-700 transition active:scale-95 cursor-pointer disabled:opacity-60"
                  title="รีเฟรชข้อมูลล่าสุดจากระบบคลาวด์"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-blue-400 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>{isRefreshing ? 'กำลังอัพเดต...' : 'รีเฟรชข้อมูล'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
                title="สั่งพิมพ์ออกเครื่องพิมพ์ (Print)"
              >
                <Printer className="w-4 h-4" />
                <span>Print (พิมพ์)</span>
              </button>

              <button
                type="button"
                disabled={isGeneratingPdf}
                onClick={handleDownloadPdf}
                className={`px-4 py-2 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer ${
                  downloadSuccess ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
                title="บันทึกรายงานเป็นไฟล์ PDF ลงเครื่อง"
              >
                {isGeneratingPdf ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>กำลังบันทึก PDF...</span>
                  </>
                ) : downloadSuccess ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                    <span>บันทึก PDF สำเร็จ!</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Save as PDF</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold rounded-xl transition flex items-center gap-1 cursor-pointer border border-slate-700"
                title="ปิดหน้าต่างตัวอย่าง"
              >
                <X className="w-4 h-4" />
                <span>ปิด</span>
              </button>
            </div>
          </div>

          {/* Row 2: Comprehensive Control Filters Toolbar */}
          <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            {/* Left Controls: Report Mode Switcher & Date Picker */}
            <div className="flex flex-wrap items-center gap-2">
              {/* 1. Mode Switcher: Daily vs Weekly */}
              <div className="flex items-center bg-slate-800 p-1 rounded-xl border border-slate-700">
                <button
                  type="button"
                  onClick={() => setReportMode('daily')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    reportMode === 'daily'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>รายวัน</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportMode('weekly')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    reportMode === 'weekly'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>รายสัปดาห์</span>
                </button>
              </div>

              {/* 2. Date Picker and Quick Navigator */}
              <div className="flex items-center gap-1 bg-slate-800 px-2 py-1 rounded-xl border border-slate-700">
                <button
                  type="button"
                  onClick={() => shiftDate(reportMode === 'weekly' ? -7 : -1)}
                  className="p-1 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg transition"
                  title={reportMode === 'weekly' ? 'สัปดาห์ก่อนหน้า' : 'วันก่อนหน้า'}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <input
                  type="date"
                  value={currentDate}
                  onChange={(e) => e.target.value && setCurrentDate(e.target.value)}
                  className="bg-slate-900 border border-slate-700 text-white text-xs rounded-lg px-2 py-1 outline-none font-semibold cursor-pointer"
                />

                <button
                  type="button"
                  onClick={() => shiftDate(reportMode === 'weekly' ? 7 : 1)}
                  className="p-1 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg transition"
                  title={reportMode === 'weekly' ? 'สัปดาห์ถัดไป' : 'วันถัดไป'}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={setDateToToday}
                  className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg text-[10px] font-semibold transition"
                >
                  {reportMode === 'weekly' ? 'สัปดาห์นี้' : 'วันนี้'}
                </button>
              </div>

              {reportMode === 'weekly' && (
                <div className="px-2.5 py-1.5 bg-blue-950/60 border border-blue-800/80 rounded-xl text-[11px] text-blue-200 font-semibold flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-blue-400" />
                  <span>{weekRangeThaiText}</span>
                </div>
              )}
            </div>

            {/* Right Controls: Classroom & Teacher Selectors */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Classroom Selector (เลือกห้องเรียน ป.1/1 - ม.3/2) */}
              {isHomeroomOnly && lockedClassroomId ? (
                <div className="flex items-center gap-1.5 bg-slate-800 px-3 py-1.5 rounded-xl border border-blue-500/50 text-blue-300 font-bold text-xs">
                  <Lock className="w-3.5 h-3.5 text-blue-400" />
                  <span>ห้องประจำชั้น: {selectedClass?.name || 'ห้องของตนเอง'}</span>
                  <span className="text-[10px] text-blue-400 font-normal">(เฉพาะห้องของตนเอง)</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-700">
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-slate-300 text-[11px]">เลือกห้อง:</span>
                  <select
                    value={selectedClassroomId}
                    onChange={(e) => handleClassroomChange(e.target.value)}
                    className="bg-slate-900 border border-slate-700 text-white text-xs rounded-lg px-2.5 py-1 outline-none font-bold cursor-pointer max-w-[210px]"
                  >
                    <option value="all">ทุกชั้นเรียน (รวมทั้งโรงเรียน)</option>
                    <optgroup label="ระดับประถมศึกษา (ป.1 - ป.6)">
                      {classrooms
                        .filter((c) => c.grade.startsWith('ป'))
                        .map((c) => {
                          const hr = teachers.find((t) => t.homeroomClassroomId === c.id);
                          return (
                            <option key={c.id} value={c.id}>
                              ห้อง {c.name} {hr ? `(${hr.name})` : ''}
                            </option>
                          );
                        })}
                    </optgroup>
                    <optgroup label="ระดับมัธยมศึกษา (ม.1 - ม.3)">
                      {classrooms
                        .filter((c) => c.grade.startsWith('ม'))
                        .map((c) => {
                          const hr = teachers.find((t) => t.homeroomClassroomId === c.id);
                          return (
                            <option key={c.id} value={c.id}>
                              ห้อง {c.name} {hr ? `(${hr.name})` : ''}
                            </option>
                          );
                        })}
                    </optgroup>
                  </select>
                </div>
              )}

              {/* Teacher selector for report preparer (locked to own homeroom teacher when isHomeroomOnly) */}
              {isHomeroomOnly && lockedClassroomId ? (
                <div className="flex items-center gap-1.5 bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-700 text-xs">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-slate-300 text-[11px]">ครูประจำชั้น:</span>
                  <span className="text-white font-bold max-w-[190px] truncate">
                    {currentHomeroomTeacher?.name || config.developerName}
                  </span>
                </div>
              ) : (
                orderedAllTeachers.length > 0 && (
                  <div className="flex items-center gap-1.5 bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-700">
                    <UserCheck className="w-3.5 h-3.5 text-blue-400" />
                    <span className="text-slate-300 text-[11px]">ผู้จัดทำ:</span>
                    <select
                      value={selectedTeacherId}
                      onChange={(e) => setSelectedTeacherId(e.target.value)}
                      className="bg-slate-900 border border-slate-700 text-white text-xs rounded-lg px-2 py-1 outline-none font-semibold cursor-pointer max-w-[190px] truncate"
                    >
                      {homeroomTeachers.length > 0 && (
                        <optgroup label="ครูประจำชั้น">
                          {homeroomTeachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {orderedAllTeachers.some((t) => !t.homeroomClassroomId) && (
                        <optgroup label="ครูทั่วไป">
                          {orderedAllTeachers
                            .filter((t) => !t.homeroomClassroomId)
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                )
              )}
            </div>
          </div>
        </div>

        {/* Printable Report Paper - EXACT A4 LANDSCAPE (297mm x 210mm) */}
        <div
          id="a4-printable-report"
          className="bg-white mx-auto p-7 sm:p-9 text-slate-900 w-full min-h-[640px] max-w-[1100px] border border-slate-200/80 print:border-none print:p-0 print:m-0 print:w-full print:max-w-none"
          style={{ fontFamily: "'Sarabun', 'Prompt', sans-serif" }}
        >
          {/* Official Letterhead with School Logo - A4 Landscape (Repeated identically on Page 2+) */}
          <div id="a4-report-letterhead" className="pb-3 border-b-2 border-slate-900">
            <div className="flex items-center justify-between gap-4">
              {/* School Logo on Left */}
              <div className="w-20 h-20 flex-shrink-0 flex items-center justify-center">
                <img
                  src={schoolLogo}
                  alt="ตราสัญลักษณ์โรงเรียนบ้านบางมะรวด"
                  className="max-h-full max-w-full object-contain filter drop-shadow-xs"
                />
              </div>

              {/* Title & School Identification Center */}
              <div className="flex-1 text-center space-y-0.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-snug">
                  {reportMode === 'daily'
                    ? 'รายงานสรุปการปฏิบัติการสอนรายคาบประจำวัน'
                    : 'รายงานสรุปการปฏิบัติการสอนประจำสัปดาห์'}
                </h1>
                <h2 className="text-base font-bold text-slate-800 leading-tight">
                  {config.schoolName}
                </h2>
                <p className="text-xs text-slate-700 leading-tight">
                  {config.subDistrict}
                </p>
                <p className="text-xs font-semibold text-slate-800 pt-0.5 leading-tight">
                  {reportMode === 'daily'
                    ? `ประจำ${formatThaiDate(currentDate)} (${config.currentSemester} ปีการศึกษา ${config.academicYear})`
                    : `ประจำสัปดาห์ ระหว่าง${weekRangeThaiText} (${config.currentSemester} ปีการศึกษา ${config.academicYear})`}
                </p>
              </div>

              {/* Symmetrical Spacer on Right to balance school logo on left */}
              <div className="w-20 flex-shrink-0" />
            </div>

            {/* Homeroom Teacher & Classroom Banner (no parenthesized role title next to name) */}
            <div className="pt-2 mt-2 border-t border-slate-300 flex flex-row items-center justify-between text-xs text-slate-800 px-2 font-medium">
              <div>
                <b>ระดับชั้น:</b> <span className="font-bold text-slate-900">{selectedClassroomName}</span>
              </div>
              <div>
                <b>{effectiveClassroomId === 'all' ? 'ผู้จัดทำรายงาน:' : 'ครูประจำชั้น:'}</b>{' '}
                <span className="font-bold text-slate-900">{currentHomeroomTeacher?.name || config.developerName}</span>
              </div>
            </div>
          </div>

          {/* ==================== VIEW 1: DAILY REPORT VIEW ==================== */}
          {reportMode === 'daily' && (
            <div className="mt-3">
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse border border-slate-400 text-left">
                  <thead>
                    <tr className="bg-slate-100 text-slate-900 font-bold border-b border-slate-400 text-center">
                      <th className="border border-slate-400 px-2 py-2 w-14">คาบที่</th>
                      <th className="border border-slate-400 px-2 py-2 w-24">เวลา</th>
                      {effectiveClassroomId === 'all' && (
                        <th className="border border-slate-400 px-2 py-2 w-20">ห้องเรียน</th>
                      )}
                      <th className="border border-slate-400 px-2 py-2 w-32">วิชา</th>
                      <th className="border border-slate-400 px-2 py-2 w-44">ชื่อครูผู้สอน</th>
                      <th className="border border-slate-400 px-3 py-2">เรื่องที่สอน (Topic)</th>
                      <th className="border border-slate-400 px-2 py-2 w-36">นักเรียน (มา/ขาด)</th>
                      <th className="border border-slate-400 px-1 py-2 w-20">หลักฐาน</th>
                      <th className="border border-slate-400 px-1 py-2 w-24">ลายเซ็น</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* If specific classroom: render all 8 periods in order (and any multi-logs in same period) */}
                    {effectiveClassroomId !== 'all' ? (
                      periods.flatMap((period) => {
                        const periodLogs = dayLogs.filter((l) => l.periodId === period.id);

                        if (periodLogs.length === 0) {
                          return [
                            <tr key={`empty-${period.id}`} className="border-b border-slate-300">
                              <td className="border border-slate-300 px-2 py-1.5 text-center font-bold">
                                {period.name.replace('คาบที่ ', '')}
                              </td>
                              <td className="border border-slate-300 px-2 py-1.5 text-center text-[10px]">
                                {period.time}
                              </td>
                              <td
                                colSpan={6}
                                className="border border-slate-300 px-3 py-1.5 text-center text-slate-400 italic text-[10px]"
                              >
                                - ไม่มีข้อมูลบันทึกการสอนในคาบนี้ -
                              </td>
                            </tr>,
                          ];
                        }

                        return periodLogs.map((log) => (
                          <tr key={log.id} className="border-b border-slate-300 hover:bg-slate-50/50">
                            <td className="border border-slate-300 px-2 py-1.5 text-center font-bold">
                              {period.name.replace('คาบที่ ', '')}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-center text-[10px]">
                              {log.periodTime || period.time}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 font-bold text-slate-900">
                              {log.subject}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5">
                              <span className="font-bold text-slate-900 block">{log.teacherName}</span>
                              {log.teachingType === 'substitute' && (
                                <span className="text-[9px] text-amber-700 block font-semibold">
                                  (สอนแทน: {log.substituteForTeacherName || '-'})
                                </span>
                              )}
                            </td>
                            <td className="border border-slate-300 px-3 py-1.5 font-medium text-slate-800">
                              {log.topic || '-'}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 align-top">
                              {(() => {
                                const absentNames = log.absentStudentNames?.filter(Boolean) || [];
                                const absentCount = Math.max(log.absentStudentIds?.length || 0, absentNames.length);
                                return (
                                  <div className="font-semibold">
                                    <span>มา {log.presentStudents}/{log.totalStudents}</span>
                                    {absentCount > 0 && (
                                      <span className="text-rose-600 block text-[10px] font-medium leading-snug mt-0.5 whitespace-normal break-words">
                                        ขาด {absentCount} คน: {absentNames.length > 0 ? absentNames.join(', ') : `${absentCount} คน`}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="border border-slate-300 p-1 text-center">
                              {log.photoUrl ? (
                                <div className="w-16 h-10 mx-auto rounded overflow-hidden border border-slate-200">
                                  <img
                                    src={log.photoUrl}
                                    alt="รูปบรรยากาศ"
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-400">-</span>
                              )}
                            </td>
                            <td className="border border-slate-300 p-1 text-center">
                              {log.signatureUrl ? (
                                <div className="w-16 h-9 mx-auto flex items-center justify-center">
                                  <img
                                    src={log.signatureUrl}
                                    alt="ลายเซ็น"
                                    className="max-h-full max-w-full object-contain"
                                  />
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        ));
                      })
                    ) : (
                      /* If all classrooms: list all recorded logs for the day */
                      dayLogs.length > 0 ? (
                        dayLogs.map((log) => (
                          <tr key={log.id} className="border-b border-slate-300 hover:bg-slate-50/50">
                            <td className="border border-slate-300 px-2 py-1.5 text-center font-bold">
                              {log.periodId}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-center text-[10px]">
                              {log.periodTime || '-'}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-center font-bold text-blue-900 bg-blue-50/40">
                              {log.classroomName}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 font-bold text-slate-900">
                              {log.subject}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5">
                              <span className="font-bold text-slate-900 block">{log.teacherName}</span>
                              {log.teachingType === 'substitute' && (
                                <span className="text-[9px] text-amber-700 block font-semibold">
                                  (สอนแทน: {log.substituteForTeacherName || '-'})
                                </span>
                              )}
                            </td>
                            <td className="border border-slate-300 px-3 py-1.5 font-medium text-slate-800">
                              {log.topic || '-'}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 align-top">
                              {(() => {
                                const absentNames = log.absentStudentNames?.filter(Boolean) || [];
                                const absentCount = Math.max(log.absentStudentIds?.length || 0, absentNames.length);
                                return (
                                  <div className="font-semibold">
                                    <span>มา {log.presentStudents}/{log.totalStudents}</span>
                                    {absentCount > 0 && (
                                      <span className="text-rose-600 block text-[10px] font-medium leading-snug mt-0.5 whitespace-normal break-words">
                                        ขาด {absentCount} คน: {absentNames.length > 0 ? absentNames.join(', ') : `${absentCount} คน`}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="border border-slate-300 p-1 text-center">
                              {log.photoUrl ? (
                                <div className="w-16 h-10 mx-auto rounded overflow-hidden border border-slate-200">
                                  <img src={log.photoUrl} alt="รูปบรรยากาศ" className="w-full h-full object-cover" />
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-400">-</span>
                              )}
                            </td>
                            <td className="border border-slate-300 p-1 text-center">
                              {log.signatureUrl ? (
                                <div className="w-16 h-9 mx-auto flex items-center justify-center">
                                  <img src={log.signatureUrl} alt="ลายเซ็น" className="max-h-full max-w-full object-contain" />
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={9} className="border border-slate-300 p-6 text-center text-slate-400 italic">
                            - ยังไม่มีข้อมูลบันทึกการสอนในวันที่ {formatThaiDate(currentDate)} -
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>

              {/* Daily Summary Statistics Row */}
              <div className="pdf-keep-together mt-3 p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs flex flex-wrap justify-between items-center gap-2">
                <span>
                  <b>รวมคาบสอนที่บันทึกจริง:</b> {dayLogs.length} คาบ
                </span>
                <span>
                  <b>สอนปกติ:</b> {dayLogs.filter((l) => l.teachingType === 'normal').length} คาบ |{' '}
                  <b>สอนแทน:</b> {dayLogs.filter((l) => l.teachingType === 'substitute').length} คาบ
                </span>
              </div>
            </div>
          )}

          {/* ==================== VIEW 2: WEEKLY REPORT VIEW ==================== */}
          {reportMode === 'weekly' && (
            <div className="mt-3">
              {effectiveClassroomId !== 'all' ? (
                /* 2A: Weekly Timetable Grid for a Specific Classroom */
                <div className="overflow-x-auto">
                  <table className="w-full text-[10px] border-collapse border border-slate-400 text-left">
                    <thead>
                      <tr className="bg-slate-100 text-slate-900 font-bold border-b border-slate-400 text-center">
                        <th className="border border-slate-400 px-2 py-2 w-28">วัน / วันที่</th>
                        {periods.map((p) => (
                          <th key={p.id} className="border border-slate-400 px-1 py-1.5">
                            <span className="block font-bold">คาบ {p.name.replace('คาบที่ ', '')}</span>
                            <span className="block text-[8px] text-slate-500 font-normal">{p.time}</span>
                          </th>
                        ))}
                        <th className="border border-slate-400 px-1 py-2 w-14">รวม/วัน</th>
                      </tr>
                    </thead>
                    <tbody>
                      {weekDays.map((day) => {
                        const logsOnThisDay = weeklyLogs.filter((l) => l.date === day.dateStr);

                        return (
                          <tr key={day.dateStr} className="border-b border-slate-300 hover:bg-slate-50/50">
                            {/* Day and Date Column */}
                            <td className="border border-slate-400 p-2 bg-slate-50 font-bold text-slate-900">
                              <span className="block text-xs text-blue-900">{day.dayName}</span>
                              <span className="block text-[9px] text-slate-600 font-normal">{day.shortDate}</span>
                            </td>

                            {/* Periods 1 to 8 */}
                            {periods.map((period) => {
                              const periodLogs = logsOnThisDay.filter((l) => l.periodId === period.id);

                              if (periodLogs.length === 0) {
                                return (
                                  <td
                                    key={period.id}
                                    className="border border-slate-300 p-1 text-center text-slate-300 italic text-[9px]"
                                  >
                                    -
                                  </td>
                                );
                              }

                              const hasSub = periodLogs.some((l) => l.teachingType === 'substitute');

                              return (
                                <td
                                  key={period.id}
                                  className={`border border-slate-300 p-1 align-top ${
                                    hasSub ? 'bg-amber-50/40' : ''
                                  }`}
                                >
                                  <div className="space-y-1.5">
                                    {periodLogs.map((log, idx) => (
                                      <div
                                        key={log.id}
                                        className={`space-y-0.5 leading-tight ${
                                          idx > 0 ? 'pt-1 border-t border-slate-200' : ''
                                        }`}
                                      >
                                        <span className="font-bold text-slate-900 block truncate" title={log.subject}>
                                          {log.subject}
                                        </span>
                                        <span className="text-[9px] text-slate-700 block truncate" title={log.teacherName}>
                                          {log.teacherName}
                                        </span>
                                        {log.teachingType === 'substitute' && (
                                          <span className="text-[8px] bg-amber-100 text-amber-800 px-1 py-0.2 rounded font-semibold inline-block">
                                            แทน:{log.substituteForTeacherName?.split(' ')[0] || ''}
                                          </span>
                                        )}
                                        <span className="text-[8px] text-blue-800 font-medium block">
                                          มา {log.presentStudents}/{log.totalStudents}
                                        </span>
                                        {(() => {
                                          const absentNames = log.absentStudentNames?.filter(Boolean) || [];
                                          const absentCount = Math.max(log.absentStudentIds?.length || 0, absentNames.length);
                                          if (absentCount === 0) return null;
                                          return (
                                            <span className="text-[8px] text-rose-600 font-medium block leading-tight break-words">
                                              ขาด {absentCount}: {absentNames.length > 0 ? absentNames.join(', ') : `${absentCount} คน`}
                                            </span>
                                          );
                                        })()}
                                      </div>
                                    ))}
                                  </div>
                                </td>
                              );
                            })}

                            {/* Total periods on this day */}
                            <td className="border border-slate-400 p-1 text-center font-bold text-xs bg-slate-50">
                              {logsOnThisDay.length} คาบ
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* 2B: Weekly School-wide Summary by Classroom */
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] border-collapse border border-slate-400 text-left">
                    <thead>
                      <tr className="bg-slate-100 text-slate-900 font-bold border-b border-slate-400 text-center">
                        <th className="border border-slate-400 px-2 py-2 w-16">ระดับชั้น</th>
                        <th className="border border-slate-400 px-3 py-2 w-48">ครูประจำชั้น</th>
                        {weekDays.map((w) => (
                          <th key={w.dateStr} className="border border-slate-400 px-2 py-2">
                            <span>{w.dayName.replace('วัน', '')}</span>
                            <span className="block text-[9px] text-slate-500 font-normal">{w.dayNumber} {['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][w.monthIndex]}</span>
                          </th>
                        ))}
                        <th className="border border-slate-400 px-2 py-2 w-20">สอนปกติ</th>
                        <th className="border border-slate-400 px-2 py-2 w-20">สอนแทน</th>
                        <th className="border border-slate-400 px-2 py-2 w-24 bg-blue-50 font-bold">รวมทั้งสัปดาห์</th>
                      </tr>
                    </thead>
                    <tbody>
                      {classrooms.map((c) => {
                        const roomWeeklyLogs = weeklyLogs.filter((l) => l.classroomId === c.id);
                        const hrTeacher = teachers.find((t) => t.homeroomClassroomId === c.id);
                        const normalCount = roomWeeklyLogs.filter((l) => l.teachingType === 'normal').length;
                        const subCount = roomWeeklyLogs.filter((l) => l.teachingType === 'substitute').length;

                        return (
                          <tr key={c.id} className="border-b border-slate-300 hover:bg-slate-50/50">
                            <td className="border border-slate-300 px-2 py-1.5 text-center font-bold text-blue-900 bg-slate-50">
                              {c.name}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 font-medium text-slate-800">
                              {hrTeacher?.name || c.homeroomTeacherName || '-'}
                            </td>
                            {weekDays.map((w) => {
                              const countOnDay = roomWeeklyLogs.filter((l) => l.date === w.dateStr).length;
                              return (
                                <td key={w.dateStr} className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                                  {countOnDay > 0 ? (
                                    <span className="text-slate-900 font-bold">{countOnDay}</span>
                                  ) : (
                                    <span className="text-slate-300">-</span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="border border-slate-300 px-2 py-1.5 text-center text-emerald-700 font-semibold">
                              {normalCount}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-center text-amber-700 font-semibold">
                              {subCount}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-center font-bold text-blue-950 bg-blue-50/50">
                              {roomWeeklyLogs.length} คาบ
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Weekly Absent Students Summary (if any) */}
              {(() => {
                const absentLogs = weeklyLogs.filter(
                  (l) => (l.absentStudentIds?.length || 0) > 0 || (l.absentStudentNames?.length || 0) > 0
                );
                if (absentLogs.length === 0) return null;
                return (
                  <div className="pdf-keep-together mt-2.5 p-2.5 bg-rose-50/70 border border-rose-200 rounded-lg text-[10px] space-y-1">
                    <div className="font-bold text-rose-800">
                      สรุปรายชื่อนักเรียนที่ขาดเรียนประจำสัปดาห์ ({selectedClassroomName}):
                    </div>
                    <div className="space-y-0.5 text-slate-800">
                      {absentLogs.map((l) => {
                        const absentNames = l.absentStudentNames?.filter(Boolean) || [];
                        const absentCount = Math.max(l.absentStudentIds?.length || 0, absentNames.length);
                        return (
                          <div key={l.id}>
                            <span className="font-semibold text-rose-700">
                              • {l.date} {l.periodName} ({l.classroomName} - {l.subject}):
                            </span>{' '}
                            ขาด {absentCount} คน ({absentNames.length > 0 ? absentNames.join(', ') : `${absentCount} คน`})
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Weekly Summary Statistics Row */}
              <div className="pdf-keep-together mt-3 p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs flex flex-wrap justify-between items-center gap-2">
                <span>
                  <b>รวมคาบสอนตลอดสัปดาห์:</b> {weeklyLogs.length} คาบ
                </span>
                <span>
                  <b>สอนปกติ:</b> {weeklyLogs.filter((l) => l.teachingType === 'normal').length} คาบ |{' '}
                  <b>สอนแทน:</b> {weeklyLogs.filter((l) => l.teachingType === 'substitute').length} คาบ
                </span>
              </div>
            </div>
          )}

          {/* Official Signatures Row */}
          <div className="pdf-keep-together mt-6 pt-3 grid grid-cols-2 text-center text-xs text-slate-800 items-end">
            {/* Preparer: ครูประจำชั้น จากข้อมูลครูที่แอดมินกำหนด พร้อมรูปลายเซ็นถ้ามี */}
            <div className="space-y-1.5 flex flex-col items-center">
              <div className="relative flex flex-col items-center">
                <p>ลงชื่อ..........................................................ผู้จัดทำรายงาน</p>
                {currentHomeroomTeacher?.signatureUrl && (
                  <div className="-mt-9 -mb-3 h-14 w-36 flex items-center justify-center">
                    <img
                      src={currentHomeroomTeacher.signatureUrl}
                      alt={`ลายเซ็น ${currentHomeroomTeacher.name}`}
                      className="max-h-full max-w-full object-contain filter contrast-125"
                    />
                  </div>
                )}
              </div>
              <p className="font-semibold">({currentHomeroomTeacher?.name || config.developerName})</p>
              <p className="text-[11px] text-slate-600 font-medium">ตำแหน่ง {homeroomRoleTitle}</p>
            </div>

            {/* Approver: นายลุกมาน ดอเลาะ รองผู้อำนวยการโรงเรียนบ้านบางมะรวด พร้อมลายเซ็นต์ทางการ */}
            <div className="space-y-1.5 flex flex-col items-center">
              <div className="relative flex flex-col items-center">
                <p>ลงชื่อ..........................................................ผู้รับรอง</p>
                <div className="-mt-9 -mb-3 h-14 w-36 flex items-center justify-center">
                  <img
                    src={signatureLukmarn}
                    alt="ลายเซ็น นายลุกมาน ดอเลาะ"
                    className="max-h-full max-w-full object-contain filter contrast-125"
                  />
                </div>
              </div>
              <p className="font-semibold">({config.approverName || 'นายลุกมาน ดอเลาะ'})</p>
              <p className="text-[11px] text-slate-600 font-medium">
                ตำแหน่ง {config.approverPosition || 'รองผู้อำนวยการโรงเรียนบ้านบางมะรวด'}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Preview Actions Bar (Screen only, hidden in paper print) */}
        <div className="p-3.5 bg-slate-100 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2.5 print:hidden">
          <div className="flex items-center gap-2 text-slate-600 text-xs">
            <Printer className="w-4 h-4 text-blue-600" />
            <span>
              รูปแบบกระดาษมาตรฐาน A4 แนวนอน (Landscape) พร้อมตราสัญลักษณ์โรงเรียนและลายเซ็นดิจิทัล
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์ออกเครื่องพิมพ์</span>
            </button>
            <button
              type="button"
              disabled={isGeneratingPdf}
              onClick={handleDownloadPdf}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>ดาวน์โหลด PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      </div>

      {/* Fallback Printer Selection Popup if browser sandbox suppresses auto Print Dialog */}
      {printFallbackOpen && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">สั่งพิมพ์ออกเครื่องพิมพ์</h3>
                  <p className="text-[11px] text-slate-500">เลือกรายการพิมพ์หรือบันทึกเป็น PDF</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPrintFallbackOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              หากเบราว์เซอร์หรือแอปพลิเคชันบล็อกหน้าต่างเลือกเครื่องพิมพ์อัตโนมัติ ท่านสามารถกดปุ่มด้านล่างเพื่อเรียกหน้าต่างเลือกเครื่องพิมพ์ของระบบ หรือดาวน์โหลดเป็นไฟล์ PDF (A4 แนวนอน หลายหน้าอัตโนมัติ) เพื่อสั่งพิมพ์ได้ทันที
            </p>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setPrintFallbackOpen(false);
                  document.body.classList.add('printing-isolated-report');
                  window.focus();
                  window.print();
                  setTimeout(() => document.body.classList.remove('printing-isolated-report'), 1000);
                }}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>เปิดหน้าต่างเลือกเครื่องพิมพ์ของระบบ (Ctrl+P)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPrintFallbackOpen(false);
                  handleDownloadPdf();
                }}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>บันทึกเป็น PDF แล้วสั่งพิมพ์</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
