// ── ตัวคิดขั้นของลีด (มติเจ้าของ 2026-12-14) ────────────────────────────────
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayStats, daysBetween, leadAssigneeNames, leadFunnelOf, leadFunnelSummary } from './leadFunnel.js';
import { loadLeadReportRelated } from './leadReportData.js';

const at = (d, h = '02:00') => `2026-08-${String(d).padStart(2, '0')}T${h}:00Z`;
const LEAD = { id: 'L1', status: 'contacted', createdAt: at(1), assigneeId: 'u2', assigneeName: 'Somsri J.' };
const assign = (d, id = 'u1', name = 'Mana R.') => ({ kind: 'assign', createdAt: at(d), assigneeId: id, assigneeName: name });
const order = (patch = {}) => ({ id: 'S', status: 'approved', approvedAt: at(20), totalAmount: 107, vatAmount: 7, ...patch });

test('จำนวนวัน: ทศนิยมหนึ่งตำแหน่ง · ขาดฝั่งใดฝั่งหนึ่ง/ย้อนเวลา = null ไม่ใช่เลขลบ', () => {
  assert.equal(daysBetween(at(1), at(2, '14:00')), 1.5);
  assert.equal(daysBetween(at(1), at(1)), 0);
  assert.equal(daysBetween(at(1), null), null);
  assert.equal(daysBetween(at(5), at(1)), null);
});

/* 🪤 bounce ล้างคอลัมน์บนแถว — ขั้นที่เคยถึงต้องอ่านจากประวัติ */
test('ตีกลับแล้วมอบใหม่ = รอบใหม่ · วันมอบหมาย = ครั้งแรก · นัดที่เคยมีไม่หาย', () => {
  const funnel = leadFunnelOf({ ...LEAD, assignedAt: null, meetingAt: null }, {
    events: [
      { kind: 'reassign', createdAt: at(9), assigneeId: 'u2', assigneeName: 'Somsri Jaidee' },
      assign(8, 'u1', 'Mana R.'),
      { kind: 'auto_bounce', createdAt: at(6) }, { kind: 'bounce', createdAt: at(7) },
      { kind: 'meeting', createdAt: at(5), eventAt: at(6) },
      assign(3),
    ],
  });
  assert.equal(funnel.at.assigned, at(3));
  assert.equal(funnel.assign.lastAt, at(8));
  assert.deepEqual([funnel.assign.rounds, funnel.assign.bounces, funnel.assign.reassigns], [2, 2, 1]);
  assert.equal(funnel.at.meeting, at(5));
  assert.deepEqual([funnel.days.assign, funnel.days.meeting], [2, 2]);
  assert.equal(leadFunnelOf(LEAD, { events: [assign(3)] }).assign.lastAt, null, 'รอบเดียวไม่ต้องโชว์วันมอบหมายล่าสุด');
});

test('คนเดียวกันขึ้นชื่อเดียว — ใช้ชื่อเต็มของรหัสผู้ใช้นั้น', () => {
  const events = [assign(2, 'u2', 'Somsri J.'), { kind: 'reassign', createdAt: at(3), assigneeId: 'u2', assigneeName: 'Somsri Jaidee' }];
  const funnel = leadFunnelOf(LEAD, { events, names: leadAssigneeNames([LEAD], events) });
  assert.deepEqual(funnel.assign.trail, ['Somsri Jaidee']);
  assert.equal(funnel.assigneeName, 'Somsri Jaidee');
});

