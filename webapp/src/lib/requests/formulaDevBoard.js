// ── สรุปทั้งใบของ "พัฒนาสูตร" (P4) — logic ล้วน ─────────────────────────
//
// ⭐ **โครงสองชั้น ไม่ใช่สามชั้น** — ต่างจากพัฒนากลิ่นตรงนี้เป็นหลัก:
//   พัฒนากลิ่น  SO → PDR → บรีฟ N ก้อน → direction M ตัว   (RD สร้างแถวตอนส่ง)
//   พัฒนาสูตร   คำร้อง → แถว N (หมวด × กลิ่น)              (Standard: SA สร้างตอนเปิด ·
//                                                          NPD: ระบบแตกจาก PDR ตอนรับเรื่อง ม-144)
// ⇒ ไม่มีชั้น "บรีฟ" ให้จัดกลุ่ม · ตารางสรุปจึงเป็นรายแถวตรง ๆ
//
// ⚠️ **นับจากขั้นของแถวที่ `rowStage.js` ที่เดียว** — ตัวเดียวกับที่คิว ภาพรวม `/rd`
// และปุ่มท้ายเธรดใช้ ⇒ ตัวเลขบนจอนี้ขัดกับที่อื่นไม่ได้เชิงโครงสร้าง
//
// ⚠️ **ประกอบที่ lib ไม่ใช่ใน JSX** — กฎที่ตั้งไว้หลังบั๊กรางซ้ำ (#1033)
import { rowPriceLines } from '@/lib/requests/rowPrices';
import { ROW_STAGE_LABELS, ROW_STAGE_TONES, isRowSettled, rowStage } from '@/lib/requests/rowStage';
import { hopLabel } from '@/lib/requests/hops';
/* ⭐ **รางขั้น + อายุงานเป็นของกลางทุกหัวข้อ** (มติผู้ใช้ 2026-08-25) — สามตาราง
   เคยบอกขั้นด้วยป้ายคำเดี่ยว ๆ ซึ่งตอบได้แค่ "ตอนนี้อยู่ไหน" ไม่ได้บอกว่าเหลืออีกไกล
   แค่ไหน · ประกอบที่นี่ (ตัวสร้างแถว) ไม่ใช่ใน JSX — กฎหลังบั๊กรางซ้ำ #1033 */
import { rowIdleStamps, rowTrackSteps } from '@/lib/requests/rowTrack';
import { reworkBriefOf } from '@/lib/requests/rework';
import { productDevLabel, requestedType } from '@/lib/requests/rowLabel';
import { formulaLabel, scentLabel } from '@/lib/master/registryLabel';
import { isOilScentRow } from '@/lib/requests/oilScentDelivery';
import { formulaDevRowOrder } from '@/lib/requests/formulaDirections';
import { rowLineage } from '@/lib/requests/devBoardRows';

const OUTCOME_TONE = { confirmed: 'success', revise: 'neutral', rejected: 'danger' };

/**
 * ทั้งใบ → แถวของตารางสรุป
 *
 * ⚠️ `name` = "สิ่งที่ขอ": หมวดจาก `label` (snapshot ตอนเปิดใบ) + **กลิ่นสดจากทะเบียน** (`productDevLabel`) · ไม่มีกลิ่นสด
 * ใช้ป้ายที่ตัดหาง "→ รหัส" แล้ว · ตัวป้ายในฐานยังเป็น snapshot เดิม (2026-09-15 · ตารางดูยาก)
 */
