import { randomUUID } from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getCurrentUser } from '@/lib/authUser';
import { canApproveMasterData, canUser, masterCreateBlocker, redactProductMargin } from '@/lib/permissions';
import { registrationStatusOf } from '@/lib/excise/recommendation';
import { categoryOf, activeProductTypeError } from '@/lib/master/productTypes';
import {
  CODE_MODE_AUTO, codeModeOf, composeFgCode, customerCodeSegment, fgCodeError, fgCodeHasRunNo,
  fgCodePrefix, insertProductWithCode,
} from '@/lib/master/masterCodes';
import { clearedPackagingFields, hasPackagingFields } from '@/lib/master/units';
import { clearedBrandFields } from '@/lib/master/brands';
import { recordAudit } from '@/lib/audit';
import { productExciseFields } from '@/lib/excise/productExcise';
import { giftSetRetailFields } from '@/lib/excise/giftSetExcise';
import { recordProductPriceHistory } from '@/lib/master/priceHistory';
import { productFormulaSnapshot, productScentSnapshot } from '@/lib/master/scentFormulaAdmin';
import { isGiftSetCategory } from '@/lib/master/giftSetFormulas';
import { isFragranceOilCategory } from '@/lib/master/fragranceOilScent';
import { planGiftSetFormulas, replaceProductFormulas } from '@/lib/master/giftSetFormulasStore';
import { customerSnapshotName } from '@/lib/master/customerName';
import { branchKeyOf } from '@/lib/master/customerTaxId';
import { customerTaxSiblings } from '@/lib/master/customerTaxSiblings';
import { attachCategoryNames, loadProductTypeNames } from '@/lib/master/productCategoryNames';
import { naText } from "@/lib/format";
import { EXCISE_CHARGE_CATEGORY_CODE, EXCISE_CHARGE_MANUAL_MESSAGE, isExciseChargeProduct } from '@/lib/excise/exciseCharge';
import { fetchAllResult } from '@/lib/supabaseFetchAll';
import { fetchInChunks } from '@/lib/supabaseInChunks';

export const dynamic = 'force-dynamic';

/* คอลัมน์ของลิสต์ picker — ไล่จากจุดอ่านจริงทุกจอที่กิน `GET /api/products`
   (ทะเบียนสรรพสามิต · ใบยื่น · คำร้อง สร้าง/แก้ · ต้นทุน · โครงการ · ใบเสนอราคา ·
   `components/master/productOption.js` · `lib/sales/quoteLines.js`)
   ที่ตัดออกคือช่องที่ **ไม่มีจอไหนอ่านจากลิสต์นี้เลย** — ต้นทุนที่คำนวณไว้ล่วงหน้า
   (`materialCost` `laborCost` `shippingCost` `factoryProfit` `retailPriceExVat`
   `taxableOverride`) · ร่องรอยการอนุมัติที่ลิสต์ไม่โชว์
   (`approvedBy` `approvedAt` `submittedBy` `submittedByName` `firstApprovedAt`)
   · ของหน้ารายละเอียด (`formulaId` `formulaName` `formulaDate` `piecesPerCase`
   `driveFolderId` `address`) — วัด 27/08: 492 KB -> 318 KB (-35%) ต่อการโหลดหนึ่งครั้ง
   ⚠️ ช่องต้นทุนพวกนี้ `redactProductMargin` ตัดทิ้งให้ role ส่วนใหญ่อยู่แล้ว — ดึงมา
   แล้วโยนทิ้งทุกครั้ง · ฝั่ง server ที่ต้องใช้จริง (soFiling · reports · PATCH) query
   ตาราง `products` เอง ไม่ได้กิน endpoint นี้

   🔴 **`exciseTax`/`localTax` ต้องอยู่ในลิสต์ — เคยตัดออกแล้วพังมาแล้ว** (#1474 →
   แก้ที่ใบนี้) · ไม่มีจอไหน "เขียนชื่อช่องนี้" ตรง ๆ จึงหลุดตอนไล่หาคนอ่าน แต่
   `/tax/registrations` กับ `/tax/registrations/[id]` เรียก
   `exciseTaxLineForRegistration({ registration, product })` ซึ่งเข้าไปอ่าน
   `product.exciseTax` / `product.localTax` **ข้างใน** helper อีกชั้น ⇒ คอลัมน์
   ภาษี/ชิ้น กลายเป็น ฿0.00 ทั้งตารางเงียบ ๆ ไม่มี error
   🪤 บทเรียน: ไล่ "ใครอ่านคอลัมน์นี้" ต้องไล่เข้าไปใน helper ที่จอส่งแถวเข้าไปด้วย
   ไม่ใช่แค่ grep ชื่อคอลัมน์ในไฟล์ของจอ
   🪤 เพิ่มช่องใหม่แล้วอยากให้จอเห็น ต้องเติมชื่อที่นี่ด้วย ไม่งั้นช่องว่างเงียบ ๆ ไม่มี
   error · `?manage=1` (หน้าทะเบียนสินค้า) ยังได้ทั้งแถวเสมอ */