test('SO ที่นับ = อนุมัติแล้ว · ไม่ใช่ Rev. เก่า', () => {
  const funnel = leadFunnelOf({ ...LEAD, status: 'qualified' }, {
    events: [assign(2)],
    deals: [{ id: 'D1', stage: 'won', createdAt: at(10), projectValue: 500, wonValue: 100, metadata: { actualSource: 'sale_order' } }],
    orders: [
      order({ id: 'late', approvedAt: at(25) }), order({ id: 'first', approvedAt: at(18) }),
      order({ id: 'old', supersededById: 'late', approvedAt: at(11) }),
      order({ id: 'cancelled', status: 'cancelled' }), order({ id: 'waiting', status: 'pending_approval', approvedAt: null }),
    ],
  });
  assert.deepEqual(funnel.orders.map((o) => o.id), ['first', 'late']);
  assert.deepEqual(funnel.ordersWaiting.map((o) => o.id), ['waiting']);
  assert.deepEqual([funnel.soPreVat, funnel.soTotal, funnel.forecast, funnel.wonAmount], [200, 214, 500, 100]);
  assert.equal(funnel.days.so, 8);
  assert.equal(funnel.days.deal, null, 'ไม่ผ่านนัด = ไม่มีช่อง นัด → ดีล');
  assert.equal(funnel.days.waitingNow, null);
  assert.equal(funnel.path, 'deal');
});

test('Lost: หลุดตอน = ขั้นสุดท้ายที่ไปถึง · วันค้างนับจากขั้นนั้น · ใบที่ดึงกลับไม่มีวันปิด', () => {
  const events = [assign(2), { kind: 'disqualify', createdAt: at(12) }];
  const lost = leadFunnelOf({ ...LEAD, status: 'disqualified', closedAt: at(12) }, { events, now: at(30) });
  assert.deepEqual([lost.path, lost.lastStage, lost.days.toLost, lost.days.stuckBeforeLost, lost.days.waitingNow], ['lost', 'assigned', 11, 10, null]);
  // closedAt ว่าง (ใบเก่า) ถอยไปอ่านวันที่กดปิดจากประวัติ
  assert.equal(leadFunnelOf({ ...LEAD, status: 'disqualified' }, { events }).lostAt, at(12));
  const reopened = leadFunnelOf({ ...LEAD, closedAt: at(12) }, { events, now: at(30) });
  assert.deepEqual([reopened.path, reopened.lostAt, reopened.days.waitingNow], ['open', null, 28]);
});

test('ดีลแพ้ทุกใบ = ไม่มีอะไรค้างแล้ว · ยังเหลือดีลเดินอยู่ = ยังค้าง', () => {
  const deal = (stage) => ({ id: stage, stage, createdAt: at(10) });
  const waiting = (deals) => leadFunnelOf({ ...LEAD, status: 'qualified' }, { deals, now: at(15) }).days.waitingNow;
  assert.equal(waiting([deal('lost')]), null);
  assert.equal(waiting([deal('lost'), deal('quotation')]), 5);
});

test('ค่ากลาง: จำนวนคู่/คี่ · ไม่มีข้อมูล = null ไม่ใช่ 0', () => {
  assert.equal(dayStats([5, 1, 3]).median, 3);
  assert.equal(dayStats([4, 1, null, 2, 3]).median, 2.5);
  assert.deepEqual(dayStats([null]), { count: 0, median: null, mean: null, min: null, max: null });
});

