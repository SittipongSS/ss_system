// Tests for the PM permission predicates consolidated into permissions.js.
// Pure functions → fully testable without a DB. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import { RD_ROLES, isRdRole, capsFor as capsForRole, pmTaskScopes, pmTaskEditTier, inPmProjectScope, deleteScope, canDeleteRegistrationRole, canAccessMgmt, mgmtAccessRule, CLOSED_MODULES, isModuleClosed, canViewProduction, canEditProduction, productionViewRule, productionEditRule, canAccessRd, canAccessSahamit, canSeeTaskKpi, can, canUser, capsFor, editScope, viewScope, pmEditScope, sanitizeExtraCaps, canAssignTask, assignableUsersFor, canEditRecord, canViewRecord, caretakerTeamsOf, canDeleteRecord, taskCreditId, canPullTask, canReleaseTask, canChangeTaskStatus, canChangeTaskAssignee, GRANTABLE_CAPS, canApproveMasterData, canEditIssuedMasterCode, canManageProductCategories, canManageDocumentStandards, canManageCommercialPresets, isReadOnlyObserver, canCreateServiceSite, canEditService, canViewCosting, canQuoteCosting, canApproveCosting, redactProductMargin, canSeeProductCostUser, validateIdentity, resolveTeamAssignment, resolveTeamUpdate, attributionTeam, userTeams, primaryTeam, hasTeam, TEAMS, rolesForDepartment, departmentFor, ROLES, ROLE_LABELS, DEPARTMENTS } from './permissions';

test('canManageProductCategories: AE Supervisor และ Admin เท่านั้น', () => {
  assert.equal(canManageProductCategories('admin'), true);
  assert.equal(canManageProductCategories('ae_supervisor'), true);
  for (const role of ['senior_ae', 'ac', 'ae', 'secretary', 'ra', 'rd', 'viewer', 'pc', 'pd', 'wh', 'qc', 'ts']) {
    assert.equal(canManageProductCategories(role), false, role);
  }
});

test('canManageDocumentStandards: AE Supervisor และ Admin เท่านั้น', () => {
  assert.equal(canManageDocumentStandards('admin'), true);
  assert.equal(canManageDocumentStandards('ae_supervisor'), true);
  for (const role of ['senior_ae', 'ae', 'ac', 'secretary', 'ra', 'viewer', 'pc', 'pd', 'wh', 'qc', 'ts']) {
    assert.equal(canManageDocumentStandards(role), false, role);
  }
});

test('canManageCommercialPresets: AE Supervisor และ Admin เท่านั้น', () => {
  assert.equal(canManageCommercialPresets('admin'), true);
  assert.equal(canManageCommercialPresets('ae_supervisor'), true);
  for (const role of ['senior_ae', 'ae', 'ac', 'ra', 'viewer', 'pc', 'pd', 'wh', 'qc', 'ts']) {
    assert.equal(canManageCommercialPresets(role), false, role);
  }
});

test('canAssignTask: teammates assign to each other; sup/admin to anyone', () => {
  const ae = { id: 'u1', role: 'ae', team: 'KA' };
  const acMate = { id: 'u2', role: 'ac', team: 'KA' };
  const seniorMate = { id: 'u3', role: 'senior_ae', team: 'KA' };
  const otherTeam = { id: 'u9', role: 'ae', team: 'ODM' };

  // assigning to oneself is always allowed
  assert.equal(canAssignTask(ae, { id: 'u1', team: 'KA' }), true);

  // any team member → any teammate (peer-to-peer, not just top-down)
  assert.equal(canAssignTask(ae, acMate), true);            // AE → AC
  assert.equal(canAssignTask(ae, seniorMate), true);        // AE → Senior AE (upward)
  assert.equal(canAssignTask(acMate, ae), true);            // AC → AE
  assert.equal(canAssignTask(seniorMate, ae), true);        // Senior AE → AE

  // cross-team is blocked for team roles
  assert.equal(canAssignTask(ae, otherTeam), false);
  // a team member with no team set can only self-assign
  assert.equal(canAssignTask({ id: 'u1', role: 'ae', team: null }, acMate), false);

  // AE Supervisor → ทั้งฝ่าย SA (ข้ามทีมได้ เพราะยังเป็นฝ่ายเดียวกัน)
  assert.equal(canAssignTask({ id: 's', role: 'ae_supervisor', team: null }, otherTeam), true);
  assert.equal(canAssignTask({ id: 'a', role: 'admin', team: null }, otherTeam), true);

  // read-only / non-sales roles cannot assign to others (even same team)
  assert.equal(canAssignTask({ id: 'v', role: 'viewer', team: 'KA' }, acMate), false);
  assert.equal(canAssignTask({ id: 'w', role: 'wh', team: 'KA' }, acMate), false);

  // missing ids → false
  assert.equal(canAssignTask(null, acMate), false);
  assert.equal(canAssignTask(ae, null), false);
});

test('canAssignTask: มอบหมายข้ามฝ่ายไม่ได้ — ฝ่ายขายต้องส่งงานให้ RD ผ่านสอบถาม RD เท่านั้น', () => {
  const supervisor = { id: 's', role: 'ae_supervisor', team: null };
  const ae = { id: 'u1', role: 'ae', team: 'KA' };
  const rd = { id: 'r1', role: 'rd' };
  const rdMate = { id: 'r2', role: 'rd' };
  const qcStaff = { id: 'q1', role: 'qc', department: 'QC' };

  // แม้แต่หัวหน้าฝ่ายขายก็มอบงานตรงให้ RD/QC ไม่ได้ (มติผู้ใช้ 2026-07-17)
  assert.equal(canAssignTask(supervisor, rd), false);
  assert.equal(canAssignTask(supervisor, qcStaff), false);
  assert.equal(canAssignTask(ae, rd), false);

  // RD มอบกันเองในฝ่ายได้ แต่มอบย้อนกลับให้ฝ่ายขายไม่ได้
  assert.equal(canAssignTask(rd, rdMate), true);
  assert.equal(canAssignTask(rd, ae), false);

  // admin = บัญชีดูแลระบบ ยกเว้นให้ข้ามฝ่ายได้ (ทางออกฉุกเฉิน)
  assert.equal(canAssignTask({ id: 'a', role: 'admin' }, rd), true);
});

test('canAssignTask: ฝ่ายอนุมานจาก role ได้เมื่อไม่ได้ตั้ง department ไว้ตรง ๆ', () => {
  // บัญชีส่วนใหญ่ไม่มี app_metadata.department — ถ้าเทียบค่าดิบจะเป็น null ทั้งคู่
  // แล้วบล็อกการมอบหมายทั้งระบบเงียบ ๆ
  assert.equal(canAssignTask({ id: 'r1', role: 'rd' }, { id: 'r2', role: 'rd' }), true);
  // department ที่ตั้งไว้ตรง ๆ ต้องชนะค่าที่อนุมานจาก role
  assert.equal(canAssignTask({ id: 'r1', role: 'rd' }, { id: 'x', role: 'rd', department: 'RD' }), true);
  // ค่าเก่า (SALES) ต้อง normalize เป็น SA ก่อนเทียบ
  assert.equal(canAssignTask({ id: 's', role: 'ae_supervisor', department: 'SALES' }, { id: 'u1', role: 'ae', team: 'KA' }), true);
  // ไม่รู้ฝ่ายทั้งคู่ = มอบไม่ได้ (ไม่ใช่ "ผ่านเพราะ null เท่ากัน")
  assert.equal(canAssignTask({ id: 'z1', role: 'nope' }, { id: 'z2', role: 'nope' }), false);
});

test('assignableUsersFor: กรองด้วยกติกาเดียวกับ canAssignTask', () => {
  const ae = { id: 'u1', role: 'ae', team: 'KA' };
  const users = [
    { id: 'u1', role: 'ae', team: 'KA' },      // ตัวเอง
    { id: 'u2', role: 'ac', team: 'KA' },      // ทีมเดียวกัน
    { id: 'u9', role: 'ae', team: 'ODM' },     // คนละทีม
    { id: 'r1', role: 'rd' },                  // คนละฝ่าย
  ];
  assert.deepEqual(assignableUsersFor(ae, users).map((u) => u.id), ['u1', 'u2']);
  // ยังไม่รู้ว่าเราเป็นใคร = ยังไม่ต้องโชว์ใคร (กันเผลอโชว์ทั้งบริษัทตอนโหลด)
  assert.deepEqual(assignableUsersFor(null, users), []);
});

test('taskCreditId: proxy worker → assignee → owner', () => {
  assert.equal(taskCreditId({ ownerId: 'o' }), 'o');
  assert.equal(taskCreditId({ ownerId: 'o', assigneeId: 'a' }), 'a');
  assert.equal(taskCreditId({ ownerId: 'o', assigneeId: 'a', proxyBy: 'p' }), 'p');
  assert.equal(taskCreditId({}), null);
});

test('completed task freezes its responsible person and KPI credit', () => {
  const completed = { status: 'Completed', ownerId: 'o', assigneeId: 'a' };
  assert.equal(canChangeTaskAssignee(completed, 'a'), true);
  assert.equal(canChangeTaskAssignee(completed, 'b'), false);
  assert.equal(canChangeTaskAssignee(completed, null), false);
  assert.equal(canChangeTaskAssignee({ ...completed, status: 'In Progress' }, 'b'), true);
});

test('canPullTask: a teammate may pull a task nobody else holds', () => {
  const me = { id: 'u2', role: 'ae', team: 'KA' };
  const task = { ownerId: 'u1', assigneeId: 'u1', proxyBy: null };
  assert.equal(canPullTask(me, task, 'KA'), true);            // teammate, free task
  assert.equal(canPullTask(me, task, 'ODM'), false);          // responsible in another team
  assert.equal(canPullTask(me, { ...task, ownerId: 'u2', assigneeId: 'u2' }, 'KA'), false); // already mine
  assert.equal(canPullTask(me, { ...task, proxyBy: 'u9' }, 'KA'), false);  // held by someone else
  assert.equal(canPullTask(me, { ...task, proxyBy: 'u2' }, 'KA'), true);   // already mine → idempotent
  assert.equal(canPullTask(me, { ...task, status: 'Completed' }, 'KA'), false); // KPI history is frozen
  // superuser may pull across teams
  assert.equal(canPullTask({ id: 's', role: 'admin', team: null }, task, 'ODM'), true);
  // read-only / non-sales roles cannot pull even in the same team
  assert.equal(canPullTask({ id: 'x', role: 'viewer', team: 'KA' }, task, 'KA'), false);
  assert.equal(canPullTask({ id: 'y', role: 'wh', team: 'KA' }, task, 'KA'), false);
});

