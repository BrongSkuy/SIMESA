/**
 * Sumber kebenaran tunggal identitas sekolah, kop surat dinas, dan pejabat resmi
 * SMK Penerbangan Dirghantara (mengikuti 100% berkas template resmi sekolah).
 */

export const SCHOOL_IDENTITY = {
  yayasan: "YAYASAN DIRGANTARA",
  namaSekolah: "SMK PENERBANGAN DIRGHANTARA",
  namaSekolahTitle: "SMK Penerbangan Dirghantara",
  singkatanKode: "SMKPD",
  kodeKlasifikasiSmk: "421.5",
  nss: "402280306003",
  npsn: "20607840",
  akreditasi: "TERAKREDITASI A",
  alamat: "Jln. Seneca No.2 Komplek PPIC, Legok \u2013 Kab. Tangerang",
  kota: "Tangerang",
  email: "smkpdirghantara2005@gmail.com",
  teleponFax: "( 021 ) 5985778",
  logoYayasanPath: "/logo-yayasan.png",
  logoPath: "/logo.png",
  pejabat: {
    kepalaSekolah: {
      nama: "Eva Sulastri, ST.,M.Pd",
      namaUpper: "EVA SULASTRI, ST., M.Pd",
      jabatan: "Kepala Sekolah",
      nip: "-",
    },
    wksKesiswaan: {
      nama: "Muhammad Cholil, S.Pd",
      namaUpper: "MUHAMMAD CHOLIL, S.Pd",
      jabatan: "Wks. Kesiswaan",
    },
  },
} as const;

const BULAN_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

export function escapeLetterHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Memformat string tanggal YYYY-MM-DD (atau Date) ke format surat resmi Indonesia:
 * Contoh: "29 April 2025". Jika kosong mengembalikan string kosong.
 */
export function formatLetterDateIndonesia(
  dateInput?: string | Date | null
): string {
  if (!dateInput) return "";
  if (dateInput instanceof Date) {
    if (Number.isNaN(dateInput.getTime())) return "";
    return `${dateInput.getDate()} ${BULAN_ID[dateInput.getMonth()]} ${dateInput.getFullYear()}`;
  }
  const trimmed = String(dateInput).trim();
  if (!trimmed) return "";

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const monthIdx = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (year && monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${day} ${BULAN_ID[monthIdx]} ${year}`;
    }
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getDate()} ${BULAN_ID[parsed.getMonth()]} ${parsed.getFullYear()}`;
  }
  return trimmed;
}

/**
 * CSS kop surat resmi SMK Penerbangan Dirghantara (identik 100% dengan dokumen Word resmi):
 * - 2 logo resmi kiri (Yayasan Dirgantara) & kanan (SMK Penerbangan Dirghantara)
 * - Seluruh teks Times New Roman center, email biru bergaris bawah (#0000FF)
 * - Garis bawah kop tebal-di-atas tipis-di-bawah (thick-over-thin) penuh selebar kop
 */
export const OFFICIAL_LETTERHEAD_PRINT_CSS = `
  .kop-wrapper {
    margin: 0 -10mm 14px -10mm;
  }
  .kop-container {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    text-align: center;
    font-family: 'Times New Roman', Times, serif;
    color: #000;
  }
  .kop-logo {
    width: 98px;
    height: 98px;
    object-fit: contain;
    flex-shrink: 0;
  }
  .kop-text {
    flex: 1;
    text-align: center;
    line-height: 1.15;
  }
  .kop-text .kop-yayasan {
    font-size: 14pt;
    font-weight: 700;
    margin: 0;
    text-transform: uppercase;
    color: #000;
  }
  .kop-text .kop-sekolah {
    font-size: 14pt;
    font-weight: 700;
    margin: 0;
    text-transform: uppercase;
    color: #000;
  }
  .kop-text .kop-kode {
    font-size: 12pt;
    font-weight: 700;
    margin: 1px 0 0 0;
    color: #000;
  }
  .kop-text .kop-akreditasi {
    font-size: 12pt;
    font-weight: 700;
    margin: 1px 0 0 0;
    color: #000;
  }
  .kop-text .kop-alamat {
    font-size: 10.5pt;
    font-weight: 400;
    margin: 1px 0 0 0;
    color: #000;
  }
  .kop-email {
    color: #0000ff;
    text-decoration: underline;
  }
  .kop-rule {
    margin-top: 6px;
    border-top: 3px solid #000;
    padding-top: 2px;
    border-bottom: 1px solid #000;
  }
`;

/**
 * HTML kop surat resmi SMK Penerbangan Dirghantara untuk cetak iframe A4.
 */
export function buildOfficialLetterheadHtml(): string {
  return `
    <div class="kop-wrapper">
      <div class="kop-container">
        <img src="${SCHOOL_IDENTITY.logoYayasanPath}" alt="Logo ${escapeLetterHtml(SCHOOL_IDENTITY.yayasan)}" class="kop-logo" />
        <div class="kop-text">
          <div class="kop-yayasan">${escapeLetterHtml(SCHOOL_IDENTITY.yayasan)}</div>
          <div class="kop-sekolah">${escapeLetterHtml(SCHOOL_IDENTITY.namaSekolah)}</div>
          <div class="kop-kode">NSS: ${SCHOOL_IDENTITY.nss} &nbsp;NPSN: ${SCHOOL_IDENTITY.npsn}</div>
          <div class="kop-akreditasi">&ldquo; ${SCHOOL_IDENTITY.akreditasi}&rdquo;</div>
          <div class="kop-alamat">${escapeLetterHtml(SCHOOL_IDENTITY.alamat)}</div>
          <div class="kop-alamat">Email. <span class="kop-email">${SCHOOL_IDENTITY.email}</span> &nbsp;Telp./Fax. ${SCHOOL_IDENTITY.teleponFax}</div>
        </div>
        <img src="${SCHOOL_IDENTITY.logoPath}" alt="Logo ${escapeLetterHtml(SCHOOL_IDENTITY.namaSekolahTitle)}" class="kop-logo" />
      </div>
      <div class="kop-rule"></div>
    </div>
  `;
}

/**
 * Membuka dialog cetak A4 terisolasi dalam iframe tersembunyi
 * agar hasil cetak 100% presisi tanpa header/footer browser.
 */
export function printIsolatedHtmlDocument(htmlContent: string): void {
  const printFrame = document.createElement("iframe");
  printFrame.style.position = "fixed";
  printFrame.style.right = "0";
  printFrame.style.bottom = "0";
  printFrame.style.width = "0";
  printFrame.style.height = "0";
  printFrame.style.border = "none";
  document.body.appendChild(printFrame);

  const frameDoc = printFrame.contentWindow?.document;
  if (!frameDoc) {
    if (document.body.contains(printFrame)) {
      document.body.removeChild(printFrame);
    }
    return;
  }

  frameDoc.open();
  frameDoc.write(htmlContent);
  frameDoc.close();

  setTimeout(() => {
    printFrame.contentWindow?.focus();
    printFrame.contentWindow?.print();

    setTimeout(() => {
      if (document.body.contains(printFrame)) {
        document.body.removeChild(printFrame);
      }
    }, 1200);
  }, 350);
}
