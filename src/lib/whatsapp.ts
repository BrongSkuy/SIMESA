/**
 * Konstanta, tipe, dan fungsi utilitas murni (client-safe) untuk Fitur 14:
 * Notifikasi Kehadiran melalui WhatsApp Bot (Self-Hosted di Vercel).
 *
 * Standar UI dan UX SIMESA:
 * - Tidak menggunakan simbol garis miring ('/'), bullet mentah, maupun em-dash pada teks tampilan.
 * - Menggunakan istilah baku 'siswa' dan 'siswi'.
 * - Menggunakan bahasa Indonesia yang ramah pengguna tanpa jargon teknis internal.
 */

export const DEFAULT_SENDER_PHONE = "6285882689121";
export const DEFAULT_SENDER_NAME = "SIMESA SMK Penerbangan Dirghantara";
export const DEFAULT_SCHEDULE_NAME = "simesa-wa-attendance-daily";
export const DEFAULT_TIMEZONE = "Asia/Jakarta";
export const WHATSAPP_SCHEDULE_TOPIC = "whatsapp-schedule-trigger";
export const WHATSAPP_QUEUE_TOPIC = "whatsapp-attendance-dispatch";

export const WHATSAPP_PROVIDER_MODES = [
  "BAILEYS_SELFHOSTED",
  "SIMULATION",
] as const;
export type WhatsappProviderMode = (typeof WHATSAPP_PROVIDER_MODES)[number];

export const WHATSAPP_TRIGGER_MODES = [
  "SCHEDULED_DAILY",
  "REALTIME_ON_ALFA",
  "HYBRID",
] as const;
export type WhatsappTriggerMode = (typeof WHATSAPP_TRIGGER_MODES)[number];

export const WHATSAPP_ATTENDANCE_STATUSES = [
  "Alfa",
  "Sakit",
  "Izin",
  "Hadir",
] as const;
export type WhatsappAttendanceStatus =
  (typeof WHATSAPP_ATTENDANCE_STATUSES)[number];

export const WHATSAPP_LOG_CATEGORIES = [
  "Notifikasi Terjadwal",
  "Notifikasi Alfa",
  "Siaran Pengumuman",
  "Uji Kirim",
] as const;
export type WhatsappLogCategory = (typeof WHATSAPP_LOG_CATEGORIES)[number];

export const WHATSAPP_LOG_STATUSES = [
  "Antrean",
  "Terkirim",
  "Gagal",
  "Simulasi",
] as const;
export type WhatsappLogStatus = (typeof WHATSAPP_LOG_STATUSES)[number];

export const WHATSAPP_SESSION_STATES = [
  "DISCONNECTED",
  "CONNECTING",
  "QR_READY",
  "PAIRING_CODE_READY",
  "CONNECTED",
  "ERROR",
] as const;
export type WhatsappSessionState = (typeof WHATSAPP_SESSION_STATES)[number];

export const WHATSAPP_TEMPLATE_CATEGORIES = [
  "Presensi",
  "Pengumuman",
  "Kedisiplinan",
] as const;
export type WhatsappTemplateCategory =
  (typeof WHATSAPP_TEMPLATE_CATEGORIES)[number];

export const PROVIDER_MODE_LABELS: Record<WhatsappProviderMode, string> = {
  BAILEYS_SELFHOSTED: "Langsung dari Sistem (WhatsApp Tertaut)",
  SIMULATION: "Mode Simulasi Aman (Tanpa Kirim ke HP)",
};

export const TRIGGER_MODE_LABELS: Record<WhatsappTriggerMode, string> = {
  SCHEDULED_DAILY: "Terjadwal Harian di Jam Tertentu",
  REALTIME_ON_ALFA: "Otomatis Seketika saat Siswa Alfa",
  HYBRID: "Gabungan (Otomatis Alfa dan Rekap Terjadwal)",
};

export const SESSION_STATE_LABELS: Record<WhatsappSessionState, string> = {
  DISCONNECTED: "Belum Terhubung",
  CONNECTING: "Sedang Menghubungkan",
  QR_READY: "Menunggu Pindai QR",
  PAIRING_CODE_READY: "Kode Tautan Siap",
  CONNECTED: "Terhubung",
  ERROR: "Gangguan Koneksi",
};

