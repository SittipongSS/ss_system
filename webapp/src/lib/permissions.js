// ── Role-based access control ─────────────────────────────────────────
// Access has TWO independent dimensions:
//   1. capability — WHAT action a role may do          (capsFor / can)
//   2. scope      — WHOSE records it may do it to       (viewScope / editScope / deleteScope)
//
// Identity comes from Supabase app_metadata (service-role-only, not
// self-editable): app_metadata.role + app_metadata.team + app_metadata.teams
// + app_metadata.department.
// department (ฝ่าย) sits above team; it is stored explicitly and is NOT 1:1
// with role (see DEPARTMENT_ROLES). team (ODM/KA/SV) only exists under SA.
// คนหนึ่งคนอยู่ได้หลายทีม — `teams` คือขอบเขต (scope) · `team` คือทีมหลักที่ใช้
// ตอนบันทึกเจ้าของงานใหม่ (attribution) ดู userTeams() / primaryTeam()
//
// Roles (org structure):
//   admin         — System administrator (ฝ่าย AD). Superuser: every capability,
//                   all teams, plus account/master/audit management. Sits above
//                   ae_supervisor and carries no sales org position.
//   ── ฝ่ายขาย: ผังตำแหน่ง (มติผู้ใช้ 2026-09-24) — ดูกลุ่มตำแหน่งที่ SALES_ROLES ──
//   commercial_director — Commercial Director (CD · ร่างแรกของผังเรียก CCO). สิทธิ์ ae_supervisor + ดาวน์โหลด Excel ลีด
//                   (ของ MKT) + สิทธิ์หัวหน้าฝ่าย TS ในโมดูลบริการ (SERVICE_OVERSEER_ROLES)
//   commercial_manager — Commercial Manager (CM). สิทธิ์เท่า commercial_director (ต่างแค่ป้าย)
//   ae_supervisor — Sales dept head. Controls ALL teams' sales/PM work (data
//                   scope 'all', like admin) and can VIEW tax status, but is NOT
//                   a system admin (no users:manage / master:manage / audit:view)
//                   and cannot approve tax (ra:approve is the RA role's).
//                   During the phased rollout sees only the PM hub card.
//   ac_supervisor — หัวหน้าสาย AC: เห็น/ทำงานทุกทีมเหมือนหัวหน้า (isSuperuser) และทำงาน
//                   ของ AC ได้ แต่ **ไม่อนุมัติ/ไม่ตัดสินเชิงพาณิชย์** (ไม่อยู่ใน
//                   SALES_MANAGER_ROLES)
//   senior_ae     — team lead (team = ODM | KA | SV). Edits whole team.
//   senior_ac     — หัวหน้าทีมสาย AC: สิทธิ์ AC + สิทธิ์หัวหน้าทีม (TEAM_LEAD_ROLES) · ไม่ถือดีล
//   ac            — Account Coordinate (back-office). Edits whole team, no delete.
//   ae            — Account Executive (front-office). Edits only own records.
//   RA         — Legal dept. Views all teams; approves / files tax. No edits.
//   rd            — ฝ่ายวิจัยและพัฒนา (RD). Sales' primary technical counterpart:
//                   READS every team's deals/projects/quotations (salesplan:view at
//                   'all' scope — full context to answer Sales' inquiries) and works
//                   its own queue in My Work (personal tasks + the 'workflow' edit
//                   tier on project steps assigned to the RD department, same as
//                   staff). Never edits deals or project plans; no cost margin.
//   viewer        — Read-only observer of the WHOLE system. Holds every :view
//                   capability across all modules (all teams' data, via viewScope
//                   'all') but cannot add / edit / delete anywhere. Confidential
//                   factory cost/margin is OFF by default; an admin may tick the
//                   per-user grant (products:margin) to give one viewer RA-level
//                   cost sight. Own department.
//   executive     — ผู้บริหาร (ฝ่าย EX). Read-only observer like `viewer`, plus the
//                   ONE authority that is exclusively theirs: approving the
//                   production price on a costing request (costing:approve).
//                   Sees the full cost breakdown INSIDE a costing request
//                   (costing:view) — that is what they price from — but does NOT
//                   hold products:margin: the factory margin split is a separate
//                   system used only for excise-tax registration (มติ 2026-07-22).
//                   Every other surface stays read-only; the proxy write-gate
//                   blocks writes for lack of :edit/:act.
//
// Teams: ODM (New ODM) | KA (Key Account) | SV (Services).
//
// Capability strings: "<resource>:<action>"
//   customers:view | customers:edit | customers:delete
//   products:view  | products:edit  | products:delete | products:margin
//                  | products:cost
//     (products:margin = see the factory cost BREAKDOWN + profit — RA + admin.
//      products:cost = see the factory costPrice ALONE, without the breakdown.
//      ⚠️ products:view is NOT enough to see costPrice — ดู canSeeProductCostUser:
//      ต้องถือ products:edit (SA) หรือ products:margin (RA/admin) หรือ
//      products:cost (FN — มติผู้ใช้ 2026-08-28: บัญชีต้องเห็นราคาผลิต แต่ไม่เห็น
//      โครงสร้างต้นทุน/กำไรโรงงาน).)
//   ra:view     | ra:approve
//   tax:module     (เข้าระบบภาษีสรรพสามิต /tax — การ์ดระบบ · เมนู · ป้ายตัวเลข · หน้า · มติเจ้าของ 02/11 V13:
//     RA + แอดมิน + ผู้ดู (viewer/executive) เท่านั้น · ฝ่ายขายทุกตำแหน่งไม่เข้า /tax แล้ว — ทำงานทะเบียนจากแผงบน
//     หน้าสินค้า/หน้า SO · ⚠️ แยกจาก history:view ซึ่งยังเปิด "ข้อมูลภาษี" บนหน้าสินค้า/ลูกค้าของฝ่ายขายตามเดิม)
//   sales:act      (ใบยื่นชำระภาษี — sales:view/sales:delete ถอดแล้ว 27/11/2026: ไม่มีด่านไหนเช็ก)
//   history:view   | audit:view
//   master:manage  (edit shared master taxonomy, e.g. product_types categories)
//   pm:view        | pm:edit        (project management — SALES only)
//   salesplan:view | salesplan:edit | salesplan:review | salesplan:target
//     (Sales Planning commercial spine: pipeline / forecast / target / review)
//   costing:view   | costing:edit   | costing:quote  | costing:approve
//     (ระบบขอราคาผลิต — SA ประกอบใบ (edit), RD/PC เติมราคาฝ่ายตน (quote),
//      ผู้บริหารอนุมัติราคาผลิต (approve). costing:view เปิดให้เห็นต้นทุนเต็มใบ
//      ซึ่งแยกขาดจาก products:margin — คนละระบบ ดู canViewCosting.)
//   sahamit:view   | sahamit:edit   (SAHAMIT Planning & Sales — FC/PO/Reconcile.
//     Capability is held by every sales role, but ACCESS is further narrowed to
//     team === 'KA' (+ admin / sales head oversight) via canAccessSahamit(). The
//     module also scopes to a single customer (สหมิตร AR-109) inside its handlers.)

// ── Department (ฝ่าย) ─────────────────────────────────────────────────
// Top-level org division, one level above team. Stored explicitly in
// app_metadata.department.
//
// Department is NO LONGER 1:1 with role. The tax-system roles still imply a
// home department (SA/RA/Viewer), but the org also has departments that carry
// NO tax permissions — PC/PD/WH/RD/QC. People in those departments exist so PM
// tasks can pull a "ผู้รับผิดชอบ" by ฝ่าย; they share one baseline role (`staff`)
// that only grants read access to Project Management. Codes are kept short
// (matching the PM step-role codes SA/RD/PC/PD/QC/RA/WH) and shown as-is.
//   AD = ผู้ดูแลระบบ · SEC = ฝ่ายเลขานุการ · SA = ฝ่ายขาย · RA = ฝ่ายกฎระเบียบและขึ้นทะเบียนผลิตภัณฑ์ · Viewer = ผู้ดูข้อมูล
//   EX = ฝ่ายบริหาร · PC = ฝ่ายจัดซื้อ · PD = ฝ่ายผลิต · WH = ฝ่ายคลัง · RD = ฝ่ายวิจัยและพัฒนา · QC = ฝ่ายควบคุมคุณภาพ
//   TS = ฝ่ายเทคนิคบริการ (Technic Service) — เจ้าหน้าที่ที่เข้าไซต์ลูกค้าดูแลระบบกระจายกลิ่น
export const DEPARTMENTS = ['AD', 'SEC', 'SA', 'MK', 'RA', 'EX', 'Viewer', 'PC', 'PD', 'WH', 'RD', 'QC', 'TS', 'FN'];
// Display label is the code itself (พนักงานคุ้นกับโค้ดบน timeline อยู่แล้ว).
export const DEPARTMENT_LABELS = {
  AD: 'Admin', SEC: 'SEC', SA: 'SA', MK: 'MK', RA: 'RA', EX: 'EX', Viewer: 'Viewer',
  PC: 'PC', PD: 'PD', WH: 'WH', RD: 'RD', QC: 'QC', TS: 'TS', FN: 'FN',
};
// Thai names — used only for tooltips/help text, not the primary display.
export const DEPARTMENT_NAMES_TH = {
  AD: 'ผู้ดูแลระบบ', SEC: 'ฝ่ายเลขานุการ', SA: 'ฝ่ายขาย', MK: 'ฝ่ายการตลาด', RA: 'ฝ่ายกฎระเบียบและขึ้นทะเบียนผลิตภัณฑ์',
  EX: 'ฝ่ายบริหาร', Viewer: 'ผู้ดูข้อมูล',
  PC: 'ฝ่ายจัดซื้อ', PD: 'ฝ่ายผลิต', WH: 'ฝ่ายคลัง',
  RD: 'ฝ่ายวิจัยและพัฒนา', QC: 'ฝ่ายควบคุมคุณภาพ', FN: 'ฝ่ายบัญชีและการเงิน',
  TS: 'ฝ่ายเทคนิคบริการ',
};

// Legacy app_metadata.department values written before the codes were shortened.
/* ⚠️ **LG → RA (2026-08-28)**: ฝ่ายกฎหมายเปลี่ยนชื่อเป็นฝ่ายกฎระเบียบและขึ้นทะเบียน
   ผลิตภัณฑ์ (Regulatory Affairs) · ค่าที่เก็บไว้แล้วใน `app_metadata.department`
   ยังเป็น `LG` อยู่ ⇒ แปลงตอนอ่านเหมือนที่ `SALES`/`LEGAL` เคยทำ **ไม่ต้องย้ายข้อมูล** */
const LEGACY_DEPARTMENT = { SALES: 'SA', LEGAL: 'RA', LG: 'RA', VIEWER: 'Viewer' };
// Normalise a stored/incoming department to a current code (migrates on read).
/* ── ตะเข็บ "แปลง role ตอนอ่าน" ─────────────────────────────────────────────
 * ⭐ ที่มา: `legal` → `ra` (2026-08-28) · `app_metadata.role` อยู่ใน Supabase Auth
 * **ไม่ใช่ตารางในฐาน** ⇒ ไม่มี migration SQL ให้รันพร้อม deploy · โค้ดขึ้นก่อนย้าย
 * บัญชี = คนนั้นถือ role ที่ไม่มีในทะเบียน เข้าหน้าไหนไม่ได้เลย · ย้ายก่อนโค้ดขึ้น
 * ก็พังทางกลับกัน ⇒ แปลงตอนอ่าน แล้วลำดับ deploy กับลำดับย้ายข้อมูลไม่สำคัญอีก
 * (ท่าเดียวกับ `normalizeDepartment` ซึ่งยังมี `SALES` ค้างอยู่จริง 2 บัญชี)
 *
 * ✅ **ย้าย `legal` → `ra` ครบแล้ว 2026-08-28** — ตรวจ Admin API แล้วไม่เหลือสักบัญชี
 * (รวมบัญชีที่ปิดแล้ว) ⇒ ทะเบียนว่าง ฟังก์ชันจึงคืนค่าเดิมทุกกรณี ณ ตอนนี้
 *
 * ⚠️ **เก็บตะเข็บไว้โดยตั้งใจ ไม่ได้ลืมลบ** — จุดเรียกทั้ง 12 จุดถูก
 * `roleReadPoints.test.mjs` ตรึงไว้ ⇒ การเปลี่ยนชื่อ role ครั้งหน้าเหลือแค่เติม
 * หนึ่งบรรทัดในทะเบียนข้างล่าง ไม่ต้องไล่หาจุดอ่าน `app_metadata.role` ใหม่ทั้งระบบ
 * และไม่ต้องเรียนบทเรียน "ไม่มี migration ให้ role" ซ้ำอีกรอบ
 *
 * วิธีใช้ครั้งหน้า: เติม `{ ชื่อเก่า: 'ชื่อใหม่' }` แล้วลบออกเมื่อย้ายบัญชีครบ */
const LEGACY_ROLE = {};

/** แปลง role ที่เก็บไว้/รับเข้ามา ให้เป็นชื่อปัจจุบัน (แปลงตอนอ่าน)
 *
 * 🗑️ **ตัวแปลง `staff` ถูกถอดแล้ว 2026-08-29** (ใช้ระหว่าง 28–29 ส.ค. ตอนยกเลิก role
 * `staff` — ดู docs/role-per-department.md) · บัญชีย้ายครบและ login ใหม่แล้วทั้งสองคน
 * ⇒ โทเคนที่ยังเขียน `staff` (ถ้ามีหลงเหลือ) ตกไป `DEFAULT_CAPS` = อ่านทะเบียนอย่างเดียว
 * แล้ว login ใหม่ครั้งเดียวจบ — ฝั่งที่ปลอดภัยกว่าการเดา role ให้เขา */
export function normalizeRole(role) {
  if (!role) return role;
  return LEGACY_ROLE[role] || role;
}

export function normalizeDepartment(department) {
  if (!department) return null;
  return LEGACY_DEPARTMENT[department] || department;
}

// Roles allowed in each department (drives the dependent role dropdown). Teams
// (ODM/KA/SV) live only under SA; every other department has no teams.
const DEPARTMENT_ROLES = {
  AD: ['admin'],
  SEC: ['secretary'],
  /* ⭐ **เรียงตามผังตำแหน่ง** (มติผู้ใช้ 2026-09-24): CD → CM → AE/AC Supervisor →
     Senior AE/AC → AE/AC — ดรอปดาวน์ตำแหน่งในหน้า /users โชว์ตามลำดับนี้
     🔴 **ตัวแรกของลิสต์ไม่ใช่ค่าตั้งต้นของฝ่ายนี้** — ถ้าใช้ตัวแรก สลับฝ่ายเป็น SA แล้ว
        ฟอร์มจะเลือก CD ให้เอง ⇒ ค่าตั้งต้นอยู่ที่ `DEPARTMENT_DEFAULT_ROLE` */
  SA: ['commercial_director', 'commercial_manager', 'ae_supervisor', 'ac_supervisor', 'senior_ae', 'senior_ac', 'ae', 'ac'],
  // MK = ฝ่ายการตลาด (เฟส C มติ #2): กรอกลีดรายวัน — เห็นเฉพาะเมนูลีด
  MK: ['marketing'],
  RA: ['ra'],
  // EX = ฝ่ายบริหาร — ผู้อนุมัติราคาผลิตในระบบขอราคาผลิต (ไม่มี operation อื่น)
  EX: ['executive'],
  Viewer: ['viewer'],
  /* ⭐ **ทุกฝ่ายมี role ของตัวเอง** (มติผู้ใช้ 2026-08-28: *"จะไม่มีตำแหน่ง staff แล้วทุกฝ่าย"*)
     — เดิม PC/PD/WH/QC/TS ใช้ role `staff` ร่วมกันตัวเดียว ⇒ cap ต้องถือกว้างระดับ role
     แล้วไปแคบด้วย **ฝ่าย** ที่ helper ทุกตัว (`canViewCosting` · `canViewProduction` ·
     `canViewService`) · พลาดที่ไหนที่หนึ่ง = คลัง/QC เห็นต้นทุน หรือเจ้าหน้าที่แก้ตารางผลิตได้
     ⇒ แยกเป็น role รายฝ่าย แล้ว **ให้ cap ตรงกับงานจริงของฝ่ายนั้นตั้งแต่แรก**
     ⚠️ RD ได้ role เฉพาะ (rd) มาก่อนแล้ว — คู่คิดหลักของฝ่ายขาย เห็นดีล/โครงการทุกทีม
     เพื่อตอบข้อสอบถาม จึงมี cap มากกว่าฝ่ายโรงงานอื่น */
  PC: ['pc'], PD: ['pd'], WH: ['wh'], QC: ['qc'],
  /* ⭐ **สี่ตำแหน่งจริงของฝ่าย RD** (มติผู้ใช้ 2026-09-01) — แพตเทิร์นเดียวกับที่ฝ่าย TS
     แตกเป็นห้าตำแหน่ง (2026-08-30) · ป้ายตรงกับตารางลายเซ็นบนกระดาษ FM-RD-01
     (Perfumer · Product Development Chemist · Project Coordinator · Final Approval)
     ⚠️ **สิทธิ์เท่ากันหมดในรอบนี้ ต่างแค่ป้าย** (มติเดียวกัน: "ทุกตำแหน่งสิทธิ์เท่า rd
     เดิมไปก่อน") — cap ของทุกตัวชี้ไปที่ชุดเดียวกับ `rd` ⇒ จะรัดสิทธิ์ทีหลังค่อยแยก
     ที่ `ROLE_CAPS` ทีละตัว โดยไม่ต้องไล่แก้ helper อีก
     ⚠️ `rd` ตัวเดิม **อยู่ต่อ** — บัญชีที่มีอยู่ยังทำงานได้เหมือนเดิม ไม่ต้อง migrate
     (เหมือนที่ `ts` อยู่ต่อหลังแตก role) · ตัวแรกของลิสต์คือค่าที่ฟอร์ม /users เลือกให้
     อัตโนมัติเมื่อสลับฝ่ายเป็น RD */
  RD: ['rd', 'rd_perfumer', 'rd_chemist', 'rd_coordinator', 'rd_supervisor'],
  // TS = ฝ่ายเทคนิคบริการ — เจ้าหน้าที่ที่เข้าไซต์ลูกค้า (แผน service-production-scheduling §6).
  // ⚠️ เป็น **ฝ่าย** ไม่ใช่ทีมใต้ SA โดยเจตนา: ทีมมีได้เฉพาะ role ฝ่ายขาย (TEAM_ROLES)
  // ดังนั้นถ้าจับเจ้าหน้าที่ไปเป็นทีม เจ้าหน้าที่ต้องถือ role `ae` แล้วจะได้ cap ขายมาทั้งชุด
  // (เห็นดีล/ใบเสนอราคา/มูลค่าทั้งทีม) ซึ่งไม่ใช่สิ่งที่ตั้งใจ.
  // ทีม SV (Services) ยังเป็นทีม**ขาย**ธุรกิจบริการเหมือนเดิม — TS คือฝ่ายที่รับงานต่อ.
  /* ⭐ **ห้าตำแหน่งจริงของฝ่าย** (มติผู้ใช้ 2026-08-30) — เดิมมี role เดียว (`ts`)
     ทำให้หัวหน้ากับเจ้าหน้าที่หน้างานถือสิทธิ์ชุดเดียวกันเป๊ะ · ผู้ใช้สั่งว่า "ต้องมี role
     ตามที่ส่ง เพื่อกำหนดสิทธิ" ⇒ ตำแหน่งเป็นตัวกำหนดสิทธิ์ ส่วน *ทีมเจ้าหน้าที่บริการ* จัดนอกระบบ role
     ⚠️ **ลำดับมีความหมาย** — ตัวแรกคือค่าที่ฟอร์มเลือกให้อัตโนมัติเมื่อสลับฝ่ายเป็น TS
        (users/page.js) ⇒ วางเจ้าหน้าที่หน้างานไว้ก่อน เพราะเป็นตำแหน่งที่รับเข้าบ่อยที่สุด */
  TS: ['ts', 'ts_planner', 'ts_senior', 'ts_audit', 'ts_manager'],
  // FN = ฝ่ายบัญชีและการเงิน — รับคำร้องขอเอกสารการเงิน (P7) + คอนเฟิร์มงวดชำระของ SO (mig 0245)
  // ⚠️ **ไม่ได้อยู่ใน COSTING_SOURCE_DEPARTMENTS โดยตั้งใจ** — บัญชีไม่ใช่แหล่งราคา
  // ⭐ `finance` เป็น role ของฝ่ายนี้เอง (มติผู้ใช้ 2026-08-13: *"ไม่อยากใช้คำว่า Staff"*)
  // — ฝ่ายแรกที่แยกออกจาก `staff` · ที่เหลือตามมาทั้งหมดเมื่อ 2026-08-28
  FN: ['finance'],
};

// A role's home/default department — used to display legacy users whose
// department wasn't stored. ⭐ ตั้งแต่ยกเลิก `staff` (2026-08-28) **ทุก role มีฝ่าย
// ของตัวเองครบ** ⇒ ผู้ใช้ที่ไม่มี department เก็บไว้ก็ยังรู้ฝ่ายจาก role ได้
const ROLE_DEFAULT_DEPARTMENT = {
  admin: 'AD',
  secretary: 'SEC',
  commercial_director: 'SA', commercial_manager: 'SA',
  ae_supervisor: 'SA', ac_supervisor: 'SA',
  senior_ae: 'SA', senior_ac: 'SA',
  ac: 'SA', ae: 'SA',
  marketing: 'MK',
  ra: 'RA', executive: 'EX', viewer: 'Viewer',
  rd: 'RD', rd_perfumer: 'RD', rd_chemist: 'RD', rd_coordinator: 'RD', rd_supervisor: 'RD',
  finance: 'FN',
  pc: 'PC', pd: 'PD', wh: 'WH', qc: 'QC',
  ts: 'TS', ts_planner: 'TS', ts_senior: 'TS', ts_audit: 'TS', ts_manager: 'TS',
};

export function departmentFor(role) {
  return ROLE_DEFAULT_DEPARTMENT[role] || null;
}

// Roles belonging to a department (for dependent dropdowns).
export function rolesForDepartment(department) {
  return DEPARTMENT_ROLES[normalizeDepartment(department)] || [];
}

/* ตำแหน่งที่ฟอร์ม /users เลือกให้เองเมื่อสลับฝ่าย — ฝ่ายที่ไม่อยู่ในนี้ใช้ตัวแรกของลิสต์
   ⭐ ฝ่ายขายเรียงลิสต์ตามผังตำแหน่ง (ตัวแรก = CD) ⇒ ต้องชี้ค่าตั้งต้นไปที่ตำแหน่งที่
      รับเข้าบ่อยที่สุดและสิทธิ์น้อยที่สุดของฝ่าย ไม่ใช่ตำแหน่งสูงสุด (มติผู้ใช้ 2026-09-24) */
const DEPARTMENT_DEFAULT_ROLE = { SA: 'ae' };

export function defaultRoleForDepartment(department) {
  const dep = normalizeDepartment(department);
  return DEPARTMENT_DEFAULT_ROLE[dep] || rolesForDepartment(dep)[0] || null;
}

/* ⭐ **ลำดับเดียวของทั้งระบบ: KA → ODM → SV** (งวด T-5 · 2026-08-28)
   🐞 ของเดิมมีสามชุดที่เรียงไม่ตรงกัน — `TEAMS` เรียง ODM→KA→SV ส่วน `SALES_TEAMS`
   (salesPlanning/ui.js) กับ `TEAM_ORDER` (salesPlanning.js) เรียง KA→ODM→SV ซึ่ง
   คอมเมนต์ของมันเองเขียนว่าเป็น "ลำดับทีมมาตรฐานทั้งระบบ" ⇒ หน้าวางเป้ากับหน้าผู้ใช้
   เรียงทีมคนละแบบมาตลอดโดยไม่มีใครสังเกต · ยุบเหลือชุดนี้ชุดเดียว
   ⚠️ ลำดับนี้ต้องตรงกับ `sortOrder` ในทะเบียน `teams` (mig 0311) — มีด่าน CI คุม

   ⭐ **ตั้งแต่ 2026-09-07 นี่คือ "สามทีมที่ seed มาแต่แรก" ไม่ใช่ "ทีมขายทั้งหมด"**
   (มติผู้ใช้: ปลดล็อกให้สร้างทีมขายใหม่ได้) — ทะเบียน `teams` คือของจริง ส่วนสามรหัสนี้
   เป็นรหัสที่ถูกก๊อปเป็นข้อความลง 20 คอลัมน์ใน 19 ตารางไปแล้ว **จึงห้ามหายไปจากทะเบียน**
   ⚠️ ที่เหลืออยู่สองหน้าที่: (1) ค่าถอยเวลาไม่มีทะเบียนให้เทียบ — ฝั่งจอที่ยังอ่าน sync ได้
   (2) รายการที่ `DELETE /api/teams/[code]` ห้ามลบเด็ดขาด
   🔴 **ห้ามเอากลับไปใช้เป็นตัวกรองของทางเขียนอีก** — ทางเขียนต้องเทียบกับทะเบียนสด
   (`loadSalesTeamCodes`) ไม่งั้นทีมที่สร้างใหม่จะถูก **ทิ้งเงียบ ๆ** แล้วคนในทีมนั้น
   มองไม่เห็นข้อมูลอะไรเลยโดยไม่มี error */
