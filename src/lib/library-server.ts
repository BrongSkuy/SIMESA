import { db } from "@/db";
import {
  libraryBooks,
  libraryLoans,
  librarySettings,
  students,
  teachers,
  type LibraryBook,
  type LibraryLoan,
} from "@/db/schema";
import { user } from "@/db/auth-schema";
import { and, desc, eq, gt, inArray, like, or, sql } from "drizzle-orm";
import { ensureLibraryTables } from "@/lib/library-db";
import {
  DEFAULT_LIBRARY_SETTINGS,
  DEFAULT_SAMPLE_LIBRARY_BOOKS,
  MAX_LOAN_EXTENSIONS,
  addDaysWib,
  calculateLoanFine,
  computeEffectiveLoanStatus,
  validateEbookUrl,
  type LibraryBookDTO,
  type LibraryBookStatus,
  type LibraryBookType,
  type LibraryBorrowerDTO,
  type LibraryBorrowerType,
  type LibraryCategory,
  type LibraryFineStatus,
  type LibraryLoanDTO,
  type LibraryLoanStatus,
  type LibrarySettingsDTO,
  type LibraryStatsDTO,
} from "@/lib/library";
import { getTodayWIB } from "@/lib/utils";
import type { RequestAuthContext } from "@/lib/rbac-server";
import { isValidCode128B } from "@/lib/barcode";
import { storePrivateFile } from "@/lib/file-storage";
import { buildSampleSchoolModulePdf } from "@/lib/sample-ebook-pdf";

let sampleEbookMigrationPromise: Promise<void> | null = null;

export class LibraryServiceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function mapBookToDto(
  row: LibraryBook,
  activeLoanCount = 0
): LibraryBookDTO {
  const hasInternalEbook = Boolean(
    row.jenisBuku !== "Fisik" &&
      row.ebookUrl &&
      row.ebookUrl.startsWith("/api/library/files/library/")
  );
  return {
    id: row.id,
    kodeBuku: row.kodeBuku,
    isbn: row.isbn ?? null,
    judul: row.judul,
    penulis: row.penulis,
    penerbit: row.penerbit ?? null,
    tahunTerbit: row.tahunTerbit ?? null,
    kategori: row.kategori as LibraryCategory,
    jenisBuku: row.jenisBuku as LibraryBookType,
    lokasiRak: row.lokasiRak ?? null,
    stokTotal: row.stokTotal,
    stokTersedia: row.stokTersedia,
    deskripsi: row.deskripsi ?? null,
    coverUrl: row.coverUrl ?? null,
    ebookUrl: row.ebookUrl ?? null,
    hasEbook: hasInternalEbook,
    ebookStorageProvider:
      (row.ebookStorageProvider as LibraryBookDTO["ebookStorageProvider"]) ??
      null,
    ebookFileName: row.ebookFileName ?? null,
    status: row.status as LibraryBookStatus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    activeLoanCount,
  };
}

/**
 * Memastikan koleksi contoh bawaan yang sebelumnya memakai tautan eksternal (`faa.gov` / `openstax.org`)
 * otomatis dimigrasikan ke berkas PDF internal privat sekolah sehingga langsung terbaca di In-App Reader.
 */
export async function ensureSampleInternalEbooksMigrated(): Promise<void> {
  if (!sampleEbookMigrationPromise) {
    sampleEbookMigrationPromise = (async () => {
      await ensureLibraryTables();
      const sampleWithEbook = DEFAULT_SAMPLE_LIBRARY_BOOKS.filter(
        (s) => s.jenisBuku !== "Fisik" && s.sampleChapters && s.ebookFileName
      );
      if (sampleWithEbook.length === 0) return;

      const sampleCodes = sampleWithEbook.map((s) => s.kodeBuku);
      const existingRows = await db
        .select()
        .from(libraryBooks)
        .where(inArray(libraryBooks.kodeBuku, sampleCodes))
        .all();

      const nowIso = new Date().toISOString();
      for (const row of existingRows) {
        const needsMigration =
          !row.ebookUrl ||
          !row.ebookUrl.startsWith("/api/library/files/library/") ||
          row.ebookStorageProvider === "EXTERNAL";
        if (!needsMigration) continue;

        const spec = sampleWithEbook.find((s) => s.kodeBuku === row.kodeBuku);
        if (!spec || !spec.sampleChapters || !spec.ebookFileName) continue;

        const hasBlobToken = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
        const isServerless = Boolean(
          process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
        );

        let nextUrl = `/api/library/files/library/sample-${spec.kodeBuku.toLowerCase()}.pdf`;
        let nextProvider: "BLOB_PRIVATE" | "LOCAL" = "LOCAL";
        let nextFileName = spec.ebookFileName;

        // Di lingkungan lokal atau saat Vercel Blob tersedia, simpan berkas fisiknya juga
        if (hasBlobToken || !isServerless) {
          try {
            const pdfBuffer = buildSampleSchoolModulePdf({
              kodeBuku: spec.kodeBuku,
              judul: spec.judul,
              penulis: spec.penulis,
              penerbit: spec.penerbit,
              tahunTerbit: spec.tahunTerbit,
              kategori: spec.kategori,
              deskripsi: spec.deskripsi,
              chapters: spec.sampleChapters,
            });
            const stored = await storePrivateFile({
              module: "library",
              fileName: spec.ebookFileName,
              buffer: pdfBuffer,
              contentType: "application/pdf",
              apiBasePath: "/api/library/files",
            });
            nextUrl = stored.url;
            nextProvider = stored.storageProvider;
            nextFileName = stored.fileName;
          } catch {
            // Fallback deterministik: endpoint ebook akan merender modul contoh langsung dari memori
          }
        }

        await db
          .update(libraryBooks)
          .set({
            ebookUrl: nextUrl,
            ebookStorageProvider: nextProvider,
            ebookFileName: nextFileName,
            updatedAt: nowIso,
          })
          .where(eq(libraryBooks.id, row.id));
      }
    })().catch((err) => {
      sampleEbookMigrationPromise = null;
      throw err;
    });
  }
  return sampleEbookMigrationPromise;
}

/**
 * Memverifikasi secara real-time bahwa akun pemohon masih aktif (tidak dibanned dan
 * bagi siswa/guru status keanggotaan sekolahnya masih "aktif") sebelum menyalurkan konten E-Book.
 */
export async function assertActiveLibraryReader(
  userId: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const [[authUser], [studentRow], [teacherRow]] = await Promise.all([
    db
      .select({ id: user.id, banned: user.banned, appRole: user.appRole })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1),
    db
      .select({ status: students.status })
      .from(students)
      .where(eq(students.userId, userId))
      .limit(1),
    db
      .select({ status: teachers.status })
      .from(teachers)
      .where(eq(teachers.userId, userId))
      .limit(1),
  ]);

  if (!authUser || authUser.banned) {
    return {
      ok: false,
      reason: "Akun Anda sudah nonaktif sehingga akses E-Book perpustakaan dihentikan",
    };
  }
  if (studentRow && studentRow.status !== "aktif") {
    return {
      ok: false,
      reason:
        "Status keanggotaan siswa Anda tidak aktif (lulus/keluar) sehingga akses E-Book ditutup",
    };
  }
  if (teacherRow && teacherRow.status !== "aktif") {
    return {
      ok: false,
      reason: "Status keanggotaan guru Anda tidak aktif sehingga akses E-Book ditutup",
    };
  }
  return { ok: true };
}

