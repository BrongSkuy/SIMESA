"use client";

import React, { useEffect, useState, useRef } from "react";
import {
  Trophy,
  Download,
  Upload,
  FileSpreadsheet,
  Loader2,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Globe,
  Lock,
  Unlock,
  ShieldAlert,
  Printer,
} from "lucide-react";
import { toast } from "sonner";
import {
  downloadStyledExcel,
  podiumRowStyle,
  scoreCellStyle,
} from "@/lib/excel-styled";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import LeaderboardCard, {
  LeaderboardPagination,
  LEADERBOARD_ITEMS_PER_PAGE,
} from "@/components/LeaderboardCard";
import { Button } from "@/components/ui/button";
import {
  CardDescription,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface SpkResult {
  studentId: string;
  nis: string;
  namaLengkap: string;
  kelas: string;
  rawScore: number;
  persentase: number;
  rank: number;
  detailRaw: Record<string, number>;
}

interface ClassRow {
  id: string;
  namaKelas: string;
}

interface MissingCriterion {
  studentId: string;
  studentName: string;
  kelas: string;
  criteriaId: string;
  criteriaName: string;
  reason: string;
}

interface ArchiveRow {
  id: string;
  pathFile: string;
  namaFile: string;
  periode: string;
  uploadedAt: string;
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span
        title="Juara 1 (Emas)"
        className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-500 text-white font-bold text-xs shadow-2xs ring-2 ring-amber-200"
      >
        1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span
        title="Juara 2 (Perak)"
        className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-400 text-white font-bold text-xs shadow-2xs ring-2 ring-slate-200"
      >
        2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span
        title="Juara 3 (Perunggu)"
        className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-700 text-white font-bold text-xs shadow-2xs ring-2 ring-amber-200/80"
      >
        3
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-slate-600 font-semibold text-xs border border-slate-200/80">
      {rank}
    </span>
  );
}

