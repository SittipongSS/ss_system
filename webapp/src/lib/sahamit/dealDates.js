// ── วันเริ่ม / วันสิ้นสุด ของดีลที่สร้างจาก FC สหมิตร ─────────────────────────
//
// มติผู้ใช้ 2026-10-15: "FC มีเดือนส่ง ถ้าดึงมาเป็นดีล จะกลายเป็นวันสิ้นสุด และวันเริ่ม
// คือวันที่คาดได้ PO"
//   startDate = วันที่คาดได้ PO   = สิ้นเดือนของ "เดือนคาดได้รับ PO" (วันเดียวกับ expectedCloseDate)
//   endDate   = เดือนส่งของใน FC = สิ้นเดือนของ `demandMonth`
//
// 🐞 เดิมดีลจาก FC ไม่มีสองช่องนี้เลย (insert ตรงด้วย service-role ข้ามด่าน
//    `dealRequiredFields`) ⇒ เปิดฟอร์มแก้ดีลแล้วบันทึกไม่ได้ ("กรุณากรอก วันที่เริ่ม ·
//    วันที่สิ้นสุด") และรายงานวางแผนผลิตต้องถอยไปอ่าน `metadata.demandMonth` แทน
// ⚠️ รายงานอ่านแค่ "เดือน" ของ endDate ⇒ ใช้สิ้นเดือนส่งของ = เดือนเดิมกับ demandMonth ยอดไม่ย้ายเดือน
// ⚠️ ไฟล์นี้เป็นสูตรล้วน (จอ import ได้) — ห้ามแตะฐานหรือ session

const MONTH = /^\d{4}-\d{2}$/;

/** สิ้นเดือนของ "YYYY-MM" (หรือวันที่เต็มที่ขึ้นต้นด้วยเดือนนั้น) — ไม่ใช่เดือนที่อ่านได้ = null */
export function lastDayOfMonth(month) {
  const key = String(month || '').slice(0, 7);
  if (!MONTH.test(key)) return null;
  const [year, mm] = key.split('-').map(Number);
  return new Date(Date.UTC(year, mm, 0)).toISOString().slice(0, 10);
}

/** วันของดีลจากเดือนคาดได้ PO + เดือนส่งของ — ขาดเดือนไหนก็คืน null ช่องนั้น */
export function fcDealDates({ poMonth, demandMonth }) {
  return { startDate: lastDayOfMonth(poMonth), endDate: lastDayOfMonth(demandMonth) };
}

/** เดือนส่งของมาก่อนเดือนคาดได้ PO = วันเริ่มเลยวันสิ้นสุด ⇒ ห้ามสร้าง (เดือนเท่ากันได้) */
export function deliveryBeforePo({ poMonth, demandMonth }) {
  const po = String(poMonth || '').slice(0, 7);
  const demand = String(demandMonth || '').slice(0, 7);
  return MONTH.test(po) && MONTH.test(demand) && demand < po;
}

/* ── เดือนปิดยอดของดีลจาก FC (มติเจ้าของ 03/12/2026) ─────────────────────────
   "เดือนของ FC คือเดือนที่ต้องรับของ ซึ่งเดือนที่ปิดยอดต้องลบ 2 เดือน" +
   "ปิดเดือน 11 มันไม่ได้แล้ว … มันต้องเดือนนี้"
   ⇒ เดือนปิด = เดือนรับของ − 2 · ถ้าเดือนนั้นผ่านไปแล้ว = เดือนนี้ (ตามปฏิทินไทย)
   ⭐ คิด **รายบรรทัด** — FC รอบเดียวมีหลายเดือนรับของ จึงได้หลายเดือนปิดในการกดครั้งเดียว
      (เดิมโมดัลให้เลือก "เดือนคาดได้รับ PO" เดือนเดียวทั้งชุด แล้วทุกดีลปิดเดือนเดียวกัน)
   ⚠️ เดือนปิดใช้เป็นทั้ง `forecastMonth` · `expectedCloseDate` · `startDate` (มติ 2026-10-15 ข้างบน:
      วันเริ่ม = วันคาดได้ PO) ⇒ เดือนรับของที่ผ่านไปแล้วได้เดือนปิด = เดือนนี้ ซึ่งมาหลังเดือนรับของ
      ⇒ `deliveryBeforePo` ตีกลับเอง ไม่ต้องมีด่านที่สอง */
export const FC_CLOSE_LEAD_MONTHS = 2;

function shiftMonth(month, delta) {
  const [year, mm] = month.split('-').map(Number);
  const index = year * 12 + (mm - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** เดือนปิดยอดของบรรทัด FC — `currentMonth` = เดือนปัจจุบันตามปฏิทินไทย ("YYYY-MM") · อ่านเดือนรับของไม่ออก = null */
export function fcCloseMonth({ demandMonth, currentMonth }) {
  const demand = String(demandMonth || '').slice(0, 7);
  if (!MONTH.test(demand)) return null;
  const target = shiftMonth(demand, -FC_CLOSE_LEAD_MONTHS);
  const current = String(currentMonth || '').slice(0, 7);
  return MONTH.test(current) && target < current ? current : target;
}
