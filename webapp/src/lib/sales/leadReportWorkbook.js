// ── วาดรายงานลีดเป็นไฟล์ Excel ──────────────────────────────────────────────
//
// แยกจาก `leadReport.js` โดยตั้งใจ: ที่นั่นคือ *กติกาของรายงาน* (คอลัมน์ไหน แปลงค่ายังไง)
// ที่นี่คือ *การวาดชีต* — เทสต์จับกติกาได้โดยไม่ต้องสร้างไฟล์จริง · ตัวเลขสรุปคิดที่ `leadFunnel.js`
//
// ชีต: สรุป · รายลีด (หนึ่งลีดหนึ่งแถว หัวสองชั้นตามขั้น) · นัดประชุม (หนึ่งนัดหนึ่งแถว) — มติเจ้าของ 2026-12-14

import ExcelJS from 'exceljs';
import { businessMonthKey, formatMonthLabel } from '@/lib/datePeriods';
import { LEAD_LOST_LABELS } from '@/lib/sales/leads';
import { leadFunnelSummary } from '@/lib/sales/leadFunnel';
import {
  LEAD_MEETING_GROUPS, LEAD_REPORT_GROUPS, leadMeetingRows, leadReportEntries, leadReportRow,
} from '@/lib/sales/leadReport';

export const LEAD_REPORT_SHEETS = { summary: 'สรุป', leads: 'รายลีด', meetings: 'นัดประชุม' };

const FONT = 'Leelawadee UI';
const HEADER_FILL = 'FFC17A52';
const HEADER_TEXT = 'FFFFFFFF';
const INFO_FILL = 'FFF4E8DF';
const NOTE_TEXT = 'FF666666';
const COUNT = '#,##0';
const MONEY = '#,##0.00';
const PCT = '0.0%';
const DAYS = '0.0';
const FORMATS = { money: MONEY, days: DAYS, datetime: 'dd/mm/yyyy hh:mm', date: 'dd/mm/yyyy' };

/* สีหัวของแต่ละขั้น [หัวคอลัมน์, แถบชื่อกลุ่ม] — ไฟล์กว้างมาก เลื่อนไปทางขวาแล้วต้องรู้ว่าอยู่ขั้นไหน */
const GROUP_FILLS = {
  lead: ['FF5B6770', 'FFEEF0F1'],
  assign: ['FF7A5C9E', 'FFF1ECF6'],
  meeting: ['FF2E7D9A', 'FFE8F3F7'],
  path: ['FF8A6D3B', 'FFF5EFE4'],
  deal: ['FF3D7A4F', 'FFE9F3EC'],
  so: ['FF1F5E3A', 'FFE3EFE7'],
  days: ['FFB5651D', 'FFFBEFE3'],
  total: ['FFC2843A', 'FFFCF3E8'],
  lost: ['FFA23B3B', 'FFF7E6E6'],
};

const solid = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

/** สตริงเวลาไทยจาก `leadReportRow` → วันที่จริงของ Excel (เรียง/กรอง/ลบกันได้)
 *  ⚠️ ตรึงเป็น `Z` โดยตั้งใจ — exceljs เขียนเลขวันจากค่า UTC และ Excel ไม่มีโซนเวลา ⇒ ตัวเลขบนเซลล์ = นาฬิกาไทย
 *  ไม่ว่าจะเปิดบนเครื่องไหน · ห้ามส่ง Date จาก timestamptz ดิบลงเซลล์ (จะได้เวลา UTC ช้าไป 7 ชม.) */
const excelDate = (text) => {
  const [date, time = '00:00'] = String(text).split(' ');
  return new Date(`${date}T${time}:00Z`);
};

const cellValue = (value, type) => {
  if (value == null || value === '') return null;   // ช่องว่างจริง ไม่ใช่ขีดหรือ 0
  return type === 'datetime' || type === 'date' ? excelDate(value) : value;
};

