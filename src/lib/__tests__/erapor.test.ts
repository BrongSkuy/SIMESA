import { describe, it, expect } from "vitest";
import { getPredikatAndDeskripsi, DEFAULT_KKM } from "../erapor";
import {
  sanitizeKkmInput,
  parseKkmNumber,
  getKkmAverageColorInfo,
  deduplicateSubjectsForKkm,
  DEFAULT_KKM_KEY,
  canStudentPrintErapor,
  canTransitionEraporStatus,
  getStudentEraporGateInfo,
  computeEraporAccessFromRoles,
  canAccessEraporClass,
  hasValidMapelScore,
  computeKetuntasanStatus,
  parseEkskulList,
  serializeEkskulList,
  getReportEkskulList,
  MULTI_EKSKUL_PREFIX,
  PREDICATE_CONFIG_KEY,
  DEFAULT_PREDICATE_THRESHOLDS,
  validatePredicateThresholds,
  parsePredicateThresholds,
  evaluatePredicateTier,
} from "../erapor-utils";

describe("E-Rapor Akademik & Penilaian Bagi Rata Unit Tests", () => {
  it("should calculate unweighted average (bagi rata) correctly across components", () => {
    // Skenario: Komponen Tugas: 80, UTS: 85, UAS: 75, Praktik: 80
    const components = [80, 85, 75, 80];
    const sum = components.reduce((acc, val) => acc + val, 0);
    const mean = Number((sum / components.length).toFixed(2));

    expect(mean).toBe(80.0);
  });

  it("should assign Predikat A (Sangat Baik) for scores >= 90", () => {
    const result = getPredikatAndDeskripsi(92, "Matematika", DEFAULT_KKM);
    expect(result.predikat).toBe("A");
    expect(result.statusKetuntasan).toBe("Tuntas");
    expect(result.kategori).toBe("Sangat Baik");
    expect(result.deskripsi).toContain("sangat unggul");
  });

  it("should assign Predikat B (Baik) for scores between 80 and 89.99", () => {
    const result = getPredikatAndDeskripsi(84.5, "Bahasa Inggris", DEFAULT_KKM);
    expect(result.predikat).toBe("B");
    expect(result.statusKetuntasan).toBe("Tuntas");
    expect(result.kategori).toBe("Baik");
    expect(result.deskripsi).toContain("baik dan tuntas");
  });

  it("should assign Predikat C (Cukup / Tuntas) for scores between KKM (75) and 79.99", () => {
    const result = getPredikatAndDeskripsi(75, "Fisika Terapan", DEFAULT_KKM);
    expect(result.predikat).toBe("C");
    expect(result.statusKetuntasan).toBe("Tuntas");
    expect(result.kategori).toBe("Cukup");
    expect(result.deskripsi).toContain("kriteria ketuntasan minimal");
  });

  it("should assign Predikat D (Perlu Bimbingan / Belum Tuntas) for scores below KKM", () => {
    const result = getPredikatAndDeskripsi(72.5, "Aerodinamika", DEFAULT_KKM);
    expect(result.predikat).toBe("D");
    expect(result.statusKetuntasan).toBe("Belum Tuntas");
    expect(result.kategori).toBe("Perlu Bimbingan");
    expect(result.deskripsi).toContain("Perlu pendampingan");
  });

  it("should handle null or unrecorded subject scores safely", () => {
    const result = getPredikatAndDeskripsi(null, "Sistem Pesawat", DEFAULT_KKM);
    expect(result.predikat).toBe("-");
    expect(result.statusKetuntasan).toBe("Belum Dinilai");
    expect(result.kategori).toBe("Belum Dinilai");
    expect(result.deskripsi).toContain("belum tuntas diinput");
  });

  it("should handle exact threshold boundaries accurately", () => {
    // 74.99 -> D
    const dScore = getPredikatAndDeskripsi(74.99, "Matematika", DEFAULT_KKM);
    expect(dScore.predikat).toBe("D");
    expect(dScore.statusKetuntasan).toBe("Belum Tuntas");

    // 75.00 -> C (Tuntas KKM)
    const cScore = getPredikatAndDeskripsi(75.0, "Matematika", DEFAULT_KKM);
    expect(cScore.predikat).toBe("C");
    expect(cScore.statusKetuntasan).toBe("Tuntas");

    // 89.99 -> B
    const bScore = getPredikatAndDeskripsi(89.99, "Matematika", DEFAULT_KKM);
    expect(bScore.predikat).toBe("B");

    // 90.00 -> A
    const aScore = getPredikatAndDeskripsi(90.0, "Matematika", DEFAULT_KKM);
    expect(aScore.predikat).toBe("A");
  });

  it("should enforce KKM priority when custom KKM is set above 80 or 90", () => {
    // KKM = 85, Nilai = 82 -> harus D / Belum Tuntas (bukan B / Tuntas)
    const belowHighKkm = getPredikatAndDeskripsi(82, "Avionika", 85);
    expect(belowHighKkm.predikat).toBe("D");
    expect(belowHighKkm.statusKetuntasan).toBe("Belum Tuntas");

    // KKM = 85, Nilai = 85 -> B / Tuntas
    const passHighKkm = getPredikatAndDeskripsi(85, "Avionika", 85);
    expect(passHighKkm.predikat).toBe("B");
    expect(passHighKkm.statusKetuntasan).toBe("Tuntas");

    // KKM = 92, Nilai = 91 -> harus D / Belum Tuntas (bukan A / Tuntas)
    const belowUltraKkm = getPredikatAndDeskripsi(91, "Praktik Khusus", 92);
    expect(belowUltraKkm.predikat).toBe("D");
    expect(belowUltraKkm.statusKetuntasan).toBe("Belum Tuntas");
  });

  it("should prioritize academic criteria components over single behavioral score", () => {
    // Simulasi 2 record score untuk mapel yang sama:
    // 1. Nilai Akademik: { Tugas: 75, UTS: 79, UAS: 72 } -> Rata-rata 75.33
    // 2. Keaktifan: { Nilai: 81 } -> 81
    const scores = [
      { mapel: "Matematika", details: JSON.stringify({ Tugas: 75, UTS: 79, UAS: 72 }), nilai: 75.33 },
      { mapel: "Matematika", details: JSON.stringify({ Nilai: 81 }), nilai: 81 },
    ];

    const scoreByMapel = new Map<string, (typeof scores)[0]>();
    scores.forEach((sc) => {
      const key = sc.mapel.trim().toLowerCase();
      const existing = scoreByMapel.get(key);
      const isAcademic =
        sc.details &&
        (sc.details.includes("Tugas") ||
          sc.details.includes("UTS") ||
          sc.details.includes("UAS") ||
          sc.details.includes("Praktek"));

      if (!existing || isAcademic) {
        scoreByMapel.set(key, sc);
      }
    });

    const chosen = scoreByMapel.get("matematika");
    expect(chosen?.nilai).toBe(75.33);
    expect(chosen?.details).toContain("Tugas");
  });
});

