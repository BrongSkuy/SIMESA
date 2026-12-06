"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Award,
  Plus,
  Search,
  Users,
  Clock,
  MapPin,
  UserCheck,
  UserPlus,
  CheckCircle2,
  XCircle,
  Pencil,
  Trash2,
  Save,
  FileText,
  Loader2,
  RefreshCw,
  Archive,
  Lock,
  Unlock,
  BookMarked,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  EXTRACURRICULAR_CATEGORIES,
  EKSKUL_PREDICATES,
  getDefaultEkskulDescription,
  scoreToEkskulPredicate,
  type ExtracurricularItem,
  type ExtracurricularEnrollmentItem,
  type EkskulPredicate,
} from "@/lib/extracurricular";
import {
  DEFAULT_PREDICATE_THRESHOLDS,
  type PredicateThresholds,
} from "@/lib/erapor-utils";
import { cn } from "@/lib/utils";

interface AdvisorOption {
  userId: string;
  namaLengkap: string;
  nip: string;
}

interface StudentOption {
  id: string;
  nis: string;
  namaLengkap: string;
  kelas: string;
  status: string;
}

interface GradeDraft {
  nilaiPredikat: string;
  nilaiAngka: string;
  keterangan: string;
  dirty: boolean;
}

interface EkskulFormState {
  nama: string;
  kategori: string;
  deskripsi: string;
  jadwal: string;
  lokasi: string;
  pembinaUserId: string;
  pembinaNama: string;
  kuota: string;
  isOpenRegistration: boolean;
  isActive: boolean;
}

const EMPTY_FORM: EkskulFormState = {
  nama: "",
  kategori: EXTRACURRICULAR_CATEGORIES[0],
  deskripsi: "",
  jadwal: "",
  lokasi: "",
  pembinaUserId: "__none__",
  pembinaNama: "",
  kuota: "",
  isOpenRegistration: true,
  isActive: true,
};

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

