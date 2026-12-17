"use client";
// ฟอร์มสินค้า — ใช้ร่วม 2 จุด: โมดัลเพิ่มสินค้า (/database/products) กับโมดัล
// แก้ไขสินค้า (EditProductModal) ตามกฎ [[edit-reuses-create-form]]
//
// เดิมเป็นฟอร์มคนละชุด — EditProductModal เขียนคอมเมนต์สารภาพไว้เองว่า "Layout/
// styling mirrors the add product form so both forms feel like one system" คือ
// ก๊อปกันมาแล้วต้องคอยซิงก์มือ (ตอนเพิ่มช่องสูตร mig 0112 ก็ต้องแก้ 2 ไฟล์)
//
// ต่างกันได้แค่ "โหมด" ผ่าน props:
//   creatorName    — ป้าย "ผู้สร้าง" มีเฉพาะตอนสร้าง
//   factoryPrice   — "input" (สร้าง: กรอกได้) | "readonly" (แก้: ดูอย่างเดียว
//                    ต้องกดปุ่มอัปเดตราคาผลิตแยก เพราะกระทบประวัติราคา/ต้นทุน)
//   onCodeMode     — มีสวิตช์ "ระบบใหม่" (โหมดสร้าง) · ไม่ส่ง = โหมดแก้
//                    เปิด = ไม่มีช่องพิมพ์รหัส มีตัวเลือกหมวด + แถบรหัสที่ประกอบให้
//                    ปิด = ช่องพิมพ์รหัสแบบเดิม หมวดอ่านย้อนจากรหัส (mig 0230)
import { useEffect, useState } from "react";
import CodeStrip from "@/components/ui/CodeStrip";
import MoneyInput from "@/components/ui/MoneyInput";
import ProductCategorySelect from "@/components/ui/ProductCategorySelect";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";
import SearchableSelect from "@/components/ui/SearchableSelect";
import StatusNotice from "@/components/ui/StatusNotice";
import {
  categoryInfoOf, categoryOf, showsRetailPriceForCategory,
} from "@/lib/master/categoryOf";
import { categoryNameBoth } from "@/lib/master/productCategoryOptions";
import {
  CODE_MODE_AUTO, CODE_MODE_MANUAL, FG_TYPED_HINT, codeModeOf, customerCodeSegment,
  fgCodeForCustomer, fgCodeHasRunNo, fgCodeParts,
} from "@/lib/master/masterCodes";
import {
  productDuplicateWarning, productOtherSizeHint, splitProductMatches,
} from "@/lib/master/productDuplicate";
import { brandBoth, hasBrandField } from "@/lib/master/brands";
import {
  DEFAULT_SALE_UNIT,
  DEFAULT_VOLUME_UNIT,
  SALE_UNITS,
  VOLUME_UNITS,
  hasPackagingFields,
  packagingSummary,
  unitOptions,
} from "@/lib/master/units";
import { fmtDate, fmtMoney } from "@/lib/format";
import { formulaLabel, registryLabel, scentLabel, scentRef } from "@/lib/master/registryLabel";
import { CUSTOMER_NAME_LABEL } from "@/lib/uiLabels";
import { customerSelectOptions } from "@/components/master/customerOption";
import { apiFetch } from "@/lib/apiFetch";
import { isGiftSetCategory } from "@/lib/master/giftSetFormulas";
import { giftSetPriceModeOf } from "@/lib/excise/giftSetExcise";
import { fragranceOilScentChoices, isFragranceOilCategory } from "@/lib/master/fragranceOilScent";
import GiftSetFormulaRows from "@/components/database/GiftSetFormulaRows";
import ProductRetailExcise from "@/components/database/ProductRetailExcise";

export const EMPTY_PRODUCT = {
  customerId: "", fgCode: "", productDescription: "", productDescriptionEn: "",
  // หมวดสินค้า (mig 0230): โหมดระบบใหม่เลือกจากตัวเลือกหมวดแล้วรหัสประกอบตาม ·
  // โหมดกรอกเองอ่านย้อนจากรหัสที่พิมพ์ — ทั้งสองทางเขียนลงช่องนี้ช่องเดียว
  categoryCode: "",
  // มีแบรนด์หรือไม่ (mig 0325) — สวิตช์เฉพาะกลุ่ม 02 · กลุ่ม 01 บังคับมีเสมอไม่ใช้ช่องนี้
  brandName: "", brandNameEn: "", hasBrand: true,
  // สูตรมาจากทะเบียน (mig 0171) — formulaName/Code/Date เป็น snapshot ที่ server
  // เติมให้จาก formulaId ฟอร์มไม่ต้องส่ง (เก็บไว้ใน state เพื่อโชว์ค่าเดิมของ
  // สินค้าที่ยังไม่ผูกทะเบียนเท่านั้น)
  formulaId: "", formulaName: "", formulaCode: "", formulaDate: "",
  // กลิ่นจากทะเบียน — ฟอร์มส่งเองเฉพาะหมวดหัวน้ำหอม 02-020 (มติ 2026-11-02 · fragranceOilScent.js)
  // หมวดอื่น server derive จากสูตร และไม่อ่านค่านี้
  scentId: "",
  // ชุดของขวัญ (01-037 · mig 0403) — รายการ (หมวด, สูตร) แทนสูตรเดี่ยว · หมวดอื่นไม่ใช้
  formulaComponents: [],
  // วิธีแจ้งราคาขายปลีกของชุดของขวัญ ('set' | 'pieces' · mig 0433 · **ทุกชุด** R3) — ว่าง = ยังไม่เลือก
  // (ไม่มีค่าตั้งต้น · ไม่บังคับตอนบันทึก R1 — ชุดที่เสียภาษีไปติดที่ด่านยื่นขึ้นทะเบียน)
  giftSetPriceMode: "",
  volume: "", volumeUnit: DEFAULT_VOLUME_UNIT, saleUnit: DEFAULT_SALE_UNIT, piecesPerCase: "", costPrice: "", retailPriceIncVat: "",
  // หมายเหตุประจำสินค้า (mig 0317) — ติดไปกับรายการบนใบเสนอราคา/ใบสั่งขาย
  docNote: "", docNoteEn: "",
};

// ช่องที่โมดัลแก้ดึงจากสินค้าเดิม (costPrice ไม่อยู่ในนี้ — อัปเดตผ่าน action แยก)
export const PRODUCT_EDIT_FIELDS = [
  "customerId", "fgCode", "categoryCode", "productDescription", "productDescriptionEn",
  "brandName", "brandNameEn", "hasBrand", "formulaId", "formulaName", "formulaCode", "formulaDate", "scentId",
  "volume", "volumeUnit", "saleUnit", "piecesPerCase", "retailPriceIncVat",
  "docNote", "docNoteEn",
];

export const productToForm = (p) => {
  const seed = { ...EMPTY_PRODUCT };
  for (const k of PRODUCT_EDIT_FIELDS) seed[k] = p[k] ?? "";
  return { ...seed, ...giftSetFormSeed(p) };
};

