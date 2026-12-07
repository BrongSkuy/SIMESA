"use client";

import { useEffect, useState, useMemo } from "react";
import { downloadStyledExcel, scoreCellStyle } from "@/lib/excel-styled";
import { toast } from "sonner";
import { BarChart3, Loader2, Download, Users } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { CardDescription, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  canUseHomeroomAttendance,
  HOMEROOM_ATTENDANCE_LABEL,
  HOMEROOM_ATTENDANCE_MAPEL,
} from "@/lib/attendance-access";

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

interface SubjectData {
  namaMapel: string;
  kelas?: string[];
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

export default function GuruRekapPage() {
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>("");
  const [selectedTanggal, setSelectedTanggal] = useState<string>("");
  const [selectedMapel, setSelectedMapel] = useState<string>(
    "Semua Mata Pelajaran"
  );
  const [subjects, setSubjects] = useState<SubjectData[]>([]);
  const [waliClasses, setWaliClasses] = useState<string[]>([]);
  const [isGuruPiket, setIsGuruPiket] = useState(false);
  const [rekapData, setRekapData] = useState<StudentRekap[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedQueryKey, setLoadedQueryKey] = useState<string>("");

  const queryKey = selectedClass
    ? `${selectedClass}|${selectedTanggal}|${selectedMapel}`
    : "";
  const loadingRekap = Boolean(queryKey) && loadedQueryKey !== queryKey;

  useEffect(() => {
    const queryKelas =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("kelas")
        : null;

    Promise.all([
      fetch("/api/classes").then((res) => {
        if (!res.ok) throw new Error("Gagal memuat daftar kelas");
        return res.json();
      }),
      fetch("/api/teachers/me/subjects").then((res) => {
        if (!res.ok) throw new Error("Gagal memuat data penugasan guru");
        return res.json();
      }),
    ])
      .then(([classesData, subjectsRes]) => {
        if (!Array.isArray(classesData)) {
          setClasses([]);
          return;
        }

        const assignedClasses: string[] = Array.isArray(subjectsRes?.classes)
          ? subjectsRes.classes
          : [];
        const wClasses: string[] = Array.isArray(subjectsRes?.waliClasses)
          ? subjectsRes.waliClasses
          : [];
        const piketFlag = Boolean(subjectsRes?.isGuruPiket);
        setWaliClasses(wClasses);
        setIsGuruPiket(piketFlag);

        const subjectsData: SubjectData[] = Array.isArray(subjectsRes?.subjects)
          ? subjectsRes.subjects.filter(
              (s: SubjectData) => s.namaMapel && s.namaMapel !== "Umum"
            )
          : [];

        setSubjects(subjectsData);

        const filteredClasses = classesData.filter((c: ClassData) =>
          assignedClasses.includes(c.namaKelas)
        );

        setClasses(filteredClasses);
        if (filteredClasses.length > 0) {
          const matched =
            queryKelas &&
            filteredClasses.some((c: ClassData) => c.namaKelas === queryKelas)
              ? queryKelas
              : filteredClasses[0].namaKelas;
          setSelectedClass(matched);
          // Untuk Guru Piket murni tanpa mapel di kelas terpilih, default ke Absen Pagi (Wali Kelas)
          const hasAnyTaughtSubject = subjectsData.some((s) =>
            s.kelas?.includes(matched)
          );
          if (
            piketFlag &&
            !hasAnyTaughtSubject &&
            !wClasses.some(
              (w) => w.trim().toLowerCase() === matched.trim().toLowerCase()
            )
          ) {
            setSelectedMapel(HOMEROOM_ATTENDANCE_MAPEL);
          }
        }
      })
      .catch((err: unknown) => {
        console.error(err);
        toast.error(
          err instanceof Error ? err.message : "Gagal memuat data rekap"
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!selectedClass) return;

    let cancelled = false;
    const currentKey = `${selectedClass}|${selectedTanggal}|${selectedMapel}`;

    let url = `/api/attendance/rekap?kelas=${encodeURIComponent(selectedClass)}`;
    if (selectedTanggal) url += `&tanggal=${selectedTanggal}`;
    if (selectedMapel && selectedMapel !== "Semua Mata Pelajaran") {
      url += `&mapel=${encodeURIComponent(selectedMapel)}`;
    }

    fetch(url)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !Array.isArray(data)) {
          throw new Error(data?.error || "Gagal memuat rekap kelas");
        }
        return data as StudentRekap[];
      })
      .then((data) => {
        if (!cancelled) {
          setRekapData(data);
        }
      })
      .catch((err: unknown) => {
        console.error(err);
        if (!cancelled) {
          toast.error(
            err instanceof Error ? err.message : "Gagal memuat rekap kelas"
          );
          setRekapData([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadedQueryKey(currentKey);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedClass, selectedTanggal, selectedMapel]);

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
        title="Rekapitulasi Kelas Diampu"
        eyebrow="Analitik Kelas Portal Guru"
        description="Ringkasan kehadiran dan capaian nilai siswa pada kelas binaan Anda."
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

  const canViewHomeroomAttendance = canUseHomeroomAttendance({
    kelas: selectedClass,
    waliClasses,
    isGuruPiket,
  });

  const handleClassTabChange = (val: string) => {
    setSelectedClass(val);
    const allowUmumForNewClass = canUseHomeroomAttendance({
      kelas: val,
      waliClasses,
      isGuruPiket,
    });
    if (
      selectedMapel === HOMEROOM_ATTENDANCE_MAPEL &&
      !allowUmumForNewClass
    ) {
      setSelectedMapel("Semua Mata Pelajaran");
      return;
    }
    if (
      selectedMapel !== "Semua Mata Pelajaran" &&
      selectedMapel !== HOMEROOM_ATTENDANCE_MAPEL &&
      !subjects.some(
        (m) => m.namaMapel === selectedMapel && m.kelas?.includes(val)
      )
    ) {
      setSelectedMapel("Semua Mata Pelajaran");
    }
  };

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
        baseRow[`Nilai ${k}`] =
          val !== null && val !== undefined ? val : "-";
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
      NamaSiswa: `Total / Rata-rata (${rekapData.length} Siswa)`,
      Hadir: rekapData.reduce((a, r) => a + r.hadir, 0),
      Izin: rekapData.reduce((a, r) => a + r.izin, 0),
      Sakit: rekapData.reduce((a, r) => a + r.sakit, 0),
      Alfa: rekapData.reduce((a, r) => a + r.alfa, 0),
      Persentase: `${avgPersen}%`,
    };
    criteriaKeys.forEach((k) => {
      const vals = rekapData
        .map((r) => r.nilai?.[k])
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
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
              {
                label: "Mata Pelajaran",
                value:
                  selectedMapel === HOMEROOM_ATTENDANCE_MAPEL
                    ? HOMEROOM_ATTENDANCE_LABEL
                    : selectedMapel,
              },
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
      title="Rekapitulasi Kelas Diampu"
      eyebrow="Analitik Kelas | Portal Guru"
      description="Ringkasan kehadiran dan capaian nilai siswa pada kelas binaan Anda."
      icon={BarChart3}
      theme="navy"
      tabsLabel="Pilih kelas binaan"
      tabs={classes.map((c) => ({
        key: c.namaKelas,
        label: `Kelas ${c.namaKelas}`,
      }))}
      activeTab={selectedClass}
      onTabChange={handleClassTabChange}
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
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-10 text-center space-y-2">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 border border-slate-200 text-slate-400">
            <Users className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold text-slate-700">
            Anda Belum Memiliki Penugasan Kelas
          </p>
          <p className="text-xs text-slate-500">
            Hubungi Administrator Sekolah apabila jadwal kelas Anda belum
            terdaftar.
          </p>
        </div>
      ) : loadingRekap ? (
        <div className="flex py-16 justify-center">
          <Loader2 className="animate-spin h-7 w-7 text-blue-600" />
        </div>
      ) : (
        <>
          {/* Chart */}
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-2xs space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3.5 border-b border-slate-100 transition-colors">
                    <div>
                      <CardTitle className="text-base font-semibold text-slate-900 tracking-tight transition-colors">
                        Distribusi Kehadiran Tersimpan
                      </CardTitle>
                      <CardDescription className="text-xs text-slate-500 mt-0.5 transition-colors">
                        Kelas {selectedClass} ·{" "}
                        {selectedTanggal
                          ? `Tanggal: ${selectedTanggal}`
                          : "Akumulasi Keseluruhan"}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        value={selectedMapel}
                        onValueChange={(val) =>
                          setSelectedMapel(val || "Semua Mata Pelajaran")
                        }
                      >
                        <SelectTrigger className="w-full sm:w-[220px] h-8 text-xs transition-colors">
                          <SelectValue placeholder="Pilih Mata Pelajaran">
                            {(val) =>
                              val === HOMEROOM_ATTENDANCE_MAPEL
                                ? HOMEROOM_ATTENDANCE_LABEL
                                : val || "Pilih Mata Pelajaran"
                            }
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Semua Mata Pelajaran">
                            Semua Mata Pelajaran
                          </SelectItem>
                          {canViewHomeroomAttendance && (
                            <SelectItem value={HOMEROOM_ATTENDANCE_MAPEL}>
                              {HOMEROOM_ATTENDANCE_LABEL}
                            </SelectItem>
                          )}
                          {subjects
                            .filter((m) => m.kelas?.includes(selectedClass))
                            .map((m) => (
                              <SelectItem key={m.namaMapel} value={m.namaMapel}>
                                {m.namaMapel}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      <Input
                        type="date"
                        value={selectedTanggal}
                        onChange={(e) => setSelectedTanggal(e.target.value)}
                        className="w-auto h-8 text-xs transition-colors"
                      />
                      {selectedTanggal && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => setSelectedTanggal("")}
                          className="cursor-pointer transition-colors"
                        >
                          Reset
                        </Button>
                      )}
                    </div>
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
                      Rincian Rekap Per Siswa
                    </CardTitle>
                  </div>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-6 whitespace-nowrap">
                            NIS
                          </TableHead>
                          <TableHead className="whitespace-nowrap min-w-[200px]">
                            Nama Siswa
                          </TableHead>
                          <TableHead className="text-center whitespace-nowrap">
                            Hadir
                          </TableHead>
                          <TableHead className="text-center whitespace-nowrap">
                            Izin
                          </TableHead>
                          <TableHead className="text-center whitespace-nowrap">
                            Sakit
                          </TableHead>
                          <TableHead className="text-center whitespace-nowrap">
                            Alfa
                          </TableHead>
                          <TableHead
                            className={`text-right whitespace-nowrap ${
                              criteriaKeys.length === 0 ? "pr-6" : ""
                            }`}
                          >
                            % Kehadiran
                          </TableHead>
                          {criteriaKeys.map((k, idx) => (
                            <TableHead
                              key={k}
                              className={`text-right whitespace-nowrap min-w-[110px] ${
                                idx === criteriaKeys.length - 1 ? "pr-6" : ""
                              }`}
                            >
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
                              <TableCell className="pl-6 font-mono text-slate-600 whitespace-nowrap transition-colors">
                                {r.nis}
                              </TableCell>
                              <TableCell className="font-semibold text-slate-800 whitespace-nowrap transition-colors">
                                {r.nama}
                              </TableCell>
                              <TableCell className="text-center">
                                <span className="inline-flex min-w-7 justify-center px-2 py-0.5 rounded-md text-xs font-mono font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 transition-colors">
                                  {r.hadir}
                                </span>
                              </TableCell>
                              <TableCell className="text-center">
                                <span className="inline-flex min-w-7 justify-center px-2 py-0.5 rounded-md text-xs font-mono font-semibold bg-amber-50 text-amber-700 border border-amber-200 transition-colors">
                                  {r.izin}
                                </span>
                              </TableCell>
                              <TableCell className="text-center">
                                <span className="inline-flex min-w-7 justify-center px-2 py-0.5 rounded-md text-xs font-mono font-semibold bg-blue-50 text-[#1e3a8a] border border-blue-200 transition-colors">
                                  {r.sakit}
                                </span>
                              </TableCell>
                              <TableCell className="text-center">
                                <span className="inline-flex min-w-7 justify-center px-2 py-0.5 rounded-md text-xs font-mono font-semibold bg-rose-50 text-rose-700 border border-rose-200 transition-colors">
                                  {r.alfa}
                                </span>
                              </TableCell>
                              <TableCell
                                className={`text-right whitespace-nowrap ${
                                  criteriaKeys.length === 0 ? "pr-6" : ""
                                }`}
                              >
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
                              {criteriaKeys.map((k, idx) => {
                                const scoreVal = r.nilai?.[k];
                                return (
                                  <TableCell
                                    key={k}
                                    className={`text-right font-mono font-semibold whitespace-nowrap transition-colors ${
                                      scoreVal !== null && scoreVal !== undefined
                                        ? "text-slate-700 "
                                        : "text-slate-400 "
                                    } ${
                                      idx === criteriaKeys.length - 1
                                        ? "pr-6"
                                        : ""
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
