/**
 * Client-safe constants and pure helpers for Attendance (Presensi) role access,
 * "Absen Pagi (Wali Kelas)" ("Umum") scoping, and multi-teacher subject merging.
 */

export const HOMEROOM_ATTENDANCE_MAPEL = "Umum";
export const HOMEROOM_ATTENDANCE_LABEL = "Absen Pagi (Wali Kelas)";

export interface AttendanceMapelOption {
  value: string;
  label: string;
  sublabel: string;
}

export interface RawSubjectAllocation {
  namaMapel: string;
  kelasDiampu?: string | null;
}

export interface TeacherSubjectItem {
  namaMapel: string;
  kelas?: string[];
}

/**
 * Mengembalikan label tampilan yang ramah pengguna untuk nilai mapel presensi.
 */
export function formatAttendanceMapelLabel(mapel: string | null | undefined): string {
  const trimmed = (mapel || "").trim();
  if (!trimmed || trimmed === HOMEROOM_ATTENDANCE_MAPEL) {
    return HOMEROOM_ATTENDANCE_LABEL;
  }
  return trimmed;
}

/**
 * Mengecek apakah user boleh mengakses "Absen Pagi (Wali Kelas)" ("Umum")
 * pada kelas tertentu (case-insensitive untuk nama kelas).
 * - Admin / Superadmin / Kepala Sekolah (read-only di API): semua kelas
 * - Guru Piket: semua kelas
 * - Wali Kelas: hanya kelas binaannya sendiri
 * - Guru Mapel biasa: tidak diizinkan
 */
export function canUseHomeroomAttendance(params: {
  kelas: string;
  waliClasses?: readonly string[];
  isGuruPiket?: boolean;
  isAdminOrExecutive?: boolean;
}): boolean {
  const target = params.kelas.trim().toLowerCase();
  if (!target) return false;
  if (params.isAdminOrExecutive || params.isGuruPiket) return true;
  return (params.waliClasses || []).some(
    (k) => k.trim().toLowerCase() === target
  );
}

/**
 * Menyusun daftar pilihan Mata Pelajaran untuk halaman Presensi Guru
 * berdasarkan kelas terpilih, mapel yang diajar, status Wali Kelas, dan Guru Piket.
 */
export function buildTeacherAttendanceMapelOptions(params: {
  selectedKelas: string;
  subjects: readonly TeacherSubjectItem[];
  waliClasses?: readonly string[];
  isGuruPiket?: boolean;
  isAdminOrExecutive?: boolean;
}): AttendanceMapelOption[] {
  const { selectedKelas, subjects, waliClasses = [], isGuruPiket = false, isAdminOrExecutive = false } = params;
  if (!selectedKelas) return [];

  const options: AttendanceMapelOption[] = [];
  const isHomeroomForSelected = waliClasses.some(
    (k) => k.trim().toLowerCase() === selectedKelas.trim().toLowerCase()
  );

  if (
    canUseHomeroomAttendance({
      kelas: selectedKelas,
      waliClasses,
      isGuruPiket,
      isAdminOrExecutive,
    })
  ) {
    options.push({
      value: HOMEROOM_ATTENDANCE_MAPEL,
      label: HOMEROOM_ATTENDANCE_LABEL,
      sublabel: isHomeroomForSelected
        ? "Wali Kelas"
        : isGuruPiket
          ? "Guru Piket"
          : "Absen Harian",
    });
  }

  const seenMapel = new Set<string>();
  for (const s of subjects) {
    const nama = (s.namaMapel || "").trim();
    if (!nama || nama === HOMEROOM_ATTENDANCE_MAPEL) continue;
    if (!s.kelas?.includes(selectedKelas)) continue;
    const key = nama.toLowerCase();
    if (seenMapel.has(key)) continue;
    seenMapel.add(key);
    options.push({
      value: nama,
      label: nama,
      sublabel: "Mata Pelajaran Diampu",
    });
  }

  return options;
}

/**
 * Menggabungkan alokasi `kelasDiampu` untuk mata pelajaran dengan nama sama
 * yang diajar oleh lebih dari satu guru agar tidak ada kelas yang tertimpa/hilang
 * di dropdown Admin (Absensi maupun Input Nilai).
 */
export function mergeSubjectsByNameWithClasses<T extends RawSubjectAllocation>(
  rawSubjects: readonly T[]
): Array<{ namaMapel: string; kelasDiampu: string }> {
  const map = new Map<string, { namaMapel: string; kelasSet: Set<string> }>();

  for (const s of rawSubjects) {
    const nama = (s.namaMapel || "").trim();
    if (!nama || nama === HOMEROOM_ATTENDANCE_MAPEL) continue;
    const key = nama.toLowerCase();

    let entry = map.get(key);
    if (!entry) {
      entry = { namaMapel: nama, kelasSet: new Set<string>() };
      map.set(key, entry);
    }

    if (s.kelasDiampu) {
      s.kelasDiampu
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
        .forEach((k) => entry!.kelasSet.add(k));
    }
  }

  return Array.from(map.values()).map((item) => ({
    namaMapel: item.namaMapel,
    kelasDiampu: Array.from(item.kelasSet).join(", "),
  }));
}
