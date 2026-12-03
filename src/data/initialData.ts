import { Period, Classroom, Student, Teacher, AppConfig } from '../types';

export const DEFAULT_PERIODS: Period[] = [
  { id: 1, name: 'คาบที่ 1', time: '08.10-08.40', startTime: '08:10', endTime: '08:40' },
  { id: 2, name: 'คาบที่ 2', time: '08.40-09.30', startTime: '08:40', endTime: '09:30' },
  { id: 3, name: 'คาบที่ 3', time: '09.30-10.20', startTime: '09:30', endTime: '10:20' },
  { id: 4, name: 'คาบที่ 4', time: '10.20-11.10', startTime: '10:20', endTime: '11:10' },
  { id: 5, name: 'คาบที่ 5', time: '11.10-12.00', startTime: '11:10', endTime: '12:00' },
  { id: 6, name: 'คาบที่ 6', time: '13.10-14.00', startTime: '13:10', endTime: '14:00' },
  { id: 7, name: 'คาบที่ 7', time: '14.00-14.50', startTime: '14:00', endTime: '14:50' },
  { id: 8, name: 'คาบที่ 8', time: '14.50-15.40', startTime: '14:50', endTime: '15:40' },
];

export const SUBJECTS_SCHEMA_VERSION = '2026-12-02-v4';

export const DEFAULT_SUBJECTS: string[] = [
  'ภาษาไทย',
  'คณิตศาสตร์',
  'วิทยาศาสตร์',
  'วิทยาการคำนวณ',
  'การออกแบบและเทคโนโลยี',
  'ประวัติศาสตร์',
  'สังคมศึกษา',
  'สุขศึกษา/พลศึกษา',
  'สุขศึกษา',
  'พลศึกษา',
  'ศิลปะ',
  'การงานอาชีพ',
  'ภาษาอังกฤษ',
  'ภาษาอังกฤษเสริม',
  'อัล-กุรฺอาน',
  'อัล-หะดีษ',
  'อัล-อะกีดะห์',
  'อัล-ฟิกฮฺ',
  'อัต-ตารีค',
  'อัล-อัคลาก',
  'ภาษาอาหรับ',
  'ภาษามลายู',
  'โฮมรูม',
];

