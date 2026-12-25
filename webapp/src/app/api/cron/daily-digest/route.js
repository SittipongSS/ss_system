import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getCurrentUser } from '@/lib/authUser';
import { can, SALES_BELL_ROLES } from '@/lib/permissions';
import { holidaySet } from '@/lib/master/holidays';
import { businessDaysWaiting } from '@/lib/sales/handoffQueue';
import { overdueLeadNotices } from '@/lib/sales/leadNotify';
import { leadActiveFollowUpAt } from '@/lib/sales/leads';
import { overdueSignatureNotices, pendingApprovalContracts, pendingApprovalNotices } from '@/lib/sales/contractNotify';
import { externalDocReadyIds } from '@/lib/sales/contractExternalDocs';
import { fetchAllResult } from '@/lib/supabaseFetchAll';
import { notifyUsers } from '@/lib/notifications';
import { businessDayKey } from '@/lib/datePeriods';
import { loadUserDirectory } from '@/lib/usersRepo';
import { businessDate } from '@/lib/businessDate';
import { loadInstallmentRequests } from '@/lib/sales/installmentRequestsStore';
import { fetchInChunks } from '@/lib/supabaseInChunks';
import { addDays } from '@/lib/sales/paymentCoverage';
import { BILLING_REMIND_DAYS, DUE_REMIND_DAYS } from '@/lib/sales/billingRule';
import {
  BILLING_CUTOFF_LOOKAHEAD_DAYS, BILLING_CUTOFF_LOOKBACK_DAYS, billingCutoffNotices, billingDueNotices, calendarMissingNotices,
  dueSoonNotices, overdueNotices,
} from '@/lib/sales/billingDueNotify';
import { DUE_BELL_LOOKBACK_DAYS, dueBellFresh } from '@/lib/dueState';
import { REQUEST_OPEN_STATUSES } from '@/lib/requests/statuses';
import { attachReworkRows } from '@/lib/requests/reworkRows';
import { requestOverdueNotices } from '@/lib/requests/dueBell';
import { taskOverdueNotices } from '@/lib/pm/taskDueBell';
import { enrichedRenewalRows, loadRenewalContext, rowsOf as renewalRowsOf } from '@/lib/service/renewalContext';
import { sendRenewalNotices } from '@/lib/service/renewalNotify';
import { refillNotices, visitOverdueNotices } from '@/lib/service/serviceDueBells';
import { loadSites } from '@/lib/service/sitesRepo';
import { assetsForSites, siteScheduleContext, sitesForVisits } from '@/lib/service/visitsRepo';
import { QUOTE_AWAITING_STATUS, quoteValidityNotices } from '@/lib/sales/quoteValidityBell';
import { CERTIFICATE_DOC_TYPE, certificateExpiredNotices, latestCertificate } from '@/lib/master/certificateBell';
import { billingV4SchemaError } from '@/lib/sales/billingPolicySchema';
import { SAHAMIT_AR_CODE } from '@/lib/sahamit/server';
import { SYSTEM_STOPPED } from '@/lib/systemStop';

export const dynamic = 'force-dynamic';
/* ⚠️ 120 (เดิม 60) — งวด 3 วันกำหนด (24/11/2026) เพิ่มสี่เรื่องในรอบเดียว (งวดเลยกำหนด · คำร้อง · งาน · ต่อรอบบริการ ซึ่งโหลด
   ไซต์/โซน/รอบขายทั้งระบบ) · ทุกเรื่องวิ่งต่อกัน — หมดเวลากลางทาง = เรื่องที่เหลือเงียบทั้งเช้า */
/* 60 → 120 (งวด 3: ไซต์/โซน/รอบขายทั้งระบบ) → 180 (งวด 4: เครื่อง + นัดเติมของทุกไซต์ · ใบเสนอราคา · หนังสือรับรอง) */
export const maxDuration = 180;

// GET /api/cron/daily-digest — ทวงงานค้างเข้ากล่องแจ้งเตือน **รายคน**
// งวด 3 วันกำหนด (24/11/2026) เพิ่มอีกสี่: งวดชำระเลยกำหนด · คำร้องเลยวันรับปาก · งานเลยกำหนด · รอบบริการใกล้หมด/หมดแล้ว
// (ย้ายจากตอนเปิดทะเบียน) · เดิมมีเจ็ดเรื่อง: ลีดค้างเกิน SLA · สัญญาค้างรอลงนามเกินเกณฑ์ · สัญญารอ AE Sup อนุมัติ
// · งวดชำระถึงรอบวางบิล (กำหนดวางบิล · mig 0389) · งวดใกล้ครบกำหนดชำระ (รุ่นสี่ · system-design §6 ช่วง 4a)
// · เช้าวันตัดรอบของลูกค้า + ขอปฏิทินปีหน้า (v5 ปฏิทินรายปี · มติเจ้าของ 29/09)
// เรียกโดย Vercel Cron (08:30 ไทย จ-ศ, ดู webapp/vercel.json) ด้วย Authorization:
// Bearer CRON_SECRET หรือ admin เปิดเองจากเบราว์เซอร์เพื่อทดสอบ
//
// 🪦 **เดิมชื่อ "สรุปประจำวัน" เพราะส่งการ์ด 4 ใบเข้า Google Chat** (งานค้างอนุมัติ ·
// ลีดค้างคิว · งานโครงการใกล้ครบกำหนด · รอยต่อเอกสารค้าง) · ท่อ Chat ถูกถอดออกทั้งระบบ
// 2026-08-12 (มติผู้ใช้: ใช้กระดิ่ง + ป้ายตัวเลขพอ) ⇒ **สามใบที่ไม่มีคู่ในกล่องแจ้งเตือน
// หายไปด้วย** เหลือแต่การทวงลีดซึ่งถึงตัวคนที่ต้องลงมือโดยตรงอยู่แล้ว
// ⚠️ ชื่อ path คงเดิมเพราะผูกกับ `crons` ใน vercel.json — เปลี่ยนชื่อ = ต้องแก้สองที่
// ให้ตรงกัน แล้ว cron เงียบทันทีถ้าพลาด (บทเรียน 401 ที่เพิ่งเจอ)

/* ทวงลีดที่เลย SLA เข้ากล่องแจ้งเตือนรายคน — หนึ่งคนได้เด้งเดียวต่อวัน
   กติกา "ใครค้างอะไร" อยู่ที่ `overdueLeadNotices` (lib/sales/leadNotify.js) ที่นี่แค่
   ดึงข้อมูลกับยิง · ยิงซ้ำวันเดียวกันไม่เกิดแถวซ้ำ (dedupeKey ต่อคนต่อวัน) */
async function notifyOverdueLeads(supabase) {
  const { data, error } = await supabase
    .from('sales_leads')
    .select('id, contactName, status, team, assigneeId, createdAt, screenedAt, assignedAt, followUpAt')
    // ⭐ `contacted` เข้ามาพร้อม mig 0289 — สถานะนี้เคยไม่มีนาฬิกาเลย ลีดที่ติดต่อแล้ว
    // จึงเงียบหายไปจากการทวงทั้งหมด · นับจาก `followUpAt` (วันที่ AE รับปากลูกค้าไว้)
    // ⭐ `meeting` (23/11/2026) — ใบนัดแล้วที่เลยวันติดตามหลังประชุม แดงบนจอแต่ไม่เคยถูกทวง
    .in('status', ['new', 'screened', 'assigned', 'contacted', 'meeting']);
  if (error) return { sent: 0, error: error.message };
  if (!data?.length) return { sent: 0, reason: 'ไม่มีลีดค้าง' };

  const [holidays, directory] = await Promise.all([
    holidaySet().catch(() => new Set()),
    loadUserDirectory(supabase).catch(() => new Map()),
  ]);
  const now = new Date().toISOString();
  // ⚠️ ก๊อปที่ 2 ของ 3 — ต้องตรงกับ SINCE_OF ใน lib/sales/leadNotify.js เป๊ะ
  // (อีกตัวอยู่ที่ lib/sales/leadDigest.js) · `contacted` คืน null ได้ ตัวกรองฝั่ง
  // overdueLeadNotices ตัดใบพวกนั้นออกเอง
  const sinceOf = {
    new: (l) => l.createdAt,
    screened: (l) => l.screenedAt || l.createdAt,
    assigned: (l) => l.assignedAt || l.createdAt,
    contacted: (l) => l.followUpAt || null,
    meeting: (l) => leadActiveFollowUpAt(l),
  };
  const notices = overdueLeadNotices(data, {
    directory,
    ageOf: (lead) => businessDaysWaiting(sinceOf[lead.status]?.(lead), now, holidays),
    dayKey: businessDayKey(now),
  });
  if (!notices.length) return { sent: 0, reason: 'ไม่มีลีดเลย SLA' };

  let sent = 0;
  for (const notice of notices) {
    const result = await notifyUsers(supabase, {
      userIds: notice.userIds,
      entityType: 'lead',
      entityId: notice.entityId,
      kind: 'lead_overdue',
      title: notice.title,
      body: notice.body,
      dedupeKey: notice.dedupeKey,
      // สรุปหลายใบ → พาไปที่ *คิว* ไม่ใช่ใบใดใบหนึ่ง (การ์ด "ค้างคิว" อยู่บนหน้านั้นแล้ว)
      href: '/sa/leads',
      actorName: 'สรุปประจำวัน',
    });
    sent += result.sent || 0;
  }
  return { sent, notices: notices.length };
}

