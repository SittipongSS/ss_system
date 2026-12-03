-- ============================================================
--  Migration 0442: ใบสั่งขายย้อนหลัง "รวม VAT แล้ว" — ถอด VAT ออกจากยอดเหมือนใบเสนอราคา/ใบสั่งขายปกติ
--                  (มติเจ้าของ 03/12/2026 ข้อ 4 "ใบสั่งขายย้อนหลังแยกเป็นงานถัดไป" · docs/vat-included-split.md)
--
--  ⭐ ที่มา: ตั้งแต่มติ 03/12 ใบ "รวม VAT แล้ว" (vatRate 0) เก็บ VAT = ปัด2(ยอดทั้งสิ้น × 7 ÷ 107) และยอดทั้งสิ้นเท่าเดิม
--    (`quoteTotals` · `includedVatOf` ใน lib/salesPlanning.js) ⇒ ก่อน VAT = ยอดทั้งสิ้น − VAT ถูกทุกจอ
--    แต่ RPC ของใบย้อนหลังตรวจเงินหัวใบด้วยรูปเดียว `|ยอดรวม − ส่วนลด + VAT − ยอดทั้งสิ้น| ≤ 0.01`
--    ⇒ ใบรวม VAT ที่ถอดแล้วถูกตีกลับ `historical_so_money_mismatch` · ฟอร์มใบย้อนหลังจึงยังส่ง VAT 0 (`splitIncludedVat: false`)
--
--  ── ปะอะไร (2 แถว · pg_get_functiondef แบบ 0394/0409 — ไม่ก๊อปเนื้อทั้งตัวมาไว้ที่นี่) ─────────────────────
--   M1  create_historical_sales_order · update_historical_sales_order — ด่านเงินหัวใบ (ข้อ ⑦ ของ 0374) รับได้สองรูป:
--         บวก VAT ท้ายใบ  ยอดรวม − ส่วนลด + VAT = ยอดทั้งสิ้น  (เดิมทุกตัวอักษร · รวมใบ "รวม VAT แล้ว" ที่ VAT ยังเป็น 0 จากโค้ดรุ่นก่อน)
--         รวม VAT แล้ว   ตัวเลือกของใบ (`p_header->'intake'->>'vatRate'`) = 0 · ยอดรวม − ส่วนลด = ยอดทั้งสิ้น ·
--                        VAT = ปัด2(ยอดทั้งสิ้น × 7 ÷ 107) — ทั้งสองข้อเผื่อ 0.01
--         ไม่เข้ารูปไหนเลย = `historical_so_money_mismatch` เหมือนเดิม · actualAmount = GREATEST(0, ยอดทั้งสิ้น − VAT) ของ 0374 ถูกเองทั้งสองรูป
--   ⛔ ไม่มี M2 — ตัวถอดบรรทัดของใบย้อนหลัง (0366) ถูก DROP ไปแล้วที่ 0374 ข้อ 6 ⇒ บนฐานจริงไม่มีให้ปะ
--      🐞 03/12 ร่างแรกมีแถว M2 → SQL Editor ตอบ `mig_0442_patch_overload … count=0` ทั้งไฟล์ถอย (ไม่มีอะไรเปลี่ยน)
--         ยาม `historicalVatIncludedMigration.test.mjs` ตรวจแล้วว่าทุกฟังก์ชันที่ปะไม่ถูก DROP หลังนิยามล่าสุด
--   · บล็อกขึ้นต้นด้วยป้าย "-- 0442/M1 ▶" และจบด้วย "-- 0442/M1 ◀"
--   · anchor ต้องเจอ **ครั้งเดียวพอดี** ทั้งใน prosrc และ pg_get_functiondef · overload ต้องมีตัวเดียว · มีป้ายแล้ว = ข้าม
--   · ⚠️ ไฟล์นี้ไม่มีคำว่า FUNCTION ตามด้วย public. + ชื่อ (แม้ในคอมเมนต์) — ยาม "นิยามล่าสุด" ของหลายเทสต์หาด้วยข้อความนั้น
--     CREATE OR REPLACE ผ่าน EXECUTE คงสิทธิ์/เจ้าของ/SECURITY DEFINER/search_path เดิม ⇒ ไม่มี REVOKE/GRANT
--
--  ── ลำดับ deploy ─────────────────────────────────────────────────────────────────────
--   1) รันไฟล์นี้ที่ SQL Editor แล้วรัน SELECT ตรวจข้างล่าง (ได้ 1 ทั้งสองช่อง)
--   2) merge → deploy production (โค้ดที่ส่งใบย้อนหลัง "รวม VAT แล้ว" แบบถอด VAT)
--   ช่วงรันถึง deploy: โค้ดรุ่นเดิมส่ง VAT 0 ⇒ ผ่านรูปบวก VAT เหมือนเดิม — **ไม่มีอะไรเปลี่ยนจนกว่าจะ deploy**
--   ⛔ ห้าม deploy ก่อนรัน: โค้ดใหม่ส่งใบรวม VAT แบบถอดแล้ว ⇒ ฐานเดิมตีกลับ `historical_so_money_mismatch` (ดัง ไม่เงียบ · ไม่มีอะไรลงฐาน)
--
--  ── ตรวจหลังรัน (อ่านอย่างเดียว · ทุกช่องต้องเป็น 1) ─────────────────────────────────────
--   SELECT
--     (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--       WHERE n.nspname = 'public' AND p.proname = 'create_historical_sales_order' AND strpos(p.prosrc, '0442/M1 ◀') > 0) AS m1_create,
--     (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--       WHERE n.nspname = 'public' AND p.proname = 'update_historical_sales_order' AND strpos(p.prosrc, '0442/M1 ◀') > 0) AS m1_update;
--
--  ── ถอยกลับ (คืนเนื้อก่อนไฟล์นี้ทุกไบต์ · คัดทั้งบล็อกแล้วลอก "--" + ช่องว่าง 6 ตัวต้นบรรทัดออก) ──────────────
--      DO $undo$
--      DECLARE r record; v_oid oid; v_def text; v_hits integer;
--      BEGIN
--        FOR r IN SELECT * FROM (VALUES
--          ('create_historical_sales_order', '-- 0442/M1 ▶.*?-- 0442/M1 ◀',
--           $o$IF abs(v_subtotal - v_discount + v_vat - v_total) > 0.01 THEN RAISE EXCEPTION 'historical_so_money_mismatch'; END IF;$o$),
--          ('update_historical_sales_order', '-- 0442/M1 ▶.*?-- 0442/M1 ◀',
--           $o$IF abs(v_subtotal - v_discount + v_vat - v_total) > 0.01 THEN RAISE EXCEPTION 'historical_so_money_mismatch'; END IF;$o$)
--        ) AS t(fn, pattern, original)
--        LOOP
--          SELECT p.oid INTO v_oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--           WHERE n.nspname = 'public' AND p.proname = r.fn;
--          v_def := pg_get_functiondef(v_oid);
--          SELECT count(*) INTO v_hits FROM regexp_matches(v_def, r.pattern, 'g');
--          IF v_hits <> 1 THEN RAISE EXCEPTION 'undo_0442 % hits=%', r.fn, v_hits; END IF;
--          EXECUTE regexp_replace(v_def, r.pattern, r.original);
--        END LOOP;
--      END $undo$;
--
--  ⚠️ DDL — รันมือบน Supabase SQL Editor (ทางรันผ่าน PostgREST ใช้ได้เฉพาะ DML)
--  ✅ รันซ้ำได้ — ฟังก์ชันที่มีป้ายแล้วถูกข้าม ("ปะไว้แล้ว") · ตรวจท้ายรันทุกรอบ
--  ⛔ ไม่แตะ: ตาราง/คอลัมน์/ข้อมูล · ขั้นส่ง/อนุมัติ (ตรวจแค่ผลรวมบรรทัด = ยอดรวม และงวด = ยอดทั้งสิ้น — ถูกทั้งสองรูป) ·
--     ใบที่บันทึกไปแล้ว (ไล่แก้ด้วย scripts/backfill-vat-included-split.mjs — ฐานจริง 03/12: ใบย้อนหลัง 4 ใบ ยกเลิกทั้งหมด บวก VAT ทั้งหมด)
-- ============================================================

