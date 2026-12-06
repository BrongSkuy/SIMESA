/**
 * Client-safe pure helpers for E-Rapor & KKM Mata Pelajaran.
 * Tidak mengimpor modul database server agar aman digunakan di Client Components.
 */

export const DEFAULT_KKM_FALLBACK = 75;
export const DEFAULT_KKM_KEY = "__DEFAULT__";
export const PREDICATE_CONFIG_KEY = "__PREDIKAT__";

export interface PredicateThresholds {
  minA: number;
  minB: number;
  minC: number;
}

export const DEFAULT_PREDICATE_THRESHOLDS: PredicateThresholds = {
  minA: 90,
  minB: 80,
  minC: 75,
};

/**
 * Memvalidasi ambang batas predikat nilai rapor:
 * 1 <= minC < minB < minA <= 100 (bilangan bulat).
 */
export function validatePredicateThresholds(
  input: Partial<Record<keyof PredicateThresholds, number | string | null | undefined>>
): { valid: true; data: PredicateThresholds } | { valid: false; error: string } {
  const minA = parseKkmNumber(input.minA);
  const minB = parseKkmNumber(input.minB);
  const minC = parseKkmNumber(input.minC);

  if (
    minA === null ||
    minB === null ||
    minC === null ||
    minC < 1 ||
    minA > 100
  ) {
    return {
      valid: false,
      error: "Semua batas predikat (A, B, dan C) harus berupa bilangan bulat antara 1 sampai 100.",
    };
  }

  if (!(minC < minB && minB < minA)) {
    return {
      valid: false,
      error: "Urutan batas minimal harus naik: Predikat C < Predikat B < Predikat A.",
    };
  }

  return {
    valid: true,
    data: { minA, minB, minC },
  };
}

/**
 * Mem-parse konfigurasi batas predikat dari kolom `capaian_kompetensi` (`__PREDIKAT__`)
 * dengan fallback aman ke nilai default (A >= 90, B >= 80, C >= 75).
 */
export function parsePredicateThresholds(
  rawJson?: string | null
): PredicateThresholds {
  if (!rawJson) return { ...DEFAULT_PREDICATE_THRESHOLDS };
  try {
    const parsed = JSON.parse(rawJson);
    const checked = validatePredicateThresholds(parsed);
    if (checked.valid) return checked.data;
  } catch {
    // fallback ke default
  }
  return { ...DEFAULT_PREDICATE_THRESHOLDS };
}

/**
 * Mengevaluasi huruf predikat (A, B, C, D) dan kategori terhadap KKM mapel & batas predikat sekolah.
 * Nilai < KKM selalu berpredikat D (Belum Tuntas) meskipun minC lebih rendah dari KKM mapel.
 */
export function evaluatePredicateTier(
  nilai: number | null,
  kkm: number = DEFAULT_KKM_FALLBACK,
  thresholds: PredicateThresholds = DEFAULT_PREDICATE_THRESHOLDS
): {
  predikat: "A" | "B" | "C" | "D" | "-";
  statusKetuntasan: "Tuntas" | "Belum Tuntas" | "Belum Dinilai";
  kategori: string;
} {
  if (nilai === null || !Number.isFinite(nilai)) {
    return {
      predikat: "-",
      statusKetuntasan: "Belum Dinilai",
      kategori: "Belum Dinilai",
    };
  }

  const rounded = Number(nilai.toFixed(2));
  const safeKkm = Number.isFinite(kkm) ? kkm : DEFAULT_KKM_FALLBACK;

  if (rounded < safeKkm) {
    return {
      predikat: "D",
      statusKetuntasan: "Belum Tuntas",
      kategori: "Perlu Bimbingan",
    };
  }

  if (rounded >= thresholds.minA) {
    return {
      predikat: "A",
      statusKetuntasan: "Tuntas",
      kategori: "Sangat Baik",
    };
  }

  if (rounded >= thresholds.minB) {
    return {
      predikat: "B",
      statusKetuntasan: "Tuntas",
      kategori: "Baik",
    };
  }

  if (rounded >= thresholds.minC) {
    return {
      predikat: "C",
      statusKetuntasan: "Tuntas",
      kategori: "Cukup",
    };
  }

  return {
    predikat: "D",
    statusKetuntasan: "Belum Tuntas",
    kategori: "Perlu Bimbingan",
  };
}

/**
 * Membersihkan input angka KKM dari karakter non-digit dan angka 0 di awal (leading zero),
 * misalnya "080" -> "80", "00" -> "0", "" -> "".
 * Mencegah bug input number yang memaksa nilai "0" saat pengguna menghapus semua digit.
 */
