import type { Metadata } from "next";
import { EvaluationManagementView } from "@/components/evaluations/evaluation-management-view";

export const metadata: Metadata = {
  title: "Evaluasi Guru | Admin SIMESA",
  description:
    "Manajemen periode evaluasi pengajaran, bank pertanyaan kuesioner anonim, rekapitulasi skor guru, grafik empat aspek, serta ekspor laporan PDF dan Excel resmi.",
};

export default function AdminEvaluasiGuruPage() {
  return <EvaluationManagementView />;
}
