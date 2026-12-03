// ── ถ้อยคำของใบสั่งขายย้อนหลัง (มติ 22/09 · mig 0374) — ชุดข้อมูลม็อก mockups/legacy-so-service-flow ──────
// สยามพิวรรธน์ · 4 โซน (บรรทัดแบบใบเสนอราคา: จำนวน 72/48/36/48 × 1,200) · 261,936 · ยกมา 196,452 ครอบ ม.ค.–ก.ย.
// + งวด ต.ค.–ธ.ค. 65,484
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HISTORICAL_ALIGNMENT_MISSING_SAVED, HISTORICAL_APPROVE_TOAST, HISTORICAL_PACK_QTY_NOT_STORED_REPLAYED, HISTORICAL_PACK_QTY_NOT_STORED_SAVED,
  HISTORICAL_QUOTE_SERVICE_SUFFIX, HISTORICAL_SETUP_ISSUE_TEXT, PACKS_ROUNDS_HEAD, historicalAfterSendRail, historicalApprovalFacts, historicalBillingDatesText,
  historicalCancelEffect, historicalQuoteServiceDiff, historicalQuoteServiceMismatch,
  historicalCancelPrompt, historicalCancelToast, historicalCoverageSegments, historicalOpeningVoidSummary, historicalOpeningRejectNote, historicalOverrideNote, historicalRejectDetail,
  historicalPacksCellText, historicalPacksRoundsText, historicalRoundsCellText, historicalRoundsSoldText, historicalServiceTotals, historicalSetupIncompleteMessage,
  historicalServiceProgress, historicalStatusCopy, historicalWithdrawDetail, historicalWorkflowSteps,
  historicalZoneState, quoteLineText,
} from './historicalOrderCopy.js';
import { SERVICE_ROUNDS_UNIT } from './serviceOrders.js';
import { PACK_COLUMN_LABEL, linePackQtyText } from './linePackView.js';
import { HISTORICAL_CORRECTION_PATH, HISTORICAL_STATUS_NOTE } from './historicalOrders.js';
import { historicalApprovalPrompt } from '../approvalPrompt.js';
import { workflowStepsFromIndex } from '../documentControlModel.js';
import { planHistoricalServiceOrder } from './historicalOrderPlan.js';

const TODAY = '2026-09-22';
const ORDER = {
  id: 'SOR-H1', orderNumber: 'SO-26090051-0', origin: 'historical', status: 'pending_approval',
  customerName: 'บจก. สยามพิวรรธน์', customer: { arCode: 'AR-1207' },
  subtotal: 244800, vatAmount: 17136, totalAmount: 261936, notes: null,
  createdBy: 'U-PIM', createdByName: 'พิมพ์ชนก รัตนา',
  submittedBy: 'U-PIM', submittedByName: 'พิมพ์ชนก รัตนา', submittedAt: '2026-09-22T03:00:00.000Z',
  approvedAt: null, approvedBy: null, approvedByName: null, approvalMode: 'standard',
  serviceContractId: 'CTR-H1',
  lines: [
    { id: 'L1', serviceZoneId: 'Z-1002-01', productId: 'P-PKG', fgCode: 'FG-SNS-02-001-0012', qty: 72, unit: 'แพ็คเกจ', unitPrice: 1200, discountAmount: 0, lineTotal: 86400 },
    { id: 'L2', serviceZoneId: 'Z-1002-02', productId: 'P-PKG', fgCode: 'FG-SNS-02-001-0012', qty: 48, unit: 'แพ็คเกจ', unitPrice: 1200, discountAmount: 0, lineTotal: 57600 },
    { id: 'L3', serviceZoneId: 'Z-1002-03', productId: 'P-PKG', fgCode: 'FG-SNS-02-001-0012', qty: 36, unit: 'แพ็คเกจ', unitPrice: 1200, discountAmount: 0, lineTotal: 43200 },
    { id: 'L4', serviceZoneId: 'Z-1044-01', productId: 'P-PKG', fgCode: 'FG-SNS-02-001-0012', qty: 48, unit: 'แพ็คเกจ', unitPrice: 1200, discountAmount: 0, lineTotal: 57600 },
  ],
};
/* แถวโซนจาก loadHistoricalOrderExtras — พกบรรทัดแบบใบเสนอราคามาด้วย (จำนวนของบรรทัดไม่ใช่ "แพ็ค" · มติ 23/09)
   + แพ็คต่อรอบของโซน (`packsPerRound` จาก sales_order_line_zones · มติ 26/09 A3/O9 · mig 0394) + จำนวนรอบบริการ (`rounds` · คำตามมติ 29/09) */
const LINE_ZONES = [
  { zoneId: 'Z-1002-01', zoneCode: 'Z-1002-01', zoneName: 'ชั้น G ล็อบบี้', siteId: 'ST-1002', siteCode: 'ST-1002', siteName: 'สยามพารากอน', packsPerRound: 2 },
  { zoneId: 'Z-1002-02', zoneCode: 'Z-1002-02', zoneName: 'ชั้น M ทางเชื่อม BTS', siteId: 'ST-1002', siteCode: 'ST-1002', siteName: 'สยามพารากอน', packsPerRound: 1 },
  { zoneId: 'Z-1002-03', zoneCode: 'Z-1002-03', zoneName: 'ห้องน้ำหญิง ชั้น 1', siteId: 'ST-1002', siteCode: 'ST-1002', siteName: 'สยามพารากอน', packsPerRound: 1 },
  { zoneId: 'Z-1044-01', zoneCode: 'Z-1044-01', zoneName: 'ทางเข้าหลัก', siteId: 'ST-1044', siteCode: 'ST-1044', siteName: 'สยามดิสคัฟเวอรี่', packsPerRound: 2 },
].map((zone, index) => {
  const { fgCode, qty, unit, unitPrice, discountAmount, lineTotal } = ORDER.lines[index];
  return { ...zone, fgCode, qty, unit, unitPrice, discountAmount, lineTotal, rounds: 12 };
});
/* ⭐ มติเจ้าของ 29/09 ("ลำดับนี้ใช้กับ SO ใหม่และ SO ย้อนหลัง"): คำเดียวกับใบใหม่
   ⭐ มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ
     ⇒ หัวแถว "รอบละกี่แพ็ค · จำนวนรอบบริการ" · ค่ารวม "รวม 6 แพ็ค/รอบ · 12 เดือน/โซน" · รายโซน "… 2 แพ็ค/รอบ × 12 เดือน"
     (ของเดิมยึด "จำนวนรอบบริการ · รอบละกี่แพ็ค: 12 รอบ/โซน · รวม 6 แพ็ค/รอบ — … 12 รอบ × 2 แพ็ค/รอบ" · ตัวเลขชุดเดิมทุกตัว) */
const PACKS_ROW = 'รอบละกี่แพ็ค · จำนวนรอบบริการ: รวม 6 แพ็ค/รอบ · 12 เดือน/โซน — ชั้น G ล็อบบี้ 2 แพ็ค/รอบ × 12 เดือน'
  + ' · ชั้น M ทางเชื่อม BTS 1 แพ็ค/รอบ × 12 เดือน · ห้องน้ำหญิง ชั้น 1 1 แพ็ค/รอบ × 12 เดือน · ทางเข้าหลัก 2 แพ็ค/รอบ × 12 เดือน';
const PACKS_WARN = /^⚠️ ยังไม่ใส่รอบละกี่แพ็ค/;
/* คำที่ยอมให้มี "แพ็ค" (มติ 26/09 — IMPL_PLAN_D §0.2 ข้อ 14 · ป้ายตามมติ 29/09): แพ็คเกจ · แต่ละครั้งกี่แพ็ค · แพ็ค/รอบ เท่านั้นในไฟล์นี้
   · "แพ็คต่อรอบ" (ป้ายเดิมก่อนมติ 29/09) ไม่ยอมแล้ว
   ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติเจ้าของ 23/09 "ต้องไม่ควรแตกต่างจาก form ใบเสนอราคา" + 08/10 ข้อ A1–A2 · ข้อวินิจฉัย 7 ·
     แผน IMPL_PLAN_PR5 §5 แถว G9): เดิมยอมสามรูป — วันนี้เพิ่มสองรูปของเลขแพ็คของบรรทัด: ชื่อหัวคอลัมน์ "แพ็ค/เดือน" และวลีของมติ A1
     "n แพ็ค × m เดือน" (ตามด้วยจำนวนเดือนเสมอ ⇒ อ่านได้ความหมายเดียว) · ไม่ได้คลายด่าน: "N แพ็ค" เปล่า ๆ · "2 แพ็ค × 12" ที่ไม่มีหน่วยเดือน ·
     "แพ็คต่อรอบ" ยังถูกจับเหมือนเดิม (ตัวจับทดสอบตัวเองที่ยามรวมท้ายไฟล์ — ห้ารูป) */
const LOOSE_PACK = /(?<!กี่)แพ็ค(?!เกจ|\/รอบ|\/เดือน| × [\d,]+ เดือน)/;
const CONTRACT = {
  id: 'CTR-H1', source: 'external', status: 'draft', kind: 'service', contractNo: null,
  externalDocKind: 'customer_po', externalRef: 'PO-SPW-2026-0118',
  contractDate: '2026-01-01', effectiveDate: '2026-01-01', expiryDate: '2026-12-31',
  metadata: { historicalSalesOrderId: 'SOR-H1' },
};
const FILE = { id: '6f1c7e0a-0000-4000-8000-000000000001', fileName: 'PO-SPW-2026-0118.pdf', docType: 'external_doc' };
const OPENING = {
  id: 'SOI-1', seq: 1, kind: 'opening', label: 'งวดยกมา', amount: 196452, status: 'pending', frozenAt: null,
  dueDate: null, coversFrom: '2026-01-01', coversTo: '2026-09-30', paidOn: '2026-09-15',
  evidence: [{ storagePath: 'sales-orders/SOR-H1/payments/iv.pdf', fileName: 'IV-2601…IV-2609 Express.pdf' }],
};
const REGULAR = {
  id: 'SOI-2', seq: 2, kind: 'regular', label: 'งวด ต.ค.–ธ.ค. 2026', amount: 65484, status: 'pending', frozenAt: null,
  dueDate: '2026-10-01', coversFrom: '2026-10-01', coversTo: '2026-12-31',
};
const EXTRAS = { installments: [REGULAR, OPENING], contract: CONTRACT, contractFiles: [FILE], lineZones: LINE_ZONES, signedFile: FILE };
const APPROVED = {
  ...ORDER, status: 'approved', approvedAt: '2026-09-22T06:00:00.000Z', approvedBy: 'U-SUP', approvedByName: 'วรเชษฐ์ ทองดี',
  lineZones: LINE_ZONES,
};
const TERMS = LINE_ZONES.map((z, i) => ({ id: `SZT-${i}`, zoneId: z.zoneId, salesOrderId: 'SOR-H1' }));
const CONFIRMED_OPENING = { ...OPENING, status: 'confirmed', frozenAt: '2026-09-22T06:00:00.000Z', confirmedByName: 'กนกวรรณ', confirmedAt: '2026-09-22T08:00:00.000Z' };
const plan = (siteId) => ({ id: `SP-${siteId}`, siteId, salesOrderId: 'SOR-H1', isActive: true });

/* 🔴 ห้ามมีประโยคไหนบอกว่าใบย้อนหลัง "นับ Actual" — ทุก "นับ Actual" ต้องมี "ไม่" นำหน้าติดกัน */
const OUTPUTS = [];
const collect = (value) => {
  if (typeof value === 'string') OUTPUTS.push(value);
  else if (Array.isArray(value)) value.forEach(collect);
  else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  return value;
};
const affirmsActual = (s) => {
  for (let i = s.indexOf('นับ Actual'); i >= 0; i = s.indexOf('นับ Actual', i + 1)) {
    if (s.slice(Math.max(0, i - 3), i) !== 'ไม่') return true;
  }
  return false;
};

// ── สถานะ ─────────────────────────────────────────────────────────────────────────────────────
test('สถานะ: ป้ายเท่าใบปกติ · คำอธิบายเป็นของใบย้อนหลัง · อนุมัติแล้ว = ไม่นับ Actual', () => {
  assert.equal(collect(historicalStatusCopy('pending_approval')).label, 'รอผู้จัดการฝ่ายขายอนุมัติ');
  assert.equal(historicalStatusCopy('approved').description, HISTORICAL_STATUS_NOTE);
  assert.equal(collect(historicalStatusCopy('rejected')).tone, 'danger');
  assert.match(collect(historicalStatusCopy('cancelled')).description, /คีย์ใบใหม่/);
  assert.match(collect(historicalStatusCopy('draft')).description, /บันทึกและส่งอนุมัติ/);
  // สถานะที่ใบย้อนหลังไม่มี = ไม่เดาความหมาย แต่ยังไม่ปล่อยว่าง
  assert.deepEqual(collect(historicalStatusCopy('approval_revoked')), { label: 'approval_revoked', tone: 'muted', description: HISTORICAL_STATUS_NOTE });
  for (const status of ['draft', 'pending_approval', 'rejected', 'approved', 'cancelled']) {
    assert.doesNotMatch(historicalStatusCopy(status).description, /ยอดถูกนับเป็น Actual/);
  }
});

// ── รางก้าว ─────────────────────────────────────────────────────────────────────────────────
const labelsOf = ({ steps }) => steps.map((s) => s.label);
const statesOf = (result, cancelled = false) => workflowStepsFromIndex(result.steps, result.index, cancelled).map((s) => s.state);

test('รางก้าว: รออนุมัติ = 5 ขั้นตามม็อก · ชี้ขั้น AE Sup · บัญชีขึ้นคิวหลังอนุมัติ', () => {
  const r = collect(historicalWorkflowSteps(ORDER, [OPENING, REGULAR], [], [], TODAY));
  assert.deepEqual(labelsOf(r), ['คีย์ใบ', 'ผู้จัดการฝ่ายขายอนุมัติ', 'บัญชีรับรองงวดยกมา', 'TS ตั้งรอบ', 'เข้าบริการ']);
  assert.equal(r.index, 1);
  assert.deepEqual(statesOf(r), ['done', 'current', 'pending', 'pending', 'pending']);
  assert.equal(r.steps[0].hint, 'พิมพ์ชนก รัตนา · 22/09/2026');
  assert.equal(r.steps[1].hint, 'รอผู้จัดการฝ่ายขาย · ไม่นับ Actual');
  assert.equal(r.steps[2].hint, 'ขึ้นคิวบัญชีหลังผู้จัดการฝ่ายขายอนุมัติ');
  assert.equal(r.steps[3].hint, 'หลังผู้จัดการฝ่ายขายอนุมัติ · 4 โซน', 'ก่อนอนุมัตินับโซนจากบรรทัด');
  assert.equal(r.steps[4].hint, 'รอบัญชีรับรองงวด');
});

test('รางก้าว: ร่าง/ตีกลับชี้ขั้นคีย์ใบ · ยกเลิกทั้งรางเป็นสถานะยกเลิก', () => {
  const draft = collect(historicalWorkflowSteps({ ...ORDER, status: 'draft' }, [OPENING, REGULAR], [], [], TODAY));
  assert.equal(draft.index, 0);
  assert.match(draft.steps[0].hint, /ยังไม่ส่งอนุมัติ/);
  const rejected = collect(historicalWorkflowSteps({ ...ORDER, status: 'rejected', rejectedByName: 'วรเชษฐ์ ทองดี' }, [], [], [], TODAY));
  assert.equal(rejected.index, 0);
  assert.equal(rejected.steps[0].hint, 'ตีกลับให้แก้ไข (วรเชษฐ์ ทองดี)');
  assert.match(rejected.steps[1].hint, /ตีกลับแล้ว/);
  const cancelled = collect(historicalWorkflowSteps({ ...ORDER, status: 'cancelled' }, [OPENING], [], [], TODAY));
  assert.ok(statesOf(cancelled, true).every((s) => s === 'cancelled'));
  // ยกเลิกหลังอนุมัติ: ขั้นที่ยังไม่เกิดพูดว่าใบยกเลิกแล้ว ไม่ใช่ "รอ…" ที่ไม่มีวันมาถึง
  const voided = collect(historicalWorkflowSteps({ ...APPROVED, status: 'cancelled' }, [OPENING], TERMS, [], TODAY));
  assert.deepEqual(voided.steps.slice(2).map((s) => s.hint), [
    'ใบยกเลิกแล้ว', 'ใบยกเลิกแล้ว · 4 โซน', 'ใบยกเลิกแล้ว — รอบขายของโซนหยุดตามใบ',
  ]);
  assert.equal(voided.steps[1].hint, 'วรเชษฐ์ ทองดี · 22/09/2026');
});

