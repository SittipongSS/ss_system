// ── รหัสข้อมูลหลัก: ลูกค้า (AR) และสินค้า (FG) ─────────────────────────────
//
// ⭐ มติผู้ใช้ 2026-08-12 — โมดัลเพิ่มลูกค้า/เพิ่มสินค้ามีสวิตช์ "ระบบใหม่" กดเปิด/ปิด
// ได้ทุกครั้ง เพราะยังต้องบันทึกของเก่าย้อนหลังตลอดไป · **ตั้งต้นปิด** (มติ 2026-08-13):
//
//   เปิด (auto)   AR-AAAA            4 หลัก เริ่ม 1001
//                 FG-AAAA-BB-CCC-DDDDD   AAAA = รหัสลูกค้า · BB-CCC = หมวดสินค้า
//                                        DDDDD = เลขรันเริ่ม 10001 (นับรวมทั้งระบบ)
//                 FG-AAAA-BB-CCC         หมวดหลัก 03/04 ไม่มีเลขรัน
//   ปิด (manual)  กรอกเองได้ **ทั้งรูปแบบเดิมและรูปแบบระบบใหม่** (มติเจ้าของ 17/12/2026)
//                 AR-AAA (3 หลัก) หรือ AR-AAAA (4 หลัก เริ่ม 1001)
//                 FG-AAA-BB-CCC-DDDD / FG-AAA-BB-CCC  หรือ  FG-AAAA-BB-CCC-DDDDD / FG-AAAA-BB-CCC
//
// ⭐ เดิม (มติ 2026-08-12) สองโหมดแยกขาดกัน กรอกเองพิมพ์ได้เฉพาะรูปแบบเดิม · 17/12/2026
// เจ้าของเปิดให้กรอกเองรับรูปแบบใหม่ด้วย เพื่อพิมพ์รหัสที่ ERP ออกให้ลงสุขได้ตรง ๆ
// (ERP ออก AR/FG รูปแบบเดียวกับสุข) · ผลที่ต้องปิดพร้อมกันอยู่ที่ arCodeError/fgCodeError
//
// ไฟล์นี้เป็น **ที่เดียว** ที่รู้รูปแบบรหัส — ฟอร์ม (ตัวประกอบรหัสให้เห็น) กับ API
// (ด่านตรวจก่อน insert) เรียกตัวตรวจตัวเดียวกัน ตามกฎ "เงื่อนไขที่ปุ่มรู้แต่ฟอร์มไม่รู้
// ห้ามมี" ในเอกสารวิธีคิดออกแบบฟอร์ม
//
// ไม่มี import ฝั่ง server — client component เรียกได้ตรง ๆ (ฟังก์ชันที่ต้องแตะ DB
// รับ `supabase` เข้ามาแทน แพตเทิร์นเดียวกับ lib/entityCode.js)
import { categoryOf } from '@/lib/master/categoryOf';

export const CODE_MODE_AUTO = 'auto';
export const CODE_MODE_MANUAL = 'manual';

// ⭐ **สวิตช์ในฟอร์มเริ่มที่ "ปิด" = กรอกรหัสเอง** (มติผู้ใช้ 2026-08-13 · กลับมติเดิม
// 2026-08-12 ที่ตั้งต้นเปิด) — งานจริงยังเป็นการบันทึกของที่มีรหัสอยู่แล้วเป็นส่วนใหญ่
// ตั้งต้นเปิดแปลว่าคนกรอกต้องกดปิดก่อนทุกใบ และถ้าลืมกดจะได้รหัสใหม่จากเคาน์เตอร์
// ทับความตั้งใจ ซึ่งเอาคืนไม่ได้ (เลขถูกจองแล้ว) · พลาดอีกทางแค่กดสวิตช์เพิ่มหนึ่งครั้ง
export const DEFAULT_CODE_MODE = CODE_MODE_MANUAL;

// ⚠️ **คนละตัวกับ DEFAULT_CODE_MODE โดยตั้งใจ** — ตัวบนคือ "ฟอร์มเปิดมาเห็นอะไร"
// ตัวนี้คือ "คำขอที่ไม่ส่ง codeMode มาเลย แปลว่าอะไร" ซึ่งยังเป็น auto เหมือนเดิม
// เพราะเป็นสัญญาของ API ที่ผู้เรียกอื่นยึดอยู่ · จับสองอย่างนี้มัดรวมกันเมื่อไร
// การเปลี่ยนหน้าตาฟอร์มจะไปเปลี่ยนความหมายของ API พร้อมกันโดยไม่มีใครตั้งใจ
export const codeModeOf = (value) => (value === CODE_MODE_MANUAL ? CODE_MODE_MANUAL : CODE_MODE_AUTO);

// scope ของเคาน์เตอร์ (entity_number_counters, mig 0230) — AR/FG รันยาวตัวเดียว
// ตลอดกาล ไม่แยกรายเดือนเหมือนดีล/โครงการ จึงใช้คีย์เดือนคงที่
export const COUNTER_MONTH = '-';
export const AR_SCOPE = 'AR';
export const FG_SCOPE = 'FG';