const PRODUCT_PICKER_COLUMNS = [
  'id', 'fgCode', 'categoryCode', 'customerId', 'customerName', 'taxId',
  'productDescription', 'productDescriptionEn', 'brandName', 'brandNameEn', 'hasBrand',
  'volume', 'volumeUnit', 'saleUnit',
  // หมายเหตุประจำสินค้า (mig 0317) — ฟอร์มใบเสนอราคาอ่านจากลิสต์นี้ตอนเลือกสินค้า
  'docNote', 'docNoteEn',
  'price', 'costPrice', 'retailPriceIncVat', 'exciseTax', 'localTax',
  // ฐานภาษีของชุดของขวัญคละ (mig 0430) — ตัวกรอง/คำเตือน "ขาดราคาขายปลีก" อ่านผ่าน exciseBasePriceIncVat(product)
  'exciseTaxBase', 'exciseBasePriceIncVat',
  // วิธีแจ้งราคาของชุดของขวัญ (mig 0433 · ทุกชุด)
  'giftSetPriceMode',
  'scentId', 'formulaCode', 'metadata',
  'status', 'isActive', 'approvalStatus', 'approvalNumber', 'rejectionReason',
  'isExciseTaxable', 'assignee', 'team', 'ownerId', 'approvedByName',
  'createdAt', 'updatedAt',
].join(',');
// Approval gate: by default GET returns only APPROVED products, so downstream
// consumers (excise registration, PM pickers, order lines) never see a pending
// row. The management page passes ?manage=1 to see all statuses.
export async function GET(request) {
  const supabase = getSupabaseAdmin();
  const user = await getCurrentUser();
  const url = new URL(request.url);
  const manage = url.searchParams.get('manage') === '1';
  // A PM project is bound to one customer, and that customer's FGs may have been
  // registered by a DIFFERENT team (product.team = creator's team, not the
  // customer's). Scoping by customerId therefore intentionally BYPASSES team
  // scope so the project product-picker can see all of its customer's FGs.
  // The approval gate + isActive filter + margin redaction below still apply.
  const customerId = url.searchParams.get('customerId');
  /* `?taxSiblings=1` — ขยายขอบเขตจาก "ใบลูกค้าใบนี้" เป็น "นิติบุคคลนี้" คือใบลูกค้า
     ทุกใบที่ใช้เลขประจำตัวผู้เสียภาษีเดียวกัน (มติผู้ใช้ 2026-09-07 — บริษัทเดียวเปิด
     ใบไว้หลายใบตามสาขา/ยุคของรหัส AR แต่ FG ผูกกับใบเดียว)
     ⚠️ **opt-in โดยตั้งใจ** ไม่ไปเปลี่ยนความหมายของ `?customerId=` ที่มีอยู่เดิม —
     ผู้เรียกอื่นและด่านตอนบันทึกต้องเห็นภาพเดียวกันเสมอ ใครอยากได้ขอบเขตกว้างต้องขอเอง
     ⚠️ ไม่มีผลกับ `?manage=1` (หน้าทะเบียนสินค้า) ซึ่งข้ามด่านอนุมัติ/พักใช้ และคืน
     ทั้งแถว — ขยายขอบเขตให้จอนั้นด้วยจะกลายเป็นการเปิดของที่ยังไม่อนุมัติข้ามใบลูกค้า */
  const taxSiblings = url.searchParams.get('taxSiblings') === '1';

  /* resolve ใบพี่น้อง **นอก** buildQuery — `fetchAllResult` เรียก buildQuery ซ้ำทุกหน้า
     ถ้าอยู่ข้างในจะยิงถามทะเบียนลูกค้าใหม่ทุกหน้าที่ไล่ */
  const owners = customerId && taxSiblings && !manage
    ? await customerTaxSiblings(supabase, customerId)
    : [];
  // ไม่มีใบพี่น้อง (หรือไม่ได้ขอ) = ขอบเขตเดิมเป๊ะ · หาใบตั้งต้นไม่เจอก็ยังกรองด้วย
  // id เดิม ไม่ใช่ปล่อยทั้งทะเบียนหลุด
  const scopeIds = customerId ? (owners.length ? owners.map((c) => c.id) : [customerId]) : null;

  /* ⚠️ ต้องไล่ทีละหน้า — เพดาน 1,000 แถวของ PostgREST ตัดเงียบ ๆ ไม่มี error
     ทะเบียน FG เรียง `createdAt` มากไปน้อย ⇒ ถ้าโดนตัด **สินค้าเก่าหายก่อน** แล้ว
     ลูกค้าเดิมที่สั่งซ้ำจะหาสินค้าตัวเองไม่เจอในทุก dropdown ของระบบ
     พ่วง `id` ให้ลำดับนิ่ง ไม่งั้นไล่หน้าแล้วได้แถวซ้ำ+แถวหายพร้อมกัน */
  const buildQuery = () => {
    let query = supabase.from('products').select(manage ? '*' : PRODUCT_PICKER_COLUMNS)
      .order('createdAt', { ascending: false })
      .order('id', { ascending: true });
    if (scopeIds) query = query.in('customerId', scopeIds);
    // NO team scope on read (มติ 2026-07-20): the FG catalog is shared master data,
    // like product_types. `product.team` records who CREATED the row, not who owns
    // the product — the owner is the customer — so scoping reads by it hid FGs from
    // the very teams selling them. That mismatch already forced the ?customerId=
    // bypass above (a443cbe) for the PM picker; scoping the list view had the same
    // bug with no escape hatch. Confidentiality is handled where it belongs:
    // redactProductMargin strips cost/margin below, and writes stay team-scoped via
    // editScope in POST/PATCH.
    // Treat legacy NULL as approved (pre-0027 rows). Filter only outside manage view.
    if (!manage) query = query.or('approvalStatus.eq.approved,approvalStatus.is.null');
    return query;
  };

  const { data, error } = await fetchAllResult(buildQuery);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  // Hide retired (isActive=false) products from downstream pickers; keep them in
  // the management view. Filtered in JS so it stays resilient before migration
  // 0036 runs (missing column reads as undefined → treated as active).
  /* ตัวเลือกสินค้าของจอขาย (ไม่ใช่โหมดจัดการ) ตัดสินค้า 04-003 — ค่าภาษีสรรพสามิตเก็บด้วยใบเสนอราคาค่าสรรพสามิตที่ระบบสร้างเท่านั้น
     (หยิบใส่ใบขายเอง = เก็บซ้ำ · server ของใบเสนอราคาปฏิเสธอีกชั้น — exciseChargeLinesAdded) */
  const rows = manage
    ? (data || [])
    : (data || []).filter((p) => p.isActive !== false && p.categoryCode !== EXCISE_CHARGE_CATEGORY_CODE);
  /* ป้าย "FG ตัวนี้เป็นของใบลูกค้าใบไหน" — ติดเฉพาะตัวที่ **ไม่ใช่** ของใบที่ถามมา
     ⇒ มีป้าย = ของอีกใบของนิติบุคคลเดียวกัน · ไม่มีป้าย = ของใบนี้เอง
     แนบทีหลังแบบเดียวกับ `registrationStatus` ข้างล่าง จึงไม่ต้องแตะ
     PRODUCT_PICKER_COLUMNS · **ห้ามอ่านจาก `products.customerName`** — ช่องนั้นเป็น
     สำเนาที่ไม่มี cascade (ดู lib/master/customerNameMirrors) จะได้ชื่อค้างยุคก่อน */
  if (owners.length > 1) {
    const byOwner = new Map(owners.map((c) => [c.id, c]));
    for (const p of rows) {
      if (p.customerId === customerId) continue;
      const owner = byOwner.get(p.customerId);
      if (!owner) continue;
      p.ownerCustomerId = owner.id;
      p.ownerArCode = owner.arCode || null;
      p.ownerName = owner.name || null;
      p.ownerBranchCode = branchKeyOf(owner.branchCode);
    }
  }
  // สถานะขึ้นทะเบียนสรรพสามิตสรุปราย FG ('none'|'in_progress'|'approved') สำหรับ
  // ตัวกรองหน้า list — ข้อมูลทะเบียนเป็นความลับของระบบภาษี จึงแนบเฉพาะผู้ที่เห็น
  // ระบบภาษี (history:view เหมือน lib/master/relations); role อื่นไม่ได้ field นี้เลย
  // (UI ใช้การมี field เป็นสัญญาณซ่อนตัวกรอง). โหลดชุดเดียวด้วย .in() — ห้าม N+1.
  if (rows.length && canUser(user, 'history:view')) {
    /* 🔴 ต้องยิงทีละก้อน — ลิสต์ id ทั้งทะเบียนยาวเกิน 16 KB แล้ว URL ถูกตัด
       (วัด 2026-09-07: 435 ใบ ⇒ TypeError: fetch failed หลังรอ 7.7 วิ ⇒ ทะเบียน
       สินค้าและ dropdown เลือกสินค้าทุกจอว่างเปล่า) เหตุผลเต็มอยู่ที่ lib */
    const { data: regRows, error: regError } = await fetchInChunks(
      rows.map((p) => p.id),
      (chunk) => supabase
        .from('excise_registrations')
        .select('id, productId, status')
        .in('productId', chunk),
    );
    if (regError) return Response.json({ error: regError.message }, { status: 500 });
    const byProduct = new Map();
    for (const r of regRows || []) {
      if (!byProduct.has(r.productId)) byProduct.set(r.productId, []);
      byProduct.get(r.productId).push(r);
    }
    for (const p of rows) p.registrationStatus = registrationStatusOf(byProduct.get(p.id));
  }
  /* ⭐ ทะเบียนสินค้า (manage) — สูตรในชุดของขวัญ 01-037 ของแต่ละ FG เป็น id ล้วน ⇒ ตารางบอก "พร้อมส่ง RD / ข้อมูลยังไม่ครบ"
     ด้วยด่านตัวเดียวกับปุ่มส่งบนหน้า FG (`bomFilterValueOf` · มติเจ้าของ 03/11) · ไม่แนบ = ชุดของขวัญทุกตัวขึ้น "ยังไม่ผูกสูตรในชุด" ผิด ๆ
     ⚠️ query พัง = 500 เหมือนทะเบียนสรรพสามิตข้างบน (ป้ายผิดเงียบ ๆ แย่กว่าหน้าที่บอกว่าโหลดไม่ได้) · ยิงทีละก้อน (16 KB) */
  const isGiftSetRow = (p) => isGiftSetCategory(p.categoryCode || categoryOf(p.fgCode));
  const giftSetIds = manage ? rows.filter(isGiftSetRow).map((p) => p.id) : [];
  if (giftSetIds.length) {
    const { data: setRows, error: setError } = await fetchInChunks(
      giftSetIds,
      (chunk) => supabase.from('product_formulas').select('"productId", "formulaId"').in('productId', chunk),
    );
    if (setError) return Response.json({ error: setError.message }, { status: 500 });
    const idsByProduct = new Map();
    // ⭐ R2 (mig 0433): แถวที่ยังไม่เลือกสูตรนับด้วย (เป็น null) — ด่านส่งลง BOM ต้องเห็นว่าชุดมีแถวที่ขาดสูตร
    for (const r of setRows || []) {
      idsByProduct.set(r.productId, [...(idsByProduct.get(r.productId) || []), r.formulaId || null]);
    }
    for (const p of rows) if (isGiftSetRow(p)) p.giftSetFormulaIds = idsByProduct.get(p.id) || [];
  }
  /* ชื่อหมวดสินค้า (`categoryName` ไทยก่อน · `categoryNameEn`) — ดรอปดาวน์เลือก FG ของ
     ใบเสนอราคาโชว์ และติดลงบรรทัดตอนเลือก (มติผู้ใช้ 2026-09-22) · แนบทีหลังแบบเดียวกับ
     `ownerArCode` จึงไม่ต้องแตะ PRODUCT_PICKER_COLUMNS · ทะเบียนหมวดอ่านไม่ได้ = ลิสต์
     ยังออกได้ แค่ไม่มีชื่อหมวด (ของประกอบ ไม่ใช่ของหลักของลิสต์นี้) */
  if (rows.length) {
    try { attachCategoryNames(rows, await loadProductTypeNames(supabase)); }
    catch { /* ไม่มีชื่อหมวดดีกว่าดรอปดาวน์สินค้าว่างทั้งระบบ */ }
  }
  // Strip the confidential cost breakdown/profit for non-margin roles.
  return Response.json(rows.map((p) => redactProductMargin(user, p)));
}

