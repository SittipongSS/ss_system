"use client";
import { TableScroll } from "@/components/ui/Table";

// ตารางรายการสินค้า/บริการ + สรุปท้ายใบ (ส่วนลด/VAT/ยอดรวม) ของใบเสนอราคา —
// component เดียวใช้ทั้งหน้าสร้าง (/sa/quotations/new) และหน้าแก้ไข ([id])
// ตามกฎ AGENTS.md: ฟอร์มสร้าง/แก้ต้องเป็นชุดเดียวกัน ต่างได้แค่โหมดผ่าน props.
// ยอดเงินคิดจริงที่ server — ที่นี่พรีวิวด้วยสูตรเดียวกัน (quoteTotals จาก lib กลาง)
// ⭐ เซลล์ของบรรทัด (หัวคอลัมน์ · FG · จำนวน/ราคา/ส่วนลด/จำนวนเงิน) และกล่องตารางอยู่ที่ QuoteLineCells —
//   ชุดเดียวกับบรรทัดโซนของใบสั่งขายย้อนหลัง (มติเจ้าของ 23/09: สองฟอร์มต้องไม่ต่างกัน) · แก้ที่นั่นที่เดียว
import { useEffect, useMemo, useState } from "react";
import ReadableText from "@/components/ui/ReadableText";
import { QUOTE_VAT_INCLUDED, preVatOfIncluded, quoteTotals, vatTotalsRows } from "@/lib/salesPlanning";
import { fmtMoney, fmtNumber, naText, NA } from "@/lib/format";
import { lineNoteEdit, manualLineCategoryPatch, quoteLineFromProduct } from "@/lib/sales/quoteLines";
import { exciseDeclaredRetailText } from "@/lib/excise/exciseCharge";
import { cachedFetchJson } from "@/lib/apiCache";
import ProductCategorySelect from "@/components/ui/ProductCategorySelect";
import { findCategoryByCode } from "@/lib/master/productCategoryOptions";
import { productCategoryName } from "@/lib/master/productIdentity";
import { DEFAULT_SALE_UNIT } from "@/lib/master/units";
import { productSelectOptions } from "@/components/master/productOption";
import styles from "./QuotationLineItems.module.css";
import Textarea from "@/components/ui/Textarea";
import { SERVICE_PACKS_LABEL, SERVICE_ROUNDS_LABEL, SERVICE_ROUNDS_UNIT, lineIsServicePackage } from "@/lib/sales/serviceOrders";
import { packLineUnit } from "@/lib/sales/linePacks";
import { PACK_COLUMN_LABEL, hasPackColumn, linePackQty } from "@/lib/sales/linePackView";
import { quoteLinesPackView } from "@/lib/sales/linePackEdit";
import {
  QuoteLineActionsHead, QuoteLineFgInfo, QuoteLineHeadCells, QuoteLineIndexCell, QuoteLineIndexHead,
  QuoteLineInstallationPoint, QuoteLineItemCell, QuoteLineMoneyCells, QuoteLineProductPicker, QuoteLineRemoveCell,
  QuoteLineTotals, QuoteLineTotalsEditor, QuoteLinesEmptyRow, QuoteLinesTable,
} from "./QuoteLineCells";

export const newProductLine = () => ({
  _lineKind: "product", productId: null, fgCode: null, description: "", qty: 1, unit: DEFAULT_SALE_UNIT, unitPrice: 0,
  discountType: null, discountValue: 0, source: "manual",
});
export const newManualLine = () => ({
  _lineKind: "manual", productId: null, fgCode: null, description: "", qty: 1, unit: DEFAULT_SALE_UNIT, unitPrice: 0,
  discountType: null, discountValue: 0, source: "manual",
});

/* โทนของแถบเน้นท้ายตาราง (`highlightRows[].tone`) — ไม่ส่ง = เขียว (ค่าเดิมทุก px)
   ⭐ `warning`/`neutral` เพิ่มตอนหน้าใบสั่งขายโชว์ยอดสามกอง (มติผู้ใช้ 2026-09-11 · mig 0353):
     success = Actual (อนุมัติแล้ว) · warning = รออนุมัติ (ห้ามเขียว) · neutral = ยอดของใบเฉย ๆ
   ⚠️ อ้างคลาสตรง ๆ ทีละตัว ไม่ประกอบชื่อ — ด่าน CSS กำพร้าต้องมองเห็นทุกคลาส */
