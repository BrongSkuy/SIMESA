"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  Award,
  Search,
  Clock,
  MapPin,
  UserCheck,
  Users,
  CheckCircle2,
  Hourglass,
  XCircle,
  BookMarked,
  PlusCircle,
  Loader2,
  RefreshCw,
  ArrowRight,
  Info,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  EXTRACURRICULAR_CATEGORIES,
  MAX_ACTIVE_EKSKUL_PER_STUDENT,
  type ExtracurricularEnrollmentItem,
  type StudentEkskulCatalogItem,
} from "@/lib/extracurricular";
import { cn } from "@/lib/utils";

interface StudentEkskulPayload {
  periode: string;
  maxActiveEkskul: number;
  activeOrPendingCount: number;
  student: {
    id: string;
    nis: string;
    namaLengkap: string;
    kelas: string;
  };
  myEnrollments: ExtracurricularEnrollmentItem[];
  catalog: StudentEkskulCatalogItem[];
}

function getStatusBadgeClass(status: string): string {
  if (status === "Disetujui") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "Menunggu") {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  if (status === "Ditolak") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-slate-100 text-slate-600 border-slate-200";
}

function getPredicateBadgeClass(predikat: string): string {
  if (predikat === "Sangat Baik") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (predikat === "Baik") {
    return "bg-blue-50 text-blue-700 border-blue-200";
  }
  if (predikat === "Cukup") {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  return "bg-rose-50 text-rose-700 border-rose-200";
}

export function StudentEkskulView() {
  const [activeTab, setActiveTab] = useState<"saya" | "katalog">("saya");
  const [data, setData] = useState<StudentEkskulPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const fetchData = useCallback(async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setFetchError(null);
    try {
      const res = await fetch("/api/students/me/extracurriculars");
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Gagal memuat data ekstrakurikuler");
      }
      setData(json as StudentEkskulPayload);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal memuat data ekstrakurikuler";
      setFetchError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  const enrollments = useMemo(() => data?.myEnrollments ?? [], [data]);
  const catalog = useMemo(() => data?.catalog ?? [], [data]);
  const maxActive = data?.maxActiveEkskul ?? MAX_ACTIVE_EKSKUL_PER_STUDENT;
  const activeOrPendingCount = data?.activeOrPendingCount ?? 0;
  const remainingSlots = Math.max(0, maxActive - activeOrPendingCount);

  const approvedCount = useMemo(
    () => enrollments.filter((e) => e.status === "Disetujui").length,
    [enrollments]
  );
  const gradedCount = useMemo(
    () =>
      enrollments.filter(
        (e) =>
          e.status === "Disetujui" &&
          e.nilaiPredikat &&
          e.nilaiPredikat.trim().length > 0
      ).length,
    [enrollments]
  );

  const catalogById = useMemo(() => {
    const map = new Map<string, StudentEkskulCatalogItem>();
    for (const item of catalog) {
      map.set(item.id, item);
    }
    return map;
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (categoryFilter !== "all" && item.kategori !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.nama.toLowerCase().includes(q) ||
        item.kategori.toLowerCase().includes(q) ||
        (item.deskripsi || "").toLowerCase().includes(q) ||
        (item.pembinaNama || "").toLowerCase().includes(q) ||
        (item.jadwal || "").toLowerCase().includes(q)
      );
    });
  }, [catalog, searchQuery, categoryFilter]);

  const handleEnroll = async (ekskul: StudentEkskulCatalogItem) => {
    if (busyId) return;
    setBusyId(ekskul.id);
    try {
      const res = await fetch("/api/extracurriculars/enrollments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extracurricularId: ekskul.id }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Gagal mendaftar ekstrakurikuler");
      }
      toast.success(
        json?.message ||
          `Pendaftaran ${ekskul.nama} berhasil dikirim dan menunggu persetujuan Pembina`
      );
      await fetchData(true);
      setActiveTab("saya");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mendaftar ekstrakurikuler"
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelEnrollment = async (row: ExtracurricularEnrollmentItem) => {
    if (busyId) return;
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/extracurriculars/enrollments/${row.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Gagal membatalkan pendaftaran");
      }
      toast.success(
        json?.message ||
          `Pendaftaran ${row.extracurricularNama} berhasil dibatalkan`
      );
      await fetchData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal membatalkan pendaftaran"
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ModulePageShell
      title="Ekstrakurikuler Siswa"
      description={`Pilih dan ikuti kegiatan ekstrakurikuler semester ${data?.periode || "aktif"} serta pantau nilai capaian Anda yang masuk otomatis ke E-Rapor.`}
      icon={Award}
      theme="navy"
      actions={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fetchData(true)}
            disabled={refreshing}
            className="gap-1.5 cursor-pointer"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
            />
            Muat Ulang
          </Button>
          <Link href="/siswa/erapor">
            <Button
              size="sm"
              className="gap-1.5 bg-blue-600 hover:bg-blue-500 text-white border border-blue-400/25 cursor-pointer"
            >
              <BookMarked className="h-3.5 w-3.5" />
              Lihat E-Rapor
            </Button>
          </Link>
        </>
      }
      stats={[
        {
          label: "Slot Ekskul Semester Ini",
          value: `${activeOrPendingCount} dari ${maxActive}`,
          sublabel:
            remainingSlots > 0
              ? `Masih bisa daftar ${remainingSlots} ekskul lagi`
              : "Batas maksimal semester tercapai",
          tone: "blue",
          onClick: () => setActiveTab("katalog"),
          active: activeTab === "katalog",
        },
        {
          label: "Ekskul Disetujui Aktif",
          value: approvedCount,
          sublabel: data?.periode
            ? `Semester ${data.periode}`
            : "Semester berjalan",
          tone: "emerald",
          onClick: () => setActiveTab("saya"),
          active: activeTab === "saya",
        },
        {
          label: "Sudah Dinilai Pembina",
          value: `${gradedCount} dari ${approvedCount}`,
          sublabel: "Otomatis masuk E-Rapor dan PDF",
          tone: gradedCount > 0 ? "amber" : "default",
        },
      ]}
      tabs={[
        {
          key: "saya",
          label: "Ekskul Saya",
          badge: (
            <span className="rounded-full bg-slate-900/10 px-1.5 py-0.5 text-[10px] font-bold">
              {enrollments.length}
            </span>
          ),
        },
        {
          key: "katalog",
          label: "Katalog Pendaftaran",
          badge: (
            <span className="rounded-full bg-slate-900/10 px-1.5 py-0.5 text-[10px] font-bold">
              {catalog.length}
            </span>
          ),
        },
      ]}
      activeTab={activeTab}
      onTabChange={(k) => setActiveTab(k as "saya" | "katalog")}
      sheetClassName="p-5 sm:p-6"
    >
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-[#1e3a8a]" />
          <p className="text-xs font-medium">
            Memuat data ekstrakurikuler Anda...
          </p>
        </div>
      ) : fetchError ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50/80 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-rose-900">
                Gagal Memuat Data Ekstrakurikuler
              </p>
              <p className="text-xs text-rose-800 leading-relaxed">
                {fetchError}. Silakan muat ulang untuk mencoba kembali.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fetchData(false)}
            className="gap-1.5 border-rose-300 bg-white text-rose-700 hover:bg-rose-100 cursor-pointer self-start sm:self-auto shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Coba Muat Ulang
          </Button>
        </div>
      ) : (
        <>
          {/* TAB 1: EKSKUL SAYA */}
          {activeTab === "saya" && (
            <div className="space-y-5">
              {enrollments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 py-16 px-6 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 border border-blue-200 text-[#1e3a8a]">
                    <Award className="h-6 w-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-900">
                      Anda Belum Terdaftar pada Ekstrakurikuler Semester Ini
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                      Anda dapat memilih hingga {maxActive} ekstrakurikuler
                      sesuai minat dan bakat. Nilai dari Pembina akan langsung
                      muncul di E-Rapor Anda.
                    </p>
                  </div>
                  <div className="pt-1">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setActiveTab("katalog")}
                      className="gap-1.5 bg-[#1e3a8a] hover:bg-[#1e3a8a]/90 text-white cursor-pointer"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      Jelajahi Katalog Ekskul
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Keanggotaan dan Nilai Semester {data?.periode}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Menampilkan status persetujuan Pembina serta predikat
                        dan catatan capaian E-Rapor.
                      </p>
                    </div>
                    {remainingSlots > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setActiveTab("katalog")}
                        className="gap-1.5 text-xs cursor-pointer self-start sm:self-auto"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        Daftar Ekskul Lainnya ({remainingSlots} slot tersisa)
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {enrollments.map((row) => {
                      const info = catalogById.get(row.extracurricularId);
                      const kategori =
                        info?.kategori || row.extracurricularKategori;
                      const pembinaNama =
                        info?.pembinaNama || row.pembinaNama || "Pembina menyusul";
                      const jadwal =
                        info?.jadwal ||
                        row.extracurricularJadwal ||
                        "Jadwal menyusul";
                      const lokasi =
                        info?.lokasi ||
                        row.extracurricularLokasi ||
                        "Lokasi menyusul";
                      const isGraded = Boolean(
                        row.nilaiPredikat && row.nilaiPredikat.trim()
                      );

                      return (
                        <div
                          key={row.id}
                          className="rounded-2xl border border-slate-200/90 bg-white p-5 flex flex-col justify-between gap-4 shadow-2xs"
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                {kategori && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] mb-1.5 bg-blue-50/70 text-blue-700 border-blue-200"
                                  >
                                    {kategori}
                                  </Badge>
                                )}
                                <h3 className="text-base font-bold text-slate-900 truncate">
                                  {row.extracurricularNama}
                                </h3>
                              </div>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[11px] font-semibold shrink-0",
                                  getStatusBadgeClass(row.status)
                                )}
                              >
                                {row.status === "Disetujui" && (
                                  <CheckCircle2 className="h-3 w-3 mr-1" />
                                )}
                                {row.status === "Menunggu" && (
                                  <Hourglass className="h-3 w-3 mr-1" />
                                )}
                                {row.status === "Ditolak" && (
                                  <XCircle className="h-3 w-3 mr-1" />
                                )}
                                {row.status}
                              </Badge>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
                              <div className="flex items-center gap-1.5">
                                <UserCheck className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                <span className="truncate">{pembinaNama}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                <span className="truncate">{jadwal}</span>
                              </div>
                              <div className="flex items-center gap-1.5 sm:col-span-2">
                                <MapPin className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                <span className="truncate">{lokasi}</span>
                              </div>
                            </div>

                            {/* Kotak Nilai & Catatan Rapor */}
                            {row.status === "Disetujui" ? (
                              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                    Capaian Semester
                                  </span>
                                  {isGraded ? (
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        "text-[11px] font-bold",
                                        getPredicateBadgeClass(
                                          row.nilaiPredikat!
                                        )
                                      )}
                                    >
                                      {row.nilaiPredikat}
                                      {row.nilaiAngka !== null
                                        ? ` (${row.nilaiAngka})`
                                        : ""}
                                    </Badge>
                                  ) : (
                                    <span className="text-[11px] text-slate-500 font-medium">
                                      Menunggu penilaian Pembina
                                    </span>
                                  )}
                                </div>
                                {isGraded ? (
                                  <>
                                    <p className="text-xs text-slate-700 leading-relaxed">
                                      {row.keterangan ||
                                        "Telah mengikuti kegiatan ekstrakurikuler dengan baik."}
                                    </p>
                                    <div className="pt-1 flex items-center justify-between text-[11px] text-emerald-700 font-medium">
                                      <span className="inline-flex items-center gap-1">
                                        <BookMarked className="h-3 w-3" />
                                        Tersinkron otomatis ke E-Rapor
                                      </span>
                                      <Link
                                        href="/siswa/erapor"
                                        className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                                      >
                                        Buka Rapor
                                        <ArrowRight className="h-3 w-3" />
                                      </Link>
                                    </div>
                                  </>
                                ) : (
                                  <p className="text-[11px] text-slate-500 leading-relaxed">
                                    Keanggotaan Anda sudah aktif. Predikat dan
                                    deskripsi akan tampil otomatis setelah
                                    Pembina menginput penilaian akhir semester.
                                  </p>
                                )}
                              </div>
                            ) : row.status === "Menunggu" ? (
                              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 text-xs text-amber-900 leading-relaxed">
                                Pendaftaran Anda sedang ditinjau oleh Pembina
                                Ekstrakurikuler. Anda masih dapat membatalkan
                                permintaan ini selama belum diproses.
                              </div>
                            ) : (
                              <div className="rounded-xl border border-rose-200/80 bg-rose-50/70 p-3 text-xs text-rose-800 leading-relaxed">
                                Pendaftaran sebelumnya belum dapat disetujui.
                                Anda dapat memilih kegiatan lain pada tab
                                Katalog Pendaftaran.
                              </div>
                            )}
                          </div>

                          {row.status === "Menunggu" && (
                            <div className="pt-2 border-t border-slate-100 flex justify-end">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busyId === row.id}
                                onClick={() => handleCancelEnrollment(row)}
                                className="h-8 text-xs text-rose-700 border-rose-200 hover:bg-rose-50 cursor-pointer"
                              >
                                {busyId === row.id && (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                                )}
                                Batalkan Pendaftaran
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: KATALOG PENDAFTARAN */}
          {activeTab === "katalog" && (
            <div className="space-y-5">
              <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-4 py-3 flex items-start gap-2.5 text-xs text-blue-900">
                <Info className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Setiap siswa dapat mengikuti hingga{" "}
                  <strong>{maxActive} ekstrakurikuler</strong> dalam satu
                  semester. Saat ini Anda telah menggunakan{" "}
                  <strong>
                    {activeOrPendingCount} dari {maxActive} slot
                  </strong>{" "}
                  yang tersedia.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1 min-w-[200px] sm:max-w-sm">
                  <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    aria-label="Cari katalog ekstrakurikuler"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama ekskul, pembina, atau jadwal..."
                    className="pl-8 h-9 text-xs"
                  />
                </div>
                <Select
                  value={categoryFilter}
                  onValueChange={(v) => setCategoryFilter(v ?? "all")}
                >
                  <SelectTrigger
                    aria-label="Filter kategori katalog ekstrakurikuler"
                    className="w-full sm:w-[220px] h-9 text-xs"
                  >
                    <SelectValue placeholder="Semua Kategori" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua Kategori</SelectItem>
                    {EXTRACURRICULAR_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {filteredCatalog.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 py-14 px-6 text-center space-y-2">
                  <Award className="h-7 w-7 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800">
                    Tidak Ada Ekstrakurikuler Ditemukan
                  </p>
                  <p className="text-xs text-slate-500">
                    Ubah kata kunci pencarian atau pilih kategori lain.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredCatalog.map((item) => {
                    const alreadyApproved =
                      item.myStatus === "Disetujui";
                    const alreadyPending =
                      item.myStatus === "Menunggu";
                    const previouslyRejected =
                      item.myStatus === "Ditolak";
                    const canEnrollNow =
                      !alreadyApproved &&
                      !alreadyPending &&
                      item.isOpenRegistration &&
                      !item.isFull &&
                      remainingSlots > 0;

                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-slate-200/90 bg-white p-5 flex flex-col justify-between gap-4 hover:border-slate-300 hover:shadow-sm transition-all"
                      >
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <Badge
                              variant="outline"
                              className="text-[10px] font-medium bg-blue-50/70 text-blue-700 border-blue-200"
                            >
                              {item.kategori}
                            </Badge>
                            {alreadyApproved ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200"
                              >
                                Sudah Terdaftar
                              </Badge>
                            ) : alreadyPending ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-amber-50 text-amber-700 border-amber-200"
                              >
                                Menunggu Persetujuan
                              </Badge>
                            ) : !item.isOpenRegistration ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-slate-100 text-slate-600 border-slate-300"
                              >
                                Ditutup
                              </Badge>
                            ) : item.isFull ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-rose-50 text-rose-700 border-rose-200"
                              >
                                Kuota Penuh
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200"
                              >
                                Pendaftaran Dibuka
                              </Badge>
                            )}
                          </div>

                          <div>
                            <h3 className="text-sm font-bold text-slate-900">
                              {item.nama}
                            </h3>
                            {item.deskripsi && (
                              <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-3">
                                {item.deskripsi}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5 text-xs text-slate-600 pt-1">
                            <div className="flex items-center gap-2">
                              <UserCheck className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">
                                {item.pembinaNama || "Pembina menyusul"}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">
                                {item.jadwal || "Jadwal menyusul"}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">
                                {item.lokasi || "Lokasi menyusul"}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Users className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              <span>
                                {item.kuota
                                  ? `${item.jumlahAnggota} dari ${item.kuota} anggota terisi`
                                  : `${item.jumlahAnggota} anggota aktif`}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100">
                          {alreadyApproved ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled
                              className="w-full h-8 text-xs text-emerald-700 border-emerald-200 bg-emerald-50/70"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                              Anggota Aktif
                            </Button>
                          ) : alreadyPending ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled
                              className="w-full h-8 text-xs text-amber-700 border-amber-200 bg-amber-50/70"
                            >
                              <Hourglass className="h-3.5 w-3.5 mr-1.5" />
                              Menunggu Persetujuan Pembina
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              disabled={!canEnrollNow || busyId === item.id}
                              onClick={() => handleEnroll(item)}
                              className={cn(
                                "w-full h-8 text-xs cursor-pointer",
                                canEnrollNow
                                  ? "bg-[#1e3a8a] hover:bg-[#1e3a8a]/90 text-white"
                                  : ""
                              )}
                            >
                              {busyId === item.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                              ) : (
                                <PlusCircle className="h-3.5 w-3.5 mr-1.5" />
                              )}
                              {!item.isOpenRegistration
                                ? "Pendaftaran Ditutup"
                                : item.isFull
                                  ? "Kuota Penuh"
                                  : remainingSlots <= 0
                                    ? "Batas Maksimal Tercapai"
                                    : previouslyRejected
                                      ? "Daftar Ulang Ekskul"
                                      : "Daftar Ekskul"}
                            </Button>
                          )}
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
    </ModulePageShell>
  );
}
