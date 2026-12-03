import { TeachingLog, Classroom, Period, Student } from '../types';
import { DEFAULT_CLASSROOMS, DEFAULT_PERIODS } from '../data/initialData';

export const MEDIA_SHEET_NAME = 'สื่อหลักฐาน';
export const MEDIA_SHEET_HEADERS = [
  'รหัสบันทึก (Log ID)',
  'รูปถ่ายบรรยากาศ (Photo Data)',
  'ลายเซ็นครู (Signature Data)',
  'อัปเดตล่าสุด (Updated At)',
];

export const SHEET_HEADERS = [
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
];

// Short-lived in-memory cache of sheet tab titles -> sheetId per spreadsheet
const tabCache = new Map<string, { fetchedAt: number; tabs: Map<string, number> }>();
const TAB_CACHE_TTL_MS = 60_000;

export function invalidateSheetTabCache(spreadsheetId?: string): void {
  if (spreadsheetId) {
    tabCache.delete(spreadsheetId);
  } else {
    tabCache.clear();
  }
}

export function resolveClassroomSheetTabName(
  log: Pick<TeachingLog, 'classroomId' | 'classroomName'>
): string | null {
  const direct = (log.classroomName || '').trim();
  if (direct) return direct;
  const matched = DEFAULT_CLASSROOMS.find((c) => c.id === log.classroomId);
  return matched ? matched.name : null;
}

