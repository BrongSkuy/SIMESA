"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Eye,
  UserCheck,
  RefreshCw,
  FileDown,
  Loader2,
  AlertTriangle,
  Info,
  CheckCircle2,
  Phone,
  GraduationCap,
  TrendingUp,
  Search,
  MessageSquare,
  ShieldCheck,
  Award,
  BookOpen,
  ClipboardCheck,
  HeartHandshake,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  PARENT_ACK_TYPE_LABELS,
  getAttendanceBadgeClass,
  type ParentAckReferenceType,
  type ParentAcknowledgementItem,
  type ParentMonitoringReport,
} from "@/lib/parent-monitoring";
import { downloadParentMonitoringPdf } from "@/lib/parent-monitoring-pdf";
import {
  formatPhoneDisplay,
  formatTanggalIndonesiaLengkap,
  getLogStatusBadgeClass,
  normalizeIndonesiaPhone,
  type WhatsappLogStatus,
} from "@/lib/whatsapp";

interface ParentMonitoringViewProps {
  /** Opsional untuk pratinjau staf (Admin, Kepala Sekolah, Wali Kelas) */
  studentId?: string;
  backHref?: string;
  backLabel?: string;
}

interface AckModalState {
  referenceType: ParentAckReferenceType;
  referenceId: string;
  contextLabel: string;
}

