/* แผนไล่แก้ย้อนหลัง: ใบ "รวม VAT แล้ว" ที่เก็บ VAT 0 (มติเจ้าของ 03/12/2026 "แก้ย้อนหลังด้วย" · docs/vat-included-split.md)
 *
 * ก่อนมตินี้ ใบเสนอราคาตัวเลือก "รวม VAT แล้ว" (vatRate 0) เก็บ vatAmount = 0 ⇒ ทุกจุดที่คิด "ก่อน VAT = ยอดรวม − VAT"
 * (FC · ยอด Won · Actual ของใบสั่งขาย) นับยอดรวม VAT เป็นยอดก่อน VAT เกินจริง 7% · ไฟล์นี้ตัดสินว่าแถวไหนต้องแก้และแก้เป็นอะไร
 *
 * ⭐ ตัวตัดสินอยู่ที่นี่ ไม่ใช่ในสคริปต์ — สคริปต์เขียนลงฐานจริง (dev = production) ⇒ ส่วนที่ตัดสินใจต้องมีเทสต์ครอบโดยไม่ต่อฐาน
 *    (`scripts/backfill-vat-included-split.mjs` เหลือหน้าที่ อ่าน → โชว์ → เขียน)
 * ⭐ สามชั้นตามลำดับที่ต้องเขียน:
 *   1. ใบเสนอราคา: vatAmount = ปัด2(ยอดรวม × 7 ÷ 107) — สูตรเดียวกับ quoteTotals (`includedVatOf`)
 *   2. ใบสั่งขายของใบนั้น: vatAmount เดียวกัน + actualAmount = ยอดรวม − VAT (เฉพาะใบที่ Actual ยังเท่ายอดรวมพอดี ·
 *      ทริกเกอร์ sales_orders_sync_actual_trg คิด wonValue ของดีลใหม่ให้เองเมื่อ actualAmount เปลี่ยน)
 *   3. ดีลที่ FC เดินตามใบนั้น (forecastSource 'quotation'): projectValue = ยอดก่อน VAT ของใบ (`quotationWonAmount`)
 * ⭐ ใบที่อนุมัติแล้ว: ลายนิ้วมือการอนุมัติเก็บ vatAmount ไว้ ⇒ คิดใหม่ **เฉพาะเมื่อค่าที่เก็บตรงกับเนื้อหาเดิม**
 *    (ไม่งั้นใบที่อนุมัติแล้วทุกใบกลายเป็น "ถูกแก้หลังอนุมัติ" · ใบที่ไม่ตรงอยู่แล้ว = ไม่แตะ แล้วรายงาน)
 * ⛔ ไม่แตะ: ใบสั่งขายย้อนหลัง (ยังไม่ถอด VAT — งานถัดไป) · Actual รายงวด / Actual ที่ไม่เท่ายอดรวม · ดีลที่ FC กรอกมือหรือปักหมุด
 */
import { includedVatOf, QUOTE_VAT_INCLUDED } from '../salesPlanning.js';
import { quotationWonAmount } from './quotationWonAmount.js';
import { quotationApprovalFingerprint } from './quotationApprovalFingerprint.js';
import { salesOrderApprovalFingerprint } from './salesOrderApprovalFingerprint.js';
import { isHistoricalOrder } from './historicalOrders.js';

const satang = (n) => Math.round((Number(n) || 0) * 100);
const baht = (s) => s / 100;

/* ลายนิ้วมือใหม่ของใบที่อนุมัติแล้ว — null = ไม่ต้องเขียน (ไม่มีลายนิ้วมือ) · false = ค่าที่เก็บไม่ตรงเนื้อหาเดิมอยู่แล้ว (ห้ามแตะ) */
function nextFingerprint(doc, patch, fingerprintOf) {
  if (!doc.approvalFingerprint) return null;
  if (fingerprintOf(doc, doc.lines || []) !== doc.approvalFingerprint) return false;
  return fingerprintOf({ ...doc, ...patch }, doc.lines || []);
}

/**
 * @param quotes `[{ id, quoteNumber, origin, vatRate, subtotal, discountAmount, vatAmount, totalAmount, approvalFingerprint, lines, …ช่องของลายนิ้วมือ }]`
 * @param orders `[{ id, orderNumber, origin, quotationId, subtotal, discountAmount, vatAmount, totalAmount, actualAmount, actualMode, approvalFingerprint, lines, … }]`
 * @param deals `[{ id, code, projectValue, forecastSource, forecastQuotationId, forecastPinnedAt }]`
 * @returns `{ quotes, orders, deals, skipped }` — แต่ละแถว `{ row, before, patch }` · skipped `{ kind, number, reason }`
 */
