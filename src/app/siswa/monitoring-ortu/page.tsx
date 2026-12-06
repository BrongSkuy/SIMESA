import type { Metadata } from "next";
import { ParentMonitoringView } from "@/components/parent-monitoring/parent-monitoring-view";

export const metadata: Metadata = {
  title: "Pantauan Orang Tua | Portal Siswa SIMESA",
  description:
    "Ringkasan kehadiran harian, capaian nilai terhadap KKM, catatan pembinaan, riwayat notifikasi WhatsApp, dan unduhan laporan PDF untuk orang tua siswa.",
};

export default function SiswaMonitoringOrtuPage() {
  return <ParentMonitoringView />;
}