function formatA1SheetPrefix(sheetName: string): string {
  const escaped = sheetName.replace(/'/g, "''");
  return `'${escaped}'`;
}

function buildSheetRange(sheetName: string, rangePart: string): string {
  return encodeURIComponent(`${formatA1SheetPrefix(sheetName)}!${rangePart}`);
}

function buildSheetsApiError(fallbackMessage: string, status: number, errorData?: any): Error {
  const err = new Error(errorData?.error?.message || `${fallbackMessage} (Status: ${status})`) as Error & {
    status?: number;
  };
  err.status = status;
  return err;
}

async function fetchSpreadsheetTabs(
  accessToken: string,
  spreadsheetId: string,
  forceRefresh = false
): Promise<Map<string, number>> {
  const cached = tabCache.get(spreadsheetId);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < TAB_CACHE_TTL_MS) {
    return cached.tabs;
  }

  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets(properties(sheetId,title))`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!metaRes.ok) {
    const errorData = await metaRes.json().catch(() => ({}));
    throw buildSheetsApiError('ไม่สามารถอ่านข้อมูลโครงสร้าง Google Sheet', metaRes.status, errorData);
  }

  const meta = await metaRes.json();
  const tabs = new Map<string, number>();
  if (Array.isArray(meta.sheets)) {
    for (const s of meta.sheets) {
      const title = s?.properties?.title;
      const sheetId = s?.properties?.sheetId;
      if (typeof title === 'string' && typeof sheetId === 'number') {
        tabs.set(title, sheetId);
      }
    }
  }
  tabCache.set(spreadsheetId, { fetchedAt: Date.now(), tabs });
  return tabs;
}

export async function ensureSheetTabsExist(
  accessToken: string,
  spreadsheetId: string,
  requiredTabNames: string[]
): Promise<Map<string, number>> {
  const uniqueRequested = Array.from(
    new Set(requiredTabNames.map((n) => (n || '').trim()).filter(Boolean))
  );
  if (uniqueRequested.length === 0) {
    return fetchSpreadsheetTabs(accessToken, spreadsheetId);
  }

  let tabs = await fetchSpreadsheetTabs(accessToken, spreadsheetId);
  let missing = uniqueRequested.filter((name) => !tabs.has(name));
  if (missing.length === 0) return tabs;

  // Refresh once in case another teacher created the tab moments ago
  tabs = await fetchSpreadsheetTabs(accessToken, spreadsheetId, true);
  missing = uniqueRequested.filter((name) => !tabs.has(name));
  if (missing.length === 0) return tabs;

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: {
                frozenRowCount: 1,
              },
            },
          },
        })),
      }),
    }
  );

  if (!batchRes.ok) {
    const errorData = await batchRes.json().catch(() => ({}));
    // Ignore "already exists" race if another teacher just added it, then re-fetch
    const msg = String(errorData?.error?.message || '');
    if (!msg.toLowerCase().includes('already exists')) {
      throw buildSheetsApiError('ไม่สามารถสร้างแผ่นชีตห้องเรียนใน Google Sheet', batchRes.status, errorData);
    }
  }

  // Write headers (A1:Q1) for all newly added tabs in a single values:batchUpdate call
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: missing.map((title) => ({
          range: `${formatA1SheetPrefix(title)}!A1:Q1`,
          values: [SHEET_HEADERS],
        })),
      }),
    }
  );

  return fetchSpreadsheetTabs(accessToken, spreadsheetId, true);
}

export async function createNewSpreadsheet(
  accessToken: string,
  title = 'บันทึกการสอนคุณครู - โรงเรียนบ้านบางมะรวด',
  summarySheetName = 'บันทึกการสอน',
  classroomNames: string[] = DEFAULT_CLASSROOMS.map((c) => c.name)
): Promise<{ id: string; url: string }> {
  const allTabTitles = Array.from(
    new Set([summarySheetName, ...classroomNames].map((n) => n.trim()).filter(Boolean))
  );

  const response = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title,
      },
      sheets: allTabTitles.map((tabTitle) => ({
        properties: {
          title: tabTitle,
          gridProperties: {
            frozenRowCount: 1,
          },
        },
      })),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`สร้าง Google Sheets ไม่สำเร็จ: ${errorText}`);
  }

  const data = await response.json();
  const spreadsheetId = data.spreadsheetId;

  // Cache created tabs immediately
  const tabs = new Map<string, number>();
  if (Array.isArray(data.sheets)) {
    for (const s of data.sheets) {
      if (typeof s?.properties?.title === 'string' && typeof s?.properties?.sheetId === 'number') {
        tabs.set(s.properties.title, s.properties.sheetId);
      }
    }
  }
  tabCache.set(spreadsheetId, { fetchedAt: Date.now(), tabs });

  // Populate A1:Q1 headers on all 19 tabs (summary + 18 classrooms) in 1 batch call
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: allTabTitles.map((tabTitle) => ({
          range: `${formatA1SheetPrefix(tabTitle)}!A1:Q1`,
          values: [SHEET_HEADERS],
        })),
      }),
    }
  );

  return {
    id: spreadsheetId,
    url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

export function formatTeachingLogRow(log: TeachingLog): (string | number)[] {
  const absentListStr = log.absentStudentNames.length > 0 ? log.absentStudentNames.join(', ') : '- ไม่มี -';
  const hasPhotoStr = log.photoUrl ? 'มีภาพถ่ายบรรยากาศ' : 'ไม่มีภาพ';
  const hasSignatureStr = log.signatureUrl ? 'มีลายเซ็นดิจิทัล' : 'ไม่มีลายเซ็น';
  const teachingTypeStr = log.teachingType === 'substitute'
    ? `สอนแทน ${log.substituteForTeacherName ? `(แทน ${log.substituteForTeacherName})` : ''}`
    : 'สอนปกติ';

  return [
    log.date,
    log.time,
    log.periodName,
    log.periodTime,
    teachingTypeStr,
    log.subject,
    log.classroomName,
    log.teacherName,
    log.teacherEmail || '-',
    log.totalStudents,
    log.presentStudents,
    log.absentStudentIds.length,
    absentListStr,
    log.topic || '-',
    hasPhotoStr,
    hasSignatureStr,
    log.id,
  ];
}

async function deleteSheetRowsByIndices(
  accessToken: string,
  spreadsheetId: string,
  sheetInternalId: number,
  oneBasedRowIndices: number[]
): Promise<void> {
  if (oneBasedRowIndices.length === 0) return;
  const sortedDesc = [...oneBasedRowIndices].filter((r) => r > 1).sort((a, b) => b - a);
  if (sortedDesc.length === 0) return;

  const deleteRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: sortedDesc.map((rowIndex) => ({
          deleteDimension: {
            range: {
              sheetId: sheetInternalId,
              dimension: 'ROWS',
              startIndex: rowIndex - 1,
              endIndex: rowIndex,
            },
          },
        })),
      }),
    }
  );

  if (!deleteRes.ok) {
    const errorData = await deleteRes.json().catch(() => ({}));
    throw buildSheetsApiError('ลบแถวใน Google Sheet ไม่สำเร็จ', deleteRes.status, errorData);
  }
}

async function appendRowsToSingleTab(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  rows: (string | number)[][]
): Promise<void> {
  if (rows.length === 0) return;
  const range = buildSheetRange(tabName, 'A:Q');
  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: rows,
      }),
    }
  );

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw buildSheetsApiError('เกิดข้อผิดพลาดในการบันทึกลง Google Sheet', response.status, errorData);
  }
}

async function upsertSingleLogInTab(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  log: TeachingLog,
  tabSheetId?: number
): Promise<void> {
  const targetId = String(log.id || '').trim();
  const rangeQ = buildSheetRange(tabName, 'Q:Q');

  const getColRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${rangeQ}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!getColRes.ok) {
    const errorData = await getColRes.json().catch(() => ({}));
    throw buildSheetsApiError('ไม่สามารถตรวจสอบข้อมูลเดิมใน Google Sheet', getColRes.status, errorData);
  }

  const data = await getColRes.json();
  const rows = (data.values as string[][]) || [];
  const matchingRowIndices: number[] = [];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i] && String(rows[i][0] || '').trim() === targetId) {
      matchingRowIndices.push(i + 1);
    }
  }

  const rowValues = formatTeachingLogRow(log);

  if (matchingRowIndices.length > 0) {
    const primaryRowIndex = matchingRowIndices[0];
    const updateRange = buildSheetRange(tabName, `A${primaryRowIndex}:Q${primaryRowIndex}`);
    const updateRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${updateRange}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          values: [rowValues],
        }),
      }
    );

    if (!updateRes.ok) {
      const errorData = await updateRes.json().catch(() => ({}));
      throw buildSheetsApiError('อัปเดต Google Sheet ไม่สำเร็จ', updateRes.status, errorData);
    }

    if (matchingRowIndices.length > 1 && tabSheetId !== undefined) {
      try {
        await deleteSheetRowsByIndices(accessToken, spreadsheetId, tabSheetId, matchingRowIndices.slice(1));
      } catch (cleanupErr) {
        console.warn('Duplicate row cleanup warning:', cleanupErr);
      }
    }
    return;
  }

  // Ensure row 1 headers exist if the tab was empty before appending
  if (rows.length === 0) {
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${buildSheetRange(tabName, 'A1:Q1')}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values: [SHEET_HEADERS] }),
      }
    );
  }

  await appendRowsToSingleTab(accessToken, spreadsheetId, tabName, [rowValues]);
}

const MAX_SHEET_CELL_CHARS = 46000;

async function fitImageForSheetCell(
  dataUrl?: string,
  maxChars = MAX_SHEET_CELL_CHARS,
  isSignature = false
): Promise<string> {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  if (!dataUrl.startsWith('data:image/')) {
    return dataUrl.length <= maxChars ? dataUrl : '';
  }
  if (dataUrl.length <= maxChars) return dataUrl;

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return '';
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = isSignature ? 300 : 400;
        let width = img.width || maxDim;
        let height = img.height || maxDim;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.max(1, Math.round((height * maxDim) / width));
            width = maxDim;
          } else {
            width = Math.max(1, Math.round((width * maxDim) / height));
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        if (isSignature) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(img, 0, 0, width, height);
        for (const q of [0.55, 0.42, 0.32, 0.24]) {
          const out = canvas.toDataURL('image/jpeg', q);
          if (out.length <= maxChars) {
            resolve(out);
            return;
          }
        }
        resolve('');
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

async function ensureMediaSheetTab(
  accessToken: string,
  spreadsheetId: string
): Promise<Map<string, number>> {
  let tabs = await fetchSpreadsheetTabs(accessToken, spreadsheetId);
  if (tabs.has(MEDIA_SHEET_NAME)) return tabs;

  tabs = await fetchSpreadsheetTabs(accessToken, spreadsheetId, true);
  if (tabs.has(MEDIA_SHEET_NAME)) return tabs;

  const addRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: MEDIA_SHEET_NAME,
                hidden: true,
                gridProperties: {
                  frozenRowCount: 1,
                },
              },
            },
          },
        ],
      }),
    }
  );

  if (addRes.ok) {
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${buildSheetRange(
        MEDIA_SHEET_NAME,
        'A1:D1'
      )}?valueInputOption=RAW`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values: [MEDIA_SHEET_HEADERS] }),
      }
    ).catch(() => {});
  }

  return fetchSpreadsheetTabs(accessToken, spreadsheetId, true);
}

