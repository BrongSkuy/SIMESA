import { NextResponse } from "next/server";
import { z } from "zod";
import { AUDIT_ACTIONS, AUDIT_MODULES } from "@/lib/audit";
import { APP_ROLES } from "@/lib/rbac";
import {
  CASE_STATUSES,
  CONFIDENTIALITY_LEVELS,
  COUNSELING_CATEGORIES,
  COUNSELING_SERVICES,
  DISPENSATION_REASONS,
  DISPENSATION_STATUSES,
  HOME_VISIT_STATUSES,
  MONITORING_ASPECTS,
} from "@/lib/counseling";
import { STATEMENT_LETTER_TYPES } from "@/lib/violations";
import {
  WHATSAPP_ATTENDANCE_STATUSES,
  WHATSAPP_PROVIDER_MODES,
  WHATSAPP_TEMPLATE_CATEGORIES,
  WHATSAPP_TRIGGER_MODES,
} from "@/lib/whatsapp";
import {
  LIBRARY_BOOK_STATUSES,
  LIBRARY_BOOK_TYPES,
  LIBRARY_CATEGORIES,
} from "@/lib/library";
import {
  LMS_ASSIGNMENT_STATUSES,
  LMS_MATERIAL_TYPES,
  LMS_STORAGE_PROVIDERS,
} from "@/lib/lms";
import {
  MADING_CATEGORIES,
  MADING_STATUSES,
  MADING_STORAGE_PROVIDERS,
} from "@/lib/mading";
import {
  EVALUATION_ASPECTS,
  isValidIsoDateString,
} from "@/lib/evaluations";

const nonEmptyTrimmed = (message: string, maxLen = 255) =>
  z
    .string({ error: message })
    .trim()
    .min(1, message)
    .max(maxLen, `Maksimal ${maxLen} karakter`);

const optionalTrimmed = (maxLen = 1000) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullish()
    .transform((v) =>
      v === null || v === undefined || v === "" ? undefined : v
    );

export type ParseResult<T> =
  | { success: true; data: T }
  | { success: false; response: NextResponse };

/**
 * Mem-parse dan memvalidasi JSON body menggunakan schema Zod.
 * Mengembalikan NextResponse 400 terstruktur bila payload rusak atau tidak memenuhi skema.
 */
export async function parseJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>
): Promise<ParseResult<T>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      success: false,
      response: NextResponse.json(
        { error: "Format payload JSON tidak valid" },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    const firstMessage = issues[0]?.message || "Data yang dikirim tidak valid";
    return {
      success: false,
      response: NextResponse.json(
        { error: firstMessage, details: issues },
        { status: 400 }
      ),
    };
  }

  return { success: true, data: parsed.data };
}

// ============================================================
// 1. Attendance & Presensi
// ============================================================
export const attendanceStatusSchema = z.enum(["Hadir", "Izin", "Sakit", "Alfa"], {
  error: "Terdapat ID siswa atau status kehadiran yang tidak valid.",
});

export const attendancePostSchema = z.object({
  tanggal: z
    .string({ error: "Tanggal presensi wajib diisi" })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD"),
  mapel: optionalTrimmed(120),
  records: z
    .array(
      z.object({
        studentId: nonEmptyTrimmed(
          "Terdapat ID siswa atau status kehadiran yang tidak valid.",
          100
        ),
        status: attendanceStatusSchema,
      }),
      { error: "Data absensi tidak valid" }
    )
    .min(1, "Data absensi tidak valid"),
});

// ============================================================
// 2. Audit Logs & Login Security
// ============================================================
export const auditLogPostSchema = z.object({
  action: z.enum(AUDIT_ACTIONS, {
    error: "Nilai action atau module tidak valid",
  }),
  module: z.enum(AUDIT_MODULES, {
    error: "Nilai action atau module tidak valid",
  }),
  targetId: optionalTrimmed(120),
  targetName: optionalTrimmed(200),
  description: nonEmptyTrimmed(
    "Parameter action, module, dan description wajib diisi",
    1000
  ),
  details: z.union([z.string(), z.record(z.string(), z.unknown())]).nullish(),
});

export const loginSecurityPostSchema = z.object({
  action: z.enum(["failed", "reset"], {
    error: "Aksi tidak dikenali. Gunakan 'failed' atau 'reset'.",
  }),
  identifier: nonEmptyTrimmed("Identifier wajib disertakan", 160),
});

// ============================================================
// 3. Auth Accounts & User Profile
// ============================================================
export const authAccountCreateSchema = z.object({
  name: nonEmptyTrimmed("Nama lengkap wajib diisi", 120),
  username: z
    .string({ error: "Username login minimal harus 4 karakter" })
    .trim()
    .min(4, "Username login minimal harus 4 karakter")
    .max(80, "Username login maksimal 80 karakter"),
  password: z
    .string({ error: "Kata sandi awal minimal harus 4 karakter" })
    .trim()
    .min(4, "Kata sandi awal minimal harus 4 karakter")
    .max(128, "Kata sandi maksimal 128 karakter"),
  appRole: z
    .string({ error: "Peran utama yang dipilih tidak valid" })
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(
      z.enum(APP_ROLES, {
        error: "Peran utama yang dipilih tidak valid",
      })
    ),
  additionalRoles: z.array(z.string()).optional(),
  email: z.string().trim().max(160).nullish(),
  jenisKelamin: z.enum(["L", "P"]).optional(),
  waliKelasTarget: optionalTrimmed(80),
});

export const authAccountEditSchema = z.object({
  name: nonEmptyTrimmed("Nama wajib diisi", 120),
  username: z.string().trim().max(80).nullish(),
  appRole: z.string().trim().max(40).optional(),
  additionalRoles: z.array(z.string()).optional(),
  waliKelasTarget: optionalTrimmed(80),
});

export const authAccountResetPasswordSchema = z.object({
  newPassword: z
    .string({ error: "Password baru wajib diisi minimal 4 karakter" })
    .trim()
    .min(4, "Password baru wajib diisi minimal 4 karakter")
    .max(128, "Password baru maksimal 128 karakter"),
});

export const authAccountStatusSchema = z.object({
  banned: z.boolean({ error: "Status penangguhan harus berupa boolean" }),
});

