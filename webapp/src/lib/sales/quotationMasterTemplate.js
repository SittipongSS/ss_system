import { fmtDate, fmtNumber, fmtTaxId } from '@/lib/format';
import { exciseDeclaredRetailText } from '@/lib/excise/exciseCharge';
import { branchValue } from '@/lib/master/thaiAddress';
import { DEFAULT_SALE_UNIT, saleUnitLabel } from '@/lib/master/units';
import { DOCUMENT_FORMS, documentFormLine } from '@/lib/documentBrand';
import { headerText, money } from '@/lib/documents/documentShell';
import { positionTitle } from '@/lib/documents/positionTitles';
import { resolveCompanyBlock } from '@/lib/companyProfile';
import { paymentScheduleRows } from '@/lib/sales/paymentPlan';
import { lineNoteFor } from '@/lib/sales/quoteLines';
import { packFactorOf, packLineUnit } from '@/lib/sales/linePacks';
import { hasPackColumn, linePackQty } from '@/lib/sales/linePackView';
import { INCLUDED_VAT_LABEL, PRE_VAT_LABEL, dealTypeOf, vatIncludedOf } from '@/lib/salesPlanning';
import { isExciseOrder } from '@/lib/sales/historicalOrders';
import {
  DEFAULT_NUMBERING_PATTERNS,
  formatDocumentNumber,
  formatDocumentStandardEffectiveDate,
  resolveDocumentAccentKey,
} from '@/lib/documentStandards';

export const QUOTATION_MASTER_TEMPLATE_VERSIONS = Object.freeze([
  { id: 'v1', label: 'V1', templateVersion: 'quotation-balanced-controlled-v1' },
  { id: 'v2', label: 'V2', templateVersion: 'quotation-balanced-controlled-v2' },
  { id: 'v3', label: 'V3', templateVersion: 'quotation-balanced-controlled-v3' },
  // V4 = หน้าตาแบบ V2 (accent น้อยสุด) แต่เปลี่ยนกติกาแบ่งหน้าตามมติผู้ใช้ 2026-07-20:
  // รายการสินค้าเติมให้เต็มหน้าก่อนค่อยตัด (ไม่เกลี่ยสองหน้าแบบ V1–V3) และ
  // เงื่อนไขชำระ/หมายเหตุ/ลงชื่อ เป็นกลุ่มเดียวชิดล่างเอกสาร
  { id: 'v4', label: 'V4', templateVersion: 'quotation-balanced-controlled-v4' },
]);
// V4 เป็นค่าตั้งต้นตั้งแต่ 2026-07-20 — quotePrint.js (ตัวพิมพ์จริง) ใช้กติกาแบ่งหน้า
// ชุดเดียวกันแล้ว preview จึงต้องตรงกับของจริง ไม่งั้นดูตัวอย่างแล้วพิมพ์ออกมาคนละแบบ
export const DEFAULT_QUOTATION_MASTER_VARIANT = 'v4';
export const QUOTATION_MASTER_TEMPLATE_VERSION = QUOTATION_MASTER_TEMPLATE_VERSIONS
  .find((item) => item.id === DEFAULT_QUOTATION_MASTER_VARIANT).templateVersion;

export const QUOTATION_PREVIEW_SCENARIOS = Object.freeze([
  { id: 'compact', label: 'แบบย่อ', description: '1 รายการ ชำระครั้งเดียว ไม่มีส่วนลด' },
  { id: 'standard', label: 'มาตรฐาน', description: '4 รายการ มีส่วนลดและแบ่งชำระ 2 งวด' },
  { id: 'dense', label: 'ตารางแน่น', description: 'รายการเต็มหน้าและข้อความหลายบรรทัด' },
  { id: 'multipage', label: 'หลายหน้า', description: 'ทดสอบหัวตาราง Footer และเลขหน้าต่อเนื่อง' },
  { id: 'long-content', label: 'ข้อความยาว', description: 'ชื่อลูกค้า ที่อยู่ เงื่อนไข และหมายเหตุยาว' },
  { id: 'installments', label: '4 งวด', description: 'ทดสอบ trigger, due rule และยอดรวมทุกงวด' },
  // ตัวอย่างของใบที่มีเลขแพ็ค (docs/qt-pack-column.md) — ทรงที่แคบที่สุด: คอลัมน์แพ็ค + คอลัมน์ส่วนลดรายบรรทัด
  { id: 'packs', label: 'แพ็ค/เดือน', description: 'หมวด 02-001 / 02-037 · คอลัมน์ “แพ็ค/เดือน” · มีส่วนลดรายบรรทัด' },
]);

export const QUOTATION_PREVIEW_STATES = Object.freeze([
  { id: 'draft', label: 'ฉบับร่าง' },
  { id: 'approved', label: 'อนุมัติแล้ว' },
  { id: 'cancelled', label: 'ยกเลิก' },
]);

const DEFAULT_STANDARD = Object.freeze({
  formCode: 'FM-SA-01',
  revision: '00',
  effectiveDate: '08/05/2568',
  titleTh: 'ใบเสนอราคา',
  titleEn: 'QUOTATION',
  accentKey: 'terracotta',
  numberingPattern: DEFAULT_NUMBERING_PATTERNS.quotation,
});

const DEFAULT_SALES_ORDER_STANDARD = Object.freeze({
  formCode: DOCUMENT_FORMS.salesOrder.code,
  revision: DOCUMENT_FORMS.salesOrder.revision,
  effectiveDate: DOCUMENT_FORMS.salesOrder.effectiveDate,
  titleTh: 'ใบสั่งขาย',
  titleEn: DOCUMENT_FORMS.salesOrder.title,
  accentKey: 'steel',
  numberingPattern: DEFAULT_NUMBERING_PATTERNS.salesOrder,
});

// ── ภาษาของเอกสาร (IS-26080005 · มติผู้ใช้ 2026-08-12) ───────────────────────
//
// **ระดับ 1: ป้ายบนกระดาษเท่านั้น** — ป้ายทุกช่องมีคู่ไทย/อังกฤษที่นี่ที่เดียว ส่วน
// *ข้อมูล* ที่คนกรอก (ชื่อลูกค้า ที่อยู่ ชื่อสินค้า เงื่อนไขชำระ หมายเหตุ) ไม่มีคู่อังกฤษ
// — ใบที่ส่งลูกค้าต่างชาติกรอกข้อความพวกนั้นเป็นอังกฤษมาแต่ต้นอยู่แล้ว
//
// ⚠️ **หน้าจอของระบบยังเป็นไทยล้วน** ตารางนี้แปลเฉพาะสิ่งที่พิมพ์ออกไปหาลูกค้า
// คนใช้ระบบเป็นคนไทยทั้งหมด (มติผู้ใช้) — ห้ามลากพจนานุกรมนี้ไปใช้กับ UI
//
// ⚠️ **ค่าฝั่ง th ต้องตรงกับข้อความเดิมทุกตัวอักษร** — ใบภาษาไทยคือใบเดิมทุกใบใน
// ระบบ เปลี่ยนคำที่นี่แม้คำเดียวคือเปลี่ยนหน้าตาเอกสารของทุกคนพร้อมกัน
export const QUOTATION_DOC_LANGUAGES = Object.freeze(['th', 'en']);
export const DEFAULT_QUOTATION_DOC_LANGUAGE = 'th';

// ค่านอกลิสต์ (ใบเก่าก่อน mig 0238 · ข้อมูลเพี้ยน) ตกไปเป็นไทย = พฤติกรรมเดิม
export function docLanguageOf(value) {
  return QUOTATION_DOC_LANGUAGES.includes(value) ? value : DEFAULT_QUOTATION_DOC_LANGUAGE;
}

// คู่ไทย/อังกฤษของทุกป้ายบนเอกสาร — คีย์เดียว ค่าเป็นคู่ ไม่ใช่พจนานุกรมสองก้อนแยกกัน
// (สองก้อนแยกกันคือรูปแบบที่ทำให้ฝั่งหนึ่งขาดคีย์แล้วไม่มีใครรู้จนเอกสารพิมพ์ออกมาว่าง)
const DOC_LABEL_PAIRS = Object.freeze({
  // หัวเอกสาร
  number: ['เลขที่', 'No.'],
  issueDate: ['วันที่', 'Date'],
  validUntil: ['ยืนราคาถึง', 'Valid Until'],
  companyTaxId: ['เลขประจำตัวผู้เสียภาษี', 'Tax ID'],
  companyPhone: ['โทร', 'Tel.'],
  companyLine: ['Line', 'Line'],
  // กล่องคู่สัญญา + ข้อมูลอ้างอิง
  customer: ['ผู้ซื้อ', 'CUSTOMER'],
  reference: ['ข้อมูลอ้างอิง', 'REFERENCE'],
  customerTaxId: ['เลขผู้เสียภาษี', 'Tax ID'],
  shippingAddress: ['ที่อยู่จัดส่ง', 'Shipping Address'],
  contact: ['ผู้ติดต่อ', 'Contact'],
  projectCode: ['เลขที่โครงการ', 'Project No.'],
  project: ['โครงการ', 'Project'],
  projectType: ['ประเภทโครงการ', 'Project Type'],
  salesOwner: ['ผู้เสนอราคา', 'Quoted By'],
  phone: ['โทร', 'Tel.'],
  referenceNote: ['เอกสารอ้างอิง', 'Reference'],
  // ตารางรายการ
  lineNo: ['ลำดับ', 'No.'],
  lineDescription: ['รายละเอียดสินค้า / บริการ', 'Description'],
  /* คอลัมน์ของใบที่มีบรรทัดมีเลขแพ็ค (มติเจ้าของ 08/10 · docs/qt-pack-column.md) — อยู่ระหว่างรายละเอียดกับจำนวน
     ⚠️ คำไทยต้องเท่ากับ PACK_COLUMN_LABEL ของจอ (lib/sales/linePackView.js) — เทสต์ของตัวพิมพ์ยึดไว้ */
  packQty: ['แพ็ค/เดือน', 'Pack/Month'],
  qty: ['จำนวน', 'Qty'],
  unit: ['หน่วย', 'Unit'],
  unitPrice: ['ราคา/หน่วย', 'Unit Price'],
  lineDiscount: ['ส่วนลด', 'Discount'],
  amount: ['จำนวนเงิน', 'Amount'],
  itemsContinued: ['รายการสินค้าและบริการต่อ', 'Items continued'],
  // สรุปยอด
  totalsAria: ['สรุปยอด', 'Summary'],
  subtotal: ['รวมสินค้า / บริการ', 'Subtotal'],
  discountLine: ['หัก ส่วนลด', 'Less Discount'],
  afterDiscount: ['ยอดหลังหักส่วนลด', 'Net After Discount'],
  vat: ['ภาษีมูลค่าเพิ่ม', 'VAT'],
  grandTotal: ['ยอดรวมทั้งสิ้น', 'Grand Total'],
  // ใบ "รวม VAT แล้ว" — สองแถวใต้ยอดรวมทั้งสิ้น (มติเจ้าของ 03/12/2026) · คำไทยตัวเดียวกับจอ (salesPlanning.js)
  preVat: [PRE_VAT_LABEL, 'Amount before VAT'],
  vatIncluded: [INCLUDED_VAT_LABEL, 'VAT 7% (included)'],
  currency: ['บาท', 'THB'],
  // งวดชำระ + เงื่อนไข
  paymentSchedule: ['งวดชำระเงิน', 'PAYMENT SCHEDULE'],
  // หัวข้อของก้อนที่ตัดข้ามหน้า — คนอ่านต้องรู้ว่าตาราง/หมายเหตุนี้ต่อจากหน้าก่อน
  paymentScheduleContinued: ['งวดชำระเงิน (ต่อ)', 'PAYMENT SCHEDULE (cont.)'],
  remarksContinued: ['หมายเหตุ (ต่อ)', 'REMARKS (cont.)'],
  // แถวเดียวที่ระบบสร้างเองเมื่อใบไม่ได้แบ่งงวด (paymentScheduleRows) — ป้าย ไม่ใช่
  // ข้อความที่คนกรอก จึงต้องแปล · ชื่องวดที่คนตั้งเองยังพิมพ์ตามที่พิมพ์ไว้
  fullPayment: ['ชำระเต็มจำนวน', 'Full payment'],
  installmentDetail: ['รายละเอียด', 'Description'],
  paymentMethod: ['วิธีชำระเงิน', 'PAYMENT METHOD'],
  paymentTerms: ['เงื่อนไขการชำระเงิน', 'PAYMENT TERMS'],
  remarks: ['หมายเหตุ', 'REMARKS'],
  paymentDetails: ['รายละเอียดการชำระเงิน', 'PAYMENT DETAILS'],
  documentAcceptance: ['การยืนยันเอกสาร', 'DOCUMENT ACCEPTANCE'],
  // ช่องลงนาม
  signaturesAria: ['ส่วนลงนาม', 'Signatures'],
  signHere: ['ลงชื่อ', 'Signature'],
  signDateBlank: ['วันที่ ______ / ______ / ______', 'Date ______ / ______ / ______'],
  esignature: ['ลายเซ็นอิเล็กทรอนิกส์', 'Electronic Signature'],
  signatureOf: ['ลายเซ็น', 'Signature of'],
  preparedBy: ['ผู้จัดทำ', 'Prepared By'],
  preparedByRole: ['พนักงานขาย', 'Sales Representative'],
  approvedBy: ['ผู้อนุมัติเสนอราคา', 'Approved By'],
  approver: ['ผู้อนุมัติ', 'Approver'],
  confirmedBy: ['ผู้ยืนยันคำสั่งซื้อ', 'Confirmed By'],
  confirmedByRole: ['ลูกค้า', 'Customer'],
  // ท้ายกระดาษ + ลายน้ำ + ชื่อเอกสารบนแถบเครื่องมือ
  page: ['หน้า', 'Page'],
  draft: ['ฉบับร่าง', 'DRAFT'],
  cancelled: ['ยกเลิก', 'CANCELLED'],
  documentLabel: ['ใบเสนอราคา', 'Quotation'],
  /* ── ป้ายของ "ใบสั่งขาย" ──────────────────────────────────────────────
     🐞 ที่มา 2026-08-27: ใบสั่งขายเลือกภาษาได้แล้ว (#1457) และแม่แบบแปลป้ายของตัวเอง
     ครบ แต่ป้ายที่ `salesOrderPrint.js` **ประกอบเองแล้วส่งผ่าน options** ข้าม L.t() ไป
     ⇒ ใบอังกฤษยังพิมพ์ไทย 13 จุด (อ้างอิง QT · ช่องลงนาม · ลายน้ำ ฯลฯ)
     ⚠️ ป้ายใหม่ของเอกสารชนิดไหนก็ตาม ต้องมาอยู่ที่นี่ ห้ามพิมพ์ไทยตายตัวในตัว print */
  soDate: ['วันที่ SO', 'SO Date'],
  soPaymentDue: ['กำหนดชำระ', 'Payment Due'],
  refQuotation: ['อ้างอิง QT', 'Quotation Ref.'],
  documentStatus: ['สถานะเอกสาร', 'Document Status'],
  projectCode: ['เลขที่โครงการ', 'Project No.'],
  projectTitle: ['โครงการ', 'Project'],
  projectType: ['ประเภทโครงการ', 'Project Type'],
  proposer: ['ผู้เสนอราคา', 'Proposed By'],
  salesTeam: ['ฝ่ายขาย', 'Sales'],
  salesManager: ['ผู้จัดการฝ่ายขาย', 'Sales Manager'],
  financeTeam: ['ฝ่ายบัญชี', 'Finance'],
  /* ⚠️ บรรทัดตำแหน่งใต้ชื่อหน่วยงานของช่องลงนาม **ไม่อยู่ที่นี่แล้ว** (มติผู้ใช้ 2026-09-22 "ชื่อ ตำแหน่ง
     ขอเป็นชื่อเต็ม") — เดิม `salesTeamRole` 'AE เจ้าของดีล' / 'Deal Owner (AE)' · `financeTeamRole`
     'ผู้ตรวจสอบ' / 'Reviewer' · ตอนนี้เป็นตำแหน่งเต็มของคนที่เซ็นจริงจาก `positionTitle`
     (lib/documents/positionTitles.js) ซึ่งเป็นอังกฤษทั้งสองภาษา */
  cancelledDocument: ['เอกสารยกเลิก', 'CANCELLED DOCUMENT'],
  // สถานะใบสั่งขายที่พิมพ์ในบล็อกอ้างอิง
  soStatusDraft: ['ฉบับร่าง', 'Draft'],
  soStatusPending: ['รออนุมัติ', 'Pending Approval'],
  soStatusApproved: ['อนุมัติแล้ว', 'Approved'],
  soStatusRejected: ['ตีกลับให้แก้ไข', 'Rejected'],
  soStatusCancelled: ['ยกเลิก', 'Cancelled'],
  // ป้ายหัวแถวในบล็อกลูกค้า — คนละตัวกับ `branch` ที่เป็น **คำนำหน้าเลข** ("สาขาที่ 00001")
  branchRow: ['สาขา', 'Branch'],
  /* ── ป้ายของ "รายละเอียดผลิตภัณฑ์" FM-SA-04 (มติผู้ใช้ 2026-09-22 "header ใช้ชื่อหัวข้อเหมือน
     ใบเสนอราคา") — หัวเอกสาร/กล่องผู้ซื้อใช้คีย์ของใบเสนอราคาตรง ๆ (number · issueDate · customer ·
     customerTaxId · branchRow · shippingAddress · contact · reference · phone) ที่นี่มีเฉพาะแถวอ้างอิง
     ที่ใบเสนอราคาไม่มี · ⚠️ ใบเสนอราคาแยกใบเสนอราคากับใบสั่งขายคนละแถว (เจ้าของสั่ง "แยกข้อ") */
  specQuotation: ['ใบเสนอราคา', 'Quotation No.'],
  specSalesOrder: ['ใบสั่งขาย', 'Sales Order No.'],
  specPoNo: ['เลขที่ PO', 'PO No.'],
  specOrderConfirmation: ['เอกสารยืนยันการสั่งซื้อ', 'Order Confirmation'],
  specDeliveryDue: ['กำหนดส่งสินค้า', 'Delivery Due'],
  // ⚠️ แถว "จำนวน" ย้ายไป Product Overview เป็น "จำนวนผลิต (Quantity)" (มติผู้ใช้ 2026-09-22) — ไม่พิมพ์ซ้ำสองที่
  // "Contact for Sales" เดิม (ส่วนท้ายกระดาษ) ย้ายขึ้นกล่องอ้างอิง = AE เจ้าของดีลของ SO
  salesContact: ['ผู้ติดต่อฝ่ายขาย', 'Sales Contact'],
  email: ['อีเมล', 'Email'],
  continuedMark: ['(ต่อ)', '(cont.)'],
  /* ช่องลงนามของ FM-SA-04 (มติผู้ใช้ 2026-09-22 "final review ต้องปรับให้เหมือน QT และ SO") — ป้ายช่อง
     = หน่วยงาน แบบใบสั่งขาย (ฝ่ายขาย · ผู้จัดการฝ่ายขาย ใช้คีย์ของใบสั่งขายตรง ๆ) · ตำแหน่งใต้ป้ายมาจาก
     `positionTitle` ของคนที่เซ็นจริง */
  specSignCoordinator: ['ผู้ประสานงานฝ่ายขาย', 'Sales Coordinator'],
  specSignCustomer: ['ลูกค้า', 'Customer'],
  // ลายน้ำ Rev ที่ถูกแทน — ใบอังกฤษต้องเป็นอังกฤษแบบ DRAFT/CANCELLED ของ QT/SO (ผลตรวจรอบสอง)
  specSupersededBy: ['ถูกแทนด้วย', 'SUPERSEDED BY'],
  specSupersededNewer: ['ถูกแทนด้วย Rev. ใหม่', 'SUPERSEDED BY A NEWER Rev.'],
  /* หัวข้อในเนื้อของ FM-SA-04 (มติผู้ใช้ 2026-09-22 "ปรับชื่อหัวข้อตามภาษาด้วย เอาใบเสนอราคาเป็นต้นแบบ") — อ่านผ่าน
     `pair()` แบบ "งวดชำระเงิน / PAYMENT SCHEDULE": ใบไทย "ไทย / ENGLISH" (อังกฤษเป็น <span> สีจาง) · ใบอังกฤษเหลืออังกฤษ
     🐞 เดิมหัวข้อเป็นอังกฤษตายตัวในตัวพิมพ์ ("Product Overview" · "Checklist Project") ⇒ ใบไทยมีหัวข้ออังกฤษล้วน
        ข้าง "ภาพประกอบรายละเอียดสินค้า" ที่เป็นไทยล้วน — สองภาษาปนกันคนละกติกาในใบเดียว
     ⚠️ **เฉพาะหัวข้อ** — ป้ายแถว/หัวคอลัมน์/สถานะในตารางยังชุดเดียวทั้งสองภาษา (มติเจ้าของ · ไม่แปลเนื้อ) */
  specOverview: ['ข้อมูลผลิตภัณฑ์', 'PRODUCT OVERVIEW'],
  specMarket: ['ตำแหน่งทางการตลาด', 'MARKET POSITIONING'],
  specFunctional: ['คุณสมบัติผลิตภัณฑ์', 'FUNCTIONAL INFORMATION'],
  specChecklist: ['รายการที่ต้องเตรียม', 'CHECKLIST'],
  specCertification: ['เอกสารที่ขอได้', 'CERTIFICATION & DOCUMENTS'],
  specIllustrations: ['ภาพประกอบรายละเอียดสินค้า', 'ILLUSTRATIONS'],
  // หัวของช่องลงนาม — ไม่มีเลขข้อ (ไม่ใช่เนื้อสเปค)
  specFinalReview: ['การตรวจสอบและอนุมัติ', 'FINAL REVIEW & APPROVAL'],
});

