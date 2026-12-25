"use client";
/* แถบบอกว่าระบบนี้หยุดรับข้อมูลใหม่แล้ว (มติเจ้าของ 25/12/2026 · lib/systemStop.js)
   อยู่บนเปลือก จึงขึ้นทุกหน้า — คนต้องรู้ก่อนกรอกฟอร์ม ไม่ใช่รู้ตอนกดบันทึกแล้วโดนปฏิเสธ */
import { Lock } from "lucide-react";
import AlertBanner from "@/components/ui/AlertBanner";
import Button from "@/components/ui/Button";
import { ERP_URL, SYSTEM_STOPPED } from "@/lib/systemStop";

export default function SystemStopBanner() {
  if (!SYSTEM_STOPPED) return null;
  return (
    <div className="mb-4">
      <AlertBanner
        icon={Lock}
        action={<Button as="a" size="sm" href={ERP_URL} target="_blank" rel="noreferrer">เปิด ERP</Button>}
      >
        <strong>ระบบนี้หยุดรับข้อมูลใหม่แล้ว</strong> เปิดดูย้อนหลังได้ รายการใหม่ให้ทำใน ERP · งานสรรพสามิตยังทำที่นี่ได้ตามปกติ
      </AlertBanner>
    </div>
  );
}
