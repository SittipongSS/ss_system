// ── API คำร้องข้ามฝ่าย (mig 0173) — รายการ + เปิดคำร้อง ─────────────────
// GET  : ผู้ขอเห็นของตัวเอง · RD/PC เห็นคิวของฝ่ายตน · admin เห็นทั้งหมด
// POST : เปิดเป็น "ร่าง" (ยังไม่ออกเลข — ร่างที่ถูกทิ้งจะได้ไม่กินเลขจนขาดช่วง)
//
// ⚠️ ชนิดคำร้องคุมทุกกฎ (lib/master/requestTypes.js): ชนิดไหนมีบรรทัด ชนิดไหน
// บังคับดีล ชนิดไหนต้องอ้างกลิ่น/สูตร — handler ไม่ตัดสินเอง เรียก requestShapeError
//
// ⚠️ ชนิดขอราคา: ทุกรายการผูก materialId เสมอ — ของใหม่จะสร้างวัสดุ "ร่าง" ใน
// ทะเบียนให้ก่อนแล้วผูก id (จุดที่ปิดบั๊ก "ตอบคำขอทีไรก็เกิดวัสดุตัวใหม่")
import { randomUUID } from 'crypto';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getCurrentUser } from '@/lib/authUser';
import {
  REQUEST_ANSWER_DEPARTMENTS, canAnswerRequestsFor, canUser, canViewRequests,
} from '@/lib/permissions';
import { normalizeLinesFor } from '@/lib/requests/kinds/lineShapes';
import { requestTeamFor } from '@/lib/requests/requestTeam';
import { resolveLineLabels } from '@/lib/requests/lineLabels';
import { docCustomerAddressError } from '@/lib/requests/docCustomer';
import { loadDocCustomerRow } from '@/lib/requests/docRequestContextAdmin';
import { resolveOptionalRefs } from '@/lib/requests/optionalRefs';
import { normalizeScentBriefs } from '@/lib/requests/scentBriefs';
import { normalizePdr } from '@/lib/requests/pdr';
import { normalizePdrTargets } from '@/lib/requests/pdrTargets';
import { pdrUrgencyColumns } from '@/lib/requests/pdrUrgency';
import { pdrTargetScentCheck } from '@/lib/requests/pdrTargetScents';
import { scentCountForOrder, scentDesignOrderError } from '@/lib/requests/scentDesignOrders';
import { loadScentOrderOwners } from '@/lib/requests/scentOrderLinksAdmin';
import { scentOrderTakenText } from '@/lib/requests/scentOrderLinks';
import { briefSourceScentError, checkContinueTarget } from '@/lib/requests/scentContinueAdmin';
import { billingQuotationError, resolveBillAmount } from '@/lib/requests/billingQuotations';
import { loadVisibleRequests } from '@/lib/requests/visibleRows';
import { normalizeSurveyRequest, surveyZoneNameClash } from '@/lib/service/surveyRequest';
import { insertSurveyZones, loadSiteZones, loadSurveySite, loadZoneSurveyLocks } from '@/lib/service/surveyRepo';
import { surveyDrawingMethodEnabled } from '@/lib/service/surveyDrawingFlag';
import { surveyVariantRefusal, surveyVariantsOff } from '@/lib/service/surveyIntake';
import { surveyZoneSeedPatch } from '@/lib/service/surveyIntakeSeed';
import { requestImpliedVariant } from '@/lib/requests/variantSwitch';
import { surveyZoneBusyError } from '@/lib/service/zonePickState';
import { loadSurveyConfirmContext, loadSurveyConfirmOriginal } from '@/lib/service/surveyConfirmRepo';
import {
  SURVEY_CONFIRM_ID_PATTERN, SURVEY_CONFIRM_KIND_ERROR, SURVEY_CONFIRM_NO_ORIGINAL,
  surveyConfirmAuditSuffix, surveyConfirmCreateBody, surveyConfirmForbiddenText, surveyConfirmPlan,
} from '@/lib/service/surveyConfirmLink';
import { canManageRequest } from '@/lib/requests/access';
import {
  deptForRequest, requestDeptError,
  legacyKindError, requestLineShape, requestUsesPdr, requestKindLabel, requestNeedsRef,
  requestPdrRowsPickScent, requestPdrScentSource, requestUsesScentBriefs,
  requestVariantKey,
  requestNormalizeDates,
  requestShapeError,
  requestStepKey,
} from '@/lib/master/requestTypes';
import { findRequest, loadRequests } from '@/lib/materialPricesAdmin';
import { linkNewBillingRequest } from '@/lib/requests/billingInstallmentLink';
import { billingInstallmentSchemaError } from '@/lib/sales/installmentRequests';
import { installmentsFromPaymentPlan } from '@/lib/sales/salesOrderPayments';
import { isLiveSalesOrder } from '@/lib/sales/handoffQueue';
import { isExciseOrder } from '@/lib/sales/historicalOrders';
import { loadSourceDeals } from '@/lib/scopedRow';
import { recordAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

// GET /api/sa/requests?status=pending,acknowledged&dealId=D-1&dept=RD
export async function GET(request) {
  try {
    const user = await getCurrentUser();
    if (!canViewRequests(user)) return Response.json({ error: 'forbidden' }, { status: 403 });
    const supabase = getSupabaseAdmin();
    const url = new URL(request.url);
    const statusParam = url.searchParams.get('status');
    const status = statusParam ? statusParam.split(',').filter(Boolean) : null;
    const dealId = url.searchParams.get('dealId');
    // ⭐ ขอบเขตที่ขอมา — **บังคับที่ server ไม่ใช่ที่จอ** (กับดักข้อ 9 ของแผน)
    // สิทธิ์ไม่พอให้ถอยลงมา ไม่ปฏิเสธ ⇒ ลิงก์ที่แชร์กันไว้ไม่พังในมือคนสิทธิ์น้อยกว่า
    // ⚠️ ตัวเลือกใบ + ธง `_mine` อยู่ที่ lib/requests/visibleRows.js ที่เดียว —
    // ตัวเลขบนเมนู (/api/nav/counts) ต้องนับจากชุดเดียวกับที่หน้านี้แสดง
    // `?dept=` — คิวของฝ่าย (หน้า /rd|/finance|/service/requests) · คนละแกนกับ `?scope=`
    // ซึ่งถามว่า "ใครเป็นคนเปิด" · ด่านอยู่ใน loadVisibleRequests (ตอบให้ฝ่ายนั้นไม่ได้ = เมิน)
    const { rows, scope } = await loadVisibleRequests(supabase, user, {
      scopeParam: url.searchParams.get('scope'), status, dept: url.searchParams.get('dept'),
    });
    return Response.json(
      rows.filter((r) => !dealId || r.dealId === dealId),
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Scope': scope } },
    );
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

// POST /api/sa/requests
// { kind, dept, title, body?, urgent?, requestedDueDate?,
//   dealId? | salesOrderId? | scentId? | formulaId?,   ← ตามหัวข้อ
//   productId?, formulaCode?, formulaName?, costingRequestId?,
//   items?: ตามรูปร่างบรรทัดของหัวข้อ (พัฒนาสูตร: หมวด×กลิ่น · เอกสาร: ชนิด+รายละเอียด),
//   linkInstallmentId?: งวดของ SO ที่ต้องผูกให้ (ปุ่ม "ขอใบวางบิลงวดนี้" — ดูขั้น 4 ท้าย handler),
//   installmentSeq?: งวดที่เลือกจากแผนของ QT ตอนยังไม่มีแถวงวด (ขอเอกสารจากหน้า QT · mig 0413 — ผูกให้ตอนสร้างแถวงวด) }
//
// ⚠️ `title` บังคับทุกหัวข้อ · ของที่ต้องผูก**ต่างกันตามหัวข้อ** (ดู `needs` ใน
// lib/master/requestTypes.js) — พัฒนากลิ่นผูก SO · พัฒนาสูตรผูกดีล
// (หมวดกับกลิ่นอยู่รายแถว)
// ⚠️ `customerId` / `customerName` **ไม่รับจาก client** — derive จาก
// ดีล (หรือจากกลิ่น/สูตรเมื่อหัวข้อไม่ผูกดีล) · `note` เลิกใช้แล้ว
export async function POST(request) {
  const supabase = getSupabaseAdmin();
  const user = await getCurrentUser();
  if (!canViewRequests(user)) return Response.json({ error: 'forbidden' }, { status: 403 });
  // เปิดคำร้องได้ = ฝ่ายขาย (costing:edit) หรือคนที่รับคำร้องของฝ่ายใดฝ่ายหนึ่งได้
  // ⚠️ เดิมเช็ค `canQuoteMaterial` ฝั่ง RD/PC ตรง ๆ ⇒ ฝ่ายที่รับคำร้องแต่ไม่ตอบราคา
  // จะเปิดคำร้องถามฝ่ายอื่นไม่ได้เลย ทั้งที่เป็นเรื่องคนละอย่างกับการตอบราคา
  const answersSomeDept = REQUEST_ANSWER_DEPARTMENTS.some((d) => canAnswerRequestsFor(user, d));
  if (!canUser(user, 'costing:edit') && !answersSomeDept) {
    return Response.json({ error: 'ไม่มีสิทธิ์เปิดคำร้อง' }, { status: 403 });
  }

  let body = await request.json().catch(() => ({}));
  const kind = body.kind;
  /* ⭐ **ใบยืนยันหน้างาน** (ประเมินจากแบบ งวด S5 A-2 · R1) — ปุ่ม `ขอยืนยันหน้างาน` บนใบต้นทางส่ง `confirmsRequestId`
     มาทาง `extra` ของ `createRequestDraft` (ไม่ใช่ช่องของฟอร์ม)
     · ด่านทั้งชุดคือ `surveyConfirmPlan` ตัวเดียวกับปุ่ม/GET เติมฟอร์ม/ด่านตอนยื่น (stage 'open': ร่างของอีกคน = N1 ·
       พื้นที่ที่ยกถูกใบที่ยังเปิดถืออยู่ = N11 ด้วยประโยคที่ไม่บอกให้ "เอารายการออก" — ฟอร์มล็อกพื้นที่ไว้)
     · ผ่านแล้ว **server ประกอบ body เอง** (`surveyConfirmCreateBody`): หัวข้อ · วิธี 'standard' · ดีล · สถานที่ ·
       ชุดพื้นที่ = ที่ยกจากใบต้นทางตามลำดับ — ของที่โพสต์มาสำหรับห้าช่องนี้ถูกทิ้ง ที่เหลือ (วัน · เวลา · รายละเอียด ·
       ด่วน · ทีม · ชื่อเรื่องที่พิมพ์) คงตามที่โพสต์
     🔴 **ต้องอยู่ก่อนส่วนวิธีประเมินของ S4 ข้างล่าง** — สวิตช์ `SURVEY_DRAWING_METHOD` เปิด = body ที่ไม่มี variant โดน
        `requestShapeError` ตีกลับ และ `shaped` · `subject` · `surveyZoneSeedPatch(variant)` อ่านค่าที่โพสต์มา ⇒ ถ้าทับทีหลัง
        แถวพื้นที่ที่ยกจะเกิดเป็นแถวจากแบบ · วางตรงนี้แล้ว 'standard' ผ่านด่านวิธีได้ทั้งสวิตช์เปิดและปิด
     ⚠️ ใบที่ไม่ใช่ประเมินพื้นที่ = ไม่มีใบต้นทาง (N4) ตอบก่อนด่านสิทธิ์ · อ่านพัง = 500 ไม่ใช่ "ไม่มี" (ไม่มีอะไรถูกเขียน)
     ⚠️ ไม่มีบรรทัดเธรดตอนสร้าง — ร่างยังไม่มีเลขและอาจถูกทิ้ง (บรรทัดแรกเขียนตอนยื่น) */
  let confirmOf = null;
  if (body.confirmsRequestId != null) {
    if (kind !== 'site_survey') return Response.json({ error: SURVEY_CONFIRM_KIND_ERROR }, { status: 400 });
    const noOriginal = () => Response.json(
      { error: SURVEY_CONFIRM_NO_ORIGINAL, code: 'confirm_no_original', open: null }, { status: 404 },
    );
    const confirmsId = String(body.confirmsRequestId).trim();
    if (!SURVEY_CONFIRM_ID_PATTERN.test(confirmsId)) return noOriginal();
    const { original, error: originalError } = await loadSurveyConfirmOriginal(supabase, confirmsId);
    if (originalError) return Response.json({ error: originalError }, { status: 500 });
    if (!original || original.kind !== 'site_survey') return noOriginal();
    if (!canManageRequest(user, original)) {
      return Response.json({ error: surveyConfirmForbiddenText(original) }, { status: 403 });
    }
    const confirmCtx = await loadSurveyConfirmContext(supabase, original);
    if (confirmCtx.error) return Response.json({ error: confirmCtx.error }, { status: 500 });
    const plan = surveyConfirmPlan({ original, ...confirmCtx, stage: 'open' });
    if (!plan.ok) return Response.json({ error: plan.error, code: plan.code, open: plan.open }, { status: plan.status });
    body = surveyConfirmCreateBody(body, original, plan);
    confirmOf = original;
  }
  /* ⭐ **วิธีประเมินที่ฝ่ายขายเลือกตอนยื่น** (ประเมินจากแบบ งวด 4 · S4 A-2) — สวิตช์ `SURVEY_DRAWING_METHOD`
     อ่านที่นี่ (server) เท่านั้น
     · สวิตช์ปิด: เหลือทางเดียว ("ลงหน้างาน") ⇒ body ที่ไม่ได้ส่ง `variant` มา = ทางนั้น
       🔴 กันแท็บ `/requests/new` ที่โหลดไว้ก่อน deploy (ยังไม่มีปุ่มเลือกวิธีบนจอ) ไม่ให้ถูกตีกลับด้วย
          "ต้องเลือกวิธีประเมิน" ซึ่งเอ่ยถึงช่องที่จอนั้นไม่มี
     · สวิตช์เปิด: ไม่เติมให้ ⇒ ว่าง = `requestShapeError` ตีกลับด้วยประโยคบังคับเลือกของทะเบียน
     · ขอประเมินจากแบบขณะสวิตช์ปิด = 409 **ก่อนอ่าน/เขียนอะไรทั้งนั้น** */
  /* ⚠️ ตัดช่องว่างครั้งเดียวตรงนี้ (ผลรีวิวรอบแก้ S4) — ตัวอ่าน `variant` ข้างล่างไม่ตรงกัน: `requestShapeError` ตัด แต่
     `surveyVariantRefusal` (=== ตรงตัว) กับ `requestVariantKey` (หาคีย์ตรงตัว) ไม่ตัด ⇒ `' drawing'` ผ่านด่าน "ต้องเลือกวิธี"
     แต่ถูกเก็บเป็นลงหน้างาน และหลบ 409 ตอนสวิตช์ปิด · ทาง PATCH ตัดอยู่แล้ว (`requestEditVariant`) */
  if (body.variant != null) body.variant = String(body.variant).trim();
  const drawingOn = surveyDrawingMethodEnabled();
  const implied = requestImpliedVariant(kind, { off: surveyVariantsOff(drawingOn) });
  if (implied && !String(body.variant ?? '').trim()) body.variant = implied;
  const variantRefusal = requestNeedsRef(kind, 'site')
    ? surveyVariantRefusal({ variant: body.variant, enabled: drawingOn, current: null })
    : null;
  if (variantRefusal) return Response.json({ error: variantRefusal }, { status: 409 });
  /* ⭐ **รูปแบบงานของหัวข้อที่มีสองแบบ** (พัฒนาสูตร standard | npd · mig 0351) —
     ว่าง = รูปแบบตั้งต้นของหัวข้อ · ค่าที่ไม่มีในทะเบียนถูก `requestShapeError`
     ตีกลับข้างล่าง (ไม่มี CHECK ที่ DB โดยเจตนา — เหตุผลเดียวกับ `kind`)
     ⚠️ เก็บเป็นค่าที่ **ตัดสินแล้ว** ไม่ใช่ค่าดิบจาก client: แถวที่เก็บ null ไว้จะอ่าน
     กำกวมทันทีที่วันหนึ่งมีการเปลี่ยนรูปแบบตั้งต้นของหัวข้อ */
  const variant = requestVariantKey({ kind, variant: body.variant });

  // หัวข้อที่เลิกใช้แล้วเปิดใบใหม่ไม่ได้ — ฟอร์มกรองออกให้แล้ว แต่ยิงตรงยังได้
  const retired = legacyKindError(kind);
  if (retired) return Response.json({ error: retired }, { status: 400 });

  /* 🔴 **วันของใบที่มีแต่วันรับผล** (ประเมินจากแบบ) — server เขียน `requestedDueDate` = วันรับผล และล้างเวลาเอง
     ไม่เชื่อกระจกที่ client ส่งมา · ด่าน · ตัวตรวจใบประเมิน · ค่าที่ insert อ่านจาก `shaped` ตัวเดียว
     ⚠️ หัวข้อ/รูปแบบอื่น `shaped` = body เดิมทุกช่อง */
  const shaped = requestNormalizeDates({ ...body, kind });

  // ด่านตามชนิด — ที่เดียวของระบบ (หัวเรื่อง/ดีล/กลิ่น/สูตร/บรรทัด)
  const shapeError = requestShapeError(kind, shaped);
  if (shapeError) return Response.json({ error: shapeError }, { status: 400 });

  // ฝ่ายผู้ตอบ: ชนิดที่ล็อกไว้ใช้ค่านั้น · ชนิดที่ไม่ล็อกอนุมานจากรายการ/ที่ผู้ขอเลือก
  const dept = deptForRequest(kind, { dept: body.dept });
  if (!dept) return Response.json({ error: 'ต้องระบุฝ่ายที่ต้องการให้ตอบ' }, { status: 400 });
  // ฟอร์มให้เลือกฝ่ายเองแล้ว (มติ 2026-08-03) — เลือกไม่เข้ากับชนิดต้องตีกลับ
  // ไม่ใช่เงียบ ๆ ส่งไปฝ่ายอื่นแล้วให้คนขอรอคำตอบจากฝ่ายที่ไม่เคยได้รับเรื่อง
  if (body.dept) {
    const deptError = requestDeptError(kind, body.dept);
    if (deptError) return Response.json({ error: deptError }, { status: 400 });
  }

  // ⭐ **บรรทัดมีหลายรูปร่าง** (พัฒนาสูตร · เอกสาร · ใบวางบิล) กฎคนละชุดสิ้นเชิง —
  // route ไม่ตัดสินเองว่ารูปร่างไหนตรวจยังไง แต่ถามทะเบียนรูปร่างบรรทัด ซึ่งอยู่ใน
  // บ้านของฝ่ายที่เป็นเจ้าของรูปร่างนั้น (P7b) ⇒ เพิ่มรูปร่างใหม่ ไฟล์นี้ไม่ต้องแก้
  /* ⚠️ **รูปร่างบรรทัดขึ้นกับรูปแบบของใบด้วย** (2026-09-09) — พัฒนาสูตรรูปแบบ NPD
     ไม่มีบรรทัดเลย ⇒ ส่ง `{ kind, variant }` ไม่ใช่ `kind` เฉย ๆ ไม่งั้นแถวที่หลุด
     มากับ body จะถูกเขียนลงใบที่ไม่มีที่ให้มันอยู่ */
  const subject = { kind, variant };
  const lineShape = requestLineShape(subject);
  const normalized = normalizeLinesFor(lineShape, body.items, {
    dept,
    kindLabel: requestKindLabel(kind),
  });
  if (normalized.error) return Response.json({ error: normalized.error }, { status: 400 });
  const items = normalized.items;
  // ⚠️ ยังเหลือธงสองตัวสำหรับขั้น **เขียนลงตาราง** ข้างล่าง (แต่ละรูปร่างเก็บคนละ
  // คอลัมน์) — P7b ย้ายเฉพาะ *ด่านตรวจ* เข้าโมดูล ส่วนตัวประกอบแถวยังอยู่ที่นี่
  // เพราะมันแตะ supabase · ย้ายพร้อมกันในใบเดียวคือแตะ route กับด่านพร้อมกัน
  // ซึ่งเป็นทางที่บั๊ก #973 เดินมา
  const isProductDev = lineShape === 'product_dev';

  /* ── หัวข้อประเมินพื้นที่: สถานที่ + พื้นที่ (mig 0314) ─────────────────
     ⭐ **ตรวจก่อน insert เสมอ** — กติกาเดียวกับ PDR/บรีฟที่คอมเมนต์ข้างล่างเล่าไว้:
        ตกด่านหลัง insert = ได้ใบร่างค้างที่ผู้ใช้ต้องมาลบเอง
     ⚠️ "กรอกครบไหม / ชื่อซ้ำกันเองไหม" อยู่ที่ `normalizeSurveyRequest` (ตรรกะล้วน)
        ส่วน "ของที่เลือกมีจริงและเป็นของลูกค้ารายเดียวกันไหม" ต้องอ่าน DB จึงอยู่ที่นี่ */
  let survey = null;
  if (kind === 'site_survey') {
    const parsed = normalizeSurveyRequest(shaped);
    if (parsed.error) return Response.json({ error: parsed.error }, { status: 400 });
    survey = parsed.value;
    /* ⭐ **ไซต์ต้องมีแถวจริงก่อนใบจะอ้างได้** — สถานที่ใหม่ถูกสร้างจากโมดัลใน *ฟอร์มใบนี้*
       (POST /api/service/sites) แล้วส่งกลับมาเป็น `siteId` ⇒ ที่อยู่/แผนที่/ผู้ติดต่อ/
       เวลาเข้า อยู่ในทะเบียน ไม่ถูกลอกมาแปะบน dept_requests อีกสิบช่อง (โรค pdr* 40 คอลัมน์)
       ⚠️ ด่าน "ไม่ได้เลือกสถานที่" อยู่ที่ `normalizeSurveySite` ที่เดียว — จอกับ route
          จึงพูดประโยคเดียวกัน */
  }

  const requestId = `DR-${randomUUID()}`;

  // ── สิ่งที่คำร้องผูก: มาจากแถวจริงเสมอ ไม่เชื่อ client ───────────────────
  //
  // ⭐ มติผู้ใช้ 2026-08-03 (รอบสอง) — แต่ละหัวข้อผูกไม่เหมือนกัน (ดู `needs` ใน
  // lib/master/requestTypes.js) · `requestShapeError` ตรวจแล้วว่า "เลือกครบไหม"
  // ตรงนี้ตรวจ "ของที่เลือกมีจริงและสัมพันธ์กันจริงไหม" ซึ่งต้องอ่าน DB
  //
  // ⭐ **บรีฟกลิ่นยึด SO เป็นหลัก** แล้ว derive ดีล/โครงการ/ลูกค้าจาก SO — ไม่ให้
  // เลือกซ้ำ เพราะเลือกสองที่แล้วขัดกันเองได้ (SO ของดีล A แต่เลือกดีล B)
  let salesOrderId = null;
  let scentCount = null;
  let dealId = body.dealId || null;

  // ⭐ **ขอเอกสารการเงินยึดใบเสนอราคา** (ม-ค) แล้ว derive ดีลจากใบ — รูปเดียวกับที่
  // บรีฟกลิ่นยึด SO เป๊ะ ๆ · `body.dealId` ที่ฟอร์มเติมไว้ให้ดูถูก **ทับทิ้ง** ตรงนี้
  // ไม่ใช่เอามาเทียบ (เชื่อ client เมื่อไรก็เปิดทางให้ใบเกาะดีลที่ไม่ใช่ของ QT)
  let billBaseAmount = null;
  let bill = null;
  let installmentSeq = null;
  if (requestNeedsRef(kind, 'quotation')) {
    const { data: qtRow, error: qtRowError } = await supabase
      .from('quotations')
      // ⚠️ ต้องมี `subtotal` ด้วย — ด่านใช้แยก "ให้ฟรี (ลดเต็ม)" ออกจาก "ใบยังไม่มีของ"
      .select('id, "dealId", status, "approvalStatus", "totalAmount", "subtotal", "paymentPlan", origin, "sourceSalesOrderId"')
      .eq('id', body.quotationId).maybeSingle();
    if (qtRowError) return Response.json({ error: qtRowError.message }, { status: 500 });
    if (!qtRow) return Response.json({ error: 'ไม่พบใบเสนอราคาที่เลือก' }, { status: 400 });
    // ด่านตัวเดียวกับที่ฟอร์มใช้กรองลิสต์ — ป้ายช่องกับของที่ผ่านจริงต้องตรงกันเสมอ
    const qtGate = billingQuotationError(qtRow);
    if (qtGate) return Response.json({ error: qtGate }, { status: 400 });
    /* ⭐ ใบค่าสรรพสามิต (ไม่มีดีล · mig 0414) ผูกคำร้องกับดีลของ SO ลูกค้าต้นทาง (มติเจ้าของ 29/10/2026) —
       ทีม/สิทธิ์/ลูกค้าของคำร้องเดินตามดีลนั้น เกณฑ์เดียวกับสิทธิ์ของใบ (`sourceDeal` ใน lib/scopedRow.js) */
    let qtDealId = qtRow.dealId || null;
    if (!qtDealId && isExciseOrder(qtRow) && qtRow.sourceSalesOrderId) {
      const { data: sourceDeals, error: sourceError } = await loadSourceDeals(supabase, [qtRow.sourceSalesOrderId]);
      if (sourceError) return Response.json({ error: sourceError.message }, { status: 500 });
      qtDealId = sourceDeals.get(qtRow.sourceSalesOrderId)?.id || null;
    }
    if (!qtDealId) {
      return Response.json({
        error: 'ใบเสนอราคานี้ไม่ได้ผูกดีล — ขอเอกสารการเงินจากใบนี้ไม่ได้',
      }, { status: 400 });
    }
    dealId = qtDealId;
    billBaseAmount = Number(qtRow.totalAmount);
    // ยอดที่ขอ — คิดจาก **ฐานของแถวจริง** ไม่ใช่ `billBaseAmount` ที่ฟอร์มแนบมา
    bill = resolveBillAmount({
      percent: body.billPercent, amount: body.billAmount, baseAmount: billBaseAmount,
    });
    if (bill.error) return Response.json({ error: bill.error }, { status: 400 });
    /* งวดที่เลือกจากแผนของ QT (mig 0413 · มติ 28/10) — ใช้ได้เฉพาะตอนยังไม่มีแถวงวด · ไม่ส่ง = ไม่ระบุงวด (มติข้อ 1)
       ⭐ แถวงวดเกิดเมื่อไร `ensureInstallments` ผูกให้ตามเลข (ณ ตอนนั้นเลขงวด = เลขในแผนนี้เป๊ะ)
       ⚠️ มีแถวงวดแล้ว = ต้องเลือกงวดจริง (`linkInstallmentId`) — เลขหลังปรับแผน/ออก Rev. ไม่ใช่เลขในแผน QT อีกต่อไป
       ⚠️ ส่ง `linkInstallmentId` มาด้วย = งวดจริงชนะ (เลขไม่ถูกใช้) */
    const seqInput = body.installmentSeq;
    if (seqInput !== undefined && seqInput !== null && seqInput !== '' && !String(body.linkInstallmentId || '').trim()) {
      const seq = Number(seqInput);
      const planRows = installmentsFromPaymentPlan(qtRow.paymentPlan, qtRow.totalAmount);
      if (!Number.isInteger(seq) || seq < 1 || seq > planRows.length) {
        return Response.json({ error: 'งวดที่เลือกไม่อยู่ในแผนการชำระของใบเสนอราคานี้' }, { status: 400 });
      }
      /* ใบสั่งขายที่ยังมีชีวิตของ QT นี้ — ⚠️ ห้าม maybeSingle: UNIQUE ของ quotationId ถอดตั้งแต่ 0161/0169 (สาย Rev. · ออกใหม่หลังยกเลิก)
         ⇒ QT ที่มีหลายใบได้ error แล้วตอบ 500 · ใบที่ยกเลิก/ถูกแทนไม่นับ (`isLiveSalesOrder` นิยามเดียวกับด่าน 0169) */
      const { data: soCandidates, error: soLookupError } = await supabase
        .from('sales_orders').select('id, "orderNumber", status, "supersededById"').eq('quotationId', qtRow.id).limit(50);
      if (soLookupError) return Response.json({ error: soLookupError.message }, { status: 500 });
      const soRow = (soCandidates || []).find(isLiveSalesOrder) || null;
      if (soRow) {
        const { data: soRows, error: soRowsError } = await supabase
          .from('sales_order_installments').select('id').eq('salesOrderId', soRow.id).limit(1);
        if (soRowsError) return Response.json({ error: soRowsError.message }, { status: 500 });
        if (soRows?.length) {
          return Response.json({
            error: `ใบเสนอราคานี้มีงวดชำระบนใบสั่งขาย ${soRow.orderNumber || ''} แล้ว — เลือกงวดจากใบสั่งขาย`,
          }, { status: 400 });
        }
      }
      installmentSeq = seq;
    }
  }

  if (requestNeedsRef(kind, 'salesOrder')) {
    const { data: soRow, error: soError } = await supabase
      // `revisedFromId` — เจ้าของเดินตามสาย Rev. (ม-164): ใบ Rev. ของ SO ที่มีคำร้องแล้วเปิดซ้ำไม่ได้
      .from('sales_orders').select('id, dealId, status, "orderNumber", "revisedFromId"').eq('id', body.salesOrderId).maybeSingle();
    if (soError) return Response.json({ error: soError.message }, { status: 500 });
    if (!soRow) return Response.json({ error: 'ไม่พบใบสั่งขายที่เลือก' }, { status: 400 });
    // ⭐ **ต้องอนุมัติแล้วเท่านั้น** (มติผู้ใช้) — ใบที่ยังรออนุมัติแปลว่าค่าบริการ
    // ออกแบบกลิ่นยังไม่ถูกตกลง · เริ่มงาน RD ก่อนแล้วใบไม่ผ่าน = ทำฟรี
    if (soRow.status !== 'approved') {
      return Response.json({
        error: 'ใบสั่งขายนี้ยังไม่อนุมัติ — เปิดคำร้องพัฒนากลิ่นได้เมื่อใบสั่งขายผ่านอนุมัติแล้ว',
      }, { status: 400 });
    }
    // ⭐ ต้องเป็นใบที่ขาย **บริการออกแบบกลิ่น** จริง — ป้ายบนฟอร์มเขียนไว้แบบนั้น
    // แต่ก่อนหน้านี้ไม่มีอะไรตรวจ ⇒ เปิดบรีฟบนใบขายสินค้าได้ (ใบเดียวบน prod ก็เป็น
    // ใบขายสินค้า) · ดู lib/requests/scentDesignOrders.js
    const { data: soLines, error: soLineError } = await supabase
      .from('sales_order_lines').select('qty, fgCode, description').eq('salesOrderId', soRow.id);
    if (soLineError) return Response.json({ error: soLineError.message }, { status: 500 });

    // ⭐ 1 SO : 1 PDR ตายตัว (มติผู้ใช้) — อยากได้เพิ่มต้องออกใบสั่งขายใหม่
    // 🐞 **ต้องกรอง `kind = 'scent_dev'` ตรงกับ `dept_requests_pdr_so_uk` (mig 0219)** —
    // หัวข้ออื่นอ้าง SO ได้ไม่จำกัด (ขอเอกสาร/ขอใบวางบิล · optionalRefs ม-88) · เดิมไม่กรอง
    // ⇒ SO ที่เคยขอเอกสาร FN ไว้เปิด PDR ไม่ได้ ("เปิดคำร้องไปแล้ว (เลขใบขอเอกสาร)")
    // ทั้งที่หน้า SO (กรอง kind แล้ว) บอกว่าเปิดได้ · อ้างสองใบขึ้นไป `maybeSingle` ยัง 500 อีกชั้น
    /* ⭐ ม-164 — เจ้าของมีสามทาง: SO หลัก (ดัชนี 0219) · SO ที่แนบอยู่กับคำร้องอื่น (mig 0436) · เป็น Rev. ของใบที่มีเจ้าของ
       ⇒ ถามตัวโหลดเดียวกับหน้า SO (`loadScentOrderOwners`) · trigger ของ 0436 เป็นด่านสุดท้ายที่ DB */
    let taken = null;
    let takenText = null;
    try {
      const { ownerById, ordersById } = await loadScentOrderOwners(supabase, [soRow]);
      taken = ownerById.get(soRow.id) || null;
      takenText = scentOrderTakenText(taken, { orderNumberOf: (soId) => ordersById.get(soId)?.orderNumber || null });
    } catch (takenError) {
      return Response.json({ error: takenError?.message || 'ตรวจคำร้องเดิมของใบสั่งขายไม่สำเร็จ' }, { status: 500 });
    }

    const gate = scentDesignOrderError({ ...soRow }, soLines || [], {
      usedByRequestNo: taken ? (taken.docNo || taken.requestId) : null,
      usedByText: takenText,
    });
    if (gate) return Response.json({ error: gate }, { status: 400 });

    salesOrderId = soRow.id;
    scentCount = scentCountForOrder(soLines || []);
    dealId = soRow.dealId || null;
    if (!dealId) {
      return Response.json({
        error: 'ใบสั่งขายนี้ไม่ได้ผูกดีล — เปิดบรีฟกลิ่นจากใบนี้ไม่ได้',
      }, { status: 400 });
    }
  }

  // ลูกค้าเติมจากดีล **ถ้าหัวข้อนี้ผูกดีล** — หัวข้อขอราคาไม่ผูกดีลแล้ว
  // (มติรอบสอง: กลิ่น/สูตรผูกลูกค้าอยู่แล้ว ใช้รอบไหนก็ได้ · วัสดุเป็นราคากลาง)
  let customerId = null;
  let customerName = null;
  // ทีมของดีลต้นทาง — ใช้เป็นทีมของคำร้องเมื่อคนเปิดไม่มีทีมของตัวเอง (ดูตอนเขียนแถว)
  let dealTeam = null;
  if (dealId) {
    const { data: dealRow, error: dealError } = await supabase
      .from('sales_deals').select('id, customerId, customerName, team')
      .eq('id', dealId).maybeSingle();
    if (dealError) return Response.json({ error: dealError.message }, { status: 500 });
    if (!dealRow) return Response.json({ error: 'ไม่พบดีลที่เลือก' }, { status: 400 });
    /* ⭐ **ไม่บังคับโครงการอีกต่อไป** (2026-08-24) — เหตุผลเดิมคือ "หมุดไทม์ไลน์ต้องมี
       โครงการจึงจะปักได้" ซึ่งไม่จริง: `requestsByStepKey` จับหมุดด้วย `stepKey` และใช้
       ดีลเป็นตัวกรอง ส่วนไทม์ไลน์ลอยบนดีลได้อยู่แล้ว (DL1 · lib/pm/status.js)
       ⇒ ด่าน "ต้องมีโครงการ" เหลือที่เดียวคือตอนปิด Won (quotations/[id]/accept)
       ซึ่งเป็นจุดที่ของจริงเริ่มเกาะโครงการ (SO → งานผลิต → ส่งของ)
       ⚠️ P3a (มติ 16/11 ⑩): เลิกก๊อป `projectId` จากดีลลงคำร้องใหม่ — โครงการเก็บเป็นประวัติ
       คำร้องเดิมยังถือค่าเดิมไว้อ่าน (ไม่ล้าง) */
    // ลูกค้ามาจากดีล ไม่ใช่จาก client — ปล่อยให้ส่งเองคือเปิดช่องให้ราคาเข้าทะเบียน
    // ใต้ชื่อลูกค้าที่ไม่ใช่เจ้าของดีล
    customerId = dealRow.customerId || null;
    customerName = dealRow.customerName || null;
    dealTeam = dealRow.team || null;
  }

  /* ⭐ ที่อยู่ลูกค้าบน IFRA / MSDS (ม-167 · mig 0440) — ผู้ขอเลือก 1 ที่อยู่ต่อใบ · ว่าง = ที่อยู่ออกเอกสารหลัก
     ต้องเป็นที่อยู่ของลูกค้าของใบ (ลูกค้า derive จากดีลแล้วข้างบน ไม่ใช่ค่าที่ client ส่ง)
     ⚠️ ตรวจก่อน insert (กฎ "ตรวจก่อนเขียน" ของ handler นี้) · หัวข้ออื่นส่งมา = ทิ้ง (ไม่มีความหมาย) */
  const customerAddressId = lineShape === 'document' ? (String(body.customerAddressId ?? '').trim() || null) : null;
  if (customerAddressId) {
    let addressCustomer;
    try {
      addressCustomer = await loadDocCustomerRow(supabase, customerId);
    } catch (e) {
      return Response.json({ error: e.message }, { status: 500 });
    }
    const addressError = docCustomerAddressError(addressCustomer, customerAddressId);
    if (addressError) return Response.json({ error: addressError }, { status: 400 });
  }

  // ── อ้างอิงเพิ่มแบบไม่บังคับ: QT · SO · FG (ม-88) ───────────────────────
  //
  // ⭐ มติผู้ใช้ 2026-08-08: "ใส่รายละเอียดที่เกี่ยวข้อง QT SO FG **(ถ้ามี)**" —
  // ว่างได้เสมอ · ส่งมาเมื่อไรตรวจสองข้อ: **ของมีจริง** และ **อยู่ดีลเดียวกัน**
  // (QT/SO ผูกดีล — อ้างข้ามดีลคือความขัดแย้งแบบเดียวกับที่บรีฟกลิ่นกันไว้)
  //
  // ⚠️ ไม่ใช่ด่านธุรกิจเต็มชุดของบรีฟกลิ่น (อนุมัติแล้ว · 1SO:1PDR) — ที่นี่แค่
  // "แนบป้ายอ้างอิงให้ตามกลับได้" ไม่ได้เปิดสิทธิ์อะไรจากใบที่อ้าง
  // ⚠️ หัวข้อที่ **ต้อง** อ้าง QT ผ่านด่านของตัวเองไปแล้วข้างบน (ม-ค) — เก็บค่าไว้
  // ตรงนี้ด้วย ไม่งั้นแถวจะบันทึกโดยไม่มี `quotationId` ทั้งที่เป็นต้นทางของทั้งใบ
  let quotationId = requestNeedsRef(kind, 'quotation') ? body.quotationId : null;
  /* ⚠️ **ตัวเดียวกับทางแก้ใบ** (`PATCH action: 'update'`) — ฟอร์มแก้กางช่อง QT/SO/FG
     ชุดเดียวกันนี้ (มติผู้ใช้ 2026-08-24 "หน้าแก้ต้องเหมือนหน้าสร้าง") ⇒ ด่านต้องเป็น
     ก้อนเดียว ไม่งั้นสร้างผ่านแต่แก้ไม่ผ่าน (หรือแย่กว่า: แก้ผ่านทั้งที่สร้างไม่ผ่าน) */
  const { patch: refPatch, error: refError } = await resolveOptionalRefs(supabase, kind, body, { dealId });
  if (refError) return Response.json({ error: refError }, { status: 400 });
  // `quotationId` ของหัวข้อที่ **ยึด QT เป็นต้นทาง** ถูกตั้งไปแล้วข้างบน — helper
  // ไม่แตะคีย์นั้น (มันคุมเฉพาะ "อ้างอิงเพิ่ม") จึงเขียนทับได้เฉพาะเมื่อ helper ตอบมา
  if (refPatch.quotationId !== undefined) quotationId = refPatch.quotationId;
  const optionalSalesOrderId = refPatch.salesOrderId ?? null;
  const refProduct = refPatch.productRefs?.length ? refPatch.productRefs : null;

  // หัวข้อขอราคา F/FB ไม่ผูกดีล → ลูกค้ามาจาก **กลิ่น/สูตร** ที่อ้างถึงแทน
  // (กลิ่นมี customerId NOT NULL เสมอ ตามมติ 9 — กลิ่นของลูกค้า A ใช้กับ B ไม่ได้)
  if (!customerId && (body.scentId || body.formulaId)) {
    const table = body.scentId ? 'scents' : 'formulas';
    const refId = body.scentId || body.formulaId;
    const { data: refRow } = await supabase
      .from(table).select('customerId, customerName').eq('id', refId).maybeSingle();
    customerId = refRow?.customerId || null;
    customerName = refRow?.customerName || null;
  }

  /* ── ของที่ใบประเมินอ้าง ต้องมีจริงและอยู่บ้านเดียวกัน ────────────────
     ⚠️ อยู่ **หลัง** ที่ `customerId` ถูก derive จากดีลแล้ว — ไม่งั้นด่าน "ไซต์ของลูกค้า
        รายอื่น" จะเทียบกับ null แล้วผ่านทุกใบ */
  let surveyZoneRows = null;
  if (survey) {
    // ⚠️ `requireCustomer` — ใบที่ไม่รู้ว่าเป็นของลูกค้าไหน ผูกสถานที่ไม่ได้
    const { site, error: siteError } = await loadSurveySite(
      supabase, survey.siteId, customerId, { requireCustomer: true },
    );
    if (siteError) return Response.json({ error: siteError }, { status: 400 });
    const existing = await loadSiteZones(supabase, site.id);
    // โซนเดิมที่เลือกมา ต้องเป็นของไซต์นี้จริง — id หลุดมาจากไซต์อื่นได้ถ้าเปลี่ยนไซต์กลางคัน
    const byId = new Map(existing.map((z) => [z.id, z]));
    for (const [index, zone] of survey.zones.entries()) {
      if (zone.zoneId && !byId.has(zone.zoneId)) {
        return Response.json({
          error: `พื้นที่รายการที่ ${index + 1}: ไม่ใช่พื้นที่ของสถานที่ ${site.code || site.id}`,
        }, { status: 400 });
      }
    }
    /* 🔴 ยามชื่อชนต้องยิงที่นี่ ไม่ใช่ปล่อยให้ unique index ของ mig 0297 ตีกลับ —
       error ดิบจาก Postgres ไม่บอกว่าต้องทำอะไรต่อ · ข้อความนี้บอกรหัส ZN ที่ชนด้วย */
    const clash = surveyZoneNameClash(survey.zones, existing);
    if (clash) return Response.json({ error: clash }, { status: 400 });

    /* 🔒 พื้นที่ที่มีใบสั่งวัดค้างอยู่แล้ว — จอปิดปุ่มให้แล้ว แต่ **จอที่โหลดไว้ก่อนหน้า
       ไม่รู้ว่าอีกคนเพิ่งเปิดใบไป** ⇒ ตรวจซ้ำตอนกดส่ง ไม่งั้นช่างได้ใบสั่งวัดพื้นที่
       เดียวกันสองใบแล้วไปเสียเที่ยว (ม็อก §12 เขียนกำกับไว้) */
    const picked = survey.zones.map((z) => z.zoneId).filter(Boolean);
    if (picked.length) {
      const locks = await loadZoneSurveyLocks(supabase, picked);
      const busy = surveyZoneBusyError(survey.zones, locks.rows, locks.requestsById);
      if (busy) return Response.json({ error: busy }, { status: 409 });
    }
    surveyZoneRows = { zones: survey.zones, existingZones: existing, site };
  }

  try {
    // 1) ชนิดขอราคา: ทุกรายการต้องมีวัสดุในทะเบียน — ของใหม่เข้าเป็นร่างรอ RD/PC รับ
    //
    // ⚠️ พัฒนาผลิตภัณฑ์ไม่มีวัสดุ — ป้ายชื่อ (`label`) เป็น snapshot ที่ derive จาก
    // **ทะเบียน** ไม่ใช่ค่าที่ client ส่งมา · แพตเทิร์นเดียวกับ productFormulaSnapshot
    // ปล่อยให้พิมพ์เองเมื่อไร จะได้ป้ายที่ไม่ตรงกับหมวด/กลิ่นที่แถวชี้อยู่จริง
    // ⚠️ **ตัวเดียวกับทางแก้ใบ** (`PATCH action: 'update'`) — ป้าย "หมวด · กลิ่น"
    // กับด่านกลิ่นข้ามลูกค้าอยู่ที่ `lib/requests/lineLabels.js` ที่เดียว · เขียนสอง
    // ที่เมื่อไรก็เพี้ยนกันเมื่อนั้น
    //
    // ⚠️ เดิมมีสาขาที่ **สร้างวัสดุร่างให้บรรทัดที่ยังไม่ผูกทะเบียน** (`ensureMaterial`)
    // ซึ่งเป็นของบรรทัดวัสดุล้วน ๆ · ถอดพร้อมหัวข้อขอราคาใน mig 0219 (มติ ม-28)
    const { items: resolved, error: labelError } = await resolveLineLabels(supabase, items, {
      lineShape, customerId,
    });
    // โยนเหมือนเดิม — ตกที่ catch ท้าย handler ซึ่งลบใบร่างที่เพิ่งสร้างทิ้งให้
    if (labelError) throw new Error(labelError);

    // ⭐ ส่วนหัว PDR (mig 0214) — 21 ช่องที่ฟอร์มถามตั้งแต่ตอนเปิดใบ
    //
    // ⚠️ **ตรวจก่อน insert เสมอ** — ตกลง DB ไปแล้วค่อยพังจะได้ใบร่างที่กินเลขไปแล้ว
    // (ยังไม่กินจริงตรงนี้ แต่ได้ใบเปล่าค้างที่ผู้ใช้ต้องมาลบเอง)
    // ⚠️ ปล่อยผ่านเฉพาะหัวข้อที่ประกาศธง — ส่ง `pdr` มากับหัวข้ออื่นคือของที่ไม่มี
    // ความหมาย ไม่ควรเงียบ ๆ เขียนลงคอลัมน์
    let pdrColumns = {};
    let briefRows = [];
    let targetRows = [];
    if (requestUsesPdr(subject)) {
      const { columns, error: pdrError } = normalizePdr(body.pdr);
      if (pdrError) return Response.json({ error: pdrError }, { status: 400 });
      pdrColumns = columns;

      // 🔴 **บรีฟต้องตรวจตรงนี้ ไม่ใช่หลัง insert หัวคำร้อง** (ผู้ใช้เจอเอง 2026-08-09)
      // เดิมด่านบรีฟอยู่หลังหัวถูกเขียนลง DB แล้ว ⇒ ตกด่าน = ตอบ 400 แต่**แถวคำร้อง
      // ค้างอยู่** · ผู้ใช้เห็นแต่ข้อความว่าบันทึกไม่สำเร็จ แล้วกดใหม่ก็เจอ "ใบสั่งขายนี้
      // เปิดคำร้องไปแล้ว" (กติกา 1 SO : 1 PDR) ⇒ **ใบสั่งขายใบนั้นใช้ไม่ได้อีกเลย**
      // ทั้งที่ยังไม่เคยเปิดสำเร็จสักครั้ง · คอมเมนต์เหนือ PDR เขียนกฎนี้ไว้แล้ว
      // ("ตรวจก่อน insert เสมอ") แต่บรีฟหลุดออกไปอยู่นอกกฎ
      // ⚠️ `scentCount` — ชื่อออปชันต้องตรงกับที่ `normalizeScentBriefs` อ่าน · เดิมส่ง
      // `expected` ซึ่งไม่มีใครอ่าน ⇒ เพดาน "บรีฟห้ามเกินจำนวนกลิ่นที่ขาย" ไม่เคยทำงาน
      /* ⭐ **บรีฟกลิ่นเฉพาะรูปทรงที่ประกาศ `pdrScents: 'briefs'`** (มติผู้ใช้ 2026-09-11) —
         พัฒนาสูตร NPD เลือกกลิ่นจากทะเบียนรายแถวสินค้าแทน · เดิมเรียกด่านบรีฟทุกใบ PDR
         ⇒ ใบ NPD ที่ไม่มีบรีฟตกที่ "ต้องมีบรีฟอย่างน้อย 1 ก้อน" เปิดไม่ได้เลย
         ⚠️ ส่งบรีฟมากับรูปทรงที่ไม่มีบรีฟ = ตีกลับ ไม่ใช่ทิ้งเงียบ ๆ (กติกาเดียวกับแถวรายการ
         ของ NPD ใน `requestShapeError`) */
      let briefs = [];
      if (requestUsesScentBriefs(subject)) {
        const checked = normalizeScentBriefs(body.briefs, { scentCount });
        if (checked.error) return Response.json({ error: checked.error }, { status: 400 });
        briefs = checked.briefs;
        /* ⭐ ม-164 PR-4 — กลิ่นตั้งต้นของบรีฟต้องเป็นของลูกค้าเจ้าของใบ (นิติบุคคล · แชร์ได้) — ตรวจก่อน insert (กฎข้างบน) */
        const sourceError = await briefSourceScentError(supabase, briefs, { customerId });
        if (sourceError) return Response.json({ error: sourceError }, { status: 400 });
      } else if (Array.isArray(body.briefs) && body.briefs.length) {
        return Response.json({
          error: 'รูปแบบงานนี้ไม่มีบรีฟกลิ่น — เลือกกลิ่นจากทะเบียนในรายการสินค้า (ข้อ 2.1) แทน',
        }, { status: 400 });
      }

      // ⭐ ข้อ 2.2/2.3 · ต้นทุน/ราคาขายรายสินค้า (mig 0229) — ตรวจก่อน insert เหมือน
      // บรีฟ ด้วยเหตุผลเดียวกันที่เขียนไว้ข้างบน (ตกด่านหลัง insert = ใบร่างค้างที่จอง
      // ใบสั่งขายไว้แล้ว)
      // ⚠️ ส่งหมวดจากข้อ 1.11 ของ *ใบเดียวกัน* เข้าไปด้วย — แถวที่อ้างหมวดนอกนั้น
      // แปลว่าฟอร์มกับใบไม่ตรงกัน ต้องถูกทัก ไม่ใช่เขียนลงเงียบ ๆ
      const { targets, error: targetError } = normalizePdrTargets(body.pdrTargets, {
        categoryCodes: pdrColumns.pdrProductKinds || [],
        pickScent: requestPdrRowsPickScent(subject),
      });
      if (targetError) return Response.json({ error: targetError }, { status: 400 });
      // ⚠️ กลิ่นข้ามลูกค้า/ร่าง/ถูกลบ — ตัวกรองบนจอไม่กันคนยิง API ตรง (มติ 9)
      // `customerId` derive จากดีลไปแล้วข้างบน ไม่ใช่ค่าที่ client ส่ง
      const { error: scentError } = await pdrTargetScentCheck(supabase, targets, { customerId });
      if (scentError) return Response.json({ error: scentError }, { status: 400 });
      targetRows = targets.map((t) => ({ ...t, id: `DPT-${randomUUID()}`, requestId }));
      briefRows = briefs.map((b) => ({
        id: `DRS-${randomUUID()}`,
        requestId,
        sortOrder: b.sortOrder,
        label: b.label,
        brief: b.brief,
        researchTopic: b.researchTopic,
        researchMode: b.researchMode,
        inspiration: b.inspiration,
        likedNotes: b.likedNotes,
        dislikedNotes: b.dislikedNotes,
        // ⛔ ไม่มี scentotypes/scentotypeNotes — 2.1.5 ถอดแล้ว (มติผู้ใช้ 2026-10-19) · คอลัมน์ใช้ค่าตั้งต้น
        performance: b.performance,
        // ม-164 PR-4 · mig 0436 — กลิ่นตั้งต้นที่บรีฟนี้ขอให้แก้ (ตรวจเจ้าของแล้วข้างบน)
        sourceScentId: b.sourceScentId || null,
      }));
    }

    /* ⭐ ม-164 PR-4 — "ต่อจากคำร้อง" (ใบเดิมปิดแล้ว/มีบรีฟใหม่) · ตรวจก่อน insert เหมือนบรีฟ (ตกด่านหลัง insert = ใบร่างค้างที่จอง SO)
       ลูกค้ามาจาก SO/ดีลที่ derive แล้ว ไม่ใช่ค่าที่ client ส่ง · หัวข้ออื่นส่งมา = ตีกลับ */
    let continuesRequestId = null;
    if (String(body.continuesRequestId ?? '').trim()) {
      const { error: continueError, prev } = await checkContinueTarget(supabase, {
        prevId: body.continuesRequestId, kind, customerId,
      });
      if (continueError) return Response.json({ error: continueError }, { status: 400 });
      continuesRequestId = prev.id;
    }

    // 2) หัวคำร้อง — stepKey มาจากชนิด ไม่ใช่จาก client (กันปักหมุดผิดขั้น)
    const { error: headError } = await supabase.from('dept_requests').insert({
      ...pdrColumns,
      id: requestId,
      kind,
      dept,
      status: 'draft',
      title: body.title ? String(body.title).trim().slice(0, 200) : null,
      body: body.body ? String(body.body).trim().slice(0, 4000) : null,
      urgent: !!body.urgent,
      urgentReason: body.urgent ? (body.urgentReason || null) : null,
      /* ⭐ ใบ PDR: **ระบบคำนวณด่วนเอง** (ฟอร์มใหม่ · มติเจ้าของ 17/12/2026 · `pdrUrgency.js`) — ทับค่าที่ส่งมา
         ด่วน = วันที่ต้องการรับงานเร็วกว่าวันมาตรฐานของประเภทงาน · ไม่มีสวิตช์ให้กดบนจอแล้ว */
      ...(requestUsesPdr(subject) ? pdrUrgencyColumns({
        scentSource: requestPdrScentSource(subject),
        jobType: pdrColumns.pdrRequestType || '',
        dueDate: shaped.requestedDueDate || '',
      }) : {}),
      dealId,
      // SO ของบรีฟกลิ่น (บังคับ+ด่านเต็ม) หรือ SO อ้างอิงของขอเอกสาร (ม-88) — ช่องเดียวกัน
      salesOrderId: salesOrderId || optionalSalesOrderId,
      ...(continuesRequestId ? { continuesRequestId } : {}),
      // ⚠️ ใส่คีย์เฉพาะเมื่ออ้างจริง — PostgREST ปฏิเสธ **ทั้งก้อน** เมื่อ body มี
      // คอลัมน์ที่ DB ยังไม่มี (mig 0225 ยังไม่รัน = ใบที่ไม่อ้าง QT ต้องยังเปิดได้)
      // บทเรียนเดียวกับ `productTypeId` ที่คอมเมนต์ล่างเล่าไว้
      ...(quotationId ? { quotationId } : {}),
      // ที่อยู่ลูกค้าของใบขอเอกสาร (ม-167 · mig 0440) — ใส่คีย์เฉพาะเมื่อเลือก เหตุผลเดียวกับบรรทัดบน
      ...(customerAddressId ? { customerAddressId } : {}),
      /* ใบยืนยันหน้างาน (งวด S5 · คอลัมน์จาก mig 0408) — ลิงก์ไปใบต้นทาง **เขียนตอนสร้างครั้งเดียว** ไม่มีทางแก้ทีหลัง
         ⚠️ ใส่คีย์เฉพาะใบยืนยัน ด้วยเหตุผลเดียวกับ `quotationId` บรรทัดบน — ใบปกติไม่พกคีย์นี้เลย */
      ...(confirmOf ? { surveyConfirmOfId: confirmOf.id } : {}),
      // ยอดที่ขอวางบิล (mig 0257) — ใส่คีย์เฉพาะหัวข้อที่ยึด QT ด้วยเหตุผลเดียวกับ
      // บรรทัดบน: migration ยังไม่รัน = หัวข้ออื่นต้องยังเปิดใบได้ตามปกติ
      ...(bill ? {
        billPercent: bill.percent,
        billAmount: bill.amount,
        billBaseAmount,
      } : {}),
      // งวดที่เลือกจากแผน QT (mig 0413) — ใส่คีย์เฉพาะเมื่อเลือก ด้วยเหตุผลเดียวกับสองบรรทัดบน (ใบอื่นต้องเปิดได้ระหว่างรอมิก)
      ...(installmentSeq ? { installmentSeq } : {}),
      // 🐞 เคยมี `productTypeId` ตรงนี้ — mig 0204 DROP คอลัมน์ทิ้งไปแล้วแต่ลืมถอด
      // ออกจาก insert ⇒ **เปิดคำร้องไม่ได้เลยทุกหัวข้อ** เพราะ PostgREST ปฏิเสธทั้ง
      // ก้อนเมื่อ body มีคอลัมน์ที่ไม่มีจริง (ไม่ใช่แค่เมินค่านั้นทิ้ง)
      // หมวดสินค้าย้ายไปอยู่ **รายแถว** (`dept_request_items.categoryCode` — 0204)
      stepKey: requestStepKey(kind),
      /* ⚠️ ใส่คีย์เฉพาะหัวข้อที่มีรูปแบบจริง — หัวข้ออื่นเก็บ null ไว้เฉย ๆ ก็ได้
         แต่ PostgREST ปฏิเสธ **ทั้งก้อน** ถ้า mig 0351 ยังไม่รัน (บทเรียน 0225
         ที่คอมเมนต์ข้างบนเล่าไว้) ⇒ ใบของหัวข้ออื่นต้องยังเปิดได้ระหว่างรอ migration */
      ...(variant ? { variant } : {}),
      scentId: body.scentId || null,
      formulaId: body.formulaId || null,
      customerId,
      customerName,
      // FG อ้างอิง (ม-88/ม-89) — snapshot อยู่ใน productRefs · คู่เดิม (productId/
      // productName) เก็บตัวแรกไว้ให้จอเก่าที่ยังอ่านช่องเดี่ยว
      ...(refProduct?.length ? { productRefs: refProduct } : {}),
      productId: refProduct?.[0]?.id || null,
      productName: refProduct?.[0]?.label || null,
      formulaCode: body.formulaCode || null,
      formulaName: body.formulaName || null,
      formulaDate: body.formulaDate || null,
      costingRequestId: body.costingRequestId || null,
      requestedById: user?.id ?? null,
      requestedByName: user?.name ?? null,
      requestedDueDate: shaped.requestedDueDate || null,
      /* ประเมินพื้นที่ (mig 0314) — สถานที่ที่จะเข้า + **เวลา** ที่อยากให้เข้า
         วันที่ยังเป็น `requestedDueDate` ตัวเดิม เปลี่ยนแค่ป้ายบนฟอร์ม
         ⚠️ ใส่คีย์เฉพาะหัวข้อนี้ ด้วยเหตุผลเดียวกับ `quotationId` ข้างบน */
      ...(survey ? {
        siteId: survey.siteId,
        requestedDueTime: survey.requestedDueTime,
        // วันที่อยากได้ **ผล** (mig 0368) — คนละวันกับ `requestedDueDate` ข้างบน
        requestedResultDate: survey.requestedResultDate,
      } : {}),
      /* ทีมเจ้าของคำร้อง — คนอยู่หลายทีมเลือกได้ว่าใบนี้เข้าคิวทีมไหน
         (ค่าที่ไม่ใช่ทีมของตัวเองไม่มีผล — ดู requestTeamFor)
         ⭐ คนที่ **ไม่มีทีมเลย** (admin/หัวหน้าฝ่ายขาย/RD/PC) เปิดใบแล้วเคยได้ team = null
         ⇒ ใบนั้นไม่โผล่ในคิวทีมไหนเลย เห็นได้แค่คิวของฝ่ายที่ต้องตอบกับตัวคนเปิดเอง
         ทั้งที่ใบส่วนใหญ่ของกลุ่มนี้เปิดคาดีลของทีมใดทีมหนึ่งอยู่แล้ว ⇒ ถอยไปใช้
         **ทีมของดีลต้นทาง** ซึ่งคือทีมที่ต้องตามงานใบนี้จริง (กติกาเดียวกับโครงการ:
         ขอบเขตเดินตามงาน ไม่ใช่ตามคนกด — mig 0253 / lib/pm/projectOwner.js)
         ⚠️ ไม่ผูกดีล + คนเปิดไม่มีทีม = null เหมือนเดิม (ไม่มีอะไรให้เดา และใบแบบนั้น
         เป็นงานระหว่างคนเปิดกับฝ่ายที่ตอบ ไม่ใช่งานของทีมขายทีมใดทีมหนึ่ง) */
      /* ⭐ ไม่ได้เลือกทีมมา (ฟอร์มส่ง team ว่าง) = **ทีมของดีลต้นทาง** ถ้าคนเปิดอยู่ทีมนั้น — ตรวจบัญชีสองทีม 26/11/2026:
         AE ODM+SV เปิดคำร้องคาดีล SV แล้วใบเข้าคิว ODM (ทีมหลัก) · จอโชว์ทีมตั้งต้นด้วยสูตรเดียวกัน
         (lib/requests/requestTeam.js) ⇒ สิ่งที่เห็นบนชิป = สิ่งที่บันทึก */
      team: requestTeamFor(user, { requested: body.team, dealTeam }),
      // ⚠️ เลิกเขียน `note` (มติผู้ใช้ 2026-08-03: "ไม่ต้องมีหมายเหตุ") — คำร้องมี
      // "รายละเอียด" (body) ที่ทำงานเดียวกันอยู่แล้ว สองช่องข้อความอิสระบนเรื่อง
      // เดียวทำให้คนเขียนต้องเดาว่าอะไรควรอยู่ช่องไหน และผู้ตอบต้องอ่านสองที่
      // · คอลัมน์ยังอยู่เพื่ออ่านของเก่า (หน้ารายละเอียดยังแสดงถ้ามีค่า) ไม่ DROP
    });
    if (headError) {
      // ฐานยังไม่รัน 0413 แต่ผู้ใช้เลือกงวดจากแผน QT — บอกให้รันมิก ไม่ใช่ 500 ภาษาอังกฤษ (ใบไม่ระบุงวดเปิดได้ตามปกติ)
      const schema = billingInstallmentSchemaError(headError);
      if (schema) return Response.json({ error: schema }, { status: 503 });
      throw headError;
    }

    /* ⭐ **ฝ่ายของคนเปิดใบ** (mig 0270) — ป้ายบนคิวเลิกใช้คำว่า "ฝ่าย"/"ผู้ขอ" ลอย ๆ
       แล้วพูดชื่อฝ่ายจริงทั้งสองฝั่ง ("รอ RD ตอบ" / "รอ SA ตอบ" · มติผู้ใช้ 2026-08-20)
       ⚠️ **เขียนแยกจาก insert หัว และกลืน error โดยตั้งใจ** — PostgREST ปฏิเสธทั้งก้อน
       เมื่อ body มีคอลัมน์ที่ DB ยังไม่มี ⇒ ยัดคีย์นี้ลง insert เมื่อไร รีโปที่ยังไม่ได้
       รัน mig 0270 จะ **เปิดคำร้องไม่ได้เลยสักใบ** (บทเรียนเดียวกับ mig 0258) ·
       ป้ายถอยไปใช้คำว่า "ผู้ขอ" ได้อยู่แล้วเมื่อค่านี้ว่าง */
    if (user?.department) {
      const { error: deptError } = await supabase.from('dept_requests')
        .update({ requesterDept: user.department }).eq('id', requestId);
      if (deptError) console.error('[requests] stamp requesterDept failed', deptError.message);
    }

    // 2.5) บรีฟรายกลิ่น — ชั้นกลางของโครงสามชั้น (mig 0213)
    //
    // ตรวจและประกอบแถวไปแล้วก่อน insert หัว (ดูเหตุผลที่นั่น) — เหลือแค่เขียนลงตาราง
    // ⚠️ ตารางแยกจาก dept_request_items โดยตั้งใจ (บรีฟไม่เดิน 5 ก้าว — ดู 0213)
    // 🐞 **ล้มแล้วต้องลบหัวทิ้งด้วย** — เดิมโยน error เปล่า ๆ ทิ้งใบร่างที่ไม่มีบรีฟ
    // ค้างไว้ · ใบร่างนั้นยังจองใบสั่งขายตามกติกา 1 SO : 1 PDR
    // (`lib/requests/scentDesignOrders.js`) ⇒ **เปิดใบใหม่จาก SO เดิมไม่ได้อีก**
    // และคนกดไม่รู้ด้วยซ้ำว่ามีใบค้าง เพราะหน้าจอเห็นแต่ error
    // ⚠️ ต้องทำเหมือนบล็อก `itemRows` ข้างล่างซึ่งลบหัวก่อนโยนอยู่แล้ว — ของสองก้อน
    // นี้อยู่ในธุรกรรมเดียวกันในความหมายของผู้ใช้ แต่ Supabase ไม่มี transaction ให้
    if (briefRows.length) {
      const { error: briefInsertError } = await supabase
        .from('dept_request_scents').insert(briefRows);
      if (briefInsertError) {
        await supabase.from('dept_requests').delete().eq('id', requestId);
        throw briefInsertError;
      }
    }

    // 2.1) แถวข้อ 2.2/2.3 — กติกาเดียวกับบรีฟทุกข้อ รวมถึงลบหัวทิ้งเมื่อล้ม
    if (targetRows.length) {
      const { error: targetInsertError } = await supabase
        .from('dept_request_pdr_targets').insert(targetRows);
      if (targetInsertError) {
        await supabase.from('dept_requests').delete().eq('id', requestId);
        throw targetInsertError;
      }
    }

    /* 2.2) พื้นที่ที่ต้องประเมิน — กติกาเดียวกับบรีฟ/เป้า รวมถึงลบหัวทิ้งเมื่อล้ม
       ⭐ แถวพวกนี้เป็นของ **ใบ** ยังไม่ใช่ของทะเบียน · พื้นที่ใหม่ได้รหัส ZN ตอนกดส่ง
          (`materializeSurveyZones`) ไม่ใช่ตอนนี้ — ร่างที่ถูกทิ้งต้องไม่กินเลข ZN */
    if (surveyZoneRows) {
      const { error: zoneError } = await insertSurveyZones(supabase, {
        requestId,
        zones: surveyZoneRows.zones,
        existingZones: surveyZoneRows.existingZones,
        /* ⭐ ใบที่ยื่นเป็นประเมินจากแบบ: ทุกพื้นที่เกิดมาจากแบบในคำสั่งเดียวกันนี้ (ไม่มีก้าวที่สอง) ·
           ใบลงหน้างานได้ `{}` = แถวเท่าเดิมทุกตัวอักษร (S4 A-2) */
        seed: surveyZoneSeedPatch(variant),
      });
      if (zoneError) {
        await supabase.from('dept_requests').delete().eq('id', requestId);
        throw zoneError;
      }
    }

    // 3) รายการ (เฉพาะหัวข้อที่มีบรรทัด) — ชั้นจำนวนถูกถอดใน mig 0219
    if (resolved.length) {
      // ⚠️ คอลัมน์ `lineKind` เป็น NOT NULL และไม่มี default (0204) — ต้องส่งเสมอ
      // ⚠️ แต่ละรูปร่างเก็บคนละคอลัมน์ ⇒ ประกอบแถวตามรูปร่าง ไม่ใช่ก้อนเดียวรวม
      const itemRows = resolved.map((item) => (isProductDev ? {
        id: `DRI-${randomUUID()}`,
        requestId,
        lineKind: 'product_dev',
        sortOrder: item.sortOrder,
        label: item.label,
        spec: item.spec,
        categoryCode: item.categoryCode,
        scentId: item.scentId,
        qty: item.qty,
        unit: item.unit,
      } : {
        id: `DRI-${randomUUID()}`,
        requestId,
        // เอกสารและใบวางบิลใช้โครงเดียวกัน ต่างที่ `lineKind` ซึ่ง normalize เติมมาแล้ว
        lineKind: item.lineKind,
        sortOrder: item.sortOrder,
        label: item.label,
        spec: item.spec,
        docType: item.docType,
        // FG ของบรรทัด MSDS / Spec Sheet (mig 0428 · P2b) — ตรวจแล้วที่ resolveLineLabels · ชนิดอื่น/ใบวางบิล = null
        productId: item.productId ?? null,
        // กลิ่นของบรรทัด IFRA (P3 · คอลัมน์เดิมของบรรทัด) — ตรวจแล้วที่ resolveLineLabels · ชนิดอื่น = null
        scentId: item.scentId ?? null,
        /* สูตร/ชื่อที่พิมพ์ของบรรทัด MSDS ที่ FG ยังไม่ผูก (ม-167 · mig 0440) — ตรวจแล้วที่ resolveLineLabels
           ⚠️ ใส่คีย์เฉพาะชุดคำศัพท์ที่มี (RD) — ใบวางบิลไม่พกคีย์ (normalize ไม่เติมให้) */
        ...('formulaId' in item ? { formulaId: item.formulaId ?? null, typedSubjectName: item.typedSubjectName ?? null } : {}),
      }));
      const { error: itemError } = await supabase.from('dept_request_items').insert(itemRows);
      if (itemError) {
        await supabase.from('dept_requests').delete().eq('id', requestId);
        throw itemError;
      }

    }

    /* 4) ผูกงวดชำระ (กำหนดวางบิล) — ปุ่ม "ขอใบวางบิลงวดนี้" บนการ์ดการชำระของ SO ส่ง
       `linkInstallmentId` มา ⇒ ผูกให้เลย ไม่ต้องย้อนไปกด "แนบคำร้องที่ขอไว้แล้ว" อีกรอบ
       (สัญญาณ "ขอแล้ว" ที่หยุดกระดิ่งก่อนวันวางบิลอ่านจากการผูกนี้ — ไม่ผูก = เตือนต่อทั้งที่ขอไปแล้ว)
       ⭐ **หลัง** ใบ+บรรทัดลงครบ — ผูกก่อนแล้ว rollback ข้างบนลบใบทิ้ง = งวดชี้ใบที่ไม่มีจริง
          และ **ก่อน** findRequest ⇒ คำตอบมี `linkedInstallment` ของงวดที่เพิ่งผูกแล้ว
       ⭐ ด่านทั้งชุด (งวดอยู่ใบที่อ้าง · QT เดียวกัน · สิทธิ์ salesplan:edit · ล็อกทั้งใบ · ไม่ใช่งวดยกมา/
          รับรองแล้ว/คืนเงินแล้ว/ผูกใบอื่นที่ยังมีชีวิตอยู่) อยู่ใน lib/requests/billingInstallmentLink.js
       🔴 **ผูกไม่ได้ต้องไม่ล้มการเปิดใบ** — ใบร่างเก็บแล้ว ตอบ error เมื่อไรคนกดซ้ำแล้วได้ใบซ้ำ
          ⇒ ตัวผูกไม่ throw · ตอบ 201 + `_warning` (lib/apiWarnings) · log อยู่ในตัวผูก
       ⚠️ `request:` ในก้อนนี้คือ **คำร้องที่เพิ่งสร้าง** ไม่ใช่ HTTP request ของ handler */
    const link = await linkNewBillingRequest(supabase, {
      user,
      request: { id: requestId, kind, quotationId, salesOrderId: salesOrderId || optionalSalesOrderId },
      installmentId: body.linkInstallmentId,
    });

    /* audit ของการเปิดใบเก็บแถวคำร้อง **หลังผูก** (มี installmentId) — ความจริงของลิงก์อยู่ที่แถวคำร้อง (mig 0413)
       · ตัวชี้ของงวดที่เปลี่ยน (`billingRequestId` · SQL ล็อกปรับแผนอ่าน) บอกในสรุป ไม่ต้องไล่เทียบเอง */
    const created = await findRequest(supabase, requestId);
    const linkedNote = link.installment
      ? ` · ผูกงวด ${link.installment.seq} ของ ${link.order?.orderNumber || ''}`
        + (link.pointers?.length ? ` (ตัวชี้งวด ${link.pointers.map((c) => `${c.before || 'ว่าง'} → ${c.after || 'ว่าง'}`).join(', ')})` : '')
      : installmentSeq ? ` · เลือกงวด ${installmentSeq} ของแผนใบเสนอราคา (ผูกเมื่อเกิดงวดบนใบสั่งขาย)` : '';
    await recordAudit({
      user, action: 'create', entityType: 'dept_request', entityId: requestId, after: created,
      // ใบยืนยันหน้างานต่อท้าย " · ใบยืนยันหน้างานของ {RQ}" — ตามกลับไปใบต้นทางได้จากสรุปบรรทัดเดียว · ผูกงวด (mig 0413) ต่อท้ายอีกชิ้น
      summary: `เปิดคำร้อง "${requestKindLabel(kind)}" ถึงฝ่าย ${dept} (ร่าง)${confirmOf ? surveyConfirmAuditSuffix(confirmOf) : ''}${linkedNote}`,
      request,
    });
    return Response.json(link.warning ? { ...created, _warning: link.warning } : created, { status: 201 });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
