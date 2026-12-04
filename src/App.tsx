import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import {
  DEFAULT_PERIODS,
  DEFAULT_SUBJECTS,
  SUBJECTS_SCHEMA_VERSION,
  DEFAULT_CLASSROOMS,
  DEFAULT_STUDENTS,
  DEFAULT_TEACHERS,
  DEFAULT_CONFIG,
  deduplicateTeachers,
  deduplicateStudents,
  filterBlockedPeople,
  resolveOfficialThaiTeacherNameByEmail,
} from './data/initialData';
import { Period, Classroom, Student, Teacher, TeachingLog, AppConfig, DeletedLogTombstone } from './types';
import { initAuth, googleSignIn, logout as fbLogout, getRememberedAuthUser } from './services/firebase';
import { ensureCameraPermissionOnce } from './utils/cameraPermission';
import {
  updateTeachingLogInSheet,
  deleteTeachingLogFromSheet,
  fetchTeachingLogsFromSheet,
} from './services/googleSheets';
import {
  fetchSchoolConfigFromFirestore,
  saveSchoolConfigToFirestore,
  fetchStudentsFromFirestore,
  fetchTeachersFromFirestore,
  subscribeTeachingLogs,
  fetchTeachingLogsAndTombstonesFromFirestore,
  saveTeachingLogToFirestore,
  markTeachingLogDeletedInFirestore,
  deleteTeachingLogFromFirestore,
  updateLogSyncStatusInFirestore,
  ensureBundledRostersMigrated,
  subscribeFirestoreQuotaStatus,
  getFirestoreQuotaStatus,
  FirestoreQuotaStatus,
  FirestoreLogScope,
} from './services/firestoreSync';
import { Navbar } from './components/Navbar';
import { SecureTeacherLogin } from './components/SecureTeacherLogin';
import { ShareQrModal } from './components/ShareQrModal';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { Wifi, WifiOff, CloudUpload, CheckCircle2, Loader2, AlertTriangle, Clock } from 'lucide-react';

