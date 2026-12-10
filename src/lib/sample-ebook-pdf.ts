/**
 * Generator PDF %PDF-1.4 murni TypeScript (tanpa dependensi DOM) untuk menghasilkan
 * modul bacaan contoh internal resmi SMK Penerbangan Dirgantara yang dapat dibaca
 * langsung di dalam In-App Protected Canvas PDF Reader.
 */

function escapePdfText(input: string): string {
  return String(input || "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface SampleModulePdfInput {
  kodeBuku: string;
  judul: string;
  penulis: string;
  penerbit: string;
  tahunTerbit: number;
  kategori: string;
  deskripsi: string;
  chapters: Array<{ heading: string; paragraphs: string[] }>;
}

/**
 * Membangun buffer PDF multi-halaman ukuran A4 (595 x 842 pt) yang sah dan ringan.
 */
export function buildSampleSchoolModulePdf(input: SampleModulePdfInput): Buffer {
  const pageStreams: string[] = [];

  // Halaman 1: Sampul & Identitas Modul Resmi Sekolah
  {
    const cmds: string[] = [];
    // Header navy bar
    cmds.push("0.04 0.14 0.30 rg 0 700 595 142 re f");
    // Accent emerald stripe
    cmds.push("0.02 0.47 0.34 rg 0 692 595 8 re f");
    // Footer bar
    cmds.push("0.94 0.96 0.98 rg 0 0 595 62 re f");
    cmds.push("0.80 0.85 0.90 RG 0.8 w 48 62 m 547 62 l S");

    // School header text
    cmds.push("1 1 1 rg");
    cmds.push("BT /F2 11 Tf 48 798 Td (PERPUSTAKAAN DIGITAL SIMESA) Tj ET");
    cmds.push("BT /F1 10 Tf 48 778 Td (SMK PENERBANGAN DIRGANTARA - MODUL PEMBELAJARAN INTERNAL) Tj ET");
    cmds.push(
      `BT /F2 9 Tf 48 746 Td (KODE PUSTAKA: ${escapePdfText(input.kodeBuku)}   |   KATEGORI: ${escapePdfText(input.kategori.toUpperCase())}) Tj ET`
    );

    // Title block
    cmds.push("0.06 0.09 0.16 rg");
    const titleLines = wrapLines(input.judul, 34);
    let y = 620;
    for (const line of titleLines) {
      cmds.push(`BT /F2 22 Tf 48 ${y} Td (${escapePdfText(line)}) Tj ET`);
      y -= 30;
    }

    y -= 10;
    cmds.push("0.20 0.27 0.36 rg");
    cmds.push(
      `BT /F1 12 Tf 48 ${y} Td (Penulis: ${escapePdfText(input.penulis)}) Tj ET`
    );
    y -= 20;
    cmds.push(
      `BT /F1 11 Tf 48 ${y} Td (Penerbit: ${escapePdfText(input.penerbit)} (${input.tahunTerbit})) Tj ET`
    );

    // Divider
    y -= 24;
    cmds.push("0.02 0.47 0.34 RG 1.5 w 48 " + y + " m 240 " + y + " l S");

    // Ringkasan Materi Box
    y -= 34;
    cmds.push("0.06 0.09 0.16 rg");
    cmds.push(`BT /F2 12 Tf 48 ${y} Td (Ringkasan Materi) Tj ET`);
    y -= 22;
    cmds.push("0.22 0.28 0.35 rg");
    for (const line of wrapLines(input.deskripsi, 76)) {
      cmds.push(`BT /F1 11 Tf 48 ${y} Td (${escapePdfText(line)}) Tj ET`);
      y -= 18;
    }

    // Notice Box
    y -= 24;
    cmds.push("0.93 0.99 0.96 rg 48 " + (y - 72) + " 499 84 re f");
    cmds.push("0.02 0.47 0.34 RG 1 w 48 " + (y - 72) + " 499 84 re S");
    cmds.push("0.02 0.35 0.25 rg");
    cmds.push(
      `BT /F2 10 Tf 64 ${y - 12} Td (HAK AKSES INTERNAL PERPUSTAKAAN DIGITAL SEKOLAH) Tj ET`
    );
    cmds.push(
      `BT /F1 9.5 Tf 64 ${y - 30} Td (Dokumen ini merupakan koleksi bacaan internal SMK Penerbangan Dirgantara.) Tj ET`
    );
    cmds.push(
      `BT /F1 9.5 Tf 64 ${y - 46} Td (Akses baca hanya diperuntukkan bagi siswa, guru, dan staf aktif selama terdaftar.) Tj ET`
    );
    cmds.push(
      `BT /F1 9.5 Tf 64 ${y - 62} Td (Dilarang menggandakan atau menyebarluaskan dokumen ini tanpa izin sekolah.) Tj ET`
    );

    // Footer text
    cmds.push("0.35 0.42 0.50 rg");
    cmds.push(
      `BT /F1 9 Tf 48 30 Td (SIMESA - Perpustakaan Digital SMK Penerbangan Dirgantara) Tj ET`
    );
    cmds.push("BT /F2 9 Tf 500 30 Td (Halaman 1) Tj ET");

    pageStreams.push(cmds.join("\n"));
  }

  // Halaman Konten Bab (1 bab per halaman)
  input.chapters.forEach((chapter, idx) => {
    const pageNum = idx + 2;
    const cmds: string[] = [];

    // Top running header
    cmds.push("0.95 0.97 0.99 rg 0 794 595 48 re f");
    cmds.push("0.82 0.87 0.92 RG 0.8 w 48 794 m 547 794 l S");
    cmds.push("0.28 0.34 0.42 rg");
    cmds.push(
      `BT /F2 9 Tf 48 814 Td (${escapePdfText(input.kodeBuku)} - ${escapePdfText(input.judul.slice(0, 58))}) Tj ET`
    );

    // Chapter heading
    let y = 752;
    cmds.push("0.02 0.38 0.28 rg");
    cmds.push(
      `BT /F2 10 Tf 48 ${y} Td (BAGIAN ${idx + 1} DARI ${input.chapters.length}) Tj ET`
    );
    y -= 24;
    cmds.push("0.06 0.09 0.16 rg");
    for (const hLine of wrapLines(chapter.heading, 48)) {
      cmds.push(`BT /F2 16 Tf 48 ${y} Td (${escapePdfText(hLine)}) Tj ET`);
      y -= 22;
    }
    y -= 6;
    cmds.push("0.02 0.47 0.34 RG 1.2 w 48 " + y + " m 547 " + y + " l S");
    y -= 28;

    // Paragraphs
    cmds.push("0.15 0.20 0.27 rg");
    for (const paragraph of chapter.paragraphs) {
      const wrapped = wrapLines(paragraph, 78);
      for (const line of wrapped) {
        if (y < 92) break;
        cmds.push(`BT /F1 11 Tf 48 ${y} Td (${escapePdfText(line)}) Tj ET`);
        y -= 18;
      }
      y -= 12;
    }

    // Footer
    cmds.push("0.82 0.87 0.92 RG 0.8 w 48 56 m 547 56 l S");
    cmds.push("0.35 0.42 0.50 rg");
    cmds.push(
      `BT /F1 9 Tf 48 34 Td (Koleksi Internal SMK Penerbangan Dirgantara - Hanya untuk Dibaca di Aplikasi) Tj ET`
    );
    cmds.push(`BT /F2 9 Tf 495 34 Td (Halaman ${pageNum}) Tj ET`);

    pageStreams.push(cmds.join("\n"));
  });

  // Assemble PDF objects:
  // 1: Catalog, 2: Pages, 3: Font Helvetica, 4: Font Helvetica-Bold
  // For each page i: (5 + i*2) = Page object, (6 + i*2) = Content stream
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let i = 0; i < pageStreams.length; i++) {
    pageObjNums.push(5 + i * 2);
  }

  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageObjNums.length} >>\nendobj\n`
  );
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
  );
  objects.push(
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n"
  );

  for (let i = 0; i < pageStreams.length; i++) {
    const pageNum = 5 + i * 2;
    const contentNum = 6 + i * 2;
    const stream = pageStreams[i];
    const streamLen = Buffer.byteLength(stream, "latin1");
    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentNum} 0 obj\n<< /Length ${streamLen} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}
