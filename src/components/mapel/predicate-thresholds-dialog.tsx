"use client";

import { useEffect, useMemo, useState } from "react";
import { Award, RotateCcw, Loader2, Calculator } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DEFAULT_KKM_FALLBACK,
  DEFAULT_PREDICATE_THRESHOLDS,
  evaluatePredicateTier,
  sanitizeKkmInput,
  validatePredicateThresholds,
  type PredicateThresholds,
} from "@/lib/erapor-utils";

interface PredicateThresholdsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialThresholds?: PredicateThresholds;
  defaultKkm?: number;
  onSaved?: (next: PredicateThresholds) => void;
}

export function PredicateThresholdsDialog({
  open,
  onOpenChange,
  initialThresholds,
  defaultKkm = DEFAULT_KKM_FALLBACK,
  onSaved,
}: PredicateThresholdsDialogProps) {
  const [minA, setMinA] = useState(String(DEFAULT_PREDICATE_THRESHOLDS.minA));
  const [minB, setMinB] = useState(String(DEFAULT_PREDICATE_THRESHOLDS.minB));
  const [minC, setMinC] = useState(String(DEFAULT_PREDICATE_THRESHOLDS.minC));
  const [simScore, setSimScore] = useState("85");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialThresholds) {
      setMinA(String(initialThresholds.minA));
      setMinB(String(initialThresholds.minB));
      setMinC(String(initialThresholds.minC));
      return;
    }
    setLoading(true);
    fetch("/api/academic/predikat")
      .then((r) => r.json())
      .then((json) => {
        const t: PredicateThresholds =
          json?.thresholds || DEFAULT_PREDICATE_THRESHOLDS;
        setMinA(String(t.minA));
        setMinB(String(t.minB));
        setMinC(String(t.minC));
      })
      .catch(() => {
        setMinA(String(DEFAULT_PREDICATE_THRESHOLDS.minA));
        setMinB(String(DEFAULT_PREDICATE_THRESHOLDS.minB));
        setMinC(String(DEFAULT_PREDICATE_THRESHOLDS.minC));
      })
      .finally(() => setLoading(false));
  }, [open, initialThresholds]);

  const validation = useMemo(
    () => validatePredicateThresholds({ minA, minB, minC }),
    [minA, minB, minC]
  );

  const previewThresholds = validation.valid
    ? validation.data
    : DEFAULT_PREDICATE_THRESHOLDS;

  const simResult = useMemo(() => {
    const trimmed = simScore.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 100) return null;
    return evaluatePredicateTier(num, defaultKkm, previewThresholds);
  }, [simScore, defaultKkm, previewThresholds]);

  const handleResetDefault = () => {
    setMinA(String(DEFAULT_PREDICATE_THRESHOLDS.minA));
    setMinB(String(DEFAULT_PREDICATE_THRESHOLDS.minB));
    setMinC(String(DEFAULT_PREDICATE_THRESHOLDS.minC));
  };

  const handleSave = async () => {
    if (!validation.valid) {
      toast.error(validation.error);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/academic/predikat", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validation.data),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan batas nilai predikat");
      }
      toast.success(
        json.message || "Batas nilai predikat sekolah berhasil diperbarui"
      );
      onSaved?.(validation.data);
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan batas predikat"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Award className="h-4.5 w-4.5 text-amber-600" />
            Pengaturan Batas Nilai Predikat (A, B, C, D)
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            Atur nilai minimal tiap predikat secara fleksibel. Perubahan langsung
            berlaku pada perhitungan predikat mata pelajaran dan predikat umum
            E-Rapor seluruh siswa.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            Memuat standar predikat aktif...
          </div>
        ) : (
          <div className="space-y-4 py-1">
            {/* 3 Input Batas Minimal */}
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label
                  htmlFor="predikat-min-a"
                  className="text-xs font-semibold text-emerald-800"
                >
                  Minimal A
                </Label>
                <Input
                  id="predikat-min-a"
                  type="text"
                  inputMode="numeric"
                  value={minA}
                  onChange={(e) => setMinA(sanitizeKkmInput(e.target.value))}
                  placeholder="90"
                  className="h-10 font-mono text-base font-bold text-center"
                />
                <p className="text-[11px] text-slate-500 text-center">
                  Sangat Baik
                </p>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="predikat-min-b"
                  className="text-xs font-semibold text-blue-800"
                >
                  Minimal B
                </Label>
                <Input
                  id="predikat-min-b"
                  type="text"
                  inputMode="numeric"
                  value={minB}
                  onChange={(e) => setMinB(sanitizeKkmInput(e.target.value))}
                  placeholder="80"
                  className="h-10 font-mono text-base font-bold text-center"
                />
                <p className="text-[11px] text-slate-500 text-center">Baik</p>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="predikat-min-c"
                  className="text-xs font-semibold text-amber-800"
                >
                  Minimal C
                </Label>
                <Input
                  id="predikat-min-c"
                  type="text"
                  inputMode="numeric"
                  value={minC}
                  onChange={(e) => setMinC(sanitizeKkmInput(e.target.value))}
                  placeholder="75"
                  className="h-10 font-mono text-base font-bold text-center"
                />
                <p className="text-[11px] text-slate-500 text-center">Cukup</p>
              </div>
            </div>

            {!validation.valid && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {validation.error}
              </p>
            )}

            {/* Pratinjau Skala Predikat Aktif (4 Baris Jelas A ke D + Sorotan Uji Coba) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  Pratinjau Skala Nilai Aktif
                </p>
                {!validation.valid ? (
                  <span className="text-[11px] font-medium text-rose-700">
                    Perbaiki urutan batas nilai
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Berlaku untuk nilai 0 sampai 100
                  </span>
                )}
              </div>

              <div
                className={`divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-white overflow-hidden transition-opacity ${
                  validation.valid ? "opacity-100" : "opacity-50"
                }`}
              >
                {(
                  [
                    {
                      grade: "A" as const,
                      label: "Sangat Baik",
                      range: `${previewThresholds.minA} sampai 100`,
                      status: "Tuntas",
                      badgeClass:
                        "bg-emerald-600 text-white",
                      activeRowClass:
                        "bg-emerald-50/80 ring-1 ring-inset ring-emerald-300",
                      statusClass:
                        "text-emerald-700 bg-emerald-50 border-emerald-200",
                    },
                    {
                      grade: "B" as const,
                      label: "Baik",
                      range: `${previewThresholds.minB} sampai ${previewThresholds.minA - 1},99`,
                      status: "Tuntas",
                      badgeClass:
                        "bg-blue-600 text-white",
                      activeRowClass:
                        "bg-blue-50/80 ring-1 ring-inset ring-blue-300",
                      statusClass:
                        "text-blue-700 bg-blue-50 border-blue-200",
                    },
                    {
                      grade: "C" as const,
                      label: "Cukup",
                      range: `${previewThresholds.minC} sampai ${previewThresholds.minB - 1},99`,
                      status: "Tuntas",
                      badgeClass:
                        "bg-amber-500 text-white",
                      activeRowClass:
                        "bg-amber-50/80 ring-1 ring-inset ring-amber-300",
                      statusClass:
                        "text-amber-800 bg-amber-50 border-amber-200",
                    },
                    {
                      grade: "D" as const,
                      label: "Perlu Bimbingan",
                      range: `Di bawah ${previewThresholds.minC}`,
                      status: "Belum Tuntas",
                      badgeClass:
                        "bg-rose-600 text-white",
                      activeRowClass:
                        "bg-rose-50/80 ring-1 ring-inset ring-rose-300",
                      statusClass:
                        "text-rose-700 bg-rose-50 border-rose-200",
                    },
                  ] as const
                ).map((tier) => {
                  const isMatched =
                    validation.valid && simResult?.predikat === tier.grade;
                  return (
                    <div
                      key={tier.grade}
                      className={`px-3 py-2 flex items-center justify-between gap-3 text-xs transition-colors ${
                        isMatched ? tier.activeRowClass : "bg-white"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${tier.badgeClass}`}
                        >
                          {tier.grade}
                        </span>
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900">
                            {tier.label}
                          </span>
                          {isMatched && simScore.trim() && (
                            <span className="ml-2 inline-flex items-center rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                              Nilai {simScore}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums text-xs font-semibold text-slate-700">
                          {tier.range}
                        </span>
                        <span
                          className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${tier.statusClass}`}
                        >
                          {tier.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-600 leading-relaxed">
                Catatan: Bila nilai berada di bawah KKM khusus suatu mata
                pelajaran (KKM default saat ini {defaultKkm}), status otomatis
                menjadi{" "}
                <strong className="text-slate-800">Belum Tuntas (D)</strong>.
              </p>
            </div>

            {/* Simulator Cepat */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-blue-600 shrink-0" />
                <Label
                  htmlFor="sim-score"
                  className="text-xs font-medium text-slate-700 whitespace-nowrap"
                >
                  Uji Coba Nilai:
                </Label>
                <Input
                  id="sim-score"
                  type="text"
                  inputMode="numeric"
                  value={simScore}
                  onChange={(e) => setSimScore(sanitizeKkmInput(e.target.value))}
                  className="h-8 w-16 text-center font-mono text-xs font-bold"
                />
              </div>
              {simResult ? (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500">Hasil:</span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md font-bold border ${
                      simResult.predikat === "A"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : simResult.predikat === "B"
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : simResult.predikat === "C"
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                    }`}
                  >
                    {simResult.predikat} ({simResult.kategori})
                  </span>
                </div>
              ) : (
                <span className="text-[11px] text-slate-500">
                  Masukkan angka 0 sampai 100
                </span>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleResetDefault}
            disabled={saving || loading}
            className="gap-1.5 text-xs cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Standar (90, 80, 75)
          </Button>
          <div className="flex items-center gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={saving}
              className="text-xs cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={saving || loading || !validation.valid}
              className="gap-1.5 bg-[#0d1e38] hover:bg-[#163056] text-white text-xs cursor-pointer"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan Batas Predikat
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
