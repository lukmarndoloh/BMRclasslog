export interface Period {
  id: number;
  name: string; // e.g. "คาบที่ 1"
  time: string; // e.g. "08.10-08.40"
  startTime: string; // "08:10"
  endTime: string;   // "08:40"
}

export interface Student {
  id: string;
  code: string; // เลขที่ เช่น 01, 02
  name: string; // ชื่อ-นามสกุล
  classroomId: string;
}

export interface Teacher {
  id: string;
  name: string; // ชื่อ-นามสกุลครู เช่น นายลุกมาน ดอเลาะ
  email?: string; // เช่น lukmarn.doloh@bangmaruad.ac.th
  homeroomClassroomId?: string; // รหัสห้องที่ประจำชั้น เช่น 'm1_1'
  homeroomClassName?: string; // ชื่อห้อง เช่น 'ม.1/1'
  roleTitle?: string; // เช่น ครูประจำชั้นมัธยมศึกษาปีที่ 1/1
  signatureUrl?: string; // Data URL รูปลายเซ็นครู (PNG/JPG)
}

export interface Classroom {
  id: string;
  name: string; // เช่น ป.1/1, ป.1/2, ..., ม.3/2
  grade: string; // เช่น ป.1, ป.2, ..., ม.3
  room: string;  // เช่น 1, 2
  homeroomTeacherName?: string; // ชื่อครูประจำชั้น
}

export interface TeachingLog {
  id: string;
  createdAt: string; // ISO string
  updatedAt?: string; // ISO string when edited/updated
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  periodId: number;
  periodName: string;
  periodTime: string;
  teachingType: 'normal' | 'substitute'; // สอนปกติ หรือ สอนแทน
  substituteForTeacherName?: string; // ระบุชื่อครูที่สอนแทน (กรณีสอนแทน)
  subject: string;
  classroomId: string;
  classroomName: string;
  teacherName: string;
  teacherEmail?: string;
  totalStudents: number;
  presentStudents: number;
  absentStudentIds: string[];
  absentStudentNames: string[];
  topic: string; // หัวข้อเรื่องที่สอน (Topic)
  photoUrl: string; // Base64 data URL ภาพถ่ายบรรยากาศในห้องเรียน
  signatureUrl: string; // Base64 data URL ลายเซ็นครูผู้สอน
  syncedToGoogleSheets: boolean;
  googleSheetsRowId?: number;
  isDeleted?: boolean;
  deletedAt?: string;
  sheetDeletePending?: boolean;
}

export interface DeletedLogTombstone {
  id: string;
  deletedAt: string;
  sheetDeleted: boolean;
  classroomName?: string;
}

export interface AppConfig {
  schoolName: string;
  subDistrict: string; // สำนักงานเขตพื้นที่การศึกษาประถมศึกษาปัตตานี เขต 1
  developerName: string; // นายลุกมาน ดอเลาะ
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetName: string;
  adminPin: string;
  currentSemester: string;
  academicYear: string;
  allowedDomain: string;
  approverName?: string; // เช่น นายลุกมาน ดอเลาะ
  approverPosition?: string; // เช่น รองผู้อำนวยการโรงเรียนบ้านบางมะรวด
  approverSignatureUrl?: string; // ลายเซ็นผู้รับรอง
  logsClearedAt?: string;
  subjects?: string[];
  subjectsVersion?: string;
  periods?: Period[];
  classrooms?: Classroom[];
  dataVersion?: string;
  studentRosterUpdatedAt?: string;
  teachersUpdatedAt?: string;
}