async function upsertMediaRowsInSheet(
  accessToken: string,
  spreadsheetId: string,
  logs: TeachingLog[]
): Promise<void> {
  const logsWithMedia = logs.filter((l) => l && l.id && !l.isDeleted && (l.photoUrl || l.signatureUrl));
  if (logsWithMedia.length === 0) return;

  try {
    await ensureMediaSheetTab(accessToken, spreadsheetId);
    const colARes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${buildSheetRange(
        MEDIA_SHEET_NAME,
        'A:A'
      )}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!colARes.ok) return;

    const colAData = await colARes.json();
    const rows = (colAData.values as string[][]) || [];
    const rowById = new Map<string, number>();
    for (let i = 1; i < rows.length; i++) {
      const id = String(rows[i]?.[0] || '').trim();
      if (id && !rowById.has(id)) {
        rowById.set(id, i + 1);
      }
    }

    const batchUpdates: Array<{ range: string; values: string[][] }> = [];
    const appendRows: string[][] = [];

    for (const log of logsWithMedia) {
      const targetId = String(log.id).trim();
      const [compactPhoto, compactSignature] = await Promise.all([
        fitImageForSheetCell(log.photoUrl, MAX_SHEET_CELL_CHARS, false),
        fitImageForSheetCell(log.signatureUrl, MAX_SHEET_CELL_CHARS, true),
      ]);
      if (!compactPhoto && !compactSignature) continue;

      const mediaRow = [
        targetId,
        compactPhoto,
        compactSignature,
        log.updatedAt || log.createdAt || new Date().toISOString(),
      ];
      const existingRow = rowById.get(targetId);
      if (existingRow) {
        batchUpdates.push({
          range: `${formatA1SheetPrefix(MEDIA_SHEET_NAME)}!A${existingRow}:D${existingRow}`,
          values: [mediaRow],
        });
      } else {
        appendRows.push(mediaRow);
      }
    }

    if (batchUpdates.length > 0) {
      const CHUNK_SIZE = 100;
      for (let i = 0; i < batchUpdates.length; i += CHUNK_SIZE) {
        await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              valueInputOption: 'RAW',
              data: batchUpdates.slice(i, i + CHUNK_SIZE),
            }),
          }
        );
      }
    }

    if (appendRows.length > 0) {
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${buildSheetRange(
          MEDIA_SHEET_NAME,
          'A:D'
        )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ values: appendRows }),
        }
      );
    }
  } catch (err) {
    console.warn('Best-effort media backup to Google Sheet skipped:', err);
  }
}

