"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Image from "next/image";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Search,
  Plus,
  Printer,
  FileText,
  FileSignature,
  Home,
  ChevronDown,
  Trash2,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
  MapPin,
  BookOpen,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { QuickViolationModal } from "./quick-violation-modal";
import {
  ViolationIssueSpModal,
  ViolationStatementModal,
  ViolationRuleModal,
  ViolationThresholdModal,
  type ViolationSpFormValues,
  type StatementFormValues,
} from "./violation-modals";
import {
  WarningLetterPrintModal,
  WarningLetterData,
} from "./warning-letter-print-modal";
import { StatementLetterPrintModal } from "./statement-letter-print-modal";
import { HomeVisitModal } from "../counseling/home-visit-modal";
import { HomeVisitPrintModal } from "../counseling/home-visit-print-modal";
import {
  SANCTION_THRESHOLDS,
  validateSanctionThresholds,
  suggestNextWarningLetterNumber,
  parseWarningLetterMetadata,
  getStatementTypeLabel,
  type SanctionThresholds,
  type StatementLetterItem,
  type StatementLetterType,
  type WarningLetterMetadata,
} from "@/lib/violations";
import { getLocalIsoDate, type HomeVisitLetterItem } from "@/lib/counseling";
import { cn } from "@/lib/utils";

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

