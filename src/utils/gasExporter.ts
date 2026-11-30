import { AppConfig, Classroom, Period, Student, Teacher } from '../types';
import { deduplicateStudents, deduplicateTeachers } from '../data/initialData';

export interface GasExportPayload {
  config: AppConfig;
  periods: Period[];
  subjects: string[];
  classrooms: Classroom[];
  teachers: Teacher[];
  students: Student[];
  schoolLogoDataUrl?: string;
  signatureDataUrl?: string;
}

function safeJsonForScriptTag(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export async function urlToDataUrl(url: string): Promise<string> {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  try {
    const res = await fetch(url);
    if (!res.ok) return '';
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates Google Apps Script backend file (code.gs)
 * Ready to paste directly into script.google.com alongside index.html
 */
export function generateGasCodeGs(payload: GasExportPayload): string {
  const cleanTeachers = deduplicateTeachers(payload.teachers);
  const cleanStudents = deduplicateStudents(payload.students);

  // Compact tuple format for fast GAS parsing: [id, code, name, classroomId]
  const compactStudents = cleanStudents.map((s) => [s.id, s.code, s.name, s.classroomId]);

  const cleanConfig = {
    schoolName: payload.config.schoolName || 'โรงเรียนบ้านบางมะรวด',
    subDistrict: payload.config.subDistrict || 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษาปัตตานี เขต 1',
    developerName: payload.config.developerName || 'นายลุกมาน ดอเลาะ',
    spreadsheetId: payload.config.spreadsheetId || '',
    spreadsheetUrl: payload.config.spreadsheetUrl || '',
    sheetName: payload.config.sheetName || 'บันทึกการสอน',
    adminPin: payload.config.adminPin || '1234',
    currentSemester: payload.config.currentSemester || 'ภาคเรียนที่ 2',
    academicYear: payload.config.academicYear || '2569',
    allowedDomain: payload.config.allowedDomain || 'bangmaruad.ac.th',
    approverName: payload.config.approverName || 'นายลุกมาน ดอเลาะ',
    approverPosition: payload.config.approverPosition || 'รองผู้อำนวยการโรงเรียนบ้านบางมะรวด',
  };

  return `/**
 * ============================================================================
 * ระบบบันทึกการสอนของคุณครู — ${cleanConfig.schoolName}
 * Google Apps Script (code.gs) สำหรับ deploy บน script.google.com
 * วิธีติดตั้ง:
 *   1. เปิด https://script.google.com และสร้างโปรเจกต์ใหม่
 *   2. วางโค้ดไฟล์นี้ทั้งหมดลงใน Code.gs
 *   3. กด "+" เพิ่มไฟล์ HTML ชื่อ index (จะได้ index.html) แล้ววางไฟล์ index.html
 *   4. กด Deploy -> New deployment -> Web app -> Deploy เพื่อรับลิงก์ใช้งาน
 * ============================================================================
 */

var ADMIN_EMAIL = 'lukmarn.doloh@bangmaruad.ac.th';
var TEST_HOMEROOM_EMAILS = ['deputy.lukmarn@bangmaruad.ac.th'];
var ALLOWED_DOMAIN = ${JSON.stringify(cleanConfig.allowedDomain)};

var LOGS_SHEET_NAME = ${JSON.stringify(cleanConfig.sheetName || 'บันทึกการสอน')};
var MEDIA_SHEET_NAME = 'คลังหลักฐานภาพ';
var STUDENTS_SHEET_NAME = 'ข้อมูลนักเรียน';
var TEACHERS_SHEET_NAME = 'ข้อมูลครูผู้สอน';
var CONFIG_SHEET_NAME = 'ตั้งค่าระบบ';

var SHEET_HEADERS = [
  'วันที่สอน (Date)',
  'เวลาบันทึก (Recorded Time)',
  'คาบที่ (Period)',
  'ช่วงเวลาคาบ (Time Slot)',
  'ประเภทการสอน (Teaching Type)',
  'วิชาที่สอน (Subject)',
  'ห้องเรียน/ชั้น (Classroom)',
  'ครูผู้สอน (Teacher Name)',
  'อีเมลครูผู้สอน (Teacher Email)',
  'นักเรียนทั้งหมด (Total)',
  'มาเรียน (Present)',
  'ขาดเรียน (Absent)',
  'รายชื่อนักเรียนที่ขาดเรียน (Absent Student Names)',
  'หัวข้อเรื่องที่สอน (Topic)',
  'รูปถ่ายบรรยากาศ (Photo Status)',
  'ลายเซ็นครู (Signature Status)',
  'รหัสบันทึก (Log ID)',
  'ข้อมูลอ้างอิง (Meta JSON)',
  'เวลาแก้ไขล่าสุด (updatedAt)'
];

var DEFAULT_CONFIG = ${JSON.stringify(cleanConfig, null, 2)};

var DEFAULT_PERIODS = ${JSON.stringify(payload.periods)};

var DEFAULT_SUBJECTS = ${JSON.stringify(payload.subjects)};

var DEFAULT_CLASSROOMS = ${JSON.stringify(payload.classrooms)};

var DEFAULT_TEACHERS = ${JSON.stringify(cleanTeachers)};

// รูปแบบย่อ: [id, code, name, classroomId]
var COMPACT_DEFAULT_STUDENTS = ${JSON.stringify(compactStudents)};

function expandDefaultStudents_() {
  return COMPACT_DEFAULT_STUDENTS.map(function(row) {
    return { id: row[0], code: row[1], name: row[2], classroomId: row[3] };
  });
}

/**
 * Web App Entry Point
 */
function doGet(e) {
  var cfg = getConfigMap_();
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('ระบบบันทึกการสอน - ' + (cfg.schoolName || DEFAULT_CONFIG.schoolName))
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1');
}

/**
 * Resolve and auto-initialize Google Spreadsheet storage
 */
function getOrCreateSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var savedId = props.getProperty('SPREADSHEET_ID') || DEFAULT_CONFIG.spreadsheetId || '';

  if (savedId) {
    try {
      var ssById = SpreadsheetApp.openById(savedId);
      ensureSheetsInitialized_(ssById);
      return ssById;
    } catch (err) {
      Logger.log('Cannot open saved spreadsheet ID: ' + err);
    }
  }

  try {
    var activeSs = SpreadsheetApp.getActiveSpreadsheet();
    if (activeSs) {
      props.setProperty('SPREADSHEET_ID', activeSs.getId());
      ensureSheetsInitialized_(activeSs);
      return activeSs;
    }
  } catch (err2) {
    // Standalone script
  }

  var title = 'บันทึกการสอนคุณครู - ' + DEFAULT_CONFIG.schoolName;
  var newSs = SpreadsheetApp.create(title);
  props.setProperty('SPREADSHEET_ID', newSs.getId());
  ensureSheetsInitialized_(newSs);
  return newSs;
}

function ensureSheetsInitialized_(ss) {
  // 1. Teaching logs sheet
  var logsSheet = ss.getSheetByName(LOGS_SHEET_NAME);
  if (!logsSheet) {
    var firstSheet = ss.getSheets()[0];
    if (firstSheet && firstSheet.getLastRow() <= 1 && firstSheet.getName() === 'Sheet1') {
      logsSheet = firstSheet;
      logsSheet.setName(LOGS_SHEET_NAME);
    } else {
      logsSheet = ss.insertSheet(LOGS_SHEET_NAME);
    }
  }
  if (logsSheet.getLastRow() === 0) {
    logsSheet.appendRow(SHEET_HEADERS);
    logsSheet.setFrozenRows(1);
    logsSheet.getRange(1, 1, 1, SHEET_HEADERS.length).setFontWeight('bold').setBackground('#e2e8f0');
  }

  // 2. Media storage sheet (splits long base64 strings so no cell ever exceeds 50,000 chars)
  var mediaSheet = ss.getSheetByName(MEDIA_SHEET_NAME);
  if (!mediaSheet) {
    mediaSheet = ss.insertSheet(MEDIA_SHEET_NAME);
    mediaSheet.appendRow(['Log ID', 'Photo Part 1', 'Photo Part 2', 'Photo Part 3', 'Photo Part 4', 'Signature DataUrl']);
    mediaSheet.setFrozenRows(1);
    try { mediaSheet.hideSheet(); } catch (e) {}
  }

  // 3. Students sheet
  var studentsSheet = ss.getSheetByName(STUDENTS_SHEET_NAME);
  if (!studentsSheet) {
    studentsSheet = ss.insertSheet(STUDENTS_SHEET_NAME);
    studentsSheet.appendRow(['ID', 'เลขที่', 'ชื่อ-นามสกุล', 'รหัสห้องเรียน']);
    studentsSheet.setFrozenRows(1);
    var initStudents = expandDefaultStudents_();
    if (initStudents.length > 0) {
      var sRows = initStudents.map(function(s) {
        return [s.id, s.code, s.name, s.classroomId];
      });
      studentsSheet.getRange(2, 1, sRows.length, 4).setValues(sRows);
    }
  }

  // 4. Teachers sheet
  var teachersSheet = ss.getSheetByName(TEACHERS_SHEET_NAME);
  if (!teachersSheet) {
    teachersSheet = ss.insertSheet(TEACHERS_SHEET_NAME);
    teachersSheet.appendRow(['ID', 'ชื่อ-นามสกุล', 'อีเมล', 'รหัสห้องประจำชั้น', 'ชื่อห้องประจำชั้น', 'ตำแหน่ง']);
    teachersSheet.setFrozenRows(1);
    if (DEFAULT_TEACHERS.length > 0) {
      var tRows = DEFAULT_TEACHERS.map(function(t) {
        return [
          t.id || '',
          t.name || '',
          t.email || '',
          t.homeroomClassroomId || '',
          t.homeroomClassName || '',
          t.roleTitle || ''
        ];
      });
      teachersSheet.getRange(2, 1, tRows.length, 6).setValues(tRows);
    }
  }

  // 5. Config sheet
  var configSheet = ss.getSheetByName(CONFIG_SHEET_NAME);
  if (!configSheet) {
    configSheet = ss.insertSheet(CONFIG_SHEET_NAME);
    configSheet.appendRow(['Key', 'Value']);
    configSheet.setFrozenRows(1);
    var cfgRows = Object.keys(DEFAULT_CONFIG).map(function(k) {
      return [k, String(DEFAULT_CONFIG[k] || '')];
    });
    configSheet.getRange(2, 1, cfgRows.length, 2).setValues(cfgRows);
  }
}

function getConfigMap_() {
  var cfg = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  try {
    var ss = getOrCreateSpreadsheet_();
    cfg.spreadsheetId = ss.getId();
    cfg.spreadsheetUrl = ss.getUrl();
    var sheet = ss.getSheetByName(CONFIG_SHEET_NAME);
    if (sheet && sheet.getLastRow() > 1) {
      var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
      values.forEach(function(row) {
        var key = String(row[0] || '').trim();
        var val = String(row[1] || '');
        if (key && val) cfg[key] = val;
      });
    }
  } catch (err) {
    Logger.log('getConfigMap_ warning: ' + err);
  }
  return cfg;
}

function readTeachers_(ss) {
  var sheet = ss.getSheetByName(TEACHERS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() <= 1) return DEFAULT_TEACHERS;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getValues();
  var list = [];
  rows.forEach(function(r) {
    var name = String(r[1] || '').trim();
    if (!name) return;
    list.push({
      id: String(r[0] || ''),
      name: name,
      email: String(r[2] || '').trim() || undefined,
      homeroomClassroomId: String(r[3] || '').trim() || undefined,
      homeroomClassName: String(r[4] || '').trim() || undefined,
      roleTitle: String(r[5] || '').trim() || undefined
    });
  });
  return list.length > 0 ? list : DEFAULT_TEACHERS;
}

function readStudents_(ss) {
  var sheet = ss.getSheetByName(STUDENTS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() <= 1) return expandDefaultStudents_();
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
  var list = [];
  var seen = {};
  rows.forEach(function(r) {
    var id = String(r[0] || '').trim();
    var code = String(r[1] || '').trim();
    var name = String(r[2] || '').trim().replace(/\\s+/g, ' ');
    var classroomId = String(r[3] || '').trim();
    if (!name || !classroomId) return;
    var baseName = name.replace(/^(เด็กชาย|เด็กหญิง|ด\\.ช\\.|ด\\.ญ\\.|นาย|นางสาว|นาง)\\s*/g, '').trim().toLowerCase();
    var key = classroomId + '::' + baseName;
    if (seen[key]) return;
    seen[key] = true;
    list.push({ id: id, code: code, name: name, classroomId: classroomId });
  });
  return list;
}

function readMediaMap_(ss) {
  var map = {};
  var mediaSheet = ss.getSheetByName(MEDIA_SHEET_NAME);
  if (!mediaSheet || mediaSheet.getLastRow() <= 1) return map;
  var rows = mediaSheet.getRange(2, 1, mediaSheet.getLastRow() - 1, 6).getValues();
  rows.forEach(function(r) {
    var logId = String(r[0] || '').trim();
    if (!logId) return;
    var photoUrl = String(r[1] || '') + String(r[2] || '') + String(r[3] || '') + String(r[4] || '');
    var signatureUrl = String(r[5] || '');
    map[logId] = { photoUrl: photoUrl, signatureUrl: signatureUrl };
  });
  return map;
}

function upsertMedia_(ss, logId, photoUrl, signatureUrl) {
  var mediaSheet = ss.getSheetByName(MEDIA_SHEET_NAME);
  if (!mediaSheet) return;

  var chunkSize = 40000;
  var p = String(photoUrl || '');
  var rowValues = [
    logId,
    p.slice(0, chunkSize),
    p.slice(chunkSize, chunkSize * 2),
    p.slice(chunkSize * 2, chunkSize * 3),
    p.slice(chunkSize * 3, chunkSize * 4),
    String(signatureUrl || '').slice(0, 45000)
  ];

  var lastRow = mediaSheet.getLastRow();
  if (lastRow > 1) {
    var ids = mediaSheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0] || '').trim() === logId) {
        mediaSheet.getRange(i + 2, 1, 1, 6).setValues([rowValues]);
        return;
      }
    }
  }
  mediaSheet.appendRow(rowValues);
}

function deleteMedia_(ss, logId) {
  var mediaSheet = ss.getSheetByName(MEDIA_SHEET_NAME);
  if (!mediaSheet || mediaSheet.getLastRow() <= 1) return;
  var ids = mediaSheet.getRange(2, 1, mediaSheet.getLastRow() - 1, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0] || '').trim() === logId) {
      mediaSheet.deleteRow(i + 2);
    }
  }
}

function readLogs_(ss) {
  var logsSheet = ss.getSheetByName(LOGS_SHEET_NAME);
  if (!logsSheet || logsSheet.getLastRow() <= 1) return [];

  var mediaMap = readMediaMap_(ss);
  var numCols = Math.max(19, logsSheet.getLastColumn());
  var rows = logsSheet.getRange(2, 1, logsSheet.getLastRow() - 1, numCols).getValues();
  var list = [];

  rows.forEach(function(r, idx) {
    var dateVal = r[0];
    var dateStr = '';
    if (dateVal instanceof Date) {
      dateStr = Utilities.formatDate(dateVal, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    } else {
      dateStr = String(dateVal || '').trim();
    }
    var logId = String(r[16] || '').trim();
    if (!dateStr && !logId) return;

    var meta = {};
    try {
      if (r[17]) meta = JSON.parse(String(r[17]));
    } catch (e) {}

    var media = mediaMap[logId] || { photoUrl: '', signatureUrl: '' };
    var absentStr = String(r[12] || '');
    var absentNamesFromCol =
      absentStr && absentStr !== '- ไม่มี -'
        ? absentStr.split(/,\\s*/).map(function(s) { return s.trim(); }).filter(Boolean)
        : [];

    var typeCell = String(r[4] || '');
    var isSub = meta.teachingType === 'substitute' || typeCell.indexOf('สอนแทน') !== -1;
    var classroomName = String(r[6] || '');
    var classroomId = meta.classroomId || '';
    if (!classroomId && classroomName) {
      for (var c = 0; c < DEFAULT_CLASSROOMS.length; c++) {
        if (DEFAULT_CLASSROOMS[c].name === classroomName) {
          classroomId = DEFAULT_CLASSROOMS[c].id;
          break;
        }
      }
    }

    var periodName = String(r[2] || '');
    var periodId = Number(meta.periodId || 0);
    if (!periodId) {
      var m = periodName.match(/(\\d+)/);
      periodId = m ? Number(m[1]) : 1;
    }

    list.push({
      id: logId || ('ROW-' + (idx + 2)),
      createdAt: meta.createdAt || new Date().toISOString(),
      updatedAt: String(r[18] || meta.updatedAt || meta.createdAt || ''),
      date: dateStr,
      time: String(r[1] || '08:00'),
      periodId: periodId,
      periodName: periodName || ('คาบที่ ' + periodId),
      periodTime: String(r[3] || ''),
      teachingType: isSub ? 'substitute' : 'normal',
      substituteForTeacherName: meta.substituteForTeacherName || undefined,
      subject: String(r[5] || ''),
      classroomId: classroomId,
      classroomName: classroomName,
      teacherName: String(r[7] || ''),
      teacherEmail: String(r[8] || ''),
      totalStudents: Number(r[9] || 0),
      presentStudents: Number(r[10] || 0),
      absentStudentIds: Array.isArray(meta.absentStudentIds) ? meta.absentStudentIds : [],
      absentStudentNames: Array.isArray(meta.absentStudentNames) ? meta.absentStudentNames : absentNamesFromCol,
      topic: String(r[13] || ''),
      photoUrl: media.photoUrl || '',
      signatureUrl: media.signatureUrl || '',
      syncedToGoogleSheets: true
    });
  });

  list.sort(function(a, b) {
    var tA = new Date(a.date + 'T' + (a.time || '00:00')).getTime() || 0;
    var tB = new Date(b.date + 'T' + (b.time || '00:00')).getTime() || 0;
    if (tB !== tA) return tB - tA;
    var uA = new Date(a.updatedAt || a.createdAt || 0).getTime() || 0;
    var uB = new Date(b.updatedAt || b.createdAt || 0).getTime() || 0;
    return uB - uA;
  });

  return list;
}

/**
 * API: Load initial state for index.html
 */
function getInitialAppData() {
  var ss = getOrCreateSpreadsheet_();
  var cfg = getConfigMap_();
  var teachers = readTeachers_(ss);
  var students = readStudents_(ss);
  var logs = readLogs_(ss);

  var userEmail = '';
  try {
    userEmail = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();
  } catch (e) {}

  return {
    success: true,
    userEmail: userEmail,
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    config: cfg,
    periods: DEFAULT_PERIODS,
    subjects: DEFAULT_SUBJECTS,
    classrooms: DEFAULT_CLASSROOMS,
    teachers: teachers,
    students: students,
    logs: logs
  };
}

/**
 * API: Lightweight refresh of teaching logs
 */
function getTeachingLogsOnly() {
  var ss = getOrCreateSpreadsheet_();
  return {
    success: true,
    logs: readLogs_(ss),
    spreadsheetUrl: ss.getUrl()
  };
}

/**
 * API: Save or Update Teaching Log directly into Google Sheets (upsert by Log ID)
 */
function saveTeachingLog(log) {
  if (!log || !log.id) {
    throw new Error('ข้อมูลบันทึกการสอนไม่ถูกต้อง');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getOrCreateSpreadsheet_();
    var logsSheet = ss.getSheetByName(LOGS_SHEET_NAME);
    var nowIso = new Date().toISOString();
    var updatedAt = log.updatedAt || nowIso;

    // 1. Store media safely in hidden chunked media sheet
    upsertMedia_(ss, log.id, log.photoUrl || '', log.signatureUrl || '');

    // 2. Build Sheet row A..S (light JSON meta without bulky base64)
    var metaObj = {
      createdAt: log.createdAt || nowIso,
      updatedAt: updatedAt,
      periodId: log.periodId,
      teachingType: log.teachingType || 'normal',
      substituteForTeacherName: log.substituteForTeacherName || '',
      classroomId: log.classroomId || '',
      absentStudentIds: log.absentStudentIds || [],
      absentStudentNames: log.absentStudentNames || []
    };

    var absentListStr = (log.absentStudentNames && log.absentStudentNames.length > 0)
      ? log.absentStudentNames.join(', ')
      : '- ไม่มี -';
    var hasPhotoStr = log.photoUrl ? 'มีภาพถ่ายบรรยากาศ' : 'ไม่มีภาพ';
    var hasSignatureStr = log.signatureUrl ? 'มีลายเซ็นดิจิทัล' : 'ไม่มีลายเซ็น';
    var teachingTypeStr = log.teachingType === 'substitute'
      ? ('สอนแทน ' + (log.substituteForTeacherName ? '(แทน ' + log.substituteForTeacherName + ')' : ''))
      : 'สอนปกติ';

    var rowValues = [
      log.date || '',
      log.time || '',
      log.periodName || ('คาบที่ ' + log.periodId),
      log.periodTime || '',
      teachingTypeStr,
      log.subject || '',
      log.classroomName || '',
      log.teacherName || '',
      log.teacherEmail || '-',
      Number(log.totalStudents || 0),
      Number(log.presentStudents || 0),
      Number((log.absentStudentIds || []).length),
      absentListStr,
      log.topic || '-',
      hasPhotoStr,
      hasSignatureStr,
      log.id,
      JSON.stringify(metaObj),
      updatedAt
    ];

    var lastRow = logsSheet.getLastRow();
    var matchedRows = [];
    if (lastRow > 1) {
      var idValues = logsSheet.getRange(2, 17, lastRow - 1, 1).getValues();
      for (var i = 0; i < idValues.length; i++) {
        if (String(idValues[i][0] || '').trim() === String(log.id || '').trim()) {
          matchedRows.push(i + 2);
        }
      }
    }

    if (matchedRows.length > 0) {
      logsSheet.getRange(matchedRows[0], 1, 1, rowValues.length).setValues([rowValues]);
      for (var d = matchedRows.length - 1; d >= 1; d--) {
        logsSheet.deleteRow(matchedRows[d]);
      }
    } else {
      logsSheet.appendRow(rowValues);
    }

    return {
      success: true,
      id: log.id,
      updatedAt: updatedAt,
      spreadsheetUrl: ss.getUrl()
    };
  } finally {
    lock.releaseLock();
  }
}

function updateTeachingLog(log) {
  log.updatedAt = new Date().toISOString();
  return saveTeachingLog(log);
}

function deleteTeachingLog(logId) {
  if (!logId) return { success: false };
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getOrCreateSpreadsheet_();
    var logsSheet = ss.getSheetByName(LOGS_SHEET_NAME);
    if (logsSheet && logsSheet.getLastRow() > 1) {
      var idValues = logsSheet.getRange(2, 17, logsSheet.getLastRow() - 1, 1).getValues();
      for (var i = idValues.length - 1; i >= 0; i--) {
        if (String(idValues[i][0] || '').trim() === logId) {
          logsSheet.deleteRow(i + 2);
        }
      }
    }
    deleteMedia_(ss, logId);
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function clearAllTeachingLogs() {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getOrCreateSpreadsheet_();
    var logsSheet = ss.getSheetByName(LOGS_SHEET_NAME);
    if (logsSheet && logsSheet.getLastRow() > 1) {
      logsSheet.getRange(2, 1, logsSheet.getLastRow() - 1, Math.max(19, logsSheet.getLastColumn())).clearContent();
    }
    var mediaSheet = ss.getSheetByName(MEDIA_SHEET_NAME);
    if (mediaSheet && mediaSheet.getLastRow() > 1) {
      mediaSheet.getRange(2, 1, mediaSheet.getLastRow() - 1, 6).clearContent();
    }
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function saveStudentsRoster(students) {
  if (!Array.isArray(students)) return { success: false };
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getOrCreateSpreadsheet_();
    var sheet = ss.getSheetByName(STUDENTS_SHEET_NAME);
    if (sheet.getLastRow() > 1) {
      sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).clearContent();
    }
    if (students.length > 0) {
      var rows = students.map(function(s) {
        return [s.id || '', s.code || '', s.name || '', s.classroomId || ''];
      });
      sheet.getRange(2, 1, rows.length, 4).setValues(rows);
    }
    return { success: true, count: students.length };
  } finally {
    lock.releaseLock();
  }
}

function saveTeachersRoster(teachers) {
  if (!Array.isArray(teachers)) return { success: false };
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getOrCreateSpreadsheet_();
    var sheet = ss.getSheetByName(TEACHERS_SHEET_NAME);
    if (sheet.getLastRow() > 1) {
      sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).clearContent();
    }
    if (teachers.length > 0) {
      var rows = teachers.map(function(t) {
        return [
          t.id || '',
          t.name || '',
          t.email || '',
          t.homeroomClassroomId || '',
          t.homeroomClassName || '',
          t.roleTitle || ''
        ];
      });
      sheet.getRange(2, 1, rows.length, 6).setValues(rows);
    }
    return { success: true, count: teachers.length };
  } finally {
    lock.releaseLock();
  }
}

function saveAppConfig(partialCfg) {
  if (!partialCfg) return { success: false };
  var ss = getOrCreateSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG_SHEET_NAME);
  var current = getConfigMap_();
  Object.keys(partialCfg).forEach(function(k) {
    current[k] = partialCfg[k];
  });
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).clearContent();
  }
  var keys = Object.keys(current);
  var rows = keys.map(function(k) {
    return [k, String(current[k] || '')];
  });
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, 2).setValues(rows);
  }
  return { success: true, config: current };
}

function connectCustomSpreadsheet(idOrUrl) {
  var raw = String(idOrUrl || '').trim();
  if (!raw) throw new Error('กรุณาระบุ Spreadsheet ID หรือ URL');
  var match = raw.match(/\\/d\\/([a-zA-Z0-9-_]+)/);
  var targetId = match ? match[1] : raw;
  var ss = SpreadsheetApp.openById(targetId);
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  ensureSheetsInitialized_(ss);
  return getInitialAppData();
}
`;
}

/**
 * Generates Google Apps Script frontend file (index.html)
 * Self-contained single-file web application wired to google.script.run + localStorage fallback.
 */
export function generateGasIndexHtml(payload: GasExportPayload): string {
  const cleanTeachers = deduplicateTeachers(payload.teachers);
  const cleanStudents = deduplicateStudents(payload.students);

  const compactStudents = cleanStudents.map((s) => [s.id, s.code, s.name, s.classroomId]);

  const cleanConfig = {
    schoolName: payload.config.schoolName || 'โรงเรียนบ้านบางมะรวด',
    subDistrict: payload.config.subDistrict || 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษาปัตตานี เขต 1',
    developerName: payload.config.developerName || 'นายลุกมาน ดอเลาะ',
    spreadsheetId: payload.config.spreadsheetId || '',
    spreadsheetUrl: payload.config.spreadsheetUrl || '',
    sheetName: payload.config.sheetName || 'บันทึกการสอน',
    adminPin: payload.config.adminPin || '1234',
    currentSemester: payload.config.currentSemester || 'ภาคเรียนที่ 2',
    academicYear: payload.config.academicYear || '2569',
    allowedDomain: payload.config.allowedDomain || 'bangmaruad.ac.th',
    approverName: payload.config.approverName || 'นายลุกมาน ดอเลาะ',
    approverPosition: payload.config.approverPosition || 'รองผู้อำนวยการโรงเรียนบ้านบางมะรวด',
  };

  const logoSrcJson = safeJsonForScriptTag(payload.schoolLogoDataUrl || '');
  const sigSrcJson = safeJsonForScriptTag(payload.signatureDataUrl || '');

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <title>ระบบบันทึกการสอนของคุณครู - ${cleanConfig.schoolName.replace(/</g, '&lt;')}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500;600;700&family=Sarabun:wght@300;400;500;600;700;800&display=swap" rel="stylesheet" />
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: 'Prompt', 'Sarabun', sans-serif; }
    .font-sarabun { font-family: 'Sarabun', 'Prompt', sans-serif; }
    @page { size: A4 landscape; margin: 6mm 8mm; }
    @media print {
      html, body { width: 297mm !important; height: auto !important; background: #ffffff !important; overflow: visible !important; }
      .no-print { display: none !important; }
      thead { display: table-header-group !important; }
      tr, .pdf-keep-together { break-inside: avoid !important; page-break-inside: avoid !important; }
      body * { visibility: hidden !important; }
      #a4-print-root, #a4-print-root * { visibility: visible !important; }
      #a4-print-root {
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        width: 100% !important;
        max-width: none !important;
        margin: 0 !important;
        padding: 0 !important;
        box-shadow: none !important;
        border: none !important;
      }
    }
  </style>
</head>
<body class="bg-slate-100/80 text-slate-900 min-h-screen antialiased">
  <div id="app"></div>

  <script>
    // =========================================================================
    // Embedded School Master Data
    // =========================================================================
    const ADMIN_EMAIL = 'lukmarn.doloh@bangmaruad.ac.th';
    const UNASSIGNED_HOMEROOM_TEST_EMAILS = new Set(['deputy.lukmarn@bangmaruad.ac.th']);
    const DEFAULT_CONFIG = ${safeJsonForScriptTag(cleanConfig)};
    const DEFAULT_PERIODS = ${safeJsonForScriptTag(payload.periods)};
    const DEFAULT_SUBJECTS = ${safeJsonForScriptTag(payload.subjects)};
    const DEFAULT_CLASSROOMS = ${safeJsonForScriptTag(payload.classrooms)};
    const DEFAULT_TEACHERS = ${safeJsonForScriptTag(cleanTeachers)};
    const COMPACT_STUDENTS = ${safeJsonForScriptTag(compactStudents)};
    const SCHOOL_LOGO_SRC = ${logoSrcJson};
    const APPROVER_SIG_SRC = ${sigSrcJson};

    const LS_KEYS = {
      LOGS: 'gas_teacher_logs_v2',
      STUDENTS: 'gas_teacher_students_v2',
      TEACHERS: 'gas_teacher_teachers_v2',
      CONFIG: 'gas_teacher_config_v2',
      USER_EMAIL: 'gas_teacher_email_v2',
      TEACHER_NAME: 'gas_teacher_name_v2',
      CAMERA_AUTH: 'gas_app_camera_authorized_v1',
      AUTH_GRANTED: 'gas_app_auth_granted_v1'
    };

    const IS_GAS_ENV = typeof google !== 'undefined' && google.script && google.script.run;

    function gasCall(fnName, ...args) {
      return new Promise((resolve, reject) => {
        if (!IS_GAS_ENV) {
          reject(new Error('NOT_GAS'));
          return;
        }
        google.script.run
          .withSuccessHandler(resolve)
          .withFailureHandler(reject)[fnName](...args);
      });
    }

    function escapeHtml(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function todayYMD() {
      const d = new Date();
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    function nowHM() {
      const d = new Date();
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }

    function stripStudentPrefix(name) {
      return String(name || '').trim().replace(/^(เด็กชาย|เด็กหญิง|ด\\.ช\\.|ด\\.ญ\\.|นาย|นางสาว|นาง)\\s*/g, '').replace(/\\s+/g, ' ').trim();
    }

    function deduplicateStudents(list) {
      const map = new Map();
      (list || []).forEach((s) => {
        if (!s || !s.name || !s.classroomId) return;
        const base = stripStudentPrefix(s.name).toLowerCase();
        if (!base) return;
        const key = s.classroomId + '::' + base;
        if (!map.has(key)) map.set(key, s);
      });
      return Array.from(map.values());
    }

    function sortStudents(list, sortBy) {
      return [...(list || [])].sort((a, b) => {
        if (sortBy === 'name') {
          const cmp = stripStudentPrefix(a.name).localeCompare(stripStudentPrefix(b.name), 'th');
          if (cmp !== 0) return cmp;
        }
        const nA = parseInt(String(a.code || '').replace(/\\D/g, ''), 10);
        const nB = parseInt(String(b.code || '').replace(/\\D/g, ''), 10);
        if (!isNaN(nA) && !isNaN(nB) && nA !== nB) return nA - nB;
        return String(a.code || '').localeCompare(String(b.code || ''), 'th');
      });
    }

    function expandCompactStudents() {
      return deduplicateStudents(COMPACT_STUDENTS.map((r) => ({ id: r[0], code: r[1], name: r[2], classroomId: r[3] })));
    }

    function cleanThaiTeacher(name) {
      return String(name || '').replace(/^(นางสาว|นาง|นาย|ว่าที่ร้อยตรี|ดร\\.|ครู)/, '').trim().toLowerCase();
    }

    function sortTeachersHomeroomFirst(list) {
      const orderMap = new Map(DEFAULT_CLASSROOMS.map((c, idx) => [c.id, idx]));
      return [...(list || [])].sort((a, b) => {
        const aHr = Boolean(a && a.homeroomClassroomId);
        const bHr = Boolean(b && b.homeroomClassroomId);
        if (aHr !== bHr) return aHr ? -1 : 1;
        if (aHr && bHr) {
          const oa = orderMap.has(a.homeroomClassroomId) ? orderMap.get(a.homeroomClassroomId) : 999;
          const ob = orderMap.has(b.homeroomClassroomId) ? orderMap.get(b.homeroomClassroomId) : 999;
          if (oa !== ob) return oa - ob;
        }
        return 0;
      });
    }

    function buildTeacherOptgroupsHtml(selectedName) {
      const sorted = sortTeachersHomeroomFirst(state.teachers);
      const hr = sorted.filter((t) => Boolean(t.homeroomClassroomId));
      const gen = sorted.filter((t) => !t.homeroomClassroomId);
      let html = '';
      if (hr.length) {
        html += '<optgroup label="ครูประจำชั้น">' + hr.map((t) => '<option value="' + escapeHtml(t.name) + '" ' + (selectedName === t.name ? 'selected' : '') + '>' + escapeHtml(t.name) + (t.homeroomClassName ? ' (' + escapeHtml(t.homeroomClassName) + ')' : '') + '</option>').join('') + '</optgroup>';
      }
      if (gen.length) {
        html += '<optgroup label="ครูทั่วไป">' + gen.map((t) => '<option value="' + escapeHtml(t.name) + '" ' + (selectedName === t.name ? 'selected' : '') + '>' + escapeHtml(t.name) + '</option>').join('') + '</optgroup>';
      }
      return html;
    }

    async function preauthorizeCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      let permState = null;
      try {
        if (navigator.permissions && navigator.permissions.query) {
          const perm = await navigator.permissions.query({ name: 'camera' });
          if (perm) {
            permState = perm.state;
            if (perm.state === 'granted') {
              try { localStorage.setItem(LS_KEYS.CAMERA_AUTH, 'granted'); } catch (e) {}
              return;
            }
            if (perm.state === 'denied') {
              try { localStorage.setItem(LS_KEYS.CAMERA_AUTH, 'denied'); } catch (e) {}
              return;
            }
          }
        }
      } catch (e) {}
      try {
        const storedCam = localStorage.getItem(LS_KEYS.CAMERA_AUTH);
        if ((storedCam === 'granted' || storedCam === 'denied') && permState !== 'prompt') {
          return;
        }
      } catch (e) {}
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        stream.getTracks().forEach((tr) => tr.stop());
        try { localStorage.setItem(LS_KEYS.CAMERA_AUTH, 'granted'); } catch (e) {}
      } catch (err) {
        try {
          const name = (err && err.name) || '';
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
            localStorage.setItem(LS_KEYS.CAMERA_AUTH, 'denied');
          }
        } catch (e) {}
      }
    }

    function getRevMs(log) {
      const iso = log && (log.updatedAt || log.createdAt) || '';
      const ts = iso ? new Date(iso).getTime() : 0;
      return isNaN(ts) ? 0 : ts;
    }

    function mergeLogs(incoming, current) {
      const map = new Map();
      const upsert = (l) => {
        if (!l || !l.id) return;
        const ex = map.get(l.id);
        if (!ex || getRevMs(l) >= getRevMs(ex)) map.set(l.id, l);
      };
      (current || []).forEach(upsert);
      (incoming || []).forEach(upsert);
      return Array.from(map.values()).sort((a, b) => {
        const tA = new Date(a.date + 'T' + (a.time || '00:00')).getTime() || 0;
        const tB = new Date(b.date + 'T' + (b.time || '00:00')).getTime() || 0;
        if (tB !== tA) return tB - tA;
        return getRevMs(b) - getRevMs(a);
      });
    }

    // =========================================================================
    // Application Reactive Store
    // =========================================================================
    const state = {
      isBooting: IS_GAS_ENV,
      isSyncing: false,
      userEmail: localStorage.getItem(LS_KEYS.USER_EMAIL) || '',
      teacherName: localStorage.getItem(LS_KEYS.TEACHER_NAME) || 'นายลุกมาน ดอเลาะ',
      currentTab: 'form',
      config: (() => { try { return JSON.parse(localStorage.getItem(LS_KEYS.CONFIG)) || DEFAULT_CONFIG; } catch { return DEFAULT_CONFIG; } })(),
      periods: DEFAULT_PERIODS,
      subjects: DEFAULT_SUBJECTS,
      classrooms: DEFAULT_CLASSROOMS,
      teachers: (() => { try { return JSON.parse(localStorage.getItem(LS_KEYS.TEACHERS)) || DEFAULT_TEACHERS; } catch { return DEFAULT_TEACHERS; } })(),
      students: (() => { try { const p = JSON.parse(localStorage.getItem(LS_KEYS.STUDENTS)); return Array.isArray(p) && p.length ? deduplicateStudents(p) : expandCompactStudents(); } catch { return expandCompactStudents(); } })(),
      logs: (() => { try { return JSON.parse(localStorage.getItem(LS_KEYS.LOGS)) || []; } catch { return []; } })(),
      toast: null,
      // Form state
      form: {
        date: todayYMD(),
        time: nowHM(),
        periodId: 1,
        teachingType: 'normal',
        substituteFor: '',
        subject: DEFAULT_SUBJECTS[0] || 'ภาษาไทย',
        classroomId: 'p1_1',
        absentIds: [],
        studentSortBy: 'code',
        showRoster: true,
        topic: '',
        photoUrl: '',
        signatureUrl: '',
        isSubmitting: false
      },
      summaryModalLog: null,
      // History state
      hist: {
        search: '',
        typeFilter: 'all',
        adminScopeAll: false,
        detailLogId: null,
        editingLogId: null,
        editForm: null,
        deleteConfirmId: null
      },
      // Dashboard state
      dash: {
        calendarMode: 'daily',
        selectedDayDate: todayYMD(),
        selectedWeekDate: todayYMD(),
        selectedMonth: new Date().getMonth() + 1,
        selectedYear: new Date().getFullYear(),
        customStart: todayYMD(),
        customEnd: todayYMD(),
        subjectFilter: 'all',
        classroomFilter: 'all',
        search: '',
        detailLogId: null,
        a4Open: false,
        a4Mode: 'daily',
        a4Date: todayYMD(),
        a4ClassroomId: 'all'
      },
      // Settings state
      sett: {
        tab: 'students',
        classId: 'p1_1',
        studentSortBy: 'code',
        newStudentCode: '',
        newStudentName: '',
        customSheetInput: '',
        confirmClearOpen: false
      }
    };

    function persistLocal() {
      try {
        localStorage.setItem(LS_KEYS.LOGS, JSON.stringify(state.logs));
        localStorage.setItem(LS_KEYS.STUDENTS, JSON.stringify(state.students));
        localStorage.setItem(LS_KEYS.TEACHERS, JSON.stringify(state.teachers));
        localStorage.setItem(LS_KEYS.CONFIG, JSON.stringify(state.config));
        localStorage.setItem(LS_KEYS.USER_EMAIL, state.userEmail);
        localStorage.setItem(LS_KEYS.TEACHER_NAME, state.teacherName);
        if (state.userEmail) {
          localStorage.setItem(LS_KEYS.AUTH_GRANTED, 'true');
        } else {
          localStorage.removeItem(LS_KEYS.AUTH_GRANTED);
        }
      } catch (e) {}
    }

    function showToast(msg, type = 'success') {
      state.toast = { msg, type };
      render();
      setTimeout(() => {
        if (state.toast && state.toast.msg === msg) {
          state.toast = null;
          render();
        }
      }, 4000);
    }

    function getUserRole() {
      const email = (state.userEmail || '').toLowerCase().trim();
      const isAdmin = email === ADMIN_EMAIL;
      const isTesterUnassigned = UNASSIGNED_HOMEROOM_TEST_EMAILS.has(email);
      let homeroomClassroomId = undefined;

      if (!isTesterUnassigned) {
        const byEmail = state.teachers.find((t) => t.email && t.email.toLowerCase().trim() === email && t.homeroomClassroomId);
        if (byEmail) homeroomClassroomId = byEmail.homeroomClassroomId;
        else {
          const cleanCurr = cleanThaiTeacher(state.teacherName);
          if (cleanCurr) {
            const byT = state.teachers.find((t) => t.homeroomClassroomId && (cleanThaiTeacher(t.name).includes(cleanCurr) || cleanCurr.includes(cleanThaiTeacher(t.name))));
            if (byT) homeroomClassroomId = byT.homeroomClassroomId;
            else {
              const byC = state.classrooms.find((c) => c.homeroomTeacherName && (cleanThaiTeacher(c.homeroomTeacherName).includes(cleanCurr) || cleanCurr.includes(cleanThaiTeacher(c.homeroomTeacherName))));
              if (byC) homeroomClassroomId = byC.id;
            }
          }
        }
      }
      const isHomeroomTeacher = Boolean(homeroomClassroomId) || isTesterUnassigned;
      const isHomeroomOnly = !isAdmin && isHomeroomTeacher && Boolean(homeroomClassroomId);
      return { email, isAdmin, isTesterUnassigned, homeroomClassroomId, isHomeroomTeacher, isHomeroomOnly };
    }

    function resolveTeacherNameByEmail(email) {
      const clean = (email || '').toLowerCase().trim();
      const matched = state.teachers.find((t) => t.email && t.email.toLowerCase().trim() === clean);
      if (matched) return matched.name;
      if (clean.startsWith('lukmarn')) return 'นายลุกมาน ดอเลาะ';
      if (clean.startsWith('deputy')) return 'รองผู้อำนวยการ (ทดสอบครูประจำชั้น)';
      return clean ? clean.split('@')[0] : 'ครูผู้สอน';
    }

    // Boot from Google Apps Script backend
    async function bootFromGas() {
      preauthorizeCamera();
      if (!IS_GAS_ENV) {
        state.isBooting = false;
        render();
        return;
      }
      try {
        const data = await gasCall('getInitialAppData');
        if (data && data.success) {
          if (data.config) state.config = { ...state.config, ...data.config, spreadsheetId: data.spreadsheetId || data.config.spreadsheetId, spreadsheetUrl: data.spreadsheetUrl || data.config.spreadsheetUrl };
          if (Array.isArray(data.teachers) && data.teachers.length) state.teachers = sortTeachersHomeroomFirst(data.teachers);
          if (Array.isArray(data.students) && data.students.length) state.students = deduplicateStudents(data.students);
          if (Array.isArray(data.logs)) state.logs = data.logs;
          if (data.userEmail && data.userEmail.endsWith('@' + (state.config.allowedDomain || 'bangmaruad.ac.th'))) {
            state.userEmail = data.userEmail;
            state.teacherName = resolveTeacherNameByEmail(data.userEmail);
          }
          persistLocal();
        }
      } catch (err) {
        console.warn('GAS boot warning:', err);
      } finally {
        state.isBooting = false;
        render();
      }
    }

    async function refreshLogsFromGas() {
      if (!IS_GAS_ENV) {
        showToast('รีเฟรชข้อมูลเรียบร้อยแล้ว');
        return;
      }
      state.isSyncing = true;
      render();
      try {
        const res = await gasCall('getTeachingLogsOnly');
        if (res && Array.isArray(res.logs)) {
          state.logs = res.logs;
          if (res.spreadsheetUrl) state.config.spreadsheetUrl = res.spreadsheetUrl;
          persistLocal();
          showToast('อัพเดตข้อมูลบันทึกการสอนล่าสุดจาก Google Sheet เรียบร้อยแล้ว');
        }
      } catch (err) {
        showToast('ดึงข้อมูลไม่สำเร็จ: ' + (err.message || err), 'error');
      } finally {
        state.isSyncing = false;
        render();
      }
    }

    // =========================================================================
    // Filtering & Reporting Computations
    // =========================================================================
    function getWeekRange(dateStr) {
      const [y, m, d] = (dateStr || todayYMD()).split('-').map(Number);
      const anchor = new Date(y, m - 1, d);
      const day = anchor.getDay() || 7;
      const mon = new Date(anchor);
      mon.setDate(anchor.getDate() - day + 1);
      const fri = new Date(mon);
      fri.setDate(mon.getDate() + 4);
      const fmt = (dt) => dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
      const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
      const days = [];
      const dayNames = ['วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์'];
      for (let i = 0; i < 5; i++) {
        const dd = new Date(mon);
        dd.setDate(mon.getDate() + i);
        days.push({
          dateStr: fmt(dd),
          dayName: dayNames[i],
          shortDate: dd.getDate() + ' ' + months[dd.getMonth()] + ' ' + (dd.getFullYear() + 543)
        });
      }
      return {
        startDate: fmt(mon),
        endDate: fmt(fri),
        days,
        label: days[0].shortDate + ' - ' + days[4].shortDate
      };
    }

    function getFilteredDashboardLogs() {
      const role = getUserRole();
      const activeRoom = role.isHomeroomOnly ? role.homeroomClassroomId : state.dash.classroomFilter;
      const wr = getWeekRange(state.dash.selectedWeekDate);
      const q = (state.dash.search || '').trim().toLowerCase();

      return state.logs.filter((l) => {
        if (state.dash.calendarMode === 'daily' && l.date !== state.dash.selectedDayDate) return false;
        if (state.dash.calendarMode === 'weekly' && (l.date < wr.startDate || l.date > wr.endDate)) return false;
        if (state.dash.calendarMode === 'monthly') {
          const [ly, lm] = (l.date || '').split('-').map(Number);
          if (ly !== Number(state.dash.selectedYear) || lm !== Number(state.dash.selectedMonth)) return false;
        }
        if (state.dash.calendarMode === 'custom') {
          if (l.date < state.dash.customStart || l.date > state.dash.customEnd) return false;
        }
        if (state.dash.subjectFilter !== 'all' && l.subject !== state.dash.subjectFilter) return false;
        if (activeRoom && activeRoom !== 'all' && l.classroomId !== activeRoom) return false;
        if (q) {
          const hit = (l.teacherName || '').toLowerCase().includes(q)
            || (l.topic || '').toLowerCase().includes(q)
            || (l.subject || '').toLowerCase().includes(q)
            || (l.classroomName || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      });
    }

    // =========================================================================
    // Canvas Image Compression + Watermark & Signature Pad Helpers
    // =========================================================================
    function compressAndWatermarkImage(file, watermarkText, cb) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 960;
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          if (watermarkText) {
            const barH = Math.max(32, Math.floor(h * 0.08));
            ctx.fillStyle = 'rgba(0,0,0,0.65)';
            ctx.fillRect(0, h - barH, w, barH);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold ' + Math.max(13, Math.floor(barH * 0.42)) + 'px sans-serif';
            ctx.textBaseline = 'middle';
            ctx.fillText(watermarkText + ' | ' + new Date().toLocaleString('th-TH'), 14, h - barH / 2);
          }
          cb(canvas.toDataURL('image/jpeg', 0.72));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    }

    let sigDrawing = false;
    function bindSignatureCanvas() {
      const canvas = document.getElementById('sig-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#0f172a';

      if (state.form.signatureUrl) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        img.src = state.form.signatureUrl;
      }

      const getPos = (ev) => {
        const rect = canvas.getBoundingClientRect();
        const clientX = ev.touches ? ev.touches[0].clientX : ev.clientX;
        const clientY = ev.touches ? ev.touches[0].clientY : ev.clientY;
        return {
          x: ((clientX - rect.left) / rect.width) * canvas.width,
          y: ((clientY - rect.top) / rect.height) * canvas.height
        };
      };

      const start = (ev) => {
        ev.preventDefault();
        sigDrawing = true;
        const p = getPos(ev);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
      };
      const move = (ev) => {
        if (!sigDrawing) return;
        ev.preventDefault();
        const p = getPos(ev);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      };
      const end = () => {
        if (!sigDrawing) return;
        sigDrawing = false;
        state.form.signatureUrl = canvas.toDataURL('image/png');
        const badge = document.getElementById('sig-status-badge');
        if (badge) badge.textContent = '✓ มีลายเซ็นแล้ว';
      };

      canvas.onmousedown = start;
      canvas.onmousemove = move;
      window.onmouseup = end;
      canvas.ontouchstart = start;
      canvas.ontouchmove = move;
      canvas.ontouchend = end;
    }

    // =========================================================================
    // Actions
    // =========================================================================
    window.appActions = {
      login(e) {
        e.preventDefault();
        const input = document.getElementById('login-email-input');
        const email = (input ? input.value : '').toLowerCase().trim();
        const domain = '@' + (state.config.allowedDomain || 'bangmaruad.ac.th');
        if (!email.endsWith(domain)) {
          showToast('อนุญาตเฉพาะอีเมลองค์กร ' + domain + ' เท่านั้น', 'error');
          return;
        }
        state.userEmail = email;
        state.teacherName = resolveTeacherNameByEmail(email);
        persistLocal();
        preauthorizeCamera();
        render();
      },
      quickSelectEmail(email) {
        const input = document.getElementById('login-email-input');
        if (input) input.value = email;
      },
      logout() {
        state.userEmail = '';
        state.currentTab = 'form';
        try { localStorage.removeItem(LS_KEYS.AUTH_GRANTED); } catch (e) {}
        persistLocal();
        render();
      },
      setTab(tab) {
        state.currentTab = tab;
        render();
      },
      // Form actions
      setFormField(key, val) {
        state.form[key] = val;
        if (key === 'classroomId') state.form.absentIds = [];
        render();
      },
      toggleFormAbsent(stId) {
        const idx = state.form.absentIds.indexOf(stId);
        if (idx >= 0) state.form.absentIds.splice(idx, 1);
        else state.form.absentIds.push(stId);
        render();
      },
      clearFormSig() {
        state.form.signatureUrl = '';
        const canvas = document.getElementById('sig-canvas');
        if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
        const badge = document.getElementById('sig-status-badge');
        if (badge) badge.textContent = 'ยังไม่ได้เซ็น';
      },
      handleFormPhoto(input) {
        const file = input.files && input.files[0];
        if (!file) return;
        const cls = state.classrooms.find((c) => c.id === state.form.classroomId);
        const wm = state.config.schoolName + ' คาบ ' + state.form.periodId + ' ' + state.form.subject + ' (' + (cls ? cls.name : '') + ')';
        compressAndWatermarkImage(file, wm, (dataUrl) => {
          state.form.photoUrl = dataUrl;
          render();
        });
      },
      async submitForm(e) {
        e.preventDefault();
        if (!state.teacherName.trim()) return showToast('กรุณาระบุชื่อครูผู้สอน', 'error');
        if (!state.form.topic.trim()) return showToast('กรุณากรอกหัวข้อเรื่องที่สอน', 'error');
        if (state.form.teachingType === 'substitute' && !state.form.substituteFor.trim()) {
          return showToast('กรุณาเลือกครูที่สอนแทน', 'error');
        }
        const cls = state.classrooms.find((c) => c.id === state.form.classroomId) || { id: state.form.classroomId, name: state.form.classroomId };
        const per = state.periods.find((p) => p.id === Number(state.form.periodId)) || { id: state.form.periodId, name: 'คาบที่ ' + state.form.periodId, time: '' };
        const classStudents = state.students.filter((s) => s.classroomId === cls.id);
        const validAbsentIds = state.form.absentIds.filter((id) => classStudents.some((s) => s.id === id));
        const absentNames = validAbsentIds.map((id) => {
          const st = classStudents.find((s) => s.id === id);
          return st ? 'เลขที่ ' + st.code + ': ' + st.name : id;
        });

        const nowIso = new Date().toISOString();
        const newLog = {
          id: 'LOG-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          createdAt: nowIso,
          updatedAt: nowIso,
          date: state.form.date,
          time: state.form.time || nowHM(),
          periodId: per.id,
          periodName: per.name,
          periodTime: per.time,
          teachingType: state.form.teachingType,
          substituteForTeacherName: state.form.teachingType === 'substitute' ? state.form.substituteFor : undefined,
          subject: state.form.subject,
          classroomId: cls.id,
          classroomName: cls.name,
          teacherName: state.teacherName.trim(),
          teacherEmail: state.userEmail,
          totalStudents: classStudents.length,
          presentStudents: Math.max(0, classStudents.length - validAbsentIds.length),
          absentStudentIds: validAbsentIds,
          absentStudentNames: absentNames,
          topic: state.form.topic.trim(),
          photoUrl: state.form.photoUrl || '',
          signatureUrl: state.form.signatureUrl || '',
          syncedToGoogleSheets: !IS_GAS_ENV
        };

        state.form.isSubmitting = true;
        render();

        try {
          if (IS_GAS_ENV) {
            const res = await gasCall('saveTeachingLog', newLog);
            if (res && res.spreadsheetUrl) state.config.spreadsheetUrl = res.spreadsheetUrl;
            newLog.syncedToGoogleSheets = true;
          }
          state.logs = mergeLogs([newLog], state.logs);
          persistLocal();
          state.summaryModalLog = newLog;
          state.form.topic = '';
          state.form.absentIds = [];
          state.form.photoUrl = '';
          state.form.signatureUrl = '';
          showToast('บันทึกการสอนและส่งลง Google Sheet เรียบร้อยแล้ว!');
        } catch (err) {
          showToast('บันทึกไม่สำเร็จ: ' + (err.message || err), 'error');
        } finally {
          state.form.isSubmitting = false;
          render();
        }
      },
      closeSummaryModal() {
        state.summaryModalLog = null;
        render();
      },
      // History actions
      setHist(key, val) {
        state.hist[key] = val;
        render();
      },
      openEditLog(id) {
        const log = state.logs.find((l) => l.id === id);
        if (!log) return;
        state.hist.editingLogId = id;
        state.hist.editForm = {
          date: log.date,
          periodId: log.periodId,
          classroomId: log.classroomId,
          subject: log.subject,
          topic: log.topic || '',
          teachingType: log.teachingType || 'normal',
          substituteFor: log.substituteForTeacherName || '',
          absentIds: [...(log.absentStudentIds || [])],
          sortBy: 'code',
          photoUrl: log.photoUrl || ''
        };
        render();
      },
      setEditField(key, val) {
        if (!state.hist.editForm) return;
        state.hist.editForm[key] = val;
        if (key === 'classroomId') state.hist.editForm.absentIds = [];
        render();
      },
      toggleEditAbsent(stId) {
        if (!state.hist.editForm) return;
        const arr = state.hist.editForm.absentIds;
        const idx = arr.indexOf(stId);
        if (idx >= 0) arr.splice(idx, 1);
        else arr.push(stId);
        render();
      },
      handleEditPhoto(input) {
        const file = input.files && input.files[0];
        if (!file || !state.hist.editForm) return;
        compressAndWatermarkImage(file, '', (url) => {
          state.hist.editForm.photoUrl = url;
          render();
        });
      },
      async saveEditLog() {
        const orig = state.logs.find((l) => l.id === state.hist.editingLogId);
        const ef = state.hist.editForm;
        if (!orig || !ef) return;
        if (!ef.topic.trim()) return showToast('กรุณากรอกหัวข้อเรื่องที่สอน', 'error');
        if (ef.teachingType === 'substitute' && !ef.substituteFor.trim()) return showToast('กรุณาเลือกครูที่สอนแทน', 'error');

        const per = state.periods.find((p) => p.id === Number(ef.periodId)) || { id: ef.periodId, name: 'คาบที่ ' + ef.periodId, time: orig.periodTime };
        const cls = state.classrooms.find((c) => c.id === ef.classroomId) || { id: ef.classroomId, name: orig.classroomName };
        const classStudents = state.students.filter((s) => s.classroomId === cls.id);
        const validAbsentIds = ef.absentIds.filter((id) => classStudents.some((s) => s.id === id));
        const absentNames = validAbsentIds.map((id) => {
          const st = classStudents.find((s) => s.id === id);
          return st ? 'เลขที่ ' + st.code + ': ' + st.name : id;
        });

        const updated = {
          ...orig,
          updatedAt: new Date().toISOString(),
          date: ef.date,
          periodId: per.id,
          periodName: per.name,
          periodTime: per.time,
          classroomId: cls.id,
          classroomName: cls.name,
          subject: ef.subject,
          topic: ef.topic.trim(),
          teachingType: ef.teachingType,
          substituteForTeacherName: ef.teachingType === 'substitute' ? ef.substituteFor : undefined,
          totalStudents: classStudents.length || orig.totalStudents,
          presentStudents: Math.max(0, (classStudents.length || orig.totalStudents) - validAbsentIds.length),
          absentStudentIds: validAbsentIds,
          absentStudentNames: absentNames,
          photoUrl: ef.photoUrl,
          syncedToGoogleSheets: true
        };

        try {
          if (IS_GAS_ENV) await gasCall('updateTeachingLog', updated);
          state.logs = mergeLogs([updated], state.logs);
          persistLocal();
          state.hist.editingLogId = null;
          state.hist.editForm = null;
          showToast('ปรับปรุงข้อมูลใน Google Sheet และระบบแอดมินเรียบร้อยแล้ว!');
        } catch (err) {
          showToast('ปรับปรุงไม่สำเร็จ: ' + (err.message || err), 'error');
        }
      },
      async confirmDeleteLog(id) {
        try {
          if (IS_GAS_ENV) await gasCall('deleteTeachingLog', id);
          state.logs = state.logs.filter((l) => l.id !== id);
          persistLocal();
          state.hist.deleteConfirmId = null;
          state.hist.detailLogId = null;
          state.dash.detailLogId = null;
          showToast('ลบบันทึกใน Google Sheet และระบบแอดมินเรียบร้อยแล้ว');
        } catch (err) {
          showToast('ลบไม่สำเร็จ: ' + (err.message || err), 'error');
        }
      },
      // Dashboard actions
      setDash(key, val) {
        state.dash[key] = val;
        render();
      },
      openA4(roomId, mode) {
        const role = getUserRole();
        state.dash.a4ClassroomId = role.isHomeroomOnly ? role.homeroomClassroomId : (roomId || state.dash.classroomFilter || 'all');
        state.dash.a4Mode = mode || (state.dash.calendarMode === 'weekly' ? 'weekly' : 'daily');
        state.dash.a4Date = state.dash.a4Mode === 'weekly' ? state.dash.selectedWeekDate : state.dash.selectedDayDate;
        state.dash.a4Open = true;
        render();
        if (IS_GAS_ENV) refreshLogsFromGas();
      },
      printA4() {
        const el = document.getElementById('a4-print-root');
        if (!el) { window.focus(); window.print(); return; }
        let didOpen = false;
        const onBefore = () => { didOpen = true; };
        window.addEventListener('beforeprint', onBefore);
        try {
          const cloneRoot = el.cloneNode(true);
          const headerNode = cloneRoot.querySelector('#a4-gas-letterhead');
          let printableHtml = cloneRoot.outerHTML;
          if (headerNode && headerNode.parentNode) {
            const headerHtml = headerNode.outerHTML;
            headerNode.parentNode.removeChild(headerNode);
            cloneRoot.innerHTML = '<table style="width:100%;border-collapse:collapse;border:none;"><thead style="display:table-header-group;"><tr><td style="padding:0 0 10px 0;border:none;font-weight:normal;text-align:left;">' + headerHtml + '</td></tr></thead><tbody><tr><td style="padding:0;border:none;">' + cloneRoot.innerHTML + '</td></tr></tbody></table>';
            printableHtml = cloneRoot.outerHTML;
          }
          const frame = document.createElement('iframe');
          frame.style.position = 'fixed'; frame.style.right = '0'; frame.style.bottom = '0';
          frame.style.width = '0'; frame.style.height = '0'; frame.style.border = '0';
          document.body.appendChild(frame);
          const doc = frame.contentDocument || frame.contentWindow.document;
          const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]')).map((s) => s.outerHTML).join('\\n');
          doc.open();
          doc.write('<!doctype html><html lang="th"><head><meta charset="UTF-8">' + styles + '<style>@page{size:A4 landscape;margin:6mm 8mm;}html,body{background:#fff!important;margin:0!important;padding:0!important;height:auto!important;}thead{display:table-header-group!important;}tr,.pdf-keep-together{break-inside:avoid!important;page-break-inside:avoid!important;}</style></head><body>' + printableHtml + '</body></html>');
          doc.close();
          frame.contentWindow.addEventListener('beforeprint', onBefore);
          frame.contentWindow.focus();
          frame.contentWindow.print();
          if (!didOpen) {
            window.focus();
            window.print();
          }
          setTimeout(() => {
            window.removeEventListener('beforeprint', onBefore);
            if (frame.parentNode) frame.parentNode.removeChild(frame);
          }, 1000);
        } catch (err) {
          window.removeEventListener('beforeprint', onBefore);
          window.focus();
          window.print();
        }
      },
      exportCsv() {
        const list = getFilteredDashboardLogs();
        if (!list.length) return showToast('ไม่มีข้อมูลสำหรับส่งออก', 'error');
        const headers = ['วันที่','เวลา','คาบที่','ช่วงเวลา','ประเภท','วิชา','ห้องเรียน','ครูผู้สอน','ทั้งหมด','มา','ขาด','รายชื่อคนขาด','เรื่องที่สอน'];
        const rows = list.map((l) => [
          l.date, l.time, l.periodName, l.periodTime, l.teachingType === 'substitute' ? 'สอนแทน' : 'สอนปกติ',
          l.subject, l.classroomName, l.teacherName, l.totalStudents, l.presentStudents, (l.absentStudentIds || []).length,
          (l.absentStudentNames || []).join('; '), (l.topic || '').replace(/"/g, '""')
        ].map((v) => '"' + v + '"').join(','));
        const csv = '\\uFEFF' + headers.join(',') + '\\n' + rows.join('\\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'teaching_logs_' + todayYMD() + '.csv';
        a.click();
        URL.revokeObjectURL(url);
      },
      // Settings actions
      setSett(key, val) {
        state.sett[key] = val;
        render();
      },
      async addStudent(e) {
        e.preventDefault();
        const name = state.sett.newStudentName.trim().replace(/\\s+/g, ' ');
        if (!name) return;
        const base = stripStudentPrefix(name).toLowerCase();
        const classStudents = state.students.filter((s) => s.classroomId === state.sett.classId);
        if (classStudents.some((s) => stripStudentPrefix(s.name).toLowerCase() === base)) {
          return showToast('มีชื่อนักเรียนนี้อยู่ในห้องนี้แล้ว (ตัดชื่อซ้ำอัตโนมัติ)', 'error');
        }
        const st = {
          id: 's_manual_' + Date.now(),
          code: state.sett.newStudentCode.trim() || String(classStudents.length + 1).padStart(2, '0'),
          name,
          classroomId: state.sett.classId
        };
        state.students = deduplicateStudents([...state.students, st]);
        state.sett.newStudentName = '';
        state.sett.newStudentCode = '';
        persistLocal();
        if (IS_GAS_ENV) await gasCall('saveStudentsRoster', state.students).catch(() => {});
        showToast('เพิ่มนักเรียนเรียบร้อยแล้ว');
        render();
      },
      async removeStudent(id) {
        state.students = state.students.filter((s) => s.id !== id);
        persistLocal();
        if (IS_GAS_ENV) await gasCall('saveStudentsRoster', state.students).catch(() => {});
        render();
      },
      async clearLogsAll() {
        try {
          if (IS_GAS_ENV) await gasCall('clearAllTeachingLogs');
          state.logs = [];
          state.sett.confirmClearOpen = false;
          persistLocal();
          showToast('ล้างข้อมูลบันทึกการสอนทั้งในแอปและ Google Sheet แล้ว');
        } catch (err) {
          showToast('ล้างข้อมูลไม่สำเร็จ: ' + (err.message || err), 'error');
        }
      },
      async connectSheet() {
        const val = state.sett.customSheetInput.trim();
        if (!val) return showToast('กรุณากรอก Google Spreadsheet ID หรือ URL', 'error');
        try {
          if (IS_GAS_ENV) {
            const res = await gasCall('connectCustomSpreadsheet', val);
            if (res && res.config) state.config = { ...state.config, ...res.config, spreadsheetId: res.spreadsheetId, spreadsheetUrl: res.spreadsheetUrl };
            if (res && Array.isArray(res.logs)) state.logs = res.logs;
            persistLocal();
            showToast('เชื่อมต่อ Google Sheet ใหม่เรียบร้อยแล้ว!');
          }
        } catch (err) {
          showToast('เชื่อมต่อไม่สำเร็จ: ' + (err.message || err), 'error');
        }
      },
      async saveSchoolCfg(e) {
        e.preventDefault();
        const fd = new FormData(e.target);
        const partial = {
          schoolName: String(fd.get('schoolName') || state.config.schoolName),
          subDistrict: String(fd.get('subDistrict') || state.config.subDistrict),
          academicYear: String(fd.get('academicYear') || state.config.academicYear),
          currentSemester: String(fd.get('currentSemester') || state.config.currentSemester),
          approverName: String(fd.get('approverName') || state.config.approverName),
          approverPosition: String(fd.get('approverPosition') || state.config.approverPosition)
        };
        state.config = { ...state.config, ...partial };
        persistLocal();
        if (IS_GAS_ENV) await gasCall('saveAppConfig', partial).catch(() => {});
        showToast('บันทึกข้อมูลโรงเรียนลง Google Sheet เรียบร้อยแล้ว!');
      }
    };

    // =========================================================================
    // UI Renderers
    // =========================================================================
    function renderLogin() {
      const domain = '@' + (state.config.allowedDomain || 'bangmaruad.ac.th');
      const logoHtml = SCHOOL_LOGO_SRC
        ? '<img src="' + SCHOOL_LOGO_SRC + '" class="w-20 h-20 object-contain mx-auto mb-3" />'
        : '<div class="w-16 h-16 rounded-2xl bg-blue-600 text-white font-bold text-2xl flex items-center justify-center mx-auto mb-3">บม</div>';

      return \`
        <div class="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900">
          <div class="bg-white w-full max-w-md rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5 text-center">
            \${logoHtml}
            <div>
              <h1 class="text-xl font-bold text-slate-900">ระบบบันทึกการสอนของคุณครู</h1>
              <p class="text-xs font-semibold text-blue-700 mt-0.5">\${escapeHtml(state.config.schoolName)}</p>
              <p class="text-[11px] text-slate-500">\${escapeHtml(state.config.subDistrict)}</p>
            </div>
            <form onsubmit="appActions.login(event)" class="space-y-3 text-left">
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">อีเมล Google Workspace สถานศึกษา (\${escapeHtml(domain)})</label>
                <input id="login-email-input" type="email" required placeholder="name\${escapeHtml(domain)}"
                  class="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:border-blue-600 outline-none font-medium" />
              </div>
              <button type="submit" class="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-md cursor-pointer transition">
                เข้าสู่ระบบบันทึกการสอน
              </button>
            </form>
            <div class="text-[11px] text-slate-500 pt-2 border-t border-slate-100 space-y-1.5">
              <p>สำหรับบัญชี \${escapeHtml(domain)} เท่านั้น (จดจำการอนุญาตเข้าใช้แอปและกล้องตั้งแต่ครั้งแรก)</p>
              <div class="flex flex-wrap gap-1.5 justify-center">
                <button type="button" onclick="appActions.quickSelectEmail('\${ADMIN_EMAIL}')" class="px-2.5 py-1 bg-slate-100 hover:bg-blue-50 text-slate-700 rounded-lg text-[10px] font-semibold">แอดมิน (lukmarn.doloh)</button>
                <button type="button" onclick="appActions.quickSelectEmail('deputy.lukmarn@bangmaruad.ac.th')" class="px-2.5 py-1 bg-slate-100 hover:bg-indigo-50 text-slate-700 rounded-lg text-[10px] font-semibold">ทดสอบครูประจำชั้น (deputy)</button>
              </div>
            </div>
          </div>
        </div>
      \`;
    }

    function renderForm(role) {
      const f = state.form;
      const cls = state.classrooms.find((c) => c.id === f.classroomId) || state.classrooms[0];
      const classStudents = sortStudents(state.students.filter((s) => s.classroomId === f.classroomId), f.studentSortBy);
      const total = classStudents.length;
      const absentCount = f.absentIds.filter((id) => classStudents.some((s) => s.id === id)).length;
      const present = Math.max(0, total - absentCount);
      const perObj = state.periods.find((p) => p.id === Number(f.periodId)) || state.periods[0];

      return \`
        <form onsubmit="appActions.submitForm(event)" class="max-w-xl mx-auto space-y-4 pb-24">
          <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
            <h2 class="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2">1. วันที่ เวลา และคาบที่สอน</h2>
            <div class="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label class="block font-semibold text-slate-600 mb-1">วันที่สอน</label>
                <input type="date" value="\${escapeHtml(f.date)}" onchange="appActions.setFormField('date', this.value)" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold" required />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">เวลาบันทึก</label>
                <input type="time" value="\${escapeHtml(f.time)}" onchange="appActions.setFormField('time', this.value)" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold" required />
              </div>
            </div>
            <div class="grid grid-cols-4 gap-1.5">
              \${state.periods.map((p) => {
                const isSel = Number(f.periodId) === p.id;
                const occ = state.logs.some((l) => l.date === f.date && l.classroomId === f.classroomId && l.periodId === p.id);
                return \`
                  <button type="button" onclick="appActions.setFormField('periodId', \${p.id})"
                    class="py-2 px-1 rounded-xl border text-center text-[11px] font-bold transition cursor-pointer \${isSel ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : occ ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'}">
                    <div>\${escapeHtml(p.name)}</div>
                    <div class="text-[9px] font-normal \${isSel ? 'text-blue-100' : 'text-slate-400'}">\${occ ? 'บันทึกแล้ว' : escapeHtml(p.time)}</div>
                  </button>
                \`;
              }).join('')}
            </div>
          </div>

          <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3 text-xs">
            <h2 class="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2">2. ประเภทการสอน วิชา และห้องเรียน</h2>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" onclick="appActions.setFormField('teachingType', 'normal')" class="py-2.5 rounded-xl font-bold border \${f.teachingType === 'normal' ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 text-slate-700 border-slate-200'}">สอนปกติ</button>
              <button type="button" onclick="appActions.setFormField('teachingType', 'substitute')" class="py-2.5 rounded-xl font-bold border \${f.teachingType === 'substitute' ? 'bg-amber-600 text-white border-amber-600' : 'bg-slate-50 text-slate-700 border-slate-200'}">สอนแทน</button>
            </div>
            \${f.teachingType === 'substitute' ? \`
              <div class="p-3 bg-amber-50 border border-amber-200 rounded-xl">
                <label class="block font-bold text-amber-900 mb-1">เลือกครูที่สอนแทน *</label>
                <select onchange="appActions.setFormField('substituteFor', this.value)" class="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl font-semibold">
                  <option value="">-- เลือกครูที่สอนแทน --</option>
                  \${buildTeacherOptgroupsHtml(f.substituteFor)}
                </select>
              </div>
            \` : ''}
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label class="block font-semibold text-slate-600 mb-1">วิชาที่สอน *</label>
                <select onchange="appActions.setFormField('subject', this.value)" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold">
                  \${state.subjects.map((s) => \`<option value="\${escapeHtml(s)}" \${f.subject === s ? 'selected' : ''}>\${escapeHtml(s)}</option>\`).join('')}
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">ห้องเรียน/ชั้น *</label>
                <select onchange="appActions.setFormField('classroomId', this.value)" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold">
                  \${state.classrooms.map((c) => \`<option value="\${escapeHtml(c.id)}" \${f.classroomId === c.id ? 'selected' : ''}>ห้อง \${escapeHtml(c.name)}</option>\`).join('')}
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">ชื่อครูผู้สอน *</label>
                <input type="text" value="\${escapeHtml(state.teacherName)}" oninput="state.teacherName=this.value; persistLocal();" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold" required />
              </div>
            </div>
          </div>

          <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3 text-xs">
            <div class="flex items-center justify-between border-b border-slate-100 pb-2 flex-wrap gap-2">
              <h2 class="text-sm font-bold text-slate-800">3. เช็คชื่อนักเรียน (ห้อง \${escapeHtml(cls ? cls.name : '')})</h2>
              <div class="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                <button type="button" onclick="appActions.setFormField('studentSortBy', 'code')" class="px-2 py-1 rounded text-[10px] font-bold \${f.studentSortBy === 'code' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'}">ลำดับที่</button>
                <button type="button" onclick="appActions.setFormField('studentSortBy', 'name')" class="px-2 py-1 rounded text-[10px] font-bold \${f.studentSortBy === 'name' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'}">ตามชื่อ (ก-ฮ)</button>
              </div>
            </div>
            <div class="grid grid-cols-3 gap-2 text-center">
              <div class="p-2 bg-slate-50 rounded-xl border border-slate-200"><div class="text-[10px] text-slate-500">ทั้งหมด</div><div class="text-base font-bold">\${total}</div></div>
              <div class="p-2 bg-emerald-50 rounded-xl border border-emerald-200 text-emerald-700"><div class="text-[10px]">มาเรียน</div><div class="text-base font-bold">\${present}</div></div>
              <div class="p-2 bg-rose-50 rounded-xl border border-rose-200 text-rose-700"><div class="text-[10px]">ขาดเรียน</div><div class="text-base font-bold">\${absentCount}</div></div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-60 overflow-y-auto p-1 bg-slate-50 rounded-xl border border-slate-200">
              \${classStudents.map((st, idx) => {
                const isAbs = f.absentIds.includes(st.id);
                return \`
                  <button type="button" onclick="appActions.toggleFormAbsent('\${escapeHtml(st.id)}')"
                    class="px-2.5 py-1.5 rounded-lg border flex items-center justify-between text-left transition cursor-pointer \${isAbs ? 'bg-rose-50 border-rose-300 text-rose-800' : 'bg-white border-slate-200 text-slate-800 hover:bg-blue-50/40'}">
                    <span class="truncate font-medium"><span class="font-bold text-slate-500 mr-1.5">\${f.studentSortBy === 'name' ? idx + 1 : escapeHtml(st.code)}.</span>\${escapeHtml(st.name)}</span>
                    <span class="text-[10px] font-bold px-1.5 py-0.5 rounded \${isAbs ? 'bg-rose-600 text-white' : 'bg-emerald-100 text-emerald-700'}">\${isAbs ? 'ขาด' : 'มา'}</span>
                  </button>
                \`;
              }).join('')}
            </div>
          </div>

          <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3 text-xs">
            <h2 class="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2">4. หัวข้อที่สอน หลักฐานภาพถ่าย และลายเซ็น</h2>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">หัวข้อเรื่องที่สอน (Topic) *</label>
              <input type="text" value="\${escapeHtml(f.topic)}" oninput="state.form.topic=this.value" placeholder="กรอกหัวข้อหรือเนื้อหาที่สอนในคาบนี้..." class="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium" required />
            </div>
            <div>
              <label class="block font-semibold text-slate-600 mb-1">ภาพถ่ายบรรยากาศในห้องเรียน</label>
              \${f.photoUrl ? \`
                <div class="relative rounded-xl overflow-hidden border border-slate-200">
                  <img src="\${f.photoUrl}" class="w-full h-44 object-cover" />
                  <button type="button" onclick="appActions.setFormField('photoUrl', '')" class="absolute top-2 right-2 px-2.5 py-1 bg-rose-600 text-white rounded-lg text-[11px] font-bold">ลบรูป</button>
                </div>
              \` : \`
                <label class="block w-full py-4 border-2 border-dashed border-blue-200 hover:border-blue-400 rounded-xl text-center bg-blue-50/40 cursor-pointer font-semibold text-blue-700">
                  แตะเพื่อถ่ายรูป หรือเลือกภาพบรรยากาศห้องเรียน
                  <input type="file" accept="image/*" capture="environment" onchange="appActions.handleFormPhoto(this)" class="hidden" />
                </label>
              \`}
            </div>
            <div>
              <div class="flex items-center justify-between mb-1">
                <label class="font-semibold text-slate-600">ลายเซ็นครูผู้สอน (<span id="sig-status-badge" class="text-blue-700">\${f.signatureUrl ? '✓ มีลายเซ็นแล้ว' : 'เซ็นในกรอบด้านล่าง'}</span>)</label>
                <button type="button" onclick="appActions.clearFormSig()" class="text-[11px] text-rose-600 font-semibold">ล้างลายเซ็น</button>
              </div>
              <canvas id="sig-canvas" width="520" height="140" class="w-full h-32 bg-slate-50 border-2 border-dashed border-slate-300 rounded-xl touch-none"></canvas>
            </div>
          </div>

          <button type="submit" \${f.isSubmitting ? 'disabled' : ''} class="w-full py-4 rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-800 hover:to-indigo-800 text-white font-bold text-sm shadow-xl cursor-pointer disabled:opacity-60">
            \${f.isSubmitting ? 'กำลังบันทึกลง Google Sheet...' : 'บันทึกการสอน (' + escapeHtml(perObj ? perObj.name : '') + ')'}
          </button>
        </form>
      \`;
    }

    function renderHistory(role) {
      const h = state.hist;
      const myClean = cleanThaiTeacher(state.teacherName);
      const scoped = state.logs.filter((l) => {
        if (role.isAdmin && h.adminScopeAll) return true;
        if (!myClean || myClean === 'ครูผู้สอน') return true;
        const lc = cleanThaiTeacher(l.teacherName);
        return lc === myClean || lc.includes(myClean) || myClean.includes(lc);
      });
      const q = (h.search || '').trim().toLowerCase();
      const filtered = scoped.filter((l) => {
        if (h.typeFilter === 'normal' && l.teachingType === 'substitute') return false;
        if (h.typeFilter === 'substitute' && l.teachingType !== 'substitute') return false;
        if (!q) return true;
        return (l.subject || '').toLowerCase().includes(q)
          || (l.classroomName || '').toLowerCase().includes(q)
          || (l.topic || '').toLowerCase().includes(q)
          || (l.date || '').includes(q);
      });

      const editLog = h.editingLogId ? state.logs.find((l) => l.id === h.editingLogId) : null;
      const ef = h.editForm;

      return \`
        <div class="max-w-xl mx-auto space-y-4 pb-24 text-xs">
          <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-base font-bold text-slate-800">ประวัติการบันทึกการสอน</h2>
              <p class="text-[11px] text-slate-500">\${role.isAdmin && h.adminScopeAll ? 'แสดงบันทึกของครูทุกคน' : 'แสดงเฉพาะของ ' + escapeHtml(state.teacherName)}</p>
            </div>
            \${role.isAdmin ? \`
              <div class="flex gap-1">
                <button type="button" onclick="appActions.setHist('adminScopeAll', false)" class="px-2.5 py-1 rounded-lg font-bold \${!h.adminScopeAll ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}">เฉพาะของฉัน</button>
                <button type="button" onclick="appActions.setHist('adminScopeAll', true)" class="px-2.5 py-1 rounded-lg font-bold \${h.adminScopeAll ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}">ทุกคน (\${state.logs.length})</button>
              </div>
            \` : ''}
          </div>

          <div class="flex flex-wrap gap-1.5">
            <input type="text" value="\${escapeHtml(h.search)}" oninput="state.hist.search=this.value; render();" placeholder="ค้นหาวิชา, ห้อง, เรื่องที่สอน..." class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl" />
            <button type="button" onclick="appActions.setHist('typeFilter', 'all')" class="px-3 py-1.5 rounded-xl font-bold \${h.typeFilter === 'all' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}">ทั้งหมด (\${scoped.length})</button>
            <button type="button" onclick="appActions.setHist('typeFilter', 'normal')" class="px-3 py-1.5 rounded-xl font-bold \${h.typeFilter === 'normal' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}">สอนปกติ</button>
            <button type="button" onclick="appActions.setHist('typeFilter', 'substitute')" class="px-3 py-1.5 rounded-xl font-bold \${h.typeFilter === 'substitute' ? 'bg-amber-600 text-white' : 'bg-amber-50 border border-amber-200 text-amber-800'}">ประวัติการสอนแทน</button>
          </div>

          \${filtered.length ? filtered.map((l) => \`
            <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2">
              <div class="flex items-start justify-between gap-2">
                <div onclick="appActions.setHist('detailLogId', '\${escapeHtml(l.id)}')" class="cursor-pointer flex-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-bold text-slate-900">\${escapeHtml(l.subject)}</span>
                    <span class="px-2 py-0.5 bg-blue-50 text-blue-700 rounded font-semibold">ห้อง \${escapeHtml(l.classroomName)}</span>
                    <span class="px-2 py-0.5 bg-slate-100 text-slate-600 rounded">\${escapeHtml(l.periodName)}</span>
                    <span class="px-1.5 py-0.5 rounded font-bold text-[10px] \${l.teachingType === 'substitute' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-700'}">\${l.teachingType === 'substitute' ? 'สอนแทน' : 'สอนปกติ'}</span>
                  </div>
                  <div class="text-slate-600 mt-1">ผู้สอน: \${escapeHtml(l.teacherName)} \${l.substituteForTeacherName ? '(แทน ' + escapeHtml(l.substituteForTeacherName) + ')' : ''}</div>
                  <div class="text-slate-800 font-semibold mt-0.5">เรื่อง: \${escapeHtml(l.topic || '-')}</div>
                </div>
                <div class="flex items-center gap-1">
                  <button type="button" onclick="appActions.openEditLog('\${escapeHtml(l.id)}')" class="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg font-bold border border-blue-200">แก้ไข</button>
                  \${h.deleteConfirmId === l.id ? \`
                    <button type="button" onclick="appActions.confirmDeleteLog('\${escapeHtml(l.id)}')" class="px-2 py-1 bg-rose-600 text-white rounded-lg font-bold">ยืนยันลบ</button>
                    <button type="button" onclick="appActions.setHist('deleteConfirmId', null)" class="px-2 py-1 bg-slate-100 text-slate-600 rounded-lg">ยกเลิก</button>
                  \` : \`
                    <button type="button" onclick="appActions.setHist('deleteConfirmId', '\${escapeHtml(l.id)}')" class="px-2 py-1 bg-rose-50 text-rose-600 rounded-lg font-semibold">ลบ</button>
                  \`}
                </div>
              </div>
              <div class="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                <span>\${escapeHtml(l.date)} เวลา \${escapeHtml(l.time)} น.</span>
                <span><b class="text-emerald-700">มา \${l.presentStudents}</b> • <b class="text-rose-600">ขาด \${(l.absentStudentIds || []).length}</b></span>
              </div>
            </div>
          \`).join('') : '<div class="bg-white rounded-2xl p-8 text-center text-slate-400">ยังไม่มีประวัติการบันทึกการสอน</div>'}

          \${editLog && ef ? (() => {
            const editStudents = sortStudents(state.students.filter((s) => s.classroomId === ef.classroomId), ef.sortBy);
            return \`
              <div class="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3">
                <div class="bg-white w-full max-w-lg rounded-3xl p-5 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto">
                  <div class="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 class="text-sm font-bold text-slate-900">ปรับปรุง/แก้ไขบันทึกการสอน</h3>
                    <button type="button" onclick="appActions.setHist('editingLogId', null)" class="px-2 py-1 text-slate-500 font-bold">✕</button>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    <div>
                      <label class="block font-bold mb-1">วันที่สอน</label>
                      <input type="date" value="\${escapeHtml(ef.date)}" onchange="appActions.setEditField('date', this.value)" class="w-full px-2.5 py-2 border border-slate-200 rounded-xl" />
                    </div>
                    <div>
                      <label class="block font-bold mb-1">ห้องเรียน</label>
                      <select onchange="appActions.setEditField('classroomId', this.value)" class="w-full px-2.5 py-2 border border-slate-200 rounded-xl">
                        \${state.classrooms.map((c) => \`<option value="\${escapeHtml(c.id)}" \${ef.classroomId === c.id ? 'selected' : ''}>ห้อง \${escapeHtml(c.name)}</option>\`).join('')}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label class="block font-bold mb-1">คาบเรียน</label>
                    <select onchange="appActions.setEditField('periodId', Number(this.value))" class="w-full px-2.5 py-2 border border-blue-300 rounded-xl font-bold">
                      \${state.periods.map((p) => \`<option value="\${p.id}" \${Number(ef.periodId) === p.id ? 'selected' : ''}>\${escapeHtml(p.name)} (\${escapeHtml(p.time)})</option>\`).join('')}
                    </select>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" onclick="appActions.setEditField('teachingType', 'normal')" class="py-2 rounded-xl font-bold border \${ef.teachingType === 'normal' ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 text-slate-700'}">สอนปกติ</button>
                    <button type="button" onclick="appActions.setEditField('teachingType', 'substitute')" class="py-2 rounded-xl font-bold border \${ef.teachingType === 'substitute' ? 'bg-amber-600 text-white border-amber-600' : 'bg-slate-50 text-slate-700'}">สอนแทน</button>
                  </div>
                  \${ef.teachingType === 'substitute' ? \`
                    <select onchange="appActions.setEditField('substituteFor', this.value)" class="w-full px-2.5 py-2 border border-amber-300 rounded-xl bg-amber-50">
                      <option value="">-- เลือกครูที่สอนแทน --</option>
                      \${buildTeacherOptgroupsHtml(ef.substituteFor)}
                    </select>
                  \` : ''}
                  <div>
                    <label class="block font-bold mb-1">วิชาที่สอน</label>
                    <select onchange="appActions.setEditField('subject', this.value)" class="w-full px-2.5 py-2 border border-slate-200 rounded-xl">
                      \${state.subjects.map((s) => \`<option value="\${escapeHtml(s)}" \${ef.subject === s ? 'selected' : ''}>\${escapeHtml(s)}</option>\`).join('')}
                    </select>
                  </div>
                  <div>
                    <label class="block font-bold mb-1">หัวข้อเรื่องที่สอน</label>
                    <textarea rows="2" oninput="state.hist.editForm.topic=this.value" class="w-full p-2.5 border border-slate-200 rounded-xl">\${escapeHtml(ef.topic)}</textarea>
                  </div>
                  <div>
                    <div class="flex items-center justify-between mb-1">
                      <span class="font-bold">เช็คชื่อนักเรียน (ขาด \${ef.absentIds.length} คน)</span>
                      <div class="inline-flex bg-slate-100 p-0.5 rounded-lg">
                        <button type="button" onclick="appActions.setEditField('sortBy', 'code')" class="px-2 py-0.5 rounded text-[10px] font-bold \${ef.sortBy === 'code' ? 'bg-blue-600 text-white' : ''}">ลำดับที่</button>
                        <button type="button" onclick="appActions.setEditField('sortBy', 'name')" class="px-2 py-0.5 rounded text-[10px] font-bold \${ef.sortBy === 'name' ? 'bg-blue-600 text-white' : ''}">ตามชื่อ</button>
                      </div>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-1 max-h-40 overflow-y-auto p-1 bg-slate-50 border border-slate-200 rounded-xl">
                      \${editStudents.map((st) => {
                        const isAbs = ef.absentIds.includes(st.id);
                        return \`
                          <button type="button" onclick="appActions.toggleEditAbsent('\${escapeHtml(st.id)}')" class="p-1.5 rounded-lg border flex justify-between items-center text-left \${isAbs ? 'bg-rose-50 border-rose-300 text-rose-800' : 'bg-white border-slate-200'}">
                            <span class="truncate">\${escapeHtml(st.code)}. \${escapeHtml(st.name)}</span>
                            <span class="text-[10px] font-bold px-1.5 rounded \${isAbs ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'}">\${isAbs ? 'ขาด' : 'มา'}</span>
                          </button>
                        \`;
                      }).join('')}
                    </div>
                  </div>
                  <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button type="button" onclick="appActions.setHist('editingLogId', null)" class="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-bold">ยกเลิก</button>
                    <button type="button" onclick="appActions.saveEditLog()" class="px-5 py-2 bg-blue-600 text-white rounded-xl font-bold">บันทึกการปรับปรุง</button>
                  </div>
                </div>
              </div>
            \`;
          })() : ''}
        </div>
      \`;
    }

    function renderA4Modal(role) {
      if (!state.dash.a4Open) return '';
      const mode = state.dash.a4Mode;
      const roomId = role.isHomeroomOnly ? role.homeroomClassroomId : state.dash.a4ClassroomId;
      const cls = state.classrooms.find((c) => c.id === roomId);
      const hr = roomId !== 'all'
        ? (state.teachers.find((t) => t.homeroomClassroomId === roomId) || { name: cls ? cls.homeroomTeacherName : '', roleTitle: cls ? ('ครูประจำชั้น ' + cls.name) : '' })
        : (state.teachers.find((t) => t.id === 't-admin') || state.teachers[0]);
      const wr = getWeekRange(state.dash.a4Date);
      const weekDates = new Set(wr.days.map((d) => d.dateStr));
      const roomMatches = (l) => role.isHomeroomOnly ? l.classroomId === role.homeroomClassroomId : (roomId === 'all' || l.classroomId === roomId);
      const dayLogs = state.logs.filter((l) => l.date === state.dash.a4Date && roomMatches(l)).sort((a, b) => a.periodId - b.periodId);
      const weeklyLogs = state.logs.filter((l) => weekDates.has(l.date) && roomMatches(l));

      return \`
        <div class="fixed inset-0 z-50 bg-black/75 overflow-y-auto p-2 sm:p-4 flex justify-center items-start">
          <div class="bg-white w-full max-w-[1220px] rounded-3xl shadow-2xl overflow-hidden">
            <div class="no-print p-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-bold text-sm">ตัวอย่างก่อนพิมพ์รายงาน (A4 แนวนอน)</span>
                <button type="button" onclick="appActions.setDash('a4Mode', 'daily')" class="px-3 py-1 rounded-lg font-bold \${mode === 'daily' ? 'bg-blue-600' : 'bg-slate-800 text-slate-300'}">รายวัน</button>
                <button type="button" onclick="appActions.setDash('a4Mode', 'weekly')" class="px-3 py-1 rounded-lg font-bold \${mode === 'weekly' ? 'bg-blue-600' : 'bg-slate-800 text-slate-300'}">รายสัปดาห์</button>
                <input type="date" value="\${escapeHtml(state.dash.a4Date)}" onchange="appActions.setDash('a4Date', this.value)" class="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-white" />
                \${!role.isHomeroomOnly ? \`
                  <select onchange="appActions.setDash('a4ClassroomId', this.value)" class="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-white font-bold">
                    <option value="all" \${roomId === 'all' ? 'selected' : ''}>ทุกชั้นเรียน (รวมทั้งโรงเรียน)</option>
                    \${state.classrooms.map((c) => \`<option value="\${escapeHtml(c.id)}" \${roomId === c.id ? 'selected' : ''}>ห้อง \${escapeHtml(c.name)}</option>\`).join('')}
                  </select>
                \` : '<span class="px-2.5 py-1 bg-slate-800 border border-blue-500/40 rounded-lg text-blue-300 font-bold">ห้องประจำชั้น: ' + escapeHtml(cls ? cls.name : '') + ' (เฉพาะห้องของตนเอง)</span>'}
              </div>
              <div class="flex items-center gap-2">
                <button type="button" onclick="refreshLogsFromGas()" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold">รีเฟรชข้อมูล</button>
                <button type="button" onclick="appActions.printA4()" class="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 rounded-xl font-bold">พิมพ์ออกเครื่องพิมพ์ / Save PDF</button>
                <button type="button" onclick="appActions.setDash('a4Open', false)" class="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-xl font-bold">ปิด</button>
              </div>
            </div>

            <div id="a4-print-root" class="p-6 sm:p-8 bg-white font-sarabun text-slate-900">
              <div id="a4-gas-letterhead">
                <div class="flex items-center justify-between gap-4 pb-3 border-b-2 border-slate-900">
                  <div class="w-16 h-16 flex-shrink-0 flex items-center justify-center">
                    \${SCHOOL_LOGO_SRC ? '<img src="' + SCHOOL_LOGO_SRC + '" class="max-h-full max-w-full object-contain" />' : ''}
                  </div>
                  <div class="flex-1 text-center">
                    <h1 class="text-xl font-bold">\${mode === 'daily' ? 'รายงานสรุปการปฏิบัติการสอนรายคาบประจำวัน' : 'รายงานสรุปการปฏิบัติการสอนประจำสัปดาห์'}</h1>
                    <h2 class="text-base font-bold">\${escapeHtml(state.config.schoolName)}</h2>
                    <p class="text-xs">\${escapeHtml(state.config.subDistrict)}</p>
                    <p class="text-xs font-semibold pt-0.5">
                      \${mode === 'daily'
                        ? ('ประจำวันที่ ' + escapeHtml(state.dash.a4Date) + ' (' + escapeHtml(state.config.currentSemester) + ' ปีการศึกษา ' + escapeHtml(state.config.academicYear) + ')')
                        : ('ประจำสัปดาห์ ' + escapeHtml(wr.label) + ' (' + escapeHtml(state.config.currentSemester) + ' ปีการศึกษา ' + escapeHtml(state.config.academicYear) + ')')}
                    </p>
                  </div>
                  <div class="w-16 flex-shrink-0"></div>
                </div>
                <div class="flex justify-between text-xs py-2 border-b border-slate-300 mb-3">
                  <div><b>ระดับชั้น:</b> \${cls ? 'ชั้น ' + escapeHtml(cls.name) : 'ทุกชั้นเรียน (รวมทั้งโรงเรียน)'}</div>
                  <div><b>\${roomId === 'all' ? 'ผู้จัดทำรายงาน:' : 'ครูประจำชั้น:'}</b> \${escapeHtml(hr ? hr.name : state.config.developerName)}</div>
                </div>
              </div>

              \${mode === 'daily' ? \`
                <table class="w-full text-[11px] border-collapse border border-slate-400">
                  <thead>
                    <tr class="bg-slate-100 font-bold text-center">
                      <th class="border border-slate-400 px-2 py-1.5 w-14">คาบ</th>
                      <th class="border border-slate-400 px-2 py-1.5 w-20">เวลา</th>
                      \${roomId === 'all' ? '<th class="border border-slate-400 px-2 py-1.5 w-16">ห้อง</th>' : ''}
                      <th class="border border-slate-400 px-2 py-1.5">วิชา</th>
                      <th class="border border-slate-400 px-2 py-1.5">ครูผู้สอน</th>
                      <th class="border border-slate-400 px-2 py-1.5">เรื่องที่สอน (Topic)</th>
                      <th class="border border-slate-400 px-2 py-1.5 w-40">นักเรียน (มา/ขาด)</th>
                      <th class="border border-slate-400 px-1 py-1.5 w-16">หลักฐาน</th>
                      <th class="border border-slate-400 px-1 py-1.5 w-20">ลายเซ็น</th>
                    </tr>
                  </thead>
                  <tbody>
                    \${roomId !== 'all'
                      ? state.periods.flatMap((p) => {
                          const pLogs = dayLogs.filter((l) => l.periodId === p.id);
                          if (!pLogs.length) {
                            return ['<tr><td class="border border-slate-300 px-2 py-1.5 text-center font-bold">' + p.id + '</td><td class="border border-slate-300 px-2 py-1.5 text-center text-[10px]">' + escapeHtml(p.time) + '</td><td colspan="6" class="border border-slate-300 px-2 py-1.5 text-center text-slate-400 italic">- ไม่มีข้อมูลบันทึกการสอน -</td></tr>'];
                          }
                          return pLogs.map((l) => {
                            const absNames = (l.absentStudentNames || []).filter(Boolean);
                            const absCnt = Math.max((l.absentStudentIds || []).length, absNames.length);
                            return \`<tr>
                              <td class="border border-slate-300 px-2 py-1.5 text-center font-bold">\${p.id}</td>
                              <td class="border border-slate-300 px-2 py-1.5 text-center text-[10px]">\${escapeHtml(l.periodTime || p.time)}</td>
                              <td class="border border-slate-300 px-2 py-1.5 font-bold">\${escapeHtml(l.subject)}</td>
                              <td class="border border-slate-300 px-2 py-1.5"><b>\${escapeHtml(l.teacherName)}</b>\${l.teachingType === 'substitute' ? '<span class="block text-[9px] text-amber-700">(แทน ' + escapeHtml(l.substituteForTeacherName || '') + ')</span>' : ''}</td>
                              <td class="border border-slate-300 px-2 py-1.5">\${escapeHtml(l.topic || '-')}</td>
                              <td class="border border-slate-300 px-2 py-1.5">มา \${l.presentStudents}/\${l.totalStudents}\${absCnt > 0 ? '<span class="block text-rose-600 text-[10px]">ขาด ' + absCnt + ' คน: ' + escapeHtml(absNames.join(', ')) + '</span>' : ''}</td>
                              <td class="border border-slate-300 p-1 text-center">\${l.photoUrl ? '<img src="' + l.photoUrl + '" class="w-14 h-9 object-cover mx-auto" />' : '-'}</td>
                              <td class="border border-slate-300 p-1 text-center">\${l.signatureUrl ? '<img src="' + l.signatureUrl + '" class="w-14 h-8 object-contain mx-auto" />' : '-'}</td>
                            </tr>\`;
                          });
                        }).join('')
                      : (dayLogs.length ? dayLogs.map((l) => {
                          const absNames = (l.absentStudentNames || []).filter(Boolean);
                          const absCnt = Math.max((l.absentStudentIds || []).length, absNames.length);
                          return \`<tr>
                            <td class="border border-slate-300 px-2 py-1.5 text-center font-bold">\${l.periodId}</td>
                            <td class="border border-slate-300 px-2 py-1.5 text-center text-[10px]">\${escapeHtml(l.periodTime || '-')}</td>
                            <td class="border border-slate-300 px-2 py-1.5 text-center font-bold">\${escapeHtml(l.classroomName)}</td>
                            <td class="border border-slate-300 px-2 py-1.5 font-bold">\${escapeHtml(l.subject)}</td>
                            <td class="border border-slate-300 px-2 py-1.5"><b>\${escapeHtml(l.teacherName)}</b></td>
                            <td class="border border-slate-300 px-2 py-1.5">\${escapeHtml(l.topic || '-')}</td>
                            <td class="border border-slate-300 px-2 py-1.5">มา \${l.presentStudents}/\${l.totalStudents}\${absCnt > 0 ? '<span class="block text-rose-600 text-[10px]">ขาด ' + absCnt + ' คน: ' + escapeHtml(absNames.join(', ')) + '</span>' : ''}</td>
                            <td class="border border-slate-300 p-1 text-center">\${l.photoUrl ? '<img src="' + l.photoUrl + '" class="w-14 h-9 object-cover mx-auto" />' : '-'}</td>
                            <td class="border border-slate-300 p-1 text-center">\${l.signatureUrl ? '<img src="' + l.signatureUrl + '" class="w-14 h-8 object-contain mx-auto" />' : '-'}</td>
                          </tr>\`;
                        }).join('') : '<tr><td colspan="9" class="border border-slate-300 p-4 text-center text-slate-400">- ยังไม่มีข้อมูลบันทึกการสอนในวันที่เลือก -</td></tr>')}
                  </tbody>
                </table>
              \` : \`
                <table class="w-full text-[10px] border-collapse border border-slate-400">
                  <thead>
                    <tr class="bg-slate-100 font-bold text-center">
                      <th class="border border-slate-400 px-2 py-1.5 w-24">วัน / วันที่</th>
                      \${state.periods.map((p) => \`<th class="border border-slate-400 px-1 py-1.5">คาบ \${p.id}<div class="text-[8px] font-normal">\${escapeHtml(p.time)}</div></th>\`).join('')}
                      <th class="border border-slate-400 px-1 py-1.5 w-12">รวม</th>
                    </tr>
                  </thead>
                  <tbody>
                    \${wr.days.map((d) => {
                      const dLogs = weeklyLogs.filter((l) => l.date === d.dateStr);
                      return \`<tr>
                        <td class="border border-slate-400 p-1.5 bg-slate-50 font-bold">\${escapeHtml(d.dayName)}<div class="text-[9px] font-normal">\${escapeHtml(d.shortDate)}</div></td>
                        \${state.periods.map((p) => {
                          const pLogs = dLogs.filter((l) => l.periodId === p.id);
                          if (!pLogs.length) return '<td class="border border-slate-300 p-1 text-center text-slate-300">-</td>';
                          return '<td class="border border-slate-300 p-1 align-top">' + pLogs.map((l) => {
                            const absNames = (l.absentStudentNames || []).filter(Boolean);
                            const absCnt = Math.max((l.absentStudentIds || []).length, absNames.length);
                            return '<div class="mb-1"><b>' + escapeHtml(l.subject) + '</b><div class="text-[9px]">' + escapeHtml(l.teacherName) + (roomId === 'all' ? ' (' + escapeHtml(l.classroomName) + ')' : '') + '</div><div class="text-[8px] text-blue-800">มา ' + l.presentStudents + '/' + l.totalStudents + '</div>' + (absCnt > 0 ? '<div class="text-[8px] text-rose-600">ขาด ' + absCnt + ': ' + escapeHtml(absNames.join(', ')) + '</div>' : '') + '</div>';
                          }).join('') + '</td>';
                        }).join('')}
                        <td class="border border-slate-400 p-1 text-center font-bold bg-slate-50">\${dLogs.length}</td>
                      </tr>\`;
                    }).join('')}
                  </tbody>
                </table>
              \`}

              <div class="pdf-keep-together mt-6 grid grid-cols-2 text-center text-xs items-end">
                <div class="space-y-1">
                  <p>ลงชื่อ......................................................ผู้จัดทำรายงาน</p>
                  <p class="font-bold">(\${escapeHtml(hr ? hr.name : state.config.developerName)})</p>
                  <p class="text-[11px] text-slate-600">\${escapeHtml(hr && hr.roleTitle ? hr.roleTitle : 'ครูประจำชั้น')}</p>
                </div>
                <div class="space-y-1 flex flex-col items-center">
                  <p>ลงชื่อ......................................................ผู้รับรอง</p>
                  \${APPROVER_SIG_SRC ? '<img src="' + APPROVER_SIG_SRC + '" class="-mt-8 -mb-2 h-12 object-contain" />' : ''}
                  <p class="font-bold">(\${escapeHtml(state.config.approverName)})</p>
                  <p class="text-[11px] text-slate-600">\${escapeHtml(state.config.approverPosition)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      \`;
    }

    function renderDashboard(role) {
      const filtered = getFilteredDashboardLogs();
      const d = state.dash;
      const activeRoom = role.isHomeroomOnly ? role.homeroomClassroomId : d.classroomFilter;
      const clsObj = state.classrooms.find((c) => c.id === activeRoom);
      let sumTotal = 0, sumPresent = 0, sumAbsent = 0;
      const teachersSet = new Set();
      filtered.forEach((l) => {
        sumTotal += Number(l.totalStudents || 0);
        sumPresent += Number(l.presentStudents || 0);
        sumAbsent += (l.absentStudentIds || []).length;
        if (l.teacherName) teachersSet.add(l.teacherName);
      });
      const rate = sumTotal > 0 ? Math.round((sumPresent / sumTotal) * 100) : 100;
      const detailLog = d.detailLogId
        ? state.logs.find((l) => l.id === d.detailLogId && (!role.isHomeroomOnly || l.classroomId === role.homeroomClassroomId))
        : null;

      return \`
        <div class="max-w-4xl mx-auto space-y-4 pb-24 text-xs">
          <div class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 class="text-lg font-bold text-slate-800">\${role.isHomeroomOnly && clsObj ? 'แดชบอร์ดสรุปการสอนประจำชั้น ' + escapeHtml(clsObj.name) : 'แดชบอร์ดสรุปการเข้าสอน'}</h2>
              <p class="text-slate-500">\${escapeHtml(state.config.schoolName)} • ข้อมูลซิงค์ตรงกับ Google Sheet</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" onclick="refreshLogsFromGas()" class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl border border-slate-200">รีเฟรชข้อมูลล่าสุด</button>
              <button type="button" onclick="appActions.openA4()" class="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl">\${role.isHomeroomOnly && clsObj ? 'พิมพ์รายงานห้อง ' + escapeHtml(clsObj.name) + ' (A4)' : 'พิมพ์รายงาน / PDF (A4)'}</button>
              \${state.config.spreadsheetUrl ? '<a href="' + escapeHtml(state.config.spreadsheetUrl) + '" target="_blank" class="px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl font-bold">เปิด Google Sheet</a>' : ''}
              <button type="button" onclick="appActions.exportCsv()" class="px-3 py-2 bg-slate-800 text-white font-bold rounded-xl">CSV</button>
            </div>
          </div>

          <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
            <div class="flex flex-wrap gap-1.5">
              \${[['daily','รายวัน'],['weekly','รายสัปดาห์'],['monthly','รายเดือน'],['custom','กำหนดช่วงเอง'],['all','ทั้งหมด']].map(([m, label]) => \`
                <button type="button" onclick="appActions.setDash('calendarMode', '\${m}')" class="px-3 py-1.5 rounded-xl font-bold \${d.calendarMode === m ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}">\${label}</button>
              \`).join('')}
            </div>
            <div class="flex flex-wrap items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200/70">
              \${d.calendarMode === 'daily' ? '<input type="date" value="' + escapeHtml(d.selectedDayDate) + '" onchange="appActions.setDash(\\'selectedDayDate\\', this.value)" class="px-2.5 py-1 bg-white border border-slate-300 rounded-lg font-bold" />' : ''}
              \${d.calendarMode === 'weekly' ? '<input type="date" value="' + escapeHtml(d.selectedWeekDate) + '" onchange="appActions.setDash(\\'selectedWeekDate\\', this.value)" class="px-2.5 py-1 bg-white border border-slate-300 rounded-lg font-bold" /><span class="font-bold text-blue-700">' + escapeHtml(getWeekRange(d.selectedWeekDate).label) + '</span>' : ''}
              \${d.calendarMode === 'monthly' ? '<select onchange="appActions.setDash(\\'selectedMonth\\', Number(this.value))" class="px-2 py-1 bg-white border rounded-lg font-bold">' + ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'].map((mn, i) => '<option value="' + (i+1) + '" ' + (Number(d.selectedMonth) === i+1 ? 'selected' : '') + '>' + mn + '</option>').join('') + '</select><input type="number" value="' + d.selectedYear + '" onchange="appActions.setDash(\\'selectedYear\\', Number(this.value))" class="w-20 px-2 py-1 bg-white border rounded-lg font-bold" />' : ''}
              \${d.calendarMode === 'custom' ? '<input type="date" value="' + escapeHtml(d.customStart) + '" onchange="appActions.setDash(\\'customStart\\', this.value)" class="px-2 py-1 bg-white border rounded-lg font-bold" /><span>ถึง</span><input type="date" value="' + escapeHtml(d.customEnd) + '" onchange="appActions.setDash(\\'customEnd\\', this.value)" class="px-2 py-1 bg-white border rounded-lg font-bold" />' : ''}
              <span class="ml-auto font-bold text-blue-700">ผลลัพธ์: \${filtered.length} คาบ</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="text" value="\${escapeHtml(d.search)}" oninput="state.dash.search=this.value; render();" placeholder="ค้นหาครู, เรื่องที่สอน..." class="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl" />
              <select onchange="appActions.setDash('subjectFilter', this.value)" class="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl">
                <option value="all">-- ทุกวิชาที่สอน --</option>
                \${state.subjects.map((s) => \`<option value="\${escapeHtml(s)}" \${d.subjectFilter === s ? 'selected' : ''}>\${escapeHtml(s)}</option>\`).join('')}
              </select>
              \${role.isHomeroomOnly
                ? '<div class="px-3 py-1.5 bg-indigo-50 border border-indigo-200 rounded-xl font-bold text-indigo-800">ห้องประจำชั้น: ' + escapeHtml(clsObj ? clsObj.name : '') + ' (ล็อกเฉพาะห้อง)</div>'
                : '<select onchange="appActions.setDash(\\'classroomFilter\\', this.value)" class="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold"><option value="all">-- ทุกห้องเรียน --</option>' + state.classrooms.map((c) => '<option value="' + escapeHtml(c.id) + '" ' + (d.classroomFilter === c.id ? 'selected' : '') + '>ห้อง ' + escapeHtml(c.name) + '</option>').join('') + '</select>'
              }
            </div>
          </div>

          <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm"><div class="text-slate-500">คาบสอนที่บันทึก</div><div class="text-2xl font-bold">\${filtered.length} <span class="text-xs font-normal">คาบ</span></div><div class="text-[10px] text-blue-600">ครู \${teachersSet.size} ท่าน</div></div>
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm"><div class="text-emerald-700">อัตราการเข้าเรียน</div><div class="text-2xl font-bold text-emerald-700">\${rate}%</div><div class="text-[10px] text-slate-500">\${sumPresent}/\${sumTotal} คนครั้ง</div></div>
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm"><div class="text-rose-700">ยอดนักเรียนขาดเรียน</div><div class="text-2xl font-bold text-rose-700">\${sumAbsent} <span class="text-xs font-normal">คนครั้ง</span></div></div>
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm"><div class="text-purple-700">สถานะรายงาน</div><div class="text-sm font-bold text-purple-700 pt-1">พร้อมพิมพ์ A4</div></div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div class="p-4 bg-blue-50/70 border-b border-slate-200 flex items-center justify-between">
              <h3 class="text-sm font-bold text-slate-900">ตารางสรุปรายละเอียดการสอนจริง (\${filtered.length} คาบ)</h3>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-xs text-left">
                <thead class="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    \${d.calendarMode !== 'daily' ? '<th class="px-3 py-2">วันที่</th>' : ''}
                    <th class="px-3 py-2">คาบที่</th>
                    <th class="px-3 py-2">วิชา / ห้อง</th>
                    <th class="px-3 py-2">ครูผู้สอน</th>
                    <th class="px-3 py-2">เรื่องที่สอน</th>
                    <th class="px-3 py-2">นักเรียน (มา/ขาด)</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  \${filtered.length ? filtered.map((l) => {
                    const absNames = (l.absentStudentNames || []).filter(Boolean);
                    const absCnt = Math.max((l.absentStudentIds || []).length, absNames.length);
                    return \`
                      <tr onclick="appActions.setDash('detailLogId', '\${escapeHtml(l.id)}')" class="hover:bg-blue-50/40 cursor-pointer">
                        \${d.calendarMode !== 'daily' ? '<td class="px-3 py-2.5 whitespace-nowrap">' + escapeHtml(l.date) + '</td>' : ''}
                        <td class="px-3 py-2.5 font-bold text-blue-700 whitespace-nowrap">\${escapeHtml(l.periodName)}<div class="text-[10px] text-slate-400 font-normal">\${escapeHtml(l.periodTime)}</div></td>
                        <td class="px-3 py-2.5"><div class="font-bold">\${escapeHtml(l.subject)}</div><span class="text-[10px] px-1.5 bg-blue-50 text-blue-700 rounded">ห้อง \${escapeHtml(l.classroomName)}</span></td>
                        <td class="px-3 py-2.5"><b>\${escapeHtml(l.teacherName)}</b><div class="text-[10px] \${l.teachingType === 'substitute' ? 'text-amber-700' : 'text-emerald-700'}">\${l.teachingType === 'substitute' ? 'สอนแทน ' + escapeHtml(l.substituteForTeacherName || '') : 'สอนปกติ'}</div></td>
                        <td class="px-3 py-2.5 max-w-xs truncate">\${escapeHtml(l.topic || '-')}</td>
                        <td class="px-3 py-2.5"><b class="text-emerald-700">มา \${l.presentStudents}/\${l.totalStudents}</b>\${absCnt > 0 ? '<div class="text-rose-600 text-[10px]">ขาด ' + absCnt + ': ' + escapeHtml(absNames.join(', ')) + '</div>' : ''}</td>
                      </tr>
                    \`;
                  }).join('') : '<tr><td colspan="6" class="px-4 py-8 text-center text-slate-400 italic">ยังไม่มีข้อมูลบันทึกการสอนตามเงื่อนไขที่เลือก</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>

          \${detailLog ? \`
            <div class="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
              <div class="bg-white w-full max-w-lg rounded-3xl p-5 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto">
                <div class="flex justify-between items-center border-b pb-2">
                  <h3 class="text-sm font-bold">\${escapeHtml(detailLog.subject)} • ห้อง \${escapeHtml(detailLog.classroomName)} (\${escapeHtml(detailLog.periodName)})</h3>
                  <button type="button" onclick="appActions.setDash('detailLogId', null)" class="font-bold text-slate-500">✕</button>
                </div>
                <div><b>ครูผู้สอน:</b> \${escapeHtml(detailLog.teacherName)} | <b>วันที่:</b> \${escapeHtml(detailLog.date)} (\${escapeHtml(detailLog.time)} น.)</div>
                <div class="p-3 bg-blue-50 rounded-xl"><b>เรื่องที่สอน:</b> \${escapeHtml(detailLog.topic || '-')}</div>
                <div><b>มาเรียน:</b> \${detailLog.presentStudents}/\${detailLog.totalStudents} | <b class="text-rose-600">ขาด: \${(detailLog.absentStudentIds || []).length} คน</b> \${(detailLog.absentStudentNames || []).length ? '(' + escapeHtml(detailLog.absentStudentNames.join(', ')) + ')' : ''}</div>
                \${detailLog.photoUrl ? '<img src="' + detailLog.photoUrl + '" class="w-full rounded-xl max-h-52 object-cover" />' : ''}
                \${detailLog.signatureUrl ? '<img src="' + detailLog.signatureUrl + '" class="h-20 mx-auto object-contain border rounded-xl p-2" />' : ''}
                <div class="flex justify-between pt-2 border-t">
                  <button type="button" onclick="appActions.confirmDeleteLog('\${escapeHtml(detailLog.id)}')" class="text-rose-600 font-bold">ลบบันทึกคาบนี้</button>
                  <button type="button" onclick="appActions.setDash('detailLogId', null)" class="px-4 py-1.5 bg-slate-100 rounded-xl font-bold">ปิด</button>
                </div>
              </div>
            </div>
          \` : ''}

          \${renderA4Modal(role)}
        </div>
      \`;
    }

    function renderSettings() {
      const st = state.sett;
      const roomStudents = sortStudents(state.students.filter((s) => s.classroomId === st.classId), st.studentSortBy);
      return \`
        <div class="max-w-4xl mx-auto space-y-4 pb-24 text-xs">
          <div class="flex gap-1.5 overflow-x-auto pb-1">
            \${[['students','รายชื่อนักเรียน (' + state.students.length + ')'],['teachers','รายชื่อครู (' + state.teachers.length + ')'],['sheets','Google Sheet'],['school','ข้อมูลโรงเรียน & ล้างข้อมูล']].map(([k, lbl]) => \`
              <button type="button" onclick="appActions.setSett('tab', '\${k}')" class="px-3.5 py-2 rounded-xl font-bold \${st.tab === k ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}">\${lbl}</button>
            \`).join('')}
          </div>

          \${st.tab === 'students' ? \`
            <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
              <div class="grid grid-cols-6 sm:grid-cols-9 gap-1.5">
                \${state.classrooms.map((c) => \`
                  <button type="button" onclick="appActions.setSett('classId', '\${escapeHtml(c.id)}')" class="p-2 rounded-xl border text-center \${st.classId === c.id ? 'bg-blue-600 text-white font-bold' : 'bg-slate-50 border-slate-200'}">\${escapeHtml(c.name)}</button>
                \`).join('')}
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="font-bold text-slate-800">รายชื่อนักเรียน (\${roomStudents.length} คน)</h3>
                <div class="inline-flex bg-slate-100 p-0.5 rounded-lg">
                  <button type="button" onclick="appActions.setSett('studentSortBy', 'code')" class="px-2.5 py-1 rounded font-bold \${st.studentSortBy === 'code' ? 'bg-white text-blue-700' : ''}">เรียงตามลำดับที่</button>
                  <button type="button" onclick="appActions.setSett('studentSortBy', 'name')" class="px-2.5 py-1 rounded font-bold \${st.studentSortBy === 'name' ? 'bg-white text-blue-700' : ''}">เรียงตามชื่อ (ก-ฮ)</button>
                </div>
              </div>
              <form onsubmit="appActions.addStudent(event)" class="flex gap-2">
                <input type="text" value="\${escapeHtml(st.newStudentCode)}" oninput="state.sett.newStudentCode=this.value" placeholder="เลขที่" class="w-20 px-3 py-2 border border-slate-200 rounded-xl" />
                <input type="text" value="\${escapeHtml(st.newStudentName)}" oninput="state.sett.newStudentName=this.value" placeholder="ชื่อ-นามสกุลนักเรียน" class="flex-1 px-3 py-2 border border-slate-200 rounded-xl" required />
                <button type="submit" class="px-4 py-2 bg-blue-600 text-white font-bold rounded-xl">เพิ่ม</button>
              </form>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-80 overflow-y-auto">
                \${roomStudents.map((s, idx) => \`
                  <div class="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl flex justify-between items-center">
                    <span><b>\${st.studentSortBy === 'name' ? idx + 1 : escapeHtml(s.code)}.</b> \${escapeHtml(s.name)}</span>
                    <button type="button" onclick="appActions.removeStudent('\${escapeHtml(s.id)}')" class="text-rose-600 font-bold">ลบ</button>
                  </div>
                \`).join('')}
              </div>
            </div>
          \` : ''}

          \${st.tab === 'teachers' ? \`
            <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2">
              <h3 class="font-bold text-sm">รายชื่อครูผู้สอน (\${state.teachers.length} ท่าน)</h3>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-96 overflow-y-auto">
                \${state.teachers.map((t) => \`
                  <div class="p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                    <div class="font-bold text-slate-800">\${escapeHtml(t.name)}</div>
                    <div class="text-[11px] text-slate-500">\${escapeHtml(t.homeroomClassName ? 'ครูประจำชั้น ' + t.homeroomClassName : (t.roleTitle || 'ครูผู้สอน'))}</div>
                  </div>
                \`).join('')}
              </div>
            </div>
          \` : ''}

          \${st.tab === 'sheets' ? \`
            <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
              <h3 class="font-bold text-sm">การเชื่อมโยง Google Spreadsheet</h3>
              <div class="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                <div>Spreadsheet ID: <code class="font-bold">\${escapeHtml(state.config.spreadsheetId || 'สร้างอัตโนมัติ')}</code></div>
                \${state.config.spreadsheetUrl ? '<a href="' + escapeHtml(state.config.spreadsheetUrl) + '" target="_blank" class="inline-block mt-2 px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-bold">เปิดดู Google Sheet</a>' : ''}
              </div>
              <div class="flex gap-2">
                <input type="text" value="\${escapeHtml(st.customSheetInput)}" oninput="state.sett.customSheetInput=this.value" placeholder="วาง Google Sheet URL หรือ Spreadsheet ID อื่นเพื่อเปลี่ยนปลายทาง..." class="flex-1 px-3 py-2 border border-slate-200 rounded-xl" />
                <button type="button" onclick="appActions.connectSheet()" class="px-4 py-2 bg-blue-600 text-white font-bold rounded-xl">เชื่อมต่อชีต</button>
              </div>
            </div>
          \` : ''}

          \${st.tab === 'school' ? \`
            <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-4">
              <form onsubmit="appActions.saveSchoolCfg(event)" class="space-y-2.5">
                <h3 class="font-bold text-sm">ข้อมูลโรงเรียนและผู้รับรองรายงาน</h3>
                <input name="schoolName" value="\${escapeHtml(state.config.schoolName)}" class="w-full px-3 py-2 border border-slate-200 rounded-xl" placeholder="ชื่อโรงเรียน" />
                <input name="subDistrict" value="\${escapeHtml(state.config.subDistrict)}" class="w-full px-3 py-2 border border-slate-200 rounded-xl" placeholder="หน่วยงานต้นสังกัด" />
                <div class="grid grid-cols-2 gap-2">
                  <input name="currentSemester" value="\${escapeHtml(state.config.currentSemester)}" class="px-3 py-2 border border-slate-200 rounded-xl" placeholder="ภาคเรียน" />
                  <input name="academicYear" value="\${escapeHtml(state.config.academicYear)}" class="px-3 py-2 border border-slate-200 rounded-xl" placeholder="ปีการศึกษา" />
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <input name="approverName" value="\${escapeHtml(state.config.approverName)}" class="px-3 py-2 border border-slate-200 rounded-xl" placeholder="ชื่อผู้รับรอง" />
                  <input name="approverPosition" value="\${escapeHtml(state.config.approverPosition)}" class="px-3 py-2 border border-slate-200 rounded-xl" placeholder="ตำแหน่งผู้รับรอง" />
                </div>
                <button type="submit" class="px-4 py-2 bg-blue-600 text-white font-bold rounded-xl">บันทึกข้อมูลโรงเรียน</button>
              </form>
              <div class="pt-3 border-t border-slate-100">
                \${st.confirmClearOpen ? \`
                  <div class="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between gap-2">
                    <span class="font-bold text-rose-800">ยืนยันล้างประวัติการสอนทั้งหมด (\${state.logs.length} คาบ) ทั้งในระบบและ Google Sheet?</span>
                    <div class="flex gap-2">
                      <button type="button" onclick="appActions.clearLogsAll()" class="px-3 py-1.5 bg-rose-600 text-white rounded-lg font-bold">ยืนยันล้างทันที</button>
                      <button type="button" onclick="appActions.setSett('confirmClearOpen', false)" class="px-3 py-1.5 bg-white border rounded-lg">ยกเลิก</button>
                    </div>
                  </div>
                \` : \`
                  <button type="button" onclick="appActions.setSett('confirmClearOpen', true)" class="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl">ล้างบันทึกการสอนทั้งหมด (ในแอป + Google Sheet)</button>
                \`}
              </div>
            </div>
          \` : ''}
        </div>
      \`;
    }

    function render() {
      const root = document.getElementById('app');
      if (state.isBooting) {
        root.innerHTML = '<div class="min-h-screen flex items-center justify-center"><div class="text-center space-y-2"><div class="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div><div class="text-sm font-bold text-slate-700">กำลังเชื่อมต่อ Google Apps Script & Google Sheet...</div></div></div>';
        return;
      }
      if (!state.userEmail) {
        root.innerHTML = renderLogin();
        return;
      }

      const role = getUserRole();
      if (!role.isAdmin && !role.isHomeroomTeacher && (state.currentTab === 'dashboard' || state.currentTab === 'settings')) {
        state.currentTab = 'form';
      } else if (!role.isAdmin && state.currentTab === 'settings') {
        state.currentTab = 'dashboard';
      }

      const sl = state.summaryModalLog;

      root.innerHTML = \`
        <header class="no-print sticky top-0 z-40 bg-white border-b border-slate-200 shadow-xs">
          <div class="max-w-4xl mx-auto px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              \${SCHOOL_LOGO_SRC ? '<img src="' + SCHOOL_LOGO_SRC + '" class="w-8 h-8 object-contain" />' : ''}
              <div>
                <div class="text-xs font-bold text-slate-900">ระบบบันทึกการสอน</div>
                <div class="text-[10px] text-slate-500">\${escapeHtml(state.teacherName)} • \${escapeHtml(state.userEmail)}</div>
              </div>
            </div>
            <div class="flex items-center gap-1 text-xs">
              <button type="button" onclick="appActions.setTab('form')" class="px-3 py-1.5 rounded-xl font-bold \${state.currentTab === 'form' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}">บันทึกการสอน</button>
              <button type="button" onclick="appActions.setTab('history')" class="px-3 py-1.5 rounded-xl font-bold \${state.currentTab === 'history' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}">ประวัติของฉัน</button>
              \${(role.isAdmin || role.isHomeroomTeacher) ? '<button type="button" onclick="appActions.setTab(\\'dashboard\\')" class="px-3 py-1.5 rounded-xl font-bold ' + (state.currentTab === 'dashboard' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100') + '">แดชบอร์ด</button>' : ''}
              \${role.isAdmin ? '<button type="button" onclick="appActions.setTab(\\'settings\\')" class="px-3 py-1.5 rounded-xl font-bold ' + (state.currentTab === 'settings' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100') + '">ตั้งค่า</button>' : ''}
              <button type="button" onclick="appActions.logout()" class="px-2.5 py-1.5 rounded-xl text-rose-600 font-bold hover:bg-rose-50">ออก</button>
            </div>
          </div>
        </header>

        <main class="px-3 pt-4">
          \${state.currentTab === 'form' ? renderForm(role) : ''}
          \${state.currentTab === 'history' ? renderHistory(role) : ''}
          \${state.currentTab === 'dashboard' ? renderDashboard(role) : ''}
          \${state.currentTab === 'settings' && role.isAdmin ? renderSettings() : ''}
        </main>

        \${sl ? \`
          <div class="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div class="bg-white w-full max-w-md rounded-3xl p-6 shadow-2xl space-y-3 text-center text-xs">
              <div class="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 font-bold text-xl flex items-center justify-center mx-auto">✓</div>
              <h3 class="text-base font-bold text-slate-900">บันทึกการสอนสำเร็จ!</h3>
              <p class="text-slate-600">\${escapeHtml(sl.subject)} • ห้อง \${escapeHtml(sl.classroomName)} • \${escapeHtml(sl.periodName)}</p>
              <p class="text-emerald-700 font-semibold">บันทึกลง Google Sheet แล้ว (มา \${sl.presentStudents}/\${sl.totalStudents} คน)</p>
              <button type="button" onclick="appActions.closeSummaryModal()" class="w-full py-2.5 bg-blue-600 text-white font-bold rounded-xl">ปิดหน้าต่าง</button>
            </div>
          </div>
        \` : ''}

        \${state.toast ? \`
          <div class="no-print fixed bottom-5 right-5 z-50 px-4 py-3 rounded-2xl shadow-xl text-xs font-bold text-white \${state.toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'}">
            \${escapeHtml(state.toast.msg)}
          </div>
        \` : ''}
      \`;

      if (state.currentTab === 'form' && state.userEmail) {
        bindSignatureCanvas();
      }
    }

    bootFromGas();
  </script>
</body>
</html>
`;
}