test('รางก้าว: อนุมัติแล้ว → รอบัญชี · TS ตั้งรอบก่อนบัญชีได้ (ขั้นที่เสร็จประกาศ done เอง)', () => {
  const reported = { ...OPENING, status: 'reported', frozenAt: APPROVED.approvedAt };
  const waitFn = collect(historicalWorkflowSteps(APPROVED, [reported, REGULAR], TERMS, [], TODAY));
  assert.equal(waitFn.index, 2);
  assert.equal(waitFn.steps[1].hint, 'วรเชษฐ์ ทองดี · 22/09/2026');
  assert.equal(waitFn.steps[2].hint, 'รอบัญชีรับรอง');
  assert.equal(waitFn.steps[3].hint, 'รอฝ่าย TS · 4 โซน');
  // TS ตั้งรอบครบทั้งสองไซต์แล้ว แต่บัญชียังไม่รับรอง ⇒ ขั้น TS ติ๊กถูก หมุดยังอยู่ที่บัญชี
  const tsFirst = historicalWorkflowSteps(APPROVED, [reported, REGULAR], TERMS, [plan('ST-1002'), plan('ST-1044')], TODAY);
  assert.equal(tsFirst.index, 2);
  assert.deepEqual(statesOf(tsFirst), ['done', 'done', 'current', 'done', 'pending']);
});

test('รางก้าว: บัญชีรับรองแล้ว → TS ตั้งรอบทีละไซต์ → อยู่ในช่วงบริการ (ถึง "จ่ายถึง")', () => {
  const waitTs = collect(historicalWorkflowSteps(APPROVED, [CONFIRMED_OPENING, REGULAR], TERMS, [], TODAY));
  assert.equal(waitTs.index, 3);
  assert.equal(waitTs.steps[2].hint, 'กนกวรรณ · 22/09/2026');
  assert.equal(waitTs.steps[4].hint, 'ถึง 30/09/2026');
  // รอบของไซต์เดียว = 3 จาก 4 โซน · รอบที่ปิดใช้งาน/ของใบอื่นไม่นับ
  const partial = collect(historicalWorkflowSteps(APPROVED, [CONFIRMED_OPENING, REGULAR], TERMS, [
    plan('ST-1002'), { ...plan('ST-1044'), isActive: false }, { ...plan('ST-1044'), salesOrderId: 'SOR-OTHER' },
  ], TODAY));
  assert.equal(partial.index, 3);
  assert.equal(partial.steps[3].hint, 'ตั้งรอบแล้ว 3/4 โซน');
  const running = collect(historicalWorkflowSteps(APPROVED, [CONFIRMED_OPENING, REGULAR], TERMS, [plan('ST-1002'), plan('ST-1044')], TODAY));
  assert.equal(running.index, 4, 'ผ่านทุกด่าน = อยู่ในช่วงบริการ (ขั้นสุดท้ายเป็นปัจจุบัน ไม่ใช่จบ)');
  assert.equal(running.steps[3].hint, 'ตั้งรอบครบ 4 โซน');
  // เงินครอบถึงวันที่ผ่านไปแล้ว = บอกว่านัดหลังจากนี้ติดด่านเงิน
  const lapsed = collect(historicalWorkflowSteps(APPROVED, [CONFIRMED_OPENING, REGULAR], TERMS, [], '2026-10-05'));
  assert.match(lapsed.steps[4].hint, /เงินครอบถึง 30\/09\/2026 — นัดหลังจากนี้ติดด่านเงิน/);
  // ไซต์ของโซนมากับรอบขายของโซนเองก็ได้ (ไม่มี lineZones)
  const bare = historicalWorkflowSteps({ ...APPROVED, lineZones: undefined }, [CONFIRMED_OPENING],
    TERMS.map((t, i) => ({ ...t, siteId: LINE_ZONES[i].siteId })), [plan('ST-1002'), plan('ST-1044')], TODAY);
  assert.equal(bare.steps[3].hint, 'ตั้งรอบครบ 4 โซน');
});

test('รางก้าว: ใบ ฿0 ไม่มีขั้นบัญชี · ใบไม่มีงวดยกมาใช้งวดแรก', () => {
  const zero = collect(historicalWorkflowSteps({ ...APPROVED, totalAmount: 0, subtotal: 0, vatAmount: 0 }, [], TERMS, [], TODAY));
  assert.deepEqual(labelsOf(zero), ['คีย์ใบ', 'ผู้จัดการฝ่ายขายอนุมัติ', 'TS ตั้งรอบ', 'เข้าบริการ']);
  assert.equal(zero.index, 2);
  assert.equal(zero.steps[3].hint, 'ใบยอด 0 บาท — ไม่มีด่านเงิน');
  const firstRow = { ...REGULAR, amount: 261936, coversFrom: '2026-01-01', frozenAt: APPROVED.approvedAt };
  const noOpening = collect(historicalWorkflowSteps(APPROVED, [firstRow], TERMS, [], TODAY));
  assert.equal(noOpening.steps[2].label, 'บัญชีรับรองงวดแรก');
  assert.equal(noOpening.steps[2].hint, 'รอลูกค้าจ่าย แล้วฝ่ายขายแจ้งชำระ');
});

// ── ฝั่งบริการของหน้าใบ (สรุปงานบริการ → รางก้าว/การ์ดโซน) ───────────────────────────────────────
const SERVICE_SUMMARY = {
  allocation: {
    sites: [
      { siteId: 'ST-1002', zones: [{ id: 'Z-1002-01' }, { id: 'Z-1002-02' }, { id: 'Z-1002-03' }], hasPlan: true },
      { siteId: 'ST-1044', zones: [{ id: 'Z-1044-01' }], hasPlan: false },
    ],
  },
};

test('สรุปงานบริการ → terms/plans ของรางก้าว — "ตั้งรอบแล้ว" นับรายไซต์', () => {
  const progress = historicalServiceProgress(SERVICE_SUMMARY, 'SOR-H1');
  assert.deepEqual(progress.plannedSiteIds, ['ST-1002']);
  assert.equal(progress.terms.length, 4);
  assert.deepEqual(progress.terms[0], { zoneId: 'Z-1002-01', siteId: 'ST-1002' });
  assert.deepEqual(progress.plans, [{ siteId: 'ST-1002', salesOrderId: 'SOR-H1', isActive: true }]);
  // ป้อนรางก้าวได้ตรง ๆ: 3 ใน 4 โซนของใบนี้อยู่ที่ไซต์ที่ตั้งรอบแล้ว
  const rail = collect(historicalWorkflowSteps(APPROVED, [CONFIRMED_OPENING, REGULAR], progress.terms, progress.plans, TODAY));
  assert.equal(rail.steps[3].hint, 'ตั้งรอบแล้ว 3/4 โซน');
  // อ่านสรุปไม่ขึ้น = ไม่มีอะไรเลย (ผู้เรียกไม่ต้องกันเอง)
  assert.deepEqual(historicalServiceProgress(null), { terms: [], plans: [], plannedSiteIds: [] });
});

test('🔴 สถานะรอบรายโซน: ไม่รู้ = บอกว่าไม่รู้ ไม่ใช่เดาว่า "ยังไม่ตั้งรอบ"', () => {
  const zone = { zoneId: 'Z-1002-01', siteId: 'ST-1002' };
  assert.equal(collect(historicalZoneState(ORDER, zone)), 'รอผู้จัดการฝ่ายขายอนุมัติ');
  assert.equal(collect(historicalZoneState({ ...ORDER, status: 'cancelled' }, zone)), 'ใบยกเลิกแล้ว');
  assert.equal(collect(historicalZoneState(APPROVED, zone, { loading: true })), 'กำลังตรวจรอบบริการ…');
  assert.equal(collect(historicalZoneState(APPROVED, zone, { plannedSiteIds: null })), 'ตรวจรอบบริการไม่ขึ้น — ดูที่แท็บงานบริการ');
  assert.equal(collect(historicalZoneState(APPROVED, zone, { plannedSiteIds: ['ST-1002'] })), 'ตั้งรอบแล้ว');
  assert.equal(collect(historicalZoneState(APPROVED, zone, { plannedSiteIds: [] })), 'ยังไม่ตั้งรอบ — รอฝ่าย TS');
});

// ── แถบ "ช่วงบริการ" ────────────────────────────────────────────────────────────────────────
test('ช่วงบริการ: ท่อนที่เปิดแล้ววัดจาก "จ่ายถึง" · ที่เหลือต่อจากวันถัดไป', () => {
  const bounds = { start: CONTRACT.effectiveDate, end: CONTRACT.expiryDate };
  const paid = collect(historicalCoverageSegments([CONFIRMED_OPENING, REGULAR], bounds));
  assert.equal(paid.through, '2026-09-30');
  assert.deepEqual(paid.segments.map((s) => [s.kind, s.from, s.to]), [
    ['paid', '2026-01-01', '2026-09-30'],
    ['due', '2026-10-01', '2026-12-31'],
  ]);
  assert.equal(paid.segments[0].label, 'เปิดบริการถึง 30/09/2026');
  // ยังไม่มีงวดที่บัญชีรับรอง = ทั้งช่วงยังรอชำระ (ไม่มีท่อน paid)
  const none = collect(historicalCoverageSegments([OPENING, REGULAR], bounds));
  assert.equal(none.through, null);
  assert.deepEqual(none.segments.map((s) => s.kind), ['due']);
  // เก็บครบทั้งสัญญา = ไม่มีท่อนรอชำระ
  const full = collect(historicalCoverageSegments(
    [CONFIRMED_OPENING, { ...REGULAR, status: 'confirmed' }], bounds,
  ));
  assert.deepEqual(full.segments.map((s) => s.kind), ['paid']);
  // ไม่มีช่วงสัญญา = ไม่วาดแถบ (ห้ามเดาวันเอง)
  assert.equal(historicalCoverageSegments([CONFIRMED_OPENING], { start: null, end: '2026-12-31' }), null);
  assert.equal(historicalCoverageSegments([CONFIRMED_OPENING], { start: '2026-12-31', end: '2026-01-01' }), null);
});

// ── โมดัลอนุมัติ ────────────────────────────────────────────────────────────────────────────
test('โมดัลอนุมัติ: ชุดม็อก — ตรวจลูกค้า/สัญญา/ไฟล์/โซนรายไซต์/เงิน/งวด · ผลลัพธ์ 3 ข้อ', () => {
  const facts = collect(historicalApprovalFacts(ORDER, EXTRAS));
  assert.equal(facts.subject, 'ใบสั่งขาย SO-26090051-0');
  assert.deepEqual(facts.checklist, [
    'ลูกค้า: AR-1207 · บจก. สยามพิวรรธน์',
    'เอกสารแทนสัญญา: ใบสั่งซื้อของลูกค้า (PO) PO-SPW-2026-0118 · 01/01/2026–31/12/2026 — อนุมัติพร้อมใบนี้ ไม่ต้องอนุมัติสัญญาแยก',
    'ไฟล์ที่ผูกเป็นหลักฐานลงนามของสัญญา: PO-SPW-2026-0118.pdf',
    'โซน: 4 โซน — ST-1002 สยามพารากอน 3 โซน · ST-1044 สยามดิสคัฟเวอรี่ 1 โซน',
    /* ⭐ PR-D (มติ 26/09 A3/O9 · mig 0394): แพ็คต่อรอบของแต่ละโซนคือ packageQty ของรอบขายที่เปิดตอนอนุมัติ ⇒ ผู้อนุมัติต้องเห็น */
    PACKS_ROW,
    'รายการ: FG-SNS-02-001-0012 72 แพ็คเกจ × ฿1,200.00 = ฿86,400.00'
      + ' · FG-SNS-02-001-0012 48 แพ็คเกจ × ฿1,200.00 = ฿57,600.00 (2 โซน)'
      + ' · FG-SNS-02-001-0012 36 แพ็คเกจ × ฿1,200.00 = ฿43,200.00',
    'ยอดรวมทั้งสิ้น: ฿261,936.00 — ยอดรวมสินค้า/บริการ ฿244,800.00 · ภาษีมูลค่าเพิ่ม ฿17,136.00',
    'งวดยกมา: ฿196,452.00 · ครอบบริการ 01/01/2026–30/09/2026 · รับเงิน 15/09/2026 · หลักฐาน 1 ไฟล์',
    'งวดที่ยังต้องเก็บ: งวด ต.ค.–ธ.ค. 2026 ฿65,484.00 ครบกำหนด 01/10/2026',
    'ยอดงวดรวม = ยอดใบ · ช่วงบริการต่อเนื่อง 01/01/2026–31/12/2026 ไม่มีช่องโหว่',
  ]);
  assert.deepEqual(facts.effects, [
    'เอกสารแทนสัญญา ใบสั่งซื้อของลูกค้า (PO) PO-SPW-2026-0118 อนุมัติ ออกเลข CT แล้วผูกกับใบนี้ (มีผล 01/01/2026–31/12/2026)',
    'ส่งงวดยกมา ฿196,452.00 (ครอบบริการ 01/01/2026–30/09/2026) ให้บัญชีรับรอง',
    'งวดที่ยังต้องเก็บ 1 งวดขึ้นทะเบียนการชำระ — ฝ่ายขายแจ้งชำระเมื่อลูกค้าจ่าย',
    /* มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ (ของเดิม "· จำนวนรอบบริการ 12 รอบ/โซน · รวม 6 แพ็ค/รอบ") */
    '4 โซนใน 2 ไซต์ · รวม 6 แพ็ค/รอบ · จำนวนรอบบริการ 12 เดือน/โซน ขึ้นคิว TS งานเข้าใหม่ › รอตั้งรอบ — นัดขึ้นตารางได้เมื่อบัญชีรับรองงวดยกมา',
  ]);
  // ป้อนตัวสร้างโมดัลได้ตรง ๆ — ปกติและ override ใช้รายการตรวจชุดเดียวกัน
  const prompt = collect(historicalApprovalPrompt(facts));
  assert.equal(prompt.confirmLabel, 'อนุมัติใบย้อนหลัง');
  const override = collect(historicalApprovalPrompt({ ...facts, override: { note: historicalOverrideNote } }));
  assert.match(override.detail, /Admin Override/);
  assert.equal(override.detail.split('สิ่งที่จะเกิดขึ้นทันที:')[0], prompt.detail.split('สิ่งที่จะเกิดขึ้นทันที:')[0]);
});

test('โมดัลอนุมัติ: ไฟล์ที่จะเป็นหลักฐานลงนามต้องบอกชื่อ · ไม่มีไฟล์ = บอกว่าอนุมัติไม่ได้', () => {
  const two = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, contractFiles: [FILE, { ...FILE, id: 'x', fileName: 'แนบเพิ่ม.pdf' }] }));
  assert.ok(two.checklist.includes('ไฟล์ที่ผูกเป็นหลักฐานลงนามของสัญญา: PO-SPW-2026-0118.pdf (จาก 2 ไฟล์ที่แนบ)'));
  const none = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, contractFiles: [], signedFile: null }));
  assert.ok(none.checklist.includes('ไฟล์เอกสารแทนสัญญา: ยังไม่มีไฟล์ — อนุมัติไม่ได้จนกว่าจะเห็นไฟล์'));
});