export function sanitizeKkmInput(raw: string): string {
  const digitsOnly = String(raw ?? "").replace(/[^0-9]/g, "");
  if (digitsOnly === "") return "";
  const trimmedLeading = digitsOnly.replace(/^0+(?=\d)/, "");
  const numeric = Number(trimmedLeading);
  if (numeric > 100) return "100";
  return trimmedLeading;
}

/**
 * Mengonversi string input KKM menjadi angka valid (0..100) atau null bila kosong/tidak valid.
 */
export function parseKkmNumber(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (str === "") return null;
  const num = Number(str);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0 || num > 100) {
    return null;
  }
  return num;
}

export type KkmAverageTier = "below" | "borderline" | "above" | "empty";

/**
 * Opsi A (3 Warna dengan Zona Batas KKM):
 * - Merah  : nilai < KKM (Di Bawah KKM)
 * - Kuning : KKM <= nilai < KKM + 5 (Tuntas Batas)
 * - Hijau  : nilai >= KKM + 5 (Di Atas KKM Aman)
 */
export function getKkmAverageColorInfo(
  rataRata: number | null,
  kkm: number = DEFAULT_KKM_FALLBACK
): {
  tier: KkmAverageTier;
  textClass: string;
  label: string;
} {
  if (rataRata === null || !Number.isFinite(rataRata)) {
    return {
      tier: "empty",
      textClass: "text-slate-400",
      label: "Belum Dinilai",
    };
  }

  const threshold = Number.isFinite(kkm) ? kkm : DEFAULT_KKM_FALLBACK;
  const rounded = Number(rataRata.toFixed(2));

  if (rounded < threshold) {
    return {
      tier: "below",
      textClass: "text-rose-600",
      label: "Di Bawah KKM",
    };
  }

  if (rounded < threshold + 5) {
    return {
      tier: "borderline",
      textClass: "text-amber-600",
      label: "Tuntas Batas",
    };
  }

  return {
    tier: "above",
    textClass: "text-emerald-600",
    label: "Di Atas KKM",
  };
}

export interface RawSubjectForKkm {
  id: string;
  namaMapel: string;
  guruPengampu?: string | null;
  kelasDiampu?: string | null;
}

export interface RawCurriculumForKkm {
  id: string;
  mapel: string;
  kkm: number;
  tingkat?: string | null;
  capaianKompetensi?: string | null;
}

export interface UniqueMapelKkmItem {
  key: string;
  namaMapel: string;
  kkm: number;
  isCustomKkm: boolean;
  capaianKompetensi: string;
  guruList: string[];
  kelasList: string[];
  jumlahAlokasi: number;
}

/**
 * Mengelompokkan daftar mata pelajaran menjadi 1 varian unik per nama mata pelajaran
 * untuk mode tampilan khusus KKM, lengkap dengan resolusi KKM khusus atau standar default.
 */
export function deduplicateSubjectsForKkm(
  subjects: RawSubjectForKkm[],
  curriculumList: RawCurriculumForKkm[],
  defaultKkm: number = DEFAULT_KKM_FALLBACK
): UniqueMapelKkmItem[] {
  const curriculumByKey = new Map<string, RawCurriculumForKkm>();
  for (const c of curriculumList) {
    if (!c.mapel || c.mapel === DEFAULT_KKM_KEY || c.mapel === PREDICATE_CONFIG_KEY) {
      continue;
    }
    curriculumByKey.set(c.mapel.trim().toLowerCase(), c);
  }

  const grouped = new Map<
    string,
    {
      namaMapel: string;
      guruSet: Set<string>;
      kelasSet: Set<string>;
      jumlahAlokasi: number;
    }
  >();

  for (const s of subjects) {
    const cleanName = (s.namaMapel || "").trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();

    let entry = grouped.get(key);
    if (!entry) {
      entry = {
        namaMapel: cleanName,
        guruSet: new Set<string>(),
        kelasSet: new Set<string>(),
        jumlahAlokasi: 0,
      };
      grouped.set(key, entry);
    }

    entry.jumlahAlokasi += 1;
    if (s.guruPengampu && s.guruPengampu.trim()) {
      entry.guruSet.add(s.guruPengampu.trim());
    }
    if (s.kelasDiampu) {
      s.kelasDiampu
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
        .forEach((k) => entry!.kelasSet.add(k));
    }
  }

  // Sertakan juga mapel yang sudah punya target KKM khusus meski belum ada di subjects
  for (const [key, curr] of curriculumByKey.entries()) {
    if (!grouped.has(key)) {
      grouped.set(key, {
        namaMapel: curr.mapel.trim(),
        guruSet: new Set<string>(),
        kelasSet: new Set<string>(),
        jumlahAlokasi: 0,
      });
    }
  }

  const result: UniqueMapelKkmItem[] = [];
  for (const [key, entry] of grouped.entries()) {
    const custom = curriculumByKey.get(key);
    result.push({
      key,
      namaMapel: entry.namaMapel,
      kkm: custom ? custom.kkm : defaultKkm,
      isCustomKkm: Boolean(custom),
      capaianKompetensi: custom?.capaianKompetensi || "",
      guruList: Array.from(entry.guruSet).sort((a, b) => a.localeCompare(b)),
      kelasList: Array.from(entry.kelasSet).sort((a, b) => a.localeCompare(b)),
      jumlahAlokasi: entry.jumlahAlokasi,
    });
  }

  return result.sort((a, b) => a.namaMapel.localeCompare(b.namaMapel));
}

