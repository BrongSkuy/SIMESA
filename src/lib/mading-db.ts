import { db } from "@/db";
import { sql } from "drizzle-orm";

let ensureMadingPromise: Promise<void> | null = null;

/**
 * Memastikan tabel Mading dan Informasi Sekolah (`mading_posts`) beserta
 * seluruh indeksnya tersedia secara idempoten di SQLite lokal maupun Turso produksi.
 */
export async function ensureMadingTables(): Promise<void> {
  if (!ensureMadingPromise) {
    ensureMadingPromise = (async () => {
      await db.run(sql`
        CREATE TABLE IF NOT EXISTS mading_posts (
          id TEXT PRIMARY KEY,
          judul TEXT NOT NULL,
          slug TEXT NOT NULL UNIQUE,
          kategori TEXT NOT NULL,
          ringkasan TEXT NOT NULL,
          konten TEXT NOT NULL,
          gambar_sampul TEXT,
          gambar_storage_provider TEXT,
          gambar_poster_detail TEXT,
          gambar_poster_detail_storage_provider TEXT,
          tanggal_agenda TEXT,
          lokasi_agenda TEXT,
          author_user_id TEXT NOT NULL,
          author_name TEXT NOT NULL,
          author_role TEXT NOT NULL,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'Dipublikasikan',
          catatan_moderasi TEXT,
          moderated_by TEXT,
          moderated_by_user_id TEXT,
          moderated_at TEXT,
          broadcasted_at TEXT,
          published_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS mading_posts_slug_idx
        ON mading_posts(slug)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS mading_posts_status_idx
        ON mading_posts(status)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS mading_posts_kategori_idx
        ON mading_posts(kategori)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS mading_posts_author_idx
        ON mading_posts(author_user_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS mading_posts_pinned_published_idx
        ON mading_posts(is_pinned, published_at)
      `);

      // Migrasi idempoten untuk database lama yang belum memiliki kolom Poster Detail (Potret)
      try {
        await db.run(sql`
          ALTER TABLE mading_posts ADD COLUMN gambar_poster_detail TEXT
        `);
      } catch {
        // Kolom sudah ada
      }
      try {
        await db.run(sql`
          ALTER TABLE mading_posts ADD COLUMN gambar_poster_detail_storage_provider TEXT
        `);
      } catch {
        // Kolom sudah ada
      }
    })().catch((err) => {
      ensureMadingPromise = null;
      throw err;
    });
  }
  return ensureMadingPromise;
}
