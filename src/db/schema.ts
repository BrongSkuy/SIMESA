import { sqliteTable, text, integer, real, index, uniqueIndex } from "drizzle-orm/sqlite-core";

// ============================================================
// App-specific tables (Better Auth manages its own tables)
// ============================================================

// --- Students (profil siswa, linked to Better Auth user) ---
export const students = sqliteTable("students", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull(), // FK to Better Auth 'user' table
  nis: text("nis").notNull().unique(),
  namaLengkap: text("nama_lengkap").notNull(),
  kelas: text("kelas").notNull(),
  angkatan: text("angkatan").notNull(),
  jenisKelamin: text("jenis_kelamin", { enum: ["L", "P"] }).notNull(),
  foto: text("foto"),
  status: text("status", { enum: ["aktif", "nonaktif"] }).notNull().default("aktif"),
  namaOrtu: text("nama_ortu"),
  noWaOrtu: text("no_wa_ortu"),
  waOptIn: integer("wa_opt_in", { mode: "boolean" }).notNull().default(true),
}, (table) => [
  index("students_user_idx").on(table.userId),
  index("students_kelas_idx").on(table.kelas),
]);

// --- Teachers (profil guru, linked to Better Auth user) ---
export const teachers = sqliteTable("teachers", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull(), // FK to Better Auth 'user' table
  nip: text("nip").notNull().unique(),
  namaLengkap: text("nama_lengkap").notNull(),
  jenisKelamin: text("jenis_kelamin", { enum: ["L", "P"] }).notNull().default("L"),
  foto: text("foto"),
  status: text("status", { enum: ["aktif", "nonaktif"] }).notNull().default("aktif"),
}, (table) => [
  index("teachers_user_idx").on(table.userId),
]);

// --- Kelas (daftar kelas) ---
export const classes = sqliteTable("classes", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  namaKelas: text("nama_kelas").notNull().unique(),
  tingkat: text("tingkat").notNull(),
  waliKelas: text("wali_kelas"),
});

// --- Mata Pelajaran ---
export const subjects = sqliteTable("subjects", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  namaMapel: text("nama_mapel").notNull(),
  teacherId: text("teacher_id"),
  kelasDiampu: text("kelas_diampu"),
});

// --- Attendance (absensi harian) ---
export const attendance = sqliteTable("attendance", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  tanggal: text("tanggal").notNull(), // ISO date string YYYY-MM-DD
  mapel: text("mapel").default("Umum"), // "Umum" if not mapped to specific subject
  status: text("status", { enum: ["Hadir", "Izin", "Sakit", "Alfa"] }).notNull(),
  recordedBy: text("recorded_by"), // userId of teacher who recorded
  periode: text("periode").notNull().default("2025/2026-Genap"), // Isolation tag
}, (table) => [
  index("att_student_idx").on(table.studentId),
  index("att_tanggal_idx").on(table.tanggal),
  index("att_periode_idx").on(table.periode),
]);

// --- SPK Criteria (kriteria + bobot) ---
export const spkCriteria = sqliteTable("spk_criteria", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  namaKriteria: text("nama_kriteria").notNull().unique(),
  bobot: real("bobot").notNull(), // percentage weight
  tipe: text("tipe", { enum: ["Otomatis", "Manual"] }).notNull(),
  deskripsi: text("deskripsi"),
});

// --- SPK Scores (nilai per kriteria per siswa) ---
export const spkScores = sqliteTable("spk_scores", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  criteriaId: text("criteria_id").notNull(),
  mapel: text("mapel"), // Null if it's a general criteria like Kedisiplinan
  nilai: real("nilai").notNull().default(0), // The calculated average
  details: text("details"), // JSON string e.g. '{"Tugas": 80, "UTS": 90}'
  periode: text("periode").notNull(), // e.g. "2025/2026-Genap"
}, (table) => [
  index("spk_scores_student_idx").on(table.studentId),
  index("spk_scores_periode_idx").on(table.periode),
]);

// --- Leaderboard Archives (arsip historis) ---
export const leaderboardArchives = sqliteTable("leaderboard_archives", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  namaFile: text("nama_file").notNull(),
  pathFile: text("path_file").notNull(),
  periode: text("periode").notNull(),
  uploadedAt: text("uploaded_at").notNull().$defaultFn(() => new Date().toISOString()),
});

// --- Academic Years (tahun ajaran) ---
export const academicYears = sqliteTable("academic_years", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  tahunAjaran: text("tahun_ajaran").notNull(), // e.g. "2025/2026"
  semester: text("semester", { enum: ["Ganjil", "Genap"] }).notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(false),
});

// --- SPK Grading Categories (kategori nilai dinamis per mapel/kriteria) ---
export const spkGradingCategories = sqliteTable("spk_grading_categories", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  kelas: text("kelas").notNull(),
  mapel: text("mapel").notNull(),
  criteriaId: text("criteria_id").notNull(),
  periode: text("periode").notNull(),
  categories: text("categories").notNull(), // JSON string array, e.g., '["Tugas", "UTS", "Praktek"]'
});

// --- SPK Publish Status ---
export const spkPublishStatus = sqliteTable("spk_publish_status", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  periode: text("periode").notNull().unique(),
  isPublished: integer("is_published", { mode: "boolean" }).notNull().default(false),
  publishedAt: text("published_at"),
  publishedBy: text("published_by"),
});

// --- SPK Results (Cached Leaderboard) ---
export const spkResults = sqliteTable("spk_results", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  periode: text("periode").notNull(),
  kelas: text("kelas").notNull(),
  rank: integer("rank").notNull(),
  rawScore: real("raw_score").notNull(),
  persentase: real("persentase").notNull(),
  details: text("details"),
}, (table) => [
  index("spk_results_student_idx").on(table.studentId),
  index("spk_results_periode_idx").on(table.periode),
]);