// กองเลขที่ "ร่างซึ่งไม่เคยอนุมัติ" คืนมาตอนถูกลบ (mig 0248) — ตัวออกรหัสหยิบจากกองนี้
// ก่อนรันเลขใหม่เสมอ · เลขของแถวที่เคยอนุมัติแล้วไม่เคยเข้ากองนี้ (ดู isReusableCode)
export const RECLAIMED_TABLE = 'entity_number_reclaimed';

// ── ลบแล้วเลขได้คืนไหม ────────────────────────────────────────────────────
// ⭐ มติผู้ใช้ 2026-08-13: ร่างที่ลบทิ้ง เลขกลับมาใช้ได้ · ของที่อนุมัติแล้ว เลขตายถาวร
//
// ⚠️ **ตัดสินจาก `firstApprovedAt` ไม่ใช่ `approvalStatus`** — ของที่อนุมัติแล้วถูกแก้ไข
// จะถูกดีดกลับเป็น 'pending' และ `approvedAt` ถูกล้างทิ้ง (resetApprovalOnEdit) ⇒ ดูสถานะ
// ปัจจุบันเมื่อไร เลขของลูกค้าที่รหัสอยู่บนเอกสารจริงแล้วจะถูกปล่อยคืนให้รายอื่น
//
// ของจริงบังคับที่ trigger ฝั่ง DB (คืนเลขในทรานแซกชันเดียวกับ DELETE ไม่ว่าลบทางไหน)
// ตัวนี้มีไว้ให้ฝั่งแอปพูดเรื่องเดียวกันได้ — ข้อความยืนยันก่อนลบ/เทส ไม่ใช่ด่านตัดสิน
// ไม่มีแถวให้ดู = ตอบ "ไม่คืน" เสมอ (ยังโหลดไม่เสร็จ/อ่านไม่ได้ ต้องไม่กลายเป็นคำสัญญา
// ว่าเลขจะกลับมา — ฝั่งที่ผิดพลาดแล้วเสียหายคือฝั่งที่บอกว่าคืนได้ทั้งที่ไม่คืน)
//
// ⚠️ **เช็คว่ามีคีย์ ไม่ใช่แค่ค่าว่าง** — ช่วงที่โค้ดขึ้นแล้วแต่ mig 0248 ยังไม่ได้รันมือบน
// Supabase คอลัมน์นี้ยังไม่มี ⇒ แถวที่ส่งกลับมาไม่มีคีย์นี้เลย ซึ่งต่างจาก `null`
// (มีคอลัมน์ = ยังไม่เคยอนุมัติจริง) · ถ้าดูแค่ค่าว่าง ทุกแถวจะกลายเป็น "ร่าง" ทั้งระบบ
// แล้วหน้าจอจะสัญญาว่าเลขคืนทั้งที่ trigger ที่จะคืนเลขยังไม่มีอยู่
export function isReusableCode(record) {
  if (!record || !('firstApprovedAt' in record)) return false;
  return !record.firstApprovedAt;
}

// ── ย้ายรหัสออกจากใบ แล้วเลขเดิมได้คืนไหม (มติผู้ใช้ 2026-08-25) ───────────
// แอดมินแก้เลข AR ของใบที่ **เผลอสร้างด้วยสวิตช์ระบบใหม่** เป็นเรื่องที่เกิดซ้ำ ๆ
// (ของจริงคือลูกค้าเก่าที่ต้องได้เลข 3 หลัก) · ถ้าไม่คืนเลข ทุกครั้งที่พลาด = เลข 4 หลัก
// ตายไปหนึ่งตัว ชุดเลขจะมีรูถาวรโดยไม่มีใครได้อะไรจากมันเลย
//
// ⚠️ **เงื่อนไขเดียวกับตอนลบร่างทิ้งเป๊ะ ๆ (trigger `customer_code_reclaim` ของ mig 0248)** —
// คืนเฉพาะใบที่ (ก) รหัสเดิมเป็นรูปที่ระบบออกให้ · (ข) **ไม่เคยผ่านอนุมัติ** (`firstApprovedAt`
// ว่าง) · ของที่เคยอนุมัติแล้วรหัสไปอยู่บนใบเสนอราคา/ใบสั่งขาย/ทะเบียนสรรพสามิต ⇒ ออกซ้ำ
// เมื่อไร เอกสารสองใบคนละเรื่องจะอ้างรหัสเดียวกัน · **ห้ามตัดสินจาก `approvalStatus`**
// เพราะการแก้ไขดีดใบที่เคยอนุมัติกลับเป็น pending (เหตุผลเต็มอยู่ที่ isReusableCode)
//
// คืนเลขเป็นแค่ "หย่อนกลับเข้ากอง" ไม่ได้ถอยเคาน์เตอร์ — ตัวออกรหัสหยิบจากกองก่อนเสมอ
// และเช็คซ้ำก่อนใช้ว่าเลขนั้นว่างจริง จึงไม่มีทางออกทับใบที่ถือเลขนั้นอยู่
export function reclaimableArNumber(record, { previousCode = record?.arCode } = {}) {
  if (!isAutoArCode(previousCode)) return null;   // รหัสกรอกเองไม่เคยกินเลขรัน ไม่มีอะไรให้คืน
  if (!isReusableCode(record)) return null;       // เคยอนุมัติ = เลขตายถาวร
  const no = Number(String(previousCode).trim().slice(AR_PREFIX.length));
  return Number.isInteger(no) && no > 0 ? no : null;
}