const HIGHLIGHT_TONE = {
  success: styles.successTotal,
  danger: styles.dangerTotal,
  warning: styles.warningTotal,
  neutral: styles.neutralTotal,
};

/* ค่าของป้าย "แต่ละครั้งกี่แพ็ค" (PR-D · ป้าย = SERVICE_PACKS_LABEL ตามมติ 29/09) — จำนวนเต็มบวกเท่านั้น · ไม่รู้ = ขีด
   ⚠️ ว่าง ≠ 0 (`Number(null)` = 0) · ค่าที่ไม่ใช่จำนวนเต็มบวกห้ามขึ้นเป็น "0 แพ็ค" */
const packsPerRoundText = (value) => {
  if (value === null || value === undefined || value === "") return NA;
  const packs = Number(value);
  return Number.isInteger(packs) && packs > 0 ? `${fmtNumber(packs)} แพ็ค` : NA;
};

/* หมายเหตุรายบรรทัดฝั่งอ่าน ("หมายเหตุ: …") — ตัวเดียวของตารางอ่านอย่างเดียว และของช่องแก้หมายเหตุบนใบสั่งขาย
   (`SalesOrderLineNote` · มติเจ้าของ 25/11/2026) ⇒ หน้าตาของหมายเหตุตอนไม่ได้แก้ตรงกันทุกจอ */
/* บรรทัดค่าสรรพสามิต: ราคาขายปลีกที่แจ้งไว้ (รวม VAT) ใต้รายการ — คำเดียวกับใบพิมพ์ (`exciseDeclaredRetailText` · เจ้าของ 26/11)
   บรรทัดอื่น = ไม่วาด */
export function ExciseDeclaredRetail({ line }) {
  const text = exciseDeclaredRetailText(line);
  if (!text) return null;
  return <span className={styles.exciseDeclared}>{text}</span>;
}

export function QuoteLineNoteRead({ note }) {
  if (!note) return null;
  return (
    <span className={styles.noteReadonly}>
      <strong>หมายเหตุ:</strong>
      <ReadableText text={note} lines={2} />
    </span>
  );
}

