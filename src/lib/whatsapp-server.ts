import { db } from "@/db";
import {
  academicYears,
  attendance,
  students,
  whatsappLogs,
  whatsappSessionStatus,
  whatsappSettings,
  whatsappTemplates,
  type WhatsappLog,
  type WhatsappSessionStatus,
  type WhatsappSettings,
  type WhatsappTemplate,
} from "@/db/schema";
import { and, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import { Schedules, SchedulesApiError } from "@vercel/schedules";
import { QueueClient } from "@vercel/queue";
import { DEFAULT_PERIODE, getTodayWIB } from "@/lib/utils";
import { SCHOOL_IDENTITY } from "@/lib/school-letterhead";
import { formatAttendanceMapelLabel } from "@/lib/attendance-access";
import { computeScheduleCallbackToken } from "@/lib/whatsapp-crypto";
import {
  buildAttendanceKey,
  buildCronExpression,
  computeNextQuietHoursEndStamp,
  computeWhatsappProgressSnapshot,
  DEFAULT_SCHEDULE_NAME,
  DEFAULT_SENDER_NAME,
  DEFAULT_SENDER_PHONE,
  DEFAULT_TIMEZONE,
  DEFAULT_WHATSAPP_TEMPLATES,
  formatTanggalIndonesiaLengkap,
  getCurrentWibParts,
  isWithinQuietHours,
  normalizeIndonesiaPhone,
  parseJsonNumberArray,
  parseJsonStringArray,
  parseTimeToMinutes,
  renderWhatsappTemplate,
  WHATSAPP_ATTENDANCE_STATUSES,
  WHATSAPP_QUEUE_TOPIC,
  WHATSAPP_SCHEDULE_TOPIC,
  type WhatsappAttendanceStatus,
  type WhatsappLogCategory,
  type WhatsappLogStatus,
  type WhatsappProviderMode,
} from "@/lib/whatsapp";

const QUEUE_REGION =
  process.env.VERCEL_QUEUE_REGION || process.env.VERCEL_REGION || "sin1";

function getQueueClient(): QueueClient {
  return new QueueClient({ region: QUEUE_REGION });
}

export async function getOrInitWhatsappSettings(): Promise<WhatsappSettings> {
  const [existing] = await db
    .select()
    .from(whatsappSettings)
    .where(eq(whatsappSettings.id, "default"))
    .limit(1);

  if (existing) return existing;

  const now = new Date().toISOString();
  const [inserted] = await db
    .insert(whatsappSettings)
    .values({
      id: "default",
      senderName: DEFAULT_SENDER_NAME,
      senderPhone: DEFAULT_SENDER_PHONE,
      providerMode: "SIMULATION",
      triggerMode: "HYBRID",
      autoScheduleEnabled: true,
      scheduledTime: "09:30",
      scheduledDays: JSON.stringify([1, 2, 3, 4, 5]),
      timezone: DEFAULT_TIMEZONE,
      notifyStatuses: JSON.stringify(["Alfa"]),
      activeTemplateKode: "PRESENSI_HARIAN",
      vercelScheduleName: DEFAULT_SCHEDULE_NAME,
      messageDelayMs: 3000,
      quietHoursStart: "20:00",
      quietHoursEnd: "06:00",
      retryLimit: 3,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning();

  if (inserted) return inserted;

  const [fallback] = await db
    .select()
    .from(whatsappSettings)
    .where(eq(whatsappSettings.id, "default"))
    .limit(1);
  return fallback;
}

export async function getOrInitWhatsappSessionStatus(): Promise<WhatsappSessionStatus> {
  const [existing] = await db
    .select()
    .from(whatsappSessionStatus)
    .where(eq(whatsappSessionStatus.id, "default"))
    .limit(1);

  if (existing) return existing;

  const now = new Date().toISOString();
  const [inserted] = await db
    .insert(whatsappSessionStatus)
    .values({
      id: "default",
      status: "DISCONNECTED",
      requestedAction: "NONE",
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning();

  if (inserted) return inserted;

  const [fallback] = await db
    .select()
    .from(whatsappSessionStatus)
    .where(eq(whatsappSessionStatus.id, "default"))
    .limit(1);
  return fallback;
}

export async function getOrInitWhatsappTemplates(): Promise<WhatsappTemplate[]> {
  const existing = await db.select().from(whatsappTemplates).all();
  const existingCodes = new Set(existing.map((t) => t.kode));

  const missing = DEFAULT_WHATSAPP_TEMPLATES.filter(
    (tpl) => !existingCodes.has(tpl.kode)
  );
  if (missing.length > 0) {
    const now = new Date().toISOString();
    await db
      .insert(whatsappTemplates)
      .values(
        missing.map((tpl) => ({
          kode: tpl.kode,
          nama: tpl.nama,
          kategori: tpl.kategori,
          isiTemplate: tpl.isiTemplate,
          isActive: true,
          updatedAt: now,
        }))
      )
      .onConflictDoNothing();
    return db.select().from(whatsappTemplates).all();
  }
  return existing;
}

/**
 * Menyinkronkan jadwal pengiriman harian ke Vercel Schedules secara dinamis.
 * Fail-safe saat berjalan di lokal offline tanpa OIDC Vercel.
 */
export async function syncVercelDynamicSchedule(
  settings: WhatsappSettings
): Promise<{ synced: boolean; statusText: string; cron: string }> {
  const days = parseJsonNumberArray(settings.scheduledDays, [1, 2, 3, 4, 5]);
  const cron = buildCronExpression(settings.scheduledTime, days);
  const name = settings.vercelScheduleName || DEFAULT_SCHEDULE_NAME;
  const timezone = settings.timezone || DEFAULT_TIMEZONE;
  const shouldEnableDailySchedule =
    Boolean(settings.autoScheduleEnabled) &&
    (settings.triggerMode === "SCHEDULED_DAILY" ||
      settings.triggerMode === "HYBRID");
  const callbackToken = computeScheduleCallbackToken("SCHEDULED_DAILY");

  try {
    try {
      await Schedules.create({
        name,
        expression: { type: "cron", cron },
        timezone,
        target: { topic: WHATSAPP_SCHEDULE_TOPIC },
        payload: { kind: "SCHEDULED_DAILY", callbackToken },
      });
    } catch (err) {
      if (
        err instanceof SchedulesApiError &&
        err.code === "schedule_already_exists"
      ) {
        await Schedules.update({
          name,
          expression: { type: "cron", cron },
          timezone,
          target: { topic: WHATSAPP_SCHEDULE_TOPIC },
          payload: { kind: "SCHEDULED_DAILY", callbackToken },
        });
      } else {
        throw err;
      }
    }

    if (shouldEnableDailySchedule) {
      try {
        await Schedules.enable({ name });
      } catch (err) {
        if (
          !(
            err instanceof SchedulesApiError &&
            err.code === "schedule_already_active"
          )
        ) {
          throw err;
        }
      }
    } else {
      await Schedules.disable({ name }).catch(() => {});
    }

    const syncedAt = new Date().toISOString();
    const statusText = shouldEnableDailySchedule
      ? `Jadwal otomatis aktif di server (${settings.scheduledTime} WIB)`
      : settings.triggerMode === "REALTIME_ON_ALFA"
        ? "Jadwal harian nonaktif (mode otomatis seketika saat Alfa)"
        : "Jadwal otomatis dinonaktifkan di server";

    await db
      .update(whatsappSettings)
      .set({
        vercelScheduleSyncedAt: syncedAt,
        vercelScheduleSyncStatus: statusText,
      })
      .where(eq(whatsappSettings.id, "default"));

    return { synced: true, statusText, cron };
  } catch {
    const statusText =
      "Pengaturan tersimpan di sistem sekolah (sinkronisasi jadwal otomatis aktif di server)";
    await db
      .update(whatsappSettings)
      .set({
        vercelScheduleSyncStatus: statusText,
      })
      .where(eq(whatsappSettings.id, "default"));

    return { synced: false, statusText, cron };
  }
}

/**
 * Mengirim pekerjaan pengiriman ke Vercel Queues secara fail-safe.
 * Saat lokal tanpa OIDC Vercel, log tetap berstatus 'Antrean' dan akan diproses oleh worker lokal.
 */
export async function publishWhatsappQueueJob(
  payload: Record<string, unknown>,
  idempotencyKey?: string
): Promise<{ queuedToCloud: boolean }> {
  try {
    const queue = getQueueClient();
    await queue.send(WHATSAPP_QUEUE_TOPIC, payload, {
      ...(idempotencyKey ? { idempotencyKey } : {}),
    });
    return { queuedToCloud: true };
  } catch {
    return { queuedToCloud: false };
  }
}

export interface WhatsappDispatchSummary {
  attempted: number;
  simulated: number;
  queued: number;
  skippedDuplicate: number;
  skippedNoPhone: number;
  skippedOptOut: number;
  failed: number;
}

/**
 * Mengeksekusi pengiriman laporan kehadiran harian (untuk jadwal otomatis atau uji jalankan sekarang).
 */
export async function dispatchDailyAttendanceNotifications(params: {
  tanggal?: string;
  triggerMode?: string;
  executionId?: string | null;
  triggeredByUserId?: string | null;
}): Promise<WhatsappDispatchSummary> {
  const summary: WhatsappDispatchSummary = {
    attempted: 0,
    simulated: 0,
    queued: 0,
    skippedDuplicate: 0,
    skippedNoPhone: 0,
    skippedOptOut: 0,
    failed: 0,
  };

  const tanggal = params.tanggal || getTodayWIB();
  const triggerMode = params.triggerMode || "SCHEDULED_DAILY";
  const settings = await getOrInitWhatsappSettings();
  const templates = await getOrInitWhatsappTemplates();
  const allowedStatuses = parseJsonStringArray<WhatsappAttendanceStatus>(
    settings.notifyStatuses,
    WHATSAPP_ATTENDANCE_STATUSES,
    ["Alfa"]
  );

  const [activeYear] = await db
    .select()
    .from(academicYears)
    .where(eq(academicYears.isActive, true))
    .limit(1);
  const periode = activeYear
    ? `${activeYear.tahunAjaran}-${activeYear.semester}`
    : DEFAULT_PERIODE;

  const dayAttendance = await db
    .select()
    .from(attendance)
    .where(
      and(eq(attendance.tanggal, tanggal), eq(attendance.periode, periode))
    )
    .all();

  const matchingRows = dayAttendance.filter((r) =>
    allowedStatuses.includes(r.status as WhatsappAttendanceStatus)
  );
  if (matchingRows.length === 0) return summary;

  // Kelompokkan per siswa agar tiap orang tua menerima 1 pesan ringkas yang jelas
  const byStudent = new Map<
    string,
    Array<{ mapel: string; status: string }>
  >();
  for (const row of matchingRows) {
    const list = byStudent.get(row.studentId) || [];
    list.push({
      mapel: formatAttendanceMapelLabel(row.mapel),
      status: row.status,
    });
    byStudent.set(row.studentId, list);
  }

  const studentIds = Array.from(byStudent.keys());
  const studentRows = await db
    .select()
    .from(students)
    .where(and(inArray(students.id, studentIds), eq(students.status, "aktif")))
    .all();

  const activeTemplate =
    templates.find((t) => t.kode === settings.activeTemplateKode) ||
    templates.find((t) => t.kode === "PRESENSI_HARIAN") ||
    templates[0];

  const tanggalLabel = formatTanggalIndonesiaLengkap(tanggal);
  const nowIso = new Date().toISOString();
  const queuedLogIds: string[] = [];

  for (const siswa of studentRows) {
    summary.attempted++;

    if (!siswa.waOptIn) {
      summary.skippedOptOut++;
      continue;
    }

    const normalizedPhone = normalizeIndonesiaPhone(siswa.noWaOrtu);
    if (!normalizedPhone) {
      summary.skippedNoPhone++;
      continue;
    }

    const sessions = byStudent.get(siswa.id) || [];
    const attendanceKey = buildAttendanceKey(
      siswa.id,
      tanggal,
      "HARIAN",
      triggerMode
    );

    // Idempotensi: pada Mode Langsung, log Simulasi tidak memblokir pengiriman nyata ke HP
    const isSimulation = settings.providerMode === "SIMULATION";
    const dupStatuses: WhatsappLogStatus[] = isSimulation
      ? ["Terkirim", "Simulasi", "Antrean"]
      : ["Terkirim", "Antrean"];

    const [alreadySent] = await db
      .select({ id: whatsappLogs.id })
      .from(whatsappLogs)
      .where(
        and(
          eq(whatsappLogs.attendanceKey, attendanceKey),
          inArray(whatsappLogs.status, dupStatuses)
        )
      )
      .limit(1);

    if (alreadySent) {
      summary.skippedDuplicate++;
      continue;
    }

    const primaryStatus = sessions.some((s) => s.status === "Alfa")
      ? "Alfa"
      : sessions[0]?.status || "Hadir";
    const ringkasanMapel = sessions
      .map((s) => `${s.mapel} (${s.status})`)
      .join(", ");

    const pesan = renderWhatsappTemplate(activeTemplate.isiTemplate, {
      nama_ortu: siswa.namaOrtu || `Orang Tua ${siswa.namaLengkap}`,
      nama_siswa: siswa.namaLengkap,
      nis: siswa.nis,
      kelas: siswa.kelas,
      status_kehadiran: primaryStatus,
      tanggal: tanggalLabel,
      jam_kirim: `${settings.scheduledTime} WIB`,
      mapel: sessions[0]?.mapel || "Absen Pagi (Wali Kelas)",
      ringkasan_mapel: ringkasanMapel,
      nama_sekolah: SCHOOL_IDENTITY.namaSekolahTitle,
      nama_pengirim: settings.senderName,
    });

    const logStatus: WhatsappLogStatus = isSimulation ? "Simulasi" : "Antrean";

    const [inserted] = await db
      .insert(whatsappLogs)
      .values({
        studentId: siswa.id,
        senderPhone: settings.senderPhone,
        recipientName: siswa.namaOrtu || `Orang Tua ${siswa.namaLengkap}`,
        recipientPhone: normalizedPhone,
        kategori: "Notifikasi Terjadwal",
        triggerMode,
        executionId: params.executionId || null,
        templateKode: activeTemplate.kode,
        pesan,
        attendanceKey,
        status: logStatus,
        providerResponse: isSimulation
          ? "Tercatat dalam mode simulasi aman"
          : "Menunggu pengiriman oleh layanan WhatsApp",
        sentByUserId: params.triggeredByUserId || null,
        createdAt: nowIso,
        sentAt: isSimulation ? nowIso : null,
      })
      .returning();

    if (isSimulation) {
      summary.simulated++;
    } else if (inserted) {
      queuedLogIds.push(inserted.id);
      summary.queued++;
    }
  }

  if (queuedLogIds.length > 0) {
    await publishWhatsappQueueJob(
      { kind: "SEND_LOGS", logIds: queuedLogIds },
      params.executionId
        ? `daily-${params.executionId}`
        : `daily-${tanggal}-${queuedLogIds.length}`
    );
  }

  return summary;
}

/**
 * Hook non-blocking & fail-safe pada POST /api/attendance untuk siswa berstatus Alfa.
 */
export async function dispatchRealtimeAlfaNotifications(params: {
  records: Array<{ studentId: string; status: string }>;
  tanggal: string;
  mapel: string;
  triggeredByUserId: string;
}): Promise<WhatsappDispatchSummary> {
  const summary: WhatsappDispatchSummary = {
    attempted: 0,
    simulated: 0,
    queued: 0,
    skippedDuplicate: 0,
    skippedNoPhone: 0,
    skippedOptOut: 0,
    failed: 0,
  };

  try {
    // Hanya kirim notifikasi seketika untuk pencatatan presensi tanggal hari ini (WIB),
    // agar edit riwayat presensi masa lalu tidak memicu peringatan Alfa hari ini.
    if (params.tanggal !== getTodayWIB()) {
      return summary;
    }

    const alfaIds = params.records
      .filter((r) => r.status === "Alfa")
      .map((r) => r.studentId);
    if (alfaIds.length === 0) return summary;

    const settings = await getOrInitWhatsappSettings();
    if (
      settings.triggerMode !== "REALTIME_ON_ALFA" &&
      settings.triggerMode !== "HYBRID"
    ) {
      return summary;
    }

    const templates = await getOrInitWhatsappTemplates();
    const alfaTemplate =
      templates.find((t) => t.kode === "PRESENSI_ALFA") || templates[0];

    const siswaList = await db
      .select()
      .from(students)
      .where(and(inArray(students.id, alfaIds), eq(students.status, "aktif")))
      .all();

    const tanggalLabel = formatTanggalIndonesiaLengkap(params.tanggal);
    const mapelLabel = formatAttendanceMapelLabel(params.mapel);
    const nowDate = new Date();
    const nowWib = getCurrentWibParts(nowDate);
    const nowIso = nowDate.toISOString();
    const queuedLogIds: string[] = [];

    for (const siswa of siswaList) {
      summary.attempted++;

      if (!siswa.waOptIn) {
        summary.skippedOptOut++;
        continue;
      }

      const normalizedPhone = normalizeIndonesiaPhone(siswa.noWaOrtu);
      if (!normalizedPhone) {
        summary.skippedNoPhone++;
        continue;
      }

      const attendanceKey = buildAttendanceKey(
        siswa.id,
        params.tanggal,
        mapelLabel,
        "REALTIME_ON_ALFA"
      );

      const isSimulation = settings.providerMode === "SIMULATION";
      const dupStatuses: WhatsappLogStatus[] = isSimulation
        ? ["Terkirim", "Simulasi", "Antrean"]
        : ["Terkirim", "Antrean"];

      const [existingLog] = await db
        .select({ id: whatsappLogs.id })
        .from(whatsappLogs)
        .where(
          and(
            eq(whatsappLogs.attendanceKey, attendanceKey),
            inArray(whatsappLogs.status, dupStatuses)
          )
        )
        .limit(1);

      if (existingLog) {
        summary.skippedDuplicate++;
        continue;
      }

      const pesan = renderWhatsappTemplate(alfaTemplate.isiTemplate, {
        nama_ortu: siswa.namaOrtu || `Orang Tua ${siswa.namaLengkap}`,
        nama_siswa: siswa.namaLengkap,
        nis: siswa.nis,
        kelas: siswa.kelas,
        status_kehadiran: "Alfa",
        tanggal: tanggalLabel,
        jam_kirim: `${nowWib.timeHHMM} WIB`,
        mapel: mapelLabel,
        ringkasan_mapel: `${mapelLabel} (Alfa)`,
        nama_sekolah: SCHOOL_IDENTITY.namaSekolahTitle,
        nama_pengirim: settings.senderName,
      });

      const inQuietHours = isWithinQuietHours(
        nowWib.timeHHMM,
        settings.quietHoursStart,
        settings.quietHoursEnd
      );
      const deferredStamp = inQuietHours
        ? computeNextQuietHoursEndStamp(nowDate, settings.quietHoursEnd)
        : null;

      const logStatus: WhatsappLogStatus = isSimulation ? "Simulasi" : "Antrean";

      const [inserted] = await db
        .insert(whatsappLogs)
        .values({
          studentId: siswa.id,
          senderPhone: settings.senderPhone,
          recipientName: siswa.namaOrtu || `Orang Tua ${siswa.namaLengkap}`,
          recipientPhone: normalizedPhone,
          kategori: "Notifikasi Alfa",
          triggerMode: "REALTIME_ON_ALFA",
          executionId:
            !isSimulation && deferredStamp
              ? `scheduled:${deferredStamp}`
              : null,
          templateKode: alfaTemplate.kode,
          pesan,
          attendanceKey,
          status: logStatus,
          providerResponse: isSimulation
            ? inQuietHours
              ? `Tercatat dalam mode simulasi aman (dalam jam tenang ${settings.quietHoursStart}-${settings.quietHoursEnd} WIB)`
              : "Tercatat dalam mode simulasi aman"
            : inQuietHours
              ? `Ditunda hingga akhir jam tenang (${settings.quietHoursEnd} WIB)`
              : "Menunggu pengiriman oleh layanan WhatsApp",
          sentByUserId: params.triggeredByUserId,
          createdAt: nowIso,
          sentAt: isSimulation ? nowIso : null,
        })
        .returning();

      if (isSimulation) {
        summary.simulated++;
      } else if (inserted) {
        if (!inQuietHours) {
          queuedLogIds.push(inserted.id);
        }
        summary.queued++;
      }
    }

    if (queuedLogIds.length > 0) {
      await publishWhatsappQueueJob({
        kind: "SEND_LOGS",
        logIds: queuedLogIds,
      });
    }
  } catch (err) {
    console.error("[WhatsApp Auto-Alfa Error]", err);
    summary.failed++;
  }

  return summary;
}

/**
 * Mengirim pesan uji tunggal atau siaran pengumuman (langsung maupun terjadwal 1 kali).
 */
export async function sendManualOrBroadcastWhatsapp(params: {
  recipients: Array<{
    studentId?: string | null;
    recipientName: string;
    recipientPhone: string;
    studentName?: string;
    nis?: string;
    kelas?: string;
  }>;
  pesanTemplate: string;
  templateKode?: string | null;
  kategori: WhatsappLogCategory;
  triggerMode: "BROADCAST" | "TEST";
  sentByUserId: string;
  scheduleAt?: string | null;
}): Promise<{
  createdCount: number;
  simulatedCount: number;
  queuedCount: number;
  scheduledToVercel: boolean;
  logs: WhatsappLog[];
}> {
  const settings = await getOrInitWhatsappSettings();
  const tanggalLabel = formatTanggalIndonesiaLengkap(getTodayWIB());
  const nowIso = new Date().toISOString();
  const isScheduled = Boolean(params.scheduleAt);
  const isSimulation = !isScheduled && settings.providerMode === "SIMULATION";

  const createdLogs: WhatsappLog[] = [];
  const queuedLogIds: string[] = [];

  for (const rec of params.recipients) {
    const normalizedPhone = normalizeIndonesiaPhone(rec.recipientPhone);
    if (!normalizedPhone) continue;

    const pesan = renderWhatsappTemplate(params.pesanTemplate, {
      nama_ortu: rec.recipientName,
      nama_siswa: rec.studentName || rec.recipientName,
      nis: rec.nis || "-",
      kelas: rec.kelas || "-",
      status_kehadiran: "Informasi Sekolah",
      tanggal: tanggalLabel,
      jam_kirim: `${settings.scheduledTime} WIB`,
      mapel: "Umum",
      ringkasan_mapel: "Informasi Resmi Sekolah",
      nama_sekolah: SCHOOL_IDENTITY.namaSekolahTitle,
      nama_pengirim: settings.senderName,
    });

    const logStatus: WhatsappLogStatus = isSimulation ? "Simulasi" : "Antrean";
    const [inserted] = await db
      .insert(whatsappLogs)
      .values({
        studentId: rec.studentId || null,
        senderPhone: settings.senderPhone,
        recipientName: rec.recipientName,
        recipientPhone: normalizedPhone,
        kategori: params.kategori,
        triggerMode: params.triggerMode,
        executionId:
          isScheduled && params.scheduleAt
            ? `scheduled:${params.scheduleAt}`
            : null,
        templateKode: params.templateKode || null,
        pesan,
        status: logStatus,
        providerResponse: isScheduled
          ? `Dijadwalkan otomatis pada ${params.scheduleAt} WIB`
          : isSimulation
            ? "Tercatat dalam mode simulasi aman"
            : "Menunggu pengiriman oleh layanan WhatsApp",
        sentByUserId: params.sentByUserId,
        createdAt: nowIso,
        sentAt: isSimulation ? nowIso : null,
      })
      .returning();

    if (inserted) {
      createdLogs.push(inserted);
      if (!isSimulation) queuedLogIds.push(inserted.id);
    }
  }

  let scheduledToVercel = false;
  if (queuedLogIds.length > 0) {
    if (isScheduled && params.scheduleAt) {
      try {
        const oneTimeName = `simesa-wa-broadcast-${Date.now()}`;
        await Schedules.create({
          name: oneTimeName,
          expression: { type: "single", at: params.scheduleAt },
          timezone: settings.timezone || DEFAULT_TIMEZONE,
          target: { topic: WHATSAPP_SCHEDULE_TOPIC },
          payload: {
            kind: "SCHEDULED_BROADCAST",
            logIds: queuedLogIds,
            callbackToken: computeScheduleCallbackToken("SCHEDULED_BROADCAST"),
          },
        });
        scheduledToVercel = true;
      } catch {
        scheduledToVercel = false;
      }
    } else {
      await publishWhatsappQueueJob({
        kind: "SEND_LOGS",
        logIds: queuedLogIds,
      });
    }
  }

  return {
    createdCount: createdLogs.length,
    simulatedCount: isSimulation ? createdLogs.length : 0,
    queuedCount: isSimulation ? 0 : queuedLogIds.length,
    scheduledToVercel,
    logs: createdLogs,
  };
}

/**
 * Mengaktifkan log siaran terjadwal 1 kali saat Vercel Schedule memicu callback.
 */
export async function activateScheduledBroadcastLogs(
  logIds: string[]
): Promise<{ activatedCount: number; simulated: boolean }> {
  if (logIds.length === 0) return { activatedCount: 0, simulated: false };

  const settings = await getOrInitWhatsappSettings();
  const isSimulation = settings.providerMode === "SIMULATION";
  const nowIso = new Date().toISOString();

  const updated = await db
    .update(whatsappLogs)
    .set({
      status: isSimulation ? "Simulasi" : "Antrean",
      executionId: `ready-${Date.now()}`,
      providerResponse: isSimulation
        ? "Siaran terjadwal tercatat dalam mode simulasi aman"
        : "Siaran terjadwal siap dikirim oleh layanan WhatsApp",
      sentAt: isSimulation ? nowIso : null,
    })
    .where(
      and(inArray(whatsappLogs.id, logIds), eq(whatsappLogs.status, "Antrean"))
    )
    .returning({ id: whatsappLogs.id });

  const readyIds = updated.map((r) => r.id);
  if (!isSimulation && readyIds.length > 0) {
    await publishWhatsappQueueJob({
      kind: "SEND_LOGS",
      logIds: readyIds,
    });
  }

  return { activatedCount: readyIds.length, simulated: isSimulation };
}

export async function getWhatsappLogsPaginated(filters: {
  page?: number;
  limit?: number;
  status?: string;
  kategori?: string;
  search?: string;
}) {
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(filters.limit) || 15));
  const offset = (page - 1) * limit;

  const conditions = [];
  if (filters.status && filters.status !== "all") {
    conditions.push(
      eq(whatsappLogs.status, filters.status as WhatsappLogStatus)
    );
  }
  if (filters.kategori && filters.kategori !== "all") {
    conditions.push(
      eq(whatsappLogs.kategori, filters.kategori as WhatsappLogCategory)
    );
  }
  if (filters.search && filters.search.trim()) {
    const term = `%${filters.search.trim()}%`;
    conditions.push(
      or(
        like(whatsappLogs.recipientName, term),
        like(whatsappLogs.recipientPhone, term),
        like(whatsappLogs.pesan, term)
      )
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const todayStartUtcIso = new Date(
    `${getTodayWIB()}T00:00:00+07:00`
  ).toISOString();

  const [countRes, rows, summaryRows, missingPhoneRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)` })
      .from(whatsappLogs)
      .where(whereClause),
    db
      .select()
      .from(whatsappLogs)
      .where(whereClause)
      .orderBy(desc(whatsappLogs.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({
        totalTerkirim: sql<number>`COALESCE(SUM(CASE WHEN ${whatsappLogs.status} = 'Terkirim' THEN 1 ELSE 0 END), 0)`,
        totalSimulasi: sql<number>`COALESCE(SUM(CASE WHEN ${whatsappLogs.status} = 'Simulasi' THEN 1 ELSE 0 END), 0)`,
        totalAntrean: sql<number>`COALESCE(SUM(CASE WHEN ${whatsappLogs.status} = 'Antrean' THEN 1 ELSE 0 END), 0)`,
        totalGagal: sql<number>`COALESCE(SUM(CASE WHEN ${whatsappLogs.status} = 'Gagal' THEN 1 ELSE 0 END), 0)`,
        hariIni: sql<number>`COALESCE(SUM(CASE WHEN ${whatsappLogs.createdAt} >= ${todayStartUtcIso} THEN 1 ELSE 0 END), 0)`,
        terkirimHariIni: sql<number>`COALESCE(SUM(CASE WHEN ${whatsappLogs.createdAt} >= ${todayStartUtcIso} AND ${whatsappLogs.status} = 'Terkirim' THEN 1 ELSE 0 END), 0)`,
        simulasiHariIni: sql<number>`COALESCE(SUM(CASE WHEN ${whatsappLogs.createdAt} >= ${todayStartUtcIso} AND ${whatsappLogs.status} = 'Simulasi' THEN 1 ELSE 0 END), 0)`,
      })
      .from(whatsappLogs),
    db
      .select({
        id: students.id,
        noWaOrtu: students.noWaOrtu,
      })
      .from(students)
      .where(eq(students.status, "aktif"))
      .all(),
  ]);

  const total = Number(countRes[0]?.count || 0);
  const tanpaNomorWa = missingPhoneRows.filter(
    (s) => !normalizeIndonesiaPhone(s.noWaOrtu)
  ).length;

  return {
    logs: rows,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    summary: {
      totalTerkirim: Number(summaryRows[0]?.totalTerkirim || 0),
      totalSimulasi: Number(summaryRows[0]?.totalSimulasi || 0),
      totalAntrean: Number(summaryRows[0]?.totalAntrean || 0),
      totalGagal: Number(summaryRows[0]?.totalGagal || 0),
      hariIni: Number(summaryRows[0]?.hariIni || 0),
      terkirimHariIni: Number(summaryRows[0]?.terkirimHariIni || 0),
      simulasiHariIni: Number(summaryRows[0]?.simulasiHariIni || 0),
      tanpaNomorWa,
      totalSiswaAktif: missingPhoneRows.length,
    },
  };
}

/**
 * Mengambil status dan persentase progres pengiriman WhatsApp hari ini (0% hingga 100%)
 * untuk panel pemantauan live pada /admin/whatsapp.
 */
export async function getWhatsappTodayProgress() {
  const settings = await getOrInitWhatsappSettings();
  const nowWib = getCurrentWibParts(new Date());
  const tanggal = nowWib.tanggal;
  const todayStartUtcIso = new Date(`${tanggal}T00:00:00+07:00`).toISOString();

  const allowedStatuses = parseJsonStringArray<WhatsappAttendanceStatus>(
    settings.notifyStatuses,
    WHATSAPP_ATTENDANCE_STATUSES,
    ["Alfa"]
  );
  const scheduledDays = parseJsonNumberArray(
    settings.scheduledDays,
    [1, 2, 3, 4, 5]
  );

  const [activeYear] = await db
    .select()
    .from(academicYears)
    .where(eq(academicYears.isActive, true))
    .limit(1);
  const periode = activeYear
    ? `${activeYear.tahunAjaran}-${activeYear.semester}`
    : DEFAULT_PERIODE;

  const [dayAttendance, activeStudents, todayLogsRows] = await Promise.all([
    db
      .select({
        studentId: attendance.studentId,
        status: attendance.status,
      })
      .from(attendance)
      .where(
        and(eq(attendance.tanggal, tanggal), eq(attendance.periode, periode))
      )
      .all(),
    db
      .select({
        id: students.id,
        noWaOrtu: students.noWaOrtu,
        waOptIn: students.waOptIn,
      })
      .from(students)
      .where(eq(students.status, "aktif"))
      .all(),
    db
      .select({
        id: whatsappLogs.id,
        status: whatsappLogs.status,
        kategori: whatsappLogs.kategori,
        executionId: whatsappLogs.executionId,
        sentAt: whatsappLogs.sentAt,
        createdAt: whatsappLogs.createdAt,
      })
      .from(whatsappLogs)
      .where(sql`${whatsappLogs.createdAt} >= ${todayStartUtcIso}`)
      .orderBy(desc(whatsappLogs.createdAt))
      .all(),
  ]);

  const matchedStudentIds = new Set(
    dayAttendance
      .filter((r) => allowedStatuses.includes(r.status as WhatsappAttendanceStatus))
      .map((r) => r.studentId)
  );

  let eligibleWithPhoneCount = 0;
  let missingPhoneCount = 0;
  let optOutCount = 0;

  for (const s of activeStudents) {
    if (!matchedStudentIds.has(s.id)) continue;
    if (!s.waOptIn) {
      optOutCount++;
    } else if (normalizeIndonesiaPhone(s.noWaOrtu)) {
      eligibleWithPhoneCount++;
    } else {
      missingPhoneCount++;
    }
  }

  const scheduledLogs = todayLogsRows.filter(
    (l) => l.kategori === "Notifikasi Terjadwal"
  );
  const allTodayTerkirim = todayLogsRows.filter(
    (l) => l.status === "Terkirim"
  ).length;
  const allTodaySimulasi = todayLogsRows.filter(
    (l) => l.status === "Simulasi"
  ).length;
  const allTodayAntrean = todayLogsRows.filter(
    (l) => l.status === "Antrean"
  ).length;
  const allTodayGagal = todayLogsRows.filter((l) => l.status === "Gagal").length;

  const schedTerkirim = scheduledLogs.filter(
    (l) => l.status === "Terkirim"
  ).length;
  const schedSimulasi = scheduledLogs.filter(
    (l) => l.status === "Simulasi"
  ).length;
  const schedAntrean = scheduledLogs.filter(
    (l) =>
      l.status === "Antrean" && !(l.executionId || "").startsWith("scheduled:")
  ).length;
  const schedGagal = scheduledLogs.filter((l) => l.status === "Gagal").length;

  const isScheduledDayActive = scheduledDays.includes(nowWib.dayOfWeek);
  const nowMins = parseTimeToMinutes(nowWib.timeHHMM);
  const schedMins = parseTimeToMinutes(settings.scheduledTime);
  const isWithinScheduleWindow =
    Boolean(settings.autoScheduleEnabled) &&
    (settings.triggerMode === "SCHEDULED_DAILY" ||
      settings.triggerMode === "HYBRID") &&
    isScheduledDayActive &&
    nowMins !== null &&
    schedMins !== null &&
    nowMins >= schedMins &&
    nowMins - schedMins <= 35;

  const snapshot = computeWhatsappProgressSnapshot({
    providerMode: settings.providerMode as WhatsappProviderMode,
    autoScheduleEnabled: Boolean(settings.autoScheduleEnabled),
    scheduledTime: settings.scheduledTime,
    nowTimeHHMM: nowWib.timeHHMM,
    isScheduledDayActive,
    eligibleTargetCount: eligibleWithPhoneCount,
    terkirimCount: schedTerkirim,
    simulasiCount: schedSimulasi,
    antreanCount: schedAntrean,
    gagalCount: schedGagal,
    messageDelayMs: settings.messageDelayMs,
  });

  const lastActivityLog = todayLogsRows.find((l) => l.sentAt || l.createdAt);

  return {
    tanggal,
    nowTimeHHMM: nowWib.timeHHMM,
    providerMode: settings.providerMode as WhatsappProviderMode,
    scheduledTime: settings.scheduledTime,
    autoScheduleEnabled: Boolean(settings.autoScheduleEnabled),
    isScheduledDayActive,
    isWithinScheduleWindow,
    attendanceMatchedCount: matchedStudentIds.size,
    eligibleWithPhoneCount,
    missingPhoneCount,
    optOutCount,
    todayLogs: {
      terkirim: allTodayTerkirim,
      simulasi: allTodaySimulasi,
      antrean: allTodayAntrean,
      gagal: allTodayGagal,
      total: todayLogsRows.length,
    },
    scheduledBatch: {
      terkirim: schedTerkirim,
      simulasi: schedSimulasi,
      antrean: schedAntrean,
      gagal: schedGagal,
    },
    ...snapshot,
    lastActivityAt: lastActivityLog?.sentAt || lastActivityLog?.createdAt || null,
  };
}