export const userProfilePatchSchema = z.object({
  name: z.string().trim().min(1, "Nama lengkap tidak boleh kosong").max(120, "Nama lengkap maksimal 120 karakter").optional(),
  image: z.union([z.string(), z.null()]).optional(),
});

// ============================================================
// 4. Classes, Subjects, Students, Teachers, Academic Years
// ============================================================
export const classCreateSchema = z.object({
  namaKelas: nonEmptyTrimmed("Nama kelas dan tingkat wajib diisi", 80),
  tingkat: nonEmptyTrimmed("Nama kelas dan tingkat wajib diisi", 40),
  waliKelas: optionalTrimmed(120),
});

export const classUpdateSchema = classCreateSchema;

export const subjectCreateSchema = z.object({
  namaMapel: nonEmptyTrimmed("Nama pelajaran wajib diisi", 120),
  teacherId: optionalTrimmed(100),
  kelasDiampu: optionalTrimmed(500),
});

export const subjectUpdateSchema = z.object({
  namaMapel: nonEmptyTrimmed("Nama mata pelajaran wajib diisi", 120),
  teacherId: optionalTrimmed(100),
  kelasDiampu: optionalTrimmed(500),
});

export const studentCreateSchema = z.object({
  nis: z
    .string({ error: "Semua field wajib diisi" })
    .trim()
    .min(4, "NIS minimal 4 karakter (digunakan sebagai kata sandi default)")
    .max(40, "NIS maksimal 40 karakter"),
  namaLengkap: nonEmptyTrimmed("Semua field wajib diisi", 120),
  kelas: nonEmptyTrimmed("Semua field wajib diisi", 80),
  angkatan: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1, "Semua field wajib diisi").max(20)),
  jenisKelamin: z.enum(["L", "P"], { error: "Jenis kelamin harus 'L' atau 'P'" }),
  foto: z.string().nullish(),
  namaOrtu: optionalTrimmed(120),
  noWaOrtu: optionalTrimmed(30),
  waOptIn: z.boolean().optional(),
});

export const studentUpdateSchema = z.object({
  nis: z.string().trim().min(4, "NIS minimal 4 karakter").max(40).optional(),
  namaLengkap: nonEmptyTrimmed("Nama lengkap wajib diisi", 120),
  kelas: nonEmptyTrimmed("Kelas wajib diisi", 80),
  angkatan: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1, "Angkatan wajib diisi").max(20)),
  jenisKelamin: z.enum(["L", "P"], { error: "Jenis kelamin harus 'L' atau 'P'" }),
  status: optionalTrimmed(30),
  foto: z.string().nullish(),
  namaOrtu: z.string().trim().max(120).nullish(),
  noWaOrtu: z.string().trim().max(30).nullish(),
  waOptIn: z.boolean().optional(),
});

export const studentBulkSchema = z.object({
  students: z
    .array(
      z.object({
        nis: z.union([z.string(), z.number()]).transform((v) => String(v ?? "")),
        namaLengkap: z.union([z.string(), z.number()]).transform((v) => String(v ?? "")),
        kelas: z.union([z.string(), z.number()]).transform((v) => String(v ?? "")),
        angkatan: z.union([z.string(), z.number()]).transform((v) => String(v ?? "")),
        jenisKelamin: z.union([z.string(), z.number()]).transform((v) => String(v ?? "")),
        namaOrtu: z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? undefined : String(v))),
        noWaOrtu: z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? undefined : String(v))),
      }),
      { error: "Data siswa kosong" }
    )
    .min(1, "Data siswa kosong")
    .max(2000, "Maksimal 2000 data siswa per impor"),
});

export const teacherCreateSchema = z.object({
  nip: z
    .string({ error: "NIP dan nama wajib diisi" })
    .trim()
    .min(4, "NIP minimal harus 4 karakter (untuk keamanan password)")
    .max(50, "NIP maksimal 50 karakter"),
  namaLengkap: nonEmptyTrimmed("NIP dan nama wajib diisi", 120),
  jenisKelamin: z.enum(["L", "P"]).optional(),
  foto: z.string().nullish(),
});

export const teacherUpdateSchema = z.object({
  nip: z.string().trim().min(4, "NIP minimal 4 karakter").max(50).optional(),
  namaLengkap: nonEmptyTrimmed("Nama lengkap wajib diisi", 120),
  jenisKelamin: z.enum(["L", "P"]).optional(),
  status: optionalTrimmed(30),
  foto: z.string().nullish(),
});

export const academicYearCreateSchema = z.object({
  tahunAjaran: nonEmptyTrimmed("Tahun ajaran dan semester wajib diisi", 30),
  semester: z.enum(["Ganjil", "Genap"], {
    error: "Semester harus bernilai 'Ganjil' atau 'Genap'",
  }),
  isActive: z.boolean().optional(),
});

export const academicYearUpdateSchema = z.object({
  id: nonEmptyTrimmed("ID wajib diisi", 100),
  tahunAjaran: z.string().trim().min(1).max(30).optional(),
  semester: z.enum(["Ganjil", "Genap"]).optional(),
  isActive: z.boolean().optional(),
});

// ============================================================
// 5. SPK, Nilai & E-Rapor / Curriculum
// ============================================================
export const spkCriteriaPutSchema = z
  .array(
    z.object({
      id: nonEmptyTrimmed("ID kriteria wajib diisi", 100),
      bobot: z
        .number({ error: "Setiap bobot kriteria harus bernilai antara 0% hingga 100%" })
        .finite("Setiap bobot kriteria harus bernilai antara 0% hingga 100%")
        .min(0, "Setiap bobot kriteria harus bernilai antara 0% hingga 100%")
        .max(100, "Setiap bobot kriteria harus bernilai antara 0% hingga 100%"),
    }),
    { error: "Data bobot kriteria tidak valid" }
  )
  .min(1, "Data bobot kriteria tidak valid");

export const spkScoresPostSchema = z.object({
  kelas: nonEmptyTrimmed("Data nilai tidak valid", 80),
  criteriaId: nonEmptyTrimmed("Data nilai tidak valid", 100),
  mapel: optionalTrimmed(120),
  categories: z.array(z.string().trim().max(80)).optional(),
  records: z.array(
    z.object({
      studentId: nonEmptyTrimmed("ID siswa wajib diisi", 100),
      details: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
    }),
    { error: "Data nilai tidak valid" }
  ),
});

