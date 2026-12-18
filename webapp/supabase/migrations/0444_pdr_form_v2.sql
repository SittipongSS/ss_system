-- ============================================================
--  Migration 0444: แบบฟอร์ม PDR ฉบับเสนอ (FM-RD-01 ใหม่) งวด 1 — ช่องใหม่ของฟอร์มกรอก
--                  PDR กลิ่น (พัฒนากลิ่น) / PDR สูตร (พัฒนาสูตร NPD) · มติเจ้าของ 17–18/12/2026
--
--  ⭐ ที่มา: เจ้าของติ๊กชีต "FM-RD-01 · ช่องไหนใช้กับ PDR กลิ่น / PDR สูตร" (17/12) แล้วสั่ง
--  "แก้ฟอร์ม PDR สูตร กับ กลิ่น ในสุขให้หน่อย จะได้ลองใช้" (18/12) · เลือกขึ้น prod ทีละงวด:
--  งวด 1 = ฟอร์มกรอก + หน้ารายละเอียด · งวด 2 = กระดาษ FM-RD-01 (ยังพิมพ์แบบเดิม)
--
--  ช่องใหม่:
--    หัวใบ (dept_requests)
--      pdrFormulaBrief   PDR สูตร · บรีฟเนื้อสูตร / ความต้องการลูกค้า (PDR กลิ่นใช้บรีฟรายกลิ่นเดิม)
--      pdrPerformance    PDR สูตร · Performance (PDR กลิ่นเก็บรายบรีฟที่ dept_request_scents)
--      pdrResearchMode   PDR สูตร · ทดสอบ / วิจัย — none | internal | external
--      pdrResearchTopic  PDR สูตร · อยากให้ทดสอบอะไร
--      pdrAllergen       PDR กลิ่น · ขอ Allergen (true | false | NULL = ยังไม่ตอบ)
--      pdrDocTags        ทั้งสองแบบ · เอกสารอื่นที่ต้องการ (รายการชื่อเอกสาร 1 ค่า = 1 เอกสาร)
--    บรีฟรายกลิ่น (dept_request_scents)
--      researchMode      ทดสอบ / วิจัย ของบรีฟก้อนนั้น — none | internal | external
--    แถวสินค้า (dept_request_pdr_targets)
--      retailPricePerUnit  ราคาขายปลีกของลูกค้า / หน่วย (แยกจาก pricePerUnit = ราคาที่ S&S ขาย)
--      concentration       ความเข้มข้นน้ำหอม — edc | edt | edp | parfum
--      colorMode           สี — none (ไม่แต่งสี) | tinted (แต่งสี · ระบุสีใน color)
--
--  ⚠️ **ชุดตัวเลือกไม่ผูก CHECK** — ทะเบียนอยู่ฝั่งโค้ด (แพตเทิร์น 0214 · 0352) · ที่ตรวจที่นี่คือ
--     ความยาว/ช่วงตัวเลข เป็นตาข่ายชั้นสุดท้ายหลังด่านภาษาไทยของแอป
--  ⚠️ **ไม่ย้ายค่าของใบเก่า** — ใบเดิมยังอ่านได้ครบ: ช่องที่ฟอร์มใหม่ไม่ใช้แล้ว (เช่น ติ๊กเอกสาร COA)
--     ยังโชว์บนหน้ารายละเอียดในกล่อง "บันทึกไว้แบบฟอร์มเดิม" และกระดาษพิมพ์เหมือนเดิม
--
--  additive ล้วน · ไม่แตะข้อมูลเดิม · รันซ้ำได้
--  🛑 **ต้องรันก่อน deploy โค้ด** — PostgREST ปฏิเสธทั้งก้อนเมื่อ body มีคอลัมน์ที่ยังไม่มี
--     (บันทึก PDR ทุกใบจะล้มจนกว่าจะรัน)
--  ⚠️ รันมือบน Supabase SQL Editor (DDL รันผ่าน PostgREST ไม่ได้)
-- ============================================================

BEGIN;

