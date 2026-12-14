import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminLmsRouter } from "@/components/lms/admin-lms-router";

export const metadata: Metadata = {
  title: "LMS dan Tugas | Admin SIMESA",
  description:
    "Supervisi materi pembelajaran daring, jadwal penugasan siswa, penilaian guru, dan ekspor rekap nilai LMS SMK Penerbangan Dirgantara.",
};

export default function AdminLmsPage() {
  return (
    <Suspense fallback={null}>
      <AdminLmsRouter />
    </Suspense>
  );
}
