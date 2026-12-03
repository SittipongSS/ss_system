/* ── ที่มาของยอด FC ของดีล (mig 0337) ────────────────────────────────────────
 *
 * สูตรอยู่ที่เดียว — หน้าจอใช้บอกผู้ใช้ว่า "FC จะเป็นเท่าไร" · route ใช้ตอนเขียนจริง
 * (แพตเทิร์นเดียวกับ lib/sales/dealValueItems.js) ⇒ **ห้ามคิดกติกานี้เองที่อื่น**
 *
 * บันไดมีสองขั้น: `manual` (ยอดที่ AE กรอก) → `quotation` (ยอดก่อน VAT ของใบที่
 * อนุมัติแล้ว) · ดีลที่ปิด Won แล้วไม่มีขั้น เพราะ FC แช่แข็ง (ยอดของดีล Won คือ
 * Actual ที่มาจาก SO อนุมัติ ไม่ใช่ประมาณการ)
 *
 * ⭐ **ตัวนี้ไม่เคยถูกเรียกตอนอ่านเพื่อเขียนทับเงียบ ๆ** — ผู้เรียกที่เขียนฐานมีแค่
 *    เหตุการณ์ที่คนกดจริง (อนุมัติใบ · ลบใบ · AE เลือกที่มาเอง) · ดีลเก่าที่มีใบ
 *    อนุมัติไว้ก่อนไมเกรชันจึงอยู่ที่ manual ต่อไปจนกว่า AE จะกดรับจากคิว
 *    (มติผู้ใช้ 2026-09-02 — ไม่ backfill) · หน้าจอเรียก resolve เพื่อ **ดู** ได้เสมอ
 */
import { isWonStage } from '@/lib/salesPlanning';
import { quotationWonAmount } from '@/lib/sales/quotationWonAmount';

export const FORECAST_SOURCES = ['manual', 'quotation'];

/* ใบที่มีสิทธิ์เป็นแหล่ง FC — **บัญชีขาว ไม่ใช่บัญชีดำ**
 *
 * สองแกนต้องผ่านทั้งคู่ (ดู lib/sales/quotationWorkflow.js): `status` บอกว่าใบยัง
 * มีชีวิตอยู่ในดีลไหม · `approvalStatus` บอกว่ายอดบนใบผ่านสายตาคนอนุมัติหรือยัง
 *
 * ⚠️ ร่างไม่มีสิทธิ์เด็ดขาด แม้จะกรอกยอดครบแล้ว — `save_quotation_content` เขียนยอด
 *    ใหม่ทุกครั้งที่กด save ถ้าผูก FC ไว้กับร่าง ยอด FC ทั้งบริษัทจะกระตุกตามคนที่
 *    กำลังพิมพ์ใบอยู่ (มติผู้ใช้ 2026-09-02: FC ขยับตอน "อนุมัติ" เท่านั้น)
 * ⚠️ `revised` ไม่นับ — แถวนั้นถูกแทนที่ด้วยฉบับแก้ไปแล้วตั้งแต่วินาทีที่กดสร้าง Rev.
 *    (ของจริงในฐาน 2026-09-02: revised/approved 69 ใบ · นับด้วยคือนับซ้ำทุกใบที่เคยแก้)
 */
export const FORECAST_ELIGIBLE_STATUSES = ['sent', 'accepted'];
export const FORECAST_ELIGIBLE_APPROVALS = ['approved', 'not_required'];

export const isForecastEligibleQuotation = (quotation) => Boolean(quotation)
  && FORECAST_ELIGIBLE_STATUSES.includes(quotation.status)
  && FORECAST_ELIGIBLE_APPROVALS.includes(quotation.approvalStatus);

/* เลขที่ฐานของใบ — ฉบับแก้ทุกฉบับใช้เลขเดียวกัน (mig 0161) ⇒ นี่คือตัวที่บอกว่า
 * "เอกสารคนละฉบับ" หรือ "ฉบับแก้ของเอกสารเดียวกัน" ซึ่งเป็นเส้นแบ่งของทั้งไฟล์นี้ */
