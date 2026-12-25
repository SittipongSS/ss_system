import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXCISE_SOURCE_ORDER_ACTIONS, SYSTEM_STOPPED, SYSTEM_STOP_LOOKUP_FAILED, SYSTEM_STOP_MESSAGE, stopRule, systemStopBlock,
} from './systemStop.js';

/* ฐานจำลอง: รองรับ .select().eq().neq().limit() เท่าที่ด่านใช้ */
const DB = {
  quotations: [{ id: 'Q-EXC', origin: 'excise' }, { id: 'Q-1', origin: 'pipeline' }],
  sales_orders: [{ id: 'S-EXC', origin: 'excise' }, { id: 'S-1', origin: 'pipeline' }],
  excise_registrations: [
    { id: 'R-1', status: 'draft', productId: 'P-OPEN', customerId: 'C-OPEN' },
    { id: 'R-2', status: 'approved', productId: 'P-DONE', customerId: 'C-DONE' },
  ],
  dept_requests: [
    { id: 'RQ-EXC', quotationId: 'Q-EXC', salesOrderId: null }, { id: 'RQ-EXC-SO', quotationId: null, salesOrderId: 'S-EXC' },
    { id: 'RQ-1', quotationId: 'Q-1', salesOrderId: 'S-1' }, { id: 'RQ-RD', quotationId: null, salesOrderId: null },
  ],
  dept_request_items: [{ id: 'RI-EXC', requestId: 'RQ-EXC' }, { id: 'RI-1', requestId: 'RQ-1' }],
  attachments: [{ id: 'A-REG', entityType: 'registration', entityId: 'R-1' }, { id: 'A-DEAL', entityType: 'deal', entityId: 'D-1' }],
  entity_updates: [{ id: 'U-REG', entityType: 'excise_registration', entityId: 'R-1' }, { id: 'U-LEAD', entityType: 'lead', entityId: 'L-1' }],
};
const fakeDb = {
  from(table) {
    let rows = DB[table];
    assert.ok(rows, `ด่านอ่านตารางที่ไม่ได้เตรียมไว้: ${table}`);
    const query = {
      select: () => query,
      eq: (column, value) => { rows = rows.filter((row) => row[column] === value); return query; },
      neq: (column, value) => { rows = rows.filter((row) => row[column] !== value); return query; },
      limit: async (n) => ({ data: rows.slice(0, n), error: null }),
    };
    return query;
  },
};
const gate = (method, path, body = {}, extra = {}) => systemStopBlock({
  method, path, supabase: fakeDb, readBody: async () => body, stopped: true, ...extra,
});
const passes = async (method, path, body) => assert.equal(await gate(method, path, body), null, `ต้องผ่าน: ${method} ${path}`);
const blocked = async (method, path, body) => assert.deepEqual(
  await gate(method, path, body), { status: 403, error: SYSTEM_STOP_MESSAGE }, `ต้องปิด: ${method} ${path}`,
);

test('สวิตช์เปิดอยู่ (มติเจ้าของ 25/12/2026) — จะเปิดระบบคืนต้องแก้บรรทัดนี้ด้วยความตั้งใจ', () => {
  assert.equal(SYSTEM_STOPPED, true);
});

test('อ่านได้ทุกเส้น', async () => {
  for (const path of ['/api/sales-planning/leads', '/api/finance/payments', '/api/sahamit/po']) {
    await passes('GET', path);
    await passes('HEAD', path);
  }
});

test('⭐ งานใหม่ทุกชนิดปิด', async () => {
  for (const path of [
    '/api/sales-planning/leads', '/api/sales-planning/deals', '/api/sales-planning/deals/D-1/quotations',
    '/api/sales-planning/sales-orders/historical', '/api/sales-planning/contracts', '/api/sales-planning/handover',
    '/api/customers', '/api/products', '/api/master/customers', '/api/master/products',
    '/api/sa/requests', '/api/service/visits', '/api/sahamit/po', '/api/pm/personal-tasks', '/api/teams',
    '/api/document-standards/x/draft', '/api/route-ที่ยังไม่มีใครเขียน',
  ]) await blocked('POST', path);
});

test('⭐ เงินของใบทั่วไปปิด (เจ้าของเลือก "เหลือแค่ สรรพสามิต") · ของใบค่าสรรพสามิตยังเดิน', async () => {
  await blocked('PATCH', '/api/sales-planning/sales-orders/S-1/installments', { action: 'report' });
  await passes('PATCH', '/api/sales-planning/sales-orders/S-EXC/installments', { action: 'report' });
});

