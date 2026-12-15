export const APP_ROLES = [
  "SUPERADMIN",
  "ADMIN",
  "KEPALA_SEKOLAH",
  "GURU",
  "WALI_KELAS",
  "GURU_PIKET",
  "GURU_BK",
  "PEMBINA_EKSKUL",
  "SISWA",
  "STAF_PERPUS",
  "STAF_SARPRAS",
] as const;

export type AppRole = (typeof APP_ROLES)[number];

export type Permission =
  | "manage:system"
  | "manage:users"
  | "view:analytics"
  | "manage:master_data"
  | "record:attendance_guru"
  | "record:attendance_siswa"
  | "manage:academic_grades"
  | "manage:counseling_bk"
  | "manage:violation_points"
  | "manage:extracurricular"
  | "manage:library"
  | "manage:sarpras"
  | "view:student_portal";

export interface RoleConfig {
  code: AppRole;
  label: string;
  category: "Manajemen" | "Akademik" | "Layanan" | "Siswa";
  portal: "/admin" | "/guru" | "/siswa";
  description: string;
  badgeColor: string;
  darkBadgeColor: string;
}

export const ROLE_CONFIGS: Record<AppRole, RoleConfig> = {
  SUPERADMIN: {
    code: "SUPERADMIN",
    label: "Superadmin",
    category: "Manajemen",
    portal: "/admin",
    description: "Akses penuh konfigurasi sistem, database, dan seluruh modul sekolah.",
    badgeColor: "bg-rose-50 text-rose-700 border-rose-200",
    darkBadgeColor: "bg-rose-500/15 text-rose-200 border-rose-400/30",
  },
  ADMIN: {
    code: "ADMIN",
    label: "Admin",
    category: "Manajemen",
    portal: "/admin",
    description: "Pengelolaan data master, jadwal, kurikulum, dan administrasi sekolah.",
    badgeColor: "bg-amber-50 text-amber-800 border-amber-200",
    darkBadgeColor: "bg-amber-400/15 text-amber-200 border-amber-400/30",
  },
  KEPALA_SEKOLAH: {
    code: "KEPALA_SEKOLAH",
    label: "Kepala Sekolah",
    category: "Manajemen",
    portal: "/admin",
    description: "Monitoring eksekutif, rekapitulasi kehadiran, hasil SPK, dan laporan evaluasi.",
    badgeColor: "bg-purple-50 text-purple-700 border-purple-200",
    darkBadgeColor: "bg-purple-500/15 text-purple-200 border-purple-400/30",
  },
  GURU: {
    code: "GURU",
    label: "Guru Mapel",
    category: "Akademik",
    portal: "/guru",
    description: "Input absensi mata pelajaran yang diampu dan pengisian nilai siswa.",
    badgeColor: "bg-blue-50 text-blue-700 border-blue-200",
    darkBadgeColor: "bg-blue-500/15 text-blue-200 border-blue-400/30",
  },
  WALI_KELAS: {
    code: "WALI_KELAS",
    label: "Wali Kelas",
    category: "Akademik",
    portal: "/guru",
    description: "Monitoring kelas binaan, approval izin siswa, dan pengesahan rapor.",
    badgeColor: "bg-cyan-50 text-cyan-800 border-cyan-200",
    darkBadgeColor: "bg-cyan-400/15 text-cyan-200 border-cyan-400/30",
  },
  GURU_PIKET: {
    code: "GURU_PIKET",
    label: "Guru Piket",
    category: "Akademik",
    portal: "/guru",
    description: "Pencatatan kedatangan gerbang harian dan perizinan meninggalkan kelas.",
    badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200",
    darkBadgeColor: "bg-emerald-400/15 text-emerald-200 border-emerald-400/30",
  },
  GURU_BK: {
    code: "GURU_BK",
    label: "Guru BK",
    category: "Akademik",
    portal: "/guru",
    description: "Layanan konseling privat kesiswaan dan pencatatan buku poin pelanggaran.",
    badgeColor: "bg-pink-50 text-pink-700 border-pink-200",
    darkBadgeColor: "bg-pink-400/15 text-pink-200 border-pink-400/30",
  },
  PEMBINA_EKSKUL: {
    code: "PEMBINA_EKSKUL",
    label: "Pembina Ekskul",
    category: "Akademik",
    portal: "/guru",
    description: "Pengelolaan kegiatan, presensi, dan penilaian anggota ekstrakurikuler.",
    badgeColor: "bg-orange-50 text-orange-800 border-orange-200",
    darkBadgeColor: "bg-orange-400/15 text-orange-200 border-orange-400/30",
  },
  SISWA: {
    code: "SISWA",
    label: "Siswa & Orang Tua",
    category: "Siswa",
    portal: "/siswa",
    description: "Portal pantau kehadiran, riwayat nilai pelajaran, e-rapor, dan mading.",
    badgeColor: "bg-indigo-50 text-indigo-700 border-indigo-200",
    darkBadgeColor: "bg-indigo-500/15 text-indigo-200 border-indigo-400/30",
  },
  STAF_PERPUS: {
    code: "STAF_PERPUS",
    label: "Staf Perpustakaan",
    category: "Layanan",
    portal: "/admin",
    description: "Katalog buku, peminjaman, pengembalian, cetak barcode, dan denda.",
    badgeColor: "bg-teal-50 text-teal-700 border-teal-200",
    darkBadgeColor: "bg-teal-400/15 text-teal-200 border-teal-400/30",
  },
  STAF_SARPRAS: {
    code: "STAF_SARPRAS",
    label: "Staf Sarpras",
    category: "Layanan",
    portal: "/admin",
    description: "Manajemen fasilitas, inventaris alat praktik, dan peminjaman ruangan.",
    badgeColor: "bg-lime-50 text-lime-800 border-lime-200",
    darkBadgeColor: "bg-lime-400/15 text-lime-200 border-lime-400/30",
  },
};

