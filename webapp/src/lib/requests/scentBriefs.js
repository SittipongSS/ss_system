// ── บรีฟรายกลิ่น — ด่านล้วน ไม่แตะ DB (mig 0213) ─────────────────────────
//
// ⭐ **ชั้นกลางของคำร้องพัฒนากลิ่น** (มติผู้ใช้ 2026-08-06):
//     ใบสั่งขาย 1 → PDR 1 → **กลิ่น N** → direction M
//   · กลิ่น    = *สิ่งที่ขอ*   — AE กรอกบรีฟตอนเปิด
//   · direction = *สิ่งที่ได้จริง* — RD สร้างตอนส่ง แล้วชี้กลับมาที่บรีฟก้อนนี้
//
// ⚠️ **บรีฟไม่ใช่แถวงาน** จึงอยู่คนละตารางกับ `dept_request_items` — แถวที่ไม่มีวันที่
// ก้าวไหนเลยจะตกที่ `awaiting_ack` ตลอดกาลและไม่มีวันเข้า `SETTLED` ⇒ `requestProgress()`
// ไม่มีวันครบ ⇒ **ปิดใบไม่ได้เลยสักใบ** · ไล่ `rowStage.js` แล้วยืนยันก่อนแยกตาราง
//
// ⚠️ ความยาวทุกช่องต้องไม่หลวมกว่า CHECK ของ 0213 — หลวมกว่าเมื่อไรก็ได้ error ดิบ
// จาก Postgres ที่ผู้ใช้อ่านไม่รู้เรื่อง แทนข้อความไทยที่บอกว่าต้องแก้ตรงไหน
import {
  SCENT_PERFORMANCE_VALUES,
} from '@/lib/requests/kinds/rd/scentBriefTypes';

// เพดานเดียวกับบรรทัดคำร้อง — ใบที่ขอเป็นร้อยกลิ่นคือข้อมูลผิด ไม่ใช่งานจริง
export const MAX_SCENT_BRIEFS = 40;

// ทดสอบ / วิจัยของบรีฟ (ฟอร์มใหม่ · mig 0444) — ชุดเดียวกับ `PDR_RESEARCH_MODES` ใน pdrFields.js
// ⚠️ ประกาศ key ซ้ำที่นี่เพราะ pdrFields import ไฟล์นี้ทางอ้อมไม่ได้ (ด่านล้วนต้องไม่ลาก registry ทั้งก้อน) — เทสต์คุมให้ตรงกัน
export const RESEARCH_MODE_VALUES = Object.freeze(['none', 'internal', 'external']);

// ความยาวตาม CHECK ของ 0213 — หรือ **แคบกว่า** ได้ ห้ามหลวมกว่า
// ⭐ researchTopic / scentotypeNote 500 → 200 (มติผู้ใช้ 2026-09-11) — สองช่องนี้เป็น
//    ช่องบรรทัดเดียว เพดาน 500 ทำให้พิมพ์ยาวจนล้นกล่องบนกระดาษ · วัด prod ก่อนแคบลง:
//    ยาวสุด 3 และ 120 ตัวอักษร (31 บรีฟ) ⇒ ไม่มีบรีฟเก่าที่แก้ไม่ได้เพราะเพดานใหม่
export const BRIEF_LIMITS = {
  label: 200, brief: 4000, researchTopic: 200,
  inspiration: 2000, likedNotes: 2000, dislikedNotes: 2000,
};
const LIMITS = BRIEF_LIMITS;

const TEXT_FIELDS = ['brief', 'researchTopic', 'inspiration', 'likedNotes', 'dislikedNotes'];

/* ชื่อที่ระบบเติมให้เองเมื่อผู้ใช้ยังไม่ตั้ง — ใช้ **ที่เดียว** ทั้งตอนเติมและตอนตรวจ
   ⚠️ ประกาศคู่กันตรงนี้เท่านั้น · เขียนรูปแบบซ้ำอีกที่เมื่อไร ด่านตอนกดส่งจะเพี้ยน
   จากค่าที่เติมจริงโดยไม่มีอะไรฟ้อง */
export const defaultBriefLabel = (index) => `กลิ่นที่ ${index + 1}`;
const DEFAULT_LABEL_RE = /^กลิ่นที่ \d+$/;

/**
 * ก้อนนี้มีอะไรที่คนพิมพ์ไว้แล้วไหม — ใช้ตอนสลับโหมดบรีฟ (รวม ↔ รายกลิ่น)
 *
 * ⭐ **`label` นับด้วย** — "แนวสดชื่น" ที่ AE ตั้งชื่อไว้คือของที่พิมพ์เอง เท่ากับบรีฟ
 * ⚠️ ต้องครอบทุกช่องที่กรอกได้จริง รวม array (Performance) — ตกช่องไหนไป ช่องนั้น
 * จะถูกทิ้งเงียบตอนรวบบรีฟ
 */
