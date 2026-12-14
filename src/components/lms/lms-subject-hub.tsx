"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  GraduationCap,
  Loader2,
  Search,
  Award,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  formatWibDateTime,
  type LmsStudentSubjectCard,
  type LmsTeacherSubjectCard,
} from "@/lib/lms";

const CARD_ACCENTS = [
  {
    bar: "from-[#1e3a8a] to-blue-500",
    iconBg: "bg-blue-50 text-[#1e3a8a] border-blue-200/80",
    progress: "bg-[#1e3a8a]",
    hoverBorder: "hover:border-blue-300",
  },
  {
    bar: "from-emerald-700 to-teal-500",
    iconBg: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    progress: "bg-emerald-600",
    hoverBorder: "hover:border-emerald-300",
  },
  {
    bar: "from-indigo-700 to-sky-500",
    iconBg: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
    progress: "bg-indigo-600",
    hoverBorder: "hover:border-indigo-300",
  },
  {
    bar: "from-amber-600 to-orange-400",
    iconBg: "bg-amber-50 text-amber-700 border-amber-200/80",
    progress: "bg-amber-500",
    hoverBorder: "hover:border-amber-300",
  },
  {
    bar: "from-cyan-700 to-sky-500",
    iconBg: "bg-cyan-50 text-cyan-800 border-cyan-200/80",
    progress: "bg-cyan-600",
    hoverBorder: "hover:border-cyan-300",
  },
  {
    bar: "from-slate-800 to-blue-700",
    iconBg: "bg-slate-100 text-slate-800 border-slate-200",
    progress: "bg-slate-700",
    hoverBorder: "hover:border-slate-300",
  },
] as const;

function getCardAccent(index: number) {
  return CARD_ACCENTS[index % CARD_ACCENTS.length];
}

interface CommonHubProps {
  selectedPeriode: string;
  availablePeriodes: string[];
  onPeriodeChange: (periode: string) => void;
  refreshing?: boolean;
  onSelectSubject: (mapel: string) => void;
}

interface TeacherHubProps extends CommonHubProps {
  mode: "guru";
  cards: LmsTeacherSubjectCard[];
  classes: string[];
  selectedKelas: string;
  onKelasChange: (kelas: string) => void;
}

interface StudentHubProps extends CommonHubProps {
  mode: "siswa";
  cards: LmsStudentSubjectCard[];
  studentClass?: string | null;
}

export type LmsSubjectHubProps = TeacherHubProps | StudentHubProps;

