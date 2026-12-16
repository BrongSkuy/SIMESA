/**
 * Client-safe constants, types, and pure helpers for Mading dan Informasi Sekolah (Fitur 7).
 *
 * Aturan copywriting SIMESA:
 * 1. Tidak menggunakan simbol garis miring ('/'), bullet mentah, maupun em-dash pada teks tampilan.
 * 2. Hanya menggunakan istilah resmi 'siswa' dan 'siswi'.
 * 3. Menggunakan bahasa Indonesia yang ramah pengguna.
 */

import type { ModuleAccessFlags } from "@/lib/rbac";
import { SCHOOL_IDENTITY } from "@/lib/school-letterhead";

export const MADING_CATEGORIES = [
  "Pengumuman Resmi",
  "Agenda Kegiatan",
  "Karya Literasi Siswa",
  "Prestasi Sekolah",
] as const;

export type MadingCategory = (typeof MADING_CATEGORIES)[number];

export const MADING_STATUSES = [
  "Draf",
  "Menunggu Moderasi",
  "Dipublikasikan",
  "Ditolak",
] as const;

export type MadingStatus = (typeof MADING_STATUSES)[number];

export const MADING_STORAGE_PROVIDERS = ["BLOB_PRIVATE", "LOCAL"] as const;

export type MadingStorageProvider = (typeof MADING_STORAGE_PROVIDERS)[number];

export const MADING_FILES_API_PREFIX = "/api/mading/files/";

export const MADING_BROADCAST_COOLDOWN_MS = 60_000;

export const MADING_POSTER_VARIANTS = ["landscape", "portrait"] as const;
export type MadingPosterVariant = (typeof MADING_POSTER_VARIANTS)[number];

export const MADING_POSTER_SPECS: Record<
  MadingPosterVariant,
  {
    width: number;
    height: number;
    aspectRatio: number;
    ratioLabel: string;
    quality: number;
    label: string;
  }
> = {
  landscape: {
    width: 1280,
    height: 720,
    aspectRatio: 16 / 9,
    ratioLabel: "16:9",
    quality: 0.88,
    label: "Poster Sorotan Awal (Lanskap)",
  },
  portrait: {
    width: 1200,
    height: 1600,
    aspectRatio: 3 / 4,
    ratioLabel: "3:4",
    quality: 0.9,
    label: "Poster Informasi Lengkap (Potret)",
  },
};

export interface MadingPostPermissions {
  canEdit: boolean;
  canDelete: boolean;
  canModerate: boolean;
  canPin: boolean;
  canBroadcast: boolean;
}

export interface MadingPostItem {
  id: string;
  judul: string;
  slug: string;
  kategori: MadingCategory;
  ringkasan: string;
  konten: string;
  gambarSampul: string | null;
  gambarStorageProvider: MadingStorageProvider | null;
  gambarPosterDetail: string | null;
  gambarPosterDetailStorageProvider: MadingStorageProvider | null;
  tanggalAgenda: string | null;
  lokasiAgenda: string | null;
  authorUserId: string;
  authorName: string;
  authorRole: string;
  isPinned: boolean;
  status: MadingStatus;
  catatanModerasi: string | null;
  moderatedBy: string | null;
  moderatedByUserId: string | null;
  moderatedAt: string | null;
  broadcastedAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  isMine: boolean;
  permissions: MadingPostPermissions;
}

export interface MadingSummaryStats {
  totalPublished: number;
  pinnedCount: number;
  upcomingAgendaCount: number;
  pendingModerationCount: number;
  mySubmissionsCount: number;
  prestasiCount: number;
}

const BULAN_INDONESIA = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const BULAN_SINGKAT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

/**
 * Menghasilkan slug URL ramah baca dari judul mading.
 */
export function generateMadingSlug(judul: string): string {
  const cleaned = String(judul || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72)
    .replace(/-+$/g, "");

  return cleaned || "informasi-mading";
}

/**
 * Memvalidasi format tanggal agenda kalender nyata (YYYY-MM-DD).
 */
export function isValidCalendarDate(dateStr?: string | null): boolean {
  if (!dateStr) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Format tanggal kalender YYYY-MM-DD ke bahasa Indonesia lengkap.
 */
export function formatAgendaDateLong(dateStr?: string | null): string {
  if (!dateStr) return "-";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIdx < 0 || monthIdx > 11) return dateStr;
  return `${day} ${BULAN_INDONESIA[monthIdx]} ${year}`;
}

/**
 * Pecah tanggal kalender YYYY-MM-DD untuk tampilan blok kalender kartu agenda.
 */
export function parseAgendaCalendarParts(dateStr?: string | null): {
  day: string;
  monthShort: string;
  year: string;
} {
  if (!dateStr) return { day: "--", monthShort: "---", year: "----" };
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return { day: "--", monthShort: "---", year: "----" };
  const monthIdx = Number(match[2]) - 1;
  return {
    day: match[3],
    monthShort: BULAN_SINGKAT[monthIdx] || "---",
    year: match[1],
  };
}

