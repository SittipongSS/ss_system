// ── ป้ายทีมข้างชื่อ "คน" = ทุกทีมที่สังกัด ทีมหลักขึ้นก่อน (มติเจ้าของ 30/11/2026) ───────────────────
//
// เจ้าของถาม 30/11: "คนที่อยู่หลายทีม ควรโชว์หลายทีมไหม และควรโชว์ทั้งระบบ" — คำตอบแยกสองชนิด:
//   · ทีมของ **งาน** (ดีล/คำร้อง/เป้า/ใบสั่งขาย) มีทีมเดียวเสมอ — ยอดนับเข้าทีมเดียว (ADR 0015) ไม่แตะ
//   · ทีมข้าง **ชื่อคน** ต้องครบทุกทีม — เดิมหกจุดพิมพ์แค่ทีมหลัก ⇒ AE ที่อยู่ ODM+SV ขึ้นว่า "ODM"
//     ตอนกำลังเปิดดีลให้ SV · ตาราง KPI ลีดหยิบทีมของลีดใบแรกที่เจอ (สุ่มตามลำดับแถว)
//
// ไฟล์นี้คุม: ตัวช่วยกลาง (ลำดับ · ตัวคั่น · ชื่อจากทะเบียน) + ทุกจุดที่แก้ไม่ถอยกลับไปทีมหลักตัวเดียว
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { userTeamsPrimaryFirst } from './permissions.js';
import { teamListLabel, teamNameOf } from './master/teams.js';
import { personTeamsLabel } from './master/salesTeamRegistry.js';
import { buildSignatureCoverage } from './admin/signatureCoverage.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(SRC, rel), 'utf8');

const REGISTRY = [
  { code: 'ODM', name: 'New ODM' },
  { code: 'KA', name: 'Key Account' },
  { code: 'SV', name: 'Services' },
];

/* ── ตัวช่วยกลาง ─────────────────────────────────────────────────────────── */

test('userTeamsPrimaryFirst: ทีมหลักขึ้นก่อนเสมอ แม้ใน teams จะอยู่ตำแหน่งหลัง', () => {
  assert.deepEqual(userTeamsPrimaryFirst({ team: 'SV', teams: ['ODM', 'SV'] }), ['SV', 'ODM']);
  assert.deepEqual(userTeamsPrimaryFirst({ team: 'ODM', teams: ['ODM', 'SV'] }), ['ODM', 'SV']);
});

test('userTeamsPrimaryFirst: บัญชีเก่าที่มีแต่ team · ไม่มีทีม · ทีมเดียว — พฤติกรรมเดิม', () => {
  assert.deepEqual(userTeamsPrimaryFirst({ team: 'KA' }), ['KA']);
  assert.deepEqual(userTeamsPrimaryFirst({ team: 'KA', teams: ['KA'] }), ['KA']);
  assert.deepEqual(userTeamsPrimaryFirst({ team: null, teams: [] }), []);
  assert.deepEqual(userTeamsPrimaryFirst(null), []);
});

test('userTeamsPrimaryFirst: ไม่มีทีมซ้ำ แม้ทีมหลักจะอยู่ใน teams ด้วย', () => {
  assert.deepEqual(userTeamsPrimaryFirst({ team: 'SV', teams: ['SV', 'KA', 'SV'] }), ['SV', 'KA']);
});

test('teamListLabel: คั่นด้วยจุลภาค ไม่ใช่ " · " (ตัวคั่น "รหัส · ชื่อ" ของทั้งระบบ)', () => {
  const label = teamListLabel(['ODM', 'SV'], (code) => teamNameOf(new Map(REGISTRY.map((t) => [t.code, t.name])), code));
  assert.equal(label, 'New ODM, Services');
  assert.ok(!label.includes(' · '), '"ODM · SV" อ่านได้ว่าทีมเดียวชื่อ SV');
  assert.equal(teamListLabel([]), '');
  assert.equal(teamListLabel(['KA']), 'KA', 'ไม่ส่งตัวแปล = รหัสดิบ');
});

test('personTeamsLabel: ชื่อจริงจากทะเบียน ทีมหลักขึ้นก่อน · ไม่อยู่ในทะเบียน = รหัสดิบ · ไม่มีทีม = ว่าง', () => {
  assert.equal(personTeamsLabel({ team: 'ODM', teams: ['ODM', 'SV'] }, REGISTRY), 'New ODM, Services');
  assert.equal(personTeamsLabel({ team: 'SV', teams: ['ODM', 'SV'] }, REGISTRY), 'Services, New ODM');
  assert.equal(personTeamsLabel({ team: 'ZZ', teams: ['ZZ'] }, REGISTRY), 'ZZ');
  assert.equal(personTeamsLabel({ team: null, teams: [] }, REGISTRY), '');
  assert.equal(personTeamsLabel({ team: 'KA', teams: ['KA'] }, null), 'KA', 'ทะเบียนยังไม่มา = รหัสดิบ ไม่ใช่ว่าง');
});

/* ── รายงานความพร้อมลายเซ็น — API ต้องส่งทุกทีมให้จอ ─────────────────────── */

