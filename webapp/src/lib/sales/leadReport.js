// ── รายงานลีดสำหรับดาวน์โหลด (Excel) ────────────────────────────────────────
//
// ⭐ **หนึ่งลีดหนึ่งแถว ไล่ขั้น ลีด → มอบหมาย → นัดประชุม → ดีล → SO / Lost** (มติเจ้าของ 2026-12-14)
// แทนแบบเดิมที่เป็นแถวดิบของ `sales_leads` อย่างเดียว (มติ 2026-08-27) — ช่องเดิมยังอยู่ครบทุกช่อง
// แค่ย้ายเข้ากลุ่มตามขั้น · มีชีตสรุปกับชีตนัดประชุมเพิ่ม (ดู `leadReportWorkbook.js`)
//
// ⚠️ **ตัวจัดรูปอยู่ที่นี่ไฟล์เดียว** ไม่ใช่ในไฟล์ที่ต่อกับ exceljs — คอลัมน์กับการแปลงค่า
// เป็นกติกาของรายงาน ส่วนการวาดชีตเป็นเรื่องของเครื่องมือ แยกกันแล้วเทสต์ได้โดยไม่ต้อง
// สร้างไฟล์จริง · ตัวคิดขั้น/จำนวนวันอยู่ `leadFunnel.js`

import { MARKETING_OVERSEER_ROLES } from '@/lib/permissions';
import { businessDate } from '@/lib/businessDate';
import { businessDayKey, businessTimeKey } from '@/lib/datePeriods';
import { fmtDate } from '@/lib/format';
import { teamNameOf } from '@/lib/master/teams';
import { STAGE_LABELS } from '@/lib/salesPlanning';
import {
  LEAD_LOST_STAGE_LABELS, LEAD_PATH_LABELS, LEAD_STAGE_LABELS, leadAssigneeNames, leadFunnelOf,
} from '@/lib/sales/leadFunnel';
import {
  LEAD_CHANNEL_LABELS, LEAD_LOST_LABELS, LEAD_STATUS_LABELS, MEETING_MODE_LABELS, SERVICE_INTEREST_LABELS,
  leadActiveFollowUpAt,
} from '@/lib/sales/leads';

/* 🔴 ไฟล์นี้มี **ชื่อ เบอร์โทร อีเมล ของลูกค้า** — ต่างจากแท็บ KPI ที่เห็นแต่ตัวเลขรวม
   "ดูตัวเลขรวมได้" กับ "โหลดรายชื่อลูกค้าออกไปได้" เป็นคนละสิทธิ์ (มติผู้ใช้ 2026-08-27:
   เฉพาะ Marketing กับ Admin) ⇒ ผู้สังเกตการณ์/ผู้บริหารที่เห็นแท็บ KPI **ไม่ได้ไฟล์นี้**
   ⚠️ `ae_supervisor` ก็ไม่ได้ ทั้งที่เป็น superuser ในด่านอื่น — จึงห้ามเขียนเป็น
   `isSuperuser(role) || role === 'marketing'` ที่จะกว้างกว่าที่ตกลงไว้เงียบ ๆ
   ⭐ **CD/CM ได้ด้วย** (มติผู้ใช้ 2026-09-24: สองตำแหน่งนี้ถือสิทธิ์ของ MKT · MARKETING_OVERSEER_ROLES) —
      ห้ามเปลี่ยนเป็น `isSalesManager` ซึ่งรวม AE Sup */
export function canExportLeadReport(role) {
  return role === 'admin' || role === 'marketing' || MARKETING_OVERSEER_ROLES.includes(role);
}

/* ค่าวันเวลาของแถวเป็นสตริง **เวลาไทย** — `YYYY-MM-DD` (วันล้วน) หรือ `YYYY-MM-DD HH:MM` (จุดเวลา)
   ⚠️ แปลงโซนที่นี่ที่เดียว · ตัววาดเอาสตริงนี้ไปตรึงเป็นวันที่ของ Excel ตรง ๆ โดยไม่คิดโซนซ้ำ
   (timestamptz เก็บเป็น UTC ⇒ ปล่อยให้แปลงเองวันจะเลื่อนช่วงเที่ยงคืนถึง 7 โมงเช้า — โรคเดียวกับที่แก้ไปทั้งระบบ) */
const day = (value) => (value ? businessDate(value) : '');
const moment = (value) => (value ? `${businessDayKey(value)} ${businessTimeKey(value)}` : '');