export const TEAMS = ['KA', 'ODM', 'SV'];
/* 🔴 **`TEAM_LABELS` ถูกลบแล้ว (2026-09-07)** — ชื่อทีมมีบ้านเดียวคือทะเบียน `teams`
   ฝั่งจออ่านผ่าน `lib/master/salesTeamRegistry` · ฝั่งเซิร์ฟเวอร์ผ่าน `loadTeamNames`
   ⚠️ **ห้ามเอาสำเนาชื่อกลับมาไว้ในโค้ด** — ของเดิมทำให้สองฝั่งตอบไม่เหมือนกัน: จอถอยไป
   ค่าคงที่แล้วโชว์ **ชื่อเก่าอย่างมั่นใจ** หลังเปลี่ยนชื่อทีม ส่วน Excel ที่เซิร์ฟเวอร์สร้าง
   โชว์ **รหัสดิบ** — ไม่มีอันไหนจริง · และมันทำให้ "เปลี่ยนชื่อทีม" กลายเป็นงานที่ต้องแก้โค้ด
   แล้ว deploy ทุกครั้ง */

// Assignable roles (for the user-management UI), with Thai labels.
export const ROLES = ['admin', 'secretary', 'commercial_director', 'commercial_manager', 'ae_supervisor', 'ac_supervisor', 'senior_ae', 'senior_ac', 'ac', 'ae', 'marketing', 'ra', 'rd', 'rd_perfumer', 'rd_chemist', 'rd_coordinator', 'rd_supervisor', 'finance', 'pc', 'pd', 'wh', 'qc', 'ts', 'ts_planner', 'ts_senior', 'ts_audit', 'ts_manager', 'executive', 'viewer'];

/* ── role ของฝ่ายปฏิบัติการ (ไม่ใช่ฝ่ายขาย ไม่ใช่ผู้สังเกตการณ์) ──────────────
   ⭐ แทน role `staff` ตัวเดียวที่ห้าฝ่ายเคยใช้ร่วมกัน (มติผู้ใช้ 2026-08-28)
   ⚠️ ที่เดียวที่ประกาศ — helper ที่เคยถาม `role === 'staff'` ต้องถามลิสต์นี้แทน
   ไม่ใช่ไล่เขียนชื่อ role ห้าตัวซ้ำทุกจุด (จุดที่ตกหล่นจะเงียบ ไม่ error) */
/* ⚠️ **role ของฝ่าย TS ต้องอยู่ครบทุกตัว** — ลิสต์นี้เป็นตัวให้ขอบเขตข้อมูล `all`
   (`viewScope`) · ตกหล่นตัวไหน คนนั้นจะได้ขอบเขต `team` ทั้งที่ฝ่ายนี้ไม่มีทีม
   ⇒ **ทุกตารางว่างเปล่าโดยไม่มี error** และอัปเดตขั้นงานของฝ่ายตัวเองไม่ได้
   (`pmTaskEditTier` ตกเป็น 'none') */
export const OPS_ROLES = ['pc', 'pd', 'wh', 'qc', 'ts', 'ts_planner', 'ts_senior', 'ts_audit', 'ts_manager'];

/* ── ทุกตำแหน่งของฝ่าย RD (มติผู้ใช้ 2026-09-01) ────────────────────────────
   ⭐ **ที่เดียวที่ประกาศ** — helper ที่เคยถาม `role === 'rd'` ต้องถาม `isRdRole()` แทน
   🐞 ถ้าไม่มีลิสต์นี้: เพิ่มตำแหน่งใหม่แล้วคนตำแหน่งนั้น **เสียสิทธิ์เงียบ ๆ** 16 จุด —
      แก้สูตร/กลิ่นในทะเบียนไม่ได้ · ขอบเขตข้อมูลตกจาก 'all' เหลือ 'team' (ตารางว่าง
      ทั้งหน้าโดยไม่มี error) · แท็บ "งานของฉัน" หาย · มอบหมายงานให้กันในฝ่ายไม่ได้
      — อาการเดียวกับที่คอมเมนต์ของ OPS_ROLES เตือนไว้ตอนเลิกใช้ role `staff`
   ⚠️ ลำดับต้องตรงกับ `DEPARTMENT_ROLES.RD` (มีเทสต์คุม) */
export const RD_ROLES = ['rd', 'rd_perfumer', 'rd_chemist', 'rd_coordinator', 'rd_supervisor'];

/** อยู่ฝ่าย RD ไหม — ถามจากลิสต์กลาง ไม่ใช่เทียบ `role === 'rd'` */
export const isRdRole = (role) => RD_ROLES.includes(normalizeRole(role));

/* ⭐ **คนที่ "แจกงาน" ในฝ่าย RD ได้** (มติผู้ใช้ 2026-09-08 — ตอบคำถามที่ค้างมาตั้งแต่
   2026-09-01 ว่า *"จ่ายงานหรือหยิบเอง"*: **จ่ายงาน หัวหน้าเป็นคนแจก**)
   หัวหน้าฝ่าย + ผู้ประสานงาน (คนที่ถือคิวของฝ่ายอยู่แล้ว) + `rd` เดิมที่ยังไม่ถูก
   ย้ายตำแหน่ง · **`rd_perfumer` และ `rd_chemist` ไม่อยู่ในลิสต์นี้** — เห็นตารางครบ
   แต่แจกงานให้ตัวเองหรือคนอื่นไม่ได้

   ⚠️ **นี่คือด่านของ "การแจกกลิ่น" เท่านั้น ไม่ใช่การรื้อสิทธิ์รายตำแหน่ง** — ทั้งห้า
   role ยังถือ cap ชุดเดียวกันหมด (`ROLE_CAPS[role] || ROLE_CAPS.rd`) ตามมติ
   2026-09-01 ที่ยังไม่ถูกกลับ · แตะ `ROLE_CAPS` เมื่อไรคือการรื้อสิทธิ์ทั้งฝ่าย
   ซึ่งกระทบทะเบียนกลิ่น/สูตรที่ gate ด้วย `isRdRole()` ไม่ใช่ด้วย cap

   ⚠️ **ไม่ทำเป็น cap ใหม่โดยตั้งใจ** — `adminHoldsEveryCap` สร้าง regex จากลิสต์
   prefix ที่เขียนมือ ⇒ cap ที่ขึ้นต้นด้วย prefix ใหม่จะ **มองไม่เห็น** แล้วแอดมิน
   ขาด cap นั้นได้เงียบ ๆ โดยเทสต์ยังเขียว · และ `SALES_HEAD_CAPS` รับ cap ใหม่ของ
   แอดมินไปอัตโนมัติ ⇒ หัวหน้าฝ่ายขายจะได้สิทธิ์แจกงานในฝ่าย RD ไปด้วยโดยไม่มีใครสั่ง
   ⚠️ แอดมินผ่านทาง `isSuperuser` ที่ผู้เรียก ไม่ใช่ทางลิสต์นี้ */
export const RD_LEAD_ROLES = ['rd', 'rd_coordinator', 'rd_supervisor'];

/** แจกกลิ่นให้ผู้ปรุงได้ไหม — หัวหน้า/ผู้ประสานงานของฝ่าย RD (หรือ superuser) */
export const isRdLead = (role) => RD_LEAD_ROLES.includes(normalizeRole(role));

/* หัวหน้าของฝ่าย TS — ผู้ช่วยผู้จัดการ · ตรวจสอบงาน · เจ้าหน้าที่อาวุโส (มติ 2026-08-30:
   "Audit เหมือนหัวหน้าทุกอย่าง") · ต่างจาก `ts_planner` ตรงที่จัดทีมเจ้าหน้าที่บริการได้
   ⚠️ **ไม่ใช่ `isSuperuser`** — นั่นคือขอบเขตข้อมูลของทั้งบริษัทฝั่งขาย ไม่ใช่หัวหน้าฝ่าย */
export const SERVICE_HEAD_ROLES = ['ts_manager', 'ts_audit', 'ts_senior'];

/* ⭐ **คนที่ออกหน้างานเป็นงานประจำ** — Operation กับ Senior (มติผู้ใช้ 2026-09-02:
   *"หน้าจัดคิว โชว์รายชื่อ ตำแหน่ง operate / Senior Operate ไว้เลย"*)
   ⚠️ **แคบกว่า `canBeServiceAssignee` โดยตั้งใจ** — ตัวนั้นยอมทั้งฝ่าย TS (Planner ·
      Audit · ผู้ช่วยผู้จัดการก็ถูกมอบหมายได้ถ้าจำเป็น) ส่วนตัวนี้ตอบคนละคำถาม:
      "แถวไหนควรมีอยู่บนตารางจัดคิว **ตลอดเวลา** แม้สัปดาห์นั้นยังไม่มีนัดสักใบ"
   ⇒ ตำแหน่งอื่นยังโผล่บนตารางได้ตามปกติเมื่อมีนัดจริง แค่ไม่ถูกจองแถวไว้ล่วงหน้า
   ⚠️ `ts_senior` อยู่ใน `SERVICE_HEAD_ROLES` ด้วย — เป็นทั้งหัวหน้าและคนออกหน้างาน
      สองลิสต์นี้จึงซ้อนกันได้โดยตั้งใจ ไม่ใช่ความพลาด */
export const FIELD_CREW_ROLES = ['ts', 'ts_senior'];

/** เป็นตำแหน่งที่ออกหน้างานประจำไหม — ถามจากลิสต์กลาง ไม่ใช่เทียบ `role === 'ts'` */
export const isFieldCrewRole = (role) => FIELD_CREW_ROLES.includes(normalizeRole(role));

/** ⭐ **ส่งผลประเมินพื้นที่ให้ฝ่ายขายได้ไหม** — หัวหน้าฝ่าย TS เท่านั้น (แผน §5.4)
 *  🔴 **ไม่ใช่ `canEditService`** ซึ่ง Planner ก็ผ่าน — การกดส่งผลคือการรับรองว่า
 *    ตัวเลขแพ็คเกจกับจุดติดตั้งที่ SA จะเอาไปเสนอราคานั้นถูกต้อง เป็นการตัดสินใจ
 *    เชิงพาณิชย์ ไม่ใช่การรายงานข้อเท็จจริงหน้างาน
 *    (ช่าง Operation `ts` ไม่ผ่าน `canEditService` ตั้งแต่ 2026-08-30 — ถือ `service:work` แทน)
 *  ⚠️ แอดมินผ่าน — เก็บกวาด/แก้ให้ตอนหัวหน้าไม่อยู่
 *  ⭐ CD/CM ผ่านด้วย (SERVICE_OVERSEER_ROLES · มติ 2026-09-24 "สิทธิ์ TS manager") */
export const canSendSurveyResult = (user) => user?.role === 'admin'
  || SERVICE_HEAD_ROLES.includes(normalizeRole(user?.role))
  || isServiceOverseer(normalizeRole(user?.role));

/* ⭐ **ตำแหน่งที่กด "ออกเอกสาร" ประเมินพื้นที่ได้นอกจากหัวหน้า** — มติเจ้าของ 19/10/2026
   *"ให้ apisith planner ออกให้ด้วย"* ⇒ ทั้ง role `ts_planner` (วันนี้มีคนเดียว)
   🔴 **ลิสต์ role ไม่ใช่ cap โดยตั้งใจ** — `SERVICE_HEAD_CAPS` สืบ cap ของ Planner ทั้งชุด · `SALES_HEAD_CAPS`
     รับ cap ใหม่ของแอดมินไปเอง · AE Sup/AC Sup ผ่าน `canAnswerRequest` ทาง `isSuperuser` ⇒ cap ใหม่รั่วได้สามทาง */
export const SURVEY_REPORT_ISSUER_ROLES = ['ts_planner'];

/** ⭐ **กด "ออกเอกสาร" ประเมินพื้นที่ได้ไหม (ระดับตำแหน่ง)** — หัวหน้า (`canSendSurveyResult`) + `SURVEY_REPORT_ISSUER_ROLES`
 *  🔴 **ไม่ใช่สิทธิ์ส่งผล/ดึงผลกลับ** — สองปุ่มนั้นยังเป็นของหัวหน้าเท่านั้น (`canSendSurveyResult` ไม่เปลี่ยน · มติ 19/10)
 *  ⚠️ **ไม่ใช่ด่านจริง** — ด่านรายใบคือ `surveyDocAccess(...).issue` ซึ่งถาม `canAnswerRequest` (ฝ่ายของใบ) ซ้อนอีกชั้น
 *  ⚠️ ลายเซ็นบนกระดาษยังเป็นผู้ประเมิน + หัวหน้าที่ส่งผล (`answeredById`) — คนกดถูกจดเป็น `issuedBy` เท่านั้น */
export const canIssueSurveyReport = (user) => canSendSurveyResult(user)
  || SURVEY_REPORT_ISSUER_ROLES.includes(normalizeRole(user?.role));

/** ⭐ **เพิ่ม · แก้ · ลบ ขนาดแพ็คเกจในทะเบียน** (`/database/package-sizes` · mig 0398 · มติเจ้าของ 01/10)
 *  = คนชุดเดียวกับที่เคาะขนาดบนผลประเมิน: แอดมิน + หัวหน้าฝ่ายบริการ (+ CD/CM)
 *  🔴 **ไม่ใช่ `canEditService`** — Planner ผ่านตัวนั้น และช่าง Operation ผ่าน proxy ของ `/api/service` ด้วย `service:work`
 *    ⇒ ทุก handler ที่เขียนทะเบียนต้องถามตัวนี้เอง (ขนาดคือของที่ฝ่ายขายเอาไปตั้งราคา ไม่ใช่ข้อมูลหน้างาน)
 *  ⚠️ **อ่าน** ทะเบียนเป็นของทุกคนที่เข้าฐานข้อมูลได้ (`canViewServiceRegistry`) — ตัวนี้คุมเฉพาะการเขียน
 *  ⚠️ ผูกกับ `canSendSurveyResult` โดยตั้งใจ (ไม่ก๊อปลิสต์ role) — เพิ่มตำแหน่งหัวหน้าใหม่เมื่อไร สองสิทธิ์เดินไปด้วยกัน */
export const canManagePackageSizes = (user) => canSendSurveyResult(user);
export const ROLE_LABELS = {
  admin: 'ผู้ดูแลระบบ (Admin)',
  secretary: 'เลขานุการ (Secretary)',
  commercial_director: 'Commercial Director (CD)',
  commercial_manager: 'Commercial Manager (CM)',
  ae_supervisor: 'AE Supervisor',
  ac_supervisor: 'AC Supervisor',
  senior_ae: 'Senior AE',
  senior_ac: 'Senior AC',
  ac: 'Account Coordinate',
  ae: 'Account Executive',
  marketing: 'การตลาด (Marketing)',
  ra: 'เจ้าหน้าที่ฝ่ายกฎระเบียบและขึ้นทะเบียนผลิตภัณฑ์ (RA)',
  rd: 'วิจัยและพัฒนา (RD)',
  /* ⚠️ ป้ายคือ **ตำแหน่งบนกระดาษ FM-RD-01** ไม่ใช่คำแปลอิสระ — ตารางลายเซ็นของ PDR
     พิมพ์คำพวกนี้อยู่ · เขียนคนละคำเมื่อไร คนกรอกจะไม่รู้ว่าช่องไหนคู่กับตำแหน่งไหน */
  rd_perfumer: 'นักปรุงน้ำหอม (Perfumer)',
  rd_chemist: 'นักพัฒนาผลิตภัณฑ์ (Product Development Chemist)',
  rd_coordinator: 'ประสานงานโครงการ (Project Coordinator)',
  rd_supervisor: 'หัวหน้าฝ่ายวิจัยและพัฒนา (RD Supervisor)',
  finance: 'บัญชีและการเงิน (Finance)',
  executive: 'ผู้บริหาร (Executive)',
  viewer: 'ผู้ดูข้อมูล (Viewer)',
  pc: 'จัดซื้อ (PC)',
  pd: 'ผลิต (PD)',
  wh: 'คลังสินค้า (WH)',
  qc: 'ควบคุมคุณภาพ (QC)',
  /* ⚠️ ป้ายต้องมีครบทุก role — ดรอปดาวน์ตำแหน่งใน /users อ่านจากที่นี่ตรง ๆ
     ไม่มี fallback ⇒ role ที่ลืมใส่ป้ายจะกลายเป็นตัวเลือกว่างเปล่าให้แอดมินเลือก */
  ts: 'เจ้าหน้าที่บริการ (Operation)',
  ts_planner: 'วางแผนงานบริการ (Planner)',
  ts_senior: 'เจ้าหน้าที่บริการอาวุโส (Senior)',
  ts_audit: 'ตรวจสอบงานบริการ (Audit)',
  ts_manager: 'ผู้ช่วยผู้จัดการเทคนิคบริการ',
};

/* ── ผังตำแหน่งฝ่ายขาย (มติผู้ใช้ 2026-09-24) ─────────────────────────────────
   Commercial Director (CD) → Commercial Manager (CM) → AE Supervisor / AC Supervisor → Senior AE / Senior AC → AE / AC
   (ร่างแรกของผังเรียกชั้นบนสุดว่า CCO · ผู้ใช้เปลี่ยนเป็น Commercial Director วันเดียวกันก่อนขึ้นระบบ — mig 0383)

   ⭐ **ทุกด่านถาม "กลุ่ม" ข้างล่าง ห้ามเทียบชื่อตำแหน่งตรง ๆ** — ตอนมีสี่ตำแหน่ง โค้ดเทียบ
      `role === 'ae_supervisor'` / `'senior_ae' || 'ac'` ไว้ราว 65 ไฟล์ · เพิ่มตำแหน่งแล้วไล่เติม
      ทีละจุดคือโรคเดียวกับที่ฝ่าย RD เจอ (16 จุด คนตำแหน่งใหม่เสียสิทธิ์เงียบ ๆ ไม่มี error)
      ⇒ ด่านกันถอยหลังอยู่ที่ `salesRoleRatchet.test.mjs`
   ⚠️ **ลำดับชั้นมีผลแค่ลำดับบนจอ/ป้าย** (มติข้อ 4) — ไม่มีขั้นอนุมัติต่อชั้น เอกสารไม่ต้อง
      ผ่าน CM แล้วต่อ CD · ใครอยู่ในกลุ่มผู้อนุมัติก็อนุมัติได้เท่ากัน */
export const SALES_ROLES = ['commercial_director', 'commercial_manager', 'ae_supervisor', 'ac_supervisor', 'senior_ae', 'senior_ac', 'ae', 'ac'];

/* **ผู้มีอำนาจตัดสินของฝ่ายขาย** — ขั้น "AE Sup อนุมัติ" ของทุกเอกสาร (ใบเสนอราคา · ใบสั่งขาย ·
   FM-SA-04 · SO ย้อนหลัง · สัญญาภายนอก · ถอน/ย้อน/ออกฉบับแก้/แก้งวด) · อนุมัติข้อมูลหลัก ·
   ลงนามแทนเจ้าของดีล · ลบเอกสารที่ผูกยอดแล้ว · ตั้งค่าหมวด/มาตรฐานเอกสาร/เงื่อนไขการค้า
   🔴 **ต้องตรงกับ `public.is_sales_manager_role()` ในฐานข้อมูล** (mig 0382) — ฟังก์ชันอนุมัติ
      ในฐานเช็คตำแหน่งซ้ำอีกชั้น · สองฝั่งไม่ตรงกัน = จอให้กด แต่ฐานตอบ forbidden
      (`salesRoleSqlParity.test.mjs` คุม)
   ⚠️ AC Supervisor **ไม่อยู่** (มติข้อ 1) — เห็นทุกทีมแต่ไม่อนุมัติ */
export const SALES_MANAGER_ROLES = ['commercial_director', 'commercial_manager', 'ae_supervisor'];

/* **หัวหน้าที่เห็น/ทำงานได้ทุกทีม** — ขอบเขตข้อมูล 'all' เท่า admin (ตัวเดียวกับ `isSuperuser`)
   = ผู้มีอำนาจตัดสินทั้งหมด + AC Supervisor */
export const SALES_SUPERVISOR_ROLES = [...SALES_MANAGER_ROLES, 'ac_supervisor'];

// Roles that operate inside a team (at least one team is required for them).
export const TEAM_ROLES = ['senior_ae', 'senior_ac', 'ac', 'ae'];

/* ตำแหน่งที่เห็น/แก้ **ระดับทีม** (ต่างจาก AE ที่แก้ได้เฉพาะของตัวเอง) */
export const TEAM_SCOPE_ROLES = ['senior_ae', 'senior_ac', 'ac'];

/* **หัวหน้าทีม** — ลบใบสั่ง/โครงการในทีม · KPI งานของทีม · ดูงานส่วนตัวของลูกทีม ·
   ดาวน์โหลดรายงานพยากรณ์ · กู้โครงการที่ถูกยกเลิก (Senior AC = AC + สิทธิ์ชุดนี้ · มติข้อ 2) */
export const TEAM_LEAD_ROLES = ['senior_ae', 'senior_ac'];

/* **สายผู้ประสาน (AC)** — ออกเอกสาร FM-SA-04 · ช่อง "AC ผู้ดูแล"/ผู้จัดทำของโครงการ
   ⚠️ ไม่ถือดีลและไม่เป็นเจ้าของเป้า — สายนั้นคือ `DEAL_HOLDER_ROLES` (ae · senior_ae) */
export const AC_TRACK_ROLES = ['ac', 'senior_ac', 'ac_supervisor'];

/* **ผู้ถือดีล/ลีด/เป้า** (มติผู้ใช้ 2026-08-08: ดีลเป็นหน้าที่ความรับผิดชอบของ AE / Senior AE
   เท่านั้น) — ผู้ประสาน (สาย AC) กับผู้กำกับ (Supervisor ขึ้นไป) แก้ดีลได้แต่ **ถือ** ไม่ได้
   ⚠️ ย้ายมาจาก lib/sales/dealOwner.js (ยังส่งออกซ้ำที่นั่น) ให้ด่านใน lib นี้ถามได้โดยไม่วน import */
export const DEAL_HOLDER_ROLES = ['ae', 'senior_ae'];

/* **ผู้กำกับงานบริการ** — สิทธิ์หัวหน้าฝ่าย TS ในโมดูลบริการ โดยไม่ต้องอยู่ฝ่าย TS
   (มติผู้ใช้ 2026-09-24: CD/CM = AE Sup + MKT + TS manager)
   ⚠️ ได้แค่ด่าน "คนในโมดูล" + จัดทีมของฝ่าย TS + ส่งผลประเมินพื้นที่ — **ไม่ใช่ช่างหน้างาน**
      (`canWorkOwnVisit` / `canBeServiceAssignee` ยังเป็นของฝ่าย TS เท่านั้น) */
export const SERVICE_OVERSEER_ROLES = ['commercial_director', 'commercial_manager'];

/* **ผู้รับกระดิ่งของขั้น AE Supervisor** — ลีดใหม่รอคัดกรอง · ลีดเด้งกลับคิวกลาง ·
   FM-SA-04 รอ AE Sup อนุมัติ
   ⭐ มติผู้ใช้ 2026-09-24 ข้อ 6: CD/CM อนุมัติ/คัดกรองได้ แต่ **ไม่รับกระดิ่ง** (เข้าไปดูคิวเอง)
   ⚠️ แคบกว่า SALES_MANAGER_ROLES โดยตั้งใจ — วันไหนไม่มีบัญชี AE Sup ที่เปิดอยู่เลย กระดิ่งเหล่านี้
      ไม่มีคนรับ (คิวคัดกรองลีดถอยไปหา admin ให้ที่ leadNotify.js) */
export const SALES_BELL_ROLES = ['ae_supervisor'];

/* **ตำแหน่งฝ่ายขายที่ถือสิทธิ์ของ MKT** (มติผู้ใช้ 2026-09-24: CD/CM = AE Sup + MKT + TS manager) —
   สิทธิ์ของ MKT ส่วนใหญ่ AE Sup มีอยู่แล้ว (เห็น/กรอก/แก้/ลบลีด ผ่าน isSuperuser) · ที่เหลือข้อเดียวคือ
   ดาวน์โหลด Excel รายงานลีด (`canExportLeadReport` · มีชื่อ/เบอร์ลูกค้า — มติ 2026-08-27 เปิดเฉพาะ MKT + admin)
   ⚠️ คนละเรื่องกับ SERVICE_OVERSEER_ROLES แม้วันนี้สมาชิกตรงกัน — ห้ามยุบรวม */