// --- Master Jenis Pelanggaran (Katalog Poin & Sanksi) ---
export const violationTypes = sqliteTable("violation_types", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  kode: text("kode").notNull().unique(), // e.g. "TATIB-01", "KBM-02", "KDR-01"
  namaPelanggaran: text("nama_pelanggaran").notNull(),
  kategori: text("kategori", { enum: ["Ringan", "Sedang", "Berat"] }).notNull(),
  poinDefault: integer("poin_default").notNull().default(10),
  deskripsiSanksi: text("deskripsi_sanksi"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
}, (table) => [
  index("violation_types_kategori_idx").on(table.kategori),
  index("violation_types_kode_idx").on(table.kode),
]);

// --- Buku Catatan Pelanggaran Siswa ---
export const studentViolations = sqliteTable("student_violations", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  violationTypeId: text("violation_type_id").notNull(),
  reportedBy: text("reported_by").notNull(), // User ID / Nama Guru Piket / BK
  tanggal: text("tanggal").notNull(), // YYYY-MM-DD
  poin: integer("poin").notNull(),
  lokasi: text("lokasi"),
  keterangan: text("keterangan"),
  status: text("status", { enum: ["Tercatat", "Diproses BK", "Selesai Dibina"] }).notNull().default("Tercatat"),
  tindakLanjut: text("tindak_lanjut"),
  periode: text("periode"), // e.g. "2025/2026-Genap" (null-safe untuk data historis)
  createdAt: integer("created_at").$defaultFn(() => Date.now()),
}, (table) => [
  index("student_violations_student_idx").on(table.studentId),
  index("student_violations_type_idx").on(table.violationTypeId),
  index("student_violations_tanggal_idx").on(table.tanggal),
  index("student_violations_status_idx").on(table.status),
  index("student_violations_periode_idx").on(table.periode),
]);

// --- Surat Peringatan (SP 1, SP 2, SP 3) ---
export const warningLetters = sqliteTable("warning_letters", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  nomorSurat: text("nomor_surat").notNull().unique(), // e.g. "421.5/BP-001/SMKPD/XII/2026"
  tingkatSp: integer("tingkat_sp").notNull(), // 1, 2, or 3
  totalPoinSaatSp: integer("total_poin_saat_sp").notNull(),
  tanggalTerbit: text("tanggal_terbit").notNull(), // YYYY-MM-DD
  diterbitkanOleh: text("diterbitkan_oleh").notNull(), // User ID / Nama Penerbit (Guru BK / Kepala Sekolah)
  penerbitRole: text("penerbit_role"), // Role pembuat dokumen (GURU_BK, WALI_KELAS, ADMIN, dll.)
  statusPanggilan: text("status_panggilan", { enum: ["Menunggu Panggilan", "Hadir", "Tidak Hadir"] }).notNull().default("Menunggu Panggilan"),
  catatanMediasi: text("catatan_mediasi"),
  createdAt: integer("created_at").$defaultFn(() => Date.now()),
}, (table) => [
  index("warning_letters_student_idx").on(table.studentId),
  index("warning_letters_tingkat_idx").on(table.tingkatSp),
]);

// --- Surat Pernyataan Siswa (Pembinaan & Siap DO) ---
export const studentStatementLetters = sqliteTable("student_statement_letters", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  jenisPernyataan: text("jenis_pernyataan", { enum: ["PEMBINAAN", "DO"] }).notNull(),
  tanggalSurat: text("tanggal_surat").notNull(), // YYYY-MM-DD
  tempatTanggalLahir: text("tempat_tanggal_lahir"),
  tahunPelajaran: text("tahun_pelajaran").notNull(), // e.g. "2025/2026"
  waliKelasNama: text("wali_kelas_nama"),
  diterbitkanOleh: text("diterbitkan_oleh").notNull(),
  penerbitRole: text("penerbit_role"), // Role pembuat dokumen
  catatan: text("catatan"),
  createdAt: integer("created_at").$defaultFn(() => Date.now()),
}, (table) => [
  index("statement_letters_student_idx").on(table.studentId),
  index("statement_letters_jenis_idx").on(table.jenisPernyataan),
]);

// --- Sesi Bimbingan Konseling (BK) Siswa ---
export const counselingSessions = sqliteTable("counseling_sessions", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  counselorId: text("counselor_id").notNull(), // User ID atau nama Guru BK
  tanggal: text("tanggal").notNull(), // YYYY-MM-DD
  waktuMulai: text("waktu_mulai").notNull(), // HH:MM
  waktuSelesai: text("waktu_selesai").notNull(), // HH:MM
  kategori: text("kategori", {
    enum: ["Akademik dan Belajar", "Pribadi dan Sosial", "Karir dan Masa Depan", "Kedisiplinan dan Sikap"],
  }).notNull(),
  jenisLayanan: text("jenis_layanan", {
    enum: ["Konseling Perorangan", "Konseling Kelompok", "Mediasi Antar Teman", "Konsultasi Temu Orang Tua"],
  }).notNull(),
  tingkatKerahasiaan: text("tingkat_kerahasiaan", {
    enum: ["Umum", "Rahasia"],
  }).notNull().default("Umum"),
  pokokMasalah: text("pokok_masalah").notNull(),
  pendekatanKonseling: text("pendekatan_konseling"),
  hasilKonseling: text("hasil_konseling"),
  tindakLanjut: text("tindak_lanjut"),
  statusKasus: text("status_kasus", {
    enum: ["Dalam Pemantauan", "Selesai", "Rujukan Kasus"],
  }).notNull().default("Dalam Pemantauan"),
  createdAt: integer("created_at").$defaultFn(() => Date.now()),
}, (table) => [
  index("counseling_sessions_student_idx").on(table.studentId),
  index("counseling_sessions_counselor_idx").on(table.counselorId),
  index("counseling_sessions_tanggal_idx").on(table.tanggal),
  index("counseling_sessions_status_idx").on(table.statusKasus),
  index("counseling_sessions_kategori_idx").on(table.kategori),
]);