test('สรุป: ตัดลีดซ้ำ/ข้อมูลผิดออกทุกตัวเลข · ผลรวมของแต่ละตารางเท่ากับหัวขั้น', () => {
  const entry = (lead, related) => ({ lead: { ...LEAD, ...lead }, funnel: leadFunnelOf({ ...LEAD, ...lead }, related) });
  const meeting = { kind: 'meeting', createdAt: at(4) };
  const rows = [
    entry({ id: 'a', status: 'qualified' }, { events: [assign(2), meeting], deals: [{ id: 'D', stage: 'quotation', createdAt: at(8), projectValue: 700 }] }),
    entry({ id: 'b', status: 'disqualified', disqualifiedCode: 'budget', closedAt: at(9) }, { events: [assign(2), meeting] }),
    entry({ id: 'c', status: 'disqualified', closedAt: at(9) }, { events: [assign(2)] }),
    entry({ id: 'd', status: 'meeting' }, { events: [assign(2), meeting] }),
    entry({ id: 'e', status: 'new' }),
    entry({ id: 'dup', status: 'disqualified', disqualifiedCode: 'duplicate', closedAt: at(3) }, { events: [assign(2), meeting] }),
  ];
  const s = leadFunnelSummary(rows, { monthOf: () => '2026-08' });
  assert.deepEqual([s.total, s.counted], [6, 5]);
  assert.deepEqual(s.steps.map((x) => x.count), [5, 4, 3, 1, 0]);
  assert.equal(s.steps[1].ofPrevious, 4 / 5);
  // ดีลที่เปิดโดยไม่ผ่านนัดนับเป็นดีล แต่ต้องไม่ดันอัตรา นัด → ดีล
  const direct = entry({ id: 'f', status: 'qualified' }, { events: [assign(2)], deals: [{ id: 'D2', stage: 'quotation', createdAt: at(8) }] });
  const deal = leadFunnelSummary([...rows, direct]).steps[3];
  assert.deepEqual([deal.count, deal.through, deal.ofPrevious], [2, 1, 1 / 3]);
  assert.equal(s.afterMeeting.rows.reduce((n, r) => n + r.count, 0), s.totals.meeting);
  assert.equal(s.lostStages.reduce((n, r) => n + r.count, 0), s.totals.lost);
  assert.equal(s.lostReasons.reduce((n, r) => n + r.count, 0), s.totals.lost);
  assert.deepEqual(s.lostReasons.find((r) => r.code === 'budget'), { code: 'budget', count: 1, met: 1, share: 0.5 });
  assert.equal(s.months.reduce((n, m) => n + m.leads, 0), s.counted);
  assert.equal(s.totals.forecast, 700);
  assert.equal(leadFunnelSummary([]).steps[0].ofAll, null);
});

// ── ตัวโหลด (ตัวจำลอง — ห้ามต่อฐานจริง) ─────────────────────────────────────
function fakeSupabase(tables, failing = null) {
  return {
    from(table) {
      const filters = [];
      const query = {
        select: () => query,
        in: (column, values) => { filters.push([column, values]); return query; },
        eq: (column, value) => { filters.push([column, [value]]); return query; },
        order: () => query,
        range: async (from, to) => (table === failing
          ? { data: null, error: new Error(`${table} ล้ม`) }
          : { data: tables[table].filter((row) => filters.every(([c, v]) => v.includes(row[c]))).slice(from, to + 1), error: null }),
      };
      return query;
    },
  };
}

test('ตัวโหลด: ไล่หน้าจนครบเมื่อเกิน 1,000 แถว · จัดกลุ่มตามลีด/ดีล · ไม่ดึงของลีดนอกงวด/ใบค่าสรรพสามิต', async () => {
  const events = Array.from({ length: 1500 }, (_, i) => ({ id: `e${i}`, leadId: 'L1', kind: 'assign' }));
  const related = await loadLeadReportRelated(fakeSupabase({
    lead_events: [...events, { id: 'x', leadId: 'L9', kind: 'assign' }, { id: 'y', leadId: 'L1', kind: 'update' }],
    sales_deals: [{ id: 'D1', leadId: 'L1' }],
    sales_orders: [
      { id: 'S1', dealId: 'D1', origin: 'pipeline' }, { id: 'S2', dealId: 'D9', origin: 'pipeline' },
      { id: 'TAX', dealId: 'D1', origin: 'excise' },
    ],
  }), [{ id: 'L1' }, { id: 'L2' }]);
  assert.equal(related.eventsByLead.get('L1').length, 1500);
  assert.equal(related.eventsByLead.has('L9'), false);
  assert.deepEqual(related.ordersByDeal.get('D1').map((o) => o.id), ['S1']);
});

test('ตัวโหลด: ตารางใดตารางหนึ่งล้ม = โยน error ไม่ใช่ไฟล์ครึ่งใบ', async () => {
  const tables = { lead_events: [], sales_deals: [{ id: 'D1', leadId: 'L1' }], sales_orders: [] };
  for (const table of Object.keys(tables)) {
    await assert.rejects(loadLeadReportRelated(fakeSupabase(tables, table), [{ id: 'L1' }]), new RegExp(table));
  }
});
