import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  getDocs,
  query,
  where,
  Query,
  DocumentData,
} from 'firebase/firestore';
import { db, auth } from './firebase';
import { Student, TeachingLog, AppConfig, Teacher, DeletedLogTombstone } from '../types';
import { deduplicateTeachers, deduplicateStudents } from '../data/initialData';

export const CONFIG_DOC_ID = 'main';
export const STUDENTS_BUNDLE_DOC_ID = 'students_bundle';
export const TEACHERS_BUNDLE_DOC_ID = 'teachers_bundle';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface FirestoreQuotaStatus {
  exhausted: boolean;
  readExhausted?: boolean;
  writeExhausted?: boolean;
  context?: string;
  message?: string;
  detectedAt?: string;
}

// In-memory circuit breaker for Firestore quota exhaustion + UI subscribers
let quotaStatus: FirestoreQuotaStatus = {
  exhausted: false,
  readExhausted: false,
  writeExhausted: false,
};
const quotaListeners = new Set<(status: FirestoreQuotaStatus) => void>();

export function isQuotaExhausted(): boolean {
  return quotaStatus.exhausted;
}

export function getFirestoreQuotaStatus(): FirestoreQuotaStatus {
  return quotaStatus;
}

export function subscribeFirestoreQuotaStatus(
  listener: (status: FirestoreQuotaStatus) => void
): () => void {
  quotaListeners.add(listener);
  listener(quotaStatus);
  return () => {
    quotaListeners.delete(listener);
  };
}

function notifyQuotaListeners() {
  quotaListeners.forEach((listener) => {
    try {
      listener(quotaStatus);
    } catch {
      // Ignore subscriber errors
    }
  });
}

function clearReadQuotaExhausted() {
  if (!quotaStatus.readExhausted && !quotaStatus.exhausted) return;
  const writeExhausted = Boolean(quotaStatus.writeExhausted);
  quotaStatus = {
    ...quotaStatus,
    readExhausted: false,
    writeExhausted,
    exhausted: writeExhausted,
    ...(writeExhausted ? {} : { context: undefined, message: undefined, detectedAt: undefined }),
  };
  notifyQuotaListeners();
}

function clearWriteQuotaExhausted() {
  if (!quotaStatus.writeExhausted && !quotaStatus.exhausted) return;
  const readExhausted = Boolean(quotaStatus.readExhausted);
  quotaStatus = {
    ...quotaStatus,
    readExhausted,
    writeExhausted: false,
    exhausted: readExhausted,
    ...(readExhausted ? {} : { context: undefined, message: undefined, detectedAt: undefined }),
  };
  notifyQuotaListeners();
}

function logFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.warn('Firestore Error:', JSON.stringify(errInfo));
}

function checkAndMarkQuotaError(
  err: any,
  context: string,
  operationType: OperationType = OperationType.GET,
  path: string | null = null
): boolean {
  if (!err) return false;
  const msg = String(err?.message || err || '');
  const isQuota =
    err?.code === 'resource-exhausted' ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('Quota exceeded') ||
    msg.includes('resource-exhausted') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Free daily read units') ||
    msg.includes('Free daily write units');

  if (isQuota) {
    const alreadyExhausted = quotaStatus.exhausted;
    const isWriteOp =
      operationType === OperationType.WRITE ||
      operationType === OperationType.CREATE ||
      operationType === OperationType.UPDATE ||
      operationType === OperationType.DELETE;
    const isExplicitWriteQuota = msg.includes('Free daily write units');
    const isExplicitReadQuota = msg.includes('Free daily read units');
    const nextReadExhausted =
      Boolean(quotaStatus.readExhausted) || isExplicitReadQuota || (!isExplicitWriteQuota && !isWriteOp);
    const nextWriteExhausted =
      Boolean(quotaStatus.writeExhausted) || isExplicitWriteQuota || (!isExplicitReadQuota && isWriteOp);

    quotaStatus = {
      exhausted: nextReadExhausted || nextWriteExhausted,
      readExhausted: nextReadExhausted,
      writeExhausted: nextWriteExhausted,
      context,
      message: msg,
      detectedAt: quotaStatus.detectedAt || new Date().toISOString(),
    };
    if (!alreadyExhausted) {
      console.warn(
        `[Firestore] Quota limit reached during ${context}. Switching gracefully to local/server fallback.`
      );
    }
    notifyQuotaListeners();
    return true;
  }

  if (path) {
    logFirestoreError(err, operationType, path);
  }
  return false;
}

