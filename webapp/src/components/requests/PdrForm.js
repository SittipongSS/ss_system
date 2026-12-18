"use client";
// ── แบบฟอร์มคำขอพัฒนาผลิตภัณฑ์ (PDR · FM-RD-01) ──────────────────────────────
//
// ⭐ **ฟอร์มใหม่ (ฉบับเสนอ · มติเจ้าของ 17–18/12/2026)** — จัดกลุ่มตาม `pdrLayout()` (pdrFields.js):
//    ข้อมูลอ้างอิง · ประเภทงาน + กำหนดการ · ลูกค้า / แบรนด์ · บรีฟ · ข้อกำหนดผลิตภัณฑ์ / ราคา ·
//    บรรจุภัณฑ์ (สูตร) · เอกสาร + ไฟล์ · ผู้เซ็น — ช่องต่างกันตามชนิด PDR (กลิ่น / สูตร)
//    ⚠️ กระดาษ FM-RD-01 ยังพิมพ์แบบเดิมจนกว่างวด 2 · ป้ายบนจอจึงไม่มีเลขข้อ 1.x/2.x ของกระดาษเดิมแล้ว
//
// ⭐ **พับเป็นส่วน ๆ ในหน้าเปิดคำร้อง** (มติผู้ใช้ 2026-08-06) — ฟอร์มกระดาษมี ~48 ช่อง
// กางหมดพร้อมกันคือหน้าที่เลื่อนไม่จบ · แต่แยกไปอีกหน้าก็ทำให้คนกรอกครึ่งเดียวแล้วลืม
//
// ⚠️ ใช้ `<details>` ของเบราว์เซอร์ ไม่ใช่ state ของตัวเอง — เปิด/ปิดได้ด้วยคีย์บอร์ด
// และ Ctrl+F ของเบราว์เซอร์หาเจอในส่วนที่ปิดอยู่ ซึ่ง accordion ที่เขียนเองมักทำไม่ได้
//
// ⚠️ ครึ่งหนึ่งของฟอร์มกระดาษ **ระบบรู้อยู่แล้ว** (ลูกค้า · ดีล · ผู้ร้องขอ · มูลค่าโปรเจกต์
// · จำนวนกลิ่น) ⇒ ขึ้นเป็นช่องเส้นประ ไม่ให้พิมพ์ซ้ำแล้วขัดกับของจริง
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
/* ⚠️ **ช่องเงินใช้ `MoneyInput` เสมอ ห้ามใช้ `Input` ธรรมดา** (กติกาที่หัว `ui/Input.js`)
   🐞 ผู้ใช้เจอเอง 2026-08-10 — สามช่องนี้เคยเป็นช่องข้อความอิสระ ทั้งที่คอลัมน์เป็น
   `numeric` (0214) ⇒ พิมพ์ "1,200.-" / "300-400" / "ไม่เกิน 500" ลงไปได้ แล้วไปตายที่
   ด่าน server ตอนกดบันทึก · ช่องเงินอยู่คนละหมวดกันสองหมวด ⇒ ตกด่านแล้วหาไม่เจอ
   ว่าผิดช่องไหน (ข้อความตีกลับบอกชื่อช่องแล้วเป็นด่านสุดท้าย ไม่ใช่ด่านแรก) */
import MoneyInput from "@/components/ui/MoneyInput";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";
import DateInput from "@/components/ui/DateInput";
import { useState } from "react";
import { Flame, FlaskConical, Image as ImageIcon, Plus, X } from "lucide-react";
import OptionTiles from "@/components/ui/OptionTiles";
import Segmented from "@/components/ui/Segmented";
import Tag from "@/components/ui/Tag";
import ProductCategorySelect from "@/components/ui/ProductCategorySelect";
import { categoryLabel, fdaNoticeState } from "@/lib/master/categoryOf";
import { fmtNumber } from "@/lib/format";
import EmptyState from "@/components/ui/EmptyState";
import EditableLineList from "@/components/ui/EditableLineList";
import SearchableSelect from "@/components/ui/SearchableSelect";
import {
  PDR_COLOR_MODES, PDR_CONCENTRATIONS, PDR_TARGET_KINDS, PDR_TARGET_LABELS, PDR_TARGET_SPEC,
  emptyPdrTarget, pdrTargetFilled, pdrTargetIsPerfume, pdrTargetSpecText,
} from "@/lib/requests/pdrTargets";
import { confirmAction } from "@/components/ui/ConfirmDialog";
import { isScentUsable } from "@/lib/master/scents";
import { scentUsableByCustomer } from "@/lib/master/registryShares";
import { unitOptions } from "@/lib/master/units";
import {
  BRAND_ARCHETYPES, SCENT_PERFORMANCE,
} from "@/lib/requests/kinds/rd/scentBriefTypes";
import { BRIEF_LIMITS, briefsDroppedByMerge, switchBriefMode } from "@/lib/requests/scentBriefs";
import {
  PDR_CUSTOMER_KINDS, PDR_CUSTOMER_ORIGINS, PDR_DOCS_AUTO, PDR_DOC_TAG_SUGGESTIONS,
  PDR_DOCUMENTS, PDR_FIELDS, PDR_PACKAGING_FORMS, PDR_RESEARCH_MODES, PDR_SECTIONS,
  PDR_BRIEF_ITEMS, pdrFieldVisible, pdrFormProgress, pdrGroupTitle, pdrItemLabel, pdrJobTypeLabel, pdrJobTypes,
  pdrLayout, pdrLayoutSection, pdrNumbering, pdrResearchOn,
} from "@/lib/requests/pdrFields";
import styles from "./requestForm.module.css";
import { scentLabel, scentSearchText } from "@/lib/master/registryLabel";
import { orderSourceScents } from "@/lib/requests/scentContinue";


// ⭐ **ป้ายชื่อและหัวข้อมาจากทะเบียนกลาง** (`lib/requests/pdrFields.js`) — ฟอร์มยัง
// เป็นเจ้าของ *ชนิดช่องกรอก* และช่องเส้นประที่ระบบเติมให้ แต่ **ไม่เป็นเจ้าของคำ**
// อีกต่อไป · เดิมทั้งสามจอเขียนคำเอง ⇒ ผู้ใช้ทักว่า "ฟอร์มกรอก ตอนโชว์ ตอนแก้
// มันไม่เหมือนกันเลย" ซึ่งจริงทุกมิติ: ชื่อหัวข้อ ลำดับ และคำในวงเล็บ
const FIELD = Object.fromEntries(PDR_FIELDS.map((f) => [f.key, f]));
const SECTION = Object.fromEntries(PDR_SECTIONS.map((x) => [x.key, x]));

// ป้ายเต็มของฟอร์ม = ป้ายกลาง + คำขยายในวงเล็บ (จอแสดง/เอกสารไม่เอาวงเล็บ กินที่)
const label = (key) => (FIELD[key].hint
  ? `${FIELD[key].label} (${FIELD[key].hint})`
  : FIELD[key].label);

/* ⭐ **เพดานความยาวมาจากทะเบียนช่องเดียวกับที่ด่าน server ใช้** (`pdrFields.js` · `max`)
   🐞 ผู้ใช้เจอกับช่องเงินมาแล้วรอบหนึ่ง: กล่องรับได้ไม่จำกัด แต่ด่านตีกลับตอนกดบันทึก
   ⇒ พิมพ์ยาวไปสองย่อหน้าแล้วเพิ่งรู้ตอนกดบันทึกว่าเกิน · `maxLength` หยุดตั้งแต่ตัวที่
   เกิน และเบราว์เซอร์บอกเองว่าพิมพ์ต่อไม่ได้ · ตัวเลขชุดเดียวกันเป๊ะ ไม่มีทางเพี้ยน */
const cap = (key) => FIELD[key]?.max;

const withBlank = (options) => [{ value: "", label: "— เลือก —" }, ...options];

/* ⭐ **เลขข้อนำหน้าป้าย** (งวด 2 · มติเจ้าของ 18/12/2026 "ตั้งเลขใหม่ ทั้งจอและกระดาษ") — เลขมาจาก `pdrNumbering`
   ตัวเดียวกับหน้ารายละเอียดและกระดาษ FM-RD-01 ⇒ R&D อ้าง "ข้อ 3.3.2" แล้วชี้ช่องเดียวกันทุกที่
   ⚠️ เป็น `<span>` ในป้าย — ชื่อที่โปรแกรมอ่านจอได้ = "3.3.2 ช่วงกลิ่นที่ชอบ" ตรงกับที่ตาเห็น */
function No({ no }) {
  return no ? <span className={styles.pdrNo}>{no}</span> : null;
}

// ⭐ ติ๊กได้หลายอัน — chip ที่กดสลับได้ ชุดเดียวกับ Performance ในบรีฟ
// ⚠️ **ไม่ติ๊กไว้ล่วงหน้า** (มติผู้ใช้เรื่องหมวดเอกสาร) — ค่าเริ่มต้นที่ติ๊กไว้ให้
// แปลว่าไม่มีใครตัดสินใจ แล้วเสียงลืมติ๊กของที่ควรมีจริงจะกลืนหายไปกับค่าเริ่มต้น
function ChipPicker({ label, options, value, onChange, disabled, hint, children = null }) {
  const list = Array.isArray(value) ? value : [];
  const toggle = (v) => onChange(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <div className="form-group col-span-2">
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.mentionPicker}>
        {options.map((o) => {
          const on = list.includes(o.value);
          return (
            <button
              key={o.value} type="button" disabled={disabled} aria-pressed={on}
              className={`chip ${on ? styles.tierChipOn : styles.tierChip}`}
              onClick={() => toggle(o.value)}
            >
              {on ? "✓ " : ""}{o.label}
            </button>
          );
        })}
      </div>
      {hint && <small className={styles.hint}>{hint}</small>}
      {children}
    </div>
  );
}

