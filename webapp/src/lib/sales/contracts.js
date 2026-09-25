// ── สัญญาของฝ่ายขาย (mig 0278) — กติกาล้วน ไม่มี I/O ────────────────────────
//
// ⭐ มติผู้ใช้ 2026-08-20 (docs/sales-contract-plan.md) — สามข้อที่ตัดสินไปแล้ว:
//   1. ออกสัญญาได้เมื่อดีลมีใบเสนอราคาที่ **อนุมัติภายในแล้ว** (approvalStatus)
//      ไม่ต้องรอลูกค้าตอบรับ
//   2. ลงนามนอกระบบ — พิมพ์ไปเซ็นแล้วอัปโหลดไฟล์กลับ
//   3. ระบบเจนเนื้อสัญญาเองจากแม่แบบ
//
// ⚠️ ไฟล์นี้ถูก import ทั้งฝั่งจอ (ซ่อน/จางปุ่ม + บอกเหตุผล) และฝั่ง API (ปฏิเสธจริง)
//    ⇒ ห้าม import อะไรที่เป็น server-only · **ด่านต้องเป็นตัวเดียวกันสองที่**
//    บทเรียนจากโมดูลบัญชี: ด่านที่แยกสองชุดจะเพี้ยนหากันแล้วได้ปุ่มที่กดแล้ว 403 เงียบ ๆ

import { isSalesManager } from '@/lib/permissions';
import { dealTypeOf } from '@/lib/salesPlanning';
import { businessDate } from '@/lib/businessDate';
import { businessTimeKey } from '@/lib/datePeriods';
import {
  HISTORICAL_CORRECTION_PATH, HISTORICAL_UNAPPROVED_STATUSES, isHistoricalDeal, isHistoricalOrder,
} from '@/lib/sales/historicalOrders';

export const CONTRACT_KINDS = Object.freeze(['scent_design', 'manufacturing', 'service']);

export const CONTRACT_KIND_LABELS = Object.freeze({
  scent_design: 'สัญญาจ้างออกแบบกลิ่น',
  manufacturing: 'สัญญาจ้างผลิต',
  service: 'สัญญาบริการ',
});

/* ชื่อเต็มบนกระดาษ — ยาวกว่าป้ายในตารางโดยเจตนา (ป้ายสั้นไว้อ่านในลิสต์
   ชื่อเต็มไว้เป็นหัวเอกสารตามต้นฉบับที่ใช้จริง)
   ⚠️ **ต้องตรงกับ `titleTh` ของแม่แบบชนิดนั้น** — ตัวเรนเดอร์อ่านตารางนี้ก่อนเสมอ
      (`template.titleTh` เป็นแค่ทางถอย) ⇒ สองที่เขียนคนละคำเมื่อไร กระดาษจะพิมพ์คำที่
      ไม่มีใครตั้งใจ · สัญญาบริการเคยเป็น "สัญญาให้บริการ" ที่นี่ แต่แม่แบบและต้นฉบับ
      เขียน "สัญญาบริการ" — มติผู้ใช้ 2026-09-06: **ยึด "สัญญาบริการ"** · มีเทสต์ล็อกคู่ไว้แล้ว */
export const CONTRACT_KIND_DOC_TITLES = Object.freeze({
  scent_design: 'สัญญาจ้างออกแบบกลิ่นและการพัฒนาสินค้า',
  manufacturing: 'สัญญาจ้างผลิตสินค้า',
  service: 'สัญญาบริการ',
});

export const CONTRACT_KIND_DOC_TITLES_EN = Object.freeze({
  scent_design: 'SCENT DESIGN & PRODUCT DEVELOPMENT AGREEMENT',
  manufacturing: 'MANUFACTURING AGREEMENT',
  service: 'SERVICE AGREEMENT',
});

/* ── ที่มาของสัญญา (mig 0322 · มติผู้ใช้ 2026-08-30) ──────────────────────
   *"(PO ลูกค้า / อีเมล / สัญญากระดาษเก่า / หรืออาจมีอื่นๆ)"* — ผู้ใช้ตอบ "เอา" ว่าเอกสาร
   อื่นใช้แทนสัญญาได้ โดยมีเงื่อนไขว่า **ต้องผ่าน AE Sup อนุมัติ**
   ⇒ เปิดทางให้งานบริการเดินได้โดยไม่ต้องรอต้นฉบับสัญญาจ้างบริการ (ยังไม่มี) และ
     ไม่ต้องกุสัญญาปลอมขึ้นมาในระบบ */
export const CONTRACT_SOURCES = Object.freeze(['generated', 'external']);

export const CONTRACT_SOURCE_LABELS = Object.freeze({
  generated: 'ระบบเจนจากแม่แบบ',
  external: 'เอกสารภายนอกใช้แทนสัญญา',
});

/* ⭐ 'signed_quotation' เพิ่ม 22/09/2026 (mig 0374 · มติเจ้าของสำหรับใบสั่งขายย้อนหลัง) — ใบเสนอราคา
   ที่ลูกค้าเซ็นรับเป็นเอกสารผูกพันที่งานบริการเก่าใช้จริง · เปิดให้ใบ external ทุกใบ ไม่ใช่แค่ใบย้อนหลัง
   !! ลำดับและสมาชิกต้องตรงกับ CHECK `sales_contracts_external_kind` ของ 0374 (contracts.test เทียบไฟล์ SQL)
      JS ขึ้นก่อนรัน 0374 = เลือกชนิดนี้แล้วฐานตีกลับ 23514 */
export const EXTERNAL_DOC_KINDS = Object.freeze(['customer_po', 'email', 'paper_contract', 'signed_quotation', 'other']);

export const EXTERNAL_DOC_KIND_LABELS = Object.freeze({
  customer_po: 'ใบสั่งซื้อของลูกค้า (PO)',
  email: 'อีเมลยืนยันจากลูกค้า',
  paper_contract: 'สัญญากระดาษฉบับเดิม',
  signed_quotation: 'ใบเสนอราคาที่ลูกค้าเซ็น',
  other: 'เอกสารอื่น',
});

export const contractSourceOf = (contract) =>
  (CONTRACT_SOURCES.includes(contract?.source) ? contract.source : 'generated');
export const isExternalContract = (contract) => contractSourceOf(contract) === 'external';
export const externalDocKindLabel = (kind) => EXTERNAL_DOC_KIND_LABELS[kind] || '—';

/* ── เอกสารแทนสัญญาของใบสั่งขายย้อนหลัง (มติ 22/09/2026 · mig 0374) ─────────────────────────
   RPC คีย์ใบ (`create_historical_sales_order`) สร้างใบ external ร่างให้พร้อมใบสั่งขาย แล้วประทับ
   `metadata.historicalSalesOrderId` ชี้กลับ · AE Sup อนุมัติ **ที่หน้าใบสั่งขาย** ครั้งเดียว RPC อนุมัติออกเลข
   CT + เปลี่ยนใบนี้เป็น signed ในทรานแซกชันเดียวกับใบสั่งขาย · ยกเลิก/ลบใบสั่งขาย = trigger ยกเลิกใบนี้ตาม
   ⇒ ระหว่างใบสั่งขายยังไม่อนุมัติ ปุ่มของหน้าสัญญา (แก้ · ลบ · ยกเลิก · อนุมัติเอกสารแทนสัญญา) คือทางอ้อม
     ที่ทำให้ RPC อนุมัติหาใบร่างที่ชี้กลับมาไม่เจอ (historical_so_contract_state_invalid) หรือออกเลขซ้อนนอกใบ
   ⚠️ **ล็อกคิดจากใบสั่งขายที่ยังมีชีวิตเท่านั้น ไม่ใช่จาก metadata ล้วน** — ใบสั่งขายหาย/ยกเลิกแล้ว = ไม่ล็อก
      ⇒ ใบกำพร้าไม่มีวันติดล็อกค้าง (แอดมินยกเลิก/ลบเองได้เสมอ) · ผู้เรียกฝั่ง server โหลดใบสั่งขายผ่าน
      `loadLinkedHistoricalOrder` (historicalContractLock.js) · หน้าสัญญาได้ `linkedHistoricalOrder` มากับ GET */
export const isSubstituteContract = (contract) =>
  Boolean(contract?.metadata?.historicalSalesOrderId) && isExternalContract(contract);

/* ใบสั่งขายที่ส่งมาคือใบที่ใบนี้ชี้กลับจริง ยังเป็นใบย้อนหลัง และอยู่ในสถานะที่ถามมา */
function liveSubstituteDraft(contract, linkedOrder, statuses) {
  if (!isSubstituteContract(contract) || contract?.status !== 'draft') return false;
  if (!linkedOrder || linkedOrder.id !== contract.metadata.historicalSalesOrderId) return false;
  return isHistoricalOrder(linkedOrder) && statuses.includes(linkedOrder.status);
}

