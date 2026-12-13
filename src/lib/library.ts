import { generateCode128Svg } from "@/lib/barcode";
import {
  OFFICIAL_LETTERHEAD_PRINT_CSS,
  SCHOOL_IDENTITY,
  buildOfficialLetterheadHtml,
  escapeLetterHtml,
  formatLetterDateIndonesia,
} from "@/lib/school-letterhead";

export const LIBRARY_CATEGORIES = [
  "Pelajaran",
  "Penerbangan",
  "Fiksi",
  "Referensi",
  "Umum",
] as const;
export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number];

export const LIBRARY_BOOK_TYPES = ["Fisik", "E-Book", "Keduanya"] as const;
export type LibraryBookType = (typeof LIBRARY_BOOK_TYPES)[number];

export const LIBRARY_BOOK_STATUSES = ["Tersedia", "Tidak Aktif"] as const;
export type LibraryBookStatus = (typeof LIBRARY_BOOK_STATUSES)[number];

export const LIBRARY_LOAN_STATUSES = [
  "Dipinjam",
  "Dikembalikan",
  "Terlambat",
  "Hilang",
] as const;
export type LibraryLoanStatus = (typeof LIBRARY_LOAN_STATUSES)[number];

export const LIBRARY_FINE_STATUSES = [
  "Tidak Ada",
  "Belum Lunas",
  "Lunas",
  "Dibebaskan",
] as const;
export type LibraryFineStatus = (typeof LIBRARY_FINE_STATUSES)[number];

export const LIBRARY_BORROWER_TYPES = ["SISWA", "GURU", "STAF"] as const;
export type LibraryBorrowerType = (typeof LIBRARY_BORROWER_TYPES)[number];

export const MAX_LOAN_EXTENSIONS = 2;

export const DEFAULT_LIBRARY_SETTINGS = {
  id: "default",
  dendaPerHari: 1000,
  lamaPinjamMaksHari: 7,
  maksBukuPerPeminjam: 3,
  dendaBukuHilang: 50000,
} as const;

export interface DefaultSampleLibraryBook {
  kodeBuku: string;
  isbn: string;
  judul: string;
  penulis: string;
  penerbit: string;
  tahunTerbit: number;
  kategori: LibraryCategory;
  jenisBuku: LibraryBookType;
  lokasiRak: string;
  stokTotal: number;
  deskripsi: string;
  ebookFileName?: string;
}

