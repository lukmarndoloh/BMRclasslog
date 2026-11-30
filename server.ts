import express from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { DEFAULT_STUDENTS } from './src/data/studentsData';
import { isBlockedPersonName, filterBlockedPeople, deduplicateTeachers, deduplicateStudents } from './src/data/initialData';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'school_database.json');

// Ensure data folder exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Initial default configuration
const DEFAULT_CONFIG = {
  schoolName: 'โรงเรียนบ้านบางมะรวด',
  subDistrict: 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษาปัตตานี เขต 1',
  developerName: 'นายลุกมาน ดอเลาะ',
  spreadsheetId: '',
  spreadsheetUrl: '',
  sheetName: 'บันทึกการสอน',
  adminPin: '1234',
  currentSemester: 'ภาคเรียนที่ 2',
  academicYear: '2569',
  allowedDomain: 'bangmaruad.ac.th',
  approverName: 'นายลุกมาน ดอเลาะ',
  approverPosition: 'รองผู้อำนวยการโรงเรียนบ้านบางมะรวด',
  approverSignatureUrl: '/signature_lukmarn.png',
};

// 18 classrooms (ป.1/1 - ม.3/2) พร้อมครูประจำชั้น
const DEFAULT_CLASSROOMS = [
  { id: 'p1_1', name: 'ป.1/1', grade: 'ป.1', room: '1', homeroomTeacherName: 'นางรูฮายา ยะเอ๊ะ' },
  { id: 'p1_2', name: 'ป.1/2', grade: 'ป.1', room: '2', homeroomTeacherName: 'นางสาวนูรฟาตีฮะห์ ยาโฮะ' },
  { id: 'p2_1', name: 'ป.2/1', grade: 'ป.2', room: '1', homeroomTeacherName: 'นางสาวซากีนะ อาลีเยาะ' },
  { id: 'p2_2', name: 'ป.2/2', grade: 'ป.2', room: '2', homeroomTeacherName: 'นางนูไฮนี เจ๊ะมะสาแล' },
  { id: 'p3_1', name: 'ป.3/1', grade: 'ป.3', room: '1', homeroomTeacherName: 'นางสาวนูรมา ดอเลาะ' },
  { id: 'p3_2', name: 'ป.3/2', grade: 'ป.3', room: '2', homeroomTeacherName: 'นายมัรวาน ดอเลาะ' },
  { id: 'p4_1', name: 'ป.4/1', grade: 'ป.4', room: '1', homeroomTeacherName: 'นางสาวโสรายา มะแซ' },
  { id: 'p4_2', name: 'ป.4/2', grade: 'ป.4', room: '2', homeroomTeacherName: 'นางสาวอิลฮัม สแลแม' },
  { id: 'p5_1', name: 'ป.5/1', grade: 'ป.5', room: '1', homeroomTeacherName: 'นางซอฟียะห์ เจ๊ะสนิ' },
  { id: 'p5_2', name: 'ป.5/2', grade: 'ป.5', room: '2', homeroomTeacherName: 'นางสาวนูรุลซัลวา กาเราะ' },
  { id: 'p6_1', name: 'ป.6/1', grade: 'ป.6', room: '1', homeroomTeacherName: 'นางสาวรอยดา อับดุลลาเต๊ะ' },
  { id: 'p6_2', name: 'ป.6/2', grade: 'ป.6', room: '2', homeroomTeacherName: 'นางสาวอาวาตีฟ เจะอาแว' },
  { id: 'm1_1', name: 'ม.1/1', grade: 'ม.1', room: '1', homeroomTeacherName: 'นางสาวญาณี กาดเส็น' },
  { id: 'm1_2', name: 'ม.1/2', grade: 'ม.1', room: '2', homeroomTeacherName: 'นางสาวรอฮานิ่ง สะดียามู' },
  { id: 'm2_1', name: 'ม.2/1', grade: 'ม.2', room: '1', homeroomTeacherName: 'นางสาวซาวาด๊ะ แยนา' },
  { id: 'm2_2', name: 'ม.2/2', grade: 'ม.2', room: '2', homeroomTeacherName: 'นางซียานุง อาลี' },
  { id: 'm3_1', name: 'ม.3/1', grade: 'ม.3', room: '1', homeroomTeacherName: 'นางสาวนุรซีกีน เพชรเบ็ญวาฮับ' },
  { id: 'm3_2', name: 'ม.3/2', grade: 'ม.3', room: '2', homeroomTeacherName: 'นายฮัสสัน ฮาแว' },
];