/** ล็อกของเอกสารแทนสัญญา — คืนข้อความไทย หรือ null (ปุ่มบนหน้าสัญญากับ API ถามตัวเดียวกัน)
 *  ล็อกเฉพาะร่างที่ใบสั่งขายย้อนหลังของมันยังไม่อนุมัติ (ร่าง · รออนุมัติ · ตีกลับ) */
export function historicalContractLockReason(contract, linkedOrder) {
  if (!liveSubstituteDraft(contract, linkedOrder, HISTORICAL_UNAPPROVED_STATUSES)) return null;
  return `เอกสารแทนสัญญาของใบสั่งขายย้อนหลัง ${linkedOrder.orderNumber || linkedOrder.id} — `
    + 'แก้ที่ฟอร์มคีย์ใบ และอนุมัติพร้อมใบที่หน้าใบสั่งขาย';
}

/* ⭐ ไฟล์ของใบล็อกเฉพาะช่วง **รอ AE Sup อนุมัติ** — AE Sup ตรวจชุดไฟล์ที่เห็นในโมดัลแล้วเลือกไฟล์ที่จะเป็น
   `signedFileId` · ชุดไฟล์ขยับใต้มือระหว่างนั้น = อนุมัติของที่ไม่ได้ดู (RPC ตรวจ p_signed_file_id ซ้ำอีกชั้น)
   ⚠️ ร่าง/ตีกลับยังแนบ-ลบได้ — ฟอร์มคีย์ใบอัปไฟล์ของใบนี้ก่อนกดส่งอนุมัติ · อยากเปลี่ยนไฟล์ตอนรออนุมัติ = ดึงกลับก่อน */
export const historicalContractFilesFrozen = (contract, linkedOrder) =>
  liveSubstituteDraft(contract, linkedOrder, ['pending_approval']);

export const HISTORICAL_CONTRACT_FILES_FROZEN_MESSAGE =
  'ไฟล์เอกสารแทนสัญญาล็อกระหว่างรอ AE Sup อนุมัติ — ดึงกลับก่อนถ้าต้องเปลี่ยนไฟล์';

/* 🔴 **ใบ external ไม่มีเอกสารของระบบให้พิมพ์** — เนื้อของมันคือไฟล์ที่แนบไว้
   ปล่อยให้เส้นพิมพ์ทำงานเมื่อไร ระบบจะเรนเดอร์ "สัญญา" จากแม่แบบด้วยช่องที่ไม่มีใคร
   ตกลงด้วย แล้ว **ตรึงลง `issuedHtml` ถาวร** (ใบ external ได้ `contractNo` จาก RPC
   ตอนอนุมัติ ⇒ ผ่านเงื่อนไขเก็บเนื้อของ route พิมพ์) — ตรงข้ามกับเหตุผลที่ mig 0322
   มีอยู่: *"ไม่ต้องกุสัญญาปลอมขึ้นมาในระบบ"* */
export const EXTERNAL_NO_DOCUMENT_NOTE = 'ใบนี้ใช้เอกสารภายนอกแทนสัญญา — ตัวเอกสารคือไฟล์ที่แนบไว้ ไม่ใช่ฉบับที่ระบบเจนจากแม่แบบ';

/* ⭐ `awaiting_approval` เพิ่ม 2026-08-31 (mig 0323) — ขั้น "รอหัวหน้ารับรอง" ของ
   สาย generated · ของเดิม SA กดบันทึกลงนามแล้วจบเลย = ไม่มีด่านที่สอง ทั้งที่
   `signed` เป็นตัวปลดล็อกของจริงหลายอย่าง
   ⚠️ สาย external ไม่มีขั้นนี้ (มติผู้ใช้) — เอกสารเซ็นมาจากข้างนอกแล้ว การกดของ
   AE Sup ที่นั่นคือด่านที่สองอยู่ในตัว ⇒ draft → signed ทีเดียว
   ⇒ **สองสายจบที่ "signed + มีคนรับรอง" เหมือนกัน** ต่างแค่จำนวนคลิก */
export const CONTRACT_STATUSES = Object.freeze(['draft', 'awaiting_signature', 'awaiting_approval', 'signed', 'revised', 'cancelled']);

/* 🪤 **สถานะที่ทะเบียนไม่มีวันแสดง** — ทะเบียนคัดเหลือ *ฉบับล่าสุดของแต่ละสาย* เท่านั้น
   (`latestContractRevisions` · mig 0280) และใบที่สถานะ `revised` ถูกแทนที่ด้วยฉบับที่
   `revisionNo` สูงกว่าในสายเดียวกัน **เสมอโดยนิยาม** ⇒ มันถูกคัดทิ้งทุกครั้ง
   ⇒ เอา `revised` ไปเป็นตัวเลือกตัวกรอง = ตัวเลือกที่กดแล้วได้ศูนย์แถวตลอดกาล
     ซึ่งอ่านเหมือน "ไม่มีข้อมูล" ทั้งที่คือ "หน้านี้แสดงของแบบนั้นไม่ได้"
   ⚠️ ฉบับเก่ายัง **เปิดดูได้** จากลิงก์สายฉบับบนหน้ารายละเอียด — ไม่ได้หายไปจากระบบ */
export const CONTRACT_LIST_STATUSES = Object.freeze(
  CONTRACT_STATUSES.filter((status) => status !== 'revised'),
);

export const CONTRACT_STATUS_LABELS = Object.freeze({
  draft: 'ร่าง',
  awaiting_signature: 'รอลงนาม',
  awaiting_approval: 'รอหัวหน้ารับรอง',
  signed: 'ลงนามแล้ว',
  revised: 'ออกฉบับแก้ไขแล้ว',
  cancelled: 'ยกเลิก',
});

// ชื่อโทนของ <StatusBadge> ไม่ใช่ค่าสี (กติกาเดียวกับ SCENT_STATUS_TONES)
export const CONTRACT_STATUS_TONES = Object.freeze({
  draft: 'muted',
  awaiting_signature: 'warning',
  // โทนคนละตัวกับ "รอลงนาม" โดยตั้งใจ — สองขั้นนี้รอคนละคนทำคนละเรื่อง
  awaiting_approval: 'info',
  signed: 'success',
  revised: 'muted',
  cancelled: 'danger',
});

export const contractKindLabel = (kind) => CONTRACT_KIND_LABELS[kind] || 'สัญญา';
export const contractStatusLabel = (status) => CONTRACT_STATUS_LABELS[status] || status || '—';
export const contractStatusTone = (status) => CONTRACT_STATUS_TONES[status] || 'muted';
export const isContractKind = (kind) => CONTRACT_KINDS.includes(kind);

// ── เลขที่สัญญา ────────────────────────────────────────────────────────────
//
// CT-AAAA-BB-XXXXX-R (AAAA = เลขรหัสลูกค้า · BB = ชนิดสัญญา · เลขรันเดินยาวไม่ตัดรอบ)
//
// ⚠️ **ไม่ได้อยู่ในทะเบียน "มาตรฐานเอกสาร"** (DOCUMENT_STANDARD_KEYS) โดยเจตนา —
//    ทะเบียนนั้นบังคับให้มีรหัสแบบฟอร์มควบคุม (FM-xx-nn) ซึ่งสัญญายังไม่มี และการ
//    กุรหัสขึ้นเองแปลว่ามีเอกสารควบคุมปลอมโผล่ในระบบคุณภาพ · วันไหนฝ่ายเอกสารออก
//    รหัสจริงให้ ค่อยย้ายรูปแบบนี้เข้าทะเบียนแล้วให้หน้าตั้งค่าคุมแทน
/* ⭐ **มติผู้ใช้ 2026-08-31: แทรกอักษรย่อชนิดสัญญาเข้าไปในเลขที่** —
   `CT-YYMMXXXX-R` → **`CT-AA-YYMMXXXX-R`** ⇒ อ่านเลขแล้วรู้ทันทีว่าเป็นสัญญาอะไร
   โดยไม่ต้องเปิดใบ (เลขสัญญาถูกอ้างในอีเมล ใบวางบิล และบันทึกเพิ่มเติม)

   ⚠️ **SR ไม่ใช่ SV** (ผู้ใช้เลือกเอง) — `SV` เป็นรหัส**ทีมขาย** Services อยู่แล้ว
   และโผล่ในชื่อดีลทุกใบ (`SV_ลูกค้า_งาน`) ⇒ ใช้ซ้ำเมื่อไรคนอ่านเลขจะไม่แน่ใจว่า
   หมายถึงชนิดสัญญาหรือทีมที่ขาย */
