/* ── หยุดรับข้อมูลใหม่ทั้งระบบ เหลือเฉพาะงานสรรพสามิต (มติเจ้าของ 25/12/2026) ──
   เจ้าของสั่ง "สุขหยุดเลย วันนี้" แล้วเลือก "เหลือแค่ สรรพสามิต" — งานใหม่ทำที่ ERP

   ⭐ ปิด **ทุกคน รวม admin** · เปิดดู/ค้น/พิมพ์ (GET) ได้เหมือนเดิม · เขียนได้เฉพาะเส้นที่ `stopRule` ปล่อย
   ⚠️ ด่านอยู่ที่ `proxy.js` จุดเดียว ก่อนด่าน lockdown ที่ปล่อย admin ผ่าน · ค่าตั้งต้น = **ปิด**
      ⇒ route ใหม่ที่ไม่ได้ลงไว้ที่นี่ เขียนไม่ได้จนกว่าจะเติม (devBypass ข้าม proxy — ลองบน dev จะไม่เจอด่านนี้)
   ⚠️ ไม่ได้ลบโค้ดหรือข้อมูล — เปิดคืนทั้งระบบ = `SYSTEM_STOPPED = false` ที่เดียว

   งานสรรพสามิตที่ต้องเดินได้จนจบ:
   - ทะเบียน: AE เปิด/ยื่น · RA รับ/ตีกลับ/อนุมัติ — รวมของที่ด่านยื่นบังคับ (`lib/tax/requirements.js`)
     คือราคาขายปลีก/Artwork ของสินค้า และเบอร์/เลขภาษี/แผนที่ของลูกค้า
     ⇒ แก้สินค้า/ลูกค้าได้เฉพาะรายที่มีทะเบียนยังไม่อนุมัติ
   - ใบค่าสรรพสามิต: ออกใบเสนอราคาจาก SO เดิม → อนุมัติ → ลูกค้ารับ → SO ค่าสรรพสามิต → แจ้งชำระ/ยืนยันเงินของใบนั้น
   - คำร้องขอเอกสารวางบิลของใบค่าสรรพสามิต: ฝ่ายขายขอ → บัญชีรับ/แนบเอกสาร/ปิด (ครึ่งหนึ่งของใบเดิมใช้ทางนี้)
   - RA ยื่นและบันทึกผลชำระที่ /tax */
import { ORIGIN_EXCISE } from '@/lib/sales/historicalOrders';

export const SYSTEM_STOPPED = true;
export const ERP_URL = 'https://erp.scentandsense.co.th';

export const SYSTEM_STOP_MESSAGE = 'ระบบนี้หยุดรับข้อมูลใหม่แล้วตั้งแต่ 25/12/2569 — เปิดดูได้อย่างเดียว กรุณาทำรายการใน ERP (งานสรรพสามิตยังทำที่นี่ได้)';
export const SYSTEM_STOP_LOOKUP_FAILED = 'ตรวจไม่สำเร็จว่าเอกสารนี้เป็นงานสรรพสามิตหรือไม่ กรุณาลองใหม่อีกครั้ง';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/* action บน SO ลูกค้า (ใบต้นทาง) ที่เป็นงานสรรพสามิต — ตัวใบเองไม่ใช่ใบค่าสรรพสามิต จึงต้องดูชื่อคำสั่ง */
export const EXCISE_SOURCE_ORDER_ACTIONS = Object.freeze([
  'set_excise_not_billed', 'clear_excise_not_billed', 'close_excise_remainder', 'reopen_excise_remainder',
]);

const ALLOW = Object.freeze({ kind: 'allow' });
const BLOCK = Object.freeze({ kind: 'block' });

/* เส้นที่ปล่อยทั้งก้อน (ตัวเส้นเองและลูกของมัน)
   - สองแถวแรก = งานสรรพสามิตล้วน (มีเส้น alias ใต้ /api/tax)
   - ที่เหลือ = ของส่วนตัว/ดูแลบัญชีผู้ใช้/แจ้งปัญหา/อัปไบต์ไฟล์ (ผูกไฟล์กับเอกสารต้องผ่าน /api/attachments ที่ตรวจอีกชั้น) */
