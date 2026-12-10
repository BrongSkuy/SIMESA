"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Barcode,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit,
  FileDown,
  FileSpreadsheet,
  FileText,
  Library,
  Loader2,
  AlertCircle,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  Search,
  Settings,
  Trash2,
  AlertTriangle,
  Banknote,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Code128Barcode } from "@/components/library/code128-barcode";
import { LibraryBookDialog } from "@/components/library/library-book-dialog";
import { LibraryBarcodeDialog } from "@/components/library/library-barcode-dialog";
import { LibraryEbookDialog } from "@/components/library/library-ebook-dialog";
import {
  DEFAULT_LIBRARY_SETTINGS,
  LIBRARY_BOOK_STATUSES,
  LIBRARY_BOOK_TYPES,
  LIBRARY_CATEGORIES,
  LIBRARY_FINE_STATUSES,
  LIBRARY_LOAN_STATUSES,
  MAX_LOAN_EXTENSIONS,
  addDaysWib,
  buildBarcodeLabelsPrintHtml,
  buildLibraryLoansReportHtml,
  formatRupiah,
  getBookCoverGradient,
  getBookStockBadgeClass,
  getFineStatusBadgeClass,
  getLoanStatusBadgeClass,
  type LibraryBookDTO,
  type LibraryBorrowerDTO,
  type LibraryLoanDTO,
  type LibrarySettingsDTO,
  type LibraryStatsDTO,
} from "@/lib/library";
import { downloadStyledExcel, statusBadgeCellStyle } from "@/lib/excel-styled";
import {
  formatLetterDateIndonesia,
  printIsolatedHtmlDocument,
} from "@/lib/school-letterhead";
import { cn, getTodayWIB } from "@/lib/utils";

interface LibraryManagementViewProps {
  readOnly?: boolean;
  actorName?: string;
  actorRoleLabel?: string;
  currentUserId?: string;
  canDeleteArchives?: boolean;
  canSeedDefaults?: boolean;
  canDownloadEbook?: boolean;
}

type LibraryTabKey = "katalog" | "sirkulasi" | "riwayat" | "barcode" | "pengaturan";

