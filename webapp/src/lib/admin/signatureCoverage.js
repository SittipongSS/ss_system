// Phase 5B go-live readiness: ใครยัง "เซ็นไม่ได้" เพราะไม่มีลายเซ็นอิเล็กทรอนิกส์.
//
// mig 0125 บังคับว่าผู้อนุมัติต้องมี active signature version ก่อนอนุมัติใบเสนอราคา/SO
// (RPC โยน signature_evidence_signature_required → 409). ลายเซ็นเป็นของส่วนตัวราย
// บุคคลตาม ADR 0006 — admin อัปแทนไม่ได้และไม่ควรได้ ไม่งั้นหลักฐานการเซ็นหมดความหมาย
// ดังนั้นรายงานนี้ "อ่านอย่างเดียว" ทำได้แค่ชี้ว่าต้องตามใคร ไม่มีปุ่มแก้ให้
//
// cohort = role ที่มีโอกาสชนด่านนี้:
//   admin / ae_supervisor  — อนุมัติได้ทั้งใบเสนอราคา (superuser) และ SO (reviewer)
//   senior_ae / ae         — อนุมัติใบเสนอราคาได้เมื่อเป็น "เจ้าของดีล" (canApproveQuotation)
//   ac                     — อนุมัติไม่ได้ แต่ "ยื่นอนุมัติ" ได้ และการยื่นจะบันทึกหลักฐาน
//                            ลายเซ็นเช่นกัน (mig 0151+) → ไม่มีลายเซ็น = ยื่นไม่ได้
// เดิมตัด ac ออกเพราะด่านลายเซ็นมีแค่ตอนอนุมัติ — เจตนานั้นหมดอายุเมื่อการกดยื่นกลายเป็น
// explicit signing action; AC เป็นกลุ่มที่ยื่น SO บ่อยสุด ถ้าไม่อยู่ในรายงานจะถูกบล็อกเงียบ
//
// ⭐ ฝ่ายบริการทุกตำแหน่ง (ts · ts_planner · ts_senior · ts_audit · ts_manager) — มติเจ้าของ 09/10/2026 (PR-SIG §6):
//   รายงานการประเมินพื้นที่ (FM-TS-01) พิมพ์ลายเซ็นจริงของ "ผู้ประเมิน" (คนบนนัดประเมิน — ถูกมอบหมายได้ทั้งฝ่าย:
//   `canBeServiceAssignee`) กับ "ผู้ตรวจสอบและอนุมัติ" (หัวหน้าที่ส่งผล) · คนใดคนหนึ่งไม่มี = ส่งผล/ออกเอกสารไม่ได้
//   ⇒ ทั้งฝ่าย "ต้องมี" เสมอ ไม่ขึ้นกับดีลหรือเอกสารค้าง (ใครจะถูกมอบหมายนัดใบถัดไปรู้ล่วงหน้าไม่ได้)
//   ⚠️ แถวของฝ่ายบริการขึ้นรายงานตั้งแต่โค้ด merge แม้สวิตช์ `SURVEY_REPORT_SIGNATURES` ยังปิด — โดยตั้งใจ:
//      เจ้าของต้องเห็นว่าใครยังขาดก่อนเปิดสวิตช์ (เปิดแล้วการส่งผลของบัญชีที่ไม่มีลายเซ็นถูกตีกลับทันที)
//   ⚠️ ไม่มี query ใหม่ — คอลัมน์ดีล/ใบรออนุมัติ/เอกสารรอยื่นของฝ่ายบริการเป็นขีดตามจริง

import {
  can, canUser, rolesForDepartment, SALES_MANAGER_ROLES, SALES_ROLES, SERVICE_DEPARTMENT, userTeams,
} from '@/lib/permissions';

// ฝ่ายบริการทั้งฝ่าย — มาจากทะเบียนตำแหน่งกลาง ไม่พิมพ์รายชื่อเอง (เพิ่มตำแหน่งใหม่ในฝ่ายเมื่อไร รายงานตามไปเอง)
export const SERVICE_SIGNER_ROLES = Object.freeze([...rolesForDepartment(SERVICE_DEPARTMENT)]);