export function formulaDevBoard(items = []) {
  const all = items || [];
  /* ⭐ แถวของกลิ่นเดียวกันอยู่ติดกัน + ป้าย direction (ม-157) — รอบแก้/direction เพิ่มเกิดทีหลังได้ `sortOrder` ท้ายสุด
     เรียงตามเลขล้วน ๆ แล้วไปอยู่ใต้กลิ่นอื่นทั้งใบ */
  const { order, direction } = formulaDevRowOrder(all);
  /* ⭐ ม-165 PR-2 — รอบแก้ซ้อนใต้ตัวแม่ (`rowLineage` ตัวเดียวกับตารางพัฒนากลิ่น) · ลำดับของกลิ่นเดียวกันยังมาจาก `formulaDevRowOrder` */
  return rowLineage(all
    .filter((i) => i?.lineKind === 'product_dev')
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
    .map((item) => {
      const stage = rowStage(item);
      const parent = item.derivedFromItemId ? all.find((i) => i?.id === item.derivedFromItemId) || null : null;
      const hasRework = all.some((i) => i?.derivedFromItemId === item.id);
      return {
        id: item.id,
        /* ⭐ **สิ่งที่ขอ = หมวด · กลิ่นสดจากทะเบียน** (2026-09-15 · ผู้ใช้: ตารางดูยาก) — ป้ายในฐานแช่รหัสตอนเปิดใบ/ตอนส่ง
           ("· - ชื่อกลิ่น → 6731108202601") ⇒ แถวเดียวโชว์สองรหัสของสูตรเดียว และรอบแก้ยกลูกศรของแถวต้นทางมา (`rowLabel.js`) */
        name: productDevLabel(item.label, item.refScent, item.categoryCode),
        /* ⭐ **หมวดที่ขอ** — แถวที่ส่งแล้วโชว์เป็นบรรทัดของตัวเองใต้ชื่อสูตร (เจ้าของ 30/11/2026 "ข้อมูลไม่ครบมั้ย"):
           ใบเดียวขอกลิ่นเดียวหลายหมวด ⇒ RD ตั้งชื่อสูตรเป็นชื่อกลิ่นเหมือนกันทุกตัว วันผลิตวันเดียวกัน แถวเลยต่างกันแค่ท้ายรหัส
           · จอแปลงรหัสเป็น "รหัส + ชื่อ" เอง (`categoryCodeLabel`) · `requestedType` = ทางถอยของแถวที่ไม่มีรหัสหมวด (ส่วนหมวดของป้าย) */
        categoryCode: item.categoryCode || null,
        requestedType: requestedType(item.label, item.categoryCode) || null,
        spec: item.spec || null,
        qty: item.qty ?? null,
        unit: item.unit || null,
        // ⭐ สูตรที่เกิดจากแถวนี้ — ว่าง = ยังไม่ส่ง หรือแถวหัวน้ำหอมที่ส่งเป็นกลิ่น (ม-166)
        formulaId: item.producedFormulaId || null,
        /* ⭐ ของที่เกิดจากแถวนี้ไม่ว่าชนิดไหน — สูตร หรือกลิ่นลูกของแถวหัวน้ำหอม (ม-166) · ว่าง = RD ยังไม่ส่ง
           ⚠️ ตัวนับ "ส่งแล้ว/ยังไม่ส่ง" กับเมนู direction ถามตัวนี้ ไม่ใช่ `formulaId` (แถวกลิ่นจะถูกนับว่ายังไม่ส่งตลอด) */
        producedId: item.producedFormulaId || item.producedScentId || null,
        // แถวหัวน้ำหอม (02-020) ที่ส่งงานเป็นกลิ่น — คำบนจอพูดว่า "กลิ่น" แทน "สูตร"
        deliversScent: isOilScentRow(item),
        // ผูกของที่มีอยู่แล้ว (ไม่ได้สร้าง) — ลบรายการแล้วของในทะเบียนอยู่ต่อ (`registryOwnedByRow`)
        boundExisting: item.producedFormulaAction === 'bind',
        /* ⭐ **ค่าสดจากทะเบียน** (มติผู้ใช้ 2026-08-18) — สูตรที่ออกจากแถวนี้ ·
           แถวที่ยังไม่มีสูตรได้ null · ดู `lib/requests/registryLinks.js`
           ⚠️ กลิ่นที่แถวนี้ *ขอ* อยู่คนละช่อง (`scent`) — คนละตัวกับสูตรที่ได้ */
        registry: item.refFormula ? { ...item.refFormula, kind: 'formula' }
          : item.refProducedScent ? { ...item.refProducedScent, kind: 'scent' } : null,
        scent: item.refScent ? { ...item.refScent, kind: 'scent' } : null,
        // ⭐ ราคาที่ออกจากแถวนี้ (ช่องว่างข้อ 5) — `findRequest` เติมจาก rev ที่
        // `answeredRevisionId` ชี้ · null = ยังไม่ถึงขั้นราคา
        priced: item.pricedResult || null,
        // ⭐ ม-148 — ทุกช่องที่ใส่ (F · B · FB เรียงแล้ว) · ตัวจัดรูปเดียวกับหน้ารายการ (`rowPriceLines`)
        prices: rowPriceLines(item),
        // ⭐ Ingredient List ของสูตรที่ออกจากแถวนี้ (ม-158) — ค่าสดจากทะเบียน · null = ยังไม่มี/ยังไม่มีสูตร
        ingredientList: item.refFormula?.ingredientList || null,
        // ⭐ รอบแก้ต้องอ่านออกจากตารางว่าเป็นรอบแก้ ไม่ต้องเปิดการ์ดดู
        rework: !!item.derivedFromItemId,
        // ⭐ direction ที่เท่าไรของชุด (ม-157) — null = ชุดนี้มีตัวเดียว (ไม่ต้องมีป้าย)
        direction: direction.get(item.id) || null,
        // ⭐ โจทย์ของรอบนี้ — คอมเมนต์ลูกค้าจากแถวต้นทาง (มติผู้ใช้ 2026-08-25)
        reworkBrief: reworkBriefOf(item, all),
        // รอบแก้แก้จากสูตรตัวไหน (ค่าสดของแถวต้นทาง) — แถวรอบแก้ที่ยังไม่ส่งบอกได้ว่ากำลังแก้อะไร แทนประโยค "ยังไม่มีสูตร" ลอย ๆ
        // PF · ชื่อ · วันที่ (มติเจ้าของ 13/11)
        reworkOf: parent?.refFormula ? formulaLabel(parent.refFormula)
          : parent?.refProducedScent ? scentLabel(parent.refProducedScent) : null,
        outcome: item.outcome || null,
        outcomeLabel: item.outcome ? hopLabel('outcome', item.outcome) : null,
        outcomeTone: item.outcome ? OUTCOME_TONE[item.outcome] || 'neutral' : null,
        /* ⚠️ **คอมเมนต์ "ขอให้แก้" โชว์ที่แถวรอบแก้ที่เดียว** (เป็น "โจทย์รอบนี้") — เดิมพิมพ์ข้อความเดียวกันสองก้อนติดกัน
           (ใต้แถวต้นทาง + ใต้แถวรอบแก้) · แถวต้นทางยังมีชิป "ลูกค้าขอให้แก้" · แถวที่ยังไม่มีรอบแก้ (ข้อมูลเก่า) ยังโชว์ที่ตัวเอง */
        outcomeNote: item.outcome === 'revise' && hasRework ? null : item.outcomeNote || null,
        stage,
        track: rowTrackSteps(item),
        // ⚠️ ตราเวลาดิบ ไม่ใช่จำนวนวัน — ตัวสร้างแถวไม่มีสิทธิ์รู้ว่า "วันนี้" คือวันไหน
        idle: rowIdleStamps(item),
        stageLabel: ROW_STAGE_LABELS[stage] || stage,
        stageTone: ROW_STAGE_TONES[stage] || 'neutral',
        settled: isRowSettled(item),
        // ม-165 — สายพันธุ์ (ซ้อนรอบแก้ใต้ตัวแม่) + ยืนยันที่ระบุว่าแถม
        parentId: item.derivedFromItemId || null,
        freebie: !!item.freebieReason,
      };
    }));
}