/** ตารางหัวสองชั้น: แถว 1 = ชื่อขั้น · แถว 2 = หัวคอลัมน์ · ข้อมูลเริ่มแถว 3 */
function writeGroupedSheet(book, name, groups, rows, frozenColumns) {
  const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', xSplit: frozenColumns, ySplit: 2 }] });
  const columns = groups.flatMap((group) => group.columns.map((column) => ({ ...column, group: group.key })));
  columns.forEach((column, index) => { sheet.getColumn(index + 1).width = column.width; });

  sheet.addRow([]);
  let start = 1;
  for (const group of groups) {
    const end = start + group.columns.length - 1;
    const cell = sheet.getCell(1, start);
    cell.value = group.label;
    if (end > start) sheet.mergeCells(1, start, 1, end);
    cell.font = { name: FONT, size: 11, bold: true };
    cell.fill = solid(GROUP_FILLS[group.key][1]);
    cell.alignment = { vertical: 'middle', indent: 1 };
    start = end + 1;
  }
  const header = sheet.addRow(columns.map((column) => column.label));
  sheet.getRow(1).height = 20;
  header.height = 44;
  columns.forEach((column, index) => {
    const cell = header.getCell(index + 1);
    cell.font = { name: FONT, size: 11, bold: true, color: { argb: HEADER_TEXT } };
    cell.fill = solid(GROUP_FILLS[column.group][0]);
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  for (const shaped of rows) {
    const row = sheet.addRow(columns.map((column) => cellValue(shaped[column.key], column.type)));
    row.font = { name: FONT, size: 11 };
    columns.forEach((column, index) => {
      if (FORMATS[column.type]) row.getCell(index + 1).numFmt = FORMATS[column.type];
    });
  }
  // กรองในตัวไฟล์ — คนรับส่วนใหญ่จะหั่นตามทีม/ช่องทาง/สถานะทันทีที่เปิด
  if (rows.length) {
    sheet.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2 + rows.length, column: columns.length } };
  }
  return sheet;
}

const DEFINITIONS = [
  'มอบหมาย = วันที่กดมอบหมายครั้งแรก · รอบมอบหมาย = จำนวนครั้งที่ถูกมอบหมาย (ตีกลับคิวคัดกรองแล้วมอบใหม่ = รอบใหม่) · เปลี่ยนคน = กดเปลี่ยนผู้รับผิดชอบระหว่างทาง',
  'นัดประชุม = วันที่กดบันทึกนัดครั้งแรก (ใช้นับวัน) · วันเวลาประชุม = วันเวลานัดที่ใส่ไว้ (อาจอยู่ในอนาคต)',
  'ผลหลังประชุมดูจากปลายทางของลีด เพราะระบบไม่มีช่องผลประชุม: เปิดดีล = ไปต่อ · ปิดลีด = ไม่ไปต่อพร้อมเหตุผล · ยังไม่ทั้งสองอย่าง = ยังไม่สรุป · บันทึกการประชุม = ข้อความที่พิมพ์ตอนกดนัด',
  'ดีล = ดีลที่ผูกกับลีดใบนั้น (ดีลที่เปิดเองโดยไม่ผูกลีดไม่อยู่ในไฟล์นี้) · FC = มูลค่าคาดการณ์ก่อน VAT รวมทุกดีลของลีด',
  'SO = ใบสั่งขายที่อนุมัติแล้ว ไม่ใช่ Rev. เก่า ไม่รวมใบค่าสรรพสามิต · วันที่ได้ SO = วันที่อนุมัติ · ยอดก่อน VAT = ยอดรวม − VAT',
  '% ต่อจากขั้นก่อน = ใบที่ผ่านทั้งสองขั้น ÷ ใบที่ถึงขั้นก่อน · เปิดดีลได้โดยไม่ต้องนัด จำนวนดีลจึงมากกว่าใบที่ผ่านนัดมา',
  'จำนวนวันนับเมื่อมีทั้งสองขั้น · ดีลที่เปิดโดยไม่ผ่านนัดไม่มีช่อง นัด → ดีล ให้ดูช่องวันสะสมแทน · ดีลที่ผูกย้อนหลังและเปิดก่อนขั้นก่อนหน้าเป็นช่องว่าง',
  'หลุดตอน = ขั้นสุดท้ายที่ไปถึงก่อนปิด · วันค้างที่ขั้นสุดท้าย = จากขั้นนั้นถึงวันปิด',
];