export const MARKETING_OVERSEER_ROLES = ['commercial_director', 'commercial_manager'];

export const isSalesRole = (role) => SALES_ROLES.includes(role);
export const isTeamLead = (role) => TEAM_LEAD_ROLES.includes(role);
export const hasTeamScope = (role) => TEAM_SCOPE_ROLES.includes(role);
export const isAcTrack = (role) => AC_TRACK_ROLES.includes(role);
export const isDealHolder = (role) => DEAL_HOLDER_ROLES.includes(role);
export const isServiceOverseer = (role) => SERVICE_OVERSEER_ROLES.includes(role);

// ── ผู้ใช้อยู่ได้หลายทีม ───────────────────────────────────────────────
// มติผู้ใช้ 2026-08-11: "ฝ่ายขาย Account Executive อยู่ ODM กับ Service" — คนขาย
// คนเดียวดูแลงานสองสายพร้อมกันเป็นเรื่องปกติ ของเดิมผูก 1 คน = 1 ทีมตายตัว
// คนแบบนี้จึงต้องเปิดบัญชีซ้ำหรือถูกตัดไม่ให้เห็นงานอีกทีมไปเลย
//
// รูปเดียวกับฝั่งเรคคอร์ด (customers.teams[] — migration 0037):
//   app_metadata.team   = **ทีมหลัก** — ใช้ตอน stamp เจ้าของงานที่สร้างใหม่
//                         (ยอดเข้าทีมไหน / KPI / เป้า) — ค่าเดี่ยวเสมอ
//   app_metadata.teams  = **ทุกทีมที่สังกัด** — ใช้เป็นขอบเขตการเห็น/แก้ (scope)
//                         รวมทีมหลักอยู่ในนี้ด้วย
//
// ⚠️ อย่าเอา userTeams() ไปใช้ตอน "เขียนทีมลงเรคคอร์ดใหม่" — ตรงนั้นต้องเป็น
//    ทีมเดียว (user.team) ไม่งั้นยอดจะเข้าสองทีมพร้อมกันแล้วเป้ารวมบวกเกินจริง
//
// รับได้ทั้ง user object และค่าทีมดิบ (string | array) เพราะบางด่านเก่ารับ
// `team` มาเป็นพารามิเตอร์ตรง ๆ (เช่น canAccessSahamit)
export function userTeams(userOrTeams) {
  const source = userOrTeams && typeof userOrTeams === 'object' && !Array.isArray(userOrTeams)
    ? (Array.isArray(userOrTeams.teams) && userOrTeams.teams.length ? userOrTeams.teams : userOrTeams.team)
    : userOrTeams;
  if (Array.isArray(source)) return [...new Set(source.filter(Boolean))];
  return source ? [source] : [];
}

// ทีมหลัก (attribution) — ทีมที่ยอด/เจ้าของงานที่สร้างใหม่จะถูกบันทึกเข้า
export function primaryTeam(user) {
  return user?.team || userTeams(user)[0] || null;
}

// ทุกทีมที่คนนี้สังกัด เรียงทีมหลักขึ้นก่อน — ใช้กับ "ป้ายทีมข้างชื่อคน" เท่านั้น
// (มติเจ้าของ 30/11/2026: คนหลายทีมต้องเห็นครบทุกทีมทั้งระบบ ไม่ใช่แค่ทีมหลัก)
// ⚠️ ด่านสิทธิ์ใช้ hasTeam/inScope · ทีมของงานใหม่ใช้ attributionTeam · ตัวนี้เป็นแค่ลำดับการโชว์
export function userTeamsPrimaryFirst(user) {
  const all = userTeams(user);
  const main = primaryTeam(user);
  return main ? [main, ...all.filter((t) => t !== main)] : all;
}

// ผู้ใช้คนนี้อยู่ในทีมนั้นไหม — `team` รับได้ทั้งทีมเดียวและอาร์เรย์
// (ปลายทางบางที่ก็เป็นคนที่อยู่หลายทีมเหมือนกัน เช่น "ทีมของคนที่รับผิดชอบงาน")
export function hasTeam(user, team) {
  return shareTeam(user, userTeams(team));
}

// ทีมของผู้ใช้ตัดกับทีมชุดนี้ไหม (ว่าง = ไม่ตัดกัน)
function shareTeam(user, teams) {
  if (!teams.length) return false;
  return userTeams(user).some((t) => teams.includes(t));
}

// ── ทีมที่จะ stamp ลงแถวใหม่ (attribution) ────────────────────────────
// คนอยู่หลายทีมเปิดงานให้ทีมไหนก็ได้ที่ตัวเองสังกัด (มติผู้ใช้ 2026-08-11 รอบสอง) —
// ก่อนหน้านี้บังคับเป็นทีมหลักเสมอ ⇒ ดีลที่ AE เปิดให้งานฝั่ง Services ไปโผล่ในยอด
// ODM ทั้งใบ ตัวเลขทีมกับงานจริงจึงเล่าคนละเรื่อง
//
// ⚠️ ตัวเดียวที่ทุก route ใช้ — **ห้าม** route ไหนอ่าน `body.team` ไปใช้ตรง ๆ
// เพราะนั่นคือช่องให้ยิง API ตรงแล้วโยนงานเข้าทีมที่ตัวเองไม่ได้อยู่
//   • ไม่ส่งมา / ส่งทีมที่ไม่ได้สังกัด → ถอยเป็นทีมหลัก (ไม่ใช่ปฏิเสธทั้งคำขอ —
//     ผู้เรียกสายเก่าที่ไม่รู้จักช่องนี้ต้องยังทำงานได้เหมือนเดิม)
//   • `who` = คนที่งานจะถูกยกให้ ซึ่ง**ไม่จำเป็นต้องเป็นคนกด** (ดีล: เจ้าของคือ AE
//     ที่ถูกเลือก ไม่ใช่ AC ที่กดสร้าง)
export function attributionTeam(who, requested) {
  return hasTeam(who, requested) ? requested : primaryTeam(who);
}

// สังกัดทีมที่จะเขียนลง app_metadata — ตัวเดียวที่ทั้ง API สร้าง/แก้ และฟอร์มใช้
// (กันฝั่งใดฝั่งหนึ่งคิดกติกาเอง แล้ว "ทีมหลัก" ของสองฝั่งไม่ตรงกัน)
//   • ตำแหน่งที่ไม่ผูกทีม → ไม่มีทีมเลย
//   • เรียงตาม `validCodes` เสมอ ให้ลำดับบนหน้าจอคงที่ไม่ว่าติ๊กเรียงยังไง
//   • ทีมหลักต้องเป็นหนึ่งในทีมที่สังกัด ถ้าไม่ใช่ก็ถอยไปตัวแรก — ค่าที่ค้างจาก
//     ตอนติ๊กทีมออกจะได้ไม่กลายเป็นทีมหลักที่ตัวเองไม่ได้อยู่
//
// ⭐ **`validCodes` มาจากทะเบียนสด** (มติผู้ใช้ 2026-09-07 ปลดล็อกทีมขายใหม่) —
//   ฝั่งเซิร์ฟเวอร์ส่ง `loadSalesTeamCodes()` เข้ามา · ไม่ส่ง = ถอยไปใช้สามทีมที่ seed
//   มาแต่แรก ซึ่งถูกต้องสำหรับฝั่งจอที่ไม่มีทะเบียนในมือ แต่ **ผิดสำหรับทางเขียน**
//
// ⚠️ **คืน `dropped` มาด้วย ห้ามทิ้งเงียบ** — ของเดิม `.filter()` ทิ้งรหัสที่ไม่รู้จัก
//   แล้วคืน `teams: []` ⇒ บัญชีถูกสร้าง/แก้สำเร็จ 201 โดยไม่มีทีม แล้วเจ้าตัวเปิดระบบมา
//   เจอจอว่างทุกหน้าโดยไม่มี error · ผู้เรียกต้องเช็ค `dropped` แล้วตีกลับให้ดัง
export function resolveTeamAssignment(role, { team, teams } = {}, { validCodes = TEAMS } = {}) {
  if (!TEAM_ROLES.includes(role)) return { team: null, teams: [], dropped: [] };
  const picked = userTeams(teams).length ? userTeams(teams) : userTeams(team);
  const order = Array.isArray(validCodes) && validCodes.length ? validCodes : TEAMS;
  const valid = order.filter((t) => picked.includes(t));
  const dropped = picked.filter((t) => !order.includes(t));
  return { team: valid.includes(team) ? team : (valid[0] || null), teams: valid, dropped };
}

/* ทีมที่จะเขียนตอน **แก้บัญชีเดิม** — ต่างจาก `resolveTeamAssignment` ตรงที่รู้ว่า
   "ไม่ส่งมา" กับ "ส่งมาว่าง" คนละความหมาย

   ⭐ ตั้งแต่หน้าผู้ใช้ถอดช่องทีมออก (มติ 2026-09-06) คำขอแก้บัญชี **ไม่มีทีมติดมา
   อีกเลย** — ถ้าอ่าน `body.team` ตรง ๆ ทุกการแก้ชื่อ/เบอร์/สิทธิ์เสริมจะล้างทีมของ
   คนนั้นทิ้ง แล้วเขาจะมองไม่เห็นข้อมูลอะไรเลยโดยไม่มี error ให้ใครสังเกต

   ⚠️ **ยังต้องล้างเมื่อ role ใหม่ไม่ผูกทีม** — `resolveTeamAssignment` คืน
   `{team:null, teams:[]}` ให้เองไม่ว่าจะรับค่าเดิมมาหรือไม่ (ย้าย AE ไป viewer
   แล้วขอบเขตต้องหลุดจริง ไม่ใช่ค้างอยู่เงียบ ๆ)
   ⚠️ ส่ง `teams: []` มาเอง = ตั้งใจถอดออกจากทุกทีม ต่างจากไม่ส่งมาเลย */
export function resolveTeamUpdate(role, body = {}, existingMeta = {}, options = {}) {
  const given = body.team !== undefined || body.teams !== undefined;
  return resolveTeamAssignment(role, given
    ? { team: body.team || null, teams: body.teams }
    : { team: existingMeta.team || null, teams: existingMeta.teams }, options);
}

// Sales operational base (no delete, no RA). Shared by ae / ac.
// PM (project management) is a SALES-only tool — every sales role views+edits it
// (row-level team scope still applies via editScope); RA has no PM access.
const SALES_OPS = [
  'customers:view', 'customers:edit',
  'products:view', 'products:edit',
  'sales:act',
  'pm:view', 'pm:edit',
  'salesplan:view', 'salesplan:edit',
  // ลีด (เฟส C): ทุก sales role ทำงานคิวลีดได้ (คัดกรอง/กระจาย/ติดต่อ — row-level
  // ตาม role บังคับใน handler); role marketing ถือ cap นี้ตัวเดียว (กรอกลีดอย่างเดียว)
  'salesplan:lead',
  // SAHAMIT module — granted to every sales role; team===KA narrows actual access.
  'sahamit:view', 'sahamit:edit',
  // ระบบขอราคาผลิต: ฝ่ายขายเป็นคนเปิดใบ + ประกอบต้นทุน. ไม่มี costing:approve
  // (ราคาผลิตอนุมัติโดยผู้บริหารเท่านั้น — มติ 2026-07-22) และไม่มี costing:quote
  // (ราคา RM/PM มาจาก RD/PC ฝ่ายขายกรอกแทนไม่ได้ ไม่งั้นที่มาของราคาหายไป).
  'costing:view', 'costing:edit',
  // ตารางผลิต / ตาราง service (แผน service-production-scheduling §6):
  // ฝ่ายขายต้องตอบลูกค้าได้ว่า "ผลิตวันไหน / เจ้าหน้าที่เข้าเมื่อไหร่" จึงอ่านได้ทุกคน
  // แต่ **แก้ตารางผลิตไม่ได้** (ไม่มี production:edit) — คนวางคิวคือ PC/PD
  'production:view',
  // service:edit ถือกว้างระดับ role แล้วแคบด้วย **ทีม SV** ใน canEditService
  // (รูปเดียวกับ sahamit ที่ทุก sales role ถือ cap แล้ว team===KA เป็นตัวกั้นจริง)
  'service:view', 'service:edit',
  'history:view',
];

// Every capability in the system. Held in full only by `admin`.
const SUPERUSER_CAPS = [
  'customers:view', 'customers:edit', 'customers:delete',
  'products:view', 'products:edit', 'products:delete', 'products:margin', 'products:cost',
  // ลบกลิ่น/สูตรในทะเบียนได้ทุกสถานะ (ยังต้องไม่มีใครอ้าง) — ดู ROLE_CAPS.rd_coordinator
  'registry:delete',
  /* ⚠️ ไม่มี `sales:view` / `sales:delete` แล้ว (ถอด 27/11/2026) — ไม่เคยมีด่านไหนเช็กสองตัวนี้ แต่แท็บ
     "สิทธิ์ตามตำแหน่ง" โชว์ว่าใครถือ ⇒ ตารางบอกเกินความจริง · การเขียนใบยื่นกรมทุกเส้นใช้ `ra:approve`
     (proxy `/api/orders`) · การลบรายทีมตัดสินที่ `deleteScope` (ตำแหน่ง) ไม่ใช่ cap */
  'sales:act',
  'ra:view', 'ra:approve', 'tax:module',
  'history:view', 'audit:view',
  'users:manage', 'users:view',
  // ⭐ ตอบคำร้องของฝ่าย — admin ถือไว้ด้วยเพราะ **"admin ทำได้ทุกอย่าง"** (มติผู้ใช้
  //   2026-08-28) · ก่อนหน้านี้ไม่มี ทำให้ต้องเขียน `caps: ['requests:answer',
  //   'users:manage']` ตามเมนูฝ่าย RD/FN เพื่อให้ admin เห็นเมนู ซึ่งเป็นทางอ้อม
  //   ที่อ่านแล้วไม่รู้เรื่อง · ตัวแคบจริงยังเป็น canAnswerRequestsFor (ต้องอยู่ฝ่ายนั้น
  //   หรือเป็น superuser) เหมือนเดิม
  'requests:answer',
  'master:manage',  // edit category taxonomy (product_types) + master config
  'pm:view', 'pm:edit',
  'salesplan:view', 'salesplan:edit', 'salesplan:review', 'salesplan:target', 'salesplan:lead',
  'sahamit:view', 'sahamit:edit',
  'costing:view', 'costing:edit', 'costing:quote', 'costing:approve',
  'production:view', 'production:edit',   // ตารางผลิต — วางคิวจริงคือ PC/PD (แคบด้วยฝ่าย)
  // ตารางเข้า service — เจ้าหน้าที่ฝ่าย TS + ทีมขาย SV · `service:work` = ปิดงานของตัวเอง
  // (เจ้าหน้าที่หน้างานถือตัวนี้แทน service:edit — ดู ROLE_CAPS.ts)
  'service:view', 'service:edit', 'service:work',
  'payments:confirm',                     // คอนเฟิร์มงวดชำระ SO — ของจริงคือฝ่าย FN (แคบด้วยฝ่าย)
  'mgmt:view', 'mgmt:edit',   // งานบริหาร (Management/Executive Office) — admin + secretary only
  // จัดทีมของฝ่าย — หัวหน้าฝ่ายขายได้ตาม role · ฝ่ายอื่นได้ด้วย grant รายคน
  'team:manage',
];

// Admin-only system capabilities — account management, master taxonomy, and the
// audit log. These are what separate `admin` from `ae_supervisor`.
const ADMIN_SYSTEM_CAPS = ['users:manage', 'master:manage', 'audit:view'];

// Capabilities a sales head does NOT inherit from the full superuser set:
//   - the admin-system caps (account/master/audit management)
//   - ra:approve — tax approval is reserved for the `RA` role (admin keeps
//     it as a break-glass). ae_supervisor still has ra:view (sees tax status).
//   - products:margin — the factory cost breakdown + profit is restricted to
//     RA + admin; even the sales head sees only costPrice, not the margin split.
//   - the งานบริหาร module caps (mgmt:*) — that module is admin + secretary only,
//     the sales head has no role in it.
//   - costing:approve — ราคาผลิตอนุมัติโดยผู้บริหาร (executive) เท่านั้น มติ 2026-07-22
//     (admin คงไว้ break-glass เหมือน ra:approve)
//   - costing:quote — ราคา RM/PM เป็นคำตอบของ RD/PC หัวหน้าฝ่ายขายตอบแทนไม่ได้
const SALES_HEAD_EXCLUDED = [
  ...ADMIN_SYSTEM_CAPS, 'ra:approve', 'products:margin', 'mgmt:view', 'mgmt:edit',
  'costing:approve', 'costing:quote',
  // ⚠️ สองตัวนี้เพิ่งเติมเข้า SUPERUSER_CAPS ตอนให้ admin ถือครบทุกสิทธิ์ (2026-08-28)
  //    ต้องกันออกจากหัวหน้าฝ่ายขาย ไม่งั้น **ae_supervisor ได้ของใหม่ไปด้วยเงียบ ๆ**:
  //    `users:view` เปิดหน้า /users + /api/users ให้เขาทันที (proxy.js) ซึ่งไม่เคยเป็น
  //    สิทธิ์ของเขา · `requests:answer` เขาผ่านทาง isSuperuser อยู่แล้วจึงไม่ต้องถือ cap
  'users:view', 'requests:answer',
  // ลบกลิ่น/สูตรทุกสถานะเป็นของ RD Project Coordinator (มติผู้ใช้ 2026-09-22) — หัวหน้าฝ่ายขายไม่ได้ตาม admin
  'registry:delete',
  /* เข้าระบบภาษีสรรพสามิต (/tax) = RA + แอดมิน + ผู้ดู (มติเจ้าของ 02/11 V13) — ฝ่ายขายทุกตำแหน่งรวม AE Sup / CM / CD ไม่เข้า
     ⚠️ ไม่กันตรงนี้ = หัวหน้าฝ่ายขายได้ cap ใหม่จาก SUPERUSER_CAPS ไปเงียบ ๆ (บทเรียนเดียวกับ users:view ข้างบน) */
  'tax:module',
];

// Sales head (ae_supervisor): every remaining sales/RA-view/PM capability
// across ALL teams. Data scope stays 'all' via isSuperuser().
const SALES_HEAD_CAPS = SUPERUSER_CAPS.filter((c) => !SALES_HEAD_EXCLUDED.includes(c));

// Whole-system read-only observation: every :view cap, no writes anywhere.
// Shared by `viewer` and `executive` so the two never drift apart — executive is
// this set PLUS its costing authority (see ROLE_CAPS.executive).
const OBSERVER_CAPS = [
  'customers:view', 'products:view',
  'ra:view', 'history:view', 'tax:module',
  'pm:view', 'salesplan:view', 'sahamit:view', 'mgmt:view',
  'production:view', 'service:view',
];

