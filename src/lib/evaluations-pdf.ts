"use client";

import {
  MIN_ANONYMITY_RESPONDENTS,
  formatEvaluationDateRange,
  type EvaluationAspect,
  type EvaluationReportPayload,
  type TeacherEvaluationReportItem,
} from "@/lib/evaluations";
import {
  SCHOOL_IDENTITY,
  formatLetterDateIndonesia,
} from "@/lib/school-letterhead";

async function loadImageAsDataUrl(src: string): Promise<string | null> {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function sanitizeFileSegment(val: string): string {
  return (
    (val || "")
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "laporan"
  );
}

async function drawOfficialLetterhead(
  doc: InstanceType<typeof import("jspdf").jsPDF>,
  marginX: number
): Promise<number> {
  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;
  const kopTop = 10;
  const logoSize = 20;

  const [logoYayasan, logoSekolah] = await Promise.all([
    loadImageAsDataUrl(SCHOOL_IDENTITY.logoYayasanPath),
    loadImageAsDataUrl(SCHOOL_IDENTITY.logoPath),
  ]);

  if (logoYayasan) {
    try {
      doc.addImage(logoYayasan, "PNG", marginX, kopTop, logoSize, logoSize);
    } catch {
      // abaikan jika gagal memuat logo
    }
  }
  if (logoSekolah) {
    try {
      doc.addImage(
        logoSekolah,
        "PNG",
        pageWidth - marginX - logoSize,
        kopTop,
        logoSize,
        logoSize
      );
    } catch {
      // abaikan jika gagal memuat logo
    }
  }

  doc.setTextColor(0, 0, 0);
  doc.setFont("times", "bold");
  doc.setFontSize(11);
  doc.text(SCHOOL_IDENTITY.yayasan, centerX, kopTop + 4, { align: "center" });

  doc.setFontSize(12.5);
  doc.text(SCHOOL_IDENTITY.namaSekolah, centerX, kopTop + 9.5, {
    align: "center",
  });

  doc.setFontSize(9.5);
  doc.text(
    `NSS: ${SCHOOL_IDENTITY.nss}   NPSN: ${SCHOOL_IDENTITY.npsn}`,
    centerX,
    kopTop + 14,
    { align: "center" }
  );

  doc.text(`"${SCHOOL_IDENTITY.akreditasi}"`, centerX, kopTop + 18, {
    align: "center",
  });

  doc.setFont("times", "normal");
  doc.setFontSize(8.5);
  doc.text(SCHOOL_IDENTITY.alamat, centerX, kopTop + 22, { align: "center" });
  doc.text(
    `Email: ${SCHOOL_IDENTITY.email}   Telepon: ${SCHOOL_IDENTITY.teleponFax}`,
    centerX,
    kopTop + 25.5,
    { align: "center" }
  );

  const ruleY = kopTop + 28.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.9);
  doc.line(marginX, ruleY, pageWidth - marginX, ruleY);
  doc.setLineWidth(0.3);
  doc.line(marginX, ruleY + 1.2, pageWidth - marginX, ruleY + 1.2);

  return ruleY + 7;
}

/**
 * Mengunduh Laporan Rekapitulasi Evaluasi Pengajaran Guru (Admin dan Kepala Sekolah)
 * dalam format PDF A4 lengkap dengan kop resmi 2 logo SMK Penerbangan Dirghantara.
 */