const ROLE_CODE_ALIASES: Record<string, AppRole> = {
  SUPER_ADMIN: "SUPERADMIN",
  KEPSEK: "KEPALA_SEKOLAH",
  WALIKELAS: "WALI_KELAS",
  GURUBK: "GURU_BK",
  GURUPIKET: "GURU_PIKET",
  PERPUS: "STAF_PERPUS",
  SARPRAS: "STAF_SARPRAS",
};

/**
 * Menormalkan kode peran (termasuk variasi penulisan lama/lowercase) ke AppRole standar.
 */
export function normalizeAppRoleCode(role?: string | null): AppRole | null {
  if (!role) return null;
  const cleaned = String(role)
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if ((APP_ROLES as readonly string[]).includes(cleaned)) {
    return cleaned as AppRole;
  }
  return ROLE_CODE_ALIASES[cleaned] ?? null;
}

/**
 * Mengembalikan kelas warna badge konsisten untuk setiap role di seluruh halaman SIMESA.
 * - variant="light": untuk latar putih/terang (tabel, kartu, profil, dialog)
 * - variant="dark" : untuk latar gelap (hero header beranda)
 */
export function getRoleBadgeClass(
  role?: string | null,
  variant: "light" | "dark" = "light"
): string {
  const code = normalizeAppRoleCode(role);
  if (code) {
    const cfg = ROLE_CONFIGS[code];
    return variant === "dark" ? cfg.darkBadgeColor : cfg.badgeColor;
  }
  return variant === "dark"
    ? "bg-white/[0.10] text-slate-200 border-white/20"
    : "bg-slate-100 text-slate-700 border-slate-200";
}

/**
 * Urutan hierarki peran otomatis untuk Manajemen Akun:
 * Kepala Sekolah -> Superadmin -> Admin -> Guru & Akademik -> Staf Layanan -> Siswa (paling akhir).
 */
export const ACCOUNT_ROLE_SORT_ORDER: Record<AppRole, number> = {
  KEPALA_SEKOLAH: 1,
  SUPERADMIN: 2,
  ADMIN: 3,
  GURU: 4,
  WALI_KELAS: 5,
  GURU_BK: 6,
  GURU_PIKET: 7,
  PEMBINA_EKSKUL: 8,
  STAF_PERPUS: 9,
  STAF_SARPRAS: 10,
  SISWA: 11,
};

export interface SortableAccountLike {
  appRole?: string | null;
  studentKelas?: string | null;
  createdAt?: string | number | Date | null;
  username?: string | null;
  name?: string | null;
}

