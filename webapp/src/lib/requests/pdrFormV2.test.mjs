// ── ฟอร์ม PDR ใหม่ (FM-RD-01 ฉบับเสนอ · mig 0444 · มติเจ้าของ 17–18/12/2026) ──────────────
//
// ⭐ คุมของใหม่งวด 1: งานด่วนที่ระบบคำนวณ · ช่องใหม่หัวใบ / บรีฟ / แถวสินค้า · ผังตามชนิด PDR ·
//    ใบเก่ายังเห็นของที่เคยกรอก (กล่อง "บันทึกไว้แบบฟอร์มเดิม")
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizePdr } from './pdr.js';
import {
  PDR_COLUMNS, PDR_FIELDS, PDR_RESEARCH_MODES, pdrJobTypeLabel, pdrJobTypes, pdrLayout, pdrLayoutKeys,
  pdrLegacyRows, pdrValuesFrom,
} from './pdrFields.js';
import { normalizePdrTargets, pdrTargetScreenFacts } from './pdrTargets.js';
import { RESEARCH_MODE_VALUES, normalizeScentBriefs } from './scentBriefs.js';
import { PDR_STANDARD_DAYS, pdrUrgency, pdrUrgencyColumns } from './pdrUrgency.js';

// ── งานด่วน (ระบบคำนวณ) ──────────────────────────────────────────────────
test('ด่วน = วันส่งตัวอย่างเร็วกว่าวันมาตรฐานของประเภทงาน (นับวันปฏิทินจากวันอ้างอิง)', () => {
  const base = { scentSource: 'briefs', jobType: 'new_product', today: '2026-12-18' };
  const std = PDR_STANDARD_DAYS.briefs.new_product;
  assert.equal(pdrUrgency({ ...base, dueDate: '2026-12-28' }).state, 'urgent');      // 10 วัน
  assert.equal(pdrUrgency({ ...base, dueDate: '2027-01-08' }).days, std);            // ครบมาตรฐาน = ไม่ด่วน
  assert.equal(pdrUrgency({ ...base, dueDate: '2027-01-08' }).state, 'normal');
  assert.equal(pdrUrgency({ ...base, dueDate: '2026-12-10' }).state, 'urgent');      // เลยวันแล้ว
  assert.match(pdrUrgency({ ...base, dueDate: '2026-12-10' }).text, /เลยวันที่ต้องการมา 8 วัน/);
  // PDR สูตร NPD ใช้ตารางของตัวเอง
  assert.equal(pdrUrgency({ scentSource: 'registry', jobType: 'new_product', dueDate: '2027-01-08', today: '2026-12-18' }).state, 'urgent');
});

test('ยังตัดสินไม่ได้ = ไม่ด่วน และไม่มีเหตุผลค้าง (ไม่มีใครกดธงแทนระบบ)', () => {
  assert.equal(pdrUrgency({ scentSource: 'briefs', jobType: '', dueDate: '2026-12-20' }).state, 'unknown');
  assert.equal(pdrUrgency({ scentSource: 'briefs', jobType: 'new_product', dueDate: '' }).state, 'unknown');
  // ประเภทงานของฟอร์มเดิม (R&D Test) ไม่มีวันมาตรฐาน
  assert.equal(pdrUrgency({ scentSource: 'briefs', jobType: 'rd_test', dueDate: '2026-12-20' }).state, 'unknown');
  assert.deepEqual(pdrUrgencyColumns({ scentSource: 'briefs', jobType: '', dueDate: '' }), { urgent: false, urgentReason: null });
  const hot = pdrUrgencyColumns({ scentSource: 'briefs', jobType: 'modification', dueDate: '2026-12-20', today: '2026-12-18' });
  assert.equal(hot.urgent, true);
  assert.match(hot.urgentReason, /^ระบบคำนวณ: ขอภายใน 2 วัน เร็วกว่ามาตรฐาน แก้จากกลิ่นเดิม 14 วัน/);
});

test('ทุกประเภทงานของฟอร์มใหม่มีวันมาตรฐาน (ตัวเลขชั่วคราวรอ R&D) · ป้ายบอกว่าชั่วคราว', () => {
  for (const source of ['briefs', 'registry']) {
    for (const o of pdrJobTypes(source)) {
      assert.ok(PDR_STANDARD_DAYS[source][o.value] > 0, `${source}/${o.value}`);
    }
  }
  assert.match(pdrUrgency({ scentSource: 'briefs', jobType: 'new_product', dueDate: '2027-02-01', today: '2026-12-18' }).text, /ชั่วคราว/);
});

