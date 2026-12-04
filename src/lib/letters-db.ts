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

async function ensureColumnExists(
  tableName: string,
  columnName: string,
  columnDef = "TEXT"
): Promise<void> {
  const tableInfo = await db.all<{ name: string }>(
    sql.raw(`PRAGMA table_info(${tableName})`)
  );
  if (tableInfo.some((col) => col.name === columnName)) {
    return;
  }
  try {
    await db.run(
      sql.raw(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`)
    );
  } catch (err: unknown) {
    const fullMsg = collectErrorText(err);
    if (!/duplicate column|already exists/i.test(fullMsg)) {
      throw err;
    }
  }
}

/**
 * Memastikan tabel surat pernyataan (Buku Poin), laporan kunjungan rumah (BK),
 * serta kolom role penerbit pada seluruh tabel surat cetak resmi tersedia
 * secara idempoten di SQLite lokal maupun Turso produksi tanpa downtime.
 */
export async function ensureKesiswaanLettersTables(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await db.run(sql`
        CREATE TABLE IF NOT EXISTS student_statement_letters (
          id TEXT PRIMARY KEY,
          student_id TEXT NOT NULL,
          jenis_pernyataan TEXT NOT NULL,
          tanggal_surat TEXT NOT NULL,
          tempat_tanggal_lahir TEXT,
          tahun_pelajaran TEXT NOT NULL,
          wali_kelas_nama TEXT,
          diterbitkan_oleh TEXT NOT NULL,
          penerbit_role TEXT,
          catatan TEXT,
          created_at INTEGER
        )
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS statement_letters_student_idx
        ON student_statement_letters(student_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS statement_letters_jenis_idx
        ON student_statement_letters(jenis_pernyataan)
      `);

      await db.run(sql`
        CREATE TABLE IF NOT EXISTS home_visit_letters (
          id TEXT PRIMARY KEY,
          student_id TEXT NOT NULL,
          tanggal TEXT NOT NULL,
          nama_orang_tua TEXT,
          pekerjaan_orang_tua TEXT,
          alamat_rumah TEXT,
          telepon_orang_tua TEXT,
          tujuan_kunjungan TEXT,
          hasil_wawancara TEXT,
          kesimpulan TEXT,
          wali_kelas_nama TEXT,
          status_kunjungan TEXT NOT NULL DEFAULT 'Dijadwalkan',
          dibuat_oleh TEXT NOT NULL,
          dibuat_oleh_role TEXT,
          created_at INTEGER
        )
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS home_visit_letters_student_idx
        ON home_visit_letters(student_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS home_visit_letters_tanggal_idx
        ON home_visit_letters(tanggal)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS home_visit_letters_status_idx
        ON home_visit_letters(status_kunjungan)
      `);

      // Pastikan kolom role penerbit tersedia di seluruh 4 tabel surat resmi
      await ensureColumnExists("student_statement_letters", "penerbit_role");
      await ensureColumnExists("home_visit_letters", "dibuat_oleh_role");
      await ensureColumnExists("warning_letters", "penerbit_role");
      await ensureColumnExists("dispensation_letters", "penerbit_role");
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}