function formatDateTimeId(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

export function ParentMonitoringView({
  studentId,
  backHref,
  backLabel = "Kembali",
}: ParentMonitoringViewProps) {
  const isPreviewMode = Boolean(studentId);
  const [activeTab, setActiveTab] = useState("ringkasan");
  const [report, setReport] = useState<ParentMonitoringReport | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Filter Tab Kehadiran
  const [attStatusFilter, setAttStatusFilter] = useState("all");
  const [attSearch, setAttSearch] = useState("");
  const [attPage, setAttPage] = useState(1);
  const ATT_PER_PAGE = 15;

  // Dialog Konfirmasi Orang Tua
  const [ackTarget, setAckTarget] = useState<AckModalState | null>(null);
  const [ackName, setAckName] = useState("");
  const [ackNote, setAckNote] = useState("");
  const [savingAck, setSavingAck] = useState(false);

  const fetchReport = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const endpoint = studentId
          ? `/api/parent-monitoring/student/${encodeURIComponent(studentId)}`
          : "/api/parent-monitoring/me";
        const res = await fetch(endpoint, { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Gagal memuat data pantauan orang tua");
        }
        setErrorMessage(null);
        setReport(data as ParentMonitoringReport);
      } catch (err: unknown) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Gagal memuat data pantauan orang tua";
        setErrorMessage(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [studentId]
  );

  useEffect(() => {
    void fetchReport(true);
  }, [fetchReport]);

  const ackMap = useMemo(() => {
    const map = new Map<string, ParentAcknowledgementItem>();
    for (const item of report?.konfirmasiOrangTua || []) {
      map.set(`${item.referenceType}:${item.referenceId}`, item);
    }
    return map;
  }, [report]);

  const filteredAttendance = useMemo(() => {
    const q = attSearch.trim().toLowerCase();
    return (report?.kehadiran.riwayat || []).filter((item) => {
      const matchStatus =
        attStatusFilter === "all" || item.status === attStatusFilter;
      const ack =
        ackMap.get(`ABSENSI_ALFA:${item.ackKey}`) ||
        ackMap.get(`ABSENSI_ALFA:${item.id}`);
      const matchSearch =
        !q ||
        item.mapel.toLowerCase().includes(q) ||
        item.tanggal.includes(q) ||
        (item.catatan || "").toLowerCase().includes(q) ||
        (ack?.catatanOrangTua || "").toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [report, attStatusFilter, attSearch, ackMap]);

  const attTotalPages = Math.max(
    1,
    Math.ceil(filteredAttendance.length / ATT_PER_PAGE)
  );
  const safeAttPage = Math.min(attPage, attTotalPages);
  const paginatedAttendance = filteredAttendance.slice(
    (safeAttPage - 1) * ATT_PER_PAGE,
    safeAttPage * ATT_PER_PAGE
  );

  const openAckModal = (
    referenceType: ParentAckReferenceType,
    referenceId: string,
    contextLabel: string
  ) => {
    const existing = ackMap.get(`${referenceType}:${referenceId}`);
    setAckTarget({ referenceType, referenceId, contextLabel });
    setAckName(
      existing?.acknowledgedByName || report?.student.namaOrtu || ""
    );
    setAckNote(existing?.catatanOrangTua || "");
  };

  const handleSubmitAck = async () => {
    if (!ackTarget) return;
    if (!ackName.trim()) {
      toast.error("Masukkan nama orang tua atau wali terlebih dahulu.");
      return;
    }
    setSavingAck(true);
    try {
      const res = await fetch("/api/parent-monitoring/acknowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceType: ackTarget.referenceType,
          referenceId: ackTarget.referenceId,
          acknowledgedByName: ackName.trim(),
          catatanOrangTua: ackNote.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan konfirmasi orang tua");
      }
      toast.success("Konfirmasi orang tua berhasil disimpan.");
      setAckTarget(null);
      await fetchReport(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : "Gagal menyimpan konfirmasi orang tua"
      );
    } finally {
      setSavingAck(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!report) return;
    setExportingPdf(true);
    try {
      await downloadParentMonitoringPdf(report);
      toast.success("Ringkasan laporan PDF berhasil diunduh.");
    } catch {
      toast.error("Gagal membuat berkas PDF ringkasan pantauan.");
    } finally {
      setExportingPdf(false);
    }
  };

  if (loading) {
    return (
      <ModulePageShell
        title="Pantauan Orang Tua"
        eyebrow="Portal Siswa dan Orang Tua"
        description="Ringkasan terpadu kehadiran harian, capaian nilai KKM, pembinaan karakter, dan riwayat pemberitahuan sekolah."
        icon={UserCheck}
        theme="navy"
        stats={[
          { label: "Kehadiran Hari Ini", value: "...", sublabel: "Status presensi" },
          { label: "Kehadiran Semester", value: "...", sublabel: "Persentase hadir" },
          { label: "Rata-rata Nilai", value: "...", sublabel: "Capaian akademik" },
          { label: "Poin Tata Tertib", value: "...", sublabel: "Status pembinaan" },
        ]}
        sheetClassName="p-8"
      >
        <div className="flex flex-col items-center justify-center py-20 gap-2.5 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-[#1e3a8a]" />
          <p className="text-xs font-medium">
            Memuat ringkasan pantauan orang tua...
          </p>
        </div>
      </ModulePageShell>
    );
  }

  if (!report) {
    return (
      <ModulePageShell
        title="Pantauan Orang Tua"
        eyebrow={
          isPreviewMode
            ? "Pratinjau Staf · Pantauan Orang Tua"
            : "Portal Siswa dan Orang Tua"
        }
        description="Ringkasan terpadu kehadiran harian, capaian nilai KKM, pembinaan karakter, dan riwayat pemberitahuan sekolah."
        icon={UserCheck}
        theme="navy"
        actions={
          isPreviewMode && backHref ? (
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-all cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </Link>
          ) : undefined
        }
        sheetClassName="p-8"
      >
        <div className="flex flex-col items-center justify-center py-16 text-center space-y-2 text-slate-500">
          <AlertTriangle className="h-8 w-8 text-amber-500" />
          <p className="text-sm font-semibold text-slate-800">
            {isPreviewMode
              ? "Pratinjau Pantauan Orang Tua Tidak Dapat Dibuka"
              : "Data Pantauan Belum Tersedia"}
          </p>
          <p className="text-xs max-w-md">
            {errorMessage ||
              "Profil siswa belum ditemukan atau sedang tidak dapat dimuat. Silakan coba segarkan halaman atau hubungi Tata Usaha sekolah."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {isPreviewMode && backHref && (
              <Link
                href={backHref}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a8a] hover:bg-[#172554] px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {backLabel}
              </Link>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchReport(false)}
              disabled={refreshing}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Coba Muat Ulang
            </Button>
          </div>
        </div>
      </ModulePageShell>
    );
  }

  const todayTone =
    report.kehadiran.statusHariIni === "Hadir"
      ? "emerald"
      : report.kehadiran.statusHariIni === "Alfa"
        ? "rose"
        : report.kehadiran.statusHariIni === "Belum Tercatat"
          ? "default"
          : "amber";

  const disciplineTone =
    report.kedisiplinan.suratPeringatan.length > 0 ||
    report.kedisiplinan.totalPoinAktif >= 50
      ? "rose"
      : report.kedisiplinan.totalPoinAktif > 0
        ? "amber"
        : "emerald";

  return (
    <ModulePageShell
      title="Pantauan Orang Tua"
      eyebrow={
        isPreviewMode
          ? `Pratinjau Staf · Pantauan Orang Tua · ${report.periode}`
          : `Portal Siswa dan Orang Tua · ${report.periode}`
      }
      description={`Pantauan resmi kehadiran, capaian nilai KKM, dan pembinaan untuk ${report.student.namaLengkap} (NIS ${report.student.nis}, Kelas ${report.student.kelas}).`}
      icon={UserCheck}
      theme="navy"
      stats={[
        {
          label: "Kehadiran Hari Ini",
          value: report.kehadiran.statusHariIni,
          sublabel: formatTanggalIndonesiaLengkap(report.tanggalHariIni),
          tone: todayTone,
        },
        {
          label: "Kehadiran Semester",
          value:
            report.kehadiran.totalSesi > 0
              ? `${report.kehadiran.persentaseSemester}%`
              : "-",
          sublabel:
            report.kehadiran.totalSesi > 0
              ? `${report.kehadiran.totalHadir} Hadir dari ${report.kehadiran.totalSesi} sesi`
              : "Belum ada catatan sesi",
          tone:
            report.kehadiran.totalSesi === 0
              ? "default"
              : report.kehadiran.persentaseSemester >= 85
                ? "emerald"
                : report.kehadiran.persentaseSemester >= 75
                  ? "amber"
                  : "rose",
        },
        {
          label: "Rata-rata Nilai",
          value:
            report.akademik.rataRataNilai !== null
              ? report.akademik.rataRataNilai
              : "-",
          sublabel:
            report.akademik.jumlahMapelDinilai > 0
              ? `${report.akademik.jumlahTuntasKkm} tuntas dari ${report.akademik.jumlahMapelDinilai} mapel`
              : "Belum ada nilai masuk",
          tone:
            report.akademik.jumlahPerluPendampingan > 0 ? "amber" : "blue",
        },
        {
          label: "Poin Tata Tertib",
          value: `${report.kedisiplinan.totalPoinAktif} Poin`,
          sublabel: report.kedisiplinan.statusSanksi,
          tone: disciplineTone,
        },
      ]}
      tabsLabel="Navigasi pantauan orang tua"
      activeTab={activeTab}
      onTabChange={(key) => setActiveTab(key)}
      tabs={[
        {
          key: "ringkasan",
          label: "Ringkasan dan Kontak Wali",
        },
        {
          key: "kehadiran",
          label: "Rekap Kehadiran",
          badge:
            report.kehadiran.totalAlfa > 0 ? (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-rose-500/15 text-rose-700">
                {report.kehadiran.totalAlfa} Alfa
              </span>
            ) : undefined,
        },
        {
          key: "nilai",
          label: "Capaian Nilai",
          badge: (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-blue-500/15 text-blue-700">
              {report.akademik.daftarNilai.length}
            </span>
          ),
        },
        {
          key: "pembinaan",
          label: "Sikap, Pembinaan dan Pesan",
          badge:
            report.riwayatWhatsapp.length > 0 ? (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 text-emerald-700">
                {report.riwayatWhatsapp.length}
              </span>
            ) : undefined,
        },
      ]}
      sheetClassName="p-5 sm:p-6 space-y-5"
      actions={
        <>
          {isPreviewMode && backHref && (
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-all cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </Link>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchReport(false)}
            disabled={refreshing}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Segarkan Data
          </Button>
          <Button
            size="sm"
            className="bg-blue-600 hover:bg-blue-500 text-white border border-blue-400/25 shadow-xs"
            onClick={() => void handleDownloadPdf()}
            disabled={exportingPdf}
          >
            {exportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            Unduh Ringkasan PDF
          </Button>
        </>
      }
    >
      {isPreviewMode && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/75 px-4 py-3 flex items-start gap-3 text-xs text-blue-950">
          <Eye className="h-4 w-4 text-[#1e3a8a] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <span className="font-semibold">Mode Pratinjau Staf:</span>{" "}
            Tampilan ini menampilkan data yang sama seperti halaman Pantauan
            Orang Tua milik siswa. Catatan konseling BK berstatus Rahasia tetap
            disembunyikan secara otomatis dan aksi konfirmasi orang tua
            dinonaktifkan.
          </p>
        </div>
      )}

      {/* TAB 1: RINGKASAN DAN KONTAK WALI */}
      {activeTab === "ringkasan" && (
        <div className="space-y-5">
          {/* Panel Peringatan Cepat */}
          {report.peringatanCepat.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report.peringatanCepat.map((alert) => {
                const styles =
                  alert.severity === "danger"
                    ? "border-rose-200 bg-rose-50/80 text-rose-900"
                    : alert.severity === "warning"
                      ? "border-amber-200 bg-amber-50/80 text-amber-900"
                      : "border-sky-200 bg-sky-50/80 text-sky-900";
                return (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => setActiveTab(alert.targetTab)}
                    className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-all hover:shadow-xs cursor-pointer ${styles}`}
                  >
                    {alert.severity === "info" ? (
                      <Info className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold">{alert.title}</p>
                      <p className="text-[11px] opacity-85 leading-relaxed">
                        {alert.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Grid Utama: Profil & Kontak + Grafik Tren */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Kartu Kiri: Profil Siswa, Wali Kelas & Kontak WA Orang Tua */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 border border-blue-200 text-[#1e3a8a]">
                  <GraduationCap className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Identitas Siswa dan Kontak Wali
                  </h2>
                  <p className="text-xs text-slate-500">
                    Informasi kelas, wali kelas, dan kontak notifikasi orang tua.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Nama Siswa</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {report.student.namaLengkap}
                  </span>
                </div>
                <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">NIS dan Kelas</span>
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {report.student.nis} · {report.student.kelas}
                  </span>
                </div>
                <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Wali Kelas</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {report.waliKelas.nama}
                  </span>
                </div>
                <div className="flex justify-between gap-2 py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Nama Orang Tua</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {report.student.namaOrtu || "Belum didaftarkan"}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-emerald-700" />
                    Kontak WhatsApp Notifikasi
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      Boolean(normalizeIndonesiaPhone(report.student.noWaOrtu)) &&
                      report.student.waOptIn
                        ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {Boolean(normalizeIndonesiaPhone(report.student.noWaOrtu)) &&
                    report.student.waOptIn
                      ? "Aktif Menerima"
                      : "Belum Aktif"}
                  </span>
                </div>
                <p className="font-mono text-xs font-semibold text-emerald-800 tabular-nums">
                  {report.student.noWaOrtu
                    ? formatPhoneDisplay(report.student.noWaOrtu)
                    : "Nomor belum terdaftar di sistem"}
                </p>
                <p className="text-[11px] text-emerald-800/80 leading-relaxed">
                  {Boolean(normalizeIndonesiaPhone(report.student.noWaOrtu)) &&
                  report.student.waOptIn
                    ? "Laporan kehadiran harian dikirim otomatis dari nomor resmi sekolah ke nomor di atas."
                    : "Hubungi Wali Kelas atau Tata Usaha untuk mendaftarkan atau mengaktifkan nomor WhatsApp orang tua."}
                </p>
              </div>
            </div>

            {/* Kartu Kanan: Grafik Tren Kehadiran Harian */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs flex flex-col justify-between space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-[#1e3a8a]" />
                    Tren Kehadiran Harian Semester Aktif
                  </h2>
                  <p className="text-xs text-slate-500">
                    Perbandingan sesi hadir dan ketidakhadiran dalam 20 hari pencatatan terakhir.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                    H: {report.kehadiran.totalHadir}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                    I+S: {report.kehadiran.totalIzin + report.kehadiran.totalSakit}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                    A: {report.kehadiran.totalAlfa}
                  </span>
                </div>
              </div>

              <div className="h-[240px] w-full">
                {report.kehadiran.trenHarian.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={report.kehadiran.trenHarian}>
                      <defs>
                        <linearGradient id="ortuHadirGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#1e3a8a" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#1e3a8a" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: "#64748b" }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: "#64748b" }}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: "12px",
                          borderColor: "#e2e8f0",
                          fontSize: "12px",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="hadir"
                        name="Sesi Hadir"
                        stroke="#1e3a8a"
                        strokeWidth={2.5}
                        fill="url(#ortuHadirGrad)"
                      />
                      <Area
                        type="monotone"
                        dataKey="alfa"
                        name="Sesi Alfa"
                        stroke="#e11d48"
                        strokeWidth={2}
                        fill="transparent"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    Belum ada data kehadiran yang tercatat pada semester ini.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Ringkasan Ekstrakurikuler */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Award className="h-4 w-4 text-[#1e3a8a]" />
              Kegiatan Ekstrakurikuler Semester Aktif
            </h3>
            {report.ekstrakurikuler.length === 0 ? (
              <p className="text-xs text-slate-500">
                Belum ada kegiatan ekstrakurikuler aktif yang diikuti siswa pada semester ini.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {report.ekstrakurikuler.map((eks) => (
                  <div
                    key={eks.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {eks.nama}
                      </span>
                      {eks.nilaiPredikat && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {eks.nilaiPredikat}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Pembina: {eks.pembinaNama || "Belum ditetapkan"}
                    </p>
                    {eks.jadwal && (
                      <p className="text-[11px] text-slate-500">{eks.jadwal}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: REKAP KEHADIRAN */}
      {activeTab === "kehadiran" && (
        <div className="space-y-5">
          {/* Ringkasan Kehadiran per Mata Pelajaran */}
          {report.kehadiran.perMapel.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {report.kehadiran.perMapel.map((m) => (
                <div
                  key={m.mapel}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {m.mapel}
                    </span>
                    <span className="font-mono text-xs font-bold text-[#1e3a8a] tabular-nums">
                      {m.persentase}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#1e3a8a]"
                      style={{ width: `${Math.min(100, m.persentase)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                    <span>Hadir {m.hadir}</span>
                    <span>Izin {m.izin}</span>
                    <span>Sakit {m.sakit}</span>
                    <span className={m.alfa > 0 ? "text-rose-600 font-semibold" : ""}>
                      Alfa {m.alfa}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Cari mata pelajaran, tanggal, atau catatan..."
                value={attSearch}
                onChange={(e) => {
                  setAttSearch(e.target.value);
                  setAttPage(1);
                }}
                className="pl-10 h-10 rounded-xl text-xs bg-slate-50 border-slate-200 focus:bg-white"
              />
            </div>
            <Select
              value={attStatusFilter}
              onValueChange={(val) => {
                setAttStatusFilter(val || "all");
                setAttPage(1);
              }}
            >
              <SelectTrigger className="w-full sm:w-[175px] h-10 rounded-xl text-xs bg-slate-50 border-slate-200">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua Status Hadir</SelectItem>
                <SelectItem value="Hadir">Hadir</SelectItem>
                <SelectItem value="Izin">Izin</SelectItem>
                <SelectItem value="Sakit">Sakit</SelectItem>
                <SelectItem value="Alfa">Alfa</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tanggal</TableHead>
                    <TableHead>Mata Pelajaran</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Catatan</TableHead>
                    <TableHead className="text-right pr-5">
                      Konfirmasi Orang Tua
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedAttendance.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-10 text-center text-xs text-slate-500"
                      >
                        Tidak ada catatan presensi yang sesuai dengan filter.
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedAttendance.map((row) => {
                      const ack =
                        ackMap.get(`ABSENSI_ALFA:${row.ackKey}`) ||
                        ackMap.get(`ABSENSI_ALFA:${row.id}`);
                      return (
                        <TableRow key={row.id}>
                          <TableCell className="text-xs font-medium text-slate-800 whitespace-nowrap tabular-nums">
                            {formatTanggalIndonesiaLengkap(row.tanggal)}
                          </TableCell>
                          <TableCell className="text-xs font-semibold text-slate-900">
                            {row.mapel}
                          </TableCell>
                          <TableCell>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${getAttendanceBadgeClass(row.status)}`}
                            >
                              {row.status}
                            </span>
                          </TableCell>
                          <TableCell className="text-xs text-slate-600 max-w-xs">
                            {ack?.catatanOrangTua ? (
                              <span>Catatan Ortu: {ack.catatanOrangTua}</span>
                            ) : (
                              row.catatan || "-"
                            )}
                          </TableCell>
                          <TableCell className="text-right pr-5">
                            {row.status === "Alfa" ? (
                              ack ? (
                                <button
                                  type="button"
                                  disabled={isPreviewMode}
                                  onClick={() =>
                                    openAckModal(
                                      "ABSENSI_ALFA",
                                      row.ackKey,
                                      `${row.mapel} pada ${formatTanggalIndonesiaLengkap(row.tanggal)}`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer disabled:cursor-default"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Diketahui {ack.acknowledgedByName}
                                </button>
                              ) : !isPreviewMode ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7.5 text-xs gap-1"
                                  onClick={() =>
                                    openAckModal(
                                      "ABSENSI_ALFA",
                                      row.ackKey,
                                      `${row.mapel} pada ${formatTanggalIndonesiaLengkap(row.tanggal)}`
                                    )
                                  }
                                >
                                  <ClipboardCheck className="h-3.5 w-3.5 text-[#1e3a8a]" />
                                  Konfirmasi
                                </Button>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  Menunggu konfirmasi
                                </span>
                              )
                            ) : (
                              <span className="text-[11px] text-slate-400">-</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Cards */}
            <div className="block md:hidden divide-y divide-slate-100">
              {paginatedAttendance.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Tidak ada catatan presensi yang sesuai dengan filter.
                </div>
              ) : (
                paginatedAttendance.map((row) => {
                  const ack =
                    ackMap.get(`ABSENSI_ALFA:${row.ackKey}`) ||
                    ackMap.get(`ABSENSI_ALFA:${row.id}`);
                  return (
                    <div key={row.id} className="p-4 space-y-2 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            {row.mapel}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {formatTanggalIndonesiaLengkap(row.tanggal)}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getAttendanceBadgeClass(row.status)}`}
                        >
                          {row.status}
                        </span>
                      </div>
                      {(ack?.catatanOrangTua || row.catatan) && (
                        <p className="text-xs text-slate-600">
                          {ack?.catatanOrangTua
                            ? `Catatan Ortu: ${ack.catatanOrangTua}`
                            : row.catatan}
                        </p>
                      )}
                      {row.status === "Alfa" && (
                        <div className="pt-1 flex justify-end">
                          {ack ? (
                            <button
                              type="button"
                              disabled={isPreviewMode}
                              onClick={() =>
                                openAckModal(
                                  "ABSENSI_ALFA",
                                  row.ackKey,
                                  `${row.mapel} pada ${formatTanggalIndonesiaLengkap(row.tanggal)}`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer disabled:cursor-default"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Diketahui {ack.acknowledgedByName}
                            </button>
                          ) : !isPreviewMode ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs gap-1"
                              onClick={() =>
                                openAckModal(
                                  "ABSENSI_ALFA",
                                  row.ackKey,
                                  `${row.mapel} pada ${formatTanggalIndonesiaLengkap(row.tanggal)}`
                                )
                              }
                            >
                              <ClipboardCheck className="h-3.5 w-3.5 text-[#1e3a8a]" />
                              Konfirmasi Orang Tua
                            </Button>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Menunggu konfirmasi
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {attTotalPages > 1 && (
              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  Halaman <strong className="text-slate-800">{safeAttPage}</strong>{" "}
                  dari <strong className="text-slate-800">{attTotalPages}</strong> (
                  {filteredAttendance.length} sesi)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    disabled={safeAttPage <= 1}
                    onClick={() => setAttPage(Math.max(1, safeAttPage - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5 mr-1" />
                    Sebelumnya
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    disabled={safeAttPage >= attTotalPages}
                    onClick={() =>
                      setAttPage(Math.min(attTotalPages, safeAttPage + 1))
                    }
                  >
                    Selanjutnya
                    <ChevronRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CAPAIAN NILAI VS KKM */}
      {activeTab === "nilai" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-700">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#1e3a8a] shrink-0" />
              <span>
                Target ketuntasan minimum (KKM) standar sekolah adalah{" "}
                <strong className="font-mono text-[#1e3a8a]">
                  {report.akademik.kkmDefault}
                </strong>{" "}
                dan dapat berbeda pada tiap mata pelajaran sesuai kurikulum.
              </span>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-900 shrink-0 tabular-nums">
              Tuntas: {report.akademik.jumlahTuntasKkm} dari{" "}
              {report.akademik.jumlahMapelDinilai} mapel
            </span>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mata Pelajaran</TableHead>
                    <TableHead>Guru Pengampu</TableHead>
                    <TableHead>Rincian Komponen</TableHead>
                    <TableHead className="text-center">KKM</TableHead>
                    <TableHead className="text-center">Nilai Akhir</TableHead>
                    <TableHead className="text-right pr-5">Status KKM</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.akademik.daftarNilai.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-10 text-center text-xs text-slate-500"
                      >
                        Belum ada mata pelajaran yang terdaftar untuk kelas ini.
                      </TableCell>
                    </TableRow>
                  ) : (
                    report.akademik.daftarNilai.map((item) => {
                      const komponenEntries = Object.entries(item.komponen);
                      return (
                        <TableRow key={item.namaMapel}>
                          <TableCell className="text-xs font-semibold text-slate-900">
                            {item.namaMapel}
                          </TableCell>
                          <TableCell className="text-xs text-slate-600">
                            {item.guruPengampu}
                          </TableCell>
                          <TableCell>
                            {komponenEntries.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {komponenEntries.map(([k, v]) => (
                                  <span
                                    key={k}
                                    className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-mono text-slate-700 tabular-nums"
                                  >
                                    {k}: {v}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">
                                Belum ada rincian
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-center font-mono text-xs text-slate-600 tabular-nums">
                            {item.kkm}
                          </TableCell>
                          <TableCell className="text-center font-mono text-xs font-bold text-slate-900 tabular-nums">
                            {item.nilaiAkhir !== null ? item.nilaiAkhir : "-"}
                          </TableCell>
                          <TableCell className="text-right pr-5">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium border ${
                                item.statusKkm === "Tuntas"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : item.statusKkm === "Perlu Pendampingan"
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {item.statusKkm}
                            </span>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Cards Nilai */}
            <div className="block md:hidden divide-y divide-slate-100">
              {report.akademik.daftarNilai.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Belum ada mata pelajaran terdaftar.
                </div>
              ) : (
                report.akademik.daftarNilai.map((item) => (
                  <div key={item.namaMapel} className="p-4 space-y-2 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          {item.namaMapel}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.guruPengampu}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border shrink-0 ${
                          item.statusKkm === "Tuntas"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : item.statusKkm === "Perlu Pendampingan"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {item.statusKkm}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-xs font-mono tabular-nums">
                      <span className="text-slate-500">KKM: {item.kkm}</span>
                      <span className="font-bold text-slate-900">
                        Nilai: {item.nilaiAkhir !== null ? item.nilaiAkhir : "-"}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SIKAP, PEMBINAAN DAN RIWAYAT PESAN WHATSAPP */}
      {activeTab === "pembinaan" && (
        <div className="space-y-5">
          {/* Jaminan Privasi BK */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 flex items-start gap-2.5 text-xs text-slate-600">
            <ShieldCheck className="h-4 w-4 text-[#1e3a8a] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Demi menjaga kode etik dan privasi peserta didik, halaman ini hanya menampilkan catatan pembinaan yang bersifat terbuka. Sesi konseling pribadi berstatus rahasia di Ruang BK tidak ditampilkan di sini.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Catatan Wali Kelas & Surat Peringatan */}
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Catatan Wali Kelas
                  </h3>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                    Rapor: {report.akademik.statusRapor}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 rounded-xl p-3.5 border border-slate-100">
                  {report.akademik.catatanWaliKelas ||
                    "Belum ada catatan khusus dari Wali Kelas pada semester ini."}
                </p>
                {report.akademik.reportNoteId &&
                  report.akademik.catatanWaliKelas && (() => {
                    const catatanAck = ackMap.get(
                      `CATATAN_WALI:${report.akademik.reportNoteId}`
                    );
                    return (
                      <div className="space-y-2">
                        {catatanAck?.catatanOrangTua && (
                          <p className="text-[11px] text-emerald-800 bg-emerald-50/70 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                            Catatan Ortu: {catatanAck.catatanOrangTua}
                          </p>
                        )}
                        <div className="flex justify-end">
                          {catatanAck ? (
                            <button
                              type="button"
                              disabled={isPreviewMode}
                              onClick={() =>
                                openAckModal(
                                  "CATATAN_WALI",
                                  report.akademik.reportNoteId!,
                                  `Catatan Wali Kelas periode ${report.periode}`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer disabled:cursor-default"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Diketahui {catatanAck.acknowledgedByName}
                            </button>
                          ) : (
                            !isPreviewMode && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs gap-1"
                                onClick={() =>
                                  openAckModal(
                                    "CATATAN_WALI",
                                    report.akademik.reportNoteId!,
                                    `Catatan Wali Kelas periode ${report.periode}`
                                  )
                                }
                              >
                                <ClipboardCheck className="h-3.5 w-3.5 text-[#1e3a8a]" />
                                Konfirmasi Telah Membaca
                              </Button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })()}
              </div>

              {/* Surat Peringatan & Pelanggaran */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Catatan Tata Tertib dan Surat Peringatan
                  </h3>
                  <span className="font-mono text-xs font-bold text-slate-800 tabular-nums">
                    {report.kedisiplinan.totalPoinAktif} Poin Aktif
                  </span>
                </div>

                {report.kedisiplinan.suratPeringatan.length > 0 && (
                  <div className="space-y-2">
                    {report.kedisiplinan.suratPeringatan.map((sp) => {
                      const ack = ackMap.get(`SURAT_PERINGATAN:${sp.id}`);
                      return (
                        <div
                          key={sp.id}
                          className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-rose-900">
                              Surat Peringatan {sp.tingkatSp} ({sp.nomorSurat})
                            </span>
                            <span className="text-[11px] font-medium text-rose-700">
                              {sp.statusPanggilan}
                            </span>
                          </div>
                          <p className="text-[11px] text-rose-800">
                            Terbit {formatTanggalIndonesiaLengkap(sp.tanggalTerbit)} ·{" "}
                            {sp.alasan || "Pembinaan disiplin sekolah"}
                          </p>
                          {ack?.catatanOrangTua && (
                            <p className="text-[11px] text-emerald-800 bg-emerald-50/70 border border-emerald-200 rounded-lg px-2.5 py-1">
                              Catatan Ortu: {ack.catatanOrangTua}
                            </p>
                          )}
                          <div className="flex justify-end pt-1">
                            {ack ? (
                              <button
                                type="button"
                                disabled={isPreviewMode}
                                onClick={() =>
                                  openAckModal(
                                    "SURAT_PERINGATAN",
                                    sp.id,
                                    `Surat Peringatan ${sp.tingkatSp} (${sp.nomorSurat})`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer disabled:cursor-default"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Diketahui {ack.acknowledgedByName}
                              </button>
                            ) : (
                              !isPreviewMode && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px] bg-white"
                                  onClick={() =>
                                    openAckModal(
                                      "SURAT_PERINGATAN",
                                      sp.id,
                                      `Surat Peringatan ${sp.tingkatSp} (${sp.nomorSurat})`
                                    )
                                  }
                                >
                                  Konfirmasi Orang Tua
                                </Button>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {report.kedisiplinan.pelanggaran.length === 0 ? (
                  <p className="text-xs text-emerald-700 bg-emerald-50/60 border border-emerald-200/70 rounded-xl p-3">
                    Tidak ada catatan pelanggaran tata tertib pada semester ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {report.kedisiplinan.pelanggaran.map((v) => {
                      const ack = ackMap.get(`PELANGGARAN:${v.id}`);
                      return (
                        <div
                          key={v.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-1.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-semibold text-slate-900">
                                {v.namaPelanggaran || "Catatan Pelanggaran"}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {formatTanggalIndonesiaLengkap(v.tanggal)} ·{" "}
                                {v.status}
                              </p>
                            </div>
                            <span className="font-mono text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                              +{v.poin}
                            </span>
                          </div>
                          {v.keterangan && (
                            <p className="text-[11px] text-slate-600">
                              {v.keterangan}
                            </p>
                          )}
                          {ack?.catatanOrangTua && (
                            <p className="text-[11px] text-emerald-800 bg-emerald-50/70 border border-emerald-200 rounded-lg px-2.5 py-1">
                              Catatan Ortu: {ack.catatanOrangTua}
                            </p>
                          )}
                          <div className="flex justify-end">
                            {ack ? (
                              <button
                                type="button"
                                disabled={isPreviewMode}
                                onClick={() =>
                                  openAckModal(
                                    "PELANGGARAN",
                                    v.id,
                                    `${v.namaPelanggaran || "Pelanggaran"} (${formatTanggalIndonesiaLengkap(v.tanggal)})`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer disabled:cursor-default"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Diketahui {ack.acknowledgedByName}
                              </button>
                            ) : (
                              !isPreviewMode && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px]"
                                  onClick={() =>
                                    openAckModal(
                                      "PELANGGARAN",
                                      v.id,
                                      `${v.namaPelanggaran || "Pelanggaran"} (${formatTanggalIndonesiaLengkap(v.tanggal)})`
                                    )
                                  }
                                >
                                  Konfirmasi
                                </Button>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Log Pengamatan Terbuka + Riwayat Pesan WhatsApp */}
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <HeartHandshake className="h-4 w-4 text-[#1e3a8a]" />
                  Catatan Perkembangan Sikap Terbuka
                </h3>
                {report.kedisiplinan.logPengamatanTerbuka.length === 0 &&
                report.kedisiplinan.konselingUmum.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada catatan pengamatan terbuka atau sesi bimbingan umum untuk ditampilkan.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {report.kedisiplinan.logPengamatanTerbuka.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {log.aspekPengamatan}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatTanggalIndonesiaLengkap(log.tanggal)}
                          </span>
                        </div>
                        <p className="text-slate-700 leading-relaxed">
                          {log.catatanPerkembangan}
                        </p>
                        {log.rekomendasi && (
                          <p className="text-[11px] text-[#1e3a8a] font-medium">
                            Saran pembinaan: {log.rekomendasi}
                          </p>
                        )}
                      </div>
                    ))}
                    {report.kedisiplinan.konselingUmum.map((sesi) => (
                      <div
                        key={sesi.id}
                        className="rounded-xl border border-blue-200/70 bg-blue-50/40 p-3 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {sesi.jenisLayanan} ({sesi.kategori})
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatTanggalIndonesiaLengkap(sesi.tanggal)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600">
                          Status: {sesi.statusKasus}
                          {sesi.tindakLanjut
                            ? ` · Tindak lanjut: ${sesi.tindakLanjut}`
                            : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-emerald-700" />
                  Riwayat Pemberitahuan WhatsApp Sekolah
                </h3>
                {report.riwayatWhatsapp.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada riwayat pesan notifikasi WhatsApp yang dikirimkan untuk siswa ini.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                    {report.riwayatWhatsapp.map((wa) => (
                      <div
                        key={wa.id}
                        className="rounded-xl border border-emerald-200/70 bg-emerald-50/35 p-3 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {wa.kategori}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${getLogStatusBadgeClass(wa.status as WhatsappLogStatus)}`}
                          >
                            {wa.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Kepada {wa.recipientName} (
                          {formatPhoneDisplay(wa.recipientPhone)}) ·{" "}
                          {formatDateTimeId(wa.sentAt || wa.createdAt)}
                        </p>
                        <p className="text-xs text-slate-700 whitespace-pre-wrap line-clamp-4 leading-relaxed">
                          {wa.pesan}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dialog Konfirmasi Orang Tua */}
      <Dialog
        open={Boolean(ackTarget)}
        onOpenChange={(open) => {
          if (!open && !savingAck) setAckTarget(null);
        }}
      >
        <DialogContent className="max-w-md rounded-2xl border-slate-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Konfirmasi Pantauan Orang Tua
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 leading-relaxed">
              {ackTarget
                ? `${PARENT_ACK_TYPE_LABELS[ackTarget.referenceType]}: ${ackTarget.contextLabel}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="ack-name" className="text-xs font-semibold">
                Nama Orang Tua atau Wali
              </Label>
              <Input
                id="ack-name"
                value={ackName}
                onChange={(e) => setAckName(e.target.value)}
                placeholder="Contoh: Ziyad"
                maxLength={120}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ack-note" className="text-xs font-semibold">
                Catatan atau Keterangan Singkat (Opsional)
              </Label>
              <Textarea
                id="ack-note"
                rows={3}
                value={ackNote}
                onChange={(e) => setAckNote(e.target.value)}
                placeholder="Misalnya: Sudah diterima, ananda izin karena keperluan keluarga."
                maxLength={500}
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={savingAck}
              onClick={() => setAckTarget(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-[#1e3a8a] hover:bg-[#172554] text-white"
              disabled={savingAck}
              onClick={() => void handleSubmitAck()}
            >
              {savingAck && (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              )}
              Simpan Konfirmasi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ModulePageShell>
  );
}
