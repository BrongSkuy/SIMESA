import { describe, expect, it } from "vitest";
import {
  buildLmsGradesExportConfig,
  buildStudentSubjectCards,
  buildTeacherSubjectCards,
  computeStudentScopedKpiStats,
  computeTeacherScopedKpiStats,
  evaluateSubmissionDeadline,
  formatFileSize,
  isoToWibDateAndTime,
  normalizeWibDeadline,
  parseWibInputToIso,
  parseYouTubeEmbedUrl,
  sanitizeExcelCell,
  sanitizeUserStorageSegment,
  validateSafeExternalUrl,
  type LmsAssignmentDto,
  type LmsMaterialDto,
} from "@/lib/lms";
import {
  assertSafeRelativePathname,
  getMimeTypeForFileName,
  isInlinePreviewableMime,
  MAX_LMS_UPLOAD_BYTES,
  readPrivateFile,
  sanitizeFileName,
  validateLmsUpload,
} from "@/lib/file-storage";
import {
  assertLmsFileOwnership,
  resolvePrivateStorageProviderServer,
  resolveValidLmsPeriode,
} from "@/lib/lms-server";
import { canAccessNavHref, computeModuleAccess } from "@/lib/rbac";

function makeMockFile(
  bytes: Uint8Array,
  name: string,
  type: string
): File {
  const arr = new Uint8Array(bytes.byteLength);
  arr.set(bytes);
  return new File([arr], name, { type });
}

