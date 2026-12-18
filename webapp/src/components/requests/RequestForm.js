"use client";
// ── ฟอร์มเปิดคำร้องข้ามฝ่าย ─────────────────────────────────────────────
//
// ⭐ **ลำดับคำถามคือของจริงที่ผู้ใช้สั่งไว้ (แผนฉบับที่ 3, 2026-08-04)** ห้ามสลับ:
//     1 ฝ่าย → 2 หัวข้อ → 3 ของที่หัวข้อนั้นต้องอ้าง → 4 ชื่อเรื่อง + รายละเอียด
//     5 วันที่ต้องการคำตอบ + ด่วน
// เหตุผลที่ลำดับนี้ไม่ใช่เรื่องความสวยงาม: คนเปิดคำร้องคิดจาก **"จะถามใคร"** ก่อน
// "ถามเรื่องอะไร" เสมอ · ของเดิมกลับหัว (เลือกหัวข้อก่อน แล้วระบบเดาฝ่ายจากชนิดวัสดุ)
// ทำให้ฝ่ายผู้ตอบเป็นผลข้างเคียงที่ผู้ใช้มองไม่เห็นว่าตัวเองเลือกอะไรไป
//
// ⚠️ ฝ่ายเป็น **ปุ่มเรียงกัน ไม่ใช่ดรอปดาวน์** — มีสามตัวและเป็นคำถามแรก · ดรอปดาวน์
// ซ่อนจำนวนตัวเลือกไว้จนกว่าจะกด ทำให้คำถามแรกดูเหมือนช่องกรอกเปล่า ๆ · ฝ่ายที่ยัง
// เปิดไม่ได้ (`PLANNED_REQUEST_DEPTS`) แสดงแบบจางและกดไม่ได้ ไม่ใช่ซ่อน
//
// ⚠️ ไม่มีช่อง "หมายเหตุ" แล้ว (มติเดียวกัน) — รายละเอียดช่องเดียวจบ
//
// ⚠️ ฟอร์มเดียวใช้ทั้งหน้าคำร้องและโมดัลในใบขอราคาผลิต (กฎ AGENTS.md) — ต่างกันที่ธง
// ไม่ใช่คนละไฟล์: `lockKind` (บริบทกำหนดหัวข้อเอง) · `deferMentions` (หน้าที่บันทึก
// เป็นร่างก่อน แล้วไปกด @ ที่หน้ารายละเอียด) · `showBlocker` (ใครวางข้อความ
// "ยังกรอกไม่ครบ" — เนื้อฟอร์ม หรือแถบปุ่มของผู้เรียก)
// ⭐ **ช่องแนบไฟล์อยู่ทุกโหมด** (มติผู้ใช้ 2026-08-08: "อยากให้แนบไฟล์ได้ตั้งแต่หน้า
// สร้างคำร้องเลย") — ไฟล์เก็บใน `value.files` แล้วผู้เรียกอัปหลังได้ id ของคำร้อง
import { useRef, useState } from "react";
import ContinueRequestField from "@/components/requests/ContinueRequestField";
import { briefSourceRequired } from "@/lib/requests/scentContinue";
import { requestTeamFor } from "@/lib/requests/requestTeam";
import { Plus, X, AtSign } from "lucide-react";
import Tabs from "@/components/ui/Tabs";
import SectionRail from "@/components/ui/SectionRail";
import PendingFiles from "@/components/ui/PendingFiles";
import OptionTiles from "@/components/ui/OptionTiles";
import BillingInstallmentPicker from "@/components/requests/BillingInstallmentPicker";
import Button from "@/components/ui/Button";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { productOptionDisplay, productSelectOptions } from "@/components/master/productOption";
import Input from "@/components/ui/Input";
import DealPicker from "@/components/pm/DealPicker";
import FormZone from "@/components/ui/FormZone";
import StatusNotice from "@/components/ui/StatusNotice";
import { keepPhrases } from "@/components/ThaiText";
import { productIdentity } from "@/lib/master/productIdentity";
import {
  RequestBillAmountFields, RequestDueUrgentFields, RequestLineFields, RequestTitleBodyFields,
} from "./RequestEditableFields";
import TeamPickerField from "@/components/ui/TeamPickerField";
import { canCreateServiceSite, userTeams } from "@/lib/permissions";
import SurveySiteFields from "@/components/requests/SurveySiteFields";
import RequiredFilesBlock from "@/components/requests/RequiredFilesBlock";
import PdrForm from "@/components/requests/PdrForm";
import { confirmAction } from "@/components/ui/ConfirmDialog";
import { pdrRailSections } from "@/lib/requests/pdrFields";
import { emptyPdr, pdrContext, pdrFormContext } from "@/lib/requests/pdrFields";
import { pdrUrgency } from "@/lib/requests/pdrUrgency";
import { businessDayKey } from "@/lib/datePeriods";
import {
  PLANNED_REQUEST_DEPTS, requestOptionalRefs, defaultRequestDept,
  REQUEST_DEPTS, REQUEST_DEPT_LABELS,
  kindsForDept, requestUsesItems,
  requestUsesPdr, requestVariants, requestVariantKey,
  requestPdrScentSource, requestUsesScentBriefs,
  requestKindFamily, requestKindLabel, requestKindMeta, requestNeedsRef, requestStepLabel,
  requestFormCopy, requestRequiredFiles, requestResultDateOnly, requestVariantAskedLabel,
  requestVariantChosen, requestVariantFieldLabel, requestVariantLabel, requestVariantNotice,
  requestVariantRequired, requestCloseNeedsSoConfirm, requestLineShape,
} from "@/lib/master/requestTypes";
import { requestVariantChoices, requestVariantConfirm } from "@/lib/requests/variantSwitch";
import { requestFormBlocker } from "@/lib/master/requestCreate";
import { requestDueRequired, requestFormTabs } from "@/lib/requests/formTabs";
import { createMissingJump } from "@/lib/requests/missingJump";
import {
  scentCountForOrder, scentDesignOrderOptions, scentDesignOrderSkipHint, scentDesignOrderSkips,
} from "@/lib/requests/scentDesignOrders";
import {
  billingDealIdOf, billingQuotationOptions, billingQuotationSkipHint, billingQuotationSkips,
} from "@/lib/requests/billingQuotations";
import { fmtNumber } from "@/lib/format";
/* ใบยืนยันหน้างาน (ประเมินจากแบบ งวด S5 D-5) — ป้าย/ประโยคของโหมดล็อกมาจากไฟล์ล้วนไฟล์เดียว (F1) ฟอร์มไม่พิมพ์เอง */
import {
  SURVEY_CONFIRM_CHILD_LABEL, SURVEY_CONFIRM_FORM_HINT, SURVEY_CONFIRM_FROM_ORIGINAL, SURVEY_CONFIRM_OF_LABEL,
  SURVEY_CONFIRM_ORIGINAL_MISSING, SURVEY_CONFIRM_WRAP_KEEP, surveyConfirmDealHint,
} from "@/lib/service/surveyConfirmLink";
import { isScentUsable } from "@/lib/master/scents";
import { isFormulaUsable } from "@/lib/master/formulas";
import { formulaLabel, formulaSearchText, scentLabel, scentSearchText } from "@/lib/master/registryLabel";
import { MAX_MENTIONS } from "@/lib/master/mentions";
import styles from "./requestForm.module.css";
import { DocCustomerField } from "./DocCustomerCard";
import { requestNeedsDocCustomer } from "@/lib/requests/docCustomer";


// ช่องที่ **ระบบเติมให้** — เส้นประ อ่านอย่างเดียว ไม่ใช่ดรอปดาวน์ที่จางลง
// (แผนฉบับที่ 3) · ปล่อยให้เลือกซ้ำได้เมื่อไร จะมีวันที่ SO ชี้ดีลหนึ่งแต่คนกรอก
// เลือกอีกดีลหนึ่ง แล้วไม่มีอะไรบอกว่าอันไหนถูก
// `hint` = ประโยคใต้ช่อง **อยู่ใน .form-group เดียวกัน** ⇒ ห้อยใต้กล่องของมันด้วย gap ของกลุ่ม · วางเป็นพี่น้องหลัง
// คอมโพเนนต์ = ลอยห่างกล่อง ~20px ไปกลางทางระหว่างสองช่อง (UAT S4 รอบ 4 T11b)
// `bare` = ไม่ห่อ .form-group ของตัวเอง — ใช้เมื่อวางในกลุ่มที่มีอยู่แล้ว (ช่องดีลโหมดแก้) · ห่อซ้อนสองชั้น =
// margin-bottom ของ .form-group นับสองรอบ ⇒ ใต้ประโยคล็อกดีลห่าง 42px แทน 30px ของช่องอื่น (UAT S4 รอบ 4 fix2)
function DerivedField({ label, value, from, hint, bare = false }) {
  const body = (
    <>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.derived} data-empty={value ? undefined : "1"}>
        {value || from}
      </div>
      {hint && <small className={styles.hint}>{hint}</small>}
    </>
  );
  return bare ? body : <div className="form-group">{body}</div>;
}

// ตะกร้าไฟล์ของฟอร์มสร้างถือได้ทั้ง `File` และ `{ file, ref }` (อัปแล้ว) — ช่องแนบไฟล์โชว์ตัวไฟล์ ·
// รายการที่ช่องคืนมาต้องได้รูปเดิมกลับ (`ref` ห้ามหลุด ไม่งั้นกดซ้ำแล้วไฟล์ขึ้นซ้ำ)
const fileOfEntry = (entry) => entry?.file || entry;
const keepFileRefs = (entries = [], next = []) => next.map((file) => entries.find((e) => fileOfEntry(e) === file) || file);

// ที่หมายของปุ่ม "ยังขาด: {ไฟล์บังคับ}" — บล็อกอยู่ท้ายแท็บรายละเอียด (UAT S4 รอบ 4 ข้อ 9)
const REQUIRED_FILES_ANCHOR = "req-required-files";
// เลื่อนไปที่หมายกลางจอ · ผู้ใช้ที่ตั้งลดการเคลื่อนไหว = กระโดดทันที ไม่เลื่อนนุ่ม (แพตเทิร์นของ SystemMenuSheet)
const scrollToAnchor = (anchor) => {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(anchor)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
};

// ค่าเริ่มต้น: **ไม่เดาหัวข้อให้** — หัวข้อขึ้นกับฝ่ายซึ่งยังไม่ได้เลือก
//
// ⭐ **ฝ่ายเลือกให้เลยเมื่อเปิดใช้จริงอยู่ฝ่ายเดียว** (มติผู้ใช้ 2026-08-08)
// ⚠️ **ไม่ได้ซ่อนแถวฝ่าย** — ฝ่ายที่ยังไม่เปิดโชว์แบบจางเพื่อบอกว่า "มีอยู่ แต่ยังไม่เปิด"
// ⚠️ ตรรกะอยู่ที่ทะเบียน (`defaultRequestDept`) ไม่ใช่ที่ฟอร์ม — server กับเทสต์
// ต้องอ่านกฎเดียวกันได้ และไฟล์นี้มี JSX จึง import เข้าเทสต์ node ตรง ๆ ไม่ได้

export const emptyRequestForm = (over = {}) => ({
  // ทีมเจ้าของคำร้อง — ว่าง = ทีมหลักของคนเปิด (server เติมให้)
  // ช่องนี้โผล่เฉพาะตอนคนเปิดอยู่หลายทีม (มติ 2026-08-11)
  team: "",
  projectId: "",
  dealId: "",
  salesOrderId: "",   // บรีฟกลิ่น (บังคับ) หรืออ้างอิงของขอเอกสาร (ไม่บังคับ · ม-88)
  quotationId: "",    // อ้างอิงของขอเอกสาร (ไม่บังคับ · ม-88) · **ต้นทาง**ของขอเอกสารการเงิน (ม-ค)
  /* ที่อยู่ลูกค้าบน IFRA / MSDS (ม-167 · mig 0440) — id ของแถวในทะเบียนลูกค้า · ว่าง = ที่อยู่ออกเอกสารหลัก */
  customerAddressId: "",
  billPercent: null,  // ยอดที่ขอวางบิล (B-2) — เก็บคู่กันเสมอ ไม่ใช่เก็บอันที่พิมพ์
  billAmount: null,
  productIds: [],     // FG หลายรายการ (ไม่บังคับ · ม-89)
  productTypeId: "",  // หมวดสินค้าที่จะขึ้นตัวอย่าง
  dept: defaultRequestDept(over?.kind),
  kind: "",
  /* รูปแบบงานของหัวข้อที่มีสองแบบ (พัฒนาสูตร: standard | npd · มติ 2026-09-09)
     ⚠️ ว่าง = รูปแบบตั้งต้นของหัวข้อ — ห้ามตั้งค่าเดาไว้ที่นี่ เพราะฟอร์มนี้ใช้กับ
     ทุกหัวข้อ และหัวข้ออื่นไม่มีรูปแบบให้เลือกเลย */
  variant: "",
  title: "",
  body: "",
  urgent: false,
  urgentReason: "",
  requestedDueDate: "",
  // ประเมินพื้นที่ (mig 0314) — เวลาเป็นของหัวข้อนี้ ส่วนวันที่ใช้ช่องเดิมข้างบน
  requestedDueTime: "",
  /* วันที่อยากได้ **ผล** (mig 0368) — คนละวันกับวันที่อยากให้เข้าพื้นที่
     ⚠️ ช่องกางเฉพาะหัวข้อที่ทะเบียนประกาศ `resultDueLabel` ไว้ */
  requestedResultDate: "",
  siteId: "",
  zones: [],
  scentId: "",
  formulaId: "",
  productId: "",
  formulaCode: "",
  formulaName: "",
  items: [],
  // แบบฟอร์ม PDR + บรีฟรายกลิ่น — ใช้เฉพาะหัวข้อที่ประกาศ `hasPdr`
  pdr: emptyPdr(),
  briefs: [],
  // ม-164 PR-4 — คำร้องพัฒนากลิ่นใบเดิมที่ใบนี้ "ต่อจาก" (ไม่บังคับ)
  continuesRequestId: "",
  // แถวข้อ 2.2/2.3 ของ PDR (mig 0229) — ตารางลูก เดินสายแยกเหมือนบรีฟ
  pdrTargets: [],
  files: [],       // File[] — อัปหลังคำร้องถูกสร้าง (ยังไม่มี entityId ตอนกรอก)
  /* ไฟล์ของ **ช่องไฟล์บังคับของรูปแบบ** (ประเมินจากแบบ = แบบ/ผังพื้นที่ · S4 B-3) — โหมดสร้างเท่านั้น
     รายการเป็น `File` หรือ `{ file, ref }` (ขึ้น Drive แล้ว — กดซ้ำต้องไม่อัปซ้ำ · `uploadDraftFiles`)
     ⚠️ โหมดแก้ว่างเสมอ — ใบมี id แล้ว ช่องเดียวกันอัปทันทีผ่าน AttachmentsPanel แล้วนับจากรายการที่บันทึก */
  requiredFiles: [],
  mentions: [],    // [{ id, name }] ที่ผู้ใช้เลือกจากรายการ
  ...over,
});

/* คำใบ้ใต้ช่อง "วันที่ต้องการให้เข้าพื้นที่" ของหัวข้อที่มีสถานที่ (ไม่ export: ใช้เฉพาะในไฟล์นี้)
   ⭐ `noVisit` = ใบที่พื้นที่ที่ยังใช้อยู่ **ทุกพื้นที่** ประเมินจากแบบ (หน้าคำร้องตัดสินจากแถวพื้นที่ — ค่าเดียวกับที่ทำให้ขั้นงานขึ้น
      "ประเมินจากแบบ") ⇒ ประโยคเดิมสัญญาว่าเจ้าหน้าที่จะยืนยันวันเข้า ซึ่งไม่มีใครทำ — บอกตรง ๆ ว่าวันที่กรอกไว้ไม่ถูกใช้
      (มติเจ้าของ sales-q3 · S2b แก้หลังตรวจจอ — ใบที่หัวหน้าสลับเป็นจากแบบทีหลังยังเห็นช่องนี้ เพราะ `hideDue` ของ S4 ซ่อนเฉพาะ
      ใบที่ฝ่ายขายยื่นเป็นจากแบบเอง) · ช่องวัน ช่องช่วงเวลา และด่านบังคับเท่าเดิม
   ⚠️ ใบปน / ใบที่ยังต้องลงหน้างาน / ฟอร์มสร้าง = ประโยคเดิมทุกตัวอักษร
   ⚠️ เขียนเป็นฟังก์ชันล้วน ไม่อ้างชื่ออื่นในไฟล์ — เทสต์หยิบตัวฟังก์ชันไปรันตรง ๆ (ไฟล์นี้มี JSX เรนเดอร์ใต้ Node ไม่ได้) */
function siteDueHint(noVisit) {
  return noVisit
    ? "ใบนี้หัวหน้า TS ประเมินจากแบบ ไม่มีการนัดเข้าพื้นที่ — วันที่ที่กรอกไว้จะไม่ถูกใช้"
    : "เจ้าหน้าที่จะยืนยันวัน/เวลาจริงตอนกด \"แจ้งกำหนดส่ง\" — ใส่ช่วงที่อาคารเข้าได้จะช่วยให้ตรงรอบเดียว";
}

// รายการตั้งต้นตามรูปร่างบรรทัดของหัวข้อ
// (ไม่ export: ใช้เฉพาะในไฟล์นี้ · export ที่ไม่มีผู้เรียกคือโค้ดตายที่ lint ไม่จับ)
function itemsForKind() {
  // ⚠️ **เริ่มที่ศูนย์แถวเสมอ** (มติผู้ใช้ 2026-08-09: "กดเพิ่มรายการก่อน ยังไม่ได้มี
  // รายการแรก") — ของเดิมงอกแถวเปล่าให้ทันทีที่เลือกหัวข้อ ⇒ ใบที่คนยังไม่ได้แตะ
  // รายการเลยก็มีแถวว่างติดไปด้วย และเกจ "รายการอย่างน้อย 1 รายการ" ก็ติ๊กเขียว
  // ทั้งที่ยังไม่มีของจริงสักชิ้น
  // ⚠️ สลับหัวข้อยังต้องล้างแถวเดิมอยู่ — บรรทัดแต่ละรูปร่างเป็นคนละโครง ลากข้าม
  // หัวข้อแล้วจะได้แถวที่ไม่มีหมวด/กลิ่น (นี่คือเหตุผลเดิมของฟังก์ชันนี้)
  return [];
}

