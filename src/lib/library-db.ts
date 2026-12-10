import { db } from "@/db";
import { sql } from "drizzle-orm";

let ensurePromise: Promise<void> | null = null;

/**
 * Memastikan tabel Perpustakaan Digital (`library_books`, `library_loans`, `library_settings`)
 * beserta seluruh indeks dan pengaturan bawaan tersedia secara idempoten di SQLite lokal maupun Turso produksi.
 */
export async function ensureLibraryTables(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await db.run(sql`
        CREATE TABLE IF NOT EXISTS library_books (
          id TEXT PRIMARY KEY,
          kode_buku TEXT NOT NULL UNIQUE,
          isbn TEXT,
          judul TEXT NOT NULL,
          penulis TEXT NOT NULL,
          penerbit TEXT,
          tahun_terbit INTEGER,
          kategori TEXT NOT NULL DEFAULT 'Umum',
          jenis_buku TEXT NOT NULL DEFAULT 'Fisik',
          lokasi_rak TEXT,
          stok_total INTEGER NOT NULL DEFAULT 1,
          stok_tersedia INTEGER NOT NULL DEFAULT 1,
          deskripsi TEXT,
          cover_url TEXT,
          ebook_url TEXT,
          ebook_storage_provider TEXT,
          ebook_file_name TEXT,
          status TEXT NOT NULL DEFAULT 'Tersedia',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS library_books_kode_idx
        ON library_books(kode_buku)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS library_books_kategori_idx
        ON library_books(kategori)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS library_books_status_idx
        ON library_books(status)
      `);

      await db.run(sql`
        CREATE TABLE IF NOT EXISTS library_loans (
          id TEXT PRIMARY KEY,
          kode_peminjaman TEXT NOT NULL UNIQUE,
          book_id TEXT NOT NULL,
          borrower_user_id TEXT NOT NULL,
          borrower_name TEXT NOT NULL,
          borrower_type TEXT NOT NULL,
          borrower_identity TEXT NOT NULL,
          borrower_kelas TEXT,
          tanggal_pinjam TEXT NOT NULL,
          tanggal_jatuh_tempo TEXT NOT NULL,
          tanggal_kembali TEXT,
          status TEXT NOT NULL DEFAULT 'Dipinjam',
          hari_terlambat INTEGER NOT NULL DEFAULT 0,
          denda_nominal INTEGER NOT NULL DEFAULT 0,
          status_denda TEXT NOT NULL DEFAULT 'Tidak Ada',
          extend_count INTEGER NOT NULL DEFAULT 0,
          catatan TEXT,
          processed_by TEXT NOT NULL,
          processed_by_user_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS library_loans_kode_idx
        ON library_loans(kode_peminjaman)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS library_loans_book_idx
        ON library_loans(book_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS library_loans_user_idx
        ON library_loans(borrower_user_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS library_loans_status_idx
        ON library_loans(status)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS library_loans_due_idx
        ON library_loans(tanggal_jatuh_tempo)
      `);

      // Migrasi idempoten untuk tabel lama yang belum memiliki kolom extend_count
      try {
        await db.run(sql`
          ALTER TABLE library_loans ADD COLUMN extend_count INTEGER NOT NULL DEFAULT 0
        `);
      } catch {
        // Kolom sudah ada
      }

      await db.run(sql`
        CREATE TABLE IF NOT EXISTS library_settings (
          id TEXT PRIMARY KEY DEFAULT 'default',
          denda_per_hari INTEGER NOT NULL DEFAULT 1000,
          lama_pinjam_maks_hari INTEGER NOT NULL DEFAULT 7,
          maks_buku_per_peminjam INTEGER NOT NULL DEFAULT 3,
          denda_buku_hilang INTEGER NOT NULL DEFAULT 50000,
          updated_by TEXT,
          updated_at TEXT NOT NULL
        )
      `);

      const nowIso = new Date().toISOString();
      await db.run(sql`
        INSERT OR IGNORE INTO library_settings (
          id, denda_per_hari, lama_pinjam_maks_hari, maks_buku_per_peminjam, denda_buku_hilang, updated_at
        ) VALUES (
          'default', 1000, 7, 3, 50000, ${nowIso}
        )
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}