export const spkPublishPostSchema = z.object({
  periode: nonEmptyTrimmed("Parameter periode wajib", 60),
  bypassValidation: z.boolean().optional(),
});

export const spkArchivePostSchema = z.object({
  namaFile: nonEmptyTrimmed("Nama file dan konten file wajib diisi", 255),
  pathFile: nonEmptyTrimmed("Nama file dan konten file wajib diisi", 20_000_000),
  periode: optionalTrimmed(60),
});

export const eraporStatusSchema = z.enum(["Draf", "Disahkan", "Diterbitkan"], {
  error: "Status rapor tujuan tidak valid",
});

export const eraporEkskulItemSchema = z.object({
  nama: optionalTrimmed(120),
  nilai: optionalTrimmed(60),
  keterangan: optionalTrimmed(500),
});

export const eraporNotePostSchema = z.object({
  studentId: nonEmptyTrimmed("ID Siswa wajib diisi", 100),
  periode: optionalTrimmed(60),
  catatanWaliKelas: optionalTrimmed(2000),
  ekskulNama: optionalTrimmed(200),
  ekskulNilai: optionalTrimmed(60),
  ekskulKeterangan: optionalTrimmed(1000),
  ekskulList: z
    .array(eraporEkskulItemSchema)
    .max(10, "Maksimal 10 kegiatan ekstrakurikuler per siswa")
    .optional(),
  statusRapor: eraporStatusSchema.optional(),
});

export const eraporPublishClassSchema = z.object({
  kelas: nonEmptyTrimmed("Nama kelas wajib dipilih", 80),
  targetStatus: eraporStatusSchema,
  periode: optionalTrimmed(60),
});

export const curriculumPostSchema = z.object({
  type: z.enum(["default", "subject"]).optional(),
  mapel: optionalTrimmed(120),
  kkm: z.union([z.number(), z.string()]).nullish(),
  resetToDefault: z.boolean().optional(),
  tingkat: optionalTrimmed(40),
  capaianKompetensi: optionalTrimmed(1000),
});

export const predicateThresholdsPutSchema = z.object({
  minA: z.union([z.number(), z.string()]),
  minB: z.union([z.number(), z.string()]),
  minC: z.union([z.number(), z.string()]),
});

// ============================================================
// 5b. Modul Ekstrakurikuler
// ============================================================
export const extracurricularCreateSchema = z.object({
  nama: nonEmptyTrimmed("Nama ekstrakurikuler wajib diisi", 120),
  kategori: optionalTrimmed(80),
  deskripsi: optionalTrimmed(1000),
  jadwal: optionalTrimmed(160),
  lokasi: optionalTrimmed(160),
  pembinaUserId: optionalTrimmed(100),
  pembinaNama: optionalTrimmed(120),
  kuota: z.union([z.number(), z.string()]).nullish(),
  isOpenRegistration: z.boolean().optional(),
});