/**
 * Append teaching log to BOTH summary sheet ('บันทึกการสอน') and classroom-specific sheet (e.g. 'ป.1/1').
 */
export async function appendTeachingLogToSheet(
  accessToken: string,
  spreadsheetId: string,
  log: TeachingLog,
  summarySheetName = 'บันทึกการสอน'
): Promise<boolean> {
  const classroomTab = resolveClassroomSheetTabName(log);
  const targetTabs = Array.from(
    new Set([summarySheetName, ...(classroomTab ? [classroomTab] : [])].filter(Boolean))
  );

  await ensureSheetTabsExist(accessToken, spreadsheetId, targetTabs);
  const rowValues = formatTeachingLogRow(log);

  await Promise.all([
    ...targetTabs.map((tabName) => appendRowsToSingleTab(accessToken, spreadsheetId, tabName, [rowValues])),
    upsertMediaRowsInSheet(accessToken, spreadsheetId, [log]),
  ]);

  return true;
}

/**
 * Update (or append if absent) teaching log in BOTH summary sheet and its classroom-specific sheet.
 * If the log moved to a different classroom, removes the stale row from the previous classroom sheet.
 */
export async function updateTeachingLogInSheet(
  accessToken: string,
  spreadsheetId: string,
  log: TeachingLog,
  summarySheetName = 'บันทึกการสอน',
  options?: { previousClassroomName?: string }
): Promise<boolean> {
  const classroomTab = resolveClassroomSheetTabName(log);
  const targetTabs = Array.from(
    new Set([summarySheetName, ...(classroomTab ? [classroomTab] : [])].filter(Boolean))
  );

  const tabsMap = await ensureSheetTabsExist(accessToken, spreadsheetId, targetTabs);

  await Promise.all([
    ...targetTabs.map((tabName) =>
      upsertSingleLogInTab(accessToken, spreadsheetId, tabName, log, tabsMap.get(tabName))
    ),
    upsertMediaRowsInSheet(accessToken, spreadsheetId, [log]),
  ]);

  // If the teacher edited a log and reassigned its classroom, remove old copy from previous classroom tab
  const prevClassroom = (options?.previousClassroomName || '').trim();
  if (
    prevClassroom &&
    prevClassroom !== classroomTab &&
    prevClassroom !== summarySheetName &&
    tabsMap.has(prevClassroom)
  ) {
    try {
      await deleteLogIdFromTabs(accessToken, spreadsheetId, String(log.id || '').trim(), [prevClassroom], tabsMap);
    } catch (err) {
      console.warn('Previous classroom tab cleanup warning:', err);
    }
  }

  return true;
}

