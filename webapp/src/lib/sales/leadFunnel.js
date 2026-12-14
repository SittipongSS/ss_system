// ── ไล่ขั้นของลีดหนึ่งใบ: ลีด → มอบหมาย → นัดประชุม → ดีล → SO · หรือ Lost ──────────
//
// ⭐ มติเจ้าของ 2026-12-14 — ไฟล์ Excel ของหน้าลีดต้องตอบได้ว่า "สร้างเมื่อไร มอบหมายเมื่อไร กี่รอบ
// เคยนัดไหม นัดแล้วเป็นยังไง ไปต่อเป็นดีลอะไร FC เท่าไร เป็น SO ไหม เท่าไร · แต่ละขั้นกี่วัน"
// ที่นี่คือ *ตัวคิด* ล้วน ๆ (ไม่แตะฐาน ไม่แตะ exceljs) — คอลัมน์/ป้ายอยู่ `leadReport.js` · การวาดอยู่ `leadReportWorkbook.js`
//
// ⚠️ อ่านจาก `lead_events` ไม่ใช่คอลัมน์บนแถว — `bounce` ล้าง `assignedAt`/`meetingAt` ทิ้ง ⇒ ใบที่เคยมอบ/เคยนัด
// แล้วถูกตีกลับจะดูเหมือนไม่เคยถึงขั้นนั้นเลย (เหตุผลเดียวกับ `leadOutcome` ใน leads.js)

import { isWonDeal, wonAmountOf } from '@/lib/sales/dashboardMetrics';
import { isLiveSalesOrder } from '@/lib/sales/handoffQueue';
import { LEAD_BOUNCE_KINDS, leadOutcome } from '@/lib/sales/leads';

/** เหตุการณ์ที่ตัวคิดใช้ — ตัวโหลดกรองด้วยลิสต์นี้ (ไม่ลากการติดตาม/แก้ไขทั้งก้อน) */
export const LEAD_FUNNEL_EVENT_KINDS = ['assign', 'reassign', 'meeting', 'disqualify', ...LEAD_BOUNCE_KINDS];

export const LEAD_STAGE_LABELS = {
  lead: 'ลีด', assigned: 'มอบหมาย', meeting: 'นัดประชุม', deal: 'ดีล', so: 'SO',
};
/* หลุดตอนไหน = ขั้นสุดท้ายที่ไปถึงก่อนปิด */
export const LEAD_LOST_STAGE_LABELS = {
  lead: 'ก่อนมอบหมาย', assigned: 'หลังมอบหมาย ยังไม่ได้นัด', meeting: 'หลังประชุม', deal: 'หลังเปิดดีล', so: 'หลังได้ SO',
};
export const LEAD_PATH_LABELS = {
  deal: 'ไปต่อ · เปิดดีล', qualified: 'ไปต่อ · ยังไม่ผูกดีล', lost: 'ไม่ไปต่อ', open: 'ยังไม่สรุป',
};

const DAY_MS = 86_400_000;

/** จำนวนวัน (ทศนิยม 1 ตำแหน่ง) จากจุดหนึ่งถึงอีกจุด
 *  ⚠️ ติดลบ = คืน null ไม่ใช่เลขลบ — ดีลที่ **ผูกย้อนหลัง** (`link_deal`) เปิดก่อนวันมอบหมายได้จริง
 *  (prod มี 1 ใบ) · เลขลบจะไปดึงค่าเฉลี่ยของขั้นให้ต่ำกว่าความจริง */
export function daysBetween(fromIso, toIso) {
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return null;
  return Math.round(((to - from) / DAY_MS) * 10) / 10;
}

const byTime = (key) => (a, b) => (Date.parse(a?.[key]) || 0) - (Date.parse(b?.[key]) || 0);
const sum = (rows, pick) => rows.reduce((total, row) => total + (Number(pick(row)) || 0), 0);

/** SO ที่นับว่า "ได้ SO แล้ว" — อนุมัติแล้ว · ไม่ใช่ Rev. เก่า (ใบค่าสรรพสามิต/ใบย้อนหลังถูกกรองที่ตัวโหลดแล้ว) */
export const isFunnelSalesOrder = (order) => isLiveSalesOrder(order) && order.status === 'approved';

/** ยอดก่อน VAT ของใบ = ยอดรวม − VAT ท้ายใบ */
export const orderPreVat = (order) => (Number(order?.totalAmount) || 0) - (Number(order?.vatAmount) || 0);

/** ชื่อเต็มของผู้รับผิดชอบ ตามรหัสผู้ใช้
 *  🪤 แถว `assign` รุ่นแรกเก็บชื่อย่อ ("Somsri J.") แต่ `reassign`/แถวลีดเก็บชื่อเต็ม ⇒ คนเดียวกันขึ้นสองชื่อ
 *  ในช่องเดียว · เลือกชื่อที่ยาวที่สุดที่เคยเห็นของรหัสนั้น */