/* เลขสาขาบนเอกสาร — **เลขล้วนเสมอ** (มติผู้ใช้ 2026-08-27 สองรอบ)
     1. ไม่มีคำว่า "สาขาที่" นำหน้า — แถวนี้มีป้าย `สาขา` กำกับอยู่แล้ว
     2. สำนักงานใหญ่พิมพ์ '00000' ไม่แปลเป็นคำ — ช่องนี้คือช่องเลขสาขาตามแบบ
        กรมสรรพากร และการมีสองรูป (คำ กับ เลข) ในช่องเดียวกันทำให้เทียบใบกันไม่ได้
   ⇒ ไม่ต้องแยกตามภาษาของใบอีกแล้ว ใบไทยกับใบอังกฤษได้เลขชุดเดียวกัน
   ส่วนลูกค้าที่กรอกช่องสาขาเป็น *ชื่อ* ('แจ้งวัฒนะ') พิมพ์ชื่อนั้นตามเดิม */
export function quotationBranchText(branchCode) {
  return branchValue(branchCode);
}

/* ตัวอ่านป้ายของภาษาที่ใบนี้เลือก
   - `t(key)` = ป้ายเดี่ยวในภาษานั้น
   - `pair(key)` = คู่ { text, sub } สำหรับหัวข้อที่ใบไทยพิมพ์สองบรรทัดอยู่แล้ว
     (`งวดชำระเงิน / PAYMENT SCHEDULE`) — ใบอังกฤษเหลือบรรทัดเดียว ไม่ต้องมีไทยกำกับ
     เพราะคนอ่านคือลูกค้าต่างชาติ */
export function quotationDocLabels(language) {
  const index = docLanguageOf(language) === 'en' ? 1 : 0;
  const t = (key) => DOC_LABEL_PAIRS[key]?.[index] ?? '';
  return {
    language: docLanguageOf(language),
    isEnglish: index === 1,
    t,
    pair: (key) => ({
      text: t(key),
      sub: index === 0 ? `/ ${DOC_LABEL_PAIRS[key][1]}` : '',
    }),
  };
}

// วันที่/เลขรันของเอกสารตัวอย่าง — ตรึงไว้ให้พรีวิวนิ่ง (ตรงกับ 20/07/2569 บนใบ)
const PREVIEW_NUMBER_DATE = new Date('2026-07-20T12:00:00+07:00');
const PREVIEW_RUNNING_NO = 28;

// เลขที่บนเอกสารตัวอย่าง = ประกอบจากรูปแบบที่กำลังตั้งจริง — เปลี่ยนรูปแบบในหน้าตั้งค่า
// แล้วต้องเห็นเลขใหม่บนหัวใบทันที ไม่งั้นช่อง "รูปแบบเลขที่" ก็ยังเป็นช่องที่หลอกตา
function previewDocumentNumber(standard) {
  return formatDocumentNumber(standard.numberingPattern, {
    date: PREVIEW_NUMBER_DATE,
    running: PREVIEW_RUNNING_NO,
    revision: 0,
  });
}

// รูปลายเซ็นตัวอย่างสำหรับหน้า preview เท่านั้น (SVG ลายมือ จำลอง) — ใบจริงฝัง PNG จริง
// ที่ผู้อนุมัติอัปโหลด (Phase 5B) ผ่าน options.approverSignatureImage ตอนตรึง snapshot
const PREVIEW_SIGNATURE_IMAGE = "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%20320%20110'%3E%3Cpath%20d='M12%2078%20C28%2040%2040%2030%2046%2044%20C52%2058%2040%2084%2034%2086%20C28%2088%2034%2060%2054%2052%20C74%2044%2086%2066%2078%2078%20C70%2090%2064%2070%2084%2054%20C104%2038%20120%2044%20116%2062%20C112%2080%20100%2082%20104%2068%20C108%2054%20128%2044%20150%2052%20C140%2066%20132%2078%20142%2078%20C160%2078%20166%2040%20186%2034%20C206%2028%20196%2074%20190%2082%20M182%2060%20C210%2054%20236%2052%20262%2058%20C240%2062%20226%2070%20236%2072%20C256%2074%20286%2058%20306%2040'%20fill='none'%20stroke='%231a2b4a'%20stroke-width='3.2'%20stroke-linecap='round'%20stroke-linejoin='round'/%3E%3C/svg%3E";

const BASE_QUOTE = Object.freeze({
  templateVersion: QUOTATION_MASTER_TEMPLATE_VERSION,
  locale: 'th-TH',
  standard: DEFAULT_STANDARD,
  company: {
    nameTh: 'บริษัท เซนท์ แอนด์ เซนส์ แลบบอราทอรี่ จำกัด',
    nameEn: 'SCENT AND SENSE LABORATORY CO., LTD.',
    address: '88/8 ถนนตัวอย่าง แขวงตัวอย่าง เขตตัวอย่าง กรุงเทพมหานคร 10240',
    taxId: '0105560000000',
    phone: '02-000-0000',
    line: '@scentandsense',
    website: 'www.scentandsense.co.th',
  },
  document: {
    number: 'QT-26070028-0',
    issueDate: '20/07/2569',
    validUntil: '19/08/2569',
    state: 'approved',
  },
  customer: {
    name: 'บริษัท ตัวอย่าง โปรดักส์ จำกัด',
    address: '99/9 ถนนสุขุมวิท แขวงคลองตัน เขตคลองเตย กรุงเทพมหานคร 10110',
    taxId: '0105561000000',
    branch: 'สำนักงานใหญ่',
    contactName: 'คุณกานต์ชนก ตัวอย่าง',
    contactPhone: '081-000-0000',
  },
  references: {
    // ตัวอย่างต้องมีรูปเดียวกับของจริง — เอกสารแยกรหัส/ชื่อ/ประเภท คนละแถว
    projectCode: 'DL-26070038',
    projectName: 'Signature Bloom',
    dealTitle: 'ผลิตภัณฑ์น้ำหอมปรับอากาศ 2026',
    dealType: 'SCENT',
    // ผู้เสนอราคา = AE เจ้าของดีล (บล็อกอ้างอิง) · ผู้จัดทำ = คนที่ลงมือทำใบ (ช่องเซ็น)
    // ตัวอย่างตั้งเป็นคนละคนโดยตั้งใจ จะได้เห็นทันทีถ้าโค้ดเผลอเอาค่าหนึ่งไปใช้แทนอีกค่า
    salesOwner: 'กานติมา ธาดาธารกิจ',
    salesOwnerPhone: '081-234-5678', // เบอร์ผู้เสนอราคา = เบอร์เจ้าของดีล ไม่ใช่เบอร์คนทำใบ
    preparedBy: 'ณัฐวุฒิ พงษ์ไพบูลย์',
  },
  paymentMethod: 'โอนเงินเข้าบัญชีธนาคารของบริษัทตามรายละเอียดท้ายใบเสนอราคา',
  paymentTerms: 'มัดจำ 50% เมื่อยืนยันคำสั่งซื้อ และชำระส่วนที่เหลือก่อนส่งมอบสินค้า',
  remarks: 'ราคานี้รวมบรรจุภัณฑ์ตามรายละเอียดที่ระบุ ไม่รวมค่าจัดส่งนอกเขตกรุงเทพฯ',
  vatRate: 7,
  discount: { type: 'amount', value: 0 },
  installments: [{ label: 'ชำระเต็มจำนวน', percent: 100, trigger: 'เมื่อยืนยันคำสั่งซื้อ', dueRule: 'ภายใน 7 วัน', note: '' }],
  signature: {
    signerName: 'สุพิชญา ใจดี',
    // บรรทัดวันที่เหลือแค่วันที่ — ตำแหน่งย้ายไปบรรทัดใต้ชื่อช่อง (มติ 2026-09-22) ดู signers ของพรีวิว
    signerRole: '',
    signedAt: '20/07/2569 14:30',
    evidenceId: 'DSE-PREVIEW-0001',
    fingerprint: 'sha256:preview-only-not-production',
    imageDataUri: PREVIEW_SIGNATURE_IMAGE,
  },
});

const PRODUCT_NAMES = [
  'ก้านไม้หอมปรับอากาศ 100 ml',
  'สเปรย์ปรับอากาศ 250 ml',
  'น้ำหอมสำหรับผลิตภัณฑ์ดูแลผิว',
  'ค่าพัฒนากลิ่นและตัวอย่างก่อนผลิตจริง',
  'บริการออกแบบฉลากและตรวจปรู๊ฟ',
  'บรรจุภัณฑ์กล่องกระดาษพิมพ์ 4 สี',
];

// หมายเหตุใต้บรรทัดบริการของตัวอย่าง packs — ทรงเดียวกับที่ฝ่ายขายพิมพ์จริง (ขึ้นบรรทัดเองทีละข้อ)
const PREVIEW_PACK_NOTE = [
  '- บริเวณพื้นที่ชั้น 1 ล็อบบี้',
  '- 1 Package (เครื่อง OV-08 1 เครื่อง)',
  '- น้ำหอม 1 ลิตร / เดือน',
  '- ระยะเวลาสัญญา 12 เดือน',
].join('\n');

function lineAt(index, overrides = {}) {
  const qty = overrides.qty ?? (index % 4 === 3 ? 1 : (index + 1) * 120);
  const unitPrice = overrides.unitPrice ?? (index % 4 === 3 ? 25000 : 145 + ((index % 5) * 20));
  // ส่วนลดรายบรรทัดคิดแบบเดียวกับของจริง (quoteLineNet) — lineTotal ตัวอย่างจึงเป็น
  // ยอดหลังหักส่วนลด เหมือนใบจริง ไม่งั้นพรีวิวโชว์ตัวเลขที่บวกลบไม่ลง
  const discountType = ['percent', 'amount'].includes(overrides.discountType) ? overrides.discountType : null;
  const discountValue = discountType ? Number(overrides.discountValue || 0) : 0;
  /* เลขแพ็คของบรรทัดตัวอย่าง (ตัวอย่าง packs เท่านั้น) — สูตรเดียวกับของจริง: แพ็ค × จำนวน × ราคา แล้วหักส่วนลด
     ไม่ส่งมา = คูณ 1 = ตัวอย่างเดิมทุกสตางค์ · ⚠️ บรรทัด gross ต้องอยู่บรรทัดเดียว (ยามตัวอ่านเลขแพ็คยึดไฟล์นี้ไว้) */
  const pack = linePackQty({ packQty: overrides.packQty });
  const gross = roundMoney(packFactorOf(overrides.packQty) * qty * unitPrice);
  const discountAmount = discountType === 'percent'
    ? roundMoney(gross * (discountValue / 100))
    : Math.min(gross, roundMoney(discountValue));
  return {
    id: `preview-line-${index + 1}`,
    fgCode: overrides.fgCode ?? `FG-PV-${String(index + 1).padStart(3, '0')}`,
    brand: overrides.brand ?? 'SCENT AND SENSE',
    // ชื่อหมวดสินค้า (มติ 2026-09-22) — พรีวิวต้องสูงเท่าแถวจริงที่มีหมวด ไม่งั้นคาลิเบรตพลาด
    category: overrides.category ?? 'น้ำหอมปรับอากาศ',
    description: overrides.description ?? PRODUCT_NAMES[index % PRODUCT_NAMES.length],
    note: overrides.note ?? (index % 5 === 0 ? 'กลิ่น Signature Bloom · บรรจุตามมาตรฐานที่ตกลง' : ''),
    qty,
    // บรรทัดที่มีเลขแพ็ค หน่วยข้างจำนวนคือเดือนเสมอ — กติกาเดียวกับใบจริง (packLineUnit)
    unit: packLineUnit({ packQty: overrides.packQty }, overrides.unit ?? (index % 4 === 3 ? 'งาน' : 'ชิ้น')),
    unitPrice,
    discountType,
    discountValue,
    discountAmount,
    lineTotal: roundMoney(gross - discountAmount),
    ...(pack !== null ? { packQty: pack } : {}),
  };
}

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function controlledFormLine(standard = DEFAULT_STANDARD) {
  return `${standard.formCode}: Rev. No.${standard.revision}. ${standard.effectiveDate}`;
}