describe("Fitur 10 LMS — Validasi Unggahan Multi-Format & Keamanan Berkas", () => {
  it("membersihkan nama file bertitik ganda agar lolos assertSafeRelativePathname", () => {
    const cleaned = sanitizeFileName("Tugas..Final...1.pdf");
    expect(cleaned).not.toContain("..");
    expect(cleaned).toBe("Tugas.Final.1.pdf");
    expect(() =>
      assertSafeRelativePathname(`lms/user123/12345-${cleaned}`)
    ).not.toThrow();
  });

  it("menerima dokumen PDF, DOCX (ZIP), DOC (OLE2), JPG, dan PNG yang sah", async () => {
    const pdfFile = makeMockFile(
      new TextEncoder().encode("%PDF-1.7\n1 0 obj\n"),
      "Modul..Aerodinamika.pdf",
      "application/pdf"
    );
    const pdfRes = await validateLmsUpload(pdfFile);
    expect(pdfRes.contentType).toBe("application/pdf");
    expect(pdfRes.sanitizedName).toBe("Modul.Aerodinamika.pdf");

    const docxFile = makeMockFile(
      new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
      "Laporan_Praktik.docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    const docxRes = await validateLmsUpload(docxFile);
    expect(docxRes.extension).toBe(".docx");

    const docFile = makeMockFile(
      new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]),
      "Ringkasan.doc",
      "application/msword"
    );
    const docRes = await validateLmsUpload(docFile);
    expect(docRes.extension).toBe(".doc");

    const jpgFile = makeMockFile(
      new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
      "Foto_Tugas.jpg",
      "image/jpeg"
    );
    const jpgRes = await validateLmsUpload(jpgFile);
    expect(jpgRes.contentType).toBe("image/jpeg");

    const pngFile = makeMockFile(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      "Diagram.png",
      "image/png"
    );
    const pngRes = await validateLmsUpload(pngFile);
    expect(pngRes.contentType).toBe("image/png");
  });

  it("menolak file berformat berbahaya (.svg, .html, .exe), ukuran > 4 MB, dan magic bytes palsu", async () => {
    const svgFile = makeMockFile(
      new TextEncoder().encode("<svg onload=alert(1)></svg>"),
      "gambar.svg",
      "image/svg+xml"
    );
    await expect(validateLmsUpload(svgFile)).rejects.toThrow(
      /Format berkas tidak didukung/
    );

    const htmlAsPdf = makeMockFile(
      new TextEncoder().encode("<html><script>alert(1)</script></html>"),
      "palsu.pdf",
      "application/pdf"
    );
    await expect(validateLmsUpload(htmlAsPdf)).rejects.toThrow(
      /Isi berkas tidak valid/
    );

    const oversized = makeMockFile(
      new Uint8Array(MAX_LMS_UPLOAD_BYTES + 1),
      "terlalu-besar.pdf",
      "application/pdf"
    );
    await expect(validateLmsUpload(oversized)).rejects.toThrow(/maksimal 4 MB/);
  });

  it("mengatur MIME dan kebijakan inline preview hanya untuk PDF, JPG, dan PNG", () => {
    expect(getMimeTypeForFileName("materi.docx")).toContain("wordprocessingml");
    expect(isInlinePreviewableMime(getMimeTypeForFileName("materi.docx"))).toBe(
      false
    );
    expect(isInlinePreviewableMime(getMimeTypeForFileName("slide.pptx"))).toBe(
      false
    );
    expect(isInlinePreviewableMime(getMimeTypeForFileName("modul.pdf"))).toBe(
      true
    );
    expect(isInlinePreviewableMime(getMimeTypeForFileName("foto.png"))).toBe(
      true
    );
  });

  it("membaca berkas sampel LMS read-only dari src/data/lms-samples/ secara aman", async () => {
    const pdf = await readPrivateFile(
      "lms/samples/modul-matematika-trigonometri-xii.pdf"
    );
    expect(pdf).not.toBeNull();
    expect(pdf?.contentType).toBe("application/pdf");
    expect((pdf?.contentLength || 0) > 100).toBe(true);

    const png = await readPrivateFile(
      "lms/samples/foto-catatan-jawaban-siswa.png"
    );
    expect(png).not.toBeNull();
    expect(png?.contentType).toBe("image/png");
    expect((png?.contentLength || 0) > 100).toBe(true);

    await expect(
      readPrivateFile("lms/samples/../package.json")
    ).rejects.toThrow(/Jalur berkas tidak valid/);
  });

  it("mencegah File Reference Hijacking (IDOR) saat mengikat fileUrl ke record", () => {
    const segA = sanitizeUserStorageSegment("user-siswa-A");
    const urlMilikA = `/api/lms/files/lms/${segA}/1700000000-abcd1234-tugas.pdf`;

    // Pemilik sah boleh mengikat berkasnya sendiri
    expect(
      assertLmsFileOwnership({
        userId: "user-siswa-A",
        fileUrl: urlMilikA,
      })
    ).toEqual({ ok: true, pathname: `lms/${segA}/1700000000-abcd1234-tugas.pdf` });

    // Siswa B mencoba menempelkan URL berkas milik Siswa A -> DITOLAK
    const hijack = assertLmsFileOwnership({
      userId: "user-siswa-B",
      fileUrl: urlMilikA,
    });
    expect(hijack.ok).toBe(false);

    // URL internal lintas modul (misal /api/library/files/...) -> DITOLAK
    const crossModule = assertLmsFileOwnership({
      userId: "user-siswa-A",
      fileUrl: "/api/library/files/library/buku-rahasia.pdf",
    });
    expect(crossModule.ok).toBe(false);

    // URL lama milik record sendiri yang tidak diubah tetap diperbolehkan
    const unchanged = assertLmsFileOwnership({
      userId: "user-guru-lain",
      fileUrl: urlMilikA,
      existingAllowedUrl: urlMilikA,
    });
    expect(unchanged.ok).toBe(true);
  });

  it("menentukan storageProvider secara otoritatif dan menolak nilai periode filter 'all'", () => {
    expect(resolvePrivateStorageProviderServer("EXTERNAL")).toBe("LOCAL");
    expect(resolvePrivateStorageProviderServer("BLOB_PRIVATE")).toBe(
      "BLOB_PRIVATE"
    );
    expect(resolvePrivateStorageProviderServer("LOCAL")).toBe("LOCAL");

    expect(resolveValidLmsPeriode("all", "2025/2026-Genap")).toBe(
      "2025/2026-Genap"
    );
    expect(resolveValidLmsPeriode("ALL", "2025/2026-Genap")).toBe(
      "2025/2026-Genap"
    );
    expect(resolveValidLmsPeriode("", "2025/2026-Genap")).toBe(
      "2025/2026-Genap"
    );
    expect(resolveValidLmsPeriode("2025/2026-Ganjil", "2025/2026-Genap")).toBe(
      "2025/2026-Ganjil"
    );
  });
});

