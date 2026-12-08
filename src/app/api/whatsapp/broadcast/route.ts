import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { classes, students } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  parseJsonBody,
  whatsappBroadcastPostSchema,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { sendManualOrBroadcastWhatsapp } from "@/lib/whatsapp-server";
import { getCurrentWibParts, normalizeIndonesiaPhone } from "@/lib/whatsapp";

function isValidScheduleStamp(stamp: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    stamp
  );
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6] || "0");
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

// POST /api/whatsapp/broadcast — kirim siaran pengumuman ke orang tua (sekarang atau terjadwal)
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, whatsappBroadcastPostSchema);
  if (!parsed.success) return parsed.response;
  const { targetScope, targetValue, studentIds, templateKode, pesan, scheduleAt } =
    parsed.data;

  if (scheduleAt) {
    if (!isValidScheduleStamp(scheduleAt)) {
      return NextResponse.json(
        {
          error:
            "Format waktu jadwal tidak valid. Gunakan YYYY-MM-DDTHH:MM dengan tanggal dan jam yang benar.",
        },
        { status: 400 }
      );
    }
    const normalizedStamp = scheduleAt.slice(0, 16);
    if (normalizedStamp <= getCurrentWibParts().stamp) {
      return NextResponse.json(
        {
          error: "Waktu jadwal siaran harus lebih lambat dari waktu WIB saat ini.",
        },
        { status: 400 }
      );
    }
  }

  try {
    let targetStudents: Array<typeof students.$inferSelect> = [];

    if (targetScope === "semua") {
      targetStudents = await db
        .select()
        .from(students)
        .where(eq(students.status, "aktif"))
        .all();
    } else if (targetScope === "kelas") {
      if (!targetValue) {
        return NextResponse.json(
          { error: "Pilih kelas tujuan siaran terlebih dahulu." },
          { status: 400 }
        );
      }
      targetStudents = await db
        .select()
        .from(students)
        .where(
          and(eq(students.status, "aktif"), eq(students.kelas, targetValue))
        )
        .all();
    } else if (targetScope === "tingkat") {
      if (!targetValue) {
        return NextResponse.json(
          { error: "Pilih tingkat tujuan siaran terlebih dahulu." },
          { status: 400 }
        );
      }
      const kelasInTingkat = await db
        .select({ namaKelas: classes.namaKelas })
        .from(classes)
        .where(eq(classes.tingkat, targetValue))
        .all();
      const classNames = kelasInTingkat.map((c) => c.namaKelas);
      if (classNames.length > 0) {
        targetStudents = await db
          .select()
          .from(students)
          .where(
            and(
              eq(students.status, "aktif"),
              inArray(students.kelas, classNames)
            )
          )
          .all();
      }
    } else if (targetScope === "selected") {
      if (!studentIds || studentIds.length === 0) {
        return NextResponse.json(
          { error: "Pilih minimal satu siswa tujuan siaran." },
          { status: 400 }
        );
      }
      targetStudents = await db
        .select()
        .from(students)
        .where(
          and(
            eq(students.status, "aktif"),
            inArray(students.id, studentIds)
          )
        )
        .all();
    }

    const validRecipients = targetStudents
      .filter((s) => s.waOptIn && Boolean(normalizeIndonesiaPhone(s.noWaOrtu)))
      .map((s) => ({
        studentId: s.id,
        recipientName: s.namaOrtu || `Orang Tua ${s.namaLengkap}`,
        recipientPhone: normalizeIndonesiaPhone(s.noWaOrtu)!,
        studentName: s.namaLengkap,
        nis: s.nis,
        kelas: s.kelas,
      }));

    if (validRecipients.length === 0) {
      return NextResponse.json(
        {
          error:
            "Tidak ada penerima aktif dengan nomor WhatsApp valid pada target yang dipilih.",
        },
        { status: 400 }
      );
    }

    const result = await sendManualOrBroadcastWhatsapp({
      recipients: validRecipients,
      pesanTemplate: pesan,
      templateKode: templateKode || null,
      kategori: "Siaran Pengumuman",
      triggerMode: "BROADCAST",
      sentByUserId: authCtx.userId,
      scheduleAt: scheduleAt || null,
    });

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "WHATSAPP_BOT",
      targetId: targetValue || targetScope,
      targetName: `Siaran ${targetScope}${targetValue ? ` ${targetValue}` : ""}`,
      description: scheduleAt
        ? `Menjadwalkan siaran pengumuman WhatsApp untuk ${result.createdCount} penerima pada ${scheduleAt} WIB`
        : `Mengirim siaran pengumuman WhatsApp kepada ${result.createdCount} penerima`,
      details: {
        targetScope,
        targetValue,
        createdCount: result.createdCount,
        simulatedCount: result.simulatedCount,
        queuedCount: result.queuedCount,
        scheduledToVercel: result.scheduledToVercel,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      success: true,
      createdCount: result.createdCount,
      simulatedCount: result.simulatedCount,
      queuedCount: result.queuedCount,
      scheduledToVercel: result.scheduledToVercel,
    });
  } catch (error: unknown) {
    console.error("[POST /api/whatsapp/broadcast] Error:", error);
    return NextResponse.json(
      { error: "Gagal memproses siaran pengumuman WhatsApp." },
      { status: 500 }
    );
  }
}