test('canReleaseTask: proxy, responsible, or manager may release', () => {
  const task = { ownerId: 'u1', assigneeId: 'u1', proxyBy: 'u2' };
  assert.equal(canReleaseTask({ id: 'u2', role: 'ae' }, task, false), true);   // the proxy
  assert.equal(canReleaseTask({ id: 'u1', role: 'ae' }, task, false), true);   // the responsible
  assert.equal(canReleaseTask({ id: 'u9', role: 'ae' }, task, true), true);    // a manager
  assert.equal(canReleaseTask({ id: 'u9', role: 'ae' }, task, false), false);  // unrelated peer
  assert.equal(canReleaseTask({ id: 'u2' }, { ...task, proxyBy: null }, false), false); // nothing to release
});

test('canChangeTaskStatus: responsible/proxy/manager only — peers must pull first', () => {
  const task = { ownerId: 'u1', assigneeId: 'u1', proxyBy: 'u2' };
  assert.equal(canChangeTaskStatus({ id: 'u2', role: 'ae' }, task, false), true);   // the proxy who pulled it
  assert.equal(canChangeTaskStatus({ id: 'u9', role: 'ae' }, task, true), true);    // a manager
  assert.equal(canChangeTaskStatus({ id: 'u9', role: 'ae' }, task, false), false);  // random teammate → must pull
  assert.equal(canChangeTaskStatus({ id: 'u9', role: 'ae' }, { ownerId: 'u1', assigneeId: 'u1', proxyBy: null }, false), false);
});

test('pmTaskScopes by role', () => {
  assert.deepEqual(pmTaskScopes('admin'), ['mine', 'team', 'all']);
  assert.deepEqual(pmTaskScopes('ae_supervisor'), ['mine', 'team', 'all']);
  assert.deepEqual(pmTaskScopes('senior_ae'), ['mine', 'team']);
  assert.deepEqual(pmTaskScopes('ac'), ['mine', 'team']);
  assert.deepEqual(pmTaskScopes('ae'), ['mine', 'team']);
  assert.deepEqual(pmTaskScopes('staff'), ['mine']);
  // viewer = whole-system observer → sees every team's tasks ('all'), not just 'mine'
  assert.deepEqual(pmTaskScopes('viewer'), ['all']);
});

test('deleteScope for projects (superuser=all, senior_ae=own team, else none)', () => {
  assert.equal(deleteScope('admin', 'projects'), 'all');
  assert.equal(deleteScope('ae_supervisor', 'projects'), 'all');
  assert.equal(deleteScope('senior_ae', 'projects'), 'team');
  assert.equal(deleteScope('ac', 'projects'), 'none');
  assert.equal(deleteScope('ae', 'projects'), 'none');
});

// ด่าน proxy ของ DELETE ทะเบียนต้องยึดตัวนี้ ไม่ใช่ products:delete (มีแค่
// admin/หัวหน้าฝ่ายขาย) — ไม่งั้นสาย senior_ae/ae ใน deleteScope เป็นโค้ดตาย
test('canDeleteRegistrationRole ตรงกับ deleteScope ของ registrations', () => {
  assert.equal(canDeleteRegistrationRole('admin'), true);
  assert.equal(canDeleteRegistrationRole('ae_supervisor'), true);
  assert.equal(canDeleteRegistrationRole('senior_ae'), true);
  assert.equal(canDeleteRegistrationRole('ae'), true);
  assert.equal(canDeleteRegistrationRole('ac'), true);
  // RA ตรวจอนุมัติ/ตีกลับ ไม่ลบงานฝ่ายขาย; observer ลบไม่ได้อยู่แล้ว
  assert.equal(canDeleteRegistrationRole('ra'), false);
  assert.equal(canDeleteRegistrationRole('viewer'), false);
});

// มติ 2026-07-22: ทะเบียนร่าง = งานยังไม่เข้าระบบ ทีมจัดการกันเองได้ (ไม่ต้องเป็น
// เจ้าของ) แต่ยังข้ามทีมไม่ได้ — "ลบได้เฉพาะร่าง" บังคับที่ registrationDeleteBlock
test('ลบทะเบียน: ทุก role ฝ่ายขายลบของทีมตัวเองได้ ข้ามทีมไม่ได้', () => {
  const reg = { team: 'KA', ownerId: 'u1' };
  for (const role of ['ae', 'ac', 'senior_ae']) {
    assert.equal(canDeleteRecord({ role, id: 'u2', team: 'KA' }, 'registrations', reg), true, role);
    assert.equal(canDeleteRecord({ role, id: 'u2', team: 'ODM' }, 'registrations', reg), false, role);
  }
  assert.equal(canDeleteRecord({ role: 'admin', team: null }, 'registrations', reg), true);
  assert.equal(canDeleteRecord({ role: 'ra', team: 'KA' }, 'registrations', reg), false);
});

test('pmTaskEditTier: full edit for admin / scoped sales', () => {
  assert.equal(pmTaskEditTier({ role: 'admin', id: 'a' }, { assigneeId: null }, { team: 'KA', ownerId: 'x' }), 'full');
  assert.equal(pmTaskEditTier({ role: 'senior_ae', team: 'ODM', id: 's' }, { assigneeId: null }, { team: 'ODM' }), 'full');
  assert.equal(pmTaskEditTier({ role: 'ae', team: 'KA', id: 'u1' }, { assigneeId: null }, { team: 'KA', ownerId: 'u2' }), 'full');
});

test('inPmProjectScope: PM editors may edit own project even when team is missing or stale', () => {
  assert.equal(inPmProjectScope({ role: 'ae', team: 'KA', id: 'u1' }, { team: null, ownerId: 'u1' }), true);
  assert.equal(inPmProjectScope({ role: 'ac', team: 'KA', id: 'u1' }, { team: 'ODM', ownerId: 'u1' }), true);
  assert.equal(inPmProjectScope({ role: 'ae', team: 'KA', id: 'u1' }, { team: 'ODM', ownerId: 'u2' }), false);
});

test('pmTaskEditTier: workflow edit for assignee / same-dept staff', () => {
  // ae who owns neither project nor edit-scope, but IS the task assignee
  assert.equal(pmTaskEditTier({ role: 'ae', id: 'u1' }, { assigneeId: 'u1' }, { ownerId: 'u2' }), 'workflow');
  // staff in the same department as the step
  assert.equal(pmTaskEditTier({ role: 'pc', id: 'p', department: 'PC' }, { assigneeId: null, role: 'PC' }, { ownerId: 'u2' }), 'workflow');
});

test('mgmtAccessRule: admin + secretary by role (NOT sales head) — กติกาตอนเปิดใช้', () => {
  assert.equal(mgmtAccessRule({ role: 'admin' }), true);
  assert.equal(mgmtAccessRule({ role: 'secretary' }), true);
  // sales head must NOT inherit mgmt caps from the superuser set
  assert.equal(mgmtAccessRule({ role: 'ae_supervisor' }), false);
  assert.equal(mgmtAccessRule({ role: 'senior_ae' }), false);
  assert.equal(mgmtAccessRule({ role: 'ae' }), false);
  assert.equal(mgmtAccessRule({ role: 'ra' }), false);
  // viewer is a read-only observer of the WHOLE system → sees mgmt too (read-only)
  assert.equal(mgmtAccessRule({ role: 'viewer' }), true);
  for (const role of ['pc', 'pd', 'wh', 'qc', 'ts', 'rd', 'finance']) {
    assert.equal(mgmtAccessRule({ role }), false, role);
  }
  // ⚠️ role ที่ระบบไม่รู้จัก (เช่น `staff` ที่ยกเลิกไปแล้ว) ⇒ อ่านอย่างเดียว
  assert.equal(mgmtAccessRule({ role: 'staff' }), false);
});

test('mgmtAccessRule: honours a per-user mgmt:view grant (like RA) — กติกาตอนเปิดใช้', () => {
  // an SA granted mgmt:view to help the secretary — no role change
  assert.equal(mgmtAccessRule({ role: 'ae', extraCaps: ['mgmt:view'] }), true);
  assert.equal(mgmtAccessRule({ role: 'ae_supervisor', extraCaps: ['mgmt:view', 'mgmt:edit'] }), true);
  // an mgmt:edit-only grant does NOT open the module (pages gate on mgmt:view)
  assert.equal(mgmtAccessRule({ role: 'ae', extraCaps: ['mgmt:edit'] }), false);
});

test('⛔ งานบริหาร + วางแผนผลิตปิดแล้ว (มติ 2026-11-13) — ด่านจริงตอบ false ทุกคน รวม admin', () => {
  assert.deepEqual([...CLOSED_MODULES].sort(), ['mgmt', 'production']);
  assert.equal(isModuleClosed('production'), true);
  assert.equal(isModuleClosed('mgmt'), true);
  assert.equal(isModuleClosed('service'), false);
  const people = [
    { role: 'admin' },
    { role: 'secretary' },
    { role: 'viewer' },
    { role: 'ae', extraCaps: ['mgmt:view', 'mgmt:edit'] },
    { role: 'pd', department: 'PD' },
    { role: 'pc', department: 'PC' },
  ];
  for (const user of people) {
    assert.equal(canAccessMgmt(user), false, `mgmt ${user.role}`);
    assert.equal(canViewProduction(user), false, `production view ${user.role}`);
    assert.equal(canEditProduction(user), false, `production edit ${user.role}`);
  }
  // กติกาเดิมยังอยู่ครบสำหรับวันที่เปิดคืน — ปิดที่สวิตช์ ไม่ได้ลบกติกา
  assert.equal(mgmtAccessRule({ role: 'secretary' }), true);
  assert.equal(productionViewRule({ role: 'pd', department: 'PD' }), true);
  assert.equal(productionEditRule({ role: 'pd', department: 'PD' }), true);
});

test('mgmt caps are grantable per-user (whitelist)', () => {
  assert.ok(GRANTABLE_CAPS.includes('mgmt:view'));
  assert.ok(GRANTABLE_CAPS.includes('mgmt:edit'));
  assert.deepEqual(sanitizeExtraCaps(['mgmt:view', 'mgmt:edit', 'users:manage']), ['mgmt:view', 'mgmt:edit']);
});

