"use client";

/* หน้าสร้างใบสั่งขาย (เต็มหน้า — มติผู้ใช้ 2026-08-24)
 *
 * ⭐ ที่มา: ขั้น "ใส่คอนเฟิร์ม" ย้ายออกจากการปิด Won มาอยู่ตรงนี้ เพราะเอกสารยืนยัน
 * คำสั่งซื้อถูกใช้จริงที่ใบสั่งขาย (เลขที่ → เอกสารอ้างอิง · สลิป → หลักฐานงวดแรก)
 *
 * ⚠️ **ไม่มีใบเกิดจนกว่าจะกดสร้าง** — เลขที่ใบมาจากเคาน์เตอร์ที่ใช้ซ้ำไม่ได้ (0241)
 * ⇒ ฟอร์มถือทุกอย่างไว้ในเครื่องแล้วยิงคำขอเดียว · ไฟล์อัปก่อนได้เพราะพักไว้ใต้
 * ใบเสนอราคาต้นทาง (`sales_order_confirmation` ใน privateEvidence)
 *
 * ⚠️ ปุ่มระดับใบอยู่ใน **การ์ดจัดการเอกสาร** บนรางขวา เหมือนทุกเอกสารในระบบ
 * ไม่ใช่แถบปุ่มท้ายฟอร์ม (ผู้ใช้ 2026-08-24: "เป็นภาษาเดียวกันทั้งระบบ")
 */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2, ClipboardList, FileCheck2, FileText, Handshake, MapPin, Package, Wallet,
} from "lucide-react";
import Workspace from "@/components/ui/Workspace";
import { ContextCard, ContextGrid, DetailCard, DetailPageLayout } from "@/components/ui/DetailPage";
import { DocumentControlCard, DocumentSummaryCard } from "@/components/ui/DocumentControlPanel";
import { QuotationReadOnlyLineItems } from "@/components/salesPlanning/QuotationLineItems";
import { vatIncludedOf, vatSummaryRows, vatTotalsRows } from "@/lib/salesPlanning";
import SalesOrderConfirmationFields from "@/components/salesPlanning/SalesOrderConfirmationFields";
import SalesOrderDeliveryDueField from "@/components/salesPlanning/SalesOrderDeliveryDueField";
import useInstallmentDateMode from "@/components/salesPlanning/installmentDates/useInstallmentDateMode";
import InstallmentDateCell from "@/components/salesPlanning/installmentDates/InstallmentDateCell";
import BillingPolicyStrip from "@/components/salesPlanning/installmentDates/BillingPolicyStrip";
import AlertBanner from "@/components/ui/AlertBanner";
import Button from "@/components/ui/Button";
import StatusNotice from "@/components/ui/StatusNotice";
import Input from "@/components/ui/Input";
import Textarea from "@/components/ui/Textarea";
import DateInput from "@/components/ui/DateInput";
import PendingFiles from "@/components/ui/PendingFiles";
import SkeletonRows from "@/components/ui/Skeleton";
import { TableScroll } from "@/components/ui/Table";
import { useCan } from "@/lib/roleContext";
import { fmtDate, fmtMoney, fmtNumber, naText, NA } from "@/lib/format";
import { businessDate } from "@/lib/businessDate";
import { branchLabel } from "@/lib/master/thaiAddress";
import { customerHeadline } from "@/lib/master/customerAr";
import { isExciseOrder } from "@/lib/sales/historicalOrders";
import { previewInstallments } from "@/lib/sales/salesOrderPayments";
import { ORDER_PLAN_BADGE, ORDER_PLAN_REASON_MAX, ORDER_PLAN_REASON_MIN, orderPlanChange } from "@/lib/sales/salesOrderPaymentPlan";
import QuotationInstallments from "@/components/salesPlanning/QuotationInstallments";
import StatusBadge from "@/components/ui/StatusBadge";
import { NO_BILLING_TEXT, asksNeed, dateModeOf } from "@/lib/sales/billingRule";
import {
  createFormDateCheck, createFormInstallmentItems, createFormPlanNote, createFormTermsKind, createFormTermsState,
} from "@/lib/sales/salesOrderCreateInstallments";
import { validateOrderConfirmation, MAX_CONFIRM_ATTACHMENTS } from "@/lib/sales/orderConfirmationDocs";
import { uploadFileBytes } from "@/lib/master/uploadFile";
import { describeResponseError } from "@/lib/fetchError";
import { httpLoadFailure, thrownLoadFailure } from "@/lib/ui/loadFailure";
import { RESPONSE_WARNING_TOAST, responseWarningText } from "@/lib/apiWarnings";
import { notifyToast } from "@/lib/feedback";
import AccessDenied from "@/components/ui/AccessDenied";
import styles from "./page.module.css";
import { apiFetch, apiJson } from "@/lib/apiFetch";

const EMPTY_CONFIRMATION = { docType: "", docNo: "", docDate: "", attachments: [] };

/* ใบเสนอราคาต้นทาง + รอบวางบิลของลูกค้าในคำขอเดียว (`include=billingTerms` · ดู GET ใบเสนอราคา)
   ⚠️ ใช้ทั้งตอนโหลดหน้าและตอนโหลดรอบใหม่ — ทางเดียว สองจังหวะอ่านค่าชุดเดียวกันเสมอ */
const quoteUrl = (quotationId) => `/api/sales-planning/quotations/${encodeURIComponent(quotationId)}?include=billingTerms`;

