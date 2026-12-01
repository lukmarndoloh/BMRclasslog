import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  updateDoc,
  onSnapshot,
  writeBatch,
  getDocs,
} from 'firebase/firestore';
import { db } from './firebase';
import { Student, TeachingLog, AppConfig, Teacher, DeletedLogTombstone } from '../types';
import { isBlockedPersonName, deduplicateTeachers, deduplicateStudents } from '../data/initialData';

export const CONFIG_DOC_ID = 'main';

// In-memory circuit breaker for Firestore quota exhaustion
let isFirestoreQuotaExhausted = false;

export function isQuotaExhausted(): boolean {
  return isFirestoreQuotaExhausted;
}

function checkAndMarkQuotaError(err: any, context: string): boolean {
  if (!err) return false;
  const isQuota =
    err.code === 'resource-exhausted' ||
    (typeof err.message === 'string' &&
      (err.message.includes('Quota limit exceeded') ||
        err.message.includes('resource-exhausted') ||
        err.message.includes('Free daily write units')));

  if (isQuota) {
    if (!isFirestoreQuotaExhausted) {
      isFirestoreQuotaExhausted = true;
      console.warn(
        `[Firestore] Quota limit reached during ${context}. Gracefully switching to server-side database and local sync.`
      );
    }
    return true;
  }
  return false;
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
        if (snapshot.exists()) {
          callback(snapshot.data() as Partial<AppConfig>);
        }
      },
      (error) => {
        if (!checkAndMarkQuotaError(error, 'subscribeSchoolConfig')) {
          console.warn('Firestore school_config subscription warning:', error);
        }
      }
    );
  } catch (err) {
    checkAndMarkQuotaError(err, 'subscribeSchoolConfig');
    return () => {};
  }
}

/**
 * Save central school configuration to Firestore.
 */
export async function saveSchoolConfigToFirestore(config: Partial<AppConfig>): Promise<void> {
  if (isFirestoreQuotaExhausted) return;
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
  } catch (err) {
    checkAndMarkQuotaError(err, 'saveSchoolConfigToFirestore');
  }
}

/**
 * Subscribe to the central student roster in Firestore.
 * When admin updates the roster, all teachers receive it in real-time.
 */
export function subscribeStudents(callback: (students: Student[]) => void): () => void {
  try {
    const studentsColRef = collection(db, 'students');
    return onSnapshot(
      studentsColRef,
      (snapshot) => {
        if (!snapshot.empty) {
          const list: Student[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const name = data.name || '';
            if (isBlockedPersonName(name)) return;
            list.push({
              id: docSnap.id,
              code: data.code || '',
              name,
              classroomId: data.classroomId || '',
            });
          });
          callback(deduplicateStudents(list));
        }
      },
      (error) => {
        if (!checkAndMarkQuotaError(error, 'subscribeStudents')) {
          console.warn('Firestore students subscription warning:', error);
        }
      }
    );
  } catch (err) {
    checkAndMarkQuotaError(err, 'subscribeStudents');
    return () => {};
  }
}

/**
 * Batch upload/save students to Firestore (handles batches of up to 450 per chunk)
 * and removes stale/blocked/duplicate student documents no longer in the active roster.
 */