// เลขแรกที่จะได้ (mig 0230 ตั้ง lastNo ไว้ที่ค่านี้ลบหนึ่ง)
export const AR_FIRST_NUMBER = 1001;
export const FG_FIRST_NUMBER = 10001;

// ท่อนหน้าเลขรัน + ความกว้างของเลข — ฟังก์ชัน SQL ที่ออกรหัส (mig 0237) รับสองค่านี้ไป
// แล้วเติมเฉพาะตัวเลขที่จองได้ ⇒ ไฟล์นี้ยังเป็นที่เดียวที่รู้รูปแบบรหัส
export const AR_PREFIX = 'AR-';
export const AR_WIDTH = 4;
export const FG_WIDTH = 5;

// รูปแบบรหัส — auto/manual ต่างกันที่ **จำนวนหลัก** เท่านั้น จึงแยกกันได้จากตัวรหัสเอง
// โดยไม่ต้องเก็บธงว่าใบไหนออกด้วยโหมดไหน (ธงที่เก็บซ้ำกับสิ่งที่อ่านได้จากค่าจริง คือ
// ธงที่วันหนึ่งจะไม่ตรงกับค่าจริง)
export const AR_AUTO_RE = /^AR-\d{4}$/;
export const AR_MANUAL_RE = /^AR-\d{3}$/;
export const FG_AUTO_RE = /^FG-\d{4}-\d{2}-\d{3}-\d{5}$/;
export const FG_MANUAL_RE = /^FG-\d{3}-\d{2}-\d{3}-\d{4}$/;

// ── รหัสที่ไม่มีเลขรัน (มติผู้ใช้ 2026-08-13) ──────────────────────────────
// **หมวดหลัก 03 (ค่าออกแบบ) และ 04 (รายได้อื่นๆ) ออกรหัสโดยไม่มีท่อน DDDDD**
// สองหมวดนี้ไม่ใช่ตัวสินค้าแต่เป็น "ค่าบริการ/รายได้" ที่ลูกค้าหนึ่งรายมีได้รายการเดียว
// ต่อหมวดรอง (เช่น ค่าจดแจ้งเลขเครื่องสำอางค์ของลูกค้า 0109) — เลขรันจึงไม่มีอะไรให้แยก
//
// 🔴 **ผลที่ตามมาซึ่งตั้งใจ**: รหัสถูกกำหนดครบตั้งแต่เลือกลูกค้า+หมวด ⇒ สร้างซ้ำ
// คู่เดิมไม่ได้ (unique index 0035 ตีกลับ) · ถ้าวันหนึ่งต้องการหลายรายการต่อคู่
// ต้องกลับมาเอาหมวดนั้นออกจากลิสต์นี้ ไม่ใช่ไปปิด unique
export const FG_NO_RUN_MAIN_CATEGORIES = Object.freeze(['03', '04']);
export const FG_AUTO_NO_RUN_RE = /^FG-\d{4}-\d{2}-\d{3}$/;
// รูปแบบเดิมที่มีอยู่จริงในทะเบียน 7 แถวก่อนวันนี้ — กรอกเองได้แล้วอย่างเป็นทางการ
// (มติผู้ใช้ 2026-08-13) ต่างจากรูปแบบ auto ไร้เลขรันที่ท่อนลูกค้ากว้าง 4 หลัก
export const FG_MANUAL_NO_RUN_RE = /^FG-\d{3}-\d{2}-\d{3}$/;

/** หมวดนี้ออกรหัสพร้อมเลขรันไหม — รับ 'BB-CCC' หรือ 'BB' */
export function fgCodeHasRunNo(categoryCode) {
  const main = digitsOf(categoryCode).slice(0, 2);
  return !FG_NO_RUN_MAIN_CATEGORIES.includes(main);
}

