// ── ยามตัวหนังสือของ mig 0442 (ใบสั่งขายย้อนหลัง "รวม VAT แล้ว" ถอด VAT · มติเจ้าของ 03/12/2026 ข้อ 4 · docs/vat-included-split.md) ──
//
// ⭐ 0442 **ไม่สร้างฟังก์ชัน** — ปะสองตัวที่รันอยู่ด้วย pg_get_functiondef (แบบ 0394/0409):
//      create_historical_sales_order · update_historical_sales_order (0374)  M1 ด่านเงินหัวใบรับรูป "รวม VAT แล้ว"
// 🐞 03/12 ร่างแรกปะ remove_historical_sales_order_line (0366) ด้วย — แต่ 0374 ข้อ 6 DROP มันไปแล้ว
//    ⇒ บนฐานจริง `mig_0442_patch_overload … count=0` ทั้งไฟล์ถอย · ยามเดิมดูแค่ "ใครนิยามล่าสุด" ไม่ดู DROP
//    ⇒ เพิ่มยาม "ไม่ถูก DROP หลังนิยามล่าสุด" ข้างล่าง (ฮาร์เนสก็พลาดเพราะโหลดเนื้อ 0366 โดยไม่เดิน DROP ของ 0374)
// ⚠️ อ่านตัวหนังสือ SQL เท่านั้น — ไม่ต่อฐาน · พฤติกรรมจริงพิสูจน์บนฮาร์เนส PGlite นอกรีโป
//    (mockups/so-service-lines/pglite-harness/harness-0442.mjs — 30 กรณี)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { includedVatOf } from '../salesPlanning.js';

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url);
const FILE = '0442_historical_so_vat_included.sql';
const read = (name) => readFileSync(new URL(name, MIGRATIONS), 'utf8');
const SQL = read(FILE);
const stripComments = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');
const FNS = {
  create_historical_sales_order: { owner: '0374_historical_so_approval_flow.sql', marker: '0442/M1' },
  update_historical_sales_order: { owner: '0374_historical_so_approval_flow.sql', marker: '0442/M1' },
};
const ANCHOR_M1 = "IF abs(v_subtotal - v_discount + v_vat - v_total) > 0.01 THEN RAISE EXCEPTION 'historical_so_money_mismatch'; END IF;";

/* ผู้นิยามล่าสุด (ข้อความ CREATE … FUNCTION public.<ชื่อ>( นอกคอมเมนต์) — ไฟล์หลังจากนี้ที่นิยามทับทั้งก้อน = ยามนี้แดง
   (เนื้อใหม่ต้องพกด่านสองรูปของ M1 ไปด้วย ไม่งั้นใบย้อนหลัง "รวม VAT แล้ว" บันทึกไม่ได้อีก) */
function latestDefinitionOf(fnName) {
  const re = new RegExp(`CREATE\\s+(OR\\s+REPLACE\\s+)?FUNCTION\\s+public\\.${fnName}\\s*\\(`);
  const owners = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort()
    .filter((name) => re.test(stripComments(read(name))));
  const file = owners[owners.length - 1];
  const sql = read(file);
  const from = sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${fnName}(`);
  return { file, body: sql.slice(from, sql.indexOf('\n$$;', from)) };
}
/* ไฟล์สุดท้ายที่ DROP ฟังก์ชันนี้ (นอกคอมเมนต์) — null = ไม่เคยถูก DROP */
function latestDropOf(fnName) {
  const re = new RegExp(`DROP\\s+FUNCTION\\s+(IF\\s+EXISTS\\s+)?public\\.${fnName}\\s*\\(`);
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort()
    .filter((name) => re.test(stripComments(read(name))));
  return files.length ? files[files.length - 1] : null;
}
const count = (text, needle) => text.split(needle).length - 1;
/* บล็อกที่ปะ (ในตัวไฟล์หลัง BEGIN — หัวไฟล์มีป้ายเดียวกันในรูปถอยกลับ) */
const BODY = SQL.slice(SQL.indexOf('\nBEGIN;'));
const blockOf = (marker) => {
  const from = BODY.indexOf(`-- ${marker} ▶`);
  assert.ok(from >= 0, marker);
  return BODY.slice(from, BODY.indexOf(`-- ${marker} ◀$rp$`, from));
};

test('0442 ไม่นิยามฟังก์ชันเอง และไม่เอ่ย "FUNCTION public." — เจ้าของนิยามล่าสุดของทั้งสองตัวยังเป็น 0374', () => {
  assert.ok(!SQL.includes('FUNCTION public.'), 'ยาม "นิยามล่าสุด" ของหลายเทสต์หาด้วยข้อความนี้');
  assert.doesNotMatch(stripComments(SQL), /CREATE\s+(OR\s+REPLACE\s+)?FUNCTION/i);
  for (const [fn, { owner }] of Object.entries(FNS)) assert.equal(latestDefinitionOf(fn).file, owner, fn);
});

test('ทุกฟังก์ชันที่ 0442 ปะยังมีอยู่จริง — ไม่ถูก DROP ในไฟล์เดียวกับหรือหลังนิยามล่าสุด', () => {
  /* 🐞 03/12: remove_historical_sales_order_line นิยามที่ 0366 แต่ 0374 DROP ⇒ ปะไม่ได้ทั้งไฟล์ */
  for (const fn of Object.keys(FNS)) {
    const dropped = latestDropOf(fn);
    const { file } = latestDefinitionOf(fn);
    /* ไฟล์ที่ DROP แล้ว CREATE ใหม่ในตัว (เช่น 0374 กับลายเซ็นใหม่) ผ่านได้ถ้า CREATE อยู่หลัง DROP ในไฟล์ */
    if (dropped === null || dropped < file) continue;
    assert.equal(dropped, file, `${fn} ถูก DROP ที่ ${dropped} หลังนิยามล่าสุด ${file}`);
    const sql = stripComments(read(file));
    const dropAt = sql.search(new RegExp(`DROP\\s+FUNCTION\\s+(IF\\s+EXISTS\\s+)?public\\.${fn}\\s*\\(`));
    const createAt = sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${fn}(`);
    assert.ok(createAt > dropAt, `${fn}: ${file} DROP หลัง CREATE`);
  }
  /* ตัวที่ถูก DROP ไปแล้วต้องไม่โผล่ในแถวปะ */
  assert.ok(!SQL.includes("('remove_historical_sales_order_line'"), 'ตัวถอดบรรทัดถูก DROP ที่ 0374 — ไม่มีให้ปะ');
  assert.equal(latestDropOf('remove_historical_sales_order_line'), '0374_historical_so_approval_flow.sql');
});