test('ต่อสาย: server ทับธงด่วนของใบ PDR ทั้งสร้าง · แก้หัวใบ · แก้แบบฟอร์ม · ยื่น', () => {
  const post = readFileSync('src/app/api/sa/requests/route.js', 'utf8');
  assert.match(post, /requestUsesPdr\(subject\) \? pdrUrgencyColumns\(/);
  const patch = readFileSync('src/app/api/sa/requests/[id]/route.js', 'utf8');
  assert.equal((patch.match(/pdrUrgencyColumns\(\{/g) || []).length, 3);
  // ใบที่ยื่นแล้วนับจากวันยื่น ไม่ใช่วันนี้ (แก้ทีหลังต้องไม่กลายเป็นด่วนเพราะเวลาผ่านไป)
  assert.equal((patch.match(/today: before\.submittedAt \? businessDayKey\(before\.submittedAt\) : null/g) || []).length, 2);
  // จอ: ป้ายแทนสวิตช์ · เหตุผลไม่ใช่ช่องบังคับของใบ PDR
  assert.match(readFileSync('src/components/requests/RequestForm.js', 'utf8'), /urgentAuto=\{pdrUrgencyNow\}/);
  assert.match(readFileSync('src/lib/requests/formTabs.js', 'utf8'), /applies: !!form\.urgent && !requestUsesPdr\(form\)/);
});

// ── ช่องใหม่ ──────────────────────────────────────────────────────────────
test('หัวใบ: ช่องใหม่ 6 ช่องมีคอลัมน์ · รายละเอียดทดสอบหายเมื่อไม่ได้เลือก Internal/External', () => {
  for (const c of ['pdrFormulaBrief', 'pdrPerformance', 'pdrResearchMode', 'pdrResearchTopic', 'pdrAllergen', 'pdrDocTags']) {
    assert.ok(PDR_COLUMNS.includes(c), c);
  }
  const on = normalizePdr({ researchMode: 'internal', researchTopic: 'ทดสอบกับผิว', allergen: 'true', docTags: ['Halal', ' Halal ', 'CFS'] });
  assert.equal(on.error, null);
  assert.equal(on.columns.pdrResearchTopic, 'ทดสอบกับผิว');
  assert.equal(on.columns.pdrAllergen, true);
  assert.deepEqual(on.columns.pdrDocTags, ['Halal', 'CFS']);
  const off = normalizePdr({ researchMode: 'none', researchTopic: 'ค้างจากเมื่อกี้' });
  assert.equal(off.columns.pdrResearchTopic, null);
  // รายการเอกสารยาวเกิน = ตีกลับพร้อมชื่อช่อง ไม่ใช่ตัดเงียบ
  assert.match(normalizePdr({ docTags: ['ก'.repeat(101)] }).error, /เอกสารอื่นที่ต้องการ.*100/);
  // ทางกลับ: แถว → ค่าฟอร์ม
  const values = pdrValuesFrom({ pdrPerformance: ['lasting'], pdrAllergen: false, pdrDocTags: ['CFS'] });
  assert.deepEqual(values.performance, ['lasting']);
  assert.equal(values.allergen, 'false');
  assert.deepEqual(values.docTags, ['CFS']);
});

test('บรีฟ: ทดสอบ/วิจัยรายก้อน · "ไม่ต้องทดสอบ" ล้างรายละเอียด · บรีฟเดิม (ว่าง) เก็บรายละเอียดไว้', () => {
  assert.deepEqual([...RESEARCH_MODE_VALUES], PDR_RESEARCH_MODES.map((o) => o.value));
  const { briefs, error } = normalizeScentBriefs([
    { label: 'ก', researchMode: 'external', researchTopic: 'panel test' },
    { label: 'ข', researchMode: 'none', researchTopic: 'ค้าง' },
    { label: 'ค', researchTopic: 'บรีฟเดิม' },
  ]);
  assert.equal(error, null);
  assert.deepEqual(briefs.map((b) => [b.researchMode, b.researchTopic]), [
    ['external', 'panel test'], ['none', null], [null, 'บรีฟเดิม'],
  ]);
  assert.match(normalizeScentBriefs([{ label: 'ก', researchMode: 'lab' }]).error, /ทดสอบ \/ วิจัย/);
});

test('แถวสินค้า: ราคาขายปลีก · ความเข้มข้น · แต่ง/ไม่แต่งสี (ไม่แต่ง = ล้างข้อความสี)', () => {
  const { targets, error } = normalizePdrTargets([
    { categoryCode: '01-002', retailPricePerUnit: '1,290', concentration: 'parfum', colorMode: 'tinted', color: 'ชมพูอ่อน' },
    { categoryCode: '01-009', colorMode: 'none', color: 'ค้าง' },
  ]);
  assert.equal(error, null);
  assert.equal(targets[0].retailPricePerUnit, 1290);
  assert.equal(targets[0].concentration, 'parfum');
  assert.equal(targets[0].color, 'ชมพูอ่อน');
  assert.equal(targets[1].color, null);
  assert.match(normalizePdrTargets([{ categoryCode: '01-002', concentration: 'cologne' }]).error, /ความเข้มข้น/);
  assert.match(normalizePdrTargets([{ categoryCode: '01-002', colorMode: 'rainbow' }]).error, /สี/);
});

test('ข้อของแถวบนจอ: PDR กลิ่นไม่ถาม FB/ราคาปลีก/ขนาด · PDR สูตรถามครบ · ความเข้มข้นเฉพาะหมวดน้ำหอม', () => {
  const keys = (row, source) => pdrTargetScreenFacts(row, { scentSource: source }).map((f) => f.key);
  assert.deepEqual(keys({ categoryCode: '01-009' }, 'briefs'), ['costF', 'price', 'moq', 'color', 'note']);
  assert.deepEqual(keys({ categoryCode: '01-009' }, 'registry'),
    ['scent', 'costF', 'costFB', 'price', 'retail', 'moq', 'texture', 'color', 'size', 'note']);
  assert.ok(keys({ categoryCode: '01-002' }, 'registry').includes('concentration'));
  // แถวเดิมที่มีค่า "จำนวนต่อกลิ่น" ยังเห็น (ฟอร์มใหม่รวมเข้า MOQ)
  assert.ok(keys({ categoryCode: '01-009', qtyValue: 3, qtyUnit: 'ชิ้น' }, 'briefs').includes('qty'));
});

// ── ผังตามชนิด PDR ────────────────────────────────────────────────────────
test('ผัง: PDR กลิ่นไม่มีบรรจุภัณฑ์/บรีฟเนื้อสูตร · PDR สูตรไม่มีมูลค่าโปรเจกต์/ตัวอย่างแบรนด์/VP/Allergen', () => {
  const scent = pdrLayoutKeys('briefs');
  const formula = pdrLayoutKeys('registry');
  for (const k of ['packagingForms', 'formulaBrief', 'performance', 'researchMode']) assert.ok(!scent.has(k), k);
  for (const k of ['projectValue', 'brandSample', 'vpAttribute', 'allergen', 'fragranceUse']) assert.ok(!formula.has(k), k);
  for (const k of ['docTags', 'specialRequirements', 'archetypes', 'shipTo']) {
    assert.ok(scent.has(k) && formula.has(k), k);
  }
  // ทุก key ในผังต้องมีในทะเบียน (พิมพ์ผิด = ช่องหายเงียบ)
  const known = new Set(PDR_FIELDS.map((f) => f.key));
  for (const source of ['briefs', 'registry']) {
    for (const g of pdrLayout(source)) for (const k of g.fields) assert.ok(known.has(k), `${source}/${g.key}/${k}`);
  }
  // ป้ายประเภทงานตามชนิด · ค่าของฟอร์มเดิมยังอ่านออก
  assert.equal(pdrJobTypeLabel('new_product', 'briefs'), 'ออกแบบกลิ่นใหม่');
  assert.equal(pdrJobTypeLabel('new_product', 'registry'), 'NPD พัฒนาใหม่');
  assert.equal(pdrJobTypeLabel('rd_test', 'briefs'), 'R&D Test');
});

test('ใบเก่า: ช่องที่ฟอร์มใหม่ไม่ถามแล้วแต่มีค่า → กล่อง "บันทึกไว้แบบฟอร์มเดิม" · ใบใหม่ไม่มีกล่องนี้', () => {
  assert.deepEqual(pdrLegacyRows({}, 'briefs'), []);
  const rows = pdrLegacyRows({ pdrDocuments: ['coa', 'msds'], pdrPackagingForms: ['bottle'], pdrTargetCost: 1200 }, 'briefs');
  const labels = rows.map(([l]) => l);
  assert.ok(labels.includes('เอกสารที่ลูกค้าต้องการ'));
  assert.ok(labels.some((l) => /รูปแบบบรรจุภัณฑ์/.test(l)));
  assert.ok(labels.some((l) => /Target Cost/.test(l)));
  // PDR สูตรถามบรรจุภัณฑ์ ⇒ ไม่ใช่ของเดิม
  assert.ok(!pdrLegacyRows({ pdrPackagingForms: ['bottle'] }, 'registry').length);
});
