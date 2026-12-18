"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import {
  FileSpreadsheet,
  Printer,
  Edit3,
  CheckCircle2,
  Search,
  Users,
  Loader2,
  Eye,
  RotateCcw,
  Filter,
  ArrowUpDown,
  Send,
  ShieldAlert,
  ArrowLeft,
  Building2,
  Award,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CardDescription, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ReportCardPrintView,
  printReportCards,
} from "@/components/erapor/report-card-print-view";
import {
  EraporBulkPrintModal,
  EraporNoteModal,
  EraporPublishClassModal,
} from "@/components/erapor/erapor-modals";
import { PredicateThresholdsDialog } from "@/components/mapel/predicate-thresholds-dialog";
import type {
  StudentReportCardData,
  ClassReportSummaryItem,
} from "@/lib/erapor";
import {
  DEFAULT_KKM_FALLBACK,
  getKkmAverageColorInfo,
  type EraporAccessInfo,
} from "@/lib/erapor-utils";

function getInitials(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .map((n) => n[0])
      .join("")
      .substring(0, 2)
      .toUpperCase() || "S"
  );
}

interface KelasOption {
  id: string;
  namaKelas: string;
  tingkat: string;
  waliKelas?: string | null;
}

const TINGKAT_ORDER: Record<string, number> = {
  X: 1,
  XI: 2,
  XII: 3,
};

function normalizeTingkat(
  tingkat?: string | null,
  namaKelas?: string | null
): string {
  const raw = String(tingkat ?? "")
    .trim()
    .toUpperCase()
    .replace(/^KELAS\s+/, "");

  if (raw === "10" || raw === "X") return "X";
  if (raw === "11" || raw === "XI") return "XI";
  if (raw === "12" || raw === "XII") return "XII";

  const cls = String(namaKelas ?? "").trim().toUpperCase();
  if (/^(XII|12)\b/.test(cls)) return "XII";
  if (/^(XI|11)\b/.test(cls)) return "XI";
  if (/^(X|10)\b/.test(cls)) return "X";

  return raw || "Lainnya";
}

function compareTingkat(a: string, b: string): number {
  const oa = TINGKAT_ORDER[a] ?? 99;
  const ob = TINGKAT_ORDER[b] ?? 99;
  if (oa !== ob) return oa - ob;
  return a.localeCompare(b, "id", { numeric: true });
}

interface EraporManagementViewProps {
  portal?: "admin" | "guru";
}