/* ทวงสัญญาที่ค้างขั้น "รอลงนาม" เกินเกณฑ์ — หนึ่งคนได้เด้งเดียวต่อวันเหมือนกัน
   กติกา "ใบไหนสาย ใครต้องรู้" อยู่ที่ `overdueSignatureNotices` (lib/sales/contractNotify.js)

   ⚠️ **ต้องอยู่ที่ cron ไม่ใช่ตอนเปิดทะเบียน** — ทะเบียนสัญญากรองตามขอบเขตของคนเปิด
      ⇒ กวาดตอนนั้นจะทวงได้เฉพาะคนที่เปิดหน้าอยู่ ซึ่งคือคนที่ไม่ต้องทวง · ที่นี่ใช้
      สิทธิ์ admin จึงเห็นทุกใบทุกทีม */
async function notifyOverdueContracts(supabase) {
  const { data, error } = await supabase
    .from('sales_contracts')
    .select('id, "contractNo", status, "issuedAt", "ownerId", "createdBy", "customerName"')
    .eq('status', 'awaiting_signature');
  if (error) return { sent: 0, error: error.message };
  if (!data?.length) return { sent: 0, reason: 'ไม่มีใบรอลงนาม' };

  const now = new Date();
  const notices = overdueSignatureNotices(data, { now, dayKey: businessDayKey(now.toISOString()) });
  if (!notices.length) return { sent: 0, reason: 'ไม่มีใบค้างเกินเกณฑ์' };

  let sent = 0;
  for (const notice of notices) {
    const result = await notifyUsers(supabase, {
      userIds: notice.userIds,
      entityType: 'sales_contract',
      entityId: notice.entityId,
      kind: notice.kind,
      title: notice.title,
      body: notice.body,
      dedupeKey: notice.dedupeKey,
      // สรุปหลายใบ → พาไปที่ *คิวของฉัน* ไม่ใช่ใบใดใบหนึ่ง (ตัวกรอง ?waiting=1 มีอยู่แล้ว)
      href: '/sa/contracts?waiting=1',
      actorName: 'สรุปประจำวัน',
    });
    sent += result.sent || 0;
  }
  return { sent, notices: notices.length };
}

/* ทวง AE Supervisor เรื่องสัญญาที่รอเขากด — เอกสารแทนสัญญาที่แนบแล้ว + ใบรอรับรองการลงนาม
   กติกาอยู่ที่ `pendingApprovalNotices` (lib/sales/contractNotify.js)
   ⭐ ผู้รับคือ AE Supervisor ที่ยังใช้งานอยู่ (`SALES_BELL_ROLES`) · ไม่มีสักคน ค่อยถอยไป admin —
     คนที่กดได้ต้องมีสักคนรู้ ไม่งั้นใบค้างแบบเดิม (ของจริง: ค้าง 12 วัน)
   ⚠️ CD/CM อนุมัติขั้นนี้ได้ (`canApproveExternalContract`) แต่ **ไม่รับกระดิ่ง** — มติ 2026-09-24 ข้อ 6
      เหมือนคิวคัดกรองลีด/FM-SA-04 (เข้าไปดูคิวเอง)
   ⚠️ ไม่ส่งหา admin ตอนมี AE Sup อยู่ — admin กดได้ทุกด่านก็จริง แต่ไม่ใช่เจ้าของขั้นนี้ */
async function notifyPendingContractApprovals(supabase) {
  /* 🔴 `metadata` ต้องมาด้วย (รีวิว 25/09) — เอกสารแทนสัญญาของใบสั่งขายย้อนหลัง (0374) เป็นร่าง external
     ที่มีไฟล์แนบแล้ว แต่เป็นงานของคิวใบสั่งขาย · ขาดคอลัมน์นี้ = `isSubstituteContract` ตอบ false ⇒ AE Sup
     ได้กระดิ่งของใบที่ `?waiting=1` ไม่แสดง (ตัวนับป้ายเลือกคอลัมน์ชุดเดียวกันด้วยเหตุผลเดียวกัน)
     ⚠️ คอมเมนต์อยู่เหนือ `.from()` — check:columns มองหา `.select()` ในระยะ 200 ตัวอักษรหลัง `.from()` */
  const { data, error } = await fetchAllResult(() => supabase
    .from('sales_contracts')
    .select('id, "contractNo", status, source, metadata, "ownerId", "createdBy", "customerName", "createdAt"')
    .in('status', ['draft', 'awaiting_approval'])
    .order('id', { ascending: true }));
  if (error) return { sent: 0, error: error.message };
  const rows = data || [];
  if (!rows.length) return { sent: 0, reason: 'ไม่มีใบรออนุมัติ' };

  /* cron ไม่มีผู้ใช้ ⇒ ต้องเปิด anyViewer ไม่งั้นตัวหาคืนชุดว่างเสมอ (ด่านผู้อนุมัติ)
     🔴 `strict` (รีวิว 25/09) — อ่านไฟล์แนบพังแล้วได้ชุดว่าง = ร่างที่แนบแล้วทุกใบหายจากกระดิ่ง และ cron รายงาน
        "ไม่มีใบรออนุมัติ" ทั้งที่มี (ความเงียบแบบเดียวกับที่ฟีเจอร์นี้เกิดมาแก้) ⇒ โยนให้ GET บันทึกเป็น error แทน */
  const [docReadyIds, directory] = await Promise.all([
    externalDocReadyIds(supabase, rows, null, { anyViewer: true, strict: true }),
    loadUserDirectory(supabase).catch(() => new Map()),
  ]);
  const pending = pendingApprovalContracts(rows, { docReadyIds });
  if (!pending.length) return { sent: 0, reason: 'ไม่มีใบรออนุมัติ' };

  const active = [...directory.values()].filter((u) => u && !u.disabled);
  let approverIds = active.filter((u) => SALES_BELL_ROLES.includes(u.role)).map((u) => u.id);
  if (!approverIds.length) approverIds = active.filter((u) => u.role === 'admin').map((u) => u.id);
  /* ⚠️ มีใบรอแต่ไม่มีผู้รับ ≠ ไม่มีใบรอ — ทะเบียนผู้ใช้อ่านพัง (`loadUserDirectory` หยุดเงียบ ๆ) หรือไม่มีบัญชี
     AE Sup/admin ที่เปิดอยู่เลย ⇒ รายงานเป็น error ให้คนที่เปิด cron เองเห็น */
  if (!approverIds.length) {
    return { sent: 0, pending: pending.length, error: `มีใบรออนุมัติ ${pending.length} ใบ แต่ไม่พบผู้รับกระดิ่ง (AE Supervisor/admin)` };
  }

  const now = new Date();
  const notices = pendingApprovalNotices(rows, {
    docReadyIds, approverIds, dayKey: businessDayKey(now.toISOString()),
  });

  let sent = 0;
  for (const notice of notices) {
    const result = await notifyUsers(supabase, {
      userIds: notice.userIds,
      entityType: 'sales_contract',
      entityId: notice.entityId,
      kind: notice.kind,
      title: notice.title,
      body: notice.body,
      dedupeKey: notice.dedupeKey,
      // ตัวกรอง ?waiting=1 ของทะเบียนใช้เลนผู้รับรองตัวเดียวกับป้ายบนเมนู
      href: '/sa/contracts?waiting=1',
      actorName: 'สรุปประจำวัน',
    });
    sent += result.sent || 0;
  }
  return { sent, notices: notices.length };
}