BEGIN;

-- ── ปะ ─────────────────────────────────────────────────────────────────────────
DO $patch$
DECLARE
  r record;
  v_n integer;
  v_oid oid;
  v_src text;
  v_def text;
  v_hits_src integer;
  v_hits_def integer;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('create_historical_sales_order',
        $re$IF abs\(v_subtotal - v_discount \+ v_vat - v_total\) > 0\.01 THEN RAISE EXCEPTION 'historical_so_money_mismatch'; END IF;$re$,
        $rp$-- 0442/M1 ▶ เงินหัวใบสมดุลได้สองรูป (มติเจ้าของ 03/12/2026 · docs/vat-included-split.md):
  --   บวก VAT ท้ายใบ  ยอดรวม − ส่วนลด + VAT = ยอดทั้งสิ้น (เดิม · รวมใบ "รวม VAT แล้ว" ที่ VAT ยังเป็น 0)
  --   รวม VAT แล้ว   ตัวเลือก VAT ของใบ = 0 · ยอดรวม − ส่วนลด = ยอดทั้งสิ้น · VAT = ปัด2(ยอดทั้งสิ้น × 7 ÷ 107) (includedVatOf)
  IF abs(v_subtotal - v_discount + v_vat - v_total) > 0.01
     AND NOT (COALESCE(p_header->'intake'->>'vatRate', '') = '0'
              AND abs(v_subtotal - v_discount - v_total) <= 0.01
              AND abs(v_vat - round(v_total * 7 / 107, 2)) <= 0.01) THEN
    RAISE EXCEPTION 'historical_so_money_mismatch';
  END IF;
  -- 0442/M1 ◀$rp$,
        '0442/M1'),
      ('update_historical_sales_order',
        $re$IF abs\(v_subtotal - v_discount \+ v_vat - v_total\) > 0\.01 THEN RAISE EXCEPTION 'historical_so_money_mismatch'; END IF;$re$,
        $rp$-- 0442/M1 ▶ เงินหัวใบสมดุลได้สองรูป (มติเจ้าของ 03/12/2026 · docs/vat-included-split.md):
  --   บวก VAT ท้ายใบ  ยอดรวม − ส่วนลด + VAT = ยอดทั้งสิ้น (เดิม · รวมใบ "รวม VAT แล้ว" ที่ VAT ยังเป็น 0)
  --   รวม VAT แล้ว   ตัวเลือก VAT ของใบ = 0 · ยอดรวม − ส่วนลด = ยอดทั้งสิ้น · VAT = ปัด2(ยอดทั้งสิ้น × 7 ÷ 107) (includedVatOf)
  IF abs(v_subtotal - v_discount + v_vat - v_total) > 0.01
     AND NOT (COALESCE(p_header->'intake'->>'vatRate', '') = '0'
              AND abs(v_subtotal - v_discount - v_total) <= 0.01
              AND abs(v_vat - round(v_total * 7 / 107, 2)) <= 0.01) THEN
    RAISE EXCEPTION 'historical_so_money_mismatch';
  END IF;
  -- 0442/M1 ◀$rp$,
        '0442/M1')
    ) AS t(fn, anchor, replacement, marker)
  LOOP
    SELECT count(*) INTO v_n
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = r.fn;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'mig_0442_patch_overload % count=%', r.fn, v_n;
    END IF;

    SELECT p.oid, p.prosrc INTO v_oid, v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = r.fn;

    IF strpos(v_src, r.marker || ' ◀') > 0 THEN
      RAISE NOTICE '0442: % % — ปะไว้แล้ว', r.marker, r.fn;
      CONTINUE;
    END IF;

    v_def := pg_get_functiondef(v_oid);
    SELECT count(*) INTO v_hits_src FROM regexp_matches(v_src, r.anchor, 'g');
    SELECT count(*) INTO v_hits_def FROM regexp_matches(v_def, r.anchor, 'g');
    IF v_hits_src <> 1 OR v_hits_def <> 1 THEN
      RAISE EXCEPTION 'mig_0442_patch_anchor % % hits=%/%', r.marker, r.fn, v_hits_src, v_hits_def;
    END IF;

    EXECUTE regexp_replace(v_def, r.anchor, r.replacement);
    RAISE NOTICE '0442: % % — ปะแล้ว', r.marker, r.fn;
  END LOOP;
END
$patch$;

-- ── ตรวจท้าย — ไม่ครบ = RAISE ทั้งไฟล์ถอย ─────────────────────────────────────────────────────
DO $verify$
DECLARE
  r record;
  v_src text;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('create_historical_sales_order', '0442/M1'),
      ('update_historical_sales_order', '0442/M1')
    ) AS t(fn, marker)
  LOOP
    SELECT p.prosrc INTO v_src
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = r.fn;
    IF v_src IS NULL
       OR (length(v_src) - length(replace(v_src, r.marker || ' ▶', ''))) / length(r.marker || ' ▶') <> 1
       OR (length(v_src) - length(replace(v_src, r.marker || ' ◀', ''))) / length(r.marker || ' ◀') <> 1 THEN
      RAISE EXCEPTION 'mig_0442_verify % %', r.marker, r.fn;
    END IF;
  END LOOP;
END
$verify$;

COMMIT;