export function briefHasContent(brief = {}) {
  if (!brief) return false;
  if (String(brief.label ?? '').trim()) return true;
  for (const key of TEXT_FIELDS) {
    if (String(brief[key] ?? '').trim()) return true;
  }
  if (String(brief.researchMode ?? '').trim()) return true;
  return (brief.performance || []).length > 0;
}

/**
 * สลับโหมดบรีฟ — คืนชุดก้อนใหม่ **โดยไม่ทิ้งสิ่งที่พิมพ์ไปแล้วโดยไม่ตั้งใจ**
 *
 * 🐞 ของเดิม: ปุ่มสลับเรียก `Array.from({length:n}, () => ({label:''}))` ⇒ **ล้างทุกก้อน
 * ทุกครั้ง** แม้แต่ตอนแยก 1 → 3 ซึ่งไม่มีเหตุผลให้ทิ้งอะไรเลย · ป้ายบนปุ่มเขียนเตือนว่า
 * "สลับแล้วบรีฟที่กรอกไว้จะถูกล้าง" ซึ่งบอกความจริง แต่ความจริงนั้นคือพฤติกรรมที่ผิด
 *
 * `merge: true`  → เหลือก้อนเดียว (ก้อนแรก) · ก้อน 2..N ที่มีเนื้อจะหาย ⇒ ผู้เรียก
 *                  ต้องถามก่อน (ดู `briefsDroppedByMerge`)
 * `merge: false` → คงก้อนแรกไว้ แล้วเติมก้อนว่างให้ครบ `scentCount`
 */
export function switchBriefMode(briefs = [], { merge, scentCount = 1 } = {}) {
  const list = Array.isArray(briefs) ? briefs : [];
  const first = list[0] || { label: '' };
  if (merge) return [first];
  const target = Math.max(1, Number(scentCount) || 1);
  const next = list.slice(0, target);
  while (next.length < target) next.push({ label: '' });
  return next;
}

/** กี่ก้อนที่จะหายจริง ๆ ถ้ารวบตอนนี้ — 0 = รวบได้เลย ไม่ต้องถาม */
export function briefsDroppedByMerge(briefs = []) {
  return (Array.isArray(briefs) ? briefs : []).slice(1).filter(briefHasContent).length;
}

function normalizeChoices(raw, allowed, at, what) {
  if (raw == null) return { value: [], error: null };
  if (!Array.isArray(raw)) return { value: null, error: `${at}: ${what} ต้องเป็นรายการ` };
  const out = [];
  for (const item of raw) {
    const value = String(item ?? '').trim();
    if (!value) continue;
    if (!allowed.includes(value)) return { value: null, error: `${at}: ${what} "${value}" ไม่รู้จัก` };
    // เลือกซ้ำตัวเดิม = กดสองครั้ง ไม่ใช่ข้อมูลผิด — เก็บครั้งเดียวเงียบ ๆ
    if (!out.includes(value)) out.push(value);
  }
  return { value: out, error: null };
}

/**
 * ตรวจและแปลงบรีฟรายกลิ่นที่ client ส่งมา — คืน { briefs, error }
 *
 * `scentCount` = จำนวนกลิ่นที่ใบสั่งขายบอก (qty ของบรรทัดออกแบบกลิ่น)
 *
 * ⭐ **เป็นเพดาน ไม่ใช่จำนวนที่ต้องเท่ากัน** — จำนวนกลิ่นที่ขายกับจำนวน*ทิศทาง*ที่ลูกค้า
 * สั่งเป็นคนละเรื่อง · ลูกค้าซื้อ 3 กลิ่นแต่บอกมาแนวเดียว ("ทำแนวสดชื่นมา 3 ทาง") เป็น
 * เรื่องปกติ ⇒ บรีฟก้อนเดียวแล้ว RD ส่ง 3 direction จากก้อนนั้น ซึ่งระบบรองรับอยู่แล้ว
 * (1 บรีฟ : หลาย direction · มติผู้ใช้)
 *
 * ⚠️ แต่**เกินไม่ได้** — เขียนบรีฟ 5 ทางบนใบที่ขาย 3 กลิ่นแปลว่าอย่างน้อยสองทางจะไม่มี
 * ใครทำ และไม่มีอะไรบอกว่าทางไหนถูกตัด
 */
