import "dotenv/config";
import { db } from "@/db";
import {
  academicYears,
  extracurriculars,
  extracurricularEnrollments,
  students,
  teachers,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { DEFAULT_PERIODE } from "@/lib/utils";

async function migrate() {
  console.log("Menyiapkan tabel Modul Ekstrakurikuler & Pengaturan Predikat...");
  await ensureExtracurricularTables();

  const [activeYear] = await db
    .select()
    .from(academicYears)
    .where(eq(academicYears.isActive, true))
    .limit(1);
  const periode = activeYear
    ? `${activeYear.tahunAjaran}-${activeYear.semester}`
    : DEFAULT_PERIODE;

  const existingEkskul = await db.select().from(extracurriculars).all();
  if (existingEkskul.length === 0) {
    const allTeachers = await db.select().from(teachers).all();
    const ahmad = allTeachers.find((t) => t.nip === "199005202012");
    const budi = allTeachers.find((t) => t.nip === "197601012005");
    const siti = allTeachers.find((t) => t.nip === "198203152008");

    const now = Date.now();
    const seededEkskul = await db
      .insert(extracurriculars)
      .values([
        {
          nama: "Pramuka",
          kategori: "Wajib",
          deskripsi:
            "Pendidikan kepramukaan, kepemimpinan, kedisiplinan, dan ketangguhan lapangan.",
          jadwal: "Sabtu, 08:00 sampai 10:30 WIB",
          lokasi: "Lapangan Utama SMK Penerbangan Dirgantara",
          pembinaUserId: ahmad?.userId || null,
          pembinaNama: ahmad?.namaLengkap || "Ahmad Fauzi, S.Pd.",
          kuota: 60,
          isOpenRegistration: true,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          nama: "Aeromodelling",
          kategori: "Sains dan Dirgantara",
          deskripsi:
            "Perakitan, uji aerodinamika, dan penerbang kendali pesawat model dirgantara.",
          jadwal: "Jumat, 14:00 sampai 16:30 WIB",
          lokasi: "Hangar Praktik Avionika",
          pembinaUserId: budi?.userId || null,
          pembinaNama: budi?.namaLengkap || "Budi Santoso, S.Pd.",
          kuota: 25,
          isOpenRegistration: true,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          nama: "Paskibra",
          kategori: "Kepemimpinan dan Sosial",
          deskripsi:
            "Pasukan pengibar bendera, latihan baris-berbaris, dan tata upacara sekolah.",
          jadwal: "Rabu, 15:00 sampai 17:00 WIB",
          lokasi: "Lapangan Upacara",
          pembinaUserId: ahmad?.userId || null,
          pembinaNama: ahmad?.namaLengkap || "Ahmad Fauzi, S.Pd.",
          kuota: 35,
          isOpenRegistration: true,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          nama: "Futsal",
          kategori: "Olahraga",
          deskripsi:
            "Pembinaan fisik, kerja sama tim, dan persiapan turnamen futsal antar SMK.",
          jadwal: "Selasa dan Kamis, 15:30 sampai 17:00 WIB",
          lokasi: "Lapangan Olahraga Sekolah",
          pembinaUserId: null,
          pembinaNama: "Tim Pembina Olahraga",
          kuota: 30,
          isOpenRegistration: true,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          nama: "English Aviation Club",
          kategori: "Seni dan Budaya",
          deskripsi:
            "Pengembangan komunikasi bahasa Inggris teknis dunia penerbangan dan debat.",
          jadwal: "Kamis, 14:30 sampai 16:00 WIB",
          lokasi: "Ruang Bahasa Lt. 2",
          pembinaUserId: siti?.userId || null,
          pembinaNama: siti?.namaLengkap || "Siti Rahayu, M.Pd.",
          kuota: 30,
          isOpenRegistration: true,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
      ])
      .returning();

    console.log(`Berhasil menambahkan ${seededEkskul.length} master ekstrakurikuler.`);

    // Tambahkan contoh keanggotaan & nilai untuk verifikasi langsung E-Rapor multi-ekskul
    const allStudents = await db.select().from(students).all();
    const andi = allStudents.find((s) => s.nis === "2024001");
    const dewi = allStudents.find((s) => s.nis === "2024002");
    const pramuka = seededEkskul.find((e) => e.nama === "Pramuka");
    const aero = seededEkskul.find((e) => e.nama === "Aeromodelling");
    const english = seededEkskul.find((e) => e.nama === "English Aviation Club");

    if (andi && pramuka && aero) {
      await db
        .insert(extracurricularEnrollments)
        .values([
          {
            extracurricularId: pramuka.id,
            studentId: andi.id,
            periode,
            status: "Disetujui",
            nilaiPredikat: "Sangat Baik",
            nilaiAngka: 92,
            keterangan:
              "Sangat aktif, disiplin, dan menunjukkan kepemimpinan menonjol dalam kegiatan Pramuka.",
            disetujuiOleh: pramuka.pembinaNama || "Pembina Ekskul",
            disetujuiAt: now,
            dinilaiOleh: pramuka.pembinaNama || "Pembina Ekskul",
            dinilaiAt: now,
            createdAt: now,
            updatedAt: now,
          },
          {
            extracurricularId: aero.id,
            studentId: andi.id,
            periode,
            status: "Disetujui",
            nilaiPredikat: "Baik",
            nilaiAngka: 86,
            keterangan:
              "Aktif berpartisipasi dalam perakitan dan uji terbang pesawat model Aeromodelling.",
            disetujuiOleh: aero.pembinaNama || "Pembina Ekskul",
            disetujuiAt: now,
            dinilaiOleh: aero.pembinaNama || "Pembina Ekskul",
            dinilaiAt: now,
            createdAt: now,
            updatedAt: now,
          },
          ...(dewi && english
            ? [
                {
                  extracurricularId: english.id,
                  studentId: dewi.id,
                  periode,
                  status: "Menunggu" as const,
                  createdAt: now,
                  updatedAt: now,
                },
              ]
            : []),
        ])
        .onConflictDoNothing();
      console.log("Berhasil menambahkan contoh keanggotaan dan nilai ekstrakurikuler.");
    }
  } else {
    console.log(
      `Master ekstrakurikuler sudah tersedia (${existingEkskul.length} data), lewati seed.`
    );
  }

  console.log("Migrasi selesai dengan sukses.");
}

migrate()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Migrasi gagal:", err);
    process.exit(1);
  });