/* สวิตช์ "ข้อนี้เกี่ยวไหม" ของแบบฟอร์ม — ทรงเดียวทุกที่ (1.7.1 · 1.10 · 2.2 F/FB · 2.8 ภาพประกอบ · 2.9)
   ⚠️ ยกเป็นตัวเดียว (2026-09-11) — เดิมเขียนแถว `ui-switch` ซ้ำ 4 ที่ด้วยระยะ Tailwind ดิบ
   (`gap-[14px]`) ซึ่ง `audit:ui` นับเป็นหนี้ · เพิ่มสวิตช์ใหม่ = เรียกตัวนี้ ไม่ใช่ก๊อปแถว */
function SwitchRow({ on, onToggle, disabled, children }) {
  return (
    <div className={styles.switchRow}>
      <button
        type="button" className="ui-switch" disabled={disabled}
        data-on={on ? "1" : undefined} aria-pressed={on}
        onClick={onToggle}
      >
        <i aria-hidden="true" />{children}
      </button>
    </div>
  );
}

// ช่องที่ระบบเติมให้ — เส้นประ อ่านอย่างเดียว (แพตเทิร์นเดียวกับ "เติมจาก SO")
// `long` = ข้อความหลายบรรทัด (ที่อยู่) — ชิดบนและตัดบรรทัดตามข้อความ ไม่ใช่กลางกล่อง
function Derived({ label, value, from, wide = false, long = false, note = null }) {
  return (
    <div className={wide ? "form-group col-span-2" : "form-group"}>
      <span className={styles.fieldLabel}>{label}</span>
      <div
        className={long ? `${styles.derived} ${styles.derivedLong}` : styles.derived}
        data-empty={value ? undefined : "1"}
      >
        {value || from}
      </div>
      {note && <small className={styles.hint}>{note}</small>}
    </div>
  );
}

/* ── ส่วนพับของ PDR — หัวส่วนบอกด้วยว่ามีกี่ช่องและกรอกไปแล้วเท่าไร ──────
   ⭐ มติผู้ใช้ 2026-08-09: ของเดิมโชว์แค่ชื่อส่วน ⇒ ต้องกางทั้ง 5 ลิ้นชักถึงจะรู้
   ว่ายังขาดตรงไหน · ตอนนี้เห็นตั้งแต่ยังพับอยู่
   ⚠️ นับจาก `pdrFormProgress` ที่เดียว (ไม่นับช่องที่ระบบเติมและช่องที่ซ่อน
   ตามประเภทคำขอ) — ตัวเลขบนหัวกับของที่กางออกมาต้องเป็นชุดเดียวกัน */
function Section({ title, note, children, open = false, progress = null, flat = false }) {
  const done = progress && progress.total > 0 && progress.filled >= progress.total;
  // โหมดแบน — ใช้ตอนอยู่ในรางเลือกส่วน (`ui/SectionRail`) ซึ่งทำหน้าที่เลือกส่วน
  // ให้แล้ว · ลิ้นชักซ้อนในรางคือการกดสองครั้งเพื่อเห็นของชิ้นเดียว
  if (flat) {
    return (
      <div className={styles.pdrFlat}>
        <h5 className={styles.pdrFlatTitle}>{title}</h5>
        {note && <small className={styles.hint}>{note}</small>}
        {children}
      </div>
    );
  }
  return (
    <details className={styles.pdrSection} open={open}>
      <summary className={styles.pdrSummary}>
        <span>{title}</span>
        {progress && progress.total > 0 && (
          <span className={styles.pdrCount} data-done={done ? "1" : undefined}>
            {progress.filled}/{progress.total} ช่อง
          </span>
        )}
      </summary>
      <div className={styles.pdrBody}>
        {note && <small className={styles.hint}>{note}</small>}
        {children}
      </div>
    </details>
  );
}

// เปิดแล้วเขียนต่อ — กลุ่มลูกค้าเป้าหมาย / Value Proposition (มติผู้ใช้)
//
// ⭐ **สวิตช์ ไม่ใช่ checkbox** (มติผู้ใช้ 2026-08-09) — มันคือธง "ข้อนี้เกี่ยวไหม"
// ซึ่งกติกาคอนโทรล v2 บอกให้ใช้สวิตช์ · และเปิดแล้วมีช่องพิมพ์งอกออกมา ซึ่งอ่านเป็น
// เหตุ-ผลชัดกว่ากล่องติ๊กเล็ก ๆ
// ⚠️ ค่าที่เก็บยังเป็น string เหมือนเดิม (" " = เปิดแต่ยังไม่พิมพ์) — เอกสารกับจอสรุป
// อ่านค่าเดิมอยู่ ห้ามเปลี่ยนเป็น boolean
// ⭐ **ช่องยาว ไม่ใช่บรรทัดเดียว** (มติผู้ใช้ 2026-09-11 · ข้อ 1.10 และ 2.9) — เพดาน
// 500/2000 ตัวอักษรในกล่องบรรทัดเดียวคือพิมพ์แล้วอ่านย้อนไม่ได้ (กติกา "ช่องยาวทรงเดียว")
function TickAndWrite({ label, value, onChange, disabled, max }) {
  const on = value != null && value !== "";
  return (
    <div className="form-group">
      <SwitchRow on={on} disabled={disabled} onToggle={() => onChange(on ? "" : " ")}>{label}</SwitchRow>
      {/* ⚠️ แสดงค่าตามที่พิมพ์ **ไม่ trim** — 🐞 เดิม `value.trim()` ทุก render ⇒ Enter ขึ้นบรรทัดใหม่
          หรือเคาะวรรคท้ายแล้วหายทันที (ช่องยาวพิมพ์หลายบรรทัดไม่ได้เลย · ผลรีวิวก่อน merge)
          ตัดเฉพาะค่าพิเศษ " " (เปิดแล้วแต่ยังไม่พิมพ์) · `normalizePdr` trim ตอนบันทึกอยู่แล้ว */}
      {on && (
        <Textarea
          rows={3} value={value === " " ? "" : value} disabled={disabled} aria-label={label} maxLength={max}
          onChange={(e) => onChange(e.target.value || " ")}
        />
      )}
    </div>
  );
}

/* ── ข้อกำหนดผลิตภัณฑ์ / ราคา รายสินค้า (mig 0229 · 0352 · 0444) ─────────────────────────
 *
 * ⭐ **หนึ่งแถว = สินค้าหนึ่งตัว** (มติผู้ใช้ 2026-08-10 · 09-11) — ฟอร์มใหม่ (มติเจ้าของ 17–18/12/2026) ถามตามชนิด PDR:
 *   PDR กลิ่น — Target cost F · ราคาที่ S&S ขาย · MOQ · สีหัวน้ำหอม · หมายเหตุ
 *   PDR สูตร — กลิ่นจากทะเบียน · cost F / FB · ราคาที่ S&S ขาย · ราคาขายปลีก · MOQ · ลักษณะเนื้อ ·
 *     ความเข้มข้น (หมวดน้ำหอม) · สีเนื้อ · ขนาดบรรจุ · หมายเหตุ
 * ⚠️ **สวิตช์ F/FB ถอดจากจอ** — ใส่ราคา = เปิดเอง (`fOn` คงเป็นคอลัมน์ของแถว · กระดาษงวด 2 ยังอ่าน)
 *    รายละเอียด F/FB ของใบเดิม (`fNote`) ไม่หาย — ยังเดินทางกลับไปกับแถว และขึ้นเป็นคำอธิบายใต้ช่อง
 * ⚠️ "จำนวนต่อกลิ่น" (2.7.2) รวมเข้า MOQ ในฟอร์มใหม่ — แถวเดิมที่มีค่าขึ้นเป็นคำอธิบายให้เห็น ไม่หาย
 * ⚠️ **หมวดมาจากรายการสินค้าของใบเดียวกัน** (กลิ่น = สินค้าที่จะใช้กลิ่น · สูตร = สินค้าที่ขอพัฒนา) ·
 *    เลือกซ้ำหมวดได้ (Room Spray 50ml กับ 100ml คนละต้นทุน · มติผู้ใช้)
 */
