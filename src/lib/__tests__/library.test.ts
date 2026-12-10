import { describe, expect, it } from "vitest";
import {
  CODE128_PATTERNS,
  encodeCode128B,
  generateCode128Svg,
  isValidCode128B,
} from "../barcode";
import {
  DEFAULT_SAMPLE_LIBRARY_BOOKS,
  addDaysWib,
  buildLibraryLoansReportHtml,
  calculateLoanFine,
  computeEffectiveLoanStatus,
  diffCalendarDays,
  formatRupiah,
  generateNextBookCode,
  validateEbookUrl,
  type LibraryLoanDTO,
} from "../library";
import { canAccessNavHref, computeModuleAccess } from "../rbac";
import { buildSampleSchoolModulePdf } from "../sample-ebook-pdf";

describe("Encoder Barcode Code-128B (Fitur 8 Perpustakaan Digital)", () => {
  it("memastikan seluruh 106 pola simbol Code-128 memiliki lebar total 11 modul dengan paritas genap-ganjil yang sah", () => {
    expect(CODE128_PATTERNS).toHaveLength(107);
    const seen = new Set<string>();

    for (let i = 0; i <= 105; i++) {
      const pat = CODE128_PATTERNS[i];
      expect(pat).toHaveLength(6);
      expect(seen.has(pat)).toBe(false);
      seen.add(pat);

      const digits = pat.split("").map(Number);
      const total = digits.reduce((a, b) => a + b, 0);
      const barSum = digits[0] + digits[2] + digits[4];
      const spaceSum = digits[1] + digits[3] + digits[5];
      expect(total).toBe(11);
      expect(barSum % 2).toBe(0);
      expect(spaceSum % 2).toBe(1);
    }

    // Stop symbol (indeks 106) memiliki 7 digit berjumlah 13 modul
    const stopDigits = CODE128_PATTERNS[106].split("").map(Number);
    expect(stopDigits).toHaveLength(7);
    expect(stopDigits.reduce((a, b) => a + b, 0)).toBe(13);
  });

  it("menghitung checksum modulo-103 dengan akurat untuk kode buku pustaka", () => {
    // Contoh: "BK-PNB-001"
    const res = encodeCode128B("BK-PNB-001");
    // Start B (104) + 10 chars + checksum + Stop
    // Hitung manual checksum: 104 + sum((ascii - 32) * (idx + 1))
    const text = "BK-PNB-001";
    let expectedSum = 104;
    for (let i = 0; i < text.length; i++) {
      expectedSum += (text.charCodeAt(i) - 32) * (i + 1);
    }
    expect(res.checksum).toBe(expectedSum % 103);
    // 1 Start + 10 data + 1 checksum = 12 simbol (@6 elemen) + 1 Stop (7 elemen) = 79 elemen
    expect(res.bars).toHaveLength(79);
    // 12 simbol @11 modul + stop 13 modul + quiet zone 2*10 modul = 165 modul
    expect(res.totalModules).toBe(165);
  });

  it("menolak string kosong atau karakter di luar ASCII standar dan menghasilkan SVG valid", () => {
    expect(isValidCode128B("BK-PNB-001")).toBe(true);
    expect(isValidCode128B("")).toBe(false);
    expect(isValidCode128B("BK-🚀")).toBe(false);

    const svg = generateCode128Svg("BK-PNB-001");
    expect(svg).toContain("<svg");
    expect(svg).toContain('aria-label="Barcode BK-PNB-001"');
    expect(svg).toContain("<rect");
    expect(svg).toContain(">BK-PNB-001</text>");
  });
});