export const WHATSAPP_DAY_OPTIONS = [
  { value: 1, label: "Senin", short: "Sen" },
  { value: 2, label: "Selasa", short: "Sel" },
  { value: 3, label: "Rabu", short: "Rab" },
  { value: 4, label: "Kamis", short: "Kam" },
  { value: 5, label: "Jumat", short: "Jum" },
  { value: 6, label: "Sabtu", short: "Sab" },
  { value: 0, label: "Minggu", short: "Min" },
] as const;

export const WHATSAPP_TEMPLATE_VARIABLES = [
  { key: "nama_ortu", label: "Nama Orang Tua", sample: "Ziyad" },
  { key: "nama_siswa", label: "Nama Siswa", sample: "Andi Prasetyo" },
  { key: "nis", label: "NIS Siswa", sample: "2024001" },
  { key: "kelas", label: "Kelas", sample: "X-A" },
  { key: "status_kehadiran", label: "Status Kehadiran", sample: "Alfa" },
  { key: "tanggal", label: "Tanggal", sample: "6 Desember 2026" },
  { key: "jam_kirim", label: "Jam Pengiriman", sample: "09:30 WIB" },
  { key: "mapel", label: "Mata Pelajaran", sample: "Matematika" },
  {
    key: "ringkasan_mapel",
    label: "Ringkasan Mapel",
    sample: "Matematika (Alfa), Bahasa Indonesia (Hadir)",
  },
  {
    key: "nama_sekolah",
    label: "Nama Sekolah",
    sample: "SMK Penerbangan Dirghantara",
  },
  {
    key: "nama_pengirim",
    label: "Nama Pengirim",
    sample: DEFAULT_SENDER_NAME,
  },
] as const;

export const DEFAULT_WHATSAPP_TEMPLATES: Array<{
  kode: string;
  nama: string;
  kategori: WhatsappTemplateCategory;
  isiTemplate: string;
}> = [
  {
    kode: "PRESENSI_ALFA",
    nama: "Notifikasi Siswa Tidak Hadir (Alfa)",
    kategori: "Presensi",
    isiTemplate:
      "Assalamu'alaikum Wr. Wb.\n" +
      "Yth. Bapak/Ibu {{nama_ortu}},\n\n" +
      "Kami informasikan dari *{{nama_sekolah}}* bahwa putra/putri Bapak/Ibu:\n\n" +
      "Nama Siswa : *{{nama_siswa}}*\n" +
      "NIS : {{nis}}\n" +
      "Kelas : {{kelas}}\n" +
      "Tanggal : {{tanggal}}\n" +
      "Mata Pelajaran : {{mapel}}\n" +
      "Status Kehadiran : *{{status_kehadiran}}*\n\n" +
      "Mohon konfirmasi kepada Wali Kelas apabila terdapat keterangan izin atau sakit. Terima kasih atas perhatian dan kerja sama Bapak/Ibu.\n\n" +
      "Hormat kami,\n*{{nama_pengirim}}*",
  },
  {
    kode: "PRESENSI_HARIAN",
    nama: "Laporan Kehadiran Harian Terjadwal",
    kategori: "Presensi",
    isiTemplate:
      "Assalamu'alaikum Wr. Wb.\n" +
      "Yth. Bapak/Ibu {{nama_ortu}},\n\n" +
      "Berikut laporan kehadiran harian dari *{{nama_sekolah}}*:\n\n" +
      "Nama Siswa : *{{nama_siswa}}*\n" +
      "NIS : {{nis}}\n" +
      "Kelas : {{kelas}}\n" +
      "Tanggal : {{tanggal}} ({{jam_kirim}})\n" +
      "Status Utama : *{{status_kehadiran}}*\n" +
      "Rincian Sesi : {{ringkasan_mapel}}\n\n" +
      "Terima kasih atas perhatian dan kerja sama Bapak/Ibu dalam memantau kedisiplinan belajar siswa.\n\n" +
      "Hormat kami,\n*{{nama_pengirim}}*",
  },
  {
    kode: "PENGUMUMAN_UMUM",
    nama: "Siaran Pengumuman Resmi Sekolah",
    kategori: "Pengumuman",
    isiTemplate:
      "Assalamu'alaikum Wr. Wb.\n" +
      "Yth. Bapak/Ibu {{nama_ortu}}\n" +
      "(Orang Tua/Wali dari {{nama_siswa}}, Kelas {{kelas}})\n\n" +
      "Berikut informasi resmi dari *{{nama_sekolah}}* pada tanggal {{tanggal}}:\n\n" +
      "Silakan tulis isi pengumuman resmi sekolah di bagian ini sebelum mengirim siaran kepada orang tua/wali siswa.\n\n" +
      "Terima kasih atas perhatian Bapak/Ibu.\n\n" +
      "Hormat kami,\n*{{nama_pengirim}}*",
  },
];