const ROLE_CAPS = {
  // admin: system administrator — full capabilities, all teams (see isSuperuser).
  admin: SUPERUSER_CAPS,
  // secretary: ฝ่ายเลขานุการ — โมดูล "งานบริหาร" (mgmt) เต็มสิทธิ์,
  // ไม่มีสิทธิ์ในระบบ tax/pm/sahamit. scope = ทั้งบริษัท (gate ที่ cap พอ).
  // + products:view อ่านอย่างเดียว (มติ 2026-07-20) — แคตตาล็อกสินค้าเป็นข้อมูลกลาง
  //   ที่ต้องใช้อ้างอิง; ไม่มี products:edit → proxy บล็อกการเขียนให้เอง
  //   และไม่มี products:margin → ไม่เห็นต้นทุน/มาร์จิ้น
  secretary: ['mgmt:view', 'mgmt:edit', 'products:view'],
  // ae_supervisor: sales head — all-team data scope, but not a system admin.
  ae_supervisor: SALES_HEAD_CAPS,
  /* ⭐ CD / CM = สิทธิ์ ae_supervisor ทั้งชุด (มติผู้ใช้ 2026-09-24) — ส่วนที่เกินจาก AE Sup
     ไม่ได้มาจาก cap: Excel ลีดอยู่ที่ `canExportLeadReport` · งานหัวหน้า TS อยู่ที่ด่านฝ่าย
     (`isServiceInsider` · `canManageTeams` · `canSendSurveyResult`) — cap บริการกับ team:manage
     มีใน SALES_HEAD_CAPS อยู่แล้ว ที่เคยกั้นคือ "ต้องอยู่ฝ่าย TS"
     ⚠️ ชี้ไปที่ชุดเดียวกัน ไม่ก๊อป — วันแก้ cap ของหัวหน้าฝ่ายขาย สามตำแหน่งขยับตามกัน */
  commercial_director: SALES_HEAD_CAPS,
  commercial_manager: SALES_HEAD_CAPS,
  // team lead: same caps as AE — what makes a lead is the ROLE (isTeamLead → deleteScope 'team'),
  // not a cap. Target planning is reserved for the sales head and admin.
  senior_ae: SALES_OPS,
  /* Senior AC = AC + สิทธิ์หัวหน้าทีม (มติข้อ 2) — cap ชุดเดียวกับ Senior AE · ต่างกันที่
     ไม่ถือดีล/เป้า (DEAL_HOLDER_ROLES) ไม่ใช่ที่ cap */
  senior_ac: SALES_OPS,
  /* AC Supervisor = งานของ AC ทุกทีม (ขอบเขต 'all' ผ่าน isSuperuser) + สิทธิ์หัวหน้าทีม
     ⚠️ **ไม่ใช่ SALES_HEAD_CAPS** — ไม่ตั้งเป้า (salesplan:target/review) · ไม่ลบลูกค้า/สินค้า ·
        ไม่จัดทีม · ไม่เห็นสถานะภาษี (ra:view) — ส่วนนั้นเป็นของผู้มีอำนาจตัดสิน (มติข้อ 1) */
  ac_supervisor: SALES_OPS,
  // back-office + front-office: same capabilities, differ only by edit SCOPE
  ac: SALES_OPS,
  ae: SALES_OPS,
  // marketing (ฝ่ายการตลาด MK — เฟส C): กรอก/แก้ลีดของตัวเองเท่านั้น
  // ไม่มีสิทธิ์ดู pipeline/ลูกค้า/โครงการ/ยอดขายใด ๆ
  // + products:view อ่านอย่างเดียว (มติ 2026-07-20) — ต้องรู้ว่าบริษัทขายอะไร
  //   ตอนคุยลีด; ไม่มี products:edit / products:margin (ดู secretary)
  marketing: ['salesplan:lead', 'products:view'],
  // RA views registries + does tax approval; no edit/delete of sales data.
  // RA is the cost-margin authority (sees the factory cost breakdown + profit).
  ra: ['customers:view', 'products:view', 'products:margin', 'ra:view', 'ra:approve', 'history:view', 'tax:module'],
  // viewer: read-only observer of the WHOLE system — holds every :view capability
  // across all modules (database / tax / sales / PM / sahamit / mgmt) at 'all'-team
  // scope, but NO edit/act/delete/approve/manage. add/edit/delete is impossible
  // everywhere: the proxy's capability write-gate (apiWriteAllowed) blocks writes
  // for lack of the :edit/:act/:delete caps. Confidential factory cost/margin is
  // NOT here by default — it's grantable per-user (products:margin), same as RA.
  viewer: OBSERVER_CAPS,
  // executive: ผู้บริหาร — observer เต็มระบบเหมือน viewer + อำนาจเดียวที่เป็นของเขา
  // คนเดียว คืออนุมัติราคาผลิตในใบขอราคาผลิต. costing:view เปิดต้นทุนเต็มใบให้
  // (ข้อมูลที่ใช้ตั้งราคา) แต่ไม่มี products:margin — กำไรโรงงานเป็นระบบสรรพสามิต
  // คนละส่วนกัน (มติ 2026-07-22); ถ้าวันหน้าจำเป็นให้ grant รายคนได้ (GRANTABLE_CAPS).
  // ไม่มี :edit/:act ใด ๆ → proxy write-gate บล็อกทุกการเขียนนอกเส้นอนุมัติให้เอง.
  executive: [...OBSERVER_CAPS, 'costing:view', 'costing:approve'],
  // rd: ฝ่ายวิจัยและพัฒนา — คู่คิดหลักของฝ่ายขาย. อ่านดีล/โครงการ/ใบเสนอราคา
  // ทุกทีม (salesplan:view — scope 'all' ผ่าน salesPlanningViewScope) เพื่อเห็น
  // บริบทเต็มเวลาฝ่ายขายส่งคำร้อง + ใช้ระบบงานของฉัน (workflow tier แบบ staff)
  // ไม่มีสิทธิ์แก้ดีล/แผนโครงการ (ไม่มี salesplan:edit / pm:edit / sales:act) และ
  // ไม่เห็นต้นทุน/มาร์จิ้น (ไม่มี products:margin — grant รายคนได้ถ้าจำเป็น).
  // + costing:quote — รับเรื่อง/ตอบ **คำร้องข้ามฝ่าย** ของฝ่ายตน (mig 0173) รวมถึง
  //   ตอบราคา RM บนบรรทัดในใบขอราคาผลิต; เห็นใบผ่าน costing:view. ของฝ่ายอื่น
  //   แตะไม่ได้ (canQuoteMaterial/canQuoteCosting + การกรอง dept ใน handler).
  //
  // ⚠️ cap 'inquiries:respond' ถูกถอดออกใน mig 0174 พร้อมระบบสอบถาม — งานย้ายมา
  // อยู่ใต้ costing:quote ทั้งหมด (ฝ่ายจัดซื้อ PC ก็ใช้ cap เดียวกัน จึงได้คิวของ
  // ตัวเองในหน้า "งานของฉัน" ด้วย ซึ่งของเดิมไม่เคยให้เพราะผูกกับ role rd อย่างเดียว)
  // finance: ฝ่ายบัญชีและการเงิน (FN) — งานเดียวที่เป็นของเขาคนเดียวคือ **คอนเฟิร์มงวดชำระ**
  // ของใบสั่งขาย (mig 0245) · `salesplan:view` เพราะต้องเปิดใบมาดูก่อนคอนเฟิร์ม
  // ⚠️ **ไม่มี `salesplan:edit` และไม่มี `sales:act`** — บัญชีไม่แก้เอกสารขาย ไม่ออกใบยื่น
  // ⚠️ **ไม่มี costing:* ต่างจาก `staff`** — บัญชีไม่ใช่แหล่งราคา (เหตุผลเดียวกับที่ FN
  //    ไม่อยู่ใน COSTING_SOURCE_DEPARTMENTS) · ย้ายคน FN จาก staff มา finance แล้ว
  //    เขาจะ **เสีย** costing:view/quote ที่ไม่เคยใช้ได้จริงอยู่แล้ว (ด่านบล็อกมาตลอด)
  // `payments:confirm` ถือกว้างระดับ role แล้ว **แคบด้วยฝ่าย** ที่ canConfirmPayment เสมอ
  // ⚠️ **ไม่มี `history:view`** (มติผู้ใช้ 2026-08-13) — cap นั้นเป็นตัวเปิดโมดูล
  // "ภาษีสรรพสามิต" ทั้งโมดูล ซึ่งไม่ใช่งานของฝ่ายบัญชี · ผู้ใช้สั่งไว้ว่าบัญชีเห็นแค่
  // **ฐานข้อมูล** กับ **บริหารงานขาย** (บวกบ้านของตัวเอง และ "แจ้งปัญหาระบบ"
  // ซึ่งทุกคนที่ล็อกอินเห็นเสมอโดยกฎของระบบ)
  // ผลข้างเคียงที่ยอมรับแล้ว: ไม่เห็นสถานะทะเบียนสรรพสามิตบนหน้าสินค้า/ลูกค้า
  // (`registrationStatus` แนบมาเฉพาะคนที่ถือ history:view) — งานนั้นเป็นของฝ่าย RA
  finance: [
    'products:view', 'customers:view', 'salesplan:view',
    'requests:answer', 'payments:confirm',
    // ⭐ products:cost (มติผู้ใช้ 2026-08-28) — บัญชีเห็น **ราคาผลิตเปล่า ๆ** บนทะเบียน
    // สินค้าเท่ากับฝ่ายขาย · ตั้งใจ **ไม่ให้** products:margin: โครงสร้างต้นทุน
    // (วัตถุดิบ/ค่าแรง/ค่าส่ง) + กำไรโรงงาน ยังเป็นของ RA + admin เท่านั้น
    'products:cost',
  ],
  rd: [
    'pm:view', 'products:view', 'customers:view', 'salesplan:view',
    'costing:view', 'costing:quote',
    // ตอบคำร้องของฝ่ายตน — แยกจาก costing:quote แล้ว (R-1) แต่ให้ชุดเดิมเป๊ะ
    // เพื่อไม่ให้ใครเสียสิทธิ์ตอนแยก · ฝ่ายที่ใช้จริงถูกแคบด้วย department อีกชั้น
    'requests:answer',
  ],
  /* ── สี่ตำแหน่งของฝ่าย RD: **สิทธิ์เท่ากับ `rd` เป๊ะ ต่างแค่ป้าย** ──────────────
     มติผู้ใช้ 2026-09-01: *"ทุกตำแหน่งสิทธิ์เท่า rd เดิมไปก่อน ต่างแค่ป้าย"*
     ⚠️ **ชี้ไปที่ชุดเดียวกัน ไม่ก๊อปสี่รอบ** — ก๊อปเมื่อไร วันที่แก้ cap ของ `rd`
     ตำแหน่งที่ลืมแก้จะเดินออกจากกันเงียบ ๆ (โรคเดิมของรีโปนี้) · วันที่จะรัดสิทธิ์
     รายตำแหน่งจริง ค่อยเขียนอาเรย์ของตัวเองแทนบรรทัดนั้น ๆ ทีละตัว */
  /* ── ฝ่ายปฏิบัติการ: หนึ่งฝ่าย หนึ่ง role (มติผู้ใช้ 2026-08-28) ──────────────
     เดิมห้าฝ่ายใช้ role `staff` ตัวเดียว ⇒ ต้องถือ cap กว้าง (costing:* · production:* ·
     service:* · payments:confirm) แล้วไปแคบด้วยฝ่ายที่ helper ปลายทาง · แปลว่า **ทุก
     endpoint ใหม่ที่เผลอ gate ด้วย `can(role, cap)` ล้วน จะเปิดให้ห้าฝ่ายพร้อมกัน**
     ⇒ ตอนนี้ cap ตรงกับงานจริงของแต่ละฝ่ายตั้งแต่ชั้น role: คลังไม่มี costing:view
     ให้หลุด · QC ไม่มี production:edit ให้แก้ตาราง · เจ้าหน้าที่ไม่มี production:* เลย
     ⚠️ ด่านระดับฝ่าย (`canViewCosting` · `canEditProduction` · `canEditService`)
     **ยังอยู่ครบ** — มันกันฝ่ายขาย/admin ที่ถือ cap เดียวกันด้วยเหตุผลอื่น
     ⚠️ ทุก role ที่นี่ไม่มี `products:margin` ⇒ ไม่เห็นต้นทุน/กำไรของทะเบียนสินค้า */

  // PC = ฝ่ายจัดซื้อ — แหล่งราคา PM ของใบขอราคาผลิต + วางคิวของเข้า/ผลิต
  // (COSTING_SOURCE_DEPARTMENTS · REQUEST_ANSWER_DEPARTMENTS · PRODUCTION_PLANNER_DEPARTMENTS)
  pc: [
    'pm:view', 'products:view', 'customers:view',
    'costing:view', 'costing:quote', 'requests:answer',
    'production:view', 'production:edit',
  ],
  // PD = ฝ่ายผลิต — วางคิวไลน์ผลิตจริง · ไม่ใช่แหล่งราคา จึงไม่มี costing:*
  pd: [
    'pm:view', 'products:view', 'customers:view',
    'production:view', 'production:edit',
  ],
  // WH = ฝ่ายคลัง · QC = ฝ่ายควบคุมคุณภาพ — อยู่ในสายงานโรงงาน ต้อง **อ่าน** ตารางผลิต
  // เพื่อวางแผนงานตัวเอง (มติผู้ใช้ 2026-07-31) แต่ไม่ใช่คนวางคิว ⇒ ไม่มี production:edit
  wh: ['pm:view', 'products:view', 'customers:view', 'production:view'],
  qc: ['pm:view', 'products:view', 'customers:view', 'production:view'],
  /* ── ฝ่ายเทคนิคบริการ (TS) — ห้าตำแหน่ง สามระดับสิทธิ์ (มติผู้ใช้ 2026-08-30) ──
     **ไม่อยู่ในสายโรงงาน** จึงไม่เห็นตารางผลิตทุกตำแหน่ง (มติ 2026-07-31)

     🔴 **เจ้าหน้าที่หน้างานไม่ถือ `service:edit`** — cap นั้นเปิดทั้งโมดูลพร้อมกัน (จัดคิวให้คนอื่น ·
        แก้ทะเบียนไซต์/โซน/เครื่อง · ผูกใบสั่งขายเข้าโซน · ลบนัด) ซึ่งเกินกว่า "ปิดงานของ
        ตัวเอง" ที่ผู้ใช้สั่งไว้มาก ⇒ เจ้าหน้าที่ได้ `service:work` แทน ซึ่งเปิดเฉพาะ *งานที่ตัวเอง
        ถูกมอบหมาย* (ด่านจริงคือ `canWorkOwnVisit` ที่เทียบ assigneeId รายใบ) */
  ts: [
    'pm:view', 'products:view', 'customers:view',
    // อ่านทะเบียนได้ทั้งฝ่าย (ไซต์ · โซน · เครื่อง · ตารางของทีม) แต่แก้ไม่ได้
    'service:view', 'service:work',
    /* ⭐ **ฝ่าย TS เปิดใบสั่งขายได้ (มติผู้ใช้ 2026-08-30)** — เดิมไม่มี role ฝ่าย TS
       ตัวไหนถือ `salesplan:view` เลยสักตัว ⇒ เปิดทะเบียน SO และหน้าใบไม่ได้ทั้งหมด
       (เมนูไม่ขึ้น · เปิด URL ตรงก็โดนเด้ง · API 403)
       ⇒ มติ "SO เป็นศูนย์กลางที่ SA·FN·TS มองใบเดียวกัน" เป็นจริงไม่ได้เลย
       ⚠️ **อ่านอย่างเดียว** — ไม่มี `salesplan:edit` · TS ไม่ใช่คนแก้งานขาย
       ⚠️ เมนูที่ได้คือเอกสารร่วมสามชนิด (ใบเสนอราคา · ใบสั่งขาย · สัญญา) ทรงเดียวกับ FN
          — ดีล/โครงการ/ภาพรวมไม่ขึ้น เพราะ `worksInSalesPipeline` ตัดฝ่ายที่มีบ้าน
          ของตัวเองอยู่แล้ว
       ⚠️ **TS เห็นราคาขายและยอดของลูกค้าทุกใบ** ไม่ใช่แค่ใบบริการ — ผู้ใช้รับทราบ
          ตอนเลือก (เสนอทางเลือก "เห็นเฉพาะส่วนที่เกี่ยว" ไปแล้ว แต่เลือกแบบนี้) */
    'salesplan:view',
  ],
  /* Planner — คนจัดตารางเจ้าหน้าที่และเป็นคนรับเรื่อง/ลงคิวใบคำร้องประเมินพื้นที่
     (มติ 2026-08-30: "ลงคิว/มอบหมายเจ้าหน้าที่ได้ = Planner + หัวหน้าเท่านั้น") */
  ts_planner: [
    'pm:view', 'products:view', 'customers:view',
    'service:view', 'service:work', 'service:edit',
    // เปิดใบสั่งขายได้เหมือน role `ts` — เหตุผลเต็มอยู่ที่นั่น (มติผู้ใช้ 2026-08-30)
    // ⚠️ หัวหน้าฝ่าย (`SERVICE_HEAD_CAPS`) สืบ cap ชุดนี้ต่อ ⇒ เติมที่นี่ที่เดียวครบทั้งฝ่าย
    'salesplan:view',
    // ด่านฝ่ายอยู่ที่ canAnswerRequestsFor ซึ่งบังคับ department === 'TS' อีกชั้น
    'requests:answer',
  ],
};

/* หัวหน้าฝ่าย TS = สิทธิ์ของ Planner + **จัดทีมเจ้าหน้าที่บริการของฝ่ายตัวเอง**
   ⚠️ `team:manage` ยังแคบด้วยฝ่ายอีกชั้นใน `canManageTeams` ⇒ จัดได้เฉพาะทีมของ TS
   ⭐ ประกอบจากชุดของ Planner ไม่ใช่พิมพ์ซ้ำ — สองชุดนี้ต้องขยับตามกันเสมอ */
const SERVICE_HEAD_CAPS = [...ROLE_CAPS.ts_planner, 'team:manage'];
for (const role of SERVICE_HEAD_ROLES) ROLE_CAPS[role] = SERVICE_HEAD_CAPS;

/* ⭐ **ตำแหน่งของฝ่าย RD ใช้ cap ชุดเดียวกับ `rd`** (มติผู้ใช้ 2026-09-01: "ทุกตำแหน่ง
   สิทธิ์เท่า rd เดิมไปก่อน ต่างแค่ป้าย") — ท่าเดียวกับหัวหน้าฝ่าย TS ข้างบน
   ⚠️ **ชี้ไปที่ชุดเดียวกัน ไม่ก๊อปสี่รอบ** — วันที่แก้ cap ของ `rd` ตำแหน่งที่ลืมแก้
   จะเดินออกจากกันเงียบ ๆ · วันที่จะรัดสิทธิ์รายตำแหน่งจริง ค่อยเขียนอาเรย์ของตัวเอง
   ให้ตำแหน่งนั้นใน `ROLE_CAPS` แล้วบรรทัดนี้จะไม่ทับ (เช็ค `ROLE_CAPS[role] ||`) */
/* ⭐ **ตำแหน่งแรกที่สิทธิ์ต่างจาก `rd`** — Project Coordinator ลบกลิ่น/สูตรในทะเบียนได้ **ทุกสถานะ**
   (ผู้ใช้ 2026-09-22: *"อยากเพิ่มสิทธิ์การลบ ทะเบียนกลิ่น สูตร ให้ Project Co RD ด้วย"* · เลือก "ลบได้ทุกสถานะ
   ถ้าไม่มีใครอ้าง") — ตำแหน่งอื่นของ RD ยังลบได้แค่ร่าง/กำลังพัฒนา
   ⚠️ **ไม่ใช่บังคับลบ** — ด่านนับของที่อ้าง (คำร้อง · ราคา · สูตร · สินค้า · สายพันธุ์) ยังอยู่ครบ
   ไม่ปลดลิงก์ให้ (บังคับลบยังเป็นของ admin คนเดียว — `canForceDelete`)
   ⚠️ ประกอบจากชุดของ `rd` ไม่พิมพ์ซ้ำ — วันแก้ cap ของ `rd` ตำแหน่งนี้ขยับตาม */
ROLE_CAPS.rd_coordinator = [...ROLE_CAPS.rd, 'registry:delete'];
for (const role of RD_ROLES) ROLE_CAPS[role] = ROLE_CAPS[role] || ROLE_CAPS.rd;

// Unknown role: read-only viewer (sees registries + history, no actions).
const DEFAULT_CAPS = ['customers:view', 'products:view', 'history:view'];

// ── cap ที่ทุกคนที่ล็อกอินถือเสมอ ไม่ผูกกับ role ─────────────────────────
// ⭐ `issues:report` = แจ้งปัญหาระบบ (mig 0223) · **ทุก role รวม viewer/executive**
// เพราะคนที่เจอบั๊กบ่อยที่สุดคือคนที่สิทธิ์น้อยที่สุด — กันไว้แล้วปัญหาจะไม่ถูก
// รายงานเลย (มติ Q2)
//
// ⚠️ ประกาศที่นี่ที่เดียว **ห้ามไล่เติมลงทุกอาร์เรย์ของ ROLE_CAPS** — 12 role
// ที่ต้องเติมให้ครบด้วยมือคือที่ที่จะตกหล่นหนึ่งตัวโดยไม่มีใครรู้ (บทเรียนเดียวกับ
// ที่ทำให้ทะเบียนไฟล์แนบต้องรวมด่านไว้ที่เดียว)
//
// ⚠️ ใส่ได้เฉพาะ cap ที่ **ไม่เปิดข้อมูลของคนอื่น** — `issues:report` ผ่านเกณฑ์
// เพราะด่านจริง (canReadIssueRow) ยังคัดว่าเห็นได้เฉพาะเรื่องของตัวเอง
const UNIVERSAL_CAPS = ['issues:report'];

export function capsFor(role) {
  return [...(ROLE_CAPS[role] || DEFAULT_CAPS), ...UNIVERSAL_CAPS];
}

export function can(role, cap) {
  return capsFor(role).includes(cap);
}

// ── Per-user capability grants (app_metadata.extraCaps) ───────────────
// A user keeps their base role but an admin may GRANT a small, whitelisted set
// of extra capabilities on top — e.g. a Sales lead who must also do the ฝ่าย
// RA work while RA is short-staffed, or a Viewer/auditor who needs the
// admin-only READ surfaces (audit log, user list). Grants are additive only;
// they never remove a role's caps.
//
// SECURITY: only READ / act caps are grantable. The admin WRITE caps
// (users:manage, master:manage) are deliberately NOT grantable — a grant can
// never let someone create/edit/delete users or master taxonomy. audit:view and
// users:view are read-only windows (audit has no writes; users:view is distinct
// from users:manage, and every /api/users write is gated on users:manage — the
// role cap — in the proxy, so a users:view grant can never mutate an account).
//
// Only these caps may be granted per-user. Anything else is ignored (defense
// against a stale/tampered app_metadata array escalating privilege).
/* ⭐ `team:manage` (มติผู้ใช้ 2026-08-28 · docs/team-management-plan.md) — จัดทีม
   **ของฝ่ายตัวเอง** ได้โดยไม่ต้องรอแอดมิน · grant ได้เพราะมันแคบกว่า users:manage
   คนละชั้น: ตั้งชื่อทีม/หัวหน้า/ย้ายคนเข้าออกทีม แต่ **สร้าง/ลบบัญชี · เปลี่ยน role ·
   เปลี่ยนฝ่าย · รีเซ็ตรหัส · แก้ extraCaps ยังทำไม่ได้** (ยังเป็น users:manage เท่านั้น)
   ⚠️ ตัวจำกัดขอบเขตอยู่ที่ `canManageTeams(user, department)` ไม่ได้อยู่ที่ cap —
   ถือ cap แล้วยังจัดได้เฉพาะฝ่ายตัวเอง */
/* ⛔ `ra:approve` ไม่แจกรายคนแล้ว (แผนรื้อสรรพสามิต PR6c · มติ Q22 · ถอดจาก 4 บัญชีแล้ว 03/11 พร้อม audit) — งานอนุมัติทะเบียน/ยื่นกรม
   เป็นของตำแหน่ง `ra` กับแอดมินเท่านั้น · สิทธิ์รายคนตัวนี้เปิดแค่ปุ่มบนจอ (proxy ตรวจ role อย่างเดียว) ⇒ ปุ่มกดแล้วโดนปฏิเสธ
   · ค่าเก่าที่ค้างใน app_metadata ถูก `sanitizeExtraCaps` ทิ้งเอง */
export const GRANTABLE_CAPS = ['ra:view', 'products:margin', 'mgmt:view', 'mgmt:edit', 'audit:view', 'users:view', 'team:manage'];
export const GRANTABLE_CAP_LABELS = {
  'ra:view': 'ดูสถานะภาษีทุกทีม (RA)',
  'products:margin': 'เห็นต้นทุน/กำไรโรงงาน (ทำรายงานผู้บริหาร)',
  'mgmt:view': 'เข้าดูระบบงานบริหาร (mgmt)',
  'mgmt:edit': 'เพิ่ม/แก้ไขข้อมูลในระบบงานบริหาร (mgmt)',
  'audit:view': 'ดูบันทึกการใช้งาน (audit log) — อ่านอย่างเดียว',
  'users:view': 'ดูรายชื่อผู้ใช้ (/users) — อ่านอย่างเดียว ไม่เพิ่ม/แก้/ลบ',
  'team:manage': 'จัดทีมของฝ่ายตัวเอง (สร้าง/ปิดทีม · ย้ายคน · ตั้งหัวหน้าทีม)',
};

/* ⭐ แจก **ใหม่** ได้ไหมตอนนี้ (มติเจ้าของ 25/11/2026) — สิทธิ์ของระบบที่ปิดทั้งระบบ (CLOSED_MODULES)
   แจกเพิ่มไม่ได้ เพราะได้ไปก็ไม่มีผล (เมนู · หน้า · API ปิดหมดแล้ว) และจะค้างเป็นสิทธิ์ผีรอวันเปิดระบบ
   ⚠️ **ไม่ใช่ตัวกรองตอนอ่าน** — `sanitizeExtraCaps` ยังเก็บของเดิมไว้ ระบบเปิดกลับเมื่อไรคนที่ถืออยู่ได้คืนเอง
   ⚠️ ผู้ถามคือ `validateGrantRequest` (lib/capabilityGrants.js · ทางเดียวที่ให้สิทธิ์เสริม — งวด 2) และช่องติ๊กบนจอ
   ⚠️ ชื่อระบบ = ส่วนหน้าเครื่องหมาย `:` ของ cap (`mgmt:view` → `mgmt`) ตรงกับคีย์ใน CLOSED_MODULES */
export function grantableNow(cap) {
  return GRANTABLE_CAPS.includes(cap) && !isModuleClosed(String(cap).split(':')[0]);
}

// Keep only whitelisted, de-duplicated grants. Accepts anything, returns [].
export function sanitizeExtraCaps(extraCaps) {
  if (!Array.isArray(extraCaps)) return [];
  return [...new Set(extraCaps.filter((c) => GRANTABLE_CAPS.includes(c)))];
}

// A user's EFFECTIVE capabilities = role caps ∪ sanitized per-user grants.
// Prefer this over can(role, …) wherever a `user` object is in hand.
export function capsForUser(user) {
  const base = capsFor(user?.role);
  const extra = sanitizeExtraCaps(user?.extraCaps);
  return extra.length ? [...new Set([...base, ...extra])] : base;
}

export function canUser(user, cap) {
  return capsForUser(user).includes(cap);
}

/* ลบกลิ่น/สูตรในทะเบียนได้ทุกสถานะ (ร่าง · กำลังพัฒนา · ใช้งาน · เลิกใช้) — ยังต้องไม่มีใครอ้าง
   ⭐ ตัวเดียวที่ API · หน้ารายการ · หน้ารายละเอียด ถาม (ดู `deleteScentError` / `deleteFormulaError`) */
export function canDeleteRegistryAnyStatus(user) {
  return canUser(user, 'registry:delete');
}

// Superuser roles: 'all'-team data scope on every resource (view/edit/delete).
// This is about SCOPE, not capabilities — `admin` and `ae_supervisor` both see
// and edit every team's records, but only `admin` holds the admin-system caps
// (users:manage / master:manage / audit:view). Use `can(role, …)` to gate those.
// ⭐ ฝ่ายขาย = SALES_SUPERVISOR_ROLES (CD · CM · AE Sup · AC Sup) — ขอบเขตกับการกำกับดูแล
// 🔴 **อนุมัติ/ตัดสินเชิงพาณิชย์ห้ามถามตัวนี้** — ใช้ `isSalesManager` (AC Sup ไม่อนุมัติ)
export function isSuperuser(role) {
  return role === 'admin' || SALES_SUPERVISOR_ROLES.includes(role);
}

/** ผู้มีอำนาจตัดสินของฝ่ายขาย (admin · CD · CM · AE Sup) — ดู SALES_MANAGER_ROLES */
export function isSalesManager(role) {
  return role === 'admin' || SALES_MANAGER_ROLES.includes(role);
}

// Whole-system READ-ONLY observers: `viewer` and `executive`. They see every
// team's data (viewScope 'all') but own no operational workflow — no tasks of
// their own, nothing to pull or be assigned. Every place that used to test
// `role === 'viewer'` must use this instead, or executive silently gains an
// operational surface it should not have.
export function isReadOnlyObserver(role) {
  return role === 'viewer' || role === 'executive';
}

// ── ระบบขอราคาผลิต (Costing Request) ────────────────────────────────
// ฝ่ายที่เป็น "แหล่งราคา" ของบรรทัดในใบ — ตรงกับ costing_item_components.sourceDept
export const COSTING_SOURCE_DEPARTMENTS = ['RD', 'PC'];