// ⚠️ `issues:report` (mig 0223) อยู่ใน UNIVERSAL_CAPS — ทุก role ถือเสมอโดยเจตนา
// จึงต้องอยู่ท้ายลิสต์ของทุกเคสที่เทียบ capsFor แบบเป๊ะ ๆ · ไม่ใช่การรั่วของสิทธิ์:
// มันเปิดแค่ "แจ้งปัญหาระบบของตัวเอง" ซึ่งด่านจริง (canReadIssueRow) ยังคัดว่า
// เห็นได้เฉพาะเรื่องที่ตัวเองแจ้ง
test('secretary holds the mgmt caps + read-only products (no tax/pm/master leak)', () => {
  assert.deepEqual(capsFor('secretary'), ['mgmt:view', 'mgmt:edit', 'products:view', 'issues:report']);
  assert.equal(can('secretary', 'pm:view'), false);
  assert.equal(can('secretary', 'customers:view'), false);
  assert.equal(can('secretary', 'users:manage'), false);
  assert.equal(can('secretary', 'mgmt:edit'), true);
  // มติ 2026-07-20: อ่านแคตตาล็อกสินค้าได้ แต่แก้ไม่ได้ และไม่เห็นต้นทุน/มาร์จิ้น
  assert.equal(can('secretary', 'products:view'), true);
  assert.equal(can('secretary', 'products:edit'), false);
  assert.equal(can('secretary', 'products:margin'), false);
});

test('marketing holds the lead cap + read-only products, nothing else', () => {
  assert.deepEqual(capsFor('marketing'), ['salesplan:lead', 'products:view', 'issues:report']);
  assert.equal(can('marketing', 'salesplan:view'), false);
  assert.equal(can('marketing', 'customers:view'), false);
  assert.equal(can('marketing', 'products:view'), true);
  assert.equal(can('marketing', 'products:edit'), false);
  assert.equal(can('marketing', 'products:margin'), false);
});

test('sales targets are limited to admin and sales head', () => {
  assert.equal(can('admin', 'salesplan:target'), true);
  assert.equal(can('ae_supervisor', 'salesplan:target'), true);
  assert.equal(can('senior_ae', 'salesplan:target'), false);
  assert.equal(can('ac', 'salesplan:target'), false);
  assert.equal(can('ae', 'salesplan:target'), false);
});

test('viewer: sees every module read-only, but can never write', () => {
  // Holds every :view capability across all modules...
  for (const cap of [
    'customers:view', 'products:view', 'ra:view', 'history:view',
    'pm:view', 'salesplan:view', 'sahamit:view', 'mgmt:view',
  ]) {
    assert.equal(can('viewer', cap), true, `viewer should hold ${cap}`);
  }
  // ...at 'all'-team view scope (sees every team's records)...
  assert.equal(viewScope('viewer'), 'all');
  // ...but holds NO write/act/delete/approve/manage capability.
  for (const cap of [
    'customers:edit', 'customers:delete', 'products:edit', 'products:delete',
    'sales:act', 'ra:approve', 'pm:edit', 'salesplan:edit',
    'salesplan:target', 'salesplan:review', 'sahamit:edit', 'mgmt:edit',
    'users:manage', 'master:manage', 'audit:view', 'products:margin',
  ]) {
    assert.equal(can('viewer', cap), false, `viewer must NOT hold ${cap}`);
  }
  // Edit/delete scope is 'none' everywhere → row-level writes are refused too.
  const viewer = { role: 'viewer', id: 'v', team: null };
  assert.equal(editScope('viewer'), 'none');
  assert.equal(deleteScope('viewer', 'orders'), 'none');
  assert.equal(canEditRecord(viewer, 'orders', { team: 'KA', ownerId: 'x' }), false);
  assert.equal(canDeleteRecord(viewer, 'orders', { team: 'KA', ownerId: 'x' }), false);
  // SAHAMIT is team-gated (KA) for sales roles, but the whole-system observer
  // sees it despite having no team (writes still blocked by lack of sahamit:edit).
  assert.equal(canAccessSahamit('viewer', null), true);
  // PM: viewer never edits a project task — not even one assigned to it, and not
  // the plan (pmEditScope 'none'). Guards the 'workflow' tier that pm:view opens.
  assert.equal(pmEditScope('viewer'), 'none');
  assert.equal(pmTaskEditTier({ role: 'viewer', id: 'v' }, { assigneeId: 'v' }, { ownerId: 'x' }), 'none');
  // Sales Task KPI dashboard is read-only oversight → the monitor sees it too.
  assert.equal(canSeeTaskKpi('viewer'), true);
});

test('canSeeTaskKpi: oversight roles + read-only monitor, not the rank-and-file', () => {
  assert.equal(canSeeTaskKpi('admin'), true);
  assert.equal(canSeeTaskKpi('ae_supervisor'), true);
  assert.equal(canSeeTaskKpi('senior_ae'), true);
  assert.equal(canSeeTaskKpi('viewer'), true);
  assert.equal(canSeeTaskKpi('ae'), false);
  assert.equal(canSeeTaskKpi('ac'), false);
  assert.equal(canSeeTaskKpi('pc'), false);
  assert.equal(canSeeTaskKpi('ra'), false);
});

test('viewer: cost/margin stays a per-user grant (ติ๊กเปิดสิทธิ like RA)', () => {
  const plain = { role: 'viewer' };
  const granted = { role: 'viewer', extraCaps: ['products:margin'] };
  // off by default...
  assert.equal(canUser(plain, 'products:margin'), false);
  // ...but an admin may tick the grant (products:margin is whitelisted)...
  assert.ok(GRANTABLE_CAPS.includes('products:margin'));
  assert.deepEqual(sanitizeExtraCaps(['products:margin']), ['products:margin']);
  // ...and then the viewer sees cost/margin, RA-style — without gaining any write cap.
  assert.equal(canUser(granted, 'products:margin'), true);
  assert.equal(canUser(granted, 'products:edit'), false);
  assert.equal(canUser(granted, 'ra:approve'), false);
});

test('admin read surfaces (audit/users) are grantable per-user — read only, no write escalation', () => {
  // both are whitelisted grants now...
  assert.ok(GRANTABLE_CAPS.includes('audit:view'));
  assert.ok(GRANTABLE_CAPS.includes('users:view'));
  assert.deepEqual(sanitizeExtraCaps(['audit:view', 'users:view']), ['audit:view', 'users:view']);
  // ...but the admin WRITE caps stay ungrantable (defense against escalation).
  assert.deepEqual(sanitizeExtraCaps(['users:manage', 'master:manage']), []);

  // A viewer with the ticks gains the read windows...
  const viewer = { role: 'viewer', extraCaps: ['audit:view', 'users:view'] };
  assert.equal(canUser(viewer, 'audit:view'), true);
  assert.equal(canUser(viewer, 'users:view'), true);
  // ...but NEVER the account-management write cap — users:view ≠ users:manage.
  assert.equal(canUser(viewer, 'users:manage'), false);
  assert.equal(canUser(viewer, 'master:manage'), false);
  // a plain viewer (no grant) sees neither
  assert.equal(canUser({ role: 'viewer' }, 'audit:view'), false);
  assert.equal(canUser({ role: 'viewer' }, 'users:view'), false);
});

test('rd: reads deals/projects everywhere, works its own queue, never edits sales data', () => {
  // Reads the sales spine + master data + PM...
  for (const cap of ['salesplan:view', 'pm:view', 'customers:view', 'products:view']) {
    assert.equal(can('rd', cap), true, `rd should hold ${cap}`);
  }
  // ...at 'all'-team view scope (full context to answer Sales' inquiries)...
  assert.equal(viewScope('rd'), 'all');
  // ...but never writes deals/plans and never sees cost margin or tax/sahamit/mgmt.
  for (const cap of [
    'salesplan:edit', 'salesplan:lead', 'salesplan:target', 'pm:edit',
    'customers:edit', 'products:edit', 'products:margin', 'sales:act',
    'ra:view', 'ra:approve', 'history:view', 'sahamit:view', 'mgmt:view',
    'users:manage', 'master:manage', 'audit:view',
  ]) {
    assert.equal(can('rd', cap), false, `rd must NOT hold ${cap}`);
  }
  assert.equal(editScope('rd'), 'none');
  assert.equal(pmEditScope('rd'), 'none');
  assert.equal(deleteScope('rd', 'orders'), 'none');

  // RD can switch between its own queue and the whole RD department queue.
  assert.deepEqual(pmTaskScopes('rd'), ['mine', 'team']);
  const rd = { id: 'r1', role: 'rd', team: null, department: 'RD' };
  assert.equal(canAssignTask(rd, { id: 'r1', team: null }), true);
  assert.equal(canAssignTask(rd, { id: 'x2', team: 'KA' }), false);
  assert.equal(canPullTask(rd, { assigneeId: 'x2', status: 'Pending' }, 'KA'), false);

  // Workflow tier: a project step assigned to the RD department (or to them
  // personally) is theirs to update — same rule as staff.
  assert.equal(pmTaskEditTier(rd, { assigneeId: null, role: 'RD' }, { ownerId: 'u2' }), 'workflow');
  assert.equal(pmTaskEditTier(rd, { assigneeId: 'r1', role: 'SA' }, { ownerId: 'u2' }), 'workflow');
  assert.equal(pmTaskEditTier(rd, { assigneeId: null, role: 'PC' }, { ownerId: 'u2' }), 'none');

  // Sales KPI dashboards stay Sales' own (RD is measured separately).
  assert.equal(canSeeTaskKpi('rd'), false);
  // ...and the RD dashboard/KPI is its own surface: rd + oversight only.
});

test('rd: assigns and pulls tasks within its own department only', () => {
  const rd = { id: 'r1', role: 'rd', team: null, department: 'RD' };
  // มอบหมายให้เพื่อนร่วมฝ่าย RD ได้ (2 คนสลับ/แบ่งงานกันเอง)
  assert.equal(canAssignTask(rd, { id: 'r2', team: null, department: 'RD' }), true);
  // ข้ามฝ่าย/ไปหาฝ่ายขายไม่ได้ — ฝ่ายขายก็มอบตรงให้ RD ไม่ได้ (ต้องผ่าน inquiry)
  assert.equal(canAssignTask(rd, { id: 'p1', team: null, department: 'PC' }), false);
  assert.equal(canAssignTask({ id: 'a1', role: 'ae', team: 'KA' }, { id: 'r1', team: null, department: 'RD' }), false);
  // ดึงงาน: เฉพาะงานของคนฝ่ายเดียวกัน
  const openTask = { assigneeId: 'r2', status: 'Pending' };
  assert.equal(canPullTask(rd, openTask, null, 'RD'), true);
  assert.equal(canPullTask(rd, openTask, null, 'PC'), false);
  assert.equal(canPullTask(rd, openTask, 'KA', null), false);
});