export const DEFAULT_DEMO_RECIPIENTS = [
  {
    nis: "2024001",
    namaOrtu: "Ziyad",
    noWaOrtu: "628815372813",
  },
  {
    nis: "2024002",
    namaOrtu: "Abdil",
    noWaOrtu: "6281295227542",
  },
] as const;

/**
 * Menormalkan nomor telepon Indonesia ke format digit internasional tanpa tanda '+'
 * Contoh:
 * - "62 858-8268-9121" -> "6285882689121"
 * - "+62 881-5372-813" -> "628815372813"
 * - "+62 812-9522-7542" -> "6281295227542"
 * - "0812-3456-7890" -> "6281234567890"
 */
export function normalizeIndonesiaPhone(
  raw?: string | null
): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  // Tolak jika mengandung huruf
  if (/[a-zA-Z]/.test(trimmed)) return null;

  let digits = trimmed.replace(/[^\d]/g, "");
  if (!digits) return null;

  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("8") && digits.length >= 9 && digits.length <= 13) {
    digits = "62" + digits;
  }

  if (!digits.startsWith("62")) return null;
  if (digits.length < 10 || digits.length > 15) return null;

  return digits;
}

/**
 * Memformat nomor ternormalisasi "6285882689121" menjadi "+62 858-8268-9121".
 */
export function formatPhoneDisplay(normalized?: string | null): string {
  if (!normalized) return "-";
  const clean = normalizeIndonesiaPhone(normalized) || normalized.replace(/[^\d]/g, "");
  if (!clean.startsWith("62") || clean.length < 10) return normalized;
  const local = clean.slice(2);
  if (local.length <= 7) return `+62 ${local}`;
  const part1 = local.slice(0, 3);
  const part2 = local.slice(3, 7);
  const part3 = local.slice(7);
  return `+62 ${part1}-${part2}-${part3}`;
}

/**
 * Menyusun ekspresi cron 5-field yang valid untuk Vercel Schedules
 * (hanya digit, '*', ',', '-', tanpa nama hari MON/TUE).
 */
export function buildCronExpression(
  timeHHMM: string,
  days: readonly number[]
): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeHHMM.trim());
  if (!match) {
    throw new Error("Format jam pengiriman harus HH:MM antara 00:00 hingga 23:59");
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);

  const validDays = Array.from(
    new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
  ).sort((a, b) => a - b);

  const dayField =
    validDays.length === 0
      ? "1-5"
      : validDays.length === 7
        ? "*"
        : validDays.join(",");

  return `${minute} ${hour} * * ${dayField}`;
}

/**
 * Mengganti placeholder {{variabel}} pada teks template secara aman.
 */
export function renderWhatsappTemplate(
  template: string,
  variables: Record<string, string | null | undefined>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key) => {
    const val = variables[key];
    return val !== undefined && val !== null && String(val).trim() !== ""
      ? String(val)
      : full;
  });
}

/**
 * Kunci idempotensi agar pengiriman presensi tidak ganda.
 */
export function buildAttendanceKey(
  studentId: string,
  tanggal: string,
  mapel: string,
  triggerMode: string
): string {
  return `${studentId.trim()}|${tanggal.trim()}|${(mapel || "Umum").trim()}|${triggerMode.trim()}`;
}

/**
 * Tautan cadangan WhatsApp Web / Aplikasi HP (wa.me) untuk pengiriman manual darurat.
 */