function writeSummarySheet(book, summary, infoText) {
  const sheet = book.addWorksheet(LEAD_REPORT_SHEETS.summary);
  const WIDTH = 12;
  sheet.getColumn(1).width = 38;
  for (let i = 2; i <= WIDTH; i += 1) sheet.getColumn(i).width = 16;

  const title = sheet.addRow(['รายงานลีด: ลีด > มอบหมาย > นัดประชุม > ดีล > SO']);
  title.font = { name: FONT, size: 14, bold: true };
  const info = sheet.addRow([infoText]);
  info.font = { name: FONT, size: 10 };
  info.getCell(1).fill = solid(INFO_FILL);
  sheet.mergeCells(2, 1, 2, WIDTH);

  const table = (heading, labels, rows, formats, totalRow = null) => {
    sheet.addRow([]);
    sheet.addRow([heading]).font = { name: FONT, size: 11, bold: true };
    const header = sheet.addRow(labels);
    header.height = 32;
    header.eachCell((cell) => {
      cell.font = { name: FONT, size: 11, bold: true, color: { argb: HEADER_TEXT } };
      cell.fill = solid(HEADER_FILL);
      cell.alignment = { vertical: 'middle', wrapText: true };
    });
    for (const values of totalRow ? [...rows, totalRow] : rows) {
      const row = sheet.addRow(values);
      row.font = { name: FONT, size: 11, bold: values === totalRow };
      formats.forEach((format, index) => { if (format) row.getCell(index + 1).numFmt = format; });
    }
  };

  const { totals, afterMeeting } = summary;
  table('1) ลีดไปถึงขั้นไหนบ้าง', ['ขั้น', 'จำนวนลีด', '% ของลีดทั้งหมด', 'ในนั้น ผ่านขั้นก่อนมา', '% ต่อจากขั้นก่อน'],
    summary.steps.map((s) => [s.label, s.count, s.ofAll, s.through, s.ofPrevious]), [null, COUNT, PCT, COUNT, PCT]);
  table('2) แต่ละขั้นใช้กี่วัน (นับเฉพาะลีดที่ไปถึงทั้งสองขั้น)',
    ['ช่วง', 'จำนวนลีด', 'ค่ากลาง (วัน)', 'เฉลี่ย (วัน)', 'เร็วสุด', 'ช้าสุด'],
    summary.durations.map((d) => [d.label, d.count, d.median, d.mean, d.min, d.max]), [null, COUNT, DAYS, DAYS, DAYS, DAYS]);
  table('3) ผลหลังประชุม (ลีดที่เคยนัดประชุม)', ['ผล', 'จำนวนลีด', '%'],
    afterMeeting.rows.filter((r) => r.count).map((r) => [r.label, r.count, r.share]), [null, COUNT, PCT],
    ['รวม', afterMeeting.total, afterMeeting.total ? 1 : null]);
  table('4) Lost — หลุดที่ขั้นไหน', ['หลุดตอน', 'จำนวนลีด', '% ของ Lost', 'ค่ากลางวันจากสร้างลีด', 'ค่ากลางวันค้างที่ขั้นสุดท้าย'],
    summary.lostStages.map((r) => [r.label, r.count, r.share, r.medianFromLead, r.medianStuck]), [null, COUNT, PCT, DAYS, DAYS],
    ['รวม Lost', totals.lost, totals.lost ? 1 : null]);
  table('5) เหตุผลที่ไม่ไปต่อ', ['เหตุผล', 'จำนวนลีด', '% ของ Lost', 'ในนั้น เคยประชุมแล้ว'],
    summary.lostReasons.map((r) => [LEAD_LOST_LABELS[r.code] || 'ไม่ระบุ (ใบก่อนเริ่มเก็บรหัส)', r.count, r.share, r.met]),
    [null, COUNT, PCT, COUNT]);
  table('6) ดีลและ SO ที่มาจากลีด', ['รายการ', 'จำนวนลีด', 'ยอดก่อน VAT', 'ยอดรวม VAT'], [
    ['เปิดดีล (ยอด = FC)', totals.deal, totals.forecast, null],
    ['ได้ SO อนุมัติ', totals.so, totals.soPreVat, totals.soTotal],
  ], [null, COUNT, MONEY, MONEY]);
  table('7) แยกตามเดือนที่สร้างลีด',
    ['เดือน', 'ลีด', 'มอบหมาย', 'นัดประชุม', 'เปิดดีล', 'ได้ SO', 'Lost', 'ยังไม่สรุป', '% นัดประชุม', '% เปิดดีล', 'FC (ก่อน VAT)', 'SO ก่อน VAT'],
    summary.months.map((m) => [formatMonthLabel(m.month), m.leads, m.assigned, m.meeting, m.deal, m.so, m.lost, m.open,
      m.meetingRate, m.dealRate, m.forecast, m.soPreVat]),
    [null, COUNT, COUNT, COUNT, COUNT, COUNT, COUNT, COUNT, PCT, PCT, MONEY, MONEY]);

  sheet.addRow([]);
  sheet.addRow(['นิยาม']).font = { name: FONT, size: 11, bold: true };
  for (const text of DEFINITIONS) sheet.addRow([text]).font = { name: FONT, size: 10, color: { argb: NOTE_TEXT } };
}