export const AR_AUTO_HINT = 'AR-AAAA (4 หลัก)';
export const AR_MANUAL_HINT = 'AR-AAA (3 หลัก)';
export const FG_AUTO_HINT = 'FG-AAAA-BB-CCC-DDDDD';
export const FG_AUTO_NO_RUN_HINT = 'FG-AAAA-BB-CCC';
export const FG_MANUAL_HINT = 'FG-AAA-BB-CCC-DDDD หรือ FG-AAA-BB-CCC';
// โหมดกรอกเองรับทั้งสองรูปแบบ (มติเจ้าของ 17/12/2026) — คำใต้ช่อง/ข้อความด่านใช้ชุดนี้
export const AR_TYPED_HINT = `${AR_MANUAL_HINT} หรือ ${AR_AUTO_HINT} เริ่มที่ AR-1001`;
export const FG_TYPED_HINT = `${FG_MANUAL_HINT} หรือรูปแบบระบบใหม่ ${FG_AUTO_HINT} / ${FG_AUTO_NO_RUN_HINT}`;

const digitsOf = (value) => String(value ?? '').trim();

// รหัสนี้ออกโดยระบบหรือเปล่า — ใช้ตัดสินว่า "โมดัลแก้ไข" จะล็อกช่องรหัสไหม
// (เลขที่ระบบจองไปแล้ว แก้ทิ้งไม่ได้ ไม่งั้นเลขนั้นหายจากระบบโดยไม่มีใครรู้)
export const isAutoArCode = (code) => AR_AUTO_RE.test(digitsOf(code));
// ท่อนลูกค้า 4 หลัก = ระบบออกให้ ไม่ว่าจะมีเลขรันท้ายหรือไม่ (หมวด 03/04 ไม่มี)
// รหัสกรอกเองท่อนลูกค้า 3 หลักเสมอ จึงยังแยกจากกันได้ด้วยจำนวนหลักเหมือนเดิม
export const isAutoFgCode = (code) =>
  FG_AUTO_RE.test(digitsOf(code)) || FG_AUTO_NO_RUN_RE.test(digitsOf(code));

export const formatArCode = (number) => `${AR_PREFIX}${String(number).padStart(AR_WIDTH, '0')}`;

// ── AAAA ของรหัส FG = รหัสลูกค้าเติมศูนย์ให้ครบ 4 หลัก ────────────────────
// ⚠️ มติผู้ใช้ 2026-08-12: **ลูกค้าเก่ารหัส 3 หลักไม่ถูกเปลี่ยนรหัส** — AR-109 ยังเป็น
// AR-109 ทุกที่ (เอกสาร/ระบบสหมิตรอ้างค่านี้ตรง ๆ) และเติมศูนย์เฉพาะตอนประกอบรหัส FG
// ให้ได้ 0109 · ที่ต้องเป็นแบบนี้เพราะช่อง AAAA ของรูปแบบใหม่กว้าง 4 หลักตายตัว
// ⇒ ความยาวรหัส FG เท่ากันทุกใบ ไม่ว่าลูกค้าจะเป็นรายเก่าหรือใหม่
export function customerCodeSegment(arCode) {
  const m = digitsOf(arCode).match(/^AR-(\d{3,4})$/);
  if (!m) return null;
  return m[1].padStart(4, '0');
}

/* รหัส FG ที่ระบบออกให้ เมื่อเจ้าของเปลี่ยนเป็นลูกค้า `arCode` — เขียนใหม่เฉพาะท่อน AAAA
   หมวด (BB-CCC) และเลขรัน (DDDDD) คงเดิมทุกตัว ⇒ ไม่แตะเคาน์เตอร์ และกองเลขคืน (mig 0248)
   ที่อ่านท่อนที่ 5 ยังเห็นเลขเดิม
   🐞 ที่มา (12/11/2026): ย้าย FG 5 ตัวจาก AR-000 ไป AR-1044 แล้วรหัสค้าง `FG-0000-…`
   เพราะรหัสที่ระบบออกให้ถูกล็อกไว้ ไม่มีใครเขียนท่อนลูกค้าใหม่ · และแอดมินแก้ AR-1001 →
   AR-867 (25/08) แล้ว FG ทั้งหมดของรายนั้นค้าง `FG-1001-…`
   คืน null เมื่อรหัสเดิมไม่ใช่รหัสที่ระบบออกให้ (รหัสกรอกมือท่อนลูกค้า 3 หลักแปลงเป็น
   รูป 4 หลักไม่ได้ — ท่อนเลขรันของมันกว้าง 4 ไม่ใช่ 5) หรือ `arCode` ใช้ออกรหัสไม่ได้ */
export function fgCodeForCustomer(fgCode, arCode) {
  const code = digitsOf(fgCode);
  if (!isAutoFgCode(code)) return null;
  const segment = customerCodeSegment(arCode);
  if (!segment) return null;
  return `FG-${segment}-${code.slice('FG-0000-'.length)}`;
}

// ท่อนหน้าเลขรันของรหัส FG (`FG-AAAA-BB-CCC-`) — คืน null ถ้ายังตอบไม่ครบ
// ตัวออกรหัสฝั่ง SQL รับค่านี้ไปเติมเลขท้าย จึงต้องเป็นตัวเดียวกับที่ composeFgCode ใช้
export function fgCodePrefix({ arCode, categoryCode } = {}) {
  const customer = customerCodeSegment(arCode);
  const category = digitsOf(categoryCode).match(/^(\d{2})-(\d{3})$/);
  if (!customer || !category) return null;
  return `FG-${customer}-${category[1]}-${category[2]}-`;
}

