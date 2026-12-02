import React, { useState, useRef } from 'react';
import {
  Settings,
  Users,
  BookOpen,
  Clock,
  FileSpreadsheet,
  Plus,
  Trash2,
  CheckCircle2,
  ExternalLink,
  Shield,
  School,
  Upload,
  FileText,
  UserCheck,
  Download,
  Database,
  RefreshCw,
  AlertTriangle,
  RotateCcw,
  X,
  AlertCircle,
  FileX2,
  ArrowDownAZ,
  ListOrdered,
  Code2,
  Copy,
  FileCode2,
  PenTool,
} from 'lucide-react';
import schoolLogo from '../assets/school_logo.png';
import signatureLukmarn from '../assets/signature_lukmarn.png';
import { Classroom, Student, Teacher, Period, AppConfig, TeachingLog } from '../types';
import {
  createNewSpreadsheet,
  clearTeachingLogsInSheet,
  distributeLogsAcrossClassroomSheets,
} from '../services/googleSheets';
import {
  saveStudentsToFirestore,
  saveSchoolConfigToFirestore,
  saveTeachersToFirestore,
  clearAllTeachingLogsFromFirestore,
  clearAllStudentsFromFirestore,
} from '../services/firestoreSync';
import {
  DEFAULT_STUDENTS,
  DEFAULT_TEACHERS,
  DEFAULT_SUBJECTS,
  SUBJECTS_SCHEMA_VERSION,
  deduplicateStudents,
  sortClassroomStudents,
  stripStudentTitlePrefix,
  StudentSortBy,
} from '../data/initialData';

interface AdminSettingsProps {
  classrooms: Classroom[];
  setClassrooms: React.Dispatch<React.SetStateAction<Classroom[]>>;
  students: Student[];
  setStudents: React.Dispatch<React.SetStateAction<Student[]>>;
  teachers: Teacher[];
  setTeachers: React.Dispatch<React.SetStateAction<Teacher[]>>;
  subjects: string[];
  setSubjects: React.Dispatch<React.SetStateAction<string[]>>;
  periods: Period[];
  setPeriods: React.Dispatch<React.SetStateAction<Period[]>>;
  config: AppConfig;
  setConfig: React.Dispatch<React.SetStateAction<AppConfig>>;
  onUpdateConfig?: (partial: Partial<AppConfig>) => void;
  onClearAllLogsState?: (clearedAtIso: string) => void;
  logs?: TeachingLog[];
  setLogs?: React.Dispatch<React.SetStateAction<TeachingLog[]>>;
  accessToken: string | null;
  onGoogleSignIn: () => Promise<void>;
}

