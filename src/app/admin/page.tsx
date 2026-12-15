"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  downloadStyledExcel,
  podiumRowStyle,
  scoreCellStyle,
  type StyledSheetConfig,
} from "@/lib/excel-styled";
import { toast } from "sonner";
import {
  Users,
  GraduationCap,
  CheckCircle2,
  BarChart3,
  Calendar,
  Download,
  Upload,
  SlidersHorizontal,
  Trophy,
  ChevronRight,
  Info,
  ArrowRight,
  AlertCircle,
  BookOpenCheck,
  Newspaper,
  Star,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { cn } from "@/lib/utils";
import { isAttendanceCriteria, isDisciplineCriteria } from "@/lib/spk-utils";
import { StatCard } from "@/components/shared/stat-card";
import { PageHeader } from "@/components/shared/page-header";
import { RoleBadgesStrip } from "@/components/shared/role-badges-strip";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { ROLE_CONFIGS } from "@/lib/rbac";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface AttendancePoint {
  tanggal?: string;
  hari: string;
  hadir: number;
  izin: number;
  sakit: number;
  alfa: number;
}

interface DashboardStats {
  totalSiswa: number;
  totalGuru: number;
  totalKelas?: number;
  totalCriteria?: number;
  kehadiranHariIni: number;
  activeDayHadir?: number;
  activeDayTotal?: number;
  activeDayIzinSakit?: number;
  activeDayAlfa?: number;
  isTodayData?: boolean;
  avgAttendance?: number;
  tahunAjaran: string;
  semesterDisplay?: string;
  periodeRangeLabel?: string;
  monthYearLabel?: string;
  isSpkPublished?: boolean;
  weeklyAttendance?: AttendancePoint[];
}

interface SpkLeaderboardEntry {
  rank: number;
  studentId: string;
  nis: string;
  namaLengkap: string;
  kelas: string;
  rawScore: number;
  persentase: number;
  detailRaw?: Record<string, number>;
  detailNormalisasi?: Record<string, number>;
  disciplineSummary?: {
    poinAktif: number;
    batasSp3: number;
    skorKedisiplinan: number;
    kasusAktif: number;
    selesaiDibina: number;
  };
}

interface SpkCriteriaItem {
  id: string;
  namaKriteria: string;
  bobot: number;
  tipe: "Otomatis" | "Manual";
}

type ChartMode = "harian" | "mingguan" | "bulanan";

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name: string;
    value: number;
    color: string;
    dataKey: string;
  }>;
  label?: string;
}