export function planVatIncludedBackfill({ quotes = [], orders = [], deals = [] } = {}) {
  const out = { quotes: [], orders: [], deals: [], skipped: [] };
  const fixedQuotes = new Map();

  for (const quote of quotes) {
    if (Number(quote.vatRate) !== QUOTE_VAT_INCLUDED || isHistoricalOrder(quote)) continue;
    if (satang(quote.vatAmount) !== 0) continue;                       // ถอดแล้ว (หรือมีคนแก้มือ) — ไม่แตะ
    const vatAmount = includedVatOf(quote.totalAmount);
    if (satang(vatAmount) === 0) continue;                             // ยอดศูนย์ — ไม่มีอะไรให้ถอด
    const patch = { vatAmount };
    const fingerprint = nextFingerprint(quote, patch, quotationApprovalFingerprint);
    if (fingerprint === false) {
      out.skipped.push({ kind: 'quotation', number: quote.quoteNumber, reason: 'ลายนิ้วมือการอนุมัติไม่ตรงเนื้อหาเดิมอยู่แล้ว — ไม่แตะ' });
      continue;
    }
    if (fingerprint) patch.approvalFingerprint = fingerprint;
    out.quotes.push({ row: quote, before: { vatAmount: quote.vatAmount, approvalFingerprint: quote.approvalFingerprint ?? null }, patch });
    fixedQuotes.set(String(quote.id), { ...quote, ...patch });
  }

  for (const order of orders) {
    if (!fixedQuotes.has(String(order.quotationId)) || isHistoricalOrder(order)) continue;
    if (satang(order.vatAmount) !== 0) continue;
    const total = satang(order.totalAmount);
    // ยอดของใบสั่งขายคัดจากใบเสนอราคา: รวม VAT แล้ว = ยอดรวม − ส่วนลด = ยอดทั้งสิ้น (VAT ไม่ได้บวกเพิ่ม)
    if (total === 0 || Math.abs(satang(order.subtotal) - satang(order.discountAmount) - total) > 1) {
      out.skipped.push({ kind: 'sales_order', number: order.orderNumber, reason: 'ยอดไม่ใช่รูป "รวม VAT แล้ว" — ไม่แตะ' });
      continue;
    }
    const vatAmount = includedVatOf(order.totalAmount);
    const patch = { vatAmount };
    const actualMode = order.actualMode || 'order';
    if (order.actualAmount !== null && order.actualAmount !== undefined && satang(order.actualAmount) !== 0) {
      if (actualMode !== 'order' || satang(order.actualAmount) !== total) {
        out.skipped.push({ kind: 'sales_order', number: order.orderNumber, reason: `Actual (${actualMode}) ไม่เท่ายอดรวมพอดี — ต้องดูเอง` });
        continue;
      }
      patch.actualAmount = baht(total - satang(vatAmount));
    }
    const fingerprint = nextFingerprint(order, patch, salesOrderApprovalFingerprint);
    if (fingerprint === false) {
      out.skipped.push({ kind: 'sales_order', number: order.orderNumber, reason: 'ลายนิ้วมือการอนุมัติไม่ตรงเนื้อหาเดิมอยู่แล้ว — ไม่แตะ' });
      continue;
    }
    if (fingerprint) patch.approvalFingerprint = fingerprint;
    out.orders.push({
      row: order,
      before: { vatAmount: order.vatAmount, actualAmount: order.actualAmount ?? null, approvalFingerprint: order.approvalFingerprint ?? null },
      patch,
    });
  }

  for (const deal of deals) {
    const quote = fixedQuotes.get(String(deal.forecastQuotationId));
    if (!quote) continue;
    if (deal.forecastSource !== 'quotation') continue;                // FC กรอกมือ = ตัวเลขของคน ไม่ใช่ของใบ
    if (deal.forecastPinnedAt) {
      out.skipped.push({ kind: 'deal', number: deal.code, reason: 'FC ปักหมุดไว้ — ไม่แตะ' });
      continue;
    }
    const next = quotationWonAmount(quote);
    if (satang(next) === satang(deal.projectValue)) continue;
    out.deals.push({ row: deal, quote, before: { projectValue: deal.projectValue }, patch: { projectValue: next } });
  }
  return out;
}