export const quotationBaseKey = (quotation) => quotation?.baseNumber || quotation?.quoteNumber || null;

/* ยอดที่จะกลายเป็น FC — **ก่อน VAT** ให้เข้าคู่กับ `wonValue` (0284) และ
 * `sales_orders.actualAmount` (0328) ไม่งั้น forecastVariance กลายเป็นเงา VAT
 * ⭐ ใบที่ vatRate = 0 คือ "ราคารวม VAT แล้ว" — ตั้งแต่มติเจ้าของ 03/12/2026 (docs/vat-included-split.md)
 *    quoteTotals ถอด VAT ที่อยู่ในราคาลง vatAmount ⇒ ตัวนี้คืนยอดก่อน VAT ถูกต้องเหมือนใบบวก VAT
 *    (ก่อนมตินี้ vatAmount = 0 ⇒ คืนยอดเต็ม เกินจริง 7% · ใบเก่าไล่แก้ด้วย scripts/backfill-vat-included-split.mjs) */
export const forecastValueOfQuotation = (quotation) => quotationWonAmount(quotation);

export const isForecastPinned = (deal) => Boolean(deal?.forecastPinnedAt);

/* ฉบับแก้ที่จบไปแล้ว — ไม่นับเป็น "ฉบับแก้ที่ FC กำลังรอ" (ดู awaitingRevision ใน resolveForecastSource) */
const DEAD_REVISION_STATUSES = ['cancelled', 'closed'];

/* ใบที่แข่งกันเป็นแหล่ง FC — หนึ่งรายการต่อหนึ่งเลขที่ฐาน เอาฉบับแก้ล่าสุดเสมอ
 * (ลำดับที่แท้จริงอยู่ในตัวฟังก์ชันข้างล่าง — ยอดน้อยมาก่อน) */
export function eligibleForecastQuotations(quotations = []) {
  const latestOfBase = new Map();
  for (const quotation of quotations) {
    if (!isForecastEligibleQuotation(quotation)) continue;
    const key = quotationBaseKey(quotation);
    if (!key) continue;
    const current = latestOfBase.get(key);
    if (!current || Number(quotation.revisionNo || 0) > Number(current.revisionNo || 0)) {
      latestOfBase.set(key, quotation);
    }
  }
  /* ⭐ เรียง **ยอดน้อย → ยอดมาก** · ตัวแรกคือใบที่ FC เดินตาม
     (มติผู้ใช้ 2026-09-02 รอบสาม — ประมาณการแบบระมัดระวัง ไม่ให้ท่อขายพองจากใบที่
      เสนอทางเลือกแพงสุดไว้)

     ตัวตัดสินสำรองสองชั้น เพื่อให้ลำดับ **นิ่งเสมอ** ไม่ใช่แล้วแต่ลำดับที่ฐานคืนมา
     (ถ้าไม่นิ่ง FC จะสลับไปมาเองระหว่างใบยอดเท่ากัน โดยไม่มีใครแตะอะไรเลย):
       ยอดเท่ากัน → เอาใบที่ **สร้างทีหลัง** (ของจริง: SV_อาซัน มีสองใบ 84,000 เท่ากัน)
       เวลาชนกันเป๊ะ → เอาเลขที่มากกว่า
     ⚠️ ห้ามใช้ `quoteNumber` เป็นตัวตัดสินเวลา — ของจริง 36/292 ใบมีเลขที่ย้อนหลังกว่า
        ใบที่สร้างก่อนหน้า เพราะ Rev. เก็บเลขฐานเดิมไว้แล้วสร้างแถวใหม่ทีหลัง */
  return [...latestOfBase.values()].sort((a, b) => (
    forecastValueOfQuotation(a) - forecastValueOfQuotation(b)
    || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    || String(b.quoteNumber || '').localeCompare(String(a.quoteNumber || ''))
  ));
}