/**
 * Startup Firestore connectivity validation (catches offline config or immediate quota exhaustion).
 */
export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'school_config', CONFIG_DOC_ID));
    clearReadQuotaExhausted();
  } catch (error: any) {
    if (!checkAndMarkQuotaError(error, 'testFirestoreConnection', OperationType.GET, `school_config/${CONFIG_DOC_ID}`)) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.error('Please check your Firebase configuration (client is offline).');
      }
    }
  }
}

/**
 * Subscribe to central school configuration (Google Sheets ID, academic year, school details).
 */
export function subscribeSchoolConfig(callback: (config: Partial<AppConfig>) => void): () => void {
  try {
    const configDocRef = doc(db, 'school_config', CONFIG_DOC_ID);
    return onSnapshot(
      configDocRef,
      (snapshot) => {
        if (!snapshot.metadata.fromCache) {
          clearReadQuotaExhausted();
        }
        if (snapshot.exists()) {
          callback(snapshot.data() as Partial<AppConfig>);
        }
      },
      (error) => {
        checkAndMarkQuotaError(error, 'subscribeSchoolConfig', OperationType.GET, `school_config/${CONFIG_DOC_ID}`);
      }
    );
  } catch (err) {
    checkAndMarkQuotaError(err, 'subscribeSchoolConfig', OperationType.GET, `school_config/${CONFIG_DOC_ID}`);
    return () => {};
  }
}

/**
 * Fetch central school configuration once from Firestore (used for login-time database sync).
 */
export async function fetchSchoolConfigFromFirestore(
  forceRetry = false
): Promise<Partial<AppConfig> | null> {
  if (!forceRetry && quotaStatus.readExhausted) return null;
  try {
    const configDocRef = doc(db, 'school_config', CONFIG_DOC_ID);
    const snapshot = await getDoc(configDocRef);
    if (!snapshot.metadata.fromCache) {
      clearReadQuotaExhausted();
    }
    return snapshot.exists() ? (snapshot.data() as Partial<AppConfig>) : null;
  } catch (err) {
    checkAndMarkQuotaError(err, 'fetchSchoolConfigFromFirestore', OperationType.GET, `school_config/${CONFIG_DOC_ID}`);
    return null;
  }
}

/**
 * Save central school configuration to Firestore.
 */
