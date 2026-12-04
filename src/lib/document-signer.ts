import type { AppRole } from "@/lib/rbac";
import { SCHOOL_IDENTITY } from "@/lib/school-letterhead";

export type DocumentContext =
  | "dispensation"
  | "home_visit"
  | "warning_letter"
  | "statement_letter";

const KNOWN_ROLES = new Set<string>([
  "SUPERADMIN",
  "ADMIN",
  "KEPALA_SEKOLAH",
  "GURU_BK",
  "WALI_KELAS",
  "GURU_PIKET",
  "PEMBINA_EKSKUL",
  "GURU",
  "STAF_PERPUS",
  "STAF_SARPRAS",
  "SISWA",
]);

function normalizeRoleCode(role?: string | null): AppRole | null {
  if (!role) return null;
  const upper = role.trim().toUpperCase();
  if (KNOWN_ROLES.has(upper)) {
    return upper as AppRole;
  }
  return null;
}

/**
 * Menentukan satu role penandatangan yang paling relevan untuk konteks dokumen
 * ketika pengguna memiliki multi-role (mis. GURU + WALI_KELAS + GURU_BK).
 */
export function resolveDocumentCreatorRole(
  primaryRole: string,
  allRoles: string[] = [],
  context: DocumentContext = "dispensation"
): AppRole {
  const normalizedAll = [primaryRole, ...allRoles]
    .map((r) => normalizeRoleCode(r))
    .filter((r): r is AppRole => r !== null);

  const unique = Array.from(new Set(normalizedAll));
  const primary = normalizeRoleCode(primaryRole);

  // Peran manajemen puncak selalu diutamakan sebagai identitas penerbit
  if (primary === "KEPALA_SEKOLAH" || unique.includes("KEPALA_SEKOLAH")) {
    return "KEPALA_SEKOLAH";
  }
  if (primary === "SUPERADMIN" || unique.includes("SUPERADMIN")) {
    return "SUPERADMIN";
  }
  if (primary === "ADMIN" || unique.includes("ADMIN")) {
    return "ADMIN";
  }

  // Untuk peran akademik / layanan, pilih peran paling relevan dengan jenis dokumen
  const priorityByContext: Record<DocumentContext, AppRole[]> = {
    dispensation: ["GURU_BK", "GURU_PIKET", "WALI_KELAS", "PEMBINA_EKSKUL", "GURU"],
    home_visit: ["GURU_BK", "WALI_KELAS", "GURU_PIKET", "PEMBINA_EKSKUL", "GURU"],
    warning_letter: ["GURU_BK", "WALI_KELAS", "GURU_PIKET", "PEMBINA_EKSKUL", "GURU"],
    statement_letter: ["GURU_BK", "WALI_KELAS", "GURU_PIKET", "PEMBINA_EKSKUL", "GURU"],
  };

  for (const candidate of priorityByContext[context]) {
    if (unique.includes(candidate)) {
      return candidate;
    }
  }

  return primary || "GURU_BK";
}

/**
 * Mengembalikan gelar jabatan resmi Indonesia pada dokumen cetak
 * berdasarkan role pembuat dokumen.
 */
export function getDocumentRoleTitle(
  role?: string | null,
  context: DocumentContext = "dispensation"
): string {
  const code = normalizeRoleCode(role);
  switch (code) {
    case "SUPERADMIN":
      return "Administrator Sekolah";
    case "ADMIN":
      return "Administrator Sekolah";
    case "KEPALA_SEKOLAH":
      return "Kepala Sekolah";
    case "GURU_BK":
      return "Guru Bimbingan Konseling (BK)";
    case "WALI_KELAS":
      return "Wali Kelas";
    case "GURU_PIKET":
      return "Guru Piket";
    case "PEMBINA_EKSKUL":
      return "Pembina Ekstrakurikuler";
    case "GURU":
      return "Guru Mata Pelajaran";
    case "STAF_PERPUS":
      return "Staf Perpustakaan";
    case "STAF_SARPRAS":
      return "Staf Sarana dan Prasarana";
    default:
      if (context === "dispensation") {
        return "Petugas Bimbingan Konseling dan Kesiswaan";
      }
      if (context === "statement_letter") {
        return "Wali Kelas dan BK";
      }
      return "Wali Kelas";
  }
}