export function buildWaMeUrl(phone: string, text: string): string {
  const normalized = normalizeIndonesiaPhone(phone) || phone.replace(/[^\d]/g, "");
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

const BULAN_ID = [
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
] as const;

export function formatTanggalIndonesiaLengkap(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((isoDate || "").trim());
  if (!match) return isoDate || "-";
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIdx < 0 || monthIdx > 11) return isoDate;
  return `${day} ${BULAN_ID[monthIdx]} ${year}`;
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((hhmm || "").trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Mengecek apakah jam saat ini (HH:MM) berada dalam rentang Jam Tenang.
 * Mendukung rentang lintas tengah malam (misalnya 20:00 hingga 06:00).
 */
export function isWithinQuietHours(
  currentHHMM: string,
  quietStart: string,
  quietEnd: string
): boolean {
  const current = parseTimeToMinutes(currentHHMM);
  const start = parseTimeToMinutes(quietStart);
  const end = parseTimeToMinutes(quietEnd);
  if (current === null || start === null || end === null) return false;
  if (start === end) return false;
  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

/**
 * Mengambil tanggal, jam (HH:MM), dan hari (0-6) saat ini dalam zona waktu WIB (Asia/Jakarta).
 */
export function getCurrentWibParts(now: Date = new Date()): {
  tanggal: string;
  timeHHMM: string;
  dayOfWeek: number;
  stamp: string;
} {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value || "";

  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = get("hour") === "24" ? "00" : get("hour");
  const minute = get("minute");
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dayOfWeek = weekdayMap[get("weekday")] ?? 1;
  const tanggal = `${year}-${month}-${day}`;
  const timeHHMM = `${hour}:${minute}`;
  return {
    tanggal,
    timeHHMM,
    dayOfWeek,
    stamp: `${tanggal}T${timeHHMM}`,
  };
}

/**
 * Menghitung stempel waktu WIB (YYYY-MM-DDTHH:MM) berakhirnya jam tenang berikutnya.
 */
export function computeNextQuietHoursEndStamp(
  now: Date,
  quietEndHHMM: string
): string {
  const endMins = parseTimeToMinutes(quietEndHHMM) ?? 360;
  const current = getCurrentWibParts(now);
  const curMins = parseTimeToMinutes(current.timeHHMM) ?? 0;

  if (curMins < endMins) {
    return `${current.tanggal}T${quietEndHHMM}`;
  }
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const nextWib = getCurrentWibParts(tomorrow);
  return `${nextWib.tanggal}T${quietEndHHMM}`;
}

export function parseJsonStringArray<T extends string>(
  raw: string | null | undefined,
  allowed: readonly T[],
  fallback: T[]
): T[] {
  if (!raw) return [...fallback];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...fallback];
    const filtered = parsed.filter((v): v is T =>
      (allowed as readonly string[]).includes(String(v))
    );
    return filtered.length > 0 ? filtered : [...fallback];
  } catch {
    return [...fallback];
  }
}

export function parseJsonNumberArray(
  raw: string | null | undefined,
  fallback: number[]
): number[] {
  if (!raw) return [...fallback];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...fallback];
    const filtered = parsed
      .map((v) => Number(v))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    return filtered.length > 0 ? Array.from(new Set(filtered)) : [...fallback];
  } catch {
    return [...fallback];
  }
}