export function LibraryManagementView({
  readOnly = false,
  actorName = "Staf Perpustakaan",
  actorRoleLabel = "Petugas Perpustakaan",
  currentUserId = "",
  canDeleteArchives = false,
  canSeedDefaults = false,
  canDownloadEbook = false,
}: LibraryManagementViewProps) {
  const [activeTab, setActiveTab] = useState<LibraryTabKey>("katalog");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [books, setBooks] = useState<LibraryBookDTO[]>([]);
  const [loans, setLoans] = useState<LibraryLoanDTO[]>([]);
  const [borrowers, setBorrowers] = useState<LibraryBorrowerDTO[]>([]);
  const [settings, setSettings] = useState<LibrarySettingsDTO>({
    ...DEFAULT_LIBRARY_SETTINGS,
    updatedBy: null,
    updatedAt: "",
  });
  const [stats, setStats] = useState<LibraryStatsDTO | null>(null);

  // Filter Tab 1: Katalog Buku
  const [bookSearch, setBookSearch] = useState("");
  const [bookCategoryFilter, setBookCategoryFilter] = useState("all");
  const [bookTypeFilter, setBookTypeFilter] = useState("all");
  const [bookStatusFilter, setBookStatusFilter] = useState("all");
  const [bookPage, setBookPage] = useState(1);
  const BOOKS_PER_PAGE = 12;

  // Dialog Katalog
  const [bookDialogOpen, setBookDialogOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<LibraryBookDTO | null>(null);
  const [barcodePreviewBook, setBarcodePreviewBook] =
    useState<LibraryBookDTO | null>(null);
  const [ebookPreviewBook, setEbookPreviewBook] =
    useState<LibraryBookDTO | null>(null);
  const [deleteBookTarget, setDeleteBookTarget] =
    useState<LibraryBookDTO | null>(null);
  const [deletingBook, setDeletingBook] = useState(false);

  // Tab 2: Peminjaman & Pengembalian + USB Barcode Scanner
  const [scannerInput, setScannerInput] = useState("");
  const [scannedBook, setScannedBook] = useState<LibraryBookDTO | null>(null);
  const [borrowerQuery, setBorrowerQuery] = useState("");
  const [selectedBorrowerUserId, setSelectedBorrowerUserId] = useState("");
  const [selectedLoanBookId, setSelectedLoanBookId] = useState("");
  const [loanDurationDays, setLoanDurationDays] = useState("7");
  const [loanCatatan, setLoanCatatan] = useState("");
  const [creatingLoan, setCreatingLoan] = useState(false);
  const [activeLoanSearch, setActiveLoanSearch] = useState("");

  // Dialog Konfirmasi Pengembalian / Aksi Sirkulasi & Denda
  const [returnTarget, setReturnTarget] = useState<LibraryLoanDTO | null>(null);
  const [returnCatatan, setReturnCatatan] = useState("");
  const [extendTarget, setExtendTarget] = useState<LibraryLoanDTO | null>(null);
  const [lostTarget, setLostTarget] = useState<LibraryLoanDTO | null>(null);
  const [payFineTarget, setPayFineTarget] = useState<LibraryLoanDTO | null>(null);
  const [waiveFineTarget, setWaiveFineTarget] = useState<LibraryLoanDTO | null>(null);
  const [waiveCatatan, setWaiveCatatan] = useState("");
  const [processingLoanId, setProcessingLoanId] = useState<string | null>(null);

  // Filter Tab 3: Riwayat & Denda
  const [historySearch, setHistorySearch] = useState("");
  const [historyStatusFilter, setHistoryStatusFilter] = useState("all");
  const [historyFineFilter, setHistoryFineFilter] = useState("all");
  const [historyOnlyMine, setHistoryOnlyMine] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const HISTORY_PER_PAGE = 15;
  const [deleteLoanTarget, setDeleteLoanTarget] =
    useState<LibraryLoanDTO | null>(null);
  const [deletingLoan, setDeletingLoan] = useState(false);

  // Tab 4: Cetak Label Barcode A4
  const [labelCopies, setLabelCopies] = useState<Record<string, number>>({});
  const [labelSearch, setLabelSearch] = useState("");
  const [showAllLabelBooks, setShowAllLabelBooks] = useState(false);

  // Tab 5: Pengaturan Denda
  const [dendaPerHariInput, setDendaPerHariInput] = useState("1000");
  const [lamaPinjamInput, setLamaPinjamInput] = useState("7");
  const [maksBukuInput, setMaksBukuInput] = useState("3");
  const [dendaHilangInput, setDendaHilangInput] = useState("50000");
  const [savingSettings, setSavingSettings] = useState(false);
  const [seedingDefaults, setSeedingDefaults] = useState(false);

  const loadAllData = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const requests: Promise<Response>[] = [
          fetch("/api/library/books", { cache: "no-store" }),
          fetch("/api/library/loans", { cache: "no-store" }),
          fetch("/api/library/settings", { cache: "no-store" }),
          fetch("/api/library/stats", { cache: "no-store" }),
        ];
        if (!readOnly) {
          requests.push(fetch("/api/library/borrowers", { cache: "no-store" }));
        }

        const responses = await Promise.all(requests);
        const payloads = await Promise.all(
          responses.map((r) => r.json().catch(() => ({})))
        );

        for (let i = 0; i < responses.length; i++) {
          if (!responses[i].ok) {
            throw new Error(
              payloads[i]?.error || "Gagal memuat data perpustakaan"
            );
          }
        }

        const fetchedBooks = (payloads[0].books || []) as LibraryBookDTO[];
        const fetchedLoans = (payloads[1].loans || []) as LibraryLoanDTO[];
        const fetchedSettings = payloads[2].settings as LibrarySettingsDTO;
        const fetchedStats = payloads[3].stats as LibraryStatsDTO;

        setBooks(fetchedBooks);
        setLoans(fetchedLoans);
        if (fetchedSettings) {
          setSettings(fetchedSettings);
          setDendaPerHariInput(String(fetchedSettings.dendaPerHari));
          setLamaPinjamInput(String(fetchedSettings.lamaPinjamMaksHari));
          setMaksBukuInput(String(fetchedSettings.maksBukuPerPeminjam));
          setDendaHilangInput(String(fetchedSettings.dendaBukuHilang));
          setLoanDurationDays(String(fetchedSettings.lamaPinjamMaksHari));
        }
        setStats(fetchedStats);
        if (!readOnly && payloads[4]?.borrowers) {
          setBorrowers(payloads[4].borrowers as LibraryBorrowerDTO[]);
        }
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
    },
    [readOnly]
  );

  useEffect(() => {
    void loadAllData(true);
  }, [loadAllData]);

  const existingCodes = useMemo(() => books.map((b) => b.kodeBuku), [books]);

  const filteredBooks = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    return books.filter((b) => {
      if (bookCategoryFilter !== "all" && b.kategori !== bookCategoryFilter) {
        return false;
      }
      if (bookTypeFilter !== "all" && b.jenisBuku !== bookTypeFilter) {
        return false;
      }
      if (bookStatusFilter !== "all" && b.status !== bookStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        b.judul.toLowerCase().includes(q) ||
        b.penulis.toLowerCase().includes(q) ||
        b.kodeBuku.toLowerCase().includes(q) ||
        (b.isbn || "").toLowerCase().includes(q) ||
        (b.lokasiRak || "").toLowerCase().includes(q)
      );
    });
  }, [books, bookSearch, bookCategoryFilter, bookTypeFilter, bookStatusFilter]);

  const totalBookPages = Math.max(1, Math.ceil(filteredBooks.length / BOOKS_PER_PAGE));
  const safeBookPage = Math.min(bookPage, totalBookPages);
  const pagedBooks = useMemo(() => {
    const start = (safeBookPage - 1) * BOOKS_PER_PAGE;
    return filteredBooks.slice(start, start + BOOKS_PER_PAGE);
  }, [filteredBooks, safeBookPage]);

  const activeLoans = useMemo(() => {
    const q = activeLoanSearch.trim().toLowerCase();
    return loans.filter((l) => {
      const isActive = l.status === "Dipinjam" || l.status === "Terlambat";
      if (!isActive) return false;
      if (!q) return true;
      return (
        l.kodePeminjaman.toLowerCase().includes(q) ||
        l.bookKode.toLowerCase().includes(q) ||
        l.bookJudul.toLowerCase().includes(q) ||
        l.borrowerName.toLowerCase().includes(q) ||
        l.borrowerIdentity.toLowerCase().includes(q)
      );
    });
  }, [loans, activeLoanSearch]);

  const filteredHistoryLoans = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return loans.filter((l) => {
      if (historyOnlyMine && currentUserId && l.borrowerUserId !== currentUserId) {
        return false;
      }
      if (
        historyStatusFilter !== "all" &&
        l.effectiveStatus !== historyStatusFilter
      ) {
        return false;
      }
      if (historyFineFilter !== "all" && l.statusDenda !== historyFineFilter) {
        return false;
      }
      if (!q) return true;
      return (
        l.kodePeminjaman.toLowerCase().includes(q) ||
        l.bookKode.toLowerCase().includes(q) ||
        l.bookJudul.toLowerCase().includes(q) ||
        l.borrowerName.toLowerCase().includes(q) ||
        l.borrowerIdentity.toLowerCase().includes(q)
      );
    });
  }, [
    loans,
    historySearch,
    historyStatusFilter,
    historyFineFilter,
    historyOnlyMine,
    currentUserId,
  ]);

  const totalHistoryPages = Math.max(
    1,
    Math.ceil(filteredHistoryLoans.length / HISTORY_PER_PAGE)
  );
  const safeHistoryPage = Math.min(historyPage, totalHistoryPages);
  const pagedHistoryLoans = useMemo(() => {
    const start = (safeHistoryPage - 1) * HISTORY_PER_PAGE;
    return filteredHistoryLoans.slice(start, start + HISTORY_PER_PAGE);
  }, [filteredHistoryLoans, safeHistoryPage]);

  const filteredBorrowers = useMemo(() => {
    const q = borrowerQuery.trim().toLowerCase();
    if (!q) return borrowers.slice(0, 60);
    return borrowers
      .filter(
        (b) =>
          b.nama.toLowerCase().includes(q) ||
          b.identitas.toLowerCase().includes(q) ||
          (b.kelas || "").toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [borrowers, borrowerQuery]);

  const borrowableBooks = useMemo(
    () =>
      books.filter(
        (b) =>
          b.status === "Tersedia" &&
          b.jenisBuku !== "E-Book" &&
          b.stokTersedia > 0
      ),
    [books]
  );

  const selectedBorrowerObj = useMemo(
    () => borrowers.find((b) => b.userId === selectedBorrowerUserId) || null,
    [borrowers, selectedBorrowerUserId]
  );

  const filteredLabelBooks = useMemo(() => {
    const q = labelSearch.trim().toLowerCase();
    return books.filter((b) => {
      if (!showAllLabelBooks && (b.jenisBuku === "E-Book" || b.status !== "Tersedia")) {
        return false;
      }
      return (
        !q ||
        b.kodeBuku.toLowerCase().includes(q) ||
        b.judul.toLowerCase().includes(q) ||
        (b.lokasiRak || "").toLowerCase().includes(q)
      );
    });
  }, [books, labelSearch, showAllLabelBooks]);

  const selectedLabelCount = useMemo(
    () =>
      Object.values(labelCopies).reduce((acc, qty) => acc + (qty > 0 ? qty : 0), 0),
    [labelCopies]
  );

  const handleBarcodeScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawCode = scannerInput.trim().toUpperCase();
    if (!rawCode) {
      toast.error("Masukkan atau pindai kode barcode buku terlebih dahulu");
      return;
    }

    const foundLocal = books.find(
      (b) => b.kodeBuku.toUpperCase() === rawCode
    );
    if (foundLocal) {
      setScannedBook(foundLocal);
      if (foundLocal.jenisBuku !== "E-Book" && foundLocal.stokTersedia > 0) {
        setSelectedLoanBookId(foundLocal.id);
      }
      toast.success(`Buku ditemukan: ${foundLocal.judul}`);
      return;
    }

    try {
      const res = await fetch(
        `/api/library/books?kodeBuku=${encodeURIComponent(rawCode)}`,
        { cache: "no-store" }
      );
      const json = await res.json().catch(() => ({}));
      const matched = (json.books || [])[0] as LibraryBookDTO | undefined;
      if (!matched) {
        setScannedBook(null);
        toast.error(`Buku dengan kode ${rawCode} tidak ditemukan`);
        return;
      }
      setScannedBook(matched);
      if (matched.jenisBuku !== "E-Book" && matched.stokTersedia > 0) {
        setSelectedLoanBookId(matched.id);
      }
      toast.success(`Buku ditemukan: ${matched.judul}`);
    } catch {
      toast.error("Gagal mencari kode barcode buku");
    }
  };

  const liveScannedBook = useMemo(() => {
    if (!scannedBook) return null;
    return books.find((b) => b.id === scannedBook.id) || scannedBook;
  }, [scannedBook, books]);

  const scannedBookActiveLoans = useMemo(() => {
    if (!liveScannedBook) return [];
    return activeLoans.filter((l) => l.bookId === liveScannedBook.id);
  }, [liveScannedBook, activeLoans]);

  const handleSeedDefaults = async () => {
    if (readOnly || seedingDefaults) return;
    setSeedingDefaults(true);
    try {
      const res = await fetch("/api/library/seed-defaults", {
        method: "POST",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal memuat katalog contoh");
      }
      toast.success(
        `Berhasil memuat ${json.insertedBooks || 0} buku contoh ke katalog perpustakaan`
      );
      await loadAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal memuat katalog contoh"
      );
    } finally {
      setSeedingDefaults(false);
    }
  };

  const handleCreateLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || creatingLoan) return;
    if (!selectedLoanBookId || !selectedBorrowerUserId) {
      toast.error("Pilih buku fisik dan anggota peminjam terlebih dahulu");
      return;
    }

    setCreatingLoan(true);
    try {
      const res = await fetch("/api/library/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId: selectedLoanBookId,
          borrowerUserId: selectedBorrowerUserId,
          lamaPinjamHari: Number(loanDurationDays) || settings.lamaPinjamMaksHari,
          catatan: loanCatatan.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal mencatat peminjaman buku");
      }

      toast.success(
        `Peminjaman ${json.loan?.kodePeminjaman || ""} untuk ${json.loan?.borrowerName || "peminjam"} berhasil dicatat`
      );
      setSelectedLoanBookId("");
      setSelectedBorrowerUserId("");
      setLoanCatatan("");
      setScannerInput("");
      setScannedBook(null);
      await loadAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mencatat peminjaman buku"
      );
    } finally {
      setCreatingLoan(false);
    }
  };

  const handleLoanAction = async (
    loan: LibraryLoanDTO,
    action: "return" | "extend" | "mark_lost" | "pay_fine" | "waive_fine",
    catatan?: string
  ) => {
    if (readOnly || processingLoanId) return;
    setProcessingLoanId(loan.id);
    try {
      const res = await fetch(`/api/library/loans/${loan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          extraDays: action === "extend" ? settings.lamaPinjamMaksHari : undefined,
          catatan,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal memproses transaksi peminjaman");
      }

      const successLabel: Record<typeof action, string> = {
        return: `Pengembalian "${loan.bookJudul}" berhasil diproses`,
        extend: `Masa pinjam "${loan.bookJudul}" diperpanjang ${settings.lamaPinjamMaksHari} hari`,
        mark_lost: `Buku "${loan.bookJudul}" ditandai hilang dengan denda tercatat`,
        pay_fine: `Denda ${loan.kodePeminjaman} ditandai lunas`,
        waive_fine: `Denda ${loan.kodePeminjaman} dibebaskan`,
      };
      toast.success(successLabel[action]);
      setReturnTarget(null);
      setReturnCatatan("");
      setExtendTarget(null);
      setLostTarget(null);
      setPayFineTarget(null);
      setWaiveFineTarget(null);
      setWaiveCatatan("");
      await loadAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal memproses aksi peminjaman"
      );
    } finally {
      setProcessingLoanId(null);
    }
  };

  const handleConfirmDeleteBook = async () => {
    if (!deleteBookTarget || deletingBook || readOnly) return;
    setDeletingBook(true);
    try {
      const res = await fetch(`/api/library/books/${deleteBookTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal menghapus buku");
      }
      toast.success(`Buku "${deleteBookTarget.judul}" berhasil dihapus`);
      setDeleteBookTarget(null);
      await loadAllData(true);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus buku");
    } finally {
      setDeletingBook(false);
    }
  };

  const handleConfirmDeleteLoan = async () => {
    if (!deleteLoanTarget || deletingLoan || readOnly) return;
    setDeletingLoan(true);
    try {
      const res = await fetch(`/api/library/loans/${deleteLoanTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal menghapus riwayat peminjaman");
      }
      toast.success(`Riwayat ${deleteLoanTarget.kodePeminjaman} berhasil dihapus`);
      setDeleteLoanTarget(null);
      await loadAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menghapus riwayat peminjaman"
      );
    } finally {
      setDeletingLoan(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || savingSettings) return;
    setSavingSettings(true);
    try {
      const res = await fetch("/api/library/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dendaPerHari: Number(dendaPerHariInput),
          lamaPinjamMaksHari: Number(lamaPinjamInput),
          maksBukuPerPeminjam: Number(maksBukuInput),
          dendaBukuHilang: Number(dendaHilangInput),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan pengaturan denda");
      }
      if (json.settings) setSettings(json.settings);
      toast.success("Pengaturan peminjaman dan denda berhasil disimpan");
      await loadAllData(true);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan pengaturan denda"
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleExportCatalogExcel = async () => {
    try {
      await downloadStyledExcel(
        `Katalog_Perpustakaan_${getTodayWIB()}.xlsx`,
        [
          {
            name: "Katalog Buku",
            title: "Katalog Koleksi Buku dan E-Book Perpustakaan Digital",
            theme: "emerald",
            metadata: [
              { label: "Tanggal Ekspor", value: formatLetterDateIndonesia(getTodayWIB()) },
              { label: "Total Koleksi", value: `${filteredBooks.length} Judul` },
            ],
            columns: [
              { key: "Kode", header: "Kode Pustaka", width: 16, align: "center", numFmt: "@" },
              { key: "ISBN", header: "ISBN", width: 18, align: "center", numFmt: "@" },
              { key: "Judul", header: "Judul Buku", minWidth: 32 },
              { key: "Penulis", header: "Penulis", minWidth: 22 },
              { key: "Kategori", header: "Kategori", width: 14, align: "center" },
              { key: "Jenis", header: "Jenis", width: 12, align: "center" },
              { key: "Rak", header: "Lokasi Rak", width: 14, align: "center" },
              { key: "StokTotal", header: "Stok Total", width: 12, align: "center" },
              { key: "StokTersedia", header: "Tersedia", width: 12, align: "center" },
              {
                key: "Status",
                header: "Status",
                width: 14,
                align: "center",
                semanticStyle: statusBadgeCellStyle,
              },
            ],
            rows: filteredBooks.map((b) => ({
              Kode: b.kodeBuku,
              ISBN: b.isbn || "-",
              Judul: b.judul,
              Penulis: b.penulis,
              Kategori: b.kategori,
              Jenis: b.jenisBuku,
              Rak: b.lokasiRak || "-",
              StokTotal: b.stokTotal,
              StokTersedia: b.stokTersedia,
              Status: b.status,
            })),
          },
        ]
      );
      toast.success("Katalog perpustakaan berhasil diekspor");
    } catch {
      toast.error("Gagal mengekspor katalog perpustakaan");
    }
  };

  const handleExportHistoryExcel = async () => {
    try {
      await downloadStyledExcel(
        `Riwayat_Sirkulasi_Perpustakaan_${getTodayWIB()}.xlsx`,
        [
          {
            name: "Sirkulasi dan Denda",
            title: "Laporan Sirkulasi Peminjaman dan Denda Perpustakaan",
            theme: "emerald",
            landscape: true,
            metadata: [
              { label: "Tanggal Ekspor", value: formatLetterDateIndonesia(getTodayWIB()) },
              { label: "Jumlah Transaksi", value: `${filteredHistoryLoans.length} Transaksi` },
            ],
            columns: [
              { key: "KodePinjam", header: "Kode Pinjam", width: 18, align: "center", numFmt: "@" },
              { key: "KodeBuku", header: "Kode Buku", width: 15, align: "center", numFmt: "@" },
              { key: "Judul", header: "Judul Buku", minWidth: 28 },
              { key: "Peminjam", header: "Peminjam", minWidth: 22 },
              { key: "Identitas", header: "NIS atau NIP", width: 16, align: "center", numFmt: "@" },
              { key: "TglPinjam", header: "Tgl Pinjam", width: 14, align: "center" },
              { key: "JatuhTempo", header: "Jatuh Tempo", width: 14, align: "center" },
              { key: "TglKembali", header: "Tgl Kembali", width: 14, align: "center" },
              {
                key: "Status",
                header: "Status",
                width: 15,
                align: "center",
                semanticStyle: statusBadgeCellStyle,
              },
              { key: "Denda", header: "Denda", width: 14, align: "right" },
              { key: "StatusDenda", header: "Status Denda", width: 15, align: "center" },
            ],
            rows: filteredHistoryLoans.map((l) => ({
              KodePinjam: l.kodePeminjaman,
              KodeBuku: l.bookKode,
              Judul: l.bookJudul,
              Peminjam: l.borrowerName,
              Identitas: l.borrowerIdentity,
              TglPinjam: l.tanggalPinjam,
              JatuhTempo: l.tanggalJatuhTempo,
              TglKembali: l.tanggalKembali || "-",
              Status: l.effectiveStatus,
              Denda: l.dendaNominal || l.estimasiDenda,
              StatusDenda: l.statusDenda,
            })),
          },
        ]
      );
      toast.success("Laporan sirkulasi berhasil diekspor");
    } catch {
      toast.error("Gagal mengekspor laporan sirkulasi");
    }
  };

  const handlePrintHistoryPdf = () => {
    const statusLabel =
      historyStatusFilter === "all" ? "Semua Status" : historyStatusFilter;
    const fineLabel =
      historyFineFilter === "all" ? "Semua Status Denda" : historyFineFilter;
    const html = buildLibraryLoansReportHtml(filteredHistoryLoans, {
      filterSummary: `${statusLabel} dan ${fineLabel}`,
      printedAtWib: getTodayWIB(),
      printedBy: actorName,
      signerRoleLabel: actorRoleLabel,
    });
    printIsolatedHtmlDocument(html);
  };

  const handlePrintLabelsA4 = () => {
    const selectedItems = books
      .filter((b) => (labelCopies[b.id] || 0) > 0)
      .map((b) => ({
        kodeBuku: b.kodeBuku,
        judul: b.judul,
        kategori: b.kategori,
        lokasiRak: b.lokasiRak,
        copies: labelCopies[b.id] || 1,
      }));
    if (selectedItems.length === 0) {
      toast.error("Pilih minimal 1 buku dan tentukan jumlah stiker yang dicetak");
      return;
    }
    const html = buildBarcodeLabelsPrintHtml(selectedItems);
    printIsolatedHtmlDocument(html);
  };

  if (loading) {
    return (
      <ModulePageShell
        title="Perpustakaan Digital"
        eyebrow="Layanan | SMK Penerbangan Dirgantara"
        description="Kelola katalog buku fisik dan E-Book, peminjaman dan pengembalian, cetak barcode Code-128, serta denda keterlambatan."
        icon={Library}
        theme="emerald"
        stats={[
          { label: "Total Judul Koleksi", value: "...", sublabel: "Koleksi aktif" },
          { label: "Eksemplar Tersedia", value: "...", sublabel: "Siap dipinjam" },
          { label: "Sedang Dipinjam", value: "...", sublabel: "Sirkulasi berjalan" },
          { label: "Terlambat dan Denda", value: "...", sublabel: "Perlu tindak lanjut" },
        ]}
        sheetClassName="p-8"
      >
        <div className="flex flex-col items-center justify-center py-20 gap-2.5 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
          <p className="text-xs font-medium">
            Memuat data Perpustakaan Digital...
          </p>
        </div>
      </ModulePageShell>
    );
  }

  const tabsList = [
    {
      key: "katalog",
      label: "Katalog Buku",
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
      key: "sirkulasi",
      label: "Peminjaman dan Pengembalian",
      badge: (
        <span
          className={cn(
            "inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono",
            activeTab === "sirkulasi"
              ? "bg-blue-500/15 text-blue-700"
              : "bg-white/15 text-white"
          )}
        >
          {activeLoans.length}
        </span>
      ),
    },
    {
      key: "riwayat",
      label: "Riwayat dan Denda",
      badge:
        (stats?.jumlahDendaBelumLunas || 0) > 0 || (stats?.terlambatAktif || 0) > 0 ? (
          <span
            className={cn(
              "inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono",
              activeTab === "riwayat"
                ? "bg-rose-500/15 text-rose-700"
                : "bg-rose-400/25 text-rose-100"
            )}
          >
            {(stats?.jumlahDendaBelumLunas || 0) + (stats?.terlambatAktif || 0)}
          </span>
        ) : undefined,
    },
    {
      key: "barcode",
      label: "Cetak Label Barcode",
    },
    {
      key: "pengaturan",
      label: "Pengaturan Denda",
    },
  ];

  const todayWib = getTodayWIB();
  const previewDueDate = addDaysWib(
    todayWib,
    Number(loanDurationDays) || settings.lamaPinjamMaksHari
  );

  return (
    <ModulePageShell
      title="Perpustakaan Digital"
      eyebrow={
        readOnly
          ? "Pemantauan Eksekutif | Perpustakaan"
          : "Layanan | Manajemen Perpustakaan"
      }
      description={
        readOnly
          ? "Pantau katalog koleksi buku, sirkulasi peminjaman aktif, dan rekapitulasi denda perpustakaan sekolah secara baca-saja."
          : "Kelola katalog buku fisik dan E-Book, transaksi peminjaman dengan pemindai barcode USB, denda otomatis, serta cetak label stiker A4."
      }
      icon={Library}
      theme="emerald"
      actions={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadAllData(false)}
            disabled={refreshing}
            className="gap-1.5 cursor-pointer"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
            />
            Muat Ulang
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleExportCatalogExcel()}
            className="gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Ekspor Katalog
          </Button>
          {!readOnly && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingBook(null);
                setBookDialogOpen(true);
              }}
              className="gap-1.5 bg-blue-600 hover:bg-blue-500 text-white border border-blue-400/25 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Buku
            </Button>
          )}
        </>
      }
      stats={[
        {
          label: "Total Judul Koleksi",
          value: stats?.totalJudul ?? books.length,
          sublabel: `${stats?.totalEbook ?? 0} koleksi mendukung E-Book`,
          tone: "emerald",
          onClick: () => setActiveTab("katalog"),
          active: activeTab === "katalog",
        },
        {
          label: "Eksemplar Tersedia",
          value: `${stats?.eksemplarTersedia ?? 0} dari ${stats?.totalEksemplar ?? 0}`,
          sublabel: "Siap dipinjam secara fisik",
          tone: "blue",
          onClick: () => setActiveTab("katalog"),
        },
        {
          label: "Sedang Dipinjam",
          value: stats?.sedangDipinjam ?? activeLoans.length,
          sublabel: "Transaksi sirkulasi berjalan",
          tone: "default",
          onClick: () => setActiveTab("sirkulasi"),
          active: activeTab === "sirkulasi",
        },
        {
          label: "Terlambat dan Denda Aktif",
          value: formatRupiah(stats?.totalDendaBelumLunas ?? 0),
          sublabel:
            (stats?.totalEstimasiDendaAktif ?? 0) > 0
              ? `${stats?.terlambatAktif ?? 0} terlambat (est. ${formatRupiah(stats?.totalEstimasiDendaAktif ?? 0)}) · ${stats?.jumlahDendaBelumLunas ?? 0} denda final`
              : `${stats?.terlambatAktif ?? 0} terlambat · ${stats?.jumlahDendaBelumLunas ?? 0} tagihan belum lunas`,
          tone:
            (stats?.terlambatAktif ?? 0) > 0 ||
            (stats?.jumlahDendaBelumLunas ?? 0) > 0
              ? "rose"
              : "emerald",
          onClick: () => {
            setActiveTab("riwayat");
            setHistoryPage(1);
            if ((stats?.jumlahDendaBelumLunas ?? 0) > 0) {
              setHistoryStatusFilter("all");
              setHistoryFineFilter("Belum Lunas");
            } else if ((stats?.terlambatAktif ?? 0) > 0) {
              setHistoryStatusFilter("Terlambat");
              setHistoryFineFilter("all");
            } else {
              setHistoryStatusFilter("all");
              setHistoryFineFilter("all");
            }
          },
          active: activeTab === "riwayat",
        },
      ]}
      tabsLabel="Navigasi modul perpustakaan digital"
      activeTab={activeTab}
      onTabChange={(k) => setActiveTab(k as LibraryTabKey)}
      tabs={tabsList}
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
                Terjadi Kendala Memuat Data Perpustakaan
              </p>
              <p className="text-xs text-rose-800">{fetchError}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadAllData(false)}
            className="gap-1.5 border-rose-300 bg-white text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Coba Muat Ulang
          </Button>
        </div>
      )}

      {/* TAB 1: KATALOG BUKU */}
      {activeTab === "katalog" && (
        <div className="space-y-4">
          <div className="pb-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                id="mgmt-book-search"
                aria-label="Cari judul buku, penulis, kode barcode, ISBN, atau lokasi rak"
                value={bookSearch}
                onChange={(e) => {
                  setBookSearch(e.target.value);
                  setBookPage(1);
                }}
                placeholder="Cari judul buku, penulis, kode barcode, ISBN, atau lokasi rak..."
                className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 lg:w-[460px]">
              <Select
                value={bookCategoryFilter}
                onValueChange={(v) => {
                  setBookCategoryFilter(v || "all");
                  setBookPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter kategori koleksi" className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                  <SelectValue placeholder="Kategori" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Kategori</SelectItem>
                  {LIBRARY_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={bookTypeFilter}
                onValueChange={(v) => {
                  setBookTypeFilter(v || "all");
                  setBookPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter jenis koleksi" className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                  <SelectValue placeholder="Jenis" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Jenis</SelectItem>
                  {LIBRARY_BOOK_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={bookStatusFilter}
                onValueChange={(v) => {
                  setBookStatusFilter(v || "all");
                  setBookPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter status koleksi" className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Status</SelectItem>
                  {LIBRARY_BOOK_STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {pagedBooks.length === 0 ? (
            books.length === 0 && !readOnly ? (
              <div className="space-y-4">
                <EmptyState
                  icon={BookOpen}
                  title="Katalog Perpustakaan Masih Kosong"
                  description={
                    canSeedDefaults
                      ? "Tambahkan koleksi buku baru atau muat 8 buku contoh bertema SMK Penerbangan Dirgantara secara otomatis."
                      : "Tambahkan koleksi buku fisik atau E-Book pertama ke katalog perpustakaan."
                  }
                  actionLabel="Tambah Koleksi Buku"
                  onAction={() => {
                    setEditingBook(null);
                    setBookDialogOpen(true);
                  }}
                />
                {canSeedDefaults && (
                  <div className="flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={seedingDefaults}
                      onClick={() => void handleSeedDefaults()}
                      className="gap-1.5 rounded-xl border-emerald-300 text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                    >
                      {seedingDefaults ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <BookOpen className="h-3.5 w-3.5" />
                      )}
                      Muat Katalog Contoh Sekolah (8 Buku)
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                icon={BookOpen}
                title="Koleksi Buku Belum Ditemukan"
                description="Belum ada buku yang sesuai dengan kata kunci atau filter yang dipilih."
                actionLabel={!readOnly ? "Tambah Koleksi Buku" : undefined}
                onAction={
                  !readOnly
                    ? () => {
                        setEditingBook(null);
                        setBookDialogOpen(true);
                      }
                    : undefined
                }
              />
            )
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] text-slate-400 sm:hidden">
                Geser tabel ke kanan untuk melihat stok dan tombol aksi →
              </p>
              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel katalog buku perpustakaan"
                className="overflow-x-auto rounded-xl border border-slate-200/80"
              >
                <Table>
                  <TableHeader className="bg-slate-50/60">
                    <TableRow>
                      <TableHead className="min-w-[260px]">Buku dan Penulis</TableHead>
                      <TableHead className="w-[140px]">Kode dan Rak</TableHead>
                      <TableHead className="w-[130px]">Kategori</TableHead>
                      <TableHead className="w-[150px]">Ketersediaan</TableHead>
                      <TableHead className="w-[180px] text-right">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedBooks.map((book) => (
                      <TableRow key={book.id} className="hover:bg-slate-50/90">
                        <TableCell>
                          <div className="flex items-start gap-3">
                            {book.coverUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={book.coverUrl}
                                alt={book.judul}
                                className="h-12 w-9 rounded-md object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div
                                className={cn(
                                  "h-12 w-9 rounded-md bg-gradient-to-br flex items-center justify-center text-white text-[10px] font-bold shrink-0",
                                  getBookCoverGradient(book.kategori)
                                )}
                              >
                                <BookOpen className="h-4 w-4 opacity-85" />
                              </div>
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-xs sm:text-sm font-semibold text-slate-900 line-clamp-2">
                                {book.judul}
                              </p>
                              <p className="text-xs text-slate-500">
                                {book.penulis}
                                {book.tahunTerbit ? ` (${book.tahunTerbit})` : ""}
                              </p>
                              {book.isbn && (
                                <p className="text-[11px] font-mono text-slate-400">
                                  ISBN {book.isbn}
                                </p>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <span className="inline-block font-mono text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md tabular-nums">
                              {book.kodeBuku}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              {book.lokasiRak || "Belum diatur"}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border bg-slate-50 text-slate-700 border-slate-200">
                              {book.kategori}
                            </span>
                            <p className="text-[11px] text-slate-500">{book.jenisBuku}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <span
                              className={cn(
                                "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border font-mono tabular-nums",
                                getBookStockBadgeClass(
                                  book.stokTersedia,
                                  book.jenisBuku,
                                  book.status
                                )
                              )}
                            >
                              {book.status === "Tidak Aktif"
                                ? "Tidak Aktif"
                                : book.jenisBuku === "E-Book"
                                  ? "Akses Digital"
                                  : `${book.stokTersedia} dari ${book.stokTotal}`}
                            </span>
                            {(book.activeLoanCount || 0) > 0 && (
                              <p className="text-[11px] text-amber-700 font-medium">
                                {book.activeLoanCount} sedang dipinjam
                              </p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            {book.hasEbook && book.jenisBuku !== "Fisik" && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                title="Baca E-Book"
                                aria-label={`Baca E-Book ${book.judul}`}
                                onClick={() => setEbookPreviewBook(book)}
                                className="text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                <FileText className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              title="Lihat Barcode Code-128"
                              aria-label={`Lihat barcode ${book.kodeBuku}`}
                              onClick={() => setBarcodePreviewBook(book)}
                              className="text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Barcode className="h-4 w-4" />
                            </Button>
                            {!readOnly && (
                              <>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  title="Edit Buku"
                                  aria-label={`Edit buku ${book.judul}`}
                                  onClick={() => {
                                    setEditingBook(book);
                                    setBookDialogOpen(true);
                                  }}
                                  className="text-blue-700 hover:bg-blue-50 cursor-pointer"
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  title="Hapus Buku"
                                  aria-label={`Hapus buku ${book.judul}`}
                                  onClick={() => setDeleteBookTarget(book)}
                                  className="text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {totalBookPages > 1 && (
                <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
                  <span>
                    Menampilkan {(safeBookPage - 1) * BOOKS_PER_PAGE + 1} sampai{" "}
                    {Math.min(safeBookPage * BOOKS_PER_PAGE, filteredBooks.length)} dari{" "}
                    {filteredBooks.length} buku
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Halaman katalog sebelumnya"
                      disabled={safeBookPage <= 1}
                      onClick={() => setBookPage((p) => Math.max(1, p - 1))}
                      className="cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="font-mono px-2">
                      {safeBookPage} dari {totalBookPages}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Halaman katalog berikutnya"
                      disabled={safeBookPage >= totalBookPages}
                      onClick={() =>
                        setBookPage((p) => Math.min(totalBookPages, p + 1))
                      }
                      className="cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PEMINJAMAN DAN PENGEMBALIAN */}
      {activeTab === "sirkulasi" && (
        <div className="space-y-6">
          {!readOnly && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Panel Pindai Barcode USB */}
              <div className="lg:col-span-5 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 sm:p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                    <ScanLine className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Pindai Barcode Buku
                    </h2>
                    <p className="text-xs text-slate-600">
                      Arahkan pemindai barcode USB atau ketik kode pustaka lalu tekan Enter.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleBarcodeScanSubmit} className="flex gap-2">
                  <Input
                    id="barcode-scanner-input"
                    aria-label="Kode barcode buku"
                    value={scannerInput}
                    onChange={(e) => setScannerInput(e.target.value.toUpperCase())}
                    placeholder="Contoh: BK-PNB-001"
                    className="font-mono text-xs h-10 rounded-xl bg-white border-emerald-200"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    className="h-10 px-4 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl cursor-pointer shrink-0"
                  >
                    Cari Kode
                  </Button>
                </form>

                {liveScannedBook && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          {liveScannedBook.judul}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {liveScannedBook.penulis} ·{" "}
                          <span className="font-mono">{liveScannedBook.kodeBuku}</span>
                        </p>
                      </div>
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-full text-[11px] font-semibold border font-mono tabular-nums",
                          getBookStockBadgeClass(
                            liveScannedBook.stokTersedia,
                            liveScannedBook.jenisBuku,
                            liveScannedBook.status
                          )
                        )}
                      >
                        {liveScannedBook.jenisBuku === "E-Book"
                          ? "Hanya Digital"
                          : `${liveScannedBook.stokTersedia} tersedia`}
                      </span>
                    </div>

                    {scannedBookActiveLoans.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-100 pt-2">
                        <p className="text-[11px] font-semibold text-slate-700">
                          Sedang Dipinjam Saat Ini:
                        </p>
                        {scannedBookActiveLoans.map((loan) => (
                          <div
                            key={loan.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800 truncate">
                                {loan.borrowerName}
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono">
                                Tempo {loan.tanggalJatuhTempo}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setReturnTarget(loan);
                                setReturnCatatan("");
                              }}
                              className="h-7 text-[11px] bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer shrink-0"
                            >
                              Kembalikan
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Form Pencatatan Peminjaman Baru */}
              <form
                onSubmit={handleCreateLoan}
                className="lg:col-span-7 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Catat Peminjaman Baru
                    </h2>
                    <p className="text-xs text-slate-500">
                      Maksimal {settings.maksBukuPerPeminjam} buku aktif per peminjam dengan denda{" "}
                      <span className="font-mono font-semibold text-slate-700">
                        {formatRupiah(settings.dendaPerHari)}
                      </span>{" "}
                      per hari terlambat.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="borrower-search-input" className="text-xs font-semibold text-slate-700">
                      Cari Peminjam (Siswa, Guru, atau Staf)
                    </Label>
                    <Input
                      id="borrower-search-input"
                      value={borrowerQuery}
                      onChange={(e) => setBorrowerQuery(e.target.value)}
                      placeholder="Ketik nama, NIS, NIP, atau kelas..."
                      className="h-10 text-xs rounded-xl bg-white border-slate-200"
                    />
                    <Select
                      value={selectedBorrowerUserId}
                      onValueChange={(v) => setSelectedBorrowerUserId(v || "")}
                    >
                      <SelectTrigger id="borrower-select" aria-label="Pilih nama peminjam" className="h-10 text-xs rounded-xl bg-white border-slate-200 cursor-pointer">
                        <SelectValue placeholder="Pilih nama peminjam" />
                      </SelectTrigger>
                      <SelectContent>
                        {filteredBorrowers.length === 0 ? (
                          <div className="px-3 py-2 text-xs text-slate-500">
                            Peminjam tidak ditemukan untuk kata kunci ini
                          </div>
                        ) : (
                          filteredBorrowers.map((b) => (
                            <SelectItem key={b.userId} value={b.userId}>
                              {b.nama} ({b.tipe} · {b.identitas}
                              {b.kelas ? ` · ${b.kelas}` : ""})
                              {b.overdueLoanCount > 0 || b.unpaidFineTotal > 0
                                ? " [Ada Tunggakan]"
                                : ""}
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-slate-500">
                      Menampilkan {filteredBorrowers.length} dari {borrowers.length} anggota aktif
                      {borrowers.length > 60 && !borrowerQuery.trim()
                        ? " — ketik nama/NIS/NIP untuk menyaring."
                        : "."}
                    </p>
                    {selectedBorrowerObj && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-slate-600">
                          Pinjaman aktif saat ini:{" "}
                          <strong className="font-mono">
                            {selectedBorrowerObj.activeLoanCount} dari{" "}
                            {settings.maksBukuPerPeminjam}
                          </strong>
                        </p>
                        {(selectedBorrowerObj.overdueLoanCount > 0 ||
                          selectedBorrowerObj.unpaidFineTotal > 0) && (
                          <div
                            role="alert"
                            className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-800 space-y-0.5"
                          >
                            <p className="font-semibold">
                              Peminjaman diblokir sementara (ada tunggakan):
                            </p>
                            {selectedBorrowerObj.overdueLoanCount > 0 && (
                              <p>
                                • {selectedBorrowerObj.overdueLoanCount} buku melewati jatuh tempo
                              </p>
                            )}
                            {selectedBorrowerObj.unpaidFineTotal > 0 && (
                              <p>
                                • Tagihan denda belum lunas sebesar{" "}
                                <strong className="font-mono">
                                  {formatRupiah(selectedBorrowerObj.unpaidFineTotal)}
                                </strong>
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="loan-book-select" className="text-xs font-semibold text-slate-700">
                      Pilih Buku Fisik Tersedia
                    </Label>
                    <Select
                      value={selectedLoanBookId}
                      onValueChange={(v) => setSelectedLoanBookId(v || "")}
                    >
                      <SelectTrigger id="loan-book-select" aria-label="Pilih buku fisik tersedia" className="h-10 text-xs rounded-xl bg-white border-slate-200 cursor-pointer">
                        <SelectValue placeholder="Pilih judul atau kode buku" />
                      </SelectTrigger>
                      <SelectContent>
                        {borrowableBooks.length === 0 ? (
                          <div className="px-3 py-2 text-xs text-slate-500">
                            Belum ada buku fisik yang tersedia untuk dipinjam
                          </div>
                        ) : (
                          borrowableBooks.map((b) => (
                            <SelectItem key={b.id} value={b.id}>
                              [{b.kodeBuku}] {b.judul} (Tersisa {b.stokTersedia})
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="space-y-1">
                        <Label
                          htmlFor="loan-duration"
                          className="text-[11px] font-semibold text-slate-600"
                        >
                          Lama Pinjam (Maks {settings.lamaPinjamMaksHari} Hari)
                        </Label>
                        <Input
                          id="loan-duration"
                          type="number"
                          min={1}
                          max={settings.lamaPinjamMaksHari}
                          value={loanDurationDays}
                          onChange={(e) => setLoanDurationDays(e.target.value)}
                          className="font-mono text-xs h-9 rounded-xl bg-white border-slate-200"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold text-slate-600">
                          Jatuh Tempo
                        </Label>
                        <div className="h-9 px-3 rounded-xl border border-slate-200 bg-white flex items-center text-xs font-mono text-slate-700">
                          {previewDueDate}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <Input
                    id="loan-note-input"
                    aria-label="Catatan peminjaman opsional"
                    value={loanCatatan}
                    onChange={(e) => setLoanCatatan(e.target.value)}
                    placeholder="Catatan peminjaman (opsional)"
                    className="h-10 text-xs rounded-xl bg-white border-slate-200 flex-1"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={
                      creatingLoan ||
                      Boolean(
                        selectedBorrowerObj &&
                          (selectedBorrowerObj.overdueLoanCount > 0 ||
                            selectedBorrowerObj.unpaidFineTotal > 0)
                      )
                    }
                    className="h-10 px-4 bg-[#1e3a8a] hover:bg-[#172554] text-white rounded-xl cursor-pointer shrink-0"
                  >
                    {creatingLoan && (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    )}
                    Catat Peminjaman
                  </Button>
                </div>
              </form>
            </div>
          )}

          {/* Daftar Pinjaman Aktif */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Daftar Peminjaman Aktif ({activeLoans.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Keterlambatan dan estimasi denda dihitung otomatis berdasarkan tanggal WIB server.
                </p>
              </div>
              <div className="relative sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="active-loan-search"
                  aria-label="Filter pinjaman aktif berdasarkan nama peminjam atau kode"
                  value={activeLoanSearch}
                  onChange={(e) => setActiveLoanSearch(e.target.value)}
                  placeholder="Filter nama peminjam atau kode..."
                  className="pl-9 h-9 rounded-xl bg-slate-50 border-slate-200 text-xs"
                />
              </div>
            </div>

            {activeLoans.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="Tidak Ada Pinjaman Aktif"
                description="Seluruh koleksi buku yang dipinjam telah dikembalikan."
              />
            ) : (
              <div className="space-y-1.5">
                <p className="text-[11px] text-slate-400 sm:hidden">
                  Geser tabel ke kanan untuk melihat status dan tombol tindakan →
                </p>
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Tabel daftar peminjaman buku aktif"
                  className="overflow-x-auto rounded-xl border border-slate-200/80"
                >
                <Table>
                  <TableHeader className="bg-slate-50/60">
                    <TableRow>
                      <TableHead>Kode dan Buku</TableHead>
                      <TableHead>Peminjam</TableHead>
                      <TableHead>Tanggal Sirkulasi</TableHead>
                      <TableHead>Status dan Estimasi Denda</TableHead>
                      {!readOnly && (
                        <TableHead className="text-right">Tindakan</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activeLoans.map((loan) => (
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
                        <TableCell>
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-slate-900">
                              {loan.borrowerName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {loan.borrowerType} ·{" "}
                              <span className="font-mono">{loan.borrowerIdentity}</span>
                              {loan.borrowerKelas ? ` · ${loan.borrowerKelas}` : ""}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-0.5 text-xs font-mono text-slate-600 tabular-nums">
                            <p>Pinjam: {loan.tanggalPinjam}</p>
                            <p>Tempo: {loan.tanggalJatuhTempo}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <span
                              className={cn(
                                "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border",
                                getLoanStatusBadgeClass(loan.effectiveStatus)
                              )}
                            >
                              {loan.effectiveStatus}
                            </span>
                            {loan.estimasiHariTerlambat > 0 && (
                              <p className="text-[11px] font-mono font-semibold text-rose-700 tabular-nums">
                                Telat {loan.estimasiHariTerlambat} hari ·{" "}
                                {formatRupiah(loan.estimasiDenda)}
                              </p>
                            )}
                            {(loan.extendCount ?? 0) > 0 && (
                              <p className="text-[10px] text-slate-500">
                                Perpanjangan {loan.extendCount}/{MAX_LOAN_EXTENSIONS}
                              </p>
                            )}
                          </div>
                        </TableCell>
                        {!readOnly && (
                          <TableCell className="text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                disabled={processingLoanId === loan.id}
                                onClick={() => {
                                  setReturnTarget(loan);
                                  setReturnCatatan("");
                                }}
                                className="h-8 text-xs bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                Kembalikan
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={
                                  processingLoanId === loan.id ||
                                  loan.effectiveStatus === "Terlambat" ||
                                  (loan.extendCount ?? 0) >= MAX_LOAN_EXTENSIONS
                                }
                                title={
                                  loan.effectiveStatus === "Terlambat"
                                    ? "Pinjaman terlambat tidak dapat diperpanjang"
                                    : (loan.extendCount ?? 0) >= MAX_LOAN_EXTENSIONS
                                      ? `Sudah mencapai batas maksimal ${MAX_LOAN_EXTENSIONS}x perpanjangan`
                                      : `Perpanjang ${settings.lamaPinjamMaksHari} hari`
                                }
                                onClick={() => setExtendTarget(loan)}
                                className="h-8 text-xs cursor-pointer"
                              >
                                <Clock className="h-3.5 w-3.5 mr-1" />
                                Perpanjang
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={processingLoanId === loan.id}
                                onClick={() => setLostTarget(loan)}
                                className="h-8 text-xs text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                Hilang
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: RIWAYAT DAN DENDA */}
      {activeTab === "riwayat" && (
        <div className="space-y-4">
          <div className="pb-4 border-b border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row flex-1 gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="history-loan-search"
                  aria-label="Cari riwayat sirkulasi berdasarkan kode, judul buku, atau peminjam"
                  value={historySearch}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setHistoryPage(1);
                  }}
                  placeholder="Cari kode pinjam, judul buku, atau nama peminjam..."
                  className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
                />
              </div>

              <Select
                value={historyStatusFilter}
                onValueChange={(v) => {
                  setHistoryStatusFilter(v || "all");
                  setHistoryPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter status peminjaman" className="h-10 sm:w-44 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                  <SelectValue placeholder="Status Pinjaman" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Status</SelectItem>
                  {LIBRARY_LOAN_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={historyFineFilter}
                onValueChange={(v) => {
                  setHistoryFineFilter(v || "all");
                  setHistoryPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter status denda" className="h-10 sm:w-44 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                  <SelectValue placeholder="Status Denda" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Status Denda</SelectItem>
                  {LIBRARY_FINE_STATUSES.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {currentUserId && (
                <Button
                  type="button"
                  variant={historyOnlyMine ? "default" : "outline"}
                  size="sm"
                  onClick={() => {
                    setHistoryOnlyMine((prev) => !prev);
                    setHistoryPage(1);
                  }}
                  className={cn(
                    "h-10 rounded-xl text-xs cursor-pointer",
                    historyOnlyMine &&
                      "bg-emerald-700 hover:bg-emerald-800 text-white"
                  )}
                >
                  Pinjaman Saya
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleExportHistoryExcel()}
                className="h-10 gap-1.5 rounded-xl cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                Ekspor Excel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handlePrintHistoryPdf}
                className="h-10 gap-1.5 rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5" />
                Cetak Laporan PDF
              </Button>
            </div>
          </div>

          {pagedHistoryLoans.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="Belum Ada Riwayat Sirkulasi"
              description="Belum ada catatan peminjaman yang sesuai dengan filter yang dipilih."
            />
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] text-slate-400 sm:hidden">
                Geser tabel ke kanan untuk melihat rincian denda dan aksi →
              </p>
              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel riwayat peminjaman dan denda perpustakaan"
                className="overflow-x-auto rounded-xl border border-slate-200/80"
              >
                <Table>
                  <TableHeader className="bg-slate-50/60">
                    <TableRow>
                      <TableHead>Kode dan Koleksi</TableHead>
                      <TableHead>Peminjam</TableHead>
                      <TableHead>Tanggal</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Denda</TableHead>
                      {!readOnly && (
                        <TableHead className="text-right">Aksi Denda dan Arsip</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedHistoryLoans.map((loan) => {
                      const shownFine =
                        loan.dendaNominal > 0
                          ? loan.dendaNominal
                          : loan.estimasiDenda;
                      const isFinished =
                        loan.status === "Dikembalikan" || loan.status === "Hilang";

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
                          <TableCell>
                            <p className="text-xs font-semibold text-slate-900">
                              {loan.borrowerName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {loan.borrowerType} ·{" "}
                              <span className="font-mono">{loan.borrowerIdentity}</span>
                            </p>
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                            <p>Pinjam: {loan.tanggalPinjam}</p>
                            <p>Tempo: {loan.tanggalJatuhTempo}</p>
                            {loan.tanggalKembali && (
                              <p
                                className={
                                  loan.status === "Hilang"
                                    ? "text-rose-700"
                                    : "text-emerald-700"
                                }
                              >
                                {loan.status === "Hilang"
                                  ? `Hilang: ${loan.tanggalKembali}`
                                  : `Kembali: ${loan.tanggalKembali}`}
                              </p>
                            )}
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
                          {!readOnly && (
                            <TableCell className="text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                {loan.statusDenda === "Belum Lunas" && (
                                  <>
                                    <Button
                                      type="button"
                                      size="sm"
                                      disabled={processingLoanId === loan.id}
                                      onClick={() => setPayFineTarget(loan)}
                                      className="h-7 text-[11px] bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                                    >
                                      <Banknote className="h-3 w-3 mr-1" />
                                      Lunasi
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={processingLoanId === loan.id}
                                      onClick={() => {
                                        setWaiveFineTarget(loan);
                                        setWaiveCatatan("");
                                      }}
                                      className="h-7 text-[11px] cursor-pointer"
                                    >
                                      Bebaskan
                                    </Button>
                                  </>
                                )}
                                {canDeleteArchives &&
                                  isFinished &&
                                  loan.statusDenda !== "Belum Lunas" && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      title="Hapus Arsip Transaksi"
                                      aria-label={`Hapus arsip transaksi ${loan.kodePeminjaman}`}
                                      onClick={() => setDeleteLoanTarget(loan)}
                                      className="text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  )}
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {totalHistoryPages > 1 && (
                <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
                  <span>
                    Halaman {safeHistoryPage} dari {totalHistoryPages} ({filteredHistoryLoans.length} transaksi)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Halaman riwayat sebelumnya"
                      disabled={safeHistoryPage <= 1}
                      onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                      className="cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Halaman riwayat berikutnya"
                      disabled={safeHistoryPage >= totalHistoryPages}
                      onClick={() =>
                        setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))
                      }
                      className="cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: CETAK LABEL BARCODE A4 */}
      {activeTab === "barcode" && (
        <div className="space-y-5">
          <div className="pb-4 border-b border-slate-100 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="barcode-label-search"
                  aria-label="Cari buku untuk cetak stiker barcode"
                  value={labelSearch}
                  onChange={(e) => setLabelSearch(e.target.value)}
                  placeholder="Cari buku untuk cetak stiker barcode..."
                  className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedLabelCount > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setLabelCopies({})}
                    className="h-10 rounded-xl text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Bersihkan Pilihan
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const next: Record<string, number> = {};
                    const picked = filteredLabelBooks.slice(0, 12);
                    for (const b of picked) {
                      next[b.id] = 3;
                    }
                    setLabelCopies(next);
                    if (filteredLabelBooks.length > 12) {
                      toast.info(
                        "Dipilih otomatis 3 stiker untuk 12 buku pertama (36 stiker per lembar A4)."
                      );
                    }
                  }}
                  className="h-10 rounded-xl gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Pilih 3 Stiker (Maks 12 Buku)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handlePrintLabelsA4}
                  disabled={selectedLabelCount === 0}
                  className="h-10 rounded-xl gap-1.5 bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak Lembar Stiker A4 ({selectedLabelCount})
                </Button>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer w-fit">
              <Checkbox
                checked={showAllLabelBooks}
                onCheckedChange={(v) => setShowAllLabelBooks(Boolean(v))}
                className="border-slate-400 bg-white data-[checked]:border-emerald-600 cursor-pointer"
              />
              <span>Tampilkan juga koleksi khusus E-Book dan status Tidak Aktif</span>
            </label>
          </div>

          {filteredLabelBooks.length === 0 ? (
            <EmptyState
              icon={Barcode}
              title="Buku Tidak Ditemukan"
              description="Tambahkan buku ke katalog terlebih dahulu atau ubah kata kunci pencarian label."
            />
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredLabelBooks.map((book) => {
              const qty = labelCopies[book.id] || 0;
              const checked = qty > 0;
              return (
                <div
                  key={book.id}
                  className={cn(
                    "rounded-2xl border p-4 space-y-3 transition-all",
                    checked
                      ? "border-emerald-300 bg-emerald-50/40 shadow-xs"
                      : "border-slate-200/90 bg-white"
                  )}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) =>
                          setLabelCopies((prev) => ({
                            ...prev,
                            [book.id]: v ? Math.max(1, book.stokTotal) : 0,
                          }))
                        }
                        className="mt-0.5 border-slate-400 bg-white data-[checked]:border-emerald-600 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 line-clamp-2">
                          {book.judul}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {book.kategori}
                          {book.lokasiRak ? ` · ${book.lokasiRak}` : ""}
                        </p>
                      </div>
                    </label>
                    <div className="w-20 shrink-0">
                      <Input
                        type="number"
                        min={0}
                        max={40}
                        aria-label={`Jumlah salinan stiker ${book.kodeBuku}`}
                        value={qty}
                        onChange={(e) =>
                          setLabelCopies((prev) => ({
                            ...prev,
                            [book.id]: Math.max(
                              0,
                              Math.min(40, Number(e.target.value) || 0)
                            ),
                          }))
                        }
                        className="h-8 text-xs font-mono text-center rounded-lg bg-white border-slate-200"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <Code128Barcode
                      value={book.kodeBuku}
                      height={42}
                      moduleWidth={1.5}
                      fontSize={10}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* TAB 5: PENGATURAN DENDA (FULL-WIDTH 12 KOLOM) */}
      {activeTab === "pengaturan" && (
        <form onSubmit={handleSaveSettings} className="w-full space-y-5">
          {readOnly && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900">
              <strong>Mode Pemantauan Eksekutif (Baca-Saja):</strong> Anda dapat meninjau kebijakan peminjaman dan denda aktif sekolah. Perubahan konfigurasi dilakukan oleh Staf Perpustakaan atau Administrator.
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Kolom Kiri (8 kolom): Formulir Aturan Peminjaman & Denda */}
            <div className="xl:col-span-8 rounded-2xl border border-slate-200/90 bg-slate-50/60 p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-2.5 pb-3.5 border-b border-slate-200/80">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <Settings className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Aturan Peminjaman dan Denda Perpustakaan
                  </h2>
                  <p className="text-xs text-slate-500">
                    Nilai ini langsung dipakai pada kalkulasi keterlambatan pengembalian, denda buku hilang, dan batas kuota peminjam.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="set-denda-hari"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Denda Keterlambatan per Hari (Rp)
                  </Label>
                  <Input
                    id="set-denda-hari"
                    type="number"
                    min={0}
                    max={100000}
                    disabled={readOnly}
                    value={dendaPerHariInput}
                    onChange={(e) => setDendaPerHariInput(e.target.value)}
                    className="font-mono text-xs sm:text-sm h-10 rounded-xl bg-white border-slate-200"
                  />
                  <p className="text-[11px] text-slate-500">
                    Dihitung otomatis per hari kalender setelah tanggal jatuh tempo WIB.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="set-lama-pinjam"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Durasi Pinjam Baku (Hari)
                  </Label>
                  <Input
                    id="set-lama-pinjam"
                    type="number"
                    min={1}
                    max={60}
                    disabled={readOnly}
                    value={lamaPinjamInput}
                    onChange={(e) => setLamaPinjamInput(e.target.value)}
                    className="font-mono text-xs sm:text-sm h-10 rounded-xl bg-white border-slate-200"
                  />
                  <p className="text-[11px] text-slate-500">
                    Batas maksimal durasi peminjaman baru dan durasi perpanjangan (1–60 hari).
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="set-maks-buku"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Maksimal Buku Aktif per Peminjam
                  </Label>
                  <Input
                    id="set-maks-buku"
                    type="number"
                    min={1}
                    max={20}
                    disabled={readOnly}
                    value={maksBukuInput}
                    onChange={(e) => setMaksBukuInput(e.target.value)}
                    className="font-mono text-xs sm:text-sm h-10 rounded-xl bg-white border-slate-200"
                  />
                  <p className="text-[11px] text-slate-500">
                    Berlaku seragam untuk siswa, guru, maupun staf (1–20 buku fisik aktif).
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="set-denda-hilang"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Denda Penggantian Buku Hilang (Rp)
                  </Label>
                  <Input
                    id="set-denda-hilang"
                    type="number"
                    min={0}
                    max={5000000}
                    disabled={readOnly}
                    value={dendaHilangInput}
                    onChange={(e) => setDendaHilangInput(e.target.value)}
                    className="font-mono text-xs sm:text-sm h-10 rounded-xl bg-white border-slate-200"
                  />
                  <p className="text-[11px] text-slate-500">
                    Nominal minimum penggantian ketika buku diproses sebagai Hilang.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200/80">
                <p className="text-xs text-slate-500">
                  {settings.updatedBy
                    ? `Terakhir diperbarui oleh ${settings.updatedBy}`
                    : "Menggunakan pengaturan baku sekolah"}
                </p>
                {!readOnly && (
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingSettings}
                    className="h-10 px-4 gap-1.5 bg-[#1e3a8a] hover:bg-[#172554] text-white rounded-xl cursor-pointer"
                  >
                    {savingSettings ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Simpan Pengaturan
                  </Button>
                )}
              </div>
            </div>

            {/* Kolom Kanan (4 kolom): Ringkasan & Simulasi Kebijakan Real-Time */}
            <div className="xl:col-span-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-emerald-200/70">
                <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Ringkasan &amp; Simulasi Kebijakan
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    Pratinjau langsung dampak angka aturan di samping.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between rounded-xl border border-white bg-white px-3.5 py-2.5">
                  <span className="text-slate-600">Tempo Pinjam Hari Ini</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {addDaysWib(
                      todayWib,
                      Math.max(1, Math.min(60, Number(lamaPinjamInput) || 7))
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-white bg-white px-3.5 py-2.5">
                  <span className="text-slate-600">Simulasi Telat 3 Hari</span>
                  <span className="font-mono font-bold text-amber-800 tabular-nums">
                    {formatRupiah(3 * Math.max(0, Number(dendaPerHariInput) || 0))}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-white bg-white px-3.5 py-2.5">
                  <span className="text-slate-600">Simulasi Telat 7 Hari</span>
                  <span className="font-mono font-bold text-rose-700 tabular-nums">
                    {formatRupiah(7 * Math.max(0, Number(dendaPerHariInput) || 0))}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-white bg-white px-3.5 py-2.5">
                  <span className="text-slate-600">Penggantian Buku Hilang</span>
                  <span className="font-mono font-bold text-rose-700 tabular-nums">
                    {formatRupiah(Math.max(0, Number(dendaHilangInput) || 0))}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-white bg-white px-3.5 py-2.5">
                  <span className="text-slate-600">Kuota &amp; Perpanjangan</span>
                  <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                    Maks {Math.max(1, Number(maksBukuInput) || 1)} buku · {MAX_LOAN_EXTENSIONS}×
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200/80 bg-white/80 p-3 text-[11px] text-slate-600 leading-relaxed space-y-1">
                <p className="font-semibold text-emerald-900">
                  Proteksi Koleksi E-Book Internal
                </p>
                <p>
                  Siswa, Guru, dan Staf Sarpras hanya dapat membaca E-Book di dalam aplikasi dengan penanda akun (watermark) tanpa fitur unduh. Unduh PDF resmi tersedia khusus bagi Superadmin, Admin, Staf Perpustakaan, dan Kepala Sekolah.
                </p>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Dialog Tambah & Edit Buku */}
      {!readOnly && (
        <LibraryBookDialog
          open={bookDialogOpen}
          onOpenChange={setBookDialogOpen}
          book={editingBook}
          existingCodes={existingCodes}
          onSaved={() => loadAllData(true)}
        />
      )}

      {/* Dialog Pratinjau Barcode */}
      <LibraryBarcodeDialog
        book={barcodePreviewBook}
        onOpenChange={(open) => {
          if (!open) setBarcodePreviewBook(null);
        }}
      />

      {/* Dialog Baca E-Book (Unduh PDF kondisional sesuai hak akses) */}
      <LibraryEbookDialog
        book={ebookPreviewBook}
        canDownload={canDownloadEbook}
        onOpenChange={(open) => {
          if (!open) setEbookPreviewBook(null);
        }}
      />

      {/* Dialog Konfirmasi Pengembalian Buku */}
      <Dialog
        open={Boolean(returnTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setReturnTarget(null);
            setReturnCatatan("");
          }
        }}
      >
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              Konfirmasi Pengembalian Buku
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Periksa rincian keterlambatan sebelum menyelesaikan transaksi pengembalian.
            </DialogDescription>
          </DialogHeader>

          {returnTarget && (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                <p className="font-bold text-slate-900">{returnTarget.bookJudul}</p>
                <p className="text-slate-600">
                  Peminjam: <strong>{returnTarget.borrowerName}</strong> (
                  <span className="font-mono">{returnTarget.borrowerIdentity}</span>)
                </p>
                <p className="font-mono text-slate-500">
                  Jatuh Tempo: {returnTarget.tanggalJatuhTempo}
                </p>
              </div>

              {returnTarget.estimasiHariTerlambat > 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex items-start gap-2.5 text-amber-900">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      Terlambat {returnTarget.estimasiHariTerlambat} Hari
                    </p>
                    <p className="mt-0.5">
                      Denda otomatis tercatat sebesar{" "}
                      <strong className="font-mono">
                        {formatRupiah(returnTarget.estimasiDenda)}
                      </strong>{" "}
                      (status Belum Lunas).
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-800 font-medium">
                  Pengembalian tepat waktu (tidak ada denda keterlambatan).
                </div>
              )}

              <div className="space-y-1">
                <Label
                  htmlFor="return-note"
                  className="text-xs font-semibold text-slate-700"
                >
                  Catatan Kondisi Buku (Opsional)
                </Label>
                <Input
                  id="return-note"
                  value={returnCatatan}
                  onChange={(e) => setReturnCatatan(e.target.value)}
                  placeholder="Contoh: Kondisi buku baik dan lengkap"
                  className="h-9 text-xs rounded-xl bg-slate-50 border-slate-200"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReturnTarget(null)}
              disabled={Boolean(processingLoanId)}
              className="cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!returnTarget || Boolean(processingLoanId)}
              onClick={() =>
                returnTarget &&
                void handleLoanAction(
                  returnTarget,
                  "return",
                  returnCatatan.trim() || undefined
                )
              }
              className="bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
            >
              {processingLoanId && (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              )}
              Proses Pengembalian
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Hapus Buku */}
      <ConfirmDialog
        open={Boolean(deleteBookTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteBookTarget(null);
        }}
        title="Hapus Koleksi Buku"
        description={`Apakah Anda yakin ingin menghapus "${deleteBookTarget?.judul || ""}" (${deleteBookTarget?.kodeBuku || ""}) dari katalog perpustakaan?`}
        confirmLabel="Ya, Hapus Buku"
        loading={deletingBook}
        onConfirm={handleConfirmDeleteBook}
      />

      {/* Confirm Tandai Hilang */}
      <ConfirmDialog
        open={Boolean(lostTarget)}
        onOpenChange={(open) => {
          if (!open) setLostTarget(null);
        }}
        title="Tandai Buku Hilang"
        description={`Transaksi ${lostTarget?.kodePeminjaman || ""} akan ditutup sebagai Hilang, stok total berkurang 1, dan denda sebesar ${formatRupiah(Math.max(settings.dendaBukuHilang, lostTarget?.estimasiDenda || 0))} dibebankan ke peminjam.`}
        confirmLabel="Ya, Tandai Hilang"
        loading={Boolean(processingLoanId)}
        onConfirm={async () => {
          if (lostTarget) {
            await handleLoanAction(lostTarget, "mark_lost");
          }
        }}
      />

      {/* Confirm Perpanjang Masa Pinjam */}
      <ConfirmDialog
        open={Boolean(extendTarget)}
        onOpenChange={(open) => {
          if (!open) setExtendTarget(null);
        }}
        title="Konfirmasi Perpanjangan Masa Pinjam"
        description={
          extendTarget
            ? `Perpanjang masa pinjam "${extendTarget.bookJudul}" atas nama ${extendTarget.borrowerName} selama ${settings.lamaPinjamMaksHari} hari (dari ${extendTarget.tanggalJatuhTempo} menjadi ${addDaysWib(extendTarget.tanggalJatuhTempo, settings.lamaPinjamMaksHari)})?`
            : ""
        }
        confirmLabel="Ya, Perpanjang"
        loading={Boolean(processingLoanId)}
        onConfirm={async () => {
          if (extendTarget) {
            await handleLoanAction(extendTarget, "extend");
          }
        }}
      />

      {/* Confirm Pelunasan Denda */}
      <ConfirmDialog
        open={Boolean(payFineTarget)}
        onOpenChange={(open) => {
          if (!open) setPayFineTarget(null);
        }}
        title="Konfirmasi Pelunasan Denda"
        description={
          payFineTarget
            ? `Tandai tagihan denda sebesar ${formatRupiah(payFineTarget.dendaNominal)} untuk transaksi ${payFineTarget.kodePeminjaman} (${payFineTarget.borrowerName}) sebagai Lunas?`
            : ""
        }
        confirmLabel="Ya, Tandai Lunas"
        loading={Boolean(processingLoanId)}
        onConfirm={async () => {
          if (payFineTarget) {
            await handleLoanAction(payFineTarget, "pay_fine");
          }
        }}
      />

      {/* Dialog Pembebasan Denda dengan Catatan Alasan */}
      <Dialog
        open={Boolean(waiveFineTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setWaiveFineTarget(null);
            setWaiveCatatan("");
          }
        }}
      >
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Konfirmasi Pembebasan Denda
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Tindakan ini akan membebaskan tagihan denda yang belum dibayar dan tercatat di log audit.
            </DialogDescription>
          </DialogHeader>
          {waiveFineTarget && (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1 text-amber-950">
                <p className="font-bold">{waiveFineTarget.bookJudul}</p>
                <p>
                  Peminjam: <strong>{waiveFineTarget.borrowerName}</strong> (
                  <span className="font-mono">{waiveFineTarget.kodePeminjaman}</span>)
                </p>
                <p>
                  Nominal denda dibebaskan:{" "}
                  <strong className="font-mono">
                    {formatRupiah(waiveFineTarget.dendaNominal)}
                  </strong>
                </p>
              </div>
              <div className="space-y-1">
                <Label
                  htmlFor="waive-fine-reason"
                  className="text-xs font-semibold text-slate-700"
                >
                  Alasan Pembebasan Denda (Opsional)
                </Label>
                <Input
                  id="waive-fine-reason"
                  value={waiveCatatan}
                  onChange={(e) => setWaiveCatatan(e.target.value)}
                  placeholder="Contoh: Dispensasi sakit / persetujuan Kepala Perpustakaan"
                  className="h-9 text-xs rounded-xl bg-slate-50 border-slate-200"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setWaiveFineTarget(null);
                setWaiveCatatan("");
              }}
              disabled={Boolean(processingLoanId)}
              className="cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!waiveFineTarget || Boolean(processingLoanId)}
              onClick={() =>
                waiveFineTarget &&
                void handleLoanAction(
                  waiveFineTarget,
                  "waive_fine",
                  waiveCatatan.trim() || undefined
                )
              }
              className="bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
            >
              {processingLoanId && (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              )}
              Ya, Bebaskan Denda
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Hapus Arsip Pinjaman */}
      <ConfirmDialog
        open={Boolean(deleteLoanTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteLoanTarget(null);
        }}
        title="Hapus Riwayat Peminjaman"
        description={`Hapus arsip transaksi ${deleteLoanTarget?.kodePeminjaman || ""} atas nama ${deleteLoanTarget?.borrowerName || ""}?`}
        confirmLabel="Ya, Hapus Riwayat"
        loading={deletingLoan}
        onConfirm={handleConfirmDeleteLoan}
      />
    </ModulePageShell>
  );
}
