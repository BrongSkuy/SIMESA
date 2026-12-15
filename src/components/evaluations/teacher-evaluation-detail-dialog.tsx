"use client";

import {
  Lock,
  MessageSquareQuote,
  ShieldCheck,
  Star,
  Users,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  MIN_ANONYMITY_RESPONDENTS,
  getEvaluationAspectStyle,
  getEvaluationPredicateBadgeClass,
  type TeacherEvaluationReportItem,
} from "@/lib/evaluations";

interface TeacherEvaluationDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teacher: TeacherEvaluationReportItem | null;
  periodLabel: string;
}

export function TeacherEvaluationDetailDialog({
  open,
  onOpenChange,
  teacher,
  periodLabel,
}: TeacherEvaluationDetailDialogProps) {
  if (!teacher) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-2xl">
        <DialogHeader className="px-5 sm:px-6 pt-5 pb-4 border-b border-slate-100 bg-slate-50/70 shrink-0">
          <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
            <div className="space-y-1">
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                {teacher.teacherName}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                NIP {teacher.teacherNip}, Pengampu{" "}
                {teacher.mapelList.length > 0
                  ? teacher.mapelList.join(", ")
                  : "Belum mengampu mata pelajaran"}{" "}
                pada {periodLabel}
              </DialogDescription>
            </div>

            {teacher.isAnonymityProtected ? (
              <Badge
                variant="outline"
                className="bg-amber-50 text-amber-800 border-amber-200 gap-1 text-xs"
              >
                <Lock className="w-3 h-3" />
                Privasi Terkunci
              </Badge>
            ) : (
              <div className="flex items-center gap-2">
                <div className="rounded-xl bg-[#0c1229] text-white px-3 py-1.5 flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                  <span className="font-mono text-sm font-bold tabular-nums">
                    {teacher.rataRataSkor?.toFixed(2) ?? "-"}
                  </span>
                  <span className="text-[10px] text-indigo-200">dari 5.00</span>
                </div>
                {teacher.predikat && (
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-semibold",
                      getEvaluationPredicateBadgeClass(teacher.predikat)
                    )}
                  >
                    {teacher.predikat}
                  </Badge>
                )}
              </div>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
          {/* Statistik Responden */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <span className="text-[11px] text-slate-500 block">
                Total Responden
              </span>
              <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                {teacher.totalResponden} dari {teacher.targetEvaluasi}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <span className="text-[11px] text-slate-500 block">
                Tingkat Partisipasi
              </span>
              <span className="font-mono text-base font-bold text-indigo-700 tabular-nums">
                {teacher.persentasePartisipasi}%
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <span className="text-[11px] text-slate-500 block">
                Saran Anonim Masuk
              </span>
              <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                {teacher.isAnonymityProtected
                  ? "Terkunci"
                  : `${teacher.saranAnonim.length} masukan`}
              </span>
            </div>
          </div>

          {teacher.isAnonymityProtected ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 text-center space-y-2">
              <div className="mx-auto w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-bold text-amber-900">
                Rincian Skor dan Saran Masih Dilindungi Privasi
              </h4>
              <p className="text-xs text-amber-800 max-w-md mx-auto leading-relaxed">
                Saat ini baru tercatat{" "}
                <span className="font-mono font-bold">
                  {teacher.totalResponden}
                </span>{" "}
                dari minimal{" "}
                <span className="font-mono font-bold">
                  {MIN_ANONYMITY_RESPONDENTS}
                </span>{" "}
                responden. Skor rata-rata, rincian aspek, dan saran anonim akan
                otomatis terbuka setelah minimal {MIN_ANONYMITY_RESPONDENTS}{" "}
                siswa mengirimkan evaluasi.
              </p>
            </div>
          ) : (
            <>
              {/* Skor 4 Aspek */}
              {teacher.aspectScores && (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Profil Skor Empat Aspek Pengajaran
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {teacher.aspectScores.map((a) => {
                      const style = getEvaluationAspectStyle(a.aspek);
                      const pct =
                        a.rataRata !== null ? (a.rataRata / 5) * 100 : 0;
                      return (
                        <div
                          key={a.aspek}
                          className="rounded-xl border border-slate-200 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800">
                              {a.aspek}
                            </span>
                            <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                              {a.rataRata !== null ? a.rataRata.toFixed(2) : "-"}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all",
                                style.barClass
                              )}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Rincian per Mapel dan Kelas */}
              {teacher.segments.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      Rincian per Mata Pelajaran dan Kelas
                    </h4>
                  </div>
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <Table>
                      <TableHeader className="bg-slate-50/70">
                        <TableRow>
                          <TableHead className="text-xs">
                            Mata Pelajaran
                          </TableHead>
                          <TableHead className="text-xs text-center">
                            Kelas
                          </TableHead>
                          <TableHead className="text-xs text-center">
                            Responden
                          </TableHead>
                          <TableHead className="text-xs text-center">
                            Skor
                          </TableHead>
                          <TableHead className="text-xs">
                            Status Privasi
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {teacher.segments.map((seg) => (
                          <TableRow key={`${seg.mapel}::${seg.kelas}`}>
                            <TableCell className="text-xs font-medium text-slate-800">
                              {seg.mapel}
                            </TableCell>
                            <TableCell className="text-xs text-center font-mono">
                              {seg.kelas}
                            </TableCell>
                            <TableCell className="text-xs text-center font-mono tabular-nums">
                              {seg.totalResponden} dari {seg.targetSiswa}
                            </TableCell>
                            <TableCell className="text-xs text-center font-mono font-bold tabular-nums">
                              {seg.isProtected
                                ? "Terkunci"
                                : seg.rataRataSkor?.toFixed(2) ?? "-"}
                            </TableCell>
                            <TableCell className="text-xs">
                              {seg.isProtected ? (
                                <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 font-medium">
                                  <Lock className="w-3 h-3" />
                                  {seg.suppressionReason ===
                                  "PERLINDUNGAN_SELISIH"
                                    ? "Perlindungan Selisih Privasi"
                                    : `Menunggu ${MIN_ANONYMITY_RESPONDENTS} Responden`}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                                  <ShieldCheck className="w-3 h-3" />
                                  Terbuka ({seg.predikat})
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              {/* Rincian per Pertanyaan */}
              {teacher.questionScores && teacher.questionScores.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Rata-Rata per Butir Pertanyaan
                  </h4>
                  <div className="space-y-2">
                    {teacher.questionScores.map((q) => (
                      <div
                        key={q.questionId}
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/40 px-3.5 py-2.5"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">
                            Pertanyaan {q.urutan} ({q.aspek})
                          </span>
                          <p className="text-xs text-slate-700 leading-relaxed">
                            {q.pertanyaan}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-900 bg-white border border-slate-200 rounded-lg px-2 py-1 shrink-0 tabular-nums">
                          {q.rataRata !== null ? q.rataRata.toFixed(2) : "-"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Saran Anonim */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <MessageSquareQuote className="w-3.5 h-3.5" />
                  Saran dan Masukan Anonim ({teacher.saranAnonim.length})
                </h4>
                {teacher.saranAnonim.length === 0 ? (
                  <p className="text-xs text-slate-500 rounded-xl border border-dashed border-slate-200 p-4 text-center">
                    Belum ada saran tertulis yang dikirimkan siswa pada periode
                    ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {teacher.saranAnonim.map((saran, idx) => (
                      <div
                        key={`${teacher.teacherId}-saran-${idx}`}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-xs text-slate-700 leading-relaxed"
                      >
                        <p>&ldquo;{saran}&rdquo;</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
