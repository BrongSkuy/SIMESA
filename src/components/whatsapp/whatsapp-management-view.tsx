"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import {
  MessageSquare,
  RefreshCw,
  Play,
  QrCode,
  KeyRound,
  Unplug,
  Save,
  Send,
  Search,
  Edit,
  CheckCircle2,
  Clock,
  AlertCircle,
  ExternalLink,
  RotateCcw,
  Eye,
  Loader2,
  Smartphone,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  MoonStar,
  Trash2,
  Zap,
  Radio,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DEFAULT_SENDER_NAME,
  DEFAULT_SENDER_PHONE,
  PROVIDER_MODE_LABELS,
  SESSION_STATE_LABELS,
  TRIGGER_MODE_LABELS,
  WHATSAPP_ATTENDANCE_STATUSES,
  WHATSAPP_DAY_OPTIONS,
  WHATSAPP_LOG_CATEGORIES,
  WHATSAPP_LOG_STATUSES,
  WHATSAPP_TEMPLATE_VARIABLES,
  buildWaMeUrl,
  formatPhoneDisplay,
  formatTanggalIndonesiaLengkap,
  getCurrentWibParts,
  getLogStatusBadgeClass,
  getSessionStatusBadgeClass,
  renderWhatsappTemplate,
  type WhatsappAttendanceStatus,
  type WhatsappLogCategory,
  type WhatsappLogStatus,
  type WhatsappProgressPhase,
  type WhatsappProviderMode,
  type WhatsappSessionState,
  type WhatsappTemplateCategory,
  type WhatsappTriggerMode,
} from "@/lib/whatsapp";

interface WhatsappSettingsData {
  id: string;
  senderName: string;
  senderPhone: string;
  providerMode: WhatsappProviderMode;
  triggerMode: WhatsappTriggerMode;
  autoScheduleEnabled: boolean;
  scheduledTime: string;
  scheduledDaysList: number[];
  timezone: string;
  notifyStatusesList: WhatsappAttendanceStatus[];
  activeTemplateKode: string;
  vercelScheduleSyncedAt: string | null;
  vercelScheduleSyncStatus: string | null;
  messageDelayMs: number;
  quietHoursStart: string;
  quietHoursEnd: string;
  retryLimit: number;
  updatedAt: string;
}

interface WhatsappSessionData {
  status: WhatsappSessionState;
  qrDataUrl: string | null;
  pairingCode: string | null;
  connectedPhone: string | null;
  requestedAction: string;
  requestedPhone: string | null;
  lastError: string | null;
  lastHeartbeatAt: string | null;
  isWorkerOnline: boolean;
  updatedAt: string;
}

interface RecipientRow {
  id: string;
  nis: string;
  namaLengkap: string;
  kelas: string;
  namaOrtu: string | null;
  noWaOrtu: string | null;
  waOptIn: boolean;
}

interface TemplateRow {
  id: string;
  kode: string;
  nama: string;
  kategori: WhatsappTemplateCategory;
  isiTemplate: string;
  isActive: boolean;
  updatedAt: string;
}

interface LogRow {
  id: string;
  studentId: string | null;
  senderPhone: string;
  recipientName: string;
  recipientPhone: string;
  kategori: WhatsappLogCategory;
  triggerMode: string;
  templateKode: string | null;
  pesan: string;
  status: WhatsappLogStatus;
  providerResponse: string | null;
  retryCount: number;
  createdAt: string;
  sentAt: string | null;
}

interface LogsResponse {
  logs: LogRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    totalTerkirim: number;
    totalSimulasi: number;
    totalAntrean: number;
    totalGagal: number;
    hariIni: number;
    terkirimHariIni: number;
    simulasiHariIni: number;
    tanpaNomorWa: number;
    totalSiswaAktif: number;
  };
}

interface TodayProgressData {
  tanggal: string;
  nowTimeHHMM: string;
  providerMode: WhatsappProviderMode;
  scheduledTime: string;
  autoScheduleEnabled: boolean;
  isScheduledDayActive?: boolean;
  isWithinScheduleWindow?: boolean;
  attendanceMatchedCount: number;
  eligibleWithPhoneCount: number;
  missingPhoneCount: number;
  optOutCount: number;
  todayLogs: {
    terkirim: number;
    simulasi: number;
    antrean: number;
    gagal: number;
    total: number;
  };
  scheduledBatch: {
    terkirim: number;
    simulasi: number;
    antrean: number;
    gagal: number;
  };
  phase: WhatsappProgressPhase;
  percentage: number;
  totalTarget: number;
  completedCount: number;
  remainingCount: number;
  etaSeconds: number;
  minutesUntilSchedule: number | null;
  lastActivityAt: string | null;
}

interface ClassRow {
  id: string;
  namaKelas: string;
  tingkat: string;
}

