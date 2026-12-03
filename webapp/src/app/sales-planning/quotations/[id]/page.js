"use client";

// Editor ใบเสนอราคา FM-SA-01 (/sa/quotations/[id] — เฟส D):
// แก้รายการ+ส่วนลดรายบรรทัด · ส่วนลดท้ายใบ · VAT · เงื่อนไขชำระ · หมายเหตุ (เลือกจาก
// template ต่อบริการ) · ส่ง/รับ/Revise/พิมพ์. ยอดเงินคิดจริงที่ server —
// หน้านี้พรีวิวด้วยสูตรเดียวกัน (quoteTotals จาก lib กลาง).
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Building2, CalendarDays, CheckCircle2, CircleDollarSign, ClipboardList, ExternalLink, FileClock, Package, Plus, UserRound } from "lucide-react";
import Workspace from "@/components/ui/Workspace";
import useThaiToday from "@/lib/ui/useThaiToday";
import { quoteValidityState } from "@/lib/sales/quoteValidityBell";
import DateInput from "@/components/ui/DateInput";
import Select from "@/components/ui/Select";
import QuotationCustomerFields from "@/components/salesPlanning/QuotationCustomerFields";
import Input from "@/components/ui/Input";
import SaveStatus from "@/components/ui/SaveStatus";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import ReasonDialog from "@/components/ui/ReasonDialog";
import StatusNotice from "@/components/ui/StatusNotice";
import Button from "@/components/ui/Button";
import Toast from "@/components/ui/Toast";
import { ContextualRightRail } from "@/components/ui/DetailPage";
import { DocumentControlCard, DocumentSummaryCard, RelatedDocumentCard } from "@/components/ui/DocumentControlPanel";
import QuotationInstallments from "@/components/salesPlanning/QuotationInstallments";
import QuotationPaymentTerms from "@/components/salesPlanning/QuotationPaymentTerms";
import QuotationNotes from "@/components/salesPlanning/QuotationNotes";
import QuotationLineItems, { newManualLine, newProductLine } from "@/components/salesPlanning/QuotationLineItems";
import useQuoteLinePackGate, { PACK_GATE_NOTICE_PROPS } from "@/components/salesPlanning/useQuoteLinePackGate";
import SignatureReadyNotice from "@/components/account/SignatureReadyNotice";
import ContractCreateModal from "@/components/salesPlanning/ContractCreateModal";
import QuotationWonDialog from "@/components/salesPlanning/QuotationWonDialog";
import PendingApprovalAmount from "@/components/salesPlanning/PendingApprovalAmount";
import { SALES_ORDER_STATUS_LABELS, salesOrderActual, salesOrderAmountKind } from "@/lib/sales/salesOrderWorkflow";
import { isInstallmentActualOrder } from "@/lib/sales/salesOrderActualMode";
import { isLiveSalesOrder } from "@/lib/sales/handoffQueue";
import SalesDetailOverview, { DetailStateBadge as SalesStateBadge } from "@/components/ui/DetailOverview";
import { CONFIRM_DOC_TYPE_LABELS } from "@/lib/sales/orderConfirmationDocs";
import {
  UNACCEPT_REASON_MAX, canUnacceptQuotation, normalizeUnacceptReason,
  quotationUnacceptPromptDetail, quotationUnacceptToast, unacceptReasonError,
} from "@/lib/sales/quotationUnaccept";
import { useCan, useRole } from "@/lib/roleContext";
import { isSalesManager } from "@/lib/permissions";
import { deleteWithForce } from "@/lib/forceDeleteClient";
import { DEAL_TYPE_LABELS, dealTypeOf, quoteTotals, vatSummaryRows } from "@/lib/salesPlanning";
import { fmtDate, fmtMoney, naText, NA } from "@/lib/format";
import {
  pickDocumentAddresses,
} from "@/lib/master/addresses";
import { customerHeadline } from "@/lib/master/customerAr";
import { useUnsavedChanges } from "@/lib/useUnsavedChanges";
import { openQuotePrintWindowPreferIssued, prepareQuotePrintWindow, showQuotePrintError } from "@/lib/sales/quotePrint";
import { validatePaymentPlan } from "@/lib/sales/paymentPlan";
import {
  canRejectQuotationSubmission,
  isRevisableQuotation,
  canWithdrawQuotationSubmission,
  isEditableQuotation,
  isQuotationAwaitingApproval,
  quotationCancelRecord,
  quotationRejectionNotice,
} from "@/lib/sales/quotationWorkflow";
import { quotationCancelPromptDetail, quotationCancelToast } from "@/lib/sales/quotationCancel";
import { addValidityDays, validityDaysBetween } from "@/lib/sales/quoteValidity";
import { masterPriceUncertain } from "@/lib/sales/quoteLines";
import { LINE_PACK_EDIT_TEXT, resplitTotalNote } from "@/lib/sales/linePackEdit";
import { cachedFetchJson } from "@/lib/apiCache";
import { workflowStepsFromIndex } from "@/lib/documentControlModel";
import { approvalPrompt } from "@/lib/approvalPrompt";
import styles from "./page.module.css";
import { apiFetch } from "@/lib/apiFetch";
import QuotationBillingRequests from "@/components/salesPlanning/QuotationBillingRequests";
import { billingQuotationError, billingQuotationRequestsView } from "@/lib/requests/billingQuotations";
import { EXCISE_STATUS_NOTE, isExciseOrder } from "@/lib/sales/historicalOrders";
import { EXCISE_LIST_LABEL } from "@/lib/excise/exciseListRow";
import { excisePreVatAmount } from "@/lib/excise/exciseSalesOrder";
import ExciseRoundQuantities from "@/components/excise/ExciseRoundQuantities";
import ExciseRoundQuantityDialog from "@/components/excise/ExciseRoundQuantityDialog";
import { roundQuantitiesOf } from "@/lib/excise/exciseRounds";
import { quotationBillingRequestHref } from "@/lib/sales/billingRequestHref";

const money = (v) => fmtMoney(v);

/* ป้ายใต้ "ยืนราคาถึง" (งวด 4 วันกำหนด · มติเจ้าของ 24/11/2026) — ตัวตัดสินเดียวกับกระดิ่ง "เลยวันยืนราคา" (`quoteValidityState`):
   เฉพาะใบที่รอลูกค้าตอบ (อนุมัติแล้ว) ของดีลที่ยังไม่ปิด · คำ/สีชุดกลาง (`dueInfo`) · ยังไกลกว่า 3 วัน = วันที่เฉย ๆ
   ⚠️ อ่านวันจากฟอร์ม (ช่องที่หัวใบโชว์อยู่) — แก้วันแล้วป้ายตามทันทีก่อนบันทึก */
const VALIDITY_FACT_TONE = { danger: "late", warning: "warn" };
const VALIDITY_FACT_KEYS = ["late", "today", "soon"];
function validityFact(quote, validUntil, todayIso) {
  const value = validUntil ? fmtDate(validUntil) : "ไม่ระบุ";
  const state = quoteValidityState({ ...quote, validUntil }, { todayIso, dealStage: quote?.deal?.stage || null });
  if (!state || !VALIDITY_FACT_KEYS.includes(state.key)) return { value };
  return { value, sub: state.text, tone: VALIDITY_FACT_TONE[state.tone] };
}

