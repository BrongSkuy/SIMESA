"use client";

import React, { useState, useEffect, useCallback } from "react";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Activity,
  Search,
  RotateCcw,
  Eye,
  EyeOff,
  Copy,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  Info,
  CircleAlert,
  FileText,
  Lock,
  Trash2,
  AlertTriangle,
  Download,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  ShieldAlert,
} from "lucide-react";
import {
  downloadStyledExcel,
  statusBadgeCellStyle,
  type StyledColumnDef,
} from "@/lib/excel-styled";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import {
  ActivityLogItem,
  AuditSummaryStats,
  AUDIT_ACTIONS,
  AUDIT_MODULES,
  AUDIT_KPI_CARD_INFO,
  AuditKpiKey,
  MODULE_LABELS,
  ACTION_LABELS,
  formatRoleLabel,
  formatAuditTimestamp,
  getInitials,
  getActionBadgeStyle,
  getModuleBadgeStyle,
} from "@/lib/audit";
import { getRoleBadgeClass } from "@/lib/rbac";

export function ActivityLogView() {
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [summary, setSummary] = useState<AuditSummaryStats>({
    totalHariIni: 0,
    akademikNilaiCount: 0,
    kesiswaanDisiplinCount: 0,
    keamananAkunCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [totalRecords, setTotalRecords] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const pageSize = 15;

  // Filter states
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedModule, setSelectedModule] = useState<string>("all");
  const [selectedAction, setSelectedAction] = useState<string>("all");
  const [selectedRole, setSelectedRole] = useState<string>("all");

  // Detail Modal State & Privasi IP
  const [selectedLog, setSelectedLog] = useState<ActivityLogItem | null>(null);
  const [isIpRevealed, setIsIpRevealed] = useState(false);

  // Popup Informasi Cakupan Kartu KPI
  const [activeKpiInfoKey, setActiveKpiInfoKey] = useState<AuditKpiKey | null>(
    null
  );

  // Superadmin Pembersihan Riwayat Lama State
  const { data: session } = authClient.useSession();
  const rawRole = String(
    (session?.user as Record<string, unknown> | undefined)?.appRole || ""
  ).toUpperCase();
  const isSuperadmin = rawRole === "SUPERADMIN";
  const [purgeModalOpen, setPurgeModalOpen] = useState(false);
  const [purgeStep, setPurgeStep] = useState<1 | 2>(1);
  const [purgeDays, setPurgeDays] = useState("180");
  const [isPurging, setIsPurging] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isDownloadingExcel, setIsDownloadingExcel] = useState(false);
  const [hasDownloadedExcel, setHasDownloadedExcel] = useState(false);
  const [confirmWithoutDownload, setConfirmWithoutDownload] = useState(false);

  const handleOpenLogDetail = (log: ActivityLogItem) => {
    setIsIpRevealed(false);
    setSelectedLog(log);
  };

  const handleCloseLogDetail = () => {
    setIsIpRevealed(false);
    setSelectedLog(null);
  };

  const handleCopyIp = async (ip: string) => {
    try {
      await navigator.clipboard.writeText(ip);
      toast.success("Alamat IP berhasil disalin");
    } catch {
      toast.error("Gagal menyalin alamat IP");
    }
  };

  const openPurgeModal = () => {
    setPurgeStep(1);
    setHasDownloadedExcel(false);
    setConfirmWithoutDownload(false);
    setPurgeModalOpen(true);
  };

  const downloadStyledAuditWorkbook = async (
    data: ActivityLogItem[],
    options: {
      fileName: string;
      title: string;
      filterSummary: string;
      includeIpAddress: boolean;
    }
  ) => {
    const dateStr = new Date().toISOString().split("T")[0];

    const mainColumns: StyledColumnDef[] = [
      { key: "No", header: "No", width: 6, align: "center" },
      { key: "Waktu", header: "Waktu Pencatatan", width: 24, align: "center" },
      { key: "Pengguna", header: "Nama Pengguna", minWidth: 22, align: "left" },
      { key: "Peran", header: "Peran", width: 18, align: "center" },
      { key: "Modul", header: "Modul", width: 22, align: "center" },
      {
        key: "Aksi",
        header: "Jenis Aksi",
        width: 18,
        align: "center",
        semanticStyle: statusBadgeCellStyle,
      },
      { key: "Target", header: "Data Terkait", minWidth: 22, align: "left" },
      {
        key: "Uraian",
        header: "Uraian Aktivitas",
        width: 44,
        align: "left",
        wrapText: true,
      },
    ];

    if (options.includeIpAddress) {
      mainColumns.push(
        { key: "IP", header: "Alamat IP", width: 16, align: "center" },
        {
          key: "Metadata",
          header: "Rincian Tambahan",
          width: 34,
          align: "left",
          wrapText: true,
        }
      );
    }

    const mainRows = data.map((item, idx) => {
      const base: Record<string, string | number> = {
        No: idx + 1,
        Waktu: formatAuditTimestamp(item.createdAt),
        Pengguna: item.userName || "-",
        Peran: formatRoleLabel(item.userRole),
        Modul: MODULE_LABELS[item.module] || item.module,
        Aksi: ACTION_LABELS[item.action] || item.action,
        Target: item.targetName || "-",
        Uraian: item.description || "-",
      };
      if (options.includeIpAddress) {
        base.IP = item.ipAddress || "127.0.0.1";
        base.Metadata = item.details || "-";
      }
      return base;
    });

    const moduleCounts: Record<string, number> = {};
    data.forEach((item) => {
      const label = MODULE_LABELS[item.module] || item.module;
      moduleCounts[label] = (moduleCounts[label] || 0) + 1;
    });

    const summaryRows = [
      { Kategori: "Aktivitas Hari Ini (Ringkasan Sistem)", Jumlah: summary.totalHariIni },
      { Kategori: "Akademik dan Nilai (Ringkasan Sistem)", Jumlah: summary.akademikNilaiCount },
      { Kategori: "Kesiswaan dan Disiplin (Ringkasan Sistem)", Jumlah: summary.kesiswaanDisiplinCount },
      { Kategori: "Keamanan dan Akses (Ringkasan Sistem)", Jumlah: summary.keamananAkunCount },
      ...AUDIT_MODULES.map((mod) => {
        const label = MODULE_LABELS[mod];
        return {
          Kategori: `Rekap Modul: ${label}`,
          Jumlah: moduleCounts[label] || 0,
        };
      }),
    ];

    await downloadStyledExcel(options.fileName, [
      {
        name: "Riwayat Aktivitas",
        title: options.title,
        theme: "obsidian",
        landscape: true,
        metadata: [
          { label: "Cakupan", value: options.filterSummary },
          { label: "Total Catatan", value: `${mainRows.length} Catatan` },
          { label: "Tanggal Ekspor", value: dateStr },
        ],
        columns: mainColumns,
        rows: mainRows,
      },
      {
        name: "Ringkasan Statistik",
        title: "Ringkasan Statistik Riwayat Aktivitas",
        theme: "obsidian",
        landscape: false,
        metadata: [
          { label: "Cakupan", value: options.filterSummary },
          { label: "Total Data Berkas", value: `${mainRows.length} Catatan` },
        ],
        columns: [
          { key: "Kategori", header: "Kategori Ringkasan", width: 42, align: "left" },
          { key: "Jumlah", header: "Jumlah Catatan", width: 18, align: "center" },
        ],
        rows: summaryRows,
        summaryRow: {
          Kategori: "Total Catatan dalam Berkas Ini",
          Jumlah: mainRows.length,
        },
      },
    ]);
  };

  const handleDownloadExcel = async () => {
    setIsDownloadingExcel(true);
    try {
      const res = await fetch("/api/audit-logs?limit=50000");
      if (!res.ok) throw new Error("Gagal mengambil data riwayat aktivitas");
      const json = await res.json();
      const data: ActivityLogItem[] = json.logs || [];

      if (data.length === 0) {
        toast.info("Belum ada data riwayat aktivitas untuk diunduh");
        return;
      }

      const dateStr = new Date().toISOString().split("T")[0];
      await downloadStyledAuditWorkbook(data, {
        fileName: `Cadangan_Riwayat_Aktivitas_SIMESA_${dateStr}.xlsx`,
        title: "Arsip Cadangan Riwayat Aktivitas Sistem",
        filterSummary: "Seluruh Riwayat Sistem (Cadangan Penuh)",
        includeIpAddress: true,
      });

      setHasDownloadedExcel(true);
      toast.success("Berkas cadangan Excel (.xlsx) berhasil diunduh");
    } catch (err) {
      console.error("Gagal mengunduh Excel:", err);
      toast.error("Gagal mengunduh berkas cadangan Excel");
    } finally {
      setIsDownloadingExcel(false);
    }
  };

  const handlePurgeLogs = async () => {
    setIsPurging(true);
    try {
      const res = await fetch(`/api/audit-logs?days=${purgeDays}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(
          data.message || "Riwayat aktivitas lama berhasil dibersihkan"
        );
        setPurgeModalOpen(false);
        fetchSummary();
        fetchLogs(1);
      } else {
        toast.error(data.error || "Gagal membersihkan riwayat aktivitas lama");
      }
    } catch {
      toast.error("Terjadi kesalahan saat membersihkan riwayat aktivitas lama");
    } finally {
      setIsPurging(false);
    }
  };

  // Fetch summary
  const fetchSummary = useCallback(async () => {
    try {
      const res = await fetch("/api/audit-logs/overview");
      if (res.ok) {
        const data = await res.json();
        setSummary(data);
      }
    } catch (err) {
      console.error("Gagal mengambil ringkasan audit:", err);
    }
  }, []);

  // Fetch logs with filters and pagination
  const fetchLogs = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("page", String(page));
        params.set("limit", String(pageSize));

        if (searchQuery.trim()) {
          params.set("search", searchQuery.trim());
        }
        if (selectedModule !== "all") {
          params.set("module", selectedModule);
        }
        if (selectedAction !== "all") {
          params.set("action", selectedAction);
        }
        if (selectedRole !== "all") {
          params.set("userRole", selectedRole);
        }

        const res = await fetch(`/api/audit-logs?${params.toString()}`);
        if (res.ok) {
          const result = await res.json();
          setLogs(result.logs || []);
          setTotalRecords(result.total || 0);
          setCurrentPage(result.page || 1);
          setTotalPages(result.totalPages || 1);
        }
      } catch (err) {
        console.error("Gagal mengambil data log:", err);
      } finally {
        setLoading(false);
      }
    },
    [searchQuery, selectedModule, selectedAction, selectedRole]
  );

  // Initial load
  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  // Load logs on filter change
  useEffect(() => {
    fetchLogs(1);
  }, [fetchLogs]);

  // Reset filters
  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedModule("all");
    setSelectedAction("all");
    setSelectedRole("all");
  };

  // Ekspor riwayat aktivitas sesuai filter aktif ke Microsoft Excel (.xlsx)
  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      if (selectedModule !== "all") params.set("module", selectedModule);
      if (selectedAction !== "all") params.set("action", selectedAction);
      if (selectedRole !== "all") params.set("userRole", selectedRole);
      params.set("limit", "50000");

      const res = await fetch(`/api/audit-logs?${params.toString()}`);
      if (!res.ok) throw new Error("Gagal mengambil data ekspor");
      const json = await res.json();
      const exportData: ActivityLogItem[] = json.logs || [];

      if (exportData.length === 0) {
        toast.info("Tidak ada data riwayat aktivitas untuk diekspor");
        return;
      }

      const activeFilterParts: string[] = [];
      if (selectedModule !== "all") {
        activeFilterParts.push(
          `Modul ${MODULE_LABELS[selectedModule as keyof typeof MODULE_LABELS] || selectedModule}`
        );
      }
      if (selectedAction !== "all") {
        activeFilterParts.push(
          `Aksi ${ACTION_LABELS[selectedAction as keyof typeof ACTION_LABELS] || selectedAction}`
        );
      }
      if (selectedRole !== "all") {
        activeFilterParts.push(`Peran ${formatRoleLabel(selectedRole)}`);
      }
      if (searchQuery.trim()) {
        activeFilterParts.push(`Kata kunci "${searchQuery.trim()}"`);
      }

      const dateStr = new Date().toISOString().split("T")[0];
      await downloadStyledAuditWorkbook(exportData, {
        fileName: `Laporan_Riwayat_Aktivitas_SIMESA_${dateStr}.xlsx`,
        title: "Laporan Riwayat Aktivitas Sistem",
        filterSummary:
          activeFilterParts.length > 0
            ? activeFilterParts.join(", ")
            : "Semua Modul dan Peran",
        includeIpAddress: false,
      });

      toast.success(
        `${exportData.length} catatan riwayat berhasil diekspor ke Excel (.xlsx)`
      );
    } catch (err) {
      console.error("Gagal mengekspor Excel:", err);
      toast.error("Gagal mengekspor berkas Excel");
    } finally {
      setIsExportingExcel(false);
    }
  };

  const renderKpiInfoButton = (key: AuditKpiKey, label: string) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setActiveKpiInfoKey(key);
      }}
      aria-label={`Lihat rincian halaman pada kartu ${label}`}
      title="Lihat daftar halaman yang dihitung"
      className="inline-flex items-center justify-center w-5 h-5 rounded-full text-blue-200/70 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
    >
      <CircleAlert className="w-3.5 h-3.5" />
    </button>
  );

  const activeKpiInfo = activeKpiInfoKey
    ? AUDIT_KPI_CARD_INFO[activeKpiInfoKey]
    : null;

  const activeKpiCount =
    activeKpiInfoKey === "hari_ini"
      ? summary.totalHariIni
      : activeKpiInfoKey === "akademik_nilai"
      ? summary.akademikNilaiCount
      : activeKpiInfoKey === "kesiswaan_disiplin"
      ? summary.kesiswaanDisiplinCount
      : activeKpiInfoKey === "keamanan_akses"
      ? summary.keamananAkunCount
      : 0;

  return (
    <ModulePageShell
      title="Riwayat Aktivitas Sistem"
      eyebrow="Pemantauan Sistem | Portal Admin"
      description="Catatan aktivitas operasional sekolah, perubahan data akademik siswa, dan keamanan akun pengguna."
      icon={Activity}
      theme="obsidian"
      stats={[
        {
          label: "Aktivitas Hari Ini",
          value: loading ? "..." : summary.totalHariIni,
          sublabel: "Tanggal berjalan",
          onClick: handleResetFilters,
          action: renderKpiInfoButton("hari_ini", "Aktivitas Hari Ini"),
        },
        {
          label: "Akademik dan Nilai",
          value: loading ? "..." : summary.akademikNilaiCount,
          sublabel: "Nilai dan rapor",
          tone: "blue",
          action: renderKpiInfoButton("akademik_nilai", "Akademik dan Nilai"),
        },
        {
          label: "Kesiswaan dan Disiplin",
          value: loading ? "..." : summary.kesiswaanDisiplinCount,
          sublabel: "Buku poin dan BK",
          tone: "amber",
          action: renderKpiInfoButton(
            "kesiswaan_disiplin",
            "Kesiswaan dan Disiplin"
          ),
        },
        {
          label: "Keamanan dan Akses",
          value: loading ? "..." : summary.keamananAkunCount,
          sublabel: "Sesi dan proteksi akun",
          action: renderKpiInfoButton("keamanan_akses", "Keamanan dan Akses"),
        },
      ]}
      actions={
        <>
          <button
            type="button"
            disabled={isExportingExcel}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            {isExportingExcel ? "Menyiapkan Excel..." : "Ekspor Laporan Excel"}
          </button>

          <button
            type="button"
            onClick={() => {
              fetchSummary();
              fetchLogs(1);
            }}
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 border border-blue-400/25 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Segarkan Data
          </button>

          {isSuperadmin && (
            <button
              type="button"
              onClick={openPurgeModal}
              className="inline-flex items-center gap-1.5 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 rounded-xl px-3.5 py-2 text-xs font-semibold text-rose-200 transition-all cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Bersihkan Riwayat Lama
            </button>
          )}
        </>
      }
    >
      {/* 2. Filter Bar Interaktif menyatu di bagian atas White Sheet */}
      <div className="p-4 sm:p-5 border-b border-slate-100 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3.5 items-stretch lg:items-center justify-between">
          {/* Kolom Pencarian Cerdas */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              placeholder="Cari nama pengguna, data terkait, atau uraian aktivitas..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          {/* Filter Dropdowns */}
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap lg:flex-nowrap items-center gap-2.5">
            {/* Filter Modul */}
            <Select
              value={selectedModule}
              onValueChange={(val) => setSelectedModule(val || "all")}
            >
              <SelectTrigger className="h-10 text-xs w-full sm:w-[170px] rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                <SelectValue placeholder="Semua Modul" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua Modul</SelectItem>
                {AUDIT_MODULES.map((m) => (
                  <SelectItem key={m} value={m}>
                    {MODULE_LABELS[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Filter Jenis Aksi */}
            <Select
              value={selectedAction}
              onValueChange={(val) => setSelectedAction(val || "all")}
            >
              <SelectTrigger className="h-10 text-xs w-full sm:w-[160px] rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                <SelectValue placeholder="Semua Jenis Aksi" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua Jenis Aksi</SelectItem>
                {AUDIT_ACTIONS.map((a) => (
                  <SelectItem key={a} value={a}>
                    {ACTION_LABELS[a]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Filter Peran Pengguna */}
            <Select
              value={selectedRole}
              onValueChange={(val) => setSelectedRole(val || "all")}
            >
              <SelectTrigger className="h-10 text-xs w-full sm:w-[150px] rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                <SelectValue placeholder="Semua Peran" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua Peran</SelectItem>
                <SelectItem value="superadmin">Super Administrator</SelectItem>
                <SelectItem value="admin">Administrator</SelectItem>
                <SelectItem value="kepala_sekolah">Kepala Sekolah</SelectItem>
                <SelectItem value="guru">Guru Mapel</SelectItem>
                <SelectItem value="wali_kelas">Wali Kelas</SelectItem>
                <SelectItem value="guru_piket">Guru Piket</SelectItem>
                <SelectItem value="guru_bk">Guru BK</SelectItem>
                <SelectItem value="pembina_ekskul">Pembina Ekskul</SelectItem>
                <SelectItem value="staf_perpus">Staf Perpustakaan</SelectItem>
                <SelectItem value="staf_sarpras">Staf Sarpras</SelectItem>
                <SelectItem value="siswa">Siswa</SelectItem>
              </SelectContent>
            </Select>

            {/* Reset Filter Button */}
            {(searchQuery ||
              selectedModule !== "all" ||
              selectedAction !== "all" ||
              selectedRole !== "all") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetFilters}
                className="h-10 px-3 text-xs bg-rose-50/70 border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 rounded-xl cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                Reset
              </Button>
            )}
          </div>
        </div>

        {/* Informasi Status Filter */}
        <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-100">
          <div>
            Menampilkan <span className="font-semibold text-slate-800 ">{logs.length}</span> dari{" "}
            <span className="font-semibold text-slate-800 ">{totalRecords}</span> catatan aktivitas
          </div>
          <div>
            Halaman <span className="font-semibold text-slate-800 ">{currentPage}</span> dari{" "}
            <span className="font-semibold text-slate-800 ">{totalPages}</span>
          </div>
        </div>
      </div>

      {/* 3. Tabel Interaktif SIMESA */}
      <div className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50/80 border-b border-slate-200/80">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[180px] text-xs font-bold text-slate-700 py-3.5 pl-5">
                  WAKTU PENCATATAN
                </TableHead>
                <TableHead className="w-[200px] text-xs font-bold text-slate-700 py-3.5">
                  PENGGUNA
                </TableHead>
                <TableHead className="w-[160px] text-xs font-bold text-slate-700 py-3.5">
                  MODUL
                </TableHead>
                <TableHead className="w-[140px] text-xs font-bold text-slate-700 py-3.5">
                  JENIS AKSI
                </TableHead>
                <TableHead className="w-[160px] text-xs font-bold text-slate-700 py-3.5">
                  DATA TERKAIT
                </TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                  URAIAN AKTIVITAS
                </TableHead>
                <TableHead className="w-[80px] text-right text-xs font-bold text-slate-700 py-3.5 pr-5">
                  AKSI
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-44 text-center">
                    <div className="flex flex-col items-center justify-center space-y-2 text-slate-400">
                      <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                      <span className="text-xs font-medium">Memuat riwayat aktivitas...</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-44 text-center">
                    <div className="flex flex-col items-center justify-center space-y-2 text-slate-400">
                      <Info className="w-8 h-8 stroke-1 text-slate-300 " />
                      <span className="text-sm font-medium text-slate-600 ">
                        Belum ada catatan aktivitas yang sesuai
                      </span>
                      <span className="text-xs text-slate-400">
                        Coba sesuaikan kata kunci pencarian atau reset filter
                      </span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => {
                  const actionStyle = getActionBadgeStyle(log.action);
                  const moduleStyle = getModuleBadgeStyle(log.module);

                  return (
                    <TableRow
                      key={log.id}
                      onClick={() => handleOpenLogDetail(log)}
                      className="group/row transition-all duration-200 hover:bg-slate-50/90 cursor-pointer border-b border-slate-100 last:border-0"
                    >
                      {/* Waktu */}
                      <TableCell className="py-3.5 pl-5 text-xs font-mono text-slate-500 whitespace-nowrap">
                        {formatAuditTimestamp(log.createdAt)}
                      </TableCell>

                      {/* Pengguna */}
                      <TableCell className="py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-md bg-blue-100 border border-blue-200 flex items-center justify-center font-bold text-xs text-blue-700 shrink-0 transition-colors">
                            {getInitials(log.userName)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-xs text-slate-900 truncate transition-colors">
                              {log.userName}
                            </div>
                            <span
                              className={`inline-flex items-center mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${getRoleBadgeClass(
                                log.userRole,
                                "light"
                              )}`}
                            >
                              {formatRoleLabel(log.userRole)}
                            </span>
                          </div>
                        </div>
                      </TableCell>

                      {/* Modul */}
                      <TableCell className="py-3.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${moduleStyle.bg} ${moduleStyle.text} ${moduleStyle.border}`}
                        >
                          {MODULE_LABELS[log.module] || log.module}
                        </span>
                      </TableCell>

                      {/* Jenis Aksi */}
                      <TableCell className="py-3.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${actionStyle.bg} ${actionStyle.text} ${actionStyle.border}`}
                        >
                          {ACTION_LABELS[log.action] || log.action}
                        </span>
                      </TableCell>

                      {/* Data Terkait */}
                      <TableCell className="py-3.5 text-xs font-medium text-slate-700 truncate max-w-[160px]">
                        {log.targetName || "-"}
                      </TableCell>

                      {/* Uraian Aktivitas */}
                      <TableCell className="py-3.5 text-xs text-slate-600 leading-relaxed whitespace-normal break-words">
                        {log.description}
                      </TableCell>

                      {/* Tombol Aksi */}
                      <TableCell className="py-3.5 pr-5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenLogDetail(log);
                          }}
                          className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-blue-500 hover:bg-blue-50 transition-colors cursor-pointer"
                          title="Lihat Detail Aktivitas"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Paginasi Modern */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3.5 bg-slate-50/50 border-t border-slate-100">
            <div className="text-xs text-slate-500 ">
              Menampilkan halaman {currentPage} dari {totalPages}
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={currentPage <= 1 || loading}
                onClick={() => fetchLogs(currentPage - 1)}
                className="h-8 px-2.5 text-xs rounded-lg"
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                Sebelumnya
              </Button>
              <div className="px-3 py-1 text-xs font-semibold rounded-lg bg-blue-50 text-blue-600 border border-blue-200">
                {currentPage}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={currentPage >= totalPages || loading}
                onClick={() => fetchLogs(currentPage + 1)}
                className="h-8 px-2.5 text-xs rounded-lg"
              >
                Selanjutnya
                <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* 4. Modal Detail Aktivitas (dengan Reveal Alamat IP) */}
      <Dialog
        open={Boolean(selectedLog)}
        onOpenChange={(open) => {
          if (!open) handleCloseLogDetail();
        }}
      >
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border-slate-200 bg-white p-6">
          <DialogHeader className="space-y-1.5 pb-4 border-b border-slate-100 ">
            <DialogTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-5 h-5 text-blue-600" />
              Detail Riwayat Aktivitas
            </DialogTitle>
          </DialogHeader>

          {selectedLog && (
            <div className="space-y-4 py-2 text-xs">
              {/* Ringkasan Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 font-medium">Waktu Pencatatan</span>
                  <p className="font-semibold text-slate-800 font-mono">
                    {formatAuditTimestamp(selectedLog.createdAt)}
                  </p>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 font-medium">Alamat IP Perangkat</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isIpRevealed ? (
                      <>
                        <span className="font-semibold text-slate-800 font-mono">
                          {selectedLog.ipAddress || "127.0.0.1"}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyIp(selectedLog.ipAddress || "127.0.0.1")
                          }
                          title="Salin Alamat IP"
                          aria-label="Salin Alamat IP"
                          className="inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsIpRevealed(false)}
                          title="Sembunyikan Alamat IP"
                          aria-label="Sembunyikan Alamat IP"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Sembunyikan</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/70 text-slate-600 font-medium text-[11px]">
                          <Lock className="w-3 h-3 text-slate-500" />
                          Disembunyikan
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsIpRevealed(true)}
                          title="Tampilkan Alamat IP"
                          aria-label="Tampilkan Alamat IP"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100 text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Lihat</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 font-medium">Pelaksana</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-800">
                      {selectedLog.userName}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getRoleBadgeClass(
                        selectedLog.userRole,
                        "light"
                      )}`}
                    >
                      {formatRoleLabel(selectedLog.userRole)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 font-medium">Data Terkait</span>
                  <p className="font-semibold text-slate-800">
                    {selectedLog.targetName || "-"}
                  </p>
                </div>
              </div>

              {/* Modul & Aksi Badges */}
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <span className="text-slate-500 font-medium">Klasifikasi:</span>
                <span
                  className={`px-2 py-0.5 rounded-md font-semibold border ${
                    getModuleBadgeStyle(selectedLog.module).bg
                  } ${getModuleBadgeStyle(selectedLog.module).text} ${
                    getModuleBadgeStyle(selectedLog.module).border
                  }`}
                >
                  {MODULE_LABELS[selectedLog.module] || selectedLog.module}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md font-semibold border ${
                    getActionBadgeStyle(selectedLog.action).bg
                  } ${getActionBadgeStyle(selectedLog.action).text} ${
                    getActionBadgeStyle(selectedLog.action).border
                  }`}
                >
                  {ACTION_LABELS[selectedLog.action] || selectedLog.action}
                </span>
              </div>

              {/* Uraian Lengkap */}
              <div className="space-y-1.5 pt-1">
                <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Uraian Lengkap Aktivitas
                </label>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 text-slate-800 leading-relaxed font-medium">
                  {selectedLog.description}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 4B. Popup Informasi Cakupan Halaman pada Kartu KPI */}
      <Dialog
        open={Boolean(activeKpiInfo)}
        onOpenChange={(open) => {
          if (!open) setActiveKpiInfoKey(null);
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border-slate-200 bg-white p-6">
          {activeKpiInfo && (
            <>
              <DialogHeader className="space-y-1.5 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                    Total Tercatat: {activeKpiCount}
                  </span>
                </div>
                <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2 pt-1">
                  <CircleAlert className="w-5 h-5 text-blue-600 shrink-0" />
                  Cakupan Kartu: {activeKpiInfo.judul}
                </DialogTitle>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {activeKpiInfo.ringkasan}
                </p>
              </DialogHeader>

              <div className="space-y-3 py-2 text-xs">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Halaman dan Fitur yang Termasuk
                </p>

                <div className="space-y-2.5">
                  {activeKpiInfo.halamanTercakup.map((item) => (
                    <div
                      key={item.halaman}
                      className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-slate-900">
                          <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>{item.halaman}</span>
                        </div>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-white text-slate-600 border border-slate-200 shrink-0">
                          {item.lokasiMenu}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed pl-5">
                        {item.aktivitas}
                      </p>
                    </div>
                  ))}
                </div>

                {activeKpiInfo.catatan && (
                  <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 flex items-start gap-2 text-amber-800">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <p className="text-[11px] leading-relaxed">
                      {activeKpiInfo.catatan}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 5. Modal Pembersihan Riwayat Lama & Pengingat Unduh Cadangan Excel */}
      <Dialog open={purgeModalOpen} onOpenChange={setPurgeModalOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl border-slate-200 bg-white p-6">
          {purgeStep === 1 ? (
            /* ======================================================== */
            /* LANGKAH 1: Pengingat Wajib Unduh Cadangan Excel          */
            /* ======================================================== */
            <>
              <DialogHeader className="space-y-1.5 pb-3 border-b border-slate-100 ">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    Langkah 1 dari 2: Cadangan Data
                  </span>
                </div>
                <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2 pt-1">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600 " />
                  Pengingat Cadangan: Unduh Berkas Excel Riwayat
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4 py-3 text-xs">
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2.5 text-amber-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 " />
                  <p className="text-xs leading-relaxed">
                    <span className="font-semibold">Pemberitahuan: </span>
                    Unduh cadangan berkas <strong>Excel (.xlsx)</strong> sebagai arsip resmi sebelum menghapus riwayat aktivitas secara permanen.
                  </p>
                </div>

                {/* Kartu Tombol Unduh Excel */}
                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/60 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-200">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold text-slate-900 text-xs">
                        Cadangan Riwayat Aktivitas (.xlsx)
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {hasDownloadedExcel ? (
                          <span className="text-emerald-600 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Berkas cadangan telah berhasil diunduh
                          </span>
                        ) : (
                          "Format standar tabel Microsoft Excel lengkap"
                        )}
                      </div>
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    disabled={isDownloadingExcel}
                    onClick={handleDownloadExcel}
                    className={cn(
                      "rounded-xl text-xs font-semibold px-4 cursor-pointer shrink-0 transition-all",
                      hasDownloadedExcel
                        ? "bg-slate-700 hover:bg-slate-800 text-white"
                        : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                    )}
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5" />
                    {isDownloadingExcel
                      ? "Menyiapkan Berkas..."
                      : hasDownloadedExcel
                      ? "Unduh Ulang Excel"
                      : "Unduh Cadangan Excel"}
                  </Button>
                </div>

                {!hasDownloadedExcel && (
                  <label className="flex items-start gap-2 pt-1 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmWithoutDownload}
                      onChange={(e) => setConfirmWithoutDownload(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>
                      Saya memahami risikonya dan ingin melanjutkan ke tahap pembersihan data tanpa mengunduh berkas cadangan Excel saat ini.
                    </span>
                  </label>
                )}
              </div>

              <DialogFooter className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPurgeModalOpen(false)}
                  className="rounded-xl text-xs"
                >
                  Batal
                </Button>

                <Button
                  type="button"
                  size="sm"
                  disabled={!hasDownloadedExcel && !confirmWithoutDownload}
                  onClick={() => setPurgeStep(2)}
                  className="rounded-xl text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  Lanjutkan ke Pembersihan
                  <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Button>
              </DialogFooter>
            </>
          ) : (
            /* ======================================================== */
            /* LANGKAH 2: Konfirmasi Penghapusan Log                    */
            /* ======================================================== */
            <>
              <DialogHeader className="space-y-1.5 pb-3 border-b border-slate-100 ">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                    Langkah 2 dari 2: Eksekusi Pembersihan
                  </span>
                </div>
                <DialogTitle className="text-base font-bold text-rose-600 flex items-center gap-2 pt-1">
                  <Trash2 className="w-5 h-5 text-rose-600" />
                  Konfirmasi Pembersihan Riwayat Lama
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4 py-3 text-xs">
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-rose-800">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 " />
                  <div className="space-y-1 text-xs leading-relaxed">
                    <p className="font-semibold">Tindakan Permanen</p>
                    <p>
                      Seluruh catatan riwayat aktivitas yang lebih lama dari rentang waktu yang Anda pilih di bawah ini akan dihapus secara permanen dari sistem SIMESA.
                    </p>
                    {hasDownloadedExcel && (
                      <p className="text-[11px] text-emerald-700 font-medium">
                        ✓ Berkas cadangan Excel telah tersimpan di perangkat Anda.
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Pilih Usia Riwayat yang Dihapus
                  </label>
                  <Select value={purgeDays} onValueChange={(val) => setPurgeDays(val || "180")}>
                    <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200">
                      <SelectValue placeholder="Pilih batas waktu" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="30">Lebih dari 30 Hari (1 Bulan)</SelectItem>
                      <SelectItem value="90">Lebih dari 90 Hari (3 Bulan)</SelectItem>
                      <SelectItem value="180">Lebih dari 180 Hari (6 Bulan - Disarankan)</SelectItem>
                      <SelectItem value="365">Lebih dari 365 Hari (1 Tahun)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <DialogFooter className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPurging}
                  onClick={() => setPurgeStep(1)}
                  className="rounded-xl text-xs cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                  Kembali
                </Button>

                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isPurging}
                  onClick={handlePurgeLogs}
                  className="rounded-xl text-xs bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                >
                  {isPurging ? "Membersihkan Data..." : "Hapus Riwayat Lama"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </ModulePageShell>
  );
}