// แถวมาตรฐานจาก DB (document_standard_versions) → รูปที่ preview model ใช้.
// รับได้ทั้งร่างที่ยังกรอกไม่ครบ (ช่องว่างตกไปใช้ค่าตัวอย่าง) และ null
export function previewStandardOf(standard, docType = 'quotation') {
  const fallback = docType === 'salesOrder'
    ? { ...DEFAULT_STANDARD, ...DEFAULT_SALES_ORDER_STANDARD }
    : DEFAULT_STANDARD;
  if (!standard) return { ...fallback };
  const effectiveDate = String(standard.effectiveDate || '');
  return {
    formCode: String(standard.formCode || '').trim() || fallback.formCode,
    revision: String(standard.revision || '').trim() || fallback.revision,
    // ร่างเก็บวันที่เป็น YYYY-MM-DD ส่วนเอกสารพิมพ์เป็น พ.ศ. — แปลงให้ตรงกับใบจริง
    effectiveDate: /^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)
      ? formatDocumentStandardEffectiveDate(effectiveDate)
      : (effectiveDate || fallback.effectiveDate),
    titleTh: String(standard.titleTh || '').trim() || fallback.titleTh,
    titleEn: String(standard.titleEn || '').trim() || fallback.titleEn,
    accentKey: resolveDocumentAccentKey(standard, docType),
    numberingPattern: String(standard.numberingPattern || '').trim() || fallback.numberingPattern,
  };
}

/* ── % ที่พิมพ์ในตารางงวด = ยอดของงวดนั้น ÷ ยอดใบ (มติเจ้าของ 13/11/2026) ─────────────────────────────
   🐞 ใบ "เกลี่ย % เท่ากัน" 12 งวดเก็บ % = 8.33 × 11 + 8.37 (ต้องรวมได้ 100 ตามด่านของแผน) แต่ยอดเท่ากันทุกงวด
      (paymentPlan.evenSplitCount · #2041) ⇒ กระดาษพิมพ์ 8.37% บนงวดท้ายทั้งที่ยอดเท่างวดอื่น ลูกค้าถามว่าต่างตรงไหน
   ⇒ คอลัมน์ % เป็นคำอธิบายของ "จำนวนเงิน" ข้าง ๆ — คิดจากยอดที่พิมพ์ (หน่วย 0.01% ปัดครึ่งขึ้นจากสตางค์จำนวนเต็ม)
     · แผนที่ % ลงตัว (30/30/40 · 50/50) ได้เลขเดิมทุกตัว · ตารางงวดไม่มีแถวรวม % ⇒ ไม่มีตัวเลขรวมที่ "ไม่ครบ 100" ให้เห็น
   ⚠️ แสดงผลอย่างเดียว — `paymentPlan.installments[].percent` ที่เก็บ/ลายนิ้วมืออนุมัติ/ฉบับที่ตรึงแล้วไม่ขยับ
     (payload ตรึงกิน paymentPlan ดิบ ⇒ ฉบับตรึงใหม่ของใบเดิมเกิดเฉพาะตอนเนื้อหาเปลี่ยนจริง)
   ⚠️ ยอดใบ 0/ว่าง = พิมพ์ % ที่เก็บไว้ (หารไม่ได้) */
export function printedInstallmentPercent(row, amount, total) {
  const totalC = Math.round((Number(total) || 0) * 100);
  const amountC = Math.round((Number(amount) || 0) * 100);
  if (!(totalC > 0)) return Number(row?.percent || 0);
  return Math.round((amountC * 10000) / totalC) / 100;
}

export function allocateInstallmentAmounts(total, installments = []) {
  const safeTotal = roundMoney(total);
  let allocated = 0;
  return installments.map((row, index) => {
    const isLast = index === installments.length - 1;
    const amount = isLast
      ? roundMoney(safeTotal - allocated)
      : roundMoney(safeTotal * (Number(row.percent || 0) / 100));
    allocated = roundMoney(allocated + amount);
    return { ...row, amount };
  });
}

// 🐞 IS-QT-26080226-0 (2026-08-31): ตัดหน้าเกินจริงจนเหลือที่ว่างท้ายหน้าเยอะ — ต้นเหตุคือ
// นับ "ความยาวรวมช่องว่างท้ายบรรทัด" ตรง ๆ ทั้งที่ CSS ของทุกบล็อกที่เรียกฟังก์ชันนี้เป็น
// white-space:pre-wrap ซึ่ง "แขวน" (hang) ช่องว่างท้ายบรรทัดทิ้ง ไม่กินความกว้างจริงและไม่
// บังคับตัดบรรทัดเพิ่ม ข้อความที่ก๊อปมาจากไฟล์อื่น (มักมีช่องว่างเติมท้ายบรรทัดให้ตรงคอลัมน์)
// จึงเคยถูกนับสูงเกินจริงหลายเท่า ⇒ ตัดหน้าเร็วเกินจำเป็น
function estimatedTextLines(value, charsPerLine) {
  return String(value || '')
    .split(/\r?\n/)
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.trimEnd().length / charsPerLine)), 0);
}

/* บรรทัดเล็กเหนือชื่อสินค้าบนเอกสาร: รหัส FG · แบรนด์ · หมวดสินค้า (หมวดเพิ่มตามมติผู้ใช้
   2026-09-22) — ที่เดียวที่กำหนดว่าบรรทัดนี้มีอะไร ใช้ทั้งตอนวาด (quotationMasterDocument)
   และตอนประเมินความสูงแถวด้านล่าง ⚠️ ถ้าสองฝั่งนับคนละชุด ตัวแบ่งหน้าจะประเมินแถวเตี้ย
   กว่าจริง แล้วตารางล้นขอบล่างของแผ่นเงียบ ๆ (`.sheet` เป็น overflow:hidden)
   เลขหมวด (`categoryCode`) มีเฉพาะบรรทัดเพิ่มเอง — บรรทัด FG มีหมวดอยู่ในรหัส FG แล้ว (มติผู้ใช้ 2026-11-05) */
export function lineIdentityParts(line) {
  // 🐞 หมวดที่ชื่อว่างทั้งสองภาษา: บรรทัดเพิ่มเองเก็บรหัสไว้ในช่องชื่อด้วย (manualLineCategoryEdit) ⇒ เคยพิมพ์ "04-002 · 04-002"
  const category = line?.categoryCode && line?.category === line.categoryCode ? null : line?.category;
  return [line?.fgCode, line?.categoryCode, line?.brand, category].filter(Boolean);
}

/* ── จำนวนตัวอักษรต่อบรรทัดของช่องรายละเอียด (บรรทัดรหัส · ชื่อสินค้า · หมายเหตุ) ที่ใช้ประเมินความสูงแถว ──
   base           = ใบทุกใบที่ไม่มีคอลัมน์แพ็ค และใบที่มีคอลัมน์แพ็คแต่ไม่มีคอลัมน์ส่วนลดรายบรรทัด (ช่องรายละเอียด ≥ 81.8mm)
                    ⛔ ห้ามแตะ — เปลี่ยนค่านี้ = ใบเดิมทุกใบถูกแบ่งหน้าใหม่
   ใบที่มี **ทั้ง** คอลัมน์แพ็ค **และ** คอลัมน์ส่วนลดรายบรรทัด ช่องรายละเอียดแคบลง — ชุดถูกเลือกจากสิ่งที่ทำให้ช่องแคบได้จริง
   (itemTextChars ข้างล่าง · ตัวเลขทั้งหมดมาจากบันทึกการวัดเหนือ V4_SAFETY):
   packDiscountTh = ใบไทยที่ไม่มีคอลัมน์ไหนถูกดันกว้าง — ช่องรายละเอียด 73.6–74.0mm
   packDiscountEn = ใบอังกฤษที่ไม่มีคอลัมน์ตัวเลขถูกดันกว้าง — 69.8–71.9mm (หัว Pack/Month กว้างกว่าหัวไทย 2.1mm
                    และหน่วย Package / Kilogram ดันคอลัมน์หน่วยได้อีก 1.0 / 2.1mm)
   packDiscount   = ใบที่มีคอลัมน์ถูกดันกว้าง (ตัวเลขยาวเกินช่อง หรือหน่วยนอกรายการที่วัดไว้) — แคบได้ถึง 64.3mm
   🐞 ตรวจ 2026-10-09: เดิมใบแพ็ค + ส่วนลดทุกใบใช้ชุดแคบสุดชุดเดียว ⇒ ใบบรรทัดเดียวที่พอดีหน้าเดียวถูกผ่าเป็นสองแผ่น
      (แถวสูง 53px เท่าเดิม แต่บรรทัดรหัส 51 ตัวอักษรถูกนับเป็นสองบรรทัด) — ชุดแคบสุดจึงเหลือไว้ให้ใบที่ช่องแคบจริงเท่านั้น
   ⚠️ สามชุดของใบแพ็ค + ส่วนลดลดได้อย่างเดียว — เพิ่ม = ประเมินแถวเตี้ยกว่าจริง แล้ว .sheet (overflow:hidden) ตัดเงียบ
   🧊 การแบ่งหน้าถูกอบลงฉบับตรึงของทุกใบที่ออกหลังเปิดช่องกรอก — แก้ค่าทีหลังไม่ถึงใบที่ออกไปแล้ว */
export const ITEM_TEXT_CHARS = Object.freeze({
  base: Object.freeze({ identity: 54, name: 48, note: 54 }),
  packDiscountTh: Object.freeze({ identity: 52, name: 44, note: 50 }),
  packDiscountEn: Object.freeze({ identity: 50, name: 41, note: 44 }),
  packDiscount: Object.freeze({ identity: 43, name: 36, note: 40 }),
});

/* หน่วยที่ **วัดแล้ว** ว่าใบแพ็ค + ส่วนลดที่พิมพ์คำนี้ยังอยู่ในช่วงความกว้างของชุด packDiscountTh / packDiscountEn
   (คำที่พิมพ์จริงบนใบของภาษานั้น: ใบไทย = ค่าที่เก็บ · ใบอังกฤษ = คำแปลของ SALE_UNIT_EN) — วัด 2026-10-09:
     ไทย    ทุกคำอยู่ในคอลัมน์หน่วย 13mm ยกเว้น แพ็คเกจ ที่ดันคอลัมน์ 0.38mm ⇒ ช่องรายละเอียดแคบสุด 73.64mm
     อังกฤษ  Package ดัน 1.02mm · Kilogram ดัน 2.14mm ⇒ ช่องรายละเอียดแคบสุด 69.75mm
   ⛔ หน่วยนอกรายการ (คำที่คนพิมพ์เอง · หน่วยที่เพิ่มลง units.js ทีหลัง) = ยังไม่รู้ความกว้าง ⇒ ใบนั้นใช้ชุดแคบสุด
      (ปลอดภัยไว้ก่อน เปลืองหน้าได้ ตัดข้อความไม่ได้) · จะเติมคำใหม่ต้องวัดคอลัมน์จริงก่อน แล้วแก้ค่าที่เทสต์ยึดไว้พร้อมกัน */
export const PACK_DISCOUNT_MEASURED_UNITS = Object.freeze({
  th: Object.freeze(['ชิ้น', 'กิโลกรัม', 'เดือน', 'แพ็คเกจ', 'งาน', 'ชุด', 'เล่ม', 'ขวด', 'หลอด', 'กล่อง', 'Kg', 'ครั้ง']),
  en: Object.freeze(['Piece', 'Kilogram', 'Month', 'Package', 'Job', 'Set', 'Book', 'Bottle', 'Tube', 'Box', 'Kg', 'Time']),
});

/* จำนวนตัวอักษรมากสุดของข้อความในช่องตัวเลขที่ยังอยู่ในความกว้างที่ประกาศของตารางแพ็ค + ส่วนลด (ITEM_TABLE_PACK_CSS)
   ตัวเลขของฟอนต์เอกสารกว้างเท่ากันทุกตัว (1.71mm) จุลภาค/จุด 0.78mm ขีดลบ 1.06mm — วัด 2026-10-09:
     จำนวน 13mm        99,999          (9.3 ใน 10.0mm)   · 100,000 หรือ 9,999.25 ดันคอลัมน์ 1.0–1.8mm
     ราคา/หน่วย 19mm   999,999.99      (15.2 ใน 16.0mm)  · 1,000,000.00 ดัน 1.7mm
     ส่วนลด 18mm       -99,999.99      (14.6 ใน 15.0mm)  · -100,000.00 ดัน 1.3mm
     จำนวนเงิน 21mm    9,999,999.99    (17.7 ใน 18.0mm)  · 10,000,000.00 ขึ้นไปดัน 1.4mm
   เลขแพ็ค (สูงสุด 9,999) และเลขลำดับไม่ดันคอลัมน์ของตัวเอง */
const PACK_DISCOUNT_CELL_CHARS = Object.freeze({ qty: 6, unitPrice: 10, discount: 10, amount: 12 });

/* บรรทัดนี้ทำให้คอลัมน์ใดคอลัมน์หนึ่งของตารางแพ็ค + ส่วนลดกว้างกว่าที่ประกาศไหม (ตาราง auto: คอลัมน์ที่ถูกดันกินที่ของช่องรายละเอียด)
   ⚠️ ข้อความที่นับต้องเป็นข้อความเดียวกับที่ตัวพิมพ์วาดลงช่อง (itemTable / discountCell ของ quotationMasterDocument.js)
      — quotationMasterDocument.test.mjs ยึดขอบของทั้งสี่ช่องกับ HTML ที่พิมพ์จริง */
function widensPackDiscountColumns(line, measuredUnits) {
  const unit = String(line?.unit ?? '').trim();
  if (unit && !measuredUnits.includes(unit)) return true;
  const discount = Number(line?.discountAmount || 0);
  return fmtNumber(line?.qty || 0).length > PACK_DISCOUNT_CELL_CHARS.qty
    || money(line?.unitPrice).length > PACK_DISCOUNT_CELL_CHARS.unitPrice
    || (discount > 0 && `-${money(discount)}`.length > PACK_DISCOUNT_CELL_CHARS.discount)
    || money(line?.lineTotal).length > PACK_DISCOUNT_CELL_CHARS.amount;
}

/* ตัดสินจาก **ทั้งใบ** เหมือน hasLineDiscount — ทุกหน้าของใบเดียวกันมีคอลัมน์ชุดเดียวกัน จึงใช้ชุดตัวอักษรชุดเดียวกัน
   (ความกว้างคอลัมน์จริงเป็นรายแผ่น แต่ชุดของทั้งใบคือชุดของแผ่นที่แคบที่สุดที่ใบนั้นมีได้ ⇒ ไม่มีแผ่นไหนถูกประเมินเตี้ยกว่าจริง)
   `lines` = บรรทัดของโมเดล (หน่วยแปลตามภาษาของใบแล้ว) · `language` = ภาษาของใบ
   ⚠️ ไม่ส่งภาษา (หรือค่าที่ไม่ใช่ 'th') = ชุดของใบอังกฤษ ซึ่งแคบกว่าชุดของใบไทยทุกช่อง — ลืมส่งภาษาจึงเปลืองหน้าได้ แต่ตัดข้อความไม่ได้ */
export function itemTextChars(lines = [], language) {
  if (!(hasPackColumn(lines) && hasLineDiscount(lines))) return ITEM_TEXT_CHARS.base;
  const thai = language === 'th';
  const measuredUnits = thai ? PACK_DISCOUNT_MEASURED_UNITS.th : PACK_DISCOUNT_MEASURED_UNITS.en;
  if (lines.some((line) => widensPackDiscountColumns(line, measuredUnits))) return ITEM_TEXT_CHARS.packDiscount;
  return thai ? ITEM_TEXT_CHARS.packDiscountTh : ITEM_TEXT_CHARS.packDiscountEn;
}

function rowUnits(line, chars = ITEM_TEXT_CHARS.base) {
  const meta = lineIdentityParts(line).join(' · ');
  const metaLines = meta ? estimatedTextLines(meta, chars.identity) : 0;
  const detailLines = estimatedTextLines(line.description, chars.name);
  // แถวพื้นฐานรองรับโครงสร้าง 2 ชั้นอยู่แล้ว จึงหักหนึ่งหน่วยก่อนคิดความสูงเพิ่ม.
  const identityLines = Math.max(1, metaLines + detailLines - 1);
  const noteLines = line.note ? estimatedTextLines(line.note, chars.note) : 0;
  return identityLines + noteLines;
}

function pageUnits(lines = [], chars = ITEM_TEXT_CHARS.base) {
  return lines.reduce((sum, line) => sum + rowUnits(line, chars), 0);
}

function balancedSplit(lines, leftCapacity, rightCapacity, rightReserve, chars = ITEM_TEXT_CHARS.base) {
  let best = null;
  for (let index = 1; index < lines.length; index += 1) {
    const left = lines.slice(0, index);
    const right = lines.slice(index);
    const leftUnits = pageUnits(left, chars);
    const rightUnits = pageUnits(right, chars);
    if (leftUnits > leftCapacity || rightUnits > rightCapacity) continue;

    const score = Math.abs(leftUnits - (rightUnits + rightReserve));
    if (!best || score < best.score) best = { left, right, score };
  }
  return best;
}