export const CONTRACT_KIND_CODES = Object.freeze({
  scent_design: 'SD',
  manufacturing: 'MF',
  service: 'SR',
});

export const contractKindCode = (kind) => CONTRACT_KIND_CODES[kind] || null;

/** รูปแบบเลขที่ของสัญญาชนิดนั้น — `CT-BB-YYMM{RUNNING:4}`
 *
 * ⭐ **มติผู้ใช้ 2026-08-31 (รอบสอง): กลับมาใช้ทรงนี้ + เลขรันไม่ตัดรอบ**
 *   เคยลองทรง `CT-AAAA-BB-XXXXX` ที่มีรหัสลูกค้านำหน้าแล้วถอยกลับ — ทรงนี้สั้นกว่า
 *   และยังบอกเดือนที่ออกสัญญาได้ ซึ่งทรงที่มีรหัสลูกค้าทำไม่ได้ (ไม่มี YYMM)
 *
 * ⚠️ **YYMM ในเลขคือ "เดือนที่ออก" ไม่ใช่ตัวตัดรอบเลขรัน** (ดู `CONTRACT_NUMBER_MONTH`)
 * ⚠️ คืน `null` เมื่อชนิดไม่รู้จัก — ผู้เรียกต้องปฏิเสธ ไม่ใช่ปล่อยให้ออกเลขที่มี
 *   อักษรย่อมั่ว ๆ ซึ่งลบทิ้งไม่ได้แล้วเมื่อออกไป
 */
export function contractNumberPattern(kind) {
  const code = contractKindCode(kind);
  return code ? `CT-${code}-{YY}{MM}{RUNNING:4}` : null;
}

/* ⚠️ **เคาน์เตอร์เป็นบ่อเดียวทั้งบริษัท** (มติผู้ใช้ 2026-08-31: "นับรวมทั้งบริษัท") —
   ทั้งรหัสลูกค้าและอักษรย่อชนิดเปลี่ยนแค่ *หน้าตาเลข* ไม่ได้แยกสายเลขรัน
   ⇒ `CT-0121-SR-00042` แปลว่าเป็นสัญญาใบที่ 42 **ของบริษัท** ไม่ใช่ของลูกค้ารายนั้น
   ⇒ **ห้ามเปลี่ยน scope เป็นรายลูกค้า/รายชนิดโดยไม่ถามก่อน** — RPC สองตัวใน SQL
   (`issue_sales_contract` · `approve_external_sales_contract`) ฮาร์ดโค้ด `'CT'` ไว้
   การแยกสายต้องมี migration แก้ทั้งคู่ ไม่ใช่แก้ฝั่ง JS อย่างเดียว */
export const CONTRACT_NUMBER_SCOPE = 'CT';

/* ⭐ **เลขรันเดินยาว ไม่ตัดรอบเดือน** (มติผู้ใช้ 2026-08-31: "XXXX รันเรื่อยๆ")
   🔴 **นี่คือจุดที่คนอ่านโค้ดพลาดง่ายที่สุดของเลขชุดนี้** — เลขมี `YYMM` อยู่ในตัว
   แต่ `YYMM` นั้นมาจาก **prefix** (เดือนที่ออกใบ) ส่วนตัวตัดรอบของเลขรันคือ
   **คีย์ `month` ของ `entity_number_counters`** ซึ่งเป็นคนละค่ากันสิ้นเชิง
   ⇒ ตั้ง `'-'` = ตัวนับไม่มีวันตัดรอบ · ผลคือเลขเดินต่อข้ามเดือน:
     `CT-SR-26080001` → (เดือนถัดไป) `CT-SR-26090002` ไม่ใช่ย้อนกลับเป็น 0001
   ⚠️ แพตเทิร์น `'-'` ไม่ใช่ท่าที่คิดขึ้นใหม่ — AR กับ FG บนฐานใช้อยู่แล้ว

   🪤 ตัวนับของเลขยุคก่อนคือ (CT, '2608') ส่วนของชุดนี้คือ (CT, '-') — **คนละแถวกัน**
   ⇒ ชุดใหม่เริ่มที่ 0001 · ไม่ชนกับเลขเก่าเพราะ `CT-26080001` (ยุคแรก ไม่มีอักษรย่อ)
     คนละสตริงกับ `CT-SR-26080001`
   🪤 กิ่ง seed ของ RPC ใช้ `LIKE p_prefix || '%'` ซึ่งผูกกับเดือน ⇒ ถ้าแถวตัวนับ
     (CT, '-') หายไป มันจะ seed จากเลขของ *เดือนปัจจุบัน* เท่านั้นแล้วนับซ้ำ ·
     กิ่งนั้นทำงานเฉพาะตอนแถวหาย ซึ่ง trigger ของ mig 0241 กันไว้ไม่ให้ลบอยู่แล้ว

   ⚠️ **เพดาน 9,999 ใบตลอดอายุระบบ** (ไม่ใช่ต่อเดือนแล้ว) — เกินแล้ว RPC โยน
     `contract_monthly_sequence_exhausted` · ปัจจุบันมีสัญญา 4 ใบ จึงยังห่างมาก
     แต่วันที่ใกล้ ให้ขยายเป็น 5 หลัก **ในเลขชุดใหม่** ไม่ใช่แก้ความกว้างของชุดเดิม */
export const CONTRACT_NUMBER_MONTH = '-';

// ── ประเภทดีล/สายธุรกิจ → ชนิดสัญญาที่ออกได้ ──────────────────────────────
//
// มติผู้ใช้ 2026-08-20 (ตอบคำถาม "เฉพาะดีล SCENT ครอบคลุมแค่ไหน"):
//   ออกแบบกลิ่น = ดีล SCENT · จ้างผลิต = NPD/RE-ORDER สาย PRODUCT
//   บริการ      = NPD/RE-ORDER สาย SERVICE
//
// ⚠️ **สายธุรกิจอ่านจากดีลอย่างเดียว** — ดีลถือสายของตัวเองตั้งแต่ mig 0275 (มติผู้ใช้ 2026-08-20)
//    เดิมดีลที่ยังไม่ระบุตกไปถามโครงการที่ผูกอยู่ · งวด P3b-1 ยุบโครงการ (16/11/2026) ถอดทางถอยนั้น —
//    ตรวจ prod แล้ว 610 ดีลที่ผูกโครงการ `projects.line === sales_deals.line` ทุกใบ ⇒ คำตอบเท่าเดิมทุกดีล
// ⚠️ NULL คือ "ยังไม่ระบุ" ที่ถูกต้อง ไม่ใช่ข้อผิดพลาด ⇒ ดีลที่ยังไม่มีสายจะออกได้แค่
//    สัญญาออกแบบกลิ่น (ซึ่งไม่ต้องใช้สาย) · **ห้ามเดาสายให้เอง**
const SCENT_TYPES = new Set(['SCENT']);
const DELIVERY_TYPES = new Set(['NPD', 'RE-ORDER']);

export const contractBusinessLine = (deal) => deal?.line || null;

/* ── ชนิดสัญญาที่โมดัลออกสัญญาเลือกให้ (รีวิวผู้ใช้ 25/09 "สัญญา ไม่ default เลือก") ──────────
   ⭐ **เหลือแผ่นที่กดได้แผ่นเดียว = เลือกให้เลย** (ไม่ใช่การเดา — มันคือตัวเลือกเดียวจริง ๆ) · ถามซ้ำทุกครั้งที่ชุด
      แผ่นที่กดได้เปลี่ยน ไม่ใช่ครั้งเดียวตอนโหลด
   🐞 ของเดิมเลือกให้ตอนโหลดเฉพาะชนิดที่ **มีแม่แบบ** ⇒ ใบสายสินค้า NPD/RE-ORDER (105 ใบ ณ 25/09) ออกได้ชนิดเดียว
      คือ "จ้างผลิต" ซึ่งไม่มีแม่แบบ → ไม่ถูกเลือก · กด "เอกสารภายนอกใช้แทนสัญญา" แล้วแผ่นกดได้ แต่ก็ยังว่าง
   ⚠️ ค่าที่เลือกไว้ซึ่งแผ่นของมันกลายเป็นกดไม่ได้ (สลับที่มากลับเป็น "เจนจากแม่แบบ") ต้องหลุด — ปุ่มสร้างกันไว้แล้ว
      แต่แผ่นที่ดูเหมือนเลือกอยู่ทั้งที่กดไม่ได้คือจอที่โกหก
   ⚠️ ไม่แตะ "ที่มาของสัญญา" — เอกสารภายนอกเป็นการตัดสินใจของคนเสมอ (ดู ContractCreateModal) */
