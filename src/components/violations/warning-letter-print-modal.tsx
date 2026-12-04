"use client";

import React, { useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X, ShieldAlert } from "lucide-react";
import {
  parseWarningLetterMetadata,
  toRomanNumeral,
  type WarningLetterMetadata,
} from "@/lib/violations";
import {
  SCHOOL_IDENTITY,
  OFFICIAL_LETTERHEAD_PRINT_CSS,
  buildOfficialLetterheadHtml,
  escapeLetterHtml,
  formatLetterDateIndonesia,
  printIsolatedHtmlDocument,
} from "@/lib/school-letterhead";
import {
  resolveCreatorSignerBlock,
  resolveHeavySanctionSigners,
} from "@/lib/document-signer";
import { OfficialLetterheadPreview } from "@/components/shared/official-letterhead-preview";

export interface WarningLetterData {
  id?: string;
  nomorSurat: string;
  tingkatSp: number; // 1, 2, 3
  tanggalTerbit: string;
  totalPoinSaatSp: number;
  diterbitkanOleh: string;
  penerbitRole?: string | null;
  statusPanggilan?: string;
  catatanMediasi?: string;
  waliKelasNama?: string;
  meta?: WarningLetterMetadata;
  student: {
    id: string;
    namaLengkap: string;
    nis: string;
    kelas: string;
    angkatan?: string;
  };
  violationsList?: Array<{
    tanggal: string;
    namaPelanggaran: string;
    kategori?: string;
    poin: number;
    keterangan?: string | null;
  }>;
}

interface WarningLetterPrintModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  letterData: WarningLetterData | null;
}