export const DEFAULT_SAMPLE_LIBRARY_BOOKS: readonly DefaultSampleLibraryBook[] = [
  {
    kodeBuku: "BK-PNB-001",
    isbn: "FAA-H-8083-25C-CH04",
    judul: "Principles of Flight — Pilot's Handbook of Aeronautical Knowledge (FAA-H-8083-25C Ch. 4)",
    penulis: "Federal Aviation Administration",
    penerbit: "U.S. Department of Transportation (FAA)",
    tahunTerbit: 2023,
    kategori: "Penerbangan",
    jenisBuku: "Keduanya",
    lokasiRak: "Rak A-01",
    stokTotal: 6,
    deskripsi:
      "Buku panduan resmi FAA tentang prinsip aerodinamika pesawat udara, hukum Bernoulli dan Newton, desain airfoil, gaya angkat, hambatan, serta stabilitas terbang.",
    ebookFileName: "faa-phak-ch4-principles-of-flight.pdf",
  },
  {
    kodeBuku: "BK-PNB-002",
    isbn: "978-602-1234-02-8",
    judul: "Sistem Instrumen dan Avionika Modern",
    penulis: "Dr. Hendra Wijaya",
    penerbit: "Dirgantara Press",
    tahunTerbit: 2025,
    kategori: "Penerbangan",
    jenisBuku: "Fisik",
    lokasiRak: "Rak A-02",
    stokTotal: 4,
    deskripsi:
      "Panduan instrumen kokpit terpadu, sistem navigasi elektronik, serta prosedur kalibrasi avionika pesawat ringan dan komersial.",
  },
  {
    kodeBuku: "BK-PNB-003",
    isbn: "FAA-H-8083-25C-CH10",
    judul: "Weight and Balance — Pilot's Handbook of Aeronautical Knowledge (FAA-H-8083-25C Ch. 10)",
    penulis: "Federal Aviation Administration",
    penerbit: "U.S. Department of Transportation (FAA)",
    tahunTerbit: 2023,
    kategori: "Penerbangan",
    jenisBuku: "E-Book",
    lokasiRak: "Digital-01",
    stokTotal: 1,
    deskripsi:
      "Panduan resmi keselamatan perhitungan berat muatan, titik pusat gravitasi (Center of Gravity), dan batas keseimbangan pesawat udara sebelum penerbangan.",
    ebookFileName: "faa-phak-ch10-weight-and-balance.pdf",
  },
  {
    kodeBuku: "BK-PLJ-001",
    isbn: "978-602-427-115-2",
    judul: "Matematika untuk SMA/MA/SMK/MAK Kelas X",
    penulis: "Bornok Sinaga, Pardomuan N.J.M. Sinambela, dkk.",
    penerbit: "Kementerian Pendidikan dan Kebudayaan RI",
    tahunTerbit: 2017,
    kategori: "Pelajaran",
    jenisBuku: "Keduanya",
    lokasiRak: "Rak B-01",
    stokTotal: 10,
    deskripsi:
      "Buku teks resmi Kemendikbud RI membahas persamaan nilai mutlak, sistem persamaan linear, fungsi, dan trigonometri untuk kelas X SMA dan SMK.",
    ebookFileName: "kemdikbud-matematika-kelas-x.pdf",
  },
  {
    kodeBuku: "BK-PLJ-002",
    isbn: "978-602-427-946-2",
    judul: "Fisika untuk SMA/MA/SMK Kelas XI (Kurikulum Merdeka)",
    penulis: "Marianna Magdalena Radjawane, Alvius Tinambunan, Suntar Jono",
    penerbit: "Pusat Perbukuan Kemendikbudristek",
    tahunTerbit: 2022,
    kategori: "Pelajaran",
    jenisBuku: "Keduanya",
    lokasiRak: "Rak B-02",
    stokTotal: 8,
    deskripsi:
      "Buku siswa resmi Kurikulum Merdeka membahas vektor, kinematika, dinamika gerak, fluida statis dan dinamis, gelombang, kalor, serta termodinamika.",
    ebookFileName: "kemdikbud-fisika-kelas-xi.pdf",
  },
  {
    kodeBuku: "BK-REF-001",
    isbn: "FAA-H-8083-25C-GLOS",
    judul: "Aviation Glossary — Kamus Istilah Penerbangan Resmi (FAA-H-8083-25C)",
    penulis: "Federal Aviation Administration",
    penerbit: "U.S. Department of Transportation (FAA)",
    tahunTerbit: 2023,
    kategori: "Referensi",
    jenisBuku: "Keduanya",
    lokasiRak: "Rak R-01",
    stokTotal: 5,
    deskripsi:
      "Glosarium resmi istilah teknis penerbangan, navigasi udara, meteorologi aviasi, struktur pesawat, serta operasional bandar udara.",
    ebookFileName: "faa-phak-glossary-aviation-terms.pdf",
  },
  {
    kodeBuku: "BK-FKS-001",
    isbn: "978-602-881-045-0",
    judul: "Jejak Sayap di Langit Nusantara",
    penulis: "Nadia Kartika",
    penerbit: "Bentang Literasi",
    tahunTerbit: 2024,
    kategori: "Fiksi",
    jenisBuku: "Fisik",
    lokasiRak: "Rak F-01",
    stokTotal: 4,
    deskripsi:
      "Novel inspiratif tentang ketekunan siswa sekolah penerbangan merancang pesawat perintis pertama di daerah.",
  },
  {
    kodeBuku: "BK-UMM-001",
    isbn: "978-602-427-091-9",
    judul: "Pendidikan Pancasila dan Kewarganegaraan SMA/MA/SMK/MAK Kelas X",
    penulis: "Nuryadi, Tolib",
    penerbit: "Kementerian Pendidikan dan Kebudayaan RI",
    tahunTerbit: 2017,
    kategori: "Umum",
    jenisBuku: "Keduanya",
    lokasiRak: "Rak U-01",
    stokTotal: 6,
    deskripsi:
      "Buku siswa resmi Kemendikbud RI membahas nilai Pancasila, ketatanegaraan, wawasan nusantara, dan integrasi nasional bagi peserta didik SMA dan SMK.",
    ebookFileName: "kemdikbud-ppkn-kelas-x.pdf",
  },
];