// --- Log Pemantauan Perkembangan Siswa ---
export const studentMonitoringLogs = sqliteTable("student_monitoring_logs", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  recordedBy: text("recorded_by").notNull(), // User ID atau nama Guru BK atau Wali Kelas
  tanggal: text("tanggal").notNull(), // YYYY-MM-DD
  aspekPengamatan: text("aspek_pengamatan", {
    enum: ["Kedisiplinan dan Sikap", "Motivasi Belajar", "Interaksi Sosial", "Keluarga dan Lingkungan"],
  }).notNull(),
  catatanPerkembangan: text("catatan_perkembangan").notNull(),
  rekomendasi: text("rekomendasi"),
  createdAt: integer("created_at").$defaultFn(() => Date.now()),
}, (table) => [
  index("monitoring_logs_student_idx").on(table.studentId),
  index("monitoring_logs_recorder_idx").on(table.recordedBy),
  index("monitoring_logs_tanggal_idx").on(table.tanggal),
]);

// --- Surat Dispensasi Izin Meninggalkan Kelas ---
export const dispensationLetters = sqliteTable("dispensation_letters", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  nomorSurat: text("nomor_surat").notNull().unique(), // e.g. "018-DSP-SMK-DIRGANTARA-XI-2026"
  tanggal: text("tanggal").notNull(), // YYYY-MM-DD
  jamMulai: text("jam_mulai").notNull(), // e.g. "09:00"
  jamSelesai: text("jam_selesai").notNull(), // e.g. "10:30" atau "Selesai KBM"
  keperluan: text("keperluan", {
    enum: ["Bimbingan Konseling", "Pemeriksaan Kesehatan di UKS", "Tugas Sekolah atau Perlombaan", "Urusan Keluarga Mendesak"],
  }).notNull(),
  keterangan: text("keterangan"),
  diterbitkanOleh: text("diterbitkan_oleh").notNull(), // User ID atau nama Guru BK atau Guru Piket
  penerbitRole: text("penerbit_role"), // Role pembuat surat dispensasi
  statusDispensasi: text("status_dispensasi", {
    enum: ["Aktif", "Selesai", "Dibatalkan"],
  }).notNull().default("Aktif"),
  createdAt: integer("created_at").$defaultFn(() => Date.now()),
}, (table) => [
  index("dispensation_letters_student_idx").on(table.studentId),
  index("dispensation_letters_nomor_idx").on(table.nomorSurat),
  index("dispensation_letters_tanggal_idx").on(table.tanggal),
  index("dispensation_letters_status_idx").on(table.statusDispensasi),
]);

// --- Laporan Kunjungan Rumah (Home Visit BK & Wali Kelas) ---
export const homeVisitLetters = sqliteTable("home_visit_letters", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  tanggal: text("tanggal").notNull(), // YYYY-MM-DD
  namaOrangTua: text("nama_orang_tua"),
  pekerjaanOrangTua: text("pekerjaan_orang_tua"),
  alamatRumah: text("alamat_rumah"),
  teleponOrangTua: text("telepon_orang_tua"),
  tujuanKunjungan: text("tujuan_kunjungan"),
  hasilWawancara: text("hasil_wawancara"),
  kesimpulan: text("kesimpulan"),
  waliKelasNama: text("wali_kelas_nama"),
  statusKunjungan: text("status_kunjungan", {
    enum: ["Dijadwalkan", "Terlaksana"],
  }).notNull().default("Dijadwalkan"),
  dibuatOleh: text("dibuat_oleh").notNull(),
  dibuatOlehRole: text("dibuat_oleh_role"), // Role pembuat laporan kunjungan rumah
  createdAt: integer("created_at").$defaultFn(() => Date.now()),
}, (table) => [
  index("home_visit_letters_student_idx").on(table.studentId),
  index("home_visit_letters_tanggal_idx").on(table.tanggal),
  index("home_visit_letters_status_idx").on(table.statusKunjungan),
]);

// --- Curriculum Targets (KKM & Capaian Materi per Mapel) ---
export const curriculumTargets = sqliteTable("curriculum_targets", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  mapel: text("mapel").notNull(),
  tingkat: text("tingkat").notNull().default("Semua"), // "X", "XI", "XII", atau "Semua"
  kkm: integer("kkm").notNull().default(75),
  capaianKompetensi: text("capaian_kompetensi"),
  updatedAt: text("updated_at").notNull().$defaultFn(() => new Date().toISOString()),
}, (table) => [
  index("curriculum_mapel_idx").on(table.mapel),
]);

// --- Student Report Notes (Catatan Rapor Wali Kelas & Ekstrakurikuler) ---
export const studentReportNotes = sqliteTable("student_report_notes", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  studentId: text("student_id").notNull(),
  periode: text("periode").notNull(), // e.g. "2025/2026-Genap"
  catatanWaliKelas: text("catatan_wali_kelas"),
  ekskulNama: text("ekskul_nama"),
  ekskulNilai: text("ekskul_nilai"), // "Sangat Baik" | "Baik" | "Cukup"
  ekskulKeterangan: text("ekskul_keterangan"),
  statusRapor: text("status_rapor", { enum: ["Draf", "Disahkan", "Diterbitkan"] }).notNull().default("Draf"),
  updatedAt: text("updated_at").notNull().$defaultFn(() => new Date().toISOString()),
}, (table) => [
  index("report_notes_student_idx").on(table.studentId),
  index("report_notes_periode_idx").on(table.periode),
]);

