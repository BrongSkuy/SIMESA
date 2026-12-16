"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FileImage,
  Loader2,
  MapPin,
  MessageSquare,
  Newspaper,
  PenSquare,
  Pin,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  User,
  AlertCircle,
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
  MADING_CATEGORIES,
  formatAgendaDateLong,
  formatMadingTimestampWib,
  getMadingCategoryStyle,
  getMadingStatusStyle,
  parseAgendaCalendarParts,
  type MadingPostItem,
  type MadingSummaryStats,
} from "@/lib/mading";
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

function handleInteractiveKeyDown(
  e: KeyboardEvent<HTMLElement>,
  action: () => void
) {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    action();
  }
}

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
        {/* Filter Bar Menyatu di Atas White Sheet */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul, ringkasan, lokasi, atau penulis..."
              className="pl-10 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === "papan" && pinnedOnly && (
              <button
                type="button"
                onClick={() => setPinnedOnly(false)}
                className="inline-flex items-center gap-1.5 h-10 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 text-xs font-semibold text-amber-900 transition-colors cursor-pointer"
              >
                <Pin className="h-3.5 w-3.5 text-amber-700" />
                Hanya Disematkan
                <X className="h-3.5 w-3.5 text-amber-700" />
              </button>
            )}

            {activeTab === "papan" && (
              <Select
                value={kategoriFilter}
                onValueChange={(v) => {
                  if (v) setKategoriFilter(v);
                }}
              >
                <SelectTrigger className="h-10 w-full sm:w-52 text-xs rounded-xl bg-slate-50 border-slate-200 cursor-pointer">
                  <SelectValue placeholder="Semua Kategori" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="semua" className="text-xs">
                    Semua Kategori
                  </SelectItem>
                  {MADING_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat} className="text-xs">
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
          </div>
        </div>

        {/* Area Konten Utama */}
        <div className="p-4 sm:p-6">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-[#1e3a8a]" />
              <p className="text-xs font-medium">
                Memuat daftar informasi sekolah...
              </p>
            </div>
          ) : visiblePosts.length === 0 ? (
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
                (activeTab === "moderasi" && moderationStatusFilter !== "semua")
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
          ) : activeTab === "agenda" ? (
            /* Tab 2: Agenda Kegiatan Kronologis */
            <div className="space-y-6">
              {upcomingAgendas.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-2 w-2 rounded-full bg-blue-600" />
                    <h2 className="text-sm font-bold text-slate-900">
                      Agenda Mendatang ({upcomingAgendas.length})
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {upcomingAgendas.map((post) => (
                      <AgendaCard
                        key={post.id}
                        post={post}
                        isPast={false}
                        onOpen={() => setDetailPost(post)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {pastAgendas.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-2 w-2 rounded-full bg-slate-400" />
                    <h2 className="text-sm font-bold text-slate-600">
                      Agenda Telah Terlaksana ({pastAgendas.length})
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {pastAgendas.map((post) => (
                      <AgendaCard
                        key={post.id}
                        post={post}
                        isPast={true}
                        onOpen={() => setDetailPost(post)}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : activeTab === "moderasi" ? (
            /* Tab 3: Antrean Moderasi Karya Siswa */
            <div className="space-y-3.5">
              {visiblePosts.map((post) => {
                const statusStyle = getMadingStatusStyle(post.status);
                const isApproving = quickApprovingId === post.id;
                return (
                  <article
                    key={post.id}
                    className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 hover:border-blue-300/80 hover:shadow-xs transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                            statusStyle.bg,
                            statusStyle.text,
                            statusStyle.border
                          )}
                        >
                          {statusStyle.label}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                          <User className="h-3.5 w-3.5 text-slate-400" />
                          {post.authorName}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                          <Clock className="h-3 w-3" />
                          {formatMadingTimestampWib(post.createdAt)}
                        </span>
                      </div>

                      <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                        {post.judul}
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        {post.ringkasan}
                      </p>

                      {post.status === "Ditolak" && post.catatanModerasi && (
                        <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-800 flex items-start gap-1.5">
                          <AlertCircle className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
                          <span>
                            Catatan revisi: {post.catatanModerasi}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setDetailPost(post)}
                        className="rounded-xl gap-1.5 text-xs cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Tinjau Lengkap
                      </Button>

                      {post.permissions.canModerate && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isApproving}
                          onClick={() => void handleQuickApprove(post)}
                          className="rounded-xl gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs cursor-pointer"
                        >
                          {isApproving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Setujui
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* Tab 1 (Papan Mading) & Tab 4 (Tulisan Saya) */
            <div className="space-y-6">
              {/* Sorotan Disematkan (khusus Tab Papan Mading) */}
              {pinnedPosts.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-amber-500" />
                    <h2 className="text-sm font-bold text-slate-900">
                      Sorotan Utama Disematkan
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {pinnedPosts.map((post) => (
                      <MadingSpotlightCard
                        key={post.id}
                        post={post}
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

              {/* Grid Artikel Reguler */}
              {regularPosts.length > 0 && (
                <section className="space-y-3">
                  {pinnedPosts.length > 0 && (
                    <h2 className="text-sm font-bold text-slate-900">
                      Informasi Terbaru Lainnya
                    </h2>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {regularPosts.map((post) => (
                      <MadingPostCard
                        key={post.id}
                        post={post}
                        showStatusBadge={activeTab === "saya"}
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

      {/* Dialog Tulis / Sunting */}
      <MadingEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        access={access}
        editingPost={editingPost}
        onSaved={() => {
          void fetchPosts(true);
        }}
      />

      {/* Dialog Baca Detail & Moderasi */}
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

function MadingSpotlightCard({
  post,
  onOpen,
  onEdit,
  onDelete,
  onBroadcast,
}: {
  post: MadingPostItem;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onBroadcast: () => void;
}) {
  const catStyle = getMadingCategoryStyle(post.kategori);
  return (
    <article className="group relative rounded-2xl border border-slate-200/90 bg-gradient-to-br from-[#091424] via-[#0d1e38] to-[#162d54] text-white overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
      {post.gambarSampul && (
        <div
          role="button"
          tabIndex={0}
          aria-label={`Buka detail ${post.judul}`}
          onClick={onOpen}
          onKeyDown={(e) => handleInteractiveKeyDown(e, onOpen)}
          className="relative aspect-video w-full overflow-hidden border-b border-white/10 bg-[#071120] cursor-pointer"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={post.gambarSampul}
            alt={post.judul}
            className="h-full w-full object-contain transition-all duration-300 group-hover:brightness-105"
          />
        </div>
      )}

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-bold text-slate-950">
              <Pin className="h-3 w-3" />
              Disematkan
            </span>
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                catStyle.darkBadge
              )}
            >
              {post.kategori}
            </span>
            {post.gambarPosterDetail && (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-blue-100">
                <FileImage className="h-3 w-3 text-amber-300" />
                Poster Detail
              </span>
            )}
          </div>

          <h3
            role="button"
            tabIndex={0}
            onClick={onOpen}
            onKeyDown={(e) => handleInteractiveKeyDown(e, onOpen)}
            className="text-base sm:text-lg font-bold text-white leading-snug group-hover:text-amber-200 transition-colors cursor-pointer"
          >
            {post.judul}
          </h3>

          <p className="text-xs text-blue-100/80 leading-relaxed line-clamp-2">
            {post.ringkasan}
          </p>

          {post.kategori === "Agenda Kegiatan" && post.tanggalAgenda && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-amber-200 pt-0.5">
              <span className="inline-flex items-center gap-1 font-medium">
                <Calendar className="h-3.5 w-3.5" />
                {formatAgendaDateLong(post.tanggalAgenda)}
              </span>
              {post.lokasiAgenda && (
                <span className="inline-flex items-center gap-1 text-blue-100/80">
                  <MapPin className="h-3.5 w-3.5" />
                  {post.lokasiAgenda}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
          <div className="text-[11px] text-blue-100/70 space-y-0.5">
            <p className="font-semibold text-white">{post.authorName}</p>
            <p className="font-mono text-[10px]">
              {formatMadingTimestampWib(post.publishedAt || post.createdAt)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {post.permissions.canEdit && (
              <button
                type="button"
                onClick={onEdit}
                title="Sunting"
                aria-label={`Sunting ${post.judul}`}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-blue-100 hover:text-white transition-colors cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
            )}
            {post.permissions.canDelete && (
              <button
                type="button"
                onClick={onDelete}
                title="Hapus"
                aria-label={`Hapus ${post.judul}`}
                className="p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-300/25 text-rose-200 hover:text-white transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            {post.permissions.canBroadcast && (
              <button
                type="button"
                onClick={onBroadcast}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-300/30 px-3 py-1.5 text-[11px] font-semibold text-emerald-100 transition-colors cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Siarkan WA
              </button>
            )}
            <button
              type="button"
              onClick={onOpen}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors cursor-pointer"
            >
              Baca Selengkapnya
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function MadingPostCard({
  post,
  showStatusBadge,
  onOpen,
  onEdit,
  onDelete,
  onBroadcast,
}: {
  post: MadingPostItem;
  showStatusBadge: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onBroadcast: () => void;
}) {
  const catStyle = getMadingCategoryStyle(post.kategori);
  const statusStyle = getMadingStatusStyle(post.status);

  return (
    <article className="group rounded-2xl border border-slate-200/90 bg-white overflow-hidden hover:border-blue-300/90 hover:shadow-sm transition-all flex flex-col">
      {post.gambarSampul ? (
        <div
          role="button"
          tabIndex={0}
          aria-label={`Buka detail ${post.judul}`}
          onClick={onOpen}
          onKeyDown={(e) => handleInteractiveKeyDown(e, onOpen)}
          className="relative aspect-video w-full bg-[#091424] border-b border-slate-200/80 overflow-hidden cursor-pointer"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={post.gambarSampul}
            alt={post.judul}
            className="h-full w-full object-contain transition-all duration-300 group-hover:brightness-105"
          />
        </div>
      ) : (
        <div className={cn("h-1.5 w-full bg-gradient-to-r", catStyle.accentBar)} />
      )}

      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
                catStyle.bg,
                catStyle.text,
                catStyle.border
              )}
            >
              {post.kategori}
            </span>
            {post.isPinned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                <Pin className="h-2.5 w-2.5" />
                Disematkan
              </span>
            )}
            {post.gambarPosterDetail && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                <FileImage className="h-2.5 w-2.5 text-[#1e3a8a]" />
                Poster Detail
              </span>
            )}
            {(showStatusBadge || post.status !== "Dipublikasikan") && (
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                  statusStyle.bg,
                  statusStyle.text,
                  statusStyle.border
                )}
              >
                {statusStyle.label}
              </span>
            )}
          </div>

          <h3
            role="button"
            tabIndex={0}
            onClick={onOpen}
            onKeyDown={(e) => handleInteractiveKeyDown(e, onOpen)}
            className="text-sm sm:text-base font-bold text-slate-900 leading-snug group-hover:text-[#1e3a8a] transition-colors cursor-pointer line-clamp-2"
          >
            {post.judul}
          </h3>

          <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
            {post.ringkasan}
          </p>

          {post.kategori === "Agenda Kegiatan" && post.tanggalAgenda && (
            <div className="rounded-lg bg-amber-50/70 border border-amber-200/70 px-2.5 py-1.5 text-[11px] text-amber-900 space-y-0.5">
              <div className="flex items-center gap-1.5 font-semibold">
                <Calendar className="h-3 w-3 text-amber-700 shrink-0" />
                <span>{formatAgendaDateLong(post.tanggalAgenda)}</span>
              </div>
              {post.lokasiAgenda && (
                <div className="flex items-center gap-1.5 text-amber-800 truncate">
                  <MapPin className="h-3 w-3 text-amber-700 shrink-0" />
                  <span className="truncate">{post.lokasiAgenda}</span>
                </div>
              )}
            </div>
          )}

          {post.status === "Ditolak" && post.catatanModerasi && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[11px] text-rose-800 line-clamp-2">
              Catatan revisi: {post.catatanModerasi}
            </div>
          )}
        </div>

        <div className="space-y-2.5 pt-3 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="truncate font-medium text-slate-700">
              {post.authorName}
            </span>
            <span className="font-mono text-[10px] shrink-0">
              {formatMadingTimestampWib(post.publishedAt || post.createdAt).split(",")[0]}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpen}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1e3a8a] hover:text-blue-700 transition-colors cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              Baca Artikel
            </button>

            <div className="flex items-center gap-1">
              {post.permissions.canBroadcast && (
                <button
                  type="button"
                  onClick={onBroadcast}
                  title="Siarkan Pengumuman ke WhatsApp"
                  aria-label={`Siarkan ${post.judul} ke WhatsApp`}
                  className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                </button>
              )}
              {post.permissions.canEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  title="Sunting"
                  aria-label={`Sunting ${post.judul}`}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#1e3a8a] hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
              )}
              {post.permissions.canDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  title="Hapus"
                  aria-label={`Hapus ${post.judul}`}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

function AgendaCard({
  post,
  isPast,
  onOpen,
}: {
  post: MadingPostItem;
  isPast: boolean;
  onOpen: () => void;
}) {
  const cal = parseAgendaCalendarParts(post.tanggalAgenda);
  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={`Buka detail agenda ${post.judul}`}
      onClick={onOpen}
      onKeyDown={(e) => handleInteractiveKeyDown(e, onOpen)}
      className={cn(
        "group rounded-2xl border p-4 transition-all cursor-pointer flex items-start gap-4",
        isPast
          ? "border-slate-200 bg-slate-50/60 hover:bg-white"
          : "border-slate-200/90 bg-white hover:border-blue-300 hover:shadow-xs"
      )}
    >
      <div
        className={cn(
          "w-16 shrink-0 rounded-xl border text-center py-2 px-1.5",
          isPast
            ? "bg-slate-100 border-slate-200 text-slate-600"
            : "bg-[#091424] border-[#1e3a8a] text-white"
        )}
      >
        <p
          className={cn(
            "text-[10px] font-bold uppercase tracking-wider",
            isPast ? "text-slate-500" : "text-amber-300"
          )}
        >
          {cal.monthShort}
        </p>
        <p className="text-xl font-extrabold font-mono tabular-nums leading-tight mt-0.5">
          {cal.day}
        </p>
        <p className="text-[10px] font-mono opacity-75">{cal.year}</p>
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold",
              isPast
                ? "bg-slate-100 text-slate-600 border-slate-200"
                : "bg-blue-50 text-blue-700 border-blue-200"
            )}
          >
            {isPast ? "Telah Terlaksana" : "Mendatang"}
          </span>
          {post.isPinned && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
              <Pin className="h-2.5 w-2.5" />
              Disematkan
            </span>
          )}
        </div>

        <h3 className="text-sm font-bold text-slate-900 group-hover:text-[#1e3a8a] transition-colors leading-snug">
          {post.judul}
        </h3>

        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
          {post.ringkasan}
        </p>

        {post.lokasiAgenda && (
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 pt-0.5">
            <MapPin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span className="truncate">{post.lokasiAgenda}</span>
          </div>
        )}
      </div>
    </article>
  );
}