describe("Aturan Bisnis Peminjaman, Denda & Keamanan Tautan Perpustakaan", () => {
  it("menghitung selisih hari WIB, tanggal jatuh tempo, dan denda keterlambatan secara presisi", () => {
    expect(addDaysWib("2026-12-08", 7)).toBe("2026-12-15");
    expect(addDaysWib("2026-12-28", 5)).toBe("2027-01-02");
    expect(diffCalendarDays("2026-12-08", "2026-12-12")).toBe(4);

    const onTime = calculateLoanFine("2026-12-15", "2026-12-15", 1000);
    expect(onTime).toEqual({
      hariTerlambat: 0,
      dendaNominal: 0,
      isOverdue: false,
    });

    const early = calculateLoanFine("2026-12-15", "2026-12-10", 1000);
    expect(early).toEqual({
      hariTerlambat: 0,
      dendaNominal: 0,
      isOverdue: false,
    });

    const late = calculateLoanFine("2026-12-05", "2026-12-09", 1500);
    expect(late).toEqual({
      hariTerlambat: 4,
      dendaNominal: 6000,
      isOverdue: true,
    });
  });

  it("menentukan status efektif pinjaman menjadi Terlambat setelah melewati jatuh tempo", () => {
    expect(computeEffectiveLoanStatus("Dipinjam", "2026-12-10", "2026-12-10")).toBe(
      "Dipinjam"
    );
    expect(computeEffectiveLoanStatus("Dipinjam", "2026-12-10", "2026-12-11")).toBe(
      "Terlambat"
    );
    expect(
      computeEffectiveLoanStatus("Dikembalikan", "2026-12-01", "2026-12-11")
    ).toBe("Dikembalikan");
  });

  it("memvalidasi dan menyanitasi jalur E-Book agar hanya menerima berkas PDF internal privat", () => {
    expect(
      validateEbookUrl("/api/library/files/library/123-modul.pdf").valid
    ).toBe(true);
    expect(validateEbookUrl("https://www.faa.gov/sample.pdf").valid).toBe(false);
    expect(validateEbookUrl("http://insecure.example.com/book.pdf").valid).toBe(
      false
    );
    expect(validateEbookUrl("javascript:alert(1)").valid).toBe(false);
    expect(validateEbookUrl("data:text/html,<script>alert(1)</script>").valid).toBe(
      false
    );
    expect(validateEbookUrl("/api/library/files/../../etc/passwd").valid).toBe(
      false
    );
  });

  it("membuat kode buku otomatis berurutan per kategori dan format Rupiah", () => {
    expect(
      generateNextBookCode(["BK-PNB-001", "BK-PNB-004", "BK-PLJ-002"], "Penerbangan")
    ).toBe("BK-PNB-005");
    expect(generateNextBookCode([], "Referensi")).toBe("BK-REF-001");
    expect(formatRupiah(12500)).toMatch(/^Rp 12[.,]500$/);
  });

  it("memastikan seluruh 8 buku katalog contoh memiliki kode Code-128B unik dan modul PDF internal valid", () => {
    expect(DEFAULT_SAMPLE_LIBRARY_BOOKS).toHaveLength(8);
    const codes = new Set<string>();
    for (const book of DEFAULT_SAMPLE_LIBRARY_BOOKS) {
      expect(isValidCode128B(book.kodeBuku)).toBe(true);
      expect(codes.has(book.kodeBuku)).toBe(false);
      codes.add(book.kodeBuku);
      if (book.jenisBuku !== "Fisik") {
        expect(book.ebookFileName).toMatch(/\.pdf$/i);
        expect(book.sampleChapters?.length).toBeGreaterThan(0);

        const pdfBuf = buildSampleSchoolModulePdf({
          kodeBuku: book.kodeBuku,
          judul: book.judul,
          penulis: book.penulis,
          penerbit: book.penerbit,
          tahunTerbit: book.tahunTerbit,
          kategori: book.kategori,
          deskripsi: book.deskripsi,
          chapters: book.sampleChapters!,
        });
        const pdfText = pdfBuf.toString("latin1");
        expect(pdfText.startsWith("%PDF-1.4")).toBe(true);
        expect(pdfText.trimEnd().endsWith("%%EOF")).toBe(true);
        expect(pdfText).toContain(`/Count ${book.sampleChapters!.length + 1}`);
      }
    }
  });

  it("menampilkan estimasi denda berjalan pada laporan PDF untuk pinjaman aktif terlambat", () => {
    const sampleLoans: LibraryLoanDTO[] = [
      {
        id: "loan-1",
        kodePeminjaman: "PJM-20261208-002",
        bookId: "book-2",
        bookKode: "BK-PNB-002",
        bookJudul: "Sistem Instrumen dan Avionika Modern",
        bookPenulis: "Dr. Hendra Wijaya",
        bookLokasiRak: "Rak A-02",
        borrowerUserId: "u2",
        borrowerName: "Dewi Lestari",
        borrowerType: "SISWA",
        borrowerIdentity: "2024002",
        borrowerKelas: "X-A",
        tanggalPinjam: "2026-11-28",
        tanggalJatuhTempo: "2026-12-05",
        tanggalKembali: null,
        status: "Dipinjam",
        effectiveStatus: "Terlambat",
        hariTerlambat: 0,
        dendaNominal: 0,
        estimasiHariTerlambat: 3,
        estimasiDenda: 3000,
        statusDenda: "Tidak Ada",
        extendCount: 0,
        catatan: null,
        processedBy: "Staf Perpustakaan",
        processedByUserId: "perpus-1",
        createdAt: "2026-11-28T00:00:00.000Z",
        updatedAt: "2026-11-28T00:00:00.000Z",
      },
    ];
    const html = buildLibraryLoansReportHtml(sampleLoans, {
      filterSummary: "Semua Status",
      printedAtWib: "2026-12-08",
      printedBy: "Drs. H. Mulyadi, M.M.",
      signerRoleLabel: "Kepala Sekolah",
    });
    expect(html).toContain("Estimasi Berjalan");
    expect(html).toContain("Kepala Sekolah");
    expect(html).toMatch(/Rp 3[.,]000/);
  });
});

