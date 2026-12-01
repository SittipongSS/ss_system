"use client";
import { notifyToast } from "@/components/ui/Toast";
import { useEffect, useMemo, useState } from "react";
import useStickyState from "@/lib/ui/useStickyState";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Building2, Plus, Search, LayoutGrid, Table2, ChevronRight, ClipboardCheck, Users, Archive } from "lucide-react";
import { apiCache } from "@/lib/apiCache";
import { useCan, useRole, useTeam, useTeams } from "@/lib/roleContext";
import { isSuperuser, masterCreateBlocker } from "@/lib/permissions";
import GatedAction from "@/components/ui/GatedAction";
/* ⚠️ รายชื่อทีมมาจากทะเบียนจริง (มติ 2026-09-07) — ของเดิมใช้ค่าคงที่ ⇒ ยกลูกค้าให้ทีมขาย
   ที่เพิ่งสร้างไม่ได้จากจอ ทั้งที่ API รับแล้ว */
import { activeSalesTeams, useSalesTeams } from "@/lib/master/salesTeamRegistry";
import { canApproveMasterRecord } from "@/lib/master/approvalControl";
import { approvalStatCounts, isPendingApproval } from "@/lib/master/pendingApprovalLinks";
import { customerFilterFacets, filterCustomers } from "@/lib/master/customerFilter";
import Modal from "@/components/Modal";
import FilterPopover from "@/components/ui/FilterPopover";
import CustomerForm, { EMPTY_CUSTOMER } from "@/components/database/CustomerForm";
import { CODE_MODE_AUTO, DEFAULT_CODE_MODE } from "@/lib/master/masterCodes";
import Workspace, { ListPanel } from "@/components/ui/Workspace";
import EmptyState from "@/components/ui/EmptyState";
import StatCards from "@/components/database/StatCards";
import ApprovalQueue from "@/components/ui/ApprovalQueue";
import { brandBothOf } from "@/lib/master/brands";
import { fmtPhone, fmtTaxId, naText, NA } from "@/lib/format";
import { useSortableTable, SortTh } from "@/lib/useSortableTable";
import { useResponsiveView } from "@/lib/useResponsiveView";
import { usePagination } from "@/lib/usePagination";
import Pager from "@/components/ui/Pager";
import ExcelDownloadButton from "@/components/ui/ExcelDownloadButton";
import { TableScroll } from "@/components/ui/Table";
import DetailRow from "@/components/ui/DetailRow";
import ClickableCard from "@/components/ui/ClickableCard";
import { ApprovalBadge, ApprovalActions, approvalStatusOf } from "@/components/ApprovalStatus";
import useApprovalDecision from "@/components/database/useApprovalDecision";
import { CUSTOMER_NAME_LABEL } from "@/lib/uiLabels";
import { customerNameIn } from "@/lib/master/customerName";
import { branchValue } from "@/lib/master/thaiAddress";
import { apiFetch } from "@/lib/apiFetch";

// Management view sees every status (pending/approved/rejected); the default
// GET (used everywhere else) returns only approved rows.
const MANAGE_KEY = "/api/master/customers?manage=1";

// Caretaker teams of a customer (migration 0037). Falls back to the single
// `team` for rows not yet migrated.
// ทีมของระเบียน — นิยามเดียวกับ masterRecordTeams (ใช้ที่นี่เพื่อกรอง/แสดงผล)
const teamsOf = (c) => (c?.teams?.length ? c.teams : c?.team ? [c.team] : []);

/* 🪤 ค่าตั้งต้นที่เป็น array ต้องเป็น **ตัวเดียวกันทุกเรนเดอร์** — `[]` เขียนสด
   ในวงเล็บจะเป็น array ใหม่ทุกครั้ง ซึ่งทำให้ตัวเทียบค่าคิดว่า "เปลี่ยนแล้ว" ตลอด */
const EMPTY = [];
const PENDING_ONLY = ["pending"];