export function LmsSubjectHub(props: LmsSubjectHubProps) {
  const [searchQuery, setSearchQuery] = useState("");

  const filteredTeacherCards = useMemo(() => {
    if (props.mode !== "guru") return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return props.cards;
    return props.cards.filter(
      (c) =>
        c.mapel.toLowerCase().includes(q) ||
        c.classes.some((cls) => cls.toLowerCase().includes(q))
    );
  }, [props, searchQuery]);

  const filteredStudentCards = useMemo(() => {
    if (props.mode !== "siswa") return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return props.cards;
    return props.cards.filter(
      (c) =>
        c.mapel.toLowerCase().includes(q) ||
        (c.teacherName || "").toLowerCase().includes(q)
    );
  }, [props, searchQuery]);

  const totalVisible =
    props.mode === "guru"
      ? filteredTeacherCards.length
      : filteredStudentCards.length;

  return (
    <div>
      {/* Toolbar Filter di Atas Grid Kartu Mapel */}
      <search className="p-4 sm:p-5 border-b border-slate-100 flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="space-y-0.5">
          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            {props.mode === "guru"
              ? "Pilih Mata Pelajaran yang Diampu"
              : props.studentClass
                ? `Daftar Mata Pelajaran Kelas ${props.studentClass}`
                : "Pilih Mata Pelajaran"}
          </h2>
          <p className="text-xs text-slate-500">
            {props.mode === "guru"
              ? "Klik salah satu kartu mata pelajaran untuk membuka materi, daftar tugas, serta penilaian dan rekap."
              : "Klik salah satu kartu mata pelajaran untuk melihat materi, tugas aktif, serta riwayat nilai."}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <div className="relative sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              type="search"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                props.mode === "guru"
                  ? "Cari mapel atau kelas..."
                  : "Cari mapel atau guru..."
              }
              className="pl-9 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <Select
              value={props.selectedPeriode || "all"}
              onValueChange={(v) => props.onPeriodeChange(v || "all")}
            >
              <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 sm:w-44 cursor-pointer">
                <SelectValue placeholder="Periode" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua Periode</SelectItem>
                {props.availablePeriodes.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {props.mode === "guru" && props.classes.length > 1 && (
              <Select
                value={props.selectedKelas}
                onValueChange={(v) => props.onKelasChange(v || "all")}
              >
                <SelectTrigger className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 sm:w-36 cursor-pointer">
                  <SelectValue placeholder="Kelas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Kelas</SelectItem>
                  {props.classes.map((cls) => (
                    <SelectItem key={cls} value={cls}>
                      Kelas {cls}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
      </search>

      {props.refreshing && (
        <div className="px-5 py-2 bg-blue-50/70 border-b border-blue-100 flex items-center gap-2 text-xs text-[#1e3a8a]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Memperbarui ringkasan progres mata pelajaran...
        </div>
      )}

      <div className="p-4 sm:p-5">
        {totalVisible === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="Mata Pelajaran Tidak Ditemukan"
            description={
              searchQuery.trim()
                ? "Tidak ada mata pelajaran yang cocok dengan kata kunci pencarian Anda."
                : props.mode === "guru"
                  ? "Belum ada mata pelajaran pada kelas atau periode yang dipilih."
                  : "Belum ada daftar mata pelajaran kurikulum yang terdaftar untuk kelas Anda."
            }
          />
        ) : props.mode === "guru" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredTeacherCards.map((card, idx) => {
              const accent = getCardAccent(idx);
              const visibleClasses = card.classes.slice(0, 4);
              const extraClasses = Math.max(0, card.classes.length - 4);

              return (
                <button
                  key={card.mapel}
                  type="button"
                  onClick={() => props.onSelectSubject(card.mapel)}
                  className={`group text-left rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1e3a8a] ${accent.hoverBorder}`}
                >
                  <div className={`h-1.5 w-full bg-gradient-to-r ${accent.bar}`} />

                  <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 ${accent.iconBg}`}
                          >
                            <BookOpen className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-[#1e3a8a] transition-colors truncate">
                              {card.mapel}
                            </h3>
                            <p className="text-[11px] text-slate-500">
                              {card.classes.length} kelas diampu
                            </p>
                          </div>
                        </div>

                        {card.menungguDinilai > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 shrink-0">
                            <Clock className="h-3 w-3" />
                            {card.menungguDinilai} Perlu Dinilai
                          </span>
                        ) : card.totalTugas > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 shrink-0">
                            <CheckCircle2 className="h-3 w-3" />
                            Terpantau
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 shrink-0">
                            Belum Ada Tugas
                          </span>
                        )}
                      </div>

                      {/* Daftar Kelas Diampu */}
                      <div className="flex flex-wrap gap-1.5">
                        {visibleClasses.map((cls) => (
                          <span
                            key={cls}
                            className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200/80 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                          >
                            Kelas {cls}
                          </span>
                        ))}
                        {extraClasses > 0 && (
                          <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                            +{extraClasses} kelas lain
                          </span>
                        )}
                      </div>

                      {/* 3 Metrik Ringkas */}
                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50/90 border border-slate-100 p-2.5">
                        <div className="space-y-0.5">
                          <span className="text-[10px] font-medium text-slate-500 flex items-center gap-1">
                            <FileText className="h-3 w-3 text-slate-400" />
                            Materi
                          </span>
                          <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                            {card.totalMateri}
                          </p>
                        </div>
                        <div className="space-y-0.5 border-l border-slate-200/80 pl-2.5">
                          <span className="text-[10px] font-medium text-slate-500 flex items-center gap-1">
                            <ClipboardList className="h-3 w-3 text-slate-400" />
                            Tugas Aktif
                          </span>
                          <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                            {card.tugasAktif}
                            <span className="text-[10px] font-normal text-slate-400 ml-1">
                              dari {card.totalTugas}
                            </span>
                          </p>
                        </div>
                        <div className="space-y-0.5 border-l border-slate-200/80 pl-2.5">
                          <span className="text-[10px] font-medium text-slate-500 flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-400" />
                            Dinilai
                          </span>
                          <p
                            className={`text-sm font-bold font-mono tabular-nums ${
                              card.menungguDinilai > 0
                                ? "text-amber-700"
                                : "text-emerald-700"
                            }`}
                          >
                            {card.menungguDinilai > 0
                              ? `${card.menungguDinilai} tunggu`
                              : "Tuntas"}
                          </p>
                        </div>
                      </div>

                      {/* Bar Progres Pengumpulan */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 font-medium">
                            Tingkat Pengumpulan Siswa
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-slate-800">
                            {card.tingkatPengumpulanPersen}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${accent.progress}`}
                            style={{
                              width: `${Math.min(100, card.tingkatPengumpulanPersen)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Footer Kartu */}
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                        {card.lastUpdatedAt
                          ? formatWibDateTime(card.lastUpdatedAt)
                          : "Belum ada materi atau tugas"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1e3a8a] shrink-0">
                        Buka Mapel
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredStudentCards.map((card, idx) => {
              const accent = getCardAccent(idx);
              const completionPct =
                card.totalTugas > 0
                  ? Math.min(
                      100,
                      Math.round((card.tugasTerkumpul / card.totalTugas) * 100)
                    )
                  : 0;

              return (
                <button
                  key={card.mapel}
                  type="button"
                  onClick={() => props.onSelectSubject(card.mapel)}
                  className={`group text-left rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1e3a8a] ${accent.hoverBorder}`}
                >
                  <div className={`h-1.5 w-full bg-gradient-to-r ${accent.bar}`} />

                  <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 ${accent.iconBg}`}
                          >
                            <GraduationCap className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-[#1e3a8a] transition-colors truncate">
                              {card.mapel}
                            </h3>
                            <p className="text-[11px] text-slate-500 truncate">
                              {card.teacherName || "Guru Mata Pelajaran"}
                            </p>
                          </div>
                        </div>

                        {card.tugasBelumDikumpulkan > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 shrink-0">
                            <Clock className="h-3 w-3" />
                            {card.tugasBelumDikumpulkan} Tugas Baru
                          </span>
                        ) : card.totalTugas > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 shrink-0">
                            <CheckCircle2 className="h-3 w-3" />
                            Selesai
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 shrink-0">
                            Belum Ada Tugas
                          </span>
                        )}
                      </div>

                      {/* 3 Metrik Ringkas */}
                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50/90 border border-slate-100 p-2.5">
                        <div className="space-y-0.5">
                          <span className="text-[10px] font-medium text-slate-500 flex items-center gap-1">
                            <FileText className="h-3 w-3 text-slate-400" />
                            Materi
                          </span>
                          <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                            {card.totalMateri}
                          </p>
                        </div>
                        <div className="space-y-0.5 border-l border-slate-200/80 pl-2.5">
                          <span className="text-[10px] font-medium text-slate-500 flex items-center gap-1">
                            <ClipboardList className="h-3 w-3 text-slate-400" />
                            Belum Kumpul
                          </span>
                          <p
                            className={`text-sm font-bold font-mono tabular-nums ${
                              card.tugasBelumDikumpulkan > 0
                                ? "text-amber-700"
                                : "text-emerald-700"
                            }`}
                          >
                            {card.tugasBelumDikumpulkan}
                          </p>
                        </div>
                        <div className="space-y-0.5 border-l border-slate-200/80 pl-2.5">
                          <span className="text-[10px] font-medium text-slate-500 flex items-center gap-1">
                            <Award className="h-3 w-3 text-slate-400" />
                            Rata-rata
                          </span>
                          <p className="text-sm font-bold font-mono tabular-nums text-emerald-700">
                            {card.rataRataNilai !== null
                              ? card.rataRataNilai
                              : "-"}
                          </p>
                        </div>
                      </div>

                      {/* Bar Progres Ketuntasan Tugas */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 font-medium">
                            Ketuntasan Tugas
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-slate-800">
                            {card.tugasTerkumpul} dari {card.totalTugas} tugas
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${accent.progress}`}
                            style={{ width: `${completionPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Footer Kartu */}
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                        {card.lastUpdatedAt
                          ? formatWibDateTime(card.lastUpdatedAt)
                          : "Belum ada aktivitas"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1e3a8a] shrink-0">
                        Masuk Mapel
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