-- ── หัวใบ ────────────────────────────────────────────────────────────────
ALTER TABLE public.dept_requests
  ADD COLUMN IF NOT EXISTS "pdrFormulaBrief"  text,
  ADD COLUMN IF NOT EXISTS "pdrPerformance"   text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "pdrResearchMode"  text,
  ADD COLUMN IF NOT EXISTS "pdrResearchTopic" text,
  ADD COLUMN IF NOT EXISTS "pdrAllergen"      boolean,
  ADD COLUMN IF NOT EXISTS "pdrDocTags"       text[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.dept_requests."pdrFormulaBrief" IS
  'PDR สูตร — บรีฟเนื้อสูตร / ความต้องการลูกค้า (ฟอร์มใหม่ 18/12/2026)';
COMMENT ON COLUMN public.dept_requests."pdrPerformance" IS
  'PDR สูตร — Performance ของกลิ่นในสินค้า · key จากทะเบียนฝั่งโค้ด (SCENT_PERFORMANCE)';
COMMENT ON COLUMN public.dept_requests."pdrResearchMode" IS
  'PDR สูตร — ทดสอบ/วิจัย: none | internal | external (ไม่มี CHECK ชุดค่า โดยเจตนา)';
COMMENT ON COLUMN public.dept_requests."pdrResearchTopic" IS
  'PDR สูตร — อยากให้ทดสอบอะไร (ล้างเมื่อเลือก none)';
COMMENT ON COLUMN public.dept_requests."pdrAllergen" IS
  'PDR กลิ่น — ขอ Allergen · true/false · NULL = ยังไม่ตอบ';
COMMENT ON COLUMN public.dept_requests."pdrDocTags" IS
  'PDR — เอกสารอื่นที่ลูกค้าต้องการ เป็นรายการชื่อเอกสาร (แทนติ๊ก pdrDocuments ของฟอร์มเดิม)';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dept_requests_pdr_v2_check') THEN
    ALTER TABLE public.dept_requests
      ADD CONSTRAINT dept_requests_pdr_v2_check CHECK (
        ("pdrFormulaBrief"  IS NULL OR char_length("pdrFormulaBrief")  <= 4000)
        AND ("pdrResearchMode"  IS NULL OR char_length("pdrResearchMode")  <= 40)
        AND ("pdrResearchTopic" IS NULL OR char_length("pdrResearchTopic") <= 500)
        AND cardinality("pdrPerformance") <= 10
        AND cardinality("pdrDocTags") <= 20
      );
  END IF;
END $$;

-- ── บรีฟรายกลิ่น ──────────────────────────────────────────────────────────
ALTER TABLE public.dept_request_scents
  ADD COLUMN IF NOT EXISTS "researchMode" text;

COMMENT ON COLUMN public.dept_request_scents."researchMode" IS
  'PDR กลิ่น — ทดสอบ/วิจัยของบรีฟก้อนนี้: none | internal | external · รายละเอียดอยู่ที่ researchTopic';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dept_request_scents_research_mode_check') THEN
    ALTER TABLE public.dept_request_scents
      ADD CONSTRAINT dept_request_scents_research_mode_check CHECK (
        "researchMode" IS NULL OR char_length("researchMode") <= 40
      );
  END IF;
END $$;

-- ── แถวสินค้า ─────────────────────────────────────────────────────────────
ALTER TABLE public.dept_request_pdr_targets
  ADD COLUMN IF NOT EXISTS "retailPricePerUnit" numeric,
  ADD COLUMN IF NOT EXISTS "concentration"      text,
  ADD COLUMN IF NOT EXISTS "colorMode"          text;

COMMENT ON COLUMN public.dept_request_pdr_targets."retailPricePerUnit" IS
  'PDR สูตร — ราคาขายปลีกของลูกค้า บาท/หน่วย (pricePerUnit = ราคาที่ S&S ขายลูกค้า)';
COMMENT ON COLUMN public.dept_request_pdr_targets."concentration" IS
  'PDR สูตร — ความเข้มข้นน้ำหอม edc | edt | edp | parfum (เฉพาะหมวดน้ำหอม)';
COMMENT ON COLUMN public.dept_request_pdr_targets."colorMode" IS
  'สี: none = ไม่แต่งสี · tinted = แต่งสี (ระบุสีที่ color) · NULL = ยังไม่ตอบ / ใบเดิม';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dept_request_pdr_targets_v2_check') THEN
    ALTER TABLE public.dept_request_pdr_targets
      ADD CONSTRAINT dept_request_pdr_targets_v2_check CHECK (
        ("retailPricePerUnit" IS NULL OR "retailPricePerUnit" >= 0)
        AND ("concentration" IS NULL OR char_length("concentration") <= 40)
        AND ("colorMode"     IS NULL OR char_length("colorMode")     <= 40)
      );
  END IF;
END $$;

COMMIT;

-- ── ตรวจหลังรัน ──────────────────────────────────────────────────────────
SELECT table_name, column_name, data_type
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND (
     (table_name = 'dept_requests' AND column_name IN
       ('pdrFormulaBrief','pdrPerformance','pdrResearchMode','pdrResearchTopic','pdrAllergen','pdrDocTags'))
     OR (table_name = 'dept_request_scents' AND column_name = 'researchMode')
     OR (table_name = 'dept_request_pdr_targets' AND column_name IN ('retailPricePerUnit','concentration','colorMode'))
   )
 ORDER BY table_name, column_name;