test('pmTaskEditTier: none for outsiders', () => {
  // senior_ae on another team's project, not the assignee
  assert.equal(pmTaskEditTier({ role: 'senior_ae', team: 'ODM', id: 's' }, { assigneeId: 'x', role: 'SA' }, { team: 'KA', ownerId: 'o' }), 'none');
  // ae who neither owns the project nor is the assignee
  assert.equal(pmTaskEditTier({ role: 'ae', id: 'u1' }, { assigneeId: 'u9' }, { ownerId: 'u2' }), 'none');
  // staff in a different department than the step
  assert.equal(pmTaskEditTier({ role: 'pc', id: 'p', department: 'PC' }, { assigneeId: null, role: 'QC' }, { ownerId: 'u2' }), 'none');
  // RA has no pm:view → never edits PM tasks
  assert.equal(pmTaskEditTier({ role: 'ra', id: 'l' }, { assigneeId: 'l', role: 'RA' }, { ownerId: 'l' }), 'none');
});

// ── สิทธิ์อนุมัติข้อมูลหลัก (มติผู้ใช้ 2026-07-17: รวมศูนย์ที่ AE Supervisor) ──
test('canApproveMasterData: เฉพาะ AE Supervisor (+ admin break-glass)', () => {
  assert.equal(canApproveMasterData('ae_supervisor'), true);
  assert.equal(canApproveMasterData('admin'), true);
  // senior_ae เคยอนุมัติของทีมตัวเองได้ — ตัดออกแล้ว
  assert.equal(canApproveMasterData('senior_ae'), false);
  for (const role of ['ae', 'ac', 'marketing', 'ra', 'rd', 'viewer', 'pc', 'pd', 'wh', 'qc', 'ts', 'secretary']) {
    assert.equal(canApproveMasterData(role), false, `${role} ต้องอนุมัติไม่ได้`);
  }
});

// ── แก้เลข AR ที่ระบบออกให้ (มติผู้ใช้ 2026-08-24) ──────────────────────────
// admin เท่านั้น — **ห้ามกลายเป็น isSuperuser** ไม่งั้นหัวหน้าฝ่ายขายซึ่งทำงานกับ
// ทะเบียนนี้ทุกวันจะแก้รหัสบนเอกสารที่ออกไปแล้วได้เอง (ผลลัพธ์เรียกคืนไม่ได้)
test('canEditIssuedMasterCode: admin เท่านั้น ไม่รวมหัวหน้าฝ่ายขาย', () => {
  assert.equal(canEditIssuedMasterCode('admin'), true);
  assert.equal(canEditIssuedMasterCode('ae_supervisor'), false);
  for (const role of ['senior_ae', 'ae', 'ac', 'marketing', 'ra', 'rd', 'finance', 'executive', 'viewer', 'pc', 'pd', 'wh', 'qc', 'ts', 'secretary']) {
    assert.equal(canEditIssuedMasterCode(role), false, `${role} ต้องแก้รหัสที่ระบบออกให้ไม่ได้`);
  }
});

// ── role executive (ผู้บริหาร) — ระบบขอราคาผลิต PR1, มติ 2026-07-22 ──
test('executive: อยู่ในทะเบียน role/ฝ่าย EX และผ่าน validateIdentity', () => {
  assert.ok(ROLES.includes('executive'));
  assert.ok(ROLE_LABELS.executive);
  assert.ok(DEPARTMENTS.includes('EX'));
  assert.deepEqual(rolesForDepartment('EX'), ['executive']);
  assert.equal(departmentFor('executive'), 'EX');
  // ไม่ใช่ role ที่ผูกทีม → ห้ามมีทีม, ฝ่ายต้องเป็น EX เท่านั้น
  assert.equal(validateIdentity('executive', null, 'EX'), null);
  assert.equal(validateIdentity('executive', null, null), null); // ใช้ฝ่ายตั้งต้น
  assert.ok(validateIdentity('executive', 'KA', 'EX'));          // มีทีม = ผิด
  assert.ok(validateIdentity('executive', null, 'SA'));          // ฝ่ายไม่ตรง = ผิด
});

test('executive: observer เต็มระบบเหมือน viewer + costing:approve เท่านั้น', () => {
  const exec = { role: 'executive' };
  // ได้ :view ครบเท่า viewer ทุกตัว
  for (const cap of capsFor('viewer')) {
    assert.ok(can('executive', cap), `executive ต้องมี ${cap} เหมือน viewer`);
  }
  assert.ok(can('executive', 'costing:view'));
  assert.ok(can('executive', 'costing:approve'));
  // เขียนอะไรไม่ได้เลยนอกเส้นอนุมัติ
  for (const cap of ['customers:edit', 'products:edit', 'sales:act', 'pm:edit',
    'salesplan:edit', 'sahamit:edit', 'mgmt:edit', 'costing:edit', 'costing:quote',
    'users:manage', 'master:manage', 'ra:approve']) {
    assert.equal(can('executive', cap), false, `executive ต้องไม่มี ${cap}`);
  }
  assert.equal(viewScope('executive'), 'all');
  assert.equal(editScope('executive'), 'none');
  assert.equal(pmEditScope('executive'), 'none');
  assert.equal(deleteScope('executive', 'orders'), 'none');
  assert.equal(canAccessSahamit('executive', null), true);
  assert.equal(mgmtAccessRule(exec), true);
  assert.equal(canAccessMgmt(exec), false); // ⛔ ปิดแล้ว (มติ 2026-11-13)
  assert.deepEqual(pmTaskScopes('executive'), ['all']);
  // งานที่มอบให้ observer ก็ยังแก้ไม่ได้
  assert.equal(pmTaskEditTier({ id: 'x', role: 'executive' }, { assigneeId: 'x' }, {}), 'none');
});

test('executive: ไม่มี products:margin — กำไรโรงงานเป็นระบบสรรพสามิต คนละส่วน', () => {
  const exec = { role: 'executive' };
  assert.equal(canUser(exec, 'products:margin'), false);
  const redacted = redactProductMargin(exec, {
    id: 'p1', costPrice: 100, materialCost: 65, laborCost: 5, shippingCost: 1, factoryProfit: 29,
  });
  for (const f of ['materialCost', 'laborCost', 'shippingCost', 'factoryProfit']) {
    assert.equal(redacted[f], undefined, `${f} ต้องถูกตัด`);
  }
  assert.equal(redacted.costPrice, undefined); // ไม่มีทั้ง margin และ products:edit
  // ยังเปิดให้ grant รายคนได้ถ้าวันหน้าจำเป็น
  assert.ok(GRANTABLE_CAPS.includes('products:margin'));
});

test('finance (FN) เห็นราคาผลิต แต่ไม่เห็นโครงสร้างต้นทุน/กำไร (products:cost)', () => {
  const fn = { role: 'finance' };
  assert.equal(canUser(fn, 'products:cost'), true);
  assert.equal(canUser(fn, 'products:margin'), false);
  assert.equal(canSeeProductCostUser({ role: 'finance' }), true);
  const redacted = redactProductMargin(fn, {
    id: 'p1', costPrice: 100, materialCost: 65, laborCost: 5, shippingCost: 1, factoryProfit: 29,
  });
  assert.equal(redacted.costPrice, 100); // ราคาผลิตต้องรอด
  for (const f of ['materialCost', 'laborCost', 'shippingCost', 'factoryProfit']) {
    assert.equal(redacted[f], undefined, `${f} ต้องถูกตัด`);
  }
});

// ฝ่ายที่ไม่ควรเห็นราคาผลิต — กันไม่ให้ cap ใหม่หลุดไปติดใครโดยไม่ตั้งใจ
test('ราคาผลิตยังปิดสำหรับ staff / rd / viewer / marketing / secretary', () => {
  for (const role of ['pc', 'pd', 'wh', 'qc', 'ts', 'rd', 'viewer', 'marketing', 'secretary', 'executive']) {
    assert.equal(canSeeProductCostUser({ role }), false, role);
  }
  for (const role of ['ae', 'ac', 'senior_ae', 'ae_supervisor', 'ra', 'admin', 'finance']) {
    assert.equal(canSeeProductCostUser({ role }), true, role);
  }
});

test('isReadOnlyObserver: viewer + executive เท่านั้น', () => {
  assert.equal(isReadOnlyObserver('viewer'), true);
  assert.equal(isReadOnlyObserver('executive'), true);
  for (const role of ['admin', 'ae_supervisor', 'senior_ae', 'ac', 'ae', 'ra', 'rd', 'pc', 'pd', 'wh', 'qc', 'ts', 'marketing', 'secretary']) {
    assert.equal(isReadOnlyObserver(role), false, role);
  }
});

test('costing: ใครเห็นใบ / ใครตอบราคา / ใครอนุมัติ', () => {
  const exec = { role: 'executive' };
  const sa = { role: 'ae', team: 'KA' };
  const rd = { role: 'rd', department: 'RD' };
  const pc = { role: 'pc', department: 'PC' };
  const wh = { role: 'wh', department: 'WH' };

  // เห็นใบ: ฝ่ายขาย + RD + PC + ผู้บริหาร; ฝ่ายอื่นที่ถือ cap ผ่าน role staff ต้องไม่เห็น
  for (const u of [exec, sa, rd, pc]) assert.equal(canViewCosting(u), true, u.role + (u.department || ''));
  assert.equal(canViewCosting(wh), false, 'staff ฝ่าย WH ต้องไม่เห็นต้นทุน');
  assert.equal(canViewCosting({ role: 'qc', department: 'QC' }), false);
  assert.equal(canViewCosting({ role: 'marketing' }), false);

  // ตอบราคา: เฉพาะฝ่ายแหล่งราคา RD/PC — ฝ่ายขาย/ผู้บริหารกรอกแทนไม่ได้
  assert.equal(canQuoteCosting(rd), true);
  assert.equal(canQuoteCosting(pc), true);
  assert.equal(canQuoteCosting(wh), false);
  assert.equal(canQuoteCosting(sa), false);
  assert.equal(canQuoteCosting(exec), false);

  // อนุมัติราคาผลิต: ผู้บริหารคนเดียว + admin break-glass (มติ: ไม่มีอนุมัติซ้อน)
  assert.equal(canApproveCosting(exec), true);
  assert.equal(canApproveCosting({ role: 'admin' }), true);
  for (const u of [sa, rd, pc, { role: 'ae_supervisor' }, { role: 'senior_ae' }, { role: 'viewer' }]) {
    assert.equal(canApproveCosting(u), false, `${u.role} ต้องอนุมัติราคาผลิตไม่ได้`);
  }
});

