"use client";
// ── PDR แบบอ่านอย่างเดียว บนหน้ารายละเอียดคำร้อง ────────────────────────
//
// 🔴 **ช่องโหว่ที่ปิด:** ฝั่งกรอกครบแต่ไม่มีฝั่งอ่าน ⇒ RD เปิดคำร้องขึ้นมาไม่เห็นบรีฟ/ต้นทุน = ทำงานต่อไม่ได้
//
// ⭐ **ฟอร์มใหม่ (ฉบับเสนอ · มติเจ้าของ 17–18/12/2026)** — หมวดและช่องตามผัง `pdrLayout()` ของชนิด PDR
//    ชุดเดียวกับฟอร์มกรอกและราง (lib/requests/pdrFields.js) · ป้าย/ค่าอ่านจากทะเบียนเดียวกัน
// ⭐ **แสดงทุกช่อง ช่องที่ไม่ได้กรอกขึ้นว่า N/A** (มติผู้ใช้ 2026-08-07) — RD ต้องแยก "ไม่ได้ถาม" กับ
//    "ถามแล้วไม่มีคำตอบ" ออก
// ⭐ ช่องที่ฟอร์มใหม่ไม่ใช้แล้วแต่ใบมีค่า (ใบเก่า) → หมวด "บันทึกไว้แบบฟอร์มเดิม" (`pdrLegacyRows`) ไม่หายเงียบ
// ⚠️ กระดาษ FM-RD-01 (งวด 2) ยังพิมพ์แบบเดิม — จอนี้ไม่มีเลขข้อ 1.x/2.x ของกระดาษแล้ว
import { scentPerformanceLabel } from "@/lib/requests/kinds/rd/scentBriefTypes";
import {
  PDR_BRIEF_ITEMS, PDR_DOCS_AUTO, PDR_FIELDS, PDR_RESEARCH_MODES, pdrFieldFrom, pdrFieldText,
  pdrGroupTitle, pdrItemLabel, pdrJobTypeLabel, pdrLayout, pdrLegacyRows, pdrNumbering,
} from "@/lib/requests/pdrFields";
import { pdrTargetScreenFacts, pdrTargetSizeText } from "@/lib/requests/pdrTargets";
import { requestPdrScentSource } from "@/lib/master/requestTypes";
import { categoryLabel, fdaNoticeState } from "@/lib/master/categoryOf";
import ReadableText from "@/components/ui/ReadableText";
import styles from "./requestForm.module.css";

const FIELD = Object.fromEntries(PDR_FIELDS.map((f) => [f.key, f]));
const researchLabel = (v) => PDR_RESEARCH_MODES.find((o) => o.value === v)?.label || (v ? String(v) : "");