export function autoContractKind(enabledKinds = [], current = '') {
  const enabled = (enabledKinds || []).filter(Boolean);
  if (current && enabled.includes(current)) return current;
  return enabled.length === 1 ? enabled[0] : '';
}

export function contractKindsForDeal(deal) {
  const type = dealTypeOf(deal);
  const line = contractBusinessLine(deal);
  const kinds = [];
  if (SCENT_TYPES.has(type)) kinds.push('scent_design');
  if (DELIVERY_TYPES.has(type)) {
    if (line === 'PRODUCT') kinds.push('manufacturing');
    if (line === 'SERVICE') kinds.push('service');
  }
  return kinds;
}

// ใบเสนอราคาที่ "ปลดล็อกสัญญา" ได้ — อนุมัติภายในแล้ว และใบยังมีผลอยู่
// ⚠️ ใบที่ถูกยกเลิก/ปฏิเสธไม่นับ แม้จะเคยอนุมัติมาก่อน: มันคือใบที่ตายแล้ว
//    การอ้างมันบนสัญญาเท่ากับอ้างราคาที่ไม่มีใครถืออยู่
const DEAD_QUOTE_STATUSES = new Set(['cancelled', 'rejected']);

export function approvedQuotationsForContract(quotations = []) {
  return (quotations || []).filter((q) => q?.approvalStatus === 'approved' && !DEAD_QUOTE_STATUSES.has(q?.status));
}

// ── ด่านออกสัญญา ────────────────────────────────────────────────────────────
// คืน { ok, reason } — `reason` เป็นข้อความไทยที่เอาไปโชว์ใต้ปุ่มได้ตรง ๆ
// (ปุ่มจางที่ไม่บอกเหตุผล = คนเดินมาถามผู้ดูแลทีละคน — กติกาเดียวกับการ์ดระบบที่ปิดอยู่)
export function contractEligibility({ kind, deal, quotations = [] } = {}) {
  if (!deal) return { ok: false, reason: 'ไม่พบดีลของสัญญานี้' };
  const approved = approvedQuotationsForContract(quotations);
  /* ⭐ ดีลของใบสั่งขายย้อนหลัง (mig 0360) ไม่มีใบเสนอราคาโดยธรรมชาติ (ขายนอกระบบ) ⇒ ข้ามด่านนี้
     · ด่านชนิด/สายข้างล่างยังเดินเหมือนเดิม (RE-ORDER + SERVICE ⇒ ออกได้แค่ `service`)
     · "ต้องเป็นเอกสารแทนสัญญา" บังคับที่ POST /contracts (รู้ `source` ที่นั่น) */
  if (!approved.length && !isHistoricalDeal(deal)) {
    return { ok: false, reason: 'ออกสัญญาได้หลังใบเสนอราคาของดีลนี้ผ่านการอนุมัติแล้ว' };
  }
  const allowed = contractKindsForDeal(deal);
  if (!allowed.length) {
    const type = dealTypeOf(deal) || 'ไม่ระบุ';
    const line = contractBusinessLine(deal);
    if (DELIVERY_TYPES.has(type) && !line) {
      return { ok: false, reason: 'ดีลนี้ยังไม่ระบุสายธุรกิจ — เลือกสายสินค้า/บริการที่ดีลก่อน' };
    }
    return { ok: false, reason: `ดีลประเภท ${type} ยังไม่มีชนิดสัญญาที่ออกได้` };
  }
  if (kind && !allowed.includes(kind)) {
    return {
      ok: false,
      reason: `${contractKindLabel(kind)}ออกกับดีลนี้ไม่ได้ — ออกได้เฉพาะ ${allowed.map(contractKindLabel).join(' · ')}`,
    };
  }
  return { ok: true, reason: null, kinds: allowed, quotations: approved };
}

// ── สถานะ → ทำอะไรได้บ้าง ───────────────────────────────────────────────────
// จุดเดียวที่ตอบว่า "ปุ่มไหนขึ้น" ทั้งหน้าจอและ API — แยกสองชุดเมื่อไรได้ปุ่มที่กดแล้ว
// ระบบปฏิเสธ (หรือแย่กว่า: ปุ่มที่ไม่ขึ้นทั้งที่ทำได้)
export const isContractEditable = (contract) => contract?.status === 'draft';
/* ⚠️ **ออกเลขแบบเจนได้เฉพาะสาย generated** — ใบ external ออกเลขตอน AE Sup อนุมัติ
   ผ่าน RPC คนละตัว (`approve_external_sales_contract`) เพราะมันจบที่ `signed` ไม่ใช่
   `awaiting_signature` · ปล่อยให้ปุ่ม "ออกสัญญา" ขึ้นบนใบ external เมื่อไร คนจะกดแล้ว
   ได้ใบที่ค้างอยู่สถานะ "รอลงนาม" ซึ่งไม่มีปุ่มไหนพาออกมาเลย */
export const canIssueContract = (contract) =>
  contract?.status === 'draft' && !isExternalContract(contract);
export const canSignContract = (contract) =>
  contract?.status === 'awaiting_signature' && !isExternalContract(contract);

/* ── ขั้น "หัวหน้ารับรองการลงนาม" (mig 0323 · มติผู้ใช้ 2026-08-31) ──────────
   *"ต้องมีขั้น Approve จาก AE sup ด้วย ไม่งั้นไปทำงานต่อไม่ได้"*
   🔴 **ด่านเดียวกับอนุมัติเอกสารภายนอก และห้ามยืม `canEditSalesPlanning`** — เหตุผล
   เดียวกันเป๊ะ: `/sign` ที่อยู่ก่อนหน้าใช้ cap นั้น ซึ่ง AE/AC ผ่านหมด ⇒ ถ้าขั้นนี้
   ใช้ตัวเดียวกัน คนที่กดลงนามก็กดรับรองตัวเองได้ = ด่านที่สองไม่มีอยู่จริง */
export const canApproveSignedContract = (contract) => contract?.status === 'awaiting_approval';

export function signedApproveError(contract, user) {
  if (!contract) return 'ไม่พบสัญญา';
  if (!canApproveExternalContract(user)) return 'รับรองการลงนามได้เฉพาะ AE Supervisor';
  if (contract.status === 'signed') return 'ใบนี้ถูกรับรองไปแล้ว';
  if (contract.status === 'awaiting_signature') return 'ยังไม่ได้บันทึกการลงนาม — ฝ่ายขายต้องแนบไฟล์ฉบับลงนามก่อน';
  if (contract.status !== 'awaiting_approval') return 'ใบนี้ยังไม่เข้าขั้นรับรองการลงนาม';
  /* ฐานบังคับไว้อีกชั้นด้วย CHECK `sales_contracts_awaiting_approval_signed` —
     ตรวจซ้ำที่นี่เพื่อให้ผู้ใช้ได้ข้อความไทย ไม่ใช่ 23514 ดิบ ๆ */
  if (!contract.signedFileId) return 'ใบนี้ยังไม่มีไฟล์ฉบับลงนามแนบอยู่';
  if (!contract.signedDate) return 'ใบนี้ยังไม่มีวันที่ลงนาม';
  return null;
}

/** ปุ่มรับรองควรโผล่ไหม — เจ้าของขั้นเห็นเสมอ แล้วบอกเหตุตอนกด (GatedAction) */
export const showSignedApprove = (contract, user) =>
  contract?.status === 'awaiting_approval' && canApproveExternalContract(user);

/** สัญญาใบนี้ "ใช้งานได้" แล้วหรือยัง — จุดเดียวที่ปลายน้ำควรถาม
 *  ⚠️ ยังเท่ากับ `status === 'signed'` เป๊ะ ๆ เพราะ mig 0323 บังคับที่ฐานแล้วว่า
 *  signed ต้องมีคนรับรอง ⇒ ของที่เคยเช็ค `status === 'signed'` ไม่ต้องแก้สักจุด
 *  มีตัวนี้ไว้เพื่อให้ **ความหมาย** อยู่ที่เดียว ถ้าวันหนึ่งเงื่อนไขซับซ้อนขึ้น */
export const contractInForce = (contract) => contract?.status === 'signed';
/* ⚠️ ยกเลิกได้ถึงขั้น "รอหัวหน้ารับรอง" ด้วย — ใบที่ลงนามผิดฉบับต้องมีทางออก
   ก่อนที่มันจะกลายเป็นสัญญาที่ใช้งานได้
   ⭐ ใบที่ signed แล้ว **ไม่ใช่ทางนี้** — เป็นสิทธิ์ของผู้อนุมัติ (`signedCancelError` ข้างล่าง · มติ 24/09/2026)
      ตัวนี้คือสิทธิ์ของทุกคนที่แก้สัญญาได้ ⇒ ห้ามเติม 'signed' ลงลิสต์นี้ (AE/AC จะยกเลิกสัญญาที่มีผลแล้วได้) */