test('🔴 โมดัลอนุมัติ: ของเสริมโหลดไม่ขึ้น = บอกว่า "โหลดไม่ขึ้น" ในรายการ ไม่ใช่ซ่อนแถว', () => {
  const facts = collect(historicalApprovalFacts(ORDER, { installments: [OPENING, REGULAR], extrasError: 'timeout' }));
  assert.match(facts.checklist[0], /โหลดข้อมูลประกอบไม่ขึ้น \(timeout\)/);
  assert.ok(facts.checklist.includes('เอกสารแทนสัญญา: โหลดไม่ขึ้น — เปิดใบใหม่ก่อนอนุมัติ'));
  assert.ok(facts.checklist.includes('ไฟล์เอกสารแทนสัญญา: โหลดไม่ขึ้น — อนุมัติไม่ได้จนกว่าจะเห็นไฟล์'));
  // โซนยังนับได้จากบรรทัดของใบ (ไม่มีชื่อไซต์ก็ไม่เดา) · รายการยังอ่านจากบรรทัดของใบได้
  assert.ok(facts.checklist.includes('โซน: 4 โซน'));
  assert.ok(facts.checklist.some((l) => l.startsWith('รายการ: FG-SNS-02-001-0012 72 แพ็คเกจ × ฿1,200.00')));
  // ใบไม่พกบรรทัดมา = ถอยไปอ่านแถวโซนของเสริม (มีจำนวน/ราคาเหมือนกัน)
  const fromZones = collect(historicalApprovalFacts({ ...ORDER, lines: [] }, EXTRAS));
  assert.ok(fromZones.checklist.includes('โซน: 4 โซน — ST-1002 สยามพารากอน 3 โซน · ST-1044 สยามดิสคัฟเวอรี่ 1 โซน'));
  assert.ok(fromZones.checklist.some((l) => l.startsWith('รายการ: FG-SNS-02-001-0012 72 แพ็คเกจ')));
  assert.ok(facts.checklist.some((l) => /ช่วงสัญญาโหลดไม่ขึ้น/.test(l)));
  /* แพ็คต่อรอบมากับของเสริม — โหลดไม่ขึ้น = บอกว่าโหลดไม่ขึ้น ไม่ใช่ ⚠️ "คีย์ก่อนมีช่อง" (ไม่รู้ ≠ ไม่มี) · ผลลัพธ์ถอยไปประโยคเดิม */
  /* มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ (หัวแถวสลับลำดับ) */
  assert.equal(facts.checklist[facts.checklist.indexOf('โซน: 4 โซน') + 1], 'รอบละกี่แพ็ค · จำนวนรอบบริการ: โหลดไม่ขึ้น — ระบบตรวจซ้ำตอนกดอนุมัติ');
  assert.ok(!facts.checklist.some((l) => PACKS_WARN.test(l)));
  assert.equal(facts.effects.at(-1), '4 โซนขึ้นคิว TS งานเข้าใหม่ › รอตั้งรอบ — นัดขึ้นตารางได้เมื่อบัญชีรับรองงวดยกมา');
});

/* ⭐ PR-D (mig 0394/P3): รอบขายของโซนเปิดผ่านตัวกลาง — term.packageQty = แพ็คต่อรอบของโซน ⇒ โมดัลต้องพูดจำนวนรอบบริการ · รอบละกี่แพ็ค
   และบอกก่อนกดว่าใบที่ยังไม่ได้ใส่รอบละกี่แพ็ค (คีย์ก่อนมีช่อง) อนุมัติไม่ผ่าน
   ⭐ มติเจ้าของ 29/09 ("ลำดับนี้ใช้กับ SO ใหม่และ SO ย้อนหลัง"): คำเดียวกับใบใหม่
   ⭐ มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ — ทั้งหัวแถว ค่ารวม รายโซน และผลลัพธ์ของ TS
     (ทุกข้อคาดหวังข้างล่างย้ายจาก "รอบก่อนแพ็ค · n รอบ" ของมติ 29/09 มาเป็น "แพ็คก่อน · n เดือน" · ตัวเลขชุดเดิม) */
test('โมดัลอนุมัติ: รอบละกี่แพ็ค · จำนวนรอบบริการ — เดือนต่างกันเป็นช่วง · เกิน 5 โซนชี้การ์ดโซน · ขาดแพ็ค = ⚠️ + ประโยคผลลัพธ์เดิม', () => {
  /* หัวแถว = ค่าคงที่ตัวเดียวกับแถวของขั้น ④ (historicalReviewView) · คำเดียวกับแคตตาล็อกของใบใหม่ (SERVICE_SETUP_LINE_TEXT) */
  assert.equal(PACKS_ROUNDS_HEAD, 'รอบละกี่แพ็ค · จำนวนรอบบริการ');
  const mixed = LINE_ZONES.map((zone, i) => ({ ...zone, rounds: [12, 12, 6, 12][i] }));
  const facts = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, lineZones: mixed }));
  assert.ok(facts.checklist.includes('รอบละกี่แพ็ค · จำนวนรอบบริการ: รวม 6 แพ็ค/รอบ · 6–12 เดือน/โซน — ชั้น G ล็อบบี้ 2 แพ็ค/รอบ × 12 เดือน'
    + ' · ชั้น M ทางเชื่อม BTS 1 แพ็ค/รอบ × 12 เดือน · ห้องน้ำหญิง ชั้น 1 1 แพ็ค/รอบ × 6 เดือน · ทางเข้าหลัก 2 แพ็ค/รอบ × 12 เดือน'),
  facts.checklist.join('\n'));
  assert.equal(facts.effects.at(-1),
    '4 โซนใน 2 ไซต์ · รวม 6 แพ็ค/รอบ · จำนวนรอบบริการ 6–12 เดือน/โซน ขึ้นคิว TS งานเข้าใหม่ › รอตั้งรอบ — นัดขึ้นตารางได้เมื่อบัญชีรับรองงวดยกมา');

  const six = [...LINE_ZONES, ...LINE_ZONES.slice(0, 2).map((zone, i) => ({ ...zone, zoneId: `Z-X${i}`, zoneName: `โซนเสริม ${i + 1}` }))];
  const many = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, lineZones: six }));
  assert.ok(many.checklist.includes('รอบละกี่แพ็ค · จำนวนรอบบริการ: รวม 9 แพ็ค/รอบ · 12 เดือน/โซน — ดูการ์ดโซนในหน้าใบ'), many.checklist.join('\n'));

  /* ใบที่คีย์ก่อนมีช่อง (ไม่มีแถว sales_order_line_zones) — ของเสริมคืน packsPerRound: null */
  const blank = LINE_ZONES.map((zone, i) => ({ ...zone, packsPerRound: i === 1 ? null : zone.packsPerRound }));
  const missing = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, lineZones: blank }));
  const at = missing.checklist.findIndex((l) => l.startsWith('รอบละกี่แพ็ค · จำนวนรอบบริการ:'));
  /* ⚠️ ผลตรวจทาน 08/10: ค่าเดือนของโซนที่ขาดแพ็คอยู่ในวงเล็บของโซนนั้น — เดิมต่อด้วย " · " ตัวเดียวกับตัวคั่นโซน
       ("… BTS ยังไม่ใส่รอบละกี่แพ็ค · 12 เดือน · ห้องน้ำหญิง …") จึงมี "12 เดือน" ลอยระหว่างชื่อสองโซน บอกไม่ได้ว่าของโซนไหน */
  assert.equal(missing.checklist[at], 'รอบละกี่แพ็ค · จำนวนรอบบริการ: รวม 5 แพ็ค/รอบ (ยังไม่ใส่รอบละกี่แพ็ค 1 โซน) · 12 เดือน/โซน'
    + ' — ชั้น G ล็อบบี้ 2 แพ็ค/รอบ × 12 เดือน · ชั้น M ทางเชื่อม BTS ยังไม่ใส่รอบละกี่แพ็ค (12 เดือน) · ห้องน้ำหญิง ชั้น 1 1 แพ็ค/รอบ × 12 เดือน'
    + ' · ทางเข้าหลัก 2 แพ็ค/รอบ × 12 เดือน');
  assert.equal(missing.checklist[at + 1],
    '⚠️ ยังไม่ใส่รอบละกี่แพ็ค 1 รายการ (ใบนี้คีย์ก่อนมีช่องนี้) — ระบบจะไม่ยอมให้อนุมัติ ตีกลับให้ผู้คีย์บันทึกขั้น ② ใหม่');
  assert.equal(missing.effects.at(-1), '4 โซนขึ้นคิว TS งานเข้าใหม่ › รอตั้งรอบ — นัดขึ้นตารางได้เมื่อบัญชีรับรองงวดยกมา', 'แพ็คไม่ครบ = ประโยคเดิม');
  const none = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, lineZones: LINE_ZONES.map((zone) => ({ ...zone, packsPerRound: null })) }));
  assert.ok(none.checklist.includes('รอบละกี่แพ็ค · จำนวนรอบบริการ: ยังไม่ใส่รอบละกี่แพ็ค · 12 เดือน/โซน'
    + ' — ชั้น G ล็อบบี้ ยังไม่ใส่รอบละกี่แพ็ค (12 เดือน) · ชั้น M ทางเชื่อม BTS ยังไม่ใส่รอบละกี่แพ็ค (12 เดือน)'
    + ' · ห้องน้ำหญิง ชั้น 1 ยังไม่ใส่รอบละกี่แพ็ค (12 เดือน) · ทางเข้าหลัก ยังไม่ใส่รอบละกี่แพ็ค (12 เดือน)'),
  none.checklist.join('\n'));
  assert.ok(none.checklist.some((l) => l.startsWith('⚠️ ยังไม่ใส่รอบละกี่แพ็ค 4 รายการ')));
  /* ทุกท่อนที่คั่นด้วย " · " ของรายโซนต้องขึ้นด้วยชื่อโซน — ไม่มีท่อนที่เป็นตัวเลข + หน่วยลอย ๆ */
  for (const line of [missing.checklist[at], none.checklist.find((l) => l.includes(' — ชั้น G ล็อบบี้ ยังไม่ใส่'))]) {
    for (const part of line.slice(line.indexOf(' — ') + 3).split(' · ')) assert.doesNotMatch(part, /^[\d,–]+ เดือน/, `ท่อนลอย: "${part}"`);
  }

  /* ไม่มีแถวโซนของเสริม (แต่ไม่ได้โหลดพัง) = "ไม่พบ" แบบแถวอื่น ไม่เดาว่าคีย์ก่อนมีช่อง · ใบไม่มีโซนเลย = ไม่มีแถวนี้ (แถวโซนบอกแล้ว) */
  const bare = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, lineZones: [] }));
  assert.ok(bare.checklist.includes('รอบละกี่แพ็ค · จำนวนรอบบริการ: ไม่พบ — ระบบตรวจซ้ำตอนกดอนุมัติ'));
  assert.ok(!bare.checklist.some((l) => PACKS_WARN.test(l)));
  const zoneless = collect(historicalApprovalFacts({ ...ORDER, lines: [] }, { ...EXTRAS, lineZones: [] }));
  assert.ok(!zoneless.checklist.some((l) => l.startsWith(PACKS_ROUNDS_HEAD)), zoneless.checklist.join('\n'));
  for (const facts2 of [facts, many, missing, none, bare]) {
    assert.ok(!facts2.checklist.concat(facts2.effects).some((l) => LOOSE_PACK.test(l)), 'แพ็คมีได้แค่ "รอบละกี่แพ็ค" / "แพ็ค/รอบ"');
  }
});

/* ⭐ H1 (IMPL_PLAN_D §3.3): วันวางบิลของงวดไม่บังคับ — ผู้อนุมัติเห็นว่ามีกี่งวดที่ตั้งไว้ · งวดยกมาไม่มีวันวางบิลเสมอ (CHECK 0389) */
test('วันวางบิล: "มีวันวางบิล k จาก m งวด" ต่อท้ายงวดที่ยังต้องเก็บ · ไม่มีสักงวด = ไม่พูด · งวดยกมาไม่นับ', () => {
  assert.equal(historicalBillingDatesText([]), null);
  assert.equal(historicalBillingDatesText([REGULAR, { ...REGULAR, id: 'x' }, { ...REGULAR, id: 'y' }]), null, '0 จาก 3 = ไม่พูด');
  assert.equal(collect(historicalBillingDatesText([
    { ...REGULAR, billingDate: '2026-09-25' }, { ...REGULAR, id: 'x', billingDate: '2026-10-25' }, { ...REGULAR, id: 'y', billingDate: '' },
  ])), 'มีวันวางบิล 2 จาก 3 งวด');
  assert.equal(historicalBillingDatesText([{ ...OPENING, billingDate: '2026-01-01' }, REGULAR]), null, 'งวดยกมาไม่นับทั้งตัวตั้งตัวหาร');
  assert.equal(historicalBillingDatesText([OPENING, { ...REGULAR, billingDate: '2026-09-25' }]), 'มีวันวางบิล 1 จาก 1 งวด');
  assert.equal(historicalBillingDatesText(null), null);

  const billed = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, installments: [OPENING, { ...REGULAR, billingDate: '2026-09-25' }] }));
  assert.ok(billed.checklist.includes('งวดที่ยังต้องเก็บ: งวด ต.ค.–ธ.ค. 2026 ฿65,484.00 ครบกำหนด 01/10/2026 · มีวันวางบิล 1 จาก 1 งวด'),
    billed.checklist.join('\n'));
  const plain = historicalApprovalFacts(ORDER, EXTRAS);
  assert.ok(plain.checklist.includes('งวดที่ยังต้องเก็บ: งวด ต.ค.–ธ.ค. 2026 ฿65,484.00 ครบกำหนด 01/10/2026'), 'ไม่มีวันวางบิล = บรรทัดเดิม');
});

