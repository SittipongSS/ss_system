// ── แถวมูลค่าคาดการณ์ของดีลที่สร้างจาก FC สหมิตร (มติเจ้าของ 03/12/2026 "แก้ปุ่มก่อน") ──────────
//
// 🐞 เดิมปุ่มสร้างดีลเขียน `sales_deals` ตรง ๆ โดยไม่มีหมวด ไม่มีแถวมูลค่า (docs/sahamit-rework-scope.md §3 ข้อ 1)
//    ⇒ รายงาน FC รายหมวดกองยอดไว้ที่ "ไม่ระบุหมวด" และเปิดฟอร์มแก้ดีลแล้วบันทึกไม่ได้ (missingDealFieldKeys บังคับ valueItems)
// ดีลสหมิตร 1 ใบ = 1 สินค้า × 1 เดือน ⇒ **แถวเดียว** · หมวดของแถว = หมวดของดีล (primaryCategoryCode)
// ⚠️ ราคาต่อหน่วย = ราคาผลิต (`product.price` = costPrice · lib/sahamit/server.js) — ตัวเดียวกับมูลค่าดีลเดิม
//    ห้ามสลับเป็นราคาขาย: ใบเสนอราคาที่ settle-deal ออกให้ผูกกับราคานี้ (docs/sahamit-rework-scope.md §4)
// ⚠️ ไฟล์นี้เป็นสูตรล้วน (จอ import ได้) — ตรวจหมวดกับฐานทำที่ route ผ่าน prepareDealValueItems
import { DEFAULT_SALE_UNIT, VOLUME_UNITS, hasPackagingFields } from '@/lib/master/units';

const volumeUnitOf = (raw) => {
  const text = String(raw ?? '').trim().toLowerCase();
  return text ? (VOLUME_UNITS.find((unit) => unit.toLowerCase() === text) || null) : null;
};

/** ข้อมูลทะเบียนที่ขาดจนสร้างดีลให้ครบไม่ได้ — คืนลิสต์คำ (ว่าง = ครบ) */
export function sahamitFcProductGaps(product) {
  if (!product) return ['ไม่พบในทะเบียนสินค้าของลูกค้า'];
  const gaps = [];
  if (!String(product.categoryCode || '').trim()) gaps.push('ไม่มีหมวดสินค้า');
  if (product.price == null || !Number.isFinite(Number(product.price))) gaps.push('ไม่มีราคาผลิต');
  return gaps;
}

/** แถวมูลค่าแถวเดียวของดีล — ส่งต่อให้ prepareDealValueItems ตรวจ/คิดยอดตามทางปกติ */
export function sahamitFcValueItem(product, qty) {
  const categoryCode = String(product?.categoryCode || '').trim();
  const volume = Number(product?.volume);
  const volumeUnit = volumeUnitOf(product?.volumeUnit);
  // ขนาดต่อหน่วยขายมีเฉพาะหมวดที่มีของให้วัด (01/02) และต้องมีทั้งเลขและหน่วยที่อยู่ในลิสต์กลาง
  // ไม่ครบ = ไม่ใส่ (ช่องนี้ไม่บังคับ ไม่เข้าสูตรเงิน) — ไม่ให้ทะเบียนที่กรอกหน่วยแปลก ๆ ทำให้ทั้งชุดล้ม
  const withVolume = hasPackagingFields(categoryCode) && Number.isFinite(volume) && volume > 0 && Boolean(volumeUnit);
  return {
    categoryCode,
    qty: Number(qty),
    unit: DEFAULT_SALE_UNIT,
    unitPrice: Number(product?.price),
    volume: withVolume ? volume : null,
    volumeUnit: withVolume ? volumeUnit : null,
    note: null,
  };
}