test('buildSignatureCoverage: แถวมี teams ครบทุกทีม (จอเอาไปโชว์) และ team ยังเป็นทีมหลัก', () => {
  const { rows } = buildSignatureCoverage({
    users: [{ id: 'U-2T', name: 'AE สองทีม', role: 'ae', team: 'ODM', teams: ['ODM', 'SV'] }],
    activeSignatureUserIds: new Set(),
    dealCounts: new Map(),
    pendingCounts: new Map(),
    submittableCounts: new Map(),
  });
  assert.deepEqual(rows[0].teams, ['ODM', 'SV']);
  assert.equal(rows[0].team, 'ODM');
});

/* ── จุดที่แก้ทั้งหก — ห้ามถอยกลับไปพิมพ์ทีมหลักตัวเดียว ───────────────────── */

test('ฟอร์มดีล: ช่องเลือกเจ้าของใช้ PersonSelect (โชว์ทุกทีม) และเจ้าของแบบล็อกโชว์ทุกทีม', () => {
  const src = read('components/salesPlanning/DealFormFields.js');
  assert.ok(!src.includes('`${owner.name} · ${owner.team}`'), 'ห้ามกลับไปพิมพ์ "ชื่อ · ทีมหลัก" เอง');
  assert.ok(!/lockedOwner\.team \?/.test(src), 'เจ้าของแบบล็อกต้องไม่โชว์แค่ทีมหลัก');
  assert.match(src, /<PersonSelect\s+users=\{owners\}/);
  assert.match(src, /personTeamsLabel\(lockedOwner\)/);
});

test('ช่องเลือกคนตัวกลาง: บรรทัดใต้ชื่อใช้ป้ายกลาง (ทีมหลักขึ้นก่อน · จุลภาค)', () => {
  const src = read('components/ui/PersonSelect.js');
  assert.match(src, /personTeamsLabel\(u\)/);
  assert.ok(!src.includes('.join(" + ")'), 'ตัวคั่นทีมของคนต้องเป็นตัวเดียวกันทั้งระบบ');
});

test('หน้าโอนงาน · รายงานลายเซ็น · KPI ลีด · สหมิตร: ป้ายทีมของคนมาจากตัวช่วยกลาง', () => {
  const handover = read('app/users/[id]/handover/page.js');
  assert.ok(!handover.includes('from.team ? `ทีม ${from.team}`'));
  assert.match(handover, /personTeamsLabel\(from, teamRegistry\)/);

  const signature = read('app/settings/signature-coverage/page.js');
  assert.ok(!signature.includes('row.team ? teamLabelNow(row.team)'));
  assert.match(signature, /personTeamsLabel\(row\)/);

  /* 🐞 เดิม a.team = ทีมของลีดใบแรกที่เจอ ⇒ คนสองทีมขึ้นทีมไหนก็ได้ · ต้องอ่านจากทะเบียนคน */
  const kpi = read('components/salesPlanning/dashboard/KpiLeadsTab.js');
  assert.ok(!kpi.includes('a.team ? teamLabelNow(a.team)'));
  assert.match(kpi, /personTeamsLabel\(directory\.find\(\(p\) => p\.id === a\.assigneeId\)/);

  const sahamit = read('app/sahamit/forecast/page.js');
  assert.ok(!sahamit.includes('u.team ? ` (${u.team})`'));
  assert.match(sahamit, /personTeamsLabel\(u\)/);
});

test('ไฟล์ Excel พยากรณ์ยอด: หัวไฟล์บอกทุกทีมของคนดาวน์โหลด (แถวในไฟล์มาจากทุกทีมที่สังกัด)', () => {
  const src = read('app/api/sales-planning/forecast-report/route.js');
  assert.ok(!src.includes('user.team ? `ทีม ${teamNameOf(teamNames, user.team)}`'));
  assert.match(src, /teamListLabel\(userTeamsPrimaryFirst\(user\)/);
});

/* ── ทีมของ "งาน" ยังทีมเดียว — การ์ดดีลบอกให้ชัดว่าเป็นของดีล ไม่ใช่ของคน ───── */

test('การ์ดลูกค้าและเจ้าของดีล: ชิปทีมเขียนว่า "ดีลของทีม" และยังเป็นทีมเดียวของดีล', () => {
  const src = read('app/sales-planning/deals/[id]/page.js');
  assert.match(src, /ดีลของทีม \{teamLabelNow\(deal\.team\)\}/);
  assert.ok(!src.includes('<span className="ui-badge">ทีม {deal.team}</span>'), 'ชิปเดิมอ่านเหมือนทีมของเจ้าของดีล');
  // หัวหน้าดีลวาง "ทีม" คู่ "ผู้ดูแล (AE)" — ต้องบอกว่าเป็นของดีลเหมือนกัน
  assert.match(src, /label: "ทีมของดีล", value: naText\(deal\.team \? teamLabelNow\(deal\.team\) : null\)/);
  assert.ok(!src.includes('label: "ทีม", value: naText(deal.team)'));
});