/* ตัวสรุปกลางของแพ็คต่อรอบ · จำนวนรอบบริการ — อ่านได้ทั้งแถวโซนของเสริม (packsPerRound · rounds) และบรรทัดของแผน (packsPerRound · serviceRounds) */
test('historicalServiceTotals / historicalPacksRoundsText: แถวโซนของเสริม = บรรทัดของแผน · การ์ดโซนได้ meta · เซลล์ "n แพ็ค/รอบ" · "n เดือน"', () => {
  const fromExtras = historicalServiceTotals(LINE_ZONES);
  assert.deepEqual(fromExtras, {
    zoneCount: 4, siteCount: 2, packsKnown: 4, packsMissing: 0, packsTotal: 6, roundsMin: 12, roundsMax: 12,
    perZone: [
      { label: 'ชั้น G ล็อบบี้', packs: 2, rounds: 12 }, { label: 'ชั้น M ทางเชื่อม BTS', packs: 1, rounds: 12 },
      { label: 'ห้องน้ำหญิง ชั้น 1', packs: 1, rounds: 12 }, { label: 'ทางเข้าหลัก', packs: 2, rounds: 12 },
    ],
  });
  const planLines = LINE_ZONES.map(({ zoneId, zoneName, zoneCode, siteId, packsPerRound }) => ({ zoneId, zoneName, zoneCode, siteId, packsPerRound, serviceRounds: 12 }));
  assert.deepEqual(historicalServiceTotals(planLines), fromExtras);
  /* ค่าที่ไม่ใช่จำนวนเต็มบวก = ไม่รู้ (ไม่ใช่ 0) · ไม่มีชื่อโซนใช้รหัส */
  const odd = historicalServiceTotals([{ zoneCode: 'ZN-9', packsPerRound: '3', rounds: '4' }, { zoneCode: 'ZN-8', packsPerRound: 0, rounds: null }, { packsPerRound: 1.5 }]);
  assert.deepEqual([odd.packsKnown, odd.packsMissing, odd.packsTotal, odd.roundsMin, odd.roundsMax, odd.siteCount], [1, 2, 3, 4, 4, 0]);
  assert.deepEqual(odd.perZone.map((z) => z.label), ['ZN-9', 'ZN-8', 'โซน']);
  assert.deepEqual(historicalServiceTotals(null), {
    zoneCount: 0, siteCount: 0, packsKnown: 0, packsMissing: 0, packsTotal: 0, roundsMin: null, roundsMax: null, perZone: [],
  });

  const t = collect(historicalPacksRoundsText(LINE_ZONES));
  /* มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ (ของเดิม '12 รอบ/โซน · รวม 6 แพ็ค/รอบ' ตามมติ 29/09) */
  assert.equal(t.total, 'รวม 6 แพ็ค/รอบ · 12 เดือน/โซน', 'แพ็คก่อนจำนวนรอบบริการ · หน่วยเดือน (มติ 08/10 รอบสอง)');
  assert.equal(SERVICE_ROUNDS_UNIT, 'เดือน', 'หน่วยมาจากค่าคงที่ของ serviceOrders.js ที่เดียว');
  const ranged = historicalPacksRoundsText(LINE_ZONES.map((zone, i) => ({ ...zone, rounds: [12, 12, 6, 12][i] })));
  assert.equal(ranged.total, 'รวม 6 แพ็ค/รอบ · 6–12 เดือน/โซน');
  /* ไม่รู้จำนวนรอบบริการสักโซน = ไม่มีท่อนเดือน (ไม่พิมพ์ "· เดือน/โซน" ลอย ๆ) */
  const noRounds = historicalPacksRoundsText(LINE_ZONES.map((zone) => ({ ...zone, rounds: null })));
  assert.equal(noRounds.total, 'รวม 6 แพ็ค/รอบ');
  assert.equal(noRounds.perZone.split(' · ')[0], 'ชั้น G ล็อบบี้ 2 แพ็ค/รอบ');
  assert.equal(t.perZone, PACKS_ROW.split(' — ')[1]);
  assert.equal(t.overflow, false);
  assert.equal(t.meta, '4 โซน · รวม 6 แพ็ค/รอบ — โซนผูกจากทะเบียนไซต์ตอนคีย์ใบแล้ว ฝ่าย TS ตั้งรอบต่อได้เลย');
  assert.deepEqual([historicalPacksRoundsText(LINE_ZONES, { maxZones: 3 }).perZone, historicalPacksRoundsText(LINE_ZONES, { maxZones: 3 }).overflow], [null, true]);
  /* ไม่รู้แพ็คสักโซน = total/meta เป็น null (การ์ดโซนใช้ meta เดิม) */
  const unknown = historicalPacksRoundsText(LINE_ZONES.map((zone) => ({ ...zone, packsPerRound: null })));
  assert.deepEqual([unknown.total, unknown.meta], [null, null]);
  assert.deepEqual(historicalPacksRoundsText([]), { total: null, perZone: null, meta: null, overflow: false, totals: historicalServiceTotals([]) });

  assert.equal(collect(historicalPacksCellText(2)), '2 แพ็ค/รอบ');
  assert.equal(historicalPacksCellText(1200), '1,200 แพ็ค/รอบ');
  for (const bad of [null, undefined, '', 0, -1, 1.5, 'x']) assert.equal(historicalPacksCellText(bad), '—', String(bad));
  /* มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ
     ⇒ เซลล์ "จำนวนรอบบริการ" ของการ์ดโซน = "12 เดือน" จาก lib (การ์ดไม่พิมพ์หน่วยเอง) · ไม่รู้ / ไม่ใช่จำนวนเต็มบวก = ขีด (ไม่ใช่ "0 เดือน") */
  assert.equal(collect(historicalRoundsCellText(12)), '12 เดือน');
  assert.equal(historicalRoundsCellText('12'), '12 เดือน');
  assert.equal(historicalRoundsCellText(1200), '1,200 เดือน');
  for (const bad of [null, undefined, '', 0, -1, 1.5, 'x', true]) assert.equal(historicalRoundsCellText(bad), '—', String(bad));
});

/* มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ
   🔴 พบตอนวาดหน้าใบจริง: ช่องหัวใบ "รอบบริการที่ขาย" ของใบย้อนหลังเคยพิมพ์ **ผลรวม** รายบรรทัด (4 โซน × 12 รอบ = "48 รอบ" — นับครั้งที่เข้าโซน)
     พอหน่วยเป็น "เดือน" ผลรวมอ่านเป็น "48 เดือน" ทั้งที่สัญญายาว 12 เดือน ⇒ ช่องนี้พูดต่อโซน ("12 เดือน/โซน") แบบเดียวกับแถวของขั้น ④/โมดัลอนุมัติ
     และแบบเดียวกับช่องหัวใบของใบ pipeline (ช่วง min–max ไม่ใช่ผลรวม) */
test('🔴 ช่องหัวใบ "รอบบริการที่ขาย" ของใบย้อนหลัง: "12 เดือน/โซน" — ไม่ใช่ผลรวมของทุกบรรทัด (48 เดือน) · ต่างกัน = ช่วง · ไม่รู้ = null', () => {
  const lines = (rounds) => rounds.map((serviceRounds, i) => ({ id: `L${i + 1}`, serviceZoneId: `Z-${i}`, serviceRounds }));
  assert.equal(collect(historicalRoundsSoldText(lines([12, 12, 12, 12]))), '12 เดือน/โซน');
  assert.notEqual(historicalRoundsSoldText(lines([12, 12, 12, 12])), '48 เดือน', 'ผลรวมของครั้งที่เข้าโซนไม่ใช่จำนวนเดือน');
  assert.equal(collect(historicalRoundsSoldText(lines([12, 6, 12]))), '6–12 เดือน/โซน');
  assert.equal(historicalRoundsSoldText(lines([12])), '12 เดือน/โซน', 'ใบบรรทัดเดียว (ของจริงส่วนใหญ่) = คำเดียวกัน');
  assert.equal(historicalRoundsSoldText(lines([12, null, 0, 'x'])), '12 เดือน/โซน', 'บรรทัดที่ยังไม่มีจำนวนรอบถูกข้าม (ว่าง ≠ 0)');
  assert.equal(historicalRoundsSoldText(lines([1200])), '1,200 เดือน/โซน');
  for (const empty of [[], lines([null, null]), null, undefined]) assert.equal(historicalRoundsSoldText(empty), null, 'ไม่รู้ = null ให้จอขีด');
  /* ตัวเลขเดียวกับแถวของโมดัลอนุมัติ/ขั้น ④ — แถวโซนของเสริม (`rounds`) และบรรทัดของใบ (`serviceRounds`) ได้คำเดียวกัน */
  assert.equal(historicalRoundsSoldText(LINE_ZONES), '12 เดือน/โซน');
  assert.ok(historicalPacksRoundsText(LINE_ZONES).total.endsWith(historicalRoundsSoldText(LINE_ZONES)));
});

/* ⭐ DD9 (IMPL_PLAN_D §3.5): ตัวกลางตีกลับการอนุมัติ (sales_order_service_setup_incomplete · DETAIL = 'รหัส:บรรทัด[:โซน]' คั่นจุลภาค)
   ⇒ บอกเป็น "รายการ n" ตามลำดับบนใบ ไม่ใช่รหัสบรรทัด · ทางออก = ตีกลับให้ผู้คีย์บันทึกขั้น ② ใหม่ */
test('ตัวกลางตีกลับการอนุมัติ: ทุกรหัสเป็นไทยพร้อมเลขรายการ · เรียงตามรายการ · เกิน 5 ข้อสรุป · รหัสที่ไม่รู้จักไม่หาย', () => {
  const lines = [{ id: 'SOL-b', sortOrder: 2 }, { id: 'SOL-a', sortOrder: 1 }, { id: 'SOL-c', sortOrder: 3 }];
  const head = 'อนุมัติไม่ได้ — งานบริการของใบนี้ไม่ครบ: ';
  const tail = ' — ตีกลับให้ผู้คีย์บันทึกขั้น ② ใหม่';
  const one = (code) => historicalSetupIncompleteMessage([code], lines).slice(head.length, -tail.length);
  assert.equal(one('zones_missing:SOL-b'), 'รายการ 2: ยังไม่ใส่รอบละกี่แพ็ค (ใบนี้คีย์ก่อนมีช่องนี้)');
  assert.equal(one('packs_missing:SOL-a:ZN-1'), 'รายการ 1: ยังไม่ใส่รอบละกี่แพ็ค', 'ท้ายเดียวกับ packs_missing ของใบใหม่');
  assert.equal(one('rounds_missing:SOL-c'), 'รายการ 3: ยังไม่ใส่จำนวนรอบบริการ');
  assert.equal(one('zone_invalid:SOL-a:ZN-1'), 'รายการ 1: โซนถูกปิดใช้งานหรือไม่ใช่ไซต์ของลูกค้าแล้ว');
  assert.equal(one('historical_zone_mismatch:SOL-b'), 'รายการ 2: โซนของงานบริการไม่ตรงกับโซนของรายการ');
  assert.equal(one('kind_missing:SOL-c'), 'รายการ 3: งานบริการไม่ครบ (kind_missing)', 'รหัสอื่น = บอกรหัส ไม่หายเงียบ');
  assert.equal(one('period_missing'), 'งานบริการไม่ครบ (period_missing)', 'ไม่มีบรรทัด = ไม่มีเลขรายการ');
  assert.equal(one('packs_missing:SOL-zzz:ZN-1'), 'ยังไม่ใส่รอบละกี่แพ็ค', 'บรรทัดที่ไม่อยู่ในใบ = ไม่เดาเลขรายการ');
  assert.deepEqual(Object.keys(HISTORICAL_SETUP_ISSUE_TEXT).sort(),
    ['historical_zone_mismatch', 'packs_missing', 'rounds_missing', 'zone_invalid', 'zones_missing']);

  /* DETAIL ดิบ (CSV) ก็รับ · เรียงตามเลขรายการ (ไม่มีบรรทัดไปท้าย) · ข้อความเดียวกันซ้ำนับครั้งเดียว */
  assert.equal(collect(historicalSetupIncompleteMessage('period_missing,zones_missing:SOL-c, zones_missing:SOL-a,zones_missing:SOL-a', lines)),
    `${head}รายการ 1: ยังไม่ใส่รอบละกี่แพ็ค (ใบนี้คีย์ก่อนมีช่องนี้) · รายการ 3: ยังไม่ใส่รอบละกี่แพ็ค (ใบนี้คีย์ก่อนมีช่องนี้)`
      + ` · งานบริการไม่ครบ (period_missing)${tail}`);
  const seven = Array.from({ length: 7 }, (_, i) => ({ id: `SOL-${i}`, sortOrder: i }));
  const capped = historicalSetupIncompleteMessage(seven.map((line) => `rounds_missing:${line.id}`), seven);
  assert.equal(capped, `${head}${[1, 2, 3, 4, 5].map((n) => `รายการ ${n}: ยังไม่ใส่จำนวนรอบบริการ`).join(' · ')} · และอีก 2 ข้อ${tail}`);
  assert.equal(historicalSetupIncompleteMessage([], lines), `อนุมัติไม่ได้ — งานบริการของใบนี้ไม่ครบ${tail}`);
  assert.equal(historicalSetupIncompleteMessage(null, null), `อนุมัติไม่ได้ — งานบริการของใบนี้ไม่ครบ${tail}`);
  assert.doesNotMatch(capped, LOOSE_PACK);
});

test('โมดัลอนุมัติ: โซนที่มีรอบขายของใบอื่นอยู่แล้ว = เตือนให้ AE Sup ตัดสิน (สตริงหรือแถว)', () => {
  const facts = collect(historicalApprovalFacts(ORDER, {
    ...EXTRAS,
    liveTermWarnings: [
      'Z-1002-01: โซนนี้มีรอบขายของ SO-26030012-0 อยู่แล้ว (ถึง 31/03/2026) — ตรวจว่าไม่ซ้ำสัญญา',
      { zoneCode: 'Z-1044-01', orderNumber: 'SO-26050003-0', endDate: '2026-12-31' },
      { zoneName: 'ชั้น M', orderNumber: 'SO-26050004-0', endDate: null },
    ],
  }));
  const warnings = facts.checklist.filter((l) => l.startsWith('⚠️'));
  assert.equal(warnings.length, 3);
  assert.equal(warnings[1], '⚠️ Z-1044-01: โซนนี้มีรอบขายของ SO-26050003-0 อยู่แล้ว (ถึง 31/12/2026) — ตรวจว่าไม่ซ้ำสัญญา');
  assert.match(warnings[2], /ไม่ระบุวันสิ้นสุด/);
});

test('โมดัลอนุมัติ: ยอดงวดไม่เท่ายอดใบ / ช่วงครอบขาดตอน = เตือนว่าระบบจะไม่ยอม (ฐานตรวจซ้ำ)', () => {
  const gap = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, installments: [OPENING, { ...REGULAR, coversFrom: '2026-10-05' }] }));
  assert.ok(gap.checklist.some((l) => /ไม่ต่อเนื่องเต็มสัญญา/.test(l)));
  const short = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, installments: [OPENING, { ...REGULAR, amount: 60000 }] }));
  assert.ok(short.checklist.some((l) => /ยอดงวดรวมไม่เท่ายอดใบ/.test(l)));
});

test('โมดัลอนุมัติ: ใบ ฿0 · ใบไม่มีงวดยกมา · งวดหลายงวดสรุปเป็นบรรทัดเดียว', () => {
  const zeroOrder = { ...ORDER, totalAmount: 0, subtotal: 0, vatAmount: 0, notes: 'บริการเสริมฟรีตามสัญญาหลัก' };
  const zero = collect(historicalApprovalFacts(zeroOrder, { ...EXTRAS, installments: [] }));
  assert.ok(zero.checklist.includes('ยอดรวมทั้งสิ้น: ฿0.00 — ไม่มีงวดให้เก็บ · หมายเหตุ: บริการเสริมฟรีตามสัญญาหลัก'));
  assert.ok(!zero.checklist.some((l) => /งวดยกมา|ยอดงวดรวม/.test(l)));
  assert.ok(zero.effects.includes('ใบยอด 0 บาท — ไม่มีงวดเข้าคิวบัญชี'));
  assert.match(zero.effects[zero.effects.length - 1], /นัดขึ้นตารางได้ทันที/);

  const whole = { ...REGULAR, label: 'ทั้งสัญญา', amount: 261936, coversFrom: '2026-01-01' };
  const noOpening = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, installments: [whole] }));
  assert.ok(noOpening.checklist.some((l) => /^งวดยกมา: ไม่มี/.test(l)));
  assert.ok(!noOpening.effects.some((l) => /ส่งงวดยกมา/.test(l)));
  assert.match(noOpening.effects[noOpening.effects.length - 1], /เมื่อบัญชีรับรองงวดแรก/);

  const months = ['10', '11', '12', '13'].map((m, i) => ({
    ...REGULAR, id: `M${i}`, seq: i + 2, label: `งวดที่ ${i + 2}`, amount: 16371, dueDate: `2026-${m === '13' ? '12' : m}-0${i + 1}`,
  }));
  const many = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, installments: [OPENING, ...months] }));
  assert.ok(many.checklist.includes('งวดที่ยังต้องเก็บ: 4 งวด รวม ฿65,484.00 · งวดแรกครบกำหนด 01/10/2026'));
});

/* ⭐ มติเจ้าของ 23/09: ผู้อนุมัติเห็นบรรทัดแบบเดียวกับที่ผู้คีย์คีย์ — ลำดับคอลัมน์ของใบเสนอราคา */
test('⭐ บรรทัดตามลำดับคอลัมน์ใบเสนอราคา: จำนวน (หน่วย) × ราคา/หน่วย [− ส่วนลด] = จำนวนเงิน', () => {
  assert.equal(collect(quoteLineText({ qty: 12, unit: 'แพ็คเกจ', unitPrice: 3500, discountAmount: 0, lineTotal: 42000 })),
    '12 แพ็คเกจ × ฿3,500.00 = ฿42,000.00');
  assert.equal(collect(quoteLineText({ qty: 12, unit: 'แพ็คเกจ', unitPrice: 3500, discountAmount: 2100, lineTotal: 39900 })),
    '12 แพ็คเกจ × ฿3,500.00 − ส่วนลด ฿2,100.00 = ฿39,900.00');
  assert.equal(quoteLineText({ qty: '3', unitPrice: '10.1', lineTotal: '30.3' }), '3 หน่วย × ฿10.10 = ฿30.30', 'ไม่มีหน่วย = คำกลาง ไม่ใช่ช่องว่าง');
});

