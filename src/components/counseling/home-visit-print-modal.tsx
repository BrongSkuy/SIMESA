"use client";

import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X, Home } from "lucide-react";
import type { HomeVisitLetterItem } from "@/lib/counseling";
import {
  SCHOOL_IDENTITY,
  OFFICIAL_LETTERHEAD_PRINT_CSS,
  buildOfficialLetterheadHtml,
  escapeLetterHtml,
  formatLetterDateIndonesia,
  printIsolatedHtmlDocument,
} from "@/lib/school-letterhead";
import { resolveCreatorSignerBlock } from "@/lib/document-signer";
import { OfficialLetterheadPreview } from "@/components/shared/official-letterhead-preview";

interface HomeVisitPrintModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: HomeVisitLetterItem | null;
}

const DOTS_SHORT = ".....................................................................";

function renderMultilinePrintHtml(
  value: string | null | undefined,
  blankLines: number
): string {
  const trimmed = String(value ?? "").trim();
  if (trimmed) {
    return `<div class="narrative-filled">${escapeLetterHtml(trimmed).replace(/\n/g, "<br />")}</div>`;
  }
  return Array.from({ length: blankLines })
    .map(() => `<div class="dotted-line"></div>`)
    .join("");
}

export function HomeVisitPrintModal({
  open,
  onOpenChange,
  data,
}: HomeVisitPrintModalProps) {
  if (!data) return null;

  const tanggalDisplay = formatLetterDateIndonesia(data.tanggal);
  const waliDisplay = data.waliKelasNama?.trim() || "";
  const ortuDisplay = data.namaOrangTua?.trim() || "";
  const rightSigner = resolveCreatorSignerBlock({
    creatorName: data.dibuatOleh,
    creatorRole: data.dibuatOlehRole,
    waliKelasNama: waliDisplay,
    context: "home_visit",
  });
  const showWksMengetahui = rightSigner.roleCode !== "KEPALA_SEKOLAH";

  const handlePrint = () => {
    const htmlContent = `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <meta charset="utf-8" />
          <title>Laporan Kunjungan Rumah - ${escapeLetterHtml(data.studentName || "Siswa")}</title>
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
              padding: 11mm 25mm 12mm 25mm;
              font-size: 12pt;
              line-height: 1.42;
              background: #fff;
            }
            ${OFFICIAL_LETTERHEAD_PRINT_CSS}
            .judul-surat {
              text-align: center;
              font-size: 16pt;
              font-weight: 700;
              text-decoration: underline;
              margin: 6px 0 10px 0;
            }
            .sub-heading {
              font-weight: 700;
              font-size: 12pt;
              margin: 0 0 2px 0;
            }
            table.biodata {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 10px;
              font-size: 12pt;
              color: #000;
            }
            table.biodata td {
              padding: 1.5px 0;
              vertical-align: top;
            }
            .label-col { width: 175px; }
            .sep-col { width: 14px; text-align: left; }
            .section-block {
              margin-bottom: 8px;
            }
            .section-row {
              display: grid;
              grid-template-columns: 175px 14px 1fr;
              align-items: start;
            }
            .section-label {
              font-weight: 700;
            }
            .narrative-filled {
              text-align: left;
              min-height: 44px;
            }
            .dotted-line {
              border-bottom: 1px dotted #000;
              height: 22px;
              width: 100%;
            }
            table.ttd-2col {
              width: 100%;
              border-collapse: collapse;
              margin-top: 16px;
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
            .ttd-center {
              margin-top: 14px;
              text-align: center;
              line-height: 1.25;
            }
            .ttd-space-sm { height: 52px; }
            .nama-pejabat {
              font-weight: 700;
              text-decoration: underline;
            }
          </style>
        </head>
        <body>
          ${buildOfficialLetterheadHtml()}
          <div class="judul-surat">LAPORAN KUNJUNGAN RUMAH</div>

          <div class="sub-heading">IDENTITAS SISWA</div>
          <table class="biodata">
            <tbody>
              <tr>
                <td class="label-col">Nama</td>
                <td class="sep-col">:</td>
                <td>${escapeLetterHtml(data.studentName || "-")}</td>
              </tr>
              <tr>
                <td class="label-col">Kelas</td>
                <td class="sep-col">:</td>
                <td>${escapeLetterHtml(data.studentKelas || "-")}</td>
              </tr>
              <tr>
                <td class="label-col">Nama Orang Tua</td>
                <td class="sep-col">:</td>
                <td>${ortuDisplay ? escapeLetterHtml(ortuDisplay) : DOTS_SHORT}</td>
              </tr>
              <tr>
                <td class="label-col">Pekerjaan</td>
                <td class="sep-col">:</td>
                <td>${data.pekerjaanOrangTua?.trim() ? escapeLetterHtml(data.pekerjaanOrangTua.trim()) : DOTS_SHORT}</td>
              </tr>
              <tr>
                <td class="label-col">Alamat</td>
                <td class="sep-col">:</td>
                <td>${data.alamatRumah?.trim() ? escapeLetterHtml(data.alamatRumah.trim()) : DOTS_SHORT}</td>
              </tr>
              <tr>
                <td class="label-col">Telp/HP</td>
                <td class="sep-col">:</td>
                <td>${data.teleponOrangTua?.trim() ? escapeLetterHtml(data.teleponOrangTua.trim()) : DOTS_SHORT}</td>
              </tr>
            </tbody>
          </table>

          <div class="section-block">
            <div class="section-row">
              <div class="section-label">TUJUAN HOME VISIT</div>
              <div>:</div>
              <div>${renderMultilinePrintHtml(data.tujuanKunjungan, 3)}</div>
            </div>
          </div>

          <div class="section-block">
            <div class="section-row">
              <div class="section-label">HASIL WAWANCARA</div>
              <div>:</div>
              <div>${renderMultilinePrintHtml(data.hasilWawancara, 5)}</div>
            </div>
          </div>

          <div class="section-block">
            <div class="section-row">
              <div class="section-label">KESIMPULAN</div>
              <div>:</div>
              <div>${renderMultilinePrintHtml(data.kesimpulan, 4)}</div>
            </div>
          </div>

          <table class="ttd-2col">
            <tbody>
              <tr>
                <td class="ttd-col-half">&nbsp;<br />Orang Tua/Wali</td>
                <td class="ttd-col-gap"></td>
                <td class="ttd-col-half">
                  ${escapeLetterHtml(SCHOOL_IDENTITY.kota)}, ${
                    tanggalDisplay
                      ? escapeLetterHtml(tanggalDisplay)
                      : "........................ 20...."
                  }<br />
                  ${escapeLetterHtml(rightSigner.jabatan)}
                </td>
              </tr>
              <tr>
                <td style="height: 56px;"></td>
                <td></td>
                <td></td>
              </tr>
              <tr>
                <td class="ttd-col-half">
                  ${
                    ortuDisplay
                      ? `<span class="nama-pejabat">${escapeLetterHtml(ortuDisplay)}</span>`
                      : `( ....................................... )`
                  }
                </td>
                <td class="ttd-col-gap"></td>
                <td class="ttd-col-half">
                  ${
                    rightSigner.nama
                      ? `<span class="nama-pejabat">${escapeLetterHtml(rightSigner.nama)}</span>`
                      : `( ....................................... )`
                  }
                </td>
              </tr>
            </tbody>
          </table>

          ${
            showWksMengetahui
              ? `<div class="ttd-center">
            <div>Mengetahui,</div>
            <div>${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan)}</div>
            <div class="ttd-space-sm"></div>
            <div class="nama-pejabat">${escapeLetterHtml(SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama)}</div>
          </div>`
              : ""
          }
        </body>
      </html>
    `;

    printIsolatedHtmlDocument(htmlContent);
  };

  const renderPreviewNarrative = (
    value: string | null | undefined,
    blankLines: number
  ) => {
    const trimmed = String(value ?? "").trim();
    if (trimmed) {
      return (
        <p className="text-left whitespace-pre-line text-black min-h-[42px]">
          {trimmed}
        </p>
      );
    }
    return (
      <div className="space-y-2 pt-1">
        {Array.from({ length: blankLines }).map((_, idx) => (
          <div
            key={idx}
            className="border-b border-dotted border-black h-4 w-full"
          />
        ))}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-4xl p-0 gap-0 overflow-hidden bg-slate-100 border border-slate-200"
      >
        <DialogHeader className="p-3.5 sm:p-4 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-teal-500/10 text-teal-700 shrink-0">
              <Home className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-slate-900 truncate">
                Pratinjau Laporan Kunjungan Rumah
              </DialogTitle>
              <p className="text-xs text-slate-500 truncate">
                Formulir kunjungan rumah resmi format A4{" "}
                {SCHOOL_IDENTITY.namaSekolahTitle}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              onClick={handlePrint}
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white flex items-center gap-1.5 shadow-sm font-semibold cursor-pointer"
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

            <h2 className="text-center text-[19px] sm:text-[20px] font-bold underline uppercase my-2.5">
              LAPORAN KUNJUNGAN RUMAH
            </h2>

            <p className="font-bold mb-1">IDENTITAS SISWA</p>
            <table className="w-full mb-3 text-black border-collapse">
              <tbody>
                <tr>
                  <td className="w-[180px] py-0.5 align-top">Nama</td>
                  <td className="w-[14px] py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">
                    {data.studentName || "-"}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Kelas</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">
                    {data.studentKelas || "-"}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Nama Orang Tua</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">
                    {ortuDisplay || (
                      <span className="inline-block border-b border-dotted border-black w-full h-3.5" />
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Pekerjaan</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">
                    {data.pekerjaanOrangTua?.trim() || (
                      <span className="inline-block border-b border-dotted border-black w-full h-3.5" />
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Alamat</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">
                    {data.alamatRumah?.trim() || (
                      <span className="inline-block border-b border-dotted border-black w-full h-3.5" />
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Telp/HP</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">
                    {data.teleponOrangTua?.trim() || (
                      <span className="inline-block border-b border-dotted border-black w-full h-3.5" />
                    )}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* 3 BAGIAN NARASI HOME VISIT */}
            <div className="space-y-3">
              <div className="grid grid-cols-[180px_14px_1fr] items-start">
                <span className="font-bold">TUJUAN HOME VISIT</span>
                <span>:</span>
                <div>{renderPreviewNarrative(data.tujuanKunjungan, 3)}</div>
              </div>
              <div className="grid grid-cols-[180px_14px_1fr] items-start">
                <span className="font-bold">HASIL WAWANCARA</span>
                <span>:</span>
                <div>{renderPreviewNarrative(data.hasilWawancara, 5)}</div>
              </div>
              <div className="grid grid-cols-[180px_14px_1fr] items-start">
                <span className="font-bold">KESIMPULAN</span>
                <span>:</span>
                <div>{renderPreviewNarrative(data.kesimpulan, 4)}</div>
              </div>
            </div>

            {/* TANDA TANGAN SIMETRIS & RAPI */}
            <table className="w-full border-collapse mt-5 text-black">
              <tbody>
                <tr>
                  <td className="w-[46%] text-center align-top">
                    &nbsp;
                    <br />
                    Orang Tua/Wali
                  </td>
                  <td className="w-[8%]" />
                  <td className="w-[46%] text-center align-top">
                    {SCHOOL_IDENTITY.kota},{" "}
                    {tanggalDisplay || "........................ 20...."}
                    <br />
                    {rightSigner.jabatan}
                  </td>
                </tr>
                <tr>
                  <td className="h-[56px]" />
                  <td />
                  <td />
                </tr>
                <tr>
                  <td className="text-center">
                    {ortuDisplay ? (
                      <span className="font-bold underline">{ortuDisplay}</span>
                    ) : (
                      <span>( ....................................... )</span>
                    )}
                  </td>
                  <td />
                  <td className="text-center">
                    {rightSigner.nama ? (
                      <span className="font-bold underline">{rightSigner.nama}</span>
                    ) : (
                      <span>( ....................................... )</span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>

            {showWksMengetahui && (
              <div className="text-center mt-4 leading-[1.3]">
                <p className="m-0">Mengetahui,</p>
                <p className="m-0">
                  {SCHOOL_IDENTITY.pejabat.wksKesiswaan.jabatan}
                </p>
                <div className="h-12" />
                <p className="m-0 font-bold underline">
                  {SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama}
                </p>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
