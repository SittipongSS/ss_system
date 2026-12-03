// ── ตัวตัดสินฝั่งจอของฟอร์มคีย์ใบสั่งขายย้อนหลัง (หน้าเต็ม 4 ขั้น · มติ 22/09 · mig 0374) ────────
//
// 🔴 **นี่คือของจริง ไม่ใช่ยาม source** — ชุดเทสต์ของรีโปนี้ไม่มีตัวเรนเดอร์ React ⇒ ตรรกะของฟอร์ม
//    ต้องอยู่ในฟังก์ชันบริสุทธิ์ที่เรียกตรง ๆ ได้ · ที่เฝ้าได้แค่ด้วย regex อยู่ที่ historicalRegisterUi
//
// สี่เรื่องที่พังแล้วเงียบ (ไม่มี error ให้เห็น มีแต่ข้อมูลผิดหรืองานที่หาย):
//   ① body ที่ส่งขึ้น API มีคีย์ที่ฐานไม่รับ ⇒ ตีกลับทั้งใบด้วยข้อความที่อ่านไม่ออกว่าช่องไหน
//   ② โหลดใบมาแก้แล้วค่าเติมกลับผิดช่อง ⇒ ยอด/ช่วงครอบเพี้ยนโดยที่จอดูปกติ
//   ③ ลำดับการบันทึกผิด ⇒ ใบซ้ำ หรือไฟล์ถูกอัปซ้ำทุกครั้งที่กดใหม่
//   ④ ทางออกของ 409/500 ผิด ⇒ ผู้คีย์เสียงานทั้งใบเพราะปุ่มเดียวบนจอคือปุ่มที่ไม่มีวันผ่าน
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  CONTRACT_PARTIAL_NOTE, HISTORICAL_DISCOUNT_MESSAGES, HISTORICAL_MONEY_UNKNOWN, HISTORICAL_SAVE_BUTTON_LABEL,
  HISTORICAL_WIZARD_STEPS, HISTORICAL_WIZARD_STEP_ORDER,
  contractMonths, contractSpan, emptyHistoricalInstallment,
  emptyHistoricalWizard, emptyHistoricalZone, emptySaveProgress, firstStepWithIssues,
  historicalAsideRows, historicalBulkAddRows, historicalIssueText, historicalBulkConsequence, historicalBulkQtyIssue,
  historicalContractDateIssues, historicalContractDateWarnings,
  historicalContractFileCount, historicalCoverageWarning,
  historicalDocStatusLabel, historicalDownstreamReset, historicalDuplicateGate, historicalFieldAnchorId,
  historicalFootNote, historicalIssuesWithRowKeys, historicalLineIssues,
  historicalLinesSummary, historicalMoneyView, historicalNextBlock, historicalPruneIssues,
  historicalReviewStaleNotice, historicalSaveExit,
  historicalStepIssueNotice,
  HISTORICAL_FULL_WIDTH_STEPS, HISTORICAL_LINE_MESSAGES, historicalTotalsView,
  historicalZoneLines, historicalZonePickerOptions, historicalZonesWithPlanPrices,
  historicalTeamField, historicalWizardRail, historicalZoneBrowser, historicalZoneLineAmount,
  historicalWizardBody, historicalWizardLocalIssues, issuesForStep, newHistoricalIntakeKey,
  nextSaveStage, saveProgressAfter, stepOfField, wizardStateFromOrder,
} from './historicalIntakeForm.js';
import * as intakeForm from './historicalIntakeForm.js';
import {
  CONTRACT_DATE_MESSAGES, HISTORICAL_DISCOUNT_MESSAGES as PLAN_DISCOUNT_MESSAGES,
  historicalServiceRpcArgs, historicalZonePoint, planHistoricalServiceOrder,
} from './historicalOrderPlan.js';
import { QUOTE_VAT_OPTIONS, quoteLineMoney, quoteLineNet, vatTotalsRows } from '../salesPlanning.js';
import { fmtMoney } from '../format.js';
import { quoteLineFromProduct } from './quoteLines.js';
import { LINE_PACK_TEXT } from './linePacks.js';
import { PACK_COLUMN_LABEL } from './linePackView.js';
import { LINE_PACK_EDIT_TEXT, quoteLinesPackView } from './linePackEdit.js';
import { historicalQuoteServiceMismatch } from './historicalOrderCopy.js';
import { OPENING_INSTALLMENT_LABEL } from './historicalOrders.js';
import { historicalSaveResultView } from './historicalReviewView.js';
import { coverageIsContinuous } from './paymentCoverage.js';
import { SERVICE_ROUNDS_UNIT } from './serviceOrders.js';

/* ชุดตัวเลขของม็อก (mockups/legacy-so-service-flow) — 196,452 + 65,484 = 261,936 ครอบ 1 ม.ค.–31 ธ.ค. 2026 */
const CONTRACT = { docKind: 'customer_po', ref: 'PO-SPW-2026-0118', startDate: '2026-01-01', endDate: '2026-12-31' };

function filledState(extra = {}) {
  return {
    ...emptyHistoricalWizard(),
    customerId: 'CUS-1', ownerId: 'USR-AE', team: 'KA',
    contract: { ...CONTRACT },
    refs: { quote: '', express: '', invoice: 'IV-2601-0412' },
    vatRate: 7,
    notes: '',
    /* ⚠️ ไม่มี `packageProductId` แล้ว (มติเจ้าของ 25/09 — ช่อง "ใช้แพ็คเกจเดียวกันทุกโซน" ถูกถอดทั้งช่องและ state)
       แถวโซนแบบใบเสนอราคา — ราคา/หน่วยมาจากทะเบียนตอนเลือกแพ็คเกจ (quoteLineFromProduct) */
    zones: [emptyHistoricalZone({
      zoneId: 'ZN-1', siteId: 'ST-1', productId: 'PRD-1', fgCode: 'FG-SNS-02-001-0012', unit: 'แพ็คเกจ',
      /* ⭐ 25/09 (รื้อขั้น ③): 204 × 1,200 = 244,800 + VAT 7% = 261,936 = งวดยกมา 196,452 + งวดที่เหลือ 65,484 —
         ยอดใบต้องเท่างวดรวมจริง เพราะงวดสุดท้ายรับ "ยอดที่เหลือ" ที่ห่วงโซ่คิดจากยอดใบ (ของเดิม 72 × 1,200 ไม่ตรงงวด) */
      /* ⭐ งวด PR-5 (mig 0409 · มติเจ้าของ 08/10 ข้อ A1–A2 · แผน IMPL_PLAN_PR5 §5 แถว G16): แถวพกเลขแพ็คของบรรทัด (`packQty`) — บังคับ
         ⇒ ชุดตั้งต้นใส่ '1' (ข้อความแบบที่ช่องเก็บ · คูณ 1 = ยอดเดิมของไฟล์นี้ทุกสตางค์) · เลขแพ็คอื่นทดสอบที่เทสต์ของงวด PR-5 ท้ายไฟล์ */
      unitPrice: 1200, packQty: '1', qty: '204', rounds: '12', packsPerRound: '2',
    })],
    hasOpening: true,
    opening: { amount: '196452', coversTo: '2026-09-30', paidOn: '2026-09-22', note: 'เก็บผ่าน Express แล้ว ม.ค.–ก.ย.' },
    openingEvidence: [],
    installments: [emptyHistoricalInstallment({
      label: 'งวด ต.ค.–ธ.ค. 2026', amount: '65484', dueDate: '2026-10-01',
      coversFrom: '2026-10-01', coversTo: '2026-12-31',
    })],
    ...extra,
  };
}

// ── ① body ที่ส่งขึ้น API ─────────────────────────────────────────────────────────

test('⭐ body ของพรีวิวกับของบันทึกต่างกันแค่ preview/intakeKey — รูปที่เหลือเหมือนกันเป๊ะ', () => {
  const state = filledState();
  const preview = historicalWizardBody(state, { preview: true, intakeKey: 'KEY-1' });
  const save = historicalWizardBody(state, { intakeKey: 'KEY-1' });
  assert.equal(preview.preview, true);
  assert.equal(save.preview, false);
  assert.deepEqual({ ...preview, preview: null }, { ...save, preview: null });
});

test('🪤 ตัวประกอบสร้างคีย์เองจากช่องที่รู้จัก — `key` ของ React และธงของฐานไม่มีทางไหลขึ้น API', () => {
  const state = filledState();
  state.zones[0].key = 'zone-99';
  state.installments[0].key = 'inst-99';
  state.installments[0].status = 'pending';       // ค่าที่ฐานเป็นคนตั้ง
  state.zones[0].frozenAt = '2026-01-01T00:00:00Z';
  const body = historicalWizardBody(state, { intakeKey: 'KEY-1' });
  const json = JSON.stringify(body);
  /* `_lineKind` (ธงล็อกหน่วยของบรรทัดสินค้า — รีวิว 23/09) · unit/unitPrice/fgCode/description มีไว้โชว์อย่างเดียว */
  for (const forbidden of ['"key"', '"status"', '"frozenAt"', '"kind"', '"seq"', '"_lineKind"', '"unitPrice"', '"unit"']) {
    assert.ok(!json.includes(forbidden), `body ต้องไม่มี ${forbidden}`);
  }
  /* ⭐ บรรทัดโซน = บรรทัดใบเสนอราคา: สินค้า · จำนวน · ส่วนลดรายการ (+ โซน · รอบ) — **ไม่ส่งราคา/ยอด/หน่วย**
     (ราคาเป็นของทะเบียน server อ่านเอง · ยอดเป็นของสูตร) · ไม่มี packs/lineAmount ของรุ่น 0374 แล้ว
     ⭐ PR-D (mig 0394): + `packsPerRound` (แพ็คต่อรอบ — คนละช่องกับจำนวน) · งวด + `billingDate` (วันวางบิล ไม่บังคับ)
     ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติเจ้าของ 23/09 "ต้องไม่ควรแตกต่างจาก form ใบเสนอราคา" + 08/10 ข้อ A1–A2 · ข้อวินิจฉัย 7 ·
        แผน IMPL_PLAN_PR5 §5 แถว G13): เดิมบรรทัดของ body มี 7 คีย์ — วันนี้ 8: + `packQty` (เลขแพ็คของบรรทัด เป็นข้อความตามที่พิมพ์ · ส่งเสมอ)
        · ไม่ได้คลายด่าน: รายการคีย์ยังปิด (คีย์ที่เก้า = แดง) และรายการต้องห้ามข้างบน (key · status · frozenAt · _lineKind · unitPrice · unit) เท่าเดิม */
  assert.deepEqual(Object.keys(body.zones[0]).sort(),
    ['discountType', 'discountValue', 'packQty', 'packsPerRound', 'productId', 'qty', 'rounds', 'zoneId']);
  assert.equal(body.zones[0].packsPerRound, '2');
  assert.equal(body.zones[0].packQty, '1', 'ข้อความตามที่ช่องเก็บ — แผนเป็นคนอ่านเป็นตัวเลข');
  assert.ok(!('amountsIncludeVat' in body), 'โหมด VAT ที่สามถูกถอด (มติ 23/09)');
  assert.deepEqual(
    Object.keys(body.installments[0]).sort(),
    ['amount', 'billingDate', 'coversFrom', 'coversTo', 'dueDate', 'label', 'note'],
  );
  assert.equal(body.installments[0].billingDate, null, 'ไม่ได้ตั้ง = null (ไม่ใช่สตริงว่าง)');
  assert.ok(!('billingDate' in body.opening), 'งวดยกมาไม่มีวันวางบิล (CHECK ของ 0389)');
});

test('⭐ "ยังไม่เคยเก็บเงิน" และ "ยังไม่เลือก" ส่ง opening = null ไม่ใช่ก้อนว่าง', () => {
  assert.equal(historicalWizardBody(filledState({ hasOpening: false }), {}).opening, null);
  assert.equal(historicalWizardBody(filledState({ hasOpening: null }), {}).opening, null);
  const on = historicalWizardBody(filledState(), {}).opening;
  assert.equal(on.amount, '196452');
  assert.equal(on.coversTo, '2026-09-30');
  assert.ok(!('coversFrom' in on), 'วันเริ่มครอบมาจากวันเริ่มสัญญาฝั่ง server เสมอ');
});

test('⭐ หลักฐานงวดยกมาส่งทั้งชุดเสมอ (ของเดิม + ที่เพิ่งอัป) — RPC แก้ใบเขียนงวดใหม่ทั้งชุด', () => {
  const stored = [{ storageBucket: 'private', storagePath: 'sales-orders/SOR-H1/payments/a.pdf', fileName: 'a.pdf' }];
  const fresh = [{ storageBucket: 'private', storagePath: 'sales-orders/SOR-H1/payments/b.pdf', fileName: 'b.pdf' }];
  const state = filledState({ openingEvidence: stored });
  assert.deepEqual(historicalWizardBody(state, {}).opening.evidence, stored);
  assert.deepEqual(
    historicalWizardBody(state, { openingEvidenceRefs: [...stored, ...fresh] }).opening.evidence,
    [...stored, ...fresh],
  );
});

test('expectedUpdatedAt / การยืนยันใบที่อาจซ้ำ ติดไปเฉพาะตอนมีค่า · ยืนยันเป็นรายใบ ไม่ใช่ธง (มติ 26/09)', () => {
  const plain = historicalWizardBody(filledState(), {});
  assert.ok(!('expectedUpdatedAt' in plain));
  assert.ok(!('acknowledgeDuplicates' in plain), 'ฟอร์มไม่ส่งธง true แล้ว — ผ่านกับรายการไหนก็ได้');
  assert.ok(!('acknowledgedDuplicateIds' in plain));
  assert.ok(!('duplicateNote' in plain));
  const full = historicalWizardBody(filledState(), {
    expectedUpdatedAt: '2026-09-22T10:00:00Z', acknowledgedDuplicateIds: ['SOR-A', ' SOR-B ', 'SOR-A', ''], duplicateNote: '  คนละอาคาร  ',
  });
  assert.equal(full.expectedUpdatedAt, '2026-09-22T10:00:00Z');
  assert.deepEqual(full.acknowledgedDuplicateIds, ['SOR-A', 'SOR-B']);
  assert.equal(full.duplicateNote, 'คนละอาคาร');
  assert.ok(!('acknowledgeDuplicates' in full));
  /* ช่องเหตุผลสังกัดขั้น ④ (ใต้สวิตช์ในการ์ดใบที่อาจซ้ำ) — 400 ของช่องนี้พากลับขั้น ④ ไม่ใช่ขั้น ① */
  assert.equal(stepOfField('duplicateNote'), 'review');
});

// ── ② โหลดใบมาแก้ (ฟอร์มแก้ = ฟอร์มสร้าง) ──────────────────────────────────────────

const ORDER = {
  id: 'SOR-Habc', origin: 'historical', status: 'rejected', orderNumber: 'SO-26090051-0',
  updatedAt: '2026-09-22T09:00:00Z', customerId: 'CUS-1', orderDate: '2026-01-01',
  notes: 'ย้ายจาก Express', historicalInvoiceRef: 'IV-2601-0412',
  rejectedByName: 'วรเชษฐ์ ทองดี', rejectedAt: '2026-09-22T08:00:00Z', rejectionReason: 'ยอดงวดยกมาไม่ตรงใบกำกับ',
  metadata: { historicalIntake: { vatRate: 7 } },
  deal: { ownerId: 'USR-AE', team: 'KA' },
  serviceContract: {
    id: 'CTR-Habc', externalDocKind: 'customer_po', externalRef: 'PO-SPW-2026-0118',
    effectiveDate: '2026-01-01', expiryDate: '2026-12-31',
  },
  /* ⭐ งวด PR-5 (mig 0409 · แผน IMPL_PLAN_PR5 §5 แถว G16): ใบย้อนหลังที่ยังแก้ได้ (ร่าง / ตีกลับ) เก็บเลขแพ็คของบรรทัดทุกบรรทัดเสมอ — ตัวเขียนของ
     0409 บังคับ และด่านรันครั้งแรกของ 0409 ไม่ยอมให้มีใบค้างที่ไม่มีเลข ⇒ ชุดตั้งต้นพก `packQty: 1` (คูณ 1 = ยอดเดิม 82,080 / 57,000 ทุกสตางค์)
     · บรรทัดที่เก็บไว้โดยไม่มีเลขแพ็ค (คอลัมน์ว่าง) ทดสอบแยกที่เทสต์ของงวด PR-5 ท้ายไฟล์ */
  lines: [
    { id: 'SOL-2', sortOrder: 1, serviceZoneId: 'ZN-2', productId: 'PRD-1', fgCode: 'FG-SNS-02-001-0012', description: 'แพ็คเกจ',
      unit: 'แพ็คเกจ', packQty: 1, qty: 48, unitPrice: 1200, discountType: 'amount', discountValue: 600, discountAmount: 600,
      serviceRounds: 12, lineTotal: 57000, metadata: {} },
    { id: 'SOL-1', sortOrder: 0, serviceZoneId: 'ZN-1', productId: 'PRD-1', fgCode: 'FG-SNS-02-001-0012', description: 'แพ็คเกจ',
      unit: 'แพ็คเกจ', packQty: 1, qty: 72, unitPrice: 1200, discountType: 'percent', discountValue: 5, discountAmount: 4320,
      serviceRounds: 12, lineTotal: 82080, metadata: {} },
  ],
  installments: [
    { id: 'SOI-2', seq: 2, kind: 'regular', label: 'งวด ต.ค.–ธ.ค. 2026', amount: 65484, dueDate: '2026-10-01', coversFrom: '2026-10-01', coversTo: '2026-12-31', note: null },
    { id: 'SOI-1', seq: 1, kind: 'opening', label: OPENING_INSTALLMENT_LABEL, amount: 196452, dueDate: null, coversFrom: '2026-01-01', coversTo: '2026-09-30', paidOn: '2026-09-22', note: 'เก็บผ่าน Express', evidence: [{ storagePath: 'sales-orders/SOR-Habc/payments/a.pdf', fileName: 'a.pdf' }] },
  ],
};

test('⭐ ใบที่โหลดมา → state ของฟอร์ม: เรียงตามลำดับบนใบ · เหตุผลที่ถูกตีกลับ · หลักฐานที่เก็บไว้', () => {
  const state = wizardStateFromOrder(ORDER);
  assert.equal(state.orderId, 'SOR-Habc');
  assert.equal(state.status, 'rejected');
  assert.equal(state.updatedAt, '2026-09-22T09:00:00Z');
  assert.deepEqual(state.rejection, { by: 'วรเชษฐ์ ทองดี', at: '2026-09-22T08:00:00Z', reason: 'ยอดงวดยกมาไม่ตรงใบกำกับ' });
  assert.equal(state.customerId, 'CUS-1');
  assert.equal(state.ownerId, 'USR-AE');
  assert.equal(state.team, 'KA');
  assert.deepEqual(state.contract, CONTRACT);
  assert.equal(state.vatRate, 7);
  assert.ok(!('amountsIncludeVat' in state), 'ไม่มีโหมด VAT ที่สามให้โหลดกลับแล้ว');
  assert.deepEqual(state.zones.map((z) => z.zoneId), ['ZN-1', 'ZN-2'], 'เรียงตาม sortOrder ของบรรทัด');
  assert.equal(state.hasOpening, true);
  assert.equal(state.opening.coversTo, '2026-09-30');
  assert.equal(state.openingEvidence.length, 1);
  assert.deepEqual(state.installments.map((r) => r.label), ['งวด ต.ค.–ธ.ค. 2026']);
});

/* ⭐ มติ 23/09: บรรทัดโซนเติมกลับ **ช่องต่อช่องแบบใบเสนอราคา** — จำนวน · หน่วย · ราคา/หน่วย · ส่วนลด · รอบ
   (ไม่มี "ยอดที่พิมพ์เอง" ให้เติมกลับแล้ว) · เติมผิดช่อง = เปิดใบมาแก้แล้วส่วนลดหาย/จำนวนเพี้ยนโดยจอดูปกติ */
test('⭐ บรรทัดโซนเติมกลับจากบรรทัดใบ: จำนวน · หน่วย · ราคา/หน่วย · ส่วนลด (ชนิด/ค่า) · รอบ', () => {
  const state = wizardStateFromOrder(ORDER);
  const pick = (z) => [z.productId, z.fgCode, z.unit, z.unitPrice, z.qty, z.discountType, z.discountValue, z.rounds];
  assert.deepEqual(pick(state.zones[0]), ['PRD-1', 'FG-SNS-02-001-0012', 'แพ็คเกจ', 1200, 72, 'percent', 5, '12']);
  assert.deepEqual(pick(state.zones[1]), ['PRD-1', 'FG-SNS-02-001-0012', 'แพ็คเกจ', 1200, 48, 'amount', 600, '12']);
  for (const zone of state.zones) {
    assert.ok(!('packs' in zone) && !('lineAmount' in zone), 'ช่องของรุ่น 0374 ไม่มีแล้ว');
  }
  // บรรทัดรุ่น 0374 (ไม่มีส่วนลด · metadata.grossAmount) โหลดเป็นไม่ลด — grossAmount ไม่ถูกอ่าน
  const old = wizardStateFromOrder({ ...ORDER, lines: [{ serviceZoneId: 'ZN-1', productId: 'PRD-1', qty: 12, unitPrice: 3500,
    discountType: null, discountValue: 0, lineTotal: 42000, metadata: { grossAmount: 99999 } }] });
  assert.deepEqual([old.zones[0].qty, old.zones[0].unitPrice, old.zones[0].discountType, old.zones[0].discountValue], [12, 3500, null, 0]);
});

/* 🪤 ใบที่คีย์ในโหมด "ราคารวม VAT แล้ว — ถอด VAT" ของรุ่นก่อน: โหมดนั้นถูกถอด และตัวเลือกที่เหลือไม่มีตัวไหน
   แปลว่าเงินก้อนเดียวกัน ⇒ โหลดมาเป็น "ยังไม่เลือก" ให้ผู้คีย์เลือกใหม่เอง (ไม่เดาเป็น 7 ซึ่งบวก VAT ซ้ำ) */
test('🪤 intake รุ่นก่อนแบบรวม VAT แล้ว → vatRate null (เลือกใหม่) · แบบอื่นโหลดตามอัตราเดิม', () => {
  const at = (intake) => wizardStateFromOrder({ ...ORDER, metadata: { historicalIntake: intake } }).vatRate;
  assert.equal(at({ amountsIncludeVat: true, vatRate: 7 }), null);
  assert.equal(at({ amountsIncludeVat: false, vatRate: 7 }), 7, '"ไม่รวม VAT +7%" = "+ VAT 7% ท้ายใบ" เงินก้อนเดียวกัน');
  assert.equal(at({ amountsIncludeVat: false, vatRate: 0 }), 0, '"ไม่มี VAT" = "รวม VAT แล้ว" เงินก้อนเดียวกัน');
  assert.equal(at({ vatRate: 7 }), 7);
  assert.equal(at({ vatRate: 0 }), 0);
  assert.equal(at({ vatRate: 5 }), null);
  assert.equal(at(undefined), null);
});

test('⭐ โหลดมาแล้วประกอบ body กลับได้ค่าชุดเดิม (สร้าง = แก้ ฟอร์มเดียวกันจริง)', () => {
  /* ยอดใบของใบจริงที่เปิดมาแก้ = ยอดที่งวดรวมกันได้เสมอ (ตัวตรวจงวดของ 0374) · บรรทัดของ fixture นี้ไม่ได้ตั้งให้ตรงยอดงวด
     ⇒ ส่งยอดใบของใบนี้ (261,936) แบบที่ฟอร์มส่งจากแผน — งวดสุดท้ายเป็นงวดที่ห่วงโซ่คิดยอดให้ */
  const body = historicalWizardBody(wizardStateFromOrder(ORDER), { expectedUpdatedAt: ORDER.updatedAt, totalAmount: 261936 });
  assert.deepEqual(body.contract, { docKind: 'customer_po', ref: 'PO-SPW-2026-0118', startDate: '2026-01-01', endDate: '2026-12-31' });
  assert.deepEqual(body.zones.map((z) => [z.qty, z.discountType, z.discountValue, z.rounds]),
    [['72', 'percent', '5', '12'], ['48', 'amount', '600', '12']]);
  assert.equal(body.opening.amount, '196452');
  assert.equal(body.opening.evidence.length, 1);
  assert.equal(body.installments[0].amount, '65484.00', 'งวดสุดท้ายรับยอดที่เหลือจากห่วงโซ่ (261,936 − 196,452)');
  assert.equal(body.vatRate, 7);
});

test('ใบร่างที่ยังไม่มีงวดเลย: hasOpening = null (ยังไม่ตัดสินใจ) ไม่ใช่ false', () => {
  const state = wizardStateFromOrder({ ...ORDER, status: 'draft', installments: [], rejectedAt: null });
  assert.equal(state.hasOpening, null);
  assert.equal(state.rejection, null, 'ร่างที่ไม่เคยถูกตีกลับ = ไม่มีป้ายตีกลับ');
});

test('⭐ ร่างที่พก rejectedAt = ใบที่ถูกตีกลับแล้วบันทึกแก้ (RPC พลิกเป็นร่าง) — เหตุผลยังอยู่บนฟอร์มจนกว่าจะส่งใหม่ (รีวิวขั้น ④ 25/09)', () => {
  const draft = wizardStateFromOrder({ ...ORDER, status: 'draft' });
  assert.deepEqual(draft.rejection, wizardStateFromOrder({ ...ORDER, status: 'rejected' }).rejection);
  assert.ok(draft.rejection?.reason);
  assert.equal(wizardStateFromOrder({ ...ORDER, status: 'pending_approval' }).rejection, null, 'ส่งใหม่แล้ว = ป้ายหาย');
  /* ป้ายสถานะบนหัวขั้น ① ④ เดินตามป้ายตีกลับ — ไม่ขึ้น "ฉบับร่าง" คู่กับ "ตีกลับให้แก้ไข" */
  assert.equal(historicalDocStatusLabel({ ...draft, orderId: 'SOR-H1' }), 'ถูกตีกลับ — แก้แล้วส่งใหม่');
  assert.equal(historicalDocStatusLabel({ orderId: 'SOR-H1', status: 'draft', rejection: null }), 'ฉบับร่าง — ยังไม่ส่งอนุมัติ');
});

test('⭐ รางขั้น ④: ปุ่มติดด่าน (ข้อค้าง/ใบซ้ำยังไม่ยืนยัน) = จุดเหลือง ไม่ใช่ "ครบ" · ข้อค้างบอกขั้นและจำนวน (รีวิวขั้น ④ 25/09)', () => {
  const plan = { zeroValue: false };
  const at = (options) => historicalWizardRail(emptyHistoricalWizard(), { step: 'review', plan, ...options }).find((r) => r.key === 'review');
  assert.deepEqual([at({}).summary, at({}).tone], ['ตรวจแล้ว — พร้อมส่ง', 'full']);
  assert.deepEqual([at({ duplicatesPending: true }).summary, at({ duplicatesPending: true }).tone], ['ตรวจแล้ว — ต้องยืนยันใบที่อาจซ้ำ', 'some']);
  const local = at({ localIssues: [{ field: 'contract.file', message: 'x' }] });
  assert.deepEqual([local.summary, local.tone], ['ตรวจแล้ว — ขั้น ① ต้องแก้ 1 ข้อ', 'some']);
});

// ── ช่อง → ขั้น ────────────────────────────────────────────────────────────────

test('ช่องของแผนและของฟอร์มถูกจัดเข้าขั้นที่ผู้คีย์เห็นช่องนั้นจริง', () => {
  assert.equal(stepOfField('customerId'), 'contract');
  assert.equal(stepOfField('contract.startDate'), 'contract');
  assert.equal(stepOfField('contract.file'), 'contract');
  assert.equal(stepOfField('refs.invoice'), 'contract');
  /* ⭐ มติเจ้าของ 25/09: VAT + ส่วนลดท้ายใบอยู่ในกล่องสรุปท้ายตารางรายการ (ขั้น ②) แบบใบเสนอราคา
     🔴 จัดผิดขั้น = "ถัดไป"/ปุ่มบันทึกพากลับไปขั้น ① ที่ไม่มีช่อง VAT แล้ว (ทางตันแบบรีวิว S8) */
  assert.equal(stepOfField('vatRate'), 'zones');
  assert.equal(stepOfField('discount'), 'zones');
  assert.equal(stepOfField('zones'), 'zones');
  assert.equal(stepOfField('zones.2'), 'zones');
  assert.equal(stepOfField('zones.2.qty'), 'zones', 'error รายช่องของบรรทัด (มติ 25/09) ยังตกขั้น ②');
  assert.equal(stepOfField('opening.coversTo'), 'money');
  assert.equal(stepOfField('opening.evidence'), 'money');
  assert.equal(stepOfField('installments.0'), 'money');
  assert.equal(stepOfField('อะไรก็ไม่รู้'), 'contract', 'ของที่ไม่รู้จักตกที่ขั้นแรกเสมอ');
  assert.deepEqual(HISTORICAL_WIZARD_STEP_ORDER, ['contract', 'zones', 'money', 'review']);
  assert.equal(HISTORICAL_WIZARD_STEPS.length, 4);
});

test('firstStepWithIssues ตอบขั้นแรกตามลำดับของฟอร์ม ไม่ใช่ตามลำดับที่ error เข้ามา', () => {
  const issues = [{ field: 'installments.0' }, { field: 'zones.1' }, { field: 'customerId' }];
  assert.equal(firstStepWithIssues(issues), 'contract');
  assert.equal(firstStepWithIssues([{ field: 'installments.0' }, { field: 'zones.1' }]), 'zones');
  assert.equal(firstStepWithIssues([]), null);
  assert.equal(issuesForStep(issues, 'money').length, 1);
});

// ── ของที่ server มองไม่เห็นตอนพรีวิว ────────────────────────────────────────────

test('⭐ ไฟล์สองชุดถูกถามบนฟอร์ม — พรีวิวไม่เห็น แต่ขั้นส่งอนุมัติตีกลับทั้งคู่', () => {
  const state = filledState();
  const issues = historicalWizardLocalIssues(state, { role: 'ac', userId: 'USR-AC' });
  assert.ok(issues.some((i) => i.field === 'contract.file'));
  assert.ok(issues.some((i) => i.field === 'opening.evidence'));
  const ok = historicalWizardLocalIssues(state, {
    role: 'ac', userId: 'USR-AC', contractFileCount: 1, evidenceFileCount: 1,
  });
  assert.deepEqual(ok, []);
});

test('⭐ AE / Senior AE คีย์ได้เฉพาะของตัวเอง (ownerLockedToSelf) — AC/AE Sup ไม่ติดข้อนี้', () => {
  const base = { contractFileCount: 1, evidenceFileCount: 1 };
  const state = filledState();
  for (const role of ['ae', 'senior_ae']) {
    const issues = historicalWizardLocalIssues(state, { ...base, role, userId: 'USR-OTHER' });
    assert.ok(issues.some((i) => i.field === 'ownerId'), role);
    assert.deepEqual(historicalWizardLocalIssues(state, { ...base, role, userId: 'USR-AE' }), []);
  }
  for (const role of ['ac', 'ae_supervisor', 'admin']) {
    assert.deepEqual(historicalWizardLocalIssues(state, { ...base, role, userId: 'USR-OTHER' }), [], role);
  }
});

test('⭐ ช่องทีมถูกถามเฉพาะตอน **มีตัวเลือกจริง ≥ 2** · ผู้คีย์ที่ขอบเขตไม่ใช่ทั้งบริษัทเลือกได้แค่ทีมร่วม', () => {
  const base = { role: 'ac', userId: 'USR-AC', contractFileCount: 1, evidenceFileCount: 1 };
  // ทีมเดียว = ไม่มีคำถาม
  assert.deepEqual(historicalWizardLocalIssues(filledState({ team: '' }), { ...base, ownerTeams: ['KA'] }), []);
  // สองทีมแต่ยังไม่เลือก = ถาม (บนจอมีสองชิปให้กด)
  const ask = historicalWizardLocalIssues(filledState({ team: '' }), { ...base, ownerTeams: ['KA', 'SV'] });
  assert.ok(ask.some((i) => i.field === 'team'));
  // เลือกทีมที่ผู้คีย์ไม่ได้ดูแล ทั้งที่มีทีมร่วมให้เลือกสองทีม = ยังไม่ผ่าน
  const outside = historicalWizardLocalIssues(filledState({ team: 'OD' }), {
    ...base, ownerTeams: ['KA', 'SV', 'OD'], sharedTeams: ['KA', 'SV'],
  });
  assert.ok(outside.some((i) => i.field === 'team'));
  assert.deepEqual(
    historicalWizardLocalIssues(filledState({ team: 'KA' }), { ...base, ownerTeams: ['KA', 'SV'], sharedTeams: ['KA'] }),
    [],
  );
});

/* 🪤 ทางตันที่รีวิว S8 จับได้: AC ดูแลทีมเดียว แต่ AE อยู่สองทีม ⇒ `TeamPickerField` คืน null
   (ตัวเลือกเหลือ 1) แต่คำถามเดิมนับจากจำนวนทีมของ AE ⇒ ติด {field:'team'} ถาวรโดยไม่มีช่องให้ตอบ
   ⇒ ตัวตัดสินตัวเดียวต้องตอบทั้ง "ถามไหม" และ "ช่องเป็นทรงไหน" */
test('⭐ AE หลายทีมแต่ผู้คีย์ดูแลร่วมทีมเดียว = ไม่ถาม แต่ต้องได้ทีมล็อกคืนมา (ล็อกดีกว่าซ่อน)', () => {
  const base = { role: 'ac', userId: 'USR-AC', contractFileCount: 1, evidenceFileCount: 1 };
  const narrowed = { ...base, ownerTeams: ['KA', 'SV'], sharedTeams: ['KA'] };
  assert.deepEqual(historicalWizardLocalIssues(filledState({ team: '' }), narrowed), []);
  assert.deepEqual(historicalWizardLocalIssues(filledState({ team: 'KA' }), narrowed), []);

  const field = historicalTeamField({ ownerTeams: ['KA', 'SV'], sharedTeams: ['KA'] });
  assert.deepEqual(field.options, ['KA']);
  assert.equal(field.ask, false);
  assert.equal(field.lockedTeam, 'KA', 'ต้องส่งทีมขึ้นไปเอง ไม่งั้น server ถอยไปทีมหลักของ AE');

  // ตัวเลือกจริงสองทีม = ถาม และไม่มีอะไรให้ล็อก (ช่องบนจอเป็นชิปให้เลือก)
  const open = historicalTeamField({ ownerTeams: ['KA', 'SV'], sharedTeams: [] });
  assert.deepEqual(open.options, ['KA', 'SV']);
  assert.equal(open.ask, true);
  assert.equal(open.lockedTeam, null);

  // AE อยู่ทีมเดียว = ไม่มีคำถามและไม่ต้องล็อกอะไร (server ใช้ทีมหลักของ AE ตามเดิม)
  assert.deepEqual(historicalTeamField({ ownerTeams: ['KA'] }), { options: ['KA'], ask: false, lockedTeam: null });

  /* โหมดแก้ใบ: ดีลผูกไปแล้วและ RPC แก้ใบไม่อ่านทีมเลย ⇒ ไม่ถาม ไม่ล็อกทับทีมของดีลเดิม */
  const editing = historicalTeamField({ ownerTeams: ['KA', 'SV'], sharedTeams: ['KA'], locked: true });
  assert.equal(editing.ask, false);
  assert.equal(editing.lockedTeam, null);
  assert.deepEqual(historicalWizardLocalIssues(filledState({ orderId: 'SOR-H1', team: 'SV' }), {
    ...base, ownerTeams: ['KA', 'SV', 'OD'], sharedTeams: ['KA', 'OD'],
  }), []);
});

test('VAT: ไม่เลือก = ติด (ข้อความบอกสองตัวเลือกของใบเสนอราคา) · เลือก 0 หรือ 7 = ผ่าน ไม่มีคำถามโหมดที่สาม', () => {
  const base = { role: 'ac', userId: 'USR-AC', contractFileCount: 1, evidenceFileCount: 1 };
  const none = historicalWizardLocalIssues(filledState({ vatRate: null }), base);
  const vat = none.find((i) => i.field === 'vatRate');
  assert.ok(vat);
  for (const option of QUOTE_VAT_OPTIONS) assert.ok(vat.message.includes(option.label), option.label);
  assert.ok(!none.some((i) => i.field === 'amountsIncludeVat'));
  assert.deepEqual(historicalWizardLocalIssues(filledState({ vatRate: 0 }), base), []);
  assert.deepEqual(historicalWizardLocalIssues(filledState({ vatRate: 7 }), base), []);
  /* 🪤 state ที่ยังพกโหมดรวม VAT ของรุ่นก่อน (ไทล์เก่า) — body ไม่ส่งมันแล้ว ⇒ ถ้าไม่ติดด่านจะกลายเป็น +7% เงียบ ๆ */
  const legacy = historicalWizardLocalIssues(filledState({ vatRate: 7, amountsIncludeVat: true }), base);
  assert.deepEqual(legacy.map((i) => i.field), ['vatRate']);
  assert.match(legacy[0].message, /เลิกใช้แล้ว/);
  assert.ok(!('amountsIncludeVat' in historicalWizardBody(filledState({ amountsIncludeVat: true }), {})));
  assert.deepEqual(historicalWizardLocalIssues(filledState({ vatRate: 7, amountsIncludeVat: false }), base), []);
});

/* 🐞 UAT 23/09: ช่องวันสองช่องถูกล้อมด้วย min/max ⇒ `DateInput` กลืนค่าที่พิมพ์แล้วเด้งกลับเงียบ ๆ
   ⇒ ฟอร์มรับค่าเข้ามาแล้วโชว์กฎแทน · ข้อความต้องเป็นก้อนเดียวกับที่แผนตีกลับ (ไม่งั้นมีกฎสองชุด) */
test('⭐ กฎของสองช่องวันสัญญาโชว์ที่ฟอร์มด้วยข้อความก้อนเดียวกับแผนฝั่ง server', () => {
  const at = (contract) => historicalContractDateIssues({ contract }, { todayIso: '2026-09-23' });
  /* `live: true` = ข้อของค่าที่เพิ่งพิมพ์ — ขึ้นใต้ช่องทันทีแม้ยังไม่กดไปต่อ (historicalVisibleIssues) */
  assert.deepEqual(at({ startDate: '2026-09-24', endDate: '2026-12-31' }), [
    { field: 'contract.startDate', message: CONTRACT_DATE_MESSAGES.startAfterToday, live: true },
  ]);
  assert.deepEqual(at({ startDate: '2026-01-01', endDate: '2025-12-31' }), [
    { field: 'contract.endDate', message: CONTRACT_DATE_MESSAGES.endBeforeStart, live: true },
  ], 'ก่อนวันเริ่ม ชนะ "สิ้นสุดไปแล้ว" — ลำดับเดียวกับ else-if ของแผน');
  assert.deepEqual(at({ startDate: '2026-01-01', endDate: '2026-09-22' }), [
    { field: 'contract.endDate', message: CONTRACT_DATE_MESSAGES.endBeforeToday, live: true },
  ]);
  assert.deepEqual(at({ startDate: '2026-01-01', endDate: '2026-12-31' }), [], 'ช่วงปกติไม่มีอะไรขึ้น');
  assert.deepEqual(at({ startDate: '2026-09-23', endDate: '2026-09-23' }), [], 'วันนี้พอดี = ผ่าน');
  assert.deepEqual(at({ startDate: '', endDate: '' }), [],
    'ยังไม่กรอก = ไม่ใช่กฎของค่าที่พิมพ์ (ข้อ "ต้องระบุ" อยู่ที่ historicalWizardLocalIssues และไม่ live)');
  assert.deepEqual(
    historicalContractDateIssues({ contract: { startDate: '2026-09-24', endDate: '2026-12-31' } }, {}),
    [], 'ไม่รู้วันนี้ = ไม่ตัดสินข้อที่อิงวันนี้',
  );
});

/* ⭐ ต้องไหลไปถึง local issues ด้วย ไม่งั้นปุ่ม "ถัดไป" ปล่อยผ่านแล้วไปตายที่ server
   (และด่านปุ่มบันทึกจะไม่รู้ว่าขั้น ① ยังไม่ผ่าน) */
test('⭐ วันสัญญาที่ผิดกฎติดที่ขั้น ① ของฟอร์มเอง — ไม่ต้องรอ server ตีกลับ', () => {
  const base = { role: 'ac', userId: 'USR-AC', contractFileCount: 1, evidenceFileCount: 1 };
  const future = filledState({ contract: { ...CONTRACT, startDate: '2026-09-24' } });
  const issues = historicalWizardLocalIssues(future, { ...base, todayIso: '2026-09-23' });
  assert.deepEqual(issues.map((i) => i.field), ['contract.startDate']);
  assert.equal(issuesForStep(issues, 'contract').length, 1, 'ต้องตกที่ขั้นที่มีช่องให้แก้');
  assert.deepEqual(historicalWizardLocalIssues(future, base), [], 'ไม่ส่งนาฬิกามา = เงียบไว้ ไม่เดา');
  assert.deepEqual(historicalWizardLocalIssues(filledState(), { ...base, todayIso: '2026-09-23' }), []);
});

test('ยังไม่ตอบว่าเคยเก็บเงินไหม = ติดที่ขั้นงวด (ไม่มีค่าตั้งต้นให้การตัดสินใจ)', () => {
  const issues = historicalWizardLocalIssues(filledState({ hasOpening: null }), {
    role: 'ac', userId: 'USR-AC', contractFileCount: 1,
  });
  assert.ok(issues.some((i) => i.field === 'opening'));
  assert.equal(issuesForStep(issues, 'money').length, 1);
});

/* 🪤 ทางตันที่รีวิว S8 จับได้: ใบยอด 0 บาทไม่มีงวดเลย ⇒ ขั้น ③ ซ่อนแผ่นเลือก "เคยเก็บเงินหรือยัง"
   ตารางงวด และช่องหลักฐานทั้งชุด · ถ้าคำถามยังอยู่ = ด่านใบซ้ำค้างที่ missing>0 ตลอดกาล
   และปุ่มบันทึกเด้งกลับขั้น ③ ที่ไม่มีอะไรให้กด — ใบ ฿0 บันทึกไม่ได้เลยสักใบ */
test('⭐ ใบยอด 0 บาท: เลิกถามงวดยกมา/หลักฐาน เพราะขั้น ③ ไม่มีช่องให้ตอบ', () => {
  const base = { role: 'ac', userId: 'USR-AC', contractFileCount: 1 };
  const unanswered = filledState({ hasOpening: null, installments: [] });
  assert.ok(historicalWizardLocalIssues(unanswered, base).some((i) => i.field === 'opening'));
  assert.deepEqual(historicalWizardLocalIssues(unanswered, { ...base, zeroValue: true }), []);

  /* เคยตอบว่าเก็บแล้วไว้ก่อนยอดจะกลายเป็น 0 — หลักฐานก็ต้องไม่ถูกถามที่นี่
     (ของจริงแผนตีกลับ "ใบยอด 0 บาทไม่มีงวด" ที่ช่อง installments ซึ่งมีที่ให้โชว์บนขั้น ③) */
  const answered = filledState({ hasOpening: true });
  assert.ok(historicalWizardLocalIssues(answered, base).some((i) => i.field === 'opening.evidence'));
  assert.deepEqual(historicalWizardLocalIssues(answered, { ...base, zeroValue: true }), []);

  /* ธง ฿0 ต้องไม่กลืนข้ออื่นที่ยังมีช่องให้แก้อยู่บนขั้น ① */
  const noFile = historicalWizardLocalIssues(unanswered, { ...base, contractFileCount: 0, zeroValue: true });
  assert.deepEqual(noFile.map((i) => i.field), ['contract.file']);
});

// ── ตัวช่วยของขั้น ② ③ ──────────────────────────────────────────────────────────

test('จำนวนเดือนของสัญญา: 1 ม.ค.–31 ธ.ค. = 12 เดือน · ช่วงที่อ่านไม่ออก = null', () => {
  assert.equal(contractMonths('2026-01-01', '2026-12-31'), 12);
  assert.equal(contractMonths('2026-01-01', '2026-03-31'), 3);
  assert.equal(contractMonths('2026-01-15', '2026-02-14'), 1);
  assert.equal(contractMonths('2026-12-31', '2026-01-01'), null);
  assert.equal(contractMonths('', '2026-12-31'), null);
});

/* 🐞 UAT 23/09 (เรื่องเงิน): ตัวเดิม **ปัดเดือนลง** ทั้งที่คอมเมนต์เขียนว่าคืน null
   ⇒ 1 ม.ค.–30 ธ.ค. (ขาดวันเดียว) ตอบ 11 แล้วปุ่มลัดเสนอยอด 11/12 ของของจริง
   ⇒ กติกาเดียว: ลงตัวเป็นเดือนเท่านั้นถึงจะตอบเป็นตัวเลข */
test('🪤 ช่วงที่ไม่ลงตัวเป็นเดือน = null เสมอ — ห้ามปัดลง (ยอดที่เสนอจะขาดไปทั้งเดือน)', () => {
  assert.equal(contractMonths('2026-01-01', '2026-03-15'), null, 'เดิมตอบ 2');
  assert.equal(contractMonths('2026-01-01', '2026-12-30'), null, 'เดิมตอบ 11 — ขาดวันเดียวแต่ยอดขาดทั้งเดือน');
  assert.equal(contractMonths('2026-01-01', '2026-12-31'), 12, 'ลงตัวพอดี = ตอบตามเดิม');
  assert.equal(contractMonths('2026-01-15', '2026-02-14'), 1);
  /* วันสิ้นเดือนที่เดือนถัดไปไม่มี (31 ม.ค. + 1 เดือน) — JS ล้นไปเป็น 3 มี.ค. เอง
     ⇒ ไม่ดัก = ระบบจะบอกว่า 31 ม.ค.–2 มี.ค. คือ "1 เดือน" · ถามผู้คีย์ดีกว่าเดาเรื่องเงิน */
  assert.equal(contractMonths('2026-01-31', '2026-02-28'), null);
  assert.equal(contractMonths('2026-01-31', '2026-03-02'), null, 'ห้ามให้เดือนที่ล้นนับเป็นเดือนเต็ม');
  assert.equal(contractMonths('2026-01-31', '2026-03-30'), 2, 'ขอบเดือนที่มีอยู่จริงยังนับได้');
  assert.equal(contractMonths('2026-12-31', '2026-01-01'), null, 'กลับหัวกลับหาง');
  assert.equal(contractMonths('', '2026-12-31'), null);
  assert.equal(contractMonths('2026-01-01', ''), null);
  assert.equal(contractMonths(null, null), null);
});

test('⭐ contractSpan แยก "ยังกรอกไม่ครบ" ออกจาก "กรอกครบแล้วแต่ไม่ลงตัวเป็นเดือน" · ช่วงไม่ลงตัวกระทบแค่การแบ่งงวด (มติ 23/09)', () => {
  assert.equal(CONTRACT_PARTIAL_NOTE, 'ช่วงสัญญาไม่ลงตัวเป็นเดือน — แบ่งงวดชำระเอง (ขั้น ③)');
  assert.doesNotMatch(CONTRACT_PARTIAL_NOTE, /ยอดต่อโซน/, 'ยอดของโซนไม่ได้คิดจากเดือนอีกแล้ว');
  assert.deepEqual(contractSpan('2026-01-01', '2026-12-31'), { months: 12, dated: true, partial: false, anniversary: false, monthsText: '12 เดือน', note: null });
  assert.deepEqual(contractSpan('2026-01-01', '2026-12-30'), {
    months: null, dated: true, partial: true, anniversary: false, monthsText: null, note: CONTRACT_PARTIAL_NOTE,
  });
  assert.deepEqual(contractSpan('2026-01-01', ''), { months: null, dated: false, partial: false, anniversary: false, monthsText: null, note: null });
  assert.deepEqual(contractSpan('2026-12-31', '2026-01-01'), { months: null, dated: false, partial: false, anniversary: false, monthsText: null, note: null });
});

/* 🐞 มติเจ้าของ 23/09: ปุ่มลัด "ราคาแพ็คเกจ × แพ็ค × เดือน" คูณเดือนซ้ำบนจำนวนที่นับเดือนไปแล้ว
   (1 ชุด × 12 เดือน = จำนวน 12 แล้วปุ่มเสนอ 3,500 × 12 × 12 = 504,000) ⇒ ถอดทั้งตัวเสนอยอดและตัวบอกเหตุ */
test('🚫 ไม่มีตัวเสนอยอดโซนจากเดือนอีกแล้ว', () => {
  assert.equal(intakeForm.zoneAmountSuggestion, undefined);
  assert.equal(intakeForm.zoneAmountSuggestionNote, undefined);
});

// ── ช่องต้นน้ำเปลี่ยน = ล้างปลายน้ำให้ครบ และถามก่อน ────────────────────────────────

/* 🐞 UAT 23/09 (ข้อมูลหาย): สลับลูกค้าล้างแค่ `zones` + `packageProductId` แล้ว **ทิ้งงวดไว้**
   ทั้งที่ยอดของงวดคิดมาจากโซนที่เพิ่งลบ ⇒ ขั้น ③ ค้างยอดของบรรทัดที่ไม่มีอยู่แล้ว
   และผู้คีย์ไปโผล่ที่ "ยอดงวดรวมไม่เท่ายอดใบ" โดยไม่มีใครบอกว่าทำไม
   ⭐ มติเจ้าของ 25/09: `packageProductId` ถูกถอดจาก state ทั้งตัว ⇒ ชุดที่ล้างเหลือ "รายการ (พร้อมโซนที่ผูก)" + งวด */
test('⭐ เปลี่ยนลูกค้า = ล้างรายการทุกบรรทัด (พร้อมโซนที่ผูก) **และงวดทั้งชุด** เป็นก้อนเดียว', () => {
  const reset = historicalDownstreamReset(filledState(), 'customer');
  assert.equal(reset.ask, true, 'มีของจะหาย = ต้องถามก่อน');
  assert.deepEqual(reset.patch.zones, []);
  assert.ok(!('packageProductId' in reset.patch), 'ช่องที่ถอดแล้วห้ามถูก patch กลับเข้า state (คีย์ผี)');
  assert.deepEqual(reset.patch.installments, [], 'งวดที่เหลือต้องหายไปด้วย');
  assert.equal(reset.patch.hasOpening, null, 'คำถามงวดยกมากลับไปเป็น "ยังไม่ตัดสินใจ" ไม่ใช่ false');
  assert.deepEqual(reset.patch.opening, emptyHistoricalWizard().opening);
  assert.ok(!('openingEvidence' in reset.patch), 'หลักฐานที่อยู่บนเซิร์ฟเวอร์แล้วห้ามล้างจากฟอร์ม (ไฟล์กำพร้า)');

  /* คำถามต้องพูดถึงของที่จะหายครบทุกกอง — ไม่งั้นโมดัลบอกครึ่งเดียวแล้วของหายเกินที่บอก */
  for (const piece of ['รายการ 1 บรรทัด', 'โซนที่ผูก', OPENING_INSTALLMENT_LABEL, '1 งวด']) {
    assert.ok(reset.description.includes(piece), `คำถามต้องบอกว่า "${piece}" จะหาย · ได้ "${reset.description}"`);
  }
  assert.deepEqual(reset.clears.length, 3);
  assert.doesNotMatch(reset.description, /ทุกโซน/, 'ไม่มีช่อง "แพ็คเกจที่ใช้กับทุกโซน" ให้พูดถึงแล้ว');
});

test('⭐ ฟอร์มเปล่า = ไม่ต้องถาม แต่ยังล้างให้ครบเหมือนกัน (ผู้เรียกใช้ patch ก้อนเดียวเสมอ)', () => {
  const clean = historicalDownstreamReset(emptyHistoricalWizard(), 'customer');
  assert.equal(clean.ask, false);
  assert.deepEqual(clean.clears, []);
  assert.deepEqual(clean.patch.zones, []);
  assert.deepEqual(clean.patch.installments, []);
  const onlyZones = historicalDownstreamReset(filledState({ hasOpening: null, installments: [] }), 'customer');
  assert.equal(onlyZones.ask, true);
  assert.deepEqual(onlyZones.clears, ['รายการ 1 บรรทัด (พร้อมโซนที่ผูก)']);
  /* ⭐ บรรทัดใหม่ที่ยังไม่เลือกโซน (ปุ่ม "เพิ่มรายการ") ก็นับ — จำนวน/ส่วนลดที่พิมพ์ไว้หายเหมือนกัน */
  const blankLines = historicalDownstreamReset(
    filledState({ hasOpening: null, installments: [], zones: [emptyHistoricalZone(), emptyHistoricalZone({ qty: '3' })] }),
    'customer',
  );
  assert.equal(blankLines.ask, true);
  assert.deepEqual(blankLines.clears, ['รายการ 2 บรรทัด (พร้อมโซนที่ผูก)']);
});

/* VAT เปลี่ยน = ยอดใบเปลี่ยน ⇒ งวดไม่ตรงยอดอีก · แต่ **รายการไม่หาย** (บรรทัดเป็นของที่ผู้คีย์พิมพ์เอง)
   ⭐ มติ 25/09: ช่อง VAT ย้ายลงกล่องสรุปของขั้น ② (WizardZonesStep.changeVat) — ตัวตัดสินตัวเดิม ถามแบบเดิม */
test('⭐ เปลี่ยน VAT = ล้างเฉพาะงวด · รายการ และส่วนลดท้ายใบยังอยู่', () => {
  const reset = historicalDownstreamReset(filledState({ discountType: 'percent', discountValue: '5' }), 'vat');
  assert.equal(reset.ask, true);
  assert.ok(!('zones' in reset.patch), 'รายการต้องไม่ถูกแตะ');
  assert.ok(!('discountType' in reset.patch) && !('discountValue' in reset.patch),
    'ส่วนลดท้ายใบอยู่กล่องเดียวกับ VAT แต่เป็นการตัดสินใจคนละข้อ — ห้ามล้างพ่วง');
  assert.match(reset.detail, /รายการทุกบรรทัดยังอยู่ครบ/);
  assert.deepEqual(reset.patch.installments, []);
  assert.equal(reset.patch.hasOpening, null);
  assert.match(reset.description, /ยอดใบคิดใหม่/);
  assert.equal(historicalDownstreamReset(filledState({ hasOpening: null, installments: [] }), 'vat').ask, false,
    'ยังไม่มีงวด = ไม่มีอะไรจะหาย ⇒ ไม่ต้องถาม');
});

/* วันสัญญาพิมพ์ทีละตัว ⇒ ถามไม่ได้ · แต่ต้องบอกว่าจะเกิดอะไรกับงวดที่คีย์ไว้ */
test('⭐ แก้วันสัญญา: ไม่ล้างงวดให้เอง แต่ต้องมีคำเตือนว่าต้องกลับไปตรวจขั้น ③', () => {
  assert.equal(historicalCoverageWarning(emptyHistoricalWizard()), null, 'ยังไม่มีงวด = ไม่มีอะไรต้องเตือน');
  assert.equal(historicalCoverageWarning(filledState({ hasOpening: false, installments: [] })), null);
  const warn = historicalCoverageWarning(filledState());
  assert.match(warn, new RegExp(OPENING_INSTALLMENT_LABEL));
  assert.match(warn, /1 งวด/);
  assert.match(warn, /ขั้น ③/);
  assert.ok(!/ล้าง(?!ให้เอง)/.test(warn.replace('ไม่ถูกล้าง', '')), 'ต้องไม่สัญญาว่าจะล้างให้');
  /* ⭐ 25/09 ห่วงโซ่: งวดแรก/งวดสุดท้ายขยับตามสัญญาเอง — คำเตือนต้องไม่บอกให้ผู้คีย์ไล่แก้ช่วงเองทั้งตาราง */
  assert.match(warn, /งวดแรกเริ่มและงวดสุดท้ายจบตามสัญญาให้เอง/);
  assert.doesNotMatch(warn, /ต้องเต็มสัญญาพอดี/);
  assert.equal(historicalCoverageWarning(filledState({ openingFull: true })), null, 'จ่ายครบทั้งใบครอบตามสัญญาเอง — ไม่มีอะไรต้องเตือน');
});

// ── ทะเบียนไซต์/โซนของขั้น ② (ของจริง 26 ไซต์ 43 โซน) ────────────────────────────────
// ⭐ มติเจ้าของ 25/09: การ์ดไซต์ + ติ๊กโซน + ช่องค้นบนขั้น ถูกถอด ⇒ `historicalZoneBrowser` เหลือสองงาน:
//    ตัวกางทะเบียนของหน้าต่าง "เพิ่มหลายโซน" (ค้น → ติ๊ก) และตัวตัดสินกองกำพร้า/อ่านไม่ได้ของขั้น ② (R10 · N1)

const site = (id, code, name) => ({ id, code, name });
const zone = (id, code, name, extra = {}) => ({ id, code, name, ...extra });
const BROWSE = {
  sites: [
    site('ST-1', 'ST-1002', 'สยามพารากอน'),
    site('ST-2', 'ST-1044', 'สยามดิสคัฟเวอรี่'),
    site('ST-3', 'ST-2050', 'เซ็นทรัล ลาดพร้าว'),
    site('ST-4', 'ST-2051', 'เซ็นทรัล พระราม 9'),
    site('ST-5', 'ST-2052', 'ท็อปส์ สุขุมวิท'),
  ],
  zonesBySite: {
    'ST-1': [zone('Z-1', 'Z-1002-01', 'ชั้น G ล็อบบี้'), zone('Z-2', 'Z-1002-02', 'ชั้น M ทางเชื่อม BTS')],
    'ST-2': [zone('Z-3', 'Z-1044-01', 'ทางเข้าหลัก')],
    'ST-3': [zone('Z-4', 'Z-2050-01', 'ล็อบบี้ชั้น 1')],
    'ST-4': [zone('Z-5', 'Z-2051-01', 'ทางเข้าหลัก')],
    'ST-5': [],
  },
};

test('⭐ ค้นคำเดียวเจอทั้งรหัสไซต์ ชื่อไซต์ ชื่อโซน และรหัสโซน (กฎ search haystack)', () => {
  const only = (query) => historicalZoneBrowser({ ...BROWSE, query }).rows.map((r) => r.site.id);
  assert.deepEqual(only('ST-1044'), ['ST-2'], 'รหัสไซต์');
  assert.deepEqual(only('พารากอน'), ['ST-1'], 'ชื่อไซต์');
  assert.deepEqual(only('ล็อบบี้'), ['ST-1', 'ST-3'], 'ชื่อโซนข้ามไซต์');
  assert.deepEqual(only('z-2050-01'), ['ST-3'], 'รหัสโซน · ไม่สนตัวพิมพ์');
  assert.deepEqual(only('ทางเข้าหลัก'), ['ST-2', 'ST-4']);
  assert.deepEqual(only('ไม่มีคำนี้'), []);

  /* ไซต์ที่ตรงชื่อ/รหัสกางทั้งใบ · ไซต์ที่ตรงเฉพาะบางโซนโชว์เฉพาะโซนนั้น */
  const byName = historicalZoneBrowser({ ...BROWSE, query: 'พารากอน' });
  assert.deepEqual(byName.rows[0].zones.map((z) => z.id), ['Z-1', 'Z-2']);
  const byZone = historicalZoneBrowser({ ...BROWSE, query: 'ล็อบบี้' });
  assert.deepEqual(byZone.rows[0].zones.map((z) => z.id), ['Z-1'], 'โซนที่ไม่ตรงในไซต์เดียวกันถูกซ่อน');
  assert.equal(byZone.shownZones, 2);
  assert.equal(byZone.siteTotal, 5);
  /* จำนวนไซต์ที่คำค้นซ่อน = `siteTotal − rows.length` (ที่นี่ 3) — จอบอกเลขคู่นี้อยู่แล้วที่บรรทัด
     "แสดง N จาก M ไซต์" ⇒ ของเดิมมีคีย์ `hiddenSites` คู่กันด้วย แต่ไม่มีใครอ่าน ⇒ ถอดออก 23/09
     (คีย์ที่ไม่มีใครอ่าน = ของที่รอเพี้ยนจากจอ แล้วไม่มีอะไรบนจอฟ้อง) */
  assert.equal(byZone.rows.length, 2);
  assert.ok(!('hiddenSites' in byZone), 'ผลลัพธ์ต้องไม่มีคีย์ที่ไม่มีใครอ่าน');
  assert.equal(byZone.zoneTotal, 5, 'จำนวนโซนทั้งทะเบียนไม่ขึ้นกับคำค้น');
});

/* 🪤 ยอดรวมท้ายจอนับโซนที่ติ๊กไว้ทุกโซน ⇒ โซนที่ถูกคำค้นซ่อนต้องถูกนับมาบอก */
test('⭐ โซนที่เลือกไว้แล้วแต่คำค้นซ่อน ต้องถูกรายงานกลับมา', () => {
  const picked = ['Z-1', 'Z-4'];
  const hit = historicalZoneBrowser({ ...BROWSE, query: 'ทางเข้าหลัก', pickedZoneIds: picked });
  assert.equal(hit.hiddenPicked, 2, 'ทั้งโซนของไซต์ที่หายทั้งใบ และโซนที่ถูกกรองในไซต์ที่ยังโชว์');
  assert.equal(historicalZoneBrowser({ ...BROWSE, pickedZoneIds: picked }).hiddenPicked, 0, 'ไม่ค้น = ไม่ซ่อนอะไร');
  const partial = historicalZoneBrowser({ ...BROWSE, query: 'ชั้น M', pickedZoneIds: ['Z-1'] });
  assert.deepEqual(partial.rows.map((r) => r.site.id), ['ST-1']);
  assert.equal(partial.hiddenPicked, 1, 'โซนที่เลือกไว้ในไซต์ที่ยังโชว์อยู่ แต่ถูกกรองออกจากตาราง');
});

/* 🐞 ของเดิมใช้ `Promise.all` ก้อนเดียว ⇒ ไซต์เดียวพัง = ลิสต์ว่างทั้งจอ
   ⭐ มติ 25/09: ไม่มีการ์ดให้กาง/พับแล้ว — แถวของไซต์ที่พังในหน้าต่าง "เพิ่มหลายโซน" พูดเหตุเอง และปุ่ม
   "ลองอ่านไซต์ที่พังอีกครั้ง" อยู่บนก้อนเตือนของขั้น ② (ไม่ได้ซ่อนอยู่ในการ์ดที่ต้องกางก่อนอีกแล้ว) */
test('⭐ ไซต์ที่โหลดโซนไม่สำเร็จมีแถวของตัวเอง (พร้อมเหตุ) · ไซต์ที่เหลือใช้งานได้ปกติ', () => {
  const broken = historicalZoneBrowser({
    ...BROWSE,
    zonesBySite: { ...BROWSE.zonesBySite, 'ST-2': [] },
    siteErrors: { 'ST-2': 'โหลดโซนของไซต์ ST-1044 ไม่สำเร็จ' },
  });
  assert.equal(broken.rows.length, 5, 'ไซต์ที่พังไม่ทำให้ใบอื่นหาย');
  const row = broken.rows.find((r) => r.site.id === 'ST-2');
  assert.equal(row.error, 'โหลดโซนของไซต์ ST-1044 ไม่สำเร็จ');
  assert.deepEqual(row.zones, [], 'ไซต์ที่อ่านไม่ได้ไม่มีโซนให้ติ๊ก — ไม่ใช่ "ไม่มีโซน"');
  assert.ok(!('defaultOpen' in row), 'ไม่มีการ์ดให้กางแล้ว — คีย์ที่ไม่มีใครอ่านคือของที่รอเพี้ยนจากจอ');
  assert.deepEqual(broken.rows.find((r) => r.site.id === 'ST-1').zones.map((z) => z.id), ['Z-1', 'Z-2']);

  /* ค้นอยู่ก็ยังต้องโชว์ — ยังไม่รู้ว่าข้างในมีโซนที่ตรงคำค้นไหม การซ่อนคือการตอบแทนข้อมูลที่ไม่มี */
  const searching = historicalZoneBrowser({
    ...BROWSE,
    siteErrors: { 'ST-2': 'พัง' },
    query: 'พารากอน',
  });
  assert.deepEqual(searching.rows.map((r) => r.site.id), ['ST-1', 'ST-2']);
});

/* 🐞 UAT 23/09: AR-374 มี 26 ไซต์ — การ์ด 26 ใบกางรวดเลื่อนหาไม่ไหว (ของเดิมแก้ด้วยการพับ + เพดานกางอัตโนมัติ)
   ⭐ มติเจ้าของ 25/09: การ์ดถูกถอดทั้งชุด (ZONE_SITE_AUTO_OPEN_MAX / defaultOpen หายไปด้วย) ⇒ ความต้องการเดิม
   "26 ไซต์ต้องหาไหว" ย้ายไปอยู่ที่ **ช่อง "ไซต์ · โซน" ในบรรทัด** (ค้นคำเดียว · หัวกลุ่มต่อไซต์) และหน้าต่าง
   "เพิ่มหลายโซน" (ค้นแล้วเหลือไซต์เดียว) — ยามตัวนี้ตรึงสองทางนั้นแทน */
test('⭐ ลูกค้าไซต์เยอะ (26 ไซต์ของจริง): หาโซนได้ด้วยคำค้นเดียว ทั้งในช่องของบรรทัดและในหน้าต่างเพิ่มหลายโซน', () => {
  const many = Array.from({ length: 26 }, (_, i) => site(`ST-${i}`, `ST-30${i}`, `สาขา ${i}`));
  const zonesBySite = Object.fromEntries(many.map((s, i) => [s.id, [zone(`Z-${i}`, `Z-30${i}-01`, 'ล็อบบี้')]]));

  const options = historicalZonePickerOptions({ sites: many, zonesBySite, rows: [], rowKey: null });
  assert.equal(options.filter((o) => o.group).length, 26, 'หัวกลุ่มหนึ่งหัวต่อไซต์ — รู้ว่าโซนไหนของสาขาไหน');
  assert.equal(options.filter((o) => !o.group).length, 26);
  /* ทุกโซนชื่อ "ล็อบบี้" เหมือนกันหมด ⇒ ต้องค้นด้วยรหัสไซต์ได้ ไม่งั้นเลือกผิดสาขาเงียบ ๆ */
  const byCode = options.filter((o) => !o.group && o.search.includes('st-307'));
  assert.deepEqual(byCode.map((o) => o.value), ['Z-7']);
  assert.equal(byCode[0].label, 'ST-307 สาขา 7 · ล็อบบี้', 'ป้ายบนช่องที่ปิดอยู่บอกสาขา ไม่ใช่แค่ "ล็อบบี้"');

  const big = historicalZoneBrowser({ sites: many, zonesBySite, query: 'ST-307', pickedZoneIds: ['Z-7'] });
  assert.deepEqual(big.rows.map((r) => r.site.id), ['ST-7'], 'หน้าต่างเพิ่มหลายโซนค้นแล้วเหลือไซต์เดียว');
  assert.equal(big.rows[0].picked, 1);
  assert.ok(historicalZoneBrowser({ sites: many, zonesBySite }).rows.every((r) => !('defaultOpen' in r)),
    'ไม่มีการ์ดให้พับแล้ว — ห้ามคืนธงที่ไม่มีใครอ่าน');
  assert.equal(intakeForm.ZONE_SITE_AUTO_OPEN_MAX, undefined, 'เพดานกางอัตโนมัติถูกถอดพร้อมการ์ด');
});

/* 🐞 ของเดิม (`splitRemaining` → `splitCoverageEvenly`) หารจำนวนวันเท่ากัน ⇒ 1 ม.ค.–31 ธ.ค. แบ่ง 12 ได้ 01/01–30/01 · 31/01–01/03 …
   (SO-26090232-0 ลงฐานไปแบบนั้น) · หลังมีงวดยกมายังแบ่งเป็น "จำนวนเดือนของทั้งสัญญา" ⇒ มติ 25/09: เดือนปฏิทินของช่วงที่เหลือ */
test('⭐ แบ่งงวดอัตโนมัติ: เดือนปฏิทินของช่วงที่เหลือ · ผลรวมเท่ายอดเป๊ะ · ต่อเนื่อง · เศษสตางค์ลงงวดสุดท้าย', () => {
  const pv = intakeForm.historicalSplitPreview({
    from: '2026-04-01', to: '2026-12-31', amount: 67410, period: '1', dueRule: 'start', todayIso: '2026-09-25',
  });
  assert.equal(pv.blocked, null);
  assert.equal(pv.count, 9, 'ช่วงที่เหลือ 9 เดือน = 9 งวด (ไม่ใช่ 12 ของทั้งสัญญา)');
  assert.deepEqual(pv.rows.slice(0, 2).map((row) => [row.coversFrom, row.coversTo]),
    [['2026-04-01', '2026-04-30'], ['2026-05-01', '2026-05-31']], 'ตรงเดือนปฏิทิน ไม่ใช่ก้อนละ 30 วัน');
  assert.equal(pv.rows[8].coversTo, '2026-12-31');
  assert.ok(coverageIsContinuous(pv.rows, { start: '2026-04-01', end: '2026-12-31' }));
  assert.equal(pv.rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0), 6741000);
  assert.equal(pv.overdue, 6, 'ครบกำหนด 01/04–01/09 เลยวันนี้ (25/09) แล้ว');
  assert.equal(intakeForm.historicalSplitConsequence(pv), 'จะสร้าง 9 งวด งวดละ ฿7,490.00');
  assert.equal(intakeForm.historicalSplitConsequence(pv, { replacing: 2 }), 'จะสร้าง 9 งวด งวดละ ฿7,490.00 · แทนที่งวดที่คีย์ไว้ 2 งวด');

  const odd = intakeForm.historicalSplitPreview({ from: '2026-10-01', to: '2026-12-31', amount: 100, period: '1', dueRule: 'start' });
  assert.deepEqual(odd.rows.map((row) => row.amount), [33.33, 33.33, 33.34], 'เศษสตางค์ลงงวดสุดท้าย');
  assert.equal(intakeForm.historicalSplitConsequence(odd), 'จะสร้าง 3 งวด งวดละ ฿33.33 · งวดสุดท้าย ฿33.34');

  const once = intakeForm.historicalSplitPreview({ from: '2026-10-16', to: '2026-12-31', amount: 500, period: 'once', dueRule: 'start' });
  assert.deepEqual(once.rows.map((row) => [row.label, row.coversFrom, row.coversTo, row.amount]),
    [['ชำระครั้งเดียว', '2026-10-16', '2026-12-31', 500]], 'ก้อนเดียวใช้ได้เสมอ แม้ช่วงไม่ลงตัวเป็นเดือน');
});

test('⭐ แบ่งงวด: ตัวเลือกที่แบ่งไม่ลงตัวโชว์พร้อมเหตุ (ไม่ซ่อน) · ไม่มีค่าตั้งต้น · ช่วงไม่ลงตัวเหลือก้อนเดียว', () => {
  const nine = intakeForm.historicalSplitOptions({ from: '2026-04-01', to: '2026-12-31' });
  assert.deepEqual(nine.options.map((option) => [option.value, option.count, option.disabled]), [
    ['once', 1, false], ['1', 9, false], ['3', 3, false], ['6', null, true], ['12', null, true],
  ]);
  assert.equal(nine.options[3].reason, 'ช่วงที่เหลือ 9 เดือน แบ่งไม่ลงตัว');
  assert.match(nine.note, /^ทุก 6 เดือน · ทุกปี: /);
  const partial = intakeForm.historicalSplitOptions({ from: '2026-04-16', to: '2026-12-31' });
  assert.deepEqual(partial.options.filter((option) => !option.disabled).map((option) => option.value), ['once']);
  assert.match(partial.note, /ไม่ลงตัวเป็นเดือน — ใช้ “ก้อนเดียว” หรือกด “เพิ่มงวด”/);
  /* ไม่เลือกรอบ/วันครบกำหนด = ยังสร้างไม่ได้ พร้อมเหตุ (ไม่เดาแทนผู้คีย์) */
  const base = { from: '2026-04-01', to: '2026-12-31', amount: 900 };
  assert.equal(intakeForm.historicalSplitPreview(base).blocked, 'เลือกรอบการเก็บเงินก่อน');
  assert.equal(intakeForm.historicalSplitPreview({ ...base, period: '1' }).blocked, 'เลือกวันครบกำหนดก่อน');
  assert.equal(intakeForm.historicalSplitPreview({ ...base, period: '1', dueRule: 'day' }).blocked, 'ใส่วันที่ครบกำหนด 1–31');
  assert.equal(intakeForm.historicalSplitPreview({ ...base, amount: 0, period: '1', dueRule: 'start' }).blocked,
    'ยอดที่เหลือเป็น 0 — ไม่มีอะไรให้แบ่งเป็นงวด');
  assert.equal(intakeForm.historicalSplitPreview({ ...base, period: '6', dueRule: 'start' }).blocked, 'ช่วงที่เหลือ 9 เดือน แบ่งไม่ลงตัว');
});

/* ⭐ มติเจ้าของ 25/09 ข้อ 3: สัญญาที่จบตรงวันครบรอบ (28 จาก 81 กลุ่มในชีต) แบ่งได้ — งวดสุดท้ายยาวขึ้นหนึ่งวัน */
test('⭐ สัญญาจบตรงวันครบรอบ: นับเป็น n เดือน · แบ่งทุกเดือน/3/6/รายปีได้ · งวดสุดท้ายยาวขึ้นหนึ่งวัน', () => {
  assert.deepEqual(intakeForm.serviceMonthSpan('2025-09-25', '2026-09-25'), { months: 12, extraDay: true });
  assert.deepEqual(intakeForm.serviceMonthSpan('2026-01-01', '2026-12-31'), { months: 12, extraDay: false });
  assert.equal(intakeForm.serviceMonthSpan('2026-01-01', '2026-12-30'), null);
  assert.equal(contractMonths('2025-09-25', '2026-09-25'), null, 'contractMonths ยังเคร่งเหมือนเดิม — ข้อยกเว้นอยู่ที่ serviceMonthSpan');
  const span = contractSpan('2025-09-25', '2026-09-25');
  assert.deepEqual([span.months, span.partial, span.anniversary, span.note], [12, false, true, null]);
  const pv = intakeForm.historicalSplitPreview({
    from: '2025-09-25', to: '2026-09-25', amount: 12000, period: '3', dueRule: 'start',
  });
  assert.deepEqual(pv.rows.map((row) => [row.coversFrom, row.coversTo]), [
    ['2025-09-25', '2025-12-24'], ['2025-12-25', '2026-03-24'], ['2026-03-25', '2026-06-24'], ['2026-06-25', '2026-09-25'],
  ]);
  assert.match(intakeForm.historicalSplitOptions({ from: '2025-09-25', to: '2026-09-25' }).note, /งวดสุดท้ายยาวขึ้น 1 วัน/);
});

/* ชีตจริงใช้วันครบกำหนดสามแบบ: วันเริ่มงวด · วันที่คงที่ (Jim Thompson ทุกวันที่ 25) · สิ้นเดือน (SO-26090232-0 แก้เองทั้ง 12 งวด) */
test('⭐ วันครบกำหนดสี่แบบ: วันเริ่มงวด · สิ้นเดือน · ทุกวันที่ n (เดือนสั้นใช้สิ้นเดือน) · กรอกเอง = ว่าง', () => {
  const at = (dueRule, dueDay = '') => intakeForm.historicalSplitPreview({
    from: '2026-01-26', to: '2026-04-25', amount: 300, period: '1', dueRule, dueDay,
  }).rows.map((row) => row.dueDate);
  assert.deepEqual(at('start'), ['2026-01-26', '2026-02-26', '2026-03-26']);
  assert.deepEqual(at('monthEnd'), ['2026-01-31', '2026-02-28', '2026-03-31']);
  assert.deepEqual(at('day', '25'), ['2026-02-25', '2026-03-25', '2026-04-25'], 'วันแรกที่ตรงวันที่ 25 นับจากวันเริ่มงวด');
  assert.deepEqual(at('day', '31').slice(0, 2), ['2026-01-31', '2026-02-28'], 'เดือนที่ไม่มีวันที่ 31 ใช้สิ้นเดือน');
  assert.deepEqual(at('manual'), ['', '', ''], 'กรอกเอง = ว่าง (ช่องบังคับ ต้องกรอกในตาราง)');
  const rows = intakeForm.historicalSplitRows(intakeForm.historicalSplitPreview({
    from: '2026-01-26', to: '2026-04-25', amount: 300, period: '1', dueRule: 'start',
  }));
  assert.deepEqual(rows.map((row) => [row.label, row.amount]), [['งวด 1/3', '100.00'], ['งวด 2/3', '100.00'], ['งวด 3/3', '100.00']]);
  assert.ok(rows.every((row) => row.key), 'แถวใหม่มี key ของตัวเอง');
});

// ── ③ ลำดับการบันทึก ────────────────────────────────────────────────────────────

test('⭐ ลำดับเต็ม: persist → contractFiles → evidence → persistEvidence → submit', () => {
  let progress = emptySaveProgress({ orderId: null, pendingContractFiles: 2, pendingEvidence: 1 });
  const seen = [];
  for (let guard = 0; guard < 10; guard += 1) {
    const stage = nextSaveStage(progress);
    if (!stage) break;
    seen.push(stage);
    progress = saveProgressAfter(progress, stage, { orderId: 'SOR-H1' });
  }
  assert.deepEqual(seen, ['persist', 'contractFiles', 'evidence', 'persistEvidence', 'submit']);
  assert.equal(nextSaveStage(progress), null);
});

test('⭐ ไม่มีไฟล์ใหม่ = ข้ามทั้งขาอัปและการแก้ใบรอบสอง (ref เดิมไปกับจังหวะแรกแล้ว)', () => {
  let progress = emptySaveProgress({ orderId: 'SOR-H1', pendingContractFiles: 0, pendingEvidence: 0 });
  assert.equal(nextSaveStage(progress), 'persist');
  progress = saveProgressAfter(progress, 'persist');
  assert.equal(nextSaveStage(progress), 'submit');
});

/* 🐞 กดใหม่หลังพังกลางทางต้องไม่อัปไฟล์ซ้ำ (retry-must-not-reupload) — ผู้เรียกนับเฉพาะไฟล์ที่ยังไม่มี ref */
test('⭐ กดใหม่หลังล้มที่ขาส่งอนุมัติ: เริ่มที่ persist ใหม่ แต่ไม่อัปไฟล์ซ้ำ', () => {
  let progress = emptySaveProgress({ orderId: 'SOR-H1', pendingContractFiles: 1, pendingEvidence: 1 });
  for (const stage of ['persist', 'contractFiles', 'evidence', 'persistEvidence']) {
    progress = saveProgressAfter(progress, stage, { orderId: 'SOR-H1' });
  }
  assert.equal(nextSaveStage(progress), 'submit', 'ล้มที่ส่งอนุมัติ = กดใหม่แล้วกลับมาที่ขาเดิม');
  // ผู้คีย์แก้ฟอร์มแล้วกดใหม่ = เริ่มรอบใหม่ แต่ไฟล์ที่อัปแล้วนับเป็น 0 ที่ค้าง
  const retry = emptySaveProgress({ orderId: 'SOR-H1', pendingContractFiles: 0, pendingEvidence: 0 });
  const order = [];
  let cursor = retry;
  for (let guard = 0; guard < 10; guard += 1) {
    const stage = nextSaveStage(cursor);
    if (!stage) break;
    order.push(stage);
    cursor = saveProgressAfter(cursor, stage);
  }
  assert.deepEqual(order, ['persist', 'submit'], 'ไม่มี contractFiles/evidence ซ้ำอีกรอบ');
});

/* 🔴 ใบที่ถูกตีกลับต้องผ่าน persist ก่อนเสมอ — ด่านอัปหลักฐานการชำระไม่รับใบสถานะ 'rejected'
   และ RPC แก้ใบพลิกใบกลับเป็นร่างให้ ⇒ สลับลำดับ = อัปหลักฐานไม่ผ่านทุกครั้ง */
test('⭐ ใบที่ถูกตีกลับ: หลักฐานไม่มีทางถูกอัปก่อน persist', () => {
  const progress = emptySaveProgress({ orderId: 'SOR-H1', pendingContractFiles: 0, pendingEvidence: 3 });
  assert.equal(nextSaveStage(progress), 'persist');
  assert.equal(nextSaveStage(saveProgressAfter(progress, 'persist')), 'evidence');
});

test('⭐ หลังสร้างสำเร็จ รอบถัดไปจำ orderId ไว้ ⇒ ผู้เรียกใช้ทางแก้ใบ ไม่ใช่สร้างซ้ำ', () => {
  let progress = emptySaveProgress({ orderId: null, pendingContractFiles: 1, pendingEvidence: 0 });
  assert.equal(progress.orderId, null);
  progress = saveProgressAfter(progress, 'persist', { orderId: 'SOR-Hnew' });
  assert.equal(progress.orderId, 'SOR-Hnew');
  assert.equal(progress.persisted, true);
});

// ── ④ ทางออกตอนบันทึกไม่สำเร็จ ──────────────────────────────────────────────────

const apiError = (status, data) => Object.assign(new Error(data?.error || 'x'), { status, data });

test('⭐ รหัสการคีย์ชนใบเดิม: เสนอ "เปิดใบที่สร้างไว้ในฟอร์มแก้ไข" พร้อม id ที่ server คำนวณ', () => {
  const exit = historicalSaveExit(apiError(409, {
    code: 'historical_so_intake_key_conflict', error: 'รหัสการคีย์นี้ถูกใช้แล้ว', orderId: 'SOR-Habc',
  }));
  assert.equal(exit.kind, 'intake_key_conflict');
  assert.equal(exit.existingOrderId, 'SOR-Habc');
  assert.equal(exit.canOpenExisting, true);
  assert.equal(exit.canRetry, false, 'กดซ้ำก้อนเดิมจะชนอีกทุกครั้ง');
  const view = historicalSaveResultView(exit);
  assert.equal(view.action.key, 'open');
  assert.equal(view.action.orderId, 'SOR-Habc');
});

test('ชนการหาดีลภาชนะ = ยังไม่มีอะไรลงฐาน ⇒ กดใหม่ได้เลย (คนละคำกับเน็ตหลุด)', () => {
  const exit = historicalSaveExit(apiError(409, { code: 'historical_so_container_deal_race', error: 'ชนกัน' }));
  assert.equal(exit.kind, 'container_deal_race');
  assert.equal(exit.canRetry, true);
  assert.match(exit.hint, /ยังไม่มีอะไรลงฐาน/);
});

test('⭐ ใบซ้ำ: กลับไปขั้น ④ พร้อมรายการใหม่และสวิตช์ปิด — ไม่ใช่จอ "บันทึกไม่สำเร็จ"', () => {
  const exit = historicalSaveExit(apiError(409, {
    code: 'historical_so_duplicate_unacknowledged', error: 'พบใบที่อาจซ้ำ',
    duplicates: [{ id: 'SOR-H9', orderNumber: 'SO-1' }],
  }));
  assert.equal(exit.kind, 'duplicate');
  /* ไม่มีทางออกให้กด — ฟอร์มรีเฟรชการ์ดใบที่อาจซ้ำ ปิดสวิตช์ แล้วอยู่ขั้น ④ (catch ของ runSave · ตรึงที่ historicalRegisterUi) */
  assert.deepEqual([exit.canRetry, exit.canEdit, exit.canOpenExisting], [false, false, false]);
  assert.equal(exit.goToStep, 'review');
  assert.equal(exit.duplicates.length, 1);
});

test('400 พร้อม errors[] = กลับไปแก้ที่ขั้นแรกที่มีปัญหา · ไม่มี errors[] ก็ยังพกข้อความไปด้วย', () => {
  const withFields = historicalSaveExit(apiError(400, {
    error: 'ต้องเลือกอย่างน้อย 1 โซน', errors: [{ field: 'zones', message: 'ต้องเลือกอย่างน้อย 1 โซน' }],
  }));
  assert.equal(withFields.goToStep, 'zones');
  /* แผงบันทึกบอกขั้นที่พาไป + ข้อที่ต้องแก้อยู่ในก้อนแดงของขั้นนั้น (ไม่ซ้ำข้อความ) · ไม่มีปุ่ม — ฟอร์มพาไปแล้ว */
  const fieldsView = historicalSaveResultView(withFields, { currentStep: 'zones' });
  assert.match(fieldsView.title, /ขั้น ② .* มี 1 ข้อต้องแก้/);
  assert.equal(fieldsView.action, null);
  const plain = historicalSaveExit(apiError(400, { error: 'ยอดงวดรวมไม่เท่ายอดใบ' }));
  assert.equal(plain.goToStep, 'contract');
  /* ไม่มี errors[] = ข้อความของ server คือเหตุผลเดียว ⇒ พกไปในแผงบันทึก (รอดการพาไปขั้นอื่น) */
  assert.match(historicalSaveResultView(plain, { currentStep: 'contract' }).body, /ยอดงวดรวมไม่เท่ายอดใบ/);
});

test('🔴 รหัสอื่นของ 409/500 ห้ามเสนอ "บันทึกอีกครั้ง" — ก้อนเดิมได้รหัสเดิมวนไม่รู้จบ', () => {
  const exit = historicalSaveExit(apiError(409, { code: 'workflow_stale', error: 'เอกสารถูกเปลี่ยน' }));
  assert.equal(exit.canRetry, false);
  assert.equal(exit.canEdit, true);
  /* ทางออกเดียวคือโหลดใบล่าสุด (ใบถูกแก้จากที่อื่น) — ไม่มี "บันทึกอีกครั้ง" */
  assert.equal(historicalSaveResultView(exit).action.key, 'reload');
});

test('เน็ตหลุด / 5xx = อาจลงฐานไปแล้ว ⇒ กดซ้ำได้ (ระบบจำใบและไฟล์ที่ทำไปแล้ว)', () => {
  const offline = historicalSaveExit(Object.assign(new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้'), { status: 0 }));
  assert.equal(offline.canRetry, true);
  assert.match(offline.hint, /ไม่เกิดใบซ้ำหรืออัปไฟล์ซ้ำ/);
  assert.equal(historicalSaveExit(apiError(500, { error: 'พัง' })).canRetry, true);
  assert.equal(historicalSaveExit(apiError(403, { error: 'ไม่มีสิทธิ์' })).kind, 'forbidden');
  assert.equal(historicalSaveExit(apiError(503, { error: 'ยังไม่ได้รัน 0374' })).kind, 'schema');
});

// ── ด่านก่อนกดบันทึก ────────────────────────────────────────────────────────────

test('⭐ ด่านของปุ่มบันทึก: ใบซ้ำที่ยังไม่ยืนยัน และช่องที่ยังขาด ต่างกันคนละข้อความ', () => {
  const clean = historicalDuplicateGate({ duplicates: [], acknowledged: false });
  assert.equal(clean.gated, false);
  assert.equal(clean.blockedNote, null);

  const dup = historicalDuplicateGate({ duplicates: [{ id: 'x' }], acknowledged: false });
  assert.equal(dup.gated, true);
  assert.match(dup.blockedNote, /ใบที่อาจซ้ำ/);
  assert.equal(historicalDuplicateGate({ duplicates: [{ id: 'x' }], acknowledged: true }).gated, false);

  const missing = historicalDuplicateGate({ localIssues: [{ field: 'contract.file' }, { field: 'opening.evidence' }] });
  assert.equal(missing.gated, true);
  assert.match(missing.blockedNote, /ยังมี 2 ข้อที่ต้องแก้/);
  /* 🐞 UAT 23/09: คำว่า "ยังกรอกไม่ครบ N ข้อ" อ่านเป็นคำสัญญาว่าเหลือแค่ N ช่อง ทั้งที่ N นับ
     เฉพาะข้อที่จอตรวจเองได้ (ช่องบังคับที่เหลือเป็นหน้าที่ของพรีวิว) */
  assert.doesNotMatch(missing.blockedNote, /ยังกรอกไม่ครบ/);
});

// ── ⑤ เปลือกของฟอร์ม: ทางตันของปุ่ม · รางที่โกหก · แถบสรุปที่ค้างอยู่ในอดีต (UAT 23/09) ──────

/* 🐞 ของเดิม: `if (issuesForStep(localIssues, from).length) { setIssues([]); return; }`
   = กด "ถัดไป" แล้ว **ไม่มีอะไรเกิดขึ้นบนจอเลย** (ซ้ำยังล้าง error ของ server ทิ้ง)
   ⇒ ตัวตัดสินต้องตอบได้ว่า "ติดข้อไหน · ช่องไหน · ข้อความว่าอะไร" ให้ผู้เรียกพาไปหา */
test('🐞 "ถัดไป" ที่ติดด่าน ต้องบอกได้ว่าติดช่องไหน — ไม่ใช่คืนเงียบ ๆ', () => {
  /* ฟอร์มเปล่า: ข้อแรกของขั้น = ช่องแรกบนจอ (ลูกค้า) — ปุ่มพาไปที่นั่น */
  const blank = historicalNextBlock(historicalWizardLocalIssues(emptyHistoricalWizard(), { contractFileCount: 0 }), 'contract');
  assert.equal(blank.field, 'customerId');
  assert.equal(blank.anchorId, historicalFieldAnchorId('customerId'));

  const state = filledState({ vatRate: 7, hasOpening: null });
  const stuck = historicalNextBlock(historicalWizardLocalIssues(state, { contractFileCount: 0 }), 'contract');
  assert.equal(stuck.blocked, true);
  assert.equal(stuck.field, 'contract.file', 'ไฟล์เอกสารแทนสัญญาคือตัวบล็อกที่เหลืออยู่');
  assert.equal(stuck.anchorId, historicalFieldAnchorId('contract.file'));
  assert.match(stuck.message, /ไฟล์เอกสาร/);

  const free = historicalNextBlock(historicalWizardLocalIssues(state, { contractFileCount: 1 }), 'contract');
  assert.equal(free.blocked, false);
  assert.equal(free.field, null);
  assert.equal(free.anchorId, null);

  /* ข้อของขั้น ③ ต้องไม่บล็อกขั้น ① (ไม่งั้นเดินไปกรอกไม่ได้เลยสักขั้น) */
  const money = historicalNextBlock(historicalWizardLocalIssues(state, { contractFileCount: 1 }), 'money');
  assert.equal(money.blocked, true);
  assert.equal(money.field, 'opening');
});

test('⭐ จุดยึดของช่อง: คำถามเดียวกันบนจอ = id เดียวกัน · ช่องคนละใบ = คนละ id', () => {
  /* VAT ของใบคือช่องเลือกช่องเดียว — ทั้งข้อที่จอตรวจเองและข้อที่ server ตีกลับ (รวมโหมดรุ่นก่อน) ตกที่ vatRate
     ⭐ มติ 25/09: ช่องนั้นอยู่ในกล่องสรุปของขั้น ② (`QuoteLineTotalsEditor` vatId) · ส่วนลดท้ายใบได้จุดยึดของตัวเอง (discountId) */
  assert.equal(historicalFieldAnchorId('vatRate'), 'hist-f-vat');
  assert.equal(stepOfField('vatRate'), 'zones');
  assert.equal(historicalFieldAnchorId('discount'), 'hist-f-discount');
  assert.equal(stepOfField('discount'), 'zones');
  assert.notEqual(historicalFieldAnchorId('discount'), historicalFieldAnchorId('vatRate'), 'สองช่องในกล่องเดียวกัน = คนละ id');
  assert.notEqual(historicalFieldAnchorId('contract.file'), historicalFieldAnchorId('opening.evidence'));
  assert.match(historicalFieldAnchorId('contract.file'), /^hist-f-[a-z0-9-]+$/);
  assert.equal(historicalFieldAnchorId(''), null);
  assert.equal(historicalFieldAnchorId(null), null);
});

/* 🐞 รางเดิมส่ง `count: { filled: stepIssues ? 0 : 1, total: 1 }` ⇒ ขั้นที่ error มาจากพรีวิว
   (โซน · ตรวจและส่งอนุมัติ) ขึ้น "1/1" ตั้งแต่ฟอร์มยังเปล่า = รางบอกว่างานเสร็จก่อนเริ่ม */
test('🐞 ฟอร์มเปล่า: ต้องไม่มีขั้นไหนบนรางอ่านว่าครบ', () => {
  const rail = historicalWizardRail(emptyHistoricalWizard(), { step: 'contract' });
  assert.deepEqual(rail.map((item) => item.key), [...HISTORICAL_WIZARD_STEP_ORDER]);
  assert.equal(rail.some((item) => item.tone === 'full'), false, 'ยังไม่มีขั้นไหนกรอกอะไรเลย');
  assert.equal(rail.some((item) => item.filled), false);
  for (const item of rail) {
    /* ไม่มีอะไรจะสรุป = บอกว่าขั้นนั้นถามอะไร ไม่ใช่เศษส่วนที่เดาเอาเอง */
    assert.equal(item.summary, HISTORICAL_WIZARD_STEPS.find((s) => s.key === item.key).hint);
  }
});

/* ⭐ มติ 25/09: ขั้น ② เป็นตารางรายการ ⇒ สรุปพูด "บรรทัด" ก่อน "โซน" (`historicalLinesSummary` คำเดียวกับหัวตาราง
   และแถบสรุป) · บรรทัดใหม่ที่ยังไม่เลือกโซนนับเป็นบรรทัด ไม่นับเป็นโซน */
test('⭐ รางสรุปของจริงตามม็อก ("4 บรรทัด · 4 โซน" · "ยกมา 1 งวด · ต้องเก็บ 1 งวด") — ไม่นับ "แพ็ค" แล้ว (มติ 23/09)', () => {
  const state = filledState({
    zones: [
      emptyHistoricalZone({ zoneId: 'ZN-1', qty: '72' }),
      emptyHistoricalZone({ zoneId: 'ZN-2', qty: '60' }),
      emptyHistoricalZone({ zoneId: 'ZN-3', qty: '48' }),
      emptyHistoricalZone({ zoneId: 'ZN-4', qty: '24' }),
    ],
  });
  const rail = historicalWizardRail(state, { step: 'zones', customerLabel: 'บจก. สยามพิวรรธน์' });
  const by = Object.fromEntries(rail.map((item) => [item.key, item]));
  assert.equal(by.zones.summary, '4 บรรทัด · 4 โซน');
  assert.equal(by.zones.label, 'ไซต์ โซน และรายการ');
  const withBlank = historicalWizardRail(filledState({ zones: [...state.zones, emptyHistoricalZone()] }), { step: 'zones' });
  assert.equal(withBlank.find((item) => item.key === 'zones').summary, '5 บรรทัด · 4 โซน', 'บรรทัดที่ยังไม่เลือกโซนไม่นับเป็นโซน');
  assert.ok(rail.every((item) => !/แพ็ค/.test(`${item.label} ${item.summary}`)), 'ราง/สรุปไม่มีคำว่าแพ็ค');
  assert.equal(by.money.summary, 'ยกมา 1 งวด · ต้องเก็บ 1 งวด');
  assert.match(by.contract.summary, /สยามพิวรรธน์/);
  assert.match(by.contract.summary, /ใบสั่งซื้อ/, 'ชนิดเอกสารมาจากป้ายกลางของทะเบียนสัญญา');
  assert.equal(by.review.summary, HISTORICAL_WIZARD_STEPS[3].hint, 'ยังไม่มีแผน = ยังไม่มีอะไรถูกตรวจ');
  assert.equal(by.review.tone, 'none');
});

test('⭐ ราง: ขั้นที่มีข้อต้องแก้เป็นเหลือง · ขั้นข้างหน้าบอกเหตุที่ไปไม่ได้ (ไม่ใช่แตะแล้วเงียบ)', () => {
  const state = { ...emptyHistoricalWizard(), customerId: 'CUS-1' };
  const localIssues = historicalWizardLocalIssues(state, { contractFileCount: 0 });
  const rail = historicalWizardRail(state, { step: 'contract', localIssues, customerLabel: 'AR-1 · ลูกค้า' });
  const by = Object.fromEntries(rail.map((item) => [item.key, item]));
  assert.equal(by.contract.tone, 'some');
  assert.equal(by.contract.blocked, null, 'ขั้นที่ยืนอยู่ไม่ใช่ขั้นที่ "ไปไม่ได้"');
  for (const key of ['zones', 'money', 'review']) {
    assert.match(by[key].blocked, /ยังไปขั้นนี้ไม่ได้ —/, key);
    assert.ok(by[key].title.includes(by[key].blocked), 'เหตุผลต้องอยู่ใน title ของแถวนั้นด้วย');
  }
  /* แก้ครบแล้วเหตุผลต้องหายไป ไม่ใช่ค้างเป็นป้ายถาวร */
  const cleared = historicalWizardRail(state, { step: 'contract', localIssues: [] });
  assert.equal(cleared.every((item) => item.blocked === null), true);
});

/* 🐞 แถวลูกค้า/AE อ่าน `plan?.header` อย่างเดียว ⇒ ค้างเป็นขีดจนกว่าจะมีคนกดตรวจ
   ทั้งที่แถว "ช่วงสัญญา" ใต้มันขยับทันทีเพราะอ่าน state — ครึ่งแถบพูดคนละเวลากัน */
test('🐞 แถบสรุปต้องขยับตั้งแต่ยังไม่เคยตรวจ — ทุกแถวถอยมาที่ state ของฟอร์ม', () => {
  const state = filledState({ hasOpening: false, installments: [] });
  const rows = historicalAsideRows(state, {
    plan: null, customerLabel: 'AR-1207 · บจก. สยามพิวรรธน์', ownerLabel: 'พิมพ์ชนก รัตนา',
    contractFileCount: 1,
  });
  const by = Object.fromEntries(rows.map((row) => [row.id, row.value]));
  assert.equal(by.customer, 'AR-1207 · บจก. สยามพิวรรธน์');
  assert.equal(by.owner, 'พิมพ์ชนก รัตนา');
  assert.match(by.contract, /PO-SPW-2026-0118/);
  assert.match(by.span, /12 เดือน/);
  assert.equal(by.files, 'แนบแล้ว 1 ไฟล์');
  assert.equal(by.refs, 'IV-2601-0412');
  assert.equal(by.tax, '+ VAT 7% ท้ายใบ', 'ป้ายตัวเลือกเดียวกับใบเสนอราคา');
  /* ⭐ มติ 25/09: แถว "รายการ" พูดคำเดียวกับรางและหัวตาราง (`historicalLinesSummary`) */
  assert.equal(by.zones, '1 บรรทัด · 1 โซน');
  assert.ok(!('discount' in by), 'ใบที่ไม่มีส่วนลดท้ายใบไม่มีแถวส่วนลด (แถวขีดทุกใบ = เสียงรบกวน)');
  /* 🔴 เปลี่ยนโดยเจตนา 23/09 (รีวิว R7): ยอดรวมสินค้า/บริการ / VAT **ไม่ต้องรอแผน** — คิดจากบรรทัดบนฟอร์ม
     (จำนวน × ราคา/หน่วย − ส่วนลด) ด้วย `historicalLinesMoney` ก้อนเดียวกับ server */
  assert.equal(by.subtotal, '฿244,800.00');
  assert.equal(by.vat, '฿17,136.00');
  const labels = Object.fromEntries(rows.map((row) => [row.id, row.label]));
  assert.equal(labels.subtotal, 'ยอดรวมสินค้า/บริการ', 'ป้ายท้ายตารางของใบเสนอราคา');
  assert.equal(labels.vat, 'ภาษีมูลค่าเพิ่ม');
  assert.equal(labels.zones, 'รายการ');
  assert.ok(rows.every((row) => !/แพ็ค/.test(`${row.label} ${row.value || ''}`)), 'แถบสรุปไม่มีคำว่าแพ็ค');
  const vat0 = Object.fromEntries(historicalAsideRows(filledState({ vatRate: 0 }), {}).map((row) => [row.id, row.value]));
  assert.equal(vat0.tax, 'รวม VAT แล้ว');
  /* ยังไม่เลือก VAT = ยอดใบยังคิดไม่ได้จริง ⇒ ว่างตามเดิม (ไม่เดาเป็น 0)
     ⚠️ มติ 25/09: historicalMoneyView คืนยอดรวมสินค้า/บริการ "ครึ่งเดียว" มาด้วยตอนยังไม่เลือก VAT — ของนั้นมีไว้ให้
        กล่องสรุปของขั้น ② เท่านั้น · แถบสรุป (ขั้น ① ③) เชื่อเฉพาะ `ok` ⇒ ยังเป็นขีด */
  const noVat = Object.fromEntries(historicalAsideRows(
    filledState({ hasOpening: false, installments: [], vatRate: null }), { plan: null },
  ).map((row) => [row.id, row.value]));
  assert.equal(noVat.subtotal, null);
  assert.equal(noVat.vat, null);
});

test('⭐ แถบสรุป: มีแผนแล้วเชื่อแผน (ชื่อจากฐาน) · ยังไม่ตอบงวดยกมา = ว่าง ไม่ใช่ "ไม่มี"', () => {
  const state = filledState();
  const plan = {
    header: { customerName: 'บจก. สยามพิวรรธน์', ownerName: 'พิมพ์ชนก รัตนา', subtotal: 244800, vatAmount: 17136 },
    opening: { amount: 196452 },
    installments: [{ amount: 65484 }],
  };
  const by = Object.fromEntries(historicalAsideRows(state, { plan, evidenceFileCount: 2, customerLabel: 'ป้ายเก่า' })
    .map((row) => [row.id, row.value]));
  assert.equal(by.customer, 'บจก. สยามพิวรรธน์');
  assert.match(by.opening, /หลักฐาน 2 ไฟล์/);
  assert.equal(by.rest, '1 งวด');
  assert.ok(by.subtotal);

  const blank = Object.fromEntries(historicalAsideRows(emptyHistoricalWizard(), {})
    .map((row) => [row.id, row.value]));
  assert.equal(blank.opening, null, 'ยังไม่ตอบว่าเคยเก็บเงินไหม = ไม่ตอบแทน');
  assert.equal(blank.tax, null);
  assert.equal(blank.customer, null);
});

/* 🐞 ขั้น ①–③ มีปุ่มเดียวคือ "ถัดไป" แต่บรรทัดใต้ปุ่มเขียนว่า "ส่งให้ AE Sup อนุมัติทันทีที่บันทึก" */
test('🐞 บรรทัดใต้ปุ่ม: ขั้นที่ยังไม่บันทึก ห้ามพูดเหมือนกำลังจะบันทึก', () => {
  for (const step of ['contract', 'zones', 'money']) {
    const note = historicalFootNote({ step });
    assert.doesNotMatch(note, /อนุมัติทันทีที่บันทึก/, step);
    assert.ok(note.includes(HISTORICAL_SAVE_BUTTON_LABEL), 'บอกด้วยว่าใบจะถูกส่งตอนกดปุ่มไหน');
  }
  /* ขั้น ④ มีตัวตัดสินของตัวเอง (historicalReviewFootNote — ทดสอบที่ historicalReviewView.test.mjs) */
  assert.equal(historicalFootNote({ step: 'review' }), '');
});

/* 🐞 ฟอร์มเปล่าขึ้น "ยังกรอกไม่ครบ 3 ข้อ" ทั้งที่ช่องดาวแดงยังว่างอีกราว 7 ช่อง */
test('🐞 หัวก้อน error ของขั้น: ตัวเลขต้องไม่อ้างว่านับทุกช่องที่บังคับ', () => {
  const notice = historicalStepIssueNotice(3);
  assert.doesNotMatch(notice.title, /ยังกรอกไม่ครบ/);
  assert.match(notice.title, /3/);
  assert.match(notice.note, /ดาวแดง/, 'ต้องบอกว่ายังมีช่องบังคับอื่นที่พรีวิวเป็นคนตรวจ');
});

/* 🐞 ขั้น ④ เคยสั่งให้กด "ตรวจอีกครั้ง" ซึ่งไม่มีปุ่มนั้นอยู่บนจอเลย */
test('🐞 ขั้น ④ ที่ยังไม่มีแผน ต้องชี้ปุ่มที่มีอยู่จริงบนแถบท้าย', () => {
  const stale = historicalReviewStaleNotice();
  assert.ok(stale.body.includes(HISTORICAL_SAVE_BUTTON_LABEL));
  assert.doesNotMatch(stale.body, /ตรวจอีกครั้ง/);
  assert.match(stale.body, /ยังไม่บันทึก/, 'กดครั้งแรกคือการตรวจ ไม่ใช่การบันทึก');
});

test('รหัสการคีย์ไม่ซ้ำกันในหน้าเดียว', () => {
  const keys = new Set(Array.from({ length: 20 }, () => newHistoricalIntakeKey()));
  assert.equal(keys.size, 20);
});

// ── ⑤ รอบแก้จากรีวิว 23/09 (R6 · R7 · R10 + กระจกวันสัญญา/กติกาวันสิ้นเดือน) ────────────────

/* 🐞 **R6 (สูง) — ด่าน "ต้องแนบไฟล์เอกสารแทนสัญญา" นับจากภาพนิ่งตอน mount**
   ขั้น ① สลับไปเรนเดอร์ `AttachmentsPanel` ทันทีที่มี `contractId` ซึ่งอัป/ลบไฟล์ขึ้น server
   ตรง ๆ ⇒ ตัวนับไม่ขยับตามของจริงทั้งสองทาง: แนบแล้วด่านยังค้าง (ส่งอนุมัติไม่ได้อีกเลย) ·
   ลบแล้วด่านยังผ่าน (RPC ตีกลับ historical_so_contract_file_missing) */
test('⭐ R6: จำนวนไฟล์เอกสารแทนสัญญามาจากของจริง — ไม่ใช่ภาพนิ่ง และ "ยังไม่รู้" ≠ 0', () => {
  /* ยังไม่มีสัญญา = ตะกร้าไฟล์ในเครื่องล้วน */
  assert.equal(historicalContractFileCount({ contractId: null, pendingCount: 2 }), 2);
  assert.equal(historicalContractFileCount({ contractId: null }), 0);

  /* มีสัญญาแล้ว: แผงรายงานมาเท่าไรคือเท่านั้น — ทั้งตอนแนบเพิ่มและตอนลบทิ้ง */
  assert.equal(historicalContractFileCount({ contractId: 'CT-1', serverCount: 1, hydratedCount: 0 }), 1,
    'แนบไฟล์ในแผงแล้วด่านต้องปลด (นี่คือทางตันของ R6)');
  assert.equal(historicalContractFileCount({ contractId: 'CT-1', serverCount: 0, hydratedCount: 3 }), 0,
    'ลบไฟล์ในแผงแล้วด่านต้องกลับมาติด ไม่ใช่ค้างที่เลขตอนเปิดฟอร์ม');

  /* แผงยังไม่รายงาน (กำลังโหลด/โหลดไม่สำเร็จ) = ถอยไปใช้จำนวนที่ติดมากับใบ */
  assert.equal(historicalContractFileCount({ contractId: 'CT-1', serverCount: null, hydratedCount: 2 }), 2);
  /* ไม่มีอะไรให้ถอยเลย = **ยังไม่รู้** ห้ามตอบ 0 (0 อ่านว่า "ยังไม่แนบ" ซึ่งอาจไม่จริง) */
  assert.equal(historicalContractFileCount({ contractId: 'CT-1' }), null);
  /* ไฟล์ที่ยังไม่ได้อัปนับเพิ่ม — ที่อัปแล้วอยู่ในจำนวนของ server แทน (ห้ามนับซ้ำ) */
  assert.equal(historicalContractFileCount({ contractId: 'CT-1', serverCount: 1, pendingCount: 2 }), 3);
  assert.equal(historicalContractFileCount({ contractId: 'CT-1', serverCount: 2, pendingCount: 0 }), 2);
});

test('⭐ R6: "ยังไม่รู้จำนวนไฟล์" ต้องไม่เงียบและไม่ปล่อยผ่าน', () => {
  const base = { role: 'ac', userId: 'USR-AC', evidenceFileCount: 1, todayIso: '2026-09-23' };
  const unknown = historicalWizardLocalIssues(filledState(), { ...base, contractFileCount: null });
  const file = unknown.find((issue) => issue.field === 'contract.file');
  assert.ok(file, 'ยังไม่รู้ = ต้องยังติดด่าน (ปล่อยผ่าน = RPC ตีกลับตอนส่งอนุมัติ)');
  assert.doesNotMatch(file.message, /ต้องแนบไฟล์/, 'ห้ามบอกว่า "ยังไม่แนบ" ทั้งที่ยังไม่รู้');
  assert.match(file.message, /โหลดหน้านี้ใหม่/, 'ต้องบอกทางออกที่ทำได้จริง');

  const attached = historicalWizardLocalIssues(filledState(), { ...base, contractFileCount: 1 });
  assert.equal(attached.some((issue) => issue.field === 'contract.file'), false);

  /* แถบสรุปก็ห้ามอ่าน null ว่า "ยังไม่แนบ" — 0 (รู้แล้ว) กับ null (ยังไม่รู้) คนละคำตอบ */
  const filesRow = (count) => historicalAsideRows(filledState(), { contractFileCount: count })
    .find((row) => row.id === 'files').value;
  assert.equal(filesRow(null), null, 'ยังไม่รู้ = ขีด');
  assert.equal(filesRow(0), 'ยังไม่แนบ');
  assert.equal(filesRow(2), 'แนบแล้ว 2 ไฟล์');
});

/* 🐞 **R7 — พรีวิวตอบ 400 โดยไม่คืน plan** ⇒ ขั้น ③ ไม่รู้ยอดใบตลอดรอบคีย์ใบใหม่ (ฟอร์มที่ยัง
   ไม่มีงวดสักงวดมี error `installments` เสมอ) ⇒ แผ่น "แบ่งงวดที่เหลืออัตโนมัติ" เทาทั้งชุด
   และผู้คีย์ต้องคิดยอดให้ตรง ±1 สตางค์โดยไม่เห็นยอดใบ */
/* ⭐ ยอดที่ฟอร์มคิดเองต้องเท่ากับแผนของ server ทุกสตางค์ — ป้อนแผนตัวจริงด้วยสินค้าราคาเดียวกัน */
const PRD = { id: 'PRD-1', fgCode: 'FG-SNS-02-001-0012', productDescription: 'แพ็คเกจรายเดือน', saleUnit: 'แพ็คเกจ', costPrice: 1200 };
const planCtx = {
  actor: { id: 'USR-AE', role: 'ae', team: 'KA', teams: ['KA'] },
  customer: { id: 'CUS-1', name: 'บจก. สยามพิวรรธน์', approvalStatus: 'approved', isActive: true },
  owner: { ok: true, ownerId: 'USR-AE', ownerName: 'AE', team: 'KA', teams: ['KA'] },
  products: [PRD],
  zones: [{ id: 'ZN-1', siteId: 'ST-1', name: 'ล็อบบี้', isActive: true }, { id: 'ZN-2', siteId: 'ST-1', name: 'ห้องน้ำ', isActive: true }],
  sites: [{ id: 'ST-1', code: 'ST-1', name: 'สยามพารากอน', customerId: 'CUS-1', kind: 'customer', isActive: true }],
  todayIso: '2026-09-23',
};
/* ⭐ งวด PR-5 (แผน IMPL_PLAN_PR5 §5 แถว G16): ตัวสร้างแถวกลางพกเลขแพ็คของบรรทัด '1' (คูณ 1 = ยอดเดิมทุกสตางค์) — ผู้เรียกส่ง `packQty` เองเพื่อทับได้
   (ช่องว่าง = `packQty: ''`) · เลือกแพ็คเกจ (quoteLineFromProduct) ไม่แตะเลขแพ็คของแถวหมวด 02-001 */
const zoneFromProduct = (defaults) => emptyHistoricalZone(quoteLineFromProduct({ packQty: '1', ...defaults }, PRD));

test('⭐ R7: ยอดใบคิดได้ตั้งแต่ยังไม่มีแผน — ตัวเลขเท่าแผนของ server ทุกสตางค์ (สูตรใบเสนอราคา)', () => {
  /* ⭐ มติ 25/09: ส่วนลดท้ายใบเข้าสูตรด้วย (quoteTotals: ลดจากยอดหลังส่วนลดรายบรรทัด แล้ว VAT คิดจากยอดหลังหัก)
     ⇒ ยอดที่ฟอร์มคิดเองกับแผนต้องตรงกันทุกชุดของ (VAT × ส่วนลดท้ายใบ) — รวมเศษสตางค์ของ % และค่าว่าง = 0 */
  const DISCOUNTS = [
    { discountType: null, discountValue: '' },
    { discountType: 'percent', discountValue: '12.5' },
    { discountType: 'amount', discountValue: '1000.555' },
    { discountType: 'percent', discountValue: '' },
  ];
  for (const vatRate of [0, 7]) {
    for (const discount of DISCOUNTS) {
      const state = filledState({
        vatRate,
        ...discount,
        zones: [
          zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '163', rounds: '12', discountType: 'percent', discountValue: '7.5' }),
          zoneFromProduct({ zoneId: 'ZN-2', productId: 'PRD-1', qty: '54', rounds: '12', discountType: 'amount', discountValue: '100.555' }),
        ],
      });
      const view = historicalMoneyView(state, null);
      const plan = planHistoricalServiceOrder(historicalWizardBody(state, {}), planCtx);
      const label = `VAT ${vatRate} · ${JSON.stringify(discount)}`;
      assert.equal(view.ok, true, label);
      assert.equal(view.source, 'local');
      assert.deepEqual(
        [view.subtotal, view.discountAmount, view.vatAmount, view.totalAmount],
        [plan.header.subtotal, plan.header.discountAmount, plan.header.vatAmount, plan.header.totalAmount],
        `ต้องเป็นก้อนเดียวกับ server ไม่ใช่กฎชุดที่สอง · ${label}`,
      );
      assert.equal(view.discountAmount > 0, Boolean(discount.discountType && discount.discountValue), label);
    }
  }
  const state = filledState({
    zones: [
      zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '163', rounds: '12' }),
      zoneFromProduct({ zoneId: 'ZN-2', productId: 'PRD-1', qty: '41', rounds: '12' }),
    ],
    vatRate: 7,
  });
  const view = historicalMoneyView(state, null);
  assert.deepEqual([view.subtotal, view.vatAmount, view.totalAmount], [244800, 17136, 261936], 'ชุดตัวเลขของม็อก');

  /* มีแผนแล้วเชื่อแผนเสมอ (แผนคืนมาเฉพาะตอนไม่มี error ⇒ เงินผ่านด่านครบแล้ว) */
  const fromPlan = historicalMoneyView(state, { header: { subtotal: 1, vatAmount: 2, totalAmount: 3 } });
  assert.deepEqual(
    [fromPlan.source, fromPlan.subtotal, fromPlan.discountAmount, fromPlan.vatAmount, fromPlan.totalAmount],
    ['plan', 1, 0, 2, 3],
    'แผนที่ไม่มี discountAmount (รุ่นก่อน 25/09) = ไม่มีส่วนลด ไม่ใช่ undefined ที่กล่องสรุปอ่านเป็น NaN',
  );

  /* 🪤 แผนที่ยังมี error คืนบล็อกเงินเป็น 0 ทั้งก้อน — เชื่อมันคือพิมพ์ "฿0.00" ว่าเป็นยอดใบ
     (วันนี้เส้นพรีวิวไม่เคยคืนแผนแบบนั้น · ด่านนี้กันวันที่มันเปลี่ยน) */
  const errored = historicalMoneyView(state, {
    header: { subtotal: 0, vatAmount: 0, totalAmount: 0 },
    errors: [{ field: 'installments', message: 'ต้องมีงวดอย่างน้อย 1 งวด' }],
  });
  assert.equal(errored.source, 'local');
  assert.equal(errored.totalAmount, 261936, 'ต้องถอยไปคิดเองจากบรรทัดโซน ไม่ใช่เชื่อ 0 ของแผนที่ยังไม่ผ่าน');
});

/* ⭐ มติเจ้าของ 23/09: เซลล์ "จำนวนเงิน" ของขั้น ② (และยอดของแต่ละไซต์) ถามตัวตัดสินตัวเดียวกับยอดใบ
   ⇒ แถวที่เซลล์พูดขีด = แถวที่ทำให้ยอดใบยังคิดไม่ได้ · ผลรวมของแถว = ยอดรวมสินค้า/บริการของใบ */
/* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติเจ้าของ 08/10 ข้อ A1–A2 · แผน IMPL_PLAN_PR5 §5 แถว G16 / G2): เดิมตัวอย่างของเจ้าของคือแถวที่ไม่มี
   เลขแพ็ค (จำนวน 12 × 3,500 = 42,000) — วันนี้แถวเดียวกันพกเลขแพ็ค 1 (1 × 12 × 3,500 = 42,000 ยอดเดิมทุกสตางค์) และ 2 แพ็ค = 84,000
   · ไม่ได้คลายด่าน: ทุกเหตุเดิมของ "ยังคิดไม่ได้" ยังยึดอยู่ครบ และเพิ่มเหตุใหม่ (เลขแพ็คว่าง/ใช้ไม่ได้ — เทสต์ของงวด PR-5 ท้ายไฟล์) */
test('⭐ historicalZoneLineAmount: 1 × 12 × 3,500 = 42,000 · 2 แพ็ค = 84,000 · ยังคิดไม่ได้ = ขีด ไม่ใช่ 0 · ผลรวมแถว = ยอดรวมสินค้า/บริการ', () => {
  const OWNER_EXAMPLE = { ...PRD, id: 'PRD-35', costPrice: 3500 };
  const row = emptyHistoricalZone(quoteLineFromProduct({ zoneId: 'ZN-1', packQty: '1', qty: 12 }, OWNER_EXAMPLE));
  assert.deepEqual(historicalZoneLineAmount(row), { known: true, lineTotal: 42000 }, '1 แพ็ค × 12 เดือน × 3,500 (ยอดของ "1 ชุด × 12 เดือน" เดิม)');
  assert.deepEqual(historicalZoneLineAmount({ ...row, packQty: '2' }), { known: true, lineTotal: 84000 }, 'ตัวอย่างของเจ้าของ 08/10: 2 × 12 × 3,500');
  /* 🐞 รีวิว 23/09: จำนวน 1.5 / 0 เคยได้เหตุเดียวกับจำนวนว่าง ("เลือกแพ็คเกจ / ใส่จำนวน…ให้ครบ") ทั้งที่กรอกครบแล้ว —
     เหตุจริงโผล่ตอนกด "ถัดไป" เท่านั้น ⇒ ว่าง = ยังไม่ได้ใส่ (lines) · ผิดรูป = ใส่แล้วใช้ไม่ได้ (qty + ข้อความใต้ช่อง) */
  for (const [bad, reason] of [
    [{ ...row, qty: '' }, 'lines'], [{ ...row, qty: 1.5 }, 'qty'], [{ ...row, qty: 0 }, 'qty'], [{ ...row, qty: -3 }, 'qty'],
    [{ ...row, qty: 'abc' }, 'qty'], [{ ...row, productId: '' }, 'lines'],
    [{ ...row, unitPrice: '' }, 'lines'], [{ ...row, unitPrice: 0 }, 'price'],
  ]) {
    assert.deepEqual(historicalZoneLineAmount(bad), {
      known: false, lineTotal: null, reason, qtyNote: reason === 'qty' ? HISTORICAL_LINE_MESSAGES.qty : null,
    }, JSON.stringify(bad));
    /* ชุดเดียวกับที่ทำให้ยอดใบคิดไม่ได้ — เซลล์กับกล่องสรุปพูดตรงกัน และพูดเหตุเดียวกัน */
    const view = historicalMoneyView(filledState({ zones: [bad] }), null);
    assert.equal(view.ok, false, JSON.stringify(bad));
    assert.equal(view.reason, HISTORICAL_MONEY_UNKNOWN[reason], JSON.stringify(bad));
  }
  assert.ok(HISTORICAL_MONEY_UNKNOWN.qty.startsWith(HISTORICAL_LINE_MESSAGES.qty),
    'ข้อความเดียวกับที่แผนตีกลับตอนกด "ถัดไป" — ไม่ใช่คำที่สอง');
  assert.equal(historicalZoneLineAmount({ ...row, discountType: 'percent', discountValue: 10 }).lineTotal, 37800);
  assert.equal(historicalZoneLineAmount({ ...row, discountType: 'amount', discountValue: 50000 }).lineTotal, 0,
    'ส่วนลดเกินยอดตัดที่ยอดบรรทัด (quoteLineNet) — ไม่ติดลบ');
  assert.equal(historicalZoneLineAmount({ ...row, discountType: 'foo', discountValue: 10 }).lineTotal, 42000,
    'ชนิดที่ไม่รู้จัก = ไม่ลด ตามที่บันทึกจริง');

  const rows = [
    zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '163', discountType: 'percent', discountValue: '7.5' }),
    zoneFromProduct({ zoneId: 'ZN-2', productId: 'PRD-1', qty: '54', discountType: 'amount', discountValue: '100.555' }),
  ];
  const view = historicalMoneyView(filledState({ vatRate: 0, zones: rows }), null);
  const sum = rows.reduce((total, one) => total + historicalZoneLineAmount(one).lineTotal, 0);
  assert.equal(Math.round(sum * 100) / 100, view.subtotal);
});

test('⭐ R7: คิดยอดไม่ได้ ต้องตอบ null + เหตุที่จริง — ห้ามตอบ 0 (0 อ่านเหมือนใบยอด ฿0)', () => {
  const noVat = historicalMoneyView(filledState({ vatRate: null }), null);
  assert.equal(noVat.ok, false);
  assert.equal(noVat.totalAmount, null, 'ห้ามเป็น 0 — ใบยอด 0 บาทเป็นสถานะจริงที่ซ่อนทั้งขั้น ③');
  assert.equal(noVat.vatAmount, null);
  assert.equal(noVat.reason, HISTORICAL_MONEY_UNKNOWN.vat);
  /* ⭐ มติ 25/09: ยังไม่เลือก VAT แต่ยอดรวมสินค้า/บริการกับส่วนลดรู้แล้ว — กล่องสรุปของขั้น ② พูดสองแถวนั้นได้
     ตั้งแต่ก่อนเลือก VAT (ใบเสนอราคาพูดได้เสมอ) · `ok` ยังเท็จ ⇒ ขั้น ③/แถบสรุปไม่เชื่อ */
  assert.equal(noVat.subtotal, 244800, '204 × 1,200');
  assert.equal(noVat.discountAmount, 0);

  const noZones = historicalMoneyView(filledState({ zones: [] }), null);
  assert.equal(noZones.reason, HISTORICAL_MONEY_UNKNOWN.zones);

  /* จำนวนว่าง = ยังคิดไม่ได้ (ไม่ใช่ 1 แบบใบเสนอราคา) · ยังไม่เลือกแพ็คเกจ — "ใส่ให้ครบ" */
  for (const zone of [
    zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '' }),
    emptyHistoricalZone({ zoneId: 'ZN-1', qty: '12' }),
  ]) {
    const blank = historicalMoneyView(filledState({ zones: [zone] }), null);
    assert.equal(blank.ok, false);
    assert.equal(blank.totalAmount, null);
    assert.equal(blank.reason, HISTORICAL_MONEY_UNKNOWN.lines);
    assert.equal(blank.subtotal, null, 'บรรทัดยังไม่ครบ = ยอดรวมก็ยังไม่รู้ (ไม่ใช่ผลรวมของบรรทัดที่ครบ)');
  }
  /* ⭐ มติ 25/09: ขั้น ② เป็นตารางรายการ — เหตุพูดถึง "บรรทัด" ที่ตาเห็นในตาราง (บรรทัดใหม่อาจยังไม่มีโซน) */
  assert.match(HISTORICAL_MONEY_UNKNOWN.lines, /เลือกแพ็คเกจ \/ ใส่จำนวนของทุกบรรทัด/);
  /* 🐞 รีวิว 23/09: จำนวนไม่เต็ม/ศูนย์ ใส่ครบแล้ว — เหตุต้องเป็น "จำนวนต้องเป็นจำนวนเต็ม" ไม่ใช่ "ใส่ให้ครบ" */
  for (const qty of ['2.5', '0']) {
    const wrong = historicalMoneyView(filledState({ zones: [zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty })] }), null);
    assert.equal(wrong.ok, false);
    assert.equal(wrong.totalAmount, null);
    assert.equal(wrong.reason, HISTORICAL_MONEY_UNKNOWN.qty, qty);
  }
  /* แพ็คเกจยังไม่ตั้งราคา = คิดไม่ได้ พร้อมเหตุของมันเอง (ไม่ใช่ยอด 0) */
  const unpriced = historicalMoneyView(filledState({
    zones: [emptyHistoricalZone(quoteLineFromProduct({ zoneId: 'ZN-1', qty: '12' }, { ...PRD, costPrice: null }))],
  }), null);
  assert.equal(unpriced.ok, false);
  assert.equal(unpriced.reason, HISTORICAL_MONEY_UNKNOWN.price);

  /* ใบยอด 0 บาทของจริง (ส่วนลดเต็มจำนวน) ยังต้องตอบได้ว่า "รู้แล้วว่าเป็น 0" */
  const zero = historicalMoneyView(filledState({
    zones: [zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '1', discountType: 'percent', discountValue: 100 })],
  }), null);
  assert.equal(zero.ok, true);
  assert.equal(zero.totalAmount, 0);
});

/* ⭐ มติ 25/09 (รื้อขั้น ③): ห่วงโซ่ของงวด — ช่วงต่อจากงวดก่อน · งวดสุดท้ายรับยอดที่เหลือและถึงวันสิ้นสุดสัญญา */
test('⭐ ห่วงโซ่งวด: ช่วงเริ่มต่อจากงวดยกมา/งวดก่อน · งวดสุดท้ายรับยอดที่เหลือ · เลขงวดนับงวดยกมาเป็นงวดที่ 1', () => {
  const two = filledState({
    installments: [
      emptyHistoricalInstallment({ label: 'ต.ค.', amount: '20000', dueDate: '2026-10-01', coversTo: '2026-10-31' }),
      emptyHistoricalInstallment({ label: 'พ.ย.–ธ.ค.', amount: '1', dueDate: '2026-11-01', coversTo: '2026-11-15' }),
    ],
  });
  const chain = intakeForm.historicalInstallmentChain(two, { totalAmount: 261936, todayIso: '2026-10-15' });
  assert.equal(chain.mode, 'part');
  assert.equal(chain.chainStart, '2026-10-01', 'ถัดจากงวดยกมา (ครอบถึง 30/09)');
  assert.equal(chain.remaining, 65484);
  assert.deepEqual(chain.rows.map((row) => [row.seq, row.coversFrom, row.coversTo, row.amount, row.last]), [
    [2, '2026-10-01', '2026-10-31', 20000, false],
    [3, '2026-11-01', '2026-12-31', 45484, true],
  ], 'งวดสุดท้าย: ยอด = 65,484 − 20,000 · ครอบถึงวันสิ้นสุดสัญญา (ค่าที่พิมพ์ในแถวนั้นไม่ถูกใช้)');
  assert.deepEqual(chain.rows.map((row) => row.overdue), [true, false]);
  assert.equal(chain.overflow, false);

  const over = intakeForm.historicalInstallmentChain(filledState({
    installments: [
      emptyHistoricalInstallment({ label: 'ก', amount: '70000', dueDate: '2026-10-01', coversTo: '2026-10-31' }),
      emptyHistoricalInstallment({ label: 'ข', dueDate: '2026-11-01' }),
    ],
  }), { totalAmount: 261936 });
  assert.equal(over.overflow, true, 'งวดอื่นรวมกันเกินยอดที่ต้องเก็บ');
  assert.equal(over.rows[1].amount, -4516);

  const none = intakeForm.historicalInstallmentChain(filledState({ hasOpening: false }), { totalAmount: 261936 });
  assert.deepEqual([none.chainStart, none.remaining, none.rows[0].seq, none.rows[0].coversFrom], ['2026-01-01', 261936, 1, '2026-01-01']);
  const unknown = intakeForm.historicalInstallmentChain(filledState(), { totalAmount: null });
  assert.equal(unknown.remaining, null, 'ไม่รู้ยอดใบ = ไม่รู้ยอดงวดสุดท้าย (ห้ามเดา 0)');
  assert.equal(unknown.rows[0].amount, null);
});

test('⭐ ห่วงโซ่งวด: จ่ายครบทั้งใบ = งวดยกมาเท่ายอดใบ ครอบเต็มสัญญา · เหตุที่ยังเริ่มงวดไม่ได้พูดช่องที่ต้องกรอก', () => {
  const full = intakeForm.historicalInstallmentChain(filledState({ openingFull: true }), { totalAmount: 261936 });
  assert.deepEqual([full.mode, full.opening.amount, full.opening.coversTo, full.rows.length, full.remaining],
    ['full', 261936, '2026-12-31', 0, 0], 'แถวงวดที่ค้างใน state ถูกเมิน — จ่ายครบไม่มีงวดต้องเก็บ');
  const noTo = intakeForm.historicalInstallmentChain(filledState({ opening: { amount: '1000', coversTo: '' } }), { totalAmount: 261936 });
  assert.match(noTo.startReason, /กรอก “ครอบบริการ ถึง” ของเงินที่เก็บแล้วก่อน/);
  const atEnd = intakeForm.historicalInstallmentChain(filledState({ opening: { amount: '1000', coversTo: '2026-12-31' } }), { totalAmount: 261936 });
  assert.match(atEnd.startReason, /ครอบถึงวันสิ้นสุดสัญญาแล้ว/);
  const noDates = intakeForm.historicalInstallmentChain(filledState({ hasOpening: false, contract: { ...CONTRACT, endDate: '' } }), {});
  assert.equal(noDates.startReason, 'กรอกวันเริ่ม–วันสิ้นสุดสัญญาในขั้น ① ก่อน');
});

test('⭐ body ส่งตามห่วงโซ่: จ่ายครบ = งวดยกมาเท่ายอดใบ ไม่มีงวด · งวดสุดท้ายส่งยอดที่เหลือ · ช่วงเริ่มคิดให้', () => {
  const full = historicalWizardBody(filledState({ openingFull: true }), { totalAmount: 261936 });
  assert.deepEqual([full.opening.amount, full.opening.coversTo, full.installments.length], ['261936.00', '2026-12-31', 0]);
  const part = historicalWizardBody(filledState({
    installments: [
      emptyHistoricalInstallment({ label: 'ต.ค.', amount: '20000', dueDate: '2026-10-01', coversTo: '2026-10-31' }),
      emptyHistoricalInstallment({ label: 'ที่เหลือ', amount: '999', dueDate: '2026-11-01', coversTo: '2026-11-02' }),
    ],
  }), { totalAmount: 261936 });
  assert.deepEqual(part.installments.map((row) => [row.amount, row.coversFrom, row.coversTo]), [
    ['20000.00', '2026-10-01', '2026-10-31'],
    ['45484.00', '2026-11-01', '2026-12-31'],
  ]);
  /* ไม่ส่งยอดใบ = คิดจากฟอร์มด้วยสูตรเดียวกับ server (fixture: 261,936) */
  assert.equal(historicalWizardBody(filledState(), {}).installments[0].amount, '65484.00');
});

/* 🔴 **กระจกวันสัญญาที่ลืม `editing`** — แผนฝั่ง server ทำให้ "สัญญาสิ้นสุดไปแล้ว" เป็น **คำเตือน**
   เมื่อ `ctx.editing` (มติข้อ 9 กันเฉพาะใบที่คีย์ใหม่) · กระจกฝั่งจอที่ยังบล็อกอยู่ = ทางตันตัวเดิม
   ย้ายมาอยู่ฝั่งจอแทน: server ยอมรับ PATCH แล้ว แต่ "ถัดไป" ไม่เดินและปุ่มบันทึกเด้งกลับขั้น ① */
test('⭐ สัญญาที่สิ้นสุดไปแล้ว: ใบใหม่ = ด่าน · ใบที่มีอยู่แล้ว = คำเตือน (ตรงกับ ctx.editing ของแผน)', () => {
  const lapsed = { startDate: '2025-01-01', endDate: '2025-12-31' };
  const at = (options) => historicalContractDateIssues({ contract: lapsed }, { todayIso: '2026-09-23', ...options });
  assert.deepEqual(at({}), [
    { field: 'contract.endDate', message: CONTRACT_DATE_MESSAGES.endBeforeToday, live: true },
  ], 'ใบใหม่ยังติดด่านเหมือนเดิม');
  assert.deepEqual(at({ editing: true }), [], 'ใบที่มีอยู่แล้วต้องไม่ติดด่าน');

  const warn = historicalContractDateWarnings({ contract: lapsed }, { todayIso: '2026-09-23', editing: true });
  assert.deepEqual(warn, [
    { field: 'contract.endDate', message: CONTRACT_DATE_MESSAGES.endBeforeTodayEditing },
  ], 'ไม่บล็อกแล้วก็ยังต้องบอก ไม่ใช่เงียบ');
  assert.deepEqual(
    historicalContractDateWarnings({ contract: lapsed }, { todayIso: '2026-09-23' }), [],
    'ใบใหม่ไม่มีคำเตือนข้อนี้ — มันเป็น error ของมันอยู่แล้ว',
  );
  assert.deepEqual(
    historicalContractDateWarnings({ contract: { startDate: '2026-01-01', endDate: '2025-12-31' } },
      { todayIso: '2026-09-23', editing: true }),
    [], '"ก่อนวันเริ่ม" เป็น error ที่ชนะข้อนี้ — ช่องเดียวห้ามขึ้นสองเหตุผล',
  );
});

test('⭐ ทางตันของใบที่ถูกตีกลับหลังสัญญาหมดอายุ ต้องไม่กลับมา (ทั้ง "ถัดไป" และปุ่มบันทึก)', () => {
  const lapsed = { ...CONTRACT, startDate: '2025-01-01', endDate: '2025-12-31' };
  const base = {
    role: 'ac', userId: 'USR-AC', contractFileCount: 1, evidenceFileCount: 1, todayIso: '2026-09-23',
  };
  /* งวดของใบต้องอยู่ในช่วงสัญญาของใบเอง (ตัวตรวจขั้น ③ ของจอตรวจช่วงด้วยแล้ว — มติ 25/09) */
  const lapsedMoney = {
    opening: { amount: '196452', coversTo: '2025-09-30', paidOn: '2025-09-22', note: '' },
    installments: [emptyHistoricalInstallment({ label: 'งวด ต.ค.–ธ.ค. 2025', amount: '65484', dueDate: '2025-10-01' })],
  };
  const editing = filledState({ orderId: 'SO-1', status: 'rejected', contract: lapsed, ...lapsedMoney });
  const issues = historicalWizardLocalIssues(editing, base);
  assert.equal(issues.some((issue) => issue.field === 'contract.endDate'), false);
  assert.equal(historicalNextBlock(issues, 'contract').blocked, false, 'ปุ่ม "ถัดไป" ต้องเดินได้');
  assert.equal(historicalDuplicateGate({ localIssues: issues }).gated, false, 'ปุ่มบันทึกต้องไม่ติดด่าน');

  /* ใบใหม่ที่สัญญาสิ้นสุดไปแล้วยังต้องติดเหมือนเดิม (มติข้อ 9) */
  const fresh = historicalWizardLocalIssues(filledState({ contract: lapsed, ...lapsedMoney }), base);
  assert.deepEqual(fresh.map((issue) => issue.field), ['contract.endDate']);
  assert.equal(historicalNextBlock(fresh, 'contract').blocked, true);
});

/* 🐞 กติกาวันสิ้นเดือนของ `contractMonths` เคยแคบไปหนึ่งกรณี: 31 ม.ค.–30 เม.ย. ตอบ null (เดิมตอบ 3)
   ⇒ ลูกค้าที่สัญญาเริ่มวันที่ 31 เสียปุ่มลัดยอดโซนและชุดแบ่งงวดทั้งใบโดยไม่มีอะไรบอกว่าทำไม */
test('⭐ วันสิ้นเดือน: 31 ที่ตกเดือน 30 วัน = สิ้นเดือนนั้น · ที่ตก ก.พ. ยังตอบ null', () => {
  assert.equal(contractMonths('2026-01-31', '2026-04-30'), 3, '31 ม.ค. + 3 เดือน = สิ้น เม.ย.');
  assert.equal(contractMonths('2026-03-31', '2026-04-30'), 1, '31 มี.ค. + 1 เดือน = สิ้น เม.ย.');
  assert.equal(contractMonths('2026-01-31', '2026-11-30'), 10);
  assert.equal(contractMonths('2026-01-31', '2026-12-30'), 11, 'ธ.ค. มี 31 วัน ⇒ ไม่ล้น (ขอบปกติ)');
  /* ก.พ. ล้น 2–3 วัน ⇒ ยังกำกวม ⇒ ถามผู้คีย์ดีกว่าเดาแทนเขาในเรื่องเงิน */
  assert.equal(contractMonths('2026-01-31', '2026-02-28'), null);
  assert.equal(contractMonths('2026-01-31', '2026-03-02'), null);
  assert.equal(contractMonths('2028-01-31', '2028-02-29'), null, 'ปีอธิกสุรทินก็ยังกำกวมเหมือนกัน');
  assert.equal(contractMonths('2028-01-30', '2028-02-29'), null, 'วันที่ 30 ตก ก.พ. อธิกสุรทิน = ไม่รับ');
  /* ขอบที่ลงตัวอยู่แล้วต้องไม่เปลี่ยนคำตอบ */
  assert.equal(contractMonths('2026-01-01', '2026-12-31'), 12);
  assert.equal(contractMonths('2026-01-31', '2026-03-30'), 2);
  assert.equal(contractSpan('2026-01-31', '2026-04-30').months, 3);
  assert.equal(contractSpan('2026-01-31', '2026-04-30').partial, false);
});

/* 🐞 **R10 — โซนที่ใบผูกไว้แต่ทะเบียนไม่มีให้เห็น** (ไซต์ถูกปิดใช้งาน · ไซต์ถูกโอนไปลูกค้ารายอื่น ·
   โซนถูกลบ) ⇒ ไม่มีแถวให้ถอนติ๊ก ⇒ `state.zones` ลดลงไม่ได้เลย ⇒ ใบนั้นแก้ไม่ได้อีก */
test('⭐ R10: โซนกำพร้าถูกนับมาบอก แยกจาก "ถูกคำค้นซ่อน"', () => {
  const sites = [{ id: 'ST-1', code: 'ST-1044', name: 'สาขาพระราม 9' }];
  const zonesBySite = { 'ST-1': [{ id: 'ZN-1', code: 'Z-1044-01', name: 'ทางเข้าหลัก' }] };

  const gone = historicalZoneBrowser({ sites, zonesBySite, pickedZoneIds: ['ZN-1', 'ZN-DEAD'] });
  assert.deepEqual(gone.orphans, ['ZN-DEAD'], 'โซนที่ทะเบียนไม่มี ต้องถูกยกมาให้จอวาดปุ่มถอด');

  /* ถูกคำค้นซ่อน ≠ กำพร้า — มันยังอยู่ในทะเบียน แค่ไม่ตรงคำค้น */
  const searched = historicalZoneBrowser({
    sites, zonesBySite, query: 'ไม่มีทางตรง', pickedZoneIds: ['ZN-1'],
  });
  assert.deepEqual(searched.orphans, []);
  assert.equal(searched.hiddenPicked, 1);

  /* ระหว่างโหลด/โหลดพัง ยังตัดสินไม่ได้ — ไม่งั้นทุกโซนของใบขึ้นแดงชั่วครู่ทุกครั้งที่เปิดฟอร์ม */
  assert.deepEqual(
    historicalZoneBrowser({ sites: [], zonesBySite: {}, pickedZoneIds: ['ZN-1'], ready: false }).orphans,
    [],
  );
  assert.deepEqual(historicalZoneBrowser({}).orphans, []);
});

/* 🐞 **N1 (สูง · ของเดิมทำลายข้อมูล)** — `orphans` เคยสร้างจากทุกไซต์โดยไม่ดู `siteErrors` เลย
   ⇒ ไซต์เดียวอ่านโซนไม่สำเร็จ (เน็ตกระตุก · 500 ชั่วคราว) = ทุกโซนของไซต์นั้นขึ้นก้อน
   "โซนกำพร้า" พร้อมปุ่ม **ถอดโซนนี้ออกจากใบ** ⇒ ผู้คีย์ทำตามที่จอสั่งแล้วลบบรรทัดจริงของใบ
   ⇒ กำพร้าได้เฉพาะ "อ่านทะเบียนครบแล้วยังหาไม่เจอ" · มีไซต์ที่อ่านไม่ได้ = ตอบ `unresolved` */
test('⭐ N1: ไซต์เดียวอ่านทะเบียนไม่ได้ ⇒ โซนที่หาไม่เจอเป็น "ยังอ่านไม่ได้" ไม่ใช่ "กำพร้า"', () => {
  const sites = [
    { id: 'ST-1', code: 'ST-1044', name: 'สาขาพระราม 9' },
    { id: 'ST-2', code: 'ST-1045', name: 'สาขาบางนา' },
  ];
  /* ไซต์ที่พังถูกตั้งเป็น [] เหมือนที่จอทำจริง (loadSiteZones คืน zones: [] พร้อม error) */
  const zonesBySite = { 'ST-1': [{ id: 'ZN-1', code: 'Z-1044-01', name: 'ทางเข้าหลัก' }], 'ST-2': [] };
  const picked = ['ZN-1', 'ZN-9'];

  const broken = historicalZoneBrowser({
    sites, zonesBySite, pickedZoneIds: picked,
    siteErrors: { 'ST-2': 'โหลดโซนของไซต์ ST-1045 ไม่สำเร็จ' },
  });
  assert.deepEqual(broken.orphans, [], 'ห้ามเรียกว่ากำพร้า — ปุ่มถอดของก้อนนั้นลบบรรทัดจริง');
  assert.deepEqual(broken.unresolved, ['ZN-9'], 'ต้องยกมาบอกในกองที่มีแต่ปุ่มลองอ่านใหม่');
  /* โซนที่อยู่ในไซต์ที่อ่านสำเร็จยังต้องไม่ถูกลากมาด้วย (มันมีแถวให้ถอนติ๊กอยู่แล้ว) */
  assert.equal(broken.unresolved.includes('ZN-1'), false);

  /* กดลองอีกครั้งแล้วอ่านผ่าน (ไม่มี error เหลือ) ⇒ ตัดสินได้ว่าหายจริง ⇒ ปุ่มถอดกลับมา */
  const healed = historicalZoneBrowser({ sites, zonesBySite, pickedZoneIds: picked });
  assert.deepEqual(healed.orphans, ['ZN-9']);
  assert.deepEqual(healed.unresolved, []);

  /* ค่าว่าง/undefined ใน siteErrors ไม่ใช่ "พัง" — retrySite เขียน undefined ทับตอนอ่านผ่าน */
  const cleared = historicalZoneBrowser({
    sites, zonesBySite, pickedZoneIds: picked, siteErrors: { 'ST-2': undefined, 'ST-1': '' },
  });
  assert.deepEqual(cleared.orphans, ['ZN-9']);
  assert.deepEqual(cleared.unresolved, []);

  /* ยังโหลดไม่เสร็จ = ยังไม่ตัดสินทั้งสองกอง */
  const loading = historicalZoneBrowser({ sites, zonesBySite, pickedZoneIds: picked, ready: false });
  assert.deepEqual(loading.orphans, []);
  assert.deepEqual(loading.unresolved, []);
  assert.deepEqual(historicalZoneBrowser({}).unresolved, []);
});

// ── รีวิว/UAT 23/09 รอบ "ไม่ต่างจากใบเสนอราคา": แถวใหม่ · ความกว้าง · ราคาของแผน · กล่องสรุป · บรรทัดของตาราง ──

/* 🐞 แถวที่ติ๊กโซนแล้วแต่ยังไม่เลือกแพ็คเกจ (ทางปกติเมื่อ "ใช้แพ็คเกจเดียวกันทุกโซน" ยังว่าง) ไม่มี `_lineKind`
   ⇒ เซลล์เปิดดรอปดาวน์หน่วยให้เลือก ทั้งที่บรรทัดสินค้าใหม่ของใบเสนอราคาล็อกเป็น "หน่วย: ชิ้น"
   และหน่วยที่เลือก (เช่น "ชุด") ถูกแพ็คเกจทับทิ้งเงียบ ๆ · โหลดใบมาแก้ก็ต้องได้แถวรูปเดียวกัน */
test('⭐ แถวโซน = บรรทัดสินค้าใหม่ของใบเสนอราคา (`_lineKind: product` · หน่วยตั้งต้น) ทั้งตอนติ๊กและตอนโหลดใบมาแก้', () => {
  const fresh = emptyHistoricalZone({ zoneId: 'ZN-1', siteId: 'ST-1' });
  assert.equal(fresh._lineKind, 'product');
  assert.equal(fresh.unit, 'ชิ้น', 'หน่วยตั้งต้นของบรรทัดสินค้าใหม่ในใบเสนอราคา (DEFAULT_SALE_UNIT)');
  assert.equal(fresh.unitPrice, '');
  assert.equal(fresh.qty, '', 'จำนวนเริ่มที่ว่าง — ข้อยกเว้นที่ตั้งใจ (ว่าง = ตีกลับ ไม่ใช่ 1)');
  const hydrated = wizardStateFromOrder({
    id: 'SO-1', status: 'draft',
    lines: [{ serviceZoneId: 'ZN-1', productId: 'PRD-1', fgCode: 'FG-1', unit: 'แพ็คเกจ', unitPrice: 3500, qty: 12, sortOrder: 0 }],
  });
  assert.equal(hydrated.zones[0]._lineKind, 'product');
  assert.equal(hydrated.zones[0].unit, 'แพ็คเกจ');
});

/* 🐞 วัดจริง 23/09: รางขั้น + แถบสรุป 330px ⇒ เนื้อขั้น 816px (จอ 1440) · 866px (จอ 1920) — ตารางรายการของใบเสนอราคา
   พับเป็นการ์ดต่อบรรทัดเมื่อกล่องแคบกว่า 900 ⇒ ขั้นที่วาดตารางรายการ (② แก้ไข · ④ ฝั่งอ่าน) ต้องไม่มีแถบสรุป */
test('⭐ ไม่มีแถบสรุปข้างขวาในขั้นไหนแล้ว — ① ย้ายขึ้นหัวเอกสาร · ③ อยู่ในกล่องสรุปท้ายตารางงวด (มติ 25/09)', () => {
  assert.deepEqual([...HISTORICAL_FULL_WIDTH_STEPS], [...HISTORICAL_WIZARD_STEP_ORDER]);
  assert.equal(intakeForm.historicalStepShowsAside, undefined, 'ตัวตัดสินรายขั้นถูกถอด — ไม่มีขั้นไหนต้องถามแล้ว');
});

/* 🐞 แผนอ่านราคาจากทะเบียนตอนกดตรวจ แต่แถวถือราคาที่เติมตอนเลือกแพ็คเกจ (ลิสต์แคช 2 นาที · ใบที่ถูกตีกลับ
   แล้วเปิดใหม่) ⇒ เซลล์ "จำนวนเงิน" กับยอดไซต์พูดราคาเก่า ขณะที่ยอดใบ/ขั้น ③/④ พูดราคาของแผน = จอเดียวสองตัวเลข */
test('⭐ ราคา/หน่วยของแผนไหลกลับลงแถวบนจอ — เซลล์ ยอดไซต์ และยอดใบพูดเลขเดียวกันหลังตรวจ', () => {
  const stale = filledState({
    vatRate: 7,
    zones: [
      emptyHistoricalZone({ ...zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '12' }), unitPrice: 1000 }),
      emptyHistoricalZone({ ...zoneFromProduct({ zoneId: 'ZN-2', productId: 'PRD-1', qty: '5' }), unit: 'ชิ้น' }),
    ],
    installments: [], hasOpening: false,
  });
  const plan = planHistoricalServiceOrder(historicalWizardBody(stale, {}), planCtx);
  const cleanPlan = { ...plan, errors: [] };   // เส้นพรีวิวคืนแผนเฉพาะตอนไม่มี error
  assert.notEqual(historicalZoneLineAmount(stale.zones[0]).lineTotal, cleanPlan.lines[0].lineTotal, 'ก่อนแก้: เซลล์พูดราคาเก่า');

  const synced = historicalZonesWithPlanPrices(stale.zones, cleanPlan);
  assert.notEqual(synced, stale.zones);
  assert.deepEqual(synced.map((row) => [row.unit, row.unitPrice]), [['แพ็คเกจ', 1200], ['แพ็คเกจ', 1200]]);
  assert.deepEqual(synced.map((row) => [row.key, row.qty, row.zoneId]), stale.zones.map((row) => [row.key, row.qty, row.zoneId]),
    'แตะแค่หน่วยกับราคา — ช่องที่ผู้คีย์กรอกไม่ขยับ');
  const cells = synced.map((row) => historicalZoneLineAmount(row).lineTotal);
  assert.deepEqual(cells, cleanPlan.lines.map((line) => line.lineTotal), 'เซลล์ "จำนวนเงิน" = บรรทัดของแผน');
  assert.equal(cells.reduce((sum, value) => sum + value, 0), cleanPlan.header.subtotal, 'ผลรวมเซลล์ = ยอดรวมสินค้า/บริการของแผน');

  /* ไม่มีอะไรเปลี่ยน = อ้างอิงเดิม (ผู้เรียกใช้ !== ตัดสินว่าจะตั้ง state/อ่านทะเบียนใหม่ไหม) */
  assert.equal(historicalZonesWithPlanPrices(synced, cleanPlan), synced);
  /* แผนที่ยังมี error ไม่ถูกเชื่อ · ไม่มีแผน · แพ็คเกจไม่ตรงกับบรรทัดของแผน (ผู้คีย์เปลี่ยนไปแล้ว) = ไม่แตะ */
  assert.equal(historicalZonesWithPlanPrices(stale.zones, { ...cleanPlan, errors: [{ field: 'x', message: 'y' }] }), stale.zones);
  assert.equal(historicalZonesWithPlanPrices(stale.zones, null), stale.zones);
  const switched = [{ ...stale.zones[0], productId: 'PRD-9' }];
  assert.equal(historicalZonesWithPlanPrices(switched, cleanPlan), switched);
  /* ราคาในแผนเป็นศูนย์ (ยังไม่ตั้งราคา) ไม่เขียนทับ — แผนแบบนั้นมี error อยู่แล้ว แต่ตัวนี้ไม่ฝากความถูกไว้กับข้อนั้น */
  const unpriced = { ...cleanPlan, lines: cleanPlan.lines.map((line) => ({ ...line, unitPrice: 0 })) };
  assert.equal(historicalZonesWithPlanPrices(stale.zones, unpriced), stale.zones);
});

/* ⭐ กล่องสรุปท้ายตารางของขั้น ② และ ④ อ่านตัวเดียวกัน — ป้ายของใบเสนอราคา · ยังไม่รู้ยอด = ขีด (ห้าม 0.00) */
test('⭐ historicalTotalsView: ป้ายท้ายตารางของใบเสนอราคา · VAT บอกตัวเลือกของใบ · ไม่รู้ยอด = ขีด', () => {
  const known = historicalTotalsView({ ok: true, subtotal: 42000, vatAmount: 2940, totalAmount: 44940 }, 7);
  assert.deepEqual(known.rows.map((row) => row.id), ['subtotal', 'vat']);
  assert.equal(known.rows[0].label, 'ยอดรวมสินค้า/บริการ');
  assert.equal(known.rows[1].label, `ภาษีมูลค่าเพิ่ม (${QUOTE_VAT_OPTIONS.find((o) => o.value === 7).label})`);
  assert.match(known.rows[0].value, /42,000\.00/);
  assert.match(known.rows[1].value, /2,940\.00/);
  assert.match(known.grandTotal, /44,940\.00/);
  const included = historicalTotalsView({ ok: true, subtotal: 42000, vatAmount: 0, totalAmount: 42000 }, 0);
  assert.equal(included.rows[1].label, `ภาษีมูลค่าเพิ่ม (${QUOTE_VAT_OPTIONS.find((o) => o.value === 0).label})`);
  assert.equal(included.rows[1].value, null, 'รวม VAT แล้ว = แถว VAT เป็นขีด เหมือนท้ายตารางใบเสนอราคา');
  const unknown = historicalTotalsView({ ok: false, subtotal: null, vatAmount: null, totalAmount: null }, null);
  assert.equal(unknown.rows[1].label, 'ภาษีมูลค่าเพิ่ม', 'ยังไม่เลือก VAT = ไม่เดาตัวเลือก');
  assert.deepEqual(unknown.rows.map((row) => row.value), [null, null]);
  assert.equal(unknown.grandTotal, '—');
  /* ⭐ มติ 25/09: กล่องสรุปของขั้น ② เป็นกล่องแบบแก้ได้ (`QuoteLineTotalsEditor`) — อ่าน `values` ชุดเดียวกับแถว */
  assert.deepEqual(unknown.values, { subtotal: null, discount: null, afterDiscount: null, vat: null, total: null });
  assert.deepEqual(known.values, {
    subtotal: '฿42,000.00', discount: null, afterDiscount: null, vat: '฿2,940.00', total: '฿44,940.00',
  });
  assert.equal(included.values.vat, null);
});

/* ⭐ บรรทัดของตารางรายการ — ชื่อจุดแบบที่แผนเขียนลงบรรทัด · ปุ่มลบ = ลบบรรทัด
   ⭐ มติ 25/09: ชื่อบรรทัดของโปรแกรมอ่านหน้าจอเป็น "รายการ N" เสมอ (คำเดียวกับใบเสนอราคา · เลขเดียวกับคอลัมน์ "#" ·
      ป้ายเดียวกับที่แผนใช้นำ error) — ของเดิม "รายการของโซน <ชื่อ>" พูดไม่ได้กับบรรทัดใหม่ที่ยังไม่เลือกโซน
   🔴 N1: ยังอ่านทะเบียนไม่ครบ/กำลังโหลด = ลบไม่ได้ (ยังไม่รู้ว่าหายจริงไหม) · กำพร้าจริง = ลบได้ (R10) */
test('⭐ historicalZoneLines: ไซต์ · โซนใต้คำอธิบาย · ลำดับตามใบ · ปุ่มลบปิดเฉพาะตอนยังตัดสินไม่ได้', () => {
  const sites = [{ id: 'ST-1', code: 'ST-1', name: 'สยามพารากอน' }, { id: 'ST-2', code: 'ST-2', name: 'เซ็นทรัลเวิลด์' }];
  const zonesBySite = { 'ST-1': [{ id: 'ZN-1', name: 'ล็อบบี้' }], 'ST-2': [{ id: 'ZN-2', name: 'ห้องน้ำ' }] };
  const zones = [emptyHistoricalZone({ zoneId: 'ZN-2' }), emptyHistoricalZone({ zoneId: 'ZN-1' }), emptyHistoricalZone({ zoneId: 'ZN-X' })];

  const ok = historicalZoneLines({ zones, sites, zonesBySite, ready: true });
  assert.deepEqual(ok.map((line) => line.index), [0, 1, 2]);
  assert.deepEqual(ok.map((line) => line.point), ['ST-2 เซ็นทรัลเวิลด์ · ห้องน้ำ', 'ST-1 สยามพารากอน · ล็อบบี้', null]);
  assert.deepEqual(ok.map((line) => line.name), ['รายการ 1', 'รายการ 2', 'รายการ 3']);
  assert.deepEqual(ok.map((line) => line.site?.id || null), ['ST-2', 'ST-1', null]);
  assert.match(ok[2].note, /ZN-X — ไม่อยู่ในทะเบียนที่โหลดมา/);
  assert.equal(ok[0].note, null);
  assert.deepEqual(ok.map((line) => line.removable), [true, true, true], 'กำพร้าจริงถอดได้ (R10)');

  const blind = historicalZoneLines({ zones, sites, zonesBySite, siteErrors: { 'ST-2': 'พัง' }, ready: true });
  assert.equal(blind[2].removable, false, 'N1: ยังมีไซต์ที่อ่านไม่ได้ = ห้ามลบบรรทัดที่หาไม่เจอ');
  assert.match(blind[2].removeTitle, /ลองอ่านไซต์ที่พังอีกครั้ง/);
  assert.match(blind[2].note, /ZN-X — ยังอ่านทะเบียนไม่ได้/);
  assert.equal(blind[0].removable, true, 'บรรทัดที่หาเจอแล้วถอดได้ตามปกติ');

  const loading = historicalZoneLines({ zones, sites: [], zonesBySite: {}, ready: false });
  assert.deepEqual(loading.map((line) => line.removable), [false, false, false]);
  assert.ok(loading.every((line) => line.note === 'กำลังโหลดทะเบียนไซต์…'));
});

/* ⭐ มติ 25/09: บรรทัดใหม่จากปุ่ม "เพิ่มรายการ" ยังไม่มีโซน — **ไม่ใช่ของที่หาย** ⇒ ไม่มีเหตุค้าง และลบได้เสมอ
   🪤 ถ้าตัวตัดสินอ่าน "ไม่มีโซน" เป็น "หาโซนไม่เจอ": ระหว่างโหลด/ไซต์พัง บรรทัดที่เพิ่งกดเพิ่มจะลบไม่ได้
      (ปุ่มลบปิดด้วยเหตุ N1 ที่ไม่เกี่ยวกับมัน) และขึ้นเหตุ " — ไม่อยู่ในทะเบียน" ที่มีแต่ขีดนำหน้า */
test('⭐ historicalZoneLines: บรรทัดที่ยังไม่เลือกโซน = ไม่มีเหตุ · ลบได้ แม้ทะเบียนกำลังโหลดหรือมีไซต์ที่พัง', () => {
  const zones = [emptyHistoricalZone(), emptyHistoricalZone({ zoneId: 'ZN-9' })];
  for (const options of [
    { sites: [], zonesBySite: {}, ready: false },
    { sites: [{ id: 'ST-1' }], zonesBySite: { 'ST-1': [] }, siteErrors: { 'ST-1': 'พัง' }, ready: true },
    { sites: [{ id: 'ST-1' }], zonesBySite: { 'ST-1': [] }, ready: true },
  ]) {
    const [fresh, bound] = historicalZoneLines({ zones, ...options });
    assert.deepEqual(
      [fresh.note, fresh.point, fresh.removable, fresh.removeTitle, fresh.name],
      [null, null, true, null, 'รายการ 1'],
      JSON.stringify(options),
    );
    assert.ok(bound.note, 'บรรทัดที่ผูกโซนไว้แต่หาไม่เจอยังต้องบอกเหตุ');
  }
});

// ── ⑥ มติเจ้าของ 25/09: ขั้น ② = ตารางรายการของใบเสนอราคาตารางเดียว + ไซต์ · โซนในบรรทัด · ส่วนลดท้ายใบ · VAT ในกล่องสรุป ──
//
// 🐞 ที่มา (ของเดิมกลับหัวกับใบเสนอราคา): ติ๊กโซนบนการ์ดไซต์นอกตารางก่อนบรรทัดถึงเกิด · โซนในบรรทัดเป็นตัวหนังสือเปลี่ยนไม่ได้ ·
//    ถอนติ๊ก = บรรทัดหายพร้อมจำนวน/ส่วนลดไม่ถาม · error เดียวกันขึ้นสามที่และค้างแม้แก้แล้ว · ช่อง "ใช้แพ็คเกจเดียวกันทุกโซน"
//    เททับทุกบรรทัดเงียบ ๆ · ใบย้อนหลังไม่มีส่วนลดท้ายใบ ("ส่วนลดรายบรรทัด รายใบก็ควรครบ")

/* 🐞 ช่อง "ใช้แพ็คเกจเดียวกันทุกโซน" ไม่บันทึกอะไรของตัวเอง แต่ **เททับแพ็คเกจของทุกบรรทัดที่มีอยู่เงียบ ๆ** และตอนเปิดแก้ใบ
   อ่านค่าจากบรรทัดแรก (ใบที่แต่ละบรรทัดใช้คนละแพ็คเกจโชว์เหมือนใช้แพ็คเกจเดียว) ⇒ มติ 25/09 ถอดทั้งช่องและ state
   (งานเดียวที่ช่องนั้นตั้งใจทำย้ายไปหน้าต่าง "เพิ่มหลายโซน" ซึ่ง **เพิ่มบรรทัดใหม่อย่างเดียว** ไม่แตะบรรทัดเดิม) */
test('🚫 มติ 25/09: state ไม่มี packageProductId แล้ว — ทั้งฟอร์มเปล่า ใบที่โหลดมาแก้ body และชุดที่ล้างตอนเปลี่ยนลูกค้า', () => {
  assert.ok(!('packageProductId' in emptyHistoricalWizard()));
  const hydrated = wizardStateFromOrder(ORDER);
  assert.ok(!('packageProductId' in hydrated), 'ของเดิมเติมจากบรรทัดแรก = ใบหลายแพ็คเกจโชว์เหมือนแพ็คเกจเดียว');
  assert.ok(!('packageProductId' in historicalWizardBody(hydrated, {})));
  assert.ok(!('packageProductId' in historicalDownstreamReset(hydrated, 'customer').patch));
});

/* ⭐ ปุ่ม "เพิ่มรายการ" = บรรทัดสินค้าใหม่ของใบเสนอราคา: ว่างทุกช่องที่เป็นการตัดสินใจ (โซน · แพ็คเกจ · จำนวน)
   · `key` คือตัวตนของแถว ไม่ใช่ zoneId (บรรทัดใหม่ยังไม่มีโซน และเปลี่ยนโซนในบรรทัดได้) */
test('⭐ บรรทัดใหม่จาก "เพิ่มรายการ": ไม่มีโซน ไม่มีแพ็คเกจ จำนวนว่าง · key ไม่ซ้ำ · body ส่งต่อให้แผนตีกลับรายช่อง', () => {
  const [a, b] = [emptyHistoricalZone(), emptyHistoricalZone()];
  assert.deepEqual([a.zoneId, a.siteId, a.productId, a.qty, a.rounds, a.discountType], ['', '', '', '', '', null]);
  assert.equal(a._lineKind, 'product');
  assert.notEqual(a.key, b.key);
  /* บรรทัดว่างต้องไม่หายเงียบ ๆ ก่อนถึงด่าน — แผนเป็นคนบอกว่าขาดช่องไหน (ดูเทสต์ historicalLineIssues) */
  /* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · แผน IMPL_PLAN_PR5 §5 แถว G13): + `packQty: ''` (เลขแพ็คของบรรทัดเริ่มว่าง · ส่งเสมอ — แผนแยก
     "ยังไม่ใส่" ออกจาก "ฟอร์มรุ่นก่อน" ด้วยการมี/ไม่มีคีย์) · ช่องอื่นของแถวเปล่าเท่าเดิมทุกตัว */
  assert.deepEqual(historicalWizardBody({ ...emptyHistoricalWizard(), zones: [a] }, {}).zones, [{
    zoneId: null, productId: null, packQty: '', qty: '', discountType: null, discountValue: '', rounds: '', packsPerRound: '',
  }]);
  assert.equal(a.packQty, '', 'เลขแพ็คของบรรทัดเริ่มว่าง — ไม่มีค่าตั้งต้น (ไม่ใช่ 1 · ไม่ใช่ null)');
  /* ⭐ PR-D: แพ็คต่อรอบเริ่มว่าง (ไม่เดาจากผลประเมิน — ชิป "ประเมินไว้ n แพ็ค [ใช้]" ให้ผู้คีย์เลือกเอง) */
  assert.equal(a.packsPerRound, '');
});

/* 🐞 อาการเดียวกับ UAT 23/09 (จอพูดถึงของที่ไม่มีอยู่จริง): VAT ย้ายลงขั้น ② แล้ว แต่ป้ายรองของรางยังบอกว่าขั้น ① ถาม VAT
   ⇒ ผู้คีย์ย้อนไปหาช่องที่ไม่มี (ป้ายรองโผล่ทั้งบนรางตอนขั้นยังว่าง และใน title ของแถวราง) */
test('⭐ ป้ายรองของรางตรงกับช่องที่อยู่บนแต่ละขั้นจริง — ขั้น ① ไม่ถาม VAT แล้ว · ขั้น ② เป็นรายการแบบใบเสนอราคา', () => {
  const hint = Object.fromEntries(HISTORICAL_WIZARD_STEPS.map((s) => [s.key, s.hint]));
  assert.equal(hint.contract, 'ลูกค้า · เอกสารแทนสัญญา');
  assert.doesNotMatch(hint.contract, /VAT/);
  assert.equal(hint.zones, 'รายการแบบใบเสนอราคา + ไซต์ · โซน');
});

/* 🔴 กฎเหล็กรีวิว S8 ("ถามได้เฉพาะข้อที่มีช่องให้ตอบอยู่บนจอจริง") กับการย้าย VAT (มติ 25/09):
   ถ้าข้อ VAT ยังสังกัดขั้น ① ⇒ "ถัดไป" ของขั้น ① ติดด่านที่ไม่มีช่องให้ตอบวนไม่จบ · ปุ่มบันทึก/"กลับไปแก้" พาไปขั้น ①
   ที่ไม่มีช่อง VAT · จุดยึดชี้ id ที่ไม่มีบนขั้นนั้น — ทางตันเดียวกับช่องทีมและใบ ฿0 ที่ S8 จับได้ */
test('🔴 VAT ที่ยังไม่เลือกบล็อกขั้น ② (ที่มีช่อง) ไม่ใช่ขั้น ① — ทั้ง "ถัดไป" ราง และทางกลับไปแก้', () => {
  const base = { role: 'ac', userId: 'USR-AC', contractFileCount: 1, evidenceFileCount: 1 };
  const state = filledState({ vatRate: null });
  const local = historicalWizardLocalIssues(state, base);
  assert.deepEqual(local.map((i) => i.field), ['vatRate']);
  assert.equal(historicalNextBlock(local, 'contract').blocked, false, 'ขั้น ① ไม่มีช่อง VAT แล้ว — ห้ามติดด่านที่นี่');
  const atZones = historicalNextBlock(local, 'zones');
  assert.equal(atZones.blocked, true);
  assert.equal(atZones.field, 'vatRate');
  assert.equal(atZones.anchorId, 'hist-f-vat', 'พาไปช่อง VAT ในกล่องสรุป (vatId ของ QuoteLineTotalsEditor)');
  assert.equal(firstStepWithIssues(local), 'zones');

  /* ข้อที่ server ตีกลับ (ส่วนลดท้ายใบ) ก็พากลับขั้น ② — ช่องอยู่กล่องเดียวกัน */
  const exit = historicalSaveExit(apiError(400, {
    error: PLAN_DISCOUNT_MESSAGES.percent, errors: [{ field: 'discount', message: PLAN_DISCOUNT_MESSAGES.percent }],
  }));
  assert.equal(exit.goToStep, 'zones');

  /* ราง: ข้อ VAT ทำให้ขั้น ② เหลือง ไม่ใช่ขั้น ① · ขั้น ① ผ่านแล้ว ⇒ แตะขั้น ② ได้ (ช่องที่ต้องแก้อยู่ที่นั่น) */
  const rail = Object.fromEntries(historicalWizardRail(state, { step: 'contract', localIssues: local }).map((r) => [r.key, r]));
  assert.equal(rail.contract.issues, 0);
  assert.equal(rail.zones.tone, 'some');
  assert.equal(rail.zones.blocked, null);
});

/* 🐞 อาการเดียวกับ UAT 23/09 ("ตรวจอีกครั้ง" ที่ไม่มีปุ่ม): เหตุของยอดใบเคยสั่ง "เลือก VAT ของใบในขั้น ①" — หลังช่องย้ายไปขั้น ②
   ข้อความนี้ขึ้นใต้กล่องสรุปของขั้น ② เองและบนขั้น ③ ⇒ ชี้ผิดที่ = ผู้คีย์เดินกลับไปขั้นที่ไม่มีช่อง */
test('⭐ เหตุที่ยอดใบยังคิดไม่ได้ชี้ช่องที่มีอยู่จริง: VAT/ส่วนลด = กล่องสรุปขั้น ② · บรรทัด = ตาราง (พูดเป็น "บรรทัด")', () => {
  assert.match(HISTORICAL_MONEY_UNKNOWN.vat, /กล่องสรุปท้ายตารางรายการ \(ขั้น ②\)/);
  assert.ok(HISTORICAL_MONEY_UNKNOWN.discount.startsWith(HISTORICAL_DISCOUNT_MESSAGES.value),
    'ข้อความก้อนเดียวกับที่แผนตีกลับ — ไม่ใช่คำที่สอง');
  assert.match(HISTORICAL_MONEY_UNKNOWN.discount, /กล่องสรุป \(ขั้น ②\)/);
  assert.match(HISTORICAL_MONEY_UNKNOWN.zones, /เพิ่มรายการอย่างน้อย 1 บรรทัด/);
  for (const [key, message] of Object.entries(HISTORICAL_MONEY_UNKNOWN)) {
    assert.doesNotMatch(message, /ขั้น ①/, key);
    assert.doesNotMatch(message, /ของทุกโซน|บางโซน|โซนนั้น/, `${key}: ขั้น ② พูดเป็นบรรทัดแล้ว (บรรทัดใหม่อาจยังไม่มีโซน)`);
  }
  assert.equal(HISTORICAL_DISCOUNT_MESSAGES, PLAN_DISCOUNT_MESSAGES, 're-export ก้อนเดียวกับแผน');
});

// ── ส่วนลดท้ายใบ (มติ 25/09 — "ส่วนลดรายบรรทัด รายใบก็ควรครบ") ────────────────────────────────

/* ⭐ ลำดับเหตุตามลำดับบนจอ: ตารางรายการอยู่บน กล่องสรุป (ส่วนลด → VAT) อยู่ล่าง ⇒ ข้อบนสุดที่ยังผิดคือเหตุที่พูด
   ⭐ ยังไม่เลือก VAT แต่บรรทัดและส่วนลดครบ = รู้ยอดรวมสินค้า/บริการกับส่วนลดแล้ว (กล่องของใบเสนอราคาพูดได้เสมอ) */
test('⭐ ยอดใบ: ลำดับเหตุ รายการ → ส่วนลดท้ายใบ → VAT · ยังไม่เลือก VAT ก็ยังพูดยอดรวมกับส่วนลดได้ (ok ยังเท็จ)', () => {
  const lines = [zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '10' })];   // 10 × 1,200 = 12,000
  const at = (extra) => historicalMoneyView(filledState({ zones: lines, ...extra }), null);

  const blankLine = historicalMoneyView(filledState({
    zones: [...lines, emptyHistoricalZone()], vatRate: null, discountType: 'percent', discountValue: '150',
  }), null);
  assert.equal(blankLine.reason, HISTORICAL_MONEY_UNKNOWN.lines, 'บรรทัดที่ยังไม่ครบชนะทุกข้อในกล่องสรุป');

  const badDiscount = at({ vatRate: null, discountType: 'percent', discountValue: '150' });
  assert.equal(badDiscount.reason, HISTORICAL_MONEY_UNKNOWN.discountPercent,
    'ส่วนลด (บนกว่า) ชนะ VAT ที่ยังไม่เลือก · % เกิน 100 พูดเหตุของตัวเอง (รีวิว 25/09 — ไม่ใช่ "ต้องเป็นตัวเลข ≥ 0")');
  assert.equal(at({ vatRate: null, discountType: 'amount', discountValue: '-5' }).reason, HISTORICAL_MONEY_UNKNOWN.discount,
    'ติดลบ/ไม่ใช่ตัวเลข = เหตุ "ต้องเป็นตัวเลขตั้งแต่ 0"');
  assert.deepEqual([badDiscount.subtotal, badDiscount.discountAmount], [null, null], 'ส่วนลดผิด = ยังไม่มียอดครึ่งไหนให้พูด');

  const noVat = at({ vatRate: null, discountType: 'percent', discountValue: '10' });
  assert.deepEqual(
    [noVat.ok, noVat.reason, noVat.subtotal, noVat.discountAmount, noVat.vatAmount, noVat.totalAmount],
    [false, HISTORICAL_MONEY_UNKNOWN.vat, 12000, 1200, null, null],
  );
  const done = at({ vatRate: 7, discountType: 'percent', discountValue: '10' });
  assert.deepEqual(
    [done.ok, done.source, done.subtotal, done.discountAmount, done.vatAmount, done.totalAmount],
    [true, 'local', 12000, 1200, 756, 11556],
    'VAT คิดจากยอดหลังหักส่วนลด (10,800 × 7%) แบบใบเสนอราคา',
  );
});

/* ⭐ กระจกของด่านในแผน (ไม่ใช่กฎชุดที่สอง): ชนิดที่รู้จัก · ค่า ≥ 0 · % ไม่เกิน 100 · เลือกชนิดแล้วเว้นว่าง = 0
   ⇒ ฟอร์มพูด "ยังคิดไม่ได้เพราะส่วนลด" ⇔ แผนตีกลับที่ช่อง `discount` · ยอดส่วนลดที่ผ่านต้องเท่ากันทุกสตางค์ */
test('⭐ ส่วนลดท้ายใบ: ฟอร์มคิดไม่ได้ ⇔ แผนตีกลับที่ช่อง discount · ยอดที่ผ่านเท่าแผน (ทุกกรณีขอบ)', () => {
  const lines = [zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '10' })];   // 12,000
  for (const [discountType, discountValue, bad, amount] of [
    [null, '', false, 0],
    [null, '999', false, 0],                  // ไม่เลือกชนิด = ไม่ลด · ค่าที่ค้างจากตอนเลือกไว้ไม่ถูกอ่าน
    ['percent', '', false, 0],                // เลือกชนิดแล้วเว้นว่าง = 0 ไม่ใช่ error (ศูนย์ไม่ใช่การตัดสินใจ)
    ['amount', '', false, 0],
    ['percent', '0', false, 0],
    ['percent', '100', false, 12000],
    ['percent', '100.01', true, null],
    ['amount', '-1', true, null],
    ['amount', 'abc', true, null],
    ['amount', '500', false, 500],
    ['amount', '20000', false, 12000],        // เกินยอด = ตัดที่ยอด (quoteTotals) ไม่ติดลบ
    ['foo', '10', false, 0],                  // ชนิดที่ไม่รู้จักไม่ไหลขึ้น body ⇒ ไม่ลดทั้งสองฝั่ง
  ]) {
    const label = `${discountType} / ${JSON.stringify(discountValue)}`;
    const state = filledState({ zones: lines, vatRate: 7, discountType, discountValue });
    const view = historicalMoneyView(state, null);
    const plan = planHistoricalServiceOrder(historicalWizardBody(state, {}), planCtx);
    const formBad = [HISTORICAL_MONEY_UNKNOWN.discount, HISTORICAL_MONEY_UNKNOWN.discountPercent].includes(view.reason);
    assert.equal(formBad, bad, `ฟอร์ม · ${label}`);
    if (bad) {
      /* เหตุของฟอร์มพูดคำเดียวกับที่แผนตีกลับ (ข้อความของแผนอยู่หน้าขีดของเหตุฝั่งฟอร์ม) */
      const planMessage = plan.errors.find((issue) => issue.field === 'discount')?.message || '';
      assert.ok(view.reason.startsWith(planMessage), `เหตุตรงกัน · ${label}: ${view.reason} vs ${planMessage}`);
    }
    assert.equal(plan.errors.some((issue) => issue.field === 'discount'), bad, `แผน · ${label}`);
    if (!bad) {
      assert.equal(view.discountAmount, amount, label);
      assert.equal(plan.header.discountAmount, amount, label);
      assert.equal(view.totalAmount, plan.header.totalAmount, label);
    }
  }
});

test('⭐ historicalMoneyView: ยอดส่วนลดท้ายใบมากับทั้งสามทาง — แผน · ยอดที่ server ส่งมากับ 400 · คิดเอง', () => {
  const state = filledState({ zones: [zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '10' })], discountType: 'amount', discountValue: '200' });
  const local = historicalMoneyView(state, null);
  assert.deepEqual([local.source, local.discountAmount], ['local', 200]);

  const plan = { header: { subtotal: 12000, discountAmount: 1200, vatAmount: 756, totalAmount: 11556 }, errors: [] };
  const fromPlan = historicalMoneyView(state, plan);
  assert.deepEqual([fromPlan.source, fromPlan.discountAmount, fromPlan.totalAmount], ['plan', 1200, 11556],
    'แผนชนะเสมอ (ยอดส่วนลดของแผนคือยอดที่ลงฐาน)');

  /* R7 ครึ่ง server: `previewPlanMoney` พก discountAmount มาด้วย ⇒ ขั้น ③ พูดเลขเดียวกับฐานตั้งแต่ก่อนแผนผ่าน */
  const fromServer = historicalMoneyView(state, null, { subtotal: 12000, discountAmount: 300, vatAmount: 819, totalAmount: 12519 });
  assert.deepEqual([fromServer.source, fromServer.discountAmount, fromServer.totalAmount], ['server', 300, 12519]);
  assert.equal(historicalMoneyView(state, null, { subtotal: 1, vatAmount: 0, totalAmount: 1 }).discountAmount, 0,
    'ยอดจาก server รุ่นที่ไม่มี discountAmount = ไม่มีส่วนลด (ไม่ใช่ undefined)');
});

/* ⭐ กล่องสรุปแบบใบเสนอราคา: "หัก ส่วนลด" / "ยอดหลังหักส่วนลด" ขึ้นเฉพาะตอนมีส่วนลดจริง · ขั้น ② (แก้ได้) และ ④ (อ่าน) อ่านตัวเดียวกัน */
test('⭐ historicalTotalsView + ส่วนลดท้ายใบ: แถวแบบกล่องของใบเสนอราคา · ยังไม่เลือก VAT ก็พูดยอดรวม/ส่วนลดได้ · ขั้น ④ จาก header ของแผน', () => {
  const full = historicalTotalsView({ ok: true, subtotal: 12000, discountAmount: 1200, vatAmount: 756, totalAmount: 11556 }, 7);
  assert.deepEqual(full.rows.map((row) => [row.id, row.label, row.value]), [
    ['subtotal', 'ยอดรวมสินค้า/บริการ', '฿12,000.00'],
    ['discount', 'หัก ส่วนลด', '-฿1,200.00'],
    ['afterDiscount', 'ยอดหลังหักส่วนลด', '฿10,800.00'],
    ['vat', `ภาษีมูลค่าเพิ่ม (${QUOTE_VAT_OPTIONS.find((o) => o.value === 7).label})`, '฿756.00'],
  ]);
  assert.equal(full.grandTotal, '฿11,556.00');
  assert.deepEqual(full.values, {
    subtotal: '฿12,000.00', discount: '-฿1,200.00', afterDiscount: '฿10,800.00', vat: '฿756.00', total: '฿11,556.00',
  });

  /* ยังไม่เลือก VAT (historicalMoneyView ok:false พร้อมยอดครึ่งแรก) ⇒ สามแถวบนพูดได้ · VAT/ยอดทั้งสิ้นเป็นขีด (ห้าม 0.00) */
  const partial = historicalTotalsView({ ok: false, subtotal: 12000, discountAmount: 1200, vatAmount: null, totalAmount: null }, null);
  assert.deepEqual(partial.values, {
    subtotal: '฿12,000.00', discount: '-฿1,200.00', afterDiscount: '฿10,800.00', vat: null, total: null,
  });
  assert.equal(partial.grandTotal, '—');
  assert.equal(partial.rows.find((row) => row.id === 'vat').label, 'ภาษีมูลค่าเพิ่ม');

  /* ส่วนลด 0 = ไม่มีแถวส่วนลด · ยอดรวมยังไม่รู้ = ห้ามพูด "หัก" จากยอดที่ไม่รู้ */
  assert.deepEqual(historicalTotalsView({ ok: true, subtotal: 12000, discountAmount: 0, vatAmount: 840, totalAmount: 12840 }, 7)
    .rows.map((row) => row.id), ['subtotal', 'vat']);
  const noSubtotal = historicalTotalsView({ ok: false, subtotal: null, discountAmount: 500 }, 7);
  assert.deepEqual(noSubtotal.rows.map((row) => row.id), ['subtotal', 'vat']);
  assert.equal(noSubtotal.values.discount, null);

  /* ขั้น ④ (WizardReviewStep): `historicalTotalsView({ ok: true, ...header }, header.vatRate)` จากแผนตัวจริง */
  const state = filledState({
    zones: [zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '10' })], discountType: 'percent', discountValue: '10',
  });
  const { header } = planHistoricalServiceOrder(historicalWizardBody(state, {}), planCtx);
  const review = historicalTotalsView({ ok: true, ...header }, header.vatRate);
  assert.deepEqual(review.values, full.values, 'ขั้นคีย์กับขั้นตรวจพูดเลขและป้ายเดียวกัน');
});

/* ⭐ มติเจ้าของ 03/12/2026 ข้อ 4 (mig 0442): ใบย้อนหลัง "รวม VAT แล้ว" ถอด VAT แล้ว ⇒ กล่องสรุปของขั้น ② และ ④ พูดแถวชุดเดียวกับใบเสนอราคา
   (`vatTotalsRows`): ไม่มีแถว VAT ก่อนยอดรวม · "มูลค่าก่อน VAT" + "VAT 7% (รวมในราคาแล้ว)" ใต้ยอดรวมทั้งสิ้น */
test('⭐ historicalTotalsView "รวม VAT แล้ว" ที่ถอด VAT: แถวใต้ยอดรวมชุดเดียวกับใบเสนอราคา · บวก VAT / VAT 0 / ยังไม่รู้ยอด = ทรงเดิม', () => {
  const money = { ok: true, subtotal: 42000, discountAmount: 0, vatAmount: 2747.66, totalAmount: 42000 };
  const split = historicalTotalsView(money, 0);
  assert.equal(split.vatIncluded, true);
  assert.deepEqual(split.rows.map((row) => row.id), ['subtotal'], 'ไม่มีแถว VAT ก่อนยอดรวม (VAT ไม่ได้บวกเพิ่ม)');
  assert.deepEqual(split.breakdownRows, vatTotalsRows({ vatRate: 0, ...money }, fmtMoney).afterTotal);
  assert.deepEqual(split.breakdownRows.map((row) => [row.label, row.value]),
    [['มูลค่าก่อน VAT', '฿39,252.34'], ['VAT 7% (รวมในราคาแล้ว)', '฿2,747.66']]);
  assert.equal(split.values.vat, null, 'ช่อง VAT ของกล่องแก้ได้ = ขีด เหมือนฟอร์มใบเสนอราคา');
  assert.match(split.grandTotal, /42,000\.00/);
  for (const [other, rate] of [
    [{ ok: true, subtotal: 42000, vatAmount: 2940, totalAmount: 44940 }, 7],
    [{ ok: true, subtotal: 42000, vatAmount: 0, totalAmount: 42000 }, 0],
    [{ ok: false, subtotal: 42000, discountAmount: 0 }, 0],
    [{ ok: false, subtotal: 42000, discountAmount: 0 }, null],
  ]) {
    const view = historicalTotalsView(other, rate);
    assert.equal(view.vatIncluded, false, JSON.stringify([other, rate]));
    assert.deepEqual(view.breakdownRows, []);
    assert.ok(view.rows.some((row) => row.id === 'vat'), 'ทรงเดิมยังมีแถว VAT');
  }
  /* ขั้น ④ จากแผนตัวจริง: ยอดก่อน VAT + VAT = ยอดรวมทั้งสิ้นทุกสตางค์ */
  const { header } = planHistoricalServiceOrder(historicalWizardBody(filledState({ vatRate: 0 }), {}), planCtx);
  const review = historicalTotalsView({ ok: true, ...header }, header.vatRate);
  assert.equal(review.vatIncluded, true);
  assert.ok(header.vatAmount > 0);
  assert.equal(Math.round(header.actualAmount * 100) + Math.round(header.vatAmount * 100), Math.round(header.totalAmount * 100));
  assert.deepEqual(review.breakdownRows.map((row) => row.value), [fmtMoney(header.actualAmount), fmtMoney(header.vatAmount)]);
});

test('⭐ แถบสรุป: แถว "ส่วนลดท้ายใบ" ขึ้นเฉพาะใบที่มีส่วนลดจริง · อยู่ระหว่างยอดรวมกับ VAT', () => {
  const rows = historicalAsideRows(filledState({ discountType: 'amount', discountValue: '400' }), {});
  const ids = rows.map((row) => row.id);
  assert.deepEqual(ids.slice(ids.indexOf('subtotal'), ids.indexOf('vat') + 1), ['subtotal', 'discount', 'vat']);
  const by = Object.fromEntries(rows.map((row) => [row.id, row]));
  assert.equal(by.discount.label, 'ส่วนลดท้ายใบ');
  assert.equal(by.discount.value, '-฿400.00');
  assert.equal(by.subtotal.value, '฿244,800.00');
  assert.equal(by.vat.value, '฿17,108.00', 'VAT จากยอดหลังหัก (244,400 × 7%)');
  /* ยังไม่เลือก VAT = แถบสรุปไม่เชื่อยอดครึ่งเดียว ⇒ ไม่มีแถวส่วนลดลอยอยู่ใต้ยอดรวมที่เป็นขีด */
  assert.ok(!historicalAsideRows(filledState({ vatRate: null, discountType: 'amount', discountValue: '400' }), {})
    .some((row) => row.id === 'discount'));
  /* มีแผนแล้วเชื่อแผน */
  const fromPlan = historicalAsideRows(filledState(), {
    plan: { header: { subtotal: 1000, discountAmount: 100, vatAmount: 63, totalAmount: 963 } },
  });
  assert.equal(fromPlan.find((row) => row.id === 'discount').value, '-฿100.00');
});

/* ⭐ ชนิด/ค่าของส่วนลดท้ายใบเก็บใน `metadata.historicalIntake` (คอลัมน์ของใบเก็บแค่ยอด `discountAmount`) — 0374 เขียน
   `p_header->'intake'` ทั้งก้อน ไม่ต้องแก้ฐาน · เปิดแก้แล้วต้องได้ % / บาท ตามที่คีย์ ไม่ใช่ยอดบาทที่คิดแล้ว
   🪤 ใบที่มียอดแต่ไม่มีชนิดใน intake (คีย์ก่อนมีช่องนี้) ⇒ ถอยเป็น "บาท" เท่ายอดเดิม — ทิ้งยอด = เปิดแก้แล้วยอดใบโตขึ้นเงียบ ๆ */
test('⭐ โหลดใบมาแก้: ส่วนลดท้ายใบอ่านกลับจาก intake · มียอดแต่ไม่มีชนิด ถอยเป็น "บาท" เท่ายอดเดิม', () => {
  const at = (intake, discountAmount) => {
    const state = wizardStateFromOrder({ ...ORDER, discountAmount, metadata: { historicalIntake: intake } });
    return [state.discountType, state.discountValue];
  };
  assert.deepEqual(at({ vatRate: 7, discountType: 'percent', discountValue: 10 }, 13908), ['percent', '10'],
    'ชนิด % ต้องกลับมาเป็น % — ไม่ใช่ยอดบาทที่คิดแล้ว (แก้บรรทัดแล้วส่วนลดต้องคิดใหม่ตาม %)');
  assert.deepEqual(at({ vatRate: 7, discountType: 'amount', discountValue: 1500 }, 1500), ['amount', '1500']);
  assert.deepEqual(at({ vatRate: 7, discountType: 'amount', discountValue: 0 }, 900), ['amount', '0'], 'intake ชนะยอดในคอลัมน์');
  assert.deepEqual(at({ vatRate: 7 }, 0), [null, '']);
  assert.deepEqual(at({ vatRate: 7 }, null), [null, '']);
  assert.deepEqual(at({ vatRate: 7 }, undefined), [null, '']);
  assert.deepEqual(at({ vatRate: 7 }, 1234.5), ['amount', '1234.5']);
  assert.deepEqual(at({ vatRate: 7, discountType: 'foo', discountValue: 5 }, 300), ['amount', '300'], 'ชนิดที่ไม่รู้จัก = เหมือนไม่มีชนิด');
  assert.deepEqual(at(undefined, '250'), ['amount', '250'], 'ยอดจากฐานมาเป็นสตริงตัวเลขได้');

  /* ถอยแล้วยอดใบต้องเท่าเดิม: บรรทัดของ ORDER = 82,080 + 57,000 = 139,080 · ส่วนลดเดิม 1,080 */
  const legacy = wizardStateFromOrder({ ...ORDER, discountAmount: 1080, metadata: { historicalIntake: { vatRate: 7 } } });
  const view = historicalMoneyView(legacy, null);
  assert.deepEqual([view.subtotal, view.discountAmount], [139080, 1080]);
});

/* ⭐ "ปุ่มแก้ไขต้องเปิดฟอร์มตัวเดียวกับตอนสร้าง" (AGENTS.md) — ส่วนลดท้ายใบต้องเดินครบวงโดยไม่เพี้ยน:
   ฟอร์ม → body → แผน → อาร์กิวเมนต์ RPC (`intake`) → ใบที่ลงฐาน → ฟอร์มแก้ → body ชุดเดิม */
test('⭐ สร้าง = แก้: ส่วนลดท้ายใบเดินครบวง ฟอร์ม → แผน → RPC intake → ใบ → ฟอร์มแก้ ได้ค่าชุดเดิม', () => {
  for (const discount of [
    { discountType: 'percent', discountValue: '12.5' },
    { discountType: 'amount', discountValue: '999.99' },
    { discountType: null, discountValue: '' },
  ]) {
    const state = filledState({ vatRate: 7, ...discount, zones: [zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '10', rounds: '12' })] });
    const body = historicalWizardBody(state, {});
    const plan = planHistoricalServiceOrder(body, planCtx);
    assert.ok(!plan.errors.some((issue) => issue.field === 'discount'), JSON.stringify(discount));
    const { p_header: header } = historicalServiceRpcArgs(plan, 'create');
    const back = wizardStateFromOrder({
      id: 'SOR-H1', status: 'draft', discountAmount: header.discountAmount, metadata: { historicalIntake: header.intake },
    });
    assert.deepEqual([back.discountType, back.discountValue, back.vatRate], [discount.discountType, discount.discountValue, 7],
      JSON.stringify(discount));
    const again = historicalWizardBody(back, {});
    assert.deepEqual([again.discountType, again.discountValue], [body.discountType, body.discountValue]);
  }
});

test('⭐ body: ส่วนลดท้ายใบส่ง discountType/discountValue ระดับหัวใบ — ไม่ลด = null / "" · ชนิดที่ไม่รู้จักไม่ไหลขึ้นไป', () => {
  const at = (discountType, discountValue) => {
    const body = historicalWizardBody(filledState({ discountType, discountValue }), {});
    return [body.discountType, body.discountValue];
  };
  assert.deepEqual(at(null, ''), [null, '']);
  assert.deepEqual(at(null, '50'), [null, ''], 'ค่าที่ค้างจากตอนเลือกชนิดไว้ ไม่ไหลขึ้นไปเมื่อเลิกลด');
  assert.deepEqual(at(undefined, undefined), [null, '']);
  assert.deepEqual(at('percent', '10'), ['percent', '10']);
  assert.deepEqual(at('amount', 500), ['amount', '500']);
  assert.deepEqual(at('amount', ' 7.25 '), ['amount', '7.25']);
  assert.deepEqual(at('percent', ''), ['percent', ''], 'ว่าง = 0 เป็นหน้าที่ของแผน — ตัวประกอบไม่เดาเลขให้');
  assert.deepEqual(at('foo', '10'), [null, '']);
  /* อยู่หัวใบ ไม่ใช่ในบรรทัด — ส่วนลดรายบรรทัดยังเป็นของบรรทัด (สองช่องคนละความหมาย) */
  const body = historicalWizardBody(filledState({ discountType: 'percent', discountValue: '10' }), {});
  assert.equal(body.zones[0].discountType, null);
  assert.ok(!('discount' in body), 'ไม่มีก้อนซ้อน — ชื่อคีย์เดียวกับที่แผนอ่าน (body.discountType/discountValue)');
});

// ── ช่อง "ไซต์ · โซน" ในบรรทัด (historicalZonePickerOptions) ─────────────────────────────────────

const PICK = {
  sites: [
    site('ST-1', 'ST-1002', 'สยามพารากอน'),
    site('ST-2', 'ST-1044', 'สยามดิสคัฟเวอรี่'),
    site('ST-3', 'ST-2050', 'ไซต์ที่ยังไม่มีโซน'),
  ],
  zonesBySite: {
    'ST-1': [zone('Z-1', 'Z-1002-01', 'ชั้น G ล็อบบี้'), zone('Z-2', 'Z-1002-02', 'ทางเชื่อม BTS', { isActive: false })],
    'ST-2': [zone('Z-3', 'Z-1044-01', 'ทางเข้าหลัก'), zone('Z-4', 'Z-1044-02', 'ห้องน้ำ', { isActive: false })],
    'ST-3': [],
  },
};
const pickerOf = (rows, row, extra = {}) => Object.fromEntries(
  historicalZonePickerOptions({ ...PICK, rows, rowKey: row.key, ...extra }).filter((o) => !o.group).map((o) => [o.value, o]),
);

/* ⭐ มติ 25/09: โซนเลือกใน **บรรทัด** (ของเดิมเป็นตัวหนังสือเปลี่ยนไม่ได้ — ต้องถอนติ๊กแล้วคีย์บรรทัดใหม่ทั้งบรรทัด)
   · ป้าย = ชื่อจุด (`historicalZonePoint`) คำเดียวกับตารางฝั่งอ่านของขั้น ④ และหน้าใบสั่งขาย
   · ค้นได้ทุกอย่างที่ตาเห็น (กฎบ้าน search haystack) — `search` ของโซนพกชื่อไซต์ด้วยเพราะหัวกลุ่มไม่ถูกกรอง */
test('⭐ ช่อง "ไซต์ · โซน": หัวกลุ่มต่อไซต์ · ป้าย = ชื่อจุด · ค้นได้ทั้งรหัส/ชื่อไซต์และชื่อ/รหัสโซน', () => {
  const rows = [emptyHistoricalZone()];
  const options = historicalZonePickerOptions({ ...PICK, rows, rowKey: rows[0].key });
  assert.deepEqual(options.map((o) => o.value), ['site:ST-1', 'Z-1', 'Z-2', 'site:ST-2', 'Z-3', 'Z-4'],
    'ไซต์ที่ไม่มีโซนไม่มีหัวลอย (หัวลอย = คำโกหกว่ามีของให้เลือก)');
  assert.deepEqual(options.filter((o) => o.group).map((o) => o.label), ['ST-1002 สยามพารากอน', 'ST-1044 สยามดิสคัฟเวอรี่']);

  const z1 = options.find((o) => o.value === 'Z-1');
  assert.equal(z1.label, historicalZonePoint(PICK.zonesBySite['ST-1'][0], PICK.sites[0]));
  assert.equal(z1.label, 'ST-1002 สยามพารากอน · ชั้น G ล็อบบี้');
  const lines = historicalZoneLines({ zones: [emptyHistoricalZone({ zoneId: 'Z-1' })], ...PICK, ready: true });
  assert.equal(z1.label, lines[0].point, 'ป้ายในช่อง = ชื่อจุดที่บรรทัดพูด (สูตรเดียวกับที่แผนเขียนลงบรรทัด)');
  assert.deepEqual([z1.zoneName, z1.zoneCode, z1.disabled, z1.why], ['ชั้น G ล็อบบี้', 'Z-1002-01', false, null]);
  for (const needle of ['st-1002', 'สยามพารากอน', 'ล็อบบี้', 'z-1002-01']) {
    assert.ok(z1.search.includes(needle), `ค้น "${needle}" ต้องเจอ`);
  }
  assert.ok(!options.some((o) => o.missing), 'บรรทัดใหม่ (ยังไม่มีโซน) ไม่มีตัวเลือกบอกเหตุ');
  assert.deepEqual(historicalZonePickerOptions({}), []);
});

/* 🔴 หนึ่งโซนหนึ่งบรรทัด (ด่านเดียวกับแผน "เลือกโซนนี้ซ้ำ") — โชว์แต่เลือกไม่ได้ พร้อม **เลขบรรทัดที่ตาเห็นในคอลัมน์ "#"**
   🔴 R10 ย้ายมาอยู่ที่นี่: บรรทัดที่ผูกโซนซึ่งถูกปิดใช้งานทีหลัง ต้อง **ยังแก้ได้** — โซนของตัวเองไม่ถูกปิด (ไม่งั้นช่องเด้งว่าง)
      บอกเหตุ + ทางออก · ย้ายไปโซนอื่นที่ว่างได้ · ปุ่มลบท้ายแถวใช้ได้ (ของเดิม: ไม่มีแถวให้ถอนติ๊ก ⇒ ใบแก้ไม่ได้อีก) */
test('🔴 ช่อง "ไซต์ · โซน": โซนของบรรทัดอื่นปิดพร้อมเลขบรรทัด · โซนปิดใช้งานเลือกใหม่ไม่ได้ · โซนของแถวตัวเองไม่ถูกปิด (R10)', () => {
  const rows = [
    emptyHistoricalZone({ zoneId: 'Z-1' }),
    emptyHistoricalZone({ zoneId: 'Z-2' }),   // ผูกไว้ก่อนที่ TS จะปิดใช้งานโซนนี้
    emptyHistoricalZone(),
  ];
  const third = pickerOf(rows, rows[2]);
  assert.deepEqual([third['Z-1'].disabled, third['Z-1'].why], [true, 'อยู่ในรายการ 1 แล้ว']);
  assert.deepEqual([third['Z-2'].disabled, third['Z-2'].why], [true, 'อยู่ในรายการ 2 แล้ว'],
    'เหตุ "อยู่ในรายการแล้ว" มาก่อน "ปิดใช้งาน" — ชี้บรรทัดที่ต้องไปแก้');
  assert.deepEqual([third['Z-3'].disabled, third['Z-3'].why], [false, null]);
  assert.deepEqual([third['Z-4'].disabled, third['Z-4'].why], [true, 'ปิดใช้งานในทะเบียน']);

  const first = pickerOf(rows, rows[0]);
  assert.deepEqual([first['Z-1'].disabled, first['Z-1'].why], [false, null], 'ค่าปัจจุบันของช่องต้องเลือกได้/แสดงได้');
  assert.equal(first['Z-2'].disabled, true);

  const second = pickerOf(rows, rows[1]);
  assert.equal(second['Z-2'].disabled, false, 'R10: บรรทัดที่ผูกโซนปิดใช้งานต้องยังอยู่ในสภาพที่แก้ได้');
  assert.match(second['Z-2'].why, /^ปิดใช้งานในทะเบียน — เปลี่ยนเป็นโซนอื่น/, 'บอกเหตุพร้อมทางออก');
  assert.equal(second['Z-3'].disabled, false, 'ย้ายการผูกไปโซนที่ใช้งานได้');
  assert.equal(second['Z-1'].why, 'อยู่ในรายการ 1 แล้ว');
  assert.ok(!Object.values(second).some((o) => o.missing), 'โซนยังอยู่ในทะเบียน = ไม่ใช่ของที่หาย');
  assert.deepEqual(historicalZoneLines({ zones: rows, ...PICK, ready: true }).map((line) => line.removable), [true, true, true]);

  /* โซนซ้ำที่มาจากใบเก่า (แผนตีกลับ): สองบรรทัดยังเห็นค่าของตัวเอง · เหตุชี้อีกบรรทัด */
  const dup = [emptyHistoricalZone({ zoneId: 'Z-3' }), emptyHistoricalZone({ zoneId: 'Z-3' })];
  assert.deepEqual([pickerOf(dup, dup[0])['Z-3'].disabled, pickerOf(dup, dup[0])['Z-3'].why], [false, 'อยู่ในรายการ 2 แล้ว']);
  assert.deepEqual([pickerOf(dup, dup[1])['Z-3'].disabled, pickerOf(dup, dup[1])['Z-3'].why], [false, 'อยู่ในรายการ 1 แล้ว']);
});

/* 🔴 R10 (กำพร้าจริง — อ่านทะเบียนครบแล้วไม่เจอ: ไซต์ถูกปิด/โอน/โซนถูกลบ): ช่องต้องไม่เด้งเป็น "เลือกไซต์ · โซน"
   (อ่านเป็นว่ายังไม่ได้เลือก ทั้งที่ใบยังผูกโซนนั้น) ⇒ ตัวเลือกบอกเหตุบนสุด เลือกไม่ได้ · ย้ายไปโซนจริงได้ · ลบบรรทัดได้ */
test('🔴 R10: โซนที่บรรทัดผูกแต่ทะเบียนไม่มี = ตัวเลือกบอกเหตุบนสุด (เลือกไม่ได้) · เปลี่ยนโซน/ลบบรรทัดได้', () => {
  const rows = [emptyHistoricalZone({ zoneId: 'Z-DEAD' }), emptyHistoricalZone({ zoneId: 'Z-1' })];
  const lines = historicalZoneLines({ zones: rows, ...PICK, ready: true });
  const options = historicalZonePickerOptions({ ...PICK, rows, rowKey: rows[0].key, missingNote: lines[0].note });
  assert.deepEqual(options[0], {
    value: 'Z-DEAD', label: lines[0].note, zoneName: 'Z-DEAD', zoneCode: null, search: 'z-dead',
    disabled: true, missing: true, why: null,
  });
  assert.match(options[0].label, /ไม่อยู่ในทะเบียนที่โหลดมา/);
  assert.equal(lines[0].removable, true, 'กำพร้าจริงลบได้ (R10)');
  assert.equal(options.find((o) => o.value === 'Z-3').disabled, false, 'ย้ายไปโซนที่มีอยู่จริงได้');
  assert.equal(options.find((o) => o.value === 'Z-1').why, 'อยู่ในรายการ 2 แล้ว');
  assert.deepEqual(historicalZoneBrowser({ ...PICK, pickedZoneIds: rows.map((r) => r.zoneId) }).orphans, ['Z-DEAD']);
  /* ไม่ส่งเหตุมา = ยังมีคำบอกเหตุของตัวเอง (ไม่ใช่ป้ายว่าง) */
  assert.equal(historicalZonePickerOptions({ ...PICK, rows, rowKey: rows[0].key })[0].label, 'Z-DEAD — ไม่อยู่ในทะเบียนที่โหลดมา');
  /* ตัวเลือกบอกเหตุเป็นของแถวนั้นแถวเดียว */
  assert.ok(!historicalZonePickerOptions({ ...PICK, rows, rowKey: rows[1].key }).some((o) => o.missing));
});

/* 🔴 N1 ย้ายมาอยู่ในบรรทัด (มติ 25/09): ไซต์เดียวอ่านโซนไม่สำเร็จ ⇒ ตัวเลือกของไซต์นั้นยังไม่ขึ้น · บรรทัดที่ผูกโซนของมันไว้
   ต้องพูดว่า "ยังอ่านทะเบียนไม่ได้" (ไม่ใช่ "ไม่อยู่ในทะเบียน") และ **ลบไม่ได้** จนกว่าจะอ่านครบ — ของเดิมที่ปุ่มถอด
   ลบบรรทัดจริงเพราะคำขอที่พังชั่วคราว · ทางออกเดียวคือปุ่ม "ลองอ่านไซต์ที่พังอีกครั้ง" บนก้อนเตือนของขั้น ② */
test('🔴 N1: ไซต์อ่านไม่ได้ ⇒ ช่องของบรรทัดบอก "ยังอ่านทะเบียนไม่ได้" · ปุ่มลบปิด · ระหว่างโหลดก็ไม่ตัดสิน', () => {
  const broken = {
    ...PICK,
    zonesBySite: { ...PICK.zonesBySite, 'ST-2': [] },
    siteErrors: { 'ST-2': 'โหลดโซนของไซต์ ST-1044 ไม่สำเร็จ' },
  };
  const rows = [emptyHistoricalZone({ zoneId: 'Z-3' }), emptyHistoricalZone({ zoneId: 'Z-1' })];
  const lines = historicalZoneLines({ zones: rows, ...broken, ready: true });
  const options = historicalZonePickerOptions({ ...broken, rows, rowKey: rows[0].key, missingNote: lines[0].note });
  assert.deepEqual(options.filter((o) => o.group).map((o) => o.value), ['site:ST-1'], 'ไซต์ที่พังไม่มีหัวลอย');
  assert.equal(options[0].missing, true);
  assert.equal(options[0].label, 'Z-3 — ยังอ่านทะเบียนไม่ได้');
  assert.doesNotMatch(options[0].label, /ไม่อยู่ในทะเบียน/, 'ห้ามพูดว่าหายทั้งที่ยังไม่รู้');
  assert.equal(lines[0].removable, false);
  assert.match(lines[0].removeTitle, /ลองอ่านไซต์ที่พังอีกครั้ง/, 'เหตุของปุ่มที่ปิดชี้ปุ่มที่มีอยู่จริงบนจอ');
  assert.equal(lines[1].removable, true);
  const registry = historicalZoneBrowser({ ...broken, pickedZoneIds: rows.map((r) => r.zoneId) });
  assert.deepEqual([registry.orphans, registry.unresolved], [[], ['Z-3']]);

  const loadingLines = historicalZoneLines({ zones: rows, sites: [], zonesBySite: {}, ready: false });
  const loadingOptions = historicalZonePickerOptions({
    sites: [], zonesBySite: {}, rows, rowKey: rows[0].key, missingNote: loadingLines[0].note,
  });
  assert.deepEqual(loadingOptions.map((o) => [o.value, o.label, o.missing, o.disabled]),
    [['Z-3', 'กำลังโหลดทะเบียนไซต์…', true, true]]);
});

test('⭐ historicalLinesSummary: "N บรรทัด · M โซน" — บรรทัดใหม่ไม่นับเป็นโซน · โซนซ้ำนับครั้งเดียว', () => {
  assert.equal(historicalLinesSummary([]), '0 บรรทัด · 0 โซน');
  assert.equal(historicalLinesSummary(), '0 บรรทัด · 0 โซน');
  assert.equal(historicalLinesSummary([
    emptyHistoricalZone({ zoneId: 'Z-1' }), emptyHistoricalZone(), emptyHistoricalZone({ zoneId: 'Z-2' }),
  ]), '3 บรรทัด · 2 โซน');
  assert.equal(historicalLinesSummary([{ zoneId: 'Z-1' }, { zoneId: 'Z-1' }]), '2 บรรทัด · 1 โซน', 'โซนซ้ำ (แผนตีกลับ) ไม่ทำให้นับโซนเกิน');
  assert.equal(historicalLinesSummary(Array.from({ length: 1200 }, (_, i) => ({ zoneId: `Z-${i}` }))), '1,200 บรรทัด · 1,200 โซน');
});

// ── หน้าต่าง "เพิ่มหลายโซน" (แทนช่อง "ใช้แพ็คเกจเดียวกันทุกโซน") ──────────────────────────────────

/* ⭐ หนึ่งโซนที่ติ๊ก = หนึ่งบรรทัดใหม่ต่อท้าย · ลำดับตามทะเบียน (ไซต์ → โซน) ไม่ใช่ลำดับที่ติ๊ก (ติ๊กข้ามไซต์ไปมาแล้ว
   ตารางต้องไม่สลับสาขาไปมา) · กันซ้ำอีกชั้น (หน้าต่างปิดโซนพวกนั้นไว้แล้ว แต่ข้ามเงียบได้เพราะ "ไม่มีอะไรจะเพิ่ม")
   ⚠️ ไม่แตะบรรทัดเดิม — ข้อที่ช่องเก่าพังคือเททับแพ็คเกจของบรรทัดที่คีย์ไว้แล้ว */
test('⭐ historicalBulkAddRows: ลำดับตามทะเบียน · ข้ามโซนที่อยู่ในใบแล้ว/ปิดใช้งาน/ไม่มีในทะเบียน · พกจำนวน · ไม่แตะบรรทัดเดิม', () => {
  const registry = { ...BROWSE, zonesBySite: { ...BROWSE.zonesBySite, 'ST-4': [zone('Z-5', 'Z-2051-01', 'ทางเข้าหลัก', { isActive: false })] } };
  const existing = emptyHistoricalZone({ zoneId: 'Z-3', qty: '5', productId: 'PRD-1' });
  const rows = [existing];
  const added = historicalBulkAddRows({
    ...registry, rows, zoneIds: ['Z-4', 'Z-1', 'Z-3', 'Z-5', 'Z-2', 'Z-1', 'Z-GONE', ''], qty: ' 12 ',
  });
  assert.deepEqual(added.map((row) => [row.zoneId, row.siteId, row.qty]), [
    ['Z-1', 'ST-1', '12'], ['Z-2', 'ST-1', '12'], ['Z-4', 'ST-3', '12'],
  ]);
  const keys = new Set([existing.key, ...added.map((row) => row.key)]);
  assert.equal(keys.size, 4, 'key ไม่ซ้ำกันเองและไม่ซ้ำบรรทัดเดิม (React key + ตัวผูก error)');
  for (const row of added) {
    assert.equal(row._lineKind, 'product');
    assert.equal(row.productId, '', 'แพ็คเกจเติมที่จอด้วย quoteLineFromProduct — ไฟล์นี้ไม่ลากทะเบียนสินค้ามา');
    assert.equal(row.discountType, null);
  }
  assert.equal(rows.length, 1);
  assert.equal(rows[0], existing);
  assert.deepEqual([existing.qty, existing.productId], ['5', 'PRD-1']);

  assert.deepEqual(historicalBulkAddRows({ ...registry, zoneIds: ['Z-1'] }).map((row) => row.qty), [''],
    'ไม่ใส่จำนวน = ว่าง (ใส่ทีละบรรทัด) ไม่ใช่ 1');
  assert.deepEqual(historicalBulkAddRows({ ...registry, zoneIds: [] }), []);
  assert.deepEqual(historicalBulkAddRows(), []);
});

test('⭐ historicalBulkQtyIssue: ว่างได้ (ใส่ทีละบรรทัดทีหลัง) · ใส่แล้วต้องเป็นจำนวนเต็ม > 0 — ข้อความเดียวกับแผน', () => {
  for (const ok of ['', '   ', null, undefined, '12', 12, ' 7 ']) {
    assert.equal(historicalBulkQtyIssue(ok), null, JSON.stringify(ok));
  }
  for (const bad of ['1.5', '0', '-1', 'x', 0, -3, 2.5]) {
    assert.equal(historicalBulkQtyIssue(bad), HISTORICAL_LINE_MESSAGES.qty, JSON.stringify(bad));
  }
});

/* ⭐ กฎบ้าน: บอกผลลัพธ์ก่อนคลิก — ปุ่ม "เพิ่ม N บรรทัด" บอกจำนวนบรรทัด และเงินต่อบรรทัด/รวมเมื่อรู้ครบ
   ⚠️ ไม่มีจำนวน = ไม่มียอดให้พูด (ห้ามเดาจำนวนเป็น 1 แบบใบเสนอราคา — มติ 23/09) */
/* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติเจ้าของ 08/10 ข้อ A2 "บังคับใส่" + ข้อ 5 "ไม่มีค่าตั้งต้นเงียบ" · แผน IMPL_PLAN_PR5 §5 แถว G12 ·
   §2.7.1): เดิมประโยคพูดยอด "n × ราคา = ยอด" จากจำนวนกับราคาอย่างเดียว — วันนี้ยอดพูดได้เมื่อรู้ **เลขแพ็ค · จำนวน · ราคา ครบทั้งสาม** (เลขแพ็คว่าง
   แล้วพูดยอด = ค่าคูณ 1 ที่ไม่มีใครใส่) · ไม่ได้คลายด่าน: ประโยคเดิมทุกตัวยังอยู่เป็นกรณีเลขแพ็ค '1' (ยอดเท่าเดิมทุกสตางค์ — "1 × 12 × ราคา"
   แทน "12 × ราคา") · และกติกา "ไม่มีจำนวน = ไม่มียอด" เข้มขึ้นเป็น "ขาดตัวใดตัวหนึ่ง = ไม่มียอด" (ตารางแปดรูปเต็มอยู่ที่เทสต์ของงวด PR-5 ท้ายไฟล์) */
test('⭐ historicalBulkConsequence: ยังไม่เลือก = บอกว่ายังไม่เลือก · มีเลขแพ็ค+จำนวน+ราคา = เงินต่อบรรทัดและรวม · ขาดตัวใด = ไม่มียอด บอกว่าใส่ทีละบรรทัด', () => {
  assert.equal(historicalBulkConsequence({ count: 0, packQty: '1', qty: '12', unitPrice: 1200 }), 'ยังไม่ได้เลือกโซน');
  assert.equal(historicalBulkConsequence(), 'ยังไม่ได้เลือกโซน');
  assert.equal(historicalBulkConsequence({ count: 3, packQty: '1', qty: '12', unitPrice: 1200 }),
    'จะเพิ่ม 3 บรรทัด · บรรทัดละ 1 × 12 × ฿1,200.00 = ฿14,400.00 · รวม ฿43,200.00');
  assert.equal(historicalBulkConsequence({ count: 43, packQty: '1', qty: '1', unitPrice: 3500 }),
    'จะเพิ่ม 43 บรรทัด · บรรทัดละ 1 × 1 × ฿3,500.00 = ฿3,500.00 · รวม ฿150,500.00');
  // เลขแพ็คว่าง (การเรียกแบบเดิม): ไม่พูดยอด — บอกจำนวนที่ทุกบรรทัดได้ และบอกว่าเลขแพ็คใส่ทีละบรรทัด
  const noPack = historicalBulkConsequence({ count: 3, qty: '12', unitPrice: 1200 });
  assert.equal(noPack, 'จะเพิ่ม 3 บรรทัด · บรรทัดละจำนวน 12 · “แพ็ค/เดือน” ใส่ทีละบรรทัดในตาราง');
  assert.doesNotMatch(noPack, /฿/, 'ยอดแบบคูณ 1 ต้องไม่ถูกพูด');
  const noQty = historicalBulkConsequence({ count: 43, qty: '', unitPrice: 1200 });
  assert.equal(noQty, 'จะเพิ่ม 43 บรรทัด — จำนวนและ “แพ็ค/เดือน” ใส่ทีละบรรทัดในตาราง');
  assert.doesNotMatch(noQty, /฿/);
});

/* 🐞 สงสัยเป็นบั๊ก (ไม่แก้ source ในรอบนี้): แพ็คเกจที่ยังไม่ตั้งราคา + ใส่จำนวน 12 ⇒ ปุ่มบอก "จำนวนใส่ทีละบรรทัดในตาราง"
   ทั้งที่ historicalBulkAddRows พกจำนวน 12 ลงทุกบรรทัดจริง — ผลที่บอกก่อนกดไม่ตรงกับผลที่เกิด */
/* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติเจ้าของ 08/10 ข้อ A2 + ข้อ 5 · แผน IMPL_PLAN_PR5 §5 แถว G19 · §2.7.1): ยามของบั๊ก 25/09 **ยังอยู่และ
   กว้างขึ้น** เป็นตารางแปดรูป (เลขแพ็ค × จำนวน × ราคา) พร้อมสี่กติกา:
     (i)   มีจำนวน ⇒ ประโยคบอกจำนวนนั้น และไม่พูดว่าจำนวน "ใส่ทีละบรรทัด"
     (ii)  มีเลขแพ็ค ⇒ ประโยคบอกเลขแพ็คนั้น และไม่พูดว่าเลขแพ็ค "ใส่ทีละบรรทัด"
     (iii) สัญลักษณ์เงินบาทขึ้นเมื่อรู้ เลขแพ็ค · จำนวน · ราคา ครบทั้งสามเท่านั้น
     (iv)  สิ่งที่ประโยคบอก = สิ่งที่ `historicalBulkAddRows` ใส่ลงแถวจริง
   · ข้อยืนยันเดิม `doesNotMatch(/ทีละบรรทัด/)` ยังอยู่ **ทุกตัวอักษร** กับการเรียกที่มีทั้งเลขแพ็คและจำนวน (ไม่มีราคา) · กับการเรียกแบบเดิม
     (มีจำนวน ไม่มีเลขแพ็ค) ข้อนั้นใช้ทั้งประโยคไม่ได้อีกแล้ว เพราะเลขแพ็ค **ใส่ทีละบรรทัดจริง** — จึงยึดเฉพาะส่วนของจำนวน (ไม่ได้คลายด่าน:
     สิ่งที่ยามเดิมกัน คือ "พูดว่าจำนวนใส่ทีละบรรทัดทั้งที่ทุกแถวได้จำนวนนั้น" ยังแดงเหมือนเดิม) */
test('🐞 รีวิว 25/09 (กว้างขึ้นในงวด PR-5): ประโยคก่อนกดไม่อ้างค่าที่แถวไม่ได้รับ และไม่พูด "ใส่ทีละบรรทัด" กับค่าที่ทุกแถวได้รับจริง — แปดรูปของ เลขแพ็ค × จำนวน × ราคา', () => {
  /* ข้อยืนยันเดิมทุกตัวอักษร — การเรียกที่ทุกแถวได้ทั้งเลขแพ็คและจำนวน แต่แพ็คเกจยังไม่ตั้งราคา */
  const unpriced = historicalBulkConsequence({ count: 3, packQty: '2', qty: '12', unitPrice: 0 });
  assert.equal(unpriced, 'จะเพิ่ม 3 บรรทัด · บรรทัดละ “แพ็ค/เดือน” 2 · จำนวน 12 — แพ็คเกจนี้ยังไม่ตั้งราคาในฐานข้อมูลสินค้า จึงยังไม่มียอด');
  assert.doesNotMatch(unpriced, /ทีละบรรทัด/);
  assert.equal(historicalBulkConsequence({ count: 3, packQty: '2', qty: '12', unitPrice: null }), unpriced, 'ไม่รู้ราคา = พูดแบบเดียวกัน');
  /* การเรียกแบบเดิม (มีจำนวน ไม่มีเลขแพ็ค): จำนวนยังถูกบอก — เลขแพ็คเท่านั้นที่ใส่ทีละบรรทัด (ซึ่งเป็นความจริง) */
  const qtyOnly = historicalBulkConsequence({ count: 3, qty: '12', unitPrice: 0 });
  assert.equal(qtyOnly,
    'จะเพิ่ม 3 บรรทัด · บรรทัดละจำนวน 12 · “แพ็ค/เดือน” ใส่ทีละบรรทัดในตาราง — แพ็คเกจนี้ยังไม่ตั้งราคาในฐานข้อมูลสินค้า จึงยังไม่มียอด');
  assert.doesNotMatch(qtyOnly, /จำนวนใส่ทีละบรรทัด|จำนวนและ/);
  assert.equal(historicalBulkConsequence({ count: 3, qty: '12', unitPrice: null }), qtyOnly);

  const sites = [{ id: 'S1', code: 'ST-1', name: 'ไซต์ 1' }];
  const zonesBySite = { S1: [{ id: 'Z1', name: 'A' }, { id: 'Z2', name: 'B' }, { id: 'Z3', name: 'C' }] };
  const PACK = `“${PACK_COLUMN_LABEL}”`;
  const ENDING = ' — แพ็คเกจนี้ยังไม่ตั้งราคาในฐานข้อมูลสินค้า จึงยังไม่มียอด';
  /* ตารางแปดรูป (§2.7.1) — [เลขแพ็ค, จำนวน, ราคา] → ท่อนเงินของประโยค */
  const TABLE = [
    ['2', '12', 1200, 'บรรทัดละ 2 × 12 × ฿1,200.00 = ฿28,800.00 · รวม ฿86,400.00', ''],
    ['2', '12', 0, `บรรทัดละ ${PACK} 2 · จำนวน 12`, ENDING],
    ['', '12', 1200, `บรรทัดละจำนวน 12 · ${PACK} ใส่ทีละบรรทัดในตาราง`, ''],
    ['', '12', 0, `บรรทัดละจำนวน 12 · ${PACK} ใส่ทีละบรรทัดในตาราง`, ENDING],
    ['2', '', 1200, `${PACK} 2 ทุกบรรทัด · จำนวนใส่ทีละบรรทัดในตาราง`, ''],
    ['2', '', 0, `${PACK} 2 ทุกบรรทัด · จำนวนใส่ทีละบรรทัดในตาราง`, ''],
    ['', '', 1200, `จำนวนและ ${PACK} ใส่ทีละบรรทัดในตาราง`, ''],
    ['', '', 0, `จำนวนและ ${PACK} ใส่ทีละบรรทัดในตาราง`, ''],
  ];
  const TAIL = 'แต่ละครั้งเท่ากันทุกบรรทัด ครั้งละ 2 แพ็ค · จำนวนรอบบริการ 12 เดือน';
  for (const [packQty, qty, unitPrice, part, ending] of TABLE) {
    const label = JSON.stringify([packQty, qty, unitPrice]);
    const P = packQty !== '';
    const Q = qty !== '';
    const priced = unitPrice > 0;
    /* ทางที่หน้าต่างใช้จริง (มีโหมด) และทางไม่มีโหมด (คลื่น W1) — ท่อนเงินเดียวกัน อยู่ตำแหน่งเดียวกับที่ท่อนเงินเคยอยู่ */
    const withMode = historicalBulkConsequence({ count: 3, packQty, qty, unitPrice, mode: 'equal', packs: 2, rounds: '12' });
    assert.equal(withMode, `จะเพิ่ม 3 บรรทัด · ${part} · ${TAIL}${ending}`, label);
    const bare = historicalBulkConsequence({ count: 3, packQty, qty, unitPrice });
    assert.equal(bare, !P && !Q ? `จะเพิ่ม 3 บรรทัด — ${part}` : `จะเพิ่ม 3 บรรทัด · ${part}${ending}`, label);
    const rows = historicalBulkAddRows({ zoneIds: ['Z1', 'Z2', 'Z3'], sites, zonesBySite, rows: [], packQty, qty, rounds: '12' });
    for (const sentence of [withMode, bare]) {
      /* (i) มีจำนวน ⇒ บอกจำนวน และไม่พูดว่าจำนวนใส่ทีละบรรทัด */
      if (Q) {
        assert.match(sentence, /จำนวน 12|× 12 ×/, label);
        assert.doesNotMatch(sentence, /จำนวนใส่ทีละบรรทัด|จำนวนและ/, label);
      } else assert.match(sentence, /จำนวนใส่ทีละบรรทัด|จำนวนและ/, label);
      /* (ii) มีเลขแพ็ค ⇒ บอกเลขแพ็ค และไม่พูดว่าเลขแพ็คใส่ทีละบรรทัด */
      if (P) {
        assert.ok(sentence.includes(`${PACK} 2`) || sentence.includes('2 × 12'), label);
        assert.ok(!sentence.includes(`${PACK} ใส่ทีละบรรทัด`), label);
      } else assert.ok(sentence.includes(`${PACK} ใส่ทีละบรรทัด`), label);
      /* (iii) เงินบาทขึ้นเมื่อรู้ครบทั้งสามเท่านั้น */
      assert.equal(sentence.includes('฿'), P && Q && priced, label);
      /* ท้าย "ยังไม่ตั้งราคา" = เงื่อนไขเดิม: จำนวนใช้ได้และไม่มีราคา */
      assert.equal(sentence.includes('ยังไม่ตั้งราคา'), Q && !priced, label);
    }
    /* (iv) สิ่งที่ประโยคบอก = สิ่งที่ลงแถวจริง */
    assert.deepEqual(rows.map((row) => [row.packQty, row.qty]), [[packQty, qty], [packQty, qty], [packQty, qty]], label);
  }
  /* ยอดในประโยค = ยอดที่เซลล์ของแถวที่เพิ่มจะพูดหลังเลือกแพ็คเกจราคา 1,200 (สูตรกลางตัวเดียว) */
  assert.equal(quoteLineMoney({ packQty: 2, qty: 12, unitPrice: 1200 }).lineTotal, 28800);
  /* ค่าที่พิมพ์แต่ใช้ไม่ได้ ("1.5" · "0") นับเป็นยังไม่ให้ — ปุ่มติดด่านของช่องอยู่แล้ว (historicalBulkFieldsIssue) */
  for (const bad of ['1.5', '0', '10000', 'abc']) {
    assert.equal(historicalBulkConsequence({ count: 3, packQty: bad, qty: '12', unitPrice: 1200 }),
      historicalBulkConsequence({ count: 3, packQty: '', qty: '12', unitPrice: 1200 }), bad);
  }
});

// ── error รายช่องของบรรทัด: ผูกกับ key ของแถว · ขึ้นที่เดียว · หายเมื่อแก้ช่องนั้น (มติ 25/09) ──────────────

/* 🐞 ของเดิม: error ของบรรทัดจับคู่กับแถวด้วย **ลำดับตอนวาด** ⇒ ลบบรรทัดหนึ่ง ข้อความของบรรทัดล่างทั้งหมดเลื่อนไปเกาะบรรทัดผิด
   ⇒ ผูก `rowKey` ตอนได้คำตอบ ด้วย `state.zones` ชุดที่ส่งไปตรวจ (ช่องปิดระหว่างตรวจ ⇒ ลำดับ body = ลำดับ state) */
test('⭐ historicalIssuesWithRowKeys: ผูก key ของแถวตามเลขใน field · ข้อที่ไม่ใช่ของบรรทัด/ชี้เกินตารางคงเดิม', () => {
  const zones = [emptyHistoricalZone({ zoneId: 'Z-1' }), emptyHistoricalZone()];
  const issues = [
    { field: 'zones.1.zoneId', message: 'รายการ 2: ต้องเลือกไซต์ · โซน', detail: 'ต้องเลือกไซต์ · โซน' },
    { field: 'zones.0.qty', message: 'รายการ 1 (ล็อบบี้): จำนวน', detail: 'จำนวน' },
    { field: 'zones.0', message: 'รายการ 1: รูปแบบไม่ถูกต้อง', detail: 'รูปแบบไม่ถูกต้อง' },
    { field: 'zones', message: 'ต้องมีอย่างน้อย 1 บรรทัด' },
    { field: 'vatRate', message: 'เลือก VAT' },
    { field: 'zones.7.qty', message: 'รายการ 8: จำนวน' },
    { field: 'zonesX.0', message: 'ไม่ใช่ของบรรทัด' },
  ];
  const keyed = historicalIssuesWithRowKeys(issues, zones);
  assert.deepEqual(keyed.map((issue) => issue.rowKey ?? null), [zones[1].key, zones[0].key, zones[0].key, null, null, null, null]);
  assert.deepEqual(keyed.map((issue) => issue.field), issues.map((issue) => issue.field), 'ไม่แก้ field — ขั้น/จุดยึดยังตัดสินได้เหมือนเดิม');
  assert.equal(keyed[3], issues[3], 'ข้อที่ไม่ใช่ของบรรทัด = อ้างอิงเดิม');
  assert.ok(!('rowKey' in issues[0]), 'ไม่เขียนทับ issue ต้นฉบับของ server');
  assert.deepEqual(historicalIssuesWithRowKeys(null, zones), []);
  assert.ok(historicalIssuesWithRowKeys(issues, undefined).every((issue) => !('rowKey' in issue)));
});

/* ⭐ "error ขึ้นที่เดียว": ใต้ช่องที่ผิดช่องเดียว (ก้อนบนลิสต์ทุกข้อ) · ใต้ช่องใช้ `detail` (ไม่มีป้ายบรรทัด — ซ้ำกับแถวที่มันอยู่)
   ⭐ แผนชี้ช่อง (`zones.<i>.<ช่อง>`) — ช่องที่จอไม่มีที่วางเฉพาะ (หรือ issue ทั้งแถว) ตกที่ `row` ใต้เซลล์รายการ */
test('⭐ historicalLineIssues: ข้อความใต้ช่องของแถว (ตาม key) · ใช้ detail · ข้อแรกของช่องชนะ · ช่องที่ไม่รู้จัก = ทั้งแถว', () => {
  const map = historicalLineIssues([
    { field: 'zones.0.qty', message: 'รายการ 1: จำนวนต้องเป็นจำนวนเต็มมากกว่า 0', detail: 'จำนวนต้องเป็นจำนวนเต็มมากกว่า 0', rowKey: 'A' },
    { field: 'zones.0.qty', message: 'รายการ 1: ข้อที่สอง', detail: 'ข้อที่สอง', rowKey: 'A' },
    { field: 'zones.0.productId', message: 'รายการ 1: ต้องเลือกแพ็คเกจบริการ', rowKey: 'A' },
    { field: 'zones.0.zoneId', message: 'รายการ 1: เลือกโซนนี้ซ้ำ', detail: 'เลือกโซนนี้ซ้ำ', rowKey: 'A' },
    { field: 'zones.0.rounds', message: 'รายการ 1: รอบ', detail: 'รอบ', rowKey: 'A' },
    { field: 'zones.1.discountValue', message: 'รายการ 2: ส่วนลด', detail: 'ส่วนลด', rowKey: 'B' },
    { field: 'zones.1', message: 'รายการ 2: รูปแบบไม่ถูกต้อง', detail: 'รูปแบบไม่ถูกต้อง', rowKey: 'B' },
    { field: 'zones.2.rounds', message: 'ผูกแถวไม่ได้', detail: 'ผูกแถวไม่ได้' },
    { field: 'vatRate', message: 'VAT', rowKey: 'A' },
    { field: 'zones', message: 'ต้องมีอย่างน้อย 1 บรรทัด', rowKey: 'A' },
  ]);
  assert.deepEqual([...map.keys()], ['A', 'B'], 'ไม่มี rowKey = ไม่วาดใต้ช่อง (ก้อนบนยังพูด) · ข้อที่ไม่ใช่ของบรรทัดไม่เข้า');
  assert.deepEqual(map.get('A'), {
    qty: 'จำนวนต้องเป็นจำนวนเต็มมากกว่า 0',
    productId: 'รายการ 1: ต้องเลือกแพ็คเกจบริการ',   // ไม่มี detail = ถอยไปใช้ message
    zoneId: 'เลือกโซนนี้ซ้ำ',
    rounds: 'รอบ',
  });
  assert.deepEqual(map.get('B'), { row: 'ส่วนลด' });
  assert.equal(historicalLineIssues().size, 0);
});

/* ⭐ ของจริงจากแผน: บรรทัดใหม่ที่ยังว่าง + บรรทัดที่จำนวน/รอบผิด ⇒ แต่ละข้อลงใต้ช่องของแถวนั้นช่องเดียว
   🔴 สัญญาระหว่างแผนกับจอ: `field` ชี้ช่อง · `detail` ไม่มีป้าย · `message` = "รายการ N (ชื่อโซน): detail" (เลขในคอลัมน์ "#") */
test('⭐ error รายช่องของแผนตัวจริง → ใต้ช่องของแถวนั้น (ผ่าน historicalIssuesWithRowKeys + historicalLineIssues)', () => {
  const state = filledState({
    zones: [emptyHistoricalZone(), zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', qty: '1.5', rounds: 'x', packsPerRound: '2' })],
  });
  const plan = planHistoricalServiceOrder(historicalWizardBody(state, {}), planCtx);
  const lineErrors = plan.errors.filter((issue) => /^zones\./.test(issue.field));
  /* ⭐ PR-D: บรรทัดเปล่าได้สองช่องบังคับใหม่ — ลำดับเดียวกับช่องบนจอ
     มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ
     ⇒ ข้อของ `packsPerRound` มาก่อนข้อของ `rounds` (ของเดิมยึดรอบก่อนแพ็คตามมติ 29/09) · กติกา · ข้อความ · ชื่อช่องเท่าเดิม สลับแค่ลำดับ */
  assert.deepEqual(lineErrors.map((issue) => issue.field), [
    'zones.0.zoneId', 'zones.0.productId', 'zones.0.qty', 'zones.0.packsPerRound', 'zones.0.rounds',
    'zones.1.qty', 'zones.1.rounds',
  ]);
  for (const issue of lineErrors) assert.ok(issue.message.endsWith(`: ${issue.detail}`), issue.field);
  assert.equal(lineErrors[0].message, 'รายการ 1: ต้องเลือกไซต์ · โซนจากทะเบียนไซต์ของลูกค้า — ห้ามพิมพ์ชื่อจุดเอง');
  assert.equal(lineErrors[5].message, `รายการ 2 (ล็อบบี้): ${HISTORICAL_LINE_MESSAGES.qty}`);
  assert.ok(lineErrors.every((issue) => stepOfField(issue.field) === 'zones'));

  const byRow = historicalLineIssues(historicalIssuesWithRowKeys(plan.errors, state.zones));
  assert.deepEqual(byRow.get(state.zones[0].key), {
    zoneId: 'ต้องเลือกไซต์ · โซนจากทะเบียนไซต์ของลูกค้า — ห้ามพิมพ์ชื่อจุดเอง',
    productId: 'ต้องเลือกแพ็คเกจบริการ',
    qty: HISTORICAL_LINE_MESSAGES.qty,
    packsPerRound: HISTORICAL_LINE_MESSAGES.packsMissing,
    rounds: HISTORICAL_LINE_MESSAGES.roundsMissing,
  });
  assert.deepEqual(byRow.get(state.zones[1].key), { qty: HISTORICAL_LINE_MESSAGES.qty, rounds: HISTORICAL_LINE_MESSAGES.rounds });
});

/* 🐞 ของเดิม: `patch` ไม่เคยแตะ `issues` ⇒ แก้จำนวนแล้ว "จำนวนต้องเป็นจำนวนเต็มมากกว่า 0" ยังค้างจนกว่าจะกด "ถัดไป" อีกรอบ
   ⇒ มติ 25/09: แก้ช่องไหน error ของ server ที่พูดถึงช่องนั้นหายทันที — **ข้อที่ยังจริงอยู่ห้ามทิ้งเหมารวม**
   ⚠️ ไม่มีอะไรถูกทิ้ง = อ้างอิงเดิม (setIssues ได้ค่าเดิม ⇒ React ไม่ต้องวาดใหม่ทุกการกดแป้น) */
test('⭐ historicalPruneIssues: ทิ้งเฉพาะข้อที่พูดถึงช่องที่เพิ่งเปลี่ยน · ข้ออื่นอยู่ต่อ · ไม่มีอะไรทิ้ง = อ้างอิงเดิม', () => {
  const A = emptyHistoricalZone({ zoneId: 'Z-1', productId: 'PRD-1', qty: '1.5', rounds: '0' });
  const B = emptyHistoricalZone({ productId: 'PRD-1', qty: '3' });
  const prev = filledState({ vatRate: null, discountType: 'percent', discountValue: '150', zones: [A, B] });
  const issues = historicalIssuesWithRowKeys([
    { field: 'vatRate', message: 'VAT' },
    { field: 'discount', message: PLAN_DISCOUNT_MESSAGES.percent },
    { field: 'zones.0.qty', message: 'q', detail: 'q' },
    { field: 'zones.0.rounds', message: 'r', detail: 'r' },
    { field: 'zones.1.zoneId', message: 'z', detail: 'z' },
    { field: 'customerId', message: 'c' },
    { field: 'installments', message: 'i' },
  ], prev.zones);
  const fields = (list) => list.map((issue) => issue.field);
  const edit = (patch) => historicalPruneIssues(issues, prev, { ...prev, ...patch });

  assert.equal(edit({}), issues);
  assert.equal(edit({ notes: 'แก้หมายเหตุ' }), issues, 'แก้ช่องที่ไม่มี error = ไม่แตะ');
  assert.equal(edit({ discountValue: 150 }), issues, 'ค่าเดิมคนละชนิด (สตริง/ตัวเลข) ไม่ใช่การแก้');

  assert.deepEqual(fields(edit({ vatRate: 7 })), fields(issues).filter((f) => f !== 'vatRate'));
  assert.ok(!fields(edit({ discountValue: '15' })).includes('discount'));
  assert.ok(!fields(edit({ discountType: 'amount' })).includes('discount'));

  /* แก้จำนวนของ A = ทิ้งข้อจำนวนของ A ข้อเดียว (รอบของ A ยังผิดอยู่ · ของ B ไม่เกี่ยว) */
  assert.deepEqual(fields(edit({ zones: [{ ...A, qty: '2' }, B] })),
    ['vatRate', 'discount', 'zones.0.rounds', 'zones.1.zoneId', 'customerId', 'installments']);
  /* B เลือกโซน = ทิ้งข้อโซนของ B */
  assert.deepEqual(fields(edit({ zones: [A, { ...B, zoneId: 'Z-3' }] })),
    ['vatRate', 'discount', 'zones.0.qty', 'zones.0.rounds', 'customerId', 'installments']);
  /* แก้ส่วนลดรายบรรทัดของ A = ข้อรายช่อง (จำนวน/รอบ) ยังจริง ⇒ อ้างอิงเดิม แม้ตารางเปลี่ยน */
  assert.equal(edit({ zones: [{ ...A, discountType: 'amount', discountValue: '5' }, B] }), issues);
  /* ช่องอื่นนอกขั้น ② ไม่ถูกแตะเลย */
  assert.ok(fields(edit({ vatRate: 7, discountType: null, zones: [] })).includes('customerId'));
});

test('⭐ historicalPruneIssues: ข้อทั้งแถว · ข้อระดับตาราง · ข้อที่ผูกแถวไม่ได้ · แถวที่ถูกลบ', () => {
  const A = emptyHistoricalZone({ zoneId: 'Z-1', qty: '2' });
  const B = emptyHistoricalZone({ zoneId: 'Z-2', qty: '3' });
  const prev = filledState({ zones: [A, B] });

  /* ข้อทั้งแถว (`zones.N`) ไม่รู้ว่าช่องไหน ⇒ แถวนั้นถูกแก้ช่องไหนก็หาย (รวมส่วนลดรายบรรทัด) · แถวอื่นถูกแก้ = อยู่ต่อ */
  const rowIssue = historicalIssuesWithRowKeys([{ field: 'zones.0', message: 'รายการ 1: รูปแบบไม่ถูกต้อง' }], prev.zones);
  assert.deepEqual(historicalPruneIssues(rowIssue, prev, { ...prev, zones: [{ ...A, discountType: 'percent', discountValue: '5' }, B] }), []);
  assert.equal(historicalPruneIssues(rowIssue, prev, { ...prev, zones: [A, { ...B, qty: '9' }] }), rowIssue);

  /* ข้อระดับตาราง ("ต้องมีอย่างน้อย 1 บรรทัด") จริงอยู่ตราบที่ตารางยังว่าง · กด "เพิ่มรายการ" แล้วหาย
     (ข้อของบรรทัดใหม่จะมาเองตอนตรวจครั้งหน้า) */
  const empty = filledState({ zones: [] });
  const listIssue = [{ field: 'zones', message: 'ต้องมีอย่างน้อย 1 บรรทัด' }];
  assert.equal(historicalPruneIssues(listIssue, empty, { ...empty, notes: 'x' }), listIssue);
  assert.equal(historicalPruneIssues(listIssue, empty, { ...empty, zones: [] }), listIssue);
  assert.deepEqual(historicalPruneIssues(listIssue, empty, { ...empty, zones: [emptyHistoricalZone()] }), []);

  /* ข้อของบรรทัดที่ผูกแถวไม่ได้ (ไม่มี rowKey) พูดต่อได้ตราบที่ตารางไม่เปลี่ยน · ตารางเปลี่ยน = ทิ้ง (ลำดับอาจเลื่อน) */
  const unkeyed = [{ field: 'zones.3.qty', message: 'รายการ 4: จำนวน' }];
  assert.equal(historicalPruneIssues(unkeyed, prev, { ...prev, notes: 'x' }), unkeyed);
  assert.deepEqual(historicalPruneIssues(unkeyed, prev, { ...prev, zones: [...prev.zones] }), []);

  /* แถวที่ถูกลบ = ข้อของมันหายไปด้วย · เปลี่ยนลูกค้า (ล้างทั้งตาราง) = ข้อรายบรรทัดหายหมด แต่ข้อระดับตารางยังจริง */
  const keyed = historicalIssuesWithRowKeys([
    { field: 'zones.0.qty', message: 'q0', detail: 'q0' },
    { field: 'zones.1.qty', message: 'q1', detail: 'q1' },
    { field: 'zones', message: 'ต้องมีอย่างน้อย 1 บรรทัด' },
  ], prev.zones);
  assert.deepEqual(historicalPruneIssues(keyed, prev, { ...prev, zones: [A] }).map((issue) => issue.detail ?? issue.field), ['q0']);
  const reset = historicalDownstreamReset(prev, 'customer');
  assert.deepEqual(historicalPruneIssues(keyed, prev, { ...prev, ...reset.patch }).map((issue) => issue.field), ['zones']);
});

/* 🐞 **บั๊กเดิมที่ตัวนี้ปิด (จับคู่ด้วยลำดับ)**: ลบบรรทัด 1 ⇒ ข้อความของบรรทัด 2 เลื่อนขึ้นไปเกาะแถวที่ขึ้นมาอยู่ตำแหน่งนั้น
   และข้อความของบรรทัด 1 ที่ถูกลบไปแล้วไปเกาะบรรทัด 2 เดิม — ผู้คีย์แก้ช่องที่ไม่ได้ผิด
   ⇒ ข้อของแถวที่ถูกลบหายไปพร้อมแถว · ข้อของแถวที่เหลือตามแถวของมันไป (ด้วย key) ไม่ใช่ตามเลขใน field */
test('🐞 ลบบรรทัด 1 ⇒ error ของบรรทัด 2 ตามแถวของมันไป ไม่เลื่อนไปเกาะแถวอื่น · error ของบรรทัดที่ลบหายไปด้วย', () => {
  const rows = [
    emptyHistoricalZone({ zoneId: 'Z-1', qty: '0' }),
    emptyHistoricalZone({ zoneId: 'Z-2', qty: '1.5' }),
    emptyHistoricalZone({ zoneId: 'Z-3', qty: '4' }),
  ];
  const prev = filledState({ zones: rows });
  const issues = historicalIssuesWithRowKeys([
    { field: 'zones.0.qty', message: 'รายการ 1: จำนวนของ A', detail: 'จำนวนของ A' },
    { field: 'zones.1.qty', message: 'รายการ 2: จำนวนของ B', detail: 'จำนวนของ B' },
  ], rows);
  const next = { ...prev, zones: [rows[1], rows[2]] };   // ลบบรรทัด 1
  const pruned = historicalPruneIssues(issues, prev, next);
  assert.deepEqual(pruned.map((issue) => issue.detail), ['จำนวนของ B']);

  const byRow = historicalLineIssues(pruned);
  assert.deepEqual([...byRow.keys()], [rows[1].key]);
  assert.deepEqual(byRow.get(rows[1].key), { qty: 'จำนวนของ B' }, 'B ย้ายขึ้นเป็นตำแหน่ง 0 แล้วยังได้ข้อความของตัวเอง');
  assert.equal(byRow.get(rows[2].key), undefined, 'แถวที่ขึ้นมาอยู่ตำแหน่งที่ 2 ต้องไม่รับข้อความของบรรทัด 2 เดิม');
  assert.equal(next.zones.findIndex((row) => row.key === rows[1].key), 0);
});

/* 🐞 สงสัยเป็นบั๊ก (ไม่แก้ source ในรอบนี้): ข้อที่อยู่ต่อหลังลบบรรทัดข้างบนยังพกป้าย "รายการ N" ของตำแหน่งเดิม
   ⇒ ก้อนบนของขั้น ② (WizardZonesStep วาด `issue.message`) พูด "รายการ 2: …" ถึงแถวที่ตอนนี้เป็น # 1
   (ใต้ช่องถูกต้องเพราะใช้ `detail` + rowKey) — แถวที่ยังไม่มีโซนไม่มีชื่อในวงเล็บช่วยให้หาเจอ */
test('🐞 รีวิว 25/09: ลบบรรทัด 1 แล้ว ข้อของบรรทัด 2 เดิมในก้อนบนพูดเลขบรรทัดปัจจุบัน (historicalIssueText)', () => {
  const sites = [{ id: 'S1', code: 'ST-1', name: 'ไซต์ 1' }];
  const zonesBySite = { S1: [{ id: 'Z1', name: 'ล็อบบี้' }, { id: 'Z2', name: 'Lobby' }] };
  const rows = [emptyHistoricalZone({ zoneId: 'Z1', siteId: 'S1' }), emptyHistoricalZone({ zoneId: 'Z2', siteId: 'S1' })];
  const issue = {
    field: 'zones.1.qty', rowKey: rows[1].key,
    message: 'รายการ 2 (Lobby): จำนวนต้องเป็นจำนวนเต็มมากกว่า 0', detail: 'จำนวนต้องเป็นจำนวนเต็มมากกว่า 0',
  };
  const before = historicalZoneLines({ zones: rows, sites, zonesBySite });
  assert.equal(historicalIssueText(issue, before), 'รายการ 2 (Lobby): จำนวนต้องเป็นจำนวนเต็มมากกว่า 0');
  const after = historicalZoneLines({ zones: [rows[1]], sites, zonesBySite });
  assert.equal(historicalIssueText(issue, after), 'รายการ 1 (Lobby): จำนวนต้องเป็นจำนวนเต็มมากกว่า 0');
  /* แถวที่ยังไม่มีโซน = ไม่มีวงเล็บ · ข้อที่ไม่ผูกแถว / ไม่มี detail / แถวหายไปแล้ว = ข้อความของ server ตามเดิม */
  const blank = emptyHistoricalZone();
  const blankLines = historicalZoneLines({ zones: [blank], sites, zonesBySite });
  assert.equal(historicalIssueText({ field: 'zones.0.zoneId', rowKey: blank.key, message: 'x', detail: 'ต้องเลือกไซต์ · โซน' }, blankLines),
    'รายการ 1: ต้องเลือกไซต์ · โซน');
  assert.equal(historicalIssueText({ field: 'vatRate', message: 'เลือก VAT' }, after), 'เลือก VAT');
  assert.equal(historicalIssueText({ field: 'zones.0.qty', rowKey: 'gone', message: 'เดิม', detail: 'd' }, after), 'เดิม');
  assert.equal(historicalIssueText({ field: 'zones.0', rowKey: rows[1].key, message: 'ไม่มี detail' }, after), 'ไม่มี detail');
});

// ── มติเจ้าของ 25/09 (รื้อขั้น ①): ก้อนแดงหลังกดไปต่อเท่านั้น · หัวเอกสารแทนแถบสรุป ──────────────────

/* 🐞 ของเดิม: ฟอร์มเปล่าเปิดมาก็เจอก้อนแดง "ต้องแก้ 1 ข้อ" (ไฟล์สัญญา) · ขั้น ② เปิดมาเจอ "เลือก VAT" — เจ้าของบอกว่ารก
   ⇒ ขั้นที่ยังไม่เคยกดไปต่อ: ไม่มีก้อนแดง · ใต้ช่องเหลือเฉพาะข้อที่พูดถึงค่าที่เพิ่งพิมพ์ (วันสัญญา — UAT 23/09 ช่องวันกลืนค่า) */
test('⭐ historicalVisibleIssues: ยังไม่กดไปต่อ = ไม่มีก้อนแดง เหลือแต่ข้อของวันสัญญา · กดแล้ว = ทุกข้อ + ก้อนแดง', () => {
  const issues = [
    { field: 'contract.file', message: 'ต้องแนบไฟล์' },
    { field: 'contract.startDate', message: 'วันเริ่มสัญญาต้องไม่เกินวันนี้', live: true },
    { field: 'contract.endDate', message: 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม', live: true },
    { field: 'vatRate', message: 'เลือก VAT' },
  ];
  const before = intakeForm.historicalVisibleIssues(issues, { revealed: false });
  assert.equal(before.summary, false, 'ยังไม่กดไปต่อ = ไม่มีก้อนแดง');
  assert.deepEqual(before.issues.map((issue) => issue.field), ['contract.startDate', 'contract.endDate'],
    'ข้อของค่าที่เพิ่งพิมพ์ขึ้นใต้ช่องทันที · ข้อ "ยังว่าง" รอจนกดไปต่อ');
  const after = intakeForm.historicalVisibleIssues(issues, { revealed: true });
  assert.equal(after.summary, true);
  assert.equal(after.issues.length, 4);
  assert.deepEqual(intakeForm.historicalVisibleIssues([], { revealed: true }), { issues: [], summary: false });
  assert.equal(intakeForm.HISTORICAL_LIVE_ISSUE_FIELDS, undefined, 'ธง live ตัดสิน ไม่ใช่ชื่อช่อง');

  /* 🐞 รีวิว 25/09: ช่องวันที่ยังว่างมี error "ต้องระบุ" แล้ว (ไม่ live) — ต้องไม่ขึ้นแดงตั้งแต่เปิดฟอร์มเปล่า */
  const blank = historicalWizardLocalIssues(emptyHistoricalWizard(), { contractFileCount: 0, todayIso: '2026-09-25' });
  assert.ok(blank.some((issue) => issue.field === 'contract.startDate'));
  assert.deepEqual(intakeForm.historicalVisibleIssues(issuesForStep(blank, 'contract'), { revealed: false }).issues, [],
    'ฟอร์มเปล่า = ไม่มีอะไรแดงสักช่อง');
  const typed = historicalWizardLocalIssues(
    { ...emptyHistoricalWizard(), contract: { ...emptyHistoricalWizard().contract, startDate: '2026-09-30' } },
    { contractFileCount: 0, todayIso: '2026-09-25' },
  );
  assert.deepEqual(
    intakeForm.historicalVisibleIssues(issuesForStep(typed, 'contract'), { revealed: false }).issues.map((issue) => issue.message),
    [CONTRACT_DATE_MESSAGES.startAfterToday], 'พิมพ์วันเริ่มเลยวันนี้ = ขึ้นทันที · ช่องอื่นที่ยังว่างยังเงียบ',
  );
  /* ซ่อนแค่การแสดง — ด่านของปุ่มยังอ่านข้อครบ (historicalNextBlock ไม่รู้จัก revealed) */
  assert.equal(historicalNextBlock(issues, 'contract').blocked, true);
});

/* 🐞 รีวิว 25/09: ช่องบังคับของขั้น ① เคยมีแต่แผนตรวจ ⇒ ฟอร์มเปล่ากด "ถัดไป" เจอแค่ไฟล์สัญญา · แนบแล้วกดอีกรอบ
   ถึงเจอชนิดเอกสาร/วัน = ทีละข้อ (form-design-rules §2 ห้าม) ⇒ จอถามครบรอบเดียว ด้วยคำเดียวกับแผน เรียงตามจอ */
test('🐞 ขั้น ① ช่องบังคับครบในรอบเดียว — เรียงตามลำดับบนจอ · ข้อความเดียวกับที่แผนตีกลับคำต่อคำ', () => {
  const blank = emptyHistoricalWizard();
  const local = issuesForStep(historicalWizardLocalIssues(blank, { contractFileCount: 0, todayIso: '2026-09-25' }), 'contract');
  assert.deepEqual(local.map((issue) => issue.field), [
    'customerId', 'ownerId', 'contract.docKind', 'contract.startDate', 'contract.endDate', 'contract.file',
  ]);
  assert.ok(local.every((issue) => issue.live !== true), 'ข้อ "ยังไม่กรอก" ไม่ live — รอจนกดไปต่อ');
  const plan = planHistoricalServiceOrder(historicalWizardBody(blank, {}), {
    ...planCtx, customer: null, owner: null, todayIso: '2026-09-25',
  });
  for (const issue of local.filter((item) => item.field !== 'contract.file')) {
    const server = plan.errors.find((error) => error.field === issue.field);
    assert.ok(server, `แผนต้องตีกลับ ${issue.field} ด้วย`);
    assert.equal(issue.message, server.message, `${issue.field}: ข้อความบนจอ = ข้อความของแผน`);
  }
  /* ปุ่ม "ถัดไป" พาไปช่องแรกบนจอ */
  assert.equal(historicalNextBlock(local, 'contract').field, 'customerId');
  /* กรอกครบแล้ว = ไม่มีข้อ "ต้องระบุ" ค้าง */
  assert.deepEqual(historicalWizardLocalIssues(filledState(), { contractFileCount: 1, evidenceFileCount: 1 }), []);
});

/* ⭐ ช่องสรุปบนหัวขั้น ① = แถวชุดเดียวกับแถบสรุป (historicalAsideRows) ⇒ สองที่พูดคำเดียวกันเสมอ */
test('⭐ historicalContractFacts: ลูกค้า · AE · ช่วงสัญญา · ไฟล์ จากแถวของแถบสรุป · ค่าว่าง = null (ขีด)', () => {
  const rows = intakeForm.historicalAsideRows(filledState(), {
    customerLabel: 'AR-354 · บริษัท พีเอ็มแอลอินเตอร์ จำกัด', ownerLabel: 'Kamonrat', contractFileCount: 1,
  });
  const facts = intakeForm.historicalContractFacts(rows);
  assert.deepEqual(facts.map((fact) => fact.key), ['customer', 'owner', 'span', 'files']);
  assert.deepEqual(facts.map((fact) => fact.label), ['ลูกค้า', 'AE ผู้ดูแล', 'ช่วงสัญญา', 'ไฟล์เอกสาร']);
  assert.equal(facts[0].value, 'AR-354 · บริษัท พีเอ็มแอลอินเตอร์ จำกัด');
  assert.equal(facts[1].value, 'Kamonrat');
  assert.equal(facts[3].value, 'แนบแล้ว 1 ไฟล์');
  const spanRow = rows.find((row) => row.id === 'span');
  assert.equal(facts[2].value, spanRow.value, 'ช่วงสัญญาพูดคำเดียวกับแถบสรุป');
  const blank = intakeForm.historicalContractFacts(intakeForm.historicalAsideRows(emptyHistoricalWizard(), { contractFileCount: null }));
  assert.deepEqual(blank.map((fact) => fact.value), [null, null, null, null], 'ยังไม่รู้ = ขีด ไม่ใช่ศูนย์');
});

test('⭐ historicalDocStatusLabel: ยังไม่ออกใบ · ร่าง · ถูกตีกลับ', () => {
  assert.equal(intakeForm.historicalDocStatusLabel(emptyHistoricalWizard()), 'ยังไม่ออกใบ');
  assert.equal(intakeForm.historicalDocStatusLabel({ orderId: 'SO-1', status: 'draft' }), 'ฉบับร่าง — ยังไม่ส่งอนุมัติ');
  assert.equal(intakeForm.historicalDocStatusLabel({ orderId: 'SO-1', status: 'rejected' }), 'ถูกตีกลับ — แก้แล้วส่งใหม่');
});

/* ⭐ จุดบนรางเดินกติกาเดียวกับก้อนแดง — ขั้นที่ยังไม่เคยกดไปต่อไม่ขึ้นสี "มีข้อต้องแก้" · ข้อความ "ยังไปขั้นนี้ไม่ได้" ยังครบ */
test('⭐ historicalWizardRail: revealedSteps คุมจุด "มีข้อต้องแก้" · ไม่ส่ง = นับทุกขั้นแบบเดิม', () => {
  const localIssues = [{ field: 'contract.file', message: 'ต้องแนบไฟล์' }];
  const hidden = historicalWizardRail(emptyHistoricalWizard(), { step: 'contract', localIssues, revealedSteps: new Set() });
  assert.equal(hidden[0].issues, 0);
  assert.notEqual(hidden[0].tone, 'some');
  assert.match(hidden[1].blocked || '', /ต้องแนบไฟล์/, 'ขั้นข้างหน้ายังบอกเหตุที่ไปไม่ได้');
  const shown = historicalWizardRail(emptyHistoricalWizard(), { step: 'contract', localIssues, revealedSteps: new Set(['contract']) });
  assert.equal(shown[0].tone, 'some');
  assert.equal(historicalWizardRail(emptyHistoricalWizard(), { step: 'contract', localIssues })[0].tone, 'some');
});

/* 🐞 UAT 25/09: ขั้น ③ ของใบใหม่ถูกต้อนรับด้วยก้อนแดง — ข้อ "ยังว่าง" ของขั้นข้างหน้าติดมากับพรีวิวทุกครั้ง
   ⇒ error ที่พกมาเปิดเผยขั้นปลายทางเฉพาะเมื่อขั้นนั้นมีของอยู่แล้ว */
test('🐞 historicalStepHasInput: ขั้นว่างไม่ถูกเปิดเผยตอนเดินมาถึง · ขั้นที่มีของ (ใบที่ถูกตีกลับ) ถูกเปิดเผย', () => {
  const blank = emptyHistoricalWizard();
  assert.equal(intakeForm.historicalStepHasInput(blank, 'zones'), false);
  assert.equal(intakeForm.historicalStepHasInput(blank, 'money'), false);
  assert.equal(intakeForm.historicalStepHasInput(blank, 'contract'), false);
  const filled = filledState();
  assert.equal(intakeForm.historicalStepHasInput(filled, 'zones'), true);
  assert.equal(intakeForm.historicalStepHasInput(filled, 'money'), true);
  assert.equal(intakeForm.historicalStepHasInput(filled, 'contract'), true);
  /* ตอบงวดยกมาแล้ว (แม้ "ไม่เคยเก็บ" และยังไม่มีงวด) = มีของแล้ว */
  assert.equal(intakeForm.historicalStepHasInput({ ...blank, hasOpening: false }, 'money'), true);
  assert.equal(intakeForm.historicalStepHasInput({ ...blank, installments: [emptyHistoricalInstallment()] }, 'money'), true);
  assert.equal(intakeForm.historicalStepHasInput(blank, 'review'), true);
});

// ── รีวิว 25/09 รอบขั้น ③ — ข้อที่ยืนยันแล้ว ──────────────────────────────────────────────

/* 🐞 ใบกลายเป็น ฿0 หลังตอบขั้น ③ (ส่วนลด 100% ที่ขั้น ②) — ขั้น ③ ซ่อนทุกช่อง แต่ body เคยส่งงวดเดิม ⇒ ทางตัน */
test('🐞 รีวิว 25/09: ใบ ฿0 = body ไม่ส่งงวดยกมาและงวด (แผนรับได้) · ของที่คีย์ไว้ยังอยู่ใน state', () => {
  const full = filledState({ openingFull: true, notes: 'แถมฟรี' });
  const body = historicalWizardBody(full, { totalAmount: 0 });
  assert.equal(body.opening, null);
  assert.deepEqual(body.installments, []);
  const none = historicalWizardBody(filledState({ hasOpening: false, notes: 'แถมฟรี' }), { totalAmount: 0 });
  assert.deepEqual([none.opening, none.installments], [null, []]);
  assert.equal(full.openingFull, true, 'state ไม่ถูกแก้ — ยอดกลับมาเมื่อไรคำตอบยังอยู่');
  /* แผนของจริงรับ body นี้ (ใบ ฿0 ส่วนลด 100%) */
  const zeroState = filledState({
    openingFull: true, notes: 'แถมฟรี', discountType: 'percent', discountValue: '100',
  });
  const plan = planHistoricalServiceOrder(historicalWizardBody(zeroState, {}), planCtx);
  assert.equal(plan.zeroValue, true);
  assert.deepEqual(plan.errors.filter((e) => /^(opening|installments)/.test(e.field)), [], JSON.stringify(plan.errors));
  /* รางพูดธงเดียวกับขั้น ③ (ไม่ต้องรอแผน) */
  const rail = historicalWizardRail(zeroState, { step: 'money', zeroValue: true });
  assert.equal(rail.find((item) => item.key === 'money').summary, 'ใบยอด 0 บาท — ไม่มีงวด');
});

/* 🐞 สัญญาเริ่มวันที่ 29–31: วันครบกำหนดแบบ "สิ้นเดือน"/"ทุกวันที่ n" เคยซ้ำเดือนเดียวกันสองงวดและไม่มีงวดในเดือนสั้น */
test('🐞 รีวิว 25/09: วันครบกำหนดเดือนละหนึ่งวันเสมอ แม้สัญญาเริ่มวันที่ 29–31', () => {
  for (const [from, to, rule, day] of [
    ['2025-01-31', '2026-01-30', 'monthEnd', ''], ['2025-01-31', '2026-01-30', 'day', '31'],
    ['2025-10-30', '2026-10-29', 'day', '30'], ['2025-01-29', '2026-01-28', 'day', '29'],
  ]) {
    const pv = intakeForm.historicalSplitPreview({ from, to, amount: 1200, period: '1', dueRule: rule, dueDay: day });
    const dues = pv.rows.map((row) => row.dueDate);
    assert.equal(new Set(dues).size, dues.length, `${from} ${rule}${day}: ซ้ำ ${dues.join(',')}`);
    assert.equal(new Set(dues.map((d) => d.slice(0, 7))).size, 12, `${from}: ต้องได้ 12 เดือนไม่ซ้ำ`);
    assert.ok(pv.rows.every((row) => row.dueDate <= row.coversTo), 'ครบกำหนดไม่เลยวันสิ้นสุดของงวดนั้น');
  }
  const feb = intakeForm.historicalSplitPreview({ from: '2025-10-30', to: '2026-10-29', amount: 1200, period: '1', dueRule: 'day', dueDay: '30' });
  assert.ok(feb.rows.some((row) => row.dueDate === '2026-02-28'), 'เดือนที่ไม่มีวันที่ 30 ใช้สิ้นเดือน');
});

/* 🐞 สัญญาเริ่มวันที่ 31 จ่ายถึงสิ้นเดือนที่ 3 — ป้ายบอก "ครบ 3 เดือนพอดี" แต่หน้าต่างแบ่งงวดเหลือแค่ก้อนเดียว */
test('🐞 รีวิว 25/09: ช่วงที่เหลือแบ่งบนตารางเดือนของสัญญา (สัญญาเริ่มวันที่ 31)', () => {
  const span = intakeForm.historicalRemainingSpan({ from: '2025-07-01', to: '2026-03-30', gridStart: '2025-03-31' });
  assert.deepEqual(span, { months: 9, extraDay: false, gridStart: '2025-03-31', offset: 3 });
  const opts = intakeForm.historicalSplitOptions({ from: '2025-07-01', to: '2026-03-30', gridStart: '2025-03-31' });
  assert.deepEqual(opts.options.filter((o) => !o.disabled).map((o) => o.value), ['once', '1', '3']);
  const pv = intakeForm.historicalSplitPreview({
    from: '2025-07-01', to: '2026-03-30', gridStart: '2025-03-31', amount: 900, period: '3', dueRule: 'start',
  });
  assert.deepEqual(pv.rows.map((row) => [row.coversFrom, row.coversTo]),
    [['2025-07-01', '2025-09-30'], ['2025-10-01', '2025-12-30'], ['2025-12-31', '2026-03-30']]);
  assert.ok(coverageIsContinuous(pv.rows, { start: '2025-07-01', end: '2026-03-30' }));
  /* ไม่อยู่บนตาราง = นับจากช่วงที่เหลือเองแบบเดิม */
  assert.equal(intakeForm.historicalRemainingSpan({ from: '2026-04-02', to: '2026-12-31', gridStart: '2026-01-01' }), null);
});

/* 🐞 งวดยกมาเกินยอดใบ — เคยโทษ "งวดอื่นรวมกันเกิน" ที่งวดสุดท้าย ทั้งที่ผิดที่ช่องยอดที่เก็บแล้ว */
test('🐞 รีวิว 25/09: งวดยกมาเกินยอดใบ = ข้อของช่องยอดที่เก็บแล้วเท่านั้น', () => {
  const state = filledState({ opening: { amount: '300000', coversTo: '2026-09-30', paidOn: '2026-09-22', note: '' } });
  const issues = intakeForm.historicalMoneyIssues(state, { evidenceFileCount: 1, todayIso: '2026-09-25', totalAmount: 261936 });
  assert.ok(issues.some((issue) => issue.field === 'opening.amount' && /เกิน/.test(issue.message)));
  assert.ok(!issues.some((issue) => /^installments\.\d+\.amount$/.test(issue.field)), JSON.stringify(issues));
});

test('🐞 รีวิว 25/09: "ยังไม่เคยจ่าย" บอกหลักฐานที่อัปไว้แล้วในคำถามด้วย (ไม่ผูกกับใบอีก)', () => {
  const state = filledState({ openingEvidence: [{ storagePath: 'x/a.pdf', fileName: 'a.pdf' }], opening: { amount: '', coversTo: '', paidOn: '', note: '' } });
  const change = intakeForm.historicalOpeningModeChange(state, 'none');
  assert.equal(change.ask, true, 'มีหลักฐานบนเซิร์ฟเวอร์ = ต้องถามแม้ช่องอื่นว่าง');
  assert.match(change.description, /หลักฐานที่แนบไว้แล้ว 1 ไฟล์/);
  assert.equal(intakeForm.historicalOpeningModeChange(emptyHistoricalWizard(), 'none').ask, false, 'ตอบครั้งแรกไม่ถาม');
  assert.deepEqual(intakeForm.historicalOpeningModeChange(filledState({ openingFull: true }), 'part').ask, false);
  const toFull = intakeForm.historicalOpeningModeChange(filledState(), 'full');
  assert.equal(toFull.ask, true);
  assert.deepEqual(toFull.patch, { hasOpening: true, openingFull: true, installments: [] });
});

/* 🐞 ลบงวดบนแล้วข้อของ server (ชื่อช่องตามลำดับตอนตรวจ) ไม่ชนข้อสดของจอ ⇒ ข้อเดียวขึ้นสองบรรทัด */
test('🐞 รีวิว 25/09: ข้อที่จอตรวจเองกับข้อของ server ช่องเดียวกัน = ข้อเดียว (เทียบด้วย key ของแถว + ช่อง)', () => {
  const local = [{ field: 'installments.1.label', rowKey: 'inst-b', message: 'งวดที่ 2: ต้องกรอกรายละเอียดงวด', detail: 'x' }];
  const server = [
    { field: 'installments.2.label', rowKey: 'inst-b', message: 'งวดที่ 3: ชื่องวดต้องมี 1–120 ตัวอักษร', detail: 'y' },
    { field: 'installments.2.dueDate', rowKey: 'inst-b', message: 'งวดที่ 3: ต้องระบุวันครบกำหนด', detail: 'z' },
    { field: 'vatRate', message: 'เลือก VAT' },
  ];
  const merged = intakeForm.historicalMergeIssues(local, server);
  assert.deepEqual(merged.map((issue) => issue.field), ['installments.1.label', 'installments.2.dueDate', 'vatRate']);
  assert.deepEqual(intakeForm.historicalMergeIssues([{ field: 'vatRate', message: 'a' }], [{ field: 'vatRate', message: 'b' }])
    .map((issue) => issue.message), ['a'], 'ช่องที่ไม่มีแถว เทียบด้วยชื่อช่องแบบเดิม');
});

test('⭐ ป้ายจำนวนเดือนตัวเดียวของทุกจอ — สัญญาจบตรงวันครบรอบบอกด้วย', () => {
  assert.equal(contractSpan('2026-01-01', '2026-12-31').monthsText, '12 เดือน');
  assert.equal(contractSpan('2025-09-25', '2026-09-25').monthsText, '12 เดือน · จบวันครบรอบ');
  assert.equal(contractSpan('2026-01-01', '2026-12-30').monthsText, null);
  const by = Object.fromEntries(historicalAsideRows(filledState({ contract: { ...CONTRACT, startDate: '2025-09-25', endDate: '2026-09-25' } }), {})
    .map((row) => [row.id, row.value]));
  assert.match(by.span, /12 เดือน · จบวันครบรอบ$/);
});

// ══ PR-D · ใบย้อนหลังงานบริการ: แพ็คต่อรอบ + รอบบังคับ + วันวางบิลขั้น ③ (mig 0394 · r2 S12 · IMPL_PLAN_D §3–§4.2) ══════════

/* ⭐ แถวใหม่ทุกทาง (เพิ่มรายการ · เพิ่มหลายโซน · โหลดใบมาแก้) มีช่องแพ็คต่อรอบ · งวดมีช่องวันวางบิล — เริ่มว่างเสมอ
   (ไม่มีค่าตั้งต้นให้การตัดสินใจ: ผลประเมินเป็นชิปให้กดใช้ ไม่ใช่ค่าที่เติมให้เงียบ ๆ) */
test('PR-D ⭐ แถวว่างมี packsPerRound = "" · งวดว่างมี billingDate = "" · defaults เติมได้', () => {
  assert.equal(emptyHistoricalZone().packsPerRound, '');
  assert.equal(emptyHistoricalZone({ packsPerRound: 3 }).packsPerRound, '3');
  assert.equal(emptyHistoricalZone({ packsPerRound: null }).packsPerRound, '');
  assert.equal(emptyHistoricalInstallment().billingDate, '');
  assert.equal(emptyHistoricalInstallment({ billingDate: '2026-10-05' }).billingDate, '2026-10-05');
  assert.equal(intakeForm.historicalAddInstallment(filledState()).at(-1).billingDate, '', 'งวดใหม่จากปุ่ม "เพิ่มงวด" ยังไม่มีวันวางบิล');
  const split = intakeForm.historicalSplitRows(intakeForm.historicalSplitPreview({
    from: '2026-01-01', to: '2026-03-31', amount: 300, period: '1', dueRule: 'start',
  }));
  assert.deepEqual(split.map((row) => row.billingDate), ['', '', ''], 'แผ่นแบ่งงวดตั้งกำหนดชำระอย่างเดียว (DD5)');
});

/* ⭐ โหลดใบมาแก้: แพ็คต่อรอบมาจาก `order.lineZones` (GET ใบ — แถวโซนของงานบริการ · D3) จับคู่ด้วย id บรรทัด
   · วันวางบิลมาจากงวดจริง (select('*')) · งวดยกมาไม่มีวันวางบิลเสมอ
   🔴 เติมผิด/ไม่เติม = เปิดใบมาแก้แล้วแพ็คว่างทั้งใบ ⇒ กดถัดไปแดงทุกบรรทัด ชวนคีย์ใหม่จากความจำ (DD17) */
const PRD_ORDER = {
  ...ORDER,
  lineZones: [
    { lineId: 'SOL-1', zoneId: 'ZN-1', packsPerRound: 2, rounds: 12 },
    { lineId: 'SOL-2', zoneId: 'ZN-2', packsPerRound: 1, rounds: 12 },
  ],
  installments: ORDER.installments.map((row) => (row.kind === 'opening'
    ? { ...row, billingDate: null }
    : { ...row, billingDate: '2026-10-05' })),
};

test('PR-D ⭐ wizardStateFromOrder: แพ็คต่อรอบจาก lineZones (ตาม id บรรทัด) · วันวางบิลของงวดที่ยังต้องเก็บ', () => {
  const state = wizardStateFromOrder(PRD_ORDER);
  assert.deepEqual(state.zones.map((z) => [z.zoneId, z.packsPerRound]), [['ZN-1', '2'], ['ZN-2', '1']], 'เรียงตามบรรทัด ไม่ใช่ตาม lineZones');
  assert.deepEqual(state.installments.map((r) => r.billingDate), ['2026-10-05']);
  assert.ok(!('billingDate' in state.opening), 'งวดยกมาไม่มีช่องวันวางบิล');

  /* ไม่มี lineZones (ใบก่อน 0394 · GET รุ่นก่อน) / ไม่มีแถวของบรรทัดนั้น / ค่า null = ว่าง ไม่ใช่เดา */
  assert.deepEqual(wizardStateFromOrder(ORDER).zones.map((z) => z.packsPerRound), ['', '']);
  const partial = wizardStateFromOrder({ ...PRD_ORDER, lineZones: [{ lineId: 'SOL-2', zoneId: 'ZN-2', packsPerRound: null }] });
  assert.deepEqual(partial.zones.map((z) => z.packsPerRound), ['', '']);
  const other = wizardStateFromOrder({ ...PRD_ORDER, lineZones: [{ lineId: 'SOL-OTHER', zoneId: 'ZN-1', packsPerRound: 9 }] });
  assert.deepEqual(other.zones.map((z) => z.packsPerRound), ['', ''], 'แถวของบรรทัดอื่นไม่ถูกยืม');
  assert.deepEqual(wizardStateFromOrder(ORDER).installments.map((r) => r.billingDate), [''], 'ไม่มีวันวางบิล = ว่าง');
});

test('PR-D ⭐ ไป-กลับ: ใบ → ฟอร์ม → body → แผน ได้แพ็คต่อรอบและวันวางบิลชุดเดิม (ตัวเลขใน RPC)', () => {
  const state = wizardStateFromOrder(PRD_ORDER);
  const body = historicalWizardBody(state, { totalAmount: 261936 });
  assert.deepEqual(body.zones.map((z) => [z.packsPerRound, z.rounds]), [['2', '12'], ['1', '12']]);
  assert.deepEqual(body.installments.map((r) => r.billingDate), ['2026-10-05']);
  assert.ok(!('billingDate' in body.opening));
  const plan = planHistoricalServiceOrder(body, planCtx);
  assert.deepEqual(plan.errors.filter((e) => /^zones\.|billingDate/.test(e.field)), []);
  assert.deepEqual(plan.lines.map((l) => l.packsPerRound), [2, 1]);
  assert.deepEqual(plan.installments.map((r) => r.billingDate), ['2026-10-05']);
  const args = historicalServiceRpcArgs(plan, 'update');
  assert.deepEqual(args.p_lines.map((l) => l.packsPerRound), [2, 1]);
  assert.deepEqual(args.p_installments.map((r) => r.billingDate ?? 'ไม่มีคีย์'), ['ไม่มีคีย์', '2026-10-05']);
});

/* ⭐ body ของงวดส่งวันวางบิลตามห่วงโซ่ — งวดที่ยังต้องเก็บทุกงวด (ว่าง = null) · จ่ายครบทั้งใบ = ไม่มีงวดให้ส่ง */
test('PR-D ⭐ ห่วงโซ่งวดพกวันวางบิล · body ส่ง text หรือ null · ช่องว่างล้วน = null', () => {
  const state = filledState({
    installments: [
      emptyHistoricalInstallment({ label: 'ต.ค.', amount: '20000', dueDate: '2026-10-01', coversTo: '2026-10-31', billingDate: ' 2026-09-25 ' }),
      emptyHistoricalInstallment({ label: 'พ.ย.–ธ.ค.', dueDate: '2026-11-01', billingDate: '   ' }),
    ],
  });
  const chain = intakeForm.historicalInstallmentChain(state, { totalAmount: 261936 });
  assert.deepEqual(chain.rows.map((row) => row.billingDate), ['2026-09-25', '']);
  const body = historicalWizardBody(state, { totalAmount: 261936 });
  assert.deepEqual(body.installments.map((row) => row.billingDate), ['2026-09-25', null]);
  assert.deepEqual(historicalWizardBody(filledState({ openingFull: true }), { totalAmount: 261936 }).installments, []);
});

/* ⭐ ช่องใหม่ของบรรทัดได้ที่วางใต้ช่องของตัวเอง (`zones.<i>.packsPerRound`) · แก้ช่องนั้นแล้วข้อความหาย ·
   ข้อระดับแถว (ผูกช่องไม่ได้) ดับเมื่อช่องไหนของแถวเปลี่ยน — รวมแพ็คต่อรอบ */
test('PR-D ⭐ LINE_SLOT_KEYS: zones.<i>.packsPerRound ลงใต้ช่องแพ็คต่อรอบ · prune เมื่อแก้แพ็คต่อรอบ', () => {
  const A = emptyHistoricalZone({ zoneId: 'Z-1', productId: 'PRD-1', qty: '3', rounds: '12', packsPerRound: '0' });
  const B = emptyHistoricalZone({ zoneId: 'Z-2', productId: 'PRD-1', qty: '3', rounds: '12', packsPerRound: '' });
  const zones = [A, B];
  const issues = historicalIssuesWithRowKeys([
    { field: 'zones.0.packsPerRound', message: 'รายการ 1: p', detail: HISTORICAL_LINE_MESSAGES.packs },
    { field: 'zones.1.packsPerRound', message: 'รายการ 2: m', detail: HISTORICAL_LINE_MESSAGES.packsMissing },
    { field: 'zones.1', message: 'รายการ 2: แถว', detail: 'แถว' },
  ], zones);
  const byRow = historicalLineIssues(issues);
  assert.deepEqual(byRow.get(A.key), { packsPerRound: HISTORICAL_LINE_MESSAGES.packs });
  assert.deepEqual(byRow.get(B.key), { packsPerRound: HISTORICAL_LINE_MESSAGES.packsMissing, row: 'แถว' });
  const prev = { ...filledState(), zones };
  const edit = (next) => historicalPruneIssues(issues, prev, { ...prev, zones: next }).map((issue) => issue.field);
  assert.deepEqual(edit([{ ...A, packsPerRound: '2' }, B]), ['zones.1.packsPerRound', 'zones.1'], 'แก้แพ็คของแถว A = ข้อของ A หาย');
  assert.deepEqual(edit([{ ...A, rounds: '6' }, B]), ['zones.0.packsPerRound', 'zones.1.packsPerRound', 'zones.1'],
    'แก้ช่องอื่น = ข้อของช่องแพ็คยังจริงอยู่');
  assert.deepEqual(edit([A, { ...B, packsPerRound: '1' }]), ['zones.0.packsPerRound'], 'ข้อระดับแถวดับเมื่อช่องไหนของแถวเปลี่ยน');
  assert.equal(historicalIssueText({ ...issues[0] }, historicalZoneLines({ zones })), `รายการ 1: ${HISTORICAL_LINE_MESSAGES.packs}`);
  assert.equal(stepOfField('zones.0.packsPerRound'), 'zones');
  assert.equal(historicalFieldAnchorId('zones.0.packsPerRound'), 'hist-f-zones-0-packsperround');
});

/* ⭐ วันวางบิลผิดรูป = ข้อของช่องนั้น (แดงหลังกด "ถัดไป" — ไม่ live) · ว่างได้ · ตัวตรวจเดียวกับแผน (normalizeInstallmentBilling) */
test('PR-D ⭐ historicalMoneyIssues: วันวางบิลผิดรูป/ปีผิด = installments.<i>.billingDate (ไม่ live) · ว่างผ่าน · prune เมื่อแก้', () => {
  const rows = [
    emptyHistoricalInstallment({ label: 'ต.ค.', amount: '20000', dueDate: '2026-10-01', coversTo: '2026-10-31', billingDate: '2026-02-30' }),
    emptyHistoricalInstallment({ label: 'พ.ย.–ธ.ค.', dueDate: '2026-11-01', billingDate: '2200-01-01' }),
  ];
  const state = filledState({ installments: rows });
  const issues = intakeForm.historicalMoneyIssues(state, { evidenceFileCount: 1, todayIso: '2026-09-25', totalAmount: 261936 })
    .filter((issue) => issue.field.endsWith('.billingDate'));
  assert.deepEqual(issues, [
    { field: 'installments.0.billingDate', message: 'งวดที่ 2: วันวางบิลไม่ถูกต้อง', detail: 'วันวางบิลไม่ถูกต้อง', rowKey: rows[0].key },
    { field: 'installments.1.billingDate', message: 'งวดที่ 3: ปีของวันวางบิลผิด', detail: 'ปีของวันวางบิลผิด', rowKey: rows[1].key },
  ]);
  assert.ok(issues.every((issue) => issue.live !== true), 'แดงหลังกดเท่านั้น (กฎบ้าน)');
  assert.deepEqual(intakeForm.historicalVisibleIssues(issues, { revealed: false }), { issues: [], summary: false });
  assert.equal(intakeForm.historicalVisibleIssues(issues, { revealed: true }).issues.length, 2);
  /* ข้อความเดียวกับแผน — ขั้น ③ ของจอกับพรีวิวของ server พูดคำเดียว */
  const plan = planHistoricalServiceOrder(historicalWizardBody(state, { totalAmount: 261936 }), planCtx);
  assert.deepEqual(plan.errors.filter((e) => e.field.endsWith('.billingDate')).map((e) => e.message), issues.map((i) => i.message));
  /* ผ่าน: ว่าง / วันที่ถูก */
  const fine = filledState({ installments: [emptyHistoricalInstallment({ ...rows[0], billingDate: '' }), emptyHistoricalInstallment({ ...rows[1], billingDate: '2026-11-25' })] });
  assert.ok(!intakeForm.historicalMoneyIssues(fine, { evidenceFileCount: 1, totalAmount: 261936 }).some((i) => i.field.endsWith('.billingDate')));
  /* ใต้ช่องของแถว · prune เมื่อช่องนั้นเปลี่ยน */
  const byRow = intakeForm.historicalInstallmentIssues(issues);
  assert.equal(byRow.get(rows[0].key).billingDate, 'วันวางบิลไม่ถูกต้อง');
  const prev = state;
  const next = { ...state, installments: [{ ...rows[0], billingDate: '2026-09-25' }, rows[1]] };
  assert.deepEqual(historicalPruneIssues(issues, prev, next).map((issue) => issue.field), ['installments.1.billingDate']);
  assert.equal(stepOfField('installments.0.billingDate'), 'money');
  assert.equal(historicalFieldAnchorId('installments.0.billingDate'), 'hist-f-installments-0-billingdate');
});

/* ⭐ รหัสของ 0394 (P4/P5) พาไปขั้น ② ที่มีช่องให้แก้ — ไม่ใช่ "รหัสที่ระบบไม่รู้จัก" */
test('PR-D ⭐ historicalSaveExit: historical_so_line_rounds_required / _packs_invalid → ขั้น ②', () => {
  for (const code of ['historical_so_line_rounds_required', 'historical_so_line_packs_invalid']) {
    const bad = historicalSaveExit({ status: 400, data: { code, error: 'x' } });
    assert.deepEqual([bad.kind, bad.goToStep, bad.canEdit], ['invalid', 'zones', true], code);
    const blocked = historicalSaveExit({ status: 409, data: { code, error: 'x' } });
    assert.deepEqual([blocked.kind, blocked.goToStep, blocked.unmapped], ['blocked', 'zones', false], code);
  }
});

test('PR-D ⭐ HISTORICAL_SERVICE_TEXT: คำของขั้น ② และหน้าต่างเพิ่มหลายโซน (§3.1–§3.2) — ที่เดียวของคำว่า "แพ็ค"', () => {
  const T = intakeForm.HISTORICAL_SERVICE_TEXT;
  assert.ok(Object.isFrozen(T) && Object.isFrozen(T.bulk));
  /* ⭐ มติเจ้าของ 29/09 (ใบใหม่และใบย้อนหลัง): ป้ายช่อง = "แต่ละครั้งกี่แพ็ค" (SERVICE_PACKS_LABEL) */
  assert.equal(T.packsLabel, 'รอบละกี่แพ็ค');
  assert.equal(T.packsUnit, 'แพ็ค');
  assert.equal(T.packsAria('รายการ 2'), 'รอบละกี่แพ็ค รายการ 2');
  /* มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ
     ⇒ คำใต้ช่องบอกผู้คีย์ตรง ๆ ว่าค่าที่เก็บยังเป็นจำนวนรอบที่ TS เข้าโซน และ 1 เดือน = 1 รอบ (ของเดิม 'บังคับ · จำนวนครั้งที่ต้องเข้าโซนนี้ตลอดสัญญา') */
  assert.equal(T.roundsNote, 'บังคับ · จำนวนรอบที่ TS เข้าโซนนี้ตลอดสัญญา — 1 เดือน = 1 รอบ');
  assert.equal(T.assessed(12), 'ประเมินไว้ 12 แพ็ค');
  assert.equal(T.assessed(1200), 'ประเมินไว้ 1,200 แพ็ค');
  assert.equal(T.useAssessed, 'ใช้');
  assert.equal(T.useAssessedAria(3, 'รายการ 1'), 'ใช้ผลประเมิน 3 แพ็คในช่องรอบละกี่แพ็คของรายการ 1');
  assert.equal(T.lineTotal(24), 'รวมทั้งรายการ 24 แพ็ค', 'คำเดียวกับท้ายบรรทัดของใบใหม่');
  assert.equal(T.assessFailed, 'อ่านผลประเมินของโซนไม่สำเร็จ — ใส่รอบละกี่แพ็คเองได้ (ไม่กระทบการเลือกโซน)');
  assert.equal(T.assessRetry, 'ลองอ่านผลประเมินอีกครั้ง');
  assert.equal(T.bulk.title, 'เพิ่มหลายโซน');
  assert.equal(T.bulk.subtitle,
    /* มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ (ของเดิม '… จำนวน · จำนวนรอบบริการ · รอบละกี่แพ็คทีเดียว') */
    /* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติเจ้าของ 08/10 ข้อ A2 · แผน IMPL_PLAN_PR5 §2.7 / §5 แถว G10): + "· แพ็ค/เดือน" ต่อจากแพ็คเกจ —
       หน้าต่างมีช่องเลขแพ็คของทุกบรรทัดแล้ว (ลำดับคำ = ลำดับช่อง: แพ็คเกจ · แพ็ค/เดือน · จำนวน · รอบละกี่แพ็ค · จำนวนรอบบริการ) */
    'ติ๊กโซนแล้วใส่แพ็คเกจ · แพ็ค/เดือน · จำนวน · รอบละกี่แพ็ค · จำนวนรอบบริการทีเดียว — ได้หนึ่งบรรทัดต่อโซน แก้ทีละบรรทัดต่อได้ในตาราง · บรรทัดที่มีอยู่แล้วไม่ถูกแตะ');
  /* งวด PR-5 (D8): ช่องเลขแพ็คของทุกบรรทัดในหน้าต่าง — ไม่บังคับ (ว่าง = ใส่ทีละบรรทัดในตาราง) */
  assert.deepEqual([T.bulk.packQtyLabel, T.bulk.packQtyHint, T.bulk.packQtyAria],
    ['แพ็ค/เดือน (ทุกบรรทัด)', 'เว้นว่างได้ — ใส่ทีละบรรทัดในตาราง', 'แพ็ค/เดือนของทุกบรรทัดที่จะเพิ่ม']);
  /* PR-5 D1(ก) (มติเจ้าของ 12/10 ข้อ A8 "ปุ่มรับค่า + เตือน"): ชิปของสองช่องงานบริการ + คำเตือนของแถว */
  assert.ok(Object.isFrozen(T.quoteLink));
  assert.deepEqual(Object.keys(T.quoteLink), ['packsSeed', 'packsSeedAria', 'roundsSeed', 'roundsSeedAria', 'packsDiffer', 'monthsDiffer', 'suffix']);
  assert.equal(T.quoteLink.packsSeed(2), 'ตาม “แพ็ค/เดือน”: 2');
  assert.equal(T.quoteLink.packsSeed(1200), 'ตาม “แพ็ค/เดือน”: 1,200');
  assert.equal(T.quoteLink.packsSeedAria(2, 'รายการ 1'), 'ใช้เลข “แพ็ค/เดือน” 2 ในช่องรอบละกี่แพ็คของรายการ 1');
  assert.equal(T.quoteLink.roundsSeed(12), 'ตามจำนวน: 12 เดือน');
  assert.equal(T.quoteLink.roundsSeedAria(12, 'รายการ 1'), 'ใช้จำนวน 12 เดือนในช่องจำนวนรอบบริการของรายการ 1');
  assert.equal(T.quoteLink.packsDiffer(2, 1), '“แพ็ค/เดือน” 2 ≠ รอบละกี่แพ็ค 1');
  assert.equal(T.quoteLink.monthsDiffer(12, 6), 'จำนวน 12 ≠ จำนวนรอบบริการ 6');
  assert.equal(T.quoteLink.suffix, 'ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  assert.ok(historicalQuoteServiceMismatch([{ packQty: 2, qty: 12, packsPerRound: 1, rounds: 12 }]).text.endsWith(` — ${T.quoteLink.suffix}`),
    'ท้ายประโยคของแถว = ท้ายประโยคของทั้งใบ (ขั้น ④ · หน้าต่างอนุมัติ) คำเดียวกัน');
  /* ช่องเดิมของหน้าต่าง (คำคงเดิม — ย้ายมาอยู่ที่นี่ให้ตัวห่อใช้) */
  assert.deepEqual([T.bulk.packageLabel, T.bulk.qtyLabel, T.bulk.priceLabel, T.bulk.priceHint],
    ['แพ็คเกจ', 'จำนวน (ต่อบรรทัด)', 'ราคา/หน่วย', 'จากฐานข้อมูลสินค้า']);
  assert.equal(T.bulk.qtyHint('แพ็คเกจ'), 'หน่วย: แพ็คเกจ · เว้นว่างได้ — ใส่ทีละบรรทัดทีหลัง');
  assert.equal(T.bulk.qtyHint(null), 'หน่วย: — · เว้นว่างได้ — ใส่ทีละบรรทัดทีหลัง');
  assert.equal(T.bulk.packsLabel, 'รอบละกี่แพ็ค (ทุกบรรทัด)');
  /* ⭐ มติเจ้าของ 29/09: คำเรียกรอบ = "จำนวนรอบบริการ" (SERVICE_ROUNDS_LABEL) — ป้าย + aria ของช่องรอบทุกบรรทัด */
  assert.equal(T.bulk.roundsLabel, 'จำนวนรอบบริการ (ทุกบรรทัด)');
  assert.equal(T.bulk.roundsAria, 'จำนวนรอบบริการของทุกบรรทัดที่จะเพิ่ม');
  /* มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ
     ⇒ หน่วยท้ายช่องจำนวนรอบบริการ (ทุกบรรทัด) = `SERVICE_ROUNDS_UNIT` "เดือน" ของ serviceOrders.js (ของเดิม 'รอบ' พิมพ์ในแคตตาล็อกนี้เอง) */
  assert.equal(T.bulk.roundsUnit, 'เดือน');
  assert.equal(T.bulk.roundsUnit, SERVICE_ROUNDS_UNIT, 'หน่วยมาจากค่าคงที่ตัวเดียวกับเซลล์กลางและการ์ดสัญญาบริการ');
  assert.equal(T.bulk.noPackage, 'เลือกแพ็คเกจก่อน');
  assert.equal(T.bulk.assessLoading, 'กำลังอ่านผลประเมินของโซน… — “ตามผลประเมินของแต่ละโซน” ยังไม่มีตัวเลขให้');
  assert.equal(T.bulk.assessFailed,
    'ยังอ่านผลประเมินไม่ได้ — “ตามผลประเมินของแต่ละโซน” จะได้ช่องว่างทุกโซน · ใช้ “เท่ากันทุกโซน” หรือใส่ทีละบรรทัด');
  assert.equal(T.bulk.emptyRegistry, 'ลูกค้ารายนี้ยังไม่มีไซต์ที่ใช้งานอยู่ในทะเบียน — แจ้งฝ่าย TS เพิ่มไซต์ก่อน');
  assert.deepEqual([T.bulk.confirm(0), T.bulk.confirm(3), T.bulk.confirm(1200)], ['เพิ่มบรรทัด', 'เพิ่ม 3 บรรทัด', 'เพิ่ม 1,200 บรรทัด']);
  assert.equal(T.bulk.taken(4), 'อยู่ในใบแล้ว (รายการ 4)');
  assert.equal(T.bulk.siteError('อ่านโซนไม่สำเร็จ'), 'อ่านโซนไม่สำเร็จ — ปิดหน้าต่างแล้วกด “ลองอ่านไซต์ที่พังอีกครั้ง”');
  /* §0.2 ข้อ 14: รูปของ "แพ็ค" ที่อนุญาตในข้อความของใบย้อนหลัง */
  const strings = [];
  const walk = (value) => {
    if (typeof value === 'string') strings.push(value);
    else if (typeof value === 'function') strings.push(String(value(7, 'รายการ 1')));
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(T);
  /* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติเจ้าของ 23/09 "ต้องไม่ควรแตกต่างจาก form ใบเสนอราคา" + 08/10 ข้อ A2 "หัวคอลัมน์เขียนเป็น แพ็ค/เดือน" ·
     ข้อวินิจฉัย 7 · แผน IMPL_PLAN_PR5 §5 แถว G10): เดิมรูปที่อนุญาตมีห้ารูปของแพ็คต่อรอบ/ผลประเมิน — วันนี้เพิ่มรูปที่หก "แพ็ค/เดือน" (ชื่อหัวคอลัมน์
     เลขแพ็คของบรรทัด) · ไม่ได้คลายด่าน: "n แพ็ค" เปล่า ๆ ยังถูกจับ (ทดสอบตัวจับข้างล่าง) และคำเดิม "แพ็คต่อรอบ" ยังห้าม */
  const allowed = /รอบละกี่แพ็ค|แพ็ค\/รอบ|แพ็ค\/เดือน|ประเมินไว้ 7 แพ็ค|ทั้งรายการ 7 แพ็ค|ผลประเมิน 7 แพ็คใน|^แพ็ค$|แพ็คเกจ/g;
  for (const text of strings) assert.doesNotMatch(text.replace(allowed, ''), /แพ็ค/, text);
  for (const text of strings) assert.doesNotMatch(text, /แพ็คต่อรอบ/, `คำเดิมก่อนมติ 29/09: ${text}`);
  /* ตัวจับทดสอบตัวเอง: รูปที่ห้ามยังถูกจับหลังเพิ่มรูปใหม่ · รูปใหม่ผ่าน */
  const loose = (text) => /แพ็ค/.test(text.replace(allowed, ''));
  for (const bad of ['12 แพ็ค', '2 แพ็ค × 12', 'ตามเลขแพ็ค 2', 'แพ็ค/เดือน 2 แพ็ค', 'แพ็คต่อเดือน']) assert.ok(loose(bad), bad);
  for (const fine of ['ตาม “แพ็ค/เดือน”: 2', '“แพ็ค/เดือน” 2 ≠ รอบละกี่แพ็ค 1', 'แพ็ค/เดือน (ทุกบรรทัด)', 'แพ็ค/เดือนของทุกบรรทัดที่จะเพิ่ม']) assert.ok(!loose(fine), fine);
  /* สตริงใหม่ของงวด PR-5 ถูกเดินผ่านจริง (ไม่ใช่ผ่านเพราะตัวเดินไม่เห็น) */
  for (const said of [
    'ตาม “แพ็ค/เดือน”: 7', 'ใช้เลข “แพ็ค/เดือน” 7 ในช่องรอบละกี่แพ็คของรายการ 1', 'ตามจำนวน: 7 เดือน', 'ใช้จำนวน 7 เดือนในช่องจำนวนรอบบริการของรายการ 1',
    'ตรวจอีกครั้ง (ไม่บังคับให้เท่า)', 'แพ็ค/เดือน (ทุกบรรทัด)', 'เว้นว่างได้ — ใส่ทีละบรรทัดในตาราง', 'แพ็ค/เดือนของทุกบรรทัดที่จะเพิ่ม',
  ]) assert.ok(strings.includes(said), said);
  assert.ok(strings.some((text) => text.startsWith('“แพ็ค/เดือน” 7 ≠ รอบละกี่แพ็ค')), 'packsDiffer');
  assert.ok(strings.some((text) => text.startsWith('จำนวน 7 ≠ จำนวนรอบบริการ')), 'monthsDiffer');
  /* ซอร์ส: ชื่อหัวคอลัมน์มาจากค่าคงที่กลาง (PACK_COLUMN_LABEL) — ไฟล์ฟอร์มไม่พิมพ์คำนั้นเอง */
  assert.equal(PACK_COLUMN_LABEL, 'แพ็ค/เดือน');
});

/* ⭐ ผลประเมินของโซนมาจาก `GET /api/service/customers/[id]/zones` (ทะเบียนของ PR-A · อ่านแยกจากตัวโหลดรายไซต์ — V9)
   · จำนวนเต็ม 1–9999 เท่านั้น (ขอบเดียวกับหน้าต่างเพิ่มหลายโซนของงานบริการ) · อย่างอื่น = ไม่มีชิป ไม่ใช่ 0 */
test('PR-D ⭐ historicalAssessedByZone: sites[].zones[].assessedPackages → Map · ค่าที่ใช้ไม่ได้ถูกข้าม', () => {
  const map = intakeForm.historicalAssessedByZone({
    sites: [
      { id: 'ST-1', zones: [
        { id: 'Z-1', assessedPackages: 3 }, { id: 'Z-2', assessedPackages: null }, { id: 'Z-3', assessedPackages: 0 },
        { id: 'Z-4', assessedPackages: '5' }, { id: 'Z-5', assessedPackages: 2.5 }, { id: 'Z-6', assessedPackages: -1 },
        { id: 'Z-7', assessedPackages: 10000 }, { id: 'Z-8', assessedPackages: 'สาม' }, { id: '', assessedPackages: 4 },
        { id: 'Z-9', assessedPackages: true }, { id: 'Z-10' },
      ] },
      { id: 'ST-2', zones: [{ id: 'Z-11', assessedPackages: 9999 }, { id: 'Z-1', assessedPackages: 8 }] },
      { id: 'ST-3' },
      null,
    ],
  });
  assert.ok(map instanceof Map);
  assert.deepEqual([...map.entries()], [['Z-1', 3], ['Z-4', 5], ['Z-11', 9999]], 'โซนซ้ำ = ตัวแรกชนะ (ลำดับเดียวกับ registryIndex)');
  for (const junk of [null, undefined, {}, { sites: 'x' }, [], 'x']) assert.equal(intakeForm.historicalAssessedByZone(junk).size, 0);
});

test('PR-D ⭐ historicalLineServiceView: ชิปประเมิน · ปุ่ม "ใช้" เฉพาะเมื่อค่าต่างจากช่อง · ทั้งรายการ = แพ็ค × รอบ เมื่อถูกทั้งคู่', () => {
  const assessed = new Map([['Z-1', 3]]);
  const view = (row) => intakeForm.historicalLineServiceView(emptyHistoricalZone(row), assessed);
  assert.deepEqual(view({ zoneId: 'Z-1', packsPerRound: '', rounds: '12' }),
    { assessed: 3, canUse: true, total: null, totalText: null });
  assert.deepEqual(view({ zoneId: 'Z-1', packsPerRound: '3', rounds: '12' }),
    { assessed: 3, canUse: false, total: 36, totalText: 'รวมทั้งรายการ 36 แพ็ค' });
  assert.deepEqual(view({ zoneId: 'Z-1', packsPerRound: '2', rounds: '12' }),
    { assessed: 3, canUse: true, total: 24, totalText: 'รวมทั้งรายการ 24 แพ็ค' });
  assert.deepEqual(view({ zoneId: 'Z-2', packsPerRound: '2', rounds: '1000' }),
    { assessed: null, canUse: false, total: 2000, totalText: 'รวมทั้งรายการ 2,000 แพ็ค' });
  for (const [packs, rounds] of [['0', '12'], ['10000', '12'], ['1.5', '12'], ['2', ''], ['2', '0'], ['2', '2.5'], ['', '']]) {
    const v = view({ zoneId: 'Z-2', packsPerRound: packs, rounds });
    assert.deepEqual([v.total, v.totalText], [null, null], `${packs} × ${rounds}`);
  }
  assert.deepEqual(view({ zoneId: '', packsPerRound: '2', rounds: '3' }).assessed, null, 'ยังไม่เลือกโซน = ไม่มีชิป');
  assert.deepEqual(intakeForm.historicalLineServiceView(emptyHistoricalZone({ zoneId: 'Z-1' }), null),
    { assessed: null, canUse: false, total: null, totalText: null }, 'ยังโหลด/โหลดพัง = ไม่มีชิป');
  assert.equal(intakeForm.historicalLineServiceView(emptyHistoricalZone({ zoneId: 'Z-1' }), { 'Z-1': 4 }).assessed, 4, 'object ธรรมดาก็ได้');
});

/* ⭐ หน้าต่าง "เพิ่มหลายโซน" ของใบย้อนหลัง = ตัวห่อของ ZonesBulkModal (D27) — ตัวแปลงทะเบียนรายไซต์ของขั้น ② เป็นรูปของตัวกลาง
   · ไซต์ที่อ่านโซนไม่สำเร็จ = `zones: []` + `loadError` (ทางออกด้วยชื่อปุ่มที่มีอยู่จริงบนขั้น ②)
   · โซนพกผลประเมินจากทะเบียนของลูกค้า (ตัวโหลดรายไซต์ไม่มีตัวเลขนี้ — V9) */
test('PR-D ⭐ historicalBulkRegistrySites: รูปของ ZonesBulkModal · ไซต์ที่พังพก loadError · โซนพก assessedPackages', () => {
  const registry = intakeForm.historicalBulkRegistrySites({
    sites: [site('ST-1', 'ST-1002', 'สยามพารากอน'), { ...site('ST-2', 'ST-1044', 'สยามดิสคัฟเวอรี่'), isActive: false }, site('ST-3', 'ST-2050', 'ลาดพร้าว')],
    zonesBySite: {
      'ST-1': [zone('Z-1', 'Z-1002-01', 'ล็อบบี้'), zone('Z-2', 'Z-1002-02', 'ทางเชื่อม', { isActive: false })],
      'ST-2': [zone('Z-3', 'Z-1044-01', 'ทางเข้า')],
      'ST-3': [zone('Z-4', 'Z-2050-01', 'ชั้น 1')],
    },
    siteErrors: { 'ST-3': 'อ่านโซนไม่สำเร็จ (500)' },
    assessedByZone: new Map([['Z-1', 3], ['Z-4', 9]]),
  });
  assert.deepEqual(registry.map((s) => [s.id, s.code, s.name, s.isActive, s.loadError]), [
    ['ST-1', 'ST-1002', 'สยามพารากอน', true, null],
    ['ST-2', 'ST-1044', 'สยามดิสคัฟเวอรี่', false, null],
    ['ST-3', 'ST-2050', 'ลาดพร้าว', true, 'อ่านโซนไม่สำเร็จ (500) — ปิดหน้าต่างแล้วกด “ลองอ่านไซต์ที่พังอีกครั้ง”'],
  ]);
  assert.deepEqual(registry[0].zones.map((z) => [z.id, z.siteId, z.isActive, z.assessedPackages]),
    [['Z-1', 'ST-1', undefined, 3], ['Z-2', 'ST-1', false, null]]);
  assert.deepEqual(registry[2].zones, [], 'ไซต์ที่พัง = ไม่มีโซนให้ติ๊ก (ยังไม่รู้ว่าข้างในมีอะไร)');
  /* ทางออกของไซต์ที่พังชี้ปุ่มที่มีอยู่จริงบนขั้น ② (pin ของ historicalRegisterUi ตามข้อความนี้) */
  assert.match(registry[2].loadError, /ปิดหน้าต่างแล้วกด “ลองอ่านไซต์ที่พังอีกครั้ง”$/);
  /* ยังไม่มีผลประเมิน (โหลด/พัง) = ทุกโซน null · ไม่มีอะไรเลย = [] */
  const noAssess = intakeForm.historicalBulkRegistrySites({ sites: BROWSE.sites, zonesBySite: BROWSE.zonesBySite });
  assert.ok(noAssess.flatMap((s) => s.zones).every((z) => z.assessedPackages === null));
  assert.equal(noAssess.length, BROWSE.sites.length);
  assert.deepEqual(intakeForm.historicalBulkRegistrySites(), []);
});

test('PR-D ⭐ historicalBulkTaken: โซนที่อยู่ในใบแล้ว → "อยู่ในใบแล้ว (รายการ n)" (เลขในคอลัมน์ "#" · ตัวแรกชนะ) = ติดด่าน', () => {
  const rows = [emptyHistoricalZone({ zoneId: 'Z-1' }), emptyHistoricalZone(), emptyHistoricalZone({ zoneId: 'Z-3' }), emptyHistoricalZone({ zoneId: 'Z-1' })];
  const taken = intakeForm.historicalBulkTaken(rows);
  assert.ok(taken instanceof Map);
  assert.deepEqual([...taken.entries()], [['Z-1', 'อยู่ในใบแล้ว (รายการ 1)'], ['Z-3', 'อยู่ในใบแล้ว (รายการ 3)']]);
  assert.equal(typeof taken.get('Z-1'), 'string', 'สตริง = ติด (zonePickerOptions.takenOf)');
  assert.equal(intakeForm.historicalBulkTaken().size, 0);
});

test('PR-D ⭐ ด่านช่องของหน้าต่างเพิ่มหลายโซน: แพ็คเกจ → จำนวน → รอบ (ข้อแรกที่ติด) · รอบบังคับ', () => {
  const R = intakeForm.historicalBulkRoundsIssue;
  for (const blank of ['', '  ', null, undefined]) assert.equal(R(blank), HISTORICAL_LINE_MESSAGES.roundsMissing, JSON.stringify(blank));
  for (const bad of ['0', '2.5', '-1', 'x', 0, 3e9]) assert.equal(R(bad), HISTORICAL_LINE_MESSAGES.rounds, JSON.stringify(bad));
  for (const ok of ['12', 12, ' 6 ']) assert.equal(R(ok), null, JSON.stringify(ok));
  const F = intakeForm.historicalBulkFieldsIssue;
  assert.equal(F({ productId: '', qty: '1.5', rounds: '' }), 'เลือกแพ็คเกจก่อน');
  assert.equal(F({ productId: 'PRD-1', qty: '1.5', rounds: '' }), HISTORICAL_LINE_MESSAGES.qty);
  assert.equal(F({ productId: 'PRD-1', qty: '', rounds: '' }), HISTORICAL_LINE_MESSAGES.roundsMissing, 'จำนวนว่างได้ · รอบว่างไม่ได้');
  assert.equal(F({ productId: 'PRD-1', qty: '12', rounds: '0' }), HISTORICAL_LINE_MESSAGES.rounds);
  assert.equal(F({ productId: 'PRD-1', qty: '12', rounds: '12' }), null);
  assert.equal(F(), 'เลือกแพ็คเกจก่อน');
});

test('PR-D ⭐ historicalBulkAddRows: พกรอบ + แพ็คต่อรอบรายโซน (Map · null = ว่าง) · ไม่ส่งสองค่าใหม่ = ผลเดิมทุกช่อง', () => {
  const added = historicalBulkAddRows({
    ...BROWSE, rows: [], zoneIds: ['Z-4', 'Z-1', 'Z-2'], qty: '12', rounds: ' 12 ',
    packsByZone: new Map([['Z-1', 3], ['Z-2', null], ['Z-4', 1]]),
  });
  assert.deepEqual(added.map((row) => [row.zoneId, row.qty, row.rounds, row.packsPerRound]), [
    ['Z-1', '12', '12', '3'], ['Z-2', '12', '12', ''], ['Z-4', '12', '12', '1'],
  ], 'ลำดับตามทะเบียน · ผลประเมินที่ไม่มี = ว่าง (ใส่ทีหลังในตาราง)');
  const old = historicalBulkAddRows({ ...BROWSE, rows: [], zoneIds: ['Z-1', 'Z-2'], qty: '5' });
  const strip = (row) => { const { key, ...rest } = row; return rest; };
  const same = historicalBulkAddRows({ ...BROWSE, rows: [], zoneIds: ['Z-1', 'Z-2'], qty: '5', rounds: undefined, packsByZone: undefined });
  assert.deepEqual(old.map(strip), same.map(strip));
  assert.deepEqual(old.map((row) => [row.rounds, row.packsPerRound]), [['', ''], ['', '']]);
  const plain = historicalBulkAddRows({ ...BROWSE, rows: [], zoneIds: ['Z-1'], packsByZone: { 'Z-1': 7 } });
  assert.equal(plain[0].packsPerRound, '7', 'object ธรรมดาก็ได้');
});

/* ⭐ บอกผลก่อนกด (กฎบ้าน) — ต่อท้ายด้วย รอบละกี่แพ็ค → จำนวนรอบบริการ n เดือน (ประโยคแพ็คตาม zonesBulkConsequence ของหน้าต่างกลาง
   แต่พูด "บรรทัด") เมื่อตัวห่อส่งโหมดมา · ไม่ส่งโหมด = ประโยคเดิมทุกตัวอักษร
   มติเจ้าของ 08/10 รอบสอง — จอฝ่ายขายที่เหลือ: หน่วยเดือน + แพ็คก่อนจำนวนรอบบริการ
   (ทุกข้อคาดหวังที่ส่ง `rounds` ย้ายจาก "· จำนวนรอบบริการ n รอบ · <แพ็ค>" ของมติ 29/09 มาเป็น "· <แพ็ค> · จำนวนรอบบริการ n เดือน") */
/* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติเจ้าของ 08/10 ข้อ A2 + ข้อ 5 · แผน IMPL_PLAN_PR5 §5 แถว G12 · §2.7.1): เดิมท่อนเงินของประโยค
   คิดจากจำนวนกับราคา — วันนี้ต้องรู้เลขแพ็คด้วย · ไม่ได้คลายด่าน: ทุกประโยคเดิมที่มียอดยังอยู่เป็นกรณีเลขแพ็ค '1' (ยอดเท่าเดิมทุกสตางค์) ·
   ท่อนของงานบริการ (รอบละกี่แพ็ค → จำนวนรอบบริการ n เดือน) เท่าเดิมทุกตัวอักษร · "ไม่ส่งโหมด" ยังไม่มีท่อนของงานบริการเหมือนเดิม */
test('PR-D ⭐ historicalBulkConsequence + โหมดรอบ/แพ็ค (งวด PR-5: ยอดต้องมีเลขแพ็ค) · ไม่ส่งโหมด = ไม่มีท่อนของงานบริการ', () => {
  const C = historicalBulkConsequence;
  assert.equal(C({ count: 3, packQty: '1', qty: '12', unitPrice: 1200, mode: 'assessed', assessed: 2, blank: 1, rounds: '12' }),
    'จะเพิ่ม 3 บรรทัด · บรรทัดละ 1 × 12 × ฿1,200.00 = ฿14,400.00 · รวม ฿43,200.00 · รอบละกี่แพ็ค: ตามผลประเมิน 2 โซน · ยังว่าง 1 โซน · จำนวนรอบบริการ 12 เดือน');
  assert.equal(C({ count: 3, packQty: '2', qty: '12', unitPrice: 1200, mode: 'assessed', assessed: 2, blank: 1, rounds: '12' }),
    'จะเพิ่ม 3 บรรทัด · บรรทัดละ 2 × 12 × ฿1,200.00 = ฿28,800.00 · รวม ฿86,400.00 · รอบละกี่แพ็ค: ตามผลประเมิน 2 โซน · ยังว่าง 1 โซน · จำนวนรอบบริการ 12 เดือน');
  assert.equal(C({ count: 3, qty: '', unitPrice: 1200, mode: 'equal', packs: 2, rounds: '12' }),
    'จะเพิ่ม 3 บรรทัด · จำนวนและ “แพ็ค/เดือน” ใส่ทีละบรรทัดในตาราง · แต่ละครั้งเท่ากันทุกบรรทัด ครั้งละ 2 แพ็ค · จำนวนรอบบริการ 12 เดือน');
  assert.equal(C({ count: 3, qty: '', unitPrice: 1200, mode: 'equal', packs: null, rounds: '' }),
    'จะเพิ่ม 3 บรรทัด · จำนวนและ “แพ็ค/เดือน” ใส่ทีละบรรทัดในตาราง · แต่ละครั้งเท่ากันทุกบรรทัด ครั้งละ — แพ็ค', 'รอบยังผิด = ไม่พูดรอบ · แพ็คยังผิด = ขีด');
  assert.equal(C({ count: 3, packQty: '1', qty: '12', unitPrice: 0, mode: 'assessed', assessed: 0, blank: 3, rounds: '6' }),
    'จะเพิ่ม 3 บรรทัด · บรรทัดละ “แพ็ค/เดือน” 1 · จำนวน 12 · รอบละกี่แพ็ค: ตามผลประเมิน 0 โซน · ยังว่าง 3 โซน · จำนวนรอบบริการ 6 เดือน — แพ็คเกจนี้ยังไม่ตั้งราคาในฐานข้อมูลสินค้า จึงยังไม่มียอด');
  assert.equal(C({ count: 0, packQty: '1', qty: '12', unitPrice: 1200, mode: 'assessed', rounds: '12' }), 'ยังไม่ได้เลือกโซน');
  assert.equal(C({ count: 1200, packQty: '1', qty: '1', unitPrice: 10, mode: 'assessed', assessed: 1000, blank: 200, rounds: '1' }),
    'จะเพิ่ม 1,200 บรรทัด · บรรทัดละ 1 × 1 × ฿10.00 = ฿10.00 · รวม ฿12,000.00 · รอบละกี่แพ็ค: ตามผลประเมิน 1,000 โซน · ยังว่าง 200 โซน · จำนวนรอบบริการ 1 เดือน');
  /* ตัวเลขผ่าน fmtNumber · ไม่มี "n รอบ" ในประโยคไหนของหน้าต่างนี้อีก */
  assert.equal(C({ count: 2, qty: '', unitPrice: 10, mode: 'equal', packs: 1, rounds: '120' }),
    'จะเพิ่ม 2 บรรทัด · จำนวนและ “แพ็ค/เดือน” ใส่ทีละบรรทัดในตาราง · แต่ละครั้งเท่ากันทุกบรรทัด ครั้งละ 1 แพ็ค · จำนวนรอบบริการ 120 เดือน');
  assert.equal(C({ count: 2, packQty: '1,200', qty: '', unitPrice: 10, mode: 'equal', packs: 1, rounds: '12' }),
    'จะเพิ่ม 2 บรรทัด · จำนวนและ “แพ็ค/เดือน” ใส่ทีละบรรทัดในตาราง · แต่ละครั้งเท่ากันทุกบรรทัด ครั้งละ 1 แพ็ค · จำนวนรอบบริการ 12 เดือน', 'เลขแพ็คที่ใช้ไม่ได้ = ยังไม่ให้');
  assert.equal(C({ count: 2, packQty: '1200', qty: '', unitPrice: 10, mode: 'equal', packs: 1, rounds: '12' }),
    'จะเพิ่ม 2 บรรทัด · “แพ็ค/เดือน” 1,200 ทุกบรรทัด · จำนวนใส่ทีละบรรทัดในตาราง · แต่ละครั้งเท่ากันทุกบรรทัด ครั้งละ 1 แพ็ค · จำนวนรอบบริการ 12 เดือน');
  for (const mode of ['assessed', 'equal']) {
    assert.doesNotMatch(C({ count: 3, packQty: '2', qty: '12', unitPrice: 1200, mode, packs: 2, assessed: 2, blank: 1, rounds: '12' }), /\d\s*รอบ/);
  }
  /* ไม่ส่งโหมด = ไม่มีท่อนของงานบริการ (ทางของคลื่น W1) — ยอดเดิมของประโยคยังอยู่เมื่อเลขแพ็คเป็น '1' */
  assert.equal(C({ count: 3, packQty: '1', qty: '12', unitPrice: 1200, rounds: '12', assessed: 1 }),
    'จะเพิ่ม 3 บรรทัด · บรรทัดละ 1 × 12 × ฿1,200.00 = ฿14,400.00 · รวม ฿43,200.00');
  assert.equal(C({ count: 43, qty: '', unitPrice: 1200 }), 'จะเพิ่ม 43 บรรทัด — จำนวนและ “แพ็ค/เดือน” ใส่ทีละบรรทัดในตาราง');
  assert.equal(C({ count: 3, packQty: '1', qty: '12', unitPrice: null }),
    'จะเพิ่ม 3 บรรทัด · บรรทัดละ “แพ็ค/เดือน” 1 · จำนวน 12 — แพ็คเกจนี้ยังไม่ตั้งราคาในฐานข้อมูลสินค้า จึงยังไม่มียอด');
});

/* ⭐ ขั้น ③ คอลัมน์ "วันวางบิล" (DD5 · กำหนดวางบิลรุ่นสี่): ขึ้นเมื่อรู้กติกาลูกค้าและไม่ใช่ "ไม่ต้องวางบิล"
   · วันที่เก็บอยู่แล้ว **ไม่ถูกซ่อน** ไม่ว่ากติกาเป็นอะไร (installmentNeed ของรุ่นสี่) · อ่านกติกาไม่ได้ = ซ่อน + บอกทางออก */
test('PR-D ⭐ historicalBillingColumn: need none/required/unknown · legacy {credit:false} · อ่านไม่ได้ · มีวันเดิม = โชว์เสมอ', () => {
  const B = intakeForm.historicalBillingColumn;
  const ready = (rule, extra = {}) => ({ status: 'ready', supported: true, rule, ...extra });
  const empty = [emptyHistoricalInstallment(), emptyHistoricalInstallment({ billingDate: '  ' })];
  const dated = [emptyHistoricalInstallment(), emptyHistoricalInstallment({ billingDate: '2026-10-05' })];
  /* review 29/09: + `readOnly` / `readOnlyNote` — ขึ้นเพราะวันเดิมเท่านั้น = วันเดิมอ่านอย่างเดียว + ล้าง (server ตีกลับวันใหม่) */
  const T0 = intakeForm.HISTORICAL_BILLING_TEXT;
  const col = (show, { readOnly = false, failedNote = null, readOnlyNote = null } = {}) => ({ show, readOnly, failedNote, readOnlyNote });
  assert.deepEqual(B(ready({ v: 4, need: 'none' }), empty), col(false), 'ไม่ต้องวางบิล = ไม่มีคอลัมน์');
  assert.deepEqual(B(ready({ v: 4, need: 'required' }), empty), col(true));
  assert.deepEqual(B(ready({ v: 4, need: 'unknown' }), empty), col(true), 'ยังไม่ระบุ = ให้กรอกได้ (ไม่บังคับ)');
  assert.deepEqual(B(ready(null), empty), col(true), 'ยังไม่ตั้งกติกา = ยังไม่ระบุ');
  assert.deepEqual(B(ready({ credit: false }), empty), col(true), 'รูปเดิม (0390) = ต้องวางบิล');
  assert.deepEqual(B(ready({ credit: false }, { supported: false }), empty), col(false), 'ฐานยังไม่มีคอลัมน์กติกา');
  assert.deepEqual(B(ready({ v: 4, need: 'none' }), dated), col(true, { readOnly: true, readOnlyNote: T0.lockedNone }),
    'วันที่เก็บอยู่ไม่ถูกซ่อน — แต่แก้ไม่ได้ (ล้างได้)');
  assert.deepEqual(B(ready({ v: 4, need: 'required' }), dated), col(true), 'ต้องวางบิล = แก้ได้');
  assert.deepEqual(B({ status: 'error', detail: 'x' }, empty), col(false, { failedNote: T0.ruleFailed }));
  assert.deepEqual(B({ status: 'error', detail: 'x' }, dated), col(true, { readOnly: true, readOnlyNote: T0.lockedFailed }),
    'มีวันเดิม = คอลัมน์อยู่ (อ่านอย่างเดียว) ไม่ต้องบอกว่าซ่อน');
  assert.deepEqual(B(null, empty), col(false), 'ยังโหลดกติกา = ยังไม่มีคอลัมน์ ไม่มีเหตุ');
  assert.deepEqual(B(null, dated), col(true, { readOnly: true }), 'ยังโหลดกติกา + วันเดิม = อ่านอย่างเดียวชั่วครู่ ไม่มีบรรทัดเหตุ');
  assert.deepEqual(B(), col(false));
  /* งวดยกมาไม่นับ — วันวางบิลเป็นของงวดที่ยังต้องเก็บเท่านั้น */
  assert.deepEqual(B(ready({ v: 4, need: 'none' }), [{ kind: 'opening', billingDate: '2026-10-05' }]), col(false));
  const T = intakeForm.HISTORICAL_BILLING_TEXT;
  assert.ok(Object.isFrozen(T));
  assert.equal(T.head, 'วันวางบิล');
  assert.equal(T.sub, 'ไม่บังคับ · วันที่ส่งใบวางบิลของงวด');
  assert.equal(T.aria('งวดที่ 2'), 'วันวางบิลงวดที่ 2');
  assert.equal(T.ruleFailed,
    'อ่านกติกาวางบิลของลูกค้าไม่ได้ — ช่องวันวางบิลซ่อนไว้ · ตั้งวันวางบิลทีหลังที่แท็บการชำระของใบ (ปุ่ม ‘ตั้งวันงวด’)');
  assert.doesNotMatch(JSON.stringify(Object.values(T).filter((v) => typeof v === 'string')), /รอเหตุการณ์/, 'ใบย้อนหลังไม่มี "รอเหตุการณ์" (V16)');
});

/* ══ งวด PR-5 — เลขแพ็คของบรรทัดบนฟอร์มคีย์ใบสั่งขายย้อนหลัง (`packQty` · mig 0409) ══════════════════════════════════════════════
   มติเจ้าของ 23/09 "ต้องไม่ควรแตกต่างจาก form ใบเสนอราคา" + 08/10 ข้อ A1–A2 (สูตร แพ็ค × จำนวน × ราคา · บังคับใส่ · หัวคอลัมน์ "แพ็ค/เดือน")
   + ข้อวินิจฉัย 7 (ฟอร์มใบย้อนหลังเดินตามฟอร์มใบเสนอราคา) + 12/10 ข้อ A8 ("ปุ่มรับค่า + เตือน") · แผน IMPL_PLAN_PR5 §2
   · แถวถือคีย์ `packQty` (ข้อความตามที่พิมพ์ · เริ่มว่าง) → body (ส่งเสมอ) → แผน → `p_lines` (ตัวเลข)
   · ด่านเงินตัวเดียว: เซลล์ · ยอดท้ายตาราง · ขั้น ③ · ยอดใน body ไม่มีจุดไหนคิดแบบคูณ 1 */
/* ใบที่ตัวเขียนของ 0409 เก็บ: เลขแพ็ค 2 / 1 · จำนวน 12 เดือน · หน่วย "เดือน" · แพ็คต่อรอบของงานบริการ (7 / 3) **คนละเลขโดยเจตนา** */
const PACK_ORDER = {
  ...ORDER,
  status: 'draft', rejectedByName: null, rejectedAt: null, rejectionReason: null,
  lines: [
    { id: 'SOL-B', sortOrder: 1, serviceZoneId: 'ZN-2', productId: 'PRD-1', fgCode: 'FG-SNS-02-001-0012', description: 'แพ็คเกจ',
      unit: 'เดือน', packQty: 1, qty: 12, unitPrice: 1200, discountType: null, discountValue: 0, discountAmount: 0,
      serviceRounds: 12, lineTotal: 14400, metadata: {} },
    { id: 'SOL-A', sortOrder: 0, serviceZoneId: 'ZN-1', productId: 'PRD-1', fgCode: 'FG-SNS-02-001-0012', description: 'แพ็คเกจ',
      unit: 'เดือน', packQty: 2, qty: 12, unitPrice: 1200, discountType: null, discountValue: 0, discountAmount: 0,
      serviceRounds: 12, lineTotal: 28800, metadata: {} },
  ],
  lineZones: [
    { lineId: 'SOL-A', zoneId: 'ZN-1', packQty: 2, packsPerRound: 7, rounds: 12 },
    { lineId: 'SOL-B', zoneId: 'ZN-2', packQty: 1, packsPerRound: 3, rounds: 12 },
  ],
  /* 28,800 + 14,400 = 43,200 · VAT 7% 3,024 · รวม 46,224 */
  installments: [
    { id: 'SOI-1', seq: 1, kind: 'regular', label: 'ทั้งสัญญา', amount: 46224, dueDate: '2026-10-01', coversFrom: '2026-01-01', coversTo: '2026-12-31', note: null },
  ],
};

test('PR-5 ⭐ แถวของฟอร์มถือ `packQty` (เริ่มว่าง · ข้อความตามที่พิมพ์) · body ส่งเสมอ 8 คีย์ · ไม่แปลงค่า', () => {
  const blank = emptyHistoricalZone();
  assert.equal(blank.packQty, '');
  assert.deepEqual(Object.keys(blank), [
    'key', '_lineKind', 'zoneId', 'siteId', 'productId', 'fgCode', 'description', 'unit', 'unitPrice', 'packQty', 'qty',
    'discountType', 'discountValue', 'rounds', 'packsPerRound',
  ], 'คีย์ใหม่อยู่ระหว่างราคา/หน่วยกับจำนวน — ลำดับเดียวกับคอลัมน์ของตาราง');
  // ค่าตั้งต้นที่ส่งเข้ามา: เก็บเป็นข้อความ ตัดช่องว่างหัวท้าย · null / undefined = ว่าง (ไม่ใช่ "null") · ไม่ตัดสินความถูกต้อง
  for (const [given, kept] of [[2, '2'], ['2', '2'], [' 43 ', '43'], ['1.5', '1.5'], ['0', '0'], ['abc', 'abc'], [null, ''], [undefined, ''], ['', '']]) {
    assert.equal(emptyHistoricalZone({ packQty: given }).packQty, kept, JSON.stringify(given));
  }
  // body: คีย์มีเสมอ เป็นข้อความตามที่พิมพ์ — "1.5" ต้องไปถึงแผนเป็น "1.5" (แผนตีกลับ) ไม่ถูกปัดหรือทิ้งที่นี่
  for (const typed of ['', '2', ' 2 ', '1.5', '0', '02', '10000', 'abc']) {
    const body = historicalWizardBody(filledState({ zones: [zoneFromProduct({ zoneId: 'ZN-1', packQty: typed, qty: '12', rounds: '12', packsPerRound: '2' })] }), {});
    assert.equal(body.zones[0].packQty, typed.trim(), JSON.stringify(typed));
    assert.equal(typeof body.zones[0].packQty, 'string');
    assert.deepEqual(Object.keys(body.zones[0]), ['zoneId', 'productId', 'packQty', 'qty', 'discountType', 'discountValue', 'rounds', 'packsPerRound']);
  }
  // แถวที่ state เพี้ยน (ไม่มีคีย์) — body ยังพกคีย์เป็นว่าง: ฟอร์มรุ่นนี้ไม่มีวันส่ง body ที่แผนอ่านเป็น "ฟอร์มรุ่นก่อน"
  const { packQty: _pack, ...noKey } = zoneFromProduct({ zoneId: 'ZN-1', qty: '12' });
  assert.equal(historicalWizardBody(filledState({ zones: [noKey] }), {}).zones[0].packQty, '');
  // ของที่ไม่ส่งยังไม่ส่ง
  const json = JSON.stringify(historicalWizardBody(filledState(), { intakeKey: 'K' }));
  for (const forbidden of ['"key"', '"_lineKind"', '"unitPrice"', '"unit"', '"fgCode"', '"description"', '"siteId"']) assert.ok(!json.includes(forbidden), forbidden);
});

test('PR-5 ⭐ โหลดใบมาแก้: เลขแพ็คมาจากคอลัมน์ของบรรทัด (2 → "2" · ว่าง → "") — ไม่เดาจากแพ็คต่อรอบของงานบริการ ไม่เติม 1 ให้', () => {
  const state = wizardStateFromOrder(PACK_ORDER);
  assert.deepEqual(state.zones.map((z) => [z.zoneId, z.packQty, z.qty, z.unit, z.packsPerRound, z.rounds]), [
    ['ZN-1', '2', 12, 'เดือน', '7', '12'], ['ZN-2', '1', 12, 'เดือน', '3', '12'],
  ], 'เรียงตามบรรทัด · เลขแพ็ค (2 / 1) กับแพ็คต่อรอบ (7 / 3) ไม่ถูกสลับหรือยืมกัน');
  // บรรทัดที่เก็บไว้โดยไม่มีเลขแพ็ค (คอลัมน์ว่าง / ไม่มีคีย์ในแถวที่โหลด) = ช่องว่างให้ผู้คีย์ใส่เอง — แม้แถวโซนของงานบริการมีแพ็คต่อรอบ 7
  for (const stored of [null, undefined, '']) {
    const legacy = wizardStateFromOrder({
      ...PACK_ORDER,
      lines: PACK_ORDER.lines.map(({ packQty, ...line }) => (stored === undefined ? line : { ...line, packQty: stored })),
      lineZones: PACK_ORDER.lineZones.map(({ packQty, ...row }) => row),
    });
    assert.deepEqual(legacy.zones.map((z) => [z.packQty, z.packsPerRound]), [['', '7'], ['', '3']], JSON.stringify(stored));
    assert.equal(historicalMoneyView(legacy, null).ok, false, 'ช่องว่าง = ยังไม่มียอด (ไม่ใช่คูณ 1)');
    assert.equal(historicalMoneyView(legacy, null).reason, HISTORICAL_MONEY_UNKNOWN.pack);
  }
  /* 🔴 รีวิว 12/10 (G2) — **รูปจริงของบรรทัดที่เก็บก่อน 0409**: หน่วยของทะเบียน ("แพ็คเกจ") + จำนวนที่พับไว้ (72 / 48 = แพ็ค × เดือนรวมกัน) + คอลัมน์เลขแพ็คว่าง
     ลูปข้างบนสร้างจาก PACK_ORDER ซึ่งหน่วยเป็น "เดือน" (รูปของบรรทัดที่เก็บ **หลัง** งวดนี้) ⇒ ตัวโหลดที่เดา "หน่วยไม่ใช่เดือน = เลขแพ็ค 1" รอดทั้งชุดเทสต์ ทั้งที่
     บรรทัดเก่าทุกบรรทัดบนฐานหน้าตาแบบนี้ — เปิดมาเป็น `1 × 72` พร้อมยอด = ค่าคูณ 1 เงียบ ๆ ที่งวดนี้ห้าม (บนใบที่ด่านรันและสูตรถอยของ 0409 พูดถึงพอดี:
     ใบร่างที่ค้างข้ามบล็อกถอย หรือถูกเก็บจากรุ่นเก่า) · ชุด ORDER ของไฟล์นี้คือรูปนั้น แต่ถูกเติม `packQty: 1` ตามลูกโซ่ G16 จึงต้องถอดออกที่นี่ */
  for (const stored of [null, undefined]) {
    const beforePack = wizardStateFromOrder({
      ...ORDER,
      lines: ORDER.lines.map(({ packQty, ...line }) => (stored === undefined ? line : { ...line, packQty: stored })),
    });
    assert.deepEqual(beforePack.zones.map((z) => [z.zoneId, z.unit, z.qty, z.packQty]), [['ZN-1', 'แพ็คเกจ', 72, ''], ['ZN-2', 'แพ็คเกจ', 48, '']],
      `บรรทัดรุ่นก่อน 0409 (หน่วยของทะเบียน · จำนวนที่พับไว้ · เลขแพ็ค ${String(stored)}): ช่องว่าง ไม่ใช่ 1`);
    const money = historicalMoneyView(beforePack, null);
    assert.deepEqual([money.ok, money.reason], [false, HISTORICAL_MONEY_UNKNOWN.pack], 'ยอดเป็นขีดพร้อมเหตุ — ไม่มียอดแบบ 1 × 72 × 1,200');
    assert.deepEqual(beforePack.zones.map((z) => { const cell = historicalZoneLineAmount(z); return [cell.known, cell.lineTotal, cell.reason]; }),
      [[false, null, 'pack'], [false, null, 'pack']], 'เซลล์จำนวนเงินของแต่ละบรรทัดก็ยังไม่มียอด — เหตุเดียวที่เหลือคือเลขแพ็ค');
  }
  // ชุดเดียวกันที่มีเลขแพ็ค 1 เก็บไว้จริง (ใบที่เขียนด้วยตัวเขียนของ 0409) = ยอดเดิมทุกสตางค์ — ต่างจากข้างบนที่คอลัมน์ว่างเท่านั้น
  assert.deepEqual(wizardStateFromOrder(ORDER).zones.map((z) => [z.unit, z.qty, z.packQty]), [['แพ็คเกจ', 72, '1'], ['แพ็คเกจ', 48, '1']]);
  // เลขแพ็คของแถวโซนของเสริม (lineZones[].packQty) ไม่ใช่แหล่งของฟอร์ม — แหล่งเดียวคือบรรทัดของใบ
  const fromLineOnly = wizardStateFromOrder({ ...PACK_ORDER, lineZones: PACK_ORDER.lineZones.map((row) => ({ ...row, packQty: 9 })) });
  assert.deepEqual(fromLineOnly.zones.map((z) => z.packQty), ['2', '1']);
  // ค่าที่ฐานคืนเป็นข้อความ (numeric ของ PostgREST บางทาง) = ข้อความเดิม
  const asText = wizardStateFromOrder({ ...PACK_ORDER, lines: PACK_ORDER.lines.map((line) => ({ ...line, packQty: String(line.packQty) })) });
  assert.deepEqual(asText.zones.map((z) => z.packQty), ['2', '1']);
  // แถวของฟอร์มไม่มี id / lineTotal ของบรรทัดที่เก็บ ⇒ กฎฝั่งจอไม่มี "ยอดเดิม" และไม่มีคำแนะนำแยกจำนวนเดิมของใบเสนอราคา
  for (const row of state.zones) {
    assert.ok(!('id' in row) && !('lineTotal' in row), JSON.stringify(Object.keys(row)));
  }
  const view = intakeForm.historicalZonesPackView(state.zones, [PRD]);
  assert.deepEqual(view.rows.map((row) => row.storedAmount), [null, null]);
  assert.equal(view.resplitHint, null);
});

test('PR-5 ⭐ ไป-กลับ: ใบ (2 แพ็ค × 12 เดือน) → ฟอร์ม → body → แผน → อาร์กิวเมนต์ของฐาน — เลขแพ็คเป็นตัวเลข หน่วยที่เก็บ "เดือน" ยอดเท่าเดิม', () => {
  const state = wizardStateFromOrder(PACK_ORDER);
  const body = historicalWizardBody(state, {});
  assert.deepEqual(body.zones.map((z) => [z.packQty, z.qty, z.packsPerRound, z.rounds]), [['2', '12', '7', '12'], ['1', '12', '3', '12']]);
  const plan = planHistoricalServiceOrder(body, { ...planCtx, selfOrderId: PACK_ORDER.id, editing: true });
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.lines.map((l) => [l.packQty, l.qty, l.unit, l.lineTotal, l.packsPerRound]), [
    [2, 12, 'แพ็คเกจ', 28800, 7], [1, 12, 'แพ็คเกจ', 14400, 3],
  ]);
  assert.deepEqual([plan.header.subtotal, plan.header.vatAmount, plan.header.totalAmount], [43200, 3024, 46224]);
  const args = historicalServiceRpcArgs(plan, 'update');
  assert.deepEqual(args.p_lines.map((l) => [l.packQty, typeof l.packQty, l.unit, l.lineTotal, l.packsPerRound]), [
    [2, 'number', 'เดือน', 28800, 7], [1, 'number', 'เดือน', 14400, 3],
  ]);
  /* ยอดที่ฟอร์มคิดเอง (ก่อนมีแผน) = ยอดของแผน = ยอดที่ใบเก็บ */
  const local = historicalMoneyView(state, null);
  assert.deepEqual([local.ok, local.subtotal, local.vatAmount, local.totalAmount], [true, 43200, 3024, 46224]);
  /* ผลข้างเคียงครั้งเดียวที่รู้ (D6): แถวที่โหลดมาถือหน่วยที่เก็บ "เดือน" — แผนที่ผ่านแล้วเขียนหน่วยของแถวกลับเป็นหน่วยขายของทะเบียน
     (จอของแถวที่มีเลขแพ็คยังพูด "เดือน" จากกฎของเลขแพ็ค) · ครั้งถัดไปไม่มีอะไรเปลี่ยน */
  const synced = historicalZonesWithPlanPrices(state.zones, plan);
  assert.notEqual(synced, state.zones);
  assert.deepEqual(synced.map((z) => [z.unit, z.packQty, z.unitPrice]), [['แพ็คเกจ', '2', 1200], ['แพ็คเกจ', '1', 1200]], 'เลขแพ็คของแถวไม่ถูกแตะ');
  assert.equal(historicalZonesWithPlanPrices(synced, plan), synced);
});

/* ด่านเงินของแถว — ตัวเดียวที่เซลล์ "จำนวนเงิน" · ยอดท้ายตาราง · ขั้น ③ · ยอดใน body ถาม (แผน §2.3) */
test('PR-5 ⭐ ด่านเงินของแถว: เลขแพ็คว่าง / ใช้ไม่ได้ = ยังไม่มียอด (เหตุ pack) ไม่ใช่คูณ 1 · ตรวจท้ายสุด — ข้อความสดใต้ช่องจำนวนยังขึ้นเหมือนเดิม', () => {
  const row = zoneFromProduct({ zoneId: 'ZN-1', packQty: '2', qty: '12' });
  assert.deepEqual(historicalZoneLineAmount(row), { known: true, lineTotal: 28800 }, '2 × 12 × 1,200');
  // ทุกอย่างถูกแต่เลขแพ็คยังไม่ใช่จำนวนเต็ม 1–9,999
  for (const packQty of ['', '   ', null, undefined, '0', '02', '1.5', '2.0', '10000', 'abc', 0, 2.5, true]) {
    const bad = { ...row, packQty };
    assert.deepEqual(historicalZoneLineAmount(bad), { known: false, lineTotal: null, reason: 'pack', qtyNote: null }, JSON.stringify(packQty));
    const view = historicalMoneyView(filledState({ zones: [bad] }), null);
    assert.deepEqual([view.ok, view.reason, view.subtotal, view.totalAmount], [false, HISTORICAL_MONEY_UNKNOWN.pack, null, null], JSON.stringify(packQty));
  }
  // แถวที่ไม่มีคีย์เลย (state เพี้ยน) ก็ยังไม่มียอด
  const { packQty: _pack, ...noKey } = row;
  assert.equal(historicalZoneLineAmount(noKey).reason, 'pack');
  // ลำดับเหตุ (R3): สินค้า → จำนวน → ราคา → เลขแพ็ค — เหตุของเลขแพ็คขึ้นเมื่อเป็นเหตุเดียวที่เหลือ
  const blankPack = { ...row, packQty: '' };
  assert.equal(historicalZoneLineAmount({ ...blankPack, productId: '' }).reason, 'lines');
  assert.equal(historicalZoneLineAmount({ ...blankPack, qty: '' }).reason, 'lines');
  assert.deepEqual(historicalZoneLineAmount({ ...blankPack, qty: '1.5' }), {
    known: false, lineTotal: null, reason: 'qty', qtyNote: HISTORICAL_LINE_MESSAGES.qty,
  }, 'จำนวนผิดรูป + เลขแพ็คว่าง: ข้อความสดใต้ช่องจำนวนยังขึ้น (เลขแพ็คตรวจท้ายสุด)');
  assert.equal(historicalZoneLineAmount({ ...blankPack, qty: '0' }).qtyNote, HISTORICAL_LINE_MESSAGES.qty);
  assert.equal(historicalZoneLineAmount({ ...blankPack, unitPrice: '' }).reason, 'lines');
  assert.equal(historicalZoneLineAmount({ ...blankPack, unitPrice: 0 }).reason, 'price');
  // ข้อความของเหตุ: ชื่อหัวคอลัมน์จากค่าคงที่กลาง · บอกช่วงที่รับ · บอกขั้น
  assert.equal(HISTORICAL_MONEY_UNKNOWN.pack, 'ใส่ “แพ็ค/เดือน” ของทุกบรรทัดในขั้น ② ให้ครบ (จำนวนเต็ม 1–9,999) ก่อน ระบบจึงคิดยอดใบได้');
  assert.ok(HISTORICAL_MONEY_UNKNOWN.pack.includes(`“${PACK_COLUMN_LABEL}”`));
  // แถวเดียวที่เลขแพ็คว่างทำให้ทั้งใบยังไม่มียอด (ไม่ใช่ผลรวมของแถวที่ครบ) — และ body ไม่ส่งยอดงวดที่คิดจากยอดแบบคูณ 1
  const mixed = filledState({ zones: [zoneFromProduct({ zoneId: 'ZN-1', packQty: '2', qty: '12' }), zoneFromProduct({ zoneId: 'ZN-2', packQty: '', qty: '12' })] });
  assert.deepEqual([historicalMoneyView(mixed, null).ok, historicalMoneyView(mixed, null).subtotal], [false, null]);
  // ยังไม่เลือก VAT: ยอดรวมสินค้า/บริการพูดได้ และเป็นยอดที่คูณเลขแพ็คแล้ว
  const noVat = historicalMoneyView(filledState({ vatRate: null, zones: [row] }), null);
  assert.deepEqual([noVat.ok, noVat.reason, noVat.subtotal], [false, HISTORICAL_MONEY_UNKNOWN.vat, 28800]);
  // ส่วนลดรายการ: % ของยอดที่คูณแพ็คแล้ว · บาท = ทั้งรายการ ไม่คูณแพ็ค (มติ A5)
  assert.equal(historicalZoneLineAmount({ ...row, discountType: 'percent', discountValue: 10 }).lineTotal, 25920);
  assert.equal(historicalZoneLineAmount({ ...row, discountType: 'amount', discountValue: 1000 }).lineTotal, 27800);
  // แพ็คต่อรอบของงานบริการไม่เข้าสูตร
  assert.equal(historicalZoneLineAmount({ ...row, packsPerRound: '7' }).lineTotal, 28800);
});

test('PR-5 ⭐ เลขเดียวสามที่: ยอดที่เซลล์ร่วมคิดจากแถว (quoteLineNet) = ด่านของฟอร์ม (historicalZoneLineAmount) = สูตรกลาง (quoteLineMoney) · Σ แถว = ยอดรวมท้ายตาราง = ยอดของแผน', () => {
  const PRICES = [1200, 3500, 33.33, 1.005, 99999.99];
  const DISCOUNTS = [
    {}, { discountType: 'percent', discountValue: 0 }, { discountType: 'percent', discountValue: 5 }, { discountType: 'percent', discountValue: '12.5' },
    { discountType: 'percent', discountValue: 100 }, { discountType: 'percent', discountValue: 150 }, { discountType: 'amount', discountValue: 0 },
    { discountType: 'amount', discountValue: 100 }, { discountType: 'amount', discountValue: '1000.555' }, { discountType: 'amount', discountValue: 99999999 },
  ];
  let checked = 0;
  for (const packQty of ['1', '2', '43']) {
    for (const unitPrice of PRICES) {
      for (const discount of DISCOUNTS) {
        const rows = [];
        for (let qty = 1; qty <= 24; qty += 1) {
          const row = { ...zoneFromProduct({ zoneId: `ZN-${qty}`, packQty, qty: String(qty), ...discount }), unitPrice };
          const cell = quoteLineNet(row).lineTotal;                                   // สิ่งที่เซลล์ "จำนวนเงิน" ของตารางร่วมพิมพ์
          const gate = historicalZoneLineAmount(row);
          const rule = quoteLineMoney({ packQty: Number(packQty), qty, unitPrice, ...discount }).lineTotal;
          assert.equal(gate.known, true);
          assert.ok(Object.is(cell, gate.lineTotal) && Object.is(gate.lineTotal, rule), `${packQty} × ${qty} × ${unitPrice} ${JSON.stringify(discount)}: ${cell} / ${gate.lineTotal} / ${rule}`);
          rows.push(row);
          checked += 1;
        }
        const view = historicalMoneyView(filledState({ vatRate: 0, zones: rows }), null);
        const sum = Math.round(rows.reduce((total, row) => total + historicalZoneLineAmount(row).lineTotal, 0) * 100) / 100;
        assert.equal(view.subtotal, sum, `Σ แถว ≠ ยอดรวม: ${packQty} · ${unitPrice} · ${JSON.stringify(discount)}`);
      }
    }
  }
  assert.equal(checked, 3 * PRICES.length * DISCOUNTS.length * 24);
  /* เลขแพ็ค 1 = ยอดของแถวที่ไม่มีตัวคูณทุกบิต (คูณ 1 ใน floating point ไม่เปลี่ยนค่า) */
  for (const unitPrice of PRICES) {
    for (const qty of [1, 7, 12, 24]) {
      const row = { ...zoneFromProduct({ zoneId: 'ZN-1', packQty: '1', qty: String(qty) }), unitPrice };
      assert.ok(Object.is(historicalZoneLineAmount(row).lineTotal, quoteLineMoney({ qty, unitPrice }).lineTotal));
    }
  }
  /* ยอดที่ฟอร์มคิดเองกับแผนของ server ตรงกันทุกสตางค์ ที่ราคาของทะเบียน (แผนอ่านราคาจากทะเบียนเอง) — หลายเลขแพ็ค × VAT × ส่วนลดท้ายใบ */
  for (const vatRate of [0, 7]) {
    for (const header of [{ discountType: null, discountValue: '' }, { discountType: 'percent', discountValue: '12.5' }, { discountType: 'amount', discountValue: '1000.555' }]) {
      const state = filledState({
        vatRate, ...header,
        zones: [
          zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', packQty: '2', qty: '12', rounds: '12', packsPerRound: '2', discountType: 'percent', discountValue: '7.5' }),
          zoneFromProduct({ zoneId: 'ZN-2', productId: 'PRD-1', packQty: '43', qty: '4', rounds: '4', packsPerRound: '43', discountType: 'amount', discountValue: '100.555' }),
        ],
      });
      const view = historicalMoneyView(state, null);
      const plan = planHistoricalServiceOrder(historicalWizardBody(state, {}), planCtx);
      assert.deepEqual(
        [view.ok, view.subtotal, view.discountAmount, view.vatAmount, view.totalAmount],
        [true, plan.header.subtotal, plan.header.discountAmount, plan.header.vatAmount, plan.header.totalAmount],
        `VAT ${vatRate} · ${JSON.stringify(header)}`,
      );
      assert.deepEqual(state.zones.map((zone) => historicalZoneLineAmount(zone).lineTotal), plan.lines.map((line) => line.lineTotal));
    }
  }
});

test('PR-5 ⭐ ฟอร์มว่าเลขแพ็คยังคิดเงินไม่ได้ ⇔ แผนตีกลับที่ zones.<i>.packQty — ทุกค่า (ไม่มีกฎชุดที่สองที่จอ)', () => {
  for (const typed of ['', ' ', '0', '1', '02', '2', '2.0', '1.5', '43', '9999', '10000', 'abc', '๒', '1,200']) {
    const state = filledState({ zones: [zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', packQty: typed, qty: '12', rounds: '12', packsPerRound: '2' })] });
    const local = historicalZoneLineAmount(state.zones[0]);
    const plan = planHistoricalServiceOrder(historicalWizardBody(state, {}), planCtx);
    const packErrors = plan.errors.filter((e) => e.field === 'zones.0.packQty');
    assert.equal(local.known, packErrors.length === 0, `${JSON.stringify(typed)}: จอ ${local.known} · แผน ${JSON.stringify(packErrors)}`);
    if (!local.known) {
      assert.equal(local.reason, 'pack');
      assert.equal(packErrors[0].detail, typed.trim() === '' ? HISTORICAL_LINE_MESSAGES.packQtyMissing : HISTORICAL_LINE_MESSAGES.packQty, typed);
      assert.equal(plan.header.totalAmount, 0);
    } else {
      assert.equal(local.lineTotal, plan.lines[0].lineTotal, typed);
      assert.equal(plan.lines[0].packQty, Number(typed));
    }
  }
});

/* ข้อของแผนที่ชี้ช่องเลขแพ็ค → ช่องของแถวนั้น · ดับเมื่อช่องนั้นถูกแก้ (แผน §2.5) */
test('PR-5 ⭐ LINE_SLOT_KEYS: zones.<i>.packQty ลงช่อง packQty ของแถว (ไม่ใช่ช่องทั้งแถว) · prune เมื่อแก้เลขแพ็คของแถวนั้น · ข้อทั้งแถวดับเมื่อเลขแพ็คเปลี่ยน', () => {
  const A = zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', packQty: '1.5', qty: '3', rounds: '12', packsPerRound: '2' });
  const B = zoneFromProduct({ zoneId: 'ZN-2', productId: 'PRD-1', packQty: '', qty: '3', rounds: '12', packsPerRound: '2' });
  const zones = [A, B];
  /* ข้อของแผนตัวจริง — ไม่ใช่ข้อที่เทสต์แต่งเอง */
  const plan = planHistoricalServiceOrder(historicalWizardBody(filledState({ zones }), {}), planCtx);
  const packIssues = plan.errors.filter((e) => /\.packQty$/.test(e.field));
  assert.deepEqual(packIssues, [
    { field: 'zones.0.packQty', message: `รายการ 1 (ล็อบบี้): ${HISTORICAL_LINE_MESSAGES.packQty}`, detail: HISTORICAL_LINE_MESSAGES.packQty },
    { field: 'zones.1.packQty', message: `รายการ 2 (ห้องน้ำ): ${HISTORICAL_LINE_MESSAGES.packQtyMissing}`, detail: HISTORICAL_LINE_MESSAGES.packQtyMissing },
  ]);
  const issues = historicalIssuesWithRowKeys([...packIssues, { field: 'zones.1', message: 'รายการ 2: แถว', detail: 'แถว' }], zones);
  assert.deepEqual(issues.map((issue) => issue.rowKey), [A.key, B.key, B.key]);
  const byRow = historicalLineIssues(issues);
  assert.deepEqual(byRow.get(A.key), { packQty: HISTORICAL_LINE_MESSAGES.packQty });
  assert.deepEqual(byRow.get(B.key), { packQty: HISTORICAL_LINE_MESSAGES.packQtyMissing, row: 'แถว' });
  const prev = { ...filledState(), zones };
  const edit = (next) => historicalPruneIssues(issues, prev, { ...prev, zones: next }).map((issue) => issue.field);
  assert.deepEqual(edit([{ ...A, packQty: '2' }, B]), ['zones.1.packQty', 'zones.1'], 'แก้เลขแพ็คของแถว A = ข้อของ A หาย');
  assert.deepEqual(edit([{ ...A, qty: '6' }, B]), ['zones.0.packQty', 'zones.1.packQty', 'zones.1'], 'แก้จำนวน = ข้อของช่องเลขแพ็คยังจริงอยู่');
  assert.deepEqual(edit([{ ...A, packsPerRound: '3' }, B]), ['zones.0.packQty', 'zones.1.packQty', 'zones.1'], 'แก้แพ็คต่อรอบ (คนละช่อง) = ข้อของเลขแพ็คยังอยู่');
  assert.deepEqual(edit([A, { ...B, packQty: '1' }]), ['zones.0.packQty'], 'ข้อของช่องและข้อทั้งแถวของ B ดับเมื่อเลขแพ็คของ B เปลี่ยน');
  assert.deepEqual(edit([A]), ['zones.0.packQty'], 'ลบแถว B = ข้อของ B หาย');
  assert.equal(historicalPruneIssues(issues, prev, prev), issues, 'ไม่มีอะไรเปลี่ยน = อาร์เรย์เดิม');
  // ข้อความในก้อนแดงหัวขั้น: ป้ายบรรทัดปัจจุบัน + ข้อความของแผน · ช่องอยู่ขั้น ② · จุดยึดเป็นรูปเดียวกับช่องรายแถวอื่น (ไม่มีจุดยึดบน DOM — แผน §2.4)
  assert.equal(historicalIssueText(issues[0], historicalZoneLines({ zones })), `รายการ 1: ${HISTORICAL_LINE_MESSAGES.packQty}`);
  assert.equal(stepOfField('zones.0.packQty'), 'zones');
  assert.equal(historicalFieldAnchorId('zones.0.packQty'), 'hist-f-zones-0-packqty');
  assert.equal(firstStepWithIssues(packIssues), 'zones');
});

/* กฎฝั่งจอของคอลัมน์เลขแพ็คของขั้น ② = ของตารางใบเสนอราคา (แผน §2.4 · R2 · R4 · D14) */
test('PR-5 ⭐ historicalZonesPackView = quoteLinesPackView ทุกช่อง · เว้นสูตร/คำอธิบายส่วนลดของแถวที่ยังไม่รู้ยอด · คอลัมน์ขึ้นเมื่อมีแถวหมวด 02-001', () => {
  const V = intakeForm.historicalZonesPackView;
  const known = [
    zoneFromProduct({ zoneId: 'ZN-1', packQty: '2', qty: '12', discountType: 'amount', discountValue: 14400 }),
    zoneFromProduct({ zoneId: 'ZN-2', packQty: '43', qty: '4', discountType: 'percent', discountValue: 5 }),
  ];
  for (const options of [undefined, {}, { errorsShown: false }, { errorsShown: true }]) {
    assert.deepEqual(V(known, [PRD], options), quoteLinesPackView(known, [PRD], options || {}), JSON.stringify(options));
  }
  const view = V(known, [PRD]);
  assert.deepEqual(view.rows.map((row) => [row.state, row.input, row.required, row.value, row.pending, row.formula, row.discountCaption]), [
    ['ok', true, true, '2', false, '2 × 12 × 1,200.00', '= ลด 600.00 ต่อแพ็คต่อเดือน'],
    ['ok', true, true, '43', false, '43 × 4 × 1,200.00', null],
  ]);
  assert.equal(view.showColumn, true);
  // แถวที่มีเลขแพ็คแต่ยังไม่รู้ยอด (จำนวนว่าง): กฎของใบเสนอราคาให้สูตร "2 × 1 × ราคา" (จำนวนว่าง = 1) และคำอธิบายส่วนลดที่คิดจากจำนวน 1
  // (ส่วนลด 14,400 ถูกตัดที่ยอด 2,400 ⇒ "ลด 1,200.00 ต่อแพ็คต่อเดือน" — เลขที่ไม่มีอยู่จริง) — ฟอร์มนี้ยังไม่มียอด จึงไม่มีสูตรและคำอธิบายใต้ขีด
  const pendingQty = [{ ...known[0], qty: '' }, known[1]];
  const base = quoteLinesPackView(pendingQty, [PRD]);
  assert.deepEqual([base.rows[0].formula, base.rows[0].discountCaption], ['2 × 1 × 1,200.00', '= ลด 1,200.00 ต่อแพ็คต่อเดือน'], 'ตัวตั้ง: กฎกลางยังส่งสองบรรทัดนี้มา');
  const blanked = V(pendingQty, [PRD]);
  assert.deepEqual([blanked.rows[0].formula, blanked.rows[0].discountCaption], [null, null]);
  const { formula: _f, discountCaption: _d, ...restBlanked } = blanked.rows[0];
  const { formula: _bf, discountCaption: _bd, ...restBase } = base.rows[0];
  assert.deepEqual(restBlanked, restBase, 'ต่างจากกฎกลางแค่สองช่องนั้น');
  assert.deepEqual(blanked.rows[1], base.rows[1], 'แถวที่รู้ยอดไม่ถูกแตะ');
  const { rows: _r1, ...topBlanked } = blanked;
  const { rows: _r2, ...topBase } = base;
  assert.deepEqual(topBlanked, topBase, 'ช่องระดับตาราง (showColumn · pending · issues · message · resplitHint) เท่ากฎกลาง');
  // เหตุอื่นที่ทำให้ยังไม่รู้ยอด (ราคา 0 / จำนวนผิดรูป) ก็ไม่มีสูตร
  for (const patch of [{ unitPrice: 0 }, { qty: '1.5' }, { qty: '0' }]) {
    const row = V([{ ...known[0], ...patch }], [PRD]).rows[0];
    assert.deepEqual([row.formula, row.discountCaption], [null, null], JSON.stringify(patch));
  }
  // คอลัมน์: ตารางว่าง / แถวที่ยังไม่เลือกแพ็คเกจ = ไม่มีคอลัมน์ · เลือกแพ็คเกจหมวด 02-001 แถวเดียว = คอลัมน์ขึ้น (ช่องว่าง ไม่มีค่าตั้งต้น)
  assert.equal(V([], [PRD]).showColumn, false);
  const fresh = emptyHistoricalZone();
  const none = V([fresh], [PRD]);
  assert.deepEqual([none.showColumn, none.rows[0].state, none.rows[0].input, none.rows[0].required], [false, 'none', false, false]);
  const picked = V([fresh, quoteLineFromProduct(emptyHistoricalZone(), PRD)], [PRD]);
  assert.equal(picked.showColumn, true);
  assert.deepEqual(picked.rows.map((row) => [row.state, row.input, row.required, row.value, row.pending]), [
    ['none', false, false, '', false], ['missing', true, true, '', true],
  ]);
  // แดงหลังกดเท่านั้น: ไม่มี errorsShown = ไม่มีข้อความแดง (ค่าที่ใช้ไม่ได้มีคำใบ้สีกลาง) · มี = ข้อความของกฎกลาง
  const rows = [zoneFromProduct({ zoneId: 'ZN-1', packQty: '', qty: '12' }), zoneFromProduct({ zoneId: 'ZN-2', packQty: '1.5', qty: '12' })];
  assert.deepEqual(V(rows, [PRD]).rows.map((row) => [row.state, row.note, row.hint]), [['missing', null, null], ['invalid', null, LINE_PACK_EDIT_TEXT.range]]);
  assert.deepEqual(V(rows, [PRD], { errorsShown: true }).rows.map((row) => [row.note, row.hint]), [[LINE_PACK_EDIT_TEXT.missing, null], [LINE_PACK_EDIT_TEXT.range, null]]);
  assert.deepEqual([LINE_PACK_EDIT_TEXT.missing, LINE_PACK_EDIT_TEXT.range], ['ต้องกรอก', 'จำนวนเต็ม 1–9,999']);
  // ไม่แตะแถว · ไม่พังกับค่าว่าง
  assert.deepEqual(V().rows, []);
  assert.deepEqual(V(null, null).showColumn, false);
  /* ซอร์ส: ตัวห่อเรียกกฎกลางครั้งเดียว และไม่ส่งแถวที่เก็บ (storedLines) */
  const source = readFileSync(new URL('./historicalIntakeForm.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const body = source.slice(source.indexOf('export function historicalZonesPackView('), source.indexOf('export function historicalZonesWithPlanPrices('));
  assert.ok(body.length > 100);
  assert.equal((body.match(/(?<![\w$])quoteLinesPackView\(/g) || []).length, 1);
  assert.match(body, /quoteLinesPackView\(rows, products, \{ errorsShown \}\)/);
  assert.doesNotMatch(body, /storedLines/);
  assert.doesNotMatch(source, /แพ็ค\/เดือน/, 'ชื่อหัวคอลัมน์เลขแพ็คมาจาก PACK_COLUMN_LABEL — ไฟล์ฟอร์มไม่พิมพ์คำนั้นเอง');
  assert.doesNotMatch(source, /useQuoteLinePackGate|linePackIssues\(|linePackMessage\(/, 'ฟอร์มไม่เรียกด่านของใบเสนอราคาเอง — ผ่านกฎกลางตัวเดียว');
});

test('PR-5 ⭐ historicalPackErrorsShown: โหมดแดงของคอลัมน์เปิดขณะที่มีข้อของแผนชี้ช่องเลขแพ็ค — ไม่ใช่ข้อของช่องอื่น', () => {
  const E = intakeForm.historicalPackErrorsShown;
  assert.equal(E([{ field: 'zones.3.packQty', message: 'x' }]), true);
  assert.equal(E([{ field: 'vatRate' }, { field: 'zones.0.qty' }, { field: 'zones.12.packQty' }]), true);
  for (const field of ['zones.3.packsPerRound', 'zones.3', 'zones', 'vatRate', 'discount', 'zones.3.packQtyX', 'xzones.3.packQty', 'zones.x.packQty', 'zones.3.packQty.more', 'packQty', '']) {
    assert.equal(E([{ field }]), false, field);
  }
  assert.equal(E([]), false);
  assert.equal(E(), false);
  assert.equal(E(null), false);
  assert.equal(E([null, {}, { field: null }]), false);
  /* ต่อกับตัวกรองการเปิดเผยของฟอร์ม: ขั้นที่ยังไม่เคยกดไปต่อไม่มีข้อให้เห็น ⇒ ไม่แดง · กดแล้ว = แดง · ไม่เหลือข้อ = ดับ (R2) */
  const issues = [{ field: 'zones.0.packQty', message: 'x' }];
  assert.equal(E(intakeForm.historicalVisibleIssues(issues, { revealed: false }).issues), false);
  assert.equal(E(intakeForm.historicalVisibleIssues(issues, { revealed: true }).issues), true);
  assert.equal(E(intakeForm.historicalVisibleIssues([], { revealed: true }).issues), false);
});

/* PR-5 D1(ก) — มติเจ้าของ 12/10 ข้อ A8 "ปุ่มรับค่า + เตือน" (แผน §2.6) */
test('PR-5 D1(ก) ⭐ historicalLineQuoteLink: ชิปรับค่าของสองช่องงานบริการ (ข้อเสนอ ไม่ใช่ค่าตั้งต้น) + คำเตือนเมื่อสองคู่ไม่เท่ากัน (ไม่กั้น) · ไม่แตะแถว', () => {
  const L = intakeForm.historicalLineQuoteLink;
  const row = (extra = {}) => Object.freeze({ ...zoneFromProduct({ zoneId: 'ZN-1', packQty: '2', qty: '12', rounds: '', packsPerRound: '' }), ...extra });
  // ช่องงานบริการยังว่าง: เสนอทั้งสองชิป · ไม่มีคำเตือน (ข้างที่ว่างเทียบไม่ได้)
  assert.deepEqual(L(row(), 'รายการ 1'), {
    packsSeed: { value: '2', text: 'ตาม “แพ็ค/เดือน”: 2', aria: 'ใช้เลข “แพ็ค/เดือน” 2 ในช่องรอบละกี่แพ็คของรายการ 1' },
    roundsSeed: { value: '12', text: 'ตามจำนวน: 12 เดือน', aria: 'ใช้จำนวน 12 เดือนในช่องจำนวนรอบบริการของรายการ 1' },
    mismatch: null,
  });
  // ช่องปลายทางเป็นเลขเดียวกันแล้ว: ไม่มีชิป ไม่มีคำเตือน
  assert.deepEqual(L(row({ packsPerRound: '2', rounds: '12' }), 'รายการ 1'), { packsSeed: null, roundsSeed: null, mismatch: null });
  // รอบละกี่แพ็คต่างจากเลขแพ็ค: ชิปยังเสนอ + คำเตือน
  const packs = L(row({ packsPerRound: '1', rounds: '12' }), 'รายการ 1');
  assert.equal(packs.packsSeed.value, '2');
  assert.equal(packs.roundsSeed, null);
  assert.equal(packs.mismatch, '“แพ็ค/เดือน” 2 ≠ รอบละกี่แพ็ค 1 — ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  // จำนวน (เดือน) ต่างจากจำนวนรอบบริการ
  const months = L(row({ packsPerRound: '2', rounds: '6' }), 'รายการ 1');
  assert.equal(months.packsSeed, null);
  assert.equal(months.roundsSeed.value, '12');
  assert.equal(months.mismatch, 'จำนวน 12 ≠ จำนวนรอบบริการ 6 — ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  // ต่างทั้งสองคู่: สองท่อนคั่นด้วยจุดกลาง
  assert.equal(L(row({ packsPerRound: '1', rounds: '6' }), 'รายการ 1').mismatch,
    '“แพ็ค/เดือน” 2 ≠ รอบละกี่แพ็ค 1 · จำนวน 12 ≠ จำนวนรอบบริการ 6 — ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  // ต้นทางใช้ไม่ได้ = ไม่มีชิปของคู่นั้น และไม่มีคำเตือนของคู่นั้น
  for (const packQty of ['', '0', '1.5', '02', '10000', 'abc']) {
    const link = L(row({ packQty, packsPerRound: '1', rounds: '12' }), 'รายการ 1');
    assert.equal(link.packsSeed, null, `เลขแพ็ค ${JSON.stringify(packQty)}: ไม่เสนอเลขที่ไม่ใช่เลขแพ็ค`);
    assert.equal(link.mismatch, null, `เลขแพ็ค ${JSON.stringify(packQty)}: บรรทัดที่ยังไม่มีเลขแพ็คไม่เทียบอะไร`);
  }
  for (const qty of ['', '0', '1.5', 'abc']) {
    const link = L(row({ qty, packsPerRound: '2', rounds: '6' }), 'รายการ 1');
    assert.equal(link.roundsSeed, null, `จำนวน ${JSON.stringify(qty)}: ไม่เสนอค่าที่ช่องจำนวนรอบบริการรับไม่ได้`);
    assert.equal(link.mismatch, null, `จำนวน ${JSON.stringify(qty)}`);
  }
  /* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติผู้นำงาน 15/10/2026 — รีวิว 12/10 ข้อ F1 "เสนอเฉพาะแถวที่เลขแพ็คใช้ได้"):
     เดิมยึดของที่สร้างตามแผน §2.6 (roundsSeed เมื่อ months ≠ null — ไม่มีเงื่อนไขเลขแพ็ค) ว่าแถวที่เลขแพ็คว่าง/ใช้ไม่ได้ + จำนวน 24 ได้ชิป "ตามจำนวน: 24 เดือน"
     → วันนี้ยึดว่า **ไม่มีชิปทั้งสองตัว** — จำนวนของบรรทัดที่ยังไม่มีเลขแพ็คไม่ได้แปลว่าเดือน (24 ที่พับไว้ = 2 แพ็ค × 12 เดือน · ของเดิมกด "ใช้" แล้วได้ 24 รอบ)
     กฎเดียวกับคำเตือนของคู่เดือน (เทียบเฉพาะบรรทัดที่มีเลขแพ็ค — มติผู้นำงาน 12/10) และ `lineQuoteSeeds` ของใบสั่งขายใหม่ (serviceSetup.js)
     ที่ยังกันอยู่: แถวเดียวกันที่เลขแพ็คใช้ได้ยังได้ชิป "ตามจำนวน" ค่าเดิม (ข้อถัดจากลูป) · ชิปไม่ขึ้นเมื่อช่องปลายทางเป็นเลขนั้นแล้ว (ข้างบน) · ไม่มีคำเตือนบนแถวที่ไม่มีเลขแพ็ค */
  for (const packQty of ['', '   ', '0', '1.5', '02', '10000', 'abc']) {
    const link = L(row({ packQty, qty: '24', packsPerRound: '', rounds: '' }), 'รายการ 1');
    assert.deepEqual([link.packsSeed, link.roundsSeed, link.mismatch], [null, null, null],
      `เลขแพ็ค ${JSON.stringify(packQty)} · จำนวน 24: ไม่มีชิปทั้งสองตัว ไม่มีคำเตือน (มติผู้นำงาน 15/10/2026)`);
  }
  const validPack = L(row({ packQty: '2', qty: '24', packsPerRound: '', rounds: '' }), 'รายการ 1');
  assert.deepEqual([validPack.roundsSeed?.value, validPack.roundsSeed?.text, validPack.roundsSeed?.aria], ['24', 'ตามจำนวน: 24 เดือน', 'ใช้จำนวน 24 เดือนในช่องจำนวนรอบบริการของรายการ 1'],
    'แถวเดียวกันที่เลขแพ็คใช้ได้ = ชิป "ตามจำนวน" ขึ้นตามเดิม');
  // ปลายทางมีค่าที่ใช้ไม่ได้: ชิปยังเสนอ (ช่องยังไม่ใช่เลขนั้น) · ไม่มีคำเตือน (เทียบไม่ได้ — ช่องนั้นมีด่านของมันเอง)
  const badTarget = L(row({ packsPerRound: '0', rounds: 'x' }), 'รายการ 1');
  assert.deepEqual([badTarget.packsSeed.value, badTarget.roundsSeed.value, badTarget.mismatch], ['2', '12', null]);
  // ค่าที่เสนอ = ค่าที่ช่องปลายทางรับได้เสมอ และตรงกับที่แผนจะอ่าน · ตัวเลขใหญ่มีจุลภาคในข้อความ แต่ค่าที่เขียนไม่มี
  const big = L(row({ packQty: '1200', qty: '1200' }), 'รายการ 3');
  assert.deepEqual([big.packsSeed.value, big.packsSeed.text, big.roundsSeed.value, big.roundsSeed.text],
    ['1200', 'ตาม “แพ็ค/เดือน”: 1,200', '1200', 'ตามจำนวน: 1,200 เดือน']);
  assert.match(big.packsSeed.aria, /ของรายการ 3$/);
  // กดชิปแล้ว (ผู้เรียกเขียนค่าลงแถว) = ชิปและคำเตือนหาย — และค่าที่เขียนผ่านด่านของแผน
  const before = row({ packsPerRound: '1', rounds: '6' });
  const link = L(before, 'รายการ 1');
  const after = { ...before, packsPerRound: link.packsSeed.value, rounds: link.roundsSeed.value };
  assert.deepEqual(L(after, 'รายการ 1'), { packsSeed: null, roundsSeed: null, mismatch: null });
  assert.equal(intakeForm.historicalLineServiceView(after).totalText, 'รวมทั้งรายการ 24 แพ็ค');
  // 🔴 ข้อเสนอ ไม่ใช่ค่าตั้งต้น: ตัวนี้คืนข้อมูลอย่างเดียว — แถว (แช่แข็งไว้) ไม่ถูกแก้ และ body ยังส่งช่องว่างตามที่ผู้คีย์ยังไม่ได้กด
  assert.deepEqual([before.packsPerRound, before.rounds], ['1', '6']);
  const untouched = row();
  L(untouched, 'รายการ 1');
  assert.deepEqual([untouched.packsPerRound, untouched.rounds], ['', '']);
  const body = historicalWizardBody(filledState({ zones: [untouched] }), {});
  assert.deepEqual([body.zones[0].packsPerRound, body.zones[0].rounds], ['', ''], 'ค่าเข้า state เมื่อกดชิปเท่านั้น');
  // 🔴 คำเตือน ไม่ใช่ด่าน: แถวที่สองคู่ไม่เท่ากันยังผ่านแผนครบ (ไม่มีข้อของบรรทัด)
  const differ = filledState({ zones: [zoneFromProduct({ zoneId: 'ZN-1', productId: 'PRD-1', packQty: '2', qty: '12', rounds: '6', packsPerRound: '1' })] });
  const plan = planHistoricalServiceOrder(historicalWizardBody(differ, {}), planCtx);
  assert.deepEqual(plan.errors.filter((e) => /^zones/.test(e.field)), []);
  assert.deepEqual([plan.lines[0].packQty, plan.lines[0].packsPerRound, plan.lines[0].qty, plan.lines[0].serviceRounds], [2, 1, 12, 6]);
  assert.equal(historicalQuoteServiceMismatch(plan.lines).text, 'รายการ 1: “แพ็ค/เดือน” ≠ รอบละกี่แพ็ค · รายการ 1: จำนวน ≠ จำนวนรอบบริการ — ตรวจอีกครั้ง (ไม่บังคับให้เท่า)');
  // ไม่พังกับค่าว่าง
  assert.deepEqual(L(), { packsSeed: null, roundsSeed: null, mismatch: null });
  assert.deepEqual(L(null), { packsSeed: null, roundsSeed: null, mismatch: null });
});

/* หน้าต่าง "เพิ่มหลายโซน" — ช่องเลขแพ็คของทุกบรรทัด (D8 · R6 · R8 · แผน §2.7) */
test('PR-5 ⭐ หน้าต่างเพิ่มหลายโซน: เลขแพ็คของทุกบรรทัด — ว่างได้ · ใส่แล้วต้องเป็นจำนวนเต็ม 1–9,999 · ลำดับด่าน แพ็คเกจ → เลขแพ็ค → จำนวน → รอบ · แถวได้ค่าที่ใส่', () => {
  const P = intakeForm.historicalBulkPackIssue;
  for (const ok of ['', '   ', null, undefined, '1', '2', ' 43 ', '9999', 2]) assert.equal(P(ok), null, JSON.stringify(ok));
  for (const bad of ['0', '02', '1.5', '2.0', '10000', 'abc', '-1', 0, 2.5, true]) assert.equal(P(bad), LINE_PACK_TEXT.invalid, JSON.stringify(bad));
  assert.equal(P(), null);
  assert.equal(LINE_PACK_TEXT.invalid, HISTORICAL_LINE_MESSAGES.packQty, 'ข้อความเดียวกับที่แผนตีกลับ');
  // ลำดับด่านของตัวห่อ: แพ็คเกจ → เลขแพ็ค → จำนวน → รอบ (ลำดับของช่องบนจอ)
  const F = intakeForm.historicalBulkFieldsIssue;
  assert.equal(F({ productId: '', packQty: '1.5', qty: '1.5', rounds: '' }), 'เลือกแพ็คเกจก่อน');
  assert.equal(F({ productId: 'PRD-1', packQty: '1.5', qty: '1.5', rounds: '' }), LINE_PACK_TEXT.invalid);
  assert.equal(F({ productId: 'PRD-1', packQty: '2', qty: '1.5', rounds: '' }), HISTORICAL_LINE_MESSAGES.qty);
  assert.equal(F({ productId: 'PRD-1', packQty: '', qty: '1.5', rounds: '' }), HISTORICAL_LINE_MESSAGES.qty, 'เลขแพ็คว่างได้');
  assert.equal(F({ productId: 'PRD-1', packQty: '2', qty: '', rounds: '' }), HISTORICAL_LINE_MESSAGES.roundsMissing);
  assert.equal(F({ productId: 'PRD-1', packQty: '2', qty: '12', rounds: '12' }), null);
  // ไม่ส่งเลขแพ็ค = คำตอบเดิมทุกกรณี
  for (const args of [{ productId: '', qty: '1.5', rounds: '' }, { productId: 'PRD-1', qty: '1.5', rounds: '' }, { productId: 'PRD-1', qty: '', rounds: '' },
    { productId: 'PRD-1', qty: '12', rounds: '0' }, { productId: 'PRD-1', qty: '12', rounds: '12' }]) {
    assert.equal(F(args), F({ ...args, packQty: '' }), JSON.stringify(args));
  }
  // แถวที่เพิ่ม: ได้เลขแพ็คที่ใส่ (ข้อความ) · ไม่ใส่ = ช่องว่าง (ไม่มีค่าตั้งต้น) · ช่องอื่นของแถวเท่าเดิม
  const added = historicalBulkAddRows({ ...BROWSE, rows: [], zoneIds: ['Z-4', 'Z-1'], packQty: ' 2 ', qty: '12', rounds: '12', packsByZone: new Map([['Z-1', 3]]) });
  assert.deepEqual(added.map((row) => [row.zoneId, row.packQty, row.qty, row.rounds, row.packsPerRound]), [['Z-1', '2', '12', '12', '3'], ['Z-4', '2', '12', '12', '']]);
  const none = historicalBulkAddRows({ ...BROWSE, rows: [], zoneIds: ['Z-1'], qty: '12' });
  assert.deepEqual(none.map((row) => row.packQty), [''], 'ไม่ใส่ = ว่าง (ใส่ทีละบรรทัด) ไม่ใช่ 1');
  const strip = ({ key, ...rest }) => rest;
  assert.deepEqual(historicalBulkAddRows({ ...BROWSE, rows: [], zoneIds: ['Z-1', 'Z-2'], qty: '5', packQty: '' }).map(strip),
    historicalBulkAddRows({ ...BROWSE, rows: [], zoneIds: ['Z-1', 'Z-2'], qty: '5' }).map(strip));
  // เลขแพ็คของหน้าต่างไม่ไปเติมช่องของงานบริการ (รอบละกี่แพ็ค) — สี่ช่องแยกกัน
  assert.deepEqual(historicalBulkAddRows({ ...BROWSE, rows: [], zoneIds: ['Z-1'], packQty: '2' }).map((row) => row.packsPerRound), ['']);
  // แถวที่เพิ่มด้วยเลขแพ็ค 2 / จำนวน 12 แล้วเลือกแพ็คเกจ: ยอดของแถว = ยอดที่ประโยคก่อนกดบอก
  const priced = quoteLineFromProduct(added[0], PRD);
  assert.equal(historicalZoneLineAmount(priced).lineTotal, 28800);
  assert.match(historicalBulkConsequence({ count: 2, packQty: '2', qty: '12', unitPrice: 1200 }), /บรรทัดละ 2 × 12 × ฿1,200\.00 = ฿28,800\.00 · รวม ฿57,600\.00$/);
  // หน่วยในคำใบ้ของช่องจำนวน (R8): เลขแพ็คของหน้าต่างใช้ได้ = "เดือน" · ว่าง / ใช้ไม่ได้ = หน่วยขายของแพ็คเกจ
  const U = intakeForm.historicalBulkQtyUnit;
  assert.equal(U('2', 'แพ็คเกจ'), 'เดือน');
  assert.equal(U(' 43 ', 'แพ็คเกจ'), 'เดือน');
  for (const blank of ['', '   ', null, undefined, '0', '1.5', 'abc']) assert.equal(U(blank, 'แพ็คเกจ'), 'แพ็คเกจ', JSON.stringify(blank));
  assert.equal(U('', null), null);
  assert.equal(U(), null);
  const T = intakeForm.HISTORICAL_SERVICE_TEXT.bulk;
  assert.equal(T.qtyHint(U('2', 'แพ็คเกจ')), 'หน่วย: เดือน · เว้นว่างได้ — ใส่ทีละบรรทัดทีหลัง');
  assert.equal(T.qtyHint(U('', 'แพ็คเกจ')), 'หน่วย: แพ็คเกจ · เว้นว่างได้ — ใส่ทีละบรรทัดทีหลัง');
});

/* รหัสของงวดนี้ → ทางออกบนจอ (แผน §3.5 · มติผู้นำงาน 15/10/2026 สำหรับ `historical_so_line_money_rule`) */
test('PR-5 ⭐ historicalSaveExit: historical_so_line_pack_qty_invalid → ขั้น ② · historical_so_line_money_rule (500) = ข้อความของ server + แจ้งผู้ดูแลระบบพร้อมรหัส ไม่มีปุ่ม · historical_pack_qty_not_stored (503) = ข้อความของ server ทั้งประโยค ไม่มีปุ่มลองใหม่', () => {
  const invalid = historicalSaveExit({ status: 400, data: { code: 'historical_so_line_pack_qty_invalid', error: 'x' } });
  assert.deepEqual([invalid.kind, invalid.goToStep, invalid.canEdit], ['invalid', 'zones', true]);
  /* ⭐ ย้ายความคาดหวังโดยเจตนา (งวด PR-5 · มติผู้นำงาน 15/10/2026 — รีวิว 12/10 ข้อ M3 + U1 ทาง (ก) "ถอดรหัสออกจากรายการรหัสของขั้น ②"):
     เดิมยึด `['blocked', 'zones', false, false, …]` (แผน §3.5 — รหัสอยู่ใน HISTORICAL_LINE_CODES ⇒ แผงพูด "… แจ้งผู้ดูแลระบบ · ส่งก้อนเดิมซ้ำจะติดเหมือนเดิมทุกครั้ง —
     แก้ข้อมูลตามข้อความนี้แล้วกดส่งใหม่" + ปุ่ม "ไปแก้ที่ขั้น ② …" = สองคำสั่งที่ไม่ไปทางเดียวกัน) → วันนี้ `['blocked', 'review', false, true, …]` = กิ่ง `unmapped`:
     500 นี้ถึงได้เมื่อ JS กับ SQL คิดยอดไม่ตรงกันเท่านั้น (ความผิดของระบบ ไม่ใช่ของที่คีย์ผิด) ⇒ ประโยคของ server + "แจ้งผู้ดูแลระบบพร้อมรหัส …" ไม่มีปุ่มพาไปขั้น ②
     ที่ยังกันอยู่: ไม่เสนอบันทึกซ้ำ (`canRetry` เท็จ) · ข้อความของ server ทั้งประโยค · `historical_so_line_pack_qty_invalid` (ข้างบน) และรหัสอื่นของขั้น ② ยังพาไปขั้น ② (ข้อ "เทียบ" ข้างล่าง) */
  const rule = historicalSaveExit({ status: 500, data: { code: 'historical_so_line_money_rule', error: LINE_PACK_TEXT.moneyRule } });
  assert.deepEqual([rule.kind, rule.goToStep, rule.canRetry, rule.unmapped, rule.message], ['blocked', 'review', false, true, LINE_PACK_TEXT.moneyRule]);
  /* แผงบันทึก (ขั้น ④ — ที่กดบันทึก): ประโยคของ server แล้วต่อด้วยคำสั่งเดียว "แจ้งผู้ดูแลระบบพร้อมรหัส …" · ไม่มีปุ่ม · ไม่มีคำชวนแก้แล้วส่งใหม่ */
  const rulePanel = historicalSaveResultView(rule, { currentStep: 'review' });
  assert.deepEqual(rulePanel, {
    title: 'ส่งไม่สำเร็จ', body: `${LINE_PACK_TEXT.moneyRule} · แจ้งผู้ดูแลระบบพร้อมรหัส historical_so_line_money_rule`, action: null,
  });
  assert.doesNotMatch(rulePanel.body, /แก้ข้อมูลตามข้อความนี้|ส่งก้อนเดิมซ้ำ|ขั้น ②/);
  /* แผงอยู่รอดการเปลี่ยนขั้น — ไม่ว่าผู้คีย์ยืนขั้นไหน แผงของรหัสนี้ไม่มีปุ่มพาไปขั้น ② */
  for (const currentStep of ['contract', 'zones', 'money', 'review']) {
    const action = historicalSaveResultView(rule, { currentStep }).action;
    assert.notEqual(action?.step, 'zones', `${currentStep}: ${JSON.stringify(action)}`);
    assert.doesNotMatch(String(action?.label || ''), /ขั้น ②/, currentStep);
  }
  /* เทียบ: รหัสของขั้น ② ที่ผู้คีย์แก้ได้จริงยังได้ปุ่มพาไปขั้น ② และไม่ถูกสั่งให้แจ้งผู้ดูแล */
  const lineCode = historicalSaveResultView(historicalSaveExit({ status: 409, data: { code: 'historical_so_line_money_mismatch', error: 'x' } }), { currentStep: 'review' });
  assert.deepEqual(lineCode.action, { key: 'goToStep', label: 'ไปแก้ที่ขั้น ② ไซต์ โซน และรายการ', step: 'zones' });
  assert.doesNotMatch(lineCode.body, /แจ้งผู้ดูแลระบบพร้อมรหัส/);
  for (const replayed of [false, true]) {
    const lost = historicalSaveExit({ status: 503, data: { code: 'historical_pack_qty_not_stored', error: 'ประโยคของ server', orderId: 'SOR-H1', replayed } });
    assert.deepEqual([lost.kind, lost.message, lost.hint, lost.canRetry, lost.goToStep, lost.canOpenExisting], ['schema', 'ประโยคของ server', null, false, null, false]);
    /* แผงบันทึก: พูดประโยคของ server ครบทั้งประโยค · ไม่มีปุ่มทางออก (ไม่มีช่องไหนของฟอร์มให้แก้ — ทางออกคือผู้ดูแลระบบ) */
    const panel = historicalSaveResultView(lost, {});
    assert.ok(panel.body.includes('ประโยคของ server'), JSON.stringify(panel));
    assert.equal(panel.action, null);
  }
});
