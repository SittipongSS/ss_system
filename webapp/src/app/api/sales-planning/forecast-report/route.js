import { withUser, fail, forbidden, unauthorized } from '@/lib/http';
import { fetchAllResult } from '@/lib/supabaseFetchAll';
import {
  canViewSalesPlanning, inSalesViewScope, monthKey, salesPlanningViewScope,
} from '@/lib/salesPlanning';
import {
  canExportForecastReport, forecastBreakdownOfDeal, isScheduledRow,
  monthsInRows, normalizeFgCode,
} from '@/lib/sales/forecastBreakdown';
import { eligibleForecastQuotations } from '@/lib/sales/forecastSource';
import { fetchInChunks } from '@/lib/supabaseInChunks';
import { buildForecastReportBuffer, forecastReportDisposition } from '@/lib/sales/forecastReportWorkbook';
import { businessDate } from '@/lib/businessDate';
import { loadTeamNames } from '@/lib/master/teamsRepo';
import { teamListLabel, teamNameOf } from '@/lib/master/teams';
import { userTeams, userTeamsPrimaryFirst } from '@/lib/permissions';
import { reportQuotationIdOf } from '@/lib/sales/reportQuotation';
import { businessDayKey } from '@/lib/datePeriods';
import { parseReportPeriodParams, reportPeriodLabel } from '@/lib/sales/reportPeriod';
import { dealAxisPlacement, dealDeliveryMonth, dealInReportPeriod, normalizeDealAxis } from '@/lib/sales/dealPeriod';
import { isWonStage } from '@/lib/salesPlanning';

export const runtime = 'nodejs';

/* ท่อนงวดในชื่อไฟล์ — เดือน 2026-09 · ปี 2026 · ช่วงวัน 2026-09-01_2026-09-14 · ไม่ระบุ = all (ชื่อ ASCII ล้วน) */
const forecastPeriodSpan = (period) => (!period ? null
  : period.mode === 'month' ? period.month
    : period.mode === 'year' ? period.year
      : `${period.from}_${period.to}`);
export const dynamic = 'force-dynamic';

/* ดาวน์โหลดรายงาน FC รายหมวด (.xlsx) — มติผู้ใช้ 2026-09-02
 *
 * สองชีต: "สรุปรายหมวด" (เดือน × หมวด × หน่วย) และ "รายบรรทัด" (ทุกรายการของทุกดีล)
 *
 * ⭐ **แกนเดือน = `endDate` ("วันที่สิ้นสุด" = วันที่ลูกค้าต้องการรับของ)**
 *    (มติผู้ใช้ 2026-09-02) — คนอ่านรายงานนี้คือฝ่ายวางแผนผลิต/จัดซื้อ เขาต้องรู้ว่า
 *    **ของต้องเสร็จเดือนไหน** ไม่ใช่ว่ารายได้ลงบัญชีเดือนไหน
 *
 * ⚠️ **คนละช่องกับ `expectedCloseDate`** ซึ่งเป็นวันปิดการขาย และเป็นตัวกำหนด
 *    `forecastMonth` ที่แดชบอร์ดใช้ · ของจริง 2026-09-02: 212 จาก 384 ดีลมีสองช่องนี้
 *    อยู่คนละเดือน คิดเป็น 30,517,473 บาท (ดีล Won หลายใบใส่ "คาดปิด" เป็นวันเริ่มงาน
 *    ส่วน "สิ้นสุด" เป็นวันส่งของจริง) ⇒ **การกระจายรายเดือนของไฟล์นี้ต่างจากแดชบอร์ด
 *    โดยเจตนา** ยอดรวมทั้งปียังเท่ากัน · เขียนกำกับบนหัวไฟล์แล้ว
 *
 * ⚠️ **ดีลที่ยังไม่กรอก `endDate` ไม่ถูกเดาเดือนให้อีกแล้ว** (มติผู้ใช้ 2026-09-07) —
 *    ยอดไปกองคอลัมน์ "ยังไม่ระบุเดือน" ท้ายกริด · ของจริง 2026-09-07: 29 ดีล
 *    12,824,400 บาท · ยอดยังนับรวมในไฟล์เท่าเดิม เปลี่ยนแค่ว่ามันนั่งช่องไหน
 * ⚠️ แต่ **`expectedCloseDate` ยังเป็นตัวตัดสินว่าดีลอยู่ไฟล์ปีไหน** — ไม่งั้นดีลที่ไม่มี
 *    วันสิ้นสุดจะไม่มีปี แล้วหายจากทุกไฟล์ · ตัดสินปีทางหนึ่ง วางช่องอีกทางหนึ่ง คนละเรื่อง
 * ⚠️ ดีลที่ **ไม่มีวันไหนเลย** (ไม่มีทั้งวันสิ้นสุด/วันคาดปิด/เดือน FC) ยังตกจากไฟล์รายปี
 *    เพราะไม่มีปีให้จัดเข้า — ของจริง 2026-09-07: 1 ใบ 110,000 บาท (DL-26070088)
 *
 * ⚠️ **ไม่รวมดีลที่แพ้** — รายงานนี้ไปที่ฝ่ายวางแผนผลิต/จัดซื้อ ดีลที่แพ้แล้วไม่มีของ
 *    ต้องผลิต · ตัวเลขจึงไม่เท่ากับ `fcTotal` บนแดชบอร์ดซึ่งเก็บ FC ของดีลแพ้ไว้
 *    เพื่อวัดความแม่น — เขียนกำกับไว้บนหัวไฟล์แล้ว
 *
 * 🪤 อ่านด้วย `fetchAllResult` ทุกเส้น — `.select()` เปล่าโดนเพดาน 1,000 แถวตัดเงียบ ๆ
 *    รายงานที่ขาดแถวไปโดยไม่มี error คือรายงานที่หลอกคนอ่าน (`check:rowcap` กันไว้)
 */
