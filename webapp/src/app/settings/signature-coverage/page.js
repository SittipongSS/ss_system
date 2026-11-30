"use client";
import { TableScroll } from "@/components/ui/Table";
import { personTeamsLabel } from "@/lib/master/salesTeamRegistry";
// รายงานความพร้อมลายเซ็นอิเล็กทรอนิกส์ (Phase 5B go-live gate)
//
// mig 0125 บังคับว่าผู้อนุมัติต้องมีลายเซ็นในบัญชีก่อน ไม่งั้นอนุมัติใบเสนอราคา/SO ไม่ได้ (409)
// ลายเซ็นเป็นของส่วนตัว — admin อัปแทนไม่ได้ตาม ADR 0006 หน้านี้จึงอ่านอย่างเดียว
// มีไว้เพื่อ "รู้ว่าต้องตามใคร" ก่อนเปิดใช้จริง ไม่มีปุ่มแก้ให้โดยตั้งใจ
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import useStickyState from "@/lib/ui/useStickyState";
import { Signature, AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck } from "lucide-react";
import { useCan, useRole } from "@/lib/roleContext";
import { ROLE_LABELS } from "@/lib/permissions";
import { canViewSignatureCoverage } from "@/lib/admin/signatureCoverage";
import { accessState } from "@/lib/accessGate";
import { useSortableTable, SortTh } from "@/lib/useSortableTable";
import AccessDenied from "@/components/ui/AccessDenied";
import SkeletonRows from "@/components/ui/Skeleton";
import Workspace, { ListPanel, Metric, MetricStrip } from "@/components/ui/Workspace";
import StatusNotice from "@/components/ui/StatusNotice";
import EmptyState from "@/components/ui/EmptyState";
import { naText } from "@/lib/format";
import { apiFetch } from "@/lib/apiFetch";

const FILTERS = [
  { v: "all", label: "ทั้งหมด" },
  { v: "missing", label: "ยังไม่มีลายเซ็น" },
  { v: "blocking", label: "บล็อกงานอยู่" },
];

const SEVERITY_PILL = {
  blocking: { cls: "danger", label: "บล็อกงานอยู่" },
  at_risk: { cls: "warning", label: "ยังไม่มีลายเซ็น" },
  optional: { cls: "info", label: "ยังไม่จำเป็น" },
  ready: { cls: "success", label: "พร้อม" },
};

const EMPTY_SUMMARY = { cohort: 0, required: 0, requiredReady: 0, blocking: 0, blockedQuotations: 0, blockedSubmissions: 0 };

// ข้อความ error ดิบจาก API/ด่านสิทธิ์ที่ไม่ควรโผล่ให้ผู้ใช้เห็นเป็นภาษาอังกฤษ
const ERROR_TEXT = {
  forbidden: "ไม่มีสิทธิ์ดูรายงานนี้",
  unauthorized: "เซสชันหมดอายุ — กรุณาเข้าสู่ระบบใหม่",
};

