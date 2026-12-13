"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpenCheck,
  Plus,
  Search,
  FileText,
  Video,
  Link2,
  AlignLeft,
  ClipboardList,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Loader2,
  Users,
  BookOpen,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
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
import { downloadStyledExcel } from "@/lib/excel-styled";
import {
  LMS_ASSIGNMENT_STATUSES,
  LMS_MATERIAL_TYPES,
  evaluateSubmissionDeadline,
  formatFileSize,
  formatWibDateTime,
  sanitizeExcelCell,
  type LmsAssignmentDto,
  type LmsContextResponse,
  type LmsMaterialDto,
} from "@/lib/lms";
import {
  LmsMaterialFormDialog,
  LmsMaterialPreviewDialog,
} from "@/components/lms/lms-material-dialog";
import { LmsAssignmentFormDialog } from "@/components/lms/lms-assignment-dialog";
import { LmsGradingDialog } from "@/components/lms/lms-grading-dialog";

interface LmsTeacherViewProps {
  portalMode: "admin" | "guru";
  forceReadOnly?: boolean;
}

export function LmsTeacherView({
  portalMode,
  forceReadOnly = false,
}: LmsTeacherViewProps) {
  const [activeTab, setActiveTab] = useState("materi");
  const [context, setContext] = useState<LmsContextResponse | null>(null);
  const [materials, setMaterials] = useState<LmsMaterialDto[]>([]);
  const [assignments, setAssignments] = useState<LmsAssignmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingSummary, setExportingSummary] = useState(false);

  // Filter states
  const [selectedPeriode, setSelectedPeriode] = useState<string>("");
  const [selectedKelas, setSelectedKelas] = useState<string>("all");
  const [selectedMapel, setSelectedMapel] = useState<string>("all");
  const [selectedTipe, setSelectedTipe] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Dialog states
  const [materialDialogOpen, setMaterialDialogOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<LmsMaterialDto | null>(
    null
  );
  const [previewMaterial, setPreviewMaterial] = useState<LmsMaterialDto | null>(
    null
  );
  const [assignmentDialogOpen, setAssignmentDialogOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] =
    useState<LmsAssignmentDto | null>(null);
  const [gradingAssignment, setGradingAssignment] =
    useState<LmsAssignmentDto | null>(null);

  // Confirm delete state
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "material" | "assignment";
    id: string;
    title: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const readOnly = forceReadOnly || Boolean(context?.readOnly);

  const fetchAll = useCallback(
    async (periodeOverride?: string, silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const ctxQuery = periodeOverride
          ? `?periode=${encodeURIComponent(periodeOverride)}`
          : "";
        const ctxRes = await fetch(`/api/lms/context${ctxQuery}`);
        const ctxData = await ctxRes.json();
        if (!ctxRes.ok) {
          toast.error(ctxData.error || "Gagal memuat data LMS");
          return;
        }
        const typedCtx = ctxData as LmsContextResponse;
        setContext(typedCtx);

        const effectivePeriode = periodeOverride || typedCtx.activePeriode;
        if (!periodeOverride) {
          setSelectedPeriode(effectivePeriode);
        }

        const qs = new URLSearchParams();
        if (effectivePeriode && effectivePeriode !== "all") {
          qs.set("periode", effectivePeriode);
        }

        const [matRes, asgRes] = await Promise.all([
          fetch(`/api/lms/materials?${qs.toString()}`),
          fetch(`/api/lms/assignments?${qs.toString()}`),
        ]);

        if (matRes.ok) {
          setMaterials((await matRes.json()) as LmsMaterialDto[]);
        }
        if (asgRes.ok) {
          setAssignments((await asgRes.json()) as LmsAssignmentDto[]);
        }
      } catch {
        toast.error("Gagal terhubung ke server saat memuat modul LMS");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const handlePeriodeChange = (nextPeriode: string) => {
    setSelectedPeriode(nextPeriode);
    void fetchAll(nextPeriode, true);
  };

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      if (selectedKelas !== "all" && m.kelas !== selectedKelas) return false;
      if (selectedMapel !== "all" && m.mapel !== selectedMapel) return false;
      if (selectedTipe !== "all" && m.tipeMateri !== selectedTipe) return false;
      if (
        q &&
        !m.judul.toLowerCase().includes(q) &&
        !(m.deskripsi || "").toLowerCase().includes(q) &&
        !m.mapel.toLowerCase().includes(q) &&
        !m.teacherName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [materials, searchQuery, selectedKelas, selectedMapel, selectedTipe]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments.filter((a) => {
      if (selectedKelas !== "all" && a.kelas !== selectedKelas) return false;
      if (selectedMapel !== "all" && a.mapel !== selectedMapel) return false;
      if (selectedStatus !== "all" && a.status !== selectedStatus) return false;
      if (
        q &&
        !a.judul.toLowerCase().includes(q) &&
        !a.instruksi.toLowerCase().includes(q) &&
        !a.mapel.toLowerCase().includes(q) &&
        !a.teacherName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [assignments, searchQuery, selectedKelas, selectedMapel, selectedStatus]);

  const handleToggleMaterialPublish = async (mat: LmsMaterialDto) => {
    if (readOnly) return;
    try {
      const res = await fetch(`/api/lms/materials/${mat.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished: !mat.isPublished }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Gagal mengubah status publikasi materi");
        return;
      }
      toast.success(
        !mat.isPublished
          ? "Materi dipublikasikan ke portal siswa"
          : "Materi disimpan kembali sebagai draf"
      );
      void fetchAll(selectedPeriode, true);
    } catch {
      toast.error("Gagal menghubungi server");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const endpoint =
        deleteTarget.kind === "material"
          ? `/api/lms/materials/${deleteTarget.id}`
          : `/api/lms/assignments/${deleteTarget.id}`;
      const res = await fetch(endpoint, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Gagal menghapus data LMS");
        return;
      }
      toast.success(
        deleteTarget.kind === "material"
          ? "Materi pembelajaran berhasil dihapus"
          : "Tugas beserta data pengumpulannya berhasil dihapus"
      );
      setDeleteTarget(null);
      void fetchAll(selectedPeriode, true);
    } catch {
      toast.error("Gagal menghubungi server saat menghapus data");
    } finally {
      setDeleting(false);
    }
  };

  const handleExportSummaryExcel = async () => {
    if (filteredAssignments.length === 0) {
      toast.error("Belum ada data tugas pada filter aktif untuk diekspor");
      return;
    }
    setExportingSummary(true);
    try {
      const periodeLabel =
        selectedPeriode === "all"
          ? "Semua Periode"
          : selectedPeriode || "Semua Periode";
      await downloadStyledExcel(
        `Rekap_Tugas_LMS_${selectedPeriode === "all" || !selectedPeriode ? "Semua" : selectedPeriode}.xlsx`,
        [
          {
            name: "Rekap Tugas LMS",
            title: "REKAP PENUGASAN PEMBELAJARAN DARING (LMS)",
            theme: "navy",
            landscape: true,
            metadata: [
              { label: "Periode", value: periodeLabel },
              {
                label: "Kelas",
                value: selectedKelas === "all" ? "Semua Kelas" : selectedKelas,
              },
              {
                label: "Mata Pelajaran",
                value: selectedMapel === "all" ? "Semua Mapel" : selectedMapel,
              },
            ],
            columns: [
              { key: "No", header: "No", width: 7, align: "center" },
              { key: "Kelas", header: "Kelas", width: 12, align: "center" },
              { key: "Mapel", header: "Mata Pelajaran", minWidth: 20 },
              { key: "Judul", header: "Judul Tugas", minWidth: 28 },
              { key: "Guru", header: "Guru Pengampu", minWidth: 22 },
              { key: "Tenggat", header: "Tenggat WIB", width: 25, align: "center" },
              { key: "Status", header: "Status", width: 13, align: "center" },
              { key: "Terkumpul", header: "Terkumpul", width: 14, align: "center" },
              { key: "Dinilai", header: "Dinilai", width: 12, align: "center" },
            ],
            rows: filteredAssignments.map((a, idx) => ({
              No: idx + 1,
              Kelas: a.kelas,
              Mapel: a.mapel,
              Judul: sanitizeExcelCell(a.judul),
              Guru: sanitizeExcelCell(a.teacherName),
              Tenggat: formatWibDateTime(a.batasWaktu),
              Status: a.status,
              Terkumpul: `${a.submittedCount || 0} dari ${a.totalSiswaKelas || 0}`,
              Dinilai: a.gradedCount || 0,
            })),
            footerNote:
              "Diekspor otomatis dari Modul Pembelajaran Daring (LMS) SIMESA SMK Penerbangan Dirgantara.",
          },
        ]
      );
      toast.success("Rekap penugasan LMS berhasil diunduh");
    } catch {
      toast.error("Gagal mengekspor rekap penugasan ke Excel");
    } finally {
      setExportingSummary(false);
    }
  };

  const renderMaterialTypeBadge = (tipe: LmsMaterialDto["tipeMateri"]) => {
    const cfg =
      tipe === "Dokumen"
        ? {
            icon: FileText,
            cls: "bg-blue-50 text-[#1e3a8a] border-blue-200",
          }
        : tipe === "Video"
          ? {
              icon: Video,
              cls: "bg-rose-50 text-rose-700 border-rose-200",
            }
          : tipe === "Tautan"
            ? {
                icon: Link2,
                cls: "bg-cyan-50 text-cyan-800 border-cyan-200",
              }
            : {
                icon: AlignLeft,
                cls: "bg-slate-100 text-slate-700 border-slate-200",
              };
    const Icon = cfg.icon;
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cfg.cls}`}
      >
        <Icon className="h-3 w-3" />
        {tipe}
      </span>
    );
  };

  const stats = context?.stats;
  const noTeacherAssignment =
    !loading &&
    portalMode === "guru" &&
    context &&
    !context.hasTeachingAssignment;

  const canCreate = !readOnly && Boolean(context && context.teachingScope.length > 0);

  return (
    <ModulePageShell
      title={
        portalMode === "admin"
          ? "Supervisi LMS dan Tugas"
          : "LMS dan Tugas Pembelajaran"
      }
      description={
        portalMode === "admin"
          ? "Pantau seluruh materi pembelajaran daring, jadwal penugasan, serta tingkat pengumpulan dan penilaian siswa lintas kelas."
          : "Unggah materi pembelajaran, terbitkan tugas dengan batas waktu WIB, serta nilai jawaban siswa pada mata pelajaran yang Anda ampu."
      }
      icon={BookOpenCheck}
      theme="navy"
      backdropSrc="/school-building.jpg"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingSummary || filteredAssignments.length === 0}
            onClick={handleExportSummaryExcel}
            className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-all cursor-pointer disabled:opacity-50"
          >
            {exportingSummary ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-300" />
            )}
            Ekspor Rekap
          </button>

          {canCreate && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditingMaterial(null);
                  setMaterialDialogOpen(true);
                }}
                className="inline-flex items-center gap-1.5 bg-white/[0.12] hover:bg-white/20 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-xs transition-all cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Materi
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingAssignment(null);
                  setAssignmentDialogOpen(true);
                }}
                className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 border border-blue-400/25 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Tugas
              </button>
            </>
          )}
        </div>
      }
      stats={[
        {
          label: "Total Materi",
          value: (
            <span className="font-mono tabular-nums">
              {stats?.totalMateri ?? 0}
            </span>
          ),
          sublabel: `${stats?.materiTerpublikasi ?? 0} dipublikasikan`,
          tone: "blue",
        },
        {
          label: "Tugas Aktif",
          value: (
            <span className="font-mono tabular-nums">
              {stats?.tugasAktif ?? 0}
            </span>
          ),
          sublabel: `Dari ${stats?.totalTugas ?? 0} total tugas`,
          tone: "default",
        },
        {
          label: "Menunggu Dinilai",
          value: (
            <span className="font-mono tabular-nums">
              {stats?.menungguDinilai ?? 0}
            </span>
          ),
          sublabel: `${stats?.totalPengumpulan ?? 0} total kiriman`,
          tone: (stats?.menungguDinilai ?? 0) > 0 ? "amber" : "emerald",
        },
        {
          label: "Tingkat Pengumpulan",
          value: (
            <span className="font-mono tabular-nums">
              {stats?.tingkatPengumpulanPersen ?? 0}%
            </span>
          ),
          sublabel:
            selectedPeriode === "all"
              ? "Semua Periode"
              : selectedPeriode || "Periode aktif",
          tone: "emerald",
        },
      ]}
      tabs={[
        {
          key: "materi",
          label: "Materi Pembelajaran",
          badge: (
            <span className="font-mono tabular-nums">
              {filteredMaterials.length}
            </span>
          ),
        },
        {
          key: "tugas",
          label: "Daftar Tugas",
          badge: (
            <span className="font-mono tabular-nums">
              {filteredAssignments.length}
            </span>
          ),
        },
        {
          key: "penilaian",
          label: "Penilaian dan Rekap",
          badge: (
            <span className="font-mono tabular-nums">
              {stats?.menungguDinilai ?? 0}
            </span>
          ),
        },
      ]}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-[#1e3a8a]" />
          <p className="text-xs font-medium">
            Memuat data pembelajaran daring...
          </p>
        </div>
      ) : noTeacherAssignment ? (
        <div className="p-6 sm:p-10">
          <EmptyState
            icon={BookOpen}
            title="Belum Ada Penugasan Mata Pelajaran"
            description="Akun Anda belum terhubung dengan mata pelajaran kurikulum dan kelas diampu. Hubungi Administrator sekolah untuk menetapkan alokasi pengajar pada menu Mata Pelajaran."
          />
        </div>
      ) : (
        <>
          {/* Filter Bar Menyatu di Atas White Sheet */}
          <search className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                type="search"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === "materi"
                    ? "Cari judul materi, ringkasan, atau mapel..."
                    : "Cari judul tugas, instruksi, atau mapel..."
                }
                className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <Select
                value={selectedPeriode || "all"}
                onValueChange={(v) => handlePeriodeChange(v || "all")}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 sm:w-44 cursor-pointer">
                  <SelectValue placeholder="Periode" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Periode</SelectItem>
                  {(context?.availablePeriodes || []).map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={selectedKelas}
                onValueChange={(v) => setSelectedKelas(v || "all")}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 sm:w-36 cursor-pointer">
                  <SelectValue placeholder="Kelas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Kelas</SelectItem>
                  {(context?.classes || []).map((cls) => (
                    <SelectItem key={cls} value={cls}>
                      Kelas {cls}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={selectedMapel}
                onValueChange={(v) => setSelectedMapel(v || "all")}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 sm:w-44 cursor-pointer">
                  <SelectValue placeholder="Mata Pelajaran" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Mapel</SelectItem>
                  {(context?.subjects || []).map((mp) => (
                    <SelectItem key={mp} value={mp}>
                      {mp}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {activeTab === "materi" ? (
                <Select
                  value={selectedTipe}
                  onValueChange={(v) => setSelectedTipe(v || "all")}
                >
                  <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 sm:w-36 cursor-pointer">
                    <SelectValue placeholder="Format" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua Format</SelectItem>
                    {LMS_MATERIAL_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Select
                  value={selectedStatus}
                  onValueChange={(v) => setSelectedStatus(v || "all")}
                >
                  <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 sm:w-36 cursor-pointer">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua Status</SelectItem>
                    {LMS_ASSIGNMENT_STATUSES.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </search>

          {refreshing && (
            <div className="px-5 py-2 bg-blue-50/70 border-b border-blue-100 flex items-center gap-2 text-xs text-[#1e3a8a]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Memperbarui data pembelajaran daring...
            </div>
          )}

          {/* TAB 1: MATERI PEMBELAJARAN */}
          {activeTab === "materi" && (
            <div className="p-4 sm:p-5">
              {filteredMaterials.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="Belum Ada Materi Pembelajaran"
                  description="Tambahkan dokumen ajar, video YouTube, tautan referensi, atau ringkasan teks agar siswa dapat belajar mandiri."
                  actionLabel={canCreate ? "Tambah Materi Pertama" : undefined}
                  onAction={
                    canCreate
                      ? () => {
                          setEditingMaterial(null);
                          setMaterialDialogOpen(true);
                        }
                      : undefined
                  }
                />
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Tabel materi pembelajaran daring"
                  className="overflow-x-auto rounded-xl border border-slate-200"
                >
                  <Table>
                    <TableHeader className="bg-slate-50/80">
                      <TableRow>
                        <TableHead className="text-xs font-semibold text-slate-600 min-w-[240px]">
                          Judul Materi
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 min-w-[150px]">
                          Kelas dan Mapel
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 w-[120px]">
                          Format
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 w-[130px]">
                          Status
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 min-w-[160px]">
                          Diperbarui
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 text-right w-[170px]">
                          Aksi
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredMaterials.map((mat) => (
                        <TableRow
                          key={mat.id}
                          className="hover:bg-slate-50/90 align-middle"
                        >
                          <TableCell>
                            <div className="space-y-0.5">
                              <button
                                type="button"
                                onClick={() => setPreviewMaterial(mat)}
                                className="text-left text-xs sm:text-sm font-semibold text-slate-900 hover:text-[#1e3a8a] transition-colors cursor-pointer"
                              >
                                {mat.judul}
                              </button>
                              {mat.deskripsi && (
                                <p className="text-xs text-slate-500 truncate max-w-[260px] sm:max-w-[340px] lg:max-w-md">
                                  {mat.deskripsi}
                                </p>
                              )}
                              {mat.fileName && (
                                <p className="text-[11px] font-mono tabular-nums text-slate-400">
                                  {mat.fileName} ({formatFileSize(mat.fileSize)})
                                </p>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                                Kelas {mat.kelas}
                              </span>
                              <p className="text-xs font-medium text-slate-700 mt-0.5">
                                {mat.mapel}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {mat.teacherName}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell>
                            {renderMaterialTypeBadge(mat.tipeMateri)}
                          </TableCell>
                          <TableCell>
                            {mat.isPublished ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                Publik
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                <EyeOff className="h-3 w-3" />
                                Draf
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs font-mono tabular-nums text-slate-500">
                            {formatWibDateTime(mat.updatedAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                title="Lihat Pratinjau Materi"
                                onClick={() => setPreviewMaterial(mat)}
                                className="text-slate-600 hover:text-[#1e3a8a] hover:bg-blue-50 cursor-pointer"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              {!readOnly && (
                                <>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    title={
                                      mat.isPublished
                                        ? "Sembunyikan ke Draf"
                                        : "Publikasikan ke Siswa"
                                    }
                                    onClick={() =>
                                      handleToggleMaterialPublish(mat)
                                    }
                                    className="text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                                  >
                                    {mat.isPublished ? (
                                      <EyeOff className="h-4 w-4" />
                                    ) : (
                                      <CheckCircle2 className="h-4 w-4" />
                                    )}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    title="Ubah Materi"
                                    onClick={() => {
                                      setEditingMaterial(mat);
                                      setMaterialDialogOpen(true);
                                    }}
                                    className="text-slate-600 hover:text-[#1e3a8a] hover:bg-blue-50 cursor-pointer"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    title="Hapus Materi"
                                    onClick={() =>
                                      setDeleteTarget({
                                        kind: "material",
                                        id: mat.id,
                                        title: mat.judul,
                                      })
                                    }
                                    className="text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DAFTAR TUGAS */}
          {activeTab === "tugas" && (
            <div className="p-4 sm:p-5">
              {filteredAssignments.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="Belum Ada Tugas Pembelajaran"
                  description="Buat tugas dengan batas waktu WIB yang jelas agar siswa dapat mengumpulkan pekerjaan dan menerima umpan balik."
                  actionLabel={canCreate ? "Buat Tugas Pertama" : undefined}
                  onAction={
                    canCreate
                      ? () => {
                          setEditingAssignment(null);
                          setAssignmentDialogOpen(true);
                        }
                      : undefined
                  }
                />
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Tabel daftar tugas pembelajaran"
                  className="overflow-x-auto rounded-xl border border-slate-200"
                >
                  <Table>
                    <TableHeader className="bg-slate-50/80">
                      <TableRow>
                        <TableHead className="text-xs font-semibold text-slate-600 min-w-[230px]">
                          Judul Tugas
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 min-w-[140px]">
                          Kelas dan Mapel
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 min-w-[190px]">
                          Batas Waktu (WIB)
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 w-[130px]">
                          Pengumpulan
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 w-[110px]">
                          Status
                        </TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 text-right w-[200px]">
                          Aksi
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredAssignments.map((asg) => {
                        const evalDeadline = evaluateSubmissionDeadline({
                          batasWaktu: asg.batasWaktu,
                          izinkanTerlambat: asg.izinkanTerlambat,
                          status: asg.status,
                        });
                        const subCount = asg.submittedCount || 0;
                        const totalCount = asg.totalSiswaKelas || 0;
                        const gradedCount = asg.gradedCount || 0;
                        return (
                          <TableRow
                            key={asg.id}
                            className="hover:bg-slate-50/90 align-middle"
                          >
                            <TableCell>
                              <div className="space-y-0.5">
                                <p className="text-xs sm:text-sm font-semibold text-slate-900">
                                  {asg.judul}
                                </p>
                                <p className="text-xs text-slate-500 truncate max-w-[260px] sm:max-w-[340px] lg:max-w-md">
                                  {asg.instruksi}
                                </p>
                                <p className="text-[11px] font-mono tabular-nums text-slate-400">
                                  Skor Maksimal {asg.skorMaksimal}
                                  {asg.izinkanTerlambat
                                    ? " | Terima terlambat"
                                    : " | Tepat waktu"}
                                </p>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                                  Kelas {asg.kelas}
                                </span>
                                <p className="text-xs font-medium text-slate-700 mt-0.5">
                                  {asg.mapel}
                                </p>
                                <p className="text-[11px] text-slate-400">
                                  {asg.teacherName}
                                </p>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="space-y-0.5">
                                <p className="text-xs font-mono tabular-nums font-medium text-slate-800">
                                  {formatWibDateTime(asg.batasWaktu)}
                                </p>
                                <p
                                  className={
                                    evalDeadline.isPastDeadline
                                      ? "text-[11px] text-rose-600 font-medium"
                                      : "text-[11px] text-slate-500"
                                  }
                                >
                                  {evalDeadline.remainingLabel}
                                </p>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="space-y-0.5">
                                <p className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                                  {subCount} dari {totalCount}
                                </p>
                                <p className="text-[11px] font-mono tabular-nums text-emerald-700">
                                  {gradedCount} dinilai
                                </p>
                              </div>
                            </TableCell>
                            <TableCell>
                              <span
                                className={
                                  asg.status === "Aktif"
                                    ? "inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700"
                                    : asg.status === "Ditutup"
                                      ? "inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600"
                                      : "inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800"
                                }
                              >
                                {asg.status}
                              </span>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setGradingAssignment(asg)}
                                  className="h-8 rounded-lg border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 text-[#1e3a8a] text-xs font-semibold px-2.5 cursor-pointer"
                                >
                                  <Users className="mr-1 h-3.5 w-3.5" />
                                  {readOnly ? "Pantau" : "Nilai"}
                                </Button>
                                {!readOnly && (
                                  <>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      title="Ubah Tugas"
                                      onClick={() => {
                                        setEditingAssignment(asg);
                                        setAssignmentDialogOpen(true);
                                      }}
                                      className="text-slate-600 hover:text-[#1e3a8a] hover:bg-blue-50 cursor-pointer"
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      title="Hapus Tugas"
                                      onClick={() =>
                                        setDeleteTarget({
                                          kind: "assignment",
                                          id: asg.id,
                                          title: asg.judul,
                                        })
                                      }
                                      className="text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PENILAIAN DAN REKAP */}
          {activeTab === "penilaian" && (
            <div className="p-4 sm:p-5">
              {filteredAssignments.length === 0 ? (
                <EmptyState
                  icon={Clock}
                  title="Belum Ada Data Penilaian"
                  description="Daftar tugas yang membutuhkan pemeriksaan nilai dan ekspor rekap akan tampil di sini."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredAssignments.map((asg) => {
                    const submitted = asg.submittedCount || 0;
                    const total = asg.totalSiswaKelas || 0;
                    const graded = asg.gradedCount || 0;
                    const pending = Math.max(0, submitted - graded);
                    const pct =
                      total > 0
                        ? Math.min(100, Math.round((submitted / total) * 100))
                        : 0;

                    return (
                      <div
                        key={asg.id}
                        className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-blue-300/80 transition-colors flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                                Kelas {asg.kelas}
                              </span>
                              <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                {asg.mapel}
                              </span>
                            </div>
                            {pending > 0 ? (
                              <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 font-mono tabular-nums">
                                {pending} perlu dinilai
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Penilaian mutakhir
                              </span>
                            )}
                          </div>

                          <div>
                            <h3 className="text-sm font-bold text-slate-900 leading-snug">
                              {asg.judul}
                            </h3>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Tenggat:{" "}
                              <span className="font-mono tabular-nums">
                                {formatWibDateTime(asg.batasWaktu)}
                              </span>
                            </p>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-600 font-medium">
                                Progres Pengumpulan Siswa
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-slate-800">
                                {submitted} dari {total} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-[#1e3a8a] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                          <span className="text-[11px] font-mono tabular-nums text-slate-500">
                            Sudah dinilai: {graded} | Terlambat:{" "}
                            {asg.lateCount || 0}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setGradingAssignment(asg)}
                            className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white text-xs cursor-pointer"
                          >
                            {readOnly
                              ? "Lihat Daftar dan Ekspor"
                              : "Buka Lembar Nilai"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Dialogs */}
      <LmsMaterialFormDialog
        open={materialDialogOpen}
        onOpenChange={setMaterialDialogOpen}
        editingMaterial={editingMaterial}
        activePeriode={
          selectedPeriode && selectedPeriode !== "all"
            ? selectedPeriode
            : context?.activePeriode || ""
        }
        teachingScope={context?.teachingScope || []}
        onSaved={() => void fetchAll(selectedPeriode, true)}
      />

      <LmsMaterialPreviewDialog
        material={previewMaterial}
        onOpenChange={(open) => {
          if (!open) setPreviewMaterial(null);
        }}
      />

      <LmsAssignmentFormDialog
        open={assignmentDialogOpen}
        onOpenChange={setAssignmentDialogOpen}
        editingAssignment={editingAssignment}
        activePeriode={
          selectedPeriode && selectedPeriode !== "all"
            ? selectedPeriode
            : context?.activePeriode || ""
        }
        teachingScope={context?.teachingScope || []}
        onSaved={() => void fetchAll(selectedPeriode, true)}
      />

      <LmsGradingDialog
        assignment={gradingAssignment}
        readOnly={readOnly}
        onOpenChange={(open) => {
          if (!open) setGradingAssignment(null);
        }}
        onGraded={() => void fetchAll(selectedPeriode, true)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={
          deleteTarget?.kind === "material"
            ? "Hapus Materi Pembelajaran?"
            : "Hapus Tugas Pembelajaran?"
        }
        description={
          deleteTarget?.kind === "material"
            ? `Materi "${deleteTarget?.title}" beserta berkas lampirannya akan dihapus secara permanen dari portal siswa.`
            : `Tugas "${deleteTarget?.title}" beserta seluruh riwayat pengumpulan dan nilai siswa akan dihapus secara permanen.`
        }
        confirmLabel="Ya, Hapus Permanen"
        loading={deleting}
        onConfirm={handleConfirmDelete}
      />
    </ModulePageShell>
  );
}