const TeacherLogForm = lazyWithRetry(() =>
  import('./components/TeacherLogForm').then((m) => ({ default: m.TeacherLogForm }))
);
const TeacherLogHistory = lazyWithRetry(() =>
  import('./components/TeacherLogHistory').then((m) => ({ default: m.TeacherLogHistory }))
);
const AdminDashboard = lazyWithRetry(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const AdminSettings = lazyWithRetry(() =>
  import('./components/AdminSettings').then((m) => ({ default: m.AdminSettings }))
);

// Local storage keys
const STORAGE_KEYS = {
  LOGS: 'teacher_app_logs_v2',
  CLASSROOMS: 'teacher_app_classrooms_v2',
  STUDENTS: 'teacher_app_students_v2',
  TEACHERS: 'teacher_app_teachers_v2',
  SUBJECTS: 'teacher_app_subjects_v3',
  PERIODS: 'teacher_app_periods_v2',
  CONFIG: 'teacher_app_config_v2',
  TEACHER_NAME: 'teacher_app_saved_name_v2',
  DELETED_LOG_IDS: 'teacher_app_deleted_log_ids_v2',
  DELETED_TOMBSTONES: 'teacher_app_deleted_log_tombstones_v1',
  LOGS_CLEARED_AT: 'teacher_app_logs_cleared_at_v1',
  PENDING_CLOUD_LOGS: 'teacher_app_pending_firestore_logs_v1',
  MASTER_SYNC_META: 'teacher_app_master_sync_meta_v1',
};

const MASTER_CONFIG_CACHE_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours: skips Firestore reads on returning teacher opens
const TEACHER_LOGS_FETCH_COOLDOWN_MS = 3 * 60 * 1000; // 3 minutes between teacher history fetches

function getRecentCutoffDateStr(daysBack = 30): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - daysBack);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function getIsoMs(iso?: string | null): number {
  if (!iso) return 0;
  const ts = new Date(iso).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

function getLogRevisionTime(log: Partial<TeachingLog> | undefined | null): number {
  if (!log) return 0;
  return getIsoMs(log.updatedAt || log.createdAt || '');
}

function sortTeachingLogs(list: TeachingLog[]): TeachingLog[] {
  return [...list].sort((a, b) => {
    const timeA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
    const timeB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
    if (timeB !== timeA) return timeB - timeA;
    return getLogRevisionTime(b) - getLogRevisionTime(a);
  });
}

function stripTombstoneFields(log: TeachingLog): TeachingLog {
  const { isDeleted: _d, deletedAt: _da, sheetDeletePending: _sp, ...clean } = log;
  return clean;
}

export default function App() {
  // Navigation tab
  const [currentTab, setCurrentTab] = useState<'form' | 'history' | 'dashboard' | 'settings'>('form');
  const [isAdminUnlocked, setIsAdminUnlocked] = useState<boolean>(false);
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);

  // Online status & Auto-sync state
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [autoSyncState, setAutoSyncState] = useState<{
    isSyncing: boolean;
    pendingCount: number;
    syncedCount: number;
    message: string | null;
  }>({
    isSyncing: false,
    pendingCount: 0,
    syncedCount: 0,
    message: null,
  });

  const isSyncingRef = useRef<boolean>(false);
  const [tombstoneVersion, setTombstoneVersion] = useState<number>(0);
  const [firestoreQuotaStatus, setFirestoreQuotaStatus] = useState<FirestoreQuotaStatus>(() =>
    getFirestoreQuotaStatus()
  );
  const [isAfterFourPm, setIsAfterFourPm] = useState<boolean>(() => new Date().getHours() >= 16);
  const [dismissedAfternoonCount, setDismissedAfternoonCount] = useState<number | null>(null);

  const deletedTombstonesRef = useRef<Map<string, DeletedLogTombstone>>((() => {
    const map = new Map<string, DeletedLogTombstone>();
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.DELETED_TOMBSTONES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((t: any) => {
            if (t && t.id) {
              map.set(String(t.id), {
                id: String(t.id),
                deletedAt: t.deletedAt || new Date().toISOString(),
                sheetDeleted: Boolean(t.sheetDeleted),
              });
            }
          });
        }
      }
      const legacySession = sessionStorage.getItem(STORAGE_KEYS.DELETED_LOG_IDS);
      if (legacySession) {
        const parsedIds = JSON.parse(legacySession);
        if (Array.isArray(parsedIds)) {
          parsedIds.forEach((id: any) => {
            const key = String(id);
            if (!map.has(key)) {
              map.set(key, { id: key, deletedAt: new Date().toISOString(), sheetDeleted: false });
            }
          });
        }
      }
    } catch {}
    return map;
  })());

  const cloudLogsRef = useRef<TeachingLog[]>([]);
  const hasCloudSnapshotRef = useRef<boolean>(false);
  const sheetLogsRef = useRef<TeachingLog[]>([]);
  const hasSheetDataRef = useRef<boolean>(false);
  const serverLogsRef = useRef<TeachingLog[]>([]);
  const hasServerDataRef = useRef<boolean>(false);
  const logsClearedAtRef = useRef<string>(localStorage.getItem(STORAGE_KEYS.LOGS_CLEARED_AT) || '');
  const pendingLocalUpsertsRef = useRef<Map<string, TeachingLog>>((() => {
    const map = new Map<string, TeachingLog>();
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PENDING_CLOUD_LOGS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const clearedMs = getIsoMs(localStorage.getItem(STORAGE_KEYS.LOGS_CLEARED_AT) || '');
          parsed.forEach((l: any) => {
            if (!l || !l.id || l.isDeleted) return;
            const rev = getLogRevisionTime(l);
            if (clearedMs > 0 && rev <= clearedMs) return;
            const tomb = deletedTombstonesRef.current.get(String(l.id));
            if (tomb && getIsoMs(tomb.deletedAt) >= rev) return;
            map.set(String(l.id), l as TeachingLog);
          });
        }
      }
    } catch {}
    return map;
  })());
  const isFlushingPendingCloudRef = useRef<boolean>(false);
  const sheetAuthErrorCacheRef = useRef<Map<string, string>>(new Map());
  const lastServerEtagRef = useRef<string>('');
  const skipNextStudentPostRef = useRef<boolean>(true);
  const skipNextTeacherPostRef = useRef<boolean>(true);
  const didMountStorageWriteRef = useRef<boolean>(false);
  const didMigrateSubjectsToCloudRef = useRef<boolean>(false);
  const cloudUnsubsRef = useRef<(() => void)[]>([]);
  const logsUnsubRef = useRef<(() => void) | null>(null);
  const activeLogScopeKeyRef = useRef<string>('');
  const listenersAttachedRef = useRef<boolean>(false);
  const lastSyncedLoginUidRef = useRef<string | null>(null);
  const lastInteractiveLoginAtRef = useRef<number>(0);
  const isLoginSyncRunningRef = useRef<boolean>(false);
  const isPullingSheetRef = useRef<boolean>(false);
  const lastLogsFetchAtRef = useRef<number>(0);
  const loginSyncBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auth state (restores optimistically from localStorage on frame 1 so app opens immediately)
  const [googleUser, setGoogleUser] = useState<any>(() => {
    const remembered = getRememberedAuthUser();
    return remembered
      ? {
          uid: remembered.uid,
          email: remembered.email,
          displayName: remembered.displayName,
          photoURL: remembered.photoURL,
          isOptimistic: true,
        }
      : null;
  });
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);
  const [hasNewVersion, setHasNewVersion] = useState<boolean>(false);

  // Check if current user is the administrator (นายลุกมาน ดอเลาะ)
  const ADMIN_EMAIL = 'lukmarn.doloh@bangmaruad.ac.th';
  const UNASSIGNED_HOMEROOM_TEST_EMAILS = new Set(['deputy.lukmarn@bangmaruad.ac.th']);
  const userEmail = (googleUser?.email || '').toLowerCase().trim();
  const isAdmin = userEmail === ADMIN_EMAIL;
  const isAdminRef = useRef<boolean>(isAdmin);
  isAdminRef.current = isAdmin;

  // App Master Data (initialized from localStorage or default)
  const [periods, setPeriods] = useState<Period[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.PERIODS);
    return saved ? JSON.parse(saved) : DEFAULT_PERIODS;
  });

  const [subjects, setSubjects] = useState<string[]>(() => {
    const SCHEMA_KEY = 'teacher_app_subjects_schema_v1';
    try {
      localStorage.removeItem('teacher_app_subjects_v2');
      const storedVersion = localStorage.getItem(SCHEMA_KEY);
      const saved = localStorage.getItem(STORAGE_KEYS.SUBJECTS);
      if (saved && storedVersion === SUBJECTS_SCHEMA_VERSION) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      localStorage.setItem(SCHEMA_KEY, SUBJECTS_SCHEMA_VERSION);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const merged = Array.from(new Set([...DEFAULT_SUBJECTS, ...parsed]));
          localStorage.setItem(STORAGE_KEYS.SUBJECTS, JSON.stringify(merged));
          return merged;
        }
      }
    } catch {}
    return DEFAULT_SUBJECTS;
  });

  const [classrooms, setClassrooms] = useState<Classroom[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.CLASSROOMS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.homeroomTeacherName) {
          return parsed;
        }
      } catch {}
    }
    return DEFAULT_CLASSROOMS;
  });

  const [students, setStudents] = useState<Student[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.STUDENTS);
    if (saved) {
      try {
        const parsed = deduplicateStudents(JSON.parse(saved));
        if (Array.isArray(parsed) && parsed.length >= DEFAULT_STUDENTS.length) {
          return parsed;
        }
      } catch {}
    }
    return DEFAULT_STUDENTS;
  });

  const [teachers, setTeachers] = useState<Teacher[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.TEACHERS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const deduped = deduplicateTeachers(parsed);
        const hasHomerooms = deduped.some((t: any) => t.homeroomClassroomId === 'p1_1');
        if (Array.isArray(deduped) && deduped.length >= DEFAULT_TEACHERS.length && hasHomerooms) {
          return deduped;
        }
        if (Array.isArray(deduped) && deduped.length > 0 && hasHomerooms) {
          const sigById = new Map(deduped.filter((t: Teacher) => t.signatureUrl).map((t: Teacher) => [t.id, t.signatureUrl]));
          return DEFAULT_TEACHERS.map((t) => ({
            ...t,
            signatureUrl: sigById.get(t.id) || t.signatureUrl,
          }));
        }
      } catch {}
    }
    return DEFAULT_TEACHERS;
  });

  const [config, setConfig] = useState<AppConfig>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.CONFIG);
    return saved ? JSON.parse(saved) : DEFAULT_CONFIG;
  });
  const configRef = useRef<AppConfig>(config);
  configRef.current = config;

  const [teacherName, setTeacherName] = useState<string>(() => {
    const remembered = getRememberedAuthUser();
    if (remembered?.email) {
      const officialName = resolveOfficialThaiTeacherNameByEmail(remembered.email);
      if (officialName) return officialName;
    }
    return localStorage.getItem(STORAGE_KEYS.TEACHER_NAME) || 'นายลุกมาน ดอเลาะ';
  });

  const studentsRef = useRef<Student[]>(students);
  studentsRef.current = students;

  const teachersRef = useRef<Teacher[]>(teachers);
  useEffect(() => {
    teachersRef.current = teachers;
  }, [teachers]);

  // Helper to determine the homeroom classroom ID for the current logged-in teacher
  const homeroomClassroomId = useMemo(() => {
    // Test homeroom account with no specific classroom lock
    if (UNASSIGNED_HOMEROOM_TEST_EMAILS.has(userEmail)) {
      return undefined;
    }

    // 1. Match by email in teachers list
    const matchedByEmail = teachers.find(
      (t) => t.email && userEmail && t.email.toLowerCase().trim() === userEmail && t.homeroomClassroomId
    );
    if (matchedByEmail?.homeroomClassroomId) return matchedByEmail.homeroomClassroomId;

    // 2. Match by active teacherName in teachers list (with homeroomClassroomId)
    const cleanCurrent = (teacherName || '').replace(/^(นางสาว|นาง|นาย|ครู)/, '').trim().toLowerCase();
    if (!cleanCurrent) return undefined;

    const matchedByName = teachers.find((t) => {
      if (!t.homeroomClassroomId) return false;
      const cleanT = t.name.replace(/^(นางสาว|นาง|นาย|ครู)/, '').trim().toLowerCase();
      return cleanT.includes(cleanCurrent) || cleanCurrent.includes(cleanT);
    });
    if (matchedByName?.homeroomClassroomId) return matchedByName.homeroomClassroomId;

    // 3. Match against classrooms homeroomTeacherName
    const matchedByClass = classrooms.find((c) => {
      if (!c.homeroomTeacherName) return false;
      const cleanH = c.homeroomTeacherName.replace(/^(นางสาว|นาง|นาย|ครู)/, '').trim().toLowerCase();
      return cleanH.includes(cleanCurrent) || cleanCurrent.includes(cleanH);
    });
    return matchedByClass?.id;
  }, [teachers, classrooms, userEmail, teacherName]);

  const isHomeroomTeacher = Boolean(homeroomClassroomId) || UNASSIGNED_HOMEROOM_TEST_EMAILS.has(userEmail);

  const firestoreLogScope = useMemo<FirestoreLogScope>(() => {
    if (isAdmin || UNASSIGNED_HOMEROOM_TEST_EMAILS.has(userEmail)) {
      return {
        role: 'admin',
        email: googleUser?.email || userEmail,
        sinceDate: getRecentCutoffDateStr(30),
      };
    }
    if (homeroomClassroomId) {
      return {
        role: 'homeroom',
        email: googleUser?.email || userEmail,
        teacherName,
        classroomId: homeroomClassroomId,
      };
    }
    return {
      role: 'teacher',
      email: googleUser?.email || userEmail,
      teacherName,
    };
  }, [isAdmin, userEmail, googleUser?.email, homeroomClassroomId, teacherName]);

  const firestoreLogScopeRef = useRef<FirestoreLogScope>(firestoreLogScope);
  firestoreLogScopeRef.current = firestoreLogScope;

  // Enforce access control:
  // Admin: form, history, dashboard, settings
  // Homeroom teacher: form, history, dashboard
  // Regular teacher: form, history
  useEffect(() => {
    if (!isAdmin && !isHomeroomTeacher && (currentTab === 'dashboard' || currentTab === 'settings')) {
      setCurrentTab('form');
    } else if (!isAdmin && isHomeroomTeacher && currentTab === 'settings') {
      setCurrentTab('dashboard');
    }
  }, [isAdmin, isHomeroomTeacher, currentTab]);

  // Teaching Logs - Initial state is clean & empty; also filters out any known deleted tombstones or pre-clear records
  const [logs, setLogs] = useState<TeachingLog[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.LOGS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const clearedMs = getIsoMs(logsClearedAtRef.current);
          return parsed.filter((l: any) => {
            if (!l || !l.id || l.id.startsWith('LOG-sample-') || l.isDeleted) return false;
            const tomb = deletedTombstonesRef.current.get(l.id);
            if (tomb && getIsoMs(tomb.deletedAt) >= getLogRevisionTime(l)) return false;
            if (clearedMs > 0 && getLogRevisionTime(l) <= clearedMs) return false;
            return true;
          });
        }
      } catch {
        return [];
      }
    }
    return [];
  });
  const logsRef = useRef<TeachingLog[]>(logs);
  logsRef.current = logs;

  const persistTombstones = () => {
    try {
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      for (const [id, tomb] of deletedTombstonesRef.current.entries()) {
        if (tomb.sheetDeleted && getIsoMs(tomb.deletedAt) < cutoff) {
          deletedTombstonesRef.current.delete(id);
        }
      }
      localStorage.setItem(
        STORAGE_KEYS.DELETED_TOMBSTONES,
        JSON.stringify(Array.from(deletedTombstonesRef.current.values()))
      );
      setTombstoneVersion((v) => v + 1);
    } catch {}
  };

  const persistPendingUpserts = () => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.PENDING_CLOUD_LOGS,
        JSON.stringify(Array.from(pendingLocalUpsertsRef.current.values()))
      );
    } catch {}
  };

  const applyClearTimestamp = (clearedAtIso?: string) => {
    if (!clearedAtIso) return;
    const incomingMs = getIsoMs(clearedAtIso);
    const currentMs = getIsoMs(logsClearedAtRef.current);
    if (incomingMs <= currentMs) return;

    logsClearedAtRef.current = clearedAtIso;
    localStorage.setItem(STORAGE_KEYS.LOGS_CLEARED_AT, clearedAtIso);

    cloudLogsRef.current = cloudLogsRef.current.filter((l) => getLogRevisionTime(l) > incomingMs);
    sheetLogsRef.current = sheetLogsRef.current.filter((l) => getLogRevisionTime(l) > incomingMs);
    serverLogsRef.current = serverLogsRef.current.filter((l) => getLogRevisionTime(l) > incomingMs);
    for (const [id, pending] of pendingLocalUpsertsRef.current.entries()) {
      if (getLogRevisionTime(pending) <= incomingMs) {
        pendingLocalUpsertsRef.current.delete(id);
      }
    }
    persistPendingUpserts();
    for (const [id, tomb] of deletedTombstonesRef.current.entries()) {
      if (getIsoMs(tomb.deletedAt) <= incomingMs) {
        deletedTombstonesRef.current.delete(id);
      }
    }
    persistTombstones();
  };

  const ingestIncomingTombstones = (tombstones?: DeletedLogTombstone[]) => {
    if (!Array.isArray(tombstones) || tombstones.length === 0) return;
    let changed = false;
    const clearedMs = getIsoMs(logsClearedAtRef.current);

    tombstones.forEach((t) => {
      if (!t || !t.id) return;
      const tombMs = getIsoMs(t.deletedAt);
      if (clearedMs > 0 && tombMs <= clearedMs) return;

      const existing = deletedTombstonesRef.current.get(t.id);
      if (!existing) {
        deletedTombstonesRef.current.set(t.id, {
          id: t.id,
          deletedAt: t.deletedAt || new Date().toISOString(),
          sheetDeleted: Boolean(t.sheetDeleted),
        });
        changed = true;
      } else {
        const exMs = getIsoMs(existing.deletedAt);
        const nextSheetDeleted =
          tombMs > exMs ? Boolean(t.sheetDeleted) : existing.sheetDeleted || Boolean(t.sheetDeleted);
        const nextDeletedAt = tombMs > exMs ? t.deletedAt : existing.deletedAt;
        if (nextSheetDeleted !== existing.sheetDeleted || nextDeletedAt !== existing.deletedAt) {
          deletedTombstonesRef.current.set(t.id, {
            id: t.id,
            deletedAt: nextDeletedAt,
            sheetDeleted: nextSheetDeleted,
          });
          changed = true;
        }
      }

      const pending = pendingLocalUpsertsRef.current.get(t.id);
      if (pending && tombMs >= getLogRevisionTime(pending)) {
        pendingLocalUpsertsRef.current.delete(t.id);
        persistPendingUpserts();
      }
    });

    if (changed) {
      persistTombstones();
    }
  };

  // Authoritative reconciliation: builds live logs from Firestore + Google Sheet + server DB + pending optimistic writes
  // Preserves local/cached photos & signatures when merging against lightweight Sheet rows.
  const reconcileLogsState = () => {
    const clearedMs = getIsoMs(logsClearedAtRef.current);

    setLogs((prev) => {
      const candidateMap = new Map<string, TeachingLog>();
      const localMediaCache = new Map<string, { photoUrl?: string; signatureUrl?: string }>();
      prev.forEach((p) => {
        if (p?.id && (p.photoUrl || p.signatureUrl)) {
          localMediaCache.set(p.id, { photoUrl: p.photoUrl, signatureUrl: p.signatureUrl });
        }
      });

      const consider = (raw: TeachingLog) => {
        if (!raw || !raw.id || raw.id.startsWith('LOG-sample-') || raw.isDeleted) return;
        const candidate = stripTombstoneFields(raw);
        const candRev = getLogRevisionTime(candidate);

        if (clearedMs > 0 && candRev <= clearedMs) return;

        const tomb = deletedTombstonesRef.current.get(candidate.id);
        if (tomb) {
          const tombMs = getIsoMs(tomb.deletedAt);
          if (tombMs >= candRev) return;
          // Re-created or updated strictly after tombstone -> clear stale tombstone
          deletedTombstonesRef.current.delete(candidate.id);
          persistTombstones();
        }

        const cachedMedia = localMediaCache.get(candidate.id);
        const enrichedCandidate: TeachingLog = {
          ...candidate,
          photoUrl: candidate.photoUrl || cachedMedia?.photoUrl || '',
          signatureUrl: candidate.signatureUrl || cachedMedia?.signatureUrl || '',
        };

        const existing = candidateMap.get(enrichedCandidate.id);
        if (!existing) {
          candidateMap.set(enrichedCandidate.id, enrichedCandidate);
          return;
        }

        const existingRev = getLogRevisionTime(existing);
        const candWins = candRev > existingRev;
        const winner = candWins ? enrichedCandidate : existing;
        const loser = candWins ? existing : enrichedCandidate;
        candidateMap.set(enrichedCandidate.id, {
          ...winner,
          photoUrl: winner.photoUrl || loser.photoUrl || '',
          signatureUrl: winner.signatureUrl || loser.signatureUrl || '',
          syncedToGoogleSheets: Boolean(winner.syncedToGoogleSheets || loser.syncedToGoogleSheets),
          absentStudentIds:
            winner.absentStudentIds.length >= loser.absentStudentIds.length
              ? winner.absentStudentIds
              : loser.absentStudentIds,
        });
      };

      const hasRemoteAuthority =
        hasCloudSnapshotRef.current || hasServerDataRef.current || hasSheetDataRef.current;
      if (!hasRemoteAuthority) {
        prev.forEach(consider);
      } else {
        if (hasSheetDataRef.current) {
          sheetLogsRef.current.forEach(consider);
        }
        cloudLogsRef.current.forEach(consider);
        serverLogsRef.current.forEach(consider);
        if (!hasCloudSnapshotRef.current) {
          prev.forEach((p) => {
            if (p && !p.syncedToGoogleSheets) consider(p);
          });
        }
      }
      pendingLocalUpsertsRef.current.forEach(consider);

      // Prune pendingLocalUpserts once Firestore cloud snapshot reflects >= revision
      let pendingPruned = false;
      for (const [id, pending] of pendingLocalUpsertsRef.current.entries()) {
        const pendingRev = getLogRevisionTime(pending);
        const cloudMatch = cloudLogsRef.current.find((l) => l.id === id);
        const cloudRev = getLogRevisionTime(cloudMatch);
        if (cloudRev >= pendingRev && cloudRev > 0) {
          pendingLocalUpsertsRef.current.delete(id);
          pendingPruned = true;
        }
      }
      if (pendingPruned) {
        persistPendingUpserts();
      }

      return sortTeachingLogs(Array.from(candidateMap.values()));
    });
  };

  const upsertCloudLogCache = (log: TeachingLog) => {
    const clean = stripTombstoneFields(log);
    const idx = cloudLogsRef.current.findIndex((item) => item.id === clean.id);
    if (idx >= 0) {
      cloudLogsRef.current = [
        ...cloudLogsRef.current.slice(0, idx),
        clean,
        ...cloudLogsRef.current.slice(idx + 1),
      ];
    } else {
      cloudLogsRef.current = [clean, ...cloudLogsRef.current];
    }
  };

  const upsertSheetLogCache = (log: TeachingLog) => {
    if (!hasSheetDataRef.current) return;
    const clean = stripTombstoneFields(log);
    const idx = sheetLogsRef.current.findIndex((item) => item.id === clean.id);
    if (idx >= 0) {
      sheetLogsRef.current = [
        ...sheetLogsRef.current.slice(0, idx),
        clean,
        ...sheetLogsRef.current.slice(idx + 1),
      ];
    } else {
      sheetLogsRef.current = [clean, ...sheetLogsRef.current];
    }
  };

  const flushPendingLogsToFirestore = async (forceRetry = false) => {
    if (isFlushingPendingCloudRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (!forceRetry && getFirestoreQuotaStatus().writeExhausted) return;
    if (pendingLocalUpsertsRef.current.size === 0) return;

    isFlushingPendingCloudRef.current = true;
    try {
      const entries = Array.from(pendingLocalUpsertsRef.current.values());
      let changed = false;
      for (const pendingLog of entries) {
        if (!forceRetry && getFirestoreQuotaStatus().writeExhausted) break;
        const ok = await saveTeachingLogToFirestore(pendingLog, forceRetry).catch(() => false);
        if (ok) {
          upsertCloudLogCache(pendingLog);
          fetch('/api/logs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(pendingLog),
          }).catch(() => {});
          pendingLocalUpsertsRef.current.delete(pendingLog.id);
          changed = true;
        }
      }
      if (changed) {
        persistPendingUpserts();
        reconcileLogsState();
      }
    } finally {
      isFlushingPendingCloudRef.current = false;
    }
  };

  // Save changes to localStorage (skip synchronous JSON stringify on first hydration pass)
  useEffect(() => {
    if (!didMountStorageWriteRef.current) return;
    localStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(logs));
  }, [logs]);

  useEffect(() => {
    if (!didMountStorageWriteRef.current) return;
    localStorage.setItem(STORAGE_KEYS.CLASSROOMS, JSON.stringify(classrooms));
  }, [classrooms]);

  useEffect(() => {
    if (!didMountStorageWriteRef.current) return;
    localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
    if (skipNextStudentPostRef.current) {
      skipNextStudentPostRef.current = false;
      return;
    }
    // Push to server only when admin actively modified students
    if (isAdminRef.current) {
      fetch('/api/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          students,
          updatedBy: 'lukmarn.doloh@bangmaruad.ac.th',
        }),
      }).catch((err) => console.warn('Auto sync students to server failed:', err));
    }
  }, [students]);

  useEffect(() => {
    if (!didMountStorageWriteRef.current) return;
    localStorage.setItem(STORAGE_KEYS.TEACHERS, JSON.stringify(teachers));
    if (skipNextTeacherPostRef.current) {
      skipNextTeacherPostRef.current = false;
      return;
    }
    if (isAdminRef.current && teachers.length > 0) {
      fetch('/api/teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teachers }),
      }).catch(() => {});
    }
  }, [teachers]);

  useEffect(() => {
    if (!didMountStorageWriteRef.current) return;
    localStorage.setItem(STORAGE_KEYS.SUBJECTS, JSON.stringify(subjects));
  }, [subjects]);

  useEffect(() => {
    if (!didMountStorageWriteRef.current) return;
    localStorage.setItem(STORAGE_KEYS.PERIODS, JSON.stringify(periods));
  }, [periods]);

  useEffect(() => {
    if (!didMountStorageWriteRef.current) return;
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(config));
  }, [config]);

  useEffect(() => {
    if (!didMountStorageWriteRef.current) {
      didMountStorageWriteRef.current = true;
      return;
    }
    localStorage.setItem(STORAGE_KEYS.TEACHER_NAME, teacherName);
  }, [teacherName]);

  // Helper to resolve Thai teacher name from Google account or teacher roster
  const resolveThaiTeacherName = (user: any, teacherList: Teacher[] = teachersRef.current): string => {
    if (!user) return 'ครูผู้สอน';
    const email = (user.email || '').toLowerCase().trim();

    // 1. Check teacher list for matched email
    const matched = teacherList.find((t) => t.email && t.email.toLowerCase().trim() === email);
    if (matched) return matched.name;

    // 2. Check official email-to-Thai-name mapping
    const officialByEmail = resolveOfficialThaiTeacherNameByEmail(email);
    if (officialByEmail) return officialByEmail;

    // 3. Check if displayName is in Thai (contains Thai characters)
    const displayName = user.displayName || '';
    if (/[\u0E00-\u0E7F]/.test(displayName)) {
      return displayName;
    }

    // 4. Default fallback based on common school users or email prefix
    if (email.startsWith('lukmarn')) {
      return 'นายลุกมาน ดอเลาะ';
    }

    return displayName || 'ครูผู้สอน';
  };

  // Auto-authorize camera permission on first use and remember for subsequent visits
  useEffect(() => {
    ensureCameraPermissionOnce();
  }, []);

  // Firebase auth initialization (runs in background while UI renders immediately)
  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setAuthErrorMessage(null);
        const resolvedName = resolveThaiTeacherName(user, teachersRef.current);
        setTeacherName(resolvedName);
        ensureCameraPermissionOnce();

        const justSignedInInteractively =
          lastSyncedLoginUidRef.current === user.uid &&
          Date.now() - lastInteractiveLoginAtRef.current < 5000;
        if (!justSignedInInteractively) {
          lastSyncedLoginUidRef.current = user.uid;
          void syncDatabaseOnLogin(user, {
            accessTokenOverride: token,
            reason: 'session-login',
          });
        }
      },
      () => {
        lastSyncedLoginUidRef.current = null;
        detachFirestoreListeners();
        setGoogleUser(null);
        setAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  // Re-sync Thai teacher name if master teacher list arrives from cloud or email mapping matches
  useEffect(() => {
    if (!googleUser?.email) return;
    const resolved = resolveThaiTeacherName(googleUser, teachers);
    if (resolved && /[\u0E00-\u0E7F]/.test(resolved)) {
      setTeacherName(resolved);
    }
  }, [teachers, googleUser]);

  // Clear Sheet auth error cooldown whenever token refreshes / user re-authenticates
  useEffect(() => {
    sheetAuthErrorCacheRef.current.clear();
  }, [accessToken]);

  // SPECIAL FEATURE: AUTO-SYNC WHEN CONNECTED TO INTERNET OR WHEN LOGS / PENDING DELETES CHANGE
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      triggerAutoSync();
      flushPendingLogsToFirestore(true);
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [accessToken, config.spreadsheetId, logs, tombstoneVersion]);

  // Auto-sync function: updates/appends unsynced logs IN PLACE and deletes pending tombstones from Google Sheets
  const triggerAutoSync = async (options?: {
    accessTokenOverride?: string | null;
    spreadsheetIdOverride?: string;
    sheetNameOverride?: string;
  }): Promise<number> => {
    if (isSyncingRef.current) return 0;
    const effectiveToken = options?.accessTokenOverride ?? accessToken;
    const effectiveSpreadsheetId = options?.spreadsheetIdOverride ?? configRef.current.spreadsheetId;
    if (!navigator.onLine || !effectiveToken || !effectiveSpreadsheetId) return 0;

    const unsyncedUpserts = logsRef.current.filter((l) => {
      if (l.syncedToGoogleSheets || l.isDeleted) return false;
      const errRev = sheetAuthErrorCacheRef.current.get(`upsert:${l.id}`);
      return errRev !== (l.updatedAt || l.createdAt || '');
    });

    const pendingDeletes = Array.from(deletedTombstonesRef.current.values()).filter((t) => {
      if (t.sheetDeleted) return false;
      const errRev = sheetAuthErrorCacheRef.current.get(`delete:${t.id}`);
      return errRev !== t.deletedAt;
    });

    const totalWork = unsyncedUpserts.length + pendingDeletes.length;
    if (totalWork === 0) return 0;

    isSyncingRef.current = true;
    setAutoSyncState({
      isSyncing: true,
      pendingCount: totalWork,
      syncedCount: 0,
      message: `กำลังซิงค์ข้อมูลอัปเดต ${totalWork} รายการ ไปยัง Google Sheets อัตโนมัติ...`,
    });

    let successCount = 0;
    const sheetName = options?.sheetNameOverride || configRef.current.sheetName || 'บันทึกการสอน';

    // 1. Update/Append unsynced active logs (updates existing row in place -> no duplicates!)
    for (const log of unsyncedUpserts) {
      try {
        await updateTeachingLogInSheet(effectiveToken, effectiveSpreadsheetId, log, sheetName);
        const syncedLog: TeachingLog = {
          ...log,
          syncedToGoogleSheets: true,
        };
        upsertSheetLogCache(syncedLog);
        const savedSyncFlag = await updateLogSyncStatusInFirestore(log.id, true);
        if (savedSyncFlag) {
          upsertCloudLogCache(syncedLog);
          pendingLocalUpsertsRef.current.delete(syncedLog.id);
          persistPendingUpserts();
        } else {
          pendingLocalUpsertsRef.current.set(syncedLog.id, syncedLog);
          persistPendingUpserts();
        }
        reconcileLogsState();
        fetch(`/api/logs/${log.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ syncedToGoogleSheets: true, updatedAt: log.updatedAt }),
        }).catch(() => {});
        successCount++;
      } catch (err: any) {
        console.warn('Auto-sync upsert log failed:', log.id, err);
        if (err?.status === 401 || err?.status === 403) {
          sheetAuthErrorCacheRef.current.set(`upsert:${log.id}`, log.updatedAt || log.createdAt || '');
        }
      }
    }

    // 2. Execute pending Sheet deletions queued by teachers or offline sessions
    const ackedDeleteIds: string[] = [];
    for (const tomb of pendingDeletes) {
      try {
        const removed = await deleteTeachingLogFromSheet(
          effectiveToken,
          effectiveSpreadsheetId,
          tomb.id,
          sheetName,
          { classroomName: tomb.classroomName }
        );
        if (removed) {
          deletedTombstonesRef.current.set(tomb.id, { ...tomb, sheetDeleted: true });
          ackedDeleteIds.push(tomb.id);
          await deleteTeachingLogFromFirestore(tomb.id);
          successCount++;
        }
      } catch (err: any) {
        console.warn('Auto-sync delete log failed:', tomb.id, err);
        if (err?.status === 401 || err?.status === 403) {
          sheetAuthErrorCacheRef.current.set(`delete:${tomb.id}`, tomb.deletedAt);
        }
      }
    }

    if (ackedDeleteIds.length > 0) {
      persistTombstones();
      fetch('/api/deleted-logs/ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: ackedDeleteIds }),
      }).catch(() => {});
    }

    if (successCount > 0) {
      setAutoSyncState({
        isSyncing: false,
        pendingCount: 0,
        syncedCount: successCount,
        message: `ซิงค์ข้อมูลอัปเดตไปยัง Google Sheets สำเร็จ ${successCount} รายการแล้ว`,
      });
      setTimeout(() => {
        setAutoSyncState({
          isSyncing: false,
          pendingCount: 0,
          syncedCount: 0,
          message: null,
        });
      }, 4500);
    } else {
      setAutoSyncState({
        isSyncing: false,
        pendingCount: 0,
        syncedCount: 0,
        message: null,
      });
    }

    isSyncingRef.current = false;
    return successCount;
  };

  // One-time Admin migration to bundled Firestore documents (students_bundle + teachers_bundle = 2 docs total)
  useEffect(() => {
    if (!isAdmin) return;
    const BUNDLE_MIGRATED_KEY = 'teacher_app_bundled_rosters_migrated_v1';
    if (localStorage.getItem(BUNDLE_MIGRATED_KEY) === 'true') return;
    ensureBundledRostersMigrated(DEFAULT_STUDENTS, teachersRef.current, ADMIN_EMAIL)
      .then(() => {
        if (!getFirestoreQuotaStatus().exhausted) {
          localStorage.setItem(BUNDLE_MIGRATED_KEY, 'true');
        }
      })
      .catch(() => {});
  }, [isAdmin]);

  // Check for newly deployed app versions (/version.json) on mount and tab focus
  useEffect(() => {
    const currentBuildId = (import.meta as any).env?.VITE_APP_BUILD_ID;
    if (!currentBuildId) return;

    let lastCheckedAt = 0;
    const checkAppVersion = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const now = Date.now();
      if (now - lastCheckedAt < 60000) return;
      lastCheckedAt = now;
      try {
        const res = await fetch(`/version.json?t=${now}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.buildId && data.buildId !== currentBuildId) {
          setHasNewVersion(true);
        }
      } catch {
        // Ignore offline/network version check error
      }
    };

    const timer = setTimeout(checkAppVersion, 4000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        checkAppVersion();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const applyCloudConfig = (cloudConfig: Partial<AppConfig> | null) => {
    if (!cloudConfig) return;
    if (cloudConfig.logsClearedAt) {
      applyClearTimestamp(cloudConfig.logsClearedAt);
      reconcileLogsState();
    }
    if (cloudConfig.subjectsVersion === SUBJECTS_SCHEMA_VERSION) {
      if (Array.isArray(cloudConfig.subjects) && cloudConfig.subjects.length > 0) {
        setSubjects(cloudConfig.subjects);
      }
    } else if (isAdminRef.current && !didMigrateSubjectsToCloudRef.current) {
      didMigrateSubjectsToCloudRef.current = true;
      saveSchoolConfigToFirestore({
        subjects: DEFAULT_SUBJECTS,
        subjectsVersion: SUBJECTS_SCHEMA_VERSION,
        dataVersion: new Date().toISOString(),
      }).catch(() => {});
    }
    if (Array.isArray(cloudConfig.periods) && cloudConfig.periods.length > 0) {
      setPeriods(cloudConfig.periods);
    }
    if (Array.isArray(cloudConfig.classrooms) && cloudConfig.classrooms.length > 0) {
      setClassrooms(cloudConfig.classrooms);
    }
    setConfig((prev) => ({
      ...prev,
      spreadsheetId: cloudConfig.spreadsheetId || prev.spreadsheetId,
      spreadsheetUrl: cloudConfig.spreadsheetUrl || prev.spreadsheetUrl,
      sheetName: cloudConfig.sheetName || prev.sheetName,
      schoolName: cloudConfig.schoolName || prev.schoolName,
      subDistrict: cloudConfig.subDistrict || prev.subDistrict,
      developerName: cloudConfig.developerName || prev.developerName,
      approverName: cloudConfig.approverName || prev.approverName,
      approverPosition: cloudConfig.approverPosition || prev.approverPosition,
      academicYear: cloudConfig.academicYear || prev.academicYear,
      currentSemester: cloudConfig.currentSemester || prev.currentSemester,
      logsClearedAt: cloudConfig.logsClearedAt || prev.logsClearedAt,
      subjectsVersion: cloudConfig.subjectsVersion || prev.subjectsVersion,
      dataVersion: cloudConfig.dataVersion || prev.dataVersion,
    }));
  };

  const applyCloudStudents = (cloudStudents: Student[]) => {
    if (!Array.isArray(cloudStudents) || cloudStudents.length === 0) return;
    const cleanCloud = deduplicateStudents(cloudStudents);
    if (cleanCloud.length === 0) return;
    skipNextStudentPostRef.current = true;
    setStudents((prev) => {
      if (!isAdminRef.current) return cleanCloud;
      const cleanPrev = deduplicateStudents(prev);
      return cleanPrev.length > 0 ? cleanPrev : cleanCloud;
    });
  };

  const applyCloudTeachers = (cloudTeachers: Teacher[]) => {
    if (!Array.isArray(cloudTeachers) || cloudTeachers.length === 0) return;
    let dedupedCloud = deduplicateTeachers(cloudTeachers);
    if (dedupedCloud.length === 0) return;
    const missingDefault44 = DEFAULT_TEACHERS.find(
      (dt) =>
        dt.id === 't-44' &&
        !dedupedCloud.some((ct) => ct.id === dt.id || (dt.email && ct.email?.toLowerCase().trim() === dt.email))
    );
    if (missingDefault44 && dedupedCloud.length >= DEFAULT_TEACHERS.length - 2) {
      dedupedCloud = deduplicateTeachers([...dedupedCloud, missingDefault44]);
    }
    skipNextTeacherPostRef.current = true;
    setTeachers((prev) => {
      if (!isAdminRef.current) return dedupedCloud;
      const cleanPrev = deduplicateTeachers(prev);
      if (cleanPrev.length === 0) return dedupedCloud;
      const cloudMap = new Map(dedupedCloud.map((t) => [t.id, t]));
      const mergedPrev = cleanPrev.map((t) => {
        const cloudT = cloudMap.get(t.id);
        if (!t.signatureUrl && cloudT?.signatureUrl) {
          return { ...t, signatureUrl: cloudT.signatureUrl };
        }
        return t;
      });
      if (
        missingDefault44 &&
        !mergedPrev.some((t) => t.id === missingDefault44.id || t.email?.toLowerCase().trim() === missingDefault44.email)
      ) {
        return deduplicateTeachers([...mergedPrev, missingDefault44]);
      }
      return mergedPrev;
    });
  };

  const applyServerAppData = (data: any) => {
    if (!data) return;
    if (data.logsClearedAt || data.config?.logsClearedAt) {
      applyClearTimestamp(data.logsClearedAt || data.config?.logsClearedAt);
    }

    if (data.config && data.config.spreadsheetId) {
      setConfig((prev) => ({
        ...prev,
        spreadsheetId: data.config.spreadsheetId || prev.spreadsheetId,
        spreadsheetUrl: data.config.spreadsheetUrl || prev.spreadsheetUrl,
        sheetName: data.config.sheetName || prev.sheetName,
        schoolName: data.config.schoolName || prev.schoolName,
        logsClearedAt: data.config.logsClearedAt || prev.logsClearedAt,
      }));
    }

    if (Array.isArray(data.students) && data.students.length > 0) {
      const cleanStudents = deduplicateStudents(data.students);
      skipNextStudentPostRef.current = true;
      setStudents((prev) => {
        if (!isAdminRef.current) return cleanStudents.length >= DEFAULT_STUDENTS.length ? cleanStudents : DEFAULT_STUDENTS;
        const cleanPrev = deduplicateStudents(prev);
        return cleanPrev.length < DEFAULT_STUDENTS.length ? DEFAULT_STUDENTS : cleanPrev;
      });
    }

    if (Array.isArray(data.teachers) && data.teachers.length > 0) {
      const dedupedCentral = deduplicateTeachers(data.teachers);
      skipNextTeacherPostRef.current = true;
      setTeachers((prev) => {
        if (!isAdminRef.current) {
          return dedupedCentral.length >= DEFAULT_TEACHERS.length ? dedupedCentral : DEFAULT_TEACHERS;
        }
        const cleanPrev = deduplicateTeachers(prev);
        if (cleanPrev.length < DEFAULT_TEACHERS.length) {
          return DEFAULT_TEACHERS;
        }
        const centralMap = new Map(dedupedCentral.map((t) => [t.id, t]));
        return cleanPrev.map((t) => {
          const centralT = centralMap.get(t.id);
          if (!t.signatureUrl && centralT?.signatureUrl) {
            return { ...t, signatureUrl: centralT.signatureUrl };
          }
          return t;
        });
      });
    }

    if (Array.isArray(data.deletedLogs) && data.deletedLogs.length > 0) {
      ingestIncomingTombstones(data.deletedLogs);
    }
    if (Array.isArray(data.logs)) {
      hasServerDataRef.current = true;
      serverLogsRef.current = data.logs;
      reconcileLogsState();
    }
  };

  const detachLogsListener = () => {
    if (logsUnsubRef.current) {
      try {
        logsUnsubRef.current();
      } catch {}
      logsUnsubRef.current = null;
    }
    activeLogScopeKeyRef.current = '';
  };

  const attachScopedLogsListener = (scope: FirestoreLogScope) => {
    detachLogsListener();
    activeLogScopeKeyRef.current = JSON.stringify(scope);
    logsUnsubRef.current = subscribeTeachingLogs((cloudLogs, tombstones) => {
      hasCloudSnapshotRef.current = true;
      cloudLogsRef.current = Array.isArray(cloudLogs) ? cloudLogs : [];
      if (tombstones && tombstones.length > 0) {
        ingestIncomingTombstones(tombstones);
      }
      reconcileLogsState();
      flushPendingLogsToFirestore();
    }, scope);
  };

  const detachFirestoreListeners = () => {
    detachLogsListener();
    cloudUnsubsRef.current.forEach((unsub) => {
      try {
        unsub();
      } catch {}
    });
    cloudUnsubsRef.current = [];
    listenersAttachedRef.current = false;
  };

  // Version-gated master config/roster sync: uses 4h local TTL & only reads students/teachers bundles when changed!
  const syncMasterDataIfNeeded = async (force = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    let meta: {
      lastCheckedAt?: number;
      studentRosterUpdatedAt?: string;
      teachersUpdatedAt?: string;
    } = {};
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.MASTER_SYNC_META);
      if (raw) meta = JSON.parse(raw) || {};
    } catch {}

    const withinTtl =
      !force &&
      meta.lastCheckedAt &&
      Date.now() - meta.lastCheckedAt < MASTER_CONFIG_CACHE_TTL_MS &&
      Boolean(configRef.current.spreadsheetId);
    if (withinTtl) return;

    const cloudConfig = await fetchSchoolConfigFromFirestore(force);
    if (!cloudConfig) return;
    applyCloudConfig(cloudConfig);

    const nextStudentVer = cloudConfig.studentRosterUpdatedAt || '';
    const nextTeacherVer = cloudConfig.teachersUpdatedAt || '';
    const shouldFetchStudents =
      Boolean(nextStudentVer && nextStudentVer !== meta.studentRosterUpdatedAt) ||
      studentsRef.current.length < DEFAULT_STUDENTS.length;
    const shouldFetchTeachers =
      Boolean(nextTeacherVer && nextTeacherVer !== meta.teachersUpdatedAt) ||
      teachersRef.current.length < DEFAULT_TEACHERS.length;

    const [fetchedStudents, fetchedTeachers] = await Promise.all([
      shouldFetchStudents ? fetchStudentsFromFirestore(force) : Promise.resolve(null),
      shouldFetchTeachers ? fetchTeachersFromFirestore(force) : Promise.resolve(null),
    ]);

    if (Array.isArray(fetchedStudents) && fetchedStudents.length > 0) {
      applyCloudStudents(fetchedStudents);
    }
    if (Array.isArray(fetchedTeachers) && fetchedTeachers.length > 0) {
      applyCloudTeachers(fetchedTeachers);
    }

    try {
      localStorage.setItem(
        STORAGE_KEYS.MASTER_SYNC_META,
        JSON.stringify({
          lastCheckedAt: Date.now(),
          studentRosterUpdatedAt: nextStudentVer || meta.studentRosterUpdatedAt || '',
          teachersUpdatedAt: nextTeacherVer || meta.teachersUpdatedAt || '',
        })
      );
    } catch {}
  };

  // Quota-minimal log synchronization:
  // - Admin on dashboard/history: real-time recent 30-day listener (detaches on form/settings tabs!)
  // - Homeroom/Normal teachers: NO persistent background listeners; fetches scoped logs only when viewing dashboard/history
  const syncLogsForActiveView = async (force = false) => {
    if (!googleUser) return;
    const scope = firestoreLogScopeRef.current;
    const needsViewData =
      currentTab === 'dashboard' || currentTab === 'history';

    if (scope.role === 'admin' && needsViewData) {
      const nextKey = JSON.stringify(scope);
      if (force || !logsUnsubRef.current || activeLogScopeKeyRef.current !== nextKey) {
        attachScopedLogsListener(scope);
      }
      listenersAttachedRef.current = true;
      return;
    }

    // Detach any real-time listener when not on admin viewing tab
    detachLogsListener();
    listenersAttachedRef.current = false;

    if (!needsViewData) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const cooldown = scope.role === 'homeroom' ? 2 * 60 * 1000 : TEACHER_LOGS_FETCH_COOLDOWN_MS;
    if (!force && Date.now() - lastLogsFetchAtRef.current < cooldown) return;
    lastLogsFetchAtRef.current = Date.now();

    const cloudResult = await fetchTeachingLogsAndTombstonesFromFirestore(scope);
    if (!getFirestoreQuotaStatus().readExhausted) {
      hasCloudSnapshotRef.current = true;
      cloudLogsRef.current = cloudResult.activeLogs;
      ingestIncomingTombstones(cloudResult.tombstones);
      reconcileLogsState();
    } else if (accessToken && configRef.current.spreadsheetId) {
      await pullLogsFromGoogleSheet(accessToken, { silent: true });
    }
  };

  const attachFirestoreListeners = (forceReattach = false) => {
    void syncMasterDataIfNeeded(forceReattach);
    void syncLogsForActiveView(forceReattach);
  };

  // Track active tab & role scope: only keep real-time listener active when Admin views dashboard/history,
  // and lazy-fetch scoped logs only when teachers/homeroom actually open history/dashboard!
  useEffect(() => {
    if (!googleUser) return;
    void syncLogsForActiveView(false);
  }, [googleUser, currentTab, firestoreLogScope]);

  // Monitor 16:00 น. (end-of-day upload reminder time) once per minute
  useEffect(() => {
    const checkClock = () => {
      const afterFour = new Date().getHours() >= 16;
      setIsAfterFourPm(afterFour);
    };
    checkClock();
    const timer = setInterval(checkClock, 60000);
    return () => clearInterval(timer);
  }, []);

  const pullLogsFromGoogleSheet = async (
    tokenOverride?: string | null,
    options?: { silent?: boolean }
  ): Promise<number> => {
    if (isPullingSheetRef.current) return 0;
    const effectiveToken = tokenOverride ?? accessToken;
    const effectiveSpreadsheetId = configRef.current.spreadsheetId;
    if (!effectiveToken || !effectiveSpreadsheetId || !navigator.onLine) return 0;

    isPullingSheetRef.current = true;
    try {
      const sheetLogs = await fetchTeachingLogsFromSheet(
        effectiveToken,
        effectiveSpreadsheetId,
        configRef.current.sheetName || 'บันทึกการสอน',
        {
          classrooms,
          periods,
          students,
        }
      );
      hasSheetDataRef.current = true;
      sheetLogsRef.current = sheetLogs;
      reconcileLogsState();
      return sheetLogs.length;
    } catch (err) {
      if (!options?.silent) {
        console.warn('Pull logs from Google Sheet failed:', err);
      }
      return 0;
    } finally {
      isPullingSheetRef.current = false;
    }
  };

  // Free fallback: automatically pull logs from Google Sheet whenever Firestore hits read quota limit
  useEffect(() => {
    if (!googleUser || !accessToken || !config.spreadsheetId || !isOnline) return;
    if (!firestoreQuotaStatus.readExhausted) return;

    void pullLogsFromGoogleSheet(accessToken, { silent: true });
    if (!isAdmin && !isHomeroomTeacher) return;

    const timer = setInterval(() => {
      if (navigator.onLine) {
        void pullLogsFromGoogleSheet(accessToken, { silent: true });
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [googleUser, accessToken, config.spreadsheetId, isOnline, firestoreQuotaStatus.readExhausted, isAdmin, isHomeroomTeacher]);

  // Automatic database sync triggered on every login (interactive sign-in or restored auth session)
  // Zero background listeners for normal teachers + version-gated master check to minimize Firebase Read Units.
  const syncDatabaseOnLogin = async (
    user: any,
    options: { accessTokenOverride?: string | null; reason: 'interactive-login' | 'session-login' }
  ) => {
    if (!user) return;
    if (isLoginSyncRunningRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const isInteractive = options.reason === 'interactive-login';
    const userIsAdmin = (user.email || '').toLowerCase().trim() === ADMIN_EMAIL;

    isLoginSyncRunningRef.current = true;
    if (loginSyncBannerTimerRef.current) {
      clearTimeout(loginSyncBannerTimerRef.current);
      loginSyncBannerTimerRef.current = null;
    }

    if (isInteractive) {
      setAutoSyncState({
        isSyncing: true,
        pendingCount: 0,
        syncedCount: 0,
        message: 'กำลังซิงค์ข้อมูลกับฐานข้อมูลอัตโนมัติ...',
      });
    }

    try {
      // Version-gated config/roster sync (0 Firestore reads if within 4h TTL & unchanged)
      await syncMasterDataIfNeeded(isInteractive && userIsAdmin);

      // Pull backup snapshot from central Express server (0 Firestore Read Units)
      try {
        const serverRes = await fetch('/api/app-data', { cache: 'no-store' });
        if (serverRes.ok) {
          const serverData = await serverRes.json();
          if (serverData) applyServerAppData(serverData);
        }
      } catch {
        // Offline / static host without /api/app-data
      }

      // Flush any locally saved offline/pending logs up to Firestore & central server on login
      await flushPendingLogsToFirestore(true);

      // Only attach real-time listener if Admin is on dashboard/history (0 background listeners for teachers!)
      await syncLogsForActiveView(isInteractive);

      // Refresh Thai teacher name using the latest synced roster
      const latestName = resolveThaiTeacherName(user, teachersRef.current);
      if (latestName) {
        setTeacherName(latestName);
      }

      // Ensure bundled rosters exist if Admin logs in (2 reads max, 0 legacy collection scans)
      if (userIsAdmin) {
        const BUNDLE_MIGRATED_KEY = 'teacher_app_bundled_rosters_migrated_v1';
        if (localStorage.getItem(BUNDLE_MIGRATED_KEY) !== 'true') {
          ensureBundledRostersMigrated(DEFAULT_STUDENTS, teachersRef.current, ADMIN_EMAIL)
            .then(() => {
              if (!getFirestoreQuotaStatus().exhausted) {
                localStorage.setItem(BUNDLE_MIGRATED_KEY, 'true');
              }
            })
            .catch(() => {});
        }
      }

      // Sync any unsynced logs/deletes with Google Sheet; pull from Sheet for free when quota hit or on admin view
      let sheetSyncedCount = 0;
      let sheetPulledCount = 0;
      const effectiveToken = options.accessTokenOverride ?? accessToken;
      if (effectiveToken && configRef.current.spreadsheetId) {
        sheetSyncedCount = await triggerAutoSync({
          accessTokenOverride: effectiveToken,
          spreadsheetIdOverride: configRef.current.spreadsheetId,
          sheetNameOverride: configRef.current.sheetName,
        });
        if (
          getFirestoreQuotaStatus().readExhausted ||
          (userIsAdmin && (currentTab === 'dashboard' || currentTab === 'history'))
        ) {
          sheetPulledCount = await pullLogsFromGoogleSheet(effectiveToken, { silent: true });
        }
      }

      if (isInteractive && !isSyncingRef.current && sheetSyncedCount === 0) {
        const readOk = !getFirestoreQuotaStatus().readExhausted;
        const msg = readOk
          ? 'ซิงค์ข้อมูลกับฐานข้อมูลอัตโนมัติเรียบร้อยแล้ว'
          : sheetPulledCount > 0 || hasSheetDataRef.current
          ? `ดึงข้อมูลจาก Google Sheet ฟรีสำเร็จ (${sheetPulledCount} รายการ)`
          : hasServerDataRef.current
          ? 'ซิงค์ข้อมูลล่าสุดจากเซิร์ฟเวอร์สำรองเรียบร้อยแล้ว'
          : null;
        if (msg) {
          setAutoSyncState({
            isSyncing: false,
            pendingCount: 0,
            syncedCount: 0,
            message: msg,
          });
          loginSyncBannerTimerRef.current = setTimeout(() => {
            setAutoSyncState((prev) => (prev.isSyncing ? prev : { ...prev, message: null }));
          }, 3500);
        } else {
          setAutoSyncState((prev) => (prev.isSyncing ? { ...prev, isSyncing: false, message: null } : prev));
        }
      }
    } catch (err) {
      console.warn('Auto database sync on login encountered a warning:', err);
      if (isInteractive) {
        setAutoSyncState((prev) => (prev.isSyncing ? { ...prev, isSyncing: false, message: null } : prev));
      }
    } finally {
      isLoginSyncRunningRef.current = false;
    }
  };

  // Real-time Quota Subscription & Secondary API polling fallback (Firestore listeners wait for authentication)
  useEffect(() => {
    const unsubQuota = subscribeFirestoreQuotaStatus(setFirestoreQuotaStatus);

    // Secondary API polling fallback with ETag 304 support (transfers 0 bytes when unchanged)
    let isMounted = true;
    const fetchCentralData = async () => {
      try {
        const headers: Record<string, string> = {};
        if (lastServerEtagRef.current) {
          headers['If-None-Match'] = lastServerEtagRef.current;
        }
        const res = await fetch('/api/app-data', { headers });
        if (res.status === 304 || !res.ok) return;
        const etag = res.headers.get('ETag');
        if (etag) lastServerEtagRef.current = etag;
        const data = await res.json();
        if (!isMounted) return;
        applyServerAppData(data);
      } catch (err) {
        // Fallback to local storage gracefully if offline
      }
    };

    fetchCentralData();
    const interval = setInterval(fetchCentralData, 45000);

    return () => {
      isMounted = false;
      clearInterval(interval);
      unsubQuota();
      detachFirestoreListeners();
    };
  }, []);

  // Dedicated manual sync for teachers to pull latest student roster from admin (lukmarn.doloh@bangmaruad.ac.th)
  const handleSyncStudentsFromAdmin = async (): Promise<{ success: boolean; count: number; message: string }> => {
    try {
      // 1. Try Firestore first
      const firestoreStudents = deduplicateStudents(await fetchStudentsFromFirestore(true));
      if (firestoreStudents.length >= DEFAULT_STUDENTS.length) {
        setStudents(firestoreStudents);
        localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(firestoreStudents));
        return {
          success: true,
          count: firestoreStudents.length,
          message: `ลิงก์ข้อมูลนักเรียนจากระบบคลาวด์แอดมิน (lukmarn.doloh@bangmaruad.ac.th) สำเร็จ ${firestoreStudents.length} คน (เรียลไทม์)`,
        };
      }

      // 2. Fallback to server API
      const res = await fetch('/api/admin-students');
      if (res.ok) {
        const data = await res.json();
        const apiStudents = deduplicateStudents(Array.isArray(data.students) ? data.students : []);
        if (apiStudents.length >= DEFAULT_STUDENTS.length) {
          setStudents(apiStudents);
          localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(apiStudents));
          return {
            success: true,
            count: apiStudents.length,
            message: `ลิงก์ข้อมูลนักเรียนจากแอดมิน (${data.adminEmail || 'lukmarn.doloh@bangmaruad.ac.th'}) สำเร็จ ${apiStudents.length} คน`,
          };
        }
      }

      // 3. Fallback to official 587 students database
      setStudents(DEFAULT_STUDENTS);
      localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(DEFAULT_STUDENTS));
      return {
        success: true,
        count: DEFAULT_STUDENTS.length,
        message: `โหลดข้อมูลนักเรียนทางการของโรงเรียนครบทั้ง 18 ห้อง สำเร็จ ${DEFAULT_STUDENTS.length} คน`,
      };
    } catch (err: any) {
      setStudents(DEFAULT_STUDENTS);
      localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(DEFAULT_STUDENTS));
      return {
        success: true,
        count: DEFAULT_STUDENTS.length,
        message: `โหลดข้อมูลนักเรียนทางการทั้ง 18 ห้อง สำเร็จ ${DEFAULT_STUDENTS.length} คน`,
      };
    }
  };

  // Trigger reactive auto-sync whenever user logs in, spreadsheet configures, or new pending edits/deletes arrive
  useEffect(() => {
    if (isOnline && accessToken && config.spreadsheetId) {
      const hasPendingWork =
        logs.some((l) => !l.syncedToGoogleSheets && !l.isDeleted) ||
        Array.from(deletedTombstonesRef.current.values()).some((t) => !t.sheetDeleted);
      if (!hasPendingWork) return;
      const timer = setTimeout(() => {
        triggerAutoSync();
      }, 1400);
      return () => clearTimeout(timer);
    }
  }, [accessToken, config.spreadsheetId, isOnline, logs, tombstoneVersion]);

  const handleGoogleSignIn = async () => {
    setAuthErrorMessage(null);
    try {
      setIsSigningIn(true);
      const res = await googleSignIn({
        forceSelectAccount: !googleUser && !getRememberedAuthUser(),
      });
      if (res) {
        lastInteractiveLoginAtRef.current = Date.now();
        lastSyncedLoginUidRef.current = res.user.uid;
        setGoogleUser(res.user);
        setAccessToken(res.accessToken);
        setAuthErrorMessage(null);
        const resolvedName = resolveThaiTeacherName(res.user, teachersRef.current);
        setTeacherName(resolvedName);
        ensureCameraPermissionOnce();
        void syncDatabaseOnLogin(res.user, {
          accessTokenOverride: res.accessToken,
          reason: 'interactive-login',
        });
      }
    } catch (err: any) {
      if (
        err?.code === 'auth/popup-closed-by-user' ||
        err?.code === 'auth/cancelled-popup-request' ||
        err?.message?.includes('popup-closed-by-user')
      ) {
        // User voluntarily closed the login popup
        return;
      }
      console.warn('Sign-in failed:', err);
      setAuthErrorMessage(err.message || 'การเข้าสู่ระบบไม่สำเร็จ โปรดลองอีกครั้ง');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    lastSyncedLoginUidRef.current = null;
    detachFirestoreListeners();
    await fbLogout();
    setGoogleUser(null);
    setAccessToken(null);
    setCurrentTab('form');
  };

  // Manual refresh for latest teaching logs & deletion tombstones from Firestore, Google Sheet (100% free), and server
  const handleRefreshLogs = async () => {
    const [cloudResult, serverResult, sheetResult] = await Promise.allSettled([
      fetchTeachingLogsAndTombstonesFromFirestore(firestoreLogScopeRef.current),
      fetch('/api/app-data').then((r) => (r.ok ? r.json() : null)),
      accessToken && configRef.current.spreadsheetId
        ? fetchTeachingLogsFromSheet(
            accessToken,
            configRef.current.spreadsheetId,
            configRef.current.sheetName || 'บันทึกการสอน',
            { classrooms, periods, students }
          )
        : Promise.resolve(null),
    ]);

    if (cloudResult.status === 'fulfilled' && cloudResult.value) {
      hasCloudSnapshotRef.current = true;
      cloudLogsRef.current = cloudResult.value.activeLogs;
      ingestIncomingTombstones(cloudResult.value.tombstones);
    }
    if (serverResult.status === 'fulfilled' && serverResult.value) {
      applyServerAppData(serverResult.value);
    }
    if (sheetResult.status === 'fulfilled' && Array.isArray(sheetResult.value)) {
      hasSheetDataRef.current = true;
      sheetLogsRef.current = sheetResult.value;
    }

    reconcileLogsState();
  };

  // Log operations: local-first (zero interruption), Sheet-first when online (single Firestore write!), plus server backup
  const handleSaveLog = async (newLog: TeachingLog) => {
    const nowIso = new Date().toISOString();
    let workingLog: TeachingLog = {
      ...stripTombstoneFields(newLog),
      updatedAt: newLog.updatedAt || newLog.createdAt || nowIso,
    };

    if (deletedTombstonesRef.current.has(workingLog.id)) {
      deletedTombstonesRef.current.delete(workingLog.id);
      persistTombstones();
    }
    pendingLocalUpsertsRef.current.set(workingLog.id, workingLog);
    persistPendingUpserts();
    reconcileLogsState();

    if (workingLog.syncedToGoogleSheets) {
      upsertSheetLogCache(workingLog);
    } else if (accessToken && config.spreadsheetId && navigator.onLine) {
      try {
        await updateTeachingLogInSheet(
          accessToken,
          config.spreadsheetId,
          workingLog,
          config.sheetName || 'บันทึกการสอน'
        );
        workingLog = {
          ...workingLog,
          syncedToGoogleSheets: true,
        };
        upsertSheetLogCache(workingLog);
        pendingLocalUpsertsRef.current.set(workingLog.id, workingLog);
        persistPendingUpserts();
        reconcileLogsState();
      } catch (err: any) {
        console.warn('Direct sheet sync in handleSaveLog failed (queued locally for 16:00/auto-retry):', err);
        if (err?.status === 401 || err?.status === 403) {
          sheetAuthErrorCacheRef.current.set(
            `upsert:${workingLog.id}`,
            workingLog.updatedAt || workingLog.createdAt || ''
          );
        }
      }
    }

    // 2. Backup to central server (non-blocking)
    fetch('/api/logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(workingLog),
    }).catch((err) => console.warn('Failed to post log to server:', err));

    // 3. Single compact write to Google Cloud Firestore (never interrupts teacher if quota reached)
    const savedToFirestore = await saveTeachingLogToFirestore(workingLog).catch((err) => {
      console.warn('Failed to save log to Firestore (kept safely in local queue):', err);
      return false;
    });
    if (savedToFirestore) {
      upsertCloudLogCache(workingLog);
      pendingLocalUpsertsRef.current.delete(workingLog.id);
      persistPendingUpserts();
      reconcileLogsState();
    }
  };

  const handleUpdateLog = async (
    updatedLog: TeachingLog,
    options?: { skipSheetSync?: boolean }
  ): Promise<{ sheetSynced: boolean; sheetError?: string }> => {
    const previousClassroomName = logs.find((l) => l.id === updatedLog.id)?.classroomName;
    const nowIso = new Date().toISOString();
    const stampedLog: TeachingLog = {
      ...stripTombstoneFields(updatedLog),
      updatedAt: updatedLog.updatedAt || nowIso,
      syncedToGoogleSheets: options?.skipSheetSync ? Boolean(updatedLog.syncedToGoogleSheets) : false,
    };

    if (deletedTombstonesRef.current.has(stampedLog.id)) {
      deletedTombstonesRef.current.delete(stampedLog.id);
      persistTombstones();
    }
    pendingLocalUpsertsRef.current.set(stampedLog.id, stampedLog);
    persistPendingUpserts();
    reconcileLogsState();

    // 1. Update in Firestore (Admin Dashboard updates immediately via onSnapshot)
    const firestoreSavePromise = saveTeachingLogToFirestore(stampedLog).catch((err) => {
      console.warn('Failed to update log in Firestore:', err);
      return false;
    });

    // 2. Update/upsert on central server
    fetch(`/api/logs/${stampedLog.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(stampedLog),
    }).catch((err) => console.warn('Failed to update log on server:', err));

    const updatedInFirestore = await firestoreSavePromise;
    if (updatedInFirestore) {
      upsertCloudLogCache(stampedLog);
      pendingLocalUpsertsRef.current.delete(stampedLog.id);
      persistPendingUpserts();
    }

    if (options?.skipSheetSync) {
      return { sheetSynced: Boolean(stampedLog.syncedToGoogleSheets) };
    }

    // 3. Update existing row in central Google Sheet immediately
    if (accessToken && config.spreadsheetId) {
      try {
        await updateTeachingLogInSheet(
          accessToken,
          config.spreadsheetId,
          stampedLog,
          config.sheetName || 'บันทึกการสอน',
          { previousClassroomName }
        );
        const syncedLog: TeachingLog = {
          ...stampedLog,
          syncedToGoogleSheets: true,
        };
        upsertSheetLogCache(syncedLog);
        const updatedFlagInFirestore = await updateLogSyncStatusInFirestore(syncedLog.id, true);
        if (updatedInFirestore && updatedFlagInFirestore) {
          upsertCloudLogCache(syncedLog);
          pendingLocalUpsertsRef.current.delete(syncedLog.id);
          persistPendingUpserts();
        } else {
          pendingLocalUpsertsRef.current.set(syncedLog.id, syncedLog);
          persistPendingUpserts();
        }
        reconcileLogsState();
        fetch(`/api/logs/${syncedLog.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ syncedToGoogleSheets: true, updatedAt: syncedLog.updatedAt }),
        }).catch(() => {});
        return { sheetSynced: true };
      } catch (err: any) {
        console.warn('Failed to update row in central Google Sheet (queued for Admin auto-sync):', err);
        if (err?.status === 401 || err?.status === 403) {
          sheetAuthErrorCacheRef.current.set(
            `upsert:${stampedLog.id}`,
            stampedLog.updatedAt || stampedLog.createdAt || ''
          );
        }
        return { sheetSynced: false, sheetError: err?.message };
      }
    }

    return { sheetSynced: false };
  };

  const handleDeleteLog = async (
    id: string
  ): Promise<{ sheetDeleted: boolean; queuedForAdmin: boolean }> => {
    const targetClassroomName = logs.find((l) => l.id === id)?.classroomName;
    const nowIso = new Date().toISOString();
    deletedTombstonesRef.current.set(id, {
      id,
      deletedAt: nowIso,
      sheetDeleted: false,
      classroomName: targetClassroomName,
    });
    pendingLocalUpsertsRef.current.delete(id);
    persistPendingUpserts();
    persistTombstones();
    reconcileLogsState();

    // 1. Mark deleted tombstone in Firestore so Admin UI removes it immediately
    //    AND queues Sheet cleanup for Admin's token if this user lacks Sheet permission
    await markTeachingLogDeletedInFirestore(id, true).catch((err) =>
      console.warn('Failed to mark tombstone in Firestore:', err)
    );

    // 2. Delete on central server (records deletion tombstone too)
    fetch(`/api/logs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }).catch((err) => console.warn('Failed to delete log on server:', err));

    // 3. Delete matching row(s) from central Google Sheet immediately if possible
    if (accessToken && config.spreadsheetId) {
      try {
        const deleted = await deleteTeachingLogFromSheet(
          accessToken,
          config.spreadsheetId,
          id,
          config.sheetName || 'บันทึกการสอน',
          { classroomName: targetClassroomName }
        );
        if (deleted) {
          deletedTombstonesRef.current.set(id, {
            id,
            deletedAt: nowIso,
            sheetDeleted: true,
            classroomName: targetClassroomName,
          });
          persistTombstones();
          fetch('/api/deleted-logs/ack', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: [id] }),
          }).catch(() => {});
          await deleteTeachingLogFromFirestore(id);
          return { sheetDeleted: true, queuedForAdmin: false };
        }
      } catch (err: any) {
        console.warn('Direct Sheet delete failed (queued for Admin auto-sync):', err);
        if (err?.status === 401 || err?.status === 403) {
          sheetAuthErrorCacheRef.current.set(`delete:${id}`, nowIso);
        }
      }
    }

    return { sheetDeleted: false, queuedForAdmin: true };
  };

  const handleUpdateConfig = (partial: Partial<AppConfig>) => {
    setConfig((prev) => ({ ...prev, ...partial }));

    saveSchoolConfigToFirestore(partial).catch((err) =>
      console.warn('Failed to save config to Firestore:', err)
    );

    fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(partial),
    }).catch((err) => console.warn('Failed to update config on server:', err));
  };

  // SECURE AUTH GATE: Teachers must log in using @bangmaruad.ac.th credentials before accessing teaching records
  if (!googleUser) {
    return (
      <>
        <SecureTeacherLogin
          onSignIn={handleGoogleSignIn}
          isLoading={isSigningIn}
          errorMessage={authErrorMessage}
          onClearError={() => setAuthErrorMessage(null)}
          schoolName={config.schoolName}
          subDistrict={config.subDistrict}
          developerName={config.developerName}
          onOpenQrModal={() => setQrModalOpen(true)}
        />
        {qrModalOpen && (
          <ShareQrModal
            isOpen={qrModalOpen}
            onClose={() => setQrModalOpen(false)}
            schoolName={config.schoolName}
          />
        )}
      </>
    );
  }

  const unsyncedTotal = logs.filter((l) => !l.syncedToGoogleSheets).length;
  const tabFallback = (
    <div className="flex items-center justify-center py-16 text-slate-500 gap-2 text-sm font-medium">
      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
      <span>กำลังเปิดหน้าจอ...</span>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-900 font-sans antialiased flex flex-col selection:bg-blue-500 selection:text-white">
      {/* Top Navbar */}
      <Navbar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        googleUser={googleUser}
        onLogout={handleLogout}
        onGoogleSignIn={handleGoogleSignIn}
        config={config}
        isAdminUnlocked={isAdminUnlocked}
        setIsAdminUnlocked={setIsAdminUnlocked}
        onOpenQrModal={() => setQrModalOpen(true)}
        isHomeroomTeacher={isHomeroomTeacher}
        teacherName={teacherName}
      />

      {/* Online / Offline / Auto-Sync Status Bar */}
      <div className="bg-slate-900 text-white text-[11px] px-3 py-1 flex items-center justify-between border-b border-slate-800">
        <div className="max-w-4xl mx-auto w-full flex items-center justify-between">
          <div className="flex items-center gap-2">
            {isOnline ? (
              <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                <Wifi className="w-3.5 h-3.5" />
                <span>ออนไลน์ (ซิงค์อัตโนมัติเปิดใช้งาน)</span>
              </span>
            ) : (
              <span className="flex items-center gap-1 text-amber-400 font-semibold animate-pulse">
                <WifiOff className="w-3.5 h-3.5" />
                <span>ออฟไลน์ (บันทึกลงเครื่อง จะซิงค์อัตโนมัติเมื่อต่อเน็ต)</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!accessToken && config.spreadsheetId && (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isSigningIn}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold transition cursor-pointer disabled:opacity-60"
              >
                <CloudUpload className="w-3 h-3" />
                <span>เชื่อม Google Sheet</span>
              </button>
            )}
            {unsyncedTotal > 0 ? (
              <span className="text-amber-300 font-medium">
                รอซิงค์อัตโนมัติ: {unsyncedTotal} คาบ
              </span>
            ) : (
              <span className="text-slate-400 hidden sm:inline">
                ข้อมูลทุกคาบซิงค์กับคลาวด์แล้ว
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 16:00 END-OF-DAY UPLOAD REMINDER (Only shown after 16:00 when unsynced local records remain) */}
      {isAfterFourPm &&
        (unsyncedTotal > 0 || pendingLocalUpsertsRef.current.size > 0) &&
        dismissedAfternoonCount !== unsyncedTotal + pendingLocalUpsertsRef.current.size && (
          <div className="bg-indigo-50 border-b border-indigo-200 text-indigo-950 text-xs px-3 py-2.5">
            <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2">
                <Clock className="w-4 h-4 text-indigo-600 flex-shrink-0 mt-0.5" />
                <div className="leading-snug">
                  <span className="font-bold">
                    แจ้งเตือนหลังเลิกเรียน (16.00 น.): มีบันทึกการสอนรออัปโหลดเข้าส่วนกลาง{' '}
                    {Math.max(unsyncedTotal, pendingLocalUpsertsRef.current.size)} คาบ
                  </span>
                  <span className="block text-[11px] text-indigo-800">
                    ข้อมูลถูกบันทึกเก็บไว้ในเครื่องอย่างปลอดภัยแล้ว กดปุ่มเพื่อเชื่อมต่อเน็ตและส่งข้อมูลเข้า Google Sheet / ระบบกลางได้ทันที
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!accessToken && config.spreadsheetId) {
                      void handleGoogleSignIn();
                    } else {
                      void flushPendingLogsToFirestore(true);
                      void triggerAutoSync();
                    }
                  }}
                  disabled={autoSyncState.isSyncing || isSigningIn}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-[11px] transition cursor-pointer disabled:opacity-60"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>
                    {!accessToken && config.spreadsheetId
                      ? 'เชื่อมต่อและอัปโหลดตอนนี้'
                      : 'อัปโหลดเข้าส่วนกลางตอนนี้'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedAfternoonCount(unsyncedTotal + pendingLocalUpsertsRef.current.size)
                  }
                  className="px-2 py-1 text-[11px] text-indigo-600 hover:text-indigo-800 font-semibold cursor-pointer"
                >
                  ปิดชั่วคราว
                </button>
              </div>
            </div>
          </div>
        )}

      {/* FREE GOOGLE SHEET FALLBACK / FIRESTORE QUOTA BANNER (Admin only) */}
      {isAdmin && firestoreQuotaStatus.exhausted && (
        <div className="bg-amber-50 border-b border-amber-300 text-amber-950 text-xs px-3 py-2.5">
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="leading-snug">
                <span className="font-bold">
                  ทำงานในโหมดประหยัด / ดึงข้อมูลจาก Google Sheet ฟรี (โควตาอ่านฟรี Firestore รายวันครบชั่วคราว)
                </span>
                <span className="block text-[11px] text-amber-800">
                  {accessToken && config.spreadsheetId
                    ? 'ครูยังบันทึกได้ฟรีตามปกติ • ระบบกำลังดึงข้อมูลล่าสุดจาก Google Sheet มาแสดงบนแดชบอร์ดให้อัตโนมัติฟรี 100% (Firestore จะรีเซ็ตโควตาฟรีใหม่ในวันถัดไป)'
                    : 'ครูยังบันทึกข้อมูลได้ตามปกติ • กรุณากด "เชื่อม Google Sheet เพื่อดูข้อมูลฟรี" เพื่อดึงรายการล่าสุดทั้งหมดจาก Google Sheet มาแสดงบนแดชบอร์ดฟรี'}
                </span>
              </div>
            </div>
            <div className="flex items-center flex-wrap gap-2 flex-shrink-0">
              {!accessToken && config.spreadsheetId ? (
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isSigningIn}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-[11px] transition cursor-pointer disabled:opacity-60"
                >
                  <CloudUpload className="w-3 h-3" />
                  <span>เชื่อม Google Sheet เพื่อดูข้อมูลฟรี</span>
                </button>
              ) : accessToken && config.spreadsheetId ? (
                <button
                  type="button"
                  onClick={() => void handleRefreshLogs()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-[11px] transition cursor-pointer"
                >
                  <CloudUpload className="w-3 h-3" />
                  <span>ดึงข้อมูลจาก Google Sheet ฟรี</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  attachFirestoreListeners(true);
                  void handleRefreshLogs();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold rounded-lg text-[11px] transition cursor-pointer"
              >
                <span>ลองเชื่อมต่อใหม่</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NEW SYSTEM UPGRADE BANNER */}
      {hasNewVersion && (
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs px-3 py-2 border-b border-emerald-700">
          <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              ✨ ระบบมีการอัปเดตเวอร์ชันใหม่เรียบร้อยแล้ว (ข้อมูลที่บันทึกไว้ไม่สูญหาย)
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-3 py-1 bg-white text-emerald-700 hover:bg-emerald-50 font-bold rounded-lg shadow-xs transition cursor-pointer"
            >
              รีเฟรชเพื่อรับอัปเดตทันที
            </button>
          </div>
        </div>
      )}

      {/* FLOATING AUTO-SYNC TOAST NOTIFICATION */}
      {autoSyncState.message && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold text-white transition-all transform animate-bounce duration-300 max-w-md bg-gradient-to-r from-blue-700 via-indigo-700 to-purple-700 border border-white/20">
          {autoSyncState.isSyncing ? (
            <Loader2 className="w-4 h-4 animate-spin text-white flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-300 flex-shrink-0" />
          )}
          <span>{autoSyncState.message}</span>
        </div>
      )}

      {/* Main Container */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-3 sm:px-4 pt-4">
        <ChunkErrorBoundary key={currentTab}>
          <Suspense fallback={tabFallback}>
          {currentTab === 'form' && (
            <TeacherLogForm
              periods={periods}
              subjects={subjects}
              classrooms={classrooms}
              students={students}
              teachers={teachers}
              config={config}
              onUpdateConfig={handleUpdateConfig}
              onSaveLog={handleSaveLog}
              teacherName={teacherName}
              onChangeTeacherName={setTeacherName}
              googleUser={googleUser}
              accessToken={accessToken}
              onGoogleSignIn={handleGoogleSignIn}
              isSigningIn={isSigningIn}
              onSyncStudentsFromAdmin={handleSyncStudentsFromAdmin}
            />
          )}

          {currentTab === 'history' && (
            <TeacherLogHistory
              logs={logs}
              config={config}
              periods={periods}
              students={students}
              subjects={subjects}
              teachers={teachers}
              classrooms={classrooms}
              accessToken={accessToken}
              currentTeacherName={teacherName}
              isAdmin={isAdmin}
              onUpdateLog={handleUpdateLog}
              onDeleteLog={handleDeleteLog}
              onGoToForm={() => setCurrentTab('form')}
            />
          )}

          {currentTab === 'dashboard' && (isAdmin || isHomeroomTeacher) && (
            <AdminDashboard
              logs={logs}
              classrooms={classrooms}
              subjects={subjects}
              periods={periods}
              teachers={teachers}
              config={config}
              accessToken={accessToken}
              isAdmin={isAdmin}
              isHomeroomTeacher={isHomeroomTeacher}
              homeroomClassroomId={homeroomClassroomId}
              currentTeacherName={teacherName}
              onUpdateLog={handleUpdateLog}
              onDeleteLog={handleDeleteLog}
              onRefreshLogs={handleRefreshLogs}
              onGoogleSignIn={handleGoogleSignIn}
              firestoreQuotaExhausted={firestoreQuotaStatus.exhausted}
            />
          )}

          {currentTab === 'settings' && isAdmin && (
            <AdminSettings
              classrooms={classrooms}
              setClassrooms={setClassrooms}
              students={students}
              setStudents={setStudents}
              teachers={teachers}
              setTeachers={setTeachers}
              subjects={subjects}
              setSubjects={setSubjects}
              periods={periods}
              setPeriods={setPeriods}
              config={config}
              setConfig={setConfig}
              onUpdateConfig={handleUpdateConfig}
              onClearAllLogsState={(clearedAtIso: string) => {
                applyClearTimestamp(clearedAtIso);
                reconcileLogsState();
              }}
              logs={logs}
              setLogs={setLogs}
              accessToken={accessToken}
              onGoogleSignIn={handleGoogleSignIn}
            />
          )}
        </Suspense>
        </ChunkErrorBoundary>
      </main>

      {/* Share / QR Code Modal */}
      {qrModalOpen && (
        <ShareQrModal
          isOpen={qrModalOpen}
          onClose={() => setQrModalOpen(false)}
          schoolName={config.schoolName}
        />
      )}
    </div>
  );
}