export function getLogStatusBadgeClass(status: WhatsappLogStatus): string {
  switch (status) {
    case "Terkirim":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Simulasi":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "Antrean":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Gagal":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export function getSessionStatusBadgeClass(
  status: WhatsappSessionState
): string {
  switch (status) {
    case "CONNECTED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "QR_READY":
    case "PAIRING_CODE_READY":
    case "CONNECTING":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "ERROR":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export type WhatsappProgressPhase =
  | "NO_TARGET"
  | "WAITING_SCHEDULE"
  | "SENDING"
  | "COMPLETED"
  | "COMPLETED_WITH_ERRORS"
  | "SIMULATION_DONE";

export interface WhatsappProgressComputationInput {
  providerMode: WhatsappProviderMode;
  autoScheduleEnabled: boolean;
  scheduledTime: string;
  nowTimeHHMM: string;
  isScheduledDayActive: boolean;
  eligibleTargetCount: number;
  terkirimCount: number;
  simulasiCount: number;
  antreanCount: number;
  gagalCount: number;
  messageDelayMs: number;
}

export interface WhatsappProgressComputationResult {
  phase: WhatsappProgressPhase;
  percentage: number;
  totalTarget: number;
  completedCount: number;
  remainingCount: number;
  etaSeconds: number;
  minutesUntilSchedule: number | null;
}

/**
 * Menghitung persentase progres pengiriman WhatsApp hari ini (0% hingga 100%),
 * fase status, dan estimasi sisa waktu secara deterministik.
 */
export function computeWhatsappProgressSnapshot(
  input: WhatsappProgressComputationInput
): WhatsappProgressComputationResult {
  const isLive = input.providerMode === "BAILEYS_SELFHOSTED";
  const delaySec = Math.max(2, Math.round((input.messageDelayMs || 3000) / 1000));

  const nowMins = parseTimeToMinutes(input.nowTimeHHMM);
  const schedMins = parseTimeToMinutes(input.scheduledTime);
  const minutesUntilSchedule =
    input.autoScheduleEnabled &&
    input.isScheduledDayActive &&
    nowMins !== null &&
    schedMins !== null &&
    schedMins > nowMins
      ? schedMins - nowMins
      : null;

  // Hitung target dan jumlah selesai berdasarkan mode aktif
  const activeLoggedTotal = isLive
    ? input.terkirimCount + input.antreanCount + input.gagalCount
    : input.terkirimCount + input.simulasiCount + input.antreanCount + input.gagalCount;

  const totalTarget = Math.max(input.eligibleTargetCount, activeLoggedTotal);
  const completedCount = isLive
    ? input.terkirimCount
    : input.terkirimCount + input.simulasiCount;

  // 1. Sedang dalam proses pengiriman antrean
  if (input.antreanCount > 0) {
    const denom = Math.max(1, totalTarget);
    const pct = Math.min(99, Math.round((completedCount / denom) * 100));
    return {
      phase: "SENDING",
      percentage: pct,
      totalTarget: denom,
      completedCount,
      remainingCount: input.antreanCount,
      etaSeconds: input.antreanCount * delaySec,
      minutesUntilSchedule,
    };
  }

  // 2. Tidak ada target dan tidak ada log hari ini
  if (totalTarget === 0) {
    return {
      phase: "NO_TARGET",
      percentage: 0,
      totalTarget: 0,
      completedCount: 0,
      remainingCount: 0,
      etaSeconds: 0,
      minutesUntilSchedule,
    };
  }

  // 3. Ada siswa yang sudah selesai diproses hari ini
  if (completedCount > 0 || input.gagalCount > 0) {
    const processed = completedCount + input.gagalCount;
    const pct = Math.min(100, Math.round((processed / totalTarget) * 100));

    if (input.gagalCount > 0) {
      return {
        phase: "COMPLETED_WITH_ERRORS",
        percentage: pct,
        totalTarget,
        completedCount,
        remainingCount: Math.max(0, totalTarget - processed),
        etaSeconds: 0,
        minutesUntilSchedule,
      };
    }

    if (!isLive && input.terkirimCount === 0 && input.simulasiCount > 0) {
      return {
        phase: "SIMULATION_DONE",
        percentage: pct,
        totalTarget,
        completedCount,
        remainingCount: Math.max(0, totalTarget - completedCount),
        etaSeconds: 0,
        minutesUntilSchedule,
      };
    }

    if (completedCount >= totalTarget) {
      return {
        phase: "COMPLETED",
        percentage: 100,
        totalTarget,
        completedCount,
        remainingCount: 0,
        etaSeconds: 0,
        minutesUntilSchedule,
      };
    }
  }

  // 4. Ada target siap kirim, menunggu jadwal otomatis tiba
  return {
    phase: "WAITING_SCHEDULE",
    percentage: Math.min(99, Math.round((completedCount / totalTarget) * 100)),
    totalTarget,
    completedCount,
    remainingCount: Math.max(0, totalTarget - completedCount),
    etaSeconds: Math.max(0, totalTarget - completedCount) * delaySec,
    minutesUntilSchedule,
  };
}