function getStudentGradeRank(kelas?: string | null): number {
  const cleaned = String(kelas || "")
    .trim()
    .toUpperCase()
    .replace(/^KELAS\s+/, "");
  if (/^(XII|12)\b/.test(cleaned)) return 1; // Kelas XII paling atas di kelompok siswa
  if (/^(XI|11)\b/.test(cleaned)) return 2; // Lalu Kelas XI
  if (/^(X|10)\b/.test(cleaned)) return 3; // Lalu Kelas X
  return 99;
}

function toTimestampMs(val?: string | number | Date | null): number {
  if (val === null || val === undefined) return Number.MAX_SAFE_INTEGER;
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isFinite(ms) ? ms : Number.MAX_SAFE_INTEGER;
  }
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : Number.MAX_SAFE_INTEGER;
  }
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

/**
 * Pembanding urutan akun otomatis per kategori peran:
 * 1. Hierarki peran: Kepala Sekolah -> Superadmin -> Admin -> Guru -> Wali Kelas -> Guru BK -> Guru Piket -> Pembina Ekskul -> Staf Perpus -> Staf Sarpras -> Siswa.
 * 2. Khusus Siswa: Tingkat XII -> XI -> X, lalu rombel A -> B -> C -> D.
 * 3. Di dalam kategori (role / kelas) yang sama: createdAt lama -> baru (akun baru masuk di akhir kategorinya), fallback username/NIS & nama.
 */
export function compareAccountsByRoleHierarchy(
  a: SortableAccountLike,
  b: SortableAccountLike
): number {
  const roleA = normalizeAppRoleCode(a.appRole);
  const roleB = normalizeAppRoleCode(b.appRole);
  const rankA = roleA ? ACCOUNT_ROLE_SORT_ORDER[roleA] : 10.5;
  const rankB = roleB ? ACCOUNT_ROLE_SORT_ORDER[roleB] : 10.5;

  if (rankA !== rankB) return rankA - rankB;

  if (roleA === "SISWA" && roleB === "SISWA") {
    const gradeA = getStudentGradeRank(a.studentKelas);
    const gradeB = getStudentGradeRank(b.studentKelas);
    if (gradeA !== gradeB) return gradeA - gradeB;

    const kelasA = String(a.studentKelas || "").trim();
    const kelasB = String(b.studentKelas || "").trim();
    if (kelasA !== kelasB) {
      return kelasA.localeCompare(kelasB, "id", { numeric: true });
    }
  }

  const timeA = toTimestampMs(a.createdAt);
  const timeB = toTimestampMs(b.createdAt);
  if (timeA !== timeB) return timeA - timeB;

  const userA = String(a.username || "").trim();
  const userB = String(b.username || "").trim();
  if (userA !== userB) {
    return userA.localeCompare(userB, "id", { numeric: true });
  }

  return String(a.name || "").localeCompare(String(b.name || ""), "id");
}

export function sortAccountsByRoleHierarchy<T extends SortableAccountLike>(
  accounts: readonly T[]
): T[] {
  return [...accounts].sort(compareAccountsByRoleHierarchy);
}

export const ROLE_PERMISSIONS: Record<AppRole, Permission[]> = {
  SUPERADMIN: [
    "manage:system",
    "manage:users",
    "view:analytics",
    "manage:master_data",
    "record:attendance_guru",
    "record:attendance_siswa",
    "manage:academic_grades",
    "manage:counseling_bk",
    "manage:violation_points",
    "manage:extracurricular",
    "manage:library",
    "manage:sarpras",
  ],
  ADMIN: [
    "manage:users",
    "view:analytics",
    "manage:master_data",
    "record:attendance_guru",
    "record:attendance_siswa",
    "manage:academic_grades",
    "manage:counseling_bk",
    "manage:violation_points",
    "manage:extracurricular",
    "manage:library",
    "manage:sarpras",
  ],
  KEPALA_SEKOLAH: ["view:analytics"],
  GURU: ["record:attendance_siswa", "manage:academic_grades"],
  WALI_KELAS: [
    "record:attendance_siswa",
    "manage:academic_grades",
    "manage:violation_points",
  ],
  GURU_PIKET: [
    "record:attendance_guru",
    "record:attendance_siswa",
    "manage:violation_points",
  ],
  GURU_BK: ["manage:counseling_bk", "manage:violation_points"],
  PEMBINA_EKSKUL: ["manage:extracurricular"],
  SISWA: ["view:student_portal"],
  STAF_PERPUS: ["manage:library"],
  STAF_SARPRAS: ["manage:sarpras"],
};

