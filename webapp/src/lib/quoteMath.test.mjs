// Tests สูตรเงินใบเสนอราคา FM-SA-01 (เฟส D): ส่วนลดรายบรรทัด + ส่วนลดท้ายใบ + VAT.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import { discountAmountOf, includedVatOf, preVatOfIncluded, quoteLineNet, quoteTotals, vatIncludedOf, vatSummaryRows, vatTotalsRows } from './salesPlanning';
import { quotationWonAmount } from './sales/quotationWonAmount';

test('discountAmountOf: percent/amount + เพดานไม่เกินฐาน', () => {
  assert.equal(discountAmountOf(1000, 'percent', 10), 100);
  assert.equal(discountAmountOf(1000, 'amount', 250), 250);
  assert.equal(discountAmountOf(1000, 'amount', 5000), 1000); // ไม่เกินฐาน
  assert.equal(discountAmountOf(1000, 'percent', 150), 1000); // % เกิน 100 → เต็มฐาน
  assert.equal(discountAmountOf(1000, null, 50), 0);          // ไม่ระบุชนิด = ไม่ลด
});

test('quoteLineNet: qty×ราคา − ส่วนลดบรรทัด', () => {
  const r = quoteLineNet({ qty: 10, unitPrice: 100, discountType: 'percent', discountValue: 5 });
  assert.equal(r.gross, 1000);
  assert.equal(r.discountAmount, 50);
  assert.equal(r.lineTotal, 950);
  assert.equal(quoteLineNet({ qty: 2, unitPrice: 300 }).lineTotal, 600); // ไม่มีส่วนลด
});

test('quoteTotals: ลดรายบรรทัด → ลดท้ายใบ → VAT 7% จากฐานหลังลด', () => {
  const lines = [
    { qty: 10, unitPrice: 100, discountType: 'percent', discountValue: 10 }, // 900
    { qty: 1, unitPrice: 600, discountType: 'amount', discountValue: 100 },  // 500
  ];
  const t = quoteTotals(lines, { discountType: 'amount', discountValue: 400, vatRate: 7 });
  assert.equal(t.subtotal, 1400);
  assert.equal(t.discountAmount, 400);
  assert.equal(t.vatAmount, 70);      // (1400−400)×7%
  assert.equal(t.totalAmount, 1070);
});

test('quoteTotals default: ไม่มีส่วนลดท้ายใบ + vatRate 0 (ราคารวม VAT แล้ว) — ยอดรวมไม่บวกเพิ่ม · VAT ถอดจากยอด (มติ 03/12/2026)', () => {
  const t = quoteTotals([{ qty: 2, unitPrice: 500 }]);
  assert.equal(t.subtotal, 1000);
  assert.equal(t.discountAmount, 0);
  assert.equal(t.vatAmount, 65.42);   // 1,000 × 7 ÷ 107 = 65.420…
  assert.equal(t.totalAmount, 1000);  // เงินที่ลูกค้าจ่ายเท่าเดิม
  assert.deepEqual(Object.keys(t), ['subtotal', 'discountAmount', 'vatAmount', 'totalAmount'], 'สี่คีย์เดิม — ผู้เรียกกระจายลงแถวของฐาน');
});

test('รวม VAT แล้ว: ถอด VAT จากยอดท้ายใบครั้งเดียว (ไม่ใช่ถอดรายบรรทัดแล้วรวม) — ตัวอย่างในมติเจ้าของ', () => {
  const lines = [{ qty: 1, unitPrice: 100 }, { qty: 1, unitPrice: 100 }, { qty: 1, unitPrice: 100 }];
  const t = quoteTotals(lines, { vatRate: 0 });
  assert.deepEqual(t, { subtotal: 300, discountAmount: 0, vatAmount: 19.63, totalAmount: 300 });
  assert.equal(quotationWonAmount(t), 280.37, 'ก่อน VAT = ยอดรวม − VAT (ถอดรายบรรทัดจะได้ 93.46 × 3 = 280.38)');
  assert.equal(preVatOfIncluded(100), 93.46, 'ก่อน VAT รายบรรทัด — โชว์อย่างเดียว');
});

test('รวม VAT แล้ว + ส่วนลดท้ายใบ: ถอด VAT จากยอดหลังหักส่วนลด · ก่อน VAT + VAT = ยอดรวมทุกสตางค์', () => {
  const t = quoteTotals([{ qty: 3, unitPrice: 1290 }], { discountType: 'percent', discountValue: 10, vatRate: 0 });
  assert.equal(t.subtotal, 3870);
  assert.equal(t.discountAmount, 387);
  assert.equal(t.totalAmount, 3483);
  assert.equal(t.vatAmount, 227.86);  // 3,483 × 7 ÷ 107 = 227.858…
  assert.equal(Math.round((quotationWonAmount(t) + t.vatAmount) * 100), Math.round(t.totalAmount * 100));
  for (let cents = 0; cents <= 20000; cents += 1) {
    const gross = cents / 100;
    const vat = includedVatOf(gross);
    assert.equal(Math.round(vat * 100), Math.round((cents * 7) / 107), `${gross}: VAT ปัดสตางค์ปกติ`);
    assert.ok(Math.abs(Math.round(((gross - vat) * 0.07) * 100) - Math.round(vat * 100)) <= 1, `${gross}: ก่อน VAT × 7% ≈ VAT (±1 สตางค์)`);
  }
});