export function leadAssigneeNames(leads = [], events = []) {
  const names = new Map();
  for (const row of [...leads, ...events]) {
    if (!row?.assigneeId || !row.assigneeName) continue;
    if (row.assigneeName.length > (names.get(row.assigneeId) || '').length) names.set(row.assigneeId, row.assigneeName);
  }
  return names;
}

/**
 * @param lead    แถว `sales_leads`
 * @param related { events, deals, orders, names, now }
 *                events = `lead_events` ของใบนี้ · deals = ดีลที่ผูกใบนี้ · orders = SO ของดีลเหล่านั้น
 *                names  = ผลจาก `leadAssigneeNames` · now = ISO ของเวลาที่ทำไฟล์
 */
export function leadFunnelOf(lead = {}, { events = [], deals = [], orders = [], names = new Map(), now = null } = {}) {
  const history = [...events].sort(byTime('createdAt'));
  const ofKind = (...kinds) => history.filter((e) => kinds.includes(e.kind));
  const nameOf = (row) => names.get(row?.assigneeId) || row?.assigneeName || '';

  const assigns = ofKind('assign');
  const meetings = ofKind('meeting');
  const linked = [...deals].sort(byTime('createdAt'));
  const approved = orders.filter(isFunnelSalesOrder).sort(byTime('approvedAt'));
  const waiting = orders.filter((o) => isLiveSalesOrder(o) && !['approved', 'revised'].includes(o.status));
  const { lost, won, countable } = leadOutcome(lead, history);

  const at = {
    lead: lead.createdAt || null,
    assigned: assigns[0]?.createdAt || null,
    meeting: meetings[0]?.createdAt || null,      // วันที่กดบันทึกนัด (นิยามเดียวกับอัตราได้นัด D14) ไม่ใช่วันประชุม
    deal: linked[0]?.createdAt || null,
    so: approved[0]?.approvedAt || null,
  };
  const lastStage = ['so', 'deal', 'meeting', 'assigned', 'lead'].find((stage) => at[stage]) || 'lead';
  const lostAt = lost ? (lead.closedAt || ofKind('disqualify').at(-1)?.createdAt || null) : null;
  const path = lost ? 'lost' : linked.length ? 'deal' : won ? 'qualified' : 'open';
  const dealsAllLost = linked.length > 0 && linked.every((d) => d.stage === 'lost');

  return {
    at, lastStage, path, lost, countable, lostAt,
    assigneeName: nameOf(lead),
    assign: {
      rounds: assigns.length,
      lastAt: assigns.length > 1 ? assigns.at(-1).createdAt : null,
      bounces: ofKind(...LEAD_BOUNCE_KINDS).length,
      reassigns: ofKind('reassign').length,
      trail: [...new Set(ofKind('assign', 'reassign').map(nameOf).filter(Boolean))],
    },
    meetings,
    deals: linked,
    forecast: linked.length ? sum(linked, (d) => d.projectValue) : null,
    wonAmount: linked.some(isWonDeal) ? sum(linked.filter(isWonDeal), wonAmountOf) : null,
    orders: approved,
    ordersWaiting: waiting,
    soPreVat: approved.length ? sum(approved, orderPreVat) : null,
    soTotal: approved.length ? sum(approved, (o) => o.totalAmount) : null,
    days: {
      assign: daysBetween(at.lead, at.assigned),
      meeting: daysBetween(at.assigned, at.meeting),
      deal: daysBetween(at.meeting, at.deal),
      so: daysBetween(at.deal, at.so),
      toMeeting: daysBetween(at.lead, at.meeting),
      toDeal: daysBetween(at.lead, at.deal),
      toSo: daysBetween(at.lead, at.so),
      toLost: daysBetween(at.lead, lostAt),
      stuckBeforeLost: lost ? daysBetween(at[lastStage], lostAt) : null,
      /* ค้างที่ขั้นล่าสุด — เฉพาะใบที่ยังเดิน: ปิดแล้ว / ได้ SO แล้ว / ดีลแพ้หมดแล้ว ไม่มีอะไรค้าง */
      waitingNow: !lost && !approved.length && !dealsAllLost ? daysBetween(at[lastStage], now) : null,
    },
  };
}

// ── ตัวเลขสรุป ───────────────────────────────────────────────────────────────

const ratio = (part, whole) => (whole ? part / whole : null);

/** จำนวนใบ · ค่ากลาง · เฉลี่ย · เร็วสุด · ช้าสุด (ไม่มีข้อมูล = null ไม่ใช่ 0) */
export function dayStats(values = []) {
  const list = values.filter((v) => v != null).sort((a, b) => a - b);
  if (!list.length) return { count: 0, median: null, mean: null, min: null, max: null };
  const mid = Math.floor(list.length / 2);
  return {
    count: list.length,
    median: list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2,
    mean: list.reduce((a, b) => a + b, 0) / list.length,
    min: list[0],
    max: list.at(-1),
  };
}

