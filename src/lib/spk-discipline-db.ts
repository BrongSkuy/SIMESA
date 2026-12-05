import { db } from "@/db";
import { sql } from "drizzle-orm";

let ensurePromise: Promise<void> | null = null;

function collectErrorText(err: unknown): string {
  const parts: string[] = [];
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current; depth++) {
    if (current instanceof Error) {
      parts.push(current.message);
      current = (current as Error & { cause?: unknown }).cause;
    } else {
      parts.push(String(current));
      break;
    }
  }
  return parts.join(" | ");
}

/**
 * Memastikan kolom `periode` pada `student_violations` serta status `Otomatis`
 * pada kriteria `Kedisiplinan` di `spk_criteria` tersedia secara idempoten
 * di SQLite lokal maupun Turso produksi tanpa downtime.
 */
export async function ensureSpkDisciplineSchema(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      const tableInfo = await db.all<{ name: string }>(
        sql`PRAGMA table_info(student_violations)`
      );
      const hasPeriode = tableInfo.some((col) => col.name === "periode");

      if (!hasPeriode) {
        try {
          await db.run(
            sql`ALTER TABLE student_violations ADD COLUMN periode TEXT`
          );
        } catch (err: unknown) {
          const fullMsg = collectErrorText(err);
          if (!/duplicate column|already exists/i.test(fullMsg)) {
            throw err;
          }
        }
      }

      await db.run(sql`
        CREATE INDEX IF NOT EXISTS student_violations_periode_idx
        ON student_violations(periode)
      `);

      // Backfill legacy violations tanpa periode ke periode tahun ajaran aktif (sekali saja)
      await db.run(sql`
        UPDATE student_violations
        SET periode = COALESCE(
          (
            SELECT tahun_ajaran || '-' || semester
            FROM academic_years
            WHERE is_active = 1
            LIMIT 1
          ),
          '2025/2026-Genap'
        )
        WHERE periode IS NULL OR trim(periode) = ''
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