function NewSalesOrderInner() {
  const router = useRouter();
  const params = useSearchParams();
  const canEdit = useCan("salesplan:edit");
  const quotationId = params.get("quotationId") || "";
  // กลับไปที่เดิมเมื่อยกเลิก (แพตเทิร์นเดียวกับ /sa/quotations/new) — ค่าที่ไม่ใช่
  // เส้นทางภายในถูกทิ้ง เพราะ open redirect จากโดเมนตัวเองเคยหลุดมาแล้ว
  const backRaw = params.get("returnTo");
  const returnTo = backRaw && backRaw.startsWith("/") && !backRaw.startsWith("//")
    ? backRaw
    : (quotationId ? `/sa/quotations/${quotationId}` : "/sa/sales-orders");

  const [quote, setQuote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const [referenceDoc, setReferenceDoc] = useState("");
  const [referenceTouched, setReferenceTouched] = useState(false);
  const [notes, setNotes] = useState("");
  // กำหนดส่งสินค้า (0363) — ไม่บังคับ · ว่าง = ยังไม่ตกลงวันส่ง
  const [deliveryDueDate, setDeliveryDueDate] = useState("");
  const [confirmation, setConfirmation] = useState(EMPTY_CONFIRMATION);
  const [confirmFiles, setConfirmFiles] = useState([]);
  /* รอบวางบิล + เงื่อนไขเครดิตของลูกค้า (mig 0389) — มากับใบเสนอราคา (createFormTermsState)
     `null` = ใบไม่ผูกลูกค้า · `{ status: 'ready', supported, rule, … }` · `{ status: 'error', detail }` */
  const [terms, setTerms] = useState(null);
  const [termsRefreshing, setTermsRefreshing] = useState(false);
  const [firstPaid, setFirstPaid] = useState(false);
  const [firstPaidOn, setFirstPaidOn] = useState("");
  const [firstFiles, setFirstFiles] = useState([]);

  useEffect(() => {
    if (!quotationId) { setLoading(false); setError("ไม่ได้ระบุใบเสนอราคาต้นทาง"); return; }
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const res = await apiFetch(quoteUrl(quotationId), { cache: "no-store" });
        if (!res.ok) throw new Error(await describeResponseError(res, "โหลดใบเสนอราคาไม่สำเร็จ"));
        const data = await res.json();
        if (!alive) return;
        setQuote(data);
        setTerms(createFormTermsState(data?.billingTerms));
        setNotes(data?.notes || "");
      } catch (e) {
        if (alive) setError(e.message || "โหลดใบเสนอราคาไม่สำเร็จ");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [quotationId]);

  /* ── รอบวางบิลของลูกค้า (ม็อก billing-cycle จอ B) ─────────────────────────────
     มากับใบเสนอราคาในคำขอแรก ⇒ ตารางงวดขึ้นเป็นรูปสุดท้ายตั้งแต่เฟรมแรก (เดิมอ่านทะเบียนลูกค้าทั้งก้อนแยกอีกคำขอ
     ตารางโชว์ช่องกำหนดชำระก่อนแล้วค่อยสลับเป็นตัวเลือกรอบ · วันที่พิมพ์ไว้ระหว่างนั้นกลายเป็นป้าย "ที่บันทึกอยู่" — review S4 26/09)
     ⚠️ โหลดไม่ขึ้น = **ไม่บล็อกหน้า** — ตารางกลับเป็นช่องกำหนดชำระแบบเดิม + บอกเหตุพร้อมปุ่มลองใหม่
     ⚠️ ฐานที่ยังไม่รัน 0389 = `supported: false` = หน้าเหมือนเดิมทุกอย่าง ไม่ขึ้นแถบชวน "ไปตั้งรอบ" ที่ทะเบียนยังรับไม่ได้
     โหลดรอบใหม่ (ปุ่มลองใหม่ · กลับมาจากแท็บทะเบียนลูกค้า) = ตัวจัดการเหตุการณ์ ไม่ใช่ effect — ไม่มี setState ใน effect
     ⚠️ โหลดใหม่ล้มขณะที่มีรอบอยู่แล้ว = คงรอบเดิม — สลับไปแถบ error จะพับตัวเลือกรอบที่เลือกไว้ทั้งตาราง
        (ยังไม่มีรอบ/ล้มอยู่แล้ว = ขึ้นแถบ error ได้ ตารางหน้าตาเดิม: ช่องกำหนดชำระ) */
  const termsBusy = useRef(false);
  const refreshTerms = useCallback(async () => {
    if (!quotationId || termsBusy.current) return;
    termsBusy.current = true;
    setTermsRefreshing(true);
    try {
      const data = await apiJson(quoteUrl(quotationId), {
        cache: "no-store", fallbackError: "โหลดรอบวางบิลของลูกค้าไม่สำเร็จ",
      });
      setTerms(createFormTermsState(data?.billingTerms));
    } catch (e) {
      const failure = e?.status ? httpLoadFailure(e.status, e.data?.error) : thrownLoadFailure(e);
      setTerms((prev) => (prev?.status === "ready" && prev.supported && prev.rule
        ? prev
        : { status: "error", detail: failure.detail }));
    } finally {
      termsBusy.current = false;
      setTermsRefreshing(false);
    }
  }, [quotationId]);

  /* ปุ่มทะเบียนลูกค้าเปิด **แท็บใหม่** — ฟอร์มนี้ไม่มีร่างและไม่มีตัวกันออกจากหน้า กดแล้วเปลี่ยนหน้าในแท็บเดิม
     = เอกสารยืนยัน · ไฟล์ที่เลือก · วันที่ที่กรอก หายหมด (review S4 26/09)
     ⇒ กลับมาที่แท็บนี้ (focus / visibilitychange) หลังเคยกดปุ่มนั้น = โหลดรอบใหม่ ให้รอบที่เพิ่งตั้งเปิดตัวเลือกได้ทันที
     ไม่ต้องเริ่มฟอร์มใหม่ · สองเหตุการณ์มาพร้อมกันตอนสลับแท็บ — `termsBusy` กันยิงซ้ำ
     ⚠️ โหลดใหม่ = GET ใบเสนอราคาทั้งใบ (ทางเดียวกับตอนเปิดหน้า) — ยิงเฉพาะตอนกดลองใหม่/กลับจากแท็บทะเบียน ไม่ใช่ทุกครั้งที่สลับแท็บ
     คลิกกลาง/Ctrl-คลิก (เปิดแท็บเองโดยไม่ผ่าน onClick) นับด้วย — `onAuxClick` */
  const registryOpened = useRef(false);
  const markRegistryOpened = () => { registryOpened.current = true; };
  useEffect(() => {
    if (creating) return undefined;
    const onReturn = () => {
      if (!registryOpened.current || document.visibilityState !== "visible") return;
      refreshTerms();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [creating, refreshTerms]);
  /* ⭐ ตัวแก้/ช่องวันวางบิล/คำใต้ตาราง = **เฉพาะตอนรู้กติกา** (`termsKind` 'rule' · 'unset': โหลดขึ้น · ฐานรองรับ) — โหลดไม่ขึ้น /
       ใบไม่ผูกลูกค้า / ฐานยังไม่รัน 0389 = ไม่รู้ ⇒ ช่องกำหนดชำระอย่างเดียวแบบเดิม (`createFormTermsKind`)
       🐞 review 28/09: เดิมเปิดช่องและพูด "ลูกค้ายังไม่ตั้งกำหนดวางบิล" ทุกกรณีที่ไม่ใช่ `supported: false` — รวมตอนโหลดไม่ขึ้น
          (ลูกค้าอาจมีกติกาอยู่แล้ว · วันวางบิลที่พิมพ์เองกับกติกาจริงคิดคนละวัน) และใบไม่ผูกลูกค้า
     ⚠️ ห้ามอ่านช่องในของกติกาตรง ๆ — ถามตัวช่วยของ billingRule.js (dateModeOf · asksNeed · describeRule) */
  const termsKind = createFormTermsKind(terms);
  /* ⭐ รุ่นสี่ (มติเจ้าของ 29/09 แบบ A): รู้กติกา ('rule' · 'unset') = ตัวแก้ตาม `dateModeOf` ตัวเดียวกับใบ SO ·
     ไม่รู้ ('error' · 'off') = กำหนดชำระอย่างเดียวแบบเดิม (`billingOff` — ไม่รู้ ≠ ไม่ต้องวางบิล · ค่าที่อาจชนกติกาจริงไม่มีทางกรอก) */
  const billingOn = termsKind === "rule" || termsKind === "unset";
  const customerRule = billingOn ? terms.rule : null;
  const skipReady = billingOn && terms?.billingSkipReady === true;
  const planNote = createFormPlanNote(customerRule, { termsKind });

  /* เลขที่เอกสารยืนยันเป็นค่าตั้งต้นของ "เอกสารอ้างอิง" (กติกาเดิมของ 0246 ที่เคยไหล
     มาจากตอนปิด Won) — หยุดตามทันทีที่ผู้ใช้พิมพ์ทับ ไม่ใช่ทับของที่เขาแก้ไว้ */
  useEffect(() => {
    if (referenceTouched) return;
    setReferenceDoc(confirmation.docNo || "");
  }, [confirmation.docNo, referenceTouched]);

  const lines = useMemo(
    () => [...(quote?.lines || [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [quote],
  );
  const totals = useMemo(() => ({
    subtotal: Number(quote?.subtotal || 0),
    discountAmount: Number(quote?.discountAmount || 0),
    vatAmount: Number(quote?.vatAmount || 0),
    totalAmount: Number(quote?.totalAmount || 0),
  }), [quote]);
  /* ⭐ ใบ "รวม VAT แล้ว" (มติเจ้าของ 03/12/2026): ยอดของใบสั่งขายคัดจาก QT ตรง ๆ ⇒ ตัดสินจากรูปยอดแบบเดียวกับหน้าใบสั่งขาย
     (QT ก่อนไล่แก้ที่ VAT ยังเป็น 0 = แถว "VAT 0.00" เดิม ไม่แตกยอดหลอก ๆ) */
  const vatDoc = totals;
  const vatRows = vatTotalsRows(vatDoc, fmtMoney);
  /* ⭐ ปรับแผนงวดตั้งแต่หน้าสร้าง (mig 0441 · มติเจ้าของ 27/11/2026 ข้อ 1) — `planDraft` null = เดินตามแผนของ QT ·
     ตัวแก้ = `QuotationInstallments` ตัวเดียวกับหน้า QT และโมดัล "ปรับแผนงวด" ของใบร่าง (กฎ AGENTS.md ฟอร์มเดียวหลายทางเรียก)
     ⭐ ตารางวันงวดข้างล่างเดินตามแผนที่ปรับทันที (วันที่กรอกไว้ติดเลขงวด) · ตรวจด้วย `orderPlanChange` ตัวเดียวกับ POST
       — เท่า QT = ไม่ส่งแผน (ไม่ต้องมีเหตุผล) · ต่าง = บังคับเหตุผล (ข้อ 4) */
  const [planDraft, setPlanDraft] = useState(null);
  const [planReason, setPlanReason] = useState("");
  const effectivePlan = planDraft ?? quote?.paymentPlan;
  const planCheck = useMemo(
    () => (planDraft ? orderPlanChange({
      plan: planDraft, reason: planReason, total: totals.totalAmount, quotePlan: quote?.paymentPlan, rows: [],
    }) : null),
    [planDraft, planReason, totals.totalAmount, quote?.paymentPlan],
  );
  const plannedInstallments = useMemo(
    () => previewInstallments(effectivePlan, totals.totalAmount),
    [effectivePlan, totals.totalAmount],
  );
  /* ⭐ ช่องวันงวดตัวเดียวกับใบ SO (สองช่องแยก · มติ 02/11 · AGENTS.md สร้าง/แก้ใช้ตัวเดียว) — งวดตามแผนของ QT เป็นแถวของร่าง
     (id ชั่วคราวตามลำดับงวด · ยังไม่มีแถวในฐาน) · ไม่มีบันทึกแยก (`create`) — ร่างไปกับคำขอสร้างใบ
     ⚠️ ไม่มีค่าตั้งต้น — ทุกงวดเริ่มที่ยังไม่ตั้ง (มติ 26/09: ไม่บังคับ) · DateInput ลงร่างเฉพาะวันที่ครบ */
  const plannedRows = useMemo(
    () => plannedInstallments.map((row) => ({ ...row, id: `plan-${row.seq}`, preview: false })),
    [plannedInstallments],
  );
  const dateMode = useInstallmentDateMode({
    rows: plannedRows,
    ruleValue: customerRule,
    todayIso: businessDate(),
    available: !creating,
    busy: creating,
    create: true,
    skipReady,
    billingOff: !billingOn,
  });
  const currentDatesOf = dateMode.current;
  /* ค่าต่องวด `{ [seq]: { billingDate, billingEvent, dueDate, billingSkip } }` — ตามที่ตาเห็นในตาราง (ร่างของโหมด) */
  const valuesBySeq = useMemo(
    () => Object.fromEntries(plannedRows.map((row) => [row.seq, currentDatesOf(row)])),
    [plannedRows, currentDatesOf],
  );

  const confirmationCheck = useMemo(
    () => validateOrderConfirmation({
      ...confirmation,
      // ไฟล์ยังไม่ได้อัป — ใส่ตัวแทนไว้ให้ตัวตรวจนับจำนวนได้ (อัปจริงตอนกดสร้าง)
      attachments: confirmFiles.map((f) => ({ fileUrl: "pending", fileName: f.name })),
    }),
    [confirmation, confirmFiles],
  );
  const paymentError = firstPaid && !firstPaidOn
    ? "ระบุวันที่ลูกค้าจ่ายงวดแรก"
    : firstPaid && !firstFiles.length
      ? "แนบหลักฐานการชำระงวดแรกอย่างน้อย 1 ไฟล์"
      : "";
  /* วันที่ผิด (ปีพิมพ์พลาด · วันที่ไม่มีจริง) + ด่านเขียนรุ่นสี่ (ไม่ต้องวางบิลห้ามมีวันวางบิล · รอเหตุการณ์ไม่มีกำหนดชำระ) กันตั้งแต่บนจอ
     ด้วยตัวตรวจเดียวกับ POST — เดิมรู้ตัวหลังอัปไฟล์เสร็จแล้วได้ 400 · ไม่รู้กติกา = ตรวจรูปอย่างเดียว (POST ตรวจด้วยกติกาที่ server อ่าน) */
  const itemOptions = useMemo(() => ({ skipReady, billingOn }), [skipReady, billingOn]);
  const dateCheck = useMemo(
    () => createFormDateCheck(plannedInstallments, valuesBySeq, { ...itemOptions, rule: billingOn ? customerRule : undefined }),
    [plannedInstallments, valuesBySeq, itemOptions, billingOn, customerRule],
  );
  const blockedReason = !confirmationCheck.ok
    ? confirmationCheck.error
    : (planCheck?.error || paymentError || dateCheck.error);

  const uploadOne = useCallback(async (file) => {
    // ไบต์ขึ้น bucket ส่วนตัวตรงจากเบราว์เซอร์ด้วย signed URL — ไม่ผ่าน function
    // จึงไม่ติดเพดาน request body 4.5 MB ของโฮสติ้ง
    const ref = await uploadFileBytes({
      file, entityType: "sales_order_confirmation", entityId: quotationId,
    });
    return {
      fileUrl: ref.url || null,
      driveFileId: ref.driveFileId || null,
      storageBucket: ref.storageBucket || null,
      storagePath: ref.storagePath || null,
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    };
  }, [quotationId]);

  const create = useCallback(async () => {
    if (blockedReason) { setError(blockedReason); return; }
    setCreating(true);
    setError("");
    try {
      const confirmAttachments = [];
      for (const file of confirmFiles) confirmAttachments.push(await uploadOne(file));
      const firstEvidence = [];
      for (const file of firstFiles) firstEvidence.push(await uploadOne(file));

      const res = await apiFetch("/api/sales-planning/sales-orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          quotationId,
          referenceDoc: referenceDoc.trim() || null,
          notes,
          deliveryDueDate,
          confirmation: confirmation.docType
            ? { ...confirmation, attachments: confirmAttachments }
            : null,
          // กำหนดชำระ + วันวางบิล/รอเหตุการณ์ (+ ติ๊กไม่ต้องวางบิล) รายงวด — เฉพาะงวดที่มีค่า (ไม่ตั้ง = ไม่ส่ง)
          installments: createFormInstallmentItems(plannedInstallments, valuesBySeq, itemOptions),
          firstPayment: firstPaid ? { paidOn: firstPaidOn, evidence: firstEvidence } : null,
          // แผนงวดที่ปรับ (0441) — ส่งเฉพาะตอนต่างจาก QT (planCheck.plan) · เท่า QT/ไม่ได้ปรับ = ไม่ส่ง (เดินตามแผน QT)
          ...(planCheck?.plan ? { paymentPlan: planDraft, paymentPlanReason: planReason.trim() } : {}),
        }),
      });
      if (!res.ok) throw new Error(await describeResponseError(res, "สร้างใบสั่งขายไม่สำเร็จ"));
      const data = await res.json();
      /* ใบออกแล้วแต่ตั้งงวดตามที่กรอกไม่สำเร็จ (201 + `warning`) — ทักผ่านถาดกลางซึ่งอยู่ที่ layout
         ⇒ ไม่หายตอน router.push · 🐞 เดิมหน้านี้ไม่อ่านคีย์นี้ = วันที่กรอกหายเงียบ (lib/apiWarnings.js) */
      const warning = responseWarningText(data);
      if (warning) notifyToast.warning(warning, RESPONSE_WARNING_TOAST);
      router.push(`/sa/sales-orders/${data.id}`);
    } catch (e) {
      /* ⚠️ ล้มแล้ว **ไม่มีการเก็บกวาดไฟล์ที่อัปไปแล้ว** — ไฟล์ค้างอยู่ในโฟลเดอร์ order-confirmation ของใบเสนอราคาใบนี้
         โดยไม่มีใบไหนอ้าง แล้วหายไปพร้อมโฟลเดอร์ตอนใบเสนอราคาถูกลบ (docs/upload-receipts.md §รอบสอง)
         🐞 เดิมตรงนี้ยิง DELETE /api/upload พร้อม storagePath ทีละไฟล์ — เส้นนั้นตอบ 403 กับคำขอแบบนี้มาตลอด
            (ไฟล์ในถังเก็บไม่มีใบรับการอัปโหลด จึงไม่รู้ว่าใครอัป) ⇒ ไม่เคยลบได้สักไฟล์ ถอดคำขอออกแล้ว 2026-10-09
         ⚠️ กดสร้างใหม่ = อัปทุกไฟล์ใหม่อีกรอบ (หน้านี้ไม่จำ ref ของรอบที่ล้ม) */
      setError(e.message || "สร้างใบสั่งขายไม่สำเร็จ");
      setCreating(false);
    }
  }, [blockedReason, confirmFiles, firstFiles, uploadOne, quotationId, referenceDoc, notes, deliveryDueDate, confirmation, plannedInstallments, valuesBySeq, itemOptions, firstPaid, firstPaidOn, planCheck, planDraft, planReason, router]);

  if (!canEdit) return <AccessDenied title="สร้างใบสั่งขาย" message="ไม่มีสิทธิ์สร้างใบสั่งขาย" />;

  if (loading) {
    return (
      <Workspace icon={<ClipboardList size={22} />} title="สร้างใบสั่งขาย" back={{ href: returnTo, label: "กลับ" }}>
        <SkeletonRows rows={6} />
      </Workspace>
    );
  }

  if (!quote) {
    return (
      <Workspace icon={<ClipboardList size={22} />} title="สร้างใบสั่งขาย" back={{ href: returnTo, label: "กลับ" }}>
        <AlertBanner tone="danger">{error || "ไม่พบใบเสนอราคาต้นทาง"}</AlertBanner>
      </Workspace>
    );
  }

  const deal = quote.deal || null;
  /* ⭐ ใบค่าสรรพสามิต (PR4 · mig 0416) — SO ที่ได้ไม่มีดีล/โครงการ · ไม่นับ Actual · ผู้ยื่น = เจ้าของดีลของ SO ต้นทาง
     (`sourceDeal` ใช้บอกชื่อคนกดยื่นอย่างเดียว ไม่ใช่ดีลของใบ) */
  const excise = isExciseOrder(quote);
  const submitOwnerName = String((excise ? quote.sourceDeal?.ownerName : deal?.ownerName) || "").trim();
  const exciseSourceNo = quote.metadata?.exciseSource?.orderNumber || quote.sourceSalesOrderId || "";
  const todayIso = businessDate();
  const customerHref = quote.customerId ? `/database/customers/${quote.customerId}` : "";

  /* แถบเหนือตารางงวด (รุ่นสี่ · แบบ A) = แถบนโยบายตัวเดียวกับแผงงวดของใบ SO (`BillingPolicyStrip`):
     · ตอบแล้ว = ประโยคนโยบาย + ลิงก์ทะเบียนลูกค้า · ยังไม่ระบุ/รูปเดิม = แถบถาม "ลูกค้ารายนี้ต้องวางบิลไหม?" (คนที่ตั้งได้ตอบผ่านโมดัล
       ยืนยัน · คนอื่นอ่านอย่างเดียว) — ตอบแล้วโหลดกติกาใหม่ (`refreshTerms`) ตัวแก้เปลี่ยนวิธีทันที วันที่ร่างไว้อยู่ครบ
     · ยังไม่ระบุ = **ข้อความเครดิตเดิม** อ่านอย่างเดียว (ช่องอิสระที่ถอดจากฟอร์มลูกค้าแล้ว · มติ 26/09) ช่วยตอบคำถาม
     · โหลดไม่ขึ้น = บอกเหตุ + ลองใหม่ (ไทยนำ + ข้อความดิบเป็นบรรทัดเล็ก — มติ 23/09 · StatusNotice `detail`)
     · ฐานยังไม่รัน 0389 / ใบไม่ผูกลูกค้า = ไม่มีแถบ (หน้าเหมือนเดิม)
     ลิงก์ชี้การ์ด `#billing-rule` บนหน้าลูกค้า (CustomerBillingRuleCard) — เปิดแท็บใหม่ ดูเหตุผลที่ `registryOpened` */
  let termsNotice = null;
  if (terms?.status === "error") {
    termsNotice = (
      <StatusNotice
        tone="warning"
        role="note"
        className={styles.termsNotice}
        detail={terms.detail || undefined}
        action={(
          <Button size="sm" tone="neutral" disabled={termsRefreshing} onClick={refreshTerms}>
            {termsRefreshing ? "กำลังโหลด…" : "ลองใหม่"}
          </Button>
        )}
      >
        โหลดกติกาการวางบิลของลูกค้าไม่สำเร็จ — กรอกกำหนดชำระเองได้ตามเดิม
      </StatusNotice>
    );
  } else if (billingOn) {
    termsNotice = (
      <div className={styles.termsNotice}>
        <BillingPolicyStrip
          ruleValue={customerRule}
          customer={{ id: quote.customerId, arCode: terms.arCode, billingRuleUpdatedAt: terms.billingRuleUpdatedAt }}
          canEdit={terms.canEditBillingRule}
          v4Ready={skipReady}
          mode={dateMode}
          openCount={plannedRows.length}
          customerHref={customerHref}
          onRegistryOpened={markRegistryOpened}
          onSaved={refreshTerms}
          ownerName={submitOwnerName}
        />
        {asksNeed(customerRule) && terms.creditTerms ? (
          <p className={styles.termsSub}>
            <span className={styles.termsLabel}>ข้อความเครดิตเดิม</span> {terms.creditTerms}
          </p>
        ) : null}
      </div>
    );
  }
  /* หัวคอลัมน์วันวางบิล — ไม่ต้องวางบิล/ไม่บังคับ บอกครั้งเดียวที่หัว (แถวเป็นขีด · ตัวเดียวกับแผงงวดของใบ) */
  const billNote = billingOn
    ? ({ notNeeded: NO_BILLING_TEXT, optional: "ไม่บังคับ" }[dateModeOf(customerRule).billingColumn] || "")
    : "";
  const billHead = billNote ? `วันวางบิล (${billNote})` : "วันวางบิล";

  const rightRail = (
    <>
      <DocumentSummaryCard
        title="ยอดสุทธิ ใบสั่งขาย"
        total={fmtMoney(totals.totalAmount)}
        rows={[
          { id: "subtotal", label: "ยอดก่อนส่วนลด", value: fmtMoney(totals.subtotal) },
          { id: "discount", label: "ส่วนลด", value: totals.discountAmount > 0 ? `-${fmtMoney(totals.discountAmount)}` : NA },
          ...vatSummaryRows(vatDoc, fmtMoney),
          { id: "actual", label: "Actual ก่อน VAT", value: "ยังไม่นับ" },
        ]}
      />
      <DocumentControlCard
        eyebrow="SALES ORDER CONTROL"
        title="จัดการเอกสาร"
        status="ยังไม่ออกใบ"
        statusColor="var(--text-3)"
        statusDescription="ตรวจข้อมูลและยืนยันคำสั่งซื้อ ก่อนออกเลขที่ใบ"
        workflowSteps={[
          { id: "create", label: "สร้างใบสั่งขาย", hint: "คุณอยู่ตรงนี้ — เลขที่ใบออกตอนกดสร้าง", state: "current" },
          // ชื่อเจ้าของดีลติดมาตั้งแต่ราง — AC ที่ออกใบแทนจะได้รู้ตั้งแต่ก่อนกดสร้างว่าต้องส่งต่อให้ใคร
          { id: "submit", label: "ยื่นอนุมัติ", hint: `ต้องมีเอกสารยืนยันคำสั่งซื้อ · ยื่นได้เฉพาะ AE เจ้าของดีล${submitOwnerName ? ` (${submitOwnerName})` : ""}` },
          { id: "approve", label: "อนุมัติใบ", hint: excise ? "ค่าสรรพสามิตไม่นับ Actual · งวดถูกล็อกยอด" : "Actual เข้าเดือนที่อนุมัติ · งวดถูกล็อกยอด" },
          { id: "payment", label: "บัญชีรับรองการชำระ", hint: "ทีละงวดตามหลักฐานที่แนบ" },
          // ⭐ ขั้นสุดท้ายจริง ๆ (มติ 2026-08-30) — บัญชีปิดใบได้เมื่อเก็บครบทุกงวด
          { id: "close", label: "บัญชีปิดใบ", hint: "กดได้เมื่อรับรองครบทุกงวดแล้ว" },
        ]}
        notices={confirmation.docType
          ? null
          : (
            <span className={`ui-badge ${styles.hintBadge}`}>
              ยังไม่กรอกเอกสารยืนยัน — สร้างใบร่างได้ แต่ยื่นอนุมัติไม่ได้จนกว่าจะมี
            </span>
          )}
        primaryAction={{
          id: "create",
          kind: "save",
          label: creating ? "กำลังสร้าง…" : "สร้างใบสั่งขาย",
          disabled: !!blockedReason,
          disabledReason: blockedReason || undefined,
          onClick: create,
        }}
        dangerActions={[{ id: "cancel", kind: "cancel", label: "ยกเลิกการสร้าง", href: returnTo }]}
        busy={creating}
        footer="เลขที่ใบออกตอนกดสร้าง และใช้ซ้ำไม่ได้ — ใบจะยังไม่ถูกบันทึกจนกว่าจะกด"
      />
    </>
  );

  return (
    <Workspace
      icon={<ClipboardList size={22} />}
      title="สร้างใบสั่งขาย"
      subtitle={`จากใบเสนอราคา ${naText(quote.quoteNumber)} ที่ปิด Won แล้ว — ตรวจข้อมูล ยืนยันคำสั่งซื้อ และตั้งงวดชำระ ก่อนออกใบ`}
      back={{ href: returnTo, label: `กลับไปใบเสนอราคา ${naText(quote.quoteNumber)}` }}
    >
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}

      <ContextGrid>
        {/* 🐞 `quote.customer` ไม่เคยมีใครเติม (quoteSelect มีแค่ดีล) ⇒ รหัส AR หายจากหัวการ์ดมาตลอด ·
            แถวลูกค้าที่โหลดมาเพื่อรอบวางบิลมีรหัสอยู่แล้ว ใช้ต่อได้ (ทะเบียนสด เหมือนหน้าใบสั่งขาย) */}
        <ContextCard
          icon={Building2}
          href={customerHref || undefined}
          eyebrow="ลูกค้า"
          title={naText(customerHeadline(quote.customerName, quote.customer?.arCode || terms?.arCode))}
          subtitle="ข้อมูลลูกค้าของเอกสาร"
          facts={[{ label: "ผู้ติดต่อ", value: naText(quote.contactName) }]}
        />
        {excise ? (
          <ContextCard
            icon={ClipboardList}
            href={quote.sourceSalesOrderId ? `/sa/sales-orders/${quote.sourceSalesOrderId}` : undefined}
            eyebrow="ใบสั่งขายต้นทาง"
            title={naText(exciseSourceNo)}
            subtitle="ใบสั่งขายของลูกค้าที่ใบนี้เก็บค่าสรรพสามิต"
            facts={[{ label: "เจ้าของดีลต้นทาง", value: naText(quote.sourceDeal?.ownerName) }]}
          />
        ) : (
          <>
            {/* การ์ด "โครงการ" ถูกถอด (ยุบดีล/โครงการ P2d · มติเจ้าของ 13/11/2026 ④) */}
            <ContextCard
              icon={Handshake}
              href={deal?.id ? `/sa/deals/${deal.id}` : undefined}
              eyebrow="ดีล"
              title={naText(deal?.title)}
              subtitle={`${naText(deal?.team)} · ${naText(deal?.ownerName)}`}
              facts={[{ label: "สถานะ", value: deal?.stage === "won" ? "Won" : naText(deal?.stage) }]}
            />
          </>
        )}
        <ContextCard
          icon={FileText}
          href={`/sa/quotations/${quote.id}`}
          eyebrow={excise ? "ใบเสนอราคาค่าสรรพสามิต" : "ใบเสนอราคา Won"}
          title={naText(quote.quoteNumber)}
          subtitle={excise
            ? (quote.acceptedAt ? `ลูกค้ารับ ${fmtDate(quote.acceptedAt)}` : "ลูกค้ารับแล้ว")
            : (quote.acceptedAt ? `ปิด Won ${fmtDate(quote.acceptedAt)}` : "ปิด Won แล้ว")}
          facts={[{ label: "แผนชำระ", value: `${plannedInstallments.length || 1} งวด` }]}
        />
      </ContextGrid>

      <DetailPageLayout asideLabel="สรุปและจัดการ ใบสั่งขาย" aside={rightRail}>
        <DetailCard
          icon={Package}
          eyebrow="ORDER LINES"
          title="รายการสินค้าและบริการ"
          meta={`${lines.length} รายการ · คัดลอกจาก ${naText(quote.quoteNumber)} ตอนสร้าง แก้ที่นี่ไม่ได้`}
        >
          <QuotationReadOnlyLineItems
            lines={lines}
            summaryRows={[
              { id: "subtotal", label: "ยอดก่อนส่วนลด", value: fmtMoney(totals.subtotal) },
              ...(totals.discountAmount > 0 ? [{ id: "discount", label: "ส่วนลด", value: `-${fmtMoney(totals.discountAmount)}` }] : []),
              ...vatRows.beforeTotal,
            ]}
            grandTotal={fmtMoney(totals.totalAmount)}
            vatIncluded={vatIncludedOf(vatDoc)}
            breakdownRows={vatRows.afterTotal}
          />
        </DetailCard>

        {/* ⭐ ก้อนที่ย้ายมาจากการปิด Won — อยู่เหนือ "ข้อมูลบนเอกสาร" เพราะชนิดเอกสาร
            เปลี่ยนความหมายของช่องอื่น (เลขที่บังคับ/ไม่บังคับ) และเป็นค่าตั้งต้นของ
            เอกสารอ้างอิง (กฎฟอร์ม §ลำดับคำถาม ข้อ 1) */}
        <DetailCard
          icon={FileCheck2}
          eyebrow="ORDER CONFIRMATION"
          title="ยืนยันคำสั่งซื้อ"
          meta="ลูกค้ายืนยันด้วยเอกสารอะไร — ใบสั่งขายเก็บไว้เป็นหลักฐานของใบนี้"
        >
          <SalesOrderConfirmationFields
            value={confirmation}
            onChange={setConfirmation}
            files={confirmFiles}
            onFilesChange={setConfirmFiles}
            onOversize={setError}
            disabled={creating}
          />
        </DetailCard>

        <DetailCard
          icon={MapPin}
          eyebrow="ON THIS DOCUMENT"
          title="ข้อมูลบนเอกสาร"
          meta={`ที่อยู่และผู้ติดต่อยึดตามใบเสนอราคา ${naText(quote.quoteNumber)}`}
        >
          <div className={styles.docGrid}>
            <div>
              <dl className={styles.addressList}>
                <div>
                  <dt className="toolbar-label">ที่อยู่ออกบิล{quote.branchCode ? ` · ${branchLabel(quote.branchCode)}` : ""}</dt>
                  <dd>{naText(quote.billingAddress)}</dd>
                </div>
                <div>
                  <dt className="toolbar-label">ที่อยู่จัดส่ง</dt>
                  <dd>{quote.shippingAddress || naText(quote.billingAddress)}</dd>
                </div>
                <div>
                  <dt className="toolbar-label">ผู้ติดต่อ</dt>
                  <dd>{naText([quote.contactName, quote.contactPhone].filter(Boolean).join(" · "))}</dd>
                </div>
              </dl>
              <p className="form-note">แก้ที่นี่ไม่ได้ — ต้องแก้ที่ใบเสนอราคา (ใบที่อนุมัติแล้วต้องออก Rev.)</p>
            </div>
            <div className={styles.formStack}>
              <div>
                <span className="toolbar-label">วันที่ใบสั่งขาย</span>
                {/* มติ 2026-08-18: วันที่ SO = วันที่สร้างใบ แก้ไม่ได้ · กำหนดชำระอยู่ที่งวด */}
                <div className="readable-field is-compact">{fmtDate(businessDate())} <span className="readable-field-empty">— วันที่กดสร้าง แก้ไม่ได้</span></div>
              </div>
              <label>
                <span>เอกสารอ้างอิง</span>
                <Input
                  value={referenceDoc} maxLength={200} disabled={creating}
                  placeholder="เช่น PO-2569-00123 · สัญญาเลขที่ ABC/2569"
                  onChange={(event) => { setReferenceTouched(true); setReferenceDoc(event.target.value); }}
                />
                <p className="form-note">เติมให้อัตโนมัติจากเลขที่เอกสารยืนยันด้านบน · แก้ทับได้</p>
              </label>
              <SalesOrderDeliveryDueField
                value={deliveryDueDate}
                onChange={setDeliveryDueDate}
                disabled={creating}
                excise={excise}
              />
              <label>
                <span>หมายเหตุบนเอกสาร</span>
                <Textarea rows={3} value={notes} disabled={creating} onChange={(event) => setNotes(event.target.value)} />
              </label>
            </div>
          </div>
        </DetailCard>

        <DetailCard
          icon={Wallet}
          eyebrow="PAYMENT"
          title="การชำระ"
          meta={plannedInstallments.length
            ? (planDraft && !planCheck?.cleared
              ? `${plannedInstallments.length} งวดตามแผนที่ปรับ (ต่างจาก ${naText(quote.quoteNumber)}) · รวม ${fmtMoney(totals.totalAmount)}`
              : `${plannedInstallments.length} งวดตามแผนของ ${naText(quote.quoteNumber)} · รวม ${fmtMoney(totals.totalAmount)}`)
            : "ใบเสนอราคาต้นทางไม่ได้ระบุแผนการชำระ"}
          actions={plannedInstallments.length && totals.totalAmount > 0 ? (
            <>
              {planDraft && !planCheck?.cleared ? <StatusBadge size="sm" tone="warning" label={ORDER_PLAN_BADGE} /> : null}
              {planDraft ? (
                <Button size="sm" variant="ghost" disabled={creating}
                  onClick={() => { setPlanDraft(null); setPlanReason(""); }}>
                  ใช้แผนตามใบเสนอราคา
                </Button>
              ) : (
                <Button size="sm" variant="ghost" disabled={creating}
                  onClick={() => setPlanDraft(JSON.parse(JSON.stringify(quote?.paymentPlan || { type: "full" })))}>
                  ปรับแผนงวด
                </Button>
              )}
            </>
          ) : null}
        >
          {plannedInstallments.length ? (
            <>
              {/* ⭐ ตัวแก้แผน (0441) — เปิดเมื่อกด "ปรับแผนงวด" · ใบเสนอราคาที่ลูกค้าถือไม่เปลี่ยน · ใบสั่งขายพิมพ์แผนนี้ (มติข้อ 3) */}
              {planDraft ? (
                <div className={styles.prepaidBox}>
                  <QuotationInstallments
                    value={planDraft}
                    onChange={setPlanDraft}
                    totalAmount={totals.totalAmount}
                    disabled={creating}
                  />
                  {planCheck?.cleared ? (
                    <p className="form-note">แผนนี้เท่ากับใบเสนอราคา — ใบสั่งขายจะเดินตามแผนของ {naText(quote.quoteNumber)} (ไม่ต้องใส่เหตุผล)</p>
                  ) : (
                    <label>
                      <span>เหตุผลที่ปรับแผนงวด *</span>
                      <Textarea rows={2} value={planReason} maxLength={ORDER_PLAN_REASON_MAX} disabled={creating}
                        placeholder={`เช่น ลูกค้าขอเปลี่ยนมัดจำเป็น 30% — อย่างน้อย ${ORDER_PLAN_REASON_MIN} ตัวอักษร`}
                        onChange={(event) => setPlanReason(event.target.value)} />
                    </label>
                  )}
                  {planCheck?.error ? <StatusNotice tone="warning">{planCheck.error}</StatusNotice> : null}
                  <p className="form-note">
                    {`ใบเสนอราคา ${naText(quote.quoteNumber)} ที่ลูกค้าถือไม่เปลี่ยน · ใบสั่งขายพิมพ์แผนนี้ · `
                      + "แก้ต่อได้จนกว่าจะยื่นอนุมัติ (การ์ด “การชำระ” บนใบ)"}
                  </p>
                </div>
              ) : null}
              {termsNotice}
              {/* ⭐ ตารางงวดของหน้าสร้าง — ช่องวันสองช่องแยก (`InstallmentDateCell` ตัวเดียวกับแผงงวดของใบ · มติ 02/11)
                  ⚠️ เรียง **วันวางบิล → กำหนดชำระ** เสมอ (เจ้าของ 28/09) · ไม่รู้กติกา = คอลัมน์กำหนดชำระอย่างเดียวแบบเดิม
                  ⭐ ที่แคบกว่าพื้นตาราง (คอลัมน์เอกสาร ≤ 760px) แถวกลายเป็นการ์ดต่องวด (ม็อก billing-cycle จอ B §จอแคบ · review S4 26/09)
                     DOM ชุดเดียว วัดด้วย @container · ป้าย "งวด" / "% ของยอดรวม" / หัวช่องในการ์ด (`cardOnly` · `cardLabel`) โผล่เฉพาะตอนเป็นการ์ด */}
              <div className={styles.planContainer}>
                <TableScroll family="editable" surface="auto" cells="stacked" minWidth={billingOn ? 800 : 620}>
                  <table className={styles.planTable}>
                    <thead>
                      <tr>
                        <th className={styles.colSeq}>งวด</th>
                        <th>รายละเอียด</th>
                        <th className={`num ${styles.colPercent}`}>%</th>
                        <th className={`num ${styles.colAmount}`}>ยอด</th>
                        {billingOn ? <th className={styles.colDue}>{billHead}</th> : null}
                        <th className={styles.colDue}>กำหนดชำระ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plannedRows.map((row) => (
                          <tr key={row.id}>
                            <td className={styles.cellSeq}><span className={styles.cardOnly}>งวด </span>{row.seq}</td>
                            <td className={styles.cellLabel}>{row.label}</td>
                            {/* หัวคอลัมน์เป็น "%" อยู่แล้ว ⇒ เซลล์เป็นตัวเลขเปล่า 2 ตำแหน่ง ·
                                ⚠️ จัดรูปแบบเฉพาะใน JSX — `plannedInstallments` ตัวเดียวกันถูกส่งขึ้น API */}
                            <td className={`num ${styles.cellPercent}`}>
                              {fmtNumber(row.percent, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              <span className={styles.cardOnly}>% ของยอดรวม</span>
                            </td>
                            <td className={`num ${styles.cellAmount}`}>{fmtMoney(row.amount)}</td>
                            {billingOn ? (
                              <td className={styles.cellBill}>
                                {/* เซลล์มีชื่อสำหรับเสียงอ่านของตัวเองครบแล้ว — ป้ายนี้มีไว้ให้ตาเห็นตอนหัวตารางหายไป */}
                                <span className={styles.cardLabel} aria-hidden="true">{billHead}</span>
                                <InstallmentDateCell mode={dateMode} row={row} field="bill" />
                              </td>
                            ) : null}
                            <td className={styles.cellPick}>
                              <span className={styles.cardLabel} aria-hidden="true">กำหนดชำระ</span>
                              <InstallmentDateCell mode={dateMode} row={row} field="due" />
                            </td>
                          </tr>
                      ))}
                    </tbody>
                  </table>
                </TableScroll>
              </div>
              {/* ด่านเขียนรุ่นสี่/วันที่ผิด — บอกใต้ตาราง (ปุ่มสร้างดับพร้อมเหตุเดียวกัน) */}
              {dateCheck.error ? <StatusNotice tone="warning" role="alert">{dateCheck.error}</StatusNotice> : null}
              {/* บรรทัดอธิบายตามคำตอบของลูกค้า — ตัวเดียวทุกแบบ (`createFormPlanNote` · ชำระวันวางบิลไม่ใช่ "+0 วัน")
                  โหลดไม่ขึ้น = ไม่มีบรรทัดนี้ (แถบเหนือตารางบอกเหตุแล้ว) · ไม่รู้กติกา = ห้ามพูด "ลูกค้ายังไม่ระบุ…" (`termsKind`) */}
              {planNote ? <p className={`form-note ${styles.planNote}`}>{planNote}</p> : null}

              {/* เงินที่ลูกค้าจ่ายมาก่อนออกใบ — ธง/โหมดพิเศษใช้สวิตช์ ไม่ใช่ช่องติ๊กลอย */}
              <div className={styles.prepaidBox}>
                <label className={styles.prepaidSwitch}>
                  <input
                    type="checkbox" role="switch" checked={firstPaid} disabled={creating}
                    onChange={(event) => {
                      setFirstPaid(event.target.checked);
                      if (event.target.checked && !firstPaidOn) setFirstPaidOn(confirmation.docDate || businessDate());
                    }}
                  />
                  ลูกค้าจ่ายงวดที่ 1 มาแล้ว
                </label>
                {firstPaid && (
                  <div className="form-grid cols-2">
                    <label>
                      <span>วันที่ลูกค้าจ่าย</span>
                      <DateInput value={firstPaidOn} disabled={creating} onChange={setFirstPaidOn} />
                    </label>
                    <div className="form-group">
                      <span className="toolbar-label">หลักฐานการชำระ</span>
                      <PendingFiles
                        files={firstFiles} onChange={setFirstFiles} disabled={creating}
                        max={MAX_CONFIRM_ATTACHMENTS} onOversize={setError}
                      />
                    </div>
                  </div>
                )}
                <p className={`form-note ${styles.prepaidNote}`}>
                  <b>บันทึกไว้ก่อน ยังไม่ส่งให้บัญชี</b> — ยอดต่องวดยังเดินตามแผนของใบจนกว่าใบสั่งขายจะอนุมัติ
                  ระบบจะเปิดให้บัญชีรับรองการชำระเองตอนนั้น
                </p>
              </div>
            </>
          ) : (
            <p className="form-note">ไม่มีงวดให้ตั้ง — เก็บเงินครั้งเดียวเมื่อใบอนุมัติแล้ว</p>
          )}
        </DetailCard>
      </DetailPageLayout>
    </Workspace>
  );
}

export default function NewSalesOrderPage() {
  return (
    <Suspense fallback={<Workspace icon={<ClipboardList size={22} />} title="สร้างใบสั่งขาย"><SkeletonRows rows={6} /></Workspace>}>
      <NewSalesOrderInner />
    </Suspense>
  );
}
