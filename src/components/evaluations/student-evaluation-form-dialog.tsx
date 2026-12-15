"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Send,
  ShieldCheck,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { cn } from "@/lib/utils";
import {
  EVALUATION_ASPECTS,
  LIKERT_SCALE_OPTIONS,
  getEvaluationAspectStyle,
  type EvaluationAspect,
  type EvaluationQuestionItem,
  type StudentEvaluationTargetItem,
} from "@/lib/evaluations";

interface StudentEvaluationFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  periodId: string;
  periodName: string;
  target: StudentEvaluationTargetItem | null;
  questions: EvaluationQuestionItem[];
  onSubmitted: () => void;
}

export function StudentEvaluationFormDialog({
  open,
  onOpenChange,
  periodId,
  periodName,
  target,
  questions,
  onSubmitted,
}: StudentEvaluationFormDialogProps) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [saranAnonim, setSaranAnonim] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAnswers({});
    setSaranAnonim("");
    setConfirmOpen(false);
  }, [open, target?.teacherId, target?.mapel]);

  const groupedQuestions = useMemo(() => {
    const groups: Array<{
      aspek: EvaluationAspect;
      items: EvaluationQuestionItem[];
    }> = [];
    for (const aspek of EVALUATION_ASPECTS) {
      const items = questions
        .filter((q) => q.aspek === aspek)
        .sort((a, b) => a.urutan - b.urutan);
      if (items.length > 0) {
        groups.push({ aspek, items });
      }
    }
    return groups;
  }, [questions]);

  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;
  const totalQuestions = questions.length;
  const isComplete = totalQuestions > 0 && answeredCount === totalQuestions;
  const progressPct =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  const handleRequestSubmit = () => {
    if (!isComplete) {
      toast.error(
        `Harap lengkapi seluruh ${totalQuestions} pertanyaan sebelum mengirim evaluasi.`
      );
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (!target || !isComplete) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/evaluations/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evaluationPeriodId: periodId,
          teacherId: target.teacherId,
          mapel: target.mapel,
          answers: questions.map((q) => ({
            questionId: q.id,
            skor: answers[q.id],
          })),
          saranAnonim: saranAnonim.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengirimkan evaluasi pengajaran");
      }

      toast.success(
        `Evaluasi untuk ${target.teacherName} (${target.mapel}) berhasil dikirim secara anonim.`
      );
      setConfirmOpen(false);
      onOpenChange(false);
      onSubmitted();
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : "Gagal mengirimkan evaluasi pengajaran";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!target) return null;

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!submitting) onOpenChange(next);
        }}
      >
        <DialogContent className="sm:max-w-3xl max-h-[92vh] flex flex-col p-0 overflow-hidden rounded-2xl">
          {/* Header */}
          <DialogHeader className="px-5 sm:px-6 pt-5 pb-4 border-b border-slate-100 bg-slate-50/70 shrink-0">
            <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
              <div className="space-y-1">
                <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-500 fill-amber-400 shrink-0" />
                  <span>Evaluasi Pengajaran Guru</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">
                    {target.teacherName}
                  </span>{" "}
                  untuk mata pelajaran{" "}
                  <span className="font-semibold text-indigo-700">
                    {target.mapel}
                  </span>{" "}
                  di kelas {target.kelas} ({periodName})
                </DialogDescription>
              </div>
              <div className="text-right">
                <span className="font-mono text-xs font-bold text-indigo-700 tabular-nums">
                  {answeredCount} dari {totalQuestions} terjawab
                </span>
                <div className="w-32 h-1.5 rounded-full bg-slate-200 overflow-hidden mt-1">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[11px] text-emerald-800">
              <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
              <span>
                <strong>Jaminan Anonimitas:</strong> Nama, NIS, dan akun Anda
                tidak pernah disimpan bersama skor maupun saran. Guru dan pihak
                sekolah tidak dapat melihat siapa pengirim penilaian ini.
              </span>
            </div>
          </DialogHeader>

          {/* Body Scrollable */}
          <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
            {/* Panduan Skala */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-semibold text-slate-700 mb-2">
                Panduan Skala Penilaian:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {LIKERT_SCALE_OPTIONS.map((opt) => (
                  <div
                    key={opt.value}
                    className="rounded-lg bg-white border border-slate-200/80 px-2 py-1.5 text-center"
                  >
                    <span className="font-mono text-xs font-bold text-indigo-700 block">
                      {opt.value}
                    </span>
                    <span className="text-[10px] font-medium text-slate-600 block">
                      {opt.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Pertanyaan per 4 Aspek */}
            {groupedQuestions.map((group) => {
              const aspectStyle = getEvaluationAspectStyle(group.aspek);
              return (
                <div key={group.aspek} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold",
                        aspectStyle.badge
                      )}
                    >
                      {group.aspek}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono">
                      {group.items.filter((q) => Boolean(answers[q.id])).length}{" "}
                      dari {group.items.length}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {group.items.map((q) => {
                      const selectedVal = answers[q.id];
                      return (
                        <div
                          key={q.id}
                          className={cn(
                            "rounded-xl border p-3.5 sm:p-4 transition-colors",
                            selectedVal
                              ? "border-indigo-200 bg-indigo-50/20"
                              : "border-slate-200 bg-white"
                          )}
                        >
                          <div className="flex items-start gap-2.5 mb-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-[11px] font-bold text-slate-700">
                              {q.urutan}
                            </span>
                            <p className="text-xs sm:text-sm font-medium text-slate-800 leading-relaxed flex-1">
                              {q.pertanyaan}
                            </p>
                            {selectedVal && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            )}
                          </div>

                          <div
                            role="radiogroup"
                            aria-label={`Skor untuk pertanyaan ${q.urutan}`}
                            className="grid grid-cols-5 gap-1.5 sm:gap-2"
                          >
                            {LIKERT_SCALE_OPTIONS.map((opt) => {
                              const active = selectedVal === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={active}
                                  onClick={() =>
                                    setAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: opt.value,
                                    }))
                                  }
                                  className={cn(
                                    "flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-500",
                                    active
                                      ? "bg-[#0c1229] text-white border-[#0c1229] shadow-xs"
                                      : "bg-slate-50/70 text-slate-700 border-slate-200 hover:bg-indigo-50/60 hover:border-indigo-300"
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "font-mono text-sm font-bold leading-none",
                                      active ? "text-amber-300" : "text-slate-800"
                                    )}
                                  >
                                    {opt.value}
                                  </span>
                                  <span
                                    className={cn(
                                      "text-[10px] mt-1 font-medium text-center leading-tight hidden sm:block",
                                      active
                                        ? "text-indigo-100"
                                        : "text-slate-500"
                                    )}
                                  >
                                    {opt.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Saran Anonim Opsional */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="eval-saran-anonim"
                  className="text-xs font-semibold text-slate-800"
                >
                  Saran dan Masukan Konstruktif (Opsional dan Anonim)
                </Label>
                <span className="text-[11px] font-mono text-slate-400">
                  {saranAnonim.trim().length} dari 600
                </span>
              </div>
              <Textarea
                id="eval-saran-anonim"
                value={saranAnonim}
                onChange={(e) => setSaranAnonim(e.target.value)}
                rows={3}
                maxLength={600}
                placeholder="Tuliskan apresiasi atau saran perbaikan pembelajaran secara sopan dan membangun..."
                className="rounded-xl text-xs sm:text-sm resize-none"
              />
              <p className="text-[11px] text-slate-500">
                Hindari menuliskan nama pribadi Anda di dalam kolom saran agar
                identitas tetap sepenuhnya terjaga.
              </p>
            </div>
          </div>

          {/* Footer */}
          <DialogFooter className="px-5 sm:px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 shrink-0 flex flex-row items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500 hidden sm:block">
              {isComplete
                ? "Seluruh pertanyaan sudah terjawab. Evaluasi siap dikirim."
                : `Masih ada ${totalQuestions - answeredCount} pertanyaan yang belum diisi.`}
            </p>
            <div className="flex items-center gap-2 ml-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
                className="rounded-xl cursor-pointer"
              >
                Batal
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!isComplete || submitting}
                onClick={handleRequestSubmit}
                className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                )}
                Kirim Evaluasi Anonim
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        variant="default"
        title="Konfirmasi Pengiriman Evaluasi Anonim"
        description={`Evaluasi untuk ${target.teacherName} pada mata pelajaran ${target.mapel} bersifat final dan tidak dapat diubah setelah dikirim karena sistem tidak menyimpan identitas pengirim bersama jawaban. Lanjutkan pengiriman?`}
        confirmLabel="Ya, Kirim Sekarang"
        cancelLabel="Periksa Lagi"
        loading={submitting}
        onConfirm={handleConfirmSubmit}
      />
    </>
  );
}
