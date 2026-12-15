"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { EvaluationPeriodDialog } from "@/components/evaluations/evaluation-period-dialog";
import { EvaluationQuestionDialog } from "@/components/evaluations/evaluation-question-dialog";
import { TeacherEvaluationDetailDialog } from "@/components/evaluations/teacher-evaluation-detail-dialog";
import { cn, DEFAULT_PERIODE } from "@/lib/utils";
import { downloadStyledExcel } from "@/lib/excel-styled";
import { downloadSchoolEvaluationPdf } from "@/lib/evaluations-pdf";
import {
  MIN_ANONYMITY_RESPONDENTS,
  buildEvaluationExcelSheets,
  formatEvaluationDateRange,
  getEvaluationAspectStyle,
  getEvaluationPredicateBadgeClass,
  getPeriodStatusBadgeClass,
  type EvaluationPeriodItem,
  type EvaluationQuestionItem,
  type EvaluationReportPayload,
  type TeacherEvaluationReportItem,
} from "@/lib/evaluations";

type ManagementTabKey = "rekap" | "periode" | "pertanyaan";

interface AcademicYearApiItem {
  tahunAjaran: string;
  semester: string;
  isActive: boolean;
}

export function EvaluationManagementView() {
  const { access } = useModuleAccess();
  const canManage = access.canManageEvaluations;

  const [activeTab, setActiveTab] = useState<ManagementTabKey>("rekap");
  const [report, setReport] = useState<EvaluationReportPayload | null>(null);
  const [questions, setQuestions] = useState<EvaluationQuestionItem[]>([]);
  const [academicPeriods, setAcademicPeriods] = useState<string[]>([
    DEFAULT_PERIODE,
  ]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [privacyFilter, setPrivacyFilter] = useState<
    "all" | "open" | "protected"
  >("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Dialog states
  const [periodDialogOpen, setPeriodDialogOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] =
    useState<EvaluationPeriodItem | null>(null);
  const [deletingPeriod, setDeletingPeriod] =
    useState<EvaluationPeriodItem | null>(null);
  const [busyPeriodId, setBusyPeriodId] = useState<string | null>(null);

  const [questionDialogOpen, setQuestionDialogOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] =
    useState<EvaluationQuestionItem | null>(null);
  const [deletingQuestion, setDeletingQuestion] =
    useState<EvaluationQuestionItem | null>(null);
  const [busyQuestionId, setBusyQuestionId] = useState<string | null>(null);

  const [detailTeacher, setDetailTeacher] =
    useState<TeacherEvaluationReportItem | null>(null);

  const loadAll = useCallback(
    async (periodId?: string, isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const qs = periodId
          ? `?periodId=${encodeURIComponent(periodId)}`
          : "";
        const [reportRes, questionsRes, yearsRes] = await Promise.all([
          fetch(`/api/evaluations/report${qs}`, { cache: "no-store" }),
          fetch("/api/evaluations/questions?includeInactive=true", {
            cache: "no-store",
          }),
          fetch("/api/system/academic-years", { cache: "no-store" }),
        ]);

        const reportJson = await reportRes.json();
        if (!reportRes.ok) {
          throw new Error(
            reportJson.error || "Gagal memuat rekapitulasi evaluasi guru"
          );
        }
        const reportPayload = reportJson as EvaluationReportPayload;
        setReport(reportPayload);
        if (reportPayload.selectedPeriod && !periodId) {
          setSelectedPeriodId(reportPayload.selectedPeriod.id);
        }

        if (questionsRes.ok) {
          const qJson = await questionsRes.json();
          setQuestions(
            Array.isArray(qJson.questions) ? qJson.questions : []
          );
        }

        if (yearsRes.ok) {
          const yJson = await yearsRes.json();
          if (Array.isArray(yJson) && yJson.length > 0) {
            const list = (yJson as AcademicYearApiItem[]).map(
              (y) => `${y.tahunAjaran}-${y.semester}`
            );
            setAcademicPeriods(Array.from(new Set(list)));
          }
        }
      } catch (error: unknown) {
        const msg =
          error instanceof Error
            ? error.message
            : "Gagal memuat data Evaluasi Guru";
        toast.error(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredTeachers = useMemo(() => {
    const list = report?.teachers || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((t) => {
      if (privacyFilter === "open" && t.isAnonymityProtected) return false;
      if (privacyFilter === "protected" && !t.isAnonymityProtected) return false;
      if (!q) return true;
      return (
        t.teacherName.toLowerCase().includes(q) ||
        t.teacherNip.toLowerCase().includes(q) ||
        t.mapelList.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [report?.teachers, searchQuery, privacyFilter]);

  const teacherChartData = useMemo(() => {
    return (report?.teachers || [])
      .filter((t) => !t.isAnonymityProtected && t.rataRataSkor !== null)
      .map((t) => ({
        name:
          t.teacherName.length > 22
            ? `${t.teacherName.slice(0, 20)}...`
            : t.teacherName,
        fullName: t.teacherName,
        skor: t.rataRataSkor ?? 0,
        responden: t.totalResponden,
      }));
  }, [report?.teachers]);

  const aspectChartData = useMemo(() => {
    return (report?.schoolAspectScores || []).map((a) => ({
      name: a.aspek,
      skor: a.rataRata ?? 0,
      fill: getEvaluationAspectStyle(a.aspek).hex,
    }));
  }, [report?.schoolAspectScores]);

  const suggestedNextOrder = useMemo(() => {
    if (questions.length === 0) return 1;
    return Math.max(...questions.map((q) => q.urutan)) + 1;
  }, [questions]);

  const handleTogglePeriodActive = async (period: EvaluationPeriodItem) => {
    setBusyPeriodId(period.id);
    try {
      const res = await fetch(`/api/evaluations/periods/${period.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !period.isActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengubah status periode");
      }
      toast.success(
        !period.isActive
          ? `Periode "${period.namaPeriode}" kini aktif.`
          : `Periode "${period.namaPeriode}" telah dinonaktifkan.`
      );
      void loadAll(selectedPeriodId || undefined, true);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : "Gagal mengubah status periode"
      );
    } finally {
      setBusyPeriodId(null);
    }
  };

  const handleConfirmDeletePeriod = async () => {
    if (!deletingPeriod) return;
    setBusyPeriodId(deletingPeriod.id);
    try {
      const res = await fetch(
        `/api/evaluations/periods/${deletingPeriod.id}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menghapus periode evaluasi");
      }
      toast.success(
        `Periode "${deletingPeriod.namaPeriode}" berhasil dihapus.`
      );
      const nextPeriodId =
        selectedPeriodId === deletingPeriod.id ? "" : selectedPeriodId;
      setSelectedPeriodId(nextPeriodId);
      setDeletingPeriod(null);
      void loadAll(nextPeriodId || undefined, true);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Gagal menghapus periode evaluasi"
      );
    } finally {
      setBusyPeriodId(null);
    }
  };

  const handleToggleQuestionActive = async (q: EvaluationQuestionItem) => {
    setBusyQuestionId(q.id);
    try {
      const res = await fetch(`/api/evaluations/questions/${q.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !q.isActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengubah status pertanyaan");
      }
      toast.success(
        !q.isActive
          ? "Pertanyaan diaktifkan kembali pada kuesioner siswa."
          : "Pertanyaan dinonaktifkan dari kuesioner siswa."
      );
      void loadAll(selectedPeriodId || undefined, true);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Gagal mengubah status pertanyaan"
      );
    } finally {
      setBusyQuestionId(null);
    }
  };

  const handleConfirmDeleteQuestion = async () => {
    if (!deletingQuestion) return;
    setBusyQuestionId(deletingQuestion.id);
    try {
      const res = await fetch(
        `/api/evaluations/questions/${deletingQuestion.id}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menghapus pertanyaan evaluasi");
      }
      toast.success("Pertanyaan evaluasi berhasil dihapus.");
      setDeletingQuestion(null);
      void loadAll(selectedPeriodId || undefined, true);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Gagal menghapus pertanyaan evaluasi"
      );
    } finally {
      setBusyQuestionId(null);
    }
  };

  const handleExportPdf = async () => {
    if (!report) return;
    setExportingPdf(true);
    try {
      await downloadSchoolEvaluationPdf(report);
      await fetch("/api/evaluations/export-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format: "PDF",
          scope: "school",
          periodId: report.selectedPeriod?.id,
          periodName: report.selectedPeriod?.namaPeriode,
        }),
      }).catch(() => {});
      toast.success("Laporan PDF Evaluasi Guru berhasil diunduh");
    } catch {
      toast.error("Gagal mengunduh laporan PDF");
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    if (!report) return;
    setExportingExcel(true);
    try {
      const sheets = buildEvaluationExcelSheets(report);
      const slug = (report.selectedPeriod?.periodeAkademik || "evaluasi")
        .replace(/[^a-zA-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
      await downloadStyledExcel(
        `Rekap_Evaluasi_Guru_${slug || "SIMESA"}.xlsx`,
        sheets
      );
      await fetch("/api/evaluations/export-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format: "EXCEL",
          scope: "school",
          periodId: report.selectedPeriod?.id,
          periodName: report.selectedPeriod?.namaPeriode,
        }),
      }).catch(() => {});
      toast.success("Laporan Excel Evaluasi Guru berhasil diunduh");
    } catch {
      toast.error("Gagal mengekspor laporan Excel");
    } finally {
      setExportingExcel(false);
    }
  };

  const stats = [
    {
      label: "Rata-Rata Skor Sekolah",
      value:
        report?.kpi.rataRataSekolah !== null &&
        report?.kpi.rataRataSekolah !== undefined
          ? report.kpi.rataRataSekolah.toFixed(2)
          : "-",
      sublabel: report?.kpi.predikatSekolah || "Menunggu ambang responden",
      tone: "amber" as const,
    },
    {
      label: "Total Respons Masuk",
      value: report?.kpi.totalRespons ?? 0,
      sublabel: `dari ${report?.kpi.totalTarget ?? 0} target evaluasi`,
      tone: "blue" as const,
    },
    {
      label: "Tingkat Partisipasi",
      value: `${report?.kpi.tingkatPartisipasi ?? 0}%`,
      sublabel: report?.selectedPeriod?.periodeAkademik || "Belum ada periode",
      tone: "emerald" as const,
    },
    {
      label: "Guru Memenuhi Privasi",
      value: `${report?.kpi.guruTerbuka ?? 0} dari ${report?.kpi.totalGuruAktif ?? 0}`,
      sublabel: `Minimal ${MIN_ANONYMITY_RESPONDENTS} responden`,
      tone: "default" as const,
    },
  ];

  const tabs = [
    {
      key: "rekap",
      label: "Rekap dan Grafik",
    },
    {
      key: "periode",
      label: "Periode Evaluasi",
      badge: (
        <span className="ml-1 rounded-full bg-indigo-100 text-indigo-800 px-1.5 py-0.5 text-[10px] font-mono font-bold">
          {report?.periods.length ?? 0}
        </span>
      ),
    },
    {
      key: "pertanyaan",
      label: "Bank Pertanyaan",
      badge: (
        <span className="ml-1 rounded-full bg-slate-200 text-slate-700 px-1.5 py-0.5 text-[10px] font-mono font-bold">
          {questions.filter((q) => q.isActive).length}
        </span>
      ),
    },
  ];

  return (
    <ModulePageShell
      title="Feedback dan Evaluasi Guru"
      description="Kelola periode kuesioner anonim, bank pertanyaan evaluasi, serta pantau rekapitulasi mutu pengajaran seluruh guru."
      icon={Star}
      theme="royal"
      stats={stats}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={(k) => setActiveTab(k as ManagementTabKey)}
      actions={
        <>
          <button
            type="button"
            onClick={() => void loadAll(selectedPeriodId || undefined, true)}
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
            onClick={() => void handleExportExcel()}
            disabled={exportingExcel || !report?.selectedPeriod}
            className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-all cursor-pointer disabled:opacity-50"
          >
            {exportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            Ekspor Excel
          </button>
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={exportingPdf || !report?.selectedPeriod}
            className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-all cursor-pointer disabled:opacity-50"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            Unduh PDF
          </button>
          {canManage && activeTab === "pertanyaan" ? (
            <button
              type="button"
              onClick={() => {
                setEditingQuestion(null);
                setQuestionDialogOpen(true);
              }}
              className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 border border-blue-400/25 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Pertanyaan
            </button>
          ) : canManage ? (
            <button
              type="button"
              onClick={() => {
                setEditingPeriod(null);
                setPeriodDialogOpen(true);
              }}
              className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 border border-blue-400/25 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Periode
            </button>
          ) : null}
        </>
      }
    >
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#1e3a8a]" />
          <p className="text-xs text-slate-500">
            Memuat data evaluasi pengajaran guru...
          </p>
        </div>
      ) : activeTab === "rekap" ? (
        <div>
          {/* Filter Bar Menyatu */}
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama guru, NIP, atau mata pelajaran..."
                className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              {report && report.periods.length > 0 && (
                <div className="w-full sm:w-64">
                  <Select
                    value={selectedPeriodId || report.selectedPeriod?.id || ""}
                    onValueChange={(val) => {
                      if (val) {
                        setSelectedPeriodId(val);
                        void loadAll(val, true);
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

              <div className="w-full sm:w-48">
                <Select
                  value={privacyFilter}
                  onValueChange={(val) => {
                    if (val) {
                      setPrivacyFilter(val as "all" | "open" | "protected");
                    }
                  }}
                >
                  <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                    <SelectValue placeholder="Status privasi" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua Guru</SelectItem>
                    <SelectItem value="open">Skor Terbuka</SelectItem>
                    <SelectItem value="protected">
                      Terkunci (Kurang dari 3)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {!report?.selectedPeriod ? (
            <div className="p-6">
              <EmptyState
                icon={CalendarDays}
                title="Belum Ada Periode Evaluasi"
                description="Buat periode evaluasi pengajaran terlebih dahulu agar siswa dapat mulai mengisi kuesioner secara anonim."
                actionLabel={canManage ? "Buat Periode Pertama" : undefined}
                onAction={
                  canManage
                    ? () => {
                        setEditingPeriod(null);
                        setPeriodDialogOpen(true);
                      }
                    : undefined
                }
              />
            </div>
          ) : (
            <div className="p-4 sm:p-6 space-y-6">
              {/* Banner Privasi */}
              <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-950">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0" />
                  <span>
                    Perlindungan Anonimitas aktif: skor dan saran guru hanya
                    terbuka apabila mencapai minimal{" "}
                    <strong className="font-mono">
                      {MIN_ANONYMITY_RESPONDENTS}
                    </strong>{" "}
                    responden.
                  </span>
                </div>
                <span className="font-mono text-[11px] text-indigo-700">
                  {formatEvaluationDateRange(
                    report.selectedPeriod.tanggalMulai,
                    report.selectedPeriod.tanggalSelesai
                  )}
                </span>
              </div>

              {/* 2 Panel Grafik Recharts */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Perbandingan Skor Rata-Rata Antar Guru
                    </h3>
                    <p className="text-xs text-slate-500">
                      Menampilkan guru yang telah memenuhi ambang minimal{" "}
                      {MIN_ANONYMITY_RESPONDENTS} responden
                    </p>
                  </div>
                  {teacherChartData.length === 0 ? (
                    <div className="h-56 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                      Belum ada guru yang mencapai minimal{" "}
                      {MIN_ANONYMITY_RESPONDENTS} responden pada periode ini.
                    </div>
                  ) : (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={teacherChartData}
                          margin={{ top: 10, right: 16, left: -12, bottom: 24 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="#e2e8f0"
                          />
                          <XAxis
                            dataKey="name"
                            tick={{ fontSize: 10, fill: "#475569" }}
                            interval={0}
                            angle={-12}
                            textAnchor="end"
                          />
                          <YAxis
                            domain={[0, 5]}
                            ticks={[0, 1, 2, 3, 4, 5]}
                            tick={{ fontSize: 11, fill: "#64748b" }}
                          />
                          <Tooltip
                            formatter={(value) => [
                              `${Number(value).toFixed(2)} dari 5.00`,
                              "Skor Rata-Rata",
                            ]}
                            contentStyle={{
                              borderRadius: "12px",
                              border: "1px solid #e2e8f0",
                              fontSize: "12px",
                            }}
                          />
                          <Bar
                            dataKey="skor"
                            fill="#1e3a8a"
                            radius={[8, 8, 0, 0]}
                            barSize={36}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Rata-Rata Empat Aspek Sekolah
                    </h3>
                    <p className="text-xs text-slate-500">
                      Agregasi mutu pengajaran seluruh guru yang memenuhi privasi
                    </p>
                  </div>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={aspectChartData}
                        layout="vertical"
                        margin={{ top: 8, right: 20, left: 6, bottom: 8 }}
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
                          width={136}
                          tick={{ fontSize: 10, fill: "#334155" }}
                        />
                        <Tooltip
                          formatter={(value) => [
                            `${Number(value).toFixed(2)} dari 5.00`,
                            "Rata-Rata",
                          ]}
                          contentStyle={{
                            borderRadius: "12px",
                            border: "1px solid #e2e8f0",
                            fontSize: "12px",
                          }}
                        />
                        <Bar dataKey="skor" radius={[0, 8, 8, 0]} barSize={22}>
                          {aspectChartData.map((entry, idx) => (
                            <Cell key={`aspek-${idx}`} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Tabel Rekap Seluruh Guru */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Rekapitulasi Penilaian per Guru ({filteredTeachers.length})
                  </h3>
                </div>

                {filteredTeachers.length === 0 ? (
                  <EmptyState
                    icon={Search}
                    title="Data Guru Tidak Ditemukan"
                    description="Tidak ada guru yang cocok dengan kata kunci pencarian atau filter status privasi yang dipilih."
                  />
                ) : (
                  <div className="rounded-xl border border-slate-200 overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-slate-50/60">
                        <TableRow>
                          <TableHead className="text-xs">Nama Guru</TableHead>
                          <TableHead className="text-xs">
                            Mata Pelajaran
                          </TableHead>
                          <TableHead className="text-xs text-center">
                            Responden
                          </TableHead>
                          <TableHead className="text-xs text-center">
                            Skor Akhir
                          </TableHead>
                          <TableHead className="text-xs text-center">
                            Predikat
                          </TableHead>
                          <TableHead className="text-xs text-right">
                            Rincian
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredTeachers.map((t) => (
                          <TableRow
                            key={t.teacherId}
                            className="hover:bg-slate-50/90"
                          >
                            <TableCell className="py-3">
                              <div className="font-semibold text-xs sm:text-sm text-slate-900">
                                {t.teacherName}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                NIP {t.teacherNip}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-slate-600 max-w-xs">
                              {t.mapelList.length > 0
                                ? t.mapelList.join(", ")
                                : "Belum mengampu mapel"}
                            </TableCell>
                            <TableCell className="text-center">
                              <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums block">
                                {t.totalResponden} dari {t.targetEvaluasi}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500">
                                {t.persentasePartisipasi}%
                              </span>
                            </TableCell>
                            <TableCell className="text-center">
                              {t.isAnonymityProtected ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                                  <Lock className="w-3 h-3" />
                                  Terkunci
                                </span>
                              ) : (
                                <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                                  {t.rataRataSkor?.toFixed(2) ?? "-"}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-center">
                              {t.isAnonymityProtected ? (
                                <Badge
                                  variant="outline"
                                  className="bg-amber-50 text-amber-800 border-amber-200 text-[11px]"
                                >
                                  Kurang dari {MIN_ANONYMITY_RESPONDENTS}
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[11px]",
                                    getEvaluationPredicateBadgeClass(t.predikat)
                                  )}
                                >
                                  {t.predikat || "-"}
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setDetailTeacher(t)}
                                className="rounded-lg text-xs h-8 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 mr-1" />
                                Rincian
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>

              {/* Partisipasi per Kelas */}
              {report.classParticipation.length > 0 && (
                <div className="space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Progres Partisipasi Siswa per Kelas
                    </h3>
                    <p className="text-xs text-slate-500">
                      Pemantauan tingkat penyelesaian kuesioner tiap rombongan
                      belajar tanpa membuka identitas pengisi
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {report.classParticipation.map((cls) => (
                      <div
                        key={cls.kelas}
                        className="rounded-xl border border-slate-200 p-3.5 space-y-2 bg-slate-50/40"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            Kelas {cls.kelas}
                          </span>
                          <span className="font-mono text-xs font-bold text-indigo-700 tabular-nums">
                            {cls.persentasePartisipasi}%
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full bg-indigo-600 rounded-full transition-all"
                            style={{ width: `${cls.persentasePartisipasi}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                          <span>{cls.jumlahSiswaAktif} siswa aktif</span>
                          <span>
                            {cls.totalSelesai} dari {cls.totalTargetEvaluasi}{" "}
                            terisi
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : activeTab === "periode" ? (
        <div className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Daftar Periode Evaluasi Pengajaran
              </h2>
              <p className="text-xs text-slate-500">
                {canManage
                  ? "Atur rentang tanggal pengisian kuesioner siswa. Hanya satu periode yang dapat aktif dalam satu waktu."
                  : "Mode pantau eksekutif: Anda dapat meninjau seluruh jadwal periode evaluasi dan tingkat partisipasinya."}
              </p>
            </div>
            {canManage && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingPeriod(null);
                  setPeriodDialogOpen(true);
                }}
                className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" />
                Tambah Periode
              </Button>
            )}
          </div>

          {!report || report.periods.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Belum Ada Periode Evaluasi"
              description="Tambahkan periode evaluasi pertama untuk membuka kuesioner bagi seluruh siswa."
              actionLabel={canManage ? "Tambah Periode" : undefined}
              onAction={
                canManage
                  ? () => {
                      setEditingPeriod(null);
                      setPeriodDialogOpen(true);
                    }
                  : undefined
              }
            />
          ) : (
            <div className="rounded-xl border border-slate-200 overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50/60">
                  <TableRow>
                    <TableHead className="text-xs">Nama Periode</TableHead>
                    <TableHead className="text-xs text-center">
                      Akademik
                    </TableHead>
                    <TableHead className="text-xs">Jadwal Pengisian</TableHead>
                    <TableHead className="text-xs text-center">
                      Partisipasi
                    </TableHead>
                    <TableHead className="text-xs text-center">
                      Status
                    </TableHead>
                    {canManage && (
                      <TableHead className="text-xs text-right">Aksi</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.periods.map((p) => {
                    const isBusy = busyPeriodId === p.id;
                    return (
                      <TableRow key={p.id} className="hover:bg-slate-50/90">
                        <TableCell className="py-3">
                          <div className="text-xs sm:text-sm font-semibold text-slate-900">
                            {p.namaPeriode}
                          </div>
                          {p.deskripsi && (
                            <div className="text-[11px] text-slate-500 line-clamp-1 max-w-md mt-0.5">
                              {p.deskripsi}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-center font-mono">
                          {p.periodeAkademik}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {formatEvaluationDateRange(
                            p.tanggalMulai,
                            p.tanggalSelesai
                          )}
                        </TableCell>
                        <TableCell className="text-center font-mono text-xs tabular-nums">
                          <span className="font-semibold text-slate-800 block">
                            {p.totalResponses} dari {p.totalTargets}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {p.participationRate}%
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[11px]",
                              getPeriodStatusBadgeClass(p.statusJadwal)
                            )}
                          >
                            {p.statusJadwal}
                          </Badge>
                        </TableCell>
                        {canManage && (
                          <TableCell className="text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => void handleTogglePeriodActive(p)}
                                className="h-8 rounded-lg text-xs cursor-pointer"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Power className="w-3.5 h-3.5 mr-1" />
                                )}
                                {p.isActive ? "Tutup" : "Aktifkan"}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => {
                                  setEditingPeriod(p);
                                  setPeriodDialogOpen(true);
                                }}
                                className="h-8 w-8 p-0 rounded-lg cursor-pointer"
                                title="Ubah periode"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isBusy || p.isActive}
                                onClick={() => setDeletingPeriod(p)}
                                className="h-8 w-8 p-0 rounded-lg text-rose-600 hover:text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                                title={
                                  p.isActive
                                    ? "Nonaktifkan periode terlebih dahulu sebelum menghapus"
                                    : "Hapus periode"
                                }
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      ) : (
        <div className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Bank Pertanyaan Kuesioner Evaluasi ({questions.length} butir)
              </h2>
              <p className="text-xs text-slate-500">
                {canManage
                  ? "Susun pernyataan penilaian skala 1 sampai 5 yang seimbang pada empat aspek pengajaran."
                  : "Mode pantau eksekutif: daftar butir kuesioner evaluasi pengajaran yang berlaku di sekolah."}
              </p>
            </div>
            {canManage && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingQuestion(null);
                  setQuestionDialogOpen(true);
                }}
                className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" />
                Tambah Pertanyaan
              </Button>
            )}
          </div>

          {questions.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="Bank Pertanyaan Masih Kosong"
              description="Tambahkan minimal satu pertanyaan kuesioner agar siswa dapat mengisi evaluasi guru."
              actionLabel={canManage ? "Tambah Pertanyaan" : undefined}
              onAction={
                canManage
                  ? () => {
                      setEditingQuestion(null);
                      setQuestionDialogOpen(true);
                    }
                  : undefined
              }
            />
          ) : (
            <div className="rounded-xl border border-slate-200 overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50/60">
                  <TableRow>
                    <TableHead className="text-xs text-center w-14">
                      Urutan
                    </TableHead>
                    <TableHead className="text-xs w-48">Aspek</TableHead>
                    <TableHead className="text-xs">
                      Pernyataan Kuesioner
                    </TableHead>
                    <TableHead className="text-xs text-center w-28">
                      Status
                    </TableHead>
                    {canManage && (
                      <TableHead className="text-xs text-right w-40">
                        Aksi
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {questions.map((q) => {
                    const style = getEvaluationAspectStyle(q.aspek);
                    const isBusy = busyQuestionId === q.id;
                    return (
                      <TableRow key={q.id} className="hover:bg-slate-50/90">
                        <TableCell className="text-center font-mono text-xs font-bold text-slate-700">
                          {q.urutan}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn("text-[11px]", style.badge)}
                          >
                            {q.aspek}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                          {q.pertanyaan}
                        </TableCell>
                        <TableCell className="text-center">
                          {q.isActive ? (
                            <Badge
                              variant="outline"
                              className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px] gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Aktif
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="bg-slate-100 text-slate-600 border-slate-200 text-[11px]"
                            >
                              Nonaktif
                            </Badge>
                          )}
                        </TableCell>
                        {canManage && (
                          <TableCell className="text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleToggleQuestionActive(q)
                                }
                                className="h-8 rounded-lg text-xs cursor-pointer"
                              >
                                {q.isActive ? "Nonaktifkan" : "Aktifkan"}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => {
                                  setEditingQuestion(q);
                                  setQuestionDialogOpen(true);
                                }}
                                className="h-8 w-8 p-0 rounded-lg cursor-pointer"
                                title="Ubah pertanyaan"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isBusy || Boolean(q.usedInResponses)}
                                onClick={() => setDeletingQuestion(q)}
                                className="h-8 w-8 p-0 rounded-lg text-rose-600 hover:text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                                title={
                                  q.usedInResponses
                                    ? "Sudah memiliki riwayat respons; gunakan Nonaktifkan"
                                    : "Hapus pertanyaan"
                                }
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* Dialog Manajemen & Detail */}
      <EvaluationPeriodDialog
        open={periodDialogOpen}
        onOpenChange={setPeriodDialogOpen}
        editingPeriod={editingPeriod}
        availableAcademicPeriods={academicPeriods}
        onSaved={() => void loadAll(selectedPeriodId || undefined, true)}
      />

      <EvaluationQuestionDialog
        open={questionDialogOpen}
        onOpenChange={setQuestionDialogOpen}
        editingQuestion={editingQuestion}
        suggestedNextOrder={suggestedNextOrder}
        onSaved={() => void loadAll(selectedPeriodId || undefined, true)}
      />

      <TeacherEvaluationDetailDialog
        open={Boolean(detailTeacher)}
        onOpenChange={(open) => {
          if (!open) setDetailTeacher(null);
        }}
        teacher={detailTeacher}
        periodLabel={report?.selectedPeriod?.namaPeriode || "Periode Evaluasi"}
      />

      <ConfirmDialog
        open={Boolean(deletingPeriod)}
        onOpenChange={(open) => {
          if (!open) setDeletingPeriod(null);
        }}
        title="Hapus Periode Evaluasi Guru"
        description={
          deletingPeriod
            ? `Apakah Anda yakin ingin menghapus periode "${deletingPeriod.namaPeriode}" beserta ${deletingPeriod.totalResponses} arsip respons evaluasi di dalamnya? Tindakan ini tidak dapat dibatalkan.`
            : ""
        }
        confirmLabel="Ya, Hapus Periode"
        loading={Boolean(deletingPeriod && busyPeriodId === deletingPeriod.id)}
        onConfirm={handleConfirmDeletePeriod}
      />

      <ConfirmDialog
        open={Boolean(deletingQuestion)}
        onOpenChange={(open) => {
          if (!open) setDeletingQuestion(null);
        }}
        title="Hapus Pertanyaan Kuesioner"
        description={
          deletingQuestion
            ? `Hapus pertanyaan nomor ${deletingQuestion.urutan} dari bank kuesioner evaluasi guru?`
            : ""
        }
        confirmLabel="Ya, Hapus"
        loading={Boolean(
          deletingQuestion && busyQuestionId === deletingQuestion.id
        )}
        onConfirm={handleConfirmDeleteQuestion}
      />
    </ModulePageShell>
  );
}