async function deleteLogIdFromTabs(
  accessToken: string,
  spreadsheetId: string,
  targetId: string,
  tabNames: string[],
  tabsMap: Map<string, number>
): Promise<void> {
  const existingTabs = tabNames.filter((name) => tabsMap.has(name));
  if (!targetId || existingTabs.length === 0) return;

  const rangesQuery = existingTabs
    .map((name) => `ranges=${buildSheetRange(name, 'Q:Q')}`)
    .join('&');

  const batchGetRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${rangesQuery}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!batchGetRes.ok) {
    const errorData = await batchGetRes.json().catch(() => ({}));
    throw buildSheetsApiError('ไม่สามารถค้นหาข้อมูลที่จะลบใน Google Sheet', batchGetRes.status, errorData);
  }

  const batchData = await batchGetRes.json();
  const valueRanges: Array<{ range?: string; values?: string[][] }> = batchData.valueRanges || [];
  const deleteRequests: Array<any> = [];

  valueRanges.forEach((vr, idx) => {
    const tabName = existingTabs[idx];
    const sheetInternalId = tabsMap.get(tabName);
    if (sheetInternalId === undefined) return;
    const rows = vr.values || [];
    const matchingRowIndices: number[] = [];
    for (let i = 1; i < rows.length; i++) {
      if (rows[i] && String(rows[i][0] || '').trim() === targetId) {
        matchingRowIndices.push(i + 1);
      }
    }
    // Sort descending per sheet so earlier row indices remain valid
    matchingRowIndices
      .filter((r) => r > 1)
      .sort((a, b) => b - a)
      .forEach((rowIndex) => {
        deleteRequests.push({
          deleteDimension: {
            range: {
              sheetId: sheetInternalId,
              dimension: 'ROWS',
              startIndex: rowIndex - 1,
              endIndex: rowIndex,
            },
          },
        });
      });
  });

  if (deleteRequests.length === 0) return;

  const deleteRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests: deleteRequests }),
    }
  );

  if (!deleteRes.ok) {
    const errorData = await deleteRes.json().catch(() => ({}));
    throw buildSheetsApiError('ลบแถวใน Google Sheet ไม่สำเร็จ', deleteRes.status, errorData);
  }
}

/**
 * Delete teaching log from BOTH summary sheet and classroom sheet (or scan all classroom tabs in 1 batchGet if unknown).
 */
export async function deleteTeachingLogFromSheet(
  accessToken: string,
  spreadsheetId: string,
  logId: string,
  summarySheetName = 'บันทึกการสอน',
  options?: { classroomName?: string }
): Promise<boolean> {
  const targetId = String(logId || '').trim();
  if (!targetId) return true;

  const tabsMap = await fetchSpreadsheetTabs(accessToken, spreadsheetId);
  const classroomName = (options?.classroomName || '').trim();

  let tabsToCheck: string[];
  if (classroomName) {
    tabsToCheck = Array.from(new Set([summarySheetName, classroomName]));
  } else {
    // Check summary tab + all classroom tabs that exist in this spreadsheet in 1 batchGet call
    const knownClassroomSet = new Set(DEFAULT_CLASSROOMS.map((c) => c.name));
    tabsToCheck = Array.from(tabsMap.keys()).filter(
      (title) => title === summarySheetName || knownClassroomSet.has(title) || /^(ป\.|ม\.)/.test(title)
    );
  }

  await deleteLogIdFromTabs(accessToken, spreadsheetId, targetId, tabsToCheck, tabsMap);

  // Also remove media backup row (stored in column A of MEDIA_SHEET_NAME)
  const mediaSheetId = tabsMap.get(MEDIA_SHEET_NAME);
  if (mediaSheetId !== undefined) {
    try {
      const colARes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${buildSheetRange(
          MEDIA_SHEET_NAME,
          'A:A'
        )}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (colARes.ok) {
        const colAData = await colARes.json();
        const rows = (colAData.values as string[][]) || [];
        const indices: number[] = [];
        for (let i = 1; i < rows.length; i++) {
          if (String(rows[i]?.[0] || '').trim() === targetId) {
            indices.push(i + 1);
          }
        }
        if (indices.length > 0) {
          await deleteSheetRowsByIndices(accessToken, spreadsheetId, mediaSheetId, indices);
        }
      }
    } catch (err) {
      console.warn('Best-effort media row delete warning:', err);
    }
  }

  return true;
}

/**
 * Clear rows (keeping row 1 headers) across summary sheet and all classroom sheets.
 */
