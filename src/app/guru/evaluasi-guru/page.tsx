import type { Metadata } from "next";
import { TeacherEvaluationSelfView } from "@/components/evaluations/teacher-evaluation-self-view";

export const metadata: Metadata = {
  title: "Evaluasi Guru | Guru SIMESA",
  description:
    "Ringkasan hasil evaluasi pengajaran pribadi secara anonim, grafik empat aspek pembelajaran, tren antar periode, dan laporan PDF evaluasi diri.",
};

export default function GuruEvaluasiGuruPage() {
  return <TeacherEvaluationSelfView />;
}
