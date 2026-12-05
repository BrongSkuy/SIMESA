"use client";

import type { StudentReportCardData } from "@/lib/erapor";
import { getReportEkskulList } from "@/lib/erapor-utils";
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
  return val
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Menghasilkan dan langsung mengunduh berkas PDF resmi E-Rapor siswa
 * lengkap dengan kop surat 2 logo, identitas, nilai akademik, ekskul,
 * ketidakhadiran, catatan wali kelas, dan blok tanda tangan.
 */
export async function downloadStudentReportPdf(
  data: StudentReportCardData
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
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const centerX = pageWidth / 2;

  // Muat 2 logo resmi sekolah secara paralel
  const [logoYayasan, logoSekolah] = await Promise.all([
    loadImageAsDataUrl(SCHOOL_IDENTITY.logoYayasanPath),
    loadImageAsDataUrl(SCHOOL_IDENTITY.logoPath),
  ]);

  // 1. KOP SURAT RESMI 2 LOGO
  const kopTop = 10;
  const logoSize = 20;
  if (logoYayasan) {
    try {
      doc.addImage(logoYayasan, "PNG", marginX, kopTop, logoSize, logoSize);
    } catch {
      // Abaikan jika format logo tidak didukung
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
      // Abaikan jika format logo tidak didukung
    }
  }

  doc.setTextColor(0, 0, 0);
  doc.setFont("times", "bold");
  doc.setFontSize(11);
  doc.text(SCHOOL_IDENTITY.yayasan, centerX, kopTop + 4, { align: "center" });

  doc.setFontSize(12);
  doc.text(SCHOOL_IDENTITY.namaSekolah, centerX, kopTop + 9, {
    align: "center",
  });

  doc.setFontSize(9.5);
  doc.text(
    `NSS: ${SCHOOL_IDENTITY.nss}   NPSN: ${data.sekolah.npsn}`,
    centerX,
    kopTop + 13.5,
    { align: "center" }
  );
  doc.text(`"${SCHOOL_IDENTITY.akreditasi}"`, centerX, kopTop + 17.5, {
    align: "center",
  });

  doc.setFont("times", "normal");
  doc.setFontSize(8.5);
  doc.text(data.sekolah.alamat, centerX, kopTop + 21.5, { align: "center" });
  doc.text(
    `Email. ${data.sekolah.email}   Telp./Fax. ${data.sekolah.telepon}`,
    centerX,
    kopTop + 25.2,
    { align: "center" }
  );

  // Garis ganda kop surat (tebal di atas, tipis di bawah)
  const ruleY = kopTop + 28;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.9);
  doc.line(marginX, ruleY, pageWidth - marginX, ruleY);
  doc.setLineWidth(0.3);
  doc.line(marginX, ruleY + 1.2, pageWidth - marginX, ruleY + 1.2);

  // 2. JUDUL LAPORAN
  let cursorY = ruleY + 7;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  const titleText = "LAPORAN HASIL BELAJAR SISWA (E-RAPOR)";
  doc.text(titleText, centerX, cursorY, { align: "center" });
  const titleWidth = doc.getTextWidth(titleText);
  doc.setLineWidth(0.35);
  doc.line(
    centerX - titleWidth / 2,
    cursorY + 1,
    centerX + titleWidth / 2,
    cursorY + 1
  );

  cursorY += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(70, 70, 70);
  doc.text(`Tahun Pelajaran: ${data.periodeDisplay}`, centerX, cursorY, {
    align: "center",
  });

  // 3. IDENTITAS SISWA (2 KOLOM)
  cursorY += 4.5;
  const idBoxHeight = 19;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, cursorY, contentWidth, idBoxHeight, 1.5, 1.5, "FD");

  const leftColX = marginX + 3.5;
  const rightColX = marginX + contentWidth / 2 + 3;
  const labelOffset = 34;

  const drawIdentityRow = (
    x: number,
    y: number,
    label: string,
    value: string,
    boldValue = false
  ) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(80, 80, 80);
    doc.text(label, x, y);
    doc.setFont("helvetica", boldValue ? "bold" : "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(`: ${value}`, x + labelOffset, y);
  };

  drawIdentityRow(leftColX, cursorY + 5.5, "Nama Siswa", data.student.namaLengkap, true);
  drawIdentityRow(leftColX, cursorY + 10.5, "Nomor Induk (NIS)", data.student.nis);
  drawIdentityRow(leftColX, cursorY + 15.5, "Angkatan", data.student.angkatan);

  drawIdentityRow(rightColX, cursorY + 5.5, "Kelas", data.student.kelas, true);
  drawIdentityRow(
    rightColX,
    cursorY + 10.5,
    "Jenis Kelamin",
    data.student.jenisKelamin === "L" ? "Laki-laki (Siswa)" : "Perempuan (Siswi)"
  );
  drawIdentityRow(rightColX, cursorY + 15.5, "Program Keahlian", "Teknologi Penerbangan");

  cursorY += idBoxHeight + 6;

  // 4. BAGIAN A — CAPAIAN KOMPETENSI AKADEMIK
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    "A. CAPAIAN KOMPETENSI AKADEMIK (NILAI RATA-RATA MURNI)",
    marginX,
    cursorY
  );
  cursorY += 2.5;

  const subjectRows =
    data.subjects.length > 0
      ? data.subjects.map((sub, idx) => [
          String(idx + 1),
          `${sub.mapel}\n${sub.guruPengampu || "-"}`,
          String(sub.kkm),
          sub.nilaiAkhir !== null && sub.nilaiAkhir !== undefined
            ? sub.nilaiAkhir.toFixed(2)
            : "-",
          sub.predikat || "-",
          sub.deskripsi || "-",
        ])
      : [["-", "Belum ada mata pelajaran terdaftar untuk semester ini.", "-", "-", "-", "-"]];

  const hasAnyScore = data.subjects.some((s) => s.nilaiAkhir !== null);
  const footRow = [
    {
      content: "Total Nilai dan Rata-rata Rapor:",
      colSpan: 3,
      styles: { halign: "right" as const, fontStyle: "bold" as const },
    },
    {
      content: hasAnyScore ? data.rekapNilai.rataRata.toFixed(2) : "-",
      styles: { halign: "center" as const, fontStyle: "bold" as const },
    },
    {
      content: data.rekapNilai.predikatUmum
        ? data.rekapNilai.predikatUmum.split(" ")[0]
        : "-",
      styles: { halign: "center" as const, fontStyle: "bold" as const },
    },
    {
      content: `Total ${data.rekapNilai.jumlahTuntas} mapel tuntas KKM dari ${data.rekapNilai.jumlahMapel} mata pelajaran.`,
      styles: { halign: "left" as const, fontStyle: "normal" as const, fontSize: 7.5 },
    },
  ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [
      [
        "No",
        "Mata Pelajaran",
        "KKM",
        "Nilai Akhir",
        "Predikat",
        "Deskripsi Capaian Pembelajaran",
      ],
    ],
    body: subjectRows,
    foot: [footRow],
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 7.8,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
      valign: "top",
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      halign: "center",
    },
    footStyles: {
      fillColor: [248, 250, 252],
      textColor: [15, 23, 42],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: "center" },
      1: { cellWidth: 38, halign: "left" },
      2: { cellWidth: 13, halign: "center" },
      3: { cellWidth: 18, halign: "center", fontStyle: "bold" },
      4: { cellWidth: 16, halign: "center", fontStyle: "bold" },
      5: { cellWidth: "auto", halign: "left" },
    },
  });

  const lastTableY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? cursorY + 40;
  cursorY = lastTableY + 6;

  // Pastikan ruang cukup untuk B, C, D, dan TTD
  if (cursorY > pageHeight - 90) {
    doc.addPage();
    cursorY = 16;
  }

  // 5. BAGIAN B (EKSTRAKURIKULER) & C (KETIDAKHADIRAN) BERDAMPINGAN
  const gap = 5;
  const leftWidth = (contentWidth - gap) * 0.58;
  const rightWidth = contentWidth - gap - leftWidth;
  const rightStartX = marginX + leftWidth + gap;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.6);
  doc.setTextColor(15, 23, 42);
  doc.text("B. KEGIATAN EKSTRAKURIKULER", marginX, cursorY);
  doc.text("C. KETIDAKHADIRAN (SEMESTER)", rightStartX, cursorY);
  cursorY += 2.2;

  const ekskulItems = getReportEkskulList(data);
  const ekskulBodyRows =
    ekskulItems.length > 0
      ? ekskulItems.map((item, idx) => [
          String(idx + 1),
          item.nama || "-",
          item.nilai || "-",
          item.keterangan || "-",
        ])
      : [["1", "-", "-", "-"]];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: pageWidth - marginX - leftWidth },
    tableWidth: leftWidth,
    head: [["No", "Kegiatan", "Nilai", "Keterangan"]],
    body: ekskulBodyRows,
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 7.6,
      cellPadding: 2,
      textColor: [30, 41, 59],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { cellWidth: 8, halign: "center" },
      1: { cellWidth: 28, fontStyle: "bold" },
      2: { cellWidth: 20, halign: "center", fontStyle: "bold" },
      3: { cellWidth: "auto" },
    },
  });
  const afterB =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? cursorY + 20;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: rightStartX, right: marginX },
    tableWidth: rightWidth,
    head: [["Keterangan", "Jumlah Hari"]],
    body: [
      ["Sakit (S)", `${data.presensi?.sakit ?? 0} hari`],
      ["Izin (I)", `${data.presensi?.izin ?? 0} hari`],
      ["Tanpa Keterangan / Alfa (A)", `${data.presensi?.alfa ?? 0} hari`],
    ],
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 7.6,
      cellPadding: 1.8,
      textColor: [30, 41, 59],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { cellWidth: "auto" },
      1: { cellWidth: 23, halign: "center" },
    },
  });
  const afterC =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? cursorY + 24;

  cursorY = Math.max(afterB, afterC) + 6;
  if (cursorY > pageHeight - 65) {
    doc.addPage();
    cursorY = 16;
  }

  // 6. BAGIAN D — CATATAN WALI KELAS
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.6);
  doc.setTextColor(15, 23, 42);
  doc.text(
    "D. CATATAN PERKEMBANGAN KARAKTER & KEDISIPLINAN WALI KELAS",
    marginX,
    cursorY
  );
  cursorY += 2.2;

  const catatanText = data.catatanWaliKelas?.trim()
    ? `"${data.catatanWaliKelas.trim()}"`
    : "Belum ada catatan wali kelas.";
  doc.setFont("helvetica", data.catatanWaliKelas?.trim() ? "italic" : "normal");
  doc.setFontSize(8.2);
  const catatanLines = doc.splitTextToSize(catatanText, contentWidth - 6);
  const catatanBoxH = Math.max(12, catatanLines.length * 4.2 + 5);

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.25);
  doc.rect(marginX, cursorY, contentWidth, catatanBoxH);
  doc.setTextColor(
    data.catatanWaliKelas?.trim() ? 30 : 120,
    data.catatanWaliKelas?.trim() ? 41 : 120,
    data.catatanWaliKelas?.trim() ? 59 : 120
  );
  doc.text(catatanLines, marginX + 3, cursorY + 5);
  cursorY += catatanBoxH + 8;

  // Pastikan blok tanda tangan tidak terpotong halaman
  if (cursorY > pageHeight - 46) {
    doc.addPage();
    cursorY = 18;
  }

  // 7. BLOK TANDA TANGAN 3 KOLOM
  const tanggalIndo = formatLetterDateIndonesia(new Date());
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Diberikan di: ${SCHOOL_IDENTITY.kota}, ${tanggalIndo}`,
    pageWidth - marginX,
    cursorY,
    { align: "right" }
  );
  cursorY += 5;

  const colW = contentWidth / 3;
  const c1 = marginX + colW * 0.5;
  const c2 = marginX + colW * 1.5;
  const c3 = marginX + colW * 2.5;

  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text("Mengetahui,", c1, cursorY, { align: "center" });
  doc.text("Wali Kelas,", c2, cursorY, { align: "center" });
  doc.text("Mengetahui,", c3, cursorY, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text("Orang Tua / Wali Murid", c1, cursorY + 4, { align: "center" });
  doc.text(data.student.kelas, c2, cursorY + 4, { align: "center" });
  doc.text("Kepala Sekolah", c3, cursorY + 4, { align: "center" });

  const signY = cursorY + 22;
  // Garis tanda tangan Orang Tua
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.25);
  doc.line(c1 - 18, signY, c1 + 18, signY);

  // Nama & NIP Wali Kelas
  doc.setFont("helvetica", "bold");
  doc.text(data.waliKelas.nama, c2, signY, { align: "center" });
  const waliW = doc.getTextWidth(data.waliKelas.nama);
  doc.line(c2 - waliW / 2, signY + 0.8, c2 + waliW / 2, signY + 0.8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text(`NIP. ${data.waliKelas.nip}`, c2, signY + 4, { align: "center" });

  // Nama & NIP Kepala Sekolah
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(data.kepalaSekolah.nama, c3, signY, { align: "center" });
  const kepsekW = doc.getTextWidth(data.kepalaSekolah.nama);
  doc.line(c3 - kepsekW / 2, signY + 0.8, c3 + kepsekW / 2, signY + 0.8);
  if (data.kepalaSekolah.nip && data.kepalaSekolah.nip !== "-") {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`NIP. ${data.kepalaSekolah.nip}`, c3, signY + 4, {
      align: "center",
    });
  }

  // Footer
  const footerY = pageHeight - 8;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.line(marginX, footerY - 3, pageWidth - marginX, footerY - 3);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text("SIMESA - Laporan Hasil Belajar Siswa", marginX, footerY);
  doc.text(`Status Rapor: ${data.statusRapor}`, centerX, footerY, {
    align: "center",
  });
  doc.text(`Diunduh pada: ${tanggalIndo}`, pageWidth - marginX, footerY, {
    align: "right",
  });

  const safeName = sanitizeFileSegment(data.student.namaLengkap || "Siswa");
  const safeNis = sanitizeFileSegment(data.student.nis || "");
  const fileName = `E-Rapor_${safeName}${safeNis ? `_${safeNis}` : ""}.pdf`;
  doc.save(fileName);
}
