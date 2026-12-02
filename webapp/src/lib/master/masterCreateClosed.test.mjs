// ⛔ มติเจ้าของ 01/12/2026 — ปิดการเพิ่มลูกค้าและสินค้า (FG) ใหม่ในระบบนี้ ทุกคนรวม admin
// เหตุ: ERP ของอีกทีมแจกเลข AR/FG ชุดเดียวกัน ⇒ สองระบบออกเลขชนกัน
// ปิดแค่ "เพิ่มแถวใหม่" — ดู/แก้/อนุมัติ/ลบของเดิมยังทำได้ · สินค้า 04-003 ค่าภาษีสรรพสามิตที่ระบบสร้างเองไม่ปิด
// 🔓 02/12/2026 เจ้าของสั่งเปิดชั่วคราว ⇒ สวิตช์ว่าง · ด่านทุกชั้นยังอยู่ (เทสต์ล็อกด่านด้วยลิสต์ปิดที่ส่งเข้าไปเอง)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MASTER_CREATE_CLOSED, MASTER_CREATE_CLOSED_REASON, MASTER_CREATE_GATED, isMasterCreateClosed, masterCreateBlocker,
} from '@/lib/permissions';
import { apiWriteAllowed, closedMasterCreate, masterCreateEntity } from '../../proxy.js';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('สวิตช์เปิดอยู่ชั่วคราว (02/12) — เพิ่มลูกค้า/สินค้าได้ · เหตุภาษาไทยยังเก็บไว้ให้ปิดกลับได้ที่สวิตช์เดียว', () => {
  assert.deepEqual([...MASTER_CREATE_CLOSED], []);
  for (const entity of ['customers', 'products', 'scents']) {
    assert.equal(isMasterCreateClosed(entity), false, entity);
    assert.equal(masterCreateBlocker(entity), '', entity);
  }
  assert.deepEqual([...MASTER_CREATE_GATED].sort(), ['customers', 'products']);
  assert.match(MASTER_CREATE_CLOSED_REASON.customers, /ปิดการเพิ่มลูกค้าใหม่/);
  assert.match(MASTER_CREATE_CLOSED_REASON.products, /ปิดการเพิ่มสินค้า/);
});

test('proxy: สวิตช์เปิด ⇒ POST ลูกค้า/สินค้า ผ่าน (ไม่ตอบ 403)', () => {
  for (const path of ['/api/customers', '/api/master/customers', '/api/products', '/api/master/products']) {
    assert.equal(closedMasterCreate('POST', path), null, path);
  }
});

test('proxy: ตอนปิด ปิดเฉพาะ POST ที่ตัวรายการ (รวมชื่อ alias /api/master) — แก้/ลบ/อ่าน/เส้นลูก ไม่โดน', () => {
  const closed = MASTER_CREATE_GATED;
  for (const [path, entity] of [
    ['/api/customers', 'customers'], ['/api/customers/', 'customers'], ['/api/master/customers', 'customers'],
    ['/api/products', 'products'], ['/api/products/', 'products'], ['/api/master/products', 'products'],
  ]) {
    assert.equal(masterCreateEntity('POST', path), entity, path);
    assert.equal(closedMasterCreate('POST', path, closed), entity, path);
    assert.equal(closedMasterCreate('post', path, closed), entity, `${path} (ตัวเล็ก)`);
  }
  assert.equal(closedMasterCreate('POST', '/api/customers', ['products']), null, 'ปิดแยกรายตัวได้');
  for (const method of ['GET', 'PATCH', 'PUT', 'DELETE']) {
    assert.equal(closedMasterCreate(method, '/api/customers', closed), null, method);
    assert.equal(closedMasterCreate(method, '/api/products', closed), null, method);
  }
  for (const path of [
    '/api/customers/c1', '/api/customers/next-code', '/api/customers/by-tax-id', '/api/customers/c1/fg-recode',
    '/api/products/p1', '/api/products/p1/spec', '/api/products/next-code', '/api/master/products/p1',
    '/api/customersx', '/api/product-types', '/api/scents', '/api/sales-planning/quotations', '', null,
  ]) {
    assert.equal(closedMasterCreate('POST', path, closed), null, String(path));
  }
});

