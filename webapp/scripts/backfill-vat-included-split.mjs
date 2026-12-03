/* ไล่แก้ย้อนหลัง: ใบ "รวม VAT แล้ว" ที่เก็บ VAT 0 (มติเจ้าของ 03/12/2026 "แก้ย้อนหลังด้วย" · docs/vat-included-split.md)
 *
 * ใบเสนอราคา → ใบสั่งขายของใบนั้น → ดีลที่ FC เดินตามใบ → ใบสั่งขายย้อนหลังที่เลือก "รวม VAT แล้ว" (mig 0442)
 * · กติกาว่าแถวไหนแก้ / แก้เป็นอะไร อยู่ใน
 * src/lib/sales/vatIncludedBackfill.js (มีเทสต์ครอบ) — สคริปต์นี้ อ่าน → โชว์ → เขียน เท่านั้น
 *
 * ⚠️ รันหลัง deploy โค้ดของมติเดียวกันขึ้น production แล้วเท่านั้น — ก่อนนั้นจอ/ใบพิมพ์ยังอ่านแบบเดิม และการบันทึกใบอีกครั้ง
 *    จะคิด VAT กลับเป็น 0 (ฐานเชื่อยอดที่จอส่งมา)
 *
 * รันจากโฟลเดอร์ webapp (loader map '@/' · อ่าน .env.local):
 *   node --import ./scripts/test-loader.mjs scripts/backfill-vat-included-split.mjs            # ซ้อม (ไม่เขียน)
 *   node --import ./scripts/test-loader.mjs scripts/backfill-vat-included-split.mjs --apply    # เขียนจริง
 *
 * กู้คืนได้: เก็บค่าเดิมลงไฟล์นอกรีโป (~/ss-team/archive/backfill/) ก่อนเขียน + audit_logs รายแถว (before/after)
 * รันซ้ำได้: แถวที่ถอดแล้ว (VAT ≠ 0) ถูกข้าม
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { fetchAllResult } from '../src/lib/supabaseFetchAll.js';
import { planVatIncludedBackfill } from '../src/lib/sales/vatIncludedBackfill.js';

try {
  const env = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
  for (const line of env.split('\n')) {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* ไม่มี .env.local — ใช้ env ของเชลล์ */ }

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error('ไม่มี SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (ตั้งใน .env.local)');
  process.exit(1);
}
const apply = process.argv.includes('--apply');
const supabase = createClient(url, key, { auth: { persistSession: false } });
const ACTOR = 'backfill-vat-included-split';
const money = (n) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const read = async (what, promise) => {
  const { data, error } = await promise;
  if (error) { console.error(`✗ อ่าน ${what} ไม่สำเร็จ: ${error.message}`); process.exit(1); }
  return data || [];
};

/* ── อ่าน (GET ล้วน) ── ใบรวม VAT แล้วมีไม่กี่ใบ ⇒ อ่านเฉพาะใบ vatRate 0 พร้อมบรรทัด (ลายนิ้วมือต้องใช้บรรทัด) */
const quotes = await read('ใบเสนอราคา', fetchAllResult(() => supabase.from('quotations')
  .select('*, lines:quotation_lines(*)').eq('vatRate', 0).order('id', { ascending: true })));
const quoteIds = quotes.map((q) => q.id);
const orders = quoteIds.length ? await read('ใบสั่งขาย', fetchAllResult(() => supabase.from('sales_orders')
  .select('*, lines:sales_order_lines(*)').in('quotationId', quoteIds).order('id', { ascending: true }))) : [];
const deals = quoteIds.length ? await read('ดีล', fetchAllResult(() => supabase.from('sales_deals')
  .select('id, code, stage, "projectValue", "wonValue", "forecastSource", "forecastQuotationId", "forecastPinnedAt"')
  .in('forecastQuotationId', quoteIds).order('id', { ascending: true }))) : [];

/* ใบสั่งขายย้อนหลังทั้งหมด (ฐานจริง 03/12: 4 ใบ) — ตัวเลือก VAT อยู่ใน metadata.historicalIntake ⇒ กรองที่กติกา ไม่ใช่ที่คำค้น */
const historicalOrders = await read('ใบสั่งขายย้อนหลัง', fetchAllResult(() => supabase.from('sales_orders')
  .select('*, lines:sales_order_lines(*)').eq('origin', 'historical').order('id', { ascending: true })));

const plan = planVatIncludedBackfill({ quotes, orders, deals, historicalOrders });