function formatShortDateId(dateStr: string): string {
  if (!dateStr) return "-";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getStampStyle(level: string): string {
  if (level === "sp3" || level === "sp2") {
    return "border-rose-800/85 text-rose-800 bg-rose-50/40";
  }
  if (level === "sp1") {
    return "border-orange-700/85 text-orange-800 bg-orange-50/40";
  }
  if (level === "pembinaan") {
    return "border-amber-700/85 text-amber-800 bg-amber-50/40";
  }
  if (level === "ringan") {
    return "border-sky-700/80 text-sky-800 bg-sky-50/40";
  }
  return "border-emerald-700/80 text-emerald-800 bg-emerald-50/40";
}

function getPointPillStyle(
  points: number,
  thresholds: SanctionThresholds = SANCTION_THRESHOLDS
): string {
  if (points === 0) {
    return "bg-emerald-100/90 text-emerald-800 border-emerald-200";
  }
  if (points < thresholds.PEMBINAAN_LISAN) {
    return "bg-sky-100/90 text-sky-800 border-sky-200";
  }
  if (points < thresholds.SP_1) {
    return "bg-amber-200/85 text-amber-900 border-amber-300";
  }
  if (points < thresholds.SP_2) {
    return "bg-amber-400/90 text-slate-950 border-amber-500/60";
  }
  return "bg-rose-700 text-white border-rose-800";
}

interface StudentSummaryItem {
  studentId: string;
  nis: string;
  namaLengkap: string;
  kelas: string;
  totalPoints: number;
  totalViolations: number;
  tier: {
    status: string;
    level: string;
    badgeColor: string;
    badgeBg: string;
    badgeBorder: string;
    recommendedSp: number | null;
  };
  latestLetter: {
    id: string;
    nomorSurat: string;
    tingkatSp: number;
    tanggalTerbit: string;
    totalPoinSaatSp: number;
    statusPanggilan: string;
  } | null;
}

interface ViolationItem {
  id: string;
  studentId: string;
  nis: string;
  namaSiswa: string;
  kelas: string;
  kodePelanggaran: string;
  namaPelanggaran: string;
  kategori: "Ringan" | "Sedang" | "Berat";
  poin: number;
  tanggal: string;
  lokasi?: string;
  keterangan?: string;
  reportedBy: string;
  status: "Tercatat" | "Diproses BK" | "Selesai Dibina";
  tindakLanjut?: string;
}

interface ViolationTypeItem {
  id: string;
  kode: string;
  namaPelanggaran: string;
  kategori: string;
  poinDefault: number;
  deskripsiSanksi?: string;
}

interface WarningLetterRow {
  id: string;
  studentId: string;
  namaSiswa: string;
  nis: string;
  kelas: string;
  nomorSurat: string;
  tingkatSp: number;
  totalPoinSaatSp: number;
  tanggalTerbit: string;
  diterbitkanOleh: string;
  penerbitRole?: string | null;
  statusPanggilan: string;
  catatanMediasi?: string;
  waliKelasNama?: string;
  meta?: WarningLetterMetadata;
  createdAt?: string | number;
}

type LetterArchiveFilter = "all" | "sp1" | "sp2" | "sp3" | "PEMBINAAN" | "DO";

type UnifiedLetterRow =
  | {
      kind: "sp";
      id: string;
      studentId: string;
      namaSiswa: string;
      nis: string;
      kelas: string;
      tanggal: string;
      sortKey: number;
      diterbitkanOleh: string;
      row: WarningLetterRow;
    }
  | {
      kind: "statement";
      id: string;
      studentId: string;
      namaSiswa: string;
      nis: string;
      kelas: string;
      tanggal: string;
      sortKey: number;
      diterbitkanOleh: string;
      row: StatementLetterItem;
    };

function resolveArchiveSortKey(
  createdAt?: string | number | null,
  fallbackDate?: string | null
): number {
  if (typeof createdAt === "number" && Number.isFinite(createdAt)) {
    return createdAt;
  }
  if (typeof createdAt === "string" && /^\d+$/.test(createdAt.trim())) {
    return Number(createdAt.trim());
  }
  const parsed = Date.parse(String(createdAt || fallbackDate || ""));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function createEmptySpForm(): ViolationSpFormValues {
  const today = getLocalIsoDate();
  return {
    tingkatSp: 1,
    nomorSurat: "",
    tanggalTerbit: today,
    jenisPelanggaran: "",
    tingkatPelanggaran: "ringan",
    tanggalSp1: "",
    tanggalSp2: "",
    tanggalEfektifKeluar: today,
    waliKelasNama: "",
    catatanMediasi: "",
  };
}

function createEmptyStatementForm(activeAcademicYear = "2025/2026"): StatementFormValues {
  return {
    studentId: "",
    jenisPernyataan: "PEMBINAAN",
    tanggalSurat: getLocalIsoDate(),
    tempatTanggalLahir: "",
    tahunPelajaran: activeAcademicYear,
    waliKelasNama: "",
    catatan: "",
  };
}

interface ViolationManagementViewProps {
  portal: "guru" | "admin";
}

type BookTabKey = "students" | "logs" | "letters" | "rules";

const BOOK_TABS: Array<{
  key: BookTabKey;
  label: string;
}> = [
  { key: "students", label: "Rekap Siswa" },
  { key: "logs", label: "Riwayat" },
  { key: "letters", label: "Arsip Surat" },
  { key: "rules", label: "Aturan" },
];

export function ViolationManagementView({ portal }: ViolationManagementViewProps) {
  const { access } = useModuleAccess();
  const canManageViolations = access.canManageViolations;
  const canManageViolationTypes = access.canManageViolationTypes;
  const [activeTab, setActiveTab] = useState<BookTabKey>("students");
  const [selectedClass, setSelectedClass] = useState("all");
  const [pointSegment, setPointSegment] = useState<"all" | "berpoin" | "sp">("all");
  const [letterTypeFilter, setLetterTypeFilter] = useState<LetterArchiveFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Data states
  const [studentsSummary, setStudentsSummary] = useState<StudentSummaryItem[]>([]);
  const [violationsList, setViolationsList] = useState<ViolationItem[]>([]);
  const [violationTypesList, setViolationTypesList] = useState<ViolationTypeItem[]>([]);
  const [warningLettersList, setWarningLettersList] = useState<WarningLetterRow[]>([]);
  const [statementsList, setStatementsList] = useState<StatementLetterItem[]>([]);
  const [activeAcademicYear, setActiveAcademicYear] = useState<string>("2025/2026");
  const [classesList, setClassesList] = useState<string[]>(["X-A", "X-B", "XI-A"]);
  const [thresholds, setThresholds] = useState<SanctionThresholds>(SANCTION_THRESHOLDS);
  const [canManageThresholds, setCanManageThresholds] = useState(false);

  // Threshold settings modal (Admin only)
  const [thresholdModalOpen, setThresholdModalOpen] = useState(false);
  const [thresholdForm, setThresholdForm] = useState({
    PEMBINAAN_LISAN: String(SANCTION_THRESHOLDS.PEMBINAAN_LISAN),
    SP_1: String(SANCTION_THRESHOLDS.SP_1),
    SP_2: String(SANCTION_THRESHOLDS.SP_2),
    SP_3: String(SANCTION_THRESHOLDS.SP_3),
  });
  const [savingThresholds, setSavingThresholds] = useState(false);

  // Modal states
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [preselectedStudentId, setPreselectedStudentId] = useState<string | undefined>();
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [currentPrintLetter, setCurrentPrintLetter] = useState<WarningLetterData | null>(null);
  const [statementPrintModalOpen, setStatementPrintModalOpen] = useState(false);
  const [currentPrintStatement, setCurrentPrintStatement] =
    useState<StatementLetterItem | null>(null);

  // Home Visit shortcut modal states
  const [homeVisitModalOpen, setHomeVisitModalOpen] = useState(false);
  const [homeVisitDefaultStudentId, setHomeVisitDefaultStudentId] = useState<
    string | undefined
  >();
  const [homeVisitPrintModalOpen, setHomeVisitPrintModalOpen] = useState(false);
  const [currentPrintHomeVisit, setCurrentPrintHomeVisit] =
    useState<HomeVisitLetterItem | null>(null);

  // Master Rule CRUD modal
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<Partial<ViolationTypeItem> | null>(null);
  const [rulePoinInput, setRulePoinInput] = useState<string>("10");
  const [ruleSubmitting, setRuleSubmitting] = useState(false);
  const [confirmDeleteRule, setConfirmDeleteRule] = useState<ViolationTypeItem | null>(null);
  const [deletingRule, setDeletingRule] = useState(false);

  // Header photo fallback state
  const [headerBgLoaded, setHeaderBgLoaded] = useState(true);

  // Issue SP modal (Hybrid Auto-Suggest + Editable)
  const [spModalOpen, setSpModalOpen] = useState(false);
  const [targetStudentForSp, setTargetStudentForSp] = useState<StudentSummaryItem | null>(null);
  const [spForm, setSpForm] = useState<ViolationSpFormValues>(createEmptySpForm);
  const [spNumberManuallyEdited, setSpNumberManuallyEdited] = useState(false);
  const [spSubmitting, setSpSubmitting] = useState(false);

  // Issue Statement Letter modal (Pembinaan dan DO)
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [statementForm, setStatementForm] = useState<StatementFormValues>(() =>
    createEmptyStatementForm("2025/2026")
  );
  const [statementSubmitting, setStatementSubmitting] = useState(false);

  // Delete confirmation states
  const [busyViolationId, setBusyViolationId] = useState<string | null>(null);
  const [confirmDeleteViolationId, setConfirmDeleteViolationId] = useState<string | null>(null);
  const [confirmDeleteLetter, setConfirmDeleteLetter] = useState<{
    kind: "sp" | "statement";
    id: string;
    label: string;
  } | null>(null);
  const [deletingLetter, setDeletingLetter] = useState(false);
  const [updatingSpStatusId, setUpdatingSpStatusId] = useState<string | null>(null);

  // Request sequence guard untuk mencegah race condition saat ganti filter kelas cepat
  const loadReqIdRef = useRef(0);

  // Fetch all initial data
  const loadData = useCallback(async () => {
    const reqId = ++loadReqIdRef.current;
    setLoading(true);
    try {
      const [
        resSummary,
        resViolations,
        resTypes,
        resLetters,
        resStatements,
        resClasses,
        resRoles,
        resAcademicYears,
      ] = await Promise.all([
        fetch(`/api/violations?mode=summary&kelas=${encodeURIComponent(selectedClass)}`, { cache: "no-store" }),
        fetch(`/api/violations?kelas=${encodeURIComponent(selectedClass)}`, { cache: "no-store" }),
        fetch("/api/violations/types", { cache: "no-store" }),
        fetch("/api/violations/warning-letters", { cache: "no-store" }),
        fetch("/api/violations/statements", { cache: "no-store" }),
        fetch("/api/classes", { cache: "no-store" }),
        fetch("/api/user/roles", { cache: "no-store" }),
        fetch("/api/system/academic-years", { cache: "no-store" }),
      ]);

      if (reqId !== loadReqIdRef.current) return;

      if (resSummary.ok) {
        const data = await resSummary.json();
        setStudentsSummary(data.students || []);
        if (data.thresholds) {
          setThresholds(data.thresholds);
        }
      }
      if (resViolations.ok) {
        const data = await resViolations.json();
        setViolationsList(data.violations || []);
      }
      if (resTypes.ok) {
        const data = await resTypes.json();
        setViolationTypesList(data.types || []);
      }
      if (resLetters.ok) {
        const data = await resLetters.json();
        setWarningLettersList(data.letters || []);
      }
      if (resStatements.ok) {
        const data = await resStatements.json();
        setStatementsList(data.statements || []);
      }
      if (resClasses.ok) {
        const clsData = await resClasses.json();
        if (Array.isArray(clsData)) {
          setClassesList(
            clsData
              .map((c: { namaKelas?: string; kelas?: string }) => c.namaKelas || c.kelas || "")
              .filter(Boolean)
          );
        }
      }
      if (resRoles.ok) {
        const roleData = await resRoles.json();
        const allRoles: string[] = Array.isArray(roleData.allRoles) ? roleData.allRoles : [];
        const isAdmin = allRoles.some(
          (r) => r.toUpperCase() === "SUPERADMIN" || r.toUpperCase() === "ADMIN"
        );
        setCanManageThresholds(portal === "admin" && isAdmin);
      }
      if (resAcademicYears.ok) {
        const yearsData = await resAcademicYears.json();
        if (Array.isArray(yearsData)) {
          const active = yearsData.find(
            (y: { isActive?: boolean; tahunAjaran?: string }) => y.isActive
          );
          if (active?.tahunAjaran) {
            setActiveAcademicYear(active.tahunAjaran);
          }
        }
      }
    } catch (err) {
      console.error("Failed to load violation data:", err);
    } finally {
      if (reqId === loadReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [selectedClass, portal]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Surat peringatan dan pernyataan tersaring mengikuti filter kelas aktif
  const filteredWarningLetters = useMemo(() => {
    if (selectedClass === "all") return warningLettersList;
    return warningLettersList.filter((l) => l.kelas === selectedClass);
  }, [warningLettersList, selectedClass]);

  const filteredStatements = useMemo(() => {
    if (selectedClass === "all") return statementsList;
    return statementsList.filter((s) => s.kelas === selectedClass);
  }, [statementsList, selectedClass]);

  const unifiedArchiveLetters = useMemo<UnifiedLetterRow[]>(() => {
    const spItems: UnifiedLetterRow[] = filteredWarningLetters.map((l) => ({
      kind: "sp",
      id: l.id,
      studentId: l.studentId,
      namaSiswa: l.namaSiswa,
      nis: l.nis,
      kelas: l.kelas,
      tanggal: l.tanggalTerbit,
      sortKey: resolveArchiveSortKey(l.createdAt, l.tanggalTerbit),
      diterbitkanOleh: l.diterbitkanOleh,
      row: l,
    }));

    const stmtItems: UnifiedLetterRow[] = filteredStatements.map((s) => ({
      kind: "statement",
      id: s.id,
      studentId: s.studentId,
      namaSiswa: s.namaSiswa,
      nis: s.nis,
      kelas: s.kelas,
      tanggal: s.tanggalSurat,
      sortKey: resolveArchiveSortKey(s.createdAt, s.tanggalSurat),
      diterbitkanOleh: s.diterbitkanOleh,
      row: s,
    }));

    return [...spItems, ...stmtItems]
      .filter((item) => {
        if (letterTypeFilter === "all") return true;
        if (letterTypeFilter === "sp1") {
          return item.kind === "sp" && item.row.tingkatSp === 1;
        }
        if (letterTypeFilter === "sp2") {
          return item.kind === "sp" && item.row.tingkatSp === 2;
        }
        if (letterTypeFilter === "sp3") {
          return item.kind === "sp" && item.row.tingkatSp === 3;
        }
        if (letterTypeFilter === "PEMBINAAN") {
          return item.kind === "statement" && item.row.jenisPernyataan === "PEMBINAAN";
        }
        if (letterTypeFilter === "DO") {
          return item.kind === "statement" && item.row.jenisPernyataan === "DO";
        }
        return true;
      })
      .sort((a, b) => b.sortKey - a.sortKey);
  }, [filteredWarningLetters, filteredStatements, letterTypeFilter]);

  // Saran nomor surat otomatis (Hybrid Auto-Suggest)
  const suggestedSpNumber = useMemo(
    () =>
      suggestNextWarningLetterNumber(
        warningLettersList,
        spForm.tingkatSp,
        spForm.tanggalTerbit
      ),
    [warningLettersList, spForm.tingkatSp, spForm.tanggalTerbit]
  );

  // KPI Calculations (100% sinkron dengan kelas terpilih & poin aktif)
  const stats = useMemo(() => {
    const totalCases = violationsList.filter((v) => v.status !== "Selesai Dibina").length;
    const studentsWithPoints = studentsSummary.filter((s) => s.totalPoints > 0).length;
    const studentsNeedIntervention = studentsSummary.filter(
      (s) => s.totalPoints >= thresholds.PEMBINAAN_LISAN
    ).length;
    const totalLettersCount = filteredWarningLetters.length + filteredStatements.length;

    return {
      totalCases,
      studentsWithPoints,
      studentsNeedIntervention,
      totalLettersCount,
    };
  }, [
    violationsList,
    studentsSummary,
    filteredWarningLetters,
    filteredStatements,
    thresholds,
  ]);

  // Filtered & Priority-Sorted Students (poin tertinggi di atas agar cepat terpantau)
  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return studentsSummary
      .filter((s) => {
        const matchesSearch =
          !q ||
          s.namaLengkap.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.kelas.toLowerCase().includes(q);
        const matchesSegment =
          pointSegment === "all" ||
          (pointSegment === "berpoin" && s.totalPoints > 0) ||
          (pointSegment === "sp" && s.totalPoints >= thresholds.PEMBINAAN_LISAN);
        return matchesSearch && matchesSegment;
      })
      .sort(
        (a, b) =>
          b.totalPoints - a.totalPoints ||
          a.namaLengkap.localeCompare(b.namaLengkap)
      );
  }, [studentsSummary, searchQuery, pointSegment, thresholds]);

  // Siswa aktif di halaman kanan buku saku
  const activeStudent = useMemo(() => {
    if (filteredStudents.length === 0) return null;
    if (selectedStudentId) {
      const found = filteredStudents.find((s) => s.studentId === selectedStudentId);
      if (found) return found;
    }
    return filteredStudents[0];
  }, [filteredStudents, selectedStudentId]);

  const activeStudentViolations = useMemo(() => {
    if (!activeStudent) return [];
    return violationsList.filter((v) => v.studentId === activeStudent.studentId);
  }, [violationsList, activeStudent]);

  const activeStudentLetter = useMemo(() => {
    if (!activeStudent) return null;
    if (activeStudent.latestLetter) {
      const exact = warningLettersList.find(
        (l) => l.id === activeStudent.latestLetter?.id
      );
      if (exact) return exact;
    }
    const studentLetters = warningLettersList
      .filter((l) => l.studentId === activeStudent.studentId)
      .sort((a, b) => b.tingkatSp - a.tingkatSp);
    return studentLetters[0] || null;
  }, [warningLettersList, activeStudent]);

  const activeStudentStatement = useMemo(() => {
    if (!activeStudent) return null;
    return (
      statementsList.find((s) => s.studentId === activeStudent.studentId) || null
    );
  }, [statementsList, activeStudent]);

  // Actions
  const handleOpenQuickModal = (studentId?: string) => {
    setPreselectedStudentId(studentId);
    setQuickModalOpen(true);
  };

  const handleOpenPrintPreview = (letter: WarningLetterRow) => {
    const allStudentViolations = violationsList.filter(
      (v) => v.studentId === letter.studentId
    );
    const activeOnly = allStudentViolations.filter(
      (v) => v.status !== "Selesai Dibina"
    );
    const selectedForLetter = (activeOnly.length > 0 ? activeOnly : allStudentViolations).slice(0, 5);

    setCurrentPrintLetter({
      id: letter.id,
      nomorSurat: letter.nomorSurat,
      tingkatSp: letter.tingkatSp,
      tanggalTerbit: letter.tanggalTerbit,
      totalPoinSaatSp: letter.totalPoinSaatSp,
      diterbitkanOleh: letter.diterbitkanOleh,
      penerbitRole: letter.penerbitRole,
      statusPanggilan: letter.statusPanggilan,
      catatanMediasi: letter.catatanMediasi,
      waliKelasNama: letter.waliKelasNama,
      meta: letter.meta || parseWarningLetterMetadata(letter.catatanMediasi),
      student: {
        id: letter.studentId,
        namaLengkap: letter.namaSiswa,
        nis: letter.nis,
        kelas: letter.kelas,
      },
      violationsList: selectedForLetter.map((v) => ({
        tanggal: v.tanggal,
        namaPelanggaran: v.namaPelanggaran,
        kategori: v.kategori,
        poin: v.poin,
        keterangan: v.keterangan,
      })),
    });
    setPrintModalOpen(true);
  };

  const handleOpenStatementPrintPreview = (stmt: StatementLetterItem) => {
    setCurrentPrintStatement(stmt);
    setStatementPrintModalOpen(true);
  };

  const buildSpFormForStudent = (
    student: StudentSummaryItem | null,
    tingkat: number,
    tanggalTerbit = getLocalIsoDate()
  ): ViolationSpFormValues => {
    const nextNumber = suggestNextWarningLetterNumber(
      warningLettersList,
      tingkat,
      tanggalTerbit
    );
    if (!student) {
      return {
        ...createEmptySpForm(),
        tingkatSp: tingkat,
        tanggalTerbit,
        nomorSurat: nextNumber,
        tanggalEfektifKeluar: tanggalTerbit,
      };
    }

    const studentViols = violationsList.filter(
      (v) => v.studentId === student.studentId
    );
    const activeViols = studentViols.filter((v) => v.status !== "Selesai Dibina");
    const chosenViols = activeViols.length > 0 ? activeViols : studentViols;

    const jenisPelanggaran = Array.from(
      new Set(chosenViols.map((v) => v.namaPelanggaran).filter(Boolean))
    )
      .slice(0, 3)
      .join(", ");

    let tingkatPelanggaran: "ringan" | "sedang" | "berat" =
      tingkat === 1 ? "ringan" : tingkat === 2 ? "sedang" : "berat";
    if (chosenViols.some((v) => v.kategori === "Berat")) {
      tingkatPelanggaran = "berat";
    } else if (chosenViols.some((v) => v.kategori === "Sedang")) {
      tingkatPelanggaran = "sedang";
    }

    const prevLetters = warningLettersList.filter(
      (l) => l.studentId === student.studentId
    );
    const prevSp1 = prevLetters.find((l) => l.tingkatSp === 1);
    const prevSp2 = prevLetters.find((l) => l.tingkatSp === 2);

    return {
      tingkatSp: tingkat,
      nomorSurat: nextNumber,
      tanggalTerbit,
      jenisPelanggaran,
      tingkatPelanggaran,
      tanggalSp1: prevSp1?.tanggalTerbit || "",
      tanggalSp2: prevSp2?.tanggalTerbit || "",
      tanggalEfektifKeluar: tanggalTerbit,
      waliKelasNama: "",
      catatanMediasi: "",
    };
  };

  const handleOpenSpIssueModal = (
    student: StudentSummaryItem | null,
    forcedTingkat?: number
  ) => {
    const tingkat = forcedTingkat ?? student?.tier.recommendedSp ?? 1;
    setTargetStudentForSp(student);
    setSpNumberManuallyEdited(false);
    setSpForm(buildSpFormForStudent(student, tingkat));
    setSpModalOpen(true);
  };

  const handleSelectStudentForSp = (studentId: string) => {
    const found = studentsSummary.find((s) => s.studentId === studentId) || null;
    setTargetStudentForSp(found);
    if (found) {
      setSpForm((prev) => {
        const prefilled = buildSpFormForStudent(
          found,
          prev.tingkatSp,
          prev.tanggalTerbit
        );
        return {
          ...prefilled,
          nomorSurat: spNumberManuallyEdited ? prev.nomorSurat : prefilled.nomorSurat,
        };
      });
    }
  };

  const handleSpTingkatChange = (nextTingkat: number) => {
    setSpForm((prev) => {
      const nextNum = spNumberManuallyEdited
        ? prev.nomorSurat
        : suggestNextWarningLetterNumber(
            warningLettersList,
            nextTingkat,
            prev.tanggalTerbit
          );
      return {
        ...prev,
        tingkatSp: nextTingkat,
        nomorSurat: nextNum,
        tingkatPelanggaran:
          nextTingkat === 1
            ? "ringan"
            : nextTingkat === 2
            ? "sedang"
            : "berat",
      };
    });
  };

  const handleSpTanggalChange = (nextDate: string) => {
    setSpForm((prev) => {
      const nextNum = spNumberManuallyEdited
        ? prev.nomorSurat
        : suggestNextWarningLetterNumber(
            warningLettersList,
            prev.tingkatSp,
            nextDate
          );
      const syncEfektif =
        !prev.tanggalEfektifKeluar ||
        prev.tanggalEfektifKeluar === prev.tanggalTerbit;
      return {
        ...prev,
        tanggalTerbit: nextDate,
        nomorSurat: nextNum,
        tanggalEfektifKeluar: syncEfektif
          ? nextDate
          : prev.tanggalEfektifKeluar,
      };
    });
  };

  const handleSpFormPatch = (patch: Partial<ViolationSpFormValues>) => {
    if (patch.nomorSurat !== undefined) {
      setSpNumberManuallyEdited(true);
    }
    setSpForm((prev) => ({ ...prev, ...patch }));
  };

  const handleResetSpSuggestedNumber = () => {
    setSpNumberManuallyEdited(false);
    setSpForm((prev) => ({ ...prev, nomorSurat: suggestedSpNumber }));
  };

  const handleIssueSpSubmit = async (
    e: React.FormEvent,
    openPrintAfter: boolean
  ) => {
    e.preventDefault();
    if (!targetStudentForSp) {
      toast.error("Silakan pilih siswa terlebih dahulu");
      return;
    }

    setSpSubmitting(true);
    try {
      const res = await fetch("/api/violations/warning-letters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: targetStudentForSp.studentId,
          tingkatSp: spForm.tingkatSp,
          tanggalTerbit: spForm.tanggalTerbit,
          nomorSuratCustom: spForm.nomorSurat.trim() || undefined,
          jenisPelanggaran: spForm.jenisPelanggaran.trim() || undefined,
          tingkatPelanggaran: spForm.tingkatPelanggaran,
          tanggalSp1: spForm.tingkatSp === 3 ? spForm.tanggalSp1 || undefined : undefined,
          tanggalSp2: spForm.tingkatSp === 3 ? spForm.tanggalSp2 || undefined : undefined,
          tanggalEfektifKeluar:
            spForm.tingkatSp === 3
              ? spForm.tanggalEfektifKeluar || spForm.tanggalTerbit
              : undefined,
          waliKelasNama: spForm.waliKelasNama.trim() || undefined,
          catatanMediasi: spForm.catatanMediasi.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Gagal menerbitkan surat peringatan");
      }

      setSpModalOpen(false);
      toast.success(`Surat Peringatan ${spForm.tingkatSp} berhasil diterbitkan`);

      if (openPrintAfter && data.letter) {
        const createdRow: WarningLetterRow = {
          id: data.letter.id,
          studentId: targetStudentForSp.studentId,
          namaSiswa: targetStudentForSp.namaLengkap,
          nis: targetStudentForSp.nis,
          kelas: targetStudentForSp.kelas,
          nomorSurat: data.letter.nomorSurat,
          tingkatSp: data.letter.tingkatSp,
          totalPoinSaatSp: data.letter.totalPoinSaatSp,
          tanggalTerbit: data.letter.tanggalTerbit,
          diterbitkanOleh: data.letter.diterbitkanOleh,
          penerbitRole: data.letter.penerbitRole,
          statusPanggilan: data.letter.statusPanggilan,
          catatanMediasi: data.letter.catatanMediasi,
          waliKelasNama: data.letter.waliKelasNama,
          meta: data.letter.meta,
        };
        handleOpenPrintPreview(createdRow);
      }

      await loadData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat menerbitkan SP"
      );
    } finally {
      setSpSubmitting(false);
    }
  };

  const handleOpenStatementModal = (
    studentId: string | undefined,
    jenis: StatementLetterType
  ) => {
    setStatementForm({
      ...createEmptyStatementForm(activeAcademicYear),
      studentId: studentId || "",
      jenisPernyataan: jenis,
    });
    setStatementModalOpen(true);
  };

  const handleStatementSubmit = async (
    e: React.FormEvent,
    openPrintAfter: boolean
  ) => {
    e.preventDefault();
    if (!statementForm.studentId) {
      toast.error("Silakan pilih siswa terlebih dahulu");
      return;
    }

    setStatementSubmitting(true);
    try {
      const res = await fetch("/api/violations/statements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: statementForm.studentId,
          jenisPernyataan: statementForm.jenisPernyataan,
          tanggalSurat: statementForm.tanggalSurat,
          tempatTanggalLahir: statementForm.tempatTanggalLahir.trim() || undefined,
          tahunPelajaran: statementForm.tahunPelajaran.trim() || activeAcademicYear,
          waliKelasNama: statementForm.waliKelasNama.trim() || undefined,
          catatan: statementForm.catatan.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Gagal menerbitkan surat pernyataan");
      }

      setStatementModalOpen(false);
      toast.success(
        statementForm.jenisPernyataan === "DO"
          ? "Surat Pernyataan Siap DO berhasil diterbitkan"
          : "Surat Pernyataan Pembinaan berhasil diterbitkan"
      );

      if (openPrintAfter && data.statement) {
        handleOpenStatementPrintPreview(data.statement as StatementLetterItem);
      }

      await loadData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat menerbitkan surat pernyataan"
      );
    } finally {
      setStatementSubmitting(false);
    }
  };

  const handleOpenHomeVisitShortcut = (studentId?: string) => {
    setHomeVisitDefaultStudentId(studentId);
    setHomeVisitModalOpen(true);
  };

  const handleUpdateWarningLetterStatus = async (
    letterId: string,
    statusPanggilan: "Menunggu Panggilan" | "Hadir" | "Tidak Hadir"
  ) => {
    if (updatingSpStatusId === letterId) return;
    setUpdatingSpStatusId(letterId);
    try {
      const res = await fetch("/api/violations/warning-letters", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: letterId, statusPanggilan }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Gagal memperbarui status panggilan SP");
      }
      toast.success(`Status panggilan diperbarui menjadi ${statusPanggilan}`);
      await loadData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Gagal memperbarui status panggilan SP"
      );
    } finally {
      setUpdatingSpStatusId(null);
    }
  };

  const executeDeleteArchiveLetter = async () => {
    if (!confirmDeleteLetter || deletingLetter) return;
    setDeletingLetter(true);
    try {
      const endpoint =
        confirmDeleteLetter.kind === "sp"
          ? `/api/violations/warning-letters?id=${encodeURIComponent(confirmDeleteLetter.id)}`
          : `/api/violations/statements?id=${encodeURIComponent(confirmDeleteLetter.id)}`;
      const res = await fetch(endpoint, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Gagal menghapus arsip surat");
      }
      toast.success("Arsip surat berhasil dihapus");
      setConfirmDeleteLetter(null);
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus arsip surat");
    } finally {
      setDeletingLetter(false);
    }
  };

  const handleUpdateViolationStatus = async (
    violationId: string,
    newStatus: "Tercatat" | "Diproses BK" | "Selesai Dibina"
  ) => {
    if (busyViolationId === violationId) return;
    setBusyViolationId(violationId);
    try {
      const res = await fetch(`/api/violations/${violationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        toast.success(
          newStatus === "Selesai Dibina"
            ? "Catatan ditandai selesai dan poin aktif otomatis berkurang"
            : "Catatan diaktifkan kembali ke akumulasi poin"
        );
        await loadData();
      } else {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || "Gagal memperbarui status catatan");
      }
    } catch (err) {
      console.error("Failed to update status:", err);
      toast.error("Gagal memperbarui status catatan");
    } finally {
      setBusyViolationId(null);
    }
  };

  const openThresholdModal = () => {
    setThresholdForm({
      PEMBINAAN_LISAN: String(thresholds.PEMBINAAN_LISAN),
      SP_1: String(thresholds.SP_1),
      SP_2: String(thresholds.SP_2),
      SP_3: String(thresholds.SP_3),
    });
    setThresholdModalOpen(true);
  };

  const handleSaveThresholds = async (resetToDefault = false) => {
    if (!resetToDefault) {
      const check = validateSanctionThresholds({
        PEMBINAAN_LISAN: Number(thresholdForm.PEMBINAAN_LISAN),
        SP_1: Number(thresholdForm.SP_1),
        SP_2: Number(thresholdForm.SP_2),
        SP_3: Number(thresholdForm.SP_3),
      });
      if (!check.valid) {
        toast.error(check.error);
        return;
      }
    }

    setSavingThresholds(true);
    try {
      const res = await fetch("/api/violations/thresholds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          resetToDefault
            ? { resetToDefault: true }
            : {
                PEMBINAAN_LISAN: Number(thresholdForm.PEMBINAAN_LISAN),
                SP_1: Number(thresholdForm.SP_1),
                SP_2: Number(thresholdForm.SP_2),
                SP_3: Number(thresholdForm.SP_3),
              }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan ambang batas poin");
      }
      toast.success(json.message);
      setThresholdModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan ambang batas poin"
      );
    } finally {
      setSavingThresholds(false);
    }
  };

  const handleDeleteViolation = (violationId: string) => {
    if (busyViolationId === violationId) return;
    setConfirmDeleteViolationId(violationId);
  };

  const executeDeleteViolation = async () => {
    const violationId = confirmDeleteViolationId;
    if (!violationId || busyViolationId === violationId) return;
    setBusyViolationId(violationId);
    try {
      const res = await fetch(`/api/violations/${violationId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast.success("Catatan pelanggaran dihapus dan poin diperbarui");
        setConfirmDeleteViolationId(null);
        await loadData();
      } else {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || "Gagal menghapus catatan pelanggaran");
      }
    } catch (err) {
      console.error("Failed to delete violation:", err);
      toast.error("Gagal menghapus catatan pelanggaran");
    } finally {
      setBusyViolationId(null);
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRule?.kode || !editingRule?.namaPelanggaran || !editingRule?.kategori) {
      toast.error("Kode, nama, dan kategori wajib diisi");
      return;
    }

    const parsedPoin = Number(rulePoinInput);
    if (!rulePoinInput.trim() || !Number.isInteger(parsedPoin) || parsedPoin < 1 || parsedPoin > 100) {
      toast.error("Bobot poin baku harus berupa bilangan bulat antara 1 sampai 100");
      return;
    }

    setRuleSubmitting(true);
    try {
      const res = await fetch("/api/violations/types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...editingRule, poinDefault: parsedPoin }),
      });

      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Gagal menyimpan aturan");
      }

      toast.success(
        editingRule.id
          ? "Aturan pelanggaran berhasil diperbarui"
          : "Aturan pelanggaran baru berhasil ditambahkan"
      );
      setRuleModalOpen(false);
      setEditingRule(null);
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan aturan");
    } finally {
      setRuleSubmitting(false);
    }
  };

  const executeDeleteRule = async () => {
    if (!confirmDeleteRule || deletingRule) return;
    setDeletingRule(true);
    try {
      const res = await fetch(
        `/api/violations/types?id=${encodeURIComponent(confirmDeleteRule.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Gagal menghapus aturan pelanggaran");
      }
      toast.success(data.message || "Aturan pelanggaran berhasil dihapus");
      setConfirmDeleteRule(null);
      await loadData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menghapus aturan pelanggaran"
      );
    } finally {
      setDeletingRule(false);
    }
  };

  const maxMeterScale = Math.max(1, thresholds.SP_3);
  const activeMeterPct = activeStudent
    ? Math.min(100, Math.max(0, (activeStudent.totalPoints / maxMeterScale) * 100))
    : 0;
  const pembinaanTickPct = Math.min(95, (thresholds.PEMBINAAN_LISAN / maxMeterScale) * 100);
  const sp1TickPct = Math.min(97, (thresholds.SP_1 / maxMeterScale) * 100);
  const sp2TickPct = Math.min(99, (thresholds.SP_2 / maxMeterScale) * 100);

  return (
    <div className="space-y-0 pb-10">
      {/* 1. COMPACT ASYMMETRIC HERO HEADER (Standar Tinggi & Ruang Napas Seragam) */}
      <section className="relative overflow-hidden -mt-6 -mx-4 sm:-mx-6 lg:-mx-8 xl:-mx-10 px-4 sm:px-6 lg:px-8 xl:px-10 pt-7 pb-18 sm:pb-20 bg-[#091424] border-b border-white/10 text-white">
        {headerBgLoaded && (
          <Image
            src="/bg-buku-poin.jpg"
            alt=""
            fill
            sizes="100vw"
            unoptimized
            priority
            className="object-cover object-right opacity-25 mix-blend-luminosity filter contrast-125 brightness-95 pointer-events-none select-none"
            onError={() => setHeaderBgLoaded(false)}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#091424] via-[#0b192e]/88 to-[#0d1e38]/50 pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#091424]/40 via-transparent to-[#091424]/92 pointer-events-none" />

        <div className="relative z-10 max-w-7xl mx-auto space-y-5">
          {/* Baris Atas Split Kiri (Judul) & Kanan (1 CTA Utama) */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-white">
                Buku Poin dan Kedisiplinan Siswa
              </h1>
              <p className="text-xs sm:text-sm text-blue-100/75 max-w-2xl leading-relaxed">
                Rekapitulasi poin tata tertib, status pembinaan, dan arsip surat peringatan.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canManageViolations ? (
                <button
                  type="button"
                  onClick={() => handleOpenQuickModal(activeStudent?.studentId)}
                  className="inline-flex items-center bg-[#ebb04d] hover:bg-[#f2be63] active:bg-[#d99b38] border border-amber-200/40 rounded-xl px-4 py-2 text-xs font-bold text-slate-950 shadow-sm transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5 text-slate-950" />
                  Catat Pelanggaran
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 bg-white/[0.08] border border-white/15 rounded-xl px-3.5 py-2 text-xs font-medium text-blue-100/90 backdrop-blur-xs">
                  Mode Pemantauan
                </span>
              )}
            </div>
          </div>

          {/* 1 Strip Ringkasan Metrik Kaca Ramping (4 Angka Interaktif dalam 1 Bar) */}
          <div className="rounded-xl overflow-hidden bg-white/[0.08] backdrop-blur-md border border-white/15 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/15 shadow-xs">
            <button
              type="button"
              onClick={() => setActiveTab("logs")}
              className={cn(
                "px-4 py-2.5 flex items-center justify-center gap-2 text-xs transition-colors duration-200 cursor-pointer hover:bg-white/[0.16] active:bg-white/[0.20]",
                activeTab === "logs" && "bg-white/[0.14]"
              )}
            >
              <span className="font-mono font-extrabold text-sm text-white tabular-nums">
                {loading ? "..." : stats.totalCases}
              </span>
              <span className="text-blue-100/85 font-medium">Kasus Aktif</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("students");
                setPointSegment("berpoin");
              }}
              className={cn(
                "px-4 py-2.5 flex items-center justify-center gap-2 text-xs transition-colors duration-200 cursor-pointer hover:bg-white/[0.16] active:bg-white/[0.20]",
                activeTab === "students" && pointSegment === "berpoin" && "bg-white/[0.14]"
              )}
            >
              <span className="font-mono font-extrabold text-sm text-white tabular-nums">
                {loading ? "..." : stats.studentsWithPoints}
              </span>
              <span className="text-blue-100/85 font-medium">Siswa Berpoin</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("students");
                setPointSegment("sp");
              }}
              className={cn(
                "px-4 py-2.5 flex items-center justify-center gap-2 text-xs transition-colors duration-200 cursor-pointer hover:bg-white/[0.16] active:bg-white/[0.20]",
                activeTab === "students" && pointSegment === "sp" && "bg-white/[0.14]"
              )}
            >
              <span className="font-mono font-extrabold text-sm text-amber-300 tabular-nums">
                {loading ? "..." : stats.studentsNeedIntervention}
              </span>
              <span className="text-blue-100/85 font-medium">Perlu Pembinaan</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("letters")}
              className={cn(
                "px-4 py-2.5 flex items-center justify-center gap-2 text-xs transition-colors duration-200 cursor-pointer hover:bg-white/[0.16] active:bg-white/[0.20]",
                activeTab === "letters" && "bg-white/[0.14]"
              )}
            >
              <span className="font-mono font-extrabold text-sm text-rose-300 tabular-nums">
                {loading ? "..." : stats.totalLettersCount}
              </span>
              <span className="text-blue-100/85 font-medium">Surat Terbit</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. BUKU SAKU TERBUKA 2 HALAMAN (OVERLAP KE TEPI BAWAH HEADER NAVY) */}
      <div className="relative z-20 max-w-7xl mx-auto -mt-10 sm:-mt-11">
        {/* Tab Pembatas Binder Rata Kiri (1 Baris Scroll Horizontal di Mobile) */}
        <div
          role="tablist"
          aria-label="Navigasi bagian Buku Poin"
          className="flex flex-nowrap items-end justify-start overflow-x-auto snap-x snap-proximity px-3 sm:px-6 gap-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {BOOK_TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  "flex-none snap-start px-4 py-2 rounded-t-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap select-none border-t border-x",
                  isActive
                    ? "bg-[#FCFBF7] text-slate-900 border-[#dfd6c3] translate-y-[2px] relative z-30 font-bold"
                    : "bg-white/[0.08] text-blue-100/85 border-white/10 hover:bg-white/18 hover:border-white/25 hover:text-white backdrop-blur-xs"
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Sampul & Kertas Gading Hangat (#FCFBF7) Buku Saku */}
        <div className="relative rounded-2xl border-2 border-[#dfd6c3] bg-[#FCFBF7] shadow-[0_20px_48px_-18px_rgba(9,20,36,0.32)] overflow-hidden">
          {/* ================= TAB 1: REKAP SISWA - BUKU SAKU TERBUKA 2 HALAMAN ================= */}
          {activeTab === "students" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
              {/* HALAMAN KIRI: INDEKS SISWA */}
              <div className="lg:col-span-5 p-5 sm:p-6 lg:pr-8 border-b lg:border-b-0 lg:border-r border-[#e4dac6] lg:bg-[linear-gradient(to_right,transparent_calc(100%-26px),rgba(120,104,78,0.08)_calc(100%-8px),rgba(78,64,44,0.16)_100%)] flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
                    Indeks Siswa
                  </h2>
                  <span className="text-[11px] font-semibold text-slate-500 font-mono">
                    {filteredStudents.length} siswa
                  </span>
                </div>

                {/* Pencarian + Segmen Poin Cepat (Semua, Berpoin, Zona SP) */}
                <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="text"
                      placeholder="Cari nama atau NIS..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-8.5 h-9 text-xs bg-white border-[#dfd6c3] focus-visible:border-[#0d1e38]"
                    />
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {(
                      [
                        { id: "all", label: "Semua" },
                        { id: "berpoin", label: "Berpoin" },
                        { id: "sp", label: "Zona SP" },
                      ] as const
                    ).map((seg) => (
                      <button
                        key={seg.id}
                        type="button"
                        onClick={() => setPointSegment(seg.id)}
                        className={cn(
                          "px-2.5 py-1.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap",
                          pointSegment === seg.id
                            ? "bg-[#0d1e38] text-white border-[#0d1e38]"
                            : "bg-white text-slate-600 border-[#dfd6c3] hover:bg-[#f4efe3]"
                        )}
                      >
                        {seg.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Filter Kelas Ringkas */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <span className="text-[11px] font-semibold text-slate-500 shrink-0 mr-0.5">
                    Kelas:
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedClass("all")}
                    className={cn(
                      "px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer shrink-0",
                      selectedClass === "all"
                        ? "bg-[#0d1e38] text-white"
                        : "bg-[#efe9dc] text-slate-600 hover:bg-[#e5dcc9]"
                    )}
                  >
                    Semua
                  </button>
                  {classesList.map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => setSelectedClass(cls)}
                      className={cn(
                        "px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer shrink-0",
                        selectedClass === cls
                          ? "bg-[#0d1e38] text-white"
                          : "bg-[#efe9dc] text-slate-600 hover:bg-[#e5dcc9]"
                      )}
                    >
                      {cls}
                    </button>
                  ))}
                </div>

                {/* Daftar Indeks Siswa */}
                <div className="flex-1 overflow-y-auto max-h-[460px] pr-1 divide-y divide-[#e8e0cf]">
                  {loading ? (
                    <div className="py-16 text-center text-xs text-slate-500">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#0d1e38]" />
                      Memuat buku saku siswa...
                    </div>
                  ) : filteredStudents.length === 0 ? (
                    <div className="py-14 text-center text-xs text-slate-500">
                      Tidak ada siswa yang cocok dengan filter.
                    </div>
                  ) : (
                    filteredStudents.map((s) => {
                      const isSelected = activeStudent?.studentId === s.studentId;
                      return (
                        <button
                          key={s.studentId}
                          type="button"
                          onClick={() => setSelectedStudentId(s.studentId)}
                          className={cn(
                            "group w-full text-left px-3 py-3 flex items-center justify-between gap-3 rounded-xl border transition-all duration-150 cursor-pointer my-0.5",
                            isSelected
                              ? "bg-[#fef2d3] border-[#d8a756] shadow-2xs"
                              : "border-transparent hover:bg-[#f2ead8] hover:border-[#dfd6c3] hover:shadow-2xs"
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={cn(
                                "w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold border shrink-0 transition-colors",
                                isSelected
                                  ? "bg-[#0d1e38] text-amber-200 border-[#0d1e38]"
                                  : "bg-white text-slate-700 border-[#dfd6c3] group-hover:border-[#0d1e38]/40 group-hover:text-slate-900"
                              )}
                            >
                              {getInitials(s.namaLengkap)}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                {s.namaLengkap}
                              </p>
                              <div className="flex items-center gap-2 text-[11px] text-slate-600 truncate">
                                <span>{s.kelas}</span>
                                <span className="h-2.5 w-px bg-slate-300 shrink-0" aria-hidden="true" />
                                <span className="font-mono">NIS {s.nis}</span>
                              </div>
                            </div>
                          </div>

                          <span
                            className={cn(
                              "px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono border shrink-0 tabular-nums",
                              getPointPillStyle(s.totalPoints, thresholds)
                            )}
                          >
                            {s.totalPoints} Poin
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* HALAMAN KANAN: LEMBAR BUKU SAKU SISWA TERPILIH (LIVE DETAIL) */}
              <div className="lg:col-span-7 p-5 sm:p-6 lg:pl-8 lg:bg-[linear-gradient(to_right,rgba(78,64,44,0.12)_0%,rgba(120,104,78,0.05)_14px,transparent_30px)] flex flex-col gap-5">
                {!activeStudent ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-16 text-slate-500 space-y-2">
                    <BookOpen className="w-8 h-8 text-slate-300" />
                    <p className="text-sm font-semibold text-slate-700">
                      Pilih Siswa di Indeks Kiri
                    </p>
                    <p className="text-xs text-slate-500 max-w-xs">
                      Lembar buku saku kedisiplinan dan riwayat pelanggaran siswa akan langsung terbuka di sini.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Header Lembar Siswa + Stempel Tinta Status */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-xl font-extrabold tracking-tight text-slate-900">
                          {activeStudent.namaLengkap}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-mono text-slate-600">
                          <span>NIS {activeStudent.nis}</span>
                          <span className="h-3 w-px bg-slate-300" aria-hidden="true" />
                          <span>Kelas {activeStudent.kelas}</span>
                        </div>
                      </div>

                      {/* Stempel Tinta Persegi Miring Halus */}
                      <div
                        className={cn(
                          "self-start sm:self-auto px-3 py-1 rounded-xs border-2 text-[11px] font-black uppercase tracking-wider sm:rotate-[3deg] select-none shadow-2xs",
                          getStampStyle(activeStudent.tier.level)
                        )}
                      >
                        {activeStudent.tier.status}
                      </div>
                    </div>

                    {/* Meter Poin Kedisiplinan (Dinamis sesuai Pengaturan di Tab Aturan) */}
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800">
                          Meter Poin Kedisiplinan
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[#0d1e38] text-white font-mono text-xs font-bold tabular-nums">
                          {activeStudent.totalPoints}
                        </span>
                      </div>

                      <div className="relative h-2.5 w-full rounded-full bg-[#e8e0cf] overflow-hidden">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all duration-500",
                            activeStudent.totalPoints === 0
                              ? "bg-emerald-500"
                              : "bg-gradient-to-r from-amber-400 via-orange-500 to-rose-800"
                          )}
                          style={{
                            width: `${activeStudent.totalPoints === 0 ? 4 : activeMeterPct}%`,
                          }}
                        />
                        <div
                          className="absolute inset-y-0 w-px bg-white/80"
                          style={{ left: `${pembinaanTickPct}%` }}
                        />
                        <div
                          className="absolute inset-y-0 w-px bg-white/80"
                          style={{ left: `${sp1TickPct}%` }}
                        />
                        <div
                          className="absolute inset-y-0 w-px bg-white/80"
                          style={{ left: `${sp2TickPct}%` }}
                        />
                      </div>

                      <div className="relative h-8 text-[10px] sm:text-[11px] text-slate-600 leading-tight pt-0.5 select-none">
                        <div className="absolute left-0 top-0.5 text-left whitespace-nowrap">
                          <span className="font-mono font-bold text-slate-800 block">0</span>
                          <span>Aman</span>
                        </div>
                        <div
                          className="absolute top-0.5 -translate-x-1/2 text-center whitespace-nowrap"
                          style={{ left: `${pembinaanTickPct}%` }}
                        >
                          <span className="font-mono font-bold text-slate-800 block">
                            {thresholds.PEMBINAAN_LISAN}
                          </span>
                          <span className="hidden sm:inline">Pembinaan</span>
                        </div>
                        <div
                          className="absolute top-0.5 -translate-x-1/2 text-center whitespace-nowrap"
                          style={{ left: `${sp1TickPct}%` }}
                        >
                          <span className="font-mono font-bold text-slate-800 block">
                            {thresholds.SP_1}
                          </span>
                          <span>SP 1</span>
                        </div>
                        <div
                          className="absolute top-0.5 -translate-x-1/2 text-center whitespace-nowrap"
                          style={{ left: `${sp2TickPct}%` }}
                        >
                          <span className="font-mono font-bold text-slate-800 block">
                            {thresholds.SP_2}
                          </span>
                          <span>SP 2</span>
                        </div>
                        <div className="absolute right-0 top-0.5 text-right whitespace-nowrap">
                          <span className="font-mono font-bold text-slate-800 block">
                            {thresholds.SP_3}
                          </span>
                          <span>SP 3</span>
                        </div>
                      </div>
                    </div>

                    {/* Tombol Aksi Cepat Langsung di Lembar Siswa (Sekunder agar tidak duplikasi CTA primer header) */}
                    <div className="flex flex-wrap items-center justify-start sm:justify-end gap-2 pt-1">
                      {canManageViolations && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenQuickModal(activeStudent.studentId)}
                            className="h-8 px-3 text-xs font-semibold bg-amber-50/90 border-amber-300 text-amber-950 hover:bg-amber-400 hover:text-slate-950 hover:border-amber-500 gap-1.5 shadow-2xs transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 text-amber-800" />
                            Tambah Catatan
                          </Button>

                          <DropdownMenu>
                            <DropdownMenuTrigger
                              type="button"
                              className="inline-flex items-center justify-center h-8 px-3.5 rounded-md border border-[#0d1e38] bg-[#0d1e38] text-xs font-semibold text-white hover:bg-[#162f54] hover:border-[#162f54] gap-1.5 transition-colors cursor-pointer shadow-2xs"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Terbitkan Surat</span>
                              <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-64">
                              <DropdownMenuGroup>
                                <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Surat Peringatan Resmi
                                </DropdownMenuLabel>
                                <DropdownMenuItem
                                  onClick={() => handleOpenSpIssueModal(activeStudent, 1)}
                                  className="justify-between cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-2">
                                    <FileText className="w-3.5 h-3.5 text-amber-600" />
                                    Surat Peringatan 1 (SP 1)
                                  </span>
                                  {activeStudent.tier.recommendedSp === 1 && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                      Saran
                                    </span>
                                  )}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleOpenSpIssueModal(activeStudent, 2)}
                                  className="justify-between cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-2">
                                    <FileText className="w-3.5 h-3.5 text-orange-600" />
                                    Surat Peringatan 2 (SP 2)
                                  </span>
                                  {activeStudent.tier.recommendedSp === 2 && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800">
                                      Saran
                                    </span>
                                  )}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleOpenSpIssueModal(activeStudent, 3)}
                                  className="justify-between text-rose-700 cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-2">
                                    <FileText className="w-3.5 h-3.5 text-rose-600" />
                                    SP 3 dan Pengeluaran Siswa
                                  </span>
                                  {activeStudent.tier.recommendedSp === 3 && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                                      Saran
                                    </span>
                                  )}
                                </DropdownMenuItem>
                              </DropdownMenuGroup>

                              <DropdownMenuSeparator />

                              <DropdownMenuGroup>
                                <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Surat Pernyataan Siswa
                                </DropdownMenuLabel>
                                <DropdownMenuItem
                                  onClick={() =>
                                    handleOpenStatementModal(
                                      activeStudent.studentId,
                                      "PEMBINAAN"
                                    )
                                  }
                                  className="cursor-pointer"
                                >
                                  <FileSignature className="w-3.5 h-3.5 text-blue-600" />
                                  Surat Pernyataan Pembinaan
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() =>
                                    handleOpenStatementModal(
                                      activeStudent.studentId,
                                      "DO"
                                    )
                                  }
                                  className="text-rose-700 cursor-pointer"
                                >
                                  <FileSignature className="w-3.5 h-3.5 text-rose-600" />
                                  Surat Pernyataan Siap DO
                                </DropdownMenuItem>
                              </DropdownMenuGroup>

                              <DropdownMenuSeparator />

                              <DropdownMenuGroup>
                                <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Tindak Lanjut Keluarga
                                </DropdownMenuLabel>
                                <DropdownMenuItem
                                  onClick={() =>
                                    handleOpenHomeVisitShortcut(activeStudent.studentId)
                                  }
                                  className="cursor-pointer"
                                >
                                  <Home className="w-3.5 h-3.5 text-teal-600" />
                                  Kunjungan Rumah (Home Visit)
                                </DropdownMenuItem>
                              </DropdownMenuGroup>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </>
                      )}

                      {activeStudentLetter && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenPrintPreview(activeStudentLetter)}
                          className="h-8 px-3 text-xs font-semibold bg-white border-blue-200 text-[#1F4E78] hover:bg-[#1F4E78] hover:text-white hover:border-[#1F4E78] gap-1.5 transition-colors cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Cetak SP {activeStudentLetter.tingkatSp}
                        </Button>
                      )}

                      {activeStudentStatement && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleOpenStatementPrintPreview(activeStudentStatement)
                          }
                          className="h-8 px-3 text-xs font-semibold bg-white border-amber-200 text-amber-800 hover:bg-amber-600 hover:text-white hover:border-amber-600 gap-1.5 transition-colors cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          {activeStudentStatement.jenisPernyataan === "DO"
                            ? "Cetak Pernyataan DO"
                            : "Cetak Pernyataan"}
                        </Button>
                      )}
                    </div>

                    {/* Garis Buku Tulis: Catatan Pelanggaran Siswa */}
                    <div className="flex-1 flex flex-col pt-1">
                      <div className="flex items-center justify-between pb-2 border-b-2 border-[#dfd6c3]">
                        <h4 className="text-sm font-extrabold text-slate-900">
                          Catatan Pelanggaran
                        </h4>
                        <span className="text-[11px] font-mono text-slate-500">
                          {(() => {
                            const activeCount = activeStudentViolations.filter(
                              (v) => v.status !== "Selesai Dibina"
                            ).length;
                            if (
                              activeStudentViolations.length > 0 &&
                              activeCount < activeStudentViolations.length
                            ) {
                              return `${activeCount} aktif dari ${activeStudentViolations.length} catatan`;
                            }
                            return `${activeStudentViolations.length} catatan`;
                          })()}
                        </span>
                      </div>

                      {activeStudentViolations.length === 0 ? (
                        <div className="py-10 text-center space-y-1.5">
                          <ShieldCheck className="w-7 h-7 text-emerald-600 mx-auto" />
                          <p className="text-xs font-bold text-slate-800">
                            Disiplin Bersih
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Siswa belum memiliki catatan pelanggaran pada tahun ajaran aktif.
                          </p>
                        </div>
                      ) : (
                        <div className="divide-y divide-[#e6decb] overflow-y-auto max-h-[290px] pr-1">
                          {activeStudentViolations.map((v) => (
                            <div
                              key={v.id}
                              className="-mx-2 px-2 py-3 rounded-lg transition-colors duration-150 hover:bg-[#f4efe3]/85 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <p className="text-xs text-slate-800 leading-snug">
                                  <span className="font-semibold text-slate-600 mr-1.5">
                                    {formatShortDateId(v.tanggal)} -
                                  </span>
                                  <span className="font-bold text-slate-900">
                                    {v.namaPelanggaran}
                                  </span>
                                </p>
                                {(v.keterangan || v.lokasi) && (
                                  <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    {v.keterangan && (
                                      <span className="italic">&ldquo;{v.keterangan}&rdquo;</span>
                                    )}
                                    {v.lokasi && (
                                      <span className="inline-flex items-center gap-0.5 text-slate-400">
                                        <MapPin className="w-3 h-3" />
                                        {v.lokasi}
                                      </span>
                                    )}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={cn(
                                    "px-2 py-0.5 rounded-full text-[11px] font-bold font-mono border",
                                    v.status === "Selesai Dibina"
                                      ? "bg-slate-100 text-slate-400 border-slate-200 line-through"
                                      : "bg-rose-100/90 text-rose-800 border-rose-200"
                                  )}
                                  title={
                                    v.status === "Selesai Dibina"
                                      ? "Poin sudah dikurangi karena selesai dibina"
                                      : "Poin pelanggaran aktif"
                                  }
                                >
                                  +{v.poin} Poin
                                </span>

                                {canManageViolations ? (
                                  <>
                                    {v.status === "Selesai Dibina" ? (
                                      <button
                                        type="button"
                                        disabled={busyViolationId === v.id}
                                        onClick={() =>
                                          handleUpdateViolationStatus(v.id, "Tercatat")
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-300 disabled:opacity-50 transition-colors cursor-pointer"
                                        title="Selesai dibina (klik untuk aktifkan kembali poin)"
                                      >
                                        <CheckCircle2 className="w-3 h-3" />
                                        Selesai
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={busyViolationId === v.id}
                                        onClick={() =>
                                          handleUpdateViolationStatus(v.id, "Selesai Dibina")
                                        }
                                        className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50/70 border border-emerald-300 text-emerald-800 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 disabled:opacity-50 transition-colors cursor-pointer"
                                        title="Tandai Selesai Dibina dan kurangi poin aktif"
                                      >
                                        Selesai
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      disabled={busyViolationId === v.id}
                                      onClick={() => handleDeleteViolation(v.id)}
                                      className="p-1.5 rounded-md border border-rose-200 bg-rose-50/80 text-rose-600 hover:text-white hover:bg-rose-600 hover:border-rose-600 disabled:opacity-50 transition-colors cursor-pointer"
                                      title="Hapus Catatan"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                ) : (
                                  <span
                                    className={cn(
                                      "px-2 py-0.5 rounded-md text-[11px] font-semibold border",
                                      v.status === "Selesai Dibina"
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : "bg-amber-50 text-amber-700 border-amber-200"
                                    )}
                                  >
                                    {v.status}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 2: RIWAYAT PELANGGARAN GLOBAL ================= */}
          {activeTab === "logs" && (
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e5dcc9]">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Riwayat Seluruh Pelanggaran
                  </h2>
                  <p className="text-xs text-slate-500">
                    Catatan kronologis tata tertib siswa pada tahun ajaran aktif
                  </p>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  <span className="text-xs font-semibold text-slate-500 mr-1">Kelas:</span>
                  <button
                    type="button"
                    onClick={() => setSelectedClass("all")}
                    className={cn(
                      "px-2.5 py-1 text-xs rounded-full font-semibold transition-colors cursor-pointer",
                      selectedClass === "all"
                        ? "bg-[#0d1e38] text-white"
                        : "bg-[#efe9dc] text-slate-600 hover:bg-[#e5dcc9]"
                    )}
                  >
                    Semua
                  </button>
                  {classesList.map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => setSelectedClass(cls)}
                      className={cn(
                        "px-2.5 py-1 text-xs rounded-full font-semibold transition-colors cursor-pointer",
                        selectedClass === cls
                          ? "bg-[#0d1e38] text-white"
                          : "bg-[#efe9dc] text-slate-600 hover:bg-[#e5dcc9]"
                      )}
                    >
                      {cls}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#e5dcc9] bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-[#f6f1e6]">
                        <TableHead className="w-12 text-center text-xs">No</TableHead>
                        <TableHead className="text-xs">Tanggal</TableHead>
                        <TableHead className="text-xs">Siswa</TableHead>
                        <TableHead className="text-xs">Kelas</TableHead>
                        <TableHead className="text-xs">Pelanggaran Disiplin</TableHead>
                        <TableHead className="text-center text-xs">Kategori</TableHead>
                        <TableHead className="text-center text-xs">Poin</TableHead>
                        <TableHead className="text-xs">Lokasi</TableHead>
                        <TableHead className="text-xs">Status</TableHead>
                        <TableHead className="text-right text-xs pr-4">Aksi</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {violationsList.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={10} className="text-center py-10 text-xs text-slate-500">
                            Belum ada riwayat pelanggaran tercatat.
                          </TableCell>
                        </TableRow>
                      ) : (
                        violationsList.map((v, i) => (
                          <TableRow
                            key={v.id}
                            className="transition-colors hover:bg-[#faf5e8] border-b border-slate-100 last:border-0"
                          >
                            <TableCell className="text-center text-xs text-slate-500">
                              {i + 1}
                            </TableCell>
                            <TableCell className="text-xs text-slate-700 whitespace-nowrap">
                              {formatShortDateId(v.tanggal)}
                            </TableCell>
                            <TableCell className="text-xs">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-md bg-slate-100 text-slate-700 font-semibold flex items-center justify-center text-[11px] border border-slate-200 shrink-0">
                                  {getInitials(v.namaSiswa || "")}
                                </div>
                                <div>
                                  <span className="font-bold text-slate-900 block">
                                    {v.namaSiswa}
                                  </span>
                                  <span className="text-[10px] text-slate-400 font-mono">
                                    NIS: {v.nis}
                                  </span>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="text-xs font-semibold text-slate-700">
                              {v.kelas}
                            </TableCell>
                            <TableCell className="text-xs">
                              <span className="font-semibold text-slate-800 block">
                                {v.namaPelanggaran}
                              </span>
                              {v.keterangan && (
                                <span className="block text-[11px] text-slate-500 italic mt-0.5">
                                  &ldquo;{v.keterangan}&rdquo;
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-center text-xs">
                              <Badge
                                variant="secondary"
                                className={`text-[10px] font-semibold ${
                                  v.kategori === "Ringan"
                                    ? "bg-blue-50 text-blue-700"
                                    : v.kategori === "Sedang"
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-red-50 text-red-700"
                                }`}
                              >
                                {v.kategori}
                              </Badge>
                            </TableCell>
                            <TableCell
                              className={cn(
                                "text-center font-bold text-xs font-mono",
                                v.status === "Selesai Dibina"
                                  ? "text-slate-400 line-through"
                                  : "text-red-600"
                              )}
                            >
                              +{v.poin}
                            </TableCell>
                            <TableCell className="text-xs text-slate-600">
                              {v.lokasi || "-"}
                            </TableCell>
                            <TableCell className="text-xs">
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded ${
                                  v.status === "Selesai Dibina"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : v.status === "Diproses BK"
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {v.status === "Selesai Dibina" ? (
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Clock className="w-3 h-3 text-amber-600" />
                                )}
                                {v.status}
                              </span>
                            </TableCell>
                            <TableCell className="text-right pr-4 whitespace-nowrap">
                              {canManageViolations ? (
                              <div className="inline-flex items-center justify-end gap-1.5">
                              {v.status === "Selesai Dibina" ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyViolationId === v.id}
                                  onClick={() => handleUpdateViolationStatus(v.id, "Tercatat")}
                                  className="h-7.5 px-2.5 text-xs bg-amber-50/70 border-amber-200 text-amber-800 hover:bg-amber-100 hover:border-amber-300 transition-colors cursor-pointer"
                                  title="Aktifkan kembali catatan ke akumulasi poin"
                                >
                                  <Clock className="w-3.5 h-3.5 mr-1" />
                                  Aktifkan
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyViolationId === v.id}
                                  onClick={() => handleUpdateViolationStatus(v.id, "Selesai Dibina")}
                                  className="h-7.5 px-2.5 text-xs bg-emerald-50/70 border-emerald-200 text-emerald-700 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors cursor-pointer"
                                  title="Tandai Selesai Dibina dan kurangi poin aktif"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                                  Selesai
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyViolationId === v.id}
                                onClick={() => handleDeleteViolation(v.id)}
                                className="h-7.5 px-2 text-xs bg-rose-50/70 border-rose-200 text-rose-600 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors cursor-pointer"
                                title="Hapus Catatan"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                              </div>
                              ) : (
                                <span className="text-[11px] text-slate-400">Hanya Baca</span>
                              )}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB 3: ARSIP SURAT KESISWAAN ================= */}
          {activeTab === "letters" && (
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e5dcc9]">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Arsip Surat Kesiswaan
                  </h2>
                  <p className="text-xs text-slate-500">
                    Daftar Surat Peringatan (SP 1, SP 2, SP 3), Surat Pernyataan Pembinaan, dan Surat Pernyataan Siap DO
                  </p>
                </div>

                {canManageViolations && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    type="button"
                    className="inline-flex items-center justify-center h-8 px-3.5 rounded-md bg-[#0d1e38] hover:bg-[#162f54] text-white text-xs font-semibold gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Terbitkan Surat</span>
                    <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Surat Peringatan Resmi
                      </DropdownMenuLabel>
                      <DropdownMenuItem
                        onClick={() => handleOpenSpIssueModal(null, 1)}
                      >
                        <FileText className="w-3.5 h-3.5 text-amber-600" />
                        Surat Peringatan 1 (SP 1)
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => handleOpenSpIssueModal(null, 2)}
                      >
                        <FileText className="w-3.5 h-3.5 text-orange-600" />
                        Surat Peringatan 2 (SP 2)
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => handleOpenSpIssueModal(null, 3)}
                        className="text-rose-700"
                      >
                        <FileText className="w-3.5 h-3.5 text-rose-600" />
                        SP 3 dan Pengeluaran Siswa
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Surat Pernyataan Siswa
                      </DropdownMenuLabel>
                      <DropdownMenuItem
                        onClick={() => handleOpenStatementModal(undefined, "PEMBINAAN")}
                      >
                        <FileSignature className="w-3.5 h-3.5 text-blue-600" />
                        Surat Pernyataan Pembinaan
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => handleOpenStatementModal(undefined, "DO")}
                        className="text-rose-700"
                      >
                        <FileSignature className="w-3.5 h-3.5 text-rose-600" />
                        Surat Pernyataan Siap DO
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Tindak Lanjut Keluarga
                      </DropdownMenuLabel>
                      <DropdownMenuItem
                        onClick={() => handleOpenHomeVisitShortcut(undefined)}
                      >
                        <Home className="w-3.5 h-3.5 text-teal-600" />
                        Kunjungan Rumah (Home Visit)
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                )}
              </div>

              {/* Filter Jenis Surat & Filter Kelas */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-semibold text-slate-500 mr-1">Jenis:</span>
                  {(
                    [
                      { key: "all", label: "Semua" },
                      { key: "sp1", label: "SP 1" },
                      { key: "sp2", label: "SP 2" },
                      { key: "sp3", label: "SP 3" },
                      { key: "PEMBINAAN", label: "Pernyataan" },
                      { key: "DO", label: "Pernyataan DO" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setLetterTypeFilter(opt.key)}
                      className={cn(
                        "px-2.5 py-1 text-xs rounded-full font-semibold transition-colors cursor-pointer",
                        letterTypeFilter === opt.key
                          ? "bg-[#0d1e38] text-white"
                          : "bg-[#efe9dc] text-slate-600 hover:bg-[#e5dcc9]"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-semibold text-slate-500 mr-1">Kelas:</span>
                  <button
                    type="button"
                    onClick={() => setSelectedClass("all")}
                    className={cn(
                      "px-2.5 py-1 text-xs rounded-full font-semibold transition-colors cursor-pointer",
                      selectedClass === "all"
                        ? "bg-[#0d1e38] text-white"
                        : "bg-[#efe9dc] text-slate-600 hover:bg-[#e5dcc9]"
                    )}
                  >
                    Semua
                  </button>
                  {classesList.map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => setSelectedClass(cls)}
                      className={cn(
                        "px-2.5 py-1 text-xs rounded-full font-semibold transition-colors cursor-pointer",
                        selectedClass === cls
                          ? "bg-[#0d1e38] text-white"
                          : "bg-[#efe9dc] text-slate-600 hover:bg-[#e5dcc9]"
                      )}
                    >
                      {cls}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#e5dcc9] bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-[#f6f1e6]">
                        <TableHead className="w-12 text-center text-xs">No</TableHead>
                        <TableHead className="text-xs">Jenis Dokumen</TableHead>
                        <TableHead className="text-xs">Nomor Surat</TableHead>
                        <TableHead className="text-xs">Siswa</TableHead>
                        <TableHead className="text-xs">Kelas</TableHead>
                        <TableHead className="text-xs">Tanggal Terbit</TableHead>
                        <TableHead className="text-xs">Penerbit</TableHead>
                        <TableHead className="text-xs">Keterangan</TableHead>
                        <TableHead className="text-right text-xs pr-4">Aksi</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {unifiedArchiveLetters.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={9} className="text-center py-10 text-xs text-slate-500">
                            Belum ada arsip surat kesiswaan yang sesuai filter.
                          </TableCell>
                        </TableRow>
                      ) : (
                        unifiedArchiveLetters.map((item, i) => {
                          const isSp = item.kind === "sp";
                          const spLevel = isSp ? item.row.tingkatSp : null;
                          const isDo =
                            !isSp && item.row.jenisPernyataan === "DO";
                          const badgeClass = isSp
                            ? spLevel === 3
                              ? "bg-rose-100 text-rose-800 border-rose-200"
                              : spLevel === 2
                              ? "bg-orange-100 text-orange-800 border-orange-200"
                              : "bg-amber-100 text-amber-800 border-amber-200"
                            : isDo
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-blue-50 text-blue-700 border-blue-200";
                          const badgeText = isSp
                            ? spLevel === 3
                              ? "SP 3 Pengeluaran"
                              : `SP ${spLevel}`
                            : isDo
                            ? "Pernyataan DO"
                            : "Pernyataan";

                          return (
                            <TableRow
                              key={`${item.kind}-${item.id}`}
                              className="transition-colors hover:bg-[#faf5e8] border-b border-slate-100 last:border-0"
                            >
                              <TableCell className="text-center text-xs text-slate-500">
                                {i + 1}
                              </TableCell>
                              <TableCell className="whitespace-nowrap">
                                <span
                                  className={cn(
                                    "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border",
                                    badgeClass
                                  )}
                                >
                                  {badgeText}
                                </span>
                              </TableCell>
                              <TableCell className="font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                                {isSp ? (
                                  item.row.nomorSurat
                                ) : (
                                  <span className="text-slate-400 font-normal">
                                    Tanpa Nomor
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs">
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-md bg-slate-100 text-slate-700 font-semibold flex items-center justify-center text-[11px] border border-slate-200 shrink-0">
                                    {getInitials(item.namaSiswa || "")}
                                  </div>
                                  <div>
                                    <span className="font-bold text-slate-900 block">
                                      {item.namaSiswa}
                                    </span>
                                    <span className="text-[10px] text-slate-500 font-mono">
                                      NIS: {item.nis}
                                    </span>
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                                {item.kelas}
                              </TableCell>
                              <TableCell className="text-xs text-slate-700 whitespace-nowrap">
                                {formatShortDateId(item.tanggal)}
                              </TableCell>
                              <TableCell className="text-xs text-slate-600">
                                {item.diterbitkanOleh}
                              </TableCell>
                              <TableCell className="text-xs max-w-[230px]">
                                {isSp ? (
                                  <div className="space-y-1.5">
                                    <div className="space-y-0.5">
                                      <span className="text-[11px] font-semibold text-rose-700 font-mono block">
                                        {item.row.totalPoinSaatSp} Poin
                                      </span>
                                      {item.row.meta?.jenisPelanggaran && (
                                        <span className="text-[11px] text-slate-500 block truncate">
                                          {item.row.meta.jenisPelanggaran}
                                        </span>
                                      )}
                                    </div>
                                    <Select
                                      value={
                                        item.row.statusPanggilan === "Hadir" ||
                                        item.row.statusPanggilan === "Tidak Hadir"
                                          ? item.row.statusPanggilan
                                          : "Menunggu Panggilan"
                                      }
                                      disabled={!canManageViolations || updatingSpStatusId === item.id}
                                      onValueChange={(val) => {
                                        if (
                                          val === "Menunggu Panggilan" ||
                                          val === "Hadir" ||
                                          val === "Tidak Hadir"
                                        ) {
                                          handleUpdateWarningLetterStatus(item.id, val);
                                        }
                                      }}
                                    >
                                      <SelectTrigger
                                        className={cn(
                                          "h-7 w-[165px] text-[11px] font-semibold cursor-pointer px-2",
                                          item.row.statusPanggilan === "Hadir"
                                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                            : item.row.statusPanggilan === "Tidak Hadir"
                                            ? "bg-rose-50 text-rose-800 border-rose-200"
                                            : "bg-amber-50 text-amber-800 border-amber-200"
                                        )}
                                      >
                                        <SelectValue>
                                          {(val) =>
                                            typeof val === "string" && val
                                              ? val
                                              : "Menunggu Panggilan"
                                          }
                                        </SelectValue>
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem
                                          value="Menunggu Panggilan"
                                          className="text-xs"
                                        >
                                          Menunggu Panggilan
                                        </SelectItem>
                                        <SelectItem value="Hadir" className="text-xs">
                                          Hadir
                                        </SelectItem>
                                        <SelectItem
                                          value="Tidak Hadir"
                                          className="text-xs"
                                        >
                                          Tidak Hadir
                                        </SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>
                                ) : (
                                  <div className="space-y-0.5">
                                    <span className="text-[11px] font-medium text-slate-700 block">
                                      {getStatementTypeLabel(item.row.jenisPernyataan)}
                                    </span>
                                    {item.row.catatan && (
                                      <span className="text-[11px] text-slate-500 block truncate">
                                        {item.row.catatan}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="text-right pr-4 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      if (isSp) {
                                        handleOpenPrintPreview(item.row);
                                      } else {
                                        handleOpenStatementPrintPreview(item.row);
                                      }
                                    }}
                                    className="h-7 px-2.5 text-xs bg-blue-50/70 text-[#1F4E78] border-blue-200 hover:bg-blue-600 hover:text-white hover:border-blue-600 inline-flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    <span>Cetak A4</span>
                                  </Button>
                                  {canManageViolations && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      setConfirmDeleteLetter({
                                        kind: item.kind,
                                        id: item.id,
                                        label: `${badgeText} milik ${item.namaSiswa}`,
                                      })
                                    }
                                    className="h-7 px-2 text-xs border-rose-200 bg-rose-50/80 text-rose-600 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors cursor-pointer"
                                    title="Hapus Arsip Surat"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB 4: KATALOG & ATURAN SANKSI ================= */}
          {activeTab === "rules" && (
            <div className="p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e5dcc9]">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Katalog Jenis Pelanggaran dan Bobot Poin Baku
                  </h2>
                  <p className="text-xs text-slate-600">
                    Kelola daftar tata tertib, bobot poin, dan ambang batas surat peringatan sekolah.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  {canManageThresholds && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={openThresholdModal}
                      className="bg-white border-[#dfd6c3] text-slate-800 hover:bg-[#f4efe3] hover:border-[#c8bb9e] text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-amber-700" />
                      <span>Atur Batas Poin SP</span>
                    </Button>
                  )}
                  {canManageViolationTypes && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditingRule({ kategori: "Ringan", poinDefault: 10 });
                        setRulePoinInput("10");
                        setRuleModalOpen(true);
                      }}
                      className="bg-[#0d1e38] hover:bg-[#162f54] text-white text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Aturan Baru</span>
                    </Button>
                  )}
                </div>
              </div>

              {/* Ringkasan Ambang Batas Poin Aktif (Satu Pusat Pengaturan bersama Katalog Aturan) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  {
                    label: "Pembinaan Lisan",
                    value: `${thresholds.PEMBINAAN_LISAN} Poin`,
                    tone: "border-sky-200/80 bg-sky-50/50 text-sky-900",
                  },
                  {
                    label: "Surat Peringatan 1",
                    value: `${thresholds.SP_1} Poin`,
                    tone: "border-amber-200/80 bg-amber-50/60 text-amber-900",
                  },
                  {
                    label: "Surat Peringatan 2",
                    value: `${thresholds.SP_2} Poin`,
                    tone: "border-orange-200/80 bg-orange-50/60 text-orange-900",
                  },
                  {
                    label: "SP 3 Pengeluaran",
                    value: `${thresholds.SP_3} Poin`,
                    tone: "border-rose-200/80 bg-rose-50/60 text-rose-900",
                  },
                ].map((tier) => (
                  <div
                    key={tier.label}
                    className={cn(
                      "rounded-xl border px-3.5 py-2.5 transition-colors hover:shadow-2xs",
                      tier.tone
                    )}
                  >
                    <p className="text-[11px] font-medium opacity-80">{tier.label}</p>
                    <p className="font-mono text-sm font-extrabold tabular-nums mt-0.5">
                      {tier.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[#e5dcc9] bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-[#f6f1e6]">
                        <TableHead className="w-24 text-xs">Kode</TableHead>
                        <TableHead className="text-xs">Pelanggaran Disiplin</TableHead>
                        <TableHead className="w-28 text-center text-xs">Kategori</TableHead>
                        <TableHead className="w-28 text-center text-xs">Poin Default</TableHead>
                        <TableHead className="text-xs">Arahan Tindakan Sanksi</TableHead>
                        <TableHead className="w-28 text-right text-xs pr-4">Aksi</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {violationTypesList.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-10 text-xs text-slate-500">
                            Belum ada aturan pelanggaran aktif di katalog.
                          </TableCell>
                        </TableRow>
                      ) : (
                      violationTypesList.map((t) => (
                        <TableRow
                          key={t.id}
                          className="transition-colors hover:bg-[#faf5e8] border-b border-slate-100 last:border-0"
                        >
                          <TableCell className="font-mono text-xs font-bold text-slate-700 whitespace-nowrap">
                            {t.kode}
                          </TableCell>
                          <TableCell className="text-xs font-semibold text-slate-900">
                            {t.namaPelanggaran}
                          </TableCell>
                          <TableCell className="text-center text-xs">
                            <Badge
                              variant="secondary"
                              className={`text-[10px] font-semibold ${
                                t.kategori === "Ringan"
                                  ? "bg-blue-50 text-blue-700"
                                  : t.kategori === "Sedang"
                                  ? "bg-amber-50 text-amber-700"
                                  : "bg-red-50 text-red-700"
                              }`}
                            >
                              {t.kategori}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center text-xs font-bold font-mono text-red-600 whitespace-nowrap">
                            +{t.poinDefault} Poin
                          </TableCell>
                          <TableCell className="text-xs text-slate-600">
                            {t.deskripsiSanksi || "-"}
                          </TableCell>
                          <TableCell className="text-right pr-4 whitespace-nowrap">
                            {canManageViolationTypes ? (
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setEditingRule(t);
                                    setRulePoinInput(String(t.poinDefault));
                                    setRuleModalOpen(true);
                                  }}
                                  className="h-7 px-2.5 text-xs border-blue-200 bg-blue-50/80 text-[#1F4E78] hover:bg-[#1F4E78] hover:text-white hover:border-[#1F4E78] transition-colors cursor-pointer"
                                >
                                  Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setConfirmDeleteRule(t)}
                                  className="h-7 px-2 text-xs border-rose-200 bg-rose-50/80 text-rose-600 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors cursor-pointer"
                                  title="Hapus Aturan Pelanggaran"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">Hanya baca</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODAL 1: Catat Pelanggaran Cepat */}
      <QuickViolationModal
        open={quickModalOpen}
        onOpenChange={setQuickModalOpen}
        onSuccess={(recordedStudentId) => {
          if (recordedStudentId) {
            setSelectedStudentId(recordedStudentId);
          }
          toast.success("Catatan pelanggaran disimpan dan poin aktif diperbarui");
          loadData();
        }}
        defaultStudentId={preselectedStudentId}
        studentsList={studentsSummary.map((s) => ({
          id: s.studentId,
          nis: s.nis,
          namaLengkap: s.namaLengkap,
          kelas: s.kelas,
        }))}
        typesList={violationTypesList}
      />

      {/* MODAL 2: Cetak Dokumen Surat Peringatan (SP) */}
      <WarningLetterPrintModal
        open={printModalOpen}
        onOpenChange={setPrintModalOpen}
        letterData={currentPrintLetter}
      />

      {/* MODAL 3: Form Tambah dan Edit Aturan Pelanggaran */}
      <ViolationRuleModal
        open={ruleModalOpen}
        onOpenChange={setRuleModalOpen}
        editingRule={editingRule}
        onEditingRuleChange={setEditingRule}
        rulePoinInput={rulePoinInput}
        onRulePoinInputChange={setRulePoinInput}
        submitting={ruleSubmitting}
        onSubmit={handleSaveRule}
      />

      {/* MODAL 4: Terbitkan Surat Peringatan (SP 1, 2, 3) Baru */}
      <ViolationIssueSpModal
        open={spModalOpen}
        onOpenChange={setSpModalOpen}
        targetStudent={targetStudentForSp}
        studentsOptions={studentsSummary}
        onSelectStudent={handleSelectStudentForSp}
        form={spForm}
        suggestedNumber={suggestedSpNumber}
        onTingkatChange={handleSpTingkatChange}
        onTanggalTerbitChange={handleSpTanggalChange}
        onFormPatch={handleSpFormPatch}
        onResetSuggestedNumber={handleResetSpSuggestedNumber}
        submitting={spSubmitting}
        onSubmit={handleIssueSpSubmit}
      />

      {/* MODAL 5: Terbitkan Surat Pernyataan Pembinaan atau Pernyataan DO */}
      <ViolationStatementModal
        open={statementModalOpen}
        onOpenChange={setStatementModalOpen}
        studentsOptions={studentsSummary}
        form={statementForm}
        onFormPatch={(patch) =>
          setStatementForm((prev) => ({ ...prev, ...patch }))
        }
        submitting={statementSubmitting}
        onSubmit={handleStatementSubmit}
      />

      {/* MODAL 6: Cetak Surat Pernyataan Pembinaan dan Pernyataan DO */}
      <StatementLetterPrintModal
        open={statementPrintModalOpen}
        onOpenChange={setStatementPrintModalOpen}
        data={currentPrintStatement}
      />

      {/* MODAL 7: Pintasan Kunjungan Rumah (Home Visit) */}
      <HomeVisitModal
        open={homeVisitModalOpen}
        onOpenChange={setHomeVisitModalOpen}
        studentsList={studentsSummary.map((s) => ({
          id: s.studentId,
          nis: s.nis,
          namaLengkap: s.namaLengkap,
          kelas: s.kelas,
        }))}
        defaultStudentId={homeVisitDefaultStudentId}
        onSaved={(saved, openPrintAfter) => {
          if (openPrintAfter) {
            setCurrentPrintHomeVisit(saved);
            setHomeVisitPrintModalOpen(true);
          }
        }}
      />

      {/* MODAL 8: Cetak Laporan Kunjungan Rumah (Home Visit) */}
      <HomeVisitPrintModal
        open={homeVisitPrintModalOpen}
        onOpenChange={setHomeVisitPrintModalOpen}
        data={currentPrintHomeVisit}
      />

      {/* MODAL 9: Pengaturan Ambang Batas Meter Poin (Khusus Admin) */}
      <ViolationThresholdModal
        open={thresholdModalOpen}
        onOpenChange={setThresholdModalOpen}
        thresholdForm={thresholdForm}
        onThresholdFormChange={setThresholdForm}
        savingThresholds={savingThresholds}
        onSaveThresholds={handleSaveThresholds}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteViolationId)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteViolationId(null);
        }}
        title="Hapus Catatan Pelanggaran?"
        description="Catatan pelanggaran ini akan dibatalkan dan poin siswa akan dihitung ulang."
        confirmLabel="Ya, Hapus Catatan"
        variant="destructive"
        loading={
          Boolean(confirmDeleteViolationId) &&
          busyViolationId === confirmDeleteViolationId
        }
        onConfirm={executeDeleteViolation}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteLetter)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteLetter(null);
        }}
        title="Hapus Arsip Surat?"
        description={
          confirmDeleteLetter
            ? `Arsip ${confirmDeleteLetter.label} akan dihapus permanen dari daftar arsip.`
            : "Arsip surat ini akan dihapus permanen."
        }
        confirmLabel="Ya, Hapus Arsip"
        variant="destructive"
        loading={deletingLetter}
        onConfirm={executeDeleteArchiveLetter}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteRule)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteRule(null);
        }}
        title="Hapus Aturan Pelanggaran?"
        description={
          confirmDeleteRule
            ? `Aturan ${confirmDeleteRule.kode} (${confirmDeleteRule.namaPelanggaran}) akan dihapus dari katalog. Riwayat pelanggaran siswa yang sudah tercatat sebelumnya tetap terjaga.`
            : "Aturan pelanggaran ini akan dihapus dari katalog."
        }
        confirmLabel="Ya, Hapus Aturan"
        variant="destructive"
        loading={deletingRule}
        onConfirm={executeDeleteRule}
      />
    </div>
  );
}
