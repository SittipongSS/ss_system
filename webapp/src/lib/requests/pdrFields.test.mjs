// ── PDR: สามจอต้องพูดคำเดียวกัน ──────────────────────────────────────────
//
// 🐞 ผู้ใช้ทักมาเอง: "ฟอร์มกรอก · ตอนโชว์รายละเอียด · ตอนแก้ มันไม่เหมือนกันเลย"
// ทั้งสามที่ต่างคนต่างเขียนลิสต์ของตัวเอง แล้วเพี้ยนกันทั้งหัวข้อ ลำดับ และป้ายช่อง
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PDR_COLUMNS, PDR_FIELDS, PDR_FRAGRANCE_OIL_CODE, PDR_SECTIONS, PDR_SIGNER_FIELDS,
  pdrArtworkError, pdrContext, pdrFieldText, pdrFieldVisible, pdrIsArrayField,
  pdrFormContext, pdrGroupTitle, pdrLayout, pdrLayoutKeys, pdrRailSections, pdrRailSectionsFromRequest,
  pdrSectionGroups, pdrSectionRows, pdrValuesFrom,
} from './pdrFields.js';
import { pdrTargetValuesFrom } from './pdrTargets.js';
import { normalizePdr } from './pdr.js';
import { renderPdrDocument } from './pdrDocument.js';
import { requestUsesScentBriefs } from '../master/requestTypes.js';

test('ทะเบียนครอบคลุมคอลัมน์ pdr* ครบทุกตัว — ไม่มีช่องไหนกรอกได้แต่ไม่มีที่แสดง', () => {
  // `normalizePdr` คือฝั่งเขียน · ทะเบียนคือฝั่งอ่าน ⇒ ต้องเป็นชุดเดียวกันเป๊ะ
  const { columns } = normalizePdr({});
  assert.deepEqual([...PDR_COLUMNS].sort(), Object.keys(columns).sort());
  // 29 ช่องของ 0214/0218 + 5 ชื่อผู้เซ็นของ 0221 (ม-45)
  // + 3 ของ 0227: หมวดสินค้าหลายรายการ · "อื่น ๆ" ของบรรจุภัณฑ์และเอกสาร
  // + 1 ของ 0228: หัวน้ำหอมนำไปใช้กับอะไร
  // + 1 ของ 0261: AE Supervisor ย้ายจาก `approvedByName` มาเป็นชื่อบนกระดาษ (ม-124)
  // + 3 ของ 0352: สวิตช์ที่อยู่จัดส่ง (1.7.1) · Archetype ของแบรนด์ + ข้อความเขียนต่อ (1.15)
  // + 6 ของ 0444 (ฟอร์มใหม่ 18/12/2026): บรีฟเนื้อสูตร · Performance · ทดสอบ/วิจัย + รายละเอียด (PDR สูตร) ·
  //   ขอ Allergen (PDR กลิ่น) · เอกสารอื่นที่ต้องการ (รายการ)
  assert.equal(PDR_COLUMNS.length, 48);
});

test('ชื่อผู้เซ็นเป็นช่องบนกระดาษ ไม่ใช่ role — ป้ายตรงกับตารางลายเซ็นของ FM-RD-01', () => {
  // ⚠️ ช่องลงนามในเอกสารอ่านป้ายจากทะเบียนนี้ ⇒ เปลี่ยนชื่อตำแหน่งที่นี่ที่เดียว
  // แล้วฟอร์ม จอ และกระดาษเปลี่ยนพร้อมกัน (สะกดซ้ำเมื่อไรก็เพี้ยนกันเมื่อนั้น)
  const signers = PDR_SECTIONS.find((s) => s.key === 'signers');
  assert.ok(signers, 'ต้องมีหมวดผู้เซ็น');
  // ⚠️ **ลำดับนี้คือลำดับช่องลงนามบนกระดาษ** — `SIGN_SEATS` ต่อท้าย AE ด้วยชุดนี้ตรง ๆ
  // ⭐ AE Supervisor อยู่หัวชุด (ม-124) — เดิมเป็นแถวที่ระบบเติมจาก `approvedByName`
  // ซึ่งตายไปกับประตูหัวหน้า (ม-121) แล้วพิมพ์ `N/A` ค้างทุกใบโดยกรอกไม่ได้
  assert.deepEqual(signers.fields.map((f) => f.label), [
    'Account Executive Supervisor',
    'Sale & Marketing Manager',
    'Perfumer',
    'Product Development Chemist',
    'Project Coordinator',
    'Final Approval (RD Supervisor)',
  ]);
  // ⚠️ ทุกช่องต้องเว้นว่างได้ — ไม่มีใครถูกบังคับให้เซ็นในระบบ (ม-45)
  for (const f of signers.fields) assert.equal(f.type, 'text');
});

test('ทุกช่องมีป้ายชื่อ และ key ห้ามซ้ำ', () => {
  const keys = PDR_FIELDS.map((f) => f.key);
  assert.deepEqual(keys, [...new Set(keys)], 'key ซ้ำ = ช่องหลังทับช่องหน้าเงียบ ๆ');
  for (const f of PDR_FIELDS) assert.ok(f.label, `${f.key}: ไม่มีป้ายชื่อ`);
  for (const s of PDR_SECTIONS) assert.ok(s.title && s.fields.length, `${s.key}: หัวข้อไม่ครบ`);
});

// ── ค่าที่พร้อมแสดง ──────────────────────────────────────────────────────
test('🐞 enum ต้องถูกแปลเป็นป้าย — เอกสารเคยพิมพ์ค่าดิบลงกระดาษที่ส่งลูกค้า', () => {
  const req = { pdrRequestType: 'new_product', pdrCustomerKind: 'existing', pdrTexture: 'premium' };
  const text = (key) => pdrFieldText(PDR_FIELDS.find((f) => f.key === key), req);
  assert.equal(text('requestType'), 'New Product');
  assert.equal(text('customerKind'), 'ลูกค้าเก่า');
  assert.equal(text('texture'), 'PREMIUM');

  // ⚠️ ค่าที่ไม่รู้จักต้องคืนค่าดิบ ไม่ใช่ null — ข้อมูลเก่าที่ enum เปลี่ยนไปแล้ว
  // ต้องยังเห็นบนจอ ไม่ใช่หายเงียบจนดูเหมือนไม่เคยกรอก
  assert.equal(pdrFieldText(PDR_FIELDS.find((f) => f.key === 'texture'), { pdrTexture: 'ของเก่า' }), 'ของเก่า');
});

test('ตัวเลขจัดรูปแบบไทย · ช่องว่างคืน null', () => {
  const cost = PDR_FIELDS.find((f) => f.key === 'targetCost');
  assert.equal(pdrFieldText(cost, { pdrTargetCost: 1200 }), '1,200');
  assert.equal(pdrFieldText(cost, { pdrTargetCost: null }), null);
  assert.equal(pdrFieldText(cost, { pdrTargetCost: '   ' }), null);
});

test('ช่องที่ระบบเติมให้อ่านจากแถวคำร้อง ไม่ใช่จากคอลัมน์ pdr*', () => {
  const req = { requestedByName: 'สมชาย', customerName: 'ลูกค้า ก' };
  const ctx = { briefs: [{ id: 'B1' }, { id: 'B2' }], scentCount: 3 };
  const text = (key) => pdrFieldText(PDR_FIELDS.find((f) => f.key === key), req, ctx);
  assert.equal(text('requester'), 'สมชาย');
  assert.equal(text('customer'), 'ลูกค้า ก');
  assert.equal(text('scentCount'), '3 กลิ่น');
});