function getPredicateBadgeClass(predikat: string | null): string {
  if (predikat === "Sangat Baik") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (predikat === "Baik") {
    return "bg-blue-50 text-blue-700 border-blue-200";
  }
  if (predikat === "Cukup") {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  if (predikat === "Kurang") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-slate-100 text-slate-500 border-slate-200";
}

export function EkskulManagementView({ portal }: { portal: "admin" | "guru" }) {
  const { access } = useModuleAccess();
  const canManageMaster = access.canManageExtracurricularMaster;
  const canManageMembers = access.canManageExtracurricularMembers;
  const isReadOnly = !canManageMembers && !canManageMaster;

  const [activeTab, setActiveTab] = useState<"daftar" | "pendaftar" | "nilai">(
    "daftar"
  );
  const [periode, setPeriode] = useState("");
  const [ekskuls, setEkskuls] = useState<ExtracurricularItem[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorOption[]>([]);
  const [enrollments, setEnrollments] = useState<
    ExtracurricularEnrollmentItem[]
  >([]);
  const [predicateThresholds, setPredicateThresholds] =
    useState<PredicateThresholds>(DEFAULT_PREDICATE_THRESHOLDS);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [includeArchived, setIncludeArchived] = useState(false);

  // Filter daftar ekskul
  const [searchEkskul, setSearchEkskul] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  // Filter tab pendaftar & anggota
  const [memberEkskulFilter, setMemberEkskulFilter] = useState("all");
  const [memberStatusFilter, setMemberStatusFilter] = useState("all");
  const [memberSearch, setMemberSearch] = useState("");
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Tab input nilai
  const [gradingEkskulId, setGradingEkskulId] = useState("");
  const [gradingSearch, setGradingSearch] = useState("");
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, GradeDraft>>(
    {}
  );
  const [savingGrades, setSavingGrades] = useState(false);

  // Dialog tambah & ubah master ekskul
  const [formOpen, setFormOpen] = useState(false);
  const [editingEkskul, setEditingEkskul] =
    useState<ExtracurricularItem | null>(null);
  const [formState, setFormState] = useState<EkskulFormState>(EMPTY_FORM);
  const [submittingForm, setSubmittingForm] = useState(false);

  // Dialog konfirmasi hapus/arsip ekskul
  const [deleteTarget, setDeleteTarget] = useState<ExtracurricularItem | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  // Dialog konfirmasi hapus anggota
  const [removeEnrollmentTarget, setRemoveEnrollmentTarget] =
    useState<ExtracurricularEnrollmentItem | null>(null);
  const [removingEnrollment, setRemovingEnrollment] = useState(false);

  // Dialog tambah anggota manual
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [addMemberEkskulId, setAddMemberEkskulId] = useState("");
  const [addMemberStudentId, setAddMemberStudentId] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [allStudents, setAllStudents] = useState<StudentOption[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [addingMember, setAddingMember] = useState(false);

  const fetchAllData = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setFetchError(null);
      try {
        const [ekskulRes, enrollmentRes, predikatRes] = await Promise.all([
          fetch(
            `/api/extracurriculars?includeArchived=${includeArchived ? "true" : "false"}`
          ),
          fetch("/api/extracurriculars/enrollments"),
          fetch("/api/academic/predikat"),
        ]);

        if (!ekskulRes.ok) {
          const err = await ekskulRes.json().catch(() => null);
          throw new Error(err?.error || "Gagal memuat daftar ekstrakurikuler");
        }
        const ekskulData = await ekskulRes.json();
        const loadedEkskuls: ExtracurricularItem[] = Array.isArray(
          ekskulData.extracurriculars
        )
          ? ekskulData.extracurriculars
          : [];
        setPeriode(ekskulData.periode || "");
        setEkskuls(loadedEkskuls);
        setAdvisors(
          Array.isArray(ekskulData.advisors) ? ekskulData.advisors : []
        );

        setGradingEkskulId((prev) => {
          if (prev && loadedEkskuls.some((e) => e.id === prev)) return prev;
          const firstActive = loadedEkskuls.find((e) => e.isActive);
          return firstActive?.id || loadedEkskuls[0]?.id || "";
        });

        if (enrollmentRes.ok) {
          const enrData = await enrollmentRes.json();
          const loadedEnrollments: ExtracurricularEnrollmentItem[] =
            Array.isArray(enrData.enrollments) ? enrData.enrollments : [];
          setEnrollments(loadedEnrollments);
          setGradeDrafts((prev) => {
            const next: Record<string, GradeDraft> = {};
            for (const row of loadedEnrollments) {
              if (row.status !== "Disetujui") continue;
              const existing = prev[row.id];
              if (existing?.dirty) {
                next[row.id] = existing;
              } else {
                next[row.id] = {
                  nilaiPredikat: row.nilaiPredikat || "",
                  nilaiAngka:
                    row.nilaiAngka !== null && row.nilaiAngka !== undefined
                      ? String(row.nilaiAngka)
                      : "",
                  keterangan: row.keterangan || "",
                  dirty: false,
                };
              }
            }
            return next;
          });
        }

        if (predikatRes.ok) {
          const pData = await predikatRes.json();
          if (pData?.thresholds) {
            setPredicateThresholds(pData.thresholds as PredicateThresholds);
          }
        }
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : "Gagal memuat data ekstrakurikuler";
        setFetchError(message);
        toast.error(message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [includeArchived]
  );

  useEffect(() => {
    fetchAllData(false);
  }, [fetchAllData]);

  // Statistik header
  const headerStats = useMemo(() => {
    const activeEkskuls = ekskuls.filter((e) => e.isActive);
    const totalPending = enrollments.filter(
      (e) => e.status === "Menunggu"
    ).length;
    const approvedRows = enrollments.filter((e) => e.status === "Disetujui");
    const gradedCount = approvedRows.filter(
      (e) => e.nilaiPredikat && e.nilaiPredikat.trim().length > 0
    ).length;
    return {
      activeCount: activeEkskuls.length,
      totalMembers: approvedRows.length,
      totalPending,
      gradedCount,
    };
  }, [ekskuls, enrollments]);

  // Filter daftar ekskul
  const filteredEkskuls = useMemo(() => {
    const q = searchEkskul.trim().toLowerCase();
    return ekskuls.filter((e) => {
      if (categoryFilter !== "all" && e.kategori !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        e.nama.toLowerCase().includes(q) ||
        e.kategori.toLowerCase().includes(q) ||
        (e.pembinaNama || "").toLowerCase().includes(q) ||
        (e.jadwal || "").toLowerCase().includes(q) ||
        (e.lokasi || "").toLowerCase().includes(q)
      );
    });
  }, [ekskuls, searchEkskul, categoryFilter]);

  // Filter pendaftar & anggota
  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return enrollments.filter((row) => {
      if (
        memberEkskulFilter !== "all" &&
        row.extracurricularId !== memberEkskulFilter
      ) {
        return false;
      }
      if (memberStatusFilter !== "all" && row.status !== memberStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.studentName.toLowerCase().includes(q) ||
        row.studentNis.toLowerCase().includes(q) ||
        row.studentKelas.toLowerCase().includes(q) ||
        row.extracurricularNama.toLowerCase().includes(q)
      );
    });
  }, [enrollments, memberEkskulFilter, memberStatusFilter, memberSearch]);

  // Baris anggota aktif di ekskul yang dipilih untuk input nilai
  const selectedGradingEkskul = useMemo(
    () => ekskuls.find((e) => e.id === gradingEkskulId) || null,
    [ekskuls, gradingEkskulId]
  );

  const gradingMembers = useMemo(() => {
    const q = gradingSearch.trim().toLowerCase();
    return enrollments
      .filter(
        (row) =>
          row.extracurricularId === gradingEkskulId &&
          row.status === "Disetujui"
      )
      .filter((row) => {
        if (!q) return true;
        return (
          row.studentName.toLowerCase().includes(q) ||
          row.studentNis.toLowerCase().includes(q) ||
          row.studentKelas.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.studentName.localeCompare(b.studentName));
  }, [enrollments, gradingEkskulId, gradingSearch]);

  const dirtyGradingCount = useMemo(() => {
    return gradingMembers.filter((m) => gradeDrafts[m.id]?.dirty).length;
  }, [gradingMembers, gradeDrafts]);

  // Buka dialog tambah master ekskul
  const openCreateDialog = () => {
    setEditingEkskul(null);
    setFormState(EMPTY_FORM);
    setFormOpen(true);
  };

  // Buka dialog ubah ekskul
  const openEditDialog = (item: ExtracurricularItem) => {
    setEditingEkskul(item);
    setFormState({
      nama: item.nama,
      kategori: item.kategori,
      deskripsi: item.deskripsi || "",
      jadwal: item.jadwal || "",
      lokasi: item.lokasi || "",
      pembinaUserId: item.pembinaUserId || "__none__",
      pembinaNama: item.pembinaNama || "",
      kuota: item.kuota ? String(item.kuota) : "",
      isOpenRegistration: item.isOpenRegistration,
      isActive: item.isActive,
    });
    setFormOpen(true);
  };

  const handleSaveEkskul = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingForm) return;
    if (!formState.nama.trim()) {
      toast.error("Nama ekstrakurikuler wajib diisi");
      return;
    }

    const parsedKuota =
      formState.kuota.trim() === "" ? null : Number(formState.kuota.trim());
    if (
      parsedKuota !== null &&
      (!Number.isInteger(parsedKuota) || parsedKuota < 1 || parsedKuota > 500)
    ) {
      toast.error("Kuota harus berupa bilangan bulat antara 1 sampai 500");
      return;
    }

    setSubmittingForm(true);
    try {
      const selectedAdvisor = advisors.find(
        (a) => a.userId === formState.pembinaUserId
      );
      const isEdit = Boolean(editingEkskul);
      const payload = canManageMaster
        ? {
            nama: formState.nama.trim(),
            kategori: formState.kategori,
            deskripsi: formState.deskripsi.trim() || null,
            jadwal: formState.jadwal.trim() || null,
            lokasi: formState.lokasi.trim() || null,
            pembinaUserId:
              formState.pembinaUserId === "__none__"
                ? null
                : formState.pembinaUserId,
            pembinaNama:
              formState.pembinaUserId === "__none__"
                ? formState.pembinaNama.trim() || null
                : selectedAdvisor?.namaLengkap || formState.pembinaNama || null,
            kuota: parsedKuota,
            isOpenRegistration: formState.isOpenRegistration,
            isActive: formState.isActive,
          }
        : {
            deskripsi: formState.deskripsi.trim() || null,
            jadwal: formState.jadwal.trim() || null,
            lokasi: formState.lokasi.trim() || null,
            isOpenRegistration: formState.isOpenRegistration,
          };

      const res = await fetch(
        isEdit
          ? `/api/extracurriculars/${editingEkskul!.id}`
          : "/api/extracurriculars",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Gagal menyimpan data ekstrakurikuler");
      }

      toast.success(
        json?.message ||
          (isEdit
            ? "Ekstrakurikuler berhasil diperbarui"
            : "Ekstrakurikuler berhasil ditambahkan")
      );
      setFormOpen(false);
      await fetchAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan ekstrakurikuler"
      );
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleToggleRegistration = async (item: ExtracurricularItem) => {
    if (!item.canManageThis) return;
    setActionBusyId(item.id);
    try {
      const res = await fetch(`/api/extracurriculars/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isOpenRegistration: !item.isOpenRegistration,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Gagal memperbarui status pendaftaran");
      }
      toast.success(
        !item.isOpenRegistration
          ? `Pendaftaran ${item.nama} dibuka kembali`
          : `Pendaftaran ${item.nama} ditutup sementara`
      );
      await fetchAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Gagal memperbarui status pendaftaran"
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDeleteEkskul = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/extracurriculars/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Gagal menghapus ekstrakurikuler");
      }
      toast.success(json?.message || "Ekstrakurikuler diperbarui");
      setDeleteTarget(null);
      await fetchAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menghapus ekstrakurikuler"
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleUpdateEnrollmentStatus = async (
    row: ExtracurricularEnrollmentItem,
    nextStatus: "Disetujui" | "Ditolak"
  ) => {
    setActionBusyId(row.id);
    try {
      const res = await fetch(`/api/extracurriculars/enrollments/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Gagal memperbarui status pendaftaran");
      }
      toast.success(
        nextStatus === "Disetujui"
          ? `${row.studentName} disetujui menjadi anggota ${row.extracurricularNama}`
          : `Pendaftaran ${row.studentName} ditolak`
      );
      await fetchAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal memperbarui status anggota"
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmRemoveEnrollment = async () => {
    if (!removeEnrollmentTarget || removingEnrollment) return;
    const row = removeEnrollmentTarget;
    setRemovingEnrollment(true);
    setActionBusyId(row.id);
    try {
      const res = await fetch(`/api/extracurriculars/enrollments/${row.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Gagal menghapus keanggotaan");
      }
      toast.success(json?.message || "Data keanggotaan berhasil dihapus");
      setRemoveEnrollmentTarget(null);
      await fetchAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menghapus keanggotaan"
      );
    } finally {
      setRemovingEnrollment(false);
      setActionBusyId(null);
    }
  };

  const openAddMemberDialog = async (defaultEkskulId?: string) => {
    const manageable = ekskuls.filter((e) => e.isActive && e.canManageThis);
    const chosenId =
      defaultEkskulId ||
      (memberEkskulFilter !== "all" ? memberEkskulFilter : "") ||
      manageable[0]?.id ||
      "";
    setAddMemberEkskulId(chosenId);
    setAddMemberStudentId("");
    setStudentSearch("");
    setAddMemberOpen(true);

    if (allStudents.length === 0) {
      setLoadingStudents(true);
      try {
        const res = await fetch("/api/students");
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : [];
          setAllStudents(
            list.filter((s: StudentOption) => s.status === "aktif")
          );
        }
      } catch {
        toast.error("Gagal memuat daftar siswa");
      } finally {
        setLoadingStudents(false);
      }
    }
  };

  const availableStudentsForAdd = useMemo(() => {
    const enrolledIds = new Set(
      enrollments
        .filter(
          (e) =>
            e.extracurricularId === addMemberEkskulId &&
            (e.status === "Disetujui" || e.status === "Menunggu")
        )
        .map((e) => e.studentId)
    );
    const q = studentSearch.trim().toLowerCase();
    return allStudents
      .filter((s) => !enrolledIds.has(s.id))
      .filter((s) => {
        if (!q) return true;
        return (
          s.namaLengkap.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.kelas.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.namaLengkap.localeCompare(b.namaLengkap));
  }, [allStudents, enrollments, addMemberEkskulId, studentSearch]);

  const handleAddMemberManual = async () => {
    if (!addMemberEkskulId || !addMemberStudentId || addingMember) return;
    setAddingMember(true);
    try {
      const res = await fetch("/api/extracurriculars/enrollments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          extracurricularId: addMemberEkskulId,
          studentId: addMemberStudentId,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Gagal menambahkan anggota");
      }
      toast.success(json?.message || "Anggota berhasil ditambahkan");
      setAddMemberOpen(false);
      await fetchAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menambahkan anggota"
      );
    } finally {
      setAddingMember(false);
    }
  };

  // Update draft nilai per siswa
  const updateGradeDraft = (
    enrollmentId: string,
    patch: Partial<GradeDraft>
  ) => {
    setGradeDrafts((prev) => {
      const current = prev[enrollmentId] || {
        nilaiPredikat: "",
        nilaiAngka: "",
        keterangan: "",
        dirty: false,
      };
      return {
        ...prev,
        [enrollmentId]: {
          ...current,
          ...patch,
          dirty: true,
        },
      };
    });
  };

  const handleNumericScoreChange = (
    enrollmentId: string,
    ekskulName: string,
    rawVal: string
  ) => {
    const cleaned = rawVal.replace(/[^\d]/g, "").slice(0, 3);
    if (cleaned === "") {
      updateGradeDraft(enrollmentId, { nilaiAngka: "" });
      return;
    }
    const num = Math.min(100, Number(cleaned));
    const autoPredikat = scoreToEkskulPredicate(num, predicateThresholds);
    const current = gradeDrafts[enrollmentId];
    const nextKeterangan =
      current && current.keterangan.trim()
        ? current.keterangan
        : getDefaultEkskulDescription(autoPredikat, ekskulName);

    updateGradeDraft(enrollmentId, {
      nilaiAngka: String(num),
      nilaiPredikat: autoPredikat,
      keterangan: nextKeterangan,
    });
  };

  const handleApplySuggestion = (
    enrollmentId: string,
    ekskulName: string,
    predikat: string
  ) => {
    const validPred = (
      EKSKUL_PREDICATES as readonly string[]
    ).includes(predikat)
      ? (predikat as EkskulPredicate)
      : "Baik";
    updateGradeDraft(enrollmentId, {
      nilaiPredikat: validPred,
      keterangan: getDefaultEkskulDescription(validPred, ekskulName),
    });
  };

  const handleDiscardGradingDrafts = () => {
    setGradeDrafts((prev) => {
      const next = { ...prev };
      for (const row of gradingMembers) {
        next[row.id] = {
          nilaiPredikat: row.nilaiPredikat || "",
          nilaiAngka:
            row.nilaiAngka !== null && row.nilaiAngka !== undefined
              ? String(row.nilaiAngka)
              : "",
          keterangan: row.keterangan || "",
          dirty: false,
        };
      }
      return next;
    });
    toast.info("Perubahan nilai yang belum disimpan telah dibatalkan");
  };

  const handleAutoFillEmptyDescriptions = () => {
    if (!selectedGradingEkskul) return;
    let filled = 0;
    setGradeDrafts((prev) => {
      const next = { ...prev };
      for (const row of gradingMembers) {
        const cur = prev[row.id] || {
          nilaiPredikat: row.nilaiPredikat || "",
          nilaiAngka:
            row.nilaiAngka !== null && row.nilaiAngka !== undefined
              ? String(row.nilaiAngka)
              : "",
          keterangan: row.keterangan || "",
          dirty: false,
        };
        if (cur.nilaiPredikat && !cur.keterangan.trim()) {
          next[row.id] = {
            ...cur,
            keterangan: getDefaultEkskulDescription(
              cur.nilaiPredikat,
              selectedGradingEkskul.nama
            ),
            dirty: true,
          };
          filled++;
        }
      }
      return next;
    });
    if (filled > 0) {
      toast.success(
        `Saran deskripsi otomatis diisi untuk ${filled} siswa. Jangan lupa klik Simpan Semua Nilai.`
      );
    } else {
      toast.info(
        "Semua siswa yang sudah memiliki predikat telah terisi deskripsinya."
      );
    }
  };

  const handleSaveAllGrades = async () => {
    if (!gradingEkskulId || savingGrades) return;
    const targets = gradingMembers.filter((m) => gradeDrafts[m.id]?.dirty);
    if (targets.length === 0) {
      toast.info("Belum ada perubahan nilai untuk disimpan");
      return;
    }

    setSavingGrades(true);
    try {
      const items = targets.map((m) => {
        const draft = gradeDrafts[m.id];
        const parsedAngka =
          draft.nilaiAngka.trim() === "" ? null : Number(draft.nilaiAngka);
        return {
          enrollmentId: m.id,
          nilaiPredikat: draft.nilaiPredikat || null,
          nilaiAngka:
            parsedAngka !== null && Number.isFinite(parsedAngka)
              ? parsedAngka
              : null,
          keterangan: draft.keterangan.trim() || null,
        };
      });

      const res = await fetch(
        "/api/extracurriculars/enrollments/batch-grades",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            extracurricularId: gradingEkskulId,
            periode: periode || undefined,
            grades: items,
          }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Gagal menyimpan nilai ekstrakurikuler");
      }

      toast.success(
        json?.message ||
          `${items.length} nilai ekstrakurikuler tersimpan dan langsung tersinkron ke E-Rapor`
      );
      setGradeDrafts((prev) => {
        const next = { ...prev };
        for (const m of targets) {
          if (next[m.id]) {
            next[m.id] = { ...next[m.id], dirty: false };
          }
        }
        return next;
      });
      await fetchAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan nilai"
      );
    } finally {
      setSavingGrades(false);
    }
  };

  const manageableEkskuls = useMemo(
    () => ekskuls.filter((e) => e.isActive && e.canManageThis),
    [ekskuls]
  );

  return (
    <>
      <ModulePageShell
        title={
          portal === "admin"
            ? "Manajemen Ekstrakurikuler"
            : "Ekstrakurikuler Binaan"
        }
        description={
          portal === "admin"
            ? `Kelola daftar ekstrakurikuler sekolah, persetujuan anggota, dan input nilai semester ${periode || "aktif"} yang terhubung langsung ke E-Rapor.`
            : `Kelola persetujuan pendaftar dan input nilai capaian ekstrakurikuler binaan Anda untuk semester ${periode || "aktif"}.`
        }
        icon={Award}
        theme="navy"
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fetchAllData(true)}
              disabled={refreshing}
              className="gap-1.5 cursor-pointer"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
              Muat Ulang
            </Button>
            {canManageMembers && manageableEkskuls.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openAddMemberDialog()}
                className="gap-1.5 cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Tambah Anggota
              </Button>
            )}
            {canManageMaster && (
              <Button
                type="button"
                size="sm"
                onClick={openCreateDialog}
                className="gap-1.5 bg-blue-600 hover:bg-blue-500 text-white border border-blue-400/25 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Ekskul
              </Button>
            )}
          </>
        }
        stats={[
          {
            label: "Ekskul Aktif",
            value: headerStats.activeCount,
            sublabel: periode ? `Semester ${periode}` : "Semester aktif",
            tone: "blue",
            onClick: () => setActiveTab("daftar"),
            active: activeTab === "daftar",
          },
          {
            label: "Menunggu Persetujuan",
            value: headerStats.totalPending,
            sublabel: "Permintaan pendaftaran baru",
            tone: headerStats.totalPending > 0 ? "amber" : "default",
            onClick: () => {
              setActiveTab("pendaftar");
              setMemberStatusFilter("Menunggu");
            },
            active:
              activeTab === "pendaftar" && memberStatusFilter === "Menunggu",
          },
          {
            label: "Progres Nilai E-Rapor",
            value: `${headerStats.gradedCount} dari ${headerStats.totalMembers}`,
            sublabel: "Anggota aktif sudah dinilai",
            tone: "emerald",
            onClick: () => setActiveTab("nilai"),
            active: activeTab === "nilai",
          },
        ]}
        tabs={[
          {
            key: "daftar",
            label: "Daftar Ekskul",
            badge: (
              <span className="rounded-full bg-slate-900/10 px-1.5 py-0.5 text-[10px] font-bold">
                {ekskuls.length}
              </span>
            ),
          },
          {
            key: "pendaftar",
            label: "Pendaftar dan Anggota",
            badge:
              headerStats.totalPending > 0 ? (
                <span className="rounded-full bg-amber-500 text-white px-1.5 py-0.5 text-[10px] font-bold">
                  {headerStats.totalPending}
                </span>
              ) : (
                <span className="rounded-full bg-slate-900/10 px-1.5 py-0.5 text-[10px] font-bold">
                  {enrollments.length}
                </span>
              ),
          },
          {
            key: "nilai",
            label: "Input Nilai Ekskul",
            badge:
              dirtyGradingCount > 0 ? (
                <span className="rounded-full bg-blue-600 text-white px-1.5 py-0.5 text-[10px] font-bold">
                  {dirtyGradingCount} belum disimpan
                </span>
              ) : undefined,
          },
        ]}
        activeTab={activeTab}
        onTabChange={(k) => setActiveTab(k as "daftar" | "pendaftar" | "nilai")}
        sheetClassName="p-5 sm:p-6"
      >
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin text-[#1e3a8a]" />
            <p className="text-xs font-medium">
              Memuat data ekstrakurikuler...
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
                  {fetchError}. Periksa koneksi atau muat ulang halaman untuk
                  mencoba kembali.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fetchAllData(false)}
              className="gap-1.5 border-rose-300 bg-white text-rose-700 hover:bg-rose-100 cursor-pointer self-start sm:self-auto shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Coba Muat Ulang
            </Button>
          </div>
        ) : (
          <>
            {/* TAB 1: DAFTAR EKSKUL */}
            {activeTab === "daftar" && (
              <div className="space-y-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex flex-1 flex-wrap items-center gap-2.5">
                    <div className="relative flex-1 min-w-[200px] sm:max-w-sm">
                      <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        aria-label="Cari ekstrakurikuler"
                        value={searchEkskul}
                        onChange={(e) => setSearchEkskul(e.target.value)}
                        placeholder="Cari nama ekskul, pembina, atau jadwal..."
                        className="pl-8 h-9 text-xs"
                      />
                    </div>
                    <Select
                      value={categoryFilter}
                      onValueChange={(v) => setCategoryFilter(v ?? "all")}
                    >
                      <SelectTrigger
                        aria-label="Filter kategori ekstrakurikuler"
                        className="w-full sm:w-[210px] h-9 text-xs"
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

                  {canManageMaster && (
                    <Button
                      type="button"
                      variant={includeArchived ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => setIncludeArchived((v) => !v)}
                      className="gap-1.5 text-xs h-9 cursor-pointer self-start md:self-auto"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {includeArchived
                        ? "Sembunyikan Arsip"
                        : "Tampilkan Arsip"}
                    </Button>
                  )}
                </div>

                {filteredEkskuls.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 py-14 px-6 text-center space-y-2.5">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 border border-slate-200 text-slate-400">
                      <Award className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800">
                      {ekskuls.length === 0
                        ? portal === "guru"
                          ? "Belum Ada Ekstrakurikuler yang Ditugaskan"
                          : "Belum Ada Data Ekstrakurikuler"
                        : "Tidak Ada Ekskul yang Sesuai Filter"}
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                      {ekskuls.length === 0 && portal === "guru"
                        ? "Hubungi Administrator Sekolah agar nama Anda ditugaskan sebagai pembina pada daftar ekstrakurikuler."
                        : "Gunakan tombol Tambah Ekskul atau sesuaikan kata kunci pencarian Anda."}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredEkskuls.map((item) => {
                      const kuotaText = item.kuota
                        ? `${item.jumlahAnggota} dari ${item.kuota} anggota`
                        : `${item.jumlahAnggota} anggota aktif`;
                      const isFull =
                        item.kuota !== null &&
                        item.kuota !== undefined &&
                        item.jumlahAnggota >= item.kuota;

                      return (
                        <div
                          key={item.id}
                          className={cn(
                            "rounded-2xl border bg-white p-5 flex flex-col justify-between gap-4 transition-all hover:shadow-sm",
                            item.isActive
                              ? "border-slate-200/90 hover:border-slate-300"
                              : "border-slate-200 bg-slate-50/70 opacity-80"
                          )}
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] font-medium bg-blue-50/70 text-blue-700 border-blue-200"
                                  >
                                    {item.kategori}
                                  </Badge>
                                  {!item.isActive ? (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] bg-slate-100 text-slate-600 border-slate-300"
                                    >
                                      Diarsipkan
                                    </Badge>
                                  ) : item.isOpenRegistration ? (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200"
                                    >
                                      Pendaftaran Dibuka
                                    </Badge>
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] bg-amber-50 text-amber-700 border-amber-200"
                                    >
                                      Pendaftaran Ditutup
                                    </Badge>
                                  )}
                                </div>
                                <h3 className="text-sm font-bold text-slate-900 truncate">
                                  {item.nama}
                                </h3>
                              </div>
                            </div>

                            {item.deskripsi && (
                              <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                                {item.deskripsi}
                              </p>
                            )}

                            <div className="space-y-1.5 pt-1 text-xs text-slate-600">
                              <div className="flex items-center gap-2">
                                <UserCheck className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">
                                  Pembina:{" "}
                                  <strong className="font-semibold text-slate-800">
                                    {item.pembinaNama || "Belum ditentukan"}
                                  </strong>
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
                            </div>

                            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                              <div className="rounded-xl bg-slate-50 px-2.5 py-2 text-center">
                                <p
                                  className={cn(
                                    "text-xs font-bold tabular-nums",
                                    isFull ? "text-rose-600" : "text-slate-900"
                                  )}
                                >
                                  {item.jumlahAnggota}
                                  {item.kuota ? ` dari ${item.kuota}` : ""}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  Anggota
                                </p>
                              </div>
                              <div className="rounded-xl bg-amber-50/70 px-2.5 py-2 text-center">
                                <p className="text-xs font-bold tabular-nums text-amber-700">
                                  {item.jumlahMenunggu}
                                </p>
                                <p className="text-[10px] text-amber-700/80">
                                  Menunggu
                                </p>
                              </div>
                              <div className="rounded-xl bg-emerald-50/70 px-2.5 py-2 text-center">
                                <p className="text-xs font-bold tabular-nums text-emerald-700">
                                  {item.jumlahDinilai}
                                </p>
                                <p className="text-[10px] text-emerald-700/80">
                                  Dinilai
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2.5 text-[11px] cursor-pointer"
                                onClick={() => {
                                  setMemberEkskulFilter(item.id);
                                  setMemberStatusFilter("all");
                                  setActiveTab("pendaftar");
                                }}
                                title={kuotaText}
                              >
                                <Users className="h-3 w-3 mr-1" />
                                Anggota
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2.5 text-[11px] cursor-pointer"
                                onClick={() => {
                                  setGradingEkskulId(item.id);
                                  setActiveTab("nilai");
                                }}
                              >
                                <BookMarked className="h-3 w-3 mr-1" />
                                Nilai
                              </Button>
                            </div>

                            {item.canManageThis && !isReadOnly && (
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={
                                    item.isOpenRegistration
                                      ? `Tutup pendaftaran ${item.nama}`
                                      : `Buka pendaftaran ${item.nama}`
                                  }
                                  className="h-8 w-8 text-slate-600 hover:text-slate-900 cursor-pointer"
                                  disabled={actionBusyId === item.id}
                                  onClick={() => handleToggleRegistration(item)}
                                  title={
                                    item.isOpenRegistration
                                      ? "Tutup pendaftaran siswa"
                                      : "Buka pendaftaran siswa"
                                  }
                                >
                                  {item.isOpenRegistration ? (
                                    <Lock className="h-3.5 w-3.5" />
                                  ) : (
                                    <Unlock className="h-3.5 w-3.5 text-emerald-600" />
                                  )}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Ubah data ${item.nama}`}
                                  className="h-8 w-8 text-slate-600 hover:text-blue-700 cursor-pointer"
                                  onClick={() => openEditDialog(item)}
                                  title="Ubah data ekstrakurikuler"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                {canManageMaster && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Hapus atau arsipkan ${item.nama}`}
                                    className="h-8 w-8 text-slate-600 hover:text-rose-700 cursor-pointer"
                                    onClick={() => setDeleteTarget(item)}
                                    title="Hapus atau arsipkan ekstrakurikuler"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: PENDAFTAR & ANGGOTA */}
            {activeTab === "pendaftar" && (
              <div className="space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-1 flex-wrap items-center gap-2.5">
                    <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                      <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        aria-label="Cari pendaftar atau anggota siswa"
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        placeholder="Cari nama siswa, NIS, atau kelas..."
                        className="pl-8 h-9 text-xs"
                      />
                    </div>
                    <Select
                      value={memberEkskulFilter}
                      onValueChange={(v) => setMemberEkskulFilter(v ?? "all")}
                    >
                      <SelectTrigger
                        aria-label="Filter ekstrakurikuler"
                        className="w-full sm:w-[210px] h-9 text-xs"
                      >
                        <SelectValue placeholder="Semua Ekskul" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Semua Ekskul</SelectItem>
                        {ekskuls.map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.nama}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div
                      role="group"
                      aria-label="Filter status pendaftaran"
                      className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
                    >
                      {(
                        [
                          { key: "all", label: "Semua" },
                          { key: "Menunggu", label: "Menunggu" },
                          { key: "Disetujui", label: "Disetujui" },
                          { key: "Ditolak", label: "Ditolak" },
                        ] as const
                      ).map((st) => {
                        const active = memberStatusFilter === st.key;
                        return (
                          <button
                            key={st.key}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setMemberStatusFilter(st.key)}
                            className={cn(
                              "px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer",
                              active
                                ? "bg-white text-slate-900 shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            )}
                          >
                            {st.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {canManageMembers && manageableEkskuls.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openAddMemberDialog()}
                      className="gap-1.5 bg-[#1e3a8a] hover:bg-[#1e3a8a]/90 text-white h-9 text-xs cursor-pointer self-start lg:self-auto"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Tambah Anggota Manual
                    </Button>
                  )}
                </div>

                {filteredMembers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 py-14 px-6 text-center space-y-2">
                    <Users className="h-7 w-7 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800">
                      Belum Ada Data Pendaftar atau Anggota
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Siswa dapat mendaftar sendiri melalui Portal Siswa, atau
                      Anda dapat menambahkan anggota secara langsung.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-slate-50/80">
                          <TableHead className="text-xs font-semibold">
                            Siswa
                          </TableHead>
                          <TableHead className="text-xs font-semibold">
                            Kelas
                          </TableHead>
                          <TableHead className="text-xs font-semibold">
                            Ekstrakurikuler
                          </TableHead>
                          <TableHead className="text-xs font-semibold">
                            Status
                          </TableHead>
                          <TableHead className="text-xs font-semibold">
                            Nilai Rapor
                          </TableHead>
                          {!isReadOnly && (
                            <TableHead className="text-xs font-semibold text-right">
                              Aksi
                            </TableHead>
                          )}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredMembers.map((row) => {
                          const ekskulObj = ekskuls.find(
                            (e) => e.id === row.extracurricularId
                          );
                          const canManageRow = Boolean(
                            ekskulObj?.canManageThis && !isReadOnly
                          );
                          const busy = actionBusyId === row.id;

                          return (
                            <TableRow
                              key={row.id}
                              className={cn(
                                row.status === "Menunggu" && "bg-amber-50/35"
                              )}
                            >
                              <TableCell>
                                <div>
                                  <p className="text-xs font-semibold text-slate-900">
                                    {row.studentName}
                                  </p>
                                  <p className="text-[11px] text-slate-500 font-mono">
                                    NIS {row.studentNis}
                                  </p>
                                </div>
                              </TableCell>
                              <TableCell className="text-xs text-slate-700 font-medium">
                                {row.studentKelas}
                              </TableCell>
                              <TableCell className="text-xs font-semibold text-slate-800">
                                {row.extracurricularNama}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[11px] font-semibold",
                                    getStatusBadgeClass(row.status)
                                  )}
                                >
                                  {row.status}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                {row.nilaiPredikat ? (
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      "text-[11px] font-semibold",
                                      getPredicateBadgeClass(row.nilaiPredikat)
                                    )}
                                  >
                                    {row.nilaiPredikat}
                                    {row.nilaiAngka !== null
                                      ? ` (${row.nilaiAngka})`
                                      : ""}
                                  </Badge>
                                ) : (
                                  <span className="text-[11px] text-slate-500">
                                    Belum dinilai
                                  </span>
                                )}
                              </TableCell>
                              {!isReadOnly && (
                                <TableCell className="text-right">
                                  {canManageRow ? (
                                    <div className="inline-flex items-center justify-end gap-1.5">
                                      {row.status === "Menunggu" && (
                                        <>
                                          <Button
                                            type="button"
                                            size="sm"
                                            disabled={busy}
                                            onClick={() =>
                                              handleUpdateEnrollmentStatus(
                                                row,
                                                "Disetujui"
                                              )
                                            }
                                            className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-500 text-white gap-1 cursor-pointer"
                                          >
                                            <CheckCircle2 className="h-3 w-3" />
                                            Setujui
                                          </Button>
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={busy}
                                            onClick={() =>
                                              handleUpdateEnrollmentStatus(
                                                row,
                                                "Ditolak"
                                              )
                                            }
                                            className="h-7 px-2.5 text-[11px] text-rose-700 border-rose-200 hover:bg-rose-50 gap-1 cursor-pointer"
                                          >
                                            <XCircle className="h-3 w-3" />
                                            Tolak
                                          </Button>
                                        </>
                                      )}
                                      {row.status === "Ditolak" && (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          disabled={busy}
                                          onClick={() =>
                                            handleUpdateEnrollmentStatus(
                                              row,
                                              "Disetujui"
                                            )
                                          }
                                          className="h-7 px-2.5 text-[11px] text-emerald-700 border-emerald-200 hover:bg-emerald-50 gap-1 cursor-pointer"
                                        >
                                          <CheckCircle2 className="h-3 w-3" />
                                          Setujui Ulang
                                        </Button>
                                      )}
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`Hapus keanggotaan ${row.studentName} dari ${row.extracurricularNama}`}
                                        disabled={busy}
                                        onClick={() =>
                                          setRemoveEnrollmentTarget(row)
                                        }
                                        className="h-8 w-8 text-slate-500 hover:text-rose-600 cursor-pointer"
                                        title="Hapus keanggotaan siswa"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    </div>
                                  ) : (
                                    <span className="text-[11px] text-slate-500">
                                      Hanya lihat
                                    </span>
                                  )}
                                </TableCell>
                              )}
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}

                {selectedGradingEkskul?.canManageThis &&
                  !isReadOnly &&
                  dirtyGradingCount > 0 && (
                    <div className="sticky bottom-3 z-20 rounded-xl border border-blue-200 bg-[#0d1e38] text-white px-4 py-3 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs font-medium">
                        Ada{" "}
                        <strong className="font-bold text-amber-300">
                          {dirtyGradingCount} perubahan nilai
                        </strong>{" "}
                        pada {selectedGradingEkskul.nama} yang belum disimpan ke
                        E-Rapor.
                      </p>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={savingGrades}
                          onClick={handleDiscardGradingDrafts}
                          className="h-8 text-xs text-slate-200 hover:text-white hover:bg-white/10 cursor-pointer"
                        >
                          Batalkan
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={savingGrades}
                          onClick={handleSaveAllGrades}
                          className="h-8 text-xs bg-blue-600 hover:bg-blue-500 text-white gap-1.5 cursor-pointer"
                        >
                          {savingGrades ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          Simpan Semua Nilai ({dirtyGradingCount})
                        </Button>
                      </div>
                    </div>
                  )}
              </div>
            )}

            {/* TAB 3: INPUT NILAI EKSKUL */}
            {activeTab === "nilai" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-blue-900">
                  <div className="flex items-start gap-2.5">
                    <BookMarked className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Sinkronisasi Otomatis ke E-Rapor dan Cetak PDF
                      </p>
                      <p className="text-[11px] text-blue-800/85 mt-0.5 leading-relaxed">
                        Nilai predikat dan keterangan yang disimpan di sini akan
                        langsung muncul di tabel Ekstrakurikuler E-Rapor siswa
                        tanpa perlu diketik ulang oleh Wali Kelas. Nilai angka
                        bersifat opsional dan terkonversi otomatis mengikuti
                        batas predikat sekolah (A minimal{" "}
                        {predicateThresholds.minA}, B minimal{" "}
                        {predicateThresholds.minB}, C minimal{" "}
                        {predicateThresholds.minC}).
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex flex-1 flex-wrap items-center gap-2.5">
                    <Select
                      value={gradingEkskulId}
                      onValueChange={(v) => setGradingEkskulId(v ?? "")}
                    >
                      <SelectTrigger
                        aria-label="Pilih ekstrakurikuler untuk penilaian"
                        className="w-full sm:w-[240px] h-9 text-xs font-semibold"
                      >
                        <SelectValue placeholder="Pilih Ekstrakurikuler" />
                      </SelectTrigger>
                      <SelectContent>
                        {ekskuls.map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.nama} ({e.jumlahAnggota} anggota)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                      <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        aria-label="Cari anggota ekskul yang dinilai"
                        value={gradingSearch}
                        onChange={(e) => setGradingSearch(e.target.value)}
                        placeholder="Cari anggota berdasarkan nama atau NIS..."
                        className="pl-8 h-9 text-xs"
                      />
                    </div>
                  </div>

                  {selectedGradingEkskul?.canManageThis && !isReadOnly && (
                    <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
                      {gradingMembers.length > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleAutoFillEmptyDescriptions}
                          className="gap-1.5 h-9 text-xs cursor-pointer"
                        >
                          <FileText className="h-3.5 w-3.5 text-blue-600" />
                          Isi Deskripsi Kosong
                        </Button>
                      )}
                      {dirtyGradingCount > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={savingGrades}
                          onClick={handleDiscardGradingDrafts}
                          className="h-9 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Batalkan
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleSaveAllGrades}
                        disabled={savingGrades || dirtyGradingCount === 0}
                        className="gap-1.5 bg-[#1e3a8a] hover:bg-[#1e3a8a]/90 text-white h-9 text-xs cursor-pointer"
                      >
                        {savingGrades ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        Simpan Semua Nilai
                        {dirtyGradingCount > 0 ? ` (${dirtyGradingCount})` : ""}
                      </Button>
                    </div>
                  )}
                </div>

                {!selectedGradingEkskul ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 py-14 px-6 text-center space-y-2">
                    <AlertCircle className="h-7 w-7 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800">
                      Pilih Ekstrakurikuler Terlebih Dahulu
                    </p>
                    <p className="text-xs text-slate-500">
                      Pilih kegiatan ekstrakurikuler di atas untuk mulai mengisi
                      nilai anggota aktif.
                    </p>
                  </div>
                ) : gradingMembers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 py-14 px-6 text-center space-y-2">
                    <Users className="h-7 w-7 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800">
                      Belum Ada Anggota Aktif di {selectedGradingEkskul.nama}
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Setujui pendaftar pada tab Pendaftar dan Anggota atau
                      tambahkan anggota secara manual agar dapat diberi nilai.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-slate-50/80">
                          <TableHead className="text-xs font-semibold w-[220px]">
                            Siswa
                          </TableHead>
                          <TableHead className="text-xs font-semibold w-[110px]">
                            Nilai Angka
                          </TableHead>
                          <TableHead className="text-xs font-semibold w-[170px]">
                            Predikat Rapor
                          </TableHead>
                          <TableHead className="text-xs font-semibold">
                            Deskripsi Capaian E-Rapor
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {gradingMembers.map((row) => {
                          const draft = gradeDrafts[row.id] || {
                            nilaiPredikat: row.nilaiPredikat || "",
                            nilaiAngka:
                              row.nilaiAngka !== null
                                ? String(row.nilaiAngka)
                                : "",
                            keterangan: row.keterangan || "",
                            dirty: false,
                          };
                          const canEditRow =
                            selectedGradingEkskul.canManageThis && !isReadOnly;

                          return (
                            <TableRow
                              key={row.id}
                              className={cn(
                                draft.dirty && "bg-blue-50/40"
                              )}
                            >
                              <TableCell className="align-top pt-3.5">
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-1.5">
                                    <p className="text-xs font-semibold text-slate-900">
                                      {row.studentName}
                                    </p>
                                    {draft.dirty && (
                                      <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500">
                                    Kelas {row.studentKelas}
                                  </p>
                                  <p className="text-[11px] text-slate-500 font-mono">
                                    NIS {row.studentNis}
                                  </p>
                                </div>
                              </TableCell>
                              <TableCell className="align-top pt-3">
                                <Input
                                  aria-label={`Nilai angka ${row.studentName}`}
                                  type="text"
                                  inputMode="numeric"
                                  value={draft.nilaiAngka}
                                  disabled={!canEditRow}
                                  onChange={(e) =>
                                    handleNumericScoreChange(
                                      row.id,
                                      selectedGradingEkskul.nama,
                                      e.target.value
                                    )
                                  }
                                  placeholder="Opsional"
                                  className="h-8 text-xs font-mono tabular-nums text-center w-24"
                                />
                                <p className="text-[10px] text-slate-500 mt-1">
                                  Rentang 0 sampai 100
                                </p>
                              </TableCell>
                              <TableCell className="align-top pt-3">
                                <Select
                                  value={draft.nilaiPredikat || "__empty__"}
                                  disabled={!canEditRow}
                                  onValueChange={(v) => {
                                    const nextPred =
                                      !v || v === "__empty__" ? "" : v;
                                    updateGradeDraft(row.id, {
                                      nilaiPredikat: nextPred,
                                    });
                                  }}
                                >
                                  <SelectTrigger
                                    aria-label={`Predikat rapor ${row.studentName}`}
                                    className="h-8 text-xs w-[155px]"
                                  >
                                    <SelectValue placeholder="Pilih predikat" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__empty__">
                                      Belum dinilai
                                    </SelectItem>
                                    {EKSKUL_PREDICATES.map((opt) => (
                                      <SelectItem key={opt} value={opt}>
                                        {opt}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </TableCell>
                              <TableCell className="align-top pt-3">
                                <div className="space-y-1.5">
                                  <Textarea
                                    aria-label={`Deskripsi capaian E-Rapor ${row.studentName}`}
                                    rows={2}
                                    value={draft.keterangan}
                                    disabled={!canEditRow}
                                    onChange={(e) =>
                                      updateGradeDraft(row.id, {
                                        keterangan: e.target.value,
                                      })
                                    }
                                    placeholder="Tuliskan catatan keaktifan, prestasi, dan perkembangan siswa selama mengikuti ekskul..."
                                    className="text-xs min-h-[58px] resize-y"
                                  />
                                  {canEditRow && (
                                    <div className="flex items-center justify-between gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleApplySuggestion(
                                            row.id,
                                            selectedGradingEkskul.nama,
                                            draft.nilaiPredikat || "Baik"
                                          )
                                        }
                                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                                      >
                                        <FileText className="h-3 w-3" />
                                        Isi Saran Deskripsi Otomatis
                                      </button>
                                      {row.dinilaiOleh && !draft.dirty && (
                                        <span className="text-[10px] text-slate-500">
                                          Dinilai oleh {row.dinilaiOleh}
                                        </span>
                                      )}
                                    </div>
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

                {selectedGradingEkskul?.canManageThis &&
                  !isReadOnly &&
                  dirtyGradingCount > 0 && (
                    <div className="sticky bottom-3 z-20 rounded-xl border border-blue-200 bg-[#0d1e38] text-white px-4 py-3 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs font-medium">
                        Ada{" "}
                        <strong className="font-bold text-amber-300">
                          {dirtyGradingCount} perubahan nilai
                        </strong>{" "}
                        pada {selectedGradingEkskul.nama} yang belum disimpan ke
                        E-Rapor.
                      </p>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={savingGrades}
                          onClick={handleDiscardGradingDrafts}
                          className="h-8 text-xs text-slate-200 hover:text-white hover:bg-white/10 cursor-pointer"
                        >
                          Batalkan
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={savingGrades}
                          onClick={handleSaveAllGrades}
                          className="h-8 text-xs bg-blue-600 hover:bg-blue-500 text-white gap-1.5 cursor-pointer"
                        >
                          {savingGrades ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          Simpan Semua Nilai ({dirtyGradingCount})
                        </Button>
                      </div>
                    </div>
                  )}
              </div>
            )}
          </>
        )}
      </ModulePageShell>

      {/* DIALOG TAMBAH & UBAH MASTER EKSKUL */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {editingEkskul
                ? `Ubah Ekstrakurikuler ${editingEkskul.nama}`
                : "Tambah Ekstrakurikuler Baru"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {canManageMaster
                ? "Atur profil kegiatan, pembina, jadwal, dan kuota pendaftaran ekstrakurikuler."
                : "Perbarui jadwal, lokasi, deskripsi, dan status pendaftaran kegiatan binaan Anda."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEkskul} className="space-y-4 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="ekskul-nama" className="text-xs font-semibold">
                  Nama Ekstrakurikuler
                </Label>
                <Input
                  id="ekskul-nama"
                  value={formState.nama}
                  disabled={!canManageMaster}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, nama: e.target.value }))
                  }
                  placeholder="Contoh: Pramuka, Aeromodelling, Paskibra"
                  className="text-xs h-9"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Kategori</Label>
                <Select
                  value={formState.kategori}
                  disabled={!canManageMaster}
                  onValueChange={(v) =>
                    setFormState((s) => ({
                      ...s,
                      kategori: v ?? EXTRACURRICULAR_CATEGORIES[0],
                    }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXTRACURRICULAR_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ekskul-kuota" className="text-xs font-semibold">
                  Kuota Anggota (Opsional)
                </Label>
                <Input
                  id="ekskul-kuota"
                  type="number"
                  min={1}
                  max={500}
                  value={formState.kuota}
                  disabled={!canManageMaster}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, kuota: e.target.value }))
                  }
                  placeholder="Kosongkan bila tanpa batas"
                  className="text-xs h-9"
                />
              </div>

              {canManageMaster && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-semibold">
                    Pembina Ekstrakurikuler
                  </Label>
                  <Select
                    value={formState.pembinaUserId}
                    onValueChange={(v) => {
                      const val = v ?? "__none__";
                      const found = advisors.find((a) => a.userId === val);
                      setFormState((s) => ({
                        ...s,
                        pembinaUserId: val,
                        pembinaNama: found ? found.namaLengkap : "",
                      }));
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Pilih guru pembina" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">
                        Belum ditentukan
                      </SelectItem>
                      {advisors.map((adv) => (
                        <SelectItem key={adv.userId} value={adv.userId}>
                          {adv.namaLengkap} ({adv.nip})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label
                  htmlFor="ekskul-jadwal"
                  className="text-xs font-semibold"
                >
                  Jadwal Latihan
                </Label>
                <Input
                  id="ekskul-jadwal"
                  value={formState.jadwal}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, jadwal: e.target.value }))
                  }
                  placeholder="Contoh: Jumat pukul 14.30 sampai 16.30"
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="ekskul-lokasi"
                  className="text-xs font-semibold"
                >
                  Lokasi Kegiatan
                </Label>
                <Input
                  id="ekskul-lokasi"
                  value={formState.lokasi}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, lokasi: e.target.value }))
                  }
                  placeholder="Contoh: Lapangan Utama atau Hanggar"
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label
                  htmlFor="ekskul-deskripsi"
                  className="text-xs font-semibold"
                >
                  Deskripsi Singkat
                </Label>
                <Textarea
                  id="ekskul-deskripsi"
                  rows={3}
                  value={formState.deskripsi}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, deskripsi: e.target.value }))
                  }
                  placeholder="Jelaskan fokus kegiatan, keterampilan yang dipelajari, dan manfaat bagi siswa..."
                  className="text-xs"
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.isOpenRegistration}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        isOpenRegistration: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300"
                  />
                  Buka pendaftaran mandiri bagi siswa
                </label>

                {canManageMaster && editingEkskul && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formState.isActive}
                      onChange={(e) =>
                        setFormState((s) => ({
                          ...s,
                          isActive: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300"
                    />
                    Status Ekskul Aktif
                  </label>
                )}
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setFormOpen(false)}
                className="cursor-pointer"
              >
                Batal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submittingForm}
                className="bg-[#1e3a8a] hover:bg-[#1e3a8a]/90 text-white gap-1.5 cursor-pointer"
              >
                {submittingForm && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                {editingEkskul ? "Simpan Perubahan" : "Simpan Ekskul"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG KONFIRMASI HAPUS / ARSIP */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Hapus Ekstrakurikuler
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              Anda akan menghapus{" "}
              <strong className="text-slate-900">{deleteTarget?.nama}</strong>.
              Apabila ekstrakurikuler ini sudah memiliki riwayat keanggotaan
              atau nilai rapor, data akan diarsipkan secara aman agar riwayat
              nilai siswa tetap terjaga.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              className="cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleting}
              onClick={handleDeleteEkskul}
              className="gap-1.5 cursor-pointer"
            >
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Lanjutkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG KONFIRMASI HAPUS ANGGOTA */}
      <Dialog
        open={Boolean(removeEnrollmentTarget)}
        onOpenChange={(open) => !open && setRemoveEnrollmentTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Hapus Keanggotaan Siswa
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              Anda akan menghapus{" "}
              <strong className="text-slate-900">
                {removeEnrollmentTarget?.studentName}
              </strong>{" "}
              dari ekstrakurikuler{" "}
              <strong className="text-slate-900">
                {removeEnrollmentTarget?.extracurricularNama}
              </strong>
              .
              {removeEnrollmentTarget?.nilaiPredikat
                ? ` Siswa ini sudah memiliki nilai rapor (${removeEnrollmentTarget.nilaiPredikat}) yang akan ikut terhapus dari E-Rapor semester aktif.`
                : " Tindakan ini akan membatalkan keanggotaan siswa pada semester aktif."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRemoveEnrollmentTarget(null)}
              disabled={removingEnrollment}
              className="cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={removingEnrollment}
              onClick={handleConfirmRemoveEnrollment}
              className="gap-1.5 cursor-pointer"
            >
              {removingEnrollment && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              Hapus Keanggotaan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG TAMBAH ANGGOTA MANUAL */}
      <Dialog open={addMemberOpen} onOpenChange={setAddMemberOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Tambah Anggota Ekstrakurikuler
            </DialogTitle>
            <DialogDescription className="text-xs">
              Siswa yang ditambahkan langsung oleh Pembina atau Administrator
              akan otomatis berstatus Disetujui pada semester aktif.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-1">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Pilih Ekstrakurikuler
              </Label>
              <Select
                value={addMemberEkskulId}
                onValueChange={(v) => {
                  setAddMemberEkskulId(v ?? "");
                  setAddMemberStudentId("");
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Pilih ekstrakurikuler" />
                </SelectTrigger>
                <SelectContent>
                  {manageableEkskuls.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nama}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Cari Siswa</Label>
              <Input
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Ketik nama, NIS, atau kelas..."
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Daftar Siswa Tersedia ({availableStudentsForAdd.length})
              </Label>
              {loadingStudents ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memuat daftar siswa...
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {availableStudentsForAdd.length === 0 ? (
                    <p className="p-4 text-center text-xs text-slate-500">
                      Tidak ada siswa yang tersedia untuk ditambahkan.
                    </p>
                  ) : (
                    availableStudentsForAdd.slice(0, 60).map((s) => {
                      const selected = addMemberStudentId === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setAddMemberStudentId(s.id)}
                          className={cn(
                            "w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer",
                            selected
                              ? "bg-blue-50 text-[#1e3a8a]"
                              : "hover:bg-slate-50 text-slate-700"
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">
                              {s.namaLengkap}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              NIS {s.nis}, Kelas {s.kelas}
                            </p>
                          </div>
                          {selected && (
                            <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAddMemberOpen(false)}
              className="cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={
                !addMemberEkskulId || !addMemberStudentId || addingMember
              }
              onClick={handleAddMemberManual}
              className="bg-[#1e3a8a] hover:bg-[#1e3a8a]/90 text-white gap-1.5 cursor-pointer"
            >
              {addingMember && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              Tambahkan Anggota
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