/* รายการสูตรของชุดของขวัญจากสินค้าเดิม (GET /api/products/[id] แนบ `formulaComponents` มาให้)
   ⚠️ สินค้าที่ไม่มีอาเรย์ติดมา (โหลดจากลิสต์ที่ไม่แนบ) = **ไม่ใส่คีย์** — ส่ง `[]` ไปแทน = API อ่านเป็น
   "ถอดสูตรทั้งชุด" ทั้งที่ผู้ใช้ไม่ได้แตะ · ไม่มีคีย์ในบอดี้ = API คงรายการเดิม */
export function giftSetFormSeed(product) {
  if (!Array.isArray(product?.formulaComponents)) return {};
  return {
    formulaComponents: product.formulaComponents.map((row) => ({
      id: row.id, categoryCode: row.categoryCode || "", formulaId: row.formulaId || "",
      // ราคาต่อชิ้น + จำนวนชิ้นของแถว (mig 0430 · ทุกแถวเมื่อแจ้งรายชิ้น R3) — ไม่พกมา = บันทึกครั้งถัดไปล้างราคาทิ้งเงียบ ๆ
      retailPriceIncVat: row.retailPriceIncVat ?? "", pieceQty: row.pieceQty ?? "",
    })),
    // วิธีแจ้งราคาที่เคยเลือก (mig 0433 · ถอยไปอ่าน exciseTaxBase ของแถวก่อน 0433) — ว่าง = ยังไม่เลือก (ไม่มีค่าตั้งต้น)
    giftSetPriceMode: giftSetPriceModeOf(product) || "",
  };
}

// กล่องบอกหมวดหมู่/ภาษีสรรพสามิต/จดแจ้ง อย. — ธงมาจากช่องติ๊กบนหมวดสินค้า
// (product_types.isExcise / requiresFdaNotice, mig 0131)
//
// รับ **รหัสหมวด** ตรง ๆ (โหมดระบบใหม่: มาจากตัวเลือกหมวด) หรืออ่านย้อนจากรหัส FG
// ที่พิมพ์ (โหมดกรอกเอง) — สองทางนี้คือสองโหมดของฟอร์ม ไม่ใช่กล่องคนละใบ
function CategoryBox({ categoryCode, fgCode, productTypes }) {
  const code = categoryCode || categoryOf(fgCode);
  const cat = categoryInfoOf(code, productTypes);
  if (!categoryCode && !fgCode) {
    return <span className="text-xs text-[var(--text-3)] mt-1">เฉพาะหมวดที่ติ๊ก &quot;เสียภาษีสรรพสามิต&quot; เท่านั้นที่ระบบจะคิดภาษีสรรพสามิต</span>;
  }
  if (!cat.code) {
    return <div className="mt-2 text-xs text-[var(--text-3)] italic">รูปแบบรหัส FG ไม่ถูกต้อง (ไม่พบโครงสร้างหมวดหมู่ XX-YYY)</div>;
  }
  if (!cat.found) {
    if (!productTypes.length) return null; // ยังโหลดไม่เสร็จ — อย่าเพิ่งฟ้องว่าไม่มีหมวด
    return <div className="mt-2 text-xs text-[var(--red)] bg-[var(--red-soft)] p-2 rounded border border-[var(--border)]">พบหมวดหมู่ <strong>{cat.code}</strong> แต่ไม่มีในฐานข้อมูล (อาจพิมพ์ผิด หรือเป็นหมวดใหม่)</div>;
  }
  if (cat.typeInfo.isActive === false) {
    return (
      <div className="mt-2 text-xs text-[var(--red)] bg-[var(--red-soft)] p-2 rounded border border-[var(--border)]">
        หมวด <strong>{[cat.code, categoryNameBoth(cat.typeInfo)].filter(Boolean).join(" ")}</strong> ถูกพักใช้งานแล้ว ข้อมูลเดิมยังดูได้ แต่ไม่สามารถใช้กับสินค้าใหม่หรือเปลี่ยนสินค้าอื่นมาเป็นหมวดนี้
      </div>
    );
  }
  const isExcise = !!cat.typeInfo.isExcise;
  const requiresFda = !!cat.typeInfo.requiresFdaNotice;
  return (
    <div className={`mt-2 p-3 text-xs rounded-lg border border-[var(--border)] flex flex-col gap-1 ${isExcise ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-[var(--panel-2)] text-[var(--text-2)]"}`}>
      <div className="flex items-center gap-2">
        {/* พื้นชิปเคยเป็น bg-white/50 — บนธีมมืดกลายเป็นขาวจาง ๆ ทับตัวอักษรสีส้ม
            อ่านแทบไม่ออก · ใช้พื้นของระบบแทนเพื่อให้อ่านได้ทั้งสองธีม */}
        <span className="font-mono px-1.5 py-0.5 rounded text-[10px] font-bold bg-[var(--panel)]">{cat.code}</span>
        <span className="font-semibold">{categoryNameBoth(cat.typeInfo) || cat.code}</span>
      </div>
      <div className="text-[11px] opacity-80 pl-1">กลุ่มหลัก: {cat.typeInfo.mainCategoryName}</div>
      {/* เตือนเฉพาะหมวดที่ติ๊กธง (ส่วนน้อย) — หมวดอื่นไม่ต้องพูดถึงภาษี/อย. เลย
          ⭐ 11/11 (F1): สถานะสรรพสามิตของ "สินค้าตัวนี้" พูดที่หัวข้อ ④ ที่เดียว — กล่องนี้บอกแค่ธงของ **หมวด**
          (ชุดของขวัญอยู่หมวดที่ไม่ติ๊ก แต่เสียภาษีได้จากสูตรในชุด ⇒ ถ้าพูดว่า "สินค้านี้ต้อง…" ที่นี่ จะขัดกับหัวข้อ ④) */}
      {isExcise && (
        <div className="mt-1 pl-1 font-semibold">หมวดนี้เสียภาษีสรรพสามิต — สถานะและราคาขายปลีกอยู่หัวข้อ 4</div>
      )}
      {requiresFda && (
        <div className={`mt-1 pl-1 font-semibold ${isExcise ? "" : "text-[var(--blue)]"}`}>📋 หมวดนี้ต้องจดแจ้ง อย. — โปรดตรวจว่าสินค้าได้จดแจ้งก่อนวางจำหน่าย</div>
      )}
    </div>
  );
}

