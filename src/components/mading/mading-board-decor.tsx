"use client";

import Image from "next/image";
import {
  CalendarDays,
  Feather,
  Megaphone,
  Newspaper,
  Trophy,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { SCHOOL_IDENTITY } from "@/lib/school-letterhead";
import {
  formatBoardDateWithDay,
  getAgendaRelativeStatus,
  type MadingCategory,
  type MadingPinTone,
} from "@/lib/mading";

const PIN_TONE_CLASSES: Record<
  MadingPinTone,
  { outer: string; inner: string; ring: string }
> = {
  gold: {
    outer: "from-amber-200 via-amber-400 to-amber-600",
    inner: "bg-amber-100/90",
    ring: "border-amber-800/35",
  },
  navy: {
    outer: "from-sky-300 via-[#1e3a8a] to-[#091424]",
    inner: "bg-sky-200/85",
    ring: "border-blue-950/50",
  },
  amber: {
    outer: "from-yellow-200 via-amber-500 to-amber-700",
    inner: "bg-yellow-100/90",
    ring: "border-amber-900/40",
  },
  emerald: {
    outer: "from-emerald-200 via-emerald-500 to-emerald-700",
    inner: "bg-emerald-100/90",
    ring: "border-emerald-900/40",
  },
  slate: {
    outer: "from-slate-100 via-slate-400 to-slate-600",
    inner: "bg-white/90",
    ring: "border-slate-700/40",
  },
};

export function MadingPushPin({
  tone = "navy",
  size = "sm",
  className,
}: {
  tone?: MadingPinTone;
  size?: "sm" | "md";
  className?: string;
}) {
  const palette = PIN_TONE_CLASSES[tone];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none inline-flex items-center justify-center rounded-full border bg-gradient-to-br shadow-[0_3px_6px_rgba(9,20,36,0.32),0_1px_1px_rgba(9,20,36,0.2)]",
        palette.outer,
        palette.ring,
        size === "md" ? "h-5 w-5" : "h-4 w-4",
        className
      )}
    >
      <span
        className={cn(
          "rounded-full -translate-x-[1.5px] -translate-y-[1.5px]",
          palette.inner,
          size === "md" ? "h-1.5 w-1.5" : "h-1 w-1"
        )}
      />
    </span>
  );
}

export function MadingTapeStrip({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none block h-3.5 w-16 rounded-[3px] -rotate-1 mading-washi-tape",
        className
      )}
    />
  );
}

export function MadingCategoryIcon({
  kategori,
  className,
}: {
  kategori: MadingCategory;
  className?: string;
}) {
  switch (kategori) {
    case "Pengumuman Resmi":
      return <Megaphone className={className} aria-hidden="true" />;
    case "Agenda Kegiatan":
      return <CalendarDays className={className} aria-hidden="true" />;
    case "Prestasi Sekolah":
      return <Trophy className={className} aria-hidden="true" />;
    case "Karya Literasi Siswa":
      return <Feather className={className} aria-hidden="true" />;
    default:
      return <Newspaper className={className} aria-hidden="true" />;
  }
}

export function MadingAgendaCountdownBadge({
  tanggalAgenda,
  todayWib,
  dark = false,
  className,
}: {
  tanggalAgenda?: string | null;
  todayWib: string;
  dark?: boolean;
  className?: string;
}) {
  const status = getAgendaRelativeStatus(tanggalAgenda, todayWib);
  if (!status) return null;

  const toneClass = dark
    ? status.tone === "today"
      ? "bg-amber-400 text-slate-950 border-amber-300"
      : status.tone === "soon"
        ? "bg-amber-400/20 text-amber-100 border-amber-300/40"
        : status.tone === "upcoming"
          ? "bg-sky-400/20 text-sky-100 border-sky-300/35"
          : "bg-white/10 text-slate-200 border-white/20"
    : status.tone === "today"
      ? "bg-rose-50 text-rose-700 border-rose-200"
      : status.tone === "soon"
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : status.tone === "upcoming"
          ? "bg-blue-50 text-blue-700 border-blue-200"
          : "bg-slate-100 text-slate-600 border-slate-200";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap",
        toneClass,
        className
      )}
    >
      {status.tone === "today" && (
        <span
          aria-hidden="true"
          className={cn(
            "h-1.5 w-1.5 rounded-full motion-safe:animate-pulse",
            dark ? "bg-slate-950" : "bg-rose-600"
          )}
        />
      )}
      {status.label}
    </span>
  );
}

export function MadingBoardHeaderPlate({
  title,
  subtitle,
  todayWib,
  countLabel,
}: {
  title: string;
  subtitle: string;
  todayWib: string;
  countLabel: string;
}) {
  const formattedDate = formatBoardDateWithDay(todayWib);

  return (
    <div className="rounded-2xl border border-slate-200/85 bg-white/92 backdrop-blur-xs px-4 py-3.5 sm:px-5 shadow-[0_1px_2px_rgba(9,20,36,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative h-10 w-10 shrink-0 rounded-xl border border-slate-200/90 bg-gradient-to-br from-slate-50 to-blue-50/70 flex items-center justify-center overflow-hidden shadow-2xs">
          <Image
            src={SCHOOL_IDENTITY.logoPath}
            alt={`Logo ${SCHOOL_IDENTITY.namaSekolahTitle}`}
            width={32}
            height={32}
            unoptimized
            className="h-8 w-8 object-contain"
          />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#1e3a8a]">
              Papan Informasi Digital
            </span>
            <span className="hidden sm:inline-block h-1 w-1 rounded-full bg-amber-400" aria-hidden="true" />
            <span className="hidden sm:inline text-[11px] font-medium text-slate-500 truncate">
              {SCHOOL_IDENTITY.namaSekolahTitle}
            </span>
          </div>
          <p className="text-sm sm:text-[15px] font-bold text-slate-900 leading-snug truncate">
            {title}
          </p>
          <p className="text-[11px] text-slate-500 leading-snug line-clamp-2 sm:line-clamp-1">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-700">
          <CalendarDays className="h-3.5 w-3.5 text-[#1e3a8a] shrink-0" aria-hidden="true" />
          <span>{formattedDate}</span>
        </span>
        <span className="inline-flex items-center rounded-xl border border-blue-200/80 bg-blue-50/80 px-3 py-1.5 font-mono tabular-nums text-[11px] font-semibold text-[#1e3a8a]">
          {countLabel}
        </span>
      </div>
    </div>
  );
}