const money = (value) => (value == null || value === '' ? null : Number(value));
const yes = (value) => (value ? 'ใช่' : '');
const joined = (rows, pick, glue = ', ') => rows.map(pick).filter(Boolean).join(glue);

/** คอลัมน์ของชีต "รายลีด" แบ่งกลุ่มตามขั้น — ลำดับนี้คือลำดับในไฟล์
 *  `width` เป็นหน่วยของ exceljs (ประมาณจำนวนตัวอักษร) · `type`: money | datetime | date | days */
export const LEAD_REPORT_GROUPS = [
  { key: 'lead', label: 'ลีด', columns: [
    { key: 'code', label: 'รหัสลีด', width: 20 },
    { key: 'contactName', label: 'ชื่อลูกค้า บริษัท/บุคคล', width: 26 },
    { key: 'company', label: 'บริษัท / แบรนด์', width: 24 },
    { key: 'phone', label: 'โทรศัพท์', width: 14 },
    { key: 'email', label: 'อีเมล', width: 24 },
    { key: 'channel', label: 'ช่องทาง', width: 11 },
    { key: 'serviceInterest', label: 'บริการที่สนใจ', width: 16 },
    { key: 'budget', label: 'งบต่ำสุด', width: 14, type: 'money' },
    { key: 'budgetMax', label: 'งบสูงสุด', width: 14, type: 'money' },
    { key: 'createdAt', label: 'สร้างลีดเมื่อ', width: 17, type: 'datetime' },
    { key: 'createdByName', label: 'ผู้กรอก', width: 18 },
    { key: 'screenedAt', label: 'คัดกรองเมื่อ', width: 17, type: 'datetime' },
    { key: 'status', label: 'สถานะลีดตอนนี้', width: 19 },
    { key: 'countable', label: 'นับในสรุป', width: 14 },
  ] },
  { key: 'assign', label: 'มอบหมาย', columns: [
    { key: 'assignedAt', label: 'มอบหมายครั้งแรก', width: 17, type: 'datetime' },
    { key: 'lastAssignedAt', label: 'มอบหมายล่าสุด (ถ้าเกิน 1 รอบ)', width: 17, type: 'datetime' },
    { key: 'assignRounds', label: 'รอบมอบหมาย', width: 16 },
    { key: 'bounces', label: 'ตีกลับ (ครั้ง)', width: 15 },
    { key: 'reassigns', label: 'เปลี่ยนคน (ครั้ง)', width: 18 },
    { key: 'team', label: 'ทีม', width: 12 },
    { key: 'assigneeName', label: 'ผู้รับผิดชอบตอนนี้', width: 22 },
    { key: 'assigneeTrail', label: 'ไล่ผู้รับผิดชอบ', width: 30 },
    { key: 'firstContactAt', label: 'ติดต่อครั้งแรก', width: 17, type: 'datetime' },
    { key: 'followUpAt', label: 'วันติดตามต่อ', width: 13, type: 'date' },
  ] },
  { key: 'meeting', label: 'นัดประชุม', columns: [
    { key: 'hasMeeting', label: 'เคยนัดประชุม', width: 16 },
    { key: 'meetingRecordedAt', label: 'บันทึกนัดครั้งแรก', width: 17, type: 'datetime' },
    { key: 'firstMeetingAt', label: 'วันเวลาประชุม', width: 17, type: 'datetime' },
    { key: 'meetingMode', label: 'รูปแบบ', width: 14 },
    { key: 'meetingCount', label: 'จำนวนครั้งนัด', width: 16 },
    { key: 'meetingAt', label: 'นัดถัดไป', width: 17, type: 'datetime' },
    { key: 'afterMeeting', label: 'ผลหลังประชุม', width: 28 },
    { key: 'meetingNotes', label: 'บันทึกการประชุม', width: 40 },
  ] },
  { key: 'path', label: 'ผลลีด', columns: [
    { key: 'path', label: 'ไปต่อ / ไม่ไปต่อ', width: 20 },
  ] },
  { key: 'deal', label: 'ดีล', columns: [
    { key: 'dealCount', label: 'จำนวนดีล', width: 14 },
    { key: 'dealCodes', label: 'รหัสดีล', width: 15 },
    { key: 'dealTitles', label: 'ชื่อดีล', width: 30 },
    { key: 'dealOwner', label: 'AE ดีล', width: 22 },
    { key: 'dealCreatedAt', label: 'เปิดดีลเมื่อ', width: 17, type: 'datetime' },
    { key: 'dealStages', label: 'ขั้นดีลตอนนี้', width: 16 },
    { key: 'forecast', label: 'FC (ก่อน VAT)', width: 18, type: 'money' },
    { key: 'forecastMonth', label: 'เดือน FC', width: 13 },
    { key: 'wonAmount', label: 'มูลค่า Won', width: 16, type: 'money' },
    { key: 'dealLostReason', label: 'เหตุผลดีล Lost', width: 24 },
  ] },
  { key: 'so', label: 'SO', columns: [
    { key: 'hasSo', label: 'ได้ SO', width: 11 },
    { key: 'soNumbers', label: 'เลข SO', width: 18 },
    { key: 'soApprovedAt', label: 'SO อนุมัติเมื่อ', width: 17, type: 'datetime' },
    { key: 'soPreVat', label: 'SO ก่อน VAT', width: 17, type: 'money' },
    { key: 'soTotal', label: 'SO รวม VAT', width: 17, type: 'money' },
    { key: 'soWaiting', label: 'SO ที่ยังไม่อนุมัติ', width: 18 },
  ] },
  { key: 'days', label: 'จำนวนวันแต่ละขั้น', columns: [
    { key: 'daysAssign', label: 'ลีด → มอบหมาย', width: 16, type: 'days' },
    { key: 'daysMeeting', label: 'มอบหมาย → นัด', width: 16, type: 'days' },
    { key: 'daysDeal', label: 'นัด → ดีล', width: 13, type: 'days' },
    { key: 'daysSo', label: 'ดีล → SO', width: 13, type: 'days' },
    { key: 'lastStage', label: 'ขั้นล่าสุดที่ไปถึง', width: 18 },
    { key: 'daysWaiting', label: 'ค้างที่ขั้นล่าสุดมาแล้ว (ยังเปิด)', width: 20, type: 'days' },
  ] },
  { key: 'total', label: 'วันสะสมจากสร้างลีด', columns: [
    { key: 'daysToMeeting', label: 'ถึงนัด', width: 12, type: 'days' },
    { key: 'daysToDeal', label: 'ถึงดีล', width: 12, type: 'days' },
    { key: 'daysToSo', label: 'ถึง SO', width: 12, type: 'days' },
  ] },
  { key: 'lost', label: 'Lost', columns: [
    { key: 'lostAt', label: 'ไม่ไปต่อเมื่อ', width: 17, type: 'datetime' },
    { key: 'lostStage', label: 'หลุดตอน', width: 22 },
    { key: 'lostReason', label: 'เหตุผลที่ไม่ไปต่อ', width: 24 },
    { key: 'lostDetail', label: 'รายละเอียดเหตุผล', width: 30 },
    { key: 'revisitAt', label: 'วันกลับมาถามใหม่', width: 21, type: 'date' },
    { key: 'daysToLost', label: 'วันจากสร้างลีด', width: 17, type: 'days' },
    { key: 'daysStuck', label: 'วันค้างที่ขั้นสุดท้าย', width: 21, type: 'days' },
  ] },
];
export const LEAD_REPORT_COLUMNS = LEAD_REPORT_GROUPS.flatMap((group) => group.columns);