/* ── วัตถุดิบร่วมของกระดิ่งงวด (วางบิล · ครบกำหนด) — ใบ (+ดีล · QT) · ลูกค้า · คำร้องที่ผูก · ทะเบียนผู้ใช้ ─────────────────
   ⭐ ตัวเดียวของสองเรื่อง — ด่านงวด (`collectibleOf` ใน billingDueNotify.js) ต้องได้วัตถุดิบชุดเดียวกันเป๊ะ ไม่งั้นงวดเดียวกัน
     ผ่านด่านของเรื่องหนึ่งแต่ตกของอีกเรื่อง
   `withRule` = เลือกกติกาของลูกค้ามาด้วย (กระดิ่งครบกำหนดต่อท้าย "ยังไม่มีวันวางบิล" · กระดิ่งวันตัดรอบอ่านรอบจ่าย/ปฏิทิน · v5)
     · กระดิ่งวางบิลไม่อ่านกติกา (มติ 28/09 ข้อ 17)
   @returns `{ ordersById, customersById, requestsById, directory }` หรือ `{ error }` (ข้อความ) */
async function loadBellContext(supabase, rows, { withRule = false } = {}) {
  const orderIds = [...new Set(rows.map((r) => r.salesOrderId).filter(Boolean))];
  /* `ownerId` = เจ้าของใบ ณ ตอนอนุมัติ (mig 0294) · เจ้าของดีลวันนี้ต้องไปอ่านที่ดีล
     `origin` + `quotationId` = วัตถุดิบของด่านงวด (`historicalInstallmentLock` · `pipelineInstallmentLock`) ที่ตัวคัด
     ถามแทนลิสต์สถานะ — ร่าง Rev. ยังเตือน (มติ D3) · ร่างที่ QT ถูกถอด Won ไม่เตือน ⇒ ต้องรู้สถานะของ QT */
  const { data: orders, error: orderError } = await fetchInChunks(orderIds, (chunk) => fetchAllResult(() => supabase
    .from('sales_orders')
    .select('id, "orderNumber", status, origin, "totalAmount", "customerId", "customerName", "ownerId", "dealId", "quotationId"')
    .in('id', chunk)
    .order('id', { ascending: true })));
  if (orderError) return { error: orderError.message };

  const dealIds = [...new Set((orders || []).map((o) => o.dealId).filter(Boolean))];
  const customerIds = [...new Set((orders || []).map((o) => o.customerId).filter(Boolean))];
  const quoteIds = [...new Set((orders || []).map((o) => o.quotationId).filter(Boolean))];
  /* ⚠️ `loadUserDirectory(...).catch` ต้องมาก่อน query ของ supabase ในลิสต์นี้ — ยาม supabaseNeverThrows
     ไล่จาก `supabase.from(` ไปหา `.catch(` ตัวถัดไป · วางไว้ท้ายแล้วยามอ่านว่า builder ถูกต่อ `.catch` */
  const [directory, dealResult, customerResult, quoteResult, requestResult] = await Promise.all([
    loadUserDirectory(supabase).catch(() => new Map()),
    fetchInChunks(dealIds, (chunk) => fetchAllResult(() => supabase
      .from('sales_deals').select('id, "ownerId"').in('id', chunk).order('id', { ascending: true }))),
    /* `arCode` = บรรทัดรองของกระดิ่ง + ตัวตัดลูกค้าสหมิตร (เงินเก็บนอกระบบ · มติ 24/09)
       `name`/`nameEn` = ชื่อสำรองเมื่อสำเนาชื่อบนใบว่าง (ลูกค้าที่มีแต่ชื่ออังกฤษ)
       `billingRule` (กระดิ่งครบกำหนด + วันตัดรอบ) = ต้องวางบิลไหม → คำต่อท้าย "ยังไม่มีวันวางบิล" · รอบจ่าย/ปฏิทิน → เส้นตายของรอบ
       (mig 0389 รันแล้ว — คอลัมน์มีจริง) */
    withRule
      ? fetchInChunks(customerIds, (chunk) => fetchAllResult(() => supabase
        .from('customers').select('id, "arCode", name, "nameEn", "billingRule"').in('id', chunk).order('id', { ascending: true })))
      : fetchInChunks(customerIds, (chunk) => fetchAllResult(() => supabase
        .from('customers').select('id, "arCode", name, "nameEn"').in('id', chunk).order('id', { ascending: true }))),
    // สถานะของ QT = ตัวตัดสิน "ร่างที่ใช้ต่อไม่ได้" ของ `pipelineInstallmentLock` (ไม่มีค่า = ด่านไม่ตัดสิน)
    fetchInChunks(quoteIds, (chunk) => fetchAllResult(() => supabase
      .from('quotations').select('id, status, "quoteNumber"').in('id', chunk).order('id', { ascending: true }))),
    /* "ขอใบวางบิลแล้ว" = มีคำร้องของงวดที่ส่งแล้วและยังไม่ถูกยกเลิก — ยกเลิกคำร้องไม่ล้างลิงก์บนงวด และปุ่มขอใบ
       ผูกงวดตั้งแต่บันทึกร่าง ⇒ ต้องอ่านสถานะคำร้องจริง ไม่ใช่ดูแค่ว่า `billingRequestId` มีค่า
       (กระดิ่งครบกำหนดก็ต้องรู้ — ขอใบแล้วกระดิ่งวางบิลหยุด ⇒ งวดชำระวันวางบิลได้กระดิ่งครบกำหนดแทนการรวม)
       ⭐ หลายคำร้องต่องวด (mig 0413) — ตัวโหลดเดียวกับทุกจอ (ตามงวด ∪ ตามตัวชี้) */
    loadInstallmentRequests(supabase, rows, { select: 'id, status' }),
  ]);
  const failed = dealResult.error || customerResult.error || quoteResult.error || requestResult.error;
  if (failed) return { error: failed.message };

  const dealById = new Map((dealResult.data || []).map((d) => [d.id, d]));
  const quoteById = new Map((quoteResult.data || []).map((q) => [q.id, q]));
  return {
    ordersById: new Map((orders || []).map((o) => [o.id, {
      ...o, deal: dealById.get(o.dealId) || null, quotation: quoteById.get(o.quotationId) || null,
    }])),
    customersById: new Map((customerResult.data || []).map((c) => [c.id, c])),
    requestsById: new Map((requestResult.data || []).map((r) => [String(r.id), r])),
    directory,
  };
}

/* ⭐ เตือน "ครบกำหนดชำระ" 0..DUE_REMIND_DAYS วัน (รุ่นสี่ · system-design §6 ช่วง 4a · รอบกรรมการ 29/09)
   **ทุกงวดที่มีกำหนดชำระ** — มี/ไม่มีวันวางบิล · ขอใบแล้วก็ยังเตือน (ขอใบ ≠ ได้เงิน) · รอเหตุการณ์ = เงียบ
   ฝ่ายขาย = หนึ่งแถวต่องวด (เจ้าของดีล + เจ้าของใบ · ข้ามงวดที่รวมเข้ากระดิ่งวางบิลวันเดียวกันแล้ว) · FN = แถวสรุปวันละแถว
   กติกาทั้งหมดอยู่ที่ `dueSoonNotices` (lib/sales/billingDueNotify.js → `bellsFor`) — ที่นี่แค่ดึงข้อมูลกับยิง
   ⚠️ query กรองที่ `dueDate` (ไม่ใช่ `billingDate`) — งวดเครดิต 30 ที่วางบิลไปแล้วเดือนก่อนต้องยังเจอ · เลือก `billingDate`
      มาด้วยเพื่อให้ตัวคิดตัดสิน "รวมกับกระดิ่งวางบิล" ได้เอง (สองเรื่องยิงคนละ query แต่ตัดสินด้วยตัวคิดตัวเดียว ⇒ ไม่ซ้ำ ไม่หลุด)
   ⚠️ `billingSkip` (ติ๊ก "งวดนี้ไม่ต้องวางบิล" · mig 0393) เลือกได้เมื่อรัน 0393 แล้วเท่านั้น — ก่อนรันถอยไป select ชุดเดิม
      (ฐานตอบ 42703 · `billingV4SchemaError`) · ขาดคอลัมน์นี้ = งวดที่ติ๊กอาจได้คำต่อท้าย "ยังไม่มีวันวางบิล" ซึ่งก่อนรัน 0393 ไม่มีใครติ๊กได้อยู่แล้ว
   ⚠️ admin เปิด route นี้เองจากเบราว์เซอร์ = ยิงจริงถึงคนจริง (ฐาน dev = ฐาน prod) — dedupe กันแค่รอบซ้ำ ไม่กันรอบแรก */