function Facts({ rows }) {
  if (!rows.length) return <small className={styles.hint}>ยังไม่ได้กรอกส่วนนี้</small>;
  return (
    <dl className={styles.pdrFacts}>
      {rows.map(([label, value, source, opts]) => {
        const text = value == null ? "" : String(value).trim();
        return (
          <div key={label} className={styles.pdrFact}>
            <dt>{label}</dt>
            <dd>
              {text
                ? <ReadableText text={text} lines={opts?.lines ?? 4} />
                : <span className={styles.naValue}>N/A</span>}
              {/* ⭐ ที่มาของค่าที่ระบบเติมให้ — แยก "ระบบเติมแล้ว" ออกจาก "คนกรอกลืม" */}
              {source ? <small className={styles.pdrSource}>{source}</small> : null}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function Chips({ label, values, textOf }) {
  if (!values?.length) return null;
  return (
    <div className={styles.pdrFact}>
      <dt>{label}</dt>
      <dd className={styles.mentionPicker}>
        {values.map((v) => <span key={v} className={`chip ${styles.tierChip}`}>{textOf(v)}</span>)}
      </dd>
    </div>
  );
}

export default function PdrSummary({ request, briefs = [], section = null }) {
  const rail = section != null;
  if (!request) return null;
  const scentSource = requestPdrScentSource(request) || "briefs";
  const formula = scentSource === "registry";
  const context = { ...(request.pdrContext || {}), briefs };
  const categories = context.categories || [];
  const legacy = pdrLegacyRows(request, scentSource, context);
  const groups = [
    ...pdrLayout(scentSource),
    ...(legacy.length ? [{ key: "legacy", title: "บันทึกไว้แบบฟอร์มเดิม" }] : []),
  ];
  const list = rail ? groups.filter((g) => g.key === section) : groups;
  // ⭐ เลขข้อ + ป้ายจากผัง (งวด 2) — ชุดเดียวกับฟอร์มกรอกและกระดาษ FM-RD-01
  const num = pdrNumbering(scentSource);
  const L = (key) => [num.item[key], pdrItemLabel(key, scentSource)].filter(Boolean).join(" ");
  const B = (key) => [num.brief[key], PDR_BRIEF_ITEMS.find((b) => b.key === key)?.label].filter(Boolean).join(" ");

  // แถว [ป้าย, ค่า, ที่มา] ของช่องหนึ่ง — ป้ายของฟอร์มใหม่ส่งทับได้ · ค่าแปลงด้วยตัวกลางของทะเบียน
  const row = (key, label = null, value = undefined) => {
    const f = FIELD[key];
    const text = value === undefined ? pdrFieldText(f, request, context) : value;
    const from = f?.type === "derived" ? pdrFieldFrom(f, request) : null;
    return [label || f?.label || key, text, from && String(from).trim() !== String(text ?? "").trim() ? from : null];
  };
  const tick = (key) => {
    const v = String(request[FIELD[key].column] ?? "").trim();
    return v || null;
  };
  const targetsRows = () => {
    const targets = Array.isArray(request.targets) ? request.targets : [];
    if (!targets.length) return [["รายการสินค้า", ""]];
    return targets.map((t, i) => {
      const facts = pdrTargetScreenFacts(t, { scentSource });
      return [
        [`${num.item.targets} สินค้าที่ ${i + 1}`, categoryLabel(t.categoryCode, categories) || t.categoryCode, pdrTargetSizeText(t)].filter(Boolean).join(" · "),
        facts.map((f) => `${[num.target[f.key], f.label].filter(Boolean).join(" ")}: ${f.value || "N/A"}`).join("\n"),
        null,
        { lines: facts.length + 4 },
      ];
    });
  };
  const fdaText = () => {
    const codes = [...new Set((request.targets || []).map((t) => t.categoryCode).filter(Boolean))];
    if (!codes.length) return "";
    return codes.map((code) => {
      const st = fdaNoticeState(code, categories);
      return `${st?.categoryLabel || code}: ${st ? st.label : "ยังไม่รู้"}`;
    }).join(" · ");
  };

  const contentOf = (key) => {
    switch (key) {
      case "ref": return (
        <Facts rows={[
          row("requestedAt"), row("requester"), row("coordinator"), row("department"),
          row("deal"), row("customer", "ลูกค้า / บริษัท"),
          // ⭐ ผู้ติดต่อ = 1.1 + 1.2 ของฟอร์มเดิมรวมเป็นช่องเดียว (ชีตเสนอ #17)
          ["ผู้ติดต่อ", [context.contactName, context.contactPhone].filter(Boolean).join(" · "), FIELD.contactName.from],
          row("customerAddress"), row("scentCount"),
        ]} />
      );
      case "job": return (
        <Facts rows={[
          [L("requestType"), pdrJobTypeLabel(request.pdrRequestType, scentSource)],
          ...(formula ? [row("prevProductCode", L("prevProductCode"))] : []),
          row("sampleDue", L("sampleDue")),
          [L("urgent"), request.urgent ? `ด่วน${request.urgentReason ? ` — ${request.urgentReason}` : ""}` : "ไม่ด่วน"],
          row("wantedAt", L("wantedAt")),
          row("sellFrom", L("sellFrom")),
        ]} />
      );
      case "customer": return (
        <Facts rows={[
          row("customerBrand", L("customerBrand")),
          row("shipTo", L("shipTo")),
          row("customerKind", L("customerKind")),
          ...(formula ? [] : [row("projectValue", L("projectValue"))]),
          row("moodTone", L("moodTone")),
          row("brandDirection", L("brandDirection")),
          [`${L("target")} — DemoGraphic`, tick("targetDemographic")],
          [`${L("target")} — PsychoGraphic`, tick("targetPsychographic")],
          [`${L("target")} — Painpoint`, tick("targetPainpoint")],
          row("archetypes", L("archetypes")),
        ]} />
      );
      case "brief": return formula ? (
        <>
          <Facts rows={[
            row("formulaBrief", L("formulaBrief")),
            [L("research"), researchLabel(request.pdrResearchMode)],
            ...(request.pdrResearchMode === "internal" || request.pdrResearchMode === "external"
              ? [row("researchTopic", `${L("research")} — ${FIELD.researchTopic.label}`)] : []),
          ]} />
          <dl className={styles.pdrFacts}>
            <Chips label={L("performance")} values={request.pdrPerformance} textOf={scentPerformanceLabel} />
          </dl>
          <small className={styles.hint}>กลิ่นของสูตร = กลิ่นจากทะเบียนในแต่ละรายการสินค้า (หมวดข้อกำหนดผลิตภัณฑ์)</small>
        </>
      ) : (
        <>
          <Facts rows={[
            row("productKinds", L("productKinds")),
            row("fragranceUse", L("fragranceUse")),
          ]} />
          <small className={styles.hint}>{L("briefs")}</small>
          {!briefs.length ? (
            <small className={styles.hint}>ใบนี้ยังไม่มีบรีฟรายกลิ่น</small>
          ) : briefs.map((b, i) => (
            <div key={b.id || i} className={styles.briefCard}>
              <div className={styles.briefHead}>
                <span className={styles.briefNo}>{i + 1}</span>
                <span className={styles.briefTitle}>{b.label || `กลิ่นที่ ${i + 1}`}</span>
              </div>
              <Facts rows={[
                [B("brief"), b.brief],
                [B("likedNotes"), b.likedNotes],
                [B("dislikedNotes"), b.dislikedNotes],
                [B("inspiration"), b.inspiration],
                [B("research"), researchLabel(b.researchMode)],
                ...(b.researchMode === "none" ? [] : [[`${B("research")} — อยากให้ทดสอบอะไร`, b.researchTopic]]),
              ]} />
              <dl className={styles.pdrFacts}>
                <Chips label={B("performance")} values={b.performance} textOf={scentPerformanceLabel} />
              </dl>
            </div>
          ))}
          <Facts rows={[
            row("brandSample", L("brandSample")),
            [`${L("vp")} — Attribute`, tick("vpAttribute")],
            [`${L("vp")} — Benefit`, tick("vpBenefit")],
            [`${L("vp")} — Value`, tick("vpValue")],
          ]} />
        </>
      );
      case "spec": return (
        <Facts rows={[
          ...(formula ? [row("productKinds", L("productKinds"))] : []),
          ...targetsRows(),
        ]} />
      );
      case "pack": return (
        <Facts rows={[
          row("packagingForms", L("packagingForms")),
          row("packagingFormsOther", L("packagingFormsOther")),
          row("packagingArtwork", L("packagingArtwork")),
        ]} />
      );
      case "doc": return (
        <Facts rows={[
          [L("docsAuto"), PDR_DOCS_AUTO[scentSource].join(" · ")],
          formula
            ? [L("allergen"), "ขอในใบพัฒนากลิ่น (PDR กลิ่น)"]
            : [L("allergen"), request.pdrAllergen === true ? "ขอ" : request.pdrAllergen === false ? "ไม่ขอ" : null],
          ...(formula ? [[L("fda"), fdaText()]] : []),
          row("docTags", L("docTags")),
          row("specialRequirements", L("specialRequirements")),
        ]} />
      );
      case "signers": return (
        <Facts rows={pdrLayout(scentSource).find((g) => g.key === "signers").fields.map((k) => row(k))} />
      );
      case "legacy": return (
        <>
          <small className={styles.hint}>ช่องที่ใบนี้กรอกไว้ตอนใช้ฟอร์มเดิม — ฟอร์มใหม่ไม่ถามแล้ว แต่ค่ายังอยู่ครบ</small>
          <Facts rows={legacy} />
        </>
      );
      default: return null;
    }
  };

  return (
    <div className={rail ? styles.pdrPlain : styles.pdr}>
      {!rail && (
        <div className={styles.pdrHead}>
          <strong>แบบฟอร์มคำขอพัฒนาผลิตภัณฑ์ (PDR {formula ? "สูตร" : "กลิ่น"})</strong>
          <span className={styles.pdrCode}>FM-RD-01</span>
        </div>
      )}
      {list.map((g) => (rail ? (
        <div key={g.key} className={styles.pdrFlat}>
          <h5 className={styles.pdrFlatTitle}>{pdrGroupTitle(g, scentSource)}</h5>
          {contentOf(g.key)}
        </div>
      ) : (
        <details key={g.key} className={styles.pdrSection} open={g.key === "brief"}>
          <summary className={styles.pdrSummary}>{pdrGroupTitle(g, scentSource)}</summary>
          <div className={styles.pdrBody}>{contentOf(g.key)}</div>
        </details>
      )))}
    </div>
  );
}