test('⭐ เส้นใบค่าสรรพสามิตเดินได้จนจบ', async () => {
  await passes('POST', '/api/sales-planning/sales-orders/S-1/excise-quotation');
  for (const step of ['submit', 'approval', 'accept', 'withdraw', 'revise', 'cancel']) {
    await passes('POST', `/api/sales-planning/quotations/Q-EXC/${step}`);
    await blocked('POST', `/api/sales-planning/quotations/Q-1/${step}`);
  }
  await passes('PATCH', '/api/sales-planning/quotations/Q-EXC');
  await blocked('PATCH', '/api/sales-planning/quotations/Q-1');
  await passes('POST', '/api/sales-planning/sales-orders', { quotationId: 'Q-EXC' });
  await blocked('POST', '/api/sales-planning/sales-orders', { quotationId: 'Q-1' });
  await blocked('POST', '/api/sales-planning/sales-orders', {});
  for (const action of ['save', 'submit', 'approve', 'reject', 'cancel']) {
    await passes('PATCH', '/api/sales-planning/sales-orders/S-EXC', { action });
    await blocked('PATCH', '/api/sales-planning/sales-orders/S-1', { action });
  }
  for (const [method, path] of [
    ['POST', '/api/tax/orders/from-sales-order'], ['POST', '/api/orders'], ['PATCH', '/api/orders/O-1'],
    ['POST', '/api/excise-registrations'], ['PATCH', '/api/tax/registrations/R-1'], ['DELETE', '/api/excise-registrations/R-1'],
  ]) await passes(method, path);
});

test('⭐ คำร้องขอเอกสารวางบิลของใบค่าสรรพสามิตเดินได้ · คำร้องอื่นปิด', async () => {
  await passes('POST', '/api/sa/requests', { kind: 'billing_doc', quotationId: 'Q-EXC' });
  await blocked('POST', '/api/sa/requests', { kind: 'billing_doc', quotationId: 'Q-1' });
  await blocked('POST', '/api/sa/requests', { kind: 'scent_dev', quotationId: 'Q-EXC' });
  await blocked('POST', '/api/sa/requests', { kind: 'info' });
  for (const id of ['RQ-EXC', 'RQ-EXC-SO']) {
    await passes('PATCH', `/api/sa/requests/${id}`, { action: 'close' });
    await passes('PATCH', `/api/sa/requests/${id}/items/RI-EXC`);
    await passes('POST', '/api/updates', { entityType: 'dept_request', entityId: id });
  }
  for (const id of ['RQ-1', 'RQ-RD', 'RQ-ไม่มี']) {
    await blocked('PATCH', `/api/sa/requests/${id}`, { action: 'close' });
    await blocked('POST', `/api/sa/requests/${id}/items`);
    await blocked('POST', '/api/updates', { entityType: 'dept_request', entityId: id });
  }
  await passes('POST', '/api/attachments', { entityType: 'dept_request_item', entityId: 'RI-EXC' });
  await blocked('POST', '/api/attachments', { entityType: 'dept_request_item', entityId: 'RI-1' });
});

test('SO ลูกค้าใบต้นทาง: ทำได้เฉพาะคำสั่งสรรพสามิต และเฉพาะที่ตัวใบ ไม่ใช่เส้นลูก', async () => {
  for (const action of EXCISE_SOURCE_ORDER_ACTIONS) {
    await passes('PATCH', '/api/sales-planning/sales-orders/S-1', { action });
    await blocked('PATCH', '/api/sales-planning/sales-orders/S-1/installments', { action });
  }
});

test('คำสั่งสรรพสามิตของ SO มีอยู่จริงใน handler', () => {
  const source = readFileSync(new URL('../app/api/sales-planning/sales-orders/[id]/route.js', import.meta.url), 'utf8');
  for (const action of EXCISE_SOURCE_ORDER_ACTIONS) assert.ok(source.includes(`'${action}'`), action);
});

test('สินค้า/ลูกค้า: แก้ได้เฉพาะรายที่มีทะเบียนยังไม่อนุมัติ (ด่านยื่นบังคับราคา/Artwork/เบอร์/แผนที่)', async () => {
  for (const base of ['/api', '/api/master']) {
    await passes('PATCH', `${base}/products/P-OPEN`);
    await blocked('PATCH', `${base}/products/P-DONE`);
    await passes('PATCH', `${base}/customers/C-OPEN`);
    await blocked('PATCH', `${base}/customers/C-DONE`);
    await blocked('DELETE', `${base}/products/P-OPEN`);
  }
  await blocked('PATCH', '/api/customers/C-OPEN/billing-rule');
});

