import { describe, it, expect } from "vitest";
import {
  resolveDocumentCreatorRole,
  getDocumentRoleTitle,
  resolveCreatorSignerBlock,
  resolveHeavySanctionSigners,
} from "@/lib/document-signer";
import { SCHOOL_IDENTITY } from "@/lib/school-letterhead";

describe("Role-Aware Printable Document Signer (document-signer)", () => {
  it("memilih role penandatangan yang tepat untuk pengguna multi-role", () => {
    // Guru + Wali Kelas + Guru BK -> prioritas Guru BK untuk dokumen BK/Kesiswaan
    expect(
      resolveDocumentCreatorRole("GURU", ["GURU", "WALI_KELAS", "GURU_BK"], "dispensation")
    ).toBe("GURU_BK");

    // Guru + Wali Kelas + Guru Piket -> prioritas Guru Piket untuk dispensasi, Wali Kelas untuk kunjungan rumah
    expect(
      resolveDocumentCreatorRole("GURU", ["GURU", "WALI_KELAS", "GURU_PIKET"], "dispensation")
    ).toBe("GURU_PIKET");
    expect(
      resolveDocumentCreatorRole("GURU", ["GURU", "WALI_KELAS", "GURU_PIKET"], "home_visit")
    ).toBe("WALI_KELAS");

    // Manajemen selalu mempertahankan perannya
    expect(resolveDocumentCreatorRole("ADMIN", ["ADMIN"], "dispensation")).toBe("ADMIN");
    expect(resolveDocumentCreatorRole("SUPERADMIN", ["SUPERADMIN"], "warning_letter")).toBe("SUPERADMIN");
    expect(resolveDocumentCreatorRole("KEPALA_SEKOLAH", ["KEPALA_SEKOLAH"], "warning_letter")).toBe("KEPALA_SEKOLAH");
  });

  it("mengembalikan gelar jabatan Indonesia yang tepat per role", () => {
    expect(getDocumentRoleTitle("GURU_BK", "dispensation")).toBe("Guru Bimbingan Konseling (BK)");
    expect(getDocumentRoleTitle("GURU_PIKET", "dispensation")).toBe("Guru Piket");
    expect(getDocumentRoleTitle("WALI_KELAS", "home_visit")).toBe("Wali Kelas");
    expect(getDocumentRoleTitle("ADMIN", "warning_letter")).toBe("Administrator Sekolah");
    expect(getDocumentRoleTitle("SUPERADMIN", "statement_letter")).toBe("Administrator Sekolah");
    expect(getDocumentRoleTitle("KEPALA_SEKOLAH", "warning_letter")).toBe("Kepala Sekolah");
    expect(getDocumentRoleTitle("GURU", "dispensation")).toBe("Guru Mata Pelajaran");
  });

  it("menyesuaikan blok penandatangan Surat Dispensasi, Kunjungan Rumah, SP 1/2, dan Pernyataan sesuai pembuat", () => {
    // Guru BK membuat Kunjungan Rumah -> menampilkan Guru BK + nama Guru BK, bukan Wali Kelas
    const bkHomeVisit = resolveCreatorSignerBlock({
      creatorName: "Dra. Endang Lestari, S.Psi.",
      creatorRole: "GURU_BK",
      waliKelasNama: "Budi Santoso, S.Pd.",
      context: "home_visit",
    });
    expect(bkHomeVisit.jabatan).toBe("Guru Bimbingan Konseling (BK)");
    expect(bkHomeVisit.nama).toBe("Dra. Endang Lestari, S.Psi.");

    // Wali Kelas membuat SP 1 -> menampilkan Wali Kelas + nama Wali Kelas
    const waliSp1 = resolveCreatorSignerBlock({
      creatorName: "Budi Santoso, S.Pd.",
      creatorRole: "WALI_KELAS",
      waliKelasNama: "Budi Santoso, S.Pd.",
      context: "warning_letter",
    });
    expect(waliSp1.jabatan).toBe("Wali Kelas");
    expect(waliSp1.nama).toBe("Budi Santoso, S.Pd.");

    // Admin membuat Surat Pernyataan Pembinaan -> menampilkan Administrator Sekolah + nama Admin
    const adminStmt = resolveCreatorSignerBlock({
      creatorName: "Administrator Sekolah",
      creatorRole: "ADMIN",
      waliKelasNama: "Budi Santoso, S.Pd.",
      context: "statement_letter",
    });
    expect(adminStmt.jabatan).toBe("Administrator Sekolah");
    expect(adminStmt.nama).toBe("Administrator Sekolah");

    // Fallback data arsip lama tanpa role
    const legacySp = resolveCreatorSignerBlock({
      creatorName: "Petugas Lama",
      creatorRole: null,
      waliKelasNama: "Budi Santoso, S.Pd.",
      context: "warning_letter",
    });
    expect(legacySp.jabatan).toBe("Wali Kelas");
    expect(legacySp.nama).toBe("Budi Santoso, S.Pd.");
  });

  it("menyesuaikan blok penandatangan SP 3 dan Pernyataan DO untuk Guru BK vs Kepala Sekolah", () => {
    const bkSp3 = resolveHeavySanctionSigners({
      creatorName: "Dra. Endang Lestari, S.Psi.",
      creatorRole: "GURU_BK",
      context: "warning_letter",
    });
    expect(bkSp3.leftJabatan).toBe("Guru Bimbingan Konseling (BK)");
    expect(bkSp3.leftNama).toBe("Dra. Endang Lestari, S.Psi.");
    expect(bkSp3.kepalaSekolahNama).toBe(SCHOOL_IDENTITY.pejabat.kepalaSekolah.nama);

    const ksDo = resolveHeavySanctionSigners({
      creatorName: "Drs. H. Mulyadi, M.M.",
      creatorRole: "KEPALA_SEKOLAH",
      context: "statement_letter",
    });
    expect(ksDo.leftJabatan).toBe(SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan);
    expect(ksDo.kepalaSekolahNama).toBe("Drs. H. Mulyadi, M.M.");
    expect(ksDo.kepalaSekolahNamaUpper).toBe("DRS. H. MULYADI, M.M.");
  });
});