export async function saveStudentsToFirestore(
  students: Student[],
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<number> {
  if (!students || students.length === 0 || isFirestoreQuotaExhausted) return 0;

  const cleanStudents = deduplicateStudents(students);
  if (cleanStudents.length === 0) return 0;

  try {
    const validIds = new Set(cleanStudents.map((s) => s.id));
    const existingSnap = await getDocs(collection(db, 'students'));
    const staleRefs = existingSnap.docs
      .filter((d) => !validIds.has(d.id) || isBlockedPersonName(d.data()?.name))
      .map((d) => d.ref);

    const BATCH_SIZE = 450;
    for (let i = 0; i < staleRefs.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      staleRefs.slice(i, i + BATCH_SIZE).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    for (let i = 0; i < cleanStudents.length; i += BATCH_SIZE) {
      const chunk = cleanStudents.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);

      for (const student of chunk) {
        const studentDocRef = doc(db, 'students', student.id);
        batch.set(
          studentDocRef,
          {
            id: student.id,
            code: student.code || '',
            name: student.name || '',
            classroomId: student.classroomId || '',
            updatedAt: new Date().toISOString(),
            updatedBy: adminEmail,
          },
          { merge: true }
        );
      }

      await batch.commit();
    }

    // Update metadata doc
    await setDoc(
      doc(db, 'school_config', 'students_metadata'),
      {
        totalCount: cleanStudents.length,
        updatedAt: new Date().toISOString(),
        updatedBy: adminEmail,
      },
      { merge: true }
    );

    return cleanStudents.length;
  } catch (err) {
    checkAndMarkQuotaError(err, 'saveStudentsToFirestore');
    return 0;
  }
}

/**
 * Subscribe to the central teacher roster in Firestore.
 */
export function subscribeTeachers(callback: (teachers: Teacher[]) => void): () => void {
  try {
    const teachersColRef = collection(db, 'teachers');
    return onSnapshot(
      teachersColRef,
      (snapshot) => {
        if (!snapshot.empty) {
          const list: Teacher[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const name = data.name || '';
            if (isBlockedPersonName(name)) return;
            list.push({
              id: docSnap.id,
              name,
              email: data.email || undefined,
              homeroomClassroomId: data.homeroomClassroomId || undefined,
              homeroomClassName: data.homeroomClassName || undefined,
              roleTitle: data.roleTitle || undefined,
              signatureUrl: data.signatureUrl || undefined,
            });
          });
          callback(deduplicateTeachers(list));
        }
      },
      (error) => {
        if (!checkAndMarkQuotaError(error, 'subscribeTeachers')) {
          console.warn('Firestore teachers subscription warning:', error);
        }
      }
    );
  } catch (err) {
    checkAndMarkQuotaError(err, 'subscribeTeachers');
    return () => {};
  }
}

/**
 * Save teachers to Firestore in batch and delete any blocked or removed teacher documents.
 */
