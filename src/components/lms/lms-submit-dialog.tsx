"use client";

import { useEffect, useId, useState } from "react";
import {
  Clock,
  FileText,
  Upload,
  Loader2,
  Trash2,
  Download,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Award,
  Link2,
  Eye,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  LMS_ACCEPT_ATTRIBUTE,
  LMS_MAX_FILE_BYTES,
  evaluateSubmissionDeadline,
  formatFileSize,
  formatWibDateTime,
  type LmsAssignmentDto,
  type LmsStorageProvider,
} from "@/lib/lms";

interface LmsSubmitDialogProps {
  assignment: LmsAssignmentDto | null;
  studentKelas?: string;
  readOnlyStudent?: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitted: () => void;
}

export function LmsSubmitDialog({
  assignment,
  studentKelas,
  readOnlyStudent = false,
  onOpenChange,
  onSubmitted,
}: LmsSubmitDialogProps) {
  const idPrefix = useId();
  const [catatanSiswa, setCatatanSiswa] = useState("");
  const [tautanJawaban, setTautanJawaban] = useState("");
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [storageProvider, setStorageProvider] =
    useState<LmsStorageProvider | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!assignment) return;
    const sub = assignment.mySubmission;
    setCatatanSiswa(sub?.catatanSiswa || "");
    setTautanJawaban(sub?.tautanJawaban || "");
    setFileUrl(sub?.fileUrl || null);
    setFileName(sub?.fileName || null);
    setFileSize(sub?.fileSize || null);
    setStorageProvider(sub?.storageProvider || null);
  }, [assignment]);

  if (!assignment) {
    return (
      <Dialog open={false} onOpenChange={onOpenChange}>
        <DialogContent />
      </Dialog>
    );
  }

  const sub = assignment.mySubmission || null;
  const isGraded = sub?.status === "Dinilai";
  const isDifferentClass = Boolean(
    studentKelas && assignment.kelas !== studentKelas
  );
  const deadlineEval = evaluateSubmissionDeadline({
    batasWaktu: assignment.batasWaktu,
    izinkanTerlambat: assignment.izinkanTerlambat,
    status: assignment.status,
  });
  const canEditSubmission =
    !readOnlyStudent &&
    !isDifferentClass &&
    !isGraded &&
    deadlineEval.canSubmit;
  const isAttachmentPreviewable = Boolean(
    assignment.lampiranNama &&
      /\.(pdf|jpg|jpeg|png)$/i.test(assignment.lampiranNama)
  );
  const isSubmissionFilePreviewable = Boolean(
    fileName && /\.(pdf|jpg|jpeg|png)$/i.test(fileName)
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > LMS_MAX_FILE_BYTES) {
      toast.error("Ukuran berkas jawaban maksimal 4 MB");
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("purpose", "submission");
      fd.append("file", file);
      const res = await fetch("/api/lms/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal mengunggah berkas jawaban");
        return;
      }
      setFileUrl(data.fileUrl);
      setFileName(data.fileName);
      setFileSize(data.fileSize);
      setStorageProvider(data.storageProvider);
      toast.success("Berkas jawaban berhasil diunggah");
    } catch {
      toast.error("Terjadi gangguan jaringan saat mengunggah berkas");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSubmission) return;

    if (!fileUrl && !tautanJawaban.trim() && !catatanSiswa.trim()) {
      toast.error(
        "Lengkapi minimal salah satu: berkas jawaban, tautan jawaban, atau catatan pengerjaan"
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/lms/assignments/${assignment.id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          catatanSiswa: catatanSiswa.trim() || null,
          tautanJawaban: tautanJawaban.trim() || null,
          fileUrl,
          fileName,
          fileSize,
          storageProvider: fileUrl ? storageProvider || "LOCAL" : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal mengumpulkan jawaban tugas");
        return;
      }
      toast.success(
        sub
          ? "Jawaban tugas berhasil diperbarui"
          : "Jawaban tugas berhasil dikumpulkan"
      );
      onOpenChange(false);
      onSubmitted();
    } catch {
      toast.error("Gagal menghubungi server saat mengirim jawaban");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={Boolean(assignment)}
      onOpenChange={(next) => {
        if (!submitting && !uploading) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-2xl rounded-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <span className="inline-flex items-center rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
              {assignment.mapel}
            </span>
            <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              Skor Maksimal{" "}
              <span className="ml-1 font-mono tabular-nums">
                {assignment.skorMaksimal}
              </span>
            </span>
          </div>
          <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
            {assignment.judul}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Guru pengampu: {assignment.teacherName}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-1">
          {/* Info Tenggat Waktu */}
          <div
            className={
              deadlineEval.isPastDeadline && !deadlineEval.canSubmit
                ? "flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-rose-800"
                : deadlineEval.isPastDeadline
                  ? "flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-amber-800"
                  : "flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-[#1e3a8a]"
            }
          >
            <Clock className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold">
                Batas Waktu:{" "}
                <span className="font-mono tabular-nums">
                  {formatWibDateTime(assignment.batasWaktu)}
                </span>
              </p>
              <p className="opacity-90 mt-0.5">{deadlineEval.remainingLabel}</p>
            </div>
          </div>

          {/* Instruksi Guru */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <p className="text-xs font-semibold text-slate-800">
              Instruksi Pengerjaan
            </p>
            <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
              {assignment.instruksi}
            </p>

            {assignment.lampiranUrl && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 pt-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-[#1e3a8a] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">
                      {assignment.lampiranNama || "Lampiran Soal"}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      {formatFileSize(assignment.lampiranSize)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isAttachmentPreviewable && (
                    <a
                      href={`${assignment.lampiranUrl}?inline=1`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors"
                    >
                      <Eye className="h-3 w-3" />
                      Pratinjau
                    </a>
                  )}
                  <a
                    href={assignment.lampiranUrl}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1e3a8a] hover:bg-[#172554] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors"
                  >
                    <Download className="h-3 w-3" />
                    Unduh Soal
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Hasil Penilaian bila sudah dinilai */}
          {isGraded && sub && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-800">
                  <Award className="h-4 w-4 shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wide">
                    Hasil Penilaian Guru
                  </span>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-emerald-800">
                  {sub.nilai}{" "}
                  <span className="text-xs font-medium text-emerald-700">
                    dari {assignment.skorMaksimal}
                  </span>
                </div>
              </div>
              {sub.umpanBalik && (
                <p className="text-xs sm:text-sm text-emerald-900 bg-white/80 rounded-lg border border-emerald-200/80 p-3 leading-relaxed">
                  {sub.umpanBalik}
                </p>
              )}
              <p className="text-[11px] text-emerald-700">
                Dinilai oleh {sub.gradedBy || assignment.teacherName} pada{" "}
                <span className="font-mono tabular-nums">
                  {formatWibDateTime(sub.gradedAt)}
                </span>
              </p>
            </div>
          )}

          {/* Status Pengumpulan Saat Ini */}
          {sub && !isGraded && (
            <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-[#1e3a8a]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Jawaban terakhir dikumpulkan pada{" "}
                <span className="font-mono tabular-nums font-semibold">
                  {formatWibDateTime(sub.submittedAt)}
                </span>
                {sub.isLate ? " (Terlambat)" : ""}.
                {canEditSubmission
                  ? " Anda masih dapat memperbarui jawaban sebelum dinilai guru."
                  : ""}
              </span>
            </div>
          )}

          {/* Form Jawaban */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Unggah Berkas Jawaban
                  </p>
                  <p
                    id={`${idPrefix}-sub-file-help`}
                    className="text-[11px] text-slate-500 mt-0.5"
                  >
                    Format: PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, JPG, PNG.
                    Maksimal 4 MB.
                  </p>
                </div>
                {canEditSubmission && (
                  <label className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a8a] hover:bg-[#172554] px-3 py-2 text-xs font-semibold text-white transition-colors cursor-pointer">
                    {uploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>{uploading ? "Mengunggah..." : "Pilih Berkas"}</span>
                    <input
                      type="file"
                      accept={LMS_ACCEPT_ATTRIBUTE}
                      aria-describedby={`${idPrefix}-sub-file-help`}
                      disabled={uploading}
                      onChange={handleFileUpload}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>

              {fileUrl ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/40 px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="h-4 w-4 text-[#1e3a8a] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">
                        {fileName || "Berkas jawaban"}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {formatFileSize(fileSize)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {isSubmissionFilePreviewable && (
                      <a
                        href={`${fileUrl}?inline=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3 w-3" />
                        Pratinjau
                      </a>
                    )}
                    <a
                      href={fileUrl}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3 w-3" />
                      Unduh
                    </a>
                    {canEditSubmission && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => {
                          setFileUrl(null);
                          setFileName(null);
                          setFileSize(null);
                          setStorageProvider(null);
                        }}
                        aria-label="Hapus berkas jawaban"
                        className="text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  Belum ada berkas jawaban yang dilampirkan.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-link`} className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5 text-slate-400" />
                Tautan Jawaban Eksternal (Opsional)
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id={`${idPrefix}-link`}
                  name="tautanJawaban"
                  type="url"
                  disabled={!canEditSubmission}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={tautanJawaban}
                  onChange={(e) => setTautanJawaban(e.target.value)}
                  placeholder="https://drive.google.com/... atau tautan dokumen Anda"
                  className="rounded-xl h-10 text-sm font-mono"
                />
                {tautanJawaban && (
                  <a
                    href={tautanJawaban}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 h-10 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Buka
                  </a>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-note`} className="text-xs font-semibold text-slate-700">
                Catatan atau Jawaban Teks
              </Label>
              <Textarea
                id={`${idPrefix}-note`}
                name="catatanSiswa"
                rows={4}
                disabled={!canEditSubmission}
                maxLength={5000}
                value={catatanSiswa}
                onChange={(e) => setCatatanSiswa(e.target.value)}
                placeholder="Tuliskan ringkasan jawaban atau keterangan tambahan untuk guru pengampu..."
                className="rounded-xl text-sm leading-relaxed"
              />
            </div>

            {!canEditSubmission && !isGraded && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {readOnlyStudent
                    ? "Akun siswa sedang berstatus nonaktif sehingga pengumpulan tugas tidak tersedia."
                    : isDifferentClass
                      ? "Tugas ini berasal dari kelas Anda sebelumnya sehingga hanya dapat dilihat sebagai riwayat."
                      : "Pengumpulan tugas sudah tidak dapat dilakukan karena batas waktu berakhir atau tugas telah ditutup."}
                </span>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting || uploading}
                onClick={() => onOpenChange(false)}
                className="rounded-xl cursor-pointer"
              >
                Tutup
              </Button>
              {canEditSubmission && (
                <Button
                  type="submit"
                  disabled={submitting || uploading}
                  className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
                >
                  {submitting && (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  )}
                  {sub ? "Perbarui Jawaban" : "Kumpulkan Tugas"}
                </Button>
              )}
            </DialogFooter>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
