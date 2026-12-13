/**
 * Seed script — populates the database with default admin, teachers, students,
 * classes, subjects, and SPK criteria.
 *
 * Run: npx tsx src/db/seed.ts
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { username, admin } from "better-auth/plugins";
import * as schema from "./schema";
import * as authSchema from "./auth-schema";
import { eq } from "drizzle-orm";
import {
  DEFAULT_DEMO_RECIPIENTS,
  DEFAULT_SCHEDULE_NAME,
  DEFAULT_SENDER_NAME,
  DEFAULT_SENDER_PHONE,
  DEFAULT_TIMEZONE,
  DEFAULT_WHATSAPP_TEMPLATES,
} from "../lib/whatsapp";
import { getTodayWIB } from "../lib/utils";
import { DEFAULT_SAMPLE_LIBRARY_BOOKS, addDaysWib } from "../lib/library";
import * as dotenv from "dotenv";

// Load environment variables
dotenv.config();

// --- Setup Turso DB + Auth instance for seeding ---
const client = createClient({
  url: process.env.TURSO_DATABASE_URL!,
  authToken: process.env.TURSO_AUTH_TOKEN,
});
const db = drizzle(client, { schema: { ...schema, ...authSchema } });

const auth = betterAuth({
  baseURL: "http://localhost:3000",
  database: drizzleAdapter(db, { provider: "sqlite" }),
  emailAndPassword: { enabled: true, minPasswordLength: 4 },
  plugins: [username(), admin({ defaultRole: "user" })],
  user: {
    additionalFields: {
      appRole: {
        type: "string",
        required: false,
        defaultValue: "SISWA",
        input: true,
      },
    },
  },
});

async function seed() {
  console.log("🌱 Seeding database...\n");

  // ==========================================
  // ==========================================
  // 1. Create Core System & Admin Users
  // ==========================================
  console.log("👤 Creating Core System & Admin users...");

  // A. Superadmin
  try {
    const superUser = await auth.api.signUpEmail({
      body: {
        email: "superadmin@sekolah.id",
        password: "admin123",
        name: "Super Administrator SIMESA",
        username: "superadmin",
        appRole: "SUPERADMIN",
      },
    });
    await client.execute({
      sql: "UPDATE user SET role = ? WHERE id = ?",
      args: ["admin", superUser.user.id],
    });
    console.log(`   ✅ Superadmin : superadmin / admin123`);
  } catch {
    console.log(`   ⏭️ Superadmin already exists, skipping...`);
  }

  // B. Admin Sekolah
  try {
    const adminUser = await auth.api.signUpEmail({
      body: {
        email: "admin@sekolah.id",
        password: "admin123",
        name: "Administrator Sekolah",
        username: "admin001",
        appRole: "ADMIN",
      },
    });
    await client.execute({
      sql: "UPDATE user SET role = ? WHERE id = ?",
      args: ["admin", adminUser.user.id],
    });
    console.log(`   ✅ Admin       : admin001 / admin123`);
  } catch {
    console.log(`   ⏭️ Admin already exists, skipping...`);
  }

  // C. Kepala Sekolah
  try {
    await auth.api.signUpEmail({
      body: {
        email: "kepsek@sekolah.id",
        password: "kepsek123",
        name: "Drs. H. Mulyadi, M.M.",
        username: "kepsek01",
        appRole: "KEPALA_SEKOLAH",
      },
    });
    console.log(`   ✅ Kepsek      : kepsek01 / kepsek123 — Drs. H. Mulyadi, M.M.`);
  } catch {
    console.log(`   ⏭️ Kepsek already exists, skipping...`);
  }

  // D. Staf Perpustakaan
  try {
    await auth.api.signUpEmail({
      body: {
        email: "perpus@sekolah.id",
        password: "perpus123",
        name: "Nurul Hidayah, A.Md.",
        username: "perpus01",
        appRole: "STAF_PERPUS",
      },
    });
    console.log(`   ✅ Staf Perpus : perpus01 / perpus123 — Nurul Hidayah, A.Md.`);
  } catch {
    console.log(`   ⏭️ Staf Perpus already exists, skipping...`);
  }

  // E. Staf Sarpras
  try {
    await auth.api.signUpEmail({
      body: {
        email: "sarpras@sekolah.id",
        password: "sarpras123",
        name: "Bambang Irawan, S.T.",
        username: "sarpras01",
        appRole: "STAF_SARPRAS",
      },
    });
    console.log(`   ✅ Staf Sarpras: sarpras01 / sarpras123 — Bambang Irawan, S.T.`);
  } catch {
    console.log(`   ⏭️ Staf Sarpras already exists, skipping...`);
  }

  // F. Guru BK Murni
  try {
    const bkUser = await auth.api.signUpEmail({
      body: {
        email: "bk@sekolah.id",
        password: "198507102010",
        name: "Dra. Endang Lestari, S.Psi.",
        username: "198507102010",
        appRole: "GURU_BK",
      },
    });
    await db.insert(schema.teachers).values({
      userId: bkUser.user.id,
      nip: "198507102010",
      namaLengkap: "Dra. Endang Lestari, S.Psi.",
      status: "aktif",
    });
    console.log(`   ✅ Guru BK     : 198507102010 / 198507102010 — Dra. Endang Lestari, S.Psi.`);
  } catch {
    console.log(`   ⏭️ Guru BK already exists, skipping...`);
  }

  // ==========================================
  // 2. Create Teacher users + profiles + roles
  // ==========================================
  console.log("\n👨‍🏫 Creating Teacher users...");
  const teacherData = [
    {
      nip: "197601012005",
      nama: "Budi Santoso, S.Pd.",
      additionalRoles: [{ role: "WALI_KELAS", metadata: JSON.stringify({ kelas: "X-A" }) }],
    },
    {
      nip: "198203152008",
      nama: "Siti Rahayu, M.Pd.",
      additionalRoles: [
        { role: "WALI_KELAS", metadata: JSON.stringify({ kelas: "X-B" }) },
        { role: "GURU_BK" },
      ],
    },
    {
      nip: "199005202012",
      nama: "Ahmad Fauzi, S.Pd.",
      additionalRoles: [
        { role: "WALI_KELAS", metadata: JSON.stringify({ kelas: "XI-A" }) },
        { role: "PEMBINA_EKSKUL", metadata: JSON.stringify({ ekskul: "Pramuka" }) },
        { role: "GURU_PIKET" },
      ],
    },
  ];

  for (const t of teacherData) {
    let currentUserId: string | null = null;
    try {
      const user = await auth.api.signUpEmail({
        body: {
          email: `${t.nip}@sekolah.id`,
          password: t.nip,
          name: t.nama,
          username: t.nip,
          appRole: "GURU",
        },
      });
      currentUserId = user.user.id;

      await db.insert(schema.teachers).values({
        userId: currentUserId,
        nip: t.nip,
        namaLengkap: t.nama,
        status: "aktif",
      });

      console.log(`   ✅ Guru: ${t.nip} / ${t.nip} — ${t.nama}`);
    } catch {
      console.log(`   ⏭️ Guru ${t.nip} already exists, checking role assignments...`);
      const existing = await client.execute({
        sql: "SELECT id FROM user WHERE username = ?",
        args: [t.nip],
      });
      if (existing.rows.length > 0) {
        currentUserId = existing.rows[0].id as string;
      }
    }

    // Insert additional multi-roles if present
    if (currentUserId && t.additionalRoles) {
      for (const ar of t.additionalRoles) {
        const roleExists = await client.execute({
          sql: "SELECT id FROM user_roles WHERE user_id = ? AND role = ?",
          args: [currentUserId, ar.role],
        });
        if (roleExists.rows.length === 0) {
          await client.execute({
            sql: "INSERT INTO user_roles (id, user_id, role, metadata, created_at) VALUES (?, ?, ?, ?, ?)",
            args: [
              crypto.randomUUID(),
              currentUserId,
              ar.role,
              ar.metadata || null,
              Date.now(),
            ],
          });
          console.log(`      ↳ Ditambahkan peran: ${ar.role}`);
        }
      }
    }
  }

  // ==========================================
  // 3. Create Classes
  // ==========================================
  console.log("\n🏫 Creating Classes...");
  const kelasData = [
    { namaKelas: "X-A", tingkat: "X", waliKelas: "Budi Santoso, S.Pd." },
    { namaKelas: "X-B", tingkat: "X", waliKelas: "Siti Rahayu, M.Pd." },
    { namaKelas: "XI-A", tingkat: "XI", waliKelas: "Ahmad Fauzi, S.Pd." },
  ];

  for (const k of kelasData) {
    try {
      await db.insert(schema.classes).values(k);
      console.log(`   ✅ Kelas: ${k.namaKelas} — Wali: ${k.waliKelas}`);
    } catch {
      console.log(`   ⏭️ Kelas ${k.namaKelas} already exists, skipping...`);
    }
  }

  // ==========================================
  // 4. Subjects & Teacher Assignments
  // ==========================================
  console.log("\n📚 Creating Subjects & Assignments...");
  const allTeachers = await db.select().from(schema.teachers);
  
  const mapelData = [
    { namaMapel: "Matematika", nip: "197601012005", kelas: "X-A, XI-A" },
    { namaMapel: "Fisika", nip: "197601012005", kelas: "X-A, XI-A" },
    { namaMapel: "Bahasa Indonesia", nip: "198203152008", kelas: "X-B, XI-A" },
    { namaMapel: "Bahasa Inggris", nip: "198203152008", kelas: "X-B, XI-A" },
    { namaMapel: "IPA", nip: "199005202012", kelas: "X-A, X-B" },
  ];

  for (const m of mapelData) {
    const teacher = allTeachers.find((t) => t.nip === m.nip);
    try {
      await db.insert(schema.subjects).values({
        namaMapel: m.namaMapel,
        teacherId: teacher?.id || null,
        kelasDiampu: m.kelas,
      });
      console.log(`   ✅ Mapel: ${m.namaMapel} — ${teacher?.namaLengkap || "Unknown"} (${m.kelas})`);
    } catch {
      console.log(`   ⏭️ Mapel ${m.namaMapel} already exists, skipping...`);
    }
  }

  // ==========================================
  // 5. Create Student users + profiles
  // ==========================================
  console.log("\n🎓 Creating Student users...");
  const studentData = [
    // Kelas X-A
    { nis: "2024001", nama: "Andi Prasetyo", kelas: "X-A", jk: "L" as const },
    { nis: "2024002", nama: "Dewi Lestari", kelas: "X-A", jk: "P" as const },
    { nis: "2024003", nama: "Rizki Ramadhan", kelas: "X-A", jk: "L" as const },
    { nis: "2024004", nama: "Siti Nurhaliza", kelas: "X-A", jk: "P" as const },
    { nis: "2024005", nama: "Fajar Nugroho", kelas: "X-A", jk: "L" as const },
    // Kelas X-B
    { nis: "2024006", nama: "Putri Ayu Wulandari", kelas: "X-B", jk: "P" as const },
    { nis: "2024007", nama: "Muhammad Ilham", kelas: "X-B", jk: "L" as const },
    { nis: "2024008", nama: "Nadia Safitri", kelas: "X-B", jk: "P" as const },
    { nis: "2024009", nama: "Bima Sakti", kelas: "X-B", jk: "L" as const },
    { nis: "2024010", nama: "Anisa Rahma", kelas: "X-B", jk: "P" as const },
    // Kelas XI-A
    { nis: "2024011", nama: "Dimas Arya Pratama", kelas: "XI-A", jk: "L" as const },
    { nis: "2024012", nama: "Ratna Sari Dewi", kelas: "XI-A", jk: "P" as const },
    { nis: "2024013", nama: "Hendra Wijaya", kelas: "XI-A", jk: "L" as const },
    { nis: "2024014", nama: "Mega Puspita", kelas: "XI-A", jk: "P" as const },
    { nis: "2024015", nama: "Yoga Permana", kelas: "XI-A", jk: "L" as const },
  ];

  const createdStudentIds: { nis: string; studentId: string }[] = [];

  for (const s of studentData) {
    try {
      const user = await auth.api.signUpEmail({
        body: {
          email: `${s.nis}@siswa.sekolah.id`,
          password: s.nis, // default password = NIS
          name: s.nama,
          username: s.nis,
          appRole: "SISWA",
        },
      });

      const result = await db.insert(schema.students).values({
        userId: user.user.id,
        nis: s.nis,
        namaLengkap: s.nama,
        kelas: s.kelas,
        angkatan: "2024",
        jenisKelamin: s.jk,
        status: "aktif",
      }).returning();

      if (result[0]) {
        createdStudentIds.push({ nis: s.nis, studentId: result[0].id });
      }
      console.log(`   ✅ Siswa: ${s.nis} / ${s.nis} — ${s.nama} (${s.kelas})`);
    } catch {
      console.log(`   ⏭️ Siswa ${s.nis} already exists, skipping...`);
    }
  }

  // ==========================================
  // 6. SPK Criteria
  // ==========================================
  console.log("\n⚖️ Creating SPK Criteria...");
  const kriteria = [
    { namaKriteria: "Kehadiran", bobot: 30, tipe: "Otomatis" as const, deskripsi: "Persentase kehadiran siswa (otomatis dari data absensi)" },
    { namaKriteria: "Nilai Akademik", bobot: 25, tipe: "Manual" as const, deskripsi: "Rata-rata nilai akademik siswa" },
    { namaKriteria: "Kedisiplinan", bobot: 20, tipe: "Otomatis" as const, deskripsi: "Skor kedisiplinan siswa (otomatis dari poin aktif Buku Poin)" },
    { namaKriteria: "Sikap & Perilaku", bobot: 15, tipe: "Manual" as const, deskripsi: "Penilaian sikap dan perilaku di sekolah" },
    { namaKriteria: "Keaktifan", bobot: 10, tipe: "Manual" as const, deskripsi: "Keaktifan dalam kegiatan sekolah" },
  ];

  for (const k of kriteria) {
    try {
      await db.insert(schema.spkCriteria).values(k);
      console.log(`   ✅ Kriteria: ${k.namaKriteria} (${k.bobot}%)`);
    } catch {
      console.log(`   ⏭️ Kriteria ${k.namaKriteria} already exists, skipping...`);
    }
  }

  // ==========================================
  // 7. Academic Year
  // ==========================================
  console.log("\n📅 Creating Academic Year...");
  try {
    await db.insert(schema.academicYears).values({
      tahunAjaran: "2025/2026",
      semester: "Genap",
      isActive: true,
    });
    console.log("   ✅ 2025/2026 Genap (Active)");
  } catch {
    console.log("   ⏭️ Academic Year already exists, skipping...");
  }

  // ==========================================
  // 8. Grading Categories (Tugas, UTS, UAS)
  // ==========================================
  console.log("\n📦 Creating SPK Grading Categories...");
  const allDBCriteria = await db.select().from(schema.spkCriteria);
  const dbAcadCrit = allDBCriteria.find((c) => c.namaKriteria === "Nilai Akademik");

  if (dbAcadCrit) {
    const allClasses = await db.select().from(schema.classes);
    const allSubjectsList = await db.select().from(schema.subjects);

    for (const cls of allClasses) {
      const classSubjects = allSubjectsList.filter((s) => {
        const assigned = (s.kelasDiampu || "")
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean);
        return assigned.includes(cls.namaKelas);
      });

      for (const subj of classSubjects) {
        try {
          await db.insert(schema.spkGradingCategories).values({
            kelas: cls.namaKelas,
            criteriaId: dbAcadCrit.id,
            mapel: subj.namaMapel,
            categories: JSON.stringify(["Tugas", "UTS", "UAS"]),
            periode: "2025/2026-Genap",
          });
          console.log(`   ✅ Kategori Penilaian: ${cls.namaKelas} - ${subj.namaMapel} (Tugas, UTS, UAS)`);
        } catch {
          // skip duplicates
        }
      }
    }
  }

  // ==========================================
  // 9. Demo Attendance Data (Curriculum & Umum)
  // ==========================================
  console.log("\n📊 Creating demo attendance data...");
  const allStudentsList = await db.select().from(schema.students);
  const allSubjectsList = await db.select().from(schema.subjects);

  if (allStudentsList.length > 0) {
    // Generate attendance for last 10 school days
    const today = new Date();
    const schoolDays: string[] = [];
    const d = new Date(today.getTime());
    while (schoolDays.length < 10) {
      d.setDate(d.getDate() - 1);
      const dayOfWeek = d.getDay();
      if (dayOfWeek !== 0 && dayOfWeek !== 6) { // Skip weekends
        schoolDays.push(d.toISOString().split("T")[0]);
      }
    }
    schoolDays.sort();

    for (const student of allStudentsList) {
      const classSubjects = allSubjectsList.filter((s) => {
        const assigned = (s.kelasDiampu || "")
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean);
        return assigned.includes(student.kelas);
      });

      // Mapels to record: curriculum subjects
      const mapelsToRecord = classSubjects.map((s) => s.namaMapel);

      for (const mapel of mapelsToRecord) {
        for (const tanggal of schoolDays) {
          const rand = Math.random();
          const status = rand < 0.82 ? "Hadir" : rand < 0.89 ? "Izin" : rand < 0.95 ? "Sakit" : "Alfa";
          try {
            await db.insert(schema.attendance).values({
              studentId: student.id,
              tanggal,
              mapel,
              status,
              periode: "2025/2026-Genap",
            });
          } catch {
            // skip duplicates
          }
        }
      }
    }
    console.log(`   ✅ Generated attendance for ${allStudentsList.length} students across curriculum subjects`);
  }

  // ==========================================
  // 10. Demo SPK Scores (Per-Subject)
  // ==========================================
  console.log("\n🏆 Creating demo SPK scores with Tugas, UTS, UAS details...");
  if (allStudentsList.length > 0) {
    const allCriteria = await db.select().from(schema.spkCriteria);
    const academicCritRow = allCriteria.find((c) => c.namaKriteria === "Nilai Akademik");
    const nonAcadCritRows = allCriteria.filter((c) => c.tipe === "Manual" && c.namaKriteria !== "Nilai Akademik");

    for (const student of allStudentsList) {
      const classSubjects = allSubjectsList.filter((s) => {
        const assigned = (s.kelasDiampu || "")
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean);
        return assigned.includes(student.kelas);
      });

      const baseRankFactor = (parseInt(student.nis.slice(-2), 10) || 5) % 15;
      const studentBase = 88 - (baseRankFactor * 1.2);

      // Per-subject scores
      for (const subj of classSubjects) {
        // Academic (Tugas, UTS, UAS)
        if (academicCritRow) {
          const tugas = Math.min(99, Math.max(68, Math.round(studentBase + (Math.random() * 14 - 6))));
          const uts = Math.min(98, Math.max(65, Math.round(studentBase + (Math.random() * 12 - 6))));
          const uas = Math.min(100, Math.max(68, Math.round(studentBase + (Math.random() * 14 - 5))));
          const avg = Number(((tugas + uts + uas) / 3).toFixed(2));

          try {
            await db.insert(schema.spkScores).values({
              studentId: student.id,
              criteriaId: academicCritRow.id,
              mapel: subj.namaMapel,
              nilai: avg,
              details: JSON.stringify({ Tugas: tugas, UTS: uts, UAS: uas }),
              periode: "2025/2026-Genap",
            });
          } catch {
            // skip duplicates
          }
        }

        // Non-academic per subject
        for (const nac of nonAcadCritRows) {
          const val = Math.min(98, Math.max(70, Math.round(studentBase + (Math.random() * 12 - 5))));
          try {
            await db.insert(schema.spkScores).values({
              studentId: student.id,
              criteriaId: nac.id,
              mapel: subj.namaMapel,
              nilai: val,
              details: JSON.stringify({ Nilai: val }),
              periode: "2025/2026-Genap",
            });
          } catch {
            // skip duplicates
          }
        }
      }
    }
    console.log(`   ✅ Generated per-subject SPK scores for ${allStudentsList.length} students`);
  }

  // ==========================================
  // 8. Violation Types & Sample Disciplinary Records
  // ==========================================
  console.log("\n⚖️ Seeding Violation Types & Disciplinary Records...");
  const defaultViolationTypes = [
    {
      kode: "TATIB-01",
      namaPelanggaran: "Keterlambatan Masuk Sekolah (<15 menit)",
      kategori: "Ringan" as const,
      poinDefault: 5,
      deskripsiSanksi: "Teguran lisan & pembinaan disiplin apel pagi",
    },
    {
      kode: "TATIB-02",
      namaPelanggaran: "Atribut Seragam Tidak Lengkap (Topi/Dasi/Sepatu)",
      kategori: "Ringan" as const,
      poinDefault: 5,
      deskripsiSanksi: "Pembinaan kerapian siswa",
    },
    {
      kode: "TATIB-03",
      namaPelanggaran: "Rambut Tidak Rapi / Melebihi Batas Ketentuan",
      kategori: "Ringan" as const,
      poinDefault: 10,
      deskripsiSanksi: "Peringatan lisan & batas cukur 1x24 jam",
    },
    {
      kode: "TATIB-04",
      namaPelanggaran: "Makan/Minum Saat KBM Berlangsung Tanpa Izin",
      kategori: "Ringan" as const,
      poinDefault: 5,
      deskripsiSanksi: "Teguran langsung guru mapel",
    },
    {
      kode: "TATIB-05",
      namaPelanggaran: "Membuang Sampah Sembarangan di Koridor/Kelas",
      kategori: "Ringan" as const,
      poinDefault: 10,
      deskripsiSanksi: "Tugas kebersihan mandiri 30 menit",
    },
    {
      kode: "KBM-01",
      namaPelanggaran: "Meninggalkan Kelas Tanpa Izin (Bolos Jam Mapel)",
      kategori: "Sedang" as const,
      poinDefault: 25,
      deskripsiSanksi: "Bimbingan Wali Kelas & tugas refleksi disiplin",
    },
    {
      kode: "KBM-02",
      namaPelanggaran: "Penggunaan Gadget Non-Instruksional Saat KBM",
      kategori: "Sedang" as const,
      poinDefault: 20,
      deskripsiSanksi: "Penyitaan sementara sampai jam kepulangan",
    },
    {
      kode: "TATIB-06",
      namaPelanggaran: "Tidak Mengikuti Upacara Bendera / Apel Pagi",
      kategori: "Sedang" as const,
      poinDefault: 20,
      deskripsiSanksi: "Pembinaan kedisiplinan terarah",
    },
    {
      kode: "TATIB-07",
      namaPelanggaran: "Merokok / Membawa Rokok/Vape di Lingkungan Sekolah",
      kategori: "Sedang" as const,
      poinDefault: 40,
      deskripsiSanksi: "Penyitaan barang & pemanggilan orang tua",
    },
    {
      kode: "KDR-01",
      namaPelanggaran: "Perkelahian Fisik / Pemicu Konflik Antar Siswa",
      kategori: "Berat" as const,
      poinDefault: 75,
      deskripsiSanksi: "Skorsing akademik 3 hari & penerbitan SP resmi",
    },
    {
      kode: "KDR-02",
      namaPelanggaran: "Membawa Senjata Tajam / Barang Terlarang",
      kategori: "Berat" as const,
      poinDefault: 100,
      deskripsiSanksi: "Konferensi kasus dewan guru & sanksi berat",
    },
    {
      kode: "KDR-03",
      namaPelanggaran: "Tindakan Asusila / Perundungan (Bullying) Berat",
      kategori: "Berat" as const,
      poinDefault: 80,
      deskripsiSanksi: "Bimbingan mendalam BK & penerbitan SP tingkat lanjut",
    },
    {
      kode: "KDR-04",
      namaPelanggaran: "Pemalsuan Tanda Tangan Dokumen / Surat Izin",
      kategori: "Berat" as const,
      poinDefault: 60,
      deskripsiSanksi: "Pemanggilan orang tua & penerbitan SP",
    },
  ];

  const insertedTypes: Record<string, string> = {};
  for (const vt of defaultViolationTypes) {
    try {
      const [row] = await db
        .insert(schema.violationTypes)
        .values({
          ...vt,
          isActive: true,
        })
        .onConflictDoNothing()
        .returning();
      if (row) {
        insertedTypes[vt.kode] = row.id;
      }
    } catch {
      // ignore
    }
  }

  // Tarik ulang ID jika sudah ada sebelumnya
  const allVTypes = await db.select().from(schema.violationTypes);
  for (const t of allVTypes) {
    insertedTypes[t.kode] = t.id;
  }
  console.log(`   ✅ Seeded ${allVTypes.length} master violation types`);

  // Buat sample catatan pelanggaran untuk demonstrasi
  const allStuds = await db.select().from(schema.students);
  const andi = allStuds.find((s) => s.nis === "2024001");
  const rizki = allStuds.find((s) => s.nis === "2024003");
  const dimas = allStuds.find((s) => s.nis === "2024011");

  if (andi && insertedTypes["TATIB-01"]) {
    await db.insert(schema.studentViolations).values({
      studentId: andi.id,
      violationTypeId: insertedTypes["TATIB-01"],
      reportedBy: "Ahmad Fauzi, S.Pd. (Guru Piket)",
      tanggal: "2026-11-10",
      poin: 5,
      lokasi: "Gerbang Utama",
      keterangan: "Terlambat 8 menit karena kendala transportasi",
      status: "Selesai Dibina",
      tindakLanjut: "Diberi teguran lisan dan doa apel mandiri",
      periode: "2025/2026-Genap",
    }).catch(() => {});
  }

  if (rizki && insertedTypes["TATIB-02"] && insertedTypes["KBM-01"]) {
    await db.insert(schema.studentViolations).values([
      {
        studentId: rizki.id,
        violationTypeId: insertedTypes["TATIB-02"],
        reportedBy: "Budi Santoso, S.Pd.",
        tanggal: "2026-11-08",
        poin: 5,
        lokasi: "Ruang Kelas X-A",
        keterangan: "Tidak memakai sabuk logo resmi sekolah",
        status: "Tercatat",
        periode: "2025/2026-Genap",
      },
      {
        studentId: rizki.id,
        violationTypeId: insertedTypes["KBM-01"],
        reportedBy: "Ahmad Fauzi, S.Pd. (Guru Piket)",
        tanggal: "2026-11-12",
        poin: 25,
        lokasi: "Kantin Belakang",
        keterangan: "Meninggalkan jam pelajaran Matematika tanpa izin",
        status: "Diproses BK",
        tindakLanjut: "Dipanggil konseling BK sesi pembinaan lisan",
        periode: "2025/2026-Genap",
      },
    ]).catch(() => {});
  }

  if (dimas && insertedTypes["TATIB-07"] && insertedTypes["KBM-02"] && insertedTypes["TATIB-01"]) {
    await db.insert(schema.studentViolations).values([
      {
        studentId: dimas.id,
        violationTypeId: insertedTypes["TATIB-01"],
        reportedBy: "Ahmad Fauzi, S.Pd. (Guru Piket)",
        tanggal: "2026-11-04",
        poin: 5,
        lokasi: "Gerbang Depan",
        keterangan: "Terlambat hadir apel pagi",
        status: "Selesai Dibina",
        periode: "2025/2026-Genap",
      },
      {
        studentId: dimas.id,
        violationTypeId: insertedTypes["KBM-02"],
        reportedBy: "Siti Rahayu, M.Pd.",
        tanggal: "2026-11-07",
        poin: 20,
        lokasi: "Lab Komputer",
        keterangan: "Bermain game online saat praktikum berlangsung",
        status: "Tercatat",
        periode: "2025/2026-Genap",
      },
      {
        studentId: dimas.id,
        violationTypeId: insertedTypes["TATIB-07"],
        reportedBy: "Ahmad Fauzi, S.Pd. (Guru Piket)",
        tanggal: "2026-11-11",
        poin: 40,
        lokasi: "Toilet Gedung B",
        keterangan: "Ditemukan membawa rokok elektrik di area sekolah",
        status: "Diproses BK",
        tindakLanjut: "Rekomendasi penerbitan Surat Peringatan I",
        periode: "2025/2026-Genap",
      },
    ]).catch(() => {});

    // Sample warning letter SP 1 untuk Dimas (total poin: 65)
    await db.insert(schema.warningLetters).values({
      studentId: dimas.id,
      nomorSurat: "421.5/BP-001/SMKPD/XI/2026",
      tingkatSp: 1,
      totalPoinSaatSp: 65,
      tanggalTerbit: "2026-11-12",
      diterbitkanOleh: "Dra. Endang Lestari, S.Psi. (Guru BK)",
      statusPanggilan: "Menunggu Panggilan",
      catatanMediasi: "Jadwal pemanggilan orang tua direncanakan hari Senin, 17 November 2026 pukul 09.00 WIB",
    }).catch(() => {});
  }
  console.log(`   ✅ Seeded sample disciplinary records & warning letter`);

  // ==========================================
  // 7. Seed Sample Data Konseling BK & Dispensasi (Fitur 12)
  // ==========================================
  console.log("🤝 Seeding sample Counseling Sessions, Monitoring Logs, & Dispensations...");
  if (dimas && andi && rizki) {
    const endang = "Dra. Endang Lestari, S.Psi.";
    const budi = "Budi Santoso, S.Pd.";

    // Sesi 1: Dimas (Tindak lanjut SP 1 & rokok)
    await db.insert(schema.counselingSessions).values({
      studentId: dimas.id,
      counselorId: endang,
      tanggal: "2026-11-13",
      waktuMulai: "09:00",
      waktuSelesai: "09:45",
      kategori: "Kedisiplinan dan Sikap",
      jenisLayanan: "Konseling Perorangan",
      tingkatKerahasiaan: "Umum",
      pokokMasalah: "Pembinaan terkait kepemilikan rokok elektrik dan pelanggaran tata tertib sekolah",
      pendekatanKonseling: "Konseling motivasi diri dan komitmen tertulis perubahan perilaku",
      hasilKonseling: "Siswa mengakui kesalahan dan berjanji tidak mengulangi serta bersedia didampingi orang tua",
      tindakLanjut: "Pertemuan bersama orang tua dan evaluasi perilaku sepekan ke depan",
      statusKasus: "Dalam Pemantauan",
    }).catch(() => {});

    // Sesi 2: Andi (Konsultasi Karir & Magang Penerbangan)
    await db.insert(schema.counselingSessions).values({
      studentId: andi.id,
      counselorId: endang,
      tanggal: "2026-11-15",
      waktuMulai: "10:15",
      waktuSelesai: "11:00",
      kategori: "Karir dan Masa Depan",
      jenisLayanan: "Konseling Perorangan",
      tingkatKerahasiaan: "Umum",
      pokokMasalah: "Konsultasi pemilihan mitra magang industri pesawat dan persiapan sertifikasi",
      pendekatanKonseling: "Eksplorasi minat dan pemetaan kompetensi keahlian teknik kedirgantaraan",
      hasilKonseling: "Siswa memilih fokus pada perawatan instrumen pesawat dan siap menyusun portofolio",
      tindakLanjut: "Penyerahan berkas portofolio mandiri kepada guru kejuruan",
      statusKasus: "Selesai",
    }).catch(() => {});

    // Sesi 3: Rizki (Pribadi & Motivasi Belajar)
    await db.insert(schema.counselingSessions).values({
      studentId: rizki.id,
      counselorId: endang,
      tanggal: "2026-11-16",
      waktuMulai: "08:30",
      waktuSelesai: "09:15",
      kategori: "Pribadi dan Sosial",
      jenisLayanan: "Konseling Perorangan",
      tingkatKerahasiaan: "Rahasia",
      pokokMasalah: "Kesulitan konsentrasi belajar karena masalah pribadi di lingkungan pertemanan",
      pendekatanKonseling: "Pendekatan konseling berpusat pada pribadi (client-centered)",
      hasilKonseling: "Siswa merasa lebih tenang dan memahami batasan relasi yang sehat",
      tindakLanjut: "Sesi konseling lanjutan hari Kamis jam istirahat pertama",
      statusKasus: "Dalam Pemantauan",
    }).catch(() => {});

    // Log Pemantauan Siswa
    await db.insert(schema.studentMonitoringLogs).values([
      {
        studentId: dimas.id,
        recordedBy: budi,
        tanggal: "2026-11-14",
        aspekPengamatan: "Kedisiplinan dan Sikap",
        catatanPerkembangan: "Dimas hadir tepat waktu dan duduk di barisan depan selama pelajaran berlangsung",
        rekomendasi: "Berikan apresiasi positif atas kedisiplinan yang mulai membaik",
      },
      {
        studentId: andi.id,
        recordedBy: budi,
        tanggal: "2026-11-15",
        aspekPengamatan: "Motivasi Belajar",
        catatanPerkembangan: "Sangat aktif dalam diskusi kelompok dan antusias mempelajari materi baru",
        rekomendasi: "Diberi tugas pengayaan materi lanjutan",
      },
      {
        studentId: rizki.id,
        recordedBy: endang,
        tanggal: "2026-11-16",
        aspekPengamatan: "Interaksi Sosial",
        catatanPerkembangan: "Mulai terbuka berinteraksi dengan teman sekelas dan tidak menyendiri lagi",
        rekomendasi: "Dorong keterlibatan dalam kegiatan ekstrakurikuler",
      },
    ]).catch(() => {});

    // Sample Surat Dispensasi Izin Meninggalkan Kelas
    await db.insert(schema.dispensationLetters).values([
      {
        studentId: dimas.id,
        nomorSurat: "001-DSP-SMK-DIRGANTARA-XI-2026",
        tanggal: "2026-11-13",
        jamMulai: "09:00",
        jamSelesai: "09:45",
        keperluan: "Bimbingan Konseling",
        keterangan: "Mengikuti sesi bimbingan konseling dan pembinaan karakter di Ruang BK",
        diterbitkanOleh: endang,
        statusDispensasi: "Selesai",
      },
      {
        studentId: rizki.id,
        nomorSurat: "002-DSP-SMK-DIRGANTARA-XI-2026",
        tanggal: "2026-11-17",
        jamMulai: "08:30",
        jamSelesai: "10:00",
        keperluan: "Pemeriksaan Kesehatan di UKS",
        keterangan: "Mengalami demam saat jam pelajaran berlangsung dan beristirahat di ruang UKS",
        diterbitkanOleh: "Ahmad Fauzi, S.Pd. (Guru Piket)",
        statusDispensasi: "Aktif",
      },
    ]).catch(() => {});

    console.log(`   ✅ Seeded sample counseling sessions, logs, and dispensation letters`);
  }

  // ==========================================
  // 10. Master Ekstrakurikuler & Keanggotaan
  // ==========================================
  const existingEkskulRows = await db.select().from(schema.extracurriculars);
  if (existingEkskulRows.length === 0) {
    const ahmadTeacher = allTeachers.find((t) => t.nip === "199005202012");
    const budiTeacher = allTeachers.find((t) => t.nip === "197601012005");
    const nowMs = Date.now();
    await db
      .insert(schema.extracurriculars)
      .values([
        {
          nama: "Pramuka",
          kategori: "Wajib",
          deskripsi: "Pendidikan kepramukaan, kepemimpinan, dan kedisiplinan.",
          jadwal: "Sabtu, 08:00 sampai 10:30 WIB",
          lokasi: "Lapangan Utama",
          pembinaUserId: ahmadTeacher?.userId || null,
          pembinaNama: ahmadTeacher?.namaLengkap || "Ahmad Fauzi, S.Pd.",
          kuota: 60,
          isOpenRegistration: true,
          isActive: true,
          createdAt: nowMs,
          updatedAt: nowMs,
        },
        {
          nama: "Aeromodelling",
          kategori: "Sains dan Dirgantara",
          deskripsi: "Perakitan dan uji aerodinamika pesawat model dirgantara.",
          jadwal: "Jumat, 14:00 sampai 16:30 WIB",
          lokasi: "Hangar Praktik Avionika",
          pembinaUserId: budiTeacher?.userId || null,
          pembinaNama: budiTeacher?.namaLengkap || "Budi Santoso, S.Pd.",
          kuota: 25,
          isOpenRegistration: true,
          isActive: true,
          createdAt: nowMs,
          updatedAt: nowMs,
        },
        {
          nama: "Paskibra",
          kategori: "Kepemimpinan dan Sosial",
          deskripsi: "Latihan baris-berbaris dan tata upacara bendera sekolah.",
          jadwal: "Rabu, 15:00 sampai 17:00 WIB",
          lokasi: "Lapangan Upacara",
          pembinaUserId: ahmadTeacher?.userId || null,
          pembinaNama: ahmadTeacher?.namaLengkap || "Ahmad Fauzi, S.Pd.",
          kuota: 35,
          isOpenRegistration: true,
          isActive: true,
          createdAt: nowMs,
          updatedAt: nowMs,
        },
      ])
      .catch(() => {});
    console.log(`   ✅ Seeded sample extracurriculars`);
  }

  // ==========================================
  // 11. WhatsApp Bot Default Settings, Templates & Demo Contacts
  // ==========================================
  console.log("\n📱 Seeding WhatsApp Bot defaults & demo parent contacts...");
  const nowIso = new Date().toISOString();
  await db
    .insert(schema.whatsappSettings)
    .values({
      id: "default",
      senderName: DEFAULT_SENDER_NAME,
      senderPhone: DEFAULT_SENDER_PHONE,
      providerMode: "SIMULATION",
      triggerMode: "HYBRID",
      autoScheduleEnabled: true,
      scheduledTime: "09:30",
      scheduledDays: "[1,2,3,4,5]",
      timezone: DEFAULT_TIMEZONE,
      notifyStatuses: '["Alfa"]',
      activeTemplateKode: "PRESENSI_HARIAN",
      vercelScheduleName: DEFAULT_SCHEDULE_NAME,
      messageDelayMs: 3000,
      quietHoursStart: "20:00",
      quietHoursEnd: "06:00",
      retryLimit: 3,
      updatedAt: nowIso,
    })
    .onConflictDoNothing()
    .catch(() => {});

  await db
    .insert(schema.whatsappSessionStatus)
    .values({
      id: "default",
      status: "DISCONNECTED",
      requestedAction: "NONE",
      updatedAt: nowIso,
    })
    .onConflictDoNothing()
    .catch(() => {});

  for (const tpl of DEFAULT_WHATSAPP_TEMPLATES) {
    await db
      .insert(schema.whatsappTemplates)
      .values({
        kode: tpl.kode,
        nama: tpl.nama,
        kategori: tpl.kategori,
        isiTemplate: tpl.isiTemplate,
        isActive: true,
        updatedAt: nowIso,
      })
      .onConflictDoNothing()
      .catch(() => {});
  }

  for (const demo of DEFAULT_DEMO_RECIPIENTS) {
    const existing = await db
      .select()
      .from(schema.students)
      .where(eq(schema.students.nis, demo.nis))
      .limit(1);
    if (existing[0] && !existing[0].namaOrtu && !existing[0].noWaOrtu) {
      await db
        .update(schema.students)
        .set({
          namaOrtu: demo.namaOrtu,
          noWaOrtu: demo.noWaOrtu,
          waOptIn: true,
        })
        .where(eq(schema.students.id, existing[0].id));
      console.log(
        `   ✅ Kontak WA Ortu Demo: ${existing[0].namaLengkap} (${demo.nis}) -> ${demo.namaOrtu} (${demo.noWaOrtu})`
      );
    }
  }

  // ==========================================
  // 12. Perpustakaan Digital (Fitur 8)
  // ==========================================
  console.log("\n📚 Seeding Perpustakaan Digital defaults & sample books...");
  await db
    .insert(schema.librarySettings)
    .values({
      id: "default",
      dendaPerHari: 1000,
      lamaPinjamMaksHari: 7,
      maksBukuPerPeminjam: 3,
      dendaBukuHilang: 50000,
      updatedBy: "Sistem Seed",
      updatedAt: nowIso,
    })
    .onConflictDoNothing()
    .catch(() => {});

  const existingLibraryBooks = await db.select().from(schema.libraryBooks);
  if (existingLibraryBooks.length === 0) {
    const sampleBooks = DEFAULT_SAMPLE_LIBRARY_BOOKS.map((book) => ({
      kodeBuku: book.kodeBuku,
      isbn: book.isbn,
      judul: book.judul,
      penulis: book.penulis,
      penerbit: book.penerbit,
      tahunTerbit: book.tahunTerbit,
      kategori: book.kategori,
      jenisBuku: book.jenisBuku,
      lokasiRak: book.lokasiRak,
      stokTotal: book.stokTotal,
      stokTersedia: book.stokTotal,
      deskripsi: book.deskripsi,
      ebookUrl: null,
      ebookStorageProvider: null,
      ebookFileName: book.ebookFileName ?? null,
      status: "Tersedia" as const,
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    const insertedBooks = await db
      .insert(schema.libraryBooks)
      .values(sampleBooks)
      .returning();

    const bookAero = insertedBooks.find((b) => b.kodeBuku === "BK-PNB-001");
    const bookAvionika = insertedBooks.find((b) => b.kodeBuku === "BK-PNB-002");
    const todayWib = getTodayWIB();
    const andiStudent = allStuds.find((s) => s.nis === "2024001");
    const dewiStudent = allStuds.find((s) => s.nis === "2024002");

    if (bookAero && andiStudent) {
      await db
        .insert(schema.libraryLoans)
        .values({
          kodePeminjaman: `PJM-${todayWib.replace(/-/g, "")}-001`,
          bookId: bookAero.id,
          borrowerUserId: andiStudent.userId,
          borrowerName: andiStudent.namaLengkap,
          borrowerType: "SISWA",
          borrowerIdentity: andiStudent.nis,
          borrowerKelas: andiStudent.kelas,
          tanggalPinjam: addDaysWib(todayWib, -2),
          tanggalJatuhTempo: addDaysWib(todayWib, 5),
          status: "Dipinjam",
          hariTerlambat: 0,
          dendaNominal: 0,
          statusDenda: "Tidak Ada",
          catatan: "Peminjaman praktikum aerodinamika",
          processedBy: "Nurul Hidayah, A.Md.",
          processedByUserId: "seed-perpus",
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .onConflictDoNothing()
        .catch(() => {});
      await db
        .update(schema.libraryBooks)
        .set({ stokTersedia: Math.max(0, bookAero.stokTotal - 1) })
        .where(eq(schema.libraryBooks.id, bookAero.id))
        .catch(() => {});
    }

    if (bookAvionika && dewiStudent) {
      await db
        .insert(schema.libraryLoans)
        .values({
          kodePeminjaman: `PJM-${todayWib.replace(/-/g, "")}-002`,
          bookId: bookAvionika.id,
          borrowerUserId: dewiStudent.userId,
          borrowerName: dewiStudent.namaLengkap,
          borrowerType: "SISWA",
          borrowerIdentity: dewiStudent.nis,
          borrowerKelas: dewiStudent.kelas,
          tanggalPinjam: addDaysWib(todayWib, -10),
          tanggalJatuhTempo: addDaysWib(todayWib, -3),
          status: "Dipinjam",
          hariTerlambat: 0,
          dendaNominal: 0,
          statusDenda: "Tidak Ada",
          catatan: "Referensi tugas avionika kelas X-A",
          processedBy: "Nurul Hidayah, A.Md.",
          processedByUserId: "seed-perpus",
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .onConflictDoNothing()
        .catch(() => {});
      await db
        .update(schema.libraryBooks)
        .set({ stokTersedia: Math.max(0, bookAvionika.stokTotal - 1) })
        .where(eq(schema.libraryBooks.id, bookAvionika.id))
        .catch(() => {});
    }

    console.log(`   ✅ Seeded 8 library books & 2 sample loan records`);
  }

  // ==========================================
  // 13. Learning Management System (Fitur 10)
  // ==========================================
  const existingLmsMats = await db.select().from(schema.lmsMaterials);
  if (existingLmsMats.length === 0) {
    console.log("📘 Seeding sample LMS Materials, Assignments, and Submissions...");
    const budiTeacher = allTeachers.find((t) => t.nip === "197601012005");
    const sitiTeacher = allTeachers.find((t) => t.nip === "198203152008");
    const allStudsForLms = await db.select().from(schema.students);
    const andiLms = allStudsForLms.find((s) => s.nis === "2024001");
    const dewiLms = allStudsForLms.find((s) => s.nis === "2024002");
    const nowIsoLms = new Date().toISOString();
    const todayWibLms = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const shiftDateWib = (baseYmd: string, deltaDays: number) => {
      const [y, m, d] = baseYmd.split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
      return dt.toISOString().slice(0, 10);
    };

    await db.insert(schema.lmsMaterials).values([
      {
        judul: "Ringkasan Modul Dasar Aljabar dan Trigonometri Penerbangan",
        deskripsi:
          "Bahan bacaan inti penerapan sudut elevasi, sinus, dan kosinus dalam navigasi pesawat udara.",
        mapel: "Matematika",
        kelas: "X-A",
        periode: "2025/2026-Genap",
        teacherId: budiTeacher?.id || null,
        teacherName: budiTeacher?.namaLengkap || "Budi Santoso, S.Pd.",
        createdByUserId: budiTeacher?.userId || "seed-guru",
        tipeMateri: "Teks",
        kontenTeks:
          "1. Konsep Sudut Elevasi dan Depresi\nDalam penerbangan dasar, perhitungan jarak pandang landasan pacu memanfaatkan perbandingan trigonometri siku-siku (sin, cos, tan).\n\n2. Contoh Penerapan\nApabila pesawat mendekati landasan pada sudut luncur 3 derajat dari ketinggian 300 meter, jarak horizontal dapat dihitung melalui rumus d = h / tan(3 derajat).\n\n3. Latihan Mandiri\nCatat seluruh langkah perhitungan pada buku catatan dan siapkan pertanyaan untuk diskusi tatap muka berikutnya.",
        isPublished: true,
        createdAt: nowIsoLms,
        updatedAt: nowIsoLms,
      },
      {
        judul: "Video Penjelasan Prinsip Aerodinamika dan Gaya Angkat Sayap",
        deskripsi:
          "Simak video konsep hukum Bernoulli serta pengaruh sudut serang (angle of attack) terhadap lift.",
        mapel: "Matematika",
        kelas: "X-A",
        periode: "2025/2026-Genap",
        teacherId: budiTeacher?.id || null,
        teacherName: budiTeacher?.namaLengkap || "Budi Santoso, S.Pd.",
        createdByUserId: budiTeacher?.userId || "seed-guru",
        tipeMateri: "Video",
        videoUrl: "https://www.youtube.com/watch?v=Gg0TXNXgz-w",
        storageProvider: "EXTERNAL",
        isPublished: true,
        createdAt: nowIsoLms,
        updatedAt: nowIsoLms,
      },
      {
        judul: "Referensi Tata Bahasa Baku dan Surat Dinas Sekolah",
        deskripsi:
          "Tautan pedoman resmi EYD V untuk penyusunan laporan praktik kerja industri siswa.",
        mapel: "Bahasa Indonesia",
        kelas: "X-A",
        periode: "2025/2026-Genap",
        teacherId: sitiTeacher?.id || null,
        teacherName: sitiTeacher?.namaLengkap || "Siti Rahayu, M.Pd.",
        createdByUserId: sitiTeacher?.userId || "seed-guru",
        tipeMateri: "Tautan",
        videoUrl: "https://ejaan.kemdikbud.go.id/",
        storageProvider: "EXTERNAL",
        isPublished: true,
        createdAt: nowIsoLms,
        updatedAt: nowIsoLms,
      },
    ]);

    const [asgAktif, asgTerlambat] = await db
      .insert(schema.lmsAssignments)
      .values([
        {
          judul: "Tugas 1: Perhitungan Trigonometri Navigasi Dasar",
          instruksi:
            "Selesaikan 5 soal perhitungan sudut elevasi dan jarak tempuh pendaratan pesawat. Unggah hasil pekerjaan dalam format PDF atau foto tulisan tangan yang jelas, atau tuliskan ringkasan jawaban pada kolom catatan.",
          mapel: "Matematika",
          kelas: "X-A",
          periode: "2025/2026-Genap",
          teacherId: budiTeacher?.id || null,
          teacherName: budiTeacher?.namaLengkap || "Budi Santoso, S.Pd.",
          createdByUserId: budiTeacher?.userId || "seed-guru",
          batasWaktu: `${shiftDateWib(todayWibLms, 5)}T23:59:00+07:00`,
          izinkanTerlambat: true,
          skorMaksimal: 100,
          status: "Aktif",
          createdAt: nowIsoLms,
          updatedAt: nowIsoLms,
        },
        {
          judul: "Tugas Ringkasan Struktur Teks Laporan Hasil Observasi",
          instruksi:
            "Susun ringkasan struktur teks laporan observasi hangar praktik sebanyak 2 paragraf sesuai pedoman EYD V.",
          mapel: "Bahasa Indonesia",
          kelas: "X-A",
          periode: "2025/2026-Genap",
          teacherId: sitiTeacher?.id || null,
          teacherName: sitiTeacher?.namaLengkap || "Siti Rahayu, M.Pd.",
          createdByUserId: sitiTeacher?.userId || "seed-guru",
          batasWaktu: `${shiftDateWib(todayWibLms, 7)}T21:00:00+07:00`,
          izinkanTerlambat: false,
          skorMaksimal: 100,
          status: "Aktif",
          createdAt: nowIsoLms,
          updatedAt: nowIsoLms,
        },
      ])
      .returning();

    if (asgAktif && andiLms && dewiLms) {
      await db
        .insert(schema.lmsSubmissions)
        .values([
          {
            assignmentId: asgAktif.id,
            studentId: andiLms.id,
            catatanSiswa:
              "Seluruh 5 soal telah diselesaikan dengan metode perbandingan trigonometri siku-siku dan dicek ulang.",
            submittedAt: nowIsoLms,
            isLate: false,
            nilai: 92,
            umpanBalik:
              "Langkah perhitungan sangat rapi dan satuan sudah konsisten. Pertahankan ketelitian pada soal nomor 4.",
            status: "Dinilai",
            gradedBy: budiTeacher?.namaLengkap || "Budi Santoso, S.Pd.",
            gradedByUserId: budiTeacher?.userId || "seed-guru",
            gradedAt: nowIsoLms,
            updatedAt: nowIsoLms,
          },
          {
            assignmentId: asgAktif.id,
            studentId: dewiLms.id,
            catatanSiswa:
              "Sudah menyelesaikan seluruh latihan sudut elevasi dan melampirkan tautan catatan digital.",
            tautanJawaban: "https://docs.google.com/document/d/contoh-jawaban-dewi",
            submittedAt: nowIsoLms,
            isLate: false,
            status: "Dikumpulkan",
            updatedAt: nowIsoLms,
          },
        ])
        .onConflictDoNothing()
        .catch(() => {});
    }
    if (asgTerlambat && andiLms) {
      // Biarkan Andi belum mengumpulkan tugas kedua agar terlihat di tab Tugas Aktif
    }

    console.log(`   ✅ Seeded 3 LMS materials, 2 assignments, and 2 sample submissions`);
  }

  // ==========================================
  // Done
  // ==========================================
  console.log("\n✨ Seeding complete!\n");
  console.log("=== LOGIN CREDENTIALS ===");
  console.log("Superadmin   : superadmin / admin123");
  console.log("Admin        : admin001 / admin123");
  console.log("Kepala Sekolah : kepsek01 / kepsek123");
  console.log("Guru (Wali)  : 197601012005 / 197601012005 (Budi Santoso, S.Pd.)");
  console.log("Guru (+BK)   : 198203152008 / 198203152008 (Siti Rahayu, M.Pd.)");
  console.log("Guru (+Ekskul/Piket) : 199005202012 / 199005202012 (Ahmad Fauzi, S.Pd.)");
  console.log("Guru BK Murni: 198507102010 / 198507102010 (Dra. Endang Lestari)");
  console.log("Staf Perpus  : perpus01 / perpus123");
  console.log("Staf Sarpras : sarpras01 / sarpras123");
  console.log("Siswa & Ortu : 2024001 / 2024001 (Andi Prasetyo, X-A)");
  console.log("Siswa & Ortu : 2024002 / 2024002 (Dewi Lestari, X-A)");
  console.log("...dan 13 siswa lainnya (NIS = password)");
  console.log("=========================\n");
}

seed().catch((err) => {
  console.error("❌ Seed failed:", err);
  process.exit(1);
});
