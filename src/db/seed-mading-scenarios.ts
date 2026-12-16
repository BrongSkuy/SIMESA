/**
 * Full Scenario Seeder — Fitur 7 (Mading dan Informasi Sekolah).
 *
 * Mengisi seluruh skenario dan fitur Fitur 7 secara lengkap & realistis:
 * - Semua 4 kategori: Pengumuman Resmi, Agenda Kegiatan, Prestasi Sekolah, Karya Literasi Siswa
 * - Semua 4 status: Dipublikasikan, Menunggu Moderasi, Ditolak (dengan catatanModerasi), Draf
 * - Variasi sematan (isPinned true & false), sampul privat (.png, .jpg, .webp) & tanpa sampul
 * - Agenda Kegiatan mendatang (+5, +12 hari WIB) & telah terlaksana (-7, -18 hari WIB)
 * - Pengumuman Resmi sudah pernah disiarkan WA (broadcastedAt + whatsapp_logs nyata) & belum disiarkan
 * - Penulis lintas peran: SUPERADMIN, ADMIN, KEPALA_SEKOLAH, GURU, GURU_BK, PEMBINA_EKSKUL,
 *   SISWA aktif (2024001, 2024003), dan SISWA nonaktif (2024002 — skenario arsip terbit)
 * - Riwayat aktivitas modul MADING di activity_logs
 *
 * Jalankan mandiri:
 *   npx tsx src/db/seed-mading-scenarios.ts --reset
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "./index";
import * as schema from "./schema";
import * as authSchema from "./auth-schema";
import { ensureMadingTables } from "../lib/mading-db";
import { buildMadingWhatsappMessage } from "../lib/mading";
import { renderWhatsappTemplate } from "../lib/whatsapp";
import { SCHOOL_IDENTITY } from "../lib/school-letterhead";
import { getTodayWIB } from "../lib/utils";
import { addDaysWib } from "../lib/library";

const SAMPLE_COVER = {
  ujian: "/api/mading/files/mading/samples/sampul-pengumuman-ujian.png",
  hanggar: "/api/mading/files/mading/samples/sampul-agenda-hanggar.jpg",
  aeromodelling:
    "/api/mading/files/mading/samples/sampul-prestasi-aeromodelling.webp",
  avionika: "/api/mading/files/mading/samples/sampul-literasi-avionika.png",
} as const;

const SAMPLE_DETAIL_POSTER = {
  ujian: "/api/mading/files/mading/samples/poster-detail-pengumuman-ujian.png",
  hanggar: "/api/mading/files/mading/samples/poster-detail-agenda-hanggar.jpg",
  aeromodelling:
    "/api/mading/files/mading/samples/poster-detail-prestasi-aeromodelling.webp",
  avionika:
    "/api/mading/files/mading/samples/poster-detail-literasi-avionika.png",
} as const;

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

export async function seedMadingScenarios(options?: {
  reset?: boolean;
}): Promise<{
  insertedPosts: number;
  insertedWhatsappLogs: number;
  insertedAuditLogs: number;
}> {
  const shouldReset = Boolean(options?.reset);
  await ensureMadingTables();

  if (shouldReset) {
    console.log("🧹 Mereset tabel mading_posts untuk pengisian skenario lengkap...");
    await db.delete(schema.madingPosts);
  } else {
    const existing = await db
      .select({ id: schema.madingPosts.id })
      .from(schema.madingPosts);
    if (existing.length > 0) {
      console.log(
        `   ⏭️ Mading posts sudah terisi (${existing.length} kiriman), dilewati...`
      );
      return { insertedPosts: 0, insertedWhatsappLogs: 0, insertedAuditLogs: 0 };
    }
  }

  const todayWib = getTodayWIB();
  const nowIso = new Date().toISOString();

  const [allUsers, allStudents, waSettingsRows] = await Promise.all([
    db.select().from(authSchema.user).all(),
    db.select().from(schema.students).all(),
    db.select().from(schema.whatsappSettings).limit(1),
  ]);

  const byUsername = (username: string) =>
    allUsers.find((u) => u.username === username);
  const byRole = (role: string) =>
    allUsers.find((u) => String(u.appRole || "").toUpperCase() === role);

  const superadmin = byUsername("superadmin") || byRole("SUPERADMIN");
  const admin = byUsername("admin001") || byRole("ADMIN") || superadmin;
  const kepsek = byUsername("kepsek01") || byRole("KEPALA_SEKOLAH") || admin;
  const guruBudi = byUsername("197601012005") || byRole("GURU") || admin;
  const guruSiti =
    byUsername("198203152008") ||
    allUsers.find(
      (u) => u.appRole === "GURU" && u.id !== guruBudi?.id
    ) ||
    guruBudi;
  const guruAhmad =
    byUsername("199005202012") ||
    allUsers.find(
      (u) =>
        u.appRole === "GURU" &&
        u.id !== guruBudi?.id &&
        u.id !== guruSiti?.id
    ) ||
    guruBudi;
  const guruBk = byUsername("198507102010") || byRole("GURU_BK") || guruBudi;
  const pembinaEkskul =
    byUsername("197601012002") || byRole("PEMBINA_EKSKUL") || guruBudi;

  const studentAndi =
    allStudents.find((s) => s.nis === "2024001") ||
    allStudents.find((s) => s.status === "aktif");
  const studentDewi =
    allStudents.find((s) => s.nis === "2024002") ||
    allStudents.find((s) => s.status === "nonaktif") ||
    allStudents[1];
  const studentRizki =
    allStudents.find((s) => s.nis === "2024003") ||
    allStudents.find(
      (s) => s.status === "aktif" && s.id !== studentAndi?.id
    );

  const userAndi =
    (studentAndi?.userId &&
      allUsers.find((u) => u.id === studentAndi.userId)) ||
    byUsername("2024001");
  const userDewi =
    (studentDewi?.userId &&
      allUsers.find((u) => u.id === studentDewi.userId)) ||
    byUsername("2024002");
  const userRizki =
    (studentRizki?.userId &&
      allUsers.find((u) => u.id === studentRizki.userId)) ||
    byUsername("2024003");

  const schoolName = SCHOOL_IDENTITY.namaSekolahTitle;
  const broadcastedTimestamp = hoursAgoIso(1.5);

  const rows: schema.NewMadingPost[] = [
    // 1. Pengumuman Resmi — Dipublikasikan + Pinned + Sampul PNG + Sudah Disiarkan WA
    {
      judul:
        "Jadwal Penilaian Akhir Semester Genap dan Tata Tertib Pelaksanaan Ujian",
      slug: "jadwal-penilaian-akhir-semester-genap-dan-tata-tertib-ujian",
      kategori: "Pengumuman Resmi",
      ringkasan:
        "Penilaian Akhir Semester Genap dilaksanakan mulai pekan depan. Seluruh siswa wajib hadir 15 menit sebelum bel ujian dan membawa kartu peserta resmi.",
      konten: `Kepada seluruh siswa dan orang tua wali ${schoolName},\n\nDengan ini disampaikan bahwa Penilaian Akhir Semester (PAS) Genap Tahun Ajaran 2025-2026 akan dilaksanakan secara serentak pada ruang ujian yang telah ditetapkan oleh panitia kurikulum.\n\nBeberapa ketentuan utama yang wajib dipatuhi seluruh siswa selama pelaksanaan ujian:\n1. Hadir di lingkungan sekolah paling lambat pukul 07.00 WIB dengan mengenakan seragam lengkap sesuai jadwal harian.\n2. Membawa kartu peserta ujian yang telah disahkan wali kelas serta perlengkapan alat tulis pribadi.\n3. Perangkat komunikasi wajib dinonaktifkan dan disimpan di dalam tas sebelum memasuki ruang ujian.\n4. Siswa yang berhalangan hadir karena sakit wajib melampirkan surat keterangan dokter kepada wali kelas pada hari yang sama.\n\nMari kita jaga ketertiban, kejujuran, dan semangat berprestasi demi meraih hasil belajar terbaik.`,
      gambarSampul: SAMPLE_COVER.ujian,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.ujian,
      gambarPosterDetailStorageProvider: "LOCAL",
      authorUserId: admin?.id || "seed-admin",
      authorName: admin?.name || "Administrator Sekolah",
      authorRole: "ADMIN",
      isPinned: true,
      status: "Dipublikasikan",
      broadcastedAt: broadcastedTimestamp,
      publishedAt: hoursAgoIso(2),
      createdAt: hoursAgoIso(2.5),
      updatedAt: nowIso,
    },

    // 2. Pengumuman Resmi — Dipublikasikan + Belum Disiarkan WA (siap uji tombol Siarkan WA langsung)
    {
      judul:
        "Pembukaan Pendaftaran Praktik Kerja Lapangan Mitra Maskapai dan Bengkel MRO",
      slug: "pembukaan-pendaftaran-pkl-mitra-maskapai-dan-bengkel-mro",
      kategori: "Pengumuman Resmi",
      ringkasan:
        "Pendaftaran penempatan Praktik Kerja Lapangan untuk siswa kelas XI periode semester mendatang resmi dibuka melalui wali kelas dan koordinator hubin.",
      konten: `Diberitahukan kepada seluruh siswa kelas XI ${schoolName} beserta orang tua wali bahwa pendaftaran penempatan Praktik Kerja Lapangan (PKL) pada mitra industri penerbangan dan bengkel perawatan pesawat (MRO) telah resmi dibuka.\n\nPersyaratan utama peserta PKL:\n1. Memiliki catatan kehadiran semester berjalan minimal 90 persen.\n2. Telah menyelesaikan seluruh nilai praktik bengkel dasar di atas batas KKM.\n3. Mendapat surat persetujuan resmi dari orang tua atau wali siswa.\n4. Mengikuti pembekalan keselamatan kerja aviasi dan etika industri sebelum keberangkatan.\n\nBerkas pendaftaran dikumpulkan paling lambat hari Jumat pukul 14.00 WIB di ruang Hubungan Industri.`,
      gambarSampul: SAMPLE_COVER.ujian,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.ujian,
      gambarPosterDetailStorageProvider: "LOCAL",
      authorUserId: superadmin?.id || admin?.id || "seed-superadmin",
      authorName: superadmin?.name || "Super Administrator SIMESA",
      authorRole: "SUPERADMIN",
      isPinned: false,
      status: "Dipublikasikan",
      broadcastedAt: null,
      publishedAt: hoursAgoIso(5),
      createdAt: hoursAgoIso(5),
      updatedAt: nowIso,
    },

    // 3. Agenda Kegiatan — Mendatang (+5 hari) + Pinned + Sampul JPG
    {
      judul:
        "Apel Pagi Gabungan dan Simulasi Keselamatan Penerbangan Hanggar Utama",
      slug: "apel-pagi-gabungan-dan-simulasi-keselamatan-penerbangan",
      kategori: "Agenda Kegiatan",
      ringkasan:
        "Kegiatan praktik lapangan keselamatan kerja bengkel aviasi dan simulasi prosedur darurat untuk seluruh siswa kelas X dan XI bersama instruktur industri.",
      konten: `${schoolName} akan menyelenggarakan Apel Pagi Gabungan yang dirangkaikan dengan Simulasi Keselamatan Penerbangan dan Keselamatan Kerja Bengkel (K3 Aviasi).\n\nKegiatan ini menghadirkan instruktur praktisi dari mitra industri perawatan pesawat udara guna memperkenalkan standar prosedur keselamatan kerja di area hanggar secara langsung.\n\nSeluruh siswa kelas X dan XI wajib mengenakan pakaian praktik lengkap beserta sepatu keselamatan dan berkumpul di Hanggar Utama pukul 07.15 WIB.`,
      gambarSampul: SAMPLE_COVER.hanggar,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.hanggar,
      gambarPosterDetailStorageProvider: "LOCAL",
      tanggalAgenda: addDaysWib(todayWib, 5),
      lokasiAgenda: `Hanggar Utama dan Lapangan Upacara ${schoolName}`,
      authorUserId: kepsek?.id || admin?.id || "seed-kepsek",
      authorName: kepsek?.name || "Kepala Sekolah",
      authorRole: "KEPALA_SEKOLAH",
      isPinned: true,
      status: "Dipublikasikan",
      publishedAt: hoursAgoIso(6),
      createdAt: hoursAgoIso(6.5),
      updatedAt: nowIso,
    },

    // 4. Agenda Kegiatan — Mendatang (+12 hari) + Pembina Ekskul (tanpa sampul)
    {
      judul:
        "Latihan Gabungan Aeromodelling dan Uji Terbang Glider Antar Kelas",
      slug: "latihan-gabungan-aeromodelling-dan-uji-terbang-glider",
      kategori: "Agenda Kegiatan",
      ringkasan:
        "Agenda praktik perakitan dan uji terbang model pesawat tanpa motor terbuka untuk seluruh anggota ekstrakurikuler Aeromodelling dan siswa peminat aviasi.",
      konten: `Ekstrakurikuler Aeromodelling ${schoolName} mengundang seluruh anggota aktif dan siswa kelas X yang berminat untuk mengikuti Latihan Gabungan serta Uji Terbang Glider Ringan.\n\nSusunan kegiatan meliputi pemeriksaan keseimbangan titik berat sayap, pengukuran sudut luncur, dan kompetisi ketepatan pendaratan antar regu kelas.\n\nPeralatan dasar disediakan oleh laboratorium aerodinamika sekolah. Siswa diharap membawa buku catatan pengamatan dan air minum pribadi.`,
      gambarSampul: SAMPLE_COVER.hanggar,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.hanggar,
      gambarPosterDetailStorageProvider: "LOCAL",
      tanggalAgenda: addDaysWib(todayWib, 12),
      lokasiAgenda: "Lapangan Terbang Latih dan Bengkel Aerodinamika",
      authorUserId: pembinaEkskul?.id || guruBudi?.id || "seed-ekskul",
      authorName: pembinaEkskul?.name || "Joko Anwar, S.Pd.",
      authorRole: "PEMBINA_EKSKUL",
      isPinned: false,
      status: "Dipublikasikan",
      publishedAt: hoursAgoIso(12),
      createdAt: hoursAgoIso(12),
      updatedAt: nowIso,
    },

    // 5. Agenda Kegiatan — Telah Terlaksana (-7 hari) + Guru BK + Sampul JPG
    {
      judul:
        "Seminar Pembinaan Karakter, Disiplin Aviasi, dan Kesehatan Mental Remaja",
      slug: "seminar-pembinaan-karakter-disiplin-aviasi-kesehatan-mental",
      kategori: "Agenda Kegiatan",
      ringkasan:
        "Kegiatan penguatan karakter dan pengelolaan stres belajar bagi siswa kelas X dan XI bersama tim Bimbingan Konseling dan psikolog pendidikan.",
      konten: `Tim Bimbingan Konseling ${schoolName} telah menyelenggarakan Seminar Pembinaan Karakter dan Kesehatan Mental Remaja bagi seluruh siswa kelas X dan XI.\n\nMateri utama mencakup manajemen waktu belajar, komunikasi positif di lingkungan sekolah dan keluarga, serta kesiapan mental menghadapi standar disiplin industri dirgantara.\n\nTerima kasih kepada seluruh siswa, wali kelas, dan narasumber yang telah berpartisipasi aktif sepanjang kegiatan.`,
      gambarSampul: SAMPLE_COVER.hanggar,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.hanggar,
      gambarPosterDetailStorageProvider: "LOCAL",
      tanggalAgenda: addDaysWib(todayWib, -7),
      lokasiAgenda: `Aula Serbaguna ${schoolName}`,
      authorUserId: guruBk?.id || guruBudi?.id || "seed-gurubk",
      authorName: guruBk?.name || "Dra. Endang Lestari, S.Psi.",
      authorRole: "GURU_BK",
      isPinned: false,
      status: "Dipublikasikan",
      publishedAt: hoursAgoIso(190),
      createdAt: hoursAgoIso(200),
      updatedAt: nowIso,
    },

    // 6. Agenda Kegiatan — Telah Terlaksana (-18 hari) + Guru Mapel (tanpa sampul)
    {
      judul:
        "Rapat Koordinasi Wali Kelas dan Evaluasi Kehadiran Tengah Semester",
      slug: "rapat-koordinasi-wali-kelas-dan-evaluasi-tengah-semester",
      kategori: "Agenda Kegiatan",
      ringkasan:
        "Pertemuan rutin wali kelas dan guru mata pelajaran untuk meninjau capaian kehadiran, ketuntasan KKM, serta rencana pendampingan siswa.",
      konten: `Rapat Koordinasi Wali Kelas telah dilaksanakan guna meninjau rekapitulasi kehadiran siswa, perkembangan nilai harian pada LMS, serta penyelarasan program pendampingan belajar menjelang akhir semester.\n\nHasil rapat menjadi bahan tindak lanjut komunikasi bersama orang tua siswa melalui portal Pantauan Orang Tua SIMESA.`,
      gambarSampul: SAMPLE_COVER.hanggar,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.hanggar,
      gambarPosterDetailStorageProvider: "LOCAL",
      tanggalAgenda: addDaysWib(todayWib, -18),
      lokasiAgenda: "Ruang Rapat Guru Lantai 2",
      authorUserId: guruSiti?.id || guruBudi?.id || "seed-guru-2",
      authorName: guruSiti?.name || "Siti Rahayu, M.Pd.",
      authorRole: "GURU",
      isPinned: false,
      status: "Dipublikasikan",
      publishedAt: hoursAgoIso(450),
      createdAt: hoursAgoIso(460),
      updatedAt: nowIso,
    },

    // 7. Prestasi Sekolah — Dipublikasikan + Sampul WebP (uji rendering WebP)
    {
      judul:
        `Tim Aeromodelling ${schoolName} Meraih Juara Umum Tingkat Provinsi`,
      slug: "tim-aeromodelling-meraih-juara-umum-tingkat-provinsi",
      kategori: "Prestasi Sekolah",
      ringkasan:
        "Delegasi ekstrakurikuler Aeromodelling memborong medali emas kategori Glider Terkendali dan desain sayap ringan pada Kejuaraan Pelajar Tingkat Provinsi.",
      konten: `Kabar membanggakan datang dari ajang Kejuaraan Aeromodelling Pelajar Tingkat Provinsi tahun ini. Tim ${schoolName} berhasil meraih predikat Juara Umum setelah mengumpulkan 2 medali emas dan 1 medali perak pada kategori Glider Terkendali dan Lomba Rancang Bangun Sayap Ringan.\n\nCapaian ini merupakan hasil latihan konsisten para siswa bersama pembina ekstrakurikuler serta dukungan penuh laboratorium aerodinamika sekolah.\n\nKepala Sekolah menyampaikan apresiasi setinggi-tingginya kepada seluruh anggota tim dan berharap prestasi ini memicu semangat berinovasi di bidang dirgantara bagi seluruh siswa.`,
      gambarSampul: SAMPLE_COVER.aeromodelling,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.aeromodelling,
      gambarPosterDetailStorageProvider: "LOCAL",
      authorUserId: guruBudi?.id || admin?.id || "seed-guru",
      authorName: guruBudi?.name || "Budi Santoso, S.Pd.",
      authorRole: "GURU",
      isPinned: false,
      status: "Dipublikasikan",
      publishedAt: hoursAgoIso(24),
      createdAt: hoursAgoIso(24),
      updatedAt: nowIso,
    },

    // 8. Prestasi Sekolah — Dipublikasikan (tanpa sampul, penulis Kepala Sekolah)
    {
      judul:
        "Siswi Jurusan Avionika Raih Medali Perak Olimpiade Sains Terapan Nasional",
      slug: "siswi-avionika-raih-medali-perak-olimpiade-sains-terapan",
      kategori: "Prestasi Sekolah",
      ringkasan:
        "Perwakilan siswi kelas XI berhasil menyabet medali perak bidang Elektronika dan Sistem Kendali Penerbangan pada Olimpiade Sains Terapan SMK.",
      konten: `Prestasi membanggakan kembali ditorehkan oleh siswi ${schoolName} pada ajang Olimpiade Sains Terapan SMK Tingkat Nasional.\n\nMelalui prototipe sistem pemantau sensor tekanan kabin berbiaya hemat yang dirancang di laboratorium avionika sekolah, tim berhasil menembus babak final dan membawa pulang medali perak.\n\nSemoga capaian ini menginspirasi seluruh siswa dan siswi untuk terus berkarya secara ilmiah dan disiplin.`,
      gambarSampul: SAMPLE_COVER.aeromodelling,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.aeromodelling,
      gambarPosterDetailStorageProvider: "LOCAL",
      authorUserId: kepsek?.id || admin?.id || "seed-kepsek",
      authorName: kepsek?.name || "Kepala Sekolah",
      authorRole: "KEPALA_SEKOLAH",
      isPinned: false,
      status: "Dipublikasikan",
      publishedAt: hoursAgoIso(30),
      createdAt: hoursAgoIso(30),
      updatedAt: nowIso,
    },

    // 9. Karya Literasi Siswa — Dipublikasikan (siswa nonaktif 2024002 — uji arsip terbit tetap aman) + Sampul PNG
    {
      judul:
        "Menjaga Disiplin Waktu Sebagai Fondasi Keselamatan di Dunia Aviasi",
      slug: "menjaga-disiplin-waktu-fondasi-keselamatan-dunia-aviasi",
      kategori: "Karya Literasi Siswa",
      ringkasan:
        "Esai singkat tentang bagaimana kebiasaan tepat waktu dan ketelitian sejak bangku sekolah membentuk karakter teknisi penerbangan yang andal.",
      konten: `Di dunia penerbangan, setiap detik dan setiap daftar periksa memiliki arti yang sangat besar. Keterlambatan satu prosedur kecil atau kelalaian memeriksa komponen dapat berdampak pada keselamatan banyak orang.\n\nSebagai siswa ${schoolName}, latihan kedisiplinan tidak menunggu sampai kita bekerja di hanggar maskapai. Semua berawal dari hal sederhana: hadir tepat waktu saat apel pagi, mencatat materi pelajaran dengan rapi, memeriksa kelengkapan alat sebelum praktikum, dan berani mengakui serta memperbaiki kesalahan.\n\nKetika disiplin sudah menjadi kebiasaan sehari-hari di sekolah, rasa tanggung jawab akan tumbuh alami saat kelak kita mengemban tugas di industri dirgantara.`,
      gambarSampul: SAMPLE_COVER.avionika,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.avionika,
      gambarPosterDetailStorageProvider: "LOCAL",
      authorUserId: userDewi?.id || "seed-siswa-2",
      authorName: studentDewi
        ? `${studentDewi.namaLengkap} (${studentDewi.kelas})`
        : "Dewi Lestari (X-A)",
      authorRole: "SISWA",
      isPinned: false,
      status: "Dipublikasikan",
      moderatedBy: guruBudi?.name || "Budi Santoso, S.Pd.",
      moderatedByUserId: guruBudi?.id || null,
      moderatedAt: hoursAgoIso(36),
      publishedAt: hoursAgoIso(36),
      createdAt: hoursAgoIso(40),
      updatedAt: nowIso,
    },

    // 10. Karya Literasi Siswa — Dipublikasikan (siswa aktif 2024001 — muncul di Papan & Karya Saya terkunci edit)
    {
      judul:
        "Catatan Praktikum: Mengapa Daftar Periksa Pra-Terbang Wajib Dibaca Berulang",
      slug: "catatan-praktikum-mengapa-daftar-periksa-pra-terbang-wajib",
      kategori: "Karya Literasi Siswa",
      ringkasan:
        "Refleksi belajar dari praktik bengkel perawatan mesin pesawat tentang pentingnya budaya checklist demi mencegah kesalahan manusia.",
      konten: `Saat pertama kali memasuki ruang praktik perawatan pesawat, saya sempat mengira bahwa teknisi berpengalaman tidak lagi membutuhkan daftar periksa tertulis karena sudah hafal seluruh langkah kerja.\n\nTernyata anggapan itu keliru. Guru pembimbing menjelaskan bahwa justru di dunia penerbangan modern, daftar periksa tertulis adalah pagar keselamatan utama untuk melawan lupa dan kelelahan.\n\nPelajaran ini juga saya terapkan saat mengerjakan tugas sekolah dan mempersiapkan ujian: selalu membuat daftar cek sederhana sebelum mengumpulkan pekerjaan.`,
      gambarSampul: SAMPLE_COVER.avionika,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.avionika,
      gambarPosterDetailStorageProvider: "LOCAL",
      authorUserId: userAndi?.id || "seed-siswa-1",
      authorName: studentAndi
        ? `${studentAndi.namaLengkap} (${studentAndi.kelas})`
        : "Andi Prasetyo (X-A)",
      authorRole: "SISWA",
      isPinned: false,
      status: "Dipublikasikan",
      moderatedBy: guruSiti?.name || "Siti Rahayu, M.Pd.",
      moderatedByUserId: guruSiti?.id || null,
      moderatedAt: hoursAgoIso(48),
      publishedAt: hoursAgoIso(48),
      createdAt: hoursAgoIso(52),
      updatedAt: nowIso,
    },

    // 11. Karya Literasi Siswa — MENUNGGU MODERASI (2024001 Andi + Sampul Privat PNG)
    {
      judul:
        "Pengalaman Pertama Mengenal Sistem Navigasi Kokpit di Laboratorium Avionika",
      slug: "pengalaman-pertama-mengenal-sistem-navigasi-kokpit-avionika",
      kategori: "Karya Literasi Siswa",
      ringkasan:
        "Catatan literasi praktik kelas X-A mengenai fungsi instrumen altimeter, airspeed indicator, dan komunikasi radio dasar pada simulasi kokpit.",
      konten: `Minggu ini kelas kami mendapat kesempatan mempelajari panel instrumen dasar di Laboratorium Avionika. Awalnya puluhan tombol dan jarum penunjuk terlihat rumit, namun setelah guru menjelaskan enam instrumen utama penerbangan, semuanya menjadi jauh lebih mudah dipahami.\n\nBagian paling menarik bagi saya adalah memahami bagaimana altimeter membaca tekanan udara untuk menentukan ketinggian terbang dan bagaimana sistem radio menjaga komunikasi dua arah antara penerbang dan menara pengawas.\n\nSemoga artikel singkat ini dapat memberi gambaran menarik bagi teman-teman yang ingin memperdalam bidang elektronika penerbangan.`,
      gambarSampul: SAMPLE_COVER.avionika,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.avionika,
      gambarPosterDetailStorageProvider: "LOCAL",
      authorUserId: userAndi?.id || "seed-siswa-1",
      authorName: studentAndi
        ? `${studentAndi.namaLengkap} (${studentAndi.kelas})`
        : "Andi Prasetyo (X-A)",
      authorRole: "SISWA",
      isPinned: false,
      status: "Menunggu Moderasi",
      publishedAt: null,
      createdAt: hoursAgoIso(1),
      updatedAt: nowIso,
    },

    // 12. Karya Literasi Siswa — MENUNGGU MODERASI (2024003 Rizki — uji isolasi antar siswa & antrean >1)
    {
      judul:
        "Belajar Kerja Sama Tim Saat Merakit Model Sayap Glider di Bengkel Sekolah",
      slug: "belajar-kerja-sama-tim-merakit-model-sayap-glider",
      kategori: "Karya Literasi Siswa",
      ringkasan:
        "Kisah kebersamaan siswa kelas X-A saat membagi peran pemotongan rangka balsa, penimbangan sayap, hingga pengujian terbang di lapangan.",
      konten: `Pada kegiatan proyek kelompok minggu lalu, regu kami ditantang merakit model sayap glider ringan dengan bahan kayu balsa dalam waktu tiga hari.\n\nAwalnya hasil uji luncur kami selalu miring ke kiri karena distribusi lem yang kurang merata. Setelah berdiskusi bersama dan membagi tugas pengukuran secara teliti, akhirnya glider kami mampu meluncur stabil sejauh lebih dari dua puluh meter.\n\nDari proyek ini kami belajar bahwa ketelitian dan kerja sama jauh lebih penting daripada sekadar bekerja cepat.`,
      gambarSampul: SAMPLE_COVER.avionika,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.avionika,
      gambarPosterDetailStorageProvider: "LOCAL",
      authorUserId: userRizki?.id || "seed-siswa-3",
      authorName: studentRizki
        ? `${studentRizki.namaLengkap} (${studentRizki.kelas})`
        : "Rizki Ramadhan (X-A)",
      authorRole: "SISWA",
      isPinned: false,
      status: "Menunggu Moderasi",
      publishedAt: null,
      createdAt: hoursAgoIso(0.5),
      updatedAt: nowIso,
    },

    // 13. Karya Literasi Siswa — DITOLAK / PERLU REVISI (2024001 Andi + catatanModerasi lengkap)
    {
      judul: "Ringkasan Singkat Sejarah Perkembangan Mesin Jet Modern",
      slug: "ringkasan-singkat-sejarah-perkembangan-mesin-jet-modern",
      kategori: "Karya Literasi Siswa",
      ringkasan:
        "Ulasan singkat mengenai perbedaan mesin baling-baling dan mesin turbofan pada pesawat penumpang jarak jauh.",
      konten: `Mesin jet membuat pesawat modern dapat terbang jauh lebih cepat dan lebih tinggi dibandingkan pesawat bermesin piston pada masa lalu.\n\nSaat ini hampir seluruh pesawat komersial besar menggunakan mesin turbofan karena lebih hemat bahan bakar dan memiliki tingkat kebisingan yang lebih rendah dibandingkan turbojet generasi awal.\n\nDengan mengenal prinsip kerja mesin jet, siswa dapat memahami dasar mata pelajaran mesin pesawat udara.`,
      gambarSampul: SAMPLE_COVER.avionika,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.avionika,
      gambarPosterDetailStorageProvider: "LOCAL",
      authorUserId: userAndi?.id || "seed-siswa-1",
      authorName: studentAndi
        ? `${studentAndi.namaLengkap} (${studentAndi.kelas})`
        : "Andi Prasetyo (X-A)",
      authorRole: "SISWA",
      isPinned: false,
      status: "Ditolak",
      catatanModerasi:
        "Topik sudah sangat menarik. Mohon tambahkan penjelasan prinsip kerja kompresor dan turbin secara singkat serta cantumkan sumber buku referensi dari Perpustakaan Digital agar artikel lebih lengkap sebelum diterbitkan.",
      moderatedBy: guruAhmad?.name || "Ahmad Fauzi, S.Pd.",
      moderatedByUserId: guruAhmad?.id || null,
      moderatedAt: hoursAgoIso(3),
      publishedAt: null,
      createdAt: hoursAgoIso(10),
      updatedAt: nowIso,
    },

    // 14. Pengumuman Resmi — DRAF ADMIN (uji Tab Tulisan dan Draf Saya di /admin/mading)
    {
      judul:
        "Draf Jadwal Pembagian E-Rapor Semester Genap dan Pertemuan Orang Tua",
      slug: "draf-jadwal-pembagian-erapor-semester-genap",
      kategori: "Pengumuman Resmi",
      ringkasan:
        "Rancangan pengumuman resmi jadwal pengambilan rapor dan konsultasi capaian belajar bersama wali kelas untuk ditinjau sebelum terbit.",
      konten: `Draf pengumuman internal untuk difinalisasi setelah rapat pleno kenaikan kelas selesai.\n\nRencana jadwal pembagian E-Rapor dan pertemuan orang tua wali akan dilaksanakan pada hari Sabtu dua pekan setelah Penilaian Akhir Semester selesai.\n\nMenunggu konfirmasi jam pembagian per tingkat (X, XI, XII) dari Wakil Kepala Sekolah bidang Kurikulum.`,
      gambarSampul: SAMPLE_COVER.ujian,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.ujian,
      gambarPosterDetailStorageProvider: "LOCAL",
      authorUserId: admin?.id || "seed-admin",
      authorName: admin?.name || "Administrator Sekolah",
      authorRole: "ADMIN",
      isPinned: false,
      status: "Draf",
      publishedAt: null,
      createdAt: hoursAgoIso(4),
      updatedAt: nowIso,
    },

    // 15. Agenda Kegiatan — DRAF GURU (uji isolasi draf: terlihat oleh Budi & Admin, tersembunyi dari guru lain & siswa)
    {
      judul:
        "Draf Rencana Kunjungan Industri Museum Dirgantara dan Hanggar Perawatan",
      slug: "draf-rencana-kunjungan-industri-museum-dirgantara",
      kategori: "Agenda Kegiatan",
      ringkasan:
        "Catatan awal rencana jadwal kunjungan belajar lapangan mata pelajaran Dasar Aviasi untuk siswa kelas X.",
      konten: `Rancangan kegiatan kunjungan belajar bagi siswa kelas X untuk mengenal langsung koleksi pesawat dan prosedur pemeliharaan rangka udara.\n\nDetail keberangkatan, daftar pendamping guru, dan surat izin orang tua masih dalam tahap penyusunan sebelum dipublikasikan secara resmi di papan mading.`,
      gambarSampul: SAMPLE_COVER.hanggar,
      gambarStorageProvider: "LOCAL",
      gambarPosterDetail: SAMPLE_DETAIL_POSTER.hanggar,
      gambarPosterDetailStorageProvider: "LOCAL",
      tanggalAgenda: addDaysWib(todayWib, 25),
      lokasiAgenda: "Museum Dirgantara dan Hanggar Mitra Industri",
      authorUserId: guruBudi?.id || admin?.id || "seed-guru",
      authorName: guruBudi?.name || "Budi Santoso, S.Pd.",
      authorRole: "GURU",
      isPinned: false,
      status: "Draf",
      publishedAt: null,
      createdAt: hoursAgoIso(8),
      updatedAt: nowIso,
    },
  ];

  await db
    .insert(schema.madingPosts)
    .values(rows)
    .onConflictDoNothing();

  // Ambil kembali post yang baru di-seed agar punya ID nyata untuk audit log
  const seededPosts = await db.select().from(schema.madingPosts).all();
  const postUjian = seededPosts.find(
    (p) =>
      p.slug === "jadwal-penilaian-akhir-semester-genap-dan-tata-tertib-ujian"
  );
  const postDewi = seededPosts.find(
    (p) =>
      p.slug === "menjaga-disiplin-waktu-fondasi-keselamatan-dunia-aviasi"
  );
  const postDitolak = seededPosts.find(
    (p) =>
      p.slug === "ringkasan-singkat-sejarah-perkembangan-mesin-jet-modern"
  );
  const postPendingAndi = seededPosts.find(
    (p) =>
      p.slug === "pengalaman-pertama-mengenal-sistem-navigasi-kokpit-avionika"
  );

  // 2. Sinkronkan riwayat siaran WhatsApp nyata untuk Skenario #1 (idempoten via executionId)
  let insertedWhatsappLogs = 0;
  const waExecId = "mading-seed-broadcast-pas-genap";
  const existingWaBroadcast = await db
    .select({ id: schema.whatsappLogs.id })
    .from(schema.whatsappLogs)
    .where(eq(schema.whatsappLogs.executionId, waExecId))
    .limit(1);

  if (existingWaBroadcast.length === 0 && postUjian) {
    const waSettings = waSettingsRows[0];
    const senderPhone = waSettings?.senderPhone || "6285882689121";
    const senderName =
      waSettings?.senderName || `SIMESA ${SCHOOL_IDENTITY.namaSekolahTitle}`;
    const waTemplate = buildMadingWhatsappMessage({
      judul: postUjian.judul,
      kategori: "Pengumuman Resmi",
      ringkasan: postUjian.ringkasan,
      konten: postUjian.konten,
    });

    const waTargets = [studentAndi, studentRizki].filter(
      (s): s is typeof schema.students.$inferSelect =>
        Boolean(s && s.status === "aktif" && s.waOptIn && s.noWaOrtu)
    );

    if (waTargets.length > 0) {
      const waRows: schema.NewWhatsappLog[] = waTargets.map((s) => ({
        studentId: s.id,
        senderPhone,
        recipientName: s.namaOrtu || `Orang Tua ${s.namaLengkap}`,
        recipientPhone: s.noWaOrtu!,
        kategori: "Siaran Pengumuman",
        triggerMode: "BROADCAST",
        executionId: waExecId,
        templateKode: "PENGUMUMAN_UMUM",
        pesan: renderWhatsappTemplate(waTemplate, {
          nama_ortu: s.namaOrtu || `Orang Tua ${s.namaLengkap}`,
          nama_siswa: s.namaLengkap,
          nis: s.nis,
          kelas: s.kelas,
          status_kehadiran: "Informasi Sekolah",
          tanggal: todayWib,
          jam_kirim: "09:30 WIB",
          mapel: "Umum",
          ringkasan_mapel: "Pengumuman Resmi Sekolah",
          nama_sekolah: schoolName,
          nama_pengirim: senderName,
        }),
        status: "Simulasi",
        providerResponse: "Tercatat dari siaran pengumuman Mading Sekolah",
        retryCount: 0,
        sentByUserId: admin?.id || null,
        createdAt: broadcastedTimestamp,
        sentAt: broadcastedTimestamp,
      }));
      await db.insert(schema.whatsappLogs).values(waRows);
      insertedWhatsappLogs = waRows.length;
    }
  }

  // 3. Sinkronkan riwayat aktivitas modul MADING (idempoten: cek apakah sudah ada log MADING)
  let insertedAuditLogs = 0;
  const existingMadingAudits = await db
    .select({ id: schema.activityLogs.id })
    .from(schema.activityLogs)
    .where(eq(schema.activityLogs.module, "MADING"))
    .limit(1);

  if (existingMadingAudits.length === 0) {
    const auditRows: schema.NewActivityLog[] = [
      {
        userId: admin?.id || "seed-admin",
        userName: admin?.name || "Administrator Sekolah",
        userRole: "admin",
        action: "CREATE",
        module: "MADING",
        targetId: postUjian?.id || null,
        targetName: postUjian?.judul || "Jadwal PAS Genap",
        description: `Memublikasikan informasi mading "${postUjian?.judul || "Jadwal PAS Genap"}" (Pengumuman Resmi)`,
        details: JSON.stringify({
          kategori: "Pengumuman Resmi",
          status: "Dipublikasikan",
          isPinned: true,
        }),
        ipAddress: "127.0.0.1",
        createdAt: hoursAgoIso(2),
      },
      {
        userId: admin?.id || "seed-admin",
        userName: admin?.name || "Administrator Sekolah",
        userRole: "admin",
        action: "CREATE",
        module: "MADING",
        targetId: postUjian?.id || null,
        targetName: postUjian?.judul || "Jadwal PAS Genap",
        description: `Menyiarkan pengumuman mading "${postUjian?.judul || "Jadwal PAS Genap"}" melalui WhatsApp kepada ${insertedWhatsappLogs || 2} orang tua`,
        details: JSON.stringify({
          targetScope: "semua",
          createdCount: insertedWhatsappLogs || 2,
          simulatedCount: insertedWhatsappLogs || 2,
        }),
        ipAddress: "127.0.0.1",
        createdAt: broadcastedTimestamp,
      },
      {
        userId: guruBudi?.id || "seed-guru",
        userName: guruBudi?.name || "Budi Santoso, S.Pd.",
        userRole: "guru",
        action: "APPROVE",
        module: "MADING",
        targetId: postDewi?.id || null,
        targetName: postDewi?.judul || "Menjaga Disiplin Waktu",
        description: `Menyetujui dan memublikasikan karya literasi "${postDewi?.judul || "Menjaga Disiplin Waktu"}"`,
        details: JSON.stringify({
          action: "approve",
          authorName: postDewi?.authorName || "Dewi Lestari (X-A)",
        }),
        ipAddress: "127.0.0.1",
        createdAt: hoursAgoIso(36),
      },
      {
        userId: guruAhmad?.id || "seed-guru-3",
        userName: guruAhmad?.name || "Ahmad Fauzi, S.Pd.",
        userRole: "guru",
        action: "UPDATE",
        module: "MADING",
        targetId: postDitolak?.id || null,
        targetName: postDitolak?.judul || "Ringkasan Mesin Jet",
        description: `Mengembalikan karya literasi "${postDitolak?.judul || "Ringkasan Mesin Jet"}" untuk revisi`,
        details: JSON.stringify({
          action: "reject",
          catatanModerasi: postDitolak?.catatanModerasi || null,
        }),
        ipAddress: "127.0.0.1",
        createdAt: hoursAgoIso(3),
      },
      {
        userId: userAndi?.id || "seed-siswa-1",
        userName: studentAndi?.namaLengkap || "Andi Prasetyo",
        userRole: "siswa",
        action: "CREATE",
        module: "MADING",
        targetId: postPendingAndi?.id || null,
        targetName:
          postPendingAndi?.judul || "Sistem Navigasi Kokpit Avionika",
        description: `Mengirim karya literasi siswa "${postPendingAndi?.judul || "Sistem Navigasi Kokpit Avionika"}" untuk ditinjau moderator`,
        details: JSON.stringify({
          kategori: "Karya Literasi Siswa",
          status: "Menunggu Moderasi",
        }),
        ipAddress: "127.0.0.1",
        createdAt: hoursAgoIso(1),
      },
    ];
    await db.insert(schema.activityLogs).values(auditRows);
    insertedAuditLogs = auditRows.length;
  }

  console.log(
    `   ✅ Seeded ${rows.length} skenario lengkap mading_posts, ${insertedWhatsappLogs} whatsapp_logs siaran, dan ${insertedAuditLogs} activity_logs MADING`
  );

  return {
    insertedPosts: rows.length,
    insertedWhatsappLogs,
    insertedAuditLogs,
  };
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, "/").endsWith("src/db/seed-mading-scenarios.ts");

if (isDirectRun) {
  const shouldReset = process.argv.includes("--reset");
  seedMadingScenarios({ reset: shouldReset })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Mading full scenario seed failed:", err);
      process.exit(1);
    });
}
