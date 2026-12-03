"use client";

import { uploadPaymentEvidenceOnce } from "@/lib/sales/paymentEvidenceUpload";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  Building2, CalendarDays, CircleDollarSign, ClipboardList, Package,
  ExternalLink, FileCheck2, FileClock, FileSignature, FileText, Handshake, History, MapPin,
  Pencil, Repeat, ShieldAlert, Trash2, Undo2, XCircle,
} from "lucide-react";
import AlertBanner from "@/components/ui/AlertBanner";
import Workspace from "@/components/ui/Workspace";
import SaveStatus from "@/components/ui/SaveStatus";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import ReasonDialog from "@/components/ui/ReasonDialog";
import ReadableText from "@/components/ui/ReadableText";
import StatusNotice from "@/components/ui/StatusNotice";
import Toast, { notifyToast } from "@/components/ui/Toast";
import { RESPONSE_WARNING_TOAST, responseWarningText } from "@/lib/apiWarnings";
import Modal from "@/components/Modal";
import Select from "@/components/ui/Select";
import OptionTiles from "@/components/ui/OptionTiles";
import { EXCISE_ACTUAL_LOCK_REASON, actualModeTileNotes, actualModeTileOptions } from "@/lib/sales/actualModeTiles";
import { ContextCard, ContextGrid, DetailCard, DetailPageLayout } from "@/components/ui/DetailPage";
import { customerHeadline } from "@/lib/master/customerAr";
import SalesOrderConfirmationFields from "@/components/salesPlanning/SalesOrderConfirmationFields";
import SalesOrderFollowUpDocs from "@/components/salesPlanning/SalesOrderFollowUpDocs";
import SalesOrderDeliveryDueField from "@/components/salesPlanning/SalesOrderDeliveryDueField";
import { orderConfirmationOf, salesOrderConfirmationGate } from "@/lib/sales/orderConfirmationDocs";

/* ค่าตั้งต้นของฟอร์ม "ยืนยันคำสั่งซื้อ" — **อ่านสองบ้านเหมือนตอนแสดงผล**
 *
 * 🐞 เดิม seed จาก `order.confirm*` อย่างเดียว ⇒ ใบที่ออกก่อน mig 0285 (61 จาก 72 ใบ
 * บน prod) กดแก้แล้วการ์ดไฟล์ว่างเปล่า ทั้งที่หลักฐานอยู่ครบที่ใบเสนอราคาต้นทาง
 * · แย่กว่านั้น: แค่กรอกช่อง "ชนิดเอกสาร" แล้วบันทึก `orderConfirmationOf` ก็พลิกไป
 * อ่านบ้านของใบสั่งขายซึ่งไม่มีไฟล์ ⇒ หลักฐานหายจากจอ และด่านยื่นอนุมัติเด้งว่า
 * "ยังไม่มีไฟล์แนบ" ทั้งที่ไฟล์ยังอยู่ที่เดิม
 *
 * ⭐ seed จากบ้านที่ระบบอ่านจริง ⇒ ไฟล์ที่เห็นตอนแก้คือไฟล์ชุดเดียวกับตอนอ่าน และ
 * บันทึกแล้ว ref ตามเข้าใบ ทำให้ใบเป็นเจ้าของหลักฐานของตัวเองตั้งแต่นั้น
 * (ด่านอ่าน `confirm-file` รับ path ของโฟลเดอร์ `won/` ด้วยแล้ว — ดู privateEvidence) */
function confirmationDraft(order) {
  const onFile = orderConfirmationOf(order, order?.quotation);
  return {
    docType: order?.confirmDocType || onFile?.docType || "",
    docNo: order?.confirmDocNo || onFile?.docNo || "",
    docDate: order?.confirmDocDate || onFile?.docDate || "",
    attachments: Array.isArray(order?.confirmAttachments) && order.confirmAttachments.length
      ? order.confirmAttachments
      : (onFile?.attachments || []),
  };
}
import {
  DocumentControlCard, DocumentSummaryCard,
} from "@/components/ui/DocumentControlPanel";
import SalesDetailOverview, { DetailStateBadge as SalesStateBadge } from "@/components/ui/DetailOverview";
import { QuotationReadOnlyLineItems } from "@/components/salesPlanning/QuotationLineItems";
import SignatureReadyNotice from "@/components/account/SignatureReadyNotice";
import { useCan, useRole } from "@/lib/roleContext";
import {
  PENDING_APPROVAL_LABEL,
  SALES_ORDER_CANCEL_REASONS,
  canCancelSalesOrder,
  canHardDeleteSalesOrder,
  canIssueSalesOrderRevision,
  canRevokeSalesOrderApproval,
  canSubmitSalesOrder,
  canWithdrawSalesOrderSubmission,
  cancelReasonLabel,
  isCustomerCancelReason,
  salesOrderAmountKind,
  salesOrderRestoreBlock,
  isSalesOrderReviewer,
} from "@/lib/sales/salesOrderWorkflow";
import PendingApprovalAmount from "@/components/salesPlanning/PendingApprovalAmount";
import { currentMonth, formatMonthLabel } from "@/lib/datePeriods";
import { isSalesOrderSelfApproval } from "@/lib/sales/salesOrderApprovalOverride";
// ⚠️ ป้ายขั้นดีลมาจาก STAGE_LABELS ที่เดียว — ของเดิมพิมพ์ค่าดิบจาก DB ("won")
// ลงจอ ทั้งที่หน้าดีล/คิวใช้ป้ายไทยกันหมด (ดู lib/salesPlanning.js)
import { STAGE_LABELS, dealTypeOf, vatIncludedOf, vatSummaryRows, vatTotalsRows } from "@/lib/salesPlanning";
import { fmtDate, fmtMoney, fmtNumber, naText, NA } from "@/lib/format";
import { keepPhrases } from "@/components/ThaiText";
import { branchLabel } from "@/lib/master/thaiAddress";
import usePeopleDirectory from "@/lib/usePeopleDirectory";
import { livePersonName } from "@/lib/ui/personName";
import { useUnsavedChanges } from "@/lib/useUnsavedChanges";
import { openSalesOrderPrintWindowPreferIssued, prepareSalesOrderPrintWindow, showSalesOrderPrintError } from "@/lib/sales/salesOrderPrint";
import { getCompanyProfileForPrint } from "@/lib/companyProfile";
import { workflowStepsFromIndex } from "@/lib/documentControlModel";
import { orderAmountToCollect } from "@/lib/tax/exciseBilling";
import styles from "./page.module.css";
import Button from "@/components/ui/Button";
import StatusBadge from "@/components/ui/StatusBadge";
import { scentCountForOrder, scentDesignLines, scentDesignOrderError } from "@/lib/requests/scentDesignOrders";
import { productionReadiness } from "@/lib/pm/deliveries";
import { salesOrderPlanSummary } from "@/lib/pm/productionPlan";
import Textarea from "@/components/ui/Textarea";
import Input from "@/components/ui/Input";

import { uploadFileBytes } from "@/lib/master/uploadFile";
import SalesOrderWorkTrack from "@/components/salesPlanning/SalesOrderWorkTrack";
import SalesOrderPaymentPanel from "@/components/salesPlanning/SalesOrderPaymentPanel";
import SalesOrderInstallCard from "@/components/salesPlanning/install/SalesOrderInstallCard";
import InstallContractCard from "@/components/salesPlanning/install/InstallContractCard";
import ServiceContractCard from "@/components/salesPlanning/ServiceContractCard";
import DealContractsCard from "@/components/salesPlanning/DealContractsCard";
import Tabs from "@/components/ui/Tabs";
import SalesOrderServiceTab from "@/components/salesPlanning/SalesOrderServiceTab";
import SalesOrderDocumentsPanel, { installmentFilesKey, useSalesOrderDocuments } from "@/components/salesPlanning/SalesOrderDocumentsPanel";
import { orderHasServiceRounds, orderOnServiceLine } from "@/lib/sales/serviceOrders";
import { serviceRoundsEditError } from "@/lib/sales/serviceRoundsEntry";
/* หมายเหตุรายการ — แก้ในโหมด "แก้ไขข้อมูล" แล้วไปกับ "บันทึกร่าง" (มติเจ้าของ 25/11/2026 · lib/sales/salesOrderLineNote.js) */
import { SO_LINE_NOTE_TEXT, changedLineNotes, lineNoteTooLong } from "@/lib/sales/salesOrderLineNote";
import SalesOrderLineNote from "@/components/salesPlanning/SalesOrderLineNote";
import { deliveryDueAmendError } from "@/lib/sales/salesOrderDeliveryDue";
/* ⭐ งานบริการรายบรรทัด (mig 0392 · PR-A) — ตัวตัดสินทุกตัวอยู่ที่ serviceSetup.js · ก้อน GET `…/service-setup`
   (useServiceSetup) คือความจริงเดียวของตาราง/แผงแดง/การ์ดราง/แถบผู้อนุมัติ/หัวใบ — หน้านี้แค่ต่อสาย */
import {
  SERVICE_DEFER_TEXT, SERVICE_DEFERRED_TEXT, SERVICE_REOPEN_TEXT, SERVICE_REOPENED_TEXT, SERVICE_SETUP_PANEL_TEXT, issuesByTab,
  serviceBackfillAwaitingReview, serviceSetupDeferred, serviceSetupFieldId, serviceSetupIssues, serviceSetupRequired, serviceSetupRevisionLine,
} from "@/lib/sales/serviceSetup";
import useServiceSetup from "@/components/salesPlanning/serviceSetup/useServiceSetup";
import SalesOrderServiceLines, { revealServiceSetupField } from "@/components/salesPlanning/serviceSetup/SalesOrderServiceLines";
import SubmitGateNotice from "@/components/salesPlanning/serviceSetup/SubmitGateNotice";
import { ServiceBackfillBanner, ServiceBackfillRailCard } from "@/components/salesPlanning/serviceSetup/ServiceBackfillPanel";
import ServiceSetupStrip from "@/components/salesPlanning/serviceSetup/ServiceSetupStrip";
import ServiceDeferNotice from "@/components/salesPlanning/serviceSetup/ServiceDeferNotice";
import {
  backfillRailOnTop, backfillRailPressed, localSetupCtx, mergedLines, submitIssuesAfterSave,
} from "@/components/salesPlanning/serviceSetup/serviceSetupDraft";
import CountBadge from "@/components/ui/CountBadge";
import { serviceContractHeadline } from "@/lib/sales/serviceContractLink";
import { salesOrderWorkTrack } from "@/lib/sales/salesOrderWorkTrack";
import {
  cancelledMoneyRestoreBlock, installmentReportDoneMessage, installmentVoid, paymentRollup, previewInstallments, salesOrderMoneyOutcome,
} from "@/lib/sales/salesOrderPayments";
import { orderPaymentPlan } from "@/lib/sales/salesOrderPaymentPlan";
/* ⭐ นับ Actual เต็ม / รายงวด / ไม่นับ (mig 0412 + 0439 · มติเจ้าของ 26/10 + 20/11/2026 · docs/so-installment-actual.md) — กติกาทั้งหมดอยู่ที่ไฟล์นี้ไฟล์เดียว
   (สิทธิ์เลือกแบบ · งวดที่นับทันที · ส่วนแบ่งก่อน VAT คู่กับ SQL · เหตุผลของ "ไม่นับ") · หน้านี้แค่วาดตัวเลือก/ผลลัพธ์ แล้วส่ง `actualMode`
   (+ `actualReason` ของ "ไม่นับ") ไปกับการอนุมัติ */
import {
  ACTUAL_MODE_INSTALLMENT, ACTUAL_MODE_NONE, ACTUAL_MODE_ORDER, INSTALLMENT_ACTUAL_REASON_MAX, INSTALLMENT_ACTUAL_REASON_MIN,
  INSTALLMENT_ACTUAL_START_LABEL, INSTALLMENT_ACTUAL_START_LEFT_LABEL, actualModeEligibility, actualNoneEligibility, actualNoneReasonError,
  actualNoneReasonOf, installmentActualCountRestDone, installmentActualNextStep, installmentActualProgress,
  installmentActualStartPreview, isInstallmentActualOrder, isNoActualOrder, nextSubmittableInstallment, salesOrderCountedActual,
  salesOrderRemainingActual, salesOrderSubmittedActual,
} from "@/lib/sales/salesOrderActualMode";
import { installmentCountAtFreeze } from "@/lib/sales/salesOrderActualRoute";
import { INSTALLMENT_REMAINING_LABEL } from "@/lib/sales/dashboardMetrics";
import { REPLAN_DONE_MESSAGE } from "@/lib/sales/installmentReplan";
import { CARRY_DONE_MESSAGE } from "@/lib/sales/installmentCarry";
import { approvalPrompt, historicalApprovalPrompt } from "@/lib/approvalPrompt";
import { apiFetch, apiJson } from "@/lib/apiFetch";
import { isModuleClosed } from "@/lib/permissions";
import { newExciseQuotationHref } from "@/lib/excise/exciseQuotationLinks";
import { confirmAction } from "@/components/ui/ConfirmDialog";
import { liveSpecDocumentCount, salesOrderSpecDocEffect } from "@/lib/sales/productSpecDocView";
import {
  FINANCE_STATUS_LABELS, FINANCE_STATUS_TONES,
  financeActionError, financeClosePrompt, financeStatusOf, financeStepOwnerError, financeWorkflowStep,
  salesOrderWorkflowIndex,
} from "@/lib/sales/salesOrderFinanceApproval";
import {
  HISTORICAL_EDITABLE_STATUSES, HISTORICAL_STATUS_NOTE, OPENING_INSTALLMENT_LABEL,
  historicalCancelBlock, historicalCancelNoteError, historicalEditPath, historicalRefsOf, isHistoricalOrder,
  isExciseOrder,
} from "@/lib/sales/historicalOrders";
/* ⭐ ถ้อยคำ/ตรรกะของใบย้อนหลังอยู่ที่ `historicalOrderCopy` ทั้งชุด — หน้านี้ยาว ~1,600 บรรทัด
   และใบย้อนหลังพูดคนละเรื่องกับใบปกติแทบทุกจุด ⇒ ที่นี่แตกกิ่ง JSX อย่างเดียว ไม่เขียนคำเอง */
import {
  HISTORICAL_APPROVE_TOAST, historicalApprovalFacts, historicalCancelEffect, historicalCancelPrompt, historicalCancelToast,
  historicalCoverageSegments, historicalOverrideNote, historicalRejectDetail, historicalRoundsSoldText, historicalServiceProgress,
  historicalStatusCopy, historicalWithdrawDetail, historicalWorkflowSteps,
} from "@/lib/sales/historicalOrderCopy";
import HistoricalZonesCard from "@/components/salesPlanning/HistoricalZonesCard";
import HistoricalDuplicateReviewCard from "@/components/salesPlanning/HistoricalDuplicateReviewCard";
import { historicalDuplicateReviewOf, historicalDuplicateReviewView } from "@/lib/sales/historicalDuplicates";
import CoverageTimeline from "@/components/salesPlanning/historicalWizard/CoverageTimeline";
import ExciseNotBilledDialog from "@/components/excise/ExciseNotBilledDialog";
import ExciseRoundsCard from "@/components/excise/ExciseRoundsCard";
import ExciseRemainderDialog from "@/components/excise/ExciseRemainderDialog";
import RegistrationWorkModal from "@/components/excise/RegistrationWorkModal";
import ExciseSubmitDeliveryDate from "@/components/excise/ExciseSubmitDeliveryDate";
import { EXCISE_DELIVERY_DATE_TEXT } from "@/lib/excise/exciseDeliveryDate";
import { statusMeta } from "@/lib/excise/workflow";
import { exciseNotBilledTitle } from "@/lib/excise/exciseNotBilled";
import {
  EXCISE_ORDER_MODAL_COPY, EXCISE_ORDER_STATUS_DESCRIPTION, excisePreVatAmount, exciseSourceOrderLabel, salesOrderApprovalDeal,
} from "@/lib/excise/exciseSalesOrder";
import useThaiToday from "@/lib/ui/useThaiToday";

/* โทนของ `historicalStatusCopy` → สีของป้ายสถานะบนหัวใบ/การ์ดจัดการ (ชิ้นพวกนั้นรับ `color` ไม่ใช่ tone)
   ⚠️ แผนที่ของ **การแสดงผล** เท่านั้น — ตัวตัดสินว่าสถานะไหนโทนอะไรอยู่ที่ historicalOrderCopy ที่เดียว */
const HISTORICAL_TONE_COLOR = Object.freeze({
  muted: "var(--text-3)",
  warning: "var(--amber)",
  danger: "var(--red)",
  success: "var(--green)",
});

const STATUS = {
  draft: { label: "ฉบับร่าง", color: "var(--text-3)", description: "ตรวจสอบข้อมูลและรายการก่อนยื่นอนุมัติ" },
  /* ⭐ ใบรออนุมัติมีคำอธิบายของตัวเองแล้ว (มติผู้ใช้ 2026-09-11 · mig 0353) — ยอดของใบนี้
     ขึ้นบนภาพรวม/ดีล/โครงการเป็น "รออนุมัติ" แยกจาก Actual · เดิมว่างเปล่า ทั้งที่สถานะอื่น
     ทุกตัวบอกผลต่อ Actual ของมัน */
  pending_approval: {
    label: "รอ AE Supervisor อนุมัติ",
    color: "var(--amber)",
    description: `ยอดขึ้นเป็น "${PENDING_APPROVAL_LABEL}" บนดีลและโครงการ — ยังไม่นับเป็น Actual จนกว่าจะอนุมัติ (อนุมัติแล้วเข้า Actual ของเดือนที่อนุมัติ)`,
  },
  approved: { label: "อนุมัติแล้ว", color: "var(--green)", description: "ยอดถูกนับเป็น Actual แล้ว" },
  rejected: { label: "ตีกลับให้แก้ไข", color: "var(--red)", description: "แก้ไขตามเหตุผลแล้วส่งอนุมัติใหม่" },
  approval_revoked: { label: "ย้อนการอนุมัติแล้ว", color: "var(--red)", description: "ยอดหลุดจาก Actual แล้ว · แก้ฉบับเดิมไม่ได้ ต้องออก Rev. (AE เจ้าของดีลหรือ AE Supervisor กดได้)" },
  revised: { label: "ออก Rev. แล้ว", color: "var(--amber)", description: "เก็บเป็นประวัติและมีฉบับแก้ไขใหม่แล้ว" },
  cancelled: { label: "ยกเลิก", color: "var(--red)", description: "เอกสารนี้ไม่ถูกนับเป็น Actual" },
};

const ACTION_MESSAGE = {
  save: "บันทึกร่างเรียบร้อยแล้ว",
  submit: "ยื่นอนุมัติเรียบร้อยแล้ว",
  approve: "อนุมัติ SO และอัปเดต Actual แล้ว",
  reject: "ตีกลับให้ผู้จัดทำแก้ไขแล้ว",
  withdraw: "ดึงกลับแล้ว",
  revoke: "ย้อนการอนุมัติแล้ว — ยอดหลุดจาก Actual · ขั้นถัดไปคือออก Rev.",
  revise: "ออก Rev. ใหม่แล้ว",
  cancel: "ยกเลิก SO และคำนวณ Actual ใหม่แล้ว",
  restore: "คืน SO เป็นฉบับร่างแล้ว",
  /* ขั้นบัญชี (mig 0250) — ไม่มีข้อความไหนพูดถึง Actual เพราะบัญชีไม่แตะยอด
     ⚠️ `finance_reject`/`finance_resubmit` ถอดออกแล้ว (มติ 2026-08-30: ไม่มีตีกลับทั้งใบ) */
  finance_approve: "ปิดใบสั่งขายแล้ว",
  // ⚠️ ข้อความเดียวใช้ได้ทั้งผูกและถอด — ตัวการ์ดโชว์ผลลัพธ์จริงอยู่แล้วหลังโหลดใหม่
  /* นับ Actual รายงวด (mig 0412) — คำสั่งระดับใบจากการ์ดการชำระ (ผู้อนุมัติ) */
  /* ข้อความสำรองเท่านั้น — ข้อความจริงประกอบจากงวดที่ route นับได้ (`counted` · `countedSeqs` — actualStartToast) */
  actual_start: "นับ Actual งวดที่ค้างแล้ว — งวดถัดไปนับเมื่อ AE Sup อนุมัติงวด",
  actual_count_rest: "นับ Actual ที่เหลือทั้งหมดแล้ว — เงินยังเก็บตามงวดเดิม",
  set_service_contract: "อัปเดตสัญญาของใบแล้ว",
  set_service_rounds: "บันทึกจำนวนรอบบริการแล้ว",
  set_delivery_due: "บันทึกกำหนดส่งสินค้าแล้ว",
  remove_confirm_file: "ลบไฟล์ยืนยันคำสั่งซื้อแล้ว",
  set_excise_not_billed: "บันทึกว่าไม่เรียกเก็บค่าสรรพสามิตในระบบแล้ว",
  clear_excise_not_billed: "ถอนการตัดสินไม่เรียกเก็บแล้ว — ออกใบเสนอราคาค่าสรรพสามิตได้",
  close_excise_remainder: "ปิดยอดค้างค่าสรรพสามิตแล้ว — ไม่ออกรอบใหม่จากใบนี้",
  reopen_excise_remainder: "เปิดยอดค้างค่าสรรพสามิตกลับแล้ว — ออกใบรอบถัดไปได้",
};

/* ── นับ Actual เต็ม / รายงวด / ไม่นับ ตอนอนุมัติ (mig 0412 + 0439 · มติเจ้าของ 26/10 + 20/11/2026) ─────────────────────────
   ⭐ ป้ายปุ่มยืนยันบอกผลของแบบที่เลือก (กติกาโมดัลอนุมัติ #1223) · ปุ่มหลักบนการ์ดจัดการเป็น "อนุมัติ" คำกลาง (มติ 23/11 · เลือกแบบในโมดัล)
   ⭐ อนุมัติแบบรายงวด: route ตรึงงวดแล้วนับงวดแรกต่อ (start RPC) — ขั้นนั้นล้ม = ใบอนุมัติแล้วแต่ยังไม่มีงวดไหนนับ
     ⇒ ทักโทนเตือนพร้อมทางกู้ (ปุ่ม "นับงวด 1" บนการ์ดการชำระ · ผู้อนุมัติเท่านั้น) */
const APPROVE_CONFIRM_ORDER_LABEL = "อนุมัติและนับ Actual";
/* ⭐ "ไม่นับ Actual" (mig 0439 · มติเจ้าของ 20/11/2026) — ใบอนุมัติตามปกติทุกอย่าง แต่ยอดไม่เข้า Actual / % เป้า / กองรออนุมัติ **ถาวร**
   (อยากนับ = ย้อนอนุมัติ → ออก Rev. → อนุมัติใหม่แบบเต็ม/รายงวด) · ปุ่ม/ทัก/คำอธิบายสถานะห้ามพูด "นับ Actual แล้ว" */
const APPROVE_CONFIRM_NONE_LABEL = "อนุมัติ (ไม่นับ Actual)";
const APPROVED_NONE_TEXT = "อนุมัติแล้ว · ใบนี้ไม่นับ Actual";
/* เหตุผลของ "ไม่นับ Actual" ที่ไปกับคำขออนุมัติ — แบบอื่นไม่ส่ง (route ล้างให้อีกชั้น) */
const approveActualPayload = (mode, reason) => (mode === ACTUAL_MODE_NONE
  ? { actualMode: mode, actualReason: String(reason || "").trim() }
  : { actualMode: mode });
/* มติข้อ 10 (review รอบสี่ 26/10): Rev. ของใบที่กด "นับที่เหลือทั้งหมด" แล้ว — อนุมัติแบบรายงวด = นับทุกงวดที่ค้าง ไม่มีการยื่น/อนุมัติทีละงวด
   ⇒ แผ่น/ปุ่ม/ทักต้องไม่สัญญา "งวดถัดไป ยื่น → AE Sup อนุมัติ" (installmentActualCountRestDone ของงวดก่อนอนุมัติ) */
const APPROVE_CONFIRM_COUNT_REST_LABEL = "อนุมัติและนับ Actual ที่ค้างทั้งหมด";
/* ป้ายปุ่มยืนยันของแผ่นรายงวด — งวดที่ขั้นนับตอนอนุมัติจะนับ **จริง** (`plan.start` = installmentActualStartPreview ภาพเดียวกับรายการผลลัพธ์)
   🐞 UAT 27/10 ข้อ 10: เดิมตายตัว "อนุมัติและนับ Actual งวด 1" แม้ใบ Rev. ที่งวดต้น ๆ นับไว้ก่อนย้อนอนุมัติ (ไม่มีงวดใหม่ให้นับ — มติข้อ 7)
      หรือขั้นนี้นับหลายงวด (งวด 1 + งวด 0 บาท/งวดที่รับรองเงินแล้ว)
   ⭐ ใบก่อนหน้ากดนับที่เหลือทั้งหมด = "…ที่ค้างทั้งหมด" (คงเดิม) · ไม่มีงวดใหม่ = "(นับ Actual รายงวด)" · งวดเดียว = "งวด n" · หลายงวด = "n งวด"
   · `override` = ปุ่มของโมดัล Admin Override (ขึ้นต้น "ยืนยัน Override") — สองโมดัลพูดตรงกัน */
const approveInstallmentConfirmLabel = (plan, { override = false } = {}) => {
  const head = override ? "ยืนยัน Override" : "อนุมัติ";
  const counted = `${head}${override ? " " : ""}และนับ Actual`;
  if (plan?.countRestDone) return override ? `${counted} ที่ค้างทั้งหมด` : APPROVE_CONFIRM_COUNT_REST_LABEL;
  const seqs = (Array.isArray(plan?.start?.rows) ? plan.start.rows : []).map((row) => row.seq);
  if (!seqs.length) return `${head} (นับ Actual รายงวด)`;
  return `${counted} ${seqs.length === 1 ? `งวด ${seqs[0]}` : `${fmtNumber(seqs.length)} งวด`}`;
};
const APPROVE_INSTALLMENT_COUNT_REST_TOAST = "อนุมัติ SO แล้ว · นับ Actual งวดที่ค้างครบแล้ว — ใบนี้นับทั้งก้อนต่อ ไม่ต้องยื่นรายงวด";
/* ทักหลังอนุมัติแบบรายงวด — งวดที่ route นับได้จริง (`installmentActualCounted.seqs`) ไม่ใช่ "งวด 1" ตายตัว (review รอบสี่)
   🐞 review รอบห้า 27/10: ขั้นนับนับ 0 งวดได้ตามจริง (ใบ Rev. ที่งวดต้น ๆ นับไว้ก่อนย้อนการอนุมัติ — มติข้อ 7) แต่ทักเคยถอยไป
      "นับ Actual งวด 1 แล้ว" ตายตัว ⇒ ประกอบจากงวดที่เพิ่งนับ (route) + งวดที่เคยนับกลับมาเป็น Actual เดือนนี้ (ภาพเดียวกับโมดัล —
      approveActualLines) · "งวดถัดไป…" เฉพาะเมื่อยังเหลืองวดให้นับ · ไม่มีถ้อยคำตายตัวให้ถอยไปอีก
   ⚠️ `rows` = งวดของใบ **ก่อนกด** (closure ของ requestAction) · ใบยังไม่มีงวด (ตั้งตอนอนุมัติ) = ถือว่ายังเหลือ (รายงวดต้อง ≥ 2 งวด)
   ⭐ ขั้นนับล้ม = บอกแค่ว่าอนุมัติแล้ว (ทักเตือนแยกพาไปทางกู้) */
const approveInstallmentToast = (data, { rows = [], countRestDone = false } = {}) => {
  if (data?.installmentActualStartFailed) {
    return data.installmentActualAlreadyCounted ? "อนุมัติ SO แล้ว — งวดที่ค้างตอนอนุมัติยังไม่ได้นับ" : "อนุมัติ SO แล้ว — ยังไม่ได้นับ Actual งวด 1";
  }
  if (countRestDone) return APPROVE_INSTALLMENT_COUNT_REST_TOAST;
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  const seqs = (Array.isArray(data?.installmentActualCounted?.seqs) ? data.installmentActualCounted.seqs : []).map(Number);
  const back = list.filter((row) => row.actualStatus === "approved").map((row) => Number(row.seq))
    .filter((seq) => !seqs.includes(seq)).sort((a, b) => a - b);
  const left = !list.length || list.some((row) => row.actualStatus !== "approved" && !seqs.includes(Number(row.seq)));
  return [
    "อนุมัติ SO แล้ว",
    seqs.length ? `นับ Actual งวด ${seqs.join(", ")} แล้ว` : null,
    back.length ? `งวด ${back.join(", ")} ที่เคยนับก่อนย้อนการอนุมัติกลับมาเป็น Actual เดือนนี้` : null,
  ].filter(Boolean).join(" · ") + (left ? " — งวดถัดไปนับเมื่อ AE Sup อนุมัติแต่ละงวด" : "");
};
/* ใบงานบริการที่อนุมัติแบบรายงวด (มติข้อ 6 · review รอบห้า 27/10): ทักงานบริการเดิมพูด "นับ Actual แล้ว" (แบบเต็ม) ⇒ ใบรายงวดใช้ทักรายงวด
   แล้วต่อท้ายเรื่องงานบริการ — ข้ามการตั้งตอนยื่น = ยังไม่ส่ง TS · ฐานเปิดโซนให้ TS = จำนวนโซน · ใบอื่น = ไม่ต่อ */
const approveServiceSuffix = (deferred, termsOpened) => (deferred
  ? SERVICE_DEFERRED_TEXT.approvedInstallmentSuffix
  : termsOpened > 0 ? ` · เปิดงานบริการ ${fmtNumber(termsOpened)} โซนให้ TS` : "");
const APPROVE_INSTALLMENT_START_FAILED_TOAST = "อนุมัติ SO แล้ว แต่ยังนับ Actual งวด 1 ไม่สำเร็จ — "
  + "เปิดแท็บการชำระแล้วกด “นับงวด 1” บนการ์ดการชำระ (ผู้อนุมัติ) เพื่อนับอีกครั้ง";
/* ใบยังไม่มีงวด (ตัวหยุดยอดล้มหลังอนุมัติ · route ตอบ `installmentActualNoRows`) — ปุ่ม "นับงวด 1" โชว์เมื่อใบมีงวดแล้ว ⇒ บอกสองขั้น
   · ระหว่างนั้นยอดทั้งใบอยู่กอง "รอนับรายงวด" (ไม่หายจากยอดคาดการณ์ · 0412 _deal_so_actual_extras) */
const APPROVE_INSTALLMENT_NO_ROWS_TOAST = "อนุมัติ SO แล้ว แต่ใบยังไม่มีงวดชำระ — ยังไม่ได้นับ Actual งวด 1: "
  + "เปิดแท็บการชำระ กด “เริ่มติดตามการชำระ” แล้วกด “นับงวด 1” (ผู้อนุมัติ)";
/* ขั้นนับล้มบนใบที่มีงวดนับแล้ว (ใบ Rev. ที่งวด 1 ยกมานับไว้ · route ตอบ `installmentActualAlreadyCounted`) — งวด 1 นับแล้วจริง
   ⇒ ห้ามพูดว่า "ยังนับงวด 1 ไม่สำเร็จ" · ปุ่มกู้ชื่อ "นับงวดที่ค้าง" (installmentActualStartButtonLabel) — review รอบสอง 26/10 */
const APPROVE_INSTALLMENT_START_LEFT_TOAST = "อนุมัติ SO แล้ว แต่ขั้นนับงวดที่ค้างตอนอนุมัติ (งวดที่รับรองเงินแล้ว/งวด 0 บาท) ไม่สำเร็จ — "
  + `เปิดแท็บการชำระแล้วกด “${INSTALLMENT_ACTUAL_START_LEFT_LABEL}” บนการ์ดการชำระ (ผู้อนุมัติ)`;
/* ตัวหยุดยอดล้มตอนอนุมัติ (route ตอบ `installmentFreezeFailed` · review รอบสาม 26/10) — route **ไม่นับ** เมื่อตรึงงวดไม่ครบ
   (งวดที่ไม่ตรึงแจ้งสลิป/รับรองเงินไม่ได้) ⇒ ปุ่มกู้ตรึงงวดก่อนนับ · ป้ายปุ่มตามงวดที่ค้าง */
const approveFreezeFailedToast = (alreadyCounted) => "อนุมัติ SO แล้ว แต่ตรึงงวดชำระไม่ครบ — ยังไม่ได้นับ Actual: "
  + `เปิดแท็บการชำระแล้วกด “${alreadyCounted ? INSTALLMENT_ACTUAL_START_LEFT_LABEL : INSTALLMENT_ACTUAL_START_LABEL}” บนการ์ดการชำระ`
  + " (ผู้อนุมัติ · ตรึงงวดแล้วนับ)";
/* ผลของปุ่มกู้ "นับงวด 1"/"นับงวดที่ค้าง" (action `actual_start`) — บอกงวดที่นับได้จริง · นับ 0 (อีกแท็บนับไปก่อน) = บอกตามจริง
   🐞 review รอบสาม 26/10: เดิมขึ้น "นับ Actual งวดแรกแล้ว" ตายตัว แม้นับงวด 3 หรือไม่ได้นับอะไรเลย */
/* review รอบสี่ 26/10: ใบที่กด "นับที่เหลือทั้งหมด" แล้ว (มติข้อ 10) ไม่มี "AE Sup อนุมัติงวด" อีก · ปุ่มกู้ตรึงงวดแล้วไม่มีอะไรให้นับ (`frozeInstallments`)
   = บอกว่าตรึงแล้ว ไม่ใช่ "ไม่มีงวดค้างให้นับ" เฉย ๆ */
const actualStartToast = (data, countRestDone = false) => {
  if (Number(data?.counted) > 0) {
    return `นับ Actual งวด ${(Array.isArray(data?.countedSeqs) ? data.countedSeqs : []).join(", ")} แล้ว — `
      + (countRestDone ? "ใบนี้นับทั้งก้อน ไม่ต้องยื่นรายงวด" : "งวดถัดไปนับเมื่อ AE Sup อนุมัติงวด");
  }
  return data?.frozeInstallments
    ? "ตรึงงวดชำระแล้ว — ไม่มีงวดค้างให้นับ · ยื่น/อนุมัตินับงวดและแจ้งสลิปได้ตามปกติ"
    : "ไม่มีงวดค้างให้นับ — งวดเหล่านี้นับ Actual ไปแล้ว";
};

/* ตัวเลือก "ไม่นับ Actual / นับ Actual เต็ม / รายงวด" ในโมดัลอนุมัติ (ปกติ + Admin Override) — **สามแผ่นให้เห็นครบ ไม่ใช่ดรอปดาวน์**
   (docs/form-design-rules.md §3 · ชุดตายตัว 3 ตัวเลือก = OptionTiles · ลำดับแผ่นตามมติเจ้าของ 20/11: ไม่นับ · เต็ม · รายงวด)
   ⭐ เลือกรายงวด/ไม่นับไม่ได้ = แผ่นจาง + เหตุเป็นตัวหนังสือใต้แผ่น (`actualModeEligibility` / `actualNoneEligibility` ตัวเดียวกับ route)
     — ไม่ซ่อนแผ่น (ผู้อนุมัติต้องรู้ว่ามีตัวเลือกนี้และทำไมใบนี้ใช้ไม่ได้)
   ⭐ "ไม่นับ Actual" (mig 0439) = ช่องเหตุผลบังคับ 10–500 ตัวอักษรใต้แผ่น (ช่องยาวทรงเดียวของระบบ — Textarea) · ปุ่มยืนยันของโมดัลไม่ดับ
     กดแล้วเหตุผลยังไม่ผ่าน = บอกเหตุในโมดัล (`actualNoneReasonError` — ท่าเดียวกับเหตุผล Admin Override ของงานบริการ) */
function ActualModeChoice({
  value, onChange, eligibility, noneEligibility, reason = "", onReasonChange, disabled = false, lockedReason = "",
}) {
  const reasonLength = String(reason || "").trim().length;
  /* ⭐ `lockedReason` (มติเจ้าของ 23/11 · ใบค่าสรรพสามิต): สามแผ่นหน้าตาเดียวกับใบปกติ — "ไม่นับ" ถูกเลือกไว้ อีกสองแผ่นดับพร้อมเหตุ ·
     ไม่มีช่องเหตุผล · แผ่นเป็นการแสดงผล (กดอะไรก็ไม่เปลี่ยน — ค่าที่ส่ง API ยังเป็น 'order' · lib/sales/actualModeTiles) */
  const locked = Boolean(lockedReason);
  return (
    <div className="form-field">
      <span className="form-field-label">นับ Actual แบบไหน</span>
      <OptionTiles
        value={locked ? ACTUAL_MODE_NONE : value}
        onChange={locked ? () => {} : onChange}
        disabled={disabled}
        ariaLabel="แบบการนับ Actual ของใบนี้"
        options={actualModeTileOptions({ eligibility, noneEligibility, lockedReason })}
      />
      {actualModeTileNotes({ eligibility, noneEligibility, lockedReason }).map((note) => <p key={note} className="form-note">{note}</p>)}
      {!locked && value === ACTUAL_MODE_NONE ? (
        <label className="form-field">
          <span className="form-field-label">เหตุผลที่ไม่นับ Actual <span className="required-mark">*</span></span>
          <Textarea
            required
            minLength={INSTALLMENT_ACTUAL_REASON_MIN}
            maxLength={INSTALLMENT_ACTUAL_REASON_MAX}
            value={reason}
            disabled={disabled}
            placeholder={`ระบุเหตุผลที่ใบนี้ไม่นับ Actual อย่างน้อย ${INSTALLMENT_ACTUAL_REASON_MIN} ตัวอักษร`}
            onChange={(event) => onReasonChange?.(event.target.value)}
          />
          {/* ตัวนับแบบเดียวกับ ReasonDialog (`showCount`) — ขั้นต่ำต้องเห็นตลอด ไม่ใช่อยู่แค่ใน placeholder ที่หายตั้งแต่ตัวแรก */}
          <small>
            {`${reasonLength}/${INSTALLMENT_ACTUAL_REASON_MAX}`}
            {reasonLength < INSTALLMENT_ACTUAL_REASON_MIN ? ` · อย่างน้อย ${INSTALLMENT_ACTUAL_REASON_MIN} ตัวอักษร` : ""}
          </small>
        </label>
      ) : null}
    </div>
  );
}

/* ── งานบริการย้อนหลังของใบที่อนุมัติแล้ว (ภาคผนวก A.5) — ข้อความทักหลังทำรายการสำเร็จ ── */
const SERVICE_BACKFILL_TOAST = {
  submit: () => "ยื่นตรวจงานบริการแล้ว — รอผู้จัดการฝ่ายขายตรวจ",
  approve: (data) => `อนุมัติงานบริการแล้ว · เปิด ${fmtNumber(Number(data?.termsOpened) || 0)} โซนให้ TS`,
  reject: () => "ตีกลับงานบริการแล้ว",
  /* เปิดแก้หลังอนุมัติ (mig 0396) — n = รอบขายที่ถอนจาก TS (`termsRemoved`) · คำจากแคตตาล็อก */
  reopen: (data) => SERVICE_REOPEN_TEXT.toast(Number(data?.termsRemoved) || 0),
};
const SERVICE_BACKFILL_FAILED = {
  submit: "ยื่นตรวจงานบริการไม่สำเร็จ",
  approve: "อนุมัติงานบริการไม่สำเร็จ",
  reject: "ตีกลับงานบริการไม่สำเร็จ",
  reopen: SERVICE_REOPEN_TEXT.failed,
};
/* ไม่มีข้อที่ติด = Map ว่างตัวเดิมเสมอ — ตารางนับ "ช่องที่แก้แล้วหลังกด" ใหม่ทุกครั้งที่ตัวตนของ Map เปลี่ยน */
const NO_HIGHLIGHT = new Map();

/* คำเตือนที่ไม่บล็อกการยื่นของฝ่ายขาย (ครอบซ้อน) → บรรทัดของโมดัลยืนยัน · ของบัญชี (FN) ไม่ใส่ — แผงงวดบอกแล้วและฝ่ายขายแก้ไม่ได้
   🐞 เดิมคำเตือนขึ้นเฉพาะในแผงแดง ซึ่งขึ้นเมื่อมีข้อที่บล็อกเท่านั้น ⇒ ยื่นผ่านแล้วคำเตือนหายเงียบ */
const saWarningLines = (warnings) => (Array.isArray(warnings) ? warnings : [])
  .filter((w) => w?.owner === "SA" && w?.message)
  .map((w) => `${SERVICE_SETUP_PANEL_TEXT.warningTag}: ${w.message}`);

/* ข้อความเดียวกับที่ route ตอบ 409 ตอนอนุมัติ (ใบ pipeline และงานบริการย้อนหลัง) */
const serviceApproveBlockedText = (n) => `อนุมัติไม่ได้ — งานบริการยังขาด ${fmtNumber(n)} ข้อ · ตีกลับให้ฝ่ายขายแก้`;

/** ข้อที่ยังขาดจาก API ตีกลับแบบมี `issues` (409 ตอนอนุมัติ) → ข้อความเดียวในโมดัล: 3 ข้อแรกคั่นด้วย " · " */
function issuesErrorText(error, issues) {
  const messages = (Array.isArray(issues) ? issues : []).map((issue) => issue?.message).filter(Boolean);
  if (!messages.length) return error;
  return `${error} — ${messages.slice(0, 3).join(" · ")}${messages.length > 3 ? ` · และอีก ${fmtNumber(messages.length - 3)} ข้อ` : ""}`;
}

export default function SalesOrderDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const canEditCap = useCan("salesplan:edit");
  // เปิดคำร้องได้ = สาขาฝ่ายขายของด่าน POST /api/sa/requests (costing:edit) —
  // RD/PC ผ่านด่านนั้นทางสาขา "รับคำร้องของฝ่ายตนได้" ซึ่งไม่ใช่งานของหน้า SO
  const canOpenRequest = useCan("costing:edit");
  const role = useRole();
  // ผู้ตรวจ/อนุมัติ = ตัวเดียวกับ route และ RPC (admin · CD · CM · AE Sup)
  const reviewer = isSalesOrderReviewer(role);
  const [order, setOrder] = useState(null);
  const directory = usePeopleDirectory(); // แปลง ownerId ของดีล → ชื่อปัจจุบัน
  /* แก้ได้เหลือสองช่อง (มติผู้ใช้ 2026-08-18) — วันที่ SO ล็อกเป็นวันที่สร้าง
     และกำหนดชำระย้ายไปอยู่ที่งวดทั้งหมด */
  const [form, setForm] = useState({ referenceDoc: "", notes: "", deliveryDueDate: "" });
  /* เอกสารยืนยันคำสั่งซื้อ (mig 0285) — ใบเก่าหลักฐานอยู่ที่ใบเสนอราคา `orderConfirmationOf`
     อ่านสองบ้านให้แล้ว · ไฟล์ใหม่ที่เพิ่งเลือกยังไม่ได้อัป จึงถือเป็น File[] แยกไว้ */
  const [confirmation, setConfirmation] = useState({ docType: "", docNo: "", docDate: "", attachments: [] });
  const [confirmFiles, setConfirmFiles] = useState([]);
  const [error, setError] = useState("");
  const [errorActionUrl, setErrorActionUrl] = useState("");
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState("");
  /* ⭐ ขั้นเข้าติดตั้ง PR-5c: ติดตั้งครบทุกไซต์หรือยัง (ป้ายแท็บสัญญา "พร้อมทำ") — การ์ดติดตั้ง/ผลติดตั้งรายงานขึ้นมาเมื่อโหลดเสร็จ
     ⚠️ useCallback ว่าง — การ์ดผูกตัวนี้เข้า deps ของตัวโหลด เปลี่ยนตัวทุก render = โหลดวนไม่จบ */
  const [installReadiness, setInstallReadiness] = useState(null);
  const onInstallLoaded = useCallback((data) => setInstallReadiness(data?.enabled ? (data.readiness || null) : null), []);
  const [dirty, setDirty] = useState(false);
  /* ร่างหมายเหตุรายการที่พิมพ์ค้างในโหมดแก้ `{ [lineId]: ข้อความ }` — ล้างทุกครั้งที่โหลดใบ/ออกจากโหมดแก้ (เหมือน `form`) */
  const [lineNotes, setLineNotes] = useState({});
  /* ร่างวันงวดที่ยังไม่บันทึก (โหมดตั้งวันในแท็บการชำระ · มติ 28/09) — แผงบอกผ่าน `onDatesDirty` ⇒ ออกจากหน้า/สลับแท็บต้องถามก่อน
     (แผงถูกถอดทั้งก้อนตอนสลับแท็บ = ร่างหายเงียบ) */
  const [datesDirty, setDatesDirty] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [saveState, setSaveState] = useState("idle");
  const [overrideForm, setOverrideForm] = useState(null);
  const [rejectForm, setRejectForm] = useState(null);
  const [workflowForm, setWorkflowForm] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  /* วันที่ส่งของในโมดัลยื่น SO ค่าสรรพสามิต (มติ 25/11) — คู่ ref ท่าเดียวกับ overrideReasonRef */
  const [submitDeliveryDate, setSubmitDeliveryDate] = useState("");
  const submitDeliveryDateRef = useRef("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  /* เหตุผล Admin Override ของใบย้อนหลัง — ไม่บังคับ (พาริตี้กับสาย pipeline · มติ 2026-07-25)
     ⚠️ เก็บคู่กับ ref เพราะ `confirmState.action` ถูกสร้างตอน *เปิด* โมดัล ⇒ closure ของมันเห็นค่าตอนนั้น
     ถ้าอ่านจาก state ตรง ๆ จะส่งค่าว่างเสมอ (คนพิมพ์แล้วเหตุผลหายเงียบ) */
  const [overrideReason, setOverrideReason] = useState("");
  const overrideReasonRef = useRef("");
  /* แบบการนับ Actual ที่เลือกในโมดัลอนุมัติ (mig 0412) — ref คู่ `confirmState.actualMode` (ดู chooseApproveActualMode) */
  const approveActualModeRef = useRef(ACTUAL_MODE_ORDER);
  /* เหตุผลของ "ไม่นับ Actual" ในโมดัลอนุมัติปกติ (mig 0439) — state วาดช่อง · ref ให้ `confirmState.action` (สร้างตอนเปิด) อ่านค่าล่าสุด
     (ท่าเดียวกับ overrideReason) · โมดัล Admin Override เก็บใน `overrideForm.actualReason` */
  const [approveActualReason, setApproveActualReason] = useState("");
  const approveActualReasonRef = useRef("");
  const [exciseQuoteState, setExciseQuoteState] = useState({});
  const [notBilledOpen, setNotBilledOpen] = useState(false);
  const [notBilledError, setNotBilledError] = useState("");
  const [remainderMode, setRemainderMode] = useState(""); // "" | "close" | "reopen" — ปิด/เปิดยอดค้างค่าสรรพสามิต (V11)
  const [remainderError, setRemainderError] = useState("");
  /* แผงทะเบียนสรรพสามิตฝั่งขาย (มติ 02/11 V7 · V14) — `{ key }` ของ FG ที่เปิด · null = ปิด */
  const [regPanel, setRegPanel] = useState(null);
  const canEditRegistrations = useCan("products:edit");
  const [filingState, setFilingState] = useState({
    loading: true,
    filing: null,
    eligible: false,
    schemaReady: true,
    // บรรทัดสรรพสามิตของใบนี้พร้อมสถานะทะเบียนราย FG — เส้นเดินงานวาดจุดจากตรงนี้
    lines: [],
    warnings: [],
    amountToCollect: 0,
    error: "",
  });
  /* ── งานบริการรายบรรทัด (mig 0392 · PR-A · แผน §2.10) ─────────────────────────────────────────────
     ⭐ ใบ pipeline สาย SERVICE (`serviceSetupRequired`) โหลดก้อน GET `…/service-setup` — ใบอื่นไม่ยิงอะไรเลย
     ⭐ ร่างการแก้อยู่ใน hook (ไม่หายตอนสลับแท็บ) ⇒ ยามออกจากหน้าอ่าน `setup.dirty` ตรง ๆ
     🔴 แดงหลังกดเท่านั้น (กฎ 3) — `submitIssues` ตั้งเมื่อกด "ยื่นอนุมัติ"/"ยื่นตรวจงานบริการ" แล้วไม่ผ่าน
        `{ issues, warnings, flow: 'pipeline'|'backfill', source: 'client'|'server', checkedAt }` · ยื่นผ่าน = ล้าง
        · `source` = ด่านไหนตอบ: 'client' = ด่าน "ยังไม่บันทึก" ของจอ (ยังไม่ได้ถาม server) · 'server' = ก้อน GET สด / 400 ของการยื่น
          การ์ดรางแดงจาก 'server' เท่านั้น (`backfillRailPressed` — แถวของการ์ดคิดจากของที่บันทึกแล้ว · UAT 29/09 ข้อ 1) */
  const setupRequired = serviceSetupRequired(order);
  const setup = useServiceSetup(order?.id, { enabled: setupRequired, customerId: order?.customerId || null });
  const [submitIssues, setSubmitIssues] = useState(null);
  const submitGateRef = useRef(null);
  const submitLineRef = useRef(null);
  /* คำเตือนของฝ่ายขาย (ครอบซ้อน) จากก้อนสดตอนกดยื่น — ส่งผ่าน ref แบบเดียวกับ submitLineRef · อ่านแล้วล้าง */
  const submitWarningsRef = useRef([]);
  /* ตีกลับงานบริการย้อนหลัง (ผู้จัดการฝ่ายขาย) — ReasonDialog ของตัวเอง ไม่ปนกับตีกลับทั้งใบ */
  const [serviceRejectForm, setServiceRejectForm] = useState(null);
  /* เปิดแก้งานบริการหลังอนุมัติ (mig 0396) — `{ reason, version, prompt }` · prompt/version มาจากก้อน GET สดตอนกดปุ่ม */
  const [serviceReopenForm, setServiceReopenForm] = useState(null);
  /* "ไปแก้" ของข้อวันงวดที่รวมหลายงวด (แผงแดง · `dateFill`) = ขอให้แผงงวดเข้าโหมดตั้งวันงวดแล้วเปิด "เติมวันงวดที่ว่าง…" (#1846)
     ⭐ เป็น state ไม่ใช่ ref/อีเวนต์ — แผงงวดเมานต์เฉพาะแท็บการชำระ ⇒ คำขอต้องรอจนแผงเพิ่งเมานต์จากการสลับแท็บอ่านได้
     · `{ issue, includeDated }` ออบเจกต์ใหม่ทุกครั้งที่กด · แผงตอบ `dateFillDone(opened)` แล้วหน้าล้างคำขอ (กลับมาแท็บนี้อีกไม่เปิดซ้ำ) */
  const [dateFillAsk, setDateFillAsk] = useState(null);
  /* ร่างที่ยังไม่บันทึกสามก้อน: ฟอร์มของใบ · วันงวดในโหมดตั้งวัน (#1846) · งานบริการรายบรรทัด (hook) */
  useUnsavedChanges(dirty || datesDirty || setup.dirty);

  const load = useCallback(async () => {
    setError("");
    const [res, filingRes, exciseQuoteRes] = await Promise.all([
      apiFetch(`/api/sales-planning/sales-orders/${id}`),
      apiFetch(`/api/tax/orders/from-sales-order?salesOrderId=${encodeURIComponent(id)}`),
      /* ใบเสนอราคาค่าสรรพสามิตของ SO นี้ (แผนรื้อสรรพสามิต PR3) — ใบที่ยังมีผล · เหตุที่ออกไม่ได้ · การตัดสินไม่เรียกเก็บ */
      apiFetch(`/api/sales-planning/sales-orders/${id}/excise-quotation`),
    ]);
    const exciseQuoteData = await exciseQuoteRes.json().catch(() => ({}));
    setExciseQuoteState(exciseQuoteRes.ok ? exciseQuoteData : { blocker: exciseQuoteData.error || "ตรวจใบค่าสรรพสามิตไม่สำเร็จ" });
    const data = await res.json().catch(() => ({}));
    const filingData = await filingRes.json().catch(() => ({}));
    setFilingState(filingRes.ok
      ? {
        loading: false,
        filing: filingData.filing || null,
        eligible: !!filingData.eligible,
        schemaReady: filingData.schemaReady !== false,
        lines: filingData.lines || [],
        warnings: filingData.warnings || [],
        // ยอดเรียกเก็บรวม VAT 7% แล้ว (มติ 2026-07-26) — ตรงกับยอดสุทธิบนเอกสาร
        amountToCollect: filingData.filing
          ? orderAmountToCollect(filingData.filing)
          : Number(filingData.amountToCollect || 0),
        error: "",
      }
      : {
        loading: false,
        filing: null,
        eligible: false,
        schemaReady: true,
        lines: [],
        warnings: [],
        amountToCollect: 0,
        error: filingData.error || "ตรวจสอบใบยื่นสรรพสามิตไม่สำเร็จ",
      });
    if (!res.ok) {
      setError(data.error || "โหลดใบสั่งขายไม่สำเร็จ");
      setSaveState("error");
      return false;
    }
    setOrder(data);
    setForm({ referenceDoc: data.referenceDoc || "", notes: data.notes || "", deliveryDueDate: data.deliveryDueDate || "" });
    setConfirmation(confirmationDraft(data));
    setConfirmFiles([]);
    setLineNotes({});
    setDirty(false);
    return true;
  }, [id]);
  useEffect(() => { load(); }, [load]);

  /* ดึงกลับมาเฉพาะ "ตัวใบ" — สถานะ/ขั้นอนุมัติ/ขั้นบัญชี ซึ่งเป็นสิ่งที่ปุ่มทุกตัวอ่าน
     ⚠️ **ห้ามใช้ `load()` แทน** — `load` เขียนทับ `form` · `confirmation` · `confirmFiles`
     และสั่ง `setDirty(false)` ⇒ ถ้าเรียกตอนทำรายการไม่ผ่าน มันจะกลืนสิ่งที่ผู้ใช้
     พิมพ์ค้างไว้ แล้วยังบอกว่า "ไม่มีอะไรค้าง" ต่อหน้าเขาอีกที */
  const refreshOrder = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/sales-planning/sales-orders/${id}`);
      if (!res.ok) return;
      const fresh = await res.json().catch(() => null);
      if (fresh) setOrder(fresh);
    } catch { /* รีเฟรชเงียบ — ข้อความที่ผู้ใช้ต้องอ่านคือ error ของ action */ }
  }, [id]);

  /* ── ก้อนงานบริการต้องตามตัวใบให้ทัน ──────────────────────────────────────────────────────────
     ⭐ ตัวใบขยับเวอร์ชัน (ยื่น · อนุมัติ · ดึงกลับ · ย้อน · ตีกลับ) = ขั้น/โหมด/ข้อที่ยังขาดของงานบริการเปลี่ยน
        ⇒ โหลดก้อน GET ใหม่ **ครั้งเดียวต่อเวอร์ชันของใบ** (กันวนเมื่อรูปแบบเวลาของสองเส้นไม่ตรงกันเป๊ะ)
     ⭐ งวด/ช่วงครอบเปลี่ยน (แผงการชำระ) ไม่ขยับเวอร์ชันของใบ ⇒ ผู้เรียกสั่ง `refreshServiceSetup()` เอง
     ⚠️ โหลดไม่ขึ้น = การ์ดขึ้น `setup.error` + ปุ่มลองโหลดอีกครั้ง — ไม่โยนต่อ ไม่เดา */
  const reloadSetup = setup.reload;
  const refreshServiceSetup = useCallback(() => {
    if (!setupRequired) return;
    reloadSetup().catch(() => {});
  }, [setupRequired, reloadSetup]);
  const setupSyncedFor = useRef(null);
  useEffect(() => {
    if (!setupRequired || !order?.updatedAt || !setup.data || setup.loading) return;
    if (setup.data.updatedAt === order.updatedAt || setupSyncedFor.current === order.updatedAt) return;
    setupSyncedFor.current = order.updatedAt;
    reloadSetup().catch(() => {});
  }, [setupRequired, order?.updatedAt, setup.data, setup.loading, reloadSetup]);

  /* โมดัล Admin Override ของใบ pipeline บอกผลของงานบริการจากก้อน GET — เปิดเมื่อไรโหลดสดเมื่อนั้น */
  const overrideOpen = !!overrideForm;
  useEffect(() => {
    if (overrideOpen) refreshServiceSetup();
  }, [overrideOpen, refreshServiceSetup]);

  /* แผงแดงเพิ่งขึ้น = พาไปให้เห็น (ปุ่มยื่นอยู่รางขวา · แผงอยู่บนสุดของคอลัมน์หลัก) */
  useEffect(() => {
    if (submitIssues) submitGateRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [submitIssues]);

  /* ช่องที่ขึ้นแดงหลังกดยื่น — fieldId → ข้อความ (หลายข้อชี้ช่องเดียวกัน = ต่อกัน) · ไม่มีข้อ = Map ว่างตัวเดิม
     ⚠️ memo ตาม `submitIssues` เท่านั้น — ตัวตนของ Map ใหม่ทำให้ตารางลืมว่าช่องไหนแก้ไปแล้ว */
  const serviceHighlight = useMemo(() => {
    if (!submitIssues?.issues?.length) return NO_HIGHLIGHT;
    const map = new Map();
    for (const issue of submitIssues.issues) {
      const fieldId = serviceSetupFieldId(issue);
      if (!fieldId || !issue?.message) continue;
      map.set(fieldId, map.has(fieldId) ? `${map.get(fieldId)} · ${issue.message}` : issue.message);
    }
    return map;
  }, [submitIssues]);

  /* ⭐ `skip` (mig 0404) = ก้อน `view.skip` ของ **คำตอบเดียวกับที่ให้ข้อชุดนี้** (GET สด หรือ 400 ของ route) — ท้ายแผง "ยื่นโดยยังไม่ตั้งงานบริการ"
       วาดจากตัวนี้ ไม่ใช่จากก้อนงานบริการสดของหน้า: แผงคือ "ภาพ ณ ตอนกด" (บันทึกงานบริการแล้วแผงคงเดิม · r2 S9) ⇒ จำนวนบนบรรทัดท้ายแผง
       ต้องเป็นของภาพเดียวกับแถว/ป้าย 'ข้ามได้' (เดิมอ่านก้อนสด ⇒ บันทึกแล้วแถวยัง 7 ข้อแต่ท้ายแผงบอก "ข้าม 6 ข้อ") · ไม่ส่ง = ไม่มีท้ายแผง */
  const showSubmitIssues = (issues, warnings, flow, source, skip = null) => setSubmitIssues({
    issues: Array.isArray(issues) ? issues : [],
    warnings: Array.isArray(warnings) ? warnings : [],
    flow,
    source,
    skip: skip?.visible ? skip : null,
    checkedAt: new Date().toISOString(),
  });

  function updateField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setSaveState("dirty");
    setToast(null);
  }

  /* ── ใบเสนอราคาค่าสรรพสามิต (แผนรื้อสรรพสามิต PR3 · มติ 28/10) — ปุ่มพาไปหน้าออกใบ ยังไม่บันทึกอะไร
     (มติเจ้าของ 29/10 "อยู่ในขั้นแก้ไขก่อน แบบ new ใบเสนอราคา") · เลข QT + สินค้า 04-003 เกิดตอนกดบันทึกที่หน้านั้น ── */
  function createExciseQuote() {
    router.push(newExciseQuotationHref(id, `/sa/sales-orders/${encodeURIComponent(id)}`));
  }

  async function confirmNotBilled(value) {
    setNotBilledError("");
    const ok = await requestAction("set_excise_not_billed", { ...value, expectedUpdatedAt: order?.updatedAt });
    if (ok) setNotBilledOpen(false);
    else setNotBilledError("บันทึกไม่สำเร็จ — ดูข้อความด้านบนของหน้า");
  }

  /* ⭐ ปิด/เปิดยอดค้างค่าสรรพสามิต (แบ่งรอบ · V11) — route ตัดสินซ้ำด้วย exciseRemainderBlocker ตัวเดียวกับปุ่ม */
  async function confirmRemainder(reason) {
    setRemainderError("");
    const action = remainderMode === "reopen" ? "reopen_excise_remainder" : "close_excise_remainder";
    const ok = await requestAction(action, { reason, expectedUpdatedAt: order?.updatedAt });
    if (ok) setRemainderMode("");
    else setRemainderError("บันทึกไม่สำเร็จ — ดูข้อความด้านบนของหน้า");
  }

  function clearNotBilled() {
    setError("");
    setConfirmState({
      title: "ถอนการตัดสินไม่เรียกเก็บในระบบ",
      description: `${order?.orderNumber || "ใบนี้"} จะกลับมาออกใบเสนอราคาค่าสรรพสามิตได้`,
      confirmLabel: "ถอนการตัดสิน",
      showsError: true,
      action: () => requestAction("clear_excise_not_billed", { expectedUpdatedAt: order?.updatedAt }),
    });
  }

  async function requestAction(action, payload = {}) {
    setBusy(action);
    setError("");
    setErrorActionUrl("");
    setToast(null);
    if (action === "save") setSaveState("saving");
    const res = await apiFetch(`/api/sales-planning/sales-orders/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy("");
      /* ⭐ ด่านงานบริการของ route (mig 0392) ตอบ `issues` รายข้อ — ยื่นไม่ผ่าน = ปิดโมดัลแล้ววาดแผงแดง (ข้อเดียวกับ GET)
         · อนุมัติไม่ผ่าน (ของเปลี่ยนระหว่างรออนุมัติ) = ข้อความในโมดัล 3 ข้อแรก — ผู้อนุมัติแก้เองไม่ได้ ต้องตีกลับ */
      const issues = Array.isArray(data.issues) ? data.issues : null;
      if (issues && action === "submit") {
        setConfirmState(null);
        setError("");
        showSubmitIssues(issues, data.warnings, "pipeline", "server", data.skip);
      } else {
        setError(issues ? issuesErrorText(data.error || "อัปเดตใบสั่งขายไม่สำเร็จ", issues) : (data.error || "อัปเดตใบสั่งขายไม่สำเร็จ"));
      }
      /* ⭐ ยื่นโดยยังไม่ตั้งงานบริการ (mig 0404) ไม่ผ่าน = ก้อนงานบริการบนจอเก่าแล้วเสมอ (ใบขยับ · งานบริการครบไปแล้ว · ข้ามไม่ได้แล้ว)
         ⇒ โหลดใหม่ทุกกรณี
         🔴 **ทักเหตุทุกครั้ง** (ไม่ใช่เฉพาะตอน route ตอบ `issues`): โมดัลยืนยันของปุ่มนี้ปิดเสมอ และแถบ error ของหน้าอยู่ **เหนือ** แผงแดงที่ผู้ใช้
            มองอยู่ (พ้นจอ 228–1,040px ตามความกว้าง — ตรวจทานรอบสุดท้าย) ⇒ ไม่ทัก = โมดัลปิดแล้วไม่มีอะไรบอกว่าทำไมไม่ผ่าน
            (แท็บค้าง 409 · ยังไม่มีลายเซ็น · รอบขายค้าง · หลักฐานยืนยันคำสั่งซื้อ · 500) · ยังไม่มีลายเซ็น = ทักพร้อมปุ่มไปหน้าบัญชี
            (ลิงก์เดียวกับแถบ error — `accountUrl` ของ route) */
      if (action === "submit" && payload.deferServiceSetup) {
        const accountUrl = data.accountUrl || "";
        notifyToast.error(data.error || SERVICE_DEFER_TEXT.failed, accountUrl
          ? { action: { label: "ไปบัญชีของฉัน", onClick: () => router.push(accountUrl) } }
          : {});
      }
      if (issues || payload.deferServiceSetup) refreshServiceSetup();
      setErrorActionUrl(data.accountUrl || "");
      if (action === "save") setSaveState("error");
      /* ⭐ **ตีกลับ = จอไม่ตรงกับของจริงแล้ว ⇒ ดึงตัวใบกลับมา** — ด่านของ SO อ่านแถวสด
         ทุกครั้ง (ขั้นยื่น/อนุมัติ/บัญชีตรวจใช้ RPC ที่ตรวจ `expectedUpdatedAt` ซ้ำอีกชั้น)
         ⇒ ข้อความอย่าง "ใบนี้อนุมัติแล้ว" แปลว่ามีคนกดไปก่อน ไม่ใช่ผู้ใช้กดผิด
         ของเดิมปุ่มค้างอยู่ครบ คนกดซ้ำได้ข้อความเดิมจนต้อง F5 เอง */
      refreshOrder();
      return false;
    }
    /* ⚠️ สำเร็จแต่ของที่ตามหลังไม่ครบ (เช่นยกเลิก/ย้ายเอกสาร FM-SA-04 ของใบนี้ไม่สำเร็จ · mig 0370)
       — API ตอบ 2xx พร้อม `warning` ⇒ ต้องขึ้นบนจอ ไม่ใช่กลืนไปกับ "อัปเดตเรียบร้อย" (lib/apiWarnings)
       · ใช้ทักกลางของแอป เพราะทาง revise พาไปหน้าใบใหม่ทันที ทักของหน้านี้จะหายไปกับหน้า */
    const warning = responseWarningText(data);
    if (warning) notifyToast.warning(warning, RESPONSE_WARNING_TOAST);
    /* ⭐ อนุมัติแบบ Actual รายงวด (mig 0412): ใบอนุมัติแล้ว แต่ขั้นนับงวดแรก (start RPC — คำขอแยกหลังตรึงงวด) ล้ม
       ⇒ ทักโทนเตือนพร้อมทางกู้ ไม่กลืนไปกับ "อนุมัติแล้ว" · ทักกลางของแอปค้างนานพอให้อ่านจบ (RESPONSE_WARNING_TOAST) */
    if (action === "approve" && data?.installmentActualStartFailed) {
      notifyToast.warning(data.installmentActualNoRows ? APPROVE_INSTALLMENT_NO_ROWS_TOAST
        : data.installmentFreezeFailed ? approveFreezeFailedToast(data.installmentActualAlreadyCounted)
          : data.installmentActualAlreadyCounted ? APPROVE_INSTALLMENT_START_LEFT_TOAST : APPROVE_INSTALLMENT_START_FAILED_TOAST,
        RESPONSE_WARNING_TOAST);
    }
    if (action === "revise" && data?.id) {
      setBusy("");
      setToast({ kind: "success", msg: ACTION_MESSAGE.revise });
      router.push(`/sa/sales-orders/${data.id}`);
      return data;
    }
    /* ยื่นผ่าน = แผงแดงของรอบก่อนหมดความหมาย */
    if (action === "submit") setSubmitIssues(null);
    await load();
    setBusy("");
    /* ใบที่อนุมัติโดยข้ามการตั้งงานบริการ (mig 0404) — ตัดสินจากแถวที่ route คืน (ดูคอมเมนต์ของ msg) · ใช้ทั้งกิ่งรายงวดและกิ่งงานบริการ */
    const approvedDeferred = action === "approve" && setupRequired && serviceSetupDeferred(data)?.stage === "approved";
    setToast({
      kind: action === "withdraw" || (action === "actual_start" && !(Number(data?.counted) > 0)) ? "info" : "success",
      /* ⚠️ ข้อความของใบปกติพูดว่า "อัปเดต Actual แล้ว" ซึ่งไม่จริงกับใบย้อนหลังสักตัวอักษร —
         ของใบนี้บอกสิ่งที่เกิดจริง (อนุมัติ: เอกสารแทนสัญญาได้เลข CT · งวดขึ้นคิวบัญชี · โซนขึ้นคิว TS ·
         ยกเลิก: สัญญาถูกยกเลิกตาม · งวดยกมาเป็นโมฆะ · ทางคีย์ใหม่ — จากคำตอบของ route · มติ 24/09)
         ⭐ ใบบริการที่อนุมัติแล้วเปิดงานให้ TS (mig 0392 · `termsOpened` จาก route) = บอกจำนวนโซนที่เปิด (ภาคผนวก A.5)
         ⭐ ใบที่ยื่นโดยยังไม่ตั้งงานบริการ (mig 0404): อนุมัติแล้ว **ไม่** เปิดงานให้ TS — ตัดสินจาก **แถวที่ route คืน** ด้วยตัวตัดสินกลาง
            (`serviceSetupDeferred(data)` = อนุมัติแล้ว ยังไม่ประทับ และมีตราการข้าม) ไม่ใช่จากด่านบนจอ: ถ้าฐานเห็นว่าครบแล้วมันเปิดงานให้ TS
            ตามปกติ แถวที่คืนจะประทับแล้ว ⇒ ตกไปกิ่ง "เปิดงานบริการ n โซนให้ TS" เอง · ยื่นแบบข้าม = ทักว่าข้ามไว้ ตั้งได้หลังอนุมัติ */
      msg: (action === "approve" && isHistoricalOrder(order)
        ? HISTORICAL_APPROVE_TOAST
        /* ใบที่เลือก "นับ Actual รายงวด" (mig 0412) — ข้อความของแบบเต็ม ("อัปเดต Actual แล้ว") ไม่จริง: นับเฉพาะงวดที่นับได้ตอนอนุมัติ
           · ขั้นนับล้ม = ทักเตือนข้างบนพาไปทางกู้ ที่นี่บอกแค่ว่าใบอนุมัติแล้ว
           🐞 review รอบห้า 27/10 (มติข้อ 6): กิ่งนี้มาก่อนกิ่งงานบริการ — ทักของใบที่ข้ามการตั้งงานบริการพูด "นับ Actual แล้ว" (แบบเต็ม)
              ⇒ ใบงานบริการแบบรายงวดได้ทักรายงวด + ท้ายเรื่องงานบริการ (approveServiceSuffix) */
        : action === "approve" && payload.actualMode === ACTUAL_MODE_INSTALLMENT
          ? approveInstallmentToast(data, { rows: installments, countRestDone: installmentActualCountRestDone(installments) })
            + approveServiceSuffix(approvedDeferred, Number(data?.termsOpened) || 0)
          /* "ไม่นับ Actual" (mig 0439) — ทักงานบริการ/ทักเดิมพูด "นับ Actual แล้ว" ซึ่งไม่จริง ⇒ ท่าเดียวกับใบรายงวด: ทักของแบบนี้ + ท้ายเรื่องงานบริการ */
          : action === "approve" && payload.actualMode === ACTUAL_MODE_NONE
            ? APPROVED_NONE_TEXT + approveServiceSuffix(approvedDeferred, Number(data?.termsOpened) || 0)
          : action === "revoke" && isNoActualOrder(order)
            ? "ย้อนการอนุมัติแล้ว — ใบนี้ไม่นับ Actual จึงไม่มียอดหลุด · ขั้นถัดไปคือออก Rev."
          : action === "cancel" && isNoActualOrder(order)
            ? "ยกเลิก SO แล้ว — ใบนี้ไม่นับ Actual จึงไม่มียอดหลุด"
          : approvedDeferred
            ? SERVICE_DEFERRED_TEXT.approvedToast
            : action === "approve" && Number(data?.termsOpened) > 0
              ? `อนุมัติแล้ว · เปิดงานบริการ ${fmtNumber(Number(data.termsOpened))} โซนให้ TS`
            : action === "actual_start"
              ? actualStartToast(data, installmentActualCountRestDone(installments))
            : action === "submit" && payload.deferServiceSetup
              ? SERVICE_DEFER_TEXT.toast
              : action === "cancel" && isHistoricalOrder(order)
                ? historicalCancelToast(data)
                : ACTION_MESSAGE[action]) || "อัปเดตเรียบร้อยแล้ว",
    });
    if (action === "save") setSaveState("saved");
    return data || true;
  }

  async function save() {
    /* หมายเหตุรายการไปกับก้อนเดียวกัน — เฉพาะบรรทัดที่ต่างจากของเดิม (ไม่เปลี่ยน = ไม่ส่งคีย์ · route ไม่แตะบรรทัด)
       ยาวเกินตัดสินก่อนอัปไฟล์ — ช่องขึ้นแดงอยู่แล้ว ไม่ต้องรออัปไฟล์เสร็จแล้วค่อยโดนตีกลับ */
    const lineNotesPatch = changedLineNotes(lineNotes, order.lines);
    if (lineNotesPatch && Object.values(lineNotesPatch).some(lineNoteTooLong)) {
      setError(SO_LINE_NOTE_TEXT.tooLong);
      return;
    }
    /* ⚠️ ไฟล์เอกสารยืนยันอัปก่อนบันทึก แล้วส่งไปทั้งก้อน — ที่เก็บของมันคือโฟลเดอร์ของ
       **ใบเสนอราคาต้นทาง** (ไฟล์ถูกอัปตั้งแต่ตอนสร้างใบซึ่งใบยังไม่มี id) จึงใช้
       entityType เดียวกับหน้าสร้าง เพื่อให้ทั้งสองทางลงที่เดียวกัน */
    let attachments = confirmation.attachments || [];
    if (confirmFiles.length) {
      setBusy("save");
      try {
        const uploaded = [];
        for (const file of confirmFiles) {
          const ref = await uploadFileBytes({
            file, entityType: "sales_order_confirmation", entityId: order.quotationId,
          });
          uploaded.push({
            fileUrl: ref.url || null,
            driveFileId: ref.driveFileId || null,
            storageBucket: ref.storageBucket || null,
            storagePath: ref.storagePath || null,
            fileName: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
          });
        }
        attachments = [...attachments, ...uploaded];
      } catch (uploadError) {
        setBusy("");
        setError(uploadError.message || "อัปโหลดเอกสารยืนยันไม่สำเร็จ");
        return;
      }
    }
    const saved = await requestAction("save", {
      ...form, confirmation: { ...confirmation, attachments }, ...(lineNotesPatch ? { lineNotes: lineNotesPatch } : {}),
    });
    if (!saved) return;
    setConfirmFiles([]);
    setEditMode(false);
  }

  /* สองบรรทัดของ **ทุกการยื่น** (ยื่นอนุมัติปกติ · ยื่นโดยยังไม่ตั้งงานบริการ — mig 0404): เอกสารล็อก + ยอดขึ้นเป็น "รออนุมัติ"
     เขียนที่เดียว ⇒ สองโมดัลบอกทางของเงินด้วยคำเดียวกันเสมอ (กติกา approval-confirm-modals #1223) */
  function submitMoneyLines() {
    return [
      "หลังยื่นแล้วเอกสารจะถูกล็อก ผู้ยื่นดึงเอกสารของตัวเองกลับได้",
      isExciseOrder(order) ? EXCISE_ORDER_MODAL_COPY.submit
        : `ยอด ${fmtMoney(order.actualAmount)} (ก่อน VAT) จะขึ้นเป็น "${PENDING_APPROVAL_LABEL}" บนภาพรวม ดีล และโครงการ — ยังไม่นับเป็น Actual จนกว่าจะอนุมัติ`,
    ];
  }

  /* ⭐ จังหวะที่ยอดกลายเป็น "รออนุมัติ" คือปุ่มนี้ (มติผู้ใช้ 2026-09-11 · mig 0353) — โมดัล
     ต้องบอกว่าเงินไปอยู่ไหน ไม่ใช่บอกแค่ว่าเอกสารถูกล็อก (กติกา approval-confirm-modals #1223) */
  function openSubmitConfirm() {
    // เปิดโมดัลที่โชว์ error ของหน้า ⇒ ล้างของรอบก่อนทิ้ง (ดูคอมเมนต์ที่ `showsError` ข้างล่าง)
    setError("");
    /* ⭐ งานบริการ (mig 0392): บรรทัด "ส่งการตั้งค่างานบริการ (…) ให้ผู้อนุมัติตรวจ" จากก้อน GET สดที่ `pressSubmit` เพิ่งโหลด
       (ภาคผนวก A.5) — ส่งผ่าน ref เพราะ closure ของการกดครั้งนี้ยังเห็นก้อนเก่าของ render ก่อนหน้า · อ่านแล้วล้างทิ้ง */
    const submitLine = submitLineRef.current;
    submitLineRef.current = null;
    const warningLines = submitWarningsRef.current;
    submitWarningsRef.current = [];
    /* ⭐ SO ค่าสรรพสามิต: ช่อง "วันที่ส่งของ" ในโมดัลก่อนกดยื่น — เห็น + แก้ได้ (มติเจ้าของ 25/11) · ตั้งต้นจากวันของใบ (ว่าง = ให้ใส่ในโมดัล)
       ปุ่มยื่นส่งวันในช่องไปกับคำขอ (route บันทึกลงใบก่อนยื่น · `applySubmitDeliveryDate`) — อ่านผ่าน ref เพราะ action ถูกสร้างตอนเปิดโมดัล */
    const exciseDelivery = isExciseOrder(order);
    if (exciseDelivery) chooseSubmitDeliveryDate(order.deliveryDueDate || "");
    setConfirmState({
      title: "ยื่นอนุมัติ ใบสั่งขาย",
      exciseDelivery,
      description: `ยืนยันยื่น ${order.orderNumber} ให้ AE Supervisor ตรวจอนุมัติหรือไม่`,
      detail: [
        ...submitMoneyLines(),
        submitLine,
        ...warningLines,
      ].filter(Boolean).join("\n"),
      confirmLabel: "ยื่นอนุมัติ",
      /* 🐞 เหตุที่ API ปฏิเสธการยื่นต้องอ่านได้ **ในโมดัลที่ยังเปิดอยู่** — แถบ error ของหน้าอยู่บนสุด
         ของคอลัมน์ ⇒ โมดัลบังไว้หมด · ด่านของ `submit` ตอบหลายข้อจริง ๆ (ใบขยับไปแล้ว · ยังไม่มี
         หลักฐานยืนยันคำสั่งซื้อ · บรรทัดไม่ครบ) ⇒ เงียบแล้วคนกดจะกดซ้ำโดยไม่รู้ว่าติดอะไร */
      showsError: true,
      action: exciseDelivery ? submitWithDeliveryDate : () => requestAction("submit"),
    });
  }

  /* ช่องวันที่ส่งของในโมดัลยื่น (SO ค่าสรรพสามิต) — state วาดช่อง · ref ให้ `confirmState.action` (สร้างตอนเปิด) อ่านค่าล่าสุด */
  function chooseSubmitDeliveryDate(next) {
    submitDeliveryDateRef.current = next || "";
    setSubmitDeliveryDate(next || "");
  }

  /* ยื่นใบค่าสรรพสามิตพร้อมวันในช่อง — ว่าง = ไม่ยิง บอกเหตุในโมดัล (โมดัลค้าง) · ด่านจริงอยู่ที่ route ตัวเดียวกัน */
  async function submitWithDeliveryDate() {
    const date = submitDeliveryDateRef.current;
    if (!date) {
      setError(EXCISE_DELIVERY_DATE_TEXT.required);
      return false;
    }
    return requestAction("submit", { deliveryDueDate: date });
  }

  /* ⭐ งานบริการรายบรรทัด (mig 0392 · แผน §2.10 ข้อ 5) — ด่านก่อนเปิดโมดัล "ยื่นอนุมัติ" / "ยื่นตรวจงานบริการ"
     1) มีการแก้ที่ยังไม่บันทึก = ข้อเดียว "ยังไม่บันทึก" (ตรวจของที่ไม่ได้บันทึกไม่ได้) · 2) โหลดก้อน GET สด แล้วใช้
     ข้อที่ยังขาดของ server (ตัวเดียวกับด่านของ route) · ติด = แผงแดง ไม่เปิดโมดัล · ผ่าน = คืนก้อนสดให้ผู้เรียกเปิดโมดัล
     🔴 โหลดไม่ขึ้น = บอกว่าโหลดไม่ขึ้น ไม่ถือว่า "ผ่าน" (ห้ามเดา) */
  /* ก้อน GET ของงานบริการ **สด** ตอนจะกด (ไม่ใช่ตอนเปิดหน้าไว้เมื่อชั่วโมงก่อน) — โหลดไม่ขึ้น = บอกเหตุ + null */
  async function freshServiceView() {
    setBusy("service-check");
    try {
      const fresh = await setup.reload();
      if (!fresh) setError("โหลดงานบริการไม่สำเร็จ");
      return fresh || null;
    } catch (loadError) {
      setError(loadError?.message || "โหลดงานบริการไม่สำเร็จ");
      return null;
    } finally {
      setBusy("");
    }
  }

  async function serviceGateBeforeSubmit(flow) {
    setError("");
    if (setup.dirty) {
      showSubmitIssues(serviceSetupIssues({ unsaved: true }), [], flow, "client");
      return null;
    }
    const fresh = await freshServiceView();
    if (!fresh) return null;
    if (Array.isArray(fresh.issues) && fresh.issues.length) {
      showSubmitIssues(fresh.issues, fresh.warnings, flow, "server", flow === "pipeline" ? fresh.skip : null);
      return null;
    }
    setSubmitIssues(null);
    return fresh;
  }

  /* ปุ่ม "ยื่นอนุมัติ" ของใบ pipeline — ใบที่ไม่ต้องตั้งงานบริการเปิดโมดัลเดิมทันที */
  async function pressSubmit() {
    /* SO ค่าสรรพสามิตที่ยังไม่มีวันที่ส่งของ = เปิดโมดัลให้ใส่ในช่อง (มติ 25/11 "แก้ได้ในป๊อป") · ยื่นว่างไม่ได้ (`submitWithDeliveryDate` + route) */
    if (!setupRequired) {
      submitLineRef.current = null;
      submitWarningsRef.current = [];
      openSubmitConfirm();
      return;
    }
    const fresh = await serviceGateBeforeSubmit("pipeline");
    if (!fresh) return;
    submitLineRef.current = fresh.submitLine || null;
    submitWarningsRef.current = saWarningLines(fresh.warnings);
    openSubmitConfirm();
  }

  /* ── ปุ่ม "ยื่นโดยยังไม่ตั้งงานบริการ" บนแผงแดง (mig 0404 · มติเจ้าของ 01/10 "ผูกรอบบริการให้ข้ามได้ มาใส่ทีหลัง Actual ได้"
        → ทาง "ฝ่ายขายกดข้ามเอง" · แผน IMPL_PLAN_DEFER §5.2) ────────────────────────────────────────────────────────────
     ⭐ ปุ่มบนแผง **กดได้เสมอ** — ทุกการกดมาถึงที่นี่ แล้วโหลดก้อน GET **สด** ก่อนตัดสิน (หน้าเปิดทิ้งไว้ งานบริการอาจครบ/ใบถูกยื่นไปแล้ว/
       ติดด่านไปแล้ว) · ตัวตัดสินทั้งหมดอยู่ที่ server (`view.skip` = `serviceSetupSkipState`) — หน้านี้ไม่คิดเองว่าข้ามได้ไหม
       1) มีการแก้งานบริการที่ยังไม่บันทึก = ข้อเดียว "ยังไม่บันทึก" (ด่านของจอ · เหมือนยื่นอนุมัติ)
       2) สดบอกว่าปุ่มไม่ควรมีแล้ว (`skip.visible` false): ยังเป็นร่างและยังมีข้อ = แผงแดงของสด + ทักว่าข้ามไม่ได้แล้ว ·
          ยังเป็นร่างและครบแล้ว = ล้างแผง + ทักให้กดยื่นอนุมัติตามปกติ · ใบไม่ใช่ร่างแล้ว = ล้างแผง + ทักว่าข้ามไม่ได้แล้ว · โหลดตัวใบตาม
       3) ติดด่าน (`blockedReason`: ยังเหลือข้อที่ข้ามไม่ได้ · ใบเดิมของ Rev. ยังเดินรอบบริการ) = แผงแดงของสด + ทักเหตุ ไม่เปิดโมดัล
       4) ข้ามได้ = โมดัลยืนยันที่บอกผล (`skip.prompt` ของ server + สองบรรทัดของการยื่น + คำเตือนของฝ่ายขาย)
     ⭐ ยิง `PATCH { action: "submit", deferServiceSetup: true, expectedUpdatedAt }` — เวอร์ชันของก้อนสดที่โมดัลโชว์ **ตามตัวอักษร**
       (ผ่าน Date = ไมโครวินาทีหาย ⇒ 409 ทุกครั้ง) · ไม่ลองซ้ำ (requestAction → apiFetch PATCH)
     ⭐ โมดัล **ปิดเสมอ** หลังยิง — เวอร์ชันที่โมดัลถือใช้ได้ครั้งเดียว (ค้างไว้ = กดซ้ำได้ 409 ทุกรอบ) · เหตุที่ไม่ผ่าน **ทักในจอทุกครั้ง**
       (`requestAction` — แถบ error ของหน้าอยู่เหนือแผงแดง พ้นจอ) + แถบ error ของหน้า หรือเป็นแผงแดงเมื่อ route ตอบ `issues`
       · `requestAction` ไม่จับ throw (เน็ตหลุด) ⇒ จับที่นี่: คืน busy + ขึ้นแถบ error + ทัก
     ⭐ ฟอร์มเอกสารของใบมีของที่ยังไม่บันทึก = ไม่ยิง บอกเหตุตอนกด (`SERVICE_DEFER_TEXT.unsavedDocument`) — ก่อนด่านอื่นทั้งหมด */
  async function pressSkipSubmit() {
    setError("");
    /* 🔴 ฟอร์มเอกสารของใบมีของที่ยังไม่บันทึก (โหมด ‘แก้ไขข้อมูล’ · ไฟล์ยืนยันคำสั่งซื้อที่เลือกค้าง · ร่างวันของงวด) = ไม่ยิง บอกเหตุตอนกด
       ปุ่ม ‘ยื่นอนุมัติ’ ปกติหายไประหว่างแก้ (เหลือ ‘บันทึกร่าง’) แต่แผงแดงกับปุ่มนี้ยังอยู่ — ยื่นตอนนี้ `load()` เขียนทับฟอร์ม ของที่พิมพ์ค้าง
       หายเงียบ แล้วใบล็อก (จะแก้ต้องดึงกลับ ซึ่งล้างการข้ามด้วย · ตรวจทานรอบสุดท้าย) */
    if (dirty || datesDirty || confirmFiles.length) {
      notifyToast.error(SERVICE_DEFER_TEXT.unsavedDocument);
      return;
    }
    if (setup.dirty) {
      showSubmitIssues(serviceSetupIssues({ unsaved: true }), [], "pipeline", "client");
      return;
    }
    const fresh = await freshServiceView();
    if (!fresh) {
      /* โหลดก้อนสดไม่ขึ้น: เหตุอยู่ที่แถบ error ของหน้า (เหนือแผงแดง — พ้นจอ) ⇒ ทักซ้ำในจอที่ผู้ใช้มองอยู่ */
      notifyToast.error(SERVICE_DEFER_TEXT.loadFailed);
      return;
    }
    const skip = fresh.skip || null;
    if (!skip?.visible) {
      const stillDraft = fresh.flow === "pipeline";
      if (stillDraft && fresh.issues?.length) {
        showSubmitIssues(fresh.issues, fresh.warnings, "pipeline", "server");
        notifyToast.error(SERVICE_DEFER_TEXT.gone);
      } else {
        setSubmitIssues(null);
        if (stillDraft) notifyToast.info(SERVICE_DEFER_TEXT.complete);
        else notifyToast.error(SERVICE_DEFER_TEXT.gone);
      }
      refreshOrder();
      return;
    }
    /* แผงแดง = ภาพของก้อนสด (ข้อ/ป้าย 'ข้ามได้'/บรรทัดท้ายแผงตรงกับสิ่งที่กำลังจะยืนยัน)
       + ข้อเงินที่การยื่นแบบข้ามต้องการเพิ่มบนใบที่ยังไม่ตอบ 'งานบริการ?' (`skip.extraIssues` — งวดชำระ/วันวางบิล/กำหนดชำระ · ไม่ใช่ข้อของการยื่นปกติ
         จึงไม่อยู่ใน `fresh.issues`) ⇒ กดแล้วติด = เห็นเป็นแถวพร้อม "ไปแก้" ไม่ใช่แค่ตัวเลขบนบรรทัดท้ายแผง */
    showSubmitIssues([...(fresh.issues || []), ...(skip.extraIssues || [])], fresh.warnings, "pipeline", "server", skip);
    if (skip.blockedReason || !skip.prompt) {
      notifyToast.error(skip.blockedReason || SERVICE_DEFER_TEXT.gone);
      return;
    }
    const version = fresh.updatedAt ?? null;
    setConfirmState({
      ...approvalPrompt({
        title: skip.prompt.title,
        subject: skip.prompt.subject,
        verb: skip.prompt.verb,
        effects: [...submitMoneyLines(), ...skip.prompt.effects, ...saWarningLines(fresh.warnings)],
        confirmLabel: skip.prompt.confirmLabel,
      }),
      tone: "warning",
      showsError: true,
      action: async () => {
        try {
          await requestAction("submit", { deferServiceSetup: true, expectedUpdatedAt: version });
        } catch (failure) {
          /* เน็ตหลุดกลางทาง: requestAction ไม่ได้จับ ⇒ คืน busy + แถบ error + ทักในจอ (โมดัลกำลังจะปิด · แถบ error อยู่เหนือแผงแดง) */
          const message = failure?.message || SERVICE_DEFER_TEXT.failed;
          setBusy("");
          setError(message);
          notifyToast.error(message);
        }
        return true;
      },
    });
  }

  /* ── งานบริการย้อนหลัง (ใบที่อนุมัติแล้ว · D11/D12) — ยื่นตรวจ · อนุมัติ · ตีกลับ ผ่าน POST `…/service-setup` ──────
     ⭐ ส่ง `updatedAt` ของก้อน GET **ตามตัวอักษร** (แปลงผ่าน Date = ไมโครวินาทีหาย ⇒ 409 ทุกครั้ง)
     ⭐ ยื่น/อนุมัติส่ง **เวอร์ชันของก้อนสดที่โมดัลโชว์** (`expectedUpdatedAt` ที่ผู้เปิดโมดัลส่งมา) — lambda ของโมดัลจับ
       `setup` ของ render ตอนกด (ก่อนโหลดสด) ⇒ ใช้ค่าตั้งต้นเมื่อไร ใบที่ขยับจากอีกหน้าต่างได้ 409 ทุกครั้งที่กดซ้ำ
     ⭐ 409 ที่ไม่มีข้อที่ยังขาด (ใบขยับระหว่างเปิดโมดัล) = ปิดโมดัล — กดปุ่มบนรางใหม่ได้โมดัลของก้อนสด
     ⚠️ ไม่ลองซ้ำเอง (apiJson ไม่ retry POST) — ยิงซ้ำหลังเขียนสำเร็จแล้วได้ 409 ที่ทำให้เข้าใจผิดว่าไม่สำเร็จ
     ⭐ ยื่นแล้วติด (400 `issues`) = ปิดโมดัลแล้ววาดแผงแดง · อนุมัติแล้วติด (409 `issues`) = ข้อความในโมดัล */
  async function runServiceBackfill(action, extra = {}, expectedUpdatedAt = setup.data?.updatedAt ?? null) {
    setBusy(`service-${action}`);
    setError("");
    setToast(null);
    try {
      const data = await apiJson(`/api/sales-planning/sales-orders/${id}/service-setup`, {
        method: "POST",
        json: { action, expectedUpdatedAt, ...extra },
        fallbackError: SERVICE_BACKFILL_FAILED[action],
      });
      if (action === "submit") setSubmitIssues(null);
      await refreshOrder();
      refreshServiceSetup();
      setToast({ kind: action === "reject" ? "info" : "success", msg: SERVICE_BACKFILL_TOAST[action](data) });
      return true;
    } catch (failure) {
      const issues = Array.isArray(failure?.data?.issues) ? failure.data.issues : null;
      if (issues && action === "submit") {
        setConfirmState(null);
        showSubmitIssues(issues, failure.data.warnings, "backfill", "server");
      } else {
        setError(issues ? issuesErrorText(failure.message, issues) : (failure?.message || SERVICE_BACKFILL_FAILED[action]));
      }
      if (failure?.status === 409 && !issues) setConfirmState(null);
      if (failure?.status === 409 || issues) {
        refreshOrder();
        refreshServiceSetup();
      }
      return false;
    } finally {
      setBusy("");
    }
  }

  /* ปุ่ม "ยื่นตรวจงานบริการ" บนการ์ดราง — ด่านเดียวกับยื่นอนุมัติ แล้วเปิดโมดัลยืนยัน (ถอนเองไม่ได้ · ยอดไม่เปลี่ยน · D12) */
  async function pressBackfillSubmit() {
    const fresh = await serviceGateBeforeSubmit("backfill");
    if (!fresh) return;
    if (!fresh.backfillSubmitPrompt || !fresh.backfill?.canSubmit) {
      setError("ใบนี้ยื่นตรวจงานบริการไม่ได้แล้ว — โหลดหน้าใหม่");
      return;
    }
    setError("");
    const version = fresh.updatedAt ?? null;
    setConfirmState({
      ...approvalPrompt({
        ...fresh.backfillSubmitPrompt,
        checklist: [...(fresh.backfillSubmitPrompt.checklist || []), ...saWarningLines(fresh.warnings)],
        verb: "ยื่นตรวจ",
      }),
      showsError: true,
      action: () => runServiceBackfill("submit", {}, version),
    });
  }

  /* ปุ่ม "อนุมัติงานบริการ" (ผู้จัดการฝ่ายขาย) — โมดัลบอกผลจากก้อน GET สด · Admin ที่ยื่นเองต้องใส่เหตุผล 10–500 ตัวอักษร */
  async function openBackfillApprove() {
    const fresh = await freshServiceView();
    if (!fresh) return;
    if (!fresh.backfill?.canReview) {
      setError("งานบริการของใบนี้ไม่ได้รอตรวจแล้ว — โหลดหน้าใหม่");
      return;
    }
    const needsOverrideReason = !!fresh.backfill.needsOverrideReason;
    const version = fresh.updatedAt ?? null;
    setError("");
    setOverrideReason("");
    overrideReasonRef.current = "";
    setConfirmState({
      ...approvalPrompt({
        title: "อนุมัติงานบริการของใบสั่งขาย",
        subject: fresh.approvalSubject,
        checklist: fresh.approvalChecklist,
        effects: fresh.approvalEffects,
        confirmLabel: "อนุมัติงานบริการ",
        /* ใบอนุมัติไปแล้ว — คำถามต้องพูดถึงงานบริการของใบ ไม่ใช่ "ยืนยันอนุมัติ SO-…" (คล้ายอนุมัติใบที่นับ Actual) */
        verb: "อนุมัติงานบริการของ",
      }),
      overrideReason: needsOverrideReason,
      overrideRequired: needsOverrideReason,
      overridePlaceholder: "เหตุผลที่อนุมัติงานบริการที่ตัวเองยื่น",
      showsError: true,
      action: () => {
        /* คำใบ้ก่อนยิง — route/RPC ตรวจซ้ำ (10–500 ตัวอักษร) */
        if (needsOverrideReason && overrideReasonRef.current.trim().length < 10) {
          setError("Admin Override ต้องระบุเหตุผล 10–500 ตัวอักษร");
          return false;
        }
        return runServiceBackfill("approve", needsOverrideReason ? { overrideReason: overrideReasonRef.current } : {}, version);
      },
    });
    /* ของเปลี่ยนหลังยื่น = route จะตีกลับ 409 ด้วยข้อเดียวกัน — บอกตั้งแต่เปิดโมดัล (ผู้จัดการตีกลับให้ฝ่ายขายแก้แทน) */
    if (fresh.issues?.length) setError(issuesErrorText(serviceApproveBlockedText(fresh.issues.length), fresh.issues));
  }

  function openBackfillReject() {
    setError("");
    setServiceRejectForm({ reason: "" });
  }

  async function submitBackfillReject() {
    const reason = String(serviceRejectForm?.reason || "").trim();
    if (reason.length < 10) return;
    const ok = await runServiceBackfill("reject", { reason });
    if (ok) setServiceRejectForm(null);
  }

  /* ── ปุ่ม "แก้งานบริการ" บนหัวการ์ดงานบริการ (mig 0396 · แผน IMPL_PLAN_REOPEN §6.2) ─────────────────────────────
     ⭐ **ทุกการกดมาถึงที่นี่** (การ์ดไม่ตอบจากก้อนเก่า — ตรวจทาน ui-stale-reopen-blocker) ⇒ โหลดก้อน GET **สด** ก่อนเสมอ:
       หน้าเปิดทิ้งไว้ TS อาจตั้งรอบไปแล้ว หรือบัญชี/TS แก้ต้นเหตุที่บล็อกไปแล้ว · สดบอกว่าปุ่มหาย/ติดด่าน = toast บอกเหตุ ไม่เปิดโมดัล
     ⭐ เหตุผลบังคับ 10–500 ตัวอักษร ⇒ ReasonDialog (กติกาของหน้า: เหตุผลบังคับห้ามอยู่ใน ConfirmDialog) · ผลมาจาก `view.reopen.prompt`
     ⭐ ส่ง `updatedAt` ของก้อนสด **ตามตัวอักษร** · ไม่ลองซ้ำ (apiJson ไม่ retry POST) */
  async function openServiceReopen() {
    setError("");
    const fresh = await freshServiceView();
    if (!fresh) return;
    const reopen = fresh.reopen || null;
    if (!reopen?.canReopen || (!reopen.blockedReason && !reopen.prompt)) {
      notifyToast.error(SERVICE_REOPEN_TEXT.gone);
      return;
    }
    if (reopen.blockedReason) {
      notifyToast.error(reopen.blockedReason);
      return;
    }
    setServiceReopenForm({ reason: "", version: fresh.updatedAt ?? null, prompt: approvalPrompt(reopen.prompt) });
  }

  /* ยืนยันเปิดแก้ — สำเร็จ = ปิดโมดัล (runServiceBackfill โหลดใบ + งานบริการใหม่ · ทักจำนวนรอบขายที่ถอน)
     ไม่สำเร็จ = อ่านก้อนสดอีกรอบก่อนตัดสิน:
       · 🐞 ตรวจทาน ui-reopen-lost-response: POST ไม่ลองซ้ำ ⇒ คำตอบหายกลางทาง (ApiNetworkError ไม่มี status) ทั้งที่ฐานเปิดแก้ไปแล้ว
         ⇒ ก้อนสดบอก `reopened` ด้วยเหตุผลเดียวกับที่เราส่ง = **สำเร็จจริง** — ปิดโมดัล ล้างเหตุ โหลดใบ ทักสำเร็จ
         (เดิมโมดัลค้าง "เชื่อมต่อไม่ได้ ลองอีกครั้ง" แล้วกดซ้ำได้ 409 "โหลดหน้าใหม่" — จอบอกล้มเหลวทั้งที่ทำไปแล้ว)
       · ใบขยับจากอีกหน้าต่าง (409 stale) ⇒ เวอร์ชัน/ผลในโมดัลตามของใหม่ เหตุผลที่พิมพ์ไว้ไม่หาย
       · สดบอกว่าติดด่าน/ปุ่มหาย ⇒ โมดัลคงเดิม (เหตุของ server อยู่ในโมดัลแล้ว) — ไม่มีทางตันที่กดซ้ำแล้ว 409 ทุกรอบ */
  async function submitServiceReopen() {
    const form = serviceReopenForm;
    const reason = String(form?.reason || "").trim();
    if (!form || reason.length < SERVICE_REOPEN_TEXT.reasonMin) return;
    const ok = await runServiceBackfill("reopen", { reason }, form.version);
    if (ok) {
      setServiceReopenForm(null);
      return;
    }
    const fresh = await setup.reload().catch(() => null);
    if (fresh?.reopened && String(fresh.reopened.reason || "").trim() === reason) {
      setServiceReopenForm(null);
      setError("");
      await refreshOrder();
      setToast({ kind: "success", msg: SERVICE_BACKFILL_TOAST.reopen(null) });
      return;
    }
    const reopen = fresh?.reopen || null;
    if (!reopen?.canReopen || reopen.blockedReason || !reopen.prompt) return;
    setServiceReopenForm((current) => (current
      ? { ...current, version: fresh.updatedAt ?? null, prompt: approvalPrompt(reopen.prompt) }
      : current));
  }

  /* ── งวดชำระ (mig 0245) ────────────────────────────────────────────────
     ⭐ หลักฐานปิด Won ย้ายไปอยู่ **หัวการ์ด "การชำระ"** แล้ว (มติผู้ใช้ 2026-08-13)
     เพราะเป็นเรื่องเดียวกัน: ตกลงซื้อด้วยเอกสารอะไร แล้วจ่ายมากี่งวดแล้ว
     ⚠️ ยังเป็นการ **ยืมมาโชว์ ไม่ย้ายข้อมูล** — `wonAttachments` เป็น audit trail
     ของการกด Won ซึ่งเป็นของ QT (mig 0138 เก็บไว้แม้ถูก unaccept) */
  /* ไบต์ขึ้น bucket ส่วนตัวตรงจากเบราว์เซอร์ (signed URL จาก /api/upload/session)
     ⭐ อัปครั้งเดียวต่อไฟล์ (รื้อ PR-5 · กติกา "กดส่งซ้ำต้องไม่อัปไฟล์ซ้ำ") — โมดัลเก็บไฟล์ไว้เมื่อส่งไม่สำเร็จ · กดใหม่ใช้ ref เดิม
       (ตัวเดียวกับลิ้นชักรายงวดของหน้ารายการใบสั่งขาย) */
  async function uploadPaymentEvidence(file) {
    return uploadPaymentEvidenceOnce(file, { orderId: id, upload: uploadFileBytes });
  }

  async function startPaymentTracking() {
    setBusy("start-payments");
    setError("");
    const res = await apiFetch(`/api/sales-planning/sales-orders/${id}/installments`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) { setError(data.error || "เริ่มติดตามการชำระไม่สำเร็จ"); return false; }
    setOrder((current) => ({ ...current, installments: data.installments || [] }));
    setToast({ kind: "success", msg: `สร้างงวดชำระ ${data.installments?.length || 0} งวดแล้ว` });
    refreshServiceSetup();
    return true;
  }

  /* ด่านของแต่ละคำสั่งอยู่ที่ `installmentActionError` ซึ่งการ์ดใช้ซ่อนปุ่มและ API ใช้ปฏิเสธ
     ที่นี่จึงเหลือแค่ "อัปไฟล์ (ถ้ามี) แล้วยิง" — ไม่ตัดสินสิทธิ์ซ้ำ
     ⭐ optimistic lock (PR0) — ส่ง `updatedAt` ของแถวที่ตาเห็น (แผงส่งแถวล่าสุดของตารางมาเสมอ)
       ⇒ แถวถูกแก้จากอีกหน้าต่าง = 409 แล้วดึงใบสดมา (`refreshOrder` ไม่แตะฟอร์มที่พิมพ์ค้าง) ให้กดใหม่ได้ */
  async function runInstallmentAction(row, action, options = {}) {
    /* คำสั่งของทั้งใบจากโหมดตั้งวัน (ไม่มีงวดเดียว) — ทางเดียวกับคำสั่งรายงวด แต่ body คนละรูป */
    if (action === "schedule-many") return runInstallmentScheduleMany(options);
    setBusy(`installment-${action}`);
    setError("");
    setToast(null);
    try {
      let evidence;
      /* แจ้งชำระ · แนบหลักฐานเพิ่ม (มติ 29/10) — อัปไฟล์ก่อนแล้วส่ง ref ไปกับคำสั่ง */
      if (action === "report" || action === "evidence-add") {
        evidence = [];
        for (const file of options.files || []) evidence.push(await uploadPaymentEvidence(file));
      }
      const res = await apiFetch(`/api/sales-planning/sales-orders/${id}/installments`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          installmentId: row.id, action, ...options, files: undefined, evidence,
          expectedUpdatedAt: row.updatedAt || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) refreshOrder();
        setError(data.error || "อัปเดตงวดชำระไม่สำเร็จ");
        return false;
      }
      setOrder((current) => ({ ...current, installments: data.installments || [] }));
      /* งวด/ช่วงครอบเปลี่ยน = ข้อที่ยังขาดของงานบริการเปลี่ยน (การ์ดราง · หัวใบ) — ตัวใบไม่ขยับเวอร์ชันจึงต้องสั่งเอง */
      refreshServiceSetup();
      setToast({
        kind: ["reject", "actual_reject", "actual_withdraw"].includes(action) ? "info" : "success",
        msg: {
          // ตามปลายทางจริงของแถว — บัญชีบันทึกเองจบที่ "ชำระแล้ว" · งวดร่างยังไม่ถึงบัญชี
          report: installmentReportDoneMessage(data.installment?.status),
          "evidence-add": "แนบหลักฐานเพิ่มแล้ว",
          withdraw: "ดึงกลับแล้ว",
          confirm: "บัญชีรับรองการชำระแล้ว",
          reject: "ตีกลับให้ฝ่ายขายแก้แล้ว",
          // โมดัล "กำหนดวันงวด" (ลูกค้าที่ตั้งรอบวางบิล · mig 0389) ส่งวันวางบิล/เหตุการณ์มาด้วย — โมดัลแบบเดิมส่งแค่กำหนดชำระ
          schedule: "billingDate" in options ? "บันทึกวันงวดแล้ว" : "บันทึกกำหนดชำระแล้ว",
          coverage: "บันทึกช่วงครอบบริการแล้ว",
          link: "แนบคำร้องขอเอกสารกับงวดนี้แล้ว",
          unlink: "ถอดคำร้องออกจากงวดแล้ว",
          "tax-invoice": "บันทึกใบกำกับภาษีของงวดแล้ว",
          "tax-invoice-clear": "ลบใบกำกับภาษีของงวดแล้ว",
          // เงินค้างจากใบที่ยกเลิก (PR3 · 0378)
          refund: "บันทึกคืนเงินแล้ว — งวดออกจากเงินค้างของใบที่ยกเลิก",
          "refund-clear": "ถอนการบันทึกคืนเงินแล้ว — งวดกลับเป็นเงินค้าง",
          // นับ Actual รายงวด (mig 0412)
          actual_submit: "ยื่นขอนับ Actual งวดนี้แล้ว — รอ AE Sup อนุมัติ",
          actual_withdraw: "ดึงคำขอนับงวดกลับแล้ว",
          actual_approve: "อนุมัติงวดแล้ว — ยอดเข้า Actual ของเดือนนี้",
          actual_reject: "ตีกลับงวดแล้ว — ฝ่ายขายยื่นใหม่ได้",
          // ธงก่อนติดตั้ง (mig 0425) — บอกผลที่ตามมา ไม่ใช่แค่ "อัปเดตแล้ว"
          "before-install": options.beforeInstall === true
            ? "ตั้งเป็นงวดก่อนติดตั้งแล้ว — TS ยืนยันวันติดตั้งได้เมื่อบัญชีรับรองงวดนี้"
            : "เอาออกจากงวดก่อนติดตั้งแล้ว",
        }[action] || "อัปเดตเรียบร้อยแล้ว",
      });
      /* ⭐ นับ Actual รายงวด (mig 0412): cache ยอดของใบ (`actualCountedAmount` · `actualSubmittedAmount`) ขยับตามงวด
         แต่คำตอบของ PATCH งวดพกมาแค่งวด ⇒ ดึงตัวใบสด (การ์ดสรุป · ราง "นับ Actual" · หัวการ์ดการชำระอ่าน cache นั้น)
         · `refreshOrder` ไม่แตะฟอร์มที่พิมพ์ค้าง */
      /* ⭐ ผูก/ถอดคำร้อง (mig 0413) เขียนที่ **แถวคำร้อง** (`installmentId`) ไม่ใช่งวด ⇒ `order.billingRequests` ที่จอถือไว้ล้าสมัยทันที
         (แผงจัดคำร้องเข้างวดจากช่องนั้น) · ดึงใบสดพร้อมคำร้องชุดใหม่ */
      if (String(action).startsWith("actual_") || action === "link" || action === "unlink") refreshOrder();
      return true;
    } catch (uploadError) {
      setError(uploadError.message || "อัปโหลดหลักฐานไม่สำเร็จ");
      return false;
    } finally {
      setBusy("");
    }
  }

  /* ── ปรับแผนงวดหลังอนุมัติ (PR2 · mig 0377 · มติ D1) — คำสั่งของทั้งใบ (ไม่มี installmentId) ──────────────────
     ⭐ แผงประกอบ body ครบแล้ว (แถวเปิดเป็นบาท + expected ของแถวที่ตาเห็นตอนเปิดตัวแก้ + เหตุผล) — ที่นี่แค่ยิงแล้วบอกผล
     ⭐ 409 (มีคนแก้งวดจากอีกหน้าต่าง) = ดึงใบสด ⇒ แผงเห็นว่า base เก่าแล้วขึ้นปุ่ม "เริ่มใหม่จากงวดล่าสุด"
     ⚠️ ไม่ลองซ้ำเอง (apiFetch ไม่ retry PATCH) — ยิงซ้ำหลังเขียนสำเร็จแล้วจะได้ 409 ที่ทำให้คนเข้าใจผิดว่าไม่สำเร็จ */
  async function runInstallmentReplan({ rows, expected, reason }) {
    setBusy("installment-replan");
    setError("");
    setToast(null);
    try {
      const res = await apiFetch(`/api/sales-planning/sales-orders/${id}/installments`, {
        method: "PATCH",
        json: { action: "replan", rows, expected, reason },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) refreshOrder();
        setError(data.error || "ปรับแผนงวดไม่สำเร็จ");
        return false;
      }
      setOrder((current) => ({ ...current, installments: data.installments || [] }));
      refreshServiceSetup();
      setToast({ kind: "success", msg: REPLAN_DONE_MESSAGE });
      return true;
    } catch (replanError) {
      setError(replanError.message || "ปรับแผนงวดไม่สำเร็จ");
      return false;
    } finally {
      setBusy("");
    }
  }

  /* ── ปรับแผนงวดก่อนอนุมัติ (mig 0441 · มติเจ้าของ 27/11/2026) — ใบร่าง/ถูกตีกลับ · PATCH ของใบ ─────────────────────
     ⭐ สำเร็จ = ดึงใบสด (`refreshOrder` — แผนของใบ + งวดร่างที่ route ตั้งตามแผนใหม่ มาในก้อนเดียว · ไม่ทับฟอร์มที่พิมพ์ค้าง)
     ⚠️ ไม่ลองซ้ำเอง (apiFetch ไม่ retry PATCH) */
  async function runPaymentPlanEdit({ plan, reason }) {
    setBusy("payment-plan");
    setError("");
    setToast(null);
    try {
      const res = await apiFetch(`/api/sales-planning/sales-orders/${id}`, {
        method: "PATCH",
        json: { action: "set_payment_plan", paymentPlan: plan, reason },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) refreshOrder();
        setError(data.error || "ปรับแผนงวดไม่สำเร็จ");
        return false;
      }
      await refreshOrder();
      setToast(data.warning ? { kind: "warning", msg: data.warning } : { kind: "success", msg: data.message || "ปรับแผนงวดแล้ว" });
      return true;
    } catch (planError) {
      setError(planError.message || "ปรับแผนงวดไม่สำเร็จ");
      return false;
    } finally {
      setBusy("");
    }
  }

  /* ── ยกเงินจากใบที่ยกเลิก (PR3 · mig 0378 · มติ D4) — คำสั่งของทั้งใบ (ใบนี้ = ใบปลายทาง · ไม่มี installmentId) ──────────
     ⭐ แผงประกอบ body ครบแล้ว (ใบต้นทาง + งวดที่เลือก + expected ของแถวที่ตาเห็นตอนเปิดโมดัล + เหตุผล) — ที่นี่แค่ยิงแล้วบอกผล
     ⭐ 409 (มีคนแก้งวด/ยกไปก่อนจากอีกหน้าต่าง) = ดึงใบสด ⇒ แผงเห็นว่า base เก่าแล้วบอกให้เปิดโมดัลใหม่
     ⚠️ ไม่ลองซ้ำเอง (apiFetch ไม่ retry PATCH) — ยิงซ้ำหลังเขียนสำเร็จแล้วจะได้ 409 ที่ทำให้คนเข้าใจผิดว่าไม่สำเร็จ */
  async function runInstallmentCarry({ sourceOrderId, installmentIds, expected, reason }) {
    setBusy("installment-carry");
    setError("");
    setToast(null);
    try {
      const res = await apiFetch(`/api/sales-planning/sales-orders/${id}/installments`, {
        method: "PATCH",
        json: { action: "carry", sourceOrderId, installmentIds, expected, reason },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) refreshOrder();
        setError(data.error || "ยกเงินจากใบที่ยกเลิกไม่สำเร็จ");
        return false;
      }
      /* ตัวใบต้องสดด้วย — ต้นทางที่ยกหมดแล้วต้องหายจากปุ่ม (`carrySources` มากับ GET ของใบ) */
      await refreshOrder();
      refreshServiceSetup();
      setToast({ kind: "success", msg: CARRY_DONE_MESSAGE });
      return true;
    } catch (carryError) {
      setError(carryError.message || "ยกเงินจากใบที่ยกเลิกไม่สำเร็จ");
      return false;
    } finally {
      setBusy("");
    }
  }

  /* ── ตั้งวันงวดทีละหลายงวด (โหมดตั้งวันในตาราง · แบบ C · มติเจ้าของ 28/09) — คำสั่งของทั้งใบ ──────────────────────────
     ⭐ แผงส่ง `rows` = งวดที่ร่างต่างจากฐาน `[{ id, billingDate, billingEvent, dueDate, updatedAt }]` (updatedAt ของแถวที่ตาเห็นตอนกด)
       · route ตรวจทุกงวดก่อนเขียนงวดแรก แล้วเขียนทีละงวดแบบมีเงื่อนไข (lib/sales/installmentScheduleMany.js)
     ⭐ 409 (งวดเปลี่ยนใต้มือ · ล็อกระหว่างร่าง · หยุดกลางทาง) พก `installments` สดมาด้วย ⇒ วางงวดสดทันที **แล้วดึงใบสดทั้งใบเสมอ**
       แผง **คงร่างที่ยังใช้ได้** แล้วบอกงวดที่เปลี่ยน/ล็อก — คนตรวจแล้วกดบันทึกอีกครั้ง (งวดที่ลงแล้วถูกข้ามเอง)
       🐞 review R-UI: เดิมวางแค่ `installments` — แต่ล็อก "ขอใบวางบิลแล้ว" ของจออ่าน `order.billingRequests` (มากับ GET เต็มเท่านั้น)
          งวดที่ถูกขอใบวางบิลจากอีกแท็บระหว่างร่างจึงมี billingRequestId ที่จอไม่รู้จัก ⇒ ไม่ล็อก ร่างไม่ถูกทิ้ง ⇒ กดบันทึก = 409 เดิม
          วนไม่จบจนโหลดหน้าใหม่ (ร่างหายหมด) · สัญญาเดียว: 409 ของ schedule-many = `refreshOrder()` (เงียบ ไม่ถอดแผง ร่างอยู่)
          แล้วล็อกคิดจากคำร้องชุดสด — `conflicts` ของ route เป็นแค่ข้อความ ไม่ใช่ล็อกของจอ
       · รอใบสดก่อนปลด busy ⇒ ปุ่มบันทึกยังดับจนล็อกบนจอตรงกับ server (กดซ้ำระหว่างรอ = 409 เดิม)
     ⚠️ ไม่ลองซ้ำเอง (apiFetch ไม่ retry PATCH) — ยิงซ้ำหลังเขียนสำเร็จแล้วจะได้ 409 ที่ทำให้เข้าใจผิดว่าไม่สำเร็จ
     ⚠️ คำสั่ง "เติมตามรอบ" / "จัดวันใหม่" ของ route ยังอยู่ (แท็บเก่าก่อน deploy) แต่จอนี้ไม่เรียกแล้ว — งานของมันอยู่ในแผงเติมของโหมด */
  async function runInstallmentScheduleMany({ rows }) {
    setBusy("installment-schedule-many");
    setError("");
    setToast(null);
    try {
      const res = await apiFetch(`/api/sales-planning/sales-orders/${id}/installments`, {
        method: "PATCH",
        json: { action: "schedule-many", rows },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "บันทึกวันงวดไม่สำเร็จ");
        if (res.status === 409) {
          if (Array.isArray(data.installments)) setOrder((current) => ({ ...current, installments: data.installments }));
          await refreshOrder();
          /* หยุดกลางทาง = บางงวดลงแล้ว ⇒ ข้อที่ยังขาดของงานบริการ (วันงวด) เปลี่ยน — ก้อนงานบริการตามเหมือนตอนสำเร็จ */
          if (Number(data.saved) > 0) refreshServiceSetup();
        }
        return false;
      }
      setOrder((current) => ({ ...current, installments: data.installments || [] }));
      refreshServiceSetup();
      const saved = Number.isInteger(data.saved) ? data.saved : rows.length;
      setToast({ kind: "success", msg: saved ? `บันทึกวันงวดแล้ว ${saved} งวด · ลงประวัติของใบ` : "วันงวดตรงกับที่บันทึกไว้แล้ว" });
      return true;
    } catch (scheduleError) {
      setError(scheduleError.message || "บันทึกวันงวดไม่สำเร็จ");
      return false;
    } finally {
      setBusy("");
    }
  }

  /* ── แบ่งช่วงครอบตามช่วงบริการ (mig 0392 · แผน §2.5 ข้อ 3 / §2.8) — คำสั่งของทั้งใบ พี่น้องของ schedule-many ──────────
     ⭐ แผงส่งแผนที่พรีวิวแสดง (`plan` จาก `splitCoverageByPeriod` ของงวดที่หน้าใบส่งให้ + `updatedAt` ของงวดที่ตาเห็น) · route คิดชุดเอง
       จากแถวเดียวกันแล้วเทียบ — ไม่ตรง/งวดถูกแก้จากอีกหน้าต่าง = 409 ⇒ วางงวดสด + ดึงใบสดให้พรีวิววาดชุดใหม่ก่อนกดอีกครั้ง
     ⚠️ ไม่ลองซ้ำเอง (apiFetch ไม่ retry PATCH) — ยิงซ้ำหลังเขียนสำเร็จแล้วได้ 409 ที่ทำให้เข้าใจผิดว่าไม่สำเร็จ */
  async function runFillCoverage({ mode, plan }) {
    setBusy("installment-fill-coverage");
    setError("");
    setToast(null);
    try {
      const res = await apiFetch(`/api/sales-planning/sales-orders/${id}/installments`, {
        method: "PATCH",
        json: { action: "fill-coverage", mode, plan },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "แบ่งช่วงครอบไม่สำเร็จ");
        /* 409 ท่าเดียวกับ schedule-many: วางงวดสดที่ route พกมา (พรีวิววาดชุดใหม่ทันที) → รอใบสดก่อนปลด busy
           · หยุดกลางทาง = บางงวดลงแล้ว ⇒ ข้อที่ยังขาดของงานบริการเปลี่ยน */
        if (res.status === 409) {
          if (Array.isArray(data.installments)) setOrder((current) => ({ ...current, installments: data.installments }));
          await refreshOrder();
          if (Number(data.filled) > 0) refreshServiceSetup();
        }
        return false;
      }
      setOrder((current) => ({ ...current, installments: data.installments || [] }));
      refreshServiceSetup();
      setToast({ kind: "success", msg: `แบ่งช่วงครอบแล้ว ${fmtNumber(Number(data.filled) || (Array.isArray(plan) ? plan.length : 0))} งวด` });
      return true;
    } catch (fillError) {
      setError(fillError.message || "แบ่งช่วงครอบไม่สำเร็จ");
      return false;
    } finally {
      setBusy("");
    }
  }

  function leaveEditMode() {
    setForm({ referenceDoc: order.referenceDoc || "", notes: order.notes || "", deliveryDueDate: order.deliveryDueDate || "" });
    setConfirmation(confirmationDraft(order));
    setConfirmFiles([]);
    setLineNotes({});
    setDirty(false);
    setSaveState("idle");
    setEditMode(false);
  }

  /* ── นับ Actual เต็ม / รายงวด / ไม่นับ (mig 0412 + 0439 · มติเจ้าของ 26/10 + 20/11/2026 · docs/so-installment-actual.md) ──────────
     ⭐ ภาพก่อนกดของสามแบบ — โมดัลอนุมัติปกติกับ Admin Override ใช้ชุดเดียวกัน (ผลลัพธ์ต้องพูดตรงกันทั้งสองทาง)
       · สิทธิ์เลือก (`actualModeEligibility` · `actualNoneEligibility`) และงวดที่นับทันที (`installmentActualStartPreview`) มาจากไฟล์กติกาตัวเดียวกับ route/RPC
       · จำนวนงวด = งวดที่ใบถืออยู่ (งวดร่าง · แถวที่ยกมากับใบ Rev.) — ยังไม่มีแถว = แผนของใบเสนอราคา (ชุดที่การอนุมัติจะตั้งให้)
       · งวดที่เคยนับก่อนย้อนอนุมัติ (ใบ Rev. · มติข้อ 7) กลับมานับในเดือนที่อนุมัติ Rev. — บอกแยกบรรทัด
     ⭐ ค่าเริ่ม = เต็ม · ใบ Rev. = แบบของใบก่อนหน้า (`previousActualMode` ของ GET) เมื่อใบนี้ยังเลือกแบบนั้นได้
       · ใบก่อนหน้าไม่นับ = เหตุผลเดิมเติมให้ในช่อง (`previousActualNoneReason` · แก้ได้)
     ⭐ `choice` = ใบนี้มีแผ่นให้เลือกไหม — ใบค่าสรรพสามิตไม่นับ Actual โดยที่มา (ทั้งรายงวดและไม่นับเลือกไม่ได้) ⇒ ไม่มีตัวเลือก
       แต่เห็นสามแผ่นแบบล็อกที่ "ไม่นับ" (มติเจ้าของ 23/11 · `actualLocked` / lockedReason) · ส่ง 'order' ตามเดิม · ใบย้อนหลังไม่มาทางนี้ (openHistoricalApprove) */
  function approveActualPlan() {
    /* จำนวนงวดหลังหยุดยอด — `installmentCountAtFreeze` ตัวเดียวกับที่ route ตัดสินสิทธิ์ (คู่กับทุกกิ่งของ freezeInstallments)
       🪤 นับ `installments.length` ตรง ๆ ไม่ได้: แถวร่างที่จำนวนไม่ตรงแผนถูกลบแล้วตั้งใหม่ตามแผนตอนอนุมัติ ⇒ จอบอก "เลือกได้"
          แต่ route ตอบ 409 (หรือกลับกัน) · ตั้งใหม่ = ภาพก่อนกดใช้แผนของ QT ชุดที่การอนุมัติจะตั้งให้ */
    const plan = orderPaymentPlan(order); // แผนของใบ (0441) ถ้ามี ไม่งั้นแผนของ QT — ชุดเดียวกับที่ freezeInstallments ตั้งให้
    const frozenCount = installmentCountAtFreeze(installments, { plan, totalAmount: order?.totalAmount });
    const planRows = installments.length && frozenCount === installments.length
      ? installments
      : previewInstallments(plan, order?.totalAmount);
    const eligibility = actualModeEligibility(order, frozenCount);
    const noneEligibility = actualNoneEligibility(order);
    const start = installmentActualStartPreview(order, planRows);
    const counted = planRows.filter((row) => row?.actualStatus === "approved");
    const countedAmount = Math.round(counted.reduce((sum, row) => sum + (Number(row.actualAmount) || 0), 0) * 100) / 100;
    const rest = Math.max(0, Math.round(((Number(order?.actualAmount) || 0) - start.amount - countedAmount) * 100) / 100);
    return {
      eligibility,
      noneEligibility,
      choice: !isExciseOrder(order),
      start,
      countedCount: counted.length,
      countedAmount,
      rest,
      /* มติข้อ 10: Rev. ของใบที่กด "นับที่เหลือทั้งหมด" (งวด via count_rest ติดมา) — อนุมัติแบบรายงวดแล้วนับทุกงวดที่ค้าง ไม่มีการยื่นรายงวด */
      countRestDone: installmentActualCountRestDone(planRows),
      initialMode: order?.previousActualMode === ACTUAL_MODE_INSTALLMENT && eligibility.eligible
        ? ACTUAL_MODE_INSTALLMENT
        : order?.previousActualMode === ACTUAL_MODE_NONE && noneEligibility.eligible
          ? ACTUAL_MODE_NONE
          : ACTUAL_MODE_ORDER,
      initialReason: String(order?.previousActualNoneReason || ""),
    };
  }

  /* บรรทัดเรื่อง Actual ของการอนุมัติตามแบบที่เลือก — ข้อแรกของรายการผลลัพธ์ (กติกาโมดัลอนุมัติ #1223)
     ⭐ เครื่องหมายคำพูดของบรรทัดรายงวด = “…” แบบเดียวกับโมดัลรายงวดใน lib/approvalPrompt (UAT 27/10 ข้อ 11) · บรรทัดแบบเต็มคงประโยคเดิมทุกตัวอักษร
     ⭐ เต็ม = ประโยคเดิมทุกตัวอักษร (ยอดย้ายจาก "รออนุมัติ" เข้า Actual ของ **เดือนที่กด** — `currentMonth()` เวลาไทย)
     ⭐ ไม่นับ (mig 0439) = ยอดออกจาก "รออนุมัติ" แต่ไม่เข้า Actual / % เป้า ถาวร · งานปลายทางเดินปกติ · เหตุผลบันทึกกับใบ
       (ไม่ใส่ตัวเหตุผลในรายการ — รายการคิดตอนเปิดโมดัล ส่วนเหตุผลอยู่ในช่องใต้แผ่นที่ตาเห็นอยู่) · โมดัลปกติกับ Admin Override พูดชุดเดียวกัน
     ⭐ รายงวด = งวดที่นับทันที (ยอดก่อน VAT) · งวดที่เคยนับกลับมา · ที่เหลือรอ AE Sup อนุมัติรายงวด (กอง "รอนับรายงวด") · ลำดับการยื่น
       · ผลข้างเคียงที่ใหญ่ที่สุดของแผ่นนี้ (review 26/10): งวดที่ยังไม่นับ แจ้งสลิป/บัญชีรับรองเงินไม่ได้จน AE Sup อนุมัติงวดนั้น
         (installmentActionError + trigger ของ 0412) · ใบงานบริการ = "จ่ายถึง"/ด่านเงินของนัดช่างเดินตามสองขั้นนั้นทุกงวด
         (`hasServiceRounds` ตัวเดียวกับด่านเงิน — ฟังก์ชันนี้ถูกเรียกตอนกด/ตอนวาดโมดัล Override เท่านั้น ⇒ อ่านค่าหลังตัวแปรถูกตั้งแล้ว) */
  function approveActualLines(mode, plan) {
    if (isExciseOrder(order)) return [EXCISE_ORDER_MODAL_COPY.approve];
    if (mode === ACTUAL_MODE_NONE) {
      return [
        `ยอด ${fmtMoney(order.actualAmount)} ออกจาก “${PENDING_APPROVAL_LABEL}” แต่ไม่เข้า Actual / % เป้า — ถาวร (อยากนับทีหลังต้องย้อนการอนุมัติแล้วออก Rev.)`,
        "งานปลายทางเดินตามปกติ — บริการ · ผลิต · บัญชี · เก็บเงินตามงวด",
        "เหตุผลที่ไม่นับบันทึกไว้กับใบ (โชว์คู่ป้าย “ไม่นับ Actual” บนหัวใบ)",
      ];
    }
    if (mode !== ACTUAL_MODE_INSTALLMENT) {
      return [`ยอด ${fmtMoney(order.actualAmount)} ย้ายจาก "${PENDING_APPROVAL_LABEL}" เข้าเป็น Actual ของเดือน ${formatMonthLabel(currentMonth())} (เดือนที่อนุมัติ) — ขึ้นบนดีลทันที`];
    }
    const month = formatMonthLabel(currentMonth());
    const seqs = plan.start.rows.map((row) => row.seq);
    return [
      seqs.length
        ? `งวด ${seqs.join(", ")} ${fmtMoney(plan.start.amount)} (ก่อน VAT) ย้ายจาก “${PENDING_APPROVAL_LABEL}” เข้าเป็น Actual ของเดือน ${month} (เดือนที่อนุมัติ) — ขึ้นบนดีลทันที`
        : null,
      plan.countedCount
        ? `งวดที่เคยนับก่อนย้อนการอนุมัติ ${fmtNumber(plan.countedCount)} งวด ${fmtMoney(plan.countedAmount)} กลับมานับเป็น Actual ของเดือน ${month}`
        : null,
      plan.rest > 0
        ? `ที่เหลือ ${fmtMoney(plan.rest)} (ก่อน VAT) นับเมื่อ AE Sup อนุมัติแต่ละงวด — ระหว่างรอขึ้นเป็น “${INSTALLMENT_REMAINING_LABEL}” ตามเดือนครบกำหนด`
        : null,
      /* มติข้อ 10: ใบก่อนหน้ากด "นับที่เหลือทั้งหมด" ไว้แล้ว — Rev. นับทั้งก้อนต่อ (ไม่มีการยื่นรายงวด · ด่านเงินไม่รอ AE Sup) */
      ...(plan.countRestDone ? [
        "ใบก่อนหน้ากด “นับที่เหลือทั้งหมด” ไว้แล้ว — ใบนี้นับทั้งก้อนต่อ: งวดที่ยังไม่นับนับให้ทันที และงวดที่เพิ่มทีหลังระบบนับให้เอง ไม่ต้องยื่น (มติข้อ 10)",
      ] : [
        "ฝ่ายขายยื่นขอนับงวดถัดไปได้หลังบัญชีรับรองเงินงวดก่อน",
        "งวดที่ยังไม่นับ: ฝ่ายขายแจ้งสลิป/บัญชีรับรองเงินได้หลัง AE Sup อนุมัตินับงวดนั้นแล้ว (ลูกค้าจ่ายมาก่อน = ยื่น → อนุมัติก่อน)",
        hasServiceRounds
          ? "ใบงานบริการ: “จ่ายถึง” และนัดช่างหลังช่วงที่รับรองแล้ว ขยับเมื่อ AE Sup อนุมัติงวดนั้นและบัญชีรับรองเงินแล้ว — ทุกงวด"
          : null,
      ]),
    ].filter(Boolean);
  }

  /* แผ่นที่เลือกในโมดัลอนุมัติ — เก็บคู่ ref (ท่าเดียวกับ overrideReasonRef): `confirmState.action` ถูกสร้างตอน *เปิด* โมดัล
     ⇒ closure ของมันเห็นค่าตอนนั้น ถ้าอ่าน state ตรง ๆ จะส่งแบบเริ่มต้นเสมอ (คนเลือก "รายงวด" แล้วได้แบบเต็มเงียบ ๆ) */
  const chooseApproveActualMode = (mode) => {
    approveActualModeRef.current = mode;
    setConfirmState((current) => (current?.actualModes ? { ...current, actualMode: mode } : current));
  };
  const chooseApproveActualReason = (reason) => {
    approveActualReasonRef.current = reason;
    setApproveActualReason(reason);
  };
  /* ด่านเหตุผลของ "ไม่นับ Actual" ก่อนยิง (route/RPC ตรวจซ้ำ 10–500 หลังตัดช่องว่าง) — ไม่ผ่าน = เหตุขึ้นในโมดัลที่เปิดอยู่ · คืน true = ยิงต่อได้ */
  function actualReasonReady(mode, reason) {
    const why = mode === ACTUAL_MODE_NONE ? actualNoneReasonError(reason) : null;
    if (why) setError(why);
    return !why;
  }

  async function review(action) {
    if (action === "approve") {
      /* ⭐ งานบริการรายบรรทัด (mig 0392 · D10): การกดนี้เปิดงานให้ TS ในทรานแซกชันเดียวกัน ⇒ โมดัลต้องบอกผลนั้นด้วย
         (โซน · ช่วงบริการ · สัญญา · ของที่ล็อกหลังอนุมัติ) จากก้อน GET สด · โหลดไม่ขึ้น = ไม่เปิดโมดัลที่บอกผลไม่ครบ */
      const service = setupRequired ? await freshServiceView() : null;
      if (setupRequired && !service) return;
      /* ⚠️ การกดครั้งนี้ทำ 4 อย่างพร้อมกัน ไม่ใช่แค่ปั๊มสถานะ — เดิมโมดัลบอกแต่ยอด Actual
         ทั้งที่ตอนเพิ่ม mig 0245/0250 มันเริ่มสร้างงวดชำระและส่งใบเข้าคิวบัญชีไปด้วย
         ⭐ ข้อแรกบอกทางของเงิน (มติผู้ใช้ 2026-09-11 · mig 0353): ยอดย้ายออกจาก "รออนุมัติ"
         เข้า Actual ของ **เดือนที่กด** — Actual ลงเดือนของ approvedAt เวลาไทย
         (`currentMonth()` เวลาไทย · ห้าม businessMonthKey ที่คืน YYMM ของเลขเอกสาร) */
      // เปิดโมดัลที่โชว์ error ของหน้า ⇒ ล้างของรอบก่อนทิ้ง
      setError("");
      /* ⭐ นับ Actual เต็ม / รายงวด / ไม่นับ (mig 0412 + 0439): ผลลัพธ์ + ป้ายปุ่มคิดแยกต่อแบบ (`actualModes`) แล้วกล่องวาดตามแผ่นที่เลือกอยู่
         (`actualMode`) — เปลี่ยนแผ่น = รายการผลลัพธ์และปุ่มเปลี่ยนตามทันที · เลือกรายงวด/ไม่นับไม่ได้ = ชุดของแผ่นนั้นคือชุดแบบเต็ม (แผ่นดับอยู่แล้ว)
         · ใบค่าสรรพสามิต (`plan.choice` เท็จ) = ไม่มี `actualModes` แต่เห็นสามแผ่นแบบล็อก (`actualLocked` · มติ 23/11) — ส่ง 'order' ตามเดิม */
      const plan = approveActualPlan();
      const promptFor = (mode) => approvalPrompt({
        title: "อนุมัติ ใบสั่งขาย",
        subject: `ใบสั่งขาย ${order.orderNumber}`,
        /* "ตรวจแพ็คเกจ · ไซต์ · โซน · รอบละกี่แพ็ค · จำนวนรอบบริการ ในการ์ดงานบริการ" (ลำดับหัวตาราง · มติ 08/10) + คำเตือนรอบน้อย (มติ 29/09) — ใบที่ไม่มีแพ็คเกจ = ว่าง (ภาคผนวก A.5) */
        checklist: service?.approvalChecklist || [],
        effects: [
          ...approveActualLines(mode, plan),
          /* งวด + ขั้นบัญชี (PR1 · mig 0376): ใบ Rev. ที่ยกงวดมา = ใช้งวดเดิม ไม่สร้างจาก QT (freeze ไม่แตะแถวที่ตรึงแล้ว)
             · เก็บครบแล้ว = เข้าคิวปิดใบของบัญชีทันที (financeStatus ของใบ Rev. เกิดเป็น NULL → pending · มติ D2) */
          /* PR3 (มติ D4): ดีลนี้มีเงินค้างจากใบที่ยกเลิก = เตือนให้ยกเข้าหลังอนุมัติ (RPC 0378 รับเฉพาะใบ approved) */
          ...salesOrderMoneyOutcome(order, installments, "approve", { strandedSources: order.carrySources }),
          /* งานบริการ (mig 0392): เปิดโซนให้ TS · ช่วงบริการ/งวด · สัญญา · ต่ออายุ · ย้ายรอบของใบเดิม · ของที่ล็อก */
          ...(service?.approvalEffects || []),
          "ตรึงลายเซ็นและสำเนาเอกสารฉบับที่อนุมัติ",
        ],
        /* ใบค่าสรรพสามิต (มติ 23/11): แผ่นล็อกที่ "ไม่นับ" ⇒ ปุ่มพูดตรงกัน (เดิมได้ "อนุมัติและนับ Actual" ของแผ่นเต็ม — พูดผิด · ค่าที่ส่งยังเป็น order) */
        confirmLabel: isExciseOrder(order) || mode === ACTUAL_MODE_NONE ? APPROVE_CONFIRM_NONE_LABEL
          : mode === ACTUAL_MODE_INSTALLMENT ? approveInstallmentConfirmLabel(plan) : APPROVE_CONFIRM_ORDER_LABEL,
      });
      const actualModes = plan.choice ? {
        [ACTUAL_MODE_NONE]: promptFor(plan.noneEligibility.eligible ? ACTUAL_MODE_NONE : ACTUAL_MODE_ORDER),
        [ACTUAL_MODE_ORDER]: promptFor(ACTUAL_MODE_ORDER),
        [ACTUAL_MODE_INSTALLMENT]: promptFor(plan.eligibility.eligible ? ACTUAL_MODE_INSTALLMENT : ACTUAL_MODE_ORDER),
      } : null;
      approveActualModeRef.current = plan.initialMode;
      chooseApproveActualReason(plan.initialReason);
      setConfirmState({
        ...(actualModes ? actualModes[plan.initialMode] : promptFor(ACTUAL_MODE_ORDER)),
        /* ใบค่าสรรพสามิต (มติ 23/11): ไม่มี `actualModes` (เลือกไม่ได้) แต่เห็นสามแผ่นแบบล็อก — กล่อง "md" เท่าใบปกติ */
        actualLocked: isExciseOrder(order),
        ...(actualModes ? {
          actualModes,
          actualMode: plan.initialMode,
          /* countRestDone (มติข้อ 10) พกไปให้แผ่นรายงวดบอกว่าไม่มีการยื่นรายงวด (review รอบสี่) */
          actualEligibility: { ...plan.eligibility, countRestDone: plan.countRestDone },
          actualNoneEligibility: plan.noneEligibility,
        } : {}),
        /* 🐞 เหตุที่ RPC ตีกลับการอนุมัติต้องอ่านได้ในโมดัล — แถบของหน้าอยู่ใต้โมดัล · ด่านของ
           `approve` อ่านแถวสดทุกครั้ง (`expectedUpdatedAt` · ใบขยับไปแล้ว · ลายเซ็นไม่พร้อม)
           ⇒ ข้อความ "ใบนี้อนุมัติแล้ว" ต้องขึ้นตรงที่ผู้อนุมัติเพิ่งกด ไม่ใช่หลังปิดโมดัล */
        showsError: true,
        /* ส่งแบบที่เลือกทุกครั้ง (route เรียก RPC ห่อตัวใหม่เสมอ · แบบเต็มก็ส่ง 'order') — อ่านจาก ref ไม่ใช่ state ของตอนเปิด
           · ไม่นับ = ส่ง `actualReason` ด้วย · เหตุผลยังไม่ผ่าน = เหตุขึ้นในโมดัล ไม่ยิง (คืน false ให้กล่องค้างไว้) */
        action: () => {
          const mode = approveActualModeRef.current;
          if (!actualReasonReady(mode, approveActualReasonRef.current)) return false;
          return requestAction("approve", approveActualPayload(mode, approveActualReasonRef.current));
        },
      });
      /* ของเปลี่ยนระหว่างรออนุมัติ (แพ็คเกจ/โซนถูกปิด · งวดถูกแก้) = route จะตีกลับ 409 ด้วยข้อเดียวกัน — บอกตั้งแต่เปิดโมดัล */
      if (service?.issues?.length) setError(issuesErrorText(serviceApproveBlockedText(service.issues.length), service.issues));
      return;
    }
    // เหตุที่ API ตีกลับจะไปโผล่ใน `submitError` ของโมดัล (แถบของหน้าอยู่ใต้โมดัล) — ล้างของรอบก่อนตอนเปิด
    setError("");
    setRejectForm({ reason: "" });
  }

  async function submitReject() {
    const reason = rejectForm?.reason.trim();
    if (!reason) return;
    const ok = await requestAction("reject", { reason });
    if (ok) setRejectForm(null);
  }

  async function submitWorkflowAction() {
    const action = workflowForm?.action;
    const reason = String(workflowForm?.reason || "").trim();
    if (!action || reason.length < 10) return;
    // ส่งเวอร์ชันที่หน้านี้เห็นไปด้วยเสมอ — ไม่งั้นด่านกันแท็บค้างฝั่ง RPC เป็น no-op
    // (server จะปฏิเสธคำขอที่ไม่มีค่านี้)
    // ⚠️ ขั้นบัญชีไม่ได้ผ่าน RPC และกันแท็บค้างด้วย `.eq('financeStatus', …)` แทน
    // ⇒ ไม่ต้องส่ง expectedUpdatedAt (ส่งไปก็ไม่มีใครอ่าน แต่ไม่ส่งชัดเจนกว่า)
    const result = action.startsWith("finance_")
      ? await requestAction(action, { reason })
      : await requestAction(action, { reason, expectedUpdatedAt: order?.updatedAt });
    if (result) setWorkflowForm(null);
  }

  async function runConfirmed() {
    const action = confirmState?.action;
    if (!action) return;
    setConfirmBusy(true);
    try {
      const completed = await action();
      if (completed !== false) setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  // เหตุผล override เป็น optional แล้ว (มติ 2026-07-25) — โมดัลเหลือหน้าที่ "ยืนยัน" อย่างเดียว
  // ระบบยังบันทึกหลักฐานว่าใครอนุมัติใบตัวเองเมื่อไหร่ (approvalMode=admin_override + contextSnapshot)
  /* ⭐ แบบการนับ Actual (mig 0412): แผ่นที่เลือกในโมดัล Override อยู่ใน `overrideForm.actualMode` · ยังไม่แตะ = ค่าเริ่มของใบ
     (เต็ม · Rev. = แบบของใบก่อนหน้า) — ฟังก์ชันนี้ถูกเรียกจากปุ่มของ render ปัจจุบัน ⇒ อ่าน state ตรง ๆ ได้
     ⭐ ไม่นับ (mig 0439): เหตุผลอยู่ใน `overrideForm.actualReason` (ยังไม่แตะ = เหตุผลของใบก่อนหน้า) · ด่านเดียวกับโมดัลปกติ (actualReasonReady) */
  async function approveWithAdminOverride() {
    const plan = approveActualPlan();
    const actualMode = overrideForm?.actualMode || plan.initialMode;
    const actualReason = overrideForm?.actualReason ?? plan.initialReason;
    if (!actualReasonReady(actualMode, actualReason)) return;
    const ok = await requestAction("approve", { overrideReason: "", ...approveActualPayload(actualMode, actualReason) });
    if (ok) setOverrideForm(null);
  }

  /* ── คำสั่งระดับใบของ Actual รายงวด (mig 0412) — "นับงวด 1" (`actual_start` · ทางกู้) · "นับที่เหลือทั้งหมด" (`actual_count_rest`) ──
     ⭐ การ์ดการชำระเป็นเจ้าของโมดัล (บอกผลก่อนกด + เหตุผล) · ที่นี่แค่ยิง PATCH ของใบพร้อมเวอร์ชันที่ตาเห็น (กันแท็บค้าง) · ไม่ลองซ้ำ
     ⭐ สำเร็จ = requestAction โหลดใบใหม่ทั้งใบ (cache Actual ของใบ + งวด) · ไม่ผ่าน = เหตุขึ้นในโมดัลของการ์ด (`error`)
     ⚠️ requestAction ไม่จับ throw (เน็ตหลุด · PATCH ไม่ลองซ้ำ) ⇒ คืน busy + แถบ error ที่นี่ แล้วตอบ false ให้โมดัลค้างไว้ */
  async function runActualOrderAction(action, { reason } = {}) {
    try {
      return Boolean(await requestAction(action, {
        ...(reason === undefined ? {} : { reason }),
        expectedUpdatedAt: order?.updatedAt,
      }));
    } catch (failure) {
      setBusy("");
      setError(failure?.message || "นับ Actual ไม่สำเร็จ");
      return false;
    }
  }

  // ยกเลิก SO ผ่าน modal (มติ 2026-07-18): เลือกเหตุผลมาตรฐาน + หมายเหตุ (บังคับเมื่อ "อื่น ๆ")
  // เหตุกลุ่มลูกค้า + SO อนุมัติแล้ว → เสนอ "ย้อน Won" (ถอยดีลออกจาก Won).
  const [cancelForm, setCancelForm] = useState(null); // null = ปิด; { code, note, reverseTo, lostReason } = เปิด
  /* ⭐ เอกสาร FM-SA-04 ของใบนี้ (mig 0370) — ยกเลิก/ออก Rev. ของ SO ลากเอกสารไปด้วย (hook ใน API:
     ยกเลิก = void ทุกใบ เลขที่ไม่คืน · ออก Rev. = ย้ายไปใบใหม่ ฉบับที่อนุมัติแล้วต้องเดินด่านใหม่)
     ⇒ โมดัลยืนยันทั้งสองต้องบอกผลนี้ (กฎ approval-confirm-modals) · นับจากเส้นเดียวกับการ์ดเอกสารต่อเนื่อง
     ⚠️ อ่านตอนเปิดโมดัล ไม่ใช่ตอนโหลดหน้า — ตัวเลขต้องสดตอนคนกำลังจะกด ไม่ใช่ตอนเปิดหน้าไว้เมื่อชั่วโมงก่อน
     ⚠️ อ่านไม่ขึ้น = `null` ⇒ ข้อความแบบ "ถ้ามี" (salesOrderSpecDocEffect) ดีกว่าเงียบ */
  const [cancelSpecDocCount, setCancelSpecDocCount] = useState(null);
  const loadSpecDocCount = async () => {
    if (isHistoricalOrder(order)) return 0; // ใบย้อนหลังออกใบสเปคไม่ได้ (เส้นนั้นตอบ 400)
    try {
      return liveSpecDocumentCount(await apiJson(`/api/sales-planning/sales-orders/${id}/spec-documents`));
    } catch {
      return null;
    }
  };
  /* 🐞 แถบ error ของหน้าอยู่บนสุดของคอลัมน์ ⇒ **โมดัลบังไว้หมด** (บทเรียนเดิมของแผงงวดชำระ 2026-08-27)
     ⇒ โมดัลนี้โชว์ error ของคำขอเอง (ข้างล่าง) · เปิด/ปิดโมดัลล้างของรอบก่อนทิ้ง ไม่งั้นข้อความเก่า
     ทักคนที่เพิ่งกดเปิด ทั้งที่ยังไม่ได้กดยืนยันอะไรเลย */
  const openCancel = () => {
    setError("");
    setCancelForm({ code: "", note: "", reverseTo: "", lostReason: "" });
    setCancelSpecDocCount(null);
    loadSpecDocCount().then(setCancelSpecDocCount);
  };
  const closeCancel = () => {
    setCancelForm(null);
    setError("");
  };
  const cancelSpecDocEffect = salesOrderSpecDocEffect("cancel", cancelSpecDocCount);
  /* ผลต่อเอกสารแทนสัญญาเมื่อยกเลิก/ลบใบย้อนหลัง — ใบปกติคืน null (การ์ดหายเอง) */
  const cancelContractEffect = historicalCancelEffect(order, order?.serviceContract);
  // ใบสั่งขายย้อนหลัง (mig 0360) ยกเลิกได้อย่างเดียว — ไม่เสนอย้อน Won (API ปฏิเสธซ้ำ)
  // ใบค่าสรรพสามิต (PR4) ไม่มีดีล — ยกเลิกได้แบบไม่ย้อนดีลเท่านั้น (route ปฏิเสธ reverseTo ซ้ำ)
  const showReversal = !!cancelForm && order?.status === "approved" && !isHistoricalOrder(order) && !isExciseOrder(order)
    && isCustomerCancelReason(cancelForm.code);
  async function doCancel() {
    if (!cancelForm?.code) { setError("กรุณาเลือกเหตุผลที่ยกเลิก"); return; }
    if (cancelForm.code === "other" && !cancelForm.note.trim()) { setError('เลือก "อื่น ๆ" ต้องระบุหมายเหตุ'); return; }
    /* ใบย้อนหลังที่งวดยกมารับรองแล้ว: หมายเหตุบังคับ ≥ 10 ตัวอักษร (บัญชีเห็นในประวัติ · มติ 24/09) — ตัวเดียวกับ route
       ⚠️ คำใบ้ก่อนส่ง ไม่ใช่ตัวตัดสิน — งวดของจออาจเก่า · route อ่านงวดสดแล้วถามซ้ำ (400 ขึ้นในโมดัล) */
    const noteError = historicalCancelNoteError(order, order?.installments, cancelForm.note);
    if (noteError) { setError(noteError); return; }
    const payload = { reasonCode: cancelForm.code, reason: cancelForm.note.trim() };
    if (showReversal && cancelForm.reverseTo) {
      if (cancelForm.reverseTo === "lost" && !cancelForm.lostReason.trim()) { setError('เลือก "Lost" ต้องระบุเหตุผล'); return; }
      payload.reverseTo = cancelForm.reverseTo;
      payload.lostReason = cancelForm.lostReason.trim();
    }
    const ok = await requestAction("cancel", payload);
    if (ok) setCancelForm(null);
  }

  async function deleteOrder(url) {
    setBusy("delete");
    setError("");
    const res = await apiFetch(url, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setBusy(""); setError(data.error || "ลบใบสั่งขายไม่สำเร็จ"); return false; }
    // ลบแล้วแต่ของที่ตามหลังไม่ครบ (ปลดรอบบริการ · ยกเลิกเอกสาร FM-SA-04) — ทักกลางของแอปอยู่รอดข้ามหน้า
    const warning = responseWarningText(data);
    if (warning) notifyToast.warning(warning, RESPONSE_WARNING_TOAST);
    router.push("/sa/sales-orders");
    return true;
  }

  function remove() {
    setError("");
    setConfirmState({
      title: "ลบใบสั่งขายฉบับร่าง",
      description: `ต้องการลบ ${order.orderNumber} ถาวรหรือไม่`,
      // ใบย้อนหลัง: ฐานยกเลิกเอกสารแทนสัญญาตามใบในทรานแซกชันเดียวกัน (trigger ของ 0374) — ต้องบอกก่อนกด
      detail: ["การลบไม่สามารถย้อนกลับได้", historicalCancelEffect(order, order?.serviceContract)].filter(Boolean).join(" · "),
      confirmLabel: "ลบฉบับร่าง",
      tone: "danger",
      /* 🐞 เหตุที่ API ปฏิเสธการลบต้องอ่านได้ในโมดัล — แถบ error ของหน้าอยู่ใต้โมดัล และด่านลบของ
         ใบย้อนหลัง (`historicalDeleteBlock`: เปิดโซนให้ TS แล้ว · งวดที่บัญชีคอนเฟิร์ม ฯลฯ) ตอบ 400 */
      showsError: true,
      action: () => deleteOrder(`/api/sales-planning/sales-orders/${id}`),
    });
  }

  // บังคับลบ (break-glass ผู้ดูแลระบบ, mig 0152): ใบที่มีหลักฐานลายเซ็น/ฉบับตรึงลบทางปกติไม่ได้
  // ขั้นตอน: ขอพรีวิวว่าจะทำลายอะไร → ให้ยืนยันโดยเห็นรายการจริง → ค่อยลบ
  async function forceRemove() {
    setBusy("delete");
    setError("");
    const preview = await apiFetch(`/api/sales-planning/sales-orders/${id}?dryRun=1`, { method: "DELETE" })
      .then((r) => r.json()).catch(() => null);
    setBusy("");
    if (!preview) { setError("ขอพรีวิวการลบไม่สำเร็จ"); return; }
    /* ด่านที่บังคับลบก็ข้ามไม่ได้ (สายโซ่ Rev. · งวดที่ย้ายไปจากใบนี้ · ใบยื่นภาษี) — บอกเหตุ ไม่เปิดโมดัลยืนยันที่ลบไม่ได้จริง (review UI-6) */
    if (preview.blocked) {
      setError(preview.notes?.[0] || "บังคับลบใบนี้ไม่ได้");
      return;
    }
    const lines = (preview.cascade || []).map((c) => `· ${c.label}: ${c.count}`).join("\n");
    const notes = (preview.notes || []).join("\n");
    // ใบย้อนหลัง: เอกสารแทนสัญญาถูกยกเลิกตามใบด้วย (trigger ของ 0374) — ไม่ได้อยู่ในรายการ cascade ของพรีวิว
    const contractEffect = historicalCancelEffect(order, order?.serviceContract);
    setConfirmState({
      title: "บังคับลบใบสั่งขายพร้อมหลักฐาน",
      description: `ต้องการบังคับลบ ${order.orderNumber} ถาวรหรือไม่`,
      detail: <span className="pre-line">สิ่งที่จะถูกทำลาย:{"\n"}{lines || "· (ไม่มีข้อมูลพ่วง)"}{contractEffect ? `\n· ${contractEffect}` : ""}{notes ? `\n\n${notes}` : ""}</span>,
      confirmLabel: "ยืนยันบังคับลบ",
      tone: "danger",
      // 🐞 เหมือนกับโมดัลลบฉบับร่าง — ลบไม่ผ่าน (FK โซน · ของพ่วงที่ปลดไม่ได้) ต้องอ่านได้ในโมดัล
      showsError: true,
      action: () => deleteOrder(`/api/sales-planning/sales-orders/${id}?force=1`),
    });
  }

  async function printDocument() {
    const printWindow = prepareSalesOrderPrintWindow();
    if (!printWindow) return;
    if (dirty) {
      printWindow.close();
      setError("กรุณาบันทึกข้อมูลล่าสุดก่อนออกเอกสาร");
      return;
    }
    try {
      const [res, company] = await Promise.all([
        apiFetch(`/api/sales-planning/sales-orders/${id}`),
        getCompanyProfileForPrint(),
      ]);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "ไม่สามารถโหลดข้อมูลใบสั่งขายได้");
      // ฉบับตรึงก่อน (approved) — มี company + ลายเซ็นฝังจากตอนอนุมัติ; ไม่มี snapshot → เรนเดอร์สดพร้อม company profile
      await openSalesOrderPrintWindowPreferIssued(data, printWindow, company);
    } catch (printError) {
      showSalesOrderPrintError(printWindow, printError.message);
    }
  }

  const sortedLines = useMemo(
    () => (order?.lines || []).slice().sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [order?.lines],
  );

  // ของเข้าที่สั่งมาเพื่อผลิตใบนี้ (mig 0177) — สรุปเป็น "พร้อมผลิตหรือยัง"
  const deliveries = useMemo(() => order?.deliveries || [], [order?.deliveries]);
  const todayIso = useThaiToday({ seed: true }); // วันไทย · อัปเดตเองเมื่อกลับมาที่แท็บข้ามคืน (useThaiToday · งวด 2)
  const readiness = useMemo(
    () => productionReadiness(deliveries, todayIso),
    [deliveries, todayIso],
  );

  // ── แผนผลิตของใบนี้ (P-3) ────────────────────────────────────────────
  // ⭐ คำถามที่ SA เปิดหน้านี้มาตอบลูกค้าทางโทรศัพท์คือ **"ผลิตวันไหน"**
  // ⚠️ อ่านอย่างเดียว — วางคิวจริงทำที่ระบบวางแผนผลิต ซึ่ง PC เป็นเจ้าของงาน
  //    (สองทางแก้ = สองชุดกฎที่เพี้ยนหากันเสมอ)
  const [production, setProduction] = useState({ jobs: [], lines: [] });
  useEffect(() => {
    // ⛔ โมดูลวางแผนผลิตปิดแล้ว (มติ 2026-11-13) — ไม่ยิงเส้นที่ตอบ 404 ทุกครั้งที่เปิดใบ
    if (!order?.id || isModuleClosed("production")) return;
    apiFetch(`/api/production/jobs?salesOrderId=${order.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setProduction({ jobs: d?.jobs || [], lines: d?.lines || [] }))
      .catch(() => {});
  }, [order?.id]);
  const plan = useMemo(
    () => salesOrderPlanSummary(production.jobs, production.lines),
    [production],
  );

  /* ── ฝั่งบริการของใบย้อนหลัง: ไซต์ไหนที่ฝ่าย TS ตั้งรอบแล้ว ───────────────────
     ⭐ รางก้าวกับการ์ด "โซนในใบนี้" ต้องตอบว่า "ตั้งรอบหรือยัง" แต่ GET ของใบ **ไม่ได้**
        โหลดรอบขายของโซน/รอบบริการมาด้วยโดยตั้งใจ (คิวรี 5 ตาราง · ใบส่วนใหญ่เป็นสายสินค้า)
        ⇒ ยิงเส้นสรุปงานบริการของใบเองเฉพาะ **ใบย้อนหลังที่อนุมัติแล้ว** — ก่อนอนุมัติยังไม่มี
        รอบขายของโซนสักแถว (RPC อนุมัติเป็นคนสร้าง) จึงไม่มีอะไรให้ถาม
     ⚠️ โหลดไม่ขึ้น = สถานะรายโซนบอกว่าตรวจไม่ขึ้น ไม่ใช่เดาว่า "ยังไม่ตั้งรอบ" */
  const historicalApproved = isHistoricalOrder(order) && order?.status === "approved";
  const [serviceProgress, setServiceProgress] = useState({ status: "idle", data: null });
  useEffect(() => {
    if (!order?.id || !historicalApproved) { setServiceProgress({ status: "idle", data: null }); return undefined; }
    let alive = true;
    setServiceProgress({ status: "loading", data: null });
    apiFetch(`/api/sales-planning/sales-orders/${order.id}/service`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => { if (alive) setServiceProgress({ status: body ? "ready" : "error", data: body || null }); })
      .catch(() => { if (alive) setServiceProgress({ status: "error", data: null }); });
    return () => { alive = false; };
  }, [order?.id, historicalApproved]);
  const historicalProgress = useMemo(
    () => (serviceProgress.status === "ready"
      ? historicalServiceProgress(serviceProgress.data, order?.id || null)
      : { terms: [], plans: [], plannedSiteIds: null }),
    [serviceProgress, order?.id],
  );

  // ── บรีฟกลิ่นของใบนี้ ────────────────────────────────────────────────
  // ⭐ งานเริ่มที่ SO ไม่ใช่ที่หน้าคำร้อง — คนที่เพิ่งอนุมัติใบเสร็จควรกดต่อได้เลย
  // ไม่ต้องจำเลขที่แล้วไปไล่หาใน dropdown ของหน้าเปิดคำร้อง
  //
  // ⚠️ **ด่านเดียวกับ server** (`scentDesignOrderError`) — ปุ่มกับ API จึงขัดกันไม่ได้
  // ⚠️ ไม่มี `order` = ยังโหลดไม่เสร็จ ไม่ใช่ "เปิดไม่ได้" — memo นี้อยู่เหนือ early
  //    return ตามกฎ hooks จึงต้องกันเองด้วย `order?.` ทุกจุด
  const scentBrief = useMemo(() => {
    if (!order) return null;
    const lines = order.lines || [];
    const blocked = scentDesignOrderError(order, lines, {
      usedByRequestNo: order.scentRequest?.docNo || (order.scentRequest ? order.scentRequest.id : null),
      // ม-164 — ใบที่แนบอยู่กับคำร้องอื่น/เป็น Rev. ของใบที่มีคำร้อง ได้ข้อความตามบทบาทจาก server
      usedByText: order.scentRequest?.takenText || null,
    });
    return {
      blocked,
      existing: order.scentRequest || null,
      // ⚠️ **การ์ดโชว์เมื่อมีบรรทัดออกแบบกลิ่น ไม่ใช่เมื่อนับจำนวนได้** — ใบที่มี
      // บรรทัดแต่ `qty` อ่านไม่ออก (ทศนิยม/ศูนย์) คือเคสที่ต้องบอกผู้ใช้มากที่สุด
      // ผูกการ์ดกับตัวนับแล้วใบนั้นจะเงียบหายไปทั้งที่เป็นใบที่ต้องแก้
      hasDesignLines: scentDesignLines(lines).length > 0,
      // จำนวนกลิ่นที่ใบนี้ขาย — โชว์ให้เห็นว่าบรีฟจะงอกกี่ก้อนก่อนกดเข้าไป
      count: scentCountForOrder(lines),
    };
  }, [order]);

  /* ── เส้นเดินงานของใบนี้ (มติผู้ใช้ 2026-08-13) ────────────────────────
     ⭐ **เส้นเดียว** แทนการ์ดเต็มหลายใบ — บรีฟกลิ่นจบก่อนถึงสั่งของ
     ของครบก่อนถึงผลิต ⇒ มันต่อกัน ไม่ได้เดินพร้อมกัน · วัดจากหน้าจริงก่อนรื้อ:
     สามการ์ดเดิมกิน ~600px เพื่อบอกสิ่งที่อ่านจบได้ในแถบเดียว
     ⚠️ ช่วงที่ไม่เกี่ยวกับใบนี้เลยต้อง **หายไปทั้งช่วง** ไม่ใช่ขึ้นว่า "ไม่มี"

     ⭐ **สรรพสามิตเข้ามาอยู่บนเส้นเดียวกันด้วย** (มติผู้ใช้ 2026-08-17) — เดิมเป็นการ์ด
     แยกล่างสุดของหน้า ทั้งที่ตอบคำถามเดียวกับเส้นนี้คือ "ใบนี้ติดอยู่ตรงไหน"
     และเรื่องทะเบียนถูกยุบเหลือตัวนับในบรรทัดเทาบรรทัดเดียวที่ไม่บอกว่า FG ตัวไหนค้าง */
  /* ⭐ แผนรื้อสรรพสามิต PR3: ช่วงค่าสรรพสามิต = ออกใบเสนอราคาค่าสรรพสามิต / ไม่เรียกเก็บในระบบ — ใบยื่นกรมเป็นงานของ RA
     (ทางสร้างใบยื่นของฝ่ายขายปิดแล้ว) · สิทธิ์ = สิทธิ์แก้ใบนี้ (`order.canEdit` ของ server) */
  const exciseCanEdit = !!order?.canEdit;
  /* รายการของแผงทะเบียน = FG สรรพสามิตของใบ (หนึ่งรายการต่อสินค้า) — สถานะจาก resolveSoFiling (GET …/from-sales-order)
     คำขอใหม่ใช้ลูกค้าของใบ (server ผูกลูกค้าเจ้าของ FG ให้เองเมื่อ FG มีเจ้าของ) */
  const regItems = useMemo(() => {
    const seen = new Set();
    const stateStatus = { draft: "draft", pending: "pending_legal", rejected: "rejected", approved: "approved" };
    return (filingState?.lines || []).filter((line) => line.productId && !seen.has(line.productId) && seen.add(line.productId)).map((line) => ({
      key: line.productId,
      productId: line.productId,
      customerId: order?.customerId || null,
      customerName: order?.customerName || null,
      fgCode: line.fgCode,
      label: line.description,
      registrationId: line.registrationLinkId || null,
      stateLabel: stateStatus[line.registrationState] ? statusMeta(stateStatus[line.registrationState]).label : "ยังไม่มีทะเบียน",
    }));
  }, [filingState, order?.customerId, order?.customerName]);

  const exciseTrack = useMemo(() => ({
    ...filingState,
    exciseQuote: {
      ...exciseQuoteState,
      notBilledLabel: exciseQuoteState?.notBilled ? exciseNotBilledTitle(exciseQuoteState.notBilled.kind) : null,
    },
    onCreateQuote: createExciseQuote,
    onNotBilled: () => { setNotBilledError(""); setNotBilledOpen(true); },
    onClearNotBilled: exciseCanEdit ? clearNotBilled : null,
    onCloseRemainder: () => { setRemainderError(""); setRemainderMode("close"); },
    onOpenRegistration: (line) => setRegPanel({ key: line?.productId || line?.fgCode || null }),
    onReopenRemainder: () => { setRemainderError(""); setRemainderMode("reopen"); },
    createLabel: "ออกใบเสนอราคาค่าสรรพสามิต",
    actionDisabled: !!busy,
    createDisabledReason: exciseCanEdit ? null : "ต้องมีสิทธิ์แก้ใบสั่งขายนี้จึงออกใบค่าสรรพสามิตได้",
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handler ประกาศเป็น function ธรรมดา อ้างอิงคงที่ต่อ render
  }), [filingState, exciseQuoteState, busy, exciseCanEdit]);

  const workTrack = useMemo(
    () => salesOrderWorkTrack({
      scent: scentBrief,
      readiness,
      plan,
      excise: exciseTrack,
      orderId: order?.id || id,
      // ⭐ รูปของเส้นมาจากประเภทดีลแม่ — SCENT ไม่มีของเข้า/ผลิต · OTHER ยังไม่นิยามสาย
      dealType: order?.deal ? dealTypeOf(order.deal) : null,
      approved: order?.status === "approved",
    }),
    [scentBrief, readiness, plan, exciseTrack, order?.id, id, order?.deal, order?.status],
  );

  const installments = useMemo(() => order?.installments || [], [order?.installments]);

  /* 🪤 **ส่วนลดท้ายใบมีที่แสดงสองที่บนหน้าเดียว** — การ์ดสรุปข้างและท้ายตารางรายการ
     ของเดิมเขียนแยกกันแล้วเพี้ยน: ข้างเป็น `฿1.00` ท้ายตารางเป็น `-฿1.00` และมีแต่
     ท้ายตารางที่ขึ้น N/A ตอนไม่มีส่วนลด ⇒ ตัวเลขเดียวกันอ่านได้สองความหมาย
     ⚠️ ส่วนลดคือยอด **หัก** เครื่องหมายลบจึงเป็นความหมาย ไม่ใช่การตกแต่ง
     ⇒ ประกอบที่นี่ที่เดียว แล้วสองที่ spread ไปใช้ ห้ามเขียนค่าเองซ้ำ */
  const discountRow = useMemo(() => ({
    id: "discount",
    label: "ส่วนลดท้ายใบ",
    value: Number(order?.discountAmount || 0) > 0 ? `-${fmtMoney(order.discountAmount)}` : NA,
  }), [order?.discountAmount]);
  /* ⭐ ใบ "รวม VAT แล้ว" (มติเจ้าของ 03/12/2026 · docs/vat-included-split.md): หัวใบสั่งขายไม่มี vatRate ⇒ ตัดสินจากรูปยอด
     (มี VAT แต่ยอดรวม = ยอดหลังหักส่วนลด) · ใบย้อนหลัง/ใบที่ยังไม่ถอด VAT = แถวเดิม · ประกอบที่นี่ที่เดียวเหมือน discountRow */
  const vatIncluded = vatIncludedOf(order || {});
  const vatRows = useMemo(() => vatTotalsRows(order || {}, fmtMoney), [order]);
  /* ตัวเลข "เก็บเงินแล้ว x/y" ของภาพรวม/หัวแท็บ — กติกาเดียวกับแผงงวด (review UI-2/UI-3): งวดโมฆะของใบยกเลิกไม่ใช่งวดที่ต้องเก็บ
     · งวดที่คืนเงินแล้วไม่ใช่เงินที่เก็บได้ (paymentRollup) */
  const paymentSummary = useMemo(
    () => paymentRollup(installments.filter((row) => !installmentVoid(row, { status: order?.status })), todayIso),
    [installments, todayIso, order?.status],
  );

  /* ใบนี้มีรอบบริการไหม — เกณฑ์เดียวกับด่านเงิน (สาย SERVICE + บรรทัดหมวด 02-001)
     · สายอ่านจาก `order.deal` ที่ API แนบมา (ตัวถอยของฟังก์ชัน · งวด P3b-1 ยุบโครงการ เลิกอ่านโครงการ) */
  const hasServiceRounds = orderHasServiceRounds(order, order?.lines);
  /* ใบที่ยกเลิกแล้วเงินยกไป/คืนลูกค้าแล้ว = กู้คืนไม่ได้ (PR3 · mig 0378) — ตัวเดียวกับที่ route ใช้ปฏิเสธ (คำใบ้ของปุ่ม) */
  const restoreMoneyBlock = cancelledMoneyRestoreBlock(installments, order?.carriedAway);
  /* QT ต้องยัง Won (ตัวเดียวกับที่ route ใช้ · ใบพี่น้องของ QT เดียวกัน route อ่านสดเอง — หน้าไม่มีรายการนั้น) */
  const restoreBlock = restoreMoneyBlock || salesOrderRestoreBlock(order);
  /* 🔑 **เส้นบริการ — กว้างกว่า และตั้งใจให้กว้าง** (ดูเหตุผลเต็มที่ `orderOnServiceLine`)
     วัดจริง 08/09: ใบบนเส้นบริการ 30 ใบ แต่เข้าเกณฑ์แคบแค่ 8 ⇒ อีก 22 ใบเปิดแท็บสัญญา
     ไม่ได้เลย ทั้งที่เป็นงานบริการจริง และสัญญาคือด่านแรกของทั้งเส้น */
  const onServiceLine = orderOnServiceLine(order);
  /* ค่าของช่องหัวใบ "รอบบริการที่ขาย" ของใบย้อนหลัง — คิดจากบรรทัดที่มีอยู่แล้ว ไม่ยิง API
     ⭐ มติเจ้าของ 08/10 รอบสอง (จอฝ่ายขายที่เหลือ): พูด "12 เดือน/โซน" (ช่วง "6–12 เดือน/โซน") จาก `historicalRoundsSoldText` —
       🔴 ไม่ใช่ผลรวมรายบรรทัดแบบเดิม ("48 รอบ" ของ 4 โซน × 12 รอบ): ผลรวมติดหน่วยเดือนอ่านเป็น "48 เดือน" ทั้งที่สัญญา 12 เดือน
       · null = ยังไม่มีบรรทัดไหนมีจำนวนรอบ (จอขีด) */
  const roundsSoldText = historicalRoundsSoldText(order?.lines);

  /* ── แท็บของหน้าใบ (PR-F · มติผู้ใช้ 2026-08-31 "ทาง ก") ──────────────────
     ⭐ **ไม่มีแถบสถานะเส้นที่สอง** — แผนเดิมให้เพิ่มเส้น 4 ช่อง (ยืนยัน SO · สัญญา ·
     จ่ายถึง · งานบริการ) เหนือเส้นเดินงาน · ผู้ใช้เลือกทาง ก จากม็อกเทียบสามทรง:
     ป้ายบนหัวแท็บบอกสถานะครบอยู่แล้ว และกดครั้งเดียวเจอเหตุเต็มในแท็บนั้น
     ⇒ ไม่ต้องมีที่ที่สองมาเขียนเรื่องเดียวกันแล้วคอยดูแลให้ตรงกัน
     ⚠️ **เส้นเดินงานเดิมอยู่ครบ** (บรีฟกลิ่น/ขึ้นทะเบียน/ของเข้า/ผลิต/ยื่นภาษี) —
     ใบส่วนใหญ่ในระบบเป็นสายสินค้า ถอดเส้นนั้นคือเสียมากกว่าได้

     ⚠️ แท็บ "งานบริการ" ขึ้นเฉพาะใบที่มีรอบบริการ · แท็บ "สัญญา" ขึ้นทุกใบตั้งแต่ 25/09 (ดู `showDealContracts`) */
  /* ⚠️ **สองแท็บใช้คนละเกณฑ์โดยตั้งใจ** — "สัญญา" มีสัญญาทุกฉบับของดีล (ทุกสาย) + เป็นด่านแรกของเส้นบริการ
     ⇒ เปิดทุกใบ · ส่วน "งานบริการ" มีตารางกรอกจำนวนรอบที่ตีกลับ
     บรรทัดนอกหมวด 02-001 (`validateServiceRoundsPatch`) ⇒ เปิดกว้างจะได้แท็บที่เปิดได้
     แต่ไม่มีแถวให้กรอก */
  /* ⭐ แท็บ "เอกสาร" (มติเจ้าของ 25/09/2569) — ทุกใบมี · อยู่ถัดภาพรวม · ตัวเลขบนหัวแท็บ = ไฟล์ทุกบ้านของใบ
     ⇒ ตัวโหลดอยู่ที่หน้า ไม่ใช่ในแผง (หัวแท็บต้องรู้ก่อนเปิดแท็บ) · โหลดใหม่เมื่อสถานะ/เวลาแก้ของใบขยับ */
  const salesOrderDocs = useSalesOrderDocuments(
    order?.id,
    `${order?.status || ""}|${order?.updatedAt || ""}|${order?.serviceContractId || ""}|${installmentFilesKey(installments)}`,
  );
  /* ⭐ **แท็บ "สัญญา" ขึ้นทุกใบ** (มติเจ้าของ 25/09/2569 "เพิ่มสัญญาในหน้า SO" → เลือก "ทุกใบ") —
     ของเดิมขึ้นเฉพาะใบบนเส้นบริการ ⇒ สัญญาออกแบบกลิ่นบนดีลที่มี SO (8 ใบวันนั้น · 4 ใบเป็นสายสินค้า)
     เปิดดูจาก SO ไม่ได้เลย · ในแท็บ: การ์ดผูกสัญญาบริการ (เฉพาะเส้นบริการ) + การ์ดสัญญาทุกฉบับของดีล
     ⚠️ ใบย้อนหลังที่ไม่อยู่เส้นบริการไม่มีอะไรให้แสดง (ไม่มีการ์ดสัญญาของดีล — ดู `showDealContracts`) */
  const showDealContracts = !isHistoricalOrder(order) && !isExciseOrder(order);
  const tabKeys = ["overview", "documents", ...(onServiceLine || showDealContracts ? ["contract"] : []), "payment",
    ...(hasServiceRounds ? ["service"] : []), "history"];
  const urlTab = searchParams.get("tab");
  /* 🪤 `#payment` จากทะเบียนการชำระของฝ่ายบัญชี — ของเดิมเป็น anchor ไปการ์ดกลางหน้า
     พอการ์ดย้ายเข้าแท็บ ลิงก์เดิมจะพาไปหน้าที่ไม่มีการ์ดนั้นอยู่เลย ⇒ ต้องแปลเป็นแท็บ
     (ลิงก์ที่ส่งไปแล้วในอีเมล/แชตแก้ย้อนหลังไม่ได้) */
  const [tab, setTab] = useState("overview");
  useEffect(() => {
    const asked = urlTab || (typeof window !== "undefined" && window.location.hash === "#payment" ? "payment" : null);
    if (asked && tabKeys.includes(asked)) setTab(asked);
    /* 🐞 **ต้องผูก `order?.id` ไว้ในรายการพึ่งพาด้วย** — เอฟเฟกต์รอบแรกเกิดตอนใบยัง
       โหลดไม่เสร็จ ซึ่งเป็นจังหวะที่ `window.location.hash` ยังอ่านไม่ได้จริง (วัดเอง
       บนพรีวิว: `?tab=payment` เข้าแท็บถูก แต่ `#payment` ไม่เข้า ทั้งที่ hash อยู่ครบ
       ตอนตรวจทีหลัง) ⇒ ถามซ้ำอีกครั้งเมื่อใบมาถึง
       ⚠️ ห้ามตัด `urlTab` ออก — ลิงก์ `?tab=` ต้องยังทำงานตอนสลับใบไปมาด้วย */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlTab, hasServiceRounds, onServiceLine, order?.id]);
  /* ⭐ ลิงก์ `#service-setup` (คิวอนุมัติ · รายการ · แท็บ TS) = แท็บภาพรวมแล้วเลื่อนไปการ์ดรายการ
     ⚠️ รอก้อนงานบริการก่อน (ใบที่ต้องตั้ง) — การ์ดยังสั้นอยู่ตอนโหลด เลื่อนไปก่อนจะหยุดผิดที่ · ครั้งเดียวต่อการเปิดหน้า */
  const hashScrolled = useRef(false);
  useEffect(() => {
    if (hashScrolled.current || !order?.id || typeof window === "undefined") return;
    if (window.location.hash !== "#service-setup") return;
    if (setupRequired && !setup.data && !setup.error) return;
    hashScrolled.current = true;
    setTab("overview");
    window.requestAnimationFrame(() => document.getElementById("service-setup")?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }, [order?.id, setupRequired, setup.data, setup.error]);
  // ใบเปลี่ยนสายกลางคัน (Rev./แก้บรรทัด) แล้วแท็บที่เลือกอยู่หายไป = จอว่างเปล่า
  const activeTab = tabKeys.includes(tab) ? tab : "overview";
  const selectTab = async (next) => {
    /* ร่างวันงวดค้างในแท็บการชำระ — สลับแท็บ = แผงถูกถอด ร่างหาย ⇒ ถามก่อน (กล่องเดียวกับการออกจากหน้า) */
    if (activeTab === "payment" && next !== "payment" && datesDirty && !(await confirmAction({
      title: "ทิ้งวันงวดที่ยังไม่บันทึก?",
      description: "มีวันงวดที่แก้ค้างไว้ (ยังไม่บันทึก) — สลับแท็บแล้วที่แก้ไว้จะหาย",
      confirmLabel: "ทิ้งแล้วสลับแท็บ",
      cancelLabel: "กลับไปบันทึก",
      danger: true,
    }))) return false;
    setTab(next);
    /* เขียนลง URL ให้คิว FN/TS และกระดิ่งลิงก์ตรงแท็บได้ — replace ไม่ push
       (สลับแท็บไม่ใช่การเดินทาง ปุ่ม back ต้องกลับไปหน้าก่อนหน้า ไม่ใช่แท็บก่อนหน้า) */
    router.replace(next === "overview" ? `/sa/sales-orders/${order.id}` : `/sa/sales-orders/${order.id}?tab=${next}`, { scroll: false });
    /* คืนว่าสลับจริงไหม — "ไปแก้" ของแผงแดง (jumpToIssue) โฟกัสช่องต่อเฉพาะเมื่อสลับแล้ว (กดกลับไปบันทึก = อยู่ที่เดิม) */
    return true;
  };


  if (!order) {
    return <Workspace icon={<ClipboardList size={22} />} title="ใบสั่งขาย" back={{ href: "/sa/sales-orders", label: "กลับหน้ารายการ SO" }} loading={!error}>{error && <div className="glass-panel" style={{ padding: 14, color: "var(--red)" }}>{error}</div>}</Workspace>;
  }

  const approved = order.status === "approved";
  /* ⭐ ใบสั่งขายย้อนหลัง (มติ 22/09 · mig 0374) — เกือบทุกกิ่งของหน้านี้ถามตัวนี้ตัวเดียว */
  const historical = isHistoricalOrder(order);
  /* ⭐ SO ค่าสรรพสามิต (PR4 · mig 0416) — ไม่มีดีล/โครงการ · ไม่นับ Actual · ไม่มี Rev./ย้อนอนุมัติ · ผู้ยื่น = เจ้าของดีลของ SO ต้นทาง */
  const exciseOrder = isExciseOrder(order);
  const approvalDeal = salesOrderApprovalDeal(order);
  /* ⭐ ยอดของใบนี้อยู่กองไหน (มติผู้ใช้ 2026-09-11 · mig 0353) — ตัวตัดสินกลางตัวเดียวกับ
     ตาราง SO ทุกจอ: 'actual' | 'pending_approval' | 'excluded' */
  const amountKind = salesOrderAmountKind(order);
  /* ⭐ ใบ "Actual รายงวด" (mig 0412 · มติเจ้าของ 26/10/2026) — Actual ของใบ = งวดที่ AE Sup อนุมัติแล้ว (cache `actualCountedAmount`)
     ไม่ใช่ยอดเต็ม · ที่เหลือแยกสองกอง: ยื่นแล้วรอ AE Sup ("รออนุมัติ") · ยังไม่ยื่น ("รอนับรายงวด") — ตัวอ่านเดียวกับตาราง SO/ดีล
     · `instProgress` = x/y งวด ของราง "นับ Actual" (นับจากงวดของใบ) · ใบแบบเต็ม = null ทุกตัว (หน้าตาเดิมทุกจุด) */
  const instActual = isInstallmentActualOrder(order) && !historical;
  /* ⭐ ใบ "ไม่นับ Actual" (mig 0439 · มติเจ้าของ 20/11/2026) — อนุมัติตามปกติ แต่ยอดไม่เข้า Actual / % เป้า / กองไหนเลย ถาวร
     · อ่านจาก `actualMode` ล้วน (ค่าค้างบนใบที่ย้อนอนุมัติ/ยกเลิก) · ใบย้อนหลัง/ค่าสรรพสามิตไม่ใช่แบบนี้ (มีป้ายของตัวเอง)
     · `amountKind === "none"` = ใบที่อนุมัติอยู่แบบนี้ · เหตุผลโชว์คู่ป้ายบนหัวใบ + คำอธิบายสถานะ + การ์ดสรุป */
  const noneActual = isNoActualOrder(order);
  const noneReason = actualNoneReasonOf(order);
  const instProgress = instActual ? installmentActualProgress(order, installments) : null;
  const instCounted = instActual ? salesOrderCountedActual(order) : 0;
  const instSubmitted = instActual ? salesOrderSubmittedActual(order) : 0;
  const instRemaining = instActual ? salesOrderRemainingActual(order) : 0;
  const instProgressText = instProgress ? `${fmtNumber(instProgress.counted)}/${fmtNumber(instProgress.total)} งวด` : "";
  /* บรรทัดกองใต้ "Actual ก่อน VAT" ของการ์ดสรุป — แต่ละท่อนห้ามขาดกลาง (keepPhrases · UAT 27/10 ข้อ 5) */
  const instSummaryParts = instActual ? [
    `นับแล้ว ${instProgressText}`,
    instSubmitted > 0 ? `${PENDING_APPROVAL_LABEL} ${fmtMoney(instSubmitted)}` : "",
    instRemaining > 0 ? `${INSTALLMENT_REMAINING_LABEL} ${fmtMoney(instRemaining)}` : "",
  ].filter(Boolean) : [];
  /* 🐞 review รอบสอง 26/10: เจ้าของดีลถูกป้ายเมนู/"รอฉันลงมือ" ส่งมา (เลนเจ้าของดีล — installmentActualReadyForOwner) แต่ภาพรวม
     พูดแค่ "งวดที่เหลือนับเมื่อ AE Sup อนุมัติ" ⇒ ทุกจอบอกว่ารอคนอื่น ทั้งที่งานอยู่ที่เขา ("ยื่นขอนับงวดนี้" อยู่ในแท็บการชำระเท่านั้น)
     ⇒ เจ้าของดีลที่มีงวดยื่นได้ตอนนี้ (nextSubmittableInstallment ตัวเดียวกับเลน) เห็นคำสั่งของตัวเองในคำอธิบายสถานะ
     (ไม่ใส่ป้ายตัวเลขบนแท็บ — ป้ายแดงของแท็บมาจากข้อหลังกดยื่นเท่านั้น · กฎ 3 ของ soPageServiceSetup · ทะเบียน SO พาแถวมาแท็บนี้ตรง ๆ แล้ว) */
  const ownerNextInst = instActual && order.status === "approved" && order.meId && order.meId === order.deal?.ownerId
    && !instProgress?.complete ? nextSubmittableInstallment(order, installments) : null;
  /* ขั้นถัดไปของสภาพพิเศษ (UAT 27/10 ข้อ 1 · 8) — งวดไม่ตรึง (ปุ่มกู้) · นับครบ · ใบนับทั้งก้อนที่มีงวดค้าง ("นับงวดที่ค้าง") · ยังไม่มีงวด
     คำเดียวกับบรรทัดสรุปของการ์ดการชำระ (installmentActualNextStep) · null = ปกติ (เจ้าของดีลยื่นได้ / รอ AE Sup อนุมัติทีละงวด)
     🐞 เดิมทุกสภาพที่ยังไม่ครบได้ "งวดที่เหลือนับเมื่อ AE Sup อนุมัติแต่ละงวด" — ผิดทั้งใบที่งวดไม่ตรึงและใบที่กดนับที่เหลือทั้งหมดแล้ว */
  /* อ่านงวดไม่ขึ้น (GET `installmentsError` · review รอบหก) = ไม่รู้ว่ามีงวดอะไร ⇒ ไม่สั่ง "เริ่มติดตามการชำระ" (no_rows) — การ์ดการชำระบอกเหตุเอง */
  const instNextStep = instActual && order.status === "approved" && !(order.installmentsError && !installments.length)
    ? installmentActualNextStep(order, installments) : null;
  /* 🐞 แถบเน้นท้ายตารางรายการเคยเขียน "Actual ก่อน VAT" สีเขียว **ทุกสถานะ** ขณะที่การ์ดสรุป
     ข้าง ๆ บอก "ยังไม่นับ" ⇒ ใบเดียวกันพูดสองเรื่อง · ป้ายและสีเดินตามกองของยอดแล้ว:
     อนุมัติ = เขียว Actual · รออนุมัติ = amber (ห้ามเขียว) · ที่เหลือ = ยอดของใบเฉย ๆ สีกลาง */
  const amountHighlight = {
    id: "actual",
    value: fmtMoney(order.actualAmount),
    /* ใบรายงวด (mig 0412): นับแล้ว / เต็มใบ — เขียวเท่าที่นับจริง ป้ายบอกว่าเป็นรายงวด */
    ...(amountKind === "actual" && instActual
      ? { label: "Actual ก่อน VAT · รายงวด", tone: "success", value: `${fmtMoney(instCounted)} / ${fmtMoney(order.actualAmount)}` }
      : amountKind === "actual"
      ? { label: "Actual ก่อน VAT", tone: "success" }
      /* ใบ "ไม่นับ Actual" (mig 0439): ยอดของใบเฉย ๆ สีกลาง ป้ายบอกว่าไม่นับ (ห้ามเขียว — ไม่ใช่ Actual) */
      : amountKind === "none"
      ? { label: "ยอดก่อน VAT · ไม่นับ Actual", tone: "neutral" }
      : amountKind === "pending_approval"
        ? { label: `${PENDING_APPROVAL_LABEL} (ก่อน VAT)`, tone: "warning" }
        : { label: "ยอดก่อน VAT", tone: "neutral" }),
    /* ใบค่าสรรพสามิต: actualAmount = 0 เสมอ (CHECK 0414) ⇒ ยอดก่อน VAT ของใบคิดจากยอดรวม − VAT ไม่ใช่ช่อง Actual */
    ...(exciseOrder ? { value: fmtMoney(excisePreVatAmount(order)) } : {}),
  };
  /* ⭐ **สิทธิ์แก้ = cap ของคน × ขอบเขตของใบ** — `canEdit` ที่ server ส่งมาคิด
     `canEditSalesPlanning(user) && inSalesEditScope(user, deal)` ตัวเดียวกับที่ทุก action
     ใน PATCH ใช้ปฏิเสธ ⇒ ปุ่มกับหลังบ้านขัดกันไม่ได้ (แพตเทิร์นเดียวกับหน้าสัญญา)
     ⚠️ ยังคูณ cap ฝั่งจอด้วย — คนที่ถูกถอด cap ระหว่างเปิดหน้าค้างไว้ต้องไม่เห็นปุ่ม */
  const canEdit = !!order.canEdit && canEditCap;
  // แบ่งแยกหน้าที่: ผู้ตรวจสอบที่เป็นผู้สร้าง/ผู้ยื่น SO เอง อนุมัติ/ตีกลับใบนี้ไม่ได้
  const ownSalesOrder = isSalesOrderSelfApproval(order, order.meId);
  const canReviewThis = reviewer && !ownSalesOrder;
  const canAdminOverride = role === "admin" && ownSalesOrder && order.status === "pending_approval";
  /* ⚠️ **ใบย้อนหลังไม่มีโหมดแก้ในหน้านี้** — ทั้งใบ (สัญญา · โซน · งวด · หลักฐาน) แก้ที่ฟอร์มคีย์ใบ
     หน้าเต็มตัวเดียวกับตอนสร้าง (กฎ AGENTS.md "ปุ่มแก้ไขต้องเปิดฟอร์มตัวเดียวกับตอนสร้าง")
     ⇒ ปุ่มหลักของใบร่าง/ตีกลับคือลิงก์ไปฟอร์มนั้น ไม่ใช่ `setEditMode(true)` ที่แก้ได้แค่หมายเหตุ */
  const canEditDocument = canEdit && !historical && ["draft", "rejected"].includes(order.status);
  const canEditHistorical = canEdit && historical && HISTORICAL_EDITABLE_STATUSES.includes(order.status);
  /* ⭐ **ออกสัญญาจากใบนี้** — ปุ่มบนการ์ด "สัญญา" ในแท็บสัญญา (เดิมอยู่การ์ดจัดการ · ย้าย 25/09)
     ⚠️ **ไม่ตรวจชนิด/ความพร้อมที่นี่** — โมดัลถามด่านตัวเดียวกับ API แล้วบอกเหตุถ้าออกไม่ได้
        (ดีลไม่มีใบเสนอราคาที่อนุมัติ ฯลฯ) · ซ่อนเงียบ = คนถามว่าปุ่มอยู่ไหน
     ⚠️ **สัญญาที่เพิ่งสร้างผูกเข้าใบนี้ไม่ได้ทันที** — ร่างใหม่เป็น `draft` ส่วนการ์ดผูกรับเฉพาะ `signed`
        ⇒ เส้นทางจริงคือ ออกสัญญา → ออกเลข → ลงนาม → AE Sup รับรอง → กลับมาผูก (โมดัลพาไปหน้าสัญญาเอง)
     ⚠️ ใบย้อนหลังไม่มีปุ่มนี้ — ออกฉบับที่สองจากใบนี้ = ฉบับที่ผูกไม่ได้ (ด่าน serviceContractLinkError ปิดอยู่)
        · ใบยกเลิก/ถูกแทนด้วย Rev. ไม่มีปุ่ม · ระหว่างโหมดแก้ไม่มีปุ่ม (เงื่อนไขเดิมของปุ่มบนการ์ดจัดการ) */
  const canCreateContract = canEdit && !historical && !exciseOrder && !editMode && !["cancelled", "revised"].includes(order.status);
  // ยื่น = ลงนามช่อง "ฝ่ายขาย" ซึ่งเป็นของ AE เจ้าของดีล — AC สร้างใบแทนได้ แต่ต้องส่งต่อ
  // ให้เจ้าของดีลกดยื่นเอง (มติผู้ใช้ 2026-08-05) · server บังคับซ้ำที่ action submit
  const canSubmitThis = canSubmitSalesOrder({ id: order.meId, role }, approvalDeal);
  // ชื่อเจ้าของดีลที่ต้องเป็นคนกดยื่น — ใช้ตัวเดียวกับที่การ์ดดีลแสดง (ใบค่าสรรพสามิต = เจ้าของดีลของ SO ต้นทาง)
  const dealOwnerName = livePersonName(directory, approvalDeal?.ownerId, approvalDeal?.ownerName);
  const editable = canEditDocument && editMode;
  // ดึงกลับ = ของผู้ยื่นเท่านั้น (มติ 2026-07-26) — เงื่อนไขเดียวกับด่านฝั่ง API
  const canWithdraw = canWithdrawSalesOrderSubmission(order, { userId: order.meId });
  // สองขั้น (mig 0166): ย้อนการอนุมัติ → สถานะกลางที่แก้ไม่ได้ → ออก Rev.
  const canRevoke = canRevokeSalesOrderApproval(order, { reviewer });
  /* ⭐ ออก Rev. = AE เจ้าของดีล + ผู้รีวิว (มติ 24/09) · คนอื่นที่แก้ใบนี้ได้ (เช่น AC ผู้สร้าง) เห็นปุ่มจาง
     พร้อมชื่อคนที่ต้องกด — แพตเทิร์นเดียวกับปุ่ม "ยื่นอนุมัติ" (ติดด่าน = โชว์แล้วบอกเหตุ)
     🐞 เดิมผู้รีวิวคนเดียวและไม่โชว์อะไรเลย ⇒ AE เปิดใบที่ถูกย้อนอนุมัติแล้วไม่มีทางไปต่อ (SO-26080138-0) */
  const canRevise = canEdit && canIssueSalesOrderRevision(order, { reviewer, userId: order.meId, deal: order.deal });
  const reviseBlocked = !canRevise && canEdit && !historical && order.status === "approval_revoked";
  /* ผู้รีวิวที่ไม่ใช่เจ้าของดีลกดเอง ⇒ ใบ Rev. มีเขาเป็นผู้สร้าง แล้วเขาอนุมัติใบนั้นเองไม่ได้ (แบ่งแยกหน้าที่ ·
     admin ข้ามได้ด้วย Admin Override) — บอกในโมดัลก่อนกด ไม่ใช่ไปเจอตอนจะอนุมัติ */
  const reviseMakesMeCreator = canRevise && role !== "admin" && order.meId !== order.deal?.ownerId;
  /* ใบสั่งขายย้อนหลัง (mig 0374) พูดคนละเรื่องกับใบปกติทุกสถานะ — ของใบปกติบอกผลต่อ Actual ทุกบรรทัด
     ⇒ ป้าย/คำอธิบายมาจาก `historicalStatusCopy` ที่เดียว (พร้อมเทสต์ว่าไม่มีประโยคไหนบอกว่า "นับ Actual") */
  const historicalCopy = historical ? historicalStatusCopy(order.status) : null;
  const status = historicalCopy
    ? {
      label: historicalCopy.label,
      color: HISTORICAL_TONE_COLOR[historicalCopy.tone] || "var(--text-3)",
      description: historicalCopy.description,
    }
    /* ใบอนุมัติแบบรายงวด (mig 0412): "ยอดถูกนับเป็น Actual แล้ว" ไม่จริง — บอกว่านับแล้วกี่งวด เท่าไรจากยอดเต็ม */
    : instActual && order.status === "approved"
      ? {
        ...STATUS.approved,
        /* นับครบทุกงวดแล้ว = ไม่มี "งวดที่เหลือ" (review 26/10) */
        description: `นับ Actual รายงวด — นับแล้ว ${instProgressText} ${fmtMoney(instCounted)} จาก ${fmtMoney(order.actualAmount)} (ก่อน VAT) · ${
          instNextStep ? instNextStep.text
            : ownerNextInst ? `งวดที่ ${ownerNextInst.seq} ${ownerNextInst.actualStatus === "rejected" ? "ถูกตีกลับ — แก้แล้วยื่นใหม่" : "ยื่นขอนับได้แล้ว"}`
              + " ที่แท็บการชำระ (“ยื่นขอนับงวดนี้”)"
              : "งวดที่เหลือนับเมื่อ AE Sup อนุมัติแต่ละงวด"}`,
      }
      /* ใบ "ไม่นับ Actual" (mig 0439): "ยอดถูกนับเป็น Actual แล้ว" / "ยอดหลุดจาก Actual แล้ว" ไม่จริง — บอกแบบที่เลือก + เหตุผล */
      : noneActual && order.status === "approved"
        ? { ...STATUS.approved, description: noneReason ? `${APPROVED_NONE_TEXT} — เหตุผล: ${noneReason}` : APPROVED_NONE_TEXT }
      : noneActual && order.status === "approval_revoked"
        ? {
          ...STATUS.approval_revoked,
          description: "ใบนี้ไม่นับ Actual — ไม่มียอดหลุด · แก้ฉบับเดิมไม่ได้ ต้องออก Rev. (AE เจ้าของดีลหรือ AE Supervisor กดได้) · อยากนับ: อนุมัติ Rev. แบบ “นับ Actual เต็ม” หรือ “รายงวด”",
        }
      : exciseOrder && STATUS[order.status]
        ? { ...STATUS[order.status], description: EXCISE_ORDER_STATUS_DESCRIPTION[order.status] || STATUS[order.status].description }
        : STATUS[order.status] || { label: order.status, color: "var(--text-3)", description: "" };
  const workflowIndex = order.status === "approved" ? 3
    : ["pending_approval", "approval_revoked"].includes(order.status) ? 1 : 0;
  const workflow = [
    { label: "จัดทำร่าง", hint: order.createdByName || "ผู้จัดทำ" },
    { label: "ยื่นอนุมัติ", hint: order.submittedAt ? fmtDate(order.submittedAt) : "รอผู้จัดทำ" },
    { label: "AE Supervisor ตรวจ", hint: order.status === "rejected" ? "ตีกลับแล้ว" : order.approvedByName ? `${order.approvedByName}${order.approvalMode === "admin_override" ? " · Admin Override" : ""}` : "รอตรวจ" },
    exciseOrder ? { label: "ไม่นับ Actual", hint: "ค่าสรรพสามิต" }
    /* ใบ "ไม่นับ Actual" ที่อนุมัติอยู่ (mig 0439): ขั้นนี้คือการเลือกไม่นับตอนอนุมัติ — ไม่มียอดให้โชว์ (ยอดของใบอยู่ที่หัวใบ "ยอดก่อน VAT")
       · ใบที่ย้อนอนุมัติ/ยกเลิกแล้ว = ขั้น "นับ Actual · ยังไม่นับ" ตามเดิม (Rev. เลือกแบบใหม่ได้) */
    : amountKind === "none" ? { label: "ไม่นับ Actual", hint: "ผู้อนุมัติเลือกไม่นับ" } : {
      label: "นับ Actual",
      /* ใบรายงวดที่ยังนับไม่ครบ (review 26/10): ขั้นนี้ยังเดินอยู่ — คู่ขนานกับขั้นบัญชีปิดใบ (ปิดได้เมื่อทุกงวดรับรอง = ทุกงวดนับแล้ว)
         ⇒ ประกาศ `current` เอง (workflowStepsFromIndex: state ที่ประกาศชนะ index · มติ 01/09) ไม่ให้ราง ✓ ทั้งที่ยังเหลืองวดรอนับ */
      ...(order.status === "approved" && instProgress && !instProgress.complete ? { state: "current" } : {}),
      // เดินตามกองของยอด ไม่ใช่สถานะเปล่า ๆ — ใบย้อนหลังอนุมัติแล้วแต่ "ยังไม่นับ" (mig 0360)
      /* ใบรายงวด (mig 0412 · docs: รางโชว์ x/y งวด) — นับแล้วกี่งวดจากทั้งหมด + ยอดที่นับแล้ว */
      hint: amountKind === "actual" ? (instProgress ? `${instProgressText} · ${fmtMoney(instCounted)}` : fmtMoney(order.actualAmount))
        : amountKind === "pending_approval" ? `${PENDING_APPROVAL_LABEL} ${fmtMoney(order.actualAmount)}`
          : "ยังไม่นับ",
    },
  ];
  /* ⭐ ขั้นบัญชีตรวจใบ (mig 0250) — ต่อท้ายรางก้าว **หลัง "นับ Actual"** โดยตั้งใจ
     เพราะ Actual เข้าไปแล้วตั้งแต่ AE Supervisor กด บัญชีไม่ได้กั้นยอด (มติ 2026-08-13)
     ⚠️ ใบเก่าที่อนุมัติก่อนมี mig 0250 ไม่มีธง ⇒ ขั้นนี้ไม่โผล่เลย ไม่ใช่ขึ้นว่า "รอ" */
  const financeStatus = financeStatusOf(order);
  const financeStep = financeWorkflowStep(order);
  if (financeStep) workflow.push({ label: financeStep.label, hint: financeStep.hint });
  /* หมุด: ✓ = เรียบร้อย · ตัวเลข = อยู่ขั้นนั้นรอดำเนินการ — ตรรกะอยู่ในลิบพร้อมเทสต์ */
  const workflowIndexResolved = salesOrderWorkflowIndex(order, {
    baseIndex: workflowIndex,
    stepCount: workflow.length,
  });
  /* ⭐ รางก้าวของใบย้อนหลังเป็นคนละเส้น 5 ขั้น (คีย์ใบ → AE Sup อนุมัติ → บัญชีรับรองงวดยกมา →
     TS ตั้งรอบ → เข้าบริการ · ไม่มีขั้น "นับ Actual" และไม่มีขั้นบัญชีปิดใบ) ⇒ สลับทั้งเส้น ณ จุดเดียว
     ⚠️ ของใบปกติข้างบนยังคำนวณเหมือนเดิมทุกบรรทัด — ไม่แตะ */
  const historicalRail = historical
    ? historicalWorkflowSteps(order, installments, historicalProgress.terms, historicalProgress.plans, todayIso)
    : null;
  const workflowSteps = historicalRail
    ? workflowStepsFromIndex(historicalRail.steps, historicalRail.index, order.status === "cancelled")
    : workflowStepsFromIndex(workflow, workflowIndexResolved, order.status === "cancelled");
  /* ช่วงบริการของใบย้อนหลัง = ช่วงของ **เอกสารแทนสัญญา** (ใบนี้ไม่มีสัญญาฉบับอื่น) — ไม่มีช่วง = ไม่มีแถบ */
  const historicalCoverage = historical
    ? historicalCoverageSegments(installments, {
      start: order.serviceContract?.effectiveDate || order.serviceContract?.contractDate,
      end: order.serviceContract?.expiryDate,
    })
    : null;
  // เอกสารยืนยันที่ใบนี้มีจริง (ของใบเอง ถ้าไม่มีถอยไปดูหลักฐาน Won ของใบเสนอราคา)
  const confirmationOnFile = orderConfirmationOf(order, order.quotation);
  /* 🐞 ปุ่มเปิดไฟล์ต้องเลือก proxy ตาม **บ้านที่ไฟล์อยู่จริง** ไม่ใช่ยิง confirm-file ตายตัว —
     ใบเก่ายังไม่ได้บันทึกทับ ไฟล์ยังอยู่ที่ใบเสนอราคา ⇒ confirm-file อ่าน
     `order.confirmAttachments` ที่ว่างแล้วตอบ "ไม่พบไฟล์แนบ" · แผงงวดชำระเลือกถูกอยู่แล้ว
     (SalesOrderPaymentPanel) แต่หน้านี้เขียนไว้อีกชุด — ยกมาเป็นตัวเดียว */
  // ⚠️ ใบสั่งขายย้อนหลัง (mig 0360) ไม่มีใบเสนอราคา — ห้ามถอยไป /quotations/null/file
  const confirmFileHref = (index) => (confirmationOnFile?.source === "order" || !order.quotationId
    ? `/api/sales-planning/sales-orders/${order.id}/confirm-file?i=${index}`
    : `/api/sales-planning/quotations/${order.quotationId}/file?i=${index}`);
  /* ⚠️ ใบย้อนหลังไม่มีขั้น "ยืนยันคำสั่งซื้อ" — เอกสารแทนสัญญาที่คีย์ในฟอร์มทำหน้าที่นั้นแทน
     (ปล่อยด่านเดิมไว้ = ใบร่างทุกใบติด "ยังไม่มีเอกสารยืนยัน" ที่ไม่มีที่ให้แนบบนหน้านี้) */
  const confirmationGate = !historical && ["draft", "rejected"].includes(order.status)
    ? salesOrderConfirmationGate(order, order.quotation)
    : null;
  /* ⚠️ ต้องส่ง `installments` เข้าด่านเสมอ (มติ 2026-08-30) — ด่านปิดใบตัดสินจาก
     "เก็บครบทุกงวดหรือยัง" ไม่ส่ง = ด่านปฏิเสธ ⇒ ปุ่มบนจอกับ API พูดตรงกันเสมอ */

  /* ── งานบริการรายบรรทัด (mig 0392 · แผน §2.10) — ค่าที่หัวใบ · แท็บ · ราง อ่าน ─────────────────────────────
     ⭐ ขั้น (`flow`) มาจากก้อน GET ที่ server คิด (D25: อนุมัติแล้วแต่ไม่มีอะไรให้ตั้ง = 'none' ⇒ ไม่มีแถบ/การ์ด/ชิปที่ไหนเลย)
     ⭐ "รอผู้จัดการตรวจ" ถามตัวตัดสินตัวเดียว (D28) — ค่า 'submitted' ค้างบนใบที่ย้อน/ยกเลิก/ถูก Rev. ทับไม่มีผล */
  const setupView = setupRequired ? setup.data : null;
  const setupFlow = setupView?.flow || null;
  const backfillAwaiting = serviceBackfillAwaitingReview(order);
  const showBackfillPanel = setupFlow === "backfill" || backfillAwaiting;
  /* ⭐ การ์ดราง "งานบริการ (ใบเดิม)" (D11 · ม็อก BackfillApprovedSo) — ขั้น 'backfill' หรือรอผู้จัดการตรวจเท่านั้น
     ⚠️ ปุ่มมาจากสิทธิ์ที่ server คิด (`setup.data.backfill`) · หน้าเป็นเจ้าของโมดัลทั้งสาม (ยื่น · อนุมัติ · ตีกลับ)
     ⭐ ตัวเดียว วางได้สองที่ (มติเจ้าของ 29/09 · UAT ข้อ 3): ยังไม่ยื่นตรวจ = **บนสุดของรางขวา** เหนือการ์ดยอดสุทธิ
       (รางปักหมุดสูงไม่เกินจอ ⇒ ใต้การ์ดจัดการเอกสาร ปุ่ม "ยื่นตรวจงานบริการ" ตกกรอบรางที่ปักหมุดที่ 1440) · ยื่นแล้ว/รอตรวจ = ใต้การ์ดจัดการเอกสารเหมือนเดิม
     🔴 แถวตรวจแดงหลังกดยื่นแล้วไม่ผ่าน **ด่านของ server** เท่านั้น (`backfillRailPressed` · UAT ข้อ 1) */
  const backfillRailFirst = backfillRailOnTop(setupView);
  const backfillRail = showBackfillPanel ? (
    <ServiceBackfillRailCard
      setup={setup}
      pressed={backfillRailPressed(submitIssues)}
      busy={!!busy}
      onSubmit={pressBackfillSubmit}
      onApprove={openBackfillApprove}
      onReject={openBackfillReject}
    />
  ) : null;
  /* แถบสรุปของผู้อนุมัติ — ใบรออนุมัติของสาย SERVICE หรืองานบริการย้อนหลังที่รอตรวจ */
  const showSetupStrip = setupRequired && reviewer && (order.status === "pending_approval" || backfillAwaiting);
  /* ⭐ ใบรออนุมัติที่ผู้ยื่นกด "ยื่นโดยยังไม่ตั้งงานบริการ" (mig 0404 · `setupView.deferred` ของก้อน GET — ตัวตัดสินกลาง `serviceSetupDeferred`)
     ทุกคนที่เปิดใบเห็นประกาศเหนือแท็บ (`ServiceDeferNotice`) + ป้ายบนหัวใบเมื่อยังข้ามอยู่ (`active` = อนุมัติตอนนี้ยังไม่ส่งงานให้ TS)
     ⚠️ ผูกกับสถานะของ **ตัวใบ** ด้วย — ก้อนงานบริการตามตัวใบช้ากว่าหนึ่งจังหวะ (ดึงกลับ/ตีกลับแล้วก้อนเก่ายังบอก 'pending' จนโหลดใหม่เสร็จ)
       ⇒ ไม่ให้ประกาศ "ยื่นโดยยังไม่ตั้งงานบริการ" ค้างบนใบที่กลับเป็นร่างแล้ว · หลังอนุมัติเป็นหน้าที่ของแบนเนอร์/การ์ดรางเส้นตั้งย้อนหลัง */
  const deferPending = setupRequired && order.status === "pending_approval" && setupView?.deferred?.stage === "pending"
    ? setupView.deferred
    : null;
  /* ป้ายบนหัวแท็บ: หลังกดยื่น = จำนวนข้อที่ติด (แดง) · ก่อนกด = "ครบ x/n" เป็นกลาง ขณะยังแก้ได้ (กฎ 3) */
  const tabIssueCounts = submitIssues ? issuesByTab(submitIssues.issues) : null;
  /* ท้ายแผงแดง "ยื่นโดยยังไม่ตั้งงานบริการ" (mig 0404) — เฉพาะแผงของการยื่นอนุมัติ (pipeline) ที่ **server ตอบ** (ด่าน "ยังไม่บันทึก" ของจอ
     ยังไม่ได้ถาม server ว่าข้ามได้ไหม) และคำตอบนั้นบอกว่าปุ่มนี้มีได้ (`skip.visible`: มีสิทธิ์แก้ใบ · ใบร่าง/ถูกตีกลับ · มีข้อของการตั้งงานบริการ)
     ⚠️ ก้อน `skip` **ของภาพเดียวกับแผง** (`submitIssues.skip` — คำตอบเดียวกับที่ให้ข้อ) ไม่ใช่ก้อนงานบริการสดของหน้า: แถว · ป้าย 'ข้ามได้' ·
        จำนวนบนบรรทัดท้ายแผงต้องเล่าเรื่องเดียวกัน (บันทึกงานบริการแล้วแผงคงภาพ ณ ตอนกด) · ปุ่มกดได้เสมอ — ทุกการกดโหลดก้อนสดแล้วบอกเหตุ/เปิดโมดัล
        (`pressSkipSubmit`) แผงจึงตามทันเมื่อกด */
  const submitGateSkip = submitIssues?.flow === "pipeline" && submitIssues.source === "server" && submitIssues.skip?.visible
    ? submitIssues.skip
    : null;
  const setupServiceLines = Number(setupView?.totals?.packageLines || 0) + Number(setupView?.totals?.unsetLines || 0);
  const setupTabProgress = !submitIssues && setupView?.mode === "edit" && setupServiceLines > 0
    ? `${fmtNumber(setupView.totals.completeLines || 0)}/${fmtNumber(setupView.totals.lineCount || 0)}`
    : null;
  /* ดินสอจำนวนรอบของใบที่อนุมัติแล้ว (D9: รอบยังแก้ได้หลังประทับ) — ด่านตัวเดียวกับ route `set_service_rounds` */
  const canEditServiceRounds = canEdit && !serviceRoundsEditError(order, { canEdit });
  /* ดินสอกำหนดส่งของใบที่อนุมัติแล้ว (มติ 2026-09-29) — ด่านตัวเดียวกับ route `set_delivery_due` · ใบร่างแก้ในโหมดแก้ของใบตามเดิม */
  const canAmendDeliveryDue = canEdit && !editMode && !deliveryDueAmendError(order, { canEdit });
  /* ช่องหมายเหตุรายการ (มติเจ้าของ 25/11/2026) — ขึ้นเฉพาะโหมด "แก้ไขข้อมูล" ของใบร่าง/ตีกลับ (`editable` ตัวเดียวกับช่องอื่นของใบ)
     แล้วไปกับ "บันทึกร่าง" · ยื่นแล้ว/อนุมัติแล้วไม่มีโหมดแก้ ⇒ แก้ไม่ได้ ต้องดึงกลับหรือออก Rev. (มติรอบสอง)
     นอกโหมดแก้ = ไม่ส่ง ⇒ ตารางโชว์หมายเหตุอ่านอย่างเดียวตามเดิม */
  const renderLineNote = editable
    ? (line, index) => {
      const drafted = Object.prototype.hasOwnProperty.call(lineNotes, line.id);
      return (
        <SalesOrderLineNote
          value={drafted ? lineNotes[line.id] : (line.metadata?.note || "")}
          index={index}
          fromMaster={!drafted && !!line.metadata?.noteAuto}
          disabled={busy === "save"}
          onChange={(text) => { setLineNotes((current) => ({ ...current, [line.id]: text })); setDirty(true); }}
        />
      );
    }
    : null;
  /* ⚠️ `requestAction` ไม่จับ throw — เน็ตหลุด (ApiNetworkError · PATCH ไม่ลองซ้ำ) ค้าง `busy` ไว้ ⇒ ปุ่มจัดการใบทั้งการ์ดจางค้าง
     จนกด F5 · คืน `busy` + ขึ้นแถบ error ที่นี่ แล้วส่ง throw ต่อให้ช่องบอกเหตุใต้ตัวเอง */
  const amendDeliveryDue = async (next) => {
    try {
      return Boolean(await requestAction("set_delivery_due", { deliveryDueDate: next }));
    } catch (err) {
      setBusy("");
      setError(err?.message || "บันทึกกำหนดส่งไม่สำเร็จ");
      throw err;
    }
  };
  /* ช่อง "รอบบริการที่ขาย" บนหัวใบ — ใบที่ต้องตั้งงานบริการใช้ของก้อน GET (`serviceSetupHeroFact`) · ใบอื่นเหมือนเดิมทุกตัวอักษร */
  const serviceHeroFact = setupRequired && (setupFlow !== "none" || hasServiceRounds)
    ? (setupView?.hero
      ? {
        icon: Repeat,
        label: setupView.hero.label,
        value: setupView.hero.value,
        sub: setupView.hero.sub || undefined,
        tone: setupView.hero.tone || undefined,
      }
      : { icon: Repeat, label: "รอบบริการที่ขาย", value: setup.error ? "โหลดไม่สำเร็จ" : "กำลังโหลด…", tone: "muted" })
    : null;
  /* ยอดของใบย้อนหลังไม่ขยับ (ม็อก BackfillApprovedSo) — แทนคำอธิบายสถานะ "ยอดถูกนับเป็น Actual แล้ว" ในที่เดิม */
  /* ใบที่เปิดแก้หลังอนุมัติ (mig 0396 · `setupView.reopened` ของก้อน GET) พูดว่า "การแก้งานบริการ" ไม่ใช่ "ตั้งย้อนหลัง" (ภาคผนวก A.4) */
  /* ใบที่อนุมัติโดยข้ามการตั้งงานบริการตอนยื่น (mig 0404 · `setupView.deferred`) พูดว่า "การตั้งงานบริการทีหลัง" — ใบนี้ไม่ใช่ใบเก่าที่ตั้งย้อนหลัง
     · server ไม่ส่ง `reopened` กับ `deferred` พร้อมกัน (เหตุการณ์ที่เกิดทีหลังชนะ) · ไม่มีทั้งสอง = ประโยคของใบเดิมทุกตัวอักษร */
  /* 🐞 review รอบห้า 27/10 (มติข้อ 6): ใบงานบริการที่อนุมัติแบบ "Actual รายงวด" — สามประโยคข้างล่างพูด "ยอดถูกนับเป็น Actual แล้ว" (แบบเต็ม)
     และเคยทับคำอธิบายรายงวด (นับแล้ว x/y · งวดที่ยื่นได้) จนกว่างานบริการจะอนุมัติ/ประทับ — ป้ายเดียวที่บอกเจ้าของดีลให้ยื่นงวดถัดไปหายไปด้วย
     ⇒ ใบรายงวดคงคำอธิบายรายงวด แล้วต่อท้ายเรื่องงานบริการ (ยอดที่นับไม่ขยับตามงานบริการ — unchangedActualText ของโมดัล) */
  const backfillServiceWord = setupView?.reopened ? "การแก้งานบริการ"
    : setupView?.deferred ? "การตั้งงานบริการทีหลัง" : "การตั้งงานบริการย้อนหลัง";
  const backfillActualNote = !showBackfillPanel
    ? null
    : instActual && order.status === "approved"
      ? `${status.description} — ${backfillServiceWord}ไม่เปลี่ยนยอดที่นับ`
      /* ใบ "ไม่นับ Actual" (mig 0439): สามประโยคข้างล่างพูด "ยอดถูกนับเป็น Actual แล้ว" — ไม่จริง ⇒ คงคำอธิบายของแบบนี้ (มีเหตุผล) */
      : noneActual && order.status === "approved"
        ? `${status.description} — ${backfillServiceWord}ไม่ทำให้ใบนี้นับ Actual`
      : (setupView?.reopened
        ? SERVICE_REOPENED_TEXT.actualNote(order.approvedAt)
        : setupView?.deferred
          ? SERVICE_DEFERRED_TEXT.actualNote(order.approvedAt)
          : `ยอดถูกนับเป็น Actual แล้ว (อนุมัติ ${fmtDate(order.approvedAt)}) — การตั้งงานบริการย้อนหลังไม่เปลี่ยนยอดนี้`);
  /* "ไปแก้" ของแผงแดง — สลับแท็บแล้วพาไปที่ช่อง (ข้อที่ไม่มีช่อง เช่น "ยังไม่มีงวด" = แค่สลับแท็บ) */
  /* ⚠️ สลับแท็บถามก่อนได้ (ร่างวันงวดค้างในแท็บการชำระ · #1846) ⇒ รอคำตอบ แล้วพาไปที่ช่องเฉพาะเมื่อสลับจริง
     (ไม่รอ = ตัวหาช่องหมดรอบระหว่างกล่องยืนยันเปิดอยู่ แล้วสลับเสร็จโดยไม่มีอะไรถูกโฟกัส) */
  const jumpToIssue = async (issue) => {
    if (!issue) return;
    if (issue.tab && issue.tab !== activeTab && !(await selectTab(issue.tab))) return;
    /* ข้อวันงวดหลายงวด (#1846) — แผงงวดเปิดแผงเติม (โฟกัสหัวของแผงเอง) · เปิดไม่ได้ = `dateFillDone` ถอยไปช่องของงวดแรก
       · `dateFill: 'dated'` = ทุกงวดของกลุ่มแตะได้ด้วย "จัดใหม่งวดที่มีวันแล้วด้วย" (backfill ลูกค้าเครดิต: มีกำหนดชำระ ขาดวันวางบิล)
         ⇒ ขอเปิดพร้อมสวิตช์นั้น (คำทางลัดบนแถวบอกแล้วว่าวันเดิมถูกแทน · คนเลือกตัวเลือกแล้วตรวจในตารางก่อนบันทึก) */
    if (issue.dateFill) {
      setDateFillAsk({ issue, includeDated: issue.dateFill === 'dated' });
      return;
    }
    revealServiceSetupField(serviceSetupFieldId(issue));
  };
  /* แผงงวดตอบคำขอเปิดแผงเติม — ไม่มีสิทธิ์ตั้งวัน/ติดด่าน (ร่างช่วงครอบค้าง · ล็อกทั้งใบ — แผงบอกเหตุเป็น toast แล้ว) = ไปที่ช่องแทน */
  const dateFillDone = (opened) => {
    const ask = dateFillAsk;
    setDateFillAsk(null);
    if (!opened && ask?.issue) revealServiceSetupField(serviceSetupFieldId(ask.issue));
  };
  /* บรรทัดของโมดัลออก Rev. — ตั้งค่างานบริการที่ใบ Rev. ยกไป (P2 ของ 0392) · ใบที่ยังไม่ได้ตั้งอะไร = null
     ⭐ mig 0400: Rev. ยกโหมดช่วงบริการ + ช่วงของรายการไปด้วย ⇒ ส่งโหมดของก้อน GET (ใบแยกรายรายการ: ท้ายช่วงบอกว่าเป็นช่วงรวม) */
  const serviceRevisionLine = (view) => {
    if (!view) return null;
    const zonesById = new Map((view.zones || []).map((zone) => [zone.id, zone]));
    return serviceSetupRevisionLine({
      order: {
        ...order, servicePeriodMode: view.periodMode, servicePeriodFrom: view.period?.from ?? null, servicePeriodTo: view.period?.to ?? null,
      },
      ...localSetupCtx(mergedLines(view), zonesById, { periodMode: view.periodMode }),
    });
  };
  /* หลังบันทึกงานบริการ: ก้อน GET ก่อน แล้วค่อยตัวใบ (เวอร์ชันของใบตรงกันแล้ว ⇒ ตัวตามไม่ยิงซ้ำ)
     ⭐ แผงแดงที่มีแต่ข้อ "ยังไม่บันทึก" หมดความหมายทันทีที่บันทึกสำเร็จ = ล้าง (ไม่ค้างจนกดยื่นอีกครั้ง · UAT 29/09 ข้อ 1)
       · แผงของ server คงตัวเดิม (ภาพ ณ ตอนกด — ตารางจำช่องที่แก้แล้วตามตัวตนของแผง) */
  const afterServiceSaved = async () => {
    setSubmitIssues((current) => submitIssuesAfterSave(current));
    await setup.reload();
    await refreshOrder();
  };

  const setServiceContract = async (contractId) => {
    await requestAction("set_service_contract", { contractId: contractId || null });
  };

  /* จำนวนรอบบริการรายบรรทัด (mig 0326) — ด่านอยู่ที่ serviceRoundsEditError ฝั่ง API
     ⚠️ requestAction โหลดใบใหม่ให้เองเมื่อสำเร็จ ⇒ ค่าบนการ์ดกลับมาจากบรรทัดจริงเสมอ */
  /* ⭐ คืน true/false — ดินสอบนตารางรายการ (ใบที่ประทับแล้ว) ปิดตัวแก้เมื่อสำเร็จเท่านั้น · สำเร็จแล้วก้อน GET ต้องตาม
     (แก้บรรทัดไม่ขยับเวอร์ชันของใบ ⇒ ตัวตามอัตโนมัติไม่เห็น) */
  const setServiceRounds = async (map) => {
    const ok = !!(await requestAction("set_service_rounds", { serviceRounds: map }));
    if (ok) refreshServiceSetup();
    return ok;
  };

  const financeGate = (action, options) => financeActionError(
    order, action, { id: order.meId, role, department: order.meDepartment },
    { ...options, installments },
  );

  /* ── AE Sup อนุมัติใบย้อนหลัง — **โมดัลเดียว** ทั้งผู้ตรวจปกติและ Admin Override ────────────────
     ⭐ ไฟล์ที่ AE Sup เห็นในโมดัลคือไฟล์ที่จะกลายเป็น `signedFileId` ของเอกสารแทนสัญญาจริง ๆ (D4)
        ⇒ ส่ง id ของไฟล์นั้นไปกับคำขอ ไม่ปล่อยให้ฐานหยิบ "ไฟล์แรกที่หาเจอ" เอง
     ⚠️ **ไม่ใช่โมดัลมือของใบ pipeline** (`overrideForm` ข้างล่าง) — ตัวนั้นพูดแต่ยอด Actual ซึ่งใบนี้ไม่มี
        และไม่ส่ง `expectedUpdatedAt` · ทั้งสองทางที่นี่ส่งเวอร์ชันของใบที่จอเห็นเสมอ
     ⚠️ ของเสริมโหลดไม่ขึ้น (`extrasError`) ไม่ซ่อนแถว — `historicalApprovalFacts` เขียน "โหลดไม่ขึ้น" ให้ */
  const contractFiles = order.serviceContractFiles || [];
  const signedFileCandidate = contractFiles.find((file) => file.signedFileCandidate) || null;
  const historicalApproveBlocked = signedFileCandidate
    ? null
    : "ยังไม่เห็นไฟล์เอกสารแทนสัญญาของใบนี้ — อนุมัติไม่ได้จนกว่าไฟล์จะขึ้น";
  const openHistoricalApprove = (override = false) => {
    /* ⚠️ เปิดโมดัลไหนที่โชว์ error ของหน้า (`showsError`) ก็ต้องล้างของรอบก่อนทิ้ง — ไม่งั้นข้อความค้าง
       จากคำขออื่น (แผงงวดชำระ · set_service_contract ที่ได้ 409) จะไปโผล่ในกล่องอนุมัติ
       อ่านเหมือนว่า "การอนุมัติครั้งนี้" ล้มเหลวทั้งที่ยังไม่ได้กดด้วยซ้ำ */
    setError("");
    setOverrideReason("");
    overrideReasonRef.current = "";
    const facts = historicalApprovalFacts(order, {
      installments,
      contract: order.serviceContract,
      contractFiles,
      lineZones: order.lineZones,
      liveTermWarnings: order.liveTermWarnings,
      signedFile: signedFileCandidate,
      extrasError: order.extrasError,
      duplicateCheck: order.duplicateCheck || null,
    });
    /* ใบที่อาจซ้ำ (ที่ผู้คีย์ยืนยัน + ที่พบเพิ่มตอนเปิดใบ) — ลิงก์เปิดแท็บใหม่ให้ผู้อนุมัติเทียบก่อนกด (มติ 26/09) */
    const duplicateRows = historicalDuplicateReviewView(historicalDuplicateReviewOf(order), order.duplicateCheck || null).rows;
    setConfirmState({
      ...historicalApprovalPrompt({ ...facts, override: override ? { note: historicalOverrideNote } : null }),
      /* ลิงก์ ไม่ใช่พรีวิวฝัง — ผู้อนุมัติเปิดไฟล์จริงได้จากในโมดัล ไม่ต้องปิดโมดัลไปตามเอง */
      children: (
        <div className="form-field">
          <span className="form-field-label">เปิดดูก่อนกดอนุมัติ</span>
          {signedFileCandidate ? (
            <a className="linklike" href={`/api/master/attachments/${signedFileCandidate.id}/file`} target="_blank" rel="noopener noreferrer">
              เอกสารแทนสัญญา · {signedFileCandidate.fileName || "ไฟล์ไม่มีชื่อ"}
            </a>
          ) : (
            <span className="readable-field-empty">ยังไม่มีไฟล์เอกสารแทนสัญญาให้เปิด</span>
          )}
          {(order.openingEvidence || []).map((ref) => (
            <a
              key={`${ref.installmentId}-${ref.index}`}
              className="linklike"
              href={`/api/sales-planning/sales-orders/${order.id}/payment-file?installment=${encodeURIComponent(ref.installmentId)}&i=${ref.index}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              หลักฐาน{OPENING_INSTALLMENT_LABEL} · {ref.fileName || "ไฟล์ไม่มีชื่อ"}
            </a>
          ))}
          {duplicateRows.map((row) => (
            <a key={`dup-${row.id}`} className="linklike" href={`/sa/sales-orders/${encodeURIComponent(row.id)}`} target="_blank" rel="noopener noreferrer">
              ใบที่อาจซ้ำ{row.isNew ? " (พบเพิ่ม)" : ""} · {row.orderNumber || row.id}
            </a>
          ))}
        </div>
      ),
      overrideReason: override,
      /* 🐞 แถบ error ของหน้าอยู่บนสุดของคอลัมน์ ⇒ **โมดัลบังไว้หมด** (บทเรียนเดิมของแผงงวดชำระ
         2026-08-27) · เหตุที่ RPC ตีกลับใบย้อนหลังมีหลายข้อจริง ๆ (ใบขยับไปแล้ว · ไฟล์ไม่ตรง ·
         ยอด/ช่วงครอบไม่ผ่าน) ⇒ ต้องอ่านได้ในโมดัลที่ยังเปิดค้างอยู่ ไม่ใช่หลังปิดโมดัล */
      showsError: true,
      action: () => requestAction("approve", {
        expectedUpdatedAt: order.updatedAt,
        signedFileId: signedFileCandidate?.id,
        ...(override ? { overrideReason: overrideReasonRef.current } : {}),
      }),
    });
  };

  const primaryAction = editable
    ? {
        id: "save",
        kind: "save",
        label: busy === "save" ? "กำลังบันทึก…" : "บันทึกร่าง",
        disabled: !dirty,
        disabledReason: !dirty ? "ยังไม่มีข้อมูลที่เปลี่ยนแปลง" : undefined,
        onClick: save,
      }
    /* ใบย้อนหลังร่าง/ตีกลับ — กลับเข้าฟอร์มคีย์ใบหน้าเต็ม (ฟอร์มแก้ = ฟอร์มสร้าง) แล้วกด
       "บันทึกและส่งอนุมัติ" ที่นั่น ⇒ ไม่มีปุ่ม "ยื่นอนุมัติ" แยกบนหน้านี้ */
    : canEditHistorical
      ? {
          id: "historical-edit",
          kind: "edit",
          label: "แก้ไขและส่งอนุมัติ",
          href: historicalEditPath(order.id),
        }
    : canEditDocument
      ? {
          id: "submit",
          kind: "submit",
          label: "ยื่นอนุมัติ",
          disabled: !canSubmitThis || !!confirmationGate,
          /* ⭐ เอกสารยืนยันคำสั่งซื้อเป็นด่านของ "ยื่นอนุมัติ" ไม่ใช่ของการสร้างใบ
             (มติ 2026-08-24) — เหตุผลขึ้นติดปุ่มเป็นตัวหนังสือ ไม่ใช่ tooltip
             ⭐ **บอกชื่อเจ้าของดีลไปเลย** — AC สร้างใบแทนได้แต่ยื่นเองไม่ได้ (มติ
             2026-08-05) ⇒ คนที่เจอปุ่มจางคือคนที่ต้องไปตามอีกคน ถ้าไม่บอกว่าใคร
             เขาต้องเปิดการ์ดดีลไปหาเอง · ชื่อมาจาก directory สด (ชื่อในแถวเป็นสำเนา
             ที่ค้างได้เมื่อผู้ใช้เปลี่ยนชื่อ) แล้วถอยไปชื่อที่เก็บไว้ */
          disabledReason: !canSubmitThis
            ? (dealOwnerName
              ? `ยื่นได้เฉพาะ AE เจ้าของดีล — ส่งต่อให้ ${dealOwnerName} กดยื่น`
              : "ยื่นได้เฉพาะ AE เจ้าของดีล — ส่งต่อให้เจ้าของดีลกดยื่น")
            : (confirmationGate || undefined),
          /* ⭐ งานบริการ (mig 0392): ด่านก่อนเปิดโมดัล — ติด = แผงแดง ไม่เปิดโมดัล (pressSubmit) */
          onClick: pressSubmit,
        }
    : historical && canReviewThis && order.status === "pending_approval"
      ? {
          id: "approve",
          kind: "approve",
          label: "อนุมัติใบย้อนหลัง",
          disabled: !!historicalApproveBlocked,
          disabledReason: historicalApproveBlocked || undefined,
          onClick: () => openHistoricalApprove(false),
        }
    : canReviewThis && order.status === "pending_approval"
      /* มติเจ้าของ 23/11: ปุ่มหลัก = "อนุมัติ" คำกลาง — โมดัลให้เลือก ไม่นับ / เต็ม / รายงวด แล้วปุ่มยืนยันบอกผลของแบบที่เลือก
         (เดิม "อนุมัติและนับ Actual" สัญญาว่านับ ทั้งที่เลือก "ไม่นับ" ได้ · ใบค่าสรรพสามิตก็ไม่นับ) */
      ? { id: "approve", kind: "approve", label: "อนุมัติ", onClick: () => review("approve") }
    // สถานะกลางหลังย้อนการอนุมัติ: ออก Rev. เป็นทางเดียวที่เดินต่อได้ จึงเป็นปุ่มหลัก
    : canRevise || reviseBlocked
      ? { id: "revise", kind: "revise", label: "ออก Rev.",
        disabled: reviseBlocked,
        disabledReason: reviseBlocked
          ? (dealOwnerName
            ? `ออก Rev. ได้เฉพาะ AE เจ้าของดีลหรือ AE Supervisor — ส่งต่อให้ ${dealOwnerName} กดออก Rev.`
            : "ออก Rev. ได้เฉพาะ AE เจ้าของดีลหรือ AE Supervisor — ส่งต่อให้เจ้าของดีลกดออก Rev.")
          : undefined,
        onClick: async () => {
        // เอกสาร FM-SA-04 ย้ายตามใบ Rev. ใหม่ (hook ใน API) — นับก่อนเปิดโมดัลให้บอกผลได้ครบ
        const specDocEffect = salesOrderSpecDocEffect("revise", await loadSpecDocCount());
        /* งานบริการ (mig 0392 · P2): ใบ Rev. คัดลอกชนิด/แพ็คเกจ/โซน/แพ็คต่อรอบ/รอบ/ช่วงบริการไป — บอกก่อนกด */
        const revisionServiceLine = setupRequired ? serviceRevisionLine(setup.data) : null;
        // เปิดโมดัลที่โชว์ error ของหน้า ⇒ ล้างของรอบก่อนทิ้ง
        setError("");
        setConfirmState({
          title: "ออก Rev. ใหม่",
          description: `ระบบจะสร้างร่าง Rev. ใหม่จาก ${order.orderNumber} และเก็บฉบับนี้เป็นประวัติ`,
          /* ⭐ ชี้ทางตั้งแต่ก่อนกด (มติผู้ใช้ 2026-08-18) — Rev. ของใบสั่งขาย **คัดลอก
             รายการมาทั้งดุ้น** (`revise_approved_sales_order_atomic` INSERT ... SELECT
             จากบรรทัดใบเดิม) และหน้า SO ไม่มีที่ให้แก้ `qty`/ราคาเลยสักจุด
             ⇒ คนที่กดเพราะคิดว่าจะแก้จำนวนได้ จะไปเจอใบใหม่ที่แก้อะไรไม่ได้
             ยอดต้องแก้ที่ต้นทางคือใบเสนอราคา (บรรทัด SO ผูก `quotationLineId` ไว้) */
          detail: [
            [
              "รายการและยอดจะถูกคัดลอกมาทั้งหมด — แก้จำนวน/ราคาในฉบับ Rev. ไม่ได้",
              "ถ้าต้องแก้ยอด ให้ออก Rev. ที่ใบเสนอราคาแล้วออกใบสั่งขายใหม่แทน",
              specDocEffect,
              order.revisionReason ? `เหตุผลที่บันทึกไว้ตอนย้อนการอนุมัติ: ${order.revisionReason}` : null,
            ].filter(Boolean).join(" · "),
            reviseMakesMeCreator
              ? `ใบ Rev. จะมีคุณเป็นผู้สร้าง — คุณอนุมัติใบนั้นเองไม่ได้ ต้องให้ AE Supervisor คนอื่นอนุมัติ · ถ้าจะอนุมัติเอง ให้ ${dealOwnerName || "AE เจ้าของดีล"} กดออก Rev. แทน`
              : null,
            /* ⭐ งวดชำระ **ย้ายไปใบ Rev. ทั้งชุด** (mig 0376) — บรรทัดของตัวเอง (detail เป็น pre-line) · ใบไม่มีงวด = ไม่พูด */
            ...salesOrderMoneyOutcome(order, installments, "revise"),
            revisionServiceLine,
          ].filter(Boolean).join("\n"),
          confirmLabel: "สร้างร่าง Rev. ใหม่",
          /* 🐞 ออก Rev. ไม่ผ่านต้องอ่านได้ในโมดัล — ด่านกันแท็บค้าง (`expectedUpdatedAt`) ของ
             `revise_approved_sales_order_atomic` ตีกลับเมื่อมีคนออก Rev. ไปก่อน ⇒ ถ้าเงียบ
             คนกดจะกดซ้ำแล้วได้ข้อความเดิมจนต้อง F5 เอง */
          showsError: true,
          action: () => requestAction("revise", { expectedUpdatedAt: order?.updatedAt }),
        });
      } }
      : null;
  const secondaryActions = [
    { id: "edit", kind: "edit", icon: Pencil, label: "แก้ไขข้อมูล", variant: "outline", visible: canEditDocument && !editMode, onClick: () => setEditMode(true) },
    { id: "leave-edit", kind: "cancel", label: "ยกเลิกแก้ไข", variant: "ghost", visible: editable, onClick: leaveEditMode },
    // ⚠️ เปิดโมดัลไหนก็ล้าง error ของรอบก่อน — โมดัลโชว์เหตุที่ API ตีกลับเอง (แถบของหน้าอยู่ใต้โมดัล)
    { id: "withdraw", kind: "withdraw", variant: "outline", visible: canWithdraw, onClick: () => { setError(""); setWorkflowForm({ action: "withdraw", reason: "" }); } },
    // ขั้นที่ 1 — ยอด Actual หลุดที่ปุ่มนี้ จึงต้องกรอกเหตุผล (ใช้ต่อในขั้นออก Rev.)
    { id: "revoke", kind: "revoke", variant: "outline", visible: canRevoke, disabled: !!filingState.filing, disabledReason: filingState.filing ? "ฝ่าย RA เริ่มยื่นสรรพสามิตตามใบนี้แล้ว — ให้ RA ยกเลิกการเริ่มยื่นก่อน" : undefined, onClick: () => { setError(""); setWorkflowForm({ action: "revoke", reason: "" }); } },
    /* ⚠️ ใบย้อนหลังใช้ **โมดัลเดียวกับผู้ตรวจปกติ** (historicalApprovalPrompt + บรรทัด override) —
       โมดัลมือของใบ pipeline ข้างล่างไม่บอกผลลัพธ์และไม่ส่งเวอร์ชันของใบ ⇒ ห้ามใช้กับใบนี้ */
    {
      id: "override", kind: "approve", label: "อนุมัติแบบ Admin Override", variant: "outline",
      visible: canAdminOverride,
      disabled: historical && !!historicalApproveBlocked,
      disabledReason: historical ? (historicalApproveBlocked || undefined) : undefined,
      onClick: () => (historical ? openHistoricalApprove(true) : setOverrideForm({ reason: "" })),
    },
    // label ชัดเจนว่าเป็นการกู้ SO ที่ "ยกเลิก" แล้ว — เดิมใช้ default "คืนเป็นฉบับร่าง"
    // ซึ่งความหมายชนกับ "ดึงกลับ" ที่เคยยืม kind:"restore" ตัวเดียวกัน (B8)
    // ใบสั่งขายย้อนหลังคืนเป็นร่างไม่ได้ (mig 0360 · API ปฏิเสธซ้ำ)
    /* ⛔ PR3 (mig 0378): เงินของใบยกไปใบใหม่/คืนลูกค้าแล้ว = กู้คืนไม่ได้ — ปุ่มโชว์แล้วบอกเหตุ (ตัวเดียวกับที่ API ปฏิเสธ)
       ⚠️ คำใบ้จากข้อมูลที่หน้าโหลดมา · route อ่านสดแบบโยน error อีกชั้น */
    { id: "restore", kind: "restore", label: "กู้คืนจากการยกเลิก", visible: order.status === "cancelled" && role === "admin" && !isHistoricalOrder(order),
      disabled: !!restoreBlock,
      disabledReason: restoreBlock || undefined,
      onClick: () => requestAction("restore") },
    { id: "print", kind: "print", label: "ออกเอกสาร", variant: "ghost", disabled: dirty, disabledReason: dirty ? "บันทึกข้อมูลล่าสุดก่อนออกเอกสาร" : undefined, onClick: printDocument },
    /* ── ขั้นบัญชีตรวจใบ (mig 0250) ────────────────────────────────────────
       ⚠️ **ไม่ใช่ปุ่มหลัก** — ปุ่มหลักของใบยังเป็นสายอนุมัติเอกสาร บัญชีเป็นคนละแกน
       ⚠️ ทั้งการโผล่และการกดได้ มาจากด่านตัวเดียวกับที่ API ใช้ปฏิเสธ ⇒ ขัดกันไม่ได้ */
    {
      id: "finance-approve", kind: "approve", label: "ปิดใบสั่งขาย", variant: "outline",
      /* ⭐ **โชว์เสมอกับคนที่เป็นเจ้าของขั้น** แล้วบอกเหตุตอนกด (กติกา GatedAction) —
         ถ้าเอาด่านเงินมาคุมการมองเห็นด้วย บัญชีจะเปิดใบที่ยังเก็บไม่ครบแล้วไม่เจอ
         อะไรเลย ไม่รู้ว่าต้องรออะไร · เจ้าของขั้น = ฝ่ายบัญชี + ใบผ่าน AE Sup + ยังไม่ปิด */
      visible: !financeStepOwnerError(order, { id: order.meId, role, department: order.meDepartment }),
      disabled: !!financeGate("finance_approve"),
      disabledReason: financeGate("finance_approve") || undefined,
      /* ⚠️ ขั้นบัญชีเป็นปลายทาง — อนุมัติแล้วบัญชีตีกลับเองไม่ได้ และ AE Sup ส่งตรวจใหม่
         ก็ไม่ได้ (ทั้งสองทาง API ตอบ "บัญชีอนุมัติใบนี้ไปแล้ว") ⇒ ต้องบอกว่าบัญชีย้อนเองไม่ได้
         ⭐ มติ D2 (23/09 · PR1): AE Sup **ย้อนการอนุมัติ/ออก Rev. ใบที่บัญชีปิดแล้วได้** — ใบ Rev. กลับเข้าคิวให้บัญชี
           ปิดใหม่ (ไม่สืบสถานะปิดจากใบเดิม) ⇒ คำเดิมที่สัญญาว่าใบจบถาวรเป็นเท็จ ต้องบอกทางนั้นแทน */
      onClick: () => {
        // เปิดโมดัลที่โชว์ error ของหน้า ⇒ ล้างของรอบก่อนทิ้ง
        setError("");
        setConfirmState({
          /* ข้อความโมดัลชุดเดียวกับแท็บรอปิดใบของหน้างานบัญชี (`financeClosePrompt` · รื้อ PR-4a) */
          ...financeClosePrompt(order),
          /* 🐞 เหตุที่ขั้นบัญชีตีกลับต้องอ่านได้ในโมดัล — ด่าน `finance_approve` อ่านงวดสดทุกครั้ง
             (ยังเก็บไม่ครบทุกงวด · AE Sup ยังไม่อนุมัติ · บัญชีปิดไปแล้ว) และปุ่มนี้ **โชว์เสมอกับ
             เจ้าของขั้น** ⇒ เหตุคือสิ่งเดียวที่บอกว่าต้องรออะไร · แถบของหน้าอยู่ใต้โมดัล */
          showsError: true,
          action: () => requestAction("finance_approve"),
        });
      },
    },
  ];
  /* ⛔ ด่านยกเลิกใบย้อนหลังที่งวดปกติรับเงินแล้ว/รอตรวจ — **ตัวเดียวกับที่ API ใช้ปฏิเสธ** (historicalCancelBlock)
     ⇒ ปุ่มกับ API ถามตัวเดียวกัน คนกดเห็นเหตุ (และขั้นของบัญชีครบ "ถอนคำรับรองแล้วตีกลับ" · review 25/09) ตั้งแต่ก่อนเปิดโมดัล
     ⚠️ ด่านความพร้อมของฐาน (0387 · historicalCancelSettleBlock) ถามที่ route เท่านั้น — จอไม่รู้ว่ารันมิกแล้วหรือยัง (503 ขึ้นในโมดัล)
     ⭐ มติ 24/09 (mig 0387): งวดยกมาไม่ปิดปุ่มแล้ว — เป็นโมฆะตามใบ (โมดัลบอกผลก่อนกด)
     ⚠️ ค่านี้เป็น **คำใบ้ ไม่ใช่ตัวตัดสิน** — `order.installments` มาจาก loadOrder ซึ่งกลืนการอ่านพังเป็น
        รายการว่าง (ด่านจริงที่ route อ่านงวดสดแบบโยน error) · จอที่เปิดค้างไว้ก็ยังได้ 400 ⇒ โมดัลยังต้อง
        โชว์ error ของคำขอเองอยู่ดี */
  const historicalCancelBlocked = historicalCancelBlock(order, installments);
  /* ⭐ โมดัลยกเลิกของใบย้อนหลัง (มติเจ้าของ 24/09 · mig 0387) — หัว · คำนำ · เงิน · ผลหลังยกเลิก · ป้ายหมายเหตุ · ปุ่ม
     มาจาก historicalCancelPrompt ตัวเดียว (ผู้จัดการฝ่ายขายยกเลิกได้แม้งวดยกมารับรองแล้ว — ต้องเห็นก่อนกดว่าอะไรหายไปพร้อมใบ)
     🐞 คำนำเดิมเป็นของใบปกติ ("ยอด Actual จะถูกนำออก") ซึ่งไม่จริงกับใบย้อนหลังทุกสถานะ · ใบ pipeline = null (โมดัลเดิมทุกตัวอักษร) */
  const historicalCancel = historical
    ? historicalCancelPrompt(order, { installments, reasonCode: cancelForm?.code })
    : null;
  /* ผลเรื่องเงินของการยกเลิก (PR3 · mig 0378) — StatusNotice ในโมดัลยกเลิก · ใบย้อนหลังพูดชุดของตัวเอง (งวดยกมาเป็นโมฆะ) */
  const cancelMoneyLines = historicalCancel
    ? historicalCancel.money
    : salesOrderMoneyOutcome(order, installments, "cancel");
  /* ── นับ Actual เต็ม / รายงวด / ไม่นับ (mig 0412 + 0439) — ค่าที่สองโมดัลอนุมัติวาด ──────────────────────────────────────
     โมดัลอนุมัติปกติ: ผลลัพธ์ + ป้ายปุ่มของแผ่นที่เลือกอยู่ (`confirmState.actualModes[actualMode]`) ทับคำของตอนเปิด
     โมดัล Admin Override ของใบ pipeline: แผ่นที่เลือก (`overrideForm.actualMode`) · ยังไม่แตะ = ค่าเริ่มของใบ
       · เหตุผลของ "ไม่นับ" (`overrideForm.actualReason`) ยังไม่แตะ = เหตุผลของใบก่อนหน้า (Rev.) */
  const confirmView = confirmState?.actualModes
    ? { ...confirmState, ...confirmState.actualModes[confirmState.actualMode || ACTUAL_MODE_ORDER] }
    : confirmState;
  const overridePlan = overrideForm && !historical ? approveActualPlan() : null;
  const overrideActualMode = overrideForm?.actualMode || overridePlan?.initialMode || ACTUAL_MODE_ORDER;
  const overrideActualReason = overrideForm?.actualReason ?? overridePlan?.initialReason ?? "";
  const dangerActions = [
    { id: "reject", kind: "reject", label: "ตีกลับให้แก้ไข", visible: canReviewThis && order.status === "pending_approval", onClick: () => review("reject") },
    { id: "delete", kind: "delete", icon: Trash2, label: "ลบฉบับร่างถาวร", visible: role === "admin" && canHardDeleteSalesOrder(order), onClick: remove },
    { id: "force-delete", kind: "delete", icon: ShieldAlert, label: "บังคับลบพร้อมหลักฐาน", visible: role === "admin" && !canHardDeleteSalesOrder(order), onClick: forceRemove },
    {
      id: "cancel",
      kind: "cancel",
      label: "ยกเลิก SO",
      // ปุ่มพูดเรื่องเดียวกับ API แล้ว (มติผู้ใช้ 2026-08-18) — เดิม `approved && reviewer`
      // ทำให้ใบที่ถอนอนุมัติแล้ว/ใบร่าง/ใบตีกลับ ไม่มีทางยกเลิกจากหน้าจอเลย
      /* ใบที่ถือเงิน (งวดรับรองแล้ว/รอตรวจ) ยกเลิกได้เฉพาะผู้ตรวจสอบ ทุกสถานะ — ตัวเดียวกับ route (review MONEY-2) */
      visible: canCancelSalesOrder(order, { reviewer, canEdit, installments }),
      disabled: !!filingState.filing || !!historicalCancelBlocked,
      disabledReason: filingState.filing
        ? "ฝ่าย RA เริ่มยื่นสรรพสามิตตามใบนี้แล้ว — ให้ RA ยกเลิกการเริ่มยื่นก่อน"
        : (historicalCancelBlocked || undefined),
      onClick: openCancel,
    },
  ];

  return (
    <Workspace hideHeader back={{ href: "/sa/sales-orders", label: "กลับหน้ารายการ SO" }}>
      <div className={styles.page}>
        <SalesDetailOverview
          eyebrow="SALES ORDER · COMMERCIAL APPROVAL"
          title={order.orderNumber}
          /* รหัส AR นำหน้าชื่อลูกค้า (มติผู้ใช้ 2026-08-21) — API แนบ `customer` ที่อ่านสด
             จากทะเบียนมาให้ ไม่ใช่ค่าที่ประทับไว้ในใบ */
          description={`${customerHeadline(order.customerName, order.customer?.arCode) || "ไม่ระบุลูกค้า"} · ${exciseOrder ? `ค่าสรรพสามิตของ ${exciseSourceOrderLabel(order)}` : order.deal?.title || "ไม่ระบุดีล"}`}
          /* ⭐ ป้าย "ย้อนหลัง" + "ไม่นับ Actual" บนหัวใบ (ม็อก SoStatus) — โทน info ตัวเดียวกับชิปในทะเบียน
             และคิวงานเข้าใหม่ของ TS · คนที่เปิดใบมาต้องรู้ตั้งแต่บรรทัดแรกว่ายอดนี้ไม่เข้า Actual/FC/เป้า
             · ใบ pipeline ที่อนุมัติแบบ "ไม่นับ Actual" (mig 0439) ได้ป้ายเดียวกัน — เหตุผลอยู่ที่ tooltip ของป้าย + คำอธิบายสถานะใต้หัวใบ */
          badges={<><SalesStateBadge label={status.label} color={status.color} />{historical && <StatusBadge size="sm" tone="info" label="ย้อนหลัง" />}{historical && <StatusBadge size="sm" tone="neutral" label="ไม่นับ Actual" />}{exciseOrder && <StatusBadge size="sm" tone="info" label="ค่าสรรพสามิต" />}{exciseOrder && <StatusBadge size="sm" tone="neutral" label="ไม่นับ Actual" />}{noneActual && <StatusBadge size="sm" tone="neutral" label="ไม่นับ Actual" title={noneReason ? `เหตุผล: ${noneReason}` : undefined} />}{instActual && <StatusBadge size="sm" tone="info" label="Actual รายงวด" />}{order.signatureEvidenceId && <span className="ui-badge" style={{ color: "var(--green)" }}>มีหลักฐานลายเซ็น</span>}{order.approvalMode === "admin_override" && <span className="ui-badge ui-badge-warn">Admin Override</span>}{financeStatus && <StatusBadge size="sm" tone={FINANCE_STATUS_TONES[financeStatus]} label={FINANCE_STATUS_LABELS[financeStatus]} />}{backfillAwaiting && <StatusBadge size="sm" tone="warning" label="งานบริการรอผู้จัดการตรวจ" />}{deferPending?.active && <StatusBadge size="sm" tone="warning" label={SERVICE_DEFERRED_TEXT.badge} />}</>}
          facts={[
            { icon: CalendarDays, label: "วันที่ SO", value: fmtDate(order.orderDate) },
            // กำหนดชำระขึ้นแถบหัวแทน "Actual ในระบบ" ที่พูดซ้ำกับการ์ดสรุปฝั่งขวา
            // (ที่นั่นมี "Actual ก่อน VAT" พร้อมกองของยอด — Actual/รออนุมัติ/ยังไม่นับ) — วันครบกำหนด
            // เป็นสิ่งที่คนเปิดใบอยากรู้ทันทีมากกว่า
            /* ⭐ กำหนดชำระถัดไปจาก **งวด** (กำหนดวางบิลรอบสอง · มติเจ้าของ 26/09) — ตัวเดียวกับแผงงวดและรายการ SO
               (`paymentSummary.nextDue` = installmentsNextDue ของงวดที่ไม่โมฆะ) · ไม่มีงวดค้างที่มีวัน = ขีด
               🐞 เดิมอ่าน `order.paymentDueDate` ซึ่งเป็นค่าตายตั้งแต่ย้ายกำหนดชำระไปอยู่ที่งวด (2026-08-18) — SO-26080050-0
                 หัวใบขึ้น 05/09/2026 ทั้งที่งวดบอก 25 ต.ค. · ⚠️ ช่องนั้นยังอยู่ในฐาน (ใบพิมพ์/ลายนิ้วมือการอนุมัติ/แผนผลิตอ่าน)
               ⚠️ แดงเมื่อเลยกำหนด อ่าน dueDate ช่องเดียว (วันวางบิลไม่มีทางแดง) */
            {
              icon: CalendarDays,
              label: "กำหนดชำระ",
              value: paymentSummary.nextDue ? fmtDate(paymentSummary.nextDue) : NA,
              /* ⭐ แดงเมื่อมีงวดเลยกำหนดจริง (`overdueCount` · ตัวตัดสินเดียว `installmentOverdue` · 23/11/2026)
                 🐞 เดิมแดงจากวันอย่างเดียว ⇒ ใบรออนุมัติ/ตีกลับที่งวดแรกผ่านวันไปแล้วขึ้น "เลยกำหนด" ทั้งที่ชิปบอก "ตามแผน" */
              tone: !paymentSummary.nextDue ? "muted" : paymentSummary.nextDue < todayIso && paymentSummary.overdueCount > 0 ? "late" : undefined,
              sub: paymentSummary.nextDue && paymentSummary.nextDue < todayIso && paymentSummary.overdueCount > 0 ? "เลยกำหนด" : undefined,
            },
            { icon: FileText, label: "อ้างอิง QT", value: naText(order.quotation?.quoteNumber) },
            { icon: CircleDollarSign, label: "ยอดก่อน VAT", value: fmtMoney(exciseOrder ? excisePreVatAmount(order) : order.actualAmount) },
            /* ⭐ **สัญญาบริการอยู่บนหัวใบ ไม่ใช่หลังแท็บ** — งานบริการทั้งเส้นเดินได้ก็ต่อ
               เมื่อใบนี้มีสัญญาที่มีผล ⇒ เป็นคำถามแรกของคนเปิดใบ ไม่ใช่ของที่ต้องไปตาม
               ข้อมูลมากับ GET ของใบอยู่แล้ว (`order.serviceContract`) ไม่ต้องยิงเพิ่ม
               ⚠️ ขึ้นเฉพาะใบบนเส้นบริการ — ใบสายสินค้าไม่มีสัญญาบริการให้พูดถึง */
            ...(onServiceLine ? [{ icon: FileSignature, label: "สัญญาบริการ", ...serviceContractHeadline(order.serviceContract, { linkedId: order.serviceContractId }) }] : []),
            /* "รอบที่ขาย" อ่านจากคอลัมน์รายบรรทัดซึ่งกรอกได้เฉพาะบรรทัดหมวด 02-001
               ⇒ ผูกกับเกณฑ์แคบ ไม่ใช่เส้นบริการ (ไม่งั้นได้ขีดลอย ๆ บนใบที่กรอกไม่ได้)
               ⭐ ใบที่ต้องตั้งงานบริการ (mig 0392) ใช้ช่องจากก้อน GET แทน — "n เดือน" · แต่ละครั้ง z โซน · ครั้งละ p แพ็ค หรือ "ยังไม่ตั้ง"
                 (หน่วย "เดือน" ตามมติเจ้าของ 08/10 — หน่วยเดียวกับตารางงานบริการของหน้านี้ · มาจาก `serviceSetupHeroFact`)
               ⚠️ ช่องสำรองข้างล่าง (`!setupRequired`) = ใบย้อนหลังเท่านั้น — มติเจ้าของ 08/10 รอบสอง (จอฝ่ายขายที่เหลือ): พูด "เดือน" เหมือนกัน
                 = "12 เดือน/โซน" ต่อโซน ไม่ใช่ผลรวมของทุกบรรทัด (`roundsSoldText` ข้างบน · หน่วยมาจาก lib · ค่าที่เก็บเท่าเดิม 1 เดือน = 1 รอบ) */
            ...(serviceHeroFact ? [serviceHeroFact] : !setupRequired && hasServiceRounds ? [{
              icon: Repeat,
              label: "รอบบริการที่ขาย",
              value: roundsSoldText ?? NA,
              tone: roundsSoldText ? undefined : "muted",
            }] : []),
          ]}
        >
          <p className={styles.statusDescription}>{backfillActualNote || status.description}</p>
        </SalesDetailOverview>

        {error && (
          <StatusNotice
            tone="error"
            action={errorActionUrl ? <Link href={errorActionUrl} className="btn ghost sm">ไปบัญชีของฉัน</Link> : null}
          >
            {error}
          </StatusNotice>
        )}
        {order.rejectionReason && <div className={styles.rejection}><Undo2 size={17} /><div><strong>ตีกลับโดย {order.rejectedByName || "AE Supervisor"}</strong><ReadableText text={order.rejectionReason} lines={4} /></div></div>}
        {/* ⚠️ บัญชีตีกลับ **ไม่ถอน Actual** — ใบยังอนุมัติอยู่ ป้ายจึงต้องไม่พูดถึงยอด
            แต่ต้องเห็นชัดเพราะเป็นสิ่งที่ AE Supervisor ต้องแก้ก่อนส่งตรวจใหม่ */}
        {financeStatus === "rejected" && order.financeRejectReason && (
          <div className={styles.rejection}>
            <Undo2 size={17} />
            <div>
              <strong>บัญชีตีกลับโดย {order.financeRejectedByName || "ฝ่ายบัญชี"}</strong>
              <ReadableText text={order.financeRejectReason} lines={4} />
            </div>
          </div>
        )}

        {/* ⭐ ลำดับ ลูกค้า › โครงการ › ดีล › QT (มติผู้ใช้ 2026-08-13) — ไล่จาก
            "ใครซื้อ" ไป "งานอยู่ในโครงการไหน" ไป "รอบขายไหน" ไป "ใบไหนเป็นต้นทาง"
            ⚠️ การ์ดลูกค้าไม่พูดสถานะ SO ซ้ำแล้ว — ป้ายบนหัวใบกับการ์ดจัดการเอกสาร
            พูดอยู่แล้ว ของเดิมพูดซ้ำสี่ที่ */}
        <ContextGrid>
          <ContextCard icon={Building2} href={order.customerId ? `/database/customers/${order.customerId}` : undefined} eyebrow="ลูกค้า" title={naText(customerHeadline(order.customerName, order.customer?.arCode))} subtitle="ข้อมูลลูกค้าของเอกสาร" facts={[{ label: "ผู้ติดต่อ", value: naText(order.quotation?.contactName) }]} />
          {/* ใบค่าสรรพสามิต (PR4) ไม่มีโครงการ/ดีลของตัวเอง — การ์ดเดียวชี้ SO ลูกค้าต้นทาง (ดีลต้นทางใช้ตัดสินสิทธิ์อย่างเดียว ไม่ใช่ของใบนี้) */}
          {exciseOrder ? (
            <ContextCard icon={ClipboardList} href={order.sourceSalesOrderId ? `/sa/sales-orders/${order.sourceSalesOrderId}` : undefined} eyebrow="ใบสั่งขายต้นทาง" title={naText(exciseSourceOrderLabel(order))} subtitle="ใบสั่งขายของลูกค้าที่ใบนี้เก็บค่าสรรพสามิต" facts={[{ label: "เจ้าของดีลต้นทาง", value: naText(livePersonName(directory, approvalDeal?.ownerId, approvalDeal?.ownerName)) }]} />
          ) : (
            <>
              {/* การ์ด "โครงการ" ถูกถอด (ยุบดีล/โครงการ P2d · มติเจ้าของ 13/11/2026 ④) — `sales_orders.projectId`
                  ยังคงค่าในฐาน (อยู่ในลายนิ้วมือการอนุมัติ ห้ามล้าง) แค่ไม่โชว์ */}
              {/* ชื่อเจ้าของดีลอ่านจาก id — `order.approvedByName` ด้านบนไม่แตะ เพราะเป็น
                  snapshot ของการอนุมัติ (ใครเซ็น ณ ตอนนั้น) ไม่ใช่สถานะปัจจุบัน */}
              <ContextCard icon={Handshake} href={`/sa/deals/${order.dealId}`} eyebrow="ดีล" title={naText(order.deal?.title)} subtitle={`${naText(order.deal?.team)} · ${naText(livePersonName(directory, order.deal?.ownerId, order.deal?.ownerName))}`} facts={[{ label: "สถานะ", value: naText(STAGE_LABELS[order.deal?.stage] || order.deal?.stage) }]} />
            </>
          )}
          {/* ใบสั่งขายย้อนหลัง (mig 0360) ไม่มีใบเสนอราคา — การ์ดนี้บอกเลขเอกสารเดิมที่คีย์ไว้แทน (ลิงก์ไป /quotations/null ไม่ได้) */}
          {order.quotationId ? (
            <ContextCard icon={FileText} href={`/sa/quotations/${order.quotationId}`} eyebrow={exciseOrder ? "ใบเสนอราคาค่าสรรพสามิต" : "ใบเสนอราคา Won"} title={naText(order.quotation?.quoteNumber)} subtitle={`วันที่หลักฐาน ${fmtDate(order.quotation?.wonDocDate)}`} facts={[{ label: "ไฟล์หลักฐาน", value: `${order.quotation?.wonAttachments?.length || 0} ไฟล์` }]} />
          ) : (
            <ContextCard icon={FileText} eyebrow="เลขเอกสารเดิม" title={historicalRefsOf(order).join(" · ")} subtitle={HISTORICAL_STATUS_NOTE} facts={[{ label: "ใบเสนอราคาเดิม", value: order.historicalQuoteRef }, { label: "Express", value: order.historicalExpressRef }, { label: "ใบกำกับ", value: order.historicalInvoiceRef }]} />
          )}
        </ContextGrid>

        <SalesOrderWorkTrack track={workTrack} />
        {/* ⭐ แบ่งรอบ (หมวด 13): รายรอบถึงขั้นไหน + ยอดคงเหลือ — วาดเมื่อมีรอบแล้ว */}
        <ExciseRoundsCard
          rounds={exciseQuoteState?.rounds || []}
          remaining={exciseQuoteState?.remaining || null}
          remainderClosed={exciseQuoteState?.remainderClosed || null}
        />
        <RegistrationWorkModal
          open={!!regPanel}
          items={regItems}
          initialKey={regPanel?.key}
          canEdit={canEditRegistrations}
          onChanged={() => load()}
          onClose={() => setRegPanel(null)}
        />
        {remainderMode ? (
          <ExciseRemainderDialog
            mode={remainderMode}
            orderNumber={order.orderNumber}
            remaining={exciseQuoteState?.remaining || null}
            busy={busy === "close_excise_remainder" || busy === "reopen_excise_remainder"}
            error={remainderError}
            onConfirm={confirmRemainder}
            onClose={() => setRemainderMode("")}
          />
        ) : null}
        {notBilledOpen ? (
          <ExciseNotBilledDialog
            open
            orderNumber={order.orderNumber}
            order={order}
            busy={busy === "set_excise_not_billed"}
            error={notBilledError}
            onConfirm={confirmNotBilled}
            onClose={() => setNotBilledOpen(false)}
          />
        ) : null}

        {/* 🪤 เส้นเดินงานซ่อนช่วงสรรพสามิตเมื่อระบบเชื่อมเอกสารไม่พร้อม/โหลดพัง —
            เงียบไปเฉย ๆ จะอ่านเหมือน "ใบนี้ไม่มีสินค้าสรรพสามิต" ⇒ ต้องดังตรงนี้แทน */}
        {filingState.error || (!filingState.loading && !filingState.schemaReady) ? (
          <AlertBanner tone="danger" icon={ShieldAlert}>
            {filingState.error || "ระบบเชื่อมเอกสารสรรพสามิตยังไม่พร้อมใช้งาน — ช่วงสรรพสามิตบนเส้นเดินงานจึงยังไม่ขึ้น"}
          </AlertBanner>
        ) : null}

        <DetailPageLayout
          asideLabel="สรุปและจัดการ ใบสั่งขาย"
          aside={<>
            {backfillRailFirst ? backfillRail : null}

            <DocumentSummaryCard
              title="ยอดสุทธิ ใบสั่งขาย"
              total={fmtMoney(order.totalAmount)}
              status={status.label}
              statusColor={status.color}
              rows={[
                { id: "subtotal", label: "ยอดก่อนส่วนลด", value: fmtMoney(order.subtotal) },
                discountRow,
                ...vatSummaryRows(order, fmtMoney),
                /* ⭐ ใบรออนุมัติโชว์ยอดพร้อมคำว่า "รออนุมัติ" (มติผู้ใช้ 2026-09-11 · mig 0353)
                   — เดิม "ยังไม่นับ" เฉย ๆ จนอ่านเหมือนใบไม่มีมูลค่า · ผ่านชิ้นกลาง
                   PendingApprovalAmount ให้หน้าตาเดียวกับทุกจอ · ร่าง/ตีกลับ/ยกเลิก คงเดิม */
                /* ⭐ ใบรายงวด (mig 0412): นับแล้ว / เต็มใบ + ป้าย "รายงวด" · บรรทัดรองบอกกองที่เหลือ (รออนุมัติ · รอนับรายงวด)
                   · UAT 27/10 ข้อ 5: แถวเรียงซ้อน (`stack` — ป้ายบน ค่าล่าง) ป้ายไม่ขาดสองบรรทัด ชิปอยู่ข้างตัวเลข · คู่ "ป้าย ฿ยอด"
                     ห่อไม่ให้ขาดกลางคำ ("รอ/นับรายงวด") ด้วย keepPhrases (ตัวหนังสือไม่ถูกแตะ — ค้น/คัดลอกได้คำเดิม) */
                {
                  id: "actual",
                  /* ใบค่าสรรพสามิต (PR4): ไม่มี Actual เลย — โชว์ยอดก่อน VAT ของใบพร้อมบอกว่าไม่นับ */
                  label: exciseOrder ? "ยอดก่อน VAT · ไม่นับ Actual" : "Actual ก่อน VAT",
                  /* ใบ "ไม่นับ Actual" (mig 0439) เรียงซ้อนด้วย — เหตุผล (≤ 500 ตัวอักษร) ต้องได้ความกว้างเต็มการ์ด ไม่บีบป้าย */
                  stack: (amountKind === "actual" && instActual) || (amountKind === "none" && !!noneReason),
                  value: amountKind === "actual" && instActual
                    ? (
                      <>
                        <span className={styles.actualSplit}>
                          {`${fmtMoney(instCounted)} / ${fmtMoney(order.actualAmount)}`}
                          <StatusBadge size="sm" tone="info" label="รายงวด" />
                        </span>
                        <span className={styles.pendingSummaryNote}>
                          {keepPhrases(instSummaryParts.join(" · "), instSummaryParts)}
                        </span>
                      </>
                    )
                    : amountKind === "actual" ? fmtMoney(order.actualAmount)
                    /* ใบ "ไม่นับ Actual" (mig 0439): ไม่มียอด Actual — บอกแบบ + เหตุผล (ยอดของใบอยู่ที่หัวใบ "ยอดก่อน VAT") */
                    : amountKind === "none"
                      ? (
                        <>
                          <StatusBadge size="sm" tone="neutral" label="ไม่นับ Actual" />
                          {noneReason ? <span className={styles.pendingSummaryNote}>{`เหตุผล: ${noneReason}`}</span> : null}
                        </>
                      )
                    : amountKind === "pending_approval"
                      ? (
                        <>
                          <PendingApprovalAmount amount={order.actualAmount} count={1} />
                          <span className={styles.pendingSummaryNote}>ยังไม่นับเป็น Actual</span>
                        </>
                      )
                      : exciseOrder ? fmtMoney(excisePreVatAmount(order)) : "ยังไม่นับ",
                },
                /* 🔴 บรรทัดนี้คือ **ยอดที่เก็บเงินได้** ไม่ใช่ Actual — Actual เป็นยอดเต็ม
                   ของใบเสมอ ต่อให้แบ่งจ่ายกี่งวด (ยืนยันกับผู้ใช้ 2026-08-13)
                   วางไว้ใต้ Actual โดยตั้งใจ ให้เห็นคู่กันว่าคนละตัว */
                ...(paymentSummary.count
                  ? [{
                    id: "collected",
                    label: `เก็บเงินแล้ว ${paymentSummary.confirmedCount}/${paymentSummary.count} งวด`,
                    value: fmtMoney(paymentSummary.confirmedAmount),
                  }]
                  : []),
              ]}
            />

            <DocumentControlCard
              status={status.label}
              statusColor={status.color}
              statusDescription={status.description}
              workflowSteps={workflowSteps}
              primaryAction={primaryAction}
              secondaryActions={secondaryActions}
              dangerActions={dangerActions}
              busy={!!busy}
              notices={<>
                {editable ? <SaveStatus status={saveState} /> : null}
                {canAdminOverride
                  ? <span className="ui-badge ui-badge-warn">ไม่มีผู้ตรวจสอบคนที่สอง — ใช้สิทธิ์ฉุกเฉินได้</span>
                  : reviewer && ownSalesOrder && role !== "admin" && order.status === "pending_approval"
                    ? <span className="ui-badge" style={{ color: "var(--text-3)" }}>SO ที่คุณสร้าง/ยื่นเอง ต้องให้ผู้ตรวจสอบคนอื่นอนุมัติ</span>
                    : null}
              </>}
              /* ⚠️ ใบย้อนหลัง **ไม่เก็บลายเซ็น** เลยสักขั้น (CHECK ของ 0374 ตรึง signature id เป็น NULL)
                 ⇒ ป้ายชวนตั้งลายเซ็นบนใบนี้คือการไล่คนไปทำของที่ระบบไม่ได้ขอ */
              evidence={(
                <SignatureReadyNotice
                  active={!historical && ((canReviewThis && order.status === "pending_approval") || canAdminOverride || editable)}
                  docLabel="ใบสั่งขายนี้"
                />
              )}
            />

            {/* ⭐ งานบริการย้อนหลังที่ยื่นตรวจแล้ว/รอผู้จัดการตรวจ — ใต้การ์ดจัดการเอกสาร (ยังไม่ยื่น = บนสุดของราง · `backfillRailFirst`) */}
            {backfillRailFirst ? null : backfillRail}

            {/* 🪤 การ์ด "การยื่นชำระสรรพสามิต" ถอดออกแล้ว (มติผู้ใช้ 2026-08-17) —
                ทั้งสถานะ ยอดเรียกเก็บ ปุ่มสร้าง และลิงก์เปิดใบยื่น ย้ายขึ้นไปเป็นช่วงบนเส้นเดินงาน
                ⚠️ อย่าเอากลับมา จะกลายเป็นสองที่ที่ตอบคำถามเดียวกันแล้วเพี้ยนหากัน */}
          </>}
        >
          {/* ⭐ งานบริการรายบรรทัด (mig 0392) — บนสุดของคอลัมน์หลัก เหนือแท็บ (ม็อก BackfillApprovedSo / SoSubmitBlocked)
              · แถบงานบริการย้อนหลัง: ขั้น 'backfill' ของก้อน GET เท่านั้น (D25 — ใบที่ไม่มีอะไรให้ตั้งไม่ขึ้นที่ไหนเลย)
              · แถบสรุปของผู้อนุมัติ: ใบรออนุมัติสาย SERVICE / งานบริการย้อนหลังที่รอตรวจ
              · แผงแดง: หลังกดยื่นแล้วไม่ผ่านเท่านั้น (กฎ 3) — "ไปแก้" สลับแท็บแล้วโฟกัสช่อง */}
          {setupFlow === "backfill" ? <ServiceBackfillBanner setup={setup} /> : null}
          {showSetupStrip ? <ServiceSetupStrip setup={setup} /> : null}
          {deferPending ? <ServiceDeferNotice view={setupView} /> : null}
          {submitIssues ? (
            <div ref={submitGateRef} className={styles.submitGate}>
              <SubmitGateNotice
                issues={submitIssues.issues}
                warnings={submitIssues.warnings}
                flow={submitIssues.flow}
                checkedAt={submitIssues.checkedAt}
                onJump={jumpToIssue}
                skip={submitGateSkip}
                onSkip={pressSkipSubmit}
                skipBusy={!!busy}
              />
            </div>
          ) : null}

          {/* ป้ายบนหัวแท็บ = สถานะย่อของเรื่องนั้น (มติ "ทาง ก") — ห้ามคิดเลขใหม่ที่นี่
              ทุกตัวมาจากของที่หน้านี้คำนวณไว้แล้วด้วยตัวตัดสินกลาง
              ⭐ งานบริการ (mig 0392): หลังกดยื่น = จำนวนข้อที่ติดของแท็บนั้น (แดง) · ก่อนกด = "ครบ x/n" เป็นกลาง */}
          <Tabs
            value={activeTab}
            onChange={selectTab}
            ariaLabel="ส่วนต่าง ๆ ของใบสั่งขาย"
            tabs={tabKeys.map((key) => ({
              key,
              label: key === "overview" ? (tabIssueCounts?.overview
                ? <>ภาพรวม <CountBadge count={tabIssueCounts.overview} tone="danger" label="ข้อที่ยังขาดในแท็บภาพรวม" /></>
                : setupTabProgress
                  ? <>ภาพรวม <span className={styles.tabProgress} aria-label={`งานบริการครบ ${setupTabProgress} รายการ`}>{setupTabProgress}</span></>
                  : "ภาพรวม")
                : key === "documents" ? (salesOrderDocs.data?.total ? `เอกสาร ${salesOrderDocs.data.total}` : "เอกสาร")
                : key === "contract" ? (onServiceLine && !order.serviceContract
                  /* ขั้นเข้าติดตั้ง (ม็อก A6): สัญญาทำหลังติดตั้งครบ — ป้ายบอกว่าพร้อมทำหรือยัง (ชี้ ไม่ล็อก) */
                  ? (installReadiness ? (installReadiness.ready ? "สัญญา · พร้อมทำ" : "สัญญา · หลังติดตั้ง") : "สัญญา · ยังไม่ผูก")
                  : "สัญญา")
                  : key === "payment" ? (tabIssueCounts?.payment
                    ? <>{paymentSummary.count ? `การชำระ ${paymentSummary.confirmedCount}/${paymentSummary.count}` : "การชำระ"} <CountBadge count={tabIssueCounts.payment} tone="danger" label="ข้อที่ยังขาดในแท็บการชำระ" /></>
                    : (paymentSummary.count ? `การชำระ ${paymentSummary.confirmedCount}/${paymentSummary.count}` : "การชำระ"))
                    : key === "service" ? "งานบริการ"
                      : "ประวัติ",
            }))}
          />

          {activeTab === "overview" && <>
          {/* ใบสั่งขายย้อนหลัง (mig 0360) คีย์บรรทัดจากเอกสารเดิม — ไม่มี QT ต้นทางให้เปิด */}
          {/* 🚫 การ์ด "ตัดสินจุดที่ TS ไม่พบ" (มติข้อ 23 · mig 0362) ถอดแล้ว (มติ 22/09) — บรรทัดของใบย้อนหลัง
              ผูกโซนจากทะเบียนตั้งแต่ตอนคีย์ใบ ⇒ ไม่มีชื่อจุดลอย ๆ ให้ TS "หาไม่เจอ" อีก · โซนของใบอยู่ที่
              การ์ด "โซนที่บริการ" ข้างล่างแทน */}
          {/* ⭐ ใบ pipeline สาย SERVICE (mig 0392 · PR-A): การ์ดทั้งใบเป็น `SalesOrderServiceLines` — ตารางตัวเดียวกับใบเสนอราคา
              + กล่อง "งานบริการของรายการนี้" ใต้แต่ละบรรทัด + ช่วงบริการ + แถบบันทึก · ใบอื่น (สินค้า · ย้อนหลัง) เหมือนเดิมทุกตัวอักษร
              ⚠️ id="service-setup" อยู่ทั้งสองทาง — ลิงก์ `#service-setup` จากคิวอนุมัติ/รายการพามาที่การ์ดนี้ */}
          {setupRequired && !historical ? (
            <SalesOrderServiceLines
              order={order}
              setup={setup}
              mode={setup.data?.mode}
              highlight={serviceHighlight}
              onSaved={afterServiceSaved}
              canEditRounds={canEditServiceRounds}
              onRoundsSave={setServiceRounds}
              onReopen={openServiceReopen}
              reopenBusy={!!busy}
              renderLineNote={renderLineNote}
              summaryRows={[
                { id: "subtotal", label: "ยอดก่อนส่วนลด", value: fmtMoney(order.subtotal) },
                discountRow,
                ...vatRows.beforeTotal,
              ]}
              grandTotal={fmtMoney(order.totalAmount)}
              vatIncluded={vatIncluded}
              breakdownRows={vatRows.afterTotal}
              highlightRows={[amountHighlight]}
            />
          ) : (
          <DetailCard id="service-setup" icon={Package} eyebrow="ORDER LINES" title="รายการสินค้าและบริการ" meta={order.quotationId ? `${sortedLines.length} รายการ · snapshot จาก QT Won` : `${sortedLines.length} รายการ · คีย์จากเอกสารเดิม`} actions={order.quotationId ? <Link href={`/sa/quotations/${order.quotationId}`} className="btn ghost sm"><ExternalLink size={13} /> เปิด QT ต้นทาง</Link> : undefined}>
            <QuotationReadOnlyLineItems
              lines={sortedLines}
              showServiceRounds
              renderLineNote={renderLineNote}
              /* ใบย้อนหลัง: หนึ่งบรรทัด = หนึ่งโซน ⇒ บอกไซต์ · โซนใต้คำอธิบาย (บรรทัดของโซนต่าง ๆ หน้าตาเหมือนกันทุกช่อง) */
              showInstallationPoint={historical}
              summaryRows={[
                { id: "subtotal", label: "ยอดก่อนส่วนลด", value: fmtMoney(order.subtotal) },
                discountRow,
                ...vatRows.beforeTotal,
              ]}
              grandTotal={fmtMoney(order.totalAmount)}
              vatIncluded={vatIncluded}
              breakdownRows={vatRows.afterTotal}
              highlightRows={[amountHighlight]}
            />
          </DetailCard>
          )}

          {/* ⭐ ขั้นเข้าติดตั้ง (mig 0425 · PR-2b · ม็อก A1) — ไซต์ละหนึ่งคำตอบ ติดตั้ง/Service + ขอคิวติดตั้ง
              · ขึ้นเฉพาะใบ pipeline สายบริการที่อนุมัติแล้ว และสวิตช์ SERVICE_INSTALL_STEP เปิด (ค่าจาก GET ใบ)
              · การ์ดโหลดก้อนของตัวเอง (`/install`) — ขั้นคำนวณที่ server ไม่คิดซ้ำที่จอ */}
          {order.installStepEnabled && onServiceLine && !historical && order.status === "approved" ? (
            <SalesOrderInstallCard orderId={id} onChanged={refreshOrder} onLoaded={onInstallLoaded} />
          ) : null}

          {/* ⭐ โซนที่ใบนี้ขาย (mig 0374) — ใบย้อนหลังผูกโซนตั้งแต่ตอนคีย์ ⇒ ตารางรายการข้างบน
              ไม่มีคอลัมน์ไซต์/โซนให้ดูเลย · การ์ดนี้บอกด้วยว่าฝ่าย TS ตั้งรอบไปถึงไหนแล้ว */}
          {historical ? (
            <HistoricalZonesCard
              order={order}
              lineZones={order.lineZones}
              plannedSiteIds={historicalProgress.plannedSiteIds}
              loadingPlans={serviceProgress.status === "loading"}
              extrasError={order.extrasError}
            />
          ) : null}
          {/* ⭐ ใบที่อาจซ้ำ — ผู้คีย์ยืนยันใบไหน ใคร เมื่อไร + ที่พบเพิ่มตอนเปิดใบ (มติ 26/09 ข้อ 4 · ขึ้นเฉพาะใบที่มี) */}
          {historical ? <HistoricalDuplicateReviewCard order={order} duplicateCheck={order.duplicateCheck || null} /> : null}

          {/* ⭐ "ช่วงบริการ" (ม็อก SoStatus) — เงินที่บัญชีรับรองแล้วเป็นตัวเปิดด่านของนัดบริการ
              ⇒ คำถามที่ฝ่ายขายถามจริงคือ "นัดเดือนไหนขึ้นได้แล้วบ้าง" ซึ่งตารางงวดตอบเป็นตัวเลข
              แต่ไม่ตอบเป็นเวลา · แถบเป็น SVG ล้วน (ไม่มี style={{…}} — งบ inlineStyle เต็มเพดาน) */}
          {historicalCoverage ? (
            <DetailCard
              icon={CalendarDays}
              eyebrow="SERVICE COVERAGE"
              title="ช่วงบริการ"
              meta={historicalCoverage.through
                ? `ตามสัญญา ${fmtDate(historicalCoverage.start)} – ${fmtDate(historicalCoverage.end)} · เปิดบริการถึง ${fmtDate(historicalCoverage.through)} — นัดที่ตกหลังจากนี้ติดด่านเงินจนกว่าบัญชีรับรองงวดถัดไป`
                : `ตามสัญญา ${fmtDate(historicalCoverage.start)} – ${fmtDate(historicalCoverage.end)} · ยังไม่มีงวดที่บัญชีรับรอง — นัดบริการยังติดด่านเงินทั้งช่วง`}
            >
              <CoverageTimeline
                startDate={historicalCoverage.start}
                endDate={historicalCoverage.end}
                segments={historicalCoverage.segments}
                todayIso={todayIso}
              />
            </DetailCard>
          ) : null}

          {/* ⭐ การ์ดเดียว "ข้อมูลบนเอกสาร" (มติผู้ใช้ 2026-08-13) — ของเดิมแตกเป็น
              สองการ์ดในราง 330px: "ตรวจข้อมูลเอกสาร" (ฟอร์ม) กับ "ข้อมูลลูกค้าในเอกสาร"
              (ที่อยู่) ทั้งที่ตอบคำถามเดียวกันว่า "ใบนี้เขียนว่าอะไรบ้าง"
              วัดจากหน้าจริงก่อนรื้อ: ที่อยู่อยู่ที่ระยะ 2167px และกว้างแค่ 330px
              ⚠️ ที่อยู่/ผู้ติดต่อ **อ่านอย่างเดียวเสมอ** — ตาราง sales_orders ไม่มี
              คอลัมน์ที่อยู่ด้วยซ้ำ (กฎผู้ใช้ 2026-08-05) ส่วนวันที่/เอกสารอ้างอิง/หมายเหตุ
              แก้ที่นี่ได้ตอนใบยังเป็นร่าง */}
          <DetailCard
            icon={MapPin}
            eyebrow="ON THIS DOCUMENT"
            title="ข้อมูลบนเอกสาร"
            meta={`ที่อยู่และผู้ติดต่อยึดตามใบเสนอราคา ${naText(order.quotation?.quoteNumber)}`}
          >
            <div className={styles.docGrid}>
              <div className={styles.docAddress}>

              <dl className={styles.addressList}>
                <div>
                  {/* ผ่าน branchLabel — '00000' คือ "สำนักงานใหญ่" ไม่ใช่เลขสาขาที่ต้องอ่าน
                      (ดู lib/master/thaiAddress.js · หน้าทะเบียนลูกค้าใช้ตัวเดียวกันอยู่แล้ว) */}
                  <dt>ที่อยู่ออกบิล{order.quotation?.branchCode ? ` · ${branchLabel(order.quotation.branchCode)}` : ""}</dt>
                  <dd>{naText(order.quotation?.billingAddress)}</dd>
                </div>
                <div>
                  <dt>ที่อยู่จัดส่ง</dt>
                  <dd>{order.quotation?.shippingAddress || naText(order.quotation?.billingAddress)}</dd>
                </div>
                <div>
                  <dt>ผู้ติดต่อ</dt>
                  <dd>{naText([order.quotation?.contactName, order.quotation?.contactPhone].filter(Boolean).join(" · "))}</dd>
                </div>
              </dl>
              <p className={styles.snapshotNote}>
                ตามใบเสนอราคา {naText(order.quotation?.quoteNumber)} — แก้ที่นี่ไม่ได้ ต้องแก้ที่ใบเสนอราคา (ใบที่อนุมัติแล้วต้องออก Rev.)
              </p>
              </div>
              <div className={styles.formStack}>
                {/* ⚠️ วันที่ SO ไม่ใช่ช่องกรอก — เป็นวันที่สร้างใบ แก้ไม่ได้ (มติ 2026-08-18)
                    กำหนดชำระย้ายไปอยู่ที่งวดในการ์ด "การชำระ" ทั้งหมด · ทั้งสองค่ายังโชว์
                    อยู่ที่แถบหัวใบ จึงไม่ได้หายไปจากสายตา แค่ไม่มีใครแก้ได้ */}
                <label>
                  <span>วันที่ SO</span>
                  <div className="readable-field is-compact">{fmtDate(order.orderDate)}</div>
                </label>
                {/* ⭐ กำหนดส่งสินค้า (0363) — วางติดวันที่ SO เพราะคนอ่านเทียบสองค่านี้กันเอง
                    ⚠️ **ช่องกรอกใช้ component เดียวกับหน้าสร้างใบ** (กฎ AGENTS.md) */}
                <SalesOrderDeliveryDueField
                  mode={editable ? "edit" : "read"}
                  value={form.deliveryDueDate}
                  onChange={(next) => updateField("deliveryDueDate", next)}
                  onAmend={canAmendDeliveryDue ? amendDeliveryDue : undefined}
                  amendError={error}
                  readonlyClassName={styles.readonlyFormField}
                  excise={isExciseOrder(order)}
                />
                {/* ⭐ เอกสารอ้างอิงฝั่งลูกค้า (IS-26080017 · mig 0235) — PO/สัญญา/เลขในระบบ
                    จัดซื้อของเขา · **ไม่ใช่หมายเหตุ**: ช่องนี้ค้นได้และขึ้นเป็นคอลัมน์ในตาราง
                    ส่วนหมายเหตุเป็นข้อความอิสระที่พิมพ์ลงเอกสาร · ปนกันเมื่อไรก็ค้นเจอขยะ
                    ⚠️ ช่องบรรทัดเดียว ไม่ใช่ Textarea — เพดาน 200 และมันคือ "ตัวชี้ไปเอกสาร
                    อีกใบ" ไม่ใช่ข้อความยาว (กติกาข้อความยาวใน form-design-rules §3) */}
                {editable
                  ? (
                    <label>
                      <span>เอกสารอ้างอิง</span>
                      <Input
                        value={form.referenceDoc} maxLength={200}
                        placeholder="เช่น PO-2569-00123 · สัญญาเลขที่ ABC/2569"
                        onChange={(event) => updateField("referenceDoc", event.target.value)}
                      />
                    </label>
                  )
                  : (
                    <div className={styles.readonlyFormField}>
                      <span>เอกสารอ้างอิง</span>
                      <div className="readable-field">
                        {form.referenceDoc || <span className="readable-field-empty">ไม่มีเอกสารอ้างอิง</span>}
                      </div>
                    </div>
                  )}
                {editable
                  ? <label><span>หมายเหตุ</span><Textarea rows={4} value={form.notes} onChange={(event) => updateField("notes", event.target.value)} /></label>
                  : <div className={styles.readonlyFormField}><span>หมายเหตุ</span><div className="readable-field"><ReadableText text={form.notes} lines={5} empty={<span className="readable-field-empty">ไม่มีหมายเหตุ</span>} /></div></div>}
              </div>
            </div>
          </DetailCard>

          {/* ⭐ เอกสารยืนยันคำสั่งซื้อ (mig 0285) — ย้ายมาจากขั้นปิด Won
              ⚠️ **ช่องกรอกใช้ component เดียวกับหน้าสร้างใบ** (กฎ AGENTS.md: ฟอร์มสร้าง
              กับฟอร์มแก้ต้องเป็นตัวเดียวกัน ต่างกันได้แค่โหมด) — ที่นี่คือโหมด `saved`
              เพราะไฟล์ที่บันทึกแล้วเปิดผ่าน proxy ได้ ส่วนไฟล์ใหม่ยังเป็น File[] ที่รออัป
              ⚠️ ใบเก่าที่หลักฐานอยู่ที่ใบเสนอราคา อ่านจากที่นั่น + บอกว่ามาจากไหน
              ⚠️ **ใบย้อนหลังไม่มีการ์ดนี้** (มติ 22/09) — ขั้นนี้ถามว่า "ลูกค้ายืนยันคำสั่งซื้อด้วยเอกสารอะไร"
                 ซึ่งใบย้อนหลังตอบด้วย *เอกสารแทนสัญญา* (PO/อีเมล/สัญญาเก่า/ใบเสนอราคาที่ลูกค้าเซ็น) ที่
                 คีย์ในฟอร์มและอนุมัติพร้อมใบอยู่แล้ว ⇒ ปล่อยไว้ = ขอเอกสารชุดที่สองที่ไม่มีใครมี */}
          {historical ? null : (
          <DetailCard
            icon={FileCheck2}
            eyebrow="ORDER CONFIRMATION"
            title="ยืนยันคำสั่งซื้อ"
            meta={confirmationOnFile?.source === "quotation"
              ? `หลักฐานอยู่ที่ใบเสนอราคา ${naText(order.quotation?.quoteNumber)} (ใบที่ออกก่อนย้ายขั้นนี้มาที่ใบสั่งขาย)`
              : "เอกสารที่ลูกค้ายืนยันคำสั่งซื้อ — ต้องมีก่อนยื่นอนุมัติ"}
          >
            {confirmationOnFile?.source === "quotation" && !editable ? (
              <SalesOrderConfirmationFields
                mode="read"
                value={confirmationOnFile}
                fileHref={confirmFileHref}
              />
            ) : (
              <SalesOrderConfirmationFields
                mode={editable ? "saved" : "read"}
                value={editable ? confirmation : (confirmationOnFile || confirmation)}
                onChange={(next) => { setConfirmation(next); setDirty(true); setSaveState("dirty"); }}
                files={confirmFiles}
                onFilesChange={setConfirmFiles}
                onOversize={setError}
                disabled={!!busy}
                fileHref={confirmFileHref}
              />
            )}
            {confirmationGate && !editable && (
              <p className="form-note" role="status" style={{ marginTop: 12 }}>{confirmationGate}</p>
            )}
          </DetailCard>
          )}

          {/* ⭐ เอกสารต่อเนื่อง (mig 0370) — ใบที่ออกต่อจากใบสั่งขายที่อนุมัติแล้ว
              วางถัดจากการ์ดยืนยันคำสั่งซื้อเพราะใบพวกนั้นใช้ PO/วันที่จากการ์ดนี้
              ⚠️ **หน้านี้เป็นทางเข้า ไม่ใช่บ้านของใบ** — FM-SA-04 หนึ่งใบต่อหนึ่งบรรทัด SO
                 เส้นอนุมัติอยู่ที่หน้าเอกสาร (มติเจ้าของ 21/09/2569)
              🐞 ส่ง `orderStatus` เสมอ — อนุมัติใบบนหน้านี้แล้วการ์ดต้องดึงใหม่เอง ไม่งั้นปุ่ม
                 "ออกเอกสาร" ค้างเหตุ "ยังไม่อนุมัติ" จนกด F5
              ⚠️ การ์ดคืน null เองเมื่อใบไม่มีบรรทัดหมวด 01/02 เลย (ใบที่ขายแต่ค่าออกแบบ) */}
          <SalesOrderFollowUpDocs orderId={order.id} orderStatus={order.status} />

          {/* ⭐ การ์ดสัญญาบริการ (mig 0324) — ย้ายเข้าแท็บ "สัญญา" แล้ว (PR-F) · ขึ้นเฉพาะใบบนเส้นบริการ
              ⚠️ สัญญามาก่อนเงิน ทั้งในลำดับงานจริง และในด่าน "จ่ายก่อนบริการ" ที่อ่านทั้งสองอย่างประกอบกัน
                 ⇒ แท็บ "สัญญา" อยู่ก่อนแท็บ "การชำระ" */}
          </>}

          {activeTab === "documents" && (
            <SalesOrderDocumentsPanel
              orderId={order.id}
              docs={salesOrderDocs}
              onOpenTab={selectTab}
              tabKeys={tabKeys}
              onRemoveConfirmFile={(row) => requestAction("remove_confirm_file", { index: row.index, storagePath: row.removeRef })}
            />
          )}

          {activeTab === "contract" && (
            <>
              {/* ⭐ ผลติดตั้งสำหรับทำสัญญา (ขั้นเข้าติดตั้ง PR-5c · ม็อก A6) — อ่านอย่างเดียว วางเหนือการ์ดสัญญาเดิม (ไม่แก้สองการ์ดนั้น)
                  · เงื่อนไขเดียวกับการ์ดติดตั้งบนแท็บภาพรวม */}
              {order.installStepEnabled && onServiceLine && !historical && order.status === "approved" ? (
                <InstallContractCard orderId={id} onLoaded={onInstallLoaded} />
              ) : null}
              {/* การ์ดผูกสัญญาบริการ — เฉพาะใบบนเส้นบริการ (ด่านแรกของงานบริการทั้งเส้น) */}
              {onServiceLine ? (
                <ServiceContractCard
                  order={order}
                  canEdit={canEdit}
                  busy={!!busy}
                  onLink={setServiceContract}
                  onSaveRounds={setServiceRounds}
                  /* ช่วงบริการของใบ (ก้อน GET) — ยังโหลดไม่เสร็จ/ใบที่ไม่ต้องตั้ง = undefined ⇒ การ์ดอ่านจากใบเอง */
                  period={setupView ? setupView.period : undefined}
                  canCreateBelow={showDealContracts && canCreateContract}
                  editMode={editMode}
                />
              ) : null}
              {/* ⭐ **สัญญาทุกฉบับของดีล + ทางออกสัญญา/เอกสารแทน อยู่ในแท็บนี้** (มติ 15/09 + 25/09)
                  การ์ดตัวเดียวกับหน้าดีล (โมดัลตัวเดียวกัน ไม่มีฟอร์มที่สอง) · เห็นร่าง/รอลงนาม/รอ AE Sup ด้วย
                  🐞 ของเดิมการ์ดผูกเห็นแต่ใบที่ `signed` ⇒ ร่างเอกสารแทนสัญญาที่แนบไฟล์แล้วรอ AE Sup
                     มองไม่เห็นจากใบนี้เลย
                  ⭐ ปุ่ม "ออกสัญญา" ย้ายมาจากการ์ดจัดการ (เดิม "ออกสัญญาจากใบนี้") — แท็บขึ้นทุกใบแล้ว
                     จึงไม่ต้องมีทางเข้าที่สองบนหน้าเดียวกัน · เงื่อนไขปุ่มเดิมทุกข้อ (`canCreateContract`)
                  ⚠️ ใบย้อนหลังไม่มีการ์ดนี้ — สัญญาของใบคือ "เอกสารแทนสัญญา" ที่ฟอร์มคีย์ใบสร้างและอนุมัติ
                     พร้อมใบ (การ์ดผูกข้างบนแสดงให้) · ดีลของใบย้อนหลังเป็นดีลภาชนะ ⇒ ลิสต์ทั้งดีลจะพาเอกสาร
                     แทนสัญญาของใบพี่น้องมาปน */}
              {showDealContracts ? (
                <DealContractsCard dealId={order.dealId} quotationId={order.quotationId} canEdit={canCreateContract} />
              ) : null}
            </>
          )}

          {activeTab === "service" && (
            <SalesOrderServiceTab orderId={order.id} />
          )}

          {/* ⭐ การ์ด "การชำระ" (mig 0245/0246) — หลักฐานปิดการขายอยู่หัว งวดอยู่ล่าง
              ⚠️ **ยอด Actual ไม่เกี่ยวกับการ์ดนี้** — SA ได้ยอดเต็ม 100% ตั้งแต่ใบอนุมัติ
              ต่อให้แบ่งจ่ายกี่งวด (ยืนยันกับผู้ใช้ 2026-08-13) */}
          {activeTab === "payment" && (
          <SalesOrderPaymentPanel
            order={order}
            installments={installments}
            /* ⭐ `department` ต้องมากับ user (กำหนดวางบิล · มติข้อ 4 FN แก้วันงวดได้) — ด่านวันงวด/รับรองตัดสินฝ่ายด้วย
               `canConfirmPayment` · ไม่ส่ง = ถอยไปเดาฝ่ายจาก role ⇒ บัญชีที่ role ไม่ชี้ FN ไม่เห็นเมนูทั้งที่ API ให้ผ่าน */
            user={{ id: order.meId, role, department: order.meDepartment }}
            todayIso={todayIso}
            canStart={canEdit}
            busy={busy}
            onStart={startPaymentTracking}
            onAction={runInstallmentAction}
            onReplan={runInstallmentReplan}
            onCarry={runInstallmentCarry}
            /* ปรับแผนงวดก่อนอนุมัติ (mig 0441) — ใบร่าง/ตีกลับ · สิทธิ์ = canEdit ของ server (มติ 27/11 ข้อ 2) */
            onPlanEdit={runPaymentPlanEdit}
            canEditPlan={canEdit}
            /* โหมดตั้งวันบอกว่ามีร่างค้าง — ออกจากหน้า/สลับแท็บถามก่อน (useUnsavedChanges + selectTab) */
            onDatesDirty={setDatesDirty}
            /* กลับจากแท็บทะเบียนลูกค้า (ลิงก์ "ตั้งกำหนดวางบิล" · มติ 28/09) = ดึงใบสด — `refreshOrder` ไม่แตะฟอร์มที่พิมพ์ค้าง */
            onRefreshOrder={refreshOrder}
            /* นับ Actual รายงวด (mig 0412): "นับงวด 1" (ทางกู้) · "นับที่เหลือทั้งหมด" — คำสั่งระดับใบ (PATCH ของใบ) โมดัลอยู่ในการ์ด */
            onActualOrderAction={runActualOrderAction}
            /* 🐞 แถบ error ของหน้าอยู่บนสุดของคอลัมน์ ⇒ **โมดัลบังไว้หมด** — กดบันทึก
               งวดแล้วโมดัลค้างเงียบ ไม่มีอะไรบอกว่าทำไมไม่ผ่าน (ผู้ใช้แจ้ง 2026-08-27)
               อาการเดียวกับที่ `ReasonDialog.submitError` แก้ไว้เมื่อ 2026-08-19 —
               รอบนี้ยกให้ครบทุกโมดัลของแผงนี้ ⇒ ส่งข้อความเข้าไปในโมดัลด้วย */
            error={error}
            onClearError={() => setError("")}
            /* ⭐ งานบริการ (mig 0392): ช่วงบริการ · ขั้น · ช่องแดงหลังกดยื่น · แบ่งช่วงครอบตามช่วงบริการ
               ยังโหลดไม่เสร็จ/ใบที่ไม่ต้องตั้ง = undefined ⇒ แผงคิดจากใบเองด้วยตัวตัดสินชุดเดียวกับ GET */
            servicePeriod={setupView ? setupView.period : undefined}
            setupFlow={setupView ? setupView.flow : undefined}
            highlight={serviceHighlight}
            onFillCoverage={runFillCoverage}
            onOpenTab={selectTab}
            /* "ไปแก้" ของข้อวันงวดหลายงวดในแผงแดง → โหมดตั้งวันงวด + แผง "เติมวันงวดที่ว่าง…" (#1846) */
            dateFillRequest={dateFillAsk}
            onDateFillRequestDone={dateFillDone}
          />
          )}

          {/* ข้อมูลควบคุม + ประวัติฉบับแก้ไข — ข้อมูล "เย็น" ที่ไม่ใช่คำถามแรกของใคร
              จึงอยู่ท้ายคอลัมน์ ของเดิมอยู่กลางรางขวาที่ระยะ 2537px */}
  {activeTab === "history" && <>
  <DetailCard icon={History} eyebrow="AUDIT TRAIL" title="ใครทำอะไรกับใบนี้">
                <dl className={styles.auditList}>
                  <div><dt>ผู้จัดทำ</dt><dd>{naText(order.createdByName)}</dd></div>
                  <div><dt>ผู้ยื่น</dt><dd>{naText(order.submittedByName)}</dd></div>
                  <div><dt>ผู้อนุมัติ</dt><dd>{naText(order.approvedByName)}</dd></div>
                  {order.approvalMode === "admin_override" && <div><dt>รูปแบบอนุมัติ</dt><dd><span className="ui-badge ui-badge-warn">Admin Override</span></dd></div>}
                  {order.approvalOverrideReason && <div><dt>เหตุผล Override</dt><dd><ReadableText text={order.approvalOverrideReason} lines={3} /></dd></div>}
                  {order.status === "cancelled" && <div><dt>เหตุยกเลิก</dt><dd><ReadableText text={`${cancelReasonLabel(order.cancelReasonCode)}${order.cancelReason ? ` — ${order.cancelReason}` : ""}`} lines={3} /></dd></div>}
                </dl>
              </DetailCard>
  {order.revisionHistory?.length > 1 ? (
                <DetailCard icon={FileClock} eyebrow="REVISION HISTORY" title="ประวัติฉบับแก้ไข">
                  <div className={styles.revisionList}>
                    {order.revisionHistory.map((revision) => (
                      <Link
                        key={revision.id}
                        href={`/sa/sales-orders/${revision.id}`}
                        className={styles.revisionLink}
                        aria-current={revision.id === order.id ? "page" : undefined}
                      >
                        <span>
                          <strong>{revision.orderNumber}</strong>
                          <small>{fmtDate(revision.orderDate)} · {STATUS[revision.status]?.label || revision.status}</small>
                        </span>
                        {revision.id === order.id ? <span className="ui-badge">ฉบับนี้</span> : <ExternalLink size={13} />}
                      </Link>
                    ))}
                  </div>
                </DetailCard>
              ) : null}
  </>}

          {/* ใบไม่มีเธรดของตัวเองแล้ว (มติผู้ใช้ 2026-08-04) — ความเคลื่อนไหวของใบ
              ทุกอย่างไปอยู่ในเธรดของ **ดีลแม่** ที่เดียว (และไหลต่อขึ้นหน้าโครงการ)
              เหตุผลเต็มใน lib/sales/documentUpdates.js */}
        </DetailPageLayout>
      </div>

      {overrideForm && (
        <Modal open onClose={() => setOverrideForm(null)} title="อนุมัติแบบ Admin Override" size="sm" dismissible={!busy}>
          <div className="drawer-section" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="glass-panel" style={{ padding: "10px 12px", borderColor: "var(--amber)", background: "var(--amber-soft)", display: "flex", gap: 10 }}>
              <ShieldAlert size={20} color="var(--amber)" aria-hidden="true" />
              <div style={{ color: "var(--text-2)", fontSize: "var(--fs-7)" }}>
                <strong style={{ color: "var(--text)" }}>กรณีพิเศษเมื่อยังไม่มีผู้ตรวจสอบคนที่สอง</strong>
                <p style={{ margin: "4px 0 0" }}>
                  คุณเป็นผู้สร้างหรือผู้ยื่นใบนี้ — {overrideActualMode === ACTUAL_MODE_INSTALLMENT
                    ? "การอนุมัติจะนับ Actual รายงวดตามรายการข้างล่าง"
                    : exciseOrder ? EXCISE_ORDER_MODAL_COPY.approve
                    : overrideActualMode === ACTUAL_MODE_NONE
                      ? `การอนุมัติจะไม่นับยอด ${fmtMoney(order.actualAmount)} ของใบนี้เข้า Actual — ถาวร ตามรายการข้างล่าง`
                    : <>การอนุมัติจะย้ายยอด {fmtMoney(order.actualAmount)} จาก “{PENDING_APPROVAL_LABEL}” เข้า Actual ของเดือน {formatMonthLabel(currentMonth())} ทันที</>}
                  {" "}และบันทึกไว้กับหลักฐานลายเซ็นถาวรว่าเป็นการอนุมัติแบบ Admin Override
                </p>
              </div>
            </div>
            {/* ⭐ นับ Actual เต็ม / รายงวด / ไม่นับ (mig 0412 + 0439) — ตัวเลือกเดียวกับโมดัลอนุมัติปกติ · รายงวด = บอกผลครบชุด (งวดที่นับทันที · ที่เหลือ · ลำดับยื่น)
                · ไม่นับ = ช่องเหตุผลใต้แผ่น + บอกผลชุดเดียวกับโมดัลปกติ · ใบค่าสรรพสามิต = สามแผ่นแบบล็อก (มติ 23/11 · ไม่มีตัวเลือก) */}
            {overridePlan?.choice ? (
              <ActualModeChoice
                value={overrideActualMode}
                onChange={(mode) => setOverrideForm((current) => (current ? { ...current, actualMode: mode } : current))}
                eligibility={{ ...overridePlan.eligibility, countRestDone: overridePlan.countRestDone }}
                noneEligibility={overridePlan.noneEligibility}
                reason={overrideActualReason}
                onReasonChange={(actualReason) => setOverrideForm((current) => (current ? { ...current, actualReason } : current))}
                disabled={!!busy}
              />
            ) : exciseOrder ? (
              <ActualModeChoice value={ACTUAL_MODE_NONE} lockedReason={EXCISE_ACTUAL_LOCK_REASON} disabled={!!busy} />
            ) : null}
            {overridePlan && overrideActualMode === ACTUAL_MODE_INSTALLMENT ? (
              <StatusNotice tone="info" title="นับ Actual รายงวด">
                <span className="pre-line">{approveActualLines(ACTUAL_MODE_INSTALLMENT, overridePlan).map((line) => `· ${line}`).join("\n")}</span>
              </StatusNotice>
            ) : null}
            {overridePlan && overrideActualMode === ACTUAL_MODE_NONE ? (
              <StatusNotice tone="info" title="ไม่นับ Actual">
                <span className="pre-line">{approveActualLines(ACTUAL_MODE_NONE, overridePlan).map((line) => `· ${line}`).join("\n")}</span>
              </StatusNotice>
            ) : null}
            {/* ⭐ งานบริการ (mig 0392 · D10): อนุมัติ = เปิดงานให้ TS ในทรานแซกชันเดียวกัน — บอกผลเหมือนโมดัลอนุมัติปกติ (กฎ 4) */}
            {setupRequired && setupView?.approvalEffects?.length ? (
              <StatusNotice tone="info" title="งานบริการของใบนี้">
                <span className="pre-line">{setupView.approvalEffects.map((line) => `· ${line}`).join("\n")}</span>
              </StatusNotice>
            ) : null}
            {/* เหตุที่ API ตีกลับ (ลายเซ็น · งานบริการยังขาด) ต้องอ่านได้ในโมดัล — แถบของหน้าอยู่ใต้โมดัล */}
            {error ? <StatusNotice tone="error">{error}</StatusNotice> : null}
            <div className="action-bar" style={{ marginTop: 0 }}>
              <button type="button" className="btn ghost" onClick={() => setOverrideForm(null)} disabled={!!busy}>ยกเลิก</button>
              <button type="button" className="btn btn-warning" onClick={approveWithAdminOverride} disabled={!!busy}><ShieldAlert size={15} /> {busy === "approve" ? "กำลังอนุมัติ…" : overrideActualMode === ACTUAL_MODE_INSTALLMENT
                ? approveInstallmentConfirmLabel(overridePlan, { override: true })
                : overrideActualMode === ACTUAL_MODE_NONE ? "ยืนยัน Override (ไม่นับ Actual)"
                : exciseOrder ? "ยืนยัน Override"
                : "ยืนยัน Override และนับ Actual"}</button>
            </div>
          </div>
        </Modal>
      )}

      {/* โมดัลใส่เหตุผลใช้ร่วมสองคำสั่ง — ย้อนการอนุมัติ · ดึงกลับ
          (เดิมมี "บัญชีตีกลับใบ" ด้วย · ถอดออกตามมติ 2026-08-30 — ตีกลับเหลือรายงวด) */}
      <ReasonDialog
        open={!!workflowForm}
        title={{
          revoke: "ย้อนการอนุมัติ ใบสั่งขาย",
        }[workflowForm?.action] || "ดึงกลับ ใบสั่งขาย"}
        description={{
          /* ใบ "ไม่นับ Actual" (mig 0439) ไม่มียอดให้หลุด — บอกตามจริง */
          revoke: noneActual
            ? `SO ${order.orderNumber} ไม่นับ Actual อยู่แล้ว — ย้อนอนุมัติแล้วแก้ฉบับเดิมไม่ได้ ขั้นถัดไปคือกด "ออก Rev."`
            : `SO ${order.orderNumber} จะหลุดจากยอด Actual ทันที และแก้ฉบับเดิมไม่ได้ — ขั้นถัดไปคือกด "ออก Rev."`,
        }[workflowForm?.action] || `SO ${order.orderNumber} จะกลับเป็นฉบับร่างและแก้ไขได้`}
        /* ดึงกลับ = ใบออกจากกอง "รออนุมัติ" (มติผู้ใช้ 2026-09-11 · mig 0353) — บอกยอดที่หายไป
           จากภาพรวม/ดีล/โครงการ ให้คนกดรู้ก่อน ไม่ต้องไปงงทีหลังว่ายอดหายไปไหน */
        detail={{
          /* ⭐ เรื่องเงินของการย้อน (PR1 · mig 0376): เงินที่รับแล้วยังนับว่ารับแล้ว + ย้ายไปใบ Rev. ทั้งชุดตอนออก Rev. ·
             สลิปรอตรวจยังอยู่ในคิว · ใบที่บัญชีปิดแล้ว (มติ D2) · ใบบริการ (ด่านนัดช่าง/ผูกโซนใหม่) — บรรทัดละข้อ (pre-line) */
          /* ใบรายงวด (mig 0412 · มติข้อ 7): งวดที่นับแล้วหลุดหมด — ยอดที่หลุดคือยอดที่นับแล้ว ไม่ใช่ยอดเต็ม
             · Rev. อนุมัติแล้วงวดที่เคยนับกลับมาในเดือนที่ Rev. อนุมัติ */
          /* ใบ "ไม่นับ Actual" (mig 0439): ไม่เคยเข้า Actual ⇒ ไม่มียอดหลุด · อยากนับ = Rev. อนุมัติใหม่แบบเต็ม/รายงวด (มติข้อ 1) */
          revoke: [
            instActual
              ? `ยอด Actual ที่นับแล้ว ${fmtMoney(instCounted)} (${instProgressText}) จะถูกนำออกจนกว่า Rev. ใหม่จะอนุมัติ — งวดที่เคยนับกลับมาในเดือนที่ Rev. อนุมัติ · เหตุผลนี้จะใช้ต่อในขั้นออก Rev. ไม่ต้องกรอกซ้ำ`
              : noneActual
                ? "ใบนี้ไม่นับ Actual — ย้อนอนุมัติแล้วไม่มียอดหลุดจาก Actual · อยากนับ: ออก Rev. แล้วอนุมัติแบบ “นับ Actual เต็ม” หรือ “รายงวด” · เหตุผลนี้จะใช้ต่อในขั้นออก Rev. ไม่ต้องกรอกซ้ำ"
              : `ยอด Actual ${fmtMoney(order.actualAmount)} จะถูกนำออกจนกว่า Rev. ใหม่จะอนุมัติ · เหตุผลนี้จะใช้ต่อในขั้นออก Rev. ไม่ต้องกรอกซ้ำ`,
            ...salesOrderMoneyOutcome(order, installments, "revoke", { serviceRounds: hasServiceRounds }),
          ].join("\n"),
        }[workflowForm?.action]
          /* ใบย้อนหลังไม่มียอดในกอง "รออนุมัติ" และไม่มีลายเซ็นให้ยื่นใหม่ — พูดเรื่องนั้นคือพูดของที่ไม่มี */
          || (historical ? historicalWithdrawDetail(order)
            : exciseOrder ? EXCISE_ORDER_MODAL_COPY.withdraw
            : `ยอด ${fmtMoney(order.actualAmount)} จะออกจาก "${PENDING_APPROVAL_LABEL}" จนกว่าจะยื่นใหม่ · หลักฐานการยื่นเดิมยังคงอยู่ในประวัติ หลังแก้ไขต้องยื่นและลงนามใหม่`)}
        label="เหตุผล"
        value={workflowForm?.reason || ""}
        onChange={(reason) => setWorkflowForm((current) => ({ ...current, reason }))}
        onClose={() => setWorkflowForm(null)}
        onConfirm={submitWorkflowAction}
        confirmLabel={{
          revoke: "ยืนยันย้อนการอนุมัติ",
        }[workflowForm?.action] || "ยืนยันดึงกลับ"}
        placeholder="ระบุเหตุผลอย่างน้อย 10 ตัวอักษร"
        minLength={10}
        maxLength={500}
        tone={workflowForm?.action === "withdraw" ? "warning" : "danger"}
        busy={busy === workflowForm?.action}
        /* 🐞 เหตุที่ API ตีกลับต้องอ่านได้ในโมดัลที่ยังเปิดอยู่ (แถบ error ของหน้าอยู่ใต้โมดัล) —
           ของใบย้อนหลังมีจริงหลายข้อ: ใบขยับไปแล้ว · ดึงกลับได้เฉพาะผู้ยื่น · ย้อนการอนุมัติไม่ได้ */
        submitError={error}
      />

      <ReasonDialog
        open={!!rejectForm}
        title="ตีกลับให้ผู้จัดทำแก้ไข"
        /* ตีกลับ = ยอดออกจากกอง "รออนุมัติ" (มติผู้ใช้ 2026-09-11 · mig 0353) — เดิมไม่มีบรรทัดผลลัพธ์เลย
           ⚠️ ใบย้อนหลังไม่เคยเข้ากองไหน ⇒ บอกสิ่งที่เกิดจริง: ใบกลับไปที่ฟอร์มคีย์ใบ เอกสารแทนสัญญายังเป็นร่าง */
        detail={historical
          ? historicalRejectDetail(order)
          : exciseOrder ? EXCISE_ORDER_MODAL_COPY.reject
          : `ยอด ${fmtMoney(order.actualAmount)} จะออกจาก "${PENDING_APPROVAL_LABEL}" — ใบกลับไปให้ผู้จัดทำแก้ไขแล้วยื่นใหม่ ยังไม่นับเป็น Actual`}
        label="เหตุผลที่ตีกลับ"
        value={rejectForm?.reason || ""}
        onChange={(reason) => setRejectForm({ reason })}
        onClose={() => setRejectForm(null)}
        onConfirm={submitReject}
        confirmLabel="ยืนยันตีกลับ"
        placeholder="ระบุสิ่งที่ต้องแก้ไข"
        maxLength={500}
        busy={busy === "reject"}
        /* 🐞 เช่นเดียวกับโมดัลข้างบน — RPC ตีกลับใบย้อนหลังตอบได้หลายข้อ (ใบขยับไปแล้ว · ไม่ใช่ผู้ตรวจ) */
        submitError={error}
      />

      {/* ⭐ ตีกลับงานบริการย้อนหลัง (ผู้จัดการฝ่ายขาย · ภาคผนวก A.5) — ใบยังอนุมัติแล้ว · Actual เท่าเดิม · งานบริการกลับเป็นแก้ได้
          ⚠️ เหตุผล 10–500 ตัวอักษร (route/RPC ตรวจซ้ำหลังตัดช่องว่าง) · เหตุที่ API ตีกลับขึ้นในโมดัล (submitError) */}
      <ReasonDialog
        open={!!serviceRejectForm}
        title="ตีกลับให้แก้ไข"
        description={`${order.orderNumber} · ส่งกลับให้ ${setupView?.state?.submittedByName || "ผู้ยื่น"}`}
        detail={[
          "งานบริการกลับเป็นแก้ไขได้ — ฝ่ายขายแก้แล้วยื่นตรวจใหม่",
          "ยังไม่เปิดงานให้ TS · ใบยังอนุมัติแล้ว · Actual เท่าเดิม",
        ].join("\n")}
        label="เหตุผลที่ตีกลับ"
        helpText="ฝ่ายขายเห็นเหตุผลนี้บนแถบของใบตอนเปิดแก้"
        value={serviceRejectForm?.reason || ""}
        onChange={(reason) => setServiceRejectForm({ reason })}
        onClose={() => setServiceRejectForm(null)}
        onConfirm={submitBackfillReject}
        confirmLabel="ยืนยันตีกลับ"
        placeholder="ระบุสิ่งที่ต้องแก้ อย่างน้อย 10 ตัวอักษร"
        minLength={10}
        maxLength={500}
        busy={busy === "service-reject"}
        submitError={error}
      />

      {/* ⭐ เปิดแก้งานบริการหลังอนุมัติ (mig 0396 · ภาคผนวก A.3 · ม็อก ReopenDialog) — หัว/คำถาม/ผลมาจาก `view.reopen.prompt`
          ผ่าน approvalPrompt() (ผลบังคับ) · เหตุผล 10–500 ตัวอักษร (route/RPC ตรวจซ้ำหลังตัดช่องว่าง) · เหตุที่ API ตีกลับขึ้นในโมดัล */}
      <ReasonDialog
        open={!!serviceReopenForm}
        title={serviceReopenForm?.prompt?.title}
        description={serviceReopenForm?.prompt?.description}
        detail={serviceReopenForm?.prompt?.detail}
        label={SERVICE_REOPEN_TEXT.reasonLabel}
        helpText={SERVICE_REOPEN_TEXT.reasonHelp}
        showCount
        placeholder={SERVICE_REOPEN_TEXT.reasonPlaceholder}
        value={serviceReopenForm?.reason || ""}
        onChange={(reason) => setServiceReopenForm((current) => (current ? { ...current, reason } : current))}
        onClose={() => setServiceReopenForm(null)}
        onConfirm={submitServiceReopen}
        confirmLabel={serviceReopenForm?.prompt?.confirmLabel}
        tone="warning"
        minLength={SERVICE_REOPEN_TEXT.reasonMin}
        maxLength={SERVICE_REOPEN_TEXT.reasonMax}
        busy={busy === "service-reopen"}
        submitError={error}
      />

      {cancelForm && (
        <Modal open onClose={closeCancel} title={historicalCancel?.title || "ยกเลิก ใบสั่งขาย"} size="sm" dismissible={!busy}>
          <div className="p-2" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* ใบรออนุมัติที่ผู้ตรวจยกเลิก = ยอดออกจากกอง "รออนุมัติ" ไม่ใช่จาก Actual (มติ 2026-09-11)
                · ใบย้อนหลังไม่เคยนับกองไหน — คำนำของตัวเองทุกสถานะ (มติ 24/09) */}
            <p style={{ color: "var(--text-2)", margin: 0 }}>
              {historicalCancel
                ? historicalCancel.lead
                : exciseOrder ? EXCISE_ORDER_MODAL_COPY.cancel
                : amountKind === "pending_approval"
                  ? `ยอด ${fmtMoney(order.actualAmount)} จะออกจาก "${PENDING_APPROVAL_LABEL}" ทันที — เลือกเหตุผลที่ยกเลิก`
                  /* ใบ "ไม่นับ Actual" (mig 0439) ไม่มียอดให้นำออก */
                  : noneActual
                    ? "ใบนี้ไม่นับ Actual — ยกเลิกแล้วไม่มียอดหลุดจาก Actual · เลือกเหตุผลที่ยกเลิก"
                  : "หากอนุมัติแล้ว ยอด Actual จะถูกนำออกทันที — เลือกเหตุผลที่ยกเลิก"}
            </p>
            {/* เอกสาร FM-SA-04 ของใบนี้ถูก void ตามไปด้วย (ย้อนกลับไม่ได้) — ต้องบอกก่อนกด ไม่ใช่รู้ทีหลัง */}
            {cancelSpecDocEffect ? <StatusNotice tone="warning">{cancelSpecDocEffect}</StatusNotice> : null}
            {/* ⭐ ใบย้อนหลัง: ฐานยกเลิก **เอกสารแทนสัญญา** ตามใบในทรานแซกชันเดียวกัน (trigger ของ 0374)
                ⇒ คนกดต้องรู้ก่อนว่าสัญญาหายไปด้วย และเลข CT ของฉบับที่ลงนามแล้วไม่คืน */}
            {cancelContractEffect ? <StatusNotice tone="warning">{cancelContractEffect}</StatusNotice> : null}
            {/* ⭐ เรื่องเงินของการยกเลิก (PR3 · mig 0378 · มติ D4) — ใบที่มีเงินรับแล้วยกเลิกได้ เงินอยู่กับใบนี้เป็น
                "เงินค้างจากใบที่ยกเลิก" (ยกเข้าใบใหม่/คืนเงิน) · สลิปรอตรวจ · งวดที่หลุดจากค้างรับ · ใบกำกับที่ต้องลดหนี้ถ้าคืน */}
            {cancelMoneyLines.length ? (
              <StatusNotice tone="warning" title="เงินของใบนี้">
                <span className="pre-line">{cancelMoneyLines.join("\n")}</span>
              </StatusNotice>
            ) : null}
            {/* ⭐ ใบย้อนหลังที่อนุมัติแล้ว (มติ 24/09): รอบขายของโซนหยุด — ด่านนัดช่างรอใบใหม่อนุมัติและบัญชีรับรองงวดยกมา · ทางคีย์ใหม่ */}
            {historicalCancel?.notices?.length ? (
              <StatusNotice tone="warning" title="หลังยกเลิก">
                <span className="pre-line">{historicalCancel.notices.join("\n")}</span>
              </StatusNotice>
            ) : null}
            <label style={{ display: "block", fontSize: "var(--fs-7)" }}>
              <span style={{ color: "var(--text-2)" }}>เหตุผล</span>
              <Select value={cancelForm.code} onChange={(e) => setCancelForm((f) => ({ ...f, code: e.target.value }))}>
                <option value="">— เลือกเหตุผล —</option>
                {SALES_ORDER_CANCEL_REASONS.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
              </Select>
            </label>
            <label style={{ display: "block", fontSize: "var(--fs-7)" }}>
              {/* ใบย้อนหลังที่งวดยกมารับรองแล้ว: บังคับ ≥ 10 ตัวอักษร (historicalCancelNoteError — ตัวเดียวกับ route) */}
              <span style={{ color: "var(--text-2)" }}>{historicalCancel ? historicalCancel.noteLabel : `หมายเหตุ ${cancelForm.code === "other" ? "(บังคับ)" : "(ไม่บังคับ)"}`}</span>
              <Textarea rows={2} value={cancelForm.note} onChange={(e) => setCancelForm((f) => ({ ...f, note: e.target.value }))} placeholder="รายละเอียดเพิ่มเติม" />
            </label>
            {showReversal && (
              <div className="glass-panel" style={{ padding: "10px 12px", borderColor: "var(--amber)", display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={{ fontSize: "var(--fs-7)", color: "var(--text)" }}>เหตุนี้เป็นฝั่งลูกค้า — ต้องการ <strong>ย้อน Won</strong> (ถอยดีลออกจาก Won + ถอนยอด Actual) ด้วยไหม?</span>
                <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: "var(--fs-7)" }}>
                  <input type="radio" name="rev" checked={cancelForm.reverseTo === ""} onChange={() => setCancelForm((f) => ({ ...f, reverseTo: "" }))} /> ไม่ย้อน (ยกเลิกเฉพาะ SO — ดีลคง Won)
                </label>
                <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: "var(--fs-7)" }}>
                  <input type="radio" name="rev" checked={cancelForm.reverseTo === "reopen"} onChange={() => setCancelForm((f) => ({ ...f, reverseTo: "reopen" }))} /> ย้อน → เปิดดีลใหม่ (กลับสถานะก่อน Won)
                </label>
                <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: "var(--fs-7)" }}>
                  <input type="radio" name="rev" checked={cancelForm.reverseTo === "lost"} onChange={() => setCancelForm((f) => ({ ...f, reverseTo: "lost" }))} /> ย้อน → ปิดดีลเป็น Lost (ลูกค้าเลิกถาวร)
                </label>
                {cancelForm.reverseTo === "lost" && (
                  <Textarea rows={2} value={cancelForm.lostReason} onChange={(e) => setCancelForm((f) => ({ ...f, lostReason: e.target.value }))} placeholder="เหตุผลที่ดีลไม่สำเร็จ (บังคับ)" />
                )}
              </div>
            )}
            {/* 🐞 เหตุที่ API ตีกลับต้องอ่านได้ **ในโมดัลที่ยังเปิดอยู่** — แถบ error ของหน้าอยู่ใต้โมดัล
                (ใบย้อนหลัง: งวดปกติที่รับเงินแล้ว/รอตรวจ · หมายเหตุของงวดยกมาที่รับรองแล้ว · trigger 0387 ตอนแข่งกับบัญชี —
                ใบ pipeline ไม่ติดเรื่องเงินแล้วตั้งแต่ PR3 · ใบยื่นสรรพสามิต · สิทธิ์ผู้ตรวจ)
                ของเดิมกดแล้วโมดัลค้างเงียบ ปุ่มกลับมากดได้ โดยไม่มีอะไรบอกว่าทำไมไม่ผ่าน */}
            {error ? <StatusNotice tone="error">{error}</StatusNotice> : null}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn ghost" onClick={closeCancel} disabled={!!busy}>ยกเลิก</button>
              <button type="button" className="btn btn-danger" onClick={doCancel} disabled={!!busy || !cancelForm.code}><XCircle size={15} /> {historicalCancel?.confirmLabel || "ยืนยันยกเลิก SO"}</button>
            </div>
          </div>
        </Modal>
      )}

      {/* ⭐ `children` = ของที่ต้อง **เปิดดู/กรอก** ในโมดัลยืนยัน (ConfirmDialog รองรับอยู่แล้ว) —
          โมดัลอนุมัติใบย้อนหลังใส่ลิงก์ไฟล์เอกสารแทนสัญญา + หลักฐานงวดยกมาเข้ามาทางนี้
          ⚠️ ช่องเหตุผล Admin Override **ไม่บังคับ** จึงอยู่ในกล่องยืนยันได้ (กติกา ConfirmDialog)
             ถ้าวันไหนเจ้าของสั่งให้บังคับ ต้องย้ายไปเป็น ReasonDialog ไม่ใช่เติมด่านที่นี่ */}
      {/* ⭐ โมดัลอนุมัติใบ pipeline (mig 0412): หัว/ผลลัพธ์/ปุ่มมาจาก `confirmView` = ชุดของแผ่น "ไม่นับ / นับ Actual เต็ม / รายงวด" ที่เลือกอยู่
          · กล่องกว้างขึ้น ("md") ให้สามแผ่นวางข้างกัน — รวมโมดัลอนุมัติใบค่าสรรพสามิต (สามแผ่นแบบล็อก · มติ 23/11) · โมดัลอื่นขนาดเดิม */}
      <ConfirmDialog
        open={!!confirmState}
        title={confirmView?.title}
        description={confirmView?.description}
        detail={confirmView?.detail}
        confirmLabel={confirmView?.confirmLabel}
        tone={confirmState?.tone}
        size={confirmState?.actualModes || confirmState?.actualLocked ? "md" : undefined}
        busy={confirmBusy}
        error={confirmState?.showsError ? error : undefined}
        onConfirm={runConfirmed}
        onClose={() => { if (!confirmBusy) setConfirmState(null); }}
        /* แผ่น "ไม่นับ / นับ Actual เต็ม / รายงวด" (+ ช่องเหตุผลของ "ไม่นับ") อยู่ **เหนือ** รายการผลลัพธ์ (`lead` · UAT 27/10 ข้อ 9) — เดิมอยู่ใต้รายการ (children)
           เลือก "รายงวด" แล้วรายการยาวขึ้น แผ่นเลื่อนหนีเคอร์เซอร์ ~53px · ตอนนี้ของที่เปลี่ยนอยู่ใต้แผ่นเสมอ */
        lead={confirmState?.actualModes ? (
          <ActualModeChoice
            value={confirmState.actualMode}
            onChange={chooseApproveActualMode}
            eligibility={confirmState.actualEligibility}
            noneEligibility={confirmState.actualNoneEligibility}
            reason={approveActualReason}
            onReasonChange={chooseApproveActualReason}
            disabled={confirmBusy}
          />
        ) : confirmState?.actualLocked ? (
          <ActualModeChoice
            value={ACTUAL_MODE_NONE}
            lockedReason={EXCISE_ACTUAL_LOCK_REASON}
            disabled={confirmBusy}
          />
        ) : confirmState?.exciseDelivery ? (
          <ExciseSubmitDeliveryDate
            order={order}
            source={order.sourceDelivery}
            value={submitDeliveryDate}
            onChange={chooseSubmitDeliveryDate}
            disabled={confirmBusy}
          />
        ) : null}
      >
        {confirmState?.children || confirmState?.overrideReason ? (
          <>
            {confirmState?.children}
            {confirmState?.overrideReason ? (
              <label className="form-field">
                {/* งานบริการย้อนหลังที่ Admin ยื่นเอง = บังคับ 10–500 ตัวอักษร (D12 · route/RPC ตรวจซ้ำ) · ใบย้อนหลัง = ไม่บังคับ */}
                <span className="form-field-label">
                  {confirmState?.overrideRequired ? "เหตุผลของ Admin Override (บังคับ 10–500 ตัวอักษร)" : "เหตุผลของ Admin Override (ไม่บังคับ)"}
                </span>
                <Textarea
                  rows={2}
                  maxLength={500}
                  value={overrideReason}
                  placeholder={confirmState?.overridePlaceholder || "บันทึกไว้กับใบว่าทำไมต้องอนุมัติใบของตัวเอง"}
                  onChange={(event) => { overrideReasonRef.current = event.target.value; setOverrideReason(event.target.value); }}
                />
              </label>
            ) : null}
          </>
        ) : null}
      </ConfirmDialog>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </Workspace>
  );
}