export interface LibraryBookDTO {
  id: string;
  kodeBuku: string;
  isbn: string | null;
  judul: string;
  penulis: string;
  penerbit: string | null;
  tahunTerbit: number | null;
  kategori: LibraryCategory;
  jenisBuku: LibraryBookType;
  lokasiRak: string | null;
  stokTotal: number;
  stokTersedia: number;
  deskripsi: string | null;
  coverUrl: string | null;
  ebookUrl: string | null;
  hasEbook: boolean;
  ebookStorageProvider: "EXTERNAL" | "BLOB_PRIVATE" | "LOCAL" | null;
  ebookFileName: string | null;
  status: LibraryBookStatus;
  createdAt: string;
  updatedAt: string;
  activeLoanCount?: number;
}

export interface LibraryLoanDTO {
  id: string;
  kodePeminjaman: string;
  bookId: string;
  bookKode: string;
  bookJudul: string;
  bookPenulis: string;
  bookLokasiRak: string | null;
  borrowerUserId: string;
  borrowerName: string;
  borrowerType: LibraryBorrowerType;
  borrowerIdentity: string;
  borrowerKelas: string | null;
  tanggalPinjam: string;
  tanggalJatuhTempo: string;
  tanggalKembali: string | null;
  status: LibraryLoanStatus;
  effectiveStatus: LibraryLoanStatus;
  hariTerlambat: number;
  dendaNominal: number;
  estimasiHariTerlambat: number;
  estimasiDenda: number;
  statusDenda: LibraryFineStatus;
  extendCount: number;
  catatan: string | null;
  processedBy: string;
  processedByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface LibrarySettingsDTO {
  id: string;
  dendaPerHari: number;
  lamaPinjamMaksHari: number;
  maksBukuPerPeminjam: number;
  dendaBukuHilang: number;
  updatedBy: string | null;
  updatedAt: string;
}

export interface LibraryBorrowerDTO {
  userId: string;
  nama: string;
  tipe: LibraryBorrowerType;
  identitas: string;
  kelas: string | null;
  activeLoanCount: number;
  overdueLoanCount: number;
  unpaidFineTotal: number;
}

export interface LibraryStatsDTO {
  scope: "school" | "personal";
  totalJudul: number;
  totalEksemplar: number;
  eksemplarTersedia: number;
  totalEbook: number;
  sedangDipinjam: number;
  terlambatAktif: number;
  totalDendaBelumLunas: number;
  totalDendaFinalBelumLunas: number;
  totalEstimasiDendaAktif: number;
  jumlahDendaBelumLunas: number;
  myActiveLoans: number;
  myOverdueLoans: number;
  myUnpaidFine: number;
}

export const CATEGORY_CODE_PREFIX: Record<LibraryCategory, string> = {
  Penerbangan: "BK-PNB",
  Pelajaran: "BK-PLJ",
  Fiksi: "BK-FKS",
  Referensi: "BK-REF",
  Umum: "BK-UMM",
};

/**
 * Menggeser tanggal YYYY-MM-DD sejumlah hari kalender secara deterministik (bebas zona waktu lokal).
 */
export function addDaysWib(ymd: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || "").trim());
  if (!match) return ymd;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month, day + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Menghitung selisih hari kalender (toYmd - fromYmd). Mengembalikan <= 0 jika belum melewati.
 */
