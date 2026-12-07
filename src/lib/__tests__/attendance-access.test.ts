import { describe, it, expect } from "vitest";
import {
  HOMEROOM_ATTENDANCE_LABEL,
  HOMEROOM_ATTENDANCE_MAPEL,
  formatAttendanceMapelLabel,
  canUseHomeroomAttendance,
  buildTeacherAttendanceMapelOptions,
  mergeSubjectsByNameWithClasses,
} from "../attendance-access";

describe("Hak Akses Absen Pagi (Wali Kelas) & Deduplikasi Mapel Multi-Guru", () => {
  it("memformat label Umum menjadi Absen Pagi (Wali Kelas) dan mempertahankan nama mapel kurikulum", () => {
    expect(formatAttendanceMapelLabel("Umum")).toBe(HOMEROOM_ATTENDANCE_LABEL);
    expect(formatAttendanceMapelLabel("")).toBe(HOMEROOM_ATTENDANCE_LABEL);
    expect(formatAttendanceMapelLabel(null)).toBe(HOMEROOM_ATTENDANCE_LABEL);
    expect(formatAttendanceMapelLabel("Matematika")).toBe("Matematika");
  });

  it("mengizinkan Absen Pagi (Wali Kelas) untuk Wali Kelas pada kelas binaannya saja, Guru Piket di semua kelas, dan menolak Guru biasa", () => {
    // Wali Kelas XI-A boleh di XI-A (termasuk case-insensitive), tapi TIDAK boleh di X-A
    expect(
      canUseHomeroomAttendance({
        kelas: "XI-A",
        waliClasses: ["XI-A"],
        isGuruPiket: false,
      })
    ).toBe(true);
    expect(
      canUseHomeroomAttendance({
        kelas: "xi-a",
        waliClasses: ["XI-A"],
        isGuruPiket: false,
      })
    ).toBe(true);
    expect(
      canUseHomeroomAttendance({
        kelas: "X-A",
        waliClasses: ["XI-A"],
        isGuruPiket: false,
      })
    ).toBe(false);

    // Guru Piket boleh di semua kelas
    expect(
      canUseHomeroomAttendance({
        kelas: "XII-B",
        waliClasses: [],
        isGuruPiket: true,
      })
    ).toBe(true);

    // Admin / Superadmin / Kepala Sekolah (read-only) boleh di semua kelas
    expect(
      canUseHomeroomAttendance({
        kelas: "X-B",
        isAdminOrExecutive: true,
      })
    ).toBe(true);

    // Guru mapel biasa tanpa peran Wali Kelas / Piket ditolak
    expect(
      canUseHomeroomAttendance({
        kelas: "X-A",
        waliClasses: [],
        isGuruPiket: false,
        isAdminOrExecutive: false,
      })
    ).toBe(false);
  });

  it("menyusun opsi dropdown Presensi Guru sesuai peran Wali Kelas, Guru Piket, dan Guru Mapel", () => {
    const teacherSubjects = [
      { namaMapel: "IPA", kelas: ["X-A", "X-B"] },
      { namaMapel: "Fisika", kelas: ["X-A"] },
    ];

    // Skenario 1: Wali Kelas XI-A murni (tidak mengajar mapel di XI-A) -> tetap muncul Absen Pagi (Wali Kelas)
    const waliOnlyOptions = buildTeacherAttendanceMapelOptions({
      selectedKelas: "XI-A",
      subjects: teacherSubjects,
      waliClasses: ["XI-A"],
      isGuruPiket: false,
    });
    expect(waliOnlyOptions).toEqual([
      {
        value: HOMEROOM_ATTENDANCE_MAPEL,
        label: HOMEROOM_ATTENDANCE_LABEL,
        sublabel: "Wali Kelas",
      },
    ]);

    // Skenario 2: Wali Kelas X-A sekaligus mengajar IPA & Fisika di X-A -> Absen Pagi di atas + mapel diampu
    const waliAndTeacherOptions = buildTeacherAttendanceMapelOptions({
      selectedKelas: "X-A",
      subjects: teacherSubjects,
      waliClasses: ["X-A"],
      isGuruPiket: false,
    });
    expect(waliAndTeacherOptions.map((o) => o.value)).toEqual([
      "Umum",
      "IPA",
      "Fisika",
    ]);
    expect(waliAndTeacherOptions[0].sublabel).toBe("Wali Kelas");

    // Skenario 3: Guru biasa (bukan Wali Kelas X-A, bukan Piket) -> hanya mapel yang diajar, TANPA Umum
    const regularTeacherOptions = buildTeacherAttendanceMapelOptions({
      selectedKelas: "X-A",
      subjects: teacherSubjects,
      waliClasses: ["XI-A"],
      isGuruPiket: false,
    });
    expect(regularTeacherOptions.map((o) => o.value)).toEqual([
      "IPA",
      "Fisika",
    ]);

    // Skenario 4: Guru Piket pada kelas non-binaan (X-B) -> muncul Absen Pagi bersublabel Guru Piket + mapel diampu
    const piketOptions = buildTeacherAttendanceMapelOptions({
      selectedKelas: "X-B",
      subjects: teacherSubjects,
      waliClasses: ["XI-A"],
      isGuruPiket: true,
    });
    expect(piketOptions).toEqual([
      {
        value: "Umum",
        label: HOMEROOM_ATTENDANCE_LABEL,
        sublabel: "Guru Piket",
      },
      {
        value: "IPA",
        label: "IPA",
        sublabel: "Mata Pelajaran Diampu",
      },
    ]);
  });

  it("menggabungkan kelasDiampu saat satu nama mata pelajaran diajar beberapa guru di kelas berbeda", () => {
    const merged = mergeSubjectsByNameWithClasses([
      { namaMapel: "Matematika", kelasDiampu: "X-A, X-B" },
      { namaMapel: "matematika ", kelasDiampu: "XI-A, XI-B, X-B" },
      { namaMapel: "Bahasa Inggris", kelasDiampu: "X-A" },
      { namaMapel: "Umum", kelasDiampu: "X-A" },
    ]);

    expect(merged).toHaveLength(2);
    const mtk = merged.find((m) => m.namaMapel === "Matematika");
    expect(mtk?.kelasDiampu.split(",").map((k) => k.trim())).toEqual([
      "X-A",
      "X-B",
      "XI-A",
      "XI-B",
    ]);
  });
});
