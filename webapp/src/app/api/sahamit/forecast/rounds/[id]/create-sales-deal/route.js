import { genId } from '@/lib/id';
import { recordAudit } from '@/lib/audit';
import { canEditSalesPlanning, forecastAmount, isClosedStage, monthKey, toMoney } from '@/lib/salesPlanning';
import { getSahamitContext, sahamitError, indexByFgCode, loadSahamitProducts, sahamitDealTitle } from '@/lib/sahamit/server';
import { customerSnapshotName } from '@/lib/master/customerName';
import { isSahamitDealOwner, SAHAMIT_DEAL_TEAM } from '@/lib/sahamit/dealOwner';
import { deliveryBeforePo, fcCloseMonth, fcDealDates, lastDayOfMonth } from '@/lib/sahamit/dealDates';
import { sahamitFcProductGaps, sahamitFcValueItem } from '@/lib/sahamit/fcDealValue';
import { insertRowWithEntityCode } from '@/lib/entityCode';
import { resolveDealPeople } from '@/lib/sales/dealPeople';
import { prepareDealValueItems, saveDealValueItems } from '@/lib/sales/dealValueItemsRepo';
import { buildDealTimelineRows } from '@/lib/sales/dealTimelineGen';
import { businessDate } from '@/lib/businessDate';

export const dynamic = 'force-dynamic';

async function loadRound(supabase, customerId, id) {
  const { data: round, error } = await supabase
    .from('sahamit_forecast_rounds')
    .select('*')
    .eq('id', id)
    .eq('customerId', customerId)
    .maybeSingle();
  if (error) throw error;
  if (!round) return null;

  const { data: lines, error: lineError } = await supabase
    .from('sahamit_forecast_lines')
    .select('*')
    .eq('roundId', id)
    .eq('customerId', customerId);
  if (lineError) throw lineError;
  return { ...round, lines: lines || [] };
}

