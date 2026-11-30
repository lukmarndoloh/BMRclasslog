import { TeachingLog } from '../types';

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

export async function createNewSpreadsheet(
  accessToken: string,
  title = 'บันทึกการสอนคุณครู - โรงเรียนบ้านบางมะรวด'
): Promise<{ id: string; url: string }> {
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
      sheets: [
        {
          properties: {
            title: 'บันทึกการสอน',
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`สร้าง Google Sheets ไม่สำเร็จ: ${errorText}`);
  }

  const data = await response.json();
  const spreadsheetId = data.spreadsheetId;

  // Insert headers with styling
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/บันทึกการสอน!A1:Q1?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [SHEET_HEADERS],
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

function buildSheetsApiError(fallbackMessage: string, status: number, errorData?: any): Error {
  const err = new Error(errorData?.error?.message || `${fallbackMessage} (Status: ${status})`) as Error & {
    status?: number;
  };
  err.status = status;
  return err;
}

async function getSheetInternalId(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string
): Promise<number> {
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
  const matchedSheet = meta.sheets?.find((s: any) => s.properties?.title === sheetName);
  if (matchedSheet && matchedSheet.properties?.sheetId !== undefined) {
    return matchedSheet.properties.sheetId;
  }
  if (meta.sheets?.[0]?.properties?.sheetId !== undefined) {
    return meta.sheets[0].properties.sheetId;
  }
  return 0;
}

async function deleteSheetRowsByIndices(
  accessToken: string,
  spreadsheetId: string,
  sheetInternalId: number,
  oneBasedRowIndices: number[]
): Promise<void> {
  if (oneBasedRowIndices.length === 0) return;
  // Sort descending so deleting bottom rows first preserves earlier indices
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

export async function appendTeachingLogToSheet(
  accessToken: string,
  spreadsheetId: string,
  log: TeachingLog,
  sheetName = 'บันทึกการสอน'
): Promise<boolean> {
  const rowValues = formatTeachingLogRow(log);
  const encodedSheet = encodeURIComponent(sheetName);
  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodedSheet}!A:Q:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [rowValues],
      }),
    }
  );

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw buildSheetsApiError('เกิดข้อผิดพลาดในการบันทึกลง Google Sheet', response.status, errorData);
  }

  return true;
}

export async function updateTeachingLogInSheet(
  accessToken: string,
  spreadsheetId: string,
  log: TeachingLog,
  sheetName = 'บันทึกการสอน'
): Promise<boolean> {
  const encodedSheet = encodeURIComponent(sheetName);
  const targetId = String(log.id || '').trim();

  // 1. Fetch Column Q (Log IDs) to locate any existing rows
  const getColRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodedSheet}!Q:Q`,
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
      matchingRowIndices.push(i + 1); // 1-based row number
    }
  }

  if (matchingRowIndices.length > 0) {
    const primaryRowIndex = matchingRowIndices[0];
    const rowValues = formatTeachingLogRow(log);
    const updateRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodedSheet}!A${primaryRowIndex}:Q${primaryRowIndex}?valueInputOption=USER_ENTERED`,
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

    // Clean up any duplicate rows for the same Log ID if they exist
    if (matchingRowIndices.length > 1) {
      try {
        const sheetInternalId = await getSheetInternalId(accessToken, spreadsheetId, sheetName);
        await deleteSheetRowsByIndices(accessToken, spreadsheetId, sheetInternalId, matchingRowIndices.slice(1));
      } catch (cleanupErr) {
        console.warn('Duplicate row cleanup warning:', cleanupErr);
      }
    }

    return true;
  }

  // Only append when Column Q was read cleanly and no matching row exists
  return appendTeachingLogToSheet(accessToken, spreadsheetId, log, sheetName);
}

export async function deleteTeachingLogFromSheet(
  accessToken: string,
  spreadsheetId: string,
  logId: string,
  sheetName = 'บันทึกการสอน'
): Promise<boolean> {
  const encodedSheet = encodeURIComponent(sheetName);
  const targetId = String(logId || '').trim();
  if (!targetId) return true;

  // 1. Locate all matching row indices from Column Q
  const getColRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodedSheet}!Q:Q`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!getColRes.ok) {
    const errorData = await getColRes.json().catch(() => ({}));
    throw buildSheetsApiError('ไม่สามารถค้นหาข้อมูลที่จะลบใน Google Sheet', getColRes.status, errorData);
  }

  const data = await getColRes.json();
  const rows = (data.values as string[][]) || [];
  const matchingRowIndices: number[] = [];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i] && String(rows[i][0] || '').trim() === targetId) {
      matchingRowIndices.push(i + 1);
    }
  }

  if (matchingRowIndices.length === 0) {
    // Already absent in Google Sheet -> treat as cleanly deleted
    return true;
  }

  // 2. Get internal sheetId and delete all matching rows bottom-to-top
  const sheetInternalId = await getSheetInternalId(accessToken, spreadsheetId, sheetName);
  await deleteSheetRowsByIndices(accessToken, spreadsheetId, sheetInternalId, matchingRowIndices);
  return true;
}

export async function clearTeachingLogsInSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetName = 'บันทึกการสอน'
): Promise<boolean> {
  const encodedSheet = encodeURIComponent(sheetName);
  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodedSheet}!A2:Z:clear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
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