// ── V4: โมเดลความสูงที่ calibrate จากการวัด DOM จริง ──────────────────────────
// 1 หน่วย = 1 บรรทัดข้อความ · โมเดลเดิม (rowUnits ตรง ๆ + ความจุ 14) เหมาว่าทุกหน่วย
// สูงเท่าแถวเต็ม จึงตัดหน้าเร็วเกินจริงเกือบเท่าตัว (บั๊กที่ผู้ใช้เห็น: "ไม่เต็มหน้าก็ตัดแล้ว")
// ⇒ ต้องแยกต้นทุนฐานแถวออกจากบรรทัดข้อความ
//
// 🔴 **งบของหน้าคือกล่อง `.sheetContent` เท่านั้น ไม่ใช่กล่องในของแผ่นกระดาษ**
// แผ่น A4 1123px − padding บน/ล่าง 80px = กล่องใน 1044px แต่ 185px แรกเป็นหัวเอกสาร
// ซึ่ง pagination ไม่ได้ใช้ · เอา 1044 มาหารเป็นงบเมื่อไร = เกินจริง ~9.5 หน่วย
// แล้วตารางล้นทุกเคส (กับดักที่เคยทำให้งานยกความสูงบรรทัดของเอกสารค้างไปรอบหนึ่ง)
//
// ── รอบวัด 2026-08-14 · line-height เอกสาร 1.65 (docs/typography-system.md) ──
// วัดที่ /settings/document-standards/preview ครบทุกสถานการณ์ + ใบสังเคราะห์ 111 เคส
// (1-30 รายการ × มี/ไม่มีส่วนลดรายบรรทัด × ชื่อลูกค้ายาว × หมายเหตุใต้รายการ × ชื่อสินค้ายาว):
//   1 หน่วย = 19.36px · หัวเอกสาร 185.4 · **พื้นที่เนื้อหา 858.2px = 44.3 หน่วย**
//   แถว 1 บรรทัด 53.8 (ฐาน 34.4 + บรรทัด 19.4) · party 167.4 (ที่อยู่ยาว 205.7)
//   หัวตาราง 34.3 · ป้าย "ต่อ" 19 · **มูลค่ารวม 96.9 ปกติ / 155.0 เมื่อมีส่วนลดรายบรรทัด**
//   ตารางงวด 85.5 (1 งวด) 131.1 (2 งวด) 206.4 (4 งวด) · กล่องเงื่อนไข 166.9-204.3 ·
//   ลงชื่อ 156.6 · หัวข้อกลุ่มท้าย 38.1
// (รอบก่อน 2026-07-20 ที่ line-height 1.42-1.5: 1 หน่วย 17px · เนื้อหา 881px = 52 หน่วย)
//
// ⚠️ ปัดงบของหน้า **ลง** และปัดความสูงบล็อก **ขึ้น** เสมอ — `.sheet` เป็น overflow:hidden
// ประเมินขาดแล้วไม่มีอะไรฟ้อง มันตัดเงียบ ๆ กลางตัวเลขเงิน
const V4_PAGE_UNITS = 44; // 858.2px / 19.36
const V4_ROW_BASE = 2; // padding+เส้นตารางต่อแถว 34.4px
const V4_THEAD = 2; // 34.3px
// 2026-08-27: +1 หน่วยเมื่อคืนแถว "สาขา" เข้าบล็อกลูกค้า — วัดจริงด้วย Chrome ที่
// line-height 1.65: .partyGrid 209.2px → 227.7px (+18.5px = 0.96 หน่วย ⇒ ปัดขึ้น 1)
const V4_PARTY = 10; // 186.8px
const V4_BANNER = 1; // ป้าย "รายการต่อ" 19px
// มูลค่ารวมมีสองทรง — ใบที่มีส่วนลดรายบรรทัดมีแถวส่วนลดเพิ่ม สูงกว่ากันเกือบ 60px
// 🐞 เดิมจองค่าเดียว (6 หน่วย) ทั้งที่ทรงใหญ่กิน 8 ⇒ ใบที่ให้ส่วนลดรายบรรทัดเสี่ยงโดนตัด
/* บล็อกมูลค่ารวม = ตาราง .totals + บรรทัด "จำนวนเงินตัวอักษร" ใต้มัน (IS-26080034)
   วัดจริงด้วย Chrome ที่ line-height 1.65 · รวม margin-top ของทั้งสองก้อน:
     3 แถว (ไม่มีส่วนลด)      109.3 + 24.2 = 133.5px = 6.90 หน่วย ⇒ ปัดขึ้น 7
     5 แถว (มีส่วนลด)         167.2 + 24.2 = 191.4px = 9.89 หน่วย ⇒ ปัดขึ้น 10
   บรรทัดตัวอักษรวัดได้ 1 บรรทัดถึงยอดหลักพันล้านทั้งไทยและอังกฤษ (กว้าง 186mm) */
const V4_TOTALS = 7; // 133.5px
const V4_TOTALS_WITH_DISCOUNT_ROWS = 10; // 191.4px
/* ใบ "รวม VAT แล้ว" (มติเจ้าของ 03/12/2026): ไม่มีแถว VAT ก่อนยอดรวม แต่มีสองแถวใต้ยอดรวม ⇒ +1 แถว
   วัดรอบ 03/12/2026 ด้วย Chrome headless (สเกลเล็กกว่ารอบข้างบน ×1.115 — วัดทรงเดิมคู่กันเป็นตัวเทียบ):
     ทรงเดิม 3 แถว 120.1px · 5 แถว 171.1px  ⇒  ทรงรวม VAT 4 แถว 145.1px · 6 แถว 196.1px (+25px = หนึ่งแถว · ไม่มีป้ายตกบรรทัดทั้งไทย/อังกฤษ)
     เทียบสเกลรอบข้างบน: 4 แถว ≈ 161.8px = 8.36 หน่วย ⇒ ปัดขึ้น 9 · 6 แถว ≈ 218.7px = 11.30 หน่วย ⇒ ปัดขึ้น 12 */
const V4_TOTALS_VAT_INCLUDED = 9;
const V4_TOTALS_VAT_INCLUDED_WITH_DISCOUNT_ROWS = 12;
const V4_SAFETY = 2; // กันประเมินความยาวข้อความพลาด — ห้ามล้นเพราะ overflow:hidden ตัดเงียบ
/* ── รอบวัด 2026-10-09 · คอลัมน์แพ็คต่อเดือน (ITEM_TEXT_CHARS · docs/qt-pack-column.md) ──
   Chrome + ฟอนต์ที่ฝัง · จอและ media print · ความกว้างคอลัมน์จาก ITEM_TABLE_PACK_CSS (documentShell.js):
     ช่องรายละเอียด  แพ็ค 86.01mm (ไทย) / 83.89mm (อังกฤษ) · แพ็ค + ส่วนลด 74.02mm / 71.89mm
     หัวตาราง 34.33px ทั้งสี่ทรง ⇒ V4_THEAD เดิม · ช่องแพ็คและหน่วยเดือนเป็นบรรทัดเดียว ⇒ V4_ROW_BASE เดิม
   ช่องรายละเอียดของใบแพ็ค + ส่วนลดแคบลงได้อีกเมื่อคอลัมน์อื่นถูกดันกว้าง (ตาราง auto ไม่ตัดตัวเลข) — วัดทีละสาเหตุ:
     หน่วย     ไทย: แพ็คเกจ −0.38mm (คำอื่นในรายการอยู่ในคอลัมน์) ⇒ 73.64mm
               อังกฤษ: Package −1.02mm · Kilogram −2.14mm ⇒ 70.87 / 69.75mm
     ตัวเลข    จำนวน ≥ 100,000 −1.02mm (มีทศนิยมยาวได้ถึง −1.81mm) · ราคา ≥ 1,000,000.00 −1.71mm ·
               ส่วนลด ≥ 100,000.00 −1.27mm · จำนวนเงิน ≥ 10,000,000.00 −1.42mm
     ทุกอย่างพร้อมกันในแผ่นเดียว (ใบอังกฤษ + Kilogram + ทุกคอลัมน์ตัวเลข · จำนวนเงิน 8 หลัก) = 64.3mm (กรณีแย่สุดที่วัด)
   ข้อความจริงทุกบรรทัดในฐาน (ใบเสนอราคา 1,205 + ใบสั่งขาย 447 บรรทัด · รูปไทยและรูปอังกฤษ) วางในกล่องกว้างเท่าช่อง
   ชุดใหญ่สุดที่ไม่มีท่อนไหนถูกประเมินเตี้ยกว่าจริง (รหัส / ชื่อ / หมายเหตุ · ค่าต่ำสุดของสองรูป):
       74.02mm 55/45/51 · 73.64mm 52/45/51 · 71.89mm 51/45/45 · 70.87mm 51/44/45 · 69.75mm 51/42/45 ·
       66.5mm 45/40/41 · 64.3mm 44/37/41
     ⇒ แต่ละชุด = ต่ำกว่าค่าที่ขอบแคบของช่วงตัวเองหนึ่งขั้น (ยกเว้นบรรทัดรหัสของชุดไทย — ดูถัดไป)
       packDiscountTh 52/44/50 (73.64–74.02mm) · packDiscountEn 50/41/44 (69.75–71.89mm) · packDiscount 43/36/40 (ถึง 64.3mm)
       = 0 ท่อนตลอดช่วงของแต่ละชุด ทั้งสองรูป ทั้งจอและ media print (ชุดไทยยังได้ 0 ที่ 73.0mm · ชุดอังกฤษที่ 69.0mm)
     บรรทัดรหัสของชุดไทย = 52 เท่าค่าที่ขอบแคบ (73.64mm ซึ่งถึงได้เฉพาะแผ่นที่มีบรรทัดไม่มีเลขแพ็คพิมพ์หน่วย แพ็คเกจ):
       ที่ความกว้างปกติ 74.02mm ต่ำกว่าค่าใหญ่สุดสามขั้น (55) · ตัวจำกัดที่ 73.64mm คือบรรทัดรหัสรูปอังกฤษบรรทัดเดียว
       (53 ตัวอักษร ตัวพิมพ์ใหญ่ 17 ตัว กว้าง 70.76mm ในช่อง 70.64mm) ซึ่งใบไทยไม่ได้พิมพ์ — รูปไทยที่ใบไทยพิมพ์จริงได้ถึง 58
       บรรทัดรหัสจริงที่ยาวไม่เกิน 52 ตัวอักษรกว้างสุด 68.92mm (เหลือ 1.7mm) · 52 คือบรรทัดรหัสของใบบริการที่ออกบ่อย
       (รหัส FG 18 ตัว · แบรนด์ 13 ตัว · ชื่อหมวด 15 ตัว) ซึ่งพิมพ์บรรทัดเดียวจริง (67.8mm)
     ใบแพ็คอย่างเดียวแคบสุด 81.8mm ชุดใหญ่สุด 60/50/57 ⇒ ใช้ base (54/48/54) ต่อได้ = 0 ท่อน
   ยืนยันทั้งใบ (ล้น 0 แผ่น): ใบสังเคราะห์แพ็ค + ส่วนลด 120 เคส · ชุดตัวอย่าง 76 ใบ (จอและ media print) ·
     ใบจริงที่มีบรรทัดหมวด 02-001 ทั้ง 89 ใบเติมเลขแพ็คในหน่วยความจำ (ไทยและอังกฤษ) · ใบสุ่มจากข้อความจริง 2,400 ใบ
     (แถว 16,014 แถว ไม่มีแถวไหนสูงกว่าที่ประเมิน — ชุดไทย 4,162 · ชุดอังกฤษ 4,684 · ชุดแคบสุด 4,655 แถว)
   ⚠️ เลยกรณีแย่สุด (จำนวนเงินบรรทัดละ 9 หลักขึ้นไป ⇒ ช่องรายละเอียด ≤ 63mm) หมายเหตุถูกประเมินขาดได้ 1 บรรทัด
      ซึ่ง V4_SAFETY รับไว้ — ยอดบรรทัดสูงสุดในฐานวันวัดคือ 7 หลัก */
/* 🔎 วัดใหม่ 2026-09-17 (Chrome · line-height 1.65 · ทั้งใบเสนอราคาและใบสั่งขาย ทั้ง
   ร่างและอนุมัติแล้ว): .signatures = 140.3px = 7.25 หน่วย ⇒ 7.5 (145px) · ค่าเดิม 8
   จองเกินจริง 15px ซึ่งพอทำให้ใบ 6 งวดที่พอดีหน้าถูกผ่าออกไปอีกหน้าโดยไม่จำเป็น */
const V4_SIGNATURES = 7.5; // 140.3px
// 🐞 เดิมจองไว้ 8 หน่วย (155px) ทั้งที่แถวเงื่อนไข "ไม่รวมบรรทัดข้อความ" สูงแค่ 48.6px
// (คอมเมนต์เดิมเขียนว่า "กล่องเงื่อนไข 3 กล่อง" แต่ของจริงเป็นสองกล่องเรียงข้างกัน
// แล้วหมายเหตุเต็มแถวอีกหนึ่ง ซึ่งนับแยกอยู่แล้ว) ⇒ จองเกินไป 5.5 หน่วย = 106px
// ผลคือกลุ่มท้ายเอกสาร "ไม่พอ" ทั้งที่พอ แล้วดันไปเปิดหน้าใหม่ให้เปล่า ๆ
const V4_TERMS_BASE = 2.6; // 48.6px (ฐานกล่อง ไม่รวมบรรทัดข้อความ)
const V4_INSTALLMENT_BASE = 2.9; // 55.1px = หัวข้อ 19.1 + หัวตาราง 29.5 + ระยะห่าง
/* 🐞 IS-26090xxx (2026-09-17): แถวงวดถูกจองไว้ 2 หน่วยตายตัว (38.7px) ทั้งที่แถวที่มี
   บรรทัด "วางบิล …" (installments[].note — ใบสั่งขายรายงวดใส่ทุกแถว) วัดจริงได้ 45.3px
   ⇒ ใบ 12 งวดขาดไป ~4 หน่วย · วัด Chrome ที่ line-height 1.65:
     แถวบรรทัดเดียว 29.5px = 1.53 หน่วย ⇒ ปัดขึ้น 1.6
     ทุกบรรทัดที่เพิ่ม (ป้ายงวดที่ตัดบรรทัด 17.1px / หมายเหตุงวด 15.8px) ⇒ ปัดขึ้น 0.9
   จำนวนตัวอักษรต่อบรรทัดวัดจากคอลัมน์รายละเอียดจริง (กว้าง auto = ทั้งตารางลบ 18+34mm):
   ป้าย 7.8pt ตัดบรรทัดหลัง ~80 ตัว · หมายเหตุ 7.2pt หลัง ~90 ตัว ⇒ จองเผื่อที่ 75/80 */
const V4_INSTALLMENT_ROW = 1.6; // 29.5px แถวบรรทัดเดียว
const V4_INSTALLMENT_EXTRA_LINE = 0.9; // 17.1px ต่อบรรทัดที่เพิ่มในแถวเดียวกัน
const V4_INSTALLMENT_LABEL_CHARS = 75;
const V4_INSTALLMENT_NOTE_CHARS = 80;
const V4_REMARKS_CHARS = 112; // remarks กว้างไม่เกิน 168mm
// 🐞 กล่องหมายเหตุถูกนับเป็น "จำนวนบรรทัด" เฉย ๆ ทั้งที่มันเป็นกล่องมีหัวข้อ+ขอบ+padding
// วัดจริง 68.4px สำหรับหมายเหตุบรรทัดเดียว = ฐาน 49px + บรรทัด 19.4px ⇒ ขาดไป 2.5 หน่วย
const V4_REMARKS_BASE = 2.6; // 46.9px + ระยะห่าง (วัดใหม่ 2026-09-17)
const V4_SECTION_LEAD = 2; // หัวข้อ "รายละเอียดการชำระเงิน" บนหน้าท้ายเอกสาร 34px

// ความจุของ "หน้าท้ายเอกสารทั้งหน้า" — เต็มหน้าลบหัวข้อกลุ่มและเผื่อประเมินพลาด
// ⚠️ กลุ่มที่สูงเกินค่านี้ **ไม่มีหน้าไหนรับไหว** ต้องผ่า ไม่ใช่ยัดลงหน้าเดียวแล้วปล่อยล้น
/* กลุ่มท้ายเอกสารคิดต้นทุน **รายบรรทัด** และปัดขึ้นทีละก้อน (ฐานตารางงวด/กล่องเงื่อนไข/
   กล่องหมายเหตุ/ช่องลงชื่อ) ⇒ มีเบาะรองอยู่ในตัวทุกก้อนแล้ว จึงเผื่อรวมแค่ 1 หน่วย
   ไม่ใช่ 2 เหมือนตารางรายการ (ที่ความยาวข้อความสินค้าเดาได้หยาบกว่ามาก)
   เผื่อ 2 หน่วยทำให้ใบที่เหลือที่ว่างจริง ~36px ถูกตัดเป็นอีกหน้าทั้งที่พอ */
const V4_GROUP_SAFETY = 1;
const V4_GROUP_PAGE_CAPACITY = V4_PAGE_UNITS - V4_SECTION_LEAD - V4_GROUP_SAFETY;

/* ใบที่มีส่วนลดรายบรรทัดจะมีทั้งคอลัมน์ส่วนลดในตารางและแถวส่วนลดในบล็อกมูลค่ารวม
   ⚠️ ตัดสินจาก **ทั้งใบ** ไม่ใช่รายหน้า — หัวตารางทุกหน้าต้องมีคอลัมน์ชุดเดียวกัน
   (ตัวสร้างเอกสารใช้ฟังก์ชันตัวเดียวกันนี้ตัดสินว่าจะวาดคอลัมน์ส่วนลดไหม จะได้ไม่มีทาง
   ที่ "ที่จองไว้ตอนแบ่งหน้า" กับ "ที่วาดจริง" คิดคนละแบบ) */
export function hasLineDiscount(lines = []) {
  return lines.some((line) => Number(line.discountAmount || 0) > 0);
}