// --- Activity Logs (Riwayat Aktivitas & Audit Trail) ---
export const activityLogs = sqliteTable("activity_logs", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull(),
  userName: text("user_name").notNull(),
  userRole: text("user_role").notNull(),
  action: text("action", {
    enum: ["LOGIN", "LOGOUT", "CREATE", "UPDATE", "DELETE", "APPROVE", "PRINT", "EXPORT"],
  }).notNull(),
  module: text("module", {
    enum: [
      "AUTENTIKASI",
      "AKADEMIK_NILAI",
      "PRESENSI",
      "BUKU_POIN",
      "KONSELING_BK",
      "E_RAPOR",
      "MANAJEMEN_PENGGUNA",
      "SISTEM",
      "WHATSAPP_BOT",
      "PERPUSTAKAAN",
      "LMS",
      "MADING",
      "EVALUASI_GURU",
    ],
  }).notNull(),
  targetId: text("target_id"),
  targetName: text("target_name"),
  description: text("description").notNull(),
  details: text("details"), // JSON payload snapshot (before/after/metadata)
  ipAddress: text("ip_address"),
  createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
}, (table) => [
  index("activity_logs_user_idx").on(table.userId),
  index("activity_logs_module_idx").on(table.module),
  index("activity_logs_action_idx").on(table.action),
  index("activity_logs_created_at_idx").on(table.createdAt),
]);

// --- Master Ekstrakurikuler ---
export const extracurriculars = sqliteTable("extracurriculars", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  nama: text("nama").notNull().unique(),
  kategori: text("kategori").notNull().default("Kepemimpinan dan Sosial"),
  deskripsi: text("deskripsi"),
  jadwal: text("jadwal"),
  lokasi: text("lokasi"),
  pembinaUserId: text("pembina_user_id"),
  pembinaNama: text("pembina_nama"),
  kuota: integer("kuota"),
  isOpenRegistration: integer("is_open_registration", { mode: "boolean" })
    .notNull()
    .default(true),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at").$defaultFn(() => Date.now()),
  updatedAt: integer("updated_at").$defaultFn(() => Date.now()),
}, (table) => [
  index("extracurriculars_pembina_idx").on(table.pembinaUserId),
  index("extracurriculars_active_idx").on(table.isActive),
]);

// --- Keanggotaan & Nilai Ekstrakurikuler Siswa per Semester ---
export const extracurricularEnrollments = sqliteTable("extracurricular_enrollments", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  extracurricularId: text("extracurricular_id").notNull(),
  studentId: text("student_id").notNull(),
  periode: text("periode").notNull(), // e.g. "2025/2026-Genap"
  status: text("status", {
    enum: ["Menunggu", "Disetujui", "Ditolak", "Keluar"],
  }).notNull().default("Menunggu"),
  nilaiPredikat: text("nilai_predikat"), // "Sangat Baik" | "Baik" | "Cukup" | "Kurang"
  nilaiAngka: real("nilai_angka"), // Opsional 0..100
  keterangan: text("keterangan"),
  disetujuiOleh: text("disetujui_oleh"),
  disetujuiAt: integer("disetujui_at"),
  dinilaiOleh: text("dinilai_oleh"),
  dinilaiAt: integer("dinilai_at"),
  createdAt: integer("created_at").$defaultFn(() => Date.now()),
  updatedAt: integer("updated_at").$defaultFn(() => Date.now()),
}, (table) => [
  uniqueIndex("extracurricular_enrollments_unique_idx").on(
    table.extracurricularId,
    table.studentId,
    table.periode
  ),
  index("extracurricular_enrollments_ekskul_idx").on(table.extracurricularId),
  index("extracurricular_enrollments_student_idx").on(table.studentId),
  index("extracurricular_enrollments_periode_idx").on(table.periode),
  index("extracurricular_enrollments_status_idx").on(table.status),
]);