// ⭐ 🐞 ใบที่ AE รวบเป็นบรีฟเดียว (ลูกค้าบอกแนวเดียว "ทำแนวสดชื่นมา 3 ทาง") เคยพิมพ์
// ลงกระดาษว่า "1 กลิ่น" ทั้งที่ลูกค้าจ่ายค่าออกแบบมา 3 — เพราะ scentCount ถอยไปใช้
// `briefs.length` เมื่อผู้เรียกไม่ส่งมา · จำนวนที่ลูกค้าจ่ายต้องมาจากใบสั่งขายเสมอ
test('⭐ จำนวนกลิ่น (1.12) มาจากใบสั่งขาย ไม่ใช่จำนวนก้อนบรีฟ', () => {
  const field = PDR_FIELDS.find((f) => f.key === 'scentCount');
  const soLines = [{ fgCode: 'FG-321-03-002', qty: 3 }];
  // บรีฟรวม: ก้อนเดียว แต่ใบสั่งขายขาย 3 กลิ่น
  const merged = pdrContext({ briefs: [{ id: 'B1' }], salesOrderLines: soLines });
  assert.equal(merged.scentCount, 3);
  assert.equal(pdrFieldText(field, {}, merged), '3 กลิ่น');
  // ไม่ส่งบรรทัด SO มา = ไม่รู้ ⇒ N/A · **ห้ามเดาจากจำนวนก้อน**
  const blind = pdrContext({ briefs: [{ id: 'B1' }, { id: 'B2' }] });
  assert.equal(blind.scentCount, null);
  assert.equal(pdrFieldText(field, {}, blind), null);
});

// ⭐ วันที่ร้องขอ = วันที่ยื่น ไม่ใช่วันที่สร้างร่าง (มติผู้ใช้ 2026-08-08)
test('⭐ วันที่ร้องขออ่านจาก submittedAt — ร่างที่ยังไม่ส่งขึ้น N/A', () => {
  const field = PDR_FIELDS.find((f) => f.key === 'requestedAt');
  assert.ok(field, 'ทะเบียนต้องมีช่อง "วันที่ร้องขอ" — เป็นข้อแรกของ Request Information');
  // ร่างค้างไว้สามวันแล้วค่อยกดส่ง — ต้องได้วันที่ยื่น ไม่ใช่วันที่เริ่มพิมพ์
  const sent = { createdAt: '2026-08-05T09:00:00Z', submittedAt: '2026-08-08T14:20:00Z' };
  // ⚠️ DD/MM/YYYY ไม่ใช่ ISO (มติผู้ใช้ 2026-08-10) — กระดาษต้องอ่านเป็นรูปที่คนอ่าน
  // วันที่ ไม่ใช่รูปของฐานข้อมูล · ค.ศ. เหมือนทั้งระบบ
  assert.equal(pdrFieldText(field, sent, pdrContext({ request: sent })), '08/08/2026');
  const draft = { createdAt: '2026-08-05T09:00:00Z' };
  assert.equal(pdrFieldText(field, draft, pdrContext({ request: draft })), null);
});

test('บนจอซ่อนช่องว่าง · บนเอกสารพิมพ์ครบทุกช่อง', () => {
  const spec = PDR_SECTIONS.find((s) => s.key === 'spec');
  const req = { pdrMoq: '50' };
  // ⭐ MOQ ย้ายไปอยู่รายสินค้าแล้ว (mig 0352) — ช่องระดับใบเหลือเป็น `legacy` ที่พิมพ์
  //    เฉพาะใบเก่าที่มีค่า และป้ายบอกตรง ๆ ว่าเป็นค่าที่บันทึกไว้เดิม
  assert.deepEqual(pdrSectionRows(spec, req), [['MOQ ที่คาดหวัง (บันทึกไว้เดิม)', '50']]);
  // ⚠️ ตัวหารไม่ใช่ `spec.fields.length` ดิบ ๆ — ข้อ 2.2/2.3 เป็นตารางรายสินค้า
  // (mig 0229) ไม่ใช่คู่ป้าย/ค่า และช่อง `legacy` โผล่เฉพาะใบที่มีค่าจริง
  const printable = spec.fields.filter((f) => f.type !== 'targets' && !f.legacy);
  // +1 = MOQ ที่ใบนี้มีค่าในช่องเดิม (legacy ที่มีค่ายังพิมพ์)
  assert.equal(pdrSectionRows(spec, req, { includeEmpty: true }).length, printable.length + 1);
  assert.equal(pdrSectionRows(spec, {}, { includeEmpty: true }).length, printable.length);
  // ใบเก่าที่มีค่าในช่องเดิมยังต้องพิมพ์ออกกระดาษ ไม่ใช่หายไปพร้อมการย้ายโครง
  const legacy = pdrSectionRows(spec, { ...req, pdrTargetCost: 1200 });
  assert.deepEqual(legacy, [['Target Cost / KG (บันทึกไว้เดิม)', '1,200'], ['MOQ ที่คาดหวัง (บันทึกไว้เดิม)', '50']]);
});