test('anchor เจอครั้งเดียวพอดีในเนื้อที่ 0442 ปะ (ตัวหนังสือ repo) — ปะไม่ได้ = ทั้งไฟล์ถอยบนฐานจริง', () => {
  for (const fn of Object.keys(FNS)) {
    const { body } = latestDefinitionOf(fn);
    assert.equal(count(body, ANCHOR_M1), 1, fn);
  }
  /* regex ของแถวปะ = anchor ตัวเดียวกัน (escape ครบ) */
  assert.equal(count(SQL, String.raw`$re$IF abs\(v_subtotal - v_discount \+ v_vat - v_total\) > 0\.01 THEN RAISE EXCEPTION 'historical_so_money_mismatch'; END IF;$re$`), 2);
});

test('M1 ของ create กับ update เป็นบล็อกเดียวกันทุกตัวอักษร · รูปบวก VAT เดิมยังอยู่ · รูปรวม VAT ผูกกับตัวเลือกของใบ', () => {
  const rows = [...SQL.matchAll(/\$rp\$-- 0442\/M1 ▶[\s\S]*?-- 0442\/M1 ◀\$rp\$/g)].map((m) => m[0]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0], rows[1]);
  const block = blockOf('0442/M1');
  assert.ok(block.includes('IF abs(v_subtotal - v_discount + v_vat - v_total) > 0.01'), 'รูปบวก VAT เดิม');
  assert.ok(block.includes("COALESCE(p_header->'intake'->>'vatRate', '') = '0'"), 'รูปรวม VAT เฉพาะใบที่เลือก "รวม VAT แล้ว"');
  assert.ok(block.includes('abs(v_subtotal - v_discount - v_total) <= 0.01'));
  assert.ok(block.includes('abs(v_vat - round(v_total * 7 / 107, 2)) <= 0.01'));
  assert.ok(block.includes("RAISE EXCEPTION 'historical_so_money_mismatch'"), 'รหัสเดิม — ข้อความไทยของจอใช้ต่อได้');
});

test('สูตร SQL = includedVatOf ของจอ (ปัด2(ยอด × 7 ÷ 107)) — ตัวอย่างในเอกสารและฮาร์เนส', () => {
  /* Postgres round(numeric, 2) ปัดครึ่งขึ้น · JS คิดเป็นสตางค์จำนวนเต็ม — × 7 ÷ 107 ไม่มีวันลงครึ่งสตางค์พอดี ⇒ ได้ค่าเดียวกัน */
  const sqlRound = (total) => Math.round(Math.round(total * 100) * 7 / 107) / 100;
  for (const [total, vat] of [[63000, 4121.5], [42000, 2747.66], [60000, 3925.23], [37800, 2472.9], [300, 19.63], [270, 17.66]]) {
    assert.equal(includedVatOf(total), vat, String(total));
    assert.equal(sqlRound(total), vat, String(total));
  }
});