describe("Kontrol Hak Akses (RBAC) Perpustakaan Digital 11 Peran", () => {
  it("memberikan hak kelola penuh dan unduh PDF kepada SUPERADMIN, ADMIN, dan STAF_PERPUS", () => {
    for (const role of ["SUPERADMIN", "ADMIN", "STAF_PERPUS"] as const) {
      const access = computeModuleAccess([role], false);
      expect(access.canManageLibrary).toBe(true);
      expect(access.canViewLibrary).toBe(true);
      expect(access.canDownloadLibraryEbook).toBe(true);
      expect(canAccessNavHref("/admin/perpustakaan", access)).toBe(true);
    }

    // STAF_PERPUS tidak boleh mengakses modul akademik/sistem admin lainnya
    const perpusAccess = computeModuleAccess(["STAF_PERPUS"], false);
    expect(canAccessNavHref("/admin/siswa", perpusAccess)).toBe(false);
    expect(canAccessNavHref("/admin/akun", perpusAccess)).toBe(false);
    expect(canAccessNavHref("/admin/whatsapp", perpusAccess)).toBe(false);
  });

  it("memisahkan hak unduh PDF KEPALA_SEKOLAH dari mode baca terproteksi STAF_SARPRAS, seluruh GURU, dan SISWA", () => {
    const kepsek = computeModuleAccess(["KEPALA_SEKOLAH"], true);
    expect(kepsek.canManageLibrary).toBe(false);
    expect(kepsek.isExecutiveReadOnly).toBe(true);
    expect(kepsek.canViewLibrary).toBe(true);
    expect(kepsek.canDownloadLibraryEbook).toBe(true);
    expect(canAccessNavHref("/admin/perpustakaan", kepsek)).toBe(true);

    for (const role of [
      "STAF_SARPRAS",
      "GURU",
      "WALI_KELAS",
      "GURU_PIKET",
      "GURU_BK",
      "PEMBINA_EKSKUL",
      "SISWA",
    ] as const) {
      const access = computeModuleAccess([role], false);
      expect(access.canManageLibrary).toBe(false);
      expect(access.canViewLibrary).toBe(true);
      expect(access.canDownloadLibraryEbook).toBe(false);
    }

    expect(
      canAccessNavHref("/admin/perpustakaan", computeModuleAccess(["STAF_SARPRAS"], false))
    ).toBe(true);
    expect(
      canAccessNavHref("/guru/perpustakaan", computeModuleAccess(["GURU"], false))
    ).toBe(true);
    expect(
      canAccessNavHref("/siswa/perpustakaan", computeModuleAccess(["SISWA"], false))
    ).toBe(true);
  });
});
