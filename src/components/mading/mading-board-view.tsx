"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  LayoutGrid,
  Loader2,
  Newspaper,
  PenSquare,
  Pin,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn, getTodayWIB } from "@/lib/utils";
import { useModuleAccess } from "@/components/layout/module-access-context";
import {
  ModulePageShell,
  type ModuleStatItem,
  type ModuleTabItem,
} from "@/components/shared/module-page-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Input } from "@/components/ui/input";
import {
  MADING_CATEGORIES,
  getMadingCategoryStyle,
  type MadingCategory,
  type MadingPostItem,
  type MadingSummaryStats,
} from "@/lib/mading";
import {
  MadingBoardHeaderPlate,
  MadingCategoryIcon,
} from "@/components/mading/mading-board-decor";
import {
  MadingAgendaCard,
  MadingModerationCard,
  MadingPostCard,
  MadingSpotlightCard,
  MadingUpcomingAgendaRail,
} from "@/components/mading/mading-cards";
import { MadingEditorDialog } from "@/components/mading/mading-editor-dialog";
import { MadingDetailDialog } from "@/components/mading/mading-detail-dialog";
import { MadingBroadcastDialog } from "@/components/mading/mading-broadcast-dialog";

type MadingTabKey = "papan" | "agenda" | "moderasi" | "saya";

interface MadingBoardViewProps {
  portalMode: "admin" | "guru" | "siswa";
}

const DEFAULT_STATS: MadingSummaryStats = {
  totalPublished: 0,
  pinnedCount: 0,
  upcomingAgendaCount: 0,
  pendingModerationCount: 0,
  mySubmissionsCount: 0,
  prestasiCount: 0,
};