/* ทรงของบล็อกมูลค่ารวมตัดสินจาก **ส่วนลดระดับหัวใบ** เพราะนั่นคือสิ่งเดียวที่เพิ่มแถว
   "หัก ส่วนลด" + "ยอดหลังหักส่วนลด" (ดู totalsSection ใน quotationMasterDocument)
   🐞 ของเดิมตัดสินจาก `hasLineDiscount(lines)` ซึ่งเป็นคนละเรื่อง — ส่วนลดรายบรรทัด
      เพิ่ม *คอลัมน์ในตาราง* ไม่ได้เพิ่มแถวในบล็อกนี้ ⇒ ใบที่ลดที่หัวใบแต่ไม่ได้ลด
      รายบรรทัด (วัดจากฐานจริง 26/08/2026: 29 จาก 34 ใบที่มีส่วนลด) จองไว้ทรง 3 แถว
      แต่วาด 5 แถว ขาด 3 หน่วย — ยังไม่มีใบไหนล้นเพราะเป็นใบสั้น แต่รอเวลาเท่านั้น */
function v4TotalsReserve(discountAmount, vatIncluded = false) {
  const discounted = Number(discountAmount || 0) > 0;
  if (vatIncluded) return discounted ? V4_TOTALS_VAT_INCLUDED_WITH_DISCOUNT_ROWS : V4_TOTALS_VAT_INCLUDED;
  return discounted ? V4_TOTALS_WITH_DISCOUNT_ROWS : V4_TOTALS;
}

function v4RowCost(line, chars = ITEM_TEXT_CHARS.base) {
  return V4_ROW_BASE + rowUnits(line, chars);
}

function v4PageCost(lines = [], chars = ITEM_TEXT_CHARS.base) {
  return lines.reduce((sum, line) => sum + v4RowCost(line, chars), 0);
}

function v4FirstCapacity(customer) {
  const customerCopy = `${customer?.name || ''} ${customer?.address || ''}`.trim();
  const longCopyReserve = Math.min(4, Math.ceil(Math.max(0, customerCopy.length - 120) / 45));
  return V4_PAGE_UNITS - V4_PARTY - longCopyReserve - V4_THEAD - V4_SAFETY;
}

const V4_CONTINUATION_CAPACITY = V4_PAGE_UNITS - V4_BANNER - V4_THEAD - V4_SAFETY;

// ความสูงกลุ่มท้ายเอกสาร (งวดชำระ + เงื่อนไข + ลงชื่อ) — กล่องวิธีชำระกับเงื่อนไข
// อยู่ข้างกันจึงคิดตามกล่องที่สูงกว่า หมายเหตุเต็มแถวคิดแยก
function v4InstallmentRowUnits(row = {}) {
  const labelLines = estimatedTextLines(row.label, V4_INSTALLMENT_LABEL_CHARS);
  const noteLines = row.note ? estimatedTextLines(row.note, V4_INSTALLMENT_NOTE_CHARS) : 0;
  return V4_INSTALLMENT_ROW + V4_INSTALLMENT_EXTRA_LINE * ((labelLines - 1) + noteLines);
}

/* ต้นทุนของกลุ่มท้ายเอกสารแยกเป็นก้อน ๆ เพื่อให้แบ่งหน้าได้ (v4PaymentSlots)
   · ตารางงวด = ฐาน (หัวข้อ+หัวตาราง ซ้ำทุกหน้าที่มีตาราง) + ต้นทุนรายแถว
   · กล่องเงื่อนไข = วิธีชำระกับเงื่อนไขอยู่ข้างกัน จึงคิดตามกล่องที่สูงกว่า — แยกหน้าไม่ได้
   · หมายเหตุ = ฐานกล่อง + ต้นทุนรายบรรทัด (ตัดข้ามหน้าได้ทีละบรรทัด)
   ต้องนับ newline จากผู้ใช้เป็นบรรทัดจริง เพราะ CSS ใช้ white-space: pre-wrap */
function v4GroupBlocks({ installments = [], paymentMethod, paymentTerms, remarks }) {
  const rows = installments.map(v4InstallmentRowUnits);
  const methodLines = estimatedTextLines(paymentMethod, 45);
  const termsLines = estimatedTextLines(paymentTerms, 62);
  const remarksLines = remarks
    ? String(remarks).split(/\r?\n/).map((line) => estimatedTextLines(line, V4_REMARKS_CHARS))
    : [];
  const sum = (values) => values.reduce((total, value) => total + value, 0);
  return {
    installments: {
      base: V4_INSTALLMENT_BASE,
      rows,
      total: rows.length ? V4_INSTALLMENT_BASE + sum(rows) : 0,
    },
    terms: V4_TERMS_BASE + Math.max(methodLines, termsLines),
    remarks: {
      base: V4_REMARKS_BASE,
      lines: remarksLines,
      total: remarksLines.length ? V4_REMARKS_BASE + sum(remarksLines) : 0,
    },
    signatures: V4_SIGNATURES,
  };
}

function v4GroupUnits(input) {
  const blocks = v4GroupBlocks(input);
  return blocks.installments.total + blocks.terms + blocks.remarks.total + blocks.signatures;
}

/* กลุ่มท้ายเอกสารที่ไม่พอในหน้าเดียว → กระจายลงหน้าท้ายเอกสารเท่าที่ต้องใช้
   ลำดับก้อนคงที่ (ตารางงวด → กล่องเงื่อนไข → หมายเหตุ → ลงชื่อ) เหมือนที่วาดในหน้าเดียว
   ตารางงวดและหมายเหตุตัดข้ามหน้าได้ กล่องเงื่อนไขกับช่องลงชื่อเป็นก้อนเดียวย้ายทั้งก้อน
   ⚠️ ก้อนที่สูงเกินหนึ่งหน้าทั้งก้อน (กล่องเงื่อนไขที่พิมพ์มาหลายสิบบรรทัด) ยังล้นได้
   แต่ล้นแค่ก้อนนั้น ไม่ลากทั้งกลุ่มไปล้นตาม */
function v4PaymentSlots(blocks, capacity) {
  const slots = [];
  let slot = null;
  let free = 0;
  const hasContent = () => Boolean(slot.installmentRange || slot.showTerms || slot.remarksRange);
  const openSlot = () => {
    slot = {
      installmentRange: null,
      installmentsContinued: false,
      showTerms: false,
      remarksRange: null,
      remarksContinued: false,
      showSignatures: false,
    };
    free = capacity;
    slots.push(slot);
  };
  // ตัดก้อนที่แบ่งได้ (ตารางงวด/หมายเหตุ) ลงหน้าปัจจุบันให้มากที่สุด แล้วคืนดัชนีที่ค้าง
  const packRange = (items, base, from) => {
    let cost = base;
    let index = from;
    while (index < items.length && cost + items[index] <= free) {
      cost += items[index];
      index += 1;
    }
    // แถว/บรรทัดเดียวยังไม่พอทั้งหน้า — ยัดไปหนึ่งหน่วยกันวนไม่จบ (ล้นเฉพาะหน่วยนั้น)
    if (index === from) {
      cost += items[index];
      index += 1;
    }
    free -= cost;
    return { end: index, cost };
  };

  openSlot();

  const { rows, base: installmentBase } = blocks.installments;
  let rowIndex = 0;
  while (rowIndex < rows.length) {
    if (hasContent() && free < installmentBase + rows[rowIndex]) openSlot();
    const start = rowIndex;
    rowIndex = packRange(rows, installmentBase, rowIndex).end;
    slot.installmentRange = { start, end: rowIndex };
    slot.installmentsContinued = start > 0;
    if (rowIndex < rows.length) openSlot();
  }

  /* กล่องเงื่อนไข + หมายเหตุ + ช่องลงชื่อ = "หางเอกสาร" — ถ้าทั้งหางพอในหน้าเดียวแต่
     ไม่พอในที่ที่เหลือ ให้ยกไปทั้งหางเลย ดีกว่าเอาเฉพาะกล่องเงื่อนไขไปเบียดท้ายหน้า
     แล้วปล่อยหมายเหตุกับช่องลงชื่อไปอยู่หน้าถัดไปกับที่ว่างครึ่งหน้า */
  const tailUnits = blocks.terms + blocks.remarks.total + blocks.signatures;
  if (hasContent() && tailUnits <= capacity && tailUnits > free) openSlot();

  if (blocks.terms) {
    if (hasContent() && free < blocks.terms) openSlot();
    slot.showTerms = true;
    free -= blocks.terms;
  }

  const { lines: remarksLines, base: remarksBase } = blocks.remarks;
  let lineIndex = 0;
  while (lineIndex < remarksLines.length) {
    if (hasContent() && free < remarksBase + remarksLines[lineIndex]) openSlot();
    const start = lineIndex;
    lineIndex = packRange(remarksLines, remarksBase, lineIndex).end;
    slot.remarksRange = { start, end: lineIndex };
    slot.remarksContinued = start > 0;
    if (lineIndex < remarksLines.length) openSlot();
  }

  if (hasContent() && free < blocks.signatures) openSlot();
  slot.showSignatures = true;

  return slots;
}

// V4: เติมรายการให้เต็มหน้าก่อนค่อยตัดไปหน้าถัดไป (ไม่เกลี่ยให้สองหน้าเท่ากันแบบ V1–V3)
// กติกาที่ต้องคุม 2 ข้อ:
//   1. ตัดตามข้อ — ไม่ผ่ากลางรายการ
//   2. หน้าที่ถือ "มูลค่ารวม" ต้องมีรายการสินค้าด้านบนอย่างน้อย 1 รายการ
//      → ตอนเติมหน้าจึงต้องเหลือรายการไว้ให้หน้าถัดไปเสมอ ไม่ใช่กวาดจนหมด
function paginateFilled(remaining, { firstCapacity, continuationCapacity, totalsReserve, chars = ITEM_TEXT_CHARS.base }) {
  const pages = [];
  while (remaining.length) {
    const isFirst = pages.length === 0;
    const capacity = isFirst ? firstCapacity : continuationCapacity;
    const finalCapacity = Math.max(1, capacity - totalsReserve);

    // ที่เหลือทั้งหมดใส่หน้านี้ได้พร้อมบล็อกมูลค่ารวม → จบที่หน้านี้
    if (v4PageCost(remaining, chars) <= finalCapacity) {
      pages.push(remaining.splice(0));
      break;
    }

    const page = [];
    let used = 0;
    // เงื่อนไข remaining.length > 1 = กันไม่ให้กวาดหมดจนหน้าถัดไปเหลือแต่ยอดรวมลอย ๆ
    while (remaining.length > 1) {
      const unitsForLine = v4RowCost(remaining[0], chars);
      if (page.length && used + unitsForLine > capacity) break;
      page.push(remaining.shift());
      used += unitsForLine;
      if (used >= capacity) break;
    }
    if (page.length === 0) page.push(remaining.shift());
    pages.push(page);
  }
  return pages;
}

export function paginateQuotationMasterLines(lines = [], options = {}) {
  if (!Array.isArray(lines) || lines.length === 0) return [[]];

  const { mode = 'balanced', language } = options;
  /* ชุดตัวอักษรต่อบรรทัดตัดสินจากบรรทัดทั้งใบที่นี่ที่เดียว — ตัวพิมพ์ตัดสินคอลัมน์จากบรรทัดชุดเดียวกัน
     ผู้เรียกส่งภาษาของใบ (options.language) — ใช้เฉพาะใบแพ็ค + ส่วนลด · ไม่ส่ง = ชุดของใบอังกฤษ (แคบกว่า) */
  const chars = itemTextChars(lines, language);

  // โหมด fill (V4) ใช้สเกลหน่วยคนละชุดกับ balanced — ค่าตั้งต้นเป็นหน่วย px-calibrated
  if (mode === 'fill') {
    const {
      firstCapacity = V4_PAGE_UNITS - V4_PARTY - V4_THEAD - V4_SAFETY,
      continuationCapacity = V4_CONTINUATION_CAPACITY,
      totalsReserve = V4_TOTALS,
    } = options;
    return paginateFilled(lines.map((line) => ({ ...line })), {
      firstCapacity, continuationCapacity, totalsReserve, chars,
    });
  }

  const {
    firstCapacity = 14,
    continuationCapacity = 19,
    totalsReserve = 4,
  } = options;
  const firstFinalCapacity = Math.max(1, firstCapacity - totalsReserve);
  const continuationFinalCapacity = Math.max(1, continuationCapacity - totalsReserve);
  const remaining = lines.map((line) => ({ ...line }));
  const pages = [];

  while (remaining.length) {
    const isFirst = pages.length === 0;
    const capacity = isFirst ? firstCapacity : continuationCapacity;
    const finalCapacity = isFirst ? firstFinalCapacity : continuationFinalCapacity;
    const units = pageUnits(remaining, chars);

    if (units <= finalCapacity) {
      pages.push(remaining.splice(0));
      break;
    }

    if (units <= capacity + continuationFinalCapacity) {
      const split = balancedSplit(
        remaining,
        capacity,
        continuationFinalCapacity,
        totalsReserve,
        chars,
      );
      if (split) {
        pages.push(split.left, split.right);
        break;
      }
    }

    const page = [];
    let used = 0;
    while (remaining.length > 1) {
      const unitsForLine = rowUnits(remaining[0], chars);
      if (page.length && used + unitsForLine > capacity) break;
      page.push(remaining.shift());
      used += unitsForLine;
      if (used >= capacity) break;
    }
    if (page.length === 0) page.push(remaining.shift());
    pages.push(page);
  }

  return pages;
}

function firstPageCapacity(customer) {
  const customerCopy = `${customer?.name || ''} ${customer?.address || ''}`.trim();
  const longCopyReserve = Math.min(4, Math.ceil(Math.max(0, customerCopy.length - 120) / 45));
  return 14 - longCopyReserve;
}

function paymentContentUnits({ installments, paymentMethod, paymentTerms, remarks }) {
  return (installments.length * 2)
    + Math.max(1, Math.ceil(String(paymentMethod || '').length / 120))
    + Math.max(1, Math.ceil(String(paymentTerms || '').length / 140))
    + Math.max(1, Math.ceil(String(remarks || '').length / 140));
}

// V4: เงื่อนไขชำระ + หมายเหตุ + ลงชื่อ = กลุ่มเดียว แยกกันไม่ได้ และชิดล่างเอกสาร
// ถ้าท้ายหน้าสุดท้ายเหลือที่พอ → วางต่อจากมูลค่ารวมเลย (ไม่เปลืองหน้า)
// ถ้าไม่พอ → ยกไปทั้งกลุ่มเป็นหน้าของตัวเอง (มติผู้ใช้: ยอมให้กลุ่มอยู่หน้าเดียวได้)
// ทุกค่าคิดในหน่วย px-calibrated ชุดเดียวกับ paginateFilled
//
// 🐞 บั๊กที่ผู้ใช้แจ้ง (IS-26080009 · 2026-08-11): "ตารางงวดชำระในเอกสารทับหัวข้อ"
// กติกา "กลุ่มไม่แตก" เดิมไม่มีทางออกเมื่อกลุ่ม **สูงเกินหนึ่งหน้าเต็ม** (ใบที่หมายเหตุ
// ยาวหลายสิบบรรทัด) — โค้ดยังยัดลงหน้าเดียวแล้วปล่อยล้น ซึ่ง CSS `flex-end` ดันส่วนที่ล้น
// ขึ้นไปทับหัวเอกสาร ⇒ เอกสารที่ส่งลูกค้าอ่านไม่ออก · V1–V3 มีทางออกนี้อยู่แล้ว
// (separateAcceptancePage) แต่ V4 ตัดทิ้งตอนเปลี่ยนกติกา จึงเอากลับมาเฉพาะเคสที่ล้นจริง
function buildGroupedPages({
  linePages,
  installments,
  paymentMethod,
  paymentTerms,
  remarks,
  firstCapacity,
  continuationCapacity,
  totalsReserve,
  language,
}) {
  const blocks = v4GroupBlocks({ installments, paymentMethod, paymentTerms, remarks });
  const groupUnits = blocks.installments.total + blocks.terms + blocks.remarks.total + blocks.signatures;
  const lastIndex = linePages.length - 1;
  const lastCapacity = lastIndex === 0 ? firstCapacity : continuationCapacity;
  // ชุดเดียวกับที่ paginateQuotationMasterLines ใช้แบ่งหน้า — ตัดสินจากบรรทัดทั้งใบ ไม่ใช่เฉพาะหน้าสุดท้าย และภาษาเดียวกัน
  const chars = itemTextChars(linePages.flat(), language);
  const lastFree = lastCapacity - totalsReserve - v4PageCost(linePages[lastIndex], chars);
  const groupFitsOnLastPage = groupUnits <= lastFree;

  const pages = linePages.map((pageLines, index) => ({
    id: `items-${index + 1}`,
    kind: index === lastIndex && groupFitsOnLastPage ? 'combined' : 'items',
    lines: pageLines,
    showParty: index === 0,
    showTotals: index === lastIndex,
    showPayment: index === lastIndex && groupFitsOnLastPage,
    showSignatures: index === lastIndex && groupFitsOnLastPage,
  }));

  if (!groupFitsOnLastPage) {
    /* 🐞 IS-26090xxx (2026-09-17 · ใบสั่งขาย 12 งวด): เดิมผ่าได้ท่าเดียว — ยกช่องลงชื่อ
       ออกไปหน้าใหม่ แล้วยัดที่เหลือ (ตารางงวด+เงื่อนไข+หมายเหตุ) ลงหน้าเดียวเสมอ
       ทั้งที่ตารางงวดล้วน ๆ กินเกินหน้าได้ตั้งแต่ ~19 งวด และ 12 งวดพร้อมหมายเหตุ
       4 บรรทัดวัดจริงได้ 962px บนพื้นที่ 878px ⇒ หมายเหตุมุดใต้ท้ายกระดาษ
       (วัดด้วย Chrome: ล้น 84px · ใบ 18 งวด ล้น 356px · 24 งวด ล้น 572px)
       ตอนนี้กระจายลงหน้าท้ายเอกสารเท่าที่ต้องใช้ ตารางงวด/หมายเหตุตัดข้ามหน้าได้ */
    const slots = v4PaymentSlots(blocks, V4_GROUP_PAGE_CAPACITY);
    const paymentSlots = slots.filter((slot) => slot.installmentRange || slot.showTerms || slot.remarksRange);
    slots.forEach((slot) => {
      const hasPayment = Boolean(slot.installmentRange || slot.showTerms || slot.remarksRange);
      const paymentIndex = paymentSlots.indexOf(slot);
      pages.push({
        // หน้าท้ายเอกสารที่ไม่มีเนื้อหาชำระเงินเลย = หน้าลงชื่อ (kind เดิม 'acceptance')
        id: hasPayment
          ? (paymentSlots.length > 1 ? `payment-${paymentIndex + 1}` : 'payment')
          : 'acceptance',
        kind: hasPayment ? 'payment' : 'acceptance',
        lines: [],
        showParty: false,
        showTotals: false,
        showPayment: hasPayment,
        showSignatures: slot.showSignatures,
        installmentRange: slot.installmentRange,
        installmentsContinued: slot.installmentsContinued,
        showTerms: slot.showTerms,
        remarksRange: slot.remarksRange,
        remarksContinued: slot.remarksContinued,
      });
    });
  }

  return pages;
}