async function notifyDueSoon(supabase) {
  const todayIso = businessDate();
  const until = addDays(todayIso, DUE_REMIND_DAYS);
  let result = await fetchAllResult(() => supabase
    .from('sales_order_installments')
    .select('id, "salesOrderId", seq, label, amount, status, kind, "frozenAt", "refundedAt", "billingDate", "billingEvent", "dueDate", "billingRequestId", "billingSkip"')
    .eq('status', 'pending')
    .not('frozenAt', 'is', null)
    .gte('dueDate', todayIso)
    .lte('dueDate', until)
    .order('id', { ascending: true }));
  if (billingV4SchemaError(result.error)) {
    result = await fetchAllResult(() => supabase
      .from('sales_order_installments')
      .select('id, "salesOrderId", seq, label, amount, status, kind, "frozenAt", "refundedAt", "billingDate", "billingEvent", "dueDate", "billingRequestId"')
      .eq('status', 'pending')
      .not('frozenAt', 'is', null)
      .gte('dueDate', todayIso)
      .lte('dueDate', until)
      .order('id', { ascending: true }));
  }
  // supabase ไม่ throw — ทิ้ง `.error` = "ไม่มีงวดครบกำหนด" ทั้งที่ query พัง (เงียบแบบที่ดูเหมือนปกติ)
  if (result.error) return { sent: 0, error: result.error.message };
  const rows = result.data || [];
  if (!rows.length) return { sent: 0, reason: `ไม่มีงวดครบกำหนดชำระใน ${DUE_REMIND_DAYS} วัน` };

  const context = await loadBellContext(supabase, rows, { withRule: true });
  if (context.error) return { sent: 0, error: context.error };
  const { ordersById, customersById, requestsById, directory } = context;

  const { candidates, sales, fn } = dueSoonNotices(rows, {
    todayIso, ordersById, customersById, requestsById, directory, skipArCodes: [SAHAMIT_AR_CODE],
  });
  if (!candidates.length) return { sent: 0, reason: 'ไม่มีงวดครบกำหนดชำระ (แจ้งชำระแล้ว/รอเหตุการณ์/ใบไม่ต้องเก็บเงิน/ลูกค้านอกระบบ)' };

  let sent = 0;
  // `notifyUsers` กลืน error เอง — ต้องขึ้นเป็น error ของรอบนี้ (เหตุผลเดียวกับกระดิ่งวางบิล)
  let notifyError = null;
  for (const notice of [...sales, fn].filter(Boolean)) {
    const out = await notifyUsers(supabase, { ...notice, actorName: 'สรุปประจำวัน' });
    sent += out.sent || 0;
    if (out.error && !notifyError) notifyError = `${notice.kind}: ${out.error}`;
  }
  const out = {
    sent, candidates: candidates.length, sales: sales.length,
    merged: candidates.filter((c) => c.merged).length, finance: fn ? fn.userIds.length : 0,
  };
  const errors = [];
  if (notifyError) errors.push(`ยิงกระดิ่งไม่สำเร็จ — ${notifyError}`);
  if (!fn) errors.push(`มีงวดครบกำหนดชำระ ${candidates.length} งวด แต่ไม่พบผู้ใช้ฝ่าย FN ที่เปิดอยู่ — กระดิ่งฝั่งบัญชีไม่ถูกส่ง`);
  if (errors.length) out.error = errors.join(' · ');
  return out;
}

/* ── งวด 3 วันกำหนด (มติเจ้าของ 24/11/2026 · docs/due-overdue-system.md §11) — กระดิ่ง "เลยกำหนด" ─────────────────────
   ทุกเรื่องยิงครั้งเดียวต่อ (ของ × วันกำหนด) และไม่ยิงย้อนของที่เลยเกิน `DUE_BELL_LOOKBACK_DAYS` วัน · ตัวตัดสินอยู่ใน lib ของเรื่องนั้น
   ⚠️ admin เปิด route นี้เองจากเบราว์เซอร์ = ยิงจริงถึงคนจริง (ฐาน dev = ฐาน prod) — dedupe กันแค่รอบซ้ำ ไม่กันรอบแรก */

/* ยิงชุด payload แล้วรวมผล — `notifyUsers` กลืน error เอง ต้องขึ้นเป็น error ของรอบนี้ */
async function sendNotices(supabase, notices) {
  let sent = 0;
  let error = null;
  for (const notice of notices) {
    const out = await notifyUsers(supabase, { ...notice, actorName: 'สรุปประจำวัน' });
    sent += out.sent || 0;
    if (out.error && !error) error = `${notice.kind}: ${out.error}`;
  }
  return { sent, error };
}

/* งวดชำระเลยกำหนด → เจ้าของดีล + เจ้าของใบ (รายงวด) · FN แถวสรุปงวดที่เพิ่งเลยเช้านี้ (มติ "ขาย + FN แบบเดิม")
   ⚠️ query กรองหน้าต่าง dueDate [วันนี้ − 7, เมื่อวาน] และไม่เอางวดที่บัญชีรับรองแล้ว — ตัวตัดสินจริงคือ `installmentOverdue`
      (ลูกค้าแจ้งจ่ายแล้ว · งวดรอเหตุการณ์ · งวดร่าง ตกที่ตัวนั้น) ⇒ ต้องเลือก paidOn/frozenAt/billingEvent/billingDate/refundedAt มาครบ */
async function notifyInstallmentOverdue(supabase) {
  const todayIso = businessDate();
  const result = await fetchAllResult(() => supabase
    .from('sales_order_installments')
    .select('id, "salesOrderId", seq, label, amount, status, kind, "frozenAt", "refundedAt", "paidOn", "billingDate", "billingEvent", "dueDate"')
    .neq('status', 'confirmed')
    .not('frozenAt', 'is', null)
    .gte('dueDate', addDays(todayIso, -DUE_BELL_LOOKBACK_DAYS))
    .lt('dueDate', todayIso)
    .order('id', { ascending: true }));
  if (result.error) return { sent: 0, error: result.error.message };
  const rows = result.data || [];
  if (!rows.length) return { sent: 0, reason: `ไม่มีงวดที่เลยกำหนดใน ${DUE_BELL_LOOKBACK_DAYS} วัน` };

  const context = await loadBellContext(supabase, rows);
  if (context.error) return { sent: 0, error: context.error };
  const { ordersById, customersById, directory } = context;
  const { candidates, sales, fn } = overdueNotices(rows, {
    todayIso, ordersById, customersById, directory, skipArCodes: [SAHAMIT_AR_CODE],
  });
  if (!candidates.length) return { sent: 0, reason: 'ไม่มีงวดเลยกำหนด (จ่ายแล้ว/รอเหตุการณ์/ใบไม่ต้องเก็บเงิน/ลูกค้านอกระบบ)' };
  const { sent, error } = await sendNotices(supabase, [...sales, fn].filter(Boolean));
  const out = { sent, candidates: candidates.length, sales: sales.length, fresh: candidates.filter((c) => c.fresh).length };
  const errors = [];
  if (error) errors.push(`ยิงกระดิ่งไม่สำเร็จ — ${error}`);
  if (!fn && candidates.some((c) => c.fresh)) errors.push('มีงวดเพิ่งเลยกำหนด แต่ไม่พบผู้ใช้ฝ่าย FN ที่เปิดอยู่ — กระดิ่งฝั่งบัญชีไม่ถูกส่ง');
  if (errors.length) out.error = errors.join(' · ');
  return out;
}

