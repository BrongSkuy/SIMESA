import "dotenv/config";
import { createClient } from "@libsql/client";
import {
  DEFAULT_DEMO_RECIPIENTS,
  DEFAULT_SCHEDULE_NAME,
  DEFAULT_SENDER_NAME,
  DEFAULT_SENDER_PHONE,
  DEFAULT_TIMEZONE,
  DEFAULT_WHATSAPP_TEMPLATES,
} from "../src/lib/whatsapp";

async function main() {
  const url =
    process.env.TURSO_DATABASE_URL ||
    process.env.DATABASE_URL ||
    "file:sqlite.db";
  const authToken =
    process.env.TURSO_AUTH_TOKEN ||
    process.env.DATABASE_AUTH_TOKEN ||
    undefined;

  console.log(`Menginisialisasi skema WhatsApp Bot pada: ${url.split("@").pop()}`);
  const client = createClient({ url, authToken });

  // 1. Tambah kolom orang tua pada tabel students secara non-destruktif
  const studentColsRes = await client.execute("PRAGMA table_info(students)");
  const existingCols = new Set(
    studentColsRes.rows.map((r) => String(r.name || "").toLowerCase())
  );

  if (!existingCols.has("nama_ortu")) {
    await client.execute("ALTER TABLE students ADD COLUMN nama_ortu TEXT");
    console.log("  + Menambahkan kolom students.nama_ortu");
  }
  if (!existingCols.has("no_wa_ortu")) {
    await client.execute("ALTER TABLE students ADD COLUMN no_wa_ortu TEXT");
    console.log("  + Menambahkan kolom students.no_wa_ortu");
  }
  if (!existingCols.has("wa_opt_in")) {
    await client.execute(
      "ALTER TABLE students ADD COLUMN wa_opt_in INTEGER NOT NULL DEFAULT 1"
    );
    console.log("  + Menambahkan kolom students.wa_opt_in");
  }

  // 2. Buat 5 tabel WhatsApp Bot jika belum ada
  await client.execute(`
    CREATE TABLE IF NOT EXISTS whatsapp_settings (
      id TEXT PRIMARY KEY DEFAULT 'default',
      sender_name TEXT NOT NULL DEFAULT '${DEFAULT_SENDER_NAME}',
      sender_phone TEXT NOT NULL DEFAULT '${DEFAULT_SENDER_PHONE}',
      provider_mode TEXT NOT NULL DEFAULT 'SIMULATION',
      trigger_mode TEXT NOT NULL DEFAULT 'HYBRID',
      auto_schedule_enabled INTEGER NOT NULL DEFAULT 1,
      scheduled_time TEXT NOT NULL DEFAULT '09:30',
      scheduled_days TEXT NOT NULL DEFAULT '[1,2,3,4,5]',
      timezone TEXT NOT NULL DEFAULT '${DEFAULT_TIMEZONE}',
      notify_statuses TEXT NOT NULL DEFAULT '["Alfa"]',
      active_template_kode TEXT NOT NULL DEFAULT 'PRESENSI_HARIAN',
      vercel_schedule_name TEXT NOT NULL DEFAULT '${DEFAULT_SCHEDULE_NAME}',
      vercel_schedule_synced_at TEXT,
      vercel_schedule_sync_status TEXT,
      message_delay_ms INTEGER NOT NULL DEFAULT 3000,
      quiet_hours_start TEXT NOT NULL DEFAULT '20:00',
      quiet_hours_end TEXT NOT NULL DEFAULT '06:00',
      retry_limit INTEGER NOT NULL DEFAULT 3,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    )
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS whatsapp_auth_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS whatsapp_session_status (
      id TEXT PRIMARY KEY DEFAULT 'default',
      status TEXT NOT NULL DEFAULT 'DISCONNECTED',
      qr_code_data TEXT,
      pairing_code TEXT,
      connected_phone TEXT,
      requested_action TEXT NOT NULL DEFAULT 'NONE',
      requested_phone TEXT,
      last_error TEXT,
      last_heartbeat_at TEXT,
      updated_at TEXT NOT NULL
    )
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS whatsapp_templates (
      id TEXT PRIMARY KEY,
      kode TEXT NOT NULL UNIQUE,
      nama TEXT NOT NULL,
      kategori TEXT NOT NULL DEFAULT 'Presensi',
      isi_template TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    )
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS whatsapp_logs (
      id TEXT PRIMARY KEY,
      student_id TEXT,
      sender_phone TEXT NOT NULL,
      recipient_name TEXT NOT NULL,
      recipient_phone TEXT NOT NULL,
      kategori TEXT NOT NULL,
      trigger_mode TEXT NOT NULL,
      execution_id TEXT,
      template_kode TEXT,
      pesan TEXT NOT NULL,
      attendance_key TEXT,
      status TEXT NOT NULL DEFAULT 'Antrean',
      provider_response TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      sent_by_user_id TEXT,
      created_at TEXT NOT NULL,
      sent_at TEXT
    )
  `);

  // 3. Indeks tabel whatsapp_logs
  await client.execute(
    "CREATE INDEX IF NOT EXISTS whatsapp_logs_student_idx ON whatsapp_logs (student_id)"
  );
  await client.execute(
    "CREATE INDEX IF NOT EXISTS whatsapp_logs_status_idx ON whatsapp_logs (status)"
  );
  await client.execute(
    "CREATE INDEX IF NOT EXISTS whatsapp_logs_created_at_idx ON whatsapp_logs (created_at)"
  );
  await client.execute(
    "CREATE INDEX IF NOT EXISTS whatsapp_logs_attendance_key_idx ON whatsapp_logs (attendance_key)"
  );
  await client.execute(
    "CREATE INDEX IF NOT EXISTS whatsapp_logs_execution_id_idx ON whatsapp_logs (execution_id)"
  );

  // 4. Seed idempoten pengaturan default, status sesi, 3 template, dan 2 kontak demo (Ziyad & Abdil)
  const nowIso = new Date().toISOString();

  await client.execute({
    sql: `INSERT OR IGNORE INTO whatsapp_settings (
      id, sender_name, sender_phone, provider_mode, trigger_mode,
      auto_schedule_enabled, scheduled_time, scheduled_days, timezone,
      notify_statuses, active_template_kode, vercel_schedule_name,
      message_delay_ms, quiet_hours_start, quiet_hours_end, retry_limit, updated_at
    ) VALUES (
      'default', ?, ?, 'SIMULATION', 'HYBRID',
      1, '09:30', '[1,2,3,4,5]', ?,
      '["Alfa"]', 'PRESENSI_HARIAN', ?,
      3000, '20:00', '06:00', 3, ?
    )`,
    args: [
      DEFAULT_SENDER_NAME,
      DEFAULT_SENDER_PHONE,
      DEFAULT_TIMEZONE,
      DEFAULT_SCHEDULE_NAME,
      nowIso,
    ],
  });

  await client.execute({
    sql: `INSERT OR IGNORE INTO whatsapp_session_status (
      id, status, requested_action, updated_at
    ) VALUES ('default', 'DISCONNECTED', 'NONE', ?)`,
    args: [nowIso],
  });

  for (const tpl of DEFAULT_WHATSAPP_TEMPLATES) {
    await client.execute({
      sql: `INSERT OR IGNORE INTO whatsapp_templates (
        id, kode, nama, kategori, isi_template, is_active, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?)`,
      args: [
        crypto.randomUUID(),
        tpl.kode,
        tpl.nama,
        tpl.kategori,
        tpl.isiTemplate,
        nowIso,
      ],
    });
  }

  for (const demo of DEFAULT_DEMO_RECIPIENTS) {
    const existing = await client.execute({
      sql: "SELECT id, nama_ortu, no_wa_ortu FROM students WHERE nis = ? LIMIT 1",
      args: [demo.nis],
    });
    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      if (!row.nama_ortu && !row.no_wa_ortu) {
        await client.execute({
          sql: "UPDATE students SET nama_ortu = ?, no_wa_ortu = ?, wa_opt_in = 1 WHERE id = ?",
          args: [demo.namaOrtu, demo.noWaOrtu, String(row.id)],
        });
        console.log(
          `  + Mengisi kontak demo orang tua untuk NIS ${demo.nis}: ${demo.namaOrtu} (${demo.noWaOrtu})`
        );
      }
    }
  }

  console.log("Selesai menginisialisasi skema dan data default WhatsApp Bot.");
}

main().catch((err) => {
  console.error("Gagal menginisialisasi skema WhatsApp Bot:", err);
  process.exit(1);
});
