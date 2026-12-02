"use client";

import { useState, useEffect } from "react";
import {
  Settings2,
  Save,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface SpkCriteria {
  id: string;
  namaKriteria: string;
  bobot: number;
  tipe: "Otomatis" | "Manual";
  deskripsi: string | null;
}

export default function AdminSpkPage() {
  const { access } = useModuleAccess();
  const canEditSpk = access.canEditSpkConfig;
  const [criteria, setCriteria] = useState<SpkCriteria[]>([]);
  const [initialCriteria, setInitialCriteria] = useState<SpkCriteria[]>([]);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/spk-criteria")
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setCriteria(list);
        setInitialCriteria(list);
        setLoading(false);
      })
      .catch(() => {
        toast.error("Gagal memuat kriteria");
        setLoading(false);
      });
  }, []);

  const totalBobot = criteria.reduce((sum, c) => sum + c.bobot, 0);
  const isValid =
    totalBobot === 100 && criteria.every((c) => c.bobot >= 0 && c.bobot <= 100);
  const hasChanges = criteria.some((c) => {
    const orig = initialCriteria.find((ic) => ic.id === c.id);
    return orig ? orig.bobot !== c.bobot : false;
  });

  const updateBobot = (id: string, rawVal: number) => {
    const clamped = Math.min(100, Math.max(0, Number.isNaN(rawVal) ? 0 : rawVal));
    setSaved(false);
    setCriteria((prev) =>
      prev.map((c) => (c.id === id ? { ...c, bobot: clamped } : c))
    );
  };

  const handleResetChanges = () => {
    setCriteria(initialCriteria);
    setSaved(false);
    toast.info("Bobot dikembalikan ke konfigurasi terakhir yang tersimpan.");
  };

  const handleSave = async () => {
    if (!isValid) {
      toast.error(`Total bobot harus 100%. Saat ini: ${totalBobot}%`);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/spk-criteria", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          criteria.map((c) => ({ id: c.id, bobot: c.bobot }))
        ),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error);
      }
      const updated = await res.json();
      if (Array.isArray(updated)) {
        setCriteria(updated);
        setInitialCriteria(updated);
      } else {
        setInitialCriteria(criteria);
      }
      setSaved(true);
      toast.success("Bobot kriteria SPK berhasil disimpan & disinkronkan!");
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Gagal menyimpan";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <ModulePageShell
        title="Konfigurasi Bobot Kriteria SPK"
        eyebrow="Konfigurasi SPK | Metode SAW"
        description="Atur distribusi bobot persentase evaluasi untuk pemeringkatan siswa terbaik."
        icon={Settings2}
        theme="royal"
        stats={[
          { label: "Total Akumulasi Bobot", value: "...", sublabel: "Memuat konfigurasi" },
          { label: "Status Validasi", value: "...", sublabel: "Memeriksa bobot" },
          { label: "Jumlah Kriteria", value: "...", sublabel: "Otomatis & manual", tone: "blue" },
        ]}
        sheetClassName="p-8"
      >
        <div className="flex flex-col items-center justify-center py-20 gap-2.5 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
          <p className="text-xs font-medium">Memuat konfigurasi SPK SAW...</p>
        </div>
      </ModulePageShell>
    );
  }

  return (
    <ModulePageShell
      title="Konfigurasi Bobot Kriteria SPK"
      eyebrow="Konfigurasi SPK | Metode SAW"
      description="Atur distribusi bobot persentase evaluasi untuk pemeringkatan siswa terbaik."
      icon={Settings2}
      theme="royal"
      stats={[
        {
          label: "Total Akumulasi Bobot",
          value: `${totalBobot}%`,
          sublabel: isValid ? "Tepat 100%" : "Harus tepat 100%",
          tone: isValid ? "emerald" : "amber",
        },
        {
          label: "Status Validasi",
          value: isValid ? "Valid (100%)" : "Belum Seimbang",
          sublabel: hasChanges && !saved ? "Ada perubahan belum disimpan" : "Tersinkron",
          tone: isValid ? "emerald" : "amber",
        },
        {
          label: "Jumlah Kriteria",
          value: `${criteria.length} Parameter`,
          sublabel: "Otomatis & manual",
          tone: "blue",
        },
      ]}
      actions={
        canEditSpk ? (
          <>
            {hasChanges && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={saving}
                onClick={handleResetChanges}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Kembalikan Awal
              </Button>
            )}
            <Button
              className="gap-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold border border-amber-300/40"
              size="sm"
              disabled={!isValid || saving || !hasChanges}
              onClick={handleSave}
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              {saving ? "Menyimpan..." : "Simpan Konfigurasi"}
            </Button>
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5 bg-white/[0.08] border border-white/15 rounded-xl px-3.5 py-2 text-xs font-medium text-amber-100/90 backdrop-blur-xs">
            Mode Pemantauan
          </span>
        )
      }
      sheetClassName="p-5 sm:p-6 space-y-6"
    >

      {/* Total Weight Validation Banner */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition-all duration-300 hover:border-slate-300/90 hover:shadow-sm group">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div
              className={`p-2.5 rounded-xl border shrink-0 transition-colors ${
                isValid
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : "bg-amber-50 border-amber-200 text-amber-700"
              }`}
            >
              {isValid ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 tabular-nums transition-colors">
                  Total Akumulasi Bobot: {totalBobot}%
                </h3>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border transition-colors ${
                    isValid
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-700 border-amber-200"
                  }`}
                >
                  {isValid ? "Valid (100%)" : "Belum Seimbang"}
                </span>
                {hasChanges && !saved && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 transition-colors">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                    Belum Disimpan
                  </span>
                )}
                {saved && !hasChanges && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 transition-colors">
                    ✓ Tersimpan
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 transition-colors">
                {isValid
                  ? "Distribusi bobot kriteria sudah tepat 100% dan siap digunakan pada mesin perhitungan SAW."
                  : totalBobot < 100
                    ? `Tambahkan ${100 - totalBobot}% lagi agar total bobot mencapai tepat 100%.`
                    : `Kurangi ${totalBobot - 100}% agar total bobot kembali tepat 100%.`}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0 hidden sm:block">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 transition-colors">
              Jumlah Kriteria
            </p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5 transition-colors">
              {criteria.length} Parameter
            </p>
          </div>
        </div>

        <div className="mt-4 w-full bg-slate-100 h-2 rounded-xs overflow-hidden border border-slate-200 transition-colors">
          <div
            className={`h-full rounded-xs transition-all duration-300 ${
              isValid ? "bg-emerald-600 " : "bg-amber-500"
            }`}
            style={{ width: `${Math.min(100, Math.max(0, totalBobot))}%` }}
          />
        </div>
      </div>

      {/* Criteria cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {criteria.map((c, index) => (
          <div
            key={c.id}
            className="rounded-2xl border border-slate-200/90 bg-white p-5 hover:border-slate-300/90 hover:shadow-sm transition-all duration-300 group flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 mb-3 transition-colors">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 transition-colors">
                    Kriteria C{index + 1}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900 mt-0.5 transition-colors">
                    {c.namaKriteria}
                  </h3>
                </div>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-xs text-xs font-medium border shrink-0 transition-colors ${
                    c.tipe === "Otomatis"
                      ? "border-blue-200 bg-blue-50 text-blue-700"
                      : "border-indigo-200 bg-indigo-50 text-indigo-700"
                  }`}
                >
                  {c.tipe}
                </span>
              </div>
              <p className="text-xs text-slate-500 mb-4 transition-colors">
                {c.deskripsi || "Parameter evaluasi kinerja & prestasi siswa"}
              </p>
            </div>
            <div className="pt-2">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600 transition-colors">
                    Bobot Persentase
                  </span>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      disabled={!canEditSpk}
                      value={c.bobot}
                      onChange={(e) =>
                        updateBobot(c.id, parseInt(e.target.value, 10) || 0)
                      }
                      className="h-10 text-center text-lg font-mono font-bold text-slate-900 w-24 transition-colors disabled:opacity-75"
                    />
                    <span className="text-sm font-mono font-semibold text-slate-500 transition-colors">
                      %
                    </span>
                  </div>
                </div>
                {/* Visual bar */}
                <div className="h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden transition-colors">
                  <div
                    className="h-full rounded-xs bg-[#1e3a8a] transition-all duration-300"
                    style={{ width: `${Math.min(Math.max(c.bobot, 0), 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Info box */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs hover:border-slate-300/90 hover:shadow-sm group transition-all duration-300 flex items-start gap-3">
        <div className="p-2 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 shrink-0 transition-colors">
          <Info className="h-4 w-4" />
        </div>
        <div className="text-xs text-slate-600 leading-relaxed transition-colors">
          <p className="font-semibold text-slate-900 mb-0.5 transition-colors">
            Metodologi Simple Additive Weighting (SAW)
          </p>
          <p>
            Sistem menormalisasi matriks nilai siswa terhadap nilai maksimum di
            setiap kriteria (Benefit), lalu mengalikan hasil normalisasi dengan
            bobot persentase di atas. Kriteria bertipe{" "}
            <strong className="text-slate-800 font-semibold transition-colors">
              Otomatis
            </strong>{" "}
            dihitung langsung dari rekapitulasi presensi sistem, sedangkan
            kriteria{" "}
            <strong className="text-slate-800 font-semibold transition-colors">
              Manual
            </strong>{" "}
            bersumber dari penilaian guru mata pelajaran / wali kelas.
          </p>
        </div>
      </div>
    </ModulePageShell>
  );
}