/* คำร้องเลยวันที่ฝ่ายรับปาก → ผู้ถือใบในฝ่าย (มติ "ผู้ถือใบในฝ่าย") · ตาผู้ขอ/ใบจบ ไม่ยิง (`requestBellDue`)
   ⚠️ ต้องแนบแถวของใบ (`attachReworkRows`) — ตาฝ่าย/ตาผู้ขอตัดสินจากแถว · ใบน้อย (หน้าต่าง 7 วัน) ⇒ `.in()` ไม่โตตามข้อมูล
   ⚠️ หน้าต่างดูสองคอลัมน์ — ใบประเมินพื้นที่นับวันส่งผล (`committedResultDate`) ซึ่งมาหลังวันนัด (`committedDueDate`) */
async function notifyRequestOverdue(supabase) {
  const todayIso = businessDate();
  const result = await fetchAllResult(() => supabase
    .from('dept_requests').select('*')
    .in('status', REQUEST_OPEN_STATUSES)
    .or(['committedDueDate', 'committedResultDate']
      .map((col) => `and(${col}.gte.${addDays(todayIso, -DUE_BELL_LOOKBACK_DAYS)},${col}.lt.${todayIso})`).join(','))
    .order('id', { ascending: true }));
  if (result.error) return { sent: 0, error: result.error.message };
  if (!result.data?.length) return { sent: 0, reason: `ไม่มีคำร้องที่เลยวันรับปากใน ${DUE_BELL_LOOKBACK_DAYS} วัน` };
  const [requests, directory] = await Promise.all([
    attachReworkRows(supabase, result.data),
    loadUserDirectory(supabase).catch(() => new Map()),
  ]);
  // โหลดแถวพัง = ตัดสินตาไม่ได้ (ตัวคัดข้ามใบเหล่านั้นเอง) — ต้องขึ้นเป็น error ของรอบ ไม่ใช่ "ไม่มีคำร้องเลยกำหนด" เงียบ ๆ
  const rowsLost = requests.some((r) => !Array.isArray(r.items));
  const notices = requestOverdueNotices(requests, { todayIso, directory });
  if (rowsLost) {
    const { sent, error } = await sendNotices(supabase, notices);
    return { sent, notices: notices.length, error: ['โหลดแถวของคำร้องไม่สำเร็จ — ข้ามทุกใบที่ตัดสินตาไม่ได้', error].filter(Boolean).join(' · ') };
  }
  if (!notices.length) return { sent: 0, reason: 'ไม่มีคำร้องเลยกำหนดที่เป็นตาฝ่าย (หรือยังไม่มีผู้ถือใบ)' };
  const { sent, error } = await sendNotices(supabase, notices);
  return error ? { sent, notices: notices.length, error } : { sent, notices: notices.length };
}

/* งานเลยกำหนด (เมนูงานของฉัน) → ผู้รับผิดชอบงาน (มติ "ส่งผู้รับผิดชอบงาน") · งานรอคนอื่น/เสร็จแล้ว ไม่ยิง */
async function notifyTaskOverdue(supabase) {
  const todayIso = businessDate();
  const result = await fetchAllResult(() => supabase
    .from('personal_tasks')
    .select('id, title, status, "dueDate", "ownerId", "assigneeId", "proxyBy"')
    // ⚠️ `.neq` ตัดแถว status NULL ทิ้งด้วย (SQL: NULL <> x = NULL) — งานที่ไม่มีสถานะ = ยังไม่เสร็จ
    .or('status.is.null,status.neq.Completed')
    .gte('dueDate', addDays(todayIso, -DUE_BELL_LOOKBACK_DAYS))
    .lt('dueDate', todayIso)
    .order('id', { ascending: true }));
  if (result.error) return { sent: 0, error: result.error.message };
  if (!result.data?.length) return { sent: 0, reason: `ไม่มีงานที่เลยกำหนดใน ${DUE_BELL_LOOKBACK_DAYS} วัน` };
  const directory = await loadUserDirectory(supabase).catch(() => new Map());
  const notices = taskOverdueNotices(result.data, { todayIso, directory });
  if (!notices.length) return { sent: 0, reason: 'ไม่มีงานเลยกำหนดที่อยู่ในมือใคร (รอคนอื่น/ไม่มีผู้รับผิดชอบ)' };
  const { sent, error } = await sendNotices(supabase, notices);
  return error ? { sent, notices: notices.length, error } : { sent, notices: notices.length };
}

/* รอบบริการใกล้หมด/หมดแล้ว → เจ้าของดีลที่ขายรอบนั้น (มติ "ย้ายเข้า cron ไม่ยิงย้อน")
   ⭐ ตัวโหลดเดียวกับทะเบียน (`loadRenewalContext`) แต่ไม่ตัดขอบเขต (`null`) — ทุกไซต์ทุกทีม */
async function notifyRenewals(supabase) {
  const todayIso = businessDate();
  const [ctx, directory] = await Promise.all([
    loadRenewalContext(supabase, null),
    loadUserDirectory(supabase).catch(() => new Map()),
  ]);
  const rows = enrichedRenewalRows(ctx, renewalRowsOf(ctx, todayIso));
  if (!rows.length) return { sent: 0, reason: 'ไม่มีไซต์ที่รอบบริการใกล้หมด/หมดแล้ว' };
  return sendRenewalNotices(supabase, rows, { directory });
}

/* ── งวด 4 วันกำหนด (มติเจ้าของ 24/11/2026 · docs/due-overdue-system.md §12) ───────────────────────────────────────── */

/* นัดค้าง → ช่างหลักของนัด (ไม่มีช่าง/ช่างปิดบัญชี → Planner) · หน้าต่างวันนัด [วันนี้ − 7, เมื่อวาน] · เฉพาะนัดที่ยังเปิด */
async function notifyVisitOverdue(supabase) {
  const todayIso = businessDate();
  const result = await fetchAllResult(() => supabase
    .from('service_visits')
    .select('id, code, status, kind, "scheduledDate", "siteId", "assigneeId"')
    .in('status', ['scheduled', 'in_progress'])
    .gte('scheduledDate', addDays(todayIso, -DUE_BELL_LOOKBACK_DAYS))
    .lt('scheduledDate', todayIso)
    .order('id', { ascending: true }));
  if (result.error) return { sent: 0, error: result.error.message };
  if (!result.data?.length) return { sent: 0, reason: `ไม่มีนัดค้างใน ${DUE_BELL_LOOKBACK_DAYS} วัน` };
  const [sitesById, directory] = await Promise.all([
    sitesForVisits(supabase, result.data),
    loadUserDirectory(supabase).catch(() => new Map()),
  ]);
  const { notices, unrouted } = visitOverdueNotices(result.data, { todayIso, sitesById, directory });
  const { sent, error } = await sendNotices(supabase, notices);
  const out = { sent, notices: notices.length };
  const errors = [];
  if (error) errors.push(`ยิงกระดิ่งไม่สำเร็จ — ${error}`);
  if (unrouted) errors.push(`นัดค้าง ${unrouted} นัดไม่มีช่างและไม่พบ Planner ที่เปิดอยู่ — ไม่มีใครได้กระดิ่ง`);
  if (errors.length) out.error = errors.join(' · ');
  return out;
}

/* น้ำหอมใกล้หมด / น่าจะหมดแล้ว รายไซต์ → Planner · ตัวโหลดชุดเดียวกับ /api/service/sites?withSchedule=1 (จอภาพรวมบริการ) */
async function notifyRefill(supabase) {
  const todayIso = businessDate();
  const sites = await loadSites(supabase, { includeInactive: false, kind: 'customer' });
  if (!sites.length) return { sent: 0, reason: 'ไม่มีไซต์ลูกค้าที่ใช้งานอยู่' };
  const siteIds = sites.map((site) => site.id);
  const [scheduleBySite, assetsBySite, directory] = await Promise.all([
    siteScheduleContext(supabase, siteIds, todayIso),
    assetsForSites(supabase, siteIds),
    loadUserDirectory(supabase).catch(() => new Map()),
  ]);
  const { notices, unrouted } = refillNotices(sites, { todayIso, assetsBySite, scheduleBySite, directory });
  if (!notices.length && !unrouted) return { sent: 0, sites: sites.length, reason: 'ไม่มีไซต์ที่น้ำหอมใกล้หมด/เพิ่งหมดโดยไม่มีนัดรองรับ' };
  const { sent, error } = await sendNotices(supabase, notices);
  const out = { sent, sites: sites.length, notices: notices.length };
  const errors = [];
  if (error) errors.push(`ยิงกระดิ่งไม่สำเร็จ — ${error}`);
  if (unrouted) errors.push(`ไซต์ ${unrouted} แห่งน้ำหอมใกล้หมด/หมดแล้ว แต่ไม่พบ Planner ที่เปิดอยู่`);
  if (errors.length) out.error = errors.join(' · ');
  return out;
}