function formatDateTimeId(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

export function WhatsappManagementView() {
  const { access } = useModuleAccess();
  const canManage = access.canManageWhatsapp;
  const canPreviewParentMonitoring =
    access.isAdmin || access.isExecutiveReadOnly;
  const showRecipientActionCol = canManage || canPreviewParentMonitoring;

  const [activeTab, setActiveTab] = useState("jadwal");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Core data
  const [settings, setSettings] = useState<WhatsappSettingsData | null>(null);
  const [session, setSession] = useState<WhatsappSessionData | null>(null);
  const [recipients, setRecipients] = useState<RecipientRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [progress, setProgress] = useState<TodayProgressData | null>(null);
  const [switchingLiveMode, setSwitchingLiveMode] = useState(false);
  const [logsData, setLogsData] = useState<LogsResponse>({
    logs: [],
    total: 0,
    page: 1,
    limit: 15,
    totalPages: 1,
    summary: {
      totalTerkirim: 0,
      totalSimulasi: 0,
      totalAntrean: 0,
      totalGagal: 0,
      hariIni: 0,
      terkirimHariIni: 0,
      simulasiHariIni: 0,
      tanpaNomorWa: 0,
      totalSiswaAktif: 0,
    },
  });

  // Tab 1: Pengirim & Jadwal form state
  const [senderName, setSenderName] = useState(DEFAULT_SENDER_NAME);
  const [senderPhone, setSenderPhone] = useState(DEFAULT_SENDER_PHONE);
  const [providerMode, setProviderMode] =
    useState<WhatsappProviderMode>("SIMULATION");
  const [triggerMode, setTriggerMode] = useState<WhatsappTriggerMode>("HYBRID");
  const [autoScheduleEnabled, setAutoScheduleEnabled] = useState(true);
  const [scheduledTime, setScheduledTime] = useState("09:30");
  const [scheduledDays, setScheduledDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [notifyStatuses, setNotifyStatuses] = useState<
    WhatsappAttendanceStatus[]
  >(["Alfa"]);
  const [activeTemplateKode, setActiveTemplateKode] =
    useState("PRESENSI_HARIAN");
  const [messageDelayMs, setMessageDelayMs] = useState(3000);
  const [quietHoursStart, setQuietHoursStart] = useState("20:00");
  const [quietHoursEnd, setQuietHoursEnd] = useState("06:00");
  const [savingSettings, setSavingSettings] = useState(false);
  const [sessionActionLoading, setSessionActionLoading] = useState<
    string | null
  >(null);
  const [runningScheduleNow, setRunningScheduleNow] = useState(false);

  // Tab 2: Penerima filter & edit modal
  const [recipientSearch, setRecipientSearch] = useState("");
  const [recipientKelas, setRecipientKelas] = useState("all");
  const [recipientPhoneFilter, setRecipientPhoneFilter] = useState("all");
  const [editRecipient, setEditRecipient] = useState<RecipientRow | null>(null);
  const [editNamaOrtu, setEditNamaOrtu] = useState("");
  const [editNoWaOrtu, setEditNoWaOrtu] = useState("");
  const [editWaOptIn, setEditWaOptIn] = useState(true);
  const [savingRecipient, setSavingRecipient] = useState(false);

  // Tab 3: Template editor
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [tplKode, setTplKode] = useState("");
  const [tplNama, setTplNama] = useState("");
  const [tplKategori, setTplKategori] =
    useState<WhatsappTemplateCategory>("Presensi");
  const [tplIsi, setTplIsi] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const templateTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Tab 4: Uji Kirim & Siaran
  const [testRecipientMode, setTestRecipientMode] = useState<string>("custom");
  const [testPhone, setTestPhone] = useState("628815372813");
  const [testName, setTestName] = useState("Ziyad");
  const [testTemplateKode, setTestTemplateKode] = useState("PRESENSI_HARIAN");
  const [testCustomMessage, setTestCustomMessage] = useState("");
  const [sendingTest, setSendingTest] = useState(false);

  const [broadcastScope, setBroadcastScope] = useState<
    "semua" | "kelas" | "tingkat"
  >("semua");
  const [broadcastTargetValue, setBroadcastTargetValue] = useState("");
  const [broadcastTemplateKode, setBroadcastTemplateKode] =
    useState("PENGUMUMAN_UMUM");
  const [broadcastMessage, setBroadcastMessage] = useState("");
  const [broadcastScheduled, setBroadcastScheduled] = useState(false);
  const [broadcastScheduleAt, setBroadcastScheduleAt] = useState("");
  const [confirmBroadcastOpen, setConfirmBroadcastOpen] = useState(false);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // Tab 5: Riwayat filter & detail
  const [logPage, setLogPage] = useState(1);
  const [logStatus, setLogStatus] = useState("all");
  const [logKategori, setLogKategori] = useState("all");
  const [logSearch, setLogSearch] = useState("");
  const [debouncedLogSearch, setDebouncedLogSearch] = useState("");
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);
  const [detailLog, setDetailLog] = useState<LogRow | null>(null);
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);
  const [deleteLogTarget, setDeleteLogTarget] = useState<
    | { mode: "single"; log: LogRow }
    | { mode: "bulk"; scope: "simulation" | "failed" | "all"; label: string }
    | null
  >(null);
  const [deletingLogs, setDeletingLogs] = useState(false);

  const hydrateSettingsForm = useCallback((data: WhatsappSettingsData) => {
    setSenderName(data.senderName || DEFAULT_SENDER_NAME);
    setSenderPhone(data.senderPhone || DEFAULT_SENDER_PHONE);
    setProviderMode(data.providerMode || "SIMULATION");
    setTriggerMode(data.triggerMode || "HYBRID");
    setAutoScheduleEnabled(Boolean(data.autoScheduleEnabled));
    setScheduledTime(data.scheduledTime || "09:30");
    setScheduledDays(
      data.scheduledDaysList?.length ? data.scheduledDaysList : [1, 2, 3, 4, 5]
    );
    setNotifyStatuses(
      data.notifyStatusesList?.length ? data.notifyStatusesList : ["Alfa"]
    );
    setActiveTemplateKode(data.activeTemplateKode || "PRESENSI_HARIAN");
    setMessageDelayMs(data.messageDelayMs || 3000);
    setQuietHoursStart(data.quietHoursStart || "20:00");
    setQuietHoursEnd(data.quietHoursEnd || "06:00");
  }, []);

  const fetchSessionOnly = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp/session");
      if (!res.ok) return;
      const data = (await res.json()) as WhatsappSessionData;
      setSession(data);
    } catch {
      // ignore silent poll error
    }
  }, []);

  const fetchLogs = useCallback(
    async (
      page = logPage,
      status = logStatus,
      kategori = logKategori,
      search = logSearch
    ) => {
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "15",
          status,
          kategori,
          search,
        });
        const res = await fetch(`/api/whatsapp/logs?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as LogsResponse;
        setLogsData(data);
      } catch {
        // ignore
      }
    },
    [logPage, logStatus, logKategori, logSearch]
  );

  const fetchProgressOnly = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp/progress", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as TodayProgressData;
      setProgress(data);
    } catch {
      // ignore silent poll error
    }
  }, []);

  const fetchAll = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const [
          settingsRes,
          sessionRes,
          recipientsRes,
          templatesRes,
          classesRes,
          logsRes,
          progressRes,
        ] = await Promise.all([
          fetch("/api/whatsapp/settings"),
          fetch("/api/whatsapp/session"),
          fetch("/api/whatsapp/recipients"),
          fetch("/api/whatsapp/templates"),
          fetch("/api/classes"),
          fetch(
            `/api/whatsapp/logs?page=${logPage}&limit=15&status=${logStatus}&kategori=${logKategori}&search=${encodeURIComponent(logSearch)}`
          ),
          fetch("/api/whatsapp/progress", { cache: "no-store" }),
        ]);

        if (settingsRes.ok) {
          const sData = (await settingsRes.json()) as WhatsappSettingsData;
          setSettings(sData);
          hydrateSettingsForm(sData);
        }
        if (sessionRes.ok) {
          const sesData = (await sessionRes.json()) as WhatsappSessionData;
          setSession(sesData);
        }
        if (recipientsRes.ok) {
          const rData = (await recipientsRes.json()) as RecipientRow[];
          setRecipients(Array.isArray(rData) ? rData : []);
          const firstWithPhone = (Array.isArray(rData) ? rData : []).find(
            (r) => r.noWaOrtu
          );
          if (firstWithPhone && testRecipientMode === "custom" && !testPhone) {
            setTestRecipientMode(firstWithPhone.id);
          }
        }
        if (templatesRes.ok) {
          const tData = (await templatesRes.json()) as TemplateRow[];
          const list = Array.isArray(tData) ? tData : [];
          setTemplates(list);
          if (list.length > 0 && !selectedTemplateId) {
            const first =
              list.find((t) => t.kode === "PRESENSI_HARIAN") || list[0];
            setSelectedTemplateId(first.id);
            setTplKode(first.kode);
            setTplNama(first.nama);
            setTplKategori(first.kategori);
            setTplIsi(first.isiTemplate);
          }
          const pengumuman = list.find((t) => t.kode === "PENGUMUMAN_UMUM");
          if (pengumuman && !broadcastMessage) {
            setBroadcastMessage(pengumuman.isiTemplate);
          }
        }
        if (classesRes.ok) {
          const cData = (await classesRes.json()) as ClassRow[];
          setClasses(Array.isArray(cData) ? cData : []);
        }
        if (logsRes.ok) {
          const lData = (await logsRes.json()) as LogsResponse;
          setLogsData(lData);
        }
        if (progressRes.ok) {
          const pData = (await progressRes.json()) as TodayProgressData;
          setProgress(pData);
        }
      } catch {
        toast.error("Gagal memuat data layanan notifikasi WhatsApp");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      hydrateSettingsForm,
      logKategori,
      logPage,
      logSearch,
      logStatus,
      selectedTemplateId,
      broadcastMessage,
      testRecipientMode,
      testPhone,
    ]
  );

  useEffect(() => {
    void fetchAll(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedLogSearch(logSearch);
    }, 300);
    return () => clearTimeout(timer);
  }, [logSearch]);

  useEffect(() => {
    if (!loading) {
      void fetchLogs(logPage, logStatus, logKategori, debouncedLogSearch);
    }
  }, [logPage, logStatus, logKategori, debouncedLogSearch, loading, fetchLogs]);

  // Auto-poll session setiap 3 detik saat proses menautkan perangkat
  const sessionStatus = session?.status;
  useEffect(() => {
    if (
      !sessionStatus ||
      !["CONNECTING", "QR_READY", "PAIRING_CODE_READY"].includes(sessionStatus)
    ) {
      return;
    }
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchSessionOnly();
    }, 3000);
    return () => clearInterval(timer);
  }, [sessionStatus, fetchSessionOnly]);

  // Auto-poll progres pengiriman secara otomatis tanpa perlu refresh halaman:
  // - Cepat (setiap 2,5 detik) hanya saat sedang mengirim, mendekati jam jadwal (<= 5 menit),
  //   atau tepat dalam jendela eksekusi jadwal harian (isWithinScheduleWindow).
  // - Ringan (setiap 15 detik) saat menunggu jadwal yang masih lama agar hitung mundur selalu hidup.
  const progressPhase = progress?.phase ?? null;
  const minutesUntil = progress?.minutesUntilSchedule;
  const isWithinScheduleWindow = Boolean(progress?.isWithinScheduleWindow);
  const isNearOrDueSchedule =
    progressPhase === "WAITING_SCHEDULE" &&
    ((typeof minutesUntil === "number" && minutesUntil <= 5) ||
      isWithinScheduleWindow);
  const shouldFastPollProgress =
    progressPhase === "SENDING" || isNearOrDueSchedule;
  const shouldSlowPollProgress =
    progressPhase === "WAITING_SCHEDULE" &&
    typeof minutesUntil === "number" &&
    minutesUntil > 5 &&
    !isWithinScheduleWindow;

  useEffect(() => {
    if (!shouldFastPollProgress && !shouldSlowPollProgress) {
      return;
    }
    const intervalMs = shouldFastPollProgress ? 2500 : 15000;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchProgressOnly();
      if (shouldFastPollProgress) {
        void fetchLogs(logPage, logStatus, logKategori, debouncedLogSearch);
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [
    shouldFastPollProgress,
    shouldSlowPollProgress,
    fetchProgressOnly,
    fetchLogs,
    logPage,
    logStatus,
    logKategori,
    debouncedLogSearch,
  ]);

  const activeRecipientsCount = useMemo(
    () => recipients.filter((r) => Boolean(r.noWaOrtu) && r.waOptIn).length,
    [recipients]
  );

  const filteredRecipients = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    return recipients.filter((r) => {
      const matchSearch =
        !q ||
        r.namaLengkap.toLowerCase().includes(q) ||
        r.nis.toLowerCase().includes(q) ||
        (r.namaOrtu || "").toLowerCase().includes(q) ||
        (r.noWaOrtu || "").toLowerCase().includes(q);
      const matchKelas =
        recipientKelas === "all" || r.kelas === recipientKelas;
      const matchPhone =
        recipientPhoneFilter === "all" ||
        (recipientPhoneFilter === "has_phone" && Boolean(r.noWaOrtu)) ||
        (recipientPhoneFilter === "missing_phone" && !r.noWaOrtu);
      return matchSearch && matchKelas && matchPhone;
    });
  }, [recipients, recipientSearch, recipientKelas, recipientPhoneFilter]);

  const distinctTingkat = useMemo(() => {
    return Array.from(new Set(classes.map((c) => c.tingkat).filter(Boolean)));
  }, [classes]);

  const previewSampleVars = useMemo(() => {
    const firstRecipient =
      recipients.find((r) => Boolean(r.noWaOrtu)) || null;
    const todayLabel = formatTanggalIndonesiaLengkap(
      getCurrentWibParts().tanggal
    );
    return {
      nama_ortu: firstRecipient?.namaOrtu || "Ziyad",
      nama_siswa: firstRecipient?.namaLengkap || "Andi Prasetyo",
      nis: firstRecipient?.nis || "2024001",
      kelas: firstRecipient?.kelas || "X-A",
      status_kehadiran: "Alfa",
      tanggal: todayLabel,
      jam_kirim: `${scheduledTime || "09:30"} WIB`,
      mapel: "Matematika",
      ringkasan_mapel: "Matematika (Alfa), Bahasa Indonesia (Hadir)",
      nama_sekolah: "SMK Penerbangan Dirghantara",
      nama_pengirim: senderName || DEFAULT_SENDER_NAME,
    };
  }, [recipients, scheduledTime, senderName]);

  const renderedTemplatePreview = useMemo(() => {
    return renderWhatsappTemplate(tplIsi || "", previewSampleVars);
  }, [tplIsi, previewSampleVars]);

  const handleToggleDay = (dayVal: number) => {
    setScheduledDays((prev) =>
      prev.includes(dayVal)
        ? prev.filter((d) => d !== dayVal)
        : [...prev, dayVal].sort((a, b) => a - b)
    );
  };

  const handleToggleStatus = (statusVal: WhatsappAttendanceStatus) => {
    setNotifyStatuses((prev) => {
      if (prev.includes(statusVal)) {
        if (prev.length === 1) {
          toast.error("Minimal pilih satu status kehadiran yang dilaporkan.");
          return prev;
        }
        return prev.filter((s) => s !== statusVal);
      }
      return [...prev, statusVal];
    });
  };

  const handleSaveSettings = async () => {
    if (!canManage) return;
    if (scheduledDays.length === 0) {
      toast.error("Pilih minimal satu hari aktif pengiriman.");
      return;
    }
    setSavingSettings(true);
    try {
      const res = await fetch("/api/whatsapp/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderName: senderName.trim(),
          senderPhone: senderPhone.trim(),
          providerMode,
          triggerMode,
          autoScheduleEnabled,
          scheduledTime,
          scheduledDays,
          timezone: "Asia/Jakarta",
          notifyStatuses,
          activeTemplateKode,
          messageDelayMs,
          quietHoursStart,
          quietHoursEnd,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan pengaturan");
      }
      setSettings(data.settings);
      hydrateSettingsForm(data.settings);
      void fetchProgressOnly();
      toast.success(
        data.scheduleSync?.synced
          ? "Pengaturan tersimpan dan jadwal otomatis server telah disinkronkan."
          : "Pengaturan pengirim dan jadwal berhasil disimpan."
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan pengaturan"
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleQuickEnableLiveMode = async () => {
    if (!canManage) return;
    setSwitchingLiveMode(true);
    try {
      const res = await fetch("/api/whatsapp/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderName: senderName.trim(),
          senderPhone: senderPhone.trim(),
          providerMode: "BAILEYS_SELFHOSTED",
          triggerMode,
          autoScheduleEnabled,
          scheduledTime,
          scheduledDays: scheduledDays.length > 0 ? scheduledDays : [1, 2, 3, 4, 5],
          timezone: "Asia/Jakarta",
          notifyStatuses: notifyStatuses.length > 0 ? notifyStatuses : ["Alfa"],
          activeTemplateKode,
          messageDelayMs,
          quietHoursStart,
          quietHoursEnd,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengaktifkan mode langsung");
      }
      setSettings(data.settings);
      hydrateSettingsForm(data.settings);
      await fetchProgressOnly();
      toast.success(
        "Mode Pengiriman Langsung ke HP aktif! Pesan sekarang akan benar-benar dikirim ke WhatsApp penerima."
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengaktifkan mode langsung"
      );
    } finally {
      setSwitchingLiveMode(false);
    }
  };

  const handleSessionAction = async (
    action: "connect_qr" | "connect_pairing" | "disconnect"
  ) => {
    if (!canManage) return;
    setSessionActionLoading(action);
    try {
      const res = await fetch("/api/whatsapp/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          phone: senderPhone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal memproses koneksi perangkat");
      }
      toast.success(data.message || "Permintaan koneksi berhasil dikirim.");
      await fetchSessionOnly();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengubah status perangkat"
      );
    } finally {
      setSessionActionLoading(null);
    }
  };

  const handleRunScheduleNow = async () => {
    if (!canManage) return;
    setRunningScheduleNow(true);
    try {
      const res = await fetch("/api/whatsapp/schedule/run-now", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menjalankan pengiriman terjadwal");
      }
      const s = data.summary || {};
      const total = (s.simulated || 0) + (s.queued || 0);
      if (total === 0) {
        if ((s.skippedDuplicate || 0) > 0) {
          toast.info(
            `Tidak ada pengiriman baru: ${s.skippedDuplicate} siswa sudah pernah diproses hari ini. Ubah ke Mode Langsung atau hapus riwayat simulasi jika ingin mengirim ulang.`
          );
        } else if ((s.skippedNoPhone || 0) > 0) {
          toast.info(
            `Ditemukan ${s.skippedNoPhone} siswa yang sudah diabsen hari ini, tetapi belum memiliki nomor WhatsApp orang tua.`
          );
        } else if ((s.skippedOptOut || 0) > 0) {
          toast.info(
            `${s.skippedOptOut} siswa dilewati karena notifikasi orang tua dinonaktifkan.`
          );
        } else {
          toast.info(
            "Belum ada data presensi hari ini yang cocok dengan status kehadiran yang dipilih."
          );
        }
      } else {
        toast.success(
          s.queued > 0
            ? `Memproses ${s.queued} pesan ke antrean pengiriman langsung ke HP penerima.`
            : `Tercatat ${s.simulated} pesan dalam Mode Simulasi (belum dikirim ke HP).`
        );
      }
      await Promise.all([
        fetchLogs(1, logStatus, logKategori, logSearch),
        fetchProgressOnly(),
      ]);
      setLogPage(1);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menjalankan jadwal sekarang"
      );
    } finally {
      setRunningScheduleNow(false);
    }
  };

  const openRecipientModal = (row: RecipientRow) => {
    setEditRecipient(row);
    setEditNamaOrtu(row.namaOrtu || "");
    setEditNoWaOrtu(row.noWaOrtu || "");
    setEditWaOptIn(Boolean(row.waOptIn));
  };

  const handleSaveRecipient = async () => {
    if (!editRecipient || !canManage) return;
    setSavingRecipient(true);
    try {
      const res = await fetch("/api/whatsapp/recipients", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: editRecipient.id,
          namaOrtu: editNamaOrtu.trim() || null,
          noWaOrtu: editNoWaOrtu.trim() || null,
          waOptIn: editWaOptIn,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan kontak penerima");
      }
      setRecipients((prev) =>
        prev.map((r) => (r.id === editRecipient.id ? data.recipient : r))
      );
      toast.success(`Kontak orang tua ${editRecipient.namaLengkap} diperbarui.`);
      setEditRecipient(null);
      void fetchProgressOnly();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan kontak penerima"
      );
    } finally {
      setSavingRecipient(false);
    }
  };

  const handleSelectTemplate = (id: string) => {
    const found = templates.find((t) => t.id === id);
    if (!found) return;
    setSelectedTemplateId(found.id);
    setTplKode(found.kode);
    setTplNama(found.nama);
    setTplKategori(found.kategori);
    setTplIsi(found.isiTemplate);
  };

  const handleInsertVariable = (varKey: string) => {
    const token = `{{${varKey}}}`;
    const el = templateTextareaRef.current;
    if (!el) {
      setTplIsi((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? tplIsi.length;
    const end = el.selectionEnd ?? tplIsi.length;
    const nextVal = tplIsi.slice(0, start) + token + tplIsi.slice(end);
    setTplIsi(nextVal);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  };

  const handleSaveTemplate = async () => {
    if (!canManage) return;
    if (!tplKode.trim() || !tplNama.trim() || !tplIsi.trim()) {
      toast.error("Kode, nama, dan isi template pesan wajib diisi.");
      return;
    }
    setSavingTemplate(true);
    try {
      const res = await fetch("/api/whatsapp/templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedTemplateId || undefined,
          kode: tplKode.trim(),
          nama: tplNama.trim(),
          kategori: tplKategori,
          isiTemplate: tplIsi,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan template pesan");
      }
      const saved = data.template as TemplateRow;
      setTemplates((prev) => {
        const exists = prev.some((t) => t.id === saved.id);
        return exists
          ? prev.map((t) => (t.id === saved.id ? saved : t))
          : [...prev, saved];
      });
      setSelectedTemplateId(saved.id);
      toast.success(`Template "${saved.nama}" berhasil disimpan.`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan template"
      );
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleSendTest = async () => {
    if (!canManage) return;
    setSendingTest(true);
    try {
      const isCustom = testRecipientMode === "custom";
      const res = await fetch("/api/whatsapp/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: isCustom ? undefined : testRecipientMode,
          recipientName: isCustom ? testName.trim() || "Penerima Uji" : undefined,
          recipientPhone: isCustom ? testPhone.trim() : undefined,
          templateKode: testTemplateKode,
          customMessage: testCustomMessage.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengirim pesan uji");
      }
      toast.success(
        data.simulatedCount > 0
          ? "Pesan uji tercatat dalam Mode Simulasi dan tampil di Riwayat Pengiriman."
          : "Pesan uji masuk antrean pengiriman langsung ke perangkat WhatsApp."
      );
      await Promise.all([
        fetchLogs(1, logStatus, logKategori, logSearch),
        fetchProgressOnly(),
      ]);
      setLogPage(1);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengirim pesan uji"
      );
    } finally {
      setSendingTest(false);
    }
  };

  const handleConfirmBroadcast = async () => {
    if (!canManage) return;
    if (!broadcastMessage.trim()) {
      toast.error("Isi pesan siaran pengumuman tidak boleh kosong.");
      setConfirmBroadcastOpen(false);
      return;
    }
    setSendingBroadcast(true);
    try {
      const res = await fetch("/api/whatsapp/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetScope: broadcastScope,
          targetValue:
            broadcastScope === "semua" ? undefined : broadcastTargetValue,
          templateKode: broadcastTemplateKode,
          pesan: broadcastMessage,
          scheduleAt: broadcastScheduled ? broadcastScheduleAt : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal memproses siaran pengumuman");
      }
      toast.success(
        broadcastScheduled
          ? `Siaran pengumuman dijadwalkan untuk ${data.createdCount} penerima.`
          : `Siaran pengumuman diproses untuk ${data.createdCount} penerima (${data.simulatedCount} simulasi, ${data.queuedCount} antrean).`
      );
      setConfirmBroadcastOpen(false);
      await Promise.all([
        fetchLogs(1, logStatus, logKategori, logSearch),
        fetchProgressOnly(),
      ]);
      setLogPage(1);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengirim siaran pengumuman"
      );
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleRetryLog = async (logId: string) => {
    if (!canManage) return;
    setRetryingLogId(logId);
    try {
      const res = await fetch(`/api/whatsapp/retry/${logId}`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengulang pengiriman");
      }
      toast.success("Pesan dimasukkan kembali ke antrean pengiriman.");
      await Promise.all([
        fetchLogs(logPage, logStatus, logKategori, logSearch),
        fetchProgressOnly(),
      ]);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengirim ulang pesan"
      );
    } finally {
      setRetryingLogId(null);
    }
  };

  const handleConfirmDeleteLogs = async () => {
    if (!deleteLogTarget || !canManage) return;
    setDeletingLogs(true);
    try {
      if (deleteLogTarget.mode === "single") {
        const res = await fetch(`/api/whatsapp/logs/${deleteLogTarget.log.id}`, {
          method: "DELETE",
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Gagal menghapus riwayat pengiriman");
        }
        toast.success("1 riwayat pengiriman berhasil dihapus.");
      } else {
        const res = await fetch(
          `/api/whatsapp/logs?scope=${deleteLogTarget.scope}`,
          { method: "DELETE" }
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Gagal menghapus riwayat pengiriman");
        }
        toast.success(
          `Berhasil menghapus ${data.deletedCount || 0} data ${deleteLogTarget.label}.`
        );
      }
      setDeleteLogTarget(null);
      setLogPage(1);
      await Promise.all([
        fetchLogs(1, logStatus, logKategori, logSearch),
        fetchProgressOnly(),
      ]);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menghapus riwayat"
      );
    } finally {
      setDeletingLogs(false);
    }
  };

  const sessionState: WhatsappSessionState = session?.status || "DISCONNECTED";

  if (loading) {
    return (
      <ModulePageShell
        title="Notifikasi WhatsApp"
        eyebrow="Layanan | Portal Admin"
        description="Atur nomor pengirim, daftar penerima orang tua, jadwal otomatis pengiriman kehadiran, template teks pesan, dan riwayat pengiriman langsung dari sistem."
        icon={MessageSquare}
        theme="emerald"
        stats={[
          { label: "Status Perangkat", value: "...", sublabel: "Koneksi WhatsApp" },
          { label: "Jadwal Otomatis", value: "...", sublabel: "Pengiriman harian" },
          { label: "Penerima Siap", value: "...", sublabel: "Orang tua terdaftar" },
          { label: "Terkirim Hari Ini", value: "...", sublabel: "Notifikasi diproses" },
        ]}
        sheetClassName="p-8"
      >
        <div className="flex flex-col items-center justify-center py-20 gap-2.5 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
          <p className="text-xs font-medium">
            Memuat konfigurasi notifikasi WhatsApp...
          </p>
        </div>
      </ModulePageShell>
    );
  }

  return (
    <ModulePageShell
      title="Notifikasi WhatsApp"
      eyebrow="Layanan | Portal Admin"
      description="Atur nomor pengirim, daftar penerima orang tua, jadwal otomatis pengiriman kehadiran, template teks pesan, dan riwayat pengiriman langsung dari sistem."
      icon={MessageSquare}
      theme="emerald"
      stats={[
        {
          label: "Status Perangkat",
          value: SESSION_STATE_LABELS[sessionState],
          sublabel:
            session?.connectedPhone
              ? formatPhoneDisplay(session.connectedPhone)
              : formatPhoneDisplay(settings?.senderPhone || DEFAULT_SENDER_PHONE),
          tone:
            sessionState === "CONNECTED"
              ? "emerald"
              : sessionState === "ERROR"
                ? "rose"
                : "amber",
        },
        {
          label: "Jadwal Otomatis",
          value: autoScheduleEnabled ? `${scheduledTime} WIB` : "Nonaktif",
          sublabel: autoScheduleEnabled
            ? `${scheduledDays.length} hari aktif per minggu`
            : "Pengiriman harian dimatikan",
          tone: autoScheduleEnabled ? "emerald" : "default",
        },
        {
          label: "Penerima Siap",
          value: `${activeRecipientsCount} Siswa`,
          sublabel: `Dari total ${recipients.length} siswa aktif`,
          tone: "blue",
        },
        {
          label: "Terkirim ke HP Hari Ini",
          value: logsData.summary.terkirimHariIni,
          sublabel: `${logsData.summary.simulasiHariIni} simulasi · ${logsData.summary.totalAntrean} antrean · ${logsData.summary.totalGagal} gagal`,
          tone:
            logsData.summary.totalGagal > 0
              ? "amber"
              : logsData.summary.terkirimHariIni > 0
                ? "emerald"
                : "default",
        },
      ]}
      sheetClassName="p-5 sm:p-6 space-y-5"
      tabsLabel="Navigasi modul notifikasi WhatsApp"
      activeTab={activeTab}
      onTabChange={(key) => setActiveTab(key)}
      tabs={[
        { key: "jadwal", label: "Pengirim dan Jadwal" },
        {
          key: "penerima",
          label: "Nomor Penerima",
          badge: (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 text-emerald-700">
              {activeRecipientsCount}
            </span>
          ),
        },
        { key: "template", label: "Template Pesan" },
        { key: "siaran", label: "Uji Kirim dan Siaran" },
        {
          key: "riwayat",
          label: "Riwayat Pengiriman",
          badge:
            logsData.summary.totalAntrean > 0 ? (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-800">
                {logsData.summary.totalAntrean}
              </span>
            ) : undefined,
        },
      ]}
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchAll(false)}
            disabled={refreshing}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Segarkan Data
          </Button>
          {canManage ? (
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/25 shadow-xs"
              onClick={() => void handleRunScheduleNow()}
              disabled={runningScheduleNow}
            >
              {runningScheduleNow ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Jalankan Jadwal Sekarang
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5 bg-white/[0.08] border border-white/15 rounded-xl px-3.5 py-2 text-xs font-medium text-emerald-100/90 backdrop-blur-xs">
              Mode Pemantauan
            </span>
          )}
        </>
      }
    >
      {/* BANNER PERINGATAN MODE SIMULASI SAAT PERANGKAT SUDAH TERHUBUNG */}
      {canManage &&
        sessionState === "CONNECTED" &&
        settings?.providerMode === "SIMULATION" && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-amber-950">
                  Perangkat WhatsApp Sudah Terhubung, Tetapi Mode Pengiriman Masih Simulasi
                </p>
                <p className="text-xs text-amber-800 leading-relaxed">
                  Saat ini semua pesan hanya dicatat sebagai Simulasi dan belum dikirim ke HP orang tua. Aktifkan Mode Langsung agar pesan benar-benar terkirim.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
              disabled={switchingLiveMode}
              onClick={() => void handleQuickEnableLiveMode()}
            >
              {switchingLiveMode ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
              Aktifkan Pengiriman Langsung ke HP
            </Button>
          </div>
        )}

      {/* PANEL LIVE PROGRES PENGIRIMAN HARI INI (0% HINGGA 100%) */}
      {progress && (
        <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-br from-slate-50/90 via-white to-emerald-50/30 p-4 sm:p-5 shadow-xs space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                  progress.phase === "COMPLETED"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : progress.phase === "SENDING"
                      ? "bg-blue-50 border-blue-200 text-blue-700"
                      : progress.phase === "COMPLETED_WITH_ERRORS"
                        ? "bg-rose-50 border-rose-200 text-rose-700"
                        : progress.phase === "SIMULATION_DONE"
                          ? "bg-sky-50 border-sky-200 text-sky-700"
                          : "bg-slate-100 border-slate-200 text-slate-600"
                }`}
              >
                {progress.phase === "SENDING" ? (
                  <Radio className="h-5 w-5 animate-pulse" />
                ) : progress.phase === "COMPLETED" ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : progress.phase === "COMPLETED_WITH_ERRORS" ? (
                  <AlertCircle className="h-5 w-5" />
                ) : (
                  <Clock className="h-5 w-5" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    Progres Pengiriman Hari Ini
                  </h2>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      progress.phase === "COMPLETED"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : progress.phase === "SENDING"
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : progress.phase === "COMPLETED_WITH_ERRORS"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : progress.phase === "SIMULATION_DONE"
                              ? "bg-sky-50 text-sky-700 border-sky-200"
                              : progress.phase === "WAITING_SCHEDULE"
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {progress.phase === "SENDING"
                      ? "Sedang Mengirim"
                      : progress.phase === "COMPLETED"
                        ? "Selesai 100% Terkirim"
                        : progress.phase === "SIMULATION_DONE"
                          ? "Selesai (Mode Simulasi)"
                          : progress.phase === "COMPLETED_WITH_ERRORS"
                            ? "Selesai dengan Sebagian Gagal"
                            : progress.phase === "WAITING_SCHEDULE"
                              ? "Menunggu Jam Jadwal"
                              : "Belum Ada Target Hari Ini"}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {progress.phase === "SENDING"
                    ? `Mengirim ${progress.completedCount} dari ${progress.totalTarget} pesan · estimasi sisa sekitar ${progress.etaSeconds} detik (diperbarui otomatis).`
                    : progress.phase === "COMPLETED"
                      ? `Seluruh ${progress.completedCount} dari ${progress.totalTarget} notifikasi jadwal hari ini berhasil dikirim ke HP penerima${progress.lastActivityAt ? ` (terakhir ${formatDateTimeId(progress.lastActivityAt)})` : ""}.`
                      : progress.phase === "SIMULATION_DONE"
                        ? `${progress.completedCount} dari ${progress.totalTarget} notifikasi tercatat dalam Mode Simulasi (belum dikirim ke HP asli).`
                        : progress.phase === "WAITING_SCHEDULE"
                          ? progress.minutesUntilSchedule !== null
                            ? `${progress.eligibleWithPhoneCount} siswa sudah diabsen dan siap dikirim otomatis dalam ${progress.minutesUntilSchedule} menit (pukul ${progress.scheduledTime} WIB).`
                            : `${progress.eligibleWithPhoneCount} siswa sudah diabsen dan siap dikirim sesuai jadwal (${progress.scheduledTime} WIB).`
                          : progress.phase === "COMPLETED_WITH_ERRORS"
                            ? `${progress.completedCount} terkirim dan ${progress.scheduledBatch.gagal} gagal. Buka Riwayat Pengiriman untuk mengulangi pengiriman yang gagal.`
                            : `Belum ada data absensi hari ini (${progress.tanggal}) yang sesuai kriteria notifikasi dan memiliki nomor orang tua.`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <span className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums leading-none block">
                  {progress.percentage}%
                </span>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {progress.completedCount} dari {progress.totalTarget} target
                </span>
              </div>
            </div>
          </div>

          {/* Progress Bar 0% -> 100% */}
          <div className="h-2.5 w-full rounded-full bg-slate-200/90 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                progress.phase === "COMPLETED"
                  ? "bg-emerald-600"
                  : progress.phase === "SENDING"
                    ? "bg-blue-600 animate-pulse"
                    : progress.phase === "COMPLETED_WITH_ERRORS"
                      ? "bg-amber-500"
                      : progress.phase === "SIMULATION_DONE"
                        ? "bg-sky-500"
                        : "bg-slate-400"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, progress.percentage))}%` }}
            />
          </div>

          {/* 4 Mini Statistik Kesiapan & Pengiriman */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-0.5 text-xs">
            <div className="rounded-xl border border-slate-200/70 bg-white px-3 py-2">
              <span className="text-[11px] text-slate-500 block">
                Terabsen Cocok Hari Ini
              </span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {progress.attendanceMatchedCount} siswa
              </span>
              <span className="text-[10px] text-slate-400 block">
                {progress.eligibleWithPhoneCount} siap · {progress.missingPhoneCount} tanpa nomor
              </span>
            </div>
            <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 px-3 py-2">
              <span className="text-[11px] text-emerald-700 block">
                Terkirim ke HP
              </span>
              <span className="font-mono font-bold text-emerald-800 tabular-nums">
                {progress.todayLogs.terkirim} pesan
              </span>
              <span className="text-[10px] text-emerald-700/75 block">
                Jadwal hari ini: {progress.scheduledBatch.terkirim}
              </span>
            </div>
            <div className="rounded-xl border border-amber-200/70 bg-amber-50/40 px-3 py-2">
              <span className="text-[11px] text-amber-800 block">
                Dalam Antrean
              </span>
              <span className="font-mono font-bold text-amber-900 tabular-nums">
                {progress.todayLogs.antrean} pesan
              </span>
              <span className="text-[10px] text-amber-800/75 block">
                {progress.etaSeconds > 0
                  ? `Estimasi ±${progress.etaSeconds} detik`
                  : "Tidak ada antrean aktif"}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/70 bg-white px-3 py-2 flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] text-slate-500 block">
                  Simulasi dan Gagal
                </span>
                <span className="font-mono font-bold text-slate-800 tabular-nums">
                  {progress.todayLogs.simulasi} sim · {progress.todayLogs.gagal} gagal
                </span>
              </div>
              {activeTab !== "riwayat" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[11px] shrink-0"
                  onClick={() => setActiveTab("riwayat")}
                >
                  Riwayat
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: PENGIRIM, KONEKSI PERANGKAT & JADWAL OTOMATIS */}
      {activeTab === "jadwal" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Kartu Kiri: Koneksi Perangkat WhatsApp Pengirim */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700">
                    <Smartphone className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Koneksi Perangkat Pengirim
                    </h2>
                    <p className="text-xs text-slate-500">
                      Tautkan nomor WhatsApp sekolah langsung tanpa layanan pihak ketiga.
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 ${getSessionStatusBadgeClass(sessionState)}`}
                >
                  {SESSION_STATE_LABELS[sessionState]}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Nomor Pengirim Aktif</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatPhoneDisplay(
                      session?.connectedPhone || senderPhone || DEFAULT_SENDER_PHONE
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Layanan Latar Belakang</span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      session?.isWorkerOnline
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        session?.isWorkerOnline
                          ? "bg-emerald-500"
                          : "bg-amber-400"
                      }`}
                    />
                    {session?.isWorkerOnline
                      ? "Aktif di Server"
                      : "Menunggu Layanan Server"}
                  </span>
                </div>

                {/* Area QR Code atau Pairing Code */}
                {session?.status === "QR_READY" && session.qrDataUrl && (
                  <div className="flex flex-col items-center gap-2.5 pt-2">
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={session.qrDataUrl}
                        alt="Kode QR Tautan WhatsApp"
                        className="h-52 w-52 object-contain"
                      />
                    </div>
                    <p className="text-[11px] text-center text-slate-600 leading-relaxed">
                      Buka WhatsApp di HP pengirim, pilih menu Perangkat Tertaut, lalu pindai kode QR di atas.
                    </p>
                  </div>
                )}

                {session?.status === "PAIRING_CODE_READY" &&
                  session.pairingCode && (
                    <div className="flex flex-col items-center gap-2 pt-2">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 font-mono text-xl font-bold tracking-[0.2em] text-emerald-900 tabular-nums">
                        {session.pairingCode}
                      </div>
                      <p className="text-[11px] text-center text-slate-600 leading-relaxed">
                        Masukkan kode 8 karakter di atas pada menu Perangkat Tertaut di aplikasi WhatsApp HP pengirim.
                      </p>
                    </div>
                  )}

                {session?.status === "CONNECTED" && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      Perangkat WhatsApp terhubung. Sistem siap mengirim notifikasi kehadiran otomatis sesuai jadwal.
                    </span>
                  </div>
                )}

                {session?.lastError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-700">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{session.lastError}</span>
                  </div>
                )}
              </div>

              {canManage && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-1 min-w-[140px]"
                    disabled={sessionActionLoading !== null}
                    onClick={() => void handleSessionAction("connect_qr")}
                  >
                    {sessionActionLoading === "connect_qr" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <QrCode className="h-3.5 w-3.5 text-emerald-700" />
                    )}
                    Tampilkan Kode QR
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-1 min-w-[140px]"
                    disabled={sessionActionLoading !== null}
                    onClick={() => void handleSessionAction("connect_pairing")}
                  >
                    {sessionActionLoading === "connect_pairing" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <KeyRound className="h-3.5 w-3.5 text-emerald-700" />
                    )}
                    Tautkan Kode Angka
                  </Button>
                  {sessionState !== "DISCONNECTED" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full text-rose-600 border-rose-200 hover:bg-rose-50"
                      disabled={sessionActionLoading !== null}
                      onClick={() => setConfirmDisconnectOpen(true)}
                    >
                      {sessionActionLoading === "disconnect" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Unplug className="h-3.5 w-3.5" />
                      )}
                      Putuskan Tautan Perangkat
                    </Button>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-sky-200/80 bg-sky-50/60 p-3.5 text-xs text-sky-900 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-sky-700" />
                  Catatan Keamanan dan Otomatisasi
                </p>
                <p className="text-[11px] leading-relaxed text-sky-800">
                  Sesi perangkat disimpan terenkripsi di penyimpanan sistem sekolah. Anda dapat mencoba seluruh jadwal dalam Mode Simulasi Aman terlebih dahulu, lalu beralih ke Mode Langsung setelah perangkat tertaut.
                </p>
              </div>
            </div>

            {/* Kartu Kanan: Pengaturan Pengirim & Jadwal Otomatis */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Pengaturan Pengirim dan Jadwal Otomatis
                  </h2>
                  <p className="text-xs text-slate-500">
                    Sistem akan mengirim laporan kehadiran secara otomatis dari server tanpa perlu membuka peramban.
                  </p>
                </div>
                {settings?.vercelScheduleSyncedAt && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full shrink-0">
                    <Clock className="h-3 w-3" />
                    Sinkron {formatDateTimeId(settings.vercelScheduleSyncedAt)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="sender-name" className="text-xs font-semibold">
                    Nama Pengirim Resmi
                  </Label>
                  <Input
                    id="sender-name"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    disabled={!canManage}
                    placeholder="SIMESA SMK Penerbangan Dirghantara"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sender-phone" className="text-xs font-semibold">
                    Nomor WhatsApp Pengirim
                  </Label>
                  <Input
                    id="sender-phone"
                    value={senderPhone}
                    onChange={(e) => setSenderPhone(e.target.value)}
                    disabled={!canManage}
                    placeholder="62 858-8268-9121"
                    className="h-9 text-xs font-mono"
                  />
                  <p className="text-[11px] text-slate-400">
                    Format Indonesia otomatis dinormalkan (contoh 62 858-8268-9121).
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Mode Pengiriman</Label>
                  <Select
                    value={providerMode}
                    onValueChange={(val) =>
                      setProviderMode(
                        (val || "SIMULATION") as WhatsappProviderMode
                      )
                    }
                    disabled={!canManage}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SIMULATION">
                        {PROVIDER_MODE_LABELS.SIMULATION}
                      </SelectItem>
                      <SelectItem value="BAILEYS_SELFHOSTED">
                        {PROVIDER_MODE_LABELS.BAILEYS_SELFHOSTED}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Pemicu Notifikasi Kehadiran
                  </Label>
                  <Select
                    value={triggerMode}
                    onValueChange={(val) =>
                      setTriggerMode((val || "HYBRID") as WhatsappTriggerMode)
                    }
                    disabled={!canManage}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="HYBRID">
                        {TRIGGER_MODE_LABELS.HYBRID}
                      </SelectItem>
                      <SelectItem value="SCHEDULED_DAILY">
                        {TRIGGER_MODE_LABELS.SCHEDULED_DAILY}
                      </SelectItem>
                      <SelectItem value="REALTIME_ON_ALFA">
                        {TRIGGER_MODE_LABELS.REALTIME_ON_ALFA}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {providerMode === "BAILEYS_SELFHOSTED" &&
                sessionState !== "CONNECTED" && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>
                      Mode pengiriman langsung dipilih, tetapi perangkat WhatsApp sekolah belum terhubung. Pesan akan ditampung di antrean hingga Anda menautkan perangkat pada panel sebelah kiri.
                    </span>
                  </div>
                )}

              {settings?.vercelScheduleSyncStatus && (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-600">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <span>{settings.vercelScheduleSyncStatus}</span>
                </div>
              )}

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      Jadwal Pengiriman Harian Otomatis
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Tentukan jam persis (WIB) dan hari aktif pengiriman laporan kehadiran ke orang tua.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <Checkbox
                      checked={autoScheduleEnabled}
                      onCheckedChange={(checked) =>
                        setAutoScheduleEnabled(Boolean(checked))
                      }
                      disabled={!canManage}
                    />
                    Aktifkan
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="scheduled-time" className="text-xs font-semibold">
                      Jam Pengiriman (WIB)
                    </Label>
                    <Input
                      id="scheduled-time"
                      type="time"
                      value={scheduledTime}
                      onChange={(e) => setScheduledTime(e.target.value)}
                      disabled={!canManage}
                      className="h-9 text-xs font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">
                      Template Utama Terjadwal
                    </Label>
                    <Select
                      value={activeTemplateKode}
                      onValueChange={(val) =>
                        setActiveTemplateKode(val || "PRESENSI_HARIAN")
                      }
                      disabled={!canManage}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {templates.map((t) => (
                          <SelectItem key={t.id} value={t.kode}>
                            {t.nama}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="delay-ms" className="text-xs font-semibold">
                      Jeda Antar Pesan (detik)
                    </Label>
                    <Select
                      value={String(messageDelayMs)}
                      onValueChange={(val) =>
                        setMessageDelayMs(Number(val || "3000"))
                      }
                      disabled={!canManage}
                    >
                      <SelectTrigger id="delay-ms" className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="2000">2 detik (Cepat)</SelectItem>
                        <SelectItem value="3000">3 detik (Disarankan)</SelectItem>
                        <SelectItem value="5000">5 detik (Sangat Aman)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Hari Aktif Pengiriman</Label>
                  <div className="flex flex-wrap gap-2">
                    {WHATSAPP_DAY_OPTIONS.map((day) => {
                      const active = scheduledDays.includes(day.value);
                      return (
                        <button
                          key={day.value}
                          type="button"
                          disabled={!canManage}
                          onClick={() => handleToggleDay(day.value)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-60 ${
                            active
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          {day.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">
                    Status Kehadiran yang Dilaporkan
                  </Label>
                  <div className="flex flex-wrap gap-3">
                    {WHATSAPP_ATTENDANCE_STATUSES.map((st) => {
                      const checked = notifyStatuses.includes(st);
                      return (
                        <label
                          key={st}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => handleToggleStatus(st)}
                            disabled={!canManage}
                          />
                          {st}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-slate-200/70">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="quiet-start"
                      className="text-xs font-semibold flex items-center gap-1.5"
                    >
                      <MoonStar className="h-3.5 w-3.5 text-slate-500" />
                      Mulai Jam Tenang (WIB)
                    </Label>
                    <Input
                      id="quiet-start"
                      type="time"
                      value={quietHoursStart}
                      onChange={(e) => setQuietHoursStart(e.target.value)}
                      disabled={!canManage}
                      className="h-9 text-xs font-mono bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="quiet-end" className="text-xs font-semibold">
                      Selesai Jam Tenang (WIB)
                    </Label>
                    <Input
                      id="quiet-end"
                      type="time"
                      value={quietHoursEnd}
                      onChange={(e) => setQuietHoursEnd(e.target.value)}
                      disabled={!canManage}
                      className="h-9 text-xs font-mono bg-white"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Waktu eksekusi otomatis mengikuti zona waktu Asia Jakarta (WIB) dan dipantau aktif oleh layanan server tanpa perlu membuka peramban. Notifikasi di dalam Jam Tenang otomatis ditunda hingga Jam Tenang berakhir.
                </p>
              </div>

              {canManage && (
                <div className="flex justify-end pt-1">
                  <Button
                    type="button"
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => void handleSaveSettings()}
                    disabled={savingSettings}
                  >
                    {savingSettings ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Simpan Pengaturan dan Sinkronkan Jadwal
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DAFTAR NOMOR PENERIMA (ORANG TUA SISWA) */}
      {activeTab === "penerima" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Cari nama siswa, NIS, nama orang tua, atau nomor WhatsApp..."
                value={recipientSearch}
                onChange={(e) => setRecipientSearch(e.target.value)}
                className="pl-10 h-10 rounded-xl text-xs bg-slate-50 border-slate-200 focus:bg-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={recipientKelas}
                onValueChange={(val) => setRecipientKelas(val || "all")}
              >
                <SelectTrigger className="w-[140px] h-10 rounded-xl text-xs bg-slate-50 border-slate-200">
                  <SelectValue placeholder="Semua Kelas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Kelas</SelectItem>
                  {classes.map((k) => (
                    <SelectItem key={k.id} value={k.namaKelas}>
                      {k.namaKelas}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={recipientPhoneFilter}
                onValueChange={(val) => setRecipientPhoneFilter(val || "all")}
              >
                <SelectTrigger className="w-[175px] h-10 rounded-xl text-xs bg-slate-50 border-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Status Nomor</SelectItem>
                  <SelectItem value="has_phone">Sudah Ada Nomor</SelectItem>
                  <SelectItem value="missing_phone">Belum Ada Nomor</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12 text-center">No</TableHead>
                    <TableHead>Siswa dan NIS</TableHead>
                    <TableHead>Kelas</TableHead>
                    <TableHead>Nama Orang Tua</TableHead>
                    <TableHead>Nomor WhatsApp Penerima</TableHead>
                    <TableHead>Status Notifikasi</TableHead>
                    {showRecipientActionCol && (
                      <TableHead className="text-right pr-5">Aksi</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRecipients.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={showRecipientActionCol ? 7 : 6}
                        className="py-10 text-center text-xs text-slate-500"
                      >
                        Tidak ada data penerima yang sesuai dengan filter pencarian.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredRecipients.map((row, idx) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-center font-mono text-slate-400">
                          {idx + 1}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-slate-900">
                            {row.namaLengkap}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                            NIS {row.nis}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                            {row.kelas}
                          </span>
                        </TableCell>
                        <TableCell className="text-slate-700 font-medium">
                          {row.namaOrtu || (
                            <span className="text-slate-400 italic">
                              Belum diisi
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {row.noWaOrtu ? (
                            <span className="text-emerald-700 font-semibold">
                              {formatPhoneDisplay(row.noWaOrtu)}
                            </span>
                          ) : (
                            <span className="text-slate-400">Belum terdaftar</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${
                              row.waOptIn && row.noWaOrtu
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {row.waOptIn && row.noWaOrtu
                              ? "Aktif Menerima"
                              : !row.noWaOrtu
                                ? "Perlu Nomor"
                                : "Nonaktif"}
                          </span>
                        </TableCell>
                        {showRecipientActionCol && (
                          <TableCell className="text-right pr-5">
                            <div className="flex items-center justify-end gap-1.5">
                              {canPreviewParentMonitoring && (
                                <Link
                                  href={`/admin/monitoring-ortu/${row.id}?from=whatsapp`}
                                  title="Pratinjau Pantauan Orang Tua"
                                  className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg text-xs font-medium bg-white text-[#1e3a8a] border border-slate-200 hover:bg-blue-50 hover:border-blue-300 transition-colors cursor-pointer"
                                >
                                  <UserCheck className="h-3.5 w-3.5" />
                                  Pantauan
                                </Link>
                              )}
                              {canManage && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7.5 text-xs gap-1"
                                  onClick={() => openRecipientModal(row)}
                                >
                                  <Edit className="h-3.5 w-3.5 text-emerald-700" />
                                  Ubah Kontak
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Tampilan Kartu Mobile Penerima (< md) */}
            <div className="block md:hidden divide-y divide-slate-100">
              {filteredRecipients.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Tidak ada data penerima yang sesuai dengan filter pencarian.
                </div>
              ) : (
                filteredRecipients.map((row) => (
                  <div key={row.id} className="p-4 space-y-2.5 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm text-slate-900">
                          {row.namaLengkap}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                          NIS {row.nis} · Kelas {row.kelas}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border shrink-0 ${
                          row.waOptIn && row.noWaOrtu
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {row.waOptIn && row.noWaOrtu
                          ? "Aktif"
                          : !row.noWaOrtu
                            ? "Perlu Nomor"
                            : "Nonaktif"}
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5 text-xs space-y-1">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Orang Tua</span>
                        <span className="font-medium text-slate-800">
                          {row.namaOrtu || "Belum diisi"}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">WhatsApp</span>
                        <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                          {row.noWaOrtu
                            ? formatPhoneDisplay(row.noWaOrtu)
                            : "Belum terdaftar"}
                        </span>
                      </div>
                    </div>
                    {showRecipientActionCol && (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {canPreviewParentMonitoring && (
                          <Link
                            href={`/admin/monitoring-ortu/${row.id}?from=whatsapp`}
                            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-medium bg-white text-[#1e3a8a] border border-blue-200 hover:bg-blue-50 transition-colors cursor-pointer"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Pantauan Ortu
                          </Link>
                        )}
                        {canManage && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs gap-1"
                            onClick={() => openRecipientModal(row)}
                          >
                            <Edit className="h-3.5 w-3.5 text-emerald-700" />
                            Ubah Kontak
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EDITOR TEMPLATE TEKS PESAN + PRATINJAU LANGSUNG */}
      {activeTab === "template" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Editor Bentuk Teks Pesan
                  </h2>
                  <p className="text-xs text-slate-500">
                    Sesuaikan susunan kata dan sisipkan variabel otomatis data siswa.
                  </p>
                </div>
                <Select
                  value={selectedTemplateId}
                  onValueChange={(val) => handleSelectTemplate(val || "")}
                >
                  <SelectTrigger className="w-full sm:w-[240px] h-9 text-xs">
                    <SelectValue placeholder="Pilih Template" />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="tpl-nama" className="text-xs font-semibold">
                    Nama Template
                  </Label>
                  <Input
                    id="tpl-nama"
                    value={tplNama}
                    onChange={(e) => setTplNama(e.target.value)}
                    disabled={!canManage}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Kategori</Label>
                  <Select
                    value={tplKategori}
                    onValueChange={(val) =>
                      setTplKategori(
                        (val || "Presensi") as WhatsappTemplateCategory
                      )
                    }
                    disabled={!canManage}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Presensi">Presensi</SelectItem>
                      <SelectItem value="Pengumuman">Pengumuman</SelectItem>
                      <SelectItem value="Kedisiplinan">Kedisiplinan</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">
                  Sisipkan Variabel Otomatis
                </Label>
                <div className="flex flex-wrap gap-1.5">
                  {WHATSAPP_TEMPLATE_VARIABLES.map((v) => (
                    <button
                      key={v.key}
                      type="button"
                      disabled={!canManage}
                      onClick={() => handleInsertVariable(v.key)}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/70 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Sparkles className="h-3 w-3" />
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tpl-isi" className="text-xs font-semibold">
                  Isi Pesan WhatsApp
                </Label>
                <Textarea
                  ref={templateTextareaRef}
                  id="tpl-isi"
                  rows={10}
                  value={tplIsi}
                  onChange={(e) => setTplIsi(e.target.value)}
                  disabled={!canManage}
                  className="text-xs leading-relaxed font-sans"
                />
              </div>

              {canManage && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => void handleSaveTemplate()}
                    disabled={savingTemplate}
                  >
                    {savingTemplate ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Simpan Template Pesan
                  </Button>
                </div>
              )}
            </div>

            {/* Pratinjau Gelembung Obrolan WhatsApp */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pratinjau Pesan di WhatsApp
                </h3>
                <p className="text-xs text-slate-500">
                  Tampilan simulasi pesan yang diterima orang tua siswa.
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-200/80 overflow-hidden bg-[#ECE5DD]">
                <div className="bg-[#075E54] text-white px-4 py-3 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold">
                      {senderName || DEFAULT_SENDER_NAME}
                    </p>
                    <p className="text-[11px] text-emerald-100 font-mono">
                      {formatPhoneDisplay(senderPhone || DEFAULT_SENDER_PHONE)}
                    </p>
                  </div>
                  <span className="text-[10px] bg-white/15 px-2 py-0.5 rounded-full">
                    Pratinjau
                  </span>
                </div>
                <div className="p-4 space-y-2">
                  <div className="text-[11px] text-slate-600 bg-white/80 rounded-lg px-2.5 py-1 inline-block">
                    Kepada: {previewSampleVars.nama_ortu} (
                    {formatPhoneDisplay(
                      recipients.find((r) => Boolean(r.noWaOrtu))?.noWaOrtu ||
                        "628815372813"
                    )}
                    )
                  </div>
                  <div className="rounded-xl rounded-tl-none bg-[#DCF8C6] border border-emerald-200/70 p-3.5 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed shadow-xs">
                    {renderedTemplatePreview}
                    <div className="text-[10px] text-slate-500 text-right mt-2 font-mono">
                      {scheduledTime || "09:30"} WIB
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: UJI KIRIM CEPAT & SIARAN PENGUMUMAN */}
      {activeTab === "siaran" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Panel Kiri: Uji Kirim Cepat */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Uji Kirim Pesan Cepat
                </h2>
                <p className="text-xs text-slate-500">
                  Kirim satu pesan percobaan ke orang tua terdaftar atau nomor WhatsApp tertentu.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Pilih Tujuan Uji</Label>
                <Select
                  value={testRecipientMode}
                  onValueChange={(val) => setTestRecipientMode(val || "custom")}
                  disabled={!canManage}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="custom">
                      Ketik Nomor Manual
                    </SelectItem>
                    {recipients
                      .filter((r) => Boolean(r.noWaOrtu))
                      .map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.namaOrtu || r.namaLengkap} ({r.namaLengkap} -{" "}
                          {formatPhoneDisplay(r.noWaOrtu)})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              {testRecipientMode === "custom" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="test-name" className="text-xs font-semibold">
                      Nama Penerima
                    </Label>
                    <Input
                      id="test-name"
                      value={testName}
                      onChange={(e) => setTestName(e.target.value)}
                      disabled={!canManage}
                      placeholder="Ziyad"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="test-phone" className="text-xs font-semibold">
                      Nomor WhatsApp Tujuan
                    </Label>
                    <Input
                      id="test-phone"
                      value={testPhone}
                      onChange={(e) => setTestPhone(e.target.value)}
                      disabled={!canManage}
                      placeholder="+62 881-5372-813"
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Template Pesan</Label>
                <Select
                  value={testTemplateKode}
                  onValueChange={(val) =>
                    setTestTemplateKode(val || "PRESENSI_HARIAN")
                  }
                  disabled={!canManage}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((t) => (
                      <SelectItem key={t.id} value={t.kode}>
                        {t.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="test-msg" className="text-xs font-semibold">
                  Pesan Khusus (Opsional)
                </Label>
                <Textarea
                  id="test-msg"
                  rows={4}
                  value={testCustomMessage}
                  onChange={(e) => setTestCustomMessage(e.target.value)}
                  disabled={!canManage}
                  placeholder="Kosongkan untuk memakai isi template yang dipilih."
                  className="text-xs"
                />
              </div>

              {canManage && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => void handleSendTest()}
                    disabled={sendingTest}
                  >
                    {sendingTest ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Kirim Pesan Uji
                  </Button>
                </div>
              )}
            </div>

            {/* Panel Kanan: Siaran Pengumuman Massal */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Siaran Pengumuman Orang Tua
                </h2>
                <p className="text-xs text-slate-500">
                  Kirim pengumuman sekolah sekaligus atau jadwalkan pada tanggal dan jam tertentu.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Target Penerima</Label>
                  <Select
                    value={broadcastScope}
                    onValueChange={(val) => {
                      const next = (val || "semua") as
                        | "semua"
                        | "kelas"
                        | "tingkat";
                      setBroadcastScope(next);
                      setBroadcastTargetValue("");
                    }}
                    disabled={!canManage}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="semua">Semua Orang Tua Aktif</SelectItem>
                      <SelectItem value="kelas">Per Kelas Tertentu</SelectItem>
                      <SelectItem value="tingkat">Per Tingkat Kelas</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {broadcastScope === "kelas" && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Pilih Kelas</Label>
                    <Select
                      value={broadcastTargetValue}
                      onValueChange={(val) =>
                        setBroadcastTargetValue(val || "")
                      }
                      disabled={!canManage}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Pilih kelas" />
                      </SelectTrigger>
                      <SelectContent>
                        {classes.map((k) => (
                          <SelectItem key={k.id} value={k.namaKelas}>
                            {k.namaKelas}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {broadcastScope === "tingkat" && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Pilih Tingkat</Label>
                    <Select
                      value={broadcastTargetValue}
                      onValueChange={(val) =>
                        setBroadcastTargetValue(val || "")
                      }
                      disabled={!canManage}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Pilih tingkat" />
                      </SelectTrigger>
                      <SelectContent>
                        {distinctTingkat.map((t) => (
                          <SelectItem key={t} value={t}>
                            Tingkat {t}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Muat dari Template</Label>
                <Select
                  value={broadcastTemplateKode}
                  onValueChange={(val) => {
                    const kode = val || "PENGUMUMAN_UMUM";
                    setBroadcastTemplateKode(kode);
                    const found = templates.find((t) => t.kode === kode);
                    if (found) setBroadcastMessage(found.isiTemplate);
                  }}
                  disabled={!canManage}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((t) => (
                      <SelectItem key={t.id} value={t.kode}>
                        {t.nama}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="broadcast-msg" className="text-xs font-semibold">
                  Isi Pengumuman
                </Label>
                <Textarea
                  id="broadcast-msg"
                  rows={5}
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  disabled={!canManage}
                  placeholder="Tulis isi pengumuman resmi sekolah..."
                  className="text-xs leading-relaxed"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <Checkbox
                    checked={broadcastScheduled}
                    onCheckedChange={(checked) =>
                      setBroadcastScheduled(Boolean(checked))
                    }
                    disabled={!canManage}
                  />
                  Jadwalkan pengiriman di waktu tertentu (WIB)
                </label>
                {broadcastScheduled && (
                  <Input
                    type="datetime-local"
                    value={broadcastScheduleAt}
                    onChange={(e) => setBroadcastScheduleAt(e.target.value)}
                    disabled={!canManage}
                    className="h-9 text-xs font-mono bg-white"
                  />
                )}
              </div>

              {canManage && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => setConfirmBroadcastOpen(true)}
                    disabled={sendingBroadcast}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {broadcastScheduled
                      ? "Jadwalkan Siaran"
                      : "Kirim Siaran Sekarang"}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: RIWAYAT PENGIRIMAN */}
      {activeTab === "riwayat" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Cari penerima, nomor WhatsApp, atau cuplikan pesan..."
                value={logSearch}
                onChange={(e) => {
                  setLogSearch(e.target.value);
                  setLogPage(1);
                }}
                className="pl-10 h-10 rounded-xl text-xs bg-slate-50 border-slate-200 focus:bg-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={logStatus}
                onValueChange={(val) => {
                  setLogStatus(val || "all");
                  setLogPage(1);
                }}
              >
                <SelectTrigger className="w-[145px] h-10 rounded-xl text-xs bg-slate-50 border-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Status</SelectItem>
                  {WHATSAPP_LOG_STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={logKategori}
                onValueChange={(val) => {
                  setLogKategori(val || "all");
                  setLogPage(1);
                }}
              >
                <SelectTrigger className="w-[180px] h-10 rounded-xl text-xs bg-slate-50 border-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Kategori</SelectItem>
                  {WHATSAPP_LOG_CATEGORIES.map((kat) => (
                    <SelectItem key={kat} value={kat}>
                      {kat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {canManage && logsData.summary.totalSimulasi > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10 rounded-xl text-xs gap-1.5 text-amber-700 border-amber-200 hover:bg-amber-50"
                  onClick={() =>
                    setDeleteLogTarget({
                      mode: "bulk",
                      scope: "simulation",
                      label: "riwayat simulasi",
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Simulasi
                </Button>
              )}
              {canManage && logsData.total > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10 rounded-xl text-xs gap-1.5 text-rose-600 border-rose-200 hover:bg-rose-50"
                  onClick={() =>
                    setDeleteLogTarget({
                      mode: "bulk",
                      scope: "all",
                      label: "seluruh riwayat pengiriman",
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Bersihkan Riwayat
                </Button>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Waktu</TableHead>
                    <TableHead>Penerima</TableHead>
                    <TableHead>Kategori</TableHead>
                    <TableHead>Ringkasan Pesan</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right pr-5">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logsData.logs.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-10 text-center text-xs text-slate-500"
                      >
                        Belum ada riwayat pengiriman notifikasi WhatsApp.
                      </TableCell>
                    </TableRow>
                  ) : (
                    logsData.logs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {formatDateTimeId(log.sentAt || log.createdAt)}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-slate-900">
                            {log.recipientName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {formatPhoneDisplay(log.recipientPhone)}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                            {log.kategori}
                          </span>
                        </TableCell>
                        <TableCell className="max-w-xs">
                          <p className="text-xs text-slate-600 line-clamp-2">
                            {log.pesan}
                          </p>
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${getLogStatusBadgeClass(log.status)}`}
                          >
                            {log.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-right pr-5">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7.5 px-2 text-xs"
                              onClick={() => setDetailLog(log)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            {canManage && log.status === "Gagal" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7.5 px-2 text-xs text-amber-700 border-amber-200 hover:bg-amber-50"
                                disabled={retryingLogId === log.id}
                                onClick={() => void handleRetryLog(log.id)}
                              >
                                {retryingLogId === log.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <RotateCcw className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            )}
                            <a
                              href={buildWaMeUrl(log.recipientPhone, log.pesan)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Buka di WhatsApp sebagai cadangan manual"
                              className="inline-flex items-center justify-center h-7.5 w-7.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-600 hover:text-white transition-colors"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                            {canManage && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                aria-label="Hapus riwayat"
                                className="h-7.5 px-2 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                                onClick={() =>
                                  setDeleteLogTarget({ mode: "single", log })
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Tampilan Kartu Mobile Riwayat Pengiriman (< md) */}
            <div className="block md:hidden divide-y divide-slate-100">
              {logsData.logs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Belum ada riwayat pengiriman notifikasi WhatsApp.
                </div>
              ) : (
                logsData.logs.map((log) => (
                  <div key={log.id} className="p-4 space-y-2.5 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm text-slate-900">
                          {log.recipientName}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {formatPhoneDisplay(log.recipientPhone)}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border shrink-0 ${getLogStatusBadgeClass(log.status)}`}
                      >
                        {log.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{log.kategori}</span>
                      <span className="tabular-nums">
                        {formatDateTimeId(log.sentAt || log.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                      {log.pesan}
                    </p>
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 px-2.5 text-xs gap-1"
                        onClick={() => setDetailLog(log)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Detail
                      </Button>
                      {canManage && log.status === "Gagal" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 px-2.5 text-xs gap-1 text-amber-700 border-amber-200 hover:bg-amber-50"
                          disabled={retryingLogId === log.id}
                          onClick={() => void handleRetryLog(log.id)}
                        >
                          {retryingLogId === log.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          Ulangi
                        </Button>
                      )}
                      <a
                        href={buildWaMeUrl(log.recipientPhone, log.pesan)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        WhatsApp
                      </a>
                      {canManage && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 px-2.5 text-xs gap-1 text-rose-600 border-rose-200 hover:bg-rose-50"
                          onClick={() =>
                            setDeleteLogTarget({ mode: "single", log })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {logsData.totalPages > 1 && (
              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  Halaman <strong className="text-slate-800">{logsData.page}</strong>{" "}
                  dari{" "}
                  <strong className="text-slate-800">{logsData.totalPages}</strong> (
                  {logsData.total} riwayat)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    disabled={logsData.page <= 1}
                    onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5 mr-1" />
                    Sebelumnya
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    disabled={logsData.page >= logsData.totalPages}
                    onClick={() =>
                      setLogPage((p) => Math.min(logsData.totalPages, p + 1))
                    }
                  >
                    Selanjutnya
                    <ChevronRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dialog Ubah Kontak Penerima */}
      <Dialog
        open={Boolean(editRecipient)}
        onOpenChange={(open) => {
          if (!open) setEditRecipient(null);
        }}
      >
        <DialogContent className="max-w-md rounded-2xl border-slate-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Ubah Kontak Orang Tua
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Perbarui nama dan nomor WhatsApp penerima untuk siswa{" "}
              <strong className="text-slate-800">
                {editRecipient?.namaLengkap}
              </strong>{" "}
              (Kelas {editRecipient?.kelas}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-ortu-nama" className="text-xs font-semibold">
                Nama Orang Tua atau Wali
              </Label>
              <Input
                id="edit-ortu-nama"
                value={editNamaOrtu}
                onChange={(e) => setEditNamaOrtu(e.target.value)}
                placeholder="Contoh: Ziyad"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-ortu-wa" className="text-xs font-semibold">
                Nomor WhatsApp Orang Tua
              </Label>
              <Input
                id="edit-ortu-wa"
                value={editNoWaOrtu}
                onChange={(e) => setEditNoWaOrtu(e.target.value)}
                placeholder="Contoh: +62 881-5372-813"
                className="h-9 text-xs font-mono"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <Checkbox
                checked={editWaOptIn}
                onCheckedChange={(checked) => setEditWaOptIn(Boolean(checked))}
              />
              Aktif menerima notifikasi kehadiran dan pengumuman sekolah
            </label>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditRecipient(null)}
              disabled={savingRecipient}
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() => void handleSaveRecipient()}
              disabled={savingRecipient}
            >
              {savingRecipient && (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              )}
              Simpan Kontak
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Detail Riwayat Pesan */}
      <Dialog
        open={Boolean(detailLog)}
        onOpenChange={(open) => {
          if (!open) setDetailLog(null);
        }}
      >
        <DialogContent className="max-w-lg rounded-2xl border-slate-200">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Detail Pengiriman WhatsApp
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Kepada {detailLog?.recipientName} (
              {formatPhoneDisplay(detailLog?.recipientPhone)})
            </DialogDescription>
          </DialogHeader>
          {detailLog && (
            <div className="space-y-3 py-2 text-xs">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div>
                  <span className="text-slate-400 block">Status</span>
                  <span className="font-semibold text-slate-800">
                    {detailLog.status}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Kategori</span>
                  <span className="font-semibold text-slate-800">
                    {detailLog.kategori}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Pengirim</span>
                  <span className="font-mono text-slate-800">
                    {formatPhoneDisplay(detailLog.senderPhone)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Waktu</span>
                  <span className="text-slate-800 tabular-nums">
                    {formatDateTimeId(detailLog.sentAt || detailLog.createdAt)}
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <span className="font-semibold text-slate-700">Isi Pesan</span>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 whitespace-pre-wrap leading-relaxed text-slate-800">
                  {detailLog.pesan}
                </div>
              </div>
              {detailLog.providerResponse && (
                <div className="space-y-1">
                  <span className="font-semibold text-slate-700">
                    Keterangan Pengiriman
                  </span>
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-slate-600">
                    {detailLog.providerResponse}
                  </p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            {detailLog && (
              <a
                href={buildWaMeUrl(detailLog.recipientPhone, detailLog.pesan)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka di WhatsApp
              </a>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDetailLog(null)}
            >
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi Putuskan Tautan Perangkat WhatsApp */}
      <ConfirmDialog
        open={confirmDisconnectOpen}
        onOpenChange={(open) => {
          if (!open && sessionActionLoading !== "disconnect") {
            setConfirmDisconnectOpen(false);
          }
        }}
        title="Putuskan Tautan Perangkat WhatsApp?"
        description="Sesi perangkat WhatsApp pengirim akan dikeluarkan dan seluruh kunci tautan terenkripsi akan dihapus. Anda perlu memindai QR atau memasukkan kode tautan ulang untuk mengirim pesan otomatis lagi."
        confirmLabel="Ya, Putuskan Tautan"
        variant="destructive"
        loading={sessionActionLoading === "disconnect"}
        onConfirm={async () => {
          setConfirmDisconnectOpen(false);
          await handleSessionAction("disconnect");
        }}
      />

      {/* Konfirmasi Siaran Pengumuman */}
      <ConfirmDialog
        open={confirmBroadcastOpen}
        onOpenChange={setConfirmBroadcastOpen}
        title={
          broadcastScheduled
            ? "Jadwalkan Siaran Pengumuman?"
            : "Kirim Siaran Pengumuman Sekarang?"
        }
        description={
          broadcastScheduled
            ? `Pengumuman akan dijadwalkan untuk orang tua siswa yang aktif menerima notifikasi pada ${broadcastScheduleAt || "waktu yang dipilih"} WIB.`
            : "Pengumuman akan diproses dan dikirimkan ke seluruh orang tua siswa pada target yang dipilih."
        }
        confirmLabel={
          broadcastScheduled ? "Ya, Jadwalkan Siaran" : "Ya, Kirim Siaran"
        }
        variant="default"
        loading={sendingBroadcast}
        onConfirm={handleConfirmBroadcast}
      />

      {/* Konfirmasi Hapus Riwayat Pengiriman */}
      <ConfirmDialog
        open={Boolean(deleteLogTarget)}
        onOpenChange={(open) => {
          if (!open && !deletingLogs) setDeleteLogTarget(null);
        }}
        title={
          deleteLogTarget?.mode === "single"
            ? "Hapus Riwayat Pengiriman Ini?"
            : `Hapus ${deleteLogTarget?.label || "Riwayat"}?`
        }
        description={
          deleteLogTarget?.mode === "single"
            ? `Riwayat pesan kepada ${deleteLogTarget.log.recipientName} (${formatPhoneDisplay(deleteLogTarget.log.recipientPhone)}) akan dihapus permanen dari daftar riwayat.`
            : `Seluruh ${deleteLogTarget?.label || "riwayat pengiriman"} akan dihapus permanen. Setelah dihapus, Anda dapat menguji kirim jadwal kembali pada hari yang sama.`
        }
        confirmLabel="Ya, Hapus Riwayat"
        variant="destructive"
        loading={deletingLogs}
        onConfirm={handleConfirmDeleteLogs}
      />
    </ModulePageShell>
  );
}
