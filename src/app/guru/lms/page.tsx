import { Suspense } from "react";
import type { Metadata } from "next";
import { LmsTeacherView } from "@/components/lms/lms-teacher-view";

export const metadata: Metadata = {
  title: "LMS dan Tugas | Portal Guru SIMESA",
  description:
    "Kelola materi ajar, buat tugas kelas dengan batas waktu WIB, nilai pengumpulan siswa, dan ekspor rekap nilai LMS.",
};

export default function GuruLmsPage() {
  return (
    <Suspense fallback={null}>
      <LmsTeacherView portalMode="guru" />
    </Suspense>
  );
}