/**
 * @param leads  แถวจาก `sales_leads` (กรองช่วง/ขอบเขตมาแล้ว)
 * @param meta   { from, to, label, generatedAt, now, by, teamNames, related } — บอกที่มาของไฟล์
 *               `teamNames` = Map รหัสทีม→ชื่อ จากทะเบียนจริง (ไม่ส่ง = ป้ายเป็นรหัสดิบ)
 *               `related`   = ประวัติ/ดีล/SO จาก `loadLeadReportRelated`
 */
export async function buildLeadReportBuffer(leads = [], meta = {}) {
  const book = new ExcelJS.Workbook();
  book.creator = 'Scent & Sense';
  const entries = leadReportEntries(leads, meta.related, { now: meta.now || null });
  const summary = leadFunnelSummary(entries, { monthOf: (lead) => businessMonthKey(lead.createdAt) });

  /* บรรทัดที่มาบอกว่าไฟล์นี้คือช่วงไหน ใครโหลด เมื่อไร — ไฟล์ Excel เดินทางต่อได้
     ไกลกว่าหน้าจอมาก ถ้าไม่ประทับไว้ อีกสองสัปดาห์ไม่มีใครรู้ว่ามันคือข้อมูลของช่วงไหน */
  const span = meta.label
    ? `${meta.label}${meta.from && meta.to ? ` (${meta.from} ถึง ${meta.to})` : ''}`
    : meta.from && meta.to ? `${meta.from} ถึง ${meta.to}` : 'ทั้งหมด (ไม่ระบุช่วง)';
  const excluded = summary.total - summary.counted;
  writeSummarySheet(book, summary, `ลีดที่รับเข้า ช่วง ${span} · ${leads.length} ใบ`
    + `${excluded ? ` · นับในสรุป ${summary.counted} ใบ (ตัดลีดซ้ำ/ข้อมูลติดต่อผิด ${excluded} ใบ)` : ''}`
    + `${meta.by ? ` · ดาวน์โหลดโดย ${meta.by}` : ''}`
    + `${meta.generatedAt ? ` · ${meta.generatedAt}` : ''}`
    + ' · วันเวลาทุกช่องเป็นเวลาไทย');

  /* ⚠️ **ต้องส่งแมปทีมต่อ** — จุดนี้คือที่เดียวที่แมปจะหล่นหายได้เงียบ ๆ แล้วไฟล์
     ยังออกมาปกติ (ป้ายกลายเป็นรหัสดิบเฉพาะทีมที่สร้างใหม่) */
  writeGroupedSheet(book, LEAD_REPORT_SHEETS.leads, LEAD_REPORT_GROUPS,
    entries.map(({ lead, funnel }) => leadReportRow(lead, { teamNames: meta.teamNames || null, funnel })), 2);
  writeGroupedSheet(book, LEAD_REPORT_SHEETS.meetings, LEAD_MEETING_GROUPS,
    entries.flatMap(({ lead, funnel }) => leadMeetingRows(lead, funnel)), 2);

  return book.xlsx.writeBuffer();
}