test('costing: หัวหน้าฝ่ายขายประกอบใบได้ แต่ไม่อนุมัติ/ไม่ตอบราคาแทนฝ่ายอื่น', () => {
  assert.ok(can('ae_supervisor', 'costing:view'));
  assert.ok(can('ae_supervisor', 'costing:edit'));
  assert.equal(can('ae_supervisor', 'costing:approve'), false);
  assert.equal(can('ae_supervisor', 'costing:quote'), false);
  // ฝ่ายขายทุกระดับประกอบใบได้
  for (const role of ['senior_ae', 'ac', 'ae']) {
    assert.ok(can(role, 'costing:edit'), role);
    assert.equal(can(role, 'costing:approve'), false, role);
  }
});

// 🐞 24/12: AE กด "ยื่นให้ RA" บนทะเบียนที่ AC ทีมเดียวกันสร้าง แล้วได้ forbidden — ด่านแก้ถอยไป editScope('ae') = 'own'
// ทั้งที่ปุ่มเปิดให้กด และ AE คนเดียวกัน **ลบ** ร่างใบนั้นได้ · แก้/ยื่นต้องกว้างเท่าลบ: ทั้งทีม แต่ไม่ข้ามทีม
test('แก้/ยื่นทะเบียน: ทุก role ฝ่ายขายทำของทีมตัวเองได้ (ไม่ต้องเป็นคนสร้าง) ข้ามทีมไม่ได้', () => {
  const reg = { team: 'KA', ownerId: 'u-ac' };
  for (const role of ['ae', 'ac', 'senior_ae', 'senior_ac']) {
    const mate = { role, id: 'u2', team: 'KA' };
    assert.equal(canEditRecord(mate, 'registrations', reg), true, role);
    assert.equal(canEditRecord(mate, 'registrations', reg), canDeleteRecord(mate, 'registrations', reg), `${role} แก้ = ลบ`);
    assert.equal(canEditRecord({ role, id: 'u2', team: 'ODM' }, 'registrations', reg), false, `${role} ข้ามทีม`);
    assert.equal(canEditRecord({ role, id: 'u2', team: 'ODM' }, 'registrations', { team: null, ownerId: 'u-ac' }), true, `${role} ใบไร้ทีม`);
  }
  for (const role of ['viewer', 'executive', 'marketing', 'finance']) {
    assert.equal(canEditRecord({ role, id: 'v', team: 'KA' }, 'registrations', reg), false, role);
  }
  // ใบยื่นกรม (orders) ไม่เปลี่ยน — AE ยังแก้ได้เฉพาะใบของตัวเอง
  assert.equal(canEditRecord({ role: 'ae', id: 'u2', team: 'KA' }, 'orders', reg), false);
});

// ── แก้ไขข้อมูลหลัก: ยึด "ทีมที่ดูแลลูกค้า" (Option A, มติ 2026-07-21) ──
test('caretakerTeamsOf: teams[] เป็นหลัก, fallback team เดี่ยว, ว่าง = teamless', () => {
  assert.deepEqual(caretakerTeamsOf({ teams: ['KA', 'ODM'] }), ['KA', 'ODM']);
  assert.deepEqual(caretakerTeamsOf({ teams: [], team: 'KA' }), ['KA']); // legacy pre-0037
  assert.deepEqual(caretakerTeamsOf({ team: 'SV' }), ['SV']);
  assert.deepEqual(caretakerTeamsOf({ teams: [], team: null }), []);      // teamless
  assert.deepEqual(caretakerTeamsOf(null), []);
});

test('canViewRecord: ลูกค้า + สินค้า = แคตตาล็อกกลาง เห็นได้ทุก role/ทุกทีม', () => {
  const odmAe = { role: 'ae', id: 'u1', team: 'ODM' };
  // สินค้าที่ทีม KA เป็นคนสร้าง — ODM ต้องเปิดหน้าดูได้ (ไม่ 404) เหมือนลูกค้า
  assert.equal(canViewRecord(odmAe, 'products', { team: 'KA', ownerId: 'x' }), true);
  assert.equal(canViewRecord(odmAe, 'customers', { team: 'KA' }), true);
  // teamless ก็เห็น
  assert.equal(canViewRecord(odmAe, 'products', { team: null }), true);
  // ทรัพยากรอื่น (orders) ยังคง team-scoped ตามเดิม
  assert.equal(canViewRecord(odmAe, 'orders', { team: 'KA', ownerId: 'x' }), false);
});

// 🐞 บั๊กจริง: ลิสต์เอกสารภาษีโชว์แถวไร้ทีมให้ทุกทีม (กฎ "ไม่มีทีม = ของกลาง") แต่ด่านราย
// record เทียบ `user.team === record.team` ตรง ๆ ซึ่งเป็น false เมื่อ team เป็น null →
// แถวเดียวกันที่เห็นในลิสต์ กดเข้าไป/กดอนุมัติ/กดลบ ได้ 404-403 · ผลจริงคือเอกสารที่ถูก
// ตีกลับไม่มีใครในฝ่ายขายแก้ได้เลย ต้องรออแดมิน
test('เอกสารภาษีที่ไม่มีทีม = ของกลาง ทุกทีมเห็น/แก้/ลบได้ (ด่านรายแถวตรงกับลิสต์)', () => {
  const odmAe = { role: 'ae', id: 'u1', team: 'ODM' };
  const odmSenior = { role: 'senior_ae', id: 'u2', team: 'ODM' };
  const teamless = { team: null, ownerId: 'someone-else' };

  for (const resource of ['orders', 'registrations']) {
    assert.equal(canViewRecord(odmAe, resource, teamless), true, `view ${resource}`);
    // แก้: senior_ae/ac คือสาย editScope 'team'
    assert.equal(canEditRecord(odmSenior, resource, teamless), true, `edit ${resource}`);
    // ลบ: senior_ae ลบ orders ได้ / registrations เปิดถึง ae — ทั้งคู่เป็น scope 'team'
    assert.equal(canDeleteRecord(odmSenior, resource, teamless), true, `delete ${resource}`);
  }
  assert.equal(canDeleteRecord(odmAe, 'registrations', teamless), true);

  // แถวที่ **มีทีม** ยังกันข้ามทีมเหมือนเดิม — กฎของกลางห้ามกลายเป็นประตูหลัง
  const kaRow = { team: 'KA', ownerId: 'someone-else' };
  for (const resource of ['orders', 'registrations']) {
    assert.equal(canViewRecord(odmAe, resource, kaRow), false, `view ${resource} ข้ามทีม`);
    assert.equal(canEditRecord(odmSenior, resource, kaRow), false, `edit ${resource} ข้ามทีม`);
    assert.equal(canDeleteRecord(odmSenior, resource, kaRow), false, `delete ${resource} ข้ามทีม`);
  }

  // scope 'own' (ae แก้ได้แค่ของตัวเอง) ห้ามได้สิทธิ์จากกฎนี้ — ไม่มีทีมไม่ได้ทำให้เป็นเจ้าของ
  assert.equal(editScope('ae'), 'own');
  assert.equal(canEditRecord({ role: 'ae', id: 'u1', team: 'ODM' }, 'orders', teamless), false);
  assert.equal(canEditRecord({ role: 'ae', id: 'u1', team: 'ODM' }, 'orders', { team: null, ownerId: 'u1' }), true);

  // viewer/marketing ที่ไม่มีสิทธิ์แก้อยู่แล้ว ห้ามได้สิทธิ์เพราะแถวไร้ทีม
  assert.equal(canEditRecord({ role: 'viewer', id: 'v', team: 'ODM' }, 'orders', teamless), false);
  assert.equal(canDeleteRecord({ role: 'viewer', id: 'v', team: 'ODM' }, 'orders', teamless), false);
  assert.equal(canDeleteRecord({ role: 'ac', id: 'c', team: 'ODM' }, 'orders', teamless), false); // ac ลบใบยื่นไม่ได้อยู่แล้ว

  // โครงการ/PM ไม่อยู่ในกฎนี้ (ยังไม่มีมติ) — แถวไร้ทีมของโครงการยังกันเหมือนเดิม
  assert.equal(canDeleteRecord(odmSenior, 'projects', teamless), false);
});

// บัญชีที่ role เป็นสายทีมแต่ `team = null` scope ไม่ได้ → ลิสต์ข้ามตัวกรองทิ้งแล้วโชว์ทุกแถว
// ด่านรายแถวต้องยอมให้ "เห็น" ตรงกัน ไม่งั้นได้ 404 บนแถวที่ลิสต์เพิ่งโชว์
test('คนที่ scope team แต่ไม่มีทีม: เห็นเอกสารภาษีได้ทั้งหมด แต่แก้/ลบยัง fail closed', () => {
  const noTeam = { role: 'senior_ae', id: 'u9', team: null };
  assert.equal(canViewRecord(noTeam, 'orders', { team: 'KA' }), true);
  assert.equal(canViewRecord(noTeam, 'registrations', { team: 'KA' }), true);
  assert.equal(canEditRecord(noTeam, 'orders', { team: 'KA' }), false);
  assert.equal(canDeleteRecord(noTeam, 'orders', { team: 'KA' }), false);
  // แถวไร้ทีมยังแก้ได้ (กฎของกลางเป็นคนละข้อ ผูกกับตัวแถว)
  assert.equal(canEditRecord(noTeam, 'orders', { team: null }), true);
});

test('canEditRecord (customers): ทั้งทีมที่ดูแลแก้ได้ รวม AE — กันข้ามทีม', () => {
  const kaCustomer = { teams: ['KA'] };
  for (const role of ['senior_ae', 'ac', 'ae']) {
    // อยู่ทีม KA → แก้ลูกค้า KA ได้ (AE ก็ได้ ไม่จำกัดเฉพาะ ownerId ตัวเอง)
    assert.equal(canEditRecord({ role, id: 'me', team: 'KA' }, 'customers', kaCustomer), true, `KA ${role}`);
    // อยู่ทีม ODM → แก้ลูกค้า KA ไม่ได้ (กันข้ามทีม)
    assert.equal(canEditRecord({ role, id: 'me', team: 'ODM' }, 'customers', kaCustomer), false, `ODM ${role}`);
  }
  // superuser ข้ามทีมได้
  assert.equal(canEditRecord({ role: 'ae_supervisor', id: 's' }, 'customers', kaCustomer), true);
  assert.equal(canEditRecord({ role: 'admin', id: 'a' }, 'customers', kaCustomer), true);
  // ไม่มี cap edit → แก้ไม่ได้ (defense-in-depth)
  assert.equal(canEditRecord({ role: 'viewer', id: 'v', team: 'KA' }, 'customers', kaCustomer), false);
  assert.equal(canEditRecord({ role: 'marketing', id: 'm', team: 'KA' }, 'customers', kaCustomer), false);
  // RA แก้ทะเบียนลูกค้าไม่ได้ (ไม่มี customers:edit; bypass ra:approve ไม่ครอบ customers)
  assert.equal(canEditRecord({ role: 'ra', id: 'l', extraCaps: [] }, 'customers', kaCustomer), false);
});

