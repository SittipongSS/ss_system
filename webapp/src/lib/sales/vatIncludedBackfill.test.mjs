import test from 'node:test';
import assert from 'node:assert/strict';
import { planVatIncludedBackfill } from './vatIncludedBackfill.js';
import { quotationApprovalFingerprint } from './quotationApprovalFingerprint.js';
import { salesOrderApprovalFingerprint } from './salesOrderApprovalFingerprint.js';

/* มติเจ้าของ 03/12/2026 "แก้ย้อนหลังด้วย" — เลขเอกสารในไฟล์นี้เป็นเลขสมมติทั้งหมด (รีโปสาธารณะ) */
const line = { id: 'L1', sortOrder: 1, qty: 1, unitPrice: 2500, lineTotal: 2500, description: 'สินค้า' };
const quoteOf = (over = {}) => {
  const quote = {
    id: 'Q1', quoteNumber: 'QT-0000-0001', origin: 'pipeline', vatRate: 0,
    subtotal: 2500, discountAmount: 0, vatAmount: 0, totalAmount: 2500, lines: [line], ...over,
  };
  if (over.approvalFingerprint === 'match') quote.approvalFingerprint = quotationApprovalFingerprint(quote, quote.lines);
  return quote;
};
const orderOf = (over = {}) => {
  const order = {
    id: 'S1', orderNumber: 'SO-0000-0001', origin: 'pipeline', quotationId: 'Q1', actualMode: 'order',
    subtotal: 2500, discountAmount: 0, vatAmount: 0, totalAmount: 2500, actualAmount: 2500, lines: [line], ...over,
  };
  if (over.approvalFingerprint === 'match') order.approvalFingerprint = salesOrderApprovalFingerprint(order, order.lines);
  return order;
};

test('ใบเสนอราคา: VAT = ปัด2(ยอด × 7 ÷ 107) · ยอดอื่นไม่ขยับ · ลายนิ้วมือที่ตรงเนื้อหาเดิมถูกคิดใหม่ (ไม่กลายเป็น "แก้หลังอนุมัติ")', () => {
  const quote = quoteOf({ approvalFingerprint: 'match' });
  const plan = planVatIncludedBackfill({ quotes: [quote] });
  assert.equal(plan.quotes.length, 1);
  const { patch } = plan.quotes[0];
  assert.equal(patch.vatAmount, 163.55);
  assert.deepEqual(Object.keys(patch).sort(), ['approvalFingerprint', 'vatAmount']);
  assert.equal(patch.approvalFingerprint, quotationApprovalFingerprint({ ...quote, ...patch }, quote.lines));
  assert.notEqual(patch.approvalFingerprint, quote.approvalFingerprint);
});

test('ใบเสนอราคา: ไม่มีลายนิ้วมือ (ร่าง) = แก้แค่ VAT · ลายนิ้วมือไม่ตรงอยู่แล้ว = ไม่แตะแล้วรายงาน', () => {
  assert.deepEqual(planVatIncludedBackfill({ quotes: [quoteOf()] }).quotes[0].patch, { vatAmount: 163.55 });
  const stale = planVatIncludedBackfill({ quotes: [quoteOf({ approvalFingerprint: 'stale-fingerprint' })] });
  assert.equal(stale.quotes.length, 0);
  assert.equal(stale.skipped[0].kind, 'quotation');
});

test('ใบที่ไม่ต้องแก้: บวก VAT · ถอดแล้ว · ยอดศูนย์ · ใบย้อนหลัง', () => {
  const plan = planVatIncludedBackfill({ quotes: [
    quoteOf({ id: 'A', vatRate: 7, vatAmount: 175, totalAmount: 2675 }),
    quoteOf({ id: 'B', vatAmount: 163.55 }),
    quoteOf({ id: 'C', subtotal: 0, totalAmount: 0 }),
    quoteOf({ id: 'D', origin: 'historical' }),
  ] });
  assert.equal(plan.quotes.length, 0);
  assert.equal(plan.skipped.length, 0);
});

test('ใบสั่งขาย: VAT เดียวกับใบเสนอราคา + Actual = ยอด − VAT (ก่อน VAT) · ลายนิ้วมือคิดใหม่', () => {
  const order = orderOf({ approvalFingerprint: 'match' });
  const plan = planVatIncludedBackfill({ quotes: [quoteOf()], orders: [order] });
  assert.equal(plan.orders.length, 1);
  const { patch } = plan.orders[0];
  assert.equal(patch.vatAmount, 163.55);
  assert.equal(patch.actualAmount, 2336.45);
  assert.equal(patch.approvalFingerprint, salesOrderApprovalFingerprint({ ...order, ...patch }, order.lines));
});