export function EraporManagementView({
  portal = "guru",
}: EraporManagementViewProps) {
  const [eraporAccess, setEraporAccess] = useState<EraporAccessInfo | null>(
    null
  );
  const [kelasList, setKelasList] = useState<KelasOption[]>([]);
  const [selectedTingkat, setSelectedTingkat] = useState<string>("");
  const [selectedKelas, setSelectedKelas] = useState<string>("");
  const [loadingClasses, setLoadingClasses] = useState(true);

  const [summaryData, setSummaryData] = useState<{
    kelas: string;
    waliKelas: string;
    periode: string;
    defaultKkm?: number;
    students: ClassReportSummaryItem[];
  } | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  // Expanded Table Filters & Sort
  const [searchQuery, setSearchQuery] = useState("");
  const [ketuntasanFilter, setKetuntasanFilter] = useState<string>("all");
  const [statusRaporFilter, setStatusRaporFilter] = useState<string>("all");
  const [catatanFilter, setCatatanFilter] = useState<string>("all");
  const [genderFilter, setGenderFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("nama_asc");

  // Single Print Preview Mode State
  const [activeReportData, setActiveReportData] =
    useState<StudentReportCardData | null>(null);
  const [loadingPrint, setLoadingPrint] = useState(false);

  // Modal Cetak Semua (Massal) State
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkScope, setBulkScope] = useState<"current" | "selected" | "all">(
    "current"
  );
  const [bulkSelectedClasses, setBulkSelectedClasses] = useState<string[]>([]);
  const [bulkStatusRapor, setBulkStatusRapor] = useState<string>("all");
  const [bulkKetuntasan, setBulkKetuntasan] = useState<string>("all");
  const [bulkSortBy, setBulkSortBy] = useState<string>("nama_asc");
  const [loadingBulkPrint, setLoadingBulkPrint] = useState(false);

  // Modal Terbitkan Rapor Kelas State
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [publishingClass, setPublishingClass] = useState(false);
  const [predicateDialogOpen, setPredicateDialogOpen] = useState(false);
  const [canConfigurePredicates, setCanConfigurePredicates] = useState(false);

  // Modal Catatan Wali Kelas State
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [selectedStudentForNote, setSelectedStudentForNote] =
    useState<ClassReportSummaryItem | null>(null);
  const [noteForm, setNoteForm] = useState<{
    catatanWaliKelas: string;
    statusRapor: "Draf" | "Disahkan" | "Diterbitkan";
  }>({
    catatanWaliKelas: "",
    statusRapor: "Draf",
  });
  const [savingNote, setSavingNote] = useState(false);

  const activeDefaultKkm = summaryData?.defaultKkm ?? DEFAULT_KKM_FALLBACK;
  const canEditAndPublish = eraporAccess?.canEditAndPublish ?? false;
  const isAllClassesMode = selectedKelas === "ALL";
  const canViewAllClassesTab =
    eraporAccess?.scope === "all" && kelasList.length > 1;

  // 1. Muat hak akses E-Rapor & daftar kelas yang boleh diakses saat mount
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/user/roles").then((res) => (res.ok ? res.json() : null)),
      fetch("/api/classes").then((res) => (res.ok ? res.json() : [])),
    ])
      .then(([rolesData, classesData]) => {
        if (cancelled) return;

        const access: EraporAccessInfo = rolesData?.eraporAccess ?? {
          scope: "none",
          canAccessManagement: false,
          canEditAndPublish: false,
          allowedClasses: [],
        };
        setEraporAccess(access);
        const roleList: string[] = Array.isArray(rolesData?.allRoles)
          ? rolesData.allRoles
          : [];
        setCanConfigurePredicates(
          portal === "admin" &&
            roleList.some(
              (r) =>
                r.toUpperCase() === "SUPERADMIN" || r.toUpperCase() === "ADMIN"
            )
        );

        if (!access.canAccessManagement) {
          setKelasList([]);
          setSelectedKelas("");
          setBulkSelectedClasses([]);
          return;
        }

        const allClasses: KelasOption[] = Array.isArray(classesData)
          ? classesData
          : [];

        const allowedSet = new Set(
          access.allowedClasses.map((k) => k.trim().toLowerCase())
        );

        const accessibleClasses = (
          access.scope === "homeroom"
            ? allClasses.filter((c) =>
                allowedSet.has(c.namaKelas.trim().toLowerCase())
              )
            : allClasses
        ).sort((a, b) => {
          const ta = normalizeTingkat(a.tingkat, a.namaKelas);
          const tb = normalizeTingkat(b.tingkat, b.namaKelas);
          const diff = compareTingkat(ta, tb);
          if (diff !== 0) return diff;
          return a.namaKelas.localeCompare(b.namaKelas, "id", { numeric: true });
        });

        setKelasList(accessibleClasses);
        if (accessibleClasses.length > 0) {
          if (access.scope === "all" && accessibleClasses.length > 1) {
            setSelectedTingkat("ALL");
            setSelectedKelas("ALL");
            setBulkSelectedClasses(accessibleClasses.map((c) => c.namaKelas));
          } else {
            const firstClass = accessibleClasses[0];
            setSelectedTingkat(
              normalizeTingkat(firstClass.tingkat, firstClass.namaKelas)
            );
            setSelectedKelas(firstClass.namaKelas);
            setBulkSelectedClasses([firstClass.namaKelas]);
          }
        } else {
          setSelectedTingkat("");
          setSelectedKelas("");
          setBulkSelectedClasses([]);
        }
      })
      .catch(() => {
        if (!cancelled) toast.error("Gagal memuat hak akses dan daftar kelas");
      })
      .finally(() => {
        if (!cancelled) setLoadingClasses(false);
      });

    return () => {
      cancelled = true;
    };
  }, [portal]);

  // Kelompokkan kelas berdasarkan Tingkat (X, XI, XII) agar tab tetap rapi meski jumlah kelas banyak
  const tingkatGroups = useMemo(() => {
    const map = new Map<string, KelasOption[]>();
    for (const c of kelasList) {
      const t = normalizeTingkat(c.tingkat, c.namaKelas);
      const list = map.get(t) ?? [];
      list.push(c);
      map.set(t, list);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => compareTingkat(a, b))
      .map(([tingkat, classes]) => ({
        tingkat,
        classes: [...classes].sort((a, b) =>
          a.namaKelas.localeCompare(b.namaKelas, "id", { numeric: true })
        ),
      }));
  }, [kelasList]);

  const classesInSelectedTingkat = useMemo(() => {
    if (selectedTingkat === "ALL") return kelasList;
    const found = tingkatGroups.find((g) => g.tingkat === selectedTingkat);
    return found ? found.classes : kelasList;
  }, [tingkatGroups, selectedTingkat, kelasList]);

  const handleSelectTingkat = (tingkat: string) => {
    setSelectedTingkat(tingkat);
    if (tingkat === "ALL") {
      setSelectedKelas("ALL");
      return;
    }
    const group = tingkatGroups.find((g) => g.tingkat === tingkat);
    if (group && group.classes.length > 0) {
      const alreadyInGroup = group.classes.some(
        (c) => c.namaKelas === selectedKelas
      );
      if (!alreadyInGroup) {
        setSelectedKelas(group.classes[0].namaKelas);
      }
    }
  };

  const handleSelectKelasFromDropdown = (kelasName: string) => {
    setSelectedKelas(kelasName);
    if (kelasName === "ALL") {
      setSelectedTingkat("ALL");
      return;
    }
    const matched = kelasList.find((c) => c.namaKelas === kelasName);
    if (matched) {
      setSelectedTingkat(normalizeTingkat(matched.tingkat, matched.namaKelas));
    }
  };

  const summaryAbortRef = useRef<AbortController | null>(null);
  const summaryReqSeqRef = useRef(0);

  // 2. Muat ringkasan rapor kelas setiap kali selectedKelas berubah
  const loadClassSummary = async (kelasName: string) => {
    if (!kelasName) return;
    summaryAbortRef.current?.abort();
    const controller = new AbortController();
    summaryAbortRef.current = controller;
    const reqId = ++summaryReqSeqRef.current;

    setLoadingSummary(true);
    try {
      const res = await fetch(
        `/api/erapor/class/${encodeURIComponent(kelasName)}`,
        { signal: controller.signal }
      );
      const data = await res.json();
      if (reqId !== summaryReqSeqRef.current) return;
      if (!res.ok)
        throw new Error(data.error || "Gagal memuat rekap rapor kelas");
      setSummaryData(data);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (reqId !== summaryReqSeqRef.current) return;
      toast.error(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      if (reqId === summaryReqSeqRef.current) {
        setLoadingSummary(false);
      }
    }
  };

  useEffect(() => {
    if (selectedKelas) {
      loadClassSummary(selectedKelas);
    }
    return () => {
      summaryAbortRef.current?.abort();
    };
  }, [selectedKelas]);

  const hasActiveFilter =
    Boolean(searchQuery.trim()) ||
    ketuntasanFilter !== "all" ||
    statusRaporFilter !== "all" ||
    catatanFilter !== "all" ||
    genderFilter !== "all" ||
    sortBy !== "nama_asc";

  const resetAllFilters = () => {
    setSearchQuery("");
    setKetuntasanFilter("all");
    setStatusRaporFilter("all");
    setCatatanFilter("all");
    setGenderFilter("all");
    setSortBy("nama_asc");
  };

  // Filter & Sort siswa
  const filteredStudents = useMemo(() => {
    if (!summaryData?.students) return [];
    const q = searchQuery.trim().toLowerCase();

    const filtered = summaryData.students.filter((s) => {
      const matchQuery =
        !q ||
        s.namaLengkap.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        (s.kelas || "").toLowerCase().includes(q);

      const matchKetuntasan =
        ketuntasanFilter === "all" || s.statusKetuntasan === ketuntasanFilter;

      const matchStatusRapor =
        statusRaporFilter === "all" || s.statusRapor === statusRaporFilter;

      const matchCatatan =
        catatanFilter === "all" ||
        (catatanFilter === "terisi" && s.hasCatatan) ||
        (catatanFilter === "belum" && !s.hasCatatan);

      const matchGender =
        genderFilter === "all" || s.jenisKelamin === genderFilter;

      return (
        matchQuery &&
        matchKetuntasan &&
        matchStatusRapor &&
        matchCatatan &&
        matchGender
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "rata_desc") {
        return (b.rataRata ?? -1) - (a.rataRata ?? -1);
      }
      if (sortBy === "rata_asc") {
        return (a.rataRata ?? 999) - (b.rataRata ?? 999);
      }
      if (sortBy === "nis_asc") {
        return a.nis.localeCompare(b.nis);
      }
      return a.namaLengkap.localeCompare(b.namaLengkap);
    });
  }, [
    summaryData,
    searchQuery,
    ketuntasanFilter,
    statusRaporFilter,
    catatanFilter,
    genderFilter,
    sortBy,
  ]);

  // Statistik Kelas
  const stats = useMemo(() => {
    const list = summaryData?.students || [];
    const total = list.length;
    const tuntas = list.filter(
      (s) => s.statusKetuntasan === "Semua Tuntas"
    ).length;
    const remidi = list.filter(
      (s) => s.statusKetuntasan === "Perlu Perbaikan"
    ).length;
    const draf = list.filter((s) => s.statusRapor === "Draf").length;
    const disahkan = list.filter((s) => s.statusRapor === "Disahkan").length;
    const diterbitkan = list.filter(
      (s) => s.statusRapor === "Diterbitkan"
    ).length;
    const siapTerbit = list.filter(
      (s) => s.statusRapor === "Disahkan" && s.jumlahMapelTerisi > 0
    ).length;
    const disahkanTanpaNilai = list.filter(
      (s) => s.statusRapor === "Disahkan" && s.jumlahMapelTerisi === 0
    ).length;
    const adaCatatan = list.filter((s) => s.hasCatatan).length;
    return {
      total,
      tuntas,
      remidi,
      draf,
      disahkan,
      diterbitkan,
      siapTerbit,
      disahkanTanpaNilai,
      adaCatatan,
    };
  }, [summaryData]);

  // Handler Terbitkan / Batalkan Terbit Status Rapor (Satu Kelas atau Seluruh Kelas)
  const handlePublishClass = async (
    targetStatus: "Diterbitkan" | "Disahkan" | "Draf"
  ) => {
    if (!selectedKelas) return;
    setPublishingClass(true);
    try {
      const res = await fetch("/api/erapor/publish-class", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kelas: selectedKelas,
          targetStatus,
          periode: summaryData?.periode,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal memperbarui status rapor kelas");
      }
      toast.success(json.message);
      setPublishModalOpen(false);
      loadClassSummary(selectedKelas);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal memperbarui status kelas"
      );
    } finally {
      setPublishingClass(false);
    }
  };

  // Handler Pratinjau / Cetak Rapor Satu Siswa
  const handlePreviewReport = async (studentId: string) => {
    setLoadingPrint(true);
    try {
      const res = await fetch(`/api/erapor/student/${studentId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat rapor siswa");
      setActiveReportData(data);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal memuat data cetak"
      );
    } finally {
      setLoadingPrint(false);
    }
  };

  // Handler Buka Modal Cetak Semua
  const openBulkPrintModal = () => {
    const isAll = selectedKelas === "ALL";
    setBulkScope(isAll ? "all" : "current");
    setBulkSelectedClasses(
      isAll
        ? kelasList.map((c) => c.namaKelas)
        : selectedKelas
          ? [selectedKelas]
          : []
    );
    setBulkStatusRapor("all");
    setBulkKetuntasan("all");
    setBulkSortBy("nama_asc");
    setBulkModalOpen(true);
  };

  // Handler Eksekusi Cetak Massal
  const handleExecuteBulkPrint = async () => {
    let kelasParam = "all";
    if (bulkScope === "current") {
      if (!selectedKelas || selectedKelas === "ALL") {
        toast.error("Pilih satu kelas spesifik terlebih dahulu");
        return;
      }
      kelasParam = selectedKelas;
    } else if (bulkScope === "selected") {
      if (bulkSelectedClasses.length === 0) {
        toast.error("Pilih minimal satu kelas yang ingin dicetak");
        return;
      }
      kelasParam = bulkSelectedClasses.join(",");
    }

    setLoadingBulkPrint(true);
    try {
      const params = new URLSearchParams({
        kelas: kelasParam,
        statusRapor: bulkStatusRapor,
        ketuntasan: bulkKetuntasan,
        sortBy: bulkSortBy,
      });

      const res = await fetch(`/api/erapor/bulk?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyiapkan dokumen cetak massal");
      }

      const reports: StudentReportCardData[] = Array.isArray(json.reports)
        ? json.reports
        : [];

      if (reports.length === 0) {
        toast.info(
          "Tidak ada data rapor siswa yang cocok dengan filter cetak yang dipilih."
        );
        return;
      }

      const titleLabel =
        bulkScope === "all"
          ? "E-Rapor Seluruh Kelas"
          : `E-Rapor Kelas ${kelasParam}`;

      toast.success(
        `Menyiapkan cetak massal untuk ${reports.length} lembar rapor...`
      );
      setBulkModalOpen(false);
      printReportCards(reports, titleLabel);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyiapkan cetak massal"
      );
    } finally {
      setLoadingBulkPrint(false);
    }
  };

  // Handler Buka Form Catatan Wali Kelas
  const handleOpenNoteModal = async (student: ClassReportSummaryItem) => {
    setSelectedStudentForNote(student);
    setNoteForm({
      catatanWaliKelas: "",
      statusRapor: student.statusRapor || "Draf",
    });
    try {
      const params = new URLSearchParams({ studentId: student.studentId });
      if (summaryData?.periode) params.set("periode", summaryData.periode);
      const res = await fetch(`/api/erapor/notes?${params.toString()}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error || "Gagal memuat catatan siswa");
        return;
      }
      if (json?.data) {
        setNoteForm({
          catatanWaliKelas: json.data.catatanWaliKelas || "",
          statusRapor: json.data.statusRapor || student.statusRapor || "Draf",
        });
      }
      setNoteModalOpen(true);
    } catch {
      toast.error("Gagal memuat catatan siswa");
    }
  };

  // Handler Simpan Catatan Wali Kelas
  const handleSaveNote = async () => {
    if (!selectedStudentForNote) return;
    setSavingNote(true);
    try {
      const res = await fetch("/api/erapor/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: selectedStudentForNote.studentId,
          periode: summaryData?.periode,
          catatanWaliKelas: noteForm.catatanWaliKelas,
          statusRapor: noteForm.statusRapor,
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan catatan");

      toast.success(json.message || "Catatan rapor berhasil disimpan");
      setNoteModalOpen(false);
      if (selectedKelas) {
        loadClassSummary(selectedKelas);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setSavingNote(false);
    }
  };

  // Blokir tampilan untuk peran yang tidak memiliki wewenang pengelolaan E-Rapor
  // (mis. Guru Mapel non-Wali Kelas, Guru BK, Guru Piket, Pembina Ekskul, Staf Perpus/Sarpras)
  if (!loadingClasses && eraporAccess && !eraporAccess.canAccessManagement) {
    return (
      <ModulePageShell
        title="Laporan Hasil Belajar Siswa (E-Rapor)"
        eyebrow={`Laporan Hasil Belajar | ${portal === "admin" ? "Portal Admin" : "Portal Guru"}`}
        description="Halaman ini hanya tersedia untuk Wali Kelas dan jajaran manajemen sekolah."
        icon={FileSpreadsheet}
        theme="emerald"
        sheetClassName="p-8 sm:p-12"
      >
        <div className="max-w-md mx-auto text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 border border-amber-200 text-amber-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">
              Akses Khusus Wali Kelas &amp; Manajemen
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              Pengelolaan catatan rapor, pratinjau, dan penerbitan E-Rapor hanya
              dapat diakses oleh <strong>Wali Kelas</strong> untuk kelas
              binaannya, <strong>Kepala Sekolah</strong>, serta{" "}
              <strong>Administrator</strong>. Guru mata pelajaran cukup
              menginput nilai melalui menu <strong>Input Nilai</strong>.
            </p>
          </div>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
            <Link
              href={portal === "admin" ? "/admin" : "/guru"}
              className={buttonVariants({
                variant: "outline",
                size: "sm",
                className: "gap-1.5",
              })}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke Beranda
            </Link>
            {portal === "guru" && (
              <Link
                href="/guru/nilai"
                className={buttonVariants({
                  size: "sm",
                  className: "bg-emerald-600 hover:bg-emerald-500 text-white",
                })}
              >
                Buka Input Nilai
              </Link>
            )}
          </div>
        </div>
      </ModulePageShell>
    );
  }

  return (
    <ModulePageShell
      title="Laporan Hasil Belajar Siswa (E-Rapor)"
      eyebrow={`Laporan Hasil Belajar | ${portal === "admin" ? "Portal Admin" : "Portal Guru"}`}
      description="Rekap nilai akhir, catatan wali kelas, dan pencetakan rapor resmi semester."
      icon={FileSpreadsheet}
      theme="emerald"
      tabsLabel="Pilih tingkat kelas E-Rapor"
      tabs={[
        ...(canViewAllClassesTab
          ? [
              {
                key: "ALL",
                label: "Semua Kelas",
              },
            ]
          : []),
        ...tingkatGroups.map((g) => ({
          key: g.tingkat,
          label: g.tingkat === "Lainnya" ? "Lainnya" : `Tingkat ${g.tingkat}`,
        })),
      ]}
      activeTab={selectedTingkat}
      onTabChange={handleSelectTingkat}
      stats={[
        {
          label: "Total Siswa",
          value: stats.total,
          sublabel: isAllClassesMode
            ? `Seluruh ${kelasList.length} kelas`
            : selectedKelas
              ? `Kelas ${selectedKelas}`
              : "Kelas terpilih",
          onClick: resetAllFilters,
          active: !hasActiveFilter,
        },
        {
          label: "Tuntas KKM",
          value: stats.tuntas,
          sublabel: `Standar KKM ${activeDefaultKkm}`,
          tone: "emerald",
          onClick: () => {
            setKetuntasanFilter("Semua Tuntas");
            setStatusRaporFilter("all");
          },
          active: ketuntasanFilter === "Semua Tuntas",
        },
        {
          label: "Perlu Perbaikan",
          value: stats.remidi,
          sublabel: "Nilai di bawah KKM",
          tone: stats.remidi > 0 ? "amber" : "default",
          onClick: () => {
            setKetuntasanFilter("Perlu Perbaikan");
            setStatusRaporFilter("all");
          },
          active: ketuntasanFilter === "Perlu Perbaikan",
        },
        {
          label: "Rapor Diterbitkan",
          value: `${stats.diterbitkan}/${stats.total}`,
          sublabel: `${stats.disahkan} disahkan • ${stats.draf} draf`,
          tone: "blue",
          onClick: () => {
            setStatusRaporFilter("Diterbitkan");
            setKetuntasanFilter("all");
          },
          active: statusRaporFilter === "Diterbitkan",
        },
      ]}
      actions={
        <>
          {canConfigurePredicates && (
            <button
              type="button"
              onClick={() => setPredicateDialogOpen(true)}
              className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-xs transition-all cursor-pointer"
            >
              <Award className="w-3.5 h-3.5 text-amber-300" />
              Batas Predikat
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (filteredStudents.length > 0) {
                handlePreviewReport(filteredStudents[0].studentId);
              } else {
                toast.info("Belum ada data siswa untuk pratinjau rapor");
              }
            }}
            disabled={
              loadingPrint || !summaryData || filteredStudents.length === 0
            }
            className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-xs transition-all cursor-pointer disabled:opacity-50"
          >
            {loadingPrint ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-emerald-300" />
            )}
            Pratinjau Contoh
          </button>

          <button
            type="button"
            onClick={openBulkPrintModal}
            disabled={loadingClasses || kelasList.length === 0}
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 border border-blue-400/25 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Massal
          </button>

          {canEditAndPublish ? (
            <button
              type="button"
              onClick={() => setPublishModalOpen(true)}
              disabled={!selectedKelas || loadingSummary || stats.total === 0}
              title={
                isAllClassesMode
                  ? "Terbitkan atau tarik status rapor seluruh kelas sekaligus"
                  : "Terbitkan atau tarik status rapor kelas"
              }
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/30 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Terbitkan Rapor
            </button>
          ) : (
            !loadingClasses &&
            eraporAccess?.canAccessManagement && (
              <span className="inline-flex items-center gap-1.5 bg-white/[0.08] border border-white/15 rounded-xl px-3 py-2 text-xs font-medium text-emerald-100/90 backdrop-blur-xs">
                <Eye className="w-3.5 h-3.5 text-emerald-300" />
                Mode Pemantauan
              </span>
            )
          )}
        </>
      }
      afterSheet={
        <>
          {/* MODAL ATUR BATAS NILAI PREDIKAT (KHUSUS ADMIN & SUPERADMIN) */}
          {canConfigurePredicates && (
            <PredicateThresholdsDialog
              open={predicateDialogOpen}
              onOpenChange={setPredicateDialogOpen}
              defaultKkm={activeDefaultKkm}
              onSaved={() => {
                if (selectedKelas) loadClassSummary(selectedKelas);
              }}
            />
          )}

          {/* MODAL CETAK SEMUA (MASSAL) */}
          <EraporBulkPrintModal
            open={bulkModalOpen}
            onOpenChange={setBulkModalOpen}
            selectedKelas={selectedKelas}
            kelasList={kelasList}
            bulkScope={bulkScope}
            onBulkScopeChange={setBulkScope}
            bulkSelectedClasses={bulkSelectedClasses}
            onBulkSelectedClassesChange={setBulkSelectedClasses}
            bulkStatusRapor={bulkStatusRapor}
            onBulkStatusRaporChange={setBulkStatusRapor}
            bulkKetuntasan={bulkKetuntasan}
            onBulkKetuntasanChange={setBulkKetuntasan}
            bulkSortBy={bulkSortBy}
            onBulkSortByChange={setBulkSortBy}
            loadingBulkPrint={loadingBulkPrint}
            onExecuteBulkPrint={handleExecuteBulkPrint}
          />

          {/* MODAL TERBITKAN RAPOR KELAS / SELURUH KELAS */}
          {canEditAndPublish && (
            <EraporPublishClassModal
              open={publishModalOpen}
              onOpenChange={setPublishModalOpen}
              selectedKelas={selectedKelas}
              totalClasses={kelasList.length}
              stats={stats}
              publishingClass={publishingClass}
              onPublishClass={handlePublishClass}
            />
          )}

          {/* MODAL INPUT CATATAN WALI KELAS DAN EKSKUL */}
          {canEditAndPublish && (
            <EraporNoteModal
              open={noteModalOpen}
              onOpenChange={setNoteModalOpen}
              selectedKelas={selectedStudentForNote?.kelas || selectedKelas}
              selectedStudent={selectedStudentForNote}
              noteForm={noteForm}
              onNoteFormChange={setNoteForm}
              savingNote={savingNote}
              onSaveNote={handleSaveNote}
            />
          )}

          {/* MODAL PRATINJAU CETAK E-RAPOR INTERNAL (SERAGAM DENGAN SP DAN DISPENSASI) */}
          <Dialog
            open={Boolean(activeReportData)}
            onOpenChange={(open) => {
              if (!open) setActiveReportData(null);
            }}
          >
            <DialogContent
              showCloseButton={false}
              className="sm:max-w-5xl gap-0 p-0 overflow-hidden bg-slate-100 border border-slate-200"
            >
              <DialogTitle className="sr-only">
                Pratinjau E-Rapor Siswa
              </DialogTitle>
              {activeReportData && (
                <ReportCardPrintView
                  data={activeReportData}
                  onBack={() => setActiveReportData(null)}
                  inModal
                />
              )}
            </DialogContent>
          </Dialog>
        </>
      }
    >
      {/* Container Konten Utama di dalam White Sheet */}
      {loadingClasses ? (
        <div className="py-16 text-center text-slate-500 space-y-2">
          <Loader2 className="h-6 w-6 animate-spin mx-auto text-emerald-600" />
          <p className="text-xs font-medium">
            Memuat hak akses dan daftar kelas...
          </p>
        </div>
      ) : kelasList.length === 0 ? (
        <div className="p-10 text-center space-y-2">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 border border-slate-200 text-slate-400">
            <Users className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold text-slate-700">
            {eraporAccess?.scope === "homeroom"
              ? "Belum Ada Kelas Binaan Terdaftar"
              : "Belum Ada Data Kelas Terdaftar"}
          </p>
          {eraporAccess?.scope === "homeroom" && (
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Anda belum ditugaskan sebagai Wali Kelas pada kelas mana pun.
              Hubungi Administrator untuk menetapkan kelas binaan Anda di Data
              Kelas.
            </p>
          )}
        </div>
      ) : (
        <div className="p-5 sm:p-6 space-y-4">
          <div className="space-y-3 pb-3 border-b border-slate-100">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base font-bold text-slate-900 tracking-tight">
                    Rekapitulasi Rapor Siswa
                  </CardTitle>

                  <Select
                    value={selectedKelas}
                    onValueChange={(val) => {
                      if (val) handleSelectKelasFromDropdown(val);
                    }}
                  >
                    <SelectTrigger
                      aria-label="Pilih kelas E-Rapor"
                      className="h-8 w-auto min-w-[144px] bg-emerald-50/80 border-emerald-200 text-emerald-900 font-semibold text-xs hover:bg-emerald-100/70 transition-colors cursor-pointer"
                    >
                      <Building2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <SelectValue placeholder="Pilih Kelas">
                        {(val) =>
                          val === "ALL"
                            ? `Semua Kelas (${kelasList.length})`
                            : val
                              ? `Kelas ${val}`
                              : "Pilih Kelas"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {canViewAllClassesTab && (
                        <SelectItem value="ALL">
                          <span className="font-semibold">
                            Semua Kelas ({kelasList.length})
                          </span>
                        </SelectItem>
                      )}
                      {classesInSelectedTingkat.map((c) => (
                        <SelectItem key={c.id} value={c.namaKelas}>
                          <span className="font-semibold">
                            Kelas {c.namaKelas}
                          </span>
                          {c.waliKelas ? (
                            <span className="text-slate-400 ml-1.5 text-[11px]">
                              • {c.waliKelas}
                            </span>
                          ) : null}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {summaryData && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-slate-600">
                      <span>
                        {isAllClassesMode ? "Cakupan: " : "Wali Kelas: "}
                        <strong className="text-slate-900">
                          {summaryData.waliKelas}
                        </strong>
                      </span>
                      <span className="h-3 w-px bg-slate-300" aria-hidden="true" />
                      <strong className="text-emerald-700">
                        {summaryData.periode.replace("-", " ")}
                      </strong>
                    </span>
                  )}
                </div>
                <CardDescription className="text-xs text-slate-500 mt-0.5">
                  Menampilkan {filteredStudents.length} dari{" "}
                  {summaryData?.students.length || 0} siswa. Nilai akhir
                  dihitung dengan metode bagi rata murni.
                </CardDescription>
              </div>

              {/* Legend Warna Penanda KKM (Opsi A - 3 Warna Dinamis) */}
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-1.5">
                <span className="text-slate-500 font-semibold">
                  Penanda KKM ({activeDefaultKkm}):
                </span>
                <span className="inline-flex items-center gap-1 text-rose-600 ">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  &lt; {activeDefaultKkm}
                </span>
                <span className="inline-flex items-center gap-1 text-amber-600 ">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  {activeDefaultKkm === 100
                    ? "100 (Batas)"
                    : `${activeDefaultKkm}–${Math.min(100, activeDefaultKkm + 4)} (Batas)`}
                </span>
                {activeDefaultKkm + 5 <= 100 && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 ">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    &ge; {activeDefaultKkm + 5}
                  </span>
                )}
              </div>
            </div>

            {/* Baris Parameter Filter Lengkap */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 pt-1">
              <div className="relative w-full sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder={
                    isAllClassesMode
                      ? "Cari nama, NIS, atau kelas..."
                      : "Cari nama siswa atau NIS..."
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 h-8 text-xs bg-white border-slate-200"
                />
              </div>

              <div className="hidden sm:flex items-center gap-1 text-xs text-slate-400 ml-0.5">
                <Filter className="w-3.5 h-3.5" />
              </div>

              <div className="grid grid-cols-2 sm:contents gap-2">
              <Select
                value={ketuntasanFilter}
                onValueChange={(val) => {
                  if (val) setKetuntasanFilter(val);
                }}
              >
                <SelectTrigger className="w-full sm:w-40 h-8 text-xs cursor-pointer">
                  <SelectValue placeholder="Ketuntasan Nilai">
                    {(val) =>
                      !val || val === "all" ? "Semua Ketuntasan" : val
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Ketuntasan</SelectItem>
                  <SelectItem value="Semua Tuntas">Semua Tuntas</SelectItem>
                  <SelectItem value="Perlu Perbaikan">
                    Perlu Perbaikan
                  </SelectItem>
                  <SelectItem value="Belum Lengkap">Belum Lengkap</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={statusRaporFilter}
                onValueChange={(val) => {
                  if (val) setStatusRaporFilter(val);
                }}
              >
                <SelectTrigger className="w-full sm:w-44 h-8 text-xs cursor-pointer">
                  <SelectValue placeholder="Status Rapor">
                    {(val) => {
                      if (!val || val === "all") return "Semua Status Rapor";
                      return val;
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Status Rapor</SelectItem>
                  <SelectItem value="Draf">Draf</SelectItem>
                  <SelectItem value="Disahkan">Disahkan</SelectItem>
                  <SelectItem value="Diterbitkan">Diterbitkan</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={catatanFilter}
                onValueChange={(val) => {
                  if (val) setCatatanFilter(val);
                }}
              >
                <SelectTrigger className="w-full sm:w-36 h-8 text-xs cursor-pointer">
                  <SelectValue placeholder="Catatan Wali">
                    {(val) => {
                      if (val === "terisi") return "Catatan Terisi";
                      if (val === "belum") return "Belum Diisi";
                      return "Semua Catatan";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Catatan</SelectItem>
                  <SelectItem value="terisi">Catatan Terisi</SelectItem>
                  <SelectItem value="belum">Belum Diisi</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={genderFilter}
                onValueChange={(val) => {
                  if (val) setGenderFilter(val);
                }}
              >
                <SelectTrigger className="w-full sm:w-32 h-8 text-xs cursor-pointer">
                  <SelectValue placeholder="Jenis Kelamin">
                    {(val) => {
                      if (val === "L") return "Siswa (L)";
                      if (val === "P") return "Siswi (P)";
                      return "Semua Siswa";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Siswa</SelectItem>
                  <SelectItem value="L">Siswa (L)</SelectItem>
                  <SelectItem value="P">Siswi (P)</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={sortBy}
                onValueChange={(val) => {
                  if (val) setSortBy(val);
                }}
              >
                <SelectTrigger className="col-span-2 sm:col-span-1 w-full sm:w-44 h-8 text-xs cursor-pointer">
                  <ArrowUpDown className="w-3 h-3 mr-1 text-slate-400 shrink-0" />
                  <SelectValue placeholder="Urutkan">
                    {(val) => {
                      if (val === "rata_desc") return "Rata-rata Tertinggi";
                      if (val === "rata_asc") return "Rata-rata Terendah";
                      if (val === "nis_asc") return "Nomor Induk (NIS)";
                      return "Nama (A ke Z)";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="nama_asc">Nama (A ke Z)</SelectItem>
                  <SelectItem value="rata_desc">Rata-rata Tertinggi</SelectItem>
                  <SelectItem value="rata_asc">Rata-rata Terendah</SelectItem>
                  <SelectItem value="nis_asc">Nomor Induk (NIS)</SelectItem>
                </SelectContent>
              </Select>
              </div>

              {hasActiveFilter && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resetAllFilters}
                  className="h-8 px-2.5 text-xs bg-rose-50/70 border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </Button>
              )}
            </div>
          </div>

          {loadingSummary ? (
            <div className="py-16 text-center text-muted-foreground flex flex-col items-center justify-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
              <p className="text-xs text-slate-500">
                Memuat data nilai dan catatan kelas...
              </p>
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <FileSpreadsheet className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm font-semibold text-slate-700 ">
                Tidak ada data siswa
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Pilih kelas lain atau sesuaikan parameter filter pencarian.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/75 ">
                    <TableHead className="pl-3 pr-2 text-center w-10 whitespace-nowrap text-xs">
                      No
                    </TableHead>
                    <TableHead className="px-2 whitespace-nowrap w-20 text-xs">
                      NIS
                    </TableHead>
                    {isAllClassesMode && (
                      <TableHead className="px-2 text-center whitespace-nowrap w-16 text-xs">
                        Kelas
                      </TableHead>
                    )}
                    <TableHead className="px-2 whitespace-nowrap min-w-[175px] text-xs">
                      Nama Siswa
                    </TableHead>
                    <TableHead className="px-2 text-center whitespace-nowrap w-20 text-xs">
                      Rata-rata
                    </TableHead>
                    <TableHead className="px-2 text-center whitespace-nowrap w-24 text-xs">
                      Mapel
                    </TableHead>
                    <TableHead className="px-2 text-center whitespace-nowrap w-28 text-xs">
                      Status Nilai
                    </TableHead>
                    <TableHead className="px-2 text-center whitespace-nowrap w-24 text-xs">
                      Catatan
                    </TableHead>
                    <TableHead className="px-2 text-center whitespace-nowrap w-24 text-xs">
                      Status Rapor
                    </TableHead>
                    <TableHead className="pl-2 pr-3 text-right whitespace-nowrap w-36 text-xs">
                      Aksi
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredStudents.map((s, idx) => {
                    const avgColor = getKkmAverageColorInfo(
                      s.rataRata,
                      activeDefaultKkm
                    );
                    return (
                      <TableRow
                        key={`${s.studentId}-${idx}`}
                        className="group/row transition-all duration-200 hover:bg-slate-50/90 border-b border-slate-100 last:border-0"
                      >
                        <TableCell className="pl-3 pr-2 text-center font-mono text-xs text-slate-500 whitespace-nowrap">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="px-2 font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                          {s.nis}
                        </TableCell>
                        {isAllClassesMode && (
                          <TableCell className="px-2 text-center whitespace-nowrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                              {s.kelas || "-"}
                            </span>
                          </TableCell>
                        )}
                        <TableCell className="px-2 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-md bg-slate-100 text-slate-700 font-semibold flex items-center justify-center text-[11px] border border-slate-200 shrink-0 transition-colors">
                              {getInitials(s.namaLengkap || "")}
                            </div>
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-slate-900 transition-colors block truncate max-w-[180px]">
                                {s.namaLengkap}
                              </span>
                              <span
                                className="text-[11px] text-slate-500 transition-colors"
                                title={`Hadir: ${s.presensi.hadir}, Sakit: ${s.presensi.sakit}, Izin: ${s.presensi.izin}, Alfa: ${s.presensi.alfa}`}
                              >
                                {s.jenisKelamin === "L" ? "Siswa" : "Siswi"} · H:{s.presensi.hadir} S:{s.presensi.sakit} I:{s.presensi.izin} A:{s.presensi.alfa}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="px-2 text-center font-mono font-bold text-sm tabular-nums whitespace-nowrap">
                          {s.rataRata !== null ? (
                            <span
                              className={avgColor.textClass}
                              title={`${avgColor.label} (KKM ${activeDefaultKkm})`}
                            >
                              {s.rataRata.toFixed(2)}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </TableCell>
                        <TableCell className="px-2 text-center font-mono text-xs font-medium text-slate-700 whitespace-nowrap tabular-nums">
                          {s.jumlahMapelTerisi}/{s.totalMapel} Mapel
                        </TableCell>
                        <TableCell className="px-2 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                              s.statusKetuntasan === "Semua Tuntas"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : s.statusKetuntasan === "Perlu Perbaikan"
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            {s.statusKetuntasan}
                          </span>
                        </TableCell>
                        <TableCell className="px-2 text-center whitespace-nowrap">
                          {s.hasCatatan ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Terisi
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 italic">
                              Belum Diisi
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="px-2 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors ${
                              s.statusRapor === "Diterbitkan"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : s.statusRapor === "Disahkan"
                                  ? "bg-blue-50 text-[#1e3a8a] border-blue-200"
                                  : "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            {s.statusRapor}
                          </span>
                        </TableCell>
                        <TableCell className="pl-2 pr-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {canEditAndPublish && (
                              <Button
                                variant="outline"
                                size="xs"
                                onClick={() => handleOpenNoteModal(s)}
                                className="h-7 px-2 text-xs gap-1 border-blue-200 bg-blue-50/80 text-[#1e3a8a] hover:bg-[#1e3a8a] hover:text-white hover:border-[#1e3a8a] transition-colors cursor-pointer"
                                title="Catatan dan Pengesahan Wali Kelas"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                Catatan
                              </Button>
                            )}
                            <Link
                              href={`/${portal}/monitoring-ortu/${s.studentId}?from=erapor`}
                              title="Pratinjau Pantauan Orang Tua"
                              className="inline-flex items-center justify-center h-7 px-2 rounded-md text-xs font-medium gap-1 border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-[#1e3a8a] hover:border-blue-300 transition-colors cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Pantauan
                            </Link>
                            <Button
                              size="xs"
                              onClick={() => handlePreviewReport(s.studentId)}
                              disabled={loadingPrint}
                              className="h-7 px-2 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600 shadow-2xs transition-colors cursor-pointer"
                              title="Pratinjau dan Cetak Rapor"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Rapor
                            </Button>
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
    </ModulePageShell>
  );
}