/** คอลัมน์ของชีต "นัดประชุม" — หนึ่งนัดหนึ่งแถว */
export const LEAD_MEETING_GROUPS = [
  { key: 'lead', label: 'ลีด', columns: [
    { key: 'code', label: 'รหัสลีด', width: 20 },
    { key: 'contactName', label: 'ชื่อลูกค้า บริษัท/บุคคล', width: 26 },
    { key: 'company', label: 'บริษัท / แบรนด์', width: 24 },
  ] },
  { key: 'meeting', label: 'นัดประชุม', columns: [
    { key: 'round', label: 'ครั้งที่', width: 11 },
    { key: 'recordedAt', label: 'บันทึกเมื่อ', width: 17, type: 'datetime' },
    { key: 'meetingAt', label: 'วันเวลาประชุม', width: 17, type: 'datetime' },
    { key: 'mode', label: 'รูปแบบ', width: 14 },
    { key: 'assigneeName', label: 'ผู้รับผิดชอบ', width: 22 },
    { key: 'recordedBy', label: 'ผู้บันทึก', width: 22 },
    { key: 'note', label: 'บันทึกการประชุม', width: 60 },
  ] },
  { key: 'path', label: 'ผลลีด', columns: [
    { key: 'afterMeeting', label: 'ผลหลังประชุม', width: 28 },
  ] },
];
export const LEAD_MEETING_COLUMNS = LEAD_MEETING_GROUPS.flatMap((group) => group.columns);