export default function SignatureCoveragePage() {
  const role = useRole();
  const canUsersView = useCan("users:view");
  // ด่านเดียวกับฝั่ง API (canViewSignatureCoverage) — เดิมสองฝั่งเขียนกติกาแยกกันแล้วเพี้ยน
  const canView = canViewSignatureCoverage({ role, extraCaps: canUsersView ? ["users:view"] : [] });

  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useStickyState("filter", "all");

  const load = useCallback(async (signal) => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/admin/signature-coverage", { signal, cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(ERROR_TEXT[data.error] || data.error || "โหลดข้อมูลไม่สำเร็จ");
      setRows(data.rows || []);
      setSummary(data.summary || EMPTY_SUMMARY);
      setError("");
    } catch (e) {
      if (e.name !== "AbortError") {
        setError(e.message);
        setRows([]);
        setSummary(EMPTY_SUMMARY);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canView) return undefined;
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [canView, load]);

  const filtered = useMemo(() => {
    if (filter === "missing") return rows.filter((row) => !row.hasSignature);
    if (filter === "blocking") return rows.filter((row) => row.severity === "blocking");
    return rows;
  }, [rows, filter]);

  const sort = useSortableTable(filtered, {
    name: (r) => r.name || "",
    role: (r) => r.role || "",
    team: (r) => personTeamsLabel(r),
    openDeals: (r) => r.openDeals,
    pendingQuotations: (r) => r.pendingQuotations,
    submittableDocs: (r) => r.submittableDocs || 0,
    hasSignature: (r) => (r.hasSignature ? 1 : 0),
  }, null, { stickyKey: "table" });

  const gate = accessState(role, canView);
  if (gate === "loading") return <SkeletonRows rows={6} />;
  if (gate === "denied") {
    return (
      <AccessDenied
        icon={<Signature size={22} />}
        title="ความพร้อมลายเซ็น"
        message="รายงานนี้เปิดให้ผู้ดูแลระบบ และผู้ที่ได้รับสิทธิ์ดูรายชื่อผู้ใช้เท่านั้น"
      />
    );
  }

  return (
    /* หัวหน้ามาจาก Workspace ตัวเดียวทั้งเปลือกตั้งค่า (มติผู้ใช้ 2026-08-20) —
       เดิมทุกหน้าเขียน .premium-header เองพร้อม inline style คนละชุด ⇒ หัวเรื่อง
       เยื้องกันคนละระยะทุกหน้า · ปุ่ม/ป้ายของหน้าไปที่ headerRight ที่เดียว
       ⚠️ ไม่มี back อีกแล้ว — แถบรายการตั้งค่าค้างซ้ายมือทำหน้าที่นั้นแทน */
    <Workspace
      icon={<Signature size={22} />}
      title="ความพร้อมลายเซ็น"
      subtitle="ใครยังเซ็นอนุมัติใบเสนอราคา / ใบสั่งขาย หรือลงนามรายงานการประเมินพื้นที่ไม่ได้ เพราะยังไม่มีลายเซ็นอิเล็กทรอนิกส์ในบัญชี"
    >
      {/* ⚠️ ระยะห่างระหว่างก้อนมาจากตัวห่อ `flex flex-col gap-4` — `.ui-metric-strip`
          และกล่องอื่นไม่มี margin ของตัวเอง (กติกาเดียวกับหน้า RD / โครงการ) */}
      <div className="flex flex-col gap-4">
      {/* แถบตัวเลขกลาง (MetricStrip) — เดิมเป็น KpiCard 5 ใบใน .kpi-grid ที่ตัด 4+1
          ⇒ ใบที่ห้าห้อยอยู่แถวสองใบเดียว · MetricStrip นับช่องเองและรองรับ 1–6
          (กติกาของ ui/Workspace.js) และเป็นทรงเดียวกับแถบตัวเลขของหน้าตั้งค่าอื่น */}
      <MetricStrip>
        <Metric icon={<ShieldCheck size={16} />} label="ต้องมีลายเซ็น" value={summary.required} note="ผู้อนุมัติ · คนที่ถือดีลหรือมีเอกสารรอยื่น · ฝ่ายบริการ (ลงนามรายงานการประเมินพื้นที่)" />
        <Metric icon={<CheckCircle2 size={16} />} label="พร้อมแล้ว" value={summary.requiredReady} note={`จากทั้งหมด ${summary.required} คน`} tone="success" />
        <Metric icon={<AlertTriangle size={16} />} label="บล็อกงานอยู่ตอนนี้" value={summary.blocking} note="มีใบรออนุมัติแต่เซ็นไม่ได้" tone={summary.blocking ? "danger" : undefined} />
        <Metric icon={<AlertTriangle size={16} />} label="ใบเสนอราคาที่ค้าง" value={summary.blockedQuotations} note="รออนุมัติจากคนที่ยังไม่มีลายเซ็น" tone={summary.blockedQuotations ? "warning" : undefined} />
        <Metric icon={<AlertTriangle size={16} />} label="เอกสารรอยื่น" value={summary.blockedSubmissions} note="ผู้สร้างยังไม่มีลายเซ็น จะยื่นอนุมัติไม่ได้" tone={summary.blockedSubmissions ? "warning" : undefined} />
      </MetricStrip>

      {/* ทำไมไม่มีปุ่ม "เพิ่มลายเซ็นให้" — กันคนเข้าใจผิดว่าหน้านี้ยังทำไม่เสร็จ
          กล่องข้อความใช้ StatusNotice กลาง (เดิมเป็น .glass-panel + inline style 4 ชุด
          ที่มีระยะห่างเป็นของตัวเอง จึงชนกับแถบตัวเลขด้านบนพอดี) */}
      <StatusNotice tone="info" icon={ShieldCheck}>
        ลายเซ็นเป็นข้อมูลส่วนบุคคล — ผู้ดูแลระบบอัปโหลดแทนกันไม่ได้ และไม่ควรได้ ไม่งั้นหลักฐานการเซ็นบนเอกสารจะไม่มีความหมาย
        แต่ละคนต้องเพิ่มเองที่หน้า <Link href="/account" className="linklike"><strong>บัญชีของฉัน</strong></Link> หน้านี้ใช้ติดตามว่าเหลือใครบ้างเท่านั้น
      </StatusNotice>

      {/* ⭐ รายชื่อ = ListPanel ใบเดียว (มติผู้ใช้ 2026-09-15) — ตัวกรองกับปุ่มโหลดใหม่อยู่ในแถบเครื่องมือของแผง
          · ป้ายจำนวน = คนที่ผ่านตัวกรอง (เดิมเป็นข้อความท้ายแถบ + ป้ายสถานะบนหัวหน้า ซึ่งถอดแล้ว —
            ความพร้อมรวมอ่านจากแถบตัวเลขข้างบน "ต้องมีลายเซ็น" เทียบ "พร้อมแล้ว")
          · ยังโหลดไม่เสร็จ / โหลดพัง = ขีด ไม่ใช่ 0 · `loading` แทนที่เฉพาะเนื้อ แถบเครื่องมือยืนอยู่ */}
      <ListPanel
        icon={<Signature size={17} aria-hidden="true" />}
        title="รายชื่อผู้ใช้ที่ต้องมีลายเซ็น"
        subtitle="กรองตามสถานะลายเซ็น แล้วเรียงตามคอลัมน์"
        count={loading || error ? null : `${sort.sorted.length} คน`}
        loading={loading}
        toolbar={(
          <>
            <div className="segmented">
              {FILTERS.map((f) => (
                <button key={f.v} className={filter === f.v ? "active" : ""} onClick={() => setFilter(f.v)}>
                  {f.label}
                </button>
              ))}
            </div>
            <div className="spacer" />
            <button type="button" className="btn ghost sm" onClick={() => load()} disabled={loading}>
              <RefreshCw size={14} aria-hidden="true" /> โหลดใหม่
            </button>
          </>
        )}
      >
        {error ? (
          <StatusNotice
            tone="error"
            action={<button type="button" className="btn ghost sm" onClick={() => load()}>ลองอีกครั้ง</button>}
          >
            {error}
          </StatusNotice>
        ) : !sort.sorted.length ? (
          <EmptyState plain icon={CheckCircle2}>
            {filter === "all" ? "ไม่พบผู้ใช้ที่ต้องมีลายเซ็น" : "ไม่มีใครค้างในเงื่อนไขนี้ — เรียบร้อยทุกคน"}
          </EmptyState>
        ) : (
          <TableScroll>
            <table className="premium-table">
              <thead>
                <tr>
                  <SortTh sort={sort} sortKey="name">ชื่อ</SortTh>
                  <SortTh sort={sort} sortKey="role">บทบาท</SortTh>
                  <SortTh sort={sort} sortKey="team">ทีม</SortTh>
                  <SortTh sort={sort} sortKey="openDeals" style={{ textAlign: "right" }}>ดีลที่ถืออยู่</SortTh>
                  <SortTh sort={sort} sortKey="pendingQuotations" style={{ textAlign: "right" }}>ใบรออนุมัติ</SortTh>
                  {/* เส้นผู้ยื่น: เอกสารที่ตัวเองสร้างและยังค้างต้องยื่น — การกดยื่นบันทึกหลักฐาน
                      ลายเซ็นเช่นกัน คนไม่มีลายเซ็นจะยื่นไม่ได้ */}
                  <SortTh sort={sort} sortKey="submittableDocs" style={{ textAlign: "right" }}>เอกสารรอยื่น</SortTh>
                  <SortTh sort={sort} sortKey="hasSignature">สถานะ</SortTh>
                </tr>
              </thead>
              <tbody>
                {sort.sorted.map((row) => {
                  const pill = SEVERITY_PILL[row.severity] || SEVERITY_PILL.optional;
                  return (
                    <tr key={row.id}>
                      <td>
                        <div style={{ fontWeight: "var(--fw-semibold)" }}>{row.name}</div>
                        {row.email && <div style={{ color: "var(--text-3)", fontSize: "var(--fs-5)" }}>{row.email}</div>}
                      </td>
                      <td>{ROLE_LABELS[row.role] || row.role}</td>
                      {/* คนหลายทีม = ทุกทีม ทีมหลักขึ้นก่อน (มติเจ้าของ 30/11/2026) */}
                      <td>{naText(personTeamsLabel(row) || null)}</td>
                      <td style={{ textAlign: "right" }}>{naText(row.openDeals)}</td>
                      <td style={{ textAlign: "right", fontWeight: row.pendingQuotations && !row.hasSignature ? 700 : 400, color: row.pendingQuotations && !row.hasSignature ? "var(--red)" : undefined }}>
                        {naText(row.pendingQuotations)}
                      </td>
                      <td style={{ textAlign: "right", fontWeight: row.submittableDocs && !row.hasSignature ? 700 : 400, color: row.submittableDocs && !row.hasSignature ? "var(--red)" : undefined }}>
                        {naText(row.submittableDocs)}
                      </td>
                      <td><span className={`status-pill ${pill.cls}`}>{pill.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>
        )}
      </ListPanel>
      </div>
    </Workspace>
  );
}
