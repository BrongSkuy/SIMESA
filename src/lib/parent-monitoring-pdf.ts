"use client";

import type { ParentMonitoringReport } from "@/lib/parent-monitoring";
import { formatPhoneDisplay } from "@/lib/whatsapp";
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
      .replace(/^_+|_+$/g, "") || "siswa"
  );
}

/**
 * Mengunduh Ringkasan Laporan Pantauan Orang Tua dalam format PDF A4
 * lengkap dengan kop resmi 2 logo SMK Penerbangan Dirghantara.
 */
export async function downloadParentMonitoringPdf(
  report: ParentMonitoringReport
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
  const centerX = pageWidth / 2;

  const [logoYayasan, logoSekolah] = await Promise.all([
    loadImageAsDataUrl(SCHOOL_IDENTITY.logoYayasanPath),
    loadImageAsDataUrl(SCHOOL_IDENTITY.logoPath),
  ]);

  // 1. Kop Surat Resmi 2 Logo
  const kopTop = 10;
  const logoSize = 20;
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

  doc.setFontSize(12);
  doc.text(SCHOOL_IDENTITY.namaSekolah, centerX, kopTop + 9, {
    align: "center",
  });

  doc.setFontSize(9.5);
  doc.text(
    `NSS: ${SCHOOL_IDENTITY.nss}   NPSN: ${SCHOOL_IDENTITY.npsn}`,
    centerX,
    kopTop + 13.5,
    { align: "center" }
  );
  doc.text(`"${SCHOOL_IDENTITY.akreditasi}"`, centerX, kopTop + 17.5, {
    align: "center",
  });

  doc.setFont("times", "normal");
  doc.setFontSize(8.5);
  doc.text(SCHOOL_IDENTITY.alamat, centerX, kopTop + 21.5, { align: "center" });
  doc.text(
    `Email. ${SCHOOL_IDENTITY.email}   Telp. ${SCHOOL_IDENTITY.teleponFax}`,
    centerX,
    kopTop + 25.2,
    { align: "center" }
  );

  const ruleY = kopTop + 28;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.9);
  doc.line(marginX, ruleY, pageWidth - marginX, ruleY);
  doc.setLineWidth(0.3);
  doc.line(marginX, ruleY + 1.2, pageWidth - marginX, ruleY + 1.2);

  // 2. Judul Laporan
  let cursorY = ruleY + 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("RINGKASAN PANTAUAN KEHADIRAN DAN BELAJAR SISWA", centerX, cursorY, {
    align: "center",
  });
  cursorY += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Periode ${report.periode}`, centerX, cursorY, { align: "center" });
  cursorY += 6;

  // 3. Identitas Siswa & Orang Tua
  autoTable(doc, {
    startY: cursorY,
    theme: "plain",
    margin: { left: marginX, right: marginX },
    styles: { fontSize: 8.5, cellPadding: 1.5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 34 },
      1: { cellWidth: 58 },
      2: { fontStyle: "bold", cellWidth: 34 },
      3: { cellWidth: 56 },
    },
    body: [
      [
        "Nama Siswa",
        `: ${report.student.namaLengkap}`,
        "Nama Orang Tua",
        `: ${report.student.namaOrtu || "Belum terdaftar"}`,
      ],
      [
        "NIS",
        `: ${report.student.nis}`,
        "WhatsApp Ortu",
        `: ${report.student.noWaOrtu ? formatPhoneDisplay(report.student.noWaOrtu) : "Belum terdaftar"}`,
      ],
      [
        "Kelas",
        `: ${report.student.kelas}`,
        "Wali Kelas",
        `: ${report.waliKelas.nama}`,
      ],
      [
        "Tanggal Cetak",
        `: ${formatLetterDateIndonesia(report.tanggalHariIni)}`,
        "Status Tata Tertib",
        `: ${report.kedisiplinan.statusSanksi} (${report.kedisiplinan.totalPoinAktif} Poin)`,
      ],
    ],
  });

  const getLastY = () =>
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY || cursorY + 24;

  // 4. Ringkasan Kehadiran
  cursorY = getLastY() + 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("A. Ringkasan Kehadiran Semester", marginX, cursorY);

  autoTable(doc, {
    startY: cursorY + 2,
    margin: { left: marginX, right: marginX },
    head: [
      [
        "Status Hari Ini",
        "Persentase Hadir",
        "Hadir",
        "Izin",
        "Sakit",
        "Alfa",
        "Total Sesi",
      ],
    ],
    body: [
      [
        report.kehadiran.statusHariIni,
        report.kehadiran.totalSesi > 0
          ? `${report.kehadiran.persentaseSemester}%`
          : "-",
        String(report.kehadiran.totalHadir),
        String(report.kehadiran.totalIzin),
        String(report.kehadiran.totalSakit),
        String(report.kehadiran.totalAlfa),
        String(report.kehadiran.totalSesi),
      ],
    ],
    headStyles: { fillColor: [30, 58, 138], fontSize: 8.5, halign: "center" },
    bodyStyles: { fontSize: 8.5, halign: "center" },
  });

  // 5. Capaian Nilai Akademik vs KKM
  cursorY = getLastY() + 6;
  if (cursorY > 250) {
    doc.addPage();
    cursorY = 20;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("B. Capaian Nilai Akademik Terhadap KKM", marginX, cursorY);

  const gradeRows =
    report.akademik.daftarNilai.length > 0
      ? report.akademik.daftarNilai.map((g, idx) => [
          String(idx + 1),
          g.namaMapel,
          g.guruPengampu,
          String(g.kkm),
          g.nilaiAkhir !== null ? String(g.nilaiAkhir) : "-",
          g.statusKkm,
        ])
      : [["-", "Belum ada data mata pelajaran terdaftar", "-", "-", "-", "-"]];

  autoTable(doc, {
    startY: cursorY + 2,
    margin: { left: marginX, right: marginX },
    head: [["No", "Mata Pelajaran", "Guru Pengampu", "KKM", "Nilai", "Status"]],
    body: gradeRows,
    headStyles: { fillColor: [30, 58, 138], fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      3: { halign: "center", cellWidth: 16 },
      4: { halign: "center", cellWidth: 18 },
      5: { halign: "center", cellWidth: 34 },
    },
  });

  // 6. Catatan Wali Kelas & Kedisiplinan
  cursorY = getLastY() + 6;
  if (cursorY > 240) {
    doc.addPage();
    cursorY = 20;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("C. Catatan Pembinaan dan Kedisiplinan", marginX, cursorY);

  autoTable(doc, {
    startY: cursorY + 2,
    margin: { left: marginX, right: marginX },
    theme: "grid",
    styles: { fontSize: 8.2, cellPadding: 2.5 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 46 } },
    body: [
      [
        "Rata-rata Nilai",
        report.akademik.rataRataNilai !== null
          ? `${report.akademik.rataRataNilai} (${report.akademik.jumlahTuntasKkm} tuntas, ${report.akademik.jumlahPerluPendampingan} perlu pendampingan)`
          : "Belum tersedia",
      ],
      [
        "Poin Tata Tertib Aktif",
        `${report.kedisiplinan.totalPoinAktif} Poin (${report.kedisiplinan.statusSanksi})`,
      ],
      [
        "Surat Peringatan",
        report.kedisiplinan.suratPeringatan.length > 0
          ? report.kedisiplinan.suratPeringatan
              .map((s) => `SP ${s.tingkatSp} (${s.nomorSurat})`)
              .join(", ")
          : "Tidak ada surat peringatan",
      ],
      [
        "Catatan Wali Kelas",
        report.akademik.catatanWaliKelas || "Belum ada catatan khusus semester ini.",
      ],
    ],
  });

  // 7. Tanda Tangan
  cursorY = getLastY() + 10;
  if (cursorY > 250) {
    doc.addPage();
    cursorY = 20;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const leftSignX = marginX + 25;
  const rightSignX = pageWidth - marginX - 35;

  doc.text("Orang Tua atau Wali Siswa,", leftSignX, cursorY, {
    align: "center",
  });
  doc.text(
    `${SCHOOL_IDENTITY.kota}, ${formatLetterDateIndonesia(report.tanggalHariIni)}`,
    rightSignX,
    cursorY - 4,
    { align: "center" }
  );
  doc.text("Wali Kelas,", rightSignX, cursorY, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.text(
    report.student.namaOrtu || "(..........................................)",
    leftSignX,
    cursorY + 20,
    { align: "center" }
  );
  doc.text(report.waliKelas.nama, rightSignX, cursorY + 20, {
    align: "center",
  });

  const fileName = `Pantauan_Orang_Tua_${sanitizeFileSegment(report.student.nis)}_${sanitizeFileSegment(report.student.namaLengkap)}.pdf`;
  doc.save(fileName);
}