function mapLoanToDto(
  loan: LibraryLoan,
  book: LibraryBook | undefined,
  todayWib: string,
  dendaPerHari: number
): LibraryLoanDTO {
  const baseStatus = loan.status as LibraryLoanStatus;
  const effectiveStatus = computeEffectiveLoanStatus(
    baseStatus,
    loan.tanggalJatuhTempo,
    todayWib
  );

  const isActive = baseStatus === "Dipinjam" || baseStatus === "Terlambat";
  const liveFine = isActive
    ? calculateLoanFine(loan.tanggalJatuhTempo, todayWib, dendaPerHari)
    : {
        hariTerlambat: loan.hariTerlambat,
        dendaNominal: loan.dendaNominal,
        isOverdue: loan.hariTerlambat > 0,
      };

  return {
    id: loan.id,
    kodePeminjaman: loan.kodePeminjaman,
    bookId: loan.bookId,
    bookKode: book?.kodeBuku || "-",
    bookJudul: book?.judul || "Buku Terhapus",
    bookPenulis: book?.penulis || "-",
    bookLokasiRak: book?.lokasiRak || null,
    borrowerUserId: loan.borrowerUserId,
    borrowerName: loan.borrowerName,
    borrowerType: loan.borrowerType as LibraryBorrowerType,
    borrowerIdentity: loan.borrowerIdentity,
    borrowerKelas: loan.borrowerKelas ?? null,
    tanggalPinjam: loan.tanggalPinjam,
    tanggalJatuhTempo: loan.tanggalJatuhTempo,
    tanggalKembali: loan.tanggalKembali ?? null,
    status: baseStatus,
    effectiveStatus,
    hariTerlambat: loan.hariTerlambat,
    dendaNominal: loan.dendaNominal,
    estimasiHariTerlambat: liveFine.hariTerlambat,
    estimasiDenda: liveFine.dendaNominal,
    statusDenda: loan.statusDenda as LibraryFineStatus,
    extendCount: loan.extendCount ?? 0,
    catatan: loan.catatan ?? null,
    processedBy: loan.processedBy,
    processedByUserId: loan.processedByUserId,
    createdAt: loan.createdAt,
    updatedAt: loan.updatedAt,
  };
}

export async function getLibrarySettings(): Promise<LibrarySettingsDTO> {
  await ensureLibraryTables();
  const [row] = await db
    .select()
    .from(librarySettings)
    .where(eq(librarySettings.id, "default"))
    .limit(1);

  if (row) {
    return {
      id: row.id,
      dendaPerHari: row.dendaPerHari,
      lamaPinjamMaksHari: row.lamaPinjamMaksHari,
      maksBukuPerPeminjam: row.maksBukuPerPeminjam,
      dendaBukuHilang: row.dendaBukuHilang,
      updatedBy: row.updatedBy ?? null,
      updatedAt: row.updatedAt,
    };
  }

  return {
    ...DEFAULT_LIBRARY_SETTINGS,
    updatedBy: null,
    updatedAt: new Date().toISOString(),
  };
}

export async function updateLibrarySettings(
  input: {
    dendaPerHari: number;
    lamaPinjamMaksHari: number;
    maksBukuPerPeminjam: number;
    dendaBukuHilang: number;
  },
  updatedBy: string
): Promise<LibrarySettingsDTO> {
  await ensureLibraryTables();
  const nowIso = new Date().toISOString();

  await db
    .insert(librarySettings)
    .values({
      id: "default",
      dendaPerHari: input.dendaPerHari,
      lamaPinjamMaksHari: input.lamaPinjamMaksHari,
      maksBukuPerPeminjam: input.maksBukuPerPeminjam,
      dendaBukuHilang: input.dendaBukuHilang,
      updatedBy,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: librarySettings.id,
      set: {
        dendaPerHari: input.dendaPerHari,
        lamaPinjamMaksHari: input.lamaPinjamMaksHari,
        maksBukuPerPeminjam: input.maksBukuPerPeminjam,
        dendaBukuHilang: input.dendaBukuHilang,
        updatedBy,
        updatedAt: nowIso,
      },
    });

  return getLibrarySettings();
}

export async function listLibraryBooks(filters?: {
  search?: string;
  kategori?: string;
  jenisBuku?: string;
  status?: string;
  kodeBuku?: string;
}): Promise<LibraryBookDTO[]> {
  await ensureSampleInternalEbooksMigrated();
  const conditions = [];

  if (filters?.kodeBuku && filters.kodeBuku.trim() !== "") {
    conditions.push(
      sql`LOWER(${libraryBooks.kodeBuku}) = LOWER(${filters.kodeBuku.trim()})`
    );
  }
  if (filters?.kategori && filters.kategori !== "all") {
    conditions.push(eq(libraryBooks.kategori, filters.kategori as LibraryCategory));
  }
  if (filters?.jenisBuku && filters.jenisBuku !== "all") {
    conditions.push(eq(libraryBooks.jenisBuku, filters.jenisBuku as LibraryBookType));
  }
  if (filters?.status && filters.status !== "all") {
    conditions.push(eq(libraryBooks.status, filters.status as LibraryBookStatus));
  }
  if (filters?.search && filters.search.trim() !== "") {
    const term = `%${filters.search.trim()}%`;
    conditions.push(
      or(
        like(libraryBooks.judul, term),
        like(libraryBooks.penulis, term),
        like(libraryBooks.kodeBuku, term),
        like(libraryBooks.isbn, term)
      )
    );
  }

  const whereClause =
    conditions.length === 0
      ? undefined
      : conditions.length === 1
        ? conditions[0]
        : and(...conditions);

  const [books, activeCounts] = await Promise.all([
    whereClause
      ? db
          .select()
          .from(libraryBooks)
          .where(whereClause)
          .orderBy(desc(libraryBooks.createdAt))
          .all()
      : db
          .select()
          .from(libraryBooks)
          .orderBy(desc(libraryBooks.createdAt))
          .all(),
    db
      .select({
        bookId: libraryLoans.bookId,
        count: sql<number>`COUNT(*)`,
      })
      .from(libraryLoans)
      .where(inArray(libraryLoans.status, ["Dipinjam", "Terlambat"]))
      .groupBy(libraryLoans.bookId)
      .all(),
  ]);

  const countMap = new Map<string, number>();
  for (const row of activeCounts) {
    countMap.set(row.bookId, Number(row.count || 0));
  }

  return books.map((b) => mapBookToDto(b, countMap.get(b.id) || 0));
}

export async function getLibraryBookById(
  id: string
): Promise<LibraryBookDTO | null> {
  await ensureSampleInternalEbooksMigrated();
  const [book] = await db
    .select()
    .from(libraryBooks)
    .where(eq(libraryBooks.id, id))
    .limit(1);
  if (!book) return null;

  const [countRow] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(libraryLoans)
    .where(
      and(
        eq(libraryLoans.bookId, id),
        inArray(libraryLoans.status, ["Dipinjam", "Terlambat"])
      )
    );

  return mapBookToDto(book, Number(countRow?.count || 0));
}