export function normalizeScentBriefs(input, { scentCount = null } = {}) {
  const rows = Array.isArray(input) ? input : [];
  if (!rows.length) return { briefs: [], error: 'ต้องมีบรีฟกลิ่นอย่างน้อย 1 ก้อน' };
  if (rows.length > MAX_SCENT_BRIEFS) {
    return { briefs: [], error: `บรีฟกลิ่นมากเกินไป (สูงสุด ${MAX_SCENT_BRIEFS} ก้อน)` };
  }
  if (scentCount != null && rows.length > scentCount) {
    return {
      briefs: [],
      error: `ใบสั่งขายระบุ ${scentCount} กลิ่น เขียนบรีฟได้ไม่เกิน ${scentCount} ก้อน `
        + `(ส่งมา ${rows.length})`,
    };
  }

  const briefs = [];
  const seen = new Set();
  for (let i = 0; i < rows.length; i += 1) {
    const raw = rows[i] || {};
    const at = `กลิ่นที่ ${i + 1}`;

    // ⭐ **ชื่อเรียกว่างได้ — เติม "กลิ่นที่ N" ให้แทนการตีกลับ** (ผู้ใช้เจอเอง 2026-08-09)
    // ฟอร์มปั๊มบล็อกบรีฟตามจำนวนกลิ่นที่ขาย โดยชื่อยังว่าง และเขียนไว้ตรง ๆ ว่า
    // "กรอกทีละก้อนได้ ไม่ต้องครบถึงจะบันทึก" ⇒ บังคับชื่อทุกก้อนแปลว่าใบที่ขาย 25 กลิ่น
    // ต้องตั้งชื่อครบ 25 ก่อนถึงจะกดบันทึกร่างได้ ซึ่งขัดกับสิ่งที่ฟอร์มสัญญาไว้
    // ⚠️ ค่าเริ่มต้นยังไม่ซ้ำกันเอง (เลขต่างกัน) ⇒ ด่านชื่อซ้ำข้างล่างยังทำงานเหมือนเดิม
    // ⚠️ เกจของฟอร์มยังนับ "ก้อนที่ตั้งชื่อแล้ว" เป็นความคืบหน้า — ค่าเริ่มต้นนี้เป็น
    // ป้ายให้อ่านออกบนกระดาษ ไม่ใช่การประกาศว่ากรอกแล้ว
    const label = String(raw.label ?? '').trim() || defaultBriefLabel(i);
    if (label.length > LIMITS.label) {
      return { briefs: [], error: `${at}: ชื่อเรียกยาวเกิน ${LIMITS.label} ตัวอักษร` };
    }
    // ⚠️ ชื่อซ้ำ = คนอ่านแยกไม่ออกว่า direction ตัวไหนตอบก้อนไหน ซึ่งเป็นทั้งหมด
    // ที่ชั้นนี้มีไว้เพื่อ
    const key = label.toLowerCase();
    if (seen.has(key)) return { briefs: [], error: `${at}: ชื่อเรียกซ้ำกับก้อนก่อนหน้า` };
    seen.add(key);

    const brief = { id: raw.id || null, sortOrder: i + 1, label };
    for (const field of TEXT_FIELDS) {
      const value = String(raw[field] ?? '').trim();
      if (value.length > LIMITS[field]) {
        return { briefs: [], error: `${at}: ช่องข้อความยาวเกิน ${LIMITS[field]} ตัวอักษร` };
      }
      brief[field] = value || null;
    }

    // ⛔ 2.1.5 Scentotype ถอดแล้ว (มติผู้ใช้ 2026-10-19) — `scentotypes`/`scentotypeNotes` ที่ส่งมา
    //    ถูกทิ้งที่นี่ และ API ไม่เขียนสองคอลัมน์นั้นอีก ⇒ ค่าเก่าในฐานไม่ถูกทับ (ดู scentBriefTypes.js)
    const perf = normalizeChoices(raw.performance, SCENT_PERFORMANCE_VALUES, at, 'Performance');
    if (perf.error) return { briefs: [], error: perf.error };
    brief.performance = perf.value;

    /* ⭐ ฟอร์มใหม่ (mig 0444 · ชีตเสนอ #35) — ทดสอบ / วิจัย: เลือก + รายละเอียด (`researchTopic` เดิม)
       ⚠️ ว่าง = บรีฟเดิมที่ยังไม่เคยตอบข้อนี้ → รายละเอียดเดิมอยู่ครบ · "ไม่ต้องทดสอบ" = ล้างรายละเอียด */
    const researchMode = String(raw.researchMode ?? '').trim();
    if (researchMode && !RESEARCH_MODE_VALUES.includes(researchMode)) {
      return { briefs: [], error: `${at}: ตัวเลือกทดสอบ / วิจัยไม่ถูกต้อง` };
    }
    brief.researchMode = researchMode || null;
    if (researchMode === 'none') brief.researchTopic = null;

    /* ⭐ กลิ่นตั้งต้นที่บรีฟนี้ขอให้แก้ (ม-164 PR-4 · mig 0436) — id ล้วน · เป็นของลูกค้าเดียวกันไหม route ตรวจกับฐาน
       (`briefSourceScentError`) · บังคับเมื่อใบขายแก้ไขกลิ่นล้วนตอนส่ง (`briefSourceMissingError`) */
    const sourceScentId = String(raw.sourceScentId ?? '').trim();
    if (sourceScentId.length > 80) return { briefs: [], error: `${at}: รหัสกลิ่นตั้งต้นไม่ถูกต้อง` };
    brief.sourceScentId = sourceScentId || null;

    briefs.push(brief);
  }
  return { briefs, error: null };
}