/* ⚠️ ระบบไม่มีช่อง "ผลประชุม" — อนุมานจากปลายทางของลีด: เปิดดีล = ไปต่อ · ปิด = ไม่ไปต่อ + เหตุผล */
function afterMeetingText(lead, funnel) {
  if (!funnel.meetings.length) return '';
  const reason = funnel.path === 'lost' ? LEAD_LOST_LABELS[lead.disqualifiedCode] : null;
  return [LEAD_PATH_LABELS[funnel.path], reason].filter(Boolean).join(' · ');
}

const noteOf = (event) => String(event?.reason || '').trim();
const modeOf = (event) => MEETING_MODE_LABELS[event?.meetingMode] || event?.meetingMode || '';

/**
 * ลีดหนึ่งใบ → หนึ่งแถวของรายงาน
 * ⚠️ ป้ายทุกตัวมาจากทะเบียนกลาง (`LEAD_STATUS_LABELS` ฯลฯ) ไม่ใช่สะกดเองที่นี่ —
 * ไม่งั้นไฟล์ที่ส่งออกจะใช้คำคนละชุดกับหน้าจอ แล้วคนอ่านสองที่จะเถียงกันว่าอันไหนถูก
 * @param funnel ผลจาก `leadFunnelOf` (ไม่ส่ง = ใบที่ยังไม่มีประวัติ/ดีลเลย)
 */
export function leadReportRow(lead = {}, { teamNames = null, funnel = leadFunnelOf(lead) } = {}) {
  const { at, assign, meetings, deals, orders, days } = funnel;
  return {
    code: lead.id || '',
    contactName: lead.contactName || '',
    company: lead.company || '',
    phone: lead.phone || '',
    email: lead.email || '',
    channel: LEAD_CHANNEL_LABELS[lead.channel] || lead.channel || '',
    serviceInterest: SERVICE_INTEREST_LABELS[lead.serviceInterest] || lead.serviceInterest || '',
    budget: money(lead.budget),
    budgetMax: money(lead.budgetMax),
    createdAt: moment(lead.createdAt),
    createdByName: lead.createdByName || '',
    screenedAt: moment(lead.screenedAt),
    status: LEAD_STATUS_LABELS[lead.status] || lead.status || '',
    countable: yes(funnel.countable),

    assignedAt: moment(at.assigned),
    lastAssignedAt: moment(assign.lastAt),
    assignRounds: assign.rounds,
    bounces: assign.bounces,
    reassigns: assign.reassigns,
    team: teamNameOf(teamNames, lead.team) || '',
    assigneeName: funnel.assigneeName,
    assigneeTrail: assign.trail.join(' → '),
    firstContactAt: moment(lead.firstContactAt),
    /* ⭐ อ่านผ่าน `leadActiveFollowUpAt` ตัวเดียวกับตาราง/ตัวกรอง/การ์ดค้างคิว (มติเจ้าของ 19/10)
       🐞 ใบที่ปิดแล้ว (qualified/disqualified) ยังค้าง `followUpAt` ของรอบก่อน — การปิดไม่ล้างคอลัมน์
       (บน prod ~126 ใบ) ⇒ ไฟล์เคยโชว์วันเก่าที่ตารางซ่อนไปแล้ว · กรองในไฟล์ "วันติดตามต่อ < วันนี้"
       ได้ใบที่จบไปแล้วปนมาเป็น "เลยกำหนด" ไม่ตรงกับเลขบนการ์ด
       ⚠️ แก้ฝั่งอ่านเท่านั้น ไม่ล้างคอลัมน์/ไม่ backfill (มติเดียวกัน) — ช่องว่าง = ไม่มีคำสัญญาที่ยังเดิน */
    followUpAt: day(leadActiveFollowUpAt(lead)),

    hasMeeting: yes(meetings.length),
    meetingRecordedAt: moment(at.meeting),
    firstMeetingAt: moment(meetings[0]?.eventAt),
    meetingMode: modeOf(meetings[0]),
    meetingCount: meetings.length,
    meetingAt: moment(lead.meetingAt),
    afterMeeting: afterMeetingText(lead, funnel),
    meetingNotes: meetings.filter(noteOf).map((e) => `[${fmtDate(e.createdAt)}] ${noteOf(e)}`).join('\n---\n'),

    path: LEAD_PATH_LABELS[funnel.path],

    dealCount: deals.length,
    dealCodes: joined(deals, (d) => d.code || d.id),
    dealTitles: joined(deals, (d) => d.title, ' / '),
    dealOwner: [...new Set(deals.map((d) => d.ownerName).filter(Boolean))].join(', '),
    dealCreatedAt: moment(at.deal),
    dealStages: joined(deals, (d) => STAGE_LABELS[d.stage] || d.stage),
    forecast: funnel.forecast,
    forecastMonth: [...new Set(deals.map((d) => d.forecastMonth).filter(Boolean))].join(', '),
    wonAmount: funnel.wonAmount,
    dealLostReason: joined(deals.filter((d) => d.stage === 'lost'), (d) => d.lostReason, ' / '),

    hasSo: yes(orders.length),
    soNumbers: joined(orders, (o) => o.orderNumber),
    soApprovedAt: moment(at.so),
    soPreVat: funnel.soPreVat,
    soTotal: funnel.soTotal,
    soWaiting: joined(funnel.ordersWaiting, (o) => o.orderNumber),

    daysAssign: days.assign,
    daysMeeting: days.meeting,
    daysDeal: days.deal,
    daysSo: days.so,
    lastStage: LEAD_STAGE_LABELS[funnel.lastStage],
    daysWaiting: days.waitingNow,
    daysToMeeting: days.toMeeting,
    daysToDeal: days.toDeal,
    daysToSo: days.toSo,

    /* ทั้งกลุ่ม Lost ว่างเมื่อใบยังไม่ปิด — ใบที่ดึงกลับมายังค้างรหัส/ข้อความของรอบก่อนบนแถว */
    lostAt: moment(funnel.lostAt),
    lostStage: funnel.lost ? LEAD_LOST_STAGE_LABELS[funnel.lastStage] : '',
    lostReason: funnel.lost ? (LEAD_LOST_LABELS[lead.disqualifiedCode] || '') : '',
    lostDetail: funnel.lost ? String(lead.disqualifiedReason || '').trim() : '',
    /* ⚠️ เฉพาะใบที่ปิดไม่ไปต่ออยู่ — ลีดไม่ไปต่อที่ถูกผูกดีลย้อนหลัง (มติ 2026-09-22) เป็น
       "เปิดลูกค้าแล้ว" แต่คงวันกลับมาถามใหม่ไว้บนแถว (ถอดแล้วต้องกลับไปครบ) ⇒ ห้ามโผล่ในไฟล์ */
    revisitAt: funnel.lost ? day(lead.revisitAt) : '',
    daysToLost: days.toLost,
    daysStuck: days.stuckBeforeLost,
  };
}