/* ใบเสนอราคาที่รอลูกค้าตอบเลยวันยืนราคา → เจ้าของดีล · หน้าต่างวันยืนราคา [วันนี้ − 7, เมื่อวาน] */
async function notifyQuoteValidity(supabase) {
  const todayIso = businessDate();
  const result = await fetchAllResult(() => supabase
    .from('quotations')
    .select('id, "quoteNumber", status, "validUntil", "customerName", "totalAmount", "dealId", "createdBy"')
    .eq('status', QUOTE_AWAITING_STATUS)
    .gte('validUntil', addDays(todayIso, -DUE_BELL_LOOKBACK_DAYS))
    .lt('validUntil', todayIso)
    .order('id', { ascending: true }));
  if (result.error) return { sent: 0, error: result.error.message };
  if (!result.data?.length) return { sent: 0, reason: `ไม่มีใบเสนอราคาที่เลยวันยืนราคาใน ${DUE_BELL_LOOKBACK_DAYS} วัน` };
  const dealIds = [...new Set(result.data.map((q) => q.dealId).filter(Boolean))];
  const deals = await fetchInChunks(dealIds, (chunk) => fetchAllResult(() => supabase
    .from('sales_deals').select('id, "ownerId", stage').in('id', chunk).order('id', { ascending: true })));
  const directory = await loadUserDirectory(supabase).catch(() => new Map());
  // ⚠️ อ่านดีลไม่ขึ้น = ตัดสิน "ดีลปิดแล้ว" ไม่ได้ ⇒ ไม่ยิงทั้งรอบ (ยิงใบของดีล Won/Lost = เตือนผิดคน)
  if (deals.error) return { sent: 0, error: `โหลดดีลไม่สำเร็จ — ${deals.error.message}` };
  const dealsById = new Map((deals.data || []).map((deal) => [deal.id, deal]));
  const notices = quoteValidityNotices(result.data, { todayIso, dealsById, directory });
  if (!notices.length) return { sent: 0, reason: 'ไม่มีใบที่ต้องเตือน (ดีลปิดแล้ว/ไม่มีเจ้าของ)' };
  const { sent, error } = await sendNotices(supabase, notices);
  return error ? { sent, notices: notices.length, error } : { sent, notices: notices.length };
}

/* หนังสือรับรองบริษัทเพิ่งหมดอายุ → ฝ่ายขายทีมที่ดูแลลูกค้า · คัดลูกค้าจากไฟล์แนบก่อน แล้วค่อยโหลดเฉพาะลูกค้าที่ถึงคิว */
async function notifyCertificateExpired(supabase) {
  const todayIso = businessDate();
  const result = await fetchAllResult(() => supabase
    .from('attachments')
    .select('id, "entityId", "docType", metadata')
    .eq('entityType', 'customer')
    .eq('docType', CERTIFICATE_DOC_TYPE)
    .order('id', { ascending: true }));
  if (result.error) return { sent: 0, error: result.error.message };
  const attachmentsByCustomer = new Map();
  for (const row of result.data || []) {
    if (!attachmentsByCustomer.has(row.entityId)) attachmentsByCustomer.set(row.entityId, []);
    attachmentsByCustomer.get(row.entityId).push(row);
  }
  const dueIds = [...attachmentsByCustomer.entries()]
    .filter(([, rows]) => {
      const cert = latestCertificate(rows, todayIso);
      return cert && dueBellFresh(cert.expiresAt, todayIso);
    })
    .map(([customerId]) => customerId);
  if (!dueIds.length) return { sent: 0, reason: `ไม่มีหนังสือรับรองที่เพิ่งหมดอายุใน ${DUE_BELL_LOOKBACK_DAYS} วัน` };
  const customers = await fetchInChunks(dueIds, (chunk) => fetchAllResult(() => supabase
    .from('customers').select('id, "arCode", name, "nameEn", team, teams, "isActive"').in('id', chunk).order('id', { ascending: true })));
  const directory = await loadUserDirectory(supabase).catch(() => new Map());
  if (customers.error) return { sent: 0, error: `โหลดลูกค้าไม่สำเร็จ — ${customers.error.message}` };
  const { notices, unrouted } = certificateExpiredNotices(customers.data || [], {
    todayIso, attachmentsByCustomer, directory, skipArCodes: [SAHAMIT_AR_CODE],
  });
  const { sent, error } = await sendNotices(supabase, notices);
  const out = { sent, due: dueIds.length, notices: notices.length };
  const errors = [];
  if (error) errors.push(`ยิงกระดิ่งไม่สำเร็จ — ${error}`);
  if (unrouted) errors.push(`ลูกค้า ${unrouted} รายหนังสือรับรองหมดอายุ แต่ไม่มีฝ่ายขายทีมที่ดูแล (ลูกค้าไม่มีทีม)`);
  if (errors.length) out.error = errors.join(' · ');
  return out;
}

/* ⭐ เตือน "ถึงรอบวางบิล" ก่อนวันวางบิลของงวด 0..BILLING_REMIND_DAYS วัน (กำหนดวางบิล · มติเจ้าของ 25–26/09)
   ฝ่ายขาย = หนึ่งแถวต่องวด (เจ้าของดีล + เจ้าของใบ) · FN = แถวสรุปวันละแถว ทุกคนในฝ่าย (มติรอบสาม ข้อ 5)
   กติกา "งวดไหนต้องเตือน ใครได้ ข้อความว่าอะไร" อยู่ที่ `billingDueNotices` (lib/sales/billingDueNotify.js)
   ที่นี่แค่ดึงข้อมูลกับยิง
   ⚠️ หน้าต่าง 0..N วัน ไม่ใช่ "วันนี้ = วันวางบิล − N" — cron วิ่งแค่ จ–ศ ⇒ จับวันตรงเป๊ะจะหลุดทุกงวดที่วันเตือน
      ตรงเสาร์อาทิตย์ · กันยิงซ้ำด้วย dedupeKey ต่องวดต่อวันวางบิล (FN ต่อคนต่อวัน)
   ⚠️ ต้องอยู่ที่ cron (สิทธิ์ admin เห็นทุกใบทุกทีม) ไม่ใช่กวาดตอนเปิดแผงงวด — กวาดตอนเปิดหน้า = เตือนได้แค่คนที่เปิดอยู่
   🔴 ก่อนรัน mig 0389 คอลัมน์ `billingDate` ยังไม่มี ⇒ query ตอบ 42703 · ต้องรายงานเป็น error
      ไม่ใช่ "ไม่มีงวดถึงรอบ" (supabase ไม่ throw — ทิ้ง `.error` = เงียบแบบที่ดูเหมือนปกติ)
   ⚠️ admin เปิด route นี้เองจากเบราว์เซอร์ = ยิงจริงถึงคนจริง (ฐาน dev = ฐาน prod) — dedupe กันแค่รอบซ้ำ ไม่กันรอบแรก */
