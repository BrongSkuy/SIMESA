import type { Metadata } from "next";
import { ParentMonitoringView } from "@/components/parent-monitoring/parent-monitoring-view";

export const metadata: Metadata = {
  title: "Pratinjau Pantauan Orang Tua | Admin SIMESA",
  description:
    "Pratinjau tampilan Pantauan Orang Tua siswa untuk Administrator, Superadmin, dan Kepala Sekolah.",
};

export default async function AdminMonitoringOrtuPreviewPage({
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
    fromRaw === "erapor"
      ? { href: "/admin/erapor", label: "Kembali ke E-Rapor" }
      : fromRaw === "whatsapp"
        ? { href: "/admin/whatsapp", label: "Kembali ke WhatsApp" }
        : { href: "/admin/siswa", label: "Kembali ke Data Siswa" };

  return (
    <ParentMonitoringView
      studentId={id}
      backHref={backTarget.href}
      backLabel={backTarget.label}
    />
  );
}
