import "dotenv/config";
import fs from "fs";
import path from "path";
import { db } from "./index";
import * as schema from "./schema";
import { ensureLmsTables } from "../lib/lms-db";
import { and, eq } from "drizzle-orm";

const ACTIVE_PERIODE = "2025/2026-Genap";
const HISTORY_PERIODE = "2024/2025-Ganjil";

const SAMPLES_DIR = path.resolve(process.cwd(), "src", "data", "lms-samples");

function sampleFileMeta(fileName: string) {
  let size = 2048;
  try {
    size = fs.statSync(path.join(SAMPLES_DIR, fileName)).size;
  } catch {
    // fallback ukuran default bila berkas tidak terbaca dari cwd lain
  }
  return {
    url: `/api/lms/files/lms/samples/${fileName}`,
    name: fileName,
    size,
    storageProvider: "LOCAL" as const,
  };
}

function getTodayWibYmd(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function shiftWibIso(baseYmd: string, deltaDays: number, timeHm = "23:59"): string {
  const [y, m, d] = baseYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const ymd = dt.toISOString().slice(0, 10);
  return `${ymd}T${timeHm}:00+07:00`;
}

function shiftUtcIso(deltaHours: number): string {
  return new Date(Date.now() + deltaHours * 3600 * 1000).toISOString();
}

function parseClasses(raw?: string | null): string[] {
  return (raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

interface MaterialSeedSpec {
  judul: string;
  deskripsi: string;
  kelas: string;
  mapel: string;
  periode: string;
  tipeMateri: "Dokumen" | "Video" | "Tautan" | "Teks";
  kontenTeks?: string | null;
  sampleFile?: string | null;
  videoUrl?: string | null;
  isPublished: boolean;
  offsetHours: number;
}

interface SubmissionSeedSpec {
  studentNis?: string;
  studentIndexInClass?: number; // 0, 1, 2...
  catatanSiswa?: string | null;
  sampleFile?: string | null;
  tautanJawaban?: string | null;
  submittedOffsetHours: number;
  isLate: boolean;
  nilai?: number | null;
  umpanBalik?: string | null;
  status: "Dikumpulkan" | "Terlambat" | "Dinilai";
}

interface AssignmentSeedSpec {
  judul: string;
  instruksi: string;
  kelas: string;
  mapel: string;
  periode: string;
  deadlineDeltaDays: number;
  deadlineTime?: string;
  izinkanTerlambat: boolean;
  skorMaksimal?: number;
  sampleAttachment?: string | null;
  status: "Aktif" | "Ditutup" | "Draf";
  createdOffsetHours: number;
  submissions: SubmissionSeedSpec[];
}

export async function seedLmsScenarios(options?: { reset?: boolean }) {
  const shouldReset = Boolean(options?.reset);
  await ensureLmsTables();

  if (shouldReset) {
    console.log("🧹 Mereset data tabel LMS (lms_submissions, lms_assignments, lms_materials)...");
    await db.delete(schema.lmsSubmissions);
    await db.delete(schema.lmsAssignments);
    await db.delete(schema.lmsMaterials);
  }

  const [allClasses, allSubjects, allTeachers, allStudents, allAcademicYears] =
    await Promise.all([
      db.select().from(schema.classes).all(),
      db.select().from(schema.subjects).all(),
      db.select().from(schema.teachers).all(),
      db.select().from(schema.students).all(),
      db.select().from(schema.academicYears).all(),
    ]);

  const activeAy = allAcademicYears.find((a) => a.isActive);
  const activePeriode = activeAy
    ? `${activeAy.tahunAjaran}-${activeAy.semester}`
    : ACTIVE_PERIODE;
  const historyAy = allAcademicYears.find((a) => !a.isActive);
  const historyPeriode = historyAy
    ? `${historyAy.tahunAjaran}-${historyAy.semester}`
    : HISTORY_PERIODE;

  const teacherById = new Map(allTeachers.map((t) => [t.id, t]));
  const classNames = new Set(allClasses.map((c) => c.namaKelas.trim()));
  const studentsByClass = new Map<string, (typeof allStudents)[number][]>();
  const studentByNis = new Map<string, (typeof allStudents)[number]>();

  for (const stu of allStudents) {
    studentByNis.set(stu.nis, stu);
    const arr = studentsByClass.get(stu.kelas) || [];
    arr.push(stu);
    studentsByClass.set(stu.kelas, arr);
  }
  for (const [, arr] of studentsByClass) {
    arr.sort((a, b) => a.nis.localeCompare(b.nis, "id", { numeric: true }));
  }

  // Resolusi guru pengampu sesuai pemetaan kurikulum di tabel subjects
  function resolveScopeTeacher(kelas: string, mapel: string) {
    if (!classNames.has(kelas)) return null;
    const matched = allSubjects.find(
      (s) =>
        s.namaMapel.trim() === mapel &&
        (parseClasses(s.kelasDiampu).length === 0 ||
          parseClasses(s.kelasDiampu).includes(kelas))
    );
    if (!matched) return null;
    const teacher = matched.teacherId ? teacherById.get(matched.teacherId) : null;
    if (!teacher) return null;
    return {
      teacherId: teacher.id,
      teacherName: teacher.namaLengkap,
      createdByUserId: teacher.userId || "seed-guru",
    };
  }

  function getValidSubjectsForClass(kelas: string): string[] {
    return allSubjects
      .filter((s) => {
        const name = s.namaMapel.trim();
        if (!name || name === "Umum" || !s.teacherId) return false;
        const list = parseClasses(s.kelasDiampu);
        return list.length === 0 || list.includes(kelas);
      })
      .map((s) => s.namaMapel.trim());
  }

  const todayWib = getTodayWibYmd();

  // =========================================================================
  // 1. SKENARIO MATERI PEMBELAJARAN
  // =========================================================================
  const materialSpecs: MaterialSeedSpec[] = [
    // --- KELAS XII-A (Fokus review lengkap: Qoriatul Aini 2022001, Raka 2022002, Salsa 2022003) ---
    {
      judul: "Modul Trigonometri dan Vektor Navigasi Penerbangan",
      deskripsi:
        "Bahan ajar PDF penerapan sudut elevasi, sudut luncur landasan, dan perhitungan vektor angin samping (crosswind).",
      kelas: "XII-A",
      mapel: "Matematika",
      periode: activePeriode,
      tipeMateri: "Dokumen",
      sampleFile: "modul-matematika-trigonometri-xii.pdf",
      isPublished: true,
      offsetHours: -72,
    },
    {
      judul: "Pedoman Penulisan Laporan Praktik Kerja Industri (EYD V)",
      deskripsi:
        "Dokumen panduan resmi struktur teks laporan observasi hangar serta kaidah ejaan baku bahasa Indonesia.",
      kelas: "XII-A",
      mapel: "Bahasa Indonesia",
      periode: activePeriode,
      tipeMateri: "Dokumen",
      sampleFile: "modul-bahasa-indonesia-eyd-laporan.pdf",
      isPublished: true,
      offsetHours: -60,
    },
    {
      judul: "Video Penjelasan Prinsip Aerodinamika dan Gaya Angkat Sayap",
      deskripsi:
        "Simak penjelasan hukum Bernoulli, profil airfoil, serta pengaruh sudut serang terhadap gaya angkat pesawat.",
      kelas: "XII-A",
      mapel: "Fisika",
      periode: activePeriode,
      tipeMateri: "Video",
      videoUrl: "https://www.youtube.com/watch?v=Gg0TXNXgz-w",
      isPublished: true,
      offsetHours: -48,
    },
    {
      judul: "Portal Referensi Aviation English dan Phraseology ICAO",
      deskripsi:
        "Tautan referensi kosakata komunikasi kokpit, keselamatan penerbangan, dan prosedur standar bandara internasional.",
      kelas: "XII-A",
      mapel: "Bahasa Inggris",
      periode: activePeriode,
      tipeMateri: "Tautan",
      videoUrl: "https://www.skybrary.aero/",
      isPublished: true,
      offsetHours: -36,
    },
    {
      judul: "Panduan Kebugaran Jasmani dan Postur Ergonomis Teknisi Hangar",
      deskripsi:
        "Ringkasan bacaan latihan daya tahan kardio, peregangan otot inti, dan ergonomi kerja lapangan.",
      kelas: "XII-A",
      mapel: "PENJAS",
      periode: activePeriode,
      tipeMateri: "Teks",
      kontenTeks:
        "1. Pentingnya Kebugaran Jasmani di Dunia Penerbangan\nTeknisi pesawat dan personel operasional bandara memerlukan daya tahan kardiovaskular yang prima serta fleksibilitas otot agar tetap fokus sepanjang jam kerja.\n\n2. Rutinitas Pemanasan 10 Menit\nLakukan peregangan dinamis pada bahu, punggung bawah, pergelangan tangan, dan lutut sebelum aktivitas praktik bengkel.\n\n3. Latihan Mandiri Mingguan\nTargetkan minimal 3 sesi latihan aerobik intensitas sedang (jogging atau bersepeda 25 menit) setiap pekan dan catat denyut nadi istirahat pada buku log kebugaran.",
      isPublished: true,
      offsetHours: -24,
    },
    {
      judul: "Draf Ringkasan Materi Persiapan Ujian Sekolah Matematika",
      deskripsi:
        "Kisi-kisi soal latihan terpadu trigonometri, matriks, dan statistika yang masih dalam tahap penyuntingan guru.",
      kelas: "XII-A",
      mapel: "Matematika",
      periode: activePeriode,
      tipeMateri: "Teks",
      kontenTeks:
        "Draf internal guru pengampu: mencakup 25 butir soal uraian dan pilihan ganda untuk simulasi persiapan ujian akhir kelas XII.",
      isPublished: false,
      offsetHours: -6,
    },
    // Historis XII-A (2024/2025-Ganjil)
    {
      judul: "Arsip Modul Matriks dan Transformasi Geometri Terapan",
      deskripsi:
        "Dokumen materi periode sebelumnya sebagai referensi pengayaan perhitungan koordinat navigasi.",
      kelas: "XII-A",
      mapel: "Matematika",
      periode: historyPeriode,
      tipeMateri: "Dokumen",
      sampleFile: "modul-matematika-trigonometri-xii.pdf",
      isPublished: true,
      offsetHours: -2400,
    },
    {
      judul: "Arsip Referensi Kaidah Ejaan Baku EYD V Kemdikbudristek",
      deskripsi:
        "Tautan arsip pedoman ejaan bahasa Indonesia untuk semester ganjil tahun ajaran sebelumnya.",
      kelas: "XII-A",
      mapel: "Bahasa Indonesia",
      periode: historyPeriode,
      tipeMateri: "Tautan",
      videoUrl: "https://ejaan.kemdikbud.go.id/",
      isPublished: true,
      offsetHours: -2350,
    },

    // --- KELAS X-A (Andi Prasetyo 2024001, Dewi Lestari 2024002 NONAKTIF, Rizki Ramadhan 2024003) ---
    {
      judul: "Modul Dasar Aljabar dan Trigonometri Navigasi",
      deskripsi:
        "Dokumen PDF pengantar perbandingan sinus, kosinus, dan tangen pada segitiga siku-siku.",
      kelas: "X-A",
      mapel: "Matematika",
      periode: activePeriode,
      tipeMateri: "Dokumen",
      sampleFile: "modul-matematika-trigonometri-xii.pdf",
      isPublished: true,
      offsetHours: -70,
    },
    {
      judul: "Video Hukum Bernoulli dan Prinsip Dasar Terbang",
      deskripsi:
        "Penjelasan visual hubungan kecepatan fluida udara dengan perbedaan tekanan di permukaan sayap.",
      kelas: "X-A",
      mapel: "Fisika",
      periode: activePeriode,
      tipeMateri: "Video",
      videoUrl: "https://www.youtube.com/watch?v=Gg0TXNXgz-w",
      isPublished: true,
      offsetHours: -55,
    },
    {
      judul: "Tautan Simulasi Lapisan Atmosfer dan Cuaca Penerbangan",
      deskripsi:
        "Sumber belajar interaktif mengenai troposfer, stratosfer, serta pengaruh suhu dan tekanan udara.",
      kelas: "X-A",
      mapel: "IPA",
      periode: activePeriode,
      tipeMateri: "Tautan",
      videoUrl: "https://www.bmkg.go.id/",
      isPublished: true,
      offsetHours: -40,
    },
    {
      judul: "Ringkasan Tes Kesamaptaan Jasmani Taruna Penerbangan",
      deskripsi:
        "Panduan persiapan lari 12 menit, push-up, sit-up, dan shuttle run untuk penilaian praktik semester genap.",
      kelas: "X-A",
      mapel: "PENJAS",
      periode: activePeriode,
      tipeMateri: "Teks",
      kontenTeks:
        "1. Komponen Tes Kesamaptaan\nTes kesamaptaan menilai daya tahan aerobik, kekuatan otot lengan dan perut, serta kelincahan gerak.\n\n2. Target Latihan Bertahap\nMulai dengan pemanasan 5 menit, lari tempo sedang 15 menit, lalu pendinginan dan peregangan statis.",
      isPublished: true,
      offsetHours: -20,
    },
    {
      judul: "Draf Lembar Praktikum Pengukuran Tekanan Udara",
      deskripsi:
        "Materi praktikum laboratorium IPA yang menunggu jadwal final penggunaan ruang lab.",
      kelas: "X-A",
      mapel: "IPA",
      periode: activePeriode,
      tipeMateri: "Teks",
      kontenTeks:
        "Draf langkah kerja praktikum barometer sederhana dan pencatatan perubahan tekanan udara harian.",
      isPublished: false,
      offsetHours: -10,
    },
    {
      judul: "Arsip Pengantar Besaran Pokok dan Satuan Internasional",
      deskripsi:
        "Bahan bacaan arsip periode ganjil tentang konversi satuan panjang, massa, dan kecepatan.",
      kelas: "X-A",
      mapel: "Fisika",
      periode: historyPeriode,
      tipeMateri: "Teks",
      kontenTeks:
        "Konversi penting penerbangan: 1 knot setara 1,852 km per jam dan 1 kaki (feet) setara 0,3048 meter.",
      isPublished: true,
      offsetHours: -2300,
    },

    // --- KELAS X-B (Putri Ayu Wulandari 2024006, dll.) ---
    {
      judul: "Modul Struktur Teks Laporan Hasil Observasi Hangar",
      deskripsi:
        "Panduan lengkap menyusun teks laporan observasi objektif sesuai kaidah bahasa Indonesia baku.",
      kelas: "X-B",
      mapel: "Bahasa Indonesia",
      periode: activePeriode,
      tipeMateri: "Dokumen",
      sampleFile: "modul-bahasa-indonesia-eyd-laporan.pdf",
      isPublished: true,
      offsetHours: -68,
    },
    {
      judul: "Video Listening Practice: Airport Announcement and Safety",
      deskripsi:
        "Materi audio-visual melatih pemahaman pengumuman keberangkatan dan instruksi keselamatan kabin.",
      kelas: "X-B",
      mapel: "Bahasa Inggris",
      periode: activePeriode,
      tipeMateri: "Video",
      videoUrl: "https://www.youtube.com/watch?v=Gg0TXNXgz-w",
      isPublished: true,
      offsetHours: -50,
    },
    {
      judul: "Referensi Klasifikasi Materi dan Sifat Logam Ringan Pesawat",
      deskripsi:
        "Tautan pengayaan sifat paduan aluminium dan material komposit dalam konstruksi rangka pesawat.",
      kelas: "X-B",
      mapel: "IPA",
      periode: activePeriode,
      tipeMateri: "Tautan",
      videoUrl: "https://belajar.kemdikbud.go.id/",
      isPublished: true,
      offsetHours: -30,
    },
    {
      judul: "Draf Rubrik Penilaian Presentasi Teks Eksposisi",
      deskripsi:
        "Materi rubrik penilaian lisan kelas X-B yang masih disiapkan guru mata pelajaran.",
      kelas: "X-B",
      mapel: "Bahasa Indonesia",
      periode: activePeriode,
      tipeMateri: "Teks",
      kontenTeks:
        "Kriteria penilaian: ketepatan struktur argumen, kefasihan pelafalan, dan kejelasan media presentasi.",
      isPublished: false,
      offsetHours: -8,
    },

    // --- KELAS XI-A (Dimas Arya Pratama 2024011, dll.) ---
    {
      judul: "Modul Fungsi Trigonometri dan Analisis Gelombang Radio",
      deskripsi:
        "Dokumen PDF tentang amplitudo, frekuensi, dan grafik fungsi sinus pada sistem komunikasi radio.",
      kelas: "XI-A",
      mapel: "Matematika",
      periode: activePeriode,
      tipeMateri: "Dokumen",
      sampleFile: "modul-matematika-trigonometri-xii.pdf",
      isPublished: true,
      offsetHours: -64,
    },
    {
      judul: "Video Konsep Fluida Dinamis pada Mesin Turbin",
      deskripsi:
        "Penerapan persamaan kontinuitas dan asas Bernoulli pada aliran udara masuk mesin jet.",
      kelas: "XI-A",
      mapel: "Fisika",
      periode: activePeriode,
      tipeMateri: "Video",
      videoUrl: "https://www.youtube.com/watch?v=Gg0TXNXgz-w",
      isPublished: true,
      offsetHours: -46,
    },
    {
      judul: "Referensi Technical Manual Reading Comprehension",
      deskripsi:
        "Tautan bahan bacaan manual perawatan pesawat dasar berbahasa Inggris untuk kelas XI.",
      kelas: "XI-A",
      mapel: "Bahasa Inggris",
      periode: activePeriode,
      tipeMateri: "Tautan",
      videoUrl: "https://www.skybrary.aero/",
      isPublished: true,
      offsetHours: -28,
    },
    {
      judul: "Ringkasan Penyusunan Proposal Kegiatan Sekolah",
      deskripsi:
        "Langkah menyusun latar belakang, tujuan, jadwal, dan anggaran proposal resmi sesuai EYD V.",
      kelas: "XI-A",
      mapel: "Bahasa Indonesia",
      periode: activePeriode,
      tipeMateri: "Teks",
      kontenTeks:
        "Sistematika proposal resmi meliputi: judul kegiatan, latar belakang, tujuan, sasaran peserta, susunan panitia, jadwal pelaksanaan, dan rencana anggaran biaya.",
      isPublished: true,
      offsetHours: -18,
    },
  ];

  // Tambahkan materi terpublikasi untuk seluruh kelas lainnya (X-C, X-D, XI-B..D, XII-B..D)
  const coreShowcaseClasses = new Set(["XII-A", "X-A", "X-B", "XI-A"]);
  for (const cls of allClasses) {
    const namaKelas = cls.namaKelas.trim();
    if (coreShowcaseClasses.has(namaKelas)) continue;
    const validSubjects = getValidSubjectsForClass(namaKelas);
    const firstMapel = validSubjects[0];
    const secondMapel = validSubjects[1] || validSubjects[0];

    if (firstMapel) {
      const useMathPdf =
        firstMapel === "Matematika" || firstMapel === "Fisika";
      materialSpecs.push({
        judul: `Modul Pembelajaran ${firstMapel} Kelas ${namaKelas}`,
        deskripsi: `Dokumen ajar inti mata pelajaran ${firstMapel} semester genap untuk siswa Kelas ${namaKelas}.`,
        kelas: namaKelas,
        mapel: firstMapel,
        periode: activePeriode,
        tipeMateri: "Dokumen",
        sampleFile: useMathPdf
          ? "modul-matematika-trigonometri-xii.pdf"
          : "modul-bahasa-indonesia-eyd-laporan.pdf",
        isPublished: true,
        offsetHours: -42,
      });
    }
    if (secondMapel && secondMapel !== firstMapel) {
      materialSpecs.push({
        judul: `Ringkasan Materi Praktik ${secondMapel} Kelas ${namaKelas}`,
        deskripsi: `Catatan pokok pembelajaran dan latihan mandiri ${secondMapel} untuk Kelas ${namaKelas}.`,
        kelas: namaKelas,
        mapel: secondMapel,
        periode: activePeriode,
        tipeMateri: "Teks",
        kontenTeks: `1. Pokok Bahasan Utama\nPelajari konsep inti ${secondMapel} sesuai silabus semester genap Kelas ${namaKelas}.\n\n2. Evaluasi Mandiri\nSelesaikan latihan terstruktur pada tab Tugas Aktif tepat waktu sebelum tenggat WIB berakhir.`,
        isPublished: true,
        offsetHours: -26,
      });
    }
  }

  // =========================================================================
  // 2. SKENARIO TUGAS & PENGUMPULAN (MENCAKUP SEMUA STATUS & EDGE CASE UI)
  // =========================================================================
  const assignmentSpecs: AssignmentSeedSpec[] = [
    // --- KELAS XII-A (9 Skenario Lengkap pada Periode Aktif + 1 Historis) ---
    {
      // Skenario 1: Aktif, Tenggat Aman (+5 hari), Ada Lampiran Soal PDF, Qoriatul BELUM KUMPUL
      judul: "Tugas 1: Analisis Gaya Angkat Sayap dan Hukum Bernoulli",
      instruksi:
        "Unduh lembar soal PDF terlampir, selesaikan keempat soal hitungan aerodinamika beserta satuan SI, lalu unggah berkas jawaban dalam format PDF atau foto tulisan tangan yang jelas.",
      kelas: "XII-A",
      mapel: "Fisika",
      periode: activePeriode,
      deadlineDeltaDays: 5,
      deadlineTime: "23:59",
      izinkanTerlambat: true,
      skorMaksimal: 100,
      sampleAttachment: "lembar-soal-fisika-aerodinamika.pdf",
      status: "Aktif",
      createdOffsetHours: -60,
      submissions: [
        {
          // Raka Mahendra: Terkumpul tepat waktu (menunggu dinilai) + PDF
          studentNis: "2022002",
          studentIndexInClass: 1,
          catatanSiswa:
            "Seluruh 4 soal Bernoulli dan diagram gaya angkat telah dikerjakan dalam berkas PDF terlampir.",
          sampleFile: "jawaban-siswa-matematika-xii.pdf",
          submittedOffsetHours: -12,
          isLate: false,
          status: "Dikumpulkan",
        },
        {
          // Salsa Nabila: Sudah Dinilai tepat waktu
          studentNis: "2022003",
          studentIndexInClass: 2,
          catatanSiswa:
            "Jawaban lengkap beserta sketsa empat gaya penerbangan pada kondisi steady level flight.",
          sampleFile: "jawaban-siswa-matematika-xii.pdf",
          submittedOffsetHours: -24,
          isLate: false,
          nilai: 90,
          umpanBalik:
            "Analisis hukum Bernoulli sangat tepat dan diagram gaya mudah dibaca. Pertahankan ketelitian konversi satuan.",
          status: "Dinilai",
        },
      ],
    },
    {
      // Skenario 2: Aktif, Tenggat Aman (+7 hari), Qoriatul SUDAH KUMPUL TEPAT WAKTU (Menunggu Penilaian, bisa perbarui)
      judul: "Tugas 2: Perhitungan Vektor Kecepatan dan Crosswind",
      instruksi:
        "Selesaikan 5 soal penentuan groundspeed dan sudut koreksi angin samping menggunakan penguraian vektor sinus dan kosinus.",
      kelas: "XII-A",
      mapel: "Matematika",
      periode: activePeriode,
      deadlineDeltaDays: 7,
      deadlineTime: "21:00",
      izinkanTerlambat: false,
      skorMaksimal: 100,
      status: "Aktif",
      createdOffsetHours: -52,
      submissions: [
        {
          // Qoriatul Aini: Dikumpulkan tepat waktu dengan PDF + catatan
          studentNis: "2022001",
          studentIndexInClass: 0,
          catatanSiswa:
            "Kelima soal perhitungan vektor crosswind dan headwind sudah saya kerjakan rapi dalam berkas PDF. Mohon koreksinya, Pak.",
          sampleFile: "jawaban-siswa-matematika-xii.pdf",
          submittedOffsetHours: -8,
          isLate: false,
          status: "Dikumpulkan",
        },
        {
          // Raka Mahendra: Sudah Dinilai
          studentNis: "2022002",
          studentIndexInClass: 1,
          catatanSiswa:
            "Sudah melampirkan hasil perhitungan dan tautan lembar kerja perhitungan grafik.",
          tautanJawaban: "https://docs.google.com/document/d/contoh-vektor-raka",
          submittedOffsetHours: -18,
          isLate: false,
          nilai: 88,
          umpanBalik:
            "Langkah penguraian vektor sudah benar, hanya perlu merapikan pembulatan desimal pada soal nomor 5.",
          status: "Dinilai",
        },
      ],
    },
    {
      // Skenario 3: Aktif, Tenggat Lewat (-2 hari, izinkanTerlambat=true), Qoriatul TERKUMPUL TERLAMBAT (Menunggu Penilaian, foto PNG)
      judul: "Tugas 3: Penyusunan Teks Laporan Observasi Perawatan Pesawat",
      instruksi:
        "Susun laporan hasil observasi bengkel perawatan rangka pesawat sesuai kaidah EYD V minimal 3 paragraf lengkap dengan simpulan.",
      kelas: "XII-A",
      mapel: "Bahasa Indonesia",
      periode: activePeriode,
      deadlineDeltaDays: -2,
      deadlineTime: "17:00",
      izinkanTerlambat: true,
      skorMaksimal: 100,
      status: "Aktif",
      createdOffsetHours: -120,
      submissions: [
        {
          // Qoriatul Aini: Terlambat (menunggu dinilai) + foto catatan PNG
          studentNis: "2022001",
          studentIndexInClass: 0,
          catatanSiswa:
            "Mohon maaf terlambat mengumpulkan, Bu. Berikut foto catatan draf laporan observasi hangar yang sudah saya sunting sesuai EYD V.",
          sampleFile: "foto-catatan-jawaban-siswa.png",
          submittedOffsetHours: -5,
          isLate: true,
          status: "Terlambat",
        },
        {
          // Raka Mahendra: Dinilai tepat waktu
          studentNis: "2022002",
          studentIndexInClass: 1,
          catatanSiswa:
            "Laporan observasi prosedur pemeriksaan komponen sayap telah selesai disusun.",
          sampleFile: "modul-bahasa-indonesia-eyd-laporan.pdf",
          submittedOffsetHours: -60,
          isLate: false,
          nilai: 94,
          umpanBalik:
            "Struktur teks lengkap, ejaan baku sesuai EYD V, dan pemilihan diksi teknis sangat baik.",
          status: "Dinilai",
        },
        {
          // Salsa Nabila: Dinilai terlambat
          studentNis: "2022003",
          studentIndexInClass: 2,
          catatanSiswa:
            "Sudah melampirkan tautan dokumen laporan observasi ruang instrumen.",
          tautanJawaban: "https://docs.google.com/document/d/contoh-laporan-salsa",
          submittedOffsetHours: -20,
          isLate: true,
          nilai: 82,
          umpanBalik:
            "Isi laporan sudah baik dan runtut, namun perhatikan ketepatan waktu pengumpulan pada tugas berikutnya.",
          status: "Dinilai",
        },
      ],
    },
    {
      // Skenario 4: Aktif, Tenggat Lewat (-1 hari, izinkanTerlambat=true), Qoriatul BELUM KUMPUL (masih diterima terlambat!)
      judul: "Tugas 4: Aviation Safety Briefing Dialogue Script",
      instruksi:
        "Write a short English dialogue (10 to 12 lines) demonstrating pre-flight safety briefing and emergency exit guidance between cabin crew and passengers.",
      kelas: "XII-A",
      mapel: "Bahasa Inggris",
      periode: activePeriode,
      deadlineDeltaDays: -1,
      deadlineTime: "23:59",
      izinkanTerlambat: true,
      skorMaksimal: 100,
      status: "Aktif",
      createdOffsetHours: -96,
      submissions: [
        {
          // Raka Mahendra: Dikumpulkan tepat waktu
          studentNis: "2022002",
          studentIndexInClass: 1,
          catatanSiswa:
            "Pre-flight safety briefing script completed with ICAO standard vocabulary.",
          tautanJawaban: "https://docs.google.com/document/d/safety-briefing-raka",
          submittedOffsetHours: -36,
          isLate: false,
          status: "Dikumpulkan",
        },
      ],
    },
    {
      // Skenario 5: Aktif, Tenggat Lewat (-3 hari, izinkanTerlambat=false), Qoriatul BELUM KUMPUL (Terkunci!)
      judul: "Tugas 5: Logbook Latihan Kebugaran Kardio Mingguan",
      instruksi:
        "Catat hasil latihan jogging 20 menit, denyut nadi sebelum dan sesudah latihan, serta durasi pendinginan selama satu pekan.",
      kelas: "XII-A",
      mapel: "PENJAS",
      periode: activePeriode,
      deadlineDeltaDays: -3,
      deadlineTime: "18:00",
      izinkanTerlambat: false,
      skorMaksimal: 100,
      status: "Aktif",
      createdOffsetHours: -140,
      submissions: [
        {
          studentNis: "2022002",
          studentIndexInClass: 1,
          catatanSiswa:
            "Total 3 sesi jogging (20, 22, 25 menit), denyut nadi istirahat rata-rata 68 bpm.",
          submittedOffsetHours: -80,
          isLate: false,
          nilai: 90,
          umpanBalik: "Progres daya tahan kardio konsisten dan catatan sangat lengkap.",
          status: "Dinilai",
        },
        {
          studentNis: "2022003",
          studentIndexInClass: 2,
          catatanSiswa:
            "Latihan bersepeda statis 3 kali seminggu beserta peregangan dinamis.",
          submittedOffsetHours: -85,
          isLate: false,
          nilai: 86,
          umpanBalik: "Baik sekali, jaga rutinitas pemanasan sebelum sesi inti.",
          status: "Dinilai",
        },
      ],
    },
    {
      // Skenario 6: Aktif, Qoriatul SUDAH DINILAI TEPAT WAKTU (Masuk tab Riwayat dan Nilai, 100% Penilaian mutakhir)
      judul: "Tugas 6: Latihan Trigonometri Sudut Elevasi Landasan",
      instruksi:
        "Hitung jarak horizontal pendaratan dan tinggi menara pengawas pada 5 studi kasus navigasi landasan pacu.",
      kelas: "XII-A",
      mapel: "Matematika",
      periode: activePeriode,
      deadlineDeltaDays: 3,
      deadlineTime: "23:59",
      izinkanTerlambat: true,
      skorMaksimal: 100,
      status: "Aktif",
      createdOffsetHours: -110,
      submissions: [
        {
          studentNis: "2022001",
          studentIndexInClass: 0,
          catatanSiswa:
            "Seluruh 5 soal sudut elevasi telah dikerjakan lengkap dengan sketsa segitiga dan verifikasi kalkulasi.",
          sampleFile: "jawaban-siswa-matematika-xii.pdf",
          submittedOffsetHours: -40,
          isLate: false,
          nilai: 94,
          umpanBalik:
            "Sangat memuaskan. Langkah perhitungan trigonometri sistematis, rapi, dan seluruh satuan konsisten.",
          status: "Dinilai",
        },
        {
          studentNis: "2022002",
          studentIndexInClass: 1,
          catatanSiswa: "Sudah diselesaikan seluruh soal latihan sudut elevasi.",
          submittedOffsetHours: -42,
          isLate: false,
          nilai: 89,
          umpanBalik: "Hasil tepat, perkuat penjelasan pada soal nomor 3.",
          status: "Dinilai",
        },
        {
          studentNis: "2022003",
          studentIndexInClass: 2,
          catatanSiswa: "Jawaban terlampir dalam dokumen PDF.",
          sampleFile: "jawaban-siswa-matematika-xii.pdf",
          submittedOffsetHours: -38,
          isLate: false,
          nilai: 91,
          umpanBalik: "Pengerjaan rapi dan konsep sudut depresi dikuasai dengan baik.",
          status: "Dinilai",
        },
      ],
    },
    {
      // Skenario 7: Ditutup, Qoriatul SUDAH DINILAI TERLAMBAT (Tautan Jawaban + Nilai + Umpan Balik)
      judul: "Tugas 7: Resensi Artikel Keselamatan Penerbangan Sipil",
      instruksi:
        "Buat ringkasan dan tanggapan kritis atas satu artikel keselamatan penerbangan sipil terbaru, lalu cantumkan tautan dokumen Anda.",
      kelas: "XII-A",
      mapel: "Bahasa Indonesia",
      periode: activePeriode,
      deadlineDeltaDays: -6,
      deadlineTime: "21:00",
      izinkanTerlambat: true,
      skorMaksimal: 100,
      status: "Ditutup",
      createdOffsetHours: -240,
      submissions: [
        {
          studentNis: "2022001",
          studentIndexInClass: 0,
          catatanSiswa:
            "Resensi artikel budaya keselamatan (safety culture) pada perawatan berkala pesawat komersial.",
          tautanJawaban: "https://docs.google.com/document/d/resensi-qoriatul-xii-a",
          submittedOffsetHours: -120,
          isLate: true,
          nilai: 84,
          umpanBalik:
            "Analisis isi artikel sudah tajam dan bahasa baku. Nilai disesuaikan sedikit karena pengumpulan melewati tenggat.",
          status: "Dinilai",
        },
        {
          studentNis: "2022002",
          studentIndexInClass: 1,
          catatanSiswa: "Resensi artikel manajemen risiko landasan pacu.",
          tautanJawaban: "https://docs.google.com/document/d/resensi-raka-xii-a",
          submittedOffsetHours: -160,
          isLate: false,
          nilai: 90,
          umpanBalik: "Struktur resensi lengkap dan argumen sangat relevan.",
          status: "Dinilai",
        },
      ],
    },
    {
      // Skenario 8: Ditutup, Qoriatul TIDAK MENGUMPULKAN (Badge 'Ditutup Tanpa Pengumpulan')
      judul: "Tugas 8: Praktik Evaluasi Keseimbangan dan Kelenturan",
      instruksi:
        "Laporkan hasil pengukuran kelenturan sit-and-reach serta durasi keseimbangan statis sebagai evaluasi awal semester.",
      kelas: "XII-A",
      mapel: "PENJAS",
      periode: activePeriode,
      deadlineDeltaDays: -8,
      deadlineTime: "16:00",
      izinkanTerlambat: false,
      skorMaksimal: 100,
      status: "Ditutup",
      createdOffsetHours: -260,
      submissions: [
        {
          studentNis: "2022002",
          studentIndexInClass: 1,
          catatanSiswa: "Hasil sit-and-reach +14 cm dan keseimbangan statis 45 detik.",
          submittedOffsetHours: -210,
          isLate: false,
          nilai: 88,
          umpanBalik: "Kelenturan sangat baik, pertahankan latihan rutin.",
          status: "Dinilai",
        },
      ],
    },
    {
      // Skenario 9: Draf (hanya tampil di Guru & Admin/Kepsek, 0 kiriman -> edit kelas/mapel terbuka)
      judul: "Draf Tugas Ujian Praktik Pemodelan Vektor Penerbangan",
      instruksi:
        "Rancangan tugas akhir semester pemodelan rute terbang dua dimensi dengan koreksi arah angin. Akan dipublikasikan setelah pembahasan materi selesai.",
      kelas: "XII-A",
      mapel: "Matematika",
      periode: activePeriode,
      deadlineDeltaDays: 14,
      deadlineTime: "23:59",
      izinkanTerlambat: false,
      skorMaksimal: 100,
      status: "Draf",
      createdOffsetHours: -4,
      submissions: [],
    },
    {
      // Skenario 10: Historis XII-A (Periode 2024/2025-Ganjil)
      judul: "Evaluasi Akhir Semester Ganjil: Matriks dan Transformasi",
      instruksi:
        "Arsip penugasan terstruktur periode 2024/2025 Ganjil mengenai operasi matriks dan transformasi koordinat.",
      kelas: "XII-A",
      mapel: "Matematika",
      periode: historyPeriode,
      deadlineDeltaDays: -120,
      deadlineTime: "23:59",
      izinkanTerlambat: false,
      skorMaksimal: 100,
      status: "Ditutup",
      createdOffsetHours: -3000,
      submissions: [
        {
          studentNis: "2022001",
          studentIndexInClass: 0,
          catatanSiswa: "Seluruh soal matriks invers dan rotasi koordinat selesai dikerjakan.",
          sampleFile: "jawaban-siswa-matematika-xii.pdf",
          submittedOffsetHours: -2900,
          isLate: false,
          nilai: 90,
          umpanBalik: "Penguasaan materi matriks dan transformasi sangat baik.",
          status: "Dinilai",
        },
        {
          studentNis: "2022002",
          studentIndexInClass: 1,
          catatanSiswa: "Jawaban terlampir.",
          submittedOffsetHours: -2910,
          isLate: false,
          nilai: 85,
          umpanBalik: "Sudah tepat, tingkatkan ketelitian tanda negatif pada determinan.",
          status: "Dinilai",
        },
        {
          studentNis: "2022003",
          studentIndexInClass: 2,
          catatanSiswa: "Semua soal sudah dikerjakan.",
          submittedOffsetHours: -2905,
          isLate: false,
          nilai: 88,
          umpanBalik: "Rapi dan terstruktur dengan baik.",
          status: "Dinilai",
        },
      ],
    },

    // --- KELAS XI-A (Termasuk Skenario Pindah Kelas: riwayat Qoriatul Aini XII-A di tugas XI-A!) ---
    {
      judul: "Tugas 1: Analisis Fungsi Trigonometri dan Grafik Gelombang",
      instruksi:
        "Gambarkan grafik fungsi y = 2 sin(2x) dan tentukan amplitudo serta periode gelombang sinyal navigasi radio.",
      kelas: "XI-A",
      mapel: "Matematika",
      periode: activePeriode,
      deadlineDeltaDays: 4,
      deadlineTime: "23:59",
      izinkanTerlambat: true,
      skorMaksimal: 100,
      sampleAttachment: "lembar-soal-fisika-aerodinamika.pdf",
      status: "Aktif",
      createdOffsetHours: -66,
      submissions: [
        {
          // Siswa kelas XI-A pertama (Dimas Arya Pratama): Dinilai
          studentIndexInClass: 0,
          catatanSiswa: "Grafik gelombang dan perhitungan periode selesai dilampirkan.",
          sampleFile: "jawaban-siswa-matematika-xii.pdf",
          submittedOffsetHours: -30,
          isLate: false,
          nilai: 91,
          umpanBalik: "Skala sumbu dan perhitungan periode sangat akurat.",
          status: "Dinilai",
        },
        {
          // Siswa kelas XI-A kedua: Dikumpulkan (menunggu dinilai)
          studentIndexInClass: 1,
          catatanSiswa: "Mengunggah foto grafik hasil gambar pada kertas milimeter blok.",
          sampleFile: "foto-catatan-jawaban-siswa.png",
          submittedOffsetHours: -10,
          isLate: false,
          status: "Dikumpulkan",
        },
        {
          // SKENARIO PINDAH KELAS (isTransferredClass = true): Qoriatul Aini (saat ini XII-A) punya riwayat di XI-A
          studentNis: "2022001",
          catatanSiswa:
            "Riwayat pengumpulan sebelum perpindahan rombongan belajar ke kelas XII-A.",
          sampleFile: "jawaban-siswa-matematika-xii.pdf",
          submittedOffsetHours: -48,
          isLate: false,
          nilai: 88,
          umpanBalik:
            "Pengerjaan grafik gelombang lengkap dan sudah memenuhi seluruh kriteria penilaian.",
          status: "Dinilai",
        },
      ],
    },
    {
      judul: "Tugas 2: Technical Manual Vocabulary Summary",
      instruksi:
        "Summarize 15 aviation maintenance terms from the technical manual link and provide Indonesian equivalents.",
      kelas: "XI-A",
      mapel: "Bahasa Inggris",
      periode: activePeriode,
      deadlineDeltaDays: 6,
      deadlineTime: "21:00",
      izinkanTerlambat: false,
      skorMaksimal: 100,
      status: "Aktif",
      createdOffsetHours: -30,
      submissions: [
        {
          studentIndexInClass: 0,
          catatanSiswa: "15 maintenance terms summarized cleanly.",
          tautanJawaban: "https://docs.google.com/document/d/vocab-xi-a",
          submittedOffsetHours: -9,
          isLate: false,
          status: "Dikumpulkan",
        },
      ],
    },

    // --- KELAS X-A (Andi 2024001, Dewi Lestari 2024002 NONAKTIF, Rizki 2024003, dll.) ---
    {
      judul: "Tugas 1: Perhitungan Trigonometri Navigasi Dasar",
      instruksi:
        "Selesaikan 5 soal perhitungan sudut elevasi dan jarak tempuh pendaratan pesawat. Unggah berkas PDF atau foto tulisan tangan yang jelas.",
      kelas: "X-A",
      mapel: "Matematika",
      periode: activePeriode,
      deadlineDeltaDays: 5,
      deadlineTime: "23:59",
      izinkanTerlambat: true,
      skorMaksimal: 100,
      sampleAttachment: "lembar-soal-fisika-aerodinamika.pdf",
      status: "Aktif",
      createdOffsetHours: -58,
      submissions: [
        {
          // Andi Prasetyo (2024001): Sudah Dinilai
          studentNis: "2024001",
          studentIndexInClass: 0,
          catatanSiswa:
            "Seluruh 5 soal telah diselesaikan dengan metode perbandingan trigonometri siku-siku.",
          sampleFile: "jawaban-siswa-matematika-xii.pdf",
          submittedOffsetHours: -25,
          isLate: false,
          nilai: 92,
          umpanBalik:
            "Langkah perhitungan sangat rapi dan satuan sudah konsisten. Pertahankan ketelitian pada soal nomor 4.",
          status: "Dinilai",
        },
        {
          // Dewi Lestari (2024002 - NONAKTIF): Dikumpulkan
          studentNis: "2024002",
          studentIndexInClass: 1,
          catatanSiswa:
            "Sudah menyelesaikan latihan sudut elevasi dan melampirkan tautan catatan digital.",
          tautanJawaban: "https://docs.google.com/document/d/contoh-jawaban-dewi",
          submittedOffsetHours: -18,
          isLate: false,
          status: "Dikumpulkan",
        },
        {
          // Rizki Ramadhan (2024003): Terlambat (untuk variasi filter Terlambat di X-A)
          studentNis: "2024003",
          studentIndexInClass: 2,
          catatanSiswa: "Melampirkan foto lembar jawaban trigonometri.",
          sampleFile: "foto-catatan-jawaban-siswa.png",
          submittedOffsetHours: -4,
          isLate: true,
          status: "Terlambat",
        },
      ],
    },
    {
      judul: "Tugas 2: Laporan Pengamatan Lapisan Atmosfer dan Cuaca",
      instruksi:
        "Identifikasi 4 lapisan utama atmosfer beserta ketinggian dan karakteristik suhunya bagi penerbangan sipil.",
      kelas: "X-A",
      mapel: "IPA",
      periode: activePeriode,
      deadlineDeltaDays: 6,
      deadlineTime: "21:00",
      izinkanTerlambat: true,
      skorMaksimal: 100,
      status: "Aktif",
      createdOffsetHours: -35,
      submissions: [
        {
          studentNis: "2024003",
          studentIndexInClass: 2,
          catatanSiswa: "Ringkasan troposfer, stratosfer, mesosfer, dan termosfer sudah lengkap.",
          submittedOffsetHours: -10,
          isLate: false,
          nilai: 87,
          umpanBalik: "Penjelasan lapisan troposfer dan kaitannya dengan awan kumulonimbus sudah bagus.",
          status: "Dinilai",
        },
      ],
    },
    {
      judul: "Draf Tugas Praktikum Pengukuran Tekanan Udara",
      instruksi:
        "Draf instruksi praktikum laboratorium IPA untuk kelas X-A.",
      kelas: "X-A",
      mapel: "IPA",
      periode: activePeriode,
      deadlineDeltaDays: 12,
      deadlineTime: "23:59",
      izinkanTerlambat: false,
      skorMaksimal: 100,
      status: "Draf",
      createdOffsetHours: -5,
      submissions: [],
    },

    // --- KELAS X-B (Putri Ayu Wulandari 2024006 -> semua tugas aktif sudah dikumpulkan = Perlu Dikerjakan 0 tone emerald!) ---
    {
      judul: "Tugas 1: Ringkasan Struktur Teks Laporan Hasil Observasi",
      instruksi:
        "Susun ringkasan struktur teks laporan observasi hangar praktik sebanyak 2 paragraf sesuai pedoman EYD V.",
      kelas: "X-B",
      mapel: "Bahasa Indonesia",
      periode: activePeriode,
      deadlineDeltaDays: 7,
      deadlineTime: "21:00",
      izinkanTerlambat: false,
      skorMaksimal: 100,
      sampleAttachment: "modul-bahasa-indonesia-eyd-laporan.pdf",
      status: "Aktif",
      createdOffsetHours: -54,
      submissions: [
        {
          // Putri Ayu Wulandari (2024006): Sudah Dinilai -> memastikan ada siswa dengan 'Perlu Dikerjakan = 0' (emerald)
          studentNis: "2024006",
          studentIndexInClass: 0,
          catatanSiswa: "Struktur pernyataan umum, deskripsi bagian, dan simpulan sudah disusun.",
          sampleFile: "jawaban-siswa-matematika-xii.pdf",
          submittedOffsetHours: -20,
          isLate: false,
          nilai: 95,
          umpanBalik: "Sangat baik dan sesuai kaidah EYD V.",
          status: "Dinilai",
        },
        {
          studentIndexInClass: 1,
          catatanSiswa: "Sudah mengumpulkan ringkasan observasi bengkel avionic.",
          submittedOffsetHours: -12,
          isLate: false,
          status: "Dikumpulkan",
        },
      ],
    },
    {
      judul: "Tugas 2: Analisis Material Logam Ringan Pesawat",
      instruksi:
        "Bandingkan keunggulan paduan aluminium seri 2024 dengan serat karbon pada konstruksi badan pesawat.",
      kelas: "X-B",
      mapel: "IPA",
      periode: activePeriode,
      deadlineDeltaDays: -4,
      deadlineTime: "20:00",
      izinkanTerlambat: false,
      skorMaksimal: 100,
      status: "Ditutup",
      createdOffsetHours: -180,
      submissions: [
        {
          studentNis: "2024006",
          studentIndexInClass: 0,
          catatanSiswa: "Perbandingan rasio kekuatan terhadap berat aluminium dan komposit.",
          submittedOffsetHours: -120,
          isLate: false,
          nilai: 91,
          umpanBalik: "Pemahaman sifat mekanik material sangat kuat.",
          status: "Dinilai",
        },
        {
          studentIndexInClass: 1,
          catatanSiswa: "Ringkasan sifat anti korosi paduan aluminium.",
          submittedOffsetHours: -130,
          isLate: false,
          nilai: 86,
          umpanBalik: "Sudah tepat, tambahkan contoh bagian pesawat yang menggunakan komposit.",
          status: "Dinilai",
        },
      ],
    },
  ];

  // Tambahkan tugas aktif + ditutup beserta pengumpulan untuk 8 kelas lainnya (X-C, X-D, XI-B..D, XII-B..D)
  for (const cls of allClasses) {
    const namaKelas = cls.namaKelas.trim();
    if (coreShowcaseClasses.has(namaKelas)) continue;
    const validSubjects = getValidSubjectsForClass(namaKelas);
    const primaryMapel = validSubjects[0];
    const secondaryMapel = validSubjects[1] || validSubjects[0];

    if (primaryMapel) {
      assignmentSpecs.push({
        judul: `Tugas Aktif ${primaryMapel} Kelas ${namaKelas}`,
        instruksi: `Kerjakan soal evaluasi pemahaman konsep inti ${primaryMapel} Kelas ${namaKelas} lalu unggah jawaban sebelum tenggat waktu WIB.`,
        kelas: namaKelas,
        mapel: primaryMapel,
        periode: activePeriode,
        deadlineDeltaDays: 6,
        deadlineTime: "23:59",
        izinkanTerlambat: true,
        skorMaksimal: 100,
        status: "Aktif",
        createdOffsetHours: -40,
        submissions: [
          {
            studentIndexInClass: 0,
            catatanSiswa: `Jawaban tugas ${primaryMapel} telah diselesaikan dan diperiksa ulang.`,
            sampleFile: "jawaban-siswa-matematika-xii.pdf",
            submittedOffsetHours: -14,
            isLate: false,
            nilai: 89,
            umpanBalik: "Pengerjaan sangat rapi dan konsep utama sudah dikuasai.",
            status: "Dinilai",
          },
          {
            studentIndexInClass: 1,
            catatanSiswa: `Melampirkan ringkasan jawaban tugas ${primaryMapel}.`,
            submittedOffsetHours: -7,
            isLate: false,
            status: "Dikumpulkan",
          },
        ],
      });
    }

    if (secondaryMapel) {
      assignmentSpecs.push({
        judul: `Evaluasi Tertutup ${secondaryMapel} Kelas ${namaKelas}`,
        instruksi: `Ringkas poin utama pembelajaran ${secondaryMapel} sebagai bahan evaluasi tengah semester Kelas ${namaKelas}.`,
        kelas: namaKelas,
        mapel: secondaryMapel,
        periode: activePeriode,
        deadlineDeltaDays: -5,
        deadlineTime: "21:00",
        izinkanTerlambat: false,
        skorMaksimal: 100,
        status: "Ditutup",
        createdOffsetHours: -200,
        submissions: [
          {
            studentIndexInClass: 0,
            catatanSiswa: `Ringkasan materi ${secondaryMapel} sudah lengkap.`,
            submittedOffsetHours: -150,
            isLate: false,
            nilai: 87,
            umpanBalik: "Baik sekali, penyampaian runtut dan jelas.",
            status: "Dinilai",
          },
        ],
      });
    }
  }

  // =========================================================================
  // 3. INSERT IDEMPOTEN KE DATABASE
  // =========================================================================
  const existingMaterials = await db.select().from(schema.lmsMaterials).all();
  const materialKeySet = new Set(
    existingMaterials.map((m) => `${m.kelas}::${m.mapel}::${m.periode}::${m.judul}`)
  );

  let insertedMaterials = 0;
  for (const spec of materialSpecs) {
    const scope = resolveScopeTeacher(spec.kelas, spec.mapel);
    if (!scope) continue;

    const key = `${spec.kelas}::${spec.mapel}::${spec.periode}::${spec.judul}`;
    if (materialKeySet.has(key)) continue;

    const fileMeta = spec.sampleFile ? sampleFileMeta(spec.sampleFile) : null;
    const ts = shiftUtcIso(spec.offsetHours);

    await db.insert(schema.lmsMaterials).values({
      judul: spec.judul,
      deskripsi: spec.deskripsi,
      mapel: spec.mapel,
      kelas: spec.kelas,
      periode: spec.periode,
      teacherId: scope.teacherId,
      teacherName: scope.teacherName,
      createdByUserId: scope.createdByUserId,
      tipeMateri: spec.tipeMateri,
      kontenTeks: spec.tipeMateri === "Teks" ? spec.kontenTeks || null : null,
      fileUrl: spec.tipeMateri === "Dokumen" && fileMeta ? fileMeta.url : null,
      fileName: spec.tipeMateri === "Dokumen" && fileMeta ? fileMeta.name : null,
      fileSize: spec.tipeMateri === "Dokumen" && fileMeta ? fileMeta.size : null,
      storageProvider:
        spec.tipeMateri === "Dokumen" && fileMeta
          ? fileMeta.storageProvider
          : spec.tipeMateri === "Video" || spec.tipeMateri === "Tautan"
            ? "EXTERNAL"
            : null,
      videoUrl:
        spec.tipeMateri === "Video" || spec.tipeMateri === "Tautan"
          ? spec.videoUrl || null
          : null,
      isPublished: spec.isPublished,
      createdAt: ts,
      updatedAt: ts,
    });

    materialKeySet.add(key);
    insertedMaterials += 1;
  }

  const existingAssignments = await db.select().from(schema.lmsAssignments).all();
  const assignmentByKey = new Map(
    existingAssignments.map((a) => [
      `${a.kelas}::${a.mapel}::${a.periode}::${a.judul}`,
      a,
    ])
  );

  let insertedAssignments = 0;
  let insertedSubmissions = 0;

  for (const spec of assignmentSpecs) {
    const scope = resolveScopeTeacher(spec.kelas, spec.mapel);
    if (!scope) continue;

    const key = `${spec.kelas}::${spec.mapel}::${spec.periode}::${spec.judul}`;
    let assignmentId = assignmentByKey.get(key)?.id;

    if (!assignmentId) {
      const attMeta = spec.sampleAttachment
        ? sampleFileMeta(spec.sampleAttachment)
        : null;
      const createdTs = shiftUtcIso(spec.createdOffsetHours);
      const batasWaktu = shiftWibIso(
        todayWib,
        spec.deadlineDeltaDays,
        spec.deadlineTime || "23:59"
      );

      const [created] = await db
        .insert(schema.lmsAssignments)
        .values({
          judul: spec.judul,
          instruksi: spec.instruksi,
          mapel: spec.mapel,
          kelas: spec.kelas,
          periode: spec.periode,
          teacherId: scope.teacherId,
          teacherName: scope.teacherName,
          createdByUserId: scope.createdByUserId,
          batasWaktu,
          izinkanTerlambat: spec.izinkanTerlambat,
          skorMaksimal: spec.skorMaksimal ?? 100,
          lampiranUrl: attMeta ? attMeta.url : null,
          lampiranNama: attMeta ? attMeta.name : null,
          lampiranSize: attMeta ? attMeta.size : null,
          lampiranStorageProvider: attMeta ? attMeta.storageProvider : null,
          status: spec.status,
          createdAt: createdTs,
          updatedAt: createdTs,
        })
        .returning();

      assignmentId = created.id;
      assignmentByKey.set(key, created);
      insertedAssignments += 1;
    }

    const classStudents = studentsByClass.get(spec.kelas) || [];
    for (const subSpec of spec.submissions) {
      const targetStudent =
        (subSpec.studentNis ? studentByNis.get(subSpec.studentNis) : undefined) ||
        (typeof subSpec.studentIndexInClass === "number"
          ? classStudents[subSpec.studentIndexInClass]
          : undefined);
      if (!targetStudent) continue;

      const [alreadySub] = await db
        .select({ id: schema.lmsSubmissions.id })
        .from(schema.lmsSubmissions)
        .where(
          and(
            eq(schema.lmsSubmissions.assignmentId, assignmentId),
            eq(schema.lmsSubmissions.studentId, targetStudent.id)
          )
        )
        .limit(1);
      if (alreadySub) continue;

      const subFileMeta = subSpec.sampleFile
        ? sampleFileMeta(subSpec.sampleFile)
        : null;
      const subTs = shiftUtcIso(subSpec.submittedOffsetHours);
      const gradedTs =
        subSpec.status === "Dinilai"
          ? shiftUtcIso(Math.min(-1, subSpec.submittedOffsetHours + 4))
          : null;

      await db
        .insert(schema.lmsSubmissions)
        .values({
          assignmentId,
          studentId: targetStudent.id,
          catatanSiswa: subSpec.catatanSiswa ?? null,
          fileUrl: subFileMeta ? subFileMeta.url : null,
          fileName: subFileMeta ? subFileMeta.name : null,
          fileSize: subFileMeta ? subFileMeta.size : null,
          storageProvider: subFileMeta ? subFileMeta.storageProvider : null,
          tautanJawaban: subSpec.tautanJawaban ?? null,
          submittedAt: subTs,
          isLate: subSpec.isLate,
          nilai: subSpec.status === "Dinilai" ? (subSpec.nilai ?? 85) : null,
          umpanBalik:
            subSpec.status === "Dinilai" ? (subSpec.umpanBalik ?? null) : null,
          status: subSpec.status,
          gradedBy: subSpec.status === "Dinilai" ? scope.teacherName : null,
          gradedByUserId:
            subSpec.status === "Dinilai" ? scope.createdByUserId : null,
          gradedAt: gradedTs,
          updatedAt: gradedTs || subTs,
        })
        .onConflictDoNothing();

      insertedSubmissions += 1;
    }
  }

  console.log(
    `✅ LMS Scenario Seed selesai: +${insertedMaterials} materi, +${insertedAssignments} tugas, +${insertedSubmissions} pengumpulan.`
  );
  return {
    insertedMaterials,
    insertedAssignments,
    insertedSubmissions,
  };
}

// Jalankan langsung bila dipanggil via CLI: npx tsx src/db/seed-lms-scenarios.ts [--reset]
const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.basename(process.argv[1]).includes("seed-lms-scenarios");

if (isDirectRun) {
  const reset = process.argv.includes("--reset");
  seedLmsScenarios({ reset })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Gagal menjalankan seed-lms-scenarios:", err);
      process.exit(1);
    });
}
