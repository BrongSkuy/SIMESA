"use client";

import React, { useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, FileText, X } from "lucide-react";
import {
  DispensationLetterItem,
  formatTanggalIndonesia,
  formatRentangWaktu,
} from "@/lib/counseling";
import {
  SCHOOL_IDENTITY,
  buildOfficialLetterheadHtml,
  escapeLetterHtml,
  OFFICIAL_LETTERHEAD_PRINT_CSS,
  printIsolatedHtmlDocument,
} from "@/lib/school-letterhead";
import { resolveCreatorSignerBlock } from "@/lib/document-signer";
import { OfficialLetterheadPreview } from "@/components/shared/official-letterhead-preview";

interface DispensationPrintModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: DispensationLetterItem | null;
}

export function DispensationPrintModal({
  open,
  onOpenChange,
  data,
}: DispensationPrintModalProps) {
  const printRef = useRef<HTMLDivElement>(null);

  if (!data) return null;

  const tanggalDisplay = formatTanggalIndonesia(data.tanggal);
  const waktuDisplay = formatRentangWaktu(data.jamMulai, data.jamSelesai);
  const signer = resolveCreatorSignerBlock({
    creatorName: data.issuerName || data.diterbitkanOleh,
    creatorRole: data.issuerRole || data.penerbitRole,
    context: "dispensation",
  });
  const issuerDisplay = signer.nama;
  const issuerRoleTitle = signer.jabatan;

  const handlePrint = () => {
    const htmlContent = `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <meta charset="utf-8" />
          <title>Surat Dispensasi - ${escapeLetterHtml(data.nomorSurat)}</title>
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
              line-height: 1.45;
              background: #fff;
            }
            ${OFFICIAL_LETTERHEAD_PRINT_CSS}
            .judul-surat {
              text-align: center;
              margin: 12px 0 16px 0;
            }
            .judul-surat h4 {
              font-size: 13pt;
              font-weight: 700;
              text-decoration: underline;
              text-transform: uppercase;
              margin: 0;
            }
            .judul-surat p {
              font-size: 11.5pt;
              margin: 3px 0 0 0;
            }
            .paragraf {
              text-align: left;
              margin: 0 0 10px 0;
            }
            table.biodata {
              width: 100%;
              border-collapse: collapse;
              margin: 10px 0 14px 0;
              font-size: 12pt;
              color: #000;
            }
            table.biodata td {
              padding: 2.5px 0;
              vertical-align: top;
            }
            .label-col { width: 195px; }
            .separator-col { width: 14px; text-align: left; }
            .ketentuan-box {
              border: 1px solid #000;
              padding: 9px 14px;
              margin: 12px 0 14px 0;
              font-size: 11pt;
              background: #fff;
            }
            .ketentuan-box strong {
              display: block;
              margin-bottom: 4px;
            }
            .ketentuan-box ul {
              margin: 0;
              padding-left: 18px;
            }
            .ketentuan-box li {
              margin-bottom: 2px;
            }
            .tanda-tangan-wrapper {
              display: flex;
              justify-content: flex-end;
              margin-top: 24px;
            }
            .tanda-tangan-box {
              text-align: center;
              width: 240px;
              font-size: 12pt;
            }
            .stempel-space {
              height: 64px;
            }
            .nama-pejabat {
              font-weight: 700;
              text-decoration: underline;
              margin: 0;
            }
            .instansi-pejabat {
              font-size: 11pt;
              margin: 2px 0 0 0;
            }
          </style>
        </head>
        <body>
          ${buildOfficialLetterheadHtml()}

          <div class="judul-surat">
            <h4>SURAT DISPENSASI IZIN MENINGGALKAN KELAS</h4>
            <p>Nomor : ${escapeLetterHtml(data.nomorSurat)}</p>
            ${
              data.statusDispensasi === "Dibatalkan"
                ? `<p style="color:#b91c1c;font-weight:bold;border:2px solid #b91c1c;display:inline-block;padding:2px 10px;margin-top:6px;">DIBATALKAN — SURAT TIDAK BERLAKU</p>`
                : ""
            }
          </div>

          <p class="paragraf">
            Yang bertanda tangan di bawah ini, ${escapeLetterHtml(issuerRoleTitle)} ${escapeLetterHtml(SCHOOL_IDENTITY.namaSekolahTitle)} menerangkan bahwa :
          </p>

          <table class="biodata">
            <tbody>
              <tr>
                <td class="label-col">Nama Lengkap Siswa</td>
                <td class="separator-col">:</td>
                <td><strong>${escapeLetterHtml(data.studentName || "-")}</strong></td>
              </tr>
              <tr>
                <td class="label-col">Nomor Induk Siswa (NIS)</td>
                <td class="separator-col">:</td>
                <td>${escapeLetterHtml(data.studentNis || "-")}</td>
              </tr>
              <tr>
                <td class="label-col">Kelas</td>
                <td class="separator-col">:</td>
                <td>${escapeLetterHtml(data.studentKelas || "-")}</td>
              </tr>
              <tr>
                <td class="label-col">Hari dan Tanggal</td>
                <td class="separator-col">:</td>
                <td>${escapeLetterHtml(tanggalDisplay)}</td>
              </tr>
              <tr>
                <td class="label-col">Waktu Pelaksanaan Izin</td>
                <td class="separator-col">:</td>
                <td>${escapeLetterHtml(waktuDisplay)}</td>
              </tr>
              <tr>
                <td class="label-col">Keperluan Izin</td>
                <td class="separator-col">:</td>
                <td><strong>${escapeLetterHtml(data.keperluan)}</strong></td>
              </tr>
              ${
                data.keterangan
                  ? `<tr>
                      <td class="label-col">Rincian Keterangan</td>
                      <td class="separator-col">:</td>
                      <td>${escapeLetterHtml(data.keterangan)}</td>
                    </tr>`
                  : ""
              }
            </tbody>
          </table>

          <div class="ketentuan-box">
            <strong>Ketentuan dan Catatan Pengajar :</strong>
            <ul>
              <li>Surat dispensasi ini merupakan bukti izin sah meninggalkan ruang kelas.</li>
              <li>Siswa tidak diperkenankan berada di luar area lingkungan sekolah tanpa izin tertulis khusus.</li>
              <li>Siswa berkewajiban menanyakan dan menuntaskan tugas pelajaran yang tertinggal kepada guru mata pelajaran terkait.</li>
            </ul>
          </div>

          <p class="paragraf">
            Demikian surat keterangan dispensasi ini diterbitkan untuk dipergunakan sebagaimana mestinya dan mohon maklum adanya kepada Bapak dan Ibu Guru yang sedang mengajar di kelas.
          </p>

          <div class="tanda-tangan-wrapper">
            <div class="tanda-tangan-box">
              <p style="margin: 0;">${escapeLetterHtml(SCHOOL_IDENTITY.kota)}, ${escapeLetterHtml(tanggalDisplay)}</p>
              <p style="margin: 2px 0 0 0;">${escapeLetterHtml(issuerRoleTitle)},</p>
              <div class="stempel-space"></div>
              <p class="nama-pejabat">${escapeLetterHtml(issuerDisplay)}</p>
              <p class="instansi-pejabat">${escapeLetterHtml(SCHOOL_IDENTITY.namaSekolahTitle)}</p>
            </div>
          </div>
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
        <DialogHeader className="p-3.5 sm:p-4 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600 shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Pratinjau Surat Dispensasi Izin Meninggalkan Kelas
              </DialogTitle>
              <p className="text-xs text-slate-500 truncate">
                Dokumen kedinasan resmi siap cetak format A4{" "}
                {SCHOOL_IDENTITY.namaSekolahTitle}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              onClick={handlePrint}
              disabled={data.statusDispensasi === "Dibatalkan"}
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white flex items-center gap-1.5 shadow-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              <span>
                {data.statusDispensasi === "Dibatalkan"
                  ? "Surat Dibatalkan"
                  : "Cetak Dokumen"}
              </span>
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
              lineHeight: 1.45,
            }}
          >
            <OfficialLetterheadPreview />

            <div className="text-center my-4">
              <h2 className="text-[16px] font-bold underline uppercase m-0">
                SURAT DISPENSASI IZIN MENINGGALKAN KELAS
              </h2>
              <p className="text-[14px] mt-1 m-0">
                Nomor : {data.nomorSurat}
              </p>
              {data.statusDispensasi === "Dibatalkan" && (
                <div className="inline-block mt-2 px-3 py-0.5 border-2 border-rose-700 text-rose-700 text-xs font-bold uppercase tracking-wider">
                  DIBATALKAN — SURAT TIDAK BERLAKU
                </div>
              )}
            </div>

            <p className="mb-3">
              Yang bertanda tangan di bawah ini, {issuerRoleTitle}{" "}
              {SCHOOL_IDENTITY.namaSekolahTitle} menerangkan bahwa :
            </p>

            <table className="w-full mb-4 text-black border-collapse">
              <tbody>
                <tr>
                  <td className="w-[195px] py-0.5 align-top">
                    Nama Lengkap Siswa
                  </td>
                  <td className="w-[14px] py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top font-bold">
                    {data.studentName || "-"}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Nomor Induk Siswa (NIS)</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">{data.studentNis || "-"}</td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Kelas</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">
                    {data.studentKelas || "-"}
                  </td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Hari dan Tanggal</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">{tanggalDisplay}</td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Waktu Pelaksanaan Izin</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top">{waktuDisplay}</td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top">Keperluan Izin</td>
                  <td className="py-0.5 align-top">:</td>
                  <td className="py-0.5 align-top font-bold">
                    {data.keperluan}
                  </td>
                </tr>
                {data.keterangan && (
                  <tr>
                    <td className="py-0.5 align-top">Rincian Keterangan</td>
                    <td className="py-0.5 align-top">:</td>
                    <td className="py-0.5 align-top">{data.keterangan}</td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="border border-black px-3.5 py-2.5 mb-4 text-[13.5px] bg-white">
              <p className="font-bold mb-1 m-0">
                Ketentuan dan Catatan Pengajar :
              </p>
              <ul className="list-disc pl-5 m-0 space-y-0.5">
                <li>
                  Surat dispensasi ini merupakan bukti izin sah meninggalkan
                  ruang kelas.
                </li>
                <li>
                  Siswa tidak diperkenankan berada di luar area lingkungan
                  sekolah tanpa izin tertulis khusus.
                </li>
                <li>
                  Siswa berkewajiban menanyakan dan menuntaskan tugas pelajaran
                  yang tertinggal kepada guru mata pelajaran terkait.
                </li>
              </ul>
            </div>

            <p className="mb-6">
              Demikian surat keterangan dispensasi ini diterbitkan untuk
              dipergunakan sebagaimana mestinya dan mohon maklum adanya kepada
              Bapak dan Ibu Guru yang sedang mengajar di kelas.
            </p>

            <div className="flex justify-end mt-6 text-black">
              <div className="text-center w-64">
                <p className="m-0">
                  {SCHOOL_IDENTITY.kota}, {tanggalDisplay}
                </p>
                <p className="m-0">{issuerRoleTitle},</p>
                <div className="h-16" />
                <p className="font-bold underline m-0">{issuerDisplay}</p>
                <p className="text-[13px] m-0">
                  {SCHOOL_IDENTITY.namaSekolahTitle}
                </p>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