export function QuotationReadOnlyLineItems({
  lines = [],
  /* ⭐ `showServiceRounds` — โชว์ "จำนวนรอบบริการ: n เดือน" (`SERVICE_ROUNDS_LABEL` · มติ 29/09 · หน่วย `SERVICE_ROUNDS_UNIT` ·
     มติเจ้าของ 08/10 รอบสอง) ใต้คำอธิบายของบรรทัดหมวด 02-001 — ต่อจากป้าย "รอบละกี่แพ็ค" เมื่อเปิดทั้งคู่ (แพ็คก่อนจำนวนรอบบริการ)
     ⚠️ ปิดไว้เป็นค่าตั้งต้นโดยตั้งใจ: คอมโพเนนต์นี้ใช้ทั้งใบเสนอราคาและใบสั่งขาย
     แต่จำนวนรอบเป็นของ **ใบสั่งขาย** ที่เดียว (มติผู้ใช้ 2026-08-31 รอบสอง)
     ⇒ เปิดทั่วไป = ใบเสนอราคาโชว์ขีดค้างไว้ทุกใบตลอดกาล */
  showServiceRounds = false,
  /* ⭐ `showInstallationPoint` — โชว์ "ไซต์ · โซน" ของบรรทัดใบสั่งขายย้อนหลัง (`line.installationPoint` · mig 0374)
     ใต้คำอธิบาย ตรงเดียวกับรอบบริการ — ใบย้อนหลังหนึ่งบรรทัดคือหนึ่งโซน ⇒ ตารางต้องบอกว่าบรรทัดไหนของโซนไหน
     (บรรทัด "12 แพ็คเกจ × 3,500" สี่บรรทัดที่เหมือนกันทุกตัวอักษรอ่านไม่ออกว่าต่างกันตรงไหน — มติ 23/09)
     ⚠️ ปิดเป็นค่าตั้งต้น เหตุผลเดียวกับ showServiceRounds: บรรทัดของใบเสนอราคาไม่มีโซน */
  showInstallationPoint = false,
  /* ⭐ `showPacksPerRound` — ป้าย "รอบละกี่แพ็ค" (`SERVICE_PACKS_LABEL` · มติ 29/09) **ก่อน** ป้ายจำนวนรอบบริการ (มติเจ้าของ 08/10 รอบสอง ·
     บรรทัดหมวด 02-001 · `line.packsPerRound`)
     ของขั้น ④ ของฟอร์มคีย์ใบย้อนหลัง (PR-D · มติเจ้าของ 26/09 A3/O9 · mig 0394) — แพ็คต่อรอบเป็นช่องของ **โซน**
     คนละช่องกับจำนวนของบรรทัด (เงิน: 1 ชุด × 12 เดือน) ⇒ ต้องอ่านแยกจากคอลัมน์ "จำนวน"
     ⚠️ ปิดเป็นค่าตั้งต้น เหตุผลเดียวกับ showServiceRounds: บรรทัดของใบเสนอราคา/หน้าใบสั่งขายไม่พกช่องนี้ */
  showPacksPerRound = false,
  summaryRows = [],
  grandTotal,
  grandTotalLabel = "ยอดรวมทั้งสิ้น",
  highlightRows = [],
  emptyText = "ยังไม่มีรายการ",
  /* ⭐ `renderLineNote(line, index)` — วาดช่องหมายเหตุของบรรทัดแทนตัวอ่านอย่างเดียว (หน้าใบสั่งขายส่ง `SalesOrderLineNote`
     ที่แก้หมายเหตุได้ · มติเจ้าของ 25/11/2026) · ไม่ส่ง = หมายเหตุอ่านอย่างเดียวตามเดิม (ใบเสนอราคา · ฟอร์มสร้างใบสั่งขาย · ใบย้อนหลัง)
     ⚠️ ช่องอื่นของตารางยังอ่านอย่างเดียวทั้งหมด — บรรทัดใบสั่งขายเป็น snapshot จากใบเสนอราคา หมายเหตุคือข้อยกเว้นที่มีด่านของตัวเอง */
  renderLineNote = null,
  /* ⭐ ใบ "รวม VAT แล้ว" (มติเจ้าของ 03/12/2026 · docs/vat-included-split.md) — ผู้เรียกตัดสินด้วย `vatIncludedOf(ใบ)`
     · `vatIncluded` = ใต้ราคาต่อหน่วยมี "ก่อน VAT x" (โชว์อย่างเดียว)
     · `breakdownRows` = แถวใต้ยอดรวมทั้งสิ้น (`vatTotalsRows().afterTotal`: มูลค่าก่อน VAT + VAT 7% (รวมในราคาแล้ว))
     ไม่ส่ง = ตารางเดิมทุกตัวอักษร (ใบบวก VAT · ใบย้อนหลังที่ยังไม่ถอด) */
  vatIncluded = false,
  breakdownRows = [],
}) {
  /* ⭐ คอลัมน์ "แพ็ค/เดือน" (mig 0407 · งวด PR-2 · docs/qt-pack-column.md) — ตัดสิน **ทั้งตาราง** จากบรรทัดเอง:
       มีบรรทัดที่มีเลขแพ็คอย่างน้อยหนึ่งบรรทัด = ทุกแถวได้ช่องนี้ (แถวที่ไม่มีขึ้นขีด) · ไม่มีเลย = ตารางเดิมทุกช่อง (ใบเดิมหน้าตาเดิม)
       ผู้เรียกไม่ต้องส่งอะไร (ใบสั่งขาย · สร้างใบสั่งขาย · ขั้น ④ ของใบย้อนหลัง · การ์ดราคาของงานบริการ)
     ⚠️ ตารางว่าง = ไม่มีคอลัมน์ ⇒ `colSpan` ของแถวว่างไม่ต้องขยับ */
  const showPack = hasPackColumn(lines);
  return (
    <>
      <TableScroll family="editable" minWidth={760} className={styles.linesContainer}>
        <table className={`premium-table ${styles.readOnlyTable}`}>
          <thead>
            <tr>
              <th className={styles.rowNumber}>#</th>
              <th>รหัส / รายละเอียด</th>
              {showPack ? <th className={`num ${styles.packHead}`}>{PACK_COLUMN_LABEL}</th> : null}
              <th className="num">จำนวน</th>
              <th>หน่วย</th>
              <th className="num">ราคาต่อหน่วย</th>
              <th className="num">ส่วนลด</th>
              <th className="num">รวม</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
                  <tr key={line.id || index}>
                    <td className={styles.rowNumber}>{index + 1}</td>
                    <td>
                      <div className={styles.readOnlyDescription}>
                        {/* รหัส FG · ชื่อหมวดสินค้า (มติผู้ใช้ 2026-09-22) — หมวดเป็น snapshot ในบรรทัด
                            ใบเก่าที่ยังไม่มี server เติมให้ตอนเปิดใบ (fillMissingLineCategories) */}
                        {/* บรรทัดเพิ่มเองไม่มีรหัส FG แต่มีหมวดที่คนออกใบเลือกไว้ได้ (มติผู้ใช้ 2026-09-27) */}
                        {(line.fgCode || productCategoryName(line)) ? (
                          <small>{[line.fgCode, productCategoryName(line)].filter(Boolean).join(" · ")}</small>
                        ) : null}
                        <ReadableText text={line.description} lines={3} />
                        {showInstallationPoint ? <QuoteLineInstallationPoint point={line.installationPoint} /> : null}
                        {/* มติเจ้าของ 08/10 รอบสอง: แพ็คก่อนจำนวนรอบบริการ · หน่วยของจำนวนรอบบริการ = "เดือน" (ที่เดียว: serviceOrders.js) */}
                        {showPacksPerRound && lineIsServicePackage(line) ? (
                          <span className={styles.serviceRoundsTag}>
                            {SERVICE_PACKS_LABEL}: <strong>{packsPerRoundText(line.packsPerRound)}</strong>
                          </span>
                        ) : null}
                        {showServiceRounds && lineIsServicePackage(line) ? (
                          <span className={styles.serviceRoundsTag}>
                            {SERVICE_ROUNDS_LABEL}: <strong>{line.serviceRounds ? `${fmtNumber(line.serviceRounds)} ${SERVICE_ROUNDS_UNIT}` : NA}</strong>
                          </span>
                        ) : null}
                        {renderLineNote ? renderLineNote(line, index) : <QuoteLineNoteRead note={line.metadata?.note} />}
                        <ExciseDeclaredRetail line={line} />
                      </div>
                    </td>
                    {/* data-label = ป้ายที่ใช้ตอนตารางแปลงเป็นการ์ดบนจอแคบ (หัวตารางถูกซ่อน) */}
                    {/* แถวที่ไม่มีเลขแพ็ค: ขีดในตาราง · ซ่อนทั้งบรรทัดในโหมดการ์ด (`packNA`) — ไม่ต้องมีบรรทัด "แพ็ค/เดือน —" */}
                    {showPack ? (
                      <td className={linePackQty(line) === null ? `num mono ${styles.packNA}` : "num mono"} data-label={PACK_COLUMN_LABEL}>
                        {linePackQty(line) === null ? NA : fmtNumber(linePackQty(line))}
                      </td>
                    ) : null}
                    <td className="num mono" data-label="จำนวน">{naText(line.qty)}</td>
                    {/* บรรทัดที่มีเลขแพ็ค: หน่วยของจำนวน = "เดือน" เสมอ (`packLineUnit` · มติ A1 · A3) · บรรทัดอื่นหน่วยที่เก็บตามเดิม */}
                    <td data-label="หน่วย">{naText(packLineUnit(line, line.unit))}</td>
                    <td className="num mono" data-label="ราคาต่อหน่วย">
                      {fmtMoney(line.unitPrice)}
                      {vatIncluded && Number(line.unitPrice) > 0 ? <span className={styles.preVatNote}>ก่อน VAT {fmtMoney(preVatOfIncluded(line.unitPrice))}</span> : null}
                    </td>
                    <td className="num mono" data-label="ส่วนลด">{Number(line.discountAmount || 0) > 0 ? fmtMoney(line.discountAmount) : NA}</td>
                    <td className={`num mono ${styles.lineAmount}`} data-label="รวม">{fmtMoney(line.lineTotal)}</td>
                  </tr>
            ))}
            {!lines.length ? <tr><td colSpan={7} className={styles.emptyRows}>{emptyText}</td></tr> : null}
          </tbody>
        </table>
      </TableScroll>

      {/* กล่องสรุปท้ายตาราง = ตัวเดียวกับท้ายบรรทัดโซนของฟอร์มคีย์ใบย้อนหลัง (QuoteLineTotals) */}
      <QuoteLineTotals rows={summaryRows} grandTotal={grandTotal} grandTotalLabel={grandTotalLabel} breakdownRows={breakdownRows}>
        {highlightRows.map((row, index) => (
          <div key={row.id || row.label || index} className={`${styles.highlightTotal} ${HIGHLIGHT_TONE[row.tone] || styles.successTotal}`}>
            <span>{row.label}</span>
            <strong className="mono">{naText(row.value)}</strong>
          </div>
        ))}
      </QuoteLineTotals>
    </>
  );
}