export async function saveTeachersToFirestore(
  teachers: Teacher[],
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<number> {
  if (!teachers || teachers.length === 0 || isFirestoreQuotaExhausted) return 0;

  const cleanTeachers = deduplicateTeachers(teachers);
  if (cleanTeachers.length === 0) return 0;

  try {
    const validIds = new Set(cleanTeachers.map((t) => t.id));
    const existingSnap = await getDocs(collection(db, 'teachers'));
    const staleRefs = existingSnap.docs
      .filter((d) => !validIds.has(d.id) || isBlockedPersonName(d.data()?.name))
      .map((d) => d.ref);

    const BATCH_SIZE = 450;
    for (let i = 0; i < staleRefs.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      staleRefs.slice(i, i + BATCH_SIZE).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    for (let i = 0; i < cleanTeachers.length; i += BATCH_SIZE) {
      const chunk = cleanTeachers.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      for (const t of chunk) {
        const teacherDocRef = doc(db, 'teachers', t.id);
        batch.set(
          teacherDocRef,
          {
            id: t.id,
            name: t.name,
            email: t.email || '',
            homeroomClassroomId: t.homeroomClassroomId || '',
            homeroomClassName: t.homeroomClassName || '',
            roleTitle: t.roleTitle || '',
            signatureUrl: t.signatureUrl || '',
            updatedAt: new Date().toISOString(),
            updatedBy: adminEmail,
          },
          { merge: true }
        );
      }
      await batch.commit();
    }
    return cleanTeachers.length;
  } catch (err) {
    checkAndMarkQuotaError(err, 'saveTeachersToFirestore');
    return 0;
  }
}

/**
 * One-time admin cleanup to purge blocked names & duplicate legacy teacher docs in Firestore.
 */
export async function cleanupBlockedTeachersInFirestore(
  validTeachers: Teacher[],
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<number> {
  if (isFirestoreQuotaExhausted) return 0;
  try {
    const cleanValid = deduplicateTeachers(validTeachers);
    const validIds = new Set(cleanValid.map((t) => t.id));
    const snapshot = await getDocs(collection(db, 'teachers'));
    const toDelete = snapshot.docs.filter(
      (d) => isBlockedPersonName(d.data()?.name) || !validIds.has(d.id)
    );
    if (toDelete.length === 0) return 0;

    const BATCH_SIZE = 450;
    for (let i = 0; i < toDelete.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      toDelete.slice(i, i + BATCH_SIZE).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }

    // Ensure all clean valid teachers exist cleanly
    await saveTeachersToFirestore(cleanValid, adminEmail);
    return toDelete.length;
  } catch (err) {
    checkAndMarkQuotaError(err, 'cleanupBlockedTeachersInFirestore');
    return 0;
  }
}

/**
 * Fetch all students once from Firestore.
 */
export async function fetchStudentsFromFirestore(): Promise<Student[]> {
  if (isFirestoreQuotaExhausted) return [];
  try {
    const snapshot = await getDocs(collection(db, 'students'));
    const list: Student[] = [];
    snapshot.forEach((d) => {
      const data = d.data();
      const name = data.name || '';
      if (isBlockedPersonName(name)) return;
      list.push({
        id: d.id,
        code: data.code || '',
        name,
        classroomId: data.classroomId || '',
      });
    });
    return deduplicateStudents(list);
  } catch (err) {
    checkAndMarkQuotaError(err, 'fetchStudentsFromFirestore');
    return [];
  }
}

/**
 * One-time admin cleanup to purge duplicate, malformed, blocked, and legacy polluted student docs in Firestore.
 */
export async function cleanupDuplicateStudentsInFirestore(
  fallbackStudents: Student[],
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<number> {
  if (isFirestoreQuotaExhausted) return 0;
  try {
    const snapshot = await getDocs(collection(db, 'students'));
    if (snapshot.empty) return 0;

    const rawList: Student[] = snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        code: data.code || '',
        name: data.name || '',
        classroomId: data.classroomId || '',
      };
    });

    const deduped = deduplicateStudents(rawList);
    const validIds = new Set(deduped.map((s) => s.id));
    const staleRefs = snapshot.docs.filter((d) => !validIds.has(d.id)).map((d) => d.ref);

    if (staleRefs.length === 0 && deduped.length >= fallbackStudents.length) {
      return 0;
    }

    const BATCH_SIZE = 450;
    for (let i = 0; i < staleRefs.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      staleRefs.slice(i, i + BATCH_SIZE).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    const finalRoster = deduped.length >= fallbackStudents.length ? deduped : deduplicateStudents(fallbackStudents);
    await saveStudentsToFirestore(finalRoster, adminEmail);
    return staleRefs.length;
  } catch (err) {
    checkAndMarkQuotaError(err, 'cleanupDuplicateStudentsInFirestore');
    return 0;
  }
}

/**
 * Subscribe to all teaching logs & deletion tombstones in real-time.
 */
export function subscribeTeachingLogs(
  callback: (logs: TeachingLog[], tombstones?: DeletedLogTombstone[]) => void
): () => void {
  try {
    const logsColRef = collection(db, 'teachingLogs');
    return onSnapshot(
      logsColRef,
      (snapshot) => {
        const list: TeachingLog[] = [];
        const tombstones: DeletedLogTombstone[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as TeachingLog;
          if (!data || docSnap.id.startsWith('LOG-sample-') || data.id?.startsWith('LOG-sample-')) {
            return;
          }
          if (data.isDeleted === true) {
            tombstones.push({
              id: docSnap.id,
              deletedAt: data.deletedAt || data.updatedAt || new Date().toISOString(),
              sheetDeleted: data.sheetDeletePending === false,
              classroomName: data.classroomName || undefined,
            });
            return;
          }
          if (data.id) {
            list.push({
              ...data,
              id: docSnap.id,
            });
          }
        });

        // Sort descending by date and time
        list.sort((a, b) => {
          const timeA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
          const timeB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
          return timeB - timeA;
        });

        callback(list, tombstones);
      },
      (error) => {
        if (!checkAndMarkQuotaError(error, 'subscribeTeachingLogs')) {
          console.warn('Firestore teachingLogs subscription warning:', error);
        }
      }
    );
  } catch (err) {
    checkAndMarkQuotaError(err, 'subscribeTeachingLogs');
    return () => {};
  }
}

/**
 * Fetch all active teaching logs and deletion tombstones once from Firestore.
 */
export async function fetchTeachingLogsAndTombstonesFromFirestore(): Promise<{
  activeLogs: TeachingLog[];
  tombstones: DeletedLogTombstone[];
}> {
  if (isFirestoreQuotaExhausted) return { activeLogs: [], tombstones: [] };
  try {
    const snapshot = await getDocs(collection(db, 'teachingLogs'));
    const activeLogs: TeachingLog[] = [];
    const tombstones: DeletedLogTombstone[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as TeachingLog;
      if (!data || docSnap.id.startsWith('LOG-sample-') || data.id?.startsWith('LOG-sample-')) {
        return;
      }
      if (data.isDeleted === true) {
        tombstones.push({
          id: docSnap.id,
          deletedAt: data.deletedAt || data.updatedAt || new Date().toISOString(),
          sheetDeleted: data.sheetDeletePending === false,
          classroomName: data.classroomName || undefined,
        });
        return;
      }
      if (data.id) {
        activeLogs.push({
          ...data,
          id: docSnap.id,
        });
      }
    });
    activeLogs.sort((a, b) => {
      const timeA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
      const timeB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
      return timeB - timeA;
    });
    return { activeLogs, tombstones };
  } catch (err) {
    checkAndMarkQuotaError(err, 'fetchTeachingLogsAndTombstonesFromFirestore');
    return { activeLogs: [], tombstones: [] };
  }
}