test('ใบสั่งขายที่ไม่แตะ: Actual รายงวด / Actual ไม่เท่ายอด = รายงาน · ใบของ QT ที่ไม่ได้แก้ · ใบย้อนหลัง = เงียบ', () => {
  const plan = planVatIncludedBackfill({ quotes: [quoteOf()], orders: [
    orderOf({ id: 'S2', actualMode: 'installment' }),
    orderOf({ id: 'S3', actualAmount: 1000 }),
    orderOf({ id: 'S4', quotationId: 'other' }),
    orderOf({ id: 'S5', origin: 'historical' }),
  ] });
  assert.equal(plan.orders.length, 0);
  assert.deepEqual(plan.skipped.map((s) => s.kind), ['sales_order', 'sales_order']);
});

test('ใบสั่งขายที่ Actual ยังเป็น 0 (ยังไม่นับ/ไม่นับ) = แก้แค่ VAT ไม่ตั้ง Actual ให้เอง', () => {
  const plan = planVatIncludedBackfill({ quotes: [quoteOf()], orders: [orderOf({ actualAmount: 0 })] });
  assert.deepEqual(plan.orders[0].patch, { vatAmount: 163.55 });
});

test('ดีล: FC เดินตามใบ = ยอดก่อน VAT ของใบ · FC กรอกมือ / ปักหมุด / ใบอื่น = ไม่แตะ', () => {
  const plan = planVatIncludedBackfill({ quotes: [quoteOf()], deals: [
    { id: 'D1', code: 'DL-0000-0001', projectValue: 2500, forecastSource: 'quotation', forecastQuotationId: 'Q1' },
    { id: 'D2', code: 'DL-0000-0002', projectValue: 30000, forecastSource: 'manual', forecastQuotationId: 'Q1' },
    { id: 'D3', code: 'DL-0000-0003', projectValue: 2500, forecastSource: 'quotation', forecastQuotationId: 'Q1', forecastPinnedAt: '2026-12-01T00:00:00Z' },
    { id: 'D4', code: 'DL-0000-0004', projectValue: 2500, forecastSource: 'quotation', forecastQuotationId: 'Q9' },
  ] });
  assert.deepEqual(plan.deals.map((d) => [d.row.code, d.patch.projectValue]), [['DL-0000-0001', 2336.45]]);
  assert.deepEqual(plan.skipped.map((s) => s.number), ['DL-0000-0003']);
});

/* ชั้นที่ 4 — ใบสั่งขายย้อนหลัง (มติเจ้าของ 03/12/2026 ข้อ 4 · mig 0442) */
const historicalOf = (over = {}) => {
  const order = orderOf({
    id: 'H1', orderNumber: 'SO-0000-0009', origin: 'historical', quotationId: null, status: 'approved',
    metadata: { historicalIntake: { vatRate: 0, discountType: null, discountValue: 0 } }, ...over,
  });
  if (over.approvalFingerprint === 'match') order.approvalFingerprint = salesOrderApprovalFingerprint(order, order.lines);
  return order;
};

test('ใบสั่งขายย้อนหลังที่เลือก "รวม VAT แล้ว": VAT = ปัด2(ยอด × 7 ÷ 107) · Actual = ยอด − VAT · ลายนิ้วมือที่ตรงถูกคิดใหม่', () => {
  const order = historicalOf({ approvalFingerprint: 'match' });
  const plan = planVatIncludedBackfill({ historicalOrders: [order] });
  assert.equal(plan.historicalOrders.length, 1);
  const { patch } = plan.historicalOrders[0];
  assert.equal(patch.vatAmount, 163.55);
  assert.equal(patch.actualAmount, 2336.45);
  assert.equal(patch.approvalFingerprint, salesOrderApprovalFingerprint({ ...order, ...patch }, order.lines));
  assert.deepEqual(plan.orders, [], 'ใบย้อนหลังไม่ปนกับใบสั่งขายของใบเสนอราคา');
});

test('ใบสั่งขายย้อนหลังที่ไม่แตะ: บวก VAT · ไม่มีตัวเลือก · ถอดแล้ว · ยกเลิก · ยอดศูนย์ · ใบ pipeline = เงียบ · Actual ไม่เท่ายอด = รายงาน', () => {
  const plan = planVatIncludedBackfill({ historicalOrders: [
    historicalOf({ id: 'A', metadata: { historicalIntake: { vatRate: 7 } }, vatAmount: 175, totalAmount: 2675 }),
    historicalOf({ id: 'B', metadata: {} }),
    historicalOf({ id: 'C', vatAmount: 163.55, actualAmount: 2336.45 }),
    historicalOf({ id: 'D', status: 'cancelled' }),
    historicalOf({ id: 'E', subtotal: 0, totalAmount: 0, actualAmount: 0 }),
    historicalOf({ id: 'F', origin: 'pipeline' }),
    historicalOf({ id: 'G', orderNumber: 'SO-0000-0010', actualAmount: 1000 }),
  ] });
  assert.deepEqual(plan.historicalOrders, []);
  assert.deepEqual(plan.skipped.map((s) => [s.kind, s.number]), [['historical_sales_order', 'SO-0000-0010']]);
});