// --- Pengaturan WhatsApp Bot (Fitur 14 - Self-Hosted di Vercel) ---
export const whatsappSettings = sqliteTable("whatsapp_settings", {
  id: text("id").primaryKey().default("default"),
  senderName: text("sender_name")
    .notNull()
    .default("SIMESA SMK Penerbangan Dirghantara"),
  senderPhone: text("sender_phone").notNull().default("6285882689121"),
  providerMode: text("provider_mode", {
    enum: ["BAILEYS_SELFHOSTED", "SIMULATION"],
  })
    .notNull()
    .default("SIMULATION"),
  triggerMode: text("trigger_mode", {
    enum: ["SCHEDULED_DAILY", "REALTIME_ON_ALFA", "HYBRID"],
  })
    .notNull()
    .default("HYBRID"),
  autoScheduleEnabled: integer("auto_schedule_enabled", { mode: "boolean" })
    .notNull()
    .default(true),
  scheduledTime: text("scheduled_time").notNull().default("09:30"), // HH:MM WIB
  scheduledDays: text("scheduled_days").notNull().default("[1,2,3,4,5]"), // JSON array hari 0-6
  timezone: text("timezone").notNull().default("Asia/Jakarta"),
  notifyStatuses: text("notify_statuses").notNull().default('["Alfa"]'), // JSON array status kehadiran
  activeTemplateKode: text("active_template_kode")
    .notNull()
    .default("PRESENSI_HARIAN"),
  vercelScheduleName: text("vercel_schedule_name")
    .notNull()
    .default("simesa-wa-attendance-daily"),
  vercelScheduleSyncedAt: text("vercel_schedule_synced_at"),
  vercelScheduleSyncStatus: text("vercel_schedule_sync_status"),
  messageDelayMs: integer("message_delay_ms").notNull().default(3000),
  quietHoursStart: text("quiet_hours_start").notNull().default("20:00"),
  quietHoursEnd: text("quiet_hours_end").notNull().default("06:00"),
  retryLimit: integer("retry_limit").notNull().default(3),
  updatedBy: text("updated_by"),
  updatedAt: text("updated_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
});

// --- Penyimpanan Kredensial Sesi WhatsApp Terenkripsi (Baileys di Turso) ---
export const whatsappAuthState = sqliteTable("whatsapp_auth_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(), // Terenkripsi AES-256-GCM
  updatedAt: text("updated_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
});

// --- Status Koneksi Perangkat & QR / Pairing Code ---
export const whatsappSessionStatus = sqliteTable("whatsapp_session_status", {
  id: text("id").primaryKey().default("default"),
  status: text("status", {
    enum: [
      "DISCONNECTED",
      "CONNECTING",
      "QR_READY",
      "PAIRING_CODE_READY",
      "CONNECTED",
      "ERROR",
    ],
  })
    .notNull()
    .default("DISCONNECTED"),
  qrCodeData: text("qr_code_data"),
  pairingCode: text("pairing_code"),
  connectedPhone: text("connected_phone"),
  requestedAction: text("requested_action", {
    enum: ["NONE", "CONNECT_QR", "CONNECT_PAIRING", "DISCONNECT"],
  })
    .notNull()
    .default("NONE"),
  requestedPhone: text("requested_phone"),
  lastError: text("last_error"),
  lastHeartbeatAt: text("last_heartbeat_at"),
  updatedAt: text("updated_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
});

// --- Template Pesan WhatsApp ---
export const whatsappTemplates = sqliteTable("whatsapp_templates", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  kode: text("kode").notNull().unique(),
  nama: text("nama").notNull(),
  kategori: text("kategori", {
    enum: ["Presensi", "Pengumuman", "Kedisiplinan"],
  })
    .notNull()
    .default("Presensi"),
  isiTemplate: text("isi_template").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  updatedAt: text("updated_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
});

// --- Riwayat Pengiriman Notifikasi WhatsApp ---
export const whatsappLogs = sqliteTable(
  "whatsapp_logs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    studentId: text("student_id"),
    senderPhone: text("sender_phone").notNull(),
    recipientName: text("recipient_name").notNull(),
    recipientPhone: text("recipient_phone").notNull(),
    kategori: text("kategori", {
      enum: [
        "Notifikasi Terjadwal",
        "Notifikasi Alfa",
        "Siaran Pengumuman",
        "Uji Kirim",
      ],
    }).notNull(),
    triggerMode: text("trigger_mode").notNull(),
    executionId: text("execution_id"),
    templateKode: text("template_kode"),
    pesan: text("pesan").notNull(),
    attendanceKey: text("attendance_key"),
    status: text("status", {
      enum: ["Antrean", "Terkirim", "Gagal", "Simulasi"],
    })
      .notNull()
      .default("Antrean"),
    providerResponse: text("provider_response"),
    retryCount: integer("retry_count").notNull().default(0),
    sentByUserId: text("sent_by_user_id"),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    sentAt: text("sent_at"),
  },
  (table) => [
    index("whatsapp_logs_student_idx").on(table.studentId),
    index("whatsapp_logs_status_idx").on(table.status),
    index("whatsapp_logs_created_at_idx").on(table.createdAt),
    index("whatsapp_logs_attendance_key_idx").on(table.attendanceKey),
    index("whatsapp_logs_execution_id_idx").on(table.executionId),
  ]
);

// --- Konfirmasi Pantauan Orang Tua (Fitur 13 - Monitoring Kehadiran Orang Tua) ---
export const parentAcknowledgements = sqliteTable(
  "parent_acknowledgements",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    studentId: text("student_id").notNull(),
    referenceType: text("reference_type", {
      enum: ["ABSENSI_ALFA", "PELANGGARAN", "CATATAN_WALI", "SURAT_PERINGATAN"],
    }).notNull(),
    referenceId: text("reference_id").notNull(),
    acknowledgedByName: text("acknowledged_by_name").notNull(),
    catatanOrangTua: text("catatan_orang_tua"),
    acknowledgedAt: text("acknowledged_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    uniqueIndex("parent_ack_unique_idx").on(
      table.studentId,
      table.referenceType,
      table.referenceId
    ),
    index("parent_ack_student_idx").on(table.studentId),
  ]
);

// --- Perpustakaan Digital: Katalog Buku & E-Book (Fitur 8) ---
export const libraryBooks = sqliteTable(
  "library_books",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    kodeBuku: text("kode_buku").notNull().unique(),
    isbn: text("isbn"),
    judul: text("judul").notNull(),
    penulis: text("penulis").notNull(),
    penerbit: text("penerbit"),
    tahunTerbit: integer("tahun_terbit"),
    kategori: text("kategori", {
      enum: ["Pelajaran", "Penerbangan", "Fiksi", "Referensi", "Umum"],
    })
      .notNull()
      .default("Umum"),
    jenisBuku: text("jenis_buku", {
      enum: ["Fisik", "E-Book", "Keduanya"],
    })
      .notNull()
      .default("Fisik"),
    lokasiRak: text("lokasi_rak"),
    stokTotal: integer("stok_total").notNull().default(1),
    stokTersedia: integer("stok_tersedia").notNull().default(1),
    deskripsi: text("deskripsi"),
    coverUrl: text("cover_url"),
    ebookUrl: text("ebook_url"),
    ebookStorageProvider: text("ebook_storage_provider", {
      enum: ["EXTERNAL", "BLOB_PRIVATE", "LOCAL"],
    }),
    ebookFileName: text("ebook_file_name"),
    status: text("status", { enum: ["Tersedia", "Tidak Aktif"] })
      .notNull()
      .default("Tersedia"),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    uniqueIndex("library_books_kode_idx").on(table.kodeBuku),
    index("library_books_kategori_idx").on(table.kategori),
    index("library_books_status_idx").on(table.status),
  ]
);