/**
 * Fetch all teaching logs once from Firestore (used for manual refresh / fallback).
 */
export async function fetchTeachingLogsFromFirestore(): Promise<TeachingLog[]> {
  const { activeLogs } = await fetchTeachingLogsAndTombstonesFromFirestore();
  return activeLogs;
}

/**
 * Save or replace a teaching log in Firestore (full replace so cleared/tombstone fields don't persist).
 */
export async function saveTeachingLogToFirestore(log: TeachingLog): Promise<boolean> {
  if (isFirestoreQuotaExhausted) return false;
  try {
    const logDocRef = doc(db, 'teachingLogs', log.id);
    const { isDeleted: _d, deletedAt: _da, sheetDeletePending: _sp, ...cleanLog } = log;
    const payload: TeachingLog = {
      ...cleanLog,
      updatedAt: log.updatedAt || new Date().toISOString(),
    };
    const sanitized = JSON.parse(JSON.stringify(payload));
    await setDoc(logDocRef, sanitized);
    return true;
  } catch (err) {
    checkAndMarkQuotaError(err, 'saveTeachingLogToFirestore');
    console.warn('saveTeachingLogToFirestore warning:', err);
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
  if (isFirestoreQuotaExhausted) return false;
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
    return true;
  } catch (err) {
    checkAndMarkQuotaError(err, 'markTeachingLogDeletedInFirestore');
    console.warn('markTeachingLogDeletedInFirestore warning:', err);
    return false;
  }
}

/**
 * Hard-delete a teaching log document from Firestore.
 */
export async function deleteTeachingLogFromFirestore(logId: string): Promise<void> {
  if (isFirestoreQuotaExhausted) return;
  try {
    const logDocRef = doc(db, 'teachingLogs', logId);
    await deleteDoc(logDocRef);
  } catch (err) {
    checkAndMarkQuotaError(err, 'deleteTeachingLogFromFirestore');
  }
}

/**
 * Update the syncedToGoogleSheets flag of a teaching log in Firestore.
 */
export async function updateLogSyncStatusInFirestore(
  logId: string,
  syncedToGoogleSheets: boolean
): Promise<void> {
  if (isFirestoreQuotaExhausted) return;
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
  } catch (err) {
    checkAndMarkQuotaError(err, 'updateLogSyncStatusInFirestore');
  }
}

/**
 * Delete all teaching logs from Firestore in chunks of 450.
 */
export async function clearAllTeachingLogsFromFirestore(): Promise<number> {
  if (isFirestoreQuotaExhausted) return 0;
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
    checkAndMarkQuotaError(err, 'clearAllTeachingLogsFromFirestore');
    return 0;
  }
}

/**
 * Delete all student documents from Firestore in chunks of 450.
 */
export async function clearAllStudentsFromFirestore(
  adminEmail = 'lukmarn.doloh@bangmaruad.ac.th'
): Promise<number> {
  if (isFirestoreQuotaExhausted) return 0;
  try {
    const snapshot = await getDocs(collection(db, 'students'));
    if (snapshot.empty) return 0;

    const BATCH_SIZE = 450;
    for (let i = 0; i < snapshot.docs.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      snapshot.docs.slice(i, i + BATCH_SIZE).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }

    await setDoc(
      doc(db, 'school_config', 'students_metadata'),
      {
        totalCount: 0,
        updatedAt: new Date().toISOString(),
        updatedBy: adminEmail,
      },
      { merge: true }
    );

    return snapshot.docs.length;
  } catch (err) {
    checkAndMarkQuotaError(err, 'clearAllStudentsFromFirestore');
    return 0;
  }
}
