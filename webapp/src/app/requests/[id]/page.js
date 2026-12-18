"use client";
// รายละเอียดคำร้อง (mig 0158 → 0219)
//
// ผู้ขอ: ส่งคำร้อง / ยกเลิก / ลบร่าง · เห็นสถานะทุกขั้นว่าใครรับเรื่องแล้ว
// RD/PC: รับเรื่อง → ตอบราคาราย "ชั้นจำนวน" ที่ผู้ขอระบุ หรือกด "ตอบไม่ได้" พร้อมเหตุผล
// ราคาที่ตอบ = rev ใหม่ของวัสดุตัวเดิมในทะเบียน และเติมกลับบรรทัดในใบขอราคาผลิตให้เอง
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Building2, CalendarClock, FileText, Handshake, Hash, History, MessageCircleQuestion, Paperclip, Pencil, Plus, Printer, Send, Ban, Check, CheckCheck, Trash2, Undo2, UserPlus,
} from "lucide-react";
import SkeletonRows from "@/components/ui/Skeleton";
import Workspace from "@/components/ui/Workspace";
import Modal from "@/components/Modal";
import OptionTiles from "@/components/ui/OptionTiles";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import PersonSelect from "@/components/ui/PersonSelect";
import { usePeopleDirectoryState } from "@/lib/usePeopleDirectory";
import { personFullName } from "@/lib/ui/personName";
import { deptQueueHref } from "@/lib/requests/modules";
import { requestAssignee } from "@/lib/requests/assign";
import Toast from "@/components/ui/Toast";
import ReadableText from "@/components/ui/ReadableText";
import RichText from "@/components/ui/RichText";
import { ContextCard, ContextGrid, DetailCard, DetailPageLayout } from "@/components/ui/DetailPage";
import { REQUEST_EDITABLE_STATUSES } from "@/lib/requests/requestEdit";
import { lineFormRows, requestLineEditError } from "@/lib/requests/requestLineEdit";
import { cachedFetchJson } from "@/lib/apiCache";
import UpdateThread from "@/components/updates/UpdateThread";
import {
  DocumentControlCard, WorkflowRail,
} from "@/components/ui/DocumentControlPanel";
import SalesDetailOverview from "@/components/ui/DetailOverview";
import RequestForm, { emptyRequestForm } from "@/components/requests/RequestForm";
import { docCustomerSubmitError, requestNeedsDocCustomer } from "@/lib/requests/docCustomer";
import { docLineFileTarget } from "@/lib/requests/productDocLines";
/* ช่องไฟล์บังคับของรูปแบบคำร้อง (ประเมินจากแบบ = แบบ / ผังพื้นที่) — บล็อกเดียวกับในฟอร์ม โหมดใบที่บันทึกแล้ว (S4 C-2) */
import RequiredFilesBlock from "@/components/requests/RequiredFilesBlock";
import {
  VARIANT_SWITCHABLE_STATUSES, requestVariantAskedOnly, requestVariantLock, requestVariantSideLock,
} from "@/lib/requests/variantSwitch";
import AttachmentsPanel from "@/components/AttachmentsPanel";
import { uploadAttachment } from "@/lib/master/attachmentUpload";
import { useDepartment, useRole } from "@/lib/roleContext";
import { fmtDate, naText, NA } from "@/lib/format";
import {
  canAnswerRequestsFor, canBeServiceAssignee, canDoFieldWork, canEditService, canIssueSurveyReport, canSendSurveyResult, canViewVisitReport,
} from "@/lib/permissions";
import { requestRailSteps } from "@/lib/requests/requestRail";
import { attachmentsSyncStep } from "@/lib/requests/attachmentsSync";
import { requestHeaderFacts, requestHeaderPeople } from "@/lib/requests/headerFacts";
import { briefBoard, briefBoardTotals } from "@/lib/requests/briefBoard";
import submitScope from "@/lib/requests/submitScope";
import { scentBriefNameError } from "@/lib/requests/scentBriefs";
import { deleteRequestError, submitRequestError } from "@/lib/requests/stages";
import { npdWorkRowsError, npdWorkRowsScentError, planNpdWorkRows } from "@/lib/requests/npdWorkRows";
import { npdUncoveredError, npdUncoveredPairs } from "@/lib/requests/npdPairs";
import { bulkReadyRows, formulaDevBoard } from "@/lib/requests/formulaDevBoard";
import { documentBoard } from "@/lib/requests/documentBoard";
import {
  requestUsesPdr, requestKindMeta, requestNeedsRef, requestPdrRowsPickScent, requestVariantKey,
  requestRequiredFiles, requestSubmitGapsError, requestVariantChosen, requestVariantFieldLabel, requestVariantLabel,
  requestVariantLockAfterSubmit,
} from "@/lib/master/requestTypes";
import { PDR_SIGNER_FIELDS, pdrValuesFrom } from "@/lib/requests/pdrFields";
import { pdrTargetValuesFrom } from "@/lib/requests/pdrTargets";
import {
  canEditPdrRefManual, normalizePdrRefNo, pdrRefManualError,
  pdrRefMode, pdrRefNoError,
} from "@/lib/requests/pdrRefNo";
import { deleteWithForce } from "@/lib/forceDeleteClient";
import {
  REQUEST_OPEN_STATUSES,
  acknowledgeRequestError,
  answerRequestError, canAssignBriefPerfumer, cancelRequestError, closeOutcomeError, closeRequestError,
  closeUnassessedError,
  requestNeedsOutcome, requestProgress,
} from "@/lib/deptRequests";
import { assignBriefPerfumerError } from "@/lib/requests/briefPerfumer";
import { answerViaBlockedReason, genericAnswerError, requestAnswerVia } from "@/lib/requests/answerVia";
import BriefPerfumerModal from "@/components/requests/BriefPerfumerModal";
import { REQUEST_STATUS_LABELS, requestAwaitingDue, requestStatusView } from "@/lib/requests/statuses";
import { requestActorSide, requestSideLabel, requestSideText } from "@/lib/requests/replyTurn";
import { requestClosure, requestClosureLine, requestClosureStarted, reopenRequestError } from "@/lib/requests/closure";
import { requestSettled } from "@/lib/requests/queueBoard";
import { overPaidAfterConfirm, unexplainedOver } from "@/lib/requests/scentOverPaid";
import { briefSourceMissingError } from "@/lib/requests/scentContinue";
import { hopLabel, hopValuesError, hopLabelFor } from "@/lib/requests/hops";
import { isDocLineKind } from "@/lib/requests/docTypes";
import { deliveryRowLabel, normalizeDeliveryRows, normalizeFormulaDelivery } from "@/lib/requests/delivery";
import { defaultDeliveredCategory, isDeliveredAsProduct } from "@/lib/requests/deliveredCategory";
import { rowPriceSlots } from "@/lib/requests/rowPriceTarget";
import RegistryPriceModal from "@/components/database/RegistryPriceModal";
import IngredientListModal from "@/components/database/IngredientListModal";
import { rowStage } from "@/lib/requests/rowStage";
import FormulaForm, { emptyFormulaForm } from "@/components/database/FormulaForm";
import { formulaDeliveryPreview } from "@/lib/requests/formulaRework";
import { addDirectionError, directionRowFrom, formulaConfirmPlan } from "@/lib/requests/formulaDirections";
import { isOilScentRow, oilScentConfirmPlan, oilScentDeliveryPreview } from "@/lib/requests/oilScentDelivery";
import OilScentDeliveryForm from "@/components/requests/OilScentDeliveryForm";
import { requestedLabel } from "@/lib/requests/rowLabel";

/* คิวของฝ่ายที่เป็นทางเด้ง → ปลายทางจริง (คู่กับ redirects ใน next.config.mjs) — ใช้กับปุ่ม "กลับรายการคำร้อง" */
const QUEUE_REDIRECTS = { "/finance/requests": "/finance/payments?view=requests" };
// ป้ายรายการในหัวโมดัล/ข้อความ — พัฒนาสูตรตัดหาง "→ รหัส" ของป้ายเก่าในฐาน (2026-09-15 · รหัสตอนส่ง ไม่ใช่รหัสปัจจุบัน)
const itemText =(item) => (item?.lineKind === "product_dev" ? requestedLabel(item?.label, item?.categoryCode) : item?.label);
/* ก้อนที่ส่ง POST /items — คีย์ขีดล่าง (`_files` · `_as` ฯลฯ) เป็นของฟอร์มล้วน ตัดทิ้งทุกระดับ
   (File serialize เป็น {} เปล่า ๆ) · ส่งเป็นหัวน้ำหอม = ไม่มีก้อนสูตร (ม-148) */
const stripFormKeys = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => !k.startsWith("_")));
const deliveryPayload = (rows) => (rows || []).map((row) => {
  const { formula, ...rest } = stripFormKeys(row);
  return isDeliveredAsProduct(row.categoryCode) ? { ...rest, formula: stripFormKeys(formula) } : rest;
});
import { detailForKind, panelForKind, viewForKind } from "@/components/requests/details";
import Input from "@/components/ui/Input";
import ScentDeliveryFields, {
  briefDeliveryRow, emptyDeliveryRow, reworkDeliveryRow,
} from "@/components/requests/ScentDeliveryFields";
import Tabs from "@/components/ui/Tabs";
import { reworkHopError, reworkSlotFor, reworkSlots } from "@/lib/requests/rework";
import DateInput from "@/components/ui/DateInput";
import { businessDate } from "@/lib/businessDate";
import {
  requestLineShape, requestUsesDeliveredRows, requestUsesItems, requestKindLabel,
} from "@/lib/master/requestTypes";
import { SCENT_STATUS_LABELS, isScentRegistrar } from "@/lib/master/scents";
import { formulaLabel, scentLabel } from "@/lib/master/registryLabel";
import Select from "@/components/ui/Select";
import Button from "@/components/ui/Button";
import styles from "./page.module.css";
import { normalizeDocumentControlActions, workflowStepsFromIndex } from "@/lib/documentControlModel";
import { resolveDocumentForm } from "@/lib/documentStandards";
import Textarea from "@/components/ui/Textarea";
import { requestDueCell } from "@/lib/requests/dueCell";
import { apiFetch } from "@/lib/apiFetch";
import useLatestRun from "@/lib/ui/useLatestRun";
import StatusNotice from "@/components/ui/StatusNotice";
import { RESPONSE_WARNING_TOAST, responseWarningText } from "@/lib/apiWarnings";
import { surveyQueueStep } from "@/lib/service/surveyQueue";
/* สวิตช์ "ประเมินจากแบบ" มาจาก GET ของใบ (`drawingMethodEnabled`) — จอไม่อ่านสวิตช์เอง (S4 §2.7) */
import { surveyVariantsOff } from "@/lib/service/surveyIntake";
/* บรรทัดเรื่องเอกสารประเมิน (SU) ในโมดัล "ยังไม่จบ" — ตัวตัดสินล้วน ไม่ลากโค้ดฝั่ง server เข้า bundle (PR-3 §5.2) */
import { surveyReopenDocumentLine } from "@/lib/service/surveyDocumentView";
/* ⭐ โมดัลลงคิว/แจ้งกำหนดส่ง + ข้อความกล่องรับเรื่อง — ตัวเดียวกับหน้าจัดคิว (มติเจ้าของ 23/09) */
import CommitDueDialog from "@/components/requests/CommitDueDialog";
import ScentOrdersCard from "@/components/requests/ScentOrdersCard";
import { commitDueLabels, deskDueAction } from "@/lib/requests/commitDue";
/* ชื่อขั้นของรางเมื่อใบประเมินเป็นงานโต๊ะ (ประเมินจากแบบทั้งใบ · งวด S2b กลุ่ม D-2) — ตัวแปลงคำล้วน ไม่มีของ server */
import { surveyDeskRailSteps } from "@/lib/service/surveyMethodSwitch";
/* ป้าย "จากแบบ" รายพื้นที่ของรายการอ่านอย่างเดียวในฟอร์มแก้ — view-model ตัวเดียวกับจอรายละเอียดรุ่นเก่า (จอไม่ตัดสินวิธีเอง) */
import { surveyIntakeSwitchNotes, surveyRequestDeskReady, surveyRequestDrawingSummary } from "@/lib/service/surveyJob";
import { acknowledgeConfirmCopy } from "@/lib/requests/acknowledgeConfirm";

const STATUS_TONE = {
  draft: "var(--text-3)",
  pending: "var(--amber)",
  acknowledged: "var(--blue)",
  answered: "var(--green)",
  closed: "var(--text-3)",
  cancelled: "var(--text-3)",
};
// ⚠️ เดิมมี `isFlowRow` แยก **แถววัสดุ** (ตอบราคาจบในที่) ออกจากแถวที่เดินราง
// ห้าก้าว · บรรทัดวัสดุถูกถอดใน mig 0219 (ม-28) ⇒ ทุกแถวที่เหลือเดินรางทั้งหมด
// ไม่มีสาขาที่สองอีกแล้ว

// ป้ายช่องวันที่ต้องพูดถึงก้าวนั้นตรง ๆ — "วันที่" เฉย ๆ ทำให้คนกรอกวันนี้ทุกครั้ง
// ทั้งที่หลายก้าวถูกกดย้อนหลังเป็นปกติ (ของส่งไปเมื่อวาน เพิ่งมาบันทึกเช้านี้)
// ⚠️ ก้าวส่ง (ready) ไม่มีช่องวันแล้ว (ม-92) — ระบบประทับวันที่กดให้เอง
const HOP_DATE_LABEL = {
  ack: "วันที่รับเรื่อง",
  pickup: "วันที่รับของ",
  send: "วันที่ส่งให้ลูกค้า",
  outcome: "วันที่ลูกค้าตอบ",
  receive: "วันที่ได้รับเอกสาร",
  // ม-164 PR-3 — เปลี่ยน "ไม่เอา" เป็นคอนเฟิร์ม = วันที่ลูกค้าตอบใหม่ (ระบุของแถมไม่มีช่องวัน)
  reconfirm: "วันที่ลูกค้าคอนเฟิร์ม",
  // refuse ไม่มีช่องวัน — เวลาอยู่บนเหตุการณ์ในเธรด · เหลือแต่เหตุผล (บังคับ)
};

/* จังหวะตรวจซ้ำระหว่างเอกสารประเมิน (SU) กำลังออก — ตรงกับประโยค "หน้านี้ตรวจให้เองทุก 15 วินาที" ของบล็อกเอกสาร
   (`surveyRequestDocumentView` · PR-3 §5.3) */
const SURVEY_DOCUMENT_POLL_MS = 15_000;
/* อ่านใบพังติดกันกี่รอบแล้วเลิกตรวจซ้ำ (8 รอบ ≈ 2 นาที) — สถานะ "กำลังออก" ออกได้ด้วย GET ที่ **สำเร็จ** เท่านั้น
   ⇒ เซสชันหมด (401) · ใบถูกลบ (404) · server ตอบ 500 ค้าง จะวนยิงทุก 15 วินาทีตลอดที่แท็บเปิดอยู่ (≈5,760 ครั้ง/วัน)
   ⚠️ นับ **รอบที่พังติดกัน** ไม่ใช่เวลาที่ผ่านไป — เครื่องที่พับจอแล้วเปิดใหม่ต้องยังได้ลองจนเน็ตกลับมา (ดูตัวจับเวลาในเปลือก) */
const SURVEY_DOCUMENT_POLL_MAX_FAILS = 8;