// --- Perpustakaan Digital: Sirkulasi Peminjaman & Denda (Fitur 8) ---
export const libraryLoans = sqliteTable(
  "library_loans",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    kodePeminjaman: text("kode_peminjaman").notNull().unique(),
    bookId: text("book_id").notNull(),
    borrowerUserId: text("borrower_user_id").notNull(),
    borrowerName: text("borrower_name").notNull(),
    borrowerType: text("borrower_type", {
      enum: ["SISWA", "GURU", "STAF"],
    }).notNull(),
    borrowerIdentity: text("borrower_identity").notNull(),
    borrowerKelas: text("borrower_kelas"),
    tanggalPinjam: text("tanggal_pinjam").notNull(),
    tanggalJatuhTempo: text("tanggal_jatuh_tempo").notNull(),
    tanggalKembali: text("tanggal_kembali"),
    status: text("status", {
      enum: ["Dipinjam", "Dikembalikan", "Terlambat", "Hilang"],
    })
      .notNull()
      .default("Dipinjam"),
    hariTerlambat: integer("hari_terlambat").notNull().default(0),
    dendaNominal: integer("denda_nominal").notNull().default(0),
    statusDenda: text("status_denda", {
      enum: ["Tidak Ada", "Belum Lunas", "Lunas", "Dibebaskan"],
    })
      .notNull()
      .default("Tidak Ada"),
    extendCount: integer("extend_count").notNull().default(0),
    catatan: text("catatan"),
    processedBy: text("processed_by").notNull(),
    processedByUserId: text("processed_by_user_id").notNull(),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    uniqueIndex("library_loans_kode_idx").on(table.kodePeminjaman),
    index("library_loans_book_idx").on(table.bookId),
    index("library_loans_user_idx").on(table.borrowerUserId),
    index("library_loans_status_idx").on(table.status),
    index("library_loans_due_idx").on(table.tanggalJatuhTempo),
  ]
);

// --- Perpustakaan Digital: Pengaturan Aturan Pinjam & Denda (Fitur 8) ---
export const librarySettings = sqliteTable("library_settings", {
  id: text("id").primaryKey().default("default"),
  dendaPerHari: integer("denda_per_hari").notNull().default(1000),
  lamaPinjamMaksHari: integer("lama_pinjam_maks_hari").notNull().default(7),
  maksBukuPerPeminjam: integer("maks_buku_per_peminjam").notNull().default(3),
  dendaBukuHilang: integer("denda_buku_hilang").notNull().default(50000),
  updatedBy: text("updated_by"),
  updatedAt: text("updated_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
});

// --- Learning Management System: Materi Pembelajaran (Fitur 10) ---
export const lmsMaterials = sqliteTable(
  "lms_materials",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    judul: text("judul").notNull(),
    deskripsi: text("deskripsi"),
    mapel: text("mapel").notNull(),
    kelas: text("kelas").notNull(),
    periode: text("periode").notNull(),
    teacherId: text("teacher_id"),
    teacherName: text("teacher_name").notNull(),
    createdByUserId: text("created_by_user_id").notNull(),
    tipeMateri: text("tipe_materi", {
      enum: ["Dokumen", "Video", "Tautan", "Teks"],
    })
      .notNull()
      .default("Dokumen"),
    kontenTeks: text("konten_teks"),
    fileUrl: text("file_url"),
    fileName: text("file_name"),
    fileSize: integer("file_size"),
    storageProvider: text("storage_provider", {
      enum: ["BLOB_PRIVATE", "LOCAL", "EXTERNAL"],
    }),
    videoUrl: text("video_url"),
    isPublished: integer("is_published", { mode: "boolean" })
      .notNull()
      .default(true),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    index("lms_materials_scope_idx").on(table.kelas, table.mapel, table.periode),
    index("lms_materials_teacher_idx").on(table.teacherId),
    index("lms_materials_published_idx").on(table.isPublished),
    index("lms_materials_created_idx").on(table.createdAt),
  ]
);

// --- Learning Management System: Penugasan Siswa (Fitur 10) ---
export const lmsAssignments = sqliteTable(
  "lms_assignments",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    judul: text("judul").notNull(),
    instruksi: text("instruksi").notNull(),
    mapel: text("mapel").notNull(),
    kelas: text("kelas").notNull(),
    periode: text("periode").notNull(),
    teacherId: text("teacher_id"),
    teacherName: text("teacher_name").notNull(),
    createdByUserId: text("created_by_user_id").notNull(),
    batasWaktu: text("batas_waktu").notNull(), // ISO-8601 WIB eksplisit (+07:00)
    izinkanTerlambat: integer("izinkan_terlambat", { mode: "boolean" })
      .notNull()
      .default(false),
    skorMaksimal: integer("skor_maksimal").notNull().default(100),
    lampiranUrl: text("lampiran_url"),
    lampiranNama: text("lampiran_nama"),
    lampiranSize: integer("lampiran_size"),
    lampiranStorageProvider: text("lampiran_storage_provider", {
      enum: ["BLOB_PRIVATE", "LOCAL", "EXTERNAL"],
    }),
    status: text("status", {
      enum: ["Aktif", "Ditutup", "Draf"],
    })
      .notNull()
      .default("Aktif"),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    index("lms_assignments_scope_idx").on(
      table.kelas,
      table.mapel,
      table.periode
    ),
    index("lms_assignments_teacher_idx").on(table.teacherId),
    index("lms_assignments_status_idx").on(table.status),
    index("lms_assignments_deadline_idx").on(table.batasWaktu),
  ]
);

// --- Learning Management System: Pengumpulan & Penilaian Tugas (Fitur 10) ---
export const lmsSubmissions = sqliteTable(
  "lms_submissions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assignmentId: text("assignment_id").notNull(),
    studentId: text("student_id").notNull(),
    catatanSiswa: text("catatan_siswa"),
    fileUrl: text("file_url"),
    fileName: text("file_name"),
    fileSize: integer("file_size"),
    storageProvider: text("storage_provider", {
      enum: ["BLOB_PRIVATE", "LOCAL", "EXTERNAL"],
    }),
    tautanJawaban: text("tautan_jawaban"),
    submittedAt: text("submitted_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    isLate: integer("is_late", { mode: "boolean" }).notNull().default(false),
    nilai: real("nilai"),
    umpanBalik: text("umpan_balik"),
    status: text("status", {
      enum: ["Dikumpulkan", "Terlambat", "Dinilai"],
    })
      .notNull()
      .default("Dikumpulkan"),
    gradedBy: text("graded_by"),
    gradedByUserId: text("graded_by_user_id"),
    gradedAt: text("graded_at"),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    uniqueIndex("lms_submissions_assignment_student_idx").on(
      table.assignmentId,
      table.studentId
    ),
    index("lms_submissions_assignment_idx").on(table.assignmentId),
    index("lms_submissions_student_idx").on(table.studentId),
    index("lms_submissions_status_idx").on(table.status),
  ]
);

