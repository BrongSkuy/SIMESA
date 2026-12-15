"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  FileDown,
  Loader2,
  Lock,
  MessageSquareQuote,
  RefreshCw,
  ShieldCheck,
  Star,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  MIN_ANONYMITY_RESPONDENTS,
  formatEvaluationDateRange,
  getEvaluationAspectStyle,
  getEvaluationPredicateBadgeClass,
  type EvaluationReportPayload,
} from "@/lib/evaluations";
import { downloadTeacherSelfEvaluationPdf } from "@/lib/evaluations-pdf";

const LIKERT_BAR_COLORS = [
  "#e11d48",
  "#f97316",
  "#eab308",
  "#3b82f6",
  "#10b981",
];

export function TeacherEvaluationSelfView() {
  const [report, setReport] = useState<EvaluationReportPayload | null>(null);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const loadReport = useCallback(
    async (periodId?: string, isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const qs = periodId
          ? `?periodId=${encodeURIComponent(periodId)}`
          : "";
        const res = await fetch(`/api/evaluations/report${qs}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Gagal memuat hasil evaluasi diri");
        }
        const payload = json as EvaluationReportPayload;
        setReport(payload);
        if (payload.selectedPeriod && !periodId) {
          setSelectedPeriodId(payload.selectedPeriod.id);
        }
      } catch (error: unknown) {
        const msg =
          error instanceof Error
            ? error.message
            : "Gagal memuat hasil evaluasi diri";
        toast.error(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const teacher = report?.selfTeacher ?? null;

  const handleExportPdf = async () => {
    if (!report || !teacher) return;
    setExportingPdf(true);
    try {
      await downloadTeacherSelfEvaluationPdf(report);
      await fetch("/api/evaluations/export-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format: "PDF",
          scope: "self",
          periodId: report.selectedPeriod?.id,
          periodName: report.selectedPeriod?.namaPeriode,
        }),
      }).catch(() => {});
      toast.success("Laporan Evaluasi Diri PDF berhasil diunduh");
    } catch {
      toast.error("Gagal mengunduh laporan evaluasi diri PDF");
    } finally {
      setExportingPdf(false);
    }
  };

  const aspectChartData = useMemo(() => {
    if (!teacher?.aspectScores) return [];
    return teacher.aspectScores.map((a) => ({
      name: a.aspek,
      skor: a.rataRata ?? 0,
      fill: getEvaluationAspectStyle(a.aspek).hex,
    }));
  }, [teacher]);

  const openTrendPoints = useMemo(
    () =>
      (report?.selfTrend || []).filter(
        (pt) => !pt.isAnonymityProtected && pt.rataRataSkor !== null
      ),
    [report?.selfTrend]
  );

  const stats = [
    {
      label: "Skor Keseluruhan",
      value: teacher
        ? teacher.isAnonymityProtected
          ? "Terkunci"
          : teacher.rataRataSkor !== null
            ? `${teacher.rataRataSkor.toFixed(2)}`
            : "-"
        : "-",
      sublabel: teacher?.isAnonymityProtected
        ? `Menunggu ${MIN_ANONYMITY_RESPONDENTS} responden`
        : "Skala 1.00 sampai 5.00",
      tone: (teacher?.isAnonymityProtected ? "amber" : "emerald") as
        | "amber"
        | "emerald",
    },
    {
      label: "Predikat Mutu",
      value: teacher
        ? teacher.isAnonymityProtected
          ? "Privasi"
          : teacher.predikat || "Belum Ada"
        : "-",
      sublabel: report?.selectedPeriod?.periodeAkademik || "Belum ada periode",
      tone: "blue" as const,
    },
    {
      label: "Jumlah Responden",
      value: teacher ? `${teacher.totalResponden}` : "0",
      sublabel: teacher
        ? `dari ${teacher.targetEvaluasi} target (${teacher.persentasePartisipasi}%)`
        : "0 target",
      tone: "default" as const,
    },
    {
      label: "Mata Pelajaran Diampu",
      value: teacher ? teacher.mapelList.length : 0,
      sublabel:
        teacher && teacher.kelasList.length > 0
          ? `${teacher.kelasList.length} rombel kelas`
          : "Belum ada penugasan",
      tone: "default" as const,
    },
  ];

  return (
    <ModulePageShell
      title="Hasil Evaluasi Pengajaran Saya"
      description="Ringkasan umpan balik anonim dari siswa untuk bahan refleksi dan peningkatan kualitas pembelajaran."
      icon={Star}
      theme="royal"
      stats={stats}
      actions={
        <>
          <button
            type="button"
            onClick={() => void loadReport(selectedPeriodId || undefined, true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={cn("w-3.5 h-3.5", refreshing && "animate-spin")}
            />
            Muat Ulang
          </button>
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={exportingPdf || !teacher}
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 border border-blue-400/25 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer disabled:opacity-50"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            Unduh Laporan PDF
          </button>
        </>
      }
    >
      {/* Filter Bar Menyatu */}
      <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold text-slate-900">
            {report?.selectedPeriod?.namaPeriode || "Periode Evaluasi Guru"}
          </h2>
          <p className="text-xs text-slate-500">
            {report?.selectedPeriod
              ? `Jadwal pengisian: ${formatEvaluationDateRange(
                  report.selectedPeriod.tanggalMulai,
                  report.selectedPeriod.tanggalSelesai
                )}`
              : "Belum ada periode evaluasi yang tercatat pada sistem."}
          </p>
        </div>

        {report && report.periods.length > 0 && (
          <div className="w-full sm:w-72">
            <Select
              value={selectedPeriodId || report.selectedPeriod?.id || ""}
              onValueChange={(val) => {
                if (val) {
                  setSelectedPeriodId(val);
                  void loadReport(val, true);
                }
              }}
            >
              <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                <SelectValue placeholder="Pilih periode evaluasi" />
              </SelectTrigger>
              <SelectContent>
                {report.periods.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.namaPeriode} ({p.periodeAkademik})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#1e3a8a]" />
          <p className="text-xs text-slate-500">
            Memuat laporan evaluasi pengajaran Anda...
          </p>
        </div>
      ) : !teacher || (teacher.mapelList.length === 0 && teacher.totalResponden === 0) ? (
        <div className="p-6">
          <EmptyState
            icon={Star}
            title="Belum Ada Evaluasi Mata Pelajaran"
            description="Akun Anda belum tercatat mengampu mata pelajaran kelas pada periode ini atau belum menerima respons evaluasi siswa."
          />
        </div>
      ) : teacher.isAnonymityProtected ? (
        <div className="p-6 sm:p-10">
          <div className="max-w-lg mx-auto rounded-2xl border border-amber-200 bg-amber-50/70 p-6 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-amber-950">
              Hasil Evaluasi Masih Terlindungi Privasi
            </h3>
            <p className="text-xs sm:text-sm text-amber-900/90 leading-relaxed">
              Saat ini baru masuk{" "}
              <span className="font-mono font-bold">
                {teacher.totalResponden}
              </span>{" "}
              dari minimal{" "}
              <span className="font-mono font-bold">
                {MIN_ANONYMITY_RESPONDENTS}
              </span>{" "}
              responden pada periode ini. Demi menjaga anonimitas siswa, skor
              rata-rata, grafik aspek, dan saran tertulis akan terbuka otomatis
              setelah mencapai minimal {MIN_ANONYMITY_RESPONDENTS} responden.
            </p>
          </div>
        </div>
      ) : (
        <div className="p-4 sm:p-6 space-y-6">
          {/* Grafik 4 Aspek + Distribusi Skala Likert */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Profil Skor Empat Aspek Pengajaran
                  </h3>
                  <p className="text-xs text-slate-500">
                    Rata-rata nilai skala 1 sampai 5 untuk setiap aspek evaluasi
                  </p>
                </div>
                {teacher.predikat && (
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-semibold",
                      getEvaluationPredicateBadgeClass(teacher.predikat)
                    )}
                  >
                    {teacher.predikat}
                  </Badge>
                )}
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={aspectChartData}
                    layout="vertical"
                    margin={{ top: 8, right: 24, left: 10, bottom: 8 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e2e8f0"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      domain={[0, 5]}
                      ticks={[0, 1, 2, 3, 4, 5]}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={150}
                      tick={{ fontSize: 11, fill: "#334155", fontWeight: 500 }}
                    />
                    <Tooltip
                      formatter={(value) => [
                        `${Number(value).toFixed(2)} dari 5.00`,
                        "Rata-Rata Skor",
                      ]}
                      contentStyle={{
                        borderRadius: "12px",
                        border: "1px solid #e2e8f0",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="skor" radius={[0, 8, 8, 0]} barSize={24}>
                      {aspectChartData.map((entry, idx) => (
                        <Cell key={`cell-${idx}`} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Distribusi Penilaian Skala 1 sampai 5
                </h3>
                <p className="text-xs text-slate-500">
                  Sebaran seluruh jawaban kuesioner pada periode terpilih
                </p>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={teacher.likertDistribution || []}
                    margin={{ top: 10, right: 12, left: -12, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="skor"
                      tick={{ fontSize: 11, fill: "#475569" }}
                      tickFormatter={(v) => `Skor ${v}`}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                    />
                    <Tooltip
                      formatter={(value) => [`${value} jawaban`, "Jumlah"]}
                      contentStyle={{
                        borderRadius: "12px",
                        border: "1px solid #e2e8f0",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="jumlah" radius={[8, 8, 0, 0]} barSize={30}>
                      {(teacher.likertDistribution || []).map((_, idx) => (
                        <Cell
                          key={`likert-${idx}`}
                          fill={LIKERT_BAR_COLORS[idx] || "#3b82f6"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Tren Lintas Periode */}
          {openTrendPoints.length >= 2 && (
            <div className="rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Tren Perkembangan Skor Antar Periode
                  </h3>
                  <p className="text-xs text-slate-500">
                    Perbandingan capaian skor rata-rata Anda pada periode yang
                    memenuhi ambang minimal responden
                  </p>
                </div>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={openTrendPoints}
                    margin={{ top: 10, right: 20, left: -10, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="periodeAkademik"
                      tick={{ fontSize: 11, fill: "#475569" }}
                    />
                    <YAxis
                      domain={[1, 5]}
                      ticks={[1, 2, 3, 4, 5]}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                    />
                    <Tooltip
                      formatter={(value) => [
                        `${Number(value).toFixed(2)} dari 5.00`,
                        "Rata-Rata Skor",
                      ]}
                      contentStyle={{
                        borderRadius: "12px",
                        border: "1px solid #e2e8f0",
                        fontSize: "12px",
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="rataRataSkor"
                      stroke="#1e3a8a"
                      strokeWidth={2.5}
                      dot={{ r: 5, fill: "#f59e0b", strokeWidth: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Tabel Rincian per Mapel dan Kelas */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Rincian Evaluasi per Mata Pelajaran dan Kelas
              </h3>
              <p className="text-xs text-slate-500">
                Kelas dengan kurang dari {MIN_ANONYMITY_RESPONDENTS} responden
                otomatis dikunci untuk melindungi anonimitas siswa.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50/60">
                  <TableRow>
                    <TableHead className="text-xs">Mata Pelajaran</TableHead>
                    <TableHead className="text-xs text-center">Kelas</TableHead>
                    <TableHead className="text-xs text-center">
                      Responden
                    </TableHead>
                    <TableHead className="text-xs text-center">
                      Skor Rata-Rata
                    </TableHead>
                    <TableHead className="text-xs">Status Privasi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {teacher.segments.map((seg) => (
                    <TableRow
                      key={`${seg.mapel}::${seg.kelas}`}
                      className="hover:bg-slate-50/90"
                    >
                      <TableCell className="text-xs font-semibold text-slate-800">
                        {seg.mapel}
                      </TableCell>
                      <TableCell className="text-xs text-center font-mono">
                        {seg.kelas}
                      </TableCell>
                      <TableCell className="text-xs text-center font-mono tabular-nums">
                        {seg.totalResponden} dari {seg.targetSiswa}
                      </TableCell>
                      <TableCell className="text-xs text-center font-mono font-bold tabular-nums">
                        {seg.isProtected
                          ? "Terkunci"
                          : seg.rataRataSkor?.toFixed(2) ?? "-"}
                      </TableCell>
                      <TableCell className="text-xs">
                        {seg.isProtected ? (
                          <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                            <Lock className="w-3.5 h-3.5" />
                            {seg.suppressionReason === "PERLINDUNGAN_SELISIH"
                              ? "Terkunci (Perlindungan Selisih Privasi)"
                              : `Menunggu ${MIN_ANONYMITY_RESPONDENTS} Responden`}
                          </span>
                        ) : (
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[11px]",
                              getEvaluationPredicateBadgeClass(seg.predikat)
                            )}
                          >
                            <ShieldCheck className="w-3 h-3 mr-1" />
                            {seg.predikat}
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* Umpan Balik Saran Anonim */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquareQuote className="w-4 h-4 text-indigo-600" />
                  Saran dan Masukan Anonim Siswa ({teacher.saranAnonim.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Ditampilkan secara acak tanpa nama siswa, kelas, maupun waktu
                  pengiriman.
                </p>
              </div>
            </div>

            {teacher.saranAnonim.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-500">
                Belum ada saran tertulis yang dikirimkan oleh siswa pada periode
                ini.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {teacher.saranAnonim.map((saran, idx) => (
                  <div
                    key={`self-saran-${idx}`}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-xs sm:text-sm text-slate-700 leading-relaxed"
                  >
                    <p>&ldquo;{saran}&rdquo;</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </ModulePageShell>
  );
}