export const canCancelContract = (contract) => ['draft', 'awaiting_signature', 'awaiting_approval'].includes(contract?.status);

/* ══════════════════════════════════════════════════════════════════════════
   ยกเลิกสัญญาที่ลงนามแล้ว — สิทธิ์ของผู้อนุมัติ (มติเจ้าของ 24/09/2026)
   ══════════════════════════════════════════════════════════════════════════
   *"ย้อน/ยกเลิก ให้สิทธิกับผู้ที่สามารถกดอนุมัติ"* ⇒ คนที่ทำให้สัญญาเป็น signed ได้ (`canApproveExternalContract`
   = admin · CD · CM · AE Sup — ด่านเดียวกับรับรองการลงนาม/อนุมัติเอกสารแทนสัญญา) ยกเลิกใบที่ลงนามแล้วได้ **ทุกชนิด**
   · เพิ่มสิทธิ์อย่างเดียว — ทางยกเลิกเดิมของร่าง/รอลงนาม/รอรับรอง (`canCancelContract`) ไม่ขยับ
   · ต้องมีเหตุผล · บันทึกเพิ่มเติมที่ยังไม่ยกเลิกถูกยกเลิกตามด้วยเหตุ "สัญญาแม่ … ถูกยกเลิก"
   · ⭐ **งานบริการหยุดตั้งแต่วันที่ยกเลิก** (มติเจ้าของ ทับคำแนะนำ "ผ่านถึงสิ้นวัน") — นัดวันนั้นที่ยังไม่ปิดงานติดด่านด้วย
     (`contractCoverageOn` ใน serviceContractLink.js) · วันยกเลิกคือวันจบจริงของทะเบียนต่อสัญญา (`contractEndDate`)
   ⚠️ `approvedAt` **ไม่ถูกล้างตอนยกเลิก** และ 0323 บังคับให้ทุกใบที่เคย signed มีค่า ⇒ `cancelled + approvedAt`
      แปลว่า "เคยมีผล" ได้แน่นอน — ด่านเข้าไซต์ใช้แยกนัดที่อยู่ในช่วงมีผล (ใบส่งงานเก่าต้องไม่กลายเป็นงดบริการย้อนหลัง)
      ออกจากใบที่ไม่เคยมีผลเลย (ยกเลิกตอนร่าง/รอลงนาม = ไม่ครอบวันไหนทั้งนั้น) */

/** ใบนี้เคยมีผลแล้วถูกยกเลิก — ต้องมีทั้งคนรับรอง (`approvedAt`) และเวลายกเลิกที่อ่านออก */
export function contractCancelledAfterSigning(contract) {
  if (contract?.status !== 'cancelled' || !contract?.approvedAt || !contract?.cancelledAt) return false;
  return !Number.isNaN(new Date(contract.cancelledAt).getTime());
}

/** วันที่ยกเลิก (YYYY-MM-DD) ตามนาฬิกาไทย — วันแรกที่งานบริการหยุด · ไม่ใช่ใบที่ยกเลิกหลังลงนาม = null
 *  ⚠️ ห้ามตัด `slice(0, 10)` จาก timestamptz เอง — ยกเลิกช่วงตี 0–7 จะได้วันที่ของเมื่อวาน */
export const contractCancelDate = (contract) =>
  (contractCancelledAfterSigning(contract) ? businessDate(contract.cancelledAt) : null);

/** จุดเวลาที่ยกเลิก `'YYYY-MM-DD HH:MM'` ตามนาฬิกาไทย — ไว้เทียบกับเวลาปิดงานจริงของนัด (`visitClosedAtKey`)
 *  ⭐ นัดวันยกเลิกผ่านด่านได้เฉพาะที่ **ปิดงานก่อนจุดนี้** (รีวิว 25/09 · มติเจ้าของ 24/09 "วันยกเลิกคือวันจบจริง")
 *  ⚠️ วันกับเวลาต้องมาจากนาฬิกาไทยทั้งคู่ — ตารางนัดเก็บ date + time เป็นเวลาไทยล้วน (mig 0187/0188) */
export function contractCancelMoment(contract) {
  const date = contractCancelDate(contract);
  return date ? `${date} ${businessTimeKey(contract.cancelledAt)}` : null;
}

/** วันจบจริงของสัญญา — วันหมดอายุ หรือวันที่ยกเลิกถ้ามาก่อน (ทะเบียนต่อสัญญานับถอยหลังจากตัวนี้)
 *  ⚠️ ใบอื่นทุกสถานะคืนวันหมดอายุเหมือนที่ทะเบียนอ่านมาตลอด — เปลี่ยนเฉพาะใบที่ยกเลิกหลังลงนาม */
export function contractEndDate(contract) {
  const raw = String(contract?.expiryDate || '').trim();
  const expiry = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
  const cancelled = contractCancelDate(contract);
  if (!cancelled) return expiry;
  return expiry && expiry < cancelled ? expiry : cancelled;
}

/* เอกสารแทนสัญญาที่ใบสั่งขายย้อนหลังของมันยังมีชีวิต — ยกเลิกที่ใบสั่งขาย (trigger 0374 ยกเลิกเอกสารตามเอง)
   ⚠️ ใบกำพร้า (ใบสั่งขายหาย/ยกเลิกแล้ว แต่ใบอื่นยังผูกอยู่เลยค้าง signed) ยกเลิกที่นี่ได้ */
function substituteOwnerLive(contract, linkedOrder) {
  if (!isSubstituteContract(contract)) return false;
  if (!linkedOrder || linkedOrder.id !== contract.metadata.historicalSalesOrderId) return false;
  return isHistoricalOrder(linkedOrder) && linkedOrder.status !== 'cancelled';
}

/** ปุ่ม "ยกเลิกสัญญาที่ลงนามแล้ว" ควรโผล่ไหม — ผู้อนุมัติเห็นเสมอบนใบที่ลงนามแล้ว แล้วบอกเหตุตอนกด */
export const showSignedCancel = (contract, user) =>
  contract?.status === 'signed' && canApproveExternalContract(user);

/** ด่านเดียวที่ทั้งปุ่มบนจอและ API ใช้ — คืนข้อความไทยเมื่อทำไม่ได้ หรือ null เมื่อผ่าน
 *  ⚠️ `linkedOrder` = ใบสั่งขายย้อนหลังที่เอกสารแทนสัญญาชี้กลับ · ไม่ส่งมาก็อ่าน `linkedHistoricalOrder` ที่ GET แนบมา */
export function signedCancelError(contract, user, { linkedOrder } = {}) {
  if (!contract) return 'ไม่พบสัญญา';
  if (!canApproveExternalContract(user)) return 'ยกเลิกสัญญาที่ลงนามแล้วได้เฉพาะ AE Supervisor (ผู้อนุมัติสัญญา)';
  if (contract.status !== 'signed') return 'ทางนี้ยกเลิกได้เฉพาะสัญญาที่ลงนามแล้ว';
  const owner = linkedOrder === undefined ? contract.linkedHistoricalOrder : linkedOrder;
  if (substituteOwnerLive(contract, owner)) {
    return `เอกสารแทนสัญญาเป็นของใบสั่งขายย้อนหลัง ${owner.orderNumber || owner.id} — ${HISTORICAL_CORRECTION_PATH}`;
  }
  return null;
}

/** ผลที่ต้องบอกในโมดัลยืนยัน — **ข้อเท็จจริงของใบนี้** ไม่ใช่คำอธิบายปุ่ม (กติกา approval-confirm-modals)
 *  @param linkedServiceOrders ใบสั่งขายที่ยังผูกสัญญานี้ (ไม่นับใบยกเลิก/ใบที่ถูก Rev. แทน) · @param liveAddenda จำนวนบันทึกเพิ่มเติมที่จะยกเลิกตาม */