export default function CustomerDirectory() {
  const canEdit = useCan("customers:edit");
  const role = useRole();
  const superuser = isSuperuser(role);
  const teamRegistry = useSalesTeams();
  const allSalesTeamCodes = useMemo(
    () => activeSalesTeams(teamRegistry).map((t) => t.code),
    [teamRegistry],
  );
  const myTeam = useTeam();
  const myTeams = useTeams();
  // May this user approve THIS record? Senior AE only own team; supervisor/admin
  // any team. Customers are a central registry (all teams shown in manage view),
  // so the team check matters here — hide the buttons for other teams' records.
  // กฎเดียวกับหน้าสินค้าและหน้ารายละเอียด — อยู่ที่ lib/master/approvalControl ที่เดียว
  const canApproveRow = (rec) => canApproveMasterRecord(role, myTeams, rec);
  /* ใบที่บัญชีนี้กดอนุมัติ/ตีกลับได้ตรงนี้ — คิวข้างทะเบียน · ปุ่มบนการ์ด · ปุ่มในตาราง ถามตัวเดียวกัน
     ⚠️ "รออนุมัติ" มาจาก `isPendingApproval` ตัวเดียวกับเลขบนการ์ด/ป้ายเมนู ไม่เขียนเงื่อนไขสด (H3) */
  const canDecideRow = (rec) => isPendingApproval(rec) && canApproveRow(rec);
  const [customers, setCustomers] = useState(() => apiCache.get(MANAGE_KEY) ?? []);
  const [loading, setLoading] = useState(() => !apiCache.has(MANAGE_KEY));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useStickyState("search", "");
  // ตัวกรองรวมใน FilterPopover เดียว (มาตรฐานทั้งระบบ มติ 2026-07-18) —
  // ทุกหมวด multi-select, ว่าง = ทั้งหมด
  /* ⭐ `?count=customers` — ลิงก์จากป้ายตัวเลขบนเมนู (ม-114) · ป้ายนับใบที่รออนุมัติ
     ⇒ กดแล้วต้องเจอเท่านั้น ไม่ใช่ทะเบียน 121 รายให้ไล่หาเอง
     ⚠️ ตั้งเป็นค่าตั้งต้นของตัวกรองจริง (ไม่ใช่ตัวกรองซ่อน) — FilterPopover ขึ้นเลข 1
     และล้างได้จากที่เดิม ⇒ ไม่ต้องมีปุ่มล้างซ้ำอีกตัว
     ⚠️ ตอนนี้ยังอ่านครั้งเดียวตอนเปิดหน้า ไม่เฝ้าค่า — **เป็นงานค้างที่รู้อยู่** (H3 · ภาคผนวก ม-115 ใน
        docs/requests-rd-decision-log.md): กติกา "อ่านครั้งเดียว" ของ ม-115 ถูกแทนแล้วด้วย "URL เป็นแหล่งเดียว ·
        × เขียน URL ใหม่" (`productionJobsLink` #1915 · `projectListFilter` M17a) ⇒ ย้ายหน้านี้ตามแพตเทิร์นนั้น
        อย่าก๊อปการอ่านครั้งเดียวไปหน้าอื่น
     ⭐ จำค่า (useStickyState) แบบหน้าสินค้า — ลิงก์ป้ายเมนูเป็นค่าตั้งต้น ⇒ เข้าจากป้ายได้ "รออนุมัติ" เสมอ
        ส่วนกดกลับจากหน้าลูกค้าได้ค่าที่ตั้งไว้ก่อนเข้าใบ */
  const fromNavCount = useSearchParams().get("count") === "customers";
  const [statusFilter, setStatusFilter] = useStickyState("statusFilter", fromNavCount ? PENDING_ONLY : EMPTY);
  const [teamFilter, setTeamFilter] = useStickyState("teamFilter", EMPTY);
  const [showInactive, setShowInactive] = useStickyState("showInactive", false);
  const [view, setView] = useResponsiveView({ portrait: "cards", landscape: "table" });

  const [formData, setFormData] = useState(EMPTY_CUSTOMER);
  // โหมดรหัสลูกค้า (มติผู้ใช้ 2026-08-12) — ตั้งต้น "ระบบใหม่" ทุกครั้งที่เปิดฟอร์ม
  // เพราะการเพิ่มลูกค้ารายใหม่คือกรณีปกติ · ปิดสวิตช์ = กรอกรหัสเดิมเอง (ข้อมูลย้อนหลัง)
  const [codeMode, setCodeMode] = useState(DEFAULT_CODE_MODE);
  const [nextArNumber, setNextArNumber] = useState(null);

  const fetchCustomers = async () => {
    try {
      const res = await apiFetch(MANAGE_KEY);
      if (res.ok) {
        const data = await res.json();
        apiCache.set(MANAGE_KEY, data);
        setCustomers(data);
      }
    } catch (err) {
      console.error(err);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  // Approve / reject a pending customer (AE Supervisor only — enforced server-side too).
  // ด่านเอกสารบังคับ + ทางยกเว้น อยู่ในฮุคชุดเดียวกับหน้าสินค้า (กฎของโปรเจกต์:
  // ตรรกะเดียวกันห้ามเขียนสองชุด — เดี๋ยวเพี้ยนหากันโดยไม่มีใครรู้)
  const { decide: sendDecision, overrideDialog } = useApprovalDecision({
    endpoint: "/api/master/customers",
    onDone: fetchCustomers,
  });

  // รับ "ทั้งระเบียน" ไม่ใช่แค่ id — โมดัลยืนยันต้องเอ่ยชื่อลูกค้าที่กำลังอนุมัติ
  const decide = async (customer, status) => {
    // เหตุผลที่ไม่อนุมัติถามในโมดัลของฮุค (2026-08-30) — เดิมเป็น window.prompt ที่นี่
    await sendDecision(customer.id, status, {
      // ผ่าน customerNameIn เหมือนทุกจุดที่วาดชื่อในหน้านี้ — อ่าน `.name` ดิบแล้วลูกค้า
      // ที่มีแต่ชื่ออังกฤษจะเหลือแต่รหัสเปล่าในโมดัล (คนกดอนุมัติไม่รู้ว่ากำลังอนุมัติใบไหน)
      subject: [customer.arCode, customerNameIn(customer)].filter(Boolean).join(" · "),
    });
  };

  // เปิดฟอร์ม = เริ่มใหม่ทุกครั้ง (ฟอร์มเปล่า + สวิตช์กลับไปที่ "ระบบใหม่") แล้วถาม
  // เลขถัดไปมาโชว์บนแถบรหัส
  // ⚠️ เป็นแค่ **พรีวิว** — เลขจริงจองตอน POST ถ้ามีคนบันทึกก่อน เลขที่ได้จะขยับ
  // (ฟอร์มเขียนกำกับไว้แล้ว) · ยิงทุกครั้งที่เปิด ไม่ cache เพราะเลขขยับได้ตลอด
  const openForm = async () => {
    setFormData(EMPTY_CUSTOMER);
    setCodeMode(DEFAULT_CODE_MODE);
    setNextArNumber(null);
    setShowForm(true);
    try {
      const res = await apiFetch("/api/master/customers/next-code");
      if (res.ok) setNextArNumber((await res.json()).number ?? null);
    } catch {
      // อ่านเลขถัดไปไม่ได้ = แถบรหัสโชว์ช่องว่าง ไม่ใช่ตัวเลขมั่ว — บันทึกได้ตามปกติ
      // เพราะเลขจริงมาจาก server ตอน POST อยู่แล้ว
    }
  };

  const handleChange = (e) =>
    setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    // แผนที่/เอกสารแนบเพิ่มทีหลังที่หน้าลูกค้า (ส่วน "เอกสารของลูกค้า").
    const payload = {
      // โหมดรหัส: auto = server ออกเลขให้ (ค่า arCode ที่ส่งไปไม่ถูกใช้ ส่งไปเพื่อ
      // ให้ payload หน้าตาเดียวกันทั้งสองโหมด) · manual = ใช้รหัสที่กรอก
      codeMode,
      arCode: formData.arCode,
      name: formData.name,
      nameEn: formData.nameEn,               // ชื่ออังกฤษ (mig 0283) — อย่างน้อยหนึ่งภาษา
      /* คำนำหน้า + ชื่อเปล่าของลูกค้าบุคคล (mig 0296) — `name` ข้างบนเป็นกระจกที่ฟอร์ม
         ประกอบไว้แล้ว แต่ **สองช่องนี้ต้องส่งไปด้วย** ไม่งั้นเซิร์ฟเวอร์เขียน null ลงฐาน
         แล้วเปิดฟอร์มรอบหน้าจะไปแยกจากชื่อเต็มใหม่ทุกครั้ง (ผลลัพธ์เหมือนกันจนกว่า
         จะเจอชื่อที่แยกไม่เข้ารูปเดิม แล้วค่าจะเพี้ยนเงียบ ๆ)
         🪤 payload ตัวนี้เป็น whitelist — เพิ่มคอลัมน์ใหม่ให้ลูกค้าต้องเติมชื่อที่นี่ด้วย
            ทั้งหน้าสร้างและหน้าแก้ ไม่งั้นค่าหายเงียบไม่มี error */
      nameTitle: formData.nameTitle,
      namePerson: formData.namePerson,

      customerType: formData.customerType || "company",
      taxId: formData.taxId,
      isForeign: formData.isForeign === true,   // ต่างประเทศ (mig 0319) — ตัวตัดสินด่าน 13 หลัก
      phone: formData.phone,
      // ที่อยู่ส่งเป็นลิสต์ก้อนเดียว (0202) — address/shippingAddress/branchCode
      // เป็นกระจกที่ server เขียนเองจากที่อยู่หลัก ไม่ให้ client ส่งสองทาง
      addresses: formData.addresses || [],
      brands: formData.brands || [], // [{th,en}] — API normalize อีกชั้น (0059)
      contacts: formData.contacts || [],
      /* ⚠️ ไม่มี `creditTerms` แล้ว (มติเจ้าของ 26/09 · mig 0390) — ลูกค้าใหม่เริ่มที่ "ยังไม่ระบุเครดิต"
         แล้วตั้งที่การ์ด "เครดิตและรอบวางบิล" บนหน้าลูกค้า (ทางเดียว · ไม่ต้องอนุมัติใหม่) */
      // ทีมดูแล: server รับเฉพาะเมื่อคนสร้างเป็น superuser (team-role ตั้งจากทีมตัวเอง)
      teams: formData.teams || [],
    };

    try {
      const res = await apiFetch("/api/master/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const created = await res.json();
        setFormData(EMPTY_CUSTOMER);
        setShowForm(false);
        fetchCustomers();
        // เลขที่ระบบเพิ่งจองไป = เลขถัดไปของใบหน้าเปลี่ยนแล้ว ต้องบอกให้รู้ว่าได้เลขอะไร
        // (โหมด auto ผู้ใช้ไม่ได้พิมพ์รหัสเอง จึงไม่มีทางรู้ถ้าไม่บอก)
        if (codeMode === CODE_MODE_AUTO && created?.arCode) {
          notifyToast.success(`บันทึกแล้ว — รหัสลูกค้าที่ได้คือ ${created.arCode}`);
        }
        if (created?.approvalStatus === "pending") {
          notifyToast.info("บันทึกแล้ว — รอ Senior AE ขึ้นไปอนุมัติก่อนจึงจะนำลูกค้ารายนี้ไปใช้งานได้");
        }
      } else {
        const errorData = await res.json();
        notifyToast.error(errorData.error || "เกิดข้อผิดพลาด");
      }
    } catch (err) {
      notifyToast.error("Error adding customer");
    }
    setIsSubmitting(false);
  };

  const q = search.trim().toLowerCase();
  /* แถบตัวเลขข้างทะเบียน — แต่ละเลข = แถวหลังตั้งตัวกรองที่ตรงกัน (ตรวจตัวเลข M20b · `approvalStatCounts`)
     ⚠️ "รออนุมัติ" ตัวนับเดียวกับป้ายเมนู/การ์ดภาพรวม และเท่าแถวของตัวกรอง "รออนุมัติ" (รวมใบเลิกใช้ · H3)
     🐞 เดิม "ทั้งหมด" = customers.length และ "อนุมัติแล้ว/ไม่อนุมัติ" รวมใบเลิกใช้ที่ทะเบียนซ่อน */
  const counts = useMemo(() => approvalStatCounts(customers), [customers]);
  // มีใบเลิกใช้ในทะเบียนไหม — ตัดสินว่าตัวเลือก "รวมลูกค้าที่เลิกใช้" ขึ้นหรือไม่ (เลขบนตัวเลือกมาจาก facets)
  const inactiveInRegistry = customers.some((c) => c.isActive === false);

  // Distinct teams present — the team filter only appears when this user can see
  // more than one (supervisor/admin); team-scoped roles see a single team.
  const teams = useMemo(
    () => [...new Set(customers.flatMap((c) => teamsOf(c)).filter(Boolean))].sort(),
    [customers],
  );
  /* ⭐ ตัวกรองอยู่ที่ `lib/master/customerFilter` ตัวเดียว (ตรวจตัวเลข M21b) — คู่แฝดของ productFilter
     ใบเลิกใช้ซ่อนเป็นค่าตั้งต้น แต่ใบที่รออนุมัติยังขึ้นในตัวกรอง "รออนุมัติ" (มติเจ้าของ 19/10 · H3)
     ⇒ `?count=customers` เปิดเจอครบทุกใบที่ป้ายเมนู/การ์ดภาพรวมนับ · ค้นได้ทุกช่องที่ตาเห็น (AR · ชื่อสองภาษา ·
     เลขผู้เสียภาษี · สาขา · โทร · แบรนด์สองภาษา) */
  const filterState = { search: q, statuses: statusFilter, teams: teamFilter, showInactive };
  const filteredCustomers = filterCustomers(customers, filterState);
  // "รวมลูกค้าที่เลิกใช้ (n)" = แถวที่เพิ่มขึ้นเมื่อติ๊ก ภายใต้คำค้น/ทีม/สถานะที่ติดอยู่
  const facets = customerFilterFacets(customers, filterState);

  // Pending records this user may approve — surfaced at the top as a queue.
  const approvalQueue = customers.filter(canDecideRow);

  const sort = useSortableTable(filteredCustomers, {
    arCode: (c) => c.arCode || "",
    name: (c) => customerNameIn(c),
    // เรียงด้วยค่าที่ normalize แล้ว — ในฐานมีทั้ง '00000', ค่าว่าง และ 'สำนักงานใหญ่'
    // ซึ่งเป็นสาขาเดียวกัน ถ้าเรียงด้วยค่าดิบจะกระจายอยู่คนละที่ในลิสต์
    branchCode: (c) => branchValue(c.branchCode),
    brands: (c) => c.brands?.length || 0,
    address: (c) => c.address || "",
  }, null, { stickyKey: "table" });

  const { page, setPage, pageSize, setPageSize, pageCount, total, pageRows } =
    usePagination(sort.sorted, {
      resetKey: `${q}|${statusFilter.join(",")}|${teamFilter.join(",")}|${showInactive}|${sort.sortKey}|${sort.sortDir}`,
      stickyKey: "list",
    });

  /* ── ปลายทางของระเบียนนี้ยกเป็นตัวเดียว (2026-09-02) ────────────────────────
     ใช้ครบทั้งสามที่ที่พาไปหน้าลูกค้า: คิว "ต้องทำตอนนี้" (`rowHref`) · การ์ดจอแนวตั้ง
     (`<ClickableCard href>` + `<Link href>` ที่หัวการ์ด) · ทางลัดของเมาส์บนการ์ด
     ⇒ ด่าน CARD_MIRROR เทียบ *ข้อความนิพจน์ตรงตัว* จึงต้องเป็นตัวนี้ทั้งคู่ ห้ามเขียน
     `/database/customers/${c.id}` ซ้ำในที่ใดที่หนึ่ง
     🗑️ `open()` (`window.location.href = …`) ถูกลบทิ้งในรอบการ์ด 2026-09-02 — มันโหลด
     หน้าใหม่ทั้งใบ ช้ากว่าการเดินด้วยลิงก์ และเป็นทางเข้าที่คีย์บอร์ดไปไม่ถึง */
  const detailHref = (c) => `/database/customers/${c.id}`;

  /* ป้ายจำนวนย้ายไปอยู่หัวแผงรายการ (มติผู้ใช้ 2026-09-15 · ด่าน LP9) — เลขรวมทั้งทะเบียน
     ยังอยู่ที่ StatCards "ทั้งหมด" ใน rail */
  /* ⭐ Excel ทะเบียนลูกค้า (04/11) — แถวเท่าที่ตาเห็น: ส่งตัวกรองชุดเดียวกับจอทาง query แล้ว server กรองซ้ำด้วย
     `filterCustomers` ตัวเดียวกัน · ปุ่มกลางตัวเดียวกับรายงานอื่น (โหลดผ่าน apiFetch · พลาดแล้วบอกเป็นภาษาไทย)
     ⚠️ ทุกคนที่เข้าหน้านี้ได้ (`customers:view`) โหลดได้ — ไม่ผูกกับ `canEdit` */
  const exportHref = useMemo(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (statusFilter.length) params.set("status", statusFilter.join(","));
    if (teamFilter.length) params.set("team", teamFilter.join(","));
    if (showInactive) params.set("inactive", "1");
    const qs = params.toString();
    return `/api/customers/export${qs ? `?${qs}` : ""}`;
  }, [q, statusFilter, teamFilter, showInactive]);

  const headerRight = (
    <>
      <ExcelDownloadButton
        href={exportHref}
        fallbackName="customers.xlsx"
        title={`ดาวน์โหลดลูกค้า ${filteredCustomers.length} รายการที่กรองอยู่เป็นไฟล์ Excel`}
        onError={(msg) => { if (msg) notifyToast.error(msg); }}
      />
      {/* ⛔ มติเจ้าของ 01/12/2026 ปิดเพิ่มลูกค้าใหม่ทุกคน — ปุ่มยังอยู่ กดแล้วบอกเหตุ (ซ่อนเงียบ ๆ = คนถามว่าปุ่มอยู่ไหน)
          เหตุมาจาก `masterCreateBlocker` ตัวเดียวกับที่ handler/proxy ใช้ปฏิเสธ */}
      {canEdit && (
        <GatedAction blocker={masterCreateBlocker("customers")} blockerKind="info" onClick={openForm} tone="accent" className="flex items-center gap-1.5">
          <Plus size={16} /> เพิ่มลูกค้า
        </GatedAction>
      )}
    </>
  );

  /* เครื่องมือของรายการส่งเป็น fragment เข้า `ListPanel toolbar` — แผงห่อ `.toolbar` ให้เอง */
  const toolbar = (
    <>
      <div className="search-glass">
        <Search size={18} color="var(--text-3)" aria-hidden="true" />
        <input autoComplete="off" type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาลูกค้า / AR / เลขผู้เสียภาษี / สาขา / แบรนด์..." aria-label="ค้นหาลูกค้า" />
      </div>
      {/* ปุ่มกรองอยู่ติดช่องค้นหา (ซ้าย) แบบเดียวกับหน้า list ฝั่งขาย — popover เปิด
          ชิดซ้ายของปุ่ม (left:0 กว้าง 420px) ถ้าวางชิดขวาแผงจะล้นขอบจอ */}
      <FilterPopover
        count={statusFilter.length + teamFilter.length + (showInactive ? 1 : 0)}
        onClear={() => { setStatusFilter([]); setTeamFilter([]); setShowInactive(false); }}
        groups={[
          {
            key: "status", label: "สถานะอนุมัติ", icon: ClipboardCheck,
            options: [
              { value: "pending", label: "รออนุมัติ" },
              { value: "approved", label: "อนุมัติแล้ว" },
              { value: "rejected", label: "ไม่อนุมัติ" },
            ],
            selected: statusFilter, onChange: setStatusFilter,
          },
          ...(teams.length > 1 ? [{
            key: "team", label: "ทีมดูแล", icon: Users,
            options: teams.map((t) => ({ value: t, label: t })),
            selected: teamFilter, onChange: setTeamFilter,
          }] : []),
          /* ขึ้นเมื่อทะเบียนมีใบเลิกใช้ (หรือติ๊กค้างอยู่ ให้เอาออกได้) · เลขในวงเล็บนับพร้อมตัวกรองอื่น (M21b) */
          ...(inactiveInRegistry || showInactive ? [{
            key: "inactive", label: "ที่เลิกใช้", icon: Archive,
            options: [{ value: "show", label: `รวมลูกค้าที่เลิกใช้ (${facets.inactive})` }],
            selected: showInactive ? ["show"] : [],
            onChange: (vals) => setShowInactive(vals.includes("show")),
          }] : []),
        ]}
      />
      <div className="spacer" />
      <div className="segmented">
        <button className={view === "table" ? "active" : ""} onClick={() => setView("table")} title="ตาราง"><Table2 size={15} /></button>
        <button className={view === "cards" ? "active" : ""} onClick={() => setView("cards")} title="การ์ด"><LayoutGrid size={15} /></button>
      </div>
    </>
  );

  return (
    <Workspace
      icon={<Building2 size={22} />}
      title="ข้อมูลลูกค้า"
      subtitle="ฐานข้อมูลลูกค้าและแบรนด์กลาง (AR Code & Brands)"
      headerRight={headerRight}
      rail={
        <>
          <StatCards
            items={[
              { label: "ทั้งหมด", value: counts.total },
              { label: "รออนุมัติ", value: counts.pending, tone: counts.pending ? "warn" : undefined },
              { label: "อนุมัติแล้ว", value: counts.approved, tone: "success" },
              { label: "ไม่อนุมัติ", value: counts.rejected, tone: counts.rejected ? "danger" : undefined },
            ]}
          />
          <ApprovalQueue
            items={approvalQueue}
            onDecide={decide}
            primary={(c) => c.arCode}
            secondary={(c) => `${customerNameIn(c)}${teamsOf(c).length ? ` · ทีม ${teamsOf(c).join("/")}` : ""}`}
            rowHref={detailHref}
          />
        </>
      }
    >
      {/* ⭐ แผงรายการ (มติผู้ใช้ 2026-09-15 · UI_DESIGN_SYSTEM.md §รายการ) — `loading` แทนที่
          เฉพาะเนื้อ ⇒ หัว rail และช่องค้นหายังอยู่ระหว่างโหลด (เดิม Workspace loading ถอดทั้งหน้า)
          ป้ายจำนวน = ลูกค้าที่เหลือหลังค้นหา/กรองทุกหน้า (เท่ายอดของ Pager) */}
      <ListPanel
        icon={<Building2 size={17} aria-hidden="true" />}
        title="ทะเบียนลูกค้า"
        subtitle="ค้นหาชื่อ รหัส AR เลขผู้เสียภาษี สาขา หรือแบรนด์"
        count={loading ? null : `${sort.sorted.length} รายการ`}
        loading={loading}
        toolbar={toolbar}
      >
      {sort.sorted.length === 0 ? (
        <EmptyState plain icon={Building2}>
          {q || statusFilter.length || teamFilter.length ? "ไม่พบลูกค้าที่ค้นหา" : "ยังไม่มีข้อมูลลูกค้าในระบบ"}
        </EmptyState>
      ) : view === "cards" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {pageRows.map((c) => {
            const status = approvalStatusOf(c);
            const showActions = canDecideRow(c);
            // จางเฉพาะใบเลิกใช้ที่ไม่มีปุ่มอนุมัติ — เหตุผลเดียวกับแถวในมุมมองตาราง (H3)
            const inactive = c.isActive === false;
            return (
              /* การ์ดใบนี้ห่อทั้งใบด้วย <Link> ไม่ได้ — มี <ApprovalActions> (สองปุ่ม) โผล่มา
                 ตอน pending && canApproveRow และ `<a>` ห้ามมี interactive descendant
                 ⇒ ท่า C: ทางเข้าจริงคือ <Link> ที่บล็อก "รหัสบน · ชื่อล่าง" ส่วน onClick
                 ของ <ClickableCard> เป็น **ทางลัดของเมาส์** (ดูหัวไฟล์ ui/ClickableCard.js) */
              <ClickableCard key={c.id} href={detailHref(c)} className="glass-panel clickable-row cursor-pointer p-4 flex flex-col gap-2" style={inactive && !showActions ? { opacity: 0.6 } : undefined}>
                <div className="flex items-start justify-between gap-2">
                  {/* ทรงเดียวกับเซลล์แรกของมุมมองตาราง · prefetch={false}: ทะเบียนยาว — กัน RSC prefetch ต่อการ์ด
                      🪤 **ไม่แปลงบรรทัดชื่อเป็น `<strong>`** ต่างจากมุมมองตาราง — `.linklike-block > strong`
                         จะเติมเส้นใต้จาง ๆ เข้ามา = หน้าตาการ์ดเปลี่ยน · ทั้งใบกดได้และมี `clickable-row`
                         บอกอยู่แล้วว่าเป็นของกด ส่วนวงโฟกัสของ `.linklike` ยังมาครบสำหรับคีย์บอร์ด
                      🪤 สองบรรทัดข้างในกำหนดสีเองทั้งคู่ ⇒ `color: var(--accent-ink)` ของ `.linklike`
                         ไม่ตกถึงข้อความ (การประกาศบนตัวลูกชนะการสืบทอดเสมอ) */}
                  <Link prefetch={false} href={detailHref(c)} className="min-w-0 linklike linklike-block" title="เปิดหน้าลูกค้า">
                    <div className="font-semibold text-[var(--accent)] font-mono text-sm">{c.arCode}</div>
                    <div className="text-[13px] font-medium text-[var(--text)] mt-0.5 truncate">{customerNameIn(c)}</div>
                  </Link>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <ApprovalBadge status={status} />
                    {inactive && <span className="status-pill" style={{ background: "var(--panel-2)", color: "var(--text-3)" }}>เลิกใช้</span>}
                  </div>
                </div>
                <div className="text-[11px] text-[var(--text-3)] font-mono">
                  Tax {c.taxId ? fmtTaxId(c.taxId) : NA} · สาขา {branchValue(c.branchCode)}{teamsOf(c).length ? ` · ทีม ${teamsOf(c).join(", ")}` : ""}
                </div>
                {c.brands?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {c.brands.slice(0, 4).map((b, i) => (
                      <span key={i} className="bg-[var(--panel-2)] px-2 py-0.5 rounded text-[11px] text-[var(--text-2)]">{brandBothOf(b)}</span>
                    ))}
                    {c.brands.length > 4 && <span className="text-[11px] text-[var(--text-3)] px-1">+{c.brands.length - 4}</span>}
                  </div>
                )}
                <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                  <span className="text-[11px] text-[var(--text-3)] truncate max-w-[70%]">{naText(c.address)}</span>
                  {showActions ? (
                    <div onClick={(e) => e.stopPropagation()}>
                      <ApprovalActions onDecide={(s) => decide(c, s)} />
                    </div>
                  ) : <ChevronRight size={16} className="text-[var(--text-3)]" />}
                </div>
                {status === "rejected" && c.rejectionReason && (
                  <div className="text-[11px] text-[var(--text-3)] whitespace-normal">เหตุผล: {c.rejectionReason}</div>
                )}
              </ClickableCard>
            );
          })}
        </div>
      ) : (
        <TableScroll surface="auto" family="list">
          <table className="premium-table">
            <thead>
              <tr>
                {/* รหัส+ชื่อรวมเซลล์เดียว 2 บรรทัด (มติผู้ใช้ 2026-08-12) —
                    เรียงด้วยรหัสเหมือนเดิม */}
                <SortTh label={`${CUSTOMER_NAME_LABEL} (AR)`} sortKey="arCode" sort={sort} />
                {/* สาขาเป็นครึ่งหนึ่งของ "ใบนี้คือสถานประกอบการไหน" คู่กับเลขผู้เสียภาษี
                    (คีย์กันซ้ำคือ เลข + สาขา) — บริษัทเดียวมีได้หลายใบ ต่างกันแค่ช่องนี้
                    จึงต้องอ่านออกจากตารางโดยไม่ต้องเปิดใบ (มติผู้ใช้ 2026-08-30) */}
                <SortTh label="สาขา" sortKey="branchCode" sort={sort} />
                <SortTh label="แบรนด์ (EN/TH)" sortKey="brands" sort={sort} />
                <SortTh label="ที่อยู่" sortKey="address" sort={sort} />
                <th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((c) => (
                /* ทางเข้าของคีย์บอร์ดคือ <Link> ในเซลล์แรก — onClick บนแถวเป็นทางลัด
                   ของเมาส์เท่านั้น (ดูคอมเมนต์หัวไฟล์ ui/DetailRow.js) · ปุ่มอนุมัติ/
                   ตีกลับในเซลล์สถานะเป็นคนละปลายทาง จึงยกเว้นให้แถวนี้ไม่ได้
                   ใบเลิกใช้จางทั้งแถว — **ยกเว้นแถวที่มีปุ่มอนุมัติ** (ใบเลิกใช้ที่ยังรออนุมัติขึ้นในตาราง `?count=` · H3)
                   ปุ่มที่จางตามแถวอ่านเป็น "กดไม่ได้" และตัวอักษรต่ำกว่า AA · ป้าย "เลิกใช้" ข้างปุ่มบอกสถานะแทน */
                <DetailRow key={c.id} href={`/database/customers/${c.id}`} className="clickable-row" style={c.isActive === false && !canDecideRow(c) ? { opacity: "var(--op-muted)" } : undefined}>
                  <td>
                    {/* รหัสบน · ชื่อล่าง (มติ 2026-08-12 — ทุกตารางทรงเดียว)
                        prefetch={false}: ลิสต์ยาว — กัน RSC prefetch ต่อแถว */}
                    <Link prefetch={false} href={`/database/customers/${c.id}`} className="linklike linklike-block" title="เปิดหน้าลูกค้า">
                      <span className="block font-semibold font-mono text-[12px] text-[var(--accent)]">{c.arCode}</span>
                      <strong className="block font-medium text-[var(--text)] mt-0.5">{customerNameIn(c)}</strong>
                      <span className="block text-[11px] text-[var(--text-3)] font-mono mt-1">Tax ID: {c.taxId ? fmtTaxId(c.taxId) : NA}</span>
                      {c.phone && <span className="block text-[11px] text-[var(--text-3)] font-mono mt-0.5">โทร: {fmtPhone(c.phone)}</span>}
                    </Link>
                  </td>
                  {/* ผ่าน branchValue (เลขเปล่า) ไม่ใช่ branchLabel — หัวคอลัมน์เป็นป้าย
                      "สาขา" อยู่แล้ว และ '00000' คือรูปที่ใช้เทียบใบต่อใบได้ (มติ 27/08) */}
                  <td className="text-[var(--text-2)] font-mono text-[12px] whitespace-nowrap">
                    {branchValue(c.branchCode)}
                  </td>
                  <td className="text-[var(--text-2)]">
                    <div className="flex flex-wrap gap-1.5">
                      {c.brands?.map((b, i) => (
                        <span key={i} className="bg-[var(--panel-2)] px-2 py-0.5 rounded text-[11px] text-[var(--text-2)]">{brandBothOf(b)}</span>
                      ))}
                    </div>
                  </td>
                  <td className="text-[var(--text-2)] max-w-[250px]">
                    <div className="text-[11px] whitespace-normal leading-relaxed">{c.address}</div>
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {/* ป้าย "เลิกใช้" อยู่นอกทางแยก ปุ่มอนุมัติ/ป้ายสถานะ — ใบเลิกใช้ที่ยังรออนุมัติขึ้นในตัวกรอง "รออนุมัติ" (H3)
                        ⇒ ปุ่มอนุมัติต้องไม่กลบป้ายเลิกใช้ · แถวที่มีปุ่มชิดขวาตามแถบปุ่ม (`.action-bar` ชิดขวา) */}
                    <div className={`flex flex-col gap-1 ${canDecideRow(c) ? "items-end" : "items-start"}`}>
                      {canDecideRow(c) ? (
                        <ApprovalActions onDecide={(status) => decide(c, status)} />
                      ) : (
                        <ApprovalBadge status={approvalStatusOf(c)} />
                      )}
                      {c.isActive === false && <span className="status-pill" style={{ background: "var(--panel-2)", color: "var(--text-3)" }}>เลิกใช้</span>}
                      {approvalStatusOf(c) === "rejected" && c.rejectionReason && (
                        <div className="text-[11px] text-[var(--text-3)] mt-1 max-w-[200px] whitespace-normal">เหตุผล: {c.rejectionReason}</div>
                      )}
                    </div>
                  </td>
                </DetailRow>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}

      {sort.sorted.length > 0 && (
        <Pager
          page={page}
          pageCount={pageCount}
          total={total}
          onPage={setPage}
          pageSize={pageSize}
          onPageSize={setPageSize}
        />
      )}
      </ListPanel>

      {/* Add customer modal */}
      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title="เพิ่มลูกค้าใหม่ (New Customer)"
        // lg = ขนาดมาตรฐานของโมดัลฟอร์มในระบบ (สินค้า/ดีล/ใบขอราคา) — md เดิมแคบไป
        // ตั้งแต่ที่อยู่กลายเป็นการ์ดหลายใบ (0202)
        size="lg"
      >
        <form onSubmit={handleSubmit}>
          {/* ฟอร์มเดียวกับโมดัลแก้ไข (หน้า [id]) — กฎ: แก้ = ฟอร์มเดียวกับสร้าง.
              ช่อง "ทีมดูแล" โชว์เมื่อคนสร้าง **มีอะไรให้เลือกจริง**:
                • superuser (admin/AE Sup) — ไม่มีทีมของตัวเอง ต้องเลือกเอง ไม่งั้นลูกค้า
                  ไร้ทีม (มติ 2026-07-21)
                • คนที่อยู่หลายทีม — เลือกได้ว่าลูกค้ารายนี้ให้ทีมไหนดูแล (มติ 2026-08-11)
              คนที่อยู่ทีมเดียวไม่เห็นช่องนี้ — server ตั้งทีมให้จากทีมตัวเองเหมือนเดิม */}
          <CustomerForm
            form={formData}
            onForm={(patch) => setFormData((f) => ({ ...f, ...patch }))}
            showTeams={superuser || myTeams.length > 1}
            canEditTeams={superuser || myTeams.length > 1}
            teamOptions={superuser ? allSalesTeamCodes : myTeams}
            codeMode={codeMode}
            onCodeMode={setCodeMode}
            nextArNumber={nextArNumber}
          />
          <div className="form-action-bar">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="btn"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn btn-primary"
            >
              {isSubmitting ? "กำลังบันทึก..." : "บันทึกข้อมูลลูกค้า"}
            </button>
          </div>
        </form>
      </Modal>

      {/* กล่องขอเหตุผลเมื่ออนุมัติทั้งที่เอกสารบังคับยังไม่ครบ */}
      {overrideDialog}
    </Workspace>
  );
}
