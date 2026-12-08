/**
 * Tipe, konstanta, dan fungsi utilitas murni (client-safe) untuk Fitur 13:
 * Monitoring Kehadiran Orang Tua dan Wali (Portal Siswa dan Orang Tua).
 *
 * Standar UI dan UX SIMESA:
 * - Tidak menggunakan simbol garis miring ('/'), bullet mentah, maupun em-dash pada teks tampilan.
 * - Menggunakan istilah resmi 'siswa' dan 'siswi'.
 * - Data konseling BK berstatus 'Rahasia' dilarang keras ditampilkan.
 */

export const PARENT_ACK_REFERENCE_TYPES = [
  "ABSENSI_ALFA",
  "PELANGGARAN",
  "CATATAN_WALI",
  "SURAT_PERINGATAN",
] as const;

export type ParentAckReferenceType =
  (typeof PARENT_ACK_REFERENCE_TYPES)[number];

export const PARENT_ACK_TYPE_LABELS: Record<ParentAckReferenceType, string> = {
  ABSENSI_ALFA: "Ketidakhadiran Tanpa Keterangan (Alfa)",
  PELANGGARAN: "Catatan Pelanggaran Tata Tertib",
  CATATAN_WALI: "Catatan Pembinaan Wali Kelas",
  SURAT_PERINGATAN: "Surat Peringatan Sekolah",
};

export interface ParentAlertItem {
  id: string;
  severity: "danger" | "warning" | "info";
  title: string;
  description: string;
  targetTab: "kehadiran" | "nilai" | "pembinaan" | "ringkasan";
}

export interface ParentAttendanceRecordItem {
  id: string;
  ackKey: string;
  tanggal: string;
  mapel: string;
  status: "Hadir" | "Izin" | "Sakit" | "Alfa";
  catatan: string | null;
}

export interface ParentDailyTrendPoint {
  tanggal: string;
  label: string;
  hadir: number;
  izin: number;
  sakit: number;
  alfa: number;
  persentase: number;
}

export interface ParentSubjectAttendanceItem {
  mapel: string;
  hadir: number;
  izin: number;
  sakit: number;
  alfa: number;
  total: number;
  persentase: number;
}

export interface ParentSubjectGradeItem {
  namaMapel: string;
  guruPengampu: string;
  nilaiAkhir: number | null;
  kkm: number;
  statusKkm: "Tuntas" | "Perlu Pendampingan" | "Belum Dinilai";
  komponen: Record<string, number>;
  persentaseKehadiran: number | null;
}

export interface ParentViolationItem {
  id: string;
  tanggal: string;
  kodePelanggaran: string | null;
  namaPelanggaran: string | null;
  kategori: string | null;
  poin: number;
  status: string;
  keterangan: string | null;
  tindakLanjut: string | null;
}

export interface ParentWarningLetterItem {
  id: string;
  nomorSurat: string;
  tingkatSp: number;
  tanggalTerbit: string;
  poinSaatTerbit: number;
  statusPanggilan: string;
  alasan: string | null;
}

export interface ParentOpenMonitoringLogItem {
  id: string;
  tanggal: string;
  aspekPengamatan: string;
  catatanPerkembangan: string;
  rekomendasi: string | null;
  dicatatOlehNama: string;
}

export interface ParentPublicCounselingItem {
  id: string;
  tanggal: string;
  kategori: string;
  jenisLayanan: string;
  statusKasus: string;
  tindakLanjut: string | null;
}

export interface ParentWhatsappHistoryItem {
  id: string;
  recipientName: string;
  recipientPhone: string;
  kategori: string;
  pesan: string;
  status: string;
  createdAt: string;
  sentAt: string | null;
}

export interface ParentExtracurricularItem {
  id: string;
  nama: string;
  kategori: string;
  jadwal: string | null;
  pembinaNama: string | null;
  nilaiPredikat: string | null;
  keterangan: string | null;
}

export interface ParentAcknowledgementItem {
  id: string;
  referenceType: ParentAckReferenceType;
  referenceId: string;
  acknowledgedByName: string;
  catatanOrangTua: string | null;
  acknowledgedAt: string;
}