test('โมดัลอนุมัติ: ตัวอย่างเจ้าของ (1 ชุด × 12 เดือน = 12 × 3,500) · ส่วนลด · เกิน 3 แบบ = สรุปบรรทัดเดียว', () => {
  const line = (id, zone, qty, unitPrice, discountAmount = 0) => ({
    id, serviceZoneId: zone, fgCode: 'FG-SNS-02-001-0020', qty, unit: 'แพ็คเกจ', unitPrice, discountAmount,
    lineTotal: qty * unitPrice - discountAmount,
  });
  const owner = collect(historicalApprovalFacts({ ...ORDER, subtotal: 42000, vatAmount: 0, totalAmount: 42000,
    lines: [line('L1', 'Z-1002-01', 12, 3500)] }, { ...EXTRAS, lineZones: [] }));
  assert.ok(owner.checklist.includes('รายการ: FG-SNS-02-001-0020 12 แพ็คเกจ × ฿3,500.00 = ฿42,000.00'));
  assert.ok(owner.checklist.includes('ยอดรวมทั้งสิ้น: ฿42,000.00 — ยอดรวมสินค้า/บริการ ฿42,000.00 · รวม VAT แล้ว'),
    'VAT 0 = ตัวเลือก "รวม VAT แล้ว" ของใบเสนอราคา');
  const discounted = collect(historicalApprovalFacts({ ...ORDER, lines: [line('L1', 'Z-1002-01', 12, 3500, 2100)] }, { ...EXTRAS, lineZones: [] }));
  assert.ok(discounted.checklist.some((l) => l.includes('12 แพ็คเกจ × ฿3,500.00 − ส่วนลด ฿2,100.00 = ฿39,900.00')));
  const many = collect(historicalApprovalFacts({ ...ORDER, lines: [
    line('L1', 'Z-1', 12, 3500), line('L2', 'Z-2', 6, 3500), line('L3', 'Z-3', 3, 3500), line('L4', 'Z-4', 1, 3500),
  ] }, { ...EXTRAS, lineZones: [] }));
  assert.ok(many.checklist.includes('รายการ: 4 บรรทัด 4 แบบ — ยอดรวมสินค้า/บริการ ฿244,800.00 (ดูตารางรายการในหน้าใบ)'));
  /* ⭐ มติ 26/09 (A3/O9): แพ็คต่อรอบกลับมาเป็นช่องแยกของโซน (ไม่ใช่จำนวนของบรรทัด) — ยอมแค่ "แต่ละครั้งกี่แพ็ค" (ป้าย มติ 29/09) / "แพ็ค/รอบ"
     "N แพ็ค" เปล่า ๆ (อ่านได้สองความหมาย · มติ 23/09) ยังห้าม */
  for (const facts of [owner, discounted, many]) {
    assert.ok(!facts.checklist.some((l) => LOOSE_PACK.test(l)), 'ไม่มีคำว่า "แพ็ค" ที่อ่านได้สองความหมายแล้ว');
    /* มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ (หัวแถวสลับลำดับ) */
    assert.ok(facts.checklist.some((l) => l.startsWith('รอบละกี่แพ็ค · จำนวนรอบบริการ:')), 'แถวรอบละกี่แพ็ค · จำนวนรอบบริการ ขึ้นทุกใบที่มีโซน');
  }
});

// ── ผลของการยกเลิก/ลบ ต่อเอกสารแทนสัญญา (trigger ของ 0374) ─────────────────────────────────────
test('ยกเลิก/ลบใบ: บอกว่าเอกสารแทนสัญญาถูกยกเลิกด้วย · ฉบับที่ลงนามแล้วเลข CT ไม่คืน', () => {
  assert.equal(collect(historicalCancelEffect(ORDER, CONTRACT)),
    'เอกสารแทนสัญญา ใบสั่งซื้อของลูกค้า (PO) PO-SPW-2026-0118 จะถูกยกเลิกด้วย');
  const signed = { ...CONTRACT, status: 'signed', contractNo: 'CT-SR-2609001-0' };
  assert.equal(collect(historicalCancelEffect(APPROVED, signed)),
    'เอกสารแทนสัญญา ใบสั่งซื้อของลูกค้า (PO) PO-SPW-2026-0118 จะถูกยกเลิกด้วย (เลข CT-SR-2609001-0 ไม่คืน)');
  // เงื่อนไขเดียวกับ trigger: ต้องชี้กลับใบนี้ · ยังร่าง/ลงนามอยู่ · เป็นเอกสารภายนอก
  assert.equal(historicalCancelEffect(ORDER, { ...CONTRACT, metadata: { historicalSalesOrderId: 'SOR-OTHER' } }), null);
  assert.equal(historicalCancelEffect(ORDER, { ...CONTRACT, status: 'cancelled' }), null);
  assert.equal(historicalCancelEffect(ORDER, { ...CONTRACT, source: 'generated' }), null);
  assert.equal(historicalCancelEffect({ ...ORDER, origin: 'pipeline' }, CONTRACT), null);
  // โหลดสัญญาไม่ขึ้นแต่ใบชี้สัญญาอยู่ = พูดแบบมีเงื่อนไข ไม่เงียบ
  assert.match(collect(historicalCancelEffect(ORDER, null)), /ถ้ายังเป็นร่างหรือลงนามแล้ว/);
  assert.equal(historicalCancelEffect({ ...ORDER, serviceContractId: null }, null), null);
});

/* ── โมดัลยกเลิกใบย้อนหลัง (มติเจ้าของ 24/09 · mig 0387) ─────────────────────────────────────────────
   ⭐ ผู้จัดการฝ่ายขาย (CD · CM · AE Sup · Admin — คนเดียวกับผู้อนุมัติ) ยกเลิกใบที่อนุมัติแล้วได้แม้งวดยกมารับรองแล้ว
     ⇒ โมดัลต้องบอกก่อนกด: สัญญาถูกยกเลิกตาม · งวดยกมาเป็นโมฆะ (ใครรับรองไว้) · รอบขายของโซนหยุด + ด่านนัดช่างรอใบใหม่
       อนุมัติ **และ** บัญชีรับรองงวดยกมาของใบใหม่ · ทางคีย์ใหม่
   🐞 คำนำเดิมของโมดัลพูดเรื่อง "ยอด Actual ถูกนำออก" / "ออกจากรออนุมัติ" — ไม่จริงกับใบย้อนหลังทุกสถานะ */
test('โมดัลยกเลิกใบย้อนหลังที่อนุมัติแล้ว: หัว/คำนำของใบย้อนหลัง · งวดยกมารับรองแล้ว = หมายเหตุบังคับ · โซนหยุด + ทางคีย์ใหม่', () => {
  const p = collect(historicalCancelPrompt(APPROVED, { installments: [CONFIRMED_OPENING, { ...REGULAR, frozenAt: '2026-09-22T06:00:00.000Z' }] }));
  assert.equal(p.title, 'ยกเลิกใบสั่งขายย้อนหลัง');
  assert.equal(p.lead, 'ใบ SO-26090051-0 จะเป็น “ยกเลิก” — ใบย้อนหลังไม่นับ Actual/รออนุมัติ ยอดจึงไม่ขยับ');
  assert.equal(p.confirmLabel, 'ยืนยันยกเลิกใบย้อนหลัง');
  assert.equal(p.noteRequired, true, 'เงินที่บัญชีรับรองออกจากทะเบียน — ต้องมีเหตุผลให้บัญชีเห็น');
  assert.equal(p.noteLabel, 'หมายเหตุ (บังคับ อย่างน้อย 10 ตัวอักษร — บัญชีเห็นในประวัติ)');
  assert.deepEqual(p.money, [
    'งวดยกมา ฿196,452.00 ที่บัญชีรับรองแล้ว (กนกวรรณ · 22/09/2026) เป็นโมฆะตามใบ — ไม่ใช่เงินค้าง ไม่ต้องคืน/ยก'
      + ' · ใบที่คีย์ใหม่ต้องให้บัญชีรับรองงวดยกมาอีกครั้ง',
    'งวดที่ยังไม่ชำระ 1 งวด ฿65,484.00 หลุดจากยอดค้างรับ',
  ]);
  assert.deepEqual(p.notices, [
    'รอบขายของโซน 4 โซนหยุดมีผลทันที — นัดบริการของโซนเหล่านี้ติดด่านจนกว่าใบที่คีย์ใหม่จะอนุมัติ'
      + ' และบัญชีรับรองงวดยกมาของใบใหม่',
    HISTORICAL_CORRECTION_PATH,
  ]);
  assert.doesNotMatch(JSON.stringify(p), /Actual จะถูกนำออก|ออกจาก "รออนุมัติ"|AE Sup/);
  // งวดยกมารอรับรอง = ออกจากคิวบัญชีเอง ไม่บังคับหมายเหตุ
  const reported = historicalCancelPrompt(APPROVED, { installments: [{ ...CONFIRMED_OPENING, status: 'reported' }] });
  assert.equal(reported.noteRequired, false);
  assert.equal(reported.noteLabel, 'หมายเหตุ (ไม่บังคับ)');
});

test('โมดัลยกเลิกใบย้อนหลังที่ยังไม่อนุมัติ: ไม่มีรอบขายของโซน/ทางแก้หลังอนุมัติ · หมายเหตุตามรหัส "อื่น ๆ" · ใบ pipeline = null', () => {
  const p = collect(historicalCancelPrompt(ORDER, { installments: [OPENING, REGULAR] }));
  assert.equal(p.lead, 'ใบ SO-26090051-0 จะเป็น “ยกเลิก” — ใบย้อนหลังไม่นับ Actual/รออนุมัติ ยอดจึงไม่ขยับ');
  assert.deepEqual(p.money, []);
  assert.deepEqual(p.notices, []);
  assert.equal(p.noteRequired, false);
  assert.equal(historicalCancelPrompt(ORDER, { installments: [], reasonCode: 'other' }).noteRequired, true);
  assert.equal(historicalCancelPrompt(ORDER, { installments: [], reasonCode: 'other' }).noteLabel, 'หมายเหตุ (บังคับ)');
  assert.equal(historicalCancelPrompt({ ...ORDER, origin: 'pipeline' }, { installments: [] }), null);
});

test('toast หลังยกเลิกใบย้อนหลัง: บอกสิ่งที่เกิดจริง (สัญญา · งวดยกมา) + ทางคีย์ใบใหม่ · ไม่พูดเรื่อง Actual', () => {
  assert.equal(
    collect(historicalCancelToast({ contractVoided: true, contractVoidedLabel: 'ใบสั่งซื้อของลูกค้า (PO) PO-SPW-2026-0118 (CT-SR-26090007-0)', openingVoided: 'confirmed' })),
    'ยกเลิกใบย้อนหลังแล้ว — เอกสารแทนสัญญา ใบสั่งซื้อของลูกค้า (PO) PO-SPW-2026-0118 (CT-SR-26090007-0) ถูกยกเลิกตาม'
      + ' · งวดยกมาเป็นโมฆะ · คีย์ใบใหม่ได้ที่ ใบสั่งขาย › SO ย้อนหลัง',
  );
  assert.equal(historicalCancelToast({ contractVoided: true, contractVoidedLabel: '', openingVoided: null }),
    'ยกเลิกใบย้อนหลังแล้ว — เอกสารแทนสัญญาถูกยกเลิกตาม · คีย์ใบใหม่ได้ที่ ใบสั่งขาย › SO ย้อนหลัง');
  assert.equal(historicalCancelToast({}), 'ยกเลิกใบย้อนหลังแล้ว — คีย์ใบใหม่ได้ที่ ใบสั่งขาย › SO ย้อนหลัง');
  assert.equal(historicalCancelToast(null), 'ยกเลิกใบย้อนหลังแล้ว — คีย์ใบใหม่ได้ที่ ใบสั่งขาย › SO ย้อนหลัง');
});

/* audit ของ route ยกเลิก: ท้ายสรุปของใบ + หัวสรุปแถว audit ของงวด (ประวัติที่บัญชีเปิดดู) — บอกยอด · สถานะก่อนยกเลิก · ผู้รับรอง */
test('สรุป audit งวดยกมาที่โมฆะตามใบ: รับรองแล้ว (ใครรับรอง) / รอรับรอง (ออกจากคิวบัญชี) · ไม่มี = null', () => {
  assert.equal(collect(historicalOpeningVoidSummary({ row: CONFIRMED_OPENING, status: 'confirmed', amount: 196452 })),
    'งวดยกมา ฿196,452.00 (รับรองแล้ว โดย กนกวรรณ) โมฆะตามใบ');
  assert.equal(historicalOpeningVoidSummary({ row: { ...OPENING, status: 'reported' }, status: 'reported', amount: 196452 }),
    'งวดยกมา ฿196,452.00 (รอรับรอง — ออกจากคิวบัญชี) โมฆะตามใบ');
  assert.equal(historicalOpeningVoidSummary({ row: { ...CONFIRMED_OPENING, confirmedByName: null }, status: 'confirmed', amount: 1 }),
    'งวดยกมา ฿1.00 (รับรองแล้ว) โมฆะตามใบ');
  assert.equal(historicalOpeningVoidSummary(null), null);
});

// ── ตีกลับ · ดึงกลับ · บัญชีตีกลับงวดยกมา · toast ────────────────────────────────────────────────
test('ตีกลับ/ดึงกลับ: ชี้กลับฟอร์มคีย์ใบ · ไม่พูดเรื่องยอดออกจาก "รออนุมัติ" ของใบปกติ', () => {
  for (const detail of [historicalRejectDetail(ORDER), historicalWithdrawDetail(ORDER)]) {
    collect(detail);
    assert.match(detail, /SO-26090051-0/);
    assert.match(detail, /ฟอร์มคีย์ใบ/);
    assert.doesNotMatch(detail, /ออกจาก "รออนุมัติ"/);
  }
  assert.match(historicalWithdrawDetail(ORDER), /บันทึกและส่งอนุมัติ/);
});

test('บัญชีตีกลับงวดยกมา: บอกทางออกทั้งหลักฐานผิดและยอด/ช่วงที่อนุมัติผิด · toast ไม่นับ Actual', () => {
  collect([historicalOpeningRejectNote, historicalOverrideNote, HISTORICAL_APPROVE_TOAST]);
  assert.ok(historicalOpeningRejectNote.includes(HISTORICAL_CORRECTION_PATH));
  assert.match(historicalOpeningRejectNote, /แจ้งงวดยกมาใหม่พร้อมหลักฐาน/);
  assert.match(HISTORICAL_APPROVE_TOAST, /ไม่นับ Actual/);
  assert.doesNotMatch(HISTORICAL_APPROVE_TOAST, /อัปเดต Actual/);
});

// ── "หลังบันทึก จะเกิดอะไร" (ขั้น ④) — ป้อนด้วยแผนจริงของ planHistoricalServiceOrder ─────────────────────
const PIM = { id: 'U-PIM', role: 'ae', team: 'SV', teams: ['SV'] };
const SPW = { id: 'CUS-SPW', name: 'บจก. สยามพิวรรธน์', approvalStatus: 'approved', isActive: true };
const PKG = { id: 'P-PKG', fgCode: 'FG-SNS-02-001-0012', productDescription: 'แพ็คเกจกลิ่นรายเดือน (30 วัน)', saleUnit: 'แพ็คเกจ', costPrice: 1200 };
const SITES = [
  { id: 'ST-1002', code: 'ST-1002', name: 'สยามพารากอน', customerId: 'CUS-SPW', kind: 'customer', isActive: true },
  { id: 'ST-1044', code: 'ST-1044', name: 'สยามดิสคัฟเวอรี่', customerId: 'CUS-SPW', kind: 'customer', isActive: true },
];
const ZONES = LINE_ZONES.map((z) => ({ id: z.zoneId, siteId: z.siteId, name: z.zoneName, code: z.zoneCode, isActive: true }));
/* แพ็คต่อรอบเป็นข้อความแบบที่ฟอร์มส่ง (historicalWizardBody → text) · รอบบังคับแล้ว (mig 0394/P4)
   ⭐ งวด PR-5 (แผน IMPL_PLAN_PR5 §5 แถว G16): เลขแพ็คของบรรทัดบังคับ ⇒ แถวตั้งต้นพก `packQty: '1'` (ข้อความแบบที่ฟอร์มส่ง · คูณ 1 = ยอดเดิมทุกสตางค์) */