export default function QuotationEditorPage() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const todayIso = useThaiToday({ seed: true }); // วันไทย · ป้ายวันยืนราคา (งวด 4 วันกำหนด)
  // ⚠️ **URL ขอโหมดแก้ไขได้ แต่ไม่ได้แปลว่าได้** — ตัวจริงคือ `editMode` ข้างล่าง
  // ซึ่งคูณกับ `canEditDocument` (ดูเหตุผลเต็มที่บรรทัดนั้น · IS-26080011)
  const editRequested = searchParams.get("edit") === "1";
  const canEditCap = useCan("salesplan:edit");
  // เปิดคำร้องขอเอกสารบัญชี (PR-2 · มติ 28/10) — ด่านเดียวกับ POST /api/sa/requests (`costing:edit`)
  const canOpenRequest = useCan("costing:edit");
  const role = useRole();

  const [quote, setQuote] = useState(null);
  const [lines, setLines] = useState([]);
  const [form, setForm] = useState({
    quoteDate: "", validUntil: "", validityDays: "", notes: "", discountType: "", discountValue: "", vatRate: 0,
    // เอกสารอ้างอิง (mig 0267) — ข้อความอิสระ ไม่ผูกกับเอกสารจริงในระบบ (มติผู้ใช้)
    referenceNote: "",
    // ที่อยู่ที่ใบนี้เลือก (0203) — เปลี่ยนได้เฉพาะร่างที่ยังไม่ยื่น (canEditDocument)
    billingAddressId: "", shippingAddressId: "", contactIndex: "",
  });
  // ทะเบียนลูกค้าสด — โหลดมาเพื่อ "ตัวเลือกที่อยู่" เท่านั้น ตัวเอกสารยังใช้ snapshot บนใบ
  const [customer, setCustomer] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [errorActionUrl, setErrorActionUrl] = useState("");
  const [confirmState, setConfirmState] = useState(null);
  const [exciseQtyOpen, setExciseQtyOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [workflowForm, setWorkflowForm] = useState(null);
  const [rejectForm, setRejectForm] = useState(null);
  const [revisionForm, setRevisionForm] = useState(null);
  // สัญญา (mig 0278) — เปิดโมดัลออกสัญญาจากใบที่อนุมัติแล้ว
  const [contractOpen, setContractOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [wonOpen, setWonOpen] = useState(false);
  // ย้อนการรับ (มติ 2026-07-21): null = ปิด; { reason, preview } = เปิดฟอร์มเหตุผลบังคับ + ผลจาก ?dryRun=1 (มติ 25/09)
  const [unacceptForm, setUnacceptForm] = useState(null);
  // ยกเลิกใบของผู้อนุมัติ (มติ 24/09): null = ปิด; { reason, preview } = เปิดโมดัลพร้อมผลกระทบจาก ?dryRun=1
  const [cancelForm, setCancelForm] = useState(null);
  const [products, setProducts] = useState([]);
  const [payment, setPayment] = useState({ type: "full", paymentMethod: "", paymentTerms: "", installments: [], presetVersionId: null });
  const [notesPresetVersionId, setNotesPresetVersionId] = useState(null);

  useUnsavedChanges(dirty);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await apiFetch(`/api/sales-planning/quotations/${id}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "โหลดใบเสนอราคาไม่สำเร็จ");
      const q = await res.json();
      setQuote(q);
      setLines((q.lines || []).slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map((line) => ({
        ...line,
        _lineKind: line.productId || line.fgCode ? "product" : "manual",
      })));
      setForm({
        quoteDate: q.quoteDate || "",
        validUntil: q.validUntil || "",
        validityDays: validityDaysBetween(q.quoteDate, q.validUntil),
        notes: q.notes || "",
        referenceNote: q.referenceNote || "",
        discountType: q.discountType || "",
        discountValue: q.discountValue ?? "",
        vatRate: Number(q.vatRate || 0),
        billingAddressId: q.billingAddressId || "",
        shippingAddressId: q.shippingAddressId || "",
        // "" = ยังไม่แตะ ⇒ ไม่ส่ง contactIndex ไป server ⇒ ผู้ติดต่อบนใบไม่ขยับ
        contactIndex: "",
      });
      const pp = q.paymentPlan;
      setPayment({
        type: pp?.type === "installment" ? "installment" : "full",
        paymentMethod: pp?.paymentMethod || "",
        paymentTerms: q.paymentTerms || "",
        installments: pp?.type === "installment" && Array.isArray(pp.installments)
          ? pp.installments.map((r) => ({ label: r.label || "", percent: r.percent ?? 0, note: r.note || "" }))
          : [],
        presetVersionId: q.metadata?.paymentPresetVersionId || null,
      });
      setNotesPresetVersionId(q.metadata?.remarksPresetVersionId || null);
      setDirty(false);
    } catch (e) {
      setError(e.message || "โหลดใบเสนอราคาไม่สำเร็จ");
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  // ตัวเลือกที่อยู่ของลูกค้ารายนี้ — โหลดแยกจากใบเพราะใบเก็บแค่ snapshot (ข้อความ+id)
  // โหลดไม่ได้ = ตกไปเป็นการ์ดอ่านอย่างเดียวแบบเดิม ไม่บล็อกทั้งหน้า
  useEffect(() => {
    const customerId = quote?.customerId;
    if (!customerId) { setCustomer(null); return; }
    let alive = true;
    (async () => {
      const res = await apiFetch(`/api/customers/${customerId}`).catch(() => null);
      if (!alive) return;
      const data = res?.ok ? await res.json() : null;
      const next = data?.customer || data || null;
      setCustomer(next);
      // ใบที่ออกก่อน 0203 ไม่มี id ที่อยู่ — เติมให้เท่ากับตัวที่ server จะเลือกให้อยู่ดี
      // (ไม่ใช่การแก้ใบ จึงไม่ตั้ง dirty) ไม่งั้นช่องจะว่างทั้งที่ข้างล่างโชว์ที่อยู่อยู่
      setForm((f) => {
        if (f.billingAddressId && f.shippingAddressId) return f;
        const seed = pickDocumentAddresses(next, f);
        return {
          ...f,
          billingAddressId: f.billingAddressId || seed.billing?.id || "",
          shippingAddressId: f.shippingAddressId || seed.shipping?.id || "",
        };
      });
    })();
    return () => { alive = false; };
  }, [quote?.customerId]);
  // FG ของ **นิติบุคคลของลูกค้าบนใบนี้** (มติผู้ใช้ 2026-08-17 · ขยาย 2026-09-07)
  // `taxSiblings=1` = รวม FG ของใบลูกค้าอื่นที่ใช้เลขประจำตัวผู้เสียภาษีเดียวกัน
  // (บริษัทเดียวเปิดใบไว้หลายใบตามสาขา/ยุคของรหัส AR) — กติกาเดียวกับหน้าสร้าง
  // ⚠️ บรรทัดเดิมที่ผูก FG ของลูกค้ารายอื่น (ใบเก่าก่อนมีด่านนี้) จะไม่อยู่ในลิสต์แล้ว
  // แต่ยังแสดง/บันทึกได้ปกติ: ตารางอ่านคำอธิบายจาก snapshot ในบรรทัดเอง และด่าน
  // ฝั่ง server ยกเว้นสินค้าที่ใบนี้ถืออยู่ก่อนแล้ว
  useEffect(() => {
    const customerId = quote?.customerId;
    if (!customerId) { setProducts([]); return; }
    cachedFetchJson(`/api/products?customerId=${encodeURIComponent(customerId)}&taxSiblings=1`)
      .then((d) => setProducts(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [quote?.customerId]);

  // ด่าน "เอกสารเปิดให้แก้ไหม" อยู่ที่ `lib/sales/quotationWorkflow.js` ที่เดียว —
  // หน้ารายการใช้ตัวเดียวกันตัดสินว่าจะโชว์ดินสอไหม (เดิมเขียนแยกกันแล้วหลุดจากกัน)
  const canEditDocument = !!quote && canEditCap && isEditableQuotation(quote);
  // ⭐ **โหมดแก้ไข = URL ขอมา *และ* ใบนี้แก้ได้จริง** (IS-26080011)
  //
  // 🐞 เดิมอ่านจาก URL ล้วน ⇒ `?edit=1` ที่ค้างอยู่บนใบที่อนุมัติแล้ว (จากปุ่มดินสอใน
  // หน้ารายการ · bookmark · ปุ่ม back) ทำให้ปุ่ม **ทุกตัว** ในการ์ดหาย เพราะทั้งลิสต์
  // กั้นด้วย `!editMode` ส่วนปุ่ม "บันทึก" ก็ไม่ขึ้นเพราะ `editable` เป็น false
  // ⇒ ผู้ใช้เหลือปุ่ม "Won" ปุ่มเดียว ออก Rev. ไม่ได้ พิมพ์ไม่ได้ และไม่มีทางออกจาก
  // โหมดนี้นอกจากลบพารามิเตอร์ทิ้งเองในแถบ URL (ผู้ใช้แจ้งเข้ามาเอง 2026-08-11)
  const editMode = editRequested && canEditDocument;
  // สองขั้นแยกกัน (mig 0155): needsSubmit = ร่างที่ผู้จัดทำยังไม่กดยื่น ·
  // awaitingApproval = ยื่นแล้วรอเจ้าของดีล. ทั้งคู่บล็อกปุ่มส่ง/Won เหมือนกัน แต่ปุ่มที่
  // ต้องกดต่อคนละตัว — เดิมมีสถานะเดียว (pending) ทำให้อนุมัติใบที่ยังกรอกไม่เสร็จได้
  /* ⚠️ **status มาก่อน approvalStatus** (มติ 24/09 เปิดปุ่มยกเลิกใบ) — ใบที่รออนุมัติแล้วถูกยกเลิกยังถือ
     approvalStatus='pending' ไว้เป็นประวัติ ⇒ ถ้าอ่านแกนอนุมัติก่อน รางกับป้ายจะบอก "รอเจ้าของดีลอนุมัติ"
     บนใบที่ตายแล้ว · ทุกกิ่งข้างล่างที่อ่าน approvalStatus ต้องผ่านสองตัวนี้หรือเช็ค isCancelled เอง */
  const isCancelled = quote?.status === "cancelled";
  // บล็อกคำร้องขอเอกสารการเงินตามงวด — ใบปกติเปิดใหม่ได้ · ใบที่ถูกปิด/มี Rev. ใหม่อ่านอย่างเดียว (billingQuotations.js)
  const billingView = billingQuotationRequestsView(quote);
  const cancelRecord = quotationCancelRecord(quote);
  const needsSubmit = !!quote && !isCancelled && quote.approvalStatus === "not_submitted";
  const awaitingApproval = !!quote && !isCancelled && quote.approvalStatus === "pending";
  // ใบ grandfather (not_required) และใบที่อนุมัติแล้ว (approved) ไม่บล็อก
  const needsApproval = needsSubmit || awaitingApproval;
  // ดึงกลับ = ของผู้ยื่นเท่านั้น (มติ 2026-07-26) — เงื่อนไขเดียวกับด่านฝั่ง API
  const canWithdrawSubmission = canWithdrawQuotationSubmission(quote, { userId: quote?.meId });
  // ตีกลับ = ผู้อนุมัติส่งใบกลับพร้อมเหตุผลที่ผู้จัดทำเห็น (mig 0164) — คู่ตรงข้ามของ
  // ดึงกลับซึ่งเป็นการกระทำของผู้ยื่นเอง
  const canRejectSubmission = canRejectQuotationSubmission(quote, {
    approver: !!quote?.canApprove,
    userId: quote?.meId,
  });
  const rejectionNotice = quotationRejectionNotice(quote);
  // ใบ approved + ใบ grandfather (not_required) — ทั้งคู่แก้ทับไม่ได้ ต้องออก Rev.
  // (มติ 2026-07-26); เงื่อนไขเดียวกับด่านฝั่ง API เพื่อไม่ให้ปุ่มกับ server เพี้ยนหากัน
  /* ใบเสนอราคาค่าสรรพสามิต (mig 0414 · แผนรื้อสรรพสามิต PR3) — ไม่มีดีล · บรรทัดคิดจาก SO ต้นทาง · ไม่นับ Actual */
  const excise = isExciseOrder(quote);
  const canReviseDocument = !!quote && canEditCap && isRevisableQuotation(quote);
  // ดีล Lost = จบแล้ว ฝั่ง API ปฏิเสธการออก Rev. (revise/route.js) — ปุ่มต้องรู้ด้วย
  // ไม่งั้นมันชวนผู้ใช้เดินเข้าทางตัน: กรอกเหตุผล กดยืนยัน แล้วโดนตีกลับ 400
  const reviseBlocker = quote?.deal?.stage === "lost"
    ? "ดีลนี้ Lost แล้ว — ออก Rev. ใหม่ไม่ได้ (ถ้าดีลยังไม่จบจริง ให้ย้อนสถานะดีลก่อน)"
    : "";
  // ปิด Won ได้เมื่อใบผ่านการอนุมัติแล้ว (หรือใบ grandfather) และยังไม่ถูกรับ/ปิด —
  // หลัง mig 0165 ใบพวกนี้เป็น 'sent' เสมอ ส่วน 'draft' เหลือไว้รองรับใบเก่าที่อนุมัติ
  // ก่อน migration และใบ grandfather ที่ไม่เคยผ่านเส้นทางอนุมัติ
  const canCloseWon = !!quote && canEditCap && !needsApproval
    && ["sent", "draft"].includes(quote.status);
  // ลบ: draft ทุกคนที่แก้ได้ / แอดมิน (superuser) ลบได้ทุกสถานะ (มติผู้ใช้ 2026-07-15)
  // ใบที่รออนุมัติลบไม่ได้ — ต้องดึงกลับหรือให้ผู้อนุมัติตีกลับก่อน (มติผู้ใช้ 2026-08-05)
  // admin ยังเห็นปุ่มไว้ใช้ทาง break-glass (deleteWithForce) ที่ยืนยันซ้ำอีกชั้น
  /* ⭐ ใบที่มีหลักฐานลายเซ็น (hasSignatureEvidence จาก GET — นิยามเดียวกับด่าน DELETE) ลบไม่ได้สำหรับทุกคน
     ยกเว้นแอดมิน (DELETE ตอบ 409 เสมอ) ⇒ ซ่อนปุ่มที่กดแล้วชนกำแพงแน่ ๆ — ไม่ได้ถอนสิทธิ์ใคร · ทางทิ้งใบของ
     ผู้อนุมัติคือ "ยกเลิกใบ" (มติ 24/09) · `null` = อ่านหลักฐานไม่ขึ้น ⇒ คงปุ่มไว้ตามเดิม ให้ server ตัดสิน */
  const canDeleteDocument = !!quote && (role === "admin" || (canEditCap
    && quote.hasSignatureEvidence !== true
    && !isQuotationAwaitingApproval(quote)
    && quote.status !== "accepted"
    && (quote.status === "draft" || isSalesManager(role))));
  // เท่ากับ `editMode` แล้วตั้งแต่ `editMode` คูณ `canEditDocument` เข้าไป — คงชื่อไว้
  // เพราะ JSX ทั้งหน้าอ่านว่า "ช่องนี้แก้ได้ไหม" ไม่ใช่ "อยู่ในโหมดไหน"
  const editable = editMode;

  /* ⭐ ช่อง "แพ็ค/เดือน" ของบรรทัดหมวด 02-001 (งวด PR-3 · มติเจ้าของ 08/10 ข้อ A2–A4 · docs/qt-pack-column.md)
     hook ตัวเดียวกับหน้าสร้าง — สามปุ่มของหน้านี้ถามมันก่อนส่งคำขอ: บันทึก · ยื่นอนุมัติ · อนุมัติ (เซิร์ฟเวอร์ปฏิเสธทั้งสามอยู่แล้ว)
     · แถวที่ค้างแดงหลังกดเท่านั้น · แถบแจ้ง (`packGate.notice`) คิดสดจากบรรทัดปัจจุบัน ไม่ลง `error`
     · "ออก Rev." **ไม่** ถูกถาม: Rev. ก๊อปบรรทัดตามที่เป็น ด่านทักตอนบันทึก/ยื่นร่างฉบับใหม่ (มติข้อ 3) — โมดัลของมันบอกไว้ก่อนกด
     ⚠️ ยอดรวมของหน้าขึ้นขีดเฉพาะตอนตารางเปิดแก้ (`packPending`) — โหมดอ่าน/จออนุมัติคงนิพจน์เดิมทุกตัว
     · `storedLines` = บรรทัดที่เก็บไว้ (ตัวเดียวกับที่ส่งให้ตาราง): บรรทัดเก่าที่เก็บไว้โดยไม่มีเลขแพ็คเท่านั้นที่ช่องว่างยังโชว์ยอดที่เก็บ
     · `scope` = ใบไหน + สถานะอนุมัติ + สถานะใบ: เปลี่ยนเมื่อไร (ตีกลับ · ดึงกลับ · ไปใบอื่น) แถบของการกดครั้งก่อนดับ —
       ข้อความของแถบเอ่ยชื่อปุ่ม ("กด “ตีกลับให้แก้ไข”") จึงอยู่ได้เท่าที่ปุ่มนั้นยังอยู่บนหน้า (รีวิว 09/10) */
  const packGate = useQuoteLinePackGate(lines, products, {
    editing: editable,
    storedLines: quote?.lines,
    scope: `${id}|${quote?.approvalStatus || ""}|${quote?.status || ""}`,
  });
  const packPending = editable && packGate.pending;
  /* ใบที่จะออก Rev. มีบรรทัดหมวด 02-001 ที่ยังไม่มีเลขแพ็ค ⇒ ฉบับใหม่มีงานต้องกรอกก่อนยื่น (ปุ่มออก Rev. อยู่นอกโหมดแก้ — `lines` คือบรรทัดที่เก็บไว้) */
  const reviseNeedsPacks = packGate.issues.some((issue) => issue.code === "required");

  // ตัวเลือกที่อยู่ (0202) — แยกตามหน้าที่เหมือนหน้าสร้างใบ · preview ใช้กติกาเดียวกับ
  // ฝั่ง server (pickDocumentAddresses) จะได้ไม่โชว์คนละอย่างกับที่บันทึกจริง
  const pickedAddresses = pickDocumentAddresses(customer, {
    billingAddressId: form.billingAddressId,
    shippingAddressId: form.shippingAddressId,
  });

  const totals = useMemo(() => quoteTotals(lines, {
    discountType: form.discountType || null,
    discountValue: form.discountValue || 0,
    vatRate: form.vatRate || 0,
  }), [lines, form.discountType, form.discountValue, form.vatRate]);

  const updateLines = (nextLines) => { setLines(nextLines); setDirty(true); };
  const addLine = () => updateLines([...lines, newManualLine()]);
  const addProductLine = () => updateLines([...lines, newProductLine()]);
  const setF = (patch) => { setForm((f) => ({ ...f, ...patch })); setDirty(true); };

  const paymentPlanPayload = () => (payment.type === "installment"
    ? { type: "installment", paymentMethod: payment.paymentMethod.trim() || null, installments: payment.installments.map((row) => ({ label: row.label, percent: Number(row.percent) || 0, note: row.note })) }
    : { type: "full", paymentMethod: payment.paymentMethod.trim() || null });
  const updatePayment = (nextPayment) => { setPayment(nextPayment); setDirty(true); };

  /* ⭐ ใบค่าสรรพสามิต (แผนรื้อสรรพสามิต PR3): บรรทัด/ส่วนลด/VAT คิดจาก SO ต้นทางที่ server เท่านั้น — route ปฏิเสธถ้าส่งมา
     ⇒ ไม่ส่งสี่คีย์นั้น (บันทึก/ออก Rev.) · แก้บรรทัดด้วยปุ่ม "คิดใหม่จากใบสั่งขาย" */
  const quotationPayload = (extra = {}) => ({
    ...(excise ? {} : { lines: lines.map((line) => {
      const payloadLine = { ...line };
      delete payloadLine._lineKind;
      delete payloadLine._noteOpen;
      // หมายเหตุรายบรรทัดเก็บใน metadata.note — ตัดช่องว่าง/คีย์เปล่าก่อนส่ง
      const note = (payloadLine.metadata?.note || "").trim();
      payloadLine.metadata = { ...(payloadLine.metadata || {}) };
      // ลบหมายเหตุทิ้ง = ทิ้งคู่ภาษาของสินค้าไปด้วย (mig 0317)
      if (note) payloadLine.metadata.note = note;
      else { delete payloadLine.metadata.note; delete payloadLine.metadata.noteEn; delete payloadLine.metadata.noteAuto; }
      return payloadLine;
    }) }),
    quoteDate: form.quoteDate,
    validUntil: form.validUntil || null,
    paymentTerms: payment.paymentTerms,
    notes: form.notes,
    referenceNote: form.referenceNote,
    ...(excise ? {} : {
      discountType: form.discountType || null,
      discountValue: form.discountValue || 0,
      vatRate: form.vatRate,
    }),
    // ที่อยู่: ส่งแค่ "เลือกอันไหน" — ข้อความ server อ่านสดจากทะเบียนลูกค้าเอง (0203)
    billingAddressId: form.billingAddressId || null,
    shippingAddressId: form.shippingAddressId || null,
    ...(form.contactIndex === "" ? {} : { contactIndex: form.contactIndex }),
    paymentPlan: paymentPlanPayload(),
    // ชุดเงื่อนไขการค้าที่ใบนี้ตั้งต้นมาจาก — server ตรวจว่ามีจริง+เผยแพร่ก่อนตรึง
    metadata: {
      paymentPresetVersionId: payment.presetVersionId || null,
      remarksPresetVersionId: notesPresetVersionId || null,
    },
    ...extra,
  });

  const save = async (extra = {}) => {
    const paymentValidation = validatePaymentPlan(paymentPlanPayload());
    if (!paymentValidation.ok) {
      setError(paymentValidation.error);
      return false;
    }
    setBusy("save");
    setError("");
    try {
      const res = await apiFetch(`/api/sales-planning/quotations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(quotationPayload(extra)),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "บันทึกไม่สำเร็จ");
      await load();
      router.replace(`/sa/quotations/${id}`);
      setToast({ kind: "success", msg: "บันทึกใบเสนอราคาแล้ว" });
      return true;
    } catch (e) {
      setError(e.message || "บันทึกไม่สำเร็จ");
      return false;
    } finally {
      setBusy("");
    }
  };

  // ยื่นอนุมัติ (ผู้จัดทำ) — not_submitted → pending + ลงนามผู้เสนอราคา (mig 0155).
  // ต้องบันทึกก่อนเหมือนการอนุมัติ เพราะหลักฐานผูก fingerprint ของเนื้อหาที่บันทึกแล้ว
  const submitForApproval = () => {
    if (dirty) { setError("บันทึกการแก้ไขก่อนยื่นอนุมัติ"); return; }
    // บรรทัดหมวด 02-001 ยังไม่มีเลขแพ็ค = เซิร์ฟเวอร์ไม่รับยื่น ⇒ ไม่เปิดโมดัล · แถบแจ้งบอกเลขรายการและพาไปโหมดแก้
    if (!packGate.mark("submit")) { setError(""); return; }
    setConfirmState({
      title: "ยื่นอนุมัติใบเสนอราคา",
      description: `ยืนยันยื่นอนุมัติ ${quote.quoteNumber} หรือไม่`,
      detail: "การยื่นถือเป็นการลงนามของผู้เสนอราคา ระบบจะล็อกการแก้ไขและบันทึกลายเซ็นกับวันที่บนเอกสาร หากต้องแก้ก่อนอนุมัติให้ดึงกลับก่อน",
      confirmLabel: "ยื่นอนุมัติ",
      action: async () => {
        const data = await act("submit", `/api/sales-planning/quotations/${id}/submit`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}),
        });
        if (data) {
          await load();
          setToast({ kind: "success", msg: "ยื่นอนุมัติใบเสนอราคาแล้ว" });
        }
        return !!data;
      },
    });
  };

  // อนุมัติใบ (เจ้าของดีล/superuser) — pending → approved. ต้องบันทึกก่อน (ไม่ค้าง dirty)
  // เพราะ fingerprint อนุมัติจะ snapshot เนื้อหาที่บันทึกแล้ว.
  const approve = () => {
    if (dirty) { setError("บันทึกการแก้ไขก่อนอนุมัติ"); return; }
    /* ใบที่ยื่นไว้ก่อนมีช่อง "แพ็ค/เดือน": เซิร์ฟเวอร์ไม่รับอนุมัติ ⇒ บอกปุ่มที่คนนี้มีจริง — ผู้อนุมัติที่เป็นคนยื่นเองไม่มีปุ่ม
       "ตีกลับให้แก้ไข" (canRejectQuotationSubmission) จึงได้ข้อความของ "ดึงกลับมาแก้ไข" (ตัวเลือกเดียวกับ route อนุมัติ) */
    if (!packGate.mark(canWithdrawSubmission ? "approveOwn" : "approve")) { setError(""); return; }
    setConfirmState({
      ...approvalPrompt({
        title: "อนุมัติใบเสนอราคา",
        subject: `ใบเสนอราคา ${quote.quoteNumber}`,
        effects: [
          "ใบพร้อมส่งลูกค้าและออกเอกสารได้",
          "ตรึงลายเซ็นผู้อนุมัติกับ fingerprint ของเนื้อหา ณ ตอนนี้",
          "เอกสารถูกล็อก แก้ไขต่อได้เฉพาะการออก Rev. ใหม่",
        ],
        confirmLabel: "อนุมัติ",
      }),
      action: async () => {
        const data = await act("approve", `/api/sales-planning/quotations/${id}/approval`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}),
        });
        if (data) {
          await load();
          setToast({ kind: "success", msg: "อนุมัติใบเสนอราคาแล้ว" });
        }
        return !!data;
      },
    });
  };

  /* ดึงกลับมาเฉพาะ "ตัวใบ" — สถานะ/ขั้นอนุมัติ/สิทธิ์ ซึ่งเป็นสิ่งที่ปุ่มทุกตัวอ่าน
     ⚠️ **ห้ามใช้ `load()` แทน** — `load` เขียนทับ `form` กับ `lines` ด้วย ซึ่งคือร่างที่
     ผู้ใช้กำลังพิมพ์อยู่ (หน้านี้มี `useUnsavedChanges(dirty)` เฝ้าอยู่) ⇒ การรีเฟรช
     ตอนทำรายการไม่ผ่านจะกลายเป็นการกลืนงานที่ยังไม่บันทึก */
  const refreshQuote = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/sales-planning/quotations/${id}`);
      if (!res.ok) return;
      const fresh = await res.json().catch(() => null);
      if (fresh) setQuote(fresh);
    } catch { /* รีเฟรชเงียบ — ข้อความจริงที่ผู้ใช้ต้องอ่านคือ error ของ action */ }
  }, [id]);

  const act = async (label, url, opts = { method: "POST" }) => {
    setBusy(label);
    setError("");
    setErrorActionUrl("");
    try {
      const res = await apiFetch(url, opts);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "ทำรายการไม่สำเร็จ");
        setErrorActionUrl(data.accountUrl || "");
        /* ⭐ **ตีกลับ = จอไม่ตรงกับของจริงแล้ว** — route อนุมัติอ่านแถวสดแล้วตรวจสถานะ
           ซ้ำทุกครั้ง (`api/.../approval/route.js`) ⇒ "ใบนี้อนุมัติแล้ว" แปลว่ามีคนกด
           ไปก่อน ไม่ใช่ผู้ใช้กดผิด · ของเดิมปล่อยให้ปุ่มเดิมค้างอยู่ครบ คนจึงกดซ้ำ
           ได้ข้อความเดิมไปเรื่อย ๆ จนต้อง F5 เอง */
        refreshQuote();
        return null;
      }
      return data;
    } catch (e) {
      setError(e.message || "ทำรายการไม่สำเร็จ");
      return null;
    } finally {
      setBusy("");
    }
  };

  const runConfirmed = async () => {
    const action = confirmState?.action;
    if (!action) return;
    setConfirmBusy(true);
    try {
      const completed = await action();
      if (completed !== false) setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const withdrawSubmission = async () => {
    const reason = workflowForm?.reason?.trim() || "";
    if (reason.length < 10) return;
    const data = await act("withdraw", `/api/sales-planning/quotations/${id}/withdraw`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, expectedUpdatedAt: quote.updatedAt }),
    });
    if (data) {
      setWorkflowForm(null);
      await load();
      setToast({ kind: "info", msg: "ดึงกลับแล้ว ใบเสนอราคากลับเป็นฉบับร่าง" });
    }
  };

  const rejectSubmission = async () => {
    const reason = rejectForm?.reason?.trim() || "";
    if (reason.length < 10) return;
    const data = await act("reject", `/api/sales-planning/quotations/${id}/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, expectedUpdatedAt: quote.updatedAt }),
    });
    if (data) {
      setRejectForm(null);
      await load();
      setToast({ kind: "info", msg: "ตีกลับให้ผู้จัดทำแก้ไขแล้ว" });
    }
  };

  // เปิดฟอร์มหลักฐาน Won (บังคับแนบไฟล์ + วันที่เอกสาร — validate ใน dialog/route/RPC)
  const doAccept = () => setWonOpen(true);
  /* ใบค่าสรรพสามิต: ยืนยันอย่างเดียว (ไม่มีดีลให้ผูกโครงการ/แนบหลักฐาน Won ของดีล) — ขั้นถัดไปคือออก SO ค่าสรรพสามิต (PR4)
     คำบนจอ = "Won" แบบใบปกติ (มติเจ้าของ 02/11 · เดิม "ลูกค้ารับแล้ว") — ความหมายเดิม: RPC 0415 ไม่แตะดีล/FC/Actual */
  const acceptExcise = () => setConfirmState({
    title: "ปิด Won ใบเสนอราคาค่าสรรพสามิต",
    description: `ลูกค้าตอบรับ ${quote.quoteNumber} แล้ว — ปิด Won ใบนี้หรือไม่`,
    detail: "Won ของใบค่าสรรพสามิตไม่แตะดีลของลูกค้า (ไม่ขยับ FC / Actual) · ขั้นถัดไปคือออกใบสั่งขายค่าสรรพสามิต · ใบสั่งขายต้นทางย้อน/ยกเลิกไม่ได้จนกว่าจะยกเลิกใบนี้",
    confirmLabel: "Won",
    action: async () => {
      const data = await act("accept", `/api/sales-planning/quotations/${id}/accept`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}),
      });
      if (data) {
        await load();
        setToast({ kind: "success", msg: "ปิด Won ใบค่าสรรพสามิตแล้ว — ออกใบสั่งขายค่าสรรพสามิตต่อได้" });
      }
      return !!data;
    },
  });
  /* คิดบรรทัดใหม่จาก SO ต้นทาง (ราคาขายปลีก/ทะเบียนเปลี่ยน) — ได้เฉพาะร่างที่ยังไม่ยื่น · server คิดและบันทึกเอง */
  const recalcExcise = () => setConfirmState({
    title: "คิดใหม่จากใบสั่งขาย",
    description: `คิดรายการของ ${quote.quoteNumber} ใหม่จากใบสั่งขายต้นทางตอนนี้`,
    detail: "ภาษี/ชิ้นคิดจากราคาขายปลีกของสินค้า ณ ตอนนี้ · รายการเดิมของใบนี้ถูกแทนทั้งชุด",
    confirmLabel: "คิดใหม่",
    action: async () => {
      const data = await act("recalc", `/api/sales-planning/quotations/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "recalc_from_sales_order" }),
      });
      if (data) {
        await load();
        setToast({ kind: "success", msg: "คิดรายการใหม่จากใบสั่งขายแล้ว" });
      }
      return !!data;
    },
  });
  /* ⭐ แบ่งรอบ (หมวด 13 · มติ 02/11): แก้จำนวนรอบนี้ — ร่างที่ยังไม่ยื่นเท่านั้น (ด่านเดียวกับคิดใหม่) · server คิดรายการใหม่เอง */
  const saveExciseQuantities = async (exciseQuantities) => {
    const data = await act("excise-qty", `/api/sales-planning/quotations/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ exciseQuantities }),
    });
    if (!data) return false;
    setExciseQtyOpen(false);
    await load();
    setToast({ kind: "success", msg: "บันทึกจำนวนรอบนี้แล้ว — รายการคิดใหม่จากใบสั่งขาย" });
    return true;
  };
  // ย้อนการรับ = เจ้าของดีลปัจจุบัน + ผู้มีอำนาจตัดสิน (มติ 24/09) กรณีรับใบผิดก่อนมี SO — มี SO ที่ยังมีชีวิต
  // (ไม่ยกเลิก · ไม่ถูกแทนด้วย Rev.) ต้องไปทางฝั่ง SO (route/RPC บล็อกซ้ำ · 0380); เหตุผลบังคับ 10–500 ตัวอักษร
  /* ⚠️ คูณ canEditCap — เจ้าของดีล Won ที่ถูกย้ายไปตำแหน่งดูอย่างเดียว (โอนงานไม่ย้ายดีล Won) ยังเป็น ownerId
     ถ้าไม่คูณ ปุ่มจะกดได้แล้วโดน 403 ทุกครั้ง (ผู้จัดการมี salesplan:edit ครบอยู่แล้ว — ช่องนี้เพิ่งเกิดจากกิ่งเจ้าของดีล) */
  // ใบค่าสรรพสามิตย้อนการรับไม่ได้ (ยกเลิกใบแทน · route ปฏิเสธ) — ไม่วาดปุ่มเลย
  const unacceptAllowed = !excise && canEditCap && canUnacceptQuotation({ id: quote?.meId, role }, quote?.deal);
  const canUnaccept = quote?.status === "accepted" && unacceptAllowed
    && !quote.hasLiveSalesOrder;
  /* ติดด่าน = โชว์ปุ่มจางแล้วบอกเหตุ (กติกา "ปุ่มกดไม่ได้ = โชว์เสมอ") — ไม่งั้นเจ้าของดีลที่มี SO ค้างอยู่
     จะคิดว่าปุ่มหายหรือระบบพัง · คนในทีมที่ไม่ใช่เจ้าของดีลได้ชื่อคนที่ต้องส่งต่อ (แบบปุ่ม "ยื่นอนุมัติ" ของ SO) */
  const unacceptBlockedReason = excise || quote?.status !== "accepted" || canUnaccept || !canEditCap ? ""
    : !unacceptAllowed
      ? `ย้อนการรับได้เฉพาะเจ้าของดีลหรือ AE Supervisor — ส่งต่อให้ ${quote.deal?.ownerName || "เจ้าของดีล"}`
      /* ⚠️ ไม่ระบุว่าใครยกเลิก SO ได้ — ขึ้นกับสถานะ SO + งวดที่มีเงิน (salesOrderCancelNeedsReviewer) ซึ่งหน้านี้ไม่ได้โหลด
         พูดแค่ข้อเท็จจริงที่ถูกทุกกรณี: ต้องยกเลิกก่อน · ใบที่ยื่น/อนุมัติแล้วหรือมีเงินรับแล้วเป็นงานของผู้จัดการ */
      : "มีใบสั่งขายที่ยังใช้อยู่ — ต้องยกเลิก SO ก่อนจึงจะย้อนการรับได้ · SO ที่ยื่นหรืออนุมัติแล้ว หรือมีเงินรับแล้ว ต้องให้ AE Supervisor ยกเลิก";
  /* ⭐ โมดัลต้องบอกผลก่อนกด (#1223 · มติ 25/09) ⇒ ถามพรีวิว ?dryRun=1 ก่อนเปิด: ใบเสนอราคาฉบับอื่นที่การรับใบนี้ปิดไว้
     เปิดกลับเป็นอะไร (mig 0388) + ดีลยังอยู่ในโครงการเดิม ย้ายได้ที่หน้าดีล — กติกาอยู่ที่ server/lib ไม่คิดเองบนจอ
     ⚠️ พรีวิวอ่านไม่ขึ้น = แถบ error ไม่เปิดโมดัล (โมดัลที่บอกว่า "ไม่มีใบให้เปิด" ทั้งที่ไม่รู้ = โกหก) */
  const openUnaccept = async () => {
    setError("");
    const preview = await act("unaccept-preview", `/api/sales-planning/quotations/${id}/unaccept?dryRun=1`, { method: "POST" });
    if (!preview) return;
    setUnacceptForm({ reason: "", preview });
  };
  const unacceptReasonValidation = unacceptForm ? unacceptReasonError(unacceptForm.reason) : "";
  const doUnaccept = async () => {
    if (unacceptReasonValidation) return;
    const data = await act("unaccept", `/api/sales-planning/quotations/${id}/unaccept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: normalizeUnacceptReason(unacceptForm.reason) }),
    });
    if (data) {
      setUnacceptForm(null);
      await load();
      // ผลจริงจากฐาน (ใบที่ RPC เปิดคืน + FC ที่คิดใหม่) — ไม่ใช่พรีวิว
      setToast({ kind: data.forecast?.warning ? "warning" : "success", msg: quotationUnacceptToast(quote.quoteNumber, data) });
    }
  };
  /* ⭐ ออกใบสั่งขาย = **ไปหน้าฟอร์ม** ไม่ใช่ยิงสร้างทันที (มติผู้ใช้ 2026-08-24)
     เอกสารยืนยันคำสั่งซื้อ กำหนดชำระรายงวด และเงินที่ลูกค้าจ่ายมาแล้ว ถูกกรอกที่นั่น
     แล้วออกใบทีเดียว — เลขที่ใบใช้ซ้ำไม่ได้ (0241) จึงห้ามสร้างใบเปล่ารอไว้ก่อน */
  const salesOrderFormHref = `/sa/sales-orders/new?quotationId=${id}&returnTo=${encodeURIComponent(`/sa/quotations/${id}`)}`;

  /* ── ยกเลิกใบ = สิทธิ์ของผู้อนุมัติ (มติเจ้าของ 24/09 "ย้อน/ยกเลิก ให้สิทธิกับผู้ที่สามารถกดอนุมัติ") ──
     ⭐ ปุ่มโชว์ตามธง `canCancel` ที่ server คิด (canCancelQuotation ตัวเดียวกับ POST /cancel) — ไม่มีสิทธิ์ = ไม่เห็น
     ⭐ โมดัลต้องบอกผลลัพธ์ก่อนกด (#1223) ⇒ ถามพรีวิว ?dryRun=1 ก่อนเปิด: FC ฿A → ฿B · ร่างสัญญาที่ปิดตาม ·
       สัญญาที่ออกเลขแล้วที่ยังมีผล · คำร้องการเงินพร้อมเลขเอกสารที่ออกแล้ว (เตือน ไม่บล็อก)
     ⚠️ ติดด่าน (มี SO ที่ยังใช้อยู่) = แถบ error บอกเหตุ ไม่เปิดโมดัลที่กดยืนยันไม่ได้ */
  const openCancel = async () => {
    setError("");
    const preview = await act("cancel-preview", `/api/sales-planning/quotations/${id}/cancel?dryRun=1`, { method: "POST" });
    if (!preview) return;
    if (preview.blocked) { setError(preview.blocked); return; }
    setCancelForm({ reason: "", preview });
  };
  const cancelReasonValidation = cancelForm ? unacceptReasonError(cancelForm.reason) : "";
  const doCancel = async () => {
    if (cancelReasonValidation) return;
    const data = await act("cancel", `/api/sales-planning/quotations/${id}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // ⚠️ updatedAt ดิบจาก GET — ห้าม normalize (documentConcurrency.js: ไมโครวินาทีหายแล้วไม่มีวันตรง)
      body: JSON.stringify({ reason: normalizeUnacceptReason(cancelForm.reason), expectedUpdatedAt: quote.updatedAt }),
    });
    if (data) {
      setCancelForm(null);
      await load();
      setToast({ kind: data.forecast?.warning ? "warning" : "success", msg: quotationCancelToast(quote.quoteNumber, data.forecast) });
    }
  };

  const doDelete = () => {
    const elevatedDelete = quote.status !== "draft";
    setConfirmState({
      title: elevatedDelete ? "ลบใบเสนอราคา (สิทธิ์ผู้ดูแลระบบ)" : "ลบใบเสนอราคาฉบับร่าง",
      description: `ต้องการลบ ${quote.quoteNumber} ใช่หรือไม่`,
      detail: elevatedDelete ? "ใบนี้ไม่ใช่ฉบับร่าง การลบด้วยสิทธิ์ผู้ดูแลระบบจะลบหลักฐานการค้าและไม่สามารถเรียกคืนจากหน้าจอนี้ได้" : "ใบเสนอราคาฉบับนี้จะถูกลบและไม่สามารถเรียกคืนจากหน้าจอนี้ได้",
      confirmLabel: elevatedDelete ? "ยืนยันลบใบเสนอราคา" : "ลบฉบับร่าง",
      tone: "danger",
      action: async () => {
        // admin: ใบ accepted โดนบล็อก → deleteWithForce จะพรีวิว Sale Order + ถามยืนยันบังคับลบ
        setBusy("delete");
        setError("");
        try {
          const result = await deleteWithForce(`/api/sales-planning/quotations/${id}`, { isAdmin: role === "admin" });
          if (!result.ok) return false;
          router.push("/sa/quotations");
          return true;
        } catch (e) {
          setError(e.message || "ลบใบเสนอราคาไม่สำเร็จ");
          return false;
        } finally {
          setBusy("");
        }
      },
    });
  };

  const saveAsRevision = async () => {
    const revisionReason = revisionForm?.reason?.trim() || "";
    if (revisionReason.length < 10) return false;
    const paymentValidation = validatePaymentPlan(paymentPlanPayload());
    if (!paymentValidation.ok) {
      setError(paymentValidation.error);
      return false;
    }
    setBusy("revise");
    setError("");
    try {
      const res = await apiFetch(`/api/sales-planning/quotations/${id}/revise`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(quotationPayload({
          metadata: {
            paymentPresetVersionId: payment.presetVersionId || null,
            remarksPresetVersionId: notesPresetVersionId || null,
            revisionReason,
          },
        })),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "ออก Rev. ไม่สำเร็จ");
      setDirty(false);
      setRevisionForm(null);
      setToast({ kind: "success", msg: `สร้าง Revision ${data.quoteNumber || ""} แล้ว` });
      router.push(`/sa/quotations/${data.id}`);
      return true;
    } catch (e) {
      setError(e.message || "ออก Rev. ไม่สำเร็จ");
      return false;
    } finally {
      setBusy("");
    }
  };
  const doPrint = async () => {
    const printWindow = prepareQuotePrintWindow();
    if (!printWindow) return;
    try {
      if (dirty && editable) {
        printWindow.close();
        setError("กรุณาบันทึกการแก้ไขก่อนออกเอกสาร");
        return;
      }
      const res = await apiFetch(`/api/sales-planning/quotations/${id}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "ไม่สามารถโหลดข้อมูลใบเสนอราคาได้");
      await openQuotePrintWindowPreferIssued(data, printWindow);
    } catch (error) {
      showQuotePrintError(printWindow, error.message);
    }
  };
  const leaveEditMode = () => {
    const leave = async () => {
      if (dirty) await load();
      router.replace(`/sa/quotations/${id}`);
      return true;
    };
    if (!dirty) {
      leave();
      return;
    }
    setConfirmState({
      title: "ยกเลิกการแก้ไข",
      description: "ต้องการทิ้งข้อมูลที่ยังไม่ได้บันทึกหรือไม่",
      detail: "การเปลี่ยนแปลงในหน้านี้จะไม่ถูกบันทึก",
      confirmLabel: "ทิ้งการเปลี่ยนแปลง",
      tone: "danger",
      action: leave,
    });
  };

  const dealType = quote?.deal ? dealTypeOf(quote.deal) : null;

  const statusMeta = {
    draft: { label: "ฉบับร่าง", color: "var(--text-3)" },
    // sent = "อนุมัติแล้ว" (มติผู้ใช้ 2026-08-17) — ดูเหตุผลที่ QUOTE_STATUS_LABELS
    sent: { label: "อนุมัติแล้ว", color: "var(--blue)" },
    accepted: { label: "Won", color: "var(--green)" },
    rejected: { label: "ถูกปฏิเสธ", color: "var(--red)" },
    cancelled: { label: "ยกเลิก", color: "var(--red)" },
    revised: { label: "มีฉบับแก้ไขใหม่", color: "var(--amber)" },
    closed: { label: "ปิด (ดีลจบด้วยใบอื่น)", color: "var(--text-3)" },
  }[quote?.status] || { label: naText(quote?.status), color: "var(--text-3)" };
  const approvalWorkflowIndex = ["approved", "not_required"].includes(quote?.approvalStatus)
    ? 3
    : awaitingApproval
      ? 1
      : 0;
  // ใบยกเลิก = รางจางทั้งเส้น (แพตเทิร์นเดียวกับใบสั่งขาย/คำร้อง) — ไม่บอก "รออนุมัติ" บนใบที่ตายแล้ว
  const approvalWorkflowSteps = quote?.approvalStatus === "not_required"
    ? [{ id: "legacy", label: "เอกสารเดิม", hint: "ออกก่อนระบบอนุมัติ — แก้ไขผ่าน Rev.", state: isCancelled ? "cancelled" : "done" }]
    : workflowStepsFromIndex([
        // รางนี้คือที่เดียวที่บอกว่า "ใครทำอะไรกับใบนี้" — ใบไม่มีบล็อกผู้รับผิดชอบแล้ว
        // (มติผู้ใช้ 2026-08-18) · ผู้จัดทำ = คนที่กดยื่น = ขั้นถัดไป ไม่ใช่คนเปิดร่าง
        { id: "prepare", label: "เปิดร่าง", hint: quote?.createdByName || "ผู้เปิดร่าง" },
        { id: "submit", label: "ผู้จัดทำยื่นอนุมัติ", hint: quote?.approvalRequestedByName || "รอผู้จัดทำ" },
        { id: "approve", label: "เจ้าของดีลอนุมัติ", hint: quote?.approvedByName || "รออนุมัติ" },
      ], approvalWorkflowIndex, isCancelled);
  const controlDescription = isCancelled
    ? "ยกเลิกแล้ว — ใช้อ้างอิงและพิมพ์ซ้ำ (ลายน้ำ “ยกเลิก”) เท่านั้น · จะเสนอใหม่ให้สร้างใบเสนอราคาใหม่จากดีล"
    : needsSubmit
    ? "บันทึกข้อมูลให้เรียบร้อย แล้วจึงยื่นอนุมัติ"
    : awaitingApproval
      ? "ยื่นอนุมัติแล้ว เอกสารถูกล็อกจนกว่าจะดึงกลับหรือได้รับอนุมัติ"
      : quote?.approvalStatus === "approved"
        ? "อนุมัติแล้ว — ส่งให้ลูกค้าได้ รอลูกค้าตอบรับแล้วปิด Won · หากต้องแก้ไขให้ออก Rev. ใหม่"
        : "เอกสารฉบับเดิมที่ออกก่อนระบบอนุมัติ — แก้ทับฉบับเดิมไม่ได้ หากต้องแก้ไขให้ออก Rev. ใหม่";
  const primaryAction = editable
    ? {
        id: "save",
        kind: "save",
        label: ["save", "revise"].includes(busy) ? "กำลังบันทึก…" : "บันทึก",
        disabled: !dirty,
        disabledReason: !dirty ? "ยังไม่มีข้อมูลที่เปลี่ยนแปลง" : undefined,
        onClick: () => {
          // ช่อง "แพ็ค/เดือน" ยังค้าง = ไม่เปิดโมดัล ไม่ส่งคำขอ (แถวที่ค้างแดง + เลื่อนไปช่องแรก)
          if (!packGate.mark()) { setError(""); return; }
          /* ใบเก่าที่กำลังแยกจำนวนเดิมเป็น แพ็ค × เดือน: โมดัลบอกผลต่อยอดรวมทั้งสิ้นก่อนกด (เท่าเดิม / เปลี่ยนจาก–เป็น)
             · เซิร์ฟเวอร์คิดราคาใหม่จากทะเบียนตอนบันทึก ⇒ มีแถวที่ราคาในทะเบียนขยับ **หรือจอไม่รู้ราคาทะเบียนของสินค้าบนแถว**
               (สินค้าไม่อยู่ในลิสต์ — เพิ่งถูกแก้จึงรออนุมัติ) = จอสัญญายอดไม่ได้ ⇒ ไม่มีประโยคนี้ (`masterPriceUncertain` · รีวิว 09/10) */
          const totalNote = resplitTotalNote({
            storedLines: quote.lines,
            products,
            storedTotal: quote.totalAmount,
            nextTotal: totals.totalAmount,
            priceUncertain: lines.some((line) => masterPriceUncertain(products.find((item) => item.id === line.productId) || null, line)),
          });
          setConfirmState({
            title: "บันทึกใบเสนอราคา",
            description: `ยืนยันบันทึกการแก้ไข ${quote.quoteNumber} หรือไม่`,
            detail: ["ระบบจะอัปเดตข้อมูลฉบับร่างปัจจุบัน", totalNote].filter(Boolean).join(" · "),
            confirmLabel: "บันทึก",
            action: save,
          });
        },
      }
    : needsSubmit && canEditDocument
      ? {
          id: "submit",
          kind: "submit",
          label: "ยื่นอนุมัติ",
          disabled: dirty,
          disabledReason: dirty ? "บันทึกการแก้ไขก่อนยื่นอนุมัติ" : undefined,
          onClick: submitForApproval,
        }
      : awaitingApproval && quote?.canApprove && ["draft", "sent", "rejected"].includes(quote?.status)
        ? {
            id: "approve",
            kind: "approve",
            label: "อนุมัติ",
            disabled: dirty,
            disabledReason: dirty ? "บันทึกการแก้ไขก่อนอนุมัติ" : undefined,
            onClick: approve,
          }
        // อนุมัติแล้ว = ถือว่าส่งลูกค้าแล้ว (mig 0165) → ขั้นถัดไปคือรอลูกค้าตอบรับแล้วปิด Won
        // เดิมใบที่อนุมัติแล้วไม่มีปุ่มหลักเลย เหลือปุ่ม outline 5 ปุ่มเท่ากันหมด
        : canCloseWon
          ? {
              id: "won",
              kind: "approve",
              // ใบค่าสรรพสามิตไม่มีดีล — Won ของใบนี้ไม่แตะดีล/FC (RPC 0415) · คำเดียวกับใบปกติ (มติ 02/11)
              label: "Won",
              disabled: dirty,
              disabledReason: dirty ? "บันทึกการแก้ไขก่อนปิด Won" : undefined,
              title: excise ? "ปิด Won ใบค่าสรรพสามิต (ไม่แตะดีลของลูกค้า)" : "ปิด Won ผ่านใบเสนอราคานี้",
              onClick: excise ? acceptExcise : doAccept,
            }
          : null;
  const secondaryActions = [
    {
      id: "edit",
      kind: "edit",
      label: "แก้ไขข้อมูล",
      variant: "outline",
      visible: canEditDocument && !editMode,
      href: `/sa/quotations/${id}?edit=1`,
    },
    { id: "leave-edit", kind: "cancel", label: "ยกเลิกแก้ไข", variant: "ghost", visible: editable, onClick: leaveEditMode },
    {
      // ใบค่าสรรพสามิต: แก้รายการได้ทางเดียว — คิดใหม่จาก SO ต้นทาง (ร่างที่ยังไม่ยื่น · route ตรวจซ้ำ)
      id: "excise-recalc",
      kind: "reedit",
      label: "คิดใหม่จากใบสั่งขาย",
      variant: "outline",
      visible: excise && canEditDocument && !editMode && quote?.approvalStatus === "not_submitted",
      onClick: recalcExcise,
    },
    {
      // แบ่งรอบ: แก้จำนวนรอบนี้ (ร่างที่ยังไม่ยื่น) — ตารางตัวเดียวกับหน้าออกใบ
      id: "excise-quantities",
      kind: "reedit",
      label: "แก้จำนวนรอบนี้",
      variant: "outline",
      visible: excise && canEditDocument && !editMode && quote?.approvalStatus === "not_submitted" && !!quote?.exciseRound?.rows?.length,
      onClick: () => { setError(""); setExciseQtyOpen(true); },
    },
    {
      id: "withdraw",
      kind: "withdraw",
      variant: "outline",
      visible: canWithdrawSubmission && !editMode,
      onClick: () => { setError(""); setWorkflowForm({ reason: "" }); },
    },
    {
      id: "reject",
      kind: "reject",
      label: "ตีกลับให้แก้ไข",
      variant: "outline",
      visible: canRejectSubmission && !editMode,
      onClick: () => { setError(""); setRejectForm({ reason: "" }); },
    },
    {
      id: "revise",
      kind: "revise",
      variant: "outline",
      visible: canReviseDocument && !editMode,
      disabled: !!reviseBlocker,
      disabledReason: reviseBlocker || undefined,
      onClick: () => { setError(""); setRevisionForm({ reason: "" }); },
    },
    // "ส่งให้ลูกค้า" ถูกถอดออก (mig 0165): การอนุมัติตั้ง status='sent' ให้เองแล้ว —
    // ปุ่มเดิมไม่ได้ส่งอีเมลหรือแจ้งเตือนอะไร แค่เปลี่ยนตัวอักษรบนป้ายสถานะ
    // Won ย้ายขึ้นไปเป็นปุ่มหลักของใบที่อนุมัติแล้ว (ดู primaryAction ด้านบน)
    { id: "print", kind: "print", label: "ออกเอกสาร", variant: "ghost", visible: !editMode, onClick: doPrint },
    {
      /* ⭐ ออกสัญญาจากใบนี้ (mig 0278) — ทางลัดจากใบที่ "อนุมัติแล้ว" ซึ่งเป็นด่านของสัญญาพอดี
         ⚠️ ไม่ตรวจชนิดสัญญาที่นี่ — โมดัลถามด่านตัวเดียวกับ API แล้วบอกเหตุผลถ้าออกไม่ได้
            (ดีลที่ยังไม่ระบุสายธุรกิจ ฯลฯ) · ซ่อนปุ่มเงียบ ๆ = คนถามว่าปุ่มอยู่ไหน */
      id: "contract",
      kind: "goto",
      label: "ออกสัญญาจากใบนี้",
      variant: "outline",
      // ใบยกเลิกออกสัญญาไม่ได้ (contracts.js ตัด 'cancelled' อยู่แล้ว) — ซ่อนแทนการชวนเข้าทางตัน
      visible: quote?.approvalStatus === "approved" && !isCancelled && !editMode && canEditCap,
      onClick: () => setContractOpen(true),
    },
    {
      /* ⭐ ขอเอกสารบัญชีจากใบนี้ (PR-2 · มติเจ้าของ 28/10/2026 ข้อ 4) — ปุ่มรวม: ไม่เติมงวด เลือกงวด/ไม่ระบุในฟอร์ม
         (ปุ่มรายงวดอยู่ใต้ตารางงวด) · ด่านเดียวกับ POST: ใบอนุมัติแล้ว ยอด > 0 ไม่ยกเลิก (`billingQuotationError`) ·
         ใบที่ติดด่านไม่โชว์ปุ่ม (ไม่ใช่ปุ่มจาง) — คนที่ไม่มีอะไรให้ขอไม่ต้องเห็นทางเข้า */
      id: "billing-request",
      kind: "goto",
      label: "ขอเอกสารบัญชี",
      variant: "outline",
      visible: !!quote && !billingQuotationError(quote) && !editMode && canOpenRequest,
      href: quote ? quotationBillingRequestHref(quote) : undefined,
    },
    {
      id: "download",
      kind: "download",
      label: "ดาวน์โหลด PDF",
      variant: "ghost",
      // !editMode เหมือนปุ่มอื่นทั้งลิสต์ — เดิมตกหล่นปุ่มเดียว เข้าโหมดแก้ไขแล้วเหลือปุ่มนี้ลอย
      // ใบยกเลิก: PDF ฉบับตรึงล่าสุดตอบ 409 (ไม่มีลายน้ำ) ⇒ ซ่อน · "ออกเอกสาร" ยังพิมพ์สดพร้อมลายน้ำ "ยกเลิก"
      visible: quote?.approvalStatus === "approved" && !isCancelled && !editMode,
      href: quote ? `/api/sales-planning/quotations/${quote.id}/issued/pdf?render=latest` : undefined,
      external: true,
    },
  ];
  const dangerActions = [
    {
      id: "delete",
      kind: "delete",
      label: "ลบใบเสนอราคา",
      visible: canDeleteDocument && !editMode,
      onClick: doDelete,
    },
    {
      id: "unaccept",
      kind: "reject",
      label: "ย้อนการรับ",
      visible: (canUnaccept || !!unacceptBlockedReason) && !editMode,
      disabled: !canUnaccept,
      disabledReason: unacceptBlockedReason || undefined,
      title: "ย้อนการรับใบเสนอราคา (เจ้าของดีล/AE Supervisor)",
      onClick: openUnaccept,
    },
    {
      id: "cancel",
      kind: "cancel",
      label: "ยกเลิกใบ",
      visible: !!quote?.canCancel && !editMode,
      title: "ยกเลิกใบเสนอราคาถาวร (ผู้อนุมัติของใบ)",
      onClick: openCancel,
    },
  ];

  return (
    <Workspace
      back={{ href: "/sa/quotations", label: "กลับหน้าใบเสนอราคา" }}
      hideHeader
    >
      {error && (
        <StatusNotice
          tone="error"
          action={errorActionUrl ? <Link href={errorActionUrl} className="btn ghost sm">ไปบัญชีของฉัน</Link> : null}
        >
          {error}
        </StatusNotice>
      )}

      {/* ข้อค้างของช่อง "แพ็ค/เดือน" หลังกด บันทึก / ยื่นอนุมัติ / อนุมัติ — แถบแยกจาก `error` เพราะข้อความคิดสดจากบรรทัดปัจจุบัน
          (แก้หรือลบแถวแล้วเลขรายการตามทัน · แก้ครบแล้วหายเอง) · กดยื่นจากโหมดอ่าน = แนบทางเข้าโหมดแก้ ป้ายเดียวกับปุ่ม "แก้ไขข้อมูล" */}
      {packGate.notice && (
        <div {...PACK_GATE_NOTICE_PROPS}>
          <StatusNotice
            tone="error"
            action={packGate.notice.action === "submit" && canEditDocument
              ? <Button as={Link} href={`/sa/quotations/${id}?edit=1`} variant="quiet" size="sm">แก้ไขข้อมูล</Button>
              : null}
          >
            {packGate.notice.text}
          </StatusNotice>
        </div>
      )}

      {/* ตีกลับแล้ว = ผู้จัดทำต้องรู้ว่าต้องแก้อะไร ก่อนจะยื่นใหม่ (mig 0164) —
          trigger ล้างเหตุผลให้เองเมื่อยื่นซ้ำ กล่องนี้จึงหายไปเองไม่ต้องมีปุ่มปิด */}
      {rejectionNotice && (
        <StatusNotice tone="error">
          <strong>ตีกลับโดย {rejectionNotice.byName}</strong>
          {rejectionNotice.at ? ` · ${fmtDate(rejectionNotice.at)}` : ""}
          <div style={{ marginTop: 4 }}>{rejectionNotice.reason}</div>
        </StatusNotice>
      )}

      {/* ใบยกเลิก (มติ 24/09) — ใคร เมื่อไร ทำไม จาก metadata.cancel · ใบที่ยกเลิกผ่านการย้อน Won ของ SO
          (0116) ไม่มีรายละเอียด ⇒ บอกแค่ว่ายกเลิกแล้ว ไม่เดาชื่อคน */}
      {cancelRecord && (
        <StatusNotice
          tone="neutral"
          title={`${cancelRecord.byName ? `ยกเลิกถาวรโดย ${cancelRecord.byName}` : "ใบนี้ถูกยกเลิกถาวร"}${cancelRecord.at ? ` · ${fmtDate(cancelRecord.at)}` : ""}`}
        >
          {`${cancelRecord.reason ? `เหตุผล: ${cancelRecord.reason} · ` : ""}แก้ไข ออก Rev. หรือปิด Won จากใบนี้ไม่ได้ — จะเสนอใหม่ให้สร้างใบเสนอราคาใหม่จากดีล`}
        </StatusNotice>
      )}

      {quote && (
        <div className={styles.detailLayout}>
          <div className={styles.documentColumn}>
          <SalesDetailOverview
            eyebrow="FM-SA-01 · QUOTATION"
            title={quote.quoteNumber}
            /* รหัส AR นำหน้าชื่อลูกค้า (มติผู้ใช้ 2026-08-21) — อ่านสดจากทะเบียนที่หน้านี้
               โหลดไว้อยู่แล้วสำหรับที่อยู่เอกสาร ไม่ใช่ค่าที่ประทับไว้ในใบ
               ใบค่าสรรพสามิต (ไม่มีดีล): "ค่าสรรพสามิต · ดีลต้นทาง …" คำเดียวกับทะเบียน (exciseListRow · มติ 29/10) — เดิมขึ้น "โครงการ ไม่ระบุ · ดีล ไม่ระบุ"
               ⭐ งวด P3b-3 ยุบโครงการ (17/11/2026): ถอดช่วง "โครงการ …" — ดีลคือหน่วยเดียว · ขึ้นรหัสดีลนำหน้าชื่อแทน
               (ช่องเดียวกับ "เลขที่โครงการ" บนกระดาษ = รหัสดีล · `quotationProjectCode`) */
            description={excise
              ? `${customerHeadline(quote.customerName, customer?.arCode) || "ไม่ระบุลูกค้า"} · ${EXCISE_LIST_LABEL} · ดีลต้นทาง ${naText(quote.sourceDeal?.title)}`
              : `${customerHeadline(quote.customerName, customer?.arCode) || "ไม่ระบุลูกค้า"} · ดีล ${[quote.deal?.code, quote.deal?.title].filter(Boolean).join(" ") || "ไม่ระบุ"}`}
            badges={<><SalesStateBadge label={statusMeta.label} color={statusMeta.color} />{quote.revisionNo > 0 ? <span className="ui-badge">Revision {quote.revisionNo}</span> : null}</>}
            facts={[
              { icon: CalendarDays, label: "วันที่ออกใบ", value: form.quoteDate ? fmtDate(form.quoteDate) : NA },
              { icon: CalendarDays, label: "ยืนราคาถึง", ...validityFact(quote, form.validUntil, todayIso) },
              { icon: CircleDollarSign, label: "ภาษี", value: form.vatRate > 0 ? `+ VAT ${form.vatRate}%` : "รวม VAT แล้ว" },
              { icon: Package, label: "รายการ", value: `${lines.length} รายการ` },
            ]}
          >
            <span>ประเภทดีล: {dealType} · {DEAL_TYPE_LABELS[dealType]}</span>
          </SalesDetailOverview>

          {/* ข้อมูลลูกค้าที่แช่แข็งบนใบ (Q3) — อ่านอย่างเดียว แก้ที่ฐานข้อมูลลูกค้า
              ยกเว้น "ใช้ที่อยู่ไหน" ซึ่งเป็นข้อมูลของเอกสารเอง เลือกใหม่ได้ตราบใบยังเป็น
              ร่างที่ยังไม่ยื่นอนุมัติ (editable) — เปลี่ยนแล้วต้องกดบันทึกเหมือนช่องอื่น */}
          {(quote.billingAddress || quote.contactName || quote.shippingAddress || editable) && (
            <section className={`${styles.card} ${styles.customerCard}`}>
              <div className={styles.sectionHeading}>
                <UserRound size={17} aria-hidden="true" />
                <h2>ข้อมูลลูกค้าในเอกสาร</h2>
                <div className="spacer" />
                {quote.customerId && (
                  <Link href={`/database/customers/${quote.customerId}`} className="btn ghost sm" target="_blank">
                    <ExternalLink size={13} aria-hidden="true" /> แก้ที่ฐานข้อมูลลูกค้า
                  </Link>
                )}
              </div>
              {/* ชื่อลูกค้าอยู่นอก component เพราะเป็นของ "ใบ" ไม่ใช่ช่องที่เลือกได้
                  (หน้าสร้างยังไม่มีใบ จึงไม่มีบรรทัดนี้) */}
              <div className={styles.infoBlock}><UserRound size={16} /><span><small>ลูกค้า</small>{naText(quote.customerName)}</span></div>
              <QuotationCustomerFields
                mode="edit"
                editable={editable}
                customer={customer}
                value={{
                  billingAddressId: form.billingAddressId,
                  shippingAddressId: form.shippingAddressId,
                  contactIndex: form.contactIndex,
                }}
                picked={pickedAddresses}
                snapshot={quote}
                onChange={setF}
              />
            </section>
          )}

          {/* หัวใบ */}
          <section className={`${styles.card} ${styles.documentMeta}`}>
            <label>วันที่ออกใบ
              <DateInput className={styles.documentDateInput} value={form.quoteDate} disabled={!editable} onChange={(value) => setF({ quoteDate: value, validUntil: addValidityDays(value, form.validityDays) })} />
            </label>
            <label>ยืนราคาถึง
              <DateInput className={styles.documentDateInput} value={form.validUntil || ""} min={form.quoteDate || undefined} disabled={!editable} onChange={(value) => setF({ validUntil: value, validityDays: validityDaysBetween(form.quoteDate, value) })} />
            </label>
            <label>กำหนดยืนราคา (จำนวนวัน)
              <input type="number" min="1" step="1" className={`premium-input ${styles.documentDateInput}`} value={form.validityDays} disabled={!editable} onChange={(event) => {
                const validityDays = event.target.value;
                setF({ validityDays, validUntil: addValidityDays(form.quoteDate, validityDays) });
              }} />
            </label>
            {/* เอกสารอ้างอิง (mig 0267) — ข้อความอิสระ ขึ้นเป็นแถวหนึ่งในบล็อกอ้างอิงบน
                เอกสาร · บรรทัดเดียวโดยเจตนา: เอกสารเรนเดอร์เป็นแถว label/value แถวเดียว
                ช่องหลายบรรทัดจะสัญญาสิ่งที่เอกสารทำไม่ได้ */}
            <label className={styles.referenceField}>เอกสารอ้างอิง
              <Input
                value={form.referenceNote || ""}
                disabled={!editable}
                placeholder="เช่น อ้างถึง PO-1234 ลว. 5 ส.ค. 69"
                onChange={(event) => setF({ referenceNote: event.target.value })}
              />
            </label>
            {/* ⚠️ ภาษาเอกสาร (IS-26080005) **ไม่ได้อยู่ในฟอร์มนี้** — อยู่ที่แถบเครื่องมือ
                ของหน้าพรีวิว/พิมพ์ (มติผู้ใช้ 2026-08-12: คนนึกถึงภาษาตอนกำลังจะส่งเอกสาร
                ไม่ใช่ตอนกรอกหัวใบ) · สวิตช์ตรงนั้นสลับมุมมองแล้วบันทึกกลับลงใบเอง
                ห้ามเพิ่มช่องซ้ำที่นี่ — สองที่เมื่อไรก็เพี้ยนหากันเมื่อนั้น */}
          </section>

          {/* รายการ */}
          <section className={styles.card}>
            <div className={styles.sectionHeading}>
              <Package size={17} aria-hidden="true" />
              <h2>รายการสินค้า/บริการ</h2>
              {excise ? (
                <span className={styles.exciseNote}>{EXCISE_STATUS_NOTE} · รายการคิดจากใบสั่งขายต้นทาง แก้ได้แค่จำนวนของรอบนี้</span>
              ) : null}
              {editable && !excise && (
                <div className={styles.lineActions}>
                  <button type="button" className="btn btn-primary sm" onClick={addProductLine}><Plus size={13} aria-hidden="true" /> เพิ่มสินค้า</button>
                  <button type="button" className="btn ghost sm" onClick={addLine}><Plus size={13} aria-hidden="true" /> เพิ่มรายการเอง</button>
                </div>
              )}
            </div>
            {/* แบ่งรอบ: สั่ง · ออกรอบอื่น · รอบนี้ · คงเหลือหลังรอบนี้ (อ่านอย่างเดียว — แก้ด้วยปุ่ม "แก้จำนวนรอบนี้") */}
            {excise && quote?.exciseRound?.rows?.length ? (
              <div className={styles.exciseRound}>
                <p className={styles.exciseRoundTitle}>
                  {quote.exciseRound.round ? `รอบที่ ${quote.exciseRound.round} ของใบสั่งขายต้นทาง` : "จำนวนของใบนี้เทียบใบสั่งขายต้นทาง"}
                </p>
                <ExciseRoundQuantities
                  rows={quote.exciseRound.rows}
                  values={Object.fromEntries(roundQuantitiesOf(quote.lines))}
                />
              </div>
            ) : null}
            <QuotationLineItems
              lines={lines}
              onChange={updateLines}
              editable={editable && !excise}
              products={products}
              discountType={form.discountType}
              discountValue={form.discountValue}
              vatRate={form.vatRate}
              onDiscountChange={({ type, value }) => setF({ discountType: type, discountValue: value })}
              onVatRateChange={(rate) => setF({ vatRate: rate })}
              packErrorsShown={packGate.errorsShown}
              storedLines={quote?.lines}
            />
          </section>

          {/* งวดการชำระ — แยกจากเทมเพลตและเงื่อนไขการชำระ */}
          <section className={styles.card}>
            <QuotationInstallments
              value={payment}
              onChange={updatePayment}
              totalAmount={packPending ? null : totals.totalAmount}
              disabled={!editable}
            />
            {/* ⭐ เอกสารบัญชีตามงวด (PR-2 · มติเจ้าของ 28/10/2026) — เฉพาะใบที่ขอเอกสารได้ (ด่านเดียวกับ POST: billingQuotationError)
                และไม่อยู่ในโหมดแก้ (แผนข้างบนยังขยับได้ระหว่างแก้ ⇒ ปุ่มรายงวดชี้ของที่ยังไม่บันทึก)
                ⭐ ใบที่ถูกปิดตอนรับใบอื่น / มี Rev. ใหม่ (มติ 16/11): โชว์คำร้องเดิมแบบอ่านอย่างเดียว — ไม่มีปุ่มขอใหม่ */}
            {quote && billingView.visible && !editMode ? (
              <QuotationBillingRequests quotation={quote} canRequest={canOpenRequest && !billingView.locked} lockedReason={billingView.locked} />
            ) : null}
          </section>

          {/* เงื่อนไขการชำระ — เทมเพลตเติมเฉพาะวิธีและข้อความ */}
          <section className={styles.card}>
            <QuotationPaymentTerms
              value={payment}
              onChange={updatePayment}
              disabled={!editable}
            />
          </section>

          {/* หมายเหตุ — การ์ดตัวเดียวกับหน้าสร้างใบ (กฎ AGENTS.md) */}
          <section className={styles.card}>
            <QuotationNotes
              value={form.notes}
              onChange={(next) => setF({ notes: next })}
              presetVersionId={notesPresetVersionId}
              onPresetVersionIdChange={(next) => { setNotesPresetVersionId(next); setDirty(true); }}
              disabled={!editable}
            />
          </section>

          {/* ใบไม่มีเธรดของตัวเองแล้ว (มติผู้ใช้ 2026-08-04) — ความเคลื่อนไหวของใบ
              ทุกอย่างไปอยู่ในเธรดของ **ดีลแม่** ที่เดียว (และไหลต่อขึ้นหน้าโครงการ)
              เหตุผลเต็มใน lib/sales/documentUpdates.js */}

          </div>

          <ContextualRightRail className={styles.sidebar} label="สรุปและจัดการใบเสนอราคา">
            <DocumentSummaryCard
              title="ยอดสุทธิใบเสนอราคา"
              total={packPending ? NA : money(totals.totalAmount)}
              status={statusMeta.label}
              statusColor={statusMeta.color}
              rows={[
                { id: "subtotal", label: "รวมรายการ", value: packPending ? NA : money(totals.subtotal) },
                { id: "discount", label: "ส่วนลด", value: !packPending && totals.discountAmount > 0 ? `-${money(totals.discountAmount)}` : NA },
                /* ⭐ "รวม VAT แล้ว" แตกเป็น มูลค่าก่อน VAT + VAT 7% (รวมในราคาแล้ว) · บวก VAT = แถวเดิม (มติเจ้าของ 03/12/2026) */
                ...vatSummaryRows({ vatRate: form.vatRate || 0, ...totals }, packPending ? () => NA : money, { vatLabel: `VAT ${form.vatRate}%` }),
              ]}
            />

            <DocumentControlCard
              status={statusMeta.label}
              statusColor={statusMeta.color}
              statusDescription={controlDescription}
              workflowSteps={approvalWorkflowSteps}
              primaryAction={primaryAction}
              secondaryActions={secondaryActions}
              dangerActions={dangerActions}
              busy={!!busy}
              notices={<>
                {editable ? <SaveStatus status={error ? "error" : ["save", "revise"].includes(busy) ? "saving" : dirty ? "dirty" : "saved"} /> : null}
                {needsSubmit ? <span className="ui-badge" style={{ color: "var(--text-2)" }}>รอผู้จัดทำยื่นอนุมัติ</span> : null}
                {awaitingApproval ? <span className="ui-badge ui-badge-warn">รอเจ้าของดีลอนุมัติ{quote.approvalRequestedByName ? ` · ยื่นโดย ${quote.approvalRequestedByName}` : ""}</span> : null}
                {quote.approvalStatus === "approved" && quote.approvedByName ? <span className="ui-badge" style={{ color: "var(--green)", background: "var(--green-soft)" }}>อนุมัติโดย {quote.approvedByName}</span> : null}
              </>}
              evidence={<>
                {(quote.proposerSignatureEvidenceId || quote.signatureEvidenceId) ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {quote.proposerSignatureEvidenceId ? <span className="ui-badge" style={{ color: "var(--teal)" }}>ลงนามผู้เสนอราคาแล้ว</span> : null}
                    {quote.signatureEvidenceId ? <span className="ui-badge" style={{ color: "var(--green)" }}>บันทึกหลักฐานลายเซ็นแล้ว</span> : null}
                  </div>
                ) : null}
                <SignatureReadyNotice
                  active={["draft", "sent", "rejected"].includes(quote.status)
                    && ((needsSubmit && canEditDocument) || (awaitingApproval && !!quote.canApprove))}
                  docLabel="ใบเสนอราคานี้"
                />
              </>}
            />

            {excise && quote.metadata?.exciseSource ? (
              <RelatedDocumentCard
                icon={ClipboardList}
                eyebrow="SOURCE SALES ORDER"
                title={`ค่าภาษีสรรพสามิตของ ${quote.metadata.exciseSource.orderNumber || "ใบสั่งขาย"}`}
                meta={EXCISE_STATUS_NOTE}
                actions={<Button as={Link} href={`/sa/sales-orders/${encodeURIComponent(quote.sourceSalesOrderId)}`} size="sm" variant="ghost">เปิด SO ต้นทาง <ExternalLink size={13} /></Button>}
              >
                {[quote.metadata.exciseSource.quoteNumber, quote.sourceDeal?.title].filter(Boolean).join(" · ") || NA}
              </RelatedDocumentCard>
            ) : null}

            {quote.deal ? (
              <RelatedDocumentCard
                icon={Building2}
                eyebrow="RELATED DEAL"
                title={quote.deal.title || "ดีลที่เกี่ยวข้อง"}
                meta="เอกสารต้นทางของใบเสนอราคา"
                actions={<Link href={`/sa/deals/${quote.deal.id}`} className="btn ghost sm">เปิดดีล <ExternalLink size={13} /></Link>}
              >
                {/* (เดิม "โครงการ …" — ถอดในงวด P3b-3 ยุบโครงการ) */}
                รหัสดีล {quote.deal.code || "ไม่ระบุ"}
              </RelatedDocumentCard>
            ) : null}

            {/* หลักฐานการปิด Won (mig 0102) — โชว์บนใบที่ accept แล้ว */}
            {quote.status === "accepted" && Array.isArray(quote.wonAttachments) && quote.wonAttachments.length > 0 && (
              <section className={styles.card}>
                <div className={styles.sectionHeading}>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <h2>หลักฐานการปิด Won</h2>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: "var(--fs-7)" }}>
                  <div><small style={{ color: "var(--text-3)", display: "block" }}>ประเภทเอกสาร</small>{CONFIRM_DOC_TYPE_LABELS[quote.wonDocType] || naText(quote.wonDocType)}</div>
                  <div><small style={{ color: "var(--text-3)", display: "block" }}>วันที่เอกสาร</small>{quote.wonDocDate ? fmtDate(quote.wonDocDate) : NA}</div>
                  {quote.wonPaymentDueDate && <div><small style={{ color: "var(--text-3)", display: "block" }}>กำหนดชำระ</small>{fmtDate(quote.wonPaymentDueDate)}</div>}
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <small style={{ color: "var(--text-3)" }}>ไฟล์แนบ</small>
                    {quote.wonAttachments.map((att, i) => (
                      <a key={`${att.fileUrl}-${i}`} href={`/api/sales-planning/quotations/${quote.id}/file?i=${i}`} target="_blank" rel="noreferrer" className={styles.relatedLink}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{att.fileName || `ไฟล์ ${i + 1}`}</span>
                        <span>→</span>
                      </a>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {quote.salesOrder && (
              <RelatedDocumentCard
                icon={ClipboardList}
                eyebrow="DOWNSTREAM DOCUMENT"
                title="ใบสั่งขาย"
                meta="เอกสารปลายทางจากใบเสนอราคานี้"
                actions={<Link href={`/sa/sales-orders/${quote.salesOrder.id}`} className="btn ghost sm"><ExternalLink size={13} /> เปิด SO</Link>}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <Link href={`/sa/sales-orders/${quote.salesOrder.id}`} className="linklike mono" style={{ fontWeight: "var(--fw-bold)" }}>{quote.salesOrder.orderNumber}</Link>
                  {/* ป้ายสถานะอ่านจากทะเบียนกลาง SALES_ORDER_STATUS_LABELS — แผนที่ที่พิมพ์เองตรงนี้
                      เคยไม่มี "ย้อนการอนุมัติแล้ว"/"ออกฉบับแก้ไขแล้ว" ⇒ ขึ้นค่าดิบจาก DB */}
                  <span className="ui-badge" style={{ color: quote.salesOrder.status === "approved" ? "var(--green)" : quote.salesOrder.status === "pending_approval" ? "var(--amber)" : "var(--text-3)" }}>{SALES_ORDER_STATUS_LABELS[quote.salesOrder.status] || quote.salesOrder.status}</span>
                  {/* 🐞 ใบรออนุมัติเคยขึ้น "Actual ก่อน VAT ฿0.00" ข้างป้าย "รออนุมัติ" — ตรงกับที่
                      ผู้ใช้แจ้ง 2026-09-11 · ยอดสามทางผ่านตัวตัดสินกลาง `salesOrderAmountKind` (mig 0353):
                        อนุมัติ    = Actual ก่อน VAT ฿X
                        รออนุมัติ  = รออนุมัติ ฿X · ยังไม่นับ Actual (ชิ้นกลาง — ห้ามเรียกว่า Actual)
                        ที่เหลือ   = ยอดก่อน VAT ฿X · ยังไม่นับ Actual */}
                  <span style={{ color: "var(--text-2)" }}>
                    {/* ⭐ ใบ "Actual รายงวด" (mig 0412) = นับเฉพาะงวดที่ AE Sup อนุมัติแล้ว (`salesOrderActual` ตัวกลาง) จากยอดเต็มของใบ
                        — select ของ route พก `actualMode` + cache สองช่องมาแล้ว · ใบทั้งใบ = ประโยคเดิม */}
                    {/* ใบค่าสรรพสามิต (PR4): Actual = 0 เสมอ (CHECK 0414) ⇒ ยอดก่อน VAT คิดจากยอดรวม − VAT */}
                    {isExciseOrder(quote.salesOrder)
                      ? `ยอดก่อน VAT ${fmtMoney(excisePreVatAmount(quote.salesOrder))} · ค่าสรรพสามิต ไม่นับ Actual`
                      : salesOrderAmountKind(quote.salesOrder) === "actual"
                        ? isInstallmentActualOrder(quote.salesOrder)
                          ? `Actual รายงวด · นับแล้ว ${fmtMoney(salesOrderActual(quote.salesOrder))} จาก ${fmtMoney(quote.salesOrder.actualAmount)} ก่อน VAT`
                          : `Actual ก่อน VAT ${fmtMoney(quote.salesOrder.actualAmount)}`
                        : salesOrderAmountKind(quote.salesOrder) === "pending_approval"
                          ? <><PendingApprovalAmount inline amount={quote.salesOrder.actualAmount} count={1} /> ก่อน VAT · ยังไม่นับ Actual</>
                          /* อนุมัติแบบ "ไม่นับ Actual" (mig 0439) — ถาวร ไม่ใช่ "ยังไม่" */
                          : salesOrderAmountKind(quote.salesOrder) === "none"
                            ? `ยอดก่อน VAT ${fmtMoney(quote.salesOrder.actualAmount)} · อนุมัติแบบไม่นับ Actual`
                            : `ยอดก่อน VAT ${fmtMoney(quote.salesOrder.actualAmount)} · ยังไม่นับ Actual`}
                  </span>
                </div>
              </RelatedDocumentCard>
            )}

            {/* ⭐ ปุ่มสร้างเดินตาม "ใบที่ยังมีชีวิต" (`isLiveSalesOrder` = ด่านเดียวกับ RPC ของ mig 0169)
                ไม่ใช่ "มีแถวไหม" — route คืนใบที่ยกเลิกแล้วมาเมื่อไม่มีใบที่มีชีวิต (โชว์ป้าย "ยกเลิก")
                ⇒ เดิม `!quote.salesOrder` ซ่อนปุ่มทั้งที่ 0169 เปิดให้ออกใบใหม่ และแถบเตือนบนทะเบียน
                ใบเสนอราคานับใบนี้ว่า "ยังไม่ได้ออก" แล้วชวนมากดที่นี่ = ทางตัน (2026-09-11) */}
            {quote.status === "accepted" && !isLiveSalesOrder(quote.salesOrder) && canEditCap && (
              <RelatedDocumentCard
                icon={ClipboardList}
                eyebrow="DOWNSTREAM DOCUMENT"
                title="ใบสั่งขาย"
                meta={quote.salesOrder ? "ใบสั่งขายเดิมถูกยกเลิกแล้ว — ออกใบใหม่จากใบเสนอราคานี้ได้" : "ยังไม่ได้สร้างเอกสารปลายทาง"}
                actions={<Link href={salesOrderFormHref} className="btn btn-primary"><Plus size={14} /> สร้างใบสั่งขาย</Link>}
              >
                <p style={{ color: "var(--text-2)", marginTop: 0 }}>กรอกเอกสารยืนยันคำสั่งซื้อ กำหนดชำระรายงวด และเงินที่ลูกค้าจ่ายมาแล้ว ในหน้าเดียว แล้วออกใบเพื่อยื่นให้ AE Supervisor อนุมัติ</p>
              </RelatedDocumentCard>
            )}
            {quote.revisionHistory?.length > 1 && (
              <section className={styles.card}>
                <div className={styles.sectionHeading}>
                  <FileClock size={17} aria-hidden="true" />
                  <h2>ประวัติ Revision</h2>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {quote.revisionHistory.map((revision) => (
                    <Link
                      key={revision.id}
                      href={`/sa/quotations/${revision.id}`}
                      className={styles.relatedLink}
                      aria-current={revision.id === quote.id ? "page" : undefined}
                      style={revision.id === quote.id ? { color: "var(--blue)", fontWeight: "var(--fw-bold)" } : undefined}
                    >
                      <span>
                        {revision.quoteNumber}
                        {revision.id === quote.id ? " · ฉบับนี้" : ""}
                        <small style={{ display: "block", color: "var(--text-3)", fontWeight: "var(--fw-normal)" }}>
                          {fmtDate(revision.quoteDate)} · {revision.status === "revised" ? "ฉบับเก่า" : revision.status === "cancelled" ? "ยกเลิก" : "ฉบับล่าสุด"}
                        </small>
                      </span>
                      <span>→</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </ContextualRightRail>
        </div>
      )}

      <QuotationWonDialog
        open={wonOpen}
        onClose={() => setWonOpen(false)}
        quote={quote}
        deal={quote?.deal}
        customerName={quote?.customerName || quote?.deal?.customerName}
        onDone={async () => { setWonOpen(false); await load(); }}
      />

      {/* ย้อนการรับ (มติ 2026-07-21) — ใช้ reason dialog กลาง แต่คง validation ของ QT
          กล่องผลลัพธ์มาจากพรีวิวของ server (quotationUnacceptPromptDetail · มติ 25/09) ไม่ใช่ข้อความตายตัว */}
      <ReasonDialog
        open={!!unacceptForm}
        title="ย้อนการรับใบเสนอราคา"
        description={`ใบ ${naText(quote?.quoteNumber)} จะกลับเป็น “อนุมัติแล้ว” และดีลถอยออกจาก Won — ใช้แก้กรณีรับใบผิดก่อนมีใบสั่งขาย`}
        detail={unacceptForm ? quotationUnacceptPromptDetail(unacceptForm.preview) : ""}
        label="เหตุผลที่ย้อนการรับ"
        value={unacceptForm?.reason || ""}
        onChange={(reason) => setUnacceptForm((form) => (form ? { ...form, reason } : form))}
        onClose={() => setUnacceptForm(null)}
        onConfirm={doUnaccept}
        confirmLabel="ยืนยันย้อนการรับ"
        placeholder="เช่น กดรับใบผิดฉบับ — ดีลนี้ต้องปิดด้วยใบเสนอราคาอีกใบ"
        helpText={`บังคับอย่างน้อย 10 ตัวอักษร · ${unacceptForm?.reason.length || 0}/${UNACCEPT_REASON_MAX}`}
        error={unacceptForm?.reason ? unacceptReasonValidation : ""}
        minLength={10}
        maxLength={UNACCEPT_REASON_MAX}
        submitError={unacceptForm ? error : ""}
        busy={busy === "unaccept"}
      />

      {/* ยกเลิกใบ (มติ 24/09) — กล่องผลลัพธ์มาจากพรีวิวของ server (quotationCancelPromptDetail) ไม่ใช่ข้อความตายตัว */}
      <ReasonDialog
        open={!!cancelForm}
        title="ยกเลิกใบเสนอราคา"
        description={`ใบ ${naText(quote?.quoteNumber)} จะเปลี่ยนเป็น “ยกเลิก” ถาวร — แก้ไข ออก Rev. ปิด Won ออกสัญญา และขอเอกสารการเงินจากใบนี้ไม่ได้อีก · ถ้าจะเสนอใหม่ให้สร้างใบเสนอราคาใหม่`}
        detail={cancelForm ? quotationCancelPromptDetail(cancelForm.preview) : ""}
        label="เหตุผลที่ยกเลิก"
        value={cancelForm?.reason || ""}
        onChange={(reason) => setCancelForm((form) => (form ? { ...form, reason } : form))}
        onClose={() => setCancelForm(null)}
        onConfirm={doCancel}
        confirmLabel="ยืนยันยกเลิกใบ"
        placeholder="เช่น ลูกค้าเปลี่ยนสเปคทั้งหมด จะเสนอใบใหม่แทน"
        helpText={`บังคับอย่างน้อย 10 ตัวอักษร · ${cancelForm?.reason.length || 0}/${UNACCEPT_REASON_MAX}`}
        error={cancelForm?.reason ? cancelReasonValidation : ""}
        minLength={10}
        maxLength={UNACCEPT_REASON_MAX}
        tone="danger"
        submitError={cancelForm ? error : ""}
        busy={busy === "cancel"}
      />

      <ReasonDialog
        open={!!workflowForm}
        title="ดึงกลับใบเสนอราคา"
        description={`ใบ ${naText(quote?.quoteNumber)} จะกลับเป็นสถานะยังไม่ยื่นอนุมัติ`}
        detail="ผู้ยื่นดึงเอกสารของตัวเองกลับได้ขณะที่ยังรออนุมัติ จากนั้นผู้มีสิทธิ์แก้ไขจึงเปิดแก้เอกสารได้"
        label="เหตุผลที่ดึงกลับ"
        value={workflowForm?.reason || ""}
        onChange={(reason) => setWorkflowForm({ reason })}
        onClose={() => setWorkflowForm(null)}
        onConfirm={withdrawSubmission}
        confirmLabel="ยืนยันดึงกลับ"
        placeholder="ระบุเหตุผลที่ต้องนำเอกสารกลับไปแก้ไข"
        helpText={`อย่างน้อย 10 ตัวอักษร · ${workflowForm?.reason?.length || 0}/500`}
        error={workflowForm?.reason && workflowForm.reason.trim().length < 10 ? "กรุณาระบุอย่างน้อย 10 ตัวอักษร" : ""}
        minLength={10}
        maxLength={500}
        submitError={workflowForm ? error : ""}
        busy={busy === "withdraw"}
      />

      <ReasonDialog
        open={!!rejectForm}
        title="ตีกลับให้ผู้จัดทำแก้ไข"
        description={`ใบ ${naText(quote?.quoteNumber)} จะกลับไปให้ผู้จัดทำแก้ พร้อมเหตุผลที่คุณระบุ`}
        detail="ผู้จัดทำจะเห็นเหตุผลนี้บนใบเสนอราคาและได้รับแจ้งเตือน แก้เสร็จต้องยื่นและลงนามใหม่"
        label="เหตุผลที่ตีกลับ"
        value={rejectForm?.reason || ""}
        onChange={(reason) => setRejectForm({ reason })}
        onClose={() => setRejectForm(null)}
        onConfirm={rejectSubmission}
        confirmLabel="ยืนยันตีกลับ"
        placeholder="ระบุสิ่งที่ต้องแก้ให้ชัดเจน เช่น ราคาบรรทัดที่ 3 ไม่ตรงกับที่ตกลงกับลูกค้า"
        helpText={`อย่างน้อย 10 ตัวอักษร · ${rejectForm?.reason?.length || 0}/500`}
        error={rejectForm?.reason && rejectForm.reason.trim().length < 10 ? "กรุณาระบุอย่างน้อย 10 ตัวอักษร" : ""}
        minLength={10}
        maxLength={500}
        tone="danger"
        submitError={rejectForm ? error : ""}
        busy={busy === "reject"}
      />

      <ReasonDialog
        open={!!revisionForm}
        title="ออก Rev. ใบเสนอราคา"
        description={`ระบบจะเก็บ ${naText(quote?.quoteNumber)} เป็นฉบับเดิม และสร้างฉบับร่างใหม่`}
        /* ใบเก่าที่บรรทัดหมวด 02-001 ไม่มีเลขแพ็ค: ออก Rev. แล้วฉบับเดิมเป็น "มีฉบับแก้ไขใหม่" ถาวร และฉบับใหม่ต้องกรอกก่อนยื่น — บอกก่อนกด */
        /* ใบค่าสรรพสามิต: ฉบับใหม่คิดรายการจากใบสั่งขายต้นทางเอง (revise/route.js) — บอกก่อนกดว่ายอดอาจไม่เท่าฉบับเดิม */
        detail={["เอกสารที่อนุมัติแล้วแก้ไขตรงไม่ได้ Revision ใหม่จะต้องตรวจข้อมูลและยื่นอนุมัติอีกครั้ง", excise ? "รายการคิดใหม่จากใบสั่งขายต้นทาง ณ ตอนนี้" : null, reviseNeedsPacks ? LINE_PACK_EDIT_TEXT.reviseNote : null].filter(Boolean).join(" · ")}
        label="เหตุผลที่ออก Rev."
        value={revisionForm?.reason || ""}
        onChange={(reason) => setRevisionForm({ reason })}
        onClose={() => setRevisionForm(null)}
        onConfirm={saveAsRevision}
        confirmLabel="สร้าง Revision"
        placeholder="ระบุสิ่งที่ต้องแก้ไขในฉบับใหม่"
        helpText={`อย่างน้อย 10 ตัวอักษร · ${revisionForm?.reason?.length || 0}/500`}
        error={revisionForm?.reason && revisionForm.reason.trim().length < 10 ? "กรุณาระบุอย่างน้อย 10 ตัวอักษร" : ""}
        minLength={10}
        maxLength={500}
        submitError={revisionForm ? error : ""}
        busy={busy === "revise"}
      />

      <ConfirmDialog
        open={!!confirmState}
        title={confirmState?.title}
        description={confirmState?.description}
        detail={confirmState?.detail}
        confirmLabel={confirmState?.confirmLabel}
        tone={confirmState?.tone}
        busy={confirmBusy}
        onClose={() => !confirmBusy && setConfirmState(null)}
        onConfirm={runConfirmed}
      />
      <ExciseRoundQuantityDialog
        open={exciseQtyOpen}
        rows={quote?.exciseRound?.rows || []}
        lines={quote?.lines || []}
        round={quote?.exciseRound?.round || null}
        busy={busy === "excise-qty"}
        error={exciseQtyOpen ? error : ""}
        onConfirm={saveExciseQuantities}
        onClose={() => busy !== "excise-qty" && setExciseQtyOpen(false)}
      />
      <ContractCreateModal
        open={contractOpen}
        dealId={quote?.dealId}
        quotationId={quote?.id}
        onClose={() => setContractOpen(false)}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </Workspace>
  );
}