export interface ParentMonitoringReport {
  periode: string;
  periodeKey: string;
  tanggalHariIni: string;
  student: {
    id: string;
    nis: string;
    namaLengkap: string;
    kelas: string;
    angkatan: string;
    jenisKelamin: "L" | "P";
    status: string;
    foto: string | null;
    namaOrtu: string | null;
    noWaOrtu: string | null;
    waOptIn: boolean;
  };
  waliKelas: {
    nama: string;
    nip: string | null;
    tingkat: string | null;
  };
  kehadiran: {
    statusHariIni: "Hadir" | "Izin" | "Sakit" | "Alfa" | "Belum Tercatat";
    sesiHariIni: ParentAttendanceRecordItem[];
    totalHadir: number;
    totalIzin: number;
    totalSakit: number;
    totalAlfa: number;
    totalSesi: number;
    persentaseSemester: number;
    trenHarian: ParentDailyTrendPoint[];
    perMapel: ParentSubjectAttendanceItem[];
    riwayat: ParentAttendanceRecordItem[];
  };
  akademik: {
    rataRataNilai: number | null;
    jumlahMapelDinilai: number;
    jumlahTuntasKkm: number;
    jumlahPerluPendampingan: number;
    kkmDefault: number;
    daftarNilai: ParentSubjectGradeItem[];
    catatanWaliKelas: string | null;
    statusRapor: string;
    reportNoteId: string | null;
  };
  kedisiplinan: {
    totalPoinAktif: number;
    statusSanksi: string;
    levelSanksi: string;
    pelanggaran: ParentViolationItem[];
    suratPeringatan: ParentWarningLetterItem[];
    logPengamatanTerbuka: ParentOpenMonitoringLogItem[];
    konselingUmum: ParentPublicCounselingItem[];
  };
  ekstrakurikuler: ParentExtracurricularItem[];
  riwayatWhatsapp: ParentWhatsappHistoryItem[];
  konfirmasiOrangTua: ParentAcknowledgementItem[];
  peringatanCepat: ParentAlertItem[];
}

/**
 * Menyusun kunci konfirmasi presensi yang stabil agar konfirmasi orang tua
 * tetap melekat meskipun guru menyimpan ulang atau mengedit absensi kelas.
 */
export function buildParentAttendanceAckKey(
  periodeKey: string,
  tanggal: string,
  mapelRaw?: string | null
): string {
  const cleanDate = (tanggal || "").trim().slice(0, 10);
  const cleanMapel = (mapelRaw || "Umum").trim() || "Umum";
  return `${periodeKey}|${cleanDate}|${cleanMapel}`;
}

/**
 * Filter privasi wajib (defense-in-depth): hanya meloloskan sesi konseling
 * dengan tingkatKerahasiaan === "Umum" dan bukan kategori "Pribadi dan Sosial".
 */
export function filterPublicCounselingForParents<
  T extends { tingkatKerahasiaan?: string | null; kategori?: string | null },
>(sessions: readonly T[]): T[] {
  return sessions.filter(
    (s) =>
      s.tingkatKerahasiaan === "Umum" &&
      (s.kategori || "") !== "Pribadi dan Sosial"
  );
}

/**
 * Menentukan status kehadiran utama hari ini berdasarkan daftar sesi pada tanggal hari ini.
 * Prioritas peringatan: Alfa > Sakit > Izin > Hadir > Belum Tercatat.
 */
export function computeTodayAttendanceStatus(
  todayRecords: ReadonlyArray<{ status: string }>
): "Hadir" | "Izin" | "Sakit" | "Alfa" | "Belum Tercatat" {
  if (todayRecords.length === 0) return "Belum Tercatat";
  if (todayRecords.some((r) => r.status === "Alfa")) return "Alfa";
  if (todayRecords.some((r) => r.status === "Sakit")) return "Sakit";
  if (todayRecords.some((r) => r.status === "Izin")) return "Izin";
  if (todayRecords.some((r) => r.status === "Hadir")) return "Hadir";
  return "Belum Tercatat";
}

