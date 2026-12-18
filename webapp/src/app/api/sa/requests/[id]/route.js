// ── API คำร้องข้ามฝ่ายรายเรื่อง (mig 0173) ──────────────────────────────
// GET    : รายละเอียด (canViewRequests + **ต้องเป็นใบของตัวเอง/ของฝ่ายตน** — ดู
//          canReadRequestRow; เดิมด่านนี้ไม่ดูแถวเลย เปิดตรงด้วย id ได้ทุกใบ)
// PATCH  : submit (ผู้ขอ — ออกเลขตาม scope ของชนิด + แจ้ง space ฝ่าย + @mention)
//          reopen (ยังไม่จบ — ถอนตราปิดของฝั่งที่กดไปแล้ว) ·
//          acknowledge (RD/PC รับเรื่อง = ตัดรอบ) · commit-due (แจ้งกำหนดส่ง —
//          ก้าวแยกจากการรับเรื่อง) · answer (ชนิดที่ไม่มี
//          บรรทัด — ตอบเสร็จแล้ว) · close (ปิดเรื่อง) · cancel (ผู้ขอยกเลิก) ·
//          pdr-ref (ออกเลขที่เอกสาร PDR ย้อนหลังให้ใบที่รับเรื่องไปก่อน mig 0271) ·
//          pdr-ref-manual (RD กรอก/แก้เลขเองในช่วงเปลี่ยนผ่าน mig 0272) ·
//          assign (จัดคนระดับ **ใบ** mig 0230) · assign-brief (แจกผู้ปรุงระดับ
//          **กลิ่น** mig 0350 — เขียนตาราง dept_request_scents ไม่ใช่หัวใบ)
// DELETE : ร่างที่ยังไม่ส่ง (+ admin ?force=1 ผ่าน RPC)
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getCurrentUser } from '@/lib/authUser';
import { canBeServiceAssignee, canSendSurveyResult, canViewRequests } from '@/lib/permissions';
import {
  canForceDelete, cleanupRequestOrphans, isDryRun, isForceRequest, requestForcePreview,
} from '@/lib/forceDelete';
import { randomUUID } from 'crypto';
import { assignPatch, assignRequestError } from '@/lib/requests/assign';
import { canEditPdr, editPdrError } from '@/lib/requests/pdrEdit';
import { normalizePdr } from '@/lib/requests/pdr';
import { pdrChangeSummary, pdrTargetChangeLines } from '@/lib/requests/pdrChanges';
import { normalizePdrTargets, pdrTargetsSubmitError } from '@/lib/requests/pdrTargets';
import { pdrUrgencyColumns } from '@/lib/requests/pdrUrgency';
import { businessDayKey } from '@/lib/datePeriods';
import { pdrTargetKeep, pdrTargetScentCheck } from '@/lib/requests/pdrTargetScents';
import {
  npdSyncClosurePatch, npdWorkRowsEmpty, npdWorkRowsError, npdWorkRowsScentError, npdWorkRowsSummary,
  planNpdWorkRows,
} from '@/lib/requests/npdWorkRows';
import { applyNpdWorkRows } from '@/lib/requests/npdWorkRowsApply';
import { npdUncoveredError } from '@/lib/requests/npdPairs';
import { requestProgress } from '@/lib/requests/stages';
import { categoryLabel } from '@/lib/master/categoryOf';
import { requestedLabel } from '@/lib/requests/rowLabel';
import { PDR_SIGNER_FIELDS, pdrArtworkError } from '@/lib/requests/pdrFields';
import {
  assignPdrRefNo, issuesPdrRefNoOnAcknowledge, normalizePdrRefNo, pdrRefManualError,
  pdrRefNoError,
} from '@/lib/requests/pdrRefNo';
import { listAttachments, purgeAttachments } from '@/lib/master/attachments';
import { normalizeScentBriefs, scentBriefNameError } from '@/lib/requests/scentBriefs';
import {
  acknowledgeRequestError, commitDueRequestError, rescheduleRequestError,
  bounceRequestError, answerRequestError, canAnswerRequest, canAssignBriefPerfumer, canManageRequest,
  canReadRequestRow, cancelRequestError, closeOutcomeError, closeRequestError, closeUnassessedError,
  assignRequestDocNo, deleteRequestError, requestGuardMessage, submitRequestError,
} from '@/lib/deptRequests';
import { briefBoard } from '@/lib/requests/briefBoard';
import { assignBriefPerfumerError, briefPerfumerPatch } from '@/lib/requests/briefPerfumer';
import {
  requestLineShape, requestUsesItems, requestUsesPdr, requestKindLabel, requestNeedsRef,
  requestPdrRowsPickScent, requestPdrScentSource, requestUsesDeliveredRows, requestUsesScentBriefs,
  requestVariantKey, requestVariantLabel,
  requestShapeError,
  requestResultDateOnly, requestRequiredFileCount, requestRequiredFiles, requestSubmitGapsError,
  requestVariantFieldLabel, requestCloseNeedsSoConfirm,
} from '@/lib/master/requestTypes';
import {
  closureStatus, reopenRequestError, reopenWaitClearPatch, reopenWaitSideError, requestClosure,
} from '@/lib/requests/closure';
import { requestActorSide, requestSideText, requestWaitLabel } from '@/lib/requests/replyTurn';
import { genericAnswerError } from '@/lib/requests/answerVia';
import { requestEditError, requestEditPatch } from '@/lib/requests/requestEdit';
import {
  requestEditVariant, requestVariantSideLock, requestVariantSwitchError,
} from '@/lib/requests/variantSwitch';
import {
  lineDiffIsEmpty, lineShapeEditable, requestLineDiff, requestLineEditError,
} from '@/lib/requests/requestLineEdit';
import { normalizeLinesFor } from '@/lib/requests/kinds/lineShapes';
import { resolveLineLabels } from '@/lib/requests/lineLabels';
import { docCustomerAddressError, docCustomerSubmitError, requestNeedsDocCustomer } from '@/lib/requests/docCustomer';
import { attachDocLineSubjects, loadDocCustomerRow, loadDocCustomerView } from '@/lib/requests/docRequestContextAdmin';
import { resolveOptionalRefs } from '@/lib/requests/optionalRefs';
import { resolveBillAmount } from '@/lib/requests/billingQuotations';
import { isScentRegistrar } from '@/lib/master/scents';
import { createScent, findScentShared, rowPricePlanLive } from '@/lib/master/scentFormulaAdmin';
import { attachShares } from '@/lib/master/registrySharesAdmin';
import { scentUsableByCustomer } from '@/lib/master/registryShares';
import { isConfirmedOpenRow } from '@/lib/requests/rowStage';
import { REQUEST_OPEN_STATUSES } from '@/lib/requests/statuses';
import { findRequest } from '@/lib/materialPricesAdmin';
import { businessDate } from '@/lib/businessDate';
import { attachRegistryLinks, registryIdsFromItems } from '@/lib/requests/registryLinks';
import { loadUserDirectory } from '@/lib/usersRepo';
import { toHHMM } from '@/lib/service/sites';
import {
  normalizeSurveyCommittedResult, normalizeSurveyRequestedResult, normalizeSurveyTime,
} from '@/lib/service/surveyRequest';
import { loadSurveySite, loadSurveyZones, materializeSurveyZones } from '@/lib/service/surveyRepo';
import { surveyNeedsVisit } from '@/lib/service/surveyMethod';
import { surveyDrawingMethodEnabled } from '@/lib/service/surveyDrawingFlag';
import {
  SURVEY_RESEED_ASSESSED_ERROR, SURVEY_RESEED_MISMATCH_ERROR, surveyVariantRefusal,
} from '@/lib/service/surveyIntake';
import { reseedSurveyZoneMethods } from '@/lib/service/surveyIntakeSeed';
import { surveyDeskReadyTitle } from '@/lib/service/surveyMethodSwitch';
import { notifySurveyDeskReady } from '@/lib/service/surveyMethodNotify';
import { loadSurveyRequestExtras } from '@/lib/service/surveyRequestExtras';
/* ใบยืนยันหน้างาน (ประเมินจากแบบ งวด S5 กลุ่ม B) — ทุกการอ่าน/เขียนฐานของงวดอยู่ที่ `surveyConfirmRepo` (ไม่ throw) ·
   ทุกประโยคอยู่ที่ `surveyConfirmLink` · ตัวอ่านดึงโมดูลกระดาษได้แค่คู่เบา (`surveyReportRows` + `surveyReportState`) เหมือนไฟล์นี้ */
import {
  appendSurveyConfirmLines, loadSurveyConfirmContext, loadSurveyConfirmLink, loadSurveyConfirmOriginal,
} from '@/lib/service/surveyConfirmRepo';
import {
  SURVEY_CONFIRM_VARIANT_ERROR, surveyConfirmEndedText, surveyConfirmOpenedText, surveyConfirmPlan,
  surveyConfirmSubmitMismatch, surveyConfirmZoneStates,
} from '@/lib/service/surveyConfirmLink';
/* ⚠️ เอกสารประเมิน (mig 0401): import ได้เฉพาะตัวอ่านแถว (`surveyReportRows`) — เส้นนี้เป็นของคำร้อง **ทุกหัวข้อ**
   ⇒ ห้ามลาก sharp / chromium / ตัวเรนเดอร์เข้ามาที่หัวไฟล์ (สเปก PR-2 มติ 24 · ด่าน `check-doc-tracing.mjs`) */
import { surveyDocumentSummary, surveyReportVoided } from '@/lib/service/surveyReportRows';
import {
  SURVEY_DESK_COMMIT_FORBIDDEN, SURVEY_DESK_FLIPPED_NO_VISIT, SURVEY_DESK_RESCHEDULE_FORBIDDEN,
  SURVEY_DESK_RESCHEDULE_REASON_ERROR, createSurveyVisit, findSurveyVisit, moveSurveyVisit, surveyDeskCommitPatch, surveyDeskCommitSummary,
  surveyDeskReschedulePatch, surveyDeskRescheduleSummary, surveyDeskResultDate, surveyScheduleError,
} from '@/lib/service/surveyVisit';
import { REQUEST_SLOT_VISIT_STATES } from '@/lib/service/visitStatus';
import { syncCostingPricingStatus } from '@/lib/costingAdmin';
import { appendRequestEvent } from '@/lib/sales/documentThread';
import { sanitizeMentions } from '@/lib/master/mentions';
import { purgeUpdates } from '@/lib/master/updates';
import { recordAudit } from '@/lib/audit';
import { releaseScentOrderLinks } from '@/lib/requests/scentOrderAttachAdmin';
import { briefSourceScentError, checkContinueTarget, loadContinueRefs } from '@/lib/requests/scentContinueAdmin';
import { briefSourceMissingError } from '@/lib/requests/scentContinue';
import { cancelCleanupSummary, cleanupCancelledSurveyZones } from '@/lib/service/surveyCancelCleanup';
import { scentRef } from '@/lib/master/registryLabel';

export const dynamic = 'force-dynamic';

/* ── ใบประเมินที่ประเมินจากแบบทั้งใบ: "คำสัญญา" ที่ด่านแจ้งวัน / เลื่อนวันเทียบ คือ **วันส่งผล** (งวด S2a) ─────────────
   ด่านกลาง (`commitDueRequestError` · `rescheduleRequestError`) อ่าน `committedDueDate` — แต่ใบที่กลายเป็นงานโต๊ะเพราะ
   **ตัดพื้นที่ลงหน้างานสุดท้าย** ยังถือ **วันนัดเก่า** อยู่ในคอลัมน์นั้น (การตัดไม่แตะวันบนใบ)
   🐞 เทียบกับวันนัดเก่า = เลื่อนวันส่งผลไปตรงกับวันนัดเก่าโดนตอบ "วันเดิมกับที่แจ้งไว้แล้ว" ส่วนเลื่อนไป "วันส่งผลเดิม" กลับผ่าน
   ⇒ ส่งสำเนาที่ `committedDueDate` = วันส่งผล ให้ด่าน **เฉพาะใบที่ถือครบทั้งสองวัน**
   🔴 ใบที่ขาดวันใดวันหนึ่งส่งแถวเดิม — ปุ่มบนหน้าคำร้องเลือกจาก `committedDueDate` ตัวจริง (`requestAwaitingDue`):
      · มีวันนัดเก่า ไม่มีวันส่งผล (ลงคิวก่อนวันส่งผลบังคับ · mig 0368) = หน้าโชว์ "เลื่อนวัน" ⇒ ด่านต้องยังเห็นว่าใบแจ้งวันแล้ว
        (แล้ว `surveyDeskReschedulePatch` เขียนครบทั้งสองวัน)
      · ไม่มีวันบนใบ แต่ยังมีวันส่งผล (นัดเข้าไม่ได้ ใบถอยขั้นก่อนกลายเป็นงานโต๊ะ — `surveyStepBack` ล้างแค่วันนัด) = หน้าโชว์
        "รับปากวันส่งผล" ⇒ ด่านต้องยังเห็นว่าใบยังไม่ได้แจ้งวัน
      แทนค่าในสองกรณีนี้ = server ตอบให้ไปกดปุ่มที่หน้าไม่ได้โชว์ (ทางตัน) */
const deskDueBasis = (before) => (before?.committedResultDate && before?.committedDueDate
  ? { ...before, committedDueDate: before.committedResultDate }
  : before);

/* ── ใบยืนยันหน้างาน (ประเมินจากแบบ งวด S5 กลุ่ม B) ─────────────────────────────────────────────────────
   ⭐ ใบยืนยันคือคำร้องประเมินพื้นที่ธรรมดาที่มี `surveyConfirmOfId` (เขียนครั้งเดียวตอนสร้างร่าง) — ชีวิตของลิงก์อยู่ในไฟล์นี้สามจุด:
      ด่านตอนยื่น (`surveyConfirmSubmitGate`) · ล็อกวิธีประเมินใน `update` (N25) · บรรทัดบนเธรดของใบต้นทางหลัง action สำเร็จ
   🔴 ไม่มีการปฏิเสธใหม่ของ "ยังไม่จบ" / ยกเลิก / ปิดโดยไม่ได้ประเมิน — ใบยืนยันแค่เขียนบรรทัดตามหลัง (แผน §2 แถว 29) */
const SURVEY_CONFIRM_HOOK_ACTIONS = new Set(['submit', 'cancel', 'close-unassessed', 'reopen']);

/**
 * ด่านตอนยื่นของร่างใบยืนยันหน้างาน (B-2) — `{ refusal, original }` · `refusal` = `{ status, error }` หรือ null (ผ่าน)
 * 🔴 **อ่านพัง = 500 เสมอ** (F4) — ไม่ใช่ "ลิงก์ลอย": ปล่อยผ่านเป็นใบธรรมดา = ข้ามทั้ง N2 · N3 · N11 (ด่านล็อกพื้นที่ตัวเดียว
    ตอนยื่น — V2) · N6 · N25 · ลิงก์ลอยคือ `original === null` ที่อ่านสำเร็จเท่านั้น ⇒ ส่งเป็นใบธรรมดา ไม่มีด่าน ไม่มีบรรทัดเธรด
 * ⚠️ ไม่เรียก `loadZoneSurveyLocks` / `surveyZoneBusyError` — แผนแถว 6 (`stage: 'submit'` + `selfId`) อ่านแถวชุดเดียวกันแล้ว
 * ⚠️ ไม่เขียนอะไร — ผู้เรียกวางไว้ก่อนตัวตั้งวิธีของ S4 และ `materializeSurveyZones` ⇒ ตีกลับ/500 แล้วแถวพื้นที่ไม่ถูกแตะ
 */
async function surveyConfirmSubmitGate(supabase, { id, before }) {
  const { original, error } = await loadSurveyConfirmOriginal(supabase, before.surveyConfirmOfId);
  if (error) return { refusal: { status: 500, error }, original: null };
  if (!original) {
    console.error('[surveyConfirm] ใบต้นทางหาย — ส่งเป็นใบประเมินธรรมดา', id, before.surveyConfirmOfId);
    return { refusal: null, original: null };
  }
  const ctx = await loadSurveyConfirmContext(supabase, original);
  if (ctx.error) return { refusal: { status: 500, error: ctx.error }, original };
  const plan = surveyConfirmPlan({ original, ...ctx, selfId: id, stage: 'submit' });
  if (!plan.ok) return { refusal: { status: plan.status || 409, error: plan.error }, original };
  const mismatch = surveyConfirmSubmitMismatch(plan, before, original);
  if (mismatch) return { refusal: { status: 409, error: mismatch }, original };
  return { refusal: null, original };
}

/**
 * บรรทัดบนเธรดของใบต้นทาง หลัง action ของใบยืนยันสำเร็จแล้ว (B-2 opened · B-3 cancel / close-unassessed · B-4 reopen)
 * ⭐ best effort (V9) — เขียนพลาดแค่ลง log: ไม่มีอะไรอ่านบรรทัดพวกนี้ (แบนเนอร์ · ทะเบียน · ทุกด่าน คิดจากแถว)
 * 🔴 ผู้เรียกห่อ try/catch และวางไว้ **หลัง** audit + เหตุการณ์ของ route (F13) — โยนตรงนี้ต้องไม่กลายเป็น 500 ของ action ที่ commit แล้ว
 * @param known ใบต้นทางที่ด่านตอนยื่นอ่านไว้แล้ว (เฉพาะ submit · null = ลิงก์ลอย ⇒ ไม่เขียน)
 */
async function surveyConfirmAfterAction(supabase, { id, action, before, after, known, nowIso, reason, user }) {
  const child = after || before;
  const log = (what, error) => console.error('[surveyConfirm]', what, id, before.surveyConfirmOfId, action, error || '');
  let original = known;
  let line = null;
  let key = null;
  let event = action;
  let onlyIfKeyPrefix = null;

  if (action === 'submit') {
    if (!original) return;
    line = surveyConfirmOpenedText(child);
    key = `opened:${id}`;
    event = 'opened';
  } else {
    // ร่างที่ไม่เคยส่ง ไม่มีอะไรบอกใบต้นทาง · "ยังไม่จบ" ของใบที่ยังไม่เคยตอบ ไม่มีผลอะไรให้ถอน
    if ((action === 'cancel' || action === 'close-unassessed') && !before.submittedAt) return;
    if (action === 'reopen' && !before.answeredAt) return;
    const read = await loadSurveyConfirmOriginal(supabase, before.surveyConfirmOfId);
    if (read.error) return log('อ่านใบต้นทางไม่สำเร็จ — ไม่เขียนบรรทัด', read.error);
    original = read.original;
    if (!original) return;
    if (action === 'reopen') {
      line = surveyConfirmEndedText(child, 'reopened');
      key = `ended:${id}:reopened:${nowIso}`;
      event = 'reopened';
      // R12 — ถอนได้เฉพาะผลที่เคยประกาศบนเธรดของใบต้นทาง (ทาง O17 · ลิงก์ลอย = ไม่เคยประกาศ ⇒ ไม่เขียน)
      onlyIfKeyPrefix = `sent:${id}:`;
    } else {
      /* หาง "— พื้นที่ยังรอยืนยันหน้างาน" เมื่อพื้นที่ที่ไม่ถูกตัดของใบนี้อย่างน้อยหนึ่งยังรออยู่ที่ใบต้นทาง
         ⚠️ อ่านบริบทไม่ได้ = ไม่มีหาง (ไม่อ้างสิ่งที่พิสูจน์ไม่ได้) */
      let stillAwaiting = false;
      const ctx = await loadSurveyConfirmContext(supabase, original);
      if (ctx.error) {
        log('อ่านบริบทของใบต้นทางไม่สำเร็จ — เขียนโดยไม่มีหาง', ctx.error);
      } else {
        const awaiting = new Set(surveyConfirmZoneStates({ request: original, ...ctx }).awaiting.map((r) => r.zoneId));
        stillAwaiting = (Array.isArray(before.surveyZones) ? before.surveyZones : [])
          .some((z) => z && z.status !== 'cut' && z.zoneId && awaiting.has(z.zoneId));
      }
      line = surveyConfirmEndedText(child, action, { reason: reason || '', stillAwaiting });
      key = `ended:${id}:${action}:${nowIso}`;
    }
  }

  const res = await appendSurveyConfirmLines(supabase, {
    originalId: original.id, key, event, child, lines: [line], user, onlyIfKeyPrefix,
  });
  if (res.error) log('เขียนบรรทัดบนเธรดของใบต้นทางไม่สำเร็จ', res.error);
}

// ── เติมค่าสดของทะเบียนให้แถวคำร้อง ──────────────────────────────────────
// ⚠️ สอง query ต่อใบ (กลิ่น + สูตร) และยิงเฉพาะเมื่อมีแถวที่ผูกจริง — ใบสอบถาม/
// ขอเอกสารไม่มีลิงก์เลย จึงไม่ต้องจ่ายอะไรเพิ่ม
async function withRegistryLinks(supabase, items = []) {
  const { scentIds, formulaIds } = registryIdsFromItems(items);
  if (!scentIds.length && !formulaIds.length) return items;
  const [scentRes, formulaRes] = await Promise.all([
    scentIds.length
      ? supabase.from('scents').select('id, code, name, status, "producedAt"').in('id', scentIds)
      : Promise.resolve({ data: [] }),
    formulaIds.length
      ? supabase.from('formulas').select('id, code, name, status, "formulaDate", "categoryCode", "ingredientList"').in('id', formulaIds)
      : Promise.resolve({ data: [] }),
  ]);
  return attachRegistryLinks(items, {
    scents: scentRes.data || [],
    formulas: formulaRes.data || [],
  });
}

// ผลลัพธ์ของบรีฟกลิ่นตอนปิดเรื่อง → id ของกลิ่นในทะเบียน (หรือ null ถ้า "ไม่ได้กลิ่น")
//
// สร้างใหม่ใช้กติกาเดียวกับหน้าทะเบียนเป๊ะ ๆ ผ่าน `createScent`: RD ที่ใส่รหัสมาด้วย
// = เข้าทะเบียนเลย (`developing`) · คนอื่นหรือ RD ที่ยังไม่มีรหัส = ร่างรอ RD รับ
// ห้ามเขียน insert เองที่นี่ ไม่งั้นกฎสองชุดจะเพี้ยนหากันเหมือนที่ AGENTS.md เตือน
async function resolveScentOutcome(supabase, request, outcome, user) {
  if (request?.scentId) return { scentId: request.scentId };
  if (!outcome || outcome.mode === 'none') return null;

  if (outcome.mode === 'link') {
    let data;
    try {
      data = await findScentShared(supabase, outcome.scentId);
    } catch (e) {
      return { error: e.message };
    }
    if (!data) return { error: 'ไม่พบกลิ่นที่เลือก' };
    // มติ 9: กลิ่นของลูกค้า A ใช้กับ B ไม่ได้ — ยกเว้นที่ RD แชร์ให้ B แล้ว (ม-150)
    if (request.customerId && !scentUsableByCustomer(data, request.customerId)) {
      return { error: 'กลิ่นนี้เป็นของลูกค้ารายอื่น ผูกกับคำร้องนี้ไม่ได้ (ให้ RD แชร์กลิ่นนี้ให้ลูกค้ารายนี้ก่อน)' };
    }
    return { scentId: data.id };
  }

  const accepted = isScentRegistrar(user) && !!String(outcome.code ?? '').trim();
  try {
    const scent = await createScent(supabase, {
      name: outcome.scentName,
      code: accepted ? outcome.code : undefined,
      customerId: request.customerId,
      customerName: request.customerName,
      dealId: request.dealId || null,
      note: outcome.note || null,
    }, user, { accepted });
    return { scentId: scent.id, created: true };
  } catch (e) {
    // ชื่อซ้ำในลูกค้าเดียวกัน ฯลฯ = เรื่องที่ผู้ใช้แก้เองได้ ไม่ใช่ 500
    return { error: e.message };
  }
}