// ── ระบบคำร้องข้ามฝ่าย (R-1: แยกด่านคำร้องออกจากด่านราคา) ──────────────
//
// ⭐ **คนละลิสต์กับ COSTING_SOURCE_DEPARTMENTS โดยตั้งใจ** — "ฝ่ายที่รับคำร้อง"
// กับ "ฝ่ายที่เป็นแหล่งราคา" บังเอิญเป็นชุดเดียวกันวันนี้เท่านั้น · ฝ่ายบัญชี (FN)
// ที่กำลังจะเข้ามารับคำร้องเอกสารการเงิน **ไม่ใช่แหล่งราคา** ⇒ ยัดเข้าลิสต์ข้างบน
// เพื่อให้ตอบคำร้องได้ = เปิดข้อมูลต้นทุนและราคาผลิตทั้งระบบให้ฝ่ายบัญชีไปด้วย
// ซึ่งเป็นกับดักข้อ 1 ของแผน ("ปลดด่านคือปิดที่เนื้อ ไม่ใช่เปิดที่เมนู") เป๊ะ ๆ
//
// ⚠️ ต้องตรงกับ `REQUEST_DEPTS` ใน lib/master/requestTypes.js เสมอ — มีเทสต์คุม
// (แยกลิสต์เพราะ permissions.js เป็นชั้นล่างสุด ห้าม import ทะเบียนหัวข้อกลับมา)
export const REQUEST_ANSWER_DEPARTMENTS = ['RD', 'PC', 'FN', 'TS'];

// ── คอนเฟิร์ม/ตีกลับงวดชำระของใบสั่งขาย (mig 0245) ──────────────────────
//
// ⭐ **แยกหน้าที่: ฝ่ายขายแจ้ง ฝ่ายบัญชีตัดสิน** (มติผู้ใช้ 2026-08-13 · สืบทอดมติ 2026-08-01
// *"SA ต้องกดว่าลูกค้าจ่ายแล้ว บัญชีต้องคอนเฟิร์ม"*) ⇒ คนที่แจ้งกับคนที่คอนเฟิร์มต้องคนละฝ่าย
//
// 🔴 **ห้ามใช้ `isSuperuser` ที่นี่** — `isSuperuser` รวม `ae_supervisor` ซึ่งเป็นหัวหน้า
// ฝ่ายขาย ถ้าเขาคอนเฟิร์มเงินเข้าได้เอง ด่านนี้ก็ไม่มีความหมาย (เหตุผลเดียวกับที่
// `isSalesOrderSelfApproval` ห้ามผู้สร้างอนุมัติใบตัวเอง) · admin เท่านั้นที่ break-glass ได้
//
// ⚠️ ด่านฝ่ายยังอยู่ แม้วันนี้จะมีแค่ role `finance` ที่ถือ cap นี้ — ฝ่ายอื่นที่ได้ cap
// มาวันหน้า (หรือ grant รายคน) ต้องยังติดด่าน FN ตรงนี้
export function canConfirmPayment(user) {
  if (user?.role === 'admin') return true;
  if (!canUser(user, 'payments:confirm')) return false;
  return departmentOf(user) === 'FN';
}

// รับคำร้องของฝ่ายนี้ได้ไหม — ใช้ทั้งตอนกรองคิวและตอนกดรับเรื่อง/ตอบ
export function canAnswerRequestsFor(user, dept) {
  if (!dept || !REQUEST_ANSWER_DEPARTMENTS.includes(dept)) return false;
  if (isSuperuser(user?.role)) return true; // admin break-glass
  if (!canUser(user, 'requests:answer')) return false;
  return departmentOf(user) === dept;
}

/* คิวคำร้องของฝ่าย TS (mig 0314) — คนที่ **ตอบ** ใบประเมินพื้นที่ได้
   ⚠️ แคบกว่า `canEditService` ที่เมนูอื่นของโมดูลใช้: ทีมขาย SV ถือ `service:edit`
      ด้วย แต่ไม่ใช่คนตอบคำร้องของฝ่าย TS ⇒ ถ้าใช้ตัวเดียวกัน เขาจะเห็นเมนูคิวที่
      กดเข้าไปแล้วรับเรื่องไม่ได้สักใบ (ปุ่มหายทั้งแถบ ไม่มีอะไรบอกว่าทำไม) */
export function canAnswerServiceRequests(user) {
  return canAnswerRequestsFor(user, SERVICE_DEPARTMENT);
}

// เห็นระบบคำร้องไหม — **ด่านชั้นนอกของทุก endpoint ใต้ /api/sa/requests**
//
// ⭐ ของเดิมคือ `canViewCosting` ล้วน ซึ่งผูกคำร้องไว้กับระบบขอราคาผลิตทั้งที่เป็น
// คนละเรื่อง · เก็บ `canViewCosting` ไว้เป็นสาขาแรกเพื่อ **ไม่ให้ใครเสียสิทธิ์ที่เคยมี**
// (ฝ่ายขายถือ costing:view อยู่แล้ว จึงเปิดคำร้องได้เหมือนเดิมทุกคน)
//
// ⚠️ คำตอบของ endpoint พวกนี้ **ไม่มีค่าราคาอยู่ในนั้น** — `loadRequests` ดึงแค่
// dept_requests + items + tiers ซึ่งเก็บ "ขอราคาที่จำนวนเท่าไร" ไม่ใช่ตัวราคา
// (ราคาอยู่ใน material_price_revisions ที่อ้างผ่าน answeredRevisionId เฉย ๆ)
// ⇒ คนที่เข้ามาทางสาขาที่สองจึงไม่ได้เห็นต้นทุนอะไรเพิ่ม · เปลี่ยนตรงนี้เมื่อไร
// (เช่นเผลอ join ราคาเข้ามาใน response) ต้องกลับมาตัดที่ API ก่อน
export function canViewRequests(user) {
  if (canViewCosting(user)) return true;
  return canAnswerRequestsFor(user, departmentOf(user));
}

/* เห็นใบขอราคาผลิต (รวมต้นทุนเต็มใบ)
   ⭐ ตั้งแต่แยก role รายฝ่าย (2026-08-28) **cap คือด่านจริง** — มีเฉพาะฝ่ายขาย · RD · PC
   (เดิมต้องเขียน `if (role !== 'staff')` ทิ้งไว้ตรงนี้เพราะ PD/WH/QC/TS ถือ cap
   เดียวกันมาจาก role `staff` แล้วจะเห็นต้นทุนไปด้วย)
   ⚠️ ยังคงเป็นฟังก์ชัน ไม่ใช่ให้เรียก `canUser(user,'costing:view')` ตรง ๆ ที่ปลายทาง —
   ที่นี่คือจุดเดียวที่จะเพิ่มด่านฝ่ายกลับมาได้ ถ้าวันหน้ามี role อื่นได้ cap นี้ */
export function canViewCosting(user) {
  return canUser(user, 'costing:view');
}

// ตอบราคาบนบรรทัดของฝ่ายตน (RD = RM, PC = PM). ตัว cap อย่างเดียวไม่พอ —
// ต้องอยู่ฝ่าย RD/PC จริง; handler ยังต้องกรอง sourceDept รายบรรทัดซ้ำอีกชั้น
export function canQuoteCosting(user) {
  if (!canUser(user, 'costing:quote')) return false;
  if (isSuperuser(user?.role)) return true; // admin break-glass
  return COSTING_SOURCE_DEPARTMENTS.includes(departmentOf(user));
}

/* ── ตารางผลิต (Production Schedule) ─────────────────────────────────
   ฝ่ายที่ "วางคิวผลิตจริง" — ฝ่ายผลิต (PD) เท่านั้น (มติผู้ใช้ 2026-09-16)

   ⚠️ **PC เห็นโมดูลได้แต่ไม่ได้อยู่ในลิสต์นี้** (มติผู้ใช้ 2026-09-17 "PC เห็นได้") —
   เขาอ่านได้อย่างเดียว รูปเดียวกับ WH/QC เดิม · ไม่ใช่ทางตันแบบกลับด้าน เพราะทางตัน
   คือ "แก้ได้แต่เปิดหน้าไม่ได้" ไม่ใช่ "เปิดหน้าได้แต่แก้ไม่ได้"
   ⇒ วันไหนจะให้ PC วางคิวจริงอีกครั้ง เติม 'PC' ที่ลิสต์นี้ */
export const PRODUCTION_PLANNER_DEPARTMENTS = ['PD'];

/* ฝ่ายที่เปิดโมดูลวางแผนผลิตได้ — **PD (วางคิว) + PC (อ่าน)**
   มติผู้ใช้ 2026-09-16 แคบเหลือ PD · 2026-09-17 เติม PC กลับเข้ามาเฉพาะฝั่งอ่าน

   ⭐ เดิมกว้างถึง WH/QC และฝ่ายขายทุก role (cap `production:view` อยู่ใน
   SALES_OPS + OBSERVER_CAPS) ตามเหตุผล "ต้องตอบลูกค้าได้ว่าผลิตวันไหน"

   ⚠️ **ไม่ได้ถอด cap ออกจาก role ไหนเลย** — ตัวกั้นจริงคือ `canViewProduction`
   ข้างล่างที่แคบด้วยฝ่ายซ้ำอีกชั้น (รูปเดียวกับ `canQuoteCosting`) · วันไหนจะเปิด
   คืนให้คลัง/QC/ฝ่ายขาย เติมรหัสฝ่ายที่ลิสต์นี้ที่เดียวพอ

   ⚠️ **ไม่รวม TS** — ธุรกิจบริการเป็นคนละทีมปฏิบัติงาน ไม่ได้อยู่ในสายโรงงาน */
export const PRODUCTION_VIEWER_DEPARTMENTS = ['PC', 'PD'];

/* อ่านตารางผลิต — cap อย่างเดียวไม่พอ ต้องอยู่ฝ่าย PC/PD (หรือเป็น admin)

   ⚠️ **admin เท่านั้นที่ข้ามฝ่ายได้ ไม่ใช่ `isSuperuser`** — `isSuperuser` นับ
   หัวหน้าฝ่ายขายด้วย ซึ่งมติ 2026-09-16 ไม่ได้ให้เข้าโมดูลนี้ (รูปเดียวกับ
   `canManageTeams`) · ด่านนี้คือตัวเดียวที่การ์ดระบบ · แถบเมนู · และ API
   (`requireProduction`) ใช้ร่วมกัน ⇒ แคบที่นี่ที่เดียวแคบครบทุกทาง */
/* ── โมดูลที่ปิดแล้ว ───────────────────────────────────────────────────
   มติผู้ใช้ 2026-11-13: *"ปิด งานผลิต กับ งานบริหาร เลย เพราะไม่ได้ใช้แล้ว"*

   ⭐ ปิด **ทุกคน รวม admin** — ต่างจาก `disabled: true` ใน `config/systems.js` ซึ่งเป็น
   แค่การ์ดจางที่พิมพ์ URL ตรง ๆ ยังเข้าได้ · สวิตช์นี้คือด่านจริง:
   - ด่านของโมดูล (`canViewProduction` · `canEditProduction` · `canAccessMgmt`) ตอบ false
     ⇒ การ์ดระบบ · กลุ่มเมนู · ป้ายตัวเลขบนเมนู · API handler หายพร้อมกัน
   - `proxy.js` (`closedModulePath`) ส่งหน้าไป /home และตอบ API 404 **ทุกเมธอดรวม GET**
     — `GET /api/production/jobs?autoDraft=1` เคยสร้างงานร่างจริงแค่เพราะเปิดหน้า
   - ช่วง "ผลิต" บนรางงานของใบสั่งขายไม่ขึ้น (ไม่ชวนกดไปหน้าที่ปิดแล้ว)
   ⚠️ **ไม่ได้ลบข้อมูลหรือโค้ด** — ตาราง `production_*` / `mgmt_*` อยู่ครบ · จะเปิดคืน
   เอาคีย์ออกจากลิสต์นี้ที่เดียว (การ์ดจะกลับมาเป็น "ยังไม่เปิดใช้" ตามธง `disabled` เดิม) */
export const CLOSED_MODULES = Object.freeze(['production', 'mgmt']);

export function isModuleClosed(key) {
  return CLOSED_MODULES.includes(key);
}

/* ⛔ ปิด **การเพิ่ม** ลูกค้าและสินค้า (FG) ใหม่ในระบบนี้ (มติเจ้าของ 01/12/2026) — ทุกคน **รวม admin**
   เหตุ: ERP ของอีกทีมออกเลข AR/FG ชุดเดียวกับระบบนี้ (นับต่อจากเลขสูงสุด max+1 เหมือนกัน) ⇒ สองระบบแจกเลขชนกัน
   ⚠️ ปิดแค่ "เพิ่มแถวใหม่" — ดู/แก้/อนุมัติ/ลบ ลูกค้าและสินค้าเดิมยังทำได้ตามสิทธิ์เดิม (`customers:edit` · `products:edit`)
   ⚠️ ด่านจริงมีสองชั้น: `proxy.js` (`closedMasterCreate` · อยู่ก่อนด่าน lockdown ที่ปล่อย admin ผ่าน)
      และ handler `POST /api/customers` · `POST /api/products` (devBypass ข้าม proxy)
   ⚠️ **ไม่ปิด** สินค้า 04-003 ค่าภาษีสรรพสามิตที่ระบบสร้างเองตอนออกใบเสนอราคาภาษี (`ensureExciseChargeProduct`)
      — รหัสประกอบจากรหัส AR ของลูกค้า ไม่ใช้เลขรัน FG จึงไม่ชนกับ ERP · ปิดไปแล้วใบภาษีของลูกค้าที่ยังไม่มี 04-003 จะออกไม่ได้
   ⚠️ ไม่ได้ลบโค้ด/ข้อมูล — เปิดคืน = เอาคีย์ออกจากลิสต์นี้ที่เดียว (ปุ่ม/ฟอร์ม/handler เดิมกลับมาครบ)
   🔓 02/12/2026 เจ้าของสั่ง "เปิด สร้าง ลูกค้า สินค้า ใน SUK ชั่วคราว" ⇒ ลิสต์ว่าง (ด่านทุกชั้นยังอยู่)
      ปิดกลับ = ใส่ `MASTER_CREATE_GATED` กลับเข้าลิสต์นี้ที่เดียว */
export const MASTER_CREATE_GATED = Object.freeze(['customers', 'products']);
export const MASTER_CREATE_CLOSED = Object.freeze([]);

export const MASTER_CREATE_CLOSED_REASON = Object.freeze({
  customers: 'ปิดการเพิ่มลูกค้าใหม่ในระบบนี้แล้ว — แก้ไขลูกค้าเดิมได้ตามปกติ',
  products: 'ปิดการเพิ่มสินค้า (FG) ใหม่ในระบบนี้แล้ว — แก้ไขสินค้าเดิมได้ตามปกติ',
});

export function isMasterCreateClosed(entity) {
  return MASTER_CREATE_CLOSED.includes(entity);
}

/** เหตุที่เพิ่มแถวใหม่ไม่ได้ (สตริงว่าง = เพิ่มได้) — ตัวเดียวที่ปุ่มบนจอและ handler ถาม */
export function masterCreateBlocker(entity) {
  return isMasterCreateClosed(entity) ? (MASTER_CREATE_CLOSED_REASON[entity] || 'ปิดการเพิ่มข้อมูลใหม่แล้ว') : '';
}

export function canViewProduction(user) {
  return !isModuleClosed('production') && productionViewRule(user); // มติ 2026-11-13 — ดู CLOSED_MODULES
}

/* กติกาฝ่าย/บทบาทของโมดูลวางแผนผลิต **ตอนเปิดใช้** — แยกจากสวิตช์ปิดเพื่อให้เทสต์ล็อก
   มติเดิม (PD/PC/admin) ไว้ ไม่หายไปพร้อมการปิด · ⚠️ ห้ามเรียกจากด่านจริง ให้เรียก
   `canViewProduction` / `canEditProduction` ซึ่งเคารพ CLOSED_MODULES */
export function productionViewRule(user) {
  if (!canUser(user, 'production:view')) return false;
  if (user?.role === 'admin') return true;
  return PRODUCTION_VIEWER_DEPARTMENTS.includes(departmentOf(user));
}

// แก้ไลน์/กำลังผลิต/คิวผลิต — ฝ่ายที่วางคิวจริงคือ PD (มติ 2026-09-16)
// ⚠️ **ด่านฝ่ายยังจำเป็น** แม้ cap จะแคบแล้ว (wh/qc ไม่มี production:edit) เพราะ
// `pc` ยังถือ production:edit อยู่ที่ชั้น role และวันหน้าถ้ามี role อื่นได้ cap นี้
//
// ⚠️⚠️ บทเรียนตรงที่ห้ามกลับไปทำซ้ำ: ห้ามกั้นด้วย pmEditScope() แทน — PC/PD มี
// pmEditScope = 'none' แปลว่า **คนที่วางคิวผลิตจริงจะเป็นกลุ่มเดียวที่แก้ไม่ได้**
// (เกิดมาแล้วกับ /api/pm/my-work ที่กั้นด้วย inquiries:respond จน PC ไม่เคยเห็นคิว
// ตัวเอง — แก้ไปใน #790)
export function canEditProduction(user) {
  return !isModuleClosed('production') && productionEditRule(user); // มติ 2026-11-13 — ดู CLOSED_MODULES
}

// กติกาตอนเปิดใช้ (ดูหมายเหตุที่ productionViewRule)
export function productionEditRule(user) {
  if (!canUser(user, 'production:edit')) return false;
  // ⚠️ `admin` ไม่ใช่ `isSuperuser` — หัวหน้าฝ่ายขายไม่อยู่ในโมดูลนี้แล้ว (มติ 2026-09-16)
  if (user?.role === 'admin') return true;
  return PRODUCTION_PLANNER_DEPARTMENTS.includes(departmentOf(user));
}

// ── ตารางเข้า service (Technic Service) ─────────────────────────────
// ฝ่ายบริการที่เข้าไซต์ + ทีมขายธุรกิจบริการที่เป็นเจ้าของสัญญา
/* ── จัดทีม (มติผู้ใช้ 2026-08-28 · docs/team-management-plan.md) ──────────
   ⭐ *"อยากย้ายการจัดทีมออกมาเป็นของแต่ละระบบ ให้ Supervisor/หัวหน้า/ผู้ช่วยตั้งเองได้
   ไม่ต้องรอแอดมิน และแยกเฉพาะฝ่ายได้ด้วย"* + *"TS ก็มีแยกทีม"*

   ⚠️ **ไม่ใช่ users:manage** — cap นั้นเปิดสร้าง/ลบบัญชี รีเซ็ตรหัส เปลี่ยน role มาด้วย
   ทั้งชุด และถูกกันไม่ให้ grant ไว้ด้วยเหตุผล SECURITY ที่เขียนกำกับข้างบน
   ⇒ ของใหม่เป็น cap แคบที่ grant รายคนได้ ("ผู้ช่วย" ที่ผู้ใช้พูดถึง)

   ⚠️ **ขอบเขตคือฝ่ายของตัวเอง** — หัวหน้าฝ่ายขายจัดทีมเจ้าหน้าที่บริการไม่ได้ และกลับกัน
   (admin ข้ามได้ตามปกติ) · ฝ่ายที่ส่งเข้ามาต้องไม่ว่าง ไม่งั้น null เทียบ null
   จะ "ตรงกัน" แล้วคนไร้ฝ่ายจัดได้ทุกฝ่าย — บั๊กรูปเดิมที่เคยเกิดกับการเทียบทีม */
export function canManageTeams(user, department = null) {
  if (!canUser(user, 'team:manage')) return false;
  /* ⚠️ **admin เท่านั้นที่ข้ามฝ่ายได้ ไม่ใช่ isSuperuser** — `isSuperuser` นับ
     `ae_supervisor` รวมอยู่ด้วย ซึ่งเป็น *หัวหน้าฝ่ายขาย ไม่ใช่คนดูแลระบบ*
     (มติเดียวกับที่ระบบแจ้งปัญหาเขียนไว้ว่าห้ามใช้ isSuperuser เป็นด่านของโมดูล)
     ⇒ หัวหน้าฝ่ายขายจัดได้เฉพาะทีมของฝ่ายขาย ไม่ใช่ทีมเจ้าหน้าที่บริการ */
  if (user?.role === 'admin') return true;
  const mine = departmentOf(user);
  const target = String(department ?? '').trim();
  if (!mine || !target) return false;
  /* ⭐ CD/CM ถือสิทธิ์หัวหน้าฝ่าย TS (มติ 2026-09-24) ⇒ จัดทีมเจ้าหน้าที่บริการได้ด้วย
     ⚠️ ข้อยกเว้นนี้ชี้ฝ่าย TS ฝ่ายเดียว — ฝ่ายอื่นยังเป็นกติกา "ฝ่ายของตัวเอง" เหมือนเดิม */
  if (target === SERVICE_DEPARTMENT && isServiceOverseer(user?.role)) return true;
  return mine === target;
}

export const SERVICE_DEPARTMENT = 'TS';
export const SERVICE_SALES_TEAM = 'SV';

// อ่านธุรกิจบริการ: ฝ่ายขายทุกตำแหน่งอ่านได้ (ต้องตอบลูกค้าได้ว่าเจ้าหน้าที่เข้าเมื่อไหร่)
// ⭐ ฝ่ายโรงงานไม่มี `service:view` ตั้งแต่ชั้น role แล้ว (มีแค่ `ts`) — เดิมต้องกั้น
// ตรงนี้เพราะ PC/PD/WH/QC/TS ใช้ role `staff` ร่วมกัน ⇒ คลัง/QC/จัดซื้อจะได้ระบบ
// ธุรกิจบริการติดมาทั้งระบบโดยไม่มีใครสังเกต
export function canViewService(user) {
  if (!canUser(user, 'service:view')) return false;
  return isServiceInsider(user);
}

/* ── โมดูลธุรกิจบริการเป็นของฝ่าย TS เท่านั้น (มติผู้ใช้ 2026-08-30) ─────────
   🔴 **"ระบบธุรกิจบริการ เข้าใช้ได้เฉพาะ TS"** — ของเดิมเปิดถึง **ทีมขาย SV** ด้วย
      (มติ 2026-07-30 ตอนที่ยังไม่มีบัญชีฝ่าย TS สักคน ทีม SV จึงเป็นคนดูแลงานบริการไปก่อน)
      · วันนี้ฝ่าย TS มีคนจริงครบทั้งห้าตำแหน่งแล้ว เหตุผลนั้นจึงหมดอายุ
   ⚠️ **แอดมินยังเข้าได้** (มติ "admin ทำได้ทุกอย่าง") แต่ **หัวหน้าฝ่ายขายไม่ได้** —
      จึงเทียบ `role === 'admin'` ตรง ๆ ไม่ใช่ `isSuperuser` ซึ่งรวม ae_supervisor ด้วย
   ⚠️ ฝ่ายขายยัง **สร้างสถานที่จากในใบคำร้อง** ได้เหมือนเดิม (ดู `canCreateServiceSite`
      และ `canPickServiceSite`) — นั่นเป็นทางของ *ใบคำร้อง* ไม่ใช่ทางของโมดูล
   ⭐ **CD/CM เข้าได้** (SERVICE_OVERSEER_ROLES · มติผู้ใช้ 2026-09-24 "สิทธิ์ TS manager") —
      ยังอยู่ฝ่าย SA · ข้อยกเว้นเป็นรายตำแหน่ง ไม่ใช่ `isSuperuser` (AE Sup/AC Sup ยังไม่ได้) */
export function isServiceInsider(user) {
  return user?.role === 'admin'
    || departmentOf(user) === SERVICE_DEPARTMENT
    || isServiceOverseer(user?.role);
}

/* ข้ามด่านลงคิวเข้าพื้นที่ (ด่าน ①–④ ของนัด) — **แอดมินคนเดียว** (มติผู้ใช้ 2026-09-23 ข้อ 4 "ข้ามด่านได้
   เฉพาะแอดมินเหมือนเดิม")
   🐞 เดิมกั้นด้วย `isSuperuser` ซึ่งได้ผลเป็นแอดมินคนเดียวเพราะ AE Sup เข้าโมดูลบริการไม่ได้ · ผังตำแหน่ง
      2026-09-24 ให้ CD/CM ผ่านด่านคนในโมดูล (SERVICE_OVERSEER_ROLES) ⇒ ถ้ายังใช้ isSuperuser สองตำแหน่งนี้
      จะข้ามด่านได้เงียบ ๆ ทั้งที่หัวหน้า TS ตัวจริงยังข้ามไม่ได้ · ตัวเดียวที่ route PATCH และโมดัลนัดถาม */
export function canOverrideServiceGate(user) {
  return user?.role === 'admin';
}

// แก้ไซต์/เครื่อง/รอบ/นัด — ฝ่าย TS (ทุกตำแหน่งที่ถือ service:edit) หรือแอดมิน
// มติผู้ใช้ 2026-07-30: เห็น/แก้งานของ **ทั้งฝ่าย** ไม่ใช่แค่นัดที่ตัวเองถูกมอบหมาย —
// เจ้าหน้าที่สลับกันไปแทนกันเป็นเรื่องปกติ ถ้าล็อกรายคนงานจะค้างทันทีที่คนลา
export function canEditService(user) {
  if (!canUser(user, 'service:edit')) return false;
  return isServiceInsider(user);
}