async function notifyBillingDue(supabase) {
  const todayIso = businessDate();
  const until = addDays(todayIso, BILLING_REMIND_DAYS);
  /* กรองหน้าต่างวันที่ที่ query เลย (งวดทั้งระบบโต ~150–180 แถว/เดือน) — ตัวตัดสินจริงยังเป็น
     `bellsFor` ของตัวคิด (ผ่าน `billingDueCandidates`) ที่นี่แค่ไม่ลากงวดที่ไม่มีทางถึงรอบมาทั้งตาราง
     · `pending` เท่านั้น: แจ้งชำระแล้ว (reported) = ลูกค้าจ่ายแล้ว รอบัญชีตรวจ ไม่มีอะไรให้วางบิล
     · `frozenAt` ต้องมี: งวดร่างยอดยังเดินตามแผน QT (ทะเบียนการชำระก็ไม่แสดง)
     · `dueDate` (รุ่นสี่) = วันวางบิลตรงกับกำหนดชำระ ⇒ หัวข้อต่อ "ครบกำหนดชำระวันเดียวกัน" (กระดิ่งครบกำหนดของงวดนี้ถูกรวมไว้) */
  const { data: installments, error } = await fetchAllResult(() => supabase
    .from('sales_order_installments')
    .select('id, "salesOrderId", seq, label, amount, status, kind, "frozenAt", "refundedAt", "billingDate", "dueDate", "billingRequestId"')
    .eq('status', 'pending')
    .not('frozenAt', 'is', null)
    .gte('billingDate', todayIso)
    .lte('billingDate', until)
    .order('id', { ascending: true }));
  if (error) {
    const missing = error.code === '42703' ? 'ยังไม่ได้รัน mig 0389 (ไม่มีคอลัมน์วันวางบิล) — ' : '';
    return { sent: 0, error: `${missing}${error.message}` };
  }
  const rows = installments || [];
  if (!rows.length) return { sent: 0, reason: 'ไม่มีงวดถึงรอบวางบิล' };

  const context = await loadBellContext(supabase, rows, { withRule: false });
  if (context.error) return { sent: 0, error: context.error };
  const { ordersById, customersById, requestsById, directory } = context;

  const { candidates, sales, fn } = billingDueNotices(rows, {
    todayIso, ordersById, customersById, requestsById, directory, skipArCodes: [SAHAMIT_AR_CODE],
  });
  if (!candidates.length) return { sent: 0, reason: 'ไม่มีงวดถึงรอบวางบิล (ขอใบวางบิลแล้ว/ใบไม่ต้องเก็บเงิน/ลูกค้านอกระบบ)' };

  let sent = 0;
  /* ⚠️ `notifyUsers` กลืน error เอง (ไม่ throw) แล้วคืน `{ sent: 0, error }` — upsert พัง (ฐานล่ม · หัวข้อตก CHECK ของ 0185)
     ต้องขึ้นเป็น error ของรอบนี้ ไม่ใช่ `sent: 0` เฉย ๆ ที่อ่านเหมือน "ไม่มีใครต้องรู้" · เก็บตัวแรกพอ (ตัวถัดไปมักเหตุเดียวกัน) */
  let notifyError = null;
  for (const notice of [...sales, fn].filter(Boolean)) {
    const result = await notifyUsers(supabase, { ...notice, actorName: 'สรุปประจำวัน' });
    sent += result.sent || 0;
    if (result.error && !notifyError) notifyError = `${notice.kind}: ${result.error}`;
  }
  const out = { sent, candidates: candidates.length, sales: sales.length, finance: fn ? fn.userIds.length : 0 };
  const errors = [];
  if (notifyError) errors.push(`ยิงกระดิ่งไม่สำเร็จ — ${notifyError}`);
  /* ⚠️ มีงวดถึงรอบแต่ไม่มีผู้รับฝั่ง FN ≠ ไม่มีงวด — ทะเบียนผู้ใช้อ่านพัง (`loadUserDirectory` หยุดเงียบ ๆ)
     หรือไม่มีบัญชีฝ่าย FN ที่เปิดอยู่ ⇒ รายงานเป็น error ให้คนที่เปิด cron เองเห็น (ฝั่งขายยังยิงไปแล้ว) */
  if (!fn) errors.push(`มีงวดถึงรอบวางบิล ${candidates.length} งวด แต่ไม่พบผู้ใช้ฝ่าย FN ที่เปิดอยู่ — กระดิ่งฝั่งบัญชีไม่ถูกส่ง`);
  if (errors.length) out.error = errors.join(' · ');
  return out;
}

/* ⭐ เช้าวันตัดรอบของลูกค้า (v5 · มติเจ้าของ 29/09 "เตือนดีกว่า") — เช้าวันทำงานก่อนเส้นตาย + เช้าวันทำงานสุดท้าย ≤ เส้นตาย
   บอกงวดที่ยังรอวางบิลของรอบ · ฝ่ายขาย = หนึ่งแถวต่อใบต่อรอบ (เจ้าของดีล + เจ้าของใบ) · FN = หนึ่งแถวต่อเส้นตาย
   → `/finance/payments?billing=cutoff&on=<เส้นตาย>` · กติกาทั้งหมดอยู่ที่ `billingCutoffNotices` (lib/sales/billingDueNotify.js →
   `cutoffDigest` ของตัวคิด) — ที่นี่แค่ดึงข้อมูลกับยิง
   ⚠️ กรองที่วันวางบิล **ช่วงกว้าง** (ย้อน 70 · ล่วงหน้า 21 วัน — เหตุผลที่ค่าคงที่) ไม่ใช่ 0..N วันแบบกระดิ่งวางบิล: เส้นตายอยู่
      หลังวันวางบิลได้ถึงหนึ่งรอบ และงวดที่เลยวันวางบิลแต่ยังไม่ขอใบก็ยังรอรอบถัดไปของมัน
   ⚠️ ลูกค้าต้องพกกติกา (`withRule: true`) — รอบจ่าย/ปฏิทิน/เวลาตัดรอบอยู่ในนั้น · วันทำงานของการยิงใช้ตารางวันหยุดของเรา
   ⚠️ `billingSkip` เลือกได้หลังรัน 0393 (รันแล้ว · owner 29/09) — ถอยไป select ชุดเดิมเมื่อฐานตอบ 42703 (แบบเดียวกับกระดิ่งครบกำหนด)
   ⚠️ admin เปิด route นี้เองจากเบราว์เซอร์ = ยิงจริงถึงคนจริง (ฐาน dev = ฐาน prod) — dedupe กันแค่รอบซ้ำ ไม่กันรอบแรก */
async function notifyBillingCutoff(supabase) {
  const todayIso = businessDate();
  const from = addDays(todayIso, -BILLING_CUTOFF_LOOKBACK_DAYS);
  const until = addDays(todayIso, BILLING_CUTOFF_LOOKAHEAD_DAYS);
  let result = await fetchAllResult(() => supabase
    .from('sales_order_installments')
    .select('id, "salesOrderId", seq, label, amount, status, kind, "frozenAt", "refundedAt", "billingDate", "billingEvent", "dueDate", "billingRequestId", "billingSkip"')
    .eq('status', 'pending')
    .not('frozenAt', 'is', null)
    .gte('billingDate', from)
    .lte('billingDate', until)
    .order('id', { ascending: true }));
  if (billingV4SchemaError(result.error)) {
    result = await fetchAllResult(() => supabase
      .from('sales_order_installments')
      .select('id, "salesOrderId", seq, label, amount, status, kind, "frozenAt", "refundedAt", "billingDate", "billingEvent", "dueDate", "billingRequestId"')
      .eq('status', 'pending')
      .not('frozenAt', 'is', null)
      .gte('billingDate', from)
      .lte('billingDate', until)
      .order('id', { ascending: true }));
  }
  // supabase ไม่ throw — ทิ้ง `.error` = "ไม่มีงวดรอวางบิล" ทั้งที่ query พัง
  if (result.error) return { sent: 0, error: result.error.message };
  const rows = result.data || [];
  if (!rows.length) return { sent: 0, reason: 'ไม่มีงวดที่รอวางบิลในช่วงวันตัดรอบ' };

  // `holidaySet` ถอยไปรายการวันหยุดที่ฝังไว้เองเมื่ออ่านตารางไม่ขึ้น (ไม่ throw)
  const [context, holidays] = await Promise.all([loadBellContext(supabase, rows, { withRule: true }), holidaySet()]);
  if (context.error) return { sent: 0, error: context.error };
  const { ordersById, customersById, requestsById, directory } = context;

  const { candidates, sales, fn } = billingCutoffNotices(rows, {
    todayIso, ordersById, customersById, requestsById, directory, holidays, skipArCodes: [SAHAMIT_AR_CODE],
  });
  if (!candidates.length) return { sent: 0, reason: 'ไม่มีงวดที่ถึงเช้าวันตัดรอบ (ไม่มีรอบจ่าย/ขอใบแล้ว/ยังไม่ถึงวันเตือน/ลูกค้านอกระบบ)' };

  let sent = 0;
  // `notifyUsers` กลืน error เอง — ต้องขึ้นเป็น error ของรอบนี้ (เหตุผลเดียวกับกระดิ่งวางบิล)
  let notifyError = null;
  for (const notice of [...sales, ...fn]) {
    const out = await notifyUsers(supabase, { ...notice, actorName: 'สรุปประจำวัน' });
    sent += out.sent || 0;
    if (out.error && !notifyError) notifyError = `${notice.kind}: ${out.error}`;
  }
  const out = { sent, candidates: candidates.length, sales: sales.length, finance: fn.length };
  const errors = [];
  if (notifyError) errors.push(`ยิงกระดิ่งไม่สำเร็จ — ${notifyError}`);
  if (!fn.length) errors.push(`มีงวดถึงเช้าวันตัดรอบ ${candidates.length} งวด แต่ไม่พบผู้ใช้ฝ่าย FN ที่เปิดอยู่ — กระดิ่งฝั่งบัญชีไม่ถูกส่ง`);
  if (errors.length) out.error = errors.join(' · ');
  return out;
}