export const extracurricularPatchSchema = z.object({
  nama: optionalTrimmed(120),
  kategori: optionalTrimmed(80),
  deskripsi: optionalTrimmed(1000),
  jadwal: optionalTrimmed(160),
  lokasi: optionalTrimmed(160),
  pembinaUserId: optionalTrimmed(100),
  pembinaNama: optionalTrimmed(120),
  kuota: z.union([z.number(), z.string()]).nullish(),
  isOpenRegistration: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const enrollmentCreateSchema = z.object({
  extracurricularId: nonEmptyTrimmed("ID ekstrakurikuler wajib dipilih", 100),
  studentId: optionalTrimmed(100), // opsional untuk siswa (otomatis akun sendiri), wajib untuk admin/pembina
  periode: optionalTrimmed(60),
});

export const enrollmentPatchSchema = z.object({
  status: z.enum(["Menunggu", "Disetujui", "Ditolak", "Keluar"]).optional(),
  nilaiPredikat: z
    .enum(["Sangat Baik", "Baik", "Cukup", "Kurang", ""])
    .nullish(),
  nilaiAngka: z.union([z.number(), z.string()]).nullish(),
  keterangan: optionalTrimmed(1000),
});

export const enrollmentBatchGradesSchema = z.object({
  extracurricularId: nonEmptyTrimmed("ID ekstrakurikuler wajib diisi", 100),
  periode: optionalTrimmed(60),
  grades: z
    .array(
      z.object({
        enrollmentId: nonEmptyTrimmed("ID keanggotaan wajib diisi", 100),
        nilaiPredikat: z
          .enum(["Sangat Baik", "Baik", "Cukup", "Kurang", ""])
          .nullish(),
        nilaiAngka: z.union([z.number(), z.string()]).nullish(),
        keterangan: optionalTrimmed(1000),
      })
    )
    .min(1, "Minimal 1 data penilaian anggota wajib diisi")
    .max(500),
});

// ============================================================
// 6. Counseling BK & Dispensations
// ============================================================
export const counselingSessionCreateSchema = z.object({
  studentId: nonEmptyTrimmed("Semua kolom bertanda bintang wajib diisi", 100),
  tanggal: nonEmptyTrimmed("Semua kolom bertanda bintang wajib diisi", 30),
  waktuMulai: nonEmptyTrimmed("Semua kolom bertanda bintang wajib diisi", 20),
  waktuSelesai: nonEmptyTrimmed("Semua kolom bertanda bintang wajib diisi", 20),
  kategori: z.enum(COUNSELING_CATEGORIES, {
    error: "Kategori konseling tidak valid",
  }),
  jenisLayanan: z.enum(COUNSELING_SERVICES, {
    error: "Jenis layanan konseling tidak valid",
  }),
  tingkatKerahasiaan: z.enum(CONFIDENTIALITY_LEVELS).optional(),
  pokokMasalah: nonEmptyTrimmed("Semua kolom bertanda bintang wajib diisi", 2000),
  pendekatanKonseling: optionalTrimmed(2000),
  hasilKonseling: optionalTrimmed(2000),
  tindakLanjut: optionalTrimmed(2000),
  statusKasus: z.enum(CASE_STATUSES).optional(),
  counselorNameCustom: optionalTrimmed(120),
  createDispensation: z.boolean().optional(),
});

export const counselingSessionPatchSchema = z.object({
  tanggal: z.string().trim().min(1).max(30).optional(),
  waktuMulai: z.string().trim().min(1).max(20).optional(),
  waktuSelesai: z.string().trim().min(1).max(20).optional(),
  kategori: z.enum(COUNSELING_CATEGORIES).optional(),
  jenisLayanan: z.enum(COUNSELING_SERVICES).optional(),
  tingkatKerahasiaan: z.enum(CONFIDENTIALITY_LEVELS).optional(),
  pokokMasalah: z.string().trim().min(1).max(2000).optional(),
  pendekatanKonseling: z.string().trim().max(2000).nullish(),
  hasilKonseling: z.string().trim().max(2000).nullish(),
  tindakLanjut: z.string().trim().max(2000).nullish(),
  statusKasus: z.enum(CASE_STATUSES).optional(),
});

export const monitoringCreateSchema = z.object({
  studentId: nonEmptyTrimmed(
    "Siswa, aspek pengamatan, dan catatan perkembangan wajib diisi",
    100
  ),
  tanggal: optionalTrimmed(30),
  aspekPengamatan: z.enum(MONITORING_ASPECTS, {
    error: "Aspek pengamatan tidak valid",
  }),
  catatanPerkembangan: nonEmptyTrimmed(
    "Siswa, aspek pengamatan, dan catatan perkembangan wajib diisi",
    2000
  ),
  rekomendasi: optionalTrimmed(2000),
  recordedByCustom: optionalTrimmed(120),
});

export const monitoringPatchSchema = z.object({
  id: nonEmptyTrimmed("ID catatan pantauan wajib diisi", 100),
  tanggal: z.string().trim().min(1).max(30).optional(),
  aspekPengamatan: z
    .enum(MONITORING_ASPECTS, {
      error: "Aspek pengamatan tidak valid",
    })
    .optional(),
  catatanPerkembangan: nonEmptyTrimmed(
    "Catatan perkembangan perilaku siswa wajib diisi",
    2000
  ).optional(),
  rekomendasi: z.string().trim().max(2000).nullish(),
});

export const dispensationCreateSchema = z.object({
  studentId: nonEmptyTrimmed("Semua kolom bertanda bintang wajib diisi", 100),
  tanggal: optionalTrimmed(30),
  jamMulai: nonEmptyTrimmed("Semua kolom bertanda bintang wajib diisi", 20),
  jamSelesai: nonEmptyTrimmed("Semua kolom bertanda bintang wajib diisi", 20),
  keperluan: z.enum(DISPENSATION_REASONS, {
    error: "Keperluan dispensasi tidak valid",
  }),
  keterangan: optionalTrimmed(1000),
  diterbitkanOlehCustom: optionalTrimmed(120),
});

export const dispensationPatchSchema = z.object({
  id: nonEmptyTrimmed("ID surat dan status baru wajib ditentukan", 100),
  statusDispensasi: z.enum(DISPENSATION_STATUSES, {
    error: "Status dispensasi tidak valid",
  }),
  keterangan: optionalTrimmed(1000),
});

// ============================================================
// 7. Violations & Warning Letters
// ============================================================
export const violationCreateSchema = z.object({
  studentId: nonEmptyTrimmed("Siswa dan jenis pelanggaran wajib diisi", 100),
  violationTypeId: nonEmptyTrimmed("Siswa dan jenis pelanggaran wajib diisi", 100),
  tanggal: optionalTrimmed(30),
  poin: z
    .number()
    .int("Poin pelanggaran harus berupa bilangan bulat")
    .min(0, "Poin pelanggaran minimal 0")
    .max(500, "Poin pelanggaran maksimal 500")
    .nullish(),
  lokasi: optionalTrimmed(200),
  keterangan: optionalTrimmed(2000),
  reportedByCustom: optionalTrimmed(120),
});

export const violationPatchSchema = z.object({
  status: z.enum(["Tercatat", "Diproses BK", "Selesai Dibina"]).optional(),
  tindakLanjut: z
    .string()
    .trim()
    .max(2000)
    .nullish()
    .transform((v) => v ?? undefined),
  poin: z
    .number()
    .int("Bobot poin harus berupa bilangan bulat antara 1 sampai 100")
    .min(1, "Bobot poin harus berupa bilangan bulat antara 1 sampai 100")
    .max(100, "Bobot poin harus berupa bilangan bulat antara 1 sampai 100")
    .optional(),
  keterangan: z
    .string()
    .trim()
    .max(2000)
    .nullish()
    .transform((v) => v ?? undefined),
  lokasi: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => v ?? undefined),
});

export const violationTypePostSchema = z.object({
  id: optionalTrimmed(100),
  kode: nonEmptyTrimmed("Kode, nama pelanggaran, dan kategori wajib diisi", 40),
  namaPelanggaran: nonEmptyTrimmed(
    "Kode, nama pelanggaran, dan kategori wajib diisi",
    200
  ),
  kategori: z.enum(["Ringan", "Sedang", "Berat"], {
    error: "Kategori pelanggaran harus Ringan, Sedang, atau Berat",
  }),
  poinDefault: z
    .union([z.number(), z.string()], {
      error: "Bobot poin baku harus berupa bilangan bulat antara 1 sampai 100",
    })
    .transform((v) => Number(v))
    .pipe(
      z
        .number({
          error: "Bobot poin baku harus berupa bilangan bulat antara 1 sampai 100",
        })
        .int("Bobot poin baku harus berupa bilangan bulat antara 1 sampai 100")
        .min(1, "Bobot poin baku harus berupa bilangan bulat antara 1 sampai 100")
        .max(100, "Bobot poin baku harus berupa bilangan bulat antara 1 sampai 100")
    ),
  deskripsiSanksi: optionalTrimmed(1000),
});

const thresholdNumberSchema = z
  .union([z.number(), z.string()], {
    error: "Nilai ambang batas harus berupa bilangan bulat",
  })
  .transform((v) => Number(v))
  .pipe(
    z
      .number({ error: "Nilai ambang batas harus berupa bilangan bulat" })
      .int("Nilai ambang batas harus berupa bilangan bulat")
      .min(1, "Nilai ambang batas minimal 1")
      .max(1000, "Nilai ambang batas maksimal 1000")
  );

export const violationThresholdsPostSchema = z.union([
  z.object({
    resetToDefault: z.literal(true),
  }),
  z.object({
    resetToDefault: z.literal(false).optional(),
    PEMBINAAN_LISAN: thresholdNumberSchema,
    SP_1: thresholdNumberSchema,
    SP_2: thresholdNumberSchema,
    SP_3: thresholdNumberSchema,
  }),
]);

export const warningLetterPostSchema = z.object({
  studentId: nonEmptyTrimmed("Siswa dan tingkat SP wajib ditentukan", 100),
  tingkatSp: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v))
    .pipe(z.number().int().min(1, "Tingkat SP harus 1, 2, atau 3").max(3, "Tingkat SP harus 1, 2, atau 3")),
  tanggalTerbit: optionalTrimmed(30),
  nomorSuratCustom: optionalTrimmed(120),
  statusPanggilan: z
    .enum(["Menunggu Panggilan", "Hadir", "Tidak Hadir"])
    .optional(),
  catatanMediasi: optionalTrimmed(2000),
  jenisPelanggaran: optionalTrimmed(1000),
  tingkatPelanggaran: z.enum(["ringan", "sedang", "berat"]).optional(),
  tanggalSp1: optionalTrimmed(40),
  tanggalSp2: optionalTrimmed(40),
  tanggalEfektifKeluar: optionalTrimmed(40),
  waliKelasNama: optionalTrimmed(120),
});

