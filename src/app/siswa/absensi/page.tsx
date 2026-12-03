"use client";

import { useState, useEffect, useMemo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  BookOpen,
  BarChart3,
  List,
  X,
} from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

type StatusType = "Hadir" | "Izin" | "Sakit" | "Alfa" | null;

interface AttendanceRecord {
  id: string;
  tanggal: string; // YYYY-MM-DD
  mapel: string;
  status: StatusType;
}

const months = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const statusTileMap: Record<string, string> = {
  Hadir:
    "bg-emerald-50 text-emerald-700 border border-emerald-200",
  Izin: "bg-amber-50 text-amber-700 border border-amber-200",
  Sakit:
    "bg-blue-50 text-blue-700 border border-blue-200",
  Alfa: "bg-rose-50 text-rose-700 border border-rose-200",
};

const statusPillMap: Record<string, string> = {
  Hadir:
    "bg-emerald-50 text-emerald-700 border-emerald-200",
  Izin: "bg-amber-50 text-amber-700 border-amber-200",
  Sakit:
    "bg-blue-50 text-blue-700 border-blue-200",
  Alfa: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function SiswaAbsensiPage() {
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [attendanceRecords, setAttendanceRecords] = useState<
    AttendanceRecord[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [selectedMapel, setSelectedMapel] = useState("Semua");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"kalender" | "grafik">("kalender");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/students/me/attendance")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data)) {
          setAttendanceRecords(data);
          if (data.length > 0) {
            const now = new Date();
            const currentPrefix = `${now.getFullYear()}-${String(
              now.getMonth() + 1
            ).padStart(2, "0")}`;
            const hasCurrentMonthRecord = data.some(
              (r: AttendanceRecord) =>
                typeof r.tanggal === "string" &&
                r.tanggal.startsWith(currentPrefix)
            );
            if (!hasCurrentMonthRecord) {
              // Cari tanggal presensi terbaru dan arahkan kalender ke bulan tersebut
              const latest = [...data].sort((a, b) =>
                (b.tanggal || "").localeCompare(a.tanggal || "")
              )[0];
              if (latest?.tanggal) {
                const parts = latest.tanggal.split("-");
                const y = parseInt(parts[0], 10);
                const m = parseInt(parts[1], 10) - 1;
                if (!isNaN(y) && !isNaN(m) && m >= 0 && m <= 11) {
                  setCurrentYear(y);
                  setCurrentMonth(m);
                }
              }
            }
          }
        }
      })
      .catch((err) => {
        console.error(err);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const mapelList = useMemo(() => {
    const set = new Set<string>();
    attendanceRecords.forEach((r) => {
      if (r.mapel) set.add(r.mapel);
    });
    return Array.from(set).sort();
  }, [attendanceRecords]);

  const filteredRecords = useMemo(() => {
    if (selectedMapel === "Semua") return attendanceRecords;
    return attendanceRecords.filter((r) => r.mapel === selectedMapel);
  }, [attendanceRecords, selectedMapel]);

  const summary = useMemo(() => {
    const h = filteredRecords.filter((r) => r.status === "Hadir").length;
    const i = filteredRecords.filter((r) => r.status === "Izin").length;
    const s = filteredRecords.filter((r) => r.status === "Sakit").length;
    const a = filteredRecords.filter((r) => r.status === "Alfa").length;
    return { hadir: h, izin: i, sakit: s, alfa: a, total: h + i + s + a };
  }, [filteredRecords]);

  const perMapelChartData = useMemo(() => {
    const mapelMap: Record<
      string,
      { hadir: number; izin: number; sakit: number; alfa: number }
    > = {};
    filteredRecords.forEach((r) => {
      const key = r.mapel || "Umum";
      if (!mapelMap[key])
        mapelMap[key] = { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
      if (r.status === "Hadir") mapelMap[key].hadir++;
      else if (r.status === "Izin") mapelMap[key].izin++;
      else if (r.status === "Sakit") mapelMap[key].sakit++;
      else if (r.status === "Alfa") mapelMap[key].alfa++;
    });
    return Object.entries(mapelMap).map(([mapel, val]) => ({
      mapel,
      ...val,
    }));
  }, [filteredRecords]);

  const generateCalendarData = (year: number, month: number) => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDay = new Date(year, month, 1).getDay();

    const days: {
      date: number;
      dateStr: string;
      status: StatusType;
      statuses: Array<"Hadir" | "Izin" | "Sakit" | "Alfa">;
      isWeekend: boolean;
      count: number;
      tooltip: string | undefined;
    }[] = [];

    for (let d = 1; d <= daysInMonth; d++) {
      const dayOfWeek = new Date(year, month, d).getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

      const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(
        d
      ).padStart(2, "0")}`;

      const dayRecords = filteredRecords.filter((r) => r.tanggal === dateStr);

      let displayStatus: StatusType = null;
      const statuses: Array<"Hadir" | "Izin" | "Sakit" | "Alfa"> = [];
      if (dayRecords.length > 0) {
        if (dayRecords.some((r) => r.status === "Hadir")) statuses.push("Hadir");
        if (dayRecords.some((r) => r.status === "Izin")) statuses.push("Izin");
        if (dayRecords.some((r) => r.status === "Sakit")) statuses.push("Sakit");
        if (dayRecords.some((r) => r.status === "Alfa")) statuses.push("Alfa");

        if (dayRecords.some((r) => r.status === "Alfa")) displayStatus = "Alfa";
        else if (dayRecords.some((r) => r.status === "Sakit"))
          displayStatus = "Sakit";
        else if (dayRecords.some((r) => r.status === "Izin"))
          displayStatus = "Izin";
        else if (dayRecords.some((r) => r.status === "Hadir"))
          displayStatus = "Hadir";
      }

      const tooltip =
        dayRecords.length > 0
          ? `${dayRecords.length} sesi tercatat: ${dayRecords
              .map((r) => `${r.mapel || "Umum"} (${r.status || "-"})`)
              .join(", ")}`
          : undefined;

      days.push({
        date: d,
        dateStr,
        status: displayStatus,
        statuses,
        isWeekend,
        count: dayRecords.length,
        tooltip,
      });
    }

    return { days, firstDay };
  };

  const { days, firstDay } = generateCalendarData(currentYear, currentMonth);
  const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

  const sortedRecords = useMemo(() => {
    return [...filteredRecords].sort((a, b) => {
      const dateCompare = (b.tanggal || "").localeCompare(a.tanggal || "");
      if (dateCompare !== 0) return dateCompare;
      return (a.mapel || "").localeCompare(b.mapel || "");
    });
  }, [filteredRecords]);

  const recentHistory = useMemo(() => {
    if (selectedDate) {
      return sortedRecords.filter((r) => r.tanggal === selectedDate);
    }
    return sortedRecords.slice(0, 15);
  }, [sortedRecords, selectedDate]);

  if (loading) {
    return (
      <ModulePageShell
        theme="navy"
        title="Riwayat Kehadiran & Presensi"
        description="Rekam jejak kehadiran Anda per tanggal dan per mata pelajaran sepanjang semester."
        stats={[
          { label: "% Kehadiran", value: "..." },
          { label: "Hadir", value: "...", tone: "emerald" },
          { label: "Izin", value: "...", tone: "amber" },
          { label: "Sakit", value: "...", tone: "blue" },
          { label: "Alfa", value: "...", tone: "rose" },
        ]}
        sheetClassName="p-8"
      >
        <div className="flex flex-col items-center justify-center py-20 gap-2.5 text-slate-500">
          <Loader2 className="animate-spin h-7 w-7 text-blue-600" />
          <p className="text-xs font-medium">Memuat riwayat kehadiran...</p>
        </div>
      </ModulePageShell>
    );
  }

  const handlePrevMonth = () => {
    setSelectedDate(null);
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setSelectedDate(null);
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const attendancePct =
    summary.total > 0 ? Math.round((summary.hadir / summary.total) * 100) : 0;

  return (
    <ModulePageShell
      theme="navy"
      title="Riwayat Kehadiran & Presensi"
      description="Rekam jejak kehadiran Anda per tanggal dan per mata pelajaran sepanjang semester."
      stats={[
        {
          label: "% Kehadiran",
          value: `${attendancePct}%`,
          tone:
            summary.total > 0
              ? attendancePct >= 75
                ? "emerald"
                : "rose"
              : "default",
        },
        { label: "Hadir", value: summary.hadir, tone: "emerald" },
        { label: "Izin", value: summary.izin, tone: "amber" },
        { label: "Sakit", value: summary.sakit, tone: "blue" },
        { label: "Alfa", value: summary.alfa, tone: "rose" },
      ]}
      tabs={[
        { key: "kalender", label: "Kalender Bulanan" },
        { key: "grafik", label: "Grafik Per Mapel" },
      ]}
      activeTab={viewMode}
      onTabChange={(key) => setViewMode(key as "kalender" | "grafik")}
      sheetClassName="p-5 sm:p-6 space-y-5"
    >
      {/* Controls: Filter + Legend */}
      <div className="pb-4 border-b border-slate-100 flex flex-col lg:flex-row gap-3 items-start lg:items-center justify-between">
        <div className="flex items-center gap-2.5 flex-wrap">
          <BookOpen className="h-4 w-4 text-slate-400" />
          <Select
            value={selectedMapel}
            onValueChange={(val) => {
              if (val) {
                setSelectedMapel(val);
                setSelectedDate(null);
              }
            }}
          >
            <SelectTrigger className="w-full sm:w-[220px] h-9 text-xs cursor-pointer">
              <SelectValue placeholder="Filter Mata Pelajaran" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Semua">Semua Mata Pelajaran</SelectItem>
              {mapelList.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedMapel !== "Semua" && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
              Filter: {selectedMapel}
            </span>
          )}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
            <span>Hadir</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
            <span>Izin</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" />
            <span>Sakit</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
            <span>Alfa</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-slate-200" />
            <span>Belum Ada atau Akhir Pekan</span>
          </div>
        </div>
      </div>

      {viewMode === "kalender" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Calendar Card with Dark Hover */}
          <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs transition-all duration-300 hover:border-slate-300/90 hover:shadow-sm group/cal space-y-4">
            <div className="flex flex-row items-center justify-between pb-3.5 border-b border-slate-100 transition-colors">
              <CardTitle className="text-sm font-semibold text-slate-900 transition-colors">
                {months[currentMonth]} {currentYear}
              </CardTitle>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon-xs"
                  onClick={handlePrevMonth}
                  aria-label="Bulan sebelumnya"
                  className="cursor-pointer transition-colors"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="icon-xs"
                  onClick={handleNextMonth}
                  aria-label="Bulan selanjutnya"
                  className="cursor-pointer transition-colors"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <div className="pt-1">
              <div className="grid grid-cols-7 gap-1.5 mb-1.5">
                {dayNames.map((d) => (
                  <div
                    key={d}
                    className="text-center text-xs font-semibold uppercase tracking-wider text-slate-400 py-1.5 transition-colors"
                  >
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: firstDay }).map((_, i) => (
                  <div key={`empty-${i}`} />
                ))}
                {days.map((day) => {
                  const isSelected = selectedDate === day.dateStr;
                  const isMixed = day.statuses.length > 1;
                  const dotColorMap: Record<"Hadir" | "Izin" | "Sakit" | "Alfa", string> = {
                    Hadir: "bg-emerald-500",
                    Izin: "bg-amber-500",
                    Sakit: "bg-blue-500",
                    Alfa: "bg-rose-500",
                  };
                  return (
                    <button
                      type="button"
                      key={day.date}
                      onClick={() => {
                        if (day.count > 0) {
                          setSelectedDate((prev) =>
                            prev === day.dateStr ? null : day.dateStr
                          );
                        }
                      }}
                      className={`relative flex flex-col h-11 sm:h-12 items-center justify-center gap-1 rounded-lg text-xs font-mono font-semibold transition-all ${
                        day.count > 0
                          ? "cursor-pointer hover:brightness-95"
                          : "cursor-default"
                      } ${
                        isSelected
                          ? "ring-2 ring-blue-600 scale-[1.03]"
                          : ""
                      } ${
                        isMixed
                          ? "bg-slate-50 text-slate-800 border border-slate-300/90"
                          : day.status
                            ? statusTileMap[day.status]
                            : day.isWeekend
                              ? "bg-slate-100/70 text-slate-400"
                              : "bg-slate-50/70 text-slate-500 border border-slate-100"
                      }`}
                      title={day.tooltip}
                    >
                      <span className="leading-none">{day.date}</span>
                      {day.statuses.length > 0 && (
                        <span className="flex items-center justify-center gap-1">
                          {day.statuses.map((st) => (
                            <span
                              key={st}
                              className={`h-1.5 w-1.5 rounded-full ${dotColorMap[st]}`}
                            />
                          ))}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Recent History Card */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-4">
            <div className="pb-3 border-b border-slate-100 flex items-start justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <List className="h-4 w-4 text-blue-600" />
                  Riwayat Kehadiran Terkini
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  {selectedDate
                    ? `Menampilkan ${recentHistory.length} sesi pada tanggal ${selectedDate}`
                    : "15 catatan kehadiran terakhir Anda"}
                </CardDescription>
              </div>
              {selectedDate && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedDate(null)}
                  className="h-7 px-2 text-[11px] gap-1 shrink-0 cursor-pointer"
                >
                  <X className="h-3 w-3" /> Reset
                </Button>
              )}
            </div>
            <div>
              <div className="max-h-[430px] overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Tanggal</TableHead>
                      <TableHead>Mapel</TableHead>
                      <TableHead className="text-right pr-5">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentHistory.length > 0 ? (
                      recentHistory.map((r, i) => {
                        try {
                          const parsedDate = new Date(
                            `${r.tanggal}T00:00:00`
                          );
                          const formattedDate = new Intl.DateTimeFormat(
                            "id-ID",
                            {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            }
                          ).format(parsedDate);
                          const hariName = new Intl.DateTimeFormat("id-ID", {
                            weekday: "long",
                          }).format(parsedDate);

                          return (
                            <TableRow
                              key={`${r.id}-${i}`}
                              className="group/row transition-colors duration-200 hover:bg-slate-50/90 border-b border-slate-100 last:border-0"
                            >
                              <TableCell className="pl-5">
                                <p className="text-xs font-semibold text-slate-800 transition-colors">
                                  {formattedDate}
                                </p>
                                <p className="text-xs text-slate-400 transition-colors">
                                  {hariName}
                                </p>
                              </TableCell>
                              <TableCell>
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 transition-colors">
                                  {r.mapel || "Umum"}
                                </span>
                              </TableCell>
                              <TableCell className="text-right pr-5">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border transition-colors ${
                                    r.status && statusPillMap[r.status]
                                      ? statusPillMap[r.status]
                                      : "bg-slate-100 text-slate-500 border-slate-200"
                                  }`}
                                >
                                  {r.status || "Belum"}
                                </span>
                              </TableCell>
                            </TableRow>
                          );
                        } catch {
                          return null;
                        }
                      })
                    ) : (
                      <TableRow>
                        <TableCell
                          colSpan={3}
                          className="text-center py-10 text-xs text-slate-500"
                        >
                          Belum ada data riwayat presensi.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Grafik Per Mapel View */
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="pb-3.5 border-b border-slate-100 transition-colors">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2 transition-colors">
                <BarChart3 className="h-4 w-4 text-blue-600 transition-colors" />
                Grafik Kehadiran Per Mata Pelajaran
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 mt-0.5 transition-colors">
                Perbandingan frekuensi status kehadiran pada setiap mata
                pelajaran
              </CardDescription>
            </div>
            <div className="pt-2">
              <div className="h-[340px]">
                {perMapelChartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={perMapelChartData} barGap={2}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(148, 163, 184, 0.18)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="mapel"
                        tick={{ fontSize: 11, fill: "#64748B" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "#64748B" }}
                        axisLine={false}
                        tickLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#091524",
                          color: "#F8FAFC",
                          borderRadius: "8px",
                          border: "1px solid #1E293B",
                          fontSize: "12px",
                        }}
                        itemStyle={{ color: "#F8FAFC" }}
                      />
                      <Legend
                        iconType="circle"
                        wrapperStyle={{ fontSize: "12px" }}
                        formatter={(value) => (
                          <span className="text-slate-600 transition-colors">
                            {value}
                          </span>
                        )}
                      />
                      <Bar
                        dataKey="hadir"
                        name="Hadir"
                        fill="#10B981"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="izin"
                        name="Izin"
                        fill="#F59E0B"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="sakit"
                        name="Sakit"
                        fill="#3B82F6"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="alfa"
                        name="Alfa"
                        fill="#F43F5E"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-400 transition-colors">
                    <p className="text-xs">Belum ada data untuk ditampilkan</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-blue-600" />
                Rincian Per Mapel
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Akumulasi Hadir, Izin, Sakit, dan Alfa tiap mata pelajaran
              </CardDescription>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Mapel</TableHead>
                    <TableHead className="text-center">H</TableHead>
                    <TableHead className="text-center">I</TableHead>
                    <TableHead className="text-center">S</TableHead>
                    <TableHead className="text-center pr-5">A</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {perMapelChartData.map((row) => (
                    <TableRow
                      key={row.mapel}
                      className="group/row transition-colors duration-200 hover:bg-slate-50/90 border-b border-slate-100 last:border-0"
                    >
                      <TableCell className="pl-5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 transition-colors">
                          {row.mapel}
                        </span>
                      </TableCell>
                      <TableCell className="text-center font-mono font-semibold text-emerald-600 transition-colors">
                        {row.hadir}
                      </TableCell>
                      <TableCell className="text-center font-mono font-semibold text-amber-600 transition-colors">
                        {row.izin}
                      </TableCell>
                      <TableCell className="text-center font-mono font-semibold text-blue-600 transition-colors">
                        {row.sakit}
                      </TableCell>
                      <TableCell className="text-center font-mono font-semibold text-rose-600 pr-5 transition-colors">
                        {row.alfa}
                      </TableCell>
                    </TableRow>
                  ))}
                  {perMapelChartData.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="text-center py-10 text-xs text-slate-500"
                      >
                        Belum ada data absensi.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      )}
    </ModulePageShell>
  );
}