/* ⭐ ขอปฏิทินปีหน้า (v5 · มติเจ้าของ 29/09 Q3 "หยุดรอปฏิทินใหม่") — ลูกค้าที่วางบิลตามปฏิทินใกล้หมดปีที่มี
   ⇒ เตือนทุกสัปดาห์ (อา–ส) ตั้งแต่ 1 ธ.ค. หรือ 30 วันก่อนวันตัดรอบสุดท้าย · หยุดเองเมื่อใส่ปีถัดไป (`calendarReminder` ของตัวคิด)
   ผู้รับ = ฝ่ายขายทีมที่ดูแลลูกค้า + FN (`calendarMissingNotices`) → การ์ดลูกค้า `#billing-rule`
   ⚠️ กรองที่ฐานด้วยชนิดรอบ (`billingRule->runs->>kind = calendar`) — ลูกค้าส่วนใหญ่ไม่มีปฏิทิน ไม่ต้องลากทั้งทะเบียนมาทุกเช้า
   ⚠️ `team, teams` = ทีมที่ดูแล (ผู้รับฝั่งขาย) · `isActive` = ข้ามลูกค้าที่ปิดใช้งาน */
async function notifyCalendarMissing(supabase) {
  const todayIso = businessDate();
  const { data, error } = await fetchAllResult(() => supabase
    .from('customers')
    .select('id, "arCode", name, "nameEn", team, teams, "isActive", "billingRule"')
    .eq('billingRule->runs->>kind', 'calendar')
    .order('id', { ascending: true }));
  if (error) return { sent: 0, error: error.message };
  if (!data?.length) return { sent: 0, reason: 'ไม่มีลูกค้าที่วางบิลตามปฏิทิน' };

  const holidays = await holidaySet();
  const directory = await loadUserDirectory(supabase).catch(() => new Map());
  const { notices, due, unrouted } = calendarMissingNotices(data, {
    todayIso, holidays, directory, skipArCodes: [SAHAMIT_AR_CODE],
  });
  if (!due) return { sent: 0, customers: data.length, reason: 'ยังไม่มีลูกค้าที่ถึงช่วงขอปฏิทินปีหน้า (หรือวันนี้ไม่ใช่วันทำงาน)' };

  let sent = 0;
  let notifyError = null;
  for (const notice of notices) {
    const out = await notifyUsers(supabase, { ...notice, actorName: 'สรุปประจำวัน' });
    sent += out.sent || 0;
    if (out.error && !notifyError) notifyError = `${notice.kind}: ${out.error}`;
  }
  const out = { sent, customers: data.length, due, notices: notices.length };
  const errors = [];
  if (notifyError) errors.push(`ยิงกระดิ่งไม่สำเร็จ — ${notifyError}`);
  // ถึงช่วงเตือนแต่ไม่มีผู้รับเลย (ไม่มีทีมที่ดูแล + อ่านทะเบียนผู้ใช้ไม่ขึ้น/ไม่มี FN) ≠ ไม่มีอะไรต้องเตือน
  if (unrouted) errors.push(`ลูกค้า ${unrouted} รายถึงช่วงขอปฏิทินปีหน้า แต่ไม่พบผู้รับกระดิ่ง (ฝ่ายขายทีมที่ดูแล/ฝ่าย FN)`);
  if (errors.length) out.error = errors.join(' · ');
  return out;
}

export async function GET(request) {
  // ผ่านได้ 2 ทาง: Vercel Cron (Bearer CRON_SECRET) หรือ admin กดทดสอบเองจากเบราว์เซอร์
  //
  // ⚠️ ด่านนี้จะทำงานได้ก็ต่อเมื่อ proxy ปล่อย `/api/cron/` ผ่าน (bypassesSessionGate)
  // — cron ไม่มี cookie session · เคยโดน proxy ตอบ 401 แทนเงียบ ๆ อยู่ 4 สัปดาห์
  const auth = request.headers.get('authorization');
  const cronOk = !!process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`;
  if (!cronOk) {
    const user = await getCurrentUser();
    if (!can(user?.role, 'master:manage')) {
      return Response.json({ error: 'unauthorized' }, { status: 401 });
    }
  }

  // ระบบหยุดรับข้อมูลใหม่แล้ว (มติ 25/12/2026) — ไม่ทวงงานที่ผู้รับทำต่อในนี้ไม่ได้ (งานอยู่ใน ERP)
  if (SYSTEM_STOPPED) return Response.json({ skipped: 'ระบบหยุดรับข้อมูลใหม่แล้ว' });

  const supabase = getSupabaseAdmin();
  const results = {};
  try {
    results.leadOverdue = await notifyOverdueLeads(supabase);
  } catch (e) {
    results.leadOverdue = { sent: 0, error: e?.message || String(e) };
  }
  /* ⚠️ แยก try ของตัวเอง — เรื่องหนึ่งพังต้องไม่กลืนอีกเรื่องหนึ่ง (cron รอบเดียวกัน
     ทำสองงานที่ไม่เกี่ยวกัน · ล้มรวมกันแล้วจะไล่ไม่ออกว่าเรื่องไหนเงียบเพราะอะไร) */
  try {
    results.contractOverdue = await notifyOverdueContracts(supabase);
  } catch (e) {
    results.contractOverdue = { sent: 0, error: e?.message || String(e) };
  }
  try {
    results.contractApproval = await notifyPendingContractApprovals(supabase);
  } catch (e) {
    results.contractApproval = { sent: 0, error: e?.message || String(e) };
  }
  try {
    results.billingDue = await notifyBillingDue(supabase);
  } catch (e) {
    results.billingDue = { sent: 0, error: e?.message || String(e) };
  }
  try {
    results.dueSoon = await notifyDueSoon(supabase);
  } catch (e) {
    results.dueSoon = { sent: 0, error: e?.message || String(e) };
  }
  try {
    results.billingCutoff = await notifyBillingCutoff(supabase);
  } catch (e) {
    results.billingCutoff = { sent: 0, error: e?.message || String(e) };
  }
  try {
    results.calendarMissing = await notifyCalendarMissing(supabase);
  } catch (e) {
    results.calendarMissing = { sent: 0, error: e?.message || String(e) };
  }
  try {
    results.installmentOverdue = await notifyInstallmentOverdue(supabase);
  } catch (e) {
    results.installmentOverdue = { sent: 0, error: e?.message || String(e) };
  }
  try {
    results.requestOverdue = await notifyRequestOverdue(supabase);
  } catch (e) {
    results.requestOverdue = { sent: 0, error: e?.message || String(e) };
  }
  try {
    results.taskOverdue = await notifyTaskOverdue(supabase);
  } catch (e) {
    results.taskOverdue = { sent: 0, error: e?.message || String(e) };
  }
  try {
    results.renewals = await notifyRenewals(supabase);
  } catch (e) {
    results.renewals = { sent: 0, error: e?.message || String(e) };
  }
  // งวด 4 วันกำหนด (มติเจ้าของ 24/11/2026)
  for (const [key, run] of [
    ['visitOverdue', notifyVisitOverdue],
    ['refill', notifyRefill],
    ['quoteValidity', notifyQuoteValidity],
    ['certificateExpired', notifyCertificateExpired],
  ]) {
    try {
      results[key] = await run(supabase);
    } catch (e) {
      results[key] = { sent: 0, error: e?.message || String(e) };
    }
  }

  return Response.json({ ok: true, at: new Date().toISOString(), results });
}
