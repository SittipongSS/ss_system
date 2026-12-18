// ── งานด่วนของ PDR — ระบบคำนวณเอง (ฟอร์มใหม่ · มติเจ้าของ 17/12/2026) ─────────────
//
// ⭐ ที่มา: ชีตเสนอ FM-RD-01 ข้อ #14 "งานด่วน (ระบบคำนวณ)" — เดิม AE ติ๊กด่วนแล้วต้องพิมพ์เหตุผล
//    (mig 0222) · มติ 17/12: ตัดช่องเหตุผล **ด่วน = วันที่คาดหวังส่งตัวอย่างเร็วกว่าวันมาตรฐานของประเภทงาน**
//    ระบบขึ้นป้าย ด่วน / ไม่ด่วน เอง ฝ่ายขายไม่ต้องกรอก
// ⚠️ **วันมาตรฐานเป็นตัวเลขชั่วคราว** — ตัวเลขเดียวกับต้นแบบที่ส่งให้ R&D ดู (21/14/14/30/14) รอ R&D ให้
//    ตัวเลขจริง (คำถามข้อ 1 ของชีต) · จอเขียนกำกับว่า "ชั่วคราว" ทุกที่ที่โชว์ · แก้ตัวเลขที่ตารางนี้ที่เดียว
// ⚠️ **ที่เดียวที่ตัดสิน** — ฟอร์ม (ป้ายบนจอ) และ API (POST สร้าง · PATCH แก้หัวใบ) เรียกตัวนี้ ⇒ ธง `urgent`
//    ของใบ PDR ไม่ได้มาจากสวิตช์ที่คนกดอีก (คิว/แดชบอร์ดที่อ่าน `urgent` ใช้ต่อได้เหมือนเดิม)
// ⚠️ นับ **วันปฏิทิน** จากวันนี้ (วันไทย) ถึงวันที่คาดหวังส่งตัวอย่าง — วันที่ผ่านไปแล้วก็ด่วน (ติดลบ)
import { businessDate } from '@/lib/businessDate';
import { pdrJobTypeLabel } from '@/lib/requests/pdrFields';

export const PDR_STANDARD_DAYS = Object.freeze({
  briefs: Object.freeze({ new_product: 21, modification: 14 }),
  registry: Object.freeze({ standard: 14, new_product: 30, modification: 14 }),
});
// ⭐ ธงกำกับบนจอ — ถอดเมื่อ R&D ยืนยันตัวเลขแล้ว (ป้ายจะเลิกเขียน "ชั่วคราว" เอง)
export const PDR_STANDARD_DAYS_PROVISIONAL = true;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400000);

/**
 * ด่วนไหม — คืน `{ state, days, standardDays, jobLabel, text, reason }`
 *   state: 'urgent' | 'normal' | 'unknown' (ยังไม่เลือกประเภทงาน / ยังไม่ระบุวัน)
 *   text:  ข้อความสั้นใต้ป้ายบนจอ · reason: ข้อความที่เก็บลง `urgentReason` เมื่อด่วน
 * @param scentSource 'briefs' (PDR กลิ่น) | 'registry' (PDR สูตร) · @param jobType ค่า `pdrRequestType`
 * @param dueDate YYYY-MM-DD (`requestedDueDate`) · @param today YYYY-MM-DD (ไม่ส่ง = วันไทยวันนี้)
 */
export function pdrUrgency({ scentSource = 'briefs', jobType = '', dueDate = '', today = null } = {}) {
  const table = PDR_STANDARD_DAYS[scentSource] || PDR_STANDARD_DAYS.briefs;
  const standardDays = table[jobType] ?? null;
  const jobLabel = pdrJobTypeLabel(jobType, scentSource);
  const due = String(dueDate || '').trim();
  const provisional = PDR_STANDARD_DAYS_PROVISIONAL ? ' (ตัวเลขชั่วคราว รอ R&D ยืนยัน)' : '';
  if (!standardDays) {
    return {
      state: 'unknown', days: null, standardDays: null, jobLabel, reason: null,
      text: jobType ? `ประเภทงาน "${jobLabel}" ยังไม่มีวันมาตรฐาน — ระบบยังตัดสินด่วนไม่ได้` : 'เลือกประเภทงานก่อน ระบบจะบอกว่าด่วนไหม',
    };
  }
  if (!ISO_DATE.test(due)) {
    return {
      state: 'unknown', days: null, standardDays, jobLabel, reason: null,
      text: `ใส่วันที่ต้องการรับงาน (วันส่งตัวอย่าง) ก่อน · มาตรฐาน ${jobLabel} ${standardDays} วัน${provisional}`,
    };
  }
  const base = ISO_DATE.test(String(today || '')) ? today : businessDate();
  const days = dayNumber(due) - dayNumber(base);
  const urgent = days < standardDays;
  const lead = days < 0 ? `เลยวันที่ต้องการมา ${-days} วัน` : `ขอภายใน ${days} วัน`;
  return {
    state: urgent ? 'urgent' : 'normal',
    days, standardDays, jobLabel,
    text: `${lead} · มาตรฐาน ${jobLabel} ${standardDays} วัน${provisional}`,
    reason: urgent ? `ระบบคำนวณ: ${lead} เร็วกว่ามาตรฐาน ${jobLabel} ${standardDays} วัน` : null,
  };
}

/** ค่าที่เขียนลงหัวใบ — `{ urgent, urgentReason }` · ยังตัดสินไม่ได้ = ไม่ด่วน (ไม่มีใครกดธงแทนระบบได้) */
export function pdrUrgencyColumns(input = {}) {
  const u = pdrUrgency(input);
  return { urgent: u.state === 'urgent', urgentReason: u.state === 'urgent' ? u.reason.slice(0, 500) : null };
}