test('proxy: ด่านปิดเพิ่มใหม่อยู่ก่อน lockdown (admin ผ่าน lockdown ทุกเส้น) และตอบ 403 พร้อมเหตุ', () => {
  const src = read('../../proxy.js');
  const closedAt = src.indexOf('closedMasterCreate(request.method, path)');
  const lockAt = src.indexOf('if (user && !isLogin && lockedOut(');
  assert.ok(closedAt > 0 && lockAt > closedAt, 'ด่านปิดต้องมาก่อน lockdown — มติปิดรวม admin');
  const block = src.slice(closedAt, lockAt);
  assert.match(block, /masterCreateBlocker\(closedCreate\)/);
  assert.match(block, /status: 403/);
  // ด่านเดิมยังปล่อย admin เพิ่มได้ — ตัวที่ปิดจริงคือด่านใหม่ ไม่ใช่ apiWriteAllowed (สิทธิ์เดิมไม่ถูกแตะ เปิดคืนได้ที่สวิตช์เดียว)
  assert.equal(apiWriteAllowed('POST', '/api/customers', 'admin'), true);
});

/* handler import ตรง ๆ ใน node test ไม่ได้ (next/headers) ⇒ ล็อกที่ซอร์ส · alias /api/master/* re-export POST ตัวเดียวกัน (aliasCoverage.test) */
test('handler: POST ลูกค้า/สินค้า ตอบ 403 พร้อมเหตุ ก่อนแตะฐานหรือผู้ใช้ (devBypass ข้าม proxy)', () => {
  for (const [file, entity] of [['../../app/api/customers/route.js', 'customers'], ['../../app/api/products/route.js', 'products']]) {
    const src = read(file);
    const post = src.slice(src.indexOf('export async function POST'));
    const gateAt = post.indexOf(`const closedReason = masterCreateBlocker('${entity}');`);
    assert.ok(gateAt > 0, `${entity}: ไม่มีด่านปิดใน handler`);
    assert.ok(gateAt < post.indexOf('getSupabaseAdmin()'), `${entity}: ด่านต้องมาก่อนเปิดฐาน — โหมด auto จองเลขแล้วคืนไม่ได้`);
    assert.ok(gateAt < post.indexOf('getCurrentUser()'), `${entity}: ปิดรวม admin — ไม่ดูว่าใครเรียก`);
    assert.match(post.slice(gateAt, gateAt + 200), /if \(closedReason\) return Response\.json\(\{ error: closedReason \}, \{ status: 403 \}\);/);
  }
  for (const alias of ['../../app/api/master/customers/route.js', '../../app/api/master/products/route.js']) {
    assert.match(read(alias), /export \{ GET, POST \} from "\.\.\/\.\.\/(customers|products)\/route";/, alias);
  }
});

test('จอ: ปุ่มเพิ่ม/ขึ้นทะเบียนยังอยู่ แต่ถามเหตุจากตัวเดียวกับ API (กดแล้วบอกเหตุ)', () => {
  assert.match(read('../../app/database/customers/page.js'), /<GatedAction blocker=\{masterCreateBlocker\("customers"\)\}[^>]*onClick=\{openForm\}/);
  const products = read('../../app/database/products/page.js');
  assert.match(products, /<GatedAction blocker=\{masterCreateBlocker\("products"\)\}[^>]*onClick=\{openForm\}/);
  // ลิงก์ ?prefill=costing เดิมไม่เปิดฟอร์มเปล่าให้กรอกเสียแรง
  const prefill = products.slice(products.indexOf('params.get("prefill")'), products.indexOf('openForm().then('));
  assert.match(prefill, /masterCreateBlocker\("products"\)/);
  assert.match(read('../../app/sa/costing/[id]/page.js'), /<GatedAction[^>]*blocker=\{masterCreateBlocker\("products"\)\}[^>]*onClick=\{\(\) => registerFg\(item\)\}/);
});

test('ไม่ปิด: สินค้า 04-003 ค่าภาษีสรรพสามิตที่ระบบสร้างเอง (รหัสจาก AR ไม่ใช้เลขรัน FG — มติ 01/12)', () => {
  const src = read('../excise/exciseChargeProduct.js');
  assert.doesNotMatch(src, /masterCreateBlocker|isMasterCreateClosed/);
  assert.match(src, /\.from\('products'\)\s*\.insert/);
});
