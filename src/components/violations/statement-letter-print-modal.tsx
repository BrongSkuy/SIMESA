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

  const handlePrint = () => {
    const consequenceHtml = isDo
      ? `Jika ternyata saya melanggar perjanjian, kesepakatan, peraturan dan Tata Tertib Sekolah, maka saya bersedia <strong>di Keluarkan</strong> dari sekolah.`
      : `Jika ternyata saya melanggar kesepakatan, peraturan dan Tata Tertib Sekolah, maka saya bersedia dikenakan surat peringatan baik 1, 2, dan 3.`;

    const signaturesHtml = isDo
      ? `
        <div class="tgl-kanan">
          ${escapeLetterHtml(SCHOOL_IDENTITY.kota)}, ${escapeLetterHtml(tanggalDisplay)}
        </div>
        <div class="center-block">
          <p class="m0">Yang Bersangkutan</p>
          <div class="ttd-space-sm"></div>
          <p class="m0 nama-pejabat">${escapeLetterHtml(data.namaSiswa)}</p>
        </div>

        <div class="center-block" style="margin-top: 10px;">
          <p class="m0">Mengetahui/ Menyetujui,</p>
        </div>

        <table class="ttd-2col">
          <tbody>
            <tr>
              <td style="width: 50%; text-align: left; padding-left: 16px;">${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan)}</td>
              <td style="width: 50%; text-align: center;">Orang Tua/Wali Murid</td>
            </tr>
            <tr>
              <td style="height: 60px;"></td>
              <td style="height: 60px; text-align: center; vertical-align: middle;">Materai 10.000</td>
            </tr>
            <tr>
              <td style="text-align: left;">
                <span class="nama-pejabat">${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama)}</span>
              </td>
              <td style="text-align: center;">&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;</td>
            </tr>
          </tbody>
        </table>

        <div class="center-block" style="margin-top: 12px; line-height: 1.15;">
          <p class="m0">Kepala Sekolah</p>
          <p class="m0">${escapeLetterHtml(SCHOOL_IDENTITY.namaSekolahTitle)}</p>
          <div class="ttd-space-sm"></div>
          <p class="m0 nama-pejabat">${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.kepalaSekolah.namaUpper)}</p>
        </div>
      `
      : `
        <div class="tgl-kanan">
          ${escapeLetterHtml(SCHOOL_IDENTITY.kota)}, ${escapeLetterHtml(tanggalDisplay)}
        </div>
        <div class="center-block" style="margin-top: 8px;">
          <p class="m0">Yang Bersangkutan</p>
          <div class="ttd-space"></div>
          <p class="m0 nama-pejabat">${escapeLetterHtml(data.namaSiswa)}</p>
        </div>

        <div class="center-block" style="margin-top: 14px;">
          <p class="m0">Mengetahui/ Menyetujui,</p>
        </div>

        <table class="ttd-2col">
          <tbody>
            <tr>
              <td style="width: 50%; text-align: left; padding-left: 16px;">${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan)}</td>
              <td style="width: 50%; text-align: center;">Wali kelas/ BP</td>
            </tr>
            <tr>
              <td style="height: 64px;"></td>
              <td></td>
            </tr>
            <tr>
              <td style="text-align: left;">
                <span class="nama-pejabat">${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama)}</span>
              </td>
              <td style="text-align: center;">
                ${
                  waliDisplay
                    ? `<span class="nama-pejabat">${escapeLetterHtml(waliDisplay)}</span>`
                    : `&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;`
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
              padding: 1px 0;
              vertical-align: top;
            }
            .label-col { width: 190px; }
            .sep-col { width: 14px; text-align: left; }
            ol.poin-pernyataan {
              margin: 0 0 6px 0;
              padding-left: 22px;
            }
            ol.poin-pernyataan li {
              margin: 0;
              text-align: left;
            }
            .tgl-kanan {
              text-align: right;
              margin-top: 10px;
              padding-right: 14px;
            }
            .center-block {
              text-align: center;
            }
            table.ttd-2col {
              width: 100%;
              border-collapse: collapse;
              margin-top: 2px;
              font-size: 12pt;
              color: #000;
            }
            .ttd-space { height: 54px; }
            .ttd-space-sm { height: 46px; }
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
                <td>${escapeLetterHtml(data.nis)}</td>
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
        <DialogHeader className="p-4 bg-white border-b border-slate-200 flex flex-row items-center justify-between space-y-0 print:hidden">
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
        <div className="p-4 sm:p-6 max-h-[82vh] overflow-y-auto flex justify-center bg-slate-200/70">
          <div
            className="w-full max-w-[210mm] bg-white text-black px-8 sm:px-14 py-8 sm:py-10 shadow-xl rounded-sm border border-slate-300 text-[14px] sm:text-[15px]"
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
                  <td className="w-[195px] align-top">Nama</td>
                  <td className="w-[14px] align-top">:</td>
                  <td className="align-top">{data.namaSiswa}</td>
                </tr>
                <tr>
                  <td className="align-top">Tempat dan Tanggal Lahir</td>
                  <td className="align-top">:</td>
                  <td className="align-top">
                    {ttlDisplay ||
                      ".........................................................."}
                  </td>
                </tr>
                <tr>
                  <td className="align-top">NIS/ NISN</td>
                  <td className="align-top">:</td>
                  <td className="align-top">{data.nis}</td>
                </tr>
                <tr>
                  <td className="align-top">Jenis Kelamin</td>
                  <td className="align-top">:</td>
                  <td className="align-top">{genderDisplay}</td>
                </tr>
                <tr>
                  <td className="align-top">Tahun Pelajaran</td>
                  <td className="align-top">:</td>
                  <td className="align-top">{data.tahunPelajaran}</td>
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

            {/* TANDA TANGAN SESUAI POSISI .DOC RESMI */}
            <div className="text-right pr-3 mt-3">
              {SCHOOL_IDENTITY.kota}, {tanggalDisplay}
            </div>
            <div className="text-center mt-1">
              <p className="m-0">Yang Bersangkutan</p>
              <div className={isDo ? "h-12" : "h-14"} />
              <p className="m-0 font-bold underline">{data.namaSiswa}</p>
            </div>

            <div className="text-center mt-3">Mengetahui/ Menyetujui,</div>

            {isDo ? (
              <>
                <table className="w-full border-collapse mt-0.5 text-black">
                  <tbody>
                    <tr>
                      <td className="w-1/2 text-left pl-4">
                        {SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan}
                      </td>
                      <td className="w-1/2 text-center">
                        Orang Tua/Wali Murid
                      </td>
                    </tr>
                    <tr>
                      <td className="h-[60px]" />
                      <td className="h-[60px] text-center align-middle">
                        Materai 10.000
                      </td>
                    </tr>
                    <tr>
                      <td className="text-left">
                        <span className="font-bold underline">
                          {SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama}
                        </span>
                      </td>
                      <td className="text-center">
                        &hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div className="text-center mt-3 leading-[1.2]">
                  <p className="m-0">Kepala Sekolah</p>
                  <p className="m-0">{SCHOOL_IDENTITY.namaSekolahTitle}</p>
                  <div className="h-12" />
                  <p className="m-0 font-bold underline">
                    {SCHOOL_IDENTITY.pejabat.kepalaSekolah.namaUpper}
                  </p>
                </div>
              </>
            ) : (
              <table className="w-full border-collapse mt-0.5 text-black">
                <tbody>
                  <tr>
                    <td className="w-1/2 text-left pl-4">
                      {SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan}
                    </td>
                    <td className="w-1/2 text-center">Wali kelas/ BP</td>
                  </tr>
                  <tr>
                    <td className="h-[64px]" />
                    <td />
                  </tr>
                  <tr>
                    <td className="text-left">
                      <span className="font-bold underline">
                        {SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama}
                      </span>
                    </td>
                    <td className="text-center">
                      {waliDisplay ? (
                        <span className="font-bold underline">
                          {waliDisplay}
                        </span>
                      ) : (
                        <span>
                          &hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;&hellip;
                        </span>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