export function WarningLetterPrintModal({
  open,
  onOpenChange,
  letterData,
}: WarningLetterPrintModalProps) {
  const printRef = useRef<HTMLDivElement>(null);

  if (!letterData) return null;

  const meta =
    letterData.meta || parseWarningLetterMetadata(letterData.catatanMediasi);
  const tingkat = Number(letterData.tingkatSp) || 1;
  const tingkatRomawi = toRomanNumeral(tingkat);
  const isSp3 = tingkat === 3;

  const tanggalTerbitDisplay =
    formatLetterDateIndonesia(letterData.tanggalTerbit) ||
    formatLetterDateIndonesia(new Date());

  const uniqueViolations = Array.from(
    new Set(
      (letterData.violationsList || [])
        .map((v) => v.namaPelanggaran?.trim())
        .filter((v): v is string => Boolean(v))
    )
  );
  const defaultViolationsSummary = uniqueViolations.join(", ");

  const jenisPelanggaranText =
    meta.jenisPelanggaran?.trim() ||
    defaultViolationsSummary ||
    "Pelanggaran Peraturan dan Tata Tertib Sekolah";

  const inferredSeverityFromList = (() => {
    const list = letterData.violationsList || [];
    if (list.some((v) => v.kategori === "Berat")) return "berat";
    if (list.some((v) => v.kategori === "Sedang")) return "sedang";
    return tingkat === 1 ? "ringan" : tingkat === 2 ? "sedang" : "berat";
  })();

  const tingkatPelanggaranText =
    meta.tingkatPelanggaran || inferredSeverityFromList;

  const waliKelasDisplay =
    meta.waliKelasNama?.trim() || letterData.waliKelasNama?.trim() || "";

  const tanggalSp1Display = formatLetterDateIndonesia(meta.tanggalSp1);
  const tanggalSp2Display = formatLetterDateIndonesia(meta.tanggalSp2);
  const tanggalEfektifDisplay =
    formatLetterDateIndonesia(meta.tanggalEfektifKeluar) || tanggalTerbitDisplay;

  const spUrutanKata = tingkat === 2 ? "Kedua" : "Pertama";
  const spLanjutanKata = tingkat === 2 ? "Ketiga" : "Kedua";

  const sp12RightSigner = resolveCreatorSignerBlock({
    creatorName: letterData.diterbitkanOleh,
    creatorRole: letterData.penerbitRole,
    waliKelasNama: waliKelasDisplay,
    context: "warning_letter",
  });
  const sp3Signers = resolveHeavySanctionSigners({
    creatorName: letterData.diterbitkanOleh,
    creatorRole: letterData.penerbitRole,
    context: "warning_letter",
  });

  const handlePrint = () => {
    const bodyHtml = isSp3
      ? `
        <table class="meta-surat">
          <tbody>
            <tr>
              <td class="meta-label">Nomor</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(letterData.nomorSurat)}</td>
            </tr>
            <tr>
              <td class="meta-label">Lampiran</td>
              <td class="meta-sep">:</td>
              <td>-</td>
            </tr>
            <tr>
              <td class="meta-label">Perihal</td>
              <td class="meta-sep">:</td>
              <td><strong>SURAT PERINGATAN 3 &amp; PEMBERITAHUAN PENGELUARAN<br />SISWA DARI SEKOLAH</strong></td>
            </tr>
          </tbody>
        </table>

        <p class="p-tight" style="margin-top: 14px;">Yang bertanda tangan di bawah ini :</p>
        <table class="biodata-flush">
          <tbody>
            <tr>
              <td class="meta-label">Nama</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(sp3Signers.kepalaSekolahNama)}</td>
            </tr>
            <tr>
              <td class="meta-label">Jabatan</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.kepalaSekolah.jabatan)}</td>
            </tr>
            <tr>
              <td class="meta-label">Instansi</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(SCHOOL_IDENTITY.namaSekolahTitle)}</td>
            </tr>
            <tr>
              <td class="meta-label">Alamat</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(SCHOOL_IDENTITY.alamat)}</td>
            </tr>
          </tbody>
        </table>

        <p class="p-block">
          Dengan ini menyampaikan <strong>Surat Peringatan 3</strong> sekaligus <strong>pemberitahuan resmi</strong> kepada :
        </p>

        <table class="biodata-flush" style="margin-top: 12px; margin-bottom: 12px;">
          <tbody>
            <tr>
              <td class="meta-label">Nama Siswa</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(letterData.student.namaLengkap)}</td>
            </tr>
            <tr>
              <td class="meta-label">Nomor Induk</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(letterData.student.nis || "-")}</td>
            </tr>
            <tr>
              <td class="meta-label">Kelas</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(letterData.student.kelas || "-")}</td>
            </tr>
          </tbody>
        </table>

        <p class="p-tight">
          Bahwa yang bersangkutan telah melakukan pelanggaran tata tertib sekolah berupa :
        </p>
        <p class="p-tight" style="font-weight: 700; margin-bottom: 12px;">
          &ldquo;${escapeLetterHtml(jenisPelanggaranText)}&rdquo;
        </p>

        <p class="p-tight">Pihak sekolah sebelumnya telah memberikan :</p>
        <ul class="bullet-sp">
          <li><strong>Surat Peringatan 1</strong> pada tanggal ${
            tanggalSp1Display
              ? escapeLetterHtml(tanggalSp1Display)
              : "............................"
          }</li>
          <li><strong>Surat Peringatan 2</strong> pada tanggal ${
            tanggalSp2Display
              ? escapeLetterHtml(tanggalSp2Display)
              : "............................"
          }</li>
        </ul>

        <p class="p-block">
          Maka dengan ini, <strong>sekolah memutuskan untuk mengeluarkan Sdr/i ${escapeLetterHtml(letterData.student.namaLengkap)} dari ${escapeLetterHtml(SCHOOL_IDENTITY.namaSekolahTitle)} terhitung sejak tanggal ${escapeLetterHtml(tanggalEfektifDisplay)}.</strong>
        </p>

        <p class="p-tight">
          Keputusan ini diambil demi menjaga ketertiban, keamanan, dan kenyamanan lingkungan belajar seluruh warga sekolah, serta sesuai dengan peraturan sekolah dan hasil musyawarah dewan guru.
        </p>
        <p class="p-tight">
          Kami berharap keputusan ini dapat menjadi bahan evaluasi dan pembelajaran ke depan, baik bagi siswa yang bersangkutan maupun bagi seluruh pihak yang terkait.
        </p>
        <p class="p-tight">
          Demikian surat ini kami buat untuk dipahami dan dilaksanakan sebagaimana mestinya.
        </p>

        <table class="ttd-sp3-table">
          <tbody>
            <tr>
              <td style="width: 34%; text-align: left; vertical-align: top;">
                Mengetahui,<br />
                ${escapeLetterHtml(sp3Signers.leftJabatan)}
              </td>
              <td style="width: 32%; text-align: center; vertical-align: top;">
                &nbsp;<br />
                Orangtua/ Wali murid
              </td>
              <td style="width: 34%; text-align: center; vertical-align: top;">
                ${escapeLetterHtml(SCHOOL_IDENTITY.kota)}, ${escapeLetterHtml(tanggalTerbitDisplay)}<br />
                ${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.kepalaSekolah.jabatan)}
              </td>
            </tr>
            <tr>
              <td style="height: 68px;"></td>
              <td></td>
              <td></td>
            </tr>
            <tr>
              <td style="text-align: left; vertical-align: bottom;">
                <span class="nama-pejabat">${escapeLetterHtml(sp3Signers.leftNama)}</span>
              </td>
              <td style="text-align: center; vertical-align: bottom;">
                <span class="ttd-line-solid"></span>
              </td>
              <td style="text-align: center; vertical-align: bottom;">
                <span class="nama-pejabat">${escapeLetterHtml(sp3Signers.kepalaSekolahNama)}</span>
              </td>
            </tr>
          </tbody>
        </table>
      `
      : `
        <table class="meta-surat">
          <tbody>
            <tr>
              <td class="sp1-label">Nomor</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(letterData.nomorSurat)}</td>
            </tr>
            <tr>
              <td class="sp1-label">Lampiran</td>
              <td class="meta-sep">:</td>
              <td>-</td>
            </tr>
            <tr>
              <td class="sp1-label">Perihal</td>
              <td class="meta-sep">:</td>
              <td><strong>SURAT PERINGATAN ${tingkat}</strong></td>
            </tr>
          </tbody>
        </table>

        <p class="sp1-p" style="margin-top: 16px;">Dengan hormat,</p>
        <p class="sp1-p">
          Disampaikan bahwa anak didik kami yang telah melakukan pelanggaran Peraturan dan Tata Tertib/ Kedisiplinan tingkat ${escapeLetterHtml(tingkatPelanggaranText)} yang dilakukan oleh :
        </p>

        <table class="biodata-flush sp1-bio">
          <tbody>
            <tr>
              <td class="sp1-bio-label">Nama</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(letterData.student.namaLengkap)}</td>
            </tr>
            <tr>
              <td class="sp1-bio-label">Kelas</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(letterData.student.kelas || "-")}</td>
            </tr>
            <tr>
              <td class="sp1-bio-label">Jenis Pelanggaran</td>
              <td class="meta-sep">:</td>
              <td>${escapeLetterHtml(jenisPelanggaranText)}</td>
            </tr>
          </tbody>
        </table>

        <p class="sp1-p" style="margin-top: 10px;">
          Sehubungan dengan sikap indisipliner dan pelanggaran terhadap tata tertib sekolah yang dilakukan, maka dengan ini sekolah memberikan Surat Peringatan ${spUrutanKata}. Dan apabila kembali melakukan pelanggaran terhadap tata tertib sekolah, maka akan diberikan Surat Peringatan ${spLanjutanKata}.
        </p>
        <p class="sp1-p">
          Demikian Surat Peringatan ${spUrutanKata} ini dibuat untuk diketahui sebagaimana mestinya.
        </p>

        <table class="ttd-sp1-table">
          <tbody>
            <tr>
              <td class="ttd-col-half">&nbsp;<br />Orang Tua/Wali</td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">${escapeLetterHtml(SCHOOL_IDENTITY.kota)}, ${escapeLetterHtml(tanggalTerbitDisplay)}<br />Siswa</td>
            </tr>
            <tr>
              <td style="height: 64px;"></td>
              <td></td>
              <td style="height: 64px; text-align: center; vertical-align: middle; font-size: 10pt;">
                Materai 10.000
              </td>
            </tr>
            <tr>
              <td class="ttd-col-half">( ....................................... )</td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">
                <span class="nama-pejabat">${escapeLetterHtml(letterData.student.namaLengkap)}</span>
              </td>
            </tr>
            <tr>
              <td colspan="3" style="text-align: center; padding-top: 22px;">
                Mengetahui/Menyetujui,
              </td>
            </tr>
            <tr>
              <td class="ttd-col-half">${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan)}</td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">${escapeLetterHtml(sp12RightSigner.jabatan)}</td>
            </tr>
            <tr>
              <td style="height: 66px;"></td>
              <td></td>
              <td></td>
            </tr>
            <tr>
              <td class="ttd-col-half">
                <span class="nama-pejabat">${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.wksKesiswaan.namaUpper)}</span>
              </td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">
                ${
                  sp12RightSigner.nama
                    ? `<span class="nama-pejabat">${escapeLetterHtml(sp12RightSigner.nama)}</span>`
                    : `( ....................................... )`
                }
              </td>
            </tr>
          </tbody>
        </table>
      `;

    const htmlContent = `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <meta charset="utf-8" />
          <title>Surat Peringatan ${tingkat} - ${escapeLetterHtml(letterData.nomorSurat)}</title>
          <style>
            @page { size: A4 portrait; margin: 0; }
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            body {
              font-family: 'Times New Roman', Times, serif;
              color: #000;
              margin: 0;
              padding: ${isSp3 ? "11mm 25mm 12mm 25mm" : "11mm 25mm 14mm 25mm"};
              font-size: 12pt;
              line-height: ${isSp3 ? "1.18" : "1.45"};
              background: #fff;
            }
            ${OFFICIAL_LETTERHEAD_PRINT_CSS}
            table.meta-surat,
            table.biodata-flush {
              width: 100%;
              border-collapse: collapse;
              margin: 0;
              font-size: 12pt;
              color: #000;
            }
            table.meta-surat td,
            table.biodata-flush td {
              padding: ${isSp3 ? "0.5px 0" : "2px 0"};
              vertical-align: top;
            }
            .meta-label { width: 96px; }
            .sp1-label { width: 96px; }
            .sp1-bio-label { width: 136px; }
            .meta-sep { width: 14px; text-align: left; }
            .p-tight {
              margin: 0;
              text-align: left;
            }
            .p-block {
              margin: 12px 0;
              text-align: left;
            }
            ul.bullet-sp {
              margin: 0 0 12px 0;
              padding-left: 34px;
              list-style-type: disc;
            }
            ul.bullet-sp li {
              margin: 0;
              padding-left: 6px;
            }
            .sp1-p {
              margin: 0;
              text-align: left;
            }
            .sp1-bio {
              margin: 6px 0 4px 0;
            }
            table.ttd-sp1-table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 24px;
              font-size: 12pt;
              color: #000;
            }
            .ttd-col-half {
              width: 46%;
              text-align: center;
              vertical-align: top;
            }
            .ttd-col-gap {
              width: 8%;
            }
            table.ttd-sp3-table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 30px;
              font-size: 12pt;
              color: #000;
            }
            .nama-pejabat {
              font-weight: 700;
              text-decoration: underline;
            }
            .ttd-line-solid {
              display: inline-block;
              width: 145px;
              border-bottom: 1.2px solid #000;
            }
          </style>
        </head>
        <body>
          ${buildOfficialLetterheadHtml()}
          ${bodyHtml}
        </body>
      </html>
    `;

    printIsolatedHtmlDocument(htmlContent);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-4xl p-0 gap-0 overflow-hidden bg-slate-100 border border-slate-200"
      >
        <DialogHeader className="p-3.5 sm:p-4 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-rose-500/10 text-rose-600 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-slate-900 truncate">
                {isSp3
                  ? "Pratinjau SP 3 dan Pemberitahuan Pengeluaran Siswa"
                  : `Pratinjau Surat Peringatan ${tingkatRomawi} (SP ${tingkat})`}
              </DialogTitle>
              <p className="text-xs text-slate-500 truncate">
                Dokumen resmi format A4 {SCHOOL_IDENTITY.namaSekolahTitle}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              onClick={handlePrint}
              size="sm"
              className="bg-[#1F4E78] hover:bg-[#163a5c] text-white flex items-center gap-1.5 shadow-sm font-semibold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Dokumen (A4)</span>
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => onOpenChange(false)}
              aria-label="Tutup pratinjau"
              className="text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </DialogHeader>

        {/* Pratinjau Lembar A4 Resmi */}
        <div className="p-3 sm:p-6 max-h-[80vh] overflow-auto bg-slate-200/70">
          <div
            ref={printRef}
            className="mx-auto w-full max-w-[210mm] bg-white text-black px-4 sm:px-14 py-5 sm:py-10 shadow-xl rounded-sm border border-slate-300 text-[13px] sm:text-[15px]"
            style={{
              fontFamily: "'Times New Roman', Times, serif",
              lineHeight: isSp3 ? 1.22 : 1.48,
            }}
          >
            <OfficialLetterheadPreview />

            {isSp3 ? (
              <>
                <table className="w-full text-black border-collapse">
                  <tbody>
                    <tr>
                      <td className="w-[100px] align-top">Nomor</td>
                      <td className="w-[14px] align-top">:</td>
                      <td className="align-top">{letterData.nomorSurat}</td>
                    </tr>
                    <tr>
                      <td className="align-top">Lampiran</td>
                      <td className="align-top">:</td>
                      <td className="align-top">-</td>
                    </tr>
                    <tr>
                      <td className="align-top">Perihal</td>
                      <td className="align-top">:</td>
                      <td className="align-top font-bold">
                        SURAT PERINGATAN 3 &amp; PEMBERITAHUAN PENGELUARAN
                        <br />
                        SISWA DARI SEKOLAH
                      </td>
                    </tr>
                  </tbody>
                </table>

                <p className="mt-4 mb-0">Yang bertanda tangan di bawah ini :</p>
                <table className="w-full text-black border-collapse">
                  <tbody>
                    <tr>
                      <td className="w-[100px] align-top">Nama</td>
                      <td className="w-[14px] align-top">:</td>
                      <td className="align-top">
                        {sp3Signers.kepalaSekolahNama}
                      </td>
                    </tr>
                    <tr>
                      <td className="align-top">Jabatan</td>
                      <td className="align-top">:</td>
                      <td className="align-top">
                        {SCHOOL_IDENTITY.pejabat.kepalaSekolah.jabatan}
                      </td>
                    </tr>
                    <tr>
                      <td className="align-top">Instansi</td>
                      <td className="align-top">:</td>
                      <td className="align-top">
                        {SCHOOL_IDENTITY.namaSekolahTitle}
                      </td>
                    </tr>
                    <tr>
                      <td className="align-top">Alamat</td>
                      <td className="align-top">:</td>
                      <td className="align-top">{SCHOOL_IDENTITY.alamat}</td>
                    </tr>
                  </tbody>
                </table>

                <p className="my-3.5">
                  Dengan ini menyampaikan <strong>Surat Peringatan 3</strong>{" "}
                  sekaligus <strong>pemberitahuan resmi</strong> kepada :
                </p>

                <table className="w-full text-black border-collapse my-3.5">
                  <tbody>
                    <tr>
                      <td className="w-[100px] align-top">Nama Siswa</td>
                      <td className="w-[14px] align-top">:</td>
                      <td className="align-top">
                        {letterData.student.namaLengkap}
                      </td>
                    </tr>
                    <tr>
                      <td className="align-top">Nomor Induk</td>
                      <td className="align-top">:</td>
                      <td className="align-top">
                        {letterData.student.nis || "-"}
                      </td>
                    </tr>
                    <tr>
                      <td className="align-top">Kelas</td>
                      <td className="align-top">:</td>
                      <td className="align-top">
                        {letterData.student.kelas || "-"}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <p className="m-0">
                  Bahwa yang bersangkutan telah melakukan pelanggaran tata
                  tertib sekolah berupa :
                </p>
                <p className="font-bold mb-3.5">
                  &ldquo;{jenisPelanggaranText}&rdquo;
                </p>

                <p className="m-0">
                  Pihak sekolah sebelumnya telah memberikan :
                </p>
                <ul className="list-disc pl-9 mb-3.5 mt-0 space-y-0">
                  <li>
                    <strong>Surat Peringatan 1</strong> pada tanggal{" "}
                    {tanggalSp1Display || "............................"}
                  </li>
                  <li>
                    <strong>Surat Peringatan 2</strong> pada tanggal{" "}
                    {tanggalSp2Display || "............................"}
                  </li>
                </ul>

                <p className="my-3.5">
                  Maka dengan ini,{" "}
                  <strong>
                    sekolah memutuskan untuk mengeluarkan Sdr/i{" "}
                    {letterData.student.namaLengkap} dari{" "}
                    {SCHOOL_IDENTITY.namaSekolahTitle} terhitung sejak tanggal{" "}
                    {tanggalEfektifDisplay}.
                  </strong>
                </p>

                <p className="m-0">
                  Keputusan ini diambil demi menjaga ketertiban, keamanan, dan
                  kenyamanan lingkungan belajar seluruh warga sekolah, serta
                  sesuai dengan peraturan sekolah dan hasil musyawarah dewan
                  guru.
                </p>
                <p className="m-0">
                  Kami berharap keputusan ini dapat menjadi bahan evaluasi dan
                  pembelajaran ke depan, baik bagi siswa yang bersangkutan
                  maupun bagi seluruh pihak yang terkait.
                </p>
                <p className="m-0">
                  Demikian surat ini kami buat untuk dipahami dan dilaksanakan
                  sebagaimana mestinya.
                </p>

                {/* TANDA TANGAN 3 KOLOM PERSIS TEMPLATE RESMI SP 3 */}
                <table className="w-full border-collapse mt-9 text-black">
                  <tbody>
                    <tr>
                      <td className="w-[34%] text-left align-top">
                        Mengetahui,
                        <br />
                        {sp3Signers.leftJabatan}
                      </td>
                      <td className="w-[32%] text-center align-top">
                        &nbsp;
                        <br />
                        Orangtua/ Wali murid
                      </td>
                      <td className="w-[34%] text-center align-top">
                        {SCHOOL_IDENTITY.kota}, {tanggalTerbitDisplay}
                        <br />
                        {SCHOOL_IDENTITY.pejabat.kepalaSekolah.jabatan}
                      </td>
                    </tr>
                    <tr>
                      <td className="h-[72px]" />
                      <td />
                      <td />
                    </tr>
                    <tr>
                      <td className="text-left align-bottom">
                        <span className="font-bold underline">
                          {sp3Signers.leftNama}
                        </span>
                      </td>
                      <td className="text-center align-bottom">
                        <span className="inline-block w-36 border-b border-black" />
                      </td>
                      <td className="text-center align-bottom">
                        <span className="font-bold underline">
                          {sp3Signers.kepalaSekolahNama}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </>
            ) : (
              <>
                <table className="w-full text-black border-collapse">
                  <tbody>
                    <tr>
                      <td className="w-[100px] align-top">Nomor</td>
                      <td className="w-[14px] align-top">:</td>
                      <td className="align-top">{letterData.nomorSurat}</td>
                    </tr>
                    <tr>
                      <td className="align-top">Lampiran</td>
                      <td className="align-top">:</td>
                      <td className="align-top">-</td>
                    </tr>
                    <tr>
                      <td className="align-top">Perihal</td>
                      <td className="align-top">:</td>
                      <td className="align-top font-bold">
                        SURAT PERINGATAN {tingkat}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <p className="mt-4 mb-0">Dengan hormat,</p>
                <p className="m-0">
                  Disampaikan bahwa anak didik kami yang telah melakukan
                  pelanggaran Peraturan dan Tata Tertib/ Kedisiplinan tingkat{" "}
                  {tingkatPelanggaranText} yang dilakukan oleh :
                </p>

                <table className="w-full text-black border-collapse my-2">
                  <tbody>
                    <tr>
                      <td className="w-[140px] py-0.5 align-top">Nama</td>
                      <td className="w-[14px] py-0.5 align-top">:</td>
                      <td className="py-0.5 align-top">
                        {letterData.student.namaLengkap}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-0.5 align-top">Kelas</td>
                      <td className="py-0.5 align-top">:</td>
                      <td className="py-0.5 align-top">
                        {letterData.student.kelas || "-"}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-0.5 align-top">Jenis Pelanggaran</td>
                      <td className="py-0.5 align-top">:</td>
                      <td className="py-0.5 align-top">
                        {jenisPelanggaranText}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <p className="mt-2.5 mb-0">
                  Sehubungan dengan sikap indisipliner dan pelanggaran terhadap
                  tata tertib sekolah yang dilakukan, maka dengan ini sekolah
                  memberikan Surat Peringatan {spUrutanKata}. Dan apabila
                  kembali melakukan pelanggaran terhadap tata tertib sekolah,
                  maka akan diberikan Surat Peringatan {spLanjutanKata}.
                </p>
                <p className="m-0">
                  Demikian Surat Peringatan {spUrutanKata} ini dibuat untuk
                  diketahui sebagaimana mestinya.
                </p>

                {/* TANDA TANGAN 2x2 SIMETRIS & RAPI */}
                <table className="w-full border-collapse mt-7 text-black">
                  <tbody>
                    <tr>
                      <td className="w-[46%] text-center align-top">
                        &nbsp;
                        <br />
                        Orang Tua/Wali
                      </td>
                      <td className="w-[8%]" />
                      <td className="w-[46%] text-center align-top">
                        {SCHOOL_IDENTITY.kota}, {tanggalTerbitDisplay}
                        <br />
                        Siswa
                      </td>
                    </tr>
                    <tr>
                      <td className="h-[64px]" />
                      <td />
                      <td className="h-[64px] text-center align-middle text-[12px]">
                        Materai 10.000
                      </td>
                    </tr>
                    <tr>
                      <td className="text-center">
                        ( ....................................... )
                      </td>
                      <td />
                      <td className="text-center">
                        <span className="font-bold underline">
                          {letterData.student.namaLengkap}
                        </span>
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={3} className="text-center pt-6">
                        Mengetahui/Menyetujui,
                      </td>
                    </tr>
                    <tr>
                      <td className="text-center">
                        {SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan}
                      </td>
                      <td />
                      <td className="text-center">{sp12RightSigner.jabatan}</td>
                    </tr>
                    <tr>
                      <td className="h-[66px]" />
                      <td />
                      <td />
                    </tr>
                    <tr>
                      <td className="text-center">
                        <span className="font-bold underline">
                          {SCHOOL_IDENTITY.pejabat.wksKesiswaan.namaUpper}
                        </span>
                      </td>
                      <td />
                      <td className="text-center">
                        {sp12RightSigner.nama ? (
                          <span className="font-bold underline">
                            {sp12RightSigner.nama}
                          </span>
                        ) : (
                          <span>
                            ( ....................................... )
                          </span>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