test('canEditRecord (products): ยึดทีมของลูกค้าเจ้าของ (caller ส่ง caretakerTeams)', () => {
  const product = { team: 'ODM', ownerId: 'creator' }; // product.team = คนสร้าง (ไม่ใช้)
  // ลูกค้าเจ้าของดูแลโดย KA → KA ทุกตำแหน่งแก้ได้ (แม้ product.team = ODM)
  for (const role of ['senior_ae', 'ac', 'ae']) {
    assert.equal(canEditRecord({ role, id: 'me', team: 'KA' }, 'products', product, ['KA']), true, `KA ${role}`);
    assert.equal(canEditRecord({ role, id: 'me', team: 'SV' }, 'products', product, ['KA']), false, `SV ${role}`);
  }
  // teamless (ลูกค้าไร้ทีม) = ส่วนกลาง → ใครมี cap ก็แก้ได้
  assert.equal(canEditRecord({ role: 'ae', id: 'me', team: 'SV' }, 'products', product, []), true);
  // UNRESOLVED (caller ลืมส่ง) → fail closed
  assert.equal(canEditRecord({ role: 'senior_ae', id: 'me', team: 'KA' }, 'products', product), false);
  assert.equal(canEditRecord({ role: 'senior_ae', id: 'me', team: 'KA' }, 'products', product, undefined), false);
  // superuser + RA(approve) ข้ามได้เหมือนเดิม (ไม่ต้องพึ่ง caretakerTeams)
  assert.equal(canEditRecord({ role: 'ae_supervisor', id: 's' }, 'products', product), true);
  assert.equal(canEditRecord({ role: 'ra', id: 'l' }, 'products', product), true);
  // viewer แก้ไม่ได้แม้ teamless
  assert.equal(canEditRecord({ role: 'viewer', id: 'v', team: 'KA' }, 'products', product, []), false);
});

test('canAccessRd: ฝ่าย RD จริง + admin — ไม่ใช่หัวหน้าฝ่ายขาย', () => {
  // บ้านของฝ่าย ไม่ใช่ของ role (ม-48) — AE Sup ยังกดรับเรื่องแทนได้ แค่ไม่มีเมนู
  assert.equal(canAccessRd({ role: 'rd', department: 'RD' }), true);
  assert.equal(canAccessRd({ role: 'ae_supervisor' }), false);
  assert.equal(canAccessRd({ role: 'ae', team: 'ODM' }), false);
  assert.equal(canAccessRd({ role: 'viewer' }), false);
  // admin ถือ requests:answer ตั้งแต่ 2026-08-28 (มติ "admin ทำได้ทุกอย่าง") —
  // แต่ด่านจริงของโมดูลยังเป็น **ฝ่าย** ไม่ใช่ cap: canAccessRd ให้ admin ผ่าน
  // ด้วยทางลัด role === 'admin' ไม่ใช่เพราะถือ cap
  assert.equal(can('admin', 'requests:answer'), true);
  assert.equal(canAccessRd({ role: 'admin' }), true);
  // ⚠️ หัวหน้าฝ่ายขายต้องไม่ได้ cap นี้ติดมือไปด้วยตอน admin ได้เพิ่ม
  assert.equal(can('ae_supervisor', 'requests:answer'), false);
  assert.equal(can('ae_supervisor', 'users:view'), false);
  // PC ถือ requests:answer เหมือน RD — ด่านฝ่ายเป็นตัวแยกว่าใครตอบคำร้องของใคร
  assert.equal(can('pc', 'requests:answer'), true);
  // ⭐ ฝ่ายโรงงานที่ไม่รับคำร้อง ไม่มี cap นี้แล้วตั้งแต่ชั้น role (เดิมถือผ่าน `staff`)
  for (const role of ['pd', 'wh', 'qc']) assert.equal(can(role, 'requests:answer'), false, role);
  /* ⭐ TS ถือ cap ตั้งแต่หัวข้อ "ประเมินพื้นที่" (mig 0314) — ด่านจริงยังเป็น **ฝ่าย**
     เหมือน RD/PC/FN ทุกประการ ⇒ ถือ cap แต่เข้าโมดูล RD ไม่ได้
     ⚠️ ตั้งแต่แยกตำแหน่ง (2026-08-30) **คนรับเรื่องคือ Planner/หัวหน้า** ไม่ใช่ทุกคนในฝ่าย —
        เจ้าหน้าที่หน้างานไม่ต้องรับใบคำร้อง เขารับงานจากนัดที่ถูกลงคิวให้แล้ว */
  assert.equal(can('ts_planner', 'requests:answer'), true);
  assert.equal(can('ts_manager', 'requests:answer'), true);
  assert.equal(can('ts', 'requests:answer'), false);
  assert.equal(canAccessRd({ role: 'ts', department: 'TS' }), false);
  assert.equal(canAccessRd({ role: 'ts_manager', department: 'TS' }), false);
  assert.equal(canAccessRd({ role: 'rd', department: 'RD' }), true);
  assert.equal(canAccessRd({ role: 'pc', department: 'PC' }), false);
  assert.equal(canAccessRd(null), false);
});

// ── ผู้ใช้อยู่ได้หลายทีม (มติผู้ใช้ 2026-08-11) ─────────────────────────────
// "ฝ่ายขาย Account Executive อยู่ ODM กับ Service" — ของเดิม 1 คน = 1 ทีมตายตัว
// คนแบบนี้จึงต้องเปิดบัญชีซ้ำ หรือถูกตัดไม่ให้เห็นงานอีกทีมไปเลย
//
// สัญญาสองชั้นที่ห้ามปนกัน:
//   teams[] = ขอบเขต (เห็น/แก้ได้กี่ทีม)  ·  team = ทีมหลัก (ของใหม่เข้าทีมไหน)
test('userTeams: teams[] มาก่อน, ถอยไป team เดี่ยว, ว่าง = ไม่มีทีม', () => {
  assert.deepEqual(userTeams({ team: 'ODM', teams: ['ODM', 'SV'] }), ['ODM', 'SV']);
  assert.deepEqual(userTeams({ team: 'ODM' }), ['ODM'], 'บัญชีเก่าที่ยังไม่มี teams');
  assert.deepEqual(userTeams({ team: 'ODM', teams: [] }), ['ODM'], 'teams ว่าง = ยังไม่ถูกตั้ง ไม่ใช่ถูกล้าง');
  assert.deepEqual(userTeams({}), []);
  assert.deepEqual(userTeams(null), []);
  // รับค่าดิบได้ด้วย (ด่านเก่าบางตัวส่ง team มาตรง ๆ)
  assert.deepEqual(userTeams('KA'), ['KA']);
  assert.deepEqual(userTeams(['KA', 'KA', 'SV']), ['KA', 'SV'], 'ซ้ำถูกยุบ');
});

test('primaryTeam / hasTeam: ทีมหลักคือทีมเดียว · hasTeam รับทั้งค่าเดียวและอาร์เรย์', () => {
  const dual = { role: 'ae', id: 'u1', team: 'ODM', teams: ['ODM', 'SV'] };
  assert.equal(primaryTeam(dual), 'ODM');
  assert.equal(primaryTeam({ teams: ['SV'] }), 'SV', 'ไม่มีทีมหลัก = ตัวแรกที่สังกัด');
  assert.equal(hasTeam(dual, 'SV'), true);
  assert.equal(hasTeam(dual, 'KA'), false);
  assert.equal(hasTeam(dual, ['KA', 'SV']), true, 'ตัดกันแค่ตัวเดียวก็พอ');
  assert.equal(hasTeam(dual, []), false);
  assert.equal(hasTeam(dual, null), false);
});

test('inScope/canViewRecord/canEditRecord: เห็นและแก้ได้ทุกทีมที่สังกัด — ทีมที่ไม่ได้สังกัดยังกัน', () => {
  const dualSenior = { role: 'senior_ae', id: 'u2', team: 'ODM', teams: ['ODM', 'SV'] };
  const odmOnly = { role: 'senior_ae', id: 'u3', team: 'ODM', teams: ['ODM'] };

  // แถวทีมเดี่ยว (orders/projects/registrations)
  assert.equal(canViewRecord(dualSenior, 'orders', { team: 'SV', ownerId: 'x' }), true);
  assert.equal(canEditRecord(dualSenior, 'orders', { team: 'SV', ownerId: 'x' }), true);
  assert.equal(canEditRecord(odmOnly, 'orders', { team: 'SV', ownerId: 'x' }), false, 'ไม่ได้สังกัด = แก้ไม่ได้');
  assert.equal(canEditRecord(dualSenior, 'orders', { team: 'KA', ownerId: 'x' }), false);

  // แถวหลายทีม (customers.teams[] — mig 0037): ตัดกันฝั่งไหนก็เข้าขอบเขต
  assert.equal(canEditRecord(dualSenior, 'customers', { teams: ['SV'] }), true);
  assert.equal(canEditRecord(dualSenior, 'customers', { teams: ['KA', 'SV'] }), true);
  assert.equal(canEditRecord(odmOnly, 'customers', { teams: ['KA', 'SV'] }), false);
  // สินค้า: caller ส่งทีมที่ดูแลของลูกค้าเจ้าของมาเอง
  assert.equal(canEditRecord(dualSenior, 'products', { id: 'p1' }, ['SV']), true);
  assert.equal(canEditRecord(odmOnly, 'products', { id: 'p1' }, ['SV']), false);
});

test('ด่านทีมเฉพาะโมดูล: อยู่ KA ทีมใดทีมหนึ่งก็เข้าสหมิตรได้', () => {
  const kaPlus = { role: 'ae', id: 'u1', team: 'ODM', teams: ['ODM', 'KA'] };
  assert.equal(canAccessSahamit('ae', userTeams(kaPlus)), true);
  assert.equal(canAccessSahamit('ae', userTeams({ team: 'ODM', teams: ['ODM', 'SV'] })), false);
  // สัญญาเดิม (ส่ง team เดี่ยว) ต้องไม่พัง
  assert.equal(canAccessSahamit('ae', 'KA'), true);
  assert.equal(canAccessSahamit('ae', 'ODM'), false);
});

