import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { classes, madingPosts, students } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, madingBroadcastSchema } from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureMadingTables } from "@/lib/mading-db";
import { MADING_BROADCAST_COOLDOWN_MS } from "@/lib/mading";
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
  if (
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

// POST /api/mading/[id]/broadcast — siarkan Pengumuman Resmi terbit ke WhatsApp orang tua (Fitur 14)
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canBroadcastMadingWhatsapp) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak. Hanya Admin atau Superadmin yang dapat menyiarkan pengumuman ke WhatsApp.",
      },
      { status: 403 }
    );
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, madingBroadcastSchema);
  if (!parsed.success) return parsed.response;
  const { targetScope, targetValue, pesan, scheduleAt, confirmResend } =
    parsed.data;

  if (scheduleAt) {
    if (!isValidScheduleStamp(scheduleAt)) {
      return NextResponse.json(
        {
          error:
            "Format waktu jadwal tidak valid. Gunakan format tanggal dan jam WIB yang benar.",
        },
        { status: 400 }
      );
    }
    const normalizedStamp = scheduleAt.slice(0, 16);
    if (normalizedStamp <= getCurrentWibParts().stamp) {
      return NextResponse.json(
        {
          error:
            "Waktu jadwal siaran harus lebih lambat dari waktu WIB saat ini.",
        },
        { status: 400 }
      );
    }
  }

  try {
    await ensureMadingTables();
    const [post] = await db
      .select()
      .from(madingPosts)
      .where(eq(madingPosts.id, id))
      .limit(1);

    if (!post) {
      return NextResponse.json(
        { error: "Pengumuman mading tidak ditemukan." },
        { status: 404 }
      );
    }
    if (post.kategori !== "Pengumuman Resmi" || post.status !== "Dipublikasikan") {
      return NextResponse.json(
        {
          error:
            "Hanya kiriman berkategori Pengumuman Resmi yang sudah Dipublikasikan yang dapat disiarkan ke WhatsApp.",
        },
        { status: 400 }
      );
    }

    // Proteksi anti-klik ganda dalam jeda 60 detik kecuali dikonfirmasi ulang eksplisit
    if (post.broadcastedAt && !confirmResend) {
      const lastMs = Date.parse(post.broadcastedAt);
      if (
        Number.isFinite(lastMs) &&
        Date.now() - lastMs < MADING_BROADCAST_COOLDOWN_MS
      ) {
        return NextResponse.json(
          {
            error:
              "Pengumuman ini baru saja disiarkan ke WhatsApp. Tunggu 1 menit atau centang konfirmasi siaran ulang.",
          },
          { status: 429 }
        );
      }
    }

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
            "Tidak ada penerima aktif dengan nomor WhatsApp valid pada cakupan yang dipilih.",
        },
        { status: 400 }
      );
    }

    const result = await sendManualOrBroadcastWhatsapp({
      recipients: validRecipients,
      pesanTemplate: pesan,
      templateKode: "PENGUMUMAN_UMUM",
      kategori: "Siaran Pengumuman",
      triggerMode: "BROADCAST",
      sentByUserId: authCtx.userId,
      scheduleAt: scheduleAt || null,
    });

    const nowIso = new Date().toISOString();
    const shouldMarkBroadcasted =
      result.createdCount > 0 && (!scheduleAt || result.scheduledToVercel);

    if (shouldMarkBroadcasted) {
      await db
        .update(madingPosts)
        .set({
          broadcastedAt: nowIso,
          updatedAt: nowIso,
        })
        .where(eq(madingPosts.id, post.id));
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "MADING",
      targetId: post.id,
      targetName: post.judul,
      description: scheduleAt
        ? result.scheduledToVercel
          ? `Menjadwalkan siaran WhatsApp pengumuman mading "${post.judul}" kepada ${result.createdCount} orang tua pada ${scheduleAt} WIB`
          : `Mencatat antrean siaran terjadwal pengumuman mading "${post.judul}" kepada ${result.createdCount} orang tua pada ${scheduleAt} WIB (menunggu layanan jadwal server)`
        : `Menyiarkan pengumuman mading "${post.judul}" melalui WhatsApp kepada ${result.createdCount} orang tua`,
      details: {
        targetScope,
        targetValue: targetValue || null,
        createdCount: result.createdCount,
        simulatedCount: result.simulatedCount,
        queuedCount: result.queuedCount,
        scheduledToVercel: result.scheduledToVercel,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      success: true,
      broadcastedAt: shouldMarkBroadcasted ? nowIso : post.broadcastedAt,
      createdCount: result.createdCount,
      simulatedCount: result.simulatedCount,
      queuedCount: result.queuedCount,
      scheduledToVercel: result.scheduledToVercel,
    });
  } catch (error: unknown) {
    console.error("[POST /api/mading/[id]/broadcast] Error:", error);
    return NextResponse.json(
      { error: "Gagal menyiarkan pengumuman mading ke WhatsApp." },
      { status: 500 }
    );
  }
}
