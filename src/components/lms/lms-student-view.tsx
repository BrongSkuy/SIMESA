"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpenCheck,
  Search,
  FileText,
  Video,
  Link2,
  AlignLeft,
  ClipboardList,
  Clock,
  CheckCircle2,
  Award,
  Loader2,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { EmptyState } from "@/components/shared/empty-state";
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
  evaluateSubmissionDeadline,
  formatFileSize,
  formatWibDateTime,
  type LmsAssignmentDto,
  type LmsContextResponse,
  type LmsMaterialDto,
} from "@/lib/lms";
import { LmsMaterialPreviewDialog } from "@/components/lms/lms-material-dialog";
import { LmsSubmitDialog } from "@/components/lms/lms-submit-dialog";

export function LmsStudentView() {
  const [activeTab, setActiveTab] = useState("materi");
  const [context, setContext] = useState<LmsContextResponse | null>(null);
  const [materials, setMaterials] = useState<LmsMaterialDto[]>([]);
  const [assignments, setAssignments] = useState<LmsAssignmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedPeriode, setSelectedPeriode] = useState<string>("");
  const [selectedMapel, setSelectedMapel] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [previewMaterial, setPreviewMaterial] = useState<LmsMaterialDto | null>(
    null
  );
  const [selectedAssignment, setSelectedAssignment] =
    useState<LmsAssignmentDto | null>(null);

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
          toast.error(ctxData.error || "Gagal memuat portal LMS siswa");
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
        toast.error("Gagal menghubungi server saat memuat LMS");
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

  const handlePeriodeChange = (next: string) => {
    setSelectedPeriode(next);
    void fetchAll(next, true);
  };

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      if (selectedMapel !== "all" && m.mapel !== selectedMapel) return false;
      if (
        q &&
        !m.judul.toLowerCase().includes(q) &&
        !(m.deskripsi || "").toLowerCase().includes(q) &&
        !m.mapel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [materials, selectedMapel, searchQuery]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments.filter((a) => {
      if (selectedMapel !== "all" && a.mapel !== selectedMapel) return false;
      if (
        q &&
        !a.judul.toLowerCase().includes(q) &&
        !a.instruksi.toLowerCase().includes(q) &&
        !a.mapel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [assignments, selectedMapel, searchQuery]);

  const studentProfile = context?.studentProfile;

  const activeAssignments = useMemo(
    () =>
      filteredAssignments.filter(
        (a) =>
          a.status === "Aktif" &&
          a.mySubmission?.status !== "Dinilai" &&
          (!studentProfile || a.kelas === studentProfile.kelas)
      ),
    [filteredAssignments, studentProfile]
  );

  const historyAssignments = useMemo(
    () =>
      filteredAssignments.filter(
        (a) => Boolean(a.mySubmission) || a.status === "Ditutup"
      ),
    [filteredAssignments]
  );

  const stats = context?.stats;

  const renderMaterialIcon = (tipe: LmsMaterialDto["tipeMateri"]) => {
    if (tipe === "Dokumen") return FileText;
    if (tipe === "Video") return Video;
    if (tipe === "Tautan") return Link2;
    return AlignLeft;
  };

  return (
    <ModulePageShell
      title="LMS dan Tugas Belajar"
      description={
        studentProfile
          ? `Akses materi pelajaran, kerjakan tugas tepat waktu, dan pantau hasil penilaian untuk Kelas ${studentProfile.kelas}.`
          : "Akses materi pelajaran, kumpulkan tugas, dan pantau hasil penilaian guru pengampu."
      }
      icon={BookOpenCheck}
      theme="navy"
      backdropSrc="/school-building.jpg"
      stats={[
        {
          label: "Materi Tersedia",
          value: (
            <span className="font-mono tabular-nums">
              {stats?.totalMateri ?? 0}
            </span>
          ),
          sublabel: studentProfile ? `Kelas ${studentProfile.kelas}` : "Kelas aktif",
          tone: "blue",
        },
        {
          label: "Perlu Dikerjakan",
          value: (
            <span className="font-mono tabular-nums">
              {stats?.tugasBelumDikumpulkan ?? 0}
            </span>
          ),
          sublabel: `${stats?.tugasAktif ?? 0} tugas aktif`,
          tone: (stats?.tugasBelumDikumpulkan ?? 0) > 0 ? "amber" : "emerald",
        },
        {
          label: "Tugas Terkumpul",
          value: (
            <span className="font-mono tabular-nums">
              {stats?.totalPengumpulan ?? 0}
            </span>
          ),
          sublabel: `Dari ${stats?.totalTugas ?? 0} tugas`,
          tone: "default",
        },
        {
          label: "Rata-rata Nilai",
          value: (
            <span className="font-mono tabular-nums">
              {stats?.rataRataNilai !== null && stats?.rataRataNilai !== undefined
                ? stats.rataRataNilai
                : "-"}
            </span>
          ),
          sublabel:
            selectedPeriode === "all"
              ? "Semua Periode"
              : selectedPeriode || "Periode berjalan",
          tone: "emerald",
        },
      ]}
      tabs={[
        {
          key: "materi",
          label: "Materi Pelajaran",
          badge: (
            <span className="font-mono tabular-nums">
              {filteredMaterials.length}
            </span>
          ),
        },
        {
          key: "tugas",
          label: "Tugas Aktif",
          badge: (
            <span className="font-mono tabular-nums">
              {activeAssignments.length}
            </span>
          ),
        },
        {
          key: "riwayat",
          label: "Riwayat dan Nilai",
          badge: (
            <span className="font-mono tabular-nums">
              {historyAssignments.length}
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
            Memuat materi dan tugas kelas Anda...
          </p>
        </div>
      ) : (
        <>
          <search className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                type="search"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul materi, tugas, atau mata pelajaran..."
                className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2">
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
            </div>
          </search>

          {refreshing && (
            <div className="px-5 py-2 bg-blue-50/70 border-b border-blue-100 flex items-center gap-2 text-xs text-[#1e3a8a]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Memperbarui daftar materi dan tugas...
            </div>
          )}

          {/* TAB 1: MATERI PELAJARAN */}
          {activeTab === "materi" && (
            <div className="p-4 sm:p-5">
              {filteredMaterials.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="Belum Ada Materi Tersedia"
                  description="Materi pelajaran dari guru pengampu untuk kelas Anda akan segera muncul di halaman ini."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredMaterials.map((mat) => {
                    const Icon = renderMaterialIcon(mat.tipeMateri);
                    return (
                      <article
                        key={mat.id}
                        className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-blue-300 transition-all flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                              {mat.mapel}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                              <Icon className="h-3 w-3" />
                              {mat.tipeMateri}
                            </span>
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                              {mat.judul}
                            </h3>
                            {mat.deskripsi && (
                              <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                                {mat.deskripsi}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-slate-700 truncate">
                              {mat.teacherName}
                            </p>
                            <p className="text-[10px] font-mono tabular-nums text-slate-400">
                              {mat.fileSize
                                ? `${formatFileSize(mat.fileSize)}`
                                : formatWibDateTime(mat.createdAt)}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setPreviewMaterial(mat)}
                            className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white text-xs shrink-0 cursor-pointer"
                          >
                            Buka Materi
                            <ArrowRight className="ml-1 h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: TUGAS AKTIF */}
          {activeTab === "tugas" && (
            <div className="p-4 sm:p-5">
              {activeAssignments.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="Tidak Ada Tugas Aktif"
                  description="Seluruh tugas aktif saat ini sudah selesai atau belum ada tugas baru dari guru mata pelajaran."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeAssignments.map((asg) => {
                    const sub = asg.mySubmission;
                    const evalDeadline = evaluateSubmissionDeadline({
                      batasWaktu: asg.batasWaktu,
                      izinkanTerlambat: asg.izinkanTerlambat,
                      status: asg.status,
                    });
                    return (
                      <article
                        key={asg.id}
                        className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-blue-300 transition-all flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                              {asg.mapel}
                            </span>
                            {sub ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                                <CheckCircle2 className="h-3 w-3" />
                                {sub.isLate
                                  ? "Terkumpul Terlambat"
                                  : "Sudah Dikumpulkan"}
                              </span>
                            ) : evalDeadline.isPastDeadline ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                                <AlertCircle className="h-3 w-3" />
                                Melewati Tenggat
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                <Clock className="h-3 w-3" />
                                Belum Dikumpulkan
                              </span>
                            )}
                          </div>

                          <div>
                            <h3 className="text-sm font-bold text-slate-900 leading-snug">
                              {asg.judul}
                            </h3>
                            <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                              {asg.instruksi}
                            </p>
                          </div>

                          <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 text-[11px] space-y-0.5">
                            <p className="text-slate-700 font-medium">
                              Tenggat:{" "}
                              <span className="font-mono tabular-nums font-semibold">
                                {formatWibDateTime(asg.batasWaktu)}
                              </span>
                            </p>
                            <p
                              className={
                                evalDeadline.isPastDeadline
                                  ? "text-rose-600 font-medium"
                                  : "text-slate-500"
                              }
                            >
                              {evalDeadline.remainingLabel}
                            </p>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            {asg.teacherName}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setSelectedAssignment(asg)}
                            className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white text-xs cursor-pointer"
                          >
                            {sub ? "Lihat atau Perbarui" : "Kerjakan Tugas"}
                            <ArrowRight className="ml-1 h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: RIWAYAT DAN NILAI */}
          {activeTab === "riwayat" && (
            <div className="p-4 sm:p-5">
              {historyAssignments.length === 0 ? (
                <EmptyState
                  icon={Award}
                  title="Belum Ada Riwayat Pengumpulan"
                  description="Tugas yang telah Anda kumpulkan beserta skor dan umpan balik dari guru akan tercatat di sini."
                />
              ) : (
                <div className="space-y-3">
                  {historyAssignments.map((asg) => {
                    const sub = asg.mySubmission;
                    return (
                      <article
                        key={asg.id}
                        className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-blue-200 transition-colors"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                              {asg.mapel}
                            </span>
                            {studentProfile &&
                              asg.kelas !== studentProfile.kelas && (
                                <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                  Kelas {asg.kelas}
                                </span>
                              )}
                            {sub?.status === "Dinilai" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                <Award className="h-3 w-3" />
                                Sudah Dinilai
                              </span>
                            ) : sub ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                                <CheckCircle2 className="h-3 w-3" />
                                Menunggu Penilaian
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                Ditutup Tanpa Pengumpulan
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900">
                            {asg.judul}
                          </h3>
                          {sub && (
                            <p className="text-xs text-slate-500">
                              Dikumpulkan pada{" "}
                              <span className="font-mono tabular-nums">
                                {formatWibDateTime(sub.submittedAt)}
                              </span>
                              {sub.isLate ? " (Terlambat)" : ""}
                            </p>
                          )}
                          {sub?.umpanBalik && (
                            <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-1.5 mt-1">
                              Umpan balik: {sub.umpanBalik}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          {sub?.status === "Dinilai" && (
                            <div className="text-right">
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                Nilai
                              </p>
                              <p className="text-lg font-bold font-mono tabular-nums text-emerald-700">
                                {sub.nilai}
                                <span className="text-xs font-normal text-slate-400">
                                  {" "}
                                  dari {asg.skorMaksimal}
                                </span>
                              </p>
                            </div>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedAssignment(asg)}
                            className="rounded-xl text-xs font-semibold cursor-pointer"
                          >
                            Lihat Rincian
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <LmsMaterialPreviewDialog
        material={previewMaterial}
        onOpenChange={(open) => {
          if (!open) setPreviewMaterial(null);
        }}
      />

      <LmsSubmitDialog
        assignment={selectedAssignment}
        studentKelas={studentProfile?.kelas}
        readOnlyStudent={Boolean(context?.readOnly)}
        onOpenChange={(open) => {
          if (!open) setSelectedAssignment(null);
        }}
        onSubmitted={() => void fetchAll(selectedPeriode, true)}
      />
    </ModulePageShell>
  );
}