function PdrTargetList({
  targets, onChange, productKinds, categories, disabled,
  pickScent = false, scents = [], customerId = null, dealChosen = false,
  // เลขข้อย่อยของรายการสินค้า (`pdrNumbering().target`) + ป้ายหัวรายการ — ผู้เรียกส่งมาจากผังของชนิด PDR
  numbers = {}, heading = null,
}) {
  const T = (key, text) => <><No no={numbers[key]} />{text}</>;
  const formula = pickScent;
  const rows = Array.isArray(targets) ? targets : [];
  const kinds = Array.isArray(productKinds) ? productKinds : [];
  const [pick, setPick] = useState("");
  const [active, setActive] = useState(0);

  const nameOf = (code) => categoryLabel(code, categories) || code;
  const patch = (i, next) => onChange(rows.map((r, j) => (i === j ? { ...r, ...next } : r)));
  const add = () => {
    if (!pick) return;
    onChange([...rows, emptyPdrTarget(pick)]);
    setActive(rows.length);
  };
  /* ⚠️ กลิ่นข้ามลูกค้าไม่ได้ (มติ 9) และกลิ่นร่าง/เลิกใช้ทำสูตรไม่ได้ — กรองที่ต้นทาง · server ตรวจซ้ำ
     (`pdrTargetScentError`) · ยังไม่เลือกดีล = ไม่มีตัวเลือก · ดีลที่ยังไม่ผูกลูกค้ายังเลือกได้ (ผลรีวิวรอบสอง) */
  const toOption = (x, note = "") => ({
    value: x.id,
    // PF · ชื่อ · วันที่ผลิต (มติเจ้าของ 13/11)
    label: `${scentLabel(x)}${note}`,
    search: scentSearchText(x, x.customerTradeName),
  });
  const scentOptions = pickScent && dealChosen ? scents
    // ⭐ + กลิ่นที่แชร์ให้ลูกค้ารายนี้ (ม-150)
    .filter((x) => isScentUsable(x) && (!customerId || scentUsableByCustomer(x, customerId)))
    .map((x) => toOption(x, customerId && x.customerId !== customerId ? ` (แชร์จาก ${x.customerName || 'ลูกค้าอื่น'})` : "")) : [];
  // กลิ่นที่ใบถืออยู่แล้วแต่หลุดตัวกรอง (เลิกใช้/ย้ายเจ้าของทีหลัง) ต้องยังโชว์เป็นค่าที่เลือก
  const optionsFor = (current) => {
    if (!current || scentOptions.some((o) => o.value === current)) return scentOptions;
    const held = scents.find((x) => x.id === current);
    return held ? [...scentOptions, toOption(held, " (ค่าเดิม — ใช้ทำสูตรไม่ได้แล้ว)")] : scentOptions;
  };
  const scentText = (id) => {
    if (!id) return "";
    const x = scents.find((sc) => sc.id === id);
    return x ? scentLabel(x) : "";
  };
  const specOf = (key) => PDR_TARGET_SPEC.find((f) => f.key === key);
  const has = (v) => v != null && String(v).trim() !== "";
  const kindOf = (key) => PDR_TARGET_KINDS.find((k) => k.key === key);

  const row = rows[active];
  // ช่องตัวเลข + หน่วย (MOQ · ขนาดบรรจุ) — ตัวเลขกับหน่วยอยู่แถวเดียวกันเสมอ
  const amountField = (f, labelText = f.label, no = null) => (
    <div className="form-group" key={f.key}>
      <label htmlFor={`pdr-target-${f.key}`}><No no={no} />{labelText}</label>
      <div className={styles.amountPair}>
        <Input
          id={`pdr-target-${f.key}`} type="number" inputMode="decimal" min="0" step="any" mono
          className="numeric-input"
          value={row[f.valueField] ?? ""} disabled={disabled}
          onChange={(e) => patch(active, { [f.valueField]: e.target.value })}
        />
        {/* ⚠️ `unitOptions` พ่วงหน่วยเดิมที่หลุดลิสต์ไว้ — ไม่งั้นช่องเด้งเป็นค่าแรกเงียบ ๆ */}
        <Select
          value={row[f.unitField] || f.defaultUnit} disabled={disabled}
          aria-label={`หน่วยของ${labelText}`}
          onChange={(e) => patch(active, { [f.unitField]: e.target.value })}
          options={unitOptions(f.units, row[f.unitField])}
        />
      </div>
    </div>
  );
  /* ต้นทุนต่อกิโล — ใส่ราคา = เปิดสวิตช์ของชนิดนั้นเอง (ช่องโน้ตของใบเดิมยังถือสวิตช์ไว้ไม่ให้ค่าหาย) */
  const costField = (key, labelText, no = null) => {
    const k = kindOf(key);
    const note = String(row[k.noteField] ?? "").trim();
    return (
      <div className="form-group" key={key}>
        <label htmlFor={`pdr-target-kg-${key}`}><No no={no} />{labelText}</label>
        <MoneyInput
          id={`pdr-target-kg-${key}`} value={row[k.priceField]} disabled={disabled}
          onChange={(v) => patch(active, { [k.priceField]: v ?? "", [k.onField]: has(v) || !!note })}
        />
        {note && <small className={styles.hint}>รายละเอียดที่บันทึกไว้แบบฟอร์มเดิม: {note}</small>}
      </div>
    );
  };
  const segmentOptions = (list) => list.map((o) => ({ ...o, disabled }));
  const legacyFb = !formula && row && (row.fbOn || has(row.fbPricePerKg));
  const legacyQty = row && has(row.qtyValue);
  const legacyTexture = !formula && row && has(row.texture);
  const legacySize = !formula && row && has(row.sizeValue);

  return (
    <div className="form-group col-span-2">
      <span className={styles.fieldLabel}>{heading}</span>
      {!kinds.length && (
        <small className={styles.hint}>
          {formula ? "เพิ่ม \"สินค้าที่ขอพัฒนา\" ด้านบนก่อน แล้วจึงเพิ่มรายการที่นี่ได้" : "เลือก \"สินค้าที่จะใช้กลิ่น\" ในหมวดบรีฟกลิ่นก่อน แล้วจึงเพิ่มรายการที่นี่ได้"}
        </small>
      )}
      <EditableLineList
        count={rows.length}
        active={active}
        onActiveChange={setActive}
        disabled={disabled}
        addLabel="เพิ่มรายการ"
        emptyText="ยังไม่มีรายการ — เลือกประเภทสินค้าแล้วกดเพิ่ม"
        onAdd={add}
        addControl={(
          <Select
            value={pick}
            disabled={disabled || !kinds.length}
            aria-label="เลือกประเภทสินค้าที่จะเพิ่ม"
            onChange={(e) => setPick(e.target.value)}
            options={[
              { value: "", label: kinds.length ? "— เลือกประเภทสินค้า —" : "ยังไม่ได้เลือกสินค้า" },
              ...kinds.map((code) => ({ value: code, label: nameOf(code) })),
            ]}
          />
        )}
        renderSummary={(i) => {
          const r = rows[i];
          const sizeText = pdrTargetSpecText(specOf("size"), r);
          const bits = [
            pdrTargetSpecText(specOf("moq"), r) ? `MOQ ${pdrTargetSpecText(specOf("moq"), r)}` : "",
            pickScent ? scentText(r.scentId) || "ยังไม่เลือกกลิ่น" : "",
            has(r.pricePerUnit) ? `ขาย ${fmtNumber(r.pricePerUnit)} บาท/หน่วย` : "",
          ].filter(Boolean);
          return (
            <>
              <span className="line-summary-dot" data-ok={pdrTargetFilled(r) ? "1" : undefined} />
              <span className="line-summary-main">{[nameOf(r.categoryCode), sizeText].filter(Boolean).join(" · ")}</span>
              <span className="line-summary-sub">{bits.join(" · ") || "ยังไม่กรอก"}</span>
            </>
          );
        }}
      >
        {row && (
          <>
            <div className={styles.pdrTargetHead}>
              <span className={styles.fieldLabel}>{nameOf(row.categoryCode)}</span>
              <Button
                iconOnly icon={<X size={13} />} disabled={disabled}
                aria-label={`เอา ${nameOf(row.categoryCode)} ออกจากรายการ`}
                onClick={() => {
                  onChange(rows.filter((_, j) => j !== active));
                  setActive((a) => Math.max(0, a - 1));
                }}
              />
            </div>
            {/* ⭐ กลิ่นจากทะเบียน (PDR สูตร · ชีตเสนอ #25) — ขึ้นก่อนต้นทุน เพราะต้นทุนหัวน้ำหอมขึ้นกับกลิ่น */}
            {pickScent && (
              <div className="form-group">
                <span className={styles.fieldLabel}>{T("scent", PDR_TARGET_LABELS.scent.label)} <b>*</b></span>
                <SearchableSelect
                  value={row.scentId || ""} disabled={disabled}
                  onChange={(v) => patch(active, { scentId: v || "" })}
                  options={optionsFor(row.scentId)}
                  placeholder="เลือกกลิ่นจากทะเบียน"
                  ariaLabel={`${PDR_TARGET_LABELS.scent.label} — ${nameOf(row.categoryCode)}`}
                  emptyText={!dealChosen
                    ? "เลือกดีลก่อน แล้วจะเห็นกลิ่นของลูกค้ารายนั้น"
                    : "ลูกค้ารายนี้ยังไม่มีกลิ่นที่ใช้ได้ — ต้องผ่านคำร้องพัฒนากลิ่นก่อน"}
                />
                {dealChosen && !customerId && (
                  <small className={styles.hint}>ดีลนี้ยังไม่ผูกลูกค้า — แสดงกลิ่นของทุกลูกค้า ผูกลูกค้าให้ดีลก่อนจะช่วยกันเลือกผิด</small>
                )}
                <small className={styles.hint}>
                  เฉพาะกลิ่นของลูกค้าเจ้าของดีลที่พร้อมใช้ · บังคับก่อนกดส่ง · กลิ่นใหม่ต้องเปิดคำร้องพัฒนากลิ่นก่อน
                </small>
              </div>
            )}
            {/* ⭐ ช่องเรียงตามเลขข้อ (งวด 2) — กริดสองคอลัมน์ไหลซ้าย→ขวา ⇒ 4.x.1 | 4.x.2 · 4.x.3 | 4.x.4 …
                ข้อความสี (แต่งสี) อยู่ใต้ตัวเลือกในช่องเดียวกัน ไม่กินช่องของตัวเอง — ไม่งั้นเลขที่ตามมาเลื่อนคอลัมน์ */}
            <div className="form-grid cols-2">
              {costField("f", "Target cost หัวน้ำหอม F (บาท/Kg)", numbers.costF)}
              {formula && costField("fb", "Target cost เนื้อสาร FB (บาท/Kg)", numbers.costFB)}
              <div className="form-group">
                <label htmlFor="pdr-target-unit">{T("price", "ราคาที่ S&S ขายลูกค้า / หน่วย (บาท)")}</label>
                <MoneyInput
                  id="pdr-target-unit" value={row.pricePerUnit} disabled={disabled}
                  onChange={(v) => patch(active, { pricePerUnit: v ?? "" })}
                />
              </div>
              {formula && (
                <div className="form-group">
                  <label htmlFor="pdr-target-retail">{T("retail", "ราคาขายปลีกของลูกค้า / หน่วย (บาท)")}</label>
                  <MoneyInput
                    id="pdr-target-retail" value={row.retailPricePerUnit} disabled={disabled}
                    onChange={(v) => patch(active, { retailPricePerUnit: v ?? "" })}
                  />
                </div>
              )}
              {amountField(specOf("moq"), "จำนวนที่คาดว่าจะผลิต (MOQ)", numbers.moq)}
              {formula && (
                <div className="form-group">
                  <span className={styles.fieldLabel}>{T("texture", "ลักษณะเนื้อ")}</span>
                  <Segmented
                    selection="radio" ariaLabel="ลักษณะเนื้อ"
                    options={segmentOptions(specOf("texture").options)}
                    value={row.texture || ""}
                    onChange={(v) => patch(active, { texture: row.texture === v ? "" : v })}
                  />
                </div>
              )}
              {formula && pdrTargetIsPerfume(row) && (
                <div className="form-group">
                  <span className={styles.fieldLabel}>{T("concentration", "ความเข้มข้นน้ำหอม")}</span>
                  <Segmented
                    selection="radio" ariaLabel="ความเข้มข้นน้ำหอม"
                    options={segmentOptions(PDR_CONCENTRATIONS)}
                    value={row.concentration || ""}
                    onChange={(v) => patch(active, { concentration: row.concentration === v ? "" : v })}
                  />
                </div>
              )}
              {/* ⭐ สี = เลือก แต่ง / ไม่แต่ง + ระบุ (ชีตเสนอ #44–45) · แถวเดิมที่มีแต่ข้อความสียังแก้ข้อความได้ */}
              <div className="form-group">
                <span className={styles.fieldLabel}>{T("color", formula ? "สีเนื้อ" : "สีหัวน้ำหอม (ถ้ามีข้อกำหนด)")}</span>
                <Segmented
                  selection="radio" ariaLabel={formula ? "สีเนื้อ" : "สีหัวน้ำหอม"}
                  options={segmentOptions(PDR_COLOR_MODES)}
                  value={row.colorMode || ""}
                  onChange={(v) => patch(active, { colorMode: row.colorMode === v ? "" : v })}
                />
                {(row.colorMode === "tinted" || (!row.colorMode && has(row.color))) && (
                  <Input
                    id="pdr-target-color" value={row.color || ""} disabled={disabled}
                    aria-label="สีที่ต้องการ" maxLength={specOf("color").max} placeholder="สีที่ต้องการ เช่น ชมพูอ่อน"
                    onChange={(e) => patch(active, { color: e.target.value })}
                  />
                )}
              </div>
              {formula && amountField(specOf("size"), "ขนาดบรรจุ", numbers.size)}
              <div className="form-group col-span-2">
                <label htmlFor="pdr-target-note">{T("note", "หมายเหตุ")}</label>
                <Textarea
                  id="pdr-target-note" rows={3} value={row.note || ""} disabled={disabled}
                  maxLength={specOf("note").max}
                  onChange={(e) => patch(active, { note: e.target.value })}
                />
              </div>
              {/* ค่าที่ฟอร์มใหม่ไม่ถามกับชนิดนี้แล้ว แต่แถวเดิมมีค่า — บอกให้เห็น ไม่หายเงียบ */}
              {(legacyFb || legacyQty || legacyTexture || legacySize || (formula && !pdrTargetIsPerfume(row) && has(row.concentration))) && (
                <div className="form-group col-span-2">
                  <small className={styles.hint}>
                    บันทึกไว้แบบฟอร์มเดิม: {[
                      legacyFb ? `Target cost FB ${[row.fbPricePerKg ? `${fmtNumber(row.fbPricePerKg)} บาท/Kg` : "", String(row.fbNote ?? "").trim()].filter(Boolean).join(" · ") || "(เปิดไว้)"}` : "",
                      legacyQty ? `จำนวนต่อกลิ่น ${pdrTargetSpecText(specOf("qty"), row)} (รวมเข้า MOQ แล้ว)` : "",
                      legacyTexture ? `ลักษณะเนื้อ ${pdrTargetSpecText(specOf("texture"), row)}` : "",
                      legacySize ? `ขนาดบรรจุ ${pdrTargetSpecText(specOf("size"), row)}` : "",
                      formula && !pdrTargetIsPerfume(row) && has(row.concentration)
                        ? `ความเข้มข้น ${PDR_CONCENTRATIONS.find((o) => o.value === row.concentration)?.label || row.concentration} (ถามเฉพาะหมวดน้ำหอม)` : "",
                    ].filter(Boolean).join(" · ")}
                  </small>
                </div>
              )}
            </div>
          </>
        )}
      </EditableLineList>
    </div>
  );
}