function getPredikatBadge(rawScore: number) {
  if (rawScore >= 0.9) {
    return {
      label: "Sangat Baik",
      className:
        "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (rawScore >= 0.8) {
    return {
      label: "Baik",
      className:
        "bg-blue-50 text-blue-700 border-blue-200",
    };
  }
  return {
    label: "Cukup",
    className:
      "bg-slate-100 text-slate-700 border-slate-200",
  };
}

export default function AdminLeaderboardPage() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const { access } = useModuleAccess();
  const canPublishSpk = access.canPublishSpk;
  const [activeTab, setActiveTab] = useState("umum");
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SpkResult[]>([]);
  const [validation, setValidation] = useState<{
    isValid: boolean;
    missing: MissingCriterion[];
  } | null>(null);
  const [publishStatus, setPublishStatus] = useState<{
    periode: string;
    isPublished: boolean;
    publishedAt: string | null;
    publishedBy: string | null;
  } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [showMissingDialog, setShowMissingDialog] = useState(false);

  const [archives, setArchives] = useState<ArchiveRow[]>([]);
  const [deleteArchiveTarget, setDeleteArchiveTarget] = useState<{
    id: string;
    namaFile: string;
  } | null>(null);
  const [deletingArchive, setDeletingArchive] = useState(false);
  const archiveRef = useRef<HTMLInputElement>(null);

  const fetchArchives = async () => {
    try {
      const r = await fetch("/api/spk/archives");
      if (r.ok) {
        const rows = await r.json();
        setArchives(Array.isArray(rows) ? rows : []);
      }
    } catch (e) {
      console.error("Gagal memuat arsip", e);
    }
  };

  const fetchPublishStatus = async () => {
    try {
      const r = await fetch("/api/spk/publish");
      const res = await r.json();
      setPublishStatus(res);
    } catch (e) {
      console.error("Gagal mengambil status publikasi", e);
    }
  };

  useEffect(() => {
    fetch("/api/classes")
      .then((r) => r.json())
      .then((d) => setClasses(Array.isArray(d) ? d : []))
      .catch(() => {});
    fetchPublishStatus();
    fetchArchives();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
    setLoading(true);
    const targetKelas =
      activeTab === "umum" ||
      activeTab === "kelas" ||
      activeTab === "angkatan"
        ? "umum"
        : activeTab;
    fetch(`/api/spk/calculate?kelas=${encodeURIComponent(targetKelas)}`)
      .then((r) => r.json())
      .then((res) => {
        setData(res.results || []);
        setValidation(res.validation || null);
        setLoading(false);
      })
      .catch(() => {
        toast.error("Gagal memuat SPK");
        setLoading(false);
      });
  }, [activeTab]);

  const handlePublish = async () => {
    if (!publishStatus) return;
    setPublishing(true);
    try {
      const r = await fetch("/api/spk/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periode: publishStatus.periode,
        }),
      });
      const res = await r.json();
      if (!r.ok) {
        if (res.missing) {
          setValidation({ isValid: false, missing: res.missing });
        }
        toast.error(res.error || "Gagal mempublikasikan leaderboard");
      } else {
        toast.success(res.message || "Leaderboard berhasil dipublikasikan!");
        fetchPublishStatus();
      }
    } catch {
      toast.error("Terjadi kesalahan sistem saat mempublikasikan.");
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    if (!publishStatus) return;
    setPublishing(true);
    try {
      const r = await fetch(
        `/api/spk/publish?periode=${encodeURIComponent(publishStatus.periode)}`,
        {
          method: "DELETE",
        }
      );
      const res = await r.json();
      if (!r.ok) {
        toast.error(res.error || "Gagal membatalkan publikasi");
      } else {
        toast.success(res.message || "Publikasi berhasil dibatalkan!");
        fetchPublishStatus();
      }
    } catch {
      toast.error("Terjadi kesalahan sistem saat membatalkan publikasi.");
    } finally {
      setPublishing(false);
    }
  };

  const handleExport = async () => {
    if (data.length === 0) return;
    const rows = data.map((d) => ({
      Rank: d.rank,
      NIS: d.nis,
      NamaSiswa: d.namaLengkap,
      Kelas: d.kelas,
      SkorSPK_Persen: `${d.persentase}%`,
      RawScore: Number(d.rawScore.toFixed(4)),
    }));
    try {
      await downloadStyledExcel(`Leaderboard_${activeTab}_SPK.xlsx`, [
        {
          name: `Leaderboard ${activeTab}`,
          title:
            activeTab === "umum"
              ? "Peringkat Umum Siswa Berprestasi (SPK SAW)"
              : `Peringkat Siswa Berprestasi Kelas ${activeTab}`,
          theme: "royal",
          metadata: [
            {
              label: "Periode",
              value: publishStatus?.periode || "Semester Aktif",
            },
            {
              label: "Cakupan",
              value: activeTab === "umum" ? "Seluruh Kelas" : `Kelas ${activeTab}`,
            },
            { label: "Total Peserta", value: `${data.length} Siswa` },
          ],
          columns: [
            { key: "Rank", header: "Peringkat", width: 12, align: "center" },
            {
              key: "NIS",
              header: "NIS",
              minWidth: 14,
              align: "center",
              numFmt: "@",
            },
            {
              key: "NamaSiswa",
              header: "Nama Lengkap Siswa",
              minWidth: 28,
              align: "left",
            },
            { key: "Kelas", header: "Kelas", width: 12, align: "center" },
            {
              key: "SkorSPK_Persen",
              header: "Skor Prestasi (%)",
              width: 18,
              align: "center",
              semanticStyle: scoreCellStyle,
            },
            {
              key: "RawScore",
              header: "Skor SAW",
              width: 14,
              align: "center",
              numFmt: "0.0000",
            },
          ],
          rows,
          rowStyle: (row) => podiumRowStyle(row.Rank),
          footerNote:
            "Baris berwarna emas, perak, dan perunggu menandakan Peringkat 1, 2, dan 3 berdasarkan perhitungan SPK SAW.",
        },
      ]);
      toast.success("Data leaderboard berhasil diekspor!");
    } catch {
      toast.error("Gagal mengekspor data leaderboard");
    }
  };

  const handleExportPDF = () => {
    window.print();
  };

  // Ekspor daftar penilaian kosong ke Excel (.xlsx) dengan kop formal
  const handleExportMissingExcel = async () => {
    if (!validation?.missing || validation.missing.length === 0) {
      toast.error("Tidak ada data penilaian kosong untuk diunduh.");
      return;
    }

    const periode = publishStatus?.periode || "Semester Aktif";
    const safePeriode = periode.replace(/[/\\?%*:|"<> ]/g, "_");
    const fileName = `Daftar_Penilaian_Kosong_SMK_Dirgantara_${safePeriode}.xlsx`;

    try {
      await downloadStyledExcel(fileName, [
        {
          name: "Penilaian Kosong",
          title: "Daftar Penilaian Belum Lengkap (SPK SAW)",
          theme: "royal",
          landscape: true,
          metadata: [
            { label: "Periode Semester", value: periode },
            {
              label: "Total Belum Lengkap",
              value: `${validation.missing.length} Item`,
            },
          ],
          columns: [
            { key: "No", header: "No", width: 6, align: "center" },
            {
              key: "Siswa",
              header: "Siswa / Cakupan",
              minWidth: 28,
              align: "left",
            },
            { key: "Kelas", header: "Kelas", width: 13, align: "center" },
            {
              key: "Kriteria",
              header: "Kriteria / Mata Pelajaran",
              minWidth: 34,
              align: "left",
              wrapText: true,
            },
            {
              key: "Status",
              header: "Status & Penyebab",
              minWidth: 34,
              align: "left",
              wrapText: true,
              semanticStyle: () => ({
                fillArgb: "FFFFF7ED",
                fontArgb: "FF9A3412",
              }),
            },
          ],
          rows: validation.missing.map((item, index) => ({
            No: index + 1,
            Siswa: item.studentName,
            Kelas: item.kelas,
            Kriteria: item.criteriaName,
            Status: item.reason,
          })),
          footerNote:
            "Mohon Bapak/Ibu Guru pengajar atau Wali Kelas melengkapi item penilaian di atas sebelum perilisan leaderboard resmi.",
        },
      ]);
      toast.success("Berhasil mengunduh daftar penilaian kosong (.xlsx)!");
    } catch {
      toast.error("Gagal mengunduh daftar penilaian kosong");
    }
  };

  const handleUploadArsip = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) {
        toast.error("Gagal membaca berkas arsip.");
        return;
      }
      try {
        const r = await fetch("/api/spk/archives", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            namaFile: file.name,
            pathFile: dataUrl,
            periode: publishStatus?.periode || "Semester Aktif",
          }),
        });
        const res = await r.json();
        if (!r.ok) {
          toast.error(res.error || "Gagal menyimpan arsip ke database.");
        } else {
          setArchives((prev) => [res, ...prev]);
          toast.success(`Arsip ${file.name} berhasil disimpan ke database!`);
        }
      } catch {
        toast.error("Terjadi kesalahan saat mengunggah arsip.");
      }
    };
    reader.readAsDataURL(file);
    if (archiveRef.current) archiveRef.current.value = "";
  };

  const handleDeleteArsip = (id: string, namaFile: string) => {
    setDeleteArchiveTarget({ id, namaFile });
  };

  const executeDeleteArsip = async () => {
    if (!deleteArchiveTarget) return;
    setDeletingArchive(true);
    try {
      const r = await fetch(
        `/api/spk/archives?id=${encodeURIComponent(deleteArchiveTarget.id)}`,
        {
          method: "DELETE",
        }
      );
      if (!r.ok) {
        const res = await r.json().catch(() => ({}));
        toast.error(res.error || "Gagal menghapus arsip.");
        return;
      }
      setArchives((prev) =>
        prev.filter((arc) => arc.id !== deleteArchiveTarget.id)
      );
      setDeleteArchiveTarget(null);
      toast.success("Arsip berhasil dihapus dari database.");
    } catch {
      toast.error("Terjadi kesalahan saat menghapus arsip.");
    } finally {
      setDeletingArchive(false);
    }
  };

  const handleDownloadArsip = (arc: ArchiveRow) => {
    if (!arc.pathFile) {
      toast.info(
        `File ${arc.namaFile} tidak memiliki isi berkas untuk diunduh.`
      );
      return;
    }
    const a = document.createElement("a");
    a.href = arc.pathFile;
    a.download = arc.namaFile;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success(`Berhasil mengunduh ${arc.namaFile}`);
  };

  const hasMissing = validation ? !validation.isValid : false;

  return (
    <ModulePageShell
      title="Peringkat Leaderboard & Arsip SPK"
      eyebrow="SPK SAW | Portal Admin"
      description="Pemeringkatan siswa berprestasi berbasis Simple Additive Weighting (SAW) dan manajemen publikasi semester."
      icon={Trophy}
      theme="royal"
      tabsLabel="Filter peringkat per kelas"
      tabs={[
        { key: "umum", label: "Peringkat Umum" },
        ...classes.map((c) => ({
          key: c.namaKelas,
          label: `Kelas ${c.namaKelas}`,
        })),
      ]}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      stats={[
        {
          label: "Periode Aktif",
          value: publishStatus?.periode || "Aktif",
          sublabel: "Tahun ajaran berjalan",
        },
        {
          label: "Status Rilis",
          value: publishStatus?.isPublished ? "Terpublikasi" : "Mode Draf",
          sublabel: publishStatus?.isPublished
            ? "Terbuka di portal siswa"
            : "Internal admin",
          tone: publishStatus?.isPublished ? "emerald" : "amber",
        },
        {
          label: "Siswa Terperingkat",
          value: loading ? "..." : data.length,
          sublabel: activeTab === "umum" ? "Semua kelas" : `Kelas ${activeTab}`,
          tone: "blue",
        },
        {
          label: "Arsip Rapor",
          value: archives.length,
          sublabel: "Dokumen tersimpan",
        },
      ]}
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 hide-on-print"
            onClick={handleExport}
            disabled={data.length === 0}
          >
            <Download className="h-3.5 w-3.5" /> Ekspor Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 hide-on-print"
            onClick={handleExportPDF}
            disabled={data.length === 0}
          >
            <Printer className="h-3.5 w-3.5" /> Cetak PDF
          </Button>
        </>
      }
      sheetClassName="p-5 sm:p-6 space-y-6"
      afterSheet={
        <ConfirmDialog
          open={Boolean(deleteArchiveTarget)}
          onOpenChange={(open) => {
            if (!open) setDeleteArchiveTarget(null);
          }}
          title="Hapus Arsip Nilai Rapor?"
          description={
            deleteArchiveTarget
              ? `Arsip ${deleteArchiveTarget.namaFile} akan dihapus permanen dari database.`
              : ""
          }
          confirmLabel="Ya, Hapus Arsip"
          variant="destructive"
          loading={deletingArchive}
          onConfirm={executeDeleteArsip}
        />
      }
    >

      <style
        dangerouslySetInnerHTML={{
          __html: `
        @media print {
          header, nav, footer, .hide-on-print { display: none !important; }
          .print-area {
            position: static !important;
            width: 100% !important;
            border: none !important;
            box-shadow: none !important;
          }
        }
      `,
        }}
      />

      {/* Publication Status & Control Banner */}
      {publishStatus && (
        <div className="py-4 border-b border-slate-200 hide-on-print">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                  Periode: {publishStatus.periode}
                </span>
                {publishStatus.isPublished ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Globe className="h-3 w-3" /> Terpublikasi Resmi
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                    <Lock className="h-3 w-3" /> Mode Draf (Internal Admin)
                  </span>
                )}
              </div>

              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                Kontrol Publikasi & Validasi Kelayakan SPK SAW
              </h3>
              <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
                {publishStatus.isPublished
                  ? "Peringkat resmi telah dipublikasikan. Seluruh akun Guru dan Siswa dapat meninjau hasil leaderboard periode ini."
                  : "Leaderboard masih terkunci dari portal Guru dan Siswa. Pastikan seluruh penilaian kriteria lengkap 100% sebelum merilis peringkat resmi."}
              </p>
            </div>

            {/* Controls */}
            {canPublishSpk ? (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              {publishStatus.isPublished ? (
                <AlertDialog>
                  <AlertDialogTrigger
                    render={
                      <Button
                        variant="outline"
                        className="border-rose-200 text-rose-700 hover:bg-rose-50"
                      >
                        <Lock className="mr-2 h-3.5 w-3.5" /> Batalkan Publikasi
                      </Button>
                    }
                  />
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle className="flex items-center gap-2 text-slate-900">
                        <ShieldAlert className="h-5 w-5 text-rose-600" />
                        Batalkan Publikasi Leaderboard?
                      </AlertDialogTitle>
                      <AlertDialogDescription className="text-slate-500 leading-relaxed text-xs">
                        Tindakan ini akan menarik kembali peringkat resmi untuk
                        periode{" "}
                        <strong className="text-slate-800">
                          {publishStatus.periode}
                        </strong>
                        . Siswa dan guru tidak akan dapat melihat leaderboard
                        hingga dirilis kembali.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Batal</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={handleUnpublish}
                        className="bg-rose-600 hover:bg-rose-700 text-white font-medium"
                        disabled={publishing}
                      >
                        {publishing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />
                        ) : null}
                        Ya, Tarik Publikasi
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              ) : (
                <AlertDialog>
                  <AlertDialogTrigger
                    render={
                      <Button
                        className="font-semibold"
                        disabled={hasMissing}
                      >
                        <Unlock className="mr-2 h-3.5 w-3.5" /> Publikasikan
                        Leaderboard
                      </Button>
                    }
                  />
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle className="flex items-center gap-2 text-slate-900">
                        <Trophy className="h-5 w-5 text-blue-600" />
                        Publikasikan Peringkat Semester Resmi?
                      </AlertDialogTitle>
                      <AlertDialogDescription className="text-slate-500 leading-relaxed text-xs">
                        Tindakan ini akan mengunci kalkulasi SPK SAW saat ini
                        dan menyimpannya sebagai hasil resmi untuk periode{" "}
                        <strong className="text-slate-800">
                          {publishStatus.periode}
                        </strong>
                        .
                        <span className="block mt-2 font-medium text-emerald-600">
                          Seluruh data kriteria telah tervalidasi 100% lengkap
                          untuk setiap siswa.
                        </span>
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Batal</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={handlePublish}
                        className="bg-blue-600 hover:bg-blue-700 text-white font-medium"
                        disabled={publishing}
                      >
                        {publishing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />
                        ) : null}
                        Konfirmasi & Rilis
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 shrink-0">
                Mode Pemantauan (Hanya Baca)
              </span>
            )}
          </div>

          {/* Validation Notice Panel inside Status card */}
          {hasMissing && !publishStatus.isPublished && (
            <div className="mt-5 p-4 rounded-xl bg-amber-50 border border-amber-200/90 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex gap-3 items-start">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-amber-900">
                    Validasi Kriteria Belum Lengkap ({validation?.missing.length}{" "}
                    Item Kosong)
                  </h4>
                  <p className="text-xs text-amber-800/90 leading-relaxed mt-0.5">
                    Beberapa nilai kriteria manual belum diinput oleh guru atau
                    siswa belum tercatat pada presensi periode aktif.
                  </p>
                </div>
              </div>

              <Dialog
                open={showMissingDialog}
                onOpenChange={setShowMissingDialog}
              >
                <DialogTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      className="bg-white border-amber-300 text-amber-900 hover:bg-amber-100 hover:border-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Lihat Rincian Kosong
                    </Button>
                  }
                />
                <DialogContent className="sm:max-w-2xl">
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-slate-900">
                      <AlertTriangle className="h-5 w-5 text-amber-500" />
                      Daftar Penilaian Kosong (SPK SAW)
                    </DialogTitle>
                    <DialogDescription className="text-slate-500 text-xs">
                      Item penilaian berikut belum dilengkapi untuk semester
                      aktif ({publishStatus.periode}). Lengkapi seluruh item
                      sebelum merilis leaderboard resmi.
                    </DialogDescription>
                  </DialogHeader>

                  <div className="my-3 border border-slate-200 rounded-lg max-h-[300px] overflow-y-auto bg-white">
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-slate-50">
                        <TableRow>
                          <TableHead className="py-2.5 pl-4">Siswa</TableHead>
                          <TableHead className="py-2.5">Kelas</TableHead>
                          <TableHead className="py-2.5">Kriteria</TableHead>
                          <TableHead className="py-2.5 pr-4">
                            Status dan Penyebab
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {validation?.missing.map((item, idx) => (
                          <TableRow key={idx}>
                            <TableCell className="font-semibold py-2 pl-4 text-slate-800">
                              {item.studentName}
                            </TableCell>
                            <TableCell className="py-2">
                              <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                                {item.kelas}
                              </span>
                            </TableCell>
                            <TableCell className="py-2 font-medium text-slate-700">
                              {item.criteriaName}
                            </TableCell>
                            <TableCell className="py-2 pr-4 text-amber-700 font-mono text-xs">
                              {item.reason}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <DialogFooter className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
                    <div className="text-xs text-slate-500 text-left">
                      Total:{" "}
                      <span className="font-semibold text-slate-800 font-mono">
                        {validation?.missing?.length || 0}
                      </span>{" "}
                      item belum lengkap
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs gap-1.5 border-emerald-600/40 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 font-medium"
                      onClick={handleExportMissingExcel}
                      disabled={!validation?.missing || validation.missing.length === 0}
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      Unduh Excel (.xlsx)
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          )}

          {!hasMissing && !publishStatus.isPublished && (
            <div className="mt-5 p-4 rounded-xl bg-emerald-50 border border-emerald-200/90 flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-emerald-900">
                  Validasi Penilaian Lengkap (100%)
                </h4>
                <p className="text-xs text-emerald-800/90 leading-relaxed mt-0.5">
                  Seluruh kriteria manual dan otomatis telah terisi untuk setiap
                  siswa. Hasil perhitungan SPK SAW siap dipublikasikan.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main calculation preview container */}
      <div className="print-area rounded-2xl border-2 border-amber-300/80 bg-white shadow-[0_4px_30px_rgba(245,158,11,0.09)] overflow-hidden">
        {/* Top Championship Gold Ribbon Bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-amber-400 via-yellow-300 via-amber-400 to-amber-500" />

        <div className="p-5 sm:p-6 space-y-5">
          {/* Centered Festive Prestigious Masthead */}
          <LeaderboardCard
            title={
              activeTab === "umum"
                ? "Tabel Peringkat Siswa Berprestasi"
                : `Peringkat Siswa Kelas ${activeTab}`
            }
            subtitle={
              publishStatus
                ? `Kalkulasi normalisasi matriks multi-kriteria real-time metode SAW`
                : "Kalkulasi normalisasi matriks SPK..."
            }
            period={publishStatus?.periode || "Aktif"}
            badgeMethod="Metode SAW Multi-Kriteria"
            activeTab={activeTab}
            onTabChange={setActiveTab}
            classes={classes}
          />
        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex py-16 justify-center">
              <Loader2 className="animate-spin h-7 w-7 text-blue-600" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="border-b border-slate-100 bg-slate-50/60 hover:bg-slate-50/60">
                  <TableHead className="w-20 pl-6 font-semibold text-slate-600">Peringkat</TableHead>
                  <TableHead className="font-semibold text-slate-600">Siswa</TableHead>
                  <TableHead className="font-semibold text-slate-600">Kelas</TableHead>
                  <TableHead className="font-semibold text-slate-600">Nilai SAW (V)</TableHead>
                  <TableHead className="text-center font-semibold text-slate-600">Persentase</TableHead>
                  <TableHead className="text-right pr-6 font-semibold text-slate-600">
                    Predikat
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.length > 0 ? (
                  data
                    .slice(
                      (currentPage - 1) * LEADERBOARD_ITEMS_PER_PAGE,
                      currentPage * LEADERBOARD_ITEMS_PER_PAGE
                    )
                    .map((entry) => {
                    const predikat = getPredikatBadge(entry.rawScore);
                    const pct = Math.min(
                      100,
                      Math.max(0, Math.round(entry.rawScore * 100))
                    );
                    const rowAccent =
                      entry.rank === 1
                        ? "bg-amber-50/40"
                        : entry.rank === 2
                        ? "bg-slate-50/60"
                        : entry.rank === 3
                        ? "bg-amber-50/20"
                        : "";
                    return (
                      <TableRow
                        key={entry.studentId}
                        className={`group/row transition-colors duration-200 hover:bg-slate-50/90 border-b border-slate-100 last:border-0 ${rowAccent}`}
                      >
                        <TableCell className="pl-6">
                          <RankBadge rank={entry.rank} />
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <p className="font-semibold text-slate-900 text-sm transition-colors">
                                {entry.namaLengkap}
                              </p>
                              {entry.rank === 1 && (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-sm bg-amber-100 text-amber-800 border border-amber-300/80 transition-colors">
                                  Top 1
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 tabular-nums transition-colors">
                              NIS: {entry.nis}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 transition-colors">
                            {entry.kelas}
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 tabular-nums transition-colors">
                              {entry.rawScore.toFixed(4)}
                            </span>
                            <div className="w-16 bg-slate-100 h-1.5 rounded-full overflow-hidden hidden sm:block transition-colors">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  entry.rank === 1
                                    ? "bg-gradient-to-r from-amber-400 to-amber-600"
                                    : entry.rank <= 3
                                    ? "bg-gradient-to-r from-blue-600 to-amber-500"
                                    : "bg-[#1e3a8a] "
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-center font-semibold text-blue-700 tabular-nums transition-colors">
                          {entry.persentase}%
                        </TableCell>
                        <TableCell className="text-right pr-6">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border transition-colors ${predikat.className}`}
                          >
                            {predikat.label}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-center py-10 text-slate-500"
                    >
                      Belum ada data perhitungan SPK untuk filter ini.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </div>
        {!loading && data.length > 0 && (
          <LeaderboardPagination
            currentPage={currentPage}
            totalItems={data.length}
            itemsPerPage={LEADERBOARD_ITEMS_PER_PAGE}
            onPageChange={setCurrentPage}
          />
        )}
        </div>
      </div>

      {/* Archives */}
      <div className="hide-on-print pt-2 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <CardTitle className="text-sm font-semibold text-slate-900">
              Arsip Dokumen Historis (Tahun Ajaran)
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Simpan dan unduh salinan berkas rekapitulasi semester sebelumnya
            </CardDescription>
          </div>
          {canPublishSpk && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => archiveRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5 text-slate-500" /> Unggah Arsip
              </Button>
              <input
                ref={archiveRef}
                type="file"
                accept=".xlsx,.pdf,.csv"
                className="hidden"
                onChange={handleUploadArsip}
              />
            </>
          )}
        </div>
        <div className="pt-2">
          <div className="space-y-3">
            {archives.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 bg-slate-50/50 border-y border-slate-200">
                Belum ada dokumen arsip dari semester sebelumnya yang diunggah.
              </div>
            ) : (
              archives.map((arc) => (
                <div
                  key={arc.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 py-3.5 transition-colors hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 border border-emerald-200 shrink-0">
                      <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        {arc.namaFile}
                      </p>
                      <p className="text-xs text-slate-500">
                        Periode: {arc.periode} · Diunggah:{" "}
                        {(() => {
                          const d = new Date(arc.uploadedAt);
                          return isNaN(d.getTime())
                            ? arc.uploadedAt
                            : d.toLocaleDateString("id-ID", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              });
                        })()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {canPublishSpk && (
                      <Button
                        variant="destructive"
                        size="xs"
                        className="gap-1"
                        onClick={() => handleDeleteArsip(arc.id, arc.namaFile)}
                      >
                        <Trash2 className="h-3 w-3" /> Hapus
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="xs"
                      className="gap-1"
                      onClick={() => handleDownloadArsip(arc)}
                    >
                      <Download className="h-3 w-3" /> Unduh
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </ModulePageShell>
  );
}