export function diffCalendarDays(fromYmd: string, toYmd: string): number {
  const parse = (val: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(val || "").trim());
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const fromMs = parse(fromYmd);
  const toMs = parse(toYmd);
  if (fromMs === null || toMs === null) return 0;
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Menghitung jumlah hari terlambat dan nominal denda keterlambatan secara akurat.
 */
export function calculateLoanFine(
  tanggalJatuhTempo: string,
  tanggalReferensiWib: string,
  dendaPerHari: number
): {
  hariTerlambat: number;
  dendaNominal: number;
  isOverdue: boolean;
} {
  const diff = diffCalendarDays(tanggalJatuhTempo, tanggalReferensiWib);
  const hariTerlambat = diff > 0 ? diff : 0;
  const rate = Math.max(0, Math.round(Number(dendaPerHari) || 0));
  return {
    hariTerlambat,
    dendaNominal: hariTerlambat * rate,
    isOverdue: hariTerlambat > 0,
  };
}

/**
 * Menentukan status efektif peminjaman secara real-time berdasarkan tanggal jatuh tempo WIB.
 */
export function computeEffectiveLoanStatus(
  status: LibraryLoanStatus,
  tanggalJatuhTempo: string,
  todayWib: string
): LibraryLoanStatus {
  if (status === "Dipinjam" && diffCalendarDays(tanggalJatuhTempo, todayWib) > 0) {
    return "Terlambat";
  }
  return status;
}

/**
 * Memformat angka nominal menjadi tampilan Rupiah yang konsisten (contoh: "Rp 5.000").
 */
export function formatRupiah(nominal: number): string {
  const safe = Math.max(0, Math.round(Number(nominal) || 0));
  return `Rp ${safe.toLocaleString("id-ID")}`;
}

/**
 * Memvalidasi jalur berkas E-Book agar hanya menerima berkas PDF internal privat sekolah
 * (`/api/library/files/library/...`) demi mencegah penyebaran tautan eksternal tak terkontrol.
 */
export function validateEbookUrl(rawUrl?: string | null): {
  valid: boolean;
  normalized: string | null;
  error?: string;
} {
  if (!rawUrl || !rawUrl.trim()) {
    return { valid: true, normalized: null };
  }
  const trimmed = rawUrl.trim();
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return {
      valid: false,
      normalized: null,
      error: "Skema tautan E-Book tidak diizinkan demi keamanan",
    };
  }
  if (trimmed.startsWith("/api/library/files/library/")) {
    if (
      trimmed.includes("..") ||
      trimmed.includes("\\") ||
      !/^\/api\/library\/files\/library\/[a-zA-Z0-9._-]+$/.test(trimmed)
    ) {
      return {
        valid: false,
        normalized: null,
        error: "Jalur berkas E-Book internal tidak valid",
      };
    }
    return { valid: true, normalized: trimmed };
  }
  return {
    valid: false,
    normalized: null,
    error:
      "E-Book wajib diunggah sebagai berkas PDF internal sekolah (tautan eksternal tidak diperbolehkan)",
  };
}

/**
 * Menghasilkan kode buku otomatis berikutnya berdasarkan kategori koleksi (misal BK-PNB-001).
 */