export async function clearTeachingLogsInSheet(
  accessToken: string,
  spreadsheetId: string,
  summarySheetName = 'บันทึกการสอน',
  classroomNames: string[] = DEFAULT_CLASSROOMS.map((c) => c.name)
): Promise<boolean> {
  const tabsMap = await fetchSpreadsheetTabs(accessToken, spreadsheetId, true);
  const classroomSet = new Set(classroomNames);
  const tabsToClear = Array.from(tabsMap.keys()).filter(
    (title) =>
      title === summarySheetName ||
      title === MEDIA_SHEET_NAME ||
      classroomSet.has(title) ||
      /^(ป\.|ม\.)/.test(title)
  );

  if (tabsToClear.length === 0) return true;

  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ranges: tabsToClear.map((title) => `${formatA1SheetPrefix(title)}!A2:Z`),
      }),
    }
  );

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(
      errorData.error?.message || `ล้างข้อมูลใน Google Sheet ไม่สำเร็จ (Status: ${response.status})`
    );
  }

  return true;
}

/**
 * Ensure summary sheet + all 18 classroom sheets (ป.1/1 - ม.3/2) exist in the spreadsheet
 * and distribute/sync all existing teaching logs into both summary and per-classroom sheets cleanly.
 */
export async function distributeLogsAcrossClassroomSheets(
  accessToken: string,
  spreadsheetId: string,
  logs: TeachingLog[],
  summarySheetName = 'บันทึกการสอน',
  classroomNames: string[] = DEFAULT_CLASSROOMS.map((c) => c.name),
  onProgress?: (label: string) => void
): Promise<{ tabsTotal: number; appendedCount: number; updatedCount: number }> {
  const allTargetTabs = Array.from(
    new Set([summarySheetName, ...classroomNames].map((n) => n.trim()).filter(Boolean))
  );

  onProgress?.(`กำลังตรวจสอบและสร้างแผ่นชีต ${allTargetTabs.length} แผ่น (ชีตรวม + 18 ห้อง)...`);
  await ensureSheetTabsExist(accessToken, spreadsheetId, allTargetTabs);

  // Read header + Column Q (Log IDs) for all tabs in 1 batchGet call
  onProgress?.('กำลังตรวจสอบรายการที่มีอยู่เดิมในแต่ละแท็บ...');
  const rangesQ = allTargetTabs.map((name) => `ranges=${buildSheetRange(name, 'Q:Q')}`).join('&');
  const rangesHeader = allTargetTabs.map((name) => `ranges=${buildSheetRange(name, 'A1:A1')}`).join('&');

  const [batchQRes, batchHeaderRes] = await Promise.all([
    fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${rangesQ}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
    fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${rangesHeader}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  ]);

  if (!batchQRes.ok) {
    const errorData = await batchQRes.json().catch(() => ({}));
    throw buildSheetsApiError('ไม่สามารถอ่านข้อมูลในแท็บ Google Sheet', batchQRes.status, errorData);
  }

  const batchQData = await batchQRes.json();
  const valueRangesQ: Array<{ values?: string[][] }> = batchQData.valueRanges || [];

  // Populate A1:Q1 headers on any pre-existing empty tabs
  if (batchHeaderRes.ok) {
    const batchHeaderData = await batchHeaderRes.json();
    const headerRanges: Array<{ values?: string[][] }> = batchHeaderData.valueRanges || [];
    const missingHeaderTabs = allTargetTabs.filter((_, idx) => {
      const vals = headerRanges[idx]?.values;
      return !vals || vals.length === 0 || !vals[0]?.[0];
    });
    if (missingHeaderTabs.length > 0) {
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            valueInputOption: 'USER_ENTERED',
            data: missingHeaderTabs.map((tabTitle) => ({
              range: `${formatA1SheetPrefix(tabTitle)}!A1:Q1`,
              values: [SHEET_HEADERS],
            })),
          }),
        }
      );
    }
  }

  // Sort logs chronologically (oldest first) so sheets read nicely in chronological order
  const chronologicalLogs = [...logs]
    .filter((l) => l && !l.isDeleted && l.id)
    .sort((a, b) => {
      const tA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
      const tB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
      return tA - tB;
    });

  let appendedCount = 0;
  let updatedCount = 0;
  const batchUpdateData: Array<{ range: string; values: (string | number)[][] }> = [];

  for (let i = 0; i < allTargetTabs.length; i++) {
    const tabName = allTargetTabs[i];
    const qRows = valueRangesQ[i]?.values || [];
    const existingRowIndexById = new Map<string, number>();
    for (let r = 1; r < qRows.length; r++) {
      const id = String(qRows[r]?.[0] || '').trim();
      if (id && !existingRowIndexById.has(id)) {
        existingRowIndexById.set(id, r + 1); // 1-based row index
      }
    }

    const logsForTab =
      tabName === summarySheetName
        ? chronologicalLogs
        : chronologicalLogs.filter((l) => resolveClassroomSheetTabName(l) === tabName);

    const missingRows: (string | number)[][] = [];
    for (const log of logsForTab) {
      const rowValues = formatTeachingLogRow(log);
      const existingRow = existingRowIndexById.get(String(log.id).trim());
      if (existingRow) {
        batchUpdateData.push({
          range: `${formatA1SheetPrefix(tabName)}!A${existingRow}:Q${existingRow}`,
          values: [rowValues],
        });
        updatedCount++;
      } else {
        missingRows.push(rowValues);
      }
    }

    if (missingRows.length > 0) {
      onProgress?.(`กำลังส่งข้อมูลเข้าแท็บ "${tabName}" (${missingRows.length} รายการ)...`);
      await appendRowsToSingleTab(accessToken, spreadsheetId, tabName, missingRows);
      appendedCount += missingRows.length;
    }
  }

  // Batch update existing rows in chunks (all tabs in 1-2 calls)
  if (batchUpdateData.length > 0) {
    onProgress?.(`กำลังอัปเดตข้อมูลเดิม ${batchUpdateData.length} รายการให้ตรงกัน...`);
    const CHUNK_SIZE = 200;
    for (let i = 0; i < batchUpdateData.length; i += CHUNK_SIZE) {
      const chunk = batchUpdateData.slice(i, i + CHUNK_SIZE);
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            valueInputOption: 'USER_ENTERED',
            data: chunk,
          }),
        }
      );
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw buildSheetsApiError('อัปเดตข้อมูลใน Google Sheet ไม่สำเร็จ', res.status, errorData);
      }
    }
  }

  // Also sync compact photos/signatures into hidden MEDIA_SHEET_NAME tab (best-effort)
  await upsertMediaRowsInSheet(accessToken, spreadsheetId, chronologicalLogs);

  return {
    tabsTotal: allTargetTabs.length,
    appendedCount,
    updatedCount,
  };
}