const CustomPresensiTooltip = ({ active, payload, label }: CustomTooltipProps) => {
  if (!active || !payload || !payload.length) return null;
  const total = payload.reduce((acc, item) => acc + (Number(item.value) || 0), 0);

  return (
    <div className="rounded-md border border-slate-200 bg-white p-3 shadow-lg text-xs min-w-[190px] pointer-events-none">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
        <span className="font-semibold text-slate-800">{label}</span>
        <span className="text-[11px] font-medium text-slate-500 tabular-nums">
          Total: <strong className="text-slate-900 font-semibold">{total}</strong> Siswa
        </span>
      </div>
      <div className="space-y-1.5">
        {payload.map((entry) => {
          const val = Number(entry.value) || 0;
          const pct = total > 0 ? ((val / total) * 100).toFixed(0) : "0";
          return (
            <div key={entry.dataKey} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="text-slate-600 font-medium">{entry.name}</span>
              </div>
              <div className="flex items-center gap-1.5 tabular-nums">
                <span className="font-semibold text-slate-900">{val}</span>
                <span className="text-[10px] text-slate-400">({pct}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default function AdminDashboard() {
  const {
    access,
    primaryRole,
    additionalRoles,
    additionalRoleDetails,
    homeroomClasses,
    loading: accessLoading,
  } = useModuleAccess();
  const [stats, setStats] = useState<DashboardStats>({
    totalSiswa: 0,
    totalGuru: 0,
    totalKelas: 0,
    totalCriteria: 5,
    kehadiranHariIni: 0,
    tahunAjaran: "2024/2025-Ganjil",
    semesterDisplay: "Semester Ganjil 2024/2025",
  });

  const [leaderboard, setLeaderboard] = useState<SpkLeaderboardEntry[]>([]);
  const [criteriaList, setCriteriaList] = useState<SpkCriteriaItem[]>([]);
  const [spkValid, setSpkValid] = useState<boolean>(true);
  const [missingDataCount, setMissingDataCount] = useState<number>(0);
  const [chartMode, setChartMode] = useState<ChartMode>("harian");
  const [selectedStudent, setSelectedStudent] =
    useState<SpkLeaderboardEntry | null>(null);

  useEffect(() => {
    if (accessLoading || !access.canViewDashboardStats) return;

    fetch("/api/dashboard/stats")
      .then((r) => r.json())
      .then((d) => {
        if (d && !d.error) setStats(d);
      })
      .catch(() => {});

    fetch("/api/spk/criteria")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d)) setCriteriaList(d);
      })
      .catch(() => {});

    fetch("/api/spk/calculate?kelas=umum")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setLeaderboard(data);
        } else if (data && Array.isArray(data.results)) {
          setLeaderboard(data.results);
          if (data.validation) {
            setSpkValid(Boolean(data.validation.isValid));
            const missingList = Array.isArray(data.validation.missing)
              ? data.validation.missing
              : Array.isArray(data.validation.missingData)
                ? data.validation.missingData
                : [];
            setMissingDataCount(missingList.length);
          }
        }
      })
      .catch(() => {});
  }, [accessLoading, access.canViewDashboardStats]);

  const isWeightValid = useMemo(() => {
    if (criteriaList.length === 0) return true;
    const sum = criteriaList.reduce((acc, c) => acc + Number(c.bobot || 0), 0);
    return Math.abs(sum - 1) < 0.001 || Math.abs(sum - 100) < 0.1;
  }, [criteriaList]);

  const kehadiranCriteriaId = useMemo(() => {
    const found = criteriaList.find(
      (c) =>
        isAttendanceCriteria(c) ||
        c.namaKriteria.toLowerCase().includes("kehadiran")
    );
    return found?.id;
  }, [criteriaList]);

  const getStudentAttendancePct = (entry: SpkLeaderboardEntry): string => {
    if (kehadiranCriteriaId && entry.detailRaw?.[kehadiranCriteriaId] != null) {
      return `${Number(entry.detailRaw[kehadiranCriteriaId]).toFixed(1)}%`;
    }
    if (entry.detailNormalisasi?.["Kehadiran"] != null) {
      return `${(entry.detailNormalisasi["Kehadiran"] * 100).toFixed(1)}%`;
    }
    return `${entry.persentase.toFixed(1)}%`;
  };

  // Persiapan data grafik untuk Recharts
  const chartSeries = useMemo(() => {
    const raw = stats.weeklyAttendance || [];
    if (raw.length === 0) return [];

    if (chartMode === "harian") {
      return raw.slice(-10).map((d) => ({
        label: d.hari,
        hadir: d.hadir,
        izin: d.izin,
        sakit: d.sakit,
        alfa: d.alfa,
      }));
    }

    if (chartMode === "mingguan") {
      const buckets: Record<
        string,
        { label: string; hadir: number; izin: number; sakit: number; alfa: number }
      > = {};
      raw.forEach((d, idx) => {
        const weekNum = Math.floor(idx / 5) + 1;
        const key = `Minggu ${weekNum}`;
        if (!buckets[key]) {
          buckets[key] = { label: key, hadir: 0, izin: 0, sakit: 0, alfa: 0 };
        }
        buckets[key].hadir += d.hadir;
        buckets[key].izin += d.izin;
        buckets[key].sakit += d.sakit;
        buckets[key].alfa += d.alfa;
      });
      return Object.values(buckets);
    }

    // Bulanan
    const monthBuckets: Record<
      string,
      { label: string; hadir: number; izin: number; sakit: number; alfa: number }
    > = {};
    raw.forEach((d) => {
      const dateObj = d.tanggal ? new Date(d.tanggal + "T00:00:00") : null;
      const key =
        dateObj && !isNaN(dateObj.getTime())
          ? dateObj.toLocaleDateString("id-ID", {
              month: "short",
              year: "numeric",
            })
          : d.hari.split(" ")[1] || "Bulan Berjalan";
      if (!monthBuckets[key]) {
        monthBuckets[key] = { label: key, hadir: 0, izin: 0, sakit: 0, alfa: 0 };
      }
      monthBuckets[key].hadir += d.hadir;
      monthBuckets[key].izin += d.izin;
      monthBuckets[key].sakit += d.sakit;
      monthBuckets[key].alfa += d.alfa;
    });
    return Object.values(monthBuckets);
  }, [stats.weeklyAttendance, chartMode]);

  const handleExportReport = async () => {
    try {
      const periodeLabel = stats.semesterDisplay || stats.tahunAjaran;
      const sheets: StyledSheetConfig[] = [
        {
          name: "Ringkasan",
          title: "Ringkasan Laporan Akademik Sekolah",
          theme: "navy",
          metadata: [{ label: "Periode Akademik", value: periodeLabel }],
          columns: [
            { key: "Metrik", header: "Indikator / Metrik", minWidth: 34, align: "left" },
            { key: "Nilai", header: "Nilai", minWidth: 22, align: "center" },
          ],
          rows: [
            { Metrik: "Periode Akademik", Nilai: periodeLabel },
            { Metrik: "Total Siswa Aktif", Nilai: stats.totalSiswa },
            { Metrik: "Total Guru Pengajar", Nilai: stats.totalGuru },
            { Metrik: "Total Kelas", Nilai: stats.totalKelas ?? 0 },
            { Metrik: "Kehadiran Terkini (%)", Nilai: `${stats.kehadiranHariIni}%` },
            {
              Metrik: "Rata-rata Kehadiran Semester (%)",
              Nilai: `${stats.avgAttendance ?? 0}%`,
            },
          ],
        },
      ];

      if ((stats.weeklyAttendance || []).length > 0) {
        sheets.push({
          name: "Presensi",
          title: "Rekap Harian Presensi Sekolah",
          theme: "navy",
          metadata: [{ label: "Periode Akademik", value: periodeLabel }],
          columns: [
            { key: "Tanggal", header: "Tanggal", minWidth: 16, align: "center" },
            { key: "Hari", header: "Hari", minWidth: 14, align: "center" },
            { key: "Hadir", header: "Hadir", width: 11, align: "center" },
            { key: "Izin", header: "Izin", width: 10, align: "center" },
            { key: "Sakit", header: "Sakit", width: 10, align: "center" },
            { key: "Alfa", header: "Alfa", width: 10, align: "center" },
          ],
          rows: (stats.weeklyAttendance || []).map((a) => ({
            Tanggal: a.tanggal || a.hari,
            Hari: a.hari,
            Hadir: a.hadir,
            Izin: a.izin,
            Sakit: a.sakit,
            Alfa: a.alfa,
          })),
        });
      }

      if (leaderboard.length > 0) {
        sheets.push({
          name: "Peringkat SPK",
          title: "Peringkat Siswa Berprestasi (SPK SAW)",
          theme: "royal",
          metadata: [
            { label: "Periode Akademik", value: periodeLabel },
            { label: "Total Siswa", value: `${leaderboard.length} Siswa` },
          ],
          columns: [
            { key: "Peringkat", header: "Peringkat", width: 12, align: "center" },
            { key: "NIS", header: "NIS", minWidth: 14, align: "center", numFmt: "@" },
            { key: "NamaSiswa", header: "Nama Siswa", minWidth: 28, align: "left" },
            { key: "Kelas", header: "Kelas", width: 12, align: "center" },
            {
              key: "SkorSAW",
              header: "Skor SAW",
              width: 14,
              align: "center",
              numFmt: "0.0000",
            },
            {
              key: "Persentase",
              header: "Persentase (%)",
              width: 16,
              align: "center",
              semanticStyle: scoreCellStyle,
            },
          ],
          rows: leaderboard.map((s) => ({
            Peringkat: s.rank,
            NIS: s.nis,
            NamaSiswa: s.namaLengkap,
            Kelas: s.kelas,
            SkorSAW: Number(s.rawScore.toFixed(4)),
            Persentase: `${s.persentase}%`,
          })),
          rowStyle: (row) => podiumRowStyle(row.Peringkat),
        });
      }

      await downloadStyledExcel(
        `Laporan_Akademik_SMK_${stats.tahunAjaran.replace("/", "-")}.xlsx`,
        sheets
      );
      toast.success("Laporan berhasil diekspor (.xlsx)");
    } catch {
      toast.error("Gagal mengekspor laporan");
    }
  };

  const todayDiff = Number(
    (stats.kehadiranHariIni - (stats.avgAttendance || stats.kehadiranHariIni)).toFixed(1)
  );

  if (accessLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-[#1e3a8a]" />
        <p className="text-xs font-medium">Menyiapkan beranda sesuai peran Anda...</p>
      </div>
    );
  }

  if (!access.canViewDashboardStats) {
    const roleCfg = ROLE_CONFIGS[primaryRole];
    return (
      <div className="space-y-6 pb-8">
        <PageHeader
          title={`Portal ${roleCfg?.label || "Layanan Sekolah"}`}
          description={
            roleCfg?.description ||
            "Ruang kerja layanan sekolah SMK Penerbangan Dirgantara."
          }
          roleContent={
            <RoleBadgesStrip
              primaryRole={primaryRole}
              additionalRoles={additionalRoles}
              additionalRoleDetails={additionalRoleDetails}
              homeroomClasses={homeroomClasses}
              variant="dark"
            />
          }
        />
        <div className="max-w-7xl mx-auto">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-8 shadow-xs max-w-2xl space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
            <Info className="h-3.5 w-3.5 text-[#1e3a8a]" />
            Akses Layanan Terisolasi
          </div>
          <h2 className="text-base font-bold text-slate-900">
            Selamat Datang, {roleCfg?.label || primaryRole}
          </h2>
          <p className="text-xs leading-relaxed text-slate-600">
            Akun Anda memiliki kewenangan khusus pada unit layanan (
            <strong>{roleCfg?.label || primaryRole}</strong>). Modul akademik,
            data master siswa dan guru, konfigurasi SPK, dan manajemen akun hanya
            dapat diakses oleh Administrator dan jajaran manajemen sekolah.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-2.5">
            {access.canViewLibrary && (
              <Link
                href="/admin/perpustakaan"
                className={
                  access.canManageLibrary
                    ? "inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a8a] hover:bg-[#172554] px-4 py-2 text-xs font-semibold text-white transition-colors"
                    : "inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors"
                }
              >
                Buka Perpustakaan Digital
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
            {access.canViewMading && (
              <Link
                href="/admin/mading"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors"
              >
                Buka Mading Sekolah
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
            <Link
              href="/admin/profil"
              className={
                access.canManageLibrary
                  ? "inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors"
                  : "inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a8a] hover:bg-[#172554] px-4 py-2 text-xs font-semibold text-white transition-colors"
              }
            >
              Buka Profil Akun
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          access.isExecutiveReadOnly
            ? "Beranda Kepala Sekolah"
            : "Beranda Administrator"
        }
        description="Ringkasan kehadiran siswa dan hasil evaluasi SPK metode SAW"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] border border-white/10 px-3 py-1 text-xs font-medium text-blue-200">
            <Calendar className="w-3.5 h-3.5 text-blue-300" />
            {stats.periodeRangeLabel || "Semester Aktif"}
          </span>
        }
        roleContent={
          <RoleBadgesStrip
            primaryRole={primaryRole}
            additionalRoles={additionalRoles}
            additionalRoleDetails={additionalRoleDetails}
            homeroomClasses={homeroomClasses}
            variant="dark"
          />
        }
        bottomContent={
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <StatCard
              variant="dark"
              className="rounded-xl border border-white/10"
              title="Total Siswa"
              value={stats.totalSiswa}
              icon={Users}
              color="blue"
              footerLeft={
                stats.totalKelas ? `${stats.totalKelas} Kelas` : "Siswa Terdaftar"
              }
              footerRight={
                stats.totalSiswa > 0 && stats.totalKelas
                  ? `~${Math.round(stats.totalSiswa / stats.totalKelas)} siswa per kelas`
                  : undefined
              }
            />

            <StatCard
              variant="dark"
              className="rounded-xl border border-white/10"
              title="Total Guru"
              value={stats.totalGuru}
              icon={GraduationCap}
              color="slate"
              footerLeft="Tenaga pendidik terdaftar"
              footerRight={
                stats.totalKelas ? `${stats.totalKelas} kelas aktif` : "Aktif"
              }
            />

            <StatCard
              variant="dark"
              className="rounded-xl border border-white/10"
              title={
                stats.isTodayData === false
                  ? "Kehadiran Terakhir"
                  : "Kehadiran Hari Ini"
              }
              value={`${stats.kehadiranHariIni}%`}
              icon={CheckCircle2}
              color="emerald"
              trend={
                todayDiff !== 0
                  ? { value: Math.abs(todayDiff), isPositive: todayDiff >= 0 }
                  : undefined
              }
              footerLeft={`${stats.activeDayHadir ?? 0} dari ${stats.activeDayTotal ?? stats.totalSiswa} siswa hadir`}
              footerRight={
                (stats.activeDayIzinSakit ?? 0) + (stats.activeDayAlfa ?? 0) > 0
                  ? `${(stats.activeDayIzinSakit ?? 0) + (stats.activeDayAlfa ?? 0)} tidak hadir`
                  : "Lengkap"
              }
            />

            <StatCard
              variant="dark"
              className="rounded-xl border border-white/10"
              title="Status Evaluasi SPK"
              value={
                stats.isSpkPublished
                  ? "Terpublikasi"
                  : leaderboard.length > 0 && spkValid
                    ? "Siap Dihitung"
                    : leaderboard.length > 0
                      ? "Draf Perhitungan"
                      : "Belum Dihitung"
              }
              icon={BarChart3}
              color="amber"
              footerLeft="Parameter Penilaian"
              footerRight={`${stats.totalCriteria ?? (criteriaList.length || 5)} Kriteria SAW`}
            />
          </div>
        }
      >
        <button
          type="button"
          onClick={handleExportReport}
          className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 active:bg-white/20 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-blue-200" />
          Ekspor Laporan
        </button>
      </PageHeader>

      {/* Baris Grafik & Pintasan (2/3 + 1/3) — Sejajar max-w-7xl dengan PageHeader */}
      <div className="max-w-7xl mx-auto space-y-6">
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-2">
        {/* Kolom Kiri: Visualisasi Grafik Presensi Recharts */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs transition-all duration-300 hover:border-slate-300/90 hover:shadow-sm group flex flex-col justify-between">
          <div>
            <div className="pb-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors">
              <div>
                <h3 className="text-base font-semibold text-slate-900 tracking-tight transition-colors">
                  Grafik Presensi Siswa
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 transition-colors">
                  Rekapitulasi jumlah siswa hadir, izin, sakit, dan alfa
                </p>
              </div>

              {/* Filter Rentang Periode */}
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80 text-xs font-medium gap-0.5 transition-colors">
                {(["harian", "mingguan", "bulanan"] as ChartMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setChartMode(mode)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg capitalize transition-all text-xs cursor-pointer",
                      chartMode === mode
                        ? "bg-white text-slate-900 font-semibold shadow-xs"
                        : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                    )}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Modern Legend Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-1 pt-3 border-b border-slate-100 transition-colors">
              <div className="flex items-center gap-4 text-xs font-medium text-slate-600 transition-colors">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                  <span>Hadir</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
                  <span>Izin</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#6366F1]" />
                  <span>Sakit</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#F43F5E]" />
                  <span>Alfa</span>
                </div>
              </div>
              <span className="text-[11px] text-slate-400 font-normal transition-colors">
                Perbandingan jumlah per kategori kehadiran
              </span>
            </div>

            <div className="h-72 w-full pt-1">
              {chartSeries.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartSeries}
                    margin={{ top: 12, right: 10, left: -20, bottom: 0 }}
                    barGap={3}
                    barCategoryGap="22%"
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148, 163, 184, 0.18)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: "#64748B" }}
                      axisLine={{ stroke: "#CBD5E1", strokeOpacity: 0.8 }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#64748B" }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip content={<CustomPresensiTooltip />} cursor={{ fill: "rgba(148, 163, 184, 0.1)" }} />
                    <Bar
                      dataKey="hadir"
                      name="Hadir"
                      fill="#10B981"
                      maxBarSize={14}
                      radius={[3, 3, 0, 0]}
                    />
                    <Bar
                      dataKey="izin"
                      name="Izin"
                      fill="#F59E0B"
                      maxBarSize={14}
                      radius={[3, 3, 0, 0]}
                    />
                    <Bar
                      dataKey="sakit"
                      name="Sakit"
                      fill="#6366F1"
                      maxBarSize={14}
                      radius={[3, 3, 0, 0]}
                    />
                    <Bar
                      dataKey="alfa"
                      name="Alfa"
                      fill="#F43F5E"
                      maxBarSize={14}
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full w-full items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500 transition-colors">
                  Belum ada data presensi yang dicatat pada rentang periode ini.
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-500 gap-1 transition-colors">
            <span>
              Rata-rata presensi semester:{" "}
              <strong className="text-slate-800 font-semibold tabular-nums transition-colors">
                {stats.avgAttendance ?? stats.kehadiranHariIni}%
              </strong>
            </span>
            <span className="text-slate-400 transition-colors">
              Pembaruan data otomatis berdasarkan catatan guru
            </span>
          </div>
        </div>

        {/* Kolom Kanan: Pintasan Aksi & Status Kesiapan SPK */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition-all duration-300 hover:border-slate-300/90 hover:shadow-sm group">
            <div className="pb-3.5 border-b border-slate-100 transition-colors">
              <h3 className="text-base font-semibold text-slate-900 tracking-tight transition-colors">
                Pintasan Menu
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 transition-colors">
                Akses cepat pengelolaan data harian
              </p>
            </div>
            <div className="divide-y divide-slate-100 pt-1 transition-colors">
              <Link
                href="/admin/siswa"
                className="w-full flex items-center justify-between py-3 px-2 rounded-xl hover:bg-slate-50 transition-all group/item"
              >
                <div className="flex items-center space-x-3.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#1e3a8a] border border-blue-100 flex items-center justify-center shrink-0 shadow-xs group-hover/item:scale-105 transition-all">
                    <Upload className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-900 group-hover/item:text-[#1e3a8a] transition-colors">
                      Kelola Data Siswa
                    </span>
                    <p className="text-xs text-slate-500 mt-0.5 transition-colors">
                      Input biodata, foto profil, dan impor berkas Excel
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover/item:translate-x-1 transition-all" />
              </Link>

              <Link
                href="/admin/spk"
                className="w-full flex items-center justify-between py-3 px-2 rounded-xl hover:bg-slate-50 transition-all group/item"
              >
                <div className="flex items-center space-x-3.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-100 flex items-center justify-center shrink-0 shadow-xs group-hover/item:scale-105 transition-all">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-900 group-hover/item:text-amber-700 transition-colors">
                      Atur Kriteria SPK
                    </span>
                    <p className="text-xs text-slate-500 mt-0.5 transition-colors">
                      Bobot parameter metode SAW
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover/item:translate-x-1 transition-all" />
              </Link>

              {(access.isAdmin || access.isExecutiveReadOnly) && (
                <Link
                  href="/admin/lms"
                  className="w-full flex items-center justify-between py-3 px-2 rounded-xl hover:bg-slate-50 transition-all group/item"
                >
                  <div className="flex items-center space-x-3.5">
                    <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-700 border border-sky-100 flex items-center justify-center shrink-0 shadow-xs group-hover/item:scale-105 transition-all">
                      <BookOpenCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-slate-900 group-hover/item:text-sky-700 transition-colors">
                        LMS dan Tugas
                      </span>
                      <p className="text-xs text-slate-500 mt-0.5 transition-colors">
                        {access.isExecutiveReadOnly
                          ? "Supervisi materi belajar, tugas, dan rekap nilai daring"
                          : "Kelola materi belajar, penugasan, dan rekap nilai daring"}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover/item:translate-x-1 transition-all" />
                </Link>
              )}

              {access.canViewMading && (
                <Link
                  href="/admin/mading"
                  className="w-full flex items-center justify-between py-3 px-2 rounded-xl hover:bg-slate-50 transition-all group/item"
                >
                  <div className="flex items-center space-x-3.5">
                    <div className="w-9 h-9 rounded-xl bg-cyan-50 text-cyan-700 border border-cyan-100 flex items-center justify-center shrink-0 shadow-xs group-hover/item:scale-105 transition-all">
                      <Newspaper className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-slate-900 group-hover/item:text-cyan-700 transition-colors">
                        Mading Sekolah
                      </span>
                      <p className="text-xs text-slate-500 mt-0.5 transition-colors">
                        {access.canModerateMading
                          ? "Pengumuman resmi, agenda kegiatan, dan moderasi karya siswa"
                          : "Pengumuman resmi, agenda kegiatan, dan kabar prestasi sekolah"}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover/item:translate-x-1 transition-all" />
                </Link>
              )}

              {access.canViewEvaluationManagement && (
                <Link
                  href="/admin/evaluasi-guru"
                  className="w-full flex items-center justify-between py-3 px-2 rounded-xl hover:bg-slate-50 transition-all group/item"
                >
                  <div className="flex items-center space-x-3.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-100 flex items-center justify-center shrink-0 shadow-xs group-hover/item:scale-105 transition-all">
                      <Star className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-slate-900 group-hover/item:text-amber-700 transition-colors">
                        Evaluasi Guru
                      </span>
                      <p className="text-xs text-slate-500 mt-0.5 transition-colors">
                        {access.canManageEvaluations
                          ? "Kelola periode kuesioner, pertanyaan, dan rekap skor guru"
                          : "Pantau rekapitulasi mutu pengajaran dan umpan balik anonim"}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover/item:translate-x-1 transition-all" />
                </Link>
              )}

              <Link
                href="/admin/leaderboard"
                className="w-full flex items-center justify-between py-3 px-2 rounded-xl hover:bg-slate-50 transition-all group/item"
              >
                <div className="flex items-center space-x-3.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center shrink-0 shadow-xs group-hover/item:scale-105 transition-all">
                    <Trophy className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-900 group-hover/item:text-emerald-700 transition-colors">
                      Peringkat Siswa
                    </span>
                    <p className="text-xs text-slate-500 mt-0.5 transition-colors">
                      Hasil evaluasi prestasi akademik
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover/item:translate-x-1 transition-all" />
              </Link>
            </div>
          </div>

          {/* Panel Status Validasi SPK Nyata */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3 transition-all duration-300 hover:border-slate-300/90 hover:shadow-sm group">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 transition-colors">
              <Info className="w-4 h-4 text-blue-600 transition-colors" />
              <span className="text-sm font-semibold text-slate-900 transition-colors">
                Status Kesiapan Data SPK
              </span>
            </div>
            <div className="space-y-3 text-xs">
              <div className="flex items-start gap-2.5 text-slate-600 transition-colors">
                <div className="mt-0.5 shrink-0">
                  {isWeightValid ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 transition-colors" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600 transition-colors" />
                  )}
                </div>
                <div>
                  <p className="font-semibold text-slate-800 transition-colors">
                    {isWeightValid
                      ? "Parameter Pembobotan Valid"
                      : "Verifikasi Pembobotan Dibutuhkan"}
                  </p>
                  <p className="text-slate-500 mt-0.5 leading-relaxed transition-colors">
                    {isWeightValid
                      ? "Total bobot seluruh kriteria bernilai 1.0 (100%)."
                      : "Pastikan total bobot kriteria berjumlah 1.0 (100%) di menu Konfigurasi SPK."}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5 text-slate-600 pt-2 border-t border-slate-100 transition-colors">
                <div className="mt-0.5 shrink-0">
                  {spkValid ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 transition-colors" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600 transition-colors" />
                  )}
                </div>
                <div>
                  <p className="font-semibold text-slate-800 transition-colors">
                    {spkValid
                      ? "Data Nilai & Presensi Lengkap"
                      : `Data Penilaian Belum Lengkap (${missingDataCount} siswa)`}
                  </p>
                  <p className="text-slate-500 mt-0.5 leading-relaxed transition-colors">
                    {spkValid
                      ? "Seluruh siswa aktif telah memiliki nilai dan presensi lengkap untuk dipublikasikan."
                      : "Lengkapi input nilai dan presensi seluruh siswa sebelum mempublikasikan peringkat."}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between transition-colors">
                <span className="text-slate-500 font-medium transition-colors">
                  {stats.isSpkPublished ? "Hasil telah dipublikasikan" : "Status draf internal"}
                </span>
                <Link
                  href={
                    spkValid || !access.canManageGrades
                      ? "/admin/leaderboard"
                      : "/admin/nilai"
                  }
                  className="text-blue-600 font-semibold transition-colors"
                >
                  {spkValid || !access.canManageGrades
                    ? "Buka Leaderboard →"
                    : "Lengkapi Nilai →"}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Tabel 5 Siswa Peringkat Teratas (SPK SAW) */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight">
              5 Siswa Peringkat Teratas (Evaluasi SPK SAW)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Hasil pembobotan gabungan antara presensi kehadiran, nilai mata pelajaran, dan kriteria evaluasi
            </p>
          </div>
          <Link
            href="/admin/leaderboard"
            className="inline-flex items-center text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors shrink-0"
          >
            Lihat Semua Peringkat
            <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
            <thead className="bg-slate-50/80">
              <tr>
                <th scope="col" className="py-3 px-4 text-xs font-semibold text-slate-600 w-16 text-center">
                  Peringkat
                </th>
                <th scope="col" className="py-3 px-4 text-xs font-semibold text-slate-600">
                  Nama Siswa
                </th>
                <th scope="col" className="py-3 px-4 text-xs font-semibold text-slate-600">
                  Kelas
                </th>
                <th scope="col" className="py-3 px-4 text-xs font-semibold text-slate-600">
                  Presensi Kehadiran
                </th>
                <th scope="col" className="py-3 px-4 text-xs font-semibold text-slate-600">
                  Skor Akhir SAW
                </th>
                <th scope="col" className="py-3 px-4 text-xs font-semibold text-slate-600 text-right">
                  Rincian
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white text-slate-700">
              {leaderboard.length > 0 ? (
                leaderboard.slice(0, 5).map((entry) => {
                  return (
                    <tr
                      key={entry.studentId}
                      className="transition-colors duration-150 hover:bg-slate-50/90 group/row"
                    >
                      <td className="py-3 px-4 text-center">
                        <span
                          className={cn(
                            "inline-flex items-center justify-center w-7 h-7 rounded-xl text-xs font-bold transition-all",
                            entry.rank === 1
                              ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300/60"
                              : entry.rank === 2
                                ? "bg-slate-200 text-slate-800 ring-1 ring-slate-300"
                                : entry.rank === 3
                                  ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                                  : "bg-slate-100 text-slate-600"
                          )}
                        >
                          {entry.rank}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 transition-colors">
                          {entry.namaLengkap}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums transition-colors">
                          NIS: {entry.nis}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-slate-700 font-medium transition-colors">
                        {entry.kelas}
                      </td>

                      <td className="py-3 px-4 tabular-nums">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 transition-colors">
                          {getStudentAttendancePct(entry)}
                        </span>
                      </td>

                      <td className="py-3 px-4 tabular-nums">
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-slate-900 w-14 transition-colors">
                            {Number(entry.rawScore).toFixed(4)}
                          </span>
                          <div className="w-28 bg-slate-100 h-2.5 rounded-full overflow-hidden border border-slate-200/80 transition-colors">
                            <div
                              className="bg-[#1e3a8a] h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(0, Number(entry.persentase) || entry.rawScore * 100)
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedStudent(entry)}
                          className="inline-flex items-center text-blue-700 font-semibold text-xs px-3 py-1.5 rounded-lg bg-blue-50/70 border border-blue-200/80 hover:bg-blue-600 hover:text-white hover:border-blue-600 transition-colors cursor-pointer"
                        >
                          Lihat Nilai
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    Belum ada hasil kalkulasi SPK. Pastikan data nilai dan absensi telah terisi.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      </div>

      {/* Modal Detail Perhitungan Kriteria Siswa */}
      <Dialog
        open={Boolean(selectedStudent)}
        onOpenChange={(open) => {
          if (!open) setSelectedStudent(null);
        }}
      >
        <DialogContent className="max-w-lg rounded-2xl p-6 shadow-2xl border border-slate-200/80">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Rincian Penilaian Siswa
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Nilai mentah dan hasil normalisasi matriks SPK metode Simple Additive Weighting (SAW).
            </DialogDescription>
          </DialogHeader>

          {selectedStudent && (
            <div className="space-y-4 pt-2">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    {selectedStudent.namaLengkap}
                  </h4>
                  <p className="text-xs text-slate-500 tabular-nums">
                    NIS: {selectedStudent.nis} · Kelas {selectedStudent.kelas}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-xs text-slate-500 block">Peringkat</span>
                  <span className="text-lg font-bold text-slate-900 tabular-nums">
                    #{selectedStudent.rank}
                  </span>
                </div>
              </div>

              <div>
                <h5 className="text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                  Daftar Kriteria Penilaian
                </h5>
                <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                  <table className="min-w-full divide-y divide-slate-200 text-xs text-left">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold text-slate-600">Kriteria</th>
                        <th className="py-2.5 px-3 font-semibold text-slate-600 text-right">Nilai Input</th>
                        <th className="py-2.5 px-3 font-semibold text-slate-600 text-right">Normalisasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {criteriaList.map((crit) => {
                        const rawVal =
                          selectedStudent.detailRaw?.[crit.id] ??
                          selectedStudent.detailRaw?.[crit.namaKriteria] ??
                          "-";
                        const normVal =
                          selectedStudent.detailNormalisasi?.[crit.id] ??
                          selectedStudent.detailNormalisasi?.[crit.namaKriteria] ??
                          "-";

                        return (
                          <tr key={crit.id}>
                            <td className="py-2.5 px-3 text-slate-800">
                              <span className="font-semibold">{crit.namaKriteria}</span>
                              <span className="text-slate-400 text-xs block">
                                Bobot: {crit.bobot}% ({crit.tipe}
                                {isDisciplineCriteria(crit) &&
                                selectedStudent.disciplineSummary
                                  ? `, ${selectedStudent.disciplineSummary.poinAktif} poin aktif`
                                  : ""}
                                )
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-medium text-slate-700 tabular-nums">
                              {typeof rawVal === "number" ? rawVal.toFixed(1) : rawVal}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-blue-700 tabular-nums">
                              {typeof normVal === "number" ? normVal.toFixed(4) : normVal}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/60 flex items-center justify-between text-xs">
                <span className="text-blue-900 font-medium">Nilai Preferensi Akhir (V):</span>
                <span className="text-sm font-bold text-blue-900 tabular-nums">
                  {Number(selectedStudent.rawScore).toFixed(4)}
                </span>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