const manualValueOf = (deal) => {
  const manual = Number(deal?.forecastManualValue ?? 0);
  if (Number.isFinite(manual) && manual > 0) return manual;
  /* 🐞 ค่าถอยกลับใช้ได้เฉพาะดีลที่ยัง **อยู่ที่ manual** — พอเดินตามใบแล้ว
     `projectValue` คือยอดบนเอกสาร ไม่ใช่ยอดที่ AE กรอก · ถ้าถอยกลับมาที่นี่ ปุ่ม
     "กลับไปใช้ยอดที่กรอกเอง (800,000)" จะโชว์ยอดใบ แล้วโมดัลบอกว่า "800,000 → 800,000"
     ทั้งที่ `chooseForecastSource` เขียน `forecastManualValue` จริงซึ่งเป็น 0
     ⇒ กด "ไม่มีอะไรเปลี่ยน" แล้ว FC ของดีลกลายเป็น 0 เงียบ ๆ
     เกิดได้กับดีลที่ `projectValue` เป็น 0 ตอนใบถูกอนุมัติ (เช่นดีลจาก
     backfill-projects — mig 0337 backfill ข้ามแถวที่ projectValue = 0)
     ⇒ ตรงนี้ต้องตอบเท่ากับ `COALESCE(forecastManualValue, 0)` ซึ่งเป็นสิ่งที่ทั้ง
     forecastSourceRepo และ trigger ของ mig 0337 ใช้ */
  if (deal?.forecastSource === 'quotation') return 0;
  // ดีลก่อน mig 0337 ที่ backfill ยังไม่ถึง — ยอดเดิมบนแถวคือยอดที่ AE กรอกอยู่แล้ว
  const current = Number(deal?.projectValue ?? 0);
  return Number.isFinite(current) && current > 0 ? current : 0;
};

const stateOf = (deal) => ({
  source: FORECAST_SOURCES.includes(deal?.forecastSource) ? deal.forecastSource : 'manual',
  quotationId: deal?.forecastQuotationId || null,
  value: Number(deal?.projectValue ?? 0),
});

const same = (deal, next) => {
  const now = stateOf(deal);
  return now.source === next.source
    && now.quotationId === next.quotationId
    && Math.abs(now.value - next.value) < 0.005;
};

const result = (deal, next, reason, extra = {}) => ({
  ...next,
  reason,
  changed: !same(deal, next),
  ...extra,
});

/* ── ตัวตัดสินเดียวของทั้งเรื่อง ────────────────────────────────────────────
 *
 * คืนสถานะที่ FC "ควรเป็น" พร้อมเหตุผล — ไม่แตะฐาน ผู้เรียกเป็นคนเขียนเอง
 *
 * เหตุผลที่คืนได้:
 *   won_frozen        ดีลปิดแล้ว ไม่ขยับ (RPC 0284 เป็นเจ้าของยอดตั้งแต่จุดนั้น)
 *   no_eligible       ไม่มีใบที่อนุมัติ → manual
 *   single            มีใบเดียว → เดินตามใบนั้น
 *   revision          เดินตามฉบับแก้ล่าสุดของเลขที่เดิม (ตัวชี้ขยับ ยอดตามใบใหม่)
 *   pinned            คนปักไว้ ระบบไม่เลื่อนที่มาให้
 *   lowest            หลายเลขที่ → เดินตามใบที่ยอดต่ำที่สุด (มติผู้ใช้ 2026-09-02 รอบสาม)
 *   pointer_gone      ใบที่ชี้อยู่หลุดสิทธิ์ (ถูกยกเลิก/ตีกลับ/แทนที่) → ถอย manual
 */