export function signedCancelEffects({ contract = null, linkedOrder, linkedServiceOrders = [], liveAddenda = 0 } = {}) {
  const number = contract?.contractNo || 'ใบนี้';
  const orders = Array.isArray(linkedServiceOrders) ? linkedServiceOrders : [];
  const names = orders.map((order) => order.orderNumber || order.id).join(', ');
  const owner = linkedOrder === undefined ? contract?.linkedHistoricalOrder : linkedOrder;
  const orphanSubstitute = isSubstituteContract(contract) && !substituteOwnerLive(contract, owner);
  return [
    `สัญญา ${number} เปลี่ยนเป็น “ยกเลิก” วันนี้ และผูกกับใบสั่งขายไม่ได้อีก`,
    orders.length
      ? `ใบสั่งขายที่ผูกสัญญานี้ ${orders.length} ใบ (${names}): นัดบริการตั้งแต่วันนี้ที่ยังไม่ปิดงานติดด่านสัญญา — `
        + 'รอบใหม่เกิดเป็นร่าง · ใบส่งงานของนัดที่ขึ้นตารางแล้วตัดโซนเป็น “งดบริการ” จนกว่าจะผูกสัญญาฉบับใหม่ที่หน้าใบสั่งขาย'
      : 'ไม่มีใบสั่งขายผูกสัญญานี้อยู่ — ไม่มีนัดบริการได้รับผล',
    orders.length ? 'นัดก่อนวันนี้และนัดที่ปิดงานแล้วไม่เปลี่ยน · ถอนเครื่อง/สำรวจพื้นที่ยังทำได้' : null,
    orders.length
      ? 'ใบสั่งขายไม่ถูกแก้ — สถานะ งวด เงิน และ Actual ไม่เปลี่ยน · ลูกค้าเลิกจ้างจริงให้ยกเลิกใบสั่งขายแยกที่หน้าใบสั่งขาย'
      : null,
    orders.length ? 'ทะเบียนต่อสัญญาถือว่าสัญญาจบวันนี้' : null,
    liveAddenda > 0 ? `บันทึกเพิ่มเติม ${liveAddenda} ฉบับที่แนบท้ายสัญญานี้ถูกยกเลิกตาม` : null,
    isExternalContract(contract)
      ? 'ไฟล์เอกสารที่แนบยังเปิดดูได้ · เลขที่ไม่นำกลับมาใช้'
      : 'เลขที่ไม่นำกลับมาใช้ · พิมพ์ซ้ำมีลายน้ำ “ยกเลิก”',
    orphanSubstitute
      ? 'เอกสารนี้แทนสัญญาของใบสั่งขายย้อนหลัง — ใบย้อนหลังที่ยังผูกอยู่แก้ได้ทางเดียวคือยกเลิกใบแล้วคีย์ใหม่'
      : (isHistoricalDeal(contract?.deal)
        ? 'ออกเอกสารแทนสัญญาบริการฉบับใหม่ที่ดีลเดิม แล้วผูกที่หน้าใบสั่งขาย'
        : 'ออกสัญญาฉบับใหม่ได้เมื่อดีลมีใบเสนอราคาที่อนุมัติอยู่ แล้วผูกที่หน้าใบสั่งขาย'),
  ].filter(Boolean);
}
/* ลบได้ตราบใดที่ยังเป็นร่าง (มติผู้ใช้ 2026-08-21: "ถ้าร่างให้ลบได้ จนกว่าจะกดออกสัญญา")
   ร่างไม่มีทางมีเลขที่อยู่แล้ว — เงื่อนไขเลขที่คงไว้เป็นเข็มขัดนิรภัยของข้อมูลเก่า */
export const canDeleteContract = (contract) => contract?.status === 'draft' && !contract?.contractNo;

/* ── ฉบับแก้ไข (Rev.) — กติกาเดียวกับใบเสนอราคา ────────────────────────────
   ใบที่ออกเลขแล้วแก้เนื้อไม่ได้ ต้องออก **แถวใหม่** ที่ถือเลขฐานเดิม เลขฉบับถัดไป
   (CT-YYMMXXXX-1) แล้วใบเดิมกลายเป็น `revised` = อ่านอย่างเดียว

   ⚠️ **ใบที่ลงนามแล้วออก Rev. ไม่ได้** — ตัวสัญญาข้อ 3.2 เขียนไว้เองว่าการแก้ไข
   เพิ่มเติมต้องทำเป็นลายลักษณ์อักษรและลงนามทั้งสองฝ่าย ⇒ ของแบบนั้นคือ "บันทึก
   เพิ่มเติมสัญญา" (เอกสารคนละใบ) ไม่ใช่การออกฉบับแก้ไขทับของเดิม */
export const canReviseContract = (contract) => contract?.status === 'awaiting_signature';

export function contractReviseBlockReason(contract) {
  if (canReviseContract(contract)) return null;
  if (contract?.status === 'draft') return 'ใบนี้ยังเป็นร่าง — แก้ในใบได้เลย ไม่ต้องออกฉบับแก้ไข';
  /* เลิกทั้งฉบับ = ผู้อนุมัติกด "ยกเลิกสัญญาที่ลงนามแล้ว" (มติ 24/09/2026) — ยังไม่ใช่ออก Rev. ทับของเดิม */
  if (contract?.status === 'signed') {
    return 'สัญญาที่ลงนามแล้วต้องทำบันทึกเพิ่มเติมสัญญา ไม่ใช่ออกฉบับแก้ไข (ข้อ 3.2) · เลิกทั้งฉบับให้ AE Supervisor ยกเลิกสัญญา';
  }
  if (contract?.status === 'revised') return 'ใบนี้ถูกแทนที่ด้วยฉบับแก้ไขแล้ว — ออก Rev. ต่อที่ฉบับล่าสุด';
  return 'ใบที่ยกเลิกแล้วออกฉบับแก้ไขไม่ได้';
}

// เลขฐานของสายฉบับ — ใบเก่าที่ยังไม่มี baseNumber ใช้เลขที่ของตัวเองเป็นฐาน
export const contractRevisionKey = (contract) =>
  contract?.baseNumber || contract?.contractNo || contract?.id || '';

const revisionNo = (contract) => (Number.isFinite(Number(contract?.revisionNo)) ? Number(contract.revisionNo) : 0);
const revisionTime = (contract) => {
  const value = Date.parse(contract?.createdAt || contract?.updatedAt || '');
  return Number.isFinite(value) ? value : 0;
};

/* เหลือเฉพาะฉบับล่าสุดของแต่ละสาย — ทะเบียนต้องไม่โชว์ฉบับเก่าปนกับฉบับปัจจุบัน
   (แพตเทิร์นเดียวกับ latestQuotationRevisions ของใบเสนอราคา) */
export function latestContractRevisions(contracts = []) {
  const latest = new Map();
  for (const contract of contracts) {
    const key = contractRevisionKey(contract);
    const current = latest.get(key);
    if (!current
      || revisionNo(contract) > revisionNo(current)
      || (revisionNo(contract) === revisionNo(current) && revisionTime(contract) > revisionTime(current))) {
      latest.set(key, contract);
    }
  }
  return [...latest.values()].sort((a, b) => revisionTime(b) - revisionTime(a));
}

/** ใบที่รอมือใคร — ใช้ทั้งป้ายตัวเลขบนเมนูและตัวกรอง "ที่ต้องทำ" ในลิสต์
 *
 *  **สองเลนของใบเดียวกัน** เหมือนใบสั่งขาย:
 *    เลนเจ้าของ   → ร่างที่ยังไม่ออกเลข · ใบที่ออกแล้วรอเก็บฉบับลงนามกลับมา
 *    เลนผู้รับรอง → `awaiting_approval` ซึ่งรอ **AE Supervisor** เท่านั้น (mig 0323)
 *
 *  🐞 เดิมมีแต่เลนเจ้าของ ⇒ ขั้น "รอหัวหน้ารับรอง" ไม่เคยโผล่ในตัวกรอง "ที่ต้องทำ"
 *     และเมนูสัญญาก็ไม่เคยมีป้ายเลย (ตรวจ 2026-09-02) · ใบที่ค้างตรงนั้นบล็อกงาน
 *     ทั้งเส้น เพราะสัญญาต้อง `signed` ก่อนถึงจะปลดด่าน "จ่ายก่อนบริการ" ได้
 *  ⚠️ ต้องส่ง `user` เข้ามา ไม่ใช่แค่ `userId` — เลนผู้รับรองเป็นเรื่องของ **บทบาท**
 *     ไม่ใช่ความเป็นเจ้าของใบ (ด่านเดียวกับปุ่ม: `canApproveExternalContract`)
 *
 *  🐞 **สายเอกสารภายนอกไม่มีคิวเลยทั้งเส้น** (แก้ 2026-09-02) — สายนั้นเดิน
 *     `draft → signed` ทีเดียว ไม่เคยแตะ `awaiting_approval` ⇒ เลนผู้รับรองด้านบน
 *     ไม่เคยยิงกับมัน · ส่วนเลนเจ้าของก็ถือใบไว้ตลอด แม้หลังแนบไฟล์ครบแล้ว
 *     ⇒ คนที่กดอนุมัติได้จริง (AE Supervisor) ไม่มีทางรู้ว่ามีใบรออยู่ นอกจากมีคนไปบอก
 *
 *  ⭐ **ใบ external ร่างสลับเลนตอนแนบไฟล์** — ก่อนแนบเป็นงานของเจ้าของ (ไปเอาเอกสาร
 *     จากลูกค้ามาแนบ) หลังแนบเป็นงานของ AE Sup (อ่านแล้วอนุมัติ) · ผู้เรียกต้องบอกมา
 *     ผ่าน `externalDocReady` เพราะแถวในฐานไม่มีคอลัมน์ที่ตอบได้ (ดู `markExternalDocReady`)
 *     ⚠️ ไม่ส่งมา = ถือว่า **ยังไม่แนบ** ⇒ ใบตกอยู่เลนเจ้าของเหมือนเดิม ไม่ใช่ไปโผล่
 *        ในป้ายของ AE Sup ด้วยใบที่เขายังกดไม่ได้
 *
 *  ⭐ **เอกสารแทนสัญญาของใบสั่งขายย้อนหลังที่ยังเป็นร่าง ไม่อยู่คิวไหนของสัญญาเลย** (0374) — งานของมัน
 *     คืองานของคิวใบสั่งขาย (ผู้คีย์ส่งอนุมัติ · AE Sup อนุมัติพร้อมใบ) · ปล่อยไว้ = ใบที่แนบไฟล์แล้วโผล่ในป้าย
 *     สัญญาของ AE Sup ซ้ำกับป้ายใบสั่งขาย ทั้งที่ปุ่มอนุมัติบนหน้าสัญญาถูกล็อก · ตัดจาก metadata ล้วน
 *     (ตัวนับไม่ต้องโหลดใบสั่งขาย) — ใบกำพร้าไม่มีจริง: ยกเลิก/ลบใบสั่งขาย = trigger ยกเลิกใบนี้ตาม
 */