/* ── เจ้าหน้าที่หน้างานทำงานของ *ตัวเอง* ได้ (มติผู้ใช้ 2026-08-30) ───────────────
   ⭐ ตำแหน่ง Operation ของฝ่าย TS ถือ `service:work` ไม่ใช่ `service:edit` ⇒ อ่าน
      ทะเบียนได้ทั้งฝ่าย แต่ *เขียน* ได้เฉพาะนัดที่ตัวเองถูกมอบหมาย (กดเริ่มงาน ·
      ปิดงาน · แจ้งเข้าไม่ได้ · บันทึกผลหน้างาน)
   🔴 **เทียบรายใบเสมอ ไม่ใช่เทียบแค่ cap** — ถ้าเช็คแค่ cap เจ้าหน้าที่จะแก้ใบของเพื่อนได้
      ซึ่งพังทั้งความรับผิดชอบ (ใครไปจริง) และประวัติที่ต้องตอบลูกค้า
   ⚠️ `assistantIds` นับด้วย — งานที่ไปกันสองคนต้องปิดได้ทั้งคู่ ไม่ใช่รอหัวหน้าทีม
   ⚠️ คนที่ถือ `service:edit` อยู่แล้ว (Planner/หัวหน้า/ทีมขาย SV) ไม่ต้องผ่านตัวนี้
   ⭐ `canDoFieldWork` = "มีงานหน้างานเป็นของตัวเองไหม" ใช้ตัดสิน **เมนู/หน้าจอ**
      (เช่น "งานวันนี้") ส่วน `canWorkOwnVisit` ตัดสิน **การเขียนรายใบ** */
export function canDoFieldWork(user) {
  if (canEditService(user)) return true;
  return canUser(user, 'service:work') && departmentOf(user) === SERVICE_DEPARTMENT;
}

/* ⭐ **ใช้เปลือกของช่าง** ("งานของฉัน" · มติ 2026-09-26 จอ Operation ง่ายที่สุด) — มีงานหน้างานของตัวเอง
   **แต่** แก้ตารางทั้งฝ่ายไม่ได้ ⇒ วันนี้คือตำแหน่ง Operation (`ts`) ล้วน ๆ
   ⚠️ Senior ออกหน้างานประจำ (`FIELD_CREW_ROLES`) แต่ถือ `service:edit` ⇒ ได้เปลือกเต็มเหมือนหัวหน้า
      เช่นเดียวกับ Planner · Audit · ผู้จัดการ · แอดมิน · CD/CM
   ⚠️ ตัดสินจาก cap ไม่ใช่ `role === 'ts'` — ตำแหน่งใหม่ที่ถือแค่ `service:work` วันหน้าได้เปลือกนี้เอง
      และเป็นชุดเดียวกับที่ `visitWriteAccess` ติดธง `ownWorkOnly` (ด่านเขียนรายใบของ server) */
export function usesCrewShell(user) {
  return canDoFieldWork(user) && !canEditService(user);
}

/** ทำงานบนนัดใบนี้ได้ไหม — ใช้ตัวนี้ที่ handler ทุกจุดที่ *เขียน* นัด */
export function canWorkOwnVisit(user, visit) {
  if (!user?.id || !visit) return false;
  if (!canUser(user, 'service:work')) return false;
  if (departmentOf(user) !== SERVICE_DEPARTMENT) return false;
  const me = String(user.id);
  if (String(visit.assigneeId ?? '') === me) return true;
  const helpers = Array.isArray(visit.assistantIds) ? visit.assistantIds : [];
  return helpers.map((v) => String(v)).includes(me);
}

/* ── สร้างไซต์บริการ (มติผู้ใช้ 2026-08-29) ────────────────────────────────
   ⭐ **ฝ่ายขายสร้างไซต์ของลูกค้าที่ตัวเองเปิดดูได้** — เดิมต้องรอฝ่าย TS หรือทีม SV
      สร้างให้ ทั้งที่คนที่รู้ว่าลูกค้าจะติดตั้งที่ไหนคือคนขายที่เพิ่งคุยมา · จังหวะที่
      ต้องใช้จริงคือตอนเปิด **ใบประเมินพื้นที่** ซึ่งเลือกได้เฉพาะไซต์ที่มีอยู่แล้ว
      (มติผู้ใช้: "เปิดสิทธิ์ให้ SA สร้างไซต์ของลูกค้าตัวเองได้เลย")

   ⚠️ **แคบกว่า `canEditService` โดยตั้งใจ — และห้ามขยายตัวนั้นแทน**
      `canEditService` เปิดพร้อมกันทั้งโมดูล: นัด · รอบบริการ · เครื่อง · การผูก
      ใบสั่งขายเข้าโซน · เธรดของนัด ⇒ ขยายตัวนั้นเท่ากับให้คนขายทุกคนแก้คิวเจ้าหน้าที่ได้

   ⚠️ **สร้างอย่างเดียว ไม่ใช่แก้/ลบ** — ไซต์ที่ใช้งานแล้วมีนัด เครื่อง และสัญญาห้อยอยู่
      การแก้จึงยังเป็นของฝ่ายบริการตามเดิม (ผิดตรงไหนแจ้ง TS แก้ให้ · ถ้าวันหนึ่ง
      อยากให้แก้เองได้ ต้องคิดเรื่อง "ย้ายไซต์ข้ามลูกค้า" ให้จบก่อน)

   ⚠️ ลูกค้าที่ *เปิดดูได้* วันนี้คือ **ทุกราย** (canViewRecord คืน true ให้ customers
      ทั้งก้อน) ⇒ ด่านนี้จึงกว้างเท่าที่ผู้ใช้สั่งจริง ๆ ไม่ได้แคบกว่านั้นแบบเงียบ ๆ */
export function canCreateServiceSite(user) {
  if (canEditService(user)) return true;
  /* 🔴 **ถามจาก role ของสายขายโดยตรง ไม่ใช่จาก cap** — เคยเขียนเป็น
     `customers:view && salesplan:view` แล้วพบว่า **rd และ finance ผ่านด้วย**
     (สองฝ่ายนั้นถือ cap ทั้งคู่ไว้อ่านดีลตอนตอบคำร้อง) · viewer/executive ก็ผ่าน
     ทั้งที่เป็นสิทธิ์อ่านล้วน ⇒ cap ตอบคำถาม "เห็นอะไรได้" ไม่ได้ตอบ "เป็นใคร"
     ⭐ `TEAM_ROLES` = ตำแหน่งขายที่มีทีม (senior_ae · senior_ac · ac · ae) ซึ่งตรงกับคำว่า
     "ฝ่ายขาย" ในมติผู้ใช้เป๊ะ ๆ */
  return TEAM_ROLES.includes(user?.role);
}

/* ── อ่านใบส่งงาน (`/service/visits/[id]`) — ฝ่ายบริการ + ฝ่ายขาย (มติผู้ใช้ 2026-09-24) ─────────
   *"ใบส่งงานเปิดให้ฝ่ายขายดูได้ด้วย"* — ฝ่ายขายต้องตอบลูกค้าได้ว่าเข้าไปทำอะไร เจอปัญหาอะไร
   โดยไม่ต้องขอภาพหน้าจอจาก TS (ทะเบียนไซต์เปิดให้อ่านแล้ว 24/09 แต่ลิงก์ใบส่งงานยังตัน)
   ⚠️ **อ่านอย่างเดียว ใบเดียว** — ไม่ใช่ทางเข้าโมดูลบริการ: คิว · ปฏิทิน · ปิดงาน ยังเป็นของ TS
      (ด่านเขียนของนัดยังเป็น `canEditService` / `canWorkOwnVisit` เหมือนเดิมทุกจุด)
   ⚠️ ถาม **กลุ่ม** `isSalesRole` ไม่เทียบชื่อตำแหน่ง (ratchet ของผังตำแหน่งฝ่ายขาย) */
export function canViewVisitReport(user) {
  return canViewService(user) || isSalesRole(user?.role);
}

/* อ่านทะเบียนไซต์/พื้นที่ **เพื่อผูกกับใบคำร้อง** — คนละคำถามกับ "เข้าโมดูลได้ไหม"
   🔴 ฝ่ายขายไม่ได้เข้าโมดูลธุรกิจบริการแล้ว (มติ 2026-08-30) แต่ฟอร์มใบประเมินพื้นที่
      ต้องกางรายการไซต์ของลูกค้าให้เขาเลือก และต้องอ่านพื้นที่เดิมของไซต์นั้นมาให้ติ๊ก
      ⇒ ถ้าปิดทางอ่านนี้ไปด้วย ฟอร์มจะว่างเปล่าโดยไม่มีข้อความบอกว่าทำไม
   ⚠️ **อ่านอย่างเดียว** — การ *แก้* ทะเบียนยังเป็นของฝ่าย TS (`canEditService`) */
export function canPickServiceSite(user) {
  return canViewService(user) || canCreateServiceSite(user);
}

/* ── อ่านทะเบียนไซต์/โซน/เครื่อง = ข้อมูลหลักของทุกฝ่าย (มติผู้ใช้ 2026-09-17) ─────
   ⭐ **ทะเบียนย้ายบ้านไป `/database` แล้ว** — กฎสามชั้นข้อ 3: ข้อมูลหลักที่ทุกฝ่ายใช้ร่วม
      อยู่ฐานข้อมูล ไม่ว่าใครผลิต (ทรงเดียวกับทะเบียนกลิ่น/สูตรที่ RD ผลิตแต่ทุกคนเปิดอ่านได้)
      ⇒ ฝ่ายขายต้องตอบลูกค้าได้ว่า "ตอนนี้มีเครื่องกี่เครื่อง ตั้งอยู่ที่ไหนบ้าง" โดยไม่ต้องถาม TS
   🔴 **กว้างเท่าทะเบียนสินค้า/ลูกค้าโดยตั้งใจ** — `products:view` อยู่ใน DEFAULT_CAPS
      (แทบทุกคนถือ) ซึ่งคือสิ่งที่ผู้ใช้สั่ง · ทะเบียนนี้ไม่มีราคาทุนเหมือนทะเบียนวัสดุ
      จึงไม่มีอะไรรั่วจากการเปิดกว้าง
   ⚠️ **อ่านอย่างเดียว** — แก้ทะเบียนยังเป็น `canEditService` (TS + แอดมิน) เหมือนเดิมทุกจุด
      และ **ห้ามเอาตัวนี้ไปใช้กับคิวงาน/นัด/รอบบริการ** ซึ่งเป็นงานของฝ่าย ไม่ใช่ข้อมูลหลัก
      (`requireService` ตัวเดิมยังคุมเส้นพวกนั้นอยู่) */
export function canViewServiceRegistry(user) {
  /* 🪤 ต้องกว้างกว่า `canPickServiceSite` เสมอ — เส้นที่ฟอร์มใบประเมินพื้นที่ใช้ถูกเปลี่ยนมาใช้
     ด่านนี้แทน · ถ้าตัวนี้แคบกว่าเมื่อไร ฟอร์มนั้นจะกางรายการไซต์ไม่ได้อีก (อาการเดิมที่
     `forRequestForm` เกิดมาเพื่อแก้) */
  if (canPickServiceSite(user)) return true;
  return canUser(user, 'products:view') || canUser(user, 'customers:view');
}


// นำเข้าข้อมูลเก่าเป็นก้อน (F-8) — **แคบกว่าการแก้รายใบ**
// เขียนทีเดียวหลายร้อยแถวและไม่มีปุ่ม undo (ระบบไม่มีถังขยะ — กู้ได้จาก audit_logs
// เท่านั้น) ⇒ ให้เฉพาะระดับหัวหน้าขึ้นไปที่ทำงานบริการอยู่จริง
//
// ⚠️ **คูณกับ canEditService ไม่ได้แคบ ae_supervisor เลย** — canEditService คืน true
//    ให้ isSuperuser ตั้งแต่บรรทัดแรก ⇒ ต้องถามฝ่าย/ทีมของตัวเองซ้ำที่นี่
//    ไม่งั้นหัวหน้าสายขายที่ไม่เกี่ยวกับงานบริการเลย เขียนทะเบียนไซต์ทั้งก้อนได้
export function canImportServiceData(user) {
  /* ⚠️ ตั้งแต่โมดูลเป็นของฝ่าย TS เท่านั้น (มติ 2026-08-30) `canEditService` เหลือ
     **แอดมิน + ฝ่าย TS** อยู่แล้ว ⇒ ด่านนี้เหลือหน้าที่เดียวคือ "นำเข้าเป็นก้อน
     แคบกว่าการแก้รายใบ" — เขียนทีเดียวหลายร้อยแถวและย้อนกลับไม่ได้
     🔴 เจ้าหน้าที่ฝ่าย TS ทุกตำแหน่ง **รวมหัวหน้า** ก็นำเข้าไม่ได้ — เหลือแอดมินคนเดียว */
  if (!canEditService(user)) return false;
  return user?.role === 'admin';
}

/* คนที่ "ถูกมอบหมายให้เข้าไซต์" ได้ — **ฝ่ายบริการ TS เท่านั้น** (มติ 2026-08-30)

   🐞 บั๊กจริงบน prod (2026-07-31): ของเดิมกรองเฉพาะฝ่าย TS แต่ **ยังไม่มีบัญชีฝ่าย TS
   สักคน** → dropdown "ผู้รับผิดชอบ" ว่างเปล่า → ทุกนัดถูกบันทึกด้วย assigneeId = null
   → เมนูงานของฉันว่างตลอดกาล ⇒ ตอนนั้นจึงเปิดทีมขาย SV เป็นทางสำรอง
   ⭐ วันนี้ฝ่ายมีคนจริงครบห้าตำแหน่งแล้ว ทางสำรองนั้นถูกปิด — คนขายไม่ควรถูกมอบหมาย
   ให้ขับรถเข้าไซต์ และเขาไม่เห็นโมดูลนี้อีกแล้วด้วย */
export function canBeServiceAssignee(user) {
  /* ⚠️ **ฝ่าย TS เท่านั้น** (มติ 2026-08-30) — เดิมมีสาขาทีมขาย SV เป็นทางสำรอง
     เพราะตอนนั้นยังไม่มีบัญชีฝ่าย TS สักคน ดรอปดาวน์เลือกผู้รับผิดชอบจึงว่างเปล่า ·
     ตอนนี้ฝ่ายมีคนจริงแล้ว ทางสำรองนั้นกลายเป็นช่องที่ทำให้คนขายถูกมอบหมายให้เข้าไซต์ */
  return departmentOf(user) === SERVICE_DEPARTMENT;
}

// อนุมัติราคาผลิต — ผู้บริหาร (executive) เท่านั้น + admin break-glass.
// คนเดียวจบ ไม่มีอนุมัติซ้อน (มติ 2026-07-22)
export function canApproveCosting(user) {
  return canUser(user, 'costing:approve');
}

// ── Master-data approval authority ────────────────────────────────────
// Org rule: AE / AC / Senior AE สร้างลูกค้า/สินค้าได้ แต่ของใหม่ค้างเป็น 'pending'
// จนกว่า AE Supervisor จะอนุมัติ. ผู้อนุมัติ auto-approve ของที่ตัวเองสร้าง
// (เป็นผู้มีอำนาจอนุมัติอยู่แล้ว).
//   ae_supervisor  — อนุมัติได้ทุกทีม (sales head) = ผู้อนุมัติตัวจริงเพียงคนเดียว
//   admin          — บัญชี sysadmin แยก เก็บไว้ break-glass (ดู [[admin-account-separation]])
//
// เดิม senior_ae อนุมัติของทีมตัวเองได้ — ตัดออกตามมติผู้ใช้ 2026-07-17: การอนุมัติ
// ข้อมูลหลักรวมศูนย์ที่ AE Supervisor คนเดียว. ผลพลอยได้คือ Senior AE ที่สร้าง
// ลูกค้า/สินค้าเองจะไม่ auto-approve อีก ต้องรอ Supervisor เหมือน AE/AC
// ⭐ ผังตำแหน่งใหม่ (มติผู้ใช้ 2026-09-24): ผู้อนุมัติ = ผู้มีอำนาจตัดสินของฝ่ายขาย
// (CD · CM · AE Sup) — **ไม่ใช่ isSuperuser** ซึ่งรวม AC Supervisor ที่ไม่อนุมัติ (มติข้อ 1)
export function canApproveMasterData(role) {
  return isSalesManager(role);
}

// ── แก้รหัสลูกค้าที่ระบบออกให้ (AR-AAAA) ──────────────────────────────────
// ⭐ มติผู้ใช้ 2026-08-24: **admin แก้เลข AR ได้ทุกใบ** ไม่ว่ารหัสนั้นจะเป็นรูปแบบที่
// ระบบออกให้เอง (AR-AAAA, สวิตช์ "ระบบใหม่") หรือรูปแบบเดิมที่กรอกมือ (AR-AAA) —
// ของจริงคือทะเบียนที่ยกมาจากระบบเก่ามีเลขผิดอยู่จริง และเดิมซ่อมได้เฉพาะรหัสกรอกมือ
// (ดู `docs/master-code-scheme.md` §4) ⇒ ใบที่ระบบออกเลขให้ผิด ไม่มีทางแก้เลย
// นอกจากลบทิ้งสร้างใหม่ ซึ่งทำให้ทั้งเส้นดีล/ใบเสนอราคาที่ผูก `customerId` ไว้หลุดตาม
//
// 🔴 **ห้ามใช้ `isSuperuser` ที่นี่** — ตัวนั้นรวม `ae_supervisor` ซึ่งเป็นหัวหน้าฝ่ายขาย
// ที่ทำงานกับทะเบียนนี้ทุกวัน · นี่คือ break-glass ซ่อมข้อมูล ไม่ใช่ปุ่มของงานประจำวัน
// (รหัสที่แก้ไปแล้วเรียกคืนไม่ได้: เลขเดิมไม่กลับเข้ากองเลขคืน และเอกสารที่พิมพ์รหัส
// เดิมไปแล้วก็ไม่ตามมาแก้ให้ — เหตุผลเต็ม ๆ อยู่ที่ PATCH /api/customers/[id])
export function canEditIssuedMasterCode(role) {
  return role === 'admin';
}

// Product-category taxonomy is business master data owned by the Sales head.
// Keep this separate from `master:manage`: that capability also controls
// system-level configuration (for example holidays) and remains admin-only
// until the final permission-redesign phase.
// "Sales head" = ผู้มีอำนาจตัดสินของฝ่ายขาย (CD · CM · AE Sup — SALES_MANAGER_ROLES)
export function canManageProductCategories(role) {
  return isSalesManager(role);
}

// Controlled document identity is business-owned by the Sales head, while the
// admin account remains the break-glass authority. Keep this separate from
// `master:manage`: granting that capability would also expose system-only
// configuration such as Company Data and Workflow Template management.
export function canManageDocumentStandards(role) {
  return isSalesManager(role);
}

// Commercial terms are business-owned by the Sales head. Keep this separate
// from system-wide `master:manage` until the permission redesign in Phase 8–9.
export function canManageCommercialPresets(role) {
  return isSalesManager(role);
}

// ── SAHAMIT module access ─────────────────────────────────────────────
// The SAHAMIT (Planning & Sales) module is restricted to the SA · Key Account
// (KA) team, plus admin / sales-head oversight. Capability alone isn't enough —
// every sales role holds sahamit:view, so the team gate is what actually scopes
// it. Used by the /home card, the /sahamit page guard, and the API handlers
// (which additionally scope to customer สหมิตร AR-109).
//   user = { role, team }
// `team` รับได้ทั้งทีมเดียวและอาร์เรย์ (ผู้ใช้อยู่หลายทีม) — อยู่ KA ทีมใดทีมหนึ่งก็เข้าได้
export function canAccessSahamit(role, team) {
  if (isSuperuser(role)) return true;           // admin + sales head: cross-team oversight
  if (isReadOnlyObserver(role)) return true;    // viewer/executive see every module (writes still blocked by cap)
  return can(role, 'sahamit:view') && userTeams(team).includes('KA');
}

// ── งานบริหาร (Management / Executive Office) module access ────────────
// โมดูล mgmt เข้าได้เฉพาะผู้ถือ mgmt:view — admin + secretary โดย role, บวกกับ
// ผู้ใช้รายคนที่ได้รับ "สิทธิ์เสริม" mgmt:view (app_metadata.extraCaps) เช่นให้ SA
// ช่วยงานเลขาชั่วคราว. scope = ทั้งบริษัท (ไม่ผูก team) — capability อย่างเดียวคุมพอ.
// ae_supervisor ไม่ได้ mgmt caps โดย role (ถูกตัดใน SALES_HEAD_EXCLUDED) แต่ได้ถ้า
// ถูก grant. รับ user object ({ role, extraCaps }) เพื่อให้ grant มีผล.
// ใช้ที่ /home card, page guard, และ API handlers.
export function canAccessMgmt(user) {
  return !isModuleClosed('mgmt') && mgmtAccessRule(user); // มติ 2026-11-13 — ดู CLOSED_MODULES
}

// กติกาตอนเปิดใช้ (ดูหมายเหตุที่ productionViewRule)
export function mgmtAccessRule(user) {
  return canUser(user, 'mgmt:view');
}

// โมดูล "วิจัยและพัฒนา" (/rd) — บ้านของฝ่าย RD (ม-29)
//
// ⚠️ **ขึ้นกับฝ่าย ไม่ใช่ role** (ม-48) — จงใจไม่ใช้ `canAnswerRequestsFor` ตรง ๆ
// เพราะตัวนั้นให้ `isSuperuser` ผ่านหมด ซึ่งรวม **AE Supervisor** (break-glass ที่มี
// ไว้ให้ตอบแทนได้ตอนฉุกเฉิน) ⇒ หัวหน้าฝ่ายขายจะได้โมดูล R&D ทั้งที่ไม่ใช่บ้านของเขา
// สิทธิ์ไม่ได้แคบลง — เขายังกดรับเรื่องแทนได้เหมือนเดิม แค่ไม่มีเมนู
//
// ⚠️ **admin ไม่มี `requests:answer`** (ตรวจ 2026-08-08) จึงต้องแยกสาขาให้ชัด —
// เช็คแต่ cap อย่างเดียวแล้ว admin จะเห็นการ์ดระบบแต่เมนูถูกกรองทิ้งจนเหลือศูนย์
// ซึ่ง AppLayout ตีความว่า "ไม่มีกลุ่ม" แล้วแถบเมนูว่างเปล่า
//
// ⭐ **ตัวเดียวคุมทั้งการ์ดระบบและแถบเมนู** — แยกกันเมื่อไรก็เพี้ยนหากัน
export function canAccessRd(user) {
  if (user?.role === 'admin') return true;
  return departmentOf(user) === 'RD' && canUser(user, 'requests:answer');
}

// โมดูล "บัญชีและการเงิน" (/finance) — บ้านของฝ่าย FN (มติผู้ใช้ 2026-08-13)
//
// > *"อยากสร้าง Module ของบัญชีและการเงินออกมาแบบวิจัยและพัฒนา"*
//
// ⚠️ **ขึ้นกับฝ่าย ไม่ใช่ role** ด้วยเหตุผลเดียวกับ [canAccessRd] เป๊ะ ๆ — ใช้
// `isSuperuser` เมื่อไร AE Supervisor จะได้โมดูลบัญชีไปด้วย ทั้งที่ทั้งระบบวางไว้ว่า
// เขาคือ "อีกฝั่ง" ของด่านบัญชี (ดู `canConfirmPayment` ที่จงใจไม่ใช้ isSuperuser
// ด้วยเหตุผลเดียวกัน) · ให้เขาเห็นทะเบียนการชำระทั้งบริษัทเท่ากับด่านแยกหน้าที่หายไป
//
// ⚠️ `staff` ที่อยู่ฝ่าย FN ผ่านด้วย — คนฝ่ายบัญชีเดิมยังถือ role `staff` อยู่จนกว่าจะ
// ย้ายเป็น `finance` (เหตุผลเดียวกับที่ `DEPARTMENT_ROLES.FN` มีสองค่า) · ด่านที่แคบ
// กว่าคือ **คำสั่ง** ไม่ใช่การเห็นโมดูล — คอนเฟิร์มงวดยังคุมด้วย `canConfirmPayment`
//
// 🛑 ตอนเปิดใช้ **ยังไม่มีผู้ใช้คนไหนอยู่ฝ่าย FN เลยสักคน** (ตรวจ 2026-08-13 · 25 คน)
// ⇒ ระหว่างนี้มีแต่ admin ที่เห็นโมดูล ซึ่งถูกต้องแล้ว ไม่ใช่บั๊ก
export function canAccessFinance(user) {
  if (user?.role === 'admin') return true;
  return departmentOf(user) === 'FN';
}