export function resolveForecastSource(deal, quotations = []) {
  if (isWonStage(deal?.stage)) {
    return result(deal, stateOf(deal), 'won_frozen', { candidates: [] });
  }

  const candidates = eligibleForecastQuotations(quotations);
  const manual = { source: 'manual', quotationId: null, value: manualValueOf(deal) };
  const current = stateOf(deal);
  const pointed = current.quotationId
    ? quotations.find((quotation) => quotation.id === current.quotationId)
    : null;
  const pointedBase = pointed ? quotationBaseKey(pointed) : null;

  /* ⭐ ออก Rev. แล้ว FC ต้องไม่ตกกลับ — วินาทีที่กดสร้างฉบับแก้ แถวเดิมพลิกเป็น
     'revised' ทันที (revise/route.js) ส่วนฉบับใหม่ยังเป็นร่าง ⇒ ชั่วขณะนั้นดีลไม่มีใบ
     ที่มีสิทธิ์เลยสักใบ · ถ้าปล่อยให้ตกกลับไปยอดที่ AE กรอก FC ทั้งบริษัทจะแกว่งทุกครั้ง
     ที่มีคนกดแก้ใบ แล้วเด้งกลับตอนอนุมัติ — งานธุรการไม่ควรขยับตัวเลขฝ่ายบริหาร
     ⇒ ค้างยอดเดิมไว้ตราบที่ฉบับแก้ของเลขที่เดียวกันยังเดินอยู่ในระบบ */
  /* 🐞 ฉบับแก้ที่ **ตายไปแล้ว** ไม่ใช่ "ฉบับที่ยังเดินอยู่" (มติ 24/09 เปิดปุ่มยกเลิกใบให้ผู้อนุมัติ) —
     ของเดิมนับทุกแถวที่ revisionNo สูงกว่า ⇒ Rev.1 ที่ถูกยกเลิก (หรือถูกปิดเพราะดีลจบด้วยใบอื่น)
     ทำให้ดีลค้าง awaiting_revision + changed=false **ตลอดกาล** · ไม่เขียนและไม่ขึ้นคิวด้วย = เงียบสองทาง */
  const awaitingRevision = Boolean(pointed)
    && pointed.status === 'revised'
    && quotations.some((quotation) => quotation.id !== pointed.id
      && !DEAD_REVISION_STATUSES.includes(quotation.status)
      && quotationBaseKey(quotation) === pointedBase
      && Number(quotation.revisionNo || 0) > Number(pointed.revisionNo || 0));

  const sameBase = pointedBase
    ? candidates.find((quotation) => quotationBaseKey(quotation) === pointedBase)
    : null;

  if (!sameBase && awaitingRevision) {
    return result(deal, current, 'awaiting_revision', { candidates });
  }

  if (!candidates.length) {
    const reason = current.source === 'quotation' ? 'pointer_gone' : 'no_eligible';
    /* 🐞 ใบที่ปักไว้หลุดสิทธิ์โดยไม่มีใบอื่นเหลือ — ทางนี้คืนก่อนถึงบล็อกปักข้างล่าง ⇒ ของเดิมไม่เคย
       ปลดปัก ⇒ ดีลกลายเป็น "ปัก manual" ถาวร แล้วใบที่อนุมัติทีหลังไม่ขยับ FC อีกเลย (ยกเลิก/ลบใบที่ปัก)
       ⚠️ เฉพาะปักที่ชี้ใบ — ปัก manual คือคนตัดสินใจเองว่ากรอกยอดเอง ห้ามปลดแทน */
    const extra = reason === 'pointer_gone' && isForecastPinned(deal) ? { pinCleared: true } : {};
    return result(deal, manual, reason, { candidates, ...extra });
  }

  const follow = (quotation, reason, extra) => result(deal, {
    source: 'quotation',
    quotationId: quotation.id,
    value: forecastValueOfQuotation(quotation),
  }, reason, { candidates, ...extra });

  /* ปักไว้ = ปัก "ฉบับนี้" ไม่ใช่ปัก "revisionNo นี้" — ออก Rev. ใหม่แล้วอนุมัติ FC
     ต้องตามไป ไม่งั้นการปักกลายเป็นการแช่แข็งยอดที่ล้าสมัยไปเรื่อย ๆ */

  if (isForecastPinned(deal)) {
    if (current.source === 'manual') {
      return result(deal, manual, 'pinned', { candidates });
    }
    if (sameBase) return follow(sameBase, sameBase.id === current.quotationId ? 'pinned' : 'revision');
    // ใบที่ปักไว้หลุดสิทธิ์ไปแล้ว — การปักหมดความหมาย ถอยลงมาให้กติกาปกติตัดสินต่อ
    return follow(candidates[0], candidates.length === 1 ? 'single' : 'lowest', { pinCleared: true });
  }

  /* 🐞 **ทางลัดนี้ต้องยิงเฉพาะตอนที่ใบเดิมยังเป็นผู้ชนะ** — ของเดิมคืนทันทีที่ตัวชี้
     ยังอยู่บนเลขที่ที่มีสิทธิ์ ⇒ กติกา "ต่ำสุด" ข้างล่างไม่เคยถูกเรียกเลยเมื่อดีลเดินตาม
     ใบใดใบหนึ่งอยู่แล้ว · ผลคือใบใหม่ที่อนุมัติทีหลังไม่ขยับ FC และไม่ขึ้นคิวด้วย
     (`changed=false` ⇒ applyForecastSource ไม่เขียน · needsDecision=false ⇒ ไม่มีแถว)
     ⇒ เงียบสนิททั้งสองทาง ซึ่งแย่ที่สุดในบรรดาความผิดพลาดที่เป็นไปได้ */
  const winner = candidates[0];
  if (sameBase && quotationBaseKey(winner) === pointedBase) {
    const stillSame = sameBase.id === current.quotationId;
    if (!stillSame) return follow(sameBase, 'revision');
    return follow(sameBase, candidates.length === 1 ? 'single' : 'lowest');
  }

  if (candidates.length === 1) return follow(candidates[0], 'single');

  /* ⭐ **หลายเลขที่ = เดินตามใบที่ยอดต่ำที่สุด** (มติผู้ใช้ 2026-09-02 รอบสาม)
     เป็นการประมาณการแบบระมัดระวัง — ดีลที่เสนอหลายทางเลือกจะไม่ดันท่อขายด้วยยอดของ
     ทางเลือกที่แพงที่สุดซึ่งลูกค้าอาจไม่เลือก · ยอดที่ต่ำกว่าความจริงแก้ทีหลังได้
     ด้วยตัวเลข Actual ส่วนยอดที่สูงเกินจริงทำให้ทั้งบริษัทวางแผนผิด

     ⚠️ **ใบต่ำสุด ≠ ใบที่ลูกค้าจะซื้อเสมอ** — ทางออกคือ AE **ปัก** ใบที่ถูกไว้เอง
        (การ์ดบนหน้าดีล) แล้วระบบจะไม่เลื่อนทับอีก ⇒ การปักยังต้องมีอยู่ ห้ามถอดทิ้ง
     ⚠️ ใบยอด 0 บาทเป็นสถานะที่ระบบยอมรับ (มติ 2026-08-03 · mig 0196) ⇒ ถ้าดีลไหนมี
        ใบ 0 บาทที่อนุมัติแล้วปนอยู่ **ใบนั้นจะชนะ** และ FC กลายเป็น 0 · วัดของจริง
        2026-09-02: ไม่มีดีลเปิดใบไหนเข้าเคสนี้ (0 ดีล) แต่เกิดได้ในอนาคต */
  return follow(candidates[0], 'lowest');
}

