"use client";

import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X, FileSignature } from "lucide-react";
import type { StatementLetterItem } from "@/lib/violations";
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

interface StatementLetterPrintModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: StatementLetterItem | null;
}

export function StatementLetterPrintModal({
  open,
  onOpenChange,
  data,
}: StatementLetterPrintModalProps) {
  if (!data) return null;

  const isDo = data.jenisPernyataan === "DO";
  const tanggalDisplay =
    formatLetterDateIndonesia(data.tanggalSurat) ||
    formatLetterDateIndonesia(new Date());
  const genderDisplay = data.jenisKelamin === "P" ? "Perempuan" : "Laki-laki";
  const ttlDisplay = data.tempatTanggalLahir?.trim() || "";
  const waliDisplay = data.waliKelasNama?.trim() || "";
  const pembinaanRightSigner = resolveCreatorSignerBlock({
    creatorName: data.diterbitkanOleh,
    creatorRole: data.penerbitRole,
    waliKelasNama: waliDisplay,
    context: "statement_letter",
  });
  const doSigners = resolveHeavySanctionSigners({
    creatorName: data.diterbitkanOleh,
    creatorRole: data.penerbitRole,
    context: "statement_letter",
  });

  const handlePrint = () => {
    const consequenceHtml = isDo
      ? `Jika ternyata saya melanggar perjanjian, kesepakatan, peraturan dan Tata Tertib Sekolah, maka saya bersedia <strong>di Keluarkan</strong> dari sekolah.`
      : `Jika ternyata saya melanggar kesepakatan, peraturan dan Tata Tertib Sekolah, maka saya bersedia dikenakan surat peringatan baik 1, 2, dan 3.`;

    const signaturesHtml = isDo
      ? `
        <table class="ttd-2col" style="margin-top: 16px;">
          <tbody>
            <tr>
              <td class="ttd-col-half"></td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">
                ${escapeLetterHtml(SCHOOL_IDENTITY.kota)}, ${escapeLetterHtml(tanggalDisplay)}<br />
                Yang Bersangkutan
              </td>
            </tr>
            <tr>
              <td style="height: 52px;"></td>
              <td></td>
              <td></td>
            </tr>
            <tr>
              <td class="ttd-col-half"></td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">
                <span class="nama-pejabat">${escapeLetterHtml(data.namaSiswa)}</span>
              </td>
            </tr>
            <tr>
              <td colspan="3" style="text-align: center; padding-top: 16px;">
                Mengetahui/ Menyetujui,
              </td>
            </tr>
            <tr>
              <td class="ttd-col-half">${escapeLetterHtml(doSigners.leftJabatan)}</td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">Orang Tua/Wali Murid</td>
            </tr>
            <tr>
              <td style="height: 58px;"></td>
              <td></td>
              <td style="height: 58px; text-align: center; vertical-align: middle; font-size: 10pt;">
                Materai 10.000
              </td>
            </tr>
            <tr>
              <td class="ttd-col-half">
                <span class="nama-pejabat">${escapeLetterHtml(doSigners.leftNama)}</span>
              </td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">( ....................................... )</td>
            </tr>
          </tbody>
        </table>

        <div class="center-block" style="margin-top: 16px; line-height: 1.2;">
          <p class="m0">Kepala Sekolah</p>
          <p class="m0">${escapeLetterHtml(SCHOOL_IDENTITY.namaSekolahTitle)}</p>
          <div class="ttd-space-sm"></div>
          <p class="m0 nama-pejabat">${escapeLetterHtml(doSigners.kepalaSekolahNamaUpper)}</p>
        </div>
      `
      : `
        <table class="ttd-2col" style="margin-top: 18px;">
          <tbody>
            <tr>
              <td class="ttd-col-half"></td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">
                ${escapeLetterHtml(SCHOOL_IDENTITY.kota)}, ${escapeLetterHtml(tanggalDisplay)}<br />
                Yang Bersangkutan
              </td>
            </tr>
            <tr>
              <td style="height: 58px;"></td>
              <td></td>
              <td></td>
            </tr>
            <tr>
              <td class="ttd-col-half"></td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">
                <span class="nama-pejabat">${escapeLetterHtml(data.namaSiswa)}</span>
              </td>
            </tr>
            <tr>
              <td colspan="3" style="text-align: center; padding-top: 22px;">
                Mengetahui/ Menyetujui,
              </td>
            </tr>
            <tr>
              <td class="ttd-col-half">${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan)}</td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">${escapeLetterHtml(pembinaanRightSigner.jabatan)}</td>
            </tr>
            <tr>
              <td style="height: 64px;"></td>
              <td></td>
              <td></td>
            </tr>
            <tr>
              <td class="ttd-col-half">
                <span class="nama-pejabat">${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama)}</span>
              </td>
              <td class="ttd-col-gap"></td>
              <td class="ttd-col-half">
                ${
                  pembinaanRightSigner.nama
                    ? `<span class="nama-pejabat">${escapeLetterHtml(pembinaanRightSigner.nama)}</span>`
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
          <title>${isDo ? "Surat Pernyataan Siap DO" : "Surat Pernyataan"} - ${escapeLetterHtml(data.namaSiswa)}</title>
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
              padding: 11mm 25mm 14mm 25mm;
              font-size: 12pt;
              line-height: 1.42;
              background: #fff;
            }
            ${OFFICIAL_LETTERHEAD_PRINT_CSS}
            .m0 { margin: 0; }
            .judul-surat {
              text-align: center;
              font-size: 12pt;
              font-weight: 700;
              text-decoration: underline;
              margin: 10px 0 14px 0;
            }
            table.biodata {
              width: 100%;
              border-collapse: collapse;
              margin: 0 0 10px 0;
              font-size: 12pt;
              color: #000;
            }
            table.biodata td {
              padding: 1.5px 0;
              vertical-align: top;
            }
            .label-col { width: 190px; }
            .sep-col { width: 14px; text-align: left; }
            ol.poin-pernyataan {
              margin: 0 0 8px 0;
              padding-left: 22px;
            }
            ol.poin-pernyataan li {
              margin: 0;
              text-align: left;
            }
            .center-block {
              text-align: center;
            }
            table.ttd-2col {
              width: 100%;
              border-collapse: collapse;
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
            .ttd-space-sm { height: 50px; }
            .nama-pejabat {
              font-weight: 700;
              text-decoration: underline;
            }
          </style>
        </head>
        <body>
          ${buildOfficialLetterheadHtml()}
          <div class="judul-surat">SURAT PERNYATAAN</div>

          <p class="m0">Dengan Hormat,</p>
          <p class="m0">Yang bertanda tangan dibawah ini :</p>

          <table class="biodata">
            <tbody>
              <tr>
                <td class="label-col">Nama</td>
                <td class="sep-col">:</td>
                <td>${escapeLetterHtml(data.namaSiswa)}</td>
              </tr>
              <tr>
                <td class="label-col">Tempat dan Tanggal Lahir</td>
                <td class="sep-col">:</td>
                <td>${
                  ttlDisplay
                    ? escapeLetterHtml(ttlDisplay)
                    : ".........................................................."
                }</td>
              </tr>
              <tr>
                <td class="label-col">NIS/ NISN</td>
                <td class="sep-col">:</td>
                <td>${escapeLetterHtml(data.nis || "-")}</td>
              </tr>
              <tr>
                <td class="label-col">Jenis Kelamin</td>
                <td class="sep-col">:</td>
                <td>${escapeLetterHtml(genderDisplay)}</td>
              </tr>
              <tr>
                <td class="label-col">Tahun Pelajaran</td>
                <td class="sep-col">:</td>
                <td>${escapeLetterHtml(data.tahunPelajaran)}</td>
              </tr>
            </tbody>
          </table>

          <ol class="poin-pernyataan">
            <li>
              Dengan ini menyatakan siap mengikuti sanksi yang diberikan oleh sekolah kepada saya dan bersedia mematuhi semua peraturan dan <strong>Tata Tertib Sekolah</strong>.
            </li>
            <li>${consequenceHtml}</li>
          </ol>

          <p class="m0">
            Demikian surat pernyataan ini saya buat dengan sebenarnya dan tanpa adanya paksaan dari pihak manapun.
          </p>

          ${signaturesHtml}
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
            <div
              className={`p-2 rounded-lg shrink-0 ${
                isDo
                  ? "bg-rose-500/10 text-rose-600"
                  : "bg-amber-500/10 text-amber-700"
              }`}
            >
              <FileSignature className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-slate-900 truncate">
                {isDo
                  ? "Pratinjau Surat Pernyataan Siap DO"
                  : "Pratinjau Surat Pernyataan Pembinaan"}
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

        {/* Pratinjau Lembar A4 */}
        <div className="p-3 sm:p-6 max-h-[80vh] overflow-auto bg-slate-200/70">
          <div
            className="mx-auto w-full max-w-[210mm] bg-white text-black px-4 sm:px-14 py-5 sm:py-10 shadow-xl rounded-sm border border-slate-300 text-[13px] sm:text-[15px]"
            style={{
              fontFamily: "'Times New Roman', Times, serif",
              lineHeight: 1.45,
            }}
          >
            <OfficialLetterheadPreview />

            <h2 className="text-center text-[15px] font-bold underline uppercase my-3.5">
              SURAT PERNYATAAN
            </h2>

            <p className="m-0">Dengan Hormat,</p>
            <p className="m-0">Yang bertanda tangan dibawah ini :</p>

            <table className="w-full mb-3 text-black border-collapse">
              <tbody>
                <tr>
                  <td className="w-[195px] py-0.5 align-top">Nama</td>
                  <td className="w-[14px] py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">{data.namaSiswa}</td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Tempat dan Tanggal Lahir</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">
                    {ttlDisplay ||
                      ".........................................................."}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">NIS/ NISN</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">{data.nis || "-"}</td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Jenis Kelamin</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">{genderDisplay}</td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Tahun Pelajaran</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">{data.tahunPelajaran}</td>
                </tr>
              </tbody>
            </table>

            <ol className="list-decimal pl-6 mb-2 space-y-0">
              <li>
                Dengan ini menyatakan siap mengikuti sanksi yang diberikan oleh
                sekolah kepada saya dan bersedia mematuhi semua peraturan dan{" "}
                <strong>Tata Tertib Sekolah</strong>.
              </li>
              <li>
                {isDo ? (
                  <>
                    Jika ternyata saya melanggar perjanjian, kesepakatan,
                    peraturan dan Tata Tertib Sekolah, maka saya bersedia{" "}
                    <strong>di Keluarkan</strong> dari sekolah.
                  </>
                ) : (
                  <>
                    Jika ternyata saya melanggar kesepakatan, peraturan dan Tata
                    Tertib Sekolah, maka saya bersedia dikenakan surat
                    peringatan baik 1, 2, dan 3.
                  </>
                )}
              </li>
            </ol>

            <p className="m-0">
              Demikian surat pernyataan ini saya buat dengan sebenarnya dan
              tanpa adanya paksaan dari pihak manapun.
            </p>

            {/* TANDA TANGAN SIMETRIS & RAPI */}
            <table className="w-full border-collapse mt-5 text-black">
              <tbody>
                <tr>
                  <td className="w-[46%]" />
                  <td className="w-[8%]" />
                  <td className="w-[46%] text-center align-top">
                    {SCHOOL_IDENTITY.kota}, {tanggalDisplay}
                    <br />
                    Yang Bersangkutan
                  </td>
                </tr>
                <tr>
                  <td className={isDo ? "h-[52px]" : "h-[58px]"} />
                  <td />
                  <td />
                </tr>
                <tr>
                  <td />
                  <td />
                  <td className="text-center">
                    <span className="font-bold underline">
                      {data.namaSiswa}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-center pt-5">
                    Mengetahui/ Menyetujui,
                  </td>
                </tr>
                {isDo ? (
                  <>
                    <tr>
                      <td className="text-center">
                        {doSigners.leftJabatan}
                      </td>
                      <td />
                      <td className="text-center">Orang Tua/Wali Murid</td>
                    </tr>
                    <tr>
                      <td className="h-[58px]" />
                      <td />
                      <td className="h-[58px] text-center align-middle text-[12px]">
                        Materai 10.000
                      </td>
                    </tr>
                    <tr>
                      <td className="text-center">
                        <span className="font-bold underline">
                          {doSigners.leftNama}
                        </span>
                      </td>
                      <td />
                      <td className="text-center">
                        ( ....................................... )
                      </td>
                    </tr>
                  </>
                ) : (
                  <>
                    <tr>
                      <td className="text-center">
                        {SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan}
                      </td>
                      <td />
                      <td className="text-center">{pembinaanRightSigner.jabatan}</td>
                    </tr>
                    <tr>
                      <td className="h-[64px]" />
                      <td />
                      <td />
                    </tr>
                    <tr>
                      <td className="text-center">
                        <span className="font-bold underline">
                          {SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama}
                        </span>
                      </td>
                      <td />
                      <td className="text-center">
                        {pembinaanRightSigner.nama ? (
                          <span className="font-bold underline">
                            {pembinaanRightSigner.nama}
                          </span>
                        ) : (
                          <span>
                            ( ....................................... )
                          </span>
                        )}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>

            {isDo && (
              <div className="text-center mt-4 leading-[1.2]">
                <p className="m-0">Kepala Sekolah</p>
                <p className="m-0">{SCHOOL_IDENTITY.namaSekolahTitle}</p>
                <div className="h-12" />
                <p className="m-0 font-bold underline">
                  {doSigners.kepalaSekolahNamaUpper}
                </p>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