/**
 * Mendapatkan portal utama tujuan login berdasarkan peran (Client-safe)
 */
export function getPortalForRole(role: string): string {
  const normalized = role?.toUpperCase() as AppRole;
  const config = ROLE_CONFIGS[normalized];
  return config ? config.portal : "/siswa";
}

/**
 * Cek apakah peran pengguna memiliki akses ke peran target (Client-safe)
 */
export function hasRole(
  primaryRole: string,
  additionalRoles: string[] = [],
  targetRole: AppRole
): boolean {
  if (primaryRole === "SUPERADMIN") return true;
  if (primaryRole === targetRole) return true;
  return additionalRoles.includes(targetRole);
}

/**
 * Cek apakah salah satu peran cocok (Client-safe)
 */
export function hasAnyRole(
  primaryRole: string,
  additionalRoles: string[] = [],
  targetRoles: AppRole[]
): boolean {
  if (primaryRole === "SUPERADMIN") return true;
  if (targetRoles.includes(primaryRole as AppRole)) return true;
  return additionalRoles.some((r) => targetRoles.includes(r as AppRole));
}

/**
 * Peran utama kategori guru yang dapat diberikan peran tambahan (multi-role)
 */
export const TEACHER_CATEGORY_ROLES: AppRole[] = [
  "GURU",
  "WALI_KELAS",
  "GURU_PIKET",
  "GURU_BK",
  "PEMBINA_EKSKUL",
];

/**
 * Daftar peran tambahan yang dapat dirangkap oleh guru
 */
export const ADDITIONAL_TEACHER_ROLES: AppRole[] = [
  "WALI_KELAS",
  "GURU_BK",
  "GURU_PIKET",
  "PEMBINA_EKSKUL",
];

/**
 * Daftar peran yang dapat dibuat langsung dari halaman Manajemen Akun
 * (Akun siswa dibuat melalui menu Data Siswa agar data kelas dan angkatan lengkap)
 */
export const STAFF_CREATABLE_ROLES: AppRole[] = APP_ROLES.filter(
  (r) => r !== "SISWA"
);

export function isTeacherCategoryRole(role?: string | null): boolean {
  if (!role) return false;
  return TEACHER_CATEGORY_ROLES.includes(role.toUpperCase() as AppRole);
}