/**
 * สรุปของทั้งชุด — ตัดใบ "ลีดซ้ำ / ข้อมูลติดต่อผิด" ออกจากทุกตัวเลข (กติกา `countable` เดียวกับแท็บ KPI)
 * @param rows [{ lead, funnel }]
 * @param monthOf (lead) => 'YYYY-MM' — ส่งเข้ามาเพื่อให้นาฬิกาไทยอยู่ที่ผู้เรียกที่เดียว
 */
export function leadFunnelSummary(rows = [], { monthOf = () => null } = {}) {
  const counted = rows.filter((r) => r.funnel.countable);
  const tally = (list) => ({
    leads: list.length,
    assigned: list.filter((r) => r.funnel.at.assigned).length,
    meeting: list.filter((r) => r.funnel.at.meeting).length,
    deal: list.filter((r) => r.funnel.at.deal).length,
    so: list.filter((r) => r.funnel.at.so).length,
    lost: list.filter((r) => r.funnel.path === 'lost').length,
    open: list.filter((r) => r.funnel.path === 'open').length,
    forecast: sum(list, (r) => r.funnel.forecast),
    soPreVat: sum(list, (r) => r.funnel.soPreVat),
    soTotal: sum(list, (r) => r.funnel.soTotal),
  });
  const totals = tally(counted);

  const steps = [['lead', 'ลีด'], ['assigned', 'มอบหมายแล้ว'], ['meeting', 'เคยนัดประชุม'],
    ['deal', 'เปิดดีล'], ['so', 'ได้ SO (อนุมัติแล้ว)']];
  const reached = (stage) => counted.filter((r) => r.funnel.at[stage]);
  const daysOf = (key) => dayStats(counted.map((r) => r.funnel.days[key]));

  const met = counted.filter((r) => r.funnel.at.meeting);
  const lost = counted.filter((r) => r.funnel.path === 'lost');
  const reasons = new Map();
  for (const r of lost) {
    const code = r.lead.disqualifiedCode || null;
    const entry = reasons.get(code) || { code, count: 0, met: 0 };
    entry.count += 1;
    if (r.funnel.at.meeting) entry.met += 1;
    reasons.set(code, entry);
  }
  const months = [...new Set(counted.map((r) => monthOf(r.lead)).filter(Boolean))].sort();

  return {
    total: rows.length,
    counted: counted.length,
    totals,
    /* ⚠️ "ต่อจากขั้นก่อน" นับเฉพาะใบที่ **ผ่านขั้นก่อนจริง** — เปิดดีลได้โดยไม่ต้องนัด (ครึ่งหนึ่งของดีลจากลีดเป็นแบบนี้)
       ⇒ เอาจำนวนดีลทั้งหมดหารจำนวนนัดตรง ๆ จะอ่านว่าประชุมแล้วได้ดีล 51% ทั้งที่จริง 25% */
    steps: steps.map(([stage, label], i) => {
      const count = reached(stage).length;
      const previous = i ? reached(steps[i - 1][0]) : null;
      const through = previous ? previous.filter((r) => r.funnel.at[stage]).length : null;
      return { label, count, ofAll: ratio(count, totals.leads), through, ofPrevious: previous ? ratio(through, previous.length) : null };
    }),
    durations: [
      ['สร้างลีด → มอบหมาย', 'assign'], ['มอบหมาย → นัดประชุม', 'meeting'], ['นัดประชุม → เปิดดีล', 'deal'],
      ['เปิดดีล → SO อนุมัติ', 'so'], ['รวม สร้างลีด → เปิดดีล', 'toDeal'], ['รวม สร้างลีด → SO อนุมัติ', 'toSo'],
      ['สร้างลีด → ไม่ไปต่อ (Lost)', 'toLost'],
    ].map(([label, key]) => ({ label, ...daysOf(key) })),
    afterMeeting: {
      total: met.length,
      rows: Object.entries(LEAD_PATH_LABELS).map(([path, label]) => {
        const count = met.filter((r) => r.funnel.path === path).length;
        return { path, label, count, share: ratio(count, met.length) };
      }),
    },
    lostStages: Object.entries(LEAD_LOST_STAGE_LABELS).map(([stage, label]) => {
      const group = lost.filter((r) => r.funnel.lastStage === stage);
      return {
        stage, label, count: group.length, share: ratio(group.length, lost.length),
        medianFromLead: dayStats(group.map((r) => r.funnel.days.toLost)).median,
        medianStuck: dayStats(group.map((r) => r.funnel.days.stuckBeforeLost)).median,
      };
    }).filter((r) => r.count),
    lostReasons: [...reasons.values()].sort((a, b) => b.count - a.count)
      .map((r) => ({ ...r, share: ratio(r.count, lost.length) })),
    months: months.map((month) => {
      const t = tally(counted.filter((r) => monthOf(r.lead) === month));
      return { month, ...t, meetingRate: ratio(t.meeting, t.leads), dealRate: ratio(t.deal, t.leads) };
    }),
  };
}