// ── เมนูของสายงานขาย: "งานที่ฝ่ายนี้ทำ" ไม่ใช่ "ทุกอย่างที่เขาอ่านได้" ─────────
//
// มติผู้ใช้ 2026-08-13 (กฎสามชั้น · `docs/module-ownership-rules.md`) — ฝ่ายบัญชี
// **เข้ามาตรวจเอกสาร ไม่ได้ทำงานในสายขาย** ⇒ เมนูใต้ "บริหารงานขาย" ของเขาควรเหลือ
// เฉพาะเอกสารที่เขาต้องเปิดจริง (ใบเสนอราคา · ใบสั่งขาย) ไม่ใช่แดชบอร์ดยอดขาย
// ดีล โครงการ และงานของฉัน ซึ่งเป็นงานของฝ่ายขายล้วน ๆ
//
// ⚠️ **ตัดแค่เมนู ไม่ได้ตัดสิทธิ์อ่าน** — กดลิงก์จากใบไปดีล/โครงการยังเข้าได้เหมือนเดิม
// และ view scope ยังเป็น 'all' ตามที่ต้องใช้ตรวจใบ (ดู `salesPlanningViewScope`)
//
// ⚠️ **ไม่แตะ RD ซึ่งกว้างเท่ากัน** เพราะของ RD เป็น **มติที่ตัดสินไว้แล้ว**
// (`salesPlanningViewScope`: *"rd ต้องเห็นดีล/โครงการทุกทีมเพื่อมีบริบทเต็มตอนตอบ
// ข้อสอบถามจากฝ่ายขาย"*) ส่วนของ FN เป็น **ผลพลอยได้** จากการถือ `salesplan:view`
// ที่ไม่เคยมีใครตัดสิน ⇒ สองอย่างนี้ไม่เหมือนกัน อย่ายุบเป็นกฎเดียว
export function worksInSalesPipeline(user) {
  /* ⭐ **ฝ่ายที่มีบ้านของตัวเอง ไม่ทำงานในเปลือกงานขาย** (มติผู้ใช้ 2026-08-29)
     — เดิมเช็ค `!== 'FN'` ตรง ๆ ตอนฝ่ายบัญชีได้โมดูลของตัวเอง (2026-08-22) · พอฝ่าย
     R&D ขอแบบเดียวกัน การไล่เติมรหัสฝ่ายทีละตัวคือที่ที่ฝ่ายถัดไปจะตกหล่น
     ⇒ ถามจาก `homeSystemForUser` ซึ่งเป็นตัวเดียวกับที่ตัดสินว่าเปลือกไหนเป็นบ้านเขา
     ⚠️ **ตัดที่เมนู ไม่ใช่ที่ cap** — `salesplan:view` ยังอยู่ครบ ⇒ กดลิงก์จากใบคำร้อง
     ไปดีล/โครงการ/ใบสั่งขาย ยังเข้าได้เหมือนเดิม (กฎข้อ 7)
     ⚠️ admin คืน null ⇒ ยังเห็นทุกเมนูตามเดิม */
  return homeSystemForUser(user) === null;
}

// ── บ้านของผู้ใช้: ฝ่ายไหนทำงานอยู่ในเปลือกระบบไหน ────────────────────────
//
// ⭐ **เอกสารร่วมมีเจ้าของที่เก็บคนเดียว แต่มีคนทำงานกับมันหลายฝ่าย** — ใบสั่งขาย
// เก็บที่ `/sa` (กฎสามชั้น ชั้น 2 · `docs/module-ownership-rule.md`) แต่คนที่เปิดมัน
// มีทั้ง SA, FN และ RD · เดิม `systemForPathname` รู้จักแต่ URL ⇒ ทุกคนที่กดเข้าไป
// ถูกสวมเปลือก "บริหารงานขาย" เหมือนกันหมด แล้วเมนูบ้านตัวเองหายจากจอ
// (มติผู้ใช้ 2026-08-22: *"อยากให้แต่ละฝ่ายทำงานเฉพาะของโมดูลตัวเอง โดยให้ส่วน
// ข้อมูลกลางเดียวกัน"*)
//
// ⇒ เอกสารไม่ย้ายบ้าน (route เดิม · API เดิม · ด่านสิทธิ์เดิม) แต่ **เปลือกเดินตามคนดู**
//
// ⚠️ **ต้องคืนเฉพาะระบบที่คนคนนั้นเข้าได้จริง** — คืนคีย์ที่เขาไม่มีกลุ่มเมนู
// เมื่อไร `AppLayout` จะหา `currentGroup` ไม่เจอแล้วแถบเมนูว่างเปล่า ซึ่งเป็นบั๊ก
// ที่โมดูล `/rd` กับ `/finance` เคยเป็นมาแล้วทั้งคู่ ⇒ เช็คฝ่าย **คู่กับด่านของโมดูล**
// ⚠️ **admin คืน `null` โดยตั้งใจ** — ฝ่ายของ admin คือ 'AD' ไม่ใช่ RD/FN · เขาไม่ได้
// ทำงานในโมดูลใดโมดูลหนึ่ง ให้เปลือกเดินตาม URL เหมือนเดิม
export function homeSystemForUser(user) {
  const dept = departmentOf(user);
  if (dept === 'RD' && canAccessRd(user)) return 'rd';
  if (dept === 'FN' && canAccessFinance(user)) return 'finance';
  /* ⭐ ฝ่ายบริการ TS (มติผู้ใช้ 2026-08-31) — เพิ่มทีหลังเพราะ **ตกหล่นมาตั้งแต่แรก**:
     โมดูล `/service` เป็นบ้านของฝ่ายนี้ตั้งแต่ 2026-08-28 แต่ไม่เคยถูกลงทะเบียนตรงนี้
     ⇒ ไม่มีใครเห็นเพราะ TS ยังไม่มี `salesplan:view` เมนูงานขายเลยไม่ขึ้นอยู่ดี ·
     พอเปิดสิทธิ์อ่านใบสั่งขายให้ TS (มติ 2026-08-30) ช่องโหว่นี้โผล่ทันที:
     ฝ่ายที่มีบ้านของตัวเองได้เมนู ภาพรวม/ดีล/โครงการ ของงานขายมาทั้งชุด
     ⚠️ นี่คืออาการที่คอมเมนต์ของ `worksInSalesPipeline` เตือนไว้เองว่าจะเกิด
        ("การไล่เติมรหัสฝ่ายทีละตัวคือที่ที่ฝ่ายถัดไปจะตกหล่น") */
  if (dept === SERVICE_DEPARTMENT && canViewService(user)) return 'service';
  return null;
}

// ── Data scope ────────────────────────────────────────────────────────
// 'all'  = every team's records
// 'team' = only records belonging to the user's own team
// 'own'  = only records the user owns (ownerId === user id)
// 'none' = may not write at all

export function viewScope(role) {
  if (isSuperuser(role) || role === 'ra' || isReadOnlyObserver(role) || OPS_ROLES.includes(role) || isRdRole(role)) return 'all';
  return 'team'; // TEAM_ROLES (senior_ae · senior_ac · ac · ae) and unknown viewer
}

// User-aware view scope: a per-user grant of ra:view (an SA acting as RA)
// widens visibility to ALL teams, exactly like the built-in `RA` role — so a
// grantee sees every team's tax records they now have to approve. Falls back to
// the role-only viewScope for everyone else. Use this (not viewScope(role)) in
// handlers that have the full user object and cover RA-touchable resources.
export function viewScopeUser(user) {
  if (canUser(user, 'ra:view')) return 'all';
  return viewScope(user?.role);
}

export function editScope(role) {
  if (isSuperuser(role)) return 'all';
  if (hasTeamScope(role)) return 'team';
  if (role === 'ae') return 'own';
  return 'none'; // RA (acts via approval only) + viewer
}

// PM (project management) edit scope. PM is a collaborative TEAM tool, so it is
// MORE permissive than the generic editScope: every sales role — AE included —
// edits its whole team's projects/plans/timeline. This is deliberately separate
// from editScope so an AE stays 'own'-scoped on the commercial resources
// (customers / products / orders) while gaining 'team' authority over PM only.
// Row-level team scope is still enforced via inScope().
export function pmEditScope(role) {
  if (isSuperuser(role)) return 'all';
  if (TEAM_ROLES.includes(role)) return 'team';
  return 'none'; // RA / viewer; staff edits assigned tasks via the
                 // 'workflow' tier in pmTaskEditTier, not the project plan.
}

export function inPmProjectScope(user, project) {
  if (inScope(pmEditScope(user?.role), user, project)) return true;
  return can(user?.role, 'pm:edit') && !!user?.id && user.id === project?.ownerId;
}

// Delete is stricter than edit:
//   customers / products — superuser only (org rule)
//   orders / projects    — superuser (all teams) + senior_ae (own team)
//   registrations        — superuser (all) + ทุก role ฝ่ายขายในทีมตัวเอง
//     มติผู้ใช้ 2026-07-22: เกณฑ์คือ "ยังเป็นร่าง" ไม่ใช่ "ใครสร้าง" — ทะเบียนร่าง
//     คืองานที่ยังไม่เข้าระบบ (ยังไม่ส่งนิติกรรมตรวจ) ทีมจัดการกันเองได้ ไม่งั้น
//     สร้างผิดแล้วต้องรอเจ้าของ/หัวหน้ามาลบ. เหตุผลเดียวกับ pmEditScope ที่ยก AE
//     เป็นระดับทีมเพราะเป็นงานร่วม. เงื่อนไข "ลบได้เฉพาะร่าง + ไม่มีบรรทัดใบสั่ง
//     อ้างถึง" ไม่ได้อยู่ที่นี่ — บังคับที่ registrationDeleteBlock (lib/deletion).
//     NOTE: ยังห้าม fallback ไป canEditRecord — RA (ra:approve bypass) ต้อง
//     ไม่หลุดเข้ามาในเส้นทางลบ หน้าที่ RA คือตรวจอนุมัติ/ตีกลับ ไม่ใช่ลบงานฝ่ายขาย.
export function deleteScope(role, resource) {
  if (isSuperuser(role)) return 'all';
  if ((resource === 'orders' || resource === 'projects') && isTeamLead(role)) return 'team';
  if (resource === 'registrations' && TEAM_ROLES.includes(role)) return 'team';
  return 'none';
}

// role มีอำนาจลบทะเบียนสรรพสามิตในหลักการหรือไม่ (ยังไม่ดูตัวแถว) — ด่านหยาบของ
// proxy ต้องใช้ตัวนี้ ห้ามใช้ products:delete ของแคตตาล็อกสินค้า: cap นั้นมีแค่
// admin/หัวหน้าฝ่ายขาย ทำให้สาย senior_ae/ae ใน deleteScope กลายเป็นโค้ดตาย
// (ปุ่มลบโผล่แต่ยิงแล้ว 403 ทุกครั้ง). ด่านจริงราย record ยังเป็น canDeleteRecord.
export function canDeleteRegistrationRole(role) {
  return deleteScope(role, 'registrations') !== 'none';
}

// ขอบเขตแก้/ยื่นทะเบียนสรรพสามิตของฝ่ายขาย = **ทั้งทีม** ทุกตำแหน่ง (AE ด้วย) — กว้างเท่ากับลบร่าง (deleteScope ข้างบน)
// 🐞 24/12/2026: เดิมใช้ editScope ตรง ๆ ซึ่ง AE = 'own' ⇒ ทะเบียนที่ AC ทีมเดียวกันสร้าง AE เห็นปุ่ม "ยื่นให้ RA"
//    กดแล้วได้ 403 · ทั้งที่ AE คนเดียวกันลบใบนั้นได้ และแก้สินค้า/ลูกค้าของทีมได้ (มติ 2026-07-21)
// ⚠️ เฉพาะ registrations — ห้ามไปแก้ที่ editScope('ae') เพราะ orders ใช้ตัวเดียวกัน
function registrationEditScope(role) {
  return TEAM_ROLES.includes(role) ? 'team' : editScope(role);
}

// Decide if `user` (role + team + id) may act on a record with the given
// {team, ownerId}, at the required scope level. Used by API routes for
// row-level checks the proxy can't do (it doesn't see the record).
export function inScope(scope, user, record) {
  switch (scope) {
    case 'all':
      return true;
    case 'team':
      if (!userTeams(user).length) return false;
      // ทั้งสองฝั่งเป็นได้หลายทีม — ในขอบเขตเมื่อ **ทีมของคน ∩ ทีมของเรคคอร์ด**
      // ไม่ว่าง · ฝั่งเรคคอร์ด: teams[] (customers, migration 0037) ถ้าไม่มีก็ถอย
      // ไปทีมเดี่ยว (products / orders / projects) · ฝั่งคน: app_metadata.teams
      if (Array.isArray(record?.teams) && record.teams.length) return shareTeam(user, record.teams);
      return hasTeam(user, record?.team);
    case 'own':
      return !!user?.id && user.id === record?.ownerId;
    case 'none':
    default:
      return false;
  }
}

// ── Resource-aware row checks ─────────────────────────────────────────
// Combine capability scope (role) with a record's {team, ownerId}. Used by
// API route handlers. `user` = { id, role, team }.

// เอกสารภาษี (ใบยื่น orders / ทะเบียน registrations) ที่ **ไม่มีทีมเลย** = "ของกลาง"
// ทุกทีมทั้งเห็นและจัดการได้ — กฎเดียวกับตัวกรองของลิสต์ (`or(teamInClause(user),team.is.null)`)
// และกับ master data ที่ caretakerTeamsOf ถือว่า `[]` = ของกลาง
//
// **ทำไมต้องมี** — ลิสต์โชว์แถวไร้ทีมให้ทุกทีมแล้ว แต่ inScope('team') ตัดทีมของคน
// กับทีมของแถว ซึ่งได้ชุดว่างเสมอเมื่อ `record.team` เป็น null →
// แถวเดียวกันที่เห็นในลิสต์ กด GET/PATCH/DELETE รายตัวแล้วได้ 404/403 · ถ้าปล่อยไว้
// เอกสารที่ถูกตีกลับจะไม่มีใครในฝ่ายขายแก้ได้เลย (ของจริง: ทะเบียนที่ Admin สร้าง
// ค้าง "รออนุมัติ" 6 วันโดยไม่มีใครในทีมเห็น)
//
// ⚠️ เฉพาะ scope 'team' — 'own' วัดด้วย ownerId การที่แถวไม่มีทีมไม่ได้ทำให้ใครเป็นเจ้าของ
// ⚠️ ห้ามยกไปแก้ที่ inScope() เอง: ที่นั่นถูกใช้กับโครงการ/PM/แผนการขายด้วย ซึ่งยังไม่มี
//    มติว่าแถวไร้ทีมของโมดูลนั้นเป็นของกลาง
const TEAMLESS_SHARED_RESOURCES = new Set(['orders', 'registrations']);

function sharedTeamlessRow(resource, scope, record) {
  return scope === 'team'
    && TEAMLESS_SHARED_RESOURCES.has(resource)
    && caretakerTeamsOf(record).length === 0;
}

export function canViewRecord(user, resource, record) {
  // Customers AND products are the shared central catalog — any signed-in user
  // may VIEW the record (มติ 2026-07-20: แคตตาล็อกสินค้าเห็นทุกทีม, เหมือนลูกค้า).
  // The confidential factory cost/margin is redacted separately
  // (redactProductMargin); EDIT stays caretaker-team scoped (canEditRecord).
  // Was product-team scoped, which 404'd a cross-team product's detail page even
  // though the LIST (GET /api/products) already showed the row to every team —
  // so the caretaker team could never reach the edit form on it.
  if (resource === 'customers' || resource === 'products') return true;
  const scope = viewScopeUser(user);
  if (sharedTeamlessRow(resource, scope, record)) return true;
  // คนที่ scope 'team' แต่ตัวเองไม่มีทีม scope ไม่ได้ → เห็นทั้งหมด (ลิสต์ข้ามตัวกรองทิ้ง
  // ในกรณีนี้เหมือนกัน) · ปิดไว้แค่ชั้น "เห็น" — แก้/ลบยัง fail closed เพราะบัญชีที่
  // role เป็นสายทีมแต่ไม่มีทีมคือบัญชีที่ตั้งค่าไม่ครบ ไม่ใช่สิทธิ์ที่ตั้งใจให้
  if (scope === 'team' && TEAMLESS_SHARED_RESOURCES.has(resource) && !userTeams(user).length) return true;
  return inScope(scope, user, record);
}

// Caretaker teams of a master record (a customer, or any {teams,team} shape).
// teams[] (migration 0037) is the source of truth; falls back to the legacy
// single `team`. Empty [] = teamless → shared master data (every team may edit,
// mirroring the GET catalog which shows teamless rows to all teams).
export function caretakerTeamsOf(record) {
  if (!record) return [];
  if (Array.isArray(record.teams) && record.teams.length) return record.teams.filter(Boolean);
  return record.team ? [record.team] : [];
}

export function canEditRecord(user, resource, record, caretakerTeams) {
  // Legal tax approval spans all teams (RA processes tax for everyone),
  // but RA does not edit the customer registry. Honours a per-user
  // ra:approve grant (an SA acting as RA) the same as the built-in role.
  if (resource !== 'customers' && canUser(user, 'ra:approve')) return true;

  // ── Master data (customers / products): CARETAKER-TEAM scoped ────────
  // Edit is gated by the team that CARES FOR the record, not who created it:
  //   • customer — its own teams[] (migration 0037)
  //   • product  — its OWNING CUSTOMER's teams[]. product.team only records the
  //     creator (มติ 2026-07-20: "the owner is the customer"), so the caller must
  //     resolve the owning customer's teams and pass them as `caretakerTeams`
  //     (see productCaretakerTeams). An UNRESOLVED value (undefined) fails closed.
  // EVERY sales role in that team may edit — AE included: a product/customer is
  // the team's asset, not one AE's own record (มติ 2026-07-21). Teamless ([]) =
  // shared master data: any holder of the edit cap may edit (mirrors GET).
  if (resource === 'customers' || resource === 'products') {
    if (isSuperuser(user?.role)) return true;
    if (!canUser(user, `${resource}:edit`)) return false; // defense-in-depth vs the proxy cap gate
    let teams;
    if (resource === 'products') {
      if (caretakerTeams == null) return false; // caller must resolve — fail closed
      teams = caretakerTeams.filter(Boolean);
    } else {
      teams = caretakerTeamsOf(record);
    }
    if (teams.length === 0) return true;                  // teamless = shared
    return shareTeam(user, teams);
  }

  // Orders / registrations / projects — creator/team/own scope. เอกสารภาษีที่ไม่มีทีม
  // = ของกลาง ทุกทีมแก้ได้ (ไม่งั้นใบที่ถูกตีกลับไม่มีใครในฝ่ายขายแก้ได้เลย)
  const scope = resource === 'registrations' ? registrationEditScope(user?.role) : editScope(user?.role);
  if (sharedTeamlessRow(resource, scope, record)) return true;
  return inScope(scope, user, record);
}

/* ── รอบวางบิลของลูกค้า (mig 0389 · มติเจ้าของ 25/09 ข้อ 4) ─────────────────────────
   ⭐ แก้ได้ **สองฝ่าย**: ฝ่ายขายทีมที่ดูแลลูกค้า (ด่านเดียวกับแก้ทะเบียนลูกค้า — `canEditRecord`)
   **และฝ่ายบัญชี** (ด่านเดียวกับคอนเฟิร์มงวด — `canConfirmPayment`) · รอบวางบิลเป็นข้อตกลงเรื่องเงิน
   ที่ FN รู้ก่อนฝ่ายขายบ่อยครั้ง (ลูกค้าโทรมาแจ้งฝ่ายบัญชีตรง)
   ⚠️ **ช่องแคบเฉพาะรอบวางบิล** — FN ยังถือแค่ `customers:view` ห้ามให้ `customers:edit` แทน
      (cap นั้นเปิดทั้งฟอร์มลูกค้า + ด่านไฟล์แนบ `/api/attachments` ทั้งระบบ) · เส้นเขียนแยกที่
      `/api/customers/[id]/billing-rule` + ช่องแคบของ proxy (`apiWriteAllowed`) คู่กับตัวนี้
   ⚠️ ตัวเดียวที่ API · หน้าลูกค้า (ปุ่ม "แก้รอบวางบิล") ถาม — ปุ่มกับด่านต้องพูดเรื่องเดียวกัน
   ผู้เรียกฝั่งจอส่ง `{ role, extraCaps, department, teams }` (ฝ่ายใช้แคบ FN · ทีมใช้แคบทีมที่ดูแล) */
export function canEditCustomerBillingRule(user, customer) {
  if (!user?.role || !customer) return false;
  if (canConfirmPayment(user)) return true;
  return canEditRecord(user, 'customers', customer);
}

export function canDeleteRecord(user, resource, record) {
  // ของกลางก็ลบได้ ไม่งั้นร่างไร้ทีมจะค้างระบบไปตลอดโดยมีแต่แอดมินที่เก็บกวาดได้ ·
  // ด่านที่กันของจริงคือด่านสถานะของ handler (ทะเบียน: ร่าง + ไม่มีใบยื่นอ้างถึง ·
  // ใบยื่น: ที่เข้าขั้นตอนภาษีแล้วต้องเป็นแอดมิน) ซึ่งยังทำงานเหมือนเดิมทุกกรณี
  const scope = deleteScope(user?.role, resource);
  if (sharedTeamlessRow(resource, scope, record)) return true;
  return inScope(scope, user, record);
}

// ── PM (project management) predicates ────────────────────────────────
// Which task scopes a role may request in My Work:
//   mine = tasks assigned to me · team = my team's projects · all = every team
// Who may see the Sales Task KPI dashboard (team leaderboard / scores) on the
// tasks page + /api/sales-planning/task-kpi. Read-only oversight:
//   superuser (admin / sales head) → all teams
//   senior_ae                      → own team (scoped in the handler)
//   viewer                         → all teams (whole-system read-only monitor)
// Single source of truth so the client toggle and the server guard never drift.
export function canSeeTaskKpi(role) {
  return isSuperuser(role) || isTeamLead(role) || isReadOnlyObserver(role);
}

export function canSeeLeadKpi(role) {
  return isSuperuser(role) || role === 'marketing' || isReadOnlyObserver(role);
}

// แดชบอร์ด/KPI ของฝ่าย RD (SLA ตอบข้อสอบถาม + งานฝ่าย) — วัดแยกจาก KPI ฝ่ายขาย
// (มติผู้ใช้ 2026-07-15). rd เห็นของฝ่ายตัวเอง; ผู้บริหาร (superuser) + viewer
// เห็นเพื่อกำกับดูแล; ฝ่ายขายทั่วไปไม่เห็น (คนละเส้นวัด).
export function pmTaskScopes(role) {
  if (isSuperuser(role)) return ['mine', 'team', 'all'];
  // viewer = whole-system read-only observer → sees every team's tasks. It has no
  // tasks of its own and no team, so 'all' is the only meaningful scope (giving
  // just this also keeps the My Work scope tabs clean — no empty 'mine'/'team').
  if (isReadOnlyObserver(role)) return ['all'];
  if (isRdRole(role)) return ['mine', 'team'];
  // AE manages the whole team's projects in PM (see pmEditScope) → may also
  // browse the team's tasks in My Work, alongside Senior AE / AC.
  if (TEAM_ROLES.includes(role)) return ['mine', 'team'];
  return ['mine'];
}

// ฝ่ายของผู้ใช้ — app_metadata.department ถ้ามี ไม่งั้นอนุมานจาก role. ต้องมี fallback นี้เสมอ
// เพราะบัญชีส่วนใหญ่ไม่ได้ตั้ง department ไว้ตรง ๆ (มันมาจาก role) — เทียบฝ่ายด้วยค่าดิบ
// จะได้ null แล้วบล็อกการมอบหมายทั้งหมดเงียบ ๆ
export function departmentOf(user) {
  return normalizeDepartment(user?.department) || departmentFor(user?.role) || null;
}