function inferStorageProvider(
  ebookUrl: string | null,
  explicit?: "EXTERNAL" | "BLOB_PRIVATE" | "LOCAL" | null
): "EXTERNAL" | "BLOB_PRIVATE" | "LOCAL" | null {
  if (!ebookUrl) return null;
  if (explicit) return explicit;
  if (ebookUrl.startsWith("/api/library/files/")) {
    return process.env.BLOB_READ_WRITE_TOKEN ? "BLOB_PRIVATE" : "LOCAL";
  }
  return "EXTERNAL";
}

export async function createLibraryBook(input: {
  kodeBuku: string;
  isbn?: string;
  judul: string;
  penulis: string;
  penerbit?: string;
  tahunTerbit?: number | null;
  kategori: LibraryCategory;
  jenisBuku: LibraryBookType;
  lokasiRak?: string;
  stokTotal: number;
  deskripsi?: string;
  coverUrl?: string | null;
  ebookUrl?: string | null;
  ebookStorageProvider?: "EXTERNAL" | "BLOB_PRIVATE" | "LOCAL" | null;
  ebookFileName?: string | null;
  status?: LibraryBookStatus;
}): Promise<LibraryBookDTO> {
  await ensureLibraryTables();
  const normalizedCode = input.kodeBuku.trim().toUpperCase();
  if (!isValidCode128B(normalizedCode)) {
    throw new LibraryServiceError(
      "Kode buku hanya boleh berisi huruf, angka, dan tanda hubung ASCII standar (maksimal 48 karakter)",
      400
    );
  }
  if (
    input.coverUrl &&
    !/^(https?:\/\/|data:image\/(jpeg|jpg|png|webp);base64,|\/(?!\/))/i.test(
      input.coverUrl.trim()
    )
  ) {
    throw new LibraryServiceError("Format tautan gambar sampul tidak valid", 400);
  }

  const existing = await db
    .select({ id: libraryBooks.id })
    .from(libraryBooks)
    .where(sql`LOWER(${libraryBooks.kodeBuku}) = LOWER(${normalizedCode})`)
    .limit(1);
  if (existing.length > 0) {
    throw new LibraryServiceError(
      `Kode buku ${normalizedCode} sudah digunakan`,
      409
    );
  }

  const rawEbookUrl = input.jenisBuku === "Fisik" ? null : input.ebookUrl;
  const urlCheck = validateEbookUrl(rawEbookUrl);
  if (!urlCheck.valid) {
    throw new LibraryServiceError(urlCheck.error || "Tautan E-Book tidak valid", 400);
  }
  if (input.jenisBuku === "E-Book" && !urlCheck.normalized) {
    throw new LibraryServiceError(
      "Koleksi bertipe E-Book wajib menyertakan tautan atau berkas PDF E-Book",
      400
    );
  }

  const stokTotal =
    input.jenisBuku === "E-Book" ? Math.max(1, input.stokTotal || 1) : input.stokTotal;
  const nowIso = new Date().toISOString();

  const [inserted] = await db
    .insert(libraryBooks)
    .values({
      kodeBuku: normalizedCode,
      isbn: input.isbn?.trim() || null,
      judul: input.judul.trim(),
      penulis: input.penulis.trim(),
      penerbit: input.penerbit?.trim() || null,
      tahunTerbit: input.tahunTerbit ?? null,
      kategori: input.kategori,
      jenisBuku: input.jenisBuku,
      lokasiRak: input.lokasiRak?.trim() || null,
      stokTotal,
      stokTersedia: stokTotal,
      deskripsi: input.deskripsi?.trim() || null,
      coverUrl: input.coverUrl || null,
      ebookUrl: urlCheck.normalized,
      ebookStorageProvider: inferStorageProvider(
        urlCheck.normalized,
        input.ebookStorageProvider
      ),
      ebookFileName: urlCheck.normalized ? input.ebookFileName?.trim() || null : null,
      status: input.status || "Tersedia",
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .returning();

  return mapBookToDto(inserted, 0);
}

export async function updateLibraryBook(
  id: string,
  input: {
    kodeBuku?: string;
    isbn?: string | null;
    judul?: string;
    penulis?: string;
    penerbit?: string | null;
    tahunTerbit?: number | null;
    kategori?: LibraryCategory;
    jenisBuku?: LibraryBookType;
    lokasiRak?: string | null;
    stokTotal?: number;
    deskripsi?: string | null;
    coverUrl?: string | null;
    ebookUrl?: string | null;
    ebookStorageProvider?: "EXTERNAL" | "BLOB_PRIVATE" | "LOCAL" | null;
    ebookFileName?: string | null;
    status?: LibraryBookStatus;
  }
): Promise<LibraryBookDTO> {
  await ensureLibraryTables();

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(libraryBooks)
      .where(eq(libraryBooks.id, id))
      .limit(1);
    if (!existing) {
      throw new LibraryServiceError("Buku tidak ditemukan", 404);
    }

    if (input.kodeBuku) {
      const normalizedCode = input.kodeBuku.trim().toUpperCase();
      if (!isValidCode128B(normalizedCode)) {
        throw new LibraryServiceError(
          "Kode buku hanya boleh berisi huruf, angka, dan tanda hubung ASCII standar (maksimal 48 karakter)",
          400
        );
      }
      const dup = await tx
        .select({ id: libraryBooks.id })
        .from(libraryBooks)
        .where(sql`LOWER(${libraryBooks.kodeBuku}) = LOWER(${normalizedCode})`)
        .all();
      if (dup.some((row) => row.id !== id)) {
        throw new LibraryServiceError(
          `Kode buku ${normalizedCode} sudah dipakai buku lain`,
          409
        );
      }
    }

    const [activeRow] = await tx
      .select({ count: sql<number>`COUNT(*)` })
      .from(libraryLoans)
      .where(
        and(
          eq(libraryLoans.bookId, id),
          inArray(libraryLoans.status, ["Dipinjam", "Terlambat"])
        )
      );
    const activeCount = Number(activeRow?.count || 0);

    const nextJenis = (input.jenisBuku ?? existing.jenisBuku) as LibraryBookType;
    if (nextJenis === "E-Book" && activeCount > 0) {
      throw new LibraryServiceError(
        `Jenis buku tidak dapat diubah menjadi khusus E-Book selama masih ada ${activeCount} eksemplar yang sedang dipinjam`,
        409
      );
    }
    if (
      input.coverUrl &&
      !/^(https?:\/\/|data:image\/(jpeg|jpg|png|webp);base64,|\/(?!\/))/i.test(
        input.coverUrl.trim()
      )
    ) {
      throw new LibraryServiceError("Format tautan gambar sampul tidak valid", 400);
    }
    const nextEbookUrlRaw =
      nextJenis === "Fisik"
        ? null
        : input.ebookUrl !== undefined
          ? input.ebookUrl
          : existing.ebookUrl;
    const urlCheck = validateEbookUrl(nextEbookUrlRaw);
    if (!urlCheck.valid) {
      throw new LibraryServiceError(
        urlCheck.error || "Tautan E-Book tidak valid",
        400
      );
    }
    if (nextJenis === "E-Book" && !urlCheck.normalized) {
      throw new LibraryServiceError(
        "Koleksi bertipe E-Book wajib menyertakan tautan atau berkas PDF E-Book",
        400
      );
    }

    let nextStokTotal = existing.stokTotal;
    let nextStokTersedia = existing.stokTersedia;

    if (nextJenis === "E-Book") {
      const requested = input.stokTotal ?? existing.stokTotal;
      nextStokTotal = Math.max(1, requested || 1);
      nextStokTersedia = nextStokTotal;
    } else if (input.stokTotal !== undefined) {
      if (input.stokTotal < activeCount) {
        throw new LibraryServiceError(
          `Stok total (${input.stokTotal}) tidak boleh kurang dari jumlah buku yang sedang dipinjam (${activeCount} eksemplar)`,
          409
        );
      }
      nextStokTotal = input.stokTotal;
      nextStokTersedia = Math.max(0, input.stokTotal - activeCount);
    }

    const nowIso = new Date().toISOString();
    const [row] = await tx
      .update(libraryBooks)
      .set({
        kodeBuku: input.kodeBuku
          ? input.kodeBuku.trim().toUpperCase()
          : existing.kodeBuku,
        isbn: input.isbn !== undefined ? input.isbn?.trim() || null : existing.isbn,
        judul: input.judul ? input.judul.trim() : existing.judul,
        penulis: input.penulis ? input.penulis.trim() : existing.penulis,
        penerbit:
          input.penerbit !== undefined
            ? input.penerbit?.trim() || null
            : existing.penerbit,
        tahunTerbit:
          input.tahunTerbit !== undefined
            ? input.tahunTerbit
            : existing.tahunTerbit,
        kategori: input.kategori ?? existing.kategori,
        jenisBuku: nextJenis,
        lokasiRak:
          input.lokasiRak !== undefined
            ? input.lokasiRak?.trim() || null
            : existing.lokasiRak,
        stokTotal: nextStokTotal,
        stokTersedia: nextStokTersedia,
        deskripsi:
          input.deskripsi !== undefined
            ? input.deskripsi?.trim() || null
            : existing.deskripsi,
        coverUrl: input.coverUrl !== undefined ? input.coverUrl : existing.coverUrl,
        ebookUrl: urlCheck.normalized,
        ebookStorageProvider: inferStorageProvider(
          urlCheck.normalized,
          input.ebookStorageProvider !== undefined
            ? input.ebookStorageProvider
            : (existing.ebookStorageProvider as LibraryBookDTO["ebookStorageProvider"])
        ),
        ebookFileName: urlCheck.normalized
          ? input.ebookFileName !== undefined
            ? input.ebookFileName?.trim() || null
            : existing.ebookFileName
          : null,
        status: input.status ?? existing.status,
        updatedAt: nowIso,
      })
      .where(eq(libraryBooks.id, id))
      .returning();

    return mapBookToDto(row, activeCount);
  });

  return updated;
}

