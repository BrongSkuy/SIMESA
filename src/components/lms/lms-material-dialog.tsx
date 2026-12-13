"use client";

import { useEffect, useId, useState } from "react";
import {
  FileText,
  Video,
  Link2,
  AlignLeft,
  Upload,
  Loader2,
  Trash2,
  ExternalLink,
  Download,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  LMS_ACCEPT_ATTRIBUTE,
  LMS_MATERIAL_TYPES,
  LMS_MAX_FILE_BYTES,
  formatFileSize,
  formatWibDateTime,
  parseYouTubeEmbedUrl,
  type LmsMaterialDto,
  type LmsMaterialType,
  type LmsStorageProvider,
  type LmsTeachingScopeItem,
} from "@/lib/lms";

interface LmsMaterialFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingMaterial: LmsMaterialDto | null;
  activePeriode: string;
  teachingScope: LmsTeachingScopeItem[];
  onSaved: () => void;
}

export function LmsMaterialFormDialog({
  open,
  onOpenChange,
  editingMaterial,
  activePeriode,
  teachingScope,
  onSaved,
}: LmsMaterialFormDialogProps) {
  const idPrefix = useId();
  const [judul, setJudul] = useState("");
  const [deskripsi, setDeskripsi] = useState("");
  const [kelas, setKelas] = useState("");
  const [mapel, setMapel] = useState("");
  const [tipeMateri, setTipeMateri] = useState<LmsMaterialType>("Dokumen");
  const [kontenTeks, setKontenTeks] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [storageProvider, setStorageProvider] =
    useState<LmsStorageProvider | null>(null);
  const [isPublished, setIsPublished] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const uniqueClasses = Array.from(
    new Set(teachingScope.map((s) => s.kelas))
  ).sort((a, b) => a.localeCompare(b, "id", { numeric: true }));

  const mapelsForSelectedClass = Array.from(
    new Set(
      teachingScope
        .filter((s) => !kelas || s.kelas === kelas)
        .map((s) => s.mapel)
    )
  ).sort((a, b) => a.localeCompare(b, "id"));

  useEffect(() => {
    if (!open) return;
    if (editingMaterial) {
      setJudul(editingMaterial.judul);
      setDeskripsi(editingMaterial.deskripsi || "");
      setKelas(editingMaterial.kelas);
      setMapel(editingMaterial.mapel);
      setTipeMateri(editingMaterial.tipeMateri);
      setKontenTeks(editingMaterial.kontenTeks || "");
      setVideoUrl(editingMaterial.videoUrl || "");
      setFileUrl(editingMaterial.fileUrl);
      setFileName(editingMaterial.fileName);
      setFileSize(editingMaterial.fileSize);
      setStorageProvider(editingMaterial.storageProvider);
      setIsPublished(editingMaterial.isPublished);
    } else {
      const defaultPair = teachingScope[0];
      setJudul("");
      setDeskripsi("");
      setKelas(defaultPair?.kelas || "");
      setMapel(defaultPair?.mapel || "");
      setTipeMateri("Dokumen");
      setKontenTeks("");
      setVideoUrl("");
      setFileUrl(null);
      setFileName(null);
      setFileSize(null);
      setStorageProvider(null);
      setIsPublished(true);
    }
  }, [open, editingMaterial, teachingScope]);

  const handleClassChange = (nextKelas: string) => {
    setKelas(nextKelas);
    const validMapels = teachingScope
      .filter((s) => s.kelas === nextKelas)
      .map((s) => s.mapel);
    if (validMapels.length > 0 && !validMapels.includes(mapel)) {
      setMapel(validMapels[0]);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > LMS_MAX_FILE_BYTES) {
      toast.error("Ukuran berkas maksimal 4 MB");
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("purpose", "material");
      fd.append("file", file);
      const res = await fetch("/api/lms/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal mengunggah berkas materi");
        return;
      }
      setFileUrl(data.fileUrl);
      setFileName(data.fileName);
      setFileSize(data.fileSize);
      setStorageProvider(data.storageProvider);
      toast.success("Berkas materi berhasil diunggah");
    } catch {
      toast.error("Terjadi gangguan jaringan saat mengunggah berkas");
    } finally {
      setUploading(false);
    }
  };

  const parsedYouTube =
    tipeMateri === "Video" && videoUrl.trim()
      ? parseYouTubeEmbedUrl(videoUrl)
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!judul.trim()) {
      toast.error("Judul materi wajib diisi");
      return;
    }
    if (!kelas || !mapel) {
      toast.error("Kelas dan mata pelajaran wajib dipilih");
      return;
    }
    if (tipeMateri === "Dokumen" && !fileUrl) {
      toast.error("Unggah berkas dokumen materi terlebih dahulu");
      return;
    }
    if (tipeMateri === "Video" && !parsedYouTube) {
      toast.error("Masukkan tautan video YouTube yang sah");
      return;
    }
    if (tipeMateri === "Tautan" && !videoUrl.trim()) {
      toast.error("Masukkan tautan referensi belajar yang sah");
      return;
    }
    if (tipeMateri === "Teks" && !kontenTeks.trim()) {
      toast.error("Tuliskan isi materi bacaan terlebih dahulu");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        judul: judul.trim(),
        deskripsi: deskripsi.trim() || null,
        kelas,
        mapel,
        periode: editingMaterial?.periode || activePeriode,
        tipeMateri,
        kontenTeks: tipeMateri === "Teks" ? kontenTeks.trim() : null,
        fileUrl: tipeMateri === "Dokumen" ? fileUrl : null,
        fileName: tipeMateri === "Dokumen" ? fileName : null,
        fileSize: tipeMateri === "Dokumen" ? fileSize : null,
        storageProvider:
          tipeMateri === "Dokumen" ? storageProvider || "LOCAL" : null,
        videoUrl:
          tipeMateri === "Video" || tipeMateri === "Tautan"
            ? videoUrl.trim()
            : null,
        isPublished,
      };

      const url = editingMaterial
        ? `/api/lms/materials/${editingMaterial.id}`
        : "/api/lms/materials";
      const method = editingMaterial ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal menyimpan materi pembelajaran");
        return;
      }

      toast.success(
        editingMaterial
          ? "Materi pembelajaran berhasil diperbarui"
          : "Materi pembelajaran berhasil ditambahkan"
      );
      onOpenChange(false);
      onSaved();
    } catch {
      toast.error("Gagal menghubungi server saat menyimpan materi");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving && !uploading) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-2xl rounded-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
            {editingMaterial
              ? "Ubah Materi Pembelajaran"
              : "Tambah Materi Pembelajaran Baru"}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm text-slate-500">
            Bagikan dokumen ajar, video YouTube, tautan referensi, atau bacaan
            ringkas kepada siswa pada kelas dan mata pelajaran terpilih.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-1">
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-judul`} className="text-xs font-semibold text-slate-700">
              Judul Materi <span className="text-rose-500">*</span>
            </Label>
            <Input
              id={`${idPrefix}-judul`}
              name="judul"
              required
              maxLength={200}
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Contoh: Modul Dasar Aerodinamika Sayap Pesawat"
              className="rounded-xl h-10 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Kelas Tujuan <span className="text-rose-500">*</span>
              </Label>
              <Select
                value={kelas}
                onValueChange={(v) => handleClassChange(v || "")}
              >
                <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm cursor-pointer">
                  <SelectValue placeholder="Pilih kelas" />
                </SelectTrigger>
                <SelectContent>
                  {uniqueClasses.map((cls) => (
                    <SelectItem key={cls} value={cls}>
                      Kelas {cls}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Mata Pelajaran <span className="text-rose-500">*</span>
              </Label>
              <Select value={mapel} onValueChange={(v) => setMapel(v || "")}>
                <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm cursor-pointer">
                  <SelectValue placeholder="Pilih mata pelajaran" />
                </SelectTrigger>
                <SelectContent>
                  {mapelsForSelectedClass.map((mp) => (
                    <SelectItem key={mp} value={mp}>
                      {mp}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-desc`} className="text-xs font-semibold text-slate-700">
              Ringkasan Singkat
            </Label>
            <Textarea
              id={`${idPrefix}-desc`}
              name="deskripsi"
              rows={2}
              maxLength={2000}
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              placeholder="Penjelasan singkat tujuan pembelajaran atau poin utama materi"
              className="rounded-xl text-sm"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-slate-700">
              Format Materi <span className="text-rose-500">*</span>
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {LMS_MATERIAL_TYPES.map((t) => {
                const active = tipeMateri === t;
                const Icon =
                  t === "Dokumen"
                    ? FileText
                    : t === "Video"
                      ? Video
                      : t === "Tautan"
                        ? Link2
                        : AlignLeft;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTipeMateri(t)}
                    aria-pressed={active}
                    className={
                      active
                        ? "flex items-center justify-center gap-1.5 rounded-xl border border-blue-600 bg-blue-50 px-3 py-2.5 text-xs font-semibold text-[#1e3a8a] transition-colors cursor-pointer"
                        : "flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                    }
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{t}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {tipeMateri === "Dokumen" && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Berkas Lampiran Materi
                  </p>
                  <p
                    id={`${idPrefix}-file-help`}
                    className="text-[11px] text-slate-500 mt-0.5"
                  >
                    Format didukung: PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, JPG,
                    atau PNG. Ukuran maksimal 4 MB.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a8a] hover:bg-[#172554] px-3 py-2 text-xs font-semibold text-white transition-colors cursor-pointer">
                  {uploading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>{uploading ? "Mengunggah..." : "Pilih Berkas"}</span>
                  <input
                    type="file"
                    accept={LMS_ACCEPT_ATTRIBUTE}
                    aria-describedby={`${idPrefix}-file-help`}
                    disabled={uploading}
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              {fileUrl && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="h-4 w-4 text-[#1e3a8a] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">
                        {fileName || "Dokumen materi"}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {formatFileSize(fileSize)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3 w-3" />
                      Unduh
                    </a>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => {
                        setFileUrl(null);
                        setFileName(null);
                        setFileSize(null);
                        setStorageProvider(null);
                      }}
                      aria-label="Hapus berkas terpilih"
                      className="text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tipeMateri === "Video" && (
            <div className="space-y-2.5">
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-yt`} className="text-xs font-semibold text-slate-700">
                  Tautan Video YouTube <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id={`${idPrefix}-yt`}
                  name="videoUrl"
                  type="url"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  aria-describedby={`${idPrefix}-yt-help`}
                  className="rounded-xl h-10 text-sm font-mono"
                />
                <p id={`${idPrefix}-yt-help`} className="text-[11px] text-slate-500">
                  Mendukung tautan youtube.com dan youtu.be. Video akan diputar
                  aman langsung di dalam portal siswa.
                </p>
              </div>
              {parsedYouTube && (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 aspect-video">
                  <iframe
                    src={parsedYouTube.embedUrl}
                    title="Pratinjau Video Materi"
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              )}
            </div>
          )}

          {tipeMateri === "Tautan" && (
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-link`} className="text-xs font-semibold text-slate-700">
                Alamat Tautan Sumber Belajar <span className="text-rose-500">*</span>
              </Label>
              <Input
                id={`${idPrefix}-link`}
                name="externalUrl"
                type="url"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://ejaan.kemdikbud.go.id/"
                className="rounded-xl h-10 text-sm font-mono"
              />
            </div>
          )}

          {tipeMateri === "Teks" && (
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-text`} className="text-xs font-semibold text-slate-700">
                Isi Bacaan Materi <span className="text-rose-500">*</span>
              </Label>
              <Textarea
                id={`${idPrefix}-text`}
                name="kontenTeks"
                rows={7}
                maxLength={20000}
                value={kontenTeks}
                onChange={(e) => setKontenTeks(e.target.value)}
                placeholder="Tuliskan ringkasan materi, rumus penting, dan langkah latihan mandiri untuk siswa..."
                className="rounded-xl text-sm leading-relaxed"
              />
            </div>
          )}

          <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
            <Checkbox
              id={`${idPrefix}-pub`}
              checked={isPublished}
              onCheckedChange={(checked) => setIsPublished(Boolean(checked))}
              className="cursor-pointer"
            />
            <Label
              htmlFor={`${idPrefix}-pub`}
              className="text-xs font-medium text-slate-700 cursor-pointer"
            >
              Publikasikan langsung agar segera tampil pada portal siswa kelas{" "}
              {kelas || "terpilih"}
            </Label>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving || uploading}
              onClick={() => onOpenChange(false)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={saving || uploading}
              className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
            >
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {editingMaterial ? "Simpan Perubahan" : "Simpan Materi"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface LmsMaterialPreviewDialogProps {
  material: LmsMaterialDto | null;
  onOpenChange: (open: boolean) => void;
}

export function LmsMaterialPreviewDialog({
  material,
  onOpenChange,
}: LmsMaterialPreviewDialogProps) {
  const yt =
    material?.tipeMateri === "Video" && material.videoUrl
      ? parseYouTubeEmbedUrl(material.videoUrl)
      : null;

  const isInlinePdfOrImage =
    material?.fileName &&
    /\.(pdf|jpg|jpeg|png)$/i.test(material.fileName);

  return (
    <Dialog open={Boolean(material)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl rounded-2xl max-h-[90vh] overflow-y-auto">
        {material && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span className="inline-flex items-center rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                  {material.mapel}
                </span>
                <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  Kelas {material.kelas}
                </span>
                <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  {material.tipeMateri}
                </span>
              </div>
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                {material.judul}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Disusun oleh {material.teacherName} pada{" "}
                <span className="font-mono tabular-nums">
                  {formatWibDateTime(material.createdAt)}
                </span>
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 mt-2">
              {material.deskripsi && (
                <p className="text-sm text-slate-600 leading-relaxed bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
                  {material.deskripsi}
                </p>
              )}

              {material.tipeMateri === "Teks" && material.kontenTeks && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {material.kontenTeks}
                </div>
              )}

              {material.tipeMateri === "Video" && yt && (
                <div className="space-y-2">
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 aspect-video">
                    <iframe
                      src={yt.embedUrl}
                      title={material.judul}
                      className="h-full w-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                  <div className="flex justify-end">
                    <a
                      href={yt.watchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1e3a8a] hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Buka di YouTube
                    </a>
                  </div>
                </div>
              )}

              {material.tipeMateri === "Tautan" && material.videoUrl && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#1e3a8a]">
                      Tautan Sumber Belajar Eksternal
                    </p>
                    <p className="text-xs font-mono text-slate-600 truncate mt-0.5">
                      {material.videoUrl}
                    </p>
                  </div>
                  <a
                    href={material.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1e3a8a] hover:bg-[#172554] px-3.5 py-2 text-xs font-semibold text-white shrink-0 transition-colors"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Buka Tautan
                  </a>
                </div>
              )}

              {material.tipeMateri === "Dokumen" && material.fileUrl && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-[#1e3a8a]">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                        {material.fileName || "Berkas Materi"}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        Ukuran berkas: {formatFileSize(material.fileSize)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isInlinePdfOrImage && (
                      <a
                        href={`${material.fileUrl}?inline=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Pratinjau
                      </a>
                    )}
                    <a
                      href={material.fileUrl}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a8a] hover:bg-[#172554] px-3.5 py-2 text-xs font-semibold text-white transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Unduh Berkas
                    </a>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="mt-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="rounded-xl cursor-pointer"
              >
                Tutup
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