// Authority to ASSIGN a task to someone (Sales Task Management / งานมอบหมาย).
// ── กติกาหลัก: มอบหมายได้เฉพาะ "คนในฝ่ายเดียวกัน" (มติผู้ใช้ 2026-07-17) ──
//   admin                          → ทุกคน (บัญชีดูแลระบบ — ทางออกฉุกเฉิน ไม่ใช่คนทำงานขาย)
//   CD · CM · AE/AC Supervisor    → ทั้งฝ่าย SA (ข้ามทีมได้ แต่ข้ามฝ่ายไม่ได้)
//   TEAM_ROLES (Senior AE/AC · AE · AC) → เฉพาะ "ทีมเดียวกัน" (ODM/KA/SV) ซึ่งแคบกว่าฝ่าย
//                                     (มติผู้ใช้: คงไว้เท่าเดิม ไม่ขยายเป็นทั้งฝ่าย)
//   rd                             → เฉพาะฝ่าย RD (2 คนไม่มีหัวหน้าฝ่ายในระบบ — สลับงานกันเอง)
//   everyone else                  → ตัวเองเท่านั้น
// ฝ่ายขายมอบงานตรงให้ RD/QC/PC ไม่ได้ — ต้องผ่าน "สอบถาม RD" (inquiry) เท่านั้น
// `assigner`/`assignee` = { id, role, team, department }; มอบให้ตัวเองได้เสมอ
export function canAssignTask(assigner, assignee) {
  if (!assigner?.id || !assignee?.id) return false;
  if (assigner.id === assignee.id) return true;
  if (assigner.role === 'admin') return true;
  // ด่านฝ่าย มาก่อนทุกกติกา — รวม ae_supervisor
  const dept = departmentOf(assigner);
  if (!dept || dept !== departmentOf(assignee)) return false;
  if (isSuperuser(assigner.role)) return true; // หัวหน้าที่เห็นทุกทีม (SALES_SUPERVISOR_ROLES): ทั้งฝ่าย SA
  // Any team member (Senior AE / AE / AC) may hand work to any teammate —
  // peer-to-peer within the team, not just top-down. Uses the canonical
  // TEAM_ROLES list so server + client + this rule never drift apart.
  // คนอยู่หลายทีมได้ — "ทีมเดียวกัน" = มีทีมร่วมกันอย่างน้อยหนึ่งทีม
  if (TEAM_ROLES.includes(assigner.role)) {
    return shareTeam(assigner, userTeams(assignee));
  }
  if (isRdRole(assigner.role)) return true; // ผ่านด่านฝ่ายมาแล้ว = RD ด้วยกัน
  return false;
}

// รายชื่อที่ "ฉันมอบหมายงานให้ได้" — ตัวเดียวที่ทุกหน้าต้องใช้ กันหน้าใดหน้าหนึ่งลืมกรอง
// (เคยเกิด: หน้ารายการกรอง แต่หน้ารายละเอียดยิงรายชื่อดิบเข้า dropdown ทั้งก้อน)
export function assignableUsersFor(me, users = []) {
  if (!me?.id) return [];
  return users.filter((u) => canAssignTask(me, u));
}

// ── Task takeover ("ดึงงาน") ─────────────────────────────────────────
// A teammate may confirm taking responsibility for someone else's task. The API
// then moves assigneeId to that teammate. `proxyBy` remains supported only for
// legacy rows created by the previous temporary proxy-work flow. These are pure
// predicates; the caller resolves the current responsible person's team.

// The user a task's KPI credit belongs to: whoever is actually doing it (a proxy
// who pulled it) → else the assignee → else the owner.
export function taskCreditId(task) {
  return task?.proxyBy || task?.assigneeId || task?.ownerId || null;
}

// Completed work has already earned KPI credit, so its responsible person must
// stay frozen. Saving an unchanged assignee is still allowed (for editing other
// fields in the same form); changing responsibility requires reopening first.
export function canChangeTaskAssignee(task, nextAssigneeId) {
  if (!task) return false;
  const current = task.assigneeId || null;
  const next = nextAssigneeId || null;
  return current === next || task.status !== 'Completed';
}

// May `user` TAKE this task? A teammate (shares team with the responsible person,
// or a superuser) who isn't already responsible, when no legacy proxy holds it.
// `respDept` = department of the responsible person (for the rd same-department rule).
export function canPullTask(user, task, respTeam, respDept) {
  if (!user?.id || !task) return false;
  if (task.status === 'Completed') return false;
  const respId = task.assigneeId || task.ownerId;
  if (respId === user.id) return false;                        // already yours
  if (task.proxyBy && task.proxyBy !== user.id) return false;  // held by someone else
  if (isSuperuser(user.role)) return true;                     // sup/admin → any team
  // an actual team member (not a read-only viewer / non-sales staff) may pull
  // within their own team.
  if (TEAM_ROLES.includes(user.role)) return hasTeam(user, respTeam);
  // rd: ช่วยกันภายในฝ่ายเดียวกัน (mirror กติกามอบหมาย canAssignTask ของ rd)
  if (isRdRole(user.role)) {
    const dept = normalizeDepartment(user.department);
    return !!dept && dept === normalizeDepartment(respDept);
  }
  return false;
}

// May `user` RELEASE (คืนงาน) the proxy hold? The current proxy, the responsible
// person, or a manager (passed as `manage` — owner/assignee/senior/superuser).
export function canReleaseTask(user, task, manage) {
  if (!user?.id || !task?.proxyBy) return false;
  if (manage) return true;
  if (task.proxyBy === user.id) return true;
  const respId = task.assigneeId || task.ownerId;
  return respId === user.id;
}

// May `user` change this task's STATUS? Only the responsible person, the proxy
// who pulled it, or a manager — a random teammate must PULL it first. `manage`
// = the caller's full-authority result (owner/assignee/senior-team/superuser).
export function canChangeTaskStatus(user, task, manage) {
  if (!user?.id || !task) return false;
  if (manage) return true;
  return task.proxyBy === user.id;
}

// Authority to edit a single project task. Pure — caller passes the loaded
// task + parent project. Returns:
//   'full'     — may edit the whole plan (team-scoped sales/admin)
//   'workflow' — assignee, or same-department staff: status/progress/notes only
//   'none'     — may not edit
export function pmTaskEditTier(user, task, project) {
  if (inPmProjectScope(user, project || {})) return 'full';
  // viewer/executive are pure read-only observers — never edit, even a task
  // assigned to them.
  if (isReadOnlyObserver(user?.role)) return 'none';
  const ownsTask = !!user?.id && task?.assigneeId === user.id;
  // ฝ่ายปฏิบัติการ + rd: ขั้นตอนที่มอบให้ "ฝ่าย" ของเขา (task.role === department)
  // นับเป็นงานของเขา — rd คือฝ่ายที่ได้สิทธิ์อ่านระบบขายเพิ่ม จึงได้ tier เดียวกัน
  const workflowRole = OPS_ROLES.includes(user?.role) || isRdRole(user?.role);
  const sameDept = workflowRole && !!user?.department
    && normalizeDepartment(user.department) === task?.role;
  if (can(user?.role, 'pm:view') && (ownsTask || sameDept)) return 'workflow';
  return 'none';
}

// ── Field-level edit gating ───────────────────────────────────────────
// canEditRecord answers "may this user touch the row at all". But RA and
// sales touch DIFFERENT columns: sales own the commercial fields (price, cost,
// quotation…), RA owns the tax/approval fields. A RA user must NOT be
// able to rewrite costPrice just because they can approve. These lists are the
// columns each side may set; routes union the lists the user's caps unlock.

// Fields RA sets while approving / filing tax (not the commercial data).
export const LEGAL_PRODUCT_FIELDS = ['status', 'approvalNumber', 'taxableOverride', 'rejectionReason'];
// Excise registrations: RA owns the approval/tax columns; SA owns the link
// (which product + which customer it's submitted for).
export const LEGAL_REGISTRATION_FIELDS = ['status', 'approvalNumber', 'taxableOverride', 'rejectionReason'];
export const LEGAL_ORDER_FIELDS = [
  'status', 'taxDueDate', 'taxPaidDate', 'exciseReceiptNumber', 'exciseTaxPaidAmount',
  'taxFormRef', 'rejectionReason', 'taxInvoiceNumber',
];

// The capability a sales user needs to write a resource's commercial fields,
// and the RA-owned field list, per resource.
const RESOURCE_SALES_CAP = {
  orders: 'sales:act',
  registrations: 'products:edit', // SA submits/edits the registration link
};
const LEGAL_FIELDS_BY_RESOURCE = {
  orders: LEGAL_ORDER_FIELDS,
  registrations: LEGAL_REGISTRATION_FIELDS,
};

// Compute the set of body fields `user` may write to a record, given the
// resource's full sales-editable list. Supervisor gets both (full edit cap +
// RA cap). `salesEditable` is the route's existing commercial field list.
export function allowedEditFields(user, resource, salesEditable) {
  const allowed = new Set();
  const salesActCap = RESOURCE_SALES_CAP[resource] || `${resource}:edit`;
  if (canUser(user, salesActCap)) salesEditable.forEach((f) => allowed.add(f));
  if (canUser(user, 'ra:approve')) {
    (LEGAL_FIELDS_BY_RESOURCE[resource] || LEGAL_PRODUCT_FIELDS).forEach((f) => allowed.add(f));
  }
  return allowed;
}

// ── Cost redaction (two tiers) ────────────────────────────────────────
// Factory cost data is confidential to the EXCISE TAX system. Two tiers:
//   • costPrice  — the factory cost. Visible to SA + RA + admin (anyone who
//     works the tax/sales flow) และ FN ผ่าน cap `products:cost` (มติผู้ใช้
//     2026-08-28). Hidden from other departments (staff) and plain viewers,
//     even though they may browse the product catalog.
//   • MARGIN_FIELDS — the cost breakdown + resulting profit. Stricter still:
//     RA + admin only (products:margin). Even SA sees costPrice but not these.
// Redaction happens server-side so the data never leaves the API; hiding the
// UI card alone would still leak it via a direct fetch.
export const MARGIN_FIELDS = ['materialCost', 'laborCost', 'shippingCost', 'factoryProfit'];

// May this user see the factory costPrice? SA (products:edit) own it; RA/admin
// (products:margin) see it too; FN (products:cost) เห็นราคาผลิตอย่างเดียวโดยไม่เห็น
// โครงสร้างต้นทุน. Staff/viewers with read-only catalog access (products:view but
// none of the three) do NOT. Honours a per-user products:margin grant (needed so a
// grantee sees costPrice both in the API redaction below and in the client UI).
/* ⛔ ฟังก์ชัน `canSeeProductCost(role)` ถอดแล้ว (25/11/2026) — ไม่มีโค้ดจริงเรียก แต่ถามแค่ตำแหน่ง
   จึงเป็นกับดักให้คนหยิบไปใช้แล้วคนที่ได้ products:margin รายคนไม่เห็นราคาผลิต · ส่ง `{ role }` แทนได้ */
export function canSeeProductCostUser(user) {
  return canUser(user, 'products:margin') || canUser(user, 'products:edit')
    || canUser(user, 'products:cost');
}

// Return a copy of `product` redacted for `user`: strip MARGIN_FIELDS unless
// they hold products:margin, and strip costPrice too unless canSeeProductCostUser.
// Pass-through (same ref) for margin-holders / falsy input. Use
// `.map(p => redactProductMargin(user, p))` for list responses.
export function redactProductMargin(user, product) {
  if (!product || canUser(user, 'products:margin')) return product;
  const out = { ...product };
  for (const f of MARGIN_FIELDS) delete out[f];
  if (!canSeeProductCostUser(user)) delete out.costPrice;
  return out;
}

// ── Identity validation (role + teams + department) ───────────────────
// Used by the user-management API. Team-bound roles need at least one valid
// team; others must not carry any. Department, if supplied, must match the
// role's canonical department. Returns an error string, or null when valid.
//
// `team` รับได้ทั้งทีมเดียวและอาร์เรย์ (ผู้ใช้อยู่หลายทีม) — ตรวจทุกตัวในชุด
export function validateIdentity(role, team, department, { validCodes = TEAMS } = {}) {
  if (!ROLES.includes(role)) return 'role ไม่ถูกต้อง';
  const teams = userTeams(team);
  if (TEAM_ROLES.includes(role)) {
    /* ⭐ **"ยังไม่ได้จัดเข้าทีม" เป็นสถานะที่ตั้งใจให้มีได้** (มติผู้ใช้ 2026-09-06) —
       การจัดทีมย้ายไปเป็นของหน้า /sa/teams ที่เดียว (หน้าผู้ใช้ไม่มีช่องทีมแล้ว)
       ⇒ บัญชีขายที่เพิ่งเปิดจะยังไม่มีทีมเสมอ จนกว่าจะถูกจัดเข้าทีมที่หน้านั้น
       ⚠️ **คนไร้ทีมมองไม่เห็นข้อมูลอะไรเลย** เพราะ `teams[]` คือขอบเขตจริงของทุกด่าน
       (ไม่ error ไม่เตือน แค่ว่างเปล่า) ⇒ ที่นี่ปล่อยผ่านได้ แต่ **จอต้องเตือน**:
       ตารางผู้ใช้ขึ้นป้าย "ยังไม่ได้จัดเข้าทีม" รายแถว และหลังสร้างบัญชีมีโมดัลพาไป
       หน้าจัดทีมต่อ — ถอดป้ายพวกนั้นเมื่อไรคือปล่อยคนตกหล่นเงียบ ๆ
       ⚠️ ยังห้ามทีม *ที่ไม่มีจริง* เหมือนเดิม — ตรวจเฉพาะตัวที่ส่งมา */
    const known = Array.isArray(validCodes) && validCodes.length ? validCodes : TEAMS;
    const unknown = teams.filter((t) => !known.includes(t));
    if (unknown.length) return `ทีมไม่ถูกต้องหรือปิดใช้งานแล้ว: ${unknown.join(', ')}`;
  } else if (teams.length) {
    return 'ตำแหน่งนี้ไม่ต้องระบุทีม';
  }
  const dep = normalizeDepartment(department);
  if (dep) {
    if (!DEPARTMENTS.includes(dep)) return 'ฝ่าย (department) ไม่ถูกต้อง';
    if (!rolesForDepartment(dep).includes(role)) return 'ฝ่าย (department) ไม่ตรงกับตำแหน่ง';
  } else if (!departmentFor(role)) {
    // staff has no default department, so one must be supplied explicitly.
    return 'ตำแหน่งนี้ต้องระบุฝ่าย';
  }
  return null;
}

// Landing route for the EXCISE TAX system (the "ภาษีสรรพสามิต" home card).
// Every role lands on the role-aware command center at /tax, which surfaces the
// items that role must act on and links into the per-stage workspace pages.
export function landingFor(role) {
  return '/tax';
}

export function canSeeDealKpi(role) {
  // Sales ทุกตำแหน่งเห็น KPI ดีลได้ (มติผู้ใช้) — API scope per-role อยู่แล้ว
  // (ae=own, senior_ae/ac=team, superuser/ผู้สังเกตการณ์=all) จึงไม่รั่วข้ามขอบเขต
  //
  // 🐞 เคยสะกด `role === 'viewer'` เอง ทั้งที่ isReadOnlyObserver เขียนเตือนไว้ชัดว่า
  // "ทุกที่ที่เคยเทียบ role === 'viewer' ต้องเปลี่ยนมาใช้ตัวนี้" → `executive`
  // (ผู้บริหาร) เห็น KPI ลีด / KPI งาน / KPI ฝ่าย RD ได้หมด **แต่ไม่เห็น KPI ดีล**
  // ซึ่งเป็นตัวที่ตำแหน่งนี้ต้องดูที่สุด — หลุดเงียบเพราะเป็นการ "ขาด" ไม่ใช่ "เกิน"
  return isSuperuser(role) || TEAM_ROLES.includes(role) || isReadOnlyObserver(role);
}

/* ตัวสลับขอบเขตบนคิวลีด — "ของฉัน / ทีม / ทั้งหมด"
   ⚠️ ตัวเลือกต้องไม่กว้างเกินกว่าที่ `applyLeadScope` ยอมให้เห็นจริง ไม่งั้นจะได้ปุ่ม
   ที่กดแล้วผลลัพธ์เท่าเดิม (หรือแย่กว่า: ป้าย "ทั้งหมด" ที่ไม่ได้แปลว่าทั้งบริษัท):
     superuser / marketing → เห็นทุกใบจริง ⇒ ให้ "ทั้งหมด" ได้
     senior_ae / ac        → เห็นเฉพาะทีมตัวเอง ⇒ กว้างสุดคือ "ทีม"
     ae                    → เห็นเฉพาะใบของตัวเอง ⇒ เหลือตัวเลือกเดียว (หน้าซ่อนปุ่มให้)
     ผู้สังเกตการณ์         → ไม่มีลีดของตัวเองและไม่มีทีม ⇒ "ทั้งหมด" อย่างเดียว
                             (กติกาเดียวกับ pmTaskScopes/salesDealScopes)
   "ของฉัน" = ใบที่ถูกมอบให้เรา **หรือ** ใบที่เรากรอกเข้ามา — ตรงกับสาขา `ae` ของ
   applyLeadScope เป๊ะ และทำให้ทีม Marketing ใช้ปุ่มนี้ดูยอดที่ตัวเองกรอกได้ */
export function leadScopes(role) {
  if (isReadOnlyObserver(role)) return ['all'];
  if (isSuperuser(role) || role === 'marketing') return ['mine', 'all'];
  if (hasTeamScope(role)) return ['mine', 'team'];
  if (role === 'ae') return ['mine'];
  return [];
}

export function salesDealScopes(role) {
  // ผู้สังเกตการณ์ (viewer/executive) ไม่มีดีลของตัวเองและไม่มีทีม → 'all' อย่างเดียว
  // คือ scope เดียวที่มีความหมาย (แท็บ "ของฉัน"/"ทีม" จะขึ้น 0 เสมอ) — กติกาเดียวกับ
  // pmTaskScopes ที่ตัดสินเรื่องนี้ไปแล้ว
  if (isSuperuser(role)) return ['mine', 'team', 'all'];
  if (isReadOnlyObserver(role)) return ['all'];
  // ac มี view scope ระดับทีมเหมือน senior_ae → ให้สลับดู KPI ระดับทีมได้
  if (hasTeamScope(role)) return ['mine', 'team'];
  return ['mine'];
}

/* ── ขอบเขตตั้งต้นของตัวสลับ "ของฉัน / ทีม / ทั้งหมด" (มติผู้ใช้ 2026-09-08) ────
   กลับทิศจากกติกาเดิม (2026-08-05) ที่ตั้งต้นที่ตัว **กว้างสุด** เสมอ
   ⇒ AE/Senior AE ที่มีงานของตัวเองเปิดหน้ามาเจอกองของทั้งทีม ต้องไล่หางานตัวเอง
   กติกาใหม่: **แคบสุดที่ไม่ว่างโดยโครงสร้าง** — ของฉัน → ทีม → ทั้งหมด

   ⚠️ **"ไม่มี" = ไม่มีโดยโครงสร้าง ไม่ใช่วันนี้ไม่มีแถว** — AE ที่เคลียร์คิวหมด
   ต้องเห็น "คิวของคุณว่าง" ไม่ใช่ถูกพาไปดูของทีมเงียบ ๆ · และค่าตั้งต้นต้องคำนวณ
   ได้ตั้งแต่ก่อนข้อมูลมาถึง ไม่งั้นหน้าจะกระพริบสลับขอบเขตหลังโหลดเสร็จ

   ⚠️ **ไม่ใช่ด่านสิทธิ์** — เลือกได้เฉพาะจากลิสต์ที่ชั้นสิทธิ์ส่งมาแล้วเท่านั้น
   (leadScopes / salesDealScopes / REQUEST_SCOPES ที่ผ่าน canUseScope)
   ⚠️ ข้อ "ทีม" ต้องถาม `userTeams(user).length` **ไม่ใช่** "ลิสต์มี team ไหม" —
   canUseScope ปล่อย superuser ที่ไม่มีทีมผ่าน แต่ scopeFilter จะถอยขอบเขตนั้น
   กลับไปเป็นของตัวเอง ⇒ ป้ายเขียน "ทีม" แต่ได้แถวของ "ของฉัน" */
export const SCOPE_ORDER = ['mine', 'team', 'all'];

/* ตำแหน่งที่ "ถือแถวของตัวเอง" ได้จริงในแต่ละคิว — ตัดสินจากตำแหน่ง ไม่ใช่จำนวนแถว
   ⚠️ ต้องตรงกับเพรดิเคต "ของฉัน" ของหน้านั้นจริง ๆ ไม่งั้นได้ค่าตั้งต้นที่ว่างเปล่า
     deals    — `deal.ownerId === me.id` · ac/ae_supervisor/admin ถือดีลไม่ได้
                (ดู DEAL_HOLDER_ROLES ใน lib/sales/dealOwner.js — มีเทสต์คุมให้ตรงกัน)
     leads    — `assigneeId === me || createdBy === me` ⇒ marketing ที่กรอกลีดเองนับด้วย
     calendar — `entry.assigneeId === me` อย่างเดียว **ไม่มี createdBy** ⇒ marketing ไม่นับ
     requests — `requestedById === me` ∪ คิวของฝ่ายตัวเอง ⇒ ทุกคนที่ทำงานจริงมีของตัวเอง
                ยกเว้นผู้กำกับ/ผู้สังเกตการณ์ ซึ่งไม่ได้เปิดใบเองเป็นงานประจำ
   ⚠️ ac อยู่ในสายขาย (deals/leads/calendar) ไม่ได้ — เป็นหลังบ้านของทีม งานถูกปั๊ม
   เป็นชื่อ AE ที่ถูกเลือกเสมอ ⇒ "ของฉัน" ของ AC บนสามคิวนั้นว่างโดยโครงสร้าง */
const SALES_ROW_HOLDER_ROLES = DEAL_HOLDER_ROLES;
const SCOPE_OWNS_MINE = {
  deals: (role) => SALES_ROW_HOLDER_ROLES.includes(role),
  calendar: (role) => SALES_ROW_HOLDER_ROLES.includes(role),
  leads: (role) => SALES_ROW_HOLDER_ROLES.includes(role) || role === 'marketing',
  /* ⭐ AC Supervisor อยู่ใน isSuperuser แต่ **เปิดคำร้องเองเป็นงานประจำ** (งานของสาย AC) ⇒ นับว่ามี "ของฉัน" · หัวหน้าที่เหลือเป็นผู้กำกับ ไม่ได้เปิดใบเอง */
  requests: (role) => !isReadOnlyObserver(role) && (!isSuperuser(role) || isAcTrack(role)),
  /* tasks — `mine` = เจ้าของ ∪ ผู้รับมอบ ∪ คนดึงมาทำแทน ∪ **คนที่มอบหมายให้คนอื่น**
     ⇒ แอดมิน/หัวหน้าฝ่ายมีงานของตัวเองจริงบนหน้านี้ (ต่างจากคิวคำร้อง) และหน้านี้
     ชื่อ "งานของฉัน" อยู่แล้ว · เหลือแต่ผู้สังเกตการณ์ที่ไม่มีงานเลย */
  tasks: (role) => !isReadOnlyObserver(role),
};

/** ขอบเขตที่ควรเปิดมาเจอ — แคบสุดที่ยังมีของ · ถอยเป็นตัวกว้างสุดเมื่อไม่มีตัวไหนผ่าน
 *  @param {string[]} allowed ลิสต์ขอบเขตของ role นั้น (เรียงแคบ→กว้าง)
 *  @param {object} user ผู้ใช้ที่กำลังเปิดหน้า (ต้องมี role และทีม)
 *  @param {'deals'|'leads'|'calendar'|'requests'} surface คิวที่กำลังเปิด */
export function defaultScope(allowed, user, surface) {
  const list = Array.isArray(allowed) ? allowed : [];
  if (!list.length) return null;
  const role = normalizeRole(user?.role);
  const ownsMine = SCOPE_OWNS_MINE[surface] || (() => false);
  const inhabited = {
    mine: ownsMine(role),
    team: userTeams(user).length > 0,
    all: true, // "ทั้งหมด" คือเซตที่สิทธิ์เปิดให้ ⇒ ไม่มีวันว่างโดยโครงสร้าง
  };
  for (const scope of SCOPE_ORDER) if (list.includes(scope) && inhabited[scope]) return scope;
  /* ไม่มีตัวไหน "มีของ" เลย — ถอยไปตัวแคบสุดเพื่อไม่ให้ป้ายโกหก
     ⚠️ สาขานี้เอื้อมถึงได้เฉพาะลิสต์ที่**ไม่มี "ทั้งหมด"** (เพราะ all ไม่มีวันว่าง)
     ⇒ ถอยแล้วเป็น "ของฉัน" เสมอ กันบั๊กแอดมินเปิดมาเจอจอว่าง (#1038) ไว้ได้เหมือนเดิม
     เคสจริงที่ลงมาถึงนี่: AC ที่ยังไม่ถูกจัดทีม — "ทีม" ของเขาจะถูก scopeFilter
     ถอยกลับไปเป็นแถวของตัวเองอยู่ดี ป้ายจึงต้องไม่เขียนว่า "ทีม" */
  return list[0];
}