/**
 * Format ISO timestamp ke tampilan WIB Indonesia tanpa garis miring.
 */
export function formatMadingTimestampWib(isoString?: string | null): string {
  if (!isoString) return "-";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;

  // Konversi deterministik ke UTC+7 (WIB)
  const wibMs = parsed.getTime() + 7 * 60 * 60 * 1000;
  const wibDate = new Date(wibMs);
  const day = wibDate.getUTCDate();
  const month = BULAN_INDONESIA[wibDate.getUTCMonth()];
  const year = wibDate.getUTCFullYear();
  const hh = String(wibDate.getUTCHours()).padStart(2, "0");
  const mm = String(wibDate.getUTCMinutes()).padStart(2, "0");
  return `${day} ${month} ${year}, ${hh}:${mm} WIB`;
}

/**
 * Urutkan kiriman mading: disematkan (pinned) lebih dulu, lalu waktu terbit atau buat terbaru.
 */
export function sortMadingPosts<
  T extends {
    isPinned?: boolean | null;
    publishedAt?: string | null;
    createdAt?: string | null;
  },
>(posts: readonly T[]): T[] {
  return [...posts].sort((a, b) => {
    const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
    if (pinDiff !== 0) return pinDiff;

    const timeA = Date.parse(a.publishedAt || a.createdAt || "") || 0;
    const timeB = Date.parse(b.publishedAt || b.createdAt || "") || 0;
    return timeB - timeA;
  });
}

/**
 * Tentukan kategori, status awal, dan status sematan berdasarkan hak akses peran.
 * - SISWA: selalu dipaksa ke 'Karya Literasi Siswa', 'Menunggu Moderasi', isPinned = false.
 * - Guru (canPublishMading tanpa canPinMading): bebas 4 kategori, status 'Draf' atau 'Dipublikasikan', isPinned = false.
 * - Admin & Kepala Sekolah (canPinMading): bebas 4 kategori, status 'Draf' atau 'Dipublikasikan', boleh isPinned.
 */
export function resolveInitialMadingState(
  access: Pick<
    ModuleAccessFlags,
    "canPublishMading" | "canPinMading" | "canSubmitMadingLiterasi"
  >,
  requested: {
    kategori?: MadingCategory;
    status?: MadingStatus;
    isPinned?: boolean;
  }
): {
  kategori: MadingCategory;
  status: MadingStatus;
  isPinned: boolean;
} {
  if (!access.canPublishMading) {
    return {
      kategori: "Karya Literasi Siswa",
      status: "Menunggu Moderasi",
      isPinned: false,
    };
  }

  const kategori: MadingCategory =
    requested.kategori && MADING_CATEGORIES.includes(requested.kategori)
      ? requested.kategori
      : "Pengumuman Resmi";

  const status: MadingStatus =
    requested.status === "Draf" ? "Draf" : "Dipublikasikan";

  const isPinned =
    access.canPinMading && status === "Dipublikasikan"
      ? Boolean(requested.isPinned)
      : false;

  return { kategori, status, isPinned };
}

/**
 * Memeriksa apakah status kiriman mading mewajibkan kelengkapan kedua poster
 * (Poster Sorotan Lanskap dan Poster Informasi Lengkap Potret).
 * Hanya status 'Draf' yang boleh disimpan sementara tanpa melengkapi kedua poster.
 */
export function requiresDualMadingPosters(status: MadingStatus): boolean {
  return status !== "Draf";
}

/**
 * Validasi kelengkapan Dual-Poster untuk kiriman non-draf di klien maupun server.
 */
export function validateDualMadingPosters(params: {
  status: MadingStatus;
  gambarSampul?: string | null;
  gambarPosterDetail?: string | null;
}): { ok: true } | { ok: false; error: string } {
  if (!requiresDualMadingPosters(params.status)) {
    return { ok: true };
  }
  const hasLandscape = Boolean(params.gambarSampul?.trim());
  const hasPortrait = Boolean(params.gambarPosterDetail?.trim());
  if (!hasLandscape && !hasPortrait) {
    return {
      ok: false,
      error:
        "Unggah kedua poster terlebih dahulu: Poster Sorotan (Lanskap 16:9) untuk tampilan awal dan Poster Informasi Lengkap (Potret 3:4) untuk detail.",
    };
  }
  if (!hasLandscape) {
    return {
      ok: false,
      error:
        "Poster Sorotan Awal (Lanskap 16:9) wajib diunggah agar tampilan depan papan mading rapi.",
    };
  }
  if (!hasPortrait) {
    return {
      ok: false,
      error:
        "Poster Informasi Lengkap (Potret 3:4) wajib diunggah untuk menampilkan detail informasi saat diklik.",
    };
  }
  return { ok: true };
}

/**
 * Menghasilkan segmen folder aman untuk penyimpanan gambar privat per user.
 */