export async function saveSchoolConfigToFirestore(config: Partial<AppConfig>): Promise<void> {
  if (quotaStatus.writeExhausted) return;
  try {
    const configDocRef = doc(db, 'school_config', CONFIG_DOC_ID);
    await setDoc(
      configDocRef,
      {
        ...config,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    clearWriteQuotaExhausted();
  } catch (err) {
    checkAndMarkQuotaError(err, 'saveSchoolConfigToFirestore', OperationType.WRITE, `school_config/${CONFIG_DOC_ID}`);
  }
}

/**
 * Subscribe to the central student roster in ONE bundled Firestore document (1 read per visit instead of 587!).
 * Never falls back to scanning the 587-doc legacy /students collection because DEFAULT_STUDENTS is already bundled locally.
 */
export function subscribeStudents(callback: (students: Student[]) => void): () => void {
  try {
    const bundleRef = doc(db, 'school_config', STUDENTS_BUNDLE_DOC_ID);
    return onSnapshot(
      bundleRef,
      (snapshot) => {
        if (!snapshot.metadata.fromCache) {
          clearReadQuotaExhausted();
        }
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (Array.isArray(data?.students) && data.students.length > 0) {
            callback(deduplicateStudents(data.students));
          }
        }
      },
      (error) => {
        checkAndMarkQuotaError(error, 'subscribeStudents', OperationType.GET, `school_config/${STUDENTS_BUNDLE_DOC_ID}`);
      }
    );
  } catch (err) {
    checkAndMarkQuotaError(err, 'subscribeStudents', OperationType.GET, `school_config/${STUDENTS_BUNDLE_DOC_ID}`);
    return () => {};
  }
}

/**
 * Save entire student roster into ONE bundled Firestore document (1 write instead of 587 writes + 587 reads).
 */
export async function saveStudentsToFirestore(
  students: Student[],
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<number> {
  if (!students || quotaStatus.writeExhausted) return 0;

  const cleanStudents = deduplicateStudents(students).map((s) => ({
    id: s.id,
    code: s.code || '',
    name: s.name || '',
    classroomId: s.classroomId || '',
  }));

  try {
    const nowIso = new Date().toISOString();
    const bundleRef = doc(db, 'school_config', STUDENTS_BUNDLE_DOC_ID);
    await Promise.all([
      setDoc(bundleRef, {
        students: cleanStudents,
        totalCount: cleanStudents.length,
        updatedAt: nowIso,
        updatedBy: adminEmail,
      }),
      setDoc(
        doc(db, 'school_config', CONFIG_DOC_ID),
        {
          studentRosterUpdatedAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      ),
    ]);
    clearWriteQuotaExhausted();
    return cleanStudents.length;
  } catch (err) {
    checkAndMarkQuotaError(err, 'saveStudentsToFirestore', OperationType.WRITE, `school_config/${STUDENTS_BUNDLE_DOC_ID}`);
    return 0;
  }
}

/**
 * Subscribe to the central teacher roster in ONE bundled Firestore document (1 read per visit instead of 44!).
 * Never falls back to scanning the 44-doc legacy /teachers collection because DEFAULT_TEACHERS is already bundled locally.
 */
export function subscribeTeachers(callback: (teachers: Teacher[]) => void): () => void {
  try {
    const bundleRef = doc(db, 'school_config', TEACHERS_BUNDLE_DOC_ID);
    return onSnapshot(
      bundleRef,
      (snapshot) => {
        if (!snapshot.metadata.fromCache) {
          clearReadQuotaExhausted();
        }
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (Array.isArray(data?.teachers) && data.teachers.length > 0) {
            callback(deduplicateTeachers(data.teachers));
          }
        }
      },
      (error) => {
        checkAndMarkQuotaError(error, 'subscribeTeachers', OperationType.GET, `school_config/${TEACHERS_BUNDLE_DOC_ID}`);
      }
    );
  } catch (err) {
    checkAndMarkQuotaError(err, 'subscribeTeachers', OperationType.GET, `school_config/${TEACHERS_BUNDLE_DOC_ID}`);
    return () => {};
  }
}

/**
 * Save entire teacher roster into ONE bundled Firestore document (1 write instead of 44 writes + 44 reads).
 */
export async function saveTeachersToFirestore(
  teachers: Teacher[],
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<number> {
  if (!teachers || teachers.length === 0 || quotaStatus.writeExhausted) return 0;

  const cleanTeachers = deduplicateTeachers(teachers).map((t) => {
    const entry: Record<string, string> = {
      id: t.id,
      name: t.name,
    };
    if (t.email) entry.email = t.email;
    if (t.homeroomClassroomId) entry.homeroomClassroomId = t.homeroomClassroomId;
    if (t.homeroomClassName) entry.homeroomClassName = t.homeroomClassName;
    if (t.roleTitle) entry.roleTitle = t.roleTitle;
    if (t.signatureUrl) entry.signatureUrl = t.signatureUrl;
    return entry;
  });

  try {
    const nowIso = new Date().toISOString();
    const bundleRef = doc(db, 'school_config', TEACHERS_BUNDLE_DOC_ID);
    await Promise.all([
      setDoc(bundleRef, {
        teachers: cleanTeachers,
        totalCount: cleanTeachers.length,
        updatedAt: nowIso,
        updatedBy: adminEmail,
      }),
      setDoc(
        doc(db, 'school_config', CONFIG_DOC_ID),
        {
          teachersUpdatedAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      ),
    ]);
    clearWriteQuotaExhausted();
    return cleanTeachers.length;
  } catch (err) {
    checkAndMarkQuotaError(err, 'saveTeachersToFirestore', OperationType.WRITE, `school_config/${TEACHERS_BUNDLE_DOC_ID}`);
    return 0;
  }
}

/**
 * Fetch all teachers once from Firestore (reads ONLY the 1 bundled document).
 */
export async function fetchTeachersFromFirestore(forceRetry = false): Promise<Teacher[]> {
  if (!forceRetry && quotaStatus.readExhausted) return [];
  try {
    const bundleRef = doc(db, 'school_config', TEACHERS_BUNDLE_DOC_ID);
    const bundleSnap = await getDoc(bundleRef);
    if (!bundleSnap.metadata.fromCache) {
      clearReadQuotaExhausted();
    }
    if (bundleSnap.exists()) {
      const data = bundleSnap.data();
      if (Array.isArray(data?.teachers)) {
        return deduplicateTeachers(data.teachers);
      }
    }
    return [];
  } catch (err) {
    checkAndMarkQuotaError(err, 'fetchTeachersFromFirestore', OperationType.GET, `school_config/${TEACHERS_BUNDLE_DOC_ID}`);
    return [];
  }
}

/**
 * One-time admin migration: ensures students_bundle and teachers_bundle exist in Firestore (1 doc each)
 * without scanning legacy /students (587 docs) or /teachers (44 docs) collections.
 */
export async function ensureBundledRostersMigrated(
  fallbackStudents: Student[],
  fallbackTeachers: Teacher[],
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<void> {
  if (quotaStatus.readExhausted || quotaStatus.writeExhausted) return;
  try {
    const [studentsSnap, teachersSnap] = await Promise.all([
      getDoc(doc(db, 'school_config', STUDENTS_BUNDLE_DOC_ID)),
      getDoc(doc(db, 'school_config', TEACHERS_BUNDLE_DOC_ID)),
    ]);

    if (!studentsSnap.exists() && !quotaStatus.writeExhausted) {
      const targetStudents = deduplicateStudents(fallbackStudents);
      if (targetStudents.length > 0) {
        await saveStudentsToFirestore(targetStudents, adminEmail);
      }
    }

    if (!teachersSnap.exists() && !quotaStatus.writeExhausted) {
      const mergedTeachers = deduplicateTeachers(fallbackTeachers);
      if (mergedTeachers.length > 0) {
        await saveTeachersToFirestore(mergedTeachers, adminEmail);
      }
    }
  } catch (err) {
    checkAndMarkQuotaError(err, 'ensureBundledRostersMigrated', OperationType.WRITE, 'school_config');
  }
}

/**
 * Legacy helper kept for backward compatibility; now saves directly into teachers_bundle (1 write).
 */
export async function cleanupBlockedTeachersInFirestore(
  validTeachers: Teacher[],
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<number> {
  return saveTeachersToFirestore(validTeachers, adminEmail);
}

/**
 * Fetch all students once from Firestore (reads ONLY the 1 bundled document).
 */
export async function fetchStudentsFromFirestore(forceRetry = false): Promise<Student[]> {
  if (!forceRetry && quotaStatus.readExhausted) return [];
  try {
    const bundleRef = doc(db, 'school_config', STUDENTS_BUNDLE_DOC_ID);
    const bundleSnap = await getDoc(bundleRef);
    if (!bundleSnap.metadata.fromCache) {
      clearReadQuotaExhausted();
    }
    if (bundleSnap.exists()) {
      const data = bundleSnap.data();
      if (Array.isArray(data?.students)) {
        return deduplicateStudents(data.students);
      }
    }
    return [];
  } catch (err) {
    checkAndMarkQuotaError(err, 'fetchStudentsFromFirestore', OperationType.GET, `school_config/${STUDENTS_BUNDLE_DOC_ID}`);
    return [];
  }
}

/**
 * Legacy helper kept for backward compatibility; now migrates/writes into students_bundle (1 write).
 */
export async function cleanupDuplicateStudentsInFirestore(
  fallbackStudents: Student[],
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<number> {
  if (quotaStatus.exhausted) return 0;
  try {
    const bundleSnap = await getDoc(doc(db, 'school_config', STUDENTS_BUNDLE_DOC_ID));
    if (bundleSnap.exists()) {
      const existing = Array.isArray(bundleSnap.data()?.students) ? bundleSnap.data().students : [];
      if (existing.length >= fallbackStudents.length) {
        return 0;
      }
    }
    await saveStudentsToFirestore(fallbackStudents, adminEmail);
    return fallbackStudents.length;
  } catch (err) {
    checkAndMarkQuotaError(err, 'cleanupDuplicateStudentsInFirestore', OperationType.WRITE, `school_config/${STUDENTS_BUNDLE_DOC_ID}`);
    return 0;
  }
}

export interface FirestoreLogScope {
  role: 'admin' | 'homeroom' | 'teacher';
  email?: string;
  teacherName?: string;
  classroomId?: string;
  sinceDate?: string; // Optional YYYY-MM-DD lower bound (used for admin recent-window reads)
}

function buildScopedTeachingLogQueries(scope?: FirestoreLogScope): Query<DocumentData>[] {
  const logsColRef = collection(db, 'teachingLogs');
  if (!scope || scope.role === 'admin') {
    if (scope?.sinceDate) {
      return [query(logsColRef, where('date', '>=', scope.sinceDate))];
    }
    return [logsColRef];
  }

  const queries: Query<DocumentData>[] = [];
  const cleanEmail = (scope.email || '').trim();
  if (scope.role === 'homeroom') {
    if (scope.classroomId) {
      queries.push(query(logsColRef, where('classroomId', '==', scope.classroomId)));
    }
    if (cleanEmail) {
      queries.push(query(logsColRef, where('teacherEmail', '==', cleanEmail)));
    }
    if (queries.length > 0) return queries;
  }

  if (scope.role === 'teacher') {
    if (cleanEmail) {
      queries.push(query(logsColRef, where('teacherEmail', '==', cleanEmail)));
      return queries;
    }
    if (scope.teacherName) {
      queries.push(query(logsColRef, where('teacherName', '==', scope.teacherName.trim())));
      return queries;
    }
  }

  return [logsColRef];
}

function parseSnapshotIntoMaps(
  docs: Array<{ id: string; data: () => any }>,
  logsMap: Map<string, TeachingLog>,
  tombstonesMap: Map<string, DeletedLogTombstone>
) {
  docs.forEach((docSnap) => {
    const data = docSnap.data() as TeachingLog;
    if (!data || docSnap.id.startsWith('LOG-sample-') || data.id?.startsWith('LOG-sample-')) {
      return;
    }
    if (data.isDeleted === true) {
      tombstonesMap.set(docSnap.id, {
        id: docSnap.id,
        deletedAt: data.deletedAt || data.updatedAt || new Date().toISOString(),
        sheetDeleted: data.sheetDeletePending === false,
        classroomName: data.classroomName || undefined,
      });
      return;
    }
    if (data.id) {
      logsMap.set(docSnap.id, {
        ...data,
        id: docSnap.id,
      });
    }
  });
}

/**
 * Subscribe to teaching logs & deletion tombstones in real-time (scoped by user role to conserve free quota).
 */
export function subscribeTeachingLogs(
  callback: (logs: TeachingLog[], tombstones?: DeletedLogTombstone[]) => void,
  scope?: FirestoreLogScope
): () => void {
  try {
    const queries = buildScopedTeachingLogQueries(scope);
    const perQueryLogs = new Map<number, Map<string, TeachingLog>>();
    const perQueryTombs = new Map<number, Map<string, DeletedLogTombstone>>();

    const emitMerged = () => {
      const mergedLogs = new Map<string, TeachingLog>();
      const mergedTombs = new Map<string, DeletedLogTombstone>();

      perQueryTombs.forEach((m) => {
        m.forEach((t, id) => {
          const prev = mergedTombs.get(id);
          if (!prev || (t.deletedAt || '') > (prev.deletedAt || '')) {
            mergedTombs.set(id, t);
          }
        });
      });

      perQueryLogs.forEach((m) => {
        m.forEach((l, id) => {
          if (mergedTombs.has(id)) return;
          const prev = mergedLogs.get(id);
          const lRev = l.updatedAt || l.createdAt || '';
          const pRev = prev ? prev.updatedAt || prev.createdAt || '' : '';
          if (!prev || lRev > pRev) {
            mergedLogs.set(id, l);
          }
        });
      });

      const list = Array.from(mergedLogs.values()).sort((a, b) => {
        const timeA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
        const timeB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
        return timeB - timeA;
      });

      callback(list, Array.from(mergedTombs.values()));
    };

    const unsubs = queries.map((q, idx) =>
      onSnapshot(
        q,
        (snapshot) => {
          if (!snapshot.metadata.fromCache) {
            clearReadQuotaExhausted();
          }
          const qLogs = new Map<string, TeachingLog>();
          const qTombs = new Map<string, DeletedLogTombstone>();
          parseSnapshotIntoMaps(snapshot.docs, qLogs, qTombs);
          perQueryLogs.set(idx, qLogs);
          perQueryTombs.set(idx, qTombs);
          emitMerged();
        },
        (error) => {
          checkAndMarkQuotaError(error, 'subscribeTeachingLogs', OperationType.LIST, 'teachingLogs');
        }
      )
    );

    return () => {
      unsubs.forEach((u) => {
        try {
          u();
        } catch {}
      });
    };
  } catch (err) {
    checkAndMarkQuotaError(err, 'subscribeTeachingLogs', OperationType.LIST, 'teachingLogs');
    return () => {};
  }
}

/**
 * Fetch active teaching logs and deletion tombstones once from Firestore (scoped by user role).
 */
export async function fetchTeachingLogsAndTombstonesFromFirestore(
  scope?: FirestoreLogScope
): Promise<{
  activeLogs: TeachingLog[];
  tombstones: DeletedLogTombstone[];
}> {
  try {
    const queries = buildScopedTeachingLogQueries(scope);
    const snapshots = await Promise.all(queries.map((q) => getDocs(q)));
    clearReadQuotaExhausted();
    const logsMap = new Map<string, TeachingLog>();
    const tombsMap = new Map<string, DeletedLogTombstone>();
    snapshots.forEach((snap) => {
      parseSnapshotIntoMaps(snap.docs, logsMap, tombsMap);
    });
    const activeLogs = Array.from(logsMap.values()).filter((l) => !tombsMap.has(l.id));
    activeLogs.sort((a, b) => {
      const timeA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
      const timeB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
      return timeB - timeA;
    });
    return { activeLogs, tombstones: Array.from(tombsMap.values()) };
  } catch (err) {
    checkAndMarkQuotaError(err, 'fetchTeachingLogsAndTombstonesFromFirestore', OperationType.LIST, 'teachingLogs');
    return { activeLogs: [], tombstones: [] };
  }
}

/**
 * Fetch teaching logs once from Firestore (used for manual refresh / fallback).
 */
export async function fetchTeachingLogsFromFirestore(scope?: FirestoreLogScope): Promise<TeachingLog[]> {
  const { activeLogs } = await fetchTeachingLogsAndTombstonesFromFirestore(scope);
  return activeLogs;
}

/**
 * Save or replace a teaching log in Firestore (full replace so cleared/tombstone fields don't persist).
 */
export async function saveTeachingLogToFirestore(log: TeachingLog, forceRetry = false): Promise<boolean> {
  if (!forceRetry && quotaStatus.writeExhausted) return false;
  try {
    const logDocRef = doc(db, 'teachingLogs', log.id);
    const { isDeleted: _d, deletedAt: _da, sheetDeletePending: _sp, ...cleanLog } = log;
    const payload: TeachingLog = {
      ...cleanLog,
      updatedAt: log.updatedAt || new Date().toISOString(),
    };
    const sanitized = JSON.parse(JSON.stringify(payload));
    await setDoc(logDocRef, sanitized);
    clearWriteQuotaExhausted();
    return true;
  } catch (err) {
    checkAndMarkQuotaError(err, 'saveTeachingLogToFirestore', OperationType.WRITE, `teachingLogs/${log.id}`);
    return false;
  }
}

/**
 * Mark a teaching log as deleted (tombstone) so Admin UI removes it immediately
 * and Admin's Sheet token can clean up the corresponding row in Google Sheet.
 */
export async function markTeachingLogDeletedInFirestore(
  logId: string,
  sheetDeletePending = true
): Promise<boolean> {
  if (quotaStatus.writeExhausted) return false;
  try {
    const logDocRef = doc(db, 'teachingLogs', logId);
    const nowIso = new Date().toISOString();
    await setDoc(
      logDocRef,
      {
        id: logId,
        isDeleted: true,
        deletedAt: nowIso,
        updatedAt: nowIso,
        sheetDeletePending,
      },
      { merge: true }
    );
    clearWriteQuotaExhausted();
    return true;
  } catch (err) {
    checkAndMarkQuotaError(err, 'markTeachingLogDeletedInFirestore', OperationType.WRITE, `teachingLogs/${logId}`);
    return false;
  }
}

/**
 * Hard-delete a teaching log document from Firestore.
 */
export async function deleteTeachingLogFromFirestore(logId: string): Promise<void> {
  if (quotaStatus.writeExhausted) return;
  try {
    const logDocRef = doc(db, 'teachingLogs', logId);
    await deleteDoc(logDocRef);
    clearWriteQuotaExhausted();
  } catch (err) {
    checkAndMarkQuotaError(err, 'deleteTeachingLogFromFirestore', OperationType.DELETE, `teachingLogs/${logId}`);
  }
}

/**
 * Update the syncedToGoogleSheets flag of a teaching log in Firestore.
 */
export async function updateLogSyncStatusInFirestore(
  logId: string,
  syncedToGoogleSheets: boolean
): Promise<boolean> {
  if (quotaStatus.writeExhausted) return false;
  try {
    const logDocRef = doc(db, 'teachingLogs', logId);
    await setDoc(
      logDocRef,
      {
        syncedToGoogleSheets,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    clearWriteQuotaExhausted();
    return true;
  } catch (err) {
    checkAndMarkQuotaError(err, 'updateLogSyncStatusInFirestore', OperationType.UPDATE, `teachingLogs/${logId}`);
    return false;
  }
}

/**
 * Delete all teaching logs from Firestore in chunks of 450.
 */
export async function clearAllTeachingLogsFromFirestore(): Promise<number> {
  if (quotaStatus.readExhausted || quotaStatus.writeExhausted) return 0;
  try {
    const snapshot = await getDocs(collection(db, 'teachingLogs'));
    if (snapshot.empty) return 0;

    const BATCH_SIZE = 450;
    for (let i = 0; i < snapshot.docs.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      snapshot.docs.slice(i, i + BATCH_SIZE).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    return snapshot.docs.length;
  } catch (err) {
    checkAndMarkQuotaError(err, 'clearAllTeachingLogsFromFirestore', OperationType.DELETE, 'teachingLogs');
    return 0;
  }
}

/**
 * Clear student roster inside the single bundled document (1 write instead of 587 deletes).
 */
export async function clearAllStudentsFromFirestore(
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<number> {
  if (quotaStatus.writeExhausted) return 0;
  try {
    await setDoc(doc(db, 'school_config', STUDENTS_BUNDLE_DOC_ID), {
      students: [],
      totalCount: 0,
      updatedAt: new Date().toISOString(),
      updatedBy: adminEmail,
    });
    return 1;
  } catch (err) {
    checkAndMarkQuotaError(err, 'clearAllStudentsFromFirestore', OperationType.WRITE, `school_config/${STUDENTS_BUNDLE_DOC_ID}`);
    return 0;
  }
}