export async function downloadSchoolEvaluationPdf(
  report: EvaluationReportPayload
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  let y = await drawOfficialLetterhead(doc, marginX);

  const periodTitle = report.selectedPeriod
    ? `${report.selectedPeriod.namaPeriode} (${report.selectedPeriod.periodeAkademik})`
    : "Belum Ada Periode Evaluasi";
  const periodRange = report.selectedPeriod
    ? formatEvaluationDateRange(
        report.selectedPeriod.tanggalMulai,
        report.selectedPeriod.tanggalSelesai
      )
    : "-";

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(12, 18, 41);
  doc.text(
    "LAPORAN REKAPITULASI EVALUASI PENGAJARAN GURU",
    pageWidth / 2,
    y,
    { align: "center" }
  );
  y += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(periodTitle, pageWidth / 2, y, { align: "center" });
  y += 4.5;
  doc.text(`Jadwal Pengisian: ${periodRange}`, pageWidth / 2, y, {
    align: "center",
  });
  y += 7;

  // Ringkasan KPI Sekolah
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [["Indikator Evaluasi Sekolah", "Capaian"]],
    body: [
      [
        "Rata-Rata Skor Pengajaran Sekolah",
        report.kpi.rataRataSekolah !== null
          ? `${report.kpi.rataRataSekolah.toFixed(2)} dari 5.00 (${report.kpi.predikatSekolah || "-"})`
          : "Belum Memenuhi Ambang Minimal Responden",
      ],
      [
        "Total Respons Anonim Masuk",
        `${report.kpi.totalRespons} dari ${report.kpi.totalTarget} target (${report.kpi.tingkatPartisipasi}%)`,
      ],
      [
        "Guru Memenuhi Ambang Privasi",
        `${report.kpi.guruTerbuka} dari ${report.kpi.totalGuruAktif} guru aktif (minimal ${MIN_ANONYMITY_RESPONDENTS} responden)`,
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [18, 25, 56], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 75 },
    },
  });

  const lastY1 =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? y + 28;
  y = lastY1 + 7;

  // Profil 4 Aspek Sekolah
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(12, 18, 41);
  doc.text("1. Rata-Rata Capaian Empat Aspek Pengajaran", marginX, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [["Aspek Pengajaran", "Rata-Rata Skor", "Jumlah Jawaban"]],
    body: report.schoolAspectScores.map((a) => [
      a.aspek,
      a.rataRata !== null ? `${a.rataRata.toFixed(2)} dari 5.00` : "Belum Tersedia",
      String(a.jumlahJawaban),
    ]),
    theme: "striped",
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    columnStyles: {
      1: { halign: "center", cellWidth: 42 },
      2: { halign: "center", cellWidth: 34 },
    },
  });

  const lastY2 =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? y + 32;
  y = lastY2 + 7;

  // Rekapitulasi Per Guru
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(12, 18, 41);
  doc.text("2. Rekapitulasi Evaluasi per Guru", marginX, y);
  y += 3;

  const getAspectText = (
    t: TeacherEvaluationReportItem,
    aspek: EvaluationAspect
  ) => {
    if (t.isAnonymityProtected || !t.aspectScores) return "-";
    const found = t.aspectScores.find((a) => a.aspek === aspek);
    return found?.rataRata !== null && found?.rataRata !== undefined
      ? found.rataRata.toFixed(2)
      : "-";
  };

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [
      [
        "No",
        "Nama Guru",
        "Resp.",
        "Materi",
        "Mengajar",
        "Disiplin",
        "Sikap",
        "Skor Akhir",
        "Predikat",
      ],
    ],
    body: report.teachers.map((t, idx) => [
      String(idx + 1),
      `${t.teacherName}\n${t.mapelList.join(", ") || "Belum ada mapel"}`,
      `${t.totalResponden} dari ${t.targetEvaluasi}`,
      getAspectText(t, "Penguasaan Materi"),
      getAspectText(t, "Cara Mengajar"),
      getAspectText(t, "Kedisiplinan dan Kehadiran"),
      getAspectText(t, "Sikap dan Komunikasi"),
      t.isAnonymityProtected
        ? "Terkunci"
        : t.rataRataSkor !== null
          ? t.rataRataSkor.toFixed(2)
          : "-",
      t.isAnonymityProtected ? "Privasi" : t.predikat || "-",
    ]),
    theme: "grid",
    headStyles: { fillColor: [18, 25, 56], textColor: 255, fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { halign: "center", cellWidth: 8 },
      2: { halign: "center", cellWidth: 18 },
      3: { halign: "center", cellWidth: 14 },
      4: { halign: "center", cellWidth: 16 },
      5: { halign: "center", cellWidth: 14 },
      6: { halign: "center", cellWidth: 13 },
      7: { halign: "center", cellWidth: 18, fontStyle: "bold" },
      8: { halign: "center", cellWidth: 22 },
    },
  });

  const lastY3 =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? y + 40;
  y = lastY3 + 7;

  // Catatan privasi + Tanda Tangan Kepala Sekolah
  if (y > 235) {
    doc.addPage();
    y = 20;
  }

  doc.setFont("helvetica", "italic");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Catatan Privasi: Seluruh skor dan masukan siswa dihimpun secara anonim. Guru dengan kurang dari ${MIN_ANONYMITY_RESPONDENTS} responden dikunci demi menjaga kerahasiaan identitas siswa.`,
    marginX,
    y,
    { maxWidth: pageWidth - marginX * 2 }
  );
  y += 12;

  const signX = pageWidth - marginX - 62;
  const todayStr = formatLetterDateIndonesia(new Date());
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`${SCHOOL_IDENTITY.kota}, ${todayStr}`, signX, y);
  doc.text("Mengetahui,", signX, y + 5);
  doc.text(SCHOOL_IDENTITY.pejabat.kepalaSekolah.jabatan, signX, y + 9.5);
  doc.setFont("helvetica", "bold");
  doc.text(SCHOOL_IDENTITY.pejabat.kepalaSekolah.nama, signX, y + 28);

  const fileSlug = sanitizeFileSegment(
    report.selectedPeriod?.periodeAkademik || "evaluasi"
  );
  doc.save(`Laporan_Evaluasi_Guru_${fileSlug}.pdf`);
}

/**
 * Mengunduh Laporan Evaluasi Diri Guru (Portal Guru) dalam format PDF A4 resmi.
 */
export async function downloadTeacherSelfEvaluationPdf(
  report: EvaluationReportPayload
): Promise<void> {
  const teacher = report.selfTeacher;
  if (!teacher) return;

  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  let y = await drawOfficialLetterhead(doc, marginX);

  const periodTitle = report.selectedPeriod
    ? `${report.selectedPeriod.namaPeriode} (${report.selectedPeriod.periodeAkademik})`
    : "Periode Evaluasi";

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(12, 18, 41);
  doc.text("LAPORAN HASIL EVALUASI DIRI PENGAJARAN GURU", pageWidth / 2, y, {
    align: "center",
  });
  y += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(periodTitle, pageWidth / 2, y, { align: "center" });
  y += 7;

  // Identitas Guru & Ringkasan
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [["Informasi Evaluasi Guru", "Keterangan"]],
    body: [
      ["Nama Guru", teacher.teacherName],
      ["NIP", teacher.teacherNip],
      [
        "Mata Pelajaran Diampu",
        teacher.mapelList.length > 0 ? teacher.mapelList.join(", ") : "-",
      ],
      [
        "Jumlah Responden",
        `${teacher.totalResponden} dari ${teacher.targetEvaluasi} target (${teacher.persentasePartisipasi}%)`,
      ],
      [
        "Rata-Rata Skor Keseluruhan",
        teacher.isAnonymityProtected
          ? `Terkunci (Menunggu minimal ${MIN_ANONYMITY_RESPONDENTS} responden)`
          : teacher.rataRataSkor !== null
            ? `${teacher.rataRataSkor.toFixed(2)} dari 5.00 (${teacher.predikat || "-"})`
            : "-",
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [18, 25, 56], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 62 },
    },
  });

  const lastY1 =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? y + 36;
  y = lastY1 + 7;

  if (!teacher.isAnonymityProtected && teacher.aspectScores) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(12, 18, 41);
    doc.text("1. Ringkasan Skor Empat Aspek Pengajaran", marginX, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [["Aspek Evaluasi", "Rata-Rata Skor", "Jumlah Jawaban"]],
      body: teacher.aspectScores.map((a) => [
        a.aspek,
        a.rataRata !== null ? `${a.rataRata.toFixed(2)} dari 5.00` : "-",
        String(a.jumlahJawaban),
      ]),
      theme: "striped",
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
      columnStyles: {
        1: { halign: "center", cellWidth: 42 },
        2: { halign: "center", cellWidth: 34 },
      },
    });

    const lastY2 =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
        ?.finalY ?? y + 32;
    y = lastY2 + 7;

    if (teacher.segments.length > 0) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(12, 18, 41);
      doc.text("2. Rincian per Mata Pelajaran dan Kelas", marginX, y);
      y += 3;

      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        head: [["Mata Pelajaran", "Kelas", "Responden", "Skor", "Status Privasi"]],
        body: teacher.segments.map((seg) => [
          seg.mapel,
          seg.kelas,
          `${seg.totalResponden} dari ${seg.targetSiswa}`,
          seg.isProtected
            ? "Terkunci"
            : seg.rataRataSkor !== null
              ? seg.rataRataSkor.toFixed(2)
              : "-",
          seg.isProtected
            ? seg.suppressionReason === "PERLINDUNGAN_SELISIH"
              ? "Terkunci (Perlindungan Selisih)"
              : `Terkunci (Kurang dari ${MIN_ANONYMITY_RESPONDENTS} Responden)`
            : "Terbuka",
        ]),
        theme: "grid",
        headStyles: { fillColor: [18, 25, 56], textColor: 255, fontSize: 8.5 },
        bodyStyles: { fontSize: 8, textColor: [15, 23, 42] },
        columnStyles: {
          1: { halign: "center", cellWidth: 20 },
          2: { halign: "center", cellWidth: 26 },
          3: { halign: "center", cellWidth: 22 },
        },
      });

      const lastY3 =
        (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
          ?.finalY ?? y + 32;
      y = lastY3 + 7;
    }

    if (teacher.saranAnonim.length > 0) {
      if (y > 235) {
        doc.addPage();
        y = 20;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(12, 18, 41);
      doc.text("3. Saran dan Masukan Anonim Siswa", marginX, y);
      y += 3;

      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        head: [["No", "Saran dan Masukan Anonim (Urutan Acak)"]],
        body: teacher.saranAnonim.map((text, idx) => [String(idx + 1), text]),
        theme: "striped",
        headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8.5 },
        bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
        columnStyles: {
          0: { halign: "center", cellWidth: 12 },
        },
      });
    }
  } else {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Hasil evaluasi masih dilindungi privasi karena jumlah responden saat ini (${teacher.totalResponden}) belum mencapai batas minimal ${MIN_ANONYMITY_RESPONDENTS} responden.`,
      marginX,
      y,
      { maxWidth: pageWidth - marginX * 2 }
    );
  }

  const nameSlug = sanitizeFileSegment(teacher.teacherName);
  const periodSlug = sanitizeFileSegment(
    report.selectedPeriod?.periodeAkademik || "periode"
  );
  doc.save(`Evaluasi_Diri_${nameSlug}_${periodSlug}.pdf`);
}