// ประกอบรหัส FG จากสามคำตอบ — คืน null ถ้ายังตอบไม่ครบ (ฟอร์มใช้ค่านี้โชว์ช่องว่าง
// ทีละท่อนตามที่กรอก ไม่ใช่รอครบแล้วค่อยโผล่ทั้งก้อน)
export function composeFgCode({ arCode, categoryCode, runNo } = {}) {
  const prefix = fgCodePrefix({ arCode, categoryCode });
  if (!prefix) return null;
  // หมวด 03/04 จบที่ CCC — ตัดขีดท้ายของ prefix ทิ้ง และ **ไม่สนใจ runNo ที่ส่งมา**
  // (ผู้เรียกอาจโหลดเลขพรีวิวไว้อยู่แล้วตอนสลับหมวด ถ้าเผลอใช้จะได้รหัสผิดรูป)
  if (!fgCodeHasRunNo(categoryCode)) return prefix.slice(0, -1);
  const run = Number(runNo);
  if (!Number.isFinite(run) || run <= 0) return null;
  return `${prefix}${String(run).padStart(FG_WIDTH, '0')}`;
}

// ท่อนของรหัส FG สำหรับ "แถบรหัส" ในฟอร์ม (CodeStrip) — ท่อนที่ยังตอบไม่ครบเป็น
// ช่องว่าง ไม่ใช่หายไป คนกรอกจะได้เห็นว่าเหลืออีกกี่ท่อน
export function fgCodeParts({ arCode, categoryCode, runNo } = {}) {
  const customer = customerCodeSegment(arCode);
  const category = digitsOf(categoryCode).match(/^(\d{2})-(\d{3})$/);
  const run = Number(runNo);
  const parts = [
    { key: 'prefix', label: 'คงที่', value: 'FG', tone: 'fixed' },
    { key: 'customer', label: 'ลูกค้า', value: customer, tone: 'from', placeholder: 'AAAA' },
    { key: 'main', label: 'หมวดหลัก', value: category?.[1] ?? null, tone: 'from', placeholder: 'BB' },
    { key: 'sub', label: 'หมวดรอง', value: category?.[2] ?? null, tone: 'from', placeholder: 'CCC' },
  ];
  // หมวด 03/04 ไม่มีท่อนเลขรัน — ต้อง **หายไปจากแถบ** ไม่ใช่โชว์เป็นช่องว่าง DDDDD
  // ไม่งั้นคนกรอกจะรอให้ท่อนสุดท้ายเติมเองแล้วคิดว่าฟอร์มค้าง
  // (ยังไม่เลือกหมวด = ยังไม่รู้ว่าหมวดไหน จึงโชว์ท่อนเลขไว้ตามค่าตั้งต้น)
  if (category && !fgCodeHasRunNo(categoryCode)) return parts;
  parts.push({
    key: 'run',
    label: 'เลขถัดไป',
    value: Number.isFinite(run) && run > 0 ? String(run).padStart(5, '0') : null,
    tone: 'new',
    placeholder: 'DDDDD',
  });
  return parts;
}

export function arCodeParts(number) {
  const run = Number(number);
  return [
    { key: 'prefix', label: 'คงที่', value: 'AR', tone: 'fixed' },
    {
      key: 'run',
      label: 'เลขถัดไป',
      value: Number.isFinite(run) && run > 0 ? String(run).padStart(4, '0') : null,
      tone: 'new',
      placeholder: 'AAAA',
    },
  ];
}