/* มุมมองสำหรับหน้าจอ — บอกทั้ง "ตอนนี้เป็นอะไร" และ "ถ้าเดินตามกติกาจะเป็นอะไร"
 * โดยไม่เขียนอะไรลงฐาน · `pendingValue` คือตัวเลขที่ปุ่มในคิวจะกดรับ */
export function forecastSourceView(deal, quotations = []) {
  const resolved = resolveForecastSource(deal, quotations);
  const current = stateOf(deal);
  const pointed = current.quotationId
    ? quotations.find((quotation) => quotation.id === current.quotationId) || null
    : null;
  return {
    source: current.source,
    quotation: pointed,
    value: current.value,
    manualValue: manualValueOf(deal),
    pinned: isForecastPinned(deal),
    pinnedBy: deal?.forecastPinnedBy || null,
    /* `multiple` = ดีลนี้มีใบอนุมัติมากกว่าหนึ่งเลขที่ — **ไม่ใช่งานที่รอคนตัดสิน**
       (ระบบเลือกใบยอดต่ำสุดให้แล้ว) แต่หน้าจอควรบอก เพราะเป็นจุดที่ AE อาจอยากปักเอง */
    multiple: resolved.candidates.length > 1,
    candidates: resolved.candidates,
    needsDecision: resolved.changed,
    pendingSource: resolved.source,
    pendingQuotationId: resolved.quotationId,
    pendingValue: resolved.value,
    reason: resolved.reason,
  };
}

