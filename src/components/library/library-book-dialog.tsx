"use client";

import { useEffect, useState } from "react";
import { Loader2, Upload, FileText, ImagePlus, Trash2, Sparkles } from "lucide-react";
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
import {
  LIBRARY_BOOK_STATUSES,
  LIBRARY_BOOK_TYPES,
  LIBRARY_CATEGORIES,
  generateNextBookCode,
  type LibraryBookDTO,
  type LibraryBookStatus,
  type LibraryBookType,
  type LibraryCategory,
} from "@/lib/library";
import { Code128Barcode } from "@/components/library/code128-barcode";

interface LibraryBookDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  book: LibraryBookDTO | null;
  existingCodes: string[];
  onSaved: () => Promise<void> | void;
}

export function LibraryBookDialog({
  open,
  onOpenChange,
  book,
  existingCodes,
  onSaved,
}: LibraryBookDialogProps) {
  const isEdit = Boolean(book);

  const [kodeBuku, setKodeBuku] = useState("");
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [isbn, setIsbn] = useState("");
  const [judul, setJudul] = useState("");
  const [penulis, setPenulis] = useState("");
  const [penerbit, setPenerbit] = useState("");
  const [tahunTerbit, setTahunTerbit] = useState("");
  const [kategori, setKategori] = useState<LibraryCategory>("Penerbangan");
  const [jenisBuku, setJenisBuku] = useState<LibraryBookType>("Fisik");
  const [lokasiRak, setLokasiRak] = useState("");
  const [stokTotal, setStokTotal] = useState("1");
  const [status, setStatus] = useState<LibraryBookStatus>("Tersedia");
  const [deskripsi, setDeskripsi] = useState("");
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [ebookUrl, setEbookUrl] = useState("");
  const [ebookStorageProvider, setEbookStorageProvider] = useState<
    "EXTERNAL" | "BLOB_PRIVATE" | "LOCAL" | null
  >(null);
  const [ebookFileName, setEbookFileName] = useState<string | null>(null);

  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (book) {
      setKodeBuku(book.kodeBuku);
      setCodeManuallyEdited(true);
      setIsbn(book.isbn || "");
      setJudul(book.judul);
      setPenulis(book.penulis);
      setPenerbit(book.penerbit || "");
      setTahunTerbit(book.tahunTerbit ? String(book.tahunTerbit) : "");
      setKategori(book.kategori);
      setJenisBuku(book.jenisBuku);
      setLokasiRak(book.lokasiRak || "");
      setStokTotal(String(book.stokTotal));
      setStatus(book.status);
      setDeskripsi(book.deskripsi || "");
      setCoverUrl(book.coverUrl);
      setEbookUrl(book.ebookUrl || "");
      setEbookStorageProvider(book.ebookStorageProvider);
      setEbookFileName(book.ebookFileName);
    } else {
      const defaultCategory: LibraryCategory = "Penerbangan";
      setKodeBuku(generateNextBookCode(existingCodes, defaultCategory));
      setCodeManuallyEdited(false);
      setIsbn("");
      setJudul("");
      setPenulis("");
      setPenerbit("");
      setTahunTerbit(String(new Date().getFullYear()));
      setKategori(defaultCategory);
      setJenisBuku("Fisik");
      setLokasiRak("Rak A-01");
      setStokTotal("5");
      setStatus("Tersedia");
      setDeskripsi("");
      setCoverUrl(null);
      setEbookUrl("");
      setEbookStorageProvider(null);
      setEbookFileName(null);
    }
  }, [open, book, existingCodes]);

  const handleCategoryChange = (nextCat: LibraryCategory) => {
    setKategori(nextCat);
    if (!isEdit && !codeManuallyEdited) {
      setKodeBuku(generateNextBookCode(existingCodes, nextCat));
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingCover(true);
    try {
      const compressed = await compressImage(file, 420, 0.84);
      setCoverUrl(compressed);
      toast.success("Gambar sampul siap digunakan");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal memproses gambar sampul"
      );
    } finally {
      setUploadingCover(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > Math.floor(4.5 * 1024 * 1024)) {
      toast.error("Ukuran berkas PDF maksimal 4,5 MB");
      return;
    }

    setUploadingPdf(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/library/upload", {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal mengunggah berkas PDF");
      }
      setEbookUrl(json.fileUrl);
      setEbookStorageProvider(json.storageProvider || null);
      setEbookFileName(json.fileName || file.name);
      if (jenisBuku === "Fisik") {
        setJenisBuku("Keduanya");
      }
      toast.success(`Berkas "${json.fileName || file.name}" berhasil diunggah`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengunggah berkas PDF"
      );
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (!kodeBuku.trim() || !judul.trim() || !penulis.trim()) {
      toast.error("Kode buku, judul, dan penulis wajib diisi");
      return;
    }

    const parsedStock = Number(stokTotal);
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      toast.error("Stok total harus berupa bilangan bulat minimal 0");
      return;
    }

    if (
      jenisBuku === "E-Book" &&
      !ebookUrl.trim().startsWith("/api/library/files/library/")
    ) {
      toast.error(
        "Koleksi tipe E-Book wajib mengunggah berkas PDF internal sekolah"
      );
      return;
    }

    setSaving(true);
    try {
      const trimmedEbook = jenisBuku === "Fisik" ? "" : ebookUrl.trim();
      const payload = {
        kodeBuku: kodeBuku.trim().toUpperCase(),
        isbn: isbn.trim() || null,
        judul: judul.trim(),
        penulis: penulis.trim(),
        penerbit: penerbit.trim() || null,
        tahunTerbit: tahunTerbit.trim() ? Number(tahunTerbit.trim()) : null,
        kategori,
        jenisBuku,
        lokasiRak: lokasiRak.trim() || null,
        stokTotal: jenisBuku === "E-Book" ? Math.max(1, parsedStock) : parsedStock,
        deskripsi: deskripsi.trim() || null,
        coverUrl,
        ebookUrl: trimmedEbook || null,
        ebookStorageProvider: trimmedEbook
          ? trimmedEbook.startsWith("/api/library/files/")
            ? ebookStorageProvider || "LOCAL"
            : "EXTERNAL"
          : null,
        ebookFileName: trimmedEbook ? ebookFileName : null,
        status,
      };

      const res = await fetch(
        isEdit ? `/api/library/books/${book!.id}` : "/api/library/books",
        {
          method: isEdit ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan data buku");
      }

      toast.success(
        isEdit
          ? `Data buku "${json.book?.judul || judul}" berhasil diperbarui`
          : `Buku "${json.book?.judul || judul}" berhasil ditambahkan ke katalog`
      );
      onOpenChange(false);
      await onSaved();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan data buku"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900">
            {isEdit ? "Edit Data Koleksi Buku" : "Tambah Koleksi Buku Baru"}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Lengkapi identitas pustaka, kode barcode, ketersediaan fisik, atau berkas E-Book digital.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="book-kode" className="text-xs font-semibold text-slate-700">
                Kode Pustaka (Barcode) *
              </Label>
              <div className="flex gap-1.5">
                <Input
                  id="book-kode"
                  value={kodeBuku}
                  onChange={(e) => {
                    setKodeBuku(e.target.value.toUpperCase());
                    setCodeManuallyEdited(true);
                  }}
                  placeholder="Contoh: BK-PNB-001"
                  className="font-mono text-xs h-10 rounded-xl bg-slate-50 border-slate-200"
                  required
                />
                {!isEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setKodeBuku(generateNextBookCode(existingCodes, kategori));
                      setCodeManuallyEdited(false);
                    }}
                    title="Buat kode otomatis"
                    aria-label="Buat kode buku otomatis"
                    className="h-10 px-2.5 rounded-xl cursor-pointer shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="book-isbn" className="text-xs font-semibold text-slate-700">
                Nomor ISBN
              </Label>
              <Input
                id="book-isbn"
                value={isbn}
                onChange={(e) => setIsbn(e.target.value)}
                placeholder="Contoh: 978-602-1234-01-1"
                className="font-mono text-xs h-10 rounded-xl bg-slate-50 border-slate-200"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="book-judul" className="text-xs font-semibold text-slate-700">
                Judul Buku atau Modul *
              </Label>
              <Input
                id="book-judul"
                value={judul}
                onChange={(e) => setJudul(e.target.value)}
                placeholder="Masukkan judul lengkap buku"
                className="text-xs sm:text-sm h-10 rounded-xl bg-slate-50 border-slate-200"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="book-penulis" className="text-xs font-semibold text-slate-700">
                Penulis *
              </Label>
              <Input
                id="book-penulis"
                value={penulis}
                onChange={(e) => setPenulis(e.target.value)}
                placeholder="Nama pengarang atau tim penyusun"
                className="text-xs h-10 rounded-xl bg-slate-50 border-slate-200"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="book-penerbit" className="text-xs font-semibold text-slate-700">
                  Penerbit
                </Label>
                <Input
                  id="book-penerbit"
                  value={penerbit}
                  onChange={(e) => setPenerbit(e.target.value)}
                  placeholder="Nama penerbit"
                  className="text-xs h-10 rounded-xl bg-slate-50 border-slate-200"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="book-tahun" className="text-xs font-semibold text-slate-700">
                  Tahun
                </Label>
                <Input
                  id="book-tahun"
                  type="number"
                  min={1900}
                  max={2100}
                  value={tahunTerbit}
                  onChange={(e) => setTahunTerbit(e.target.value)}
                  placeholder="2025"
                  className="font-mono text-xs h-10 rounded-xl bg-slate-50 border-slate-200"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="book-kategori" className="text-xs font-semibold text-slate-700">Kategori</Label>
              <Select
                value={kategori}
                onValueChange={(v) =>
                  handleCategoryChange((v || "Umum") as LibraryCategory)
                }
              >
                <SelectTrigger id="book-kategori" className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LIBRARY_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="book-jenis" className="text-xs font-semibold text-slate-700">Jenis Koleksi</Label>
              <Select
                value={jenisBuku}
                onValueChange={(v) => {
                  const nextType = (v || "Fisik") as LibraryBookType;
                  setJenisBuku(nextType);
                  if (nextType === "Fisik") {
                    setEbookUrl("");
                    setEbookStorageProvider(null);
                    setEbookFileName(null);
                  }
                }}
              >
                <SelectTrigger id="book-jenis" className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LIBRARY_BOOK_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="book-rak" className="text-xs font-semibold text-slate-700">
                Lokasi Rak
              </Label>
              <Input
                id="book-rak"
                value={lokasiRak}
                onChange={(e) => setLokasiRak(e.target.value)}
                placeholder="Contoh: Rak A-01"
                className="text-xs h-10 rounded-xl bg-slate-50 border-slate-200"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="book-stok" className="text-xs font-semibold text-slate-700">
                  Stok Total
                </Label>
                <Input
                  id="book-stok"
                  type="number"
                  min={0}
                  max={5000}
                  value={jenisBuku === "E-Book" ? "1" : stokTotal}
                  disabled={jenisBuku === "E-Book"}
                  onChange={(e) => setStokTotal(e.target.value)}
                  className="font-mono text-xs h-10 rounded-xl bg-slate-50 border-slate-200"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="book-status" className="text-xs font-semibold text-slate-700">Status</Label>
                <Select
                  value={status}
                  onValueChange={(v) =>
                    setStatus((v || "Tersedia") as LibraryBookStatus)
                  }
                >
                  <SelectTrigger id="book-status" className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LIBRARY_BOOK_STATUSES.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Pratinjau Barcode Code-128 langsung */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-800">
                Pratinjau Label Barcode Code-128
              </p>
              <p className="text-[11px] text-slate-500">
                Siap dipindai menggunakan pemindai barcode USB dan dicetak pada stiker A4.
              </p>
            </div>
            <div className="w-full sm:w-56 rounded-lg border border-slate-200 bg-white p-2">
              <Code128Barcode value={kodeBuku} height={38} moduleWidth={1.5} fontSize={10} />
            </div>
          </div>

          {/* Berkas E-Book PDF Internal Sekolah (selalu tampil agar langsung terlihat saat tambah buku) */}
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-xs font-semibold text-emerald-950">
                    Berkas E-Book PDF Internal Sekolah
                  </p>
                  <span
                    className={
                      jenisBuku === "E-Book"
                        ? "rounded-full bg-rose-100 text-rose-700 border border-rose-200 px-2 py-0.5 text-[10px] font-semibold"
                        : "rounded-full bg-white text-emerald-800 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold"
                    }
                  >
                    {jenisBuku === "E-Book"
                      ? "Wajib Diunggah"
                      : jenisBuku === "Keduanya"
                        ? "Fisik + Digital"
                        : "Opsional (Otomatis jadi Keduanya)"}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-800/80">
                  Unggah file PDF (maksimal 4,5 MB). Siswa &amp; Guru hanya dapat membaca di aplikasi dengan watermark dan tidak dapat mengunduh file.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer transition-colors shrink-0">
                {uploadingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>
                  {uploadingPdf
                    ? "Mengunggah..."
                    : ebookUrl
                      ? "Ganti PDF"
                      : "Unggah PDF"}
                </span>
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={handlePdfUpload}
                  disabled={uploadingPdf}
                  className="sr-only"
                />
              </label>
            </div>

            {ebookUrl && ebookUrl.startsWith("/api/library/files/library/") ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">
                      {ebookFileName || "Dokumen-Ebook-Internal.pdf"}
                    </p>
                    <p className="text-[10px] text-emerald-700 font-medium">
                      Tersimpan di penyimpanan privat sekolah (Terproteksi)
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => {
                    setEbookUrl("");
                    setEbookFileName(null);
                    setEbookStorageProvider(null);
                  }}
                  title="Hapus berkas PDF E-Book"
                  aria-label="Hapus berkas PDF E-Book"
                  className="text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-emerald-300/80 bg-white/70 px-3 py-2.5 text-[11px] text-slate-600">
                {jenisBuku === "Fisik"
                  ? "Koleksi saat ini bertipe Fisik. Klik Unggah PDF di atas bila ingin sekaligus menyediakan versi E-Book digital (jenis otomatis berubah ke Keduanya)."
                  : "Belum ada berkas PDF yang diunggah. Klik Unggah PDF untuk melampirkan buku digital internal sekolah."}
              </div>
            )}
          </div>

          {/* Sampul Buku & Ringkasan */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Gambar Sampul
              </Label>
              <div className="flex items-center gap-2.5">
                {coverUrl ? (
                  <div className="relative h-16 w-12 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={coverUrl}
                      alt="Pratinjau sampul"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="h-16 w-12 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                    <ImagePlus className="h-4 w-4" />
                  </div>
                )}
                <div className="flex flex-col gap-1.5">
                  <label className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                    {uploadingCover ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="h-3 w-3" />
                    )}
                    <span>{coverUrl ? "Ganti" : "Pilih Foto"}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleCoverUpload}
                      disabled={uploadingCover}
                      className="sr-only"
                    />
                  </label>
                  {coverUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverUrl(null)}
                      className="text-left text-[11px] font-medium text-rose-600 hover:underline cursor-pointer"
                    >
                      Hapus sampul
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="book-deskripsi" className="text-xs font-semibold text-slate-700">
                Ringkasan Isi Buku
              </Label>
              <Textarea
                id="book-deskripsi"
                value={deskripsi}
                onChange={(e) => setDeskripsi(e.target.value)}
                rows={3}
                placeholder="Sinopsis singkat atau cakupan materi buku..."
                className="text-xs rounded-xl bg-slate-50 border-slate-200 resize-none"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={saving}
              className="cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving || uploadingPdf || uploadingCover}
              className="bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              {isEdit ? "Simpan Perubahan" : "Simpan Buku"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