const zoneRow = (zoneId, qty, extra = {}) => ({
  zoneId, productId: 'P-PKG', packQty: '1', qty, discountType: null, discountValue: 0, rounds: 12, packsPerRound: '2', ...extra,
});
const planOf = (extra = {}, actor = PIM) => planHistoricalServiceOrder({
  customerId: 'CUS-SPW', ownerId: 'U-PIM',
  contract: { docKind: 'customer_po', ref: 'PO-SPW-2026-0118', startDate: '2026-01-01', endDate: '2026-12-31' },
  refs: { quote: null, express: null, invoice: 'IV-2601-0412' }, vatRate: 7, notes: null,
  zones: [zoneRow('Z-1002-01', 72), zoneRow('Z-1002-02', 48), zoneRow('Z-1002-03', 36), zoneRow('Z-1044-01', 48)],
  opening: { amount: 196452, coversTo: '2026-09-30', paidOn: '2026-09-15', note: 'เก็บผ่าน Express แล้ว ม.ค.–ก.ย.' },
  installments: [{ label: 'งวด ต.ค.–ธ.ค. 2026', amount: 65484, dueDate: '2026-10-01', coversFrom: '2026-10-01', coversTo: '2026-12-31' }],
  ...extra,
}, {
  actor, customer: SPW, owner: { ok: true, ownerId: 'U-PIM', ownerName: 'พิมพ์ชนก รัตนา', team: 'SV', teams: ['SV'] },
  products: [PKG], zones: ZONES, sites: SITES, containerDeals: [], existingHistorical: [], liveTermsByZone: null,
  todayIso: TODAY, selfOrderId: null,
});

/* ⭐ มติเจ้าของ 25/09 (รื้อขั้น ④): "หลังกดส่ง" เป็นรางแบบหน้าสร้างใบสั่งขาย · ผู้อนุมัติ = ผู้จัดการฝ่ายขาย (AE Sup · CM · CD) */
test('หลังกดส่ง: ชุดม็อก — คีย์ใบ (คุณอยู่ตรงนี้) → ผู้จัดการฝ่ายขายอนุมัติ → บัญชีรับรองงวดยกมา → TS → ฝ่ายขายตามเก็บงวด', () => {
  const p = planOf();
  assert.deepEqual(p.errors, []);
  const steps = historicalAfterSendRail(p).map((step) => { collect([{ text: step.label, note: step.hint }]); return step; });
  assert.deepEqual(steps.map((s) => s.id), ['keyed', 'approve', 'finance', 'ts', 'collect']);
  assert.equal(steps[0].state, 'current');
  assert.equal(steps[0].hint, 'คุณอยู่ตรงนี้ — กดส่งแล้วได้เลข SO (เลขใช้แล้วไม่คืน) · ไฟล์เอกสารแทนสัญญาล็อกระหว่างรออนุมัติ');
  assert.equal(steps[1].label, 'ผู้จัดการฝ่ายขายอนุมัติ');
  assert.match(steps[1].hint, /^AE Sup · CM · Commercial Director ตรวจตามรายการข้างบน/);
  assert.equal(steps[2].label, 'บัญชีรับรองงวดยกมา');
  assert.match(steps[2].hint, /^฿196,452\.00 แจ้งชำระในชื่อคุณ — รับรองแล้วนัดบริการได้ถึง 30\/09\/2026/);
  assert.equal(steps[3].hint, '4 โซนขึ้นคิวฝ่ายบริการทันทีที่อนุมัติ — ตั้งรอบได้ก่อนบัญชีรับรอง แต่นัดเข้าบริการรอด่านเงิน');
  assert.equal(steps[4].hint, 'งวด ต.ค.–ธ.ค. 2026 ฿65,484.00 ครบกำหนด 01/10/2026');
  /* ป้ายขั้นชุดเดียวกับรางบนหน้าใบย้อนหลัง — ผู้คีย์เห็นรางเดิมต่อหลังระบบพาไปหน้าใบ */
  const page = historicalWorkflowSteps({ status: 'pending_approval', totalAmount: 261936 }, [], [], [], TODAY).steps;
  assert.equal(page[1].label, steps[1].label);
});

test('หลังกดส่ง: ผู้คีย์เป็นผู้จัดการ = ผู้จัดการคนอื่นอนุมัติ · admin = Admin Override · ใบที่มีเลขแล้วส่งซ้ำใช้เลขเดิม', () => {
  assert.match(historicalAfterSendRail(planOf(), { keyerMode: 'manager' })[1].hint, /คนอื่นเป็นผู้อนุมัติ — คุณคีย์\/ส่งใบนี้เองจึงอนุมัติเองไม่ได้/);
  assert.match(historicalAfterSendRail(planOf(), { keyerMode: 'admin' })[1].hint, /Admin Override/);
  assert.equal(historicalAfterSendRail(planOf(), { orderNumber: 'SO-26090240-0' })[0].hint, 'คุณอยู่ตรงนี้ — ส่ง SO-26090240-0 อีกครั้ง ใช้เลขเดิม');
});

test('หลังกดส่ง: ใบ ฿0 ไม่มีขั้นบัญชี/ตามเก็บ · ไม่มีงวดยกมา = บัญชีรับรองงวดแรก · งวดหลายงวดบอกที่เหลือ', () => {
  const zero = planOf({
    zones: [zoneRow('Z-1002-01', 72, { discountType: 'percent', discountValue: 100 })], opening: null, installments: [],
    notes: 'บริการเสริมฟรีตามสัญญาหลัก',
  });
  assert.deepEqual(zero.errors, []);
  const zeroSteps = historicalAfterSendRail(zero);
  assert.deepEqual(zeroSteps.map((s) => s.id), ['keyed', 'approve', 'ts']);
  assert.match(zeroSteps[2].hint, /นัดได้ทันที ไม่มีด่านเงิน/);

  const noOpening = planOf({ opening: null, installments: [
    { label: 'ทั้งสัญญา', amount: 261936, dueDate: '2026-10-01', coversFrom: '2026-01-01', coversTo: '2026-12-31' },
  ] });
  assert.deepEqual(noOpening.errors, []);
  const steps = historicalAfterSendRail(noOpening);
  assert.equal(steps[2].label, 'บัญชีรับรองงวดแรก');
  assert.equal(steps[2].hint, 'เมื่อลูกค้าจ่ายและฝ่ายขายแจ้งชำระ — ก่อนนั้นนัดบริการไม่ได้');

  const split = planOf({ installments: [
    { label: 'งวด ต.ค.', amount: 21828, dueDate: '2026-10-01', coversFrom: '2026-10-01', coversTo: '2026-10-31' },
    { label: 'งวด พ.ย.', amount: 21828, dueDate: '2026-11-01', coversFrom: '2026-11-01', coversTo: '2026-11-30' },
    { label: 'งวด ธ.ค.', amount: 21828, dueDate: '2026-12-01', coversFrom: '2026-12-01', coversTo: '2026-12-31' },
  ] });
  assert.deepEqual(split.errors, []);
  assert.equal(historicalAfterSendRail(split).at(-1).hint, 'งวด ต.ค. ฿21,828.00 ครบกำหนด 01/10/2026 · อีก 2 งวดตามตาราง');
});

// ── ยามรวม (ต้องอยู่ท้ายไฟล์ — อ่านทุกสตริงที่เทสต์ข้างบนเก็บไว้) ───────────────────────────────────
test('🔴 ไม่มีประโยคไหนบอกว่าใบย้อนหลัง "นับ Actual" — ทุกครั้งต้องเป็น "ไม่นับ Actual"', () => {
  assert.ok(OUTPUTS.length > 100, `เก็บสตริงได้น้อยผิดปกติ (${OUTPUTS.length}) — ยามนี้ต้องวิ่งหลังเทสต์อื่น`);
  assert.deepEqual(OUTPUTS.filter(affirmsActual), []);
  assert.equal(affirmsActual('อนุมัติและนับ Actual'), true, 'ตัวจับต้องจับประโยคของใบปกติได้');
  assert.equal(affirmsActual('ยังไม่นับ Actual'), false);
});

