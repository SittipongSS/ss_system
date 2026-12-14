// ── ไฟล์ที่ส่งออกต้องเปิดได้จริงและมีเนื้อตรงตามที่ตั้งใจ ────────────────────
//
// สร้างไฟล์แล้ว **อ่านกลับด้วย exceljs** — เทสต์ที่เช็คแค่ว่า "ได้ buffer มา" ผ่านได้
// แม้ไฟล์จะเปิดไม่ออก ซึ่งเป็นอาการที่ผู้ใช้เจอเป็นคนแรกเสมอ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildLeadReportBuffer, LEAD_REPORT_SHEETS } from './leadReportWorkbook.js';
import { LEAD_MEETING_COLUMNS, LEAD_REPORT_COLUMNS, LEAD_REPORT_GROUPS } from './leadReport.js';

const LEADS = [
  {
    id: 'LEAD-a1', contactName: 'สมชาย ใจดี', company: 'บริษัท ก จำกัด',
    phone: '0812345678', email: 'a@b.co', channel: 'phone', serviceInterest: 'other',
    budget: 250000, budgetMax: 400000, team: 'KA', assigneeName: 'Sittipong K.',
    status: 'contacted', createdAt: '2026-07-31T17:30:00.000Z',   // 1 ส.ค. เวลาไทย
    followUpAt: '2026-09-02', createdByName: 'Marketing S&S',
  },
  { id: 'LEAD-b2', contactName: 'ลูกค้า ข', channel: 'walkin', status: 'new', createdAt: '2026-08-05T03:00:00.000Z' },
];

async function openBook(buffer) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer);
  return book;
}
const reopen = async (buffer) => (await openBook(buffer)).getWorksheet(LEAD_REPORT_SHEETS.leads);
/* เซลล์วันที่อ่านกลับเป็น Date ที่ค่า UTC = ตัวเลขที่ Excel โชว์ */
const shown = (cell) => cell.value.toISOString().slice(0, 16).replace('T', ' ');

test('ไฟล์เปิดกลับได้ หัวคอลัมน์ตรงกับทะเบียน', async () => {
  const sheet = await reopen(await buildLeadReportBuffer(LEADS, { from: '2026-08-01', to: '2026-08-27' }));
  assert.ok(sheet, 'ต้องมีชีต "รายลีด"');
  const header = sheet.getRow(2).values.slice(1);
  assert.deepEqual(header, LEAD_REPORT_COLUMNS.map((c) => c.label));
  // แถวบน = ชื่อขั้น ตรงกับคอลัมน์แรกของแต่ละกลุ่ม
  let column = 1;
  for (const group of LEAD_REPORT_GROUPS) {
    assert.equal(sheet.getCell(1, column).value, group.label);
    column += group.columns.length;
  }
});

/* บรรทัดที่มาบนชีตสรุปคือที่มาของไฟล์ — Excel เดินทางต่อได้ไกลกว่าหน้าจอ ถ้าไม่ประทับไว้
   อีกสองสัปดาห์ไม่มีใครรู้ว่ามันคือข้อมูลช่วงไหน */
test('ชีตสรุปบอกช่วง จำนวนใบ และคนโหลด', async () => {
  const book = await openBook(await buildLeadReportBuffer(LEADS, {
    from: '2026-08-01', to: '2026-08-27', by: 'Admin S&S', generatedAt: '2026-08-27 09:00',
  }));
  assert.deepEqual(book.worksheets.map((s) => s.name), Object.values(LEAD_REPORT_SHEETS));
  const info = String(book.getWorksheet(LEAD_REPORT_SHEETS.summary).getCell(2, 1).value);
  assert.match(info, /2026-08-01 ถึง 2026-08-27/);
  assert.match(info, /2 ใบ/);
  assert.match(info, /Admin S&S/);
  assert.match(info, /เวลาไทย/);
});


/* ⚠️ ค่าในแมป **ต่างจากค่าคงที่โดยตั้งใจ** — ถ้า assert ค่าที่ค่าคงที่ให้พอดี เทสต์จะเขียว
   แม้แมปจะถูกประกาศแล้วไม่ถูกใช้/ไม่ถูกส่งต่อ ซึ่งคือชนิดของเทสต์ที่หลอกตัวเอง */
const TEAM_NAMES = new Map([['KA', 'คีย์แอคเคาต์ (ทะเบียน)'], ['SA-NORTH', 'ทีมภาคเหนือ']]);