export function isContractWaitingOnMe(contract, { userId = '', user = null, externalDocReady = false } = {}) {
  if (!contract) return false;
  if (contract.status === 'draft' && isSubstituteContract(contract)) return false;
  if (contract.status === 'awaiting_approval') return canApproveExternalContract(user);
  if (isExternalContract(contract) && contract.status === 'draft' && externalDocReady) {
    return canApproveExternalContract(user);
  }
  const me = userId || user?.id || '';
  if (!me) return false;
  const mine = contract.ownerId === me || contract.createdBy === me;
  if (!mine) return false;
  return contract.status === 'draft' || contract.status === 'awaiting_signature';
}

/* เกินกี่วันถือว่า "ต้องโทรตาม" — **เลขนี้อยู่ที่เดียว** อยู่ติดกับตัววัดที่ใช้มัน
   ⚠️ เคยมีสี่สำเนา (การ์ดสรุปทะเบียน · ป้ายบนหน้ารายละเอียด · ราง · และ *ตัวหนังสือ*
      บนป้ายการ์ด) ⇒ แก้เลขที่เดียวแล้วอีกสามที่โกหกทันที · ทุกที่เทียบด้วย `>` เท่ากันหมด
   ผู้ใช้: หน้าทะเบียน (การ์ดสรุป + ป้าย) · หน้ารายละเอียด (ป้ายเตือน) · ราง · ตัวเตือนกระดิ่ง */
export const SIGNATURE_LATE_DAYS = 14;

// จำนวนวันที่ใบค้างอยู่ในขั้น "รอลงนาม" — ตัวเลขที่ฝ่ายขายใช้ตามงานจริง
export function daysAwaitingSignature(contract, now = new Date()) {
  if (contract?.status !== 'awaiting_signature' || !contract?.issuedAt) return null;
  const issued = new Date(contract.issuedAt);
  if (Number.isNaN(issued.getTime())) return null;
  return Math.max(0, Math.floor((now - issued) / 86400000));
}

/* ⭐ **ตัวตัดสิน "รอลงนามเกินเกณฑ์" ตัวเดียว** (ตรวจตัวเลข L2 · 26/10) — การ์ด "ค้างเกิน 14 วัน" · ตัวกรองของทะเบียน ·
   ราง · ป้ายบนหน้าใบ · กระดิ่ง เรียกตัวนี้ทั้งหมด (เดิมสี่ที่เขียน `> SIGNATURE_LATE_DAYS` เอง)
   ⚠️ `>` ไม่ใช่ `>=` — เท่าเกณฑ์พอดียังไม่สาย (ล็อกด้วยเทสต์) */
export function isSignatureLate(contract, now = new Date()) {
  return (daysAwaitingSignature(contract, now) ?? 0) > SIGNATURE_LATE_DAYS;
}

/* ── ตัวกรองของทะเบียนสัญญา (/sa/contracts) — ตรวจตัวเลข L2 (26/10) ─────────────────────────────────────────
   🐞 การ์ด "ค้างเกิน 14 วัน · n" กดไม่ได้ และตารางไม่มีมิติ "เกินเกณฑ์" ⇒ เห็นเลขแต่เรียก n ใบนั้นขึ้นจอไม่ได้
      (ตัวเลือกที่ใกล้สุดคือสถานะ = รอลงนาม ซึ่งได้ทุกใบที่รอ)
   ⭐ ตารางกับการ์ดใช้ตัวตัดสินตัวเดียว (`contractPassesListFilters`) · การ์ดทั้งสี่ตั้งตัวกรองทั้งชุด (`CONTRACT_CARD_PICKS` ·
      แทนที่ ไม่ใช่เติม · ล้างคำค้น/สถานะ/ชนิด/ที่มา/"รอฉันลงมือ") ⇒ เลขบนการ์ด = แถวหลังกด (เทสต์ล็อกไว้)
      · การ์ดอื่นของแถบกดได้ด้วย (ทั้งหมด · รอลงนาม · ลงนามแล้ว) — ไม่ให้การ์ดเดียวในแถบเป็นของแปลก */
export const EMPTY_CONTRACT_FILTERS = Object.freeze({
  query: '', status: Object.freeze([]), kind: Object.freeze([]), source: Object.freeze([]),
  waitingOnMe: false, late: false,
});

/** การ์ดบนแถบ → ตัวกรองชุดใหม่ทั้งชุด · total = ทุกใบ (rows.length) · awaiting/signed = สถานะเดียว · late = รอลงนามเกินเกณฑ์ */
export const CONTRACT_CARD_PICKS = Object.freeze({
  total: EMPTY_CONTRACT_FILTERS,
  awaiting: Object.freeze({ ...EMPTY_CONTRACT_FILTERS, status: Object.freeze(['awaiting_signature']) }),
  late: Object.freeze({ ...EMPTY_CONTRACT_FILTERS, late: true }),
  signed: Object.freeze({ ...EMPTY_CONTRACT_FILTERS, status: Object.freeze(['signed']) }),
});

/** ตัวกรองที่ใช้อยู่ตรงกับการ์ดนี้ทุกมิติไหม (aria-pressed · กดซ้ำ = ล้าง) */
export function contractPickActive(filters, pick) {
  const f = { ...EMPTY_CONTRACT_FILTERS, ...(filters || {}) };
  const same = (a = [], b = []) => a.length === b.length && a.every((value) => b.includes(value));
  return String(f.query || '').trim() === String(pick.query || '')
    && same(f.status, pick.status) && same(f.kind, pick.kind) && same(f.source, pick.source)
    && !!f.waitingOnMe === !!pick.waitingOnMe && !!f.late === !!pick.late;
}

/**
 * แถวนี้ผ่านตัวกรองของทะเบียนไหม — ลำดับและเงื่อนไขเดียวกับที่ตารางใช้ (หน้าเรียกตัวนี้ตรง ๆ)
 * @param filters { query, status[], kind[], source[], waitingOnMe, late } — ว่าง = ไม่กรองมิตินั้น
 * @param now     เวลาอ้างอิงของมิติ late (ฉีดได้ในเทสต์)
 */
export function contractPassesListFilters(row, filters = EMPTY_CONTRACT_FILTERS, { now = new Date() } = {}) {
  const f = { ...EMPTY_CONTRACT_FILTERS, ...(filters || {}) };
  if (f.waitingOnMe && !row?._waitingOnMe) return false;
  if (f.late && !isSignatureLate(row, now)) return false;
  if (f.status.length && !f.status.includes(row?.status)) return false;
  if (f.kind.length && !f.kind.includes(row?.kind)) return false;
  if (f.source.length && !f.source.includes(contractSourceOf(row))) return false;
  const q = String(f.query || '').trim().toLowerCase();
  if (!q) return true;
  /* ⭐ `externalRef` = เลขที่อ้างอิงของเอกสารภายนอกที่ใช้แทนสัญญา (mig 0322 ·
     PO / อีเมล / สัญญาเก่า) — ใบพวกนี้ **ไม่มีเลขที่สัญญาของเรา** ให้ค้น
     ⇒ ไม่ใส่ในชุดค้น = ใบภายนอกทั้งกองหาไม่เจอด้วยเลขเดียวที่มันมี */
  return [row?.contractNo, row?.customerName, row?.deal?.title, row?.ownerName, row?.externalRef]
    .some((value) => (value || '').toLowerCase().includes(q));
}

