"use client";

import React from "react";
import Image from "next/image";
import { SCHOOL_IDENTITY } from "@/lib/school-letterhead";

interface OfficialLetterheadPreviewProps {
  compact?: boolean;
}

/**
 * Komponen pratinjau kop surat resmi SMK Penerbangan Dirghantara
 * yang 100% presisi mengikuti template .doc sekolah:
 * - 2 logo resmi kiri (Yayasan Dirgantara) dan kanan (SMK Penerbangan Dirghantara)
 * - Seluruh teks Times New Roman rata tengah, email biru bergaris bawah (#0000FF)
 * - Garis pembatas tebal-di-atas tipis-di-bawah (thick-over-thin) penuh selebar kop
 */
export function OfficialLetterheadPreview({
  compact = false,
}: OfficialLetterheadPreviewProps) {
  return (
    <div
      className={
        compact
          ? "mb-3 text-black font-serif"
          : "-mx-4 sm:-mx-7 mb-4 text-black font-serif"
      }
      style={{ fontFamily: "'Times New Roman', Times, serif" }}
    >
      <div className="flex items-center justify-between gap-1 sm:gap-2">
        <div
          className={
            compact
              ? "w-[66px] h-[66px] sm:w-[72px] sm:h-[72px] relative shrink-0"
              : "w-[88px] h-[88px] sm:w-[100px] sm:h-[100px] relative shrink-0"
          }
        >
          <Image
            src={SCHOOL_IDENTITY.logoYayasanPath}
            alt={`Logo ${SCHOOL_IDENTITY.yayasan}`}
            fill
            sizes="104px"
            unoptimized
            className="object-contain"
          />
        </div>

        <div className="flex-1 text-center leading-[1.16] text-black">
          <p
            className={
              compact
                ? "text-[12.5px] sm:text-[14px] font-bold uppercase tracking-normal m-0"
                : "text-[14px] sm:text-[17.5px] font-bold uppercase tracking-normal m-0"
            }
          >
            {SCHOOL_IDENTITY.yayasan}
          </p>
          <p
            className={
              compact
                ? "text-[12.5px] sm:text-[14px] font-bold uppercase tracking-normal m-0"
                : "text-[14px] sm:text-[17.5px] font-bold uppercase tracking-normal m-0"
            }
          >
            {SCHOOL_IDENTITY.namaSekolah}
          </p>
          <p
            className={
              compact
                ? "text-[10.5px] sm:text-[11.5px] font-bold m-0 mt-0.5"
                : "text-[12px] sm:text-[14.5px] font-bold m-0 mt-0.5"
            }
          >
            NSS: {SCHOOL_IDENTITY.nss} &nbsp;NPSN: {SCHOOL_IDENTITY.npsn}
          </p>
          <p
            className={
              compact
                ? "text-[10.5px] sm:text-[11.5px] font-bold m-0"
                : "text-[12px] sm:text-[14.5px] font-bold m-0"
            }
          >
            &ldquo; {SCHOOL_IDENTITY.akreditasi}&rdquo;
          </p>
          <p
            className={
              compact
                ? "text-[9.5px] sm:text-[10.5px] font-normal m-0 mt-0.5"
                : "text-[11px] sm:text-[13px] font-normal m-0 mt-0.5"
            }
          >
            {SCHOOL_IDENTITY.alamat}
          </p>
          <p
            className={
              compact
                ? "text-[9.5px] sm:text-[10.5px] font-normal m-0"
                : "text-[11px] sm:text-[13px] font-normal m-0"
            }
          >
            Email.{" "}
            <span className="text-[#0000ff] underline">
              {SCHOOL_IDENTITY.email}
            </span>{" "}
            &nbsp;Telp./Fax. {SCHOOL_IDENTITY.teleponFax}
          </p>
        </div>

        <div
          className={
            compact
              ? "w-[66px] h-[66px] sm:w-[72px] sm:h-[72px] relative shrink-0"
              : "w-[88px] h-[88px] sm:w-[100px] sm:h-[100px] relative shrink-0"
          }
        >
          <Image
            src={SCHOOL_IDENTITY.logoPath}
            alt={`Logo ${SCHOOL_IDENTITY.namaSekolahTitle}`}
            fill
            sizes="104px"
            unoptimized
            className="object-contain"
          />
        </div>
      </div>

      {/* Garis bawah kop tebal-di-atas tipis-di-bawah resmi */}
      <div
        className="mt-1.5"
        style={{
          borderTop: "3px solid #000",
          paddingTop: "2px",
          borderBottom: "1px solid #000",
        }}
      />
    </div>
  );
}
