"use client";
/* ── AC ผู้ประสานงาน + AE Supervisor ของดีล (ยุบดีล/โครงการ P2c-1 · มติเจ้าของ 13/11/2026 ② ⑤) ─────────────────────
   ยกออกจาก DealFormFields (03/12/2026) ให้ **ทุกทางที่สร้างดีล** ใช้ช่องชุดเดียวกัน — ฟอร์มดีล (สร้าง/แก้) และโมดัล
   "สร้างดีลจาก FC" ของสหมิตร (มติเจ้าของ 03/12/2026 "แก้ปุ่มก่อน" — ดีลจากปุ่มต้องครบเท่าดีลจากฟอร์ม)
   รายชื่อกรองด้วย role ชุดเดียวกับที่ server ตรวจ (lib/sales/dealPeople.js: สาย AC · หัวหน้าฝ่ายขาย)
   AC กรองทีมให้ทับทีมของดีล (server ตรวจซ้ำ)
   ⚠️ คนที่ถูกเลือกไว้เดิมแต่หลุดเงื่อนไข (ย้ายทีม/ถูกระงับ) ยังโชว์ในรายการ ไม่งั้นช่องดูเหมือนว่างทั้งที่มีค่า */
import PersonSelect from "@/components/ui/PersonSelect";
import usePeopleDirectory from "@/lib/usePeopleDirectory";
import { PROJECT_PEOPLE_ROLES } from "@/lib/pm/projectPeople";

/** คืน `{ acField, supervisorField }` — ผู้เรียกวางเองตามเลย์เอาต์ของตัวเอง (ฟอร์มดีลจับคู่สองช่องต่อแถว) */
export default function useDealPeopleFields({ acOwnerId, aeSupervisorId, team = null, onPatch }) {
  const directory = usePeopleDirectory();
  const teamsOf = (user) => (Array.isArray(user?.teams) && user.teams.length ? user.teams : [user?.team].filter(Boolean));
  const keepSelected = (list, id) => (id && !list.some((u) => u.id === id) ? [...list, ...directory.filter((u) => u.id === id)] : list);
  const acUsers = keepSelected(directory.filter((u) => PROJECT_PEOPLE_ROLES.preparedBy.includes(u.role) && !u.disabled
    && (!team || !teamsOf(u).length || teamsOf(u).includes(team))), acOwnerId);
  const supervisorUsers = keepSelected(directory.filter((u) => PROJECT_PEOPLE_ROLES.aeSupervisor.includes(u.role) && !u.disabled), aeSupervisorId);
  const acField = (
    <div className="deal-field" key="acOwner">
      <span className="deal-field-label">ผู้ประสานงาน (AC) <span className="required-mark">*</span></span>
      <PersonSelect users={acUsers} value={acOwnerId || ""} onChange={(next) => onPatch({ acOwnerId: next })}
        emptyLabel="— เลือกผู้ประสานงาน —" ariaLabel="ผู้ประสานงาน (AC)" />
      <small>ลงชื่อบน FM-PD-05 · ช่องผู้ประสานงานของ PDR · รับแจ้งเตือนของดีล{team ? ` · คนในทีม ${team}` : ""}</small>
    </div>
  );
  const supervisorField = (
    <div className="deal-field" key="aeSupervisor">
      <span className="deal-field-label">ผู้ตรวจสอบ (AE Supervisor) <span className="required-mark">*</span></span>
      <PersonSelect users={supervisorUsers} value={aeSupervisorId || ""} onChange={(next) => onPatch({ aeSupervisorId: next })}
        emptyLabel="— เลือกผู้ตรวจสอบ —" ariaLabel="ผู้ตรวจสอบ (AE Supervisor)" />
      <small>ลงชื่อช่องผู้ตรวจสอบบน FM-PD-05 (ไทม์ไลน์ของดีล)</small>
    </div>
  );
  return { acField, supervisorField };
}