const DEFAULT_TEACHERS = [
  { id: 't-admin', name: 'นายลุกมาน ดอเลาะ', email: 'lukmarn.doloh@bangmaruad.ac.th', roleTitle: 'รองผู้อำนวยการโรงเรียนบ้านบางมะรวด' },
  { id: 't-01', name: 'อาฟีฟะห์ อาลีแก' },
  { id: 't-02', name: 'นายฮัสสัน ฮาแว', homeroomClassroomId: 'm3_2', homeroomClassName: 'ม.3/2', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 3/2' },
  { id: 't-03', name: 'นูรียัน แมเราะ' },
  { id: 't-04', name: 'นางสาวอิลฮัม สแลแม', homeroomClassroomId: 'p4_2', homeroomClassName: 'ป.4/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 4/2' },
  { id: 't-05', name: 'นางสาวญาณี กาดเส็น', homeroomClassroomId: 'm1_1', homeroomClassName: 'ม.1/1', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 1/1' },
  { id: 't-06', name: 'นางสาวรอฮานิ่ง สะดียามู', homeroomClassroomId: 'm1_2', homeroomClassName: 'ม.1/2', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 1/2' },
  { id: 't-07', name: 'นางสาวนุรซีกีน เพชรเบ็ญวาฮับ', homeroomClassroomId: 'm3_1', homeroomClassName: 'ม.3/1', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 3/1' },
  { id: 't-08', name: 'นางซอฟียะห์ เจ๊ะสนิ', homeroomClassroomId: 'p5_1', homeroomClassName: 'ป.5/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 5/1' },
  { id: 't-09', name: 'ซาปียะห์ ดือราฮิง' },
  { id: 't-10', name: 'จามรี ถาวรสุข' },
  { id: 't-11', name: 'ไลลา สะดี' },
  { id: 't-12', name: 'ฟัรฮาม เจ๊ะแม' },
  { id: 't-13', name: 'ฟารีดา ยูนุ' },
  { id: 't-14', name: 'นางสาวรอยดา อับดุลลาเต๊ะ', homeroomClassroomId: 'p6_1', homeroomClassName: 'ป.6/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 6/1' },
  { id: 't-15', name: 'นางสาวซาวาด๊ะ แยนา', homeroomClassroomId: 'm2_1', homeroomClassName: 'ม.2/1', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 2/1' },
  { id: 't-16', name: 'นากีบะห์ ปียา' },
  { id: 't-17', name: 'นางสาวอาวาตีฟ เจะอาแว', homeroomClassroomId: 'p6_2', homeroomClassName: 'ป.6/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 6/2' },
  { id: 't-18', name: 'นางสาวนูรมา ดอเลาะ', homeroomClassroomId: 'p3_1', homeroomClassName: 'ป.3/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 3/1' },
  { id: 't-19', name: 'นารีมะห์ สาและ' },
  { id: 't-20', name: 'ฟาดีละห์ นิสะนิ' },
  { id: 't-21', name: 'นูรีซา บือซา' },
  { id: 't-22', name: 'มูหัมมัดซากี ตาเฮร์' },
  { id: 't-23', name: 'นางซียานุง อาลี', homeroomClassroomId: 'm2_2', homeroomClassName: 'ม.2/2', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 2/2' },
  { id: 't-24', name: 'สารีปะ มามะ' },
  { id: 't-25', name: 'นูรีซา อาแว' },
  { id: 't-26', name: 'อัซรีนา ดือราแม' },
  { id: 't-27', name: 'นางรูฮายา ยะเอ๊ะ', homeroomClassroomId: 'p1_1', homeroomClassName: 'ป.1/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 1/1' },
  { id: 't-28', name: 'ลาตีฟะห์ ลาเตะ' },
  { id: 't-29', name: 'นางสาวนูรฟาตีฮะห์ ยาโฮะ', homeroomClassroomId: 'p1_2', homeroomClassName: 'ป.1/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 1/2' },
  { id: 't-30', name: 'มารีแย ปูแล' },
  { id: 't-31', name: 'นางนูไฮนี เจ๊ะมะสาแล', homeroomClassroomId: 'p2_2', homeroomClassName: 'ป.2/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 2/2' },
  { id: 't-32', name: 'นางสาวซากีนะ อาลีเยาะ', homeroomClassroomId: 'p2_1', homeroomClassName: 'ป.2/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 2/1' },
  { id: 't-33', name: 'สุไรนี สามะ' },
  { id: 't-34', name: 'อัฮหมัดฟารูก เมาสู' },
  { id: 't-36', name: 'นูรุนนูฮา มะเยะ' },
  { id: 't-37', name: 'นูรเรีย มะหนิ' },
  { id: 't-38', name: 'ซาบือรี เถาะ' },
  { id: 't-39', name: 'นางสาวนูรุลซัลวา กาเราะ', homeroomClassroomId: 'p5_2', homeroomClassName: 'ป.5/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 5/2' },
  { id: 't-40', name: 'นางสาวโสรายา มะแซ', homeroomClassroomId: 'p4_1', homeroomClassName: 'ป.4/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 4/1' },
  { id: 't-41', name: 'นายมัรวาน ดอเลาะ', homeroomClassroomId: 'p3_2', homeroomClassName: 'ป.3/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 3/2' },
  { id: 't-42', name: 'มาหามะอามิน เจ๊ะเห็ง' },
  { id: 't-43', name: 'นูรีซัน เตาะสาตู' },
];

// DEFAULT_STUDENTS (587 students) is imported from ./src/data/studentsData


// Initial state
function getInitialData() {
  return {
    adminEmail: 'lukmarn.doloh@bangmaruad.ac.th',
    adminName: 'นายลุกมาน ดอเลาะ',
    config: DEFAULT_CONFIG,
    logs: [], // Empty by default
    deletedLogs: [],
    logsClearedAt: '',
    students: DEFAULT_STUDENTS,
    teachers: DEFAULT_TEACHERS,
    classrooms: DEFAULT_CLASSROOMS,
    studentRosterUpdatedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

let dbCache: any = null;

// Read database (cached in RAM after initial load)
function readDb() {
  if (dbCache) return dbCache;
  try {
    if (!fs.existsSync(DB_FILE)) {
      const initial = getInitialData();
      fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
      dbCache = initial;
      return dbCache;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    let dirty = false;

    if (!Array.isArray(parsed.logs)) {
      parsed.logs = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.deletedLogs)) {
      parsed.deletedLogs = [];
      dirty = true;
    } else {
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const pruned = parsed.deletedLogs.filter((d: any) => {
        if (!d || !d.id) return false;
        if (!d.sheetDeleted) return true;
        const ts = new Date(d.deletedAt || 0).getTime();
        return !Number.isFinite(ts) || ts >= cutoff;
      });
      if (pruned.length !== parsed.deletedLogs.length) {
        parsed.deletedLogs = pruned;
        dirty = true;
      }
    }
    if (!Array.isArray(parsed.students) || parsed.students.length < DEFAULT_STUDENTS.length) {
      parsed.students = DEFAULT_STUDENTS;
      parsed.studentRosterUpdatedAt = new Date().toISOString();
      dirty = true;
    } else {
      const cleanedStudents = deduplicateStudents(parsed.students);
      if (cleanedStudents.length !== parsed.students.length) {
        parsed.students = cleanedStudents;
        dirty = true;
      }
    }
    if (!Array.isArray(parsed.teachers) || parsed.teachers.length < DEFAULT_TEACHERS.length) {
      parsed.teachers = DEFAULT_TEACHERS;
      dirty = true;
    } else {
      const cleanedTeachers = deduplicateTeachers(parsed.teachers);
      if (cleanedTeachers.length !== parsed.teachers.length) {
        parsed.teachers = cleanedTeachers;
        dirty = true;
      }
    }
    if (!Array.isArray(parsed.classrooms)) {
      parsed.classrooms = DEFAULT_CLASSROOMS;
      dirty = true;
    }
    if (!parsed.adminEmail) {
      parsed.adminEmail = 'lukmarn.doloh@bangmaruad.ac.th';
      dirty = true;
    }
    dbCache = parsed;
    if (dirty) {
      writeDb(parsed);
    }
    return dbCache;
  } catch (err) {
    console.error('Error reading db file:', err);
    dbCache = getInitialData();
    return dbCache;
  }
}

// Write database (updates RAM cache immediately and writes asynchronously to avoid blocking event loop)
function writeDb(data: any) {
  try {
    data.updatedAt = new Date().toISOString();
    dbCache = data;
    fs.promises.writeFile(DB_FILE, JSON.stringify(data, null, 2), 'utf-8').catch((err) => {
      console.error('Async db write error:', err);
    });
    return true;
  } catch (err) {
    console.error('Error writing db file:', err);
    return false;
  }
}

function sendCompressedJson(req: express.Request, res: express.Response, payload: any, etagValue?: string) {
  if (etagValue) {
    const etag = `"${etagValue}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
  }
  const jsonStr = JSON.stringify(payload);
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (acceptEncoding.includes('gzip') && jsonStr.length > 2048) {
    zlib.gzip(jsonStr, (err, compressed) => {
      if (err) {
        res.type('application/json').send(jsonStr);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.type('application/json').send(compressed);
    });
  } else {
    res.type('application/json').send(jsonStr);
  }
}

async function startServer() {
  const app = express();
  const portArgIndex = process.argv.indexOf('--port');
  const portFromArgs = portArgIndex !== -1 && process.argv[portArgIndex + 1] ? parseInt(process.argv[portArgIndex + 1], 10) : null;
  // In AI Studio Cloud Run, PORT=8080 is used by Nginx as the front proxy. The app MUST run on port 3000.
  const envPort = process.env.PORT && process.env.PORT !== '8080' ? parseInt(process.env.PORT, 10) : null;
  const PORT = portFromArgs || envPort || 3000;

  app.use(express.json({ limit: '25mb' }));

  // API: Get central app state (Config, Shared logs, and Students from admin)
  app.get('/api/app-data', (req, res) => {
    const data = readDb();
    sendCompressedJson(
      req,
      res,
      {
        success: true,
        adminEmail: data.adminEmail || 'lukmarn.doloh@bangmaruad.ac.th',
        adminName: data.adminName || 'นายลุกมาน ดอเลาะ',
        config: data.config,
        logs: data.logs,
        deletedLogs: Array.isArray(data.deletedLogs) ? data.deletedLogs : [],
        logsClearedAt: data.config?.logsClearedAt || data.logsClearedAt || '',
        students: data.students,
        teachers: data.teachers,
        classrooms: data.classrooms,
        studentRosterUpdatedAt: data.studentRosterUpdatedAt || data.updatedAt,
        updatedAt: data.updatedAt,
      },
      data.updatedAt
    );
  });

  // API: Dedicated endpoint for teachers to link/sync student roster from admin (lukmarn.doloh@bangmaruad.ac.th)
  app.get('/api/admin-students', (req, res) => {
    const data = readDb();
    const students = Array.isArray(data.students) ? data.students : [];

    // Group summary by classroom
    const roomCounts: Record<string, number> = {};
    students.forEach((s: any) => {
      roomCounts[s.classroomId] = (roomCounts[s.classroomId] || 0) + 1;
    });

    sendCompressedJson(
      req,
      res,
      {
        success: true,
        adminEmail: data.adminEmail || 'lukmarn.doloh@bangmaruad.ac.th',
        adminName: data.adminName || 'นายลุกมาน ดอเลาะ',
        totalStudents: students.length,
        classroomCounts: roomCounts,
        students,
        updatedAt: data.studentRosterUpdatedAt || data.updatedAt,
      },
      data.studentRosterUpdatedAt || data.updatedAt
    );
  });

  // API: Admin updates student roster (save to server so all teachers have access)
  app.post('/api/students', (req, res) => {
    const { students, updatedBy } = req.body;
    if (!Array.isArray(students)) {
      return res.status(400).json({ success: false, message: 'Invalid students payload: expected array' });
    }

    const data = readDb();
    data.students = deduplicateStudents(students);
    data.studentRosterUpdatedAt = new Date().toISOString();
    data.lastStudentUpdatedBy = updatedBy || 'lukmarn.doloh@bangmaruad.ac.th';

    writeDb(data);
    res.json({
      success: true,
      message: 'Student roster updated successfully',
      count: data.students.length,
      updatedAt: data.studentRosterUpdatedAt,
      adminEmail: 'lukmarn.doloh@bangmaruad.ac.th',
    });
  });

  // API: Update teachers roster
  app.post('/api/teachers', (req, res) => {
    const { teachers } = req.body;
    if (!Array.isArray(teachers)) {
      return res.status(400).json({ success: false, message: 'Invalid teachers payload' });
    }

    const data = readDb();
    data.teachers = deduplicateTeachers(teachers);
    writeDb(data);
    res.json({ success: true, count: data.teachers.length });
  });

  // API: Save or append new Teaching Log
  app.post('/api/logs', (req, res) => {
    const incoming = req.body;
    if (!incoming || !incoming.id) {
      return res.status(400).json({ success: false, message: 'Invalid log payload' });
    }

    const { isDeleted: _d, deletedAt: _da, sheetDeletePending: _sp, ...cleanIncoming } = incoming;
    const newLog = {
      ...cleanIncoming,
      updatedAt: incoming.updatedAt || new Date().toISOString(),
    };

    const data = readDb();
    data.deletedLogs = (data.deletedLogs || []).filter((t: any) => t.id !== newLog.id);
    const existingIndex = data.logs.findIndex((l: any) => l.id === newLog.id);
    if (existingIndex >= 0) {
      data.logs[existingIndex] = newLog;
    } else {
      data.logs.unshift(newLog);
    }

    writeDb(data);
    res.json({ success: true, log: newLog, totalLogs: data.logs.length });
  });

  // API: Update or upsert existing Teaching Log
  app.put('/api/logs/:id', (req, res) => {
    const { id } = req.params;
    const { isDeleted: _d, deletedAt: _da, sheetDeletePending: _sp, ...partial } = req.body || {};
    const data = readDb();
    data.deletedLogs = (data.deletedLogs || []).filter((t: any) => t.id !== id);
    const index = data.logs.findIndex((l: any) => l.id === id);
    const updatedAt = partial.updatedAt || new Date().toISOString();

    if (index >= 0) {
      data.logs[index] = {
        ...data.logs[index],
        ...partial,
        id,
        updatedAt,
      };
      writeDb(data);
      res.json({ success: true, log: data.logs[index] });
    } else {
      const upsertedLog = {
        ...partial,
        id,
        updatedAt,
      };
      data.logs.unshift(upsertedLog);
      writeDb(data);
      res.json({ success: true, log: upsertedLog, upserted: true });
    }
  });

  // API: Delete Log (records deletion tombstone for Google Sheet & cross-client sync)
  app.delete('/api/logs/:id', (req, res) => {
    const { id } = req.params;
    const sheetDeleted = req.query.sheetDeleted === 'true';
    const data = readDb();
    data.logs = data.logs.filter((l: any) => l.id !== id);
    if (!Array.isArray(data.deletedLogs)) {
      data.deletedLogs = [];
    }
    const nowIso = new Date().toISOString();
    const existingIdx = data.deletedLogs.findIndex((t: any) => t.id === id);
    if (existingIdx >= 0) {
      data.deletedLogs[existingIdx] = {
        id,
        deletedAt: nowIso,
        sheetDeleted: sheetDeleted || Boolean(data.deletedLogs[existingIdx].sheetDeleted),
      };
    } else {
      data.deletedLogs.push({ id, deletedAt: nowIso, sheetDeleted });
    }
    writeDb(data);
    res.json({ success: true, message: 'Deleted successfully', deletedAt: nowIso });
  });

  // API: Acknowledge that deleted logs have also been deleted from Google Sheet
  app.post('/api/deleted-logs/ack', (req, res) => {
    const { ids } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.json({ success: true, updated: 0 });
    }
    const idSet = new Set(ids.map((x: any) => String(x)));
    const data = readDb();
    if (!Array.isArray(data.deletedLogs)) {
      data.deletedLogs = [];
    }
    let updated = 0;
    const nowIso = new Date().toISOString();
    data.deletedLogs = data.deletedLogs.map((t: any) => {
      if (idSet.has(t.id)) {
        updated++;
        return { ...t, sheetDeleted: true };
      }
      return t;
    });
    ids.forEach((rawId: any) => {
      const id = String(rawId);
      if (!data.deletedLogs.some((t: any) => t.id === id)) {
        data.deletedLogs.push({ id, deletedAt: nowIso, sheetDeleted: true });
        updated++;
      }
    });
    writeDb(data);
    res.json({ success: true, updated });
  });

  // API: Update central school Config
  app.post('/api/config', (req, res) => {
    const newConfig = req.body;
    if (!newConfig) {
      return res.status(400).json({ success: false, message: 'Invalid config payload' });
    }

    const data = readDb();
    data.config = { ...data.config, ...newConfig };
    writeDb(data);
    res.json({ success: true, config: data.config });
  });

  // API: Clear all logs
  app.post('/api/clear-logs', (req, res) => {
    const data = readDb();
    const clearedAt = new Date().toISOString();
    data.logs = [];
    data.deletedLogs = [];
    data.logsClearedAt = clearedAt;
    data.config = { ...(data.config || {}), logsClearedAt: clearedAt };
    writeDb(data);
    res.json({ success: true, message: 'All logs cleared', logsClearedAt: clearedAt });
  });

  // API: Reset all mock data
  app.post('/api/reset-data', (req, res) => {
    const data = readDb();
    data.logs = [];
    data.students = [];
    data.teachers = [
      {
        id: 't-admin',
        name: 'นายลุกมาน ดอเลาะ',
        email: 'lukmarn.doloh@bangmaruad.ac.th',
        roleTitle: 'รองผู้อำนวยการโรงเรียนบ้านบางมะรวด',
      },
    ];
    data.updatedAt = new Date().toISOString();
    writeDb(data);
    res.json({ success: true, message: 'All mock data reset successfully' });
  });

  // Vite middleware mode in development
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