/**
 * ยอดรวมของทั้งใบ — แถบตัวเลขเหนือตาราง
 *
 * ⚠️ `waiting` = แถวที่ **ยังเดินอยู่** ไม่ใช่แถวที่ยังไม่ถูกตอบ — ต่างกันตรงแถวที่
 * ลูกค้าขอแก้ (จบในเชิงงานแล้ว งานย้ายไปแถวใหม่) ซึ่งเคยทำให้ใบปิดไม่ลง
 */
export function formulaDevTotals(rows = []) {
  return {
    asked: rows.length,
    delivered: rows.filter((r) => r.producedId).length,
    // ยังไม่ส่ง = ยังไม่มีสูตร/กลิ่น (ม-166) ออกมาจากแถวนี้ และแถวยังเดินอยู่
    pending: rows.filter((r) => !r.producedId && !r.settled).length,
    waitingCustomer: rows.filter((r) => r.stage === 'sent').length,
    awaitingPrice: rows.filter((r) => r.stage === 'awaiting_price').length,
    confirmed: rows.filter((r) => r.outcome === 'confirmed').length,
    revised: rows.filter((r) => r.outcome === 'revise').length,
    rejected: rows.filter((r) => r.outcome === 'rejected').length,
    done: rows.filter((r) => r.stage === 'done').length,
  };
}

// ── แถวที่พร้อมส่งพร้อมกัน (ช่องว่างข้อ 3 ของแบบ) ────────────────────────
//
// 🐞 ใบที่ขอ 5 รายการและทำเสร็จพร้อมกัน RD ต้องเปิดโมดัลห้ารอบ กรอกวันเดิมห้าครั้ง
// ⇒ โมดัลรวบ: วันที่ส่งกรอกครั้งเดียว ชื่อ/รหัสสูตรกรอกรายแถว
//
// ⚠️ เอาเฉพาะแถวขั้น `developing` — แถวที่ยังไม่รับเรื่อง (รอบแก้ที่เพิ่งเกิด) ยังส่ง
// ไม่ได้ (`hopStageError` จะตีกลับ) และแถวที่ส่งแล้วไม่ต้องส่งซ้ำ
export function bulkReadyRows(items = []) {
  return (items || []).filter(
    (i) => i?.lineKind === 'product_dev' && rowStage(i) === 'developing',
  );
}
