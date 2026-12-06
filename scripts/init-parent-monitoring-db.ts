import "dotenv/config";
import { createClient } from "@libsql/client";

async function main() {
  const url =
    process.env.TURSO_DATABASE_URL ||
    process.env.DATABASE_URL ||
    "file:sqlite.db";
  const authToken =
    process.env.TURSO_AUTH_TOKEN ||
    process.env.DATABASE_AUTH_TOKEN ||
    undefined;

  console.log(
    `Menginisialisasi tabel Pantauan Orang Tua pada: ${url.split("@").pop()}`
  );
  const client = createClient({ url, authToken });

  await client.execute(`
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

  await client.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS parent_ack_unique_idx
    ON parent_acknowledgements(student_id, reference_type, reference_id)
  `);

  await client.execute(`
    CREATE INDEX IF NOT EXISTS parent_ack_student_idx
    ON parent_acknowledgements(student_id)
  `);

  console.log("Selesai menginisialisasi tabel parent_acknowledgements.");
}

main().catch((err) => {
  console.error("Gagal menginisialisasi tabel Pantauan Orang Tua:", err);
  process.exit(1);
});
