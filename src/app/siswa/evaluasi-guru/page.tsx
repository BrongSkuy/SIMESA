import type { Metadata } from "next";
import { StudentEvaluationView } from "@/components/evaluations/student-evaluation-view";

export const metadata: Metadata = {
  title: "Evaluasi Guru | Siswa SIMESA",
  description:
    "Formulir evaluasi pengajaran guru mata pelajaran kelas secara anonim untuk membantu peningkatan mutu pembelajaran sekolah.",
};

export default function SiswaEvaluasiGuruPage() {
  return <StudentEvaluationView />;
}