export function generateNextBookCode(
  existingCodes: readonly string[],
  kategori: LibraryCategory = "Umum"
): string {
  const prefix = CATEGORY_CODE_PREFIX[kategori] || "BK-UMM";
  const regex = new RegExp(`^${prefix}-(\\d+)$`, "i");
  let maxNum = 0;
  for (const code of existingCodes) {
    const match = regex.exec(String(code || "").trim());
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;
}

export function getLoanStatusBadgeClass(status: LibraryLoanStatus): string {
  switch (status) {
    case "Dipinjam":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Dikembalikan":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Terlambat":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Hilang":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export function getFineStatusBadgeClass(statusDenda: LibraryFineStatus): string {
  switch (statusDenda) {
    case "Belum Lunas":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "Lunas":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Dibebaskan":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Tidak Ada":
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

export function getBookStockBadgeClass(
  stokTersedia: number,
  jenisBuku: LibraryBookType,
  status: LibraryBookStatus
): string {
  if (status === "Tidak Aktif") {
    return "bg-slate-100 text-slate-600 border-slate-200";
  }
  if (jenisBuku === "E-Book") {
    return "bg-teal-50 text-teal-700 border-teal-200";
  }
  if (stokTersedia <= 0) {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  if (stokTersedia <= 2) {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  return "bg-emerald-50 text-emerald-700 border-emerald-200";
}

export function getBookCoverGradient(kategori: LibraryCategory): string {
  switch (kategori) {
    case "Penerbangan":
      return "from-[#091424] via-[#1e3a8a] to-[#0284c7]";
    case "Pelajaran":
      return "from-[#064e3b] via-[#047857] to-[#0d9488]";
    case "Referensi":
      return "from-[#1e1b4b] via-[#3730a3] to-[#4f46e5]";
    case "Fiksi":
      return "from-[#4c1d95] via-[#6d28d9] to-[#7c3aed]";
    case "Umum":
    default:
      return "from-[#1e293b] via-[#334155] to-[#475569]";
  }
}

export interface PrintableBarcodeLabelItem {
  kodeBuku: string;
  judul: string;
  kategori: string;
  lokasiRak?: string | null;
  copies: number;
}

/**
 * Menyusun dokumen HTML siap cetak A4 berisi grid stiker barcode Code-128 tajam.
 */
export function buildBarcodeLabelsPrintHtml(
  items: PrintableBarcodeLabelItem[]
): string {
  const expanded: PrintableBarcodeLabelItem[] = [];
  for (const item of items) {
    const count = Math.max(1, Math.min(40, Math.round(item.copies || 1)));
    for (let i = 0; i < count; i++) {
      expanded.push(item);
    }
  }

  const cardsHtml = expanded
    .map((item) => {
      const svg = generateCode128Svg(item.kodeBuku, {
        height: 44,
        moduleWidth: 1.5,
        showText: true,
        fontSize: 10,
      });
      return `
        <div class="sticker">
          <div class="sticker-head">
            <span class="school">${escapeLetterHtml(SCHOOL_IDENTITY.namaSekolah)}</span>
            <span class="rack">${escapeLetterHtml(item.lokasiRak || item.kategori)}</span>
          </div>
          <div class="book-title">${escapeLetterHtml(item.judul)}</div>
          <div class="barcode-box">${svg}</div>
        </div>
      `;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Cetak Label Barcode Perpustakaan SIMESA</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Plus Jakarta Sans Variable', system-ui, -apple-system, sans-serif;
      color: #0f172a;
      background: #ffffff;
    }
    .sheet-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 6px;
      margin-bottom: 10px;
      font-size: 11px;
      color: #475569;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6mm;
    }
    .sticker {
      border: 1px dashed #94a3b8;
      border-radius: 6px;
      padding: 6px 8px;
      background: #ffffff;
      break-inside: avoid;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: 36mm;
    }
    .sticker-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 4px;
      font-size: 8px;
      font-weight: 700;
      text-transform: uppercase;
      color: #065f46;
      letter-spacing: 0.03em;
    }
    .rack {
      color: #334155;
      background: #f1f5f9;
      padding: 1px 5px;
      border-radius: 3px;
      white-space: nowrap;
    }
    .book-title {
      font-size: 9.5px;
      font-weight: 700;
      line-height: 1.25;
      color: #0f172a;
      margin: 4px 0;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .barcode-box {
      display: flex;
      justify-content: center;
      align-items: center;
    }
  </style>
</head>
<body>
  <div class="sheet-header">
    <strong>LABEL BARCODE PERPUSTAKAAN DIGITAL — ${escapeLetterHtml(SCHOOL_IDENTITY.namaSekolah)}</strong>
    <span>Total ${expanded.length} stiker</span>
  </div>
  <div class="grid">${cardsHtml}</div>
</body>
</html>`;
}

/**
 * Menyusun dokumen laporan PDF siap cetak A4 dengan kop resmi SMK Penerbangan Dirghantara.
 */
export function buildLibraryLoansReportHtml(
  loans: LibraryLoanDTO[],
  meta: {
    filterSummary: string;
    printedAtWib: string;
    printedBy: string;
    signerRoleLabel?: string;
  }
): string {
  const totalDendaDanEstimasiAktif = loans.reduce((acc, l) => {
    if (l.statusDenda === "Belum Lunas") return acc + l.dendaNominal;
    if (l.dendaNominal === 0 && l.estimasiDenda > 0) return acc + l.estimasiDenda;
    return acc;
  }, 0);
  const totalDendaLunas = loans
    .filter((l) => l.statusDenda === "Lunas")
    .reduce((acc, l) => acc + l.dendaNominal, 0);

  const rowsHtml =
    loans.length === 0
      ? `<tr><td colspan="7" style="text-align:center;padding:16px;color:#64748b;">Tidak ada catatan sirkulasi pada cakupan filter ini.</td></tr>`
      : loans
          .map((loan, idx) => {
            const shownFine =
              loan.dendaNominal > 0 ? loan.dendaNominal : loan.estimasiDenda;
            const shownFineLabel =
              loan.dendaNominal === 0 && loan.estimasiDenda > 0
                ? "Estimasi Berjalan"
                : loan.statusDenda;

            return `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td style="font-family:monospace;">${escapeLetterHtml(loan.kodePeminjaman)}</td>
          <td>
            <strong>${escapeLetterHtml(loan.bookJudul)}</strong><br />
            <span style="font-size:10px;color:#475569;font-family:monospace;">${escapeLetterHtml(loan.bookKode)}</span>
          </td>
          <td>
            ${escapeLetterHtml(loan.borrowerName)}<br />
            <span style="font-size:10px;color:#475569;">${escapeLetterHtml(loan.borrowerType)} · ${escapeLetterHtml(loan.borrowerIdentity)}${loan.borrowerKelas ? ` · ${escapeLetterHtml(loan.borrowerKelas)}` : ""}</span>
          </td>
          <td style="white-space:nowrap;">
            Pinjam: ${escapeLetterHtml(formatLetterDateIndonesia(loan.tanggalPinjam))}<br />
            Tempo: ${escapeLetterHtml(formatLetterDateIndonesia(loan.tanggalJatuhTempo))}
          </td>
          <td style="text-align:center;">${escapeLetterHtml(loan.effectiveStatus)}</td>
          <td style="text-align:right;white-space:nowrap;">
            ${shownFine > 0 ? `${escapeLetterHtml(formatRupiah(shownFine))}<br /><span style="font-size:10px;">(${escapeLetterHtml(shownFineLabel)})</span>` : "-"}
          </td>
        </tr>
      `;
          })
          .join("");

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Laporan Sirkulasi Perpustakaan Digital SIMESA</title>
  <style>
    @page { size: A4 landscape; margin: 14mm 16mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Times New Roman', Times, serif;
      color: #000000;
      font-size: 11pt;
    }
    ${OFFICIAL_LETTERHEAD_PRINT_CSS}
    .report-title {
      text-align: center;
      margin: 12px 0 6px 0;
      font-size: 13pt;
      font-weight: 700;
      text-transform: uppercase;
      text-decoration: underline;
    }
    .report-meta {
      text-align: center;
      font-size: 10pt;
      margin-bottom: 12px;
      color: #1e293b;
    }
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 9.5pt;
    }
    table.data-table th, table.data-table td {
      border: 1px solid #334155;
      padding: 6px 8px;
      vertical-align: top;
    }
    table.data-table th {
      background: #065f46;
      color: #ffffff;
      font-weight: 700;
      text-align: left;
    }
    .summary-bar {
      margin-top: 10px;
      display: flex;
      justify-content: space-between;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 9.5pt;
      border: 1px solid #cbd5e1;
      padding: 8px 12px;
      background: #f8fafc;
    }
    .sign-row {
      margin-top: 22px;
      display: flex;
      justify-content: flex-end;
      font-size: 10.5pt;
    }
    .sign-box {
      width: 240px;
      text-align: center;
    }
  </style>
</head>
<body>
  ${buildOfficialLetterheadHtml()}
  <div class="report-title">Laporan Sirkulasi dan Denda Perpustakaan Digital</div>
  <div class="report-meta">
    Cakupan: ${escapeLetterHtml(meta.filterSummary)} &nbsp;|&nbsp; Dicetak: ${escapeLetterHtml(formatLetterDateIndonesia(meta.printedAtWib))}
  </div>
  <table class="data-table">
    <thead>
      <tr>
        <th style="width:32px;text-align:center;">No</th>
        <th style="width:120px;">Kode Pinjam</th>
        <th>Judul Koleksi dan Kode</th>
        <th>Peminjam</th>
        <th style="width:155px;">Tanggal Sirkulasi</th>
        <th style="width:90px;text-align:center;">Status</th>
        <th style="width:110px;text-align:right;">Denda</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="summary-bar">
    <span>Total Transaksi: <strong>${loans.length}</strong></span>
    <span>Denda dan Estimasi Aktif: <strong>${escapeLetterHtml(formatRupiah(totalDendaDanEstimasiAktif))}</strong></span>
    <span>Denda Lunas: <strong>${escapeLetterHtml(formatRupiah(totalDendaLunas))}</strong></span>
  </div>
  <div class="sign-row">
    <div class="sign-box">
      <div>${escapeLetterHtml(SCHOOL_IDENTITY.kota)}, ${escapeLetterHtml(formatLetterDateIndonesia(meta.printedAtWib))}</div>
      <div style="margin-top:2px;">${escapeLetterHtml(meta.signerRoleLabel || "Petugas Perpustakaan")}</div>
      <div style="height:56px;"></div>
      <div style="font-weight:700;text-decoration:underline;">${escapeLetterHtml(meta.printedBy)}</div>
    </div>
  </div>
</body>
</html>`;
}