/**
 * Menyelesaikan blok penandatangan utama pembuat dokumen pada seluruh surat cetak resmi.
 */
export function resolveCreatorSignerBlock(params: {
  creatorName?: string | null;
  creatorRole?: string | null;
  waliKelasNama?: string | null;
  context: DocumentContext;
}): {
  roleCode: AppRole | null;
  jabatan: string;
  nama: string;
} {
  const roleCode = normalizeRoleCode(params.creatorRole);
  const creatorName = params.creatorName?.trim() || "";
  const waliName = params.waliKelasNama?.trim() || "";

  if (params.context === "dispensation") {
    return {
      roleCode,
      jabatan: getDocumentRoleTitle(roleCode, "dispensation"),
      nama: creatorName || "Petugas BK dan Kesiswaan",
    };
  }

  // Jika pembuat adalah Wali Kelas, utamakan nama Wali Kelas (fallback ke nama pembuat)
  if (roleCode === "WALI_KELAS") {
    return {
      roleCode,
      jabatan: "Wali Kelas",
      nama: waliName || creatorName,
    };
  }

  // Jika role pembuat diketahui (Guru BK, Admin, Superadmin, Guru Piket, Kepala Sekolah, Guru, dll.)
  if (roleCode) {
    return {
      roleCode,
      jabatan: getDocumentRoleTitle(roleCode, params.context),
      nama: creatorName || waliName,
    };
  }

  // Fallback data lama tanpa info role
  return {
    roleCode: null,
    jabatan: getDocumentRoleTitle(null, params.context),
    nama: waliName || creatorName,
  };
}

/**
 * Menyelesaikan pasangan penandatangan untuk surat tingkat berat (SP 3 & Pernyataan DO)
 * yang melibatkan pejabat mengetahui (kiri) dan Kepala Sekolah (kanan/bawah).
 */
export function resolveHeavySanctionSigners(params: {
  creatorName?: string | null;
  creatorRole?: string | null;
  context: "warning_letter" | "statement_letter";
}): {
  leftJabatan: string;
  leftNama: string;
  kepalaSekolahNama: string;
  kepalaSekolahNamaUpper: string;
} {
  const roleCode = normalizeRoleCode(params.creatorRole);
  const creatorName = params.creatorName?.trim() || "";

  if (roleCode === "KEPALA_SEKOLAH") {
    const ksNama = creatorName || SCHOOL_IDENTITY.pejabat.kepalaSekolah.nama;
    return {
      leftJabatan: SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan,
      leftNama: SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama,
      kepalaSekolahNama: ksNama,
      kepalaSekolahNamaUpper: creatorName
        ? creatorName.toUpperCase()
        : SCHOOL_IDENTITY.pejabat.kepalaSekolah.namaUpper,
    };
  }

  if (roleCode && creatorName) {
    return {
      leftJabatan: getDocumentRoleTitle(roleCode, params.context),
      leftNama: creatorName,
      kepalaSekolahNama: SCHOOL_IDENTITY.pejabat.kepalaSekolah.nama,
      kepalaSekolahNamaUpper: SCHOOL_IDENTITY.pejabat.kepalaSekolah.namaUpper,
    };
  }

  return {
    leftJabatan: SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan,
    leftNama: SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama,
    kepalaSekolahNama: SCHOOL_IDENTITY.pejabat.kepalaSekolah.nama,
    kepalaSekolahNamaUpper: SCHOOL_IDENTITY.pejabat.kepalaSekolah.namaUpper,
  };
}
