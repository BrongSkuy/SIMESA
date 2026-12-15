"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StudentEvaluationFormDialog } from "@/components/evaluations/student-evaluation-form-dialog";
import { cn } from "@/lib/utils";
import {
  formatEvaluationDateId,
  formatEvaluationDateRange,
  type StudentEvaluationTargetItem,
  type StudentEvaluationTargetsPayload,
} from "@/lib/evaluations";

function getInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "GR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function StudentEvaluationView() {
  const [data, setData] = useState<StudentEvaluationTargetsPayload | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTarget, setActiveTarget] =
    useState<StudentEvaluationTargetItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const loadTargets = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch("/api/evaluations/my-targets", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal memuat daftar evaluasi guru");
      }
      setData(json as StudentEvaluationTargetsPayload);
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : "Gagal memuat daftar evaluasi guru";
      toast.error(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  const canFillNow =
    data?.windowStatus === "OPEN" &&
    data?.student?.status === "aktif" &&
    Boolean(data?.activePeriod) &&
    (data?.questions.length ?? 0) > 0;

  const stats = [
    {
      label: "Periode Aktif",
      value: data?.activePeriod ? data.activePeriod.periodeAkademik : "Tutup",
      sublabel: data?.statusJadwal || "Belum Dijadwalkan",
      tone: (data?.windowStatus === "OPEN" ? "emerald" : "amber") as
        | "emerald"
        | "amber",
    },
    {
      label: "Guru Mata Pelajaran",
      value: data?.summary.totalTarget ?? 0,
      sublabel: data?.student ? `Kelas ${data.student.kelas}` : "Profil Siswa",
      tone: "default" as const,
    },
    {
      label: "Sudah Dinilai",
      value: data?.summary.sudahDinilai ?? 0,
      sublabel: `${data?.summary.belumDinilai ?? 0} menunggu pengisian`,
      tone: "blue" as const,
    },
    {
      label: "Progres Pengisian",
      value: `${data?.summary.persentaseSelesai ?? 0}%`,
      sublabel:
        data && data.summary.totalTarget > 0 && data.summary.belumDinilai === 0
          ? "Seluruh evaluasi tuntas"
          : "Partisipasi Anda berharga",
      tone: (data &&
      data.summary.totalTarget > 0 &&
      data.summary.belumDinilai === 0
        ? "emerald"
        : "amber") as "emerald" | "amber",
    },
  ];

  return (
    <ModulePageShell
      title="Evaluasi Pengajaran Guru"
      description="Berikan umpan balik objektif dan konstruktif untuk meningkatkan mutu pembelajaran di kelas Anda secara anonim."
      icon={Star}
      theme="royal"
      stats={stats}
      actions={
        <button
          type="button"
          onClick={() => void loadTargets(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-all cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            className={cn("w-3.5 h-3.5", refreshing && "animate-spin")}
          />
          Muat Ulang
        </button>
      }
    >
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#1e3a8a]" />
          <p className="text-xs text-slate-500">
            Memuat daftar guru pengajar kelas Anda...
          </p>
        </div>
      ) : !data?.student ? (
        <div className="p-6">
          <EmptyState
            icon={ClipboardCheck}
            title="Profil Siswa Tidak Ditemukan"
            description="Akun Anda belum terhubung dengan profil siswa aktif. Hubungi administrator sekolah untuk pemeriksaan data."
          />
        </div>
      ) : (
        <div className="p-4 sm:p-6 space-y-5">
          {/* Banner Jaminan Privasi + Info Periode */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            <div className="lg:col-span-7 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xs sm:text-sm font-bold text-emerald-950">
                  Identitas Anda Dilindungi Sepenuhnya (Anonim)
                </h2>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  Sistem memisahkan bukti pengisian dari nilai maupun saran yang
                  Anda kirim. Guru dan sekolah hanya dapat melihat hasil agregat
                  setelah minimal 3 siswa mengirimkan evaluasi.
                </p>
              </div>
            </div>

            <div
              className={cn(
                "lg:col-span-5 rounded-2xl border p-4 flex items-start gap-3",
                data.windowStatus === "OPEN"
                  ? "border-indigo-200 bg-indigo-50/60"
                  : "border-amber-200 bg-amber-50/70"
              )}
            >
              <div
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                  data.windowStatus === "OPEN"
                    ? "bg-indigo-100 text-indigo-700"
                    : "bg-amber-100 text-amber-700"
                )}
              >
                <CalendarClock className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                    {data.activePeriod?.namaPeriode || "Belum Ada Periode Aktif"}
                  </h2>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {data.windowMessage}
                </p>
                {data.activePeriod && (
                  <p className="text-[11px] font-mono text-slate-500">
                    Jadwal:{" "}
                    {formatEvaluationDateRange(
                      data.activePeriod.tanggalMulai,
                      data.activePeriod.tanggalSelesai
                    )}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Deskripsi Periode bila tersedia */}
          {data.activePeriod?.deskripsi && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600 leading-relaxed">
              {data.activePeriod.deskripsi}
            </div>
          )}

          {/* Peringatan akun nonaktif */}
          {data.student.status !== "aktif" && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 font-medium">
              Status akun siswa Anda sedang nonaktif sehingga pengisian kuesioner
              evaluasi baru tidak tersedia.
            </div>
          )}

          {/* Progres Bar */}
          {data.summary.totalTarget > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  Progres Evaluasi Guru Kelas {data.student.kelas}
                </span>
                <span className="font-mono font-bold text-indigo-700 tabular-nums">
                  {data.summary.sudahDinilai} dari {data.summary.totalTarget}{" "}
                  selesai ({data.summary.persentaseSelesai}%)
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    data.summary.belumDinilai === 0
                      ? "bg-emerald-600"
                      : "bg-indigo-600"
                  )}
                  style={{ width: `${data.summary.persentaseSelesai}%` }}
                />
              </div>
            </div>
          )}

          {/* Daftar Kartu Guru & Mapel */}
          {data.targets.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="Belum Ada Daftar Guru untuk Kelas Anda"
              description={`Belum ditemukan penugasan guru mata pelajaran aktif untuk kelas ${data.student.kelas}. Hubungi administrator kurikulum jika daftar ini belum sesuai.`}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.targets.map((target) => {
                const done = target.sudahDinilai;
                return (
                  <div
                    key={`${target.teacherId}::${target.mapel}`}
                    className={cn(
                      "rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-all",
                      done
                        ? "border-emerald-200/90 bg-emerald-50/30"
                        : "border-slate-200 bg-white hover:border-indigo-200 hover:shadow-sm"
                    )}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={cn(
                              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-bold text-xs border",
                              done
                                ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                : "bg-indigo-50 text-indigo-800 border-indigo-200"
                            )}
                          >
                            {getInitials(target.teacherName)}
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-slate-900 truncate">
                              {target.teacherName}
                            </h3>
                            <p className="text-[11px] font-mono text-slate-500">
                              NIP {target.teacherNip}
                            </p>
                          </div>
                        </div>

                        {done ? (
                          <Badge
                            variant="outline"
                            className="bg-emerald-50 text-emerald-700 border-emerald-200 shrink-0 gap-1 text-[11px]"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Sudah Dinilai
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="bg-amber-50 text-amber-800 border-amber-200 shrink-0 text-[11px]"
                          >
                            Belum Dinilai
                          </Badge>
                        )}
                      </div>

                      <div className="rounded-xl bg-slate-50/80 border border-slate-100 px-3 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <BookOpen className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {target.mapel}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0">
                          Kelas {target.kelas}
                        </span>
                      </div>
                    </div>

                    <div className="pt-1">
                      {done ? (
                        <div className="flex items-center justify-between text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200/70 rounded-xl px-3 py-2">
                          <span className="font-medium">
                            Evaluasi anonim tercatat
                          </span>
                          <span className="font-mono">
                            {formatEvaluationDateId(target.submittedAt)}
                          </span>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          disabled={!canFillNow}
                          onClick={() => {
                            setActiveTarget(target);
                            setFormOpen(true);
                          }}
                          className="w-full rounded-xl bg-[#0c1229] hover:bg-[#161e42] text-white cursor-pointer disabled:opacity-50"
                        >
                          <Star className="w-3.5 h-3.5 mr-1.5 text-amber-300" />
                          {canFillNow
                            ? "Mulai Evaluasi"
                            : "Pengisian Belum Dibuka"}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {data?.activePeriod && (
        <StudentEvaluationFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          periodId={data.activePeriod.id}
          periodName={data.activePeriod.namaPeriode}
          target={activeTarget}
          questions={data.questions}
          onSubmitted={() => void loadTargets(true)}
        />
      )}
    </ModulePageShell>
  );
}
