"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  downloadStyledExcel,
  parseExcelSheetSmart,
  attendanceStatusCellStyle,
  scoreCellStyle,
} from "@/lib/excel-styled";
import {
  ClipboardCheck,
  Save,
  Download,
  Upload,
  CheckCheck,
  Loader2,
  Trash2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getTodayWIB } from "@/lib/utils";
import {
  HOMEROOM_ATTENDANCE_LABEL,
  mergeSubjectsByNameWithClasses,
} from "@/lib/attendance-access";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { AttendanceHistoryMatrix } from "@/components/absensi/attendance-history-matrix";
import {
  SessionSetup,
  formatTanggalID,
} from "@/components/shared/session-setup";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

type Status = "Hadir" | "Izin" | "Sakit" | "Alfa";

interface KelasRow {
  id: string;
  namaKelas: string;
  tingkat: string;
}

interface SubjectData {
  namaMapel: string;
  kelasDiampu?: string | null;
}

interface AttendanceStudent {
  studentId: string;
  nis: string;
  namaLengkap: string;
  status: Status | null;
  attendanceId: string | null;
}

const statusActiveStyles: Record<Status, string> = {
  Hadir:
    "bg-emerald-50 text-emerald-700 border-emerald-300 ring-2 ring-emerald-500/20",
  Izin:
    "bg-amber-50 text-amber-700 border-amber-300 ring-2 ring-amber-500/20",
  Sakit:
    "bg-indigo-50 text-indigo-700 border-indigo-300 ring-2 ring-indigo-500/20",
  Alfa:
    "bg-rose-50 text-rose-700 border-rose-300 ring-2 ring-rose-500/20",
};

const statusHistoryBadge: Record<string, string> = {
  Hadir: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Izin: "bg-amber-50 text-amber-700 border-amber-200",
  Sakit: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Alfa: "bg-rose-50 text-rose-700 border-rose-200",
};

const statusList: Status[] = ["Hadir", "Izin", "Sakit", "Alfa"];

interface HistoryRecord {
  id: string;
  nis: string;
  nama: string;
  history: Record<string, string>;
}