// ── ด่านตรวจ (ฟอร์มกับ API เรียกตัวเดียวกัน) ──────────────────────────────
// คืนข้อความไทยเมื่อผิด · null เมื่อผ่าน
//
// ⭐ **โหมด manual รับทั้งรูปแบบเดิมและรูปแบบระบบใหม่** (มติเจ้าของ 17/12/2026)
// ประวัติ: 2026-08-12 ห้ามพิมพ์รูปแบบใหม่เอง เพราะคนพิมพ์จะ "จับจอง" เลขที่เคาน์เตอร์ยัง
// รันไปไม่ถึง แล้ววันที่เคาน์เตอร์รันมาถึงเลขนั้น คนเปิดสวิตช์ระบบใหม่จะโดน unique ตีกลับ
// ⇒ 2026-08-24 เปิดให้แอดมินพิมพ์ AR รูปแบบใหม่ตอนแก้ พร้อม mig 0287 ให้เคาน์เตอร์ AR
// ข้ามเลขที่มีคนถือ · 17/12/2026 เปิดให้ทุกคนกรอกเองได้ทั้ง AR และ FG (พิมพ์รหัสจาก ERP)
// พร้อม mig 0443 ให้เคาน์เตอร์ FG ข้ามเลขรันที่มีคนถือแบบเดียวกัน ⇒ ปัญหาเดิมปิดที่ฐานแล้ว
// ⚠️ ถอยมติวันไหน ถอยแค่ด่านนี้พอ — ท่อนวนของ 0287/0443 ไม่ต้องถอย (ไม่มีผลเสีย)
//
// `allowIssued` เลิกใช้แล้ว (17/12/2026) — สิ่งที่มันเคยเปิดให้แอดมินคนเดียวตอนนี้เปิดให้
// โหมดกรอกเองทุกคน · ที่ยังเป็นของแอดมินคือ "แก้รหัสที่เป็นรูปแบบระบบใหม่อยู่แล้ว"
// (ล็อกด้วย isAutoArCode + canEditIssuedMasterCode ที่ PATCH) ไม่ใช่เรื่องรูปแบบ
export function arCodeError(code, { mode = CODE_MODE_MANUAL } = {}) {
  const value = digitsOf(code);
  if (!value) return 'กรุณากรอกรหัสลูกค้า (AR Code)';
  if (codeModeOf(mode) === CODE_MODE_AUTO) {
    return AR_AUTO_RE.test(value) ? null : `รหัสลูกค้าอัตโนมัติต้องเป็น ${AR_AUTO_HINT}`;
  }
  if (AR_MANUAL_RE.test(value)) return null;
  if (AR_AUTO_RE.test(value)) {
    // 🔴 **เลข 4 หลักที่ต่ำกว่า 1001 ห้ามเด็ดขาด** (2026-08-24)
    // เคาน์เตอร์เริ่มที่ 1001 ⇒ รูป `AR-0306` เป็นรูปที่ระบบไม่เคยออกให้ใครเลย
    // และทะเบียนจริงก็ไม่มีสักใบ (สแกน 181 ราย: 3 หลัก 171 · AR-1001–1010 อีก 10)
    //
    // ที่ห้ามเพราะ **ท่อนลูกค้าของรหัส FG เติมศูนย์ให้ครบ 4 หลัก** (customerCodeSegment)
    // ⇒ `AR-0306` กับ `AR-306` เป็นลูกค้าคนละรายที่ได้ท่อนเดียวกัน `0306`:
    //   · หมวดปกติ — รหัส FG ของสองรายชี้กลับไปหาลูกค้าคนละคนโดยไม่มีอะไรฟ้อง
    //     (คือความเสียหายเดียวกับที่ด่านลบลูกค้าใน mig 0248 เขียนไว้กัน)
    //   · หมวด 03/04 (ไม่มีเลขรัน) — รหัสซ้ำทั้งดุ้น โดน unique index 0035 ตีกลับว่า
    //     "รหัสสินค้านี้มีในระบบแล้ว" ซึ่งคนกดอ่านไม่ออกว่าเกิดจากอะไร
    //
    // ⚠️ **ไม่ทำเป็นแค่คำเตือน** — ความเสียหายเกิดตอนออกรหัส FG ใบถัดไป (คนละวัน คนละคน)
    // และรหัสที่ออกไปแล้วแก้กลับไม่ได้ · รหัสเก่าพิมพ์รูป 3 หลักตามทะเบียนได้ตามปกติอยู่แล้ว
    const no = Number(value.slice(AR_PREFIX.length));
    if (no < AR_FIRST_NUMBER) {
      // เติมศูนย์ให้ครบ 3 หลักเสมอ — ข้อเสนอที่พิมพ์ตามแล้วผ่านด่านจริง (AR-006 ไม่ใช่ AR-6)
      const legacy = `${AR_PREFIX}${String(no).padStart(AR_WIDTH - 1, '0')}`;
      return `${value} เป็นรหัส 4 หลักที่ระบบไม่เคยออกให้ (เลขของระบบเริ่มที่ ${formatArCode(AR_FIRST_NUMBER)}) — ถ้าต้องการรหัสเก่าเลข ${no} ให้พิมพ์ ${legacy}`;
    }
    return null;
  }
  return `รูปแบบรหัสลูกค้าไม่ถูกต้อง — ต้องเป็น ${AR_TYPED_HINT} เช่น AR-109 หรือ AR-1050`;
}

