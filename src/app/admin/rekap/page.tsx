"use client";

import { useEffect, useState, useMemo } from "react";
import { downloadStyledExcel, scoreCellStyle } from "@/lib/excel-styled";
import { toast } from "sonner";
import { BarChart3, Loader2, Download } from "lucide-react";
import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { Button } from "@/components/ui/button";
import { CardDescription, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

interface StudentRekap {
  id: string;
  nama: string;
  nis: string;
  hadir: number;
  izin: number;
  sakit: number;
  alfa: number;
  persen: number;
  nilai?: Record<string, number | null>;
}

interface ClassData {
  id: string;
  namaKelas: string;
}

const CHART_COLORS: Record<string, string> = {
  Hadir: "#10B981",
  Izin: "#F59E0B",
  Sakit: "#6366F1",
  Alfa: "#F43F5E",
};

interface CustomRekapTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
    payload?: {
      status?: string;
      jumlah?: number;
    };
  }>;
  label?: string;
  summary?: {
    hadir: number;
    izin: number;
    sakit: number;
    alfa: number;
    total: number;
    selectedClass: string;
  };
}

const CustomRekapTooltip = ({
  active,
  payload,
  label,
  summary,
}: CustomRekapTooltipProps) => {
  if (!active || !payload || !payload.length || !summary) return null;
  const total = summary.total;
  const items = [
    { name: "Hadir", value: summary.hadir, color: "#10B981" },
    { name: "Izin", value: summary.izin, color: "#F59E0B" },
    { name: "Sakit", value: summary.sakit, color: "#6366F1" },
    { name: "Alfa", value: summary.alfa, color: "#F43F5E" },
  ];

  return (
    <div className="rounded-md border border-slate-200 bg-white p-3 shadow-lg text-xs min-w-[200px] pointer-events-none">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
        <span className="font-semibold text-slate-800">
          Kelas {summary.selectedClass}
        </span>
        <span className="text-[11px] font-medium text-slate-500 tabular-nums">
          Total: <strong className="text-slate-900 font-semibold">{total}</strong> Siswa
        </span>
      </div>
      <div className="space-y-1.5">
        {items.map((item) => {
          const val = item.value;
          const pct = total > 0 ? ((val / total) * 100).toFixed(0) : "0";
          const isCurrent = label === item.name;
          return (
            <div
              key={item.name}
              className={cn(
                "flex items-center justify-between gap-3 px-1.5 py-0.5 rounded transition-colors",
                isCurrent ? "bg-slate-100/90 font-semibold" : ""
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span
                  className={
                    isCurrent
                      ? "text-slate-900 font-semibold"
                      : "text-slate-600 font-medium"
                  }
                >
                  {item.name}
                </span>
              </div>
              <div className="flex items-center gap-1.5 tabular-nums">
                <span className="font-semibold text-slate-900">{val}</span>
                <span className="text-[10px] text-slate-400">({pct}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default function AdminRekapPage() {
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>("");
  const [rekapData, setRekapData] = useState<StudentRekap[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingRekap, setLoadingRekap] = useState(false);

  useEffect(() => {
    fetch("/api/classes")
      .then((res) => res.json())
      .then((data) => {
        if (!Array.isArray(data)) {
          console.error("API Error: ", data);
          setClasses([]);
          setLoading(false);
          return;
        }
        setClasses(data);
        if (data.length > 0) {
          setSelectedClass(data[0].namaKelas);
        }
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!selectedClass) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadingRekap(true);
    fetch(`/api/attendance/rekap?kelas=${encodeURIComponent(selectedClass)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!Array.isArray(data)) {
          console.error("API Error: ", data);
          setRekapData([]);
          setLoadingRekap(false);
          return;
        }
        setRekapData(data);
        setLoadingRekap(false);
      })
      .catch((err) => {
        console.error(err);
        setLoadingRekap(false);
      });
  }, [selectedClass]);

  const { chartData, avgPersen, totalHadir, totalAbsen, summaryData } = useMemo(() => {
    let hadir = 0,
      izin = 0,
      sakit = 0,
      alfa = 0,
      sumPersen = 0;
    rekapData.forEach((r) => {
      hadir += r.hadir;
      izin += r.izin;
      sakit += r.sakit;
      alfa += r.alfa;
      sumPersen += r.persen;
    });
    return {
      chartData: [
        { status: "Hadir", jumlah: hadir },
        { status: "Izin", jumlah: izin },
        { status: "Sakit", jumlah: sakit },
        { status: "Alfa", jumlah: alfa },
      ],
      avgPersen:
        rekapData.length > 0 ? Math.round(sumPersen / rekapData.length) : 0,
      totalHadir: hadir,
      totalAbsen: izin + sakit + alfa,
      summaryData: {
        hadir,
        izin,
        sakit,
        alfa,
        total: hadir + izin + sakit + alfa,
      },
    };
  }, [rekapData]);

  const criteriaKeys = useMemo(() => {
    if (rekapData.length === 0) return [];
    const keys = new Set<string>();
    rekapData.forEach((r) => {
      if (r.nilai) Object.keys(r.nilai).forEach((k) => keys.add(k));
    });
    return Array.from(keys);
  }, [rekapData]);

  if (loading) {
    return (
      <ModulePageShell
        title="Rekapitulasi Kehadiran & Nilai"
        eyebrow="Analitik Kelas | Portal Admin"
        description="Pantau matriks akumulasi presensi dan perolehan nilai kriteria SPK per kelas."
        icon={BarChart3}
        theme="navy"
        stats={[
          { label: "Siswa di Kelas", value: "..." },
          { label: "Rata-rata Kehadiran", value: "...", tone: "emerald" },
          { label: "Kriteria Evaluasi", value: "...", tone: "blue" },
        ]}
        sheetClassName="p-8"
      >
        <div className="flex flex-col items-center justify-center py-20 gap-2.5 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
          <p className="text-xs font-medium">Memuat rekapitulasi kelas...</p>
        </div>
      </ModulePageShell>
    );
  }

  const handleExport = async () => {
    if (!rekapData || rekapData.length === 0) return;
    const templateData = rekapData.map((s, i) => {
      const baseRow: Record<string, string | number> = {
        No: i + 1,
        NIS: s.nis,
        NamaSiswa: s.nama,
        Hadir: s.hadir,
        Izin: s.izin,
        Sakit: s.sakit,
        Alfa: s.alfa,
        Persentase: `${s.persen}%`,
      };
      criteriaKeys.forEach((k) => {
        const val = s.nilai?.[k];
        baseRow[`Nilai ${k}`] = val !== null && val !== undefined ? val : "-";
      });
      return baseRow;
    });
    const avgPersen =
      rekapData.length > 0
        ? Math.round(
            rekapData.reduce((acc, r) => acc + (r.persen || 0), 0) /
              rekapData.length
          )
        : 0;
    const summaryRow: Record<string, string | number> = {
      No: "",
      NIS: "",
      NamaSiswa: `Total dan Rata-rata (${rekapData.length} Siswa)`,
      Hadir: rekapData.reduce((a, r) => a + r.hadir, 0),
      Izin: rekapData.reduce((a, r) => a + r.izin, 0),
      Sakit: rekapData.reduce((a, r) => a + r.sakit, 0),
      Alfa: rekapData.reduce((a, r) => a + r.alfa, 0),
      Persentase: `${avgPersen}%`,
    };
    criteriaKeys.forEach((k) => {
      const vals = rekapData
        .map((r) => r.nilai?.[k])
        .filter((v): v is number => v !== null && v !== undefined);
      summaryRow[`Nilai ${k}`] =
        vals.length > 0
          ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1))
          : "-";
    });

    try {
      await downloadStyledExcel(
        `Rekap_Kehadiran_Nilai_Kelas_${selectedClass}.xlsx`,
        [
          {
            name: "Rekap Kelas",
            title: `Rekapitulasi Kehadiran & Nilai Kelas ${selectedClass}`,
            theme: "navy",
            landscape: true,
            metadata: [
              { label: "Kelas", value: selectedClass },
              { label: "Total Siswa", value: `${rekapData.length} Siswa` },
              { label: "Rata-rata Kehadiran", value: `${avgPersen}%` },
            ],
            columns: [
              { key: "No", header: "No", width: 6, align: "center" },
              {
                key: "NIS",
                header: "NIS",
                minWidth: 13,
                align: "center",
                numFmt: "@",
              },
              {
                key: "NamaSiswa",
                header: "Nama Siswa",
                minWidth: 26,
                align: "left",
              },
              { key: "Hadir", header: "Hadir", width: 9, align: "center" },
              { key: "Izin", header: "Izin", width: 8, align: "center" },
              { key: "Sakit", header: "Sakit", width: 8, align: "center" },
              { key: "Alfa", header: "Alfa", width: 8, align: "center" },
              {
                key: "Persentase",
                header: "Kehadiran (%)",
                width: 14,
                align: "center",
                semanticStyle: scoreCellStyle,
              },
              ...criteriaKeys.map((k) => ({
                key: `Nilai ${k}`,
                header: `Nilai ${k}`,
                minWidth: 14,
                align: "center" as const,
                semanticStyle: scoreCellStyle,
              })),
            ],
            rows: templateData,
            summaryRow,
          },
        ]
      );
      toast.success("Rekapitulasi kelas berhasil diekspor!");
    } catch {
      toast.error("Gagal mengekspor rekapitulasi kelas");
    }
  };

  return (
    <ModulePageShell
      title="Rekapitulasi Kehadiran & Nilai"
      eyebrow="Analitik Kelas | Portal Admin"
      description="Pantau matriks akumulasi presensi dan perolehan nilai kriteria SPK per kelas."
      icon={BarChart3}
      theme="navy"
      tabsLabel="Pilih kelas rekapitulasi"
      tabs={classes.map((c) => ({
        key: c.namaKelas,
        label: `Kelas ${c.namaKelas}`,
      }))}
      activeTab={selectedClass}
      onTabChange={setSelectedClass}
      stats={[
        {
          label: selectedClass ? `Siswa Kelas ${selectedClass}` : "Total Siswa",
          value: loadingRekap ? "..." : rekapData.length,
          sublabel: "Peserta didik terdaftar",
        },
        {
          label: "Rata-rata Kehadiran",
          value: loadingRekap ? "..." : `${avgPersen}%`,
          sublabel: `${totalHadir} total presensi hadir`,
          tone: "emerald",
        },
        {
          label: "Total Ketidakhadiran",
          value: loadingRekap ? "..." : totalAbsen,
          sublabel: "Gabungan Izin, Sakit & Alfa",
          tone: totalAbsen > 0 ? "amber" : "default",
        },
      ]}
      actions={
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={handleExport}
          disabled={rekapData.length === 0}
        >
          <Download className="h-3.5 w-3.5" /> Ekspor Rekap Excel
        </Button>
      }
      sheetClassName="p-5 sm:p-6 space-y-6"
    >
      {classes.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-500">
          Belum ada data kelas terdaftar.
        </div>
      ) : loadingRekap ? (
        <div className="flex py-16 justify-center">
          <Loader2 className="animate-spin h-7 w-7 text-blue-600" />
        </div>
      ) : (
        <>
          {/* Chart */}
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-2xs space-y-3">
                  <div className="pb-3.5 border-b border-slate-100 transition-colors">
                    <CardTitle className="text-base font-semibold text-slate-900 tracking-tight transition-colors">
                      Distribusi Status Kehadiran Tersimpan
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500 mt-0.5 transition-colors">
                      Kelas {selectedClass} · Perbandingan frekuensi Hadir,
                      Izin, Sakit, dan Alfa
                    </CardDescription>
                  </div>

                  {/* Custom Modern Legend Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-1 pt-1 border-b border-slate-100 transition-colors">
                    <div className="flex items-center gap-4 text-xs font-medium text-slate-600 transition-colors">
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                        <span>Hadir</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
                        <span>Izin</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#6366F1]" />
                        <span>Sakit</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#F43F5E]" />
                        <span>Alfa</span>
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400 font-normal transition-colors">
                      Perbandingan jumlah per kategori kehadiran
                    </span>
                  </div>

                  <div className="pt-2">
                    <div className="h-[260px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={chartData}
                          margin={{ top: 16, right: 16, left: -20, bottom: 4 }}
                          barCategoryGap="28%"
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke="rgba(148, 163, 184, 0.18)"
                          />
                          <XAxis
                            dataKey="status"
                            tick={{ fontSize: 12, fill: "#64748B", fontWeight: 600 }}
                            axisLine={{ stroke: "#CBD5E1", strokeOpacity: 0.8 }}
                            tickLine={false}
                          />
                          <YAxis
                            tick={{ fontSize: 11, fill: "#64748B" }}
                            axisLine={false}
                            tickLine={false}
                            allowDecimals={false}
                          />
                          <Tooltip
                            content={
                              <CustomRekapTooltip
                                summary={{
                                  ...summaryData,
                                  selectedClass,
                                }}
                              />
                            }
                            cursor={{ fill: "rgba(148, 163, 184, 0.1)" }}
                          />
                          <Bar
                            dataKey="jumlah"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={48}
                          >
                            {chartData.map((entry) => (
                              <Cell
                                key={entry.status}
                                fill={CHART_COLORS[entry.status] || "#2563EB"}
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Detail Table */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-3">
                  <div className="pb-3 border-b border-slate-100">
                    <CardTitle className="text-base font-semibold text-slate-900 tracking-tight">
                      Matriks Rekapitulasi Per Siswa
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500 mt-0.5">
                      Rincian kehadiran dan rata-rata nilai kriteria untuk Kelas{" "}
                      {selectedClass}
                    </CardDescription>
                  </div>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-6">NIS</TableHead>
                          <TableHead>Nama Siswa</TableHead>
                          <TableHead className="text-center">Hadir</TableHead>
                          <TableHead className="text-center">Izin</TableHead>
                          <TableHead className="text-center">Sakit</TableHead>
                          <TableHead className="text-center">Alfa</TableHead>
                          <TableHead className="text-right pr-6">
                            % Kehadiran
                          </TableHead>
                          {criteriaKeys.map((k) => (
                            <TableHead key={k} className="text-right pr-5">
                              {k}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rekapData.length > 0 ? (
                          rekapData.map((r) => (
                            <TableRow
                              key={r.id}
                              className="group/row transition-colors duration-200 hover:bg-slate-50/90 border-b border-slate-100 last:border-0"
                            >
                              <TableCell className="pl-6 font-mono text-slate-600 transition-colors">
                                {r.nis}
                              </TableCell>
                              <TableCell className="font-semibold text-slate-800 transition-colors">
                                {r.nama}
                              </TableCell>
                              <TableCell className="text-center">
                                <span className="inline-flex min-w-7 justify-center px-2 py-0.5 rounded-md text-xs tabular-nums font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 transition-colors">
                                  {r.hadir}
                                </span>
                              </TableCell>
                              <TableCell className="text-center">
                                <span className="inline-flex min-w-7 justify-center px-2 py-0.5 rounded-md text-xs tabular-nums font-semibold bg-amber-50 text-amber-700 border border-amber-200 transition-colors">
                                  {r.izin}
                                </span>
                              </TableCell>
                              <TableCell className="text-center">
                                <span className="inline-flex min-w-7 justify-center px-2 py-0.5 rounded-md text-xs tabular-nums font-semibold bg-blue-50 text-blue-700 border border-blue-200 transition-colors">
                                  {r.sakit}
                                </span>
                              </TableCell>
                              <TableCell className="text-center">
                                <span className="inline-flex min-w-7 justify-center px-2 py-0.5 rounded-md text-xs tabular-nums font-semibold bg-rose-50 text-rose-700 border border-rose-200 transition-colors">
                                  {r.alfa}
                                </span>
                              </TableCell>
                              <TableCell className="text-right pr-6">
                                <div className="inline-flex items-center justify-end gap-2">
                                  <div className="w-14 bg-slate-100 h-1.5 rounded-xs overflow-hidden hidden sm:block transition-colors">
                                    <div
                                      className="bg-[#1e3a8a] h-full rounded-xs transition-colors"
                                      style={{
                                        width: `${Math.min(100, Math.max(0, r.persen))}%`,
                                      }}
                                    />
                                  </div>
                                  <span
                                    className={`font-mono font-bold transition-colors ${
                                      r.persen >= 90
                                        ? "text-emerald-700 "
                                        : r.persen >= 75
                                          ? "text-amber-700 "
                                          : "text-rose-700 "
                                    }`}
                                  >
                                    {r.persen}%
                                  </span>
                                </div>
                              </TableCell>
                              {criteriaKeys.map((k) => {
                                const scoreVal = r.nilai?.[k];
                                return (
                                  <TableCell
                                    key={k}
                                    className={`text-right pr-5 font-mono font-semibold transition-colors ${
                                      scoreVal !== null && scoreVal !== undefined
                                        ? "text-slate-700"
                                        : "text-slate-400"
                                    }`}
                                  >
                                    {scoreVal !== null && scoreVal !== undefined
                                      ? scoreVal
                                      : "-"}
                                  </TableCell>
                                );
                              })}
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell
                              colSpan={7 + criteriaKeys.length}
                              className="text-center py-10 text-slate-500"
                            >
                              Belum ada data siswa di kelas ini.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
        </>
      )}
    </ModulePageShell>
  );
}
