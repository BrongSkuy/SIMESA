import type { Metadata } from "next";
import { ParentMonitoringView } from "@/components/parent-monitoring/parent-monitoring-view";

export const metadata: Metadata = {
  title: "Pratinjau Pantauan Orang Tua | Portal Guru SIMESA",
  description:
    "Pratinjau tampilan Pantauan Orang Tua siswa kelas binaan untuk Wali Kelas.",
};

export default async function GuruMonitoringOrtuPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { id } = await params;
  const resolvedSearch = await searchParams;
  const fromRaw = Array.isArray(resolvedSearch.from)
    ? resolvedSearch.from[0]
    : resolvedSearch.from;

  const backTarget =
    fromRaw === "rekap"
      ? { href: "/guru/rekap", label: "Kembali ke Rekap Kelas" }
      : { href: "/guru/erapor", label: "Kembali ke E-Rapor" };

  return (
    <ParentMonitoringView
      studentId={id}
      backHref={backTarget.href}
      backLabel={backTarget.label}
    />
  );
}
