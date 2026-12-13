"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
  Save,
  AlertCircle,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { downloadStyledExcel } from "@/lib/excel-styled";
import {
  buildLmsGradesExportConfig,
  formatFileSize,
  formatWibDateTime,
  type LmsAssignmentDto,
  type LmsStudentSubmissionRow,
} from "@/lib/lms";

interface LmsGradingDialogProps {
  assignment: LmsAssignmentDto | null;
  readOnly?: boolean;
  onOpenChange: (open: boolean) => void;
  onGraded: () => void;
}

interface SubmissionsPayload {
  assignment: LmsAssignmentDto;
  totalSiswaKelas: number;
  submittedCount: number;
  gradedCount: number;
  lateCount: number;
  rows: LmsStudentSubmissionRow[];
}

export function LmsGradingDialog({
  assignment,
  readOnly = false,
  onOpenChange,
  onGraded,
}: LmsGradingDialogProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SubmissionsPayload | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [draftScores, setDraftScores] = useState<Record<string, string>>({});
  const [draftFeedbacks, setDraftFeedbacks] = useState<Record<string, string>>(
    {}
  );
  const [savingId, setSavingId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadSubmissions = useCallback(async (assignmentId: string) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/lms/assignments/${assignmentId}/submissions`
      );
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Gagal memuat data pengumpulan siswa");
        return;
      }
      setData(json as SubmissionsPayload);
      const nextScores: Record<string, string> = {};
      const nextFeedbacks: Record<string, string> = {};
      for (const row of (json as SubmissionsPayload).rows) {
        if (row.submission) {
          nextScores[row.submission.id] =
            row.submission.nilai !== null && row.submission.nilai !== undefined
              ? String(row.submission.nilai)
              : "";
          nextFeedbacks[row.submission.id] = row.submission.umpanBalik || "";
        }
      }
      setDraftScores(nextScores);
      setDraftFeedbacks(nextFeedbacks);
    } catch {
      toast.error("Gagal menghubungi server saat memuat daftar pengumpulan");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (assignment?.id) {
      setSearch("");
      setStatusFilter("all");
      void loadSubmissions(assignment.id);
    } else {
      setData(null);
    }
  }, [assignment?.id, loadSubmissions]);

  const handleSaveGrade = async (submissionId: string) => {
    if (!data || readOnly) return;
    const rawScore = (draftScores[submissionId] ?? "").trim();
    if (rawScore === "") {
      toast.error("Masukkan angka nilai terlebih dahulu");
      return;
    }
    const numScore = Number(rawScore);
    if (
      !Number.isFinite(numScore) ||
      numScore < 0 ||
      numScore > data.assignment.skorMaksimal
    ) {
      toast.error(
        `Nilai harus berada di rentang 0 sampai ${data.assignment.skorMaksimal}`
      );
      return;
    }

    setSavingId(submissionId);
    try {
      const res = await fetch(`/api/lms/submissions/${submissionId}/grade`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nilai: numScore,
          umpanBalik: (draftFeedbacks[submissionId] || "").trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Gagal menyimpan nilai siswa");
        return;
      }
      toast.success("Nilai dan umpan balik siswa berhasil disimpan");
      await loadSubmissions(data.assignment.id);
      onGraded();
    } catch {
      toast.error("Terjadi kesalahan jaringan saat menyimpan nilai");
    } finally {
      setSavingId(null);
    }
  };

  const handleExportExcel = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const sheetCfg = buildLmsGradesExportConfig({
        assignment: data.assignment,
        rows: data.rows,
      });
      const safeTitle = data.assignment.judul
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 40);
      await downloadStyledExcel(
        `Nilai_LMS_${data.assignment.kelas}_${safeTitle}.xlsx`,
        [sheetCfg]
      );
      toast.success("Rekap nilai tugas berhasil diunduh");
    } catch {
      toast.error("Gagal mengekspor rekap nilai tugas ke Excel");
    } finally {
      setExporting(false);
    }
  };

  const filteredRows = (data?.rows || []).filter((row) => {
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      row.namaLengkap.toLowerCase().includes(q) ||
      row.nis.toLowerCase().includes(q);
    if (!matchSearch) return false;

    if (statusFilter === "all") return true;
    if (statusFilter === "belum") return !row.submission;
    if (statusFilter === "menunggu")
      return Boolean(row.submission && row.submission.status !== "Dinilai");
    if (statusFilter === "dinilai")
      return Boolean(row.submission && row.submission.status === "Dinilai");
    if (statusFilter === "terlambat")
      return Boolean(row.submission && row.submission.isLate);
    return true;
  });

  return (
    <Dialog open={Boolean(assignment)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl rounded-2xl max-h-[92vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {assignment && (
                  <>
                    <span className="inline-flex items-center rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                      Kelas {assignment.kelas}
                    </span>
                    <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {assignment.mapel}
                    </span>
                    <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-mono tabular-nums text-slate-600">
                      Skor Maksimal {assignment.skorMaksimal}
                    </span>
                  </>
                )}
              </div>
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                Penilaian Pengumpulan: {assignment?.judul}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Tenggat WIB:{" "}
                <span className="font-mono tabular-nums">
                  {formatWibDateTime(assignment?.batasWaktu)}
                </span>
                {data && (
                  <>
                    {" "}
                    | Terkumpul{" "}
                    <span className="font-mono tabular-nums font-semibold text-slate-700">
                      {data.submittedCount}
                    </span>{" "}
                    dari{" "}
                    <span className="font-mono tabular-nums font-semibold text-slate-700">
                      {data.totalSiswaKelas}
                    </span>{" "}
                    siswa | Dinilai{" "}
                    <span className="font-mono tabular-nums font-semibold text-emerald-700">
                      {data.gradedCount}
                    </span>
                  </>
                )}
              </DialogDescription>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!data || exporting}
              onClick={handleExportExcel}
              className="rounded-xl border-slate-200 text-xs font-semibold cursor-pointer"
            >
              {exporting ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />
              )}
              Ekspor Nilai Excel
            </Button>
          </div>
        </DialogHeader>

        {/* Filter Bar */}
        <search className="flex flex-col sm:flex-row gap-2.5 py-2 border-y border-slate-100 shrink-0">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              type="search"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama siswa atau NIS..."
              className="pl-9 h-9 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
            />
          </div>
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v || "all")}
          >
            <SelectTrigger className="w-full sm:w-52 h-9 rounded-xl bg-slate-50 border-slate-200 text-xs cursor-pointer">
              <SelectValue placeholder="Filter status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua Status Siswa</SelectItem>
              <SelectItem value="menunggu">Menunggu Dinilai</SelectItem>
              <SelectItem value="dinilai">Sudah Dinilai</SelectItem>
              <SelectItem value="belum">Belum Mengumpulkan</SelectItem>
              <SelectItem value="terlambat">Mengumpulkan Terlambat</SelectItem>
            </SelectContent>
          </Select>
        </search>

        {/* Tabel Pengumpulan */}
        <div
          tabIndex={0}
          role="region"
          aria-label="Daftar pengumpulan jawaban tugas siswa"
          className="flex-1 min-h-0 overflow-auto rounded-xl border border-slate-200"
        >
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-[#1e3a8a]" />
              <p className="text-xs font-medium">
                Memuat daftar pengumpulan siswa...
              </p>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="py-14 text-center text-xs text-slate-500">
              Tidak ada data siswa yang cocok dengan filter saat ini.
            </div>
          ) : (
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-slate-50">
                <TableRow>
                  <TableHead className="text-xs font-semibold text-slate-600 min-w-[180px]">
                    Siswa
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600 min-w-[140px]">
                    Status
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600 min-w-[210px]">
                    Jawaban dan Berkas
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600 w-[105px]">
                    Nilai
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600 min-w-[200px]">
                    Umpan Balik Guru
                  </TableHead>
                  {!readOnly && (
                    <TableHead className="text-xs font-semibold text-slate-600 text-right w-[90px]">
                      Aksi
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((row) => {
                  const sub = row.submission;
                  return (
                    <TableRow
                      key={row.studentId}
                      className="hover:bg-slate-50/90 align-top"
                    >
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="text-xs sm:text-sm font-semibold text-slate-900">
                            {row.namaLengkap}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-mono tabular-nums text-slate-500">
                              NIS {row.nis}
                            </span>
                            {row.isTransferredClass && (
                              <span className="inline-flex items-center rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                Pindah ke {row.kelasSaatIni}
                              </span>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        {!sub ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                            <AlertCircle className="h-3 w-3" />
                            Belum Kumpul
                          </span>
                        ) : sub.status === "Dinilai" ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Dinilai
                            </span>
                            {sub.isLate && (
                              <span className="block text-[10px] font-medium text-amber-700">
                                Dikumpulkan terlambat
                              </span>
                            )}
                            <p className="text-[10px] font-mono tabular-nums text-slate-400">
                              {formatWibDateTime(sub.submittedAt)}
                            </p>
                          </div>
                        ) : sub.isLate ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                              <Clock className="h-3 w-3" />
                              Terlambat
                            </span>
                            <p className="text-[10px] font-mono tabular-nums text-slate-400">
                              {formatWibDateTime(sub.submittedAt)}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#1e3a8a]">
                              <CheckCircle2 className="h-3 w-3" />
                              Terkumpul
                            </span>
                            <p className="text-[10px] font-mono tabular-nums text-slate-400">
                              {formatWibDateTime(sub.submittedAt)}
                            </p>
                          </div>
                        )}
                      </TableCell>

                      <TableCell>
                        {!sub ? (
                          <span className="text-xs text-slate-400 italic">
                            Belum ada jawaban
                          </span>
                        ) : (
                          <div className="space-y-1.5 text-xs">
                            {sub.fileUrl && (
                              <div className="flex flex-wrap items-center gap-1">
                                <a
                                  href={sub.fileUrl}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 px-2.5 py-1 text-[11px] font-semibold text-[#1e3a8a] max-w-[220px]"
                                >
                                  <FileText className="h-3.5 w-3.5 shrink-0" />
                                  <span className="truncate">
                                    {sub.fileName || "Unduh Berkas"}
                                  </span>
                                  <span className="text-[10px] font-mono text-blue-700/80 shrink-0">
                                    ({formatFileSize(sub.fileSize)})
                                  </span>
                                  <Download className="h-3 w-3 shrink-0" />
                                </a>
                                {sub.fileName &&
                                  /\.(pdf|jpg|jpeg|png)$/i.test(sub.fileName) && (
                                    <a
                                      href={`${sub.fileUrl}?inline=1`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title="Pratinjau berkas di tab baru"
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700"
                                    >
                                      <Eye className="h-3 w-3" />
                                      Lihat
                                    </a>
                                  )}
                              </div>
                            )}
                            {sub.tautanJawaban && (
                              <div>
                                <a
                                  href={sub.tautanJawaban}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline break-all"
                                >
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                  Buka Tautan Jawaban
                                </a>
                              </div>
                            )}
                            {sub.catatanSiswa && (
                              <p className="text-[11px] text-slate-600 whitespace-pre-wrap line-clamp-3 leading-relaxed">
                                {sub.catatanSiswa}
                              </p>
                            )}
                          </div>
                        )}
                      </TableCell>

                      <TableCell>
                        {!sub ? (
                          <span className="text-xs font-mono text-slate-400">
                            -
                          </span>
                        ) : readOnly ? (
                          <span className="text-xs font-mono tabular-nums font-semibold text-slate-800">
                            {sub.nilai !== null ? sub.nilai : "-"}
                          </span>
                        ) : (
                          <Input
                            type="number"
                            inputMode="decimal"
                            step="0.5"
                            min={0}
                            max={data?.assignment.skorMaksimal || 100}
                            value={draftScores[sub.id] ?? ""}
                            onChange={(e) =>
                              setDraftScores((prev) => ({
                                ...prev,
                                [sub.id]: e.target.value,
                              }))
                            }
                            aria-label={`Nilai untuk ${row.namaLengkap}`}
                            placeholder="0"
                            className="h-8 w-20 rounded-lg text-xs font-mono tabular-nums text-center"
                          />
                        )}
                      </TableCell>

                      <TableCell>
                        {!sub ? (
                          <span className="text-xs text-slate-400">-</span>
                        ) : readOnly ? (
                          <p className="text-xs text-slate-600">
                            {sub.umpanBalik || "-"}
                          </p>
                        ) : (
                          <Input
                            type="text"
                            value={draftFeedbacks[sub.id] ?? ""}
                            onChange={(e) =>
                              setDraftFeedbacks((prev) => ({
                                ...prev,
                                [sub.id]: e.target.value,
                              }))
                            }
                            aria-label={`Umpan balik untuk ${row.namaLengkap}`}
                            placeholder="Catatan apresiasi atau perbaikan..."
                            className="h-8 rounded-lg text-xs"
                          />
                        )}
                      </TableCell>

                      {!readOnly && (
                        <TableCell className="text-right">
                          {sub && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={savingId === sub.id}
                              onClick={() => handleSaveGrade(sub.id)}
                              className="h-8 rounded-lg bg-[#1e3a8a] hover:bg-[#172554] text-white px-2.5 text-xs cursor-pointer"
                            >
                              {savingId === sub.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <>
                                  <Save className="mr-1 h-3 w-3" />
                                  Simpan
                                </>
                              )}
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>

        <DialogFooter className="pt-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-xl cursor-pointer"
          >
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