export function sanitizeMadingUserSegment(userId: string): string {
  const cleaned = String(userId || "anon")
    .replace(/[^a-zA-Z0-9_-]+/g, "")
    .slice(0, 48);
  return cleaned || "anon";
}

/**
 * Menyusun draf pesan siaran WhatsApp resmi dari kiriman Pengumuman Resmi mading.
 * Mendukung variabel {{nama_ortu}} dan {{nama_siswa}} yang otomatis dirender oleh mesin WhatsApp SIMESA.
 */
export function buildMadingWhatsappMessage(post: {
  judul: string;
  kategori: MadingCategory;
  ringkasan: string;
  konten: string;
  tanggalAgenda?: string | null;
  lokasiAgenda?: string | null;
}): string {
  const sanitizeLine = (text: string) =>
    text
      .replace(/[—–]/g, "-")
      .replace(/^\s*[-*•]\s+/gm, "")
      .trim();

  const judulClean = sanitizeLine(post.judul);
  const ringkasanClean = sanitizeLine(post.ringkasan);
  const kontenSnippet = sanitizeLine(post.konten).slice(0, 500);
  const bodyText =
    kontenSnippet.length > ringkasanClean.length + 20
      ? kontenSnippet + (post.konten.trim().length > 500 ? "..." : "")
      : ringkasanClean;

  const lines: string[] = [
    `*PENGUMUMAN RESMI SEKOLAH*`,
    SCHOOL_IDENTITY.namaSekolahTitle,
    ``,
    `Yth. Bapak dan Ibu {{nama_ortu}},`,
    `Orang Tua atau Wali dari siswa {{nama_siswa}} ({{kelas}}).`,
    ``,
    `*${judulClean}*`,
  ];

  if (post.tanggalAgenda) {
    lines.push(`Tanggal: ${formatAgendaDateLong(post.tanggalAgenda)}`);
  }
  if (post.lokasiAgenda) {
    lines.push(`Lokasi: ${sanitizeLine(post.lokasiAgenda)}`);
  }

  lines.push(
    ``,
    bodyText,
    ``,
    `Informasi selengkapnya dapat dibaca pada menu Mading Sekolah di portal SIMESA.`,
    `Terima kasih atas perhatian dan kerja sama Bapak dan Ibu.`
  );

  return lines.join("\n");
}

/**
 * Gaya badge warna konsisten per kategori Mading.
 */
export function getMadingCategoryStyle(kategori: MadingCategory): {
  bg: string;
  text: string;
  border: string;
  accentBar: string;
  darkBadge: string;
} {
  switch (kategori) {
    case "Pengumuman Resmi":
      return {
        bg: "bg-blue-50",
        text: "text-blue-800",
        border: "border-blue-200",
        accentBar: "from-[#1e3a8a] via-blue-700 to-sky-600",
        darkBadge: "bg-blue-500/20 text-blue-100 border-blue-300/30",
      };
    case "Agenda Kegiatan":
      return {
        bg: "bg-amber-50",
        text: "text-amber-800",
        border: "border-amber-200",
        accentBar: "from-amber-600 via-amber-500 to-yellow-500",
        darkBadge: "bg-amber-400/20 text-amber-100 border-amber-300/30",
      };
    case "Karya Literasi Siswa":
      return {
        bg: "bg-emerald-50",
        text: "text-emerald-800",
        border: "border-emerald-200",
        accentBar: "from-emerald-700 via-emerald-600 to-teal-500",
        darkBadge: "bg-emerald-500/20 text-emerald-100 border-emerald-300/30",
      };
    case "Prestasi Sekolah":
      return {
        bg: "bg-violet-50",
        text: "text-violet-800",
        border: "border-violet-200",
        accentBar: "from-violet-700 via-indigo-600 to-blue-600",
        darkBadge: "bg-violet-500/20 text-violet-100 border-violet-300/30",
      };
    default:
      return {
        bg: "bg-slate-100",
        text: "text-slate-700",
        border: "border-slate-200",
        accentBar: "from-slate-700 to-slate-500",
        darkBadge: "bg-white/10 text-slate-100 border-white/20",
      };
  }
}

/**
 * Gaya badge warna konsisten per status moderasi dan publikasi Mading.
 */
export function getMadingStatusStyle(status: MadingStatus): {
  bg: string;
  text: string;
  border: string;
  label: string;
} {
  switch (status) {
    case "Dipublikasikan":
      return {
        bg: "bg-emerald-50",
        text: "text-emerald-700",
        border: "border-emerald-200",
        label: "Dipublikasikan",
      };
    case "Menunggu Moderasi":
      return {
        bg: "bg-amber-50",
        text: "text-amber-800",
        border: "border-amber-200",
        label: "Menunggu Moderasi",
      };
    case "Ditolak":
      return {
        bg: "bg-rose-50",
        text: "text-rose-700",
        border: "border-rose-200",
        label: "Perlu Revisi",
      };
    case "Draf":
    default:
      return {
        bg: "bg-slate-100",
        text: "text-slate-700",
        border: "border-slate-200",
        label: "Draf",
      };
  }
}