export const warningLetterPatchSchema = z.object({
  id: nonEmptyTrimmed("ID surat peringatan wajib diisi", 100),
  statusPanggilan: z.enum(["Menunggu Panggilan", "Hadir", "Tidak Hadir"], {
    error: "Status panggilan harus Menunggu Panggilan, Hadir, atau Tidak Hadir",
  }),
});

export const statementLetterPostSchema = z.object({
  studentId: nonEmptyTrimmed("Siswa wajib dipilih", 100),
  jenisPernyataan: z.enum(STATEMENT_LETTER_TYPES, {
    error: "Jenis surat pernyataan harus PEMBINAAN atau DO",
  }),
  tanggalSurat: optionalTrimmed(30),
  tempatTanggalLahir: optionalTrimmed(120),
  tahunPelajaran: optionalTrimmed(30),
  waliKelasNama: optionalTrimmed(120),
  catatan: optionalTrimmed(1000),
});

export const homeVisitCreateSchema = z.object({
  studentId: nonEmptyTrimmed("Siswa wajib dipilih", 100),
  tanggal: optionalTrimmed(30),
  namaOrangTua: optionalTrimmed(120),
  pekerjaanOrangTua: optionalTrimmed(120),
  alamatRumah: optionalTrimmed(400),
  teleponOrangTua: optionalTrimmed(60),
  tujuanKunjungan: optionalTrimmed(2000),
  hasilWawancara: optionalTrimmed(3000),
  kesimpulan: optionalTrimmed(2000),
  waliKelasNama: optionalTrimmed(120),
  statusKunjungan: z.enum(HOME_VISIT_STATUSES).optional(),
});

export const homeVisitPatchSchema = z.object({
  id: nonEmptyTrimmed("ID laporan kunjungan wajib diisi", 100),
  tanggal: optionalTrimmed(30),
  namaOrangTua: z.string().trim().max(120).nullish(),
  pekerjaanOrangTua: z.string().trim().max(120).nullish(),
  alamatRumah: z.string().trim().max(400).nullish(),
  teleponOrangTua: z.string().trim().max(60).nullish(),
  tujuanKunjungan: z.string().trim().max(2000).nullish(),
  hasilWawancara: z.string().trim().max(3000).nullish(),
  kesimpulan: z.string().trim().max(2000).nullish(),
  waliKelasNama: z.string().trim().max(120).nullish(),
  statusKunjungan: z.enum(HOME_VISIT_STATUSES).optional(),
});

// ============================================================
// 8. WhatsApp Bot & Notifikasi Kehadiran (Fitur 14)
// ============================================================
export const whatsappSettingsPutSchema = z.object({
  senderName: nonEmptyTrimmed("Nama pengirim wajib diisi", 120),
  senderPhone: nonEmptyTrimmed("Nomor WhatsApp pengirim wajib diisi", 30),
  providerMode: z.enum(WHATSAPP_PROVIDER_MODES, {
    error: "Mode pengiriman WhatsApp tidak valid",
  }),
  triggerMode: z.enum(WHATSAPP_TRIGGER_MODES, {
    error: "Mode pemicu pengiriman tidak valid",
  }),
  autoScheduleEnabled: z.boolean(),
  scheduledTime: z
    .string({ error: "Jam pengiriman wajib diisi" })
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Format jam harus HH:MM"),
  scheduledDays: z
    .array(z.number().int().min(0).max(6))
    .min(1, "Pilih minimal satu hari pengiriman"),
  timezone: optionalTrimmed(60),
  notifyStatuses: z
    .array(z.enum(WHATSAPP_ATTENDANCE_STATUSES))
    .min(1, "Pilih minimal satu status kehadiran"),
  activeTemplateKode: nonEmptyTrimmed("Template aktif wajib dipilih", 60),
  messageDelayMs: z.number().int().min(1000).max(15000).optional(),
  quietHoursStart: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/)
    .optional(),
  quietHoursEnd: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/)
    .optional(),
  retryLimit: z.number().int().min(1).max(10).optional(),
});

export const whatsappSessionPostSchema = z.object({
  action: z.enum(["connect_qr", "connect_pairing", "disconnect"], {
    error: "Aksi koneksi perangkat tidak valid",
  }),
  phone: optionalTrimmed(30),
});

export const whatsappRecipientPatchSchema = z.object({
  studentId: nonEmptyTrimmed("ID siswa wajib diisi", 100),
  namaOrtu: z.string().trim().max(120).nullish(),
  noWaOrtu: z.string().trim().max(30).nullish(),
  waOptIn: z.boolean().optional(),
});

export const whatsappTemplateUpsertSchema = z.object({
  id: optionalTrimmed(100),
  kode: nonEmptyTrimmed("Kode template wajib diisi", 60),
  nama: nonEmptyTrimmed("Nama template wajib diisi", 120),
  kategori: z.enum(WHATSAPP_TEMPLATE_CATEGORIES, {
    error: "Kategori template tidak valid",
  }),
  isiTemplate: nonEmptyTrimmed("Isi teks pesan wajib diisi", 4000),
  isActive: z.boolean().optional(),
});