test('มอบหมาย/ดึงงาน: "ทีมเดียวกัน" = มีทีมร่วมกันอย่างน้อยหนึ่งทีม', () => {
  const dual = { id: 'a', role: 'ae', team: 'ODM', teams: ['ODM', 'SV'], department: 'SA' };
  const sv = { id: 'b', role: 'ae', team: 'SV', teams: ['SV'], department: 'SA' };
  const ka = { id: 'c', role: 'ae', team: 'KA', teams: ['KA'], department: 'SA' };
  assert.equal(canAssignTask(dual, sv), true);
  assert.equal(canAssignTask(sv, dual), true, 'ทิศไหนก็ต้องเท่ากัน');
  assert.equal(canAssignTask(dual, ka), false);

  const task = { id: 't', status: 'Open', ownerId: 'b', assigneeId: 'b' };
  assert.equal(canPullTask(dual, task, ['SV']), true);
  assert.equal(canPullTask(dual, task, 'SV'), true, 'respTeam เป็นค่าเดียวก็ได้');
  assert.equal(canPullTask(dual, task, 'KA'), false);
});

/* ⭐ **"ยังไม่ได้จัดเข้าทีม" เป็นสถานะที่ถูกต้อง** (มติผู้ใช้ 2026-09-06) — การจัดทีม
   ย้ายไปอยู่ที่ /sa/teams ที่เดียว หน้าผู้ใช้จึงสร้างบัญชีขายโดยยังไม่มีทีมได้
   ⚠️ ที่ยัง **ห้าม** คือทีมที่ไม่มีอยู่จริง และตำแหน่งนอกสายทีมที่ดันมีทีมติดมา */
test('validateIdentity: ตำแหน่งสายทีมเปิดบัญชีก่อนมีทีมได้ แต่ทีมที่ระบุต้องมีจริง', () => {
  assert.equal(validateIdentity('ae', ['ODM', 'SV'], 'SA'), null);
  assert.equal(validateIdentity('ae', 'ODM', 'SA'), null, 'ค่าเดียวยังใช้ได้');
  assert.equal(validateIdentity('ae', [], 'SA'), null, 'บัญชีใหม่ยังไม่ถูกจัดเข้าทีม');
  assert.match(validateIdentity('ae', ['ODM', 'XX'], 'SA'), /ทีมไม่ถูกต้อง/);
  assert.match(validateIdentity('ra', ['ODM'], 'RA'), /ไม่ต้องระบุทีม/);
});

/* ⭐ **แก้บัญชีโดยไม่ส่งทีมมา = ห้ามแตะทีม** (มติผู้ใช้ 2026-09-06 · หน้าผู้ใช้ถอดช่องทีมออก)
   🐞 ถ้าอ่าน body.team ตรง ๆ ทุกการแก้ชื่อ/เบอร์/สิทธิ์เสริมจะล้างทีมของคนนั้นทิ้ง
      แล้วเขาจะมองไม่เห็นข้อมูลอะไรเลย **โดยไม่มี error ให้ใครสังเกต** */
test('resolveTeamUpdate: ไม่ส่งทีมมา = เก็บของเดิม · ส่งมาว่าง = ตั้งใจถอดออก', () => {
  const meta = { team: 'SV', teams: ['ODM', 'SV'] };
  // แก้ชื่อ/สิทธิ์เสริมอย่างเดียว — ทีมต้องอยู่ครบเท่าเดิม
  assert.deepEqual(resolveTeamUpdate('ae', { role: 'ae' }, meta), { team: 'SV', teams: ['ODM', 'SV'], dropped: [] });
  // ส่งทีมมาจริง (สคริปต์/ทางฉุกเฉิน) — ยังเขียนทับได้เหมือนเดิม
  assert.deepEqual(resolveTeamUpdate('ae', { teams: ['KA'] }, meta), { team: 'KA', teams: ['KA'], dropped: [] });
  // ตั้งใจถอดออกจากทุกทีม ต่างจาก "ไม่ส่งมาเลย"
  assert.deepEqual(resolveTeamUpdate('ae', { teams: [] }, meta), { team: null, teams: [], dropped: [] });
  // เปลี่ยนไปตำแหน่งที่ไม่ผูกทีม — ต้องล้างจริง ไม่ใช่ค้างของเดิมไว้เงียบ ๆ
  assert.deepEqual(resolveTeamUpdate('viewer', { role: 'viewer' }, meta), { team: null, teams: [], dropped: [] });
  // บัญชีที่ยังไม่เคยมีทีม (เพิ่งเปิด) — แก้ชื่อแล้วต้องไม่ 400 และยังไม่มีทีมเหมือนเดิม
  assert.deepEqual(resolveTeamUpdate('ae', { role: 'ae' }, {}), { team: null, teams: [], dropped: [] });
});

test('resolveTeamAssignment: ทีมหลักต้องอยู่ในชุดที่สังกัดเสมอ · ตำแหน่งไม่ผูกทีมถูกล้าง', () => {
  assert.deepEqual(resolveTeamAssignment('ae', { team: 'SV', teams: ['ODM', 'SV'] }), { team: 'SV', teams: ['ODM', 'SV'], dropped: [] });
  // เรียงตาม TEAMS เสมอ ไม่ใช่ตามลำดับที่ติ๊ก — ป้ายบนจอจะได้ไม่สลับที่
  assert.deepEqual(resolveTeamAssignment('ae', { team: 'SV', teams: ['SV', 'ODM'] }).teams, ['ODM', 'SV']);
  // ติ๊กทีมหลักออก → ทีมหลักเลื่อนไปตัวแรก ไม่ค้างเป็นทีมที่ตัวเองไม่ได้อยู่
  assert.deepEqual(resolveTeamAssignment('ae', { team: 'KA', teams: ['ODM', 'SV'] }), { team: 'ODM', teams: ['ODM', 'SV'], dropped: [] });
  // ค่าขยะถูกทิ้ง · ไม่ส่ง teams มา = ใช้ทีมหลักเดี่ยว (บัญชีเก่า/ผู้เรียกสายเดิม)
  /* ⚠️ รหัสที่ไม่รู้จักต้องโผล่ใน `dropped` — ผู้เรียกจะได้ตีกลับให้ดัง ไม่ใช่ทิ้งเงียบ
     (มติ 2026-09-07: ทางเขียนเทียบทะเบียนสด บัญชีที่ไม่มีทีมคือจอว่างที่ไม่มี error) */
  assert.deepEqual(resolveTeamAssignment('ae', { team: 'ODM', teams: ['ODM', 'XX'] }), { team: 'ODM', teams: ['ODM'], dropped: ['XX'] });
  assert.deepEqual(resolveTeamAssignment('ae', { team: 'KA' }), { team: 'KA', teams: ['KA'], dropped: [] });
  // ตำแหน่งที่ไม่ผูกทีม: ต้องล้างทั้งสองช่อง ไม่งั้นสิทธิ์ทีมเดิมค้างหลังเปลี่ยน role
  assert.deepEqual(resolveTeamAssignment('viewer', { team: 'ODM', teams: ['ODM'] }), { team: null, teams: [], dropped: [] });
});

// ── ข้อ 4 ของรอบตรวจ: สถานะทีมที่ "เพี้ยนได้" ต้องเพี้ยนไม่ได้จริง ──────────
// ช่องใหม่ (teams[]) เพิ่มโอกาสตั้งค่าผิด — ที่อันตรายสุดคือ **ทีมหลักหลุดออกนอก
// ชุดที่สังกัด** เพราะของใหม่จะถูกบันทึกเข้าทีมที่เจ้าตัวมองไม่เห็น แล้วเงียบสนิท
// ทุกทางเขียน (POST/PATCH /api/users + ฟอร์ม) ผ่าน resolveTeamAssignment ตัวเดียว
// เทสต์นี้ตรึงว่า **ไม่ว่าส่งอะไรเข้ามา ผลลัพธ์ต้องสอดคล้องกันเสมอ**
test('resolveTeamAssignment: ผลลัพธ์สอดคล้องเสมอ ไม่ว่า input จะเพี้ยนแค่ไหน', () => {
  const junk = [null, undefined, '', 'XX', 'ODM', ['ODM', 'SV'], ['XX'], [], ['ODM', 'ODM'], ['SV', 'ODM']];
  for (const team of junk) {
    for (const teams of junk) {
      const out = resolveTeamAssignment('ae', { team, teams });
      assert.ok(out.teams.every((t) => TEAMS.includes(t)), `ทีมนอกรายการหลุด: ${JSON.stringify({ team, teams })}`);
      assert.equal(new Set(out.teams).size, out.teams.length, 'มีทีมซ้ำ');
      if (out.teams.length) {
        assert.ok(out.teams.includes(out.team), `ทีมหลัก ${out.team} ไม่อยู่ใน [${out.teams}]`);
      } else {
        assert.equal(out.team, null, 'ไม่มีทีมสังกัดแต่ยังมีทีมหลักค้าง');
      }
      // ตำแหน่งที่ไม่ผูกทีม ต้องถูกล้างทั้งสองช่องเสมอ — ไม่งั้นขอบเขตเดิมค้างหลังเปลี่ยน role
      assert.deepEqual(resolveTeamAssignment('viewer', { team, teams }), { team: null, teams: [], dropped: [] });
    }
  }
});

// ── เลือกทีมตอนสร้างงาน (มติผู้ใช้ 2026-08-11 รอบสาม) ──────────────────────
// ก่อนหน้านี้ของใหม่ถูกบันทึกเข้า "ทีมหลัก" เสมอ ⇒ ดีลที่ AE เปิดให้งานฝั่ง Services
// ไปโผล่ในยอด ODM ทั้งใบ ตัวเลขทีมกับงานจริงจึงเล่าคนละเรื่อง
//
// ⚠️ ด่านสำคัญที่สุดของช่องนี้: **เลือกทีมที่ตัวเองไม่ได้อยู่ไม่ได้** — ไม่งั้นยิง API
// ตรงแล้วโยนยอดเข้าทีมอื่นได้ทั้งที่มองไม่เห็นทีมนั้นด้วยซ้ำ
test('attributionTeam: เลือกได้เฉพาะทีมที่สังกัด · ค่าอื่นถอยเป็นทีมหลัก', () => {
  const dual = { role: 'ae', team: 'ODM', teams: ['ODM', 'SV'] };
  assert.equal(attributionTeam(dual, 'SV'), 'SV', 'ทีมรองของตัวเอง = เลือกได้');
  assert.equal(attributionTeam(dual, 'ODM'), 'ODM');
  assert.equal(attributionTeam(dual, 'KA'), 'ODM', 'ทีมที่ไม่ได้สังกัด = ถอยเป็นทีมหลัก');
  assert.equal(attributionTeam(dual, null), 'ODM', 'ไม่ส่งมา = ทีมหลัก (ผู้เรียกสายเก่า)');
  assert.equal(attributionTeam(dual, ''), 'ODM');

  // คนทีมเดียว: ไม่ว่าส่งอะไรมาก็ได้ทีมตัวเองเสมอ — พฤติกรรมเดิมไม่ขยับ
  const solo = { role: 'ae', team: 'KA', teams: ['KA'] };
  for (const requested of ['ODM', 'SV', null, '', 'XX']) {
    assert.equal(attributionTeam(solo, requested), 'KA', `solo + ${requested}`);
  }
  // คนไม่มีทีม (admin) — ไม่มีทีมให้ stamp ก็ต้องเป็น null ไม่ใช่ค่าที่ client ส่งมา
  assert.equal(attributionTeam({ role: 'admin' }, 'KA'), null);
  assert.equal(attributionTeam(null, 'KA'), null);
});

