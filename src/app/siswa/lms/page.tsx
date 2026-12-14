import { Suspense } from "react";
import type { Metadata } from "next";
import { LmsStudentView } from "@/components/lms/lms-student-view";

export const metadata: Metadata = {
  title: "LMS dan Tugas | Portal Siswa SIMESA",
  description:
    "Akses materi pelajaran, kumpulkan jawaban tugas tepat waktu, serta pantau nilai dan umpan balik guru di SIMESA.",
};

export default function SiswaLmsPage() {
  return (
    <Suspense fallback={null}>
      <LmsStudentView />
    </Suspense>
  );
}