function buildSemanticPages({
  linePages,
  lines,
  installments,
  paymentMethod,
  paymentTerms,
  remarks,
  discountAmount,
}) {
  const paymentUnits = paymentContentUnits({ installments, paymentMethod, paymentTerms, remarks });
  const canCombine = linePages.length === 1
    && lines.length === 1
    && installments.length === 1
    && discountAmount === 0
    && paymentUnits <= 7;

  const pages = linePages.map((pageLines, index) => ({
    id: `items-${index + 1}`,
    kind: canCombine ? 'combined' : 'items',
    lines: pageLines,
    showParty: index === 0,
    showTotals: index === linePages.length - 1,
    showPayment: canCombine,
    showSignatures: canCombine,
  }));

  if (canCombine) return pages;

  const separateAcceptancePage = paymentUnits > 14;
  pages.push({
    id: 'payment',
    kind: 'payment',
    lines: [],
    showParty: false,
    showTotals: false,
    showPayment: true,
    showSignatures: !separateAcceptancePage,
  });

  if (separateAcceptancePage) {
    pages.push({
      id: 'acceptance',
      kind: 'acceptance',
      lines: [],
      showParty: false,
      showTotals: false,
      showPayment: false,
      showSignatures: true,
    });
  }

  return pages;
}

function scenarioInput(id) {
  switch (id) {
    case 'compact':
      return { lines: [lineAt(0, { qty: 100, unitPrice: 185 })] };
    case 'dense':
      return {
        lines: Array.from({ length: 11 }, (_, index) => lineAt(index, {
          note: index % 2 === 0 ? 'รายละเอียดควบคุมการผลิต สี กลิ่น และบรรจุภัณฑ์ตามตัวอย่างที่ลูกค้าอนุมัติ' : '',
        })),
        remarks: 'ทุกรายการต้องยืนยันตัวอย่าง สี กลิ่น และ Artwork ก่อนเริ่มผลิตจริง',
      };
    case 'multipage':
      return {
        lines: Array.from({ length: 27 }, (_, index) => lineAt(index)),
        paymentTerms: 'แบ่งชำระตามงวดที่ระบุ และเริ่มนับระยะเวลาผลิตหลังได้รับมัดจำพร้อมยืนยัน Artwork ครบถ้วน',
      };
    case 'long-content':
      return {
        customer: {
          ...BASE_QUOTE.customer,
          name: 'บริษัท ตัวอย่างผลิตภัณฑ์ดูแลผิวและเครื่องหอมเพื่อความยั่งยืนแห่งประเทศไทย จำกัด',
          address: 'เลขที่ 999/99 อาคารศูนย์นวัตกรรมผลิตภัณฑ์ ชั้น 18 ถนนสุขุมวิท แขวงคลองตันเหนือ เขตวัฒนา กรุงเทพมหานคร 10110',
        },
        lines: Array.from({ length: 6 }, (_, index) => lineAt(index, {
          description: `${PRODUCT_NAMES[index % PRODUCT_NAMES.length]} สูตรพิเศษสำหรับโครงการส่งเสริมผลิตภัณฑ์ที่เป็นมิตรต่อสิ่งแวดล้อม`,
        })),
        paymentTerms: 'ชำระมัดจำหลังยืนยันใบเสนอราคาและตัวอย่างกลิ่น จากนั้นชำระงวดผลิตเมื่ออนุมัติ Artwork และชำระยอดคงเหลือก่อนจัดส่ง โดยวันครบกำหนดอาจเลื่อนตามวันที่ได้รับข้อมูลที่ครบถ้วนจากลูกค้า',
        remarks: 'ราคาและระยะเวลาผลิตอ้างอิงจากข้อมูล ณ วันที่ออกใบเสนอราคา หากมีการเปลี่ยนสูตร ปริมาณ บรรจุภัณฑ์ Artwork จุดส่งมอบ หรือข้อกำหนดการทดสอบ บริษัทขอสงวนสิทธิ์ทบทวนราคาและกำหนดส่งใหม่ก่อนเริ่มงาน',
      };
    case 'installments':
      return {
        lines: Array.from({ length: 5 }, (_, index) => lineAt(index)),
        installments: [
          { label: 'มัดจำเริ่มโครงการ', percent: 30, trigger: 'ยืนยันใบเสนอราคา', dueRule: 'ภายใน 7 วัน', note: 'เริ่มงานหลังได้รับชำระ' },
          { label: 'อนุมัติตัวอย่าง', percent: 20, trigger: 'อนุมัติกลิ่นและสูตร', dueRule: 'ภายใน 7 วัน', note: '' },
          { label: 'เริ่มผลิต', percent: 30, trigger: 'อนุมัติ Artwork', dueRule: 'ก่อนสั่งผลิต', note: '' },
          { label: 'ส่งมอบ', percent: 20, trigger: 'สินค้าพร้อมส่ง', dueRule: 'ก่อนจัดส่ง', note: 'ชำระยอดคงเหลือทั้งหมด' },
        ],
      };
    case 'packs':
      /* ใบที่มีเลขแพ็ค (หมวด 02-001): สองบรรทัดแรก = แพ็ค × เดือน × ราคา พร้อมหมายเหตุ 4 บรรทัดแบบใบบริการจริง
         บรรทัดที่สองลดเป็นจำนวนเงิน ⇒ ตารางมีทั้งคอลัมน์แพ็คและคอลัมน์ส่วนลด (ทรงที่ช่องรายละเอียดแคบที่สุด)
         บรรทัดที่สาม = สินค้าทั่วไป · บรรทัดที่สี่ = บรรทัดพิมพ์เอง — สองบรรทัดนี้ต้องพิมพ์ขีดในคอลัมน์แพ็ค */
      return {
        lines: [
          lineAt(0, { fgCode: 'FG-PV-02-001-0001', category: 'ระบบกระจายกลิ่น', description: 'ระบบกระจายกลิ่น Signature Lobby · 1 package', note: PREVIEW_PACK_NOTE, packQty: 2, qty: 12, unitPrice: 3500 }),
          lineAt(1, { fgCode: 'FG-PV-02-001-0002', category: 'ระบบกระจายกลิ่น', description: 'ระบบกระจายกลิ่น Signature Corridor · 1 package', note: PREVIEW_PACK_NOTE, packQty: 1, qty: 12, unitPrice: 5800, discountType: 'amount', discountValue: 7200 }),
          lineAt(2),
          lineAt(3, { fgCode: '', brand: '', category: 'ค่าออกแบบ', description: 'ค่าออกแบบกลิ่นเฉพาะแบรนด์' }),
        ],
      };
    case 'standard':
    default:
      return {
        // บรรทัดที่ 2 มีส่วนลดรายบรรทัด (%) บรรทัดที่ 3 เป็นส่วนลดจำนวนเงิน — พรีวิว
        // มาตรฐานต้องเห็นคอลัมน์ส่วนลดทำงานจริงทั้งสองแบบ
        lines: Array.from({ length: 4 }, (_, index) => lineAt(index, index === 1
          ? { discountType: 'percent', discountValue: 5 }
          : (index === 2 ? { discountType: 'amount', discountValue: 3000 } : {}))),
        discount: { type: 'amount', value: 10000 },
        installments: [
          { label: 'มัดจำ', percent: 50, trigger: 'ยืนยันใบเสนอราคา', dueRule: 'ภายใน 7 วัน', note: 'เริ่มงานหลังได้รับมัดจำ' },
          { label: 'ยอดคงเหลือ', percent: 50, trigger: 'สินค้าพร้อมส่ง', dueRule: 'ก่อนจัดส่ง', note: '' },
        ],
      };
  }
}

const PREVIEW_STATUS_LABELS = { draft: 'ฉบับร่าง', approved: 'อนุมัติแล้ว', cancelled: 'ยกเลิก' };

// แปลง model ตัวอย่างใบเสนอราคา → ใบสั่งขาย (FM-SA-03) สำหรับหน้า preview:
// ต่างที่ฟอร์ม/ชื่อ/ป้ายวันที่/แถวอ้างอิง/ผู้ลงนาม/accent (steel) — ข้อมูลลูกค้า+รายการใช้ร่วม
// standard = มาตรฐานใบสั่งขายที่ป้อนเข้ามา (ร่างที่กำลังแก้) ไม่ใช่ค่าตายตัวอีกต่อไป
function toSalesOrderPreviewModel(model, state, standard) {
  const qtNumber = model.document.number;
  return {
    ...model,
    accentKey: standard.accentKey,
    standard,
    formLine: controlledFormLine(standard),
    document: {
      ...model.document,
      number: previewDocumentNumber(standard),
      dateLabel: 'วันที่ SO',
      secondaryLabel: 'กำหนดชำระ',
    },
    // ⚠️ ต้องตรงกับ referenceRows ที่ salesOrderPrint.js ส่งเข้ามาตอนพิมพ์จริง —
    // นี่เป็นคนละเส้นทางกัน พรีวิวเคยหลุดไม่ตามใบจริงมาแล้วสองรอบ (คำเรียก + ลำดับ)
    referenceRows: [
      { label: 'อ้างอิง QT', value: qtNumber },
      { label: 'สถานะเอกสาร', value: PREVIEW_STATUS_LABELS[state] || state },
      { label: 'เลขที่โครงการ', value: BASE_QUOTE.references.projectCode },
      { label: 'โครงการ', value: BASE_QUOTE.references.dealTitle },
      { label: 'ประเภทโครงการ', value: BASE_QUOTE.references.dealType },
      // ⚠️ ใบสั่งขายจริงไม่มีแถว "โทร" (salesOrderPrint ไม่ได้ส่งมา) — อย่าเติมฝั่งพรีวิว
      // ฝั่งเดียว จะเพี้ยนกับใบจริงทันที
      { label: 'ผู้เสนอราคา', value: BASE_QUOTE.references.salesOwner },
    ],
    signers: [
      // ⚠️ ช่องลงนามของ SO เป็นชุดของตัวเอง — ป้ายช่องเป็นหน่วยงาน ไม่ใช่บทบาทในเอกสาร
      // (มติผู้ใช้ 2026-08-05) ห้ามลอกคำของใบเสนอราคามาใส่
      // ต้องตรงกับ signers ที่ salesOrderPrint.js ส่งตอนพิมพ์จริง
      // ตำแหน่งเต็มแบบใบจริง (positionTitle) — ใบจริงที่ยังไม่มีใครเซ็นพิมพ์ตำแหน่งของช่องชุดเดียวกันนี้
      { label: 'ฝ่ายขาย', role: positionTitle('ae'), name: model.references.salesOwner },
      { label: 'ผู้จัดการฝ่ายขาย', role: positionTitle('ae_supervisor'), name: state === 'approved' ? (model.signature?.signerName || '') : '' },
      { label: 'ฝ่ายบัญชี', role: positionTitle('finance') },
    ],
  };
}

// options.standard = แถวมาตรฐานเอกสาร (ร่างที่กำลังแก้หรือฉบับที่เผยแพร่) — ป้อนเข้ามา
// เพื่อให้พรีวิวสะท้อน "ค่าที่กำลังตั้ง" จริง ๆ ไม่ใช่ค่าตัวอย่างตายตัว; ไม่ส่ง = ใช้ค่าเดิม
export function buildQuotationMasterPreview(
  scenarioId = 'standard',
  state = 'approved',
  templateVariant = DEFAULT_QUOTATION_MASTER_VARIANT,
  docType = 'quotation',
  options = {},
) {
  const selectedTemplate = QUOTATION_MASTER_TEMPLATE_VERSIONS.find((item) => item.id === templateVariant)
    || QUOTATION_MASTER_TEMPLATE_VERSIONS.find((item) => item.id === DEFAULT_QUOTATION_MASTER_VARIANT);
  const scenario = scenarioInput(scenarioId);
  const lines = (scenario.lines || []).map((line) => ({ ...line }));
  const subtotal = roundMoney(lines.reduce((sum, line) => sum + Number(line.lineTotal || 0), 0));
  const discount = { ...BASE_QUOTE.discount, ...(scenario.discount || {}) };
  const discountAmount = discount.type === 'percent'
    ? roundMoney(subtotal * (Number(discount.value || 0) / 100))
    : Math.min(subtotal, roundMoney(discount.value || 0));
  const afterDiscount = roundMoney(subtotal - discountAmount);
  const vatAmount = roundMoney(afterDiscount * (BASE_QUOTE.vatRate / 100));
  const totalAmount = roundMoney(afterDiscount + vatAmount);
  const installments = allocateInstallmentAmounts(totalAmount, scenario.installments || BASE_QUOTE.installments);
  const customer = { ...BASE_QUOTE.customer, ...(scenario.customer || {}) };
  const paymentMethod = scenario.paymentMethod || BASE_QUOTE.paymentMethod;
  const paymentTerms = scenario.paymentTerms || BASE_QUOTE.paymentTerms;
  const remarks = scenario.remarks || BASE_QUOTE.remarks;
  // V4 ใช้กติกาแบ่งหน้าคนละชุด (เติมเต็มหน้า + กลุ่มท้ายเอกสารไม่แตก) และคนละสเกล
  // หน่วย (px-calibrated) — ห้ามส่งความจุสเกล 14 ของ balanced เข้าโหมด fill
  // V1–V3 คงพฤติกรรมเดิมทุกประการ
  const isFilledLayout = selectedTemplate.id === 'v4';
  const firstCapacity = isFilledLayout ? v4FirstCapacity(customer) : firstPageCapacity(customer);
  const totalsReserve = v4TotalsReserve(discountAmount);
  const linePages = paginateQuotationMasterLines(lines, {
    firstCapacity,
    mode: isFilledLayout ? 'fill' : 'balanced',
    ...(isFilledLayout ? { totalsReserve } : {}),
    // ตัวอย่างของหน้าตั้งค่าเป็นใบไทยเสมอ (ป้ายและข้อความตัวอย่างเป็นไทย) — ภาษาเดียวกันต้องไปถึง buildGroupedPages ด้วย
    language: DEFAULT_QUOTATION_DOC_LANGUAGE,
  });
  const pages = isFilledLayout
    ? buildGroupedPages({
      linePages,
      installments,
      paymentMethod,
      paymentTerms,
      remarks,
      firstCapacity,
      continuationCapacity: V4_CONTINUATION_CAPACITY,
      totalsReserve,
      language: DEFAULT_QUOTATION_DOC_LANGUAGE,
    })
    : buildSemanticPages({
      linePages,
      lines,
      installments,
      paymentMethod,
      paymentTerms,
      remarks,
      discountAmount,
    });

  // มาตรฐานที่ป้อนเข้ามา (ร่างที่กำลังแก้) ทับค่าตัวอย่าง — พิมพ์รหัสแบบฟอร์มในหน้าตั้งค่า
  // แล้วต้องเห็นผลบนหัวเอกสารทันที ไม่งั้นพรีวิวกับสิ่งที่กำลังตั้งเป็นคนละเรื่อง
  const previewStandard = previewStandardOf(options.standard, docType);

  const model = {
    ...BASE_QUOTE,
    ...scenario,
    accentKey: previewStandard.accentKey,
    templateVariant: selectedTemplate.id,
    templateVersion: selectedTemplate.templateVersion,
    standard: previewStandard,
    company: { ...BASE_QUOTE.company },
    customer,
    dealTitle: BASE_QUOTE.references.dealTitle,
    references: { ...BASE_QUOTE.references },
    referenceRows: [
      { label: 'เลขที่โครงการ', value: BASE_QUOTE.references.projectCode },
      { label: 'โครงการ', value: BASE_QUOTE.references.dealTitle },
      { label: 'ประเภทโครงการ', value: BASE_QUOTE.references.dealType },
      { label: 'ผู้เสนอราคา', value: BASE_QUOTE.references.salesOwner },
      { label: 'โทร', value: BASE_QUOTE.references.salesOwnerPhone },
    ],
    document: {
      ...BASE_QUOTE.document,
      number: previewDocumentNumber(previewStandard),
      state,
      dateLabel: 'วันที่',
      dateValue: BASE_QUOTE.document.issueDate,
      secondaryLabel: 'ยืนราคาถึง',
      secondaryValue: BASE_QUOTE.document.validUntil,
    },
    discount,
    lines,
    paymentMethod,
    paymentTerms,
    remarks,
    linePages,
    pages,
    totals: { subtotal, discountAmount, afterDiscount, vatAmount, totalAmount },
    installments,
    signature: state === 'approved' ? { ...BASE_QUOTE.signature } : null,
    signers: [
      // ⚠️ ช่องแรกคือ "ผู้จัดทำ" ใช้ preparedBy ไม่ใช่ salesOwner — ต้องตรงกับ signers
      // ที่ buildQuotationMasterModel สร้างตอนพิมพ์จริง
      /* เซ็นแล้ว = ตำแหน่งเต็มแบบใบจริงที่อ่านจากหลักฐานการยื่น (positionTitle) · ยังไม่ยื่น = คำกลาง "พนักงานขาย"
         เหมือนใบจริง (มติ 2026-09-22) — 🐞 ตรวจรอบสาม: พรีวิวที่อนุมัติแล้วยังพิมพ์ "พนักงานขาย" ใต้ช่องที่เซ็นแล้ว */
      state === 'approved'
        ? { label: 'ผู้จัดทำ', role: positionTitle('ae'), esignature: { imageDataUri: PREVIEW_SIGNATURE_IMAGE, signerName: BASE_QUOTE.references.preparedBy, signerRole: '' } }
        : { label: 'ผู้จัดทำ', role: 'พนักงานขาย', name: BASE_QUOTE.references.preparedBy },
      // ตำแหน่งผู้อนุมัติอยู่บรรทัดใต้ชื่อช่องแบบใบจริง (มติ 2026-09-22) · ยังไม่อนุมัติ = "Authorized signature"
      { label: 'ผู้อนุมัติเสนอราคา', role: state === 'approved' ? positionTitle('ae_supervisor') : 'Authorized signature', esignature: state === 'approved' ? { ...BASE_QUOTE.signature } : null },
      { label: 'ผู้ยืนยันคำสั่งซื้อ', role: 'ลูกค้า' },
    ],
    watermark: state === 'draft' ? 'ฉบับร่าง' : state === 'cancelled' ? 'ยกเลิก' : '',
    formLine: controlledFormLine(previewStandard),
  };
  return docType === 'salesOrder' ? toSalesOrderPreviewModel(model, state, previewStandard) : model;
}