/**
 * Menyusun data grafik tren kehadiran harian (urut kronologis naik, maksimal 20 hari terakhir).
 */
export function buildDailyAttendanceTrend(
  records: ReadonlyArray<{ tanggal: string; status: string }>
): ParentDailyTrendPoint[] {
  const byDate = new Map<
    string,
    { hadir: number; izin: number; sakit: number; alfa: number }
  >();

  for (const r of records) {
    const key = (r.tanggal || "").slice(0, 10);
    if (!key) continue;
    const entry = byDate.get(key) || { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
    if (r.status === "Hadir") entry.hadir++;
    else if (r.status === "Izin") entry.izin++;
    else if (r.status === "Sakit") entry.sakit++;
    else if (r.status === "Alfa") entry.alfa++;
    byDate.set(key, entry);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-20)
    .map(([tanggal, counts]) => {
      const total = counts.hadir + counts.izin + counts.sakit + counts.alfa;
      const persentase = total > 0 ? Math.round((counts.hadir / total) * 100) : 0;
      const [, month, day] = tanggal.split("-");
      return {
        tanggal,
        label: day && month ? `${day}-${month}` : tanggal,
        ...counts,
        persentase,
      };
    });
}

/**
 * Membangun daftar peringatan cepat untuk panel Ringkasan Orang Tua.
 */
export function buildParentAlerts(input: {
  statusHariIni: string;
  totalAlfa: number;
  jumlahPerluPendampingan: number;
  totalPoinAktif: number;
  jumlahSpAktif: number;
  hasParentWhatsapp: boolean;
}): ParentAlertItem[] {
  const alerts: ParentAlertItem[] = [];

  if (input.jumlahSpAktif > 0) {
    alerts.push({
      id: "alert-sp",
      severity: "danger",
      title: `Terdapat ${input.jumlahSpAktif} Surat Peringatan Sekolah`,
      description:
        "Mohon meninjau rincian surat peringatan dan jadwal panggilan orang tua pada tab pembinaan.",
      targetTab: "pembinaan",
    });
  }

  if (input.statusHariIni === "Alfa") {
    alerts.push({
      id: "alert-alfa-today",
      severity: "danger",
      title: "Siswa Tercatat Tidak Hadir (Alfa) Hari Ini",
      description:
        "Silakan konfirmasi kehadiran atau hubungi Wali Kelas apabila terdapat keterangan izin atau sakit.",
      targetTab: "kehadiran",
    });
  } else if (input.totalAlfa > 0) {
    alerts.push({
      id: "alert-alfa-semester",
      severity: "warning",
      title: `Tercatat ${input.totalAlfa} Sesi Tanpa Keterangan (Alfa)`,
      description:
        "Periksa riwayat ketidakhadiran pada tab Rekap Kehadiran dan berikan konfirmasi orang tua.",
      targetTab: "kehadiran",
    });
  }

  if (input.jumlahPerluPendampingan > 0) {
    alerts.push({
      id: "alert-kkm",
      severity: "warning",
      title: `${input.jumlahPerluPendampingan} Mata Pelajaran di Bawah Target KKM`,
      description:
        "Dampingi belajar siswa di rumah pada mata pelajaran yang memerlukan penguatan nilai.",
      targetTab: "nilai",
    });
  }

  if (!input.hasParentWhatsapp) {
    alerts.push({
      id: "alert-no-wa",
      severity: "info",
      title: "Nomor WhatsApp Orang Tua Belum Terdaftar",
      description:
        "Hubungi Tata Usaha atau Admin Sekolah untuk mendaftarkan nomor WhatsApp agar menerima notifikasi otomatis.",
      targetTab: "ringkasan",
    });
  }

  return alerts;
}

export function getAttendanceBadgeClass(status: string): string {
  switch (status) {
    case "Hadir":
      return "status-hadir";
    case "Izin":
      return "status-izin";
    case "Sakit":
      return "status-sakit";
    case "Alfa":
      return "status-alfa";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}