// --- Mading dan Informasi Sekolah (Fitur 7) ---
export const madingPosts = sqliteTable(
  "mading_posts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    judul: text("judul").notNull(),
    slug: text("slug").notNull().unique(),
    kategori: text("kategori", {
      enum: [
        "Pengumuman Resmi",
        "Agenda Kegiatan",
        "Karya Literasi Siswa",
        "Prestasi Sekolah",
      ],
    }).notNull(),
    ringkasan: text("ringkasan").notNull(),
    konten: text("konten").notNull(),
    gambarSampul: text("gambar_sampul"),
    gambarStorageProvider: text("gambar_storage_provider", {
      enum: ["BLOB_PRIVATE", "LOCAL"],
    }),
    gambarPosterDetail: text("gambar_poster_detail"),
    gambarPosterDetailStorageProvider: text(
      "gambar_poster_detail_storage_provider",
      {
        enum: ["BLOB_PRIVATE", "LOCAL"],
      }
    ),
    tanggalAgenda: text("tanggal_agenda"), // YYYY-MM-DD
    lokasiAgenda: text("lokasi_agenda"),
    authorUserId: text("author_user_id").notNull(),
    authorName: text("author_name").notNull(),
    authorRole: text("author_role").notNull(),
    isPinned: integer("is_pinned", { mode: "boolean" })
      .notNull()
      .default(false),
    status: text("status", {
      enum: ["Draf", "Menunggu Moderasi", "Dipublikasikan", "Ditolak"],
    })
      .notNull()
      .default("Dipublikasikan"),
    catatanModerasi: text("catatan_moderasi"),
    moderatedBy: text("moderated_by"),
    moderatedByUserId: text("moderated_by_user_id"),
    moderatedAt: text("moderated_at"),
    broadcastedAt: text("broadcasted_at"),
    publishedAt: text("published_at"),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    uniqueIndex("mading_posts_slug_idx").on(table.slug),
    index("mading_posts_status_idx").on(table.status),
    index("mading_posts_kategori_idx").on(table.kategori),
    index("mading_posts_author_idx").on(table.authorUserId),
    index("mading_posts_pinned_published_idx").on(
      table.isPinned,
      table.publishedAt
    ),
  ]
);

// --- Feedback dan Evaluasi Guru: Periode Evaluasi (Fitur 11) ---
export const teacherEvaluationPeriods = sqliteTable(
  "teacher_evaluation_periods",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    namaPeriode: text("nama_periode").notNull(),
    periodeAkademik: text("periode_akademik").notNull(),
    tanggalMulai: text("tanggal_mulai").notNull(), // YYYY-MM-DD (WIB)
    tanggalSelesai: text("tanggal_selesai").notNull(), // YYYY-MM-DD (WIB)
    deskripsi: text("deskripsi"),
    isActive: integer("is_active", { mode: "boolean" })
      .notNull()
      .default(false),
    createdBy: text("created_by").notNull(),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    index("eval_periods_active_idx").on(table.isActive),
    index("eval_periods_periode_idx").on(table.periodeAkademik),
    index("eval_periods_dates_idx").on(
      table.tanggalMulai,
      table.tanggalSelesai
    ),
  ]
);

// --- Feedback dan Evaluasi Guru: Bank Pertanyaan Kuesioner (Fitur 11) ---
export const teacherEvaluationQuestions = sqliteTable(
  "teacher_evaluation_questions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    urutan: integer("urutan").notNull(),
    aspek: text("aspek", {
      enum: [
        "Penguasaan Materi",
        "Cara Mengajar",
        "Kedisiplinan dan Kehadiran",
        "Sikap dan Komunikasi",
      ],
    }).notNull(),
    pertanyaan: text("pertanyaan").notNull(),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    index("eval_questions_urutan_idx").on(table.urutan),
    index("eval_questions_active_idx").on(table.isActive),
    index("eval_questions_aspek_idx").on(table.aspek),
  ]
);

// --- Feedback dan Evaluasi Guru: Tanda Terima Pengisian Zero-Link (Fitur 11) ---
// Sengaja hanya mencatat bahwa siswa telah mengisi tanpa skor, saran, maupun responseId.
export const teacherEvaluationReceipts = sqliteTable(
  "teacher_evaluation_receipts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    evaluationPeriodId: text("evaluation_period_id").notNull(),
    studentId: text("student_id").notNull(),
    teacherId: text("teacher_id").notNull(),
    mapel: text("mapel").notNull(),
    submittedAt: text("submitted_at").notNull(), // YYYY-MM-DD (WIB, tanpa jam presisi)
  },
  (table) => [
    uniqueIndex("eval_receipts_unique_idx").on(
      table.evaluationPeriodId,
      table.studentId,
      table.teacherId,
      table.mapel
    ),
    index("eval_receipts_period_student_idx").on(
      table.evaluationPeriodId,
      table.studentId
    ),
    index("eval_receipts_period_teacher_idx").on(
      table.evaluationPeriodId,
      table.teacherId
    ),
    index("eval_receipts_student_idx").on(table.studentId),
    index("eval_receipts_teacher_idx").on(table.teacherId),
  ]
);

// --- Feedback dan Evaluasi Guru: Respons Kuesioner Murni Anonim Zero-Link (Fitur 11) ---
// STRICT ZERO PII: Tanpa studentId, tanpa userId, tanpa receiptId, tanpa IP address.
export const teacherEvaluationResponses = sqliteTable(
  "teacher_evaluation_responses",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    evaluationPeriodId: text("evaluation_period_id").notNull(),
    teacherId: text("teacher_id").notNull(),
    mapel: text("mapel").notNull(),
    kelas: text("kelas").notNull(),
    answersJson: text("answers_json").notNull(),
    rataRataSkor: real("rata_rata_skor").notNull(),
    saranAnonim: text("saran_anonim"),
    createdAt: text("created_at").notNull(), // YYYY-MM-DD (WIB, anti-timing correlation)
  },
  (table) => [
    index("eval_responses_period_idx").on(table.evaluationPeriodId),
    index("eval_responses_period_teacher_idx").on(
      table.evaluationPeriodId,
      table.teacherId
    ),
    index("eval_responses_period_teacher_mapel_idx").on(
      table.evaluationPeriodId,
      table.teacherId,
      table.mapel
    ),
    index("eval_responses_period_teacher_kelas_idx").on(
      table.evaluationPeriodId,
      table.teacherId,
      table.kelas
    ),
  ]
);