console.log(`ใบเสนอราคา "รวม VAT แล้ว" ${quotes.length} ใบ · ใบสั่งขายของใบเหล่านั้น ${orders.length} ใบ · ดีลที่ FC ชี้ไป ${deals.length} ใบ · ใบสั่งขายย้อนหลัง ${historicalOrders.length} ใบ`);
console.log(`\nใบเสนอราคาที่ต้องแก้ ${plan.quotes.length} ใบ`);
for (const t of plan.quotes) {
  const pre = Number(t.row.totalAmount) - t.patch.vatAmount;
  console.log(`  ${t.row.quoteNumber} [${t.row.status}/${t.row.approvalStatus}] ยอด ${money(t.row.totalAmount)} · VAT 0.00 → ${money(t.patch.vatAmount)} · ก่อน VAT ${money(pre)}${t.patch.approvalFingerprint ? ' · คิดลายนิ้วมือใหม่' : ''}`);
}
console.log(`\nใบสั่งขายที่ต้องแก้ ${plan.orders.length} ใบ`);
for (const t of plan.orders) {
  console.log(`  ${t.row.orderNumber} [${t.row.status}] VAT 0.00 → ${money(t.patch.vatAmount)}${'actualAmount' in t.patch ? ` · Actual ${money(t.row.actualAmount)} → ${money(t.patch.actualAmount)}` : ''}${t.patch.approvalFingerprint ? ' · คิดลายนิ้วมือใหม่' : ''}`);
}
console.log(`\nดีลที่ต้องแก้ FC ${plan.deals.length} ใบ`);
for (const t of plan.deals) {
  console.log(`  ${t.row.code} [${t.row.stage}] FC ${money(t.row.projectValue)} → ${money(t.patch.projectValue)} · ตามใบ ${t.quote.quoteNumber}`);
}
console.log(`\nใบสั่งขายย้อนหลัง "รวม VAT แล้ว" ที่ต้องแก้ ${plan.historicalOrders.length} ใบ`);
for (const t of plan.historicalOrders) {
  console.log(`  ${t.row.orderNumber} [${t.row.status}] VAT 0.00 → ${money(t.patch.vatAmount)}${'actualAmount' in t.patch ? ` · Actual ${money(t.row.actualAmount)} → ${money(t.patch.actualAmount)}` : ''}${t.patch.approvalFingerprint ? ' · คิดลายนิ้วมือใหม่' : ''}`);
}
if (plan.skipped.length) {
  console.log(`\nไม่แตะ (ต้องดูเอง) ${plan.skipped.length} แถว`);
  for (const s of plan.skipped) console.log(`  ${s.kind} ${s.number}: ${s.reason}`);
}
const total = plan.quotes.length + plan.orders.length + plan.deals.length + plan.historicalOrders.length;
if (!apply) {
  console.log('\nนี่คือการซ้อม — ใส่ --apply เพื่อเขียนจริง');
  process.exit(0);
}
if (!total) { console.log('\nไม่มีอะไรต้องเขียน'); process.exit(0); }

const backupPath = path.join(homedir(), 'ss-team', 'archive', 'backfill', `${ACTOR}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
mkdirSync(path.dirname(backupPath), { recursive: true });
const backup = (rows, table, label) => rows.map((t) => ({ table, id: t.row.id, number: t.row[label], before: t.before }));
writeFileSync(backupPath, JSON.stringify([
  ...backup(plan.quotes, 'quotations', 'quoteNumber'),
  ...backup(plan.orders, 'sales_orders', 'orderNumber'),
  ...backup(plan.deals, 'sales_deals', 'code'),
  ...backup(plan.historicalOrders, 'sales_orders', 'orderNumber'),
], null, 2));
console.log(`\nสำรองค่าเดิมไว้ที่ ${backupPath}`);

const failed = [];
/* ลำดับสำคัญ: ใบเสนอราคา → ใบสั่งขาย (ทริกเกอร์คิด wonValue ของดีลใหม่จาก actualAmount) → FC ของดีล */
async function write(table, entityType, t, label) {
  const number = t.row[label];
  const { error } = await supabase.from(table).update({ ...t.patch, updatedAt: new Date().toISOString() }).eq('id', t.row.id);
  if (error) { failed.push(number); console.error(`  ❌ ${number}: ${error.message}`); return; }
  const changedKeys = Object.keys(t.patch);
  const { error: auditError } = await supabase.from('audit_logs').insert({
    actorId: null,
    actorName: ACTOR,
    actorRole: 'system',
    action: 'update',
    entityType,
    entityId: String(t.row.id),
    summary: `${number}: ถอด VAT ของใบ "รวม VAT แล้ว" ย้อนหลัง (มติเจ้าของ 03/12/2026)`,
    changedKeys,
    before: t.before,
    after: t.patch,
    createdAt: new Date().toISOString(),
  });
  if (auditError) console.error(`  ⚠️ ${number}: เขียนแล้วแต่บันทึก audit ไม่สำเร็จ — ${auditError.message} (ค่าเดิมอยู่ใน ${backupPath})`);
  console.log(`  ✓ ${number}`);
}
for (const t of plan.quotes) await write('quotations', 'quotation', t, 'quoteNumber');
for (const t of plan.orders) await write('sales_orders', 'sales_order', t, 'orderNumber');
for (const t of plan.deals) await write('sales_deals', 'sales_deal', t, 'code');
for (const t of plan.historicalOrders) await write('sales_orders', 'sales_order', t, 'orderNumber');

/* ตรวจหลังเขียน: ดีลของใบสั่งขายที่แก้ ต้องได้ wonValue ใหม่จากทริกเกอร์ */
const dealIds = [...new Set(plan.orders.map((t) => t.row.dealId).filter(Boolean))];
if (dealIds.length) {
  const after = await read('ดีลหลังเขียน', supabase.from('sales_deals').select('code, "wonValue", "projectValue"').in('id', dealIds));
  for (const d of after) console.log(`  ดีล ${d.code}: Actual ${money(d.wonValue)} · FC ${money(d.projectValue)}`);
}
console.log(`\nเขียนแล้ว ${total - failed.length}/${total} แถว`);
if (failed.length) {
  console.error(`❌ ไม่สำเร็จ ${failed.length} แถว: ${failed.join(', ')} — รันซ้ำได้ (แถวที่ถอดแล้วจะถูกข้าม)`);
  process.exit(1);
}