export type EraporStatus = "Draf" | "Disahkan" | "Diterbitkan";

/**
 * Siswa hanya diizinkan melihat pratinjau penuh dan mencetak E-Rapor
 * apabila status rapor telah resmi "Diterbitkan".
 */
export function canStudentPrintErapor(
  statusRapor: string | null | undefined
): boolean {
  return statusRapor === "Diterbitkan";
}

/**
 * Memeriksa apakah transisi status rapor valid sesuai alur berjenjang:
 * Draf -> Disahkan -> Diterbitkan.
 * Rapor berstatus Draf wajib disahkan terlebih dahulu sebelum dapat diterbitkan ke siswa.
 */
export function canTransitionEraporStatus(
  currentStatus: string | null | undefined,
  targetStatus: EraporStatus
): { allowed: boolean; reason?: string } {
  const normalizedCurrent: EraporStatus =
    currentStatus === "Disahkan" || currentStatus === "Diterbitkan"
      ? currentStatus
      : "Draf";

  if (normalizedCurrent === "Draf" && targetStatus === "Diterbitkan") {
    return {
      allowed: false,
      reason:
        "Rapor harus disahkan oleh Wali Kelas terlebih dahulu (status Disahkan) sebelum dapat diterbitkan ke siswa.",
    };
  }

  return { allowed: true };
}

export function getStudentEraporGateInfo(
  statusRapor: string | null | undefined
): {
  canPrint: boolean;
  status: EraporStatus;
  badgeLabel: string;
  message: string;
} {
  if (statusRapor === "Diterbitkan") {
    return {
      canPrint: true,
      status: "Diterbitkan",
      badgeLabel: "Diterbitkan",
      message: "E-Rapor resmi telah diterbitkan dan siap dicetak.",
    };
  }

  if (statusRapor === "Disahkan") {
    return {
      canPrint: false,
      status: "Disahkan",
      badgeLabel: "Disahkan",
      message: "Rapor telah disahkan wali kelas dan menunggu penerbitan resmi.",
    };
  }

  return {
    canPrint: false,
    status: "Draf",
    badgeLabel: "Belum Terbit",
    message: "Nilai sedang dalam proses penilaian dan pengesahan wali kelas.",
  };
}

export type EraporAccessScope = "all" | "homeroom" | "self" | "none";

export interface EraporAccessInfo {
  /** Boleh mengakses halaman manajemen E-Rapor (/admin/erapor atau /guru/erapor) */
  canAccessManagement: boolean;
  /** Boleh mengisi/mengubah catatan wali kelas, ekskul, serta mengesahkan/menerbitkan rapor */
  canEditAndPublish: boolean;
  /** Cakupan akses: semua kelas, hanya kelas binaan wali kelas, diri sendiri (siswa), atau tidak ada */
  scope: EraporAccessScope;
  /** Daftar kelas yang diizinkan bila scope === "homeroom" */
  allowedClasses: string[];
}

/**
 * Menentukan hak akses E-Rapor secara konsisten lintas seluruh peran SIMESA:
 * - SUPERADMIN & ADMIN: akses penuh seluruh kelas (lihat, catatan, cetak, terbitkan).
 * - KEPALA_SEKOLAH: pemantauan & cetak seluruh kelas (hanya baca, tidak edit/terbitkan).
 * - WALI_KELAS (utama, peran tambahan, atau tercatat di classes.waliKelas): akses penuh HANYA pada kelas binaannya.
 * - GURU Mapel murni, GURU_BK, GURU_PIKET, PEMBINA_EKSKUL (tanpa WALI_KELAS): tidak memiliki akses E-Rapor.
 * - STAF_PERPUS & STAF_SARPRAS: tidak memiliki akses E-Rapor.
 * - SISWA: hanya rapor miliknya sendiri yang telah berstatus "Diterbitkan" (/siswa/erapor).
 */