export async function POST(request) {
  /* ⛔ มติเจ้าของ 01/12/2026 — ปิดการเพิ่มสินค้า (FG) ใหม่ ทุกคนรวม admin (`MASTER_CREATE_CLOSED`)
     ซ้ำกับด่าน proxy (`closedMasterCreate`) เพราะ devBypass ข้าม proxy · เปิดคืนที่ lib/permissions.js ที่เดียว
     ⚠️ สินค้า 04-003 ค่าภาษีสรรพสามิตไม่ได้เกิดที่นี่ (`ensureExciseChargeProduct` insert เอง) จึงไม่โดนปิด — ตามมติ */
  const closedReason = masterCreateBlocker('products');
  if (closedReason) return Response.json({ error: closedReason }, { status: 403 });

  const supabase = getSupabaseAdmin();
  const user = await getCurrentUser();
  const body = await request.json();

  // FG always belongs to a customer (selected in the create form).
  if (!body.customerId) return Response.json({ error: 'กรุณาเลือกลูกค้าเจ้าของสินค้า' }, { status: 400 });
  const { data: customer, error: customerError } = await supabase
    .from('customers').select('*').eq('id', body.customerId).maybeSingle();
  if (customerError) return Response.json({ error: customerError.message }, { status: 500 });
  if (!customer) return Response.json({ error: 'ไม่พบลูกค้าที่เลือก' }, { status: 404 });

  // ── รหัสสินค้า: สวิตช์ "ระบบใหม่" ในโมดัล (มติผู้ใช้ 2026-08-12, mig 0230) ──
  // เปิด (auto) = ประกอบให้จาก **รหัสลูกค้าที่เลือก + หมวดที่เลือก + เลขรันที่จองสด**
  //   FG-AAAA-BB-CCC-DDDDD (ลูกค้าเก่ารหัส 3 หลักเติมศูนย์เป็น AAAA ตอนประกอบ)
  // ปิด (manual) = ใช้รหัสที่กรอกมา (รูปแบบเดิม FG-AAA-BB-CCC-DDDD)
  //
  // ⚠️ ท่อน AAAA/BB-CCC ประกอบจากค่าที่ **server อ่านเอง** (customer.arCode ที่เพิ่ง
  // โหลด + categoryCode ที่ตรวจแล้ว) ไม่ใช่จากสตริงที่ client ส่งมา — ไม่งั้นรหัสบนใบ
  // จะเป็นของลูกค้าหนึ่ง แต่ customerId ชี้อีกคน โดยไม่มีอะไรจับได้
  const codeMode = codeModeOf(body.codeMode);
  const categoryCode = body.categoryCode || categoryOf(body.fgCode);
  const categoryError = await activeProductTypeError(categoryCode);
  if (categoryError) return Response.json({ error: categoryError }, { status: 400 });
  /* ⛔ 04-003 "ค่าภาษีสรรพสามิต" ระบบสร้างเอง (ensureExciseChargeProduct) — สร้างด้วยมือ = ตัวที่สองของลูกค้า/ราคาตั้งเอง */
  if (isExciseChargeProduct({ categoryCode, fgCode: body.fgCode })) {
    return Response.json({ error: EXCISE_CHARGE_MANUAL_MESSAGE }, { status: 400 });
  }

  // ⚠️ **โหมด auto ยังไม่มีรหัสตรงนี้** — เลขรันจองพร้อม insert ในฟังก์ชัน SQL ท้าย
  // ฟังก์ชัน (mig 0237) ตรงนี้เตรียมได้แค่ "ท่อนหน้าเลขรัน" ซึ่งเป็นตัวเดียวกับที่
  // composeFgCode ใช้ ⇒ ประกอบ prefix ไม่ได้ = ประกอบรหัสไม่ได้ ตีกลับตั้งแต่ยังไม่แตะเลข
  let fgCode = String(body.fgCode || '').trim();
  let fgPrefix = null;
  if (codeMode === CODE_MODE_AUTO) {
    if (!customerCodeSegment(customer.arCode)) {
      return Response.json(
        { error: `ลูกค้ารายนี้มีรหัส "${naText(customer.arCode)}" ซึ่งไม่ใช่รูปแบบ AR ที่ระบบรู้จัก — ปิดสวิตช์ระบบใหม่แล้วกรอกรหัสสินค้าเอง` },
        { status: 400 },
      );
    }
    fgPrefix = fgCodePrefix({ arCode: customer.arCode, categoryCode });
    if (!fgPrefix) {
      return Response.json(
        { error: `หมวดสินค้า "${naText(categoryCode)}" ไม่ใช่รูปแบบ BB-CCC ที่ประกอบรหัสได้ — เลือกหมวดใหม่หรือปิดสวิตช์ระบบใหม่แล้วกรอกรหัสเอง` },
        { status: 400 },
      );
    }
    // ── หมวด 03/04: รหัสจบที่ CCC ไม่มีเลขรัน (มติผู้ใช้ 2026-08-13) ────────
    // ไม่มีเลขให้จอง ⇒ **ไม่เรียกฟังก์ชันออกรหัส** ประกอบรหัสตรงนี้แล้ว insert ปกติ
    // เหมือนโหมดกรอกเอง · เรียกไปก็ได้รหัสที่มีเลขรันติดท้ายซึ่งผิดรูปแบบที่ตกลงไว้
    if (!fgCodeHasRunNo(categoryCode)) {
      fgPrefix = null;
      fgCode = composeFgCode({ arCode: customer.arCode, categoryCode });
      // รหัสถูกกำหนดครบตั้งแต่ลูกค้า+หมวด ⇒ คู่เดิมสร้างซ้ำไม่ได้ · ข้อความต้องบอก
      // ว่าทำไม ไม่ใช่แค่ "รหัสซ้ำ" เพราะคนกรอกไม่ได้พิมพ์รหัสเองจึงไม่รู้ว่าไปชนอะไร
      const { data: dup, error: dupError } = await supabase
        .from('products')
        .select('id')
        .eq('fgCode', fgCode)
        .maybeSingle();
      if (dupError) return Response.json({ error: dupError.message }, { status: 500 });
      if (dup) {
        return Response.json(
          { error: `${fgCode} มีในระบบแล้ว — หมวดนี้ออกรหัสโดยไม่มีเลขรัน ลูกค้าหนึ่งรายจึงมีได้หนึ่งรายการต่อหมวดรอง ถ้าต้องการอีกรายการให้เลือกหมวดรองอื่น` },
          { status: 409 },
        );
      }
    }
  } else {
    // ส่ง arCode ของลูกค้าที่ server โหลดเอง — รหัสรูปแบบระบบใหม่ที่พิมพ์เอง (มติ 17/12/2026)
    // ต้องมีท่อน AAAA ตรงกับเจ้าของ เหตุผลเดียวกับโหมด auto ที่ประกอบจาก customer.arCode
    const codeError = fgCodeError(fgCode, { mode: codeMode, categoryCode, arCode: customer.arCode ?? null });
    if (codeError) return Response.json({ error: codeError }, { status: 400 });

    // Duplicate FG Code check — เฉพาะรหัสที่กรอกเอง (เลขจากเคาน์เตอร์ยังไม่ได้จอง
    // จึงไม่มีอะไรให้เช็ค · unique index 0035 เป็นตาข่ายท้ายสุดอยู่แล้ว)
    const { data: dup, error: dupError } = await supabase
      .from('products')
      .select('id')
      .eq('fgCode', fgCode)
      .maybeSingle();
    if (dupError) return Response.json({ error: dupError.message }, { status: 500 });
    if (dup) {
      return Response.json({ error: 'รหัสสินค้า (FG Code) นี้ถูกขึ้นทะเบียนในระบบแล้ว' }, { status: 409 });
    }
  }

  const { volume, costPrice, retailPriceIncVat } = body;
  // ราคาผลิต/ราคาขายปลีก เป็น optional — เก็บ null ไว้ตามจริง แต่ในการคำนวณ
  // ภาษี/ต้นทุน ให้ถือว่า 0 เพื่อกัน NaN เมื่อยังไม่ได้กรอกราคา.
  const costPriceNum = costPrice == null || costPrice === '' ? 0 : Number(costPrice);
  const retailPriceIncVatNum =
    retailPriceIncVat == null || retailPriceIncVat === '' ? 0 : Number(retailPriceIncVat);
  // Every FG belongs to a customer (chosen at creation). customerName is a
  // snapshot taken server-side so the catalog row is stable even if the
  // customer is later renamed. Category comes from the picker (auto mode) or is
  // derived from the typed FG code (manual) — ตรวจไปแล้วด้านบนพร้อมกับตัวรหัส
  // สูตรมาจากทะเบียน — ชื่อ/รหัส/วันที่เป็น snapshot ที่ derive จาก formulaId
  // ⭐ ชุดของขวัญ (01-037 · mig 0403): ไม่มีสูตรหลัก — สูตรเป็นรายการ (หมวด, สูตร) ในตาราง
  // product_formulas ซึ่งเขียนหลัง insert · ตรวจกับทะเบียนสดตรงนี้ก่อน เพื่อให้ขั้นเขียนหลัง
  // insert เหลือแค่เหตุจากระบบ ไม่ใช่ข้อมูลผิด · หมวดอื่นไม่มีรายการ (ล้างทิ้งแบบช่องแบรนด์ 03/04)
  // ⭐ หัวน้ำหอม (02-020 · มติ 2026-11-02): ผูกกลิ่นตรงจาก `scentId` ไม่มีสูตร — ชุดเดียวกัน (สูตรว่าง + scentId)
  const giftSet = isGiftSetCategory(categoryCode);
  let formulaSnapshot;
  let giftSetRows = [];
  try {
    formulaSnapshot = isFragranceOilCategory(categoryCode)
      ? await productScentSnapshot(supabase, body.scentId)
      : await productFormulaSnapshot(supabase, giftSet ? null : body.formulaId);
    if (giftSet) {
      const plan = await planGiftSetFormulas(supabase, body.formulaComponents);
      if (plan.error) return Response.json({ error: plan.error }, { status: 400 });
      giftSetRows = plan.rows;
    }
  } catch (e) {
    return Response.json({ error: e.message }, { status: 400 });
  }

  // Taxability is auto-derived from the category's isExcise flag (mig 0131 —
  // not re-parsed from fgCode, and no hardcoded category code), but RA may
  // override it. ชุดของขวัญตั้งต้นจากสูตรในชุด (มติ 11/11 · mig 0430) — ตัวคิดเดียวกับ PATCH (productExciseFields)
  const taxableOverride =
    typeof body.taxableOverride === 'boolean' ? body.taxableOverride : null;
  /* ราคาของชุด (R3 · มติเจ้าของ 11/11 · mig 0433): ชุดของขวัญทุกชุดเลือก "รวมชุด / รายชิ้น" ได้ — ตัวคิดเดียวกับ PATCH
     รายชิ้น = ราคาทั้งชุดคิดจากแถว (ไม่เชื่อค่าที่จอส่ง) · รวมชุด/ยังไม่เลือก = ล้างราคาต่อชิ้นของแถว */
  let retailPriceValue = retailPriceIncVat == null || retailPriceIncVat === '' ? null : retailPriceIncVatNum;
  let giftSetPriceMode = null;
  if (giftSet) {
    const pricing = giftSetRetailFields(
      giftSetRows,
      body.giftSetPriceMode !== undefined ? body.giftSetPriceMode : body.exciseTaxBase,
      retailPriceValue,
    );
    giftSetRows = pricing.rows;
    retailPriceValue = pricing.retailPriceIncVat;
    giftSetPriceMode = pricing.giftSetPriceMode;
  }
  let exciseFields;
  try {
    exciseFields = await productExciseFields({
      categoryCode,
      retailPriceIncVat: retailPriceValue,
      taxableOverride,
      giftSetRows,
      priceMode: giftSetPriceMode,
    });
  } catch (e) {
    return Response.json({ error: `อ่านหมวดสินค้าไม่สำเร็จ: ${e?.message || 'ระบบขัดข้อง'}` }, { status: 500 });
  }
  const { isExciseTaxable, retailPriceExVat, exciseTax, localTax, exciseTaxBase, exciseBasePriceIncVat } = exciseFields;
  /* R1 (มติเจ้าของ 11/11 รอบสอง): ยังไม่เลือกวิธีแจ้งราคา = บันทึกได้ ('unchosen' · ภาษี 0) — ไปติดที่ด่านยื่นขึ้นทะเบียน */

  const factoryPrice = costPriceNum;
  // ⚠️ ค่าแรงคิดจากปริมาตร — กลุ่มที่ไม่มีช่องปริมาตร (03/04) จะได้ volume = null
  // ซึ่ง `null >= 30` เป็น false ⇒ ตกชั้น 2 บาทเหมือนเดิมทุกใบ (เดิมกรอก '1 package'
  // ไว้ก็ได้ 2 อยู่แล้ว) ตัวเลขจึงไม่ขยับเพราะการถอดช่องนี้
  const laborCost = volume >= 30 ? 5 : 2;
  const shippingCost = 1;
  const materialCost = factoryPrice * 0.65;
  const factoryProfit = factoryPrice - materialCost - laborCost - shippingCost;

  // AE / AC / Senior AE creations land as 'pending' — only AE Supervisor approves
  // (admin = sysadmin break-glass). Approvers auto-approve their own.
  const nowIso = new Date().toISOString();
  const autoApprove = canApproveMasterData(user?.role);

  // Whitelist the catalog fields we accept from the form (don't spread the
  // whole body — keeps stray status values out of the master row).
  const newProduct = {
    // Collision-proof id (was 'PRD-'+last-6-ms, repeated every ~16.7 min with
    // no DB unique). Mirrors customers (migration 0031/0035).
    id: 'PRD-' + randomUUID(),
    // โหมด auto ที่มีเลขรัน **ไม่ใส่คีย์ fgCode เลย** — ฟังก์ชัน SQL เติมให้หลังจองเลข
    // ในทรานแซกชันเดียวกับ insert (mig 0237) เหมือนฝั่งลูกค้า
    // ส่วนหมวด 03/04 ไม่มีเลขให้จอง รหัสประกอบเสร็จตั้งแต่ด้านบน จึงส่งมาตรง ๆ
    ...(fgPrefix ? {} : { fgCode }),
    customerId: customer.id,
    // ลูกค้าที่มีแต่ชื่ออังกฤษจะได้ null ถ้าอ่าน `name` ตรง ๆ — ทุกจอที่กินลิสต์นี้เห็นขีด
    customerName: customerSnapshotName(customer),
    productDescription: body.productDescription ?? null,
    productDescriptionEn: body.productDescriptionEn ?? null, // ชื่อสินค้า EN (0059)
    brandName: body.brandName ?? null,
    brandNameEn: body.brandNameEn ?? null, // snapshot EN ของแบรนด์ (0059)
    // มี/ไม่มีแบรนด์ (mig 0325) — สวิตช์เฉพาะกลุ่ม 02 · ไม่ส่งมา = มีแบรนด์ (ค่าเดิม)
    hasBrand: body.hasBrand !== false,
    // ข้อมูลสูตร (0112 → ทะเบียน 0171) — optional: FG ที่ไม่มีสูตร (กล่อง/บรรจุภัณฑ์)
    // ก็สร้างได้ · ทั้งชุดมาจาก formulaId ไม่รับข้อความที่พิมพ์เอง
    ...formulaSnapshot,
    volume,
    volumeUnit: body.volumeUnit || 'ml',
    // หน่วยขายที่แสดงบนใบเสนอราคา/ใบสั่งขาย (0146) — ต่างจาก volumeUnit (ปริมาตรบรรจุ)
    saleUnit: body.saleUnit?.trim() || 'ชิ้น',
    // หมายเหตุที่จะติดไปกับรายการบนใบเสนอราคา/ใบสั่งขาย (mig 0317) — สองภาษาเพราะ
    // เอกสารเลือกภาษาได้; ว่างได้ทั้งคู่ = สินค้าตัวนี้ไม่มีหมายเหตุประจำตัว
    docNote: String(body.docNote || '').trim() || null,
    docNoteEn: String(body.docNoteEn || '').trim() || null,
    // ชิ้นต่อลัง (ตัวแปลงหน่วยฝั่งสหมิตร, migration 0075) — optional, null = ยังไม่ตั้ง.
    piecesPerCase:
      body.piecesPerCase == null || body.piecesPerCase === '' ? null : Number(body.piecesPerCase),
    // กลุ่ม 03/04 ไม่มีสามช่องนี้บนฟอร์ม — ล้างที่ server ด้วย ไม่ใช่หวังพึ่งจอ เพราะ
    // POST ยิงตรงได้ และช่องที่ซ่อนอยู่ยังส่งค่าว่างติดมาในบอดี้ (volume: '' ลง numeric ไม่ได้)
    ...clearedPackagingFields(categoryCode),
    // กลุ่ม 03/04 ไม่มีช่องแบรนด์บนฟอร์ม / กลุ่ม 02 ปิดสวิตช์ "มีแบรนด์" — ล้างที่ server
    // ด้วยเหตุผลเดียวกัน (mig 0325) — ต้องส่ง hasBrand ไปด้วย ไม่ใช่แค่รหัสหมวด
    ...clearedBrandFields({ categoryCode, hasBrand: body.hasBrand }),
    costPrice: costPrice == null || costPrice === '' ? null : costPriceNum,
    retailPriceIncVat: retailPriceValue,
    giftSetPriceMode,
    taxableOverride,
    isExciseTaxable,
    retailPriceExVat,
    exciseTax,
    localTax,
    exciseTaxBase,
    exciseBasePriceIncVat,
    laborCost,
    shippingCost,
    materialCost,
    factoryProfit,
    categoryCode: categoryCode ?? null,
    isActive: true, // สินค้าใหม่ใช้งานอยู่เสมอ (migration 0036)
    metadata: body.metadata || {},
    // Ownership comes from the server-side identity, not the client body.
    team: user?.team ?? null,
    ownerId: user?.id ?? null,
    assignee: body.assignee || user?.name || 'Sales',
    // Approval workflow (migration 0027).
    approvalStatus: autoApprove ? 'approved' : 'pending',
    submittedBy: user?.id ?? null,
    submittedByName: user?.name ?? null,
    approvedBy: autoApprove ? (user?.id ?? null) : null,
    approvedByName: autoApprove ? (user?.name ?? null) : null,
    approvedAt: autoApprove ? nowIso : null,
    createdAt: nowIso,
  };

  // ── ออกรหัส + insert ──────────────────────────────────────────────────────
  // โหมด auto ผ่านฟังก์ชัน SQL (mig 0237): บวกเลขเคาน์เตอร์กับ insert อยู่ในคำสั่งเดียว
  // ⇒ insert ล้มด้วยเหตุใดก็ตาม เลขรันที่จองถูก rollback คืน ไม่มีรหัสหายจากระบบ
  // ⚠️ ห้ามแยกกลับไปเป็น "จองเลขก่อน แล้วค่อย insert" — สองคำสั่ง = เลขข้ามทุกครั้งที่
  // insert ไม่ผ่าน · โหมด manual ไม่มีเลขให้จอง จึง insert ตรงตามเดิม
  // `fgPrefix` มีค่าเฉพาะโหมด auto ที่ต้องจองเลขรัน — หมวด 03/04 ถูกตั้งเป็น null
  // ไว้ด้านบนพร้อมประกอบรหัสเสร็จแล้ว จึงเดินทาง insert ปกติเหมือนโหมดกรอกเอง
  const { data, error } = fgPrefix
    ? await insertProductWithCode(supabase, fgPrefix, newProduct)
    : await supabase.from('products').insert(newProduct).select().single();
  if (error) {
    // Unique violation (migration 0035) — a concurrent insert beat the app-level
    // dup check, or fgCode already exists.
    if (error.code === '23505') {
      return Response.json({ error: 'รหัสสินค้า (FG Code) นี้ถูกขึ้นทะเบียนในระบบแล้ว' }, { status: 409 });
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
  /* รายการสูตรของชุดของขวัญเขียนหลังได้แถวสินค้า (ต้องมี productId ก่อน) · ข้อมูลตรวจผ่านแล้วด้านบน
     ⇒ ล้มตรงนี้ได้แค่เหตุจากระบบ — สินค้าเกิดแล้ว จึงบอกให้เปิดแก้แล้วบันทึกสูตรซ้ำ ไม่ใช่ทำเหมือนไม่ได้สร้าง */
  if (giftSetRows.length) {
    try {
      await replaceProductFormulas(supabase, data.id, giftSetRows);
    } catch (e) {
      await recordAudit({ user, action: 'create', entityType: 'product', entityId: data.id, after: data, request });
      return Response.json(
        { error: `บันทึกสินค้า ${data.fgCode} แล้ว แต่บันทึกสูตรในชุดไม่สำเร็จ (${e.message}) — เปิดแก้ไขสินค้าแล้วเลือกสูตรอีกครั้ง` },
        { status: 500 },
      );
    }
  }
  await recordProductPriceHistory({
    user,
    productId: data.id,
    after: data,
    changeType: 'create',
    metadata: { fgCode: data.fgCode, customerId: data.customerId },
  });
  // รายการสูตรของชุดลงสำเนา audit ด้วย — ทางกู้ข้อมูลที่ถูกลบมีทางเดียวคือ audit_logs
  await recordAudit({
    user, action: 'create', entityType: 'product', entityId: data.id,
    after: giftSet ? { ...data, formulaComponents: giftSetRows } : data,
    request,
  });


  return Response.json(data, { status: 201 });
}