test('แถวข้อมูลใช้ป้ายไทยและวันไทย', async () => {
  const sheet = await reopen(await buildLeadReportBuffer(LEADS, { teamNames: TEAM_NAMES }));
  const at = (label) => LEAD_REPORT_COLUMNS.findIndex((c) => c.label === label) + 1;
  const row = sheet.getRow(3);
  assert.equal(row.getCell(at('ชื่อลูกค้า บริษัท/บุคคล')).value, 'สมชาย ใจดี');
  assert.equal(row.getCell(at('ช่องทาง')).value, 'โทรเข้า');
  assert.equal(row.getCell(at('ทีม')).value, 'คีย์แอคเคาต์ (ทะเบียน)', 'แมปต้องถูกส่งต่อลงถึงแถว');
  assert.equal(row.getCell(at('สถานะลีดตอนนี้')).value, 'ติดต่อแล้ว');
  // 31 ก.ค. 17:30Z = 1 ส.ค. 00:30 เวลาไทย — เซลล์เป็นวันที่จริง และตัวเลขต้องเป็นนาฬิกาไทย
  assert.equal(shown(row.getCell(at('สร้างลีดเมื่อ'))), '2026-08-01 00:30');
  assert.equal(row.getCell(at('สร้างลีดเมื่อ')).numFmt, 'dd/mm/yyyy hh:mm');
  assert.equal(row.getCell(at('งบต่ำสุด')).value, 250000);
});

test('ใบที่ยังไม่มีค่า ช่องว่างจริง ไม่ใช่ขีด', async () => {
  const sheet = await reopen(await buildLeadReportBuffer(LEADS, {}));
  const at = (label) => LEAD_REPORT_COLUMNS.findIndex((c) => c.label === label) + 1;
  const row = sheet.getRow(4);
  assert.equal(row.getCell(at('ชื่อลูกค้า บริษัท/บุคคล')).value, 'ลูกค้า ข');
  for (const label of ['ผู้รับผิดชอบตอนนี้', 'ทีม', 'เหตุผลที่ไม่ไปต่อ', 'มอบหมายครั้งแรก', 'FC (ก่อน VAT)', 'SO ก่อน VAT', 'นัด → ดีล']) {
    const v = row.getCell(at(label)).value;
    assert.ok(v === null || v === '', `${label} ต้องว่าง ได้ ${JSON.stringify(v)}`);
  }
});

test('ไม่มีลีดในช่วง = ไฟล์ยังเปิดได้ มีแต่หัวคอลัมน์', async () => {
  const book = await openBook(await buildLeadReportBuffer([], { from: '2026-01-01', to: '2026-01-02' }));
  const headerOf = (name) => book.getWorksheet(name).getRow(2).values.slice(1);
  assert.deepEqual(headerOf(LEAD_REPORT_SHEETS.leads), LEAD_REPORT_COLUMNS.map((c) => c.label));
  assert.deepEqual(headerOf(LEAD_REPORT_SHEETS.meetings), LEAD_MEETING_COLUMNS.map((c) => c.label));
  assert.match(String(book.getWorksheet(LEAD_REPORT_SHEETS.summary).getCell(2, 1).value), /0 ใบ/);
});

/* 🔴 จุดเดียวที่แมปหล่นหายได้เงียบ ๆ คือการส่งต่อจาก workbook ลง leadReportRow —
   ถ้าลืมส่ง ไฟล์ยังออกปกติ แค่ทีมที่สร้างใหม่กลายเป็นรหัสดิบ · เทสต์นี้คือด่านของจุดนั้น */
test('ป้ายทีมถูกส่งต่อจาก meta ลงถึงแถว — ทีมใหม่ต้องขึ้นชื่อจริง', async () => {
  const sheet = await reopen(await buildLeadReportBuffer(
    [{ id: 'LEAD-c3', team: 'SA-NORTH', status: 'new' }], { teamNames: TEAM_NAMES },
  ));
  const at = (label) => LEAD_REPORT_COLUMNS.findIndex((c) => c.label === label) + 1;
  assert.equal(sheet.getRow(3).getCell(at('ทีม')).value, 'ทีมภาคเหนือ');
});

/* ใบที่ปิดแล้วยังค้าง `followUpAt` รอบก่อนในฐาน (การปิดไม่ล้างคอลัมน์) — ตารางซ่อนแล้ว ไฟล์ต้องว่างด้วย
   (มติเจ้าของ 19/10 · ตัวตัดสิน `leadActiveFollowUpAt` ตัวเดียวกับตาราง) · ใบที่ยังเดินต้องคงวันไว้ */
