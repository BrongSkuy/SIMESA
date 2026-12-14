/**
 * Seeder khusus Mading dan Informasi Sekolah (Fitur 7).
 * Dapat dijalankan mandiri (`npx tsx src/db/seed-mading.ts`) maupun dipanggil dari `src/db/seed.ts`.
 */
import "dotenv/config";
import { db } from "./index";
import * as schema from "./schema";
import * as authSchema from "./auth-schema";
import { ensureMadingTables } from "../lib/mading-db";
import { getTodayWIB } from "../lib/utils";
import { addDaysWib } from "../lib/library";

export async function seedMadingDefaults(): Promise<{ inserted: number }> {
  await ensureMadingTables();

  const existing = await db.select({ id: schema.madingPosts.id }).from(schema.madingPosts);
  if (existing.length > 0) {
    console.log(`   ⏭️ Mading posts already seeded (${existing.length} posts), skipping...`);
    return { inserted: 0 };
  }

  const todayWib = getTodayWIB();
  const nowIso = new Date().toISOString();
  const allUsers = await db.select().from(authSchema.user);
  const adminUser =
    allUsers.find((u) => u.username === "admin001") ||
    allUsers.find((u) => u.appRole === "ADMIN" || u.appRole === "SUPERADMIN");
  const kepsekUser = allUsers.find((u) => u.username === "kepsek01");
  const guruUser = allUsers.find((u) => u.username === "197601012005");
  const andiUser = allUsers.find((u) => u.username === "2024001");
  const dewiUser = allUsers.find((u) => u.username === "2024002");

  const seedMadingRows: schema.NewMadingPost[] = [
    {
      judul:
        "Jadwal Penilaian Akhir Semester Genap dan Tata Tertib Pelaksanaan Ujian",
      slug: "jadwal-penilaian-akhir-semester-genap-dan-tata-tertib-ujian",
      kategori: "Pengumuman Resmi",
      ringkasan:
        "Penilaian Akhir Semester Genap akan dilaksanakan mulai pekan depan. Seluruh siswa wajib hadir 15 menit sebelum bel ujian berbunyi dan membawa kartu peserta resmi.",
      konten:
        "Kepada seluruh siswa dan orang tua wali SMK Penerbangan Dirghantara,\n\nDengan ini disampaikan bahwa Penilaian Akhir Semester (PAS) Genap Tahun Ajaran 2025-2026 akan dilaksanakan secara serentak pada ruang ujian yang telah ditetapkan oleh panitia kurikulum.\n\nBeberapa ketentuan utama yang wajib dipatuhi seluruh siswa selama pelaksanaan ujian:\n1. Hadir di lingkungan sekolah paling lambat pukul 07.00 WIB dengan mengenakan seragam lengkap sesuai jadwal harian.\n2. Membawa kartu peserta ujian yang telah disahkan wali kelas serta perlengkapan alat tulis pribadi.\n3. Perangkat komunikasi wajib dinonaktifkan dan disimpan di dalam tas sebelum memasuki ruang ujian.\n4. Siswa yang berhalangan hadir karena sakit wajib melampirkan surat keterangan dokter kepada wali kelas pada hari yang sama.\n\nMari kita jaga ketertiban, kejujuran, dan semangat berprestasi demi meraih hasil belajar terbaik.",
      authorUserId: adminUser?.id || "seed-admin",
      authorName: adminUser?.name || "Administrator Sekolah",
      authorRole: "ADMIN",
      isPinned: true,
      status: "Dipublikasikan",
      publishedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      updatedAt: nowIso,
    },
    {
      judul:
        "Apel Pagi Gabungan dan Simulasi Keselamatan Penerbangan Hanggar Utama",
      slug: "apel-pagi-gabungan-dan-simulasi-keselamatan-penerbangan",
      kategori: "Agenda Kegiatan",
      ringkasan:
        "Kegiatan praktik lapangan keselamatan kerja bengkel aviasi dan simulasi prosedur darurat untuk seluruh siswa kelas X dan XI bersama instruktur industri.",
      konten:
        "SMK Penerbangan Dirghantara akan menyelenggarakan Apel Pagi Gabungan yang dirangkaikan dengan Simulasi Keselamatan Penerbangan dan Keselamatan Kerja Bengkel (K3 Aviasi).\n\nKegiatan ini menghadirkan instruktur praktisi dari mitra industri perawatan pesawat udara guna memperkenalkan standar prosedur keselamatan kerja di area hanggar secara langsung.\n\nSeluruh siswa kelas X dan XI wajib mengenakan pakaian praktik lengkap beserta sepatu keselamatan dan berkumpul di Hanggar Utama pukul 07.15 WIB.",
      tanggalAgenda: addDaysWib(todayWib, 5),
      lokasiAgenda: "Hanggar Utama dan Lapangan Upacara SMK Penerbangan Dirghantara",
      authorUserId: kepsekUser?.id || adminUser?.id || "seed-kepsek",
      authorName: kepsekUser?.name || "Kepala Sekolah",
      authorRole: "KEPALA_SEKOLAH",
      isPinned: true,
      status: "Dipublikasikan",
      publishedAt: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(),
      updatedAt: nowIso,
    },
    {
      judul:
        "Tim Aeromodelling SMK Penerbangan Dirghantara Meraih Juara Umum Tingkat Provinsi",
      slug: "tim-aeromodelling-meraih-juara-umum-tingkat-provinsi",
      kategori: "Prestasi Sekolah",
      ringkasan:
        "Delegasi ekstrakurikuler Aeromodelling berhasil memborong medali emas kategori Glider Terkendali dan desain sayap ringan pada Kejuaraan Pelajar Tingkat Provinsi.",
      konten:
        "Kabar membanggakan datang dari ajang Kejuaraan Aeromodelling Pelajar Tingkat Provinsi tahun ini. Tim SMK Penerbangan Dirghantara berhasil meraih predikat Juara Umum setelah mengumpulkan 2 medali emas dan 1 medali perak pada kategori Glider Terkendali dan Lomba Rancang Bangun Sayap Ringan.\n\nCapaian ini merupakan hasil latihan konsisten para siswa bersama pembina ekstrakurikuler serta dukungan penuh laboratorium aerodinamika sekolah.\n\nKepala Sekolah menyampaikan apresiasi setinggi-tingginya kepada seluruh anggota tim dan berharap prestasi ini memicu semangat berinovasi di bidang dirgantara bagi seluruh siswa.",
      authorUserId: guruUser?.id || adminUser?.id || "seed-guru",
      authorName: guruUser?.name || "Budi Santoso, S.Pd.",
      authorRole: "GURU",
      isPinned: false,
      status: "Dipublikasikan",
      publishedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: nowIso,
    },
    {
      judul:
        "Menjaga Disiplin Waktu Sebagai Fondasi Keselamatan di Dunia Aviasi",
      slug: "menjaga-disiplin-waktu-fondasi-keselamatan-dunia-aviasi",
      kategori: "Karya Literasi Siswa",
      ringkasan:
        "Esai singkat tentang bagaimana kebiasaan tepat waktu dan ketelitian sejak bangku sekolah membentuk karakter teknisi penerbangan yang andal.",
      konten:
        "Di dunia penerbangan, setiap detik dan setiap daftar periksa memiliki arti yang sangat besar. Keterlambatan satu prosedur kecil atau kelalaian memeriksa komponen dapat berdampak pada keselamatan banyak orang.\n\nSebagai siswa SMK Penerbangan Dirghantara, latihan kedisiplinan tidak menunggu sampai kita bekerja di hanggar maskapai. Semua berawal dari hal sederhana: hadir tepat waktu saat apel pagi, mencatat materi pelajaran dengan rapi, memeriksa kelengkapan alat sebelum praktikum, dan berani mengakui serta memperbaiki kesalahan.\n\nKetika disiplin sudah menjadi kebiasaan sehari-hari di sekolah, rasa tanggung jawab akan tumbuh alami saat kelak kita mengemban tugas di industri dirgantara.",
      authorUserId: dewiUser?.id || "seed-siswa-2",
      authorName: "Dewi Lestari (X-A)",
      authorRole: "SISWA",
      isPinned: false,
      status: "Dipublikasikan",
      moderatedBy: guruUser?.name || "Budi Santoso, S.Pd.",
      moderatedByUserId: guruUser?.id || null,
      moderatedAt: new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString(),
      publishedAt: new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(Date.now() - 40 * 60 * 60 * 1000).toISOString(),
      updatedAt: nowIso,
    },
    {
      judul:
        "Pengalaman Pertama Mengenal Sistem Navigasi Kokpit di Laboratorium Avionika",
      slug: "pengalaman-pertama-mengenal-sistem-navigasi-kokpit-avionika",
      kategori: "Karya Literasi Siswa",
      ringkasan:
        "Catatan literasi praktik kelas X-A mengenai fungsi instrumen altimeter, airspeed indicator, dan komunikasi radio dasar pada simulasi kokpit.",
      konten:
        "Minggu ini kelas kami mendapat kesempatan mempelajari panel instrumen dasar di Laboratorium Avionika. Awalnya puluhan tombol dan jarum penunjuk terlihat rumit, namun setelah guru menjelaskan enam instrumen utama penerbangan, semuanya menjadi jauh lebih mudah dipahami.\n\nBagian paling menarik bagi saya adalah memahami bagaimana altimeter membaca tekanan udara untuk menentukan ketinggian terbang dan bagaimana sistem radio menjaga komunikasi dua arah antara penerbang dan menara pengawas.\n\nSemoga artikel singkat ini dapat memberi gambaran menarik bagi teman-teman yang ingin memperdalam bidang elektronika penerbangan.",
      authorUserId: andiUser?.id || "seed-siswa-1",
      authorName: "Andi Prasetyo (X-A)",
      authorRole: "SISWA",
      isPinned: false,
      status: "Menunggu Moderasi",
      publishedAt: null,
      createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      updatedAt: nowIso,
    },
  ];

  await db
    .insert(schema.madingPosts)
    .values(seedMadingRows)
    .onConflictDoNothing();

  console.log(
    `   ✅ Seeded ${seedMadingRows.length} mading posts (termasuk 1 karya siswa menunggu moderasi)`
  );
  return { inserted: seedMadingRows.length };
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, "/").endsWith("src/db/seed-mading.ts");

if (isDirectRun) {
  seedMadingDefaults()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Mading seed failed:", err);
      process.exit(1);
    });
}