export function computeEraporAccessFromRoles(
  allRoles: readonly string[],
  homeroomClasses: readonly string[] = []
): EraporAccessInfo {
  const roleSet = new Set(
    allRoles.map((r) => String(r || "").toUpperCase().trim()).filter(Boolean)
  );
  const normalizedClasses = Array.from(
    new Set(
      homeroomClasses
        .map((k) => String(k || "").trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  if (roleSet.has("SUPERADMIN") || roleSet.has("ADMIN")) {
    return {
      canAccessManagement: true,
      canEditAndPublish: true,
      scope: "all",
      allowedClasses: [],
    };
  }

  if (roleSet.has("KEPALA_SEKOLAH")) {
    return {
      canAccessManagement: true,
      canEditAndPublish: false,
      scope: "all",
      allowedClasses: [],
    };
  }

  if (
    !roleSet.has("SISWA") &&
    (roleSet.has("WALI_KELAS") || normalizedClasses.length > 0)
  ) {
    return {
      canAccessManagement: true,
      canEditAndPublish: true,
      scope: "homeroom",
      allowedClasses: normalizedClasses,
    };
  }

  if (roleSet.has("SISWA")) {
    return {
      canAccessManagement: false,
      canEditAndPublish: false,
      scope: "self",
      allowedClasses: [],
    };
  }

  return {
    canAccessManagement: false,
    canEditAndPublish: false,
    scope: "none",
    allowedClasses: [],
  };
}

/**
 * Mengecek apakah user dengan `access` tertentu boleh mengakses data E-Rapor untuk kelas `kelasName`.
 */
export function canAccessEraporClass(
  access: EraporAccessInfo,
  kelasName: string
): boolean {
  if (!access.canAccessManagement) return false;
  if (access.scope === "all") return true;
  if (access.scope === "homeroom") {
    const target = kelasName.trim().toLowerCase();
    return access.allowedClasses.some((k) => k.trim().toLowerCase() === target);
  }
  return false;
}

/**
 * Mengecek apakah sebuah record nilai mata pelajaran benar-benar berisi nilai angka valid
 * (bukan objek details kosong "{}" atau nilai tidak valid).
 */
export function hasValidMapelScore(row: {
  mapel?: string | null;
  details?: string | null;
  nilai?: number | null;
}): boolean {
  if (!row.mapel || row.mapel.trim() === "" || row.mapel === "Umum") {
    return false;
  }
  if (row.details) {
    try {
      const det = JSON.parse(row.details);
      if (det && typeof det === "object") {
        const vals = Object.values(det)
          .filter((v) => v !== "" && v !== null && v !== undefined)
          .map(Number)
          .filter(Number.isFinite);
        return vals.length > 0;
      }
    } catch {
      // Fallback ke nilai numerik bila details bukan JSON valid
    }
  }
  return (
    row.nilai !== null &&
    row.nilai !== undefined &&
    Number.isFinite(Number(row.nilai))
  );
}

/**
 * Menghitung status ketuntasan rapor siswa secara akurat:
 * - "Belum Lengkap" jika belum ada nilai sama sekali, atau baru sebagian mapel yang terisi (dan tidak ada nilai < KKM).
 * - "Perlu Perbaikan" jika ada minimal 1 mapel bernilai di bawah KKM.
 * - "Semua Tuntas" hanya jika seluruh mapel kelas sudah terisi dan semuanya >= KKM.
 */
export function computeKetuntasanStatus(
  scoredSubjectCount: number,
  totalMapel: number,
  belowKkmCount: number
): "Semua Tuntas" | "Perlu Perbaikan" | "Belum Lengkap" {
  if (scoredSubjectCount <= 0) {
    return "Belum Lengkap";
  }
  if (belowKkmCount > 0) {
    return "Perlu Perbaikan";
  }
  if (totalMapel > 0 && scoredSubjectCount < totalMapel) {
    return "Belum Lengkap";
  }
  return "Semua Tuntas";
}

// ============================================================
// Multi-Ekstrakurikuler Serialization & Parsing (Zero-Migration)
// ============================================================

export interface EraporEkskulItem {
  nama: string;
  nilai: string;
  keterangan: string;
}

export const MULTI_EKSKUL_PREFIX = "__EKSKUL_JSON__:";

/**
 * Mem-parse daftar ekstrakurikuler dari record `student_report_notes`.
 * Mendukung baik format legacy 1 ekskul (teks biasa) maupun format multi-ekskul JSON.
 */
export function parseEkskulList(
  row?: {
    ekskulNama?: string | null;
    ekskulNilai?: string | null;
    ekskulKeterangan?: string | null;
  } | null
): EraporEkskulItem[] {
  if (!row) return [];

  const rawKet = row.ekskulKeterangan?.trim() || "";
  if (rawKet.startsWith(MULTI_EKSKUL_PREFIX)) {
    try {
      const parsed = JSON.parse(rawKet.slice(MULTI_EKSKUL_PREFIX.length));
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) => ({
            nama: typeof item?.nama === "string" ? item.nama.trim() : "",
            nilai: typeof item?.nilai === "string" ? item.nilai.trim() : "",
            keterangan:
              typeof item?.keterangan === "string"
                ? item.keterangan.trim()
                : "",
          }))
          .filter((item) => Boolean(item.nama || item.nilai || item.keterangan));
      }
    } catch {
      // Fallback ke parsing tunggal bila JSON rusak
    }
  }

  const nama = row.ekskulNama?.trim() || "";
  const nilai = row.ekskulNilai?.trim() || "";
  const keterangan = rawKet.startsWith(MULTI_EKSKUL_PREFIX) ? "" : rawKet;

  if (!nama && !nilai && !keterangan) return [];
  return [{ nama, nilai, keterangan }];
}