/* ช่องรายการสินค้า (หมวด 01 / 02 จากทะเบียน) — ตัวเลือก + ปุ่มเพิ่ม + ป้ายถอดได้
   ⭐ ท่าเดียวกับฟอร์มดีล/บรรทัดคำร้อง · ค่าที่เก็บคือรหัสหมวดชุดเดียวกับ `dept_request_items.categoryCode` */
function CategoryPicker({ label, heading = null, hint, value, onChange, categories, disabled }) {
  const [pick, setPick] = useState("");
  const list = Array.isArray(value) ? value : [];
  return (
    <div className="form-group col-span-2">
      <span className={styles.fieldLabel}>{heading || label}</span>
      <div className={styles.pickAdd}>
        <ProductCategorySelect
          categories={categories} value={pick} disabled={disabled} onChange={setPick}
          label={null} ariaLabel={`เลือกหมวด — ${label}`}
        />
        <Button
          size="sm" icon={<Plus size={14} aria-hidden="true" />}
          disabled={disabled || !pick}
          title={pick ? undefined : "เลือกหมวดสินค้าก่อน"}
          onClick={() => {
            if (!pick || list.includes(pick)) return;
            onChange([...list, pick]);
            setPick("");
          }}
        >
          เพิ่ม
        </Button>
      </div>
      {hint && <small className={styles.hint}>{hint}</small>}
      {!!list.length && (
        <ul className={styles.fileList}>
          {list.map((code) => {
            const text = categoryLabel(code, categories);
            return (
              <li key={code} className={styles.fileRow}>
                <span className={styles.fileName}>{text}</span>
                <Button
                  iconOnly icon={<X size={13} />} disabled={disabled}
                  aria-label={`เอา ${text} ออก`}
                  onClick={() => onChange(list.filter((c) => c !== code))}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* รายการพิมพ์เอง (เอกสารอื่นที่ต้องการ · ชีตเสนอ #53) — พิมพ์แล้วกด Enter / ปุ่มเพิ่ม · คำแนะนำกดเติมได้ */
function TagListInput({ label, value, onChange, suggestions = [], disabled, max = 100, limit = 20, id }) {
  const [draft, setDraft] = useState("");
  const list = Array.isArray(value) ? value : [];
  const addTag = (text) => {
    const t = String(text || "").trim().slice(0, max);
    if (!t || list.includes(t) || list.length >= limit) return;
    onChange([...list, t]);
    setDraft("");
  };
  const left = suggestions.filter((s) => !list.includes(s));
  return (
    <div className="form-group col-span-2">
      <label htmlFor={id}>{label}</label>
      <div className={styles.pickAdd}>
        <Input
          id={id} value={draft} disabled={disabled} maxLength={max}
          placeholder="พิมพ์ชื่อเอกสารแล้วกด Enter"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); addTag(draft); }
          }}
        />
        <Button size="sm" icon={<Plus size={14} aria-hidden="true" />} disabled={disabled || !draft.trim()} onClick={() => addTag(draft)}>
          เพิ่ม
        </Button>
      </div>
      {!!left.length && (
        <div className={styles.mentionPicker}>
          {left.map((s) => (
            <button key={s} type="button" disabled={disabled} className={`chip ${styles.tierChip}`} onClick={() => addTag(s)}>
              + {s}
            </button>
          ))}
        </div>
      )}
      {!!list.length && (
        <div className={styles.mentionPicker}>
          {list.map((t) => (
            <Tag key={t} label={t} onRemove={disabled ? undefined : () => onChange(list.filter((x) => x !== t))} removeLabel={`เอา ${t} ออก`} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ⚠️ **`pdrRailSections` อยู่ที่ `lib/requests/pdrFields.js`** — ที่เดียวของสามจอ (เปิดคำร้อง · อ่าน · แก้)
   ⭐ ฟอร์มใหม่ (18/12/2026) จัดกลุ่มตาม `pdrLayout()` ที่นั่น ⇒ รางกับฟอร์มเห็นหมวดชุดเดียวกัน */

export default function PdrForm({
  value = {}, onChange, briefs = [], onBriefsChange, disabled = false,
  /* แถวสินค้า — อยู่คนละตารางกับหัวใบ (mig 0229) จึงเดินสายแยกเหมือนบรีฟ
     ⚠️ ผู้เรียกที่ลืมส่ง `onTargetsChange` จะได้ลิสต์ที่กดเพิ่มแล้วไม่มีอะไรเกิดขึ้น (เทสต์บังคับว่าส่งครบ) */
  targets = [], onTargetsChange = () => {},
  /* ⭐ **ค่าที่ระบบเติมให้มาเป็นก้อนเดียว** — ผลของ `pdrContext()` ตรง ๆ (ห้ามแตกเป็นพร็อพรายตัว —
     เคยลืมไป 8 ตัวแล้วช่องเติมเองกลายเป็นเส้นประทั้งแผง) */
  context = {},
  // ทะเบียนหมวดสินค้า — ผู้เรียกส่งมา (ชุดเดียวกับที่ฟอร์มคำร้องใช้กับบรรทัด)
  categories = [],
  // โหมดราง — ผู้เรียกวางรางเลือกหมวดเอง แล้วบอกว่าอยู่หมวดไหน · ไม่ส่ง = ลิ้นชักครบทุกหมวด
  section = null,
  // รายชื่อผู้ใช้สำหรับช่องผู้เซ็น `[{ name, role }]` — ไม่ส่ง = ช่องยังพิมพ์เองได้
  people = [],
  /* ⭐ ชนิด PDR — 'briefs' = PDR กลิ่น (พัฒนากลิ่น) · 'registry' = PDR สูตร (พัฒนาสูตร NPD)
     ค่าจากทะเบียนหัวข้อ (`requestPdrScentSource`) ที่ผู้เรียกถามด้วยทั้งใบ · ฟอร์มไม่รู้จักชื่อหัวข้อ */
  scentSource = null,
  // ทะเบียนกลิ่น + ลูกค้าเจ้าของใบ — กลิ่นรายแถว (PDR สูตร) และ "แก้จากกลิ่น" ของบรีฟ (PDR กลิ่น)
  scents = [], customerId = null, dealChosen = false,
  /* ม-164 PR-4 — บรีฟ "แก้จากกลิ่น": `sourceRequired` = SO หลักขายแก้ไขกลิ่นล้วน · `preferScentIds` = กลิ่นที่คอนเฟิร์มในใบที่ "ต่อจาก" */
  sourceRequired = false, preferScentIds = [],
  /* ⭐ งานด่วน (ระบบคำนวณ · มติเจ้าของ 17/12/2026) — ผลของ `pdrUrgency()` ที่ผู้เรียกคิดจากประเภทงาน + วันที่ต้องการรับงาน
     ไม่ส่ง = ไม่มีป้าย (ผู้เรียกเก่า) */
  urgency = null,
}) {
  const {
    scentCount = null, customer = null, deal = null, requester = null,
    coordinator = null, contactName = null, contactPhone = null, customerAddress = null, sampleDue = null,
    customerOrigin = null,
  } = context;
  const usesBriefs = scentSource === "briefs";
  const pickScent = scentSource === "registry";
  const kind = pickScent ? "registry" : "briefs";
  const layout = pdrLayout(kind);
  const group = (key) => layout.find((g) => g.key === key);
  // ⭐ เลขข้อ + ป้ายจากผังของชนิด PDR (งวด 2) — ตัวเดียวกับหน้ารายละเอียดและกระดาษ
  const num = pdrNumbering(kind);
  const lab = (key) => <><No no={num.item[key]} />{pdrItemLabel(key, kind)}</>;
  const blab = (key) => <><No no={num.brief[key]} />{PDR_BRIEF_ITEMS.find((b) => b.key === key)?.label}</>;
  const gt = (key) => pdrGroupTitle(group(key), kind);
  const progressOf = (key) => {
    const g = group(key);
    return g ? pdrFormProgress(pdrLayoutSection(g), value) : null;
  };
  /* ม-164 PR-4 — ตัวเลือก "แก้จากกลิ่น" ของบรีฟ: กลิ่นของลูกค้าเจ้าของใบ (+ ที่แชร์ให้) · กลิ่นที่คอนเฟิร์มในใบที่ "ต่อจาก" ขึ้นก่อน */
  const sourceScents = customerId ? orderSourceScents(
    (scents || []).filter((x) => x.customerId === customerId || scentUsableByCustomer(x, customerId)),
    preferScentIds,
  ) : [];
  const sourceOptionsFor = (current) => {
    const opts = [
      { value: "", label: "ไม่ได้แก้จากกลิ่นเดิม" },
      ...sourceScents.map((x) => ({
        value: x.id,
        label: `${scentLabel(x)}${(preferScentIds || []).includes(x.id) ? " · คอนเฟิร์มในใบเดิม" : ""}`,
        search: scentSearchText(x, x.customerTradeName),
      })),
    ];
    if (current && !opts.some((o) => o.value === current)) {
      const held = (scents || []).find((x) => x.id === current);
      opts.push({ value: current, label: `${held ? scentLabel(held) : current} (ค่าเดิม)` });
    }
    return opts;
  };
  // ที่มาของช่องเส้นประ — ใบที่ผูกแค่ดีลไม่มี SO ให้ "เติมจาก" (ตัวเดียวกับ `pdrFieldFrom` ของจอสรุป)
  const fromOf = (key) => (pickScent && FIELD[key].fromDealOnly) || FIELD[key].from;
  const rail = section != null;
  const show = (key) => !rail || section === key;
  const jobType = String(value.requestType || "");
  const jobOptions = pdrJobTypes(kind);
  const jobIsLegacy = jobType && !jobOptions.some((o) => o.value === jobType);
  const editingFromOld = jobType === "modification";
  // แก้จากกลิ่นเดิม = บรีฟต้องบอกว่าแก้จากกลิ่นไหน (ชีตเสนอ #12) · หรือ SO ขายแก้ไขกลิ่นล้วน (ม-164)
  const briefSourceRequired = sourceRequired || (usesBriefs && editingFromOld);
  // ⭐ ลูกค้าซื้อหลายกลิ่นแต่บอกมาแนวเดียวเป็นเรื่องปกติ (มติผู้ใช้) — รวบเป็นก้อนเดียวแล้ว RD ส่งหลาย direction
  const merged = scentCount != null && scentCount > 1 && briefs.length === 1;
  const canMerge = scentCount != null && scentCount > 1;
  const archetypes = Array.isArray(value.archetypes) ? value.archetypes : [];
  const archetypeNotes = value.archetypeNotes && typeof value.archetypeNotes === "object"
    ? value.archetypeNotes : {};
  /* ข้อ 2.4–2.7 แบบเดิมทั้งใบ (ก่อน mig 0352) — ฟอร์มไม่เขียนแล้ว แต่ใบเก่าที่มีค่าต้อง **เห็นว่ามี** ตอนแก้ */
  const legacySpec = ["moq", "texture", "color", "packSize"]
    .map((key) => {
      const raw = String(value[key] ?? "").trim();
      if (!raw) return null;
      const text = FIELD[key].options?.find((o) => o.value === raw)?.label || raw;
      return `${FIELD[key].label.replace(/\s*\(บันทึกไว้เดิม\)$/, "")}: ${text}`;
    })
    .filter(Boolean);
  /* เอกสารที่ติ๊กไว้แบบฟอร์มเดิม (COA · MSDS · อื่น ๆ ระบุ) — ฟอร์มใหม่เป็น "ได้อยู่แล้ว" + รายการพิมพ์เอง
     ⭐ ย้ายเข้ารายการได้ด้วยปุ่มเดียว · ไม่ย้ายให้เอง (คนกรอกต้องเห็นว่าอะไรเปลี่ยน) */
  const legacyDocs = [
    ...(Array.isArray(value.documents) ? value.documents : [])
      .filter((v) => v !== "other" && v !== "export")
      .map((v) => PDR_DOCUMENTS.find((o) => o.value === v)?.label || v),
    ...(Array.isArray(value.documents) && value.documents.includes("export") ? [
      `เอกสารส่งออก${String(value.exportDocNote || "").trim() ? ` (${String(value.exportDocNote).trim()})` : ""}`,
    ] : []),
    ...(String(value.documentsOther || "").trim() ? [String(value.documentsOther).trim()] : []),
  ];
  const switchMode = async (merge) => {
    if (merge) {
      const dropped = briefsDroppedByMerge(briefs);
      if (dropped) {
        const ok = await confirmAction({
          title: "รวบเป็นบรีฟเดียว",
          description: `บรีฟอีก ${dropped} ก้อนที่กรอกไว้จะถูกลบ เหลือเฉพาะก้อนแรก — ยืนยันไหม`,
          confirmLabel: "รวบเป็นก้อนเดียว",
          tone: "danger",
        });
        if (!ok) return;
      }
    }
    onBriefsChange(switchBriefMode(briefs, { merge, scentCount }));
  };
  const set = (patch) => onChange({ ...value, ...patch });
  const setBrief = (i, patch) => onBriefsChange(
    briefs.map((b, j) => (i === j ? { ...b, ...patch } : b)),
  );
  const toggle = (i, field, key) => {
    const list = briefs[i]?.[field] || [];
    setBrief(i, { [field]: list.includes(key) ? list.filter((k) => k !== key) : [...list, key] });
  };
  // อย. ตามหมวดของสินค้าในแถว (PDR สูตร · ชีตเสนอ #52) — ไม่รู้หมวด = ไม่เดา
  const fdaRows = pickScent
    ? [...new Set((targets || []).map((t) => t.categoryCode).filter(Boolean))]
      .map((code) => ({ code, state: fdaNoticeState(code, categories) }))
    : [];
  const segmentOptions = (list) => list.map((o) => ({ ...o, disabled }));

  return (
    <div className={rail ? styles.pdrPlain : styles.pdr}>
      {!rail && (
        <div className={styles.pdrHead}>
          <strong>แบบฟอร์มคำขอพัฒนาผลิตภัณฑ์ (PDR {pickScent ? "สูตร" : "กลิ่น"})</strong>
          <span className={styles.pdrCode}>FM-RD-01</span>
        </div>
      )}

      {/* ── ข้อมูลอ้างอิง — ระบบเติมทั้งหมด (ชีตเสนอ #1–#10) ─────────────────── */}
      {show("ref") && (
      <Section flat={rail} title={gt("ref")} open note={group("ref").note}>
        <div className="form-grid cols-2">
          <Derived label={label("requester")} value={requester} from={FIELD.requester.from} />
          <Derived label={label("coordinator")} value={coordinator} from={FIELD.coordinator.from} />
          <Derived label={label("deal")} value={deal} from={fromOf("deal")} />
          <Derived label="ลูกค้า / บริษัท" value={customer} from={fromOf("customer")} />
          {/* ⭐ ผู้ติดต่อ = 1.1 + 1.2 ของฟอร์มเดิมรวมเป็นช่องเดียว (ชีตเสนอ #17) */}
          <Derived label="ผู้ติดต่อ" value={[contactName, contactPhone].filter(Boolean).join(" · ")} from={FIELD.contactName.from} />
          <Derived
            label={FIELD.scentCount.label}
            value={scentCount != null ? `${scentCount} กลิ่น` : ""}
            from={fromOf("scentCount")}
          />
          <Derived
            label={FIELD.customerAddress.label} value={customerAddress}
            from={FIELD.customerAddress.from} long wide
            note={customerAddress ? "ดึงจากทะเบียนลูกค้า — แก้ที่หน้าลูกค้า" : null}
          />
        </div>
      </Section>
      )}

      {/* ── ประเภทงาน + กำหนดการ (ชีตเสนอ #11–#16) ───────────────────────────── */}
      {show("job") && (
      <Section flat={rail} title={gt("job")} open={!rail} progress={progressOf("job")}>
        <div className="form-grid cols-2">
          <div className="form-group col-span-2">
            <span className={styles.fieldLabel}>{lab("requestType")} <b>*</b></span>
            <OptionTiles
              ariaLabel="ประเภทงาน" disabled={disabled}
              value={jobType}
              onChange={(v) => set({ requestType: v })}
              options={jobOptions.map((o) => ({ value: o.value, label: o.label, description: o.desc }))}
            />
            {jobIsLegacy && (
              <small className={styles.hint}>
                ใบนี้บันทึกไว้เป็น &ldquo;{pdrJobTypeLabel(jobType, kind)}&rdquo; (ฟอร์มเดิม) — เลือกประเภทงานใหม่ได้
              </small>
            )}
          </div>
          {pickScent && pdrFieldVisible(FIELD.prevProductCode, value) && (
            <div className="form-group col-span-2">
              <label htmlFor="pdr-prev">{lab("prevProductCode")}</label>
              <Input id="pdr-prev" mono value={value.prevProductCode || ""} disabled={disabled}
                placeholder="รหัสสูตร หรือ FG เดิมของลูกค้า"
                maxLength={cap("prevProductCode")} onChange={(e) => set({ prevProductCode: e.target.value })} />
            </div>
          )}
          {usesBriefs && editingFromOld && (
            <div className="form-group col-span-2">
              <small className={styles.hint}>
                แก้จากกลิ่นเดิม — เลือกกลิ่นเดิมในช่อง &ldquo;แก้จากกลิ่น&rdquo; ของแต่ละบรีฟ (หมวดบรีฟกลิ่น) · บังคับก่อนกดส่ง
              </small>
            </div>
          )}
          <Derived
            label={lab("sampleDue")} value={sampleDue}
            from='กรอกที่ "วันที่ต้องการรับงาน" แท็บกำหนดและไฟล์'
          />
          <div className="form-group">
            <span className={styles.fieldLabel}>{lab("urgent")}</span>
            <div className={styles.switchRow}>
              <span className={`ui-badge ${urgency?.state === "urgent" ? styles.urgentTag : ""}`}>
                {urgency?.state === "urgent" ? <><Flame size={12} aria-hidden="true" /> ด่วน</> : urgency?.state === "normal" ? "ไม่ด่วน" : "ยังคำนวณไม่ได้"}
              </span>
            </div>
            {urgency?.text && <small className={styles.hint}>{urgency.text}</small>}
          </div>
          <div className="form-group">
            <label htmlFor="pdr-want">{lab("wantedAt")}</label>
            <DateInput id="pdr-want" value={value.wantedAt} disabled={disabled}
              onChange={(v) => set({ wantedAt: v })} />
          </div>
          <div className="form-group">
            <label htmlFor="pdr-sell">{lab("sellFrom")} (ไม่บังคับ)</label>
            <DateInput id="pdr-sell" value={value.sellFrom} disabled={disabled}
              onChange={(v) => set({ sellFrom: v })} />
          </div>
        </div>
      </Section>
      )}

      {/* ── ลูกค้า / แบรนด์ (ชีตเสนอ #17–#23) ─────────────────────────────────── */}
      {show("customer") && (
      <Section flat={rail} title={gt("customer")} progress={progressOf("customer")}>
        <div className="form-grid cols-2">
          <div className="form-group">
            <label htmlFor="pdr-brand">{lab("customerBrand")}</label>
            <Input id="pdr-brand" value={value.customerBrand} disabled={disabled}
              maxLength={cap("customerBrand")} onChange={(e) => set({ customerBrand: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="pdr-ckind">{lab("customerKind")}</label>
            <Select id="pdr-ckind" value={value.customerKind} disabled={disabled}
              onChange={(e) => set({ customerKind: e.target.value })} options={withBlank(PDR_CUSTOMER_KINDS)} />
            <small className={styles.hint}>
              {customerOrigin
                ? `${PDR_CUSTOMER_ORIGINS.find((o) => o.value === customerOrigin)?.label} · ${FIELD.customerKind.withContext.from}`
                : `ไทย/ต่างชาติ ${FIELD.customerKind.withContext.from} เมื่อเลือกลูกค้าแล้ว`}
            </small>
          </div>
          {/* ⭐ ที่อยู่จัดส่งตัวอย่าง — สวิตช์ "ส่งไปที่อยู่ลูกค้า" (ค่าตั้งต้นไม่เปิดให้) หรือพิมพ์เอง */}
          <div className="form-group col-span-2">
            <span className={styles.fieldLabel}>{lab("shipTo")}</span>
            <SwitchRow
              on={value.shipToSameAsCustomer === "true"} disabled={disabled}
              onToggle={() => set({
                shipToSameAsCustomer: value.shipToSameAsCustomer === "true" ? "false" : "true",
              })}
            >
              {FIELD.shipToSameAsCustomer.label}
            </SwitchRow>
            {pdrFieldVisible(FIELD.shipTo, value) && (
              <Textarea id="pdr-ship" rows={3} value={value.shipTo} disabled={disabled}
                aria-label="ที่อยู่จัดส่งตัวอย่าง" placeholder="พิมพ์ที่อยู่จัดส่งตัวอย่าง"
                maxLength={cap("shipTo")} onChange={(e) => set({ shipTo: e.target.value })} />
            )}
          </div>
          {/* ⭐ มูลค่าโปรเจกต์ — PDR กลิ่นเท่านั้น (กลิ่นมาก่อนสูตร ฝ่ายขายประมาณเอง · ชีตเสนอ #19) */}
          {usesBriefs && (
            <div className="form-group">
              <label htmlFor="pdr-value">{lab("projectValue")}</label>
              <MoneyInput id="pdr-value" value={value.projectValue} disabled={disabled}
                placeholder={FIELD.projectValue.placeholder}
                onChange={(v) => set({ projectValue: v ?? "" })} />
            </div>
          )}
          {usesBriefs && <div className="form-group" aria-hidden="true" />}
          <div className="form-group">
            <label htmlFor="pdr-mood">{lab("moodTone")}</label>
            <Textarea id="pdr-mood" rows={3} value={value.moodTone} disabled={disabled}
              placeholder="เช่น อบอุ่น · หรูหรา · สดชื่น"
              maxLength={cap("moodTone")} onChange={(e) => set({ moodTone: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="pdr-dir">{lab("brandDirection")}</label>
            <Textarea id="pdr-dir" rows={3} value={value.brandDirection} disabled={disabled}
              maxLength={cap("brandDirection")} onChange={(e) => set({ brandDirection: e.target.value })} />
          </div>
        </div>
        <span className={styles.fieldLabel}>{lab("target")} — เปิดแล้วเขียนต่อ</span>
        <TickAndWrite label={label("targetDemographic")} disabled={disabled} max={cap("targetDemographic")}
          value={value.targetDemographic} onChange={(v) => set({ targetDemographic: v })} />
        <TickAndWrite label={label("targetPsychographic")} disabled={disabled} max={cap("targetPsychographic")}
          value={value.targetPsychographic} onChange={(v) => set({ targetPsychographic: v })} />
        <TickAndWrite label={label("targetPainpoint")} disabled={disabled} max={cap("targetPainpoint")}
          value={value.targetPainpoint} onChange={(v) => set({ targetPainpoint: v })} />
        <div className="form-grid cols-2">
          <ChipPicker
            label={lab("archetypes")} options={BRAND_ARCHETYPES} disabled={disabled}
            value={archetypes} onChange={(v) => set({ archetypes: v })}
          >
            {BRAND_ARCHETYPES.filter((t) => archetypes.includes(t.value)).map((t) => (
              <div key={t.value} className={styles.choiceNote}>
                <label htmlFor={`pdr-archetype-${t.value}`}>{t.label}</label>
                <Input
                  id={`pdr-archetype-${t.value}`} disabled={disabled}
                  value={archetypeNotes[t.value] || ""}
                  placeholder="เขียนต่อได้ (เว้นว่างได้)"
                  maxLength={cap("archetypeNotes")}
                  onChange={(e) => set({ archetypeNotes: { ...archetypeNotes, [t.value]: e.target.value } })}
                />
              </div>
            ))}
          </ChipPicker>
        </div>
      </Section>
      )}

      {/* ── บรีฟกลิ่น (PDR กลิ่น) / กลิ่น + บรีฟสูตร (PDR สูตร) · ชีตเสนอ #24–#36 ─────────── */}
      {show("brief") && usesBriefs && (
      <Section
        flat={rail}
        title={`${gt("brief")}${briefs.length ? ` — ${briefs.length} ก้อน` : ""}`}
        open={briefs.length > 0}
        progress={progressOf("brief")}
      >
        <div className="form-grid cols-2">
          {/* ⭐ สินค้าที่จะใช้กลิ่น = 1.11 + "หัวน้ำหอมใช้กับ" ของฟอร์มเดิม (ชีตเสนอ #33) — หมวด 01/02 + อื่น ๆ พิมพ์เอง
              ⚠️ ยังเป็นต้นทางของแถว "ข้อกำหนดรายสินค้า" (เลือกได้เฉพาะหมวดที่อยู่ที่นี่) */}
          <CategoryPicker
            label="สินค้าที่จะใช้กลิ่น" heading={lab("productKinds")} categories={categories} disabled={disabled}
            value={value.productKinds} onChange={(v) => set({ productKinds: v })}
            hint="เลือกหมวดแล้วกดเพิ่ม · ไม่มีในหมวด พิมพ์ในช่อง &quot;อื่น ๆ&quot; ข้างล่าง"
          />
          <div className="form-group col-span-2">
            <label htmlFor="pdr-fragrance-use">{lab("fragranceUse")}</label>
            <Input
              id="pdr-fragrance-use" value={value.fragranceUse || ""} disabled={disabled}
              placeholder="เช่น เทียนหอมในรถ · น้ำยาปรับผ้านุ่ม"
              maxLength={cap("fragranceUse")} onChange={(e) => set({ fragranceUse: e.target.value })}
            />
          </div>
        </div>
        <span className={styles.fieldLabel}>{lab("briefs")}</span>
        {canMerge && (
          <div className={styles.topicAction}>
            <Button
              variant="quiet" size="sm" disabled={disabled}
              title={merged
                ? "ก้อนที่กรอกไว้อยู่ที่เดิม ที่เพิ่มมาเป็นก้อนว่าง"
                : "บรีฟก้อนที่ 2 เป็นต้นไปจะถูกลบ (ถามก่อน)"}
              onClick={() => switchMode(!merged)}
            >
              {merged ? `แยกบรีฟรายกลิ่น (${scentCount} ก้อน)` : "รวบเป็นบรีฟเดียว"}
            </Button>
          </div>
        )}
        {merged && (
          <small className={styles.hint}>
            บรีฟก้อนนี้ครอบทั้ง {scentCount} กลิ่น — RD ส่งได้หลาย direction จากก้อนเดียว
          </small>
        )}
        {!briefs.length ? (
          <EmptyState icon={FlaskConical}>
            ยังไม่มีบล็อกบรีฟ
            <small>เลือกใบสั่งขายในแท็บ “งาน” ก่อน — บล็อกจะขึ้นตามจำนวนกลิ่นที่ขายในใบนั้น</small>
          </EmptyState>
        ) : briefs.map((brief, i) => (
          <div key={i} className={styles.briefCard}>
            <div className={styles.briefHead}>
              {!merged && <span className={styles.briefNo}>{i + 1}</span>}
              <span className={styles.briefTitle}>
                {merged ? "บรีฟรวมทุกกลิ่น" : (brief.label || `กลิ่นที่ ${i + 1}`)}
              </span>
            </div>
            <div className="form-grid cols-2">
              <div className="form-group">
                <label htmlFor={`brief-label-${i}`}>ชื่อเรียกกลิ่น <b>*</b></label>
                <Input
                  id={`brief-label-${i}`} value={brief.label || ""} disabled={disabled}
                  placeholder="เช่น ล็อบบี้ · แนวสดชื่น"
                  onChange={(e) => setBrief(i, { label: e.target.value })}
                />
                <small className={styles.hint}>
                  ตั้งชื่อให้ต่างกันแต่ละก้อน — RD ใช้ชื่อนี้บอกว่ากลิ่นที่ส่งกลับมาตอบก้อนไหน
                </small>
              </div>
              <div className="form-group">
                <span className={styles.fieldLabel}>แก้จากกลิ่น{briefSourceRequired ? <> <b>*</b></> : " (ถ้ามี)"}</span>
                <SearchableSelect
                  value={brief.sourceScentId || ""}
                  onChange={(v) => setBrief(i, { sourceScentId: v || null })}
                  options={sourceOptionsFor(brief.sourceScentId)}
                  disabled={disabled}
                  placeholder={customerId ? "เลือกกลิ่นตั้งต้น" : "เลือกใบสั่งขายก่อน"}
                  ariaLabel={`แก้จากกลิ่น ของบรีฟ ${brief.label || i + 1}`}
                />
                <small className={styles.hint}>
                  {briefSourceRequired
                    ? "งานแก้จากกลิ่นเดิม — เลือกกลิ่นที่จะแก้ก่อนกดส่ง (เฉพาะกลิ่นของลูกค้ารายนี้)"
                    : "เลือกเมื่อบรีฟนี้แก้จากกลิ่นที่มีอยู่แล้ว — RD ได้ค่านี้ไปตอนส่งกลิ่น"}
                </small>
              </div>
            </div>
            <div className="form-group">
              <label htmlFor={`brief-body-${i}`}>{blab("brief")}</label>
              <Textarea
                id={`brief-body-${i}`} rows={3} maxLength={BRIEF_LIMITS.brief}
                value={brief.brief || ""} disabled={disabled}
                placeholder="โทนกลิ่นที่ต้องการ · ตัวอย่างอ้างอิง · ข้อจำกัด"
                onChange={(e) => setBrief(i, { brief: e.target.value })}
              />
            </div>
            <div className="form-grid cols-2">
              {[
                ["likedNotes", "like", "เช่น Woody · Citrus · Tea"],
                ["dislikedNotes", "dis", "เช่น หวานจัด · ฉุน · แป้ง"],
              ].map(([key, id, ph]) => (
                <div className="form-group" key={key}>
                  <label htmlFor={`brief-${id}-${i}`}>{blab(key)}</label>
                  <Textarea
                    id={`brief-${id}-${i}`} rows={2} value={brief[key] || ""} disabled={disabled}
                    maxLength={BRIEF_LIMITS[key]} placeholder={ph}
                    onChange={(e) => setBrief(i, { [key]: e.target.value })}
                  />
                </div>
              ))}
              <div className="form-group col-span-2">
                <label htmlFor={`brief-insp-${i}`}>{blab("inspiration")}</label>
                <Textarea
                  id={`brief-insp-${i}`} rows={2} value={brief.inspiration || ""} disabled={disabled}
                  maxLength={BRIEF_LIMITS.inspiration}
                  onChange={(e) => setBrief(i, { inspiration: e.target.value })}
                />
              </div>
            </div>
            <div className="form-group">
              <span className={styles.fieldLabel}>{blab("performance")}</span>
              <div className={styles.mentionPicker}>
                {SCENT_PERFORMANCE.map((t) => {
                  const on = (brief.performance || []).includes(t.value);
                  return (
                    <button
                      key={t.value} type="button" disabled={disabled} aria-pressed={on}
                      className={`chip ${on ? styles.tierChipOn : styles.tierChip}`}
                      onClick={() => toggle(i, "performance", t.value)}
                    >
                      {on ? "✓ " : ""}{t.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {/* ⭐ ทดสอบ / วิจัย = เลือก + รายละเอียด (ชีตเสนอ #35–36) · บรีฟเดิมที่มีแต่ข้อความยังเห็นช่องรายละเอียด */}
            <div className="form-group">
              <span className={styles.fieldLabel}>{blab("research")}</span>
              <Segmented
                selection="radio" ariaLabel={`ทดสอบ / วิจัย ของบรีฟ ${brief.label || i + 1}`}
                options={segmentOptions(PDR_RESEARCH_MODES)}
                value={brief.researchMode || ""}
                onChange={(v) => setBrief(i, { researchMode: v })}
              />
            </div>
            {(pdrResearchOn(brief.researchMode) || (!brief.researchMode && String(brief.researchTopic || "").trim())) && (
              <div className="form-group">
                <label htmlFor={`brief-res-${i}`}>อยากให้ทดสอบอะไร</label>
                <Input id={`brief-res-${i}`} value={brief.researchTopic || ""} disabled={disabled}
                  maxLength={BRIEF_LIMITS.researchTopic}
                  onChange={(e) => setBrief(i, { researchTopic: e.target.value })} />
              </div>
            )}
          </div>
        ))}
        {/* ⭐ ตัวอย่างแบรนด์ + Value Proposition ย้ายมาจาก 2.9 / 2.10 (ชีตเสนอ #30–31) — ของทั้งใบ ไม่ใช่รายกลิ่น */}
        <div className="form-group col-span-2">
          <label htmlFor="pdr-sample">{lab("brandSample")}</label>
          <Textarea
            id="pdr-sample" rows={3}
            value={value.brandSample} disabled={disabled}
            placeholder="เช่น Jo Malone Wood Sage & Sea Salt — ชอบความสดโปร่ง"
            maxLength={cap("brandSample")} onChange={(e) => set({ brandSample: e.target.value })}
          />
        </div>
        <span className={styles.fieldLabel}>{lab("vp")} — เปิดแล้วเขียนต่อ</span>
        {["vpAttribute", "vpBenefit", "vpValue"].map((key) => (
          <TickAndWrite
            key={key} label={label(key)} disabled={disabled} max={cap(key)}
            value={value[key]} onChange={(v) => set({ [key]: v })}
          />
        ))}
      </Section>
      )}

      {show("brief") && pickScent && (
      <Section flat={rail} title={gt("brief")} note={group("brief").note} open progress={progressOf("brief")}>
        <div className="form-group">
          <label htmlFor="pdr-formula-brief">{lab("formulaBrief")} <b>*</b></label>
          <Textarea
            id="pdr-formula-brief" rows={4} value={value.formulaBrief || ""} disabled={disabled}
            placeholder="รูปแบบสินค้าที่ต้องการ · เนื้อสัมผัส · ข้อจำกัดของเนื้อสาร · สิ่งที่ลูกค้าเน้น"
            maxLength={cap("formulaBrief")} onChange={(e) => set({ formulaBrief: e.target.value })}
          />
        </div>
        <ChipPicker
          label={lab("performance")} options={SCENT_PERFORMANCE} disabled={disabled}
          value={value.performance} onChange={(v) => set({ performance: v })}
        />
        <div className="form-group">
          <span className={styles.fieldLabel}>{lab("research")}</span>
          <Segmented
            selection="radio" ariaLabel="ทดสอบ / วิจัย"
            options={segmentOptions(PDR_RESEARCH_MODES)}
            value={value.researchMode || ""}
            onChange={(v) => set({ researchMode: v })}
          />
        </div>
        {pdrFieldVisible(FIELD.researchTopic, value) && (
          <div className="form-group">
            <label htmlFor="pdr-research-topic">{FIELD.researchTopic.label}</label>
            <Textarea
              id="pdr-research-topic" rows={2} value={value.researchTopic || ""} disabled={disabled}
              maxLength={cap("researchTopic")} onChange={(e) => set({ researchTopic: e.target.value })}
            />
          </div>
        )}
      </Section>
      )}

      {/* ── ข้อกำหนดผลิตภัณฑ์ / ราคา (ชีตเสนอ #37–#46) ─────────────────────────── */}
      {show("spec") && (
      <Section flat={rail} title={gt("spec")} progress={progressOf("spec")}>
        <div className="form-grid cols-2">
          {pickScent && (
            <CategoryPicker
              label="สินค้าที่ขอพัฒนา" heading={lab("productKinds")} categories={categories} disabled={disabled}
              value={value.productKinds} onChange={(v) => set({ productKinds: v })}
              hint="เลือกหมวดที่จะพัฒนาสูตรแล้วกดเพิ่ม — รายการข้างล่างเลือกได้เฉพาะหมวดที่อยู่ที่นี่"
            />
          )}
          <PdrTargetList
            targets={targets}
            onChange={onTargetsChange}
            productKinds={value.productKinds}
            categories={categories}
            disabled={disabled}
            pickScent={pickScent}
            scents={scents}
            customerId={customerId}
            dealChosen={dealChosen}
            numbers={num.target}
            heading={lab("targets")}
          />
          {legacySpec.length > 0 && (
            <div className="form-group col-span-2">
              <small className={styles.hint}>
                ใบนี้มีสเปกที่บันทึกไว้แบบฟอร์มเดิม (ทั้งใบ): {legacySpec.join(" · ")} — กรอกใหม่รายสินค้าด้านบนได้
              </small>
              <div className={styles.topicAction}>
                <Button
                  variant="quiet" size="sm" disabled={disabled}
                  onClick={() => set({ moq: "", texture: "", color: "", packSize: "" })}
                >
                  ล้างค่าที่บันทึกไว้แบบเดิม
                </Button>
              </div>
            </div>
          )}
        </div>
      </Section>
      )}

      {/* ── บรรจุภัณฑ์ — PDR สูตรเท่านั้น (ชีตเสนอ #47–#49) ──────────────────────── */}
      {show("pack") && pickScent && (
      <Section flat={rail} title={gt("pack")} progress={progressOf("pack")}>
        <div className="form-grid cols-2">
          <ChipPicker
            label={lab("packagingForms")} options={PDR_PACKAGING_FORMS} disabled={disabled}
            value={value.packagingForms} onChange={(v) => set({ packagingForms: v })}
          />
          <div className="form-group col-span-2">
            <label htmlFor="pdr-pack-other">
              {lab("packagingFormsOther")}{pdrFieldVisible(FIELD.packagingFormsOther, value) ? <> <b>*</b></> : ""}
            </label>
            <Input id="pdr-pack-other" value={value.packagingFormsOther || ""} disabled={disabled}
              placeholder={FIELD.packagingFormsOther.placeholder}
              maxLength={cap("packagingFormsOther")} onChange={(e) => set({ packagingFormsOther: e.target.value })} />
            <small className={styles.hint}>บังคับเมื่อเลือก &ldquo;อื่น ๆ&rdquo;</small>
          </div>
          <div className="form-group">
            <span className={styles.fieldLabel}>{lab("packagingArtwork")}</span>
            <SwitchRow
              on={value.packagingArtwork === "has"} disabled={disabled}
              onToggle={() => set({ packagingArtwork: value.packagingArtwork === "has" ? "none" : "has" })}
            >
              <ImageIcon size={13} aria-hidden="true" /> มีภาพประกอบ
            </SwitchRow>
            {value.packagingArtwork === "has" && (
              <small className={styles.hint}>ต้องแนบไฟล์ภาพก่อนกดส่ง (แท็บ &ldquo;กำหนดและไฟล์&rdquo;)</small>
            )}
          </div>
        </div>
      </Section>
      )}

      {/* ── เอกสาร + ไฟล์ (ชีตเสนอ #50–#55) ─────────────────────────────────────── */}
      {show("doc") && (
      <Section flat={rail} title={gt("doc")} note={group("doc").note} progress={progressOf("doc")}>
        <div className="form-group col-span-2">
          <span className={styles.fieldLabel}>{lab("docsAuto")}</span>
          <div className={styles.mentionPicker}>
            {PDR_DOCS_AUTO[kind].map((d) => <Tag key={d} label={`✓ ${d}`} tone="success" />)}
          </div>
        </div>
        {usesBriefs ? (
          <div className="form-group">
            <span className={styles.fieldLabel}>{lab("allergen")}</span>
            <SwitchRow
              on={value.allergen === "true"} disabled={disabled}
              onToggle={() => set({ allergen: value.allergen === "true" ? "false" : "true" })}
            >
              ขอ Allergen
            </SwitchRow>
            <small className={styles.hint}>ต้องขอตั้งแต่ PDR กลิ่น</small>
          </div>
        ) : (
          <div className="form-grid cols-2">
            <Derived label={lab("allergen")} value="ขอในใบพัฒนากลิ่น (PDR กลิ่น)" from="" />
            <Derived
              label={lab("fda")} from="เพิ่มรายการสินค้าก่อน ระบบบอกตามหมวด"
              value={fdaRows.length
                ? fdaRows.map((r) => `${r.state?.categoryLabel || r.code}: ${r.state ? r.state.label : "ยังไม่รู้"}`).join(" · ")
                : ""}
            />
          </div>
        )}
        <TagListInput
          id="pdr-doc-tags" label={lab("docTags")} disabled={disabled}
          value={value.docTags} onChange={(v) => set({ docTags: v })}
          suggestions={PDR_DOC_TAG_SUGGESTIONS} max={FIELD.docTags.itemMax}
        />
        {legacyDocs.length > 0 && (
          <div className="form-group col-span-2">
            <small className={styles.hint}>
              ใบนี้ติ๊กเอกสารไว้แบบฟอร์มเดิม: {legacyDocs.join(" · ")}
            </small>
            <div className={styles.topicAction}>
              <Button
                variant="quiet" size="sm" disabled={disabled}
                onClick={() => set({
                  docTags: [...new Set([...(Array.isArray(value.docTags) ? value.docTags : []), ...legacyDocs.map((d) => d.slice(0, FIELD.docTags.itemMax))])].slice(0, 20),
                  documents: [], documentsOther: "", exportDocNote: "",
                })}
              >
                ย้ายเข้ารายการเอกสารของฟอร์มใหม่
              </Button>
            </div>
          </div>
        )}
        <div className="form-group col-span-2">
          <label htmlFor="pdr-special">{lab("specialRequirements")}</label>
          <Textarea
            id="pdr-special" rows={2}
            value={value.specialRequirements} disabled={disabled}
            placeholder={FIELD.specialRequirements.placeholder}
            maxLength={cap("specialRequirements")} onChange={(e) => set({ specialRequirements: e.target.value })}
          />
        </div>
      </Section>
      )}

      {/* ── ผู้เซ็นบนเอกสาร (ม-45 · mig 0221) — ชื่อบนกระดาษ ไม่ใช่สิทธิ์ในระบบ ─────────── */}
      {show("signers") && (
      <Section flat={rail} title={gt("signers")} note={group("signers").note} progress={progressOf("signers")}>
        {SECTION.signers.fields.map((f) => {
          const picks = f.roles?.length
            ? people.filter((p) => f.roles.includes(p.role)).map((p) => p.name).filter(Boolean)
            : [];
          const listId = picks.length ? `pdr-${f.key}-list` : undefined;
          return (
            <div className="form-group" key={f.key}>
              <label htmlFor={`pdr-${f.key}`}>{f.label}</label>
              <Input
                id={`pdr-${f.key}`} value={value[f.key] || ""} disabled={disabled}
                placeholder="ชื่อผู้เซ็น (เว้นว่างได้)" maxLength={f.max}
                combo={!!listId} list={listId} autoComplete="off"
                onChange={(e) => set({ [f.key]: e.target.value })}
              />
              {listId && (
                <datalist id={listId}>
                  {picks.map((name) => <option key={name} value={name} />)}
                </datalist>
              )}
            </div>
          );
        })}
      </Section>
      )}
    </div>
  );
}