export async function deleteLibraryBook(id: string): Promise<LibraryBookDTO> {
  await ensureLibraryTables();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(libraryBooks)
      .where(eq(libraryBooks.id, id))
      .limit(1);
    if (!existing) {
      throw new LibraryServiceError("Buku tidak ditemukan", 404);
    }

    const [activeRow] = await tx
      .select({ count: sql<number>`COUNT(*)` })
      .from(libraryLoans)
      .where(
        and(
          eq(libraryLoans.bookId, id),
          inArray(libraryLoans.status, ["Dipinjam", "Terlambat"])
        )
      );
    const activeCount = Number(activeRow?.count || 0);
    if (activeCount > 0) {
      throw new LibraryServiceError(
        `Buku tidak dapat dihapus karena masih ada ${activeCount} eksemplar yang sedang dipinjam`,
        409
      );
    }

    const [unpaidRow] = await tx
      .select({ count: sql<number>`COUNT(*)` })
      .from(libraryLoans)
      .where(
        and(
          eq(libraryLoans.bookId, id),
          eq(libraryLoans.statusDenda, "Belum Lunas")
        )
      );
    const unpaidCount = Number(unpaidRow?.count || 0);
    if (unpaidCount > 0) {
      throw new LibraryServiceError(
        `Buku tidak dapat dihapus karena masih memiliki ${unpaidCount} tagihan denda belum lunas. Selesaikan denda terlebih dahulu atau ubah status menjadi "Tidak Aktif".`,
        409
      );
    }

    const [historyRow] = await tx
      .select({ count: sql<number>`COUNT(*)` })
      .from(libraryLoans)
      .where(eq(libraryLoans.bookId, id));
    const historyCount = Number(historyRow?.count || 0);
    if (historyCount > 0) {
      throw new LibraryServiceError(
        `Buku ini memiliki ${historyCount} arsip riwayat sirkulasi sehingga tidak dapat dihapus permanen demi integritas audit. Ubah status buku menjadi "Tidak Aktif" untuk mengarsipkannya.`,
        409
      );
    }

    const [deleted] = await tx
      .delete(libraryBooks)
      .where(eq(libraryBooks.id, id))
      .returning();

    return mapBookToDto(deleted, 0);
  });
}

export async function listLibraryLoans(filters?: {
  borrowerUserId?: string;
  status?: string;
  statusDenda?: string;
  search?: string;
  activeOnly?: boolean;
}): Promise<LibraryLoanDTO[]> {
  await ensureLibraryTables();
  const settings = await getLibrarySettings();

  const conditions = [];
  if (filters?.borrowerUserId) {
    conditions.push(eq(libraryLoans.borrowerUserId, filters.borrowerUserId));
  }
  if (filters?.activeOnly) {
    conditions.push(inArray(libraryLoans.status, ["Dipinjam", "Terlambat"]));
  }
  if (filters?.statusDenda && filters.statusDenda !== "all") {
    conditions.push(
      eq(libraryLoans.statusDenda, filters.statusDenda as LibraryFineStatus)
    );
  }

  const whereClause =
    conditions.length === 0
      ? undefined
      : conditions.length === 1
        ? conditions[0]
        : and(...conditions);

  const baseQuery = db
    .select({
      loan: libraryLoans,
      book: libraryBooks,
    })
    .from(libraryLoans)
    .leftJoin(libraryBooks, eq(libraryLoans.bookId, libraryBooks.id));

  const joinedRows = whereClause
    ? await baseQuery
        .where(whereClause)
        .orderBy(desc(libraryLoans.createdAt))
        .all()
    : await baseQuery.orderBy(desc(libraryLoans.createdAt)).all();

  const todayWib = getTodayWIB();
  const mapped = joinedRows.map((row) =>
    mapLoanToDto(
      row.loan,
      row.book ?? undefined,
      todayWib,
      settings.dendaPerHari
    )
  );

  const searchQ = filters?.search?.trim().toLowerCase() || "";
  return mapped.filter((item) => {
    if (
      filters?.status &&
      filters.status !== "all" &&
      item.effectiveStatus !== filters.status
    ) {
      return false;
    }
    if (!searchQ) return true;
    return (
      item.kodePeminjaman.toLowerCase().includes(searchQ) ||
      item.bookJudul.toLowerCase().includes(searchQ) ||
      item.bookKode.toLowerCase().includes(searchQ) ||
      item.borrowerName.toLowerCase().includes(searchQ) ||
      item.borrowerIdentity.toLowerCase().includes(searchQ) ||
      (item.borrowerKelas || "").toLowerCase().includes(searchQ)
    );
  });
}

