// ── ดีลจาก FC สหมิตรต้องครบเท่าดีลจากฟอร์ม (มติเจ้าของ 03/12/2026 "แก้ปุ่มก่อน") ─────────────────────
//
// 🐞 เดิมปุ่มสร้างดีลเขียน sales_deals ตรง: ไม่มีรหัส DL- · ไม่มีหมวด/แถวมูลค่า · ไม่มี AC/Sup · ไม่มีไทม์ไลน์
//    ⇒ ค้นด้วยรหัสไม่เจอ · รายงาน FC รายหมวดกองที่ "ไม่ระบุหมวด" · เปิดฟอร์มแก้ดีลแล้วบันทึกไม่ได้
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sahamitFcProductGaps, sahamitFcValueItem } from './fcDealValue.js';
import { normalizeDealValueItems } from '../sales/dealValueItems.js';
import { missingDealFieldKeys } from '../sales/dealRequiredFields.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const codeOnly = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const ROUTE = '../../app/api/sahamit/forecast/rounds/[id]/create-sales-deal/route.js';

// สินค้าสมมติ — รูปเดียวกับ loadSahamitProducts (price = ราคาผลิต)
const perfume = { fgCode: 'FG-TEST-01-002-0001', categoryCode: '01-002', price: 35.5, volume: 20, volumeUnit: 'ML' };

test('แถวมูลค่า = หมวด · จำนวน × ราคาผลิต · หน่วยชิ้น · ผ่านตัวตรวจเดียวกับฟอร์มดีล', () => {
  const item = sahamitFcValueItem(perfume, 3000);
  assert.deepEqual(item, {
    categoryCode: '01-002', qty: 3000, unit: 'ชิ้น', unitPrice: 35.5, volume: 20, volumeUnit: 'ml', note: null,
  });
  const { items, total, error } = normalizeDealValueItems([item]);
  assert.equal(error, null);
  assert.equal(total, 106500);
  assert.equal(items[0].amount, 106500);
});

test('ขนาดต่อหน่วย: หน่วยนอกลิสต์กลาง/หมวดไม่มีของให้วัด = ไม่ใส่ (ไม่ทำให้ทั้งชุดล้ม)', () => {
  const odd = sahamitFcValueItem({ ...perfume, volumeUnit: 'cc' }, 10);
  assert.equal(odd.volume, null);
  assert.equal(odd.volumeUnit, null);
  const service = sahamitFcValueItem({ ...perfume, categoryCode: '04-001' }, 10);
  assert.equal(service.volume, null);
  assert.equal(normalizeDealValueItems([odd]).error, null);
});

test('ทะเบียนขาดหมวด/ราคาผลิต = บอกครบทุกข้อ · ราคา 0 ถือว่ามีราคา', () => {
  assert.deepEqual(sahamitFcProductGaps(perfume), []);
  assert.deepEqual(sahamitFcProductGaps({ ...perfume, categoryCode: null, price: null }), ['ไม่มีหมวดสินค้า', 'ไม่มีราคาผลิต']);
  assert.deepEqual(sahamitFcProductGaps({ ...perfume, price: 0 }), []);
  assert.deepEqual(sahamitFcProductGaps(null), ['ไม่พบในทะเบียนสินค้าของลูกค้า']);
});

test('ดีลที่ปุ่มสร้างมีครบทุกช่องที่ฟอร์มแก้ดีลบังคับ', () => {
  const create = codeOnly(read(ROUTE));
  // ช่องที่ missingDealFieldKeys บังคับ — ทุกช่องต้องถูกเขียนตอนสร้าง
  const draft = { stage: 'qualified', valueItems: [{}], expectedCloseDate: 'x', startDate: 'x', endDate: 'x', acOwnerId: 'x', aeSupervisorId: 'x' };
  assert.deepEqual(missingDealFieldKeys(draft), []);
  assert.match(create, /stage: 'qualified'/);
  assert.match(create, /saveDealValueItems\(supabase, deal\.id, prepared\.items\)/);
  assert.match(create, /expectedCloseDate: lastDayOfMonth\(forecastMonth\)/);
  assert.match(create, /startDate,\s*endDate,/);
  assert.match(create, /\.\.\.people\.patch,/);
  assert.match(create, /categoryCode: prepared\.categoryCode/);
});

test('route ใช้ตัวกลางชุดเดียวกับฟอร์มดีล — รหัส DL · AC/Sup · แถวมูลค่า · ไทม์ไลน์', () => {
  const create = codeOnly(read(ROUTE));
  assert.match(create, /insertRowWithEntityCode\(supabase, 'DL', dealRow\)/);
  assert.doesNotMatch(create, /\.from\('sales_deals'\)\.insert\(/, 'ห้าม insert ตรง — ได้ code null');
  assert.match(create, /resolveDealPeople\(supabase, \{ body, team: ownerTeam, required: true \}\)/);
  assert.match(create, /prepareDealValueItems\(\[sahamitFcValueItem\(productOf\(line\), Number\(line\.qty \|\| 0\)\)\]\)/);
  assert.match(create, /buildDealTimelineRows\(supabase, deal\)/);
  assert.match(create, /projectValue: prepared\.projectValue/);
});

test('ตรวจครบทุกใบก่อน insert ใบแรก — คน · ทะเบียน · แถวมูลค่า', () => {
  const create = codeOnly(read(ROUTE));
  const firstInsert = create.indexOf("insertRowWithEntityCode(supabase, 'DL'");
  for (const gate of ['resolveDealPeople(', 'sahamitFcProductGaps(', 'prepareDealValueItems(']) {
    const at = create.indexOf(gate);
    assert.ok(at > 0 && at < firstInsert, `${gate} ต้องมาก่อน insert`);
  }
});

test('ล้มกลางทาง (ตารางเชื่อม/แถวมูลค่า) = ถอยทั้งชุด รวมไทม์ไลน์ลอย', () => {
  const create = codeOnly(read(ROUTE));
  assert.match(create, /\.from\('project_tasks'\)\.delete\(\)\.in\('dealId', ids\)\.is\('projectId', null\)/);
  assert.match(create, /const \{ error: dealsError \} = await supabase\.from\('sales_deals'\)\.delete\(\)\.in\('id', ids\)/);
  assert.equal((create.match(/await rollback\(/g) || []).length, 3, 'insert ดีล · ตารางเชื่อม · แถวมูลค่า');
});

test('โมดัลใช้ช่อง AC/Sup ตัวเดียวกับฟอร์มดีล และส่งไปให้ server', () => {
  const page = codeOnly(read('../../app/sahamit/forecast/page.js'));
  const form = codeOnly(read('../../components/salesPlanning/DealFormFields.js'));
  for (const src of [page, form]) assert.match(src, /useDealPeopleFields\(\{/);
  assert.match(page, /team: SAHAMIT_DEAL_TEAM/);
  assert.match(page, /JSON\.stringify\(\{ lineIds: selection\.ids, ownerId: dealOwnerId, \.\.\.dealPeople \}\)/);
  assert.match(page, /sahamitFcProductGaps\(p\)/);
});
