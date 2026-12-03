import { db } from "@/db";
import { sql } from "drizzle-orm";

let ensurePromise: Promise<void> | null = null;

/**
 * Memastikan kolom `periode` pada `student_violations` serta status `Otomatis`
 * pada kriteria `Kedisiplinan` di `spk_criteria` tersedia secara idempoten
 * di SQLite lokal maupun Turso produksi tanpa downtime.
 */
export async function ensureSpkDisciplineSchema(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      try {
        await db.run(
          sql`ALTER TABLE student_violations ADD COLUMN periode TEXT`
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/duplicate column/i.test(msg)) {
          throw err;
        }
      }

      await db.run(sql`
        CREATE INDEX IF NOT EXISTS student_violations_periode_idx
        ON student_violations(periode)
      `);

      await db.run(sql`
        UPDATE spk_criteria
        SET tipe = 'Otomatis',
            deskripsi = 'Skor kedisiplinan siswa (otomatis dari poin aktif Buku Poin)'
        WHERE lower(nama_kriteria) LIKE '%kedisiplinan%'
          AND tipe = 'Manual'
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}
