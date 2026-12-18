"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  downloadStyledExcel,
  parseExcelSheetSmart,
  statusBadgeCellStyle,
} from "@/lib/excel-styled";
import {
  Users,
  Plus,
  Upload,
  Search,
  Edit,
  Trash2,
  Download,
  Filter,
  Loader2,
  Camera,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { compressImage } from "@/lib/image-compress";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface StudentRow {
  id: string;
  userId: string;
  nis: string;
  namaLengkap: string;
  kelas: string;
  angkatan: string;
  jenisKelamin: "L" | "P";
  status: "aktif" | "nonaktif";
  foto?: string | null;
  namaOrtu?: string | null;
  noWaOrtu?: string | null;
  waOptIn?: boolean;
}

interface KelasRow {
  id: string;
  namaKelas: string;
  tingkat: string;
  waliKelas: string | null;
}

function getInitials(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "S"
  );
}

export default function AdminSiswaPage() {
  const { access } = useModuleAccess();
  const canEdit = access.canEditMasterData;
  const canPreviewParentMonitoring =
    access.isAdmin || access.isExecutiveReadOnly;
  const showActionColumn = canEdit || canPreviewParentMonitoring;
  const [search, setSearch] = useState("");
  const [filterKelas, setFilterKelas] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<KelasRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const ITEMS_PER_PAGE = 15;

  // Form state
  const [formNis, setFormNis] = useState("");
  const [formNama, setFormNama] = useState("");
  const [formKelas, setFormKelas] = useState("");
  const [formAngkatan, setFormAngkatan] = useState("2024");
  const [formJk, setFormJk] = useState("");
  const [formStatus, setFormStatus] = useState("aktif");
  const [formFoto, setFormFoto] = useState<string | null>(null);
  const [formNamaOrtu, setFormNamaOrtu] = useState("");
  const [formNoWaOrtu, setFormNoWaOrtu] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const editPhotoInputRef = useRef<HTMLInputElement>(null);

  const fetchData = useCallback(async () => {
    try {
      const [studentsRes, classesRes] = await Promise.all([
        fetch("/api/students"),
        fetch("/api/classes"),
      ]);
      const studentsData = await studentsRes.json();
      const classesData = await classesRes.json();
      setStudents(Array.isArray(studentsData) ? studentsData : []);
      setClasses(Array.isArray(classesData) ? classesData : []);
    } catch {
      toast.error("Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filtered = students.filter((s) => {
    const matchSearch =
      s.namaLengkap.toLowerCase().includes(search.toLowerCase()) ||
      s.nis.includes(search);
    const matchKelas = filterKelas === "all" || s.kelas === filterKelas;
    return matchSearch && matchKelas;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedStudents = filtered.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filterKelas]);

  const resetForm = () => {
    setFormNis("");
    setFormNama("");
    setFormKelas("");
    setFormAngkatan("2024");
    setFormJk("");
    setFormStatus("aktif");
    setFormFoto(null);
    setFormNamaOrtu("");
    setFormNoWaOrtu("");
    setEditId(null);
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImage(file, 360, 0.85);
      setFormFoto(compressed);
      toast.success("Foto profil siap disimpan");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal memproses gambar";
      toast.error(msg);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCreate = async () => {
    if (!formNis || !formNama || !formKelas || !formJk) {
      toast.error("Semua field wajib diisi");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nis: formNis,
          namaLengkap: formNama,
          kelas: formKelas,
          angkatan: formAngkatan,
          jenisKelamin: formJk,
          foto: formFoto,
          namaOrtu: formNamaOrtu.trim() || null,
          noWaOrtu: formNoWaOrtu.trim() || null,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error);
      }

      toast.success("Data siswa berhasil ditambahkan!");
      setDialogOpen(false);
      resetForm();
      fetchData();
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : "Gagal menambahkan siswa";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (siswa: StudentRow) => {
    setEditId(siswa.id);
    setFormNis(siswa.nis);
    setFormNama(siswa.namaLengkap);
    setFormKelas(siswa.kelas);
    setFormAngkatan(siswa.angkatan);
    setFormJk(siswa.jenisKelamin);
    setFormStatus(siswa.status);
    setFormFoto(siswa.foto || null);
    setFormNamaOrtu(siswa.namaOrtu || "");
    setFormNoWaOrtu(siswa.noWaOrtu || "");
    setEditOpen(true);
  };

  const handleEdit = async () => {
    if (!editId || !formNama || !formKelas || !formJk) {
      toast.error("Semua field wajib diisi");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/students/${editId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nis: formNis,
          namaLengkap: formNama,
          kelas: formKelas,
          angkatan: formAngkatan,
          jenisKelamin: formJk,
          status: formStatus,
          foto: formFoto,
          namaOrtu: formNamaOrtu.trim() || null,
          noWaOrtu: formNoWaOrtu.trim() || null,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Gagal mengupdate");
      }

      toast.success("Data siswa berhasil diperbarui!");
      setEditOpen(false);
      resetForm();
      fetchData();
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : "Gagal mengupdate siswa";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/students/${deleteTarget.id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Gagal menghapus");
      }

      toast.success(`Data ${deleteTarget.namaLengkap} berhasil dihapus!`);
      setDeleteTarget(null);
      fetchData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal menghapus data siswa";
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadTemplate = async () => {
    const classNames = classes.map((c) => c.namaKelas).filter(Boolean);
    const defaultKelas = classNames[0] || "X-A";
    const templateData = [
      {
        NIS: "2024001",
        NamaLengkap: "Contoh Nama Siswa",
        Kelas: defaultKelas,
        Angkatan: "2024",
        JenisKelamin: "L",
        NamaOrtu: "Bapak Ziyad",
        NoWaOrtu: "628815372813",
      },
    ];
    try {
      await downloadStyledExcel(
        "template_data_siswa.xlsx",
        [
          {
            name: "Data Siswa",
            title: "Template Impor Data Siswa Baru",
            theme: "navy",
            metadata: [
              { label: "Total Kelas Terdaftar", value: `${classNames.length} Kelas` },
              { label: "Format", value: "Isi mulai baris 6 (hapus/timpa baris contoh)" },
            ],
            columns: [
              {
                key: "NIS",
                header: "NIS",
                minWidth: 16,
                align: "center",
                numFmt: "@",
                isInputColumn: true,
              },
              {
                key: "NamaLengkap",
                header: "NamaLengkap",
                minWidth: 28,
                align: "left",
                isInputColumn: true,
              },
              {
                key: "Kelas",
                header: "Kelas",
                minWidth: 14,
                align: "center",
                isInputColumn: true,
                ...(classNames.length > 0
                  ? {
                      validation: {
                        type: "list" as const,
                        options: classNames,
                        promptTitle: "Pilih Kelas",
                        prompt: "Pilih kelas yang sudah terdaftar di SIMESA.",
                        errorTitle: "Kelas Tidak Terdaftar",
                        error: "Gunakan nama kelas yang terdaftar di sistem.",
                      },
                    }
                  : {}),
              },
              {
                key: "Angkatan",
                header: "Angkatan",
                minWidth: 14,
                align: "center",
                numFmt: "@",
                isInputColumn: true,
              },
              {
                key: "JenisKelamin",
                header: "JenisKelamin",
                minWidth: 16,
                align: "center",
                isInputColumn: true,
                validation: {
                  type: "list",
                  options: ["L", "P"],
                  promptTitle: "Jenis Kelamin",
                  prompt: "Pilih L (Laki-laki) atau P (Perempuan).",
                  errorTitle: "Format Salah",
                  error: "Gunakan L untuk Laki-laki atau P untuk Perempuan.",
                },
              },
              {
                key: "NamaOrtu",
                header: "NamaOrtu",
                minWidth: 22,
                align: "left",
                isInputColumn: true,
              },
              {
                key: "NoWaOrtu",
                header: "NoWaOrtu",
                minWidth: 18,
                align: "center",
                numFmt: "@",
                isInputColumn: true,
              },
            ],
            rows: templateData,
            extraInputRows: 25,
            footerNote:
              "Timpa baris contoh di baris 6 dengan data siswa sebenarnya. Jangan mengubah nama header pada baris 5.",
          },
        ],
        {
          title: "Panduan Pengisian Template Data Siswa",
          theme: "navy",
          steps: [
            "Buka sheet 'Data Siswa' lalu ganti baris contoh (baris 6) dengan data siswa sebenarnya.",
            "Tambahkan siswa baru pada baris kuning yang sudah disiapkan di bawahnya.",
            "Gunakan dropdown Excel pada kolom 'Kelas' dan 'JenisKelamin' agar tidak terjadi salah ketik.",
            "Simpan berkas (.xlsx), lalu unggah melalui tombol 'Impor Excel' di halaman Data Siswa.",
          ],
          columnsGuide: [
            {
              kolom: "NIS",
              aturan: "Nomor Induk Siswa unik (wajib diisi, tidak boleh duplikat).",
              contoh: "2024001",
            },
            {
              kolom: "NamaLengkap",
              aturan: "Nama lengkap peserta didik.",
              contoh: "Putri Ayu Wulandari",
            },
            {
              kolom: "Kelas",
              aturan: "Nama kelas aktif sesuai Data Kelas SIMESA.",
              contoh: defaultKelas,
            },
            {
              kolom: "Angkatan",
              aturan: "Tahun masuk siswa (4 digit).",
              contoh: "2024",
            },
            {
              kolom: "JenisKelamin",
              aturan: "Wajib 'L' (Laki-laki) atau 'P' (Perempuan).",
              contoh: "L",
            },
            {
              kolom: "NamaOrtu",
              aturan: "Opsional. Nama orang tua atau wali siswa.",
              contoh: "Bapak Ziyad",
            },
            {
              kolom: "NoWaOrtu",
              aturan: "Opsional. Nomor WhatsApp orang tua (format 628... atau 08...).",
              contoh: "628815372813",
            },
          ],
        }
      );
      toast.success("Template berhasil diunduh!");
    } catch {
      toast.error("Gagal mengunduh template data siswa");
    }
  };

  const handleExportData = async () => {
    if (filtered.length === 0) {
      toast.error("Tidak ada data siswa untuk diekspor");
      return;
    }
    const exportRows = filtered.map((s, i) => ({
      No: i + 1,
      NIS: s.nis,
      NamaLengkap: s.namaLengkap,
      Kelas: s.kelas,
      Angkatan: s.angkatan,
      JenisKelamin: s.jenisKelamin,
      NamaOrtu: s.namaOrtu || "-",
      NoWaOrtu: s.noWaOrtu || "-",
      Status: s.status,
    }));
    try {
      await downloadStyledExcel("Data_Siswa_Export.xlsx", [
        {
          name: "Data Siswa",
          title: "Daftar Data Siswa Aktif",
          theme: "navy",
          landscape: true,
          metadata: [
            {
              label: "Filter Kelas",
              value: filterKelas === "all" ? "Semua Kelas" : `Kelas ${filterKelas}`,
            },
            { label: "Total Siswa", value: `${filtered.length} Siswa` },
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
            { key: "Kelas", header: "Kelas", width: 12, align: "center" },
            {
              key: "Angkatan",
              header: "Angkatan",
              width: 12,
              align: "center",
              numFmt: "@",
            },
            {
              key: "JenisKelamin",
              header: "Jenis Kelamin",
              width: 15,
              align: "center",
            },
            {
              key: "NamaOrtu",
              header: "Nama Orang Tua",
              minWidth: 22,
              align: "left",
            },
            {
              key: "NoWaOrtu",
              header: "No WhatsApp Ortu",
              minWidth: 18,
              align: "center",
              numFmt: "@",
            },
            {
              key: "Status",
              header: "Status",
              width: 14,
              align: "center",
              semanticStyle: statusBadgeCellStyle,
            },
          ],
          rows: exportRows,
        },
      ]);
      toast.success("Data siswa berhasil diekspor!");
    } catch {
      toast.error("Gagal mengekspor data siswa");
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const data = await file.arrayBuffer();
      const rows = parseExcelSheetSmart(data, {
        expectedHeaders: [
          "NIS",
          "NamaLengkap",
          "Nama Lengkap",
          "Kelas",
          "Angkatan",
          "JenisKelamin",
        ],
      });

      if (rows.length === 0) {
        toast.error("File kosong atau format tidak sesuai");
        return;
      }

      const studentsToImport = rows.map((row) => ({
        nis: String(row.NIS || row.nis || "").trim(),
        namaLengkap: String(
          row.NamaLengkap || row.namaLengkap || row["Nama Lengkap"] || ""
        ).trim(),
        kelas: String(row.Kelas || row.kelas || "").trim(),
        angkatan: String(row.Angkatan || row.angkatan || "").trim(),
        jenisKelamin: String(
          row.JenisKelamin || row.jenisKelamin || row["Jenis Kelamin"] || ""
        ).trim(),
        namaOrtu: String(
          row.NamaOrtu || row.namaOrtu || row["Nama Orang Tua"] || ""
        ).trim() || undefined,
        noWaOrtu: String(
          row.NoWaOrtu || row.noWaOrtu || row["No WhatsApp Ortu"] || ""
        ).trim() || undefined,
      }));

      const res = await fetch("/api/students/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ students: studentsToImport }),
      });

      const result = await res.json();

      if (!res.ok) {
        if (result.details && result.details.length > 0) {
          toast.error(result.error, {
            description: result.details.join(", "),
            duration: 10000,
          });
          return;
        }
        throw new Error(result.error);
      }

      toast.success(
        `${result.imported} data siswa berhasil diimport (Dibuat & Diperbarui)!`
      );
      fetchData();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Gagal import data";
      toast.error(msg);
    } finally {
      setImporting(false);
      if (importRef.current) importRef.current.value = "";
    }
  };

  if (loading) {
    return (
      <ModulePageShell
        title="Data Siswa"
        eyebrow="Data Master | Portal Admin"
        description="Profil lengkap, biodata, NIS, dan alokasi kelas seluruh siswa."
        icon={Users}
        theme="navy"
        stats={[
          { label: "Total Siswa", value: "...", sublabel: "Terdaftar di sistem" },
          { label: "Siswa Aktif", value: "...", sublabel: "Status aktif belajar", tone: "emerald" },
          { label: "Total Kelas", value: "...", sublabel: "Rombel tersedia", tone: "blue" },
        ]}
        sheetClassName="p-8"
      >
        <div className="flex flex-col items-center justify-center py-20 gap-2.5 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
          <p className="text-xs font-medium">Memuat data siswa...</p>
        </div>
      </ModulePageShell>
    );
  }

  return (
    <ModulePageShell
      title="Data Siswa"
      eyebrow="Data Master | Portal Admin"
      description="Profil lengkap, biodata, NIS, dan alokasi kelas seluruh siswa."
      icon={Users}
      theme="navy"
      stats={[
        {
          label: "Total Siswa",
          value: students.length,
          sublabel: "Terdaftar di sistem",
          onClick: () => {
            setFilterKelas("all");
            setSearch("");
          },
          active: filterKelas === "all" && !search,
        },
        {
          label: "Siswa Aktif",
          value: students.filter((s) => s.status === "aktif").length,
          sublabel: "Status aktif belajar",
          tone: "emerald",
        },
        {
          label: "Total Kelas",
          value: classes.length,
          sublabel: "Rombel tersedia",
          tone: "blue",
        },
      ]}
      sheetClassName="p-5 sm:p-6 space-y-5"
      actions={
        <>
          {canEdit && (
            <>
              <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
                <Download className="h-3.5 w-3.5" />
                Template
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => importRef.current?.click()}
                disabled={importing}
              >
                {importing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Import Excel
              </Button>
              <input
                ref={importRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={handleImport}
              />
            </>
          )}
          <Button variant="outline" size="sm" onClick={handleExportData}>
            <Download className="h-3.5 w-3.5" />
            Export Data
          </Button>
          {!canEdit && (
            <span className="inline-flex items-center gap-1.5 bg-white/[0.08] border border-white/15 rounded-xl px-3.5 py-2 text-xs font-medium text-blue-100/90 backdrop-blur-xs">
              Mode Pemantauan
            </span>
          )}

          {canEdit && (
          <Dialog
            open={dialogOpen}
            onOpenChange={(open) => {
              setDialogOpen(open);
              if (!open) resetForm();
            }}
          >
            <DialogTrigger
              render={
                <Button
                  size="sm"
                  className="bg-blue-600 hover:bg-blue-500 text-white border border-blue-400/25 shadow-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Siswa
                </Button>
              }
            />
          <DialogContent className="max-w-lg rounded-lg border-slate-200">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-slate-900">
                Tambah Siswa Baru
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Isi data siswa yang akan didaftarkan ke dalam sistem.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-3">
              {/* Foto Profil Input */}
              <div className="flex items-center gap-3.5 p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="w-14 h-14 rounded-xl border border-slate-200 bg-white flex items-center justify-center font-bold text-slate-400 text-sm overflow-hidden shrink-0 shadow-xs">
                  {formFoto ? (
                    <Image src={formFoto} alt="Preview" width={56} height={56} unoptimized className="w-full h-full object-cover" />
                  ) : (
                    <Users className="w-6 h-6 text-slate-300" />
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1"
                      onClick={() => photoInputRef.current?.click()}
                      disabled={uploadingPhoto}
                    >
                      {uploadingPhoto ? <Loader2 className="w-3 h-3 animate-spin" /> : <Camera className="w-3 h-3 text-blue-600" />}
                      {formFoto ? "Ganti Foto" : "Unggah Foto Siswa"}
                    </Button>
                    {formFoto && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50 text-xs"
                        onClick={() => setFormFoto(null)}
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Opsi tambahan. Format JPG, PNG, atau WebP.
                  </p>
                </div>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoSelect}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="nis" className="text-xs font-semibold">
                    NIS
                  </Label>
                  <Input
                    id="nis"
                    placeholder="Contoh: 2024016"
                    value={formNis}
                    onChange={(e) => setFormNis(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="jk" className="text-xs font-semibold">
                    Jenis Kelamin
                  </Label>
                  <Select
                    value={formJk}
                    onValueChange={(val) => setFormJk(val || "")}
                  >
                    <SelectTrigger id="jk" className="h-9 text-xs">
                      <SelectValue placeholder="Pilih" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="L">Laki-laki</SelectItem>
                      <SelectItem value="P">Perempuan</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nama" className="text-xs font-semibold">
                  Nama Lengkap
                </Label>
                <Input
                  id="nama"
                  placeholder="Masukkan nama lengkap"
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="kelas" className="text-xs font-semibold">
                    Kelas
                  </Label>
                  <Select
                    value={formKelas}
                    onValueChange={(val) => setFormKelas(val || "")}
                  >
                    <SelectTrigger id="kelas" className="h-9 text-xs">
                      <SelectValue placeholder="Pilih kelas" />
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
                  <Label htmlFor="angkatan" className="text-xs font-semibold">
                    Angkatan
                  </Label>
                  <Input
                    id="angkatan"
                    placeholder="2024"
                    value={formAngkatan}
                    onChange={(e) => setFormAngkatan(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="nama-ortu" className="text-xs font-semibold">
                    Nama Orang Tua
                  </Label>
                  <Input
                    id="nama-ortu"
                    placeholder="Opsional, misal: Bapak Ziyad"
                    value={formNamaOrtu}
                    onChange={(e) => setFormNamaOrtu(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wa-ortu" className="text-xs font-semibold">
                    Nomor WhatsApp Orang Tua
                  </Label>
                  <Input
                    id="wa-ortu"
                    placeholder="Contoh: 628815372813"
                    value={formNoWaOrtu}
                    onChange={(e) => setFormNoWaOrtu(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setDialogOpen(false);
                  resetForm();
                }}
              >
                Batal
              </Button>
              <Button size="sm" onClick={handleCreate} disabled={saving}>
                {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Simpan Siswa
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        )}

        {/* Dialog Edit Siswa */}
        <Dialog
          open={editOpen}
          onOpenChange={(open) => {
            setEditOpen(open);
            if (!open) resetForm();
          }}
        >
          <DialogContent className="max-w-lg rounded-lg border-slate-200">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-slate-900">
                Edit Data Siswa
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Perbarui informasi biodata dan status keaktifan siswa.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-3">
              {/* Foto Profil Input */}
              <div className="flex items-center gap-3.5 p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="w-14 h-14 rounded-xl border border-slate-200 bg-white flex items-center justify-center font-bold text-slate-400 text-sm overflow-hidden shrink-0 shadow-xs">
                  {formFoto ? (
                    <Image src={formFoto} alt="Preview" width={56} height={56} unoptimized className="w-full h-full object-cover" />
                  ) : (
                    <Users className="w-6 h-6 text-slate-300" />
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1"
                      onClick={() => editPhotoInputRef.current?.click()}
                      disabled={uploadingPhoto}
                    >
                      {uploadingPhoto ? <Loader2 className="w-3 h-3 animate-spin" /> : <Camera className="w-3 h-3 text-blue-600" />}
                      {formFoto ? "Ganti Foto" : "Unggah Foto Siswa"}
                    </Button>
                    {formFoto && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50 text-xs"
                        onClick={() => setFormFoto(null)}
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Format JPG, PNG, atau WebP.
                  </p>
                </div>
                <input
                  ref={editPhotoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoSelect}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-nis" className="text-xs font-semibold">
                    NIS
                  </Label>
                  <Input
                    id="edit-nis"
                    value={formNis}
                    onChange={(e) => setFormNis(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                  <p className="text-xs text-amber-600">
                    Mengubah NIS akan mengubah Username login siswa.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-jk" className="text-xs font-semibold">
                    Jenis Kelamin
                  </Label>
                  <Select
                    value={formJk}
                    onValueChange={(val) => setFormJk(val || "")}
                  >
                    <SelectTrigger id="edit-jk" className="h-9 text-xs">
                      <SelectValue placeholder="Pilih" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="L">Laki-laki</SelectItem>
                      <SelectItem value="P">Perempuan</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-nama" className="text-xs font-semibold">
                  Nama Lengkap
                </Label>
                <Input
                  id="edit-nama"
                  placeholder="Masukkan nama lengkap"
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-kelas" className="text-xs font-semibold">
                    Kelas
                  </Label>
                  <Select
                    value={formKelas}
                    onValueChange={(val) => setFormKelas(val || "")}
                  >
                    <SelectTrigger id="edit-kelas" className="h-9 text-xs">
                      <SelectValue placeholder="Pilih kelas" />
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
                  <Label
                    htmlFor="edit-angkatan"
                    className="text-xs font-semibold"
                  >
                    Angkatan
                  </Label>
                  <Input
                    id="edit-angkatan"
                    placeholder="2024"
                    value={formAngkatan}
                    onChange={(e) => setFormAngkatan(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label
                    htmlFor="edit-status"
                    className="text-xs font-semibold"
                  >
                    Status
                  </Label>
                  <Select
                    value={formStatus}
                    onValueChange={(v) => setFormStatus(v || "aktif")}
                  >
                    <SelectTrigger id="edit-status" className="h-9 text-xs">
                      <SelectValue placeholder="Pilih" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="aktif">Aktif</SelectItem>
                      <SelectItem value="nonaktif">Nonaktif</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-nama-ortu" className="text-xs font-semibold">
                    Nama Orang Tua
                  </Label>
                  <Input
                    id="edit-nama-ortu"
                    placeholder="Opsional, misal: Bapak Ziyad"
                    value={formNamaOrtu}
                    onChange={(e) => setFormNamaOrtu(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-wa-ortu" className="text-xs font-semibold">
                    Nomor WhatsApp Orang Tua
                  </Label>
                  <Input
                    id="edit-wa-ortu"
                    placeholder="Contoh: 628815372813"
                    value={formNoWaOrtu}
                    onChange={(e) => setFormNoWaOrtu(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditOpen(false);
                  resetForm();
                }}
              >
                Batal
              </Button>
              <Button size="sm" onClick={handleEdit} disabled={saving}>
                {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Simpan Perubahan
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        </>
      }
    >

      {/* Enterprise Filter Toolbar */}
      <div className="pb-3.5 border-b border-slate-200 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Cari nama siswa atau nomor induk (NIS)..."
            className="pl-8.5 h-9 text-xs border-slate-200 bg-slate-50/50 focus:bg-white"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Filter className="h-3.5 w-3.5 text-slate-400" />
            <span>Filter Kelas:</span>
          </div>
          <Select
            value={filterKelas}
            onValueChange={(val) => setFilterKelas(val || "all")}
          >
            <SelectTrigger className="w-[150px] h-9 text-xs border-slate-200">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua Kelas</SelectItem>
              {classes.map((k) => (
                <SelectItem key={k.id} value={k.namaKelas}>
                  {k.namaKelas}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Data Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        {/* Desktop Table View (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14 text-center">No</TableHead>
                <TableHead>Siswa &amp; NIS</TableHead>
                <TableHead>Kelas</TableHead>
                <TableHead>Angkatan</TableHead>
                <TableHead>Jenis Kelamin</TableHead>
                <TableHead>Status</TableHead>
                {showActionColumn && <TableHead className="text-right pr-5">Aksi</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedStudents.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={showActionColumn ? 7 : 6}
                    className="py-10 text-center text-xs text-slate-500"
                  >
                    {search || filterKelas !== "all"
                      ? "Tidak ada data siswa yang cocok dengan kriteria pencarian."
                      : "Belum ada data siswa yang terdaftar."}
                  </TableCell>
                </TableRow>
              ) : (
                paginatedStudents.map((siswa, i) => (
                  <TableRow
                    key={siswa.id}
                    className="group/row transition-colors duration-200 hover:bg-slate-50/90 border-b border-slate-100 last:border-0"
                  >
                    <TableCell className="text-center font-mono text-slate-400 ">
                      {(safePage - 1) * ITEMS_PER_PAGE + i + 1}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-md bg-slate-100 text-slate-700 font-semibold flex items-center justify-center text-xs border border-slate-200 shrink-0 overflow-hidden transition-colors">
                          {siswa.foto ? (
                            <Image
                              src={siswa.foto}
                              alt={siswa.namaLengkap}
                              width={32}
                              height={32}
                              unoptimized
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            getInitials(siswa.namaLengkap)
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900 transition-colors">
                            {siswa.namaLengkap}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums transition-colors">
                            NIS: {siswa.nis}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 transition-colors">
                        {siswa.kelas}
                      </span>
                    </TableCell>
                    <TableCell className="tabular-nums text-slate-600 transition-colors">
                      {siswa.angkatan}
                    </TableCell>
                    <TableCell>
                      <span
                        className={
                          siswa.jenisKelamin === "L"
                            ? "inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 transition-colors"
                            : "inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 transition-colors"
                        }
                      >
                        {siswa.jenisKelamin === "L" ? "Laki-laki" : "Perempuan"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span
                        className={
                          siswa.status === "aktif"
                            ? "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 transition-colors"
                            : "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200 transition-colors"
                        }
                      >
                        <span
                          className={
                            siswa.status === "aktif"
                              ? "w-1.5 h-1.5 rounded-xs bg-emerald-500"
                              : "w-1.5 h-1.5 rounded-xs bg-slate-400"
                          }
                        />
                        {siswa.status === "aktif" ? "Aktif" : "Nonaktif"}
                      </span>
                    </TableCell>
                    {showActionColumn && (
                    <TableCell className="text-right pr-5">
                      <div className="flex items-center justify-end gap-1.5">
                        {canPreviewParentMonitoring && (
                          <Link
                            href={`/admin/monitoring-ortu/${siswa.id}?from=siswa`}
                            aria-label={`Pratinjau Pantauan Orang Tua ${siswa.namaLengkap}`}
                            title="Pratinjau Pantauan Orang Tua"
                            className="inline-flex items-center justify-center h-7.5 w-7.5 rounded-lg bg-white text-slate-700 border border-slate-200 hover:text-[#1e3a8a] hover:bg-blue-50 hover:border-blue-300 transition-colors cursor-pointer"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                          </Link>
                        )}
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              aria-label={`Edit ${siswa.namaLengkap}`}
                              onClick={() => openEdit(siswa)}
                              className="inline-flex items-center justify-center h-7.5 w-7.5 rounded-lg bg-white text-slate-700 border border-slate-200 hover:text-blue-700 hover:bg-blue-50 hover:border-blue-300 transition-colors cursor-pointer"
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Hapus ${siswa.namaLengkap}`}
                              onClick={() => setDeleteTarget(siswa)}
                              className="inline-flex items-center justify-center h-7.5 w-7.5 rounded-lg bg-rose-50/70 text-rose-600 border border-rose-200 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Mobile Student Cards View (< md) */}
        <div className="block md:hidden divide-y divide-slate-100">
          {paginatedStudents.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              {search || filterKelas !== "all"
                ? "Tidak ada siswa yang sesuai dengan filter pencarian."
                : "Belum ada data siswa terdaftar di sistem."}
            </div>
          ) : (
            paginatedStudents.map((siswa, i) => (
              <div
                key={siswa.id}
                className="p-4 space-y-3 bg-white hover:bg-slate-50/75 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs text-slate-400 w-5 shrink-0">
                      #{(safePage - 1) * ITEMS_PER_PAGE + i + 1}
                    </span>
                    <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 font-semibold flex items-center justify-center text-xs border border-slate-200 shrink-0 overflow-hidden">
                      {siswa.foto ? (
                        <Image
                          src={siswa.foto}
                          alt={siswa.namaLengkap}
                          width={40}
                          height={40}
                          unoptimized
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        getInitials(siswa.namaLengkap)
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 text-sm truncate">
                        {siswa.namaLengkap}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        NIS: {siswa.nis}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                      siswa.status === "aktif"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {siswa.status === "aktif" ? "Aktif" : "Nonaktif"}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] text-slate-400 block uppercase font-semibold">
                      Kelas
                    </span>
                    <span className="font-medium text-slate-700">
                      {siswa.kelas}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] text-slate-400 block uppercase font-semibold">
                      Angkatan
                    </span>
                    <span className="font-medium text-slate-700">
                      {siswa.angkatan}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] text-slate-400 block uppercase font-semibold">
                      Kelamin
                    </span>
                    <span className="font-medium text-slate-700">
                      {siswa.jenisKelamin === "L" ? "Laki-laki" : "Perempuan"}
                    </span>
                  </div>
                </div>

                {/* Mobile Action Buttons */}
                {showActionColumn && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  {canPreviewParentMonitoring && (
                    <Link
                      href={`/admin/monitoring-ortu/${siswa.id}?from=siswa`}
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium bg-white text-[#1e3a8a] border border-blue-200 hover:bg-blue-50 transition-colors cursor-pointer"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Pantauan Ortu
                    </Link>
                  )}
                  {canEdit && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEdit(siswa)}
                        className="h-8 text-xs gap-1.5"
                      >
                        <Edit className="h-3.5 w-3.5 text-blue-600" />
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDeleteTarget(siswa)}
                        className="h-8 text-xs gap-1.5 text-rose-600 border-rose-200 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus
                      </Button>
                    </>
                  )}
                </div>
                )}
              </div>
            ))
          )}
        </div>

        {totalPages > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Halaman <strong className="text-slate-800">{safePage}</strong> dari{" "}
              <strong className="text-slate-800">{totalPages}</strong> ({filtered.length} siswa)
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
              >
                <ChevronLeft className="h-3.5 w-3.5 mr-1" />
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
              >
                Selanjutnya
                <ChevronRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Dialog Konfirmasi Hapus Siswa */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-md rounded-2xl border-slate-200 p-6">
          <DialogHeader>
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 mb-2">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <DialogTitle className="text-base font-bold text-slate-900">
              Hapus Data Siswa?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 leading-relaxed">
              Apakah Anda yakin ingin menghapus data siswa{" "}
              <strong className="text-slate-800">{deleteTarget?.namaLengkap}</strong>{" "}
              (NIS: <span className="font-mono">{deleteTarget?.nis}</span>)? Seluruh riwayat presensi, nilai SPK, dan akun login siswa ini juga akan dihapus permanen.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={confirmDelete}
              disabled={deleting}
            >
              {deleting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Ya, Hapus Siswa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ModulePageShell>
  );
}