export const whatsappBroadcastPostSchema = z.object({
  targetScope: z.enum(["semua", "tingkat", "kelas", "selected"], {
    error: "Target penerima siaran tidak valid",
  }),
  targetValue: optionalTrimmed(80),
  studentIds: z.array(z.string().trim().min(1)).max(1000).optional(),
  templateKode: optionalTrimmed(60),
  pesan: nonEmptyTrimmed("Isi pesan siaran wajib diisi", 4000),
  scheduleAt: optionalTrimmed(40), // Opsional YYYY-MM-DDTHH:MM WIB
});

export const whatsappTestPostSchema = z.object({
  studentId: optionalTrimmed(100),
  recipientName: optionalTrimmed(120),
  recipientPhone: optionalTrimmed(30),
  templateKode: optionalTrimmed(60),
  customMessage: optionalTrimmed(4000),
});

// ============================================================
// 9. Monitoring Kehadiran Orang Tua (Fitur 13)
// ============================================================
export const parentAcknowledgePostSchema = z.object({
  referenceType: z.enum(
    ["ABSENSI_ALFA", "PELANGGARAN", "CATATAN_WALI", "SURAT_PERINGATAN"],
    {
      error: "Jenis catatan konfirmasi orang tua tidak valid",
    }
  ),
  referenceId: nonEmptyTrimmed("ID catatan konfirmasi wajib diisi", 120),
  acknowledgedByName: nonEmptyTrimmed("Nama orang tua atau wali wajib diisi", 120),
  catatanOrangTua: optionalTrimmed(500),
});

// ============================================================
// 10. Perpustakaan Digital (Fitur 8)
// ============================================================
export const libraryBookCreateSchema = z.object({
  kodeBuku: nonEmptyTrimmed("Kode buku wajib diisi", 48),
  isbn: optionalTrimmed(40),
  judul: nonEmptyTrimmed("Judul buku wajib diisi", 200),
  penulis: nonEmptyTrimmed("Nama penulis wajib diisi", 150),
  penerbit: optionalTrimmed(150),
  tahunTerbit: z
    .union([z.number(), z.string()])
    .nullish()
    .transform((v) => {
      if (v === null || v === undefined || String(v).trim() === "") return null;
      return Number(v);
    })
    .pipe(
      z
        .number({ error: "Tahun terbit harus berupa angka" })
        .int("Tahun terbit harus bilangan bulat")
        .min(1900, "Tahun terbit minimal 1900")
        .max(2100, "Tahun terbit maksimal 2100")
        .nullable()
    ),
  kategori: z.enum(LIBRARY_CATEGORIES, {
    error: "Kategori buku tidak valid",
  }),
  jenisBuku: z.enum(LIBRARY_BOOK_TYPES, {
    error: "Jenis koleksi buku tidak valid",
  }),
  lokasiRak: optionalTrimmed(80),
  stokTotal: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v))
    .pipe(
      z
        .number({ error: "Stok total harus berupa angka" })
        .int("Stok total harus bilangan bulat")
        .min(0, "Stok total minimal 0")
        .max(5000, "Stok total maksimal 5000")
    ),
  deskripsi: optionalTrimmed(2000),
  coverUrl: z
    .string()
    .trim()
    .max(500_000, "Ukuran gambar sampul terlalu besar")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  ebookUrl: z
    .string()
    .trim()
    .max(1000, "Tautan E-Book maksimal 1000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  ebookStorageProvider: z
    .enum(["EXTERNAL", "BLOB_PRIVATE", "LOCAL"])
    .nullish(),
  ebookFileName: optionalTrimmed(200),
  status: z.enum(LIBRARY_BOOK_STATUSES).optional(),
});

export const libraryBookUpdateSchema = libraryBookCreateSchema.partial();

export const libraryLoanCreateSchema = z.object({
  bookId: nonEmptyTrimmed("Buku yang dipinjam wajib dipilih", 100),
  borrowerUserId: nonEmptyTrimmed("Peminjam wajib dipilih", 100),
  lamaPinjamHari: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => (v === undefined || v === "" ? undefined : Number(v)))
    .pipe(
      z
        .number()
        .int("Lama peminjaman harus bilangan bulat")
        .min(1, "Lama peminjaman minimal 1 hari")
        .max(60, "Lama peminjaman maksimal 60 hari")
        .optional()
    ),
  catatan: optionalTrimmed(500),
});

export const libraryLoanActionSchema = z.object({
  action: z.enum(["return", "extend", "mark_lost", "pay_fine", "waive_fine"], {
    error: "Aksi transaksi peminjaman tidak valid",
  }),
  extraDays: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => (v === undefined || v === "" ? undefined : Number(v)))
    .pipe(
      z
        .number()
        .int("Tambahan hari perpanjangan harus bilangan bulat")
        .min(1, "Perpanjangan minimal 1 hari")
        .max(60, "Perpanjangan maksimal 60 hari")
        .optional()
    ),
  catatan: optionalTrimmed(500),
});

export const librarySettingsUpdateSchema = z.object({
  dendaPerHari: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v))
    .pipe(
      z
        .number({ error: "Denda per hari harus berupa angka" })
        .int("Denda per hari harus bilangan bulat")
        .min(0, "Denda per hari minimal 0")
        .max(100_000, "Denda per hari maksimal Rp 100.000")
    ),
  lamaPinjamMaksHari: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v))
    .pipe(
      z
        .number({ error: "Lama pinjam maksimal harus berupa angka" })
        .int("Lama pinjam maksimal harus bilangan bulat")
        .min(1, "Lama pinjam minimal 1 hari")
        .max(60, "Lama pinjam maksimal 60 hari")
    ),
  maksBukuPerPeminjam: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v))
    .pipe(
      z
        .number({ error: "Batas buku per peminjam harus berupa angka" })
        .int("Batas buku per peminjam harus bilangan bulat")
        .min(1, "Minimal 1 buku per peminjam")
        .max(20, "Maksimal 20 buku per peminjam")
    ),
  dendaBukuHilang: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v))
    .pipe(
      z
        .number({ error: "Denda buku hilang harus berupa angka" })
        .int("Denda buku hilang harus bilangan bulat")
        .min(0, "Denda buku hilang minimal 0")
        .max(5_000_000, "Denda buku hilang maksimal Rp 5.000.000")
    ),
});