describe("E-Rapor & KKM Utility Helpers (Input Leading Zero, 3-Color Zone, Deduplikasi)", () => {
  it("sanitizeKkmInput removes leading zeros, non-digits, and caps values above 100", () => {
    expect(sanitizeKkmInput("080")).toBe("80");
    expect(sanitizeKkmInput("0075")).toBe("75");
    expect(sanitizeKkmInput("00")).toBe("0");
    expect(sanitizeKkmInput("0")).toBe("0");
    expect(sanitizeKkmInput("")).toBe("");
    expect(sanitizeKkmInput("abc")).toBe("");
    expect(sanitizeKkmInput("7a5b")).toBe("75");
    expect(sanitizeKkmInput("100")).toBe("100");
    expect(sanitizeKkmInput("125")).toBe("100");
  });

  it("parseKkmNumber validates integer range 0..100 strictly", () => {
    expect(parseKkmNumber("75")).toBe(75);
    expect(parseKkmNumber("0")).toBe(0);
    expect(parseKkmNumber("100")).toBe(100);
    expect(parseKkmNumber("")).toBeNull();
    expect(parseKkmNumber("   ")).toBeNull();
    expect(parseKkmNumber("-5")).toBeNull();
    expect(parseKkmNumber("101")).toBeNull();
    expect(parseKkmNumber("75.5")).toBeNull();
    expect(parseKkmNumber(null)).toBeNull();
  });

  it("getKkmAverageColorInfo applies Opsi A 3-color tiers dynamically", () => {
    // KKM = 75 -> Merah (<75), Kuning (75..79.99), Hijau (>=80)
    expect(getKkmAverageColorInfo(null, 75).tier).toBe("empty");
    expect(getKkmAverageColorInfo(74.99, 75).tier).toBe("below");
    expect(getKkmAverageColorInfo(74.99, 75).textClass).toContain("rose");
    expect(getKkmAverageColorInfo(75, 75).tier).toBe("borderline");
    expect(getKkmAverageColorInfo(75, 75).textClass).toContain("amber");
    expect(getKkmAverageColorInfo(79.99, 75).tier).toBe("borderline");
    expect(getKkmAverageColorInfo(80, 75).tier).toBe("above");
    expect(getKkmAverageColorInfo(80, 75).textClass).toContain("emerald");

    // KKM Dinamis = 80 -> Merah (<80), Kuning (80..84.99), Hijau (>=85)
    expect(getKkmAverageColorInfo(79.5, 80).tier).toBe("below");
    expect(getKkmAverageColorInfo(80, 80).tier).toBe("borderline");
    expect(getKkmAverageColorInfo(84.99, 80).tier).toBe("borderline");
    expect(getKkmAverageColorInfo(85, 80).tier).toBe("above");
  });

  it("deduplicateSubjectsForKkm merges duplicate subject variants into 1 unique mapel row", () => {
    const subjects = [
      { id: "1", namaMapel: "Matematika", guruPengampu: "Budi", kelasDiampu: "X RPL 1, X RPL 2" },
      { id: "2", namaMapel: "matematika ", guruPengampu: "Siti", kelasDiampu: "XI RPL 1, X RPL 2" },
      { id: "3", namaMapel: "Fisika", guruPengampu: "Andi", kelasDiampu: "X RPL 1" },
    ];
    const curriculum = [
      { id: "c0", mapel: DEFAULT_KKM_KEY, kkm: 78 },
      { id: "c1", mapel: "Matematika", kkm: 82, capaianKompetensi: "Menguasai aljabar" },
    ];

    const rows = deduplicateSubjectsForKkm(subjects, curriculum, 78);
    expect(rows).toHaveLength(2);

    const fisika = rows.find((r) => r.namaMapel === "Fisika");
    expect(fisika?.kkm).toBe(78);
    expect(fisika?.isCustomKkm).toBe(false);
    expect(fisika?.jumlahAlokasi).toBe(1);

    const mtk = rows.find((r) => r.namaMapel === "Matematika");
    expect(mtk?.kkm).toBe(82);
    expect(mtk?.isCustomKkm).toBe(true);
    expect(mtk?.jumlahAlokasi).toBe(2);
    expect(mtk?.guruList).toEqual(["Budi", "Siti"]);
    expect(mtk?.kelasList).toEqual(["X RPL 1", "X RPL 2", "XI RPL 1"]);
    expect(mtk?.capaianKompetensi).toBe("Menguasai aljabar");
  });

  it("canStudentPrintErapor & getStudentEraporGateInfo only allow printing when Diterbitkan", () => {
    expect(canStudentPrintErapor("Draf")).toBe(false);
    expect(canStudentPrintErapor("Disahkan")).toBe(false);
    expect(canStudentPrintErapor(null)).toBe(false);
    expect(canStudentPrintErapor("Diterbitkan")).toBe(true);

    expect(getStudentEraporGateInfo("Draf").canPrint).toBe(false);
    expect(getStudentEraporGateInfo("Draf").badgeLabel).toBe("Belum Terbit");
    expect(getStudentEraporGateInfo("Disahkan").canPrint).toBe(false);
    expect(getStudentEraporGateInfo("Disahkan").badgeLabel).toBe("Disahkan");
    expect(getStudentEraporGateInfo("Diterbitkan").canPrint).toBe(true);
    expect(getStudentEraporGateInfo("Diterbitkan").badgeLabel).toBe("Diterbitkan");
  });

  it("enforces E-Rapor RBAC accurately across all 11 SIMESA roles", () => {
    // SUPERADMIN & ADMIN: full access to all classes
    for (const role of ["SUPERADMIN", "ADMIN"]) {
      const access = computeEraporAccessFromRoles([role]);
      expect(access.canAccessManagement).toBe(true);
      expect(access.canEditAndPublish).toBe(true);
      expect(access.scope).toBe("all");
      expect(canAccessEraporClass(access, "X-A")).toBe(true);
      expect(canAccessEraporClass(access, "XI-B")).toBe(true);
    }

    // KEPALA_SEKOLAH: read-only monitoring & print for all classes
    const kepsek = computeEraporAccessFromRoles(["KEPALA_SEKOLAH"]);
    expect(kepsek.canAccessManagement).toBe(true);
    expect(kepsek.canEditAndPublish).toBe(false);
    expect(kepsek.scope).toBe("all");
    expect(canAccessEraporClass(kepsek, "X-A")).toBe(true);

    // STAF_PERPUS & STAF_SARPRAS: NO E-Rapor access
    for (const role of ["STAF_PERPUS", "STAF_SARPRAS"]) {
      const access = computeEraporAccessFromRoles([role]);
      expect(access.canAccessManagement).toBe(false);
      expect(access.canEditAndPublish).toBe(false);
      expect(access.scope).toBe("none");
      expect(canAccessEraporClass(access, "X-A")).toBe(false);
    }

    // Pure GURU, GURU_BK, GURU_PIKET, PEMBINA_EKSKUL without Wali Kelas: NO E-Rapor access
    for (const role of ["GURU", "GURU_BK", "GURU_PIKET", "PEMBINA_EKSKUL"]) {
      const access = computeEraporAccessFromRoles([role], []);
      expect(access.canAccessManagement).toBe(false);
      expect(access.canEditAndPublish).toBe(false);
      expect(access.scope).toBe("none");
      expect(canAccessEraporClass(access, "X-A")).toBe(false);
    }

    // Guru with additional WALI_KELAS role or homeroom assignment: ONLY their homeroom class
    const wali = computeEraporAccessFromRoles(["GURU", "WALI_KELAS"], ["X-B"]);
    expect(wali.canAccessManagement).toBe(true);
    expect(wali.canEditAndPublish).toBe(true);
    expect(wali.scope).toBe("homeroom");
    expect(wali.allowedClasses).toEqual(["X-B"]);
    expect(canAccessEraporClass(wali, "X-B")).toBe(true);
    expect(canAccessEraporClass(wali, "X-A")).toBe(false);

    // SISWA: self-only (no management access)
    const siswa = computeEraporAccessFromRoles(["SISWA"]);
    expect(siswa.canAccessManagement).toBe(false);
    expect(siswa.canEditAndPublish).toBe(false);
    expect(siswa.scope).toBe("self");
    expect(canAccessEraporClass(siswa, "X-A")).toBe(false);
  });

  it("hasValidMapelScore rejects empty JSON details '{}' and non-subject rows", () => {
    expect(hasValidMapelScore({ mapel: null, details: null, nilai: 90 })).toBe(false);
    expect(hasValidMapelScore({ mapel: "Umum", details: null, nilai: 90 })).toBe(false);
    expect(hasValidMapelScore({ mapel: "Matematika", details: "{}", nilai: 0 })).toBe(false);
    expect(hasValidMapelScore({ mapel: "Matematika", details: '{"Tugas":""}', nilai: 0 })).toBe(false);
    expect(hasValidMapelScore({ mapel: "Matematika", details: '{"Tugas":85,"UTS":88}', nilai: 86.5 })).toBe(true);
    expect(hasValidMapelScore({ mapel: "Matematika", details: null, nilai: 80 })).toBe(true);
  });

  it("computeKetuntasanStatus marks partial subject scores as Belum Lengkap instead of Semua Tuntas", () => {
    expect(computeKetuntasanStatus(0, 4, 0)).toBe("Belum Lengkap");
    expect(computeKetuntasanStatus(1, 4, 0)).toBe("Belum Lengkap");
    expect(computeKetuntasanStatus(3, 4, 0)).toBe("Belum Lengkap");
    expect(computeKetuntasanStatus(1, 4, 1)).toBe("Perlu Perbaikan");
    expect(computeKetuntasanStatus(4, 4, 1)).toBe("Perlu Perbaikan");
    expect(computeKetuntasanStatus(4, 4, 0)).toBe("Semua Tuntas");
  });

  it("supports single-ekskul legacy storage and multi-ekskul round-trip serialization", () => {
    // 0 item
    const empty = serializeEkskulList([{ nama: " ", nilai: "", keterangan: "" }]);
    expect(empty.ekskulNama).toBeNull();
    expect(empty.ekskulNilai).toBeNull();
    expect(empty.ekskulKeterangan).toBeNull();
    expect(parseEkskulList(empty)).toEqual([]);

    // 1 item -> tersimpan sebagai teks biasa (kompatibel penuh dengan format lama)
    const single = serializeEkskulList([
      {
        nama: " Pramuka Dirgantara ",
        nilai: "Sangat Baik",
        keterangan: " Aktif baris-berbaris ",
      },
    ]);
    expect(single.ekskulNama).toBe("Pramuka Dirgantara");
    expect(single.ekskulNilai).toBe("Sangat Baik");
    expect(single.ekskulKeterangan).toBe("Aktif baris-berbaris");
    expect(parseEkskulList(single)).toEqual([
      {
        nama: "Pramuka Dirgantara",
        nilai: "Sangat Baik",
        keterangan: "Aktif baris-berbaris",
      },
    ]);

    // 2+ item -> tersimpan multi-ekskul JSON + ringkasan nama
    const multi = serializeEkskulList([
      { nama: "Pramuka", nilai: "Sangat Baik", keterangan: "Aktif upacara" },
      { nama: "   ", nilai: "", keterangan: "" },
      { nama: "Paskibra", nilai: "Baik", keterangan: "Disiplin latihan" },
      { nama: "Futsal", nilai: "Sangat Baik", keterangan: "Juara turnamen" },
    ]);
    expect(multi.ekskulNama).toBe("Pramuka, Paskibra, Futsal");
    expect(multi.ekskulKeterangan?.startsWith(MULTI_EKSKUL_PREFIX)).toBe(true);
    expect(parseEkskulList(multi)).toEqual([
      { nama: "Pramuka", nilai: "Sangat Baik", keterangan: "Aktif upacara" },
      { nama: "Paskibra", nilai: "Baik", keterangan: "Disiplin latihan" },
      { nama: "Futsal", nilai: "Sangat Baik", keterangan: "Juara turnamen" },
    ]);

    // getReportEkskulList fallback & priority
    expect(
      getReportEkskulList({
        ekskul: { nama: "PMR", nilai: "Baik", keterangan: "Siaga UKS" },
      })
    ).toEqual([{ nama: "PMR", nilai: "Baik", keterangan: "Siaga UKS" }]);

    expect(
      getReportEkskulList({
        ekskulList: [
          { nama: "Pramuka", nilai: "Sangat Baik", keterangan: "Aktif" },
          { nama: "Robotika", nilai: "Baik", keterangan: "Kreatif" },
        ],
        ekskul: { nama: "Pramuka", nilai: "Sangat Baik", keterangan: "Aktif" },
      })
    ).toHaveLength(2);
  });

  it("canTransitionEraporStatus blocks publishing directly from Draf without Disahkan first", () => {
    expect(canTransitionEraporStatus("Draf", "Diterbitkan").allowed).toBe(false);
    expect(canTransitionEraporStatus(null, "Diterbitkan").allowed).toBe(false);
    expect(canTransitionEraporStatus("Draf", "Disahkan").allowed).toBe(true);
    expect(canTransitionEraporStatus("Draf", "Draf").allowed).toBe(true);
    expect(canTransitionEraporStatus("Disahkan", "Diterbitkan").allowed).toBe(true);
    expect(canTransitionEraporStatus("Disahkan", "Draf").allowed).toBe(true);
    expect(canTransitionEraporStatus("Diterbitkan", "Disahkan").allowed).toBe(true);
    expect(canTransitionEraporStatus("Diterbitkan", "Draf").allowed).toBe(true);
  });

  it("validates, parses, and applies configurable Predicate Thresholds (A, B, C, D) dynamically", () => {
    // Validasi urutan ketat minA > minB > minC >= 1
    expect(validatePredicateThresholds({ minA: 85, minB: 78, minC: 70 }).valid).toBe(true);
    expect(validatePredicateThresholds({ minA: 80, minB: 80, minC: 70 }).valid).toBe(false);
    expect(validatePredicateThresholds({ minA: 90, minB: 75, minC: 75 }).valid).toBe(false);
    expect(validatePredicateThresholds({ minA: 101, minB: 80, minC: 70 }).valid).toBe(false);
    expect(validatePredicateThresholds({ minA: 90, minB: 80, minC: 0 }).valid).toBe(false);

    // Parsing fallback aman
    expect(parsePredicateThresholds(null)).toEqual(DEFAULT_PREDICATE_THRESHOLDS);
    expect(parsePredicateThresholds("invalid-json")).toEqual(DEFAULT_PREDICATE_THRESHOLDS);
    expect(parsePredicateThresholds(JSON.stringify({ minA: 85, minB: 78, minC: 70 }))).toEqual({
      minA: 85,
      minB: 78,
      minC: 70,
    });
    expect(parsePredicateThresholds(JSON.stringify({ minA: 70, minB: 80, minC: 90 }))).toEqual(
      DEFAULT_PREDICATE_THRESHOLDS
    );

    // Evaluasi batas dinamis (misal A >= 85, B >= 78, C >= 70, KKM = 70)
    const custom = { minA: 85, minB: 78, minC: 70 };
    expect(evaluatePredicateTier(86, 70, custom).predikat).toBe("A");
    expect(evaluatePredicateTier(84.99, 70, custom).predikat).toBe("B");
    expect(evaluatePredicateTier(78, 70, custom).predikat).toBe("B");
    expect(evaluatePredicateTier(77.99, 70, custom).predikat).toBe("C");
    expect(evaluatePredicateTier(70, 70, custom).predikat).toBe("C");
    expect(evaluatePredicateTier(69.99, 70, custom).predikat).toBe("D");

    // KKM mapel (80) lebih tinggi dari minC (70) -> nilai 76 harus tetap D / Belum Tuntas!
    const kkmOverridesC = getPredikatAndDeskripsi(76, "Avionika", 80, null, custom);
    expect(kkmOverridesC.predikat).toBe("D");
    expect(kkmOverridesC.statusKetuntasan).toBe("Belum Tuntas");

    // Nilai 86 dengan custom threshold A >= 85 -> A / Tuntas
    const customA = getPredikatAndDeskripsi(86, "Avionika", 80, null, custom);
    expect(customA.predikat).toBe("A");
    expect(customA.statusKetuntasan).toBe("Tuntas");

    // Baris __PREDIKAT__ tidak boleh bocor ke deduplicateSubjectsForKkm
    const deduped = deduplicateSubjectsForKkm(
      [{ id: "1", namaMapel: "Matematika", guruPengampu: "Budi", kelasDiampu: "X-A" }],
      [
        { id: "p0", mapel: PREDICATE_CONFIG_KEY, kkm: 75, capaianKompetensi: JSON.stringify(custom) },
        { id: "c0", mapel: DEFAULT_KKM_KEY, kkm: 75 },
      ],
      75
    );
    expect(deduped).toHaveLength(1);
    expect(deduped[0].namaMapel).toBe("Matematika");
  });
});