export const GET = withUser(async ({ user, supabase, req }) => {
  if (!user) return unauthorized();
  /* ⚠️ ด่านคือ `canExportForecastReport` **ไม่ใช่ `canViewSalesPlanning`** —
     ไฟล์นี้มียอด FC ของทุกทีมทุกคนพร้อมชื่อลูกค้าและราคาต่อหน่วยเป็นแถว ๆ
     AE ที่เห็นแค่ดีลของตัวเองบนจอ ต้องไม่ได้ไฟล์ที่เห็นทั้งบริษัท
     (มติผู้ใช้ 2026-09-02: AE Supervisor ขึ้นไป) */
  if (!canExportForecastReport(user.role)) return forbidden();

  const params = new URL(req.url).searchParams;
  /* ⭐ งวดชุดเดียวกับหน้าดีล (มติผู้ใช้ 2026-09-22 "ใช้เหมือนกัน") — รายเดือน / ทุกเดือน / ช่วงวัน
     ⭐ **ดีลเข้าไฟล์ตามเดือนคาดปิด** (`forecastMonth` / `expectedCloseDate`) = แกนเดียวกับรายการดีลบนจอ
        (มติผู้ใช้ 2026-09-22) — เดิมตัดปีด้วยเดือนส่งของ ⇒ ไฟล์กับจอเห็นดีลคนละชุด
     ⭐ **กริดยังแยกตามเดือนที่ลูกค้ารับของ** (endDate · มติ 2026-09-02) — ดีลที่ปิดในงวดแต่ส่งของหลังงวด
        กริดขยายคอลัมน์ไปถึงเดือนส่งของ (ไม่ตัดทิ้ง) · ไม่มีวันส่ง = คอลัมน์ "ยังไม่ระบุเดือน" ตามเดิม
     ลิงก์รุ่นเก่า `?year=YYYY` ยังใช้ได้ (= ทั้งปี) · ไม่ระบุงวดเลย = ทุกดีล */
  const period = parseReportPeriodParams(params, { today: businessDayKey(new Date().toISOString()) });
  if (period?.error) return Response.json({ error: period.error }, { status: 400 });
  const year = period?.mode === 'year' ? period.year : null;
  /* ⭐ แกน (มติผู้ใช้ 2026-09-22 รอบรื้อ) — ตัวเดียวกับปุ่ม "ดูตาม" บนหน้าดีล
     close    = ดีลที่คาดปิดในงวด · คอลัมน์ = เดือนคาดปิด
     delivery = ดีลที่ลูกค้ารับของในงวด (+ กอง "ยังไม่ระบุวันรับของ" ของดีลที่ปิดในงวด) · คอลัมน์ = เดือนรับของ
     ทั้งสองแกน: คอลัมน์ = **เฉพาะเดือนในงวด** (มติผู้ใช้ — เดิมยาวไปถึงเดือนส่งของสุดท้าย เลือก ก.ย. ได้ถึง มิ.ย. 28) */
  const axis = normalizeDealAxis(params.get('axis'));

  const [deals, quotations, valueItems, products, productTypes] = await Promise.all([
    fetchAllResult(() => supabase.from('sales_deals')
      .select('id, code, title, stage, "customerName", "ownerId", "ownerName", team, "endDate", "expectedCloseDate", "forecastMonth", metadata, "projectValue", probability, "forecastSource", "forecastQuotationId"')
      .order('id', { ascending: true })),
    /* ต้องอ่านช่องที่ `eligibleForecastQuotations` ใช้ให้ครบ — รายงานเลือก "ใบที่ควร
       ยึด" ด้วยกติกาเดียวกับ FC ไม่ใช่กติกาของตัวเอง (สองรูลบุ๊กเพี้ยนหากันแน่นอน) */
    fetchAllResult(() => supabase.from('quotations')
      .select('id, "dealId", "quoteNumber", "baseNumber", "revisionNo", status, "approvalStatus", "totalAmount", "vatAmount", "createdAt"')
      .order('id', { ascending: true })),
    fetchAllResult(() => supabase.from('sales_deal_value_items')
      .select('*').order('id', { ascending: true })),
    fetchAllResult(() => supabase.from('products')
      .select('id, "fgCode", "productDescription", "categoryCode", volume, "volumeUnit", "saleUnit"')
      .order('id', { ascending: true })),
    fetchAllResult(() => supabase.from('product_types')
      .select('"mainCategoryCode", "mainCategoryName", "typeCode", "nameTh", "nameEn"')
      .order('typeCode', { ascending: true })),
  ]);
  for (const result of [deals, quotations, valueItems, products, productTypes]) {
    if (result.error) return fail(result.error.message, 500);
  }

  const itemsByDealId = new Set(valueItems.data.map((item) => item.dealId));
  const quotationsByDeal = new Map();
  for (const quotation of quotations.data) {
    if (!quotation.dealId) continue;
    if (!quotationsByDeal.has(quotation.dealId)) quotationsByDeal.set(quotation.dealId, []);
    quotationsByDeal.get(quotation.dealId).push(quotation);
  }

  /* ⭐ **ใบสำรองสำหรับดีลที่ยังไม่มีรายหมวด** (มติผู้ใช้ 2026-09-07)
     ดีลที่ FC ไม่ได้เดินตามใบ และ AE ยังไม่กรอกตารางรายหมวด — ถ้ามีใบที่มีสิทธิ์อยู่
     ให้เอา **รายการ** ในใบมาแตกบรรทัด (ยอดยังปันส่วนจาก projectValue เหมือนเดิม)
     ⚠️ ใบที่ลูกค้า **รับแล้ว** ชนะเสมอ — ดีล Won คือความจริงที่เกิดขึ้นแล้ว ไม่ใช่
        ประมาณการ ⇒ ห้ามให้กติกา "ยอดต่ำสุด" ไปเลือกใบอื่นแทนใบที่รับ
     ⚠️ ตัวเลือกที่เหลือใช้ `eligibleForecastQuotations` ตัวเดียวกับ FC — ห้ามเขียน
        เงื่อนไข status/approvalStatus ซ้ำที่นี่ */
  const fallbackQuoteByDeal = new Map();
  for (const deal of deals.data) {
    if (deal.forecastSource === 'quotation') continue;
    if (itemsByDealId.has(deal.id)) continue;
    const candidates = eligibleForecastQuotations(quotationsByDeal.get(deal.id) || []);
    if (!candidates.length) continue;
    const accepted = candidates.filter((quotation) => quotation.status === 'accepted');
    fallbackQuoteByDeal.set(deal.id, accepted.length ? accepted[0] : candidates[0]);
  }

  /* บรรทัดใบเสนอราคาโหลดเฉพาะใบที่รายงานใช้จริง — ตารางนี้โตตามทุกใบที่เคยออก
     แต่ที่รายงานใช้คือเศษเสี้ยว ⇒ แคบก่อนอ่านเสมอ
     🪤 ลิสต์ id โตตามจำนวนดีล ⇒ `.in()` ก้อนเดียวชนเพดาน URL 16 KB ของ undici แล้ว
        โยน `TypeError: fetch failed` ทั้งที่ไม่มีอะไรผิด — ต้องซอยด้วย fetchInChunks
     ⭐ mig 0407: "packQty" คู่กับ qty — ไฟล์พิมพ์ จำนวน × ราคา ข้างมูลค่าบรรทัด และคิดปริมาตรรวม/จำนวนรวมจากหน่วยรวม (แพ็ค × จำนวน) */
  const usedQuoteIds = [...new Set([
    // ใบที่ลูกค้ารับมาก่อนใบที่ FC ชี้ (lib/sales/reportQuotation) — ไม่งั้นวางแผนผลิตตามใบที่ลูกค้าไม่ได้ซื้อ
    ...deals.data.map(reportQuotationIdOf).filter(Boolean),
    ...[...fallbackQuoteByDeal.values()].map((quotation) => quotation.id),
  ])];
  const lines = await fetchInChunks(usedQuoteIds, (chunk) => fetchAllResult(() => supabase
    .from('quotation_lines')
    .select('id, "quotationId", "productId", "fgCode", description, qty, "packQty", unit, "unitPrice", "lineTotal", "sortOrder"')
    .in('quotationId', chunk).order('id', { ascending: true })));
  if (lines.error) return fail(lines.error.message, 500);

  const productById = new Map(products.data.map((row) => [row.id, row]));
  /* ทะเบียนสินค้าค้นด้วยรหัส FG — บรรทัดใบที่ไม่มี productId แต่มีรหัส FG (บนช่องของมันเอง
     หรือพิมพ์อยู่ในรายละเอียด) ยังหาหมวด/ปริมาตรเจอ (มติผู้ใช้ 2026-09-07) */
  const productByFg = new Map();
  for (const row of products.data) {
    const code = normalizeFgCode(row.fgCode);
    if (code && !productByFg.has(code)) productByFg.set(code, row);
  }
  const quoteNumberById = new Map(quotations.data.map((row) => [row.id, row.quoteNumber]));
  /* ชื่อหมวดบนรายงาน = "กลุ่ม · ชนิด" (เช่น "ODM · เทียนหอม") — รหัส `01-003` อย่างเดียว
     อ่านไม่ออกสำหรับฝ่ายผลิต/จัดซื้อที่ไม่ได้อยู่กับรหัสทั้งวัน · ชื่อไทยก่อน ถ้าไม่มี
     ค่อยใช้อังกฤษ (ทะเบียนมีทั้งสองช่อง และบางแถวกรอกมาไม่ครบ) */
  const categoryNames = new Map(productTypes.data.map((row) => [
    `${row.mainCategoryCode}-${row.typeCode}`,
    /* ⭐ **แยกสองช่อง หมวดหลัก · หมวดย่อย** (มติผู้ใช้ 2026-09-08) — เดิมต่อเป็น
       สตริงเดียว "ODM · เทียนหอม" ซึ่งกรอง/จัดกลุ่มใน Excel ตามหมวดหลักไม่ได้เลย
       ต้องมานั่งแยกข้อความเอง · ฝ่ายวางแผนดูรวมทั้งกลุ่มก่อน แล้วค่อยเจาะชนิด */
    { main: row.mainCategoryName || null, sub: row.nameTh || row.nameEn || null },
  ]));
  /* ป้ายทีมของไฟล์ — ใช้ทั้งหัวเรื่อง (ขอบเขต) และคอลัมน์ "ทีม" ในชีตรายดีล
     ⚠️ อ่านไม่ได้ = รหัสดิบ แต่ต้องส่งเสียง (ไฟล์ที่ขึ้นรหัสแทนชื่อคืออาการเดียวที่เห็น) */
  const teamNames = await loadTeamNames(supabase).catch((err) => {
    console.warn('[forecast-report] อ่านชื่อทีมไม่สำเร็จ — คอลัมน์ทีมจะขึ้นเป็นรหัส', err?.message);
    return null;
  });

  const linesByQuote = new Map();
  for (const line of lines.data) {
    if (!linesByQuote.has(line.quotationId)) linesByQuote.set(line.quotationId, []);
    linesByQuote.get(line.quotationId).push(line);
  }
  const itemsByDeal = new Map();
  for (const item of valueItems.data) {
    if (!itemsByDeal.has(item.dealId)) itemsByDeal.set(item.dealId, []);
    itemsByDeal.get(item.dealId).push(item);
  }

  const rows = [];
  for (const deal of deals.data) {
    if (deal.stage === 'lost') continue;
    if (!inSalesViewScope(user, deal)) continue;
    // กติกาเดือนอยู่ที่ lib (มีเทสต์) — ที่นี่แค่เรียกใช้
    // ในงวด = เดือนคาดปิดอยู่ในงวด (ตัวตัดสินเดียวกับรายการดีล · lib/sales/dealPeriod)
    if (period && !dealInReportPeriod(deal, period, axis)) continue;
    /* ช่องเดือน = ฟิลด์เดียวกับที่คัดเข้างวด (`dealAxisPlacement`) ⇒ ดีลในงวดลงช่องในงวดเสมอ
       แกนปิด: เดือนคาดปิด (ช่วงวัน = เดือนของวันคาดปิด) · แกนรับของ: endDate → demandMonth · ไม่รู้ = กองท้ายกริด
       🐞 เดิมแกนรับของใช้ `forecastMonthOfDeal` + `monthKey` (อ่านรูปคนละแบบกับตัวคัด) และแกนปิดช่วงวันลงช่องด้วย
          forecastMonth ทั้งที่คัดด้วย expectedCloseDate ⇒ ยอดไปลงเดือนนอกงวดแล้วหายจากกริดเงียบ ๆ */
    const { month, basis: monthBasis } = dealAxisPlacement(deal, axis, period);
    /* ดีลยอด 0 ข้ามได้เฉพาะเมื่อไม่มีใบที่เป็นตัวแทน — ใบที่ลูกค้ารับแต่ลด 100% (มติผู้ใช้ 2026-09-16)
       ยังต้องผลิตของจริง ⇒ ต้องมีบรรทัดจำนวน/ปริมาตรในไฟล์ (ยอดเงินเป็น 0 ไม่กระทบยอดรวมไฟล์) */
    if (!Number(deal.projectValue) && !reportQuotationIdOf(deal)) continue;

    const fallbackQuote = fallbackQuoteByDeal.get(deal.id) || null;
    const reportQuoteId = reportQuotationIdOf(deal);
    const breakdown = forecastBreakdownOfDeal(deal, {
      quotationLines: linesByQuote.get(reportQuoteId) || [],
      valueItems: itemsByDeal.get(deal.id) || [],
      productById,
      productByFg,
      quoteNumber: quoteNumberById.get(reportQuoteId) || null,
      fallbackQuotationLines: fallbackQuote ? linesByQuote.get(fallbackQuote.id) || [] : null,
      fallbackQuoteNumber: fallbackQuote ? fallbackQuote.quoteNumber : null,
    });
    for (const line of breakdown) {
      rows.push({
        ...line,
        month,
        monthBasis,
        /* ⭐ เดือนที่คาดว่าจะปิดการขาย — คนละช่องกับเดือนในกริด (มติผู้ใช้ 2026-09-07)
           ⚠️ **ไม่ใช่ตัวกำหนดช่องในกริด** แม้ดีลจะไม่มีวันที่สิ้นสุด — ยอดแบบนั้นไปกอง
              "ยังไม่ระบุเดือน" · ช่องนี้มีไว้ให้เทียบด้วยตาว่าดีลปิดเดือนไหน ส่งของเดือนไหน */
        expectedCloseMonth: monthKey(deal.expectedCloseDate),
        deliveryMonth: dealDeliveryMonth(deal),
        // สองก้อนของชีตสรุป: ยืนยันแล้ว (Won) / คาดการณ์ (ยังเปิด) · โอกาสปิด (FC%) ให้ฝ่ายผลิตชั่งน้ำหนักเอง
        won: isWonStage(deal.stage),
        probability: deal.probability ?? null,
        dealCode: deal.code,
        dealTitle: deal.title,
        customerName: deal.customerName,
        ownerName: deal.ownerName,
        team: deal.team,
        stage: deal.stage,
      });
    }
  }
  rows.sort((a, b) => String(a.month || '').localeCompare(String(b.month || ''))
    || String(a.dealCode || '').localeCompare(String(b.dealCode || '')));

  // วันไทยเสมอ (ด่าน check:thaitime) — ไฟล์ที่ประทับวันผิดโซนคือไฟล์ที่ชื่อชนกันข้ามวัน
  const today = businessDate();
  /* ระบุปี = กริดมี 12 คอลัมน์เสมอ แม้บางเดือนยังไม่มียอด — ไฟล์ของแต่ละรอบจะได้มี
     คอลัมน์เท่ากัน เอาไปวางทับกันเทียบเดือนต่อเดือนได้ · ไม่ระบุปีค่อยใช้เดือนที่มีจริง */
  /* ขอบเขตของไฟล์ = ขอบเขตที่ระบบให้คนนี้เห็น ไม่ได้คิดใหม่ที่นี่
     (superuser = ทุกทีม · senior_ae = ทีมตัวเอง ตาม salesPlanningViewScope) */
  const scopeLabel = salesPlanningViewScope(user.role) === 'all'
    ? 'ทั้งบริษัท'
    // ไม่มีทีม = ขอบเขตพิสูจน์ไม่ได้ ⇒ เขียนตรง ๆ ดีกว่าโชว์ "ทีม —" ที่อ่านเหมือนทีมชื่อขีด
    /* คนหลายทีมเห็นดีลของทุกทีมที่สังกัด (inSalesViewScope ใช้ชุดทีม) ⇒ หัวไฟล์ต้องบอกครบทุกทีม
       🐞 เดิมเขียนแค่ทีมหลัก ทั้งที่แถวในไฟล์มาจากสองทีม (มติเจ้าของ 30/11/2026) */
    : (userTeams(user).length
      ? `ทีม ${teamListLabel(userTeamsPrimaryFirst(user), (code) => teamNameOf(teamNames, code))}`
      : 'เฉพาะที่มองเห็น (ไม่ระบุทีม)');
  /* คอลัมน์กริด = **เฉพาะเดือนของงวด** บนแกนที่เลือก (ทั้งปี = 12 เดือนเสมอ ให้ไฟล์แต่ละรอบวางเทียบกันได้)
     ดีลเข้าไฟล์ด้วยแกนเดียวกับคอลัมน์ ⇒ แถวที่ลงช่องเดือนได้มีเดือนอยู่ในงวดเสมอ · ไม่ระบุงวด = เดือนที่มีจริง */
  const gridMonths = period ? period.months : monthsInRows(rows);
  /* ยามกันยอดหาย: แถวที่มีเดือนแต่เดือนไม่อยู่ในกริด = ตัวคัดกับตัวลงช่องเพี้ยนกัน (ไม่ควรเกิด — เทสต์สวีปไว้)
     ตัววาดไฟล์ย้ายแถวแบบนี้ไปกอง "ยังไม่ระบุ…" ให้ยอดไม่หาย · ที่นี่ส่งเสียงให้รู้ว่ามีของหลุด */
  const strayRows = rows.filter((row) => isScheduledRow(row) && !gridMonths.includes(row.month));
  if (strayRows.length) {
    console.warn(`[forecast-report] ${strayRows.length} บรรทัดมีเดือนนอกงวด (แกน ${axis}) — ย้ายไปกองท้ายกริด`,
      [...new Set(strayRows.map((row) => row.dealCode))].slice(0, 20).join(', '));
  }
  const buffer = await buildForecastReportBuffer(rows, {
    year,
    periodLabel: period ? reportPeriodLabel(period) : null,
    axis,
    scopeLabel,
    months: gridMonths,
    categoryNames,
    teamNames,
    generatedAt: today,
    by: user.name || user.id || null,
  });
  return new Response(buffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': forecastReportDisposition(`${forecastPeriodSpan(period) || 'all'}${axis === 'delivery' ? '-delivery' : ''}`, today, scopeLabel),
      'Cache-Control': 'no-store',
    },
  });
});