// ── Phase 7C (Direction B): สร้าง "model แบบ V4" จาก quotation จริง ────────────
// ใช้ pagination V4 ชุดเดียวกับ preview (paginateQuotationMasterLines mode:'fill' +
// buildGroupedPages) แล้วป้อนให้ renderer เอกสาร (quotationMasterDocument.js) เพื่อให้
// ใบพิมพ์จริง + ฉบับตรึง snapshot ใช้หน้าตา/การจัดหน้าแบบ V4 เดียวกับที่เห็นใน preview.
// "รหัส · ชื่อ" — ตัวคั่นเดียวกับที่เอกสารใช้อยู่แล้ว (รหัส FG · แบรนด์ บนบรรทัดสินค้า)
// ขาดฝั่งไหนก็เหลือเท่าที่มี ไม่ทิ้งตัวคั่นลอย
// รูปแบบ "รหัส · ชื่อ" ย้ายไปเปลือกเอกสารกลางแล้ว — ใบภาษีกับไทม์ไลน์ใช้ตัวเดียวกัน

// โครงการผูกผ่านดีล (sales_deals.projectId → projects, FK mig 0064) — select ของ
// route ที่สร้างเอกสารต้อง join project:projects(code, name) มาให้
// 🐞 เดิมอ่าน quote.deal.project.name โดยไม่มี query ไหน join projects เข้ามาเลย
//    ⇒ แถว "โครงการ" บนใบเสนอราคาพิมพ์ '-' มาตลอด
// เอกสารแยก รหัสโครงการ / ชื่อโครงการ / ชื่อดีล / ประเภทดีล คนละแถว (มติผู้ใช้ 2026-08-05)
// — ของเดิมยุบเป็น "รหัส · ชื่อ" แถวเดียว อ่านง่ายบนจอแต่ค้นหา/กระทบยอดกับระบบอื่นยาก
/* ⭐ "เลขที่โครงการ" = **รหัสดีล** (ยุบดีล/โครงการ P2d · มติเจ้าของ 13/11/2026 — คงคำว่า "โครงการ" ให้ลูกค้าเข้าใจง่าย
   ค่าเปลี่ยนจากรหัส PJ ของโครงการแม่เป็นรหัสดีล DL- · เดิมดีลไม่มีโครงการพิมพ์ "-") · ใบที่ตรึงแล้ว (issued snapshot) ไม่ขยับ
   ⚠️ route ที่ส่งใบเข้ากระดาษต้องเลือก `code` ของดีลมาด้วย (quotations/[id] · approval · revise · unaccept) */
export const quotationProjectCode = (quote) => String(quote?.deal?.code || quote?.dealCode || '').trim() || '-';
/* ⭐ ใบค่าสรรพสามิต (origin excise · ไม่มีดีล · มติเจ้าของ 29/10 จากกระดาษใบทดลอง) — แถว "โครงการ" = "ค่าภาษีสรรพสามิต" ·
   "ประเภทโครงการ" = OTHER (ไม่ใช่ขีด) · ใช้ร่วมกับกระดาษ SO ค่าสรรพสามิต (salesOrderPrint) ⇒ สองใบพูดคำเดียวกัน */
export const EXCISE_PAPER_PROJECT = Object.freeze({ th: 'ค่าภาษีสรรพสามิต', en: 'Excise tax recharge' });
export const EXCISE_PAPER_PROJECT_TYPE = 'OTHER';
export const excisePaperProject = (doc, language = 'th') => (isExciseOrder(doc) && !doc?.deal
  ? EXCISE_PAPER_PROJECT[language === 'en' ? 'en' : 'th'] : null);
export const quotationDealTitle = (quote) =>
  String(quote?.deal?.title || quote?.dealTitle || excisePaperProject(quote) || '').trim() || '-';
// ไม่มีดีลจริง (snapshot เก่าที่เหลือแต่ชื่อ) → ห้ามเดาประเภทให้ · ใบค่าสรรพสามิต = OTHER เสมอ
export const quotationDealType = (quote) => (quote?.deal
  ? dealTypeOf(quote.deal) || '-'
  : excisePaperProject(quote) ? EXCISE_PAPER_PROJECT_TYPE : '-');

// อัตราส่วนลดท้ายใบที่พิมพ์บนกระดาษ ("หัก ส่วนลด X%") — % ตัดที่ 100 ให้ตรงกับยอดที่หัก
// จริง (discountAmountOf clamp ไว้เหมือนกัน) ฝั่งบันทึกก็ clamp แล้ว (normalizeDiscountValue)
// แต่ใบเก่าที่บันทึกค่าเกินไว้ก่อนหน้านั้นยังมีอยู่ใน DB จึงต้องกันตอนแสดงด้วย
// (ส่วนลดรายบรรทัดพิมพ์ยอดเงินอย่างเดียว ไม่ผ่านทางนี้)
const printedDiscountValue = (type, value) =>
  (type === 'percent' ? Math.min(Number(value || 0), 100) : Number(value || 0));