export default function ProductForm({
  form,
  onForm,                    // (patch) => void
  productTypes = [],
  customers = [],
  formulas = [],             // ทะเบียนสูตร (mig 0171) — ที่มาเดียวของข้อมูลสูตร
  scents = [],               // ทะเบียนกลิ่น — ช่องกลิ่นของ FG หัวน้ำหอม (02-020)
  brandOptions = [],         // [{th,en}] ของลูกค้าที่เลือก
  onCustomerChange,          // (customerId) => void — caller ล้างแบรนด์/โหลดใหม่
  creatorName = null,        // ป้าย "ผู้สร้าง" (เฉพาะตอนสร้าง)
  factoryPrice = "input",    // "input" | "readonly"
  currentCostPrice = null,   // โชว์ตอน readonly
  // ⭐ สินค้าตัวนี้ต้องเสียภาษีสรรพสามิตตามธงที่บันทึกไว้ (`isExciseTaxable === true` — RA บังคับรายตัวในหมวดอื่นได้)
  //    ⇒ ช่องราคาขายปลีกต้องโผล่แม้หมวดไม่ใช้ราคา: หน้ารายละเอียดเตือน "ต้องเติมราคาก่อน" ใบนี้อยู่ (ตรวจตัวเลข 26/10 · L16c)
  taxable = false,
  // ธงรายตัวของ RA บนสินค้า (โมดัลแก้ส่ง `product.taxableOverride` · สร้าง = null) — หัวข้อ ④ ใช้บอกสถานะ ไม่ได้แก้ที่นี่
  taxableOverride = null,
  // ── โหมดรหัสสินค้า (มติผู้ใช้ 2026-08-12 "แบบ A") ────────────────────────
  // onCodeMode = null (ค่าตั้งต้น) แปลว่าไม่มีสวิตช์ = โหมดแก้
  codeMode = CODE_MODE_MANUAL,
  onCodeMode = null,
  nextFgRunNo = null,        // เลขรันถัดไปสำหรับแถบรหัส (พรีวิว ไม่ใช่เลขที่จองแล้ว)
  fgLocked = false,          // รหัสที่ระบบออกให้ = ล็อกตอนแก้ (API บังคับซ้ำอยู่แล้ว)
  selfId = null,             // โหมดแก้: id ของใบนี้เอง — กันรายงานว่า "ซ้ำกับตัวเอง"
  savedCustomerId = null,    // โหมดแก้: เจ้าของที่บันทึกไว้ — คำใบ้ "รหัสจะเปลี่ยน" ขึ้นเฉพาะตอนเปลี่ยนเจ้าของจริง
  // โหมดแก้: ส่ง RD ลง BOM แล้ว (mig 0419) ⇒ สูตร/กลิ่น + ปริมาตร/หน่วยบรรจุล็อก · ค่า = ข้อความบอกทางออก (PATCH ตีกลับ 409 ซ้ำอยู่แล้ว)
  bomLock = "",
}) {
  const set = (k) => (e) => onForm({ [k]: e?.target ? e.target.value : e });
  const money = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? "-" : fmtMoney(v));
  const mode = codeModeOf(codeMode);
  const autoCode = !!onCodeMode && mode === CODE_MODE_AUTO;

  // หมวดสินค้า: โหมดระบบใหม่เลือกจากตัวเลือกหมวดกลาง · โหมดกรอกเอง**อ่านจากรหัสที่พิมพ์
  // เท่านั้น** — ไม่ถอยไปใช้ form.categoryCode เพราะค่านั้นอาจเป็นของที่เลือกไว้ก่อนกด
  // ปิดสวิตช์ แล้วกล่องหมวดจะประกาศหมวดที่ยังไม่มีรหัสรองรับ (เห็นตอนพรีวิว: ช่องรหัส
  // ว่าง แต่กล่องยังบอกว่า 01-002 ต้องเสียภาษีสรรพสามิต)
  const categoryCode = autoCode ? (form.categoryCode || "") : (categoryOf(form.fgCode) || "");

  // ── เช็คสินค้าซ้ำของลูกค้ารายนี้ (มติผู้ใช้ 2026-08-12) ────────────────────
  // โหลด FG ของลูกค้าที่เลือกครั้งเดียวต่อ 1 ลูกค้า แล้วเทียบชื่อ/ขนาดในเครื่องระหว่าง
  // พิมพ์ — ลิสต์ต่อลูกค้าสั้น (หลักสิบ) และคนกรอกแก้ชื่อ/ขนาดหลายรอบกว่าจะลงตัว
  // ยิงทุกครั้งที่พิมพ์คือยิงเปล่า
  const [customerProducts, setCustomerProducts] = useState([]);
  useEffect(() => {
    if (!form.customerId) { setCustomerProducts([]); return undefined; }
    const controller = new AbortController();
    (async () => {
      try {
        const res = await apiFetch(`/api/master/products/by-customer?customerId=${encodeURIComponent(form.customerId)}`, { signal: controller.signal });
        setCustomerProducts(res.ok ? await res.json() : []);
      } catch {
        // โหลดไม่ได้ = ไม่เตือน (ไม่ใช่เตือนผิด) — รหัส FG ยังกันซ้ำที่ระดับ DB อยู่
        setCustomerProducts([]);
      }
    })();
    return () => controller.abort();
  }, [form.customerId]);

  const { sameSize, otherSize } = splitProductMatches(customerProducts, form, { excludeId: selfId });
  const duplicateWarning = productDuplicateWarning(sameSize);
  const otherSizeHint = productOtherSizeHint(otherSize);
  const selectedCustomer = customers.find((c) => c.id === form.customerId) || null;

  // ราคาขายปลีกโผล่เฉพาะกลุ่มหลัก 01 · **แต่ถ้าสินค้าตัวนี้มีราคาค้างอยู่ ต้องโชว์เสมอ**
  // ไม่ว่าหมวดไหน — ซ่อนช่องที่ยังมีค่า = ค่าติดอยู่ในฐานข้อมูลโดยไม่มีทางเห็นหรือลบ
  // (ราคาขายปลีกเป็นฐานคิดภาษีสรรพสามิต ค่าค้างที่มองไม่เห็นจึงอันตรายกว่าช่องเกินมา)
  // หน่วยขายที่กรอกอยู่ — ใช้พูดในคำอธิบายช่องอื่นให้เป็นภาษาของสินค้าตัวนี้จริง ๆ
  // ("ขนาดของ 1 ขวด" ชัดกว่า "ขนาดของ 1 หน่วยขาย")
  const saleUnitLabel = form.saleUnit || DEFAULT_SALE_UNIT;
  // กลุ่ม 03/04 ไม่มีของให้วัดขนาด ⇒ ไม่มีช่องปริมาตร/หน่วยบรรจุ/ต่อลังเลย (ดู units.js)
  // ⚠️ ต้องอ่านจาก categoryCode ตัวเดียวกับที่ฟอร์มใช้ตัดสินใจเรื่องอื่น ไม่ใช่ form.categoryCode
  // ดิบ ๆ (โหมดพิมพ์รหัสเองไม่ได้อัปเดตช่องนั้น — ดูคอมเมนต์ที่ประกาศ categoryCode)
  const showPackaging = hasPackagingFields(categoryCode);
  // กลุ่ม 03/04 ไม่ได้ขายใต้แบรนด์ของลูกค้า ⇒ ไม่มีช่องแบรนด์เลย (ดู brands.js)
  // อ่านจาก categoryCode ตัวเดียวกับช่องอื่น ไม่ใช่ form.categoryCode ดิบ ๆ
  // ⚠️ ส่งแค่รหัสหมวด (สตริง) ไม่ใช่ทั้ง form — ตัดสินแค่ "หมวดนี้มีบล็อกแบรนด์ไหม"
  // ยังไม่เกี่ยวกับสวิตช์มี/ไม่มีแบรนด์ของกลุ่ม 02 (เงื่อนไขนั้นอยู่ในบล็อกเอง ด้านล่าง)
  const showBrand = hasBrandField(categoryCode);
  // กลุ่ม 02 ธุรกิจบริการ: แบรนด์เลือกได้ว่ามีหรือไม่มี ต่อสินค้าหนึ่งตัว (มติผู้ใช้
  // 2026-08-31, mig 0325) — กลุ่ม 01 ยังบังคับมีเสมอ ไม่มีสวิตช์นี้
  const brandToggleable = String(categoryCode || "").slice(0, 2) === "02";
  const brandOn = form.hasBrand !== false;
  const packaging = showPackaging ? packagingSummary(form) : "";

  const inRetailCategory = showsRetailPriceForCategory(categoryCode, productTypes);
  const hasRetailValue = form.retailPriceIncVat !== "" && form.retailPriceIncVat != null;
  const showRetail = inRetailCategory || hasRetailValue || taxable;

  // สูตรที่เก็บเข้ากรุแล้วไม่ให้เลือกใหม่ แต่ตัวที่สินค้านี้ผูกอยู่ต้องคงอยู่ในลิสต์
  // เสมอ ไม่งั้นแค่เปิดฟอร์มแก้ชื่อสินค้าแล้วกดบันทึก สูตรจะหลุดเงียบ ๆ
  // ⭐ 1 สูตรผูกได้หลาย FG (มติผู้ใช้ 2026-09-22 · ม-150) — ไม่ตัดสูตรที่ FG อื่นใช้อยู่ออกแล้ว
  const pickedFormula = formulas.find((f) => f.id === form.formulaId) || null;
  // อ่านจาก categoryCode ตัวเดียวกับช่องอื่น (โหมดพิมพ์รหัสเองอ่านจากรหัสที่พิมพ์)
  const giftSet = isGiftSetCategory(categoryCode);
  // ⭐ หัวน้ำหอม (02-020 · มติผู้ใช้ 2026-11-02): ช่องกลิ่นแทนช่องสูตร — สายขอ RD ส่งเป็นหัวน้ำหอม = กลิ่นอย่างเดียว ไม่มีสูตร
  const fragranceOil = isFragranceOilCategory(categoryCode);
  const pickedScent = scents.find((s) => s.id === form.scentId) || null;
  const scentOptions = fragranceOilScentChoices(scents, form.scentId).map((s) => ({
    value: s.id,
    label: scentLabel(s)
      + (s.customerName ? ` · ${s.customerName}` : "")
      + (s.status === "archived" ? " (เลิกใช้แล้ว)" : ""),
  }));
  const formulaOptions = formulas
    .filter((f) => f.status !== "archived" || f.id === form.formulaId)
    .map((f) => ({
      value: f.id,
      label: formulaLabel(f)
        + (f.customerName ? ` · ${f.customerName}` : "")
        + (f.status === "archived" ? " (เก็บเข้ากรุแล้ว)" : ""),
    }));

  return (
    <>
      {/* ── รหัสสินค้า + สวิตช์โหมด — อยู่เหนือทุก section (มติผู้ใช้ 2026-08-12 แบบ A)
          โหมดระบบใหม่: รหัสไม่ใช่ช่องกรอก แต่เป็น **ผลของสามคำตอบด้านล่าง** จึงโชว์
          เป็นแถบที่โตขึ้นทีละท่อนตามที่ตอบ — ท่อนไหนยังว่างคือยังไม่ได้ตอบข้อนั้น ── */}
      <div className="mb-6">
        <div className="form-group">
          <label className="flex items-center gap-2 flex-wrap">
            <span>รหัสสินค้า (FG Code) <span className="text-[var(--red)]">*</span></span>
            {onCodeMode && (
              <button
                type="button"
                className="ui-switch ml-auto"
                data-on={mode === CODE_MODE_AUTO ? "1" : undefined}
                aria-pressed={mode === CODE_MODE_AUTO}
                onClick={() => onCodeMode(mode === CODE_MODE_AUTO ? CODE_MODE_MANUAL : CODE_MODE_AUTO)}
              >
                <i aria-hidden="true" />ระบบใหม่ — ออกรหัสให้เอง
              </button>
            )}
          </label>
          {autoCode ? (
            <>
              <CodeStrip
                parts={fgCodeParts({
                  arCode: selectedCustomer?.arCode,
                  categoryCode,
                  runNo: nextFgRunNo,
                })}
                ariaLabel="รหัสสินค้าที่ระบบจะออกให้"
              />
              {/* คำกำกับใต้แถบต้องเปลี่ยนตามหมวดด้วย — หมวด 03/04 ไม่มีเลขรัน
                  ถ้ายังเขียนว่า "เลขรันจองตอนกดบันทึก" คนกรอกจะรอท่อนที่ไม่มีวันมา
                  และไม่รู้ว่าคู่ลูกค้า+หมวดรองนี้สร้างซ้ำไม่ได้จนกว่าจะโดนตีกลับ */}
              <span className="text-xs text-[var(--text-3)] mt-1">
                {selectedCustomer && selectedCustomer.arCode && !customerCodeSegment(selectedCustomer.arCode)
                  ? `ลูกค้ารายนี้มีรหัส ${selectedCustomer.arCode} ซึ่งไม่ใช่รูปแบบ AR ที่ระบบรู้จัก — ปิดสวิตช์แล้วกรอกรหัสสินค้าเอง`
                  : categoryCode && !fgCodeHasRunNo(categoryCode)
                    ? "หมวดนี้ออกรหัสโดยไม่มีเลขรัน — ลูกค้าหนึ่งรายมีได้หนึ่งรายการต่อหมวดรอง"
                    : "เลือกลูกค้าและหมวดด้านล่างให้ครบ แล้วรหัสจะประกอบเอง · เลขรันจองตอนกดบันทึก"}
              </span>
            </>
          ) : (
            <>
              <input
                type="text"
                name="fgCode"
                value={form.fgCode}
                onChange={(e) => {
                  // โหมดกรอกเอง: หมวดอ่านย้อนจากรหัสที่พิมพ์ — เก็บลงช่องเดียวกับที่
                  // ตัวเลือกหมวดเขียน (form.categoryCode) เพื่อไม่ให้มีสองแหล่งความจริง
                  const fgCode = e.target.value;
                  onForm({ fgCode, categoryCode: categoryOf(fgCode) || "" });
                }}
                required
                readOnly={fgLocked}
                placeholder="เช่น FG-109-01-002-0001 หรือ FG-1050-01-002-10400"
                className="premium-input w-full font-mono text-base"
                style={fgLocked ? { color: "var(--text-3)", background: "var(--panel-2)", cursor: "not-allowed" } : undefined}
              />
              {fgLocked ? (
                <span className="text-xs text-[var(--text-3)] mt-1">
                  รหัสนี้ออกโดยระบบ (เลขรันอัตโนมัติ) จึงแก้ไม่ได้ — ต้องการรหัสอื่นต้องสร้างรายการใหม่
                </span>
              ) : (
                <span className="text-xs text-[var(--text-3)] mt-1">
                  {/* กรอกเองรับทั้งสองรูปแบบ (มติเจ้าของ 17/12/2026) — ใช้พิมพ์รหัสที่ ERP ออกให้ */}
                  กรอกเอง {FG_TYPED_HINT} — ระบบอ่านหมวด BB-CCC จากรหัสให้เอง · รูปแบบระบบใหม่ท่อน AAAA ต้องตรงกับลูกค้าที่เลือก และบันทึกแล้วแก้รหัสไม่ได้
                </span>
              )}
              <CategoryBox fgCode={form.fgCode} productTypes={productTypes} />
            </>
          )}
        </div>
      </div>

      {/* Section 1: product */}
      <div className="mb-6">
        <div className="flex justify-between items-center border-b border-[var(--border)] pb-3 mb-5">
          <h3 className="font-semibold text-[var(--text)]">1. สินค้าคืออะไร (Product)</h3>
          {creatorName && (
            <span className="text-xs font-semibold text-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1 rounded-full">
              ผู้สร้าง: {creatorName}
            </span>
          )}
        </div>
        <div className="form-grid cols-2">
          {/* หมวดสินค้า ขึ้นก่อนลูกค้า/แบรนด์ (มติผู้ใช้ 2026-08-31) — เดิมอยู่ถัดจาก
              ช่องแบรนด์ ทั้งที่หมวดเป็นตัวกำหนดว่าช่องแบรนด์บังคับ/มีสวิตช์/ไม่มีช่องเลย
              (hasBrandField, brands.js) คนกรอกจึงเจอช่องแบรนด์ก่อนรู้ว่าหมวดต้องการอะไร
              ตัวเลือกหมวดกลางตัวเดียวกับฟอร์มดีล/โครงการ (TwoPanePicker 105 หมวด/4 กลุ่ม)
              — โผล่เฉพาะโหมดระบบใหม่ เพราะโหมดกรอกเองหมวดฝังอยู่ในรหัสที่พิมพ์แล้ว การมี
              ตัวเลือกซ้ำอีกช่องคือการพูดเรื่องเดียวกันสองทาง */}
          {autoCode && (
            <div className="form-group col-span-2">
              {/* ป้ายมากับตัวคอนโทรลเอง — ผู้เรียกใส่ป้ายซ้อนอีกชั้นเมื่อไร จะได้
                  "หมวดสินค้า *" สองบรรทัดติดกัน (เจอตอนพรีวิวรอบแรก) */}
              <ProductCategorySelect
                categories={productTypes}
                value={categoryCode}
                onChange={(code) => onForm({ categoryCode: code || "" })}
                required
              />
              <CategoryBox categoryCode={categoryCode} productTypes={productTypes} />
            </div>
          )}
          {/* ⭐ ลูกค้าขึ้นก่อนช่องอื่นที่เหลือ — เป็นตัวกำหนดทั้ง **ท่อน AAAA ของรหัส** และชุด
              แบรนด์ที่เลือกได้ (กฎ "ตัวกำหนดบริบทอยู่บนสุด" — หมวดมาก่อนตามกฎเดียวกัน
              เพราะกำหนดว่าช่องแบรนด์เอาไว้ทำอะไรได้บ้าง)
              ⭐ **ลูกค้า | แบรนด์ อยู่แถวเดียวกัน** (มติผู้ใช้ 2026-08-12) — เป็นคู่ที่
              อ่านคู่กันและขึ้นต่อกัน (แบรนด์มาจากลูกค้าที่เลือก ก่อนเลือกลูกค้าช่องขวา
              กดไม่ได้) · เอกสารวิธีคิดออกแบบฟอร์ม §1 ยกคู่นี้เป็นตัวอย่างไว้ตรง ๆ */}
          <div className={showBrand ? "form-group" : "form-group col-span-2"}>
            <label>{CUSTOMER_NAME_LABEL} (เจ้าของสินค้า) <span className="text-[var(--red)]">*</span></label>
            <SearchableSelect
              entity="customer"
              value={form.customerId}
              onChange={onCustomerChange}
              placeholder="ค้นหารหัส / ชื่อลูกค้า..."
              emptyText="ไม่พบลูกค้า"
              options={customerSelectOptions(customers)}
            />
            <span className="text-xs text-[var(--text-3)] mt-1">
              {creatorName
                ? (showBrand
                  ? "FG ทุกตัวต้องผูกกับลูกค้า — แบรนด์จะมาจากลูกค้าที่เลือก"
                  : "FG ทุกตัวต้องผูกกับลูกค้า — หมวดนี้เป็นค่าบริการ จึงไม่มีแบรนด์")
                : "เปลี่ยนเจ้าของแล้ว สินค้าจะกลับเป็น “รออนุมัติ” ให้ตรวจซ้ำ"}
            </span>
            {/* รหัสที่ระบบออกให้เดินตามเจ้าของ (มติเจ้าของ 12/11/2026 · lib/master/fgCustomerCode.js)
                — บอกก่อนกดบันทึกว่ารหัสจะเป็นอะไร · FG ที่ขึ้นเอกสารแล้ว PATCH ตีกลับ 409 พร้อมเหตุ */}
            {/* ⚠️ ขึ้นเฉพาะตอนเลือกเจ้าของคนใหม่ — PATCH เขียนรหัสใหม่เฉพาะตอน customerId เปลี่ยน
                FG ที่ค้างรหัสเก่าอยู่แล้ว (เช่นแก้ AR ไปก่อนมีกติกานี้) เปิดฟอร์มเฉย ๆ ต้องไม่ถูกบอกว่าจะเปลี่ยน */}
            {!creatorName && fgLocked && form.customerId !== savedCustomerId && (() => {
              const next = fgCodeForCustomer(form.fgCode, selectedCustomer?.arCode);
              return next && next !== String(form.fgCode || "").trim() ? (
                <span className="text-xs text-[var(--amber)] mt-1">
                  รหัสจะเปลี่ยนเป็น <span className="font-mono">{next}</span> (หมวดและเลขรันเดิม) · ถ้า FG นี้ขึ้นเอกสารของลูกค้าเดิมแล้ว ระบบจะไม่ให้ย้าย
                </span>
              ) : null;
            })()}
          </div>
          {/* แบรนด์: กลุ่ม 03 ค่าออกแบบ / 04 รายได้อื่นๆ ไม่มีช่องนี้ (มติ 2026-08-21 ·
              ดู brands.js) — ช่องหายพร้อมกับค่าที่ server ล้างให้ ไม่ใช่ซ่อนทับค่าเดิม
              กลุ่ม 02 มีสวิตช์มี/ไม่มีแบรนด์ (มติ 2026-08-31, mig 0325) — ปิดสวิตช์แล้ว
              ช่องกรอกหายเหมือนกลุ่ม 03/04 แต่ยังเปิดกลับมาได้เพราะบล็อกไม่ได้หายทั้งก้อน */}
          {showBrand && (
          <div className="form-group">
            <label className="flex items-center gap-2 flex-wrap">
              <span>ชื่อแบรนด์ {(!brandToggleable || brandOn) && <span className="text-[var(--red)]">*</span>}</span>
              {brandToggleable && (
                <button
                  type="button"
                  className="ui-switch ml-auto"
                  data-on={brandOn ? "1" : undefined}
                  aria-pressed={brandOn}
                  onClick={() => onForm(brandOn
                    ? { hasBrand: false, brandName: "", brandNameEn: "" }
                    : { hasBrand: true })}
                >
                  <i aria-hidden="true" />มีแบรนด์
                </button>
              )}
            </label>
            {(!brandToggleable || brandOn) ? (
              <>
                <SearchableSelect
                  entity="brand"
                  disabled={!form.customerId}
                  options={brandOptions.map((b) => ({ value: b.th || b.en, label: brandBoth(b.th, b.en), search: `${b.th} ${b.en}` }))}
                  value={form.brandName || form.brandNameEn || ""}
                  onChange={(v) => {
                    const hit = brandOptions.find((b) => (b.th || b.en) === v || b.en === v);
                    onForm({ brandName: hit ? hit.th || "" : v, brandNameEn: hit ? hit.en || "" : "" });
                  }}
                  placeholder={form.customerId ? "เลือกแบรนด์ของลูกค้า..." : "เลือกลูกค้าก่อน"}
                  emptyText="ยังไม่มีแบรนด์ของลูกค้านี้ — เพิ่มที่หน้าข้อมูลลูกค้า"
                />
                <span className="text-xs text-[var(--text-3)] mt-1">แบรนด์มาจากข้อมูลลูกค้า (โชว์ EN · TH) — เพิ่ม/แก้ชื่อได้ที่หน้าลูกค้า</span>
              </>
            ) : (
              <span className="text-xs text-[var(--text-3)] mt-1 italic">สินค้านี้ไม่มีแบรนด์ — ชื่อแบรนด์เดิม (ถ้ามี) จะถูกล้างตอนบันทึก</span>
            )}
          </div>
          )}
          {/* ชื่อ TH/EN อยู่แถวเดียวกัน — เดิมกินคนละแถวเต็มทั้งที่ช่องสั้น และเงื่อนไข
              "อย่างน้อย 1 ภาษา" ไปแปะใต้ช่อง EN ช่องเดียว คนที่กรอก TH แล้วข้ามจึงไม่เห็น
              ตอนนี้ดาวอยู่ที่ป้ายทั้งสองช่อง + คำอธิบายกินเต็มแถวใต้ทั้งคู่ */}
          <div className="form-group">
            <label>ชื่อสินค้า / รายละเอียด (ไทย) <span className="text-[var(--red)]">*</span></label>
            <input type="text" name="productDescription" value={form.productDescription} onChange={set("productDescription")} placeholder="เช่น มิดไนท์บลูม" className="premium-input w-full" />
          </div>
          <div className="form-group">
            <label>ชื่อสินค้า / รายละเอียด (อังกฤษ) <span className="text-[var(--red)]">*</span></label>
            <input type="text" name="productDescriptionEn" value={form.productDescriptionEn} onChange={set("productDescriptionEn")} placeholder="e.g. Midnight Bloom" className="premium-input w-full" />
          </div>
          <div className="form-group col-span-2">
            <span className="text-xs text-[var(--text-3)]">กรอกอย่างน้อย 1 ภาษา (ไทยหรืออังกฤษ) — ไม่ต้องครบทั้งสอง</span>
            {/* ด่านซ้ำของสินค้า = ลูกค้า + ชื่อ + ขนาดบรรจุ (ขนาดอยู่ section 2 แต่คำเตือน
                อยู่ตรงนี้ เพราะ "ชื่อ" คือช่องที่คนกำลังตัดสินใจว่าจะตั้งซ้ำหรือไม่)
                · ตรงทั้งชื่อและขนาด = เตือน (บันทึกต่อได้ตามมติ — มีเคสที่ตั้งใจซ้ำจริง)
                · ชื่อเดียวกันคนละขนาด = เรื่องปกติของตระกูลสินค้า บอกเฉย ๆ ไม่ใช่เตือน */}
            {duplicateWarning && (
              <span className="text-xs text-[var(--amber)] mt-1">{duplicateWarning}</span>
            )}
            {!duplicateWarning && otherSizeHint && (
              <span className="text-xs text-[var(--text-3)] mt-1">{otherSizeHint}</span>
            )}
          </div>
          {/* หมายเหตุประจำสินค้า (mig 0317) — ตั้งที่นี่ครั้งเดียว ระบบเติมลงรายการ
              ตอนเลือกสินค้าในใบเสนอราคา แล้วก๊อปต่อไปใบสั่งขายพร้อมบรรทัด
              ⚠️ สองภาษาเพราะเอกสารเลือกภาษาได้ — ใบอังกฤษพิมพ์ช่องขวา
              ⚠️ แก้สองช่องนี้ **ไม่ทำให้ต้องอนุมัติสินค้าใหม่** (PRODUCT_DOC_NOTE_FIELDS)
              แต่ก็ไม่ย้อนไปแก้ใบที่ออกไปแล้ว — ข้อความถูกตรึงลงบรรทัดตอนสร้าง */}
          <div className="form-group">
            <label>หมายเหตุบนเอกสารขาย (ไทย)</label>
            <Textarea rows={3} name="docNote" value={form.docNote ?? ""} onChange={set("docNote")} placeholder="เช่น บรรจุขวดแก้วพร้อมกล่อง ตามตัวอย่างที่ลูกค้าอนุมัติ" className="w-full" />
          </div>
          <div className="form-group">
            <label>หมายเหตุบนเอกสารขาย (อังกฤษ)</label>
            <Textarea rows={3} name="docNoteEn" value={form.docNoteEn ?? ""} onChange={set("docNoteEn")} placeholder="e.g. Packed in glass bottle with gift box, per approved sample" className="w-full" />
          </div>
          <div className="form-group col-span-2">
            <span className="text-xs text-[var(--text-3)]">ไม่บังคับ — ถ้ากรอกไว้ ระบบจะเติมให้เองใต้รายการสินค้าในใบเสนอราคา/ใบสั่งขาย และคนออกใบแก้เฉพาะใบนั้นได้</span>
          </div>
        </div>
      </div>

      {/* ── 4 หัวข้อตามลำดับที่คนคิด (มติเจ้าของ 11/11/2026 F1 · docs/product-form-rework.md):
          ① สินค้าคืออะไร → ② ข้างในมีอะไร → ③ บรรจุและหน่วยขาย → ④ ราคาขายปลีกและสรรพสามิต
          เดิม 3 หัวข้อ (สูตรกับบรรจุภัณฑ์อยู่ด้วยกัน · ราคาขายปลีกแยกท้ายสุดโดยไม่มีเรื่องสรรพสามิต) ── */}
      {/* Section 2: ข้างในมีอะไร — สูตร / กลิ่น (หัวน้ำหอม) / รายการสูตรในชุด */}
      <div className="mb-6">
        <div className="border-b border-[var(--border)] pb-3 mb-5">
          <h3 className="font-semibold text-[var(--text)]">
            {fragranceOil ? "2. ข้างในมีอะไร (Scent)" : "2. ข้างในมีอะไร (Formula)"}
          </h3>
        </div>
        <div className="form-grid cols-2">
          {/* ส่ง RD ลง BOM แล้ว (mig 0419) — บอกตรงหัวบล็อกว่าทำไมช่องสูตร/ปริมาตรกดไม่ได้ และต้องทำอะไรก่อน */}
          {bomLock ? (
            <div className="col-span-2">
              <StatusNotice tone="info">{bomLock}</StatusNotice>
            </div>
          ) : null}
          {/* ⭐ เลือกจากทะเบียนสูตร ไม่ใช่พิมพ์เอง (PR-5) — เดิมเป็นสามช่องข้อความ
              (ชื่อ/รหัส/วันที่) ซึ่งเป็นสาเหตุที่บน prod มี **สินค้า 10 แถวที่เอา
              ชื่อกลิ่นไปกรอกช่องชื่อสูตร** เพราะตอนนั้นระบบยังไม่มีที่เก็บกลิ่น
              · ชื่อ/รหัส/วันที่ตอนนี้ derive จากทะเบียน server เติมให้เอง */}
          {/* ชุดของขวัญ (01-037 · มติ 2026-10-05 · mig 0403) ผูกได้หลายสูตร แถวละ หมวด → สูตร แทนช่องสูตรเดี่ยว */}
          {giftSet ? (
            /* fieldset ปิดปุ่มเพิ่ม/ลบแถวและตัวเลือกทั้งชุดทีเดียวตอนล็อก BOM · `contents` = ไม่เพิ่มกล่องในกริด */
            <fieldset disabled={!!bomLock} className="contents">
              <GiftSetFormulaRows
                rows={Array.isArray(form.formulaComponents) ? form.formulaComponents : []}
                onRows={(formulaComponents) => onForm({ formulaComponents })}
                formulas={formulas}
                productTypes={productTypes}
              />
            </fieldset>
          ) : fragranceOil ? (
          <div className="form-group col-span-2">
            <label>กลิ่น</label>
            <SearchableSelect
              value={form.scentId ?? ""}
              onChange={(v) => onForm({ scentId: v })}
              disabled={!!bomLock}
              placeholder="— เลือกกลิ่นจากทะเบียน —"
              options={scentOptions}
            />
            <span className="text-xs text-[var(--text-3)] mt-1">
              {!scents.length
                ? "ยังไม่มีกลิ่นในทะเบียน — เพิ่มที่ ฐานข้อมูล → ทะเบียนกลิ่น ก่อน"
                : pickedScent
                  ? `วันที่ผลิตกลิ่น ${pickedScent.producedAt ? fmtDate(pickedScent.producedAt) : "— ยังไม่ระบุ —"} · ดึงจากทะเบียนอัตโนมัติ`
                  : "หมวดหัวน้ำหอมผูกกลิ่นจากทะเบียน ไม่มีสูตร (RD ส่งงานเป็นหัวน้ำหอม = กลิ่นอย่างเดียว)"}
            </span>
          </div>
          ) : (
          <div className="form-group col-span-2">
            <label>สูตร</label>
            <SearchableSelect
              value={form.formulaId ?? ""}
              onChange={(v) => onForm({ formulaId: v })}
              disabled={!!bomLock}
              placeholder="— เลือกสูตรจากทะเบียน —"
              options={formulaOptions}
            />
            <span className="text-xs text-[var(--text-3)] mt-1">
              {!formulas.length
                ? "ยังไม่มีสูตรในทะเบียน — เพิ่มที่ ฐานข้อมูล → ทะเบียนสูตร ก่อน"
                : pickedFormula
                  ? `กลิ่น: ${scentRef({ code: pickedFormula.scentCode, name: pickedFormula.scentName, producedAt: pickedFormula.scentProducedAt }, "— สูตรยังไม่ผูกกลิ่น —")} · วันที่สูตร ${pickedFormula.formulaDate ? fmtDate(pickedFormula.formulaDate) : "— ยังไม่ระบุ —"} · ดึงจากทะเบียนอัตโนมัติ`
                  : "กลิ่นของสินค้าจะตามสูตรที่เลือก"}
            </span>
          </div>
          )}
          {/* สินค้าเก่าที่ยังไม่ผูกทะเบียน (prod เหลือ 1 แถว) — โชว์ค่าเดิมไว้ให้เห็น
              ว่ามีอะไรค้างอยู่ ไม่ใช่ทำหายไปเฉย ๆ แต่แก้ไม่ได้แล้ว ต้องผูกทะเบียนแทน */}
          {!form.formulaId && (form.formulaName || form.formulaCode) && (
            <div className="form-group col-span-2">
              <label>ข้อมูลสูตรเดิม (ยังไม่ผูกทะเบียน)</label>
              <div className="text-sm text-[var(--text-2)]">
                {registryLabel({ code: form.formulaCode, name: form.formulaName, date: form.formulaDate })}
              </div>
              <span className="text-xs text-[var(--text-3)] mt-1">
                เลือกสูตรจากทะเบียนด้านบนเพื่อแทนที่ข้อความเดิม
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Section 3: บรรจุและหน่วยขาย — ราคาผลิตคงอยู่ที่นี่ (มติ 2026-08-05 · ยืนยันซ้ำ 11/11 F2): เป็นต้นทุนของสิ่งที่บรรจุจริง
          คนละเรื่องกับราคาขายปลีก (ราคาฝั่งลูกค้า) ในหัวข้อ ④ */}
      <div className="mb-6">
        <div className="border-b border-[var(--border)] pb-3 mb-5">
          <h3 className="font-semibold text-[var(--text)]">3. บรรจุและหน่วยขาย (Packaging)</h3>
        </div>
        <div className="form-grid cols-2">
          {/* ⚠️ "หน่วยขาย" กับ "หน่วยปริมาตร" สลับกันได้ง่ายเพราะชื่อคล้ายกัน — ตัวแรกคือ
              หน่วยที่นับขายบนเอกสาร (ไปเป็น quotation_lines.unit) ตัวหลังคือขนาดของหนึ่ง
              หน่วยขาย · ลำดับช่องในบล็อกนี้ผู้ใช้เป็นคนกำหนด (มติ 2026-08-05):
              ปริมาตร | จำนวนต่อลัง · ราคาผลิต | หน่วยขาย
              ประโยคสรุปปิดท้ายประกอบจากค่าที่กรอกจริง กรอกสลับช่องเมื่อไหร่จะอ่านแล้ว
              ผิดทันที ('1 ml = 50 ขวด') */}
          {showPackaging && (
          <div className="form-group">
            <label>ปริมาตร/น้ำหนักบรรจุ <span className="text-[var(--red)]">*</span></label>
            <input type="number" name="volume" value={form.volume} onChange={set("volume")} disabled={!!bomLock} required min="0.01" step="0.01" className="premium-input w-full font-mono" />
            {/* ⚠️ ทั้งสองช่องเป็น **ดรอปดาวน์** ตามกติกาคอนโทรล v2 (docs/form-design-rules.md):
                ChoiceChips ใช้กับชุด ≤6 เท่านั้น · รอบเพิ่มหน่วย 2026-08-20 รอบสอง ทำให้
                หน่วยบรรจุเป็น 8 ตัว และหน่วยขายเป็น 7 ตัว = เกินเกณฑ์ทั้งคู่
                (เคยเป็นชิปอยู่ช่วงที่ลิสต์สั้นกว่านี้ — ถ้าวันหลังตัดลงเหลือ ≤6 ค่อยกลับไปกางใหม่) */}
            <div className="mt-1.5">
              <Select
                name="volumeUnit"
                value={form.volumeUnit || DEFAULT_VOLUME_UNIT}
                onChange={set("volumeUnit")}
                disabled={!!bomLock}
                aria-label="หน่วยปริมาตร/น้ำหนักบรรจุ"
                fullWidth
              >
                {unitOptions(VOLUME_UNITS, form.volumeUnit).map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </Select>
            </div>
            <span className="text-xs text-[var(--text-3)] mt-1"><strong>ขนาดของ 1 {saleUnitLabel}</strong> — ไม่ใช่หน่วยที่ใช้นับขาย</span>
          </div>
          )}
          {showPackaging && (
          <div className="form-group">
            <label>จำนวนต่อลัง</label>
            <input type="number" name="piecesPerCase" value={form.piecesPerCase ?? ""} onChange={set("piecesPerCase")} min="1" step="1" placeholder="เช่น 12" className="premium-input w-full font-mono" />
            <span className="text-xs text-[var(--text-3)] mt-1">1 ลังมีกี่{saleUnitLabel} (เว้นว่างได้ถ้าไม่ได้ขายยกลัง)</span>
          </div>
          )}
          <div className="form-group">
            <label>ราคาผลิต (บาท)</label>
            {factoryPrice === "readonly" ? (
              <>
                <input
                  type="text"
                  value={money(currentCostPrice)}
                  readOnly
                  className="premium-input w-full font-mono tabular-nums"
                  style={{ color: "var(--text-3)", background: "var(--panel-2)", cursor: "not-allowed" }}
                />
              </>
            ) : (
              <MoneyInput name="costPrice" value={form.costPrice} onChange={(v) => onForm({ costPrice: v ?? "" })} className="w-full" />
            )}
          </div>
          <div className="form-group">
            <label>หน่วยขาย <span className="text-[var(--red)]">*</span></label>
            <Select
              name="saleUnit"
              value={form.saleUnit || DEFAULT_SALE_UNIT}
              onChange={set("saleUnit")}
              aria-label="หน่วยขาย"
              fullWidth
            >
              {unitOptions(SALE_UNITS, form.saleUnit).map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </Select>
            <span className="text-xs text-[var(--text-3)] mt-1">หน่วยที่ <strong>นับขาย</strong> บนใบเสนอราคา/ใบสั่งขาย — ลูกค้าสั่ง 10 หมายถึง 10 หน่วยนี้</span>
          </div>
          {packaging && (
            <div className="form-group col-span-2">
              {/* ⚠️ ท่อนคำใบ้ต้องขึ้นต้นด้วย "ถ้า" และอยู่คนละบรรทัดกับประโยคสรุป
                  เดิมเขียนว่า "— อ่านแล้วไม่ตรงความจริง แปลว่ากรอกสลับช่อง" ต่อท้ายบรรทัดเดียวกัน
                  ซึ่งเป็น **ประโยคบอกเล่า** และขึ้นทุกครั้งไม่ว่ากรอกถูกหรือผิด ⇒ คนอ่านเข้าใจว่า
                  ระบบกำลังบอกว่าตัวเองกรอกสลับช่องแล้ว ทั้งที่มันแค่แขวนคำใบ้ไว้เฉย ๆ
                  (ผู้ใช้ส่งภาพมาถามว่าป้ายนี้จะสื่ออะไร 2026-08-20) */}
              <div className="text-xs rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 py-2 text-[var(--text-2)]">
                <div>สรุปบรรจุภัณฑ์: <strong className="text-[var(--text)]">{packaging}</strong></div>
                <div className="text-[var(--text-3)] mt-1">ถ้าประโยคนี้อ่านแล้วไม่ตรงกับของจริง แปลว่ากรอกสลับช่อง</div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Section 4: ราคาขายปลีกและสรรพสามิต (มติเจ้าของ 11/11/2026 F1/F4/F5) — ที่เดียวของฟอร์มที่พูดเรื่องสรรพสามิต
          · ชุดของขวัญ: ปุ่มรวมชุด/รายชิ้น + ช่องราคาอยู่ใต้ปุ่ม · ภาษีต่อหน่วยคิดให้ทันที · ไม่ใช้ราคาขายปลีก = บรรทัดเดียว (หัวข้อไม่หาย)
          · ช่องราคาขายปลีกยังโผล่ตามกติกาเดิม `showRetail` (กลุ่ม 01 / หมวดสรรพสามิต / มีค่าค้าง / ธงเสียภาษี — L16c) */}
      <div className="mb-6">
        <div className="border-b border-[var(--border)] pb-3 mb-5">
          <h3 className="font-semibold text-[var(--text)]">4. ราคาขายปลีกและสรรพสามิต (Retail & Excise)</h3>
        </div>
        <ProductRetailExcise
          form={form}
          onForm={onForm}
          productTypes={productTypes}
          formulas={formulas}
          categoryCode={categoryCode}
          giftSet={giftSet}
          taxableOverride={taxableOverride}
          showRetail={showRetail}
          inRetailCategory={inRetailCategory}
          saleUnitLabel={saleUnitLabel}
        />
      </div>
    </>
  );
}