describe("Fitur 10 LMS — Sanitasi URL YouTube, Tautan Eksternal & Tenggat WIB", () => {
  it("mem-parsing tautan YouTube sah ke youtube-nocookie.com dan menolak host lain", () => {
    expect(
      parseYouTubeEmbedUrl("https://www.youtube.com/watch?v=Gg0TXNXgz-w")
    ).toEqual({
      videoId: "Gg0TXNXgz-w",
      embedUrl: "https://www.youtube-nocookie.com/embed/Gg0TXNXgz-w",
      watchUrl: "https://www.youtube.com/watch?v=Gg0TXNXgz-w",
    });

    expect(parseYouTubeEmbedUrl("https://youtu.be/Gg0TXNXgz-w?t=30")?.videoId).toBe(
      "Gg0TXNXgz-w"
    );
    expect(
      parseYouTubeEmbedUrl("https://www.youtube.com/shorts/Gg0TXNXgz-w")?.videoId
    ).toBe("Gg0TXNXgz-w");

    expect(parseYouTubeEmbedUrl("https://evil.com/watch?v=Gg0TXNXgz-w")).toBeNull();
    expect(parseYouTubeEmbedUrl("javascript:alert(1)")).toBeNull();
  });

  it("memvalidasi tautan eksternal hanya untuk protokol http/https", () => {
    expect(validateSafeExternalUrl("https://ejaan.kemdikbud.go.id/")).toBe(
      "https://ejaan.kemdikbud.go.id/"
    );
    expect(validateSafeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(validateSafeExternalUrl("data:text/html,<h1>x</h1>")).toBeNull();
  });

  it("mengonversi dan mengevaluasi tenggat waktu WIB secara deterministik", () => {
    const isoWib = parseWibInputToIso("2026-12-20", "23:59");
    expect(isoWib).toBe("2026-12-20T23:59:00+07:00");
    expect(parseWibInputToIso("2026-02-30", "10:00")).toBeNull();
    expect(isoToWibDateAndTime("2026-12-20T23:59:00+07:00")).toEqual({
      date: "2026-12-20",
      time: "23:59",
    });
    expect(normalizeWibDeadline("2026-12-20T23:59")).toBe(
      "2026-12-20T23:59:00+07:00"
    );

    const deadlineMs = Date.parse("2026-12-20T23:59:00+07:00");

    // 1 menit sebelum tenggat -> bisa kumpul & tidak terlambat
    const before = evaluateSubmissionDeadline({
      batasWaktu: "2026-12-20T23:59:00+07:00",
      izinkanTerlambat: false,
      status: "Aktif",
      nowMs: deadlineMs - 60_000,
    });
    expect(before.canSubmit).toBe(true);
    expect(before.isLate).toBe(false);

    // 1 menit setelah tenggat, terlambat tidak diizinkan -> ditolak
    const afterStrict = evaluateSubmissionDeadline({
      batasWaktu: "2026-12-20T23:59:00+07:00",
      izinkanTerlambat: false,
      status: "Aktif",
      nowMs: deadlineMs + 60_000,
    });
    expect(afterStrict.isPastDeadline).toBe(true);
    expect(afterStrict.canSubmit).toBe(false);

    // 1 menit setelah tenggat, terlambat diizinkan -> diterima sebagai terlambat
    const afterLateAllowed = evaluateSubmissionDeadline({
      batasWaktu: "2026-12-20T23:59:00+07:00",
      izinkanTerlambat: true,
      status: "Aktif",
      nowMs: deadlineMs + 60_000,
    });
    expect(afterLateAllowed.isPastDeadline).toBe(true);
    expect(afterLateAllowed.canSubmit).toBe(true);
    expect(afterLateAllowed.isLate).toBe(true);

    // Status Ditutup -> selalu ditolak meski belum melewati tenggat
    const closed = evaluateSubmissionDeadline({
      batasWaktu: "2026-12-20T23:59:00+07:00",
      izinkanTerlambat: true,
      status: "Ditutup",
      nowMs: deadlineMs - 60_000,
    });
    expect(closed.canSubmit).toBe(false);
  });
});

describe("Fitur 10 LMS — Sanitasi Excel, RBAC & Utilitas Format", () => {
  it("menetralkan potensi Excel Formula Injection pada teks pengguna", () => {
    expect(sanitizeExcelCell("=SUM(A1:A10)")).toBe("'=SUM(A1:A10)");
    expect(sanitizeExcelCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(sanitizeExcelCell("-1+1")).toBe("'-1+1");
    expect(sanitizeExcelCell("@danger")).toBe("'@danger");
    expect(sanitizeExcelCell("Jawaban rapi dan lengkap")).toBe(
      "Jawaban rapi dan lengkap"
    );
  });

  it("menyusun konfigurasi ekspor Excel tema navy beserta ringkasan nilai", () => {
    const cfg = buildLmsGradesExportConfig({
      assignment: {
        judul: "Tugas Navigasi 1",
        kelas: "X-A",
        mapel: "Matematika",
        periode: "2025/2026-Genap",
        teacherName: "Budi Santoso, S.Pd.",
        batasWaktu: "2026-12-20T23:59:00+07:00",
        skorMaksimal: 100,
      },
      rows: [
        {
          studentId: "s1",
          nis: "2024001",
          namaLengkap: "Andi Prasetyo",
          kelasSaatIni: "X-A",
          isTransferredClass: false,
          statusSiswa: "aktif",
          submission: {
            id: "sub1",
            assignmentId: "a1",
            studentId: "s1",
            catatanSiswa: "Selesai",
            fileUrl: null,
            fileName: null,
            fileSize: null,
            storageProvider: null,
            tautanJawaban: null,
            submittedAt: "2026-12-19T10:00:00+07:00",
            isLate: false,
            nilai: 90,
            umpanBalik: "=Bagus",
            status: "Dinilai",
            gradedBy: "Budi Santoso, S.Pd.",
            gradedAt: "2026-12-19T12:00:00+07:00",
            updatedAt: "2026-12-19T12:00:00+07:00",
          },
        },
        {
          studentId: "s2",
          nis: "2024002",
          namaLengkap: "Dewi Lestari",
          kelasSaatIni: "X-B",
          isTransferredClass: true,
          statusSiswa: "aktif",
          submission: null,
        },
      ],
    });

    expect(cfg.theme).toBe("navy");
    expect(cfg.rows).toHaveLength(2);
    expect(cfg.rows[0].UmpanBalik).toBe("'=Bagus");
    expect(cfg.rows[1].Kelas).toBe("X-B (Pindah Kelas)");
    expect(cfg.summaryRow?.Nilai).toBe(90);
    expect(formatFileSize(1536)).toBe("1.5 KB");
  });

  it("menerapkan matriks RBAC LMS dengan benar termasuk mengecualikan STAF_PERPUS & STAF_SARPRAS", () => {
    const admin = computeModuleAccess(["ADMIN"]);
    expect(admin.canViewLms).toBe(true);
    expect(admin.canManageLms).toBe(true);
    expect(canAccessNavHref("/admin/lms", admin)).toBe(true);

    const kepsek = computeModuleAccess(["KEPALA_SEKOLAH"]);
    expect(kepsek.canViewLms).toBe(true);
    expect(kepsek.canManageLms).toBe(false);
    expect(canAccessNavHref("/admin/lms", kepsek)).toBe(true);

    const guru = computeModuleAccess(["GURU"]);
    expect(guru.canViewLms).toBe(true);
    expect(guru.canManageLms).toBe(true);
    expect(canAccessNavHref("/guru/lms", guru)).toBe(true);

    const siswa = computeModuleAccess(["SISWA"]);
    expect(siswa.canViewLms).toBe(true);
    expect(siswa.canManageLms).toBe(false);
    expect(siswa.canSubmitLms).toBe(true);
    expect(canAccessNavHref("/siswa/lms", siswa)).toBe(true);

    const perpus = computeModuleAccess(["STAF_PERPUS"]);
    expect(perpus.canViewLms).toBe(false);
    expect(perpus.canManageLms).toBe(false);
    expect(canAccessNavHref("/admin/lms", perpus)).toBe(false);

    const sarpras = computeModuleAccess(["STAF_SARPRAS"]);
    expect(sarpras.canViewLms).toBe(false);
    expect(canAccessNavHref("/admin/lms", sarpras)).toBe(false);
  });

  it("membangun kartu progres per mata pelajaran Guru (Opsi A) dan KPI terfokus dengan akurat", () => {
    const scope = [
      { kelas: "X-A", mapel: "Matematika", teacherId: "t1", teacherName: "Budi Santoso" },
      { kelas: "XI-A", mapel: "Matematika", teacherId: "t1", teacherName: "Budi Santoso" },
      { kelas: "X-A", mapel: "Fisika", teacherId: "t1", teacherName: "Budi Santoso" },
    ];
    const mockMaterials: LmsMaterialDto[] = [
      {
        id: "m1",
        judul: "Modul Vektor",
        deskripsi: null,
        mapel: "Matematika",
        kelas: "X-A",
        periode: "2025/2026-Genap",
        teacherId: "t1",
        teacherName: "Budi Santoso",
        createdByUserId: "u1",
        tipeMateri: "Dokumen",
        kontenTeks: null,
        fileUrl: null,
        fileName: null,
        fileSize: null,
        storageProvider: null,
        videoUrl: null,
        isPublished: true,
        createdAt: "2026-04-01T01:00:00.000Z",
        updatedAt: "2026-04-02T01:00:00.000Z",
      },
    ];
    const mockAssignments: LmsAssignmentDto[] = [
      {
        id: "a1",
        judul: "Latihan Vektor",
        instruksi: "Kerjakan nomor 1-5",
        mapel: "Matematika",
        kelas: "X-A",
        periode: "2025/2026-Genap",
        teacherId: "t1",
        teacherName: "Budi Santoso",
        createdByUserId: "u1",
        batasWaktu: "2026-05-01T16:59:00.000Z",
        izinkanTerlambat: false,
        skorMaksimal: 100,
        lampiranUrl: null,
        lampiranNama: null,
        lampiranSize: null,
        lampiranStorageProvider: null,
        status: "Aktif",
        createdAt: "2026-04-03T01:00:00.000Z",
        updatedAt: "2026-04-04T01:00:00.000Z",
        totalSiswaKelas: 10,
        submittedCount: 6,
        gradedCount: 4,
        lateCount: 1,
      },
    ];

    const cards = buildTeacherSubjectCards({
      teachingScope: scope,
      materials: mockMaterials,
      assignments: mockAssignments,
    });

    expect(cards.map((c) => c.mapel)).toEqual(["Fisika", "Matematika"]);

    const fisika = cards[0];
    expect(fisika.classes).toEqual(["X-A"]);
    expect(fisika.totalMateri).toBe(0);
    expect(fisika.totalTugas).toBe(0);
    expect(fisika.tingkatPengumpulanPersen).toBe(0);

    const mtk = cards[1];
    expect(mtk.classes).toEqual(["X-A", "XI-A"]);
    expect(mtk.totalMateri).toBe(1);
    expect(mtk.tugasAktif).toBe(1);
    expect(mtk.menungguDinilai).toBe(2);
    expect(mtk.tingkatPengumpulanPersen).toBe(60);
    expect(mtk.lastUpdatedAt).toBe("2026-04-04T01:00:00.000Z");

    const scopedStats = computeTeacherScopedKpiStats(mockMaterials, mockAssignments);
    expect(scopedStats.totalMateri).toBe(1);
    expect(scopedStats.menungguDinilai).toBe(2);
    expect(scopedStats.tingkatPengumpulanPersen).toBe(60);
  });

  it("membangun kartu progres per mata pelajaran Siswa termasuk rata-rata nilai dan pengampu", () => {
    const mockMaterials: LmsMaterialDto[] = [
      {
        id: "m1",
        judul: "Teks Eksposisi",
        deskripsi: null,
        mapel: "Bahasa Indonesia",
        kelas: "X-A",
        periode: "2025/2026-Genap",
        teacherId: "t2",
        teacherName: "Siti Rahayu",
        createdByUserId: "u2",
        tipeMateri: "Teks",
        kontenTeks: "Materi",
        fileUrl: null,
        fileName: null,
        fileSize: null,
        storageProvider: null,
        videoUrl: null,
        isPublished: true,
        createdAt: "2026-04-01T01:00:00.000Z",
        updatedAt: "2026-04-01T02:00:00.000Z",
      },
    ];
    const mockAssignments: LmsAssignmentDto[] = [
      {
        id: "a1",
        judul: "Analisis Teks",
        instruksi: "Analisis struktur teks",
        mapel: "Bahasa Indonesia",
        kelas: "X-A",
        periode: "2025/2026-Genap",
        teacherId: "t2",
        teacherName: "Siti Rahayu",
        createdByUserId: "u2",
        batasWaktu: "2026-05-01T16:59:00.000Z",
        izinkanTerlambat: false,
        skorMaksimal: 100,
        lampiranUrl: null,
        lampiranNama: null,
        lampiranSize: null,
        lampiranStorageProvider: null,
        status: "Aktif",
        createdAt: "2026-04-02T01:00:00.000Z",
        updatedAt: "2026-04-02T01:00:00.000Z",
        mySubmission: {
          id: "s1",
          assignmentId: "a1",
          studentId: "stu1",
          catatanSiswa: "Sudah",
          fileUrl: null,
          fileName: null,
          fileSize: null,
          storageProvider: null,
          tautanJawaban: null,
          submittedAt: "2026-04-03T01:00:00.000Z",
          isLate: false,
          nilai: 88,
          umpanBalik: "Baik",
          status: "Dinilai",
          gradedBy: "u2",
          gradedAt: "2026-04-04T01:00:00.000Z",
          updatedAt: "2026-04-04T01:00:00.000Z",
        },
      },
      {
        id: "a2",
        judul: "Menulis Paragraf",
        instruksi: "Tulis 3 paragraf",
        mapel: "Bahasa Indonesia",
        kelas: "X-A",
        periode: "2025/2026-Genap",
        teacherId: "t2",
        teacherName: "Siti Rahayu",
        createdByUserId: "u2",
        batasWaktu: "2026-05-10T16:59:00.000Z",
        izinkanTerlambat: false,
        skorMaksimal: 100,
        lampiranUrl: null,
        lampiranNama: null,
        lampiranSize: null,
        lampiranStorageProvider: null,
        status: "Aktif",
        createdAt: "2026-04-05T01:00:00.000Z",
        updatedAt: "2026-04-05T01:00:00.000Z",
        mySubmission: null,
      },
    ];

    const cards = buildStudentSubjectCards({
      subjects: ["Bahasa Indonesia", "Matematika"],
      subjectTeachers: {
        "Bahasa Indonesia": "Siti Rahayu, M.Pd.",
        Matematika: "Budi Santoso, S.Pd.",
      },
      materials: mockMaterials,
      assignments: mockAssignments,
      studentClass: "X-A",
    });

    expect(cards.map((c) => c.mapel)).toEqual(["Bahasa Indonesia", "Matematika"]);
    expect(cards[0].teacherName).toBe("Siti Rahayu, M.Pd.");
    expect(cards[0].totalMateri).toBe(1);
    expect(cards[0].tugasBelumDikumpulkan).toBe(1);
    expect(cards[0].tugasTerkumpul).toBe(1);
    expect(cards[0].rataRataNilai).toBe(88);

    expect(cards[1].teacherName).toBe("Budi Santoso, S.Pd.");
    expect(cards[1].totalMateri).toBe(0);
    expect(cards[1].rataRataNilai).toBeNull();

    const scopedStudentStats = computeStudentScopedKpiStats(
      mockMaterials,
      mockAssignments,
      "X-A"
    );
    expect(scopedStudentStats.tugasBelumDikumpulkan).toBe(1);
    expect(scopedStudentStats.rataRataNilai).toBe(88);
  });
});
