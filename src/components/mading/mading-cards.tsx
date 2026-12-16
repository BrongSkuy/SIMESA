"use client";

import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FileImage,
  Loader2,
  MapPin,
  MessageSquare,
  Pin,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  formatAgendaDateLong,
  formatMadingTimestampWib,
  getMadingCategoryStyle,
  getMadingStatusStyle,
  parseAgendaCalendarParts,
  type MadingPostItem,
} from "@/lib/mading";
import {
  MadingAgendaCountdownBadge,
  MadingCategoryIcon,
  MadingPushPin,
  MadingTapeStrip,
} from "@/components/mading/mading-board-decor";

interface MadingCardActionProps {
  post: MadingPostItem;
  todayWib: string;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onBroadcast: () => void;
}

export function MadingSpotlightCard({
  post,
  variant = "grid",
  todayWib,
  onOpen,
  onEdit,
  onDelete,
  onBroadcast,
}: MadingCardActionProps & { variant?: "featured" | "grid" }) {
  const catStyle = getMadingCategoryStyle(post.kategori);
  const isFeatured = variant === "featured";

  return (
    <article
      className={cn(
        "mading-spotlight-card group relative rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#091424] via-[#0d1e38] to-[#162d54] text-white mt-2.5 flex flex-col @container",
        "has-[button[data-card-primary]:focus-visible]:outline-2 has-[button[data-card-primary]:focus-visible]:outline-offset-3 has-[button[data-card-primary]:focus-visible]:outline-[#1e3a8a]"
      )}
    >
      {/* Push-Pin Emas di Puncak Bingkai Papan */}
      <MadingPushPin
        tone="gold"
        size="md"
        className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20"
      />

      {/* Garis Pita Emas Tipis di Tepi Atas */}
      <div
        aria-hidden="true"
        className="h-1 w-full shrink-0 rounded-t-[15px] bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500"
      />

      <div
        className={cn(
          isFeatured && post.gambarSampul
            ? "flex-1 grid grid-cols-1 @[760px]:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]"
            : "flex-1 flex flex-col justify-between"
        )}
      >
        {/* Bingkai Poster 16:9 Utuh Tanpa Tertutup Lencana */}
        {post.gambarSampul && (
          <div
            className={cn(
              isFeatured
                ? "p-4 pb-0 @[760px]:p-5 @[760px]:pr-0 flex items-center"
                : "px-4 pt-4"
            )}
          >
            <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-white/15 bg-[#060e1a] shadow-[0_10px_24px_-12px_rgba(0,0,0,0.65)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={post.gambarSampul}
                alt={post.judul}
                className="block h-full w-full object-cover transition-all duration-300 group-hover:brightness-105"
              />
            </div>
          </div>
        )}

        {/* Isi Sorotan Utama */}
        <div
          className={cn(
            "flex-1 flex flex-col justify-between gap-4",
            isFeatured ? "p-5 sm:p-6" : "p-4 sm:p-5"
          )}
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-bold text-slate-950 shadow-2xs">
                <Pin className="h-3 w-3" aria-hidden="true" />
                Sorotan Utama
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                  catStyle.darkBadge
                )}
              >
                <MadingCategoryIcon
                  kategori={post.kategori}
                  className="h-3 w-3"
                />
                {post.kategori}
              </span>
              {post.gambarPosterDetail && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-blue-100">
                  <FileImage
                    className="h-3 w-3 text-amber-300"
                    aria-hidden="true"
                  />
                  Poster Detail
                </span>
              )}
              {post.broadcastedAt && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/30 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-100">
                  <MessageSquare className="h-3 w-3" aria-hidden="true" />
                  Tersiar WA
                </span>
              )}
            </div>

            <h3 className="leading-snug">
              <button
                type="button"
                data-card-primary
                onClick={onOpen}
                className={cn(
                  "text-left font-extrabold text-white group-hover:text-amber-200 transition-colors cursor-pointer focus-visible:outline-none after:absolute after:inset-0 after:z-0",
                  isFeatured
                    ? "text-lg sm:text-xl leading-snug"
                    : "text-base sm:text-[17px] leading-snug"
                )}
              >
                {post.judul}
              </button>
            </h3>

            <p
              className={cn(
                "text-xs sm:text-[13px] text-blue-100/85 leading-relaxed",
                isFeatured ? "line-clamp-3" : "line-clamp-2"
              )}
            >
              {post.ringkasan}
            </p>

            {post.kategori === "Agenda Kegiatan" && post.tanggalAgenda && (
              <div className="rounded-xl border border-amber-300/25 bg-white/[0.06] px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-amber-200">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {formatAgendaDateLong(post.tanggalAgenda)}
                </span>
                <MadingAgendaCountdownBadge
                  tanggalAgenda={post.tanggalAgenda}
                  todayWib={todayWib}
                  dark
                />
                {post.lokasiAgenda && (
                  <span className="inline-flex items-center gap-1 text-blue-100/85 min-w-0">
                    <MapPin
                      className="h-3.5 w-3.5 text-amber-300 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">{post.lokasiAgenda}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-white/12">
            <div className="text-[11px] text-blue-100/75 space-y-0.5 min-w-0">
              <p className="font-semibold text-white truncate">
                {post.authorName}
              </p>
              <p className="font-mono tabular-nums text-[10px]">
                {formatMadingTimestampWib(post.publishedAt || post.createdAt)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {post.permissions.canEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  title="Sunting"
                  aria-label={`Sunting ${post.judul}`}
                  className="relative z-10 p-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-blue-100 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {post.permissions.canDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  title="Hapus"
                  aria-label={`Hapus ${post.judul}`}
                  className="relative z-10 p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-300/25 text-rose-200 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {post.permissions.canBroadcast && (
                <button
                  type="button"
                  onClick={onBroadcast}
                  title="Siarkan Pengumuman ke WhatsApp"
                  aria-label={`Siarkan ${post.judul} ke WhatsApp`}
                  className="relative z-10 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-300/30 px-3 py-1.5 text-[11px] font-semibold text-emerald-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  Siarkan WA
                </button>
              )}
              <span
                aria-hidden="true"
                className="inline-flex items-center gap-1 rounded-xl bg-white/15 group-hover:bg-amber-400 group-hover:text-slate-950 border border-white/20 group-hover:border-amber-300 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors"
              >
                Baca Selengkapnya
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </footer>
        </div>
      </div>
    </article>
  );
}

export function MadingUpcomingAgendaRail({
  agendas,
  todayWib,
  onOpen,
  onViewAll,
}: {
  agendas: MadingPostItem[];
  todayWib: string;
  onOpen: (post: MadingPostItem) => void;
  onViewAll: () => void;
}) {
  if (agendas.length === 0) return null;

  const previewItems = agendas.slice(0, 3);

  return (
    <section
      aria-label="Jadwal kegiatan sekolah terdekat"
      className="rounded-2xl border border-amber-200/85 bg-gradient-to-r from-amber-50/75 via-white to-blue-50/50 p-4 sm:p-5 shadow-[0_1px_3px_rgba(9,20,36,0.05)] space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#091424] text-amber-300 shadow-2xs">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900 leading-tight">
              Jadwal Kegiatan Terdekat
            </h2>
            <p className="text-[11px] text-slate-600">
              Agenda sekolah aktif yang segera berlangsung
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/80 bg-white hover:bg-amber-50 px-3 py-1.5 text-xs font-semibold text-[#1e3a8a] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a8a]"
        >
          Lihat Semua Agenda
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div
        className={cn(
          "grid gap-3",
          previewItems.length === 1
            ? "grid-cols-1"
            : previewItems.length === 2
              ? "grid-cols-1 md:grid-cols-2"
              : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
        )}
      >
        {previewItems.map((post) => {
          const cal = parseAgendaCalendarParts(post.tanggalAgenda);
          return (
            <article
              key={post.id}
              className="mading-paper-card group relative rounded-xl border border-amber-200/80 bg-white p-3.5 flex items-start gap-3 has-[button[data-card-primary]:focus-visible]:outline-2 has-[button[data-card-primary]:focus-visible]:outline-offset-2 has-[button[data-card-primary]:focus-visible]:outline-[#1e3a8a]"
            >
              <div className="w-13 shrink-0 rounded-xl border border-[#1e3a8a]/80 bg-[#091424] text-white text-center overflow-hidden shadow-2xs">
                <div className="bg-amber-400 text-slate-950 text-[9px] font-extrabold uppercase tracking-wider py-0.5">
                  {cal.monthShort}
                </div>
                <p className="font-mono tabular-nums text-lg font-extrabold leading-tight py-1">
                  {cal.day}
                </p>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <MadingAgendaCountdownBadge
                    tanggalAgenda={post.tanggalAgenda}
                    todayWib={todayWib}
                  />
                  {post.isPinned && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-900">
                      <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                      Sorotan
                    </span>
                  )}
                </div>

                <h3 className="leading-snug">
                  <button
                    type="button"
                    data-card-primary
                    onClick={() => onOpen(post)}
                    className="text-left text-xs sm:text-[13px] font-bold text-slate-900 group-hover:text-[#1e3a8a] transition-colors line-clamp-2 cursor-pointer focus-visible:outline-none after:absolute after:inset-0 after:z-0"
                  >
                    {post.judul}
                  </button>
                </h3>

                {post.lokasiAgenda && (
                  <p className="flex items-center gap-1 text-[11px] text-slate-500 truncate">
                    <MapPin
                      className="h-3 w-3 text-amber-600 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">{post.lokasiAgenda}</span>
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function MadingPostCard({
  post,
  showStatusBadge,
  todayWib,
  onOpen,
  onEdit,
  onDelete,
  onBroadcast,
}: MadingCardActionProps & { showStatusBadge: boolean }) {
  const catStyle = getMadingCategoryStyle(post.kategori);
  const statusStyle = getMadingStatusStyle(post.status);
  const isLiterasi = post.kategori === "Karya Literasi Siswa";
  const isAgenda = post.kategori === "Agenda Kegiatan";
  const isPrestasi = post.kategori === "Prestasi Sekolah";
  const cal = isAgenda ? parseAgendaCalendarParts(post.tanggalAgenda) : null;

  return (
    <article
      className={cn(
        "mading-paper-card group relative rounded-2xl border bg-gradient-to-b flex flex-col mt-2.5",
        catStyle.cardBorder,
        catStyle.cardTint,
        "has-[button[data-card-primary]:focus-visible]:outline-2 has-[button[data-card-primary]:focus-visible]:outline-offset-3 has-[button[data-card-primary]:focus-visible]:outline-[#1e3a8a]"
      )}
    >
      {/* Ornamen Tempelan Papan di Puncak Bingkai (Tidak Menutup Poster) */}
      {isLiterasi ? (
        <MadingTapeStrip className="absolute -top-2 left-1/2 -translate-x-1/2 z-20" />
      ) : (
        <MadingPushPin
          tone={catStyle.pinTone}
          size="sm"
          className="absolute -top-2 left-1/2 -translate-x-1/2 z-20"
        />
      )}

      {/* Pita Identitas Rubrik Tipis */}
      <div
        aria-hidden="true"
        className={cn(
          "h-1 w-full rounded-t-[15px] bg-gradient-to-r",
          catStyle.accentBar
        )}
      />

      {/* Bingkai Poster 16:9 Rapi Bergaya Lembaran Tempel */}
      {post.gambarSampul ? (
        <div className="px-3.5 pt-3.5">
          <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-slate-200/80 bg-[#091424] shadow-[0_3px_10px_-6px_rgba(9,20,36,0.35)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.gambarSampul}
              alt={post.judul}
              className="block h-full w-full object-cover transition-all duration-300 group-hover:brightness-105"
            />
          </div>
        </div>
      ) : null}

      <div
        className={cn(
          "p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5",
          !post.gambarSampul && "pt-5 sm:pt-6"
        )}
      >
        <div className="space-y-2.5">
          {/* Baris Lencana Kategori dan Status */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
                catStyle.bg,
                catStyle.text,
                catStyle.border
              )}
            >
              <MadingCategoryIcon
                kategori={post.kategori}
                className="h-3 w-3"
              />
              {post.kategori}
            </span>

            {post.isPinned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                Disematkan
              </span>
            )}

            {post.broadcastedAt && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <MessageSquare className="h-2.5 w-2.5" aria-hidden="true" />
                Tersiar WA
              </span>
            )}

            {post.gambarPosterDetail && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100/90 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                <FileImage
                  className="h-2.5 w-2.5 text-[#1e3a8a]"
                  aria-hidden="true"
                />
                Poster Detail
              </span>
            )}

            {(showStatusBadge || post.status !== "Dipublikasikan") && (
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                  statusStyle.bg,
                  statusStyle.text,
                  statusStyle.border
                )}
              >
                {statusStyle.label}
              </span>
            )}
          </div>

          {/* Variasi Tata Letak Judul per Karakter Rubrik */}
          {isAgenda && post.tanggalAgenda && cal ? (
            <div className="flex items-start gap-3 pt-0.5">
              <div className="w-12 shrink-0 rounded-xl border border-[#1e3a8a]/80 bg-[#091424] text-white text-center overflow-hidden shadow-2xs">
                <div className="bg-amber-400 text-slate-950 text-[9px] font-extrabold uppercase tracking-wider py-0.5">
                  {cal.monthShort}
                </div>
                <p className="font-mono tabular-nums text-base font-extrabold leading-tight py-1">
                  {cal.day}
                </p>
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <MadingAgendaCountdownBadge
                  tanggalAgenda={post.tanggalAgenda}
                  todayWib={todayWib}
                />
                <h3 className="leading-snug">
                  <button
                    type="button"
                    data-card-primary
                    onClick={onOpen}
                    className="text-left text-sm sm:text-[15px] font-bold text-slate-900 group-hover:text-[#1e3a8a] transition-colors cursor-pointer line-clamp-2 focus-visible:outline-none after:absolute after:inset-0 after:z-0"
                  >
                    {post.judul}
                  </button>
                </h3>
              </div>
            </div>
          ) : (
            <h3 className="leading-snug">
              <button
                type="button"
                data-card-primary
                onClick={onOpen}
                className="text-left text-sm sm:text-[15px] font-bold text-slate-900 group-hover:text-[#1e3a8a] transition-colors cursor-pointer line-clamp-2 focus-visible:outline-none after:absolute after:inset-0 after:z-0"
              >
                {post.judul}
              </button>
            </h3>
          )}

          {/* Ringkasan dengan Sentuhan Tipografi Berbeda untuk Literasi */}
          {isLiterasi ? (
            <p className="text-xs text-slate-600 leading-relaxed line-clamp-3 border-l-2 border-emerald-300/90 pl-2.5">
              {post.ringkasan}
            </p>
          ) : (
            <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
              {post.ringkasan}
            </p>
          )}

          {/* Detail Lokasi Agenda */}
          {isAgenda && post.lokasiAgenda && (
            <div className="rounded-xl bg-amber-50/75 border border-amber-200/80 px-2.5 py-1.5 text-[11px] text-amber-900 flex items-center gap-1.5">
              <MapPin
                className="h-3.5 w-3.5 text-amber-700 shrink-0"
                aria-hidden="true"
              />
              <span className="truncate font-medium">{post.lokasiAgenda}</span>
            </div>
          )}

          {/* Pita Apresiasi Ringkas untuk Prestasi Sekolah */}
          {isPrestasi && (
            <div className="rounded-xl bg-violet-50/65 border border-violet-200/70 px-2.5 py-1.5 text-[11px] text-violet-900 flex items-center gap-1.5">
              <Sparkles
                className="h-3.5 w-3.5 text-amber-500 shrink-0"
                aria-hidden="true"
              />
              <span className="font-medium truncate">
                Kebanggaan warga sekolah
              </span>
            </div>
          )}

          {/* Catatan Revisi Moderator */}
          {post.status === "Ditolak" && post.catatanModerasi && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-2.5 py-2 text-[11px] text-rose-800 flex items-start gap-1.5">
              <AlertCircle
                className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span className="line-clamp-2">
                Catatan revisi: {post.catatanModerasi}
              </span>
            </div>
          )}
        </div>

        {/* Footer Identitas Penulis dan Aksi */}
        <footer className="space-y-2.5 pt-3 border-t border-slate-200/70">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 truncate font-medium text-slate-700">
              <User
                className={cn("h-3 w-3 shrink-0", catStyle.iconColor)}
                aria-hidden="true"
              />
              <span className="truncate">{post.authorName}</span>
            </span>
            <span className="font-mono tabular-nums text-[10px] shrink-0">
              {
                formatMadingTimestampWib(post.publishedAt || post.createdAt).split(
                  ","
                )[0]
              }
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span
              aria-hidden="true"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1e3a8a] group-hover:text-blue-700 transition-colors"
            >
              <Eye className="h-3.5 w-3.5" />
              Baca Artikel
              <ArrowUpRight className="h-3.5 w-3.5 opacity-70 group-hover:opacity-100 transition-opacity" />
            </span>

            <div className="flex items-center gap-1">
              {post.permissions.canBroadcast && (
                <button
                  type="button"
                  onClick={onBroadcast}
                  title="Siarkan Pengumuman ke WhatsApp"
                  aria-label={`Siarkan ${post.judul} ke WhatsApp`}
                  className="relative z-10 p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {post.permissions.canEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  title="Sunting"
                  aria-label={`Sunting ${post.judul}`}
                  className="relative z-10 p-1.5 rounded-lg text-slate-500 hover:text-[#1e3a8a] hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a8a]"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {post.permissions.canDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  title="Hapus"
                  aria-label={`Hapus ${post.judul}`}
                  className="relative z-10 p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </footer>
      </div>
    </article>
  );
}

export function MadingAgendaCard({
  post,
  isPast,
  todayWib,
  onOpen,
}: {
  post: MadingPostItem;
  isPast: boolean;
  todayWib: string;
  onOpen: () => void;
}) {
  const cal = parseAgendaCalendarParts(post.tanggalAgenda);

  return (
    <article
      className={cn(
        "mading-paper-card group relative rounded-2xl border p-4 sm:p-5 transition-all @container",
        "has-[button[data-card-primary]:focus-visible]:outline-2 has-[button[data-card-primary]:focus-visible]:outline-offset-3 has-[button[data-card-primary]:focus-visible]:outline-[#1e3a8a]",
        isPast
          ? "border-slate-200/90 bg-slate-50/75 hover:bg-white"
          : "mt-2 border-amber-200/80 bg-gradient-to-br from-white via-white to-amber-50/35 hover:border-amber-300"
      )}
    >
      {!isPast && (
        <MadingPushPin
          tone="amber"
          size="sm"
          className="absolute -top-2 left-8 z-20"
        />
      )}

      <div className="flex flex-col @[460px]:flex-row items-start gap-4">
        {/* Blok Sobekan Kalender */}
        <div
          className={cn(
            "w-16 sm:w-[70px] shrink-0 rounded-xl border text-center overflow-hidden shadow-2xs",
            isPast
              ? "bg-slate-100 border-slate-200 text-slate-600"
              : "bg-[#091424] border-[#1e3a8a] text-white"
          )}
        >
          <div
            className={cn(
              "text-[10px] font-extrabold uppercase tracking-wider py-1",
              isPast
                ? "bg-slate-200/90 text-slate-600"
                : "bg-amber-400 text-slate-950"
            )}
          >
            {cal.monthShort}
          </div>
          <div className="py-1.5 px-1">
            <p className="text-xl font-extrabold font-mono tabular-nums leading-none">
              {cal.day}
            </p>
            <p className="text-[10px] font-mono tabular-nums opacity-75 mt-1">
              {cal.year}
            </p>
          </div>
        </div>

        {/* Rincian Jadwal */}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <MadingAgendaCountdownBadge
              tanggalAgenda={post.tanggalAgenda}
              todayWib={todayWib}
            />
            {post.isPinned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                Disematkan
              </span>
            )}
            {post.gambarPosterDetail && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                <FileImage
                  className="h-2.5 w-2.5 text-[#1e3a8a]"
                  aria-hidden="true"
                />
                Poster Detail
              </span>
            )}
          </div>

          <h3 className="leading-snug">
            <button
              type="button"
              data-card-primary
              onClick={onOpen}
              className="text-left text-sm sm:text-[15px] font-bold text-slate-900 group-hover:text-[#1e3a8a] transition-colors cursor-pointer focus-visible:outline-none after:absolute after:inset-0 after:z-0"
            >
              {post.judul}
            </button>
          </h3>

          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
            {post.ringkasan}
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px] text-slate-600">
            {post.lokasiAgenda && (
              <span className="inline-flex items-center gap-1.5 font-medium min-w-0">
                <MapPin
                  className="h-3.5 w-3.5 text-amber-600 shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate">{post.lokasiAgenda}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-slate-500">
              <User className="h-3 w-3 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="truncate">{post.authorName}</span>
            </span>
          </div>
        </div>

        {/* Pratinjau Thumbnail Poster Agenda */}
        {post.gambarSampul && (
          <div className="w-full @[460px]:w-36 shrink-0">
            <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-slate-200/80 bg-[#091424] shadow-2xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={post.gambarSampul}
                alt={post.judul}
                className={cn(
                  "block h-full w-full object-cover transition-all duration-300 group-hover:brightness-105",
                  isPast && "opacity-85 saturate-75"
                )}
              />
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

export function MadingModerationCard({
  post,
  isApproving,
  onOpen,
  onQuickApprove,
}: {
  post: MadingPostItem;
  isApproving: boolean;
  onOpen: () => void;
  onQuickApprove: () => void;
}) {
  const statusStyle = getMadingStatusStyle(post.status);

  return (
    <article
      className={cn(
        "mading-paper-card group relative rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 hover:border-blue-300/90 transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4",
        "has-[button[data-card-primary]:focus-visible]:outline-2 has-[button[data-card-primary]:focus-visible]:outline-offset-3 has-[button[data-card-primary]:focus-visible]:outline-[#1e3a8a]"
      )}
    >
      <div className="flex flex-col sm:flex-row items-start gap-4 min-w-0 flex-1">
        {/* Pratinjau Poster Karya Siswa */}
        {post.gambarSampul ? (
          <div className="w-full sm:w-36 shrink-0">
            <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-slate-200/85 bg-[#091424] shadow-2xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={post.gambarSampul}
                alt={post.judul}
                className="block h-full w-full object-cover"
              />
            </div>
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="hidden sm:flex w-36 aspect-video shrink-0 rounded-xl border border-dashed border-slate-200 bg-slate-50 items-center justify-center text-slate-400"
          >
            <FileImage className="h-5 w-5" />
          </div>
        )}

        <div className="space-y-2 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                statusStyle.bg,
                statusStyle.text,
                statusStyle.border
              )}
            >
              {statusStyle.label}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
              <User className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              {post.authorName}
            </span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] text-slate-500">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {formatMadingTimestampWib(post.createdAt)}
            </span>
          </div>

          <h3 className="leading-snug">
            <button
              type="button"
              data-card-primary
              onClick={onOpen}
              className="text-left text-sm sm:text-base font-bold text-slate-900 group-hover:text-[#1e3a8a] transition-colors cursor-pointer focus-visible:outline-none after:absolute after:inset-0 after:z-0"
            >
              {post.judul}
            </button>
          </h3>

          <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
            {post.ringkasan}
          </p>

          {post.status === "Ditolak" && post.catatanModerasi && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-800 flex items-start gap-1.5">
              <AlertCircle
                className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>Catatan revisi: {post.catatanModerasi}</span>
            </div>
          )}
        </div>
      </div>

      <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onOpen}
          aria-label={`Tinjau lengkap ${post.judul}`}
          className="rounded-xl gap-1.5 text-xs cursor-pointer"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Tinjau Lengkap
        </Button>

        {post.permissions.canModerate && (
          <Button
            type="button"
            size="sm"
            disabled={isApproving}
            onClick={onQuickApprove}
            aria-label={`Setujui dan terbitkan ${post.judul}`}
            className="rounded-xl gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs cursor-pointer"
          >
            {isApproving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Setujui
          </Button>
        )}
      </div>
    </article>
  );
}