const OPEN_PREFIXES = [
  '/api/excise-registrations', '/api/tax/registrations',
  '/api/orders', '/api/tax/orders',
  '/api/account', '/api/notifications', '/api/issues', '/api/users', '/api/upload',
];

const under = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`);
/* id มาจาก URL — ถอดรหัสก่อนเทียบฐาน · รหัสเพี้ยนให้ใช้ค่าดิบ (หาไม่เจอ = ปิด) */
const decodeId = (value) => {
  try { return decodeURIComponent(value); } catch { return value; }
};

/** ตัดสินจากเมธอด+เส้นอย่างเดียว: ปล่อย · ปิด · หรือต้องดูเอกสาร/คำสั่งก่อน (`check`) */
export function stopRule(method, rawPath) {
  if (READ_METHODS.has(String(method || '').toUpperCase())) return ALLOW;
  const path = String(rawPath || '').replace(/\/+$/, '').replace(/^\/api\/master\/(customers|products|attachments)(?=\/|$)/, '/api/$1');
  if (!path.startsWith('/api/')) return ALLOW; // หน้าเว็บ ไม่ใช่ API

  // โอนย้ายงานของผู้ใช้ = แก้เจ้าของลูกค้า/ดีล ไม่ใช่การดูแลบัญชี
  if (/^\/api\/users\/[^/]+\/transfer$/.test(path)) return BLOCK;
  if (OPEN_PREFIXES.some((prefix) => under(path, prefix))) return ALLOW;

  if (/^\/api\/sales-planning\/sales-orders\/[^/]+\/excise-quotation$/.test(path)) return ALLOW;
  if (path === '/api/sales-planning/sales-orders') return { kind: 'check', check: 'new_sales_order' };
  if (under(path, '/api/sales-planning/sales-orders/historical')) return BLOCK; // คีย์ใบย้อนหลัง
  let match = path.match(/^\/api\/sales-planning\/(quotations|sales-orders)\/([^/]+)(\/.*)?$/);
  if (match) {
    if (match[1] === 'quotations') return { kind: 'check', check: 'quotation', id: decodeId(match[2]) };
    return { kind: 'check', check: 'sales_order', id: decodeId(match[2]), sourceAction: !match[3] };
  }

  if (path === '/api/sa/requests') return { kind: 'check', check: 'new_request' };
  match = path.match(/^\/api\/sa\/requests\/([^/]+)(\/.*)?$/);
  if (match) return { kind: 'check', check: 'request', id: decodeId(match[1]) };

  match = path.match(/^\/api\/(products|customers)\/([^/]+)$/);
  if (match && String(method).toUpperCase() === 'PATCH') {
    return { kind: 'check', check: match[1] === 'products' ? 'product' : 'customer', id: decodeId(match[2]) };
  }

  match = path.match(/^\/api\/(attachments|updates)(?:\/([^/]+))?$/);
  if (match) return { kind: 'check', check: match[1] === 'attachments' ? 'attachment' : 'update', id: match[2] ? decodeId(match[2]) : null };

  return BLOCK;
}

/* แถวที่ยังไม่มี/หาไม่เจอ = null · query พัง = throw (ผู้เรียกตอบ "ลองใหม่" ไม่ใช่เดาว่าปิดหรือเปิด) */
async function one(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data?.[0] || null;
}

const isExciseRow = async (supabase, table, id) => !!id
  && (await one(supabase.from(table).select('origin').eq('id', id).limit(1)))?.origin === ORIGIN_EXCISE;

/** มีทะเบียนสรรพสามิตที่ยังไม่อนุมัติผูกอยู่ไหม — เหตุเดียวที่ยังต้องแก้สินค้า/ลูกค้าที่นี่ */
const hasOpenRegistration = async (supabase, column, id) => !!id
  && !!(await one(supabase.from('excise_registrations').select('id').eq(column, id).neq('status', 'approved').limit(1)));

/** คำร้องนี้ผูกกับใบค่าสรรพสามิตไหม (ขอเอกสารวางบิลอ้างใบเสนอราคาก่อน แล้วค่อยผูกใบสั่งขาย) */
async function isExciseRequest(supabase, id) {
  if (!id) return false;
  const row = await one(supabase.from('dept_requests').select('quotationId, salesOrderId').eq('id', id).limit(1));
  return !!row && ((await isExciseRow(supabase, 'quotations', row.quotationId))
    || (await isExciseRow(supabase, 'sales_orders', row.salesOrderId)));
}

/** ไฟล์แนบ/ความเห็นของ entity นี้ยังเขียนได้ไหม */
async function entityOpen(supabase, entityType, entityId) {
  switch (entityType) {
    case 'registration': case 'excise_registration':
    case 'order': case 'excise_order':
    case 'system_issue':
      return true;
    case 'sales_order': return isExciseRow(supabase, 'sales_orders', entityId);
    case 'dept_request': return isExciseRequest(supabase, entityId);
    case 'dept_request_item': return !!entityId && isExciseRequest(
      supabase, (await one(supabase.from('dept_request_items').select('requestId').eq('id', entityId).limit(1)))?.requestId,
    );
    case 'product': return hasOpenRegistration(supabase, 'productId', entityId);
    case 'customer': return hasOpenRegistration(supabase, 'customerId', entityId);
    default: return false;
  }
}

/** ตอบกรณี `check` · `readBody` อ่าน JSON ของคำขอ (ไม่มี/ไม่ใช่ JSON = `{}`) */
export async function stopCheckPasses(rule, { supabase, readBody }) {
  switch (rule.check) {
    case 'new_sales_order': {
      const body = await readBody();
      return isExciseRow(supabase, 'quotations', String(body.quotationId || '').trim());
    }
    case 'quotation': return isExciseRow(supabase, 'quotations', rule.id);
    case 'sales_order': {
      if (await isExciseRow(supabase, 'sales_orders', rule.id)) return true;
      if (!rule.sourceAction) return false;
      const body = await readBody();
      return EXCISE_SOURCE_ORDER_ACTIONS.includes(String(body.action || ''));
    }
    case 'new_request': {
      const body = await readBody();
      return body.kind === 'billing_doc' && isExciseRow(supabase, 'quotations', body.quotationId);
    }
    case 'request': return isExciseRequest(supabase, rule.id);
    case 'product': return hasOpenRegistration(supabase, 'productId', rule.id);
    case 'customer': return hasOpenRegistration(supabase, 'customerId', rule.id);
    case 'attachment': case 'update': {
      const table = rule.check === 'attachment' ? 'attachments' : 'entity_updates';
      const target = rule.id
        ? await one(supabase.from(table).select('entityType, entityId').eq('id', rule.id).limit(1))
        : await readBody();
      return !!target && entityOpen(supabase, target.entityType, target.entityId);
    }
    default: return false;
  }
}

/** ด่านที่ proxy เรียก — คืน `null` = ผ่าน · `{ status, error }` = ตอบกลับทันที */
export async function systemStopBlock({ method, path, supabase, readBody, stopped = SYSTEM_STOPPED }) {
  if (!stopped) return null;
  const rule = stopRule(method, path);
  if (rule.kind === 'allow') return null;
  if (rule.kind === 'block') return { status: 403, error: SYSTEM_STOP_MESSAGE };
  try {
    const db = typeof supabase === 'function' ? supabase() : supabase;
    return (await stopCheckPasses(rule, { supabase: db, readBody })) ? null : { status: 403, error: SYSTEM_STOP_MESSAGE };
  } catch (error) {
    console.error('[system stop] lookup failed:', path, error);
    return { status: 503, error: SYSTEM_STOP_LOOKUP_FAILED };
  }
}