/**
 * Menormalkan dan men-serialisasi daftar ekstrakurikuler ke 3 kolom existing `student_report_notes`:
 * - 0 item  : seluruh kolom null
 * - 1 item  : tersimpan teks biasa (100% kompatibel dengan format lama)
 * - 2+ item : `ekskulNama` menyimpan ringkasan nama dipisah koma, `ekskulKeterangan` menyimpan payload JSON ber-prefix.
 */
export function serializeEkskulList(
  items?: readonly Partial<EraporEkskulItem>[] | null
): {
  ekskulNama: string | null;
  ekskulNilai: string | null;
  ekskulKeterangan: string | null;
  normalizedList: EraporEkskulItem[];
} {
  const normalizedList: EraporEkskulItem[] = (items || [])
    .map((item) => ({
      nama: String(item?.nama ?? "").trim(),
      nilai: String(item?.nilai ?? "").trim(),
      keterangan: String(item?.keterangan ?? "").trim(),
    }))
    .filter((item) => Boolean(item.nama || item.nilai || item.keterangan));

  if (normalizedList.length === 0) {
    return {
      ekskulNama: null,
      ekskulNilai: null,
      ekskulKeterangan: null,
      normalizedList: [],
    };
  }

  if (normalizedList.length === 1) {
    const [single] = normalizedList;
    return {
      ekskulNama: single.nama || null,
      ekskulNilai: single.nilai || null,
      ekskulKeterangan: single.keterangan || null,
      normalizedList,
    };
  }

  const summaryNames = normalizedList
    .map((i) => i.nama)
    .filter(Boolean)
    .join(", ")
    .slice(0, 200);

  return {
    ekskulNama: summaryNames || null,
    ekskulNilai: normalizedList[0]?.nilai || null,
    ekskulKeterangan: `${MULTI_EKSKUL_PREFIX}${JSON.stringify(normalizedList)}`,
    normalizedList,
  };
}

/**
 * Mengambil daftar ekstrakurikuler dari objek `StudentReportCardData` secara aman
 * (mengutamakan `ekskulList`, dengan fallback ke `ekskul` tunggal).
 */
export function getReportEkskulList(
  data?: {
    ekskulList?: readonly EraporEkskulItem[] | null;
    ekskul?: Partial<EraporEkskulItem> | null;
  } | null
): EraporEkskulItem[] {
  if (!data) return [];
  if (Array.isArray(data.ekskulList)) {
    return data.ekskulList
      .map((item) => ({
        nama: String(item?.nama ?? "").trim(),
        nilai: String(item?.nilai ?? "").trim(),
        keterangan: String(item?.keterangan ?? "").trim(),
      }))
      .filter((item) => Boolean(item.nama || item.nilai || item.keterangan));
  }
  const nama = String(data.ekskul?.nama ?? "").trim();
  const nilai = String(data.ekskul?.nilai ?? "").trim();
  const keterangan = String(data.ekskul?.keterangan ?? "").trim();
  if (!nama && !nilai && !keterangan) return [];
  return [{ nama, nilai, keterangan }];
}