test('วันติดตามต่อในไฟล์: ใบปิดแล้วช่องว่าง · ใบที่ยังเดินคงวัน', async () => {
  const sheet = await reopen(await buildLeadReportBuffer([
    { id: 'LEAD-d4', status: 'disqualified', followUpAt: '2026-08-01T00:00:00Z' },
    { id: 'LEAD-e5', status: 'qualified', followUpAt: '2026-08-01T00:00:00Z' },
    { id: 'LEAD-f6', status: 'contacted', followUpAt: '2026-08-01T00:00:00Z' },
  ], {}));
  const col = LEAD_REPORT_COLUMNS.findIndex((c) => c.label === 'วันติดตามต่อ') + 1;
  assert.ok(col > 0, 'หาคอลัมน์ "วันติดตามต่อ" ไม่เจอ — เทสต์นี้ตาบอดแล้ว');
  for (const r of [3, 4]) {
    const v = sheet.getRow(r).getCell(col).value;
    assert.ok(v === null || v === '', `แถว ${r} (ใบปิด) ต้องว่าง ได้ ${JSON.stringify(v)}`);
  }
  assert.equal(shown(sheet.getRow(5).getCell(col)), '2026-08-01 00:00');
});

/* ทางเดินเต็มเส้นจากของที่โหลดมา → เซลล์ในไฟล์ (มติเจ้าของ 2026-12-14) */
test('ลีดที่ไปถึง SO: ชีตรายลีดมีดีล/FC/SO/จำนวนวัน · ชีตนัดประชุมมีแถวของนัด', async () => {
  const book = await openBook(await buildLeadReportBuffer(
    [{ id: 'LEAD-g7', contactName: 'ลูกค้า ช', status: 'qualified', createdAt: '2026-08-01T02:00:00Z' }],
    { related: {
      eventsByLead: new Map([['LEAD-g7', [
        { kind: 'assign', createdAt: '2026-08-02T02:00:00Z', assigneeId: 'u1', assigneeName: 'สมหญิง รักงาน' },
        { kind: 'meeting', createdAt: '2026-08-05T02:00:00Z', eventAt: '2026-08-07T03:00:00Z', meetingMode: 'online', reason: 'คุยบรีฟกลิ่น' },
      ]]]),
      dealsByLead: new Map([['LEAD-g7', [
        { id: 'D1', code: 'DL-X1', title: 'ดีลทดสอบ', stage: 'won', createdAt: '2026-08-10T02:00:00Z', projectValue: 1000, wonValue: 900, metadata: { actualSource: 'sale_order' } },
      ]]]),
      ordersByDeal: new Map([['D1', [
        { id: 'S1', orderNumber: 'SO-X1-0', status: 'approved', approvedAt: '2026-08-20T02:00:00Z', totalAmount: 963, vatAmount: 63 },
      ]]]),
    } },
  ));
  const sheet = book.getWorksheet(LEAD_REPORT_SHEETS.leads);
  const cell = (label) => sheet.getRow(3).getCell(LEAD_REPORT_COLUMNS.findIndex((c) => c.label === label) + 1);
  assert.equal(shown(cell('วันเวลาประชุม')), '2026-08-07 10:00');
  assert.equal(cell('ผลหลังประชุม').value, 'ไปต่อ · เปิดดีล');
  assert.equal(cell('บันทึกการประชุม').value, '[05/08/2026] คุยบรีฟกลิ่น');
  assert.equal(cell('รหัสดีล').value, 'DL-X1');
  assert.equal(cell('FC (ก่อน VAT)').value, 1000);
  assert.equal(cell('มูลค่า Won').value, 900);
  assert.equal(cell('SO ก่อน VAT').value, 900);
  assert.equal(cell('SO รวม VAT').value, 963);
  assert.deepEqual(['ลีด → มอบหมาย', 'มอบหมาย → นัด', 'นัด → ดีล', 'ดีล → SO'].map((l) => cell(l).value), [1, 3, 5, 10]);

  const meeting = book.getWorksheet(LEAD_REPORT_SHEETS.meetings).getRow(3);
  const inMeeting = (label) => meeting.getCell(LEAD_MEETING_COLUMNS.findIndex((c) => c.label === label) + 1).value;
  assert.equal(inMeeting('ชื่อลูกค้า บริษัท/บุคคล'), 'ลูกค้า ช');
  assert.equal(inMeeting('บันทึกการประชุม'), 'คุยบรีฟกลิ่น');
});
