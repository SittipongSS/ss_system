// ── ตัวโหลดของรายงานลีด (Excel) — ประวัติ · ดีล · SO ของลีดในงวด ─────────────────
//
// ⚠️ อ่านไม่ครบ = โยน error ทั้งก้อน ไม่ใช่ทำไฟล์จากเท่าที่ได้ — นัดหรือดีลที่หายไปเงียบ ๆ
// อ่านเหมือน "ลีดพวกนี้ไม่ได้ไปต่อ" ซึ่งเป็นคำตอบที่ผิดแต่ดูปกติทุกประการ
// ⚠️ ซอย `.in()` + ไล่หน้าทั้งคู่ (`fetchAllInChunks`) — ลีดหนึ่งใบมีเหตุการณ์ได้ไม่จำกัด และ id ยาวจน URL ล้น

import { fetchAllInChunks } from '@/lib/supabaseInChunks';
import { pipelineRowsOnly } from '@/lib/sales/historicalOrders';
import { LEAD_FUNNEL_EVENT_KINDS } from '@/lib/sales/leadFunnel';

const groupBy = (rows, key) => {
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row[key])) map.set(row[key], []);
    map.get(row[key]).push(row);
  }
  return map;
};

/** @returns {{ eventsByLead: Map, dealsByLead: Map, ordersByDeal: Map }} */
export async function loadLeadReportRelated(supabase, leads = []) {
  const leadIds = leads.map((lead) => lead.id);
  const [events, deals] = await Promise.all([
    fetchAllInChunks(leadIds, (chunk) => supabase
      .from('lead_events')
      .select('id, leadId, kind, reason, meetingMode, eventAt, assigneeId, assigneeName, createdByName, createdAt')
      .in('leadId', chunk)
      .in('kind', LEAD_FUNNEL_EVENT_KINDS)
      .order('id', { ascending: true })),
    /* `metadata` ต้องมา — ยอด Won อ่านผ่านด่าน actualSource (dealActualFromSalesOrders) */
    fetchAllInChunks(leadIds, (chunk) => supabase
      .from('sales_deals')
      .select('id, code, title, stage, ownerName, leadId, projectValue, wonValue, forecastMonth, lostReason, createdAt, metadata')
      .in('leadId', chunk)
      .order('id', { ascending: true })),
  ]);
  /* ใบขายจริงเท่านั้น — ใบค่าสรรพสามิตเป็นเงินเก็บแทน ไม่ใช่ยอดที่ลีดพาไปถึง */
  const orders = await fetchAllInChunks(deals.map((deal) => deal.id), (chunk) => pipelineRowsOnly(supabase
    .from('sales_orders')
    .select('id, orderNumber, dealId, status, supersededById, approvedAt, totalAmount, vatAmount')
    .in('dealId', chunk))
    .order('id', { ascending: true }));
  return {
    eventsByLead: groupBy(events, 'leadId'),
    dealsByLead: groupBy(deals, 'leadId'),
    ordersByDeal: groupBy(orders, 'dealId'),
  };
}