export async function GET(request, { params }) {
  try {
    const user = await getCurrentUser();
    if (!canViewRequests(user)) return Response.json({ error: 'forbidden' }, { status: 403 });
    const { id } = await params;
    const row = await findRequest(getSupabaseAdmin(), id);
    if (!row) return Response.json({ error: 'ไม่พบคำร้อง' }, { status: 404 });
    // ⭐ ค่าสดจากทะเบียนกลิ่น/สูตร (มติผู้ใช้ 2026-08-18) — แถวคำร้องเก็บแต่ id
    // ส่วนชื่อ/รหัสที่โชว์ต้องมาจากทะเบียนเสมอ ดู `lib/requests/registryLinks.js`
    // ⚠️ เติม **เฉพาะหน้ารายละเอียด** ไม่ใช่ใน `findRequest` — คิวโหลดทีละหลายสิบใบ
    // การเพิ่ม query ให้ทุกใบเพื่อค่าที่คิวไม่ได้โชว์คือจ่ายฟรี
    row.items = await withRegistryLinks(getSupabaseAdmin(), row.items);
    /* ⭐ สูตรระดับใบ (ใบขอราคาสูตร) — หัวใบโชว์ "PF · ชื่อ · วันที่" (มติเจ้าของ 13/11/2026) ⇒ อ่านสดจากทะเบียน
       ใบเก็บแค่รหัส/ชื่อตอนเปิด ไม่มีวันที่ · อ่านพัง/ไม่เจอ = null (หัวใบถอยไปใช้รหัส/ชื่อบนใบ ขีดแทนวันที่) */
    if (row.formulaId) {
      const { data: formula } = await getSupabaseAdmin()
        .from('formulas').select('id, code, name, "formulaDate"').eq('id', row.formulaId).maybeSingle();
      row.refRequestFormula = formula || null;
    }
    // ด่านรายแถว — ให้ตรงกับที่ GET /api/sa/requests กรองไว้อยู่แล้ว ไม่งั้นรายการ
    // ซ่อนใบของคนอื่น แต่เปิดตรงด้วย id อ่านได้หมด (id หลุดทางลิงก์แจ้งเตือน/ /go/)
    if (!canReadRequestRow(user, row)) {
      return Response.json(
        { error: 'คำร้องนี้ไม่ใช่ของคุณ และไม่ได้ส่งถึงฝ่ายของคุณ' },
        { status: 403 },
      );
    }
    /* ⭐ ช่องราคาของแถวที่รอใส่ราคา — คิดจากทะเบียนสด ตัวเดียวกับ POST ขั้นราคา (`rowPricePlanLive` · รีวิว ม-148 รอบสาม)
       · `priceBlocker` = เหตุที่ไม่มีช่องให้ใส่ (หัวน้ำหอมที่กลิ่นใช้ไม่ได้ · ยังไม่ผูก) — โมดัลโชว์แทนช่องราคา
       ⚠️ ด่านชุดเดียวกับ POST (รีวิวรอบสี่): หลังด่านอ่าน · ใบเปิดอยู่ · คนดูตอบราคาได้ — คนอื่นไม่มีวันเปิดโมดัล
       ⚠️ ยิงขนานกัน ไม่ใช่ทีละแถว · อ่านพัง = ไม่ติด (โมดัลถอยไปคิดจากแถว · API ตัดสินจริงอยู่ดี) */
    if (REQUEST_OPEN_STATUSES.includes(row.status) && canAnswerRequest(user, row)) {
      // ม-159 — แถวที่รอ Ingredient List (ใส่ราคาแล้ว) ต้องได้แผนด้วย ⇒ ปุ่ม "ใส่ Ingredient List" รู้ว่าสูตรมีค่าอะไรอยู่
      await Promise.all((row.items || []).filter(isConfirmedOpenRow).map(async (item) => {
        const plan = await rowPricePlanLive(getSupabaseAdmin(), item).catch(() => null);
        // `ingredientPlan` (ม-158) — Ingredient List ของสูตรที่แถวผูก บังคับในโมดัลเดียวกัน · ตัวคิดเดียวกับ POST
        if (plan) { item.priceSlots = plan.slots; item.priceBlocker = plan.blocker; item.ingredientPlan = plan.ingredient; }
      }));
    }
    /* ⭐ **งานประเมินบนหน้าคำร้อง** (หน้าคำร้องแบบไทม์ไลน์ · มติเจ้าของ 25/09) — รูปรายพื้นที่ ·
       การดึงกลับ · การส่งกลับให้ช่างแก้ · ภาระของไซต์ ⇒ จอเล่าได้ว่าวัดไปกี่พื้นที่ ขาดอะไร ใครถือตา
       ⚠️ **หลังด่านอ่านรายแถว** เสมอ (คนที่ไม่ผ่านด่านไม่ต้องจ่ายค่าอ่าน) · เฉพาะหน้ารายละเอียด ไม่ใช่
          ใน `findRequest` ซึ่งถูกเรียกทุกครั้งที่ PATCH (กติกาเดียวกับ `withRegistryLinks` ข้างบน)
       ⚠️ อ่านพลาดไม่ล้มหน้า — ตัวโหลดปัก `surveyUnknown` ให้จอเขียน "ไม่ทราบ"

       ⭐ **เอกสารประเมินของใบ** (mig 0401 · สเปก PR-2 §10) — คีย์ `surveyDocument` เฉพาะหัวข้อ `site_survey`
          (ทริกเกอร์แทนที่เอกสารของ 0401 ⑤ ผูกกับหัวข้อนี้หัวข้อเดียว) · หัวข้ออื่นไม่มีคีย์และไม่อ่านแถวเอกสารเลย
          ⚠️ เรียก **ที่นี่** ไม่ใช่ใน `loadSurveyRequestExtras` — สรุปคิดตามสิทธิ์ของคนดู ซึ่งตัวโหลดนั้นไม่รู้จัก
          ⭐ `withVoids` — `voids: 'SU-…-n' | null` = ฉบับที่ใช้อยู่ซึ่ง "ยังไม่จบ"/ดึงผลกลับจะทำให้ใช้ไม่ได้ · ให้ทุกคนที่
             ตอบหรือจัดการใบนี้ได้: คนของฝ่ายที่เปิดใบกลับได้โดยไม่มีสิทธิ์เอกสาร ได้ `{ access: 'none', voids }`
             พอให้โมดัลบอกผลของการกด (กติกา #1223 · ผู้วางคิวได้ก้อนเต็มตั้งแต่มติเจ้าของ 19/10/2026) · ไม่มีผลตรวจ
             (`send`/`issue`) ที่เส้นนี้ — ของจอ TS เท่านั้น
          🔴 ไม่มีภาพนิ่ง · HTML · id ของแถว · ที่อยู่ไฟล์ — ตัวสรุปคัดคีย์ทีละตัว (เทสต์ไล่คีย์ทุกชั้นของคำตอบนี้)
          ⚠️ สรุปล้ม = `{ access: 'none', unknown: true }` ไม่ใช่ 500 · สองก้อนนี้ไม่รอกัน ⇒ ยิงขนาน

       ⭐ **ใบยืนยันหน้างาน** (งวด S5 B-1 · §2.3) — คีย์ `surveyConfirmLink` เฉพาะหัวข้อ `site_survey` และ **ไม่มีคีย์** เมื่อตัวโหลดคืน
          null (R-KEYS — ใบลงหน้างานที่ไม่ผูกอะไร payload เท่าเดิมทุกไบต์) · ตัวโหลดไม่ throw: อ่านพัง = `{ unknown: true }`
          ⚠️ คำสั่งอ่านลูกหนึ่งคำสั่งบน partial index (`.limit(50)`) ยิงทุกหน้าคำร้องประเมินพื้นที่ */
    let surveyExtras = null;
    const [extras, surveyDocument, surveyConfirmLink] = await Promise.all([
      requestNeedsRef(row.kind, 'site') ? loadSurveyRequestExtras(getSupabaseAdmin(), row) : null,
      row.kind === 'site_survey'
        ? surveyDocumentSummary(getSupabaseAdmin(), row, user, { withVoids: true }).catch((e) => {
          console.error('[requests] สรุปเอกสารประเมินของใบล้ม', row.id, e?.message || e);
          return { access: 'none', unknown: true };
        })
        : null,
      row.kind === 'site_survey'
        ? loadSurveyConfirmLink(getSupabaseAdmin(), row, user).catch((e) => {
          console.error('[requests] ก้อนใบยืนยันหน้างานล้ม', row.id, e?.message || e);
          return { unknown: true };
        })
        : null,
    ]);
    if (extras) {
      surveyExtras = {
        surveyFilesByZone: extras.filesByZone,
        surveyRecall: extras.recall,
        surveySendBack: extras.sendBack,
        surveySiteLoad: extras.siteLoad,
        surveyUnknown: extras.unknown,
      };
    }
    /* ⭐ **ข้อมูลลูกค้า + กลิ่น/สูตรของ FG ของใบขอเอกสาร** (ม-167 · 25/11/2026) — RD อ่านจากใบไปพิมพ์ IFRA / MSDS
       · `docCustomer` = ชื่อ · ที่อยู่ที่ใบเลือก · เบอร์ ทั้งไทย/อังกฤษ (อ่านสดจากทะเบียนลูกค้า) · `item.docSubject` = กลิ่น/สูตรของบรรทัด MSDS
       ⚠️ หลังด่านอ่านรายแถว · เฉพาะหัวข้อขอเอกสารของ RD · อ่านพัง = ไม่ล้มหน้า (`docCustomerUnknown` ให้จอบอก "อ่านไม่ได้") */
    let docExtras = null;
    if (requestLineShape(row) === 'document') {
      const [docCustomer, docItems] = await Promise.all([
        loadDocCustomerView(getSupabaseAdmin(), row.customerId, row.customerAddressId).catch((e) => {
          console.error('[requests] อ่านข้อมูลลูกค้าของใบขอเอกสารล้ม', row.id, e?.message || e);
          return undefined;
        }),
        attachDocLineSubjects(getSupabaseAdmin(), row.items || []).catch((e) => {
          console.error('[requests] อ่านกลิ่น/สูตรของบรรทัด MSDS ล้ม', row.id, e?.message || e);
          return null;
        }),
      ]);
      docExtras = docCustomer === undefined ? { docCustomer: null, docCustomerUnknown: true } : { docCustomer };
      if (docItems) row.items = docItems;
    }
    // ฝั่ง client ไม่รู้ user id ของตัวเอง (roleContext มีแค่ role/team/ฝ่าย) —
    // ติดธงมาจาก server ให้ปุ่มส่ง/ยกเลิกโผล่เฉพาะกับผู้เปิดคำร้องจริง ๆ
    return Response.json(
      {
        ...row,
        ...surveyExtras,
        ...docExtras,
        ...(surveyDocument ? { surveyDocument } : {}),
        ...(surveyConfirmLink ? { surveyConfirmLink } : {}),
        /* ⭐ ค่าสวิตช์ "ประเมินจากแบบ" ให้ฟอร์มแก้ใบ (S4 A-7) — จอรู้ทางนี้ทางเดียว (สวิตช์อ่านได้ที่ server เท่านั้น)
           ⚠️ เฉพาะหัวข้อที่มีสถานที่ · หัวข้ออื่นไม่มีคีย์นี้ */
        ...(requestNeedsRef(row.kind, 'site') ? { drawingMethodEnabled: surveyDrawingMethodEnabled() } : {}),
        // ⚠️ **ที่นี่ `_mine` = "จัดการใบนี้ได้"** (เจ้าของใบ · เพื่อนร่วมทีม · admin)
        // ไม่ใช่ "ฉันเปิดเอง" — หน้ารายละเอียดใช้ธงนี้ตัดสินว่าจะโชว์ปุ่มไหน ส่วน
        // รายการใช้ชื่อเดียวกันแทน "ฉันเปิดเอง" (ดูคอมเมนต์ที่ route ของรายการ)
        _mine: canManageRequest(user, row),
        // ⭐ "ฉันเป็นคนเปิดใบนี้เอง" — ชิปบนหัวใบใช้ตัวนี้เลือกคำว่า "ใบของฉัน" หรือ
        // "ผู้ยื่น <ชื่อ>" (ม-101) · ใช้ `_mine` ไม่ได้เพราะเพื่อนร่วมทีมก็จัดการได้แล้ว
        // ⇒ ป้าย "ใบของฉัน" จะไปขึ้นบนใบของเพื่อน ซึ่งเป็นการโกหกหน้าจอ
        _opener: !!user?.id && row.requestedById === user.id,
        _canEditPdr: canEditPdr(user, row),
        // ⭐ **เหตุผลที่แก้ไม่ได้ ไม่ใช่แค่ว่าแก้ไม่ได้** — `editPdrError` บอกว่า
        // "ตอนนี้เป็นของใคร" (ผู้ขอ ก่อนรับเรื่อง · ฝ่ายปลายทาง หลังรับเรื่อง)
        // 🐞 ประโยคนี้มีมาตั้งแต่ mig 0216 แต่ถูกเรียกที่ route เท่านั้น ⇒ **จอไม่เคย
        // แสดง** · ปุ่มแก้หายไปเฉย ๆ แล้วคนกดต้องเดาเองว่าต้องไปบอกใคร
        // (บทเรียนเดียวกับ `requestFormBlocker` ที่คอมเมนต์ของ pdrEdit.js อ้างถึง)
        _editPdrBlocker: editPdrError(row, user),
        /* ⭐ **เหตุผลที่แก้หัวใบไม่ได้** (มติผู้ใช้ 2026-08-24) — คู่แฝดของบรรทัดบน
           สำหรับหัวข้อที่ **ไม่มีแบบฟอร์ม PDR**
           🐞 ก่อนหน้านี้จอมีแต่ `_editPdrBlocker` ⇒ ใบขอเอกสาร/ขอใบวางบิล/พัฒนาสูตร/
           สอบถาม พอฝ่ายกด "รับเรื่อง" **ปุ่มแก้หายไปทั้งปุ่มโดยไม่มีเหตุผลบนจอ**
           ทั้งที่ `requestEditError` เขียนประโยคไทยรออยู่แล้ว — อาการเดียวกับที่
           คอมเมนต์ของ `_editPdrBlocker` ข้างบนเล่าไว้ แค่คนละหัวข้อ
           ⚠️ กติกาของระบบคือ "ปุ่มกดไม่ได้ = โชว์เสมอ บอกเหตุตอนกด" (GatedAction) */
        _editBlocker: requestEditError(row, user),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  const supabase = getSupabaseAdmin();
  const user = await getCurrentUser();
  const { id } = await params;

  const before = await findRequest(supabase, id);
  if (!before) return Response.json({ error: 'ไม่พบคำร้อง' }, { status: 404 });
  if (!canViewRequests(user)) return Response.json({ error: 'forbidden' }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const action = body.action;
  const nowIso = new Date().toISOString();
  const patch = { updatedAt: nowIso };
  /* ลงคิวซ้ำเพราะนัดหาย/ปิดไปแล้ว — ประกาศชั้นนอกเพราะ **เธรด** ที่เขียนตอนท้าย route
     ต้องรู้ด้วย ไม่ใช่รู้แค่ตอนตรวจสิทธิ์ในบล็อก commit-due */
  let requeue = false;
  /* ใบประเมินที่ **ไม่ต้องมีนัด** (ประเมินจากแบบทั้งใบ · mig 0408) — แจ้ง/เลื่อนวันเดินเส้น "วันส่งผล" ของหัวหน้า
     ประกาศชั้นนอกด้วยเหตุผลเดียวกับ `requeue`: บล็อกนัดท้าย route ต้องรู้ว่าห้ามสร้าง/ขยับนัดให้ใบนี้ */
  let desk = false;
  // กดส่ง = ต้องออกเลขที่คำร้องพร้อมบันทึกในทรานแซกชันเดียว (mig 0243) ไม่ใช่ใส่ลง patch
  let issueDocNo = false;
  /* รับเรื่อง = ออก **เลขที่เอกสาร PDR** (DDMMYY-XXX · mig 0271) พร้อมบันทึก
     ในทรานแซกชันเดียวด้วยเหตุผลเดียวกัน · ค่าที่เก็บคือ *วันที่ของเลข* ไม่ใช่ธง
     เพราะปุ่มออกเลขย้อนหลังใช้วันที่รับเรื่องของใบนั้น ไม่ใช่วันที่กดปุ่ม */
  let pdrRefAt = null;
  let summary = '';
  // ป้ายรูปแบบใหม่เมื่อ action `update` สลับรูปแบบงาน — ส่งต่อให้ประโยคในเธรด
  let variantChange = null;
  // ป้ายของช่องที่ถูกสลับ ("วิธีประเมิน" ของประเมินพื้นที่ · ว่าง = "รูปแบบงาน") — ประโยคเธรดของการสลับ
  let variantField = null;
  /* ร่างประเมินพื้นที่: ตั้งวิธีของแถวพื้นที่ให้ตรงกับใบหลังหัวใบบันทึกแล้ว (S4 A-5 ⑥) — ล้มแล้วไม่ throw
     แต่ต้องบอก (`_warning`) ท่าเดียวกับ `npdRowsWarning` */
  let reseedWarning = null;
  // รายการเปลี่ยนแปลงของ PDR — ใช้ตอนเขียนเธรดท้าย handler
  let pdrChanges = null;
  /* แผนเขียน **บรรทัด** ของ action 'update' — ประกอบตอนตรวจ แล้วเขียนหลังหัวใบผ่าน
     ⚠️ เขียนทีหลังโดยตั้งใจ: หัวใบล้ม (เช่นลืมเหตุผลด่วน) ต้องไม่มีอะไรถูกเขียนเลย
     — เหตุผลเดียวกับที่ปุ่มบันทึกบนจอยิงหัวใบก่อนแบบฟอร์ม */
  let lineWrites = null;
  /* รับเรื่องที่ใบแล้วต้องประทับลงแถวที่ยังไม่มี `ackAt` ด้วย — ดูเหตุผลที่ action
     `acknowledge` · เขียนหลังหัวใบผ่าน ด้วยเหตุผลเดียวกับ `lineWrites` */
  let ackFanOut = false;
  // เหตุผลที่ต้องไหลไปถึงเธรด (นอกเหนือจาก cancel/bounce ที่เก็บลง patch อยู่แล้ว)
  let eventReason = null;
  // ใบประเมินที่ถูกยกเลิก ต้องเก็บกวาดพื้นที่ที่ตัวเองสร้าง (§5E ③) — ทำหลัง update สำเร็จ
  let cleanupSurveyZonesAfter = false;
  /* ⚠️ **ครึ่งหลังของ "ลงคิว" ล้มได้โดยที่ใบบันทึกไปแล้ว** — ใบกับนัดอยู่คนละคำสั่ง
     (PostgREST ไม่มีทรานแซกชันครอบ) ⇒ ต้อง **บอกผู้ใช้** ไม่ใช่ log เงียบ ๆ
     แล้วปล่อยให้คนคิดว่าเจ้าหน้าที่เห็นงานแล้วทั้งที่ตารางว่าง */
  let visitWarning = null;
  /* ⭐ แถวงานของพัฒนาสูตร NPD (ม-144) — แผนที่ต้องเขียน **หลัง** หัวใบบันทึกสำเร็จ (เหตุผลเดียวกับ
     `ackFanOut`: หัวใบล้ม แถวต้องไม่ถูกแตะ) · ล้มแล้วไม่ throw แต่ต้องบอก (`_warning`) */
  let npdRowsPlan = null;
  let npdRowsAck = null;
  let npdRowsWarning = null;
  let ackRowsWarning = null;
  /* ใบต้นทางของใบยืนยันหน้างานที่ด่านตอนยื่นอ่านไว้ (งวด S5 B-2) — บรรทัด "เปิดใบ" ท้าย handler ใช้ตัวเดียวกัน ไม่อ่านซ้ำ
     ⚠️ null = ไม่ใช่ใบยืนยัน หรือลิงก์ลอย ⇒ ไม่เขียนบรรทัด */
  let surveyConfirmOf = null;

  try {
    /* ⭐ **ใบประเมินที่ประเมินจากแบบทั้งใบ แจ้ง/เลื่อนวันคนละเส้น** (mig 0408 · แผน survey-desk-assessment §2 แถว 21–22)
       ตัดสินจาก **แถวพื้นที่ที่ server อ่านเอง** (`surveyNeedsVisit`) ไม่ใช่จากธงที่จอส่งมา — การ์ดลงคิวเก่าหรือ
       การยิง API ตรงใส่ใบงานโต๊ะ ต้องตกเส้นงานโต๊ะ ไม่ใช่ได้นัดไปขึ้นตารางช่าง
       ⚠️ ถามหลังด่านฝ่าย (`canAnswerRequest`) เท่านั้น — คนนอกฝ่ายได้ 403 เดิมของก้าวนั้น ไม่มีการอ่านแถวพื้นที่
       ⚠️ ใบที่ยังต้องมีนัด (ทุกใบเดิมของระบบ) ได้ `desk = false` ⇒ สาขา `commit-due` / `reschedule` เดิมเดินเหมือนเดิมทุกบรรทัด
       🔴 **อ่านแถวพื้นที่ไม่สำเร็จ = โยน (500 · ยังไม่ได้เขียนอะไร กดใหม่ได้) โดยตั้งใจ** — ต่างจากการถอยขั้น/ซิงก์วันของ PATCH นัด
          ที่เดินแบบ "ต้องมีนัด" เมื่ออ่านพลาด: ที่นี่เดาว่าเป็นใบลงหน้างาน = **สร้างนัดขึ้นตารางช่าง** ให้ใบที่ไม่มีใครต้องไป (ด่านเปิดเอง) */
    if ((action === 'commit-due' || action === 'reschedule')
      && requestNeedsRef(before.kind, 'site') && canAnswerRequest(user, before)) {
      desk = !surveyNeedsVisit(await loadSurveyZones(supabase, id));
    }

    if (action === 'submit') {
      if (!canManageRequest(user, before)) {
        return Response.json({ error: 'ส่งคำร้องได้เฉพาะผู้เปิดเรื่องหรือคนในทีมเดียวกัน' }, { status: 403 });
      }
      const err = submitRequestError(before, before.items);
      if (err) return Response.json({ error: err }, { status: 409 });

      /* ⭐ **ข้อมูลลูกค้าของ IFRA / MSDS ต้องครบก่อนส่ง** (ม-167 · มติเจ้าของ 25/11/2026 "บังคับก่อนส่ง") — ชื่อ + ที่อยู่ภาษาอังกฤษ
         ของที่อยู่ที่ใบเลือก + เบอร์ (บริษัท หรือผู้ติดต่อของที่อยู่นั้น) · ร่างบันทึกได้ไม่ติดด่าน
         ประโยคจาก `docCustomerSubmitError` ตัวเดียวกับที่หน้าคำร้องถามก่อนเปิดโมดัล · อ่านทะเบียนพัง = 500 ยังไม่ได้เขียนอะไร */
      if (requestLineShape(before) === 'document' && requestNeedsDocCustomer(before.items)) {
        let docCustomer;
        try {
          docCustomer = await loadDocCustomerView(supabase, before.customerId, before.customerAddressId);
        } catch (e) {
          return Response.json({ error: e?.message || String(e) }, { status: 500 });
        }
        const customerError = docCustomerSubmitError(docCustomer);
        if (customerError) return Response.json({ error: customerError }, { status: 409 });
      }

      /* ⭐ **ช่องไฟล์บังคับ + วันรับผล = ข้อความเดียวตอนกดส่ง** (ประเมินจากแบบ งวด 4 · แผน §3.1 ข้อ 3 · S4 A-6)
         ประโยคมาจาก `requestSubmitGapsError` ตัวเดียวกับด่านก่อนกดบนหน้าคำร้อง ⇒ จอกับ server พูดตรงกัน
         ⚠️ นับไฟล์ด้วย `requestRequiredFileCount` (ตัวนับเดียว) — แถวดิบของ `listAttachments` ถือเครื่องหมายเอกสาร
            Google ไว้ที่ `metadata.kind` · รูปแบบที่ไม่มีช่องไฟล์บังคับไม่อ่านไฟล์เลย
         🔴 อ่านไฟล์พัง (`listAttachments` โยน) = 500 ยังไม่ได้เขียนอะไร — ไม่ใช่ "ไม่มีไฟล์" และไม่ใช่ "ผ่าน" */
      const requiredFiles = requestRequiredFiles(before);
      let requiredFileCount;
      if (requiredFiles) {
        try {
          requiredFileCount = requestRequiredFileCount(await listAttachments('dept_request', id), requiredFiles);
        } catch (e) {
          return Response.json({ error: e?.message || String(e) }, { status: 500 });
        }
      }
      const gapsError = requestSubmitGapsError(before, { count: requiredFileCount });
      if (gapsError) return Response.json({ error: gapsError }, { status: 409 });

      // ⭐ ติ๊กว่า "มีภาพประกอบบรรจุภัณฑ์" แล้วต้องแนบจริง (มติผู้ใช้ · mig 0217)
      //
      // ⚠️ **บังคับตอนกดส่ง ไม่ใช่ตอนเปิดใบ** — หน้า `/requests/new` แนบไฟล์ไม่ได้
      // (ไฟล์ต้องมี id ของคำร้องให้เกาะก่อน) ⇒ บังคับตอนสร้างจะกลายเป็นกำแพงที่
      // ผ่านไม่ได้เลย · จังหวะกดส่งคือจังหวะที่แนบได้แล้วและยังแก้ทัน
      // ⚠️ เฉพาะใบที่ใช้ PDR — ใบที่สลับกลับเป็น Standard ยังเก็บคอลัมน์ PDR เดิมไว้ (โดยตั้งใจ)
      //    แต่ไม่มีจอไหนโชว์แล้ว ⇒ ค่า "มีภาพประกอบ" ที่ค้างอยู่ต้องไม่กั้นการส่ง (ผลรีวิวรอบสาม)
      const artworkError = requestUsesPdr(before) ? pdrArtworkError(
        { packagingArtwork: before.pdrPackagingArtwork },
        { attachmentCount: (await listAttachments('dept_request', id)).length, stage: 'submit' },
      ) : null;
      if (artworkError) return Response.json({ error: artworkError }, { status: 409 });

      // ⭐ **ชื่อเรียกบรีฟต้องครบก่อนส่ง** (มติผู้ใช้ 2026-08-10) — ด่านเดียวกับ artwork
      // ข้างบนทั้งเหตุผลและจังหวะ: ร่างยังปล่อยว่างได้ กดส่งคือจังหวะที่ต้องครบ
      // (ดูเหตุผลเต็มที่ `lib/requests/scentBriefs.js`)
      const briefNameError = scentBriefNameError(before.briefs, { stage: 'submit' });
      if (briefNameError) return Response.json({ error: briefNameError }, { status: 409 });
      /* ⭐ ม-164 PR-4 — ใบที่ขายแก้ไขกลิ่นล้วน: ทุกบรีฟต้องเลือกกลิ่นตั้งต้นก่อนส่ง (จังหวะเดียวกับชื่อบรีฟ · ร่างยังว่างได้) */
      const sourceMissing = briefSourceMissingError(before.briefs, before.salesOrderLines);
      if (sourceMissing) return Response.json({ error: sourceMissing }, { status: 409 });

      /* ⭐ **พื้นที่ใหม่ได้รหัส ZN ตรงนี้** (mig 0314) — จังหวะเดียวกับเลขใบ ด้วยเหตุผล
         เดียวกันเป๊ะ: ร่างที่ถูกทิ้งต้องไม่ทิ้งโซนกำพร้าไว้ในทะเบียนของลูกค้า
         ⚠️ ทำ **ก่อน** `issueDocNo` — ล้มตรงนี้แล้วเลขใบยังไม่ออก ⇒ กดส่งใหม่ได้เลย
         ⚠️ ตัวมันรันซ้ำได้ (ข้ามแถวที่มี `zoneId` แล้ว) ⇒ ใบที่ถูกตีกลับแล้วส่งใหม่
            จะไม่สร้างโซนซ้อน */
      if (requestNeedsRef(before.kind, 'site')) {
        /* ⭐ **ด่านของใบยืนยันหน้างาน** (งวด S5 B-2 · R2 · V2 · F4) — ใบเดิมยังส่งผลอยู่และตอบ "ต้องยืนยันหน้างาน" ·
           พื้นที่ชุดนี้ยังรอยืนยันและไม่มีใบอื่นที่ยังเปิดถืออยู่ (ด่านล็อกพื้นที่ตัวเดียวตอนยื่น) · ชุดพื้นที่ยังตรง · วิธียังเป็นลงหน้างาน
           ⚠️ **ก่อน** ตัวตั้งวิธีของ S4 และ `materializeSurveyZones` ⇒ ตีกลับหรือ 500 แล้วแถวพื้นที่ไม่ถูกแตะ ยังไม่ออกเลขที่ */
        if (before.surveyConfirmOfId) {
          const confirmGate = await surveyConfirmSubmitGate(supabase, { id, before });
          if (confirmGate.refusal) {
            return Response.json({ error: confirmGate.refusal.error }, { status: confirmGate.refusal.status });
          }
          surveyConfirmOf = confirmGate.original;
        }
        if (!before.siteId) {
          return Response.json({ error: 'ใบนี้ยังไม่มีสถานที่ — แก้ใบแล้วเลือกสถานที่ก่อนส่ง' }, { status: 409 });
        }
        /* ⭐ **ตาข่ายของการตั้งวิธีรายพื้นที่** (ประเมินจากแบบ งวด 4 · S4 A-6 ③) — บันทึกร่างที่ตั้งวิธีของแถวไม่สำเร็จ
           ตอบ 200 + คำเตือนไปแล้ว ⇒ ก่อนส่งตั้งให้ตรงกับ `variant` ของใบอีกรอบ (ไม่มีงาน = ไม่เขียน)
           ⚠️ **ก่อน** `materializeSurveyZones` และก่อนออกเลขที่ ⇒ ล้มตรงนี้กดส่งใหม่ได้เลย
           🔴 ใบจากแบบที่แถวมีผลลงหน้างาน = ตีกลับ ไม่เขียนทับ · ใบลงหน้างานที่แถวจากแบบมีผลของหัวหน้าแล้ว = ประทับในนาม
              ผู้กดส่งให้ช่างวัดใหม่ (มติ 19/10 O8 = ข — ทางเดียวกับตอนบันทึกร่าง) */
        const reseed = await reseedSurveyZoneMethods(supabase, {
          requestId: id, variant: before.variant, actorName: user?.name ?? null,
        });
        if (reseed.error) {
          return Response.json({ error: 'ตั้งวิธีประเมินของพื้นที่ไม่สำเร็จ — กด “ส่งคำร้อง” อีกครั้ง' }, { status: 409 });
        }
        if (reseed.skipped === 'assessed') {
          return Response.json({ error: SURVEY_RESEED_MISMATCH_ERROR }, { status: 409 });
        }
        const { error: zoneError } = await materializeSurveyZones(supabase, {
          requestId: id, siteId: before.siteId, user,
        });
        if (zoneError) return Response.json({ error: zoneError }, { status: 409 });
      }
      // เลขออกตอนนี้เท่านั้น — ร่างที่ถูกทิ้งจะได้ไม่กินเลขจนขาดช่วง
      // ⚠️ ใบที่ถูก **ตีกลับ** เป็นร่างที่มีเลขอยู่แล้ว ⇒ ต้องใช้เลขเดิม ไม่ใช่ออกใหม่
      // (`docNo` แก้ไม่ได้ที่ระดับ trigger — ดูเหตุผลเต็มใน `assignRequestDocNo`)
      // ⚠️ ไม่ใส่ docNo ลง patch: เลขออกพร้อม UPDATE ในคำสั่งเดียว (mig 0243) ไม่งั้น
      // ทุก UPDATE ที่ไม่ผ่านจะกินเลขทิ้ง — เคยเกิดจริง ตัวนับ RQ วิ่งเกินเลขที่ออกจริง 8 เลข
      issueDocNo = true;
      patch.status = 'pending';
      patch.submittedAt = nowIso;
      /* ⭐ ใบ PDR: **ด่วนคิดใหม่ ณ วันยื่น** (ฟอร์มใหม่ · มติเจ้าของ 17/12/2026 · `pdrUrgency.js`) — ร่างที่ค้างไว้
         หลายวันแล้วค่อยส่ง ระยะเวลาที่ให้ RD สั้นลงจริง ⇒ ธงด่วนต้องตามวันยื่น ไม่ใช่วันที่เปิดร่าง */
      if (requestUsesPdr(before)) {
        Object.assign(patch, pdrUrgencyColumns({
          scentSource: requestPdrScentSource(before),
          jobType: before.pdrRequestType || '',
          dueDate: before.requestedDueDate || '',
        }));
      }
      summary = `ส่งคำร้อง ${before.docNo || id} ถึงฝ่าย ${before.dept}`;
    } else if (action === 'acknowledge') {
      if (!canAnswerRequest(user, before)) {
        return Response.json({ error: `รับเรื่องได้เฉพาะฝ่าย ${before.dept}` }, { status: 403 });
      }
      /* ⭐ **รับเรื่องไม่ผูกวันแล้ว** (มติผู้ใช้ 2026-08-19) — กดรับ = ตัดรอบเข้าฝ่าย ·
         วันที่รับปากเป็น action ของตัวเอง (`commit-due`) ที่กดทีหลังได้เมื่อฝ่ายรู้จริง
         ⚠️ **ไม่รับ `committedDueDate` จาก body ที่นี่โดยตั้งใจ** — เปิดช่องไว้เมื่อไร
         วันก็ถูกผูกได้โดยไม่มีแถว `commitDue` ในเธรด แล้วฝ่ายขายไม่มีวินาทีที่รู้ว่า
         ได้วันแล้ว (โรคเดียวกับที่ `reschedule` เคยเป็น: แก้จริงแต่เธรดเงียบ) */
      const err = acknowledgeRequestError(before);
      if (err) return Response.json({ error: err }, { status: 409 });
      patch.status = 'acknowledged';
      patch.acknowledgedById = user?.id ?? null;
      patch.acknowledgedByName = user?.name ?? null;
      patch.acknowledgedAt = nowIso;
      // ⭐ เลขที่เอกสาร PDR ออกที่จังหวะนี้ (มติผู้ใช้ 2026-08-20) — วันบนเลข
      // คือวันที่ฝ่ายรับเรื่อง ⇒ ออกก่อนหน้านี้ไม่ได้ เพราะยังไม่มีวันให้ใช้
      // ⚠️ เดือนนี้ยังเป็นช่วงที่ RD เดินเลขบนกระดาษเอง ⇒ ฟังก์ชันนี้คืน false
      // และใบจะไปได้เลขทางปุ่ม "กรอกเลขที่เอกสาร" แทน (mig 0272)
      if (issuesPdrRefNoOnAcknowledge(before, new Date(nowIso))) pdrRefAt = nowIso;
      /* ⭐ **รับเรื่องที่ใบ = รับทุกแถวในใบ** (มติผู้ใช้ 2026-08-24) — ประทับ `ackAt`
         ลงแถวที่ยังไม่มี ณ จังหวะเดียวกัน
         🐞 ก่อนหน้านี้ไม่ทำ ⇒ ใบที่กดรับแล้ว แถวข้างในยังค้างขั้น `awaiting_ack` และ
         จอขึ้นปุ่ม "รับเรื่อง" ให้กดซ้ำรายแถวก่อนถึงจะกด "ส่งงาน" ได้ · วัดบน prod:
         DC-26080003 รับเรื่องใบแล้วแต่ต้องกดรับอีก **25 ครั้ง** · และแถวที่กดทีหลัง
         บันทึก `ackAt` เป็นวันที่กด ไม่ใช่วันที่ฝ่ายรับเรื่องจริง (เส้นวัด lead time เพี้ยน)
         ⚠️ ทำ **หลัง** หัวใบเขียนสำเร็จ (ดูท้าย handler) ไม่ใช่ตรงนี้ — หัวใบล้มแล้ว
         แถวต้องไม่ถูกแตะ · แค่ติดธงไว้ก่อน */
      ackFanOut = true;
      /* ⭐ **พัฒนาสูตร NPD: รับเรื่อง = แตกแถวสินค้าใน PDR เป็นแถวงาน** (ม-144 · มติผู้ใช้ "เอา ก")
         หนึ่งแถวต่อคู่ หมวด × กลิ่นที่ไม่ซ้ำ แล้ว RD ส่งสูตรรายแถวแบบเดียวกับ Standard
         ⚠️ ถามทะเบียนหัวข้อด้วยทั้งใบ (`deliversRows` + เลือกกลิ่นจากทะเบียน) ไม่ใช่ชื่อหัวข้อ
         ⚠️ แถวสินค้า/กลิ่นครบแน่นอนแล้ว — `acknowledgeRequestError` ข้างบนตีกลับใบที่ไม่ครบ */
      if (requestUsesDeliveredRows(before) && requestPdrRowsPickScent(before)) {
        npdRowsPlan = planNpdWorkRows({ targets: before.targets, items: before.items });
        npdRowsAck = { ackAt: businessDate(), ackById: user?.id ?? null, ackByName: user?.name ?? null };
        /* ⚠️ กลิ่นของคู่ที่จะงอกต้องผ่านด่านของตัวเขียนแถว **ก่อน** รับเรื่อง (รีวิว ม-144) — กลิ่นถูกย้าย
           เจ้าของ/ลบหลังผู้ขอส่ง = ตัวเขียนแถวตีกลับทั้งก้อน แล้วใบที่รับเรื่อง/ออกเลขไปแล้วไม่มีแถวสักแถว */
        const ids = [...new Set(npdRowsPlan.insert.map((p) => p.scentId))];
        if (ids.length) {
          const { data: scentRows, error: scentError } = await supabase
            .from('scents').select('id, code, name, "producedAt", "customerId"').in('id', ids);
          if (scentError) throw scentError;
          // ลูกค้าที่ได้รับแชร์ (ม-150) — ด่านเจ้าของถาม `scentUsableByCustomer`
          const sharedRows = await attachShares(supabase, scentRows || [], 'scent');
          const ownerError = npdWorkRowsScentError(npdRowsPlan, before.targets, sharedRows, {
            customerId: before.customerId,
          });
          if (ownerError) {
            return Response.json({ error: `${ownerError} — ให้ผู้ขอแก้แบบฟอร์ม PDR หรือตีกลับ` }, { status: 409 });
          }
        }
      }
      /* ⭐ **เลือกผู้เซ็นบนเอกสารได้ตั้งแต่รับเรื่อง** (มติผู้ใช้ 2026-09-02) — ช่องพวกนี้
         อยู่ในแท็บที่ห้าของแบบฟอร์ม PDR ⇒ วัดจากใบจริง **16 จาก 18 ใบไม่เคยถูกกรอก**
         แล้วเอกสารที่พิมพ์ออกไปเป็นเส้นว่างทั้งตาราง · จังหวะรับเรื่องคือจังหวะที่ฝ่าย
         รู้คำตอบพอดี และเป็นจังหวะที่สิทธิ์แก้ PDR ย้ายมาอยู่ที่ฝ่ายอยู่แล้ว (`pdrEdit.js`)
         ⚠️ **ไม่บังคับ** — ไม่ส่งมา/ส่งว่าง = ไม่แตะของเดิม · ก้าวนี้ต้องกดผ่านได้เสมอ
         ⚠️ **เขียนได้เฉพาะช่องผู้เซ็น** — วนจากทะเบียน (`PDR_SIGNER_FIELDS`) ไม่ใช่รับ
         คีย์อะไรก็ได้จาก body ไปยัด patch (นั่นคือทางเปิดให้เขียนคอลัมน์อื่นทั้งตาราง)
         ⚠️ **ไม่ตรวจว่าเป็นชื่อคนที่ถือตำแหน่งนั้นจริง** โดยตั้งใจ — ค่านี้คือ "ชื่อบน
         กระดาษ" ซึ่งฟอร์ม PDR ให้พิมพ์อิสระอยู่แล้ว (คนเซ็นที่ไม่มีบัญชีมีจริง) */
      if (requestUsesPdr(before) && body.pdrSigners && typeof body.pdrSigners === 'object') {
        for (const f of PDR_SIGNER_FIELDS) {
          const raw = body.pdrSigners[f.key];
          if (raw === undefined) continue;
          const name = String(raw ?? '').trim().slice(0, f.max);
          if (name !== (before[f.column] || '')) patch[f.column] = name || null;
        }
      }
      summary = `รับเรื่อง ${before.docNo || id}`;
    } else if (action === 'commit-due' && desk) {
      /* ⭐ **รับปากวันส่งผลของใบที่ประเมินจากแบบทั้งใบ** (mig 0408 · แผน §2 แถว 21) — ใบนี้ไม่มีนัด ไม่มีช่าง
         ⇒ ก้าว "ลงคิว" เหลือคำสัญญาเดียวคือ **วันส่งผล** และคนรับปากคือคนที่จะส่งผลเอง
         🔴 **หัวหน้าฝ่ายเท่านั้น** (`canSendSurveyResult`) — ผู้จัดคิวผ่านด่านฝ่ายมาแล้ว (`desk` จริงได้เฉพาะหลังด่านนั้น)
            แต่วันนี้ไม่ใช่วันบนตารางช่างที่เขาดูแล
         ⚠️ `requeue` คงเป็น false และ **ไม่ถามหานัดเลย** — ใบงานโต๊ะที่ถือวันอยู่แล้วต้องไปทางเลื่อนวัน
            ไม่มี "ลงคิวซ้ำเพราะนัดหาย" ให้กู้
         ⚠️ ไม่ผ่าน `surveyScheduleError` · ไม่ค้นทะเบียนช่าง — วันนัด/เวลา/ช่างที่การ์ดเก่าพกมาใน body ไม่ถูกอ่าน
         ข้อความกับรูปของ patch อยู่ที่ `surveyVisit.js` ที่เดียว — ที่นี่เรียกอย่างเดียว */
      if (!canSendSurveyResult(user)) {
        return Response.json({ error: SURVEY_DESK_COMMIT_FORBIDDEN }, { status: 403 });
      }
      const result = surveyDeskResultDate(body);
      if (result.error) return Response.json({ error: result.error }, { status: 400 });
      // ด่านของก้าวยังเป็นตัวเดิม (รับเรื่องแล้ว · ใบยังเปิด · ยังไม่เคยแจ้งวันของรอบนี้) — ต่างแค่วันที่ส่งเข้าไป
      // (`deskDueBasis` — คำสัญญาของใบงานโต๊ะคือวันส่งผล)
      const err = commitDueRequestError(deskDueBasis(before), { committedDueDate: result.value, requeue: false });
      if (err) return Response.json({ error: err }, { status: /ระบุวัน/.test(err) ? 400 : 409 });
      const note = String(body.reason ?? '').trim();
      if (note.length > 500) {
        return Response.json({ error: 'เหตุผลยาวเกิน 500 ตัวอักษร' }, { status: 400 });
      }
      Object.assign(patch, surveyDeskCommitPatch({ date: result.value, user, nowIso }));
      eventReason = note || null;
      summary = surveyDeskCommitSummary({ date: result.value, user, note });
    } else if (action === 'commit-due') {
      /* ⭐ **แจ้งกำหนดส่ง** (มติผู้ใช้ 2026-08-19) — ก้าวที่สองของฝ่ายผู้รับ · แยกจาก
         การรับเรื่องเพราะของจริงคือ "รับไว้แล้ว แต่ยังตอบวันไม่ได้" (รอวัตถุดิบ ·
         รอฝ่ายอื่น) · ครั้งแรกทางนี้ · เปลี่ยนวันหลังจากนั้นไปทาง `reschedule` ซึ่ง
         บังคับให้เธรดเห็นว่าเลื่อนจากวันไหนเป็นวันไหน */
      if (!canAnswerRequest(user, before)) {
        return Response.json({ error: `แจ้งกำหนดส่งได้เฉพาะฝ่าย ${before.dept}` }, { status: 403 });
      }
      /* ⭐ **รอบแก้เปิดก้าวนี้ใหม่** (มติผู้ใช้ 2026-08-25) — อ่าน **ก่อน** เขียน patch
         เพราะพอเขียนแล้ววันเก่าหายไปจากมือ
         ⚠️ **ใช้ "มีวันเดิมอยู่ไหม" ไม่ใช่ `dueIsStale` ซ้ำอีกตัว** (เก็บกวาด 2026-08-27)
         — `commitDueRequestError` ปล่อยผ่านแค่สองกรณี: ยังไม่มีวันเลย หรือวันที่มีเป็น
         ของรอบที่ส่งไปแล้ว ⇒ ถึงบรรทัดนี้แล้ว "มีวันเดิม" กับ "เป็นรอบแก้" คือเรื่อง
         เดียวกันเสมอ · และเป็นตัวเดียวกับที่เธรดใช้ (`previousDueDate` ที่ส่งให้
         `appendRequestEvent` ข้างล่าง) ⇒ audit log กับเธรดพูดตรงกันเชิงโครงสร้าง
         ไม่ใช่เพราะมีคนคอยดูให้ตรง */
      /* ⭐ **ลงคิวซ้ำได้เมื่อใบมีวันแต่ไม่มีนัด** — พิสูจน์จากของจริง ไม่ใช่จากธงที่
         client ส่งมา · เส้นนี้คือทางกู้เมื่อครึ่งหลังของการลงคิวล้ม (สร้างนัดไม่สำเร็จ
         หรือนัดถูกลบทิ้ง) ⇒ กดยืนยัน **วันเดิม** ได้โดยไม่ต้องเลื่อนวันปลอม */
      /* ⚠️ **"ไม่มีนัด" = ไม่มีนัดที่ยัง *เปิด* อยู่** ไม่ใช่ "ไม่เคยมีนัด" — ใบที่ไป
         แล้วเข้าไม่ได้ (`unable`) หรือยกเลิกนัดไป ต้องลงคิวใหม่ได้ทันที รวมถึงวันเดิม
         (ไปเช้าเข้าไม่ได้ แล้วนัดใหม่บ่ายวันเดียวกันเป็นเรื่องปกติของงานจริง) ·
         ชุดที่ตัดสินคือชุดเดียวกับ index ของ mig 0316 */
      requeue = requestNeedsRef(before.kind, 'site')
        && !!String(before.committedDueDate ?? '').trim()
        && !(await findSurveyVisit(supabase, id, { openOnly: true }));
      // รอบแก้ ≠ ลงคิวซ้ำเพราะนัดไม่เกิด — ไม่งั้นเธรดขึ้น "แจ้งกำหนดส่งรอบแก้" ทั้งที่ไม่ใช่
      const rework = !requeue && !!String(before.committedDueDate ?? '').trim();
      const err = commitDueRequestError(before, {
        committedDueDate: body.committedDueDate, requeue,
      });
      if (err) return Response.json({ error: err }, { status: /ระบุวัน/.test(err) ? 400 : 409 });

      /* ── ประเมินพื้นที่: ก้าวนี้คือ **"ลงคิว"** ไม่ใช่แค่แจ้งวัน (แผน เฟส 2) ─────
         ⭐ วัน + เวลา + เจ้าหน้าที่ + นัดบนตาราง เกิดพร้อมกันในจังหวะเดียว — แยกเป็นสองปุ่ม
            เมื่อไรจะมีใบที่แจ้งวันแล้วแต่ไม่มีนัด (เจ้าหน้าที่ไม่เห็นงาน) หรือมีนัดที่ใบไม่รู้
         ⚠️ ตรวจให้ครบ **ก่อน** เขียนอะไรลงใบ — ตกด่านกลางทางแล้วใบจะถือวันของนัดที่
            ไม่มีอยู่จริง */
      let technician = null;
      if (requestNeedsRef(before.kind, 'site')) {
        const scheduleError = surveyScheduleError(body, before);
        if (scheduleError) return Response.json({ error: scheduleError }, { status: 400 });
        /* 🔴 **เจ้าหน้าที่ต้องมีจริงและรับงานเข้าไซต์ได้** — ของเดิมตรวจแค่ว่า `assigneeId`
           ไม่ว่าง และเชื่อ `assigneeName` ที่ client ส่งมาตรง ๆ ⇒ ยิง API เองใส่ id
           อะไรก็ได้ แล้วนัดจะถือชื่อที่ไม่ตรงกับใคร (ตารางเจ้าหน้าที่ชี้คนที่ไม่มีอยู่)
           ⚠️ ชื่อเอาจากทะเบียนเสมอ ไม่ใช่จาก body — แพตเทิร์นเดียวกับ customerName
              ที่ทุก route ในรีโปนี้อ่านจากทะเบียนแทนค่าที่จอส่งมา */
        const directory = await loadUserDirectory(supabase);
        technician = directory.get(String(body.assigneeId).trim()) || null;
        if (!technician || technician.disabled) {
          return Response.json({ error: 'ไม่พบบัญชีเจ้าหน้าที่บริการที่เลือก' }, { status: 400 });
        }
        if (!canBeServiceAssignee(technician)) {
          return Response.json({
            error: `${technician.name} รับงานเข้าไซต์ไม่ได้ — ต้องเป็นฝ่ายบริการ (TS) หรือทีมขาย SV`,
          }, { status: 400 });
        }
      }

      patch.committedDueDate = String(body.committedDueDate).trim();
      /* ⭐ **ตราเวลาที่ลงวัน** (mig 0288) — ตัวเดียวที่ตอบได้ว่าวันที่ถืออยู่เป็นของ
         รอบไหน · ขาดไปเมื่อไร ใบจะค้างอยู่ขั้น "แจ้งกำหนดส่ง" ตลอดกาลเพราะแถวรอบแก้
         เกิดหลัง `dueCommittedAt` ที่ยังเป็น NULL ไม่ได้ (NULL = ไม่ค้าง) แต่ใบที่เคย
         มีค่าแล้วจะไม่มีอะไรมาขยับให้ */
      patch.dueCommittedAt = nowIso;
      /* เวลานัด + เจ้าหน้าที่ ของใบประเมิน — เก็บบนใบด้วย ไม่ใช่เฉพาะบนนัด
         ⚠️ คิว/หน้ารายละเอียดอ่านจากใบ ไม่ได้ join นัดทุกแถว ⇒ ค่าที่ใบไม่มี = ค่าที่
            ไม่มีใครเห็นจนกว่าจะเปิดหน้าตารางเจ้าหน้าที่ */
      if (requestNeedsRef(before.kind, 'site')) {
        patch.committedDueTime = String(body.committedDueTime ?? '').trim() || null;
        /* ⭐ **วันส่งผล — คำสัญญาที่ฝ่ายขายรออยู่จริง** (มติผู้ใช้ 2026-09-21 · mig 0368)
           ⚠️ รูปร่าง/ลำดับวันถูกตรวจไปแล้วที่ `surveyScheduleError` ข้างบน — ที่นี่เขียนอย่างเดียว
              (กฎอยู่ที่เดียว ไม่ใช่สองที่ที่ต้องคอยให้ตรงกัน) */
        patch.committedResultDate = String(body.committedResultDate).trim();
        patch.assigneeId = technician.id;
        patch.assigneeName = technician.name || null;
        patch.assignedAt = nowIso;
      }

      // เหตุผลไม่บังคับ — ครั้งแรกยังไม่มีคำสัญญาเดิมให้ต้องอธิบาย (ต่างจากการเลื่อน)
      const note = String(body.reason ?? '').trim();
      if (note.length > 500) {
        return Response.json({ error: 'เหตุผลยาวเกิน 500 ตัวอักษร' }, { status: 400 });
      }
      eventReason = note || null;
      /* ⚠️ **รอบแก้ต้องบอกวันเดิมด้วย** — ไม่ใช่เพราะเลื่อน แต่เพราะคนอ่านย้อนหลัง
         ต้องแยกออกว่า 05/09 นี้เป็นวันของรอบใหม่ ไม่ใช่การแก้ตัวเลข 14/08 ที่ค้างอยู่ */
      summary = rework
        ? `แจ้งกำหนดส่งรอบแก้ ${patch.committedDueDate} (รอบก่อน ${before.committedDueDate})`
          + (note ? ` — ${note}` : '')
        : `แจ้งกำหนดส่ง ${patch.committedDueDate}${note ? ` — ${note}` : ''}`;
      if (requestNeedsRef(before.kind, 'site')) {
        /* ⚠️ **เธรดต้องพูดทั้งสองวัน** — ผู้ขออ่านเธรดเพื่อรู้ว่าจะได้ตัวเลขวันไหน
           บอกแต่วันนัดเข้าพื้นที่ = ตอบคำถามที่เขาไม่ได้ถาม */
        summary = `ลงคิวเข้าพื้นที่ ${patch.committedDueDate}`
          + (patch.committedDueTime ? ` ${patch.committedDueTime}` : '')
          + (patch.assigneeName ? ` · ${patch.assigneeName}` : '')
          + ` · ส่งผล ${patch.committedResultDate}`
          + (note ? ` — ${note}` : '');
      }
    } else if (action === 'update') {
      // ⭐ **แก้คำร้องที่ยังไม่ถูกรับเรื่อง** (มติผู้ใช้ 2026-08-09) — ก่อนหน้านี้
      // ใบที่บันทึกแล้วแก้ไม่ได้เลยสักช่อง ต้องลบทิ้งแล้วเปิดใหม่
      // ⚠️ กฎว่า "ใครแก้ได้ ตอนไหน ช่องไหน" อยู่ใน `lib/requests/requestEdit.js`
      // ที่เดียว — หน้าจอถามตัวเดียวกันเพื่อไม่ให้ปุ่มกับ API เห็นไม่ตรงกัน
      const denied = requestEditError(before, user);
      if (denied) return Response.json({ error: denied }, { status: 403 });

      const next = requestEditPatch(body);

      /* ⭐ ที่อยู่ลูกค้าของใบขอเอกสาร (ม-167 · mig 0440) — แก้ได้จังหวะเดียวกับหัวใบ · ไม่ส่งคีย์ = ไม่แตะ · ว่าง = กลับไปที่อยู่หลัก
         ต้องเป็นที่อยู่ของลูกค้าของใบ (ทางแก้เปลี่ยนดีลไม่ได้ ⇒ ลูกค้าคือ `before.customerId`) · ค่าเดิมไม่เปลี่ยน = ไม่อ่านทะเบียน */
      if (Object.prototype.hasOwnProperty.call(body, 'customerAddressId') && requestLineShape(before) === 'document') {
        const wantedAddress = String(body.customerAddressId ?? '').trim() || null;
        if (wantedAddress !== (before.customerAddressId || null)) {
          if (wantedAddress) {
            let addressCustomer;
            try {
              addressCustomer = await loadDocCustomerRow(supabase, before.customerId);
            } catch (e) {
              return Response.json({ error: e?.message || String(e) }, { status: 500 });
            }
            const addressError = docCustomerAddressError(addressCustomer, wantedAddress);
            if (addressError) return Response.json({ error: addressError }, { status: 400 });
          }
          next.customerAddressId = wantedAddress;
        }
      }

      /* ⭐ ม-164 PR-4 — "ต่อจากคำร้อง" แก้ได้ในจังหวะเดียวกับช่องอื่นของหัวใบ · ไม่ส่งคีย์มา = ไม่แตะของเดิม ·
         ส่งค่าว่าง = ถอดลิงก์ · ลูกค้ามาจากใบ (ทางนี้เปลี่ยนดีลไม่ได้) */
      if (Object.prototype.hasOwnProperty.call(body, 'continuesRequestId')
          && requestCloseNeedsSoConfirm(before.kind)) {
        const { error: continueError, prev } = await checkContinueTarget(supabase, {
          prevId: body.continuesRequestId, requestId: id, kind: before.kind, customerId: before.customerId,
        });
        if (continueError) return Response.json({ error: continueError }, { status: 400 });
        next.continuesRequestId = prev?.id || null;
      }

      /* ── รูปแบบงาน (พัฒนาสูตร standard ↔ NPD · มติ 2026-09-09) ───────────
         ⚠️ **ไม่ได้อยู่ใน `REQUEST_EDIT_PATCH_FIELDS` โดยตั้งใจ** — ช่องในลิสต์นั้น
         เป็นข้อความล้วนที่เขียนทับได้เสมอ ส่วนรูปแบบมีด่านของตัวเอง (สถานะ · เลขที่
         แบบฟอร์ม · แถวที่ค้างอยู่) ⇒ ปนเข้าไปในลิสต์คือด่านที่ไม่มีใครเห็น
         ⚠️ ไม่ส่งคีย์มา = ไม่แตะของเดิม (แพตเทิร์นเดียวกับ items/pdrTargets) */
      /* 🔴 **เฉพาะหัวข้อที่มีรูปแบบให้เลือก และห้ามเขียน null** (ผลรีวิวก่อน merge 2026-09-11)
         🐞 เดิมแปลงทุกค่าที่ส่งมาด้วย `requestVariantKey` ซึ่งคืน null ให้หัวข้อที่ไม่มีรูปแบบ
            ⇒ patch ได้ `variant: null` ลงคอลัมน์ NOT NULL (mig 0351) ⇒ **แก้ใบหัวข้ออื่นทุกใบ
            ได้ 500** (ฟอร์มแก้ส่ง `variant` มาเสมอ) และใบพัฒนากลิ่นบันทึก PDR ต่อไม่ได้
         ⚠️ ค่าที่ไม่รู้จักต้องตีกลับ ไม่ใช่แปลงเป็นรูปแบบตั้งต้นเงียบ ๆ — ไม่งั้นใบ NPD
            ที่ส่งค่าเพี้ยนมาจะถูกสลับกลับเป็น Standard โดยไม่มีใครสั่ง
         ⚠️ ค่าว่าง = ไม่แตะของเดิม (ฟอร์มเก่าที่ยังไม่รู้จักช่องนี้) */
      const variantPick = requestEditVariant(before, body.variant);
      if (variantPick.error) return Response.json({ error: variantPick.error }, { status: 400 });
      if (variantPick.variant !== undefined) next.variant = variantPick.variant;
      /* 🔴 **ใบยืนยันหน้างานเปลี่ยนวิธีไม่ได้** (งวด S5 B-6 · R2 · N25) — S4 ให้ร่างประเมินพื้นที่ทุกใบสลับวิธีได้ ⇒ PATCH ตรงครั้งเดียว
            จะทำให้ใบยืนยันกลายเป็นใบจากแบบ · ตีกลับก่อนด่านสวิตช์ของ S4 ก่อนรอบลองตั้งวิธี และก่อนเขียนอะไรทั้งนั้น
         ⚠️ ฟอร์มแก้ส่ง `variant` มาทุกครั้ง — ใบยืนยันถือ `'standard'` ⇒ บันทึกปกติผ่าน · การสลับรายพื้นที่ของหัวหน้าหลังรับเรื่อง
            เป็นอีก route (S2a) ยังทำได้ */
      if (before.surveyConfirmOfId && next.variant !== undefined && next.variant !== 'standard') {
        return Response.json({ error: SURVEY_CONFIRM_VARIANT_ERROR }, { status: 409 });
      }
      /* ⭐ **ขอสลับไปประเมินจากแบบขณะสวิตช์ปิด = ตีกลับ** (ประเมินจากแบบ งวด 4 · S4 A-5 ①)
         ⚠️ ใบที่เป็นประเมินจากแบบอยู่แล้ว (`current`) บันทึกต่อได้ — สวิตช์ที่ถูกปิดทีหลังต้องไม่ทำให้ร่างเดิมแก้ไม่ได้ */
      const variantRefusal = requestNeedsRef(before.kind, 'site')
        ? surveyVariantRefusal({ variant: next.variant, enabled: surveyDrawingMethodEnabled(), current: before.variant })
        : null;
      if (variantRefusal) return Response.json({ error: variantRefusal }, { status: 409 });
      /* ⭐ **รูปทรงของใบหลังบันทึกนี้** — บรรทัดต้องตัดสินด้วยรูปแบบปลายทาง ไม่ใช่ของเดิม
         🐞 เดิมใช้ `before` ⇒ standard → NPD: ฟอร์มล้างแถวเหลือ `[]` แล้วตกด่าน "ต้องมีรายการ
            อย่างน้อย 1 รายการ" · NPD → standard: แถวที่เพิ่งกรอกถูกข้าม แล้วตกด่านเดียวกัน
            ⇒ สลับไม่ได้ทั้งสองทิศ (ผลรีวิวก่อน merge 2026-09-11) */
      const target = next.variant ? { ...before, variant: next.variant } : before;
      const switching = next.variant !== undefined && next.variant !== requestVariantKey(before);
      if (switching) {
        // ⚠️ ด่านคนตัวเดียวกับที่จอเทาปุ่ม (`requestVariantSideLock`) — ฝ่ายปลายทางแก้หัวใบได้
        //    ตอนรอรับเรื่อง แต่สลับรูปแบบไม่ได้ (PDR ช่วงนั้นเป็นของผู้ขอ)
        const sideLock = requestVariantSideLock(canManageRequest(user, before), before.kind);
        if (sideLock) return Response.json({ error: sideLock }, { status: 403 });
        /* ⭐ **สลับเข้า NPD หลังส่งแล้ว = ต้องผ่านกฎตอนกดส่งของ NPD ในบันทึกเดียวกัน** (ผลรีวิวรอบสอง)
           🐞 ไม่ตรวจ ⇒ ก้าวนี้บันทึก (รายการเดิมถูกลบ) แล้วก้าว PDR ตกด่าน "ต้องมีสินค้า/กลิ่น" ⇒
              ใบรอรับเรื่องที่เป็น NPD เปล่า · ฟอร์มส่ง `pdrTargets` มากับ `...editDraft` อยู่แล้ว
           ⚠️ ตรวจก่อนเขียนอะไรทั้งนั้น · ตัวเขียนจริงยังเป็นก้าว `pdr` ข้างหลัง (สิทธิ์คนละชุด) */
        /* ⚠️ **ทุกสถานะ ไม่ใช่เฉพาะหลังส่ง** (ผลรีวิวรอบสาม) — ร่างที่สลับเข้า NPD แล้วก้าว PDR
           ตกด่าน (เช่นแถวสินค้าอ้างหมวดที่ถอดออกจาก 1.11) = รูปแบบถูกสลับ + รายการเดิมถูกลบ
           ทั้งที่ของที่กรอกไม่ถูกบันทึก · ตรวจชุดเดียวกับก้าว `pdr` ก่อนเขียนอะไรทั้งนั้น
           ส่วน "ต้องมีสินค้า + กลิ่น" เป็นกฎของใบที่ส่งแล้วเท่านั้น (ร่างเว้นว่างได้) */
        if (requestUsesPdr(target)) {
          const checkedPdr = normalizePdr(body.pdr);
          if (checkedPdr.error) return Response.json({ error: checkedPdr.error }, { status: 400 });
          const submitted = before.status !== 'draft';
          if (Array.isArray(body.pdrTargets)) {
            const { targets: switchTargets, error: switchTargetError } = normalizePdrTargets(body.pdrTargets, {
              categoryCodes: checkedPdr.columns.pdrProductKinds || before.pdrProductKinds || [],
              pickScent: requestPdrRowsPickScent(target),
            });
            if (switchTargetError) return Response.json({ error: switchTargetError }, { status: 400 });
            if (requestPdrRowsPickScent(target) && submitted) {
              const submitError = pdrTargetsSubmitError(switchTargets);
              if (submitError) return Response.json({ error: submitError }, { status: 400 });
            }
            const scentCheck = await pdrTargetScentCheck(supabase, switchTargets, {
              customerId: before.customerId,
              keep: pdrTargetKeep(before.targets, body.pdrTargets),
            });
            if (scentCheck.error) return Response.json({ error: scentCheck.error }, { status: 400 });
          } else if (requestPdrRowsPickScent(target) && submitted) {
            return Response.json({ error: pdrTargetsSubmitError([]) }, { status: 400 });
          }
          /* ⭐ กฎกดส่งอีกข้อของใบ PDR — ติ๊ก "มีภาพประกอบ" แล้วต้องแนบไฟล์ · ใบที่ส่งมาเป็น Standard
             ไม่เคยผ่านข้อนี้ (ตรวจเฉพาะใบที่ใช้ PDR ตอนกดส่ง) ⇒ สลับเข้า PDR หลังส่งต้องตรวจที่นี่
             (รีวิวรอบสี่) */
          if (submitted) {
            const artworkError = pdrArtworkError(
              { packagingArtwork: checkedPdr.columns.pdrPackagingArtwork },
              { attachmentCount: (await listAttachments('dept_request', id)).length, stage: 'submit' },
            );
            if (artworkError) return Response.json({ error: artworkError }, { status: 400 });
          }
        }
      }

      /* ── เวลาที่ต้องการให้เข้าพื้นที่ (หัวข้อที่มีสถานที่) ────────────────────
         🐞 ช่อง "ช่วงเวลาที่ต้องการ" **กางอยู่บนฟอร์มแก้** (`showTime` ของ
            RequestEditableFields) แต่ `requestEditPatch` ไม่มีคีย์นี้ ⇒ คนแก้เวลาแล้ว
            กดบันทึกได้ 200 โดยค่าไม่เคยถึง DB — อาการ "แก้แล้วหายเงียบ" ตัวเดียวกับที่
            บล็อกอ้างอิง QT/SO ข้างล่างเขียนเตือนไว้
         ⚠️ ถามทะเบียน (`requestNeedsRef(..., 'site')`) ไม่ใช่เทียบ kind ตรง ๆ (ม-34)
         ⚠️ ไม่ส่งคีย์มา = ไม่แตะของเดิม (ผู้เรียกที่แก้แค่ช่องอื่น) */
      /* ⭐ **ใบที่มีแต่วันรับผล** (ประเมินจากแบบ — รูปแบบของใบ *หลัง* บันทึกนี้ · S4 A-5 ③) ไม่มีการนัด ⇒ ไม่มีช่วงเวลา
         และวันรับผลไม่เทียบกับวันเข้าพื้นที่ · `requestedDueDate` = กระจกของวันรับผล (เขียนข้างล่าง ก่อนด่านรูปทรง) */
      const resultOnly = requestNeedsRef(before.kind, 'site') && requestResultDateOnly(target);
      if (resultOnly) {
        next.requestedDueTime = null;
      } else if (requestNeedsRef(before.kind, 'site') && body.requestedDueTime !== undefined) {
        const parsed = normalizeSurveyTime(body.requestedDueTime);
        if (parsed.error) return Response.json({ error: parsed.error }, { status: 400 });
        next.requestedDueTime = parsed.value;
      }

      /* ── วันที่ต้องการรับผล (mig 0368) ───────────────────────────────────
         ⭐ แก้ได้เหมือนวันที่ต้องการให้เข้าพื้นที่ — สองช่องนี้เกิดคู่กันบนฟอร์มเดียวกัน
            ⇒ แก้ได้ช่องเดียวคือช่องที่เหลือกลายเป็นค่าที่แก้ไม่ได้โดยไม่มีเหตุผล
         ⚠️ เทียบกับวันเข้าพื้นที่ **ของใบหลังแก้** (`next.requestedDueDate`) ไม่ใช่ของเดิม
            — ฟอร์มส่งสองช่องมาพร้อมกันเสมอ ⇒ เทียบกับของเดิมจะตีกลับการแก้ที่ถูกต้อง
         ⚠️ ไม่ส่งคีย์มา = ไม่แตะของเดิม (ผู้เรียกที่แก้แค่ช่องอื่น) */
      if (requestNeedsRef(before.kind, 'site') && body.requestedResultDate !== undefined) {
        const parsed = normalizeSurveyRequestedResult(
          body.requestedResultDate,
          resultOnly ? null : (next.requestedDueDate || before.requestedDueDate),
        );
        if (parsed.error) return Response.json({ error: parsed.error }, { status: 400 });
        next.requestedResultDate = parsed.value;
      }
      /* 🔴 server เขียนกระจกเอง ไม่เชื่อค่าที่ฟอร์มส่งมา — คอลัมน์ต้องมีค่า (ด่านแก้ใบทั่วไปบังคับ) ·
         ตัวอ่าน "วันที่ผู้ขออยากให้เข้า" ทุกตัวผ่าน `surveyWishedVisit` ซึ่งไม่อ่านกระจกนี้เป็นวันเข้าพื้นที่
         ⚠️ สลับกลับเป็นลงหน้างาน: ฟอร์มล้างกระจกทิ้ง ⇒ ไม่กรอกวันเข้าพื้นที่ใหม่ = ด่านรูปทรงตีกลับ */
      if (resultOnly) {
        next.requestedDueDate = next.requestedResultDate ?? before.requestedResultDate ?? null;
      }

      /* ── บรรทัด (มติผู้ใช้ 2026-08-24) ───────────────────────────────────
         ⭐ **หัวข้อที่เนื้องานอยู่ในบรรทัดต้องแก้บรรทัดได้** — ขอเอกสาร/ขอใบวางบิล
         เลือกชนิดผิดหรือพิมพ์รายละเอียดตกไปบรรทัดหนึ่ง เคยต้องลบทั้งใบเปิดใหม่
         ⚠️ **ตัวตรวจตัวเดียวกับ POST** (`normalizeLinesFor` + `resolveLineLabels`)
         ไม่ใช่กฎชุดที่สอง · ที่เพิ่มมาคือ "แถวไหนคือแถวไหน" (`requestLineDiff`)
         ⚠️ ไม่ส่ง `items` มา = ไม่แตะบรรทัดเลย (ผู้เรียกที่แก้แค่หัวใบ) — แพตเทิร์น
         เดียวกับ `pdrTargets` · ส่งอาเรย์ว่างมาถูกตีกลับที่ `normalizeLinesFor`
         ด้วยข้อความ "ต้องมีรายการอย่างน้อย 1 รายการ" ตัวเดียวกับตอนเปิดใบ */
      let nextItems = before.items;
      if (Array.isArray(body.items) && requestUsesItems(before) && !requestUsesItems(target)) {
        /* ⭐ สลับไปรูปแบบที่ไม่มีตาราง — ฟอร์มถามยืนยันแล้วล้างแถวเหลือ `[]` ⇒ บันทึกครั้งเดียว
           ลบแถวเดิม + สลับรูปแบบ · ส่งแถวค้างมา = ปล่อยให้ `requestVariantSwitchError` ข้างล่าง
           ตีกลับพร้อมจำนวนแถว (ด่านนั้นอ่าน `nextItems` ชุดนี้) ไม่ลบให้เอง */
        if (body.items.length) {
          nextItems = body.items;
        } else {
          const plan = requestLineDiff(before.items, [], { lineShape: requestLineShape(before) });
          if (plan.error) return Response.json({ error: plan.error }, { status: 409 });
          const lineDenied = lineDiffIsEmpty(plan) ? null : requestLineEditError(before);
          if (lineDenied) return Response.json({ error: lineDenied }, { status: 409 });
          lineWrites = lineDiffIsEmpty(plan) ? null : plan;
          nextItems = [];
        }
      } else if (Array.isArray(body.items) && requestUsesItems(target)) {
        const lineShape = requestLineShape(target);
        if (!lineShapeEditable(lineShape)) {
          return Response.json({
            error: 'รายการของหัวข้อนี้ไม่ได้กรอกตอนเปิดใบ — แก้ทางนี้ไม่ได้',
          }, { status: 400 });
        }
        const normalized = normalizeLinesFor(lineShape, body.items, {
          dept: before.dept, kindLabel: requestKindLabel(before.kind),
        });
        if (normalized.error) return Response.json({ error: normalized.error }, { status: 400 });

        const resolvedLines = await resolveLineLabels(supabase, normalized.items, {
          lineShape, customerId: before.customerId,
        });
        if (resolvedLines.error) {
          return Response.json({ error: resolvedLines.error }, { status: 400 });
        }

        const plan = requestLineDiff(before.items, resolvedLines.items, { lineShape });
        if (plan.error) return Response.json({ error: plan.error }, { status: 409 });
        /* ⭐ **บรรทัดหยุดแก้ตอนรับเรื่อง** (มติผู้ใช้ 2026-09-01) — หัวใบยังแก้ได้ในขั้น
           ดำเนินการ แต่บรรทัดไม่ · แถวเดิมถูก `requestLineDiff` กันรายแถวอยู่แล้ว
           (ทุกแถวมี `ackAt` หลังรับเรื่อง) แต่ **แถวใหม่ไม่มีด่านนั้น** ⇒ ต้องกันที่ขั้นของใบ
           ⚠️ ตรวจ **หลัง** diff โดยตั้งใจ — ฟอร์มแก้ส่ง `items` มาทุกครั้งแม้ไม่ได้แตะ
           บรรทัดเลย ⇒ กั้นก่อน diff = คนที่แก้แค่ชื่อเรื่องหลังรับเรื่องโดนปฏิเสธทั้งใบ */
        const lineDenied = lineDiffIsEmpty(plan) ? null : requestLineEditError(before);
        if (lineDenied) return Response.json({ error: lineDenied }, { status: 409 });
        lineWrites = lineDiffIsEmpty(plan) ? null : plan;
        nextItems = resolvedLines.items;
      }

      /* ── ยอดที่ขอวางบิล (มติเดียวกัน) ────────────────────────────────────
         ⚠️ **คิดใหม่จากยอดจริงของใบ ไม่เชื่อค่าที่ client แนบมา** — กฎเดียวกับ POST
         · `quotationId` แก้ไม่ได้ ⇒ ฐานยังเป็นใบเดิมเสมอ แต่ยอดของใบนั้นขยับได้
         (แก้ใบเสนอราคาแล้วอนุมัติใหม่) จึงต้องอ่านสด ไม่ใช้ `billBaseAmount` ที่
         ประทับไว้ตอนเปิด */
      if (requestNeedsRef(before.kind, 'quotation')
        && (body.billPercent != null || body.billAmount != null)) {
        const { data: qtRow, error: qtError } = await supabase
          .from('quotations').select('id, "totalAmount"')
          .eq('id', before.quotationId).maybeSingle();
        if (qtError) return Response.json({ error: qtError.message }, { status: 500 });
        if (!qtRow) return Response.json({ error: 'ไม่พบใบเสนอราคาของคำร้องนี้' }, { status: 409 });
        const bill = resolveBillAmount({
          percent: body.billPercent, amount: body.billAmount,
          baseAmount: Number(qtRow.totalAmount),
        });
        if (bill.error) return Response.json({ error: bill.error }, { status: 400 });
        next.billPercent = bill.percent;
        next.billAmount = bill.amount;
        next.billBaseAmount = Number(qtRow.totalAmount);
      }

      /* ── อ้างอิงเพิ่ม QT/SO/FG (มติเดียวกัน) ─────────────────────────────
         ⭐ ฟอร์มแก้เป็นฟอร์มเดียวกับตอนสร้าง ⇒ ช่องพวกนี้กางอยู่บนจอ · ไม่รับที่นี่
         = ผู้ใช้แก้แล้วหายเงียบ ซึ่งเป็นอาการเดิมที่ใบนี้มาแก้พอดี
         ⚠️ ด่านก้อนเดียวกับ POST (`resolveOptionalRefs`) — "มีจริง + อยู่ดีลเดียวกัน"
         ⚠️ **ดีลของใบเป็นตัวอ้างอิง ไม่ใช่ค่าที่ client ส่ง** — `dealId` แก้ทางนี้ไม่ได้ */
      const { patch: refPatch, error: refError } = await resolveOptionalRefs(
        supabase, before.kind, body, { dealId: before.dealId },
      );
      if (refError) return Response.json({ error: refError }, { status: 400 });
      Object.assign(next, refPatch);

      // ⚠️ ด่านรูปทรงเดียวกับตอนเปิดใบ — ชื่อเรื่องบังคับ · วันที่ต้องมีและถูกรูปแบบ ·
      // ด่วนต้องมีเหตุผล · ส่งของเดิมที่ไม่ได้แก้เข้าไปด้วยเพื่อให้ด่านเห็นใบทั้งใบ
      // ⚠️ ใช้ **บรรทัดชุดใหม่** — ลบแถวจนหมดต้องตกที่ "ต้องมีรายการอย่างน้อย 1 รายการ"
      // ไม่ใช่ผ่านเพราะด่านมองแถวเดิมที่กำลังจะถูกลบ
      /* 🐞 **ใบประเมินแก้ไม่ได้เลยสักครั้ง** — ด่านรูปทรงมีข้อ "ต้องมีพื้นที่อย่างน้อย
         1 รายการ" ซึ่งอ่านจาก `body.zones` · ทางแก้ใบไม่ได้ส่งคีย์นั้นมา (พื้นที่แก้ที่
         บล็อกของมันเอง ไม่ใช่ผ่านฟอร์มแก้หัวใบ) ⇒ ทุกการกดบันทึกตกด่านทันที
         ⇒ ส่ง **แถวพื้นที่ที่มีอยู่จริง** เข้าไปให้ด่านเห็นใบทั้งใบตามเจตนาของมัน
         (`findRequest` โหลด `surveyZones` มาให้แล้วสำหรับหัวข้อนี้) */
      // ⚠️ `variant` = รูปแบบของใบ **หลังบันทึกนี้** ไม่ใช่ค่าดิบในแถว (หัวข้อที่ไม่มีรูปแบบ = ไม่ส่ง)
      /* ⭐ ใบ PDR: ด่วนคิดเองจากประเภทงาน + วันที่ต้องการรับงาน (มติเจ้าของ 17/12/2026) — ทับสวิตช์ที่ส่งมา
         ⚠️ ใบที่ยื่นแล้วนับจากวันยื่น ไม่ใช่วันนี้ — แก้หัวใบทีหลังต้องไม่ทำให้งานกลายเป็นด่วนเพราะเวลาผ่านไปเอง
         ⚠️ ประเภทงานอยู่ในแบบฟอร์ม PDR — ส่งมาด้วยก็ใช้ค่าใหม่ ไม่ส่ง = ค่าเดิมของใบ */
      if (requestUsesPdr(target)) {
        const pdrBody = body.pdr && typeof body.pdr === 'object' ? body.pdr : null;
        Object.assign(next, pdrUrgencyColumns({
          scentSource: requestPdrScentSource(target),
          jobType: pdrBody && 'requestType' in pdrBody ? String(pdrBody.requestType || '') : (before.pdrRequestType || ''),
          dueDate: next.requestedDueDate || '',
          today: before.submittedAt ? businessDayKey(before.submittedAt) : null,
        }));
      }
      const shapeError = requestShapeError(before.kind, {
        zones: before.surveyZones || [],
        ...before, ...next,
        variant: requestVariantKey(target) ?? undefined,
        items: nextItems,
      });
      if (shapeError) return Response.json({ error: shapeError }, { status: 400 });

      /* ⚠️ **ด่านสลับรูปแบบอ่านบรรทัดชุดใหม่** ด้วยเหตุผลเดียวกับด่านรูปทรงข้างบน —
         ลบแถวออกให้หมดแล้วสลับเป็น NPD ในการกดบันทึกครั้งเดียวต้องผ่านได้
         (`variantSwitch.js` อธิบายว่าทำไมด่านนี้ไม่ลบแถวให้เอง) */
      if (next.variant !== undefined) {
        const switchError = requestVariantSwitchError(before, next.variant, nextItems);
        if (switchError) return Response.json({ error: switchError }, { status: 409 });
      }

      /* ⭐ **ร่างประเมินพื้นที่ที่เปลี่ยนวิธี: ถามแถวพื้นที่ก่อนเขียนหัวใบ** (ประเมินจากแบบ งวด 4 · S4 A-5 ⑤ · O8)
         ⭐ มติเจ้าของ 19/10 (O8 = ข): สลับ **เป็นลงหน้างาน** บนร่างที่ถูกตีกลับหลังหัวหน้าบันทึกผลจากแบบแล้ว = **รับ** —
            ขั้นตั้งวิธีหลังบันทึกหัวใบประทับแถวที่มีผลว่า "สลับแล้ว" ในนามฝ่ายขาย ⇒ ด่านขนาดของช่างบังคับวัดใหม่
         🔴 สลับ **เป็นจากแบบ** ทั้งที่แถวมีผลลงหน้างาน = 409 **ไม่บันทึกอะไรเลย** รวมทั้ง `variant` (ตราในนามฝ่ายขายจะขึ้นชื่อ
            ฝ่ายขายเป็นผู้ประเมินจากแบบของตัวเลขที่ช่างวัด) — ทางออก: คงวิธีเดิม ส่งคำร้อง แล้วให้หัวหน้า TS สลับรายพื้นที่
         ⚠️ อ่านพัง = 500 ยังไม่ได้เขียนอะไร กดใหม่ได้ · บันทึกที่ไม่ได้เปลี่ยนวิธีไม่อ่านเลย */
      if (switching && before.status === 'draft' && requestNeedsRef(before.kind, 'site')) {
        const dry = await reseedSurveyZoneMethods(supabase, { requestId: id, variant: next.variant, dryRun: true });
        if (dry.error) return Response.json({ error: dry.error }, { status: 500 });
        if (dry.skipped === 'assessed') return Response.json({ error: SURVEY_RESEED_ASSESSED_ERROR }, { status: 409 });
      }

      Object.assign(patch, next);
      /* ⭐ **สลับรูปแบบต้องเห็นในเธรด** — มันเปลี่ยนรูปของทั้งใบ (ตารางรายการหาย ·
         แบบฟอร์ม PDR โผล่) ⇒ คนที่เปิดใบวันถัดมาต้องอ่านออกว่าใครเปลี่ยนตอนไหน
         ไม่ใช่เห็นแค่ "แก้ข้อมูลคำร้อง" เหมือนแก้ชื่อเรื่อง */
      if (switching) {
        const label = requestVariantLabel({ kind: before.kind, variant: next.variant });
        // ป้ายช่องมาจากทะเบียน ("วิธีประเมิน" ของประเมินพื้นที่) — พัฒนาสูตรได้ "รูปแบบงาน" เท่าเดิม
        variantField = requestVariantFieldLabel(before.kind);
        summary = `สลับ${variantField}เป็น ${label} · ${before.docNo || before.id}`;
        // 🐞 เดิมลงแค่ audit — คอมเมนต์ข้างบนบอกว่า "ต้องเห็นในเธรด" แต่เธรดขึ้นประโยคแก้ทั่วไป
        variantChange = label;
      } else {
        summary = `แก้ข้อมูลคำร้อง ${before.docNo || before.id}`;
      }
    } else if (action === 'pdr') {
      // ⭐ แก้แบบฟอร์ม PDR — สิทธิ์สลับมือที่จังหวะ "รับเรื่อง" (ดู lib/requests/pdrEdit.js)
      const denied = editPdrError(before, user);
      if (denied) return Response.json({ error: denied }, { status: 403 });

      const { columns, error: pdrError } = normalizePdr(body.pdr);
      if (pdrError) return Response.json({ error: pdrError }, { status: 400 });
      Object.assign(patch, columns);
      // ⭐ ประเภทงานเปลี่ยน = วันมาตรฐานเปลี่ยน ⇒ ด่วนคิดใหม่ (ตัวเดียวกับ POST/update · นับจากวันยื่นถ้ายื่นแล้ว)
      if (requestUsesPdr(before)) {
        Object.assign(patch, pdrUrgencyColumns({
          scentSource: requestPdrScentSource(before),
          jobType: columns.pdrRequestType || '',
          dueDate: before.requestedDueDate || '',
          today: before.submittedAt ? businessDayKey(before.submittedAt) : null,
        }));
      }

      /* ⭐ ข้อ 2.2/2.3 · ต้นทุน/ราคาขายรายสินค้า (mig 0229) — **ตรวจตรงนี้ ก่อนเขียน
         อะไรลง DB** ตามกฎเดียวกับที่ route สร้างใบเขียนไว้ ("ตรวจก่อน insert เสมอ") ·
         ตกด่านหลังบรีฟถูกเขียนไปแล้ว = ใบที่บันทึกครึ่งเดียวโดยผู้ใช้เห็นแค่ข้อความ error
         ⚠️ ไม่ส่ง `pdrTargets` มา = ไม่แตะของเดิมเลย (ผู้เรียกที่แก้แค่ส่วนอื่น) ·
         ส่งอาเรย์ว่างมา = สั่งลบทั้งชุด ซึ่งต่างกัน */
      let nextTargets = null;
      let nextTargetScents = [];
      if (Array.isArray(body.pdrTargets)) {
        const { targets, error: targetError } = normalizePdrTargets(body.pdrTargets, {
          categoryCodes: columns.pdrProductKinds || before.pdrProductKinds || [],
          // ⭐ ข้อ 2.1 กลิ่นรายสินค้า — ทะเบียนหัวข้อตัดสินจาก **ทั้งใบ** (kind + variant)
          pickScent: requestPdrRowsPickScent(before),
        });
        if (targetError) return Response.json({ error: targetError }, { status: 400 });
        /* ⚠️ ด่านเดียวกับตอนเปิดใบ — ลูกค้าของใบมาจาก `before` (ทางนี้เปลี่ยนดีลไม่ได้)
           ⭐ **ตรวจเฉพาะกลิ่นที่เพิ่งเลือก** (`keepIds` = กลิ่นที่ใบนี้ถืออยู่แล้ว) — 🐞 เดิมตรวจ
              ทุกแถวทุกครั้ง ⇒ กลิ่นที่ถูก "เลิกใช้" ทีหลังล็อก PDR ทั้งใบของทุกคำร้องที่อ้างมัน
              (แก้ช่องอื่นก็บันทึกไม่ได้) · กลิ่นที่ผ่านด่านไปแล้วตอนเลือกคือของที่ตกลงกันแล้ว */
        const checked = await pdrTargetScentCheck(supabase, targets, {
          customerId: before.customerId,
          // แถวเดิม (ฟอร์มพา `id` มาด้วย · `pdrTargetValuesFrom`) ที่ยังถือกลิ่นเดิม
          keep: pdrTargetKeep(before.targets, body.pdrTargets),
        });
        if (checked.error) return Response.json({ error: checked.error }, { status: 400 });
        /* ⭐ **ส่งแล้ว = กฎของตอนกดส่งยังต้องจริงอยู่** (ผลรีวิวก่อน merge 2026-09-11) — ร่างเว้น
           กลิ่นได้ แต่ใบที่ส่งไปแล้วถูกแก้จนไม่มีสินค้า/ไม่มีกลิ่นได้เมื่อไร RD ก็ถือใบที่ส่ง
           ของไม่ได้ (สูตรมีตัวตนเป็น หมวด × กลิ่น) · ด่านตัวเดียวกับ `submitRequestError` */
        if (requestPdrRowsPickScent(before) && before.status !== 'draft') {
          const submitError = pdrTargetsSubmitError(targets);
          if (submitError) return Response.json({ error: submitError }, { status: 400 });
        }
        nextTargets = targets;
        nextTargetScents = checked.scents;
        /* ⭐ **แถวงานของ NPD ตามแบบฟอร์มหลังรับเรื่อง** (ม-144) — คู่หมวด × กลิ่นใหม่งอกแถวงาน ·
           คู่ที่หายถอนแถวที่ยังไม่มีใครแตะ · ⚠️ คู่ที่หายแต่ส่งสูตร/มีผลลูกค้าแล้ว = **ปฏิเสธ**
           ตรงนี้ ก่อนเขียนอะไรทั้งนั้น (ของที่ส่งไปแล้วเอาออกจากใบเงียบ ๆ ไม่ได้)
           ⚠️ ก่อนรับเรื่องยังไม่มีแถวงาน (เกิดตอนรับเรื่อง) · ปิด/ยกเลิกแล้วแก้ PDR ไม่ได้อยู่แล้ว */
        if (requestUsesDeliveredRows(before) && requestPdrRowsPickScent(before)
            && ['acknowledged', 'answered'].includes(before.status)) {
          /* แถวต้นทางที่มีไฟล์แนบ — ถอนเงียบ ๆ ไม่ได้ (ถอน = กวาดไฟล์ทิ้ง ไม่มีถังขยะ) · ≤ 20 แถว ⇒ `.in()` ปลอดภัย */
          const rootIds = (before.items || [])
            .filter((r) => r.lineKind === 'product_dev' && !r.derivedFromItemId).map((r) => r.id);
          let rowsWithFiles = new Set();
          if (rootIds.length) {
            // `.limit` = ขอบเขตชัด (ถามแค่ "แถวไหนมีไฟล์" ของ ≤ 20 แถว · ด่าน check:rowcap)
            const { data: files, error: filesError } = await supabase.from('attachments')
              .select('entityId').eq('entityType', 'dept_request_item').in('entityId', rootIds)
              .limit(1000);
            // ⚠️ supabase ไม่ throw — อ่านพลาดต้องหยุด ไม่ใช่ถือว่า "ไม่มีไฟล์" แล้วกวาดทิ้ง
            if (filesError) throw filesError;
            rowsWithFiles = new Set((files || []).map((f) => f.entityId));
          }
          npdRowsPlan = planNpdWorkRows({ targets, items: before.items, rowsWithFiles });
          const rowsError = npdWorkRowsError(npdRowsPlan)
            // กลิ่นของคู่ใหม่ต้องผ่านด่านเจ้าของ แม้กลิ่นเดิมจะได้ข้อยกเว้นไม่ตรวจซ้ำตอนบันทึก
            || npdWorkRowsScentError(npdRowsPlan, targets, checked.scents, { customerId: before.customerId });
          if (rowsError) return Response.json({ error: rowsError }, { status: 409 });
          // แถวใหม่อยู่ใต้รอบรับเรื่องเดิม — วันรับเรื่องของใบ ไม่ใช่วันนี้ (กติกาเดียวกับแถวรอบแก้)
          npdRowsAck = {
            ackAt: before.acknowledgedAt ? businessDate(before.acknowledgedAt) : businessDate(),
            ackById: before.acknowledgedById ?? null,
            ackByName: before.acknowledgedByName ?? null,
          };
        }
      }

      /* ⭐ รูปทรงที่ไม่มีบรีฟกลิ่น (พัฒนาสูตร NPD · `pdrScents: 'registry'`) — ส่งบรีฟมา
         = ตีกลับ ไม่ใช่เขียนลงตารางที่ไม่มีจอไหนโชว์ · อาเรย์ว่างผ่านได้ (ไม่มีอะไรต้องทำ) */
      if (!requestUsesScentBriefs(before) && Array.isArray(body.briefs) && body.briefs.length) {
        return Response.json({
          error: 'รูปแบบงานนี้ไม่มีบรีฟกลิ่น — เลือกกลิ่นจากทะเบียนในรายการสินค้า (ข้อ 2.1) แทน',
        }, { status: 400 });
      }

      // บรีฟรายกลิ่น — เขียนทับทั้งชุด (แก้ = ส่งมาใหม่ทั้งก้อน ไม่ใช่ patch รายช่อง)
      //
      // ⚠️ **ไม่ลบแล้วสร้างใหม่** ถ้ามี direction ชี้อยู่ — `dept_request_items.briefId`
      // เป็น ON DELETE SET NULL ⇒ ลบบรีฟทิ้งแล้ว direction ที่ RD ส่งไปแล้วจะขาดจาก
      // บรีฟที่มันตอบ · จึงอัปเดตทับตาม id เดิม และห้ามเปลี่ยนจำนวนหลังมีของส่งแล้ว
      const { data: existing, error: loadError } = Array.isArray(body.briefs)
        ? await supabase.from('dept_request_scents').select('id').eq('requestId', id)
          .order('sortOrder', { ascending: true })
        : { data: null, error: null };
      if (loadError) throw loadError;

      // 🔴 **ใบที่ไม่มีบรีฟต้องยังบันทึกส่วนอื่นได้** (ผู้ใช้เจอเอง 2026-08-09) —
      // เดิมพอ `briefs` ว่าง `normalizeScentBriefs` ตีกลับ "ต้องมีบรีฟกลิ่นอย่างน้อย
      // 1 ก้อน" ⇒ คนที่กำลังแก้ *หมวดสินค้า* กดบันทึกแล้วโดนบล็อกด้วยเรื่องคนละส่วน
      // และไม่มีทางแก้ในจอนั้นเลย เพราะจำนวนบล็อกบรีฟมาจากใบสั่งขาย กดเพิ่มเองไม่ได้
      // ⇒ ไม่มีทั้งของเดิมและของใหม่ = ไม่มีอะไรต้องเขียน ข้ามไปเงียบ ๆ
      // ⚠️ **ยังไม่ข้ามเมื่อของเดิมมีอยู่** — ส่งอาเรย์ว่างมาทับใบที่มีบรีฟแล้วคือคำสั่ง
      // ลบทั้งชุด ซึ่งต้องโดนตีกลับเหมือนเดิม (direction ที่ส่งไปแล้วผูกกับบรีฟอยู่)
      if (Array.isArray(body.briefs) && (body.briefs.length || (existing || []).length)) {
        const delivered = (before.items || []).some((i) => i.briefId);
        if (delivered && body.briefs.length !== (existing || []).length) {
          return Response.json({
            error: 'ส่งของไปแล้ว — เปลี่ยนจำนวนบรีฟไม่ได้ เพราะของที่ส่งไปผูกกับบรีฟเดิมอยู่',
          }, { status: 409 });
        }

        const { briefs, error: briefError } = normalizeScentBriefs(body.briefs, {});
        if (briefError) return Response.json({ error: briefError }, { status: 400 });
        /* ⭐ ม-164 PR-4 — กลิ่นตั้งต้นของบรีฟเป็นของลูกค้าเจ้าของใบ · ตรวจเฉพาะกลิ่นที่เพิ่งเลือก (กลิ่นเดิมของบรีฟไม่ตรวจซ้ำ ·
           กติกาเดียวกับกลิ่นรายแถว 2.1) */
        const heldSources = new Set((before.briefs || []).map((b) => b.sourceScentId).filter(Boolean));
        const sourceError = await briefSourceScentError(supabase, briefs, {
          customerId: before.customerId, keep: (scentId) => heldSources.has(scentId),
        });
        if (sourceError) return Response.json({ error: sourceError }, { status: 400 });

        for (let i = 0; i < briefs.length; i += 1) {
          const row = briefs[i];
          const target = (existing || [])[i];
          const values = {
            requestId: id,
            sortOrder: row.sortOrder,
            label: row.label,
            brief: row.brief,
            researchTopic: row.researchTopic,
            // ฟอร์มใหม่ (mig 0444) — ทดสอบ / วิจัยของบรีฟก้อนนี้
            researchMode: row.researchMode,
            inspiration: row.inspiration,
            likedNotes: row.likedNotes,
            dislikedNotes: row.dislikedNotes,
            // ⛔ ไม่เขียน scentotypes/scentotypeNotes — 2.1.5 ถอดแล้ว (มติผู้ใช้ 2026-10-19) ⇒ บรีฟเก่า
            //    ที่เคยติ๊กไว้ยังเก็บค่าเดิมในฐาน ไม่ถูกทับเป็นว่างตอนบันทึก
            performance: row.performance,
            // ม-164 PR-4 · mig 0436 — กลิ่นตั้งต้นที่บรีฟนี้ขอให้แก้ (ตรวจเจ้าของแล้วข้างบน)
            sourceScentId: row.sourceScentId || null,
            updatedAt: nowIso,
          };
          const { error: saveError } = target
            ? await supabase.from('dept_request_scents').update(values).eq('id', target.id)
            : await supabase.from('dept_request_scents').insert({ id: `DRS-${randomUUID()}`, ...values });
          if (saveError) throw saveError;
        }
        // ก้อนที่เกินมาจากของเดิม (ลดจำนวนตอนยังไม่ส่งของ) — ลบทิ้ง
        for (const extra of (existing || []).slice(briefs.length)) {
          const { error: delError } = await supabase
            .from('dept_request_scents').delete().eq('id', extra.id);
          if (delError) throw delError;
        }
      }

      /* เขียนแถว 2.2/2.3 — **ลบทิ้งแล้วเขียนใหม่** ต่างจากบรีฟที่ต้องอัปเดตทับตาม id
         เดิม เพราะบรีฟมี direction ของ RD ชี้กลับมา (`dept_request_items.briefId`)
         แต่แถวราคาไม่มีใครชี้ถึง ⇒ ลบ-เขียนใหม่คือท่าที่ตรงกับความหมาย: ผู้ใช้จัด
         ลำดับใหม่/เอาออก/เพิ่มได้อิสระในรอบเดียว (ด่านตรวจอยู่ข้างบนก่อนเขียนอะไรลง DB) */
      /* ⚠️ **เขียนชุดใหม่ก่อน แล้วค่อยลบชุดเก่า** (ผลรีวิวก่อน merge 2026-09-11) — 🐞 เดิมลบก่อน
         แล้ว insert ⇒ insert ล้ม (กลิ่นถูกลบระหว่างทาง → FK ของ 0352 · CHECK) = แถวสินค้าหาย
         ทั้งชุดโดยไม่มีถังขยะ · ลำดับนี้ล้มตรงไหนก็เหลือของเดิมครบ (อย่างแย่ได้ชุดซ้ำ ซึ่งเห็น
         และแก้ได้) · ไม่มี transaction ใน PostgREST จึงเลือกทิศที่ไม่ทำของหาย */
      if (nextTargets) {
        const rows = nextTargets.map((t) => ({ ...t, id: `DPT-${randomUUID()}`, requestId: id }));
        if (rows.length) {
          const { error: insertError } = await supabase.from('dept_request_pdr_targets').insert(rows);
          if (insertError) throw insertError;
        }
        /* ⚠️ ลบ **เฉพาะแถวที่ใบมีก่อนบันทึกนี้** (id จาก `before`) ไม่ใช่ "ทุกแถวที่ไม่ใช่ของใหม่" —
           สองคนกดบันทึกพร้อมกัน แบบหลังจะลบแถวที่อีกคนเพิ่งเขียนจนเหลือ 0 แถว (ผลรีวิวรอบสอง) ·
           แบบนี้อย่างแย่ได้ชุดซ้ำ ซึ่งเห็นและแก้ได้ · `.in()` ปลอดภัยจากเพดาน 16 KB (≤ 20 แถว) */
        const oldIds = (before.targets || []).map((t) => t.id).filter(Boolean);
        if (oldIds.length) {
          const { error: clearError } = await supabase
            .from('dept_request_pdr_targets').delete().eq('requestId', id).in('id', oldIds);
          if (clearError) throw clearError;
        }
      }
      /* ⭐ เขียนแถวงานตามแผน (ม-144) หลังแถวสินค้าบันทึกแล้ว · แล้ว **คิดตราปิดของใบใหม่จากแถวจริง**
         🐞 ไม่คิด ⇒ งอกแถวใหม่ตอนใบ "ตอบแล้ว" แล้วใบค้างสถานะนั้น (ก้าวรายแถวถูกปฏิเสธเพราะใบไม่ได้
            เปิดอยู่) · ⚠️ ล้มแล้วไม่ throw — บอกผ่าน `_warning` แล้วบันทึกซ้ำเพื่อซ่อมได้ */
      let npdRowsNote = null;
      if (npdRowsPlan) {
        const applied = npdWorkRowsEmpty(npdRowsPlan)
          ? { inserted: [], removed: [], error: null }
          : await applyNpdWorkRows(supabase, {
            requestId: id, customerId: before.customerId, items: before.items || [],
            plan: npdRowsPlan, ack: npdRowsAck || {}, nowIso,
          });
        if (applied.error) {
          npdRowsWarning = `บันทึกแบบฟอร์มแล้ว แต่ปรับรายการงานตามแบบฟอร์มไม่สำเร็จ (${applied.error}) — กดบันทึกอีกครั้งเพื่อซ่อม`;
          console.error('[requests] แถวงาน NPD:', applied.error);
        }
        /* ⭐ คิดตราปิดจากแถวจริง **ทุกครั้งที่บันทึก ไม่ใช่เฉพาะตอนแผนมีงาน** (รีวิว ม-144) — หัวใบที่เขียน
           ไม่สำเร็จรอบก่อน (หรือตราที่เพี้ยนจากทางอื่น) ต้องซ่อมได้ด้วยการบันทึกซ้ำ · แผนว่าง = ไม่มีผลถ้าตรงอยู่แล้ว */
        const removedIds = new Set(applied.removed.map((r) => r.id));
        const nextRows = [
          ...(before.items || []).filter((r) => !removedIds.has(r.id)),
          ...applied.inserted,
        ];
        // ⚠️ ไม่มีแถวถูกเขียน = ถอนตราได้อย่างเดียว ห้ามประทับเพิ่ม (เหตุผลที่ `npdSyncClosurePatch`)
        /* ⚠️ ส่งแถวสินค้า **ชุดใหม่** — คู่ที่งอกแถวไม่สำเร็จต้องนับเป็นงานค้าง (`npdUncoveredPairs`) · ชุดเดิม
           = คู่ที่เพิ่งเอาออกถูกนับค้างแทน แล้วตราหลุดทั้งที่งานครบ */
        Object.assign(patch, npdSyncClosurePatch({
          request: { ...before, targets: nextTargets ?? before.targets }, rows: nextRows, nowIso,
          wroteRows: !!(applied.inserted.length || applied.removed.length),
        }));
        npdRowsNote = npdWorkRowsSummary(applied);
        // แถวที่แผนจะถอนแต่เพิ่งถูกส่งสูตรระหว่างบันทึก — ไม่ถูกถอน (ตัวเขียนกันไว้) ⇒ ต้องบอก ไม่ใช่เงียบ
        if (applied.kept?.length) {
          npdRowsWarning = [npdRowsWarning,
            `สินค้า ${applied.kept.map((r) => `"${requestedLabel(r.label, r.categoryCode) || r.categoryCode}"`).join(' · ')} เพิ่งถูกส่งสูตร — `
            + 'รายการงานไม่ได้ถูกถอน ใส่สินค้าคู่นั้นกลับเข้าแบบฟอร์ม'].filter(Boolean).join(' · ');
        }
      }
      // ⚠️ กันไม่ให้ `npdRowsPlan` ของก้าวนี้ถูกเขียนซ้ำท้าย handler (บล็อกนั้นเป็นของ `acknowledge`)
      npdRowsPlan = null;
      /* ⭐ เก็บ "ช่องไหนเปลี่ยนจากอะไรเป็นอะไร" ไว้ลงเธรด (IS-26080021) — ต้องคิด
         **ก่อน** เขียน patch ลง DB เพราะหลังจากนั้น `before` ไม่มีค่าเดิมให้เทียบแล้ว */
      /* ⭐ แถวสินค้าด้วย (mig 0352) — สเปก 2.4–2.7 ย้ายลงแถวแล้ว ไม่ตามมาดูแถว = RD แก้
         ขนาด/กลิ่นของสินค้าแล้ว SA ไม่มีทางรู้ · ป้ายกลิ่นจากทะเบียน (ของเดิมติดมากับ
         `findRequest` · ของใหม่มาจากด่านกลิ่นข้างบน) ไม่ใช่ id ที่ไม่มีใครอ่านออก */
      // ม-162 — ป้ายครบ "PF · ชื่อ · วันผลิต" (`findRequest` แนบ `scentProducedAt` · ด่านกลิ่นโหลด `producedAt`)
      const scentText = new Map([
        ...(before.targets || []).filter((t) => t.scentId)
          .map((t) => [t.scentId, scentRef({ code: t.scentCode, name: t.scentName, producedAt: t.scentProducedAt })]),
        ...nextTargetScents.map((x) => [x.id, scentRef(x)]),
      ]);
      // หมวดเป็นชื่อจากทะเบียน (ชุดเดียวกับจอ/กระดาษ · `findRequest` แนบมาใน pdrContext) ไม่ใช่รหัสดิบ
      const categories = before.pdrContext?.categories || [];
      const targetLines = nextTargets
        ? pdrTargetChangeLines(before.targets || [], nextTargets, {
          scentLabel: (sid) => scentText.get(sid) || sid,
          categoryLabel: (code) => categoryLabel(code, categories) || code,
          // จับคู่ด้วย id ที่ฟอร์มพามา — normalizer ตัด id ทิ้ง จึงอ่านจากแถวดิบของ body
          nextIds: body.pdrTargets.map((r) => r?.id || null),
        })
        : [];
      pdrChanges = pdrChangeSummary(before, columns, [
        // แถวงานที่งอก/ถอนตามแบบฟอร์ม ขึ้นก่อน — เป็นผลที่ฝ่ายขายต้องรู้ที่สุดของการแก้ครั้งนี้
        ...(npdRowsNote ? [npdRowsNote] : []),
        ...targetLines,
      ], {
        categoryLabel: (code) => categoryLabel(code, categories) || code,
      });
      summary = `แก้แบบฟอร์ม PDR ${before.docNo || id}${npdRowsNote ? ` · ${npdRowsNote}` : ''}`;
    } else if (action === 'reschedule' && desk) {
      /* ⭐ **เลื่อนวันส่งผลของใบที่ประเมินจากแบบทั้งใบ** (mig 0408 · แผน §2 แถว 22) — สองวันบนใบขยับพร้อมกัน
         🔴 **ไม่ขยับและไม่สร้างนัด** (บล็อกนัดท้าย route ข้ามใบงานโต๊ะ) — 🐞 เส้นเดิมเลื่อนวันของใบที่ไม่มีนัดเปิด
            = สร้างนัดจริงให้คนที่ชื่ออยู่บนใบ ซึ่งบนใบงานโต๊ะคือการส่งช่างไปหน้างานที่ไม่มีใครขอ
         🔴 หัวหน้าฝ่ายเท่านั้น — ด่านเดียวกับตอนรับปาก (`desk` จริงได้เฉพาะหลังด่านฝ่าย)
         ⚠️ **เหตุผลบังคับ** (เส้นเดิมไม่บังคับ) — ไม่มีเธรดของนัดให้เล่าแทน บรรทัดของใบคือที่เดียวที่ฝ่ายขายรู้ว่าทำไม
         ⚠️ อ่านเฉพาะ `committedResultDate` — วันนัด/เวลาที่การ์ดเก่าพกมาไม่ถูกอ่าน */
      if (!canSendSurveyResult(user)) {
        return Response.json({ error: SURVEY_DESK_RESCHEDULE_FORBIDDEN }, { status: 403 });
      }
      const result = surveyDeskResultDate(body);
      if (result.error) return Response.json({ error: result.error }, { status: 400 });
      // ด่านทั้งชุดอยู่ที่ lib/requests/stages.js — route ไม่คิดกฎเอง · "วันเดิม" เทียบกับวันส่งผลที่รับปากไว้ (`deskDueBasis`)
      const err = rescheduleRequestError(deskDueBasis(before), { committedDueDate: result.value });
      if (err) return Response.json({ error: err }, { status: /ระบุวัน/.test(err) ? 400 : 409 });
      const reason = String(body.reason ?? '').trim();
      if (!reason) return Response.json({ error: SURVEY_DESK_RESCHEDULE_REASON_ERROR }, { status: 400 });
      if (reason.length > 500) {
        return Response.json({ error: 'เหตุผลยาวเกิน 500 ตัวอักษร' }, { status: 400 });
      }
      Object.assign(patch, surveyDeskReschedulePatch({ date: result.value, nowIso }));
      // ⚠️ ต้องส่งต่อให้เธรดด้วย ไม่ใช่จบที่ audit log — ดูเหตุผลที่ appendRequestEvent
      eventReason = reason;
      summary = surveyDeskRescheduleSummary({ before, date: result.value, reason });
    } else if (action === 'reschedule') {
      // ⭐ **เลื่อนวันกำหนดส่ง** — RD แจ้งวันไปแล้วเปลี่ยนใจได้ (มติผู้ใช้)
      // ⚠️ ใบที่ยังไม่เคยแจ้งวันไปทาง `commit-due` — ด่านที่ `stages.js` กันไว้แล้ว
      //
      // ⚠️ **ไม่แก้เงียบ ๆ** — วันกำหนดส่งคือคำสัญญาที่ให้ฝ่ายขายไปแล้ว และเป็นตัวที่
      // ใช้นับว่าเลยกำหนดหรือยัง ⇒ เลื่อนแล้วต้องเห็นในเธรดว่าเลื่อนจากวันไหนเป็น
      // วันไหน ไม่งั้น "ไม่เคยเลยกำหนดสักใบ" จะกลายเป็นเรื่องจริงที่ไม่มีความหมาย
      if (!canAnswerRequest(user, before)) {
        return Response.json({ error: `เลื่อนวันได้เฉพาะฝ่าย ${before.dept}` }, { status: 403 });
      }
      // ด่านทั้งชุดอยู่ที่ lib/requests/stages.js — route ไม่คิดกฎเอง
      const err = rescheduleRequestError(before, { committedDueDate: body.committedDueDate });
      if (err) return Response.json({ error: err }, { status: /ระบุวัน/.test(err) ? 400 : 409 });

      const next = String(body.committedDueDate).trim();
      patch.committedDueDate = next;
      // ⚠️ เลื่อนวันก็คือการลงวันใหม่ — ไม่ประทับที่นี่ด้วย ใบที่แจ้งครั้งแรกแล้วเลื่อน
      // ก่อนมีรอบแก้ จะถือ `dueCommittedAt` ของครั้งแรกซึ่งเก่ากว่าความจริง (mig 0288)
      patch.dueCommittedAt = nowIso;
      const reason = String(body.reason ?? '').trim();
      if (reason.length > 500) {
        return Response.json({ error: 'เหตุผลยาวเกิน 500 ตัวอักษร' }, { status: 400 });
      }
      // ⚠️ ต้องส่งต่อให้เธรดด้วย ไม่ใช่จบที่ audit log — ดูเหตุผลที่ appendRequestEvent
      eventReason = reason || null;
      // ⚠️ เขียน **วันเดิม → วันใหม่** ลงเธรด ไม่ใช่แค่ "แก้วันแล้ว" — คนอ่านย้อนหลัง
      // ต้องเห็นว่าเลื่อนไปกี่ครั้งและครั้งละกี่วัน โดยไม่ต้องไปขุด audit log
      summary = `เลื่อนวันกำหนดส่ง ${before.committedDueDate || '(ไม่เคยระบุ)'} → ${next}`
        + (reason ? ` — ${reason}` : '');
      /* ⭐ ใบประเมิน: เลื่อนวันบนใบ = **เลื่อนนัดของเจ้าหน้าที่ด้วย** (แผน เฟส 2)
         ⚠️ เวลาแก้ได้พร้อมกัน — ไม่ส่งมา = ไม่แตะเวลาเดิม (ต่างจากส่งค่าว่างที่แปลว่า
            "เอาเวลาออก ไปทั้งวัน") */
      if (requestNeedsRef(before.kind, 'site')) {
        /* เวลาเปลี่ยนพร้อมวันได้ — **คีย์ต้องถูกส่งมาจริง** ถึงจะถือว่า "ตั้งใจแก้เวลา"
           (ค่าว่าง = เอาเวลาออก ไปทั้งวัน · ไม่ส่งคีย์เลย = ไม่แตะเวลาเดิม) */
        if ('committedDueTime' in body) {
          const raw = String(body.committedDueTime ?? '').trim();
          if (raw && !toHHMM(raw)) {
            return Response.json({ error: 'เวลานัดไม่ถูกต้อง' }, { status: 400 });
          }
          patch.committedDueTime = raw ? toHHMM(raw) : null;
        }
        /* ⭐ **เลื่อนวันเข้าพื้นที่แล้ววันส่งผลต้องตามไปด้วยได้** (mig 0368) — เลื่อนไป
           หลังวันที่รับปากว่าจะส่งผลเมื่อไร ใบจะถือคำสัญญาที่เป็นไปไม่ได้
           ⚠️ ไม่ส่งคีย์มา = ไม่แตะวันส่งผลเดิม (แพตเทิร์นเดียวกับ `committedDueTime`)
              แต่ถ้าวันเดิมตกไปอยู่**ก่อน**วันนัดใหม่ ต้องตีกลับ ไม่ใช่ขยับให้เงียบ ๆ —
              วันส่งผลเป็นคำสัญญาต่อฝ่ายขาย คนที่เลื่อนต้องเป็นคนเลือกวันใหม่เอง
           🔴 ปล่อยผ่าน = CHECK ของ mig 0368 ตีกลับด้วยข้อความดิบของ Postgres */
        if ('committedResultDate' in body) {
          // ส่งคีย์มา = ตั้งใจแก้ ⇒ ค่าว่างถูกตีกลับ (ช่องนี้บังคับตั้งแต่ตอนลงคิว)
          const parsed = normalizeSurveyCommittedResult(body.committedResultDate, next);
          if (parsed.error) return Response.json({ error: parsed.error }, { status: 400 });
          patch.committedResultDate = parsed.value;
        } else {
          /* ไม่ส่งมา = ไม่แตะของเดิม · แต่ของเดิมที่ตกไปอยู่**ก่อน**วันนัดใหม่ต้องตีกลับ
             ไม่ใช่ขยับให้เงียบ ๆ — วันส่งผลเป็นคำสัญญาต่อฝ่ายขาย คนเลื่อนต้องเลือกเอง */
          const kept = String(before.committedResultDate ?? '').trim();
          if (kept && kept < next) {
            return Response.json({
              error: `วันนัดใหม่ (${next}) เลยวันที่รับปากว่าจะส่งผล (${kept}) — แจ้งวันส่งผลใหม่มาด้วย`,
            }, { status: 400 });
          }
        }
        summary = `เลื่อนวันนัดเข้าพื้นที่ ${before.committedDueDate || '(ไม่เคยระบุ)'} → ${next}`
          + (patch.committedResultDate
            ? ` · ส่งผล ${before.committedResultDate || '(ไม่เคยระบุ)'} → ${patch.committedResultDate}`
            : '')
          + (reason ? ` — ${reason}` : '');
      }
    } else if (action === 'assign') {
      /* ⭐ **มอบหมายให้คนในฝ่าย** (mig 0230 · มติผู้ใช้ 2026-08-12) — คนละเรื่องกับ
         "รับเรื่อง": รับเรื่องคือคำสัญญาของ *ฝ่าย* ต่อผู้ขอ · มอบหมายคือการจัดคน
         *ในฝ่าย* ซึ่งเปลี่ยนได้หลายรอบระหว่างทาง
         ⚠️ สิทธิ์เดียวกับการตอบ (`canAnswerRequest`) — คนนอกฝ่ายจัดคนในฝ่ายอื่นไม่ได้
         ⚠️ **ไม่ตรวจว่าคนที่ถูกมอบหมายอยู่ฝ่ายนี้จริงไหม** โดยตั้งใจ — งานข้ามฝ่าย
         มีจริง (RD ยืมคน QC มาช่วยดม) และการบล็อกจะทำให้ต้องแก้ทะเบียนก่อนทำงาน */
      if (!canAnswerRequest(user, before)) {
        return Response.json({ error: `มอบหมายได้เฉพาะฝ่าย ${before.dept}` }, { status: 403 });
      }
      const err = assignRequestError(before, {
        assigneeId: body.assigneeId ?? null,
        assigneeName: body.assigneeName ?? null,
      });
      if (err) return Response.json({ error: err }, { status: 409 });
      Object.assign(patch, assignPatch({
        assigneeId: body.assigneeId ?? null,
        assigneeName: body.assigneeName ?? null,
        by: user,
        nowIso,
      }));
      // ⚠️ ลงเธรดเสมอ รวมตอน **ถอน** — "ทำไมงานกลับมาอยู่กองกลาง" ต้องตามได้
      summary = patch.assigneeId || patch.assigneeName
        ? `มอบหมายให้ ${patch.assigneeName || patch.assigneeId}`
        : `ถอนการมอบหมาย${before.assigneeName ? ` (เดิม ${before.assigneeName})` : ''}`;
    } else if (action === 'assign-brief') {
      /* ⭐ **แจกกลิ่นให้ผู้ปรุงทีละก้อน** (mig 0350 · มติผู้ใช้ 2026-09-08) — คนละแกน
         กับ `assign` ข้างบน: ตัวนั้นจัดคนระดับ *ใบ* (ใบละคน) ตัวนี้จัดคนระดับ *กลิ่น*
         (ใบหนึ่งมีได้เท่าจำนวนบรีฟ) · ปิดคำถามที่ค้างมาตั้งแต่ 2026-09-01 ว่า
         "จ่ายงานหรือหยิบเอง" ⇒ **จ่ายงาน หัวหน้าเป็นคนแจก**

         ⚠️ **ด่านแคบกว่า `assign`** — ต้องเป็นหัวหน้า/ผู้ประสานงานของฝ่าย ไม่ใช่แค่
         "ตอบใบนี้ได้" · ผู้ปรุงเห็นตารางครบแต่แจกงานให้ตัวเองไม่ได้ (มติผู้ใช้)

         ⚠️ **เขียนตารางลูก ไม่ใช่ `patch` ของหัวใบ** — PostgREST ไม่มี transaction
         ข้ามตาราง ⇒ เขียนตรงนี้ให้จบก่อน แล้วปล่อยให้หางของ handler อัปเดต
         `updatedAt` ของหัวใบตามปกติ (คิวจะได้เรียงใหม่/ดึงของใหม่ถูก)

         ⚠️ **ไม่ลงเธรดและไม่เด้งกระดิ่งโดยตั้งใจ** (มติผู้ใช้ 2026-09-08:
         *"ไม่ต้องเด้ง — เห็นเองจากตาราง"*) · กลไกที่ทำให้เงียบคือ `askActionUpdate`
         และ `dealRequestUpdate` คืน `null` ให้ action ที่ไม่รู้จัก ⇒ **ห้ามเติม
         `assign-brief` เข้าทะเบียนชนิดของเธรด** ถ้ายังไม่มีมติใหม่ · ร่องรอยยังครบใน
         `audit_logs` ผ่าน `summary` ข้างล่าง
         🪤 ถ้าลงเธรด คนที่โดนเด้งจะเป็น **ผู้ขอ (SA)** ไม่ใช่ผู้ปรุง — `recipients`
         ของ `dept_request` คืน `[requestedById]` ล้วน (lib/master/updateAccess.js)
         ⇒ ได้ผลตรงข้ามกับที่ต้องการเป๊ะ ๆ: กวนคนที่ไม่เกี่ยว เงียบกับคนที่เกี่ยว */
      if (!canAssignBriefPerfumer(user, before)) {
        return Response.json(
          { error: 'แจกกลิ่นได้เฉพาะหัวหน้าฝ่ายและผู้ประสานงานของฝ่าย' },
          { status: 403 },
        );
      }
      const briefId = String(body.briefId || '').trim();
      // ⚠️ หากลุ่มจาก `briefBoard` ไม่ใช่จาก `before.briefs` ตรง ๆ — ตัวตัดสินว่า
      // "ส่งกลิ่นไปแล้วหรือยัง" อ่านจาก direction ที่ผูกกับบรีฟ ซึ่งประกอบที่นั่นที่เดียว
      const group = briefBoard(before.briefs || [], before.items || [])
        .find((g) => g.id && g.id === briefId);
      const err = assignBriefPerfumerError(before, group, {
        perfumerId: body.perfumerId ?? null,
        perfumerName: body.perfumerName ?? null,
      });
      if (err) return Response.json({ error: err }, { status: 409 });
      const briefPatch = briefPerfumerPatch({
        perfumerId: body.perfumerId ?? null,
        perfumerName: body.perfumerName ?? null,
        by: user,
        nowIso,
      });
      // ⚠️ `.eq('requestId', id)` คู่กับ id ของบรีฟเสมอ — กันการยิง briefId ของใบอื่น
      // เข้ามาทางเส้นนี้ (ด่านสิทธิ์ข้างบนผูกกับ **ใบ** ไม่ใช่กับบรีฟ)
      const { error: briefError } = await supabase
        .from('dept_request_scents')
        .update({ ...briefPatch, updatedAt: nowIso })
        .eq('id', briefId)
        .eq('requestId', id);
      if (briefError) {
        return Response.json({ error: briefError.message || 'แจกกลิ่นไม่สำเร็จ' }, { status: 500 });
      }
      summary = briefPatch.perfumerName
        ? `แจกกลิ่น "${group.label}" ให้ ${briefPatch.perfumerName}`
        : `ถอนการแจกกลิ่น "${group.label}"${group.perfumer?.name ? ` (เดิม ${group.perfumer.name})` : ''}`;
    // ⚠️ action `approve` (ประตูหัวหน้าสายงานขาย · mig 0216) เคยอยู่ตรงนี้ — ถอดออก
    // ทั้งขั้นตามมติผู้ใช้ 2026-08-16 · RD รับเรื่องแล้วลงมือได้เลย · ผู้เรียกที่ยังยิง
    // `action: 'approve'` มาจะตกท้าย else เป็น 400 "action ไม่ถูกต้อง" ซึ่งถูกแล้ว
    } else if (action === 'bounce') {
      // ⭐ ตีกลับ = ผู้รับเรื่องส่งคืนผู้ยื่น ⇒ สิทธิ์เป็นของ **ฝ่ายปลายทาง** ไม่ใช่ผู้ขอ
      // (ผู้ขอเอาใบคืนเองเรียก "ดึงกลับ" ซึ่งเป็นคนละเรื่องและยังไม่มีในรอบนี้)
      if (!canAnswerRequest(user, before)) {
        return Response.json({ error: `ตีกลับได้เฉพาะฝ่าย ${before.dept}` }, { status: 403 });
      }
      const err = bounceRequestError(before, { reason: body.reason });
      if (err) return Response.json({ error: err }, { status: 409 });
      // ⚠️ **ไม่แตะ docNo** — trigger ห้ามแก้อยู่แล้ว และนั่นคือสิ่งที่ต้องการ:
      // ใบเดิมกลับไปเป็นร่างพร้อมเลขที่เดิม ไม่ใช่ใบใหม่
      patch.status = 'draft';
      patch.bounceReason = String(body.reason).trim();
      patch.bouncedAt = nowIso;
      patch.bouncedById = user?.id ?? null;
      patch.bouncedByName = user?.name ?? null;
      summary = `ตีกลับ ${before.docNo || id}`;
    } else if (action === 'answer') {
      // ชนิดที่ไม่มีบรรทัด: ระบบไม่มีทางรู้ว่าคำตอบครบหรือยัง ผู้ตอบกดเองว่าตอบแล้ว
      // (ชนิดที่มีบรรทัดใช้ /answer ซึ่ง derive สถานะจากรายการให้อัตโนมัติ)
      /* ⚠️ ใบที่ **ฝ่ายสร้างแถวตอนส่งของ** และมีแถวแล้ว (พัฒนากลิ่น · พัฒนาสูตร NPD) ก็ตอบเป็นรายแถว —
         จอซ่อนปุ่มนี้อยู่แล้ว (`canMarkAnswered`) · 🐞 เดิม API ยังรับ ⇒ ใบกลายเป็น "ตอบแล้ว" ทั้งที่แถว
         ยังค้าง แล้วทุกก้าวรายแถวโดน 409 (สถานะนั้นไม่นับว่าเปิดอยู่) จนกว่าจะมีคนกด "ยังไม่จบ" */
      /* ⭐ แต่ **แถวจบครบแล้วแต่ตราฝ่ายหลุด** (ฝ่ายกด "ยังไม่จบ" ไปแล้วเปลี่ยนใจ · หัวใบเขียนไม่สำเร็จรอบก่อน)
         ฝ่ายประทับคืนเองได้ — ทางเดียวที่ตราฝ่ายของใบรายแถวกลับมาโดยไม่ต้องสร้างงานปลอม (รีวิวรอบสอง ม-144) */
      const answerRows = before.items || [];
      const rowBased = requestUsesItems(before) || (requestUsesDeliveredRows(before) && answerRows.length);
      if (rowBased && !(answerRows.length && requestProgress(answerRows).complete)) {
        return Response.json({ error: 'ชนิดนี้ตอบเป็นรายบรรทัด — ส่งงานในรายการให้ครบก่อน' }, { status: 400 });
      }
      // NPD: แถวครบแต่สินค้าในแบบฟอร์มบางตัวยังไม่มีแถว (งอกไม่สำเร็จ) = ยังไม่ครบ · รวมใบ 0 แถว (รีวิวรอบ 4)
      const uncoveredError = npdUncoveredError(before, answerRows);
      if (uncoveredError) return Response.json({ error: uncoveredError }, { status: 409 });
      if (!canAnswerRequest(user, before)) {
        return Response.json({ error: `ตอบได้เฉพาะฝ่าย ${before.dept}` }, { status: 403 });
      }
      /* 🔴 **หัวข้อที่ตอบได้ทางเดียวผ่านจอของมันเอง** (มติเจ้าของ 24/09 ข้อ 1 · ใบประเมินพื้นที่ = "ส่งผล")
         ปุ่มกลางไม่รู้จักด่านหกข้อและไม่ปิดนัดให้ ⇒ ใบที่ยังไม่มีขนาดสักพื้นที่เคยเป็น "ตอบแล้ว" ได้จากที่นี่
         ⚠️ ตัวตัดสินเดียวกับที่หน้าคำร้องใช้ซ่อนปุ่ม (`genericAnswerError`) — จอกับ server พูดเรื่องเดียวกัน */
      const viaError = genericAnswerError(before);
      if (viaError) return Response.json({ error: viaError }, { status: 409 });
      const err = answerRequestError(before);
      if (err) return Response.json({ error: err }, { status: 409 });
      /* ⭐ **ปุ่มนี้คือตราปิดของฝั่งฝ่าย** (มติผู้ใช้ 2026-08-20 · ปิดสองฝั่ง) — ใบจบ
         ก็ต่อเมื่อผู้ขอกด "ปิดเรื่อง" ด้วย · กดก่อน/หลังกันได้ทั้งคู่ (ดู `closure.js`) */
      patch.answeredAt = nowIso;
      patch.answeredById = user?.id ?? null;
      patch.answeredByName = user?.name ?? null;
      patch.status = closureStatus({
        status: before.status, answeredAt: nowIso, closedAt: before.closedAt,
      });
      summary = `ตอบคำร้อง ${before.docNo || id}`
        + (patch.status === 'closed'
          ? ' · ปิดครบสองฝั่ง'
          : ` — ${requestSideText(before, 'requester', 'ยังไม่ปิด')}`);
    } else if (action === 'close') {
      // ⭐ **ปิดสองฝ่าย** (มติผู้ใช้ 2026-08-08 · ม-89): แถวทุกแถวจบด้วยมือของ
      // สองฝ่ายอยู่แล้ว (ฝ่ายส่ง → ผู้ขอกดรับ · หรือฝ่ายปฏิเสธพร้อมเหตุผล) แล้ว
      // **ผู้ขอเป็นคนกดปิด** — ฝ่ายปลายทางลากปิดเองไม่ได้ ไม่งั้นการปิดเป็นการ
      // ตัดสินฝ่ายเดียวทั้งที่ผู้ขอยังไม่ได้ยืนยันว่าของที่ได้ใช้ได้จริง
      if (!canManageRequest(user, before)) {
        return Response.json({
          error: 'ปิดเรื่องได้เฉพาะฝ่ายผู้ขอ — ฝ่ายปลายทางจบงานผ่านรายการ (ส่ง/ปฏิเสธ) แล้วผู้ขอเป็นคนปิด',
        }, { status: 403 });
      }
      const err = closeRequestError(before, before.items);
      if (err) return Response.json({ error: err }, { status: 409 });

      // ชนิดที่มีผลลัพธ์ (บรีฟกลิ่น) ต้องบอกก่อนว่าได้ของอะไรออกมา — ดูเหตุผลใน
      // lib/deptRequests.js · ทำก่อน update หัวเรื่อง เพื่อไม่ให้ปิดสำเร็จแต่ทะเบียนพัง
      const outcomeErr = closeOutcomeError(before, body.outcome);
      if (outcomeErr) return Response.json({ error: outcomeErr }, { status: 400 });
      const linked = await resolveScentOutcome(supabase, before, body.outcome, user);
      if (linked?.error) return Response.json({ error: linked.error }, { status: 400 });
      if (linked?.scentId) patch.scentId = linked.scentId;

      /* ⭐ **ปิดฝั่งผู้ขอ ≠ ใบจบ** (มติผู้ใช้ 2026-08-20) — ใบจบเมื่อมีตราครบสองฝั่ง ·
         ฝั่งฝ่ายคือ `answeredAt` (มาเองเมื่อแถวครบ หรือปุ่ม "ตอบแล้ว" ของใบไม่มีแถว)
         🐞 ของเดิมกดปุ่มนี้แล้วใบ `closed` ทันที ⇒ ใบสอบถามที่ฝ่ายยังไม่ตอบสักคำก็ปิดได้
         และงานที่ค้างจริงหายจากคิวเงียบ ๆ */
      patch.closedById = user?.id ?? null;
      patch.closedByName = user?.name ?? null;
      patch.closedAt = nowIso;
      /* ⚠️ **ผู้ขอปิดได้แค่ฝั่งตัวเอง — ไม่ประทับตราแทนฝ่าย** (รีวิวรอบสอง ม-144) · ตราฝ่ายที่หลุดไป (เช่นฝ่าย
         กด "ยังไม่จบ" เพราะจะเพิ่มงาน) ต้องกลับมาด้วยมือฝ่ายเอง ("ตอบแล้ว" เมื่อแถวจบครบ — ดู action `answer`)
         ไม่งั้นการถอนของฝ่ายถูกผู้ขอลบทิ้งด้วยคลิกเดียว แล้วใบปิดถาวร */
      patch.status = closureStatus({
        status: before.status, answeredAt: before.answeredAt, closedAt: nowIso,
      });
      summary = (patch.status === 'closed'
        ? `ปิดเรื่อง ${before.docNo || id} · ครบสองฝั่ง`
        : `ผู้ขอปิดฝั่งตัวเอง ${before.docNo || id} — ${requestSideText(before, 'dept', 'ยังไม่ปิด')}`)
        + (linked?.created ? ' · เพิ่มกลิ่นเข้าทะเบียน' : linked?.scentId ? ' · ผูกกลิ่นในทะเบียน' : '');
    } else if (action === 'reopen') {
      /* ⭐ **"ยังไม่จบ" — ถอนตราปิดที่กดไปแล้ว** (มติผู้ใช้ 2026-08-20) — กดได้ทั้ง
         สองฝั่ง: ฝั่งที่กดไปแล้วเปลี่ยนใจ หรืออีกฝั่งที่รู้ว่างานยังไม่จบจริง
         ⚠️ ใบที่ปิดครบสองฝั่งแล้วเปิดกลับไม่ได้ — ด่านที่ `reopenRequestError` กันไว้ */
      if (!canAnswerRequest(user, before) && !canManageRequest(user, before)) {
        return Response.json({ error: 'ทำได้เฉพาะผู้ขอกับฝ่ายที่รับเรื่อง' }, { status: 403 });
      }
      const reason = String(body.reason ?? '').trim();
      const err = reopenRequestError(before, { reason });
      if (err) return Response.json({ error: err }, { status: /ต้องบอก|ยาวเกิน/.test(err) ? 400 : 409 });
      /* ⭐ **คนกดบอกว่าใครทำต่อ** (มติผู้ใช้ 2026-09-29 · mig 0391) — คิวไปอยู่ฝั่งนั้นพร้อมป้าย
         "ยังไม่จบ" จนกว่าฝั่งนั้นจะขยับ · ดูเหตุผลที่ `reopenWaitClearPatch` */
      const waitSide = body.waitSide;
      const waitErr = reopenWaitSideError(waitSide);
      if (waitErr) return Response.json({ error: waitErr }, { status: 400 });
      const closure = requestClosure(before);
      patch.answeredAt = null;
      patch.answeredById = null;
      patch.answeredByName = null;
      patch.closedAt = null;
      patch.closedById = null;
      patch.closedByName = null;
      patch.status = 'acknowledged';
      /* ⭐ ใบประเมิน: ล้างคำตอบ "ต้องยืนยันหน้างานไหม" ของรอบที่ส่งไปแล้ว (`surveyConfirm` · mig 0408 · งวด S2a) — ส่งรอบใหม่
            หัวหน้าต้องเลือกใหม่ (เหตุผลเดียวกับเส้นดึงผลกลับ) · ไม่มีการปฏิเสธเพิ่ม
         ⚠️ **เฉพาะหัวข้อ `site_survey`** — ก้าวนี้รับทุกหัวข้อ: คอลัมน์ของใบประเมินต้องไม่ถูกส่งไปกับคำร้องหัวข้ออื่น (บทเรียน mig 0351) */
      if (before.kind === 'site_survey') patch.surveyConfirm = null;
      patch.reopenWaitSide = waitSide;
      patch.reopenedAt = nowIso;
      eventReason = reason;
      summary = `ยังไม่จบ — ถอนการปิดของ${closure.deptDone ? before.dept || 'ฝ่ายผู้รับ' : 'ผู้ขอ'}`
        + ` ${before.docNo || id} — ${requestWaitLabel(before, waitSide, 'ทำต่อ')} — ${reason}`;
    } else if (action === 'close-unassessed') {
      /* ⭐ **ฝ่ายปิดใบโดยไม่ได้ผล** (§5E ③) — ทางออกคู่กับด่าน "ยกเลิกได้ก่อนรับเรื่อง"
         ใบที่ดีลล่มหลังฝ่ายรับเรื่องแล้ว ต้องมีประตูออก ไม่งั้นค้างตลอดกาล
         ⚠️ **ไม่ใช่ "ยกเลิก"** — งานเกิดขึ้นจริงแล้ว แค่ไม่ได้ผล ⇒ ใบเป็น `closed`
            พร้อมเหตุผล อ่านย้อนได้ว่าเคยจะไปแล้วไม่ได้ไป */
      if (!canAnswerRequest(user, before)) {
        return Response.json({ error: `ปิดใบทางนี้ได้เฉพาะฝ่าย ${before.dept}` }, { status: 403 });
      }
      const reason = String(body.reason ?? '').trim();
      const err = closeUnassessedError(before, { reason });
      if (err) return Response.json({ error: err }, { status: /ต้องบอก/.test(err) ? 400 : 409 });
      patch.closedById = user?.id ?? null;
      patch.closedByName = user?.name ?? null;
      patch.closedAt = nowIso;
      /* ปิดข้างเดียวโดยไม่มีผล = จบใบเลย ไม่ใช่ `closureStatus` (ซึ่งรอ `answeredAt`
         ที่จะไม่มีวันมา) · ใบนี้จบด้วยการยอมรับว่าไม่ได้ผล ไม่ใช่ด้วยการได้ผล */
      patch.status = 'closed';
      eventReason = reason;
      summary = `${before.dept} ปิดใบโดยไม่ได้ประเมิน ${before.docNo || id} — ${reason}`;
    } else if (action === 'cancel') {
      if (!canManageRequest(user, before)) {
        return Response.json({ error: 'ยกเลิกได้เฉพาะผู้เปิดเรื่อง' }, { status: 403 });
      }
      // ส่งแถวไปด้วย — ใบที่ตอบแล้วยกเลิกได้เมื่อปิดไม่ได้เท่านั้น (ถามด่านปิดตัวเดียวกับปุ่ม · ม-146)
      const err = cancelRequestError(before, before.items);
      if (err) return Response.json({ error: err }, { status: 409 });
      const reason = String(body.cancelReason ?? '').trim();
      if (!reason) return Response.json({ error: 'ต้องระบุเหตุผลที่ยกเลิก' }, { status: 400 });
      patch.status = 'cancelled';
      patch.cancelReason = reason.slice(0, 500);
      patch.cancelledAt = nowIso;
      summary = `ยกเลิกคำร้อง ${before.docNo || id}`;
      /* ⭐ ใบประเมินที่ถูกยกเลิก ต้องเก็บกวาดพื้นที่ที่ตัวเองสร้างไว้ (§5E ③)
         ⚠️ ทำ **หลัง** ใบถูกยกเลิกสำเร็จ (ดูจุดเรียกท้าย handler) — เก็บกวาดก่อนแล้วใบ
           ยกเลิกไม่สำเร็จ = ลบพื้นที่ของใบที่ยังมีชีวิตอยู่ */
      cleanupSurveyZonesAfter = before.kind === 'site_survey';
    } else if (action === 'pdr-ref') {
      /* ⭐ **ออกเลขที่เอกสารย้อนหลังทีละใบ** (มติผู้ใช้ 2026-08-20) — ใบที่รับเรื่อง
         ไปก่อน mig 0271 ไม่มีเลข และ **ไม่ backfill อัตโนมัติ** เพราะการไล่ออกเลขให้
         ทุกใบย้อนหลังคือการใช้เลขรันของเดือนเก่าไปกับใบที่ไม่มีใครจะพิมพ์แล้ว
         ⚠️ วันบนเลขมาจาก `acknowledgedAt` **ของใบนั้น** ไม่ใช่วันที่กดปุ่ม — ไม่งั้น
         ใบที่รับเรื่องเดือนก่อนจะไปกินเลขรันของเดือนนี้ */
      if (!canAnswerRequest(user, before)) {
        return Response.json({ error: `ออกเลขที่เอกสารได้เฉพาะฝ่าย ${before.dept}` }, { status: 403 });
      }
      const err = pdrRefNoError(before);
      if (err) return Response.json({ error: err }, { status: 409 });
      pdrRefAt = before.acknowledgedAt;
      // ⚠️ **ไม่ลงเธรด** โดยตั้งใจ — `askActionUpdate` ไม่รู้จัก action นี้ (คืน null)
      // เพราะมันเป็นงานธุรการของฝ่ายบนใบที่ทุกฝ่ายรับรู้สถานะแล้ว ไม่ใช่ก้าวของงาน ·
      // หลักฐานว่าใครกดเมื่อไรอยู่ที่ `recordAudit` ท้าย handler
      summary = 'ออกเลขที่เอกสาร PDR';
    } else if (action === 'pdr-ref-manual') {
      /* ⭐ **ช่วงเปลี่ยนผ่าน: RD กรอกเลขของตัวเอง** (มติผู้ใช้ 2026-08-20 · mig 0272)
         — ใบที่รับเรื่องก่อนเดือนที่ระบบเริ่มออกเลข ต้องลอกเลขจากกระดาษที่ออกไปแล้ว
         ⚠️ **เขียน `pdrRefManual` ทุกครั้ง** — ธงนี้คือสิ่งเดียวที่บอก trigger ว่าเลข
         ใบนี้แก้ได้ · ลืมเขียน = เลขที่พิมพ์ผิดล็อกถาวรตั้งแต่ครั้งแรก
         ⚠️ ธงห้ามพลิกหลังมีเลขแล้ว (trigger กันไว้) ⇒ ใบที่มีเลขอยู่แล้วส่งค่าเดิมไป
         ไม่ใช่ค่าใหม่ */
      if (!canAnswerRequest(user, before)) {
        return Response.json({ error: `กรอกเลขที่เอกสารได้เฉพาะฝ่าย ${before.dept}` }, { status: 403 });
      }
      const err = pdrRefManualError(before, body.pdrRefNo);
      if (err) return Response.json({ error: err }, { status: /รูปแบบ|กรุณากรอก/.test(err) ? 400 : 409 });
      patch.pdrRefNo = normalizePdrRefNo(body.pdrRefNo);
      patch.pdrRefManual = true;
      summary = before.pdrRefNo
        ? `แก้เลขที่เอกสาร PDR ${before.pdrRefNo} → ${patch.pdrRefNo}`
        : `กรอกเลขที่เอกสาร PDR ${patch.pdrRefNo}`;
    } else {
      return Response.json({ error: 'action ไม่ถูกต้อง' }, { status: 400 });
    }

    /* ⭐ **ป้าย "ยังไม่จบ" หลุดเมื่อฝั่งที่ถูกรอกดอะไรก็ได้บนใบ หรือมีตราปิดใหม่** (mig 0391) —
       ที่เดียวของทุก action ในไฟล์นี้ · ปุ่ม "ยังไม่จบ" เองตั้งค่าใหม่ข้างบน ห้ามล้างทิ้ง */
    if (action !== 'reopen') {
      Object.assign(patch, reopenWaitClearPatch(before, {
        side: requestActorSide(user, before),
        stamps: ['answer', 'close', 'close-unassessed', 'cancel'].includes(action),
      }));
    }

    let saved = null;
    let error = null;
    if (issueDocNo) {
      ({ data: saved, error } = await assignRequestDocNo(supabase, before, patch));
    } else if (pdrRefAt) {
      ({ data: saved, error } = await assignPdrRefNo(supabase, id, patch, new Date(pdrRefAt)));
    } else {
      ({ data: saved, error } = await supabase.from('dept_requests').update(patch).eq('id', id));
    }
    /* 🪤 **เลขซ้ำต้องเป็นข้อความไทย ไม่ใช่ 500** — ช่วงกรอกเองคนพิมพ์เลขที่ใบอื่น
       ใช้ไปแล้วได้ง่ายมาก (ลอกจากกระดาษผิดแผ่น) · unique index
       `dept_requests_pdr_ref_no_key` เป็นด่านจริง ตรวจฝั่ง JS ก่อนไม่พอเพราะสองคน
       กรอกพร้อมกันได้ */
    if (error?.code === '23505' && /pdr_ref_no/.test(error.message || '')) {
      return Response.json({ error: 'เลขที่เอกสารนี้ถูกใช้กับคำร้องใบอื่นแล้ว' }, { status: 409 });
    }
    if (error) throw error;

    /* ── บรรทัดของ action 'update' — เขียน **หลัง** หัวใบผ่านแล้วเท่านั้น ─────
       ⚠️ **ไม่มี transaction ข้ามตาราง** (PostgREST ไม่มีให้) — ลำดับจึงเป็น
       "ลบ → แก้ → เพิ่ม" · ลบก่อนเพราะแถวที่ถูกลบไม่มีวันชนกับแถวใหม่ และ
       `sortOrder` ของชุดใหม่ถูกคิดจากตำแหน่งในฟอร์มอยู่แล้ว
       ⚠️ **ไม่ลบแล้วสร้างใหม่ทั้งชุด** — id ของแถวคือ `attachments.entityId`
       (ดู `requestLineEdit.js`) */
    if (lineWrites) {
      if (lineWrites.remove.length) {
        /* ⚠️ **กวาดไฟล์แนบของแถวก่อน** — `attachments` เป็น polymorphic ไม่มี FK
           cascade (ดู `purgeAttachments`) · ลบแถวเฉย ๆ แล้วไฟล์บน Drive กับแถว
           attachment จะค้างชี้ id ที่ไม่มีแล้ว · สายพัฒนาสูตรให้ผู้ขอแนบรูป/สเปก
           รายแถวได้ตั้งแต่ร่าง ⇒ เกิดจริงได้ ไม่ใช่เคสสมมติ */
        for (const rowId of lineWrites.remove) {
          await purgeAttachments('dept_request_item', rowId).catch(() => {});
        }
        const { error: removeError } = await supabase
          .from('dept_request_items').delete().in('id', lineWrites.remove);
        if (removeError) throw removeError;
      }
      for (const row of lineWrites.update) {
        const { error: rowError } = await supabase
          .from('dept_request_items').update({ ...row.patch, updatedAt: nowIso })
          .eq('id', row.id);
        if (rowError) throw rowError;
      }
      if (lineWrites.insert.length) {
        const { error: insertError } = await supabase.from('dept_request_items').insert(
          lineWrites.insert.map((row) => ({
            id: `DRI-${randomUUID()}`,
            requestId: id,
            ...row,
            createdAt: nowIso,
            updatedAt: nowIso,
          })),
        );
        if (insertError) throw insertError;
      }
      /* ⚠️ **บอกว่าเปลี่ยนอะไร ไม่ใช่แค่ "แก้ข้อมูลคำร้อง"** — บรรทัดคือของที่ฝ่าย
         ปลายทางเอาไปทำงานจริง · ใบที่ยังไม่ถูกรับเรื่องก็มีคนเปิดดูบนคิวไปแล้ว */
      const parts = [
        lineWrites.insert.length && `เพิ่ม ${lineWrites.insert.length}`,
        lineWrites.update.length && `แก้ ${lineWrites.update.length}`,
        lineWrites.remove.length && `ลบ ${lineWrites.remove.length}`,
      ].filter(Boolean);
      summary += ` · รายการ: ${parts.join(' · ')}`;
    }

    /* ── ร่างประเมินพื้นที่: วิธีของแถวพื้นที่ตามใบ (ประเมินจากแบบ งวด 4 · S4 A-5 ⑥) ─────────────
       ⭐ **ทุกการบันทึกร่าง ไม่ใช่เฉพาะตอนสลับ** — ทำให้การกดบันทึกซ้ำซ่อมรอบที่ล้มได้เอง (ไม่มีงาน = ไม่เขียน)
       ⚠️ เขียน **หลัง** หัวใบผ่านแล้วเท่านั้น (เหตุผลเดียวกับ `lineWrites`) · ล้มแล้วไม่ throw — หัวใบบันทึกไปแล้วจริง
          ⇒ บอกผ่าน `_warning` · ฟอร์มแก้ปิดไปแล้วตอนคำเตือนขึ้น ประโยคจึงเอ่ยปุ่มที่อยู่บนจอ
       ⚠️ `'switched'` (หัวหน้าสลับรายพื้นที่ไปแล้ว) = เงียบ · `'assessed'` เกิดได้เฉพาะมีคนบันทึกผลแทรกหลังด่านข้างบน (ทิศจากแบบ)
       ⭐ ทิศลงหน้างาน: แถวจากแบบที่มีผลถูกประทับในนามผู้กดบันทึก (O8 = ข · 19/10) — `actorName` ลง `methodChangedByName` */
    if (action === 'update' && requestNeedsRef(before.kind, 'site') && (patch.status ?? before.status) === 'draft') {
      const reseed = await reseedSurveyZoneMethods(supabase, {
        requestId: id, variant: patch.variant ?? before.variant, actorName: user?.name ?? null,
      });
      if (reseed.error) {
        console.error('[requests] ตั้งวิธีประเมินของพื้นที่ไม่สำเร็จ:', reseed.error);
        reseedWarning = 'บันทึกคำร้องแล้ว แต่ตั้งวิธีประเมินของพื้นที่ไม่สำเร็จ — กด “แก้ไข” แล้ว “บันทึกการแก้ไข” อีกครั้ง '
          + '(หรือกด “ส่งคำร้อง” ระบบจะตั้งให้ก่อนส่ง)';
      } else if (reseed.skipped === 'assessed') {
        reseedWarning = SURVEY_RESEED_MISMATCH_ERROR;
      }
    }

    /* ── รับเรื่องที่ใบ ⇒ ประทับลงแถวที่ยังไม่มี ─────────────────────────────
       ⚠️ `.is('ackAt', null)` **ไม่ใช่ `.eq('ackAt', null)`** — PostgREST แปล `eq`
       เป็น `= NULL` ซึ่งไม่เคยจริง ⇒ อัปเดตศูนย์แถวแบบเงียบ ๆ (กับดักเดิมของรีโปนี้)
       ⚠️ วันไทย ไม่ใช่วัน UTC — กดรับตอนเช้ามืดแล้ววันจะถอยไปหนึ่งวัน
       ⚠️ ล้มแล้ว **ไม่ throw** — ใบถูกรับเรื่องไปแล้วจริง ย้อนไม่ได้ · ปล่อยให้ทั้ง
       request ล้มจะได้ผู้ใช้กดซ้ำแล้วเจอ "รับเรื่องไปแล้ว" ทั้งที่ของจริงบันทึกแล้ว
       (เหตุผลเดียวกับบล็อกวันส่งของ items route) */
    /* ⭐ แถวงานของ NPD — เขียนก่อน `ackFanOut` และประทับ `ackAt` ของตัวเองอยู่แล้ว (ไม่พึ่งลำดับ)
       ⚠️ ล้มแล้วไม่ throw — ใบรับเรื่อง/ออกเลขที่ไปแล้วจริง · ตัววางแผน idempotent ⇒ บันทึกแบบฟอร์ม
          PDR อีกครั้งจะงอกแถวที่ขาดให้เอง (ทางซ่อมที่บอกไว้ในคำเตือน) */
    if (npdRowsPlan && !npdWorkRowsEmpty(npdRowsPlan)) {
      const applied = await applyNpdWorkRows(supabase, {
        requestId: id, customerId: before.customerId, items: before.items || [],
        plan: npdRowsPlan, ack: npdRowsAck || {}, nowIso,
      });
      if (applied.error) {
        npdRowsWarning = `บันทึกแล้ว แต่สร้าง/ปรับรายการงานตามแบบฟอร์ม PDR ไม่สำเร็จ (${applied.error}) — `
          + 'กดแก้ไขแล้วบันทึกแบบฟอร์ม PDR อีกครั้งเพื่อซ่อม';
        console.error('[requests] แถวงาน NPD:', applied.error);
      } else {
        const note = npdWorkRowsSummary(applied);
        if (note) summary = `${summary} · ${note}`;
      }
    }

    if (ackFanOut) {
      const { error: ackError } = await supabase.from('dept_request_items').update({
        ackAt: businessDate(),
        ackById: user?.id ?? null,
        ackByName: user?.name ?? null,
        updatedAt: nowIso,
      }).eq('requestId', id).is('ackAt', null);
      /* ⚠️ ล้ม = ทุกแถวค้าง "รอรับเรื่อง" ทั้งที่ใบรับแล้ว (คำสั่งเดียวทั้งใบ ล้มทั้งก้อน) ⇒ ต้องถึงจอ ไม่ใช่แค่ log */
      if (ackError) {
        console.error('[requests] ประทับวันรับเรื่องลงแถวไม่สำเร็จ:', ackError.message);
        ackRowsWarning = 'รับเรื่องแล้ว แต่ประทับวันรับเรื่องลงรายการไม่สำเร็จ — กด "รับเรื่อง" ที่รายการที่ยังค้าง';
      }
    }

    /* ── นัดของเจ้าหน้าที่: เกิด/ขยับตามวันบนใบ (แผน เฟส 2) ─────────────────────
       ⭐ **ลงคิว = ใบได้วัน + เจ้าหน้าที่ได้นัด** ⇒ เขียนนัดหลังหัวใบผ่าน ด้วยเหตุผลเดียวกับ
          `ackFanOut`: ใบถูกบันทึกไปแล้วจริง ย้อนไม่ได้
       ⚠️ ล้มแล้ว **ไม่ throw** — แต่ต้อง **ไม่เงียบ**: ใบที่มีวันแต่ไม่มีนัด = เจ้าหน้าที่ไม่เห็น
          งานบนตาราง · เขียน error ลง log แล้วให้ audit summary บอกว่านัดยังไม่เกิด
       ⚠️ `commit-due` รอบสอง (รอบแก้) ไม่สร้างนัดซ้ำ — มีนัดอยู่แล้วก็ขยับตัวเดิม
          ("หนึ่งใบ = หนึ่งนัด") */
    /* ⭐ **เปลี่ยนเจ้าหน้าที่บนใบ = เปลี่ยนเจ้าหน้าที่บนนัดด้วย** — ใบกับตารางเจ้าหน้าที่ชี้คนละคนไม่ได้
       ⚠️ ทำก่อนบล็อกวัน/นัดข้างล่าง เพราะเป็นคนละ action กัน (ไม่มีทางเข้าพร้อมกัน) */
    if (requestNeedsRef(before.kind, 'site') && action === 'assign') {
      try {
        // ⚠️ ถามหานัดที่ยังเปิดโดยตรง — ของที่ปิดจบแล้วห้ามถูกเขียนชื่อเจ้าหน้าที่ใหม่ทับ
        const visit = await findSurveyVisit(supabase, id, { openOnly: true });
        if (visit) {
          /* 🔴 เขียนเฉพาะเมื่อนัดยังเปิด (รีวิว S2b ข้อ V17 ต่อ · 19/10) — นัดที่ปิด/ถูกยกเลิกคั่นระหว่างอ่านกับเขียน
             ต้องไม่ได้ชื่อใหม่ (กติกาบรรทัดบน) · ไม่โดนแถว = บอกบนจอ ใบเปลี่ยนคนแล้วแต่นัดไม่ได้ตาม */
          const { data: assigned, error: assignError } = await supabase.from('service_visits').update({
            assigneeId: patch.assigneeId || null,
            assigneeName: patch.assigneeName || null,
            updatedAt: nowIso,
          }).eq('id', visit.id).in('status', REQUEST_SLOT_VISIT_STATES).select('id').maybeSingle();
          if (assignError) {
            visitWarning = `ใบเปลี่ยนผู้รับผิดชอบแล้ว แต่นัด ${visit.code || ''} ยังเป็นชื่อเดิม`;
          } else if (!assigned) {
            /* ไม่โดนแถว = นัดเพิ่งปิด — ผลเดียวกับนัดที่ปิดก่อนอ่าน (นัดที่ปิดแล้วถือชื่อคนที่ไปจริง) ไม่มีอะไรให้ผู้ใช้ทำต่อ ⇒ ไม่เตือน */
            console.info('[requests] เปลี่ยนผู้รับผิดชอบ: นัดเพิ่งปิดระหว่างคำขอ ไม่ได้แก้ชื่อบนนัด', visit.code || visit.id);
          }
        }
      } catch (e) {
        visitWarning = `ใบเปลี่ยนผู้รับผิดชอบแล้ว แต่แก้ชื่อบนนัดไม่สำเร็จ: ${e.message}`;
      }
      if (visitWarning) console.error('[requests] สายนัดประเมิน:', visitWarning);
    }

    /* 🔴 **ใบที่ประเมินจากแบบทั้งใบ (`desk`) ไม่ผ่านบล็อกนี้เลย** — ไม่ขยับ ไม่สร้างนัด (mig 0408 · แผน §2 แถว 21–22)
       วันบนใบแบบนั้นคือวันส่งผล ไม่ใช่วันที่ใครต้องไปหน้างาน */
    if (requestNeedsRef(before.kind, 'site') && (action === 'commit-due' || action === 'reschedule') && !desk) {
      try {
        /* ⚠️ ค่าที่นัดต้องใช้ หยิบจาก **ใบหลังแก้** เสมอ — `reschedule` เลื่อนวันอย่างเดียว
           ไม่ได้ส่งเจ้าหน้าที่มาด้วย ⇒ อ่านจากค่าที่ใบถือไว้ตั้งแต่ลงคิว
           🐞 ของเดิมอ่านจาก `patch` ล้วน ⇒ เส้นที่ต้องสร้างนัดใหม่ตอน reschedule จะได้
              นัดไม่มีเจ้าหน้าที่ แล้วตกด่านเข้าไซต์กลายเป็นร่างที่ไม่ขึ้นตารางใคร */
        const date = patch.committedDueDate;
        const time = 'committedDueTime' in patch ? patch.committedDueTime : before.committedDueTime;
        const assigneeId = patch.assigneeId ?? before.assigneeId ?? null;
        const assigneeName = patch.assigneeName ?? before.assigneeName ?? null;

        /* 🔴 **ถามซ้ำก่อนสร้างนัดใหม่ว่าใบยังต้องลงหน้างานไหม** (รีวิว S2b ข้อ V17 ต่อ · 19/10) — `desk` อ่านไว้ตอนต้นคำขอ
           แต่เส้นสร้างนัดอยู่หลังเขียนใบ/audit ⇒ หัวหน้าเปลี่ยนทุกพื้นที่เป็นจากแบบคั่นกลาง (นัดเดิมถูกยกเลิก) = ได้นัดลงหน้างาน
           ของใบที่ไม่มีใครต้องไป · อ่านเฉพาะเมื่อจะสร้างจริง · ⚠️ อ่านพลาด = ใช้ค่าตอนต้นคำขอ (`desk` = false · พฤติกรรมเดิม) */
        const deskSinceRead = async () => {
          try {
            return !surveyNeedsVisit(await loadSurveyZones(supabase, id));
          } catch (e) {
            console.error('[requests] อ่านวิธีประเมินซ้ำก่อนสร้างนัดไม่สำเร็จ:', e?.message);
            return desk;
          }
        };
        const moved = await moveSurveyVisit(supabase, {
          requestId: id,
          date,
          time: 'committedDueTime' in patch ? patch.committedDueTime : undefined,
        });
        if (moved.error && moved.closedStatus === 'cancelled' && await deskSinceRead()) {
          // นัดถูกยกเลิกเพราะหัวหน้าเปลี่ยนทั้งใบเป็นจากแบบ — ใบงานโต๊ะไม่มีปุ่ม "ลงคิวใหม่" ให้ชี้
          visitWarning = SURVEY_DESK_FLIPPED_NO_VISIT;
        } else if (moved.error) {
          visitWarning = `ใบลงวันแล้ว แต่ขยับนัดของเจ้าหน้าที่ไม่สำเร็จ: ${moved.error}`;
        } else if (moved.needsNew && await deskSinceRead()) {
          // 🔴 ใบเพิ่งกลายเป็นงานโต๊ะระหว่างคำขอ (หัวหน้าเปลี่ยนทุกพื้นที่เป็นประเมินจากแบบ ซึ่งยกเลิกนัดให้) — ห้ามสร้างนัดลงหน้างาน
          visitWarning = SURVEY_DESK_FLIPPED_NO_VISIT;
        } else if (moved.needsNew) {
          /* ⭐ **เส้นกู้** — ไม่มีนัด (ยังไม่เคยลงคิว · สร้างไม่สำเร็จรอบก่อน · ถูกลบ) หรือนัดเดิมจบไปแล้ว
             (ไปแล้วเข้าไม่ได้ · ยกเลิก) ⇒ สร้างใบใหม่ตรงนี้
             🐞 ไม่มีเส้นนี้ = ใบค้างสถานะ "ลงวันแล้วแต่ไม่มีนัด" — ทางกู้ที่เหลือคือปุ่ม "ลงคิวใหม่" (commit-due แบบ requeue
                ใช้วันเดิมได้) หรือเลื่อนเป็นวันอื่น · ไม่ใช่ทางที่คนจะนึกออกเอง */
          const { site, error: siteError } = await loadSurveySite(supabase, before.siteId, null);
          if (siteError || !site) {
            visitWarning = 'ใบลงวันแล้ว แต่หาสถานที่ของใบไม่เจอ — นัดยังไม่ขึ้นตารางเจ้าหน้าที่';
          } else {
            const { visit, error: visitError } = await createSurveyVisit(supabase, {
              request: { ...before, ...patch },
              site,
              date,
              time,
              assigneeId,
              assigneeName,
              user,
            });
            if (visitError) visitWarning = `ใบลงวันแล้ว แต่สร้างนัดไม่สำเร็จ: ${visitError}`;
            else if (visit?.code) {
              summary += ` · นัด ${visit.code}`;
              /* ⚠️ นัดที่ไม่ผ่านด่านเข้าไซต์จอดเป็น **ร่าง** — ไม่ขึ้นตารางใคร
                 ⇒ ต้องบอกตรงนั้น ไม่ใช่ให้คนไปค้นเองว่าทำไมเจ้าหน้าที่ไม่เห็นงาน */
              if (visit.status === 'draft') {
                visitWarning = `นัด ${visit.code} ยังเป็นร่าง — ยังไม่ขึ้นตารางเจ้าหน้าที่ `
                  + '(ตรวจช่วงเวลาที่ไซต์ให้เข้า หรือเจ้าหน้าที่ที่เลือก) แก้ได้ที่หน้าจัดคิวเจ้าหน้าที่';
              }
            }
          }
        }
      } catch (e) {
        visitWarning = `ใบลงวันแล้ว แต่สายนัดล้ม: ${e.message}`;
      }
      if (visitWarning) console.error('[requests] สายนัดประเมิน:', visitWarning);
    }

    // เลขจริงรู้ได้หลังฟังก์ชันออกให้เท่านั้น (ใบใหม่ยังไม่มีเลขตอนประกอบ summary)
    if (issueDocNo && saved?.docNo) summary = `ส่งคำร้อง ${saved.docNo} ถึงฝ่าย ${before.dept}`;
    if (action === 'pdr-ref' && saved?.pdrRefNo) summary = `ออกเลขที่เอกสาร PDR ${saved.pdrRefNo}`;

    // ใบขอราคาผลิตที่คำร้องนี้ถามแทน: เปิด = ใบเป็น 'pricing', ปิด/ยกเลิก = คืนสถานะ
    if (before.costingRequestId) await syncCostingPricingStatus(supabase, before.costingRequestId);

    const after = await findRequest(supabase, id);

    /* ⭐ **กระดิ่งหัวหน้าตอนส่งใบที่ไม่ต้องมีนัด** (ประเมินจากแบบ งวด 4 · แผน §5 · S4 A-6 ⑤) — ใบที่ทุกพื้นที่
       ประเมินจากแบบ ไม่มีใครต้องลงคิว ⇒ หัวหน้า TS ต้องรู้ว่ามีงานโต๊ะรอ (กระดิ่งส่งคำร้องเดิมไม่เปลี่ยน)
       ⚠️ ตัดสินจาก **แถวพื้นที่** (`surveyNeedsVisit` · `findRequest` โหลดมาแล้ว ไม่อ่านซ้ำ) ไม่ใช่จาก `variant`
       ⚠️ fire-and-forget — กระดิ่งพลาดไม่เปลี่ยนคำตอบ · กุญแจของการกดครั้งนี้ (ไม่มีกุญแจ = ไม่ยิง) */
    if (action === 'submit' && requestNeedsRef(before.kind, 'site') && after
      && !surveyNeedsVisit(after.surveyZones)) {
      notifySurveyDeskReady(supabase, {
        request: after, actor: user, title: surveyDeskReadyTitle(after), key: `submit|${nowIso}`,
      });
    }

    /* ⭐ **ยกเลิกใบประเมิน = เก็บกวาดพื้นที่ที่ใบนี้สร้างไว้** (§5E ③ · มติข้อ 24)
       🐞 ก่อนหน้านี้ยกเลิกแล้วโซนค้างในทะเบียนของลูกค้าถาวร ⇒ ไปโผล่เป็นไทล์ให้ติ๊ก
         ในใบรอบหน้า และนับอยู่ในแท็บ "พื้นที่บริการ" ทั้งที่ไม่เคยมีใครไปวัดจริง
       🔴 ลบเฉพาะที่ **ใบนี้สร้างและยังไม่มีใครใช้** — ที่ขายไปแล้ว/มีเครื่อง/มีใบอื่น
         อ้างถึง ต้องอยู่ต่อ (FK RESTRICT กันอีกชั้น) · ตัวตัดสินอยู่ที่เดียว
       ⚠️ ไม่โยน error — ใบยกเลิกสำเร็จแล้ว ล้มตรงนี้ต้องไม่ทำให้ตอบ 500 */
    if (cleanupSurveyZonesAfter) {
      const cleanup = await cleanupCancelledSurveyZones(supabase, { request: after || before });
      const note = cancelCleanupSummary(cleanup);
      if (note) summary = `${summary} — ${note}`;
    }

    /* ⭐ **ยกเลิกคำร้องพัฒนากลิ่น = ปลด SO ที่แนบกลับเข้าคิว** (ม-164 · แผน §7) — SO หลักว่างเองตามดัชนี 0219
       แต่ลิงก์ SO แนบอยู่ตารางแยก ไม่ปลด = ใบที่ลูกค้าจ่ายแล้วติดอยู่กับคำร้องที่ตายไปแล้ว แนบที่อื่นไม่ได้ (unique)
       ⚠️ ทำ **หลัง** ใบยกเลิกสำเร็จ · ไม่โยน error (เหตุผลเดียวกับเก็บกวาดพื้นที่ข้างบน) */
    if (action === 'cancel' && (before.attachedOrders || []).length) {
      const released = await releaseScentOrderLinks(supabase, { request: before, user });
      if (released) summary = `${summary} — ${released}`;
    }

    /* ⭐ **"ยังไม่จบ" บนใบประเมินที่ส่งผลแล้ว = เอกสารประเมินที่ใช้อยู่ใช้ไม่ได้** (mig 0401 ⑤ · สเปก PR-2 §6 · มติ 31)
       update ข้างบนล้าง `answeredAt` ⇒ ทริกเกอร์ของฐานแทนที่เอกสารในคำสั่งเดียวกัน · ที่นี่ **ไม่มีโค้ดแทนที่** —
       แค่อ่านเลขที่มาบอกในเธรดและ audit: ฝ่ายขายอาจส่ง PDF ฉบับลูกค้าออกไปแล้ว แต่กระดิ่งเดิมพูดแค่ "ยังไม่จบ — เปิดเรื่องกลับมา"
       🔴 **หัวข้ออื่นไม่อ่านแถวเอกสารเลย** — เส้นนี้เป็นของคำร้องทุกหัวข้อ · ใบประเมินที่ฝ่ายยังไม่ตอบ (ผู้ขอถอนตราปิดของตัวเอง)
          ก็ไม่อ่าน: ไม่มีคำตอบให้ล้าง ทริกเกอร์ไม่ยิง
       🔴 **อ่านหลัง update สำเร็จเสมอ** (เหตุผลเดียวกับเส้นดึงผลกลับ — RPC ออกเลขถือล็อกแถวคำร้อง การอ่านล่วงหน้าไม่เห็นแถวที่
          RPC เพิ่งเขียน) · ส่ง `answeredAt` ของ `before` เพราะบนแถวตอนนี้ถูกล้างแล้ว
       ⚠️ ตัวอ่านไม่โยน · อ่านพลาด / เอกสารของรอบส่งก่อนหน้า / แถวที่ยังเป็นฉบับใช้อยู่ (ทริกเกอร์ไม่ยิง · ลง log) = `null`
          ⇒ เธรดไม่อ้างสิ่งที่ฐานไม่ได้ทำ
       🔴 **ในเธรด ประโยคนี้อยู่ "หน้า" เหตุผลของคนกด ไม่ใช่ต่อท้าย** — แถวเธรดตัดที่ 1,000 (`costingUpdates`) แต่ **กระดิ่งตัดที่ 500**
          (`notifyThreadUpdate`) และเหตุผลยาวได้ถึง 500 ตัว (`reopenRequestError`)
          🐞 ต่อท้าย: เหตุผลยาวราว 420 ตัวขึ้นไป กระดิ่งเหลือแค่ "ยังไม่จบ — เปิดเรื่องกลับมา … <เหตุผล>" — คำว่า "ใช้ไม่ได้แล้ว"
             (แล้วก็เลข SU) หลุดขอบ ทั้งที่กระดิ่งคือเหตุผลเดียวที่ hook นี้มีอยู่
          ⇒ หัวบรรทัด + ฝั่งที่รอ + ประโยคนี้ รวมกันไม่ถึง 150 ตัว อยู่ใน 500 ตัวแรกเสมอ · ของที่ถูกตัดในกระดิ่งคือหางของเหตุผล
            (อ่านเต็มได้ในเธรด) ไม่ใช่คำเตือน
       ⚠️ สรุป audit ยังต่อท้ายตามเดิม — ไม่มีใครตัดมัน */
    if (action === 'reopen' && before.kind === 'site_survey' && before.answeredAt) {
      const voidedDocNo = await surveyReportVoided(supabase, { requestId: id, answeredAt: before.answeredAt });
      if (voidedDocNo) {
        const voidedSentence = `เอกสาร ${voidedDocNo} ใช้ไม่ได้แล้ว ห้ามใช้ฉบับที่ส่งลูกค้าไปแล้ว`;
        eventReason = eventReason ? `${voidedSentence} · ${eventReason}` : voidedSentence;
        summary = `${summary} · ${voidedSentence}`;
      }
    }

    await recordAudit({
      user, action: 'update', entityType: 'dept_request', entityId: id, before, after, summary, request,
    });

    // เหตุการณ์ลงเธรด **ทั้งของคำร้องและของดีลแม่** ในครั้งเดียว (มติ 2026-08-03:
    // "รวมเข้าเธรดของดีล") — ไม่เช็ค error โดยเจตนา: เขียนเธรดพลาดต้องไม่ทำให้
    // action ที่ DB บันทึกสำเร็จแล้วตอบ 500 (กติกาเดียวกับ autoTaskUpdates)
    //
    // @mention มาพร้อมตอน "ส่ง" เท่านั้น — ร่างยังไม่ใช่งานของใคร แจ้งเตือนคนอื่น
    // ให้มาดูเรื่องที่ยังไม่ถูกส่งคือเรียกเขามาดูหน้าที่กดอะไรไม่ได้
    // ⚠️ ด่านจริงคือ sanitizeMentions ซึ่งเช็คทีละคนด้วย canViewUpdates ของ
    // `dept_request` — @คนที่เปิดคำร้องนี้ไม่ได้ จะถูกตัดออกที่นี่ ไม่ใช่ที่ dropdown
    const mentions = action === 'submit'
      ? await sanitizeMentions(supabase, 'dept_request', after, body.mentions)
      : [];
    await appendRequestEvent(supabase, {
      request: after, action,
      opts: {
        reason: patch.cancelReason ?? patch.bounceReason ?? eventReason,
        pdrChanges,
        // วันเดิมก่อนเลื่อน — อ่านจาก `before` เพราะ `after` ถูกทับไปแล้ว
        /* ใบประเมินจากแบบทั้งใบ (`desk`): "เดิม" = วันส่งผลที่ฝ่ายขายถืออยู่ก่อน ไม่มีค่อยดูวันบนใบ
           (ลำดับเดียวกับ `surveyDeskRescheduleSummary`) · ใบอื่นทุกใบ = บรรทัดเดิม */
        previousDueDate: desk
          ? (before.committedResultDate ?? before.committedDueDate ?? null)
          : (before.committedDueDate ?? null),
        // ลงคิวซ้ำเพราะนัดหาย/ปิดไปแล้ว ≠ รอบแก้ของผู้ขอ — เธรดต้องเล่าคนละเรื่อง
        requeue,
        // ใบงานโต๊ะ: บรรทัดเธรดเล่าเป็น "วันส่งผล" (mig 0408) — จริงได้เฉพาะสองก้าว commit-due / reschedule
        desk,
        // ⚠️ อ่านจาก `patch` ไม่ใช่ `body` — ตอนถอนมอบหมาย `patch` เป็น null ชัดเจน
        // ส่วน body อาจไม่ส่งคีย์มาเลย แล้วเธรดจะเขียนว่า "มอบหมายให้ undefined"
        assigneeName: patch.assigneeName ?? null,
        variantChange,
        variantField,
      },
      user,
      mentions,
    });

    /* ⭐ **บรรทัดบนเธรดของใบต้นทาง** (งวด S5 B-2 – B-4 · F13) — บล็อกเดียวของงวดในไฟล์นี้ หลัง audit และเหตุการณ์ของ route เสมอ
       🔴 ห่อ try/catch — บั๊กในตัวสร้างประโยคหรือแถวหน้าตาแปลกต้องไม่ทำให้ส่ง / ยกเลิก / ปิด / "ยังไม่จบ" ที่ commit แล้วตอบ 500
          (กดซ้ำจะได้ 409 และบรรทัดของ route เองหายไปด้วย) · ไม่เปลี่ยนคำตอบ */
    if (before.surveyConfirmOfId && SURVEY_CONFIRM_HOOK_ACTIONS.has(action)) {
      try {
        await surveyConfirmAfterAction(supabase, {
          id, action, before, after, known: surveyConfirmOf, nowIso, reason: eventReason, user,
        });
      } catch (e) {
        console.error('[surveyConfirm] บรรทัดบนเธรดของใบต้นทางล้ม', id, before.surveyConfirmOfId, action, e?.message || e);
      }
    }

    return Response.json({
      ...after,
      // ครึ่งหลังของงานล้ม — จอต้องทักเป็นคำเตือน ไม่ใช่ขึ้น "สำเร็จ" เฉย ๆ
      ...(visitWarning || npdRowsWarning || ackRowsWarning || reseedWarning
        ? { _warning: [visitWarning, npdRowsWarning, ackRowsWarning, reseedWarning].filter(Boolean).join(' · ') } : {}),
      _mine: canManageRequest(user, after),
      _canEditPdr: canEditPdr(user, after),
      // ต้องคืนคู่กับ `_editPdrBlocker` เสมอ — จอตัดสินว่าจะโชว์ปุ่มแก้แบบกดไม่ได้
      // หรือซ่อนทิ้ง จากสองค่านี้รวมกัน
      _editBlocker: requestEditError(after, user),
      // ต้องคืนคู่กับ `_canEditPdr` เสมอ — สองอันนี้มาจากด่านเดียวกัน ขาดตัวใดตัวหนึ่ง
      // แล้วหน้าจอหลัง PATCH จะรู้ว่า "กดไม่ได้" แต่ไม่รู้ว่าทำไม
      _editPdrBlocker: editPdrError(after, user),
    });
  } catch (e) {
    // guard ระดับ DB โยนรหัสดิบ — แปลก่อนส่งขึ้นจอ ไม่งั้นผู้ใช้เห็นแต่ชื่อ exception
    return Response.json({ error: requestGuardMessage(e) || e.message }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  const supabase = getSupabaseAdmin();
  const user = await getCurrentUser();
  const { id } = await params;

  const before = await findRequest(supabase, id);
  if (!before) return Response.json({ error: 'ไม่พบคำร้อง' }, { status: 404 });
  if (!canViewRequests(user)) return Response.json({ error: 'forbidden' }, { status: 403 });

  // ── บังคับลบ (break-glass ของผู้ดูแลระบบ) ──────────────────────────────
  //
  // 🔴 เดิมกั้นด้วย `isSuperuser` ซึ่งรวม `ae_supervisor` → หัวหน้าทีมขายลบคำร้องที่
  // ส่งแล้ว (ของที่ guard ระดับ DB ตั้งใจกัน) ได้ · endpoint force ทุกตัวในระบบใช้
  // `canForceDelete` = role admin เท่านั้น (ดูเหตุผลใน lib/forceDelete.js) — ที่นี่
  // เป็นตัวเดียวที่หลุดมาตรฐาน
  const force = isForceRequest(request);
  const dryRun = isDryRun(request);
  if (force || dryRun) {
    if (!canForceDelete(user)) {
      return Response.json({ error: 'บังคับลบต้องเป็นผู้ดูแลระบบ (admin)' }, { status: 403 });
    }
    // พรีวิวใช้เส้นทางเดียวกับตอนลบจริง — สิ่งที่โชว์ = สิ่งที่จะโดนลบเป๊ะ
    if (dryRun) return Response.json(await requestForcePreview(supabase, before));
  } else {
    if (!canManageRequest(user, before)) return Response.json({ error: 'ไม่มีสิทธิ์ลบคำร้องนี้' }, { status: 403 });
    const err = deleteRequestError(before);
    if (err) return Response.json({ error: err }, { status: 409 });
  }

  try {
    // ลูกที่ไม่มี FK จริง (ไฟล์แนบสองระดับ + งานที่สร้างจากคำร้อง + เธรดของงานนั้น)
    // ต้องกวาด **ก่อน** ลบแถวแม่ · โยน error แล้วหยุด ไม่ลบต่อ ไม่งั้นคำร้องหายแต่
    // ลูกค้างเป็นแถวกำพร้าที่ไม่มีทางเข้าถึง (รูเดิมของเส้นนี้ — ตอนลบดีลมี
    // cleanupDealOrphans กวาดให้ แต่ลบคำร้องทีละใบไม่มีใครกวาด)
    await cleanupRequestOrphans(supabase, id);
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }

  // guard ระดับ DB บล็อกการลบคำร้องที่ส่งแล้ว — admin ต้องผ่าน RPC ที่ตั้ง flag ให้
  const { error } = force
    ? await supabase.rpc('force_delete_dept_request', { p_id: id })
    : await supabase.from('dept_requests').delete().eq('id', id);
  if (error) {
    return Response.json({ error: requestGuardMessage(error) || error.message }, { status: 500 });
  }
  // เธรดไม่มี FK กับคำร้อง (polymorphic) — ลบแล้วต้องเก็บกวาดเอง ไม่งั้นเหลือเธรด
  // ลอยที่ไม่มีเจ้าของ · ครอบทั้งเส้นปกติและเส้น force (RPC ไม่รู้จักตารางนี้)
  await purgeUpdates(supabase, 'dept_request', id);
  if (before.costingRequestId) await syncCostingPricingStatus(supabase, before.costingRequestId);

  await recordAudit({
    user, action: 'delete', entityType: 'dept_request', entityId: id, before,
    summary: force
      ? `[admin force] ลบคำร้อง ${before.docNo || id} (สถานะ ${before.status})`
      : 'ลบร่างคำร้องที่ยังไม่ส่ง',
    request,
  });
  return Response.json({ ok: true, forced: force });
}