// ============================================================
// Type exports
// ============================================================
export type Student = typeof students.$inferSelect;
export type NewStudent = typeof students.$inferInsert;
export type Teacher = typeof teachers.$inferSelect;
export type NewTeacher = typeof teachers.$inferInsert;
export type AttendanceRecord = typeof attendance.$inferSelect;
export type NewAttendanceRecord = typeof attendance.$inferInsert;
export type SpkCriteriaRow = typeof spkCriteria.$inferSelect;
export type SpkScoreRow = typeof spkScores.$inferSelect;
export type SpkGradingCategoryRow = typeof spkGradingCategories.$inferSelect;
export type SpkPublishStatusRow = typeof spkPublishStatus.$inferSelect;
export type SpkResultRow = typeof spkResults.$inferSelect;
export type ViolationType = typeof violationTypes.$inferSelect;
export type NewViolationType = typeof violationTypes.$inferInsert;
export type StudentViolation = typeof studentViolations.$inferSelect;
export type NewStudentViolation = typeof studentViolations.$inferInsert;
export type WarningLetter = typeof warningLetters.$inferSelect;
export type NewWarningLetter = typeof warningLetters.$inferInsert;
export type StudentStatementLetter = typeof studentStatementLetters.$inferSelect;
export type NewStudentStatementLetter = typeof studentStatementLetters.$inferInsert;
export type CounselingSession = typeof counselingSessions.$inferSelect;
export type NewCounselingSession = typeof counselingSessions.$inferInsert;
export type StudentMonitoringLog = typeof studentMonitoringLogs.$inferSelect;
export type NewStudentMonitoringLog = typeof studentMonitoringLogs.$inferInsert;
export type DispensationLetter = typeof dispensationLetters.$inferSelect;
export type NewDispensationLetter = typeof dispensationLetters.$inferInsert;
export type HomeVisitLetter = typeof homeVisitLetters.$inferSelect;
export type NewHomeVisitLetter = typeof homeVisitLetters.$inferInsert;
export type CurriculumTarget = typeof curriculumTargets.$inferSelect;
export type NewCurriculumTarget = typeof curriculumTargets.$inferInsert;
export type StudentReportNote = typeof studentReportNotes.$inferSelect;
export type NewStudentReportNote = typeof studentReportNotes.$inferInsert;
export type ActivityLog = typeof activityLogs.$inferSelect;
export type NewActivityLog = typeof activityLogs.$inferInsert;
export type ExtracurricularRow = typeof extracurriculars.$inferSelect;
export type NewExtracurricularRow = typeof extracurriculars.$inferInsert;
export type ExtracurricularEnrollmentRow = typeof extracurricularEnrollments.$inferSelect;
export type NewExtracurricularEnrollmentRow = typeof extracurricularEnrollments.$inferInsert;
export type WhatsappSettings = typeof whatsappSettings.$inferSelect;
export type NewWhatsappSettings = typeof whatsappSettings.$inferInsert;
export type WhatsappAuthState = typeof whatsappAuthState.$inferSelect;
export type WhatsappSessionStatus = typeof whatsappSessionStatus.$inferSelect;
export type WhatsappTemplate = typeof whatsappTemplates.$inferSelect;
export type NewWhatsappTemplate = typeof whatsappTemplates.$inferInsert;
export type WhatsappLog = typeof whatsappLogs.$inferSelect;
export type NewWhatsappLog = typeof whatsappLogs.$inferInsert;
export type ParentAcknowledgement = typeof parentAcknowledgements.$inferSelect;
export type NewParentAcknowledgement = typeof parentAcknowledgements.$inferInsert;
export type LibraryBook = typeof libraryBooks.$inferSelect;
export type NewLibraryBook = typeof libraryBooks.$inferInsert;
export type LibraryLoan = typeof libraryLoans.$inferSelect;
export type NewLibraryLoan = typeof libraryLoans.$inferInsert;
export type LibrarySettingsRow = typeof librarySettings.$inferSelect;
export type LmsMaterial = typeof lmsMaterials.$inferSelect;
export type NewLmsMaterial = typeof lmsMaterials.$inferInsert;
export type LmsAssignment = typeof lmsAssignments.$inferSelect;
export type NewLmsAssignment = typeof lmsAssignments.$inferInsert;
export type LmsSubmission = typeof lmsSubmissions.$inferSelect;
export type NewLmsSubmission = typeof lmsSubmissions.$inferInsert;
export type MadingPost = typeof madingPosts.$inferSelect;
export type NewMadingPost = typeof madingPosts.$inferInsert;
export type TeacherEvaluationPeriod = typeof teacherEvaluationPeriods.$inferSelect;
export type NewTeacherEvaluationPeriod = typeof teacherEvaluationPeriods.$inferInsert;
export type TeacherEvaluationQuestion = typeof teacherEvaluationQuestions.$inferSelect;
export type NewTeacherEvaluationQuestion = typeof teacherEvaluationQuestions.$inferInsert;
export type TeacherEvaluationReceipt = typeof teacherEvaluationReceipts.$inferSelect;
export type NewTeacherEvaluationReceipt = typeof teacherEvaluationReceipts.$inferInsert;
export type TeacherEvaluationResponse = typeof teacherEvaluationResponses.$inferSelect;
export type NewTeacherEvaluationResponse = typeof teacherEvaluationResponses.$inferInsert;