export default function RequestDetailPage() {
  const { id } = useParams();
  /* ปุ่ม "ขอยืนยันหน้างาน" บนแถบแจ้งของหน้าหัวข้อ (งวด S5 D-3) พาไปฟอร์มล็อก — ตัวนำทางตัวเดียวของหน้านี้ */
  const router = useRouter();
  const role = useRole();
  const department = useDepartment();
  const me = useMemo(() => ({ role, department }), [role, department]);
  // break-glass = role admin เท่านั้น (เข้มกว่า isSuperuser — ae_supervisor เป็น
  // superuser แต่บังคับลบไม่ได้ ดู lib/forceDelete.js) · ตรงกับทะเบียนกลิ่น/สูตร
  const isAdmin = role === "admin";

  const [req, setReq] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  // ก้าวของแถว — { item, hop, outcome, at, dueAt, note }
  const [hopDraft, setHopDraft] = useState(null);
  // ม-164 PR-3 — โมดัลแนบใบสั่งขายเปิดได้จากโมดัลก้าว (ทางแก้ "คอนเฟิร์มเกินที่จ่าย") ⇒ ถือสถานะที่หน้า
  const [attachOpen, setAttachOpen] = useState(false);
  /* ทะเบียนที่ **ฟอร์มแก้** ต้องใช้ — ช่อง "อ้างอิงเพิ่ม" (QT/SO/FG) ของหัวข้อที่มี
     ⚠️ **โหลดตอนกดแก้เท่านั้น** — ใบส่วนใหญ่ถูกเปิดอ่านอย่างเดียว การลากทะเบียน
     ใบเสนอราคา/ใบสั่งขาย/สินค้าทั้งชุดมาทุกครั้งที่เปิดใบ คือ 3 query ที่ไม่ได้ใช้
     ⚠️ โหลดครั้งเดียวต่อการเปิดหน้า (ธง `loaded`) — กดแก้/ยกเลิกสลับไปมาไม่ยิงซ้ำ */
  const [editRefs, setEditRefs] = useState({
    loaded: false, quotations: [], salesOrders: [], products: [],
  });

  /* ⭐ **โหมดแก้มีสถานะเดียว** (มติผู้ใช้ 2026-08-24) — เดิมแยกเป็น `editDraft`
     (หัวใบ) กับ `pdrDraft` (แบบฟอร์ม) คนละก้อน คนละที่วาง ⇒ หน้าแก้ไม่เหมือนหน้าสร้าง
     เลยสักหัวข้อ · ตอนนี้เป็นค่าของ `RequestForm` ก้อนเดียวกับตอนเปิดใบ
     ⚠️ สิทธิ์ยัง **สลับมือคนละจังหวะ** อยู่ (หัวใบ = ผู้ขอ ถึงก่อนรับเรื่อง ·
     PDR = ฝ่ายปลายทาง หลังรับเรื่อง) ⇒ ก้อนเดียวแต่ยิงสอง action ตามเดิม
     และเทาส่วนที่คนนี้แก้ไม่ได้ผ่าน `disabled`/`pdrDisabled` */
  /* ทะเบียนหมวดสินค้า — ฟอร์ม PDR (โหมดแก้) ใช้เลือก "ประเภทสินค้า" หลายรายการ (0227)
     ⚠️ โหลดเสมอ ไม่รอให้กดแก้ — โหลดตอนกดจะได้ดรอปดาวน์ว่างในวินาทีแรก */
  const [productTypes, setProductTypes] = useState([]);
  /* รายชื่อผู้ใช้ตามตำแหน่ง — ช่องผู้เซ็นของแบบฟอร์ม PDR เสนอชื่อคนที่ถือตำแหน่งนั้น
     ⚠️ ล้มแล้วต้องเงียบ (ว่าง) — คนที่ไม่มี `pm:view` ยังต้องเปิด/แก้ใบได้ตามปกติ */
  const [signerPeople, setSignerPeople] = useState([]);
  /* ⭐ **เลือกผู้เซ็นตอนกดรับเรื่อง** (มติผู้ใช้ 2026-09-02) — `{ [key]: ชื่อ }` ของช่อง
     ที่เลือกไว้ในกล่องยืนยัน · `null` = ยังไม่ได้เปิดกล่อง (เปิดแล้วเติมค่าเดิมของใบ)
     ⚠️ **ไม่บังคับ** — เว้นว่างแล้วกดรับเรื่องได้ตามเดิม (มติ 2026-08-19: รับเรื่อง =
     ตัดรอบ ต้องกดได้เร็วโดยไม่ต้องรู้อะไรก่อน) */
  const [ackSigners, setAckSigners] = useState(null);

  useEffect(() => {
    cachedFetchJson("/api/product-types").then((d) => setProductTypes(d || [])).catch(() => {});
    cachedFetchJson("/api/pm/assignable-users").then((d) => setSignerPeople(d || [])).catch(() => {});
  }, []);
  /* ⭐ **แจ้งกำหนดส่ง — ก้าวของตัวเอง** (มติผู้ใช้ 2026-08-19) · `null` = ปิดโมดัล
     ⚠️ ไม่ใช่ช่องในโมดัลรับเรื่องอีกแล้ว — รับเรื่องคือการตัดรอบ ส่วนวันที่รับปาก
     ฝ่ายกดทีหลังได้เมื่อรู้จริง (รอวัตถุดิบ · รอฝ่ายอื่น) */
  /* ⭐ ฟอร์มอยู่ใน `CommitDueDialog` (ตัวเดียวกับหน้าจัดคิว · มติเจ้าของ 23/09) — หน้านี้ถือแค่เปิด/ปิด
     ⚠️ ค่าตั้งต้นของฟอร์มเกิดใหม่ทุกครั้งที่เปิด (`commitDueDefaults`) ไม่ค้างจากรอบก่อน */
  const [dueDialogOpen, setDueDialogOpen] = useState(false);
  /* ⭐ **งานโต๊ะ** (ใบประเมินที่ประเมินจากแบบทั้งใบ · งวด S2b) — โมดัลตัวเดียวกันมีทรง "เลื่อนวันส่งผล" ด้วย
     หน้านี้ถือแค่ว่าเปิดทรงไหน ("commit" | "reschedule") · ก้อนที่ส่งของทั้งสองทรงโมดัลเอามาจาก lib
     ⚠️ ปิดโมดัลทุกทาง = กลับเป็น "commit" (`closeDueDialog`) ⇒ ปุ่มหลักเปิดทรงตั้งต้นเสมอ ไม่ต้องตั้งเองทุกจุด */
  const [dueDialogMode, setDueDialogMode] = useState("commit");
  /* วันนี้ — จับใน effect ตามกฎ react-hooks/purity (ห้ามอ่านนาฬิการะหว่าง render)
     ⭐ ใช้ตัวเดียวสำหรับคอลัมน์ "ค้างมา" ของตารางสรุปทุกหัวข้อ (มติผู้ใช้ 2026-08-25)
     ⚠️ ส่งลงไปเป็น prop ไม่ให้ตารางอ่านเอง — สามตารางอ่านนาฬิกาคนละครั้งจะได้เลข
     คนละวันในใบเดียวกันตอนเที่ยงคืน และ hydration mismatch ตอนเรนเดอร์ฝั่ง server */
  const [today, setToday] = useState(null);
  useEffect(() => { setToday(businessDate()); }, []);
  /* ⭐ **กำหนดส่งของทั้งใบ คิดครั้งเดียวแล้วส่งให้ตารางใช้ทุกแถว** (มติผู้ใช้ 2026-08-26)
     ⚠️ คิดที่นี่ ไม่ใช่ในตาราง — `dueIsStale` ไล่ทุกแถวในใบ ⇒ เรียกรายแถวแล้วเป็น
     O(n²) ในใบ 25 แถว · และตารางสามตัวจะได้ค่าเดียวกันเสมอโดยไม่ต้องมีใครดูให้ตรง */
  const dueCell = requestDueCell(req, today);
  /* 🐞 **ใบที่จบแล้วเลิกนับ "ค้าง n วัน"** (ตรวจทั้งระบบ 23/11/2026) — ยกเลิก / ปิดโดยไม่ได้ประเมิน ไม่ปิดแถว ⇒ แถวที่ค้าง
     อยู่ตอนจบนับอายุขึ้นทุกวัน (แดงเกิน 7 วัน) ทั้งที่ไม่มีใครต้องทำอะไรอีก · ไม่ส่งวันนี้ = ตารางไม่นับ
     ⚠️ แถวที่จบแล้วยังบอก "จบใน N วัน" ได้ — ตัวเลขนั้นมาจากตราเวลาของแถวล้วน ไม่ใช้วันนี้ (`idleFromStamps`) */
  const rowToday = req && (requestSettled(req) || requestClosureStarted(req)) ? null : today;
  // เลื่อนวันกำหนดส่งหลังรับเรื่องแล้ว — { date, reason }
  const [reschedule, setReschedule] = useState(null);
  // ช่วงเปลี่ยนผ่าน: RD กรอกเลขที่เอกสารเอง (mig 0272) — null = ปิดโมดัล
  const [refDraft, setRefDraft] = useState(null);
  // "ยังไม่จบ" — ถอนตราปิด · { reason } (บังคับ)
  const [reopen, setReopen] = useState(null);
  /* ⭐ มอบหมายผู้รับผิดชอบ (mig 0230) — `null` = ปิดโมดัล · สตริง = id ที่เลือกอยู่
     (สตริงว่าง = "ยังไม่ระบุ" ซึ่งแปลว่าถอนการมอบหมาย) */
  const [assign, setAssign] = useState(null);
  /* ⭐ แจกกลิ่นก้อนหนึ่งให้ผู้ปรุง (mig 0350) — `null` = ปิดโมดัล · ค่าคือ **ก้อนบรีฟ**
     จาก `briefBoard` (มี `directions` ให้ด่านตัดสินว่ากลิ่นถูกส่งไปแล้วหรือยัง) */
  const [assignBrief, setAssignBrief] = useState(null);
  /* ⚠️ ชื่อ `directory` ไม่ใช่ `people` — `people` ถูกใช้ไปแล้วกับ **แถวคนบนหัวใบ**
     (`requestHeaderPeople`) ซึ่งเป็นคนละเรื่องกันสิ้นเชิง
     ⚠️ `usePeopleDirectory` รวมคนที่ปิดบัญชีแล้วด้วย (ใบเก่าต้องอ่านชื่อออก) —
     ตัวเลือกในโมดัลจึงกรองเฉพาะคนที่ยังใช้งานอยู่ ไม่งั้นมอบงานให้คนที่ลาออกได้ */
  /* ⭐ ธงกำลังโหลด/พังส่งเข้าโมดัลลงคิว — ไม่งั้นทะเบียนช้าหรือพัง = โมดัลบอกว่า "ยังไม่มีบัญชีฝ่าย TS" (รีวิว 24/09) */
  const { users: directory, loading: directoryLoading, error: directoryError } = usePeopleDirectoryState();
  // ใบนี้อยู่ที่ใคร — ผู้รับผิดชอบก่อน แล้วถอยไปคนที่กดรับเรื่อง (กฎเดียวกับคิว)
  const assignee = requestAssignee(req || {});
  const activePeople = useMemo(() => directory.filter((u) => !u.disabled), [directory]);
  /* คนที่ "ถูกมอบหมายให้เข้าไซต์" ได้ — ใช้ตัวกรองเดียวกับหน้าจัดคิวเจ้าหน้าที่และหน้าไซต์
     ⚠️ สองจอต้องเห็นรายชื่อชุดเดียวกัน ไม่งั้นคนที่เลือกได้ที่นี่จะหายไปจากตารางอีกที่
     ⭐ ไม่ยิง API เพิ่ม — ทะเบียนคนโหลดมาแล้วสำหรับโมดัลมอบหมาย */
  /* ⚠️ ตัวเลือกคน (`CrewLoadPicker`) เรียงตามลำดับที่ส่งให้ ไม่เรียงเอง ⇒ เรียงชื่อที่นี่
     · ชื่อว่างถอยไปอีเมล/รหัส (ของเดิมของดรอปดาวน์) — แถวที่ไม่มีชื่อเลยคือแถวที่เลือกไม่ได้ */
  const technicians = useMemo(() => activePeople.filter(canBeServiceAssignee)
    .map((u) => ({ ...u, name: u.name || u.email || u.id }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), "th")), [activePeople]);
  // แก้ข้อมูลคำร้อง — ช่องต้องตรงกับ REQUEST_EDITABLE_FIELDS
  const [editDraft, setEditDraft] = useState(null);
  /* จำนวนไฟล์ในช่องไฟล์บังคับ (ประเมินจากแบบ · S4 C-2/C-3) — มาจากบล็อกบนหน้า (`onCountChange`)
     ⚠️ `null` = ยังไม่รู้ (กำลังโหลด/โหลดพัง/ไม่มีบล็อก) ⇒ ด่านก่อนส่งข้ามส่วนไฟล์ ให้ server ตัดสิน · ห้ามแปลงเป็น 0 */
  const [requiredFileCount, setRequiredFileCount] = useState(null);
  /* 🔴 **แผงไฟล์แนบของใบนี้ซิงก์กัน** (ผลรีวิวรอบแก้ S4) — บล็อกไฟล์บังคับ (การ์ด DRAWINGS / ในฟอร์มแก้) กับการ์ด
     "ไฟล์แนบของคำร้อง" อ่านไฟล์ชุดเดียวกันแต่ต่างคนต่างโหลด ⇒ แนบแบบในการ์ดทั่วไปแล้ว `requiredFileCount` ค้าง 0
     (ด่านส่งตีกลับทั้งที่แนบแล้ว) · ลบในการ์ดทั่วไปแล้วบล็อกยังโชว์ (ด่านผ่าน แล้ว server ตอบ 409)
     ⇒ ทุกแผงรายงานรายการ → ลายมือชื่อต่างจากที่จำ = ขยับ `attachmentsReloadKey` ให้ทุกแผงโหลดใหม่ (ชุดเดิม = หยุด ไม่วน) */
  const [attachmentsReloadKey, setAttachmentsReloadKey] = useState(0);
  const attachmentsSignatureRef = useRef(null);
  const onAttachmentsChange = useCallback((items, { loaded } = {}) => {
    const step = attachmentsSyncStep(attachmentsSignatureRef.current, items, { loaded });
    attachmentsSignatureRef.current = step.signature;
    if (step.bump) setAttachmentsReloadKey((k) => k + 1);
  }, []);
  const [confirm, setConfirm] = useState(null);     // { kind }
  const [cancelReason, setCancelReason] = useState("");
  // ตีกลับ — ผู้รับเรื่องส่งคืนผู้ยื่นพร้อมเหตุผล (mig 0209)
  const [bounceReason, setBounceReason] = useState("");
  /* ปิดใบโดยไม่ได้ประเมิน (แผน §5E ③) — ทางออกของฝ่ายผู้รับเมื่อรับเรื่องไปแล้วแต่งานล้ม
     ⚠️ เหตุผลบังคับ ≥10 ตัวอักษร · ผู้ขอจะเห็นข้อความนี้ในเธรดและกระดิ่ง */
  const [closeUnassessed, setCloseUnassessed] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  // ผลลัพธ์ตอนปิดบรีฟกลิ่น — { mode: 'link'|'create'|'none', scentId, scentName, code }
  const [outcome, setOutcome] = useState(null);
  const [scentOptions, setScentOptions] = useState([]);
  // ส่งของ (พัฒนากลิ่น) — [{ scent, spec, briefId, targetItemId, _files }]
  const [delivery, setDelivery] = useState(null);
  /* ⭐ **หนึ่ง direction = หนึ่งแท็บ** (มติผู้ใช้ 2026-08-19 · แบบเดียวกับโมดัลสร้างดีล)
     — เดิมกางทุก direction เรียงกันแล้วมีปุ่ม "เพิ่มอีก direction" อยู่ล่างสุด */
  const [deliveryTab, setDeliveryTab] = useState(0);
  // ⭐ โมดัลรวบส่งของของพัฒนาสูตร (ช่องว่างข้อ 3) — { rows: [{ item, formula, error }] }
  // `formula` = ค่าฟอร์มทะเบียนสูตรของแถวนั้น (ฟอร์มเดียวกับหน้าทะเบียน · 2026-08-19)
  const [bulkReady, setBulkReady] = useState(null);
  // ⚠️ ทะเบียนกลิ่น **ทั้งก้อน** ไม่ใช่เฉพาะของลูกค้ารายนี้ — รหัสกลิ่นห้ามซ้ำทั้ง
  // บริษัท (scents_code_uk เป็น unique ทั้งตาราง) ⇒ เตือนซ้ำต้องเทียบกับทุกแถว
  const [allScents, setAllScents] = useState([]);
  // ใส่ราคาแถวสายพัฒนา — { item, price, validUntil, note }
  const [pricing, setPricing] = useState(null);
  // แถวที่กด "ใส่ Ingredient List" (ม-159) — โมดัลตัวเดียวกับหน้า "รอใส่ราคา"/หน้าสูตร
  const [ingredientItem, setIngredientItem] = useState(null);
  /* ⭐ ทะเบียนที่ **ฟอร์มส่งงาน** ต้องใช้ (มติผู้ใช้ 2026-08-19) — ทั้งสายสูตรและสาย
     กลิ่นใช้ฟอร์มตัวเดียวกับหน้าทะเบียน ⇒ ต้องมีของครบชุดเหมือนกัน
     · สายสูตร: ลูกค้า · กลิ่น · สูตร (สายพันธุ์)   · สายกลิ่น: ลูกค้า (กลิ่นใช้ `allScents`)
     ⚠️ โหลดเฉพาะใบที่มีฟอร์มนี้จริง — ใบสายเอกสาร/ราคาไม่มีวันเปิด
     ⚠️ โหลดตั้งแต่เปิดใบ ไม่ใช่ตอนกดส่ง — โหลดตอนกดจะได้ฟอร์มที่ช่องเลือกว่างเปล่า
     ในวินาทีแรก (โรคเดียวกับ productTypes ข้างบน) */
  const [registry, setRegistry] = useState({ customers: [], scents: [], formulas: [] });
  const hasFormulaRows = (req?.items || []).some((i) => i.lineKind === "product_dev");
  /* ⭐ ใบที่เลือกกลิ่นจากทะเบียนรายแถวสินค้า (พัฒนาสูตร NPD · ข้อ 2.1) — โหมดแก้ต้องมี
     ทะเบียนกลิ่นให้เลือก · ไม่โหลด = ช่องกลิ่นว่างทุกแถวทั้งที่ใบเลือกไว้แล้ว */
  const pdrPicksScent = req ? requestPdrRowsPickScent(req) : false;
  /* + ใบขอเอกสาร (P3 · 09/11/2026) — บรรทัด IFRA เลือกกลิ่นในฟอร์มแก้ (ฟอร์มเดียวกับตอนเปิดใบ) ⇒ ต้องมีทะเบียนกลิ่น */
  const needsScents = hasFormulaRows || pdrPicksScent || req?.kind === "document";
  const needsCustomers = needsScents || req?.kind === "scent_dev";
  /* ⭐ ม-148 — พัฒนากลิ่นที่ส่งเป็นสินค้าสร้างสูตรด้วย ⇒ ฟอร์มส่งงานต้องมีทะเบียนสูตร (ตัวเลือก "แก้มาจากสูตร"
     + ด่านรหัสสูตรซ้ำก่อนกดส่ง) เหมือนใบพัฒนาสูตร */
  /* + ใบขอเอกสาร (ม-167 · 25/11/2026) — บรรทัด MSDS ของ FG ที่ยังไม่ผูกสูตรเลือกสูตรในฟอร์มแก้ */
  const needsFormulas = hasFormulaRows || req?.kind === "scent_dev" || req?.kind === "document";
  useEffect(() => {
    if (!needsCustomers) return;
    const get = (url) => apiFetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => (Array.isArray(d) ? d : []))
      .catch(() => []);
    Promise.all([
      get("/api/customers"),
      // กลิ่นใช้กับฟอร์มสูตร/แถวสินค้า NPD · สูตรใช้เฉพาะฟอร์มสูตร — ใบอื่นไม่ลากทั้งทะเบียนมาเปล่า ๆ
      needsScents ? get("/api/master/scents") : [],
      needsFormulas ? get("/api/master/formulas") : [],
    ]).then(([customers, scents, formulas]) => setRegistry({ customers, scents, formulas }));
  }, [needsCustomers, needsScents, needsFormulas]);
  /* ดึงทะเบียนกลิ่นใหม่เงียบ ๆ หลังด่านกลิ่นของ NPD บล็อก — ทะเบียนบนจอโหลดครั้งเดียวตอนเปิดหน้า ⇒ เจ้าของกลิ่น
     ที่ถูกแก้ทีหลังจะบล็อกค้างจนต้อง F5 (ร่างที่พิมพ์หาย) · ดึงใหม่ = กดอีกครั้งตัดสินด้วยของสด (รีวิวรอบ 4) */
  const refreshScents = useCallback(() => {
    apiFetch("/api/master/scents", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (Array.isArray(d)) setRegistry((prev) => ({ ...prev, scents: d })); })
      .catch(() => {});
  }, []);
  /* ค่าตั้งต้นของฟอร์มส่งงาน — ลูกค้า/กลิ่น/หมวด เป็นของที่ **แถวรู้อยู่แล้ว** ⇒ เติมให้
     แล้วล็อกไว้ (ดู prop `locked` ของ FormulaForm) · ลูกค้ายกจากใบ ไม่ใช่จากกลิ่น
     เพื่อให้ตรงกับที่ server ตัดสิน (route ของแถว) */
  /* ⭐ **รอบแก้ = สูตรใหม่ที่ชี้กลับสูตรเดิม** (ม-147) — ถามแผนตัวเดียวกับ server (`formulaDeliveryPreview`) ·
     แผนจะสร้าง/รอบแก้: "แก้มาจากสูตร" ยกจากสูตรที่รายการต้นทางส่งไว้แล้วล็อก (server ยกเองอยู่ดี) · แผนผูกของเดิม:
     ไม่เติม ไม่ล็อก (ไม่มีอะไรถูกใช้)
     ⚠️ **ไม่เติมชื่อ/ชื่อที่ลูกค้าเรียกจากสูตรเดิม** (มติผู้ใช้ 2026-09-15 "ชื่อสูตร ชื่อกลิ่น รอบแก้ ไม่ต้อง suggest") — รอบแก้
     คือสูตรตัวใหม่ RD ตั้งชื่อเอง · ตรงกับฝั่งกลิ่นที่ไม่เคยเติมชื่อให้ (`reworkDeliveryRow`) */
  const formulaPreviewFor = useCallback((item) => formulaDeliveryPreview({
    // ลูกค้าของใบ — รอบแก้ทับสูตรที่แชร์มาจากลูกค้าอื่นต้องขึ้น "ส่งไม่ได้" ตั้งแต่พรีวิว (ม-150 · ตัวเดียวกับ server)
    row: item, items: req?.items || [], formulas: registry.formulas, customerId: req?.customerId || null,
  }), [req?.items, req?.customerId, registry.formulas]);
  const formulaDraftFor = useCallback((item) => {
    const preview = formulaPreviewFor(item);
    return {
      ...emptyFormulaForm(),
      customerId: req?.customerId || "",
      scentId: item?.scentId || "",
      categoryCode: item?.categoryCode || "",
      ...(preview.lockLineage ? { derivedFromFormulaId: preview.parentId } : {}),
      /* ม-166 — แถวหัวน้ำหอมส่งเป็นกลิ่น: วันที่ = วันผลิตกลิ่น ตั้งต้นวันนี้ (เหมือนส่งงานพัฒนากลิ่น · RD เพิ่งผลิตเสร็จ) */
      ...(isOilScentRow(item) ? { formulaDate: businessDate() } : {}),
    };
  }, [req?.customerId, formulaPreviewFor]);
  // ช่องที่ฟอร์มส่งสูตรล็อก — รอบแก้ที่ server จะใช้ต้นทางจริงล็อกต้นทางด้วย
  const formulaLockedFor = (item) => (formulaPreviewFor(item).lockLineage
    ? ["customerId", "scentId", "categoryCode", "derivedFromFormulaId"]
    : ["customerId", "scentId", "categoryCode"]);
  // ประโยคบอกผลก่อนกด (เก็บสูตรเดิม · ผูกของเดิม · ติดร่าง) — ต้องรู้ก่อนกด ไม่ใช่ไปเจอในทะเบียน
  const formulaReworkNote = (item) => formulaPreviewFor(item).note;
  /* ⭐ **แถวหัวน้ำหอม (02-020) ส่งเป็นกลิ่น** (ม-166 · มติเจ้าของ 23/11 "มันคือกลิ่นนะ") — ฟอร์มทะเบียนกลิ่นแทนฟอร์มสูตร ·
     ประโยคก่อนกด/ด่านถามแผนตัวเดียวกับ server (`oilScentDelivery.js`) · ทั้งสามทางเข้า (รายแถว · direction · ส่งรวบ) ใช้ตัวนี้ */
  const oilPreviewFor = (item, code = "") => oilScentDeliveryPreview({
    row: item, items: req?.items || [], scents: registry.scents, code,
  });
  const deliveryNoteFor = (item, draft) => (isOilScentRow(item) ? oilPreviewFor(item, draft?.code).note : formulaReworkNote(item));
  const producedNoun = (item) => (isOilScentRow(item) ? "กลิ่น" : "สูตร");
  const deliveryForm = ({ item, value, onChange, key, idPrefix }) => (isOilScentRow(item) ? (
    <OilScentDeliveryForm
      key={key} idPrefix={idPrefix}
      value={value} disabled={saving}
      customers={registry.customers}
      scents={registry.scents}
      customerId={req?.customerId || ""}
      parentScentId={oilPreviewFor(item, value?.code).parentId || ""}
      onChange={onChange}
    />
  ) : (
    <FormulaForm
      key={key}
      mode="create" canSetCode codeRequired
      value={value} disabled={saving}
      customers={registry.customers}
      scents={registry.scents}
      formulas={registry.formulas}
      categories={productTypes}
      locked={formulaLockedFor(item)}
      onChange={onChange}
    />
  ));
  /* ⭐ **direction เพิ่ม (ม-157)** — แถวที่กำลังจะเกิดจากแถวนี้ (`directionRowFrom` ตัวเดียวกับ server) ⇒ ค่าตั้งต้น · ช่องล็อก ·
     ประโยคก่อนกด ถามแผนเดียวกับแถวจริง (ต้นทางรอบแก้เดียวกัน · ตัวที่ใช้งานอยู่จะถูกแทนตอนคอนเฟิร์ม) */
  const directionShapeOf = (item) => ({ ...directionRowFrom(item), id: null });
  /* ดึงทะเบียนสูตรใหม่หลังส่งสูตร — ทะเบียนบนจอโหลดครั้งเดียวตอนเปิดหน้า ⇒ รอบแก้ที่เกิดทีหลังในหน้าเดียวกันหา
     สูตรต้นทางไม่เจอ (ไม่เติมชื่อ · ช่องต้นทางที่ล็อกขึ้นว่าง · ประโยคไม่มีรหัส) (รีวิว ม-147) */
  const refreshFormulas = useCallback(() => {
    apiFetch("/api/master/formulas", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (Array.isArray(d)) setRegistry((prev) => ({ ...prev, formulas: d })); })
      .catch(() => {});
  }, []);
  /* `background: true` = ดึงใหม่โดยไม่พาหน้าไปอยู่สถานะ "กำลังโหลด" — ใช้ตอนที่จอ
     มีของอยู่แล้วและเราแค่อยากให้มันตรงกับของจริง (ดู `call` ข้างล่าง)
     ⚠️ เช็ค `?.background` ไม่ใช่ arg ตรง ๆ เพราะ `load` ถูกส่งเป็น callback ให้
     ลูก (`onReload` / `onPosted`) ซึ่งเรียกมาพร้อม event/ข้อมูล — ต้องตกไปโหมดปกติ

     ⭐ **กติกาของการโหลดเบื้องหลัง** (PR-3 §5.3 · กติกาเดียวกับใบประเมิน `app/service/surveys/[id]`)
     🐞 เดิมโหลดพังรอบไหนก็ตั้ง `loadError` ⇒ ทั้งหน้าถูกแทนด้วยกล่องแดง: เธรดถูกถอด ข้อความที่พิมพ์ค้างหาย
        และไม่มีอะไรลองใหม่ให้ · PR-3 ทำให้การอ่านใบซ้ำเบื้องหลังเป็นเรื่องปกติ (เธรดขยับ · รอเอกสารออก ·
        รอไฟล์) ⇒ เน็ตสะดุดครั้งเดียวต้องไม่ล้มหน้าที่คนกำลังอ่านอยู่
       · **รอบเบื้องหลังที่พัง = คงจอไว้ตามเดิม ไม่ตั้ง error** — รอบถัดไปพาของสดมาเอง
       · **รอบเบื้องหลังไม่แซงรอบล่าสุดที่ยังบินอยู่** — ถ้าแซงแล้วพัง คำตอบดีของรอบก่อนจะถูกทิ้ง (ไม่ใช่รอบล่าสุดแล้ว)
         และจอค้างของเก่าโดยไม่มีอะไรบอก
         🐞 เดิมนับ **ทุกรอบ** ที่ยังบิน (`inFlight`) ⇒ รอบที่ถูกทับไปแล้วแต่ยังไม่ตอบ (คำขอค้างเกิน 15 วินาที) กันรอบเบื้องหลัง
            ใหม่ทุกรอบ · รอบที่ถูกทับจบแล้วก็ไม่ขยับ `loadSettled` ⇒ ตัวจับเวลา "กำลังออกเอกสาร" ไม่ถูกตั้งอีกเลย ทั้งที่บล็อก
            ยังบอกว่า "หน้านี้ตรวจให้เองทุก 15 วินาที" · รอบที่ถูกทับเขียน state ไม่ได้อยู่แล้ว จึงไม่มีอะไรให้ต้องรอมัน
            ⇒ `latestBusy` ถือเฉพาะรอบล่าสุด: ขึ้นตอนเริ่มทุกรอบ ลงเมื่อ **รอบล่าสุด** จบเท่านั้น
       · **คำตอบมาผิดลำดับถูกทิ้ง** (`useLatestRun`) — เช็กก่อนทุก setState ของรอบนั้น
       · `loadSettled` นับรอบที่จบ (ได้ใบหรือพังก็นับ) — ตัวจับเวลาข้างล่างตั้งรอบใหม่จากตัวนี้ ไม่ใช่จาก `req`
         (รอบที่พังไม่เปลี่ยน `req` ⇒ ถ้าผูกกับ `req` ตัวจับเวลาจะหยุดเดินตั้งแต่รอบแรกที่พัง)
       · `failedRuns` นับรอบที่พัง **ติดกัน** (รอบที่ได้ใบล้างเป็นศูนย์) — เพดานของตัวจับเวลาข้างล่างอ่านจากตัวนี้
       · `refreshStalled` = ตัวนับชนเพดานแล้ว (state คู่ของ ref — ref ไม่พาจอวาดใหม่) ⇒ หน้าของหัวข้อรู้ว่าไม่มีใครตรวจซ้ำให้แล้ว
         🐞 UAT: ตัวจับเวลาเลิกตั้งรอบใหม่ แต่บล็อกเอกสารยังพิมพ์ "หน้านี้ตรวจให้เองทุก 15 วินาที" ค้างไว้ ไม่มีอะไรบอกว่าเลิกตรวจ
       · **รอบปกติเริ่ม = ลืมแถวล่าสุดของเธรด** (`threadSeen`) — รอบปกติถอดเธรดออกทั้งตัว (หน้าขึ้นโครงรอ) แล้วใบที่ได้ก็สดกว่า
         แถวที่จำไว้ ⇒ เธรดที่ต่อกลับมาต้องนับเป็นรอบแรกอีกครั้ง (ดู `onThreadItems`) */
  const startRun = useLatestRun();
  const latestBusy = useRef(false);
  const failedRuns = useRef(0);
  const [refreshStalled, setRefreshStalled] = useState(false);
  const [loadSettled, setLoadSettled] = useState(0);
  /* id ของแถวล่าสุดในเธรดที่เห็นครั้งก่อน — `{ entityId, newest }` · `null` = ยังไม่เคยเห็นเธรดของใบที่อยู่บนจอ (ดู `onThreadItems`) */
  const threadSeen = useRef(null);
  const load = useCallback(async (opts) => {
    const background = opts?.background === true;
    if (background && latestBusy.current) return;
    const isLatest = startRun();
    latestBusy.current = true;
    /* ⚠️ รูปบรรทัด `if (!opts?.background) setLoading(true)` ถูกล็อกโดย `lib/ui/staleScreenRefresh.test.mjs`
       (รอบเบื้องหลังห้ามแตะ loading — ไม่งั้นจอกระพริบทุกครั้งที่ action พลาด) · เงื่อนไขเดียวกับ `!background` ทุกผู้เรียก */
    if (!opts?.background) setLoading(true);
    if (!background) { threadSeen.current = null; setLoadError(""); }
    try {
      const res = await apiFetch(`/api/sa/requests/${id}`, { cache: "no-store" });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error || "โหลดคำร้องไม่สำเร็จ");
      if (!isLatest()) return;
      failedRuns.current = 0;
      setRefreshStalled(false);
      setReq(d);
      setLoadError("");
    } catch (e) {
      if (isLatest()) {
        failedRuns.current += 1;
        if (failedRuns.current >= SURVEY_DOCUMENT_POLL_MAX_FAILS) setRefreshStalled(true);
        if (!background) setLoadError(e.message);
      }
    } finally {
      if (isLatest()) {
        latestBusy.current = false;
        setLoading(false);
        setLoadSettled((n) => n + 1);
      }
    }
  }, [id, startRun]);
  useEffect(() => { load(); }, [load]);
  /* อ่านใบใหม่เบื้องหลัง — ตัวคงที่ที่ส่งให้หน้าของหัวข้อ (`onRefresh` · บล็อกเอกสารประเมินเรียกเมื่อครบเวลารอไฟล์) */
  const refreshQuietly = useCallback(() => load({ background: true }), [load]);
  /* ⭐ **กำลังออกเอกสารประเมิน = ตรวจซ้ำเองทุก 15 วินาที** (PR-3 §5.3) — การส่งผลไม่เขียนบรรทัดเรื่องเอกสารลงเธรด
     ⇒ เธรดอย่างเดียวพาหน้าออกจากสถานะนี้ไม่ได้ · ประโยคในบล็อกสัญญาไว้ว่า "หน้านี้ตรวจให้เองทุก 15 วินาที"
     ⚠️ ตั้งรอบใหม่จาก `loadSettled` — รอบที่พังก็ต้องได้ลองอีก · สถานะนี้เป็นการเดาจากนาฬิกาของ server (จบเองในไม่กี่นาที)
     🐞 **แต่ลองได้ไม่ตลอดไป** — รอบที่พังคงใบเดิมไว้ ⇒ สถานะบนจอยังเป็น "กำลังออก" และ `loadSettled` ก็ยังขยับ
        ⇒ GET ที่พังทุกครั้ง (เซสชันหมด · ใบถูกลบ · 500 ค้าง) วนยิงไม่มีวันหยุด · พังติดกันครบ `SURVEY_DOCUMENT_POLL_MAX_FAILS`
        รอบ = ไม่ตั้งรอบใหม่ · รอบไหนได้ใบ (ตัวจับเวลา · เธรดขยับ · คนกดอะไรบนหน้า) ตัวนับกลับเป็นศูนย์แล้วเดินต่อเอง
        · เลิกแล้วจอต้องบอก: `refreshStalled` ไปถึงบล็อกเอกสาร ซึ่งเปลี่ยนเป็น "ไม่ทราบ … ลองโหลดหน้าใหม่" แทนคำสัญญา 15 วินาที
     ⚠️ อ่านคีย์ `surveyDocument` อย่างเดียว ไม่เทียบชื่อหัวข้อ (กติกา ม-34) — หัวข้ออื่นไม่มีคีย์นี้ */
  const surveyDocumentState = req?.surveyDocument?.state;
  useEffect(() => {
    if (surveyDocumentState !== "issuing") return undefined;
    if (failedRuns.current >= SURVEY_DOCUMENT_POLL_MAX_FAILS) return undefined;
    const timer = setTimeout(() => load({ background: true }), SURVEY_DOCUMENT_POLL_MS);
    return () => clearTimeout(timer);
  }, [surveyDocumentState, loadSettled, load]);
  /* ⭐ **เลิกตรวจซ้ำแล้วไม่ใช่ทางตัน** — เหตุที่พบบ่อยสุดคือเครื่องหลุดเน็ต (มือถือ) ⇒ เน็ตกลับมา (`online`) = อ่านใบเบื้องหลังหนึ่งรอบ
     · ได้ใบ = `load` ล้างตัวนับกับ `refreshStalled` แล้วตัวจับเวลาข้างบนเดินต่อเอง · ยังพัง = อยู่ตามเดิม (จอบอกให้โหลดหน้าใหม่)
     ⚠️ หนึ่ง event = หนึ่งคำขอ ไม่ตั้งเวลาวน — เซสชันหมด/ใบถูกลบไม่มี event นี้ จึงไม่กลับไปวนยิง (เหตุที่ตั้งเพดานไว้ตั้งแต่แรก) */
  useEffect(() => {
    if (!refreshStalled || surveyDocumentState !== "issuing") return undefined;
    const retry = () => load({ background: true });
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [refreshStalled, surveyDocumentState, load]);

  // กลิ่นของลูกค้ารายนี้ — ใช้ในโมดัลปิดบรีฟ (มติ 9: กลิ่นข้ามลูกค้าไม่ได้ จึงกรอง
  // ที่ต้นทางเลย ไม่ปล่อยให้เลือกผิดแล้วค่อยให้ server ตีกลับ)
  useEffect(() => {
    if (!req?.customerId || !requestNeedsOutcome(req?.kind)) { setScentOptions([]); return; }
    apiFetch(`/api/master/scents?customerId=${encodeURIComponent(req.customerId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setScentOptions(Array.isArray(d) ? d : []))
      .catch(() => setScentOptions([]));
  }, [req?.customerId, req?.kind]);

  /* โหลดทะเบียนของช่อง "อ้างอิงเพิ่ม" ครั้งแรกที่เปิดโหมดแก้
     ⚠️ ล้มแล้วไม่โยน — ช่องอ้างอิงเป็นของ "ถ้ามี" · ดรอปดาวน์ว่างดีกว่าฟอร์มไม่ขึ้น */
  useEffect(() => {
    if (!editDraft || editRefs.loaded) return;
    const get = (url) => apiFetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => (Array.isArray(d) ? d : []))
      .catch(() => []);
    Promise.all([
      get("/api/sales-planning/quotations"),
      get("/api/sales-planning/sales-orders"),
      get("/api/products"),
    ]).then(([quotations, salesOrders, products]) => setEditRefs({
      loaded: true, quotations, salesOrders, products,
    }));
  }, [editDraft, editRefs.loaded]);

  useEffect(() => {
    if (req?.kind !== "scent_dev") { setAllScents([]); return; }
    apiFetch("/api/master/scents", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setAllScents(Array.isArray(d) ? d : []))
      .catch(() => setAllScents([]));
  }, [req?.kind]);

  const call = useCallback(async (path, init, okMsg) => {
    setSaving(true);
    try {
      const res = await apiFetch(`/api/sa/requests/${id}${path}`, {
        headers: { "Content-Type": "application/json" }, ...init,
      });
      const d = await res.json().catch(() => ({}));
      /* ⭐ **ตีกลับ = จอไม่ตรงกับของจริงแล้ว ⇒ ดึงใหม่ทันที** — ด่านฝั่ง server อ่านแถวสด
         ทุกครั้งก่อนตัดสิน (ดู `api/sa/requests/[id]`) ⇒ คำตอบที่ไม่ผ่านเกือบทุกใบแปลว่า
         มีคนเดินสถานะไปก่อนแล้ว ไม่ใช่ว่าผู้ใช้กดผิด
         🐞 ของเดิมโยน error ตรงนี้แล้วจบ — toast บอกว่า "ใบนี้ปิดไปแล้ว" แต่ปุ่มเดิม
         ยังอยู่ครบและสถานะบนจอยังเป็นของเก่า ⇒ คนกดซ้ำแล้วได้ข้อความเดิมไม่รู้จบ
         จนต้องกด F5 เอง ทั้งที่เป็นจังหวะเดียวที่ระบบ *รู้แน่* ว่าจอเก่า
         ไม่ await เพราะ toast ต้องขึ้นทันที และไม่ต้องให้หน้ากระพริบเป็นสถานะโหลด */
      if (!res.ok) {
        load({ background: true });
        throw new Error(d.error || "ทำรายการไม่สำเร็จ");
      }
      /* ⚠️ **งานที่สำเร็จครึ่งเดียวต้องไม่ขึ้นว่า "สำเร็จ"** — บางก้าวเขียนสองที่
         (ใบ + นัดของเจ้าหน้าที่) แล้วไม่มีทรานแซกชันครอบ · server ส่ง `_warning` มาบอก
         ⇒ ทักด้วยน้ำเสียงเตือน ไม่ใช่เขียว */
      // ค้างนานกว่าทักทั่วไป — ข้อความพวกนี้บอกทางแก้ที่ต้องอ่านให้จบ (`RESPONSE_WARNING_TOAST`)
      if (d?._warning) setToast({ kind: "error", msg: d._warning, duration: RESPONSE_WARNING_TOAST.duration });
      // okMsg = null ⇒ เงียบไว้ (ขั้นกลางของงานที่ยิงหลายครั้ง — ทักครั้งเดียวตอนจบ)
      else if (okMsg) setToast({ kind: "success", msg: okMsg });
      await load();
      return true;
    } catch (e) { setToast({ kind: "error", msg: e.message }); return false; }
    finally { setSaving(false); }
  }, [id, load]);

  // กลับไปแท็บที่คนคนนี้ใช้งานจริง — ผู้ตอบกลับเข้าคิวของฝ่ายที่คำร้องนี้ถามไป,
  // ผู้ขอกลับไปดูคำร้องของตัวเอง (ชื่อแท็บตรงกับที่ /sa/requests รับผ่าน ?tab=)
  /* 🐞 **ฝ่ายที่มีโมดูลของตัวเองต้องกลับเข้าบ้านตัวเอง** (มติ 2026-08-22 · กฎข้อ 9)
     ลิงก์เดิมชี้ `/requests?tab=queue-RD` ซึ่งเป็นชื่อแท็บยุคก่อนมี `/rd/requests`
     ⇒ RD กด "กลับ" แล้วไปโผล่คิวรวมที่ **ไม่มีแถวของเขาเหลือแล้ว** (ฝ่ายที่มีโมดูล
     ถูกตัดออกจากคิวรวมตั้งแต่ ม-29) · บั๊กนี้มีมาก่อนกฎข้อ 9 แต่เห็นชัดตอนนี้เพราะ
     เปลือกไม่สลับให้รู้ตัวอีกแล้ว
     ⚠️ ต้องดูที่ **ฝ่ายของคนกด** ไม่ใช่ฝ่ายบนใบ — AE Supervisor เปิดใบของ RD ได้
     (break-glass) ถ้าส่งเขาไป `/rd/requests` จะโดน proxy เด้งกลับ `/home` เงียบ ๆ */
  /* ⭐ ใบที่จบแล้วกลับไปแท็บประวัติ (ม-145) — "ที่ฉันเปิด"/"รอฉันตอบ" ไม่มีใบที่จบแล้ว
     อีก ⇒ กดปิดครบแล้วกด "กลับ" ต้องเจอใบนี้ ไม่ใช่รายการที่ใบเพิ่งหายไป */
  const backTab = req && requestSettled(req)
    ? "history"
    : req?._mine === false ? `queue-${req.dept}` : "mine";
  /* ⚠️ ชี้ **ปลายทางจริง** ไม่ใช่ทางเด้ง — `/finance/requests` เด้งไป `/finance/payments?view=requests` (next.config.mjs)
     ⇒ pathname ของลิงก์ไม่ตรงหน้าที่เปิดใบนี้มา ปุ่มกลับจึงถูกนับเป็น "เข้าใหม่" แล้วคิวล้างตัวกรองทิ้ง (lib/ui/historyArrival) */
  const ownQueue = req?.dept === department ? (QUEUE_REDIRECTS[deptQueueHref(department)] || deptQueueHref(department)) : null;
  // คิวของฝ่ายก็มีแท็บประวัติ (`DEPT_QUEUE_TAB_KEYS`) — ใบที่จบแล้วกลับไปที่นั่นเหมือนกัน
  const ownQueueHref = ownQueue && backTab === "history"
    ? `${ownQueue}${ownQueue.includes("?") ? "&" : "?"}tab=history`
    : ownQueue;
  const back = { href: ownQueueHref || `/requests?tab=${backTab}`, label: "กลับรายการคำร้อง" };
  if (loading) return <Workspace hideHeader back={back}><SkeletonRows rows={5} /></Workspace>;
  if (loadError || !req) {
    return (
      <Workspace hideHeader back={back}>
        <div className="glass-panel" style={{ padding: 24, color: "var(--red)" }}>{loadError || "ไม่พบคำร้อง"}</div>
      </Workspace>
    );
  }

  // ตัวนี้คุม `canDept` ของรางห้าก้าว ⇒ ถามผิดคำถามแปลว่าฝ่ายเจ้าของเรื่อง
  // เห็นแต่ป้าย "รอฝ่ายปลายทางรับเรื่อง" และกดอะไรไม่ได้เลยทั้งใบ
  const owner = canAnswerRequestsFor(me, req.dept);
  /* ⭐ **แจกกลิ่นให้ผู้ปรุงได้จากในใบ** (mig 0350 · มติผู้ใช้ 2026-09-08) — ด่านตัวเดียว
     กับที่ API ใช้ปฏิเสธจริง ⇒ ปุ่มกับ API เห็นตรงกันเสมอ · หัวหน้า/ผู้ประสานงานเท่านั้น
     ⚠️ รายชื่อมาจากก้อนเดียวกับช่องผู้เซ็น PDR (`/api/pm/assignable-users`) — ไม่ยิงเพิ่ม */
  const canAssignPerfumer = canAssignBriefPerfumer(me, req);
  const perfumerPeople = signerPeople.filter((p) => p.role === "rd_perfumer");
  /* ⭐ **วันที่ถืออยู่เป็นของรอบก่อน** (มติผู้ใช้ 2026-08-25) — คำบนปุ่ม/โมดัลเปลี่ยนจาก
     "แจ้งกำหนดส่ง" เป็น "แจ้งวันส่งรอบแก้" · ตัดสินใน `commitDueLabels` (ถาม `dueIsStale`
     ตัวเดียวกับที่ราง คิว และด่านฝั่ง server ใช้) ⇒ ปุ่มกับ API เห็นตรงกันเสมอ */
  /* ⭐ **ก้าว "แจ้งกำหนดส่ง" ของใบประเมินคือ "ลงคิว"** (แผน เฟส 2) — วัน เวลา เจ้าหน้าที่
     และนัดบนตารางเกิดพร้อมกัน ⇒ โมดัลเดียวกันแต่ถามครบสามอย่าง
     ⚠️ ธงมาจาก **ทะเบียนหัวข้อ** (`needs` มี `site`) ไม่ใช่ `kind === '...'` กลางหน้า
        — กติกา ม-34 ของหน้านี้ (เทสต์ registry.test.mjs คุมไว้) */
  const isScheduling = requestNeedsRef(req.kind, "site");
  /* ⭐ **ใบมีวันแล้วแต่นัดไม่เกิด** — ครึ่งหลังของการลงคิวล้ม (หรือนัดถูกลบ) ⇒ ต้องมี
     ปุ่มให้กดใหม่ **ด้วยวันเดิม** · ไม่มีปุ่มนี้ ใบจะค้างแบบที่ทุกจอบอกว่าลงคิวแล้ว
     แต่เจ้าหน้าที่ไม่มีงานบนตาราง (ด่านฝั่ง server เปิดทางไว้แล้วด้วยธง `requeue`) */
  /* 🐞 **"ไม่มีนัด" ต้องหมายถึงไม่มีนัดที่ยัง *มีชีวิต*** ไม่ใช่ "ไม่มีแถวนัดเลย" —
     ของเดิมเช็ค `!req.surveyVisit` ⇒ ใบที่เจ้าหน้าที่ไปแล้วเข้าไม่ได้ (`unable`) หรือนัดถูกยกเลิก
     จะไม่เหลือปุ่มลงคิวให้กดอีกเลยทั้งใบ ทั้งที่ฝั่ง API เปิดทางไว้แล้ว (ธง `requeue`)
     ⚠️ ถามด้วยตัวเดียวกับ server และกับ index ของ mig 0316 (`holdsRequestSlot`)
     🐞 **ช่างไปถึงไซต์แล้ว (`done`/`partial`) ไม่ใช่ "ไม่มีนัด"** — ของเดิมถามแค่ "ไม่มีนัดที่ยังมีชีวิต"
        ⇒ ใบที่เข้าพื้นที่เสร็จแล้วขึ้นปุ่ม "ลงคิวใหม่" พร้อมคำใบ้ "นัดยังไม่ขึ้นตาราง" ซึ่งผิดทั้งสองท่อน
        (งานเดินหน้าไปรอผลแล้ว — surveyStepBack.js) · ใบที่ผู้ขอปิดแล้วก็เคยได้ปุ่มนี้
        ⇒ ถาม `surveyQueueStep` **ตัวเดียวกับการ์ดบนหน้าจัดคิว** (มติเจ้าของ 23/09) — สองจอตอบตรงกันเสมอ */
  const needsRequeue = surveyQueueStep(req) === "requeue";
  const dueDialogLabels = commitDueLabels(req, { requeue: needsRequeue });
  /* ⭐ **งานโต๊ะ — ใบประเมินที่ประเมินจากแบบทั้งใบ** (mig 0408 · งวด S2b กลุ่ม D-2) — ไม่ลงคิว ไม่มีนัด ไม่มีช่าง
     ⇒ ก้าวที่สองของฝ่ายคือ "หัวหน้ารับปากวันส่งผล" และเปลี่ยนวันทีหลังด้วย "เลื่อนวันส่งผล" (เหตุผลบังคับ)
     · ธง `surveyNeedsVisit` ติดมากับใบจากตัวโหลดคำร้อง — นับเฉพาะ `false` ตรงตัว (ไม่มีธง = ต้องมีนัด = ใบเดิมทุกใบ)
       และถามผ่าน `isScheduling` (ทะเบียนหัวข้อ) ไม่เทียบชื่อหัวข้อกลางหน้า (กติกา ม-34)
     · `deskDue` = ปุ่มวันส่งผลของคนที่กำลังดู — ตัวตัดสินเดียวกับการ์ดจัดการผลบนใบประเมิน และฐานเดียวกับ route
       (`deskDueAction`: `commit` ขณะยังรอวัน · `reschedule` เมื่อรับปากไว้แล้ว) · กดได้เฉพาะหัวหน้าฝ่ายบริการของฝ่ายเจ้าของใบ
     · คนของฝ่ายที่ไม่ใช่หัวหน้า (ผู้วางคิว · ช่าง) ไม่มีปุ่มของก้าวรับปาก ⇒ ได้ประโยค `plannerNote` แทนปุ่ม (ไม่ใช่การ์ดว่าง)
     ⚠️ ใบที่ไม่ใช่งานโต๊ะ: `deskJob` เท็จ ⇒ ตัวข้างล่างเป็น null ทุกตัว และหน้าเดินเส้นเดิมทุกบรรทัด */
  const deskJob = isScheduling && req.surveyNeedsVisit === false;
  const head = canSendSurveyResult({ role, department });
  const deskDue = deskJob ? deskDueAction(req, { canCommit: head && owner }) : null;
  const deskReschedule = deskDue?.kind === "reschedule" ? deskDue : null;
  const deskPlannerNote = deskJob && owner && !head && deskDueAction(req, { canCommit: true })?.kind === "commit"
    ? dueDialogLabels.plannerNote
    : null;
  const closeDueDialog = () => { setDueDialogOpen(false); setDueDialogMode("commit"); };
  const dueLabels = requestKindMeta(req.kind)?.form || {};
  // เลือกเนื้อของหน้าจากทะเบียน ไม่ใช่ `kind === '...'` กลางหน้า (ม-34)
  const KindDetail = detailForKind(req.kind);
  // การ์ด panel รายหัวข้อ (ม-94) — null = มีแค่การ์ด control กลาง + การ์ดบริบท
  const KindPanel = panelForKind(req.kind);
  /* ⭐ หัวข้อที่มี "หน้าทั้งหน้า" ของตัวเอง (ประเมินพื้นที่ · แบบ A ไทม์ไลน์ · มติเจ้าของ 25/09) — null = โครงกลาง */
  const KindView = viewForKind(req.kind);
  // ⭐ **แถบสรุปของใบ** (ม็อกอัพ ส่วน 06–07) — เปิดใบมาแล้วรู้สถานการณ์ทันที
  // โดยไม่ต้องไล่อ่านทีละแถว
  //
  // 🐞 `soReconcile` มีอยู่แล้วแต่ถูกขังใน `{hasItems && …}` ⇒ **ไม่เคยแสดงใน
  // `scent_dev` ซึ่งเป็นหัวข้อที่มันถูกสร้างมาเพื่อ** (hasItems: false ตอนเปิด เพราะ
  // RD สร้างแถวตอนส่ง)
  //
  // ⭐ **ประกอบครั้งเดียว ใช้สองที่** — แถบตัวเลขกับตารางสรุปอ่านจาก `board` ก้อนเดียว
  // ⇒ ขัดกันไม่ได้เชิงโครงสร้าง · เดิมแถบตัวเลขใช้ `scentBriefSummary` ซึ่งนับจาก
  // `items` ที่มี briefId เท่านั้น ⇒ direction ที่ยังไม่ผูกบรีฟหายจากยอดรวมเงียบ ๆ
  const board = briefBoard(req.briefs || [], req.items || []);
  // ⚠️ ประกอบทั้งสองแบบไว้เสมอ แล้วให้ component ของหัวข้อเลือกใช้ — ประกอบใน
  // เงื่อนไขเมื่อไร hook order จะเปลี่ยนตามหัวข้อ ซึ่ง React ห้าม
  const formulaBoard = formulaDevBoard(req.items || []);
  const docBoard = documentBoard(req.items || []);
  const briefSummary = briefBoardTotals(board);
  const canAnswer = owner && REQUEST_OPEN_STATUSES.includes(req.status);
  const progress = requestProgress(req.items || []);
  // ⚠️ ชนิดที่ไม่มีบรรทัด (สอบถาม/พัฒนากลิ่น/ติดตามของเข้า
  // ชนิด) มี progress.complete = false เสมอเพราะ total = 0 · เดิมเงื่อนไขปิดใบอ่านจาก
  // ตัวนี้ตรง ๆ ทำให้ **ปุ่มปิดไม่เคยโผล่เลย** คำร้องพวกนั้นค้างถาวร
  // → ใช้ด่านของ lib เป็นตัวตัดสินที่เดียว (ตัวเดียวกับที่ server ใช้) ไม่คิดเอง
  const hasItems = requestUsesItems(req);
  // ⭐ ปิดสองฝ่าย (ม-89) — ปุ่มปิดเป็นของ **ผู้ขอ** เท่านั้น · ฝ่ายปลายทางจบงาน
  // ของตัวผ่านรายการ (ส่งเอกสาร/ปฏิเสธ) ไปแล้ว การปิดคือผู้ขอยืนยันรับงานทั้งใบ
  // ⚠️ เก็บ **ประโยค** ไว้ด้วย ไม่ใช่แค่ true/false — ผู้ขอที่กดปิดไม่ได้ต้องรู้ว่า
  // ติดอะไร (ปุ่มหายไปเฉย ๆ คือสิ่งที่งวด 2 เพิ่งเลิกทำ)
  /* ⭐ **ปิดสองฝั่ง** (มติผู้ใช้ 2026-08-20) — ตราของฝ่ายคือ `answeredAt` · ของผู้ขอคือ
     `closedAt` · ใบจบเมื่อครบทั้งคู่ (กติกาอยู่ที่ `lib/requests/closure.js`) */
  const closure = requestClosure(req);
  // บรรทัด "ปิดแล้วกี่ฝั่ง" — ตัวเดียวกับที่ตารางคิววาดใต้ป้ายสถานะ (ม-145)
  const closureLine = requestClosureLine(req);
  const closeBlocker = closeRequestError(req, req.items || []);
  // ด่านยกเลิกตัวเดียวกับ server — ใบที่ตอบแล้วยกเลิกได้เมื่อปิดไม่ได้เท่านั้น (ม-146)
  const cancelBlocker = cancelRequestError(req, req.items || []);
  const canClose = !closeBlocker && req._mine && !closure.requesterDone;
  /* ชนิดที่ไม่มีบรรทัด ระบบไม่มีทางรู้ว่าคำตอบครบหรือยัง → ผู้ตอบกดเองว่า "ตอบแล้ว"
     ⚠️ **หัวข้อที่ฝ่ายสร้างแถวเองตอนส่ง (`deliversRows`) ไม่นับว่า "ไม่มีบรรทัด"** —
     พอส่งงานแล้วมันมีแถวที่เดินสถานะของตัวเอง ระบบรู้เองว่าครบหรือยัง
     🐞 เดิมเงื่อนไขนี้เป็นจริงกับพัฒนากลิ่นมาตลอด แต่ถูกปุ่ม "ส่งงาน" บังไว้ · พอปุ่มนั้น
     ย้ายลงตาราง (2026-08-18) ปุ่ม "ตอบแล้ว" ก็โผล่ขึ้นมาเป็นปุ่มหลักของ RD ทันที
     ซึ่งเป็นทางลัดปิดงานที่ข้ามสถานะจริงของ direction */
  /* ⭐ ใบรายแถวที่แถวจบครบแล้วแต่ตราฝ่ายหลุด (เคยกด "ยังไม่จบ") — ฝ่ายประทับคืนเองได้ ด่านเดียวกับ action
     `answer` ของ server (รีวิวรอบสอง ม-144) · ใบที่แถวยังค้างยังไม่มีปุ่มนี้ (ตอบผ่านรายการ) */
  // ⚠️ + สินค้าในแบบฟอร์ม NPD ที่ยังไม่มีแถวงาน = ยังไม่ครบ (ด่านเดียวกับ server · รีวิวรอบ 4)
  const rowsAllDone = (req.items || []).length > 0 && progress.complete
    && !npdUncoveredPairs(req, req.items || []).length;
  /* 🔴 **หัวข้อที่ "ตอบแล้ว" ได้ทางเดียวผ่านจอของตัวเอง ไม่มีปุ่มกลาง** (มติเจ้าของ 24/09 ข้อ 1 · ใบประเมินพื้นที่)
     — ปุ่มกลางไม่รู้จักด่านของใบประเมิน (ขนาด · รูป · แพ็คเกจ) และไม่ปิดนัด · server ปฏิเสธด้วยประโยคเดียวกัน
     (`genericAnswerError`) ⇒ ตัดทั้งปุ่มหลักและเมนูรองที่ถามตัวนี้ แล้วแทนด้วยลิงก์ `answerViaAction` ข้างล่าง */
  const canMarkAnswered = ((!hasItems && !requestUsesDeliveredRows(req)) || rowsAllDone)
    && owner && !answerRequestError(req) && !closure.deptDone && !genericAnswerError(req);
  /* ⭐ **ลิงก์ไปจอตอบของหัวข้อ** (ใบประเมิน → การ์ดส่งผลบนแท็บสรุปส่งผล) — แทนปุ่ม "ตอบแล้ว" ที่ถูกตัดข้างบน
     ⚠️ ไม่มีสิทธิ์กดส่งผล (Planner · หัวหน้าขาย) = **ไม่โชว์** (กติกา ui-visibility) — ลิงก์ที่พาไปเจอปุ่มที่
        ตัวเองกดไม่ได้คือทางตัน · ด่านชุดเดียวกับปุ่มกลางเดิม (ฝ่ายเจ้าของ · ใบยังเดิน · ฝ่ายยังไม่ตอบ) */
  const answerVia = requestAnswerVia(req);
  /* 🐞 **ผู้ขอปิดฝั่งตัวเองไปก่อนได้ผล** (ใบก่อนมติ 24/09 ข้อ 3) — ใบประเมินล็อกทั้งใบ ไม่มีปุ่มส่งผลให้ไปเจอ
     ⇒ ลิงก์จางพร้อมเหตุที่ชี้ "ยังไม่จบ" (ปุ่มที่เปิดใบกลับได้จริง) ไม่ใช่ลิงก์สดที่พาไปทางตัน */
  const answerViaBlocker = answerViaBlockedReason(req);
  const answerViaAction = answerVia?.href && answerVia.canUse(me)
    && owner && !answerRequestError(req) && !closure.deptDone
    ? {
      id: "answer-via",
      label: answerVia.label,
      title: answerVia.hint,
      kind: "open",
      icon: Send,
      ...(answerViaBlocker
        ? { disabled: true, disabledReason: answerViaBlocker, onClick: () => {} }
        : { href: answerVia.href }),
    }
    : null;
  // เหตุที่ปุ่ม "ตอบแล้ว" ของใบ NPD กดไม่ได้ทั้งที่แถวครบ — ข้อความตัวเดียวกับด่านของ server
  const npdAnswerBlocker = owner && !closure.deptDone && !answerRequestError(req)
    && (req.items || []).length > 0 && progress.complete
    ? npdUncoveredError(req, req.items || [])
    : null;
  /* ⭐ ป้ายบนแผงของฝ่าย: สินค้าในแบบฟอร์มที่ยังไม่มีแถวงาน — โชว์ทุกจังหวะ ไม่ใช่เฉพาะตอนแถวครบ (รีวิวรอบ 6):
     แถวที่เหลือรอผู้ขออยู่ / ปุ่มหลักเป็น "แจ้งกำหนดส่ง" ⇒ ปุ่มจางไม่มีที่โผล่ แต่ฝ่ายคือคนเดียวที่ซ่อมได้ */
  const npdRowsNotice = owner && ["acknowledged", "answered"].includes(req.status)
    ? npdUncoveredError(req, req.items || [])
    : null;
  /* ⭐ **"ยังไม่จบ" — ถอนตราปิดที่กดไปแล้ว** (มติผู้ใช้ 2026-08-20) · โผล่เฉพาะตอนมี
     ตราฝั่งใดฝั่งหนึ่งแล้วแต่ยังไม่ครบ · กดได้ทั้งสองฝั่ง (ฝั่งที่กดเปลี่ยนใจ หรือ
     อีกฝั่งที่รู้ว่างานยังไม่จบจริง) — ด่านเดียวกับ server */
  const canReopen = (owner || req._mine) && !reopenRequestError(req, { reason: "x" });
  /* ผลของ "ยังไม่จบ" ต่อเอกสารประเมิน (SU) — บรรทัดในโมดัลข้างล่าง · `null` = ไม่มีอะไรต้องบอก (PR-3 §5.2) */
  const reopenDocumentLine = surveyReopenDocumentLine(req?.surveyDocument, req);
  /* 🔑 ด่านตัวเดียวกับ server — ป้อนเหตุผลปลอมยาวพอเพื่อถามเฉพาะ "ขั้นตอนพร้อมไหม"
     (ท่าเดียวกับ `canReopen` ข้างบน) · ธง `cancelBeforeAckOnly` ของหัวข้ออยู่ในตัวตัดสิน
     ⇒ หน้านี้ไม่ต้องรู้จักชื่อหัวข้อเลย (กติกา ม-34: ห้ามเทียบ req.kind กลางหน้าเปลือก) */
  const canCloseUnassessed = owner && !closeUnassessedError(req, { reason: "x".repeat(10) });
  // บรีฟกลิ่นที่ยังไม่ผูกกลิ่น = ต้องถามผลลัพธ์ก่อนปิด (ผูกแล้วไม่ต้องถามซ้ำ)
  const needsOutcome = requestNeedsOutcome(req.kind) && !req.scentId;
  const outcomeError = outcome ? closeOutcomeError(req, outcome) : null;

  // ── ก้าวของแถว ────────────────────────────────────────────────────────
  // ⚠️ ตรวจด้วย `hopValuesError` ตัวเดียวกับที่ server ใช้ — ไม่เขียนเงื่อนไขซ้ำที่จอ
  // ไม่งั้นสองชั้นจะเลื่อนออกจากกัน แล้วปุ่มที่กดได้จะได้ 400 กลับมา
  // ⚠️ สองด่านคนละชั้น — `hopValuesError` คุมค่าของก้าว · ของสูตรมีด่านของตัวเอง
  // ที่ server ใช้ตัวเดียวกัน (normalizeFormulaDelivery) ⇒ ปุ่มกับ API ไม่เพี้ยนกัน
  // ก้าว `ack` ที่ดันใบจาก `pending` = รับเรื่องทั้งใบ ⇒ ต้องผ่านด่านของใบด้วย (ค-2)
  // ⚠️ **ไม่บังคับวันแล้ว** (มติผู้ใช้ 2026-08-19) — `dueAt` ตรงนี้เป็นวันของ *แถว*
  // ส่วนวันที่รับปากของใบมาจากปุ่ม "แจ้งกำหนดส่ง" ทางเดียว
  const ackPromotesRequest = hopDraft?.hop === "ack" && req?.status === "pending";
  /* ⭐ แท็บ direction ของโมดัลส่งสูตร (ม-157) — ส่งงานแถวที่ยังไม่ส่ง (แท็บแรก = แถวนี้) หรือ "ส่ง direction เพิ่ม" จากแถวที่ส่งแล้ว
     (ก้าวจำลอง `direction` ของจอ · ไม่มีใน ROW_HOPS — ยิง POST /items) */
  const formulaTabs = !!hopDraft && hopDraft.item.lineKind === "product_dev"
    && (hopDraft.hop === "direction" || hopDraft.hop === "ready");
  const extraOffset = hopDraft?.hop === "ready" ? 1 : 0;
  const extraTab = formulaTabs ? (hopDraft.tab || 0) - extraOffset : -1;
  const directionLabel = (i) => `Direction ${(hopDraft?.directionBase || 0) + extraOffset + i + 1}`;
  // ด่านของ direction เพิ่ม — ช่องฟอร์ม (ตัวเดียวกับ server) · รหัสซ้ำกันเองในโมดัล · แผนทะเบียนที่ server จะตีกลับ
  const directionError = (() => {
    if (!formulaTabs || !(hopDraft.extra || []).length) return null;
    const codes = new Set(hopDraft.hop === "ready" ? [String(hopDraft.formula?.code || "").trim().toLowerCase()] : []);
    const oil = isOilScentRow(hopDraft.item);
    for (const [i, draft] of hopDraft.extra.entries()) {
      const { value, error } = normalizeFormulaDelivery({ formula: draft }, { scent: oil });
      if (error) return `${directionLabel(i)}: ${error}`;
      const key = value.code.toLowerCase();
      if (codes.has(key)) return `${directionLabel(i)}: รหัส${producedNoun(hopDraft.item)} ${value.code} ซ้ำกับ direction อื่นในหน้าต่างนี้`;
      codes.add(key);
      // ม-166 — direction เพิ่มของหัวน้ำหอมต้องเป็นกลิ่นตัวใหม่ (รหัสของกลิ่นที่ขอใช้ไม่ได้)
      if (oil) {
        const oilPlan = oilPreviewFor(directionShapeOf(hopDraft.item), value.code).plan;
        if (oilPlan.kind !== "create") return `${directionLabel(i)}: ${oilPlan.error || "ส่ง direction เพิ่มของกลิ่นนี้ไม่ได้"}`;
      }
    }
    if (oil) return null;
    const plan = formulaPreviewFor(directionShapeOf(hopDraft.item)).plan;
    return plan.kind === "create" ? null : (plan.error || "ส่ง direction เพิ่มของกลิ่นนี้ไม่ได้");
  })();
  // ลูกค้าคอนเฟิร์มแถวพัฒนาสูตร — ทะเบียนกับแถวอื่นจะเปลี่ยนอย่างไร (แผนตัวเดียวกับ server · บอกก่อนกด #1223)
  const confirmPreview = hopDraft?.hop === "outcome" && hopDraft.outcome === "confirmed"
    && hopDraft.item.lineKind === "product_dev"
    ? (isOilScentRow(hopDraft.item)
      // ม-166 — แถวหัวน้ำหอมที่ส่งเป็นกลิ่น: กลิ่นลูกตัวอื่นเลิกใช้ · แถวค้างปิด (แผนตัวเดียวกับ server)
      ? oilScentConfirmPlan({
        row: hopDraft.item, items: req?.items || [], scents: registry.scents, customerId: req?.customerId || null,
      })
      : formulaConfirmPlan({
        row: hopDraft.item, items: req?.items || [], formulas: registry.formulas, customerId: req?.customerId || null,
      }))
    : null;
  /* ⭐ ม-164 PR-3 — คอนเฟิร์มแถวพัฒนากลิ่นเกินจำนวนที่ลูกค้าจ่าย = ต้องแนบ SO ที่ซื้อเพิ่มก่อน หรือระบุว่าแถม
     ตัวตัดสินเดียวกับ route (`overPaidAfterConfirm`) ⇒ ไม่ต้องรอ 409 · บอกก่อนกด (#1223) */
  const overPaid = hopDraft && ((hopDraft.hop === "outcome" && hopDraft.outcome === "confirmed"
      && hopDraft.item.lineKind === "scent_dev") || hopDraft.hop === "reconfirm")
    ? overPaidAfterConfirm({ request: req, items: req?.items || [], rowId: hopDraft.item.id })
    : null;
  const hopError = hopDraft
    ? (hopDraft.hop === "direction" ? directionError
      : hopValuesError(hopDraft.hop, hopDraft, { lineKind: hopDraft.item.lineKind })
      // ⚠️ เรียกด่านของ **ใบ** ตัวเดียวกับ server ไม่เขียนเงื่อนไขเองที่นี่
      || (ackPromotesRequest ? acknowledgeRequestError(req) : null)
      || (hopDraft.hop === "ready" && hopDraft.item.lineKind === "product_dev"
        ? normalizeFormulaDelivery(hopDraft, { scent: isOilScentRow(hopDraft.item) }).error || directionError
        : null)
      || (confirmPreview?.kind === "blocked" ? confirmPreview.error : null)
      || (overPaid && !String(hopDraft.freebieReason || "").trim()
        ? "เกินจำนวนที่ลูกค้าจ่าย — ระบุเหตุผลที่แถม หรือแนบใบสั่งขายที่ซื้อเพิ่มก่อน"
        : null))
    : null;
  /* ⭐ **ก้าวส่งงานของพัฒนากลิ่นไม่ใช่กล่องก้าวทั่วไป** (IS-26100001) — server ปฏิเสธก้าวนี้บนรางเสมอ (`reworkHopError`) เพราะกลิ่นต้อง
     เข้าทะเบียนพร้อมการส่ง ⇒ ปุ่ม "ส่งงาน" ที่แถวรอบแก้ (ตารางสรุป · แถบท้ายเธรด) ต้องเปิดโมดัลส่งกลิ่นด้วยแท็บของแถวนั้น
     🐞 เดิมเปิดกล่องเปล่า (ไม่มีฟอร์มกลิ่น) แล้วกดบันทึกได้ error ชี้ปุ่มชื่อเก่า ⇒ แถวรอบแก้ค้าง 11 จาก 13 แถวทั้งระบบ
     ⚠️ ถามด่านตัวเดียวกับ server ไม่เขียนเงื่อนไขซ้ำที่จอ */
  const openHop = (item, hop, outcome = null) => (reworkHopError(item, hop)
    ? openReworkDelivery(item)
    : openHopModal(item, hop, outcome));
  const openReworkDelivery = (item) => {
    const slot = reworkSlotFor(req?.items || [], item?.id);
    if (!slot) {
      setToast({ kind: "error", msg: "รายการนี้ส่งไปแล้วหรือไม่ใช่รอบแก้ที่รอส่ง — โหลดหน้าใหม่" });
      load({ background: true });
      return;
    }
    setDelivery([reworkDeliveryRow(slot)]);
    setDeliveryTab(0);
  };
  const openHopModal = (item, hop, outcome = null) => setHopDraft({
    item,
    hop,
    outcome,
    // ⭐ ส่งของของ "พัฒนาผลิตภัณฑ์" = สูตรเข้าทะเบียนในจังหวะเดียว (P4b)
    // **หมวดกับกลิ่นไม่ถามซ้ำ แต่โชว์เทาไว้** — อยู่บนแถวแล้วและเป็นตัวตนของสูตรพอดี
    formula: formulaDraftFor(item),
    // direction เพิ่มที่ส่งพร้อมแถวนี้ (ม-157) — แท็บที่สองขึ้นไป · `tab` = แท็บที่เปิดอยู่
    extra: [],
    tab: 0,
    directionBase: 0,
    // วันไทย ไม่ใช่วัน UTC — ก่อนเจ็ดโมงเช้า toISOString() ยังให้เมื่อวาน
    at: businessDate(),
    dueAt: "",
    note: "",
    // ผลลัพธ์ของบรรทัดเอกสารการเงิน (B-3) — เติมค่าเดิมกลับมาเมื่อส่งซ้ำหลังแก้
    docNumber: item.docNumber || "",
    docDueDate: item.docDueDate || "",
  });
  /* ⭐ ส่ง direction เพิ่มจากแถวที่ส่งแล้ว (ม-157) — ติดด่าน (ลูกค้าตอบแล้ว/คอนเฟิร์มตัวอื่นแล้ว) = บอกเหตุตอนกด ไม่ซ่อนปุ่ม
     · `directionBase` = จำนวน direction ที่ชุดนี้มีอยู่แล้ว (ป้ายแท็บต่อเลขจากของเดิม) */
  const openDirection = (item) => {
    const blocked = addDirectionError(req, item, req?.items || []);
    if (blocked) { setToast({ kind: "error", msg: blocked }); return; }
    const rootId = item.directionOfItemId || item.id;
    const base = (req?.items || []).filter((i) => i.id === rootId || i.directionOfItemId === rootId).length;
    setHopDraft({
      item, hop: "direction", outcome: null, formula: null,
      extra: [formulaDraftFor(directionShapeOf(item))], tab: 0, directionBase: base,
      at: businessDate(), dueAt: "", note: "", docNumber: "", docDueDate: "",
    });
  };
  const postDirections = (item, extra, okMsg) => call("/items", {
    method: "POST",
    body: JSON.stringify({ anchorItemId: item.id, formulas: extra }),
  }, okMsg);
  const submitHop = async () => {
    const { item, hop, outcome } = hopDraft;
    const extra = hopDraft.extra || [];
    if (hop === "direction") {
      const done = await postDirections(item, extra, `ส่ง direction เพิ่ม ${extra.length} รายการ · ${producedNoun(item)}เข้าทะเบียนแล้ว (กำลังพัฒนา)`);
      if (done) { setHopDraft(null); refreshFormulas(); if (isOilScentRow(item)) refreshScents(); }
      return;
    }
    const withExtra = hop === "ready" && item.lineKind === "product_dev" && extra.length > 0;
    const ok = await call(`/items/${item.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        hop,
        // ก้าวส่งไม่ส่งวัน (ม-92) — server ประทับวันไทยของวันที่กดให้เอง
        ...(["ready", "unready"].includes(hop) ? {} : { at: hopDraft.at }),
        ...(hop === "ack" ? { dueAt: hopDraft.dueAt || null } : {}),
        // ⚠️ ส่งทั้งก้อน — ลูกค้า/กลิ่น/หมวดที่ติดมาด้วยถูก server ทิ้ง แล้วยกจากแถวเอง
        ...(hop === "ready" && item.lineKind === "product_dev"
          ? { formula: hopDraft.formula } : {}),
        // เลขที่เอกสาร + วันครบกำหนดของบรรทัดเอกสารการเงิน (B-3)
        ...(hop === "ready" && item.lineKind === "billing_doc" ? {
          docNumber: hopDraft.docNumber,
          docDueDate: hopDraft.docDueDate || null,
        } : {}),
        ...(hop === "outcome" ? { outcome, note: hopDraft.note } : {}),
        // ม-164 PR-3 — คอนเฟิร์มเกินที่จ่าย = ของแถม (ส่งเฉพาะตอนเกิน · server ตีกลับถ้ายังไม่เกิน)
        ...(overPaid && String(hopDraft.freebieReason || "").trim() ? { freebieReason: hopDraft.freebieReason } : {}),
        // 🐞 ปฏิเสธต้องส่งเหตุผล — เดิมลืมสาขานี้ โมดัลกดบันทึกแล้วโดน 400
        // "ต้องบอกเหตุผลที่ปฏิเสธ" ทั้งที่กรอกแล้ว (เจอตอนกดจริงจากตาราง ม-94)
        ...(["refuse", "unready", "reconfirm", "freebie"].includes(hop) ? { note: hopDraft.note } : {}),
      }),
    }, withExtra ? null : outcome === "revise"
      // บอกผลข้างเคียงที่มองไม่เห็นตอนกด — แถวใหม่ถูกสร้างให้เอง
      ? "บันทึกแล้ว · เปิดรายการใหม่สำหรับรอบแก้ให้แล้ว"
      : hop === "unready"
        // ก้าวถอยจบแล้วยังมีงานเหลือ — ไม่บอกว่าต้องกลับมากดส่งเอง คนจะนึกว่าจบ
        ? 'ดึงกลับแล้ว · รายการกลับไปขั้น "กำลังทำ" — แก้ไฟล์แล้วกด "ส่งงาน" อีกครั้ง'
        : hop === "reconfirm"
          ? 'เปลี่ยนเป็นคอนเฟิร์มแล้ว · รายการไปรอ RD ใส่ราคา'
          : `บันทึก "${hopLabel(hop, outcome)}" แล้ว`);
    /* ⭐ direction ที่เหลือยิงต่อหลังแถวแรกส่งสำเร็จ (แถวแรกต้องส่งก่อน — ด่านของเส้น direction) · ล้ม = แถวแรกส่งแล้วจริง
       ⇒ โมดัลกลายเป็น "ส่ง direction เพิ่ม" ค้างของที่กรอกไว้ให้กดใหม่ ไม่ใช่ปิดทิ้ง */
    if (ok && withExtra) {
      const more = await postDirections(item, extra, `ส่งงาน ${extra.length + 1} direction · ${producedNoun(item)}เข้าทะเบียนแล้ว (กำลังพัฒนา)`);
      refreshFormulas();
      if (isOilScentRow(item)) refreshScents();
      if (!more) {
        setHopDraft({ ...hopDraft, hop: "direction", formula: null, tab: 0, directionBase: 1 });
        return;
      }
    }
    if (ok) {
      setHopDraft(null);
      if (item.lineKind === "product_dev" && (hop === "ready" || outcome === "confirmed")) {
        refreshFormulas();
        if (isOilScentRow(item)) refreshScents();
      }
    }
  };

  // ── รวบส่งของหลายแถว (พัฒนาสูตร) ────────────────────────────────────────
  // ⚠️ แต่ละแถวเป็น **อิสระต่อกันจริง** (สูตรคนละตัว คนละ identity) ⇒ ยิงทีละแถว
  // แล้วรายงานรายแถวได้ ไม่ต้องมี endpoint รวบใหม่ · แถวที่สำเร็จแล้วหลุดจากโมดัล
  // แถวที่พังค้างไว้พร้อมข้อความ — กดส่งซ้ำได้โดยไม่ยิงซ้ำของที่สำเร็จไปแล้ว
  const bulkReadyBlocker = (() => {
    if (!bulkReady) return null;
    for (let i = 0; i < bulkReady.rows.length; i += 1) {
      const row = bulkReady.rows[i];
      const bad = normalizeFormulaDelivery(row, { scent: isOilScentRow(row.item) }).error;
      if (bad) return `${itemText(row.item)}: ${bad}`;
    }
    return hopValuesError("ready", { at: bulkReady.at });
  })();
  const submitBulkReady = async () => {
    setSaving(true);
    const failed = [];
    // คำเตือนของแถวที่ส่งสำเร็จ (ผูกสูตรเดิม = ฟอร์มไม่ได้ใช้) — ต้องถึงตาคน ไม่ใช่ขึ้นเขียวว่า "สูตรเข้าทะเบียนแล้ว" (รีวิว ม-147)
    const warnings = [];
    let sent = 0;
    try {
      for (const row of bulkReady.rows) {
        try {
          const res = await apiFetch(`/api/sa/requests/${id}/items/${row.item.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              // ไม่ส่งวัน (ม-92) — server ประทับวันไทยของวันที่กดให้ทุกแถว
              hop: "ready",
              formula: row.formula,
            }),
          });
          const d = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(d.error || "ส่งไม่สำเร็จ");
          sent += 1;
          const warning = responseWarningText(d);
          if (warning) warnings.push(`${itemText(row.item)}: ${warning}`);
        } catch (e) { failed.push({ ...row, error: e.message }); }
      }
    } finally { setSaving(false); }
    await load();
    if (sent) { refreshFormulas(); if (bulkReady.rows.some((r) => isOilScentRow(r.item))) refreshScents(); }
    if (failed.length) {
      setBulkReady({ ...bulkReady, rows: failed });
      setToast({
        kind: "error",
        msg: [`ส่งแล้ว ${sent} รายการ · ติด ${failed.length} รายการ — แก้แล้วกดส่งซ้ำได้`, ...warnings].join(" · "),
        ...(warnings.length ? { duration: RESPONSE_WARNING_TOAST.duration } : {}),
      });
    } else if (warnings.length) {
      setBulkReady(null);
      setToast({
        kind: "error", msg: `ส่งงาน ${sent} รายการแล้ว · ${warnings.join(" · ")}`, duration: RESPONSE_WARNING_TOAST.duration,
      });
    } else {
      setBulkReady(null);
      setToast({ kind: "success", msg: `ส่งงาน ${sent} รายการ — เข้าทะเบียนแล้ว` });
    }
  };

  // ปุ่มส่งปิดด้วยกติกาเดียวกับที่ช่องเตือน — ฟอร์มไม่คิดกฎเอง (บทเรียนเดิม:
  // หน้าจอคำนวณเงื่อนไขเองแล้วเพี้ยนจาก server จนปุ่มกดได้แต่ได้ 400 กลับมา)
  /* ⭐ ม-148 — **ถามด่านตัวเดียวกับ server** (`normalizeDeliveryRows`) แทนด่านย่อยที่เขียนเองสามข้อ ·
     ช่องที่เพิ่มรอบนี้ (ส่งเป็นอะไร · หมวด · ฟอร์มสูตร · รหัสสูตรซ้ำ) จึงตรงกับ API โดยโครงสร้าง
     ⚠️ ป้ายต้องตรงกับ **แท็บ** ที่คนเห็น (`labelOf`) ไม่งั้นข้อความบอกว่าใบไหนพังแล้วหาแท็บไม่เจอ
     ⚠️ ทะเบียนหมวดยังโหลดไม่เสร็จ (ว่าง) = ด่านตรวจได้แค่รูปแบบ/กลุ่ม — server ตรวจครบอีกชั้น */
  const deliveryBlocker = (() => {
    if (!delivery) return null;
    return normalizeDeliveryRows(deliveryPayload(delivery), {
      existingCodes: allScents.map((s) => s.code).filter(Boolean),
      existingFormulaCodes: registry.formulas.map((f) => f.code).filter(Boolean),
      productTypes,
      briefs: req.briefs || [],
      items: req.items || [],
      today: businessDate(),
      labelOf: (row, i) => deliveryRowLabel(delivery[i] || row, i),
    }).error;
  })();

  /* ⭐ ม-165 — กระทบยอดใบสั่งขาย (ยืนยัน x / y ตัวเดียวกับด่านปิด) ย้ายไปนับใน `lib/requests/devSummary.js` ของการ์ด
     "สรุปใบนี้" ของพัฒนากลิ่นแล้ว · เปลือกไม่ประกอบข้อความกระทบยอดเองอีก (เดิม `reconcileProps` ส่งให้ทั้ง KindPanel/KindDetail
     แต่มีแค่ `ScentPanel` ที่กิน) */

  // ⭐ บอกปลายทางตอนกำลังจะพิมพ์ — "ใครกำลังถือขั้นนี้อยู่" เปลี่ยนว่าคนจะพิมพ์อะไร
  // (มติผู้ใช้: ฝั่งที่ไม่ใช่ตาตัวเองต้องพิมพ์ได้ทันทีตรงนั้น ไม่ใช่ปุ่มที่เด้งไปที่อื่น)
  // ⚠️ อ่านจากสถานะจริงของใบ ไม่ใช่เดาจาก role ของคนดู — ใบที่ยังไม่ส่งไม่มีใครรออยู่
  const composeHint = (() => {
    if (req.status === "draft") return "ยังไม่ได้ส่ง — ข้อความนี้จะยังไม่แจ้งเตือนใคร";
    if (["closed", "cancelled"].includes(req.status)) return null;
    return req._mine
      ? `จะแจ้งเตือนถึง ${req.dept} ที่ถือเรื่องนี้อยู่`
      : `จะแจ้งเตือนถึง ${req.requestedByName || "ผู้เปิดคำร้อง"}`;
  })();

  const confirmCopy = () => {
    if (!confirm) return {};
    if (confirm.kind === "submit") {
      /* ⭐ **โมดัลบอกผลลัพธ์ของการส่ง** (S4 C-3b) — หัวข้อที่ล็อกวิธีทันทีหลังส่ง (ทะเบียน `variantLockAfterSubmit` ·
         ไม่เทียบชื่อหัวข้อ) บอกวิธีที่กำลังจะยื่นต่อท้ายขอบเขต ("3 พื้นที่ · ประเมินจากแบบ → TS")
         · ประโยค "หลังส่งแล้วเปลี่ยน…ได้ที่ฝ่ายบริการ" ขึ้นเฉพาะตอนสวิตช์เปิด (`drawingMethodEnabled === true` ตรงตัว) —
           สวิตช์ปิด = ไม่มีใครเปลี่ยนวิธีได้ ประโยคนั้นจะไม่จริง
         ⚠️ หัวข้ออื่นได้สองประโยคเดิมทุกตัวอักษร (O12) */
      const variantLocks = requestVariantLockAfterSubmit(req.kind);
      /* ⭐ **ประโยคของ S4 ขึ้นบรรทัดของตัวเอง** (UAT S4 รอบ 4 ข้อ 13b) — ต่อท้ายด้วย " · " แล้วประโยคเดิมขาดกลาง
         "ไม่|ได้" ที่ 375px · `\n` เพราะรายละเอียดของกล่องยืนยันเป็น `pre-line` (`.confirm-dialog-detail`)
         ⚠️ หัวข้ออื่นได้ประโยคเดิมทุกตัวอักษร (O12) — ไม่มีบรรทัดที่สอง */
      const switchNote = variantLocks && req.drawingMethodEnabled === true
        ? `\nหลังส่งแล้วเปลี่ยน${requestVariantFieldLabel(req.kind)}ได้ที่ฝ่ายบริการ (หัวหน้า TS)`
        : "";
      return {
        title: "ส่งคำร้อง",
        /* ⭐ **ถามตัวเดียวกับที่เธรดใช้เล่า** (`submitScope`) — ของเดิมนับเองตรงนี้เป็น
           `surveyZones || items` แล้วต่อหน่วยจากทะเบียน (`lineNoun`) ⇒ ใบพัฒนากลิ่น
           ซึ่ง `hasItems: false` (RD สร้างแถวเองตอนส่งงาน) ขึ้น **"0 กลิ่น → RD"
           ทุกใบ** ทั้งที่บรีฟกรอกครบแล้ว ซึ่งอ่านเหมือนข้อมูลหาย · เธรดของใบเดียวกัน
           พูดถูกมาตลอด เพราะมันถามฟังก์ชันนี้ (ผู้ใช้เจอเอง 2026-09-03)
           ⚠️ หน่วยอยู่ในประโยคที่ได้มาแล้ว อย่าต่อ `requestLineNoun` ท้ายอีก */
        description: variantLocks
          ? `${submitScope(req)} · ${requestVariantLabel(req)} → ${req.dept}`
          : `${submitScope(req)} → ${req.dept}`,
        detail: `ระบบจะออกเลขที่และแจ้งฝ่ายปลายทางทันที — หลังส่งแล้วลบใบไม่ได้${switchNote}`,
        confirmLabel: "ส่งคำร้อง",
      };
    }
    /* ⭐ **รับเรื่องต้องมีโมดัลบอกผลลัพธ์** — กติกาเดียวกับทุกการอนุมัติในระบบ ·
       ยิ่งจำเป็นหลังแยกก้าว: คนกดต้องรู้ว่ากดแล้วใบ **ยังไม่มีวันกำหนดส่ง** และ
       ต้องกลับมากด "แจ้งกำหนดส่ง" อีกที ไม่งั้นจะเข้าใจว่าจบแล้ว
       ⭐ ข้อความย้ายไป `lib/requests/acknowledgeConfirm.js` (มติเจ้าของ 23/09) — การ์ดคำร้องบน
          หน้าจัดคิวกดรับเรื่องได้ด้วย ⇒ สองปุ่มต้องบอกผลชุดเดียวกัน (ตัวอักษรเดิม · เทสต์ล็อกไว้) */
    if (confirm.kind === "acknowledge") return acknowledgeConfirmCopy(req);
    /* ⭐ ออกเลขที่เอกสารย้อนหลัง — ใบที่รับเรื่องไปก่อน mig 0271 ยังไม่มีเลข
       ⚠️ ต้องบอกให้ชัดว่า **เลขใช้วันที่รับเรื่องของใบ ไม่ใช่วันนี้** และแก้ไม่ได้
       (เลขที่พิมพ์ลงกระดาษไปแล้วต้องตามกลับมาที่ใบเดิมได้เสมอ) */
    if (confirm.kind === "pdr-ref") {
      return {
        title: "ออกเลขที่เอกสาร PDR",
        description: req.docNo || "",
        detail: `เลขจะใช้วันที่รับเรื่องของใบนี้ (${fmtDate(req.acknowledgedAt)})`
          + " ไม่ใช่วันที่กดปุ่ม · ออกแล้วแก้ไม่ได้ และจะขึ้นบนหัวเอกสารทันที",
        confirmLabel: "ออกเลข",
      };
    }
    if (confirm.kind === "answer") {
      /* ⭐ **ผู้ขอปิดฝั่งตัวเองไปก่อนแล้ว = ปุ่มนี้คือการปิดเรื่องจริง ๆ** (มติผู้ใช้
         2026-08-28) — ตราครบสองฝั่งเมื่อไรใบจบถาวร ⇒ โมดัลต้องพูดแบบเดียวกับฝั่งผู้ขอ
         ที่กดทีหลัง (สาขา `deptPending` ของ `close` ข้างล่าง) ไม่ใช่ยืนยันว่า "ยังไม่จบ"
         🐞 ของเดิมบอกว่า "ใบยังไม่จบจนกว่าผู้ขอจะกดปิดเรื่องด้วย" ทั้งที่ผู้ขอกดไปแล้ว
         ⇒ ฝ่ายกดโดยคิดว่ายังถอนได้ แต่ใบปิดถาวรทันที */
      const requesterDone = closure.requesterDone;
      return {
        title: requesterDone ? "ปิดเรื่อง" : "ทำเครื่องหมายว่าตอบแล้ว",
        description: req.docNo || "",
        /* ⭐ ปิดสองฝั่ง (มติผู้ใช้ 2026-08-20) — โมดัลต้องบอกว่ากดแล้วใบ **ยังไม่จบ**
           ไม่งั้นฝ่ายเข้าใจว่าจบแล้วและเลิกตามงาน */
        detail: ((req.items || []).length
          ? "รายการในใบจบครบแล้ว — ยืนยันว่าฝั่งฝ่ายตอบครบ (ใช้เมื่อเคยกด \"ยังไม่จบ\" แล้วไม่มีงานเพิ่ม)"
          : "ชนิดนี้ไม่มีรายการให้ระบบนับ — ผู้ตอบเป็นคนบอกเองว่าตอบครบแล้ว")
          + (requesterDone
            ? `\n${requestSideText(req, "requester", "ปิดฝั่งตัวเองแล้ว")} — กดปุ่มนี้คือใบจบถาวร เปิดกลับไม่ได้`
            : `\nใบยังไม่จบจนกว่า${requestSideLabel(req, "requester")}จะกด "ปิดเรื่อง" ด้วย`
              /* ⚠️ ใบมีแถว: คำถามในเธรดไม่ถอนตรา (`replyClearsClosure` ถอนเฉพาะใบไม่มีแถว) — ถอนด้วยงานเพิ่ม
                 หรือปุ่ม "ยังไม่จบ" · บอกผิดทาง = ฝ่ายรอให้ใบเด้งกลับทั้งที่มันไม่เด้ง (รีวิว ม-144 รอบ 3) */
              /* ⚠️ ใบ "ตอบแล้ว" เดินก้าวรายแถวไม่ได้ (ลูกค้าขอแก้ไม่ได้) · ใบรายการของผู้ขอเพิ่มแถวไม่ได้หลังรับเรื่อง
                 ⇒ บอกเฉพาะทางที่มีจริง: งานเพิ่มมีได้แค่ใบที่ฝ่ายสร้างแถวเอง (รีวิวรอบ 4) */
              + (!(req.items || []).length
                ? " · ถ้ามีคนถามกลับในเธรด เครื่องหมายนี้จะถูกถอนเองแล้วใบกลับมาที่คุณ"
                /* ใบ "ตอบแล้ว" ส่งรายการใหม่จากจอไม่ได้ (ปุ่มส่งงานเปิดเฉพาะใบที่ยังเดิน) · NPD เพิ่มงานได้ทางเดียวคือ
                   เพิ่มสินค้าในแบบฟอร์ม PDR (รีวิวรอบ 5) */
                : requestUsesDeliveredRows(req) && requestPdrRowsPickScent(req)
                  ? " · ถ้าเพิ่มสินค้าในแบบฟอร์ม PDR หรือมีคนกด \"ยังไม่จบ\" เครื่องหมายนี้จะถูกถอนแล้วใบกลับมาที่คุณ"
                  : " · ถ้ามีคนกด \"ยังไม่จบ\" เครื่องหมายนี้จะถูกถอนแล้วใบกลับมาที่คุณ")),
        confirmLabel: requesterDone ? "ปิดเรื่อง" : "ตอบแล้ว",
      };
    }
    if (confirm.kind === "close") {
      /* ⭐ ปิดสองฝั่ง (มติผู้ใช้ 2026-08-20) — บอกตรง ๆ ว่าใบจะจบเลยไหม หรือยังต้องรอ
         ฝ่ายกด "ตอบแล้ว" ก่อน · และครบสองฝั่งแล้วเปิดกลับไม่ได้ */
      const deptPending = !closure.deptDone;
      return {
        title: "ปิดเรื่อง",
        description: req.docNo || "",
        detail: (hasItems
          ? "ราคาที่ตอบแล้วยังอยู่ในทะเบียนวัสดุตามเดิม — ปิดเรื่องแค่บอกว่างานนี้จบ"
          : "ปิดเรื่องแล้วยังอ่านย้อนหลังได้ตามเดิม — แค่บอกว่างานนี้จบ")
          + (deptPending
            /* ⚠️ ไม่อ้างชื่อปุ่ม "ตอบแล้ว" แล้ว (ม-145) — พอผู้ขอปิดก่อน ปุ่มของฝ่ายเปลี่ยน
               คำเป็น "ปิดเรื่อง" (มติ 2026-08-28) ⇒ ชื่อปุ่มในประโยคนี้จะไม่ตรงกับที่ฝ่ายเห็น */
            ? `\nนี่คือการปิดฝั่งคุณเท่านั้น — ใบยังไม่จบจนกว่า ${requestSideText(req, "dept", "จะกดปิดฝั่งของตัวเองด้วย")}`
            : "\nอีกฝั่งกดแล้ว — กดปุ่มนี้คือใบจบถาวร เปิดกลับไม่ได้"),
        confirmLabel: "ปิดเรื่อง",
      };
    }
    /* ด่านเดียวกับ API (`deleteRequestError`) — ร่างที่ถูกตีกลับถือเลข RQ แล้ว (`submittedAt`) ⇒ "ยังไม่ถูกส่ง" ไม่จริง
       และ server ตอบ 409 (UAT S4 รอบ 4 T09: ฟอร์มแก้บอก "ส่งแล้ว" แต่ปุ่มนี้บอก "ยังไม่ส่ง" ในหน้าเดียว) */
    if (!deleteRequestError(req)) {
      return {
        title: "ลบคำร้องร่าง",
        description: "คำร้องนี้ยังไม่ถูกส่ง จึงลบทิ้งได้",
        confirmLabel: "ลบคำร้อง",
      };
    }
    // ใบที่ส่งแล้ว = ทาง admin เท่านั้น · กฎธุรกิจจะบล็อกก่อน แล้ว deleteWithForce
    // จะแสดงพรีวิวของที่จะโดนลบพ่วงอีกชั้น ที่นี่จึงบอกแค่ว่ากำลังจะทำอะไร
    return {
      title: "ลบคำร้องที่ส่งแล้ว",
      description: `${req.docNo || id} · สถานะ ${requestStatusView(req).label}`,
      detail: "คำร้องที่ออกเลขแล้วถือเป็นหลักฐาน — ปกติควรใช้ \"ยกเลิกคำร้อง\" แทน"
        + " · ระบบจะแสดงรายการที่จะถูกลบพ่วงให้ยืนยันอีกครั้ง",
      confirmLabel: "ดำเนินการต่อ",
    };
  };

  const runConfirm = async () => {
    if (confirm.kind === "delete") {
      // ลบตามปกติก่อน · ถูกกฎธุรกิจบล็อกและเป็น admin → ดึงพรีวิว (?dryRun=1) มาแสดง
      // ว่าจะลบอะไรพ่วง แล้วถามยืนยันก่อนยิง ?force=1 (แพตเทิร์นเดียวกับทะเบียน
      // กลิ่น/สูตร/ดีล — ห้ามเขียนกลไกใหม่ ดู lib/forceDeleteClient.js)
      setSaving(true);
      try {
        const result = await deleteWithForce(`/api/sa/requests/${id}`, { isAdmin });
        if (result.cancelled) { setConfirm(null); return; }
        setToast({
          kind: "success",
          msg: result.forced ? "บังคับลบคำร้องแล้ว" : "ลบร่างคำร้องแล้ว",
        });
        window.location.href = "/requests?tab=mine";
      } catch (e) {
        setToast({ kind: "error", msg: e.message });
      } finally {
        setSaving(false);
      }
      return;
    }
    const labels = {
      submit: "ส่งคำร้องแล้ว", acknowledge: "รับเรื่องแล้ว",
      // ⭐ ข้อความหลังกดต้องตรงกับสิ่งที่เพิ่งเกิด — ตราครบสองฝั่ง = ใบจบ ไม่ใช่ "ตอบแล้ว"
      answer: closure.requesterDone ? "ปิดเรื่องแล้ว · ครบสองฝั่ง" : "บันทึกว่าตอบแล้ว",
      close: closure.deptDone ? "ปิดเรื่องแล้ว · ครบสองฝั่ง" : "ปิดเรื่องแล้ว",
      "pdr-ref": "ออกเลขที่เอกสารแล้ว",
    };
    const ok = await call("", {
      method: "PATCH",
      body: JSON.stringify({
        action: confirm.kind,
        // ⚠️ ส่งเฉพาะก้าวรับเรื่อง และเฉพาะที่มีอะไรให้ส่งจริง — action อื่นไม่ควรมี
        // คีย์นี้ติดไปด้วย (server จะเมินอยู่แล้ว แต่ payload ที่พูดเกินจริงอ่านยาก)
        ...(confirm.kind === "acknowledge" && ackSigners ? { pdrSigners: ackSigners } : {}),
      }),
    }, labels[confirm.kind]);
    if (ok) { setConfirm(null); setAckSigners(null); }
  };

  // ⭐ ตรรกะการประกอบรางอยู่ที่ lib — เทสต์ครอบได้ (บั๊กป้ายซ้ำ/ไฮไลต์ผิดขั้นเกิดตอน
  // มันฝังอยู่ใน JSX ซึ่ง CI มองไม่เห็น)
  /* งานโต๊ะที่ด่านส่งผลผ่านครบ = ขั้น 5 "ส่งผล" เหมือนไทม์ไลน์ของหน้าเดียวกัน (ตัวตัดสินเดียวกับการ์ดควบคุม · S2b แก้หลังตรวจจอ
     head-rc-r2-22 — เดิมโหมดแก้ชี้ขั้น 4 ขณะไทม์ไลน์ชี้ขั้น 5) · ใบอื่น = `false` รางเดิมทุกขั้น */
  const { steps: railSteps, index: workflowIndex } = requestRailSteps(req, {
    hasItems, deskReady: deskJob && surveyRequestDeskReady(req, { today }),
  });
  /* งานโต๊ะ: ชื่อขั้นเป็นชุดของงานประเมินจากแบบ (ส่งคำร้อง → รับเรื่อง → รับปากวันส่งผล → ประเมินจากแบบ → ส่งผล → ปิดเรื่อง)
     ชุดเดียวกับรางบนใบประเมิน · เปลี่ยนแค่คำ — ลำดับ รหัสขั้น และตัวชี้ขั้นปัจจุบันไม่ขยับ */
  const railShown = deskJob ? surveyDeskRailSteps(railSteps) : railSteps;
  const workflowSteps = workflowStepsFromIndex(railShown, workflowIndex, req.status === "cancelled");

  /* ⭐ **แผงจัดการคือศูนย์กลางการควบคุม — เปิดโหมดแก้แล้วแผงต้องเปลี่ยนตาม**
     (มติผู้ใช้ 2026-08-09) · ระหว่างแก้แบบฟอร์ม PDR ปุ่มของทั้งใบ (ส่ง/ลบ/แก้ข้อมูล)
     ต้องหลบไป เหลือแค่ "บันทึกแบบฟอร์ม / ยกเลิก" ซึ่งเป็นสองทางเดียวที่ออกจากโหมดนี้ได้
     ⚠️ ปล่อยให้ปุ่มอื่นค้างไว้ = กด "ส่งคำร้อง" ระหว่างที่ยังไม่บันทึกฟอร์ม แล้วของที่
     พิมพ์ค้างหายเงียบ ๆ */
  const editing = !!editDraft;
  const cancelEdit = () => setEditDraft(null);

  const primaryAction = editing
    ? {
      id: "edit-save",
      label: "บันทึกการแก้ไข",
      kind: "save",
      icon: Check,
      /* ⚠️ **สอง action คนละด่าน จึงยิงสองครั้ง** — API เป็น action-based และ
         `update`/`pdr` มีด่านสิทธิ์คนละชุด (สลับมือคนละจังหวะ) การยุบเป็นครั้งเดียว
         = ต้องเขียนด่านชุดที่สามที่ต้องคอยให้ตรงกับสองชุดเดิมตลอดไป
         ⚠️ ยิงหัวใบก่อน แล้วค่อยแบบฟอร์ม — หัวใบล้ม (เช่นลืมเหตุผลด่วน) ต้องหยุด
         ทันทีโดยที่แบบฟอร์มยังไม่ถูกเขียน ไม่ใช่บันทึกครึ่งเดียวแล้วบอกว่าพลาด */
      onClick: async () => {
        /* ⭐ ด่านแถวงานของ NPD ถามก่อนเขียนอะไร (ตัววางแผนตัวเดียวกับ server · ม-144) — แบบฟอร์มจะทิ้งสินค้าที่
           ส่งสูตร/มีผลลูกค้าแล้ว = ก้าว `pdr` โดน 409 **หลัง** หัวใบบันทึกไปแล้ว ⇒ บันทึกครึ่งเดียว (รีวิว ม-144) */
        if (pdrEditableInDraft && requestUsesDeliveredRows(req) && requestPdrRowsPickScent(req)
            && ["acknowledged", "answered"].includes(req.status)) {
          /* ⚠️ **อ่านใบสดก่อนตัดสิน ไม่ใช้ `req` ของตอนเปิดหน้า** (รีวิว ม-144 รอบ 3) — ไฟล์บนแถวอัป/ลบได้จาก
             กล่องไฟล์ของแถวและโมดัลส่งงาน (กดยกเลิก) โดยจอไม่โหลดใบใหม่ · ใช้ `_hasFiles` ค้าง = ไฟล์ที่เพิ่งอัป
             หลุดด่านแล้วบันทึกครึ่งเดียว · ไฟล์ที่ลบไปแล้วยังบล็อกจนต้อง F5 (ร่างที่พิมพ์หาย) */
          /* ⚠️ ล็อกปุ่ม/ฟอร์มระหว่างอ่าน (รีวิวรอบ 4) — ของเดิมเข้า `call()` ทันทีซึ่งตั้ง `saving` ในคลิก · รอ GET
             โดยไม่ล็อก = กดบันทึกซ้ำได้ (ยิงสองชุด · แถวสินค้าซ้ำ) และกด "ยกเลิกการแก้" แล้วของที่ยกเลิกยังถูกบันทึก
             ปลดใน finally แล้ว `call()` ตั้งกลับทันทีในจังหวะเดียวกัน ⇒ ปุ่มไม่มีช่วงกดได้ */
          setSaving(true);
          let fresh;
          try {
            const res = await apiFetch(`/api/sa/requests/${id}`, { cache: "no-store" });
            fresh = await res.json().catch(() => null);
            if (!res.ok) throw new Error(fresh?.error || "โหลดคำร้องไม่สำเร็จ");
          } catch (e) {
            setToast({ kind: "error", msg: e.message });
            return;
          } finally {
            setSaving(false);
          }
          // ด่านชุดเดียวกับ server: แถวที่ส่งแล้ว · แถวที่มีไฟล์แนบ (`_hasFiles` จาก findRequest) · เจ้าของกลิ่นของคู่ใหม่
          const plan = planNpdWorkRows({
            targets: editDraft.pdrTargets,
            items: fresh.items,
            rowsWithFiles: new Set((fresh.items || []).filter((i) => i._hasFiles).map((i) => i.id)),
          });
          const scentError = registry.scents.length
            ? npdWorkRowsScentError(plan, editDraft.pdrTargets, registry.scents, {
              customerId: fresh.customerId, skipMissing: true,
            })
            : null;
          const rowsError = npdWorkRowsError(plan) || scentError;
          if (rowsError) {
            if (scentError) refreshScents();
            setReq(fresh); // ให้แถวบนจอตรงกับเหตุที่บอก (เช่นแถวที่อีกคนเพิ่งส่งสูตร) · ร่างที่แก้ค้างอยู่ครบ
            setToast({ kind: "error", msg: rowsError });
            return;
          }
        }
        if (canEditInfo) {
          /* ⚠️ บรรทัดถูกล็อก (รับเรื่องแล้ว) = **ไม่ส่ง `items` ไปเลย** — server ถือว่าไม่แตะบรรทัด ·
             🐞 เดิมส่งแถวกลับทุกครั้ง แล้วแถวที่เดินก้าวไปแล้ว (ส่งสูตรแล้ว · ลูกค้าขอแก้ = แถวซ้ำ
             หมวด × กลิ่น) ทำให้แก้แค่ชื่อเรื่องก็โดนตีกลับทั้งใบ (ผลรีวิวก่อน merge 2026-09-11) */
          /* ⚠️ ไฟล์ไม่ไปกับ body — `files` / `requiredFiles` เป็นตะกร้าของโหมดสร้าง (File serialize เป็น {} เปล่า)
             · โหมดแก้อัปไฟล์ทันทีผ่านแผงไฟล์แนบของใบ (S4 C-1) */
          const { items: draftItems, files: _files, requiredFiles: _requiredFiles, ...draftRest } = editDraft;
          const ok = await call("", {
            method: "PATCH",
            body: JSON.stringify({
              action: "update", ...draftRest, ...(lineEditBlocker ? {} : { items: draftItems }),
            }),
          }, pdrEditableInDraft ? null : "แก้ข้อมูลคำร้องแล้ว");
          if (!ok) return;
        }
        if (pdrEditableInDraft) {
          const ok = await call("", {
            method: "PATCH",
            body: JSON.stringify({
              action: "pdr",
              pdr: editDraft.pdr,
              briefs: editDraft.briefs,
              pdrTargets: editDraft.pdrTargets,
            }),
          }, "บันทึกการแก้ไขแล้ว");
          if (!ok) return;
        }
        cancelEdit();
      },
    }
    : req._mine && req.status === "draft"
    ? {
      id: "submit",
      label: "ส่งคำร้อง",
      kind: "submit",
      icon: Send,
      /* ⭐ **ด่านที่ server จะปฏิเสธ ต้องถามก่อนเปิดโมดัล** (กติกา `GatedAction`:
         ปุ่มโชว์เสมอ บอกเหตุตอนกด) — ของเดิมเปิดโมดัลยืนยันไปก่อน แล้วค่อยโดน 409
         กลับมาเป็น toast **ใต้โมดัลที่ยังค้างอยู่** ⇒ คนกดอ่านไม่เจอ และโมดัลก็ยัง
         เชิญให้กดยืนยันซ้ำอยู่อย่างนั้น (ผู้ใช้เจอเอง 2026-09-03)
         ⚠️ ถามด้วย **ฟังก์ชันตัวเดียวกับ route** (`scentBriefNameError`) ไม่ใช่
         เงื่อนไขที่คิดขึ้นเองตรงนี้ — คอมเมนต์ใน `PdrForm` เขียนไว้ตั้งแต่แรกแล้วว่า
         "ด่านจริงอยู่ที่ API ตัวเดียวกับที่หน้าจอถาม" แต่หน้าจอไม่เคยถาม
         ⚠️ ด่านฝั่ง server ยังอยู่ครบ — อันนี้เป็นชั้นบอกทาง ไม่ใช่ชั้นกัน */
      onClick: () => {
        /* ⭐ ด่านรูปทรงของใบ (รวม "สินค้าทุกแถวต้องเลือกกลิ่น" ของพัฒนาสูตร NPD) —
           ฟังก์ชันตัวเดียวกับที่ route ใช้ตัดสิน 409 · ไม่ถามก่อน = โมดัลเปิดแล้วค่อยโดน
           ตีกลับเป็น toast ใต้โมดัล (บทเรียน 2026-09-03 ข้างบน) */
        const shapeError = submitRequestError(req, req.items || []);
        /* ⭐ ไฟล์บังคับ + วันรับผล ของรูปแบบที่มีวันเดียว (ประเมินจากแบบ · S4 C-3) — ฟังก์ชันตัวเดียวกับ route ส่งคำร้อง
           ⇒ toast กับ 409 พูดประโยครวมเดียวกัน · จำนวนไฟล์ยังไม่รู้ (`null`) = ข้ามส่วนไฟล์ ให้ server ตัดสิน */
        /* ⭐ ม-167 — ข้อมูลลูกค้าของ IFRA / MSDS ต้องครบก่อนส่ง (ชื่อ/ที่อยู่อังกฤษ + เบอร์) · ประโยคเดียวกับ route (`docCustomerSubmitError`)
           อ่านทะเบียนลูกค้าไม่ได้ (`docCustomerUnknown`) = ข้าม ให้ server ตัดสิน */
        const customerError = requestLineShape(req) === "document" && requestNeedsDocCustomer(req.items || [])
          && !req.docCustomerUnknown ? docCustomerSubmitError(req.docCustomer || null) : null;
        const gapsError = shapeError || customerError || requestSubmitGapsError(req, { count: requiredFileCount });
        const briefNameError = gapsError || scentBriefNameError(req.briefs || [], { stage: "submit" })
          // ม-164 PR-4 — ใบขายแก้ไขกลิ่นล้วน: ทุกบรีฟต้องเลือกกลิ่นตั้งต้น (ตัวเดียวกับ server)
          || briefSourceMissingError(req.briefs || [], req.salesOrderLines || []);
        if (briefNameError) {
          setToast({ kind: "error", msg: briefNameError });
          return;
        }
        setConfirm({ kind: "submit" });
      },
    }
    : owner && req.status === "pending"
      ? {
        id: "acknowledge",
        label: "รับเรื่อง",
        kind: "approve",
        icon: Check,
        /* ⚠️ ไม่ถามวันแล้ว (มติผู้ใช้ 2026-08-19) — รับเรื่อง = ตัดรอบเข้าฝ่าย
           ⭐ แต่ **ถามผู้เซ็นได้** (มติผู้ใช้ 2026-09-02) — เป็นของไม่บังคับที่ฝ่ายรู้
              คำตอบตั้งแต่จังหวะนี้พอดี · เติมค่าเดิมของใบไว้ก่อน คนกดจะได้เห็นว่ามี
              อะไรกรอกไว้แล้วบ้าง ไม่ใช่ช่องว่างที่กดยืนยันแล้วลบของเดิมทิ้ง */
        onClick: () => {
          /* ⭐ ด่านเดียวกับ route (`acknowledgeRequestError`) ถามก่อนเปิดโมดัล — ใบ NPD ที่ไม่มี
             สินค้า/กลิ่นต้องบอกเหตุตั้งแต่กด ไม่ใช่ยืนยันแล้วค่อยโดน 409 ใต้โมดัล (กติกา GatedAction) */
          /* ⭐ NPD (ม-144): กลิ่นในแบบฟอร์มที่ย้ายไปเป็นของลูกค้ารายอื่นหลังส่ง — ด่านเดียวกับ route
             (`npdWorkRowsScentError`) ถามก่อนเปิดโมดัล ไม่งั้น 409 ขึ้นเป็น toast ใต้โมดัลที่ค้างอยู่ (รีวิวรอบ 3) */
          const scentError = requestUsesDeliveredRows(req) && requestPdrRowsPickScent(req) && registry.scents.length
            ? npdWorkRowsScentError(
              planNpdWorkRows({ targets: req.targets, items: req.items }),
              req.targets, registry.scents, { customerId: req.customerId, skipMissing: true },
            )
            : null;
          const ackError = acknowledgeRequestError(req)
            || (scentError ? `${scentError} — ให้ผู้ขอแก้แบบฟอร์ม PDR หรือตีกลับ` : null);
          if (ackError) {
            if (scentError) refreshScents();
            setToast({ kind: "error", msg: ackError });
            return;
          }
          setAckSigners(Object.fromEntries(
            PDR_SIGNER_FIELDS.map((f) => [f.key, req[f.column] || ""]),
          ));
          setConfirm({ kind: "acknowledge" });
        },
      }
      /* ⭐ **แจ้งกำหนดส่ง = ก้าวถัดไปของฝ่าย** (มติผู้ใช้ 2026-08-19) — ต้องเป็น
         *ปุ่มหลัก* ไม่ใช่เมนูรอง: ตราบใดที่ยังไม่กด ผู้ขอไม่มีวันให้ยึด และไม่มี
         ตัวเลขไหนบอกได้ว่าใบนี้ช้าหรือยัง ⇒ มันคือสิ่งที่ค้างอยู่จริงของใบนี้ */
      /* ⭐ **รอบแก้ดึงปุ่มนี้กลับมา** (มติผู้ใช้ 2026-08-25) — ลูกค้าขอให้แก้ ⇒ ใบมี
         งานชิ้นใหม่ที่ยังไม่มีวัน · ของเดิมปุ่มนี้ขึ้นได้ครั้งเดียวตลอดอายุใบ ⇒ RD ไม่มี
         ทางลงวันของรอบใหม่เลย นอกจากจะเดาเองว่าต้องไปหาปุ่ม "เลื่อนวันกำหนดส่ง"
         ⚠️ **คนแจ้งวันคือฝ่าย ไม่ใช่คนบันทึก feedback** — `outcome` เป็นก้าวของผู้ขอ
         (`HOP_OWNER`) ส่วน `commit-due` กันด้วย `canAnswerRequest` ⇒ ถามวันในโมดัล
         บันทึกคำตอบไม่ได้ มันจะเป็นฟอร์มที่กรอกแล้วยิงไม่ผ่านด่าน 403 */
      /* ⭐ งานโต๊ะ (งวด S2b): ก้าวนี้คือ "รับปากวันส่งผล" และเป็นของหัวหน้าฝ่ายบริการคนเดียว (`deskDue` · ด่านเดียวกับ route)
         — ผู้วางคิว/ช่างของฝ่ายไม่มีปุ่ม (ไม่มีสิทธิ์ = ไม่โชว์) และได้ประโยค `deskPlannerNote` บนแผงแทน
         ⚠️ งานโต๊ะไม่มี "ลงคิวใหม่" (ไม่มีนัดให้หาย) ⇒ ไม่ถาม `needsRequeue` ในกิ่งนี้ */
      : (deskJob ? deskDue?.kind === "commit" : owner && (requestAwaitingDue(req) || needsRequeue))
        ? {
          id: "commit-due",
          /* ป้าย/คำใบ้มาจาก `commitDueLabels` ตัวเดียวกับปุ่มบนการ์ดหน้าจัดคิว (ลงคิวใหม่ · รอบแก้ · หัวข้อ) */
          label: dueDialogLabels.action,
          hint: dueDialogLabels.hint,
          kind: "approve",
          icon: CalendarClock,
          /* ⭐ ค่าตั้งต้น (วันที่ผู้ขอต้องการ · ของเดิมบนใบตอนกู้ · วันส่งผล) เกิดในโมดัลกลาง
             (`commitDueDefaults`) — หน้านี้แค่เปิด */
          onClick: () => setDueDialogOpen(true),
        }
      /* ⚠️ **ปุ่ม "ส่งงาน" ไม่อยู่บน Control Panel แล้ว** (มติผู้ใช้ 2026-08-18) —
         ย้ายไปอยู่ **ในแถวของบรีฟ** ที่ตารางสรุปทั้งใบ (ดู `openDelivery` ข้างล่าง)
         เหตุผล: ใบหนึ่งมีหลายบรีฟ ปุ่มระดับใบไม่ได้บอกว่ากำลังส่งตอบก้อนไหน ⇒ คนกด
         ต้องมาเลือกบรีฟในโมดัลอีกทีทั้งที่เพิ่งอ่านตารางอยู่แท้ ๆ
         ⇒ Control Panel เหลือ **ปุ่มปลายทาง** (ปิดเรื่อง) ที่จางพร้อมเหตุผลจนครบทุกขั้น
         ⚠️ ย้าย ไม่ก๊อป — ห้ามเอากลับมาที่นี่ */
      /* ⭐ หัวข้อที่ตอบผ่านจอของตัวเอง (ใบประเมินพื้นที่ → "ส่งผลให้ฝ่ายขาย") — ปุ่มหลักเป็นลิงก์ไปที่นั่น
         ⚠️ อยู่ **ตำแหน่งเดียวกับ "ตอบแล้ว"** ที่มันแทน (หลังลงคิว/แจ้งกำหนดส่ง) ไม่ใช่ปุ่มใหม่อีกขั้น */
      : answerViaAction
        ? answerViaAction
      // ชนิดที่ไม่มีบรรทัด: ผู้ตอบกด "ตอบแล้ว" ก่อน แล้วผู้ขอค่อยปิดเรื่อง
      // (ระบบนับคำตอบเองไม่ได้ — ไม่มีบรรทัดให้นับ)
      : canMarkAnswered
        ? {
          id: "answer",
          /* ⭐ **ปุ่มพูดตามผลของการกด** (มติผู้ใช้ 2026-08-28) — ผู้ขอกด "ปิดเรื่อง"
             ไปก่อนแล้ว การกดของฝ่ายคือตราใบสุดท้าย ⇒ ใบจบถาวรทันที · เขียนว่า
             "ตอบแล้ว" ต่อไปคือปุ่มที่บอกน้อยกว่าสิ่งที่มันทำ
             ⚠️ **ปุ่มเดียวเหมือนเดิม ไม่ใช่ปุ่มใหม่** — action ที่ยิงยังเป็น `answer`
             (ตราฝั่งฝ่าย = `answeredAt`) เปลี่ยนแค่คำที่คนอ่าน ⇒ กติกาสองตราไม่ขยับ */
          label: closure.requesterDone ? "ปิดเรื่อง" : "ตอบแล้ว",
          hint: closure.requesterDone
            ? `${requestSideText(req, "requester", "ปิดฝั่งตัวเองแล้ว")} — กดแล้วใบจบถาวร`
            : `${requestSideText(req, "requester", "ยังต้องกดปิดเรื่องด้วย")}`,
          kind: "approve",
          icon: CheckCheck,
          onClick: () => setConfirm({ kind: "answer" }),
        }
        /* ⭐ NPD: แถวครบแต่สินค้าในแบบฟอร์มบางตัวยังไม่มีรายการงาน (งอกไม่สำเร็จ) — ฝ่ายคือคนเดียวที่ซ่อมได้
           (บันทึกแบบฟอร์มซ้ำ) ⇒ ปุ่ม "ตอบแล้ว" ต้องโชว์จางพร้อมเหตุ ไม่ใช่หายเงียบ (กติกา GatedAction · รีวิวรอบ 5) */
        : npdAnswerBlocker
          ? {
            id: "answer",
            label: "ตอบแล้ว",
            kind: "approve",
            icon: CheckCheck,
            disabled: true,
            disabledReason: npdAnswerBlocker,
            onClick: () => {},
          }
        : canClose
          ? {
            id: "close",
            label: "ปิดเรื่อง",
            kind: "approve",
            icon: CheckCheck,
            // บรีฟกลิ่นต้องบอกก่อนว่าได้กลิ่นตัวไหน — ถามในโมดัลแทน confirm ธรรมดา
            onClick: () => (needsOutcome
              ? setOutcome({ mode: scentOptions.length ? "link" : "create", scentId: "", scentName: "", code: "" })
              : setConfirm({ kind: "close" })),
          }
          /* ⭐ **ผู้ขอที่ปิดยังไม่ได้ ต้องเห็นว่าติดอะไร** — ไม่ใช่การ์ดที่ไม่มีปุ่มเลย
             (แพตเทิร์นเดียวกับปุ่ม "แก้ไข" ในงวด 2) · `closeBlocker` เป็นประโยคจาก
             lib ตัวเดียวกับที่ API ใช้ ⇒ สิ่งที่จอบอกกับสิ่งที่ server บังคับตรงกันเสมอ
             ⚠️ เฉพาะใบที่ยังเดินอยู่ — ใบที่ปิด/ยกเลิกไปแล้วจบของมันแล้ว ไม่ต้องมีปุ่ม
             ค้างไว้ให้เข้าใจผิดว่ายังทำอะไรได้ */
          /* ⚠️ รวม `answered` (ม-146) — ใบที่ฝ่ายตอบแล้วแต่ผู้ขอยังปิดไม่ได้ ต้องเห็นว่าติดอะไร
             · เดิมกันด้วย REQUEST_OPEN_STATUSES ⇒ ใบ "รอ SA ปิด" ที่ติดด่านไม่มีปุ่มปิดให้เห็นเลย */
          : req._mine && REQUEST_OPEN_STATUSES.concat("answered").includes(req.status) && closeBlocker
            ? {
              id: "close",
              label: "ปิดเรื่อง",
              kind: "approve",
              icon: CheckCheck,
              disabled: true,
              disabledReason: closeBlocker,
              onClick: () => {},
            }
            : null;

  // ⭐ **ปุ่มระดับใบอยู่บาร์บนสุดของเนื้อ ที่เดียวทุกหัวข้อ** (งวด 1 ของรอบรื้อ) —
  // เดิมที่วางเปลี่ยนไปตามโครงของหัวข้อ: การ์ด control ขวา (ธง Control Panel) ·
  // หัวใบ (โครงเดิม) · แถบท้ายเธรด (หัวข้อที่ไม่มีแถว) ⇒ สามที่ที่ต้องเรียนรู้
  //
  // ⚠️ **ย้าย ไม่ก๊อป** — กติกา "ที่เดียวเสมอ" (ม-49 · ม-57 · ม-94) ไม่เปลี่ยน
  // เปลี่ยนแค่ว่าที่นั้นอยู่ตรงไหน ⇒ หัวใบ/การ์ดขวา/ท้ายเธรด **ต้องไม่มีปุ่มระดับใบ**

  // ── ปุ่มของใบทั้งใบ ─────────────────────────────────────────────────────
  //
  // ⭐ **หัวใบเดียว** — เดิมหน้านี้วาดสถานะซ้ำสี่ที่ (ป้ายบนหัวใบ · status-pill ใน
  // การ์ด inline style · สถานะในการ์ดสรุป · สถานะในการ์ดจัดการ) และ "ฝ่ายผู้ตอบ"
  // สามที่ ⇒ เปิดมาแล้วต้องกวาดตาสี่จุดเพื่อรู้เรื่องเดียว · ตอนนี้เหลือจุดเดียว
  // ต่อหนึ่งข้อเท็จจริง และปุ่มทั้งหมดมาอยู่บนหัวใบที่คนเห็นก่อน
  //
  // ⚠️ ยังใช้ `normalizeDocumentControlActions` ตัวเดิม — กติกา `visible: false`
  // อยู่ที่เดียวกับทุกโมดูล เปลี่ยนแค่ *ที่วาง* ไม่ใช่กติกา
  /* ⚠️ สองด่านคนละชุด ต้องถามแยกกันแม้ปุ่มจะเหลือปุ่มเดียว
     · `canEditInfo`   = ผู้ขอแก้หัวใบได้ (ถึงก่อนรับเรื่องเท่านั้น — requestEdit.js)
     · `canEditPdrNow` = สิทธิ์แก้ PDR ซึ่ง **สลับมือ** ไปฝ่ายปลายทางตอนรับเรื่อง
       (pdrEdit.js) ⇒ RD หลังรับเรื่องกด "แก้ไข" แล้วได้เฉพาะแบบฟอร์ม ไม่ได้หัวใบ */
  /* ⭐ **สองฝั่งแก้ได้ในขั้นดำเนินการ** (มติผู้ใช้ 2026-09-01) — `owner` = ฝ่ายที่
     รับเรื่องไปทำ · ขั้นที่แก้ได้คุมด้วยลิสต์เดียวกับ server (`requestEditError`) */
  const canEditInfo = (req._mine || isAdmin || owner)
    && REQUEST_EDITABLE_STATUSES.includes(req.status);
  /* บรรทัดหยุดแก้ก่อนหัวใบหนึ่งขั้น — เทาไว้พร้อมเหตุผล ไม่ใช่ปล่อยให้พิมพ์แล้วโดน 409 */
  const lineEditBlocker = hasItems ? requestLineEditError(req) : null;
  const canEditPdrNow = requestUsesPdr(req) && !!req._canEditPdr;
  /* ⭐ **แก้ PDR ในรอบแก้นี้ได้ไหม — ถามด้วยรูปแบบที่กำลังเลือกในฟอร์ม** (ผลรีวิวก่อน merge
     2026-09-11) — 🐞 เดิมใช้ `canEditPdrNow` ของใบที่บันทึกไว้ ⇒ สลับ Standard → NPD แล้ว
     แบบฟอร์มเทาทั้งแผงโดยไม่มีเหตุผล · สลับ NPD → Standard แล้วก้าวที่สองยิง `pdr` ใส่ใบที่
     ไม่มี PDR แล้ว ⇒ 403 ทั้งที่การสลับบันทึกไปแล้ว
     ⚠️ สลับรูปแบบได้เฉพาะก่อนรับเรื่อง = ช่วงที่สิทธิ์ PDR เป็นของผู้ขอ (`pdrEdit.js`) ⇒ ใบที่
        เพิ่งสลับเข้าโหมด PDR ใช้สิทธิ์แก้หัวใบแทนได้ตรงความหมาย · server ตรวจซ้ำอยู่ดี */
  const pdrEditableInDraft = !!editDraft && requestUsesPdr(editDraft)
    && (requestUsesPdr(req)
      ? canEditPdrNow
      // ⚠️ สิทธิ์ฝั่งผู้ขอเท่านั้น (`_mine` = canManageRequest ของ server) ไม่ใช่ `canEditInfo` — ตัวนั้น
      //    รวมฝ่ายปลายทางด้วย แต่ PDR ก่อนรับเรื่องเป็นของผู้ขอ (`pdrEdit.js`) ⇒ RD สลับแล้วเซฟครึ่งเดียว
      : !!req._mine && VARIANT_SWITCHABLE_STATUSES.includes(req.status));
  // ⭐ ประโยค "ทำไมแก้ไม่ได้ตอนนี้" — server ตัดสินมาให้แล้ว (`editPdrError`) หน้าจอ
  /* เหตุผลที่แก้ไม่ได้ — **มาจาก server ทั้งสองฝั่ง ไม่คิดเอง**
     · ใบที่มีแบบฟอร์ม PDR ⇒ `_editPdrBlocker` (สิทธิ์สลับมือตอนรับเรื่อง)
     · ใบที่ไม่มี ⇒ `_editBlocker` (= `requestEditError` — ผู้ขอ ถึงก่อนรับเรื่อง)
     🐞 เดิมฝั่งขวาเป็น `null` ตายตัว ⇒ ใบขอเอกสาร/ขอใบวางบิล/พัฒนาสูตร/สอบถาม
     พอฝ่ายกด "รับเรื่อง" **ปุ่มแก้หายไปทั้งปุ่มโดยไม่มีเหตุผลบนจอ** ทั้งที่ประโยค
     ไทยรออยู่ใน `requestEditError` แล้ว (ผลตรวจ 2026-08-24) */
  const editBlocker = (requestUsesPdr(req) ? req._editPdrBlocker : req._editBlocker) || null;
  // ป้ายอุปสรรคของคนที่กำลังดู (ช่อง `notices` ของแผงจัดการ) — เหตุที่แก้ไม่ได้ · สินค้า NPD ที่ยังไม่มีแถวงาน
  const controlNotices = [
    // งานโต๊ะ: คนของฝ่ายที่รับปากวันส่งผลไม่ได้ — ประโยคนี้ขึ้นแทนปุ่มของก้าวนั้น (หน้าของหัวข้อได้ประโยคเดียวกันทาง `stepNotes`)
    deskPlannerNote,
    editBlocker && !canEditInfo && !canEditPdrNow ? editBlocker : null,
    // ปุ่มหลักจางด้วยเหตุเดียวกันอยู่แล้ว (การ์ดเขียนเหตุไว้เหนือปุ่ม) — ไม่พูดประโยคเดิมซ้ำสองบรรทัด
    primaryAction?.disabled && primaryAction?.disabledReason === npdRowsNotice ? null : npdRowsNotice,
  ].filter(Boolean);

  /* ⭐ เปิดโมดัลส่งงาน **ของบรีฟก้อนเดียว** (มติผู้ใช้ 2026-08-18) — ปุ่มอยู่ในแถว
     ของบรีฟนั้นในตารางสรุปทั้งใบ
     ⭐ **รอบแก้ที่ค้างอยู่ขึ้นมาก่อนเสมอ** — ลูกค้าสั่งแก้ไว้แล้ว แถวรออยู่แล้ว RD ไม่ต้อง
     ไปจำเองว่าค้างอะไร และไม่มีทางสร้างแถวใหม่ทับของที่รออยู่ (กติกาเดิมของปุ่มระดับใบ)
     ⚠️ กรองรอบแก้ **ตามบรีฟ** — ก้อนอื่นที่ค้างอยู่ไม่ใช่เรื่องของการกดปุ่มก้อนนี้ */
  // ⭐ ม-148 — "ส่งเป็น" ตั้งต้นตาม PDR ข้อ 1.11 เมื่อใบขอไว้หมวดเดียว (RD เปลี่ยนได้)
  const deliveryDefault = defaultDeliveredCategory(req.pdrProductKinds || [], productTypes);
  const openDelivery = (briefId) => {
    const waiting = reworkSlots(req.items || [])
      .filter((slot) => !briefId || slot.briefId === briefId)
      .map(reworkDeliveryRow);
    /* ม-164 PR-4 — บรีฟที่เลือก "แก้จากกลิ่น" ไว้ = ช่อง "แก้มาจากกลิ่น" ตั้งต้นให้ (`briefDeliveryRow`)
       · ใบบรีฟก้อนเดียว (server เลือกบรีฟให้เอง) ก็ได้ค่าตั้งต้นจากก้อนนั้น */
    const brief = (req.briefs || []).find((b) => b.id === briefId)
      || ((req.briefs || []).length === 1 ? req.briefs[0] : null);
    setDelivery(waiting.length ? waiting : [briefDeliveryRow({ categoryCode: deliveryDefault, brief })]);
    setDeliveryTab(0);
  };

  const requestActions = normalizeDocumentControlActions({
    // ปุ่มหลักไม่ผ่านหัวใบ/ท้ายเธรดแล้ว — เข้า normalize ตรงเพื่อไปโผล่ที่บาร์บนสุด
    primaryAction,
    secondaryActions: editing ? [
      {
        id: "edit-cancel",
        label: "ยกเลิกการแก้",
        kind: "open",
        icon: Undo2,
        variant: "ghost",
        onClick: cancelEdit,
      },
    ] : [
      {
        /* ⭐ **แจ้งกำหนดส่งต้องไม่กั้นการตอบ** (มติผู้ใช้ 2026-09-01: "กำหนดการ ได้
           พร้อมกันในสเตจนี้") — ใบที่รับเรื่องแล้วแต่ยังไม่แจ้งวัน เอาปุ่มหลักไปเป็น
           "แจ้งกำหนดส่ง"
           🐞 ⇒ หัวข้อที่ไม่มีบรรทัด (สอบถาม/บรีฟ) **ไม่มีปุ่ม "ตอบแล้ว" เลยทั้งใบ**
              จนกว่าฝ่ายจะยอมรับปากวันก่อน ทั้งที่ตอบในเธรดจบไปแล้ว ⇒ ฝ่ายที่ตอบเสร็จ
              ต้องกรอกวันปลอมเพื่อจะปิดงานของตัวเอง
           ⚠️ **ปุ่มเดียวกับปุ่มหลัก ไม่ใช่ก้าวใหม่** — `setConfirm({ kind: "answer" })`
              ตัวเดิม ต่างแค่ที่วาง · หัวข้อที่มีบรรทัดไม่ต้องใช้ทางนี้ (ปุ่มส่งงานอยู่ในแถว) */
        id: "answer",
        label: closure.requesterDone ? "ปิดเรื่อง" : "ตอบแล้ว",
        kind: "approve",
        icon: CheckCheck,
        onClick: () => setConfirm({ kind: "answer" }),
        // NPD ที่ติดสินค้าไม่มีแถวงาน — จางพร้อมเหตุเหมือนปุ่มหลัก (ไม่หายเงียบตอนปุ่มหลักเป็นแจ้งกำหนดส่ง)
        disabled: !canMarkAnswered && !!npdAnswerBlocker,
        disabledReason: !canMarkAnswered ? npdAnswerBlocker : null,
        visible: (canMarkAnswered || !!npdAnswerBlocker) && primaryAction?.id === "commit-due",
      },
      /* ⭐ คู่ของเมนู "ตอบแล้ว" ข้างบนสำหรับหัวข้อที่ตอบผ่านจอของตัวเอง (มติเจ้าของ 24/09 ข้อ 1) — ปุ่มหลักเป็น
         "ลงคิวใหม่"/"แจ้งกำหนดส่ง" อยู่ ลิงก์ไปส่งผลต้องยังมีให้กด (กติกาเดียวกับเมนูข้างบน: กำหนดการไม่กั้นการตอบ) */
      {
        ...(answerViaAction || { id: "answer-via" }),
        visible: !!answerViaAction && primaryAction?.id === "commit-due",
      },
      /* ⚠️ **"ส่งงานหลายรายการ" ย้ายไปหัวการ์ดตารางสรุปทั้งใบแล้ว** (มติผู้ใช้
         2026-08-18) — ปุ่มส่งงานทุกแบบอยู่กับตาราง Control Panel เหลือปุ่มปลายทาง */
      {
        // ⭐ **ออกเอกสาร** (มติผู้ใช้ 2026-08-09) — เดิมชื่อ "ดูฉบับที่ออกจริง" และ
        // ซ่อนอยู่ในแท็บแบบฟอร์ม · เป็นของระดับใบจึงย้ายมารวมที่แผงจัดการ
        // ⚠️ ป้ายสั้นกว่าเดิมแต่ยังไม่ใช่ "ดาวน์โหลด" — ฉบับที่ออกเป็นหน้า HTML
        id: "pdr-document",
        label: "ออกเอกสาร",
        kind: "open",
        icon: Printer,
        onClick: () => window.open(`/api/sa/requests/${id}/pdr-document`, "_blank"),
        visible: requestUsesPdr(req),
      },
      {
        /* ⭐ **ปุ่มแก้ปุ่มเดียว** (มติผู้ใช้ 2026-08-10) — เดิมแยกเป็น "แก้ข้อมูลคำร้อง"
           กับ "แก้แบบฟอร์ม PDR" สองปุ่มในเมนูเดียวกัน ทั้งที่คนกดคิดแค่ว่า "จะแก้ใบนี้"
           แล้วต้องมาเดาว่าของที่อยากแก้อยู่ปุ่มไหน · ปุ่มเดียวเปิดโหมดแก้ แล้วโหมดนั้น
           กางเฉพาะส่วนที่ **คนนี้ ณ ขั้นนี้** แก้ได้จริง
           ⚠️ สองฝั่งมีด่านคนละชุด และสลับมือคนละจังหวะ — `_canEdit` (ผู้ขอ ถึงก่อน
           รับเรื่อง) กับ `_canEditPdr` (สลับไปฝ่ายปลายทางตอนรับเรื่อง) ⇒ บางขั้นกางได้
           ทั้งสองส่วน บางขั้นได้ส่วนเดียว · server ตัดสินมาให้แล้วทั้งคู่ */
        id: "edit",
        label: "แก้ไข",
        kind: "edit",
        icon: Pencil,
        onClick: () => {
          /* ป้ายวิธีปัจจุบันของพื้นที่ (S2b "จากแบบ") บนรายการอ่านอย่างเดียว — หลังส่งเท่านั้น (S4 T11b):
             หัวหน้า TS สลับวิธีรายพื้นที่ได้ ⇒ บรรทัด "วิธีที่ฝ่ายขายขอ" ไม่ใช่วิธีปัจจุบัน ต้องมีตัวบอกที่รายการ
             ⚠️ ร่างไม่ติดป้าย — ไทล์บนฟอร์มเดียวกันสลับได้ แล้วพื้นที่ถูกตั้งตามไทล์ตอนบันทึก (ป้ายค้างจะขัดกับไทล์)
             server ไม่อ่าน `zones` ของทางแก้ (ใช้แถวจริงของใบ) ⇒ คีย์ `methodTag` ไม่ลงฐาน */
          const drawingRows = requestVariantAskedOnly(req) ? surveyRequestDrawingSummary(req).rows : {};
          /* ⭐ **ค่าเดียวกับฟอร์มเปิดใบ** — `emptyRequestForm` เติมคีย์ที่เหลือให้ครบ
             (ฟอร์มเป็น controlled ล้วน · คีย์ที่ขาดกลายเป็น uncontrolled input) */
          setEditDraft(emptyRequestForm({
              kind: req.kind,
              /* ⭐ รูปแบบงานเข้าโหมดแก้ด้วย — ไม่พาไป = ฟอร์มตกไปใช้รูปแบบตั้งต้น
                 แล้วใบ NPD จะเปิดมาเป็นหน้าตา standard (ตารางแถวโผล่ · PDR หาย) */
              /* ⚠️ `requestVariantKey` ไม่ใช่ `req.variant` ดิบ — ทุกแถวเก็บ 'standard' (DEFAULT ของ
                 mig 0351) แม้หัวข้อที่ไม่มีรูปแบบ · ส่งค่านั้นกลับไปคือส่งรูปแบบให้หัวข้อที่ไม่มี */
              variant: requestVariantKey(req) || "",
              dept: req.dept || "",
              team: req.team || "",
              title: req.title || "",
              body: req.body || "",
              requestedDueDate: req.requestedDueDate || "",
              /* ⭐ ของใบประเมิน — พาเข้าโหมดแก้ด้วย ไม่งั้นบล็อกสถานที่/พื้นที่เปิดมา
                 **เปล่า** ทั้งที่ใบมีของอยู่ (อ่านเหมือนของหาย) และช่องเวลาที่ผู้ขอ
                 ต้องการจะถูกล้างทิ้งตอนกดบันทึก
                 ⚠️ บล็อกนั้นเป็น **อ่านอย่างเดียว** ในโหมดแก้ (ดู RequestForm) —
                    ทางแก้ใบเขียนได้แค่หัวใบ ⇒ ค่าพวกนี้มีไว้ให้อ่าน ไม่ใช่ให้แก้ */
              requestedDueTime: req.requestedDueTime ? String(req.requestedDueTime).slice(0, 5) : "",
              // วันที่ต้องการรับผล (mig 0368) — **แก้ได้** เหมือนวันที่ต้องการให้เข้าพื้นที่
              requestedResultDate: req.requestedResultDate || "",
              siteId: req.siteId || "",
              zones: (req.surveyZones || []).map((z) => ({
                zoneId: z.zoneId || null,
                name: z.zoneId ? null : z.zoneName,
                floor: z.floor || null,
                note: z.note || null,
                methodTag: drawingRows[z.id]?.chip || null,
              })),
              urgent: !!req.urgent,
              urgentReason: req.urgentReason || "",
              /* ⭐ **บรรทัดเข้าโหมดแก้ด้วย** (มติผู้ใช้ 2026-08-24) — หัวข้อที่เนื้องาน
                 อยู่ในบรรทัด (ขอเอกสาร · ขอใบวางบิล · พัฒนาสูตร) เคยแก้ได้แต่หัวใบ
                 ⚠️ **ต้องพา `id` ของแถวเดิมไปด้วย** (`lineFormRows`) — server จับคู่
                 แถวด้วย id · ลืมบรรทัดนี้ = ทุกแถวกลายเป็นแถวใหม่แล้วของเดิมถูกลบ
                 พร้อมไฟล์แนบที่ผูกกับ id นั้น (บั๊กเดียวกับที่ `pdrValuesFrom` กันไว้
                 ฝั่ง PDR) */
              items: hasItems ? lineFormRows(req.items || [], requestLineShape(req)) : [],
              // ยอดที่ขอวางบิล — ส่งคู่เสมอ server คิดใหม่จากยอดจริงของใบอยู่ดี
              billPercent: req.billPercent ?? null,
              billAmount: req.billAmount ?? null,
              /* ของที่ผูก — ส่งไปให้ฟอร์มอ่าน (ช่องถูกล็อกในโหมดแก้) และให้ด่าน
                 `requestShapeError` ฝั่ง server เห็นใบทั้งใบเหมือนตอนเปิด */
              dealId: req.dealId || "",
              projectId: req.projectId || "",
              /* ⚠️ อ้างอิงเพิ่ม QT/SO/FG **แก้ได้** — มันคือ "ถ้ามี" ไม่ใช่ต้นทาง
                 (ด่านมีข้อเดียว: มีจริง + อยู่ดีลเดียวกัน · `resolveOptionalRefs`) */
              quotationId: req.quotationId || "",
              salesOrderId: req.salesOrderId || "",
              // ที่อยู่ลูกค้าของใบขอเอกสาร (ม-167) — แก้ได้ในหัวใบ · server ตรวจว่าเป็นของลูกค้าของใบ
              customerAddressId: req.customerAddressId || "",
              // ม-164 PR-4 — ต่อจากคำร้อง (แก้ได้ในหัวใบ · server ตรวจลูกค้าเดียวกัน)
              continuesRequestId: req.continuesRequestId || "",
              productIds: (req.productRefs || []).map((fg) => fg.id)
                .concat(!req.productRefs?.length && req.productId ? [req.productId] : []),
              /* แบบฟอร์ม PDR อยู่ในก้อนเดียวกันแล้ว — แท็บ "รายละเอียด" ของฟอร์ม
                 เป็นคนวาดราง เหมือนตอนเปิดใบเป๊ะ
                 ⚠️ แถวข้อ 2.2/2.3 (mig 0229) ต้องแปลงเป็นค่าสตริงของฟอร์มด้วยตัวแปลง
                 กลาง — ลืมบรรทัดนี้ = เปิดโหมดแก้แล้วรายการราคาหายทั้งชุด แล้วกด
                 บันทึกทับของจริง */
              pdr: pdrValuesFrom(req),
              briefs: (req.briefs || []).map((b) => ({ ...b })),
            pdrTargets: (req.targets || []).map(pdrTargetValuesFrom),
          }));
          /* ⭐ **กดแก้แล้วต้องเห็นว่ามีอะไรเปิดขึ้นมา** (ผลตรวจ 2026-08-24) — ปุ่มอยู่
             บนแผงจัดการ (รางขวา / บนสุดบนจอแคบ) ส่วนการ์ดแก้ไปโผล่ในคอลัมน์เนื้อ
             ⇒ บนใบยาว ๆ กดแล้วหน้าไม่ขยับเลย อ่านเหมือนปุ่มเสีย
             ⚠️ `setTimeout(0)` ไม่ใช่ `requestAnimationFrame` — ต้องรอให้ React
             commit การ์ดลง DOM ก่อน ไม่งั้น `getElementById` ยังได้ null */
          setTimeout(() => {
            document.getElementById("request-edit")
              ?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 0);
        },
        // ⚠️ ฝั่งจอไม่มี `user.id` (context เก็บแค่ role/department) จึงถามด้วย
        // `_mine` ที่ server คำนวณมาให้ + ขั้นชุดเดียวกับ lib · ด่านจริงอยู่ที่ API
        //
        // ⭐ **แก้ไม่ได้ตอนนี้ ≠ ไม่ใช่ปุ่มของคุณ** (ผลตรวจ 2026-08-17) — ใบที่มี
        // แบบฟอร์ม PDR สลับมือคนแก้ตอน "รับเรื่อง" ⇒ อีกฝั่งเห็นปุ่มหายไปเฉย ๆ แล้ว
        // ไม่รู้ว่าต้องไปบอกใคร · โชว์ปุ่มแบบกดไม่ได้พร้อมเหตุผลจาก server แทน
        // ⚠️ ซ่อนจริงเฉพาะใบที่ **ไม่มีอะไรให้แก้เลย** (ไม่มี PDR และไม่ใช่ใบของเรา)
        // — ปุ่มที่ไม่มีวันกดได้ไม่ควรกินที่บนแผง
        /* ⚠️ ซ่อนจริงเฉพาะใบที่ **ไม่ใช่เรื่องของคนนี้เลย** — ใบของคนอื่นที่เราแค่
           เปิดอ่าน ปุ่มแก้ไม่มีวันกดได้ ⇒ ไม่ควรกินที่บนแผง
           ⭐ ส่วนใบ **ของเราเองที่เลยจังหวะแก้ไปแล้ว** ต้องโชว์แบบกดไม่ได้พร้อมเหตุผล
           (มติ GatedAction) · ใบที่มี PDR โชว์เสมอเพราะสิทธิ์สลับมือไปอีกฝั่ง
           คนที่เห็นปุ่มหายจะไม่รู้ว่าต้องไปบอกใคร */
        visible: (canEditInfo || canEditPdrNow
          || (!!editBlocker && (requestUsesPdr(req) || req._mine || owner)))
          && !editing,
        disabled: !canEditInfo && !canEditPdrNow,
        disabledReason: editBlocker,
      },
      {
        // ⭐ **เลื่อนวันกำหนดส่ง** (มติผู้ใช้ 2026-08-06) — RD ขอให้แก้ได้ เผื่อ
        // ตอนรับเรื่องเลือกวันไปก่อนแล้วมาเจอของจริง · ไม่ต้องตีกลับแล้วรับใหม่
        //
        // ⚠️ อยู่ในกลุ่ม secondary ไม่ใช่ปุ่มหลัก — ปุ่มหลักคือก้าวถัดไปของงาน
        // (ส่งกลิ่น/ตอบแล้ว) การเลื่อนวันเป็นการแก้คำสัญญา ไม่ใช่การเดินหน้า
        id: "reschedule",
        /* 🐞 ปุ่มเขียน "เลื่อนวันกำหนดส่ง" แต่โมดัลที่เปิดเขียน "เลื่อนวันนัดเข้าพื้นที่" (บรีฟ B2 ข้อ 3) — คำเดียวกันทั้งคู่ */
        /* ⭐ งานโต๊ะ (งวด S2b): ป้าย "เลื่อนวันส่งผล" มาจาก `deskDueAction` และเปิด **โมดัลกลางในทรงเลื่อนวัน** —
           🔴 ห้ามพาไปโมดัลเลื่อนวันข้างล่าง: ตัวนั้นส่ง `committedDueDate` ซึ่งกิ่งงานโต๊ะของ route ไม่อ่าน
              (อ่านแค่ `committedResultDate` + เหตุผลบังคับ) และเส้นเดิมขยับ/สร้างนัดให้ใบที่ไม่มีใครต้องไปหน้างาน */
        label: deskJob ? deskReschedule?.label : isScheduling ? "เลื่อนวันนัดเข้าพื้นที่" : "เลื่อนวันกำหนดส่ง",
        kind: "edit",
        icon: CalendarClock,
        onClick: deskJob
          ? () => { setDueDialogMode("reschedule"); setDueDialogOpen(true); }
          : () => setReschedule({
            date: req.committedDueDate || businessDate(),
            // วันส่งผลเลื่อนพร้อมกันได้ (mig 0368) — ใบที่ไม่มีหัวข้อนี้ถือค่าว่างไว้เฉย ๆ
            resultDate: req.committedResultDate || "",
            reason: "",
          }),
        // เห็นเฉพาะฝ่ายที่รับงานไปแล้ว — `canAnswer` คุมทั้งสิทธิ์และ
        // "ใบยังเดินอยู่" ให้แล้ว · ห้ามหลวมกว่า `rescheduleRequestError`
        // ⚠️ **ต้องมีวันเดิมก่อน** (มติผู้ใช้ 2026-08-19) — ใบที่ยังไม่เคยแจ้งวันใช้
        // ปุ่ม "แจ้งกำหนดส่ง" · ปล่อยให้เลื่อนได้ตั้งแต่ยังไม่มีวัน = ทางลัดที่เธรด
        // จะเขียนว่า "เลื่อนจาก (ไม่เคยระบุ)" ทั้งที่นี่คือการให้วันครั้งแรก
        /* งานโต๊ะ: เห็นเฉพาะหัวหน้าฝ่ายบริการ และเฉพาะตอนที่ route รับการเลื่อนจริง (`deskReschedule` — รับเรื่องแล้ว ·
           มีวันที่รับปากไว้ · ยังไม่ส่งผล · ใบยังเดิน) · ใบอื่นทุกใบ = เงื่อนไขเดิม */
        visible: deskJob
          ? !!deskReschedule
          : canAnswer && !!req.acknowledgedAt && !!req.committedDueDate,
      },
      {
        /* ⭐ **ยังไม่จบ** (มติผู้ใช้ 2026-08-20 · ปิดสองฝั่ง) — ถอนตราปิดของฝั่งที่กด
           ไปแล้ว แล้วใบกลับมาเปิด · บังคับเหตุผล ลงเธรด
           ⚠️ ใบที่ปิดครบสองฝั่งแล้วไม่มีปุ่มนี้ — `closed` เป็นปลายทางถาวร (มติเดียวกัน)
           ⚠️ ใบสอบถามไม่ต้องรอปุ่มนี้: อีกฝั่งพิมพ์ถามกลับ ตราหลุดเอง (ดู closure.js) */
        id: "reopen",
        label: "ยังไม่จบ",
        kind: "edit",
        icon: Undo2,
        onClick: () => setReopen({ reason: "", waitSide: null }),
        visible: canReopen,
      },
      {
        /* ⭐ **ออกเลขที่เอกสาร PDR ย้อนหลัง** (mig 0271 · มติผู้ใช้ 2026-08-20)
           — ใบใหม่ได้เลขเองตอนรับเรื่อง ปุ่มนี้มีไว้ให้ใบที่รับเรื่องไปก่อนหน้านั้น
           ⚠️ **ไม่ backfill ทั้งกองด้วย migration** — เลขรันของแต่ละเดือนมีจำกัด
           (3 หลัก) การไล่ออกให้ทุกใบย้อนหลังคือการใช้เลขไปกับใบที่ไม่มีใครจะพิมพ์
           ⚠️ เงื่อนไขต้องไม่หลวมกว่า `pdrRefNoError` ฝั่ง API — ปุ่มที่กดแล้วเด้ง
           409 คือปุ่มที่ไม่ควรขึ้นตั้งแต่แรก */
        id: "pdr-ref",
        label: "ออกเลขที่เอกสาร",
        kind: "edit",
        icon: Hash,
        onClick: () => setConfirm({ kind: "pdr-ref" }),
        visible: canAnswer && requestUsesPdr(req) && !pdrRefNoError(req),
      },
      {
        /* ⭐ **ช่วงเปลี่ยนผ่าน: กรอกเลขเอง** (มติผู้ใช้ 2026-08-20 · mig 0272) — ใบที่
           รับเรื่องก่อนเดือนที่ระบบเริ่มออกเลข RD เดินเลขบนกระดาษของตัวเองไปแล้ว
           ⇒ ที่นี่คือการ *ลอกเลขเข้าระบบ* ไม่ใช่การออกเลขใหม่
           ⚠️ ปุ่มนี้กับ "ออกเลขที่เอกสาร" ข้างบน **ไม่มีวันขึ้นพร้อมกัน** — `pdrRefMode`
           ตัดสินจากเดือนของ `acknowledgedAt` ใบเดียวกันจึงอยู่ได้โหมดเดียว
           ⚠️ เลขที่กรอกเองแก้ได้จนกว่าใบจะปิด ปุ่มจึงยังอยู่หลังมีเลขแล้ว (ป้ายเปลี่ยน
           เป็น "แก้") ต่างจากเลขอัตโนมัติที่ล็อกทันที */
        id: "pdr-ref-manual",
        label: canEditPdrRefManual(req) ? "แก้เลขที่เอกสาร" : "กรอกเลขที่เอกสาร",
        kind: "edit",
        icon: Hash,
        onClick: () => setRefDraft(req.pdrRefNo || ""),
        visible: canAnswer
          && requestUsesPdr(req)
          && pdrRefMode(req) === "manual"
          && (!req.pdrRefNo || canEditPdrRefManual(req)),
      },
      {
        /* ⭐ **มอบหมายผู้รับผิดชอบ** (mig 0230 · มติผู้ใช้ 2026-08-12) — คนละเรื่อง
           กับ "รับเรื่อง": รับเรื่อง = ฝ่ายรับปากกับผู้ขอ · มอบหมาย = จัดคนในฝ่าย
           ⚠️ เห็นตั้งแต่ใบยังไม่ถูกรับเรื่อง (ต่างจากเลื่อนวัน) — หัวหน้าแจกงาน
           ก่อนใครกดรับได้ และนั่นคือลำดับที่ใช้จริง */
        id: "assign",
        /* 🐞 **ชื่อคนยาวดันปุ่มล้นกรอบ** (IS-26080021 · ผู้ใช้ส่งภาพมา) — ชื่อบัญชี
           ในระบบเป็น "ProjectCo.Jeab : Project Management, R&D" ⇒ ป้ายปุ่มยาว 55
           ตัวอักษร ตกสองบรรทัดแล้วล้นออกนอกปุ่มบนรางขวาที่กว้าง 330px
           ⇒ **ป้ายปุ่มบอกแค่การกระทำ** (มติผู้ใช้ 2026-08-12) — ชื่อคนที่ถืออยู่ตอนนี้
           ไม่ใช่หน้าที่ของปุ่ม มันอยู่บนการ์ดผู้รับผิดชอบและในเธรดอยู่แล้ว ·
           ชื่อเต็มเก็บไว้ที่ `title` เผื่อคนอยากรู้โดยไม่ต้องเลื่อนไปหา */
        label: assignee.name ? "เปลี่ยนผู้รับผิดชอบ" : "มอบหมายผู้รับผิดชอบ",
        title: assignee.name ? `ตอนนี้คือ ${assignee.name}` : undefined,
        kind: "edit",
        icon: UserPlus,
        onClick: () => setAssign(req.assigneeId || ""),
        visible: canAnswer,
      },
    ],
    dangerActions: editing ? [] : [
      {
        id: "delete",
        // ผู้ดูแลระบบลบได้ทุกสถานะ (break-glass) — คนอื่นได้เฉพาะร่างของตัวเอง
        // ป้ายต้องบอกตรง ๆ ว่ากำลังใช้สิทธิ์อะไร ไม่ใช่เขียน "ลบร่าง" แล้วลบใบจริง
        label: isAdmin && deleteRequestError(req)
          ? "ลบคำร้อง (ผู้ดูแลระบบ)"
          : "ลบคำร้องร่าง",
        kind: "delete",
        icon: Trash2,
        onClick: () => setConfirm({ kind: "delete" }),
        visible: isAdmin || (req._mine && !deleteRequestError(req)),
      },
      {
        // ⚠️ อยู่ในกลุ่ม danger เพราะมันผลักงานกลับไปหาคนอื่น แต่ **ไม่ใช่
        // การทำลาย** — ใบยังอยู่ เลขที่เดิม ผู้ขอแก้แล้วส่งซ้ำได้
        id: "bounce",
        label: "ตีกลับให้แก้ไข",
        kind: "cancel",
        icon: Undo2,
        onClick: () => setBounceReason(" "),
        visible: owner && req.status === "pending",
      },
      {
        /* ⭐ **ทางออกของฝ่ายผู้รับ เมื่อรับเรื่องแล้วแต่ไม่มีผลให้ส่ง** (แผน §5E ③)
           🐞 ข้อความของปุ่ม "ยกเลิกคำร้อง" โยนคนมาหาปุ่มนี้มาตั้งแต่ #1645
             ("ให้ฝ่ายที่รับเรื่องกด 'ปิดใบโดยไม่ได้ประเมิน' พร้อมเหตุผลแทน")
             แต่ปุ่มไม่เคยถูกสร้าง ⇒ ใบที่ TS รับเรื่องแล้วดีลล่ม **ค้างถาวร ไม่มีประตูออก**
           ⚠️ ป้ายต้องเป็นคำเดียวกับที่ข้อความนั้นเอ่ยถึงเป๊ะ ๆ ไม่งั้นคนอ่าน toast
             แล้วยังหาปุ่มไม่เจอเหมือนเดิม */
        id: "close-unassessed",
        label: "ปิดใบโดยไม่ได้ประเมิน",
        kind: "cancel",
        icon: Ban,
        onClick: () => setCloseUnassessed({ reason: "" }),
        visible: canCloseUnassessed,
      },
      {
        id: "cancel",
        label: "ยกเลิกคำร้อง",
        kind: "cancel",
        icon: Ban,
        onClick: () => setCancelReason(" "),
        /* ⭐ ใบที่ตอบแล้วโชว์ปุ่มนี้ **เฉพาะตอนที่ปิดไม่ได้** (ม-146) — ด่านตัวเดียวกับ server
           (`cancelRequestError` ถาม `closeRequestError`) · 🐞 เดิมซ่อนทุกใบที่ตอบแล้ว ⇒ ปุ่มปิดจาง
           พร้อมเหตุผล "…หรือยกเลิกใบถ้าลูกค้าไม่เอาแล้ว" แต่ไม่มีปุ่มยกเลิกให้กด (SB-26080005)
           ⚠️ สถานะอื่นที่ติดด่าน (ประเมินพื้นที่หลังรับเรื่อง) = **จางพร้อมเหตุผล** ไม่ใช่กดได้แล้วโดน
           409 ใต้โมดัล (กฎ UI: ติดเงื่อนไข = โชว์แล้วบอกเหตุ · ด่านตัวเดียวกับ server) */
        visible: req._mine && !["closed", "cancelled"].includes(req.status)
          && (req.status !== "answered" || !cancelBlocker),
        disabled: !!cancelBlocker,
        disabledReason: cancelBlocker || undefined,
      },
    ],
  });
  // ⭐ **กติกา "ช่องไหนขึ้นเมื่อไร" อยู่ที่ `lib/requests/headerFacts.js`** พร้อมเทสต์
  // (ม-98 · ม-101) — ของเดิมประกอบตรงนี้กลาง JSX แล้วให้ "ลูกค้า" กับ "ตอบแล้ว"
  // สลับกันใช้ช่องเดียว ⇒ ใบที่มีบรรทัดไม่เคยโชว์ลูกค้าเลย (IS-26080003)
  // ⚠️ ไอคอนอยู่ที่นี่ ไม่ใช่ในไลบรารี — ไลบรารีต้องไม่ import component ของ React
  // (เทสต์รันด้วย node เปล่า) · คีย์ที่ไม่มีไอคอนไม่ต้องประกาศ
  const FACT_ICONS = { submitted: CalendarClock };
  // ⭐ `today` = วันไทยที่จับใน effect (ตัวเดียวกับตาราง) — นับถอยหลังวันที่ฝ่ายรับปากด้วยวันไทย ไม่ใช่ปฏิทินเครื่อง (23/11/2026)
  const headerFacts = requestHeaderFacts(req, { hasItems, progress, today })
    .map((fact) => ({ ...fact, icon: FACT_ICONS[fact.key] }));

  /* ⭐ **ชิปผู้ยื่น** (ม-101) — ใบของใคร อ่านพร้อมเลขที่ใบในสายตาเดียว
     ⚠️ ใช้ `_opener` ไม่ใช่ `_mine` — ตั้งแต่ทีมทำแทนกันได้ (ม-100) `_mine` แปลว่า
     "จัดการได้" ⇒ ป้าย "ใบของฉัน" จะไปขึ้นบนใบของเพื่อนร่วมทีม
     ⚠️ **ผู้รับเรื่องไม่อยู่ตรงนี้** — เคยลองทำเป็นชิปคู่ แล้วผู้ใช้เลือกบรรทัด
     "รับเรื่องโดย …" ใต้หัวใบแทน (ม-101.2) · มีที่เดียวพอ */
  const people = requestHeaderPeople(req, { mine: !!req._opener });
  const initials = (name) => naText(String(name || "")
    .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase());
  const peopleRow = people ? (
    <span className={`${styles.person} ${people.requester.mine ? styles.personSelf : styles.personTeam}`}>
      <span className={styles.personAvatar}>{initials(people.requester.name)}</span>
      {people.requester.label}
      {people.requester.team ? ` · ทีม ${people.requester.team}` : ""}
      {people.requester.mine ? null : <b>{people.requester.name}</b>}
    </span>
  ) : null;

  /* ⭐ **เนื้อคำร้องอยู่ในคอลัมน์เนื้อหา ไม่ใช่ในหัวใบ** (ผู้ใช้ทัก 2026-08-11)
     เดิมวางเป็นลูกของหัวใบ ⇒ ข้อความยาว ๆ (บรีฟกลิ่นของจริงยาวหลายย่อหน้า) ทำให้
     หัวใบสูงเป็นหน้าจอ **แล้วดันการ์ด "จัดการคำร้อง" ลงไปอยู่ใต้พับ** ทั้งที่มันคือ
     ที่ที่ปุ่มทุกปุ่มอยู่ · ย้ายลงคอลัมน์ซ้ายแล้วการ์ดขวาเริ่มที่บรรทัดเดียวกับเนื้อเรื่อง
     และความกว้างของบรรทัดลดลงเองตามคอลัมน์ (อ่านง่ายขึ้นด้วย) */
  /* ⚠️ **หลบให้โหมดแก้ด้วย** (มติผู้ใช้ 2026-08-24) — การ์ดนี้อยู่คนละที่กับหัวใบ
     (คอลัมน์เนื้อ ไม่ใช่ในหัวใบ) จึงต้องกันแยกอีกจุด · มันคือ `req.body` ตัวเดียวกับ
     ช่อง "รายละเอียดเพิ่มเติม" ที่ฟอร์มกำลังแก้อยู่ ⇒ ปล่อยไว้ = พิมพ์ข้างบนแล้ว
     ข้างล่างยังเป็นค่าเดิม อ่านเหมือนแก้ไม่ติด */
  const requestBodyBlock = (!editing && (req.body || req.note)) ? (
    <DetailCard icon={MessageCircleQuestion} title="รายละเอียดคำร้อง" className={styles.bodyCard}>
      {/* ⭐ RichText ไม่ใช่ ReadableText: ผู้ใช้วาง URL หรือรหัสเอกสารในรายละเอียด
          ได้ (ฟอร์มบอกไว้ว่าได้) ถ้าเรนเดอร์เป็นข้อความเปล่าก็กดไม่ได้ = สัญญาที่
          ฟอร์มให้ไว้ไม่เป็นจริง */}
      {req.body && <RichText text={req.body} lines={12} className={styles.requestBody} />}
      {/* `note` เลิกเขียนใหม่แล้ว — ยังแสดงของเก่าที่มีค่าอยู่ ไม่ซ่อนข้อมูลที่คน
          เคยพิมพ์ไว้ (คอลัมน์ยังไม่ถูก DROP) */}
      {req.note && <ReadableText text={req.note} lines={4} className={styles.requestNote} />}
    </DetailCard>
  ) : null;

  /* ⭐ **เธรดมีแถวใหม่ล่าสุด = อ่านใบใหม่เบื้องหลัง** (PR-3 §5.3 · มติ 18) — เอกสารประเมินออก/ถูกแทนที่/ผลถูกดึงกลับ
     ล้วนเขียนเหตุการณ์ลงเธรด และเธรดดึงของใหม่เองอยู่แล้ว ⇒ ใช้มันเป็นสัญญาณ ไม่ตั้งตัวจับเวลาอีกชุด
     ⚠️ รอบแรกหลังใบถูกโหลดทั้งหน้าแค่จำไว้ (ใบเพิ่งโหลดมาพร้อมกัน) — ตัวจำอยู่ที่เปลือก และ **รอบปกติของ `load` ล้างมัน**
        🐞 เดิมตัวจำรอดข้ามการโหลดทั้งหน้า ⇒ ทุกปุ่มที่ผ่าน `call` (รับเรื่อง · ลงคิว · ปิด · ยังไม่จบ …) อ่านใบสองรอบ:
           `call` โหลดปกติ → เธรดถูกถอดแล้วต่อใหม่ → แถวล่าสุดคือเหตุการณ์ที่ปุ่มนั้นเพิ่งเขียนเอง → นับเป็น "แถวใหม่" → อ่านซ้ำ
        · สลับโหมดแก้ ↔ หน้าของหัวข้อ ถอดเธรดเหมือนกันแต่ไม่มีรอบปกติ ⇒ ตัวจำยังอยู่ (แถวใหม่ระหว่างนั้นยังเป็นสัญญาณ)
     ⚠️ เฉพาะใบที่มีคีย์ `surveyDocument` — หัวข้ออื่นไม่มีอะไรบนจอที่เธรดทำให้เก่า และไม่ควรจ่ายค่าอ่านใบซ้ำ
     ⚠️ **เลื่อนไปหนึ่งจังหวะ (`setTimeout 0`) ก่อนอ่านใบ** — โพสต์/แก้/ลบของคนดูเอง เธรดเรียกตรงนี้ก่อน แล้วเรียก `onPosted={load}`
        (โหลดปกติ) ต่อทันทีในจังหวะเดียวกัน ⇒ พอถึงคิวของตัวนี้ รอบปกติบินอยู่แล้ว กติกา "ไม่แซงรอบล่าสุด" ตัดรอบนี้ทิ้งเอง
        (เดิมยิงทันที = สองคำขอต่อหนึ่งโพสต์) · แถวของคนอื่นที่เธรดดึงมาเองไม่มีรอบปกติตาม ⇒ อ่านใบตามเดิม */
  const onThreadItems = (items) => {
    const rows = Array.isArray(items) ? items : [];
    const newest = rows.length ? (rows[rows.length - 1]?.id ?? null) : null;
    const seen = threadSeen.current;
    threadSeen.current = { entityId: req.id, newest };
    if (!seen || seen.entityId !== req.id || seen.newest === newest) return;
    if (req.surveyDocument) setTimeout(() => load({ background: true }), 0);
  };

  /* การ์ดเธรด + ไฟล์แนบของใบ — ประกาศครั้งเดียว วางได้ทั้งโครงกลาง (คอลัมน์เนื้อ) และหน้าของหัวข้อ
     (แบบ A ของประเมินพื้นที่วางคู่กันท้ายหน้า) ⇒ ของชุดเดียว ไม่ใช่สองสำเนา */
  const threadBlock = (
    <>
      {/* เธรดคุยกันในคำร้อง (mig 0163) — เดิมคำถามอย่าง "ขวดสีชามีไหม / MOQ 500 ได้ไหม"
          ต้องโทรออกนอกระบบ เหตุผลของราคาเลยหายไปกับสาย · เหตุการณ์ของใบ
          (ส่ง/รับเรื่อง/ตอบ/ปิด) ระบบเขียนลงสายเดียวกันให้เอง */}
      <DetailCard icon={History} eyebrow="ACTIVITY" title="ความเคลื่อนไหวของคำร้อง">
        {/* 🐞 เคยส่งชื่อชุดก่อน mig 0173 (ชื่อเก่าของคำร้อง/บรรทัดคำร้อง) — เธรดเลย
            อ่านคนละคีย์กับที่ server เขียนเหตุการณ์ลงไป (`dept_request`) ผลคือ
            **ไม่เห็นทั้งเหตุการณ์ของระบบและข้อความเก่า** และข้อความใหม่ตกไปอยู่คีย์
            ที่ไม่มีใครอ่าน (ไฟล์แนบพลาดคู่กัน) · เทสต์กันไว้แล้วที่
            lib/master/entityTypeUsage.test.mjs */}
        {/* ⭐ **กล่องเดียว เรียงตามเวลา ตั้งต้นเห็นครบ** (มติผู้ใช้ 2026-08-18) —
            ทับมติ 2026-08-17 ที่แยกเหตุการณ์ระบบไปการ์ด "ประวัติการทำรายการ" ต่างหาก
            🐞 เหตุที่มติเดิมเกิด: การ์ดพาดหัวว่า "พูดคุยในคำร้องนี้" แต่เป็น log ล้วน
            บน 16 ใบจาก 32 (นับจริง 132 แถว = ข้อความคน 33 · เหตุการณ์ระบบ 99)
            🐞 เหตุที่มติเดิมถูกทับ: **พาดหัวคือปัญหา ไม่ใช่การเรียงรวม** · พอย้าย log
            ลงมาคอลัมน์เดียวกับเธรด (2026-08-18) อาการโผล่ทันที — ใบ SB-26080010 ได้
            การ์ด "พูดคุย" ว่างเปล่าวางติดการ์ด log ที่มี 3 แถว · และใบที่เลื่อนวันสองรอบ
            (FD-26080006) เหตุการณ์อยู่กล่องหนึ่ง ข้อความที่คุยเรื่องเลื่อนอยู่อีกกล่อง
            ⇒ ไล่เรื่องต่อกันไม่ได้ ทั้งที่ *ลำดับ* คือเนื้อหาของใบชนิดนี้
            ⇒ กล่องเดียว **ชื่อกลาง ๆ ที่ไม่สัญญาว่าเป็นบทสนทนา** จึงไม่โกหกแม้ไม่มีใครพิมพ์
            ⚠️ ตั้งต้น `hideSystem = false` (เห็นครบ) — คนที่ไม่อยากเห็นกดสวิตช์ในเธรดได้
            และมันจำรายชนิดเอกสารให้เอง ไม่ต้องกดซ้ำทุกใบ */}
        <UpdateThread
          entityType="dept_request"
          entityId={req.id}
          /* ใบประเมินพื้นที่ไม่มีสเปก/MOQ ให้ต่อรอง — คุยเรื่องหน้างานกับผล */
          placeholder={isScheduling ? "ถามข้อมูลหน้างาน / แจ้งความคืบหน้า / ถามเรื่องผลประเมิน..." : "ถามสเปก / ต่อรอง MOQ / แจ้งข้อมูลเพิ่ม..."}
          emptyText={isScheduling
            ? "ยังไม่มีความเคลื่อนไหว — ถามข้อมูลหน้างานหรือเรื่องผลประเมินไว้ตรงนี้ได้ แนบรูปได้ด้วย"
            : "ยังไม่มีความเคลื่อนไหว — ถามสเปกหรือเงื่อนไขไว้ตรงนี้ได้ แนบรูปตัวอย่างได้ด้วย"}
          composeHint={composeHint}
          onItemsChange={onThreadItems}
          onPosted={load}
        />
      </DetailCard>
    </>
  );
  /* ช่องไฟล์บังคับของรูปแบบที่ใบนี้ยื่น (ประเมินจากแบบ → แบบ / ผังพื้นที่ · ทะเบียน `requiredFiles`) — ใบอื่น = null */
  const requiredFilesSpec = requestRequiredFiles(req);
  /* ⭐ **ไฟล์บังคับของรูปแบบ อยู่เหนือการ์ดไฟล์แนบทั่วไป** (S4 C-2) — บล็อกเดียวกับในฟอร์ม โหมดใบที่บันทึกแล้ว
     (แผงไฟล์แนบที่ขอ docType เดียว อัป/ลบทันที) · ส่งจำนวนไฟล์ขึ้นมาให้ด่านก่อนส่ง (`requiredFileCount`)
     ⚠️ **ไม่วาดซ้ำตอนฟอร์มแก้เปิด** — ฟอร์มวาดบล็อกเดียวกันอยู่แล้ว (จอเดียวมีบล็อกเดียว)
     ⚠️ ไฟล์ที่แนบที่นี่ขึ้นในการ์ดไฟล์แนบทั่วไปด้วย (ป้ายชนิด "สเปก / แบบงาน / บรีฟ") — ยอมรับแล้ว (S4 V6)
     · สิทธิ์แนบ = นิพจน์เดียวกับการ์ดไฟล์แนบของคำร้องข้างล่าง */
  const requiredFilesCard = requiredFilesSpec && !editing ? (
    /* "(บังคับ)" ย้ายจากบรรทัดป้ายของบล็อกขึ้นชื่อการ์ด — **เฉพาะร่าง** (ยังไม่ส่ง หรือถูกตีกลับ) ที่ผู้ขอยังต้องแนบก่อนส่ง
       🐞 UAT S4 รอบ 4 ซ้ำ (T08): ซ่อนบรรทัดป้ายแล้ว ร่างที่ยังไม่มีไฟล์ไม่มีอะไรบอกว่าไฟล์นี้บังคับ ·
       ใบที่ส่งแล้วผ่านด่าน ≥ 1 ไฟล์มาแล้ว ⇒ ไม่มีอะไรบังคับคนดูอีก (UAT S4 T15: ผู้วางคิวเห็น "(บังคับ)" บนใบที่รับเรื่องแล้ว) */
    <DetailCard
      icon={Paperclip}
      eyebrow="DRAWINGS"
      title={req.status === "draft" ? `${requiredFilesSpec.label} (บังคับ)` : requiredFilesSpec.label}
    >
      {/* ชื่อการ์ด = ป้ายของบล็อก ⇒ ไม่วาดซ้ำในการ์ด (`hideLabel` · UAT S4 รอบ 4 ข้อ 14) — คำบรรยายยังอยู่ ·
          ฟอร์มแก้ยังวาดป้าย "(บังคับ)" ตามเดิม (บล็อกเดียวกัน ไม่มีชื่อการ์ดครอบ) */}
      <RequiredFilesBlock
        mode="saved"
        hideLabel
        spec={requiredFilesSpec}
        requestId={req.id}
        canEdit={(req._mine || owner) && REQUEST_OPEN_STATUSES.concat("draft").includes(req.status)}
        onCountChange={setRequiredFileCount}
        onAttachmentsChange={onAttachmentsChange}
        reloadKey={attachmentsReloadKey}
      />
    </DetailCard>
  ) : null;
  const attachmentsCard = (
    <>
      {/* ⭐ ไฟล์แนบของ **ทั้งใบ** — ย้ายลงมาจากท้ายราง (2026-08-18)
          ⚠️ **ต้องอยู่ใต้เธรด ไม่ใช่ใต้การ์ดงาน** — ลองวางใต้การ์ดงานแล้ววัดจริงบน
          SB-26080010: กล่องลากวางของ direction (ท้ายการ์ดงาน) กับกล่องลากวางของใบ
          ห่างกัน 160px หน้าตาเหมือนกันเป๊ะ ⇒ อ่านไม่ออกว่าไฟล์จะไปลงใบหรือลง direction
          · ของสองอันนี้คนละความหมาย (ของใบ vs ของ direction) ต้องไม่ติดกัน
          ⚠️ ที่ 330px บนรางเดิม กล่องลากวางกว้างพอแค่ปุ่มเดียว — เต็มความกว้างของ
          คอลัมน์เนื้อทำให้รายชื่อไฟล์อ่านได้จริงโดยไม่ตัดคำ */}
      <DetailCard icon={Paperclip} eyebrow="ATTACHMENTS" title="ไฟล์แนบของคำร้อง">
        <AttachmentsPanel
          entityType="dept_request"
          entityId={req.id}
          canEdit={(req._mine || owner) && REQUEST_OPEN_STATUSES.concat("draft").includes(req.status)}
          inlineUpload
          /* ซิงก์กับบล็อกไฟล์บังคับเฉพาะใบที่มีบล็อกนั้น — ใบอื่นไม่ส่งอะไรเพิ่ม (แผงเดิมทุกตัวอักษร) */
          {...(requiredFilesSpec ? { onItemsChange: onAttachmentsChange, reloadKey: attachmentsReloadKey } : {})}
          /* การ์ดนี้กองทุกชนิดของคำร้องไว้ด้วยกัน ⇒ ไฟล์ที่ติดชนิด "สเปก / แบบงาน / บรีฟ" มีป้ายบอก (layout-nits D4)
             ⚠️ ป้ายขึ้นเฉพาะชนิดที่มีคนเลือก — แนบจากการ์ดนี้ = รูปอ้างอิง · /requests/new = อื่น ๆ ⇒ ไม่มีป้าย ·
                ไฟล์แบบ/ผังของบล็อกไฟล์บังคับ (ประเมินจากแบบ · S4) ลงชนิด `spec` ⇒ ขึ้นป้ายในการ์ดนี้ (ยอมรับแล้ว S4 V6)
             (กติกาอยู่ที่ `typePillOf` · เหตุที่ไม่เปิดทุกแผงอยู่ที่ prop `typePills` ของ AttachmentsPanel) */
          typePills
        />
      </DetailCard>
    </>
  );
  /* ⚠️ **สองการ์ดห่อด้วย `.stack`** — คอลัมน์ไฟล์ของจอใบประเมิน (`filesCol` ของ SurveyRequestView) เป็น flex
     ที่ไม่มี gap ⇒ วางสองการ์ดติดกันตรง ๆ = ขอบชนกัน 0px (โรคเดียวกับที่หัว `.stack` เล่าไว้)
     · ใบที่ไม่มีช่องไฟล์บังคับ = การ์ดเดียวเหมือนเดิมทุกตัวอักษร ไม่มีตัวห่อ */
  const attachmentsBlock = requiredFilesCard
    ? <div className={styles.stack}>{requiredFilesCard}{attachmentsCard}</div>
    : attachmentsCard;

  const showKindView = !!KindView && !editing;
  /* สิทธิ์ของคนดูที่หน้าของหัวข้อต้องรู้ — ลิงก์ที่เปิดไม่ได้ต้องไม่โชว์ (กติกา ui-visibility)
     · ใบประเมิน: คนที่ทำงานหน้างาน/จัดคิวได้ · นัด: รายงานนัดเปิดให้ฝ่ายขายอ่านได้ (`canViewVisitReport`) */
  const kindViewer = {
    canDecide: canSendSurveyResult({ role, department }),
    /* ⭐ กด "ออกเอกสาร" ประเมินได้ (หัวหน้า + ผู้วางคิว · มติเจ้าของ 19/10/2026) — ใช้เลือกข้อความของบล็อกเอกสารเท่านั้น
       ⚠️ ไม่ใช่สิทธิ์ส่งผล: `canDecide` ยังเป็นหัวหน้าเท่านั้น · หน้านี้ไม่มีปุ่มออกเอกสาร (กดที่ใบประเมิน) */
    canIssue: canIssueSurveyReport({ role, department }),
    canWork: canDoFieldWork({ role, department }) || canEditService({ role, department }),
    canOpenVisit: canViewVisitReport({ role, department }),
    isOpener: !!req._opener,
    isRequesterSide: !!req._mine,
  };

  /* ไฟล์แนบระดับหัวคำร้อง — เพิ่งมีที่แนบตั้งแต่ 2026-08-03 (เดิมแนบได้เฉพาะรายบรรทัด
     ของหัวข้อขอราคา → พัฒนากลิ่น/พัฒนาสูตร ที่ต้องมีรูปอ้างอิงมากที่สุดแนบไม่ได้เลย
     ต้องส่งกันทาง LINE) · ประกาศครั้งเดียวแล้ววางได้สองที่ตามโครงของหัวข้อ */
  return (
    <Workspace hideHeader back={back}>
      {/* หัวเรื่องพูดภาษาของชนิดคำร้อง — หน้านี้เคยเขียนว่า "เคสขอราคาวัสดุ" ทุกจุด
          ทั้งที่รับคำร้องหลายชนิด · พัฒนากลิ่นที่ขึ้นว่า "รายการ 0 · ตอบแล้ว 0/0"
          อ่านแล้วเหมือนข้อมูลหาย ไม่ใช่ชนิดที่ไม่มีบรรทัดตั้งแต่แรก
          ⭐ **หัวใบเดียวจบ** — สถานะ · รางก้าว · ข้อเท็จจริง · เนื้อคำร้อง · ไฟล์แนบ ·
          ปุ่ม เรียงตามลำดับที่คนอ่านจริง · ฝ่ายผู้ตอบขึ้นไปอยู่กับชนิดบน eyebrow
          เพราะสองอย่างนี้คือ "ใบนี้คืออะไร ส่งไปไหน" ซึ่งอ่านคู่กันเสมอ */}
      {/* ── เนื้ออ่านอย่างเดียวของใบ — **หลบให้โหมดแก้** (มติผู้ใช้ 2026-08-24) ─────
          ผู้ใช้ทัก: *"การกดแก้ไข ควรไม่มีรายละเอียด detail ของคำร้องสิ ควรโชว์แค่
          ส่วนที่เหมือนตอนสร้างคำร้อง"*
          🐞 ก่อนหน้านี้กดแก้แล้วได้ **ของเดียวกันสองชุดในหน้าเดียว**: ฟอร์มแก้ข้างบน
          กับหัวใบ/ตารางเอกสาร/การ์ดบริบทที่โชว์ค่าเดิมอยู่ข้างล่าง (วัดแล้วหน้ายาว
          2,937px) ⇒ พิมพ์ในฟอร์มแล้วข้างล่างไม่ขยับ อ่านเหมือนแก้ไม่ติด
          ⚠️ **ไม่ซ่อนทั้งหน้า** — ที่ยังอยู่คือของที่ฟอร์มไม่มี และคนกำลังแก้ต้องใช้:
            · แผงจัดการ — ปุ่ม "บันทึกการแก้ไข / ยกเลิก" อยู่ที่นั่น
            · ไฟล์แนบของคำร้อง — แท็บ "กำหนดและไฟล์" ของฟอร์มชี้มาที่การ์ดนี้ตรง ๆ
            · ความเคลื่อนไหว — เหตุผลที่ถูกตีกลับอยู่ในเธรด (`appendRequestEvent`)
              ซึ่งเป็นสิ่งที่คนกดแก้หลังโดนตีกลับกำลังตามอ่านพอดี */}
      {!editing && !showKindView && (
      <SalesDetailOverview
        eyebrow={`${requestKindLabel(req.kind)} · ถึง ${req.dept}`}
        title={req.docNo || `${requestKindLabel(req.kind)} (ร่าง)`}
        /* ⭐ ลูกค้าต่อท้ายหัวข้อเรื่องเป็นประโยคเดียว "ทำอะไร ให้ใคร" (ม-101) —
           เดิมลูกค้าเป็นช่องในแถบซึ่งหายไปทั้งใบเมื่อใบนั้นมีบรรทัด */
        description={
          <span className={styles.subject}>
            {req.title || requestKindLabel(req.kind)}
            {req.customerName ? (
              <>
                {" · ให้ "}
                {/* ⭐ รหัส AR อยู่ **หน้าชื่อ** (มติผู้ใช้ 2026-08-21) — กติกาเดียวกับ
                    ทุกหน้ารายละเอียด · เดิมห้อยท้ายชื่อเป็นชิป ซึ่งอ่านเป็นของแถมมากกว่า
                    ตัวชี้ทะเบียน และไม่ตรงแนวกับหน้าอื่น
                    ⚠️ nowrap — "AR-787" ที่ขึ้นบรรทัดใหม่ตรงขีดกลางอ่านเป็นคนละรหัส */}
                {req.refCustomer?.arCode ? (
                  <span className={styles.arCode}>{req.refCustomer.arCode}</span>
                ) : null}
                <b>{req.customerName}</b>
              </>
            ) : null}
          </span>
        }
        meta={peopleRow}
        /* ⚠️ **หัวใบไม่มีทั้งป้ายสถานะและปุ่มระดับใบ** — ทั้งสองอย่างอยู่การ์ด
           จัดการที่เดียว (ย้าย ไม่ก๊อป — บทเรียนรางขวารุ่นแรกที่พูดซ้ำหัวใบทุกบรรทัด) */
        facts={headerFacts}
      >

        {/* ⭐ **ผู้รับเรื่องย้ายไปอยู่บนราง** (แผน scent-dev-detail-fix-plan งวด 3) —
            ขั้น "รอรับเรื่อง" จบลงตอนมีคนรับ ⇒ ชื่อกับวันที่คือหลักฐานของขั้นนั้น
            ทรงเดียวกับรางของใบสั่งขายที่ทุกขั้นพกค่าจริงของใบ
            ⚠️ **ย้าย ไม่ก๊อป** — เคยมีทั้งชิปบนหัวใบและบรรทัดนี้พร้อมกัน แล้วมันพูดซ้ำ
            คำต่อคำ (ชื่อเดียวกัน วันที่เดียวกัน) ผู้ใช้ทักทันที (ม-101.2) · รอบนี้ก็เหมือนกัน
            บรรทัดนี้จึงเหลือเฉพาะ **รหัสสูตร** ซึ่งยังไม่มีที่อยู่อื่นบนหัวใบ */}
        {/* ⭐ **เลขที่เอกสารของ PDR** (mig 0271) — คนละเลขกับหัวเรื่องข้างบน
            ซึ่งเป็น `docNo` (เลขที่คำร้อง) · ที่นี่คือเลขที่พิมพ์บนกระดาษ FM-RD-01
            ⇒ คนที่ถือกระดาษอยู่ตรงหน้าต้องหาใบในระบบเจอด้วยเลขนี้
            ⚠️ อยู่บรรทัดนี้ ไม่ใช่ในแถบข้อเท็จจริง — แถบนั้นเหลือแต่เรื่องเวลาแล้ว
            (มติ ม-101 · ดู lib/requests/headerFacts.js) */}
        {(req.pdrRefNo || req.formulaCode) && (
          <p className={styles.headMeta}>
            {[
              req.pdrRefNo ? `เลขที่เอกสาร ${req.pdrRefNo}` : null,
              // PF · ชื่อ · วันที่ (มติเจ้าของ 13/11) — ค่าสดจากทะเบียน ถอยไปสำเนาบนใบ
              req.formulaCode ? `สูตร ${formulaLabel(req.refRequestFormula || { code: req.formulaCode, name: req.formulaName })}` : null,
            ].filter(Boolean).join(" · ")}
          </p>
        )}

        {/* ⭐ ขึ้นเฉพาะตอนยังเป็นร่าง — ส่งซ้ำแล้วค่าเดิมยังอยู่ในคอลัมน์ (เป็นประวัติ)
            แต่ไม่ควรค้างบนจอ ไม่งั้นใบที่แก้แล้วยังดูเหมือนถูกตีกลับอยู่ */}
        {req.status === "draft" && req.bounceReason && (
          <div className={styles.bounced}>
            <strong>{req.dept} ตีกลับให้แก้ไข</strong>
            {req.bouncedByName ? ` · ${req.bouncedByName}` : ""}
            {req.bouncedAt ? ` · ${fmtDate(req.bouncedAt)}` : ""}
            <ReadableText text={req.bounceReason} lines={6} />
          </div>
        )}
        {req.status === "cancelled" && req.cancelReason && (
          <div className={styles.cancelledReason}>
            <strong>เหตุผลที่ยกเลิก: </strong><ReadableText text={req.cancelReason} lines={4} />
          </div>
        )}

        {/* ⭐ **ไฟล์แนบย้ายไปคอลัมน์ขวา** (มติผู้ใช้ 2026-08-09) — มันเป็นของ *ทั้งใบ*
            เหมือนปุ่มระดับใบ · วางเป็นแถบกว้างใต้หัวใบทำให้จอแรกเป็นกล่องว่างเปล่า
            ครึ่งจอ ทั้งที่ส่วนใหญ่ไม่มีไฟล์ · ท้ายเธรดก็ไม่ใช่ที่ของมัน — เธรดมีที่แนบ
            ของตัวเองรายข้อความอยู่แล้ว (ของสองอันนี้คนละความหมาย: ของใบ vs ของบทสนทนา)
            ⚠️ **ที่เดียวแล้วทุกหัวข้อ** — คอลัมน์ขวามีครบทุกใบตั้งแต่ ม-123 */}
      </SalesDetailOverview>
      )}

      {/* ── โหมดแก้: หัวใบ ─────────────────────────────────────────────────
          ⭐ **ในหน้า ไม่ใช่โมดัล** — แบบฟอร์ม PDR ก็แก้ในหน้าอยู่แล้ว และปุ่มบันทึก/
          ยกเลิกอยู่ที่แผงจัดการที่เดียว (มติผู้ใช้ 2026-08-09) ⇒ ปุ่ม "แก้ไข" ปุ่มเดียว
          เปิดทั้งสองส่วนบนพื้นเดียวกัน ไม่มีโมดัลซ้อนหน้าที่กำลังแก้อยู่
          ⚠️ ช่องมาจาก `RequestEditableFields` ตัวเดียวกับฟอร์มเปิดคำร้อง — ห้ามวาง
          Input/Textarea เองที่นี่ (กฎ AGENTS.md · เคยเพี้ยนมาแล้ว 6 จุด) */}
      {/* ── โหมดแก้: **ฟอร์มตัวเดียวกับตอนเปิดคำร้อง** ───────────────────────
          ⭐ มติผู้ใช้ 2026-08-24: *"หน้าแก้ ไม่เหมือนหน้าสร้างหรอ … ในทุกๆหัวข้อ
          ตามกฎ สร้างเหมือนกับแก้"* — ก่อนหน้านี้ที่นี่ประกอบการ์ดของตัวเองจากช่องกลาง
          ไม่กี่ช่อง ⇒ ได้ฟอร์มที่ไม่มีแท็บ ไม่มีเกจ "ยังขาดอะไร" และลำดับช่องคนละแบบ
          กับที่คนเพิ่งกรอกมาตอนเปิดใบ · แบบฟอร์ม PDR ก็ถูกวาดแยกอีกที่หนึ่ง
          (ใน `ScentDevDetail`) ⇒ ใบพัฒนากลิ่นมีพื้นที่แก้สองแห่งในหน้าเดียว
          ⚠️ ตอนนี้เป็น `RequestForm` ตัวเดียวกัน ต่างกันแค่ props ตามที่ AGENTS.md
          อนุญาต — เหตุผลของแต่ละข้ออยู่ที่หัวพร็อพ `mode` ของฟอร์ม */}
      {editDraft && (
        <DetailCard
          icon={Pencil} eyebrow="EDIT" title="แก้ข้อมูลคำร้อง"
          className={styles.editCard} id="request-edit"
        >
          <RequestForm
            mode="edit"
            value={editDraft}
            onChange={setEditDraft}
            /* ⚠️ **สองด่าน สลับมือคนละจังหวะ** — คนที่แก้ PDR ได้อาจแก้หัวใบไม่ได้แล้ว
               (และกลับกัน) ⇒ เทาส่วนที่ไม่ใช่ของตัวเอง ไม่ใช่ซ่อน · server ตัดสิน */
            disabled={saving || !canEditInfo}
            pdrDisabled={saving || !pdrEditableInDraft}
            linesDisabled={saving || !canEditInfo || !!lineEditBlocker}
            linesNote={lineEditBlocker}
            /* ⭐ **สลับรูปแบบงานได้ถึงก่อนรับเรื่อง** (มติผู้ใช้ 2026-09-09) — ด่านตัวเดียว
               กับที่ API ใช้ (`variantSwitchError`) ⇒ ปุ่มที่เทาไว้กับคำตอบของเซิร์ฟเวอร์
               พูดประโยคเดียวกัน · ถามด้วยรูปแบบที่ **กำลังเลือกอยู่ในฟอร์ม** เพื่อให้
               ข้อความอัปเดตตามของที่คนกำลังจะทำ ไม่ใช่ค่าที่บันทึกไว้เมื่อวาน */
            variantLock={requestVariantLock(req) || requestVariantSideLock(!!req._mine, req.kind)}
            /* ⭐ ประเมินจากแบบ (S4 C-1 · §2.7) — ค่าต่างจากหน้าเปิดใบแค่ที่มา: สวิตช์มาจากคีย์ `drawingMethodEnabled`
               ของ GET ใบนี้ (ไม่มี `variantsPending`) · ใบมี id แล้ว ⇒ บล็อกไฟล์บังคับในฟอร์มอัปทันที (`requestId`)
               · หลังส่ง `variant` คือ "สิ่งที่ฝ่ายขายขอ" ไม่ใช่ตัวเลือก (`variantAskedOnly` — ด่านสถานะอยู่ที่ variantSwitch) */
            requestId={req.id}
            submittedAt={req.submittedAt || null}
            onAttachmentsChange={onAttachmentsChange}
            attachmentsReloadKey={attachmentsReloadKey}
            variantsOff={surveyVariantsOff(req.drawingMethodEnabled)}
            variantAskedOnly={requestVariantAskedOnly(req)}
            /* ── ของที่ใบที่บันทึกแล้วรู้ ฟอร์มรู้เองไม่ได้ (UAT S4 รอบ 4) ──
               · วิธีที่บันทึกไว้ — ไทล์ของวิธีที่สวิตช์ปิดยังกดกลับได้ก่อนบันทึก (ข้อ 8 · server ยังตีกลับเหมือนเดิม)
               · ราคาของการสลับ — ร่างที่หัวหน้าประเมินจากแบบไว้แล้ว สลับเป็นลงหน้างาน = ผลนั้นไม่ถูกใช้ (ข้อ 7 · O8)
               · ร่างที่ยังไม่เคยส่ง = ลบแล้วเปิดใหม่ได้ (ด่านเดียวกับปุ่มลบ `deleteRequestError` · ข้อ 3)
               · ยังไม่ถูกรับเรื่อง — คำใบ้ "หัวหน้า TS จะแจ้งวันส่งผลจริงหลังรับเรื่อง" จริงเฉพาะช่วงนี้ (ข้อ 10) */
            savedVariant={requestVariantChosen(req)}
            variantSwitchNotes={surveyIntakeSwitchNotes(req)}
            freshDraft={!deleteRequestError(req)}
            /* ⭐ ใบยืนยันหน้างาน (งวด S5 D-3) — ดีล/สถานที่/พื้นที่ยกมาจากใบต้นทาง ฟอร์มพูดประโยคล็อกของงวดแทนของ S4
               · ช่อง "วิธีประเมิน = ลงหน้างาน" ขึ้นเฉพาะตอนยังเป็นร่าง: หลังรับเรื่องหัวหน้าอาจสลับบางพื้นที่เป็นจากแบบแล้ว
                 (ป้าย "จากแบบ" รายพื้นที่ของรายการอ่านอย่างเดียวบอกแทน) · server ล็อกวิธีไว้ที่ 'standard' อยู่แล้ว (N25) */
            confirmLock={req.surveyConfirmLink?.confirmOf ? {
              mode: "edit",
              original: { docNo: req.surveyConfirmLink.confirmOf.docNo, missing: req.surveyConfirmLink.confirmOf.missing },
              showMethod: req.status === "draft",
            } : null}
            awaitingAck={["draft", "pending"].includes(req.status)}
            /* ⭐ ใบประเมินที่พื้นที่ที่ยังใช้อยู่ทุกพื้นที่ประเมินจากแบบ — `deskJob` (`surveyNeedsVisit === false` ของตัวโหลด · ค่าเดียวกับที่ทำให้
               ขั้นงานขึ้น "ประเมินจากแบบ") ⇒ คำใบ้ใต้วันเข้าพื้นที่บอกว่าวันที่กรอกไว้ไม่ถูกใช้ (มติเจ้าของ sales-q3 · S2b แก้หลังตรวจจอ)
               ⚠️ ใบปน / ใบที่ยังต้องลงหน้างาน / หัวข้ออื่น = `false` ⇒ ประโยคเดิม
               ⚠️ ร่างก็ได้ `true` ได้ (แถวพื้นที่ของร่างจากแบบ) — ฟอร์มรับไปใช้เฉพาะใบที่ส่งแล้ว (`variantAskedOnly` · `noVisitHint`)
                  เพราะไทล์ของร่างยังสลับเป็นลงหน้างานได้ */
            noVisit={deskJob}
            people={signerPeople}
            lockKind
            deferMentions
            showBlocker={false}
            /* ป้ายของสิ่งที่ล็อกไว้ — มาจากใบที่ server ประกอบให้แล้ว ไม่ต้องโหลด
               ทะเบียนดีล/ใบสั่งขาย/ใบเสนอราคาทั้งชุดมาแปล id เป็นชื่อ */
            lockedRefs={{
              deal: req.refDeal
                ? `${req.refDeal.code || req.dealId}${req.refDeal.title ? ` — ${req.refDeal.title}` : ""}`
                : req.dealId || "",
              // ช่อง "เลขที่โครงการ" ของฟอร์ม = รหัสดีล (P2d · เดิมเป็นรหัส/ชื่อโครงการ)
              dealCode: req.refDeal?.code || "",
              customer: req.customerName || "",
              customerId: req.customerId || null,
              // ม-164 PR-4 — ช่อง "ต่อจากคำร้อง" ไม่ให้เลือกตัวเอง · บรีฟรู้ว่าใบขายแก้ไขกลิ่นล้วนไหม
              requestId: req.id,
              salesOrderLines: req.salesOrderLines || [],
              quotation: req.refQuotation?.quoteNumber || req.quotationId || "",
              salesOrder: req.refSalesOrder?.orderNumber || req.salesOrderId || "",
              /* งวดที่ผูก (mig 0413) — งวดจริง (`linkedInstallment` ที่ server ประกอบ) หรือเลขในแผนของ QT ที่ยังรอใบสั่งขาย
                 · ฟอร์มแก้โชว์ให้อ่าน · แนบ/ถอดที่การ์ดการชำระของ SO */
              installment: req.linkedInstallment
                ? `งวด ${req.linkedInstallment.seq}${req.linkedInstallment.label ? ` · ${req.linkedInstallment.label}` : ""}${req.linkedInstallment.orderNumber ? ` (${req.linkedInstallment.orderNumber})` : ""}`
                : req.installmentSeq ? `งวด ${req.installmentSeq} ตามแผนใบเสนอราคา — ผูกเมื่อออกใบสั่งขาย` : "",
            }}
            billBaseAmount={req.billBaseAmount ?? null}
            /* ค่าที่แบบฟอร์ม PDR เติมให้ (ผู้ติดต่อ · ที่อยู่ 1.7 · ดีล) — server ประกอบไว้แล้ว
               หน้านี้ไม่ได้โหลดทะเบียนลูกค้ามา ⇒ ไม่ส่ง = ช่องเส้นประทั้งแผงในโหมดแก้ */
            pdrContext={req.pdrContext || null}
            /* ทะเบียนที่ช่อง "อ้างอิงเพิ่ม" กับตารางบรรทัดต้องใช้ — โหลดตอนกดแก้
               เท่านั้น (ใบส่วนใหญ่ไม่เคยถูกแก้ ⇒ ไม่ต้องจ่ายตอนเปิดอ่าน) */
            quotations={editRefs.quotations}
            salesOrders={editRefs.salesOrders}
            products={editRefs.products}
            productTypes={productTypes}
            scents={registry.scents}
            /* ทะเบียนสูตร — บรรทัด MSDS ของ FG ที่ยังไม่ผูกสูตรเลือกสูตรในฟอร์มแก้ (ม-167 · ฟอร์มเดียวกับตอนเปิดใบ) */
            formulas={registry.formulas}
            me={me}
          />
        </DetailCard>
      )}

      {/* ⭐ **แถวบริบทเต็มความกว้าง ทรงเดียวกับหน้าใบสั่งขาย** (โจทย์ผู้ใช้ 2026-08-18
          "เอาหน้ารายละเอียดใบสั่งขายเป็นตัวอย่าง") — การ์ดบริบทสามใบเคยต่อคิวอยู่ใน
          รางขวา 330px ⇒ วัดจริงบนใบ SB-26080010: รางสูง 1992px ส่วนคอลัมน์เนื้อสูง
          693px = ครึ่งล่างของหน้าเป็นรางเดี่ยวกับที่ว่าง 1026px ข้าง ๆ
          ⚠️ ทุกหน้ารายละเอียดของระบบวางบริบทแบบนี้อยู่แล้ว (ใบสั่งขาย · ดีล · โครงการ ·
          ลีด · งาน) — หน้าคำร้องเป็นหน้าเดียวที่ยัดไว้ในราง
          ⭐ ลำดับ ลูกค้า › โครงการ › ดีล › ใบสั่งขาย = ลำดับเดียวกับหน้าใบสั่งขาย
          (มติผู้ใช้ 2026-08-13 "ใครซื้อ → งานอยู่โครงการไหน → รอบขายไหน → ใบไหนต้นทาง")
          ⚠️ โชว์เฉพาะที่อ้างจริง — ใบที่ไม่ผูกโครงการไม่ต้องมีการ์ดเปล่า */}
      {/* ⚠️ โหมดแก้ไม่ต้องมี — แท็บ "งาน" ของฟอร์มโชว์ ลูกค้า/โครงการ/ดีล/ใบที่อ้าง
          ครบอยู่แล้ว (ช่องที่ถูกล็อก) ⇒ วางซ้ำคือของเดียวกันสองที่ในจอเดียว */}
      {!editing && !showKindView
        && (req.refCustomer || req.refDeal || req.quotationId || req.salesOrderId
          || req.continuesRequest || req.continuedBy?.length) && (
        <ContextGrid className={styles.contextRow}>
          {req.refCustomer && (
            <ContextCard
              href={`/database/customers/${req.refCustomer.id}`}
              icon={Building2}
              eyebrow="ลูกค้า"
              title={req.refCustomer.name || req.customerName}
              subtitle={req.refCustomer.arCode || undefined}
              facts={[{ label: "ผู้ติดต่อ", value: req.refCustomer.contactPerson }]}
            />
          )}
          {/* การ์ด "โครงการ" ถูกถอด (ยุบดีล/โครงการ P2d · มติเจ้าของ 13/11/2026 ④) — ดีลคือหน่วยเดียว */}
          {/* /sa/deals คือ URL คงที่ (rewrite ใน next.config) — เส้น
              /sales-planning/deals โดน redirect หนึ่งเด้ง */}
          {req.refDeal && (
            <ContextCard
              href={`/sa/deals/${req.refDeal.id}`}
              icon={Handshake}
              eyebrow="ดีล"
              title={req.refDeal.title || req.refDeal.code || req.refDeal.id}
              subtitle={req.refDeal.code || undefined}
            />
          )}
          {/* ⭐ **ใบสั่งขายที่หายไปทั้งใบ** (ผลตรวจ 2026-08-17) — `refSalesOrder`
              มากับ payload อยู่แล้วแต่ไม่เคยถูกเรนเดอร์ ⇒ ลิงก์เดินทางเดียว:
              หน้าใบสั่งขายชี้มาที่คำร้อง (เลน "บรีฟกลิ่น") แต่กลับไม่ได้
              ⚠️ **ไม่ใส่ `facts` จำนวนกลิ่นที่นี่** — การ์ดสรุปบนรางบอกไปแล้ว
              ใส่ซ้ำก็ได้ตัวเลขเดียวกันสองที่ที่ต้องคอยดูแลให้ตรงกัน */}
          {/* ⭐ ใบเสนอราคาย้ายขึ้นมาจากรางขวา (มติผู้ใช้ 2026-08-18) — เดิมอยู่ในการ์ด
              "อ้างอิงของใบนี้" ของแผงใบวางบิล ซึ่งทำให้บริบทของใบแตกเป็นสองที่:
              ลูกค้า/โครงการ/ดีล/SO อยู่แถวบน แต่ QT อยู่รางขวา · แถมใบสั่งขายโผล่
              ซ้ำทั้งสองที่ ⇒ ยุบมาไว้แถวเดียวตามลำดับ "ใครซื้อ → โครงการ → รอบขาย
              → ใบไหนต้นทาง" เหมือนหน้าใบสั่งขาย
              ⚠️ **ผูกไว้แต่ตามกลับไม่เจอ = ใบถูกลบ ต้องบอกตรง ๆ** (กติกาเดิมของการ์ด
              ที่ถูกยุบมา) ⇒ เงื่อนไขดูที่ `quotationId` ไม่ใช่ `refQuotation`
              ไม่งั้นใบที่ต้นทางถูกลบจะเงียบหายไปทั้งการ์ด */}
          {req.quotationId && (
            <ContextCard
              href={req.refQuotation ? `/sa/quotations/${req.quotationId}` : undefined}
              icon={FileText}
              eyebrow="ใบเสนอราคา"
              title={req.refQuotation?.quoteNumber || "ถูกลบไปแล้ว"}
            />
          )}
          {req.salesOrderId && (
            <ContextCard
              href={req.refSalesOrder ? `/sa/sales-orders/${req.salesOrderId}` : undefined}
              icon={FileText}
              eyebrow="ใบสั่งขาย"
              title={req.refSalesOrder?.orderNumber || "ถูกลบไปแล้ว"}
            />
          )}
          {/* ⭐ ม-164 PR-4 — ลิงก์ "ต่อจากคำร้อง" สองทาง: ใบนี้ต่อจากใบไหน · ใบไหนต่อจากใบนี้ (ใบที่ปิดแล้วไม่เปิดกลับ) */}
          {req.continuesRequest && (
            <ContextCard
              href={`/requests/${req.continuesRequest.id}`}
              icon={FileText}
              eyebrow="ต่อจากคำร้อง"
              title={req.continuesRequest.docNo || req.continuesRequest.id}
              subtitle={REQUEST_STATUS_LABELS[req.continuesRequest.status] || req.continuesRequest.status}
            />
          )}
          {(req.continuedBy || []).map((next) => (
            <ContextCard
              key={next.id}
              href={`/requests/${next.id}`}
              icon={FileText}
              eyebrow="มีคำร้องต่อจากใบนี้"
              title={next.docNo || next.id}
              subtitle={REQUEST_STATUS_LABELS[next.status] || next.status}
            />
          ))}
        </ContextGrid>
      )}

      {/* ⭐ **ใบสั่งขายที่ลูกค้าซื้อเพิ่ม** (ม-164 · PR-2) — เฉพาะพัฒนากลิ่น (`attachedOrders` มาจาก findRequest
          เฉพาะหัวข้อที่ปิดใบด้วยการกระทบยอด SO) · ปุ่มแนบ/ถอดเป็นของฝั่งผู้ขอ (`_mine` = canManageRequest ของ server)
          ⚠️ การ์ดคืน null เองเมื่อไม่มี SO แนบและคนดูทำอะไรไม่ได้ — RD เห็นการ์ดเฉพาะตอนมีใบแนบ */}
      {!editing && !showKindView && Array.isArray(req.attachedOrders) && (
        <ScentOrdersCard
          request={req}
          attachOpen={attachOpen}
          onAttachOpenChange={setAttachOpen}
          canAct={!!req._mine}
          saving={saving}
          onToast={setToast}
          onAttach={(salesOrderId) => call("/sales-orders", {
            method: "POST", body: JSON.stringify({ salesOrderId }),
          }, "แนบใบสั่งขายแล้ว")}
          onDetach={(salesOrderId) => call(`/sales-orders/${encodeURIComponent(salesOrderId)}`, {
            method: "DELETE",
          }, "ถอดใบสั่งขายแล้ว")}
        />
      )}

      {/* ⭐ **โครงเดียวทุกหัวข้อ** (ม-123 — จบการย้ายทีละหัวข้อที่เริ่มไว้ 2026-08-09):
          การ์ดขวา DOCUMENT CONTROL ถือ สถานะ + รางแนวตั้ง + ปุ่มระดับใบ **ที่เดียว**
          (หัวใบ/ท้ายเธรดไม่มีปุ่ม — ย้าย ไม่ก๊อป · บทเรียนรางขวารุ่นแรกที่ถูกยุบเพราะ
          การ์ดพูดซ้ำหัวใบทุกบรรทัด) */}
      {/* ⭐ **หน้าของหัวข้อ** (ประเมินพื้นที่ · แบบ A ไทม์ไลน์ · มติเจ้าของ 25/09) — หัวใบ · งานตอนนี้ · พื้นที่ ·
          รายละเอียด · เธรด+ไฟล์ · ปุ่มระดับใบชุดเดียวกับการ์ดจัดการ (`requestActions`) แค่วางคนละที่
          ⚠️ โหมดแก้กลับไปโครงกลาง — ปุ่ม "บันทึกการแก้ไข" อยู่บนการ์ดจัดการ */}
      {showKindView ? (
        <KindView
          request={req}
          today={today}
          viewer={kindViewer}
          people={directory}
          peopleLoading={directoryLoading}
          actions={requestActions}
          /* ประโยคที่ขึ้นแทนปุ่มของก้าวปัจจุบัน (งานโต๊ะ: คนของฝ่ายที่รับปากวันส่งผลไม่ได้) — ใบอื่น = ลิสต์ว่าง */
          stepNotes={deskPlannerNote ? [deskPlannerNote] : []}
          busy={saving}
          thread={threadBlock}
          attachments={attachmentsBlock}
          onRefresh={refreshQuietly}
          refreshStalled={refreshStalled}
          /* ⭐ งวด S5: ปุ่มที่พร้อมพาไปฟอร์มของใบยืนยันหน้างาน (`action.href` จาก server) — ปุ่มที่ติดด่านไม่ถึงตัวนี้
             (`GatedAction` ของ view บอกเหตุแทน) · ใครกดได้ server ตัดสินแล้วใน `surveyConfirmLink.action` */
          onDrawingConfirm={(action) => router.push(action.href)}
        />
      ) : (
      <DetailPageLayout
        className={styles.detailLayout}
        asideLabel="จัดการคำร้อง"
        /* ⭐ จอแคบให้การ์ดจัดการขึ้นก่อนเนื้อ — หน้านี้ปุ่มระดับใบ **ทั้งชุด** อยู่บน
           การ์ดนั้นที่เดียว (ม-122) และไม่มีแถบก้าวท้ายเธรดเป็นทางเข้าสำรองแล้ว
           ⇒ ที่ ≤1050px ปุ่มเดียวของใบเคยไปอยู่ก้นหน้า (วัดจริง y=1843 จาก 2269)
           ⚠️ หน้าที่ "เนื้อ" คือคำถามแรกไม่ควรเปิดโหมดนี้ตามไปเฉย ๆ — ดูคอมเมนต์
           ที่ `DetailPageLayout` ก่อน */
        controlFirst
        aside={(
          <>
            {/* ⭐ **ปุ่มระดับใบอยู่บนการ์ดจัดการ** (ม-122) — ทรงเดียวกับหน้า QT/SO/
                บัญชีที่ใช้ `DocumentControlCard` ตัวเดียวกันอยู่แล้ว ⇒ ทั้งเว็บวางปุ่ม
                ระดับเอกสารที่เดียวกัน
                ⚠️ ไม่มีหัวข้อ/คำใบ้แยกบนการ์ด — รางข้างบนพูดประโยคเดียวกันอยู่แล้ว
                (บั๊กเดิมของรางขวารุ่นแรก: การ์ดพูดซ้ำทุกบรรทัดจนต้องยุบทิ้ง) */}
            {/* ⭐ `statusDescription` + `notices` — สองช่องที่การ์ดกลางมีให้อยู่แล้ว
                แต่หน้านี้ปล่อยว่างมาตลอด (หน้าใบสั่งขายใช้ครบ) · ผลคือใบที่ไม่มีปุ่มให้
                คนคนนี้กด จะเห็นแค่การ์ดเปล่า ไม่มีอะไรบอกว่ารออะไรหรือต้องไปบอกใคร
                · statusDescription = ก้าวปัจจุบันบนราง (ก้อนเดียวกับที่รางวาด — ไม่ได้
                  เขียนประโยคใหม่ให้ต้องคอยดูแลให้ตรงกัน)
                · notices = อุปสรรคที่เป็นของ "คนที่กำลังดูอยู่" ณ ตอนนี้ */}
            <DocumentControlCard
              title="จัดการคำร้อง"
              /* ⚠️ **ป้ายมาจาก `requestStatusView` ไม่ใช่ `status` ดิบ** (มติผู้ใช้
                 2026-08-19) — ใบที่รับเรื่องแล้วแต่ยังไม่แจ้งวันต้องอ่านว่า "รอกำหนดส่ง"
                 ไม่ใช่ "กำลังดำเนินการ" ซึ่งฟังเหมือนมีวันแล้ว */
              status={requestStatusView(req).label}
              statusColor={requestAwaitingDue(req) ? "var(--amber)" : STATUS_TONE[req.status]}
              /* ⭐ **ปิดแล้วกี่ฝั่ง — ประโยคเดียวกับบรรทัดใต้ป้ายในตาราง** (ม-145) — ผู้ใช้เจอ
                 "ตารางว่ายังไม่ปิด แต่เข้ามาในใบมีการกดแล้ว" เพราะสองจอเล่าคนละแบบ ·
                 ใบที่มีตราอย่างน้อยหนึ่งฝั่งจึงบอก ปิดแล้วกี่ฝั่ง · ฝั่งไหนวันไหน · รอใคร
                 ⚠️ ใบที่ปิดก่อนกฎสองฝั่ง (ตราไม่ครบแต่ปิดแล้ว) ยังใช้โน้ตของรางเดิม
                 ("ปิดโดย … · วันที่") — ไม่มีสองฝั่งให้เล่า */
              statusDescription={closureLine && !(closureLine.complete && closureLine.done < 2)
                ? closureLine.full
                : workflowSteps[workflowIndex]?.hint}
              workflowSteps={workflowSteps}
              primaryAction={requestActions.primaryAction}
              secondaryActions={requestActions.secondaryActions}
              dangerActions={requestActions.dangerActions}
              busy={saving}
              /* ⚠️ ป้ายเปล่า ไม่ทาสีเอง — โทนตั้งต้นของป้ายเป็นกลางอยู่แล้ว และนี่คือ
                 ข้อเท็จจริง (ตอนนี้เป็นของฝ่ายไหน) ไม่ใช่คำเตือน */
              notices={controlNotices.length ? (
                <>{controlNotices.map((text) => <span key={text} className="ui-badge">{text}</span>)}</>
              ) : null}
            />
            {/* ⚠️ **การ์ดบริบทไม่อยู่ในรางแล้ว** (2026-08-18) — ย้ายขึ้นไปเป็นแถว
                `ContextGrid` เต็มความกว้างใต้หัวใบ ทรงเดียวกับหน้าใบสั่งขาย/ดีล/โครงการ
                · ย้าย ไม่ก๊อป: ห้ามวางกลับที่นี่อีก ไม่งั้นได้ลิงก์เดียวกันสองที่ */}
            {/* การ์ดรายหัวข้อ — ส่งก้อนชุดเดียวกับ KindDetail แล้วให้หัวข้อหยิบ
                ของตัวเอง (แพตเทิร์น ม-34 เดียวกับเนื้อกลางหน้า) */}
            {KindPanel && (
              <KindPanel
                request={req}
                docBoard={docBoard}
                formulaBoard={formulaBoard}
                board={board}
                briefSummary={briefSummary}
                /* ม-165 — การ์ดพัฒนากลิ่น/สูตรนับ "ส่งไป n วัน" จากวันเดียวกับตาราง (ห้ามอ่านนาฬิกาตอนเรนเดอร์) */
                today={today}
              />
            )}
            {/* ⚠️ **ประวัติการทำรายการกับไฟล์แนบไม่อยู่ในรางแล้ว** (2026-08-18) —
                ลงไปท้ายคอลัมน์เนื้อ ตำแหน่งเดียวกับ AUDIT TRAIL ของหน้าใบสั่งขาย
                เหตุผลเป็นเรื่องสัดส่วน ไม่ใช่รสนิยม: วัดบน SB-26080010 ก่อนย้าย
                ราง 1992px vs เนื้อ 693px ⇒ ของ "เย็น" สองใบนี้ดันรางลงไปอีก 264px
                ในคอลัมน์ 330px ทั้งที่ข้าง ๆ ว่าง 1026px */}
          </>
        )}
      >
        {requestBodyBlock}
        {/* ⭐ สแต็กเดียวคุมระยะของทุกก้อนในคอลัมน์นี้ (ม-121) — เดิมเป็น `<div>` เปล่า
            ⇒ `gap` ของ `.main` ตกไม่ถึงลูก การ์ดทุกใบชนกัน 0px */}
        <div className={styles.stack}>

      {/* ⭐ **เนื้อของหน้าเลือกตามหัวข้อ** (ม-34) — หน้านี้เหลือหน้าที่ "เปลือก":
          หัวใบ · เธรด · โมดัลของแต่ละก้าว · ส่วนที่ต่างกันรายหัวข้อ (PDR · ตารางสรุป ·
          กระทบยอด SO · การ์ดรายแถว) อยู่ในไฟล์ของหัวข้อนั้น
          ⚠️ เพิ่มหัวข้อใหม่ **ห้ามมาแก้ไฟล์นี้** — ลงทะเบียนที่ `details/index.js` */}
      {/* ⚠️ **ส่งของทุกหัวข้อไปให้ครบ แล้วให้ component ของหัวข้อหยิบตัวของตัวเอง**
          — เลือกให้ที่นี่ต้องรู้ว่าหัวข้อไหนใช้ก้อนไหน ซึ่งเป็นความรู้ของหัวข้อ ไม่ใช่
          ของเปลือก (ม-34) · เคยเขียนเป็น `docBoard.length ? … : …` ซึ่งเดาจากข้อมูล
          ⇒ ใบร่างที่ยังไม่มีแถวจะตกไปใช้ก้อนของหัวข้ออื่นเงียบ ๆ */}
      {/* `rowStep` = ปุ่มก้าวติดแถวในตาราง (มติผู้ใช้ 2026-08-09) — ก้าวรายแถว
          อยู่ในตารางของหัวข้อที่เดียว แถบท้ายเธรดไม่รับก้าวระดับใบแล้ว */}
      {/* ⚠️ โหมดแก้ไม่ต้องมี — ตารางรายการของหัวข้อคือของชุดเดียวกับรางในแท็บ
          "รายละเอียด" ของฟอร์ม · และที่ขั้น draft/pending (ขั้นเดียวที่แก้ได้) ยังไม่มี
          แถวไหนเดินก้าว ⇒ คอลัมน์สถานะ/ก้าวถัดไปว่างทั้งตารางอยู่แล้ว */}
      {!editing && (
      <KindDetail
        request={req}
        categories={productTypes}
        /* ⭐ ทางเข้าจอทำงานของ TS บนใบประเมิน — โชว์เฉพาะคนที่เปิดจอนั้นได้จริง
           (ไม่มีสิทธิ์ = ไม่โชว์ ไม่ใช่โชว์แล้วกดไปเจอ 403) */
        canWorkSurvey={canDoFieldWork({ role, department }) || canEditService({ role, department })}
        canEditAttachments={(req._mine || owner)
          && REQUEST_OPEN_STATUSES.concat("draft").includes(req.status)}
        rowStep={{
          // ⭐ ใบยังไม่ถูกรับเรื่อง = ยังไม่มีก้าวรายแถวให้กด (มติผู้ใช้ 2026-08-20)
          requestPending: req.status === "pending",
          // ป้าย "รอใคร" ของก้าวรายแถว — ชื่อฝ่ายจริงทั้งสองฝั่ง (มติผู้ใช้ 2026-08-20)
          deptLabel: requestSideLabel(req, "dept"),
          requesterLabel: requestSideLabel(req, "requester"),
          canDept: canAnswer,
          canRequester: !!req._mine && REQUEST_OPEN_STATUSES.includes(req.status),
          busy: saving,
          onHop: (row, hop, outcome) => openHop(row, hop, outcome),
          onPrice: (row) => setPricing({ item: row }),
          // ม-159 — Ingredient List ของสูตรเป็นก้าวแยกจากราคา (ครบสองอย่างถึงจบแถว)
          onIngredients: (row) => setIngredientItem(row),
          // ม-157 — ส่ง direction เพิ่มจากแถวพัฒนาสูตรที่ส่งแล้ว (เมนู ⋯ ของแถว · เฉพาะฝ่ายที่ตอบ)
          onAddDirection: canAnswer ? openDirection : null,
          /* ม-164 PR-3 — เมนู ⋯ ของแถวพัฒนากลิ่น (ฝั่งผู้ขอ · ใบเปิดอยู่): "ไม่เอา" เป็นคอนเฟิร์ม ·
             ระบุของแถมเมื่อใบเกินที่จ่ายที่ยังไม่ระบุ (ขึ้นเฉพาะตอนเกี่ยว — ไม่ใช่ปุ่มที่ติดด่าน) */
          topupMenuOf: req._mine && REQUEST_OPEN_STATUSES.includes(req.status) && req.status !== "pending"
            ? (item) => [
              item.lineKind === "scent_dev" && item.outcome === "rejected" && {
                id: "reconfirm", label: "เปลี่ยนเป็นคอนเฟิร์ม", onClick: () => openHopModal(item, "reconfirm"),
              },
              item.lineKind === "scent_dev" && item.outcome === "confirmed" && !item.freebieReason
                && unexplainedOver(req) > 0 && {
                id: "freebie", label: "ระบุว่าเป็นของแถม", onClick: () => openHopModal(item, "freebie"),
              },
            ].filter(Boolean)
            : null,
        }}
        saving={saving}
        /* ⭐ หัวข้อที่แก้ของกลาง (ทะเบียนกลิ่น/สูตร) ได้จากในใบ ต้องบอกเปลือกให้
           โหลดใบใหม่ — ค่าที่ตารางโชว์เป็นค่าสดที่มากับ payload ของใบ (ม-129) */
        onReload={load}
        /* ปุ่มลงมือของ "ก้อนงาน" ในตารางสรุป — พัฒนากลิ่นใช้เป็นปุ่มส่งงานรายบรีฟ
           ส่วนพัฒนาสูตรใช้เป็นปุ่มส่งรวบหลายแถว (ทั้งคู่คือของที่เคยอยู่บน Control Panel) */
        onDeliver={openDelivery}
        /* ⭐ ปุ่มแจกกลิ่นในแถวของบรีฟ (mig 0350) — `blockerOf` เรียกด่านฝั่งเดียวกับ
           API ทีละก้อน ⇒ กลิ่นที่ส่งไปแล้วยังเห็นปุ่ม แต่กดแล้วบอกเหตุ */
        perfumerStep={{
          canAssign: canAssignPerfumer,
          blockerOf: (g) => assignBriefPerfumerError(req, g, {}) || "",
          onAssign: setAssignBrief,
        }}
        bulkReady={{
          count: bulkReadyRows(req.items || []).length,
          onOpen: () => setBulkReady({
            rows: bulkReadyRows(req.items || []).map((item) => ({
              item, formula: formulaDraftFor(item),
            })),
          }),
        }}
        board={board}
        briefSummary={briefSummary}
        formulaBoard={formulaBoard}
        docBoard={docBoard}
        today={rowToday}
        due={dueCell}
      />
      )}

      {threadBlock}

      {/* ⭐ ก้าวถัดไปอยู่ **ท้ายเธรด** ไม่ใช่บนรางรายแถว (ม-36 ก) — เธรดเป็นแกน
          ของหน้า สถานะกับบทสนทนาอยู่สายเดียวกัน แล้วจบด้วย "ต้องทำอะไรต่อ"
          ⭐ **ปักหมุดล่างจอ** (มติผู้ใช้ 2026-08-08 · อาการ "ไม่รู้ว่าต้องทำอะไรต่อ") —
          ใบที่คุยกันมา 20 ข้อความต้องเลื่อนผ่านทั้งเธรดกว่าจะเจอปุ่ม
          ⚠️ **ปักหมุด ไม่ใช่ย้าย** — ปุ่มยังอยู่ที่เดียวตามที่ ม-49/ม-57 บังคับ
          เปลี่ยนแค่ว่ามันติดจออยู่ตลอดระหว่างเลื่อนอ่าน
          ⚠️ **ต้องอยู่นอก `DetailCard`** — `.card { overflow: hidden }` ตัด sticky ทิ้ง
          ทันที (พิสูจน์ในเบราว์เซอร์ 2026-08-08) · ตำแหน่งบนหน้ายังท้ายเธรดเหมือนเดิม */}

      {attachmentsBlock}

      {/* ⚠️ **ไม่มีการ์ด `UpdateLog` แยกแล้ว** (มติผู้ใช้ 2026-08-18) — เหตุการณ์ระบบ
          กลับไปเรียงในสายเดียวกับข้อความคนที่การ์ด "ความเคลื่อนไหวของคำร้อง" ข้างบน
          · `UpdateLog` ยังอยู่ในระบบให้ entity อื่นใช้ ห้ามเอากลับมาที่หน้านี้
          เพราะแถวชุดเดียวกันจะโผล่สองกล่อง */}
        </div>
      </DetailPageLayout>
      )}

      {/* ⭐ **ยังไม่จบ** (มติผู้ใช้ 2026-08-20 · ปิดสองฝั่ง) — ถอนตราปิดที่กดไปแล้ว
          ⚠️ บังคับเหตุผล: ใบเด้งกลับมาโดยไม่มีใครรู้ว่าติดอะไร คือใบที่จะวนอีกรอบ */}
      <Modal
        open={reopen !== null} onClose={() => setReopen(null)} size="sm" dismissible={!saving}
        title="ยังไม่จบ — เปิดเรื่องกลับมา"
      >
        {reopen && (
          <>
            <div className="form-group">
              <label htmlFor="reopen-why">ยังเหลืออะไร *</label>
              <Textarea
                id="reopen-why" rows={3} maxLength={500}
                value={reopen.reason} disabled={saving}
                placeholder="เช่น กลิ่นที่ส่งมายังไม่ได้ให้ลูกค้าดม · ขอเอกสารเพิ่มอีกฉบับ"
                onChange={(e) => setReopen({ ...reopen, reason: e.target.value })}
              />
            </div>
            {/* ⭐ **ใครทำต่อ** (มติผู้ใช้ 2026-09-29 · mig 0391) — ใบไปอยู่คิวฝั่งที่เลือกพร้อมป้าย "ยังไม่จบ"
                🐞 เดิมคิวเดาจากตัวงาน ⇒ SA กดให้ RD แก้กลิ่นแต่ใบไปค้างคิว SA เอง · ไม่มีกฎไหนเดาถูกทุกใบ
                (วัดของจริง 6 ใบ) จึงให้คนกดตอบ · บังคับเลือก ไม่มีค่าเริ่มต้น — ค่าเริ่มต้นคือการเดาอีกรอบ */}
            <div className="form-group">
              <label id="reopen-wait-label">ใครต้องทำต่อ *</label>
              <OptionTiles
                ariaLabel="ใครต้องทำต่อ"
                value={reopen.waitSide}
                disabled={saving}
                onChange={(waitSide) => setReopen({ ...reopen, waitSide })}
                options={["dept", "requester"].map((side) => ({
                  value: side,
                  label: requestSideText(req, side, "ทำต่อ"),
                  description: (requestActorSide({ department }, req) === side ? "ฝั่งฉันเอง · " : "")
                    + (side === "dept" ? "เช่น แก้งาน · ส่งของเพิ่ม · แจ้งกำหนดส่ง" : "เช่น รอลูกค้าตอบ · ส่งข้อมูลเพิ่ม"),
                }))}
              />
              <small className={styles.hint}>
                ตราปิดที่กดไปแล้วจะถูกถอน · ใบขึ้น &ldquo;ยังไม่จบ&rdquo; ในคิวฝั่งที่เลือก จนกว่าฝั่งนั้นจะตอบหรือขยับงาน
              </small>
            </div>
            {/* ⭐ **กดแล้วเอกสารประเมิน (SU) ใช้ไม่ได้ทันที** — โมดัลต้องบอกผลก่อนกด (กติกา #1223 · PR-3 §5.2)
                ⚠️ อ่านคีย์ `surveyDocument` อย่างเดียว (หัวข้ออื่นไม่มีคีย์ ⇒ ไม่มีบรรทัด) · คนของฝ่ายที่ไม่มีสิทธิ์เอกสาร
                   ก็ได้ `voids` มาพอให้บรรทัดนี้ขึ้น (ผู้วางคิวได้ก้อนเต็มตั้งแต่ 19/10) · ใบที่ยังไม่ตอบ การเปิดกลับไม่แทนที่อะไร ⇒ lib คืน null */}
            {reopenDocumentLine ? <StatusNotice tone="warning">{reopenDocumentLine}</StatusNotice> : null}
            <div className={`action-bar ${styles.modalActions}`}>
              <Button variant="quiet" disabled={saving} onClick={() => setReopen(null)}>ยกเลิก</Button>
              <Button
                tone="danger" disabled={saving || !reopen.reason.trim() || !reopen.waitSide}
                onClick={() => call("", {
                  method: "PATCH",
                  body: JSON.stringify({ action: "reopen", reason: reopen.reason, waitSide: reopen.waitSide }),
                }, "เปิดเรื่องกลับมาแล้ว").then((ok) => { if (ok) setReopen(null); })}
              >
                ยังไม่จบ
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* ⭐ **ปิดใบโดยไม่ได้ประเมิน** (แผน §5E ③) — ก้าวเดียวที่พาใบซึ่งรับเรื่องไปแล้ว
          แต่ไม่มีผลให้ส่ง ออกจากคิวได้ · ต่างจาก "ยกเลิก" เพราะงานเกิดขึ้นจริงแล้ว
          ⚠️ **เป็นก้าวทางเดียว** — ปิดแล้วปุ่ม "ยังไม่จบ" หายไปด้วย (`reopenRequestError`
            ตัดที่ `status === 'closed'`) ⇒ โมดัลต้องบอกตรง ๆ ไม่ใช่ถามลอย ๆ */}
      <Modal
        open={closeUnassessed !== null} onClose={() => setCloseUnassessed(null)} size="sm"
        dismissible={!saving}
        title="ปิดใบโดยไม่ได้ประเมิน"
      >
        {closeUnassessed && (
          <>
            <div className="form-group">
              <label htmlFor="close-unassessed-why">ปิดเพราะอะไร *</label>
              <Textarea
                id="close-unassessed-why" rows={3} maxLength={500}
                value={closeUnassessed.reason} disabled={saving}
                placeholder="เช่น ลูกค้ายกเลิกโครงการทั้งหมด · ดีลล่ม ไม่ต้องเข้าพื้นที่แล้ว"
                onChange={(e) => setCloseUnassessed({ ...closeUnassessed, reason: e.target.value })}
              />
              {/* ปุ่มจางต้องบอกเหตุเป็นตัวหนังสือ — และบอกว่าใครจะอ่านข้อความนี้ */}
              <small className={styles.hint}>
                {closeUnassessed.reason.trim().length >= 10
                  ? "ผู้ขอจะเห็นเหตุผลนี้ในกระดิ่ง · ใบจบถาวร เปิดกลับไม่ได้"
                  : "ต้องบอกเหตุผลอย่างน้อย 10 ตัวอักษร — ผู้ขอจะเห็นข้อความนี้"}
              </small>
              {/* ⚠️ นัดที่ยังเปิดอยู่ไม่ถูกยกเลิกให้ — ระบบไม่ปิดนัดตามใบทั้งเส้นทางนี้และ
                  เส้นยกเลิก ⇒ บอกไว้ ดีกว่าให้ช่างขับไปถึงหน้างานของใบที่ปิดไปแล้ว */}
              <small className={styles.hint}>
                นัดที่ลงตารางช่างไว้แล้วจะไม่ถูกยกเลิกให้ — ถ้ามี ให้ไปยกเลิกที่ตารางช่างเอง
              </small>
            </div>
            <div className={`action-bar ${styles.modalActions}`}>
              <Button variant="quiet" disabled={saving} onClick={() => setCloseUnassessed(null)}>
                ยกเลิก
              </Button>
              <Button
                tone="danger"
                disabled={saving || closeUnassessed.reason.trim().length < 10}
                onClick={() => call("", {
                  method: "PATCH",
                  body: JSON.stringify({ action: "close-unassessed", reason: closeUnassessed.reason }),
                }, "ปิดใบแล้ว — ผู้ขอได้รับแจ้ง").then((ok) => { if (ok) setCloseUnassessed(null); })}
              >
                ปิดใบ
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* ⭐ **แจ้งกำหนดส่ง — ก้าวที่สองของฝ่ายผู้รับ** (มติผู้ใช้ 2026-08-19)
          ⚠️ ของเดิมโมดัลนี้คือ "รับเรื่อง — ระบุวันกำหนดส่ง" ซึ่งมัดสองก้าวไว้ด้วยกัน
          ⇒ ฝ่ายที่ยังตอบวันไม่ได้ต้องเดาวันไปก่อน หรือไม่ก็ไม่กดรับเลย
          ⭐ **โมดัลกลางตัวเดียวกับหน้าจัดคิว** (มติเจ้าของ 23/09 — TS ลงคิวคำร้องได้จากหน้าจัดคิวด้วย)
             ก้อนที่ส่งประกอบจาก `commitDuePayload` ตัวเดียว · ตัวเลือกเจ้าหน้าที่เห็นภาระของวันนั้น
             (หน้านี้ไม่ส่งภาระ ⇒ โมดัลโหลดเองด้วยสูตรเดียวกับหน้าจัดคิว) */}
      <CommitDueDialog
        open={dueDialogOpen}
        request={req}
        /* ไซต์ของใบ (หัว · "ที่ไหน") — `surveySite` ไม่ได้ select ช่วงเวลาที่ให้เข้ามา ⇒ ไม่ส่ง `accessKnown`
           โมดัลจึงบอกด่าน ④ ว่า "หน้านี้ไม่เห็นช่วงเข้าไซต์" แทนการเดาว่าผ่าน (D2 ของแบบ A) · ผลของการกดยังบอกแน่นอน
           (server ไม่ได้ตรวจช่วงเวลาของงานสำรวจ — ดู `commitDueOutcome`)
           ⚠️ ข้อจำกัดที่รู้แล้ว (รีวิว UAT 24/09): ช่วงเวลา/ภาระของไซต์บนหน้านี้ = เปลี่ยนการอ่าน API ⇒ รอมติเจ้าของ */
        site={req.surveySite || null}
        /* ⭐ ช่วงเวลาเข้าไซต์ + ภาระของไซต์ (หน้าคำร้องแบบไทม์ไลน์ · มติเจ้าของ 25/09) — GET ส่งมาครบแล้ว
           ⇒ ด่าน ④ กับ "จุด · แพ็ค" บอกเท่าหน้าจัดคิว (ภาระมาจาก `visitBundle` สูตรเดียว) · เตือนเท่านั้น
           server ไม่ได้ตรวจช่วงเวลาของงานสำรวจ (`commitDueOutcome`) ผลของการกดจึงไม่เปลี่ยน */
        accessKnown={!!req.surveySite}
        siteLoad={req.surveySiteLoad || null}
        technicians={technicians}
        techniciansLoading={!technicians.length && directoryLoading}
        techniciansError={!technicians.length && directoryError}
        today={today}
        busy={saving}
        /* งานโต๊ะ: ทรงของโมดัล (รับปาก ↔ เลื่อนวันส่งผล) — ใบอื่นเป็น "commit" เสมอ และโมดัลไม่อ่านค่านี้
           ⚠️ ไม่ส่ง `viewerName` — หน้านี้ไม่มีชื่อของคนที่ล็อกอินอยู่ในมือ ⇒ บรรทัดผลลัพธ์เขียน "คุณ" (คำของ lib) */
        mode={dueDialogMode}
        onClose={closeDueDialog}
        onSubmit={(payload) => call("", {
          method: "PATCH",
          body: JSON.stringify(payload),
        }, dueDialogMode === "reschedule" ? "เลื่อนวันแล้ว" : dueDialogLabels.okMsg).then((ok) => { if (ok) closeDueDialog(); })}
      />

      {/* ⭐ เลื่อนวันกำหนดส่ง — **ไม่แก้เงียบ ๆ** วันนี้คือคำสัญญาที่ให้ฝ่ายขายไปแล้ว
          และเป็นตัวที่ใช้นับว่าเลยกำหนดหรือยัง ⇒ ลงเธรดว่าเลื่อนจากวันไหนเป็นวันไหน */}
      {/* ── แก้ข้อมูลคำร้อง (มติผู้ใช้ 2026-08-09) ────────────────────────────
          ⚠️ **ช่องที่นี่ต้องเท่ากับ `REQUEST_EDITABLE_FIELDS` เป๊ะ** — ลิสต์นั้นเป็น
          ของ API ด้วย · เพิ่มช่องที่นี่โดยไม่เพิ่มในลิสต์ = พิมพ์แล้วหายเงียบ
          ⚠️ ของที่ผูก (ดีล · ใบสั่งขาย · รายการ · หัวข้อ) แก้ทางนี้ไม่ได้ และ
          ข้อความในโมดัลบอกทางออกไว้ ไม่ใช่ปล่อยให้หาเอง */}
      {/* 🔴 งานโต๊ะเปิดโมดัลนี้ไม่ได้ (งวด S2b) — ปุ่มของมันเปิดโมดัลกลางในทรงเลื่อนวันแทน · `!deskJob` กันอีกชั้น:
          ใบที่กลายเป็นงานโต๊ะระหว่างที่โมดัลนี้เปิดค้างอยู่ (หัวหน้าเปลี่ยนวิธีจากอีกจอ) ต้องปิดเอง ไม่ใช่ให้กดส่งก้อนผิดรูป */}
      <Modal
        open={!!reschedule && !deskJob} onClose={() => setReschedule(null)} size="sm" dismissible={!saving}
        title={isScheduling ? "เลื่อนวันนัดเข้าพื้นที่" : "เลื่อนวันกำหนดส่ง"}
      >
        {reschedule && (
          <>
            <div className="form-group">
              <label htmlFor="resch-due">
                {isScheduling ? "วันนัดเข้าพื้นที่ใหม่" : "วันกำหนดส่งใหม่"}
              </label>
              <DateInput
                id="resch-due" value={reschedule.date} disabled={saving}
                onChange={(v) => setReschedule({ ...reschedule, date: v })}
              />
              <small className={styles.hint}>
                เดิมรับปากไว้ {req.committedDueDate ? fmtDate(req.committedDueDate) : NA}
              </small>
            </div>
            {/* ⭐ **เลื่อนวันเข้าพื้นที่แล้ววันส่งผลต้องขยับตามได้** (mig 0368) —
                ไม่มีช่องนี้ = เลื่อนนัดไปหลังวันที่รับปากว่าจะส่งผลแล้วตกด่านของ server
                โดยไม่มีที่ให้แก้ · ⚠️ ไม่บังคับ: เลื่อนนัดสองวันโดยที่ยังส่งผลทันวันเดิม
                เป็นเรื่องปกติ ⇒ ปล่อยค่าเดิมไว้ได้ */}
            {isScheduling && (
              <div className="form-group">
                <label htmlFor="resch-result">
                  {dueLabels.committedResultLabel || "วันที่จะส่งผล"}
                </label>
                <DateInput
                  id="resch-result" value={reschedule.resultDate || ""} disabled={saving}
                  onChange={(v) => setReschedule({ ...reschedule, resultDate: v })}
                />
                <small className={styles.hint}>
                  เดิมรับปากไว้ {req.committedResultDate ? fmtDate(req.committedResultDate) : NA}
                  {" · "}ต้องไม่มาก่อนวันนัดใหม่
                </small>
              </div>
            )}
            <div className="form-group">
              <label htmlFor="resch-why">เหตุผล (ไม่บังคับ)</label>
              <Textarea
                id="resch-why" rows={2} maxLength={500}
                value={reschedule.reason} disabled={saving}
                placeholder="บอกผู้ขอว่าทำไมต้องเลื่อน — จะได้ไปคุยกับลูกค้าต่อได้"
                onChange={(e) => setReschedule({ ...reschedule, reason: e.target.value })}
              />
            </div>
            <div className={`action-bar ${styles.modalActions}`}>
              <Button variant="quiet" disabled={saving} onClick={() => setReschedule(null)}>ยกเลิก</Button>
              <Button
                tone="primary"
                /* ⚠️ วันเดิม + วันส่งผลเดิม = ไม่มีอะไรเปลี่ยน · แต่ "วันนัดเท่าเดิม
                   แต่เลื่อนวันส่งผล" เป็นการเปลี่ยนที่มีจริง ⇒ ต้องกดได้ */
                disabled={saving || !reschedule.date
                  || (reschedule.date === req.committedDueDate
                    && (reschedule.resultDate || "") === (req.committedResultDate || ""))}
                onClick={() => call("", {
                  method: "PATCH",
                  body: JSON.stringify({
                    action: "reschedule",
                    committedDueDate: reschedule.date,
                    reason: reschedule.reason,
                    // ส่งคีย์เฉพาะตอนที่ค่าเปลี่ยนจริง — ไม่ส่ง = ไม่แตะของเดิม (ด่านฝั่ง server)
                    ...(isScheduling && (reschedule.resultDate || "") !== (req.committedResultDate || "")
                      ? { committedResultDate: reschedule.resultDate || null }
                      : {}),
                  }),
                }, "เลื่อนวันแล้ว").then((ok) => { if (ok) setReschedule(null); })}
              >
                บันทึกวันใหม่
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* ⭐ กรอกเลขที่เอกสารเอง (ช่วงเปลี่ยนผ่าน · mig 0272) — ลอกเลขจากกระดาษที่ RD
          ออกไปแล้ว · ด่านรูปแบบตัวเดียวกับฝั่ง API (`pdrRefManualError`) เพื่อไม่ให้
          ปุ่มกับ server เห็นไม่ตรงกัน */}
      <Modal
        open={refDraft !== null} onClose={() => setRefDraft(null)} size="sm" dismissible={!saving}
        title={req.pdrRefNo ? "แก้เลขที่เอกสาร" : "กรอกเลขที่เอกสาร"}
      >
        {refDraft !== null && (() => {
          /* ⭐ **ปุ่มจางต้องบอกเหตุ** (RD แจ้ง 2026-09-01 · กติกา GatedAction) — เดิม
             ปุ่ม "บันทึกเลข" จางเงียบเมื่อเลขผิดรูปแบบ ทั้งที่ `pdrRefManualError`
             เขียนประโยคไทยรออยู่แล้ว ⇒ คนกรอกเห็นแค่ปุ่มกดไม่ได้ และไม่มีอะไรบอกว่า
             ต้องตัด `FM-RD-01-` ออก (ตัวอย่างในคำอธิบายก็มีรหัสแบบฟอร์มอยู่ในนั้นพอดี)
             ⚠️ **ไม่โชว์ตอนช่องยังว่าง** — ยังไม่พิมพ์ไม่ใช่ความผิด · ด่านตัวเดียวกับ
             ที่ปุ่มใช้ ⇒ ข้อความกับปุ่มขัดกันไม่ได้ */
          const refError = refDraft.trim() ? pdrRefManualError(req, refDraft) : null;
          // เลขที่จะถูกบันทึกจริง — ต่างจากที่พิมพ์เมื่อระบบตัดรหัสแบบฟอร์ม/แปลงเลขไทยให้
          const refSaved = normalizePdrRefNo(refDraft);
          /* ⭐ **รหัสแบบฟอร์มติดหน้าช่อง** (RD ขอ 2026-09-01: "หน้าช่องกรอก ใส่เลขฟอร์ม
             ไปได้มั้ย จะได้ไม่สับสน") — คนกรอกลอกจากกระดาษที่ขึ้นต้นด้วยรหัสนี้ ⇒ เห็น
             หน้าช่องแล้วรู้ทันทีว่าพิมพ์แค่ส่วนที่เหลือ ไม่ต้องอ่านคำอธิบายก่อนถึงจะกรอกถูก
             ⚠️ **ป้ายอ่านอย่างเดียว ไม่ใช่ค่าในช่อง** — ระบบเก็บแค่ส่วนต่อท้าย (รหัส
             แบบฟอร์มพิมพ์อยู่บนหัวเอกสารแล้ว) · วางทั้งบรรทัดมาก็ยังได้ `normalizePdrRefNo`
             ตัดให้เหมือนเดิม
             ⚠️ อ่านจาก `DOCUMENT_FORMS` ที่เดียวของระบบ ไม่ใช่พิมพ์ `FM-RD-01` ทับที่นี่ ·
             จอไม่ได้โหลดมาตรฐานที่เผยแพร่ (query เพิ่มทุกครั้งที่เปิดใบเพื่อป้ายเดียว
             ไม่คุ้ม) ⇒ ใช้ค่าสำรองตัวเดียวกับที่เอกสารตกไปใช้เวลาตารางตั้งค่าล่ม */
          const pdrFormCode = resolveDocumentForm(null, "pdr").code;
          return (
          <>
            <div className="form-group">
              <label htmlFor="pdr-ref-input">เลขที่เอกสารบนกระดาษ</label>
              <div className={styles.refInputRow}>
                <span className={styles.refFormCode} aria-hidden="true">{pdrFormCode}-</span>
                <Input
                  id="pdr-ref-input" value={refDraft} disabled={saving}
                  placeholder="200869-016" autoComplete="off"
                  onChange={(e) => setRefDraft(e.target.value)}
                />
              </div>
              <small className={styles.hint}>
                พิมพ์เฉพาะส่วนต่อท้าย DDMMYY-XXX (พ.ศ.) เช่น <b>200869-016</b> ·
                วางทั้งบรรทัดจากกระดาษมาก็ได้ ระบบตัด {pdrFormCode}- ให้เอง ·
                ใส่เลขตามที่ออกไปจริง ไม่ต้องตรงกับวันที่รับเรื่องในระบบ
              </small>
              {refError && <p className={styles.error}>{refError}</p>}
              {!refError && refSaved && refSaved !== refDraft.trim() && (
                <small className={styles.hint}>บันทึกเป็น <b>{refSaved}</b></small>
              )}
            </div>
            <div className={`action-bar ${styles.modalActions}`}>
              <Button variant="quiet" disabled={saving} onClick={() => setRefDraft(null)}>ยกเลิก</Button>
              <Button
                tone="primary"
                disabled={saving || !!pdrRefManualError(req, refDraft) || refSaved === req.pdrRefNo}
                onClick={() => call("", {
                  method: "PATCH",
                  body: JSON.stringify({ action: "pdr-ref-manual", pdrRefNo: refDraft }),
                }, "บันทึกเลขที่เอกสารแล้ว").then((ok) => { if (ok) setRefDraft(null); })}
              >
                บันทึกเลข
              </Button>
            </div>
          </>
          );
        })()}
      </Modal>

      {/* ⭐ แจกกลิ่นก้อนหนึ่งให้ผู้ปรุง (mig 0350) — โมดัลตัวเดียวกับที่ตารางงาน
          ผู้ปรุงกลิ่น (`/rd/perfumers`) ใช้ · สองจอมีอำนาจเท่ากันบนของชิ้นเดียวกัน
          ⚠️ แปลง `id` ของก้อนบรีฟเป็น `briefId` ให้ตรงรูปแถวที่โมดัลรับ — ตารางฝั่ง
          โน้นส่ง `briefId` มาอยู่แล้ว จุดต่างเดียวคือชื่อคีย์ของก้อน */}
      <BriefPerfumerModal
        row={assignBrief && {
          briefId: assignBrief.id,
          label: assignBrief.label,
          perfumer: assignBrief.perfumer,
        }}
        perfumers={perfumerPeople}
        saving={saving}
        onClose={() => setAssignBrief(null)}
        onSubmit={({ briefId, perfumerId, perfumerName }) => call("", {
          method: "PATCH",
          body: JSON.stringify({ action: "assign-brief", briefId, perfumerId, perfumerName }),
        }, perfumerId ? "แจกงานแล้ว" : "ถอนการแจกแล้ว").then((ok) => {
          if (ok) setAssignBrief(null);
          return ok;
        })}
      />

      {/* มอบหมายผู้รับผิดชอบ — ช่องเลือกคนตัวกลางของระบบ (`PersonSelect`)
          ⚠️ **เลือก "ยังไม่ระบุ" = ถอนการมอบหมาย** ไม่ใช่ปิดโมดัลเฉย ๆ — คนลาออก/
          ลาป่วยต้องเอางานออกจากมือได้ ไม่งั้นเขาค้างเป็นเจ้าของงานถาวร
          ⚠️ รายชื่อไม่กรองด้วยฝ่ายโดยตั้งใจ — งานข้ามฝ่ายมีจริง (RD ยืมคน QC มาช่วยดม)
          และการบล็อกจะบังคับให้ต้องไปแก้ทะเบียนก่อนถึงจะทำงานได้ */}
      <Modal
        open={assign !== null} onClose={() => setAssign(null)} size="sm" dismissible={!saving}
        title="มอบหมายผู้รับผิดชอบ"
      >
        {assign !== null && (
          <>
            <div className="form-group">
              <label htmlFor="assign-who">ผู้รับผิดชอบ</label>
              <PersonSelect
                id="assign-who" users={activePeople} value={assign} disabled={saving}
                emptyLabel="ยังไม่ระบุ (ถอนการมอบหมาย)"
                onChange={(v) => setAssign(v || "")}
              />
              <small className={styles.hint}>
                {req.acknowledgedByName
                  ? `ผู้กดรับเรื่อง: ${req.acknowledgedByName} — คนละช่องกับผู้รับผิดชอบ`
                  : "ยังไม่มีใครกดรับเรื่อง — มอบหมายไว้ก่อนได้"}
              </small>
            </div>
            <div className={`action-bar ${styles.modalActions}`}>
              <Button variant="quiet" disabled={saving} onClick={() => setAssign(null)}>ยกเลิก</Button>
              <Button
                tone="primary"
                disabled={saving || assign === (req.assigneeId || "")}
                onClick={() => call("", {
                  method: "PATCH",
                  body: JSON.stringify({
                    action: "assign",
                    assigneeId: assign || null,
                    // ชื่อ ณ ตอนมอบหมาย — snapshot แบบเดียวกับ `acknowledgedByName`
                    assigneeName: assign
                      ? (personFullName(activePeople.find((u) => u.id === assign)) || null)
                      : null,
                  }),
                }, assign ? "มอบหมายแล้ว" : "ถอนการมอบหมายแล้ว").then((ok) => { if (ok) setAssign(null); })}
              >
                {assign ? "มอบหมาย" : "ถอนการมอบหมาย"}
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* รวบส่งของหลายแถว (พัฒนาสูตร · ช่องว่างข้อ 3) — วันที่ครั้งเดียว สูตรรายแถว
          ⚠️ ด่านต่อแถวใช้ `normalizeFormulaDelivery` ตัวเดียวกับ server และกับโมดัล
          รายแถว ⇒ สามทางเข้าตรวจเหมือนกันเป๊ะ */}
      <Modal
        open={!!bulkReady} onClose={() => setBulkReady(null)} size="lg" dismissible={!saving}
        title={bulkReady ? `ส่งงาน ${bulkReady.rows.length} รายการ — เข้าทะเบียนทันที` : ""}
      >
        {bulkReady && (
          <>
            {/* ไม่มีช่องวันส่ง (ม-92) — ระบบประทับวันที่กดให้ทุกแถว */}
            {bulkReady.rows.map((row, i) => (
              <div key={row.item.id} className={styles.bulkRow}>
                <div className="toolbar-label">{itemText(row.item)}</div>
                {row.error && <p className={styles.error}>{row.error}</p>}
                {/* ฟอร์มเดียวกับทะเบียนสูตร — ลูกค้า/กลิ่น/หมวดของแถวนี้เทาไว้ให้อ่านได้
                    ว่าสูตรที่กำลังจะเกิดผูกกับอะไร */}
                {deliveryNoteFor(row.item, row.formula) && <p className={styles.fieldHint}>{deliveryNoteFor(row.item, row.formula)}</p>}
                {/* ม-166 — แถวหัวน้ำหอม = ฟอร์มทะเบียนกลิ่น · แถวอื่น = ฟอร์มทะเบียนสูตร */}
                {deliveryForm({
                  item: row.item, value: row.formula, idPrefix: `bulk-${i}`,
                  onChange: (value) => setBulkReady({
                    ...bulkReady,
                    rows: bulkReady.rows.map((r, j) => (i === j ? { ...r, formula: value } : r)),
                  }),
                })}
                <div className="form-grid">
                  {/* ไฟล์ประกอบ (ม-91) — แถวมีอยู่แล้ว อัปตรงเข้าแถวนั้นทันที */}
                  <div className="form-group col-span-2">
                    <span className="toolbar-label">
                      ไฟล์ประกอบ <span className={styles.fieldHint}>(ไม่บังคับ)</span>
                    </span>
                    <AttachmentsPanel
                      entityType="dept_request_item"
                      entityId={row.item.id}
                      canEdit={!saving}
                      inlineUpload
                    />
                  </div>
                </div>
              </div>
            ))}
            {bulkReadyBlocker && <p className={styles.fieldHint}>{bulkReadyBlocker}</p>}
            <div className="form-actions-buttons">
              <Button variant="quiet" disabled={saving} onClick={() => setBulkReady(null)}>ยกเลิก</Button>
              <Button tone="primary" disabled={saving || !!bulkReadyBlocker} onClick={submitBulkReady}>
                {saving ? "กำลังส่ง…" : `ส่งงาน ${bulkReady.rows.length} รายการ`}
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* บันทึกก้าวของแถว — กล่องเดียวรับทั้งห้าก้าว ช่องสลับตามก้าวที่กด
          ⭐ ห้ากล่องแยกจะได้ปุ่มยกเลิก/บันทึกและกติกาวันที่ห้าชุดที่ต้องคอยดูแลให้ตรงกัน
          ซึ่งเป็นโรคเดียวกับที่ AGENTS.md ห้ามไว้เรื่องฟอร์มสร้าง/แก้ */}
      <Modal
        open={!!hopDraft} onClose={() => setHopDraft(null)} dismissible={!saving}
        /* ฟอร์มสูตรเป็นฟอร์มเต็มสองคอลัมน์ (ตัวเดียวกับทะเบียน) — กว้างเท่าโมดัลก้าวอื่น
           ไม่พอ · ก้าวอื่นยังแคบเหมือนเดิม เพราะมันมีช่องเดียวสองช่อง */
        size={formulaTabs ? "md" : "sm"}
        title={hopDraft
          ? `${hopDraft.hop === "direction" ? "ส่ง direction เพิ่ม" : hopLabelFor(hopDraft.item, hopDraft.hop, hopDraft.outcome)} — ${itemText(hopDraft.item)}`
          : ""}
        /* ⭐ **หนึ่ง direction = หนึ่งแท็บ** (ม-157) — ทรงเดียวกับโมดัลส่งงานพัฒนากลิ่น (ปุ่มเพิ่มอยู่แถวเดียวกับแท็บ ·
           มติผู้ใช้ 2026-08-19) · แท็บแรกของการส่งงาน = แถวนี้เอง ลบไม่ได้ · แท็บที่เพิ่มเอง ลบได้ */
        toolbar={formulaTabs ? (
          <>
            {(hopDraft.extra || []).length + extraOffset > 1 ? (
              <Tabs
                className={styles.deliveryTabs}
                ariaLabel="direction ที่จะส่ง"
                value={String(hopDraft.tab || 0)}
                onChange={(key) => setHopDraft({ ...hopDraft, tab: Number(key) })}
                tabs={[
                  ...(extraOffset ? [{ key: "0", label: "Direction 1" }] : []),
                  ...(hopDraft.extra || []).map((_, i) => ({ key: String(i + extraOffset), label: directionLabel(i) })),
                ]}
              />
            ) : <span className={styles.deliveryTabSpacer} aria-hidden="true" />}
            {extraTab >= 0 && (hopDraft.extra || []).length + extraOffset > 1 && (
              <Button
                variant="ghost" size="sm" tone="danger" disabled={saving}
                onClick={() => setHopDraft({
                  ...hopDraft,
                  extra: hopDraft.extra.filter((_, j) => j !== extraTab),
                  tab: Math.max(0, (hopDraft.tab || 0) - 1),
                })}
              >
                <Trash2 size={13} aria-hidden="true" /> ลบ direction นี้
              </Button>
            )}
            <Button
              variant="ghost" size="sm" disabled={saving}
              className={styles.deliveryAdd}
              onClick={() => setHopDraft({
                ...hopDraft,
                extra: [...(hopDraft.extra || []), formulaDraftFor(directionShapeOf(hopDraft.item))],
                tab: (hopDraft.extra || []).length + extraOffset,
              })}
            >
              <Plus size={14} aria-hidden="true" /> เพิ่ม Direction
            </Button>
          </>
        ) : undefined}
      >
        {hopDraft && (
          <>
            {/* ⭐ ก้าวส่ง (ready) ไม่มีช่องวัน (ม-92) — ระบบประทับวันที่กดให้เอง
                ก้าวอื่นยังถาม: แก้ย้อนหลังได้ตั้งใจ — ของถูกส่งไปก่อนแล้วค่อยมา
                บันทึกเป็นเรื่องปกติ (migration จึงไม่มี CHECK บังคับให้วันเรียงกัน) */}
            {!["refuse", "ready", "unready", "direction", "freebie"].includes(hopDraft.hop) && (
            <div className="form-group">
              <label htmlFor="hop-at">{HOP_DATE_LABEL[hopDraft.hop]}</label>
              <DateInput
                id="hop-at" value={hopDraft.at} disabled={saving}
                onChange={(v) => setHopDraft({ ...hopDraft, at: v })}
              />
            </div>
            )}

            {/* ⭐ ปฏิเสธ (สายเอกสาร · ม-85 · คำตาม ม-89) — เหตุผลบังคับ คือหลักฐาน
                แสดงติดแถวในตารางสรุปเสมอ (constraint answer_evidence บังคับคู่นี้) */}
            {hopDraft.hop === "refuse" && (
              <div className="form-group">
                <label htmlFor="hop-refuse-why">เหตุผลที่ปฏิเสธ</label>
                <Textarea
                  id="hop-refuse-why" rows={3} maxLength={2000}
                  value={hopDraft.note} disabled={saving}
                  placeholder="เช่น เนื้อสารตัวนี้ซื้อจากซัพพลายเออร์ ต้องขอเอกสารจากเขาโดยตรง"
                  onChange={(e) => setHopDraft({ ...hopDraft, note: e.target.value })}
                />
                <p className={styles.fieldHint}>
                  ผู้ขอเห็นเหตุผลนี้ติดแถวเอกสารในใบ — รายการจะจบแบบ &quot;ปฏิเสธ&quot;
                </p>
              </div>
            )}

            {/* ⭐ ดึงกลับ (มติผู้ใช้ 2026-08-20 — "เผื่อแนบผิด") — เหตุผลบังคับเหมือน
                "ดึงกลับ" ทุกที่ในระบบ (ใบเสนอราคา · ใบขอราคาผลิต) เพราะอีกฝั่งเห็น
                รายการเด้งกลับเอง · เหตุผลลงเธรดของใบ (ไม่มีคอลัมน์เก็บบนแถว)
                ⚠️ **บอกผลลัพธ์ให้ครบก่อนกด** (กติกาโมดัลยืนยัน #1223) — คนกดต้องรู้ว่า
                ไฟล์ไม่ได้หายไปไหน และต้องกลับมากด "ส่งงาน" ใหม่เอง */}
            {hopDraft.hop === "unready" && (
              <div className="form-group">
                <label htmlFor="hop-unready-why">เหตุผลที่ดึงกลับ</label>
                <Textarea
                  id="hop-unready-why" rows={3} maxLength={500}
                  value={hopDraft.note} disabled={saving}
                  placeholder="เช่น แนบไฟล์ผิดใบ / ไฟล์เป็นฉบับร่าง ขอส่งฉบับจริงแทน"
                  onChange={(e) => setHopDraft({ ...hopDraft, note: e.target.value })}
                />
                <p className={styles.fieldHint}>
                  รายการจะกลับไปขั้น &quot;กำลังทำ&quot; และเป็นตาของฝ่ายอีกครั้ง ·
                  <strong> ไฟล์ที่แนบไว้ยังอยู่ครบ</strong> — ลบตัวที่ผิดและแนบตัวใหม่ได้ใน
                  หน้าต่าง &quot;ส่งงาน&quot; แล้วกดส่งอีกครั้ง · ผู้ขอเห็นเหตุผลนี้ในเธรด
                </p>
              </div>
            )}

            {/* ⭐ ส่งเอกสาร (ม-89 · ม-90) — **โมดัลนี้คือที่แนบไฟล์ที่เดียวของสาย
                เอกสาร** เดิมแนบได้ทั้งการ์ดแถวและที่นี่ ผู้ใช้ชี้ว่าสองทาง = สับสน
                ("flow การส่งเอกสาร ต้องเป็นแบบเดียว") ⇒ การ์ดแถวเหลือดูอย่างเดียว
                (DocumentDetail) · ด่านฝั่ง server (ไฟล์ ≥ 1) ยังเป็น backstop */}
            {hopDraft.hop === "ready" && isDocLineKind(hopDraft.item.lineKind) && (
              docLineFileTarget(hopDraft.item) ? (
                /* ⭐ บรรทัดที่ไฟล์อยู่ที่ FG (MSDS / Spec Sheet · P2b) หรือกลิ่น (IFRA · P3) — ศูนย์กลางเอกสารของสินค้า · มติเจ้าของ 09/11/2026
                   ไฟล์ลงที่ **สินค้า/กลิ่น** ไม่ใช่ที่บรรทัด · มีไฟล์ฉบับล่าสุดอยู่แล้ว = กดบันทึกได้เลย
                   ⚠️ ยังเป็นที่แนบที่เดียวของสายนี้ (ม-90) — แค่ที่เก็บเปลี่ยน · ด่าน server นับไฟล์ของ entity นั้น */
                <div className="form-group">
                  <label>
                    ไฟล์{docLineFileTarget(hopDraft.item).label} ของ{docLineFileTarget(hopDraft.item).entityType === "scent" ? "กลิ่น (เก็บที่กลิ่น)" : " FG (เก็บที่สินค้า)"}
                  </label>
                  <AttachmentsPanel
                    entityType={docLineFileTarget(hopDraft.item).entityType}
                    entityId={docLineFileTarget(hopDraft.item).entityId}
                    canEdit={!saving}
                    docTypes={[{ key: docLineFileTarget(hopDraft.item).docType, label: docLineFileTarget(hopDraft.item).label }]}
                    inlineUpload
                  />
                  <p className={styles.fieldHint}>
                    ต้องมีไฟล์อย่างน้อย 1 ไฟล์ — ไฟล์นี้เก็บที่{docLineFileTarget(hopDraft.item).entityType === "scent" ? "กลิ่น ขึ้นที่หน้ากลิ่นและแท็บเอกสารของ FG ที่ใช้กลิ่นนี้" : "สินค้า ขึ้นที่แท็บเอกสารของสินค้า"}และของดีล/โครงการ ·
                    ถ้ามีไฟล์ฉบับล่าสุดอยู่แล้ว กดบันทึกได้เลยไม่ต้องแนบซ้ำ
                  </p>
                </div>
              ) : (
                <div className="form-group">
                  <label>ไฟล์เอกสารที่จะส่ง (แนบได้หลายไฟล์)</label>
                  <AttachmentsPanel
                    entityType="dept_request_item"
                    entityId={hopDraft.item.id}
                    canEdit={!saving}
                    inlineUpload
                  />
                  <p className={styles.fieldHint}>
                    ต้องมีอย่างน้อย 1 ไฟล์ก่อนกดบันทึก — หลังส่ง ไฟล์โผล่ที่การ์ดรายการ
                    และแท็บเอกสารของดีล/โครงการ
                  </p>
                </div>
              )
            )}

            {/* ⭐ ผลลัพธ์ของบรรทัดเอกสารการเงิน (B-3 · R-6) — บัญชีออกเอกสารจาก
                ระบบบัญชีข้างนอกแล้วทิ้งเลขที่ไว้ตรงนี้ · เลขที่คือสิ่งเดียวที่เชื่อม
                คำร้องกับเอกสารจริงได้ ⇒ ไม่มีเลข = ปิดใบแล้วตามกลับไม่เจอ */}
            {hopDraft.hop === "ready" && hopDraft.item.lineKind === "billing_doc" && (
              <>
                <div className="form-group">
                  <label htmlFor="hop-doc-number">เลขที่เอกสารที่ออกให้</label>
                  <Input
                    id="hop-doc-number" mono value={hopDraft.docNumber} disabled={saving}
                    placeholder="เช่น IV-26080012"
                    onChange={(e) => setHopDraft({ ...hopDraft, docNumber: e.target.value })}
                  />
                  <p className={styles.fieldHint}>
                    เลขที่จากระบบบัญชี — ผู้ขอใช้เลขนี้ตามเอกสารกลับ และค้นย้อนได้
                  </p>
                </div>
                <div className="form-group">
                  <label htmlFor="hop-doc-due">วันครบกำหนดชำระ</label>
                  <DateInput
                    id="hop-doc-due" value={hopDraft.docDueDate} disabled={saving}
                    onChange={(v) => setHopDraft({ ...hopDraft, docDueDate: v })}
                  />
                  {/* ⚠️ ไม่บังคับ — ใบเสร็จออกหลังรับเงินแล้ว ไม่มีกำหนดชำระ */}
                  <p className={styles.fieldHint}>ว่างได้ — ใบเสร็จไม่มีกำหนดชำระ</p>
                </div>
              </>
            )}

            {/* ⭐ direction เพิ่ม (ม-157) — แถวใหม่ของกลิ่นเดียวกัน เกิดตอนกดบันทึก · ไฟล์ประกอบแนบที่การ์ดของแถวนั้นหลังส่ง
                (แถวยังไม่มีให้แนบตอนนี้ — ต่างจากแท็บแรกที่แถวมีอยู่แล้ว) */}
            {formulaTabs && extraTab >= 0 && hopDraft.extra?.[extraTab] && (
              <>
                <div className={styles.formulaHints}>
                  <p className={styles.fieldHint}>
                    <strong>{directionLabel(extraTab)}</strong> = รายการใหม่ของ {itemText(hopDraft.item)} — เดินขั้น
                    รับของ · ส่งลูกค้า · ผลลูกค้า แยกจาก direction อื่น · ลูกค้าคอนเฟิร์มตัวไหน ตัวนั้นใช้งาน ที่เหลือปิดให้เอง
                    · ไฟล์ประกอบแนบที่การ์ดรายการหลังส่ง
                  </p>
                  {deliveryNoteFor(directionShapeOf(hopDraft.item), hopDraft.extra[extraTab]) && (
                    <p className={styles.fieldHint}>{deliveryNoteFor(directionShapeOf(hopDraft.item), hopDraft.extra[extraTab])}</p>
                  )}
                </div>
                {deliveryForm({
                  item: directionShapeOf(hopDraft.item), value: hopDraft.extra[extraTab],
                  key: `direction-${extraTab}`, idPrefix: `direction-${extraTab}`,
                  onChange: (value) => setHopDraft({
                    ...hopDraft,
                    extra: hopDraft.extra.map((x, j) => (j === extraTab ? value : x)),
                  }),
                })}
              </>
            )}

            {hopDraft.hop === "ready" && hopDraft.item.lineKind === "product_dev" && extraTab < 0 && (
              <>
                {/* ⚠️ ประโยค "สูตรเข้าทะเบียนทันที" จริงเฉพาะแผนสร้าง/รอบแก้ — แผนผูกของเดิม/ติดร่าง ประโยคบอกผลข้างล่างพูดแทน
                    (สองประโยคขัดกันบนจอเดียว = คนเชื่อตัวใหญ่ · รีวิว ม-147) */}
                <div className={styles.formulaHints}>
                  {!isOilScentRow(hopDraft.item) && formulaPreviewFor(hopDraft.item).plan.kind === "create" && (
                    <p className={styles.fieldHint}>
                      บันทึกแล้ว<strong>สูตรเข้าทะเบียนทันที</strong> — ฟอร์มเดียวกับหน้าทะเบียนสูตร
                      · ลูกค้า · กลิ่น · หมวด ยกมาจากรายการนี้เอง ({itemText(hopDraft.item)}) จึงเทาไว้
                    </p>
                  )}
                  {isOilScentRow(hopDraft.item) && (
                    <p className={styles.fieldHint}>
                      บันทึกแล้ว<strong>กลิ่นเข้าทะเบียนกลิ่นทันที</strong> — ฟอร์มเดียวกับหน้าทะเบียนกลิ่น
                      · ลูกค้ากับกลิ่นต้นทางยกมาจากรายการนี้เอง ({itemText(hopDraft.item)}) จึงเทาไว้
                    </p>
                  )}
                  {deliveryNoteFor(hopDraft.item, hopDraft.formula) && (
                    <p className={styles.fieldHint}>{deliveryNoteFor(hopDraft.item, hopDraft.formula)}</p>
                  )}
                </div>
                {deliveryForm({
                  item: hopDraft.item, value: hopDraft.formula, idPrefix: "ready",
                  onChange: (value) => setHopDraft({ ...hopDraft, formula: value }),
                })}
                {/* ไฟล์ประกอบ (ม-91) — สามสายกดส่งแล้วจบในโมดัลเดียวเหมือนกัน ·
                    ไม่บังคับ: ตัวงานคือสูตรที่เข้าทะเบียน ไฟล์เป็นของแถม (ต่างจาก
                    สายเอกสารที่ไฟล์คือตัวงาน จึงบังคับ ≥ 1) · แถวมีอยู่แล้ว อัปตรง */}
                <div className="form-group">
                  <span className="toolbar-label">
                    ไฟล์ประกอบ <span className={styles.fieldHint}>(ไม่บังคับ · แนบได้หลายไฟล์)</span>
                  </span>
                  <AttachmentsPanel
                    entityType="dept_request_item"
                    entityId={hopDraft.item.id}
                    canEdit={!saving}
                    inlineUpload
                  />
                </div>
              </>
            )}

            {/* ⚠️ **วันตรงนี้เป็นของ *แถว* ไม่ใช่คำสัญญาของใบ** (มติผู้ใช้ 2026-08-19) —
                วันกำหนดส่งของใบมาจากปุ่ม "แจ้งกำหนดส่ง" ทางเดียว ซึ่งลงเธรดเสมอ ⇒
                ไม่บังคับที่นี่แม้ก้าวนี้จะดันใบทั้งใบเป็น "รับเรื่องแล้ว" ก็ตาม */}
            {hopDraft.hop === "ack" && (
              <div className="form-group">
                <label htmlFor="hop-due">วันที่คาดว่าจะส่งของแถวนี้ (ไม่ใส่ก็ได้)</label>
                <DateInput
                  id="hop-due" value={hopDraft.dueAt} disabled={saving}
                  onChange={(v) => setHopDraft({ ...hopDraft, dueAt: v })}
                />
                <p className={styles.fieldHint}>
                  {ackPromotesRequest
                    ? "กดที่แถวนี้ = รับเรื่องทั้งใบด้วย — วันกำหนดส่งของใบยังต้องกด \"แจ้งกำหนดส่ง\" อีกที"
                    : "เป็นวันของแถวนี้เท่านั้น — ไม่ทับวันกำหนดส่งของทั้งใบ"}
                </p>
              </div>
            )}

            {/* ⚠️ ไม่มีช่อง "จำนวนที่ลูกค้าคอนเฟิร์ม" (ผู้ใช้ทัก 13/11/2026) — หนึ่งแถว = หนึ่งกลิ่น/สูตร
                ด่านปิดใบนับแถวที่คอนเฟิร์มเอง (`soReconcile`) · server เขียน 1 ให้ตาม CHECK ของ 0204 */}

            {/* ⭐ คอนเฟิร์มแถวพัฒนาสูตร = ทะเบียนเปลี่ยน + ปิดแถวอื่นของกลิ่นนี้ (ม-157) — บอกครบก่อนกด (กติกาโมดัลยืนยัน #1223) */}
            {confirmPreview?.kind === "apply" && confirmPreview.note && (
              <p className={styles.fieldHint}>{confirmPreview.note}</p>
            )}

            {/* ⭐ ม-164 PR-3 — "ไม่เอา" เป็นคอนเฟิร์ม (ลูกค้าจ่ายเพิ่มเพื่อเก็บ direction นี้) · เหตุผลบังคับ
                ⚠️ บอกผลก่อนกด (#1223): แถวกลับไปรอใส่ราคา · กลิ่นในทะเบียนขยับเป็นใช้งานเหมือนคอนเฟิร์มปกติ */}
            {hopDraft.hop === "reconfirm" && (
              <div className="form-group">
                <label htmlFor="hop-reconfirm-why">เหตุผลที่เปลี่ยนเป็นคอนเฟิร์ม</label>
                <Textarea
                  id="hop-reconfirm-why" rows={3} maxLength={500}
                  value={hopDraft.note} disabled={saving}
                  placeholder="เช่น ลูกค้าซื้อเพิ่มตาม SO-26110385-0 เก็บ direction นี้"
                  onChange={(e) => setHopDraft({ ...hopDraft, note: e.target.value })}
                />
                <p className={styles.fieldHint}>
                  รายการจะเปลี่ยนจาก &quot;ลูกค้าไม่เอา&quot; เป็น &quot;ลูกค้าคอนเฟิร์ม&quot; แล้วไปรอ RD ใส่ราคา ·
                  กลิ่นที่ยังกำลังพัฒนาในทะเบียนจะเปลี่ยนเป็นใช้งาน · เหตุผลนี้ลงเธรดของใบ
                </p>
              </div>
            )}

            {/* ⭐ ม-164 PR-3 — ระบุของแถมย้อนหลัง (ใบที่คอนเฟิร์มเกินอยู่ก่อนมีด่าน) */}
            {hopDraft.hop === "freebie" && (
              <div className="form-group">
                <label htmlFor="hop-freebie-why">เหตุผลที่แถม</label>
                <Textarea
                  id="hop-freebie-why" rows={3} maxLength={500}
                  value={hopDraft.note} disabled={saving}
                  placeholder="เช่น แถมให้ลูกค้าประจำ · ผู้จัดการฝ่ายขายอนุมัติแล้ว"
                  onChange={(e) => setHopDraft({ ...hopDraft, note: e.target.value })}
                />
                <p className={styles.fieldHint}>
                  ใบนี้คอนเฟิร์มเกินที่จ่าย {unexplainedOver(req)} กลิ่นที่ยังไม่ระบุ — ระบุแล้วการ์ดกระทบยอดนับรายการนี้เป็นของแถม
                  และปิดใบได้เมื่อระบุครบ
                </p>
              </div>
            )}

            {/* ⭐ ม-164 PR-3 — เกินจำนวนที่ลูกค้าจ่าย: สองทาง (แนบ SO ที่ซื้อเพิ่ม · ของแถมพร้อมเหตุผล) */}
            {overPaid && (
              <div className="form-group">
                <StatusNotice tone="warning">{overPaid.error}</StatusNotice>
                <label htmlFor="hop-freebie-reason">เหตุผลที่แถม</label>
                <Textarea
                  id="hop-freebie-reason" rows={2} maxLength={500}
                  value={hopDraft.freebieReason || ""} disabled={saving}
                  placeholder="กรอกเมื่อเป็นของแถม — ถ้าลูกค้าจ่ายเพิ่ม ให้แนบใบสั่งขายแทน"
                  onChange={(e) => setHopDraft({ ...hopDraft, freebieReason: e.target.value })}
                />
                {req._mine && (
                  <Button
                    variant="ghost" size="sm" disabled={saving}
                    onClick={() => { setHopDraft(null); setAttachOpen(true); }}
                  >
                    แนบใบสั่งขายที่ซื้อเพิ่มก่อน
                  </Button>
                )}
              </div>
            )}

            {hopDraft.hop === "outcome" && (
              <div className="form-group">
                <label htmlFor="hop-note">สิ่งที่ลูกค้าบอก</label>
                <Textarea
                  id="hop-note" rows={3} maxLength={4000}
                  value={hopDraft.note} disabled={saving}
                  placeholder={hopDraft.outcome === "revise"
                    ? "เช่น ขอให้หวานลง เพิ่มโทนไม้ท้ายกลิ่น"
                    : "คำพูดของลูกค้าตามที่ได้ยินมา"}
                  onChange={(e) => setHopDraft({ ...hopDraft, note: e.target.value })}
                />
                {hopDraft.outcome === "revise" && (
                  <p className={styles.fieldHint}>
                    บันทึกแล้วระบบจะ<strong>เปิดรายการใหม่</strong>สำหรับรอบแก้ให้เอง
                    โดยยกสิ่งที่ขอมาทั้งชุด — ข้อความนี้คือบรีฟของรอบใหม่นั้น
                  </p>
                )}
              </div>
            )}

            {hopError && <p className={styles.fieldError}>{hopError}</p>}

            <div className={`action-bar ${styles.modalActions}`}>
              <Button variant="quiet" onClick={() => setHopDraft(null)} disabled={saving}>ยกเลิก</Button>
              <Button tone="primary" disabled={saving || !!hopError} onClick={submitHop}>
                บันทึก
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* ตอบราคา — ชั้นจำนวนตั้งต้นมาจากที่ผู้ขอระบุ แต่เพิ่ม/ลดได้ */}

      {/* ปิดบรีฟกลิ่น — ต้องบอกว่าได้กลิ่นตัวไหน (มติ 3)
          ⚠️ ไม่เดาชื่อกลิ่นจากหัวเรื่องคำร้อง: หัวเรื่องเป็นข้อความบรีฟ ไม่ใช่ชื่อกลิ่น
          สร้าง master data ผิดแย่กว่าไม่สร้าง (ของจริงบน prod: สินค้า 10 แถวเอาชื่อ
          กลิ่นไปกรอกช่องชื่อสูตร เพราะไม่มีที่เก็บกลิ่น) */}
      <Modal
        open={!!outcome} onClose={() => setOutcome(null)} size="sm" dismissible={!saving}
        title="ปิดบรีฟกลิ่น — ได้กลิ่นตัวไหน"
      >
        {outcome && (
          <>
            <div className="form-group">
              <label htmlFor="close-outcome-mode">ผลของบรีฟนี้</label>
              <Select
                id="close-outcome-mode" value={outcome.mode} disabled={saving}
                onChange={(e) => setOutcome({ ...outcome, mode: e.target.value })}
                options={[
                  { value: "link", label: "ผูกกับกลิ่นที่มีอยู่ในทะเบียน", disabled: !scentOptions.length },
                  { value: "create", label: "เพิ่มกลิ่นใหม่เข้าทะเบียน" },
                  { value: "none", label: "ไม่ได้กลิ่นจากบรีฟนี้" },
                ]}
              />
            </div>

            {outcome.mode === "link" && (
              <div className="form-group">
                <label htmlFor="close-outcome-scent">กลิ่นของ {req.customerName || "ลูกค้ารายนี้"}</label>
                <Select
                  id="close-outcome-scent" value={outcome.scentId} disabled={saving}
                  onChange={(e) => setOutcome({ ...outcome, scentId: e.target.value })}
                  options={[
                    { value: "", label: "— เลือกกลิ่น —" },
                    ...scentOptions.map((s) => ({
                      value: s.id,
                      label: `${scentLabel(s)} (${SCENT_STATUS_LABELS[s.status] || s.status})`,
                    })),
                  ]}
                />
              </div>
            )}

            {outcome.mode === "create" && (
              <>
                <div className="form-group">
                  <label htmlFor="close-outcome-name">ชื่อกลิ่น</label>
                  <Input
                    id="close-outcome-name" maxLength={200}
                    value={outcome.scentName} disabled={saving}
                    placeholder="ชื่อกลิ่นจริงที่ RD ตั้ง ไม่ใช่หัวเรื่องบรีฟ"
                    onChange={(e) => setOutcome({ ...outcome, scentName: e.target.value })}
                  />
                </div>
                {/* รหัสกลิ่นเป็นของ RD (มติ 8) — คนอื่นเปิดได้แค่ร่างรอ RD รับเข้าทะเบียน */}
                {isScentRegistrar(me) ? (
                  <div className="form-group">
                    <label htmlFor="close-outcome-code">รหัสกลิ่น (ใส่แล้วเข้าทะเบียนเลย)</label>
                    <Input
                      id="close-outcome-code" mono maxLength={100}
                      value={outcome.code} disabled={saving} placeholder="เช่น SC-2026-001"
                      onChange={(e) => setOutcome({ ...outcome, code: e.target.value })}
                    />
                  </div>
                ) : (
                  <p className={styles.fieldHint}>
                    กลิ่นจะเข้าเป็น <strong>ร่าง</strong> รอ RD ใส่รหัสและรับเข้าทะเบียน
                  </p>
                )}
              </>
            )}

            {outcomeError && <p className={styles.fieldError}>{outcomeError}</p>}

            <div className={`action-bar ${styles.modalActions}`}>
              <Button variant="quiet" onClick={() => setOutcome(null)} disabled={saving}>ยกเลิก</Button>
              <Button
                tone="primary" disabled={saving || !!outcomeError}
                onClick={async () => {
                  const ok = await call("", {
                    method: "PATCH", body: JSON.stringify({ action: "close", outcome }),
                  }, outcome.mode === "none" ? "ปิดเรื่องแล้ว" : "ปิดเรื่องแล้ว · บันทึกกลิ่นลงทะเบียน");
                  if (ok) setOutcome(null);
                }}
              >
                ปิดเรื่อง
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* ใส่ราคา — ขั้นสุดท้ายของสายงาน อยู่ในใบเดิม ไม่ใช่คำร้องใบใหม่
          ⭐ ม-148 (มติผู้ใช้ 2026-09-22): แถวที่ผูก **สูตร** ใส่ได้ F · B · FB · แถวที่เป็น **กลิ่น** ใส่ได้ F ช่องเดียว
          · ช่องมาจาก `rowPriceSlots` ตัวเดียวกับ API · โมดัลกลางตัวเดียวกับปุ่มราคาหน้าทะเบียน (ไม่เขียนฟอร์มแยก)
          ⚠️ ราคาเดียวต่อช่อง ไม่มีชั้นจำนวน (มติผู้ใช้): คิดต่อกิโลเดียว ไม่ลดตามจำนวน */}
      <RegistryPriceModal
        open={!!pricing}
        onClose={() => setPricing(null)}
        title={pricing ? `ใส่ราคา — ${itemText(pricing.item)}` : ""}
        endpoint={pricing ? `/api/sa/requests/${id}/items/${pricing.item.id}/price` : ""}
        // ช่องที่ server คิดจากทะเบียนสดให้แล้ว (ตัวเดียวกับ POST) · ไม่มี = ถอยไปคิดจากแถว
        slots={pricing ? (pricing.item.priceSlots || rowPriceSlots(pricing.item)) : null}
        // ไม่มีช่อง = เหตุจากตัวคิดเดียวกัน (หัวน้ำหอมที่กลิ่นใช้ไม่ได้) — โมดัลโชว์แทนฟอร์ม
        blocker={pricing?.item.priceBlocker || ""}
        hint={`ราคาเข้าทะเบียนวัสดุเป็นรุ่นใหม่ของกลิ่น/สูตรของรายการนี้${req.customerName ? ` (ราคาเฉพาะ ${req.customerName})` : ""}`
          + " — อ่านได้จากใบขอราคาผลิตและหน้าทะเบียนตามปกติ · ใส่อย่างน้อยหนึ่งช่อง"}
        /* ⚠️ **โหลดใบใหม่ผ่าน GET เสมอ** — ห้ามตั้ง `req` จาก body ที่ route ราคาตอบ (รีวิว ม-148 รอบสาม): body นั้นเป็น
           `findRequest` เปล่า ไม่มีลิงก์ทะเบียน (`refScent`/`refFormula`) และธงของคนดู (`_mine` · `_canEditPdr` …) ที่ GET เติม
           ⇒ ตั้งแล้วรหัส/ลิงก์ในตารางหาย · ปุ่มปิดเรื่องของแอดมินหาย จนกด F5 */
        onSaved={async (msg) => {
          setPricing(null);
          setToast({ kind: "success", msg });
          // ⚠️ ล็อกปุ่มทั้งหน้าจนใบใหม่มาถึง (เหมือน `call()`) — ไม่งั้นปุ่ม "ใส่ราคา" ของแถวที่เพิ่งใส่ยังกดได้ แล้วได้ 409 งง ๆ
          setSaving(true);
          try { await load({ background: true }); } finally { setSaving(false); }
        }}
        onError={() => load({ background: true })}
      />

      {/* ใส่ Ingredient List ของสูตรที่แถวผูก (ม-159) — ก้าวแยกจากราคา ใส่ก่อนหรือหลังก็ได้ ครบทั้งสองถึงจบแถว
          ⚠️ โหลดใบใหม่ผ่าน GET เสมอ (เหตุผลเดียวกับโมดัลราคาข้างบน) */}
      <IngredientListModal
        open={!!ingredientItem}
        onClose={() => setIngredientItem(null)}
        subtitle={ingredientItem ? itemText(ingredientItem) : ""}
        current={ingredientItem?.ingredientPlan?.current || null}
        endpoint={ingredientItem ? `/api/sa/requests/${id}/items/${ingredientItem.id}/ingredients` : ""}
        hint={ingredientItem
          ? (rowStage(ingredientItem) === "awaiting_ingredients"
            ? "ราคาใส่แล้ว — บันทึกแล้วรายการนี้ครบ (เสร็จแล้ว) · ลงทะเบียนสูตร: FG และคำร้องอื่นที่ใช้สูตรนี้อ่านตัวเดียวกัน"
            : "ลงทะเบียนสูตร — รายการยังรอราคาอยู่ ครบทั้งสองอย่างแล้วถึงจบ · ชื่อสาร INCI เรียงจากมากไปน้อย คั่นด้วยจุลภาค")
          : null}
        onSaved={async (msg) => {
          setIngredientItem(null);
          setToast({ kind: "success", msg });
          setSaving(true);
          try { await load({ background: true }); } finally { setSaving(false); }
        }}
        onError={() => load({ background: true })}
      />

      {/* ส่งงาน — สร้างแถวคำร้อง + เข้าทะเบียนกลิ่นในจังหวะเดียว
          ⚠️ หัวโมดัลใช้คำเดียวกับปุ่มที่กดมา (ม-120 รวมคำ "ส่งกลิ่น"/"ส่งของ" เป็น
          "ส่งงาน") — กดปุ่มชื่อหนึ่งแล้วเจอหัวกล่องอีกชื่อ คนจะไม่แน่ใจว่ากดถูกกล่องไหม */}
      <Modal
        open={!!delivery} onClose={() => setDelivery(null)} size="lg" dismissible={!saving}
        title="ส่งงานให้ผู้ขอ — เข้าทะเบียนทันที"
        /* ── แถบเครื่องมือใต้หัวโมดัล (โซนที่ไม่เลื่อนตามฟอร์ม) ─────────────────
           ⭐ **ปุ่มเพิ่มอยู่แถวเดียวกับแท็บ** (มติผู้ใช้ 2026-08-19 · ยกแพตเทิร์นมาจาก
           โมดัลสร้างดีล) — ปุ่มล่างสุดหลุดบริบท และมองไม่ออกว่ามันเพิ่ม "แท็บ"
           ไม่ใช่ช่องในใบที่เปิดอยู่
           ⚠️ **รอบแก้ลบไม่ได้** — มันคืองานที่ลูกค้าสั่งไว้ ไม่ใช่บรรทัดที่ RD เพิ่งเพิ่ม
           เอง · ลบทิ้งได้เมื่อไรก็เท่ากับทิ้งงานเงียบ ๆ */
        toolbar={delivery && (
          <>
            {delivery.length > 1 ? (
              <Tabs
                className={styles.deliveryTabs}
                ariaLabel="direction ที่จะส่ง"
                value={String(Math.min(deliveryTab, delivery.length - 1))}
                onChange={(key) => setDeliveryTab(Number(key))}
                tabs={delivery.map((row, i) => ({
                  key: String(i),
                  label: deliveryRowLabel(row, i),
                }))}
              />
            ) : <span className={styles.deliveryTabSpacer} aria-hidden="true" />}
            {delivery.length > 1 && !delivery[deliveryTab]?.targetItemId && (
              <Button
                variant="ghost" size="sm" tone="danger" disabled={saving}
                onClick={() => {
                  setDelivery(delivery.filter((_, j) => j !== deliveryTab));
                  setDeliveryTab(Math.max(0, deliveryTab - 1));
                }}
              >
                <Trash2 size={13} aria-hidden="true" /> ลบ direction นี้
              </Button>
            )}
            <Button
              variant="ghost" size="sm" disabled={saving}
              className={styles.deliveryAdd}
              onClick={() => {
                setDelivery([...delivery, emptyDeliveryRow({ categoryCode: deliveryDefault })]);
                setDeliveryTab(delivery.length);
              }}
            >
              <Plus size={14} aria-hidden="true" /> เพิ่ม Direction
            </Button>
          </>
        )}
      >
        {delivery && (
          <>
            <p className={styles.fieldHint}>
              แต่ละแท็บคือ <strong>1 direction</strong> — บันทึกแล้วกลิ่นเข้าทะเบียนทันที
              (ส่งเป็นสินค้า = ได้สูตรพร้อมกัน) ไม่ต้องไปกรอกซ้ำที่หน้าทะเบียน
              {delivery.some((r) => r.targetItemId)
                && " · รอบแก้ที่ลูกค้าสั่งไว้ขึ้นให้แล้ว — เติมชื่อกับรหัสของตัวใหม่ได้เลย"}
            </p>
            <ScentDeliveryFields
              rows={delivery} onChange={setDelivery} scents={allScents}
              customers={registry.customers} active={deliveryTab}
              customerId={req.customerId} disabled={saving}
              briefs={req.briefs || []}
              productTypes={productTypes} formulas={registry.formulas}
            />
            <div className={`action-bar ${styles.modalActions}`}>
              <Button variant="quiet" onClick={() => setDelivery(null)} disabled={saving}>ยกเลิก</Button>
              <Button
                tone="primary"
                disabled={saving || !!deliveryBlocker}
                onClick={async () => {
                  // ⚠️ คีย์ขีดล่าง (_files ฯลฯ) เป็นของฟอร์มล้วน — File serialize
                  // เป็น {} เปล่า ๆ ส่งไปมีแต่ทางให้ server งง
                  const prevIds = new Set((req.items || []).map((x) => x.id));
                  const rows = deliveryPayload(delivery);
                  const done = await call("/items", {
                    method: "POST", body: JSON.stringify({ rows }),
                  }, `ส่งงาน ${delivery.length} รายการ · เข้าทะเบียนแล้ว`);
                  if (!done) return;
                  setDelivery(null);
                  // ม-148 — ส่งเป็นสินค้าเกิดสูตรใหม่ ⇒ ทะเบียนสูตรบนจอต้องสด (ด่านรหัสสูตรซ้ำ · ตัวเลือก "แก้มาจากสูตร")
                  if (delivery.some((r) => isDeliveredAsProduct(r.categoryCode))) refreshFormulas();
                  // ⭐ ไฟล์ประกอบ (ม-91) — แถวเพิ่งเกิดตอนส่ง จึงอัปได้ตอนนี้เท่านั้น
                  // จับคู่: แถวใหม่เรียง sortOrder ตามลำดับ direction ที่กรอก ·
                  // รอบแก้เติมแถวเดิม (targetItemId รู้อยู่แล้ว)
                  // ⚠️ อัปพังไม่ย้อนอะไร — กลิ่น/แถวบันทึกแล้ว การ์ดรายการยังแนบ
                  // ต่อได้ (สายพัฒนาแนบบนการ์ดได้ตาม ม-90)
                  if (!delivery.some((r) => (r._files || []).length)) return;
                  const after = await apiFetch(`/api/sa/requests/${id}`)
                    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
                  const freshRows = ((after && after.items) || [])
                    .filter((x) => !prevIds.has(x.id))
                    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
                  let fi = 0;
                  const failed = [];
                  for (const row of delivery) {
                    const targetId = row.targetItemId
                      ? row.targetItemId : freshRows[fi++]?.id;
                    for (const f of row._files || []) {
                      if (!targetId) { failed.push(f.name); continue; }
                      const up = await uploadAttachment({
                        entityType: "dept_request_item", entityId: targetId,
                        file: f, docType: "other",
                      });
                      if (!up.ok) failed.push(f.name);
                    }
                  }
                  if (failed.length) {
                    setToast({ kind: "error", msg: `ส่งงานเข้าทะเบียนแล้ว แต่แนบไฟล์ไม่สำเร็จ ${failed.length} ไฟล์ (${failed.join(", ")}) — แนบใหม่ได้ที่การ์ดรายการ` });
                  }
                  await load();
                }}
              >
                ส่งและเข้าทะเบียน
              </Button>
            </div>
            {deliveryBlocker && <p className={styles.fieldError}>{deliveryBlocker}</p>}
          </>
        )}
      </Modal>

      {/* ตีกลับ — เหตุผลบังคับ เพราะผู้ขอต้องรู้ว่าต้องแก้อะไรถึงจะส่งใหม่ได้ */}
      <Modal
        open={!!bounceReason} onClose={() => setBounceReason("")}
        title="ตีกลับให้แก้ไข" size="sm" dismissible={!saving}
      >
        <p className={styles.fieldHint}>
          คำร้องจะกลับไปเป็น <strong>ร่าง</strong> ของผู้ขอ โดย<strong>เลขที่ไม่เปลี่ยน</strong> —
          แก้แล้วส่งกลับมาได้เลย ไม่ต้องเปิดใบใหม่
        </p>
        <div className="form-group">
          <label htmlFor="ask-bounce">ต้องแก้อะไร</label>
          <Textarea
            id="ask-bounce" rows={3} maxLength={2000}
            value={bounceReason.trim() ? bounceReason : ""} disabled={saving}
            placeholder="เช่น ยังไม่ได้แนบไฟล์อ้างอิง / ใบสั่งขายยังไม่อนุมัติ / ระบุปริมาณที่ต้องการด้วย"
            onChange={(e) => setBounceReason(e.target.value || " ")}
          />
        </div>
        <div className={`action-bar ${styles.modalActions}`}>
          <Button variant="quiet" onClick={() => setBounceReason("")} disabled={saving}>ปิด</Button>
          <Button
            tone="primary" disabled={saving || !bounceReason.trim()}
            onClick={() => call("", {
              method: "PATCH", body: JSON.stringify({ action: "bounce", reason: bounceReason }),
            }, "ตีกลับให้ผู้ขอแก้ไขแล้ว").then((ok) => { if (ok) setBounceReason(""); })}
          >
            ตีกลับ
          </Button>
        </div>
      </Modal>

      {/* ยกเลิกคำร้อง */}
      <Modal open={!!cancelReason} onClose={() => setCancelReason("")} title="ยกเลิกคำร้อง" size="sm" dismissible={!saving}>
        <div className="form-group">
          <label htmlFor="ask-cancel">เหตุผลที่ยกเลิก</label>
          <Textarea
            id="ask-cancel" rows={3} maxLength={500}
            value={cancelReason.trim() ? cancelReason : ""} disabled={saving}
            onChange={(e) => setCancelReason(e.target.value || " ")}
          />
        </div>
        <div className="action-bar" style={{ marginTop: 16 }}>
          <button type="button" className="btn ghost" onClick={() => setCancelReason("")} disabled={saving}>ปิด</button>
          <button
            type="button" className="btn btn-danger" disabled={saving || !cancelReason.trim()}
            onClick={() => call("", {
              method: "PATCH", body: JSON.stringify({ action: "cancel", cancelReason }),
            }, "ยกเลิกคำร้องแล้ว").then((ok) => { if (ok) setCancelReason(""); })}
          >
            ยกเลิกเคสนี้
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirm}
        {...confirmCopy()}
        busy={saving}
        tone={confirm?.kind === "delete" ? "danger" : "default"}
        onConfirm={runConfirm}
        onClose={() => { setConfirm(null); setAckSigners(null); }}
      >
        {/* ⭐ **เลือกผู้เซ็นบนเอกสารตั้งแต่รับเรื่อง** (มติผู้ใช้ 2026-09-02) —
            ของเดิมช่องพวกนี้อยู่ในแท็บที่ห้าของแบบฟอร์ม PDR ⇒ **16 จาก 18 ใบไม่เคย
            ถูกกรอกเลย** (วัดจากใบจริง) แล้วเอกสารที่พิมพ์ออกไปเป็นเส้นว่างทั้งตาราง
            ⚠️ **ไม่บังคับ** — เว้นว่างแล้วกดรับเรื่องได้ตามเดิม · ก้าวนี้ต้องกดได้เร็ว
            ⚠️ โชว์เฉพาะช่องที่ **มีคนถือตำแหน่งนั้นจริง** — ช่องที่ไม่มีใครเลือกได้
            (Sale & Marketing Manager ที่ยังไม่มี role ในระบบ) เป็นช่องเปล่าที่กินที่
            เฉย ๆ · ยังพิมพ์เองได้ที่ฟอร์ม PDR เหมือนเดิม */}
        {confirm?.kind === "acknowledge" && ackSigners && requestUsesPdr(req)
          ? PDR_SIGNER_FIELDS.map((f) => {
            const picks = f.roles?.length
              ? signerPeople.filter((p) => f.roles.includes(p.role))
              : [];
            if (!picks.length) return null;
            return (
              <div className="form-group" key={f.key}>
                <label htmlFor={`ack-${f.key}`}>{f.label}</label>
                <Select
                  id={`ack-${f.key}`} fullWidth disabled={saving}
                  value={ackSigners[f.key] || ""}
                  onChange={(e) => setAckSigners({ ...ackSigners, [f.key]: e.target.value })}
                  options={[
                    { value: "", label: "— ยังไม่ระบุ —" },
                    /* ⚠️ ค่าที่เก็บคือ **ชื่อ** ไม่ใช่ id — เป็นชื่อที่ถูกพิมพ์ลงกระดาษ
                       ตอนใบออก ⇒ คนลาออก/เปลี่ยนชื่อทีหลัง เอกสารเก่าต้องไม่เปลี่ยนตาม
                       ⭐ ชื่อเดิมของใบที่ไม่มีในรายชื่อ (พิมพ์มือไว้ก่อน · คนย้าย
                       ตำแหน่งไปแล้ว) ต้องยังอยู่ในลิสต์ ไม่งั้นกดยืนยันแล้วของเดิมหาย */
                    ...(ackSigners[f.key] && !picks.some((p) => p.name === ackSigners[f.key])
                      ? [{ value: ackSigners[f.key], label: `${ackSigners[f.key]} (ของเดิมบนใบ)` }]
                      : []),
                    ...picks.map((p) => ({ value: p.name, label: p.name })),
                  ]}
                />
              </div>
            );
          })
          : null}
      </ConfirmDialog>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Workspace>
  );
}
