"use client";
// ช่องเลือกคน — ตัวเดียวของทั้งระบบ. ค้นหาได้ทั้งชื่อและนามสกุล (มติผู้ใช้ 2026-07-17)
//
// ของเดิมเป็น <select> ธรรมดาที่โชว์ชื่อย่อ ("สิทธิพงษ์ ส.") — พิมพ์นามสกุลหาไม่เจอ
// เพราะนามสกุลไม่เคยอยู่ในหน้าจอเลย และคนชื่อต้นเหมือนกัน+อักษรนามสกุลเดียวกัน
// จะแยกกันไม่ออก. ที่นี่จึงโชว์ชื่อเต็ม และค้นได้ทั้งชื่อ นามสกุล ทีม และอีเมล
import SearchableSelect from "@/components/ui/SearchableSelect";
import { personTeamsLabel, teamLabelNow } from "@/lib/master/salesTeamRegistry";
import { DEPARTMENT_LABELS, userTeams } from "@/lib/permissions";

// ⭐ ชื่อที่ตัวเลือกนี้เขียนลง DB กับตัวจับคู่กลับเป็น id ต้องใช้กฎเดียวกันเสมอ
// จึงอยู่ไฟล์ล้วนไฟล์เดียว (เทสต์เรียกได้ตรง ๆ ด้วย)
import { personFullName as fullName, personIdByName } from "@/lib/ui/personName";

export { personIdByName };

/** คำที่ใช้ค้น — ชื่อเต็ม (มีนามสกุล) + อีเมล + ทีม/ฝ่าย เพื่อพิมพ์ "KA" แล้วเห็นทั้งทีมได้ */
export const personSearchText = (u) =>
  [fullName(u), u?.email, ...userTeams(u), ...userTeams(u).map((t) => teamLabelNow(t)), u?.department]
    .filter(Boolean).join(" ");

// คนอยู่ได้หลายทีม ⇒ โชว์ครบ ไม่งั้นพิมพ์ชื่อทีมรองแล้วเจอคน แต่บรรทัดใต้ชื่อบอกอีกทีม
// ป้ายตัวกลางเดียวกับทั้งระบบ (ทีมหลักขึ้นก่อน · คั่นจุลภาค — มติเจ้าของ 30/11/2026)
const personMeta = (u) => [
  personTeamsLabel(u) || null,
  u?.department ? (DEPARTMENT_LABELS[u.department] || u.department) : null,
].filter(Boolean).join(" · ");

/**
 * ผู้ใช้ → ตัวเลือก. emptyLabel ใส่เมื่อเลือก "ไม่ระบุ" ได้
 * by="id" (ปกติ) หรือ by="name" สำหรับช่องที่เก็บ "ชื่อ" เป็นค่าจริงในฐานข้อมูล
 * (ผู้ดูแล/ผู้ตรวจสอบของโครงการ เก็บเป็นข้อความมาแต่เดิม)
 */
export function personSelectOptions(users = [], { emptyLabel = null, by = "id" } = {}) {
  const options = users.map((u) => {
    const meta = personMeta(u);
    return {
      value: by === "name" ? fullName(u) : u.id,
      label: fullName(u),
      search: personSearchText(u),
      render: (
        <span style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(u)}</span>
          {meta ? <span style={{ fontSize: "var(--fs-3)", color: "var(--text-3)" }}>{meta}</span> : null}
        </span>
      ),
    };
  });
  return emptyLabel ? [{ value: "", label: emptyLabel, search: emptyLabel }, ...options] : options;
}

export default function PersonSelect({
  users = [],
  value,
  onChange,
  emptyLabel = "— ไม่ระบุ —",
  placeholder = "ค้นหาชื่อ / นามสกุล...",
  by = "id",
  disabled,
  ariaLabel,
  className,
  size,
}) {
  return (
    <SearchableSelect
      entity="person"
      options={personSelectOptions(users, { emptyLabel, by })}
      value={value || ""}
      onChange={onChange}
      placeholder={emptyLabel}
      searchPlaceholder={placeholder}
      disabled={disabled}
      ariaLabel={ariaLabel}
      className={className}
      size={size}
      emptyText="ไม่พบชื่อนี้"
    />
  );
}