export const AdminSettings: React.FC<AdminSettingsProps> = ({
  classrooms,
  setClassrooms,
  students,
  setStudents,
  teachers,
  setTeachers,
  subjects,
  setSubjects,
  periods,
  setPeriods,
  config,
  setConfig,
  onUpdateConfig,
  onClearAllLogsState,
  logs = [],
  setLogs,
  accessToken,
  onGoogleSignIn,
}) => {
  const [activeTab, setActiveTab] = useState<
    'students' | 'teachers' | 'subjects' | 'periods' | 'sheets' | 'school' | 'backup'
  >('students');

  // Selected classroom for student management (default to first room ป.1/1)
  const [selectedClassId, setSelectedClassId] = useState<string>(classrooms[0]?.id || 'p1_1');
  const [studentSortBy, setStudentSortBy] = useState<StudentSortBy>('code');

  // Single student input
  const [newStudentCode, setNewStudentCode] = useState<string>('');
  const [newStudentName, setNewStudentName] = useState<string>('');

  // Bulk add students textarea
  const [bulkStudentsText, setBulkStudentsText] = useState<string>('');

  // Single teacher input
  const [newTeacherName, setNewTeacherName] = useState<string>('');
  const [newTeacherEmail, setNewTeacherEmail] = useState<string>('');
  const [newTeacherHomeroom, setNewTeacherHomeroom] = useState<string>(''); // Classroom ID or empty
  const [teacherSearch, setTeacherSearch] = useState<string>('');
  const [teacherFilterMode, setTeacherFilterMode] = useState<'all' | 'homeroom'>('all');
  const [uploadingSigTeacherId, setUploadingSigTeacherId] = useState<string | null>(null);

  // Add new subject
  const [newSubjectName, setNewSubjectName] = useState<string>('');

  // Google Sheet creation state
  const [isCreatingSheet, setIsCreatingSheet] = useState<boolean>(false);
  const [isDistributingSheets, setIsDistributingSheets] = useState<boolean>(false);
  const [sheetProgressMsg, setSheetProgressMsg] = useState<string | null>(null);
  const [sheetSuccessMessage, setSheetSuccessMessage] = useState<string | null>(null);
  const [isExportingGas, setIsExportingGas] = useState<boolean>(false);
  const [isSyncingToCloud, setIsSyncingToCloud] = useState<boolean>(false);

  // In-app Confirmation Modal State (Avoids iframe window.confirm block)
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    confirmText: string;
    onConfirm: () => void;
    isDanger?: boolean;
  }>({
    isOpen: false,
    title: '',
    description: '',
    confirmText: 'ยืนยัน',
    onConfirm: () => {},
  });

  // In-app Toast message (Avoids iframe window.alert block)
  const [toastNotification, setToastNotification] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToastNotification({ message, type });
    setTimeout(() => setToastNotification(null), 4500);
  };

  const studentFileInputRef = useRef<HTMLInputElement | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const teacherSigInputRef = useRef<HTMLInputElement | null>(null);
  const uploadingSigTeacherIdRef = useRef<string | null>(null);

  // Filter & sort students by selected classroom
  const currentClassStudents = students.filter((s) => s.classroomId === selectedClassId);
  const sortedClassStudents = sortClassroomStudents(currentClassStudents, studentSortBy);
  const currentClass = classrooms.find((c) => c.id === selectedClassId) || classrooms[0];

  // Add single student (with duplicate check)
  const handleAddStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentName.trim() || !selectedClassId) return;

    const cleanName = newStudentName.trim().replace(/\s+/g, ' ');
    const baseNew = stripStudentTitlePrefix(cleanName).toLowerCase();
    const isDuplicate = currentClassStudents.some(
      (s) => stripStudentTitlePrefix(s.name).toLowerCase() === baseNew
    );

    if (isDuplicate) {
      showToast(`มีรายชื่อ "${cleanName}" อยู่ในห้อง ${currentClass?.name} แล้ว (ตัดชื่อซ้ำอัตโนมัติ)`, 'error');
      return;
    }

    const student: Student = {
      id: `s_manual_${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      code: newStudentCode.trim() || String(currentClassStudents.length + 1).padStart(2, '0'),
      name: cleanName,
      classroomId: selectedClassId,
    };

    setStudents(deduplicateStudents([...students, student]));
    setNewStudentName('');
    setNewStudentCode('');
    showToast(`เพิ่มนักเรียน ${student.name} เรียบร้อยแล้ว`);
  };

  // Bulk add students via textarea
  const handleBulkAddStudents = () => {
    if (!bulkStudentsText.trim() || !selectedClassId) return;

    const lines = bulkStudentsText.split('\n').filter((l) => l.trim().length > 0);
    const TITLE_PREFIX_RE = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นาย|นางสาว|นาง)$/i;
    const newStudents: Student[] = lines
      .map((line, idx) => {
        const parts = line.split(/[\t,]/).map((p) => p.trim().replace(/^"|"$/g, ''));
        let code = '';
        let name = '';

        if (parts.length >= 3 && TITLE_PREFIX_RE.test(parts[0])) {
          // Format: คำนำหน้าชื่อ, ชื่อ, นามสกุล [, ชั้น, ห้อง]
          code = String(currentClassStudents.length + idx + 1).padStart(2, '0');
          name = `${parts[0]} ${parts[1]} ${parts[2]}`.replace(/\s+/g, ' ').trim();
        } else if (parts.length >= 2) {
          code = parts[0];
          name = parts.slice(1).join(' ').replace(/\s+/g, ' ').trim();
        } else {
          const match = line.match(/^(\d+)[\.\s\-]+(.*)/);
          if (match) {
            code = match[1].trim();
            name = match[2].trim();
          } else {
            code = String(currentClassStudents.length + idx + 1).padStart(2, '0');
            name = line.trim();
          }
        }

        return {
          id: `s_manual_${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
          code,
          name,
          classroomId: selectedClassId,
        };
      })
      .filter((s) => s.name && !s.name.includes('คำนำหน้าชื่อ'));

    const beforeCount = students.length;
    const merged = deduplicateStudents([...students, ...newStudents]);
    const addedCount = Math.max(0, merged.length - beforeCount);
    const skippedCount = Math.max(0, newStudents.length - addedCount);

    setStudents(merged);
    setBulkStudentsText('');
    showToast(
      skippedCount > 0
        ? `เพิ่มนักเรียนห้อง ${currentClass?.name} สำเร็จ ${addedCount} คน (ตัดชื่อซ้ำออก ${skippedCount} คน)`
        : `เพิ่มนักเรียนลงห้อง ${currentClass?.name} สำเร็จ ${addedCount} คน`
    );
  };

  // Student CSV / text file upload
  const handleStudentFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedClassId) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const lines = content.split('\n').filter((l) => l.trim().length > 0);
      const newItems: Student[] = [];
      const TITLE_PREFIX_RE = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นาย|นางสาว|นาง)$/i;

      lines.forEach((line, idx) => {
        const parts = line.split(/[\t,]/).map((p) => p.trim().replace(/^"|"$/g, ''));
        if (parts.length >= 3 && TITLE_PREFIX_RE.test(parts[0])) {
          // Format: คำนำหน้าชื่อ, ชื่อ, นามสกุล [, ชั้น, ห้อง]
          const fullName = `${parts[0]} ${parts[1]} ${parts[2]}`.replace(/\s+/g, ' ').trim();
          if (fullName && !fullName.includes('คำนำหน้าชื่อ')) {
            newItems.push({
              id: `s_manual_${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
              code: String(newItems.length + 1).padStart(2, '0'),
              name: fullName,
              classroomId: selectedClassId,
            });
          }
        } else if (parts.length >= 2) {
          const code = parts[0];
          const name = parts[1];
          if (name && !name.includes('ชื่อ') && !TITLE_PREFIX_RE.test(code)) {
            newItems.push({
              id: `s_manual_${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
              code,
              name,
              classroomId: selectedClassId,
            });
          }
        } else {
          const match = line.match(/^(\d+)[\.\s\-]+(.*)/);
          if (match) {
            newItems.push({
              id: `s_manual_${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
              code: match[1].trim(),
              name: match[2].trim().replace(/^"|"$/g, ''),
              classroomId: selectedClassId,
            });
          }
        }
      });

      if (newItems.length > 0) {
        const beforeCount = students.length;
        const merged = deduplicateStudents([...students, ...newItems]);
        const addedCount = Math.max(0, merged.length - beforeCount);
        const skippedCount = Math.max(0, newItems.length - addedCount);
        setStudents(merged);
        showToast(
          skippedCount > 0
            ? `นำเข้าห้อง ${currentClass?.name} สำเร็จ ${addedCount} คน (ตัดชื่อซ้ำออก ${skippedCount} คน)`
            : `นำเข้ารายชื่อนักเรียนลงห้อง ${currentClass?.name} สำเร็จ ${addedCount} คน`
        );
      } else {
        showToast('ไม่พบข้อมูลนักเรียนที่ถูกต้อง กรุณาตรวจสอบรูปแบบไฟล์ (เช่น 01, ชื่อ-นามสกุล)', 'error');
      }
    };
    reader.readAsText(file, 'UTF-8');
    if (studentFileInputRef.current) studentFileInputRef.current.value = '';
  };

  const handleDeleteStudent = (id: string) => {
    setStudents((prev) => prev.filter((s) => s.id !== id));
    showToast('ลบนักเรียนเรียบร้อย');
  };

  const handleClearClassroomStudents = () => {
    setConfirmModal({
      isOpen: true,
      title: `ยืนยันลบนักเรียนทั้งหมดในห้อง ${currentClass?.name}?`,
      description: `คุณต้องการลบรายชื่อนักเรียนจำนวน ${currentClassStudents.length} คนในห้องนี้ใช่หรือไม่?`,
      confirmText: 'ยืนยันลบห้องนี้',
      isDanger: true,
      onConfirm: () => {
        setStudents((prev) => prev.filter((s) => s.classroomId !== selectedClassId));
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast(`ลบรายชื่อนักเรียนห้อง ${currentClass?.name} ทั้งหมดเรียบร้อยแล้ว`);
      },
    });
  };

  // Explicit cloud sync of student roster for all teachers
  const [isPushingStudents, setIsPushingStudents] = useState<boolean>(false);
  const handlePushStudentsToServer = async () => {
    setIsPushingStudents(true);
    try {
      // 1. Write students to Google Cloud Firestore (batch write across all 18 classes)
      await saveStudentsToFirestore(students, 'lukmarn.doloh@bangmaruad.ac.th');

      // 2. Also write to server backend
      await fetch('/api/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          students,
          updatedBy: 'lukmarn.doloh@bangmaruad.ac.th',
        }),
      });

      showToast(`ส่งข้อมูลนักเรียน ${students.length} คน ขึ้นระบบคลาวด์ Firestore สำเร็จ! ครูทุกคนจะได้รับข้อมูลทันทีแบบ Real-time`);
    } catch (err: any) {
      showToast(`เกิดข้อผิดพลาด: ${err?.message}`, 'error');
    } finally {
      setIsPushingStudents(false);
    }
  };

  // TEACHER MANAGEMENT (WITH HOMEROOM ROLE)
  const handleAddTeacher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeacherName.trim()) return;

    const matchedClass = classrooms.find((c) => c.id === newTeacherHomeroom);

    const teacher: Teacher = {
      id: `t-${Date.now()}`,
      name: newTeacherName.trim(),
      email: newTeacherEmail.trim() || undefined,
      homeroomClassroomId: matchedClass?.id,
      homeroomClassName: matchedClass?.name,
      roleTitle: matchedClass ? `ครูประจำชั้น ${matchedClass.name}` : undefined,
    };

    setTeachers([...teachers, teacher]);
    setNewTeacherName('');
    setNewTeacherEmail('');
    setNewTeacherHomeroom('');
    showToast(`เพิ่มคุณครู ${teacher.name} สำเร็จ`);
  };

  const compressSignatureFile = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('ไฟล์ภาพไม่ถูกต้อง'));
        img.onload = () => {
          const maxW = 360;
          const maxH = 140;
          let width = img.naturalWidth || img.width || maxW;
          let height = img.naturalHeight || img.height || maxH;
          const ratio = Math.min(maxW / width, maxH / height, 1);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(String(reader.result || ''));
            return;
          }
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/png'));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  };

  const persistUpdatedTeachers = async (nextTeachers: Teacher[]) => {
    setTeachers(nextTeachers);
    try {
      localStorage.setItem('teacher_app_teachers_v2', JSON.stringify(nextTeachers));
    } catch {}
    await saveTeachersToFirestore(nextTeachers, 'lukmarn.doloh@bangmaruad.ac.th');
    fetch('/api/teachers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teachers: nextTeachers }),
    }).catch(() => {});
  };

  const handleTeacherSignatureFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = uploadingSigTeacherIdRef.current || uploadingSigTeacherId;
    e.target.value = '';
    if (!file || !targetId) return;

    const targetTeacher = teachers.find((t) => t.id === targetId);
    try {
      const dataUrl = await compressSignatureFile(file);
      const nextTeachers = teachers.map((t) =>
        t.id === targetId ? { ...t, signatureUrl: dataUrl } : t
      );
      await persistUpdatedTeachers(nextTeachers);
      showToast(`บันทึกลายเซ็นของ "${targetTeacher?.name || 'คุณครู'}" และซิงค์ขึ้นระบบเรียบร้อยแล้ว!`);
    } catch (err: any) {
      showToast(`อัปโหลดลายเซ็นไม่สำเร็จ: ${err?.message || 'ไฟล์ภาพไม่รองรับ'}`, 'error');
    } finally {
      uploadingSigTeacherIdRef.current = null;
      setUploadingSigTeacherId(null);
    }
  };

  const handleRemoveTeacherSignature = async (teacherId: string) => {
    const targetTeacher = teachers.find((t) => t.id === teacherId);
    try {
      const nextTeachers = teachers.map((t) =>
        t.id === teacherId ? { ...t, signatureUrl: undefined } : t
      );
      await persistUpdatedTeachers(nextTeachers);
      showToast(`ลบลายเซ็นของ "${targetTeacher?.name || 'คุณครู'}" แล้ว`, 'info');
    } catch (err: any) {
      showToast(`ลบลายเซ็นไม่สำเร็จ: ${err?.message || 'เกิดข้อผิดพลาด'}`, 'error');
    }
  };

  const handleResetTeachersToDefault = () => {
    setConfirmModal({
      isOpen: true,
      title: `คืนค่ารายชื่อครูทางการ (${DEFAULT_TEACHERS.length} ท่าน)?`,
      description: `ต้องการคืนค่ารายชื่อคุณครูทางการทั้ง ${DEFAULT_TEACHERS.length} ท่านของโรงเรียนบ้านบางมะรวด พร้อมซิงค์ขึ้นระบบคลาวด์ใช่หรือไม่?`,
      confirmText: 'คืนค่ารายชื่อ',
      onConfirm: async () => {
        const sigById = new Map(teachers.filter((t) => t.signatureUrl).map((t) => [t.id, t.signatureUrl]));
        const restored = DEFAULT_TEACHERS.map((t) => ({
          ...t,
          signatureUrl: sigById.get(t.id) || t.signatureUrl,
        }));
        setTeachers(restored);
        try {
          await saveTeachersToFirestore(restored, 'lukmarn.doloh@bangmaruad.ac.th');
          fetch('/api/teachers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ teachers: restored }),
          }).catch(() => {});
          showToast(`คืนค่ารายชื่อคุณครูทางการ ${DEFAULT_TEACHERS.length} ท่าน เรียบร้อยและซิงค์ขึ้นระบบแล้ว`);
        } catch {
          showToast(`คืนค่ารายชื่อคุณครูทางการ ${DEFAULT_TEACHERS.length} ท่าน เรียบร้อย`);
        }
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
      },
    });
  };

  const handleDeleteTeacher = (id: string) => {
    const target = teachers.find((t) => t.id === id);
    setConfirmModal({
      isOpen: true,
      title: `ยืนยันลบคุณครู ${target?.name || ''}?`,
      description: 'คุณต้องการลบรายชื่อคุณครูท่านนี้ออกจากระบบใช่หรือไม่?',
      confirmText: 'ยืนยันลบ',
      isDanger: true,
      onConfirm: async () => {
        const nextTeachers = teachers.filter((t) => t.id !== id);
        setTeachers(nextTeachers);
        localStorage.setItem('teacher_app_teachers_v2', JSON.stringify(nextTeachers));
        try {
          await saveTeachersToFirestore(nextTeachers, 'lukmarn.doloh@bangmaruad.ac.th');
          fetch('/api/teachers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ teachers: nextTeachers }),
          }).catch(() => {});
        } catch {}
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast('ลบคุณครูเรียบร้อยแล้วและอัปเดตบนคลาวด์ทันที');
      },
    });
  };

  // SUBJECT MANAGEMENT
  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    if (subjects.includes(newSubjectName.trim())) {
      showToast('มีวิชานี้อยู่ในระบบแล้ว', 'error');
      return;
    }
    const nextSubjects = [...subjects, newSubjectName.trim()];
    setSubjects(nextSubjects);
    setNewSubjectName('');
    saveSchoolConfigToFirestore({
      subjects: nextSubjects,
      subjectsVersion: SUBJECTS_SCHEMA_VERSION,
      dataVersion: new Date().toISOString(),
    }).catch(() => {});
    showToast('เพิ่มวิชาเรียบร้อยและอัปเดตให้ครูทุกคนแล้ว');
  };

  const handleDeleteSubject = (subj: string) => {
    setConfirmModal({
      isOpen: true,
      title: `ยืนยันลบวิชา "${subj}"?`,
      description: 'คุณต้องการลบวิชานี้ออกจากตัวเลือกบันทึกการสอนใช่หรือไม่?',
      confirmText: 'ยืนยันลบวิชา',
      isDanger: true,
      onConfirm: () => {
        const nextSubjects = subjects.filter((s) => s !== subj);
        setSubjects(nextSubjects);
        saveSchoolConfigToFirestore({
          subjects: nextSubjects,
          subjectsVersion: SUBJECTS_SCHEMA_VERSION,
          dataVersion: new Date().toISOString(),
        }).catch(() => {});
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast(`ลบวิชา "${subj}" เรียบร้อยแล้ว`);
      },
    });
  };

  const handleResetDefaultSubjects = () => {
    setConfirmModal({
      isOpen: true,
      title: 'รีเซ็ตรายวิชาเป็นชุดมาตรฐานล่าสุด?',
      description: `ต้องการอัปเดตรายวิชาเป็นชุดมาตรฐานล่าสุด (${DEFAULT_SUBJECTS.length} วิชา) และเผยแพร่ให้ครูทุกคนทันทีใช่หรือไม่?`,
      confirmText: 'อัปเดตรายวิชาทันที',
      isDanger: false,
      onConfirm: () => {
        setSubjects(DEFAULT_SUBJECTS);
        saveSchoolConfigToFirestore({
          subjects: DEFAULT_SUBJECTS,
          subjectsVersion: SUBJECTS_SCHEMA_VERSION,
          dataVersion: new Date().toISOString(),
        }).catch(() => {});
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast(`อัปเดตรายวิชาทั้ง ${DEFAULT_SUBJECTS.length} วิชา และเผยแพร่ให้ครูทุกคนเรียบร้อยแล้ว`);
      },
    });
  };

  // Create new Google Sheet automatically
  const handleCreateNewGoogleSheet = async () => {
    if (!accessToken) {
      showToast('กรุณาลงชื่อเข้าใช้ Google เพื่อสร้างสเปรดชีต', 'error');
      await onGoogleSignIn();
      return;
    }

    setIsCreatingSheet(true);
    setSheetSuccessMessage(null);
    try {
      const sheet = await createNewSpreadsheet(
        accessToken,
        `บันทึกการสอนคุณครู - ${config.schoolName}`,
        config.sheetName || 'บันทึกการสอน',
        classrooms.map((c) => c.name)
      );
      const updatedConfig = {
        ...config,
        spreadsheetId: sheet.id,
        spreadsheetUrl: sheet.url,
      };
      setConfig(updatedConfig);

      // Save to Google Cloud Firestore & server
      await saveSchoolConfigToFirestore(updatedConfig);
      fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedConfig),
      }).catch((e) => console.warn('Sync to config API warning:', e));

      setSheetSuccessMessage(`สร้าง Google Sheet ใหม่สำเร็จ: ${sheet.url}`);
      showToast('สร้าง Google Sheet ใหม่สำเร็จ และบันทึกเข้าสู่ระบบกลาง Firestore เรียบร้อย!');
    } catch (err: any) {
      showToast(`ไม่สามารถสร้างชีตได้: ${err.message}`, 'error');
    } finally {
      setIsCreatingSheet(false);
    }
  };

  // BACKUP & RESTORE & SYSTEM CLEARING (SPECIAL REQUEST)
  const handleExportBackup = () => {
    const backupData = {
      app: 'BMRClasslogs',
      version: '2.0.0',
      exportedAt: new Date().toISOString(),
      config,
      classrooms,
      students,
      teachers,
      subjects,
      periods,
      logs,
    };

    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(backupData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute(
      'download',
      `BMRClasslogs_Backup_${config.schoolName}_${new Date().toISOString().split('T')[0]}.json`
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast('ดาวน์โหลดไฟล์สำรองข้อมูล (.json) เรียบร้อยแล้ว');
  };

  const handleRestoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        if (!json.config && !json.students && !json.teachers) {
          throw new Error('โครงสร้างไฟล์สำรองไม่ถูกต้อง');
        }

        setConfirmModal({
          isOpen: true,
          title: 'ยืนยันกู้คืนข้อมูลระบบจากไฟล์สำรอง?',
          description: `พบข้อมูลในไฟล์สำรอง:\n- นักเรียน: ${json.students?.length || 0} คน\n- ครู: ${json.teachers?.length || 0} ท่าน\n- บันทึกการสอน: ${json.logs?.length || 0} คาบ\n\nข้อมูลปัจจุบันในระบบจะถูกแทนที่ด้วยข้อมูลจากไฟล์นี้`,
          confirmText: 'ยืนยันกู้คืนข้อมูล',
          isDanger: false,
          onConfirm: () => {
            if (json.config) setConfig(json.config);
            if (json.classrooms) setClassrooms(json.classrooms);
            if (json.students) setStudents(json.students);
            if (json.teachers) setTeachers(json.teachers);
            if (json.subjects) setSubjects(json.subjects);
            if (json.periods) setPeriods(json.periods);
            if (json.logs && setLogs) setLogs(json.logs);

            // Sync to localStorage
            if (json.logs) localStorage.setItem('teacher_app_logs_v2', JSON.stringify(json.logs));
            if (json.students) localStorage.setItem('teacher_app_students_v2', JSON.stringify(json.students));
            if (json.teachers) localStorage.setItem('teacher_app_teachers_v2', JSON.stringify(json.teachers));
            if (json.config) localStorage.setItem('teacher_app_config_v2', JSON.stringify(json.config));

            setConfirmModal((prev) => ({ ...prev, isOpen: false }));
            showToast('กู้คืนข้อมูลระบบจากไฟล์สำรองเรียบร้อยแล้ว!');
          },
        });
      } catch (err: any) {
        showToast(`ไม่สามารถกู้คืนข้อมูลได้: ${err.message}`, 'error');
      }
    };
    reader.readAsText(file, 'UTF-8');
    if (backupFileInputRef.current) backupFileInputRef.current.value = '';
  };

  // CLEAR ALL MOCK DATA (FAIL-SAFE IN-APP MODAL, FIRESTORE, SERVER & GOOGLE SHEET)
  const handleClearAllMockData = () => {
    setConfirmModal({
      isOpen: true,
      title: 'ยืนยันการล้างข้อมูลตัวอย่างทั้งหมดเพื่อเริ่มใช้งานจริง?',
      description: `ระบบจะดำเนินการ:\n1. ล้างประวัติบันทึกการสอนทั้งหมด (${logs.length} คาบ) ในแอป, Firestore${config.spreadsheetId ? ' และ Google Sheet' : ''}\n2. ล้างรายชื่อนักเรียนสมมุติทั้งหมด (${students.length} คน)\n3. รีเซ็ตรายชื่อครูให้เหลือเฉพาะบัญชีผู้ดูแลระบบ (นายลุกมาน ดอเลาะ)\n\nข้อมูลการตั้งค่าโรงเรียนและห้องเรียน 18 ห้อง (ป.1/1 - ม.3/2) ยังคงอยู่ พร้อมให้ท่านอัพโหลดรายชื่อนักเรียนและครูจริงทันที`,
      confirmText: 'ยืนยันล้างข้อมูลตัวอย่างทันที',
      isDanger: true,
      onConfirm: async () => {
        // 1. Clear Logs
        if (setLogs) setLogs([]);

        // 2. Clear Students
        setStudents([]);

        // 3. Keep admin teacher account
        const cleanAdminTeacher: Teacher[] = [
          {
            id: 't-admin',
            name: 'นายลุกมาน ดอเลาะ',
            email: 'lukmarn.doloh@bangmaruad.ac.th',
            roleTitle: 'รองผู้อำนวยการโรงเรียนบ้านบางมะรวด',
          },
        ];
        setTeachers(cleanAdminTeacher);

        // 4. Force write directly to localStorage to guarantee immediate persistence
        const clearedAtIso = new Date().toISOString();
        localStorage.setItem('teacher_app_logs_v2', JSON.stringify([]));
        localStorage.setItem('teacher_app_deleted_log_tombstones_v1', JSON.stringify([]));
        localStorage.setItem('teacher_app_logs_cleared_at_v1', clearedAtIso);
        localStorage.setItem('teacher_app_students_v2', JSON.stringify([]));
        localStorage.setItem('teacher_app_teachers_v2', JSON.stringify(cleanAdminTeacher));
        onClearAllLogsState?.(clearedAtIso);

        // 5. Reset on server
        try {
          await fetch('/api/reset-data', { method: 'POST' });
        } catch (err) {
          console.warn('Reset server DB warning:', err);
        }

        // 6. Clear Firestore collections and broadcast logsClearedAt to all connected clients
        try {
          await Promise.all([
            clearAllTeachingLogsFromFirestore(),
            clearAllStudentsFromFirestore('lukmarn.doloh@bangmaruad.ac.th'),
            saveTeachersToFirestore(cleanAdminTeacher, 'lukmarn.doloh@bangmaruad.ac.th'),
          ]);
          onUpdateConfig?.({ logsClearedAt: clearedAtIso });
        } catch (err) {
          console.warn('Clear Firestore warning:', err);
        }

        // 7. Clear rows in connected Google Sheet (preserving row 1 headers)
        let sheetStatusText = '';
        if (config.spreadsheetId) {
          if (accessToken) {
            try {
              await clearTeachingLogsInSheet(
                accessToken,
                config.spreadsheetId,
                config.sheetName || 'บันทึกการสอน',
                classrooms.map((c) => c.name)
              );
              sheetStatusText = ' และล้างข้อมูลใน Google Sheet เรียบร้อยแล้ว!';
            } catch (err: any) {
              console.warn('Clear Google Sheet failed:', err);
              sheetStatusText = ` (หมายเหตุ: ล้าง Google Sheet ไม่สำเร็จ: ${err?.message || 'ตรวจสอบสิทธิ์แชร์ชีต'})`;
            }
          } else {
            sheetStatusText = ' (หมายเหตุ: กรุณาเข้าสู่ระบบ Google อีกครั้งเพื่อล้างข้อมูลใน Google Sheet)';
          }
        }

        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast(`ล้างข้อมูลตัวอย่างทั้งหมดในระบบและ Firestore แล้ว${sheetStatusText}`);
      },
    });
  };

  // Clear ONLY teaching logs (App, Firestore, Server & Google Sheet)
  const handleClearLogsOnly = () => {
    setConfirmModal({
      isOpen: true,
      title: 'ยืนยันล้างประวัติการบันทึกการสอนทั้งหมด?',
      description: `คุณต้องการล้างประวัติการสอนจำนวน ${logs.length} คาบ ออกจากระบบ, Firestore${config.spreadsheetId ? ' และ Google Sheet' : ''} ใช่หรือไม่? (รายชื่อนักเรียนและครูจะไม่ถูกลบ)`,
      confirmText: 'ล้างบันทึกการสอน',
      isDanger: true,
      onConfirm: async () => {
        const clearedAtIso = new Date().toISOString();
        if (setLogs) setLogs([]);
        localStorage.setItem('teacher_app_logs_v2', JSON.stringify([]));
        localStorage.setItem('teacher_app_deleted_log_tombstones_v1', JSON.stringify([]));
        localStorage.setItem('teacher_app_logs_cleared_at_v1', clearedAtIso);
        onClearAllLogsState?.(clearedAtIso);

        try {
          await fetch('/api/clear-logs', { method: 'POST' });
        } catch (err) {
          console.warn('Clear logs warning:', err);
        }

        try {
          await clearAllTeachingLogsFromFirestore();
          onUpdateConfig?.({ logsClearedAt: clearedAtIso });
        } catch (err) {
          console.warn('Clear logs Firestore warning:', err);
        }

        let sheetStatusText = '';
        let toastType: 'success' | 'error' | 'info' = 'success';
        if (config.spreadsheetId) {
          if (accessToken) {
            try {
              await clearTeachingLogsInSheet(
                accessToken,
                config.spreadsheetId,
                config.sheetName || 'บันทึกการสอน',
                classrooms.map((c) => c.name)
              );
              sheetStatusText = ' และใน Google Sheet เรียบร้อยแล้ว';
            } catch (err: any) {
              console.warn('Clear Google Sheet failed:', err);
              sheetStatusText = ` แต่ล้าง Google Sheet ไม่สำเร็จ (${err?.message || 'สิทธิ์ไม่เพียงพอ'})`;
              toastType = 'error';
            }
          } else {
            sheetStatusText = ' (ยังไม่สามารถล้าง Google Sheet ได้ เนื่องจาก Token หมดอายุ กรุณาเข้าสู่ระบบ Google ใหม่)';
            toastType = 'info';
          }
        }

        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast(`ล้างประวัติการบันทึกการสอนทั้งหมดในระบบและ Firestore แล้ว${sheetStatusText}`, toastType);
      },
    });
  };

  // Generate & export code.gs + index.html for script.google.com
  const buildGasPayload = async () => {
    const { urlToDataUrl } = await import('../utils/gasExporter');
    const [schoolLogoDataUrl, signatureDataUrl] = await Promise.all([
      urlToDataUrl(schoolLogo),
      urlToDataUrl(signatureLukmarn),
    ]);
    return {
      config,
      periods,
      subjects,
      classrooms,
      teachers,
      students,
      schoolLogoDataUrl,
      signatureDataUrl,
    };
  };

  const handleDownloadGasFiles = async (target: 'code' | 'html' | 'both') => {
    setIsExportingGas(true);
    try {
      const [{ generateGasCodeGs, generateGasIndexHtml, triggerFileDownload }, payload] =
        await Promise.all([import('../utils/gasExporter'), buildGasPayload()]);
      if (target === 'code' || target === 'both') {
        const codeGs = generateGasCodeGs(payload);
        triggerFileDownload('code.gs', codeGs, 'text/plain;charset=utf-8');
      }
      if (target === 'html' || target === 'both') {
        const indexHtml = generateGasIndexHtml(payload);
        if (target === 'both') {
          await new Promise((r) => setTimeout(r, 250));
        }
        triggerFileDownload('index.html', indexHtml, 'text/html;charset=utf-8');
      }
      showToast(
        target === 'both'
          ? 'ส่งออกไฟล์ code.gs และ index.html สำหรับ script.google.com เรียบร้อยแล้ว!'
          : target === 'code'
          ? 'ดาวน์โหลดไฟล์ code.gs เรียบร้อยแล้ว!'
          : 'ดาวน์โหลดไฟล์ index.html เรียบร้อยแล้ว!'
      );
    } catch (err: any) {
      showToast(`ส่งออกไฟล์ไม่สำเร็จ: ${err?.message || 'เกิดข้อผิดพลาด'}`, 'error');
    } finally {
      setIsExportingGas(false);
    }
  };

  const handleCopyGasFile = async (target: 'code' | 'html') => {
    setIsExportingGas(true);
    try {
      const [{ generateGasCodeGs, generateGasIndexHtml }, payload] = await Promise.all([
        import('../utils/gasExporter'),
        buildGasPayload(),
      ]);
      const content =
        target === 'code' ? generateGasCodeGs(payload) : generateGasIndexHtml(payload);
      await navigator.clipboard.writeText(content);
      showToast(
        target === 'code'
          ? 'คัดลอกโค้ด code.gs ลงคลิปบอร์ดแล้ว (วางใน Code.gs ได้เลย)'
          : 'คัดลอกโค้ด index.html ลงคลิปบอร์ดแล้ว (วางในไฟล์ HTML ชื่อ index ได้เลย)'
      );
    } catch (err: any) {
      showToast(`คัดลอกไม่สำเร็จ: ${err?.message || 'กรุณาใช้ปุ่มดาวน์โหลดแทน'}`, 'error');
    } finally {
      setIsExportingGas(false);
    }
  };

  // Clear ONLY students
  const handleClearStudentsOnly = () => {
    setConfirmModal({
      isOpen: true,
      title: 'ยืนยันล้างรายชื่อนักเรียนทั้งหมดทุกห้อง?',
      description: `คุณต้องการลบรายชื่อนักเรียนทั้งหมดจำนวน ${students.length} คน (ทุกห้อง ป.1/1 - ม.3/2) ใช่หรือไม่?`,
      confirmText: 'ล้างนักเรียนทั้งหมด',
      isDanger: true,
      onConfirm: async () => {
        setStudents([]);
        localStorage.setItem('teacher_app_students_v2', JSON.stringify([]));
        try {
          await clearAllStudentsFromFirestore('lukmarn.doloh@bangmaruad.ac.th');
          await fetch('/api/students', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ students: [], updatedBy: 'lukmarn.doloh@bangmaruad.ac.th' }),
          });
        } catch {}
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast('ล้างรายชื่อนักเรียนทั้งหมดเรียบร้อยแล้ว');
      },
    });
  };

  // Restore official master data (587 students & teachers)
  const handleLoadDemoData = () => {
    setConfirmModal({
      isOpen: true,
      title: `โหลดรายชื่อนักเรียนทางการ (${DEFAULT_STUDENTS.length} คน) และคุณครู (${DEFAULT_TEACHERS.length} ท่าน)?`,
      description: `ระบบจะคืนค่ารายชื่อนักเรียนทางการทั้ง 18 ห้อง (${DEFAULT_STUDENTS.length} คน) และคุณครู (${DEFAULT_TEACHERS.length} ท่าน) ให้ตรงตามฐานข้อมูลล่าสุดของโรงเรียนบ้านบางมะรวด`,
      confirmText: 'โหลดข้อมูลทางการ',
      isDanger: false,
      onConfirm: async () => {
        const sigById = new Map(teachers.filter((t) => t.signatureUrl).map((t) => [t.id, t.signatureUrl]));
        const restoredTeachers = DEFAULT_TEACHERS.map((t) => ({
          ...t,
          signatureUrl: sigById.get(t.id) || t.signatureUrl,
        }));
        setStudents(DEFAULT_STUDENTS);
        setTeachers(restoredTeachers);
        localStorage.setItem('teacher_app_students_v2', JSON.stringify(DEFAULT_STUDENTS));
        localStorage.setItem('teacher_app_teachers_v2', JSON.stringify(restoredTeachers));
        try {
          await Promise.all([
            saveStudentsToFirestore(DEFAULT_STUDENTS, 'lukmarn.doloh@bangmaruad.ac.th'),
            saveTeachersToFirestore(restoredTeachers, 'lukmarn.doloh@bangmaruad.ac.th'),
          ]);
        } catch {}
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast(`โหลดรายชื่อนักเรียนทางการ ${DEFAULT_STUDENTS.length} คน และคุณครู ${restoredTeachers.length} ท่าน เรียบร้อยแล้ว!`);
      },
    });
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-4 pb-24">
      {/* Toast Notification Banner */}
      {toastNotification && (
        <div
          className={`fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold text-white transition-all transform animate-fade-in max-w-md ${
            toastNotification.type === 'error'
              ? 'bg-rose-600 border border-rose-400'
              : 'bg-emerald-600 border border-emerald-400'
          }`}
        >
          {toastNotification.type === 'error' ? (
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          )}
          <span>{toastNotification.message}</span>
        </div>
      )}

      {/* Settings Header */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="p-2 bg-indigo-100 text-indigo-700 rounded-xl">
            <Settings className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-800">
              จัดการข้อมูลระบบ (Admin Management)
            </h2>
            <p className="text-xs text-slate-500">
              อัพโหลดรายชื่อนักเรียนแยกห้อง ครูประจำชั้น วิชา และการสำรอง/กู้คืนข้อมูล
            </p>
          </div>
        </div>

        {/* Quick Backup button in header */}
        <button
          type="button"
          onClick={() => setActiveTab('backup')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold transition cursor-pointer self-start sm:self-auto"
        >
          <Database className="w-3.5 h-3.5" />
          <span>สำรอง/กู้คืนระบบ & ล้างข้อมูล</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('students')}
          className={`px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 flex-shrink-0 transition cursor-pointer ${
            activeTab === 'students'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>รายชื่อนักเรียน ({students.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('teachers')}
          className={`px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 flex-shrink-0 transition cursor-pointer ${
            activeTab === 'teachers'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" />
          <span>รายชื่อครู ({teachers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('subjects')}
          className={`px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 flex-shrink-0 transition cursor-pointer ${
            activeTab === 'subjects'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>วิชาที่สอน ({subjects.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('periods')}
          className={`px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 flex-shrink-0 transition cursor-pointer ${
            activeTab === 'periods'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>ตารางคาบสอน</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sheets')}
          className={`px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 flex-shrink-0 transition cursor-pointer ${
            activeTab === 'sheets'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>Google Sheet</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('school')}
          className={`px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 flex-shrink-0 transition cursor-pointer ${
            activeTab === 'school'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <School className="w-3.5 h-3.5" />
          <span>ข้อมูลโรงเรียน & PIN</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('backup')}
          className={`px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 flex-shrink-0 transition cursor-pointer ${
            activeTab === 'backup'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'bg-white text-purple-700 hover:bg-purple-50 border border-purple-200'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          <span>สำรอง/กู้คืน & ล้างข้อมูล</span>
        </button>
      </div>

      {/* Tab 1: รายชื่อนักเรียน (แยกเป็นห้อง ป.1-ม.3 แต่ละชั้นมี 2 ห้อง รวม 18 ห้อง) */}
      {activeTab === 'students' && (
        <div className="space-y-4">
          {/* Central Roster Sharing Info Banner */}
          <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-blue-50 p-4 rounded-2xl border border-purple-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                <h4 className="text-xs font-bold text-slate-800">
                  ระบบเชื่อมโยงข้อมูลนักเรียนให้คุณครูทุกคนในโรงเรียน
                </h4>
              </div>
              <p className="text-[11px] text-slate-600">
                ข้อมูลนักเรียนที่แอดมิน (<strong>lukmarn.doloh@bangmaruad.ac.th</strong>) กำหนดไว้ รวม {students.length} คน จะถูกซิงค์ให้ครูผู้สอนทุกคนสามารถกดลิงก์ข้อมูลในหน้าบันทึกการสอนได้ทันที
              </p>
            </div>

            <button
              type="button"
              onClick={handlePushStudentsToServer}
              disabled={isPushingStudents}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition shadow-xs active:scale-95 cursor-pointer disabled:opacity-50 self-start sm:self-auto flex-shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isPushingStudents ? 'animate-spin' : ''}`} />
              <span>{isPushingStudents ? 'กำลังส่งข้อมูล...' : 'ส่งข้อมูลนักเรียนให้ครูทุกคนทันที'}</span>
            </button>
          </div>

          {/* Classroom Selection Grid */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800">
                เลือกห้องเรียนเพื่อดูและอัพโหลดรายชื่อนักเรียน (ป.1/1 - ม.3/2 รวม 18 ห้อง):
              </label>
            </div>

            <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5">
              {classrooms.map((c) => {
                const count = students.filter((s) => s.classroomId === c.id).length;
                const isSelected = selectedClassId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClassId(c.id)}
                    className={`p-2 rounded-xl border text-center transition cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm font-bold'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <span className="text-xs block font-bold">{c.name}</span>
                    <span className={`text-[10px] block ${isSelected ? 'text-blue-100' : 'text-slate-400'}`}>
                      {count} คน
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Student Add & Upload Card */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-blue-600" />
                อัพโหลดรายชื่อนักเรียนห้อง {currentClass?.name} (เลขที่, ชื่อ-นามสกุล)
              </h3>

              <div className="flex items-center gap-2">
                <input
                  ref={studentFileInputRef}
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleStudentFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => studentFileInputRef.current?.click()}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1 shadow-sm active:scale-95 transition cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>อัพโหลด CSV/Text</span>
                </button>
              </div>
            </div>

            {/* Bulk Textarea */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-600 block">
                หรือวางข้อความรายชื่อนักเรียน (รูปแบบ: เลขที่, ชื่อ-นามสกุล หรือ 01 นาย...):
              </label>
              <textarea
                rows={3}
                placeholder="01, เด็กชาย ดานิช ยูโซะ&#10;02, เด็กชาย ฟารุก ดาโอ๊ะ&#10;03, เด็กหญิง นูรีดา มะแซ"
                value={bulkStudentsText}
                onChange={(e) => setBulkStudentsText(e.target.value)}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-sans resize-none"
              />
              <button
                type="button"
                onClick={handleBulkAddStudents}
                disabled={!bulkStudentsText.trim()}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl disabled:opacity-40 cursor-pointer"
              >
                บันทึกรายชื่อที่วางลงห้อง {currentClass?.name}
              </button>
            </div>

            {/* Single Add Form */}
            <div className="pt-2 border-t border-slate-100">
              <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                หรือเพิ่มนักเรียนทีละคน:
              </span>
              <form onSubmit={handleAddStudent} className="flex gap-2 text-xs">
                <input
                  type="text"
                  placeholder="เลขที่"
                  value={newStudentCode}
                  onChange={(e) => setNewStudentCode(e.target.value)}
                  className="w-16 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-center"
                />
                <input
                  type="text"
                  placeholder="ชื่อ-นามสกุล เช่น เด็กชาย ดานิช ยูโซะ"
                  value={newStudentName}
                  onChange={(e) => setNewStudentName(e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                  required
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-xl flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่ม</span>
                </button>
              </form>
            </div>
          </div>

          {/* Student List in this classroom */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-xs font-bold text-slate-800">
                  รายชื่อนักเรียนห้อง {currentClass?.name} ({sortedClassStudents.length} คน)
                </h3>
                <p className="text-[10px] text-slate-400">
                  เรียงตาม: {studentSortBy === 'code' ? 'ลำดับที่ (เลขที่)' : 'ชื่อ-นามสกุล (ก-ฮ)'} • ตัดชื่อซ้ำอัตโนมัติ
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Sort Toggle: ลำดับที่ / ตามชื่อ */}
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

                {currentClassStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearClassroomStudents}
                    className="text-xs text-rose-600 hover:text-rose-700 underline cursor-pointer"
                  >
                    ล้างรายชื่อห้องนี้ทั้งหมด
                  </button>
                )}
              </div>
            </div>

            {sortedClassStudents.length > 0 ? (
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {sortedClassStudents.map((st, idx) => (
                  <div
                    key={st.id}
                    className="p-3 flex items-center justify-between text-xs hover:bg-slate-50 transition"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 font-bold flex items-center justify-center text-xs flex-shrink-0">
                        {studentSortBy === 'name' ? idx + 1 : st.code}
                      </span>
                      <div>
                        <span className="font-semibold text-slate-800 block">{st.name}</span>
                        {studentSortBy === 'name' && (
                          <span className="text-[10px] text-slate-400">เลขที่ {st.code}</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteStudent(st.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                      title="ลบนักเรียน"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">
                ยังไม่มีรายชื่อนักเรียนในห้อง {currentClass?.name} กรุณาอัพโหลดไฟล์หรือพิมพ์รายชื่อด้านบน
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: รายชื่อครูผู้สอน พร้อมกำหนดครูประจำชั้น */}
      {activeTab === 'teachers' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-blue-600" />
                  จัดการรายชื่อครูผู้สอน ({teachers.length} ท่าน)
                </h3>
                <p className="text-[11px] text-slate-400">
                  รายชื่อครูทางการโรงเรียนบ้านบางมะรวด พร้อมระบบซิงค์ข้อมูลไปยังครูทุกคนทันที
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await saveTeachersToFirestore(teachers, 'lukmarn.doloh@bangmaruad.ac.th');
                      fetch('/api/teachers', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ teachers }),
                      }).catch(() => {});
                      showToast(`ส่งรายชื่อครู ${teachers.length} ท่าน ขึ้นระบบคลาวด์สำเร็จ! ครูทุกคนจะได้รับรายชื่อทันที`);
                    } catch (e: any) {
                      showToast(`เกิดข้อผิดพลาด: ${e.message}`, 'error');
                    }
                  }}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>ซิงค์รายชื่อให้ทุกคน ({teachers.length} ท่าน)</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetTeachersToDefault}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition cursor-pointer"
                  title={`คืนค่ารายชื่อครู ${DEFAULT_TEACHERS.length} ท่านตามรายชื่อทางการ`}
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                  <span>คืนค่ารายชื่อ {DEFAULT_TEACHERS.length} ท่าน</span>
                </button>
              </div>
            </div>

            {/* Single Teacher Add Form */}
            <div className="pt-2 border-t border-slate-100">
              <span className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                เพิ่มครูเพิ่มเติมทีละท่าน:
              </span>
              <form onSubmit={handleAddTeacher} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                <input
                  type="text"
                  placeholder="ชื่อ-นามสกุล เช่น นายลุกมาน ดอเลาะ"
                  value={newTeacherName}
                  onChange={(e) => setNewTeacherName(e.target.value)}
                  className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                  required
                />
                <input
                  type="email"
                  placeholder="อีเมล (ไม่บังคับ)"
                  value={newTeacherEmail}
                  onChange={(e) => setNewTeacherEmail(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                />
                <select
                  value={newTeacherHomeroom}
                  onChange={(e) => setNewTeacherHomeroom(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 cursor-pointer font-medium"
                >
                  <option value="">-- ไม่ระบุครูประจำชั้น --</option>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      ครูประจำชั้น {c.name}
                    </option>
                  ))}
                </select>
                <div className="sm:col-span-4 flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มครูผู้สอน</span>
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Teacher List */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <input
              ref={teacherSigInputRef}
              type="file"
              accept="image/*"
              onChange={handleTeacherSignatureFileChange}
              className="hidden"
            />
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-blue-600" />
                  <span>
                    รายชื่อครูผู้สอนและลายเซ็นสำหรับพิมพ์รายงาน ({teachers.length} ท่าน)
                  </span>
                </h3>
                <p className="text-[10px] text-slate-400">
                  อัปโหลดรูปลายเซ็น (แนะนำไฟล์ PNG พื้นหลังโปร่งใส) เพื่อให้ปรากฏอัตโนมัติในใบสรุปก่อนพิมพ์ของครูประจำชั้นแต่ละห้อง
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center bg-slate-100 p-0.5 rounded-xl text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setTeacherFilterMode('all')}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      teacherFilterMode === 'all'
                        ? 'bg-white text-slate-800 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    ทั้งหมด ({teachers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeacherFilterMode('homeroom')}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      teacherFilterMode === 'homeroom'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    เฉพาะครูประจำชั้น ({teachers.filter((t) => Boolean(t.homeroomClassroomId)).length})
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="ค้นหาชื่อครู/ห้อง..."
                  value={teacherSearch}
                  onChange={(e) => setTeacherSearch(e.target.value)}
                  className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 w-full sm:w-44"
                />
              </div>
            </div>
            <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
              {teachers
                .filter((t) => {
                  if (teacherFilterMode === 'homeroom' && !t.homeroomClassroomId) return false;
                  if (!teacherSearch.trim()) return true;
                  return (
                    t.name.toLowerCase().includes(teacherSearch.toLowerCase()) ||
                    (t.homeroomClassName && t.homeroomClassName.includes(teacherSearch))
                  );
                })
                .map((t, idx) => (
                  <div
                    key={t.id}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs hover:bg-slate-50 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center text-xs flex-shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-800">{t.name}</span>
                          {t.homeroomClassName && (
                            <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded-md text-[10px] font-bold">
                              ประจำชั้น {t.homeroomClassName}
                            </span>
                          )}
                          {t.roleTitle && (
                            <span className="text-[10px] text-slate-500 hidden sm:inline">
                              ({t.roleTitle})
                            </span>
                          )}
                        </div>
                        {t.email && (
                          <span className="text-[10px] text-slate-400 block truncate">{t.email}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center flex-shrink-0">
                      {t.signatureUrl ? (
                        <div className="flex items-center gap-1.5 bg-white border border-emerald-200 rounded-xl p-1 pl-2">
                          <img
                            src={t.signatureUrl}
                            alt={`ลายเซ็น ${t.name}`}
                            className="h-7 w-20 object-contain"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              uploadingSigTeacherIdRef.current = t.id;
                              setUploadingSigTeacherId(t.id);
                              teacherSigInputRef.current?.click();
                            }}
                            className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[10px] font-bold transition cursor-pointer"
                            title="เปลี่ยนรูปลายเซ็น"
                          >
                            เปลี่ยนรูป
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveTeacherSignature(t.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition cursor-pointer"
                            title="ลบลายเซ็น"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            uploadingSigTeacherIdRef.current = t.id;
                            setUploadingSigTeacherId(t.id);
                            teacherSigInputRef.current?.click();
                          }}
                          className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                          title="อัปโหลดไฟล์รูปลายเซ็น"
                        >
                          <Upload className="w-3 h-3" />
                          <span>เพิ่มรูปลายเซ็น</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteTeacher(t.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                        title="ลบคุณครูท่านนี้"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: วิชาที่สอน (Subjects) */}
      {activeTab === 'subjects' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-blue-600" />
                จัดการรายวิชาที่สอน ({subjects.length} วิชา)
              </h3>
              <button
                type="button"
                onClick={handleResetDefaultSubjects}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl flex items-center gap-1 text-[11px] transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>รีเซ็ตเป็นรายวิชาหลัก ({DEFAULT_SUBJECTS.length} วิชา)</span>
              </button>
            </div>

            <form onSubmit={handleAddSubject} className="flex gap-2 text-xs">
              <input
                type="text"
                placeholder="ชื่อวิชา เช่น ภาษาอาหรับ, อัล-กุรฺอาน..."
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                required
              />
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มวิชา</span>
              </button>
            </form>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {subjects.map((subj) => (
                <div
                  key={subj}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/60 flex items-center justify-between text-xs"
                >
                  <span className="font-semibold text-slate-800">{subj}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteSubject(subj)}
                    className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                    title="ลบวิชา"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: ตารางคาบสอน (8 คาบ) */}
      {activeTab === 'periods' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 space-y-3">
          <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-blue-600" />
            ตารางคาบสอนประจำวัน (คาบที่ 1 - 8)
          </h3>
          <div className="divide-y divide-slate-100">
            {periods.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 font-bold flex items-center justify-center text-xs">
                    {p.id}
                  </span>
                  <div>
                    <span className="font-bold text-slate-800 block">{p.name}</span>
                    <span className="text-[10px] text-slate-500">{p.time}</span>
                  </div>
                </div>
                <span className="px-2.5 py-1 bg-slate-100 rounded-lg text-[11px] font-mono text-slate-600">
                  {p.startTime} - {p.endTime} น.
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 5: ตั้งค่า Google Sheet */}
      {activeTab === 'sheets' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-800">
              การเชื่อมโยง Google Sheet สำเร็จรูป
            </h3>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs space-y-2.5">
            <p className="text-emerald-900 font-semibold leading-relaxed">
              ระบบจัดเก็บข้อมูลลง Google Sheet แบบ <span className="underline">2 ชั้นอัตโนมัติ</span> ทั้งใน
              <b> ชีตรวม ({config.sheetName || 'บันทึกการสอน'})</b> และ <b>แท็บแยกตามห้องเรียนทั้ง {classrooms.length} ห้อง ({classrooms[0]?.name || 'ป.1/1'} – {classrooms[classrooms.length - 1]?.name || 'ม.3/2'})</b> ทุกครั้งที่มีการบันทึก แก้ไข หรือลบคาบสอน
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCreateNewGoogleSheet}
                disabled={isCreatingSheet || isDistributingSheets}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>{isCreatingSheet ? 'กำลังสร้างชีต (รวม + 18 ห้อง)...' : 'สร้าง Google Sheet ใหม่ (ชีตรวม + 18 ห้อง)'}</span>
              </button>

              {config.spreadsheetId && (
                <button
                  type="button"
                  disabled={isCreatingSheet || isDistributingSheets}
                  onClick={async () => {
                    if (!accessToken) {
                      showToast('กรุณาลงชื่อเข้าใช้ Google เพื่อจัดเรียงข้อมูลลงแท็บห้อง', 'error');
                      await onGoogleSignIn();
                      return;
                    }
                    setIsDistributingSheets(true);
                    setSheetProgressMsg('กำลังเตรียมสร้างแท็บห้องเรียน...');
                    try {
                      const result = await distributeLogsAcrossClassroomSheets(
                        accessToken,
                        config.spreadsheetId,
                        logs,
                        config.sheetName || 'บันทึกการสอน',
                        classrooms.map((c) => c.name),
                        (msg) => setSheetProgressMsg(msg)
                      );
                      if (setLogs && logs.some((l) => !l.syncedToGoogleSheets)) {
                        setLogs((prev) => prev.map((l) => ({ ...l, syncedToGoogleSheets: true })));
                      }
                      setSheetSuccessMessage(
                        `สร้างแท็บครบ ${result.tabsTotal} แผ่น และกระจายข้อมูลสำเร็จ (เพิ่มใหม่ ${result.appendedCount} รายการ, อัปเดต ${result.updatedCount} รายการ)`
                      );
                      showToast('สร้างแท็บ 18 ห้องและกระจายข้อมูลลงแต่ละห้องเรียบร้อยแล้ว!');
                    } catch (err: any) {
                      showToast(`กระจายข้อมูลไม่สำเร็จ: ${err?.message || 'เกิดข้อผิดพลาด'}`, 'error');
                    } finally {
                      setIsDistributingSheets(false);
                      setSheetProgressMsg(null);
                    }
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${isDistributingSheets ? 'animate-spin' : ''}`} />
                  <span>
                    {isDistributingSheets
                      ? 'กำลังสร้างแท็บและกระจายข้อมูล...'
                      : 'สร้างแท็บ 18 ห้อง & กระจายข้อมูลเดิมเข้าแต่ละห้อง'}
                  </span>
                </button>
              )}
            </div>
            {sheetProgressMsg && (
              <p className="text-blue-700 font-semibold text-xs pt-1">{sheetProgressMsg}</p>
            )}
            {sheetSuccessMessage && (
              <p className="text-emerald-700 font-bold text-xs pt-1">{sheetSuccessMessage}</p>
            )}
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Google Spreadsheet ID:
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={config.spreadsheetId}
                  onChange={(e) => {
                    const id = e.target.value.trim();
                    setConfig({
                      ...config,
                      spreadsheetId: id,
                      spreadsheetUrl: id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : '',
                    });
                  }}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800"
                />
                {config.spreadsheetUrl && (
                  <a
                    href={config.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-xl border border-blue-200 flex items-center gap-1 font-semibold"
                  >
                    เปิดดู <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                ชื่อแท็บชีต (Sheet Tab Name):
              </label>
              <input
                type="text"
                value={config.sheetName}
                onChange={(e) => setConfig({ ...config, sheetName: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>

            {/* Save sheet config to cloud button */}
            <div className="pt-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await saveSchoolConfigToFirestore(config);
                    fetch('/api/config', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(config),
                    }).catch(() => {});
                    showToast('บันทึกการตั้งค่า Google Sheet ขึ้นระบบกลาง Firestore เรียบร้อยแล้ว!');
                  } catch (e: any) {
                    showToast(`บันทึกไม่สำเร็จ: ${e.message}`, 'error');
                  }
                }}
                className="w-full sm:w-auto px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-sm transition active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>บันทึกและซิงค์การตั้งค่าชีตลงระบบกลาง (Firestore)</span>
              </button>
            </div>

            {/* CRITICAL STEP-BY-STEP GUIDE: How to Share Google Sheet with Editor Access */}
            <div className="mt-4 p-4 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-300 text-xs text-slate-800 space-y-3 shadow-sm">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-amber-900 text-sm">
                    ⚠️ คำแนะนำสำคัญ: วิธีเปิดสิทธิ์ให้ครูทุกคนบันทึกข้อมูลลง Google Sheet ของแอดมินได้
                  </h4>
                  <p className="text-[11px] text-amber-800 mt-1 leading-relaxed">
                    ตามระบบความปลอดภัยของ Google Workspace หากแอดมิน (<b>lukmarn.doloh@bangmaruad.ac.th</b>) ไม่ได้เปิดสิทธิ์แชร์ชีต คุณครูท่านอื่นที่ลงชื่อเข้าใช้ด้วยอีเมลตนเองจะไม่สามารถส่งข้อมูลเข้าชีตได้ (จะติด Error 403: The caller does not have permission) เพื่อให้ข้อมูลของครูทุกคนบันทึกลงชีตนี้ได้ โปรดทำตามขั้นตอนนี้:
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div className="p-3 bg-white/90 rounded-xl border border-amber-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                    <span className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center text-[11px]">1</span>
                    <span>เปิด Google Sheet</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    คลิกปุ่ม <b>"เปิดดู"</b> สีฟ้าด้านบน เพื่อเปิดหน้าต่าง Google Spreadsheet ของท่าน
                  </p>
                </div>

                <div className="p-3 bg-white/90 rounded-xl border border-amber-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                    <span className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center text-[11px]">2</span>
                    <span>กดปุ่ม "แชร์" (Share)</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    ที่มุมขวาบนของ Google Sheet ให้กดปุ่ม <b>"แชร์" (Share)</b> สีน้ำเงิน
                  </p>
                </div>

                <div className="p-3 bg-white/90 rounded-xl border border-amber-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                    <span className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center text-[11px]">3</span>
                    <span>เลือกการเข้าถึงทั่วไป</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    ตรง <b>"การเข้าถึงทั่วไป" (General Access)</b> เปลี่ยนจาก "จำกัด" เป็น <b>"ทุกคนใน โรงเรียนบ้านบางมะรวด ที่มีลิงก์"</b> หรือ "ทุกคนที่มีลิงก์"
                  </p>
                </div>

                <div className="p-3 bg-white/90 rounded-xl border border-amber-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                    <span className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center text-[11px]">4</span>
                    <span>กำหนดสิทธิ์เป็น "ผู้แก้ไข"</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    เปลี่ยนบทบาทด้านขวาจาก "ผู้มีสิทธิ์อ่าน" (Viewer) เป็น <b>"ผู้แก้ไข" (Editor)</b> แล้วกด <b>"เสร็จสิ้น"</b>
                  </p>
                </div>
              </div>

              <div className="p-2.5 bg-blue-50/80 rounded-xl border border-blue-200 flex items-center gap-2 text-[11px] text-blue-900">
                <CheckCircle2 className="w-4 h-4 text-blue-600 flex-shrink-0" />
                <span>
                  <b>เคล็ดลับ:</b> หากมีข้อมูลของครูที่บันทึกไว้ในระบบแต่ยังไม่เข้าชีต แอดมินสามารถไปที่หน้า <b>"แดชบอร์ด"</b> แล้วกดปุ่ม <b>"ซิงค์ลง Google Sheet"</b> เพื่อส่งข้อมูลทั้งหมดเข้าชีตได้ทันทีทุกเมื่อ
                </span>
              </div>
            </div>

            {/* GAS Export Card inside Sheets Tab */}
            <div className="mt-4 p-4 rounded-2xl bg-gradient-to-br from-indigo-50 via-blue-50 to-slate-50 border border-indigo-200 space-y-3">
              <div className="flex items-start gap-2.5">
                <Code2 className="w-5 h-5 text-indigo-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h4 className="font-bold text-indigo-950 text-sm">
                    ส่งออกไฟล์สำหรับใช้งานบน Google Apps Script (script.google.com)
                  </h4>
                  <p className="text-[11px] text-indigo-800 mt-0.5 leading-relaxed">
                    ดาวน์โหลดไฟล์ <b>code.gs</b> และ <b>index.html</b> ที่มีข้อมูลโรงเรียน ครู ({teachers.length} ท่าน) นักเรียน ({students.length} คน) และโลโก้ครบถ้วน นำไป Deploy เป็น Web App บน script.google.com พร้อมเชื่อม Google Sheet อัตโนมัติ
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isExportingGas}
                  onClick={() => handleDownloadGasFiles('both')}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-4 h-4" />
                  <span>{isExportingGas ? 'กำลังสร้างไฟล์...' : 'ดาวน์โหลดทั้ง code.gs และ index.html'}</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingGas}
                  onClick={() => handleDownloadGasFiles('code')}
                  className="px-3 py-2 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold rounded-xl flex items-center gap-1.5 transition cursor-pointer"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  <span>code.gs</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingGas}
                  onClick={() => handleDownloadGasFiles('html')}
                  className="px-3 py-2 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold rounded-xl flex items-center gap-1.5 transition cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>index.html</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 6: ข้อมูลโรงเรียน & PIN & ผู้รับรองรายงาน */}
      {activeTab === 'school' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <School className="w-5 h-5 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-800">
              ข้อมูลสถานศึกษาและผู้รับรองรายงาน
            </h3>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                ชื่อโรงเรียน:
              </label>
              <input
                type="text"
                value={config.schoolName}
                onChange={(e) => setConfig({ ...config, schoolName: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                หน่วยงานต้นสังกัด / สพป.:
              </label>
              <input
                type="text"
                value={config.subDistrict}
                onChange={(e) => setConfig({ ...config, subDistrict: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                ชื่อผู้พัฒนาระบบ:
              </label>
              <input
                type="text"
                value={config.developerName}
                onChange={(e) => setConfig({ ...config, developerName: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>

            {/* Approver Details */}
            <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-100 space-y-2">
              <span className="font-bold text-blue-900 block text-xs">
                ผู้รับรองรายงานการสอน (แสดงในรายงาน A4):
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    ชื่อ-นามสกุล ผู้รับรอง:
                  </label>
                  <input
                    type="text"
                    value={config.approverName || 'นายลุกมาน ดอเลาะ'}
                    onChange={(e) => setConfig({ ...config, approverName: e.target.value })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    ตำแหน่งผู้รับรอง:
                  </label>
                  <input
                    type="text"
                    value={config.approverPosition || 'รองผู้อำนวยการโรงเรียนบ้านบางมะรวด'}
                    onChange={(e) => setConfig({ ...config, approverPosition: e.target.value })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-semibold"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ภาคเรียน:
                </label>
                <input
                  type="text"
                  value={config.currentSemester}
                  onChange={(e) => setConfig({ ...config, currentSemester: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ปีการศึกษา:
                </label>
                <input
                  type="text"
                  value={config.academicYear}
                  onChange={(e) => setConfig({ ...config, academicYear: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-indigo-600" />
                  รหัสผ่านสำหรับเข้าหน้าแอดมิน (Admin PIN):
                </label>
                <input
                  type="password"
                  maxLength={6}
                  value={config.adminPin}
                  onChange={(e) => setConfig({ ...config, adminPin: e.target.value })}
                  className="w-36 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-center font-mono tracking-widest text-sm"
                />
              </div>

              <button
                type="button"
                onClick={async () => {
                  try {
                    const dataVersion = new Date().toISOString();
                    await saveSchoolConfigToFirestore({
                      ...config,
                      subjects,
                      subjectsVersion: SUBJECTS_SCHEMA_VERSION,
                      periods,
                      classrooms,
                      dataVersion,
                    });
                    fetch('/api/config', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ ...config, dataVersion }),
                    }).catch(() => {});
                    showToast('บันทึกข้อมูลโรงเรียนและอัปเดตให้ครูทุกคนเรียบร้อยแล้ว!');
                  } catch (e: any) {
                    showToast(`บันทึกไม่สำเร็จ: ${e.message}`, 'error');
                  }
                }}
                className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-sm transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>บันทึกข้อมูลโรงเรียนขึ้นระบบกลาง</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 7: SPECIAL REQUEST - สำรองข้อมูล (Backup), กู้คืนข้อมูล (Restore), และล้างข้อมูลตัวอย่างเพื่อเริ่มใช้งานจริง */}
      {activeTab === 'backup' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Database className="w-5 h-5 text-purple-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  ระบบสำรองข้อมูล (Backup) และกู้คืนข้อมูล (Restore)
                </h3>
                <p className="text-xs text-slate-500">
                  สำรองข้อมูลนักเรียน ครูผู้สอน คาบสอน และการตั้งค่าทั้งหมดเป็นไฟล์ JSON เพื่อป้องกันข้อมูลสูญหาย
                </p>
              </div>
            </div>

            {/* Backup & Restore Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Card 1: Export Backup */}
              <div className="p-4 rounded-2xl bg-purple-50/80 border border-purple-200 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-purple-700" />
                  <span className="font-bold text-purple-900 text-xs">
                    1. สำรองข้อมูลทั้งระบบ (Backup JSON)
                  </span>
                </div>
                <p className="text-[11px] text-purple-800">
                  ดาวน์โหลดไฟล์สำรองข้อมูลรวมทุกอย่างในระบบ (นักเรียน {students.length} คน, ครู {teachers.length} ท่าน, บันทึกการสอน {logs.length} คาบ)
                </p>
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="w-full py-2.5 px-4 bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>ดาวน์โหลดไฟล์สำรองข้อมูล (.json)</span>
                </button>
              </div>

              {/* Card 2: Restore Backup */}
              <div className="p-4 rounded-2xl bg-blue-50/80 border border-blue-200 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Upload className="w-4 h-4 text-blue-700" />
                  <span className="font-bold text-blue-900 text-xs">
                    2. กู้คืนข้อมูลจากไฟล์สำรอง (Restore Backup)
                  </span>
                </div>
                <p className="text-[11px] text-blue-800">
                  เลือกไฟล์สำรอง (.json) ที่เคยบันทึกไว้ เพื่อกู้คืนข้อมูลทั้งหมดกลับมาทันที
                </p>
                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleRestoreBackup}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => backupFileInputRef.current?.click()}
                  className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>เลือกไฟล์เพื่อกู้คืน (.json)</span>
                </button>
              </div>
            </div>

            {/* Broadcast Master Data Update to All Users */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5">
                <RefreshCw className="w-5 h-5 text-emerald-700 flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-emerald-950 text-sm">
                    3. เผยแพร่ข้อมูลล่าสุดให้ครูทุกคนทันที (Broadcast Master Data)
                  </h4>
                  <p className="text-[11px] text-emerald-800 mt-0.5 leading-relaxed">
                    เมื่อแอดมินอัปเดตรายชื่อนักเรียน ครู รายวิชา คาบเรียน หรือการตั้งค่าโรงเรียน ให้กดปุ่มนี้เพื่อส่งข้อมูลชุดล่าสุดขึ้นระบบกลาง ให้เครื่องของครูทุกคนอัปเดตตรงกันทันทีโดยไม่กระทบประวัติการสอนเดิม
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSyncingToCloud}
                onClick={async () => {
                  setIsSyncingToCloud(true);
                  try {
                    const dataVersion = new Date().toISOString();
                    await Promise.all([
                      saveStudentsToFirestore(students, 'lukmarn.doloh@bangmaruad.ac.th'),
                      saveTeachersToFirestore(teachers, 'lukmarn.doloh@bangmaruad.ac.th'),
                      saveSchoolConfigToFirestore({
                        ...config,
                        subjects,
                        subjectsVersion: SUBJECTS_SCHEMA_VERSION,
                        periods,
                        classrooms,
                        dataVersion,
                      }),
                    ]);
                    fetch('/api/students', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ students, updatedBy: 'lukmarn.doloh@bangmaruad.ac.th' }),
                    }).catch(() => {});
                    fetch('/api/teachers', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ teachers }),
                    }).catch(() => {});
                    showToast('ส่งข้อมูลชุดล่าสุดขึ้นระบบกลางให้ครูทุกคนเรียบร้อยแล้ว!');
                  } catch (e: any) {
                    showToast(`อัปเดตไม่สำเร็จ: ${e?.message || 'เกิดข้อผิดพลาด'}`, 'error');
                  } finally {
                    setIsSyncingToCloud(false);
                  }
                }}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncingToCloud ? 'animate-spin' : ''}`} />
                <span>{isSyncingToCloud ? 'กำลังส่งข้อมูลขึ้นระบบกลาง...' : 'อัปเดตข้อมูลกลางให้ผู้ใช้ทุกคนทันที'}</span>
              </button>
            </div>

            {/* Export for Google Apps Script (script.google.com) */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50 to-blue-50 border border-indigo-200 space-y-3 text-xs">
              <div className="flex items-start gap-2.5">
                <Code2 className="w-5 h-5 text-indigo-700 flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-indigo-950 text-sm">
                    3. ส่งออกไฟล์สำหรับใช้งานใน Google Apps Script (script.google.com)
                  </h4>
                  <p className="text-[11px] text-indigo-800 mt-0.5 leading-relaxed">
                    ระบบจะแพ็กการตั้งค่าโรงเรียน รายชื่อครู ({teachers.length} ท่าน) รายชื่อนักเรียน ({students.length} คน) โลโก้ และลายเซ็นผู้รับรองปัจจุบัน ออกเป็นไฟล์ <b>code.gs</b> และ <b>index.html</b> สำหรับนำไป Deploy บน <b>script.google.com</b> ได้ทันที
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 bg-white/90 rounded-xl border border-indigo-200/80 space-y-2">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <FileCode2 className="w-4 h-4 text-indigo-600" />
                    <span>ไฟล์ที่ 1: code.gs (ฝั่ง Server / Google Sheet)</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isExportingGas}
                      onClick={() => handleDownloadGasFiles('code')}
                      className="flex-1 py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>ดาวน์โหลด code.gs</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingGas}
                      onClick={() => handleCopyGasFile('code')}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>คัดลอก</span>
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-white/90 rounded-xl border border-indigo-200/80 space-y-2">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-blue-600" />
                    <span>ไฟล์ที่ 2: index.html (หน้าเว็บแอปทั้งหมด)</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isExportingGas}
                      onClick={() => handleDownloadGasFiles('html')}
                      className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>ดาวน์โหลด index.html</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingGas}
                      onClick={() => handleCopyGasFile('html')}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>คัดลอก</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={isExportingGas}
                  onClick={() => handleDownloadGasFiles('both')}
                  className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-4 h-4" />
                  <span>{isExportingGas ? 'กำลังสร้างไฟล์...' : 'ดาวน์โหลดพร้อมกันทั้ง 2 ไฟล์ (code.gs + index.html)'}</span>
                </button>
                <span className="text-[11px] text-indigo-900">
                  ขั้นตอน: เปิด script.google.com &gt; สร้างโปรเจกต์ &gt; วาง Code.gs &gt; เพิ่มไฟล์ HTML ชื่อ index &gt; Deploy Web app
                </span>
              </div>
            </div>

            {/* Clear Mock Data for Real School Operation */}
            <div className="pt-4 border-t border-slate-100">
              <h4 className="text-xs font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                การเตรียมระบบสำหรับการใช้งานจริงของโรงเรียน
              </h4>

              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3 text-xs">
                <div>
                  <span className="font-bold text-amber-950 block text-xs">
                    สถานะข้อมูลปัจจุบันในระบบ:
                  </span>
                  <div className="flex flex-wrap gap-2 mt-1.5 text-[11px]">
                    <span className="px-2 py-1 bg-white border border-amber-300 rounded-lg text-slate-700 font-medium">
                      บันทึกการสอน: <b>{logs.length} คาบ</b>
                    </span>
                    <span className="px-2 py-1 bg-white border border-amber-300 rounded-lg text-slate-700 font-medium">
                      รายชื่อนักเรียน: <b>{students.length} คน</b>
                    </span>
                    <span className="px-2 py-1 bg-white border border-amber-300 rounded-lg text-slate-700 font-medium">
                      ครูผู้สอน: <b>{teachers.length} ท่าน</b>
                    </span>
                  </div>
                </div>

                <p className="text-amber-900 leading-relaxed text-[11px]">
                  ในการใช้งานจริง แอดมินสามารถกดปุ่ม <b>"ล้างข้อมูลตัวอย่างทั้งหมดเพื่อเริ่มใช้งานจริง"</b> ด้านล่าง
                  เพื่อล้างบันทึกการสอนสมมุติและรายชื่อนักเรียนตัวอย่างทั้งหมดออกทันที
                  เพื่อให้โรงเรียนบ้านบางมะรวดเริ่มบันทึกข้อมูลจริงได้ 100%
                </p>

                {/* Primary Clear All Button */}
                <div className="pt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleClearAllMockData}
                    className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl flex items-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>ล้างข้อมูลตัวอย่างทั้งหมดเพื่อเริ่มใช้งานจริง</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLoadDemoData}
                    className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-xl flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>โหลดข้อมูลตัวอย่างสำหรับการทดสอบ</span>
                  </button>
                </div>

                {/* Granular clear buttons */}
                <div className="pt-2 border-t border-amber-200/60 flex flex-wrap gap-2 text-[11px]">
                  <span className="text-amber-800 self-center">หรือเลือกล้างเฉพาะส่วน:</span>
                  <button
                    type="button"
                    onClick={handleClearLogsOnly}
                    className="px-2.5 py-1 bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-rose-700 font-semibold rounded-lg cursor-pointer"
                  >
                    ล้างเฉพาะบันทึกการสอน ({logs.length})
                  </button>
                  <button
                    type="button"
                    onClick={handleClearStudentsOnly}
                    className="px-2.5 py-1 bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-rose-700 font-semibold rounded-lg cursor-pointer"
                  >
                    ล้างเฉพาะนักเรียนทั้งหมด ({students.length})
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FAIL-SAFE IN-APP CONFIRMATION MODAL (Replaces blocked window.confirm) */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 shadow-2xl space-y-4 border border-slate-200 animate-scale-in">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                  confirmModal.isDanger
                    ? 'bg-rose-100 text-rose-600'
                    : 'bg-blue-100 text-blue-600'
                }`}
              >
                {confirmModal.isDanger ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <AlertCircle className="w-5 h-5" />
                )}
              </div>
              <div className="flex-1">
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  {confirmModal.title}
                </h3>
                <p className="text-xs text-slate-600 mt-1 whitespace-pre-line leading-relaxed">
                  {confirmModal.description}
                </p>
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className={`flex-1 py-2.5 rounded-xl text-white font-bold text-xs transition shadow-sm active:scale-95 cursor-pointer ${
                  confirmModal.isDanger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {confirmModal.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