export function MadingBoardView({ portalMode }: MadingBoardViewProps) {
  const { access, loading: accessLoading } = useModuleAccess();
  const [activeTab, setActiveTab] = useState<MadingTabKey>("papan");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [kategoriFilter, setKategoriFilter] = useState<string>("semua");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [moderationStatusFilter, setModerationStatusFilter] = useState<
    "semua" | "Menunggu Moderasi" | "Ditolak"
  >("semua");

  const [posts, setPosts] = useState<MadingPostItem[]>([]);
  const [stats, setStats] = useState<MadingSummaryStats>(DEFAULT_STATS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<MadingPostItem | null>(null);
  const [detailPost, setDetailPost] = useState<MadingPostItem | null>(null);
  const [broadcastPost, setBroadcastPost] = useState<MadingPostItem | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<MadingPostItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [quickApprovingId, setQuickApprovingId] = useState<string | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, []);

  const scopeForTab = (tab: MadingTabKey): string => {
    if (tab === "agenda") return "agenda";
    if (tab === "moderasi") return "moderation";
    if (tab === "saya") return "mine";
    return "published";
  };

  const fetchPosts = useCallback(
    async (silent = false) => {
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const params = new URLSearchParams();
        params.set("scope", scopeForTab(activeTab));
        if (activeTab === "papan" && kategoriFilter !== "semua") {
          params.set("kategori", kategoriFilter);
        }
        if (debouncedSearch) {
          params.set("search", debouncedSearch);
        }

        const res = await fetch(`/api/mading?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Gagal memuat papan mading sekolah.");
        }
        if (controller.signal.aborted) return;
        setPosts(Array.isArray(data.posts) ? data.posts : []);
        if (data.stats) setStats(data.stats);
      } catch (error: unknown) {
        if (
          controller.signal.aborted ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }
        toast.error(
          error instanceof Error
            ? error.message
            : "Gagal memuat papan mading sekolah."
        );
      } finally {
        if (fetchAbortRef.current === controller) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeTab, kategoriFilter, debouncedSearch]
  );

  useEffect(() => {
    if (!accessLoading) {
      void fetchPosts(false);
    }
  }, [accessLoading, fetchPosts]);

  const canCreate = access.canPublishMading || access.canSubmitMadingLiterasi;
  const isStudentMode =
    !access.canPublishMading && access.canSubmitMadingLiterasi;

  const tabs = useMemo<ModuleTabItem[]>(() => {
    const list: ModuleTabItem[] = [
      {
        key: "papan",
        label: "Papan Mading",
        badge: stats.totalPublished > 0 ? stats.totalPublished : undefined,
      },
      {
        key: "agenda",
        label: "Agenda Kegiatan",
        badge:
          stats.upcomingAgendaCount > 0 ? stats.upcomingAgendaCount : undefined,
      },
    ];

    if (access.canModerateMading) {
      list.push({
        key: "moderasi",
        label: "Antrean Moderasi",
        badge:
          stats.pendingModerationCount > 0
            ? stats.pendingModerationCount
            : undefined,
      });
    }

    if (canCreate) {
      list.push({
        key: "saya",
        label: isStudentMode ? "Karya Literasi Saya" : "Tulisan dan Draf Saya",
        badge:
          stats.mySubmissionsCount > 0 ? stats.mySubmissionsCount : undefined,
      });
    }

    return list;
  }, [
    access.canModerateMading,
    canCreate,
    isStudentMode,
    stats.mySubmissionsCount,
    stats.pendingModerationCount,
    stats.totalPublished,
    stats.upcomingAgendaCount,
  ]);

  const statItems = useMemo<ModuleStatItem[]>(() => {
    const fourthStat: ModuleStatItem = access.canModerateMading
      ? {
          label: "Menunggu Moderasi",
          value: (
            <span className="font-mono tabular-nums">
              {stats.pendingModerationCount}
            </span>
          ),
          sublabel:
            stats.pendingModerationCount > 0
              ? "Perlu tinjauan guru atau admin"
              : "Semua karya telah ditinjau",
          tone: stats.pendingModerationCount > 0 ? "rose" : "emerald",
          onClick: () => {
            setPinnedOnly(false);
            setSearch("");
            setModerationStatusFilter("Menunggu Moderasi");
            setActiveTab("moderasi");
          },
          active: activeTab === "moderasi",
        }
      : isStudentMode
        ? {
            label: "Karya Literasi Saya",
            value: (
              <span className="font-mono tabular-nums">
                {stats.mySubmissionsCount}
              </span>
            ),
            sublabel: "Total karya yang Anda kirimkan",
            tone: "emerald",
            onClick: () => {
              setPinnedOnly(false);
              setSearch("");
              setActiveTab("saya");
            },
            active: activeTab === "saya",
          }
        : {
            label: "Prestasi Sekolah",
            value: (
              <span className="font-mono tabular-nums">
                {stats.prestasiCount}
              </span>
            ),
            sublabel: "Kabar capaian siswa dan sekolah",
            tone: "emerald",
            onClick: () => {
              setPinnedOnly(false);
              setSearch("");
              setActiveTab("papan");
              setKategoriFilter("Prestasi Sekolah");
            },
            active:
              activeTab === "papan" &&
              kategoriFilter === "Prestasi Sekolah" &&
              !pinnedOnly,
          };

    return [
      {
        label: "Informasi Terbit",
        value: (
          <span className="font-mono tabular-nums">{stats.totalPublished}</span>
        ),
        sublabel: "Aktif di papan mading sekolah",
        tone: "default",
        onClick: () => {
          setPinnedOnly(false);
          setSearch("");
          setActiveTab("papan");
          setKategoriFilter("semua");
        },
        active:
          activeTab === "papan" &&
          kategoriFilter === "semua" &&
          !pinnedOnly,
      },
      {
        label: "Disematkan",
        value: (
          <span className="font-mono tabular-nums">{stats.pinnedCount}</span>
        ),
        sublabel: "Sorotan utama bagian atas",
        tone: "amber",
        onClick: () => {
          setSearch("");
          setActiveTab("papan");
          setKategoriFilter("semua");
          setPinnedOnly((prev) => (activeTab === "papan" ? !prev : true));
        },
        active: activeTab === "papan" && pinnedOnly,
      },
      {
        label: "Agenda Mendatang",
        value: (
          <span className="font-mono tabular-nums">
            {stats.upcomingAgendaCount}
          </span>
        ),
        sublabel: "Jadwal kegiatan sekolah aktif",
        tone: "blue",
        onClick: () => {
          setPinnedOnly(false);
          setSearch("");
          setActiveTab("agenda");
        },
        active: activeTab === "agenda",
      },
      fourthStat,
    ];
  }, [
    access.canModerateMading,
    activeTab,
    isStudentMode,
    kategoriFilter,
    pinnedOnly,
    stats.mySubmissionsCount,
    stats.pendingModerationCount,
    stats.pinnedCount,
    stats.prestasiCount,
    stats.totalPublished,
    stats.upcomingAgendaCount,
  ]);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/mading/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menghapus informasi mading.");
      }
      toast.success("Informasi mading berhasil dihapus.");
      if (detailPost?.id === deleteTarget.id) {
        setDetailPost(null);
      }
      setDeleteTarget(null);
      await fetchPosts(true);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Gagal menghapus informasi mading."
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleQuickApprove = async (post: MadingPostItem) => {
    setQuickApprovingId(post.id);
    try {
      const res = await fetch(`/api/mading/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyetujui karya literasi.");
      }
      toast.success(
        `Karya "${post.judul}" disetujui dan diterbitkan di papan mading.`
      );
      await fetchPosts(true);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : "Gagal menyetujui karya."
      );
    } finally {
      setQuickApprovingId(null);
    }
  };

  const visiblePosts = useMemo(() => {
    if (activeTab === "papan" && pinnedOnly) {
      return posts.filter((p) => p.isPinned);
    }
    if (activeTab === "moderasi" && moderationStatusFilter !== "semua") {
      return posts.filter((p) => p.status === moderationStatusFilter);
    }
    return posts;
  }, [activeTab, moderationStatusFilter, pinnedOnly, posts]);

  const pinnedPosts = useMemo(
    () =>
      activeTab === "papan" &&
      (pinnedOnly || (!debouncedSearch && kategoriFilter === "semua"))
        ? visiblePosts.filter((p) => p.isPinned)
        : [],
    [activeTab, debouncedSearch, kategoriFilter, pinnedOnly, visiblePosts]
  );

  const regularPosts = useMemo(
    () =>
      pinnedOnly
        ? []
        : pinnedPosts.length > 0
          ? visiblePosts.filter((p) => !p.isPinned)
          : visiblePosts,
    [pinnedOnly, pinnedPosts.length, visiblePosts]
  );

  const todayWib = getTodayWIB();

  // Ekstrak agenda terdekat dari data papan yang sudah dimuat tanpa panggilan API tambahan
  const boardUpcomingAgendas = useMemo(() => {
    if (
      activeTab !== "papan" ||
      pinnedOnly ||
      kategoriFilter !== "semua" ||
      Boolean(debouncedSearch)
    ) {
      return [];
    }
    return posts
      .filter(
        (p) =>
          p.kategori === "Agenda Kegiatan" &&
          Boolean(p.tanggalAgenda) &&
          String(p.tanggalAgenda) >= todayWib
      )
      .sort((a, b) =>
        String(a.tanggalAgenda || "").localeCompare(String(b.tanggalAgenda || ""))
      );
  }, [activeTab, debouncedSearch, kategoriFilter, pinnedOnly, posts, todayWib]);

  const upcomingAgendas = useMemo(
    () =>
      activeTab === "agenda"
        ? visiblePosts.filter((p) => (p.tanggalAgenda || "") >= todayWib)
        : [],
    [activeTab, visiblePosts, todayWib]
  );
  const pastAgendas = useMemo(
    () =>
      activeTab === "agenda"
        ? visiblePosts.filter((p) => (p.tanggalAgenda || "") < todayWib)
        : [],
    [activeTab, visiblePosts, todayWib]
  );

  const hasActiveBoardFilter =
    Boolean(search.trim()) ||
    (activeTab === "papan" && (kategoriFilter !== "semua" || pinnedOnly)) ||
    (activeTab === "moderasi" && moderationStatusFilter !== "semua");

  const resetActiveFilters = () => {
    setSearch("");
    setPinnedOnly(false);
    if (activeTab === "papan") {
      setKategoriFilter("semua");
    }
    if (activeTab === "moderasi") {
      setModerationStatusFilter("semua");
    }
  };

  const boardPlateMeta = useMemo(() => {
    if (activeTab === "agenda") {
      return {
        title: "Kalender dan Agenda Kegiatan",
        subtitle: "Jadwal kegiatan mendatang dan arsip kegiatan sekolah",
        countLabel: `${visiblePosts.length} Agenda`,
      };
    }
    if (activeTab === "moderasi") {
      return {
        title: "Meja Redaksi Moderasi Karya",
        subtitle:
          "Tinjauan kelayakan karya literasi siswa sebelum terbit di papan mading",
        countLabel: `${visiblePosts.length} Antrean`,
      };
    }
    if (activeTab === "saya") {
      return {
        title: isStudentMode
          ? "Karya Literasi Saya"
          : "Tulisan dan Draf Saya",
        subtitle: isStudentMode
          ? "Pantau status moderasi dan riwayat karya literasi yang Anda kirimkan"
          : "Kelola draf dan seluruh informasi mading yang Anda terbitkan",
        countLabel: `${visiblePosts.length} Kiriman`,
      };
    }
    if (pinnedOnly) {
      return {
        title: "Sorotan Utama Disematkan",
        subtitle:
          "Pengumuman dan informasi prioritas yang terpasang di puncak papan",
        countLabel: `${visiblePosts.length} Sorotan`,
      };
    }
    if (kategoriFilter !== "semua") {
      const catStyle = getMadingCategoryStyle(kategoriFilter as MadingCategory);
      return {
        title: `Rubrik ${kategoriFilter}`,
        subtitle: catStyle.rubricSubtitle,
        countLabel: `${visiblePosts.length} Informasi`,
      };
    }
    return {
      title: "Papan Mading Sekolah",
      subtitle:
        "Pusat pengumuman resmi, agenda kegiatan, prestasi, dan karya literasi siswa",
      countLabel: `${visiblePosts.length} Informasi`,
    };
  }, [
    activeTab,
    isStudentMode,
    kategoriFilter,
    pinnedOnly,
    visiblePosts.length,
  ]);

  const pageDescription =
    portalMode === "admin"
      ? access.canPublishMading
        ? "Kelola pengumuman resmi sekolah, agenda kegiatan, moderasi karya literasi siswa, dan siaran WhatsApp orang tua."
        : "Pantau pengumuman resmi, agenda kegiatan, prestasi sekolah, dan karya literasi siswa SMK Penerbangan Dirghantara."
      : portalMode === "guru"
        ? "Publikasikan informasi dan agenda sekolah serta tinjau karya literasi siswa sebelum terbit di papan mading."
        : "Baca pengumuman resmi sekolah, agenda kegiatan mendatang, kabar prestasi, dan kirimkan karya literasi Anda.";

  if (accessLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-[#1e3a8a]" />
        <p className="text-xs font-medium">Memuat Mading Sekolah...</p>
      </div>
    );
  }

  return (
    <>
      <ModulePageShell
        title="Mading dan Informasi Sekolah"
        description={pageDescription}
        icon={Newspaper}
        theme="navy"
        backdropSrc="/school-building.jpg"
        stats={statItems}
        tabs={tabs}
        tabsLabel="Navigasi bagian Mading Sekolah"
        activeTab={activeTab}
        onTabChange={(key) => {
          setPinnedOnly(false);
          setActiveTab(key as MadingTabKey);
        }}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchPosts(true)}
              disabled={refreshing}
              className="bg-white/[0.08] hover:bg-white/15 border border-white/20 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-100 backdrop-blur-xs transition-all cursor-pointer inline-flex items-center gap-1.5"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
              Muat Ulang
            </button>

            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setEditingPost(null);
                  setEditorOpen(true);
                }}
                className="bg-blue-600 hover:bg-blue-500 border border-blue-400/25 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer inline-flex items-center gap-1.5"
              >
                <PenSquare className="h-3.5 w-3.5" />
                {isStudentMode ? "Kirim Karya Literasi" : "Tulis Informasi"}
              </button>
            )}
          </div>
        }
      >
        {/* Filter Bar dan Navigasi Rubrik Papan Menyatu di Atas White Sheet */}
        <div className="p-4 sm:p-5 border-b border-slate-200/80 bg-white space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Cari informasi mading sekolah"
                placeholder="Cari judul, ringkasan, lokasi, atau penulis..."
                className="pl-10 pr-9 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Hapus kata kunci pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeTab === "papan" && (
                <button
                  type="button"
                  aria-pressed={pinnedOnly}
                  onClick={() => {
                    const nextPinned = !pinnedOnly;
                    setPinnedOnly(nextPinned);
                    if (nextPinned) {
                      setKategoriFilter("semua");
                    }
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 h-10 rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a8a]",
                    pinnedOnly
                      ? "border-amber-400 bg-amber-100 text-amber-950 shadow-2xs"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-900"
                  )}
                >
                  <Pin
                    className={cn(
                      "h-3.5 w-3.5",
                      pinnedOnly ? "text-amber-700" : "text-slate-500"
                    )}
                    aria-hidden="true"
                  />
                  <span>Disematkan</span>
                  {stats.pinnedCount > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 font-mono tabular-nums text-[10px] font-bold leading-none",
                        pinnedOnly
                          ? "bg-amber-300/80 text-amber-950"
                          : "bg-slate-200/80 text-slate-700"
                      )}
                    >
                      {stats.pinnedCount}
                    </span>
                  )}
                </button>
              )}

              {activeTab === "moderasi" && (
                <div
                  className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1"
                  role="group"
                  aria-label="Filter status moderasi"
                >
                  {(
                    [
                      { key: "semua", label: "Semua" },
                      { key: "Menunggu Moderasi", label: "Menunggu" },
                      { key: "Ditolak", label: "Perlu Revisi" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={moderationStatusFilter === opt.key}
                      onClick={() => setModerationStatusFilter(opt.key)}
                      className={cn(
                        "rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                        moderationStatusFilter === opt.key
                          ? "bg-[#1e3a8a] text-white shadow-2xs"
                          : "text-slate-600 hover:bg-white hover:text-slate-900"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {hasActiveBoardFilter && (
                <button
                  type="button"
                  onClick={resetActiveFilters}
                  className="inline-flex items-center gap-1.5 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Atur Ulang
                </button>
              )}
            </div>
          </div>

          {/* Baris Rubrik Papan Mading Interaktif (khusus Tab Papan Mading) */}
          {activeTab === "papan" && (
            <div
              role="group"
              aria-label="Pilih rubrik papan mading"
              className="mading-rubric-scroll flex items-center gap-2 overflow-x-auto pb-0.5"
            >
              <button
                type="button"
                aria-pressed={kategoriFilter === "semua" && !pinnedOnly}
                onClick={() => {
                  setPinnedOnly(false);
                  setKategoriFilter("semua");
                }}
                className={cn(
                  "snap-start shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a8a]",
                  kategoriFilter === "semua" && !pinnedOnly
                    ? "bg-[#091424] text-white border-[#091424] shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-white hover:border-slate-300 hover:text-slate-900"
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Semua Rubrik
              </button>

              {MADING_CATEGORIES.map((cat) => {
                const style = getMadingCategoryStyle(cat);
                const isSelected = kategoriFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setPinnedOnly(false);
                      setKategoriFilter(cat);
                    }}
                    className={cn(
                      "snap-start shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a8a]",
                      isSelected
                        ? style.chipActive
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300 hover:text-slate-900"
                    )}
                  >
                    <MadingCategoryIcon
                      kategori={cat}
                      className={cn(
                        "h-3.5 w-3.5",
                        isSelected ? "text-white" : style.iconColor
                      )}
                    />
                    {cat}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Area Kanvas Papan Mading (Clean Architectural Pinboard Surface) */}
        <div className="mading-board-surface p-4 sm:p-6 space-y-6">
          {!loading && (
            <MadingBoardHeaderPlate
              title={boardPlateMeta.title}
              subtitle={boardPlateMeta.subtitle}
              todayWib={todayWib}
              countLabel={boardPlateMeta.countLabel}
            />
          )}

          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-[#1e3a8a]" />
              <p className="text-xs font-medium">
                Memuat papan informasi sekolah...
              </p>
            </div>
          ) : visiblePosts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white/90 py-4">
              <EmptyState
                icon={Newspaper}
                title={
                  activeTab === "moderasi"
                    ? "Tidak Ada Antrean Moderasi"
                    : activeTab === "saya"
                      ? isStudentMode
                        ? "Belum Ada Karya Literasi Anda"
                        : "Belum Ada Tulisan atau Draf Anda"
                      : activeTab === "agenda"
                        ? "Belum Ada Agenda Kegiatan"
                        : pinnedOnly
                          ? "Belum Ada Informasi Disematkan"
                          : "Belum Ada Informasi Mading"
                }
                description={
                  debouncedSearch ||
                  kategoriFilter !== "semua" ||
                  pinnedOnly ||
                  (activeTab === "moderasi" &&
                    moderationStatusFilter !== "semua")
                    ? "Tidak ditemukan kiriman yang sesuai dengan kata kunci atau filter saat ini."
                    : activeTab === "moderasi"
                      ? "Seluruh karya literasi siswa telah selesai ditinjau oleh guru atau administrator."
                      : isStudentMode && activeTab === "saya"
                        ? "Mulai kirimkan artikel, esai, atau kisah inspiratif Anda untuk diterbitkan di Mading Sekolah."
                        : "Belum ada informasi yang ditampilkan pada bagian ini."
                }
                actionLabel={
                  canCreate && (activeTab === "papan" || activeTab === "saya")
                    ? isStudentMode
                      ? "Kirim Karya Literasi"
                      : "Tulis Informasi Pertama"
                    : undefined
                }
                onAction={
                  canCreate && (activeTab === "papan" || activeTab === "saya")
                    ? () => {
                        setEditingPost(null);
                        setEditorOpen(true);
                      }
                    : undefined
                }
              />
            </div>
          ) : activeTab === "agenda" ? (
            /* Tab 2: Linimasa Agenda Kegiatan Kronologis */
            <div className="space-y-7">
              {upcomingAgendas.length > 0 && (
                <section className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#1e3a8a] text-amber-300">
                        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <h2 className="text-sm font-bold text-slate-900">
                        Agenda Mendatang
                      </h2>
                      <span className="rounded-full bg-blue-100 border border-blue-200 px-2 py-0.5 font-mono tabular-nums text-[10px] font-bold text-[#1e3a8a]">
                        {upcomingAgendas.length}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {upcomingAgendas.map((post) => (
                      <MadingAgendaCard
                        key={post.id}
                        post={post}
                        isPast={false}
                        todayWib={todayWib}
                        onOpen={() => setDetailPost(post)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {pastAgendas.length > 0 && (
                <section className="space-y-3.5">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-slate-600">
                      Arsip Agenda Telah Terlaksana
                    </h2>
                    <span className="rounded-full bg-slate-200/80 px-2 py-0.5 font-mono tabular-nums text-[10px] font-bold text-slate-600">
                      {pastAgendas.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {pastAgendas.map((post) => (
                      <MadingAgendaCard
                        key={post.id}
                        post={post}
                        isPast={true}
                        todayWib={todayWib}
                        onOpen={() => setDetailPost(post)}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : activeTab === "moderasi" ? (
            /* Tab 3: Meja Redaksi Antrean Moderasi Karya Siswa */
            <div className="space-y-4">
              {visiblePosts.map((post) => (
                <MadingModerationCard
                  key={post.id}
                  post={post}
                  isApproving={quickApprovingId === post.id}
                  onOpen={() => setDetailPost(post)}
                  onQuickApprove={() => void handleQuickApprove(post)}
                />
              ))}
            </div>
          ) : (
            /* Tab 1 (Papan Mading) dan Tab 4 (Tulisan Saya) */
            <div className="space-y-7">
              {/* Zona 1: Sorotan Utama Disematkan (khusus Tab Papan Mading) */}
              {pinnedPosts.length > 0 && (
                <section className="space-y-3.5">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#091424] text-amber-300 shadow-2xs">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <h2 className="text-sm font-bold text-slate-900">
                      Sorotan Utama Disematkan
                    </h2>
                    <span className="rounded-full bg-amber-100 border border-amber-200 px-2 py-0.5 font-mono tabular-nums text-[10px] font-bold text-amber-900">
                      {pinnedPosts.length}
                    </span>
                  </div>

                  {pinnedPosts.length === 1 ? (
                    <MadingSpotlightCard
                      post={pinnedPosts[0]}
                      variant="featured"
                      todayWib={todayWib}
                      onOpen={() => setDetailPost(pinnedPosts[0])}
                      onEdit={() => {
                        setEditingPost(pinnedPosts[0]);
                        setEditorOpen(true);
                      }}
                      onDelete={() => setDeleteTarget(pinnedPosts[0])}
                      onBroadcast={() => setBroadcastPost(pinnedPosts[0])}
                    />
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                      {pinnedPosts.map((post) => (
                        <MadingSpotlightCard
                          key={post.id}
                          post={post}
                          variant="grid"
                          todayWib={todayWib}
                          onOpen={() => setDetailPost(post)}
                          onEdit={() => {
                            setEditingPost(post);
                            setEditorOpen(true);
                          }}
                          onDelete={() => setDeleteTarget(post)}
                          onBroadcast={() => setBroadcastPost(post)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Zona 2: Pita Agenda Terdekat Otomatis di Tab Papan Mading */}
              {boardUpcomingAgendas.length > 0 && (
                <MadingUpcomingAgendaRail
                  agendas={boardUpcomingAgendas}
                  todayWib={todayWib}
                  onOpen={(post) => setDetailPost(post)}
                  onViewAll={() => {
                    setPinnedOnly(false);
                    setActiveTab("agenda");
                  }}
                />
              )}

              {/* Zona 3: Papan Tempel Informasi (Variasi 4 Rubrik) */}
              {regularPosts.length > 0 && (
                <section className="space-y-3.5">
                  {(pinnedPosts.length > 0 ||
                    boardUpcomingAgendas.length > 0) && (
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-blue-100 text-[#1e3a8a]">
                        <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <h2 className="text-sm font-bold text-slate-900">
                        Papan Tempel Informasi Terbaru
                      </h2>
                      <span className="rounded-full bg-slate-200/80 px-2 py-0.5 font-mono tabular-nums text-[10px] font-bold text-slate-700">
                        {regularPosts.length}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                    {regularPosts.map((post) => (
                      <MadingPostCard
                        key={post.id}
                        post={post}
                        showStatusBadge={activeTab === "saya"}
                        todayWib={todayWib}
                        onOpen={() => setDetailPost(post)}
                        onEdit={() => {
                          setEditingPost(post);
                          setEditorOpen(true);
                        }}
                        onDelete={() => setDeleteTarget(post)}
                        onBroadcast={() => setBroadcastPost(post)}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </ModulePageShell>

      {/* Dialog Tulis dan Sunting */}
      <MadingEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        access={access}
        editingPost={editingPost}
        onSaved={() => {
          void fetchPosts(true);
        }}
      />

      {/* Dialog Baca Detail dan Moderasi */}
      <MadingDetailDialog
        open={Boolean(detailPost)}
        onOpenChange={(open) => {
          if (!open) setDetailPost(null);
        }}
        post={detailPost}
        onEdit={(post) => {
          setEditingPost(post);
          setEditorOpen(true);
        }}
        onRequestDelete={(post) => {
          setDetailPost(null);
          setDeleteTarget(post);
        }}
        onRequestBroadcast={(post) => {
          setDetailPost(null);
          setBroadcastPost(post);
        }}
        onPostUpdated={(updated) => {
          setDetailPost(updated);
          void fetchPosts(true);
        }}
      />

      {/* Dialog Siaran WhatsApp */}
      <MadingBroadcastDialog
        open={Boolean(broadcastPost)}
        onOpenChange={(open) => {
          if (!open) setBroadcastPost(null);
        }}
        post={broadcastPost}
        onBroadcasted={(postId, broadcastedAt) => {
          if (detailPost?.id === postId) {
            setDetailPost({ ...detailPost, broadcastedAt });
          }
          void fetchPosts(true);
        }}
      />

      {/* Dialog Konfirmasi Hapus */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus Informasi Mading"
        description={
          deleteTarget
            ? `Apakah Anda yakin ingin menghapus "${deleteTarget.judul}" secara permanen? Tindakan ini tidak dapat dibatalkan.`
            : ""
        }
        confirmLabel="Ya, Hapus"
        variant="destructive"
        loading={deleting}
        onConfirm={handleDeleteConfirm}
      />
    </>
  );
}