export default function AdminAbsensiPage() {
  const { access } = useModuleAccess();
  const canRecord = access.canRecordAttendance;
  const [classes, setClasses] = useState<KelasRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectData[]>([]);
  const [selectedKelas, setSelectedKelas] = useState("");
  const [selectedMapel, setSelectedMapel] = useState("Umum");
  const [tanggal, setTanggal] = useState(getTodayWIB());
  const [showGrid, setShowGrid] = useState(false);
  const [siswaList, setSiswaList] = useState<AttendanceStudent[]>([]);
  const [attendanceData, setAttendanceData] = useState<Record<string, Status>>(
    {}
  );
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const isSunday = tanggal
    ? new Date(`${tanggal}T00:00:00`).getDay() === 0
    : false;

  const mapelOptions = useMemo(() => {
    const list = [
      {
        value: "Umum",
        label: "Absen Pagi (Wali Kelas)",
        sublabel: "Wali Kelas",
      },
    ];
    subjects
      .filter((s) => {
        if (!s.kelasDiampu) return false;
        return s.kelasDiampu
          .split(",")
          .map((k) => k.trim())
          .includes(selectedKelas);
      })
      .forEach((s) => {
        list.push({
          value: s.namaMapel,
          label: s.namaMapel,
          sublabel: "Mata Pelajaran",
        });
      });
    return list;
  }, [subjects, selectedKelas]);

  const [historyData, setHistoryData] = useState<{
    dates: string[];
    records: HistoryRecord[];
  }>({ dates: [], records: [] });
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [dateWindowIndex, setDateWindowIndex] = useState(0);
  const [viewAllDates, setViewAllDates] = useState(false);
  const WINDOW_SIZE = 5;
  const importRef = useRef<HTMLInputElement>(null);
  const loadedSnapshotRef = useRef<string>("");

  // Fetch classes and subjects on mount
  useEffect(() => {
    Promise.all([
      fetch("/api/classes").then((r) => r.json()),
      fetch("/api/subjects").then((r) => r.json()),
    ])
      .then(([classesData, subjectsData]) => {
        setClasses(Array.isArray(classesData) ? classesData : []);
        if (Array.isArray(classesData) && classesData.length > 0) {
          setSelectedKelas(classesData[0].namaKelas);
        }

        // Gabungkan kelasDiampu bila 1 mapel diajar oleh lebih dari 1 guru
        if (Array.isArray(subjectsData) && subjectsData.length > 0) {
          setSubjects(mergeSubjectsByNameWithClasses(subjectsData as SubjectData[]));
        }
      })
      .catch(() => toast.error("Gagal memuat data awal"));
  }, []);

  // Reset selectedMapel if it's not valid for the selected class
  useEffect(() => {
    if (!selectedKelas || subjects.length === 0) return;
    const validSubjects = subjects.filter((s) => {
      if (!s.kelasDiampu) return false;
      return s.kelasDiampu
        .split(",")
        .map((k) => k.trim())
        .includes(selectedKelas);
    });
    const isValid =
      selectedMapel === "Umum" ||
      validSubjects.some((s) => s.namaMapel === selectedMapel);
    if (!isValid) {
      setSelectedMapel("Umum");
    }
  }, [selectedKelas, selectedMapel, subjects]);

  const fetchHistory = useCallback(async () => {
    if (!selectedKelas) return;
    setLoadingHistory(true);
    try {
      const res = await fetch(
        `/api/attendance/history?kelas=${encodeURIComponent(selectedKelas)}&mapel=${encodeURIComponent(selectedMapel)}`
      );
      const data = await res.json();
      const fetchedDates = Array.isArray(data?.dates) ? data.dates : [];
      const fetchedRecords = Array.isArray(data?.records) ? data.records : [];
      setHistoryData({
        dates: fetchedDates,
        records: fetchedRecords,
      });
      if (fetchedDates.length > WINDOW_SIZE) {
        setDateWindowIndex(fetchedDates.length - WINDOW_SIZE);
      } else {
        setDateWindowIndex(0);
      }
    } catch {
      console.error("Gagal memuat riwayat absensi");
    } finally {
      setLoadingHistory(false);
    }
  }, [selectedKelas, selectedMapel]);

  const handleLoadGrid = useCallback(async () => {
    if (!selectedKelas) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/attendance?kelas=${encodeURIComponent(selectedKelas)}&tanggal=${tanggal}&mapel=${encodeURIComponent(selectedMapel)}`
      );
      const data: AttendanceStudent[] = await res.json();
      setSiswaList(data);

      const init: Record<string, Status> = {};
      data.forEach((s) => {
        init[s.studentId] = s.status || "Hadir";
      });
      setAttendanceData(init);
      loadedSnapshotRef.current = JSON.stringify(init);
      setShowGrid(true);

      await fetchHistory();
    } catch {
      toast.error("Gagal memuat data absensi");
    } finally {
      setLoading(false);
    }
  }, [selectedKelas, tanggal, selectedMapel, fetchHistory]);

  const [confirmChangeSessionOpen, setConfirmChangeSessionOpen] = useState(false);

  // Kembali ke pengaturan sesi; konfirmasi bila ada perubahan yang belum disimpan
  const handleChangeSession = () => {
    const isDirty =
      loadedSnapshotRef.current !== JSON.stringify(attendanceData);
    if (isDirty) {
      setConfirmChangeSessionOpen(true);
      return;
    }
    setShowGrid(false);
  };

  const handleStatusChange = (studentId: string, status: Status) => {
    setAttendanceData((prev) => ({ ...prev, [studentId]: status }));
  };

  const handleMarkAllPresent = () => {
    const all: Record<string, Status> = {};
    siswaList.forEach((s) => {
      all[s.studentId] = "Hadir";
    });
    setAttendanceData(all);
  };

  const handleSave = async () => {
    if (tanggal > getTodayWIB()) {
      toast.error(
        "Tanggal presensi tidak boleh di masa depan (maksimal hari ini)."
      );
      return;
    }
    setSaving(true);
    try {
      const records = Object.entries(attendanceData).map(
        ([studentId, status]) => ({
          studentId,
          status,
        })
      );

      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tanggal, mapel: selectedMapel, records }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(errJson?.error || "Gagal menyimpan");
      }

      const result = await res.json();
      const waProcessed =
        (result?.whatsappSummary?.simulated || 0) +
        (result?.whatsappSummary?.queued || 0);
      toast.success(
        waProcessed > 0
          ? `Absensi berhasil disimpan (${result.count} siswa) dan ${waProcessed} notifikasi WhatsApp Alfa diproses.`
          : `Absensi berhasil disimpan! (${result.count} siswa)`
      );
      handleLoadGrid();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan absensi";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/attendance?kelas=${encodeURIComponent(selectedKelas)}&tanggal=${tanggal}&mapel=${encodeURIComponent(selectedMapel)}`,
        { method: "DELETE" }
      );

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(errJson?.error || "Gagal menghapus absensi");
      }

      toast.success("Data absensi berhasil dihapus!");
      handleLoadGrid();
      setDeleteOpen(false);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal menghapus absensi";
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  const summary = {
    hadir: Object.values(attendanceData).filter((s) => s === "Hadir").length,
    izin: Object.values(attendanceData).filter((s) => s === "Izin").length,
    sakit: Object.values(attendanceData).filter((s) => s === "Sakit").length,
    alfa: Object.values(attendanceData).filter((s) => s === "Alfa").length,
  };

  const handleDownloadTemplate = async () => {
    if (!showGrid || siswaList.length === 0) {
      toast.error("Muat absensi terlebih dahulu untuk men-download template");
      return;
    }
    const templateData = siswaList.map((s, i) => ({
      No: i + 1,
      NIS: s.nis,
      NamaLengkap: s.namaLengkap,
      StatusKehadiran: "",
    }));
    try {
      await downloadStyledExcel(
        `template_absensi_${selectedKelas}_${selectedMapel}_${tanggal}.xlsx`,
        [
          {
            name: "Absensi",
            title: "Template Presensi Kehadiran Siswa",
            theme: "navy",
            metadata: [
              { label: "Kelas", value: selectedKelas },
              { label: "Mata Pelajaran", value: selectedMapel },
              { label: "Tanggal", value: tanggal },
              { label: "Total Siswa", value: `${siswaList.length} Siswa` },
            ],
            columns: [
              { key: "No", header: "No", width: 6, align: "center" },
              {
                key: "NIS",
                header: "NIS",
                minWidth: 14,
                align: "center",
                numFmt: "@",
              },
              {
                key: "NamaLengkap",
                header: "NamaLengkap",
                minWidth: 28,
                align: "left",
              },
              {
                key: "StatusKehadiran",
                header: "StatusKehadiran",
                minWidth: 22,
                align: "center",
                isInputColumn: true,
                validation: {
                  type: "list",
                  options: ["Hadir", "Izin", "Sakit", "Alfa"],
                  promptTitle: "Pilih Status Kehadiran",
                  prompt: "Pilih Hadir, Izin, Sakit, atau Alfa (bisa juga ketik H / I / S / A).",
                  errorTitle: "Status Tidak Valid",
                  error: "Gunakan salah satu: Hadir, Izin, Sakit, atau Alfa.",
                },
              },
            ],
            rows: templateData,
            footerNote:
              "Pilih status kehadiran pada kolom berwarna kuning menggunakan dropdown (Hadir / Izin / Sakit / Alfa). Jangan mengubah kolom NIS dan header tabel.",
          },
        ],
        {
          title: "Panduan Pengisian Template Presensi",
          theme: "navy",
          steps: [
            "Buka sheet 'Absensi' dan isi kolom 'StatusKehadiran' (berwarna kuning).",
            "Gunakan dropdown Excel pada tiap baris atau ketik langsung: Hadir (H), Izin (I), Sakit (S), atau Alfa (A).",
            "Jangan mengubah nomor NIS maupun baris judul header pada baris 5.",
            "Simpan file (.xlsx) lalu unggah kembali lewat tombol 'Impor Excel' di halaman Presensi.",
          ],
          columnsGuide: [
            {
              kolom: "No & NIS",
              aturan: "Identitas siswa otomatis dari sistem (jangan diubah).",
              contoh: "2024001",
            },
            {
              kolom: "NamaLengkap",
              aturan: "Nama lengkap siswa sesuai kelas (jangan diubah).",
              contoh: "Andi Prasetyo",
            },
            {
              kolom: "StatusKehadiran",
              aturan: "Wajib salah satu dari: Hadir, Izin, Sakit, Alfa (atau singkat H, I, S, A).",
              contoh: "Hadir",
            },
          ],
        }
      );
      toast.success("Template absensi berhasil diunduh!");
    } catch {
      toast.error("Gagal mengunduh template absensi");
    }
  };

  const handleExportData = async () => {
    if (!showGrid || siswaList.length === 0) {
      toast.error("Muat absensi terlebih dahulu untuk mengekspor data");
      return;
    }
    const exportData = siswaList.map((s, i) => ({
      No: i + 1,
      NIS: s.nis,
      NamaLengkap: s.namaLengkap,
      StatusKehadiran: attendanceData[s.studentId] || "Hadir",
    }));
    try {
      await downloadStyledExcel(
        `data_absensi_${selectedKelas}_${selectedMapel}_${tanggal}.xlsx`,
        [
          {
            name: "Absensi",
            title: "Daftar Presensi Kehadiran Siswa",
            theme: "navy",
            metadata: [
              { label: "Kelas", value: selectedKelas },
              { label: "Mata Pelajaran", value: selectedMapel },
              { label: "Tanggal", value: tanggal },
              {
                label: "Ringkasan",
                value: `H:${summary.hadir}  I:${summary.izin}  S:${summary.sakit}  A:${summary.alfa}`,
              },
            ],
            columns: [
              { key: "No", header: "No", width: 6, align: "center" },
              {
                key: "NIS",
                header: "NIS",
                minWidth: 14,
                align: "center",
                numFmt: "@",
              },
              {
                key: "NamaLengkap",
                header: "Nama Lengkap",
                minWidth: 28,
                align: "left",
              },
              {
                key: "StatusKehadiran",
                header: "Status Kehadiran",
                minWidth: 20,
                align: "center",
                semanticStyle: attendanceStatusCellStyle,
              },
            ],
            rows: exportData,
            summaryRow: {
              No: "",
              NIS: "",
              NamaLengkap: `Total: ${siswaList.length} Siswa`,
              StatusKehadiran: `H:${summary.hadir} | I:${summary.izin} | S:${summary.sakit} | A:${summary.alfa}`,
            },
          },
        ]
      );
      toast.success("Data absensi berhasil diekspor!");
    } catch {
      toast.error("Gagal mengekspor data absensi");
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!showGrid || siswaList.length === 0) {
      toast.error("Muat absensi terlebih dahulu sebelum import");
      if (importRef.current) importRef.current.value = "";
      return;
    }
    setImporting(true);
    try {
      const data = await file.arrayBuffer();
      const rows = parseExcelSheetSmart(data, {
        expectedHeaders: ["NIS", "NamaLengkap", "StatusKehadiran", "Status"],
      });

      if (rows.length === 0) {
        toast.error("File kosong atau format tidak sesuai");
        return;
      }

      const statusMap: Record<string, Status> = {};
      const validStatuses = ["Hadir", "Izin", "Sakit", "Alfa"];

      for (const row of rows) {
        const nis = String(row.NIS || row.nis || "")
          .replace(/['"]/g, "")
          .trim();
        const rawStatus = String(
          row.StatusKehadiran ||
          row.Status ||
          row.statusKehadiran ||
          row.status ||
          ""
        ).trim();

        let status: Status = "Hadir";
        if (rawStatus.toUpperCase() === "H" || rawStatus === "Hadir")
          status = "Hadir";
        else if (rawStatus.toUpperCase() === "I" || rawStatus === "Izin")
          status = "Izin";
        else if (rawStatus.toUpperCase() === "S" || rawStatus === "Sakit")
          status = "Sakit";
        else if (rawStatus.toUpperCase() === "A" || rawStatus === "Alfa")
          status = "Alfa";
        else if (validStatuses.includes(rawStatus))
          status = rawStatus as Status;

        const matched = siswaList.find((s) => s.nis === nis);
        if (matched) {
          statusMap[matched.studentId] = status;
        }
      }

      if (Object.keys(statusMap).length === 0) {
        toast.error("Tidak ada NIS yang cocok dengan data siswa di kelas ini");
        return;
      }

      setAttendanceData((prev) => ({ ...prev, ...statusMap }));
      toast.success(
        `${Object.keys(statusMap).length} status kehadiran diimport dari file!`
      );
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Gagal import";
      toast.error(msg);
    } finally {
      setImporting(false);
      if (importRef.current) importRef.current.value = "";
    }
  };

  const handleExportMatrix = () => {
    if (historyData.dates.length === 0 || historyData.records.length === 0) {
      toast.error("Belum ada riwayat absensi untuk diekspor");
      return;
    }
    const rows = historyData.records.map((siswa, idx) => {
      const counts = historyData.dates.reduce(
        (acc, d) => {
          const st = siswa.history[d];
          if (st === "Hadir") acc.h++;
          else if (st === "Izin") acc.i++;
          else if (st === "Sakit") acc.s++;
          else if (st === "Alfa") acc.a++;
          return acc;
        },
        { h: 0, i: 0, s: 0, a: 0 }
      );
      const totalM = counts.h + counts.i + counts.s + counts.a;
      const pct = totalM > 0 ? Math.round((counts.h / totalM) * 100) : 0;

      const rowObj: Record<string, string | number> = {
        No: idx + 1,
        NIS: siswa.nis,
        Nama: siswa.nama,
      };
      historyData.dates.forEach((d) => {
        const code =
          siswa.history[d] === "Hadir"
            ? "H"
            : siswa.history[d] === "Izin"
            ? "I"
            : siswa.history[d] === "Sakit"
            ? "S"
            : siswa.history[d] === "Alfa"
            ? "A"
            : "-";
        rowObj[d] = code;
      });
      rowObj["Total Hadir"] = counts.h;
      rowObj["Total Izin"] = counts.i;
      rowObj["Total Sakit"] = counts.s;
      rowObj["Total Alfa"] = counts.a;
      rowObj["% Kehadiran"] = `${pct}%`;
      return rowObj;
    });

    void downloadStyledExcel(
      `rekap_matriks_${selectedKelas}_${selectedMapel}.xlsx`,
      [
        {
          name: "Rekap Matriks",
          title: "Rekap Matriks Riwayat Kehadiran Siswa",
          theme: "navy",
          landscape: true,
          metadata: [
            { label: "Kelas", value: selectedKelas },
            { label: "Mata Pelajaran", value: selectedMapel },
            { label: "Jumlah Pertemuan", value: `${historyData.dates.length} Sesi` },
          ],
          columns: [
            { key: "No", header: "No", width: 6, align: "center" },
            {
              key: "NIS",
              header: "NIS",
              minWidth: 13,
              align: "center",
              numFmt: "@",
            },
            { key: "Nama", header: "Nama Siswa", minWidth: 25, align: "left" },
            ...historyData.dates.map((d) => ({
              key: d,
              header: d,
              width: 11,
              align: "center" as const,
              semanticStyle: attendanceStatusCellStyle,
            })),
            { key: "Total Hadir", header: "Hadir", width: 9, align: "center" },
            { key: "Total Izin", header: "Izin", width: 8, align: "center" },
            { key: "Total Sakit", header: "Sakit", width: 8, align: "center" },
            { key: "Total Alfa", header: "Alfa", width: 8, align: "center" },
            {
              key: "% Kehadiran",
              header: "% Hadir",
              width: 11,
              align: "center",
              semanticStyle: scoreCellStyle,
            },
          ],
          rows,
        },
      ]
    )
      .then(() => toast.success("Rekap matriks absensi berhasil diekspor!"))
      .catch(() => toast.error("Gagal mengekspor rekap matriks absensi"));
  };

  const totalDatesCount = historyData.dates.length;
  const maxStartIndex = Math.max(0, totalDatesCount - WINDOW_SIZE);
  const safeStartIndex = Math.min(Math.max(0, dateWindowIndex), maxStartIndex);

  const visibleDates = viewAllDates
    ? historyData.dates
    : historyData.dates.slice(safeStartIndex, safeStartIndex + WINDOW_SIZE);

  const currentStartNum = totalDatesCount === 0 ? 0 : safeStartIndex + 1;
  const currentEndNum = viewAllDates
    ? totalDatesCount
    : Math.min(safeStartIndex + WINDOW_SIZE, totalDatesCount);

  const canPrev = !viewAllDates && safeStartIndex > 0;
  const canNext = !viewAllDates && safeStartIndex < maxStartIndex;

  const handlePrevDates = () => {
    setDateWindowIndex((prev) => Math.max(0, prev - WINDOW_SIZE));
  };

  const handleNextDates = () => {
    setDateWindowIndex((prev) => Math.min(maxStartIndex, prev + WINDOW_SIZE));
  };

  const attendanceSummary = useMemo(() => {
    const values = Object.values(attendanceData);
    return {
      hadir: values.filter((s) => s === "Hadir").length,
      izinSakit: values.filter((s) => s === "Izin" || s === "Sakit").length,
      alfa: values.filter((s) => s === "Alfa").length,
    };
  }, [attendanceData]);

  return (
    <ModulePageShell
      title="Presensi & Absensi Siswa"
      eyebrow="Operasional | Portal Admin"
      description="Input dan kelola kehadiran harian siswa per kelas dan mata pelajaran."
      icon={ClipboardCheck}
      theme="navy"
      stats={
        showGrid
          ? [
              {
                label: "Total Siswa",
                value: siswaList.length,
                sublabel: `Kelas ${selectedKelas}`,
              },
              {
                label: "Hadir",
                value: attendanceSummary.hadir,
                sublabel: "Tercatat hadir",
                tone: "emerald",
              },
              {
                label: "Izin & Sakit",
                value: attendanceSummary.izinSakit,
                sublabel: "Tidak hadir berizin",
                tone: attendanceSummary.izinSakit > 0 ? "amber" : "default",
              },
              {
                label: "Alfa",
                value: attendanceSummary.alfa,
                sublabel: "Tanpa keterangan",
                tone: attendanceSummary.alfa > 0 ? "rose" : "default",
              },
            ]
          : [
              {
                label: "Kelas Tersedia",
                value: classes.length,
                sublabel: "Siap dicatat",
              },
              {
                label: "Tanggal Aktif",
                value: formatTanggalID(tanggal),
                sublabel: "WIB",
                tone: "blue",
              },
            ]
      }
      actions={
        showGrid ? (
          <>
            {canRecord && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={handleDownloadTemplate}
              >
                <Download className="h-3.5 w-3.5" /> Template
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={handleExportData}
            >
              <Save className="h-3.5 w-3.5" /> Ekspor Excel
            </Button>
            {canRecord ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => importRef.current?.click()}
                  disabled={importing}
                >
                  {importing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  Impor Excel
                </Button>
                <input
                  ref={importRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={handleImport}
                />
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 bg-white/[0.08] border border-white/15 rounded-xl px-3.5 py-2 text-xs font-medium text-blue-100/90 backdrop-blur-xs">
                Mode Pemantauan
              </span>
            )}
          </>
        ) : !canRecord ? (
          <span className="inline-flex items-center gap-1.5 bg-white/[0.08] border border-white/15 rounded-xl px-3.5 py-2 text-xs font-medium text-blue-100/90 backdrop-blur-xs">
            Mode Pemantauan
          </span>
        ) : undefined
      }
      sheetClassName="p-5 sm:p-6 space-y-6"
      afterSheet={
        <ConfirmDialog
          open={confirmChangeSessionOpen}
          onOpenChange={setConfirmChangeSessionOpen}
          title="Ganti Sesi Presensi?"
          description="Perubahan presensi pada sesi ini belum disimpan. Tetap ganti sesi dan abaikan perubahan?"
          confirmLabel="Ya, Ganti Sesi"
          variant="default"
          onConfirm={() => {
            setConfirmChangeSessionOpen(false);
            setShowGrid(false);
          }}
        />
      }
    >

      {/* Step 1: Select class, mapel & date */}
      <SessionSetup
        active={showGrid}
        icon={ClipboardCheck}
        eyebrow="Langkah 1 dari 2"
        title="Mulai Sesi Presensi Siswa"
        description="Pilih kelas, mata pelajaran, dan tanggal pertemuan untuk membuka lembar pencatatan kehadiran."
        submitLabel="Buka Lembar Presensi"
        onSubmit={handleLoadGrid}
        loading={loading}
        disabled={!selectedKelas}
        onChangeSession={handleChangeSession}
        chips={[
          { label: "Kelas", value: selectedKelas },
          {
            label: "Mapel",
            value:
              selectedMapel === "Umum"
                ? "Absen Pagi (Wali Kelas)"
                : selectedMapel,
          },
          { label: "Tanggal", value: formatTanggalID(tanggal) },
        ]}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Kelas
            </Label>
            <Select
              value={selectedKelas}
              onValueChange={(val) => setSelectedKelas(val || "")}
            >
              <SelectTrigger className="h-9 w-full text-xs">
                <SelectValue placeholder="Pilih Kelas" />
              </SelectTrigger>
              <SelectContent>
                {classes.map((k) => (
                  <SelectItem key={k.id} value={k.namaKelas}>
                    {k.namaKelas}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Mata Pelajaran
            </Label>
            <SearchableSelect
              value={selectedMapel}
              onValueChange={(val) => setSelectedMapel(val || "Umum")}
              options={mapelOptions}
              placeholder="Pilih atau cari mata pelajaran..."
              searchPlaceholder="Ketik nama mapel (mis. Matematika, Avionic)..."
              emptyMessage="Mata pelajaran tidak ditemukan"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold text-slate-700">
              Tanggal Presensi
            </Label>
            {isSunday && (
              <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                Hari Minggu
              </span>
            )}
          </div>
          <Input
            type="date"
            max={getTodayWIB()}
            className={`h-9 w-full bg-white text-xs ${
              isSunday
                ? "border-amber-400 focus-visible:ring-amber-400"
                : "border-slate-200"
            }`}
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
          />
          {isSunday && (
            <p className="flex items-center gap-1 text-[11px] font-normal text-amber-600">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              Tanggal terpilih adalah hari libur (Minggu).
            </p>
          )}
        </div>
      </SessionSetup>

      {/* Step 2: Attendance Grid */}
      {showGrid && (
        <>
          {/* Session Summary Bar */}
          <div className="py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500 mr-1">
                Ringkasan ({siswaList.length} siswa):
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                <span className="w-1.5 h-1.5 rounded-xs bg-emerald-600" />
                Hadir: {summary.hadir}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 tabular-nums">
                <span className="w-1.5 h-1.5 rounded-xs bg-amber-600" />
                Izin: {summary.izin}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 tabular-nums">
                <span className="w-1.5 h-1.5 rounded-xs bg-indigo-600" />
                Sakit: {summary.sakit}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
                <span className="w-1.5 h-1.5 rounded-xs bg-rose-600" />
                Alfa: {summary.alfa}
              </span>
            </div>

            {canRecord && (
            <div className="flex flex-wrap items-center gap-2">
              <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
                <AlertDialogTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      className="bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100 hover:text-rose-800"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Hapus Sesi
                    </Button>
                  }
                />
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Hapus Data Absensi?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Anda yakin ingin menghapus data absensi{" "}
                      <b>{selectedKelas}</b> untuk mapel <b>{selectedMapel}</b>{" "}
                      pada tanggal <b>{tanggal}</b>? Tindakan ini tidak dapat
                      dibatalkan.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={deleting}>
                      Batal
                    </AlertDialogCancel>
                    <AlertDialogAction
                      disabled={deleting}
                      onClick={(e) => {
                        e.preventDefault();
                        handleDelete();
                      }}
                      className="bg-rose-600 hover:bg-rose-700 text-white"
                    >
                      {deleting ? "Menghapus..." : "Ya, Hapus"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={handleMarkAllPresent}
              >
                <CheckCheck className="h-3.5 w-3.5 text-emerald-600" /> Tandai
                Hadir Semua
              </Button>
            </div>
            )}
          </div>

          {/* Grid Table */}
          <div className="border-b border-slate-200 overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 text-xs font-semibold">
                      <th className="px-5 py-3 w-14">No</th>
                      <th className="px-4 py-3 w-28">NIS</th>
                      <th className="px-4 py-3 min-w-[220px] whitespace-nowrap">
                        Nama Siswa
                      </th>
                      <th className="px-5 py-3 text-center">
                        Status Kehadiran
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {siswaList.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-10 text-center text-slate-500 text-xs"
                        >
                          Tidak ada siswa terdaftar di kelas ini.
                        </td>
                      </tr>
                    ) : (
                      siswaList.map((siswa, i) => {
                        const currentStatus =
                          attendanceData[siswa.studentId] || "Hadir";
                        return (
                          <tr
                            key={siswa.studentId}
                            className="group/row transition-colors duration-200 hover:bg-slate-50/90"
                          >
                            <td className="px-5 py-3 text-slate-500 tabular-nums transition-colors">
                              {i + 1}
                            </td>
                            <td className="px-4 py-3 tabular-nums text-slate-600 font-mono transition-colors">
                              {siswa.nis}
                            </td>
                            <td className="px-4 py-3">
                              <span className="font-semibold text-slate-800 transition-colors">
                                {siswa.namaLengkap}
                              </span>
                            </td>
                            <td className="px-5 py-2.5">
                              <div className="flex items-center justify-center gap-1.5">
                                {statusList.map((status) => {
                                  const isActive = currentStatus === status;
                                  return (
                                    <button
                                      key={status}
                                      type="button"
                                      disabled={!canRecord}
                                      onClick={() =>
                                        handleStatusChange(
                                          siswa.studentId,
                                          status
                                        )
                                      }
                                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all disabled:cursor-default disabled:opacity-80 ${isActive
                                          ? statusActiveStyles[status]
                                          : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                                        }`}
                                      aria-label={`Tandai ${siswa.namaLengkap} ${status}`}
                                    >
                                      {status}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

          {/* Save Button */}
          {canRecord && (
          <div className="flex justify-end">
            <Button
              size="lg"
              className="gap-2 w-full sm:w-auto"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {saving ? "Menyimpan..." : "Simpan Semua Absensi"}
            </Button>
          </div>
          )}

          <AttendanceHistoryMatrix
            selectedMapel={
              selectedMapel === "Umum" ? HOMEROOM_ATTENDANCE_LABEL : selectedMapel
            }
            loadingHistory={loadingHistory}
            historyData={historyData}
            windowSize={WINDOW_SIZE}
            viewAllDates={viewAllDates}
            onViewAllDatesChange={setViewAllDates}
            visibleDates={visibleDates}
            currentStartNum={currentStartNum}
            currentEndNum={currentEndNum}
            totalDatesCount={totalDatesCount}
            canPrev={canPrev}
            canNext={canNext}
            onPrevDates={handlePrevDates}
            onNextDates={handleNextDates}
            onExportMatrix={handleExportMatrix}
            statusHistoryBadge={statusHistoryBadge}
          />
        </>
      )}
    </ModulePageShell>
  );
}