function normalizeSheetDate(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) {
    const [yStr, mStr, dStr] = s.split('-');
    let y = Number(yStr);
    if (y > 2400) y -= 543;
    return `${y}-${mStr.padStart(2, '0')}-${dStr.padStart(2, '0')}`;
  }
  const slashMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    let y = Number(slashMatch[3]);
    if (y > 2400) y -= 543;
    const month = second > 12 ? first : second;
    const day = second > 12 ? second : first;
    return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return s;
}

function normalizeSheetTime(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '08:00';
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (m) {
    return `${m[1].padStart(2, '0')}:${m[2]}`;
  }
  return s;
}

/**
 * Fetch all teaching logs directly from the school's Google Sheet (100% free fallback/sync).
 * Reads summary sheet A2:Q and joins hidden media backup tab ('สื่อหลักฐาน') in a single batchGet call.
 */
export async function fetchTeachingLogsFromSheet(
  accessToken: string,
  spreadsheetId: string,
  summarySheetName = 'บันทึกการสอน',
  lookups?: {
    classrooms?: Classroom[];
    periods?: Period[];
    students?: Student[];
  }
): Promise<TeachingLog[]> {
  if (!accessToken || !spreadsheetId) return [];

  const tabsMap = await fetchSpreadsheetTabs(accessToken, spreadsheetId);
  if (!tabsMap.has(summarySheetName)) {
    return [];
  }

  const hasMediaTab = tabsMap.has(MEDIA_SHEET_NAME);
  const ranges = [`ranges=${buildSheetRange(summarySheetName, 'A2:Q')}`];
  if (hasMediaTab) {
    ranges.push(`ranges=${buildSheetRange(MEDIA_SHEET_NAME, 'A2:D')}`);
  }

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${ranges.join('&')}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw buildSheetsApiError('ไม่สามารถอ่านข้อมูลจาก Google Sheet ได้', res.status, errorData);
  }

  const data = await res.json();
  const valueRanges: Array<{ values?: string[][] }> = data.valueRanges || [];
  const mainRows = valueRanges[0]?.values || [];
  const mediaRows = hasMediaTab ? valueRanges[1]?.values || [] : [];

  const mediaById = new Map<string, { photoUrl: string; signatureUrl: string; updatedAt?: string }>();
  for (const row of mediaRows) {
    const id = String(row?.[0] || '').trim();
    if (!id) continue;
    mediaById.set(id, {
      photoUrl: String(row?.[1] || '').trim(),
      signatureUrl: String(row?.[2] || '').trim(),
      updatedAt: String(row?.[3] || '').trim() || undefined,
    });
  }

  const classroomsList = lookups?.classrooms && lookups.classrooms.length > 0 ? lookups.classrooms : DEFAULT_CLASSROOMS;
  const periodsList = lookups?.periods && lookups.periods.length > 0 ? lookups.periods : DEFAULT_PERIODS;
  const studentsList = lookups?.students || [];

  const logs: TeachingLog[] = [];
  mainRows.forEach((row, index) => {
    if (!row || row.length < 7) return;
    const dateStr = normalizeSheetDate(String(row[0] || ''));
    const classroomName = String(row[6] || '').trim();
    const subject = String(row[5] || '').trim();
    const teacherName = String(row[7] || '').trim();
    if (!dateStr || (!subject && !teacherName && !classroomName)) return;

    const timeStr = normalizeSheetTime(String(row[1] || ''));
    const periodName = String(row[2] || '').trim();
    const periodTime = String(row[3] || '').trim();
    const teachingTypeRaw = String(row[4] || '').trim();
    const rawEmail = String(row[8] || '').trim();
    const teacherEmail = rawEmail && rawEmail !== '-' ? rawEmail : '';

    const totalStudents = Math.max(0, Number(row[9]) || 0);
    const presentStudents = Math.max(0, Number(row[10]) || 0);
    const absentCount = Math.max(0, Number(row[11]) || 0);
    const absentRaw = String(row[12] || '').trim();
    const topicRaw = String(row[13] || '').trim();
    const topic = topicRaw === '-' ? '' : topicRaw;

    const classroomMatch = classroomsList.find((c) => c.name === classroomName);
    const classroomId = classroomMatch?.id || classroomName;

    const periodMatch =
      periodsList.find((p) => p.name === periodName) ||
      periodsList.find((p) => p.id === Number((periodName.match(/\d+/) || ['0'])[0]));
    const periodId = periodMatch?.id || Number((periodName.match(/\d+/) || ['1'])[0]) || 1;

    const rawId = String(row[16] || '').trim();
    const logId = rawId || `SHEET-${dateStr}-p${periodId}-${classroomId}-${index + 2}`;

    const isSubstitute = teachingTypeRaw.startsWith('สอนแทน');
    const subMatch = teachingTypeRaw.match(/\(แทน\s+([^)]+)\)/);
    const substituteForTeacherName = isSubstitute && subMatch ? subMatch[1].trim() : undefined;

    const absentStudentNames =
      !absentRaw || absentRaw === '- ไม่มี -'
        ? []
        : absentRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

    const roomStudents = studentsList.filter((s) => s.classroomId === classroomId);
    const absentStudentIds: string[] = [];
    absentStudentNames.forEach((entry, idx) => {
      const codeMatch = entry.match(/^เลขที่\s*([^:]+):\s*(.+)$/);
      const code = codeMatch ? codeMatch[1].trim() : '';
      const name = codeMatch ? codeMatch[2].trim() : entry;
      const found = roomStudents.find(
        (s) => (code && s.code === code) || s.name.trim() === name
      );
      absentStudentIds.push(found?.id || `sheet-abs-${logId}-${idx}`);
    });
    while (absentStudentIds.length < absentCount) {
      absentStudentIds.push(`sheet-abs-${logId}-${absentStudentIds.length}`);
    }

    const media = mediaById.get(logId);
    const isoTimestamp = `${dateStr}T${timeStr.length === 5 ? timeStr : '08:00'}:00.000Z`;

    logs.push({
      id: logId,
      createdAt: isoTimestamp,
      updatedAt: media?.updatedAt || isoTimestamp,
      date: dateStr,
      time: timeStr,
      periodId,
      periodName: periodName || `คาบที่ ${periodId}`,
      periodTime: periodTime || periodMatch?.time || '',
      teachingType: isSubstitute ? 'substitute' : 'normal',
      substituteForTeacherName,
      subject,
      classroomId,
      classroomName,
      teacherName,
      teacherEmail,
      totalStudents,
      presentStudents,
      absentStudentIds,
      absentStudentNames,
      topic,
      photoUrl: media?.photoUrl || '',
      signatureUrl: media?.signatureUrl || '',
      syncedToGoogleSheets: true,
      googleSheetsRowId: index + 2,
    });
  });

  return logs;
}

export async function checkSpreadsheetAccess(accessToken: string, spreadsheetId: string): Promise<boolean> {
  try {
    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    return response.ok;
  } catch {
    return false;
  }
}