/* ── เหตุที่เรียก — ตัดสินว่าอนุญาตให้ FC "ขึ้นบันได" (manual → quotation) ได้ไหม ─────────────
 *
 * ⭐ มีเหตุเดียวที่ขึ้นได้เอง: **ใบถูกอนุมัติ** ซึ่งเป็นการกระทำที่มีคนกดและมีหัวหน้า
 *    รับรอง (มติผู้ใช้ 2026-09-02: "FC ขยับตอนใบอนุมัติแล้ว")
 * ⭐ เหตุอื่น (ลบใบ · ออก Rev. · ย้อนรับ · ยกเลิกใบ) แค่ **ดูแลตัวชี้ที่มีอยู่** — ดีลที่ยังเป็น manual
 *    อยู่ต้องไม่ถูกลากขึ้นบันไดเพราะมีใครไปลบ/ยกเลิกใบอื่นทิ้ง ไม่งั้นคิวที่ให้ AE กดรับก็ไร้ค่า
 * ⚠️ ย้ายมาจาก forecastSourceRepo.js (มติ 24/09) — พรีวิวในโมดัลยกเลิกใบต้องตอบคำเดียวกับตอนเขียนจริง
 *    ชุดนี้อยู่สองที่เมื่อไร โมดัลจะบอก "FC → ใบ X" แล้วกดจริงได้ needs_user_choice ไม่ขยับ */
const CLAIMING_CAUSES = new Set(['quotation_approved']);

/* ── ตัวตัดสิน "ถ้ากดตอนนี้ FC จะเป็นอะไร" — ตัวเดียวของทั้งพรีวิวและ applyForecastSource ─────────
 *
 * คืนรูปเดียวกับผลของ applyForecastSource (ส่วนที่ไม่ใช่การเขียน):
 *   { changed: false, reason, value }                         ไม่มีอะไรต้องเขียน
 *   { changed: false, reason: 'needs_user_choice', pendingValue, value }   ห้ามขึ้นบันไดเอง
 *   { changed: true, value, previousValue, reason, resolved }  ต้องเขียน `resolved` ลงดีล
 * `value` = ยอด FC หลังกดเสมอ (ไม่เปลี่ยน = ยอดเดิม) ให้โมดัลพูด "฿A → ฿B" ได้โดยไม่ต้องแยกกรณี
 */
export function previewForecastSource(deal, quotations = [], { cause } = {}) {
  const current = Number(deal?.projectValue ?? 0);
  if (isWonStage(deal?.stage)) return { changed: false, reason: 'won_frozen', value: current };

  const resolved = resolveForecastSource(deal, quotations);
  const claiming = resolved.source === 'quotation' && deal?.forecastSource !== 'quotation';
  if (claiming && !CLAIMING_CAUSES.has(cause)) {
    return { changed: false, reason: 'needs_user_choice', pendingValue: resolved.value, value: current };
  }
  if (!resolved.changed) return { changed: false, reason: resolved.reason, value: current };
  return {
    changed: true,
    value: resolved.value,
    previousValue: current,
    reason: resolved.reason,
    resolved,
  };
}
