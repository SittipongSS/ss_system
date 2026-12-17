-- ── 0443 · เคาน์เตอร์ FG ต้องข้ามเลขรันที่มีคนถืออยู่แล้ว ─────────────────────
--
-- ⭐ ที่มา (มติเจ้าของ 17/12/2026 "FG กับ AR สร้างแบบกรอกเองในสุข แก้เป็นกรอกได้ทั้ง
--   รูปแบบระบบใหม่และระบบเก่า"): ตั้งแต่ใบนี้เป็นต้นไป **โหมดกรอกเองรับรหัสรูปแบบที่ระบบ
--   ออกให้ด้วย** (`FG-AAAA-BB-CCC-DDDDD`) — เพื่อพิมพ์รหัสที่ ERP ออกให้ลงสุขได้ตรง ๆ
--   ⇒ เลขรัน 5 หลักในตาราง `products` ไม่ได้มาจากเคาน์เตอร์ทางเดียวอีกต่อไป
--
-- 🔴 **ปัญหาที่ต้องปิดพร้อมกัน** — เรื่องเดียวกับที่ mig 0287 ปิดให้ AR (หัวไฟล์ 0287 เขียน
--   ไว้แล้วว่า "วันไหนเปิดให้พิมพ์ fgCode รูปแบบใหม่ ต้องยกท่อนวนนี้ไปใส่ให้ครบ"):
--   `create_product_with_code` (mig 0248) เช็คว่าเลขว่างจริงไหม **เฉพาะเลขที่หยิบจากกองเลขคืน**
--   ขาเคาน์เตอร์เชื่อสนิทว่าเลขถัดไปว่างเสมอ
--
--   คนพิมพ์ `FG-0390-01-002-10400` ตอนเคาน์เตอร์อยู่ที่ 10350:
--     · เคาน์เตอร์รันมาถึง 10400 กับลูกค้า/หมวดเดียวกัน → INSERT ชน unique → ฟังก์ชันโยน →
--       **การบวกเคาน์เตอร์ rollback ไปด้วย** ⇒ กดกี่ครั้งก็ได้ 10400 ซ้ำ = เพิ่มสินค้าด้วยสวิตช์
--       "ระบบใหม่" ไม่ได้อีกเลยทั้งระบบ
--     · ลูกค้า/หมวดอื่น → ไม่ชน unique แต่ได้เลขรันซ้ำกับใบที่พิมพ์ไว้ ซึ่งผิดกติกา "เลขรัน
--       นับรวมทั้งระบบ" (mig 0230) แบบเงียบ ๆ
--
--   ใบนี้จึงให้ขาเคาน์เตอร์ **วนบวกจนกว่าจะได้เลขรันที่ไม่มีใบไหนในระบบใช้** — เช็คที่ท่อนท้าย
--   ของรหัสรูปแบบใหม่ทุกใบ (ไม่ใช่เฉพาะ prefix ของใบนี้) เงื่อนไขเดียวกับขากองเลขคืนของ 0248
--
-- ⚠️ **ไม่ดันเคาน์เตอร์ตามเลขที่พิมพ์** (ทางเลือกที่ตกไป เหตุผลเดียวกับ 0287) — พิมพ์
--   `…-90000` ครั้งเดียว = เผาเลข 10351–89999 ทิ้งทั้งช่วง เอาคืนไม่ได้ (trigger mig 0241)
--
-- ⚠ รันมือบน Supabase · รันซ้ำได้ (CREATE OR REPLACE ทั้งใบ)
--   ท่อนอื่นของฟังก์ชันคัดลอกมาจาก mig 0248 ทั้งบรรทัด — ที่ต่างมีเฉพาะ LOOP ของขาเคาน์เตอร์
--   (ไม่มี migration รุ่นหลังปะฟังก์ชันนี้ด้วย pg_get_functiondef — เช็คแล้ว 17/12/2026)

CREATE OR REPLACE FUNCTION public.create_product_with_code(
  p_prefix text,
  p_width integer,
  p_row jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_no      integer;
  v_seed    integer := 10000;  -- เลขแรกที่จะออกคือ 10001 (mig 0230)
  v_cols    text;
  v_payload jsonb;
  v_result  jsonb;
BEGIN
  IF p_prefix IS NULL OR p_prefix = '' THEN RAISE EXCEPTION 'master_code_prefix_required'; END IF;
  IF p_width IS NULL OR p_width < 1 OR p_width > 9 THEN RAISE EXCEPTION 'master_code_width_invalid'; END IF;

  -- ⚠️ เลขรัน FG นับรวมทั้งระบบ (mig 0230) — ท่อนหน้าของใบที่คืนเลขมากับใบที่กำลังจะ
  -- ออกเป็นคนละลูกค้า/คนละหมวดได้ตามปกติ · "ว่างจริงไหม" จึงต้องเช็คที่**ท่อนท้ายของ
  -- รหัส FG รูปแบบใหม่ทุกใบ** ไม่ใช่เฉพาะ prefix ของใบนี้
  LOOP
    DELETE FROM public.entity_number_reclaimed
    WHERE scope = 'FG'
      AND no = (
        SELECT r.no FROM public.entity_number_reclaimed r
        WHERE r.scope = 'FG' ORDER BY r.no LIMIT 1 FOR UPDATE SKIP LOCKED
      )
    RETURNING no INTO v_no;

    EXIT WHEN v_no IS NULL;
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.products
      WHERE "fgCode" ~ '^FG-\d{4}-\d{2}-\d{3}-\d{5}$'
        AND split_part("fgCode", '-', 5) = lpad(v_no::text, p_width, '0')
    );
  END LOOP;

  IF v_no IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.entity_number_counters WHERE scope = 'FG' AND month = '-') THEN
      SELECT GREATEST(v_seed, COALESCE(max(split_part("fgCode", '-', 5)::integer), 0))
      INTO v_seed
      FROM public.products
      WHERE "fgCode" ~ '^FG-\d{4}-\d{2}-\d{3}-\d{5}$';
    END IF;

    -- ⭐ ใบนี้: บวกแล้วเช็คว่าเลขรันว่างทั้งระบบ ไม่ว่างก็บวกต่อ (เหตุผลอยู่หัวไฟล์)
    -- เคาน์เตอร์เดินหน้าอย่างเดียวเหมือนเดิม — เลขที่ข้ามไปคือเลขที่มีเจ้าของอยู่แล้ว
    LOOP
      INSERT INTO public.entity_number_counters AS c (scope, month, "lastNo")
      VALUES ('FG', '-', v_seed + 1)
      ON CONFLICT (scope, month) DO UPDATE SET "lastNo" = GREATEST(c."lastNo" + 1, 10001)
      RETURNING "lastNo" INTO v_no;

      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.products
        WHERE "fgCode" ~ '^FG-\d{4}-\d{2}-\d{3}-\d{5}$'
          AND split_part("fgCode", '-', 5) = lpad(v_no::text, p_width, '0')
      );
      -- เลขชนแล้วยังไม่จบช่วง = วนบวกต่อ · เกินความกว้างเมื่อไรจบด้วย exception ข้างล่าง
      EXIT WHEN v_no > power(10, p_width)::integer - 1;
    END LOOP;
  END IF;

  IF v_no > power(10, p_width)::integer - 1 THEN
    RAISE EXCEPTION 'master_code_sequence_exhausted';
  END IF;

  v_payload := p_row || jsonb_build_object('fgCode', p_prefix || lpad(v_no::text, p_width, '0'));
  v_cols := public.master_row_columns('products', v_payload);
  IF v_cols IS NULL THEN RAISE EXCEPTION 'master_row_empty'; END IF;

  EXECUTE format(
    'INSERT INTO public.products (%s) SELECT %s'
    || ' FROM jsonb_populate_record(NULL::public.products, $1) RETURNING to_jsonb(products)',
    v_cols, v_cols
  ) USING v_payload INTO v_result;

  RETURN v_result;
END;
$$;

-- CREATE OR REPLACE เก็บ grant เดิมไว้อยู่แล้ว — ใส่ซ้ำกันพลาดตามแพตเทิร์นของ 0241/0336
REVOKE ALL ON FUNCTION public.create_product_with_code(text, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_product_with_code(text, integer, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';

-- เช็กหลังรัน: ต้องเห็น end_loops = 2 และ anon_blocked = true
-- WITH f AS (SELECT pg_get_functiondef('public.create_product_with_code(text,integer,jsonb)'::regprocedure) AS def)
-- SELECT (length(def) - length(replace(def, 'END LOOP', ''))) / length('END LOOP') AS end_loops,
--        NOT has_function_privilege('anon', 'public.create_product_with_code(text,integer,jsonb)', 'EXECUTE') AS anon_blocked
-- FROM f;