export function buildQuotationMasterModelFromQuote(quote, options = {}) {
  const form = options.form || DOCUMENT_FORMS.quotation;
  /* ภาษาของใบนี้ (mig 0238) — ตรึงอยู่กับตัวใบ ไม่ใช่ค่าที่คนกดเลือกตอนพิมพ์
     ใบสั่งขายเดินผ่านฟังก์ชันนี้ด้วย (salesOrderPrint) แต่ไม่มีคอลัมน์นี้ ⇒ ได้ 'th'
     เหมือนเดิมทุกใบ */
  const language = docLanguageOf(options.docLanguage ?? quote.docLanguage);
  const L = quotationDocLabels(language);
  const lines = (Array.isArray(quote.lines) ? quote.lines : [])
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((line) => ({
      id: line.id,
      fgCode: line.fgCode || '',
      /* เลขหมวดของบรรทัดเพิ่มเอง (มติผู้ใช้ 2026-11-05) — พิมพ์หน้าชื่อหมวด เช่น `04-002 · ค่าจดแจ้งเลขเครื่องสำอาง`
         บรรทัด FG ไม่พิมพ์ซ้ำ เพราะรหัส FG มีหมวดอยู่ในตัว (`FG-002-04-002`)
         คีย์มีเฉพาะบรรทัดที่มีเลขหมวด — บรรทัดอื่นคงคีย์ชุดเดิม (ยาม MODEL_LINE_KEYS ในเทสต์) */
      ...(!line.fgCode && line.metadata?.categoryCode ? { categoryCode: line.metadata.categoryCode } : {}),
      brand: line.metadata?.productBrand || line.brand || '',
      /* ชื่อหมวดสินค้าตามภาษาของใบ (มติผู้ใช้ 2026-09-22) — ถอยไปอีกภาษาเหมือนชื่อสินค้า
         บรรทัดพิมพ์เอง/ใบเก่าที่ไม่มีชื่อหมวด = ไม่พิมพ์ (ไม่ใช่ขีด) */
      category: (language === 'en'
        ? line.metadata?.categoryNameEn
        : line.metadata?.categoryName) || line.metadata?.categoryName || '',
      /* ชื่อสินค้าตามภาษาของใบ แล้วค่อยตกไปอีกภาษา (มติผู้ใช้ 2026-08-20)
         ⚠️ ตกกลับไปที่ `line.description` เสมอเมื่อไม่มีคู่ภาษาในบรรทัด — บรรทัดที่
         พิมพ์เอง (ไม่ผูก FG) และใบเก่าก่อนกติกานี้ไม่มี metadata ⇒ ต้องพิมพ์ของเดิม
         ไม่ใช่ช่องว่าง */
      description: (language === 'en'
        ? line.metadata?.descriptionEn
        : line.metadata?.descriptionTh) || line.description || '',
      /* หมายเหตุรายบรรทัด: ใบภาษาอังกฤษพิมพ์คู่ภาษาของ master ได้เฉพาะตอนที่ข้อความ
         ยังไม่ถูกแก้ (noteAuto) — ข้อความที่คนออกใบพิมพ์เองไม่มีคู่แปล จึงพิมพ์ตามที่
         พิมพ์ไว้ทั้งสองภาษา (mig 0317) */
      /* + บรรทัดค่าสรรพสามิต: ราคาขายปลีกที่แจ้งไว้ (รวม VAT) เป็นบรรทัดของหมายเหตุ (เจ้าของ 26/11 · ขึ้นบรรทัดใหม่ — itemNote เป็น pre-wrap)
         อยู่ในคีย์ note เดิม ⇒ ตัวแบ่งหน้านับความสูงแถวรวมบรรทัดนี้ด้วย และคีย์ของบรรทัดคงชุดเดิม (ยาม MODEL_LINE_KEYS) */
      note: [lineNoteFor(line, language), exciseDeclaredRetailText(line, language)].filter(Boolean).join('\n'),
      qty: Number(line.qty || 0),
      // หน่วยแปลตามภาษาใบ (IS-26080025) — ต่างจากข้อความที่คนกรอกตรงที่มันมาจากลิสต์ปิด
      // ของ lib/master/units.js จึงแปลได้โดยไม่ต้องให้ใครกรอกเพิ่ม · ค่าที่ไม่อยู่ในลิสต์
      // (ของเก่า/คนพิมพ์เอง) พิมพ์ตามเดิม ไม่เดาคำแปล
      /* ⭐ บรรทัดที่มีเลขแพ็ค: หน่วยข้างจำนวนคือเดือนเสมอ ไม่ว่าหน่วยที่เก็บ/หน่วยในทะเบียนเป็นอะไร (มติเจ้าของ 08/10
         ข้อ A1 · A3 — จำนวน = จำนวนเดือน) · บรรทัดที่ไม่มีเลขแพ็ค packLineUnit คืนค่าเดิม ⇒ พิมพ์เหมือนเดิมทุกตัวอักษร */
      unit: saleUnitLabel(packLineUnit(line, line.unit || DEFAULT_SALE_UNIT), language),
      unitPrice: Number(line.unitPrice || 0),
      // ส่วนลดรายบรรทัดต้องไปถึงเอกสาร: lineTotal ที่พิมพ์คือยอด "หลังหักส่วนลดแล้ว"
      // (quoteLineNet) ถ้าไม่โชว์ส่วนลด ลูกค้าคูณ ราคา/หน่วย × จำนวน แล้วไม่ตรงกับ
      // จำนวนเงิน — เอกสารดูเหมือนคำนวณผิด (มติผู้ใช้ 2026-08-11)
      // เอกสารพิมพ์เฉพาะ "ยอดเงินที่หัก" — ชนิด/อัตราส่วนลดไม่ขึ้นกระดาษ จึงไม่ส่งต่อ
      discountAmount: Number(line.discountAmount || 0),
      lineTotal: Number(line.lineTotal || 0),
      /* เลขแพ็คต่อเดือน (mig 0407) — **มีคีย์เฉพาะบรรทัดที่มีเลขแพ็คที่ใช้ได้** บรรทัดอื่นไม่มีคีย์นี้เลย (ไม่ใช่ null)
         ⇒ โมเดลของใบเดิมมีคีย์ชุดเดิม · ตัวพิมพ์ตัดสินคอลัมน์แพ็คของทั้งใบจากคีย์นี้ (hasPackColumn) */
      ...(linePackQty(line) !== null ? { packQty: linePackQty(line) } : {}),
    }));

  const paymentPlan = quote.paymentPlan || {};
  const installments = paymentScheduleRows(paymentPlan)
    .map((row) => {
      const amount = paymentPlan.type === 'installment'
        ? Number(row.amount || 0)
        : Number(quote.totalAmount || 0);
      return {
        // ใบที่ไม่ได้แบ่งงวด: paymentScheduleRows สังเคราะห์แถว "ชำระเต็มจำนวน" ให้เอง
        // เป็นป้ายของระบบ ไม่ใช่ข้อความที่คนกรอก จึงแปลตามภาษาของใบ (ชื่องวดที่คนตั้งเอง
        // ในโหมดแบ่งงวดยังพิมพ์ตามที่พิมพ์ไว้)
        label: paymentPlan.type === 'installment' ? (row.label || '') : L.t('fullPayment'),
        note: row.note || '',
        percent: printedInstallmentPercent(row, amount, quote.totalAmount),
        amount,
      };
    });

  /* ⭐ ชื่อ/ที่อยู่ลูกค้าเดินตามภาษาของใบ (มติผู้ใช้ 2026-09-03) — ช่องอังกฤษว่างให้
     **ถอยไปไทย** กติกาเดียวกับชื่อสินค้าด้านบน (ไม่เว้นว่าง ไม่กั้นการสลับภาษา ปล่อยให้
     หน้าต่างพิมพ์เตือนแทน ดู docLanguageGaps)
     ⚠️ อ่านอย่างเดียว — คอลัมน์ไทยของใบยังเป็นค่าเดิมทุกตัวอักษร (approval fingerprint
     ของใบสั่งขายกิน customerName อยู่) และคีย์อังกฤษไม่เคยเข้า fingerprint
     ⚠️ เลือกภาษา **ที่นี่ที่เดียว** ไม่ใช่ตอนวาด เพราะ v4FirstCapacity วัดความยาว
     ชื่อ+ที่อยู่ไว้จองที่หน้าแรก — ถ้าโมเดลถือไทยแต่กระดาษพิมพ์อังกฤษ หน้าจะถูกตัดตาม
     ความยาวของอีกภาษา
     ⚠️ ใช้ headerText ตัวเดียวกับหัวเอกสาร (เว้นวรรคล้วน = ว่าง) — ค่าที่มันคืนถูก trim
     แล้ว ซึ่งไม่ขยับใบไทยเพราะทั้งชื่อและที่อยู่ถูก trim ตั้งแต่ตอนบันทึกทะเบียนลูกค้า
     (normalizeAddresses)
     ⚠️ headerText ถอยกลับ **สองทิศ** ⇒ ใบไทยที่ช่องนั้นไม่มีไทยเลยจะพิมพ์อังกฤษ ซึ่งคือ
     มติ "อย่างน้อยหนึ่งภาษา" (2026-08-22) ที่ pickDocumentAddresses ทำอยู่แล้วตั้งแต่ตอน
     แช่แข็งที่อยู่ลงใบ (billing.address || billing.addressEn) — ดีกว่าพิมพ์ขีดให้ลูกค้า */
  const customerText = (thai, english) => headerText(language, thai, english) || '-';
  const billingAddress = customerText(quote.billingAddress, quote.billingAddressEn);
  const customer = {
    name: customerText(quote.customerName, quote.customerNameEn),
    address: billingAddress,
    // ไม่มีที่อยู่จัดส่งของตัวเองเลย (ทั้งสองภาษา) = ส่งตามที่อยู่ออกบิล — ความหมายเดิม
    // ของช่องนี้บนเอกสาร ต่างกันแค่ตอนนี้ที่อยู่ออกบิลเป็นภาษาของใบแล้ว
    shippingAddress: headerText(language, quote.shippingAddress, quote.shippingAddressEn)
      || billingAddress,
    taxId: fmtTaxId(quote.customerTaxId) || '-',
    branch: quotationBranchText(quote.branchCode),
    contactName: quote.contactName || '-',
    contactPhone: quote.contactPhone || '-',
  };

  const subtotal = Number(quote.subtotal || 0);
  const discountAmount = Number(quote.discountAmount || 0);
  const totals = {
    subtotal,
    discountAmount,
    afterDiscount: subtotal - discountAmount,
    vatAmount: Number(quote.vatAmount || 0),
    totalAmount: Number(quote.totalAmount || 0),
  };
  /* ⭐ "รวม VAT แล้ว" ที่ถอด VAT แล้ว (มติเจ้าของ 03/12/2026) — ตัวตัดสินตัวเดียวกับจอ · ใบสั่งขายส่ง vatRate ของ QT ต้นทางมา */
  const vatIncluded = vatIncludedOf({ vatRate: quote.vatRate, ...totals });
  totals.preVatAmount = (Math.round(totals.totalAmount * 100) - Math.round(totals.vatAmount * 100)) / 100;

  const paymentMethod = paymentPlan.paymentMethod || '-';
  const paymentTerms = quote.paymentTerms || '-';
  const remarks = quote.notes || '-';
  // เอกสารอ้างอิงที่คนทำใบพิมพ์เอง (mig 0267) — ว่าง = ตัดแถวทิ้ง ไม่โชว์ '-'
  const referenceNote = String(quote.referenceNote || '').trim();
  // ⚠️ เดิม "ผู้เสนอราคา" = คนที่สร้างใบ ซึ่งผิดเมื่อคนทำใบไม่ใช่ AE เจ้าของดีล
  // (มติผู้ใช้ 2026-08-05): ผู้เสนอราคา = AE เจ้าของดีล — เอกสารไม่มีบทบาท "ผู้จัดทำ" แล้ว
  // ใบค่าสรรพสามิต (ไม่มีดีล) = เจ้าของดีลของ SO ต้นทาง — ตรึงชื่อไว้ใน metadata ตอนออกใบ · ใบรุ่นก่อนตรึง อ่าน sourceDeal ที่ route แนบมา
  const salesOwner = quote.deal?.ownerName || quote.metadata?.salesOwner || quote.sourceDeal?.ownerName || '-';
  // ผู้จัดทำ = **คนที่กดยื่นอนุมัติ** (มติผู้ใช้ 2026-08-17) — การกดยื่นคือจุดที่ผู้จัดทำ
  // ลงนาม (mig 0155/0156 เขียน approvalRequestedByName ให้ตอนนั้น) ไม่ใช่คนที่กดสร้างร่าง:
  // ร่างเปิดค้างได้ทั้งทีม (submit gate = inSalesEditScope) คนสร้างกับคนยื่นจึงคนละคนได้
  // ⚠️ ห้ามถอยไป metadata.preparedBy — ช่องนั้นคือ "ผู้ประสานงาน (AC)" คนละบทบาทกัน
  // (เคยเป็นค่าสำรองที่นี่ แล้วชื่อ AC ไปยืนช่องเซ็นผู้จัดทำแทนคนที่ทำจริง)
  // createdByName เหลือไว้รองรับใบก่อน mig 0156 ที่ไม่มีขั้นยื่นเท่านั้น
  const preparedBy = quote.approvalRequestedByName || quote.createdByName || '';
  // คนทำใบ = AE เจ้าของดีลหรือเปล่า — เทียบ id ก่อนเพราะชื่อซ้ำกันได้; ฉบับตรึง/ใบเก่าที่
  // ไม่มี id ครบค่อยถอยไปเทียบชื่อ (สองค่านั้นมาจาก snapshot ชุดเดียวกัน จึงเทียบกันได้)
  // ⚠️ ตัวนี้ถามถึง **ผู้สร้างร่าง** ไม่ใช่ผู้จัดทำบนเอกสาร — มันคุมว่าจะเอา
  // `createdByPhone` (เบอร์ผู้สร้าง) มาโชว์คู่ "ผู้เสนอราคา" ได้ไหม จึงต้องเทียบกับ
  // createdBy/createdByName เสมอ ห้ามใช้ตัวแปร preparedBy ที่ตอนนี้เป็นชื่อผู้ยื่น
  const preparerIsSalesOwner = quote.createdBy && quote.deal?.ownerId
    ? quote.createdBy === quote.deal.ownerId
    : Boolean(quote.createdByName) && quote.createdByName === salesOwner;
  /* เบอร์ที่โชว์คู่กับ "ผู้เสนอราคา" ต้องเป็นเบอร์ของเจ้าของดีล (= ผู้อนุมัติใบ)
     1. เบอร์ที่ตรึงไว้ตอนออกใบ — ใช้ได้เมื่อ id ที่ตรึงคู่มายังตรงกับเจ้าของดีลปัจจุบัน
        (ชื่อผู้เสนอราคาอ่านสดจากดีล เปลี่ยนมือแล้วชื่อขยับแต่เบอร์ที่ตรึงไว้ไม่ขยับ)
     2. ใบที่ออกก่อนเริ่มตรึง — ถอยไปใช้เบอร์คนทำใบ เฉพาะตอนคนทำใบเป็นเจ้าของดีลเอง
     3. นอกนั้นไม่มีเบอร์ให้แสดง ตัดแถวทิ้ง ดีกว่าให้ลูกค้าโทรไปเจอคนที่ไม่ใช่ชื่อบนใบ */
  const pinnedOwnerPhone = quote.metadata?.salesOwnerPhone || '';
  const pinnedOwnerId = quote.metadata?.salesOwnerId || '';
  const dealOwnerId = quote.deal?.ownerId || '';
  const salesOwnerPhone = pinnedOwnerPhone && (!pinnedOwnerId || !dealOwnerId || pinnedOwnerId === dealOwnerId)
    ? pinnedOwnerPhone
    : ((preparerIsSalesOwner && quote.createdByPhone) || '');

  /* ตำแหน่งใต้ "ผู้จัดทำ" = ตำแหน่งเต็มของคนที่ยื่นจริงจากหลักฐานการยื่น (`proposerEvidence.signerRole`)
     — ไม่มีหลักฐาน (ร่าง · ใบเก่า) = "พนักงานขาย" / "Sales Representative" เดิม */
  const preparedByRole = positionTitle(options.proposerEvidence?.signerRole, L.t('preparedByRole'));

  const firstCapacity = v4FirstCapacity(customer);
  const totalsReserve = v4TotalsReserve(discountAmount, vatIncluded);
  /* ภาษาของใบไปถึงตัวแบ่งหน้าทั้งสองจังหวะ — ใบแพ็ค + ส่วนลดเลือกชุดตัวอักษรต่อบรรทัดตามภาษา (หัว Pack/Month และหน่วยอังกฤษ
     ทำให้ช่องรายละเอียดของใบอังกฤษแคบกว่าใบไทย · itemTextChars) · ใบอื่นทุกใบไม่ใช้ค่านี้ */
  const linePages = paginateQuotationMasterLines(lines, { firstCapacity, mode: 'fill', totalsReserve, language });
  const pages = buildGroupedPages({
    linePages,
    installments,
    paymentMethod,
    paymentTerms,
    remarks,
    firstCapacity,
    continuationCapacity: V4_CONTINUATION_CAPACITY,
    totalsReserve,
    language,
  });

  // ลายน้ำ: ฉบับร่าง = ยังไม่ยื่น (not_submitted, mig 0155) หรือยื่นแล้วรออนุมัติ (pending)
  // หรือ override ผ่าน options (เช่น "ยกเลิก"); อนุมัติแล้วไม่มีลายน้ำ
  /* ⭐ ใบที่ถูกยกเลิก (ปุ่มยกเลิกใบของผู้อนุมัติ มติ 24/09 · หรือ SO ย้อน Won ตาม 0116) = "ยกเลิก" มาก่อน
     สถานะอนุมัติเสมอ — ใบยกเลิกคง approvalStatus เดิมไว้เป็นประวัติ (อาจเป็น approved/pending)
     🐞 เดิมใบที่ยกเลิกหลังอนุมัติพิมพ์ออกมาสะอาดเหมือนใบที่ใช้ได้ (ฉบับตรึงล่าสุดก็เสิร์ฟให้) */
  const preApproval = ['not_submitted', 'pending'].includes(quote.approvalStatus);
  const watermark = options.watermark
    || (quote.status === 'cancelled' ? L.t('cancelled') : preApproval ? L.t('draft') : '');
  // ผู้อนุมัติ: แสดงบล็อกลายเซ็นเมื่อมีชื่อผู้อนุมัติจริง (ไม่ใช่ฉบับร่าง)
  /* ตำแหน่งผู้อนุมัติ = ตำแหน่งเต็มของคนที่เซ็นจริง (มติผู้ใช้ 2026-09-22 "ชื่อ ตำแหน่ง ขอเป็นชื่อเต็ม")
     จาก `document_signature_evidence.signerRole` ของหลักฐานการอนุมัติ — ตัวตรึง (captureIssuedQuotationSnapshot)
     ส่ง `options.approverRole` มา · 🐞 เดิมอ่าน `quote.approvedByRole` ซึ่ง **ไม่มีคอลัมน์นี้จริง** ⇒ ใบที่ออกทุกใบ
     พิมพ์คำกลาง ๆ "ผู้อนุมัติ" แทนตำแหน่ง · ไม่รู้ role = คำกลางเดิม */
  /* ⭐ ตำแหน่งอยู่ **บรรทัดใต้ชื่อช่อง** แทนคำ "Authorized signature" (มติผู้ใช้ 2026-09-22 "ย้าย") —
     ตำแหน่งเดียวกับช่องของ SO/FM-SA-04 · บรรทัดวันที่เหลือแค่วันที่ · ไม่รู้ตำแหน่ง/ยังไม่อนุมัติ = "Authorized signature" เดิม */
  const approverPosition = options.approverRole
    ? positionTitle(options.approverRole, 'Authorized signature')
    : 'Authorized signature';
  const signature = !preApproval && quote.approvedByName
    ? {
      signerName: quote.approvedByName,
      signerRole: '',
      signedAt: quote.approvedAt ? fmtDate(quote.approvedAt) : '',
      evidenceId: quote.signatureEvidenceId || '',
      // รูปลายเซ็นจริงของผู้อนุมัติ (ดึงจาก signature evidence ตอนตรึง snapshot ฝั่ง server)
      // ไม่มี → signatureBox (documentShell) หล่นไปแสดงกล่องข้อความ "ลายเซ็นอิเล็กทรอนิกส์" แทน
      imageDataUri: options.approverSignatureImage || null,
    }
    : null;

  // บล็อกบริษัท: ใช้ข้อมูลที่เผยแพร่ (options.company) ถ้ามี — ไม่งั้น fallback constants
  const company = resolveCompanyBlock(options.company);

  return {
    templateVariant: 'v4',
    templateVersion: QUOTATION_MASTER_TEMPLATE_VERSION,
    accentKey: options.accentKey || 'terracotta',
    // ภาษาที่เรนเดอร์ต้องใช้ — ส่งไปกับ model ไม่ให้ฝั่งเรนเดอร์ต้องไปอ่าน quote เอง
    docLanguage: language,
    company: {
      nameTh: company.legalNameTh,
      nameEn: company.legalNameEn,
      address: company.address,
      // ที่อยู่จดทะเบียนภาษาอังกฤษ (organization_settings.registeredAddressEn, mig 0120)
      // ยังไม่ได้กรอก → ใบอังกฤษถอยไปใช้ที่อยู่ไทย ดีกว่าเว้นที่อยู่บริษัทว่างบนเอกสาร
      addressEn: company.addressEn || '',
      taxId: company.taxId,
      phone: company.phone,
      line: company.line,
      website: company.website,
    },
    standard: { titleTh: options.documentTitleTh || 'ใบเสนอราคา', titleEn: form.title },
    formLine: documentFormLine(form),
    document: {
      number: options.documentNumber || quote.quoteNumber || '-',
      dateLabel: options.dateLabel || L.t('issueDate'),
      dateValue: options.dateValue !== undefined ? options.dateValue : (quote.quoteDate ? fmtDate(quote.quoteDate) : '-'),
      secondaryLabel: options.secondaryLabel || L.t('validUntil'),
      secondaryValue: options.secondaryValue !== undefined ? options.secondaryValue : (quote.validUntil ? fmtDate(quote.validUntil) : '-'),
    },
    customer,
    // ชื่อดีลไว้ประกอบชื่อไฟล์ตอนบันทึก PDF (รหัสเอกสาร_ชื่อลูกค้า_ชื่อดีล) — เก็บเป็น
    // field ของตัวเอง ไม่ให้ฝั่งเรนเดอร์ต้องไปงมเอาจาก referenceRows ซึ่งเป็นข้อมูลสำหรับ
    // "แสดงผล" และลำดับ/คำเปลี่ยนได้ตลอด
    dealTitle: options.dealTitle !== undefined ? options.dealTitle : quotationDealTitle(quote),
    // referenceRows/signers ต่างกันตามชนิดเอกสาร — ผู้เรียก (เช่น SO) ส่ง options มา override ได้
    referenceRows: options.referenceRows || [
      // "โครงการ" บนเอกสาร = ดีล (มติผู้ใช้ 2026-08-05) — ลูกค้ามองงานที่สั่งเป็นโครงการ
      // ของตัวเอง · เลขที่โครงการ = รหัสดีล (P2d · เดิมเป็นรหัส PJ ของโครงการแม่)
      { label: L.t('projectCode'), value: quotationProjectCode(quote) },
      { label: L.t('project'), value: excisePaperProject(quote, language) || quotationDealTitle(quote) },
      { label: L.t('projectType'), value: quotationDealType(quote) },
      { label: L.t('salesOwner'), value: salesOwner },
      ...(salesOwnerPhone ? [{ label: L.t('phone'), value: salesOwnerPhone }] : []),
      // เอกสารอ้างอิง (มติผู้ใช้ 2026-08-17) — ข้อความอิสระที่คนทำใบพิมพ์เอง เช่น
      // "อ้างถึง PO-1234 ลว. 5 ส.ค. 69" · ไม่กรอก = ไม่มีแถวนี้ ไม่ใช่แถวว่าง
      ...(referenceNote ? [{ label: L.t('referenceNote'), value: referenceNote }] : []),
    ],
    signers: options.signers || [
      // ช่องแรก = "ผู้จัดทำ" คนที่ลงมือทำใบนี้จริง (มติผู้ใช้ 2026-08-05) — คนละคนกับ
      // "ผู้เสนอราคา" ในบล็อกอ้างอิงซึ่งเป็น AE เจ้าของดีลได้ ห้ามเอา salesOwner มาเป็น
      // ค่าสำรองของช่องนี้ เพราะจะกลายเป็นชื่อคนที่ไม่ได้ทำใบไปยืนคู่ลายเซ็น
      // ⚠️ มีหลักฐานการลงนามเมื่อไร ใช้ชื่อ "คนที่เซ็นจริง" (evidence.signerName) มาก่อน
      // ใบที่ยื่นตั้งแต่ mig 0155 มีหลักฐานการลงนาม →
      // โชว์วันที่ + Evidence เหมือนช่องผู้อนุมัติ (options.proposerEvidence);
      // ใบเก่าที่ไม่มีหลักฐาน = stamp เชิงภาพ → signatureBox ข้าม 2 บรรทัดนั้นให้เอง;
      // ไม่มีรูปเลย → ช่องเซ็นเปล่าเดิม
      options.proposerSignatureImage
        ? {
          label: L.t('preparedBy'),
          role: preparedByRole,
          esignature: {
            imageDataUri: options.proposerSignatureImage,
            signerName: options.proposerEvidence?.signerName || preparedBy,
            signerRole: '',
            signedAt: options.proposerEvidence?.signedAt ? fmtDate(options.proposerEvidence.signedAt) : '',
            evidenceId: options.proposerEvidence?.id || '',
          },
        }
        : { label: L.t('preparedBy'), role: preparedByRole, name: preparedBy },
      // "Authorized signature" เป็นอังกฤษอยู่แล้วทั้งสองภาษา — คำที่ใช้กันบนเอกสารการค้า
      { label: L.t('approvedBy'), role: signature ? approverPosition : 'Authorized signature', esignature: signature },
      { label: L.t('confirmedBy'), role: L.t('confirmedByRole') },
    ],
    lines,
    totals,
    discount: {
      type: quote.discountType || 'amount',
      value: printedDiscountValue(quote.discountType, quote.discountValue),
    },
    vatRate: Number(quote.vatRate || 0),
    vatIncluded,
    installments,
    paymentMethod,
    paymentTerms,
    remarks,
    signature,
    watermark,
    linePages,
    pages,
  };
}
