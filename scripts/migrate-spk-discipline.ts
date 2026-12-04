import { createClient } from "@libsql/client";
import * as dotenv from "dotenv";
dotenv.config();

const client = createClient({
  url: process.env.TURSO_DATABASE_URL || "file:sqlite.db",
  authToken: process.env.TURSO_AUTH_TOKEN,
});

async function runMigration() {
  console.log("Running migration for SPK Kedisiplinan <-> Buku Poin integration...");

  try {
    await client.execute(
      `ALTER TABLE student_violations ADD COLUMN periode TEXT;`
    );
    console.log("Added column periode to student_violations.");
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/duplicate column/i.test(msg)) {
      console.log("Column student_violations.periode already exists, skipping.");
    } else {
      throw err;
    }
  }

  await client.execute(
    `CREATE INDEX IF NOT EXISTS student_violations_periode_idx ON student_violations(periode);`
  );

  // Backfill periode aktif untuk catatan pelanggaran lama yang belum memiliki periode
  const activeYearRes = await client.execute(
    `SELECT tahun_ajaran, semester FROM academic_years WHERE is_active = 1 LIMIT 1;`
  );
  if (activeYearRes.rows.length > 0) {
    const row = activeYearRes.rows[0];
    const activePeriode = `${row.tahun_ajaran}-${row.semester}`;
    const backfillRes = await client.execute({
      sql: `UPDATE student_violations SET periode = ? WHERE periode IS NULL OR periode = ''`,
      args: [activePeriode],
    });
    console.log(
      `Backfilled ${backfillRes.rowsAffected} student_violations rows with periode ${activePeriode}.`
    );
  }

  const critRes = await client.execute(`
    UPDATE spk_criteria
    SET tipe = 'Otomatis',
        deskripsi = 'Skor kedisiplinan siswa (otomatis dari poin aktif Buku Poin)'
    WHERE lower(nama_kriteria) LIKE '%kedisiplinan%'
  `);
  console.log(
    `Updated ${critRes.rowsAffected} spk_criteria row(s) for Kedisiplinan -> Otomatis.`
  );

  console.log("Migration completed successfully!");
}

runMigration().catch((err) => {
  console.error("Migration error:", err);
  process.exit(1);
});