// ============================================================
// 11. Learning Management System / Pembelajaran Daring (Fitur 10)
// ============================================================
export const lmsMaterialCreateSchema = z.object({
  judul: nonEmptyTrimmed("Judul materi wajib diisi", 200),
  deskripsi: optionalTrimmed(2000),
  mapel: nonEmptyTrimmed("Mata pelajaran wajib dipilih", 120),
  kelas: nonEmptyTrimmed("Kelas wajib dipilih", 60),
  periode: optionalTrimmed(40),
  tipeMateri: z.enum(LMS_MATERIAL_TYPES, {
    error: "Tipe materi harus Dokumen, Video, Tautan, atau Teks",
  }),
  kontenTeks: z
    .string()
    .trim()
    .max(20_000, "Konten teks materi maksimal 20.000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  fileUrl: z
    .string()
    .trim()
    .max(1000, "Tautan berkas maksimal 1000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  fileName: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  fileSize: z
    .union([z.number(), z.string()])
    .nullish()
    .transform((v) =>
      v === null || v === undefined || String(v).trim() === "" ? null : Number(v)
    )
    .pipe(
      z
        .number()
        .int()
        .min(0)
        .max(5_000_000)
        .nullable()
    ),
  storageProvider: z.enum(LMS_STORAGE_PROVIDERS).nullish(),
  videoUrl: z
    .string()
    .trim()
    .max(1000, "Tautan video atau sumber belajar maksimal 1000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  isPublished: z.boolean().optional().default(true),
});

export const lmsMaterialUpdateSchema = lmsMaterialCreateSchema.partial();

export const lmsAssignmentCreateSchema = z.object({
  judul: nonEmptyTrimmed("Judul tugas wajib diisi", 200),
  instruksi: nonEmptyTrimmed("Instruksi pengerjaan tugas wajib diisi", 10_000),
  mapel: nonEmptyTrimmed("Mata pelajaran wajib dipilih", 120),
  kelas: nonEmptyTrimmed("Kelas wajib dipilih", 60),
  periode: optionalTrimmed(40),
  batasWaktu: nonEmptyTrimmed("Batas waktu pengumpulan wajib diisi", 60),
  izinkanTerlambat: z.boolean().optional().default(false),
  skorMaksimal: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) =>
      v === undefined || v === "" ? 100 : Number(v)
    )
    .pipe(
      z
        .number({ error: "Skor maksimal harus berupa angka" })
        .int("Skor maksimal harus bilangan bulat")
        .min(1, "Skor maksimal minimal 1")
        .max(1000, "Skor maksimal maksimal 1000")
    ),
  lampiranUrl: z
    .string()
    .trim()
    .max(1000, "Tautan berkas lampiran maksimal 1000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  lampiranNama: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  lampiranSize: z
    .union([z.number(), z.string()])
    .nullish()
    .transform((v) =>
      v === null || v === undefined || String(v).trim() === "" ? null : Number(v)
    )
    .pipe(z.number().int().min(0).max(5_000_000).nullable()),
  lampiranStorageProvider: z.enum(LMS_STORAGE_PROVIDERS).nullish(),
  status: z.enum(LMS_ASSIGNMENT_STATUSES).optional().default("Aktif"),
});

export const lmsAssignmentUpdateSchema = lmsAssignmentCreateSchema.partial();

export const lmsSubmissionUpsertSchema = z.object({
  catatanSiswa: z
    .string()
    .trim()
    .max(5000, "Catatan jawaban maksimal 5000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  fileUrl: z
    .string()
    .trim()
    .max(1000, "Tautan berkas jawaban maksimal 1000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  fileName: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  fileSize: z
    .union([z.number(), z.string()])
    .nullish()
    .transform((v) =>
      v === null || v === undefined || String(v).trim() === "" ? null : Number(v)
    )
    .pipe(z.number().int().min(0).max(5_000_000).nullable()),
  storageProvider: z.enum(LMS_STORAGE_PROVIDERS).nullish(),
  tautanJawaban: z
    .string()
    .trim()
    .max(1000, "Tautan jawaban maksimal 1000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
});

export const lmsSubmissionGradeSchema = z.object({
  nilai: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v))
    .pipe(
      z
        .number({ error: "Nilai tugas harus berupa angka" })
        .min(0, "Nilai tugas minimal 0")
        .max(1000, "Nilai tugas tidak valid")
    ),
  umpanBalik: z
    .string()
    .trim()
    .max(2000, "Umpan balik guru maksimal 2000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
});

// ============================================================
// 12. Mading dan Informasi Sekolah (Fitur 7)
// ============================================================
export const madingCreateSchema = z.object({
  judul: z
    .string({ error: "Judul informasi mading wajib diisi" })
    .trim()
    .min(5, "Judul informasi minimal 5 karakter")
    .max(160, "Judul informasi maksimal 160 karakter"),
  kategori: z
    .enum(MADING_CATEGORIES, {
      error: "Kategori mading tidak valid",
    })
    .optional(),
  ringkasan: z
    .string({ error: "Ringkasan informasi wajib diisi" })
    .trim()
    .min(10, "Ringkasan informasi minimal 10 karakter")
    .max(320, "Ringkasan informasi maksimal 320 karakter"),
  konten: z
    .string({ error: "Isi artikel atau informasi wajib diisi" })
    .trim()
    .min(20, "Isi informasi minimal 20 karakter")
    .max(15_000, "Isi informasi maksimal 15.000 karakter"),
  gambarSampul: z
    .string()
    .trim()
    .max(1000, "Tautan gambar sampul maksimal 1000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  gambarStorageProvider: z.enum(MADING_STORAGE_PROVIDERS).nullish(),
  gambarPosterDetail: z
    .string()
    .trim()
    .max(1000, "Tautan poster informasi lengkap maksimal 1000 karakter")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  gambarPosterDetailStorageProvider: z.enum(MADING_STORAGE_PROVIDERS).nullish(),
  tanggalAgenda: z
    .string()
    .trim()
    .max(20, "Format tanggal agenda tidak valid")
    .nullish()
    .transform((v) => (v === "" ? null : v)),
  lokasiAgenda: optionalTrimmed(160),
  isPinned: z.boolean().optional(),
  status: z.enum(MADING_STATUSES).optional(),
});

export const madingUpdateSchema = madingCreateSchema.partial();

export const madingModerateSchema = z
  .object({
    action: z.enum(["approve", "reject"], {
      error: "Aksi moderasi harus approve atau reject",
    }),
    catatanModerasi: z
      .string()
      .trim()
      .max(600, "Catatan moderasi maksimal 600 karakter")
      .nullish()
      .transform((v) => (v === "" ? null : v)),
  })
  .superRefine((val, ctx) => {
    if (
      val.action === "reject" &&
      (!val.catatanModerasi || val.catatanModerasi.length < 5)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["catatanModerasi"],
        message: "Catatan alasan revisi wajib diisi minimal 5 karakter saat menolak karya.",
      });
    }
  });

export const madingPatchSchema = z.union([
  madingModerateSchema,
  z.object({
    action: z.literal("toggle_pin"),
    isPinned: z.boolean(),
  }),
  madingUpdateSchema.extend({
    action: z.literal("update").optional(),
  }),
]);

export const madingBroadcastSchema = z.object({
  targetScope: z.enum(["semua", "kelas", "tingkat"], {
    error: "Cakupan penerima siaran harus semua, kelas, atau tingkat",
  }),
  targetValue: optionalTrimmed(60),
  pesan: z
    .string({ error: "Isi pesan siaran WhatsApp wajib diisi" })
    .trim()
    .min(10, "Isi pesan siaran minimal 10 karakter")
    .max(4000, "Isi pesan siaran maksimal 4000 karakter"),
  scheduleAt: optionalTrimmed(32),
  confirmResend: z.boolean().optional(),
});

// ============================================================
// Feedback dan Evaluasi Guru (Fitur 11)
// ============================================================

const evaluationDateField = (label: string) =>
  z
    .string({ error: `${label} wajib diisi` })
    .trim()
    .refine((val) => isValidIsoDateString(val), {
      message: `${label} harus berformat tanggal kalender yang valid (YYYY-MM-DD)`,
    });

export const evaluationPeriodCreateSchema = z
  .object({
    namaPeriode: nonEmptyTrimmed("Nama periode evaluasi wajib diisi", 160),
    periodeAkademik: nonEmptyTrimmed("Periode akademik wajib diisi", 40),
    tanggalMulai: evaluationDateField("Tanggal mulai"),
    tanggalSelesai: evaluationDateField("Tanggal selesai"),
    deskripsi: optionalTrimmed(600),
    isActive: z.boolean().optional().default(false),
  })
  .superRefine((val, ctx) => {
    if (val.tanggalSelesai < val.tanggalMulai) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tanggalSelesai"],
        message: "Tanggal selesai harus sama dengan atau setelah tanggal mulai",
      });
    }
  });