// ทีมของดีลตามเจ้าของ ไม่ใช่ตามคนกด — AC ที่อยู่ ODM มอบดีลให้ AE ทีม SV
// ต้องได้ดีลทีม SV ไม่ใช่ ODM (ไม่งั้นเจ้าของมองไม่เห็นดีลตัวเอง)
test('attributionTeam: อ้างอิง "คนที่จะเป็นเจ้าของงาน" ไม่ใช่คนกดสร้าง', () => {
  const actor = { role: 'ac', team: 'ODM', teams: ['ODM'] };
  const owner = { role: 'ae', team: 'SV', teams: ['SV', 'KA'] };
  assert.equal(attributionTeam(owner, 'KA'), 'KA');
  assert.equal(attributionTeam(owner, 'ODM'), 'SV', 'ทีมของคนกดไม่มีผลกับทีมของงาน');
  assert.equal(attributionTeam(actor, 'SV'), 'ODM');
});

// ── สร้างไซต์บริการ (มติผู้ใช้ 2026-08-29) ─────────────────────────────────
test('🔴 ฝ่ายขายสร้างไซต์ได้ แต่ยังแก้ไม่ได้ — สองสิทธิ์คนละตัว', () => {
  const ae = { role: 'ae', department: 'SA', team: 'ODM' };
  assert.equal(canCreateServiceSite(ae), true);
  // ⚠️ ต้องไม่พลอยได้สิทธิ์แก้ทั้งโมดูล (นัด/รอบ/เครื่อง/การผูกโซน)
  assert.equal(canEditService(ae), false);

  /* ฝ่าย TS ที่จัดงานได้ (Planner/หัวหน้า) และทีมขาย SV ยังสร้างได้เหมือนเดิม
     ⚠️ **เจ้าหน้าที่หน้างานสร้างไม่ได้** ตั้งแต่แยกตำแหน่ง (2026-08-30) — ไซต์เกิดจากใบคำร้อง
        ของฝ่ายขายเป็นหลัก และเจ้าหน้าที่ไม่ได้เป็นคนตอบว่าลูกค้าจะติดตั้งที่ไหน */
  assert.equal(canCreateServiceSite({ role: 'ts_planner', department: 'TS' }), true);
  assert.equal(canCreateServiceSite({ role: 'ts', department: 'TS' }), false);
  assert.equal(canCreateServiceSite({ role: 'ae', department: 'SA', team: 'SV', teams: ['SV'] }), true);
});

test('🔴 คนที่ไม่ใช่ฝ่ายขายและไม่ใช่ฝ่ายบริการ สร้างไซต์ไม่ได้ — แม้ถือ cap ครบ', () => {
  // viewer/executive ถือ customers:view + salesplan:view ครบ แต่เป็นสิทธิ์อ่านล้วน
  assert.equal(canCreateServiceSite({ role: 'viewer' }), false);
  assert.equal(canCreateServiceSite({ role: 'executive' }), false);
  /* 🐞 **สองตัวนี้เคยหลุด** ตอนที่ด่านถาม cap (`customers:view && salesplan:view`) —
     RD กับบัญชีถือ cap ทั้งคู่ไว้อ่านดีลตอนตอบคำร้อง ⇒ กดปุ่มได้แล้วเจอ forbidden ดิบ */
  assert.equal(canCreateServiceSite({ role: 'rd', department: 'RD' }), false);
  assert.equal(canCreateServiceSite({ role: 'finance', department: 'FN' }), false);
  // ฝ่ายโรงงานไม่เกี่ยวกับงานบริการเลย
  assert.equal(canCreateServiceSite({ role: 'wh', department: 'WH' }), false);
  assert.equal(canCreateServiceSite({ role: 'qc', department: 'QC' }), false);
  assert.equal(canCreateServiceSite({ role: 'pc', department: 'PC' }), false);
  assert.equal(canCreateServiceSite({ role: 'secretary' }), false);
  assert.equal(canCreateServiceSite({}), false);
})

/* 🔴 สแนปช็อตทั้งชุด — ลิสต์ที่ไล่ทีละตัวข้างบนบอกได้แค่ว่า "ตัวที่เรานึกออกไม่ผ่าน"
   ⇒ role ใหม่ที่ถูกเพิ่มเข้าระบบแล้วเผลอได้สิทธิ์ จะโผล่ที่นี่ทันที ไม่ต้องรอให้ใครนึกถึง */
test('🔴 ชุด role ที่สร้างไซต์บริการได้ — เปลี่ยนเมื่อไรต้องตั้งใจ', () => {
  assert.deepEqual(
    ROLES.filter((role) => canCreateServiceSite({ role })),
    /* ⚠️ `ae_supervisor` หลุดออกไปตั้งแต่โมดูลเป็นของฝ่าย TS เท่านั้น (2026-08-30) —
       หัวหน้าฝ่ายขายไม่ได้อยู่ในสายงานบริการ และไม่ได้เป็น role ที่มีทีม (TEAM_ROLES)
       จึงไม่เหลือทางไหนให้ผ่าน · คนขายที่เปิดใบจริง (senior_ae/ac/ae) ยังสร้างได้
       ⭐ ผังตำแหน่ง 2026-09-24: CD/CM ผ่านทาง `canEditService` (ถือสิทธิ์หัวหน้า TS · มติ) ·
          Senior AC ผ่านทาง TEAM_ROLES · AC Supervisor ไม่ผ่านเหมือน AE Sup (ไม่มีทีม · ไม่อยู่ในโมดูล) */
    ['admin', 'commercial_director', 'commercial_manager', 'senior_ae', 'senior_ac', 'ac', 'ae', 'ts_planner', 'ts_senior', 'ts_audit', 'ts_manager'],
  );
})

// ── สี่ตำแหน่งของฝ่าย RD (มติผู้ใช้ 2026-09-01) ────────────────────────────
//
// ⭐ **สิทธิ์เท่า `rd` เป๊ะ ต่างแค่ป้าย** — รอบนี้แตกตำแหน่งเพื่อให้ตรงกับตารางลายเซ็น
// บนกระดาษ FM-RD-01 · การรัดสิทธิ์รายตำแหน่งเป็นงานรอบหน้า
//
// 🐞 กับดักที่เทสต์ชุดนี้กันไว้: role ใหม่ที่ไม่มีใน helper ตัวใดตัวหนึ่งจะ **เสียสิทธิ์
// เงียบ ๆ** ไม่ใช่ error — ขอบเขตข้อมูลตกจาก 'all' เหลือ 'team' แล้วทุกตารางว่างเปล่า
// (บทเรียนเดียวกับตอนเลิกใช้ role `staff`)
const NEW_RD_ROLES = ['rd_perfumer', 'rd_chemist', 'rd_coordinator', 'rd_supervisor'];

test('RD: ทะเบียนตำแหน่งครบทุกชั้น — ลิสต์ · ป้าย · ฝ่ายตั้งต้น', () => {
  assert.deepEqual([...RD_ROLES], ['rd', ...NEW_RD_ROLES]);
  // ลิสต์กลางต้องตรงกับดรอปดาวน์ตำแหน่งของฝ่าย ไม่งั้นแอดมินเลือกตำแหน่งใหม่ไม่ได้
  assert.deepEqual(rolesForDepartment('RD'), [...RD_ROLES]);
  for (const role of RD_ROLES) {
    assert.ok(ROLES.includes(role), `${role} ไม่อยู่ใน ROLES`);
    // ป้ายว่าง = ตัวเลือกว่างเปล่าในดรอปดาวน์ (ไม่มี fallback)
    assert.ok(ROLE_LABELS[role], `${role} ไม่มีป้าย`);
    assert.equal(departmentFor(role), 'RD', role);
    assert.equal(isRdRole(role), true, role);
  }
  assert.equal(isRdRole('ts'), false);
  assert.equal(isRdRole(null), false);
});

test('RD: ทุกตำแหน่งถือ cap ชุดเดียวกับ rd เป๊ะ — ต่างได้แค่ส่วนเพิ่มที่มีมติ', () => {
  const base = [...capsForRole('rd')].sort();
  /* ⭐ ส่วนเพิ่มรายตำแหน่งที่มีมติแล้วเท่านั้น — เพิ่ม cap ให้ตำแหน่งไหนต้องมาจดที่นี่
     · rd_coordinator + registry:delete — ลบกลิ่น/สูตรทุกสถานะเมื่อไม่มีใครอ้าง (มติผู้ใช้ 2026-09-22) */
  const EXTRA = { rd_coordinator: ['registry:delete'] };
  for (const role of NEW_RD_ROLES) {
    assert.deepEqual([...capsForRole(role)].sort(), [...base, ...(EXTRA[role] || [])].sort(), role);
  }
  assert.equal(capsForRole('rd').includes('registry:delete'), false, 'rd เดิมยังลบได้แค่ร่าง/กำลังพัฒนา');
});

test('RD: ตำแหน่งใหม่ต้องไม่เสียสิทธิ์ที่ helper ตัวไหน', () => {
  for (const role of NEW_RD_ROLES) {
    const user = { id: `U-${role}`, role, department: 'RD' };
    // ขอบเขตข้อมูล — ตกเป็น 'team' เมื่อไร ทุกตารางว่างเปล่าโดยไม่มี error
    assert.equal(viewScope(role), 'all', `viewScope ${role}`);
    assert.deepEqual(pmTaskScopes(role), ['mine', 'team'], `pmTaskScopes ${role}`);
    // งานที่มอบให้ "ฝ่าย RD" ต้องนับเป็นงานของเขา (tier workflow)
    assert.equal(pmTaskEditTier(user, { role: 'RD' }), 'workflow', `pmTaskEditTier ${role}`);
    // มอบหมายงานให้กันเองในฝ่ายได้ (กติกาเดียวกับ rd เดิม)
    assert.equal(canAssignTask(user, { id: 'U2', role: 'rd', department: 'RD' }), true, `canAssignTask ${role}`);
    assert.equal(canAccessRd(user), true, `canAccessRd ${role}`);
  }
});
