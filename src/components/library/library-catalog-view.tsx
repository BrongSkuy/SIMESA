"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Eye,
  FileText,
  Library,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LibraryEbookDialog } from "@/components/library/library-ebook-dialog";
import {
  LIBRARY_BOOK_TYPES,
  LIBRARY_CATEGORIES,
  diffCalendarDays,
  formatRupiah,
  getBookCoverGradient,
  getBookStockBadgeClass,
  getFineStatusBadgeClass,
  getLoanStatusBadgeClass,
  type LibraryBookDTO,
  type LibraryLoanDTO,
  type LibraryStatsDTO,
} from "@/lib/library";
import { cn, getTodayWIB } from "@/lib/utils";

interface LibraryCatalogViewProps {
  portalLabel?: string;
}

export function LibraryCatalogView({
  portalLabel = "Portal Perpustakaan",
}: LibraryCatalogViewProps) {
  const [activeTab, setActiveTab] = useState<"katalog" | "pinjaman">("katalog");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [books, setBooks] = useState<LibraryBookDTO[]>([]);
  const [loans, setLoans] = useState<LibraryLoanDTO[]>([]);
  const [stats, setStats] = useState<LibraryStatsDTO | null>(null);

  const [search, setSearch] = useState("");
  const [kategoriFilter, setKategoriFilter] = useState("all");
  const [jenisFilter, setJenisFilter] = useState("all");

  const [detailBook, setDetailBook] = useState<LibraryBookDTO | null>(null);
  const [ebookBook, setEbookBook] = useState<LibraryBookDTO | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const [booksRes, loansRes, statsRes] = await Promise.all([
        fetch("/api/library/books?status=Tersedia", { cache: "no-store" }),
        fetch("/api/library/loans?scope=mine", { cache: "no-store" }),
        fetch("/api/library/stats", { cache: "no-store" }),
      ]);
      const [booksJson, loansJson, statsJson] = await Promise.all([
        booksRes.json().catch(() => ({})),
        loansRes.json().catch(() => ({})),
        statsRes.json().catch(() => ({})),
      ]);

      if (!booksRes.ok) {
        throw new Error(booksJson.error || "Gagal memuat katalog buku");
      }
      if (!loansRes.ok) {
        throw new Error(loansJson.error || "Gagal memuat riwayat pinjaman");
      }
      if (!statsRes.ok) {
        throw new Error(statsJson.error || "Gagal memuat statistik pustaka");
      }

      setBooks((booksJson.books || []) as LibraryBookDTO[]);
      setLoans((loansJson.loans || []) as LibraryLoanDTO[]);
      setStats((statsJson.stats || null) as LibraryStatsDTO | null);
      setFetchError(null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Gagal memuat data perpustakaan";
      setFetchError(msg);
      if (!silent) toast.error(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(true);
  }, [loadData]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((b) => {
      if (kategoriFilter !== "all" && b.kategori !== kategoriFilter) return false;
      if (jenisFilter === "has-ebook") {
        if (b.jenisBuku !== "E-Book" && b.jenisBuku !== "Keduanya") return false;
      } else if (jenisFilter !== "all" && b.jenisBuku !== jenisFilter) {
        return false;
      }
      if (!q) return true;
      return (
        b.judul.toLowerCase().includes(q) ||
        b.penulis.toLowerCase().includes(q) ||
        b.kodeBuku.toLowerCase().includes(q) ||
        (b.deskripsi || "").toLowerCase().includes(q)
      );
    });
  }, [books, search, kategoriFilter, jenisFilter]);

  const todayWib = getTodayWIB();

  if (loading) {
    return (
      <ModulePageShell
        title="Perpustakaan Digital"
        eyebrow={`${portalLabel} | SMK Penerbangan Dirgantara`}
        description="Jelajahi katalog buku cetak dan bacaan E-Book digital sekolah, serta pantau status peminjaman pribadi Anda."
        icon={Library}
        theme="emerald"
        stats={[
          { label: "Koleksi Tersedia", value: "...", sublabel: "Judul aktif" },
          { label: "Koleksi E-Book", value: "...", sublabel: "Dapat dibaca daring" },
          { label: "Sedang Saya Pinjam", value: "...", sublabel: "Pinjaman aktif" },
          { label: "Denda Belum Lunas", value: "...", sublabel: "Tagihan aktif" },
        ]}
        sheetClassName="p-8"
      >
        <div className="flex flex-col items-center justify-center py-20 gap-2.5 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
          <p className="text-xs font-medium">Memuat katalog perpustakaan...</p>
        </div>
      </ModulePageShell>
    );
  }

  return (
    <ModulePageShell
      title="Perpustakaan Digital"
      eyebrow={`${portalLabel} | SMK Penerbangan Dirgantara`}
      description="Jelajahi katalog buku cetak dan bacaan E-Book digital sekolah, cek ketersediaan rak, serta pantau status peminjaman pribadi Anda."
      icon={Library}
      theme="emerald"
      actions={
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadData(false)}
          disabled={refreshing}
          className="gap-1.5 cursor-pointer"
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
          />
          Muat Ulang
        </Button>
      }
      stats={[
        {
          label: "Koleksi Tersedia",
          value: stats?.totalJudul ?? books.length,
          sublabel: `${stats?.eksemplarTersedia ?? 0} eksemplar fisik di rak`,
          tone: "emerald",
          onClick: () => setActiveTab("katalog"),
          active: activeTab === "katalog",
        },
        {
          label: "Koleksi E-Book",
          value: stats?.totalEbook ?? 0,
          sublabel: "Dapat dibaca langsung secara daring",
          tone: "blue",
          onClick: () => {
            setActiveTab("katalog");
            setJenisFilter("has-ebook");
          },
        },
        {
          label: "Sedang Saya Pinjam",
          value: stats?.myActiveLoans ?? 0,
          sublabel:
            (stats?.myOverdueLoans ?? 0) > 0
              ? `${stats?.myOverdueLoans} melewati jatuh tempo`
              : "Semua sesuai tenggat waktu",
          tone: (stats?.myOverdueLoans ?? 0) > 0 ? "amber" : "default",
          onClick: () => setActiveTab("pinjaman"),
          active: activeTab === "pinjaman",
        },
        {
          label: "Denda Belum Lunas",
          value: formatRupiah(stats?.myUnpaidFine ?? 0),
          sublabel:
            (stats?.myUnpaidFine ?? 0) > 0
              ? "Hubungi petugas perpustakaan"
              : "Tidak ada tagihan denda",
          tone: (stats?.myUnpaidFine ?? 0) > 0 ? "rose" : "emerald",
          onClick: () => setActiveTab("pinjaman"),
        },
      ]}
      tabsLabel="Navigasi katalog dan pinjaman perpustakaan"
      activeTab={activeTab}
      onTabChange={(k) => setActiveTab(k as "katalog" | "pinjaman")}
      tabs={[
        {
          key: "katalog",
          label: "Katalog Buku dan E-Book",
          badge: (
            <span
              className={cn(
                "inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono",
                activeTab === "katalog"
                  ? "bg-emerald-500/15 text-emerald-700"
                  : "bg-white/15 text-white"
              )}
            >
              {books.length}
            </span>
          ),
        },
        {
          key: "pinjaman",
          label: "Riwayat Pinjaman Saya",
          badge: (
            <span
              className={cn(
                "inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono",
                activeTab === "pinjaman"
                  ? "bg-blue-500/15 text-blue-700"
                  : "bg-white/15 text-white"
              )}
            >
              {loans.length}
            </span>
          ),
        },
      ]}
      sheetClassName="p-5 sm:p-6 space-y-5"
    >
      {fetchError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-rose-900">
                Gagal Memuat Katalog Perpustakaan
              </p>
              <p className="text-xs text-rose-800">{fetchError}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadData(false)}
            className="gap-1.5 border-rose-300 bg-white text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Coba Muat Ulang
          </Button>
        </div>
      )}

      {/* TAB 1: KATALOG BUKU & E-BOOK */}
      {activeTab === "katalog" && (
        <div className="space-y-5">
          <div className="pb-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari judul buku, penulis, atau kode pustaka..."
                className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 md:w-[340px]">
              <Select
                value={kategoriFilter}
                onValueChange={(v) => setKategoriFilter(v || "all")}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                  <SelectValue placeholder="Kategori" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Kategori</SelectItem>
                  {LIBRARY_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={jenisFilter}
                onValueChange={(v) => setJenisFilter(v || "all")}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                  <SelectValue placeholder="Jenis" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Jenis</SelectItem>
                  <SelectItem value="has-ebook">Semua dengan E-Book</SelectItem>
                  {LIBRARY_BOOK_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {filteredBooks.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="Buku Tidak Ditemukan"
              description="Coba ubah kata kunci pencarian atau pilih kategori koleksi yang lain."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredBooks.map((book) => (
                <article
                  key={book.id}
                  className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs hover:shadow-md hover:border-emerald-200 transition-all overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="flex gap-3.5 p-4 border-b border-slate-100">
                      {book.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={book.coverUrl}
                          alt={book.judul}
                          className="h-24 w-16 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div
                          className={cn(
                            "h-24 w-16 rounded-xl bg-gradient-to-br flex flex-col items-center justify-center p-2 text-white text-center shrink-0",
                            getBookCoverGradient(book.kategori)
                          )}
                        >
                          <BookOpen className="h-5 w-5 opacity-90 mb-1" />
                          <span className="text-[9px] font-bold uppercase tracking-wider leading-tight">
                            {book.kategori}
                          </span>
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded-md">
                            {book.kodeBuku}
                          </span>
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-semibold border font-mono tabular-nums",
                              getBookStockBadgeClass(
                                book.stokTersedia,
                                book.jenisBuku,
                                book.status
                              )
                            )}
                          >
                            {book.jenisBuku === "E-Book"
                              ? "E-Book"
                              : book.stokTersedia > 0
                                ? `${book.stokTersedia} tersedia`
                                : "Dipinjam semua"}
                          </span>
                        </div>

                        <h2 className="text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                          {book.judul}
                        </h2>
                        <p className="text-xs text-slate-500 truncate">
                          {book.penulis}
                        </p>
                      </div>
                    </div>

                    <div className="px-4 py-3 space-y-2">
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {book.deskripsi ||
                          "Koleksi resmi perpustakaan SMK Penerbangan Dirgantara."}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 border border-slate-200/80 px-2 py-0.5">
                          <MapPin className="h-3 w-3 text-emerald-700" />
                          {book.lokasiRak || "Rak Utama"}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 border border-slate-200/80 px-2 py-0.5">
                          {book.jenisBuku}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-1 flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDetailBook(book)}
                      className="flex-1 h-9 rounded-xl text-xs gap-1.5 cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Detail Koleksi
                    </Button>
                    {book.ebookUrl && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setEbookBook(book)}
                        className="flex-1 h-9 rounded-xl text-xs gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Baca E-Book
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: RIWAYAT PINJAMAN SAYA */}
      {activeTab === "pinjaman" && (
        <div className="space-y-4">
          {loans.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title="Belum Ada Riwayat Peminjaman"
              description="Anda belum memiliki transaksi peminjaman buku fisik di perpustakaan. Kunjungi ruang perpustakaan dengan membawa kartu pelajar atau identitas untuk meminjam buku."
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel riwayat peminjaman buku pribadi"
              className="overflow-x-auto rounded-xl border border-slate-200/80"
            >
              <Table>
                <TableHeader className="bg-slate-50/60">
                  <TableRow>
                    <TableHead>Kode dan Judul Buku</TableHead>
                    <TableHead>Tanggal Pinjam</TableHead>
                    <TableHead>Jatuh Tempo</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Denda</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loans.map((loan) => {
                    const isActive =
                      loan.status === "Dipinjam" || loan.status === "Terlambat";
                    const remainingDays = diffCalendarDays(
                      todayWib,
                      loan.tanggalJatuhTempo
                    );
                    const shownFine =
                      loan.dendaNominal > 0
                        ? loan.dendaNominal
                        : loan.estimasiDenda;

                    return (
                      <TableRow key={loan.id} className="hover:bg-slate-50/90">
                        <TableCell>
                          <div className="space-y-0.5">
                            <p className="font-mono text-[11px] font-semibold text-emerald-800">
                              {loan.kodePeminjaman}
                            </p>
                            <p className="text-xs font-semibold text-slate-900">
                              {loan.bookJudul}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {loan.bookKode}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-slate-600 tabular-nums">
                          {loan.tanggalPinjam}
                        </TableCell>
                        <TableCell>
                          <div className="space-y-0.5">
                            <p className="font-mono text-xs text-slate-700 tabular-nums">
                              {loan.tanggalJatuhTempo}
                            </p>
                            {isActive && (
                              <p
                                className={cn(
                                  "text-[11px] font-medium",
                                  remainingDays < 0
                                    ? "text-rose-700"
                                    : remainingDays <= 2
                                      ? "text-amber-700"
                                      : "text-emerald-700"
                                )}
                              >
                                {remainingDays < 0
                                  ? `Terlambat ${Math.abs(remainingDays)} hari`
                                  : remainingDays === 0
                                    ? "Jatuh tempo hari ini"
                                    : `Sisa ${remainingDays} hari`}
                              </p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border",
                              getLoanStatusBadgeClass(loan.effectiveStatus)
                            )}
                          >
                            {loan.effectiveStatus}
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                              {shownFine > 0 ? formatRupiah(shownFine) : "-"}
                            </p>
                            <span
                              className={cn(
                                "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border",
                                loan.dendaNominal === 0 && loan.estimasiDenda > 0
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : getFineStatusBadgeClass(loan.statusDenda)
                              )}
                            >
                              {loan.dendaNominal === 0 && loan.estimasiDenda > 0
                                ? "Estimasi Berjalan"
                                : loan.statusDenda}
                            </span>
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

      {/* Modal Detail Koleksi Buku */}
      <Dialog
        open={Boolean(detailBook)}
        onOpenChange={(open) => {
          if (!open) setDetailBook(null);
        }}
      >
        <DialogContent className="rounded-2xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {detailBook?.judul || "Detail Koleksi"}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {detailBook?.penulis}
              {detailBook?.penerbit ? ` · ${detailBook.penerbit}` : ""}
              {detailBook?.tahunTerbit ? ` (${detailBook.tahunTerbit})` : ""}
            </DialogDescription>
          </DialogHeader>

          {detailBook && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div>
                  <span className="text-slate-500 block">Kode Pustaka</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {detailBook.kodeBuku}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Kategori dan Jenis</span>
                  <span className="font-semibold text-slate-900">
                    {detailBook.kategori} ({detailBook.jenisBuku})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Lokasi Rak</span>
                  <span className="font-semibold text-slate-900">
                    {detailBook.lokasiRak || "Rak Utama"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Ketersediaan Fisik</span>
                  <span className="font-mono font-semibold text-emerald-800">
                    {detailBook.jenisBuku === "E-Book"
                      ? "Tersedia Daring"
                      : `${detailBook.stokTersedia} dari ${detailBook.stokTotal} eksemplar`}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-slate-700">Ringkasan Materi</p>
                <p className="text-slate-600 leading-relaxed">
                  {detailBook.deskripsi ||
                    "Belum ada deskripsi ringkas untuk koleksi ini."}
                </p>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDetailBook(null)}
              className="cursor-pointer"
            >
              Tutup
            </Button>
            {detailBook?.ebookUrl && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const target = detailBook;
                  setDetailBook(null);
                  setEbookBook(target);
                }}
                className="gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                Baca E-Book
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Baca E-Book */}
      <LibraryEbookDialog
        book={ebookBook}
        onOpenChange={(open) => {
          if (!open) setEbookBook(null);
        }}
      />
    </ModulePageShell>
  );
}