export const evaluationPeriodUpdateSchema = z
  .object({
    namaPeriode: nonEmptyTrimmed("Nama periode evaluasi wajib diisi", 160).optional(),
    periodeAkademik: nonEmptyTrimmed("Periode akademik wajib diisi", 40).optional(),
    tanggalMulai: evaluationDateField("Tanggal mulai").optional(),
    tanggalSelesai: evaluationDateField("Tanggal selesai").optional(),
    deskripsi: z
      .string()
      .trim()
      .max(600, "Deskripsi maksimal 600 karakter")
      .nullish()
      .transform((v) => (v === "" ? null : v)),
    isActive: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    if (
      val.tanggalMulai &&
      val.tanggalSelesai &&
      val.tanggalSelesai < val.tanggalMulai
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tanggalSelesai"],
        message: "Tanggal selesai harus sama dengan atau setelah tanggal mulai",
      });
    }
  });

export const evaluationQuestionCreateSchema = z.object({
  urutan: z.coerce
    .number({ error: "Nomor urutan harus berupa angka bulat" })
    .int("Nomor urutan harus berupa angka bulat")
    .min(1, "Nomor urutan minimal 1")
    .max(200, "Nomor urutan maksimal 200")
    .optional(),
  aspek: z.enum(EVALUATION_ASPECTS, {
    error: "Aspek evaluasi tidak valid",
  }),
  pertanyaan: z
    .string({ error: "Teks pertanyaan evaluasi wajib diisi" })
    .trim()
    .min(10, "Teks pertanyaan minimal 10 karakter")
    .max(400, "Teks pertanyaan maksimal 400 karakter"),
  isActive: z.boolean().optional().default(true),
});

export const evaluationQuestionUpdateSchema = z.object({
  urutan: z.coerce
    .number({ error: "Nomor urutan harus berupa angka bulat" })
    .int("Nomor urutan harus berupa angka bulat")
    .min(1, "Nomor urutan minimal 1")
    .max(200, "Nomor urutan maksimal 200")
    .optional(),
  aspek: z
    .enum(EVALUATION_ASPECTS, {
      error: "Aspek evaluasi tidak valid",
    })
    .optional(),
  pertanyaan: z
    .string()
    .trim()
    .min(10, "Teks pertanyaan minimal 10 karakter")
    .max(400, "Teks pertanyaan maksimal 400 karakter")
    .optional(),
  isActive: z.boolean().optional(),
});

export const evaluationSubmitSchema = z.object({
  evaluationPeriodId: nonEmptyTrimmed("Periode evaluasi wajib dipilih", 80),
  teacherId: nonEmptyTrimmed("Guru yang dievaluasi wajib dipilih", 80),
  mapel: nonEmptyTrimmed("Mata pelajaran wajib dipilih", 120),
  answers: z
    .array(
      z.object({
        questionId: nonEmptyTrimmed("ID pertanyaan wajib diisi", 80),
        skor: z.coerce
          .number({ error: "Skor harus berupa angka 1 sampai 5" })
          .int("Skor harus berupa bilangan bulat 1 sampai 5")
          .min(1, "Skor minimal 1")
          .max(5, "Skor maksimal 5"),
      })
    )
    .min(1, "Minimal 1 jawaban kuesioner wajib diisi"),
  saranAnonim: z
    .string()
    .transform((v) => v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim())
    .pipe(z.string().max(600, "Saran anonim maksimal 600 karakter"))
    .nullish()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const evaluationExportLogSchema = z.object({
  format: z.enum(["PDF", "EXCEL"], {
    error: "Format ekspor harus PDF atau EXCEL",
  }),
  periodId: optionalTrimmed(80),
  periodName: optionalTrimmed(180),
  scope: z.enum(["school", "self"]).optional().default("school"),
});