export default function QuotationLineItems({
  lines,
  onChange,
  editable = true,
  products = [],
  discountType,
  discountValue,
  vatRate,
  onDiscountChange,
  onVatRateChange,
  /* ⭐ งวด PR-3 (มติเจ้าของ 08/10 ข้อ A2 "บังคับใส่"): คนกดบันทึก/ยื่นแล้วและยังมีช่อง "แพ็ค/เดือน" ที่ต้องแก้ ⇒ แถวที่ค้างขึ้นขอบแดง
     พร้อมข้อความใต้ช่อง · หน้าเป็นคนส่ง (`useQuoteLinePackGate().errorsShown`) — ค่าตั้งต้นปิด = ไม่มีอะไรแดงก่อนกด */
  packErrorsShown = false,
  /* ⭐ บรรทัดที่ **เก็บไว้** ของใบนี้ (หน้าใบส่ง `quote.lines` · หน้าสร้างไม่ส่ง) — ให้กฎฝั่งจอรู้ว่าบรรทัดไหนคือบรรทัดเก่าที่เก็บไว้โดยไม่มี
     เลขแพ็คและยังไม่มีใครแตะ (บรรทัดชนิดเดียวที่ช่องว่างยังโชว์ยอดที่เก็บไว้ — มติ A4) · ตัดสินจากแถวที่เก็บ ไม่ใช่จากยอดอย่างเดียว
     (บรรทัดที่เก็บเลขแพ็ค 1 แล้วถูกลบเลข ยอดเท่าเดิมพอดี แต่ถูกแก้แล้ว ⇒ ต้องเป็นขีด · รีวิว 09/10) */
  storedLines = null,
}) {
  // มาตรฐาน dropdown สินค้าทั้งระบบ: รหัส · แบรนด์ / ชื่อสินค้า · ปริมาตร
  // + ชื่อหมวดสินค้าต่อท้ายรหัส · แบรนด์ (มติผู้ใช้ 2026-09-22 — เฉพาะเอกสารขาย)
  const productOptions = useMemo(
    () => productSelectOptions(products, undefined, { withCategory: true }),
    [products],
  );

  /* ทะเบียนหมวดสินค้าให้บรรทัด "เพิ่มรายการเอง" เลือก (มติผู้ใช้ 2026-09-27) — โหลดในตัวตาราง
     ไม่ใช่ที่หน้า เพราะหน้าสร้างกับหน้าแก้ต้องได้ของชุดเดียวกัน · GET เปิดให้ทุกคนที่ล็อกอิน (cache 5 นาทีฝั่ง server)
     โหลดไม่ได้ = ตัวเลือกว่าง แต่บรรทัดยังพิมพ์/บันทึกได้ (หมวดไม่บังคับ) */
  const [categories, setCategories] = useState([]);
  const hasManualLine = editable && (lines || []).some((line) => line._lineKind === "manual");
  useEffect(() => {
    if (!hasManualLine) return undefined;
    let alive = true;
    cachedFetchJson("/api/product-types")
      .then((rows) => { if (alive) setCategories(Array.isArray(rows) ? rows : []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [hasManualLine]);

  const totals = useMemo(() => quoteTotals(lines, {
    discountType: discountType || null,
    discountValue: discountValue || 0,
    vatRate: vatRate || 0,
  }), [lines, discountType, discountValue, vatRate]);
  /* ⭐ "รวม VAT แล้ว" (มติเจ้าของ 03/12/2026 · docs/vat-included-split.md): ราคาก่อน VAT ใต้ราคา/หน่วยทุกบรรทัด +
     ใต้ยอดรวมทั้งสิ้นแตกเป็น มูลค่าก่อน VAT / VAT 7% (รวมในราคาแล้ว) — ยอดยังเป็นขีดเมื่อยังมีบรรทัดที่ไม่มียอด */
  const vatIncluded = Number(vatRate || 0) === QUOTE_VAT_INCLUDED;

  const setLine = (index, patch) => onChange?.(lines.map((line, lineIndex) => (
    lineIndex === index ? { ...line, ...patch } : line
  )));
  const removeLine = (index) => onChange?.(lines.filter((_, lineIndex) => lineIndex !== index));
  /* ⭐ คอลัมน์ "แพ็ค/เดือน" (mig 0407 · docs/qt-pack-column.md)
     · โหมดอ่าน/จออนุมัติ (งวด PR-2 — ไม่เปลี่ยน): ขึ้นเมื่อมีบรรทัดที่มีเลขแพ็ค โชว์อย่างเดียว · ใบที่ไม่มีเลขแพ็คได้ตารางเดิมทุกช่อง
     · โหมดแก้ (งวด PR-3 · มติเจ้าของ 08/10 ข้อ A2–A4): กฎฝั่งจอ (`quoteLinesPackView`) คิดให้ทั้งตาราง — คอลัมน์ขึ้นเมื่อมีบรรทัด
       หมวด 02-001 หรือบรรทัดที่ถือตัวเลขอยู่ · แต่ละบรรทัดได้ `packEdit` (ช่องกรอก/ขีด · ยอดเป็นขีดเมื่อยังไม่กรอก · สูตร · ยอดเดิม)
       ⚠️ คิดเฉพาะตอน `editable` — โหมดอ่านไม่มี packEdit เลย เซลล์จึงเป็นของงวด PR-2 ทุกตัวอักษร */
  const packView = useMemo(
    () => (editable ? quoteLinesPackView(lines, products, { errorsShown: packErrorsShown, storedLines }) : null),
    [editable, lines, products, packErrorsShown, storedLines],
  );
  const showPacks = packView ? packView.showColumn : hasPackColumn(lines);
  const packRequired = Boolean(packView?.rows.some((row) => row.required));
  /* ยังมีบรรทัดที่ไม่มียอด ⇒ ยอดรวมท้ายตารางขึ้นขีดทุกช่อง (ยอดที่นับช่องว่างเป็นหนึ่งแพ็ค = ค่าตั้งต้นเงียบ) · โหมดอ่าน = false เสมอ */
  const packPending = Boolean(packView?.pending);
  const productOf = (line) => (line.productId ? products.find((item) => item.id === line.productId) || null : null);

  // ราคาขายในใบ = ราคาผลิต (costPrice) ทั้งระบบ (มติ 2026-07-19) — ตรงกับที่ server enforce ตอนบันทึก;
  // retailPriceIncVat มีไว้คำนวณสรรพสามิตเท่านั้น · บรรทัดหลังเลือกสินค้ามาจาก quoteLineFromProduct
  // ตัวเดียวกับบรรทัดโซนของใบสั่งขายย้อนหลัง (หน่วย/ราคา/หมวด/หมายเหตุประจำสินค้า — เหตุผลเต็มอยู่ใน lib)
  const selectLineProduct = (index, productId) => {
    const product = products.find((item) => item.id === productId);
    if (!product) return;
    onChange?.(lines.map((line, lineIndex) => (lineIndex === index ? quoteLineFromProduct(line, product) : line)));
  };

  return (
    <>
      {/* ใบเก่าที่บรรทัดหมวด 02-001 ยังไม่มีเลขแพ็ค (มติ A4: กรอกตอนแก้) — บอกก่อนกดว่าต้องแยกจำนวนเดิมอย่างไร · ไม่แดง */}
      {packView?.resplitHint ? <p className={styles.packHint}>{packView.resplitHint}</p> : null}
      <QuoteLinesTable>
        <thead>
          <tr>
            <QuoteLineIndexHead />
            <QuoteLineHeadCells showPacks={showPacks} packRequired={packRequired} />
            {editable && <QuoteLineActionsHead />}
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={line.id || index} className="premium-row">
              <QuoteLineIndexCell index={index} />
              <QuoteLineItemCell>
                {editable && line._lineKind === "product" && (
                  <QuoteLineProductPicker
                    value={line.productId}
                    onChange={(productId) => selectLineProduct(index, productId)}
                    name={`รายการ ${index + 1}`}
                    options={productOptions}
                  />
                )}
                {/* หมวดสินค้าของบรรทัดเพิ่มเอง — ลำดับเดียวกับบรรทัด FG: หมวด → รายละเอียด → หมายเหตุ
                    (มติผู้ใช้ 2026-09-27) · เก็บลง metadata คีย์เดียวกับหมวดของ FG ⇒ ใบพิมพ์/SO อ่านได้เลย */}
                {editable && line._lineKind === "manual" && !line.productId && !line.fgCode && (
                  <ProductCategorySelect
                    categories={categories}
                    value={line.metadata?.categoryCode || ""}
                    /* เปลี่ยนหมวดออกจาก 02-001 (หรือเป็น "ไม่ระบุ") ขณะบรรทัดถือเลขแพ็ค = ล้างเลขนั้นตรงนี้ ต่อหน้าคนที่เปลี่ยน
                       (ยอดบนจอเปลี่ยนตามทันที) — เซิร์ฟเวอร์ไม่ล้างให้ มันปฏิเสธ (manualLineCategoryPatch · quoteLines.js) */
                    onChange={(code) => setLine(index, manualLineCategoryPatch(line, code ? findCategoryByCode(categories, code) : null))}
                    label={null}
                    ariaLabel={`หมวดสินค้า รายการ ${index + 1}`}
                  />
                )}
                {!editable && !line.productId && !line.fgCode && productCategoryName(line) && (
                  <span className={styles.manualCategory}>{productCategoryName(line)}</span>
                )}
                {(line.productId || line.fgCode) ? (
                  <QuoteLineFgInfo line={line} product={productOf(line)} editable={editable} />
                ) : (
                  editable ? (
                    <input
                      className="premium-input"
                      value={line.description || ""}
                      placeholder={line._lineKind === "product" ? "รายละเอียดสินค้าจะเติมอัตโนมัติ" : "รายละเอียด"}
                      onChange={(event) => setLine(index, { description: event.target.value })}
                    />
                  ) : (
                    <div className="readable-field is-compact">
                      <ReadableText text={line.description} lines={3} empty={<span className="readable-field-empty">ไม่มีรายละเอียด</span>} />
                    </div>
                  )
                )}
                {/* หมายเหตุรายบรรทัด (metadata.note) — โชว์ใต้รายการในใบเสนอราคา
                    บรรทัดที่ผูกสินค้าได้ข้อความตั้งต้นจากทะเบียนสินค้า (mig 0317)
                    แก้ทับได้เสมอ · แก้แล้วธง noteAuto หลุด (lineNoteEdit) ⇒ ใบภาษา
                    อังกฤษพิมพ์ข้อความที่พิมพ์เอง ไม่ใช่คู่แปลของสินค้า */}
                {editable
                  ? ((line._noteOpen || line.metadata?.note)
                    ? (
                      <>
                        <Textarea rows={2} value={line.metadata?.note || ""} placeholder="หมายเหตุรายการนี้ — แสดงใต้รายการในใบเสนอราคา" aria-label={`หมายเหตุ รายการ ${index + 1}`} onChange={(event) => setLine(index, { metadata: lineNoteEdit(line.metadata, event.target.value) })} />
                        {line.metadata?.noteAuto && (
                          <span className={styles.noteFromMaster}>หมายเหตุตั้งต้นจากทะเบียนสินค้า — แก้เฉพาะใบนี้ได้</span>
                        )}
                      </>
                    )
                    /* คู่แฝดของ DealValueLines — คลี่ <Textarea> ในเซลล์เดิม
                       ไม่มีปลายทางให้ไป จึงเป็น `.text-action` ไม่ใช่ `.linklike`
                       ⚠️ สองไฟล์นี้คือคอนโทรลตัวเดียวกันที่ก๊อปกันมา ควรยกเป็น
                       component ร่วมรอบหน้า (AGENTS.md §"ฟอร์มแก้ = ฟอร์มสร้าง") */
                    : <button type="button" className="text-action" style={{ alignSelf: "flex-start", fontSize: "var(--fs-5)" }} onClick={() => setLine(index, { _noteOpen: true })}>+ แทรกหมายเหตุ</button>)
                  : (line.metadata?.note && (
                    <div className={styles.noteReadonly}>
                      <strong>หมายเหตุ:</strong>
                      <ReadableText text={line.metadata.note} lines={3} />
                    </div>
                  ))}
                <ExciseDeclaredRetail line={line} />
              </QuoteLineItemCell>
              <QuoteLineMoneyCells
                line={line}
                product={productOf(line)}
                editable={editable}
                onPatch={(patch) => setLine(index, patch)}
                name={`รายการ ${index + 1}`}
                vatIncluded={vatIncluded}
                showPacks={showPacks}
                packEdit={packView?.rows[index]}
              />
              {editable && <QuoteLineRemoveCell name={`รายการ ${index + 1}`} onRemove={() => removeLine(index)} />}
            </tr>
          ))}
          {!lines.length && <QuoteLinesEmptyRow colSpan={editable ? 7 : 6}>ยังไม่มีรายการ — กด “เพิ่มสินค้า” หรือ “เพิ่มรายการเอง”</QuoteLinesEmptyRow>}
        </tbody>
      </QuoteLinesTable>

      {/* กล่องสรุปแบบแก้ได้ = ตัวเดียวกับฟอร์มคีย์ใบสั่งขายย้อนหลัง (QuoteLineTotalsEditor · มติเจ้าของ 25/09) */}
      <QuoteLineTotalsEditor
        values={{
          subtotal: packPending ? null : fmtMoney(totals.subtotal),
          discount: !packPending && totals.discountAmount > 0 ? `-${fmtMoney(totals.discountAmount)}` : null,
          afterDiscount: !packPending && totals.discountAmount > 0 ? fmtMoney(totals.subtotal - totals.discountAmount) : null,
          vat: !packPending && vatRate > 0 ? fmtMoney(totals.vatAmount) : null,
          total: packPending ? null : fmtMoney(totals.totalAmount),
        }}
        discountType={discountType}
        discountValue={discountValue}
        vatRate={vatRate}
        editable={editable}
        onDiscountChange={(next) => onDiscountChange?.({ type: next.type || "", value: next.type ? next.value : 0 })}
        onVatRateChange={onVatRateChange}
        breakdownRows={vatIncluded ? vatTotalsRows({ vatRate: 0, ...totals }, packPending ? () => null : fmtMoney).afterTotal : []}
      />
    </>
  );
}