// ป.1 ถึง ม.3 แต่ละชั้นมี 2 ห้อง (1/1 และ 1/2) รวม 18 ห้อง พร้อมกำหนดครูประจำชั้นอย่างเป็นทางการ
export const DEFAULT_CLASSROOMS: Classroom[] = [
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

export const DEFAULT_TEACHERS: Teacher[] = [
  { id: 't-admin', name: 'นายลุกมาน ดอเลาะ', email: 'lukmarn.doloh@bangmaruad.ac.th', roleTitle: 'รองผู้อำนวยการโรงเรียนบ้านบางมะรวด' },
  { id: 't-01', name: 'อาฟีฟะห์ อาลีแก', email: 'afeefah.ale@bangmaruad.ac.th' },
  { id: 't-02', name: 'นายฮัสสัน ฮาแว', email: 'hassan.haw@bangmaruad.ac.th', homeroomClassroomId: 'm3_2', homeroomClassName: 'ม.3/2', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 3/2' },
  { id: 't-03', name: 'นูรียัน แมเราะ', email: 'nureeyan.mar@bangmaruad.ac.th' },
  { id: 't-04', name: 'นางสาวอิลฮัม สแลแม', email: 'ilham.sla@bangmaruad.ac.th', homeroomClassroomId: 'p4_2', homeroomClassName: 'ป.4/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 4/2' },
  { id: 't-05', name: 'นางสาวญาณี กาดเส็น', email: 'yanee.kad@bangmaruad.ac.th', homeroomClassroomId: 'm1_1', homeroomClassName: 'ม.1/1', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 1/1' },
  { id: 't-06', name: 'นางสาวรอฮานิ่ง สะดียามู', email: 'rahaning.sdi@bangmaruad.ac.th', homeroomClassroomId: 'm1_2', homeroomClassName: 'ม.1/2', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 1/2' },
  { id: 't-07', name: 'นางสาวนุรซีกีน เพชรเบ็ญวาฮับ', email: 'nursikin.pea@bangmaruad.ac.th', homeroomClassroomId: 'm3_1', homeroomClassName: 'ม.3/1', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 3/1' },
  { id: 't-08', name: 'นางซอฟียะห์ เจ๊ะสนิ', email: 'sofeeyah.jek@bangmaruad.ac.th', homeroomClassroomId: 'p5_1', homeroomClassName: 'ป.5/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 5/1' },
  { id: 't-09', name: 'ซาปียะห์ ดือราฮิง', email: 'sapeeyah.der@bangmaruad.ac.th' },
  { id: 't-10', name: 'จามรี ถาวรสุข', email: 'jammaree.tha@bangmaruad.ac.th' },
  { id: 't-11', name: 'ไลลา สะดี', email: 'laila.sad@bangmaruad.ac.th' },
  { id: 't-12', name: 'ฟัรฮาม เจ๊ะแม', email: 'farham.che@bangmaruad.ac.th' },
  { id: 't-13', name: 'ฟารีดา ยูนุ', email: 'fareeda.yun@bangmaruad.ac.th' },
  { id: 't-14', name: 'นางสาวรอยดา อับดุลลาเต๊ะ', email: 'royda.abd@bangmaruad.ac.th', homeroomClassroomId: 'p6_1', homeroomClassName: 'ป.6/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 6/1' },
  { id: 't-15', name: 'นางสาวซาวาด๊ะ แยนา', email: 'sawadah.yae@bangmaruad.ac.th', homeroomClassroomId: 'm2_1', homeroomClassName: 'ม.2/1', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 2/1' },
  { id: 't-16', name: 'นากีบะห์ ปียา', email: 'nakeebah.pee@bangmaruad.ac.th' },
  { id: 't-17', name: 'นางสาวอาวาตีฟ เจะอาแว', email: 'awatif.che@bangmaruad.ac.th', homeroomClassroomId: 'p6_2', homeroomClassName: 'ป.6/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 6/2' },
  { id: 't-18', name: 'นางสาวนูรมา ดอเลาะ', email: 'nurma.dol@bangmaruad.ac.th', homeroomClassroomId: 'p3_1', homeroomClassName: 'ป.3/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 3/1' },
  { id: 't-19', name: 'นารีมะห์ สาและ', email: 'nareemah.sal@bangmaruad.ac.th' },
  { id: 't-20', name: 'ฟาดีละห์ นิสะนิ', email: 'fadeelah.nis@bangmaruad.ac.th' },
  { id: 't-21', name: 'นูรีซา บือซา', email: 'nurisa.bes@bangmaruad.ac.th' },
  { id: 't-22', name: 'มูหัมมัดซากี ตาเฮร์', email: 'muhammadsakee.tah@bangmaruad.ac.th' },
  { id: 't-23', name: 'นางซียานุง อาลี', email: 'siyanung.all@bangmaruad.ac.th', homeroomClassroomId: 'm2_2', homeroomClassName: 'ม.2/2', roleTitle: 'ครูประจำชั้นมัธยมศึกษาปีที่ 2/2' },
  { id: 't-24', name: 'สารีปะ มามะ', email: 'saripah.mam@bangmaruad.ac.th' },
  { id: 't-25', name: 'นูรีซา อาแว', email: 'nureesa.awa@bangmaruad.ac.th' },
  { id: 't-26', name: 'อัซรีนา ดือราแม', email: 'asreena.der@bangmaruad.ac.th' },
  { id: 't-27', name: 'นางรูฮายา ยะเอ๊ะ', email: 'ruhaya.ya-@bangmaruad.ac.th', homeroomClassroomId: 'p1_1', homeroomClassName: 'ป.1/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 1/1' },
  { id: 't-28', name: 'ลาตีฟะห์ ลาเตะ', email: 'lateefah.lat@bangmaruad.ac.th' },
  { id: 't-29', name: 'นางสาวนูรฟาตีฮะห์ ยาโฮะ', email: 'nurfateehah.yah@bangmaruad.ac.th', homeroomClassroomId: 'p1_2', homeroomClassName: 'ป.1/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 1/2' },
  { id: 't-30', name: 'มารีแย ปูแล', email: 'mareeyae.pul@bangmaruad.ac.th' },
  { id: 't-31', name: 'นางนูไฮนี เจ๊ะมะสาแล', email: 'nuhainee.che@bangmaruad.ac.th', homeroomClassroomId: 'p2_2', homeroomClassName: 'ป.2/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 2/2' },
  { id: 't-32', name: 'นางสาวซากีนะ อาลีเยาะ', email: 'sakeenah.ale@bangmaruad.ac.th', homeroomClassroomId: 'p2_1', homeroomClassName: 'ป.2/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 2/1' },
  { id: 't-33', name: 'สุไรนี สามะ', email: 'surainee.sam@bangmaruad.ac.th' },
  { id: 't-34', name: 'อัฮหมัดฟารูก เมาสู', email: 'ahmadfaruk.mao@bangmaruad.ac.th' },
  { id: 't-36', name: 'นูรุนนูฮา มะเยะ', email: 'nurulnuha.may@bangmaruad.ac.th' },
  { id: 't-37', name: 'นูรเรีย มะหนิ', email: 'nurria.mah@bangmaruad.ac.th' },
  { id: 't-38', name: 'ซาบือรี เถาะ', email: 'saberi.tho@bangmaruad.ac.th' },
  { id: 't-39', name: 'นางสาวนูรุลซัลวา กาเราะ', email: 'nurulsalwa.kar@bangmaruad.ac.th', homeroomClassroomId: 'p5_2', homeroomClassName: 'ป.5/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 5/2' },
  { id: 't-40', name: 'นางสาวโสรายา มะแซ', email: 'soraya.mas@bangmaruad.ac.th', homeroomClassroomId: 'p4_1', homeroomClassName: 'ป.4/1', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 4/1' },
  { id: 't-41', name: 'นายมัรวาน ดอเลาะ', email: 'marwan.dol@bangmaruad.ac.th', homeroomClassroomId: 'p3_2', homeroomClassName: 'ป.3/2', roleTitle: 'ครูประจำชั้นประถมศึกษาปีที่ 3/2' },
  { id: 't-42', name: 'มาหามะอามิน เจ๊ะเห็ง', email: 'mahamaharmin.jeh@bangmaruad.ac.th' },
  { id: 't-43', name: 'นูรีซัน เตาะสาตู', email: 'nureezan.toh@bangmaruad.ac.th' },
  { id: 't-44', name: 'อามานี ซากา', email: 'amanee.sak@bangmaruad.ac.th' },
];

const BLOCKED_CORE_NAMES = new Set([
  'นูรีซัน เจ๊ะมามะ',
  'อับดุลรอฮิม ยูโซะ',
  'ฟาฏิมะฮ์ วาเด็ง',
  'มูฮัมหมัด ซาและ',
  'ซูไฮลา ดอเลาะ',
  'ฮากีม สาแลแม',
  'โสรายา มะแซช',
]);

export function isBlockedPersonName(name?: string): boolean {
  if (!name) return false;
  const trimmed = name.trim().replace(/\s+/g, ' ');
  const normalized = trimmed
    .replace(/^(นางสาว|นาง|นาย|ว่าที่ร้อยตรี|ดร\.|ครู|เด็กชาย|เด็กหญิง)\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return BLOCKED_CORE_NAMES.has(normalized) || BLOCKED_CORE_NAMES.has(trimmed);
}

export function filterBlockedPeople<T extends { name?: string }>(list: T[]): T[] {
  if (!Array.isArray(list)) return [];
  return list.filter((item) => item && !isBlockedPersonName(item.name));
}

export type StudentSortBy = 'code' | 'name';

export function stripStudentTitlePrefix(name?: string): string {
  if (!name) return '';
  return name
    .trim()
    .replace(/^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นาย|นางสาว|นาง)\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const MALFORMED_CODE_PREFIX_REGEX = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นาย|นางสาว|นาง)$/i;
const LEGACY_POLLUTED_ID_REGEX = /^s-1794(21318|4888|4889)/;

/**
 * Deduplicate student roster per classroom:
 * - Removes blocked names and malformed CSV rows (where title prefix was stored in `code`)
 * - Removes legacy polluted sample/duplicate batches when official `s_` records are present
 * - Deduplicates within each classroom by normalized name (stripping Thai prefixes), preferring official `s_` entries
 */
export function deduplicateStudents(list: Student[]): Student[] {
  if (!Array.isArray(list)) return [];
  const hasOfficial = list.some((s) => s && typeof s.id === 'string' && s.id.startsWith('s_'));
  const map = new Map<string, Student>();

  for (const s of list) {
    if (!s || !s.name || !s.classroomId) continue;
    if (isBlockedPersonName(s.name)) continue;

    const cleanCode = String(s.code || '').trim();
    if (MALFORMED_CODE_PREFIX_REGEX.test(cleanCode)) continue;

    if (hasOfficial && typeof s.id === 'string' && LEGACY_POLLUTED_ID_REGEX.test(s.id)) {
      continue;
    }

    const baseName = stripStudentTitlePrefix(s.name).toLowerCase();
    if (!baseName) continue;

    const key = `${s.classroomId}::${baseName}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        ...s,
        code: cleanCode,
        name: s.name.trim().replace(/\s+/g, ' '),
      });
    } else {
      const candidateOfficial = typeof s.id === 'string' && s.id.startsWith('s_') && !s.id.startsWith('s_manual_');
      const existingOfficial =
        typeof existing.id === 'string' && existing.id.startsWith('s_') && !existing.id.startsWith('s_manual_');

      if (candidateOfficial && !existingOfficial) {
        map.set(key, {
          ...s,
          code: cleanCode,
          name: s.name.trim().replace(/\s+/g, ' '),
        });
      }
    }
  }

  return Array.from(map.values());
}

/**
 * Sort students in a classroom by order/code ('code') or Thai alphabetical name ('name').
 */
export function sortClassroomStudents(list: Student[], sortBy: StudentSortBy = 'code'): Student[] {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    if (sortBy === 'name') {
      const nameA = stripStudentTitlePrefix(a.name);
      const nameB = stripStudentTitlePrefix(b.name);
      const cmp = nameA.localeCompare(nameB, 'th');
      if (cmp !== 0) return cmp;
      const fullCmp = (a.name || '').localeCompare(b.name || '', 'th');
      if (fullCmp !== 0) return fullCmp;
    }

    const numA = parseInt(String(a.code || '').replace(/\D/g, ''), 10);
    const numB = parseInt(String(b.code || '').replace(/\D/g, ''), 10);
    if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
      return numA - numB;
    }
    const codeCmp = String(a.code || '').localeCompare(String(b.code || ''), 'th');
    if (codeCmp !== 0) return codeCmp;
    return stripStudentTitlePrefix(a.name).localeCompare(stripStudentTitlePrefix(b.name), 'th');
  });
}

const CLASSROOM_ORDER_MAP = new Map<string, number>(
  DEFAULT_CLASSROOMS.map((c, idx) => [c.id, idx])
);

/**
 * Sort teachers so homeroom teachers always appear first (ordered by classroom ป.1/1 - ม.3/2),
 * followed by general teachers.
 */
export function sortTeachersHomeroomFirst(list: Teacher[]): Teacher[] {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const aIsHomeroom = Boolean(a.homeroomClassroomId);
    const bIsHomeroom = Boolean(b.homeroomClassroomId);
    if (aIsHomeroom !== bIsHomeroom) {
      return aIsHomeroom ? -1 : 1;
    }
    if (aIsHomeroom && bIsHomeroom) {
      const orderA = CLASSROOM_ORDER_MAP.get(a.homeroomClassroomId!) ?? 999;
      const orderB = CLASSROOM_ORDER_MAP.get(b.homeroomClassroomId!) ?? 999;
      if (orderA !== orderB) return orderA - orderB;
    }
    return 0;
  });
}

function normalizeTeacherBaseName(name: string): string {
  return name
    .replace(/^(นางสาว|นาง|นาย|ว่าที่ร้อยตรี|ดร\.|ครู)/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const DEFAULT_TEACHER_BY_ID = new Map<string, Teacher>(DEFAULT_TEACHERS.map((t) => [t.id, t]));
const DEFAULT_TEACHER_BY_CLEAN_NAME = new Map<string, Teacher>(
  DEFAULT_TEACHERS.map((t) => [normalizeTeacherBaseName(t.name), t])
);
const DEFAULT_TEACHER_NAME_BY_EMAIL = new Map<string, string>(
  DEFAULT_TEACHERS.filter((t) => Boolean(t.email)).map((t) => [t.email!.toLowerCase().trim(), t.name])
);

export function resolveOfficialThaiTeacherNameByEmail(email?: string): string | undefined {
  if (!email) return undefined;
  return DEFAULT_TEACHER_NAME_BY_EMAIL.get(email.toLowerCase().trim());
}

/**
 * Deduplicate teachers list:
 * Strips title prefixes (นางสาว, นาง, นาย, ครู) to find duplicates.
 * Filters out removed/blocked names, enriches official @bangmaruad.ac.th emails,
 * prioritizes homeroom teacher entries, and orders homeroom teachers before general teachers.
 */
export function deduplicateTeachers(list: Teacher[]): Teacher[] {
  if (!Array.isArray(list)) return [];
  const map = new Map<string, Teacher>();

  for (const rawTeacher of list) {
    if (!rawTeacher || !rawTeacher.name || isBlockedPersonName(rawTeacher.name)) continue;
    const cleanName = normalizeTeacherBaseName(rawTeacher.name);
    const defaultMatch = DEFAULT_TEACHER_BY_ID.get(rawTeacher.id) || DEFAULT_TEACHER_BY_CLEAN_NAME.get(cleanName);
    const t: Teacher = {
      ...rawTeacher,
      email: rawTeacher.email?.trim() || defaultMatch?.email || undefined,
    };

    const existing = map.get(cleanName);
    if (!existing) {
      map.set(cleanName, t);
    } else {
      const mergedSignature = existing.signatureUrl || t.signatureUrl;
      const mergedEmail = existing.email || t.email;
      // If candidate is a homeroom teacher and existing is not, prioritize homeroom teacher!
      if (t.homeroomClassroomId && !existing.homeroomClassroomId) {
        map.set(cleanName, { ...t, email: mergedEmail, signatureUrl: mergedSignature });
      } else if (!existing.homeroomClassroomId && !t.homeroomClassroomId) {
        if ((t.email || t.roleTitle) && (!existing.email && !existing.roleTitle)) {
          map.set(cleanName, { ...t, email: mergedEmail, signatureUrl: mergedSignature });
        } else {
          map.set(cleanName, { ...existing, email: mergedEmail, signatureUrl: mergedSignature });
        }
      } else {
        map.set(cleanName, { ...existing, email: mergedEmail, signatureUrl: mergedSignature });
      }
    }
  }

  return sortTeachersHomeroomFirst(Array.from(map.values()));
}

export { DEFAULT_STUDENTS } from './studentsData';

export const DEFAULT_CONFIG: AppConfig = {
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
