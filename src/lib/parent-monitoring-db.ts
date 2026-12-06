import { db } from "@/db";
import { sql } from "drizzle-orm";

let ensurePromise: Promise<void> | null = null;

/**
 * Memastikan tabel konfirmasi pantauan orang tua (`parent_acknowledgements`)
 * tersedia secara idempoten di SQLite lokal maupun Turso produksi tanpa downtime.
 */
export async function ensureParentAcknowledgementsTable(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await db.run(sql`
        CREATE TABLE IF NOT EXISTS parent_acknowledgements (
          id TEXT PRIMARY KEY,
          student_id TEXT NOT NULL,
          reference_type TEXT NOT NULL,
          reference_id TEXT NOT NULL,
          acknowledged_by_name TEXT NOT NULL,
          catatan_orang_tua TEXT,
          acknowledged_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS parent_ack_unique_idx
        ON parent_acknowledgements(student_id, reference_type, reference_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS parent_ack_student_idx
        ON parent_acknowledgements(student_id)
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}