// = admin + ฝ่ายขายทุกตำแหน่ง (ผังตำแหน่ง 2026-09-24) — ทุกตำแหน่งยื่นหรืออนุมัติเอกสารได้อย่างน้อยหนึ่งทาง
//   + ฝ่ายบริการทุกตำแหน่ง (ผู้ลงนามของรายงานการประเมินพื้นที่ — ดูหัวไฟล์)
export const SIGNATURE_COHORT_ROLES = ['admin', ...SALES_ROLES, ...SERVICE_SIGNER_ROLES];

// ใครเปิดรายงานนี้ได้ — กติกาเดียวกับ GET /api/users: ผู้ดูแลระบบ (role cap users:manage)
// หรือผู้ได้รับ grant users:view รายคน
//
// ⚠️ ต้องรวม users:manage ด้วยเสมอ: `users:view` อยู่ใน GRANTABLE_CAPS อย่างเดียว —
// **ไม่มี role ไหนถือ แม้แต่ admin** เช็คแค่ users:view ตัวเดียวเมื่อไร แอดมินจะโดน 403
// (บั๊กจริงที่เคยทำให้หน้านี้เปิดไม่ได้เลยทุกคน) · ทั้ง route และหน้าเรียกตัวนี้ตัวเดียว
// เพื่อไม่ให้สองฝั่งเขียนกติกาแยกกันแล้วเพี้ยนหากันอีก
export function canViewSignatureCoverage(user) {
  return canUser(user, 'users:view') || can(user?.role, 'users:manage');
}

// role ที่อนุมัติได้เสมอไม่ว่าจะถือดีลหรือไม่ — ขาดลายเซ็นเมื่อไหร่คือความเสี่ยงทันที
// = ผู้มีอำนาจตัดสินของฝ่ายขาย (CD · CM · AE Sup) + admin
const ALWAYS_APPROVER_ROLES = ['admin', ...SALES_MANAGER_ROLES];

export function isSignatureCohortRole(role) {
  return SIGNATURE_COHORT_ROLES.includes(role);
}

// แยก "ต้องมีแน่ ๆ" ออกจาก "ยังไม่ต้องรีบ" เพื่อไม่ให้รายชื่อค้างเต็มไปด้วยคนที่ไม่ได้แตะเอกสารเลย
// มี 2 เส้นที่ทำให้ต้องมีลายเซ็น: เส้นผู้อนุมัติ (ถือดีลเปิด) และเส้นผู้ยื่น (มีเอกสารค้างในมือ)
// — AC มาทางเส้นที่สองเท่านั้นเพราะไม่ถือดีล
// ⭐ ฝ่ายบริการ = ต้องมีเสมอ (ผู้ลงนามของรายงานการประเมินพื้นที่ — ไม่มีดีลหรือเอกสารค้างให้นับ)
export function signatureRequirement(role, openDealCount, submittableDocs = 0) {
  if (ALWAYS_APPROVER_ROLES.includes(role) || SERVICE_SIGNER_ROLES.includes(role)) return 'required';
  if (openDealCount > 0 || submittableDocs > 0) return 'required';
  return 'optional';
}

// จัดอันดับความเร่งด่วน: งานที่ค้างอยู่ตอนนี้ = บล็อกจริงแล้ว ไม่ใช่ความเสี่ยงอนาคต
// (ใบรออนุมัติของเส้นผู้อนุมัติ · เอกสารค้างยื่นของเส้นผู้ยื่น)
export function coverageSeverity(row) {
  if (row.hasSignature) return 'ready';
  if (row.pendingQuotations > 0 || row.submittableDocs > 0) return 'blocking';
  if (row.requirement === 'required') return 'at_risk';
  return 'optional';
}

