import { createClient } from "@libsql/client";
import * as dotenv from "dotenv";
dotenv.config();

const client = createClient({
  url: process.env.TURSO_DATABASE_URL || "file:sqlite.db",
  authToken: process.env.TURSO_AUTH_TOKEN,
});

async function runMigration() {
  console.log("Running migration for Template Surat Kesiswaan dan BK...");

  await client.execute(`
    CREATE TABLE IF NOT EXISTS student_statement_letters (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      jenis_pernyataan TEXT NOT NULL,
      tanggal_surat TEXT NOT NULL,
      tempat_tanggal_lahir TEXT,
      tahun_pelajaran TEXT NOT NULL,
      wali_kelas_nama TEXT,
      diterbitkan_oleh TEXT NOT NULL,
      catatan TEXT,
      created_at INTEGER
    );
  `);
  await client.execute(
    `CREATE INDEX IF NOT EXISTS statement_letters_student_idx ON student_statement_letters(student_id);`
  );
  await client.execute(
    `CREATE INDEX IF NOT EXISTS statement_letters_jenis_idx ON student_statement_letters(jenis_pernyataan);`
  );

  await client.execute(`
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
      created_at INTEGER
    );
  `);
  await client.execute(
    `CREATE INDEX IF NOT EXISTS home_visit_letters_student_idx ON home_visit_letters(student_id);`
  );
  await client.execute(
    `CREATE INDEX IF NOT EXISTS home_visit_letters_tanggal_idx ON home_visit_letters(tanggal);`
  );
  await client.execute(
    `CREATE INDEX IF NOT EXISTS home_visit_letters_status_idx ON home_visit_letters(status_kunjungan);`
  );

  console.log("Tables student_statement_letters and home_visit_letters created successfully!");
}

runMigration().catch((err) => {
  console.error("Migration error:", err);
  process.exit(1);
});