/** นัดทุกครั้งของลีดหนึ่งใบ → แถวของชีต "นัดประชุม" */
export function leadMeetingRows(lead = {}, funnel = leadFunnelOf(lead)) {
  return funnel.meetings.map((event, index) => ({
    code: lead.id || '',
    contactName: lead.contactName || '',
    company: lead.company || '',
    round: index + 1,
    recordedAt: moment(event.createdAt),
    meetingAt: moment(event.eventAt),
    mode: modeOf(event),
    assigneeName: event.assigneeName || funnel.assigneeName,
    recordedBy: event.createdByName || '',
    note: noteOf(event),
    afterMeeting: afterMeetingText(lead, funnel),
  }));
}

/** ลีดทั้งชุด + ของที่ผูก (จาก `loadLeadReportRelated`) → [{ lead, funnel }] */
export function leadReportEntries(leads = [], related = {}, { now = null } = {}) {
  const { eventsByLead = new Map(), dealsByLead = new Map(), ordersByDeal = new Map() } = related;
  const names = leadAssigneeNames(leads, [...eventsByLead.values()].flat());
  return leads.map((lead) => {
    const deals = dealsByLead.get(lead.id) || [];
    return {
      lead,
      funnel: leadFunnelOf(lead, {
        events: eventsByLead.get(lead.id) || [],
        deals,
        orders: deals.flatMap((deal) => ordersByDeal.get(deal.id) || []),
        names,
        now,
      }),
    };
  });
}

/** ชื่อไฟล์ — วันไทยเสมอ และบอกช่วงที่ขอไว้ในชื่อ เพื่อไม่ให้ไฟล์สองช่วงชนกันในโฟลเดอร์เดียว */
export function leadReportFilename({ from, to, period = null } = {}) {
  // ชื่อตามงวดบนจอ: เดือน = 2026-09 · ทั้งปี = 2026 · ช่วงวัน = from_to
  const span = period?.mode === 'month' ? period.month
    : period?.mode === 'year' ? period.year
      : from && to ? `${from}_${to}` : 'ทั้งหมด';
  return `leads_${span}.xlsx`;
}