/**
 * direction ชี้กลับบรีฟที่มีอยู่จริงในใบเดียวกันไหม — คืนข้อความไทย หรือ null
 *
 * ⚠️ ต้องตรวจว่าอยู่ **ใบเดียวกัน** ไม่ใช่แค่ "มี id นี้ในระบบ" — ไม่งั้นยิงตรงแล้ว
 * ผูก direction ของใบเราไปกับบรีฟของลูกค้ารายอื่นได้
 */
export function briefLinkError(briefId, briefsOfRequest = []) {
  if (!briefId) return 'ต้องเลือกว่ากลิ่นตัวนี้ตอบบรีฟก้อนไหน';
  if (!briefsOfRequest.some((b) => b.id === briefId)) {
    return 'บรีฟที่เลือกไม่ได้อยู่ในคำร้องใบนี้';
  }
  return null;
}

/**
 * ชื่อบรีฟครบหรือยัง — คืนข้อความไทย หรือ null ถ้าผ่าน
 *
 * ⭐ **มติผู้ใช้ 2026-08-10: บังคับใส่ชื่อ** — ชื่อบรีฟ 24 จาก 25 ก้อนบนใบจริงเป็นค่า
 * ตั้งต้น `กลิ่นที่ N` ⇒ คอลัมน์แรกของตารางสรุปไม่ช่วยแยกแยะอะไรเลย และ direction
 * ที่ RD ส่งกลับมาก็อ่านไม่ออกว่าตอบก้อนไหน
 *
 * ⚠️ **บังคับตอนกดส่ง ไม่ใช่ตอนบันทึกร่าง** — แพตเทิร์นเดียวกับ `pdrArtworkError`
 * ฟอร์มปั๊มบล็อกบรีฟตามจำนวนกลิ่นที่ขายแล้วเขียนไว้เองว่า "กรอกทีละก้อนได้ ไม่ต้อง
 * ครบถึงจะบันทึก" · บังคับตอนร่าง = ใบที่ขาย 25 กลิ่นต้องตั้งชื่อครบ 25 ก่อนกด
 * บันทึกร่างได้ ซึ่งเป็นสิ่งที่ผู้ใช้ทักมาเองเมื่อ 2026-08-09 ⇒ ร่างยังปล่อยว่างได้
 * เหมือนเดิม จังหวะกดส่งคือจังหวะที่ตั้งชื่อได้ครบแล้วและยังแก้ทัน
 *
 * ⚠️ ตรวจจาก **รูปแบบชื่อที่ระบบเติม** ไม่ใช่ธงในฐาน — ธงต้องมี migration และมี
 * โอกาสค้างไม่ตรงกับค่าจริง · ผลข้างเคียงที่ยอมรับ: คนที่ตั้งชื่อว่า "กลิ่นที่ 3"
 * ด้วยตัวเองจะโดนถามซ้ำ ซึ่งไม่เสียหายเพราะชื่อนั้นก็ไม่ช่วยแยกแยะอยู่ดี
 */
export function scentBriefNameError(briefs = [], { stage = 'draft' } = {}) {
  if (stage !== 'submit') return null;
  const missing = (briefs || [])
    .map((b, i) => ({ at: i + 1, label: String(b?.label ?? '').trim() }))
    .filter((b) => !b.label || DEFAULT_LABEL_RE.test(b.label));
  if (!missing.length) return null;
  const list = missing.slice(0, 3).map((b) => `ก้อนที่ ${b.at}`).join(' · ');
  const more = missing.length > 3 ? ` และอีก ${missing.length - 3} ก้อน` : '';
  return `ตั้งชื่อเรียกบรีฟให้ครบก่อนส่ง — ยังไม่ได้ตั้ง ${list}${more}`;
}