// `arCode` (ไม่บังคับ) = รหัส AR ของลูกค้าเจ้าของสินค้า — ส่งมาเมื่อไร รหัสรูปแบบระบบใหม่
// ที่พิมพ์เองต้องมีท่อน AAAA ตรงกับลูกค้ารายนั้น (ส่ง `null` = รู้ว่าไม่มีลูกค้า/รหัสลูกค้า)
// ⇒ กติกาเดียวกับ "ท่อนลูกค้าในรหัส FG เดินตามเจ้าของ" (มติเจ้าของ 12/11/2026 ·
// fgCustomerCode.js) · ปล่อยให้ไม่ตรงเมื่อไร รหัสบนใบเป็นของลูกค้าหนึ่งแต่ `customerId`
// ชี้อีกคน และวันที่ย้ายเจ้าของ ระบบจะเขียนท่อนนี้ทับให้เองอยู่ดี
// (รหัสรูปแบบเดิมท่อนลูกค้า 3 หลักไม่ตรวจ — ทะเบียนเก่ามีใบที่ไม่ตรงอยู่จริง ไม่ใช่เรื่องของมติใหม่)
export function fgCodeError(code, { mode = CODE_MODE_MANUAL, categoryCode = null, arCode } = {}) {
  const value = digitsOf(code);
  if (!value) return 'กรุณากรอกรหัสสินค้า (FG Code)';
  if (codeModeOf(mode) === CODE_MODE_AUTO) {
    // รูปแบบที่ถูกต้องขึ้นกับหมวด — 03/04 ไม่มีเลขรัน (มติผู้ใช้ 2026-08-13)
    // ตรวจแยกกันคนละเส้น ไม่ใช่ยอมรับทั้งสองแบบเสมอ ไม่งั้นหมวดปกติที่หลุดเลขรัน
    // ไปจะผ่านด่านเงียบ ๆ แล้วชนกันเองในภายหลัง
    const withRun = fgCodeHasRunNo(categoryCode);
    const ok = withRun ? FG_AUTO_RE.test(value) : FG_AUTO_NO_RUN_RE.test(value);
    if (!ok) {
      return `รหัสสินค้าอัตโนมัติของหมวดนี้ต้องเป็น ${withRun ? FG_AUTO_HINT : FG_AUTO_NO_RUN_HINT}`;
    }
  } else if (isAutoFgCode(value)) {
    // ── กรอกเองด้วยรูปแบบระบบใหม่ (มติเจ้าของ 17/12/2026) ──────────────────
    // ต้องถูกต้องเท่ากับที่ระบบออกให้: หมวด 03/04 ไม่มีเลขรัน · หมวดอื่นต้องมี
    // (รูปแบบเดิมยอมทั้งสองแบบทุกหมวดเพราะทะเบียนเก่ามีอยู่แล้ว — รูปแบบใหม่ไม่มีเหตุนั้น)
    const withRun = fgCodeHasRunNo(categoryOf(value));
    const ok = withRun ? FG_AUTO_RE.test(value) : FG_AUTO_NO_RUN_RE.test(value);
    if (!ok) {
      return `รหัสรูปแบบระบบใหม่ของหมวด ${categoryOf(value)} ต้องเป็น ${withRun ? FG_AUTO_HINT : FG_AUTO_NO_RUN_HINT}`;
    }
    if (arCode !== undefined) {
      const segment = customerCodeSegment(arCode);
      const typed = value.slice('FG-'.length, 'FG-'.length + 4);
      if (!segment) {
        return `ลูกค้าเจ้าของสินค้ามีรหัส "${digitsOf(arCode) || '-'}" ซึ่งไม่ใช่รูปแบบ AR — รหัสสินค้ารูปแบบระบบใหม่ต้องมีท่อนลูกค้าจากรหัส AR · ให้กรอกรหัสรูปแบบเดิม ${FG_MANUAL_HINT}`;
      }
      if (typed !== segment) {
        return `ท่อนลูกค้าในรหัส (${typed}) ไม่ตรงกับลูกค้าที่เลือก (${digitsOf(arCode)} → ${segment}) — รหัสสินค้ารูปแบบระบบใหม่ต้องขึ้นต้นด้วย FG-${segment}-`;
      }
    }
  } else if (!FG_MANUAL_RE.test(value) && !FG_MANUAL_NO_RUN_RE.test(value)) {
    return `รูปแบบรหัสสินค้าไม่ถูกต้อง — ต้องเป็น ${FG_TYPED_HINT}`;
  }
  // หมวดที่เลือกไว้ต้องตรงกับ BB-CCC ในรหัส — สองค่านี้ถูกเก็บคนละคอลัมน์
  // (products.categoryCode กับ products.fgCode) ปล่อยให้ขัดกันเมื่อไร ภาษี/อย. จะคิด
  // จากหมวดหนึ่ง แต่คนอ่านรหัสเห็นอีกหมวดหนึ่ง
  const picked = digitsOf(categoryCode);
  if (picked && categoryOf(value) !== picked) {
    return `รหัสสินค้าไม่ตรงกับหมวดที่เลือก (${picked}) — ส่วน BB-CCC ในรหัสต้องเป็นหมวดเดียวกัน`;
  }
  return null;
}