// สร้างดีล "1 forecast line = 1 ดีล" (line = สินค้า×เดือน) จากรายการที่เลือก.
// เจ้าของดีล = AE / Senior AE ทีม KA ที่เลือกจาก dropdown เท่านั้น. เลือกหลาย line →
// สร้างหลายดีล (ดีลละ line, junction 1 แถว/ดีล).
//
// ⭐ มติเจ้าของ 03/12/2026 ("ปุ่มนั้นสร้างดีลมาแล้วข้อมูลไม่ครบ" → "แก้ปุ่มก่อน") — ดีลที่ปุ่มนี้สร้าง
//    ต้องครบเท่าดีลที่ AE กรอกฟอร์มเอง (POST /api/sales-planning/deals):
//    รหัส DL- (ตัวออกเลขกลาง) · หมวด + แถวมูลค่า · AC + AE Supervisor · ไทม์ไลน์ · วันเริ่ม/สิ้นสุด/วันคาดปิด
//    ⇒ เปิดฟอร์มแก้ดีลแล้วบันทึกได้ทันที ไม่โดน "กรุณากรอก …" (missingDealFieldKeys)
// ⭐ เดือนปิดยอด **คิดรายบรรทัด** = เดือนรับของ − 2 · ผ่านไปแล้ว = เดือนนี้ (fcCloseMonth)
//    — เดิมโมดัลให้เลือก "เดือนคาดได้รับ PO" เดือนเดียวทั้งชุด · `body.forecastMonth` ไม่ถูกอ่านแล้ว
export async function POST(request, { params }) {
  const ctx = await getSahamitContext();
  if (!ctx.ok) return sahamitError(ctx);
  const { supabase, customerId, customer, user } = ctx;
  if (!canEditSalesPlanning(user)) return Response.json({ error: 'forbidden' }, { status: 403 });

  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const currentMonth = businessDate().slice(0, 7);

  // เจ้าของดีลต้องเป็นคนถือดีลได้ (AE / Senior AE) ทีม KA เท่านั้น — ตรวจจาก app_metadata ฝั่ง server
  if (!body.ownerId) return Response.json({ error: 'ต้องเลือกผู้ดูแล (AE)' }, { status: 400 });
  const { data: ownerRes, error: ownerErr } = await supabase.auth.admin.getUserById(String(body.ownerId));
  const owner = ownerRes?.user;
  if (ownerErr || !owner) return Response.json({ error: 'ไม่พบผู้ใช้ AE ที่เลือก' }, { status: 400 });
  // อยู่ KA เป็นทีมรองก็ถือดีลสหมิตรได้ — ด่านนี้ถามว่า "อยู่ KA ไหม" ไม่ใช่ "KA เป็นทีมหลักไหม"
  // ด่านตัวเดียวกับดรอปดาวน์บนจอ (lib/sahamit/dealOwner.js) — เดิมเทียบ `role !== 'ae'` ทำให้ Senior AE ตกหล่น
  if (!isSahamitDealOwner(owner.app_metadata)) {
    return Response.json({ error: 'ผู้ดูแลต้องเป็น AE หรือ Senior AE ทีม KA เท่านั้น' }, { status: 400 });
  }
  const ownerId = owner.id;
  const ownerName = owner.user_metadata?.name || owner.email || null;
  const ownerTeam = SAHAMIT_DEAL_TEAM; // บังคับจากเงื่อนไขข้างบนแล้ว

  // AC ผู้ประสานงาน + AE Supervisor — ตัวตรวจชุดเดียวกับฟอร์มดีล (สาย AC ทีมทับ KA · หัวหน้าฝ่ายขาย) · บังคับทั้งคู่
  const people = await resolveDealPeople(supabase, { body, team: ownerTeam, required: true });
  if (!people.ok) return Response.json({ error: people.error }, { status: 400 });

  // เลือกได้ 2 แบบ: lineIds (ราย line, แม่นสุด) หรือ fgCodes (ทุกเดือนของสินค้านั้น)
  const lineIds = new Set((Array.isArray(body.lineIds) ? body.lineIds : []).map((v) => String(v || '')).filter(Boolean));
  const fgCodesSel = new Set(
    (Array.isArray(body.fgCodes) ? body.fgCodes : [])
      .map((fg) => String(fg || '').trim().toLowerCase())
      .filter(Boolean),
  );
  if (!lineIds.size && !fgCodesSel.size) return Response.json({ error: 'ยังไม่ได้เลือกรายการ' }, { status: 400 });

  const round = await loadRound(supabase, customerId, id);
  if (!round) return Response.json({ error: 'ไม่พบรอบ FC นี้' }, { status: 404 });

  const products = await loadSahamitProducts(supabase, customerId);
  const productIndex = indexByFgCode(products);

  const picked = (round.lines || []).filter((line) => {
    if (Number(line.qty || 0) <= 0) return false;
    return lineIds.size
      ? lineIds.has(String(line.id))
      : fgCodesSel.has(String(line.fgCode || '').trim().toLowerCase());
  });
  if (!picked.length) return Response.json({ error: 'รายการที่เลือกไม่มีจำนวนที่ผูกได้' }, { status: 400 });

  // เดือนปิดรายบรรทัด · วันเริ่ม = สิ้นเดือนปิด (วันคาดได้ PO) · วันสิ้นสุด = สิ้นเดือนรับของ
  // เดือนรับของผ่านไปแล้ว ⇒ เดือนปิดถูกดันมาเดือนนี้ ⇒ วันเริ่มเลยวันสิ้นสุด ⇒ ตีกลับทั้งคำขอพร้อมบอกรายการ
  // (ไม่ข้ามเงียบ ๆ แล้วสร้างแค่บางใบ)
  const closeMonthOf = (line) => fcCloseMonth({ demandMonth: line.month, currentMonth });
  const earlyLines = picked.filter((line) => deliveryBeforePo({ poMonth: closeMonthOf(line), demandMonth: line.month }));
  if (earlyLines.length) {
    const named = earlyLines.map((line) => `${line.fgCode} (${monthKey(line.month)})`).join(', ');
    return Response.json({
      error: `เดือนรับของผ่านไปแล้ว (ก่อน ${currentMonth}): ${named} — เอารายการนั้นออก`,
    }, { status: 400 });
  }

  // ทะเบียนสินค้าต้องมีหมวด + ราคาผลิต ไม่งั้นแถวมูลค่าของดีลเกิดไม่ได้ — ตีกลับทั้งคำขอก่อนเขียนอะไร
  const productOf = (line) => productIndex.get(String(line.fgCode || '').trim().toLowerCase());
  const gapLines = picked
    .map((line) => ({ line, gaps: sahamitFcProductGaps(productOf(line)) }))
    .filter((row) => row.gaps.length);
  if (gapLines.length) {
    const named = gapLines.map(({ line, gaps }) => `${line.fgCode} (${gaps.join(' · ')})`).join(', ');
    return Response.json({ error: `ข้อมูลทะเบียนสินค้าไม่ครบ: ${named} — แก้ที่ทะเบียนสินค้าก่อน` }, { status: 400 });
  }

  // กันซ้ำ: forecast line ที่เคยสร้างดีลไปแล้ว (ดีลยังไม่ถูกยกเลิก) จะไม่สร้างดีลซ้ำอีก.
  // ใช้ junction (sales_deal_forecast_lines.forecastLineId) เป็นกุญแจกันซ้ำ.
  const pickedLineIds = picked.map((line) => String(line.id));
  const { data: existingLinks, error: existingLinksError } = await supabase
    .from('sales_deal_forecast_lines')
    .select('forecastLineId, dealId')
    .eq('customerId', customerId)
    .in('forecastLineId', pickedLineIds);
  if (existingLinksError) return Response.json({ error: existingLinksError.message }, { status: 500 });
  const blockedLineIds = new Set();
  if (existingLinks?.length) {
    const linkDealIds = [...new Set(existingLinks.map((l) => l.dealId).filter(Boolean))];
    const { data: linkDeals } = await supabase
      .from('sales_deals').select('id, stage').in('id', linkDealIds.length ? linkDealIds : ['__none__']);
    const activeDealIds = new Set((linkDeals || []).filter((d) => d.stage !== 'lost').map((d) => d.id));
    for (const l of existingLinks) if (activeDealIds.has(l.dealId)) blockedLineIds.add(String(l.forecastLineId));
  }
  const toCreate = picked.filter((line) => !blockedLineIds.has(String(line.id)));
  const skipped = picked.length - toCreate.length;
  if (!toCreate.length) {
    return Response.json({ error: 'รายการที่เลือกถูกสร้างเป็นดีลไปแล้วทั้งหมด', skipped, count: 0 }, { status: 409 });
  }

  // แถวมูลค่าตรวจผ่านตัวกลางตัวเดียวกับฟอร์มดีล (หมวดต้องยังเปิดใช้) — ครบทุกใบก่อน insert ใบแรก
  const preparedByLine = new Map();
  for (const line of toCreate) {
    const prepared = await prepareDealValueItems([sahamitFcValueItem(productOf(line), Number(line.qty || 0))]);
    if (prepared.error) return Response.json({ error: `${line.fgCode} (${monthKey(line.month)}): ${prepared.error}` }, { status: 400 });
    preparedByLine.set(String(line.id), prepared);
  }

  const now = new Date().toISOString();
  const created = [];
  const warnings = [];
  // ล้มกลางทาง = ถอยทุกใบที่เพิ่งสร้าง · ไทม์ไลน์ลอยของดีล (projectId ว่าง) ลบเองก่อน · แถวมูลค่า/ตารางเชื่อม cascade ตามดีล
  // ถอยไม่สำเร็จ = มีดีลค้างครึ่งทาง — log ไว้ให้ตามเก็บ (คำขอตอบ error อยู่แล้ว ไม่ซ้อนอีกชั้น)
  const rollback = async (ids) => {
    if (!ids.length) return;
    const { error: tasksError } = await supabase.from('project_tasks').delete().in('dealId', ids).is('projectId', null);
    if (tasksError) console.error(`[sahamit create-sales-deal] ถอยไทม์ไลน์ไม่สำเร็จ ${ids.join(',')}:`, tasksError.message);
    const { error: dealsError } = await supabase.from('sales_deals').delete().in('id', ids);
    if (dealsError) console.error(`[sahamit create-sales-deal] ถอยดีลไม่สำเร็จ ${ids.join(',')}:`, dealsError.message);
  };

  // 1 line = 1 ดีล — วนสร้างทีละ line (พร้อม rollback ถ้าพลาดกลางทาง)
  for (const line of toCreate) {
    const product = productOf(line);
    const prepared = preparedByLine.get(String(line.id));
    const qty = Number(line.qty || 0);
    const productName = line.productName || product?.name || line.fgCode;
    const demandMonth = monthKey(line.month);
    const forecastMonth = closeMonthOf(line);
    const { startDate, endDate } = fcDealDates({ poMonth: forecastMonth, demandMonth });

    // มติ 2026-10-15 — เดือนส่งของท้ายชื่อ: สินค้าเดียวกันคนละเดือนต้องแยกชื่อกันได้
    const title = sahamitDealTitle(product, productName, { month: demandMonth });

    const dealRow = {
      id: genId('DEAL'),
      customerId: customer.id,
      // สำเนาชื่อ = กติกาสองภาษา (ไทยก่อน ไม่มีค่อยตกอังกฤษ) — อ่าน .name ตรง ๆ เคยประทับ null
      customerName: customerSnapshotName(customer),
      title,
      stage: 'qualified',
      // ยอดรวม = ผลบวกแถวมูลค่า (ทางเดียวกับฟอร์มดีล) — แถวเดียว = จำนวน × ราคาผลิต
      projectValue: prepared.projectValue,
      // mig 0337 — ดีลสหมิตรเกิดจาก FC ที่สหมิตรส่งมา = ยอดที่คนกรอก (manual)
      forecastManualValue: prepared.projectValue,
      probability: 80,
      forecastMonth,
      expectedCloseDate: lastDayOfMonth(forecastMonth),
      // มติ 2026-10-15: วันเริ่ม = วันคาดได้ PO · วันสิ้นสุด = สิ้นเดือนส่งของใน FC (lib/sahamit/dealDates)
      startDate,
      endDate,
      confirmedAt: null,
      lostReason: null,
      notes: `สร้างจาก FC สหมิตร รอบ #${round.roundNo} · ${line.fgCode} (${line.month})`,
      ownerId,
      ownerName,
      team: ownerTeam,
      dealType: 'RE-ORDER',
      // สายสหมิตร = ของที่ออกจากโรงงาน ไม่มีงานหน้างาน ⇒ สายสินค้าเสมอ (mig 0275)
      line: 'PRODUCT',
      // หมวดของดีล = หมวดของแถวมูลค่า (แม่แบบไทม์ไลน์กรองขั้นตามหมวดนี้ · รายงาน FC รายหมวด)
      categoryCode: prepared.categoryCode,
      ...people.patch,
      metadata: {
        source: 'sahamit-forecast',
        projectType: 'RE-ORDER',
        sahamitForecastRoundId: round.id,
        sahamitForecastRoundNo: round.roundNo,
        fgCodes: [line.fgCode],
        productNames: [productName],
        forecastQty: qty,
        demandMonth,
        fcReceivedDate: round.receivedDate || null,
        ownerName,
        syncedAt: now,
      },
    };

    // รหัส DL- ออกพร้อม insert ในทรานแซกชันเดียว (mig 0240) — ตัวเดียวกับฟอร์มดีล
    // 🐞 เดิม insert ตรง ⇒ `code` เป็น null ถาวร ค้นดีลด้วยรหัสไม่เจอ (docs/sahamit-rework-scope.md §3 ข้อ 2)
    const { data: deal, error: dealError } = await insertRowWithEntityCode(supabase, 'DL', dealRow);
    if (dealError || !deal) {
      await rollback(created.map((d) => d.id));
      return Response.json({ error: dealError?.message || 'สร้างดีลไม่สำเร็จ' }, { status: 500 });
    }

    const { error: linkError } = await supabase.from('sales_deal_forecast_lines').insert({
      id: genId('SDF'),
      dealId: deal.id,
      forecastLineId: line.id,
      customerId: customer.id,
      fgCode: line.fgCode,
      demandMonth,
      qtyAllocated: qty,
      createdById: user.id || null,
      createdByName: user.name || null,
    });
    if (linkError) {
      await rollback([...created.map((d) => d.id), deal.id]);
      return Response.json({ error: `ผูกรายการ FC เข้าโครงการไม่สำเร็จ: ${linkError.message}` }, { status: 500 });
    }

    // แถวมูลค่า — ล้ม = ถอยทั้งชุด (ดีลไม่มีแถวมูลค่า = กลับไปเป็นดีลไม่ครบแบบเดิม) · กดใหม่ได้ผลเดิม
    const { error: itemsError } = await saveDealValueItems(supabase, deal.id, prepared.items);
    if (itemsError) {
      await rollback([...created.map((d) => d.id), deal.id]);
      return Response.json({ error: `บันทึกรายการมูลค่าของดีลไม่สำเร็จ: ${itemsError}` }, { status: 500 });
    }

    // ไทม์ไลน์เกิดพร้อมดีล (มติผู้ใช้ 2026-08-08) — แกนกลางเดียวกับฟอร์มดีล · gen ไม่ได้ = เตือน ไม่ล้ม (กติกาเดียวกับฟอร์ม)
    try {
      const { rows: timelineRows, genType } = await buildDealTimelineRows(supabase, deal);
      if (!timelineRows.length) {
        warnings.push(`${deal.code || deal.id}: Workflow Template ${genType} ไม่มีขั้นตอนที่ตรงกับหมวด ${prepared.categoryCode} — ยังไม่มีไทม์ไลน์`);
      } else {
        const { error: timelineError } = await supabase.from('project_tasks').insert(timelineRows);
        if (timelineError) warnings.push(`${deal.code || deal.id}: สร้างไทม์ไลน์ไม่สำเร็จ: ${timelineError.message}`);
      }
    } catch (timelineErr) {
      warnings.push(`${deal.code || deal.id}: สร้างไทม์ไลน์ไม่สำเร็จ: ${timelineErr.message}`);
    }

    await supabase.from('sales_deal_stage_history').insert({
      id: genId('DSH'), dealId: deal.id, fromStage: null, toStage: deal.stage,
      changedBy: user.id || null, changedByName: user.name || null,
    });
    await supabase.from('sales_deal_forecasts').insert({
      id: genId('DFC'), dealId: deal.id, forecastMonth,
      forecastAmount: forecastAmount(deal), probability: deal.probability,
      source: 'sahamit-forecast', createdBy: user.id || null, createdByName: user.name || null,
    });
    created.push(deal);
  }

  // FC อัพเดท → เคลียร์ดีลรอบเก่า: สินค้า (fgCode) ที่เพิ่งสร้างดีลจากรอบนี้ ถ้ามีดีล
  // FC รอบอื่นที่ยังไม่ won ค้างอยู่ ให้ปิดเป็น lost (ธง superseded ใน metadata ไว้กรอง
  // ออกจากรายงาน lost-rate ได้) — FC ล่าสุดจึงเป็นดีลชุดเดียวที่วิ่งต่อในท่อ.
  // ดีลที่ won/in_project หรือผูกโครงการแล้วไม่แตะ.
  const createdFg = new Set(toCreate.map((l) => String(l.fgCode || '').trim().toLowerCase()).filter(Boolean));
  const { data: fcDeals } = await supabase
    .from('sales_deals').select('*')
    .eq('customerId', customer.id)
    .eq('metadata->>source', 'sahamit-forecast');
  const superseded = [];
  for (const d of fcDeals || []) {
    if (isClosedStage(d.stage) || d.projectId) continue;
    if (d.metadata?.sahamitForecastRoundId === round.id) continue; // ดีลรอบนี้เอง (รวมที่เพิ่งสร้าง)
    const fgs = (d.metadata?.fgCodes || []).map((fg) => String(fg || '').trim().toLowerCase());
    if (!fgs.some((fg) => createdFg.has(fg))) continue;
    const { data: closed, error: closeErr } = await supabase
      .from('sales_deals')
      .update({
        stage: 'lost',
        lostReason: `FC สหมิตรอัพเดท — แทนที่ด้วยดีลรอบ #${round.roundNo}`,
        metadata: {
          ...(d.metadata || {}),
          sahamitSupersededByRoundId: round.id,
          sahamitSupersededByRoundNo: round.roundNo,
          sahamitSupersededAt: now,
        },
        updatedAt: now,
      })
      .eq('id', d.id).select().single();
    if (closeErr || !closed) continue;
    await supabase.from('sales_deal_stage_history').insert({
      id: genId('DSH'), dealId: d.id, fromStage: d.stage, toStage: 'lost',
      changedBy: user.id || null, changedByName: user.name || null,
    });
    superseded.push(closed);
  }

  await recordAudit({
    user,
    action: 'create',
    entityType: 'sales_deal',
    entityId: created[0]?.id || round.id,
    after: {
      count: created.length, ownerName, skipped, superseded: superseded.length,
      closeMonths: [...new Set(created.map((d) => d.forecastMonth))].sort(),
      acOwnerName: people.patch.acOwnerName, aeSupervisorName: people.patch.aeSupervisorName,
      warnings: warnings.length,
    },
    summary: `create ${created.length} sales deal(s) from Sahamit FC #${round.roundNo} (1 line = 1 deal, AE ${ownerName}${skipped ? `, ข้ามซ้ำ ${skipped}` : ''}${superseded.length ? `, เคลียร์ดีลรอบเก่า ${superseded.length}` : ''})`,
    request,
  });

  return Response.json({ deals: created, count: created.length, skipped, superseded: superseded.length, warnings });
}
