"use client";

import { useEffect, useRef, useState } from "react";
import {
  Calendar,
  FileImage,
  Loader2,
  MapPin,
  Pin,
  Send,
  Save,
  Trash2,
  Upload,
  Info,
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
import { compressImage } from "@/lib/image-compress";
import type { ModuleAccessFlags } from "@/lib/rbac";
import {
  MADING_CATEGORIES,
  isValidCalendarDate,
  type MadingCategory,
  type MadingPostItem,
  type MadingStatus,
  type MadingStorageProvider,
} from "@/lib/mading";

interface MadingEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  access: ModuleAccessFlags;
  editingPost?: MadingPostItem | null;
  onSaved: (post: MadingPostItem) => void;
}

function dataUrlToJpegFile(dataUrl: string, originalName: string): File {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = /data:([^;]+);base64/.exec(header || "");
  const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
  const binary = atob(base64 || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const baseName = originalName.replace(/\.[^.]+$/, "").slice(0, 60) || "sampul";
  return new File([bytes], `${baseName}.jpg`, { type: mime });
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
  const [gambarSampul, setGambarSampul] = useState<string | null>(null);
  const [gambarStorageProvider, setGambarStorageProvider] =
    useState<MadingStorageProvider | null>(null);
  const [isPinned, setIsPinned] = useState(false);

  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uncommittedCoversRef = useRef<
    Array<{ url: string; provider: MadingStorageProvider | null }>
  >([]);

  const cleanupUncommittedCovers = (keepUrl?: string | null) => {
    const toRemove = uncommittedCoversRef.current.filter(
      (item) => item.url !== keepUrl
    );
    uncommittedCoversRef.current = keepUrl
      ? uncommittedCoversRef.current.filter((item) => item.url === keepUrl)
      : [];
    for (const item of toRemove) {
      void fetch("/api/mading/upload", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gambarSampul: item.url,
          gambarStorageProvider: item.provider,
        }),
      }).catch(() => {});
    }
  };

  const canSaveAsDraft =
    !isStudentMode && editingPost?.authorRole !== "SISWA";

  useEffect(() => {
    if (!open) return;
    uncommittedCoversRef.current = [];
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
      setIsPinned(false);
    }
  }, [open, editingPost, isStudentMode]);

  const handleUploadCover = async (file: File) => {
    setUploadingCover(true);
    try {
      const compressedDataUrl = await compressImage(file, 1280, 0.85);
      const compressedFile = dataUrlToJpegFile(compressedDataUrl, file.name);
      const formData = new FormData();
      formData.append("file", compressedFile);

      const res = await fetch("/api/mading/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengunggah gambar sampul");
      }

      const nextUrl = String(data.gambarSampul);
      const nextProvider: MadingStorageProvider =
        data.gambarStorageProvider === "BLOB_PRIVATE"
          ? "BLOB_PRIVATE"
          : "LOCAL";
      // Bersihkan sampul pratinjau lama yang belum pernah disimpan jika pengguna mengganti gambar
      cleanupUncommittedCovers(nextUrl);
      uncommittedCoversRef.current.push({
        url: nextUrl,
        provider: nextProvider,
      });

      setGambarSampul(nextUrl);
      setGambarStorageProvider(nextProvider);
      toast.success("Gambar sampul berhasil diunggah");
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : "Gagal mengunggah gambar sampul"
      );
    } finally {
      setUploadingCover(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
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
      toast.error("Pilih tanggal pelaksanaan yang valid untuk Agenda Kegiatan.");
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
        tanggalAgenda:
          !isStudentMode && kategori === "Agenda Kegiatan"
            ? tanggalAgenda.trim()
            : null,
        lokasiAgenda:
          !isStudentMode && kategori === "Agenda Kegiatan"
            ? lokasiAgenda.trim() || null
            : null,
        isPinned:
          access.canPinMading && targetStatus === "Dipublikasikan"
            ? isPinned
            : false,
        status: isStudentMode ? "Menunggu Moderasi" : targetStatus,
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
        throw new Error(data.error || "Gagal menyimpan informasi mading");
      }

      if (isStudentMode) {
        toast.success(
          editingPost
            ? "Revisi karya literasi berhasil dikirim ulang untuk ditinjau moderator."
            : "Karya literasi berhasil dikirim dan menunggu tinjauan guru atau admin."
        );
      } else if (targetStatus === "Draf") {
        toast.success("Draf informasi mading berhasil disimpan.");
      } else {
        toast.success(
          editingPost
            ? "Perubahan informasi mading berhasil disimpan."
            : "Informasi mading berhasil dipublikasikan."
        );
      }

      // Hapus berkas sampul lain yang sempat diunggah tetapi tidak jadi dipakai saat simpan
      cleanupUncommittedCovers(data.post?.gambarSampul || gambarSampul);
      uncommittedCoversRef.current = [];

      onSaved(data.post);
      onOpenChange(false);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : "Gagal menyimpan informasi"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDialogOpenChange = (next: boolean) => {
    if (saving || uploadingCover) return;
    if (!next) {
      cleanupUncommittedCovers(null);
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl">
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
              ? "Bagikan tulisan, esai, puisi, atau catatan inspiratif Anda. Karya akan ditinjau guru atau administrator sebelum terbit di papan mading."
              : "Susun pengumuman resmi, jadwal agenda kegiatan, prestasi sekolah, atau karya literasi untuk seluruh warga sekolah."}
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

          {editingPost?.status === "Ditolak" && editingPost.catatanModerasi && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-900 space-y-1">
              <p className="font-semibold">Catatan Revisi dari Moderator</p>
              <p className="leading-relaxed">{editingPost.catatanModerasi}</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="mading-judul" className="text-xs font-semibold text-slate-700">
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
              rows={7}
              className="rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm leading-relaxed"
            />
          </div>

          {/* Unggah Gambar Sampul */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <FileImage className="h-3.5 w-3.5 text-[#1e3a8a]" />
              Gambar Sampul (Opsional, JPG, PNG, atau WebP)
            </Label>

            {gambarSampul ? (
              <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={gambarSampul}
                  alt="Pratinjau sampul mading"
                  className="w-full h-44 object-cover"
                />
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={uploadingCover}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 rounded-lg bg-white/95 hover:bg-white text-slate-800 shadow-xs text-xs cursor-pointer"
                  >
                    Ganti Gambar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={uploadingCover}
                    onClick={() => {
                      cleanupUncommittedCovers(null);
                      setGambarSampul(null);
                      setGambarStorageProvider(null);
                    }}
                    className="h-8 w-8 p-0 rounded-lg cursor-pointer"
                    aria-label="Hapus gambar sampul"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-xl border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100/80 hover:border-[#1e3a8a]/50 px-4 py-5 transition-colors flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer"
              >
                {uploadingCover ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin text-[#1e3a8a]" />
                    <span className="text-xs font-medium text-slate-600">
                      Mengompresi dan mengunggah gambar sampul...
                    </span>
                  </>
                ) : (
                  <>
                    <Upload className="h-5 w-5 text-slate-400" />
                    <span className="text-xs font-semibold text-slate-700">
                      Klik untuk memilih gambar sampul
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Gambar otomatis disesuaikan ukurannya agar cepat dimuat
                    </span>
                  </>
                )}
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadCover(file);
              }}
            />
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
            disabled={saving || uploadingCover}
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
              disabled={saving || uploadingCover}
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
            disabled={saving || uploadingCover}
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
  );
}