/* ══════════════════════════════════════════════════════════════════════════
   อนุมัติให้ "เอกสารภายนอก" ใช้แทนสัญญา (mig 0322 · มติผู้ใช้ 2026-08-30)
   ══════════════════════════════════════════════════════════════════════════

   🔴 **ด่านนี้ต้องเป็นของ AE Supervisor เท่านั้น — ห้ามลอก `canEditSalesPlanning`**
   route `/contracts/[id]/sign` ที่มีอยู่ใช้ `canEditSalesPlanning` ซึ่ง **AE กับ AC ผ่านหมด**
   ซึ่งถูกสำหรับการ *บันทึกว่าเซ็นแล้ว* (งานธุรการของใบที่ผ่านขั้นตอนมาครบ) แต่ผิดสำหรับ
   ใบนี้ เพราะการกดนี้คือการ **ตัดสินว่าเอกสารที่ไม่ใช่สัญญาผูกพันพอที่จะเดินงานได้**
   ซึ่งปลดล็อกด่าน "จ่ายก่อนบริการ" ของทั้งเส้น ⇒ AE กดเองได้เมื่อไร ด่านทั้งเฟสรั่ว
   ⚠️ กับดักจริง: ถ้าเขียนตามความเคยชินจะได้ปุ่มที่ AE กดผ่าน และ **เทสต์เดิมจับไม่ได้เลย**
   เพราะไม่มีเทสต์ไหนล็อกด่านของ route นี้ไว้ (มีแล้วในไฟล์เทสต์ของโมดูลนี้)

   ⚠️ ไม่ใช้ `isSuperuser` เดี่ยว ๆ เป็นด่าน (บทเรียน `canConfirmPayment`) — admin ผ่าน
   เพราะเป็น superuser ของทั้งระบบ (#1501) ไม่ใช่เพราะเป็น "หัวหน้าฝ่ายขายอีกคน"
   ⭐ ผังตำแหน่ง 2026-09-24: "AE Supervisor" = ผู้มีอำนาจตัดสินของฝ่ายขาย (CD · CM · AE Sup) ·
      AC Supervisor ไม่ได้ (เห็นทุกทีมแต่ไม่อนุมัติ) */
export const canApproveExternalContract = (user) => isSalesManager(user?.role);

/** ด่านเดียวที่ทั้งปุ่มบนจอและ API ใช้ร่วมกัน — คืนข้อความไทยเมื่อทำไม่ได้ หรือ null เมื่อผ่าน
 *
 * ⭐ **บังคับวันมีผล/วันสิ้นสุดตอนอนุมัติ** (ต่างจากใบ generated ที่กรอกทีหลังได้) —
 *   ใบ external คือสิ่งเดียวที่บอกได้ว่า "สัญญานี้ครอบช่วงไหน" และ `paidThrough` กับ
 *   ทะเบียนต่อสัญญา 90 วันอ่านสองค่านี้ตรง ๆ ⇒ ปล่อยว่าง = ใบที่ปลดล็อกงานได้แต่
 *   ตอบไม่ได้ว่าปลดถึงเมื่อไร
 * ⭐ **บังคับไฟล์แนบ** — "เอกสารภายนอกใช้แทนสัญญา" โดยไม่มีเอกสารแนบ คือคำพูดลอย ๆ
 */
/* 🔴 **ด่านของ "เปิดขั้น" แยกจากด่านของ "กดยืนยัน"** (แก้ 2026-09-02)
   🐞 ของเดิมมีด่านเดียว แล้วปุ่มบนการ์ดจัดการเอาด่านนั้นมาปิดตัวเอง ⇒ **เดดล็อก**:
      ปุ่มถูกปิดเพราะ "ยังไม่ระบุวันที่เริ่มมีผล" แต่ช่องกรอกวันอยู่ใน **โมดัลที่ปุ่มนั้น
      เป็นคนเปิด** ⇒ AE Supervisor กดอนุมัติเอกสารแทนสัญญาไม่ได้เลยสักใบ ตั้งแต่ #1529
      (ยืนยันกับฐาน: ไม่มีใบ external ที่ status = 'signed' สักใบ)
   ⇒ ตัวนี้ตอบ "เปิดฟอร์มได้ไหม" — เฉพาะสิ่งที่รู้ได้ **ก่อน** กรอกฟอร์ม
     (สิทธิ์ · ที่มาของใบ · สถานะ · ชนิดเอกสาร · มีไฟล์แนบแล้วหรือยัง)
   ⚠️ ต้องเป็น **คำนำหน้าแท้** ของด่านกดยืนยัน — `externalApproveError` เรียกตัวนี้ก่อน
      เสมอ ⇒ ปุ่มเปิดได้ = ผ่านด่านชั้นแรกครบแล้วจริง ไม่ใช่ด่านคนละชุดที่ขัดกันได้ */
/* ⚠️ `payload.linkedOrder` = ใบสั่งขายย้อนหลังที่ใบนี้ชี้กลับ (ถ้ามี) — ล็อกมาก่อนทุกด่าน: ใบที่ต้องอนุมัติพร้อม
   ใบสั่งขายห้ามออกเลขทางนี้ · ไม่ส่งมาก็อ่าน `contract.linkedHistoricalOrder` ที่ GET ของหน้าสัญญาแนบมา
   route approve-external โหลดเองแล้วตีกลับ 409 ก่อนถึงตัวนี้อยู่แล้ว */
export function externalApproveOpenError(contract, user, payload = {}) {
  if (!contract) return 'ไม่พบสัญญา';
  const lock = historicalContractLockReason(contract, payload.linkedOrder ?? contract.linkedHistoricalOrder);
  if (lock) return lock;
  if (!canApproveExternalContract(user)) {
    return 'อนุมัติเอกสารแทนสัญญาได้เฉพาะ AE Supervisor';
  }
  if (!isExternalContract(contract)) {
    return 'ใบนี้เป็นสัญญาที่ระบบเจนจากแม่แบบ — ใช้ขั้นออกสัญญาและลงนามตามปกติ';
  }
  if (contract.status === 'signed') return 'เอกสารของใบนี้ถูกอนุมัติไปแล้ว';
  if (contract.status === 'cancelled') return 'ใบนี้ถูกยกเลิกแล้ว';
  if (contract.status !== 'draft') return 'อนุมัติได้เฉพาะใบที่ยังเป็นร่าง';
  if (!contract.externalDocKind) return 'ยังไม่ได้ระบุว่าใช้เอกสารชนิดไหนแทนสัญญา';
  if (!payload.signedFileId) return 'แนบไฟล์เอกสารที่ใช้แทนสัญญาก่อน แล้วจึงกดอนุมัติได้';
  return null;
}

export function externalApproveError(contract, user, payload = {}) {
  const openError = externalApproveOpenError(contract, user, payload);
  if (openError) return openError;
  /* ── ต่อจากนี้คือค่าที่กรอกใน **โมดัล** — ปุ่มที่เปิดโมดัลห้ามเอาด่านชุดนี้มาปิดตัวเอง ── */
  if (!payload.effectiveDate) return 'ระบุวันที่เริ่มมีผลก่อนอนุมัติ';
  if (!payload.expiryDate) return 'ระบุวันที่สิ้นสุดก่อนอนุมัติ';
  if (payload.effectiveDate > payload.expiryDate) {
    return 'วันที่เริ่มมีผลต้องไม่เกินวันที่สิ้นสุด';
  }
  return null;
}

/** ปุ่ม "อนุมัติเอกสารแทนสัญญา" ควรโผล่ไหม — แยกจากด่านกดได้ตามกติกา GatedAction
 *  (คนที่เป็นเจ้าของขั้นต้องเห็นปุ่มเสมอแล้วบอกเหตุตอนกด ไม่ใช่ปุ่มหายเงียบ ๆ)
 *  ⚠️ เอกสารแทนสัญญาของใบสั่งขายย้อนหลังที่ยังไม่อนุมัติ **ซ่อน** ไม่ใช่จาง — ขั้นนี้ไม่ได้อยู่บนหน้าสัญญา
 *     (อนุมัติพร้อมใบที่หน้าใบสั่งขาย) · หน้าสัญญาขึ้นประกาศล็อกพร้อมลิงก์ไปใบสั่งขายแทน */
export const showExternalApprove = (contract, user, linkedOrder = contract?.linkedHistoricalOrder) =>
  isExternalContract(contract)
  && contract?.status === 'draft'
  && canApproveExternalContract(user)
  && !historicalContractLockReason(contract, linkedOrder);
