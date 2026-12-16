"use client";

import { useEffect, useRef, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Crop,
  FileImage,
  Info,
  Loader2,
  MapPin,
  Pin,
  Save,
  Scissors,
  Send,
  Trash2,
  Upload,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { ModuleAccessFlags } from "@/lib/rbac";
import {
  MADING_CATEGORIES,
  MADING_POSTER_SPECS,
  isValidCalendarDate,
  validateDualMadingPosters,
  type MadingCategory,
  type MadingPostItem,
  type MadingPosterVariant,
  type MadingStatus,
  type MadingStorageProvider,
} from "@/lib/mading";
import { MadingImageCropperDialog } from "@/components/mading/mading-image-cropper-dialog";

interface MadingEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  access: ModuleAccessFlags;
  editingPost?: MadingPostItem | null;
  onSaved: (post: MadingPostItem) => void;
}

const ALLOWED_INPUT_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const MAX_RAW_INPUT_BYTES = 10 * 1024 * 1024; // 10 MB sebelum crop

interface UncommittedUpload {
  url: string;
  provider: MadingStorageProvider | null;
  variant: MadingPosterVariant;
}

export function MadingEditorDialog({
  open,
  onOpenChange,
  access,
  editingPost,
  onSaved,
}: MadingEditorDialogProps) {
  const isStudentMode =
    !access.canPublishMading && access.canSubmitMadingLiterasi;

  const [judul, setJudul] = useState("");
  const [kategori, setKategori] = useState<MadingCategory>("Pengumuman Resmi");
  const [ringkasan, setRingkasan] = useState("");
  const [konten, setKonten] = useState("");
  const [tanggalAgenda, setTanggalAgenda] = useState("");
  const [lokasiAgenda, setLokasiAgenda] = useState("");

  // Slot 1: Poster Sorotan Awal (Lanskap 16:9)
  const [gambarSampul, setGambarSampul] = useState<string | null>(null);
  const [gambarStorageProvider, setGambarStorageProvider] =
    useState<MadingStorageProvider | null>(null);

  // Slot 2: Poster Informasi Lengkap (Potret 3:4)
  const [gambarPosterDetail, setGambarPosterDetail] = useState<string | null>(
    null
  );
  const [
    gambarPosterDetailStorageProvider,
    setGambarPosterDetailStorageProvider,
  ] = useState<MadingStorageProvider | null>(null);

  const [isPinned, setIsPinned] = useState(false);

  const [uploadingVariant, setUploadingVariant] =
    useState<MadingPosterVariant | null>(null);
  const [loadingSourceForCrop, setLoadingSourceForCrop] = useState(false);
  const [saving, setSaving] = useState(false);

  // State untuk Dialog Penyesuai Bingkai (Cropper)
  const [cropperOpen, setCropperOpen] = useState(false);
  const [cropperVariant, setCropperVariant] =
    useState<MadingPosterVariant>("landscape");
  const [cropperFile, setCropperFile] = useState<File | null>(null);

  const landscapeInputRef = useRef<HTMLInputElement | null>(null);
  const portraitInputRef = useRef<HTMLInputElement | null>(null);
  const sourceFilesRef = useRef<{
    landscape: File | null;
    portrait: File | null;
  }>({ landscape: null, portrait: null });
  const uncommittedUploadsRef = useRef<UncommittedUpload[]>([]);

  const cleanupUncommittedUploads = (options?: {
    variant?: MadingPosterVariant;
    keepUrls?: Array<string | null | undefined>;
  }) => {
    const keepSet = new Set(
      (options?.keepUrls || []).filter((u): u is string => Boolean(u))
    );
    const toRemove: UncommittedUpload[] = [];
    const remaining: UncommittedUpload[] = [];

    for (const item of uncommittedUploadsRef.current) {
      const matchesVariant =
        !options?.variant || item.variant === options.variant;
      if (matchesVariant && !keepSet.has(item.url)) {
        toRemove.push(item);
      } else {
        remaining.push(item);
      }
    }

    uncommittedUploadsRef.current = remaining;
    for (const item of toRemove) {
      void fetch("/api/mading/upload", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileUrl: item.url,
          storageProvider: item.provider,
        }),
      }).catch(() => {});
    }
  };

  const canSaveAsDraft =
    !isStudentMode && editingPost?.authorRole !== "SISWA";

  useEffect(() => {
    if (!open) return;
    uncommittedUploadsRef.current = [];
    sourceFilesRef.current = { landscape: null, portrait: null };
    setCropperOpen(false);
    setCropperFile(null);

    if (editingPost) {
      setJudul(editingPost.judul);
      setKategori(
        isStudentMode ? "Karya Literasi Siswa" : editingPost.kategori
      );
      setRingkasan(editingPost.ringkasan);
      setKonten(editingPost.konten);
      setTanggalAgenda(editingPost.tanggalAgenda || "");
      setLokasiAgenda(editingPost.lokasiAgenda || "");
      setGambarSampul(editingPost.gambarSampul || null);
      setGambarStorageProvider(editingPost.gambarStorageProvider || null);
      setGambarPosterDetail(editingPost.gambarPosterDetail || null);
      setGambarPosterDetailStorageProvider(
        editingPost.gambarPosterDetailStorageProvider || null
      );
      setIsPinned(Boolean(editingPost.isPinned));
    } else {
      setJudul("");
      setKategori(
        isStudentMode ? "Karya Literasi Siswa" : "Pengumuman Resmi"
      );
      setRingkasan("");
      setKonten("");
      setTanggalAgenda("");
      setLokasiAgenda("");
      setGambarSampul(null);
      setGambarStorageProvider(null);
      setGambarPosterDetail(null);
      setGambarPosterDetailStorageProvider(null);
      setIsPinned(false);
    }
  }, [open, editingPost, isStudentMode]);

  const openCropperWithFile = (file: File, variant: MadingPosterVariant) => {
    if (!ALLOWED_INPUT_TYPES.has(file.type.toLowerCase())) {
      toast.error(
        "Hanya gambar berformat JPG, PNG, atau WebP yang diperbolehkan."
      );
      return;
    }
    if (file.size > MAX_RAW_INPUT_BYTES) {
      toast.error("Ukuran berkas gambar sumber maksimal 10 MB.");
      return;
    }

    sourceFilesRef.current[variant] = file;
    setCropperVariant(variant);
    setCropperFile(file);
    setCropperOpen(true);
  };

  const handleOpenExistingImageInCropper = async (
    targetVariant: MadingPosterVariant,
    sourceVariant: MadingPosterVariant
  ) => {
    const cachedFile = sourceFilesRef.current[sourceVariant];
    if (cachedFile) {
      setCropperVariant(targetVariant);
      setCropperFile(cachedFile);
      setCropperOpen(true);
      return;
    }

    const sourceUrl =
      sourceVariant === "portrait" ? gambarPosterDetail : gambarSampul;
    if (!sourceUrl) return;

    setLoadingSourceForCrop(true);
    try {
      const res = await fetch(sourceUrl);
      if (!res.ok) {
        throw new Error("Gagal memuat gambar sumber untuk disesuaikan.");
      }
      const blob = await res.blob();
      const mime = ALLOWED_INPUT_TYPES.has(blob.type.toLowerCase())
        ? blob.type
        : "image/jpeg";
      const file = new File([blob], `poster-${sourceVariant}.jpg`, {
        type: mime,
      });
      setCropperVariant(targetVariant);
      setCropperFile(file);
      setCropperOpen(true);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Gagal memuat gambar untuk disesuaikan."
      );
    } finally {
      setLoadingSourceForCrop(false);
    }
  };

  const handleUploadCroppedPoster = async (croppedFile: File) => {
    const variant = cropperVariant;
    setUploadingVariant(variant);
    try {
      const formData = new FormData();
      formData.append("file", croppedFile);
      formData.append("variant", variant);

      const res = await fetch("/api/mading/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengunggah poster mading.");
      }

      const nextUrl = String(data.fileUrl || data.gambarSampul || "");
      const rawProv = data.storageProvider || data.gambarStorageProvider;
      const nextProvider: MadingStorageProvider =
        rawProv === "BLOB_PRIVATE" ? "BLOB_PRIVATE" : "LOCAL";

      cleanupUncommittedUploads({ variant, keepUrls: [nextUrl] });
      uncommittedUploadsRef.current.push({
        url: nextUrl,
        provider: nextProvider,
        variant,
      });

      if (variant === "landscape") {
        setGambarSampul(nextUrl);
        setGambarStorageProvider(nextProvider);
        toast.success("Poster Sorotan Awal (Lanskap 16:9) berhasil diunggah.");
      } else {
        setGambarPosterDetail(nextUrl);
        setGambarPosterDetailStorageProvider(nextProvider);
        toast.success(
          "Poster Informasi Lengkap (Potret 3:4) berhasil diunggah."
        );
      }

      setCropperOpen(false);
      setCropperFile(null);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : "Gagal mengunggah poster."
      );
    } finally {
      setUploadingVariant(null);
    }
  };

  const handleRemovePoster = (variant: MadingPosterVariant) => {
    cleanupUncommittedUploads({ variant });
    sourceFilesRef.current[variant] = null;
    if (variant === "landscape") {
      setGambarSampul(null);
      setGambarStorageProvider(null);
    } else {
      setGambarPosterDetail(null);
      setGambarPosterDetailStorageProvider(null);
    }
  };

  const handleSubmit = async (targetStatus: MadingStatus) => {
    if (judul.trim().length < 5) {
      toast.error("Judul informasi minimal 5 karakter.");
      return;
    }
    if (ringkasan.trim().length < 10) {
      toast.error("Ringkasan informasi minimal 10 karakter.");
      return;
    }
    if (konten.trim().length < 20) {
      toast.error("Isi informasi minimal 20 karakter.");
      return;
    }
    if (
      !isStudentMode &&
      kategori === "Agenda Kegiatan" &&
      !isValidCalendarDate(tanggalAgenda)
    ) {
      toast.error(
        "Pilih tanggal pelaksanaan yang valid untuk Agenda Kegiatan."
      );
      return;
    }

    const effectiveStatus: MadingStatus = isStudentMode
      ? "Menunggu Moderasi"
      : targetStatus;

    const dualCheck = validateDualMadingPosters({
      status: effectiveStatus,
      gambarSampul,
      gambarPosterDetail,
    });
    if (!dualCheck.ok) {
      toast.error(dualCheck.error);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        judul: judul.trim(),
        kategori: isStudentMode ? "Karya Literasi Siswa" : kategori,
        ringkasan: ringkasan.trim(),
        konten: konten.trim(),
        gambarSampul,
        gambarStorageProvider,
        gambarPosterDetail,
        gambarPosterDetailStorageProvider,
        tanggalAgenda:
          !isStudentMode && kategori === "Agenda Kegiatan"
            ? tanggalAgenda.trim()
            : null,
        lokasiAgenda:
          !isStudentMode && kategori === "Agenda Kegiatan"
            ? lokasiAgenda.trim() || null
            : null,
        isPinned:
          access.canPinMading && effectiveStatus === "Dipublikasikan"
            ? isPinned
            : false,
        status: effectiveStatus,
      };

      const url = editingPost ? `/api/mading/${editingPost.id}` : "/api/mading";
      const method = editingPost ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingPost ? { action: "update", ...payload } : payload
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan informasi mading.");
      }

      if (isStudentMode) {
        toast.success(
          editingPost
            ? "Revisi karya literasi berhasil dikirim ulang untuk ditinjau moderator."
            : "Karya literasi berhasil dikirim dan menunggu tinjauan guru atau admin."
        );
      } else if (effectiveStatus === "Draf") {
        toast.success("Draf informasi mading berhasil disimpan.");
      } else {
        toast.success(
          editingPost
            ? "Perubahan informasi mading berhasil disimpan."
            : "Informasi mading berhasil dipublikasikan."
        );
      }

      cleanupUncommittedUploads({
        keepUrls: [
          data.post?.gambarSampul || gambarSampul,
          data.post?.gambarPosterDetail || gambarPosterDetail,
        ],
      });
      uncommittedUploadsRef.current = [];

      onSaved(data.post);
      onOpenChange(false);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : "Gagal menyimpan informasi."
      );
    } finally {
      setSaving(false);
    }
  };

  const isBusy = saving || uploadingVariant !== null || loadingSourceForCrop;
  const bothPostersReady = Boolean(gambarSampul && gambarPosterDetail);

  const handleDialogOpenChange = (next: boolean) => {
    if (isBusy || cropperOpen) return;
    if (!next) {
      cleanupUncommittedUploads();
    }
    onOpenChange(next);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="sm:max-w-3xl max-h-[90dvh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
              {editingPost
                ? isStudentMode
                  ? "Perbaiki Karya Literasi Siswa"
                  : "Sunting Informasi Mading"
                : isStudentMode
                  ? "Kirim Karya Literasi Siswa"
                  : "Tulis Informasi Mading Baru"}
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-slate-600">
              {isStudentMode
                ? "Bagikan tulisan, esai, puisi, atau catatan inspiratif Anda lengkap dengan Poster Sorotan Lanskap dan Poster Informasi Potret. Karya akan ditinjau guru atau administrator sebelum terbit."
                : "Susun pengumuman resmi, jadwal agenda kegiatan, prestasi sekolah, atau karya literasi lengkap dengan dua poster (Lanskap untuk tampilan depan dan Potret untuk detail)."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {isStudentMode && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3 text-xs text-blue-900 flex items-start gap-2.5">
                <Info className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5 leading-relaxed">
                  <p className="font-semibold">Alur Tinjauan Karya Siswa</p>
                  <p>
                    Kategori otomatis ditetapkan sebagai{" "}
                    <strong>Karya Literasi Siswa</strong> dengan status{" "}
                    <strong>Menunggu Moderasi</strong>. Gunakan bahasa Indonesia
                    yang santun dan orisinal.
                  </p>
                </div>
              </div>
            )}

            {editingPost?.status === "Ditolak" &&
              editingPost.catatanModerasi && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-900 space-y-1">
                  <p className="font-semibold">Catatan Revisi dari Moderator</p>
                  <p className="leading-relaxed">
                    {editingPost.catatanModerasi}
                  </p>
                </div>
              )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2 space-y-1.5">
                <Label
                  htmlFor="mading-judul"
                  className="text-xs font-semibold text-slate-700"
                >
                  Judul Informasi
                </Label>
                <Input
                  id="mading-judul"
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  placeholder="Tulis judul yang jelas dan menarik..."
                  maxLength={160}
                  className="rounded-xl bg-slate-50 border-slate-200 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Kategori
                </Label>
                {isStudentMode ? (
                  <Input
                    value="Karya Literasi Siswa"
                    disabled
                    className="rounded-xl bg-slate-100 border-slate-200 text-xs font-medium text-slate-700"
                  />
                ) : (
                  <Select
                    value={kategori}
                    onValueChange={(v) => {
                      if (v) setKategori(v as MadingCategory);
                    }}
                  >
                    <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs cursor-pointer">
                      <SelectValue placeholder="Pilih kategori" />
                    </SelectTrigger>
                    <SelectContent>
                      {MADING_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat} className="text-xs">
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>

            {!isStudentMode && kategori === "Agenda Kegiatan" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="mading-tanggal-agenda"
                    className="text-xs font-semibold text-amber-950 flex items-center gap-1.5"
                  >
                    <Calendar className="h-3.5 w-3.5 text-amber-700" />
                    Tanggal Pelaksanaan
                  </Label>
                  <Input
                    id="mading-tanggal-agenda"
                    type="date"
                    value={tanggalAgenda}
                    onChange={(e) => setTanggalAgenda(e.target.value)}
                    className="rounded-xl bg-white border-amber-200 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label
                    htmlFor="mading-lokasi-agenda"
                    className="text-xs font-semibold text-amber-950 flex items-center gap-1.5"
                  >
                    <MapPin className="h-3.5 w-3.5 text-amber-700" />
                    Lokasi Kegiatan
                  </Label>
                  <Input
                    id="mading-lokasi-agenda"
                    value={lokasiAgenda}
                    onChange={(e) => setLokasiAgenda(e.target.value)}
                    placeholder="Contoh: Hanggar Utama atau Aula Sekolah"
                    maxLength={160}
                    className="rounded-xl bg-white border-amber-200 text-xs"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="mading-ringkasan"
                  className="text-xs font-semibold text-slate-700"
                >
                  Ringkasan Singkat
                </Label>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {ringkasan.length} dari 320
                </span>
              </div>
              <Textarea
                id="mading-ringkasan"
                value={ringkasan}
                onChange={(e) => setRingkasan(e.target.value)}
                placeholder="Ringkasan satu hingga dua kalimat yang tampil pada kartu papan mading..."
                maxLength={320}
                rows={2}
                className="rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm resize-none"
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="mading-konten"
                className="text-xs font-semibold text-slate-700"
              >
                Isi Lengkap Artikel atau Informasi
              </Label>
              <Textarea
                id="mading-konten"
                value={konten}
                onChange={(e) => setKonten(e.target.value)}
                placeholder="Tulis uraian lengkap di sini. Pisahkan paragraf dengan baris baru agar nyaman dibaca..."
                maxLength={15000}
                rows={6}
                className="rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm leading-relaxed"
              />
            </div>

            {/* Bagian Unggah Wajib Dua Poster (Lanskap + Potret dengan Template Crop Terkunci) */}
            <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <FileImage className="h-4 w-4 text-[#1e3a8a]" />
                    Dua Poster Wajib Mading (Lanskap dan Potret)
                  </Label>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Setiap informasi wajib memiliki dua poster dengan bingkai
                    rasio terkunci: Lanskap 16:9 untuk tampilan awal dan Potret
                    3:4 untuk detail lengkap saat diklik.
                  </p>
                </div>

                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold shrink-0",
                    bothPostersReady
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  )}
                >
                  {bothPostersReady ? (
                    <>
                      <CheckCircle2 className="h-3 w-3" />
                      2 dari 2 Poster Siap
                    </>
                  ) : (
                    <>
                      {Number(Boolean(gambarSampul)) +
                        Number(Boolean(gambarPosterDetail))}{" "}
                      dari 2 Poster Terisi
                    </>
                  )}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* SLOT 1: Poster Sorotan Awal (Lanskap 16:9 Terkunci) */}
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        1. {MADING_POSTER_SPECS.landscape.label}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold border",
                          gambarSampul
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-blue-50 text-blue-800 border-blue-200"
                        )}
                      >
                        {gambarSampul ? "Terisi" : "Wajib 16:9"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Tampil di kartu depan sebelum diklik. Foto potret pun bisa
                      dipilih lalu disesuaikan lewat template potong lanskap
                      16:9 yang terkunci.
                    </p>
                  </div>

                  {gambarSampul ? (
                    <div className="space-y-2">
                      <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-slate-200 bg-[#091424]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={gambarSampul}
                          alt="Pratinjau poster sorotan lanskap"
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => landscapeInputRef.current?.click()}
                            className="h-8 rounded-lg text-[11px] gap-1 cursor-pointer"
                          >
                            <Upload className="h-3 w-3" />
                            Ganti Foto
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() =>
                              void handleOpenExistingImageInCropper(
                                "landscape",
                                "landscape"
                              )
                            }
                            className="h-8 rounded-lg text-[11px] gap-1 cursor-pointer"
                          >
                            <Crop className="h-3 w-3" />
                            Sesuaikan
                          </Button>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleRemovePoster("landscape")}
                          className="h-8 w-8 p-0 rounded-lg border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="Hapus poster sorotan lanskap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => landscapeInputRef.current?.click()}
                        className="w-full aspect-video rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-blue-50/40 hover:border-[#1e3a8a]/50 px-3 py-4 transition-colors flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer"
                      >
                        {uploadingVariant === "landscape" ? (
                          <>
                            <Loader2 className="h-5 w-5 animate-spin text-[#1e3a8a]" />
                            <span className="text-xs font-medium text-slate-600">
                              Mengunggah poster lanskap...
                            </span>
                          </>
                        ) : (
                          <>
                            <Upload className="h-5 w-5 text-slate-400" />
                            <span className="text-xs font-semibold text-slate-700">
                              Pilih Foto untuk Poster Lanskap
                            </span>
                            <span className="text-[10px] text-slate-500">
                              Format JPG, PNG, atau WebP dengan template 16:9 terkunci
                            </span>
                          </>
                        )}
                      </button>

                      {gambarPosterDetail && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() =>
                            void handleOpenExistingImageInCropper(
                              "landscape",
                              "portrait"
                            )
                          }
                          className="w-full h-8 rounded-lg text-[11px] gap-1.5 border-blue-200 bg-blue-50/60 text-[#1e3a8a] hover:bg-blue-100/70 cursor-pointer"
                        >
                          {loadingSourceForCrop ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Scissors className="h-3.5 w-3.5" />
                          )}
                          Potong dari Poster Potret ke Bingkai Lanskap
                        </Button>
                      )}
                    </div>
                  )}

                  <input
                    ref={landscapeInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) openCropperWithFile(file, "landscape");
                    }}
                  />
                </div>

                {/* SLOT 2: Poster Informasi Lengkap (Potret 3:4 Terkunci) */}
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        2. {MADING_POSTER_SPECS.portrait.label}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold border",
                          gambarPosterDetail
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-blue-50 text-blue-800 border-blue-200"
                        )}
                      >
                        {gambarPosterDetail ? "Terisi" : "Wajib 3:4"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Tampil penuh saat pengguna mengklik kartu untuk membaca
                      detail lengkap. Mendukung mode Pas Utuh agar teks tepi
                      tidak terpotong.
                    </p>
                  </div>

                  {gambarPosterDetail ? (
                    <div className="space-y-2">
                      <div className="flex justify-center rounded-xl border border-slate-200 bg-[#091424] p-2">
                        <div className="relative aspect-[3/4] h-52 overflow-hidden rounded-lg">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={gambarPosterDetail}
                            alt="Pratinjau poster informasi lengkap potret"
                            className="h-full w-full object-contain"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => portraitInputRef.current?.click()}
                            className="h-8 rounded-lg text-[11px] gap-1 cursor-pointer"
                          >
                            <Upload className="h-3 w-3" />
                            Ganti Foto
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() =>
                              void handleOpenExistingImageInCropper(
                                "portrait",
                                "portrait"
                              )
                            }
                            className="h-8 rounded-lg text-[11px] gap-1 cursor-pointer"
                          >
                            <Crop className="h-3 w-3" />
                            Sesuaikan
                          </Button>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleRemovePoster("portrait")}
                          className="h-8 w-8 p-0 rounded-lg border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="Hapus poster informasi potret"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => portraitInputRef.current?.click()}
                      className="w-full min-h-[168px] rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-blue-50/40 hover:border-[#1e3a8a]/50 px-3 py-4 transition-colors flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer"
                    >
                      {uploadingVariant === "portrait" ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin text-[#1e3a8a]" />
                          <span className="text-xs font-medium text-slate-600">
                            Mengunggah poster potret...
                          </span>
                        </>
                      ) : (
                        <>
                          <Upload className="h-5 w-5 text-slate-400" />
                          <span className="text-xs font-semibold text-slate-700">
                            Pilih Foto untuk Poster Potret
                          </span>
                          <span className="text-[10px] text-slate-500">
                            Format JPG, PNG, atau WebP dengan template 3:4 terkunci
                          </span>
                        </>
                      )}
                    </button>
                  )}

                  <input
                    ref={portraitInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) openCropperWithFile(file, "portrait");
                    }}
                  />
                </div>
              </div>
            </div>

            {access.canPinMading && (
              <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1e3a8a] focus:ring-[#1e3a8a] cursor-pointer"
                />
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <Pin className="h-3.5 w-3.5 text-amber-600" />
                    Sematkan di Bagian Paling Atas
                  </span>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Informasi yang disematkan akan selalu tampil sebagai sorotan
                    utama di papan mading seluruh portal.
                  </p>
                </div>
              </label>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isBusy}
              onClick={() => handleDialogOpenChange(false)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>

            {canSaveAsDraft && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => void handleSubmit("Draf")}
                className="rounded-xl gap-1.5 border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Simpan Draf
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              disabled={isBusy}
              onClick={() =>
                void handleSubmit(
                  isStudentMode ? "Menunggu Moderasi" : "Dipublikasikan"
                )
              }
              className="rounded-xl gap-1.5 bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {isStudentMode
                ? editingPost
                  ? "Kirim Ulang Moderasi"
                  : "Kirim untuk Moderasi"
                : editingPost
                  ? "Simpan dan Publikasikan"
                  : "Publikasikan Sekarang"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Penyesuai Bingkai Poster (Template Rasio Terkunci) */}
      <MadingImageCropperDialog
        open={cropperOpen}
        onOpenChange={(next) => {
          if (uploadingVariant === null) {
            setCropperOpen(next);
            if (!next) setCropperFile(null);
          }
        }}
        file={cropperFile}
        variant={cropperVariant}
        submitting={uploadingVariant !== null}
        onConfirm={handleUploadCroppedPoster}
      />
    </>
  );
}