test('รวม VAT แล้ว: splitIncludedVat false = รูปเดิมก่อนมติ (ใบสั่งขายย้อนหลัง — RPC ตรวจยอดแบบบวก VAT)', () => {
  assert.deepEqual(quoteTotals([{ qty: 2, unitPrice: 500 }], { vatRate: 0, splitIncludedVat: false }),
    { subtotal: 1000, discountAmount: 0, vatAmount: 0, totalAmount: 1000 });
  assert.deepEqual(quoteTotals([{ qty: 2, unitPrice: 500 }], { vatRate: 7, splitIncludedVat: false }),
    quoteTotals([{ qty: 2, unitPrice: 500 }], { vatRate: 7 }), 'ไม่กระทบใบบวก VAT');
});

test('vatIncludedOf: รู้ตัวเลือก = ตัดสินจาก vatRate · ไม่รู้ (หัว SO) = ตัดสินจากรูปยอด · VAT 0 ที่ยอด > 0 = ใบที่ไม่ได้ถอด', () => {
  const inc = { subtotal: 300, discountAmount: 0, vatAmount: 19.63, totalAmount: 300 };
  const add = { subtotal: 300, discountAmount: 0, vatAmount: 21, totalAmount: 321 };
  assert.equal(vatIncludedOf({ ...inc, vatRate: 0 }), true);
  assert.equal(vatIncludedOf({ ...add, vatRate: 7 }), false);
  assert.equal(vatIncludedOf(inc), true, 'หัวใบสั่งขาย (ไม่มี vatRate)');
  assert.equal(vatIncludedOf(add), false);
  assert.equal(vatIncludedOf({ subtotal: 2500, discountAmount: 0, vatAmount: 0, totalAmount: 2500, vatRate: 0 }), false, 'ใบที่ยังไม่ได้ถอด — ห้ามบอกว่าก่อน VAT = ยอดเต็ม');
  assert.equal(vatIncludedOf({ subtotal: 0, discountAmount: 0, vatAmount: 0, totalAmount: 0, vatRate: 0 }), false, 'ใบยอดศูนย์ — ไม่มีอะไรให้แตก ใบพิมพ์ทรงเดิม');
  assert.equal(vatIncludedOf({ subtotal: 2500, discountAmount: 0, vatAmount: 0, totalAmount: 2500 }), false);
  assert.equal(vatIncludedOf({ subtotal: 400, discountAmount: 100, vatAmount: 19.63, totalAmount: 300 }), true, 'มีส่วนลดท้ายใบ');
});

test('vatTotalsRows / vatSummaryRows: ใบบวก VAT = แถวเดิมก่อนยอดรวม · ใบรวม VAT แล้ว = มูลค่าก่อน VAT + VAT 7% (รวมในราคาแล้ว) ใต้ยอดรวม', () => {
  const fmt = (n) => n.toFixed(2);
  const added = { subtotal: 300, discountAmount: 0, vatAmount: 21, totalAmount: 321 };
  assert.deepEqual(vatTotalsRows(added, fmt), { beforeTotal: [{ id: 'vat', label: 'VAT', value: '21.00' }], afterTotal: [] });
  assert.deepEqual(vatSummaryRows(added, fmt, { vatLabel: 'VAT 7%' }), [{ id: 'vat', label: 'VAT 7%', value: '21.00' }]);
  const included = { subtotal: 300, discountAmount: 0, vatAmount: 19.63, totalAmount: 300 };
  const split = [
    { id: 'preVat', label: 'มูลค่าก่อน VAT', value: '280.37' },
    { id: 'vat', label: 'VAT 7% (รวมในราคาแล้ว)', value: '19.63' },
  ];
  assert.deepEqual(vatTotalsRows(included, fmt), { beforeTotal: [], afterTotal: split });
  assert.deepEqual(vatSummaryRows(included, fmt), split);
  // ใบรวม VAT ที่ยังไม่ได้ถอด (VAT 0 · ใบย้อนหลัง/ก่อนไล่แก้) ไม่แตกยอดหลอก ๆ: รู้ตัวเลือก = ไม่มีแถว (จอ QT เดิม) · หัวใบสั่งขาย = แถว VAT 0.00 เดิม
  assert.deepEqual(vatSummaryRows({ vatRate: 0, subtotal: 300, discountAmount: 0, vatAmount: 0, totalAmount: 300 }, fmt), []);
  assert.deepEqual(vatSummaryRows({ subtotal: 300, discountAmount: 0, vatAmount: 0, totalAmount: 300 }, fmt),
    [{ id: 'vat', label: 'VAT', value: '0.00' }]);
});

test('quoteTotals: ยอดปัดสตางค์เสมอ (กันทศนิยมลอย 99.999 ลง DB/เอกสาร/ยอด Won)', () => {
  // 3 × 33.333 = 99.999 → ต้องเป็น 100.00 ทุกยอด
  const t = quoteTotals([{ qty: 3, unitPrice: 33.333 }], { vatRate: 0 });
  assert.equal(t.subtotal, 100);
  assert.equal(t.totalAmount, 100);
  // ยอดที่ปัดแล้วต้องไม่มีเศษเกิน 2 ตำแหน่ง
  const t2 = quoteTotals([{ qty: 7, unitPrice: 14.29 }], { vatRate: 7 });
  assert.equal(Math.round(t2.totalAmount * 100) / 100, t2.totalAmount);
  assert.equal(Math.round(t2.vatAmount * 100) / 100, t2.vatAmount);
});