async function resolveBorrowerRecord(borrowerUserId: string): Promise<{
  userId: string;
  nama: string;
  tipe: LibraryBorrowerType;
  identitas: string;
  kelas: string | null;
}> {
  const [[authUser], [student], [teacher]] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        banned: user.banned,
      })
      .from(user)
      .where(eq(user.id, borrowerUserId))
      .limit(1),
    db
      .select({
        userId: students.userId,
        namaLengkap: students.namaLengkap,
        nis: students.nis,
        kelas: students.kelas,
        status: students.status,
      })
      .from(students)
      .where(eq(students.userId, borrowerUserId))
      .limit(1),
    db
      .select({
        userId: teachers.userId,
        namaLengkap: teachers.namaLengkap,
        nip: teachers.nip,
        status: teachers.status,
      })
      .from(teachers)
      .where(eq(teachers.userId, borrowerUserId))
      .limit(1),
  ]);

  if (!authUser) {
    throw new LibraryServiceError("Data akun peminjam tidak ditemukan", 404);
  }
  if (authUser.banned) {
    throw new LibraryServiceError(
      "Akun peminjam sedang dinonaktifkan dan tidak dapat meminjam buku",
      403
    );
  }

  if (student) {
    if (student.status !== "aktif") {
      throw new LibraryServiceError(
        "Akun siswa tersebut sedang tidak aktif",
        400
      );
    }
    return {
      userId: student.userId,
      nama: student.namaLengkap,
      tipe: "SISWA",
      identitas: student.nis,
      kelas: student.kelas,
    };
  }

  if (teacher) {
    if (teacher.status !== "aktif") {
      throw new LibraryServiceError(
        "Akun guru tersebut sedang tidak aktif",
        400
      );
    }
    return {
      userId: teacher.userId,
      nama: teacher.namaLengkap,
      tipe: "GURU",
      identitas: teacher.nip,
      kelas: null,
    };
  }

  return {
    userId: authUser.id,
    nama: authUser.name,
    tipe: "STAF",
    identitas: authUser.username || authUser.id.slice(0, 8),
    kelas: null,
  };
}