// ── สร้างแถวพร้อมออกรหัส (mig 0237) ───────────────────────────────────────
// ⚠️ **ห้ามกลับไปจองเลขเองแล้วค่อย insert แยก** — นั่นคือสองทรานแซกชัน เลขถูก commit
// ตั้งแต่คำสั่งแรก ⇒ insert ล้มเมื่อไรเลขนั้นหายจากระบบถาวร (เลขข้าม) · ฟังก์ชัน SQL
// ข้างล่างบวกเลขกับ insert ในคำสั่งเดียว ล้มตรงไหนก็ rollback คืนเลขให้เอง
//
// คืน { data, error } ดิบจาก supabase-js ตามเดิม — ผู้เรียกยังแปลง error.code '23505'
// เป็นข้อความซ้ำได้เหมือนตอนที่ยัง insert ตรง ๆ
export function insertCustomerWithCode(supabase, row) {
  return supabase.rpc('create_customer_with_code', {
    p_prefix: AR_PREFIX,
    p_width: AR_WIDTH,
    p_row: row,
  });
}

// prefix มาจาก fgCodePrefix() ของใบนั้น (ลูกค้า + หมวดที่ตรวจแล้ว) — ไม่ใช่สตริงจาก client
export function insertProductWithCode(supabase, prefix, row) {
  return supabase.rpc('create_product_with_code', {
    p_prefix: prefix,
    p_width: FG_WIDTH,
    p_row: row,
  });
}

// PostgREST ตอบ 42P01 (undefined_table) หรือ PGRST205 (ไม่มีในสคีมาแคช) เมื่อยังไม่มีตาราง
const isMissingTableError = (error) => error?.code === '42P01' || error?.code === 'PGRST205';

// พรีวิว "เลขถัดไป" โดยไม่กินเลข — สำหรับโชว์ในฟอร์มเท่านั้น (ไม่ atomic)
// เลขที่โชว์อาจไม่ใช่เลขที่ได้จริงถ้ามีคนบันทึกก่อน ฟอร์มจึงต้องเขียนกำกับไว้
//
// ⚠️ **ต้องดูกองเลขคืนก่อนเคาน์เตอร์ ให้ตรงลำดับเดียวกับฟังก์ชัน SQL** (mig 0248) —
// ร่างที่ยังไม่เคยอนุมัติถูกลบแล้วเลขกลับเข้ากอง `entity_number_reclaimed` และตัวออกรหัส
// หยิบจากกองนั้นก่อนเสมอ · ถ้าพรีวิวยังอ่านแต่เคาน์เตอร์ แถบรหัสจะโชว์เลขใหม่ (เช่น
// AR-1009) แต่เลขที่ได้จริงคือเลขที่คืนมา (AR-1005) — ผู้ใช้ไม่ได้พิมพ์เอง จึงไม่มีทางรู้
// ว่าโดนสลับ นอกจากไปเปิดดูทีหลัง
//
// ตัวนี้ไม่ได้เช็คว่าเลขในกอง "ว่างจริงไหม" ต่างจากฝั่ง SQL ที่เช็คแล้วข้ามใบที่ชน —
// ตั้งใจ: นี่คือพรีวิวที่คลาดได้อยู่แล้ว การเพิ่มด่านเช็คที่นี่คือกติกาชุดที่สองที่ต้องคอย
// ตามให้ตรงกับ SQL ตลอดไป
export async function peekMasterNumber(supabase, scope) {
  const first = scope === AR_SCOPE ? AR_FIRST_NUMBER : FG_FIRST_NUMBER;
  const { data: reclaimed, error: reclaimError } = await supabase
    .from(RECLAIMED_TABLE)
    .select('no')
    .eq('scope', scope)
    .order('no', { ascending: true })
    .limit(1)
    .maybeSingle();
  // ยังไม่มีตาราง = mig 0248 ยังไม่ได้รันมือบน Supabase (โค้ดขึ้นก่อน migration ได้เสมอ
  // ในโปรเจกต์นี้) ⇒ ตัวออกรหัสฝั่ง SQL ก็ยังเป็นตัวเดิมที่ไม่มีกองเลขคืน การอ่าน
  // เคาน์เตอร์อย่างเดียวจึงเป็นคำตอบที่ถูกต้องพอดี ไม่ใช่การกลบ error
  // (ถ้าโยนที่นี่ แถบรหัสในโมดัลเพิ่มลูกค้า/สินค้าจะโชว์ "—" เงียบ ๆ ทั้งระบบ)
  if (reclaimError && !isMissingTableError(reclaimError)) {
    throw new Error(`อ่านเลขคืน ${scope} ไม่สำเร็จ: ${reclaimError.message}`);
  }
  const returned = Number(reclaimed?.no ?? 0);
  if (returned > 0) return returned;

  const { data, error } = await supabase
    .from('entity_number_counters')
    .select('lastNo')
    .eq('scope', scope)
    .eq('month', COUNTER_MONTH)
    .maybeSingle();
  if (error) throw new Error(`อ่านเลขรัน ${scope} ไม่สำเร็จ: ${error.message}`);
  // ยังไม่มีแถว = ยังไม่เคยออกเลข (หรือ mig 0230 ยังไม่ได้รัน) → เลขแรกของ scope นั้น
  const last = Number(data?.lastNo ?? 0);
  return last + 1 > first ? last + 1 : first;
}