// users: [{ id, name, email, role, team, teams }] จาก auth directory
// activeSignatureUserIds: Set ของ userId ที่มี activeVersionId
// dealCounts / pendingCounts / submittableCounts: Map userId → number
//   dealCounts       = ดีลเปิดที่ถือ (เส้นผู้อนุมัติ)
//   pendingCounts    = ใบเสนอราคารออนุมัติของดีลที่ถือ (เส้นผู้อนุมัติ — บล็อกอยู่ตอนนี้)
//   submittableCounts = เอกสารที่ตัวเองสร้างและยังค้างต้องยื่น (เส้นผู้ยื่น — บล็อกอยู่ตอนนี้)
export function buildSignatureCoverage({
  users, activeSignatureUserIds, dealCounts, pendingCounts, submittableCounts,
}) {
  const rows = users
    // บัญชีที่ถูกปิด (ban) ล็อกอินไม่ได้ จึงอัปลายเซ็นไม่ได้และเซ็นอะไรไม่ได้ — ถ้ายังนับอยู่
    // คนที่ลาออกไปแล้วจะค้างเป็น "ต้องมีลายเซ็น" ถาวร แล้วไฟเขียว go-live ไม่มีวันขึ้น
    .filter((user) => isSignatureCohortRole(user.role) && !user.disabled)
    .map((user) => {
      const openDeals = dealCounts.get(user.id) || 0;
      const pendingQuotations = pendingCounts.get(user.id) || 0;
      const submittableDocs = submittableCounts?.get(user.id) || 0;
      const row = {
        id: user.id,
        name: user.name,
        email: user.email || null,
        role: user.role,
        team: user.team || null,
        // ทุกทีมที่สังกัด — จอโชว์ครบ ทีมหลักขึ้นก่อน (มติเจ้าของ 30/11/2026 · คนหลายทีม)
        teams: userTeams(user),
        hasSignature: activeSignatureUserIds.has(user.id),
        openDeals,
        pendingQuotations,
        submittableDocs,
        requirement: signatureRequirement(user.role, openDeals, submittableDocs),
      };
      return { ...row, severity: coverageSeverity(row) };
    });

  const required = rows.filter((row) => row.requirement === 'required');
  return {
    rows: rows.sort(sortByUrgency),
    summary: {
      cohort: rows.length,
      required: required.length,
      requiredReady: required.filter((row) => row.hasSignature).length,
      blocking: rows.filter((row) => row.severity === 'blocking').length,
      blockedQuotations: rows.reduce((sum, row) => (row.hasSignature ? sum : sum + row.pendingQuotations), 0),
      // เอกสารที่ค้างเพราะผู้สร้างยังไม่มีลายเซ็น (จะยื่นไม่ได้เมื่อด่านตอนยื่นเปิดใช้)
      blockedSubmissions: rows.reduce((sum, row) => (row.hasSignature ? sum : sum + row.submittableDocs), 0),
    },
  };
}

const SEVERITY_ORDER = { blocking: 0, at_risk: 1, optional: 2, ready: 3 };

function sortByUrgency(a, b) {
  const bySeverity = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
  if (bySeverity) return bySeverity;
  const byPending = b.pendingQuotations - a.pendingQuotations;
  if (byPending) return byPending;
  return String(a.name || '').localeCompare(String(b.name || ''), 'th');
}

// go-live ผ่านเมื่อทุกคนที่ "ต้องมี" มีครบ — ใช้เป็นไฟเขียวบนหัวรายงาน
// required = 0 คืน false โดยเจตนา (ไม่มีใครใน cohort เลย = ข้อมูลผิดปกติ ไม่ใช่ "พร้อม")
// — ป้ายบนหัวหน้าต้องแยกเคสนี้ออกเอง ไม่งั้นจะขึ้น "ยังขาด 0 คน" ซึ่งอ่านแล้วขัดกัน
export function isGoLiveReady(summary) {
  return summary.required > 0 && summary.requiredReady === summary.required;
}