test('ไฟล์แนบและความเห็นตาม entity ที่ผูก', async () => {
  for (const base of ['/api/attachments', '/api/master/attachments']) {
    await passes('POST', base, { entityType: 'registration', entityId: 'R-1' });
    await passes('POST', base, { entityType: 'order', entityId: 'O-1' });
    await passes('POST', base, { entityType: 'product', entityId: 'P-OPEN' });
    await blocked('POST', base, { entityType: 'product', entityId: 'P-DONE' });
    await passes('POST', base, { entityType: 'sales_order', entityId: 'S-EXC' });
    await blocked('POST', base, { entityType: 'sales_order', entityId: 'S-1' });
    await blocked('POST', base, {});
    await passes('DELETE', `${base}/A-REG`);
    await blocked('DELETE', `${base}/A-DEAL`);
    await blocked('DELETE', `${base}/A-ไม่มี`);
  }
  await passes('POST', '/api/updates', { entityType: 'excise_order', entityId: 'O-1' });
  await passes('POST', '/api/updates', { entityType: 'system_issue', entityId: 'I-1' });
  await blocked('POST', '/api/updates', { entityType: 'lead', entityId: 'L-1' });
  await passes('PATCH', '/api/updates/U-REG');
  await blocked('PATCH', '/api/updates/U-LEAD');
});

test('บัญชีผู้ใช้ กล่องแจ้งเตือน แจ้งปัญหา ยังใช้ได้ · โอนย้ายงานปิด', async () => {
  await passes('PATCH', '/api/account/signature');
  await passes('PATCH', '/api/notifications');
  await passes('POST', '/api/issues');
  await passes('PATCH', '/api/users/U-1');
  await blocked('POST', '/api/users/U-1/transfer');
  await blocked('POST', '/api/accounting'); // ชื่อขึ้นต้นคล้ายกันต้องไม่หลุด
});

test('ถามฐานไม่ได้ = บอกให้ลองใหม่ ไม่ใช่ปล่อยผ่านหรือบอกว่าปิด', async () => {
  const broken = { from: () => { const q = { select: () => q, eq: () => q, limit: async () => ({ data: null, error: { message: 'timeout' } }) }; return q; } };
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await gate('PATCH', '/api/sales-planning/quotations/Q-EXC', {}, { supabase: broken }), { status: 503, error: SYSTEM_STOP_LOOKUP_FAILED });
  } finally { console.error = quiet; }
});

test('ปิดสวิตช์ = เหมือนเดิมทุกเส้น', async () => {
  assert.equal(await gate('POST', '/api/sales-planning/leads', {}, { stopped: false }), null);
});

test('ด่านอยู่ใน proxy ก่อนด่าน lockdown และอ่าน body จากสำเนา', () => {
  const source = readFileSync(new URL('../proxy.js', import.meta.url), 'utf8');
  const at = source.indexOf('await systemStopBlock(');
  assert.ok(at > 0 && at < source.indexOf('if (user && !isLogin && lockedOut('));
  assert.ok(source.includes('request.clone().json()'));
});

test('ทุก route ที่เขียนได้มีคำตอบจากด่าน และเส้นที่ปล่อยทั้งก้อนมีเท่าที่ตั้งใจ', () => {
  const root = fileURLToPath(new URL('../app/api', import.meta.url));
  const files = [];
  const walk = (dir) => readdirSync(dir).forEach((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full); else if (name === 'route.js') files.push(full);
  });
  walk(root);
  const open = new Set();
  for (const file of files) {
    if (!/export (?:async )?(?:function|const) (?:POST|PUT|PATCH|DELETE)|export \{[^}]*(?:POST|PATCH|DELETE)/.test(readFileSync(file, 'utf8'))) continue;
    const path = `/api${file.slice(root.length).replace(/\/route\.js$/, '')}`;
    if (stopRule('POST', path).kind === 'allow') open.add(path.split('/').slice(2, path.startsWith('/api/tax/') ? 4 : 3).join('/'));
  }
  assert.deepEqual([...open].sort(), [
    'account', 'excise-registrations', 'issues', 'notifications', 'orders', 'sales-planning', 'tax/orders', 'tax/registrations', 'upload', 'users',
  ]);
});