export async function createLibraryLoan(
  input: {
    bookId: string;
    borrowerUserId: string;
    lamaPinjamHari?: number;
    catatan?: string;
  },
  actor: { userId: string; name: string }
): Promise<LibraryLoanDTO> {
  await ensureLibraryTables();
  const [settings, borrower] = await Promise.all([
    getLibrarySettings(),
    resolveBorrowerRecord(input.borrowerUserId),
  ]);

  const todayWib = getTodayWIB();
  const requestedDays = input.lamaPinjamHari;
  if (
    requestedDays !== undefined &&
    requestedDays > settings.lamaPinjamMaksHari
  ) {
    throw new LibraryServiceError(
      `Lama peminjaman (${requestedDays} hari) melebihi batas maksimal sekolah (${settings.lamaPinjamMaksHari} hari)`,
      400
    );
  }
  const durationDays =
    requestedDays && requestedDays >= 1
      ? requestedDays
      : settings.lamaPinjamMaksHari;
  const dueDate = addDaysWib(todayWib, durationDays);
  const nowIso = new Date().toISOString();

  const created = await db.transaction(async (tx) => {
    const [book] = await tx
      .select()
      .from(libraryBooks)
      .where(eq(libraryBooks.id, input.bookId))
      .limit(1);
    if (!book) {
      throw new LibraryServiceError("Buku tidak ditemukan", 404);
    }
    if (book.status !== "Tersedia") {
      throw new LibraryServiceError(
        "Buku berstatus tidak aktif dan belum dapat dipinjam",
        409
      );
    }
    if (book.jenisBuku === "E-Book") {
      throw new LibraryServiceError(
        "Koleksi khusus E-Book dapat langsung dibaca tanpa transaksi peminjaman fisik",
        400
      );
    }

    const borrowerLoans = await tx
      .select({
        id: libraryLoans.id,
        bookId: libraryLoans.bookId,
        status: libraryLoans.status,
        tanggalJatuhTempo: libraryLoans.tanggalJatuhTempo,
        statusDenda: libraryLoans.statusDenda,
      })
      .from(libraryLoans)
      .where(
        and(
          eq(libraryLoans.borrowerUserId, borrower.userId),
          or(
            inArray(libraryLoans.status, ["Dipinjam", "Terlambat"]),
            eq(libraryLoans.statusDenda, "Belum Lunas")
          )
        )
      )
      .all();

    const unpaidFines = borrowerLoans.filter(
      (l) => l.statusDenda === "Belum Lunas"
    );
    if (unpaidFines.length > 0) {
      throw new LibraryServiceError(
        `${borrower.nama} masih memiliki ${unpaidFines.length} tagihan denda belum lunas. Lunasi atau bebaskan denda terlebih dahulu sebelum meminjam buku baru.`,
        409
      );
    }

    const activeUserLoans = borrowerLoans.filter(
      (l) => l.status === "Dipinjam" || l.status === "Terlambat"
    );
    const overdueUserLoans = activeUserLoans.filter(
      (l) =>
        computeEffectiveLoanStatus(
          l.status as LibraryLoanStatus,
          l.tanggalJatuhTempo,
          todayWib
        ) === "Terlambat"
    );
    if (overdueUserLoans.length > 0) {
      throw new LibraryServiceError(
        `${borrower.nama} masih memiliki ${overdueUserLoans.length} buku yang terlambat dikembalikan. Proses pengembalian terlebih dahulu sebelum meminjam buku baru.`,
        409
      );
    }

    if (activeUserLoans.some((l) => l.bookId === book.id)) {
      throw new LibraryServiceError(
        `${borrower.nama} masih meminjam buku "${book.judul}" yang belum dikembalikan`,
        409
      );
    }

    if (activeUserLoans.length >= settings.maksBukuPerPeminjam) {
      throw new LibraryServiceError(
        `${borrower.nama} telah mencapai batas maksimal ${settings.maksBukuPerPeminjam} buku aktif`,
        409
      );
    }

    const decremented = await tx
      .update(libraryBooks)
      .set({
        stokTersedia: sql`${libraryBooks.stokTersedia} - 1`,
        updatedAt: nowIso,
      })
      .where(and(eq(libraryBooks.id, book.id), gt(libraryBooks.stokTersedia, 0)))
      .returning();

    if (decremented.length === 0) {
      throw new LibraryServiceError(
        "Stok buku tersedia sedang habis dipinjam",
        409
      );
    }

    const codeSuffix = crypto.randomUUID().slice(0, 5).toUpperCase();
    const kodePeminjaman = `PJM-${todayWib.replace(/-/g, "")}-${codeSuffix}`;

    const [inserted] = await tx
      .insert(libraryLoans)
      .values({
        kodePeminjaman,
        bookId: book.id,
        borrowerUserId: borrower.userId,
        borrowerName: borrower.nama,
        borrowerType: borrower.tipe,
        borrowerIdentity: borrower.identitas,
        borrowerKelas: borrower.kelas,
        tanggalPinjam: todayWib,
        tanggalJatuhTempo: dueDate,
        status: "Dipinjam",
        hariTerlambat: 0,
        dendaNominal: 0,
        statusDenda: "Tidak Ada",
        catatan: input.catatan?.trim() || null,
        processedBy: actor.name,
        processedByUserId: actor.userId,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();

    return { loan: inserted, book: decremented[0] };
  });

  return mapLoanToDto(
    created.loan,
    created.book,
    todayWib,
    settings.dendaPerHari
  );
}

export async function processLibraryLoanAction(
  id: string,
  input: {
    action: "return" | "extend" | "mark_lost" | "pay_fine" | "waive_fine";
    extraDays?: number;
    catatan?: string;
  },
  actor: { userId: string; name: string }
): Promise<LibraryLoanDTO> {
  await ensureLibraryTables();
  const settings = await getLibrarySettings();
  const todayWib = getTodayWIB();
  const nowIso = new Date().toISOString();

  const updated = await db.transaction(async (tx) => {
    const [loan] = await tx
      .select()
      .from(libraryLoans)
      .where(eq(libraryLoans.id, id))
      .limit(1);
    if (!loan) {
      throw new LibraryServiceError("Data peminjaman tidak ditemukan", 404);
    }

    const [book] = await tx
      .select()
      .from(libraryBooks)
      .where(eq(libraryBooks.id, loan.bookId))
      .limit(1);

    const isActive = loan.status === "Dipinjam" || loan.status === "Terlambat";

    if (input.action === "return") {
      if (!isActive) {
        throw new LibraryServiceError(
          "Hanya peminjaman aktif yang dapat diproses pengembaliannya",
          409
        );
      }
      const fine = calculateLoanFine(
        loan.tanggalJatuhTempo,
        todayWib,
        settings.dendaPerHari
      );
      if (book) {
        await tx
          .update(libraryBooks)
          .set({
            stokTersedia: sql`MIN(${libraryBooks.stokTotal}, ${libraryBooks.stokTersedia} + 1)`,
            updatedAt: nowIso,
          })
          .where(eq(libraryBooks.id, book.id));
      }
      const [row] = await tx
        .update(libraryLoans)
        .set({
          status: "Dikembalikan",
          tanggalKembali: todayWib,
          hariTerlambat: fine.hariTerlambat,
          dendaNominal: fine.dendaNominal,
          statusDenda: fine.dendaNominal > 0 ? "Belum Lunas" : "Tidak Ada",
          catatan: input.catatan?.trim() || loan.catatan,
          processedBy: actor.name,
          processedByUserId: actor.userId,
          updatedAt: nowIso,
        })
        .where(eq(libraryLoans.id, id))
        .returning();
      return { loan: row, book };
    }

    if (input.action === "extend") {
      if (!isActive) {
        throw new LibraryServiceError(
          "Hanya peminjaman aktif yang dapat diperpanjang",
          409
        );
      }
      if (todayWib > loan.tanggalJatuhTempo) {
        throw new LibraryServiceError(
          "Peminjaman yang sudah melewati jatuh tempo tidak dapat diperpanjang. Proses pengembalian dan selesaikan denda terlebih dahulu.",
          409
        );
      }
      const currentExtends = loan.extendCount ?? 0;
      if (currentExtends >= MAX_LOAN_EXTENSIONS) {
        throw new LibraryServiceError(
          `Peminjaman ini sudah mencapai batas maksimal ${MAX_LOAN_EXTENSIONS} kali perpanjangan`,
          409
        );
      }
      const requestedExtra = input.extraDays;
      if (
        requestedExtra !== undefined &&
        requestedExtra > settings.lamaPinjamMaksHari
      ) {
        throw new LibraryServiceError(
          `Durasi perpanjangan (${requestedExtra} hari) melebihi batas maksimal sekolah (${settings.lamaPinjamMaksHari} hari)`,
          400
        );
      }
      const addDays = Math.max(
        1,
        requestedExtra ?? settings.lamaPinjamMaksHari
      );
      const nextDueDate = addDaysWib(loan.tanggalJatuhTempo, addDays);

      const [row] = await tx
        .update(libraryLoans)
        .set({
          tanggalJatuhTempo: nextDueDate,
          status: "Dipinjam",
          extendCount: currentExtends + 1,
          catatan: input.catatan?.trim() || loan.catatan,
          processedBy: actor.name,
          processedByUserId: actor.userId,
          updatedAt: nowIso,
        })
        .where(eq(libraryLoans.id, id))
        .returning();
      return { loan: row, book };
    }

    if (input.action === "mark_lost") {
      if (!isActive) {
        throw new LibraryServiceError(
          "Peminjaman sudah ditutup dan tidak dapat ditandai hilang",
          409
        );
      }
      const fine = calculateLoanFine(
        loan.tanggalJatuhTempo,
        todayWib,
        settings.dendaPerHari
      );
      const lostFine = Math.max(settings.dendaBukuHilang, fine.dendaNominal);

      if (book) {
        const nextTotal = Math.max(0, book.stokTotal - 1);
        await tx
          .update(libraryBooks)
          .set({
            stokTotal: nextTotal,
            stokTersedia: Math.min(nextTotal, book.stokTersedia),
            updatedAt: nowIso,
          })
          .where(eq(libraryBooks.id, book.id));
      }

      const [row] = await tx
        .update(libraryLoans)
        .set({
          status: "Hilang",
          tanggalKembali: todayWib,
          hariTerlambat: fine.hariTerlambat,
          dendaNominal: lostFine,
          statusDenda: lostFine > 0 ? "Belum Lunas" : "Tidak Ada",
          catatan: input.catatan?.trim() || loan.catatan || "Buku dilaporkan hilang",
          processedBy: actor.name,
          processedByUserId: actor.userId,
          updatedAt: nowIso,
        })
        .where(eq(libraryLoans.id, id))
        .returning();
      return { loan: row, book };
    }

    if (input.action === "pay_fine" || input.action === "waive_fine") {
      if (loan.statusDenda !== "Belum Lunas") {
        throw new LibraryServiceError(
          "Tidak ada tagihan denda belum lunas pada transaksi ini",
          409
        );
      }
      const nextFineStatus: LibraryFineStatus =
        input.action === "pay_fine" ? "Lunas" : "Dibebaskan";
      const [row] = await tx
        .update(libraryLoans)
        .set({
          statusDenda: nextFineStatus,
          catatan: input.catatan?.trim() || loan.catatan,
          processedBy: actor.name,
          processedByUserId: actor.userId,
          updatedAt: nowIso,
        })
        .where(eq(libraryLoans.id, id))
        .returning();
      return { loan: row, book };
    }

    throw new LibraryServiceError("Aksi peminjaman tidak dikenali", 400);
  });

  return mapLoanToDto(
    updated.loan,
    updated.book,
    todayWib,
    settings.dendaPerHari
  );
}

export async function deleteLibraryLoan(id: string): Promise<LibraryLoan> {
  await ensureLibraryTables();
  const [loan] = await db
    .select()
    .from(libraryLoans)
    .where(eq(libraryLoans.id, id))
    .limit(1);
  if (!loan) {
    throw new LibraryServiceError("Riwayat peminjaman tidak ditemukan", 404);
  }
  if (loan.status === "Dipinjam" || loan.status === "Terlambat") {
    throw new LibraryServiceError(
      "Peminjaman yang masih aktif tidak dapat dihapus. Proses pengembalian terlebih dahulu.",
      409
    );
  }
  if (loan.statusDenda === "Belum Lunas") {
    throw new LibraryServiceError(
      "Riwayat dengan tagihan denda belum lunas tidak dapat dihapus. Lunasi atau bebaskan denda terlebih dahulu.",
      409
    );
  }

  const [deleted] = await db
    .delete(libraryLoans)
    .where(eq(libraryLoans.id, id))
    .returning();
  return deleted;
}

export async function listLibraryBorrowers(
  search?: string
): Promise<LibraryBorrowerDTO[]> {
  await ensureLibraryTables();
  const [activeStudents, activeTeachers, allUsers, relevantLoans] =
    await Promise.all([
      db
        .select({
          userId: students.userId,
          namaLengkap: students.namaLengkap,
          nis: students.nis,
          kelas: students.kelas,
        })
        .from(students)
        .where(eq(students.status, "aktif"))
        .all(),
      db
        .select({
          userId: teachers.userId,
          namaLengkap: teachers.namaLengkap,
          nip: teachers.nip,
        })
        .from(teachers)
        .where(eq(teachers.status, "aktif"))
        .all(),
      db
        .select({
          id: user.id,
          name: user.name,
          username: user.username,
          appRole: user.appRole,
          banned: user.banned,
        })
        .from(user)
        .all(),
      db
        .select({
          borrowerUserId: libraryLoans.borrowerUserId,
          status: libraryLoans.status,
          tanggalJatuhTempo: libraryLoans.tanggalJatuhTempo,
          statusDenda: libraryLoans.statusDenda,
          dendaNominal: libraryLoans.dendaNominal,
        })
        .from(libraryLoans)
        .where(
          or(
            inArray(libraryLoans.status, ["Dipinjam", "Terlambat"]),
            eq(libraryLoans.statusDenda, "Belum Lunas")
          )
        )
        .all(),
    ]);

  const todayWib = getTodayWIB();
  const activeUserIds = new Set<string>();
  for (const u of allUsers) {
    if (!u.banned) activeUserIds.add(u.id);
  }

  const activeLoanMap = new Map<string, number>();
  const overdueLoanMap = new Map<string, number>();
  const unpaidFineMap = new Map<string, number>();

  for (const row of relevantLoans) {
    const isActive = row.status === "Dipinjam" || row.status === "Terlambat";
    if (isActive) {
      activeLoanMap.set(
        row.borrowerUserId,
        (activeLoanMap.get(row.borrowerUserId) || 0) + 1
      );
      if (
        computeEffectiveLoanStatus(
          row.status as LibraryLoanStatus,
          row.tanggalJatuhTempo,
          todayWib
        ) === "Terlambat"
      ) {
        overdueLoanMap.set(
          row.borrowerUserId,
          (overdueLoanMap.get(row.borrowerUserId) || 0) + 1
        );
      }
    }
    if (row.statusDenda === "Belum Lunas") {
      unpaidFineMap.set(
        row.borrowerUserId,
        (unpaidFineMap.get(row.borrowerUserId) || 0) + (row.dendaNominal || 0)
      );
    }
  }

  const seenUserIds = new Set<string>();
  const borrowers: LibraryBorrowerDTO[] = [];

  for (const s of activeStudents) {
    if (!activeUserIds.has(s.userId)) continue;
    seenUserIds.add(s.userId);
    borrowers.push({
      userId: s.userId,
      nama: s.namaLengkap,
      tipe: "SISWA",
      identitas: s.nis,
      kelas: s.kelas,
      activeLoanCount: activeLoanMap.get(s.userId) || 0,
      overdueLoanCount: overdueLoanMap.get(s.userId) || 0,
      unpaidFineTotal: unpaidFineMap.get(s.userId) || 0,
    });
  }

  for (const t of activeTeachers) {
    if (!activeUserIds.has(t.userId)) continue;
    seenUserIds.add(t.userId);
    borrowers.push({
      userId: t.userId,
      nama: t.namaLengkap,
      tipe: "GURU",
      identitas: t.nip,
      kelas: null,
      activeLoanCount: activeLoanMap.get(t.userId) || 0,
      overdueLoanCount: overdueLoanMap.get(t.userId) || 0,
      unpaidFineTotal: unpaidFineMap.get(t.userId) || 0,
    });
  }

  for (const u of allUsers) {
    if (seenUserIds.has(u.id) || u.banned) continue;
    const roleUpper = String(u.appRole || "").toUpperCase();
    if (roleUpper === "SISWA") continue;
    borrowers.push({
      userId: u.id,
      nama: u.name,
      tipe: "STAF",
      identitas: u.username || u.id.slice(0, 8),
      kelas: null,
      activeLoanCount: activeLoanMap.get(u.id) || 0,
      overdueLoanCount: overdueLoanMap.get(u.id) || 0,
      unpaidFineTotal: unpaidFineMap.get(u.id) || 0,
    });
  }

  const q = search?.trim().toLowerCase() || "";
  const filtered = q
    ? borrowers.filter(
        (b) =>
          b.nama.toLowerCase().includes(q) ||
          b.identitas.toLowerCase().includes(q) ||
          (b.kelas || "").toLowerCase().includes(q)
      )
    : borrowers;

  return filtered.sort((a, b) => a.nama.localeCompare(b.nama, "id"));
}

export async function getLibraryStats(
  authCtx: RequestAuthContext
): Promise<LibraryStatsDTO> {
  await ensureLibraryTables();
  const isSchoolScope =
    authCtx.access.canManageLibrary || authCtx.access.isExecutiveReadOnly;

  const [books, loans, settings] = await Promise.all([
    db.select().from(libraryBooks).all(),
    isSchoolScope
      ? db.select().from(libraryLoans).all()
      : db
          .select()
          .from(libraryLoans)
          .where(eq(libraryLoans.borrowerUserId, authCtx.userId))
          .all(),
    getLibrarySettings(),
  ]);

  const todayWib = getTodayWIB();
  const activeBooks = books.filter((b) => b.status === "Tersedia");
  const totalJudul = activeBooks.length;
  const totalEksemplar = activeBooks
    .filter((b) => b.jenisBuku !== "E-Book")
    .reduce((acc, b) => acc + b.stokTotal, 0);
  const eksemplarTersedia = activeBooks
    .filter((b) => b.jenisBuku !== "E-Book")
    .reduce((acc, b) => acc + b.stokTersedia, 0);
  const totalEbook = activeBooks.filter(
    (b) => b.jenisBuku === "E-Book" || b.jenisBuku === "Keduanya"
  ).length;

  let sedangDipinjam = 0;
  let terlambatAktif = 0;
  let totalDendaFinalBelumLunas = 0;
  let totalEstimasiDendaAktif = 0;
  let jumlahDendaBelumLunas = 0;
  let myActiveLoans = 0;
  let myOverdueLoans = 0;
  let myUnpaidFine = 0;

  for (const loan of loans) {
    const effective = computeEffectiveLoanStatus(
      loan.status as LibraryLoanStatus,
      loan.tanggalJatuhTempo,
      todayWib
    );
    const isActive = loan.status === "Dipinjam" || loan.status === "Terlambat";
    if (isActive) {
      sedangDipinjam++;
      if (effective === "Terlambat") {
        terlambatAktif++;
        if (loan.statusDenda !== "Belum Lunas") {
          const est = calculateLoanFine(
            loan.tanggalJatuhTempo,
            todayWib,
            settings.dendaPerHari
          );
          totalEstimasiDendaAktif += est.dendaNominal;
        }
      }
    }
    if (loan.statusDenda === "Belum Lunas") {
      jumlahDendaBelumLunas++;
      totalDendaFinalBelumLunas += loan.dendaNominal;
    }

    if (loan.borrowerUserId === authCtx.userId) {
      if (isActive) {
        myActiveLoans++;
        if (effective === "Terlambat") {
          myOverdueLoans++;
          if (loan.statusDenda !== "Belum Lunas") {
            const est = calculateLoanFine(
              loan.tanggalJatuhTempo,
              todayWib,
              settings.dendaPerHari
            );
            myUnpaidFine += est.dendaNominal;
          }
        }
      }
      if (loan.statusDenda === "Belum Lunas") {
        myUnpaidFine += loan.dendaNominal;
      }
    }
  }

  return {
    scope: isSchoolScope ? "school" : "personal",
    totalJudul,
    totalEksemplar,
    eksemplarTersedia,
    totalEbook,
    sedangDipinjam,
    terlambatAktif,
    totalDendaBelumLunas: totalDendaFinalBelumLunas + totalEstimasiDendaAktif,
    totalDendaFinalBelumLunas,
    totalEstimasiDendaAktif,
    jumlahDendaBelumLunas,
    myActiveLoans,
    myOverdueLoans,
    myUnpaidFine,
  };
}

/**
 * Mengisi katalog contoh awal (8 buku tema SMK Penerbangan Dirgantara) secara idempoten dalam transaksi.
 * Tidak menyisipkan transaksi pinjaman fiktif pada akun siswa nyata.
 */
export async function seedDefaultLibraryCatalog(): Promise<{
  insertedBooks: number;
  insertedLoans: number;
  totalBooks: number;
}> {
  await ensureLibraryTables();
  const nowIso = new Date().toISOString();

  const existingSampleRows = await db
    .select({ kodeBuku: libraryBooks.kodeBuku })
    .from(libraryBooks)
    .where(
      inArray(
        libraryBooks.kodeBuku,
        DEFAULT_SAMPLE_LIBRARY_BOOKS.map((s) => s.kodeBuku)
      )
    )
    .all();
  const existingCodeSet = new Set(existingSampleRows.map((r) => r.kodeBuku));

  // Siapkan berkas PDF contoh internal hanya untuk koleksi contoh yang belum ada di DB
  const preparedSamples: Array<{
    sample: (typeof DEFAULT_SAMPLE_LIBRARY_BOOKS)[number];
    ebookUrl: string | null;
    ebookStorageProvider: "BLOB_PRIVATE" | "LOCAL" | null;
    ebookFileName: string | null;
  }> = [];

  const hasBlobToken = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
  const isServerless = Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
  );

  for (const sample of DEFAULT_SAMPLE_LIBRARY_BOOKS) {
    if (existingCodeSet.has(sample.kodeBuku)) continue;
    if (sample.jenisBuku !== "Fisik" && sample.sampleChapters && sample.ebookFileName) {
      let ebookUrl = `/api/library/files/library/sample-${sample.kodeBuku.toLowerCase()}.pdf`;
      let ebookStorageProvider: "BLOB_PRIVATE" | "LOCAL" = "LOCAL";
      let ebookFileName = sample.ebookFileName;

      if (hasBlobToken || !isServerless) {
        try {
          const pdfBuffer = buildSampleSchoolModulePdf({
            kodeBuku: sample.kodeBuku,
            judul: sample.judul,
            penulis: sample.penulis,
            penerbit: sample.penerbit,
            tahunTerbit: sample.tahunTerbit,
            kategori: sample.kategori,
            deskripsi: sample.deskripsi,
            chapters: sample.sampleChapters,
          });
          const stored = await storePrivateFile({
            module: "library",
            fileName: sample.ebookFileName,
            buffer: pdfBuffer,
            contentType: "application/pdf",
            apiBasePath: "/api/library/files",
          });
          ebookUrl = stored.url;
          ebookStorageProvider = stored.storageProvider;
          ebookFileName = stored.fileName;
        } catch {
          // Fallback: endpoint ebook akan merender modul contoh langsung dari memori
        }
      }

      preparedSamples.push({
        sample,
        ebookUrl,
        ebookStorageProvider,
        ebookFileName,
      });
    } else {
      preparedSamples.push({
        sample,
        ebookUrl: null,
        ebookStorageProvider: null,
        ebookFileName: null,
      });
    }
  }

  const result = await db.transaction(async (tx) => {
    let insertedBooks = 0;
    for (const item of preparedSamples) {
      const { sample } = item;
      const inserted = await tx
        .insert(libraryBooks)
        .values({
          kodeBuku: sample.kodeBuku,
          isbn: sample.isbn,
          judul: sample.judul,
          penulis: sample.penulis,
          penerbit: sample.penerbit,
          tahunTerbit: sample.tahunTerbit,
          kategori: sample.kategori,
          jenisBuku: sample.jenisBuku,
          lokasiRak: sample.lokasiRak,
          stokTotal: sample.stokTotal,
          stokTersedia: sample.stokTotal,
          deskripsi: sample.deskripsi,
          ebookUrl: item.ebookUrl,
          ebookStorageProvider: item.ebookStorageProvider,
          ebookFileName: item.ebookFileName,
          status: "Tersedia",
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .onConflictDoNothing()
        .returning({ id: libraryBooks.id });

      if (inserted.length > 0) insertedBooks++;
    }

    const [countRow] = await tx
      .select({ count: sql<number>`COUNT(*)` })
      .from(libraryBooks);

    return {
      insertedBooks,
      insertedLoans: 0,
      totalBooks: Number(countRow?.count || 0),
    };
  });

  await ensureSampleInternalEbooksMigrated();
  return result;
}