test('ไฟล์ถ้อยคำ pure — ไม่อ่านนาฬิกา · ไม่อ่านฐาน · import เฉพาะตัวตัดสินฝั่ง client', () => {
  const src = readFileSync(new URL('./historicalOrderCopy.js', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  assert.doesNotMatch(code, /new Date\(|Date\.now\(|businessDate\(|supabase|\.from\(/);
  const imports = [...code.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort();
  /* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติเจ้าของ 08/10 ข้อ A1–A2 · ข้อวินิจฉัย 7 · แผน IMPL_PLAN_PR5 §5 แถว G11): เดิมเจ็ดไฟล์ — วันนี้แปด
     · ไม่ได้คลายด่าน: รายการยังปิด (ไฟล์ที่เก้า = แดง) และไฟล์ที่เพิ่มเป็นไฟล์ล้วนฝั่ง client ที่ทุกตัวอ่านของเลขแพ็คใช้ร่วมกัน */
  assert.deepEqual(imports, [
    '@/lib/format', '@/lib/sales/contracts', '@/lib/sales/historicalDuplicates', '@/lib/sales/historicalOrders',
    /* งวด PR-5: คำและตัวอ่านของเลขแพ็คของบรรทัด (PACK_COLUMN_LABEL · linePackQty · linePackQtyText) มาจากไฟล์กลางของตัวอ่าน ไม่พิมพ์ซ้ำที่นี่ */
    '@/lib/sales/linePackView',
    '@/lib/sales/paymentCoverage', '@/lib/sales/salesOrderPayments',
    /* มติเจ้าของ 29/09: คำเรียกรอบ "จำนวนรอบบริการ" (SERVICE_ROUNDS_LABEL) มาจากตัวตัดสินงานบริการฝั่ง client ที่เดียว */
    '@/lib/sales/serviceOrders',
    /* มติเจ้าของ 03/12/2026 (mig 0442): ตัวตัดสิน "รวม VAT แล้ว" (vatIncludedOf) + ป้ายใต้ยอดรวม (PRE_VAT_LABEL · INCLUDED_VAT_LABEL)
       ตัวเดียวกับใบเสนอราคา/ใบพิมพ์ — ไฟล์ล้วนฝั่ง client */
    '@/lib/salesPlanning',
  ]);
  /* ไฟล์ที่เพิ่มเองก็ล้วน: import แค่ format · หน่วย · linePacks (ยามของมันอยู่ที่ linePackView.test.mjs) */
});

/* 🐞 รีวิว 25/09: ส่วนลดท้ายใบ (มติเจ้าของ 25/09) ไปถึงโมดัลอนุมัติได้แล้ว แต่บรรทัดเงินเคยข้ามมัน ⇒ 42,000 + 2,800 ≠ 42,800
   และส่วนลดที่ AE Sup รับรองไม่ขึ้นบนจอเลย · กติกา: ยอดรวมสินค้า/บริการ − ส่วนลด + VAT = ยอดรวมทั้งสิ้น อ่านได้ครบในบรรทัดเดียว */
test('โมดัลอนุมัติ: ใบที่มีส่วนลดท้ายใบ — บรรทัดเงินบอกส่วนลดคั่นระหว่างยอดรวมกับ VAT (บวกลบลงตัวบนจอ)', () => {
  const withVat = collect(historicalApprovalFacts(
    { ...ORDER, subtotal: 42000, discountAmount: 2000, vatAmount: 2800, totalAmount: 42800 },
    { ...EXTRAS, installments: [] },
  ));
  assert.ok(withVat.checklist.includes(
    'ยอดรวมทั้งสิ้น: ฿42,800.00 — ยอดรวมสินค้า/บริการ ฿42,000.00 · หัก ส่วนลด ฿2,000.00 · ภาษีมูลค่าเพิ่ม ฿2,800.00',
  ), withVat.checklist.join('\n'));
  const included = collect(historicalApprovalFacts(
    { ...ORDER, subtotal: 42000, discountAmount: 4200, vatAmount: 0, totalAmount: 37800 },
    { ...EXTRAS, installments: [] },
  ));
  assert.ok(included.checklist.includes(
    'ยอดรวมทั้งสิ้น: ฿37,800.00 — ยอดรวมสินค้า/บริการ ฿42,000.00 · หัก ส่วนลด ฿4,200.00 · รวม VAT แล้ว',
  ), included.checklist.join('\n'));
  /* ⭐ มติเจ้าของ 03/12/2026 (mig 0442): "รวม VAT แล้ว" ที่ถอด VAT แล้ว — VAT อยู่ในยอดรวม ไม่ได้บวกเพิ่ม ⇒ บอกก่อน VAT + VAT ที่รวมอยู่
     (37,800 × 7 ÷ 107 = 2,472.90 · ก่อน VAT 35,327.10) · ห้ามคำ "ภาษีมูลค่าเพิ่ม x" ซึ่งอ่านเป็นยอดบวกเพิ่ม */
  const split = collect(historicalApprovalFacts(
    { ...ORDER, subtotal: 42000, discountAmount: 4200, vatAmount: 2472.9, totalAmount: 37800 },
    { ...EXTRAS, installments: [] },
  ));
  assert.ok(split.checklist.includes(
    'ยอดรวมทั้งสิ้น: ฿37,800.00 — ยอดรวมสินค้า/บริการ ฿42,000.00 · หัก ส่วนลด ฿4,200.00 · มูลค่าก่อน VAT ฿35,327.10 · VAT 7% (รวมในราคาแล้ว) ฿2,472.90',
  ), split.checklist.join('\n'));
  /* ไม่มีส่วนลด = บรรทัดเดิมทุกตัวอักษร (ใบที่คีย์ก่อน 25/09 ไม่เปลี่ยนหน้าตา) */
  const none = collect(historicalApprovalFacts({ ...ORDER, discountAmount: 0 }, EXTRAS));
  assert.ok(none.checklist.some((line) => line.startsWith('ยอดรวมทั้งสิ้น:') && !line.includes('หัก ส่วนลด')));
});


/* ⭐ มติ 26/09 "บันทึกใบซ้ำที่ผู้คีย์ยืนยัน": หน้าต่างอนุมัติบอกใบที่ผู้คีย์ยืนยันว่าไม่ซ้ำ (ใคร · เมื่อไร · เหตุผล) และใบที่พบเพิ่ม
   ตอนเปิดใบ — เตือน ไม่บล็อก · ต่อจากคำเตือนโซนซ้อน · ไม่มีอะไรจะพูด = ไม่มีแถว (ตารางตรวจทั้งใบข้างบนตรึงไว้แล้ว) */
test('โมดัลอนุมัติ: ใบที่อาจซ้ำ — บันทึกของผู้คีย์ + ที่พบเพิ่ม · ต่อจากคำเตือนโซนซ้อน · ไม่มี = ไม่มีแถว', () => {
  const review = {
    v: 1, checkedAt: '2026-09-26T07:32:00.000Z', byName: 'พิมพ์ชนก รัตนา', basis: 'ids', note: 'คนละอาคาร',
    orders: [{ id: 'SOR-A', orderNumber: 'SO-26090001-0', status: 'pending_approval', matchedOn: [{ kind: 'startDate', value: '2026-01-01' }] }],
  };
  const order = { ...ORDER, metadata: { historicalIntake: { vatRate: 7, duplicateReview: review } } };
  const duplicateCheck = {
    candidates: [
      { id: 'SOR-A', status: 'approved', matchedOn: [] },
      { id: 'SOR-N', orderNumber: 'SO-26090009-0', status: 'draft', matchedOn: [{ kind: 'ref', value: 'PO-1' }] },
    ],
    statusById: { 'SOR-A': 'approved', 'SOR-N': 'draft' },
  };
  const { checklist, effects } = historicalApprovalFacts(order, {
    ...EXTRAS, liveTermWarnings: [{ zoneCode: 'ZN-1', orderNumber: 'SO-X', endDate: '2026-12-31' }], duplicateCheck,
  });
  const at = checklist.findIndex((line) => line.startsWith('⚠️ ใบที่อาจซ้ำ'));
  assert.ok(at > checklist.findIndex((line) => line.includes('โซนนี้มีรอบขายของ')), 'ต่อจากคำเตือนโซนซ้อน');
  assert.match(checklist[at], /ผู้คีย์ยืนยันว่าไม่ซ้ำ \(พิมพ์ชนก รัตนา · .+\) · เหตุผล: “คนละอาคาร”/);
  assert.equal(checklist[at + 1], '⚠️ SO-26090001-0 (ตอนยืนยัน: รอผู้จัดการฝ่ายขายอนุมัติ · ตอนนี้: อนุมัติแล้ว) — ตรงกันที่ วันเริ่มสัญญา');
  assert.equal(checklist[at + 2], '⚠️ พบใบที่อาจซ้ำเพิ่มหลังผู้คีย์ยืนยัน: SO-26090009-0 (ฉบับร่าง) — ตรงกันที่ เลขเอกสารเดิม PO-1');
  assert.ok(!effects.some((line) => /ใบที่อาจซ้ำ/.test(line)), 'การยืนยันไม่ก่อผลตอนอนุมัติ — ไม่อยู่ใน effects');
  /* ไม่มีใบที่อาจซ้ำ (บันทึก orders: [] และตรวจใหม่ว่าง) = ไม่มีแถวเพิ่ม */
  const clean = historicalApprovalFacts({ ...ORDER, metadata: { historicalIntake: { duplicateReview: { ...review, orders: [] } } } },
    { ...EXTRAS, duplicateCheck: { candidates: [], statusById: {} } });
  assert.deepEqual(clean.checklist, historicalApprovalFacts(ORDER, EXTRAS).checklist);
});

// ── งวด PR-5: เลขแพ็คของบรรทัด (mig 0409 · มติเจ้าของ 08/10 ข้อ A1–A2 · 12/10 ข้อ A8) ─────────────────────────────────────────
/* บรรทัดที่มีเลขแพ็คพูดด้วยวลีของมติ A1 "2 แพ็ค × 12 เดือน × ฿3,500 = ฿84,000" · บรรทัดที่ไม่มีเลขแพ็ค (ทุกบรรทัดที่เก็บก่อนงวดนี้) = ประโยคเดิม
   ทุกตัวอักษร (ของเดิมพูด "12 เดือน × ฿3,500.00 = ฿84,000.00" กับบรรทัดที่เก็บ 84,000 — เลขไม่ลงตัวบนจอของผู้อนุมัติ) */
test('PR-5 ⭐ บรรทัดที่มีเลขแพ็ค: "2 แพ็ค × 12 เดือน × ราคา [− ส่วนลด] = ยอด" · บรรทัดที่ไม่มีเลขแพ็ค = ประโยคเดิมทุกตัวอักษร', () => {
  const pack = { packQty: 2, qty: 12, unit: 'เดือน', unitPrice: 3500, discountAmount: 0, lineTotal: 84000 };
  assert.equal(collect(quoteLineText(pack)), '2 แพ็ค × 12 เดือน × ฿3,500.00 = ฿84,000.00');
  assert.equal(collect(quoteLineText({ ...pack, discountAmount: 14400, lineTotal: 69600 })),
    '2 แพ็ค × 12 เดือน × ฿3,500.00 − ส่วนลด ฿14,400.00 = ฿69,600.00');
  assert.equal(collect(quoteLineText({ ...pack, packQty: 1, lineTotal: 42000 })), '1 แพ็ค × 12 เดือน × ฿3,500.00 = ฿42,000.00');
  // หน่วยของบรรทัดที่มีเลขแพ็คมาจากวลีกลาง (เดือน) ไม่ใช่จากช่องหน่วยของแถว — แถวของเสริมที่ยังพกหน่วยขายของทะเบียนก็พูดถูก
  assert.equal(quoteLineText({ ...pack, unit: 'แพ็คเกจ' }), '2 แพ็ค × 12 เดือน × ฿3,500.00 = ฿84,000.00');
  assert.equal(quoteLineText({ ...pack, packQty: '43', qty: 4, unitPrice: 2900, lineTotal: 498800 }), '43 แพ็ค × 4 เดือน × ฿2,900.00 = ฿498,800.00');
  // บรรทัดที่ไม่มีเลขแพ็ค / เลขแพ็คที่เก็บไม่ได้ = ประโยคเดิมทุกตัวอักษร (ค่าที่ตรึงไว้ก่อนงวดนี้)
  for (const packQty of [undefined, null, '', 0, '1.5', 10000]) {
    assert.equal(quoteLineText({ packQty, qty: 12, unit: 'แพ็คเกจ', unitPrice: 3500, discountAmount: 0, lineTotal: 42000 }),
      '12 แพ็คเกจ × ฿3,500.00 = ฿42,000.00', JSON.stringify(packQty));
  }
  assert.equal(quoteLineText({ qty: 12, unit: 'แพ็คเกจ', unitPrice: 3500, discountAmount: 2100, lineTotal: 39900 }),
    '12 แพ็คเกจ × ฿3,500.00 − ส่วนลด ฿2,100.00 = ฿39,900.00');
  for (const text of [quoteLineText(pack), quoteLineText({ ...pack, discountAmount: 14400, lineTotal: 69600 })]) assert.doesNotMatch(text, LOOSE_PACK);
});

test('PR-5 โมดัลอนุมัติ "รายการ:": บรรทัดที่มีเลขแพ็คพูดวลีของเลขแพ็ค · สองบรรทัดที่ต่างกันแค่เลขแพ็คเป็นสองกลุ่ม (ยอดต่างกัน) · เลขแพ็คเท่ากันรวมกลุ่มเหมือนเดิม', () => {
  const line = (id, zone, packQty, extra = {}) => ({
    id, serviceZoneId: zone, productId: 'P-SDS', fgCode: 'FG-SNS-02-001-0020', packQty, qty: 12, unit: 'เดือน', unitPrice: 3500,
    discountAmount: 0, lineTotal: (packQty || 1) * 12 * 3500, ...extra,
  });
  const order = (lines) => ({ ...ORDER, lines, subtotal: lines.reduce((sum, l) => sum + l.lineTotal, 0), vatAmount: 0,
    totalAmount: lines.reduce((sum, l) => sum + l.lineTotal, 0) });
  const rowOf = (facts) => facts.checklist.find((l) => l.startsWith('รายการ:'));
  // ต่างกันแค่เลขแพ็ค (1 กับ 2) — เดิมคีย์ของกลุ่มไม่มีเลขแพ็ค จึงรวมเป็นบรรทัดเดียวที่พูดยอดของตัวแรก "(2 โซน)"
  const mixed = collect(historicalApprovalFacts(order([line('L1', 'Z-1002-01', 1), line('L2', 'Z-1002-02', 2)]), { ...EXTRAS, lineZones: [] }));
  assert.equal(rowOf(mixed), 'รายการ: FG-SNS-02-001-0020 1 แพ็ค × 12 เดือน × ฿3,500.00 = ฿42,000.00'
    + ' · FG-SNS-02-001-0020 2 แพ็ค × 12 เดือน × ฿3,500.00 = ฿84,000.00');
  // เลขแพ็คเท่ากันทุกโซน = กลุ่มเดียวพร้อมจำนวนโซน (พฤติกรรมเดิมของการรวมกลุ่ม)
  const same = collect(historicalApprovalFacts(order([line('L1', 'Z-1002-01', 2), line('L2', 'Z-1002-02', 2), line('L3', 'Z-1002-03', '2')]),
    { ...EXTRAS, lineZones: [] }));
  assert.equal(rowOf(same), 'รายการ: FG-SNS-02-001-0020 2 แพ็ค × 12 เดือน × ฿3,500.00 = ฿84,000.00 (3 โซน)');
  // ใบที่มีทั้งบรรทัดเก่า (ไม่มีเลขแพ็ค) และบรรทัดที่มีเลขแพ็ค 1: ยอดเท่ากันแต่เป็นสองกลุ่ม — ประโยคของแต่ละตัวต่างกัน
  const legacy = { ...line('L0', 'Z-1044-01', null), unit: 'แพ็คเกจ' };
  const both = collect(historicalApprovalFacts(order([legacy, line('L1', 'Z-1002-01', 1)]), { ...EXTRAS, lineZones: [] }));
  assert.equal(rowOf(both), 'รายการ: FG-SNS-02-001-0020 12 แพ็คเกจ × ฿3,500.00 = ฿42,000.00'
    + ' · FG-SNS-02-001-0020 1 แพ็ค × 12 เดือน × ฿3,500.00 = ฿42,000.00');
  for (const facts of [mixed, same, both]) assert.ok(!facts.checklist.some((l) => LOOSE_PACK.test(l)), facts.checklist.join('\n'));
  // ใบที่ไม่พกบรรทัดมา = ถอยไปแถวโซนของเสริม ซึ่งพกเลขแพ็คด้วย (loadHistoricalOrderExtras)
  const fromZones = collect(historicalApprovalFacts({ ...ORDER, lines: [] }, {
    ...EXTRAS, lineZones: LINE_ZONES.slice(0, 1).map((zone) => ({ ...zone, packQty: 2, qty: 12, unit: 'เดือน', unitPrice: 3500, lineTotal: 84000, packsPerRound: 2 })),
  }));
  assert.equal(rowOf(fromZones), 'รายการ: FG-SNS-02-001-0012 2 แพ็ค × 12 เดือน × ฿3,500.00 = ฿84,000.00');
});

/* PR-5 D1(ก) (มติเจ้าของ 12/10 ข้อ A8 "ปุ่มรับค่า + เตือน"): คู่เงินของบรรทัด (เลขแพ็ค · จำนวน) กับคู่ของงานบริการ (รอบละกี่แพ็ค · จำนวนรอบบริการ)
   เทียบ **แยกตัว** — ต่างกัน = เตือน ไม่กั้น · เทียบเฉพาะบรรทัดที่มีเลขแพ็ค (แบบเดียวกับตารางงานบริการของใบใหม่ · มติ A7) และเฉพาะคู่ที่สองข้าง
   เป็นจำนวนเต็มบวก */
test('PR-5 D1(ก) historicalQuoteServiceDiff: เทียบแยกตัว · ข้างที่เทียบไม่ได้ = ไม่ต่าง · บรรทัดที่ไม่มีเลขแพ็คไม่เทียบอะไรเลย', () => {
  const diff = (row) => historicalQuoteServiceDiff(row);
  const base = { packQty: 2, qty: 12, packsPerRound: 2, rounds: 12 };
  assert.deepEqual(diff(base), { packs: false, months: false });
  assert.deepEqual(diff({ ...base, packsPerRound: 1 }), { packs: true, months: false });
  assert.deepEqual(diff({ ...base, rounds: 6 }), { packs: false, months: true });
  assert.deepEqual(diff({ ...base, packsPerRound: 1, rounds: 6 }), { packs: true, months: true });
  // บรรทัดของแผนใช้ชื่อ serviceRounds · แถวของฟอร์มเป็นข้อความ — กติกาเดียวกัน
  assert.deepEqual(diff({ packQty: 2, qty: 12, packsPerRound: 2, serviceRounds: 6 }), { packs: false, months: true });
  assert.deepEqual(diff({ packQty: '2', qty: '12', packsPerRound: '1', rounds: '6' }), { packs: true, months: true });
  assert.deepEqual(diff({ packQty: ' 2 ', qty: '12', packsPerRound: '2', rounds: '12' }), { packs: false, months: false });
  // ข้างใดข้างหนึ่งเทียบไม่ได้ (ว่าง · ไม่ใช่จำนวนเต็มบวก) = ไม่ต่าง — ช่องว่างมีด่านของมันเอง ไม่ใช่คำเตือนนี้
  for (const blank of ['', null, undefined, 0, '0', '1.5', 'abc', true]) {
    assert.deepEqual(diff({ ...base, packsPerRound: blank, rounds: 6 }), { packs: false, months: true }, `packsPerRound ${JSON.stringify(blank)}`);
    assert.deepEqual(diff({ ...base, packsPerRound: 1, rounds: blank }), { packs: true, months: false }, `rounds ${JSON.stringify(blank)}`);
    assert.deepEqual(diff({ ...base, packsPerRound: 1, qty: blank, rounds: 6 }), { packs: true, months: false }, `qty ${JSON.stringify(blank)}`);
  }
  // บรรทัดที่ไม่มีเลขแพ็ค (เก็บก่อนงวดนี้ — จำนวนเคยคีย์รวม เช่น 72) / เลขแพ็คที่ใช้ไม่ได้: ไม่เทียบอะไรเลย แม้จำนวน ≠ จำนวนรอบบริการ
  for (const packQty of [undefined, null, '', 0, '0', '02', '1.5', 10000, 'abc']) {
    assert.deepEqual(diff({ packQty, qty: 72, packsPerRound: 1, rounds: 12 }), { packs: false, months: false }, JSON.stringify(packQty));
  }
  assert.deepEqual(diff(), { packs: false, months: false });
  assert.deepEqual(diff(null), { packs: false, months: false });
  // ตัวนี้ไม่แตะแถว
  const frozen = Object.freeze({ ...base, packsPerRound: 1 });
  assert.deepEqual(diff(frozen), { packs: true, months: false });
});

test('PR-5 D1(ก) historicalQuoteServiceMismatch: ประโยคเดียวของทั้งใบ — เลขรายการ = ตำแหน่งในตาราง · สองคู่คั่นด้วยจุดกลาง · เกิน 5 รายการสรุปที่เหลือ · ตรงกัน = null', () => {
  const row = (packsPerRound = 2, rounds = 12) => ({ packQty: 2, qty: 12, packsPerRound, rounds });
  assert.deepEqual(historicalQuoteServiceMismatch([row(), row()]), { packs: [], months: [], text: null });
  assert.deepEqual(historicalQuoteServiceMismatch([]), { packs: [], months: [], text: null });
  assert.deepEqual(historicalQuoteServiceMismatch(null), { packs: [], months: [], text: null });
  const one = collect(historicalQuoteServiceMismatch([row(1), row(2, 6), row(1)]));
  assert.deepEqual([one.packs, one.months], [[1, 3], [2]]);
  assert.equal(one.text, 'รายการ 1, 3: “แพ็ค/เดือน” ≠ รอบละกี่แพ็ค · รายการ 2: จำนวน ≠ จำนวนรอบบริการ — ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  assert.equal(collect(historicalQuoteServiceMismatch([row(), row(1)])).text, 'รายการ 2: “แพ็ค/เดือน” ≠ รอบละกี่แพ็ค — ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  assert.equal(collect(historicalQuoteServiceMismatch([row(2, 6)])).text, 'รายการ 1: จำนวน ≠ จำนวนรอบบริการ — ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  // แถวที่ว่าง/ไม่ใช่อ็อบเจกต์ยังกินตำแหน่ง — เลขรายการต้องตรงกับคอลัมน์ "#" ของตาราง
  assert.deepEqual(historicalQuoteServiceMismatch([null, row(1)]).packs, [2]);
  // เกิน maxRows (ค่าตั้งต้น 5) = บอกห้ารายการแรก + จำนวนที่เหลือ
  const many = collect(historicalQuoteServiceMismatch(Array.from({ length: 17 }, () => row(1))));
  assert.equal(many.packs.length, 17);
  assert.equal(many.text, 'รายการ 1, 2, 3, 4, 5 และอีก 12 รายการ: “แพ็ค/เดือน” ≠ รอบละกี่แพ็ค — ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  assert.equal(historicalQuoteServiceMismatch(Array.from({ length: 3 }, () => row(1)), { maxRows: 2 }).text,
    'รายการ 1, 2 และอีก 1 รายการ: “แพ็ค/เดือน” ≠ รอบละกี่แพ็ค — ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  // คำของท้ายประโยค = ค่าคงที่ที่ฟอร์มคีย์ใบอ่านด้วย (quoteLink.suffix) · ชื่อหัวคอลัมน์มาจากค่าคงที่กลาง
  assert.equal(HISTORICAL_QUOTE_SERVICE_SUFFIX, 'ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  assert.ok(one.text.endsWith(` — ${HISTORICAL_QUOTE_SERVICE_SUFFIX}`));
  assert.ok(one.text.includes(`“${PACK_COLUMN_LABEL}”`));
  for (const text of [one.text, many.text]) assert.doesNotMatch(text, LOOSE_PACK);
});

test('PR-5 D1(ก) โมดัลอนุมัติ: คู่ไม่ตรง = บรรทัด ⚠️ ต่อจากแถวรอบละกี่แพ็ค (เตือน ไม่กั้น) · ตรงกัน = ไม่มีบรรทัด · ของเสริมโหลดไม่ขึ้น = ไม่มีบรรทัด · ใบเก่าที่ไม่มีเลขแพ็ค = รายการตรวจเดิม', () => {
  const zones = (patch = () => ({})) => LINE_ZONES.map((zone, index) => ({ ...zone, packQty: zone.packsPerRound, qty: 12, unit: 'เดือน', ...patch(zone, index) }));
  const warnOf = (facts) => facts.checklist.filter((l) => /≠/.test(l));
  // ตรงกันทุกคู่ (เลขแพ็ค = รอบละกี่แพ็ค · จำนวน 12 = จำนวนรอบบริการ 12)
  const agree = collect(historicalApprovalFacts(ORDER, { ...EXTRAS, lineZones: zones() }));
  assert.deepEqual(warnOf(agree), []);
  // ไม่ตรง: รายการ 2 เลขแพ็ค 3 ≠ รอบละกี่แพ็ค 1 · รายการ 4 จำนวน 6 ≠ จำนวนรอบบริการ 12
  const differ = collect(historicalApprovalFacts(ORDER, {
    ...EXTRAS, lineZones: zones((zone, index) => (index === 1 ? { packQty: 3 } : index === 3 ? { qty: 6 } : {})),
  }));
  const expected = '⚠️ รายการ 2: “แพ็ค/เดือน” ≠ รอบละกี่แพ็ค · รายการ 4: จำนวน ≠ จำนวนรอบบริการ — ตรวจอีกครั้ง (ไม่บังคับให้เท่า)';
  assert.deepEqual(warnOf(differ), [expected]);
  const at = differ.checklist.findIndex((l) => l.startsWith(`${PACKS_ROUNDS_HEAD}:`));
  assert.equal(differ.checklist[at + 1], expected, 'ต่อจากแถวรอบละกี่แพ็ค · จำนวนรอบบริการ');
  assert.ok(differ.checklist[at + 2].startsWith('รายการ:'), 'ก่อนแถวรายการ');
  // เตือนอย่างเดียว: ผลลัพธ์ของการอนุมัติ (effects) ไม่เปลี่ยน และไม่มีคำว่า "ระบบจะไม่ยอมให้อนุมัติ" ในบรรทัดนี้
  assert.deepEqual(differ.effects, agree.effects);
  assert.doesNotMatch(expected, /ไม่ยอมให้อนุมัติ|ตีกลับ/);
  // ของเสริมโหลดไม่ขึ้น: ไม่รู้ ≠ ไม่ตรง — แถว "โหลดไม่ขึ้น" บอกแล้ว ไม่มีบรรทัดคำเตือนนี้
  const failed = collect(historicalApprovalFacts(ORDER, {
    installments: [OPENING, REGULAR], extrasError: 'timeout', lineZones: zones(() => ({ packQty: 9 })),
  }));
  assert.deepEqual(warnOf(failed), []);
  assert.ok(failed.checklist.includes('รอบละกี่แพ็ค · จำนวนรอบบริการ: โหลดไม่ขึ้น — ระบบตรวจซ้ำตอนกดอนุมัติ'));
  // ใบเก่า (แถวโซนไม่มีเลขแพ็ค · จำนวน 72/48/36/48 ≠ จำนวนรอบบริการ 12): รายการตรวจเท่ากับชุดม็อกเดิมทุกบรรทัด — ไม่มีคำเตือนงอก
  assert.deepEqual(warnOf(historicalApprovalFacts(ORDER, EXTRAS)), []);
  assert.deepEqual(historicalApprovalFacts(ORDER, { ...EXTRAS, lineZones: LINE_ZONES.map((zone) => ({ ...zone, packQty: null })) }).checklist,
    historicalApprovalFacts(ORDER, EXTRAS).checklist);
  for (const facts of [agree, differ]) assert.ok(!facts.checklist.concat(facts.effects).some((l) => LOOSE_PACK.test(l)));
});

/* เข็มขัดหลังบันทึกของ 0409 (historicalOrderCommit — historicalPackQtyDropped) — สองประโยค (R9) · พฤติกรรมของ 503 ยึดที่ historicalOrderCommit.test.mjs */
test('PR-5 ประโยคของเข็มขัด 0409: สองประโยคต่างกัน · เอ่ยชื่อหัวคอลัมน์จากค่าคงที่กลาง · ประโยคของการเขียนบอกทางออกจริง (ยกเลิก → รัน → คีย์ใหม่) ไม่ใช่ "บันทึกใหม่หลังรัน"', () => {
  const saved = collect(HISTORICAL_PACK_QTY_NOT_STORED_SAVED);
  const replayed = collect(HISTORICAL_PACK_QTY_NOT_STORED_REPLAYED);
  assert.equal(saved, 'บันทึกใบร่างแล้ว แต่เลข “แพ็ค/เดือน” ไม่ถูกเก็บ (ฐานข้อมูลยังไม่ได้รัน migration 0409)'
    + ' — หยุดคีย์ใบสั่งขายย้อนหลังไว้ก่อนแล้วแจ้งผู้ดูแลระบบ'
    + ' · ใบร่างนี้ส่งอนุมัติไม่ได้ และต้องยกเลิกก่อนผู้ดูแลจึงรัน migration ได้ แล้วคีย์ใบนี้ใหม่หลังรัน');
  assert.equal(replayed, 'ใบร่างของการคีย์รอบนี้ถูกเก็บไว้โดยไม่มีเลข “แพ็ค/เดือน” — กดบันทึกซ้ำไม่ช่วย'
    + ' · แจ้งผู้ดูแลระบบ: ใบร่างนี้ส่งอนุมัติไม่ได้ ต้องยกเลิกแล้วคีย์ใหม่');
  assert.notEqual(saved, replayed);
  for (const sentence of [saved, replayed]) {
    assert.ok(sentence.includes(`“${PACK_COLUMN_LABEL}”`));
    assert.doesNotMatch(sentence, LOOSE_PACK);
    assert.match(sentence, /ส่งอนุมัติไม่ได้/);
    assert.match(sentence, /ยกเลิก/);
    /* 🔴 ใบร่างที่ไม่มีเลขแพ็คคือสิ่งที่ทำให้ 0409 รันครั้งแรกไม่ผ่าน ⇒ ห้ามบอกให้เปิดใบร่างมาบันทึกใหม่หลังรัน (ประโยคของเข็มขัด 0394 พูดแบบนั้นได้
       เพราะ 0394 รันไปแล้วบนฐานจริง — ประโยคนั้นไม่ถูกแตะ) */
    assert.doesNotMatch(sentence, /บันทึกขั้น ② ใหม่หลังรัน|เปิดใบร่าง/);
  }
  assert.match(saved, /^บันทึกใบร่างแล้ว/, 'ใบร่างลงฐานไปแล้ว — ห้ามอ่านเหมือนไม่ได้บันทึก');
  assert.match(saved, /migration 0409/);
  assert.match(replayed, /กดบันทึกซ้ำไม่ช่วย/);
  assert.doesNotMatch(replayed, /migration/, 'ประโยคของการส่งซ้ำไม่ตัดสินว่า migration รันแล้วหรือยัง');
  assert.match(HISTORICAL_ALIGNMENT_MISSING_SAVED, /migration 0394/, 'ประโยคของเข็มขัด 0394 ยังเป็นของ 0394');
  /* ซอร์ส: ประโยคประกอบจาก PACK_COLUMN_LABEL (ไม่พิมพ์ชื่อหัวคอลัมน์ซ้ำในไฟล์ถ้อยคำ) */
  const source = readFileSync(new URL('./historicalOrderCopy.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(source, /แพ็ค\/เดือน/, 'ชื่อหัวคอลัมน์มาจากค่าคงที่กลางเท่านั้น');
  assert.equal((source.match(/\$\{PACK_COLUMN_LABEL\}/g) || []).length, 3, 'สองประโยคของเข็มขัด + คู่ของคำเตือน');
});

/* 🔴 ยามรวมของคำว่า "แพ็ค" (มติ 23/09 + 26/09 A3/O9 · IMPL_PLAN_D §0.2 ข้อ 14) — ต้องอยู่ท้ายไฟล์: อ่านทุกสตริงที่เทสต์ข้างบนเก็บไว้
   ⭐ ยอมแค่ "แพ็คเกจ" (หน่วยของบรรทัด) · "รอบละกี่แพ็ค" (ป้าย มติ 29/09) · "แพ็ค/รอบ" — "N แพ็ค" เปล่า ๆ อ่านได้สองความหมาย (1 ชุด × 12 เดือน) */
/* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · แผน IMPL_PLAN_PR5 §5 แถว G9 — เหตุอยู่ที่หัวไฟล์ข้าง `LOOSE_PACK`): ยอมเพิ่มสองรูปของเลขแพ็คของบรรทัด
   ("แพ็ค/เดือน" · "n แพ็ค × m เดือน") · ตัวจับยังจับรูปที่ห้ามได้ครบ — ทดสอบตัวเองห้ารูปข้างล่าง */
test('🔴 ทุกประโยคที่ไฟล์ถ้อยคำคืน: "แพ็ค" มีได้แค่ แพ็คเกจ · รอบละกี่แพ็ค · แพ็ค/รอบ · แพ็ค/เดือน · "n แพ็ค × m เดือน" (งวด PR-5)', () => {
  assert.ok(OUTPUTS.some((s) => s.includes('แพ็ค/รอบ')), 'ต้องเก็บประโยคแพ็คต่อรอบมาตรวจด้วย');
  assert.ok(OUTPUTS.some((s) => s.includes('รอบละกี่แพ็ค')), 'ต้องเก็บประโยคที่มีป้ายมาตรวจด้วย');
  assert.ok(OUTPUTS.some((s) => s.includes('“แพ็ค/เดือน”')), 'ต้องเก็บประโยคที่เอ่ยชื่อหัวคอลัมน์เลขแพ็คมาตรวจด้วย (งวด PR-5)');
  assert.ok(OUTPUTS.some((s) => /\d แพ็ค × [\d,]+ เดือน × ฿/.test(s)), 'ต้องเก็บประโยคของบรรทัดที่มีเลขแพ็คมาตรวจด้วย (งวด PR-5)');
  assert.deepEqual(OUTPUTS.filter((s) => LOOSE_PACK.test(s)), []);
  assert.ok(LOOSE_PACK.test('12 แพ็ค'), 'ตัวจับต้องจับ "N แพ็ค" เปล่า ๆ ได้');
  assert.ok(LOOSE_PACK.test('ยังไม่ใส่แพ็คต่อรอบ'), 'ป้ายเดิมก่อนมติ 29/09 ต้องไม่กลับมา');
  assert.ok(!LOOSE_PACK.test('ยังไม่ใส่รอบละกี่แพ็ค'));
  /* งวด PR-5 — สองรูปที่ยอมเพิ่ม และรูปที่ยังต้องจับ */
  assert.ok(LOOSE_PACK.test('2 แพ็ค × 12'), 'วลีของเลขแพ็คที่ไม่มีหน่วยเดือนตามหลัง ยังอ่านได้สองความหมาย — ต้องจับ');
  assert.ok(LOOSE_PACK.test('2 แพ็ค × 12 รอบ'), 'ตามด้วยหน่วยอื่นที่ไม่ใช่เดือน — ต้องจับ');
  assert.ok(!LOOSE_PACK.test('2 แพ็ค × 12 เดือน × ฿3,500.00'), 'วลีของมติ A1');
  assert.ok(!LOOSE_PACK.test('43 แพ็ค × 1,200 เดือน'), 'ตัวเลขมีจุลภาค');
  assert.ok(!LOOSE_PACK.test('“แพ็ค/เดือน”'), 'ชื่อหัวคอลัมน์');
  assert.ok(!LOOSE_PACK.test(linePackQtyText({ packQty: 2, qty: 12 })), 'วลีกลางของตัวอ่านเลขแพ็คผ่านยามนี้เสมอ');
  assert.ok(LOOSE_PACK.test('“แพ็ค/เดือน” 2 แพ็ค'), 'ประโยคที่มีทั้งรูปที่ยอมและรูปที่ห้าม ยังถูกจับ');
});

/* 🔴 ยามรวมของหน่วย "รอบ" (มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ) — ต้องอยู่ท้ายไฟล์เช่นกัน
   ⭐ จำนวนรอบบริการที่ขายไว้พูด "n เดือน" ทุกประโยค ⇒ ไม่มีสตริงไหนของไฟล์ถ้อยคำที่มี "ตัวเลข + รอบ" อีก
     ("แพ็ค/รอบ" = แพ็คต่อการเข้าโซนหนึ่งครั้ง · "TS ตั้งรอบ" · "รอบขายของโซน" · "รอตั้งรอบ" เป็นคำนาม ไม่มีตัวเลขนำหน้า — ไม่ถูกจับ) */
test('🔴 ทุกประโยคที่ไฟล์ถ้อยคำคืน: ไม่มี "n รอบ" — จำนวนรอบบริการที่ขายไว้พูด "n เดือน" (หน่วยจาก SERVICE_ROUNDS_UNIT)', () => {
  const NUMBER_ROUNDS = /\d\s*รอบ/;
  assert.ok(NUMBER_ROUNDS.test('12 รอบ/โซน') && NUMBER_ROUNDS.test('Lobby 12 รอบ × 2 แพ็ค/รอบ'), 'ตัวจับต้องจับรูปเดิมได้');
  assert.ok(!NUMBER_ROUNDS.test('รวม 6 แพ็ค/รอบ · 12 เดือน/โซน') && !NUMBER_ROUNDS.test('ตั้งรอบแล้ว 3/4 โซน'));
  assert.deepEqual(OUTPUTS.filter((s) => NUMBER_ROUNDS.test(s)), []);
  assert.ok(OUTPUTS.some((s) => s.includes(`12 ${SERVICE_ROUNDS_UNIT}/โซน`)), 'ต้องเก็บประโยคจำนวนรอบบริการมาตรวจด้วย');
  /* ไฟล์ถ้อยคำไม่พิมพ์หน่วยเอง — "เดือน" ที่ต่อท้ายตัวเลขรอบมาจากค่าคงที่ทุกจุด (สี่จุด: ต่อโซนสองกิ่ง · รายโซน · เซลล์การ์ด) */
  const source = readFileSync(new URL('./historicalOrderCopy.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(source, /\} รอบ|\} เดือน/, 'หน่วยของจำนวนรอบบริการต้องมาจาก SERVICE_ROUNDS_UNIT');
  assert.equal((source.match(/\$\{SERVICE_ROUNDS_UNIT\}/g) || []).length, 4, 'ช่องหัวใบ (historicalRoundsSoldText) ใช้ตัวประกอบต่อโซนตัวเดิม ไม่พิมพ์หน่วยอีกที่');
});
