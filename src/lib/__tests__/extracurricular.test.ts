import { describe, it, expect } from "vitest";
import {
  scoreToEkskulPredicate,
  getDefaultEkskulDescription,
  canAdvisorManageExtracurricular,
  mergeModuleAndLegacyEkskul,
  MAX_ACTIVE_EKSKUL_PER_STUDENT,
} from "../extracurricular";

describe("Modul Ekstrakurikuler Pure Helpers Unit Tests", () => {
  it("mengonversi nilai angka ke predikat ekskul mengikuti batas predikat sekolah", () => {
    // Skala default: A >= 90, B >= 80, C >= 75
    expect(scoreToEkskulPredicate(95)).toBe("Sangat Baik");
    expect(scoreToEkskulPredicate(90)).toBe("Sangat Baik");
    expect(scoreToEkskulPredicate(85)).toBe("Baik");
    expect(scoreToEkskulPredicate(78)).toBe("Cukup");
    expect(scoreToEkskulPredicate(70)).toBe("Kurang");

    // Skala kustom sekolah: A >= 85, B >= 78, C >= 70
    const custom = { minA: 85, minB: 78, minC: 70 };
    expect(scoreToEkskulPredicate(85, custom)).toBe("Sangat Baik");
    expect(scoreToEkskulPredicate(84.5, custom)).toBe("Baik");
    expect(scoreToEkskulPredicate(75, custom)).toBe("Cukup");
    expect(scoreToEkskulPredicate(65, custom)).toBe("Kurang");
  });

  it("menghasilkan saran deskripsi capaian yang sesuai predikat dan nama ekskul", () => {
    const descSB = getDefaultEkskulDescription("Sangat Baik", "Aeromodelling");
    expect(descSB).toContain("Aeromodelling");
    expect(descSB).toContain("Sangat aktif");

    const descB = getDefaultEkskulDescription("Baik", "Pramuka");
    expect(descB).toContain("Pramuka");
    expect(descB).toContain("Aktif");

    const descC = getDefaultEkskulDescription("Cukup", "Paskibra");
    expect(descC).toContain("Paskibra");
    expect(descC).toContain("Cukup aktif");

    const descK = getDefaultEkskulDescription("Kurang", "Futsal");
    expect(descK).toContain("Futsal");
    expect(descK).toContain("Perlu bimbingan");
  });

  it("memvalidasi kepemilikan ekskul oleh Pembina melalui pembinaUserId maupun nama ekskul pada metadata role", () => {
    const pramuka = { nama: "Pramuka", pembinaUserId: "user-ahmad" };
    const aeromodelling = { nama: "Aeromodelling", pembinaUserId: "user-budi" };

    // Cocok lewat pembinaUserId
    expect(canAdvisorManageExtracurricular(pramuka, "user-ahmad", [])).toBe(true);
    // Tidak cocok jika user lain tanpa metadata cocok
    expect(canAdvisorManageExtracurricular(pramuka, "user-budi", ["Aeromodelling"])).toBe(false);
    // Cocok lewat metadata role case-insensitive
    expect(
      canAdvisorManageExtracurricular(aeromodelling, "user-lain", [" aeromodelling "])
    ).toBe(true);
  });

  it("menggabungkan nilai ekskul otomatis modul dengan catatan legacy tanpa duplikasi dan memprioritaskan nilai modul", () => {
    const merged = mergeModuleAndLegacyEkskul(
      [
        { nama: "Pramuka", nilai: "Sangat Baik", keterangan: "Dari Pembina Pramuka" },
        { nama: "Aeromodelling", nilai: "Baik", keterangan: "Dari Pembina Aeromodelling" },
      ],
      [
        { nama: "pramuka ", nilai: "Cukup", keterangan: "Catatan lama Wali Kelas" },
        { nama: "Robotika", nilai: "Baik", keterangan: "Catatan lama terpisah" },
      ]
    );

    expect(merged).toHaveLength(3);
    expect(merged[0]).toEqual({
      nama: "Pramuka",
      nilai: "Sangat Baik",
      keterangan: "Dari Pembina Pramuka",
    });
    expect(merged[1].nama).toBe("Aeromodelling");
    expect(merged[2].nama).toBe("Robotika");
  });

  it("mengizinkan siswa mendaftar lebih dari 1 ekstrakurikuler per semester", () => {
    expect(MAX_ACTIVE_EKSKUL_PER_STUDENT).toBeGreaterThan(1);
  });
});