export function parseRoleMetadata(metadata?: string | null): {
  kelas?: string;
  ekskul?: string;
} {
  if (!metadata) return {};
  try {
    const parsed = JSON.parse(metadata);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export interface ExtraRoleInput {
  role: string;
  kelas?: string | null;
  ekskul?: string | null;
  metadata?: string | null;
}

export interface SanitizedExtraRole {
  role: AppRole;
  metadata: string | null;
  kelas?: string;
}

/**
 * Validasi dan format peran tambahan guru beserta metadata kelas atau ekskul
 */
export function sanitizeAdditionalTeacherRoles(
  primaryRole: AppRole,
  rawRoles: unknown
): SanitizedExtraRole[] {
  if (!isTeacherCategoryRole(primaryRole) || !Array.isArray(rawRoles)) {
    return [];
  }
  const seen = new Set<AppRole>();
  const result: SanitizedExtraRole[] = [];

  for (const item of rawRoles) {
    if (!item || typeof item !== "object") continue;
    const rec = item as ExtraRoleInput;
    const roleCode = String(rec.role || "").toUpperCase().trim() as AppRole;
    if (
      !ADDITIONAL_TEACHER_ROLES.includes(roleCode) ||
      roleCode === primaryRole ||
      seen.has(roleCode)
    ) {
      continue;
    }

    const existingMeta = parseRoleMetadata(rec.metadata);
    let metadataStr: string | null = null;
    let waliKelasTarget: string | undefined;

    if (roleCode === "WALI_KELAS") {
      const kelas = (rec.kelas ?? existingMeta.kelas ?? "").trim();
      if (kelas) {
        metadataStr = JSON.stringify({ kelas });
        waliKelasTarget = kelas;
      }
    } else if (roleCode === "PEMBINA_EKSKUL") {
      const ekskul = (rec.ekskul ?? existingMeta.ekskul ?? "").trim();
      if (ekskul) {
        metadataStr = JSON.stringify({ ekskul });
      }
    }

    seen.add(roleCode);
    result.push({
      role: roleCode,
      metadata: metadataStr,
      ...(waliKelasTarget ? { kelas: waliKelasTarget } : {}),
    });
  }

  return result;
}

/**
 * Menggabungkan seluruh permission dari daftar peran pengguna (utama + tambahan)
 */
export function getPermissionsForRoles(roles: readonly AppRole[]): Permission[] {
  const permSet = new Set<Permission>();
  for (const r of roles) {
    const normalized = String(r || "").toUpperCase() as AppRole;
    const perms = ROLE_PERMISSIONS[normalized];
    if (perms) {
      for (const p of perms) permSet.add(p);
    }
  }
  return Array.from(permSet);
}

/**
 * Cek apakah kumpulan peran memiliki permission tertentu
 */
export function hasPermission(
  roles: readonly AppRole[],
  permission: Permission
): boolean {
  if (roles.some((r) => String(r).toUpperCase() === "SUPERADMIN")) return true;
  return getPermissionsForRoles(roles).includes(permission);
}

export function hasAnyPermission(
  roles: readonly AppRole[],
  permissions: readonly Permission[]
): boolean {
  if (roles.some((r) => String(r).toUpperCase() === "SUPERADMIN")) return true;
  const owned = new Set(getPermissionsForRoles(roles));
  return permissions.some((p) => owned.has(p));
}

export function isSuperAdmin(roles: readonly AppRole[]): boolean {
  return roles.some((r) => String(r).toUpperCase() === "SUPERADMIN");
}

export function isAdminOrSuperAdmin(roles: readonly AppRole[]): boolean {
  return roles.some((r) => {
    const up = String(r).toUpperCase();
    return up === "SUPERADMIN" || up === "ADMIN";
  });
}

/**
 * Matriks hak akses terpusat untuk seluruh modul SIMESA (digunakan di navigasi,
 * guard halaman UI, dan endpoint API agar konsisten 100%).
 */
export interface ModuleAccessFlags {
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isExecutiveReadOnly: boolean;
  // Data Master
  canViewMasterData: boolean;
  canEditMasterData: boolean;
  // Mata Pelajaran
  canViewSubjects: boolean;
  canEditSubjects: boolean;
  // Absensi
  canViewAttendance: boolean;
  canRecordAttendance: boolean;
  // Nilai & Rekap
  canViewGrades: boolean;
  canManageGrades: boolean;
  canViewRecap: boolean;
  // E-Rapor
  canAccessErapor: boolean;
  // Konseling BK
  canViewCounseling: boolean;
  canManageCounseling: boolean;
  canViewConfidentialCounseling: boolean;
  // Buku Poin & Pelanggaran
  canViewViolations: boolean;
  canManageViolations: boolean;
  canManageViolationTypes: boolean;
  canManageViolationThresholds: boolean;
  // Ekstrakurikuler
  canViewExtracurricular: boolean;
  canManageExtracurricularMaster: boolean;
  canManageExtracurricularMembers: boolean;
  // SPK & Leaderboard
  canViewSpkConfig: boolean;
  canEditSpkConfig: boolean;
  canViewLeaderboard: boolean;
  canPublishSpk: boolean;
  // Sistem, Akun, Audit & Dashboard Eksekutif
  canAccessDataManagement: boolean;
  canResetSystem: boolean;
  canManageAccounts: boolean;
  canCreateAccounts: boolean;
  canViewAuditLogs: boolean;
  canViewDashboardStats: boolean;
  // Notifikasi WhatsApp (Fitur 14)
  canViewWhatsapp: boolean;
  canManageWhatsapp: boolean;
  // Perpustakaan Digital (Fitur 8)
  canManageLibrary: boolean;
  canViewLibrary: boolean;
  canDownloadLibraryEbook: boolean;
  // Learning Management System (Fitur 10)
  canViewLms: boolean;
  canManageLms: boolean;
  canSubmitLms: boolean;
  // Mading dan Informasi Sekolah (Fitur 7)
  canViewMading: boolean;
  canPublishMading: boolean;
  canModerateMading: boolean;
  canPinMading: boolean;
  canSubmitMadingLiterasi: boolean;
  canBroadcastMadingWhatsapp: boolean;
  // Feedback dan Evaluasi Guru (Fitur 11)
  canViewEvaluationManagement: boolean;
  canManageEvaluations: boolean;
  canViewOwnEvaluations: boolean;
  canSubmitEvaluations: boolean;
}

/**
 * Hitung matriks hak akses seluruh modul dari daftar peran lengkap user.
 */
export function computeModuleAccess(
  allRoles: readonly AppRole[],
  canAccessErapor = false
): ModuleAccessFlags {
  const normalized = allRoles.map((r) =>
    String(r || "").toUpperCase() as AppRole
  );
  const superAdmin = normalized.includes("SUPERADMIN");
  const admin = superAdmin || normalized.includes("ADMIN");
  const hasAnalytics = admin || hasPermission(normalized, "view:analytics");
  const executiveReadOnly = !admin && hasAnalytics;

  const canRecordAttendance =
    admin || hasPermission(normalized, "record:attendance_siswa");
  const canManageGrades =
    admin || hasPermission(normalized, "manage:academic_grades");
  const canManageCounseling =
    admin || hasPermission(normalized, "manage:counseling_bk");
  const canManageViolations =
    admin || hasPermission(normalized, "manage:violation_points");
  const canManageExtracurricularMembers =
    admin || hasPermission(normalized, "manage:extracurricular");
  const canManageLibrary =
    admin || hasPermission(normalized, "manage:library");
  const isTeacherCategory = normalized.some((r) =>
    TEACHER_CATEGORY_ROLES.includes(r)
  );
  const isStudent = normalized.includes("SISWA");
  const isStudentOrAcademic = isStudent || isTeacherCategory;
  const canViewLibrary =
    canManageLibrary ||
    hasAnalytics ||
    isStudentOrAcademic ||
    normalized.includes("STAF_SARPRAS");
  const canDownloadLibraryEbook = canManageLibrary || executiveReadOnly;
  const canViewLms = admin || executiveReadOnly || canManageGrades || isStudent;
  const canManageLms = admin || canManageGrades;
  const canSubmitLms = isStudent;
  const isKepalaSekolah = normalized.includes("KEPALA_SEKOLAH");
  const canViewMading = normalized.length > 0;
  const canPublishMading = admin || isKepalaSekolah || isTeacherCategory;
  const canModerateMading = admin || isKepalaSekolah || isTeacherCategory;
  const canPinMading = admin || isKepalaSekolah;
  const canSubmitMadingLiterasi = isStudent;
  const canBroadcastMadingWhatsapp = admin;
  const canViewEvaluationManagement = admin || isKepalaSekolah;
  const canManageEvaluations = admin;
  const canViewOwnEvaluations = isTeacherCategory;
  const canSubmitEvaluations = isStudent;

  return {
    isSuperAdmin: superAdmin,
    isAdmin: admin,
    isExecutiveReadOnly: executiveReadOnly,
    // Master Data (Siswa, Guru, Kelas)
    canViewMasterData: admin || hasAnalytics,
    canEditMasterData: admin || hasPermission(normalized, "manage:master_data"),
    // Mata Pelajaran
    canViewSubjects: admin || hasAnalytics || canManageGrades,
    canEditSubjects: admin || hasPermission(normalized, "manage:master_data"),
    // Absensi
    canViewAttendance: admin || hasAnalytics || canRecordAttendance,
    canRecordAttendance,
    // Nilai & Rekap
    canViewGrades: admin || hasAnalytics || canManageGrades,
    canManageGrades,
    canViewRecap:
      admin || hasAnalytics || canManageGrades || canRecordAttendance,
    // E-Rapor
    canAccessErapor,
    // Konseling BK
    canViewCounseling: admin || hasAnalytics || canManageCounseling,
    canManageCounseling,
    canViewConfidentialCounseling: canManageCounseling || hasAnalytics,
    // Buku Poin & Pelanggaran
    canViewViolations: admin || hasAnalytics || canManageViolations,
    canManageViolations,
    canManageViolationTypes: admin || normalized.includes("GURU_BK"),
    canManageViolationThresholds: admin,
    // Ekstrakurikuler
    canViewExtracurricular:
      admin || hasAnalytics || canManageExtracurricularMembers,
    canManageExtracurricularMaster: admin,
    canManageExtracurricularMembers,
    // SPK & Leaderboard
    canViewSpkConfig: admin || hasAnalytics,
    canEditSpkConfig: admin,
    canViewLeaderboard: admin || hasAnalytics || isStudentOrAcademic,
    canPublishSpk: admin,
    // Sistem, Akun, Audit & Dashboard
    canAccessDataManagement: admin,
    canResetSystem: superAdmin,
    canManageAccounts: admin || hasPermission(normalized, "manage:users"),
    canCreateAccounts: superAdmin,
    canViewAuditLogs: admin || hasAnalytics,
    canViewDashboardStats: admin || hasAnalytics,
    // Notifikasi WhatsApp (Fitur 14)
    canViewWhatsapp: admin || hasAnalytics,
    canManageWhatsapp: admin,
    // Perpustakaan Digital (Fitur 8)
    canManageLibrary,
    canViewLibrary,
    canDownloadLibraryEbook,
    // Learning Management System (Fitur 10)
    canViewLms,
    canManageLms,
    canSubmitLms,
    // Mading dan Informasi Sekolah (Fitur 7)
    canViewMading,
    canPublishMading,
    canModerateMading,
    canPinMading,
    canSubmitMadingLiterasi,
    canBroadcastMadingWhatsapp,
    // Feedback dan Evaluasi Guru (Fitur 11)
    canViewEvaluationManagement,
    canManageEvaluations,
    canViewOwnEvaluations,
    canSubmitEvaluations,
  };
}

/**
 * Evaluasi apakah suatu path menu (/admin/* atau /guru/*) boleh tampil
 * di navigasi berdasarkan ModuleAccessFlags.
 */
export function canAccessNavHref(
  href: string,
  access: ModuleAccessFlags
): boolean {
  switch (href) {
    case "/admin":
    case "/guru":
    case "/siswa":
    case "/admin/profil":
    case "/guru/profil":
    case "/siswa/profil":
      return true;
    case "/admin/siswa":
    case "/admin/guru":
    case "/admin/kelas":
      return access.canViewMasterData;
    case "/admin/mapel":
    case "/guru/mapel":
      return access.canViewSubjects;
    case "/admin/absensi":
    case "/guru/absensi":
      return access.canViewAttendance;
    case "/admin/nilai":
    case "/admin/nilai-saya":
    case "/guru/nilai":
      return access.canViewGrades;
    case "/admin/rekap":
    case "/guru/rekap":
      return access.canViewRecap;
    case "/admin/erapor":
    case "/guru/erapor":
      return access.canAccessErapor;
    case "/admin/konseling":
    case "/guru/konseling":
      return access.canViewCounseling;
    case "/admin/pelanggaran":
    case "/guru/pelanggaran":
      return access.canViewViolations;
    case "/admin/ekskul":
      return access.canManageExtracurricularMaster || access.isExecutiveReadOnly;
    case "/guru/ekskul":
      return access.canViewExtracurricular;
    case "/admin/spk":
      return access.canViewSpkConfig;
    case "/admin/leaderboard":
    case "/guru/leaderboard":
      return access.canViewLeaderboard;
    case "/admin/manajemen-data":
      return access.canAccessDataManagement;
    case "/admin/akun":
      return access.canManageAccounts;
    case "/admin/riwayat-aktivitas":
      return access.canViewAuditLogs;
    case "/admin/whatsapp":
      return access.canViewWhatsapp;
    case "/admin/perpustakaan":
      return access.canManageLibrary || access.isExecutiveReadOnly || access.canViewLibrary;
    case "/guru/perpustakaan":
    case "/siswa/perpustakaan":
      return access.canViewLibrary;
    case "/admin/lms":
      return access.isAdmin || access.isExecutiveReadOnly;
    case "/guru/lms":
      return access.canManageLms;
    case "/siswa/lms":
      return access.canSubmitLms;
    case "/admin/mading":
    case "/guru/mading":
    case "/siswa/mading":
      return access.canViewMading;
    case "/admin/evaluasi-guru":
      return access.canViewEvaluationManagement;
    case "/guru/evaluasi-guru":
      return access.canViewOwnEvaluations;
    case "/siswa/evaluasi-guru":
      return access.canSubmitEvaluations;
    default:
      return true;
  }
}