// ── สามจออ่านจากทะเบียนเดียวกันจริงไหม ────────────────────────────────────
//
// ⚠️ ratchet อ่านซอร์ส — ทั้งสามไฟล์เป็น JSX/HTML ที่เรียกในเทสต์ตรง ๆ ไม่ได้
// แต่ "มีลิสต์ของตัวเองหรือเปล่า" ตรวจจากซอร์สได้ และนั่นคือต้นเหตุของบั๊กพอดี
test('⭐ ฟอร์ม · จอแสดง · เอกสาร อ่านป้ายจากทะเบียนเดียวกัน', () => {
  for (const file of [
    'src/components/requests/PdrForm.js',
    'src/components/requests/PdrSummary.js',
    'src/lib/requests/pdrDocument.js',
  ]) {
    assert.match(readFileSync(file, 'utf8'), /from ['"]@\/lib\/requests\/pdrFields['"]/, file);
  }
});

// 🐞 ปุ่มสลับโหมดบรีฟเคยล้างทุกก้อนทุกครั้ง (`Array.from(... () => ({label:''}))`)
// แม้แต่ตอนแยก 1 → N ซึ่งไม่มีเหตุผลให้ทิ้งอะไรเลย · กติกาย้ายไป `switchBriefMode`
// แล้ว — ถ้าวันไหนมีคนเขียนกลับเป็นสร้างอาเรย์ใหม่ตรง ๆ เทสต์นี้จะดับ
test('⭐ ปุ่มสลับโหมดบรีฟเรียกกติกากลาง ไม่ใช่สร้างอาเรย์ใหม่ทับของเดิม', () => {
  const src = readFileSync('src/components/requests/PdrForm.js', 'utf8');
  assert.match(src, /switchBriefMode/, 'ต้องเรียก switchBriefMode จาก lib/requests/scentBriefs');
  assert.match(src, /briefsDroppedByMerge/, 'ต้องถามก่อนรวบเมื่อมีก้อนที่กรอกไว้จะหาย');
  assert.ok(!/onBriefsChange\(Array\.from/.test(src),
    'ห้ามสร้างอาเรย์ใหม่ทับของเดิม — ของที่คนพิมพ์ไว้จะหายเงียบ');
  // ⚠️ ถามด้วยโมดัลของบ้าน — ตัวห้าม native feedback อยู่ที่ `npm run audit:ui`
  // ซึ่งกวาดทั้งรีโปอยู่แล้ว ไม่ต้องเช็คซ้ำที่นี่ (และเช็คซ้ำแบบอ่านซอร์สจะไป
  // จับคำในคอมเมนต์ของตัวเองด้วย)
  assert.match(src, /confirmAction/);
});

// 🐞 ผู้ใช้เจอเอง 2026-08-10: กดบันทึกร่างแล้วโดนตีกลับ "ราคาและมูลค่าต้องเป็น
// ตัวเลขไม่ติดลบ" เพราะช่องเงินเป็น `Input` ข้อความอิสระ ⇒ พิมพ์ "1,200.-" ได้
// หัวไฟล์ `ui/Input.js` เขียนกฎไว้แล้วว่าช่องเงินต้องใช้ `MoneyInput` แต่ไม่มีอะไรบังคับ
test('⭐ ช่องเงินของ PDR ต้องเป็น MoneyInput ทุกช่อง ไม่ใช่ช่องข้อความอิสระ', () => {
  const src = readFileSync('src/components/requests/PdrForm.js', 'utf8');
  // ⭐ ฟอร์มใหม่ (18/12/2026): ช่องเงินบนหัวใบที่ยังอยู่บนจอ = มูลค่าโปรเจกต์ (PDR กลิ่น) · ช่องเดิมทั้งใบเป็น legacy
  const onScreen = new Set([...pdrLayoutKeys('briefs'), ...pdrLayoutKeys('registry')]);
  const moneyFields = PDR_FIELDS.filter((f) => f.type === 'money' && !f.legacy && onScreen.has(f.key));
  assert.deepEqual(moneyFields.map((f) => f.key), ['projectValue']);
  assert.match(src, /<MoneyInput id="pdr-value"/);
  /* แถวสินค้า: ต้นทุน F/FB (ตัวช่วย `costField` ตัวเดียว) · ราคาที่ S&S ขาย · ราคาขายปลีก = 3 จุด
     ⚠️ ช่องเงินใหม่ต้องเพิ่มเลขนี้ — และต้องเป็น MoneyInput ไม่ใช่ Input type=number */
  assert.equal((src.match(/<MoneyInput\b/g) || []).length, moneyFields.length + 3);
});

// 🐞 บทเรียนซ้ำสองรอบในไฟล์นี้: ของที่ต้อง "เดินสายไปด้วย" แล้วลืม จะหายเงียบ —
// `form.pdr` เคยไม่ถูกส่งไป API ทั้ง 21 ช่อง และ `context` เคยไม่ถูกส่งจากหน้าแก้
// แถวข้อ 2.2/2.3 (mig 0229) เดินสายแยกเหมือนบรีฟ จึงพังแบบเดียวกันได้อีก
test('⭐ แถว 2.2/2.3 ต้องถูกเดินสายครบทุกทาง — กรอก · ส่ง · แก้ · อ่าน · กระดาษ', () => {
  const wired = {
    // ฟอร์มรับแถวและส่งกลับ
    'src/components/requests/PdrForm.js': [/targets/, /onTargetsChange/],
    /* ⭐ **ที่เดียวที่เรียก `PdrForm` แล้ว** (มติผู้ใช้ 2026-08-24 "หน้าแก้ต้องเหมือน
       หน้าสร้าง") — เดิมมีสองที่: ฟอร์มเปิดใบ กับโหมดแก้ที่ `ScentDevDetail` วางเอง
       ⇒ ต้องคอยส่งพร็อพให้ครบทั้งคู่ และเคยลืมมาแล้วจริง (ดูคอมเมนต์ 🐞 ในไฟล์นั้น)
       ⚠️ เหลือที่เดียวคือสิ่งที่ทำให้ลืมไม่ได้อีก — ไม่ใช่แค่ "ตอนนี้ยังไม่ลืม" */
    'src/components/requests/RequestForm.js': [/targets=\{/, /onTargetsChange=\{/],
    // payload ตอนสร้าง และตอนกดบันทึกในหน้ารายละเอียด
    'src/lib/master/requestCreate.js': [/pdrTargets/],
    'src/app/requests/[id]/page.js': [/pdrTargets/, /pdrTargetValuesFrom/],
    // ด่านฝั่ง server ทั้งสองทาง
    'src/app/api/sa/requests/route.js': [/normalizePdrTargets/],
    'src/app/api/sa/requests/[id]/route.js': [/normalizePdrTargets/],
    // โหลดแถวมากับใบ · จอสรุป · เอกสาร
    // ⭐ จอสรุปกับเอกสารอ่านข้อ 2.1–2.7 ผ่าน `pdrTargetFacts` ตัวเดียวกัน (mig 0352) —
    //    ไม่ใช่ต่างคนต่างไล่ `PDR_TARGET_KINDS` เองแบบเดิม
    'src/lib/materialPricesAdmin.js': [/dept_request_pdr_targets/],
    // ⭐ ฟอร์มใหม่ (18/12/2026): จอสรุปใช้ข้อของจอ (`pdrTargetScreenFacts`) · กระดาษงวด 2 ยังเป็น `pdrTargetFacts`
    'src/components/requests/PdrSummary.js': [/pdrTargetScreenFacts/],
    // ⭐ งวด 2: กระดาษใช้ข้อของฟอร์มใหม่ตัวเดียวกับจอ
    'src/lib/requests/pdrDocument.js': [/pdrTargetScreenFacts/],
    // ด่านกลิ่นรายแถว (ข้อ 2.1) ทั้งสองทางของ server + ด่านกดส่ง
    'src/lib/requests/stages.js': [/pdrTargetsSubmitError/],
  };
  for (const file of ['src/app/api/sa/requests/route.js', 'src/app/api/sa/requests/[id]/route.js']) {
    assert.match(readFileSync(file, 'utf8'), /pdrTargetScentCheck/, `${file}: ขาดด่านกลิ่นรายแถว`);
    assert.match(readFileSync(file, 'utf8'), /pickScent: requestPdrRowsPickScent\(/, `${file}: ไม่ได้บอก normalizer ว่าเก็บกลิ่นไหม`);
  }
  for (const [file, patterns] of Object.entries(wired)) {
    const src = readFileSync(file, 'utf8');
    for (const re of patterns) assert.match(src, re, `${file}: ขาด ${re}`);
  }
  // ⚠️ ห้ามงอกที่เรียกที่สองกลับมา — นั่นคือรูปเดิมของบั๊ก "ลืมส่งพร็อพข้างเดียว"
  assert.doesNotMatch(
    readFileSync('src/components/requests/details/ScentDevDetail.js', 'utf8'),
    /<PdrForm\b/,
    'ScentDevDetail วางฟอร์ม PDR เอง — โหมดแก้ต้องอยู่ใน RequestForm ที่เดียว',
  );
});

// 🐞 โรคเดียวกับช่องเงินที่ผู้ใช้เจอ 2026-08-10 แต่เป็นเรื่องความยาว: เพดานอยู่ฝั่ง
// server ส่วนกล่องกรอกรับได้ไม่จำกัด ⇒ พิมพ์ยาวเกินแล้วเพิ่งรู้ตอนกดบันทึก · ตอนนี้
// เพดานประกาศที่ทะเบียน (`max`) ที่เดียว แล้วทั้งฟอร์มและด่านอ่านตัวเดียวกัน
test('⭐ ทุกช่องที่มีเพดานความยาว ต้องมี maxLength บนกล่องกรอกด้วย', () => {
  const src = readFileSync('src/components/requests/PdrForm.js', 'utf8');
  // ช่องเลือก (select) พิมพ์เองไม่ได้อยู่แล้ว · ช่อง legacy ไม่มีกล่องบนฟอร์ม
  // ⭐ ฟอร์มใหม่ (18/12/2026): ช่องที่ผังของทั้งสองชนิดไม่ใช้แล้ว (เอกสาร "อื่น ๆ ระบุ") ไม่มีกล่องบนฟอร์ม
  const onScreen = new Set([...pdrLayoutKeys('briefs'), ...pdrLayoutKeys('registry')]);
  const typed = PDR_FIELDS.filter((f) => f.max && !f.legacy && f.type !== 'select' && onScreen.has(f.key));
  assert.equal(typed.length > 0, true);
  // สามทางที่ฟอร์มส่งเพดานเข้าไป: ระบุคีย์ตรง ๆ · ลูป VP (`cap(key)`) · ลูปผู้เซ็น (`f.max`)
  const looped = new Set(['vpAttribute', 'vpBenefit', 'vpValue',
    ...PDR_SECTIONS.find((s) => s.key === 'signers').fields.map((f) => f.key)]);
  const missing = typed
    .filter((f) => !looped.has(f.key) && !src.includes(`cap("${f.key}")`))
    .map((f) => f.key);
  assert.deepEqual(missing, [], `ช่องที่ยังไม่ได้ใส่ maxLength: ${missing.join(', ')}`);
  assert.match(src, /max=\{cap\(key\)\}/, 'ลูป Value Proposition ต้องส่งเพดานเข้าไปด้วย');
  assert.match(src, /maxLength=\{f\.max\}/, 'ลูปช่องผู้เซ็นต้องส่งเพดานเข้าไปด้วย');
});

// ⚠️ เพดานต้อง **ไม่หลวมกว่า CHECK ของ 0214/0218** — ตัวเลขชุดนี้คือสิ่งเดียวที่กัน
// error ดิบของ Postgres ไม่ให้โผล่หน้าผู้ใช้ ⇒ ตรึงไว้ทั้งชุด แก้เมื่อไรต้องแก้ migration ด้วย
test('⭐ เพดานความยาวตรงกับที่ฐานยอมรับ', () => {
  const byKey = Object.fromEntries(PDR_FIELDS.filter((f) => f.max).map((f) => [f.key, f.max]));
  assert.equal(byKey.specialRequirements, 2000);
  assert.equal(byKey.vpAttribute, 2000);
  assert.equal(byKey.customerBrand, 200);
  assert.equal(byKey.moq, 100);
  assert.equal(byKey.requestType, 40);
  assert.equal(byKey.signPerfumer, 200);
  // ทุกช่องข้อความที่มีคอลัมน์ต้องมีเพดาน — ไม่มี = เขียนยาวเท่าไรก็ได้ลงฐาน
  const uncapped = PDR_FIELDS
    .filter((f) => f.column && ['text', 'tick', 'textarea', 'select'].includes(f.type) && !f.max)
    .map((f) => f.key);
  assert.deepEqual(uncapped, [], `ช่องข้อความที่ยังไม่มีเพดาน: ${uncapped.join(', ')}`);
});

test('⭐ ไม่มีจอไหนเขียนป้ายของตัวเองซ้ำอีก', () => {
  // ป้ายที่เคยเพี้ยนกันจริงในสามจอ — ต้องไม่มีตัวไหนถูกพิมพ์ตายไว้ในไฟล์อื่น
  const DRIFTED = ['Target Cost / Unit', 'ข้อมูลลูกค้าและคำขอ', 'วันที่ต้องการจำหน่ายสินค้า'];
  for (const file of [
    'src/components/requests/PdrForm.js',
    'src/components/requests/PdrSummary.js',
    'src/lib/requests/pdrDocument.js',
  ]) {
    const src = readFileSync(file, 'utf8');
    for (const text of DRIFTED) assert.ok(!src.includes(text), `${file}: ยังมี "${text}"`);
  }
});

test('🐞 แถวลายเซ็น AE Supervisor อ่านจากช่องที่กรอกได้ ไม่ใช่คอลัมน์ที่ตายแล้ว (ม-124)', () => {
  // 🐞 **ของจริงที่เกิดแล้ว** — แถวนี้เคยผูกกับ `approvedByName` ของประตูหัวหน้า
  // (mig 0216) · ถอดขั้นนั้นทั้งขั้นใน ม-121 แล้วไม่มีใครเขียนคอลัมน์นั้นอีก ⇒
  // `cell()` เจอค่าว่างแล้วพิมพ์ `N/A` **ค้างทุกใบ** และไม่มีช่องไหนบนฟอร์มกรอกได้
  // ⇒ ด่านนี้กันไม่ให้แถวลายเซ็นถูกผูกกลับไปหาคอลัมน์ที่ระบบไม่ได้เขียนแล้ว
  const doc = (request) => renderPdrDocument({ request, briefs: [], company: {}, form: {} });

  // กรอกแล้วต้องขึ้นชื่อที่กรอก
  const filled = doc({
    docNo: 'SB-26080001', status: 'acknowledged',
    pdrSignAeSupervisor: 'สมชาย ทดสอบ',
    // ⚠️ ค่าเก่าของประตูที่ถอดไปแล้ว — ต้อง **ไม่** ถูกหยิบมาใช้
    approvedByName: 'หัวหน้าคนเก่า',
  });
  assert.ok(filled.includes('สมชาย ทดสอบ'), 'ชื่อที่กรอกต้องขึ้นบนกระดาษ');
  assert.ok(!filled.includes('หัวหน้าคนเก่า'),
    'กระดาษต้องไม่อ่าน approvedByName อีก — ขั้นนั้นถูกถอดไปแล้ว (ม-121)');

  // ไม่กรอก = N/A เหมือนแถวผู้เซ็นอื่นที่เว้นว่าง (ไม่ใช่ค้างเพราะไม่มีที่กรอก)
  const blank = doc({ docNo: 'SB-26080002', status: 'acknowledged' });
  assert.ok(blank.includes('Account Executive Supervisor'), 'แถวต้องยังอยู่บนกระดาษ');
});

test('เอกสารพิมพ์ป้ายไทยของ enum ไม่ใช่รหัสในระบบ', () => {
  const html = renderPdrDocument({
    request: {
      docNo: 'SB-26080001', status: 'acknowledged', customerName: 'ลูกค้า ก',
      pdrRequestType: 'new_product', pdrCustomerKind: 'existing', pdrTexture: 'premium',
    },
    briefs: [],
    company: {},
    form: {},
  });
  for (const raw of ['new_product', 'existing', 'premium']) {
    assert.ok(!html.includes(`>${raw}<`), `เอกสารยังพิมพ์ค่าดิบ "${raw}"`);
  }
  // ⭐ ฟอร์มใหม่ (งวด 2): ประเภทงานพิมพ์ป้ายตามชนิด PDR · ลักษณะเนื้อทั้งใบ (ฟอร์มเดิม) ขึ้นหมวด "บันทึกไว้แบบฟอร์มเดิม"
  for (const label of ['ออกแบบกลิ่นใหม่', 'ลูกค้าเก่า', 'PREMIUM']) {
    assert.ok(html.includes(label), `เอกสารต้องมี "${label}"`);
  }
});

// ── ช่องที่ขาดจากฟอร์มกระดาษ (mig 0218) ──────────────────────────────────
//
// ⚠️ ทั้งหมดนี้มาจากการไล่เทียบทะเบียนกับ PDF ของ FM-RD-01 Rev.02 ทีละข้อ
test('ครบทุกข้อที่เคยขาดจากฟอร์มกระดาษ', () => {
  const keys = PDR_FIELDS.map((f) => f.key);
  for (const key of [
    'coordinator',        // ผู้ร้องขอ AC
    'department',         // แผนก — เคยมีบนเอกสารแล้วหล่นตอนรวมทะเบียน (#1055)
    'prevProductCode',    // รหัสสินค้า/ลูกค้าก่อนหน้า
    'sampleDue',          // วันที่คาดหวังกำหนดส่งตัวอย่างกลิ่น
    'contactName', 'contactPhone',            // 1.1 · 1.2
    'packagingForms', 'packagingArtwork',     // 2.8
    'vpAttribute', 'vpBenefit', 'vpValue',    // 2.9
    'documents', 'exportDocNote',             // Regulatory
  ]) assert.ok(keys.includes(key), `ขาดช่อง ${key}`);
});

test('ช่องติ๊กหลายตัวแสดงเป็นป้ายไทยคั่นด้วย · · ว่างคืน null', () => {
  const docs = PDR_FIELDS.find((f) => f.key === 'documents');
  assert.equal(pdrFieldText(docs, { pdrDocuments: ['coa', 'halal'] }), 'COA · ฮาลาล (Halal)');
  assert.equal(pdrFieldText(docs, { pdrDocuments: [] }), null);
  assert.equal(pdrFieldText(docs, {}), null);
});

// ── ทุกวันที่บนกระดาษ PDR เป็น DD/MM/YYYY ค.ศ. ─────────────────────────
// มติผู้ใช้ 2026-08-10 · เดิมหลุด ISO ดิบออกกระดาษ 4 จุด เพราะทางเดินต่างกัน:
// หัวใบผ่าน `requestedAtText` · วันคาดหวังผ่าน `sampleDueText` · ส่วนข้อ 1.13/1.14
// เป็น `type: 'date'` ที่ไม่มี case ของตัวเอง เลยตกไปที่ `String(raw)` ท้ายฟังก์ชัน
// ⚠️ ค.ศ. ไม่ใช่ พ.ศ. — พ.ศ. ใช้เฉพาะ "วันที่มีผล" ของเอกสารควบคุมเท่านั้น
test('⭐ วันที่บนกระดาษ PDR เป็น DD/MM/YYYY ค.ศ. ทุกจุด ไม่มี ISO ดิบหลุด', () => {
  const req = {
    submittedAt: '2026-08-08T14:20:00Z',
    requestedDueDate: '2026-08-20',
    pdrWantedAt: '2026-09-01',
    pdrSellFrom: '2026-12-25',
  };
  const ctx = pdrContext({ request: req });
  const textOf = (key) => pdrFieldText(PDR_FIELDS.find((f) => f.key === key), req, ctx);

  assert.equal(textOf('requestedAt'), '08/08/2026');   // หัวใบ
  assert.equal(textOf('sampleDue'), '20/08/2026');
  assert.equal(textOf('wantedAt'), '01/09/2026');      // ข้อ 1.13
  assert.equal(textOf('sellFrom'), '25/12/2026');      // ข้อ 1.14

  for (const key of ['requestedAt', 'sampleDue', 'wantedAt', 'sellFrom']) {
    assert.doesNotMatch(String(textOf(key)), /\d{4}-\d{2}-\d{2}/, `${key} ยังพิมพ์ ISO ดิบ`);
  }
});

test('ช่องวันที่ที่ยังไม่มีค่า ต้องคืน null (N/A) ไม่ใช่ "-"', () => {
  // `fmtDate(null)` คืน "-" ซึ่งบนกระดาษอ่านเหมือน "ไม่มีวัน" ทั้งที่ความหมายคือ
  // "ยังไม่ถึงขั้นที่มีวัน" (ร่างที่ยังไม่กดส่ง) ⇒ ต้องกันไว้ก่อนเรียก fmtDate
  const draft = { createdAt: '2026-08-05T09:00:00Z' };
  const ctx = pdrContext({ request: draft });
  assert.equal(pdrFieldText(PDR_FIELDS.find((f) => f.key === 'requestedAt'), draft, ctx), null);
  assert.equal(pdrFieldText(PDR_FIELDS.find((f) => f.key === 'wantedAt'), draft, ctx), null);
  assert.equal(pdrFieldText(PDR_FIELDS.find((f) => f.key === 'sampleDue'), draft, ctx), null);
});

test('วันคาดหวังตัวอย่างอ่านจาก requestedDueDate เดิม ไม่ใช่คอลัมน์ใหม่', () => {
  // ⚠️ เก็บซ้ำอีกช่องเมื่อไรก็ได้สองวันที่ขัดกันโดยไม่มีใครรู้ว่าอันไหนจริง
  const f = PDR_FIELDS.find((x) => x.key === 'sampleDue');
  assert.equal(f.column, undefined);
  assert.equal(pdrFieldText(f, { requestedDueDate: '2026-08-20' }), '20/08/2026');
  assert.equal(pdrFieldText(f, { requestedDueDate: '2026-08-20', urgent: true }), '20/08/2026 · ด่วน');
  assert.equal(pdrFieldText(f, {}), null);
});

test('ช่องที่ขึ้นตามเงื่อนไข — ซ่อนบนฟอร์มเท่านั้น ไม่ลบค่า', () => {
  const prev = PDR_FIELDS.find((f) => f.key === 'prevProductCode');
  assert.equal(pdrFieldVisible(prev, { requestType: 'modification' }), true);
  assert.equal(pdrFieldVisible(prev, { requestType: 'cost_reduction' }), true);
  assert.equal(pdrFieldVisible(prev, { requestType: 'new_product' }), false);

  const exp = PDR_FIELDS.find((f) => f.key === 'exportDocNote');
  assert.equal(pdrFieldVisible(exp, { documents: ['export'] }), true);
  assert.equal(pdrFieldVisible(exp, { documents: ['coa'] }), false);
  assert.equal(pdrFieldVisible(exp, {}), false);

  // ⚠️ จอแสดง/เอกสารไม่ผ่านด่านนี้ — ค่าที่ยังอยู่ต้องเห็นเสมอ ไม่งั้นข้อมูลหายจาก
  // สายตาทั้งที่ยังอยู่ในฐานข้อมูล (เช่นเปลี่ยนประเภทคำขอทีหลัง)
  const spec = PDR_SECTIONS.find((s) => s.key === 'request');
  const rows = pdrSectionRows(spec, { pdrRequestType: 'new_product', pdrPrevProductCode: 'FG-001' });
  assert.ok(rows.some(([, v]) => v === 'FG-001'));
});

test('⭐ ติ๊กว่ามีภาพประกอบแล้วต้องแนบจริง — บังคับตอนกดส่ง ไม่ใช่ตอนเปิดใบ', () => {
  const has = { packagingArtwork: 'has' };
  // ตอนเปิดใบยังแนบไม่ได้ (ไฟล์ต้องมี id ของคำร้องก่อน) ⇒ ต้องไม่บล็อก
  assert.equal(pdrArtworkError(has, { attachmentCount: 0 }), null);
  assert.match(pdrArtworkError(has, { attachmentCount: 0, stage: 'submit' }), /ต้องแนบไฟล์ภาพ/);
  assert.equal(pdrArtworkError(has, { attachmentCount: 1, stage: 'submit' }), null);
  assert.equal(pdrArtworkError({ packagingArtwork: 'none' }, { stage: 'submit' }), null);
  assert.equal(pdrArtworkError({}, { stage: 'submit' }), null);
});

test('ค่าที่ระบบเติมให้มาจากดีลและทะเบียนลูกค้า', () => {
  const ctx = pdrContext({
    request: { requestedByName: 'คนกดปุ่ม', customerName: 'ลูกค้า ก' },
    customer: { contacts: [{ name: 'คุณเอ', phone: '0812345678', line: '@aei' }] },
    deal: { code: 'D-26080001', ownerName: 'ผู้ดูแล AE', acOwnerName: 'ผู้ประสานงาน AC' },
    briefs: [{ id: 'B1' }],
  });
  assert.equal(ctx.requester, 'ผู้ดูแล AE');
  assert.equal(ctx.coordinator, 'ผู้ประสานงาน AC');
  assert.equal(ctx.contactName, 'คุณเอ');
  assert.equal(ctx.contactPhone, '0812345678 · @aei');
  assert.equal(ctx.deal, 'D-26080001');

  // ⚠️ ดีลยังไม่ระบุ AE → ถอยไปใช้คนเปิดใบ (ช่องว่างบนเอกสารที่ต้องมีคน
  // รับผิดชอบเสมอ แย่กว่าชื่อที่ใกล้ความจริงที่สุด) · AC ไม่มีทางถอย ปล่อยว่าง
  const bare = pdrContext({ request: { requestedByName: 'คนกดปุ่ม' } });
  assert.equal(bare.requester, 'คนกดปุ่ม');
  assert.equal(bare.coordinator, null);

  // ผู้ติดต่อรุ่นเก่าที่ยังไม่ย้ายไป contacts[] (0033) ต้องยังอ่านได้
  const legacy = pdrContext({ customer: { contactPerson: 'คุณบี', contactPhone: '021234567' } });
  assert.equal(legacy.contactName, 'คุณบี');
  assert.equal(legacy.contactPhone, '021234567');
});

test('🐞 หน้าเปิดคำร้องกับหน้ารายละเอียดต้องได้ค่าเติมเองชุดเดียวกัน', () => {
  // ก่อนหน้านี้หน้าเปิดคำร้องส่งแค่ customer/deal ⇒ AC · ผู้ติดต่อ · วันคาดหวัง
  // ค้างเป็นเส้นประ "เติมจาก…" ทั้งที่เลือกใบสั่งขายแล้ว ส่วนอีกสองจอเติมครบ
  const args = {
    request: { requestedDueDate: '2026-08-20', urgent: true, customerName: 'ลูกค้า ก' },
    customer: { contacts: [{ name: 'คุณเอ', phone: '0812345678' }] },
    deal: { code: 'D-1', ownerName: 'ผู้ดูแล AE', acOwnerName: 'ผู้ประสานงาน AC' },
    briefs: [{ id: 'B1' }],
  };
  const ctx = pdrContext(args);
  assert.equal(ctx.sampleDue, '20/08/2026 · ด่วน');

  // ค่าที่ context ให้มา ต้องเป็นค่าเดียวกับที่จอแสดง/เอกสารอ่านผ่าน pdrFieldText
  for (const key of ['requester', 'coordinator', 'contactName', 'contactPhone', 'sampleDue']) {
    const field = PDR_FIELDS.find((f) => f.key === key);
    assert.equal(pdrFieldText(field, args.request, ctx), ctx[key], key);
  }
});

test('ด่วนแต่ยังไม่ระบุวัน ต้องยังขึ้นให้เห็นว่าด่วน', () => {
  assert.equal(pdrContext({ request: { urgent: true } }).sampleDue, 'ยังไม่ระบุวัน · ด่วน');
  assert.equal(pdrContext({ request: {} }).sampleDue, null);
});

// ── ครบตามฟอร์มกระดาษ FM-RD-01 Rev.02 (ผู้ใช้ส่งไฟล์มาเทียบ 2026-08-07) ────
//
// ⚠️ **ratchet ของ "ต้องมีคำถามทั้งหมด"** — ฟอร์มกระดาษเป็นสัญญากับคนที่กรอกอยู่
// ทุกวัน · ช่องที่หายไปเงียบ ๆ แปลว่าเขากรอกลงกระดาษได้แต่พิมพ์จากระบบแล้วหาย
test('ทุกข้อของฟอร์มกระดาษมีที่เก็บในทะเบียน', () => {
  const keys = new Set(PDR_FIELDS.map((f) => f.key));
  const required = [
    // Request Information
    'requester', 'coordinator', 'department', 'requestType', 'prevProductCode',
    'sampleDue', 'urgentReason',
    // 1. Customer Information (1.1–1.14)
    'contactName', 'contactPhone', 'customer', 'customerBrand', 'moodTone',
    'brandDirection', 'shipTo', 'customerKind', 'projectValue',
    'targetDemographic', 'targetPsychographic', 'targetPainpoint',
    'productKind', 'scentCount', 'wantedAt', 'sellFrom',
    // 2. Product Specifications (2.2–2.10 · 2.1.x อยู่ที่บรีฟรายกลิ่น)
    'targetCost', 'targetPrice', 'moq', 'texture', 'color', 'packSize',
    'packagingForms', 'packagingArtwork', 'vpAttribute', 'vpBenefit', 'vpValue',
    'brandSample',
    // Regulatory & Compliance
    'documents', 'exportDocNote', 'specialRequirements',
    // Final Review & Approval
    'signSalesManager', 'signPerfumer', 'signChemist', 'signCoordinator', 'signFinalApprover',
  ];
  const missing = required.filter((k) => !keys.has(k));
  assert.deepEqual(missing, [], `ขาดคำถามจากฟอร์มกระดาษ: ${missing.join(', ')}`);
});

test('2.9 Value Proposition เป็น "ติ๊กแล้วเขียนต่อ" ตามกระดาษ ไม่ใช่ช่องเปล่า', () => {
  // กระดาษมีช่องติ๊กหน้าทั้งสามคำ เหมือนข้อ 1.10 ⇒ ทำเป็นช่องข้อความเปล่าจะเสีย
  // ข้อมูลว่า "ข้อไหนลูกค้าสนใจ" ตอนที่ยังไม่ได้เขียนรายละเอียด
  for (const key of ['vpAttribute', 'vpBenefit', 'vpValue']) {
    const f = PDR_FIELDS.find((x) => x.key === key);
    assert.equal(f.type, 'tick', key);
    assert.equal(f.group, 'Value Proposition', key);
  }
});

// ── หมวดสินค้า: รหัสในฐานข้อมูล ชื่อบนจอ ─────────────────────────────────
//
// 🐞 ผู้ใช้ทักมาเอง (2026-08-09): เพิ่มหมวดในฟอร์มแล้วป้ายขึ้น "01-005 อโรม่าออยล์"
// แต่จอสรุปกับเอกสารพิมพ์ "01-005 · 01-003" เปล่า ๆ เพราะทะเบียนหมวดไม่ได้เดินทาง
// ไปถึงสองที่นั้น ⇒ ทะเบียนต้องอยู่ใน `pdrContext` ตัวกลาง ไม่ใช่ต่างจอต่างเดินสาย
const CATEGORY_REGISTRY = [
  { mainCategoryCode: '01', typeCode: '005', nameTh: 'อโรม่าออยล์' },
  { mainCategoryCode: '01', typeCode: '003', nameTh: 'เทียนหอม' },
];

test('⭐ ป้ายหมวดสินค้ามาจากทะเบียนใน context — ไม่ใช่รหัสเปล่า', () => {
  const field = PDR_FIELDS.find((f) => f.key === 'productKinds');
  const request = { pdrProductKinds: ['01-005', '01-003'] };
  assert.equal(
    pdrFieldText(field, request, pdrContext({ categories: CATEGORY_REGISTRY })),
    '01-005 อโรม่าออยล์ · 01-003 เทียนหอม',
  );
  // ⚠️ ไม่มีทะเบียน = พิมพ์รหัสดิบ ไม่ใช่ค่าว่าง — ใบที่มีข้อมูลต้องอ่านออกเสมอ
  assert.equal(pdrFieldText(field, request, {}), '01-005 · 01-003');
});

test('⭐ ช่อง legacy ที่ว่างต้องไม่ติดไปบนกระดาษ — ทั้งแบบรายแถวและแบบจัดกลุ่ม', () => {
  const section = PDR_SECTIONS.find((s) => s.key === 'customer');
  const legacyField = PDR_FIELDS.find((f) => f.key === 'productKind');
  assert.equal(legacyField.legacy, true, 'productKind ต้องยังเป็นช่อง legacy');

  const empty = { pdrProductKinds: ['01-005'] };
  const groupTitles = (request) => pdrSectionGroups(section, request, {})
    .flatMap((g) => g.fields.map((f) => f.key));
  assert.ok(!groupTitles(empty).includes('productKind'), 'ใบใหม่ต้องไม่มีบรรทัด legacy');
  assert.ok(
    !pdrSectionRows(section, empty, { includeEmpty: true })
      .some(([label]) => label === legacyField.label),
  );

  // ใบเก่าที่มีค่าจริงต้องยังอ่านได้ทั้งสองทาง
  const old = { pdrProductKind: 'ครีมบำรุงผิว' };
  assert.ok(groupTitles(old).includes('productKind'));
  assert.ok(
    pdrSectionRows(section, old, { includeEmpty: true })
      .some(([label, value]) => label === legacyField.label && value === 'ครีมบำรุงผิว'),
  );
});

test('🐞 ช่องที่เก็บเป็นอาเรย์ต้องกลับมาเป็นอาเรย์ตอนเปิดโหมดแก้ — ไม่ใช่สตริง', () => {
  // ของจริง: `pdrValuesFrom` รู้จักแต่ `multi` ⇒ ช่องชนิด `categories` ถูก String()
  // ⇒ ฟอร์มเรียก `.map()` บนสตริง ⇒ **กดแก้แล้วเข้าหมวดข้อมูลลูกค้า จอพังทั้งหมวด**
  const row = { pdrProductKinds: ['01-005', '01-003'], pdrDocuments: ['coa'] };
  const values = pdrValuesFrom(row);
  for (const field of PDR_FIELDS.filter((f) => f.column && pdrIsArrayField(f))) {
    assert.ok(Array.isArray(values[field.key]), `${field.key} ต้องเป็นอาเรย์`);
  }
  assert.deepEqual(values.productKinds, ['01-005', '01-003']);
  // ใบเก่าที่คอลัมน์ยังว่าง (ก่อน mig 0227) ต้องได้อาเรย์ว่าง ไม่ใช่ ""
  assert.deepEqual(pdrValuesFrom({}).productKinds, []);
});

test('⭐ เลือกหมวดหัวน้ำหอมแล้วช่อง "นำไปใช้กับอะไร" ต้องโผล่ — หมวดอื่นต้องไม่โผล่', () => {
  // โน้ตสีแดงข้อ 1.11 บนกระดาษเคยเป็นแค่คำขยายป้าย ไม่มีที่ให้ตอบ (มติผู้ใช้ 2026-08-09)
  const field = PDR_FIELDS.find((f) => f.key === 'fragranceUse');
  assert.equal(pdrFieldVisible(field, { productKinds: [PDR_FRAGRANCE_OIL_CODE] }), true);
  assert.equal(pdrFieldVisible(field, { productKinds: ['01-003'] }), false);
  // เลือกหลายหมวดโดยมีหัวน้ำหอมอยู่ด้วย ก็ต้องโผล่
  assert.equal(pdrFieldVisible(field, { productKinds: ['01-003', PDR_FRAGRANCE_OIL_CODE] }), true);
  assert.equal(pdrFieldVisible(field, {}), false);
});

// ── รางหมวด: เกจอันเดียว เลขชุดเดียว ─────────────────────────────────────
//
// 🐞 ตรวจ 2026-08-17 (SB-26080002): รางฝั่งอ่านกับฝั่งแก้เป็นคนละฟังก์ชัน นับคนละแบบ
// ⇒ กดปุ่ม "แก้ไข" แล้วเลขเปลี่ยนใต้ตาคน — ข้อมูลคำขอ 6/8 → 1/1 · ลูกค้า 14/18 → 9/12
// · สเปก 6/13 → 4/10 · และป้ายหมวดก็คนละชุด (ฝั่งอ่านมีเลขนำ ฝั่งแก้ไม่มี)
test('⭐ รางหมวด PDR: โหมดอ่านกับโหมดแก้ต้องได้ป้ายและเลขชุดเดียวกัน', () => {
  const row = {
    kind: 'scent_dev',
    pdrRequestType: 'new_product',
    pdrCustomerKind: 'existing',
    pdrSignPerfumer: 'คุณเอ',
    targets: [{ categoryCode: '01-003', fOn: true, fPricePerKg: '1200' }],
  };
  const briefs = [{ brief: 'สดชื่น' }, { brief: '' }];

  const read = pdrRailSectionsFromRequest(row, briefs, row.targets);
  // ปุ่ม "แก้ไข" เปิดโหมดแก้ด้วยตัวแปลงชุดนี้เป๊ะ (ดู /requests/[id] · action `edit`)
  const edit = pdrRailSections(
    pdrValuesFrom(row), briefs, row.targets.map(pdrTargetValuesFrom),
    { withBriefs: requestUsesScentBriefs(row) },
  );
  assert.deepEqual(read, edit);
  // ⭐ ฟอร์มใหม่ (18/12/2026): หมวด "บรีฟกลิ่น" ของ PDR กลิ่นนับก้อนบรีฟรวมกับช่องระดับใบ
  const brief = read.find((s) => s.key === 'brief');
  assert.ok(brief, 'พัฒนากลิ่นต้องมีหมวดบรีฟ');
  assert.equal(brief.label, '3 บรีฟกลิ่น');
});

test('⭐ พัฒนาสูตร NPD ไม่มีหมวดบรีฟกลิ่น — กลิ่นมาจากทะเบียนรายแถวสินค้า', () => {
  // มติผู้ใช้ 2026-09-11 · ม-40: กลิ่นใหม่เกิดได้ทางเดียวคือใบพัฒนากลิ่น
  // ⚠️ ส่งบรีฟหลงมาก็ต้องไม่โผล่ — ตัวตัดสินคือทะเบียนหัวข้อ ไม่ใช่จำนวนก้อน
  const rail = pdrRailSectionsFromRequest(
    { kind: 'formula_dev', variant: 'npd' }, [{ brief: 'หลงมา' }], [],
  );
  assert.deepEqual(rail.map((s) => s.key), ['ref', 'job', 'customer', 'brief', 'spec', 'pack', 'doc', 'signers']);
  // ⭐ หมวด "กลิ่น + บรีฟสูตร" นับเฉพาะช่องของใบ (บรีฟเนื้อสูตร · Performance · ทดสอบ/วิจัย) — ก้อนบรีฟที่หลงมาไม่เข้าตัวหาร
  const brief = rail.find((s) => s.key === 'brief');
  assert.equal(brief.label, '3 กลิ่น + บรีฟสูตร');
  assert.equal(brief.count.total, 3);
  assert.equal(brief.count.filled, 0);
});

test('⭐ ตัวหารของเกจต้องไม่นับช่องที่คนกรอกแตะไม่ได้', () => {
  // ช่อง `derived` (วันที่คาดหวังส่งตัวอย่าง) ระบบเติมเอง ⇒ ไม่เข้าตัวหาร · หมวดข้อมูลอ้างอิงจึงเป็น 0/0
  // ⭐ ฟอร์มใหม่ (18/12/2026): ประเภทงาน · วันที่ต้องการสินค้า · กำหนดวางจำหน่าย = 3 ช่องของ PDR กลิ่น
  const scent = pdrRailSectionsFromRequest({ kind: 'scent_dev', pdrRequestType: 'new_product' }, [], []);
  assert.equal(scent.find((s) => s.key === 'ref').count.total, 0);
  const job = scent.find((s) => s.key === 'job');
  assert.equal(job.count.total, 3);
  assert.equal(job.count.filled, 1);

  // PDR สูตร: "อ้างอิงสูตร / FG เดิม" นับเฉพาะงานแก้จากสูตรเดิม (`showFor`)
  const npd = (t) => pdrRailSectionsFromRequest({ kind: 'formula_dev', variant: 'npd', pdrRequestType: t }, [], [])
    .find((s) => s.key === 'job');
  assert.equal(npd('new_product').count.total, 3);
  assert.equal(npd('modification').count.total, 4);
});

test('หมวดที่ไม่มีช่องบังคับต้องประกาศ `optional` — รางจะได้ไม่ขึ้น 0/6 เหมือนงานค้าง', () => {
  const signers = pdrRailSectionsFromRequest({}, [], []).find((s) => s.key === 'signers');
  assert.equal(signers.count.optional, true);
  // หมวดที่มีช่องบังคับจริงต้องไม่ติดธงนี้
  const job = pdrRailSectionsFromRequest({}, [], []).find((s) => s.key === 'job');
  assert.ok(!job.count.optional);
});

test('⭐ รางของฟอร์มใหม่ = หมวดตามผัง `pdrLayout` ของชนิด PDR · เลขหมวดชุดใหม่', () => {
  // ⭐ มติเจ้าของ 17–18/12/2026 — ฟอร์มใหม่จัดกลุ่มตามชีตเสนอ FM-RD-01 · กระดาษงวด 2 ยังเป็นแบบเดิม
  //    ⇒ ป้ายรางคือชื่อหมวดของผังเป๊ะ (เลข 1 / 2 / 2.1 ของกระดาษเดิมจะชี้ผิดที่)
  const rail = pdrRailSectionsFromRequest({ kind: 'scent_dev' }, [], []);
  assert.deepEqual(rail.map((s) => s.key), ['ref', 'job', 'customer', 'brief', 'spec', 'doc', 'signers']);
  // ⭐ งวด 2 (มติเจ้าของ 18/12/2026 "ตั้งเลขใหม่ ทั้งจอและกระดาษ"): ป้าย = เลขหมวดใหม่ + ชื่อหมวด · ข้อมูลอ้างอิง/ผู้เซ็นไม่มีเลข
  const titles = Object.fromEntries(pdrLayout('briefs').map((g) => [g.key, pdrGroupTitle(g, 'briefs')]));
  for (const s of rail) assert.equal(s.label, titles[s.key]);
  assert.deepEqual(rail.map((s) => s.label), [
    'ข้อมูลอ้างอิง', '1 ประเภทงาน + กำหนดการ', '2 ลูกค้า / แบรนด์', '3 บรีฟกลิ่น',
    '4 ข้อกำหนดผลิตภัณฑ์ / ราคา', '5 เอกสาร + ไฟล์', 'ผู้เซ็นบนเอกสาร',
  ]);
});

/* ── ช่องผู้เซ็นผูกกับตำแหน่งในระบบ (มติผู้ใช้ 2026-09-01) ──────────────────
   ⭐ ช่องเสนอรายชื่อคนที่ถือตำแหน่งนั้นให้เลือก แทนพิมพ์ชื่อมือทุกใบ
   🐞 กับดัก: `roles` พิมพ์ผิดหนึ่งตัวอักษร = ช่องนั้น **ไม่เสนอใครเลย** เงียบ ๆ
      (ไม่มี error · ดูเหมือนแค่ยังไม่มีคนถือตำแหน่ง) ⇒ ผูกกับทะเบียน role จริง */
test('ช่องผู้เซ็น: roles ต้องเป็น role ที่มีอยู่จริงในทะเบียน', async () => {
  const { ROLES } = await import('@/lib/permissions');
  const signers = PDR_SECTIONS.find((s) => s.key === 'signers').fields;
  for (const f of signers) {
    for (const role of f.roles || []) {
      assert.ok(ROLES.includes(role), `${f.key}: role "${role}" ไม่มีในทะเบียน`);
    }
  }
});

test('ช่องผู้เซ็น: สี่ตำแหน่งของ RD ผูกครบ · ช่องที่ไม่มี role ในระบบต้องพิมพ์เอง', () => {
  const byKey = Object.fromEntries(
    PDR_SECTIONS.find((s) => s.key === 'signers').fields.map((f) => [f.key, f]),
  );
  assert.deepEqual(byKey.signPerfumer.roles, ['rd_perfumer']);
  assert.deepEqual(byKey.signChemist.roles, ['rd_chemist']);
  assert.deepEqual(byKey.signCoordinator.roles, ['rd_coordinator']);
  assert.deepEqual(byKey.signFinalApprover.roles, ['rd_supervisor']);
  assert.deepEqual(byKey.signAeSupervisor.roles, ['ae_supervisor']);
  /* ⚠️ Sale & Marketing Manager **ไม่มี role ในระบบ** — ต้องไม่ผูกมั่ว ๆ กับตำแหน่ง
     ใกล้เคียง ไม่งั้นช่องจะเสนอชื่อคนผิดตำแหน่งให้เซ็น */
  assert.equal(byKey.signSalesManager.roles, undefined);
});

/* ── ทะเบียนช่องผู้เซ็นใช้ร่วมสองที่ (มติผู้ใช้ 2026-09-02) ─────────────────
   ⭐ ฟอร์ม PDR (แท็บที่ห้า) กับกล่อง "รับเรื่อง" อ่านลิสต์เดียวกัน
   🐞 ถ้าไล่เขียนชื่อช่องซ้ำสองที่ พอเพิ่ม/ตัดช่องเมื่อไร กล่องรับเรื่องจะเขียนคอลัมน์ที่
      ฟอร์มไม่รู้จัก (หรือหายไปเงียบ ๆ) — โรคเดิมของฟอร์มนี้ที่ ม-45 เพิ่งแก้ไป */
test('PDR_SIGNER_FIELDS = ช่องของหมวด signers ตัวเดียวกัน ครบทุกคีย์ที่ผู้เรียกใช้', () => {
  const fromSection = PDR_SECTIONS.find((s) => s.key === 'signers').fields;
  assert.deepEqual(PDR_SIGNER_FIELDS.map((f) => f.key), fromSection.map((f) => f.key));
  assert.equal(PDR_SIGNER_FIELDS.length, 6);
  for (const f of PDR_SIGNER_FIELDS) {
    // `column` = ที่เขียนลง DB (ฝั่ง API วนจากลิสต์นี้) · `max` = ตัดความยาว
    assert.ok(f.column?.startsWith('pdrSign'), `${f.key}: column ผิดรูป`);
    assert.equal(typeof f.max, 'number', `${f.key}: ไม่มี max`);
    assert.ok(f.label, `${f.key}: ไม่มีป้าย`);
    // ทุกช่องต้องอยู่ใน PDR_COLUMNS ด้วย ไม่งั้นด่าน "คอลัมน์หลุดจากจอ" มองไม่เห็น
    assert.ok(PDR_COLUMNS.includes(f.column), `${f.key}: ไม่อยู่ใน PDR_COLUMNS`);
  }
});

test('ช่องที่ระบบเติมบอกที่มาตามรูปทรงของใบ — ใบที่ผูกแค่ดีลต้องไม่อ้าง "SO" ที่ไม่มี', () => {
  const customer = PDR_SECTIONS.find((s) => s.key === 'customer');
  const sources = (request) => Object.fromEntries(
    pdrSectionRows(customer, request, { includeEmpty: true, withSource: true })
      .map(([label, , from]) => [label, from]),
  );
  const npd = sources({ kind: 'formula_dev', variant: 'npd' });
  assert.equal(npd['ดีล'], 'เติมจากดีล');
  assert.equal(npd['ชื่อบริษัท'], 'เติมจากดีล');
  assert.equal(npd['จำนวนกลิ่นที่ต้องการพัฒนา'], 'นับกลิ่นไม่ซ้ำจากแถวสินค้าในหมวด 2');
  const scent = sources({ kind: 'scent_dev' });
  assert.equal(scent['ดีล'], 'เติมจาก SO');
  assert.equal(scent['จำนวนกลิ่นที่ต้องการพัฒนา'], 'เติมจากใบสั่งขาย');
});

test('⭐ 1.12 ของใบ NPD นับกลิ่นไม่ซ้ำจากแถวสินค้า — ไม่ใช่จาก SO ว่างที่ findRequest ส่งมาเป็น []', () => {
  // 🐞 findRequest ส่ง `salesOrderLines = []` (ไม่ใช่ null) ให้ใบที่ไม่มี SO ⇒ ถ้าเช็คแค่ความจริง
  //    ของอาเรย์ จะนับ SO ว่างได้ 0 แล้ว 1.12 ของ NPD ขึ้นว่างทุกใบ
  const ctx = pdrContext({
    request: { kind: 'formula_dev', variant: 'npd' },
    salesOrderLines: [],
    targets: [{ scentId: 'A' }, { scentId: 'B' }, { scentId: 'A' }],
  });
  assert.equal(ctx.scentCount, 2);
  const address = pdrContext({
    customer: { addresses: [{ id: 'A1', address: '99/1 ถ.รัชดาภิเษก', useFor: 'both', isPrimary: true }] },
  });
  assert.match(address.customerAddress, /99\/1 ถ\.รัชดาภิเษก/);
  assert.equal(pdrContext({ customer: { name: 'ไม่มีที่อยู่' } }).customerAddress, null);
});

test('⭐ context ของฟอร์ม: โหมดแก้ใช้ก้อนของ server · วันส่งตัวอย่างกับจำนวนกลิ่นคิดสดจากฟอร์ม', () => {
  const derived = { contactName: null, sampleDue: '30/09/2026', scentCount: null };
  const server = { contactName: 'คุณเอ', customerAddress: '99/1', sampleDue: '01/01/2026', scentCount: 3 };
  // พัฒนากลิ่น โหมดแก้ — ฐานจาก server · SO ที่เลือกในฟอร์มยังไม่มี ⇒ จำนวนจาก server
  const edit = pdrFormContext({ form: { kind: 'scent_dev' }, derived, serverContext: server });
  assert.equal(edit.contactName, 'คุณเอ');
  assert.equal(edit.customerAddress, '99/1');
  assert.equal(edit.sampleDue, '30/09/2026', 'วันส่งตัวอย่างต้องตามช่องวันที่ที่กำลังแก้');
  assert.equal(edit.scentCount, 3);
  assert.equal(pdrFormContext({ form: { kind: 'scent_dev' }, derived, serverContext: server, soScentCount: 5 }).scentCount, 5);
  // NPD — นับจากแถวสินค้าในฟอร์มเสมอ (ไม่ใช่ค่าเก่าของ server)
  const npd = pdrFormContext({
    form: { kind: 'formula_dev', variant: 'npd', pdrTargets: [{ scentId: 'A' }, { scentId: 'B' }, { scentId: '' }] },
    derived, serverContext: server,
  });
  assert.equal(npd.scentCount, 2);
  // ฝั่งสร้าง — ไม่มี server ⇒ ฐานคือของที่คิดฝั่งจอ
  assert.equal(pdrFormContext({ form: { kind: 'scent_dev' }, derived }).contactName, null);
});