export default function RequestForm({
  value, onChange,
  // ทะเบียน/รายการที่ฟอร์มอ้างตามหัวข้อ (ดู `needs` ใน lib/master/requestTypes.js)
  deals = [], salesOrders = [], scents = [], formulas = [], productTypes = [],
  me = null,               // ผู้ใช้ที่กำลังเปิดใบ — ใช้พรีวิว "ผู้ร้องขอ" ก่อนบันทึก
  customers = [], quotations = [], products = [],
  // ล็อกหัวข้อไว้เมื่อบริบทเป็นตัวกำหนดเอง (เปิดจากบรรทัดในใบขอราคาผลิต)
  lockKind = false, disabled = false,
  mentionPeople = [],
  // ผู้เรียกบันทึกเป็น "ร่าง" ก่อน แล้วให้กล่าวถึง (@) ที่หน้ารายละเอียด —
  // @ ยิงแจ้งเตือนตอน "กดส่ง" ไม่ใช่ตอนบันทึกร่าง ⇒ โชว์ตอนร่างจะเป็นช่องที่กรอกแล้ว
  // ไม่เกิดอะไรขึ้นในจังหวะที่ผู้ใช้คาดว่าเกิด
  // ⚠️ **คุมเฉพาะ @ ไม่คุมช่องไฟล์แล้ว** — เดิมชื่อ `deferAttachments` ซ่อนทั้งคู่
  // ผู้ใช้เจอเองว่า "ต้องบันทึกก่อนถึงแนบได้" (มติ 2026-08-08) · ไฟล์เก็บในฟอร์มได้
  // ตั้งแต่แรกเพราะผู้เรียกอัปให้หลังมี id เสมอ (`uploadDraftFiles`)
  deferMentions = false,
  // ข้อความ "ยังกรอกไม่ครบ" อยู่ในเนื้อฟอร์มหรือไม่ — หน้าเต็มย้ายไปไว้ที่แถบปุ่ม
  // (ด่านตัวเดียวกัน `requestFormBlocker` คนละที่วาง ไม่ใช่คนละกฎ)
  showBlocker = true,
  // ⭐ ถามฝ่าย/หัวข้อให้จบก่อน แล้วค่อยกางฟอร์มของหัวข้อนั้น (มติผู้ใช้ 2026-08-06)
  // ช่องข้างล่างสลับหน้าตาไปทั้งชุดตามหัวข้อ — กางไว้ตั้งแต่ยังไม่เลือกจึงเป็นฟอร์มที่
  // เปลี่ยนรูปใต้มือคนอ่าน · โมดัลที่ล็อกหัวข้อมาแล้วไม่ต้องผ่านขั้นนี้ (ค่าตั้งต้น true)
  revealed = true,
  // ปุ่มที่อยู่ติดช่องหัวข้อ — { label, onClick } · ผู้เรียกตัดสินว่าเป็น "แสดงฟอร์ม"
  // หรือ "เปลี่ยนหัวข้อ" เพราะมันเป็นเรื่องของสองขั้นในหน้านั้น ไม่ใช่กฎของฟอร์ม
  topicAction = null,
  /* ⭐ **โหมด ไม่ใช่คนละฟอร์ม** (กฎ AGENTS.md · มติผู้ใช้ 2026-08-24: "หน้าแก้
     ไม่เหมือนหน้าสร้างหรอ … ทุกๆหัวข้อ") — หน้ารายละเอียดเคยประกอบการ์ดแก้ของตัวเอง
     จากช่องกลางไม่กี่ช่อง ⇒ ได้ฟอร์มที่ **ไม่มีแท็บ ไม่มีเกจ ลำดับช่องคนละแบบ**
     ทั้งที่คนกดเพิ่งกรอกฟอร์มสร้างมา · ตอนนี้ทั้งสองทางเรียกไฟล์นี้ตัวเดียวกัน
     ต่างกันแค่ props ตามที่กฎอนุญาต
     ⚠️ สิ่งที่โหมดแก้ต่างออกไป **มีเหตุผลด้านข้อมูลทุกข้อ** ไม่ใช่ความสะดวก:
       · ของที่ `needs` (ดีล · ใบสั่งขาย · ใบเสนอราคา) = ต้นทางที่ลูกค้า/ดีล/ฐานยอด
         ถูก derive มาแล้ว ⇒ เทาไว้ให้อ่าน **ไม่ซ่อน** (แพตเทิร์น `locked` เดียวกับ
         ฟอร์มส่งงานของ RD)
       · ไฟล์แนบมีการ์ดของตัวเองบนหน้ารายละเอียด (แนบได้จริง มี entityId แล้ว) ⇒
         ช่อง `PendingFiles` ของฝั่งสร้างไม่มีความหมายที่นี่
       · ทีมเจ้าของใบย้ายคิว ⇒ เป็นงานของปุ่ม "มอบหมาย" ไม่ใช่ฟอร์มแก้ */
  mode = "create",
  /* โหมดแก้: บล็อกไฟล์บังคับในฟอร์มกับการ์ด "ไฟล์แนบของคำร้อง" ของหน้าซิงก์กันผ่านผู้เรียก
     (`lib/requests/attachmentsSync` · ส่งผ่านลง `RequiredFilesBlock` ตรง ๆ) — ฝั่งสร้างไม่ส่ง = ไม่มีผล */
  onAttachmentsChange = undefined,
  attachmentsReloadKey = 0,
  /* ป้ายของสิ่งที่ล็อกไว้ในโหมดแก้ — `{ deal, project, customer, quotation, salesOrder }`
     ⚠️ รับเป็น **ป้ายสำเร็จรูป** ไม่ใช่ให้ฟอร์มไปหาจากลิสต์ — หน้ารายละเอียดรู้คำตอบ
     อยู่แล้ว (`refDeal`/`refQuotation`…) การบังคับให้โหลดทะเบียนทั้งชุดมาเพื่อแปล id
     เป็นชื่อ คือ N ครั้งของ query ที่ไม่ได้ใช้ทำอะไรอีกเลย */
  lockedRefs = {},
  // ฐานยอดวางบิลตอนที่ใบถูกล็อก QT ไว้แล้ว (โหมดแก้) — ฝั่งสร้างอ่านจากใบที่เพิ่งเลือก
  billBaseAmount = null,
  /* งวดที่มากับลิงก์ (ฝั่งสร้าง · ขอเอกสารจากหน้า QT / แผงงวด SO) — `{ quotationId, installmentId, installmentSeq }`
     ไทล์เลือกงวดเลือกให้ครั้งเดียวเมื่อเป็นใบเดียวกัน (BillingInstallmentPicker) */
  installmentPrefill = null,
  /* ⭐ **แบบฟอร์ม PDR มีด่านของตัวเอง และสลับมือคนละจังหวะกับหัวใบ** —
     `_canEdit` เป็นของผู้ขอถึงก่อน "รับเรื่อง" · `_canEditPdr` ย้ายไปฝ่ายปลายทาง
     ตอนรับเรื่อง ⇒ มีขั้นที่คนคนหนึ่งแก้ได้แค่ส่วนเดียว
     ⚠️ ต้อง **เทาส่วนที่แก้ไม่ได้ ไม่ใช่ซ่อน** — ซ่อนแล้วอีกฝั่งจะไม่รู้ว่าของที่ตัวเอง
     มองหาอยู่ไหน · และห้ามปล่อยให้พิมพ์ได้ทั้งที่บันทึกไม่ผ่าน (พิมพ์แล้วหายเงียบ)
     ค่าตั้งต้น = ตามทั้งฟอร์ม ⇒ ฝั่งสร้างไม่ต้องรู้จักพร็อพนี้ */
  pdrDisabled = null,
  /* ⭐ **บรรทัดมีขั้นของตัวเอง** (มติผู้ใช้ 2026-09-01) — หัวใบแก้ได้ถึงขั้นดำเนินการ
     แต่บรรทัดหยุดที่ "รับเรื่อง" เพราะทุกแถวถูกประทับ `ackAt` ตอนนั้น (ดู
     `REQUEST_LINE_EDITABLE_STATUSES`) ⇒ มีขั้นที่คนคนเดียวแก้ได้แค่หัวใบ
     ⚠️ เทาพร้อมเหตุผล ไม่ซ่อน — ซ่อนแล้วคนจะคิดว่าบรรทัดหายไปจากใบ
     ค่าตั้งต้น = ตามทั้งฟอร์ม ⇒ ฝั่งสร้างไม่ต้องรู้จักพร็อพนี้ */
  linesDisabled = null,
  linesNote = null,
  /* รายชื่อผู้ใช้ — ตอนนี้มีผู้ใช้รายเดียวคือช่องผู้เซ็นของแบบฟอร์ม PDR
     (ส่งต่อทั้งก้อน ฟอร์มนี้ไม่ตัดสินว่าใครคู่กับช่องไหน) */
  people = [],
  /* ⭐ **เหตุผลที่สลับรูปแบบงานไม่ได้** (พัฒนาสูตร standard ↔ NPD · มติ 2026-09-09)
     null = สลับได้ · มีข้อความ = เทาปุ่มไว้แล้ว **บอกเหตุ** ไม่ใช่ซ่อนทั้งชุด
     (กติกาบ้าน: ติดด่าน = โชว์แล้วบอกเหตุตอนกด · ไม่มีสิทธิ์เท่านั้นที่ซ่อน)
     ค่าตั้งต้น = ฝั่งสร้างสลับได้เสมอ ⇒ หน้าเปิดใบไม่ต้องรู้จักพร็อพนี้ */
  variantLock = null,
  /* ── วิธีประเมินที่ฝ่ายขายเลือกตอนยื่น (ประเมินจากแบบ งวด 4 · S4 §2.7) — ต่างกันตามโหมดด้วยเหตุผลด้านข้อมูล ──
     `variantsOff` รูปแบบที่ปิดอยู่ (สวิตช์ `SURVEY_DRAWING_METHOD` อ่านที่ server เท่านั้น ผู้เรียกได้คำตอบจาก GET
        แล้วแปลงด้วย `surveyVariantsOff`) · ค่าที่ใบถืออยู่ยังวาดแม้ถูกปิด (`requestVariantChoices`)
     `variantsPending` หน้าเปิดคำร้องยังไม่ได้คำตอบของสวิตช์ ⇒ ปุ่มของหัวข้อที่สวิตช์มีผลหยุดรอ (วาดแค่ตัวที่รู้แน่
        ยังไม่ถูกเลือก) · ⚠️ ระหว่างรอ ผู้เรียกส่ง `variantsOff` แบบปิดไว้ก่อน (`surveyVariantsOff()` ของคำตอบที่ยังไม่มา)
        ⇒ หัวข้อที่ไม่มีรูปแบบไหนอยู่ในชุดนั้น (พัฒนาสูตร) ไม่ต้องรออะไร กดได้ทันทีเหมือนเดิม
     `requestId` ใบที่บันทึกแล้ว (โหมดแก้) — ช่องไฟล์บังคับอัปทันที · ฟอร์มสร้างถือไฟล์ไว้ในหน่วยความจำ
     `variantAskedOnly` หลังส่งแล้ว `variant` คือ "สิ่งที่ฝ่ายขายขอ" ไม่ใช่ตัวเลือกและไม่ใช่วิธีปัจจุบัน
        (หัวหน้า TS สลับวิธีรายพื้นที่ได้) ⇒ วาดบรรทัดอ่านอย่างเดียวแทนปุ่ม (`requestVariantAskedOnly`) */
  variantsOff = [],
  variantsPending = false,
  requestId = null,
  /* ⭐ วันยื่นของใบ (โหมดแก้) — งานด่วนของใบ PDR นับจากวันยื่น ไม่ใช่วันนี้ (ตัวเดียวกับ server · `pdrUrgency.js`) */
  submittedAt = null,
  variantAskedOnly = false,
  /* ── โหมดแก้: ของที่หน้าคำร้องรู้จากแถวที่บันทึกแล้ว ฟอร์มไม่มีทางรู้เอง (UAT S4 รอบ 4) — ฝั่งสร้างไม่ส่ง = ค่าตั้งต้น ──
     `savedVariant`       วิธีที่ **บันทึกไว้บนใบ** — ไทล์ของวิธีที่สวิตช์ปิดยังวาดตราบที่ใบถืออยู่ แม้ฟอร์มสลับไปแล้ว
                          (ทางกลับก่อนกดบันทึก · ข้อ 8) · server ยังตีกลับการบันทึกวิธีที่ปิดอยู่เหมือนเดิม
     `variantSwitchNotes` `{ [รูปแบบ]: ประโยค }` ราคาเพิ่มของการสลับไปรูปแบบนั้นที่ทะเบียนไม่รู้ (ผลจากแบบของหัวหน้า · ข้อ 7)
     `freshDraft`         ร่างที่ยังไม่เคยส่ง (ลบแล้วเปิดใหม่ได้ · ยังไม่กินเลขที่) — ประโยคล็อกดีล/สถานที่พูดทางออกนั้น
                          เฉพาะตอนจริง (ข้อ 3) · ใบที่เคยส่งแล้ว (รวมร่างที่ถูกตีกลับ) ลบไม่ได้ ⇒ ประโยคสั้นที่จริง
     `awaitingAck`        ใบยังไม่ถูกรับเรื่อง (ร่าง · รอรับเรื่อง) — คำใบ้ "หัวหน้า TS จะแจ้งวันส่งผลจริงหลังรับเรื่อง"
                          จริงเฉพาะช่วงนี้ (ข้อ 10)
     `noVisit`            ใบประเมินที่พื้นที่ที่ยังใช้อยู่ทุกพื้นที่ประเมินจากแบบ (`surveyNeedsVisit === false` · ขั้นงาน "ประเมินจากแบบ")
                          — คำใบ้ใต้วันเข้าพื้นที่บอกว่าวันนั้นไม่ถูกใช้ (`siteDueHint` · มติ sales-q3 · S2b แก้หลังตรวจจอ)
                          ⚠️ มีผลเฉพาะใบที่ส่งแล้ว (`variantAskedOnly`) — ร่างสลับไทล์เป็นลงหน้างานได้ ⇒ ดู `noVisitHint` */
  savedVariant = null,
  variantSwitchNotes = null,
  freshDraft = true,
  awaitingAck = true,
  noVisit = false,
  /* ⭐ ค่าที่ server ประกอบให้แบบฟอร์ม PDR ของใบนี้ (`req.pdrContext`) — โหมดแก้เท่านั้น
     (ฝั่งสร้างยังไม่มีใบ จึงคำนวณพรีวิวจากทะเบียนที่โหลดมาเอง) */
  pdrContext: pdrContextOfRequest = null,
  /* ── ใบยืนยันหน้างาน (ประเมินจากแบบ งวด S5 D-5) — **โหมดของฟอร์มนี้ ไม่ใช่ฟอร์มที่สอง** (กฎ AGENTS.md) ──
     `{ mode: 'create' | 'edit', original, zones?, showMethod? }` · null = ฟอร์มปกติทุกช่อง
       create  หน้าเปิดคำร้อง `?confirms=` — `original` = ใบต้นทางจาก GET confirm-plan (ป้ายดีล/ลูกค้า/สถานที่) · `zones` = พื้นที่ที่ยก
       edit    หน้าคำร้องของใบยืนยัน — `original` = `{ docNo, missing }` · `showMethod` = ยังเป็นร่าง
     ⚠️ เหตุผลด้านข้อมูลของทุกข้อที่ต่าง: server สร้างดีล/สถานที่/ชุดพื้นที่/วิธีเองจากใบต้นทางและไม่สนค่าที่โพสต์มา (A-2)
        ⇒ ช่องพวกนั้นเป็นเส้นประอ่านอย่างเดียวพร้อมประโยคเดียวที่บอกว่าแก้ไม่ได้ (ไม่ใช่ตัวเลือกที่เลือกแล้วหายเงียบ)
     ⚠️ วิธีประเมินตรึงที่ 'standard' ในค่าของฟอร์ม (ผู้เรียกใส่ — ด่านความพร้อม · POST · PATCH อ่านค่านั้น) ⇒ บล็อกไทล์ของ S4
        **ไม่วาดทั้งสองกิ่ง** (R3) · ชื่อเรื่อง รายละเอียด วันที่ เวลา ด่วน ไฟล์ ทีม ยังแก้ได้ตามปกติ */
  confirmLock = null,
}) {
  const isEdit = mode === "edit";
  /* ดีลของใบยืนยันหน้างานเป็นช่องล็อกของงวด S5 — เว้นใบที่ใบต้นทางถูกลบ (ไม่มีใบให้อ้าง ⇒ ช่องดีลของ S4 ตามเดิม) */
  const dealLock = !!confirmLock && !confirmLock.original?.missing;
  const set = (patch) => onChange({ ...value, ...patch });
  /* ทีมของคนเปิดใบ — มาจาก `me` (/api/users/me) ไม่ใช่ context เพราะฟอร์มนี้ถูกใช้
     ทั้งในหน้าเปิดคำร้องและโมดัลของหน้าอื่น ซึ่งส่ง `me` มาให้อยู่แล้ว */
  const myTeams = userTeams(me);
  const items = value.items || [];
  const kind = value.kind || "";
  const meta = requestKindMeta(kind) || {};
  // ⭐ ข้อความทุกช่องมาจาก **ทะเบียนหัวข้อ** ไม่ใช่ `kind === "..."` ในฟอร์ม
  // (ของเดิมผูกกับหัวข้อเก่าที่เปิดใบใหม่ไม่ได้แล้ว หัวข้อที่ใช้จริงเลยไม่เคยได้ข้อความ
  //  ของตัวเอง) · ทะเบียนเติมค่ากลางให้ครบทุกคีย์แล้ว จึงอ่านตรง ๆ ได้ไม่ต้อง fallback
  // ⭐ อ่านของ **ทั้งใบ** (หัวข้อ ทับด้วยรูปแบบที่เลือก · ประเมินจากแบบ งวด 4) — placeholder เดินตามวิธีที่เลือก
  const copy = requestFormCopy(value);
  // ⚠️ ทั้ง `hasItems` และ `hasPdr` อ่านจาก **ทั้งใบ** — พัฒนาสูตรตอบต่างกันสองรูปแบบ
  const hasItems = requestUsesItems(value);
  /* ⭐ **รูปแบบงานของหัวข้อที่มีสองแบบ** (มติผู้ใช้ 2026-09-09) — ทะเบียนบอกว่ามีไหม
     ฟอร์มไม่รู้จักชื่อหัวข้อ — มี ratchet ห้ามเทียบชื่อหัวข้อในไฟล์นี้ */
  const variants = requestVariants(kind);
  const variantKey = requestVariantKey(value);
  /* ⭐ **หัวข้อที่บังคับเลือก** (ประเมินพื้นที่: ลงหน้างาน | ประเมินจากแบบ) — ฟอร์มใหม่ไม่มีปุ่มที่ถูกเลือกไว้ให้
     🔴 ถาม `requestVariantChosen` ไม่ใช่ `variantKey` — ตัวหลังตกไปรูปแบบตั้งต้นเมื่อว่าง ⇒ ฟอร์มใหม่จะขึ้น
        "ลงหน้างาน" ถูกเลือกไว้เงียบ ๆ และกดปุ่มนั้นครั้งแรกแล้วไม่เกิดอะไร (ทางออกก่อนเวลาของ pickVariant)
     ⭐ ปุ่มที่วาด = ทุกรูปแบบที่ประกาศ ยกเว้นที่สวิตช์ปิด (ค่าที่ฟอร์มถืออยู่ **และค่าที่บันทึกไว้บนใบ** ยังวาดเสมอ —
        สลับออกจากวิธีที่ปิดแล้วต้องยังกดกลับได้ก่อนบันทึก · UAT S4 รอบ 4 ข้อ 8) */
  const variantChoices = requestVariantChoices(kind, {
    off: variantsOff, current: requestVariantChosen(value), saved: savedVariant,
  });
  // ยังไม่รู้ค่าสวิตช์ และหัวข้อนี้มีรูปแบบที่อาจถูกปิด ⇒ ปุ่มหยุดรอ (พัฒนาสูตรไม่เข้าข่าย)
  const variantsWaiting = variantsPending && Object.keys(variants || {}).some((key) => variantsOff.includes(key));
  /* ประโยค "เปลี่ยนวิธีได้ที่หัวหน้า TS" จริงเฉพาะตอนสวิตช์เปิดให้มีมากกว่าหนึ่งทาง — นับ **ไม่รวม** ค่าที่ใบถืออยู่
     (ใบจากแบบที่ยื่นไว้ก่อนสวิตช์ถูกปิด: ปุ่มของมันยังวาด แต่ไม่มีใครสลับได้แล้ว ⇒ ประโยคจะโกหก) */
  const variantSwitchOpen = requestVariantChoices(kind, { off: variantsOff }).length >= 2;
  const variantNotice = requestVariantNotice(value);
  // ช่องไฟล์บังคับของรูปแบบที่เลือก (`{ docType, label, hint, accept, rejectText }`) · ฟอร์มวันเดียว
  const requiredSpec = requestRequiredFiles(value);
  const resultDateOnly = requestResultDateOnly(value);
  /* ใบที่ส่งแล้วซึ่งทุกพื้นที่ติดป้าย "จากแบบ" (ป้ายวิธีปัจจุบันจากหน้าคำร้อง · ติดเฉพาะพื้นที่จากแบบ) = ไม่มีใครเข้าพื้นที่ */
  const deskZonesOnly = variantAskedOnly && Array.isArray(value.zones) && value.zones.length > 0
    && value.zones.every((zone) => !!zone?.methodTag);
  /* ⭐ คำใบ้ "วันที่ที่กรอกไว้จะไม่ถูกใช้" (มติ sales-q3) — เฉพาะใบที่ส่งแล้ว (`variantAskedOnly` · ด่านเดียวกับ `deskZonesOnly`):
     ไทล์วิธีอ่านอย่างเดียว วิธีของพื้นที่เปลี่ยนได้ทางหัวหน้าเท่านั้น ⇒ `noVisit` ของหน้าคำร้องยังจริงตอนกดบันทึก
     🐞 ร่างก็มีแถวพื้นที่จากแบบ (เปิดใบเป็นจากแบบ · ร่างที่ถูกตีกลับหลังหัวหน้าประเมินจากแบบ) แต่ไทล์ยังกดได้ — กด "ลงหน้างาน"
        ⇒ ช่องวันโผล่และบังคับ แล้วตอนบันทึกทุกพื้นที่กลายเป็นลงหน้างาน = วันนั้นถูกใช้จริง ⇒ ร่างได้ประโยคเดิมเสมอ
        (S2b แก้หลังตรวจจอ sales-q3 · ตรวจรอบสอง — ร่างที่ถูกตีกลับยังมี "…ทุกพื้นที่ต้องวัดที่หน้างานใหม่" บนจอเดียวกัน) */
  const noVisitHint = isEdit && noVisit && variantAskedOnly;
  /* ⚠️ **สลับรูปแบบต้องไม่ทิ้งของที่พิมพ์ไปแล้วเงียบ ๆ** — ถามด้วยโมดัลของบ้านก่อน
     แล้วบอกให้ตรงว่าอะไรจะหาย (แพตเทิร์นเดียวกับ `switchMode` ของ PdrForm)
     ⭐ **ล้างเฉพาะฝั่งที่รูปแบบใหม่ไม่มีที่ให้อยู่** (ตารางรายการ) — ของ PDR ไม่ถูกลบ
     เลยแม้แต่ตอนสลับกลับ: มันอยู่คนละคอลัมน์ และกลับมาโหมด NPD แล้วได้คืนครบ
     (ไม่มีถังขยะในระบบนี้ ⇒ ไม่ลบดีกว่าลบแล้วกู้ไม่ได้) */
  const pickVariant = async (next) => {
    const current = requestVariantRequired(kind) ? requestVariantChosen(value) : variantKey;
    if (!next || next === current) return;
    const dropsItems = !requestUsesItems({ kind, variant: next }) && items.length > 0;
    if (dropsItems) {
      const ok = await confirmAction({
        title: `สลับเป็นรูปแบบ ${variants?.[next]?.label || next}`,
        // ⚠️ บอกตรง ๆ ว่าหายจริงตอนบันทึก พร้อมไฟล์แนบรายแถว — ไม่มีถังขยะให้กู้ (ผลรีวิวรอบสอง)
        description: `รูปแบบนี้ไม่มีตารางรายการ — รายการที่กรอกไว้ ${items.length} แถวจะถูกลบเมื่อกดบันทึก (รวมไฟล์แนบของแต่ละรายการ) และกู้คืนไม่ได้`,
        confirmLabel: "สลับรูปแบบ",
        tone: "danger",
      });
      if (!ok) return;
    }
    /* ⭐ **สลับระหว่างสองวิธีที่เลือกแล้ว** (ประเมินจากแบบ งวด 4 · ทะเบียนเป็นคนบอก ไม่เทียบชื่อหัวข้อ) —
       ถามด้วย `switchConfirm` ของปลายทาง เมื่อเป็นร่างที่บันทึกแล้ว หรือฟอร์มถือของที่ปลายทางไม่ใช้
       (วันเข้าพื้นที่ที่กรอกไว้ · ไฟล์แบบในตะกร้า) · โทนกลาง ไม่มีอะไรถูกลบ
       🔴 **กดครั้งแรกก็ถามเมื่อมีวันเข้าพื้นที่ที่พิมพ์ไว้** (ผลรีวิวรอบแก้ S4 · O7(ก) "ยืนยันก่อน แล้วค่อยล้างวัน/เวลา")
          — ฟอร์มที่ยังไม่เลือกวิธีวาดแท็บกำหนดส่งเป็นรูปลงหน้างาน ⇒ คนกรอกวันเข้าก่อนแล้วค่อยกด "ประเมินจากแบบ"
          เดิมไม่ถามแล้วล้างทิ้งเงียบ ๆ · กดครั้งแรกที่ไม่มีอะไรหาย ยังไม่ถามเหมือนเดิม
       ⭐ ถ้อยคำมาจาก `requestVariantConfirm` (UAT S4 รอบ 4) — ครั้งแรกพูด "เลือก" ไม่ใช่ "สลับ" (ข้อ 6) · ราคาที่ทะเบียนไม่รู้
          (ผลจากแบบของหัวหน้าบนร่างที่ถูกตีกลับ · O8) ขึ้นบรรทัดของตัวเองจาก `variantSwitchNotes` ของหน้าคำร้อง (ข้อ 7) */
    const from = requestVariantChosen(value);
    const source = from ? variants?.[from] || {} : {};
    const target = variants?.[next] || {};
    const pendingRequired = isEdit ? [] : value.requiredFiles || [];
    const movesFiles = !!source.requiredFiles && !target.requiredFiles && pendingRequired.length > 0;
    const dropsVisit = !!target.resultDateOnly && !!(value.requestedDueDate || value.requestedDueTime);
    if (target.switchConfirm && (dropsVisit || (from && (isEdit || movesFiles)))) {
      const ok = await confirmAction(requestVariantConfirm(kind, { from, to: next, note: variantSwitchNotes?.[next] }));
      if (!ok) return;
    }
    /* ⚠️ **ไม่หว่านบล็อกบรีฟแล้ว** (มติผู้ใช้ 2026-09-11) — รอบแรกของงานนี้ NPD มีบรีฟ
       ที่เพิ่ม/ลบเอง จึงต้องหว่านก้อนแรกให้ · ตอนนี้ NPD เลือกกลิ่นจากทะเบียนรายแถว
       สินค้า (`pdrScents: 'registry'`) และ server ตีกลับบรีฟที่หลุดมากับรูปทรงนี้ */
    set({
      variant: next,
      ...(dropsItems ? { items: [] } : {}),
      /* วิธีที่มีแต่วันรับผล = ไม่มีการนัดเข้าพื้นที่ ⇒ ล้างวันเข้า/ช่วงเวลา · ออกจากวิธีนั้น ⇒ ล้างวันเข้าเช่นกัน
         (โหมดแก้: ค่าที่บันทึกไว้คือ **กระจกของวันรับผล** ห้ามโผล่เป็น "วันที่ต้องการให้เข้าพื้นที่") */
      ...(target.resultDateOnly ? { requestedDueDate: "", requestedDueTime: "" } : {}),
      ...(source.resultDateOnly && !target.resultDateOnly ? { requestedDueDate: "" } : {}),
      /* ไฟล์แบบในตะกร้าไม่หาย — ย้ายไปท้ายช่อง "แนบไฟล์" (ขึ้นเป็นไฟล์แนบทั่วไป) ตรงกับคำยืนยัน
         "ไฟล์แบบที่แนบไว้ยังอยู่" · โหมดแก้ไฟล์อยู่บนใบแล้ว ไม่มีอะไรต้องย้าย */
      ...(movesFiles ? { files: [...(value.files || []), ...pendingRequired], requiredFiles: [] } : {}),
    });
  };
  const dept = value.dept || "";

  // ช่องที่ต้องกรอกมาจากทะเบียนหัวข้อที่เดียว — ห้ามเขียน `kind === "..."` ในฟอร์ม
  // (ธงเพี้ยนจาก server ไม่ได้ เพราะอ่านตัวเดียวกัน)
  /* 🐞 **เคยถาม `'project'` ทั้งที่หัวข้อประกาศ `'deal'`** — #1385 ถอด `'project'`
     ออกจาก `needs` ของ ขอเอกสาร/พัฒนาสูตร/สอบถามข้อมูล (ดีลลอยเปิดคำร้องได้แล้ว)
     แต่ฟอร์มยังเปิดบล็อกดีลด้วยธงเก่า ⇒ **สามหัวข้อนั้นไม่มีช่องดีลบนจอเลย** ทั้งที่
     เกจขึ้น "ยังขาด: ดีล" และปุ่มบันทึกจางพร้อมข้อความ "ต้องเลือกดีลที่เกี่ยวข้อง"
     = สั่งให้ทำสิ่งที่หน้าจอไม่มีให้ทำ · เปิดใบสามหัวข้อนี้ไม่ได้เลยสักใบ
     ⚠️ ธงของช่องต้องเป็น **ตัวเดียวกับที่ด่านใช้** — `requestShapeError` ถาม
     `needs.includes('deal')` ⇒ ฟอร์มต้องถามคำเดียวกัน (เทสต์คุมไว้ที่
     `requestFields.test.mjs`) */
  const needsDeal = requestNeedsRef(kind, "deal");
  const needsSalesOrder = requestNeedsRef(kind, "salesOrder");
  // ⭐ หัวข้อที่ยึด **ใบเสนอราคา** เป็นต้นทาง (ม-ค) — ไม่มีช่องดีลให้เลือก
  const needsQuotation = requestNeedsRef(kind, "quotation");
  // อ้างอิงเพิ่มไม่บังคับ (ม-88) — QT/SO/FG ของหัวข้อขอเอกสาร
  const optionalRefs = requestOptionalRefs(kind);
  const needsScent = requestNeedsRef(kind, "scent");
  // ประเมินพื้นที่ — ไซต์ + พื้นที่ที่ต้องวัด (ธงจากทะเบียนหัวข้อ ไม่ใช่ชื่อหัวข้อ)
  const needsSite = requestNeedsRef(kind, "site");
  const needsFormula = requestNeedsRef(kind, "formula");
  // ⚠️ **หลับอยู่ตั้งแต่ 0204** — คอลัมน์ `dept_requests.productTypeId` ถูก DROP ทิ้ง
  // `productType` จึงถูกถอดออกจาก REQUEST_NEEDS ⇒ ตัวนี้เป็น false เสมอ และช่อง
  // ข้างล่างไม่เรนเดอร์ · **ตั้งใจไม่ลบโค้ดทิ้ง**: หมวดสินค้ากลับมาแน่ตอนหัวข้อ
  // "พัฒนาผลิตภัณฑ์" มาแทน Mock-up แต่กลับมาเป็น **รายแถว**
  // (`dept_request_items.categoryCode`) ผ่าน ProductCategorySelect ตัวกลาง
  const needsProductType = requestNeedsRef(kind, "productType");

  const selectedProductType = productTypes.find((t) => String(t.id) === String(value.productTypeId));
  // ⚠️ กลิ่นที่เลือกได้ต้องเป็นของลูกค้าเจ้าของดีลเท่านั้น (มติ 9) — ลูกค้ามาจากดีล
  // ที่เลือกไว้ ไม่ใช่จากที่ผู้ใช้พิมพ์ (คำร้องไม่มีช่องลูกค้าให้เลือกเอง)
  const selectedDeal = deals.find((d) => d.id === value.dealId) || null;

  // ── ของที่ "เติมจาก SO" — ลูกค้า · ดีล · ขั้นในไทม์ไลน์ ────────────────────
  // ⚠️ ค่าที่โชว์ตรงนี้เป็น **ตัวอย่างของสิ่งที่ server จะเขียนจริง** ไม่ใช่ของที่ถูก
  // ส่งไปกับ payload (`requestPayload` ไม่ส่ง projectId/customerId เลย) — โชว์เพื่อให้
  // เห็นก่อนกดว่าใบนี้จะไปเกาะดีลไหน ไม่ใช่ให้แก้
  const selectedSo = salesOrders.find((so) => so.id === value.salesOrderId) || null;
  const soDeal = selectedSo ? deals.find((d) => d.id === selectedSo.dealId) || null : null;
  const stepLabel = requestStepLabel(kind);
  const hasPdr = requestUsesPdr(value);
  // ⭐ จำนวนกลิ่นมาจากใบสั่งขาย ไม่ใช่ช่องที่คนกรอก — ใบที่ผ่านด่านย่อมมีจำนวนเสมอ
  // (ดู lib/requests/scentDesignOrders.js) · ผู้เรียกส่งบรรทัดของ SO มาให้
  const scentCount = selectedSo ? scentCountForOrder(selectedSo.lines || []) : null;
  // ⭐ ลิสต์ต้องตรงกับป้าย "ใบสั่งขายออกแบบกลิ่น" — กรองด้วยด่านตัวเดียวกับ server
  // (`scentDesignOrderError`) · ค่าที่เลือกไว้แล้วคงอยู่เสมอผ่าน `keepId`
  // ⚠️ ไม่ใช้ `useMemo` — ไฟล์นี้เป็น component ไร้ hook ทั้งไฟล์โดยตั้งใจ (controlled
  // ล้วน) และงานตรงนี้คือกรองอาเรย์ที่โหลดมาแล้วไม่กี่สิบแถว ไม่คุ้มกับ hook ตัวแรก
  const soOptions = scentDesignOrderOptions(salesOrders, { keepId: value.salesOrderId || null });
  // ตอบคำถาม "ทำไมใบของฉันไม่อยู่ในลิสต์" — สามเหตุผลนี้ทางแก้คนละทางกันหมด
  const soSkips = scentDesignOrderSkips(salesOrders);

  // ⭐ ค่าที่ระบบเติมให้ในแบบฟอร์ม PDR — **ตัวเดียวกับที่ server ใช้** (`pdrContext`)
  //
  // 🐞 ก่อนหน้านี้หน้านี้ส่งแค่ `customer`/`deal` ⇒ ผู้ร้องขอ AC · ชื่อผู้ติดต่อ ·
  // Phone/Line · วันที่คาดหวังตัวอย่าง ขึ้นเป็นเส้นประ "เติมจาก…" ค้างอยู่ทั้งที่
  // เลือกใบสั่งขายแล้ว — ส่วนหน้ารายละเอียดกับเอกสารเติมครบ ⇒ จอเดียวกันคนละคำตอบ
  /* ⭐ **ลูกค้า/ดีลของใบมาจาก SO ก่อน แล้วถอยไปดีล** — 🐞 เดิมอ่านจาก SO อย่างเดียว
     ⇒ พัฒนาสูตร NPD (ผูกแค่ดีล ไม่มี SO) ได้ช่อง 1.1–1.3 · 1.7 เป็นเส้นประทั้งแผง
     และตัวเลือกกลิ่นข้อ 2.1 ไม่รู้ว่าต้องกรองกลิ่นของลูกค้าไหน
     ⚠️ โหมดแก้ไม่ได้โหลดดีลมาทั้งชุด ⇒ ถอยไปใช้ลูกค้าที่ใบประทับไว้ (`lockedRefs`) */
  const pdrDeal = soDeal || selectedDeal;
  const pdrCustomerId = selectedSo?.customerId || selectedDeal?.customerId || lockedRefs.customerId || null;
  const pdrDerived = pdrContext({
    // ⚠️ `requestedDueDate`/`urgent` อยู่บนฟอร์ม ไม่ใช่บนแถวที่บันทึกแล้ว — ส่งเข้าไป
    // ในรูปเดียวกับแถวคำร้อง เพื่อให้ตัวคำนวณเป็นตัวเดียวกันจริง ๆ ไม่ใช่แค่คล้ายกัน
    // ⭐ `requestedByName` = คนที่กำลังเปิดใบ — ทำให้ "ผู้ร้องขอ (AE)" พรีวิวได้
    //    ตั้งแต่ยังไม่บันทึก (เจ้าของดีลชนะเสมอ ตามลำดับใน pdrContext)
    // ⚠️ `kind`/`variant` ต้องมาด้วย — 1.12 ของใบที่เลือกกลิ่นจากทะเบียนนับจากแถวสินค้า
    //    และ `pdrContext` ถามทะเบียนหัวข้อด้วยทั้งใบ (ไม่ใช่ชื่อหัวข้อ)
    request: {
      kind,
      variant: value.variant,
      requestedDueDate: value.requestedDueDate,
      urgent: value.urgent,
      customerName: selectedSo?.customerName || selectedDeal?.customerName || null,
      requestedByName: me?.name || null,
    },
    /* (โครงการ — pdrContext ไม่รับแล้วตั้งแต่งวด P3b-3 ยุบโครงการ · AE/AC อยู่บนดีลครบ) */
    customer: customers.find((c) => c.id === pdrCustomerId) || null,
    deal: pdrDeal,
    targets: value.pdrTargets || [],
    briefs: value.briefs || [],
    // ⚠️ จำนวนกลิ่นมาจากบรรทัดของใบสั่งขาย ไม่ใช่จำนวนก้อนบรีฟ — ฟอร์มต้องโชว์เลข
    // เดียวกับที่จะพิมพ์ลงกระดาษ ไม่งั้นคนกรอกเห็น 3 แต่เอกสารออกมา 1 (โหมดบรีฟรวม)
    salesOrderLines: selectedSo?.lines || null,
    // ทะเบียนหมวด — ตัวเดียวกับที่ตัวเลือกใช้ ⇒ พรีวิว/จอสรุป/กระดาษ อ่านชื่อชุดเดียวกัน
    categories: productTypes,
  });

  /* ⭐ ตัวนับไฟล์ของช่องไฟล์บังคับ **โหมดแก้** — มาจากรายการไฟล์ที่บันทึกแล้วของบล็อกไฟล์ (`onCountChange`)
     `null` = ยังไม่รู้ (กำลังโหลด/โหลดพัง) ⇒ ด่านไม่ตีกลับ · โหมดสร้างไม่ส่ง (`undefined`) ⇒ นับตะกร้า
     🔴 ต้องส่งให้ **ทั้งด่านและเกจ** — ลืมตัวใดตัวหนึ่ง = ใบที่มีแบบสามไฟล์ขึ้น "ยังขาด" (ตะกร้าของโหมดแก้ว่างเสมอ) */
  const [savedRequiredCount, setSavedRequiredCount] = useState(null);
  // ม-164 PR-4 — กลิ่นที่คอนเฟิร์มในใบที่ "ต่อจาก" (ช่อง "แก้จากกลิ่น" ของบรีฟเรียงให้ขึ้นก่อน)
  const [continueScentIds, setContinueScentIds] = useState([]);
  const fileOpts = { requiredFileCount: isEdit ? savedRequiredCount : undefined };

  // ด่านเดียวกับที่ปุ่มส่งใช้ — ฟอร์มไม่คิดกฎเอง (บทเรียน: หน้าจอคำนวณเงื่อนไข
  // action เองแล้วเพี้ยนจาก server จนปุ่มไม่เคยโผล่)
  const shapeError = requestFormBlocker(value, fileOpts);

  // ── แท็บ + เกจ (มติผู้ใช้ 2026-08-09 "แบบ A") ─────────────────────────
  // ⚠️ **state ของแท็บเป็น "ตำแหน่งสายตา" ไม่ใช่ข้อมูลของฟอร์ม** — ค่าที่กรอกยัง
  // controlled ทั้งหมดผ่าน `value/onChange` เหมือนเดิม · เก็บไว้ในนี้เพื่อให้ข้อความ
  // "ยังขาดอะไร" กระโดดไปแท็บนั้นได้ (ผู้เรียกไม่ต้องรู้จักแท็บ)
  const [tab, setTab] = useState("work");
  // ⭐ ฟอร์มใหม่ (18/12/2026) — หมวดแรกคือ "ประเภทงาน + กำหนดการ" (ข้อมูลอ้างอิงเป็นของระบบเติม อ่านทีหลังได้)
  const [pdrSection, setPdrSection] = useState("job");
  // ⚠️ ตัวที่ "เลือกค้างไว้" ยังไม่ใช่ข้อมูลของคำร้อง — มันเข้า `value.productIds`
  // ตอนกด "เพิ่ม" เท่านั้น · เก็บไว้ในนี้เพื่อให้ฟอร์มยัง controlled ล้วนเหมือนเดิม
  const [fgPick, setFgPick] = useState("");
  // ทะเบียน FG ทั้งชุด (หลายร้อยตัว) — ช่องค้นกับป้ายตัวที่เพิ่มแล้วหาแถวด้วย id ไม่ต้องไล่ทั้งลิสต์ทุกตัว
  const productById = new Map(products.map((fg) => [fg.id, fg]));
  /* ใบเสนอราคาที่ใบนี้ยึด + ยอดเต็มของมัน — **ยกขึ้นมาระดับบนสุด** (2026-08-24)
     เพราะช่อง "ยอดที่ขอวางบิล" ย้ายไปอยู่ในเนื้อของบรรทัด (แท็บ "รายละเอียด") แล้ว
     แต่ตัวเลือกใบยังอยู่แท็บ "งาน" ⇒ สองแท็บต้องอ่านฐานยอดตัวเดียวกัน
     ⚠️ โหมดแก้ไม่ได้โหลดทะเบียนใบมาทั้งชุด — ถอยไปใช้ฐานที่ประทับไว้บนคำร้อง */
  const pickedQuotation = quotations.find((q) => q.id === value.quotationId) || null;
  const billBase = Number(pickedQuotation?.totalAmount) || Number(billBaseAmount) || 0;
  // ⚠️ state ของช่อง "ยอดที่ขอวางบิล" ย้ายเข้าไปอยู่ใน `RequestBillAmountFields`
  // แล้ว (ของกลางที่ฝั่งแก้ใช้ร่วม) — ที่นี่เหลือแค่ส่ง `baseAmount` กับ `key` ให้
  // ไฟล์ใหญ่เกินเพดาน — ด่านอยู่ใน PendingFiles ที่เดียว ที่นี่แค่รับข้อความมาโชว์
  const [fileError, setFileError] = useState("");
  const formTabs = requestFormTabs(value, { optionalRefs, ...fileOpts });
  // หัวข้อเปลี่ยน = ชุดแท็บเปลี่ยน (แท็บ PDR หายไป) ⇒ ถอยไปแท็บแรกแทนจอว่าง
  const activeTab = formTabs.some((t) => t.key === tab) ? tab : (formTabs[0]?.key || "work");
  const missingAll = formTabs.flatMap((t) => t.required.missing.map((m) => ({ ...m, tabLabel: t.label })));
  /* ⭐ **ปุ่ม "ยังขาด" พาไปถึงช่อง ไม่ใช่แค่แท็บ** (UAT S4 รอบ 4 ข้อ 9) — บล็อกไฟล์แบบอยู่ท้ายแท็บรายละเอียด
     ใต้ชื่อเรื่อง/รายละเอียด/สถานที่ ⇒ สลับแท็บเฉย ๆ แล้วบล็อกยังอยู่ใต้ขอบจอ คนกดเห็นว่า "ไม่มีอะไรเกิดขึ้น"
     🔴 **เลื่อนหลังบล็อกสถานที่โหลดจบ ไม่ใช่จังหวะถัดไปเฉย ๆ** (รีวิวรอบ 4) — แท็บรายละเอียดวาดเฉพาะตอนเปิด ⇒ กดจากแท็บอื่น
        `SurveySiteFields` เกิดใหม่แล้วยิงลิสต์ไซต์ + ทะเบียนพื้นที่ใหม่ · เลื่อนก่อนไทล์สถานที่มา = ไทล์ดันบล็อกตกขอบจอ
        ⇒ ตัวตัดสินจังหวะอยู่ `lib/requests/missingJump.js` (รอ `onSettledChange` · โหลดพังก็นับว่าจบ · ค้างเกินเพดาน = เลื่อนเลย)
     ⚠️ `sitesSettled` เป็น ref ไม่ใช่ state — ถามในตัวจับเวลา ไม่ได้ใช้วาดอะไร · บล็อกถูกถอด = รายงาน `false` เอง (cleanup) */
  const missingAnchorOf = (m) => (requiredSpec && m.label === requiredSpec.label ? REQUIRED_FILES_ANCHOR : null);
  const [missingJump] = useState(() => createMissingJump({ scroll: scrollToAnchor }));
  const sitesSettled = useRef(false);
  const onSitesSettled = (settled) => {
    sitesSettled.current = settled;
    if (settled) missingJump.settled();
  };
  const jumpToMissing = (m) => {
    setTab(m.tab);
    missingJump.jump(missingAnchorOf(m), { ready: () => !needsSite || sitesSettled.current });
  };
  // คนสลับแท็บเอง = ทิ้งการเลื่อนที่ค้างรอ (ห้ามกระชากจอทีหลังเมื่อบล็อกสถานที่โหลดเสร็จ)
  const pickTab = (next) => {
    missingJump.cancel();
    setTab(next);
  };
  const requiredTotal = formTabs.reduce((n, t) => n + t.required.total, 0);
  const requiredFilled = formTabs.reduce((n, t) => n + t.required.filled, 0);
  const railSections = hasPdr
    ? pdrRailSections(value.pdr || {}, value.briefs || [], value.pdrTargets || [], {
      scentSource: requestPdrScentSource(value) || "briefs",
    })
    : [];
  /* ⭐ งานด่วนของใบ PDR — ระบบคำนวณจากประเภทงาน + วันที่ต้องการรับงาน (มติเจ้าของ 17/12/2026 · `pdrUrgency.js`)
     ⚠️ ป้ายบนจอเท่านั้น — server คิดใหม่ด้วยตัวเดียวกันตอนบันทึก/ยื่น (ใบที่ยื่นแล้วนับจากวันยื่น) */
  const submittedDay = submittedAt ? businessDayKey(submittedAt) : null;
  const pdrUrgencyNow = hasPdr ? pdrUrgency({
    scentSource: requestPdrScentSource(value) || "briefs",
    jobType: (value.pdr || {}).requestType || "",
    dueDate: value.requestedDueDate || "",
    today: submittedDay,
  }) : null;
  /* ⭐ ค่าที่ PdrForm แสดงเป็นช่องเส้นประ — โหมดแก้ใช้ก้อนที่ **server ประกอบ** (`pdrContext`
     ของใบ) เพราะหน้ารายละเอียดไม่ได้โหลดทะเบียนลูกค้า/โครงการมาทั้งชุด · 🐞 เดิมคำนวณ
     ฝั่งจอทั้งสองโหมด ⇒ โหมดแก้ได้ผู้ติดต่อ/ที่อยู่เป็นเส้นประ ทั้งที่หน้าอ่านข้างบนมีครบ
     ⚠️ วันส่งตัวอย่างกับจำนวนกลิ่นยังคิดสดจากฟอร์ม — สองค่านี้เปลี่ยนตามที่กำลังพิมพ์ */
  const pdrContextForForm = pdrFormContext({
    form: value,
    derived: pdrDerived,
    serverContext: isEdit ? pdrContextOfRequest : null,
    soScentCount: scentCount,
  });
  const activeRail = railSections.some((r) => r.key === pdrSection) ? pdrSection : (railSections[0]?.key || "job");

  /* หัวข้อของฝ่ายนี้ จัดกลุ่มตามตระกูล — ลำดับกลุ่มมาจากลำดับของ `kindsForDept`
     (ทะเบียนเรียงให้แล้ว) ไม่ใช่ลำดับตัวอักษร */
  const kindFamilies = Object.entries(
    kindsForDept(dept).reduce((acc, k) => {
      const family = requestKindFamily(k);
      (acc[family] = acc[family] || []).push(k);
      return acc;
    }, {}),
  );

  // เปลี่ยนหัวข้อ = ล้างช่องเฉพาะหัวข้อทิ้ง (กลิ่น/สูตร/รายการ) ไม่งั้นค่าเก่าค้าง
  // แล้วถูกส่งไปกับคำร้องหัวข้อใหม่
  const pickKind = (next) => set({
    kind: next,
    // รูปแบบเป็นของหัวข้อ — ค่าของหัวข้อเดิมห้ามติดไป (หน้าเปิดคำร้องเลือกทางเดียวที่เหลือให้ใหม่เอง)
    variant: "",
    scentId: "",
    formulaId: "",
    productId: "",
    productTypeId: "",
    salesOrderId: "",
    quotationId: "",
    // ยอดที่ขอเป็นของหัวข้อที่ยึด QT เท่านั้น — ค้างไว้แล้วจะถูกส่งไปกับหัวข้ออื่น
    billPercent: null,
    billAmount: null,
    productIds: [],
    formulaCode: "",
    formulaName: "",
    items: itemsForKind(next),
  });

  const tabItems = formTabs.map((t) => ({
    key: t.key,
    label: (
      <span className="tab-with-meter">
        {/* วงแหวน = ช่องบังคับของแท็บนี้ · แท็บที่ไม่มีช่องบังคับเลย (PDR) ไม่มีวงแหวน
            — วงแหวนเขียวถาวรจะอ่านเหมือน "ครบแล้ว" ทั้งที่ไม่เคยมีอะไรให้ครบ */}
        {t.required.total > 0 && (
          <span
            className="tab-meter"
            data-state={t.required.missing.length ? "missing" : "full"}
            aria-hidden="true"
          />
        )}
        {t.label}
        {t.optional.total > 0 && (
          <span className="tab-count" title="ช่องไม่บังคับที่กรอกแล้ว">{t.optional.filled}/{t.optional.total}</span>
        )}
      </span>
    ),
  }));


  const toggleMention = (person) => {
    const picked = value.mentions || [];
    const on = picked.some((p) => p.id === person.id);
    if (!on && picked.length >= MAX_MENTIONS) return;
    set({
      mentions: on
        ? picked.filter((p) => p.id !== person.id)
        : [...picked, { id: person.id, name: person.name }],
    });
  };

  return (
    <>
      {/* ── ขั้นเลือกฝ่าย/หัวข้อ — **ยุบเป็นแถบบริบทเมื่อกางฟอร์มแล้ว**
          (มติผู้ใช้ 2026-08-09 "แบบ 1")
          ก่อนหน้านี้ขั้นนี้ไม่ยุบเลย: แถวปุ่มฝ่าย 3 ใบ (สองใบจางกดไม่ได้) + ดรอปดาวน์
          หัวข้อที่ถูกล็อก + ปุ่มเปลี่ยน + คำอธิบาย 3 บรรทัดซ้อนกัน = จอแรกของ
          "พัฒนากลิ่น" มีช่องที่กรอกได้จริงช่องเดียว ที่เหลือเป็นของที่ตัดสินใจไปแล้ว
          ⚠️ **ไม่ใช่ซ่อน** — แถบยังบอกฝ่าย/หัวข้อ/เงื่อนไขของหัวข้อ และมีปุ่มเปลี่ยน
          อยู่ในนั้น · เหตุผลที่กดแล้วเสียอะไรย้ายไปเป็น `title` ของปุ่ม ไม่ใช่บรรทัดจาง */}
      {revealed ? (
        <div className={styles.ctxBar}>
          <span className={styles.ctxDept}>{REQUEST_DEPT_LABELS[dept]?.code || dept}</span>
          <span className={styles.ctxKind}>{requestKindLabel(kind)}</span>
          {meta.dealType && <span className={styles.ctxTag}>ดีล {meta.dealType}</span>}
          {stepLabel && <span className={styles.ctxTag}>{stepLabel}</span>}
          {topicAction && (
            <span className={styles.ctxAction}>
              <Button
                variant="quiet" size="sm" disabled={disabled}
                title="ฟอร์มที่กรอกไว้จะถูกล้าง"
                onClick={topicAction.onClick}
              >
                {topicAction.label}
              </Button>
            </span>
          )}
        </div>
      ) : (
      <>
      {/* ── 1) ฝ่าย → 2) หัวข้อ (หัวข้อถูกกรองด้วยฝ่าย) ───────────────────── */}
      <div className="form-group">
        <span className={styles.fieldLabel} id="req-dept-label">ส่งถึงฝ่ายไหน</span>
        <div className={styles.deptPicker} role="radiogroup" aria-labelledby="req-dept-label">
          {REQUEST_DEPTS.map((d) => (
            <button
              key={d} type="button" role="radio" aria-checked={dept === d}
              className={styles.deptOption} data-on={dept === d ? "1" : undefined}
              disabled={disabled || lockKind || revealed}
              onClick={() => {
                // หัวข้อที่เลือกไว้อาจไม่ใช่ของฝ่ายใหม่ — ล้างเมื่อไม่เข้ากัน
                const keep = kindsForDept(d).includes(kind) ? kind : "";
                set({ dept: d, kind: keep, items: itemsForKind(keep, items) });
              }}
            >
              <span className={styles.deptCode}>{REQUEST_DEPT_LABELS[d]?.code || d}</span>
              <span className={styles.deptName}>{REQUEST_DEPT_LABELS[d]?.name || ""}</span>
            </button>
          ))}
          {/* ฝ่ายที่ยังไม่เปิด — จางและกดไม่ได้ **ไม่ใช่ซ่อน** · ซ่อนเมื่อไร คนที่อยาก
              ส่งเรื่องถึงบัญชีจะไปเปิดใบผิดหัวข้อแทน แล้วเราไม่มีทางรู้ว่ามีคนอยากได้ */}
          {PLANNED_REQUEST_DEPTS.map((d) => (
            <button
              key={d} type="button" role="radio" aria-checked={false} disabled
              className={styles.deptOption} title="ยังไม่เปิดใช้"
            >
              <span className={styles.deptCode}>{REQUEST_DEPT_LABELS[d]?.code || d}</span>
              <span className={styles.deptName}>{REQUEST_DEPT_LABELS[d]?.name || ""}</span>
            </button>
          ))}
        </div>
        <small className={styles.hint}>
          คนเปิดคำร้องคิดจาก &ldquo;จะถามใคร&rdquo; ก่อน &ldquo;ถามเรื่องอะไร&rdquo; เสมอ —
          หัวข้อข้างล่างถูกกรองตามฝ่ายนี้
        </small>
      </div>

      <div className="form-grid">
        <div className="form-group col-span-2">
          <span className={styles.fieldLabel} id="req-kind-label">หัวข้อ</span>
          {/* ⭐ **แผ่นเลือก ไม่ใช่ดรอปดาวน์** (มติผู้ใช้ 2026-08-09) — หัวข้อของฝ่ายหนึ่ง
              มี 4 ตัวตายตัว ซึ่งเข้ากติกาคอนโทรล v2 ข้อแรก (ชุดเล็กต้องกางให้เห็น)
              · ดรอปดาวน์ซ่อนไว้ทั้งจำนวนและคำอธิบาย ⇒ คนที่ยังไม่ชินต้องเปิดอ่านทีละอัน
              · แผ่นพก `summary` มาด้วย ⇒ รู้ตั้งแต่ยังไม่กดว่าหัวข้อไหนทำอะไร
              ⚠️ **จัดกลุ่มตามตระกูล** (ทั่วไป / งานพัฒนา) เหมือนที่ดรอปดาวน์เคยทำ —
              ทิ้งหัวกลุ่มเมื่อไร งานพัฒนากับงานทั่วไปจะดูเท่ากันทั้งที่คนละจังหวะของงาน
              ⚠️ ถ้าวันหนึ่งฝ่ายไหนมีหัวข้อเกิน ~6 ตัว ให้ฝ่ายนั้นถอยไป SearchableSelect
              (กติกา "≤6 กางให้เห็น เกินนั้นใช้ช่องค้น") ไม่ใช่ยัดแผ่นต่อไปเรื่อย ๆ */}
          {dept ? (
            <div className="option-groups" role="group" aria-labelledby="req-kind-label">
              {kindFamilies.map(([family, kinds]) => (
                <div className="option-group" key={family}>
                  <span className="option-group-name">{family}</span>
                  <OptionTiles
                    value={kind}
                    onChange={pickKind}
                    disabled={disabled || lockKind || revealed}
                    ariaLabel={`หัวข้อ ${family}`}
                    options={kinds.map((k) => ({
                      value: k,
                      label: requestKindLabel(k),
                      /* วลีที่ทะเบียนประกาศว่าห้ามขาดสองบรรทัด (`summaryKeep` · UAT S4 รอบ 4 ข้อ 13) — ไม่ประกาศ = ข้อความเดิม */
                      description: keepPhrases(requestKindMeta(k)?.summary, requestKindMeta(k)?.summaryKeep) || undefined,
                    }))}
                  />
                </div>
              ))}
            </div>
          ) : (
            <small className={styles.hint}>เลือกฝ่ายก่อน</small>
          )}
          {topicAction && (
            <div className={styles.topicAction}>
              {/* ⚠️ **เหตุผลที่กดไม่ได้อยู่ติดปุ่ม** — เดิมข้อความไปโผล่ชิดซ้ายใต้ช่อง
                  ห่างจากปุ่มที่ชิดขวาเกือบเต็มความกว้างการ์ด ⇒ อ่านไม่เป็นคู่กัน
                  (กฎเดียวกับ `requestFormBlocker`: ปุ่มที่กดไม่ได้ต้องบอกเหตุผล) */}
              {topicAction.disabled && topicAction.hint && (
                <small className={styles.hint}>{topicAction.hint}</small>
              )}
              {/* ⭐ อยู่ติดช่องที่มันคุม ไม่ใช่ลอยอยู่แถบปุ่มล่างสุด — คนที่อยากเปลี่ยน
                  หัวข้อจะมองที่ช่องหัวข้อก่อนเสมอ · และตอนกางฟอร์มแล้วช่องนี้ถูกล็อก
                  ปุ่มจึงเป็น **ทางเดียว** ที่เปลี่ยนได้ ไม่ใช่ทางที่สอง
                  ⚠️ **น้ำหนักของปุ่มมาจากผู้เรียก** — ขั้นแรก "กรอกฟอร์ม…" คือปุ่มเดียว
                  ที่พาไปต่อได้ทั้งหน้า จึงต้องเป็นปุ่มหลัก · ส่วน "เปลี่ยนฝ่าย/หัวข้อ"
                  เป็นการถอยกลับ จึงเบา · เดิมเป็น quiet ทั้งคู่ ⇒ ขั้นแรกทั้งหน้า
                  ไม่มีปุ่มหลักสักตัว ปุ่มที่ต้องกดอ่านเหมือนข้อความจาง */}
              <Button
                tone={topicAction.tone}
                variant={topicAction.variant || "quiet"}
                size={topicAction.size || "sm"}
                disabled={disabled || topicAction.disabled}
                onClick={topicAction.onClick}
              >
                {topicAction.label}
              </Button>
            </div>
          )}
          {/* คำอธิบายหัวข้ออยู่ที่ **ขั้นเลือก** ที่เดียว — ตอนนี้คือจังหวะที่มันช่วย
              ตัดสินใจ · พอกางฟอร์มแล้วมันกลายเป็นข้อความค้างจอ (ย้ายเงื่อนไขที่ยัง
              ต้องรู้ระหว่างกรอกไปอยู่ติดช่องที่มันคุมแทน เช่น ใบสั่งขายของบรีฟกลิ่น) */}
          {meta.hint && <small className={styles.hint}>{meta.hint}</small>}
          {meta.dealType && (
            <small className={styles.hint}>ใช้กับดีลประเภท {meta.dealType} เป็นหลัก</small>
          )}
        </div>
      </div>
      </>
      )}

      {revealed && (
      <>
      {/* ── แถบแท็บ + เกจ (มติผู้ใช้ 2026-08-09) ──────────────────────────
          ⚠️ **แท็บซ่อนของ ⇒ ต้องมีคนพาไปหาสิ่งที่ขาด** — บรรทัดใต้แท็บบอกว่าขาด
          ช่องไหนอยู่แท็บไหน และกดแล้วกระโดดไปเลย · ไม่มีบรรทัดนี้เมื่อไร ผู้ใช้จะ
          เจอปุ่มส่งที่กดไม่ได้โดยไม่รู้ว่าต้องไปเปิดแท็บไหน */}
      <div className="tabbar-with-meter">
        <Tabs tabs={tabItems} value={activeTab} onChange={pickTab} ariaLabel="ส่วนของฟอร์มคำร้อง" />
        <span className="tab-overall">
          ช่องบังคับ {requiredFilled}/{requiredTotal}
          {/* ⭐ ขีดละ "หนึ่งช่องบังคับ" ไม่ใช่เปอร์เซ็นต์ — ทั้งใบมีช่องบังคับ 1–4 ช่อง
              เท่านั้น การนับขีดจึงตรงกว่า % ที่ต้องแปลงกลับในหัว (และไม่ต้องมี
              inline width ซึ่ง ratchet ห้ามเพิ่ม) */}
          <span
            className="tab-overall-seg" role="progressbar"
            aria-valuenow={requiredFilled} aria-valuemax={requiredTotal}
            aria-label="ช่องบังคับที่กรอกแล้ว"
          >
            {Array.from({ length: requiredTotal }, (_, i) => (
              <i key={i} data-ok={i < requiredFilled ? "1" : undefined} />
            ))}
          </span>
        </span>
      </div>
      {missingAll.length > 0 && (
        <p className="tab-missing">
          <span>ยังขาด</span>
          {missingAll.map((m) => (
            <button
              key={`${m.tab}-${m.label}`} type="button" className="tab-missing-jump"
              onClick={() => jumpToMissing(m)}
            >
              {m.label}
              {m.tab !== activeTab && <span className="tab-missing-where"> · {m.tabLabel}</span>}
            </button>
          ))}
        </p>
      )}

      {/* ── แท็บ "งาน" — ของที่หัวข้อนั้นต้องอ้าง ─────────────────────────
          → ช่องที่โผล่มาจากธง `needs` ที่เดียว ไม่ใช่ if เขียนตายตัวในฟอร์ม
          ⭐ **ก้อนในแท็บนี้พกระยะห่างของตัวเอง** (`.tabStack` · UAT S4 รอบ 4 ข้อ 1) — แท็บนี้มีหลายกริดต่อกัน
             (วิธีประเมิน → ดีล) · ฟอร์มสร้างได้ระยะจาก gap ของเปลือกหน้า (`.form` ของ /requests/new) แต่การ์ดแก้ของ
             หน้าคำร้องเป็น block ⇒ กล่องแจ้งใต้ไทล์ชนป้าย "ดีล" 0px · ระยะเท่า gap เดิม ⇒ ฟอร์มสร้างหน้าตาเท่าเดิม */}
      {activeTab === "work" && (<div className={styles.tabStack}>
      {/* ── รูปแบบงานของหัวข้อที่มีสองแบบ (พัฒนาสูตร: Standard | NPD) ────────
          ⭐ **อยู่ต้นแท็บแรก** เพราะมันเปลี่ยนรูปฟอร์มทั้งใบ (NPD = แบบฟอร์ม PDR
          แทนบรีฟสั้น · ไม่มีตารางรายการ) ⇒ ถามก่อนที่คนจะเริ่มกรอกของที่จะหาย
          ⭐ แผ่นเลือก ไม่ใช่ดรอปดาวน์/สวิตช์เปิดปิด — สองตัวเลือกนี้เป็น **โหมดที่มีชื่อ**
          คนละงานกัน ไม่ใช่ธงเปิด/ปิดของอย่างเดียวกัน (กติกาคอนโทรล v2 · แพตเทิร์น
          เดียวกับ `source` ของสัญญา generated | external)
          ⚠️ ทะเบียนบอกว่าหัวข้อไหนมีรูปแบบ — ห้ามเทียบชื่อหัวข้อในไฟล์นี้ (มี ratchet)
          ⭐ ป้ายมาจากทะเบียน (`variantLabel`) — พัฒนาสูตร "รูปแบบงาน" · ประเมินพื้นที่ "วิธีประเมิน" (S4 B-1) */}
      {variants && !confirmLock && (
        <div className="form-grid cols-1">
          {variantAskedOnly ? (
            /* 🔴 **หลังส่ง ไม่วาดปุ่มเลย** (S4 B-1) — `variant` บันทึกแค่ "สิ่งที่ฝ่ายขายขอ" หัวหน้า TS อาจสลับวิธี
               รายพื้นที่ไปแล้ว ⇒ ปุ่ม "ลงหน้างาน" ที่ถูกเลือกพร้อมคำว่า "TS นัดวันเข้าไปวัด…" จะบอกสิ่งที่ไม่ได้เกิด
               ⇒ บรรทัดอ่านอย่างเดียวแบบช่องเส้นประของฟอร์ม · ไม่มีคำอธิบาย ไม่มีข้อความใต้ปุ่ม (วิธีปัจจุบันของแต่ละ
               พื้นที่อยู่ในรายการพื้นที่ข้างล่างและหน้าคำร้องแล้ว)
               ⚠️ ประโยคล็อกขึ้นเฉพาะตอนมีทางเลือกจริง ≥ 2 — สวิตช์ปิดแล้วไม่มีใครเปลี่ยนได้ (หัวหน้าด้วย) ประโยคจะโกหก */
            <div className="form-group">
              <span className={styles.fieldLabel}>{requestVariantAskedLabel(kind)}</span>
              <div className={styles.derived}>{requestVariantLabel(value)}</div>
              {variantSwitchOpen && variantLock && <small className={styles.hint}>{variantLock}</small>}
            </div>
          ) : (
          <div className={requestVariantRequired(kind) ? `field ${styles.variantTiles}` : "field"}>
            {/* `.field` ไม่ใช่ `.form-group` ⇒ กฎป้ายกลางไม่ถึง — ใส่หน้าตาป้ายช่องเดียวกันเอง (UAT S4 T01: ป้ายเคยใหญ่/เข้มกว่าช่องอื่น) */}
            <label id="req-variant-label" className={styles.fieldLabel}>{requestVariantFieldLabel(kind)}</label>
            <OptionTiles
              value={requestVariantRequired(kind) ? (requestVariantChosen(value) || "") : variantKey}
              onChange={pickVariant}
              /* หน้าเปิดคำร้องยังไม่รู้ค่าสวิตช์ = หยุดรอ (วาดแค่ตัวที่รู้แน่ ยังไม่ถูกเลือก) */
              disabled={disabled || !!variantLock || variantsWaiting}
              ariaLabel={requestVariantFieldLabel(kind)}
              options={variantChoices.map((key) => ({
                value: key,
                label: variants[key].label,
                description: variants[key].description || variants[key].hint,
              }))}
            />
            {/* เหตุผลที่กดไม่ได้อยู่ติดปุ่มเสมอ — กฎเดียวกับปุ่ม "เปลี่ยนฝ่าย/หัวข้อ"
                ⭐ ไม่ล็อก = ข้อความของวิธีที่ **เลือกแล้ว** (ประเมินจากแบบ: ผลจะระบุว่า "ประเมินจากแบบ" …) */}
            {variantLock ? (
              <small className={styles.hint}>{variantLock}</small>
            ) : variantNotice ? (
              <StatusNotice tone="info" className={styles.variantNotice}>{variantNotice}</StatusNotice>
            ) : null}
          </div>
          )}
        </div>
      )}
      {/* ── ใบยืนยันหน้างาน (งวด S5 D-5 · R3): แทนบล็อกไทล์ของ S4 ทั้งสองกิ่ง — ช่องเส้นประ "ยืนยันผลจากแบบของ" เสมอ
          · "วิธีประเมิน = ลงหน้างาน" เฉพาะฟอร์มสร้าง/ร่าง (`showMethod`): หลังรับเรื่องหัวหน้าอาจสลับบางพื้นที่เป็นจากแบบ — ป้าย
            "จากแบบ" รายพื้นที่ของรายการอ่านอย่างเดียวบอกแทน · ป้ายกับค่ามาจากทะเบียนหัวข้อตัวเดียวกับบล็อกที่ซ่อน */}
      {confirmLock && (
        <div className="form-grid cols-2">
          <DerivedField
            label={SURVEY_CONFIRM_OF_LABEL}
            value={confirmLock.original?.missing ? SURVEY_CONFIRM_ORIGINAL_MISSING : confirmLock.original?.docNo}
          />
          {(confirmLock.mode === "create" || confirmLock.showMethod) && (
            <DerivedField
              label={requestVariantFieldLabel(kind)} from={SURVEY_CONFIRM_CHILD_LABEL}
              value={requestVariantLabel(value)} hint={SURVEY_CONFIRM_FORM_HINT}
            />
          )}
        </div>
      )}
      {/* ── ขอเอกสารการเงิน: ใบเสนอราคาเป็นต้นทาง (ม-ค · ม-ง) ──────────────
          ⭐ ของจริงในแชทอ้าง `ใบเสนอราคา : Q#260731-0006` แล้วขอ "50% ก่อนผลิต"
          ⇒ ใบคือสิ่งแรกที่คนเลือก · ดีล/ลูกค้า/AE/AC เติมตามมาให้ดู ไม่ใช่ช่องกรอก
          ⚠️ **ไม่มีช่องดีล** โดยตั้งใจ — เลือกสองที่แล้วขัดกันเองได้ (โรคเดียวกับที่
          บรีฟกลิ่นกันไว้ด้วยการยึด SO อย่างเดียว) */}
      {needsQuotation && (() => {
        const options = billingQuotationOptions(quotations, { keepId: value.quotationId || null });
        const skipHint = billingQuotationSkipHint(billingQuotationSkips(quotations));
        const picked = pickedQuotation;
        const base = billBase;
        /* ⚠️ ทศนิยม 3 ตำแหน่ง ไม่ใช่ 2 — ยอดจริงที่ทีมส่งกันคือ 90,508.125
           ปัดเหลือสองตำแหน่งบนจอแปลว่าเลขที่ผู้ใช้เห็นไม่ตรงกับที่คุยกับลูกค้า
           (ค่าที่เก็บไม่ปัดอยู่แล้ว — ดู billingQuotations.js) */
        const money = (n) => fmtNumber(n, { maximumFractionDigits: 3 });
        const dealOfQt = deals.find((d) => d.id === billingDealIdOf(picked)) || null;
        return (
          <div className="form-grid cols-2">
            {isEdit ? (
              /* ⚠️ **เปลี่ยนใบไม่ได้หลังบันทึก** — ดีล ลูกค้า และฐานยอดของใบนี้ถูก
                 derive จากใบเสนอราคาไปแล้ว · เปลี่ยนใบ = เปลี่ยนทั้งสามอย่างพร้อมกัน
                 ซึ่งเป็นด่านที่ POST ถืออยู่ ⇒ ผูกผิดให้ลบร่างแล้วเปิดใหม่ */
              <div className="form-group col-span-2">
                <DerivedField
                  label="ใบเสนอราคา (QT)" from="ผูกไว้ตอนเปิดใบ"
                  value={lockedRefs.quotation || ""}
                />
                <small className={styles.hint}>
                  เปลี่ยนใบเสนอราคาทางนี้ไม่ได้ — ใบร่างลบแล้วเปิดใหม่ได้ (ยังไม่กินเลขที่)
                </small>
              </div>
            ) : (
            <div className="form-group col-span-2">
              <span className={styles.fieldLabel}>ใบเสนอราคา (QT)</span>
              <SearchableSelect
                value={value.quotationId} disabled={disabled}
                /* เลือกใบ = เติมดีลให้ด้วย — ค่านี้เป็นของที่ server จะ derive เองอีกที
                   จากแถวจริง ที่เก็บไว้ในฟอร์มเพื่อให้บล็อกลูกค้า/AE ข้างล่างมีของอ่าน */
                onChange={(v) => {
                  const qt = quotations.find((q) => q.id === v) || null;
                  set({
                    quotationId: v,
                    dealId: billingDealIdOf(qt),
                    projectId: deals.find((d) => d.id === billingDealIdOf(qt))?.projectId || "",
                    // ใบเปลี่ยน = ฐานเปลี่ยน ⇒ ยอดเดิมไม่มีความหมายอีกต่อไป · งวดเดิมเป็นของใบเก่า
                    billPercent: null, billAmount: null, installmentPick: null,
                  });
                }}
                /* ⚠️ `SearchableSelect` ไม่มีบรรทัดรอง — ยอดกับชื่อลูกค้าจึงอยู่ในป้าย
                   เดียวกัน · เลือกใบผิดเพราะเลขที่ใกล้กันคือความผิดพลาดที่แพงที่สุด
                   ของหัวข้อนี้ (ออกใบวางบิลผิดลูกค้า) ⇒ ยอมให้ป้ายยาว */
                options={options.map((q) => ({
                  value: q.id,
                  label: [q.quoteNumber || q.id, q.customerName || q.deal?.customerName, `${money(q.totalAmount)} บาท`]
                    .filter(Boolean).join(" · "),
                  search: `${q.quoteNumber || ""} ${q.customerName || ""} ${q.deal?.customerName || ""}`,
                }))}
                placeholder="เลือกใบเสนอราคาที่อนุมัติแล้ว"
                emptyText="ยังไม่มีใบเสนอราคาที่อนุมัติแล้ว"
                ariaLabel="ใบเสนอราคาของคำร้อง"
              />
              {/* ⚠️ ตอบคำถาม "ทำไมใบของฉันไม่อยู่ในลิสต์" — ซ่อนแล้วไม่บอกเหตุผล
                  คือด่านที่คนหาทางอ้อม (กฎเดียวกับใบสั่งขายของบรีฟกลิ่น) */}
              {skipHint && <small className={styles.hint}>{skipHint}</small>}
            </div>
            )}

            {/* ⭐ งวดชำระ (มติเจ้าของ 28/10/2026 · mig 0413) — เลือกงวด หรือไม่ระบุก็ได้ · เลือกแล้วเติมยอดของงวดลงช่องยอด
                (แท็บรายละเอียด) ให้แก้ต่อได้ · งวดเดียวมีหลายคำร้องได้
                ⚠️ **โหมดแก้เปลี่ยนงวดทางนี้ไม่ได้** (เหตุด้านข้อมูล ไม่ใช่ความสะดวก): ผูก/ถอดงวดเขียนตัวชี้ของงวดที่ SQL ล็อกปรับแผน
                (0377) อ่านอยู่ และต้องผ่านด่านของงวด (สิทธิ์ salesplan:edit · ล็อกทั้งใบ) ⇒ ทางเดียวคือเมนูแถวบนการ์ดการชำระของ SO
                (แนบ/ถอดคำร้อง) · ฟอร์มแก้โชว์งวดที่ผูกไว้ให้อ่าน แบบเดียวกับใบเสนอราคาที่ล็อกข้างบน */}
            {isEdit ? (
              lockedRefs.installment ? (
                <div className="form-group col-span-2">
                  <DerivedField label="งวดชำระ" from="แนบ/ถอดที่การ์ดการชำระของใบสั่งขาย" value={lockedRefs.installment} />
                </div>
              ) : null
            ) : value.quotationId ? (
              <div className="form-group col-span-2">
                <span className={styles.fieldLabel}>งวดชำระ</span>
                <BillingInstallmentPicker
                  key={value.quotationId}
                  quotationId={value.quotationId}
                  value={value.installmentPick || null}
                  prefill={installmentPrefill}
                  disabled={disabled}
                  /* เลือกงวด = ยอดของงวดในโหมดยอดเงิน (แก้ต่อได้ · มติข้อ 2) · ไม่ระบุ = ช่องยอดว่างให้พิมพ์เองแบบเดิม */
                  onPick={(pick) => set({ installmentPick: pick, billPercent: null, billAmount: pick ? pick.amount : null })}
                />
              </div>
            ) : null}

            {/* ⚠️ โหมดแก้ไม่ได้โหลดทะเบียนใบ/ดีลมา — ป้ายมาจากใบที่ server ประกอบให้แล้ว */}
            <DerivedField label="ลูกค้า" from="เติมจากใบเสนอราคา"
              value={picked?.customerName || dealOfQt?.customerName || lockedRefs.customer || ""} />
            <DerivedField label="ดีล" from="เติมจากใบเสนอราคา"
              value={dealOfQt?.title || lockedRefs.deal || ""} />
            {/* ⭐ AE/AC **ห้ามพิมพ์เอง** (ม-ค) — ในข้อความแชทเขียนมือทุกครั้งแล้วสะกด
                ไม่ตรงกัน · AE = เจ้าของดีล · AC = ผู้ประสานงานบนดีล (ยุบดีล/โครงการ P2c-1 · เดิมอ่านจากโครงการ)
                ⚠️ AC ว่างได้ — ดีลเก่าที่ยังไม่เคยบันทึกฟอร์มอาจยังไม่มี AC ⇒ ช่องว่างคือคำตอบที่ถูก */}
            <DerivedField label="AE (เจ้าของดีล)" from="เติมจากดีลของใบ"
              value={dealOfQt?.ownerName || ""} />
            <DerivedField label="AC (ผู้ประสานงาน)" from="เติมจากดีลของใบ"
              value={dealOfQt?.acOwnerName || ""} />

            {/* ⚠️ **ช่อง "ยอดที่ขอวางบิล" ไม่อยู่แท็บนี้แล้ว** (มติผู้ใช้ 2026-08-24:
                *"ยอดที่ขอวางบิล ไปอยู่ในรายละเอียดรายการมั้ย ทุกใบมียอดอยู่แล้ว"*)
                — มันย้ายไปอยู่ในเนื้อของบรรทัดในแท็บ "รายละเอียด" ติดกับเอกสารที่ขอ
                ⚠️ **ยอดยังเป็นของทั้งใบ ไม่ใช่รายบรรทัด** (ไม่ได้ย้ายโมเดล) — ใบวางบิล
                กับใบกำกับภาษีของงวดเดียวกันคือเงินก้อนเดียว · ที่ทำได้ตอนนี้เพราะทุกใบ
                มีบรรทัดเดียว (นับ prod 2026-08-24: 9/9 ใบ) ⇒ วางในบรรทัดแล้วไม่กำกวม
                ⛔ อยากได้ยอดคนละก้อนต่อบรรทัด (ขอหลายงวดในใบเดียว) = migration + ต้อง
                   ทบทวนการกระทบยอดกับ /finance ก่อน — ห้ามแอบเปลี่ยนที่นี่ */}
          </div>
        );
      })()}
      {needsDeal && (
      <div className="form-grid cols-2">
      <div className="form-group col-span-2">
        {/* ป้ายของตัวเลือก — โหมดแก้ไม่วาด เพราะช่องเส้นประ (`DerivedField`) มีป้าย "ดีล" ของตัวเองอยู่แล้ว
            (UAT S4 รอบ 4 ข้อ 2: ฟอร์มแก้ขึ้น "ดีล" สองบรรทัดซ้อนกัน) · ฟอร์มสร้างเท่าเดิม */}
        {!isEdit && !confirmLock && <span className={styles.fieldLabel}>ดีล</span>}
        {/* ตัวเลือกกลางของระบบ (มติผู้ใช้ 2026-08-06) — เดิมเป็นสองช่อง "โครงการ →
            ดีล" · ถังซ้ายเป็นลูกค้าตั้งแต่ P2d · projectId ของใบ server เติมจากดีลเอง (ดีลเก่าในโครงการ)
            ⚠️ ในแผงค้นด้วย **ชื่อลูกค้า** ได้ (`dealSearchText` รวม customerName) —
            คนที่คิดจากลูกค้าก่อนพิมพ์ชื่อลูกค้าลงช่องค้นได้เลย ไม่ต้องมีช่องแยก */}
        {dealLock ? (
          /* ⭐ ใบยืนยันหน้างาน (งวด S5 · R4): ดีลมาจากใบต้นทาง — ประโยคเดียวที่บอกว่าแก้ไม่ได้ (แทนประโยคของ S4)
             ฟอร์มสร้างได้ป้ายดีลจาก GET confirm-plan · ฟอร์มแก้ได้จากป้ายที่หน้าคำร้องรู้อยู่แล้ว */
          <DerivedField
            label="ดีล" from={SURVEY_CONFIRM_FROM_ORIGINAL}
            value={confirmLock.mode === "create" ? confirmLock.original?.dealLabel : (lockedRefs.deal || "")}
            hint={keepPhrases(surveyConfirmDealHint(confirmLock.original), SURVEY_CONFIRM_WRAP_KEEP)}
            bare
          />
        ) : isEdit ? (
          /* ⚠️ **เปลี่ยนดีลไม่ได้หลังบันทึก** — ลูกค้า โครงการ และขอบเขตทีมของใบนี้
             derive มาจากดีลแล้ว · เขียนด่านย้ายดีลใหม่ที่นี่ = มีสองชุดกฎที่ต้องคอย
             ให้ตรงกับ POST ตลอดไป ⇒ ผูกผิดให้ลบร่างแล้วเปิดใหม่ */
          /* ทางออก "ลบร่างแล้วเปิดใหม่" จริงเฉพาะร่างที่ยังไม่เคยส่ง (`freshDraft` = ลบได้ · ยังไม่กินเลขที่) —
             ใบที่ส่งแล้ว/ถูกตีกลับถือเลข RQ และลบไม่ได้ ⇒ ประโยคสั้นที่จริง (UAT S4 รอบ 4 ข้อ 3) */
          <DerivedField
            label="ดีล" from="ผูกไว้ตอนเปิดใบ" value={lockedRefs.deal || ""}
            hint={freshDraft
              ? "เปลี่ยนดีลทางนี้ไม่ได้ — ใบร่างลบแล้วเปิดใหม่ได้ (ยังไม่กินเลขที่)"
              : "เปลี่ยนดีลของคำร้องที่ส่งแล้วไม่ได้"}
            bare
          />
        ) : (
        <DealPicker
          deals={deals}
          value={value.dealId}
          disabled={disabled}
          /* เปลี่ยนดีล = ลูกค้าอาจเปลี่ยน ⇒ ล้างที่อยู่ที่เลือกให้ลูกค้ารายเดิม (ม-167) — ไม่งั้น server ตีกลับ "ไม่ใช่ที่อยู่ของลูกค้า" */
          onChange={(dealId, deal) => set({ dealId, projectId: deal?.projectId || "", customerAddressId: "" })}
          placeholder="เลือกดีลของคำร้อง"
          ariaLabel="ดีลของคำร้อง"
        />
        )}
        {/* ประโยค "ดีลนี้ยังไม่ผูกโครงการ — ใบนี้จะเข้าโครงการเอง" ถูกถอด (P2d) — ดีลไม่ผูกโครงการอีกแล้ว */}
      </div>
      {/* ⭐ **ลูกค้ากับเลขที่โครงการโชว์กลับเสมอ** (มติผู้ใช้ 2026-08-08: "ต้องเลือกลูกค้า
          โครงการ ดีล และเลือกขอเอกสาร") — สองค่านี้ derive จากดีลมาตลอดแต่เดิม
          **หายเงียบ**: เลือกดีลแล้วไม่มีอะไรบอกว่าใบนี้จะเกาะลูกค้า/โครงการไหน
          ต่างจากบล็อกบรีฟกลิ่นที่โชว์ของที่เติมจาก SO ครบ · เป็นตัวอย่างของสิ่งที่
          server จะเขียนจริง ไม่ใช่ช่องให้แก้ (`requestPayload` ไม่ส่งสองค่านี้เลย) */}
      <DerivedField
        label="ลูกค้า" from="เติมจากดีลที่เลือก"
        value={selectedDeal?.customerName || lockedRefs.customer || confirmLock?.original?.customerName || ""}
      />
      {/* ใบยืนยันหน้างาน (ดีลล็อก): ไม่มีดีลให้เลือก — ช่องว่างต้องไม่ชวน "เติมจากดีลที่เลือก" (UAT S5 sales รอบ 1 · K06) */}
      {/* "เลขที่โครงการ" = รหัสดีล (มติเจ้าของ 13/11/2026 — คงคำว่าโครงการให้ลูกค้าเข้าใจง่าย ·
          ค่าเปลี่ยนจากรหัส PJ เป็นรหัสดีลแบบเดียวกับกระดาษ QT/SO) · ยุบดีล/โครงการ P2d */}
      <DerivedField
        label="เลขที่โครงการ" from={dealLock ? SURVEY_CONFIRM_FROM_ORIGINAL : "เติมจากดีลที่เลือก"}
        value={selectedDeal?.code || lockedRefs.dealCode || ""}
      />

      {/* ── อ้างอิงเพิ่ม: QT · SO · FG — "ถ้ามี" (ม-88) ──────────────────────
          ⭐ มติผู้ใช้ 2026-08-08: เอกสารอย่าง COA/IFRA มักผูกกับใบเสนอราคา ใบสั่งขาย
          หรือสินค้า (FG) ตัวใดตัวหนึ่ง — ให้อ้างจากระบบจริง ไม่ใช่พิมพ์เลขที่ลงช่อง
          รายละเอียดแล้วค้นย้อนไม่ได้
          ⚠️ **ว่างได้ทุกช่อง** — ด่านที่ server ตรวจแค่ "ของมีจริง + อยู่ดีลเดียวกัน"
          ⚠️ QT/SO **กรองตามดีลที่เลือก** — อ้างข้ามดีลคือความขัดแย้งที่ต้องกันตั้งแต่จอ */}
      {optionalRefs.length > 0 && (
        <>
          {/* หัวคั่นย่อยในแท็บเดียวกัน — แยก "ของที่ต้องอ้าง" ออกจาก "อ้างอิงเพิ่ม"
              ให้ชัด · ทั้งสองก้อนเป็นเรื่อง "งานไหน" เหมือนกันจึงไม่แยกแท็บ แต่
              ก้อนล่างว่างได้ทุกช่อง ซึ่งต่างกันมากพอที่ต้องบอก */}
          <FormZone title="อ้างอิงเพิ่ม" note="ว่างได้ทุกช่อง" className="col-span-2" />
          {optionalRefs.includes("quotation") && (
            <div className="form-group">
              <span className={styles.fieldLabel}>
                ใบเสนอราคา (QT) <span className={styles.hint}>(ถ้ามี)</span>
              </span>
              <SearchableSelect
                value={value.quotationId} disabled={disabled || !value.dealId}
                onChange={(v) => set({ quotationId: v })}
                options={quotations
                  .filter((q) => billingDealIdOf(q) === value.dealId)
                  .map((q) => ({
                    value: q.id,
                    label: q.quoteNumber || q.id,
                    search: `${q.quoteNumber || ""} ${q.customerName || ""}`,
                  }))}
                placeholder={value.dealId ? "— ไม่อ้าง —" : "เลือกดีลก่อน"}
                emptyText="ดีลนี้ยังไม่มีใบเสนอราคา"
                ariaLabel="ใบเสนอราคาที่อ้างถึง"
              />
            </div>
          )}
          {optionalRefs.includes("salesOrder") && !needsSalesOrder && (
            <div className="form-group">
              <span className={styles.fieldLabel}>
                ใบสั่งขาย (SO) <span className={styles.hint}>(ถ้ามี)</span>
              </span>
              <SearchableSelect
                value={value.salesOrderId} disabled={disabled || !value.dealId}
                onChange={(v) => set({ salesOrderId: v })}
                options={salesOrders
                  .filter((so) => billingDealIdOf(so) === value.dealId)
                  .map((so) => ({
                    value: so.id,
                    label: so.orderNumber || so.id,
                    search: `${so.orderNumber || ""} ${so.customerName || ""}`,
                  }))}
                placeholder={value.dealId ? "— ไม่อ้าง —" : "เลือกดีลก่อน"}
                emptyText="ดีลนี้ยังไม่มีใบสั่งขาย"
                ariaLabel="ใบสั่งขายที่อ้างถึง"
              />
            </div>
          )}
          {optionalRefs.includes("product") && (
            <div className="form-group col-span-2">
              <span className={styles.fieldLabel}>
                สินค้า (FG) <span className={styles.hint}>(ถ้ามี · เพิ่มได้หลายรายการ)</span>
              </span>
              {/* ⭐ หลายรายการ (ม-89) — เลือกทีละตัวจากดรอปดาวน์ ตัวที่เลือกแล้วขึ้น
                  เป็นป้ายถอดได้ข้างล่าง (แพตเทิร์นเดียวกับรายการไฟล์แนบ)
                  · FG ไม่ผูกดีล — ทะเบียนสินค้าค้นด้วยรหัส/ชื่อ/ลูกค้าได้ทั้งชุด
                  ⭐ **เลือกแล้วต้องกด "เพิ่ม" อีกที** (มติผู้ใช้ 2026-08-09) — ทะเบียน
                  สินค้ามีรหัสที่หน้าตาใกล้กันมาก การเลือกผิดแล้วมันเข้าลิสต์ทันที
                  แปลว่าต้องหาปุ่มถอดออกทุกครั้งที่พลาด · ตอนนี้ค่าที่เลือกค้างในช่อง
                  ให้อ่านทวนก่อน แล้วค่อยยืนยัน */}
              <div className={styles.pickAdd}>
                <SearchableSelect
                  value={fgPick} disabled={disabled}
                  onChange={setFgPick}
                  /* ⭐ สองชั้นแบบดรอปดาวน์ FG ของใบเสนอราคา (มติผู้ใช้ 2026-11-26) — บน: รหัส · แบรนด์ ·
                     ชื่อหมวด · ล่าง: ชื่อสินค้า · ปริมาตร · ค้นด้วยชื่อลูกค้าได้เหมือนเดิม (ช่องนี้ไม่กรองตามดีล) */
                  options={productSelectOptions(
                    products.filter((fg) => !(value.productIds || []).includes(fg.id)),
                    undefined,
                    { withCategory: true },
                  ).map((option) => ({
                    ...option,
                    search: `${option.search} ${productById.get(option.value)?.customerName || ""}`,
                  }))}
                  placeholder="— เลือกสินค้า —"
                  emptyText="ยังไม่มีสินค้าในทะเบียน"
                  ariaLabel="เลือกสินค้า (FG) ที่จะเพิ่ม"
                />
                {/* ปุ่มที่กดไม่ได้ต้องบอกเหตุผล (กฎเดียวกับ `requestFormBlocker`) */}
                <Button
                  size="sm" icon={<Plus size={14} aria-hidden="true" />}
                  disabled={disabled || !fgPick}
                  title={fgPick ? undefined : "เลือกสินค้าจากช่องซ้ายก่อน"}
                  onClick={() => {
                    if (!fgPick || (value.productIds || []).includes(fgPick)) return;
                    set({ productIds: [...(value.productIds || []), fgPick] });
                    setFgPick("");
                  }}
                >
                  เพิ่ม
                </Button>
              </div>
              {!!(value.productIds || []).length && (
                <ul className={styles.fileList}>
                  {(value.productIds || []).map((fgId) => {
                    const fg = productById.get(fgId);
                    // ตัวที่เพิ่มแล้วโชว์สองชั้นเหมือนในดรอปดาวน์ — อ่านทวนได้ว่าเลือกตัวไหนไป
                    const shown = fg ? productOptionDisplay(fg, { withCategory: true }) : null;
                    const label = shown?.text || fgId;
                    return (
                      <li key={fgId} className={styles.fileRow}>
                        <span className={shown ? styles.fgName : styles.fileName}>{shown?.render || label}</span>
                        <Button
                          iconOnly icon={<X size={13} />} disabled={disabled}
                          onClick={() => set({
                            productIds: (value.productIds || []).filter((x) => x !== fgId),
                          })}
                          aria-label={`เอา ${label} ออก`}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </>
      )}
      </div>
      )}

      {/* ── บรีฟกลิ่น: ยึดใบสั่งขาย (ค่าบริการออกแบบกลิ่น) ─────────────────
          แม่แบบ SCENT ขั้น 6 "ออกแบบกลิ่น" ขึ้นกับขั้น 4 "ใบสั่งขายออกแบบกลิ่น"
          → เลือก SO ที่เดียว ดีล/โครงการ/ลูกค้า server เติมจาก SO เอง ไม่ให้เลือกซ้ำ
          แล้วขัดกันเอง (SO ของดีล A แต่เลือกดีล B) */}
      {needsSalesOrder && (
        <div className="form-grid cols-2">
            {isEdit ? (
              /* ⚠️ **เปลี่ยนใบสั่งขายไม่ได้หลังบันทึก** — จำนวนบล็อกบรีฟงอกตามจำนวน
                 กลิ่นที่ใบนั้นขาย และ 1 SO : 1 PDR เป็นด่านของ POST ⇒ เปลี่ยนที่นี่
                 แปลว่าบรีฟที่เขียนไปแล้วต้องถูกล้างทิ้งเงียบ ๆ */
              <div className="form-group col-span-2">
                <DerivedField
                  label="ใบสั่งขายออกแบบกลิ่น" from="ผูกไว้ตอนเปิดใบ"
                  value={lockedRefs.salesOrder || ""}
                />
                <small className={styles.hint}>
                  เปลี่ยนใบสั่งขายทางนี้ไม่ได้ — ใบร่างลบแล้วเปิดใหม่ได้ (ยังไม่กินเลขที่)
                </small>
              </div>
            ) : (
            <div className="form-group col-span-2">
              <span className={styles.fieldLabel}>ใบสั่งขายออกแบบกลิ่น *</span>
              <SearchableSelect
                value={value.salesOrderId} disabled={disabled}
                onChange={(v) => {
                  // ⭐ บล็อกบรีฟงอกตามจำนวนกลิ่นที่ใบสั่งขายขาย — ไม่มีปุ่มเพิ่ม/ลบ
                  // เพราะจำนวนคือสิ่งที่ลูกค้าจ่ายไปแล้ว · เปลี่ยน SO = เริ่มบรีฟใหม่
                  const so = salesOrders.find((x) => x.id === v) || null;
                  const count = so ? scentCountForOrder(so.lines || []) : null;
                  set({
                    salesOrderId: v,
                    briefs: count ? Array.from({ length: count }, () => ({ label: "" })) : [],
                  });
                }}
                options={soOptions.map((so) => ({
                  value: so.id,
                  label: `${so.orderNumber || so.id}${so.customerName ? ` — ${so.customerName}` : ""}`,
                  search: `${so.orderNumber || ""} ${so.customerName || ""} ${so.dealId || ""}`,
                }))}
                placeholder="เลือกใบสั่งขาย"
                // ⭐ ค้นไม่เจอแล้วต้องรู้ว่า**ทำไม** — ลิสต์นี้กรองแล้ว คนที่พิมพ์เลขที่ใบ
                // ของตัวเองมาแล้วไม่เจอจะคิดว่าระบบพัง ทั้งที่ใบนั้นยังไม่อนุมัติ
                emptyText={(term) => {
                  const hint = scentDesignOrderSkipHint(soSkips);
                  if (term) return `ไม่พบ "${term}" ในใบที่เปิดบรีฟได้${hint ? ` · ${hint}` : ""}`;
                  return hint || "ยังไม่มีใบสั่งขายในระบบ";
                }}
                ariaLabel="ใบสั่งขายของบรีฟกลิ่น"
              />
              {/* ⚠️ prod เคยมี sales_orders = 0 ใบ — ต้องบอกทางออกตรงนี้ ไม่ใช่ปล่อยให้
                  เจอ dropdown ว่างแล้วคิดว่าระบบพัง
                  ⭐ ลิสต์กรองแล้ว ⇒ ต้องบอกด้วยว่า**ซ่อนอะไรไปเพราะอะไร** ตั้งแต่ยังไม่กด
                  เปิด dropdown — คนที่ถือใบในมืออยู่จะได้รู้ทันทีว่าต้องไปทำอะไรก่อน
                  ไม่ใช่ไปเจอตอนค้นแล้วไม่พบ
                  ⭐ อยู่ **ใต้ช่องที่มันคุม** (มติ 2026-08-09) — เดิมลอยท้ายบล็อกรวมกับ
                  คำอธิบายหัวข้ออีกสองบรรทัดจนอ่านไม่ออกว่าอันไหนพูดถึงช่องไหน */}
              <small className={styles.hint}>
                {!salesOrders.length
                  ? "ยังไม่มีใบสั่งขายในระบบ — ต้องออก QT แล้วรับเป็น SO ก่อนจึงเปิดบรีฟกลิ่นได้"
                  : [
                    "ดีลและโครงการเติมจาก SO — ไม่ให้เลือกซ้ำแล้วขัดกันเอง",
                    scentDesignOrderSkipHint(soSkips),
                  ].filter(Boolean).join(" · ")}
              </small>
            </div>
            )}
            <DerivedField
              label="ลูกค้า" from="เติมจาก SO"
              value={selectedSo?.customerName || lockedRefs.customer || ""}
            />
            <DerivedField
              label="ดีล" from="เติมจาก SO"
              value={soDeal
                ? `${soDeal.code || soDeal.id}${soDeal.title ? ` — ${soDeal.title}` : ""}`
                : (lockedRefs.deal || "")}
            />
            {/* ⭐ ม-164 PR-4 — "ต่อจากคำร้อง": งานเพิ่มที่ต้องมีบรีฟใหม่ หรือใบเดิมปิดไปแล้ว (ใบเดิมไม่เปิดกลับ) */}
            {requestCloseNeedsSoConfirm(kind) && (
              <ContinueRequestField
                value={value.continuesRequestId || ""}
                customerId={pdrCustomerId}
                excludeId={isEdit ? (lockedRefs.requestId || null) : null}
                disabled={disabled}
                onChange={(continuesRequestId) => set({ continuesRequestId })}
                onPreferScents={setContinueScentIds}
              />
            )}
        </div>
      )}

      </div>)}

      {/* ── แท็บ "เรื่องที่ขอ" — ชื่อเรื่อง + รายละเอียด (ทุกหัวข้อ) ─────────── */}
      {activeTab === "subject" && (
      <div className="form-grid cols-2">
        {/* ⭐ ช่องเดียวกับที่โมดัล "แก้ไข" ใช้ — ห้ามวางซ้ำที่นี่
            (ดูเหตุผลเต็มใน components/requests/RequestEditableFields.js) */}
        <RequestTitleBodyFields value={value} onChange={onChange} disabled={disabled} />

      {/* ── สถานที่ + พื้นที่ที่ต้องประเมิน (mig 0314) ──────────────────────
          ⭐ **อยู่โซน ② เพราะมันคือ "ขออะไร"** (มติผู้ใช้ 2026-09-02) — ใบนี้ขอให้ไป
             วัด *ที่นี่* *พื้นที่เหล่านี้* ⇒ ไซต์กับพื้นที่คือตัวตนของสิ่งที่ขอ ไม่ใช่บริบท
             ของงาน · แถวพื้นที่ยังเป็น "รายการที่ขอ" ของหัวข้อนี้ด้วย (`lineNoun: 'พื้นที่'`)
             ซึ่งทุกหัวข้ออื่นวางไว้โซนนี้อยู่แล้ว · เดิมอยู่โซน ① ติดกับดีล เพราะลิสต์
             สถานที่กรองด้วยลูกค้าของดีล — แต่นั่นเป็นเหตุผลเรื่อง *ลำดับการกรอก*
             ไม่ใช่เรื่อง *ความหมายของช่อง* และช่องมีข้อความบอกอยู่แล้วว่าให้เลือกดีลก่อน
          ⚠️ ย้ายที่นี่ต้องย้าย `tab` ของช่องบังคับใน `lib/requests/formTabs.js` ด้วย —
             เกจ "ยังขาด: สถานที่…" พาไปเปิดแท็บที่ระบุไว้ตรงนั้น (กับดักเดิมของยอดวางบิล) */}
      {needsSite && (
        <SurveySiteFields
          /* ใบยืนยันหน้างานโหมดสร้าง (R4): ไม่มีลิสต์ให้โหลด — บล็อกวาดจากแผนของใบต้นทาง และรายงาน "นิ่งแล้ว" ทันที */
          customerId={confirmLock?.mode === "create" ? null : (selectedDeal?.customerId || lockedRefs.customerId || null)}
          customerName={selectedDeal?.customerName || lockedRefs.customer || ""}
          value={value}
          onChange={onChange}
          /* วิธีที่เลือก ⇒ คำของรายการพื้นที่ ("ประเมินซ้ำ" แทน "วัดซ้ำ" บนฟอร์มที่ไม่มีใครไปวัด · S4 B-7b) */
          variant={requestVariantChosen(value)}
          disabled={disabled}
          /* 🔴 **โหมดแก้ = อ่านอย่างเดียว** — ทางแก้ใบเขียนได้แค่หัวใบ
             (`REQUEST_EDIT_PATCH_FIELDS`) ⇒ ถ้าปล่อยให้กดเปลี่ยนสถานที่/เพิ่มพื้นที่
             ตรงนี้ ของที่กรอกจะหายเงียบตอนกดบันทึก และปุ่ม "สร้างสถานที่ใหม่" จะได้
             **ไซต์กำพร้า** ที่เกิดจริงในทะเบียนแต่ไม่มีใบไหนอ้าง */
          readOnly={isEdit || !!confirmLock}
          /* ใบยืนยันหน้างาน: พื้นที่ชุดเดียวกับใบต้นทาง — ประโยคล็อกของงวดแทนของ S4 · บรรทัดรหัส/ชั้น/รอบจากแบบ (โหมดสร้าง) */
          confirmLock={confirmLock}
          /* ประโยคล็อกของโหมดอ่านอย่างเดียว — "ลบร่างแล้วเปิดใหม่" จริงเฉพาะร่างที่ยังไม่เคยส่ง (UAT S4 รอบ 4 ข้อ 3) */
          freshDraft={freshDraft}
          canCreateSite={confirmLock ? false : !isEdit && canCreateServiceSite(me)}
          /* โหลดของตัวเองจบ (ได้หรือพัง) — ปุ่ม "ยังขาด" รอจังหวะนี้ก่อนเลื่อนไปบล็อกไฟล์ที่อยู่ใต้บล็อกนี้ (รีวิวรอบ 4 ข้อ 9) */
          onSettledChange={onSitesSettled}
        />
      )}

      {/* ── ช่องไฟล์บังคับของรูปแบบ (ประเมินจากแบบ: "แบบ / ผังพื้นที่ที่ให้ประเมิน" · S4 B-3) ─────────
          ⭐ **บล็อกเดียว สองที่เก็บ** — สร้าง = ตะกร้าในหน่วยความจำ (ผู้เรียกอัปหลังได้ id) · แก้ = อัปทันทีบนใบ
             แล้วนับจากรายการที่บันทึก (`setSavedRequiredCount` → ด่าน + เกจ) · รูปเดียวกับช่อง "แนบไฟล์" ข้างล่าง
          ⚠️ อยู่แท็บ subject ใต้บล็อกไซต์ — ตรงกับ `tab` ของรายการขาดใน lib/requests/formTabs.js
          ⚠️ โหมดแก้ที่ผู้เรียกยังไม่ส่ง `requestId` = ไม่วาด (ตัวนับคงเป็น null = ไม่ตีกลับ) */}
      {requiredSpec && (!isEdit || requestId) && (
        /* `id` = ปลายทางของปุ่ม "ยังขาด" (`jumpToMissing`) — จอเดียวมีบล็อกเดียว (การ์ด DRAWINGS ของหน้าคำร้องไม่วาดตอนฟอร์มแก้เปิด) */
        <div className="form-group col-span-2" id={REQUIRED_FILES_ANCHOR}>
          <RequiredFilesBlock
            spec={requiredSpec}
            mode={isEdit ? "saved" : "pending"}
            files={value.requiredFiles || []}
            onFilesChange={(requiredFiles) => set({ requiredFiles })}
            requestId={requestId}
            canEdit={isEdit}
            disabled={disabled}
            onCountChange={setSavedRequiredCount}
            onAttachmentsChange={onAttachmentsChange}
            reloadKey={attachmentsReloadKey}
          />
        </div>
      )}

      {/* ── หัวข้อที่ต้องอ้างทะเบียน: F/Mock-up อ้างกลิ่น · FB อ้างสูตร ────────
          อยู่ในโซน ② เพราะมันคือ "ขออะไร" ไม่ใช่ "งานไหน" — กลิ่น/สูตร/หมวดสินค้า
          เป็นตัวตนของสิ่งที่ขอ ส่วนดีล/SO ในโซน ① คือบริบทของงานที่มันสังกัด */}
      {needsScent && (
        <div className="form-group col-span-2">
          <span className={styles.fieldLabel}>
            {copy.scentLabel}
          </span>
          <SearchableSelect
            value={value.scentId} disabled={disabled}
            onChange={(v) => set({ scentId: v })}
            options={scents.filter(isScentUsable).map((s) => ({
              value: s.id,
              label: scentLabel(s),
              search: scentSearchText(s, s.customerName),
            }))}
            placeholder="เลือกกลิ่นจากทะเบียน"
            emptyText="ยังไม่มีกลิ่นที่รับเข้าทะเบียน"
            // ต้องตรงกับป้ายที่มองเห็น — Mock-up ไม่ได้ขอราคา มันอ้างกลิ่นที่ลูกค้ามี
            ariaLabel={copy.scentLabel}
          />
        </div>
      )}
      {/* ประเภทสินค้าที่จะขึ้นตัวอย่าง — อ้างหมวดสินค้า ไม่ใช่ตัวสินค้า เพราะตอนขอ
          Mock-up สินค้ายังไม่มีในระบบ · ธง isExcise/requiresFdaNotice ติดมากับหมวด
          ทำให้ RD เห็นทันทีว่าตัวอย่างนี้เป็นสินค้าที่ต้องขึ้นทะเบียน/แจ้ง อย. หรือไม่ */}
      {needsProductType && (
        <div className="form-group col-span-2">
          <span className={styles.fieldLabel}>ประเภทสินค้าที่จะขึ้นตัวอย่าง</span>
          <SearchableSelect
            value={value.productTypeId} disabled={disabled}
            onChange={(v) => set({ productTypeId: v })}
            options={productTypes.filter((t) => t.isActive !== false).map((t) => ({
              value: String(t.id),
              label: `${t.nameTh || t.nameEn || t.typeCode}${t.nameTh && t.nameEn ? ` (${t.nameEn})` : ""}`,
              search: `${t.nameTh || ""} ${t.nameEn || ""} ${t.typeCode || ""} ${t.mainCategoryName || ""}`,
            }))}
            placeholder="เลือกประเภทสินค้า"
            emptyText="ยังไม่มีหมวดสินค้า"
            ariaLabel="ประเภทสินค้าที่ขอ Mock-up"
          />
          {selectedProductType && (selectedProductType.isExcise || selectedProductType.requiresFdaNotice) && (
            <small className={styles.hint}>
              {[
                selectedProductType.isExcise && "สินค้าประเภทนี้เสียภาษีสรรพสามิต",
                selectedProductType.requiresFdaNotice && "ต้องแจ้ง อย.",
              ].filter(Boolean).join(" · ")}
            </small>
          )}
        </div>
      )}

      {needsFormula && (
        <div className="form-group col-span-2">
          <span className={styles.fieldLabel}>{copy.formulaLabel}</span>
          <SearchableSelect
            value={value.formulaId} disabled={disabled}
            onChange={(v) => {
              const f = formulas.find((x) => x.id === v);
              set({
                formulaId: v,
                formulaCode: f?.code || "",
                formulaName: f?.name || "",
              });
            }}
            options={formulas.filter(isFormulaUsable).map((f) => ({
              value: f.id,
              label: formulaLabel(f),
              search: formulaSearchText(f, f.customerName),
            }))}
            placeholder="เลือกสูตรจากทะเบียน"
            emptyText="ยังไม่มีสูตรที่รับเข้าทะเบียน"
            ariaLabel="สูตรที่ขอราคา"
          />
        </div>
      )}

      {/* ── บรรทัดของหัวข้อนี้ ─────────────────────────────────────────────
          ⚠️ **ตารางเดียวกับที่หน้ารายละเอียดใช้ตอนกด "แก้ไข"** (`RequestLineFields`)
          — กฎ AGENTS.md "ปุ่มแก้ไขต้องเปิดฟอร์มตัวเดียวกับตอนสร้าง" · เดิมตารางสอง
          ตัวนี้อยู่ที่นี่ที่เดียว ⇒ ฝั่งแก้จึงไม่มีบรรทัดให้แก้เลย (ผู้ใช้แจ้ง 2026-08-24)
          ⚠️ การเลือกตารางตามรูปร่างบรรทัดย้ายเข้าไปในของกลางแล้ว — ที่นี่ไม่ตัดสินเอง */}
      {/* ⭐ ข้อมูลลูกค้าบน IFRA / MSDS (ม-167 · มติเจ้าของ 25/11/2026) — ผู้ขอเลือกที่อยู่ · ชื่อ/ที่อยู่/เบอร์ ไทยคู่อังกฤษ
          · ขึ้นเฉพาะใบที่มีบรรทัด IFRA หรือ MSDS · อังกฤษ/เบอร์ขาด = บันทึกร่างได้ แต่กดส่งไม่ได้ (ด่านเดียวกับ server) */}
      {requestLineShape(value) === "document" && requestNeedsDocCustomer(items.map((r) => ({ ...r, lineKind: "document" }))) && (
        <div className="form-group col-span-2">
          <span className={styles.fieldLabel}>ข้อมูลลูกค้าบนเอกสาร (IFRA / MSDS)</span>
          <DocCustomerField
            customerId={selectedDeal?.customerId || lockedRefs.customerId || null}
            value={value.customerAddressId || ""}
            onChange={(addressId) => set({ customerAddressId: addressId })}
            disabled={disabled}
          />
        </div>
      )}

      <RequestLineFields
        subject={value}
        value={items}
        onChange={(rows) => set({ items: rows })}
        categories={productTypes}
        scents={scents}
        formulas={formulas}
        products={products}
        customerId={selectedDeal?.customerId || lockedRefs.customerId || null}
        disabled={disabled}
        linesDisabled={linesDisabled}
        linesNote={linesNote}
        /* ⭐ ยอดที่ขอวางบิลไปอยู่ในเนื้อของบรรทัด (มติผู้ใช้ 2026-08-24) — ส่งเป็น
           node ทึบ ๆ ลงไป ตารางบรรทัดไม่ต้องรู้ว่ามันคือยอดหรืออะไร ⇒ หัวข้ออื่น
           ที่ใช้ตารางเดียวกัน (ขอเอกสารของ RD) ไม่ได้อะไรเพิ่มมา */
        detailExtra={needsQuotation ? (
          <RequestBillAmountFields
            /* ⚠️ **`key` ผูกกับใบ** — ตัวเลขที่พิมพ์ค้างเป็น state ในตัวช่อง
               (ต้องค้างไว้แม้ค่าไม่ผ่านด่าน) ⇒ เปลี่ยนใบแล้วต้อง **remount** ไม่งั้น
               ยอดของใบเก่าค้างอยู่ในช่องทั้งที่ฐานเปลี่ยนไปแล้ว · remount ตรงกับ
               กติกาของรีโปที่ห้าม sync ด้วย effect (มันกระโดดใต้มือคนที่กำลังพิมพ์) */
            key={`${value.quotationId || "no-quotation"}|${value.installmentPick?.key || "none"}`}
            value={value}
            onChange={onChange}
            baseAmount={billBase}
            disabled={disabled}
            /* ⚠️ โหมดแก้: ใบถูกล็อกไว้แล้วและไม่ได้โหลดทะเบียนมา ⇒ `pickedQuotation`
               เป็น null เสมอ · ถือว่าพร้อมเมื่อมีฐานยอดจริง ไม่ใช่เมื่อหาใบเจอ */
            ready={!!pickedQuotation || billBase > 0}
          />
        ) : null}
      />
      </div>
      )}

      {/* ── ราง PDR **อยู่ในแท็บ "รายละเอียด"** เฉพาะหัวข้อที่ประกาศ `hasPdr` ─────
          ⭐ ใช้แทนช่องรายละเอียดธรรมดา (ธง `hasPdr` มาจากทะเบียนหัวข้อ ไม่ใช่การ
          เทียบชื่อหัวข้อในฟอร์ม — มี ratchet ห้ามไว้)
          ⭐ **รวมกับ "เรื่องที่ขอ" เป็นแท็บเดียว** (มติผู้ใช้ 2026-08-09) — แบบฟอร์ม
          คือรายละเอียดของสิ่งที่ขอ ไม่ใช่คนละเรื่อง · แยกแท็บอยู่ทำให้จำนวนแท็บ
          ไม่เท่ากันระหว่างหัวข้อ และคนต้องสลับไปมาระหว่างชื่อเรื่องกับบรีฟ
          ⭐ **สองชั้นด้วยรางข้าง** (มติ "แบบ A") — 6 ส่วนที่เคยเป็นลิ้นชักซ้อนกันลงมา
          กลายเป็นรายการด้านข้างที่บอกด้วยว่าส่วนไหนกรอกไปเท่าไร ⇒ ไม่ต้องกางทุกอัน
          เพื่อตรวจว่าเหลือตรงไหน
          ⚠️ ฝั่งอ่านบนหน้ารายละเอียด (`PdrSummary`) ยังเป็นลิ้นชักอยู่ — ตามแผนของ
          ผู้ใช้จะยกไปใช้รางเดียวกันใน "ตอน B" · จนกว่าจะถึงตอนนั้นสองฝั่งต่างผังกัน
          โดยตั้งใจ ไม่ใช่หลุด */}
      {activeTab === "subject" && hasPdr && (
        <SectionRail
          sections={railSections}
          value={activeRail}
          onChange={setPdrSection}
          ariaLabel="ส่วนของแบบฟอร์ม PDR"
        >
          {/* 🐞 เดิม **ไม่ได้ส่ง `requester` เลย** — ช่อง "ผู้ร้องขอ (AE)" จึงขึ้นเส้นประ
              ค้างทุกใบตอนกรอก ทั้งที่ `pdrContext` คำนวณค่าไว้ให้แล้ว (โผล่จริงตอน
              บันทึกเสร็จเท่านั้น = อาการที่ผู้ใช้ทักมา 2026-08-09) */}
          <PdrForm
            section={activeRail}
            categories={productTypes}
            value={value.pdr || emptyPdr()}
            onChange={(pdr) => set({ pdr })}
            briefs={value.briefs || []}
            onBriefsChange={(briefs) => set({ briefs })}
            targets={value.pdrTargets || []}
            onTargetsChange={(pdrTargets) => set({ pdrTargets })}
            disabled={pdrDisabled == null ? disabled : pdrDisabled}
            people={people}
            /* ⚠️ ส่ง `pdrContext()` ทั้งก้อน ไม่แตกเป็นพร็อพรายตัว — ฝั่งหน้าแก้ PDR
               เคยลืมไป 8 ตัวแล้วช่องเติมเองกลายเป็นเส้นประทั้งแผง (ดูหัวพร็อพของ PdrForm)
               ⚠️ `scentCount` คำนวณสดจากใบสั่งขายที่เพิ่งเลือก / แถวสินค้าที่กำลังกรอก */
            context={pdrContextForForm}
            /* ⭐ ที่มาของกลิ่น (บรีฟ | ทะเบียนรายแถว) — ทะเบียนหัวข้อตัดสินจากทั้งใบ
               ฟอร์มไม่รู้จักชื่อหัวข้อ (ratchet ห้าม) */
            scentSource={requestPdrScentSource(value)}
            scents={scents}
            customerId={pdrCustomerId}
            // โหมดแก้ล็อกดีลไว้แล้วเสมอ · ฝั่งสร้างถามจากช่องดีลของฟอร์ม
            dealChosen={isEdit || !!value.dealId}
            /* ม-164 PR-4 — บรีฟ "แก้จากกลิ่น": บังคับเมื่อ SO หลักขายแก้ไขกลิ่นล้วน · กลิ่นของใบเดิมขึ้นก่อน */
            sourceRequired={briefSourceRequired(selectedSo?.lines || lockedRefs.salesOrderLines || [])}
            preferScentIds={continueScentIds}
            urgency={pdrUrgencyNow}
          />
        </SectionRail>
      )}

      {/* ── แท็บสุดท้าย: กำหนด · ความเร่งด่วน · ไฟล์ ─────────────────────── */}
      {activeTab === "due" && (
      <div className="form-grid cols-2">
        {/* ⭐ ช่องเดียวกับที่โมดัล "แก้ไข" ใช้ — ห้ามวางซ้ำที่นี่ */}
        <RequestDueUrgentFields
          value={value} onChange={onChange} disabled={disabled}
          /* ⭐ ใบ PDR: ป้ายด่วนจากระบบแทนสวิตช์ + เหตุผล (มติเจ้าของ 17/12/2026) */
          urgentAuto={pdrUrgencyNow}
          /* ป้าย/คำอธิบายมาจากทะเบียนหัวข้อ — ทะเบียนเติมค่ากลางให้ครบทุกคีย์แล้ว */
          dueLabel={copy.dueLabel}
          /* ป้าย "(บังคับ)" ของวันแรกถามตัวเดียวกับเกจ (`requestDueRequired`) — ยังไม่เลือกวิธี = ช่องยังกรอกได้แต่ยังไม่บังคับ
             (รีวิว UAT S4 รอบ 4 ข้อ 12: เกจเลิกนับแล้ว แต่ป้ายยังเขียน "(บังคับ)" ข้างช่องว่าง = จอขัดกันเอง) */
          dueRequired={requestDueRequired(value)}
          /* ⭐ รูปแบบที่มีแต่วันรับผล (ประเมินจากแบบ · S4 B-4) — ไม่มีการนัดเข้าพื้นที่ ⇒ ไม่มีวันเข้า/ช่วงเวลา
             server เขียนกระจกของวันรับผลลงคอลัมน์วันเข้าเอง (`requestNormalizeDates`) */
          hideDue={resultDateOnly}
          showTime={needsSite && !resultDateOnly}
          /* วันที่สอง (วันส่งผล) — ทะเบียนหัวข้อเป็นคนบอกว่ามีหรือไม่มี */
          resultDueLabel={copy.resultDueLabel}
          /* 🔴 ใบที่ส่งแล้วซึ่งหัวหน้า TS สลับ **ทุกพื้นที่** เป็นประเมินจากแบบ (ทรง RQ-AS-26100312 · UAT S4 T11b) —
             ไม่มีการเข้าพื้นที่แล้ว ⇒ คำอธิบายที่พูดถึงวันเข้า/การรับปากวันเข้า (ทั้งของเราและค่าตั้งต้นของคอมโพเนนต์)
             ขัดกับป้าย "จากแบบ" ของรายการพื้นที่ข้างบน ⇒ ไม่วาดคำอธิบายใต้วันรับผล (`false` — `undefined` = ค่าตั้งต้น)
             · คำอธิบายใต้วันเข้าพื้นที่ของใบแบบนี้ **วาดประโยคบอกว่าวันไม่ถูกใช้** แทนการไม่วาด (มติ sales-q3 · ดูพร็อพถัดไป)
             ⚠️ ป้ายมีเฉพาะใบที่ส่งแล้ว (`methodTag` ใส่โดยหน้าคำร้อง) · ร่าง/ใบที่ยังมีพื้นที่ลงหน้างาน = คำเดิม
             ⭐ คำใบ้ของฟอร์มวันเดียว (จากแบบ) พูดถึงอนาคต "…หลังรับเรื่อง" ⇒ จริงเฉพาะก่อนรับเรื่อง (`awaitingAck`) —
                รับเรื่องแล้วหัวหน้ารับปากวันไปแล้ว ประโยคค้างจะบอกว่ายังไม่มีวัน (UAT S4 รอบ 4 ข้อ 10) ⇒ ไม่วาด (`false`) */
          resultDueHint={resultDateOnly
            ? (awaitingAck ? "หัวหน้า TS จะแจ้งวันส่งผลจริงหลังรับเรื่อง" : false)
            : deskZonesOnly ? false : undefined}
          /* ⭐ คำใบ้ใต้วันเข้าพื้นที่ (มติเจ้าของ sales-q3 · S2b แก้หลังตรวจจอ — แทนที่ "ไม่วาดคำใบ้" ของ UAT S4 T11b):
             ใบที่ส่งแล้วซึ่งไม่มีการนัดแล้ว (`noVisitHint` · โหมดแก้ · ไม่ใช่ร่าง) = "…วันที่ที่กรอกไว้จะไม่ถูกใช้" · ที่เหลือ = ประโยคเดิม
             ⚠️ ช่องถูกซ่อนทั้งก้อนเมื่อ `hideDue` (ใบที่ยื่นเป็นจากแบบ) ⇒ คำใบ้นี้ไม่ถูกวาด ไม่ต้องทำอะไรเพิ่ม
             ⚠️ คำใบ้ใต้วันรับผลข้างบนไม่เปลี่ยน (มติข้อเดียวกัน)
             ⭐ "จะไม่ถูกใช้" ห้ามขาด — ที่ 768 เคยขึ้น "…จะไม่" / "ถูกใช้" บรรทัดล่างอ่านกลับความ (S2b แก้หลังตรวจจอ sales รอบ 27/10)
                · ประโยคเดิมไม่มีวลีนี้ ⇒ `keepPhrases` คืนสตริงเดิม */
          dueHint={needsSite ? keepPhrases(siteDueHint(noVisitHint), ["จะไม่ถูกใช้"]) : undefined}
        />

        {/* ทีมเจ้าของคำร้อง — โผล่เฉพาะคนที่อยู่หลายทีม (มติ 2026-08-11)
            คำถามเชิง "ความรับผิดชอบ" จึงอยู่ท้ายฟอร์มตามกติกาลำดับช่องข้อ 4 */}
        {/* ⚠️ โหมดแก้: **เทาไว้ให้อ่าน ไม่ซ่อน** — ย้ายใบข้ามคิวทีมเป็นงานของปุ่ม
            "มอบหมาย" ซึ่งลงเธรดและแจ้งเตือนคนที่เกี่ยวข้อง · ปล่อยให้เปลี่ยนเงียบ ๆ
            ผ่านฟอร์มแก้เมื่อไร ใบจะหายจากคิวของทีมเดิมโดยไม่มีใครรู้ */}
        <TeamPickerField
          teams={myTeams}
          /* ทีมตั้งต้น = สูตรเดียวกับ server (requestTeamFor) — ไม่ได้กดเลือก + ผูกดีลของทีมที่ตัวเองอยู่ = ทีมของดีล
             (ตรวจบัญชีสองทีม 26/11/2026: เดิมชี้ทีมหลักเสมอ ⇒ คำร้องคาดีล SV เข้าคิว ODM) */
          value={requestTeamFor(me, { requested: value.team, dealTeam: selectedDeal?.team }) || myTeams[0]}
          onChange={(team) => set({ team })}
          disabled={disabled || isEdit}
          label="ทีมเจ้าของคำร้อง"
          hint={isEdit
            ? 'ย้ายคิวทีมด้วยปุ่ม "มอบหมาย" บนแผงจัดการ — ที่นี่แก้ไม่ได้'
            : "คำร้องใบนี้จะเข้าคิวของทีมที่เลือก"}
        />

      {/* ── แนบไฟล์ + กล่าวถึง (ทำงานเหมือนกล่องพิมพ์ในเธรด) ────────────────
          ⭐ **ช่องไฟล์อยู่ทุกโหมด** (มติผู้ใช้ 2026-08-08: "อยากให้แนบไฟล์ได้ตั้งแต่
          หน้าสร้างคำร้องเลย เพราะตอนนี้เหมือนต้องบันทึกก่อน") — ไฟล์เก็บใน
          `value.files` แล้วผู้เรียกอัปให้หลังได้ id (`uploadDraftFiles`) · เดิมซ่อน
          พร้อม @ ด้วยธง `deferAttachments` ทั้งที่กลไกอัปมีอยู่แล้ว
          ⚠️ @ ยังซ่อนตอนร่าง (`deferMentions`) — แจ้งเตือนออกตอนกดส่ง ไม่ใช่ตอน
          บันทึกร่าง โชว์ไว้จะเป็นช่องที่กรอกแล้วไม่เกิดอะไรในจังหวะที่คนคาดว่าเกิด */}
        {isEdit ? (
          /* ⚠️ **โหมดแก้ไม่มีช่องนี้ เพราะไฟล์แนบได้จริงอยู่แล้ว** — `PendingFiles`
             เป็นที่พักไฟล์ของ *ฝั่งสร้าง* ตอนที่ใบยังไม่มี id (ผู้เรียกอัปให้หลังบันทึก)
             · ใบที่บันทึกแล้วมี `AttachmentsPanel` ของตัวเองบนหน้ารายละเอียด ซึ่งอัป/ลบ
             ได้ทันที ⇒ วางช่องนี้ซ้ำ = ไฟล์สองที่ที่คนต้องเดาว่าอันไหนของจริง */
          <div className="form-group col-span-2">
            <span className={styles.fieldLabel}>แนบไฟล์</span>
            <small className={styles.hint}>
              แนบ/ลบไฟล์ได้ที่การ์ด &quot;ไฟล์แนบของคำร้อง&quot; ด้านล่างของหน้านี้ — ใบนี้บันทึกแล้ว
              ไฟล์จึงขึ้นทันทีโดยไม่ต้องรอกดบันทึก
            </small>
          </div>
        ) : (
        <div className="form-group col-span-2">
          <span className={styles.fieldLabel}>แนบไฟล์</span>
          {/* ⭐ ใช้ `ui/PendingFiles` ของกลาง (มติผู้ใช้ 2026-08-09: "ดูรูปแบบที่อื่น ๆ
              ใช้หน่อย") — ฟอร์มสร้างทุกที่ในระบบต้องหน้าตาเดียวกันตอนถือไฟล์รอ
              · ของเดิมเป็นกล่องเส้นประเต็มแถวเฉพาะที่นี่ ซึ่งอ่านเหมือนไฟล์เป็น
              คำถามหลักของฟอร์ม ทั้งที่มันเป็นของเสริม
              ⚠️ ไฟล์ถูกอัปหลังคำร้องถูกสร้าง (ยังไม่มี entityId ตอนกรอก) — เก็บไว้
              ใน `value.files` แล้วผู้เรียกอัปตามลำดับ (`uploadDraftFiles`) */}
          <PendingFiles
            files={(value.files || []).map(fileOfEntry)}
            onChange={(files) => set({ files: keepFileRefs(value.files, files) })}
            disabled={disabled}
            onOversize={setFileError}
          />
          {fileError && <small className="text-[var(--red)] text-[13px]">{fileError}</small>}
        </div>
        )}

        {!deferMentions && (
        <div className="form-group col-span-2">
          <span className={styles.fieldLabel}>
            <AtSign size={13} aria-hidden="true" /> กล่าวถึง (ได้รับแจ้งเตือนตอนส่ง)
          </span>
          {/* รายชื่อกรองด้วยด่านของเธรดคำร้องมาแล้วที่ server (ดู
              /api/sa/requests/mentionable) — ไม่มีชื่อคนที่เปิดคำร้องนี้ไม่ได้ */}
          {mentionPeople.length ? (
            <div className={styles.mentionPicker}>
              {mentionPeople.map((p) => {
                const on = (value.mentions || []).some((m) => m.id === p.id);
                return (
                  <button
                    key={p.id} type="button" disabled={disabled}
                    className={`chip ${on ? styles.tierChipOn : styles.tierChip}`}
                    aria-pressed={on}
                    onClick={() => toggleMention(p)}
                  >
                    {on ? "✓ " : "@"}{p.name}
                  </button>
                );
              })}
            </div>
          ) : (
            <small className={styles.hint}>ไม่มีคนที่กล่าวถึงได้ในคำร้องนี้</small>
          )}
          <small className={styles.hint}>
            กล่าวถึงได้ไม่เกิน {MAX_MENTIONS} คน — แจ้งเตือนออกตอนกดส่ง ไม่ใช่ตอนกรอก
          </small>
        </div>
        )}
      </div>
      )}

      {/* บอกว่ายังขาดอะไรอยู่ตรงนี้ที่เดียว — ฟอร์มรู้กฎของตัวเองอยู่แล้ว (ด่าน
          ตัวเดียวกับที่ server ใช้) · ก่อนหน้านี้ปุ่มแค่จางลงเงียบ ๆ ผู้ใช้ต้องเดาว่า
          ขาดช่องไหน · โทนเป็น hint ไม่ใช่แดง เพราะกรอกยังไม่จบไม่ใช่ความผิดพลาด
          ⚠️ `showBlocker=false` = ผู้เรียกวางข้อความนี้เองที่แถบปุ่ม (ติดตากว่า) —
          **ห้ามเขียนเงื่อนไขใหม่ที่นั่น** ต้องเรียก `requestFormBlocker` ตัวเดียวกัน */}
      {showBlocker && shapeError && (
        <small className={styles.hint}>ยังกรอกไม่ครบ — {shapeError}</small>
      )}
      </>
      )}
    </>
  );
}
