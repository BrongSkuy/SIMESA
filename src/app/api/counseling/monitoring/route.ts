import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";
import { getLocalIsoDate } from "@/lib/counseling";
import {
  getStudentMonitoringLogs,
  createStudentMonitoringLog,
  deleteStudentMonitoringLog,
} from "@/lib/counseling-server";
import { parseJsonBody, monitoringCreateSchema } from "@/lib/api-validation";

// GET /api/counseling/monitoring — Mengambil log pemantauan perkembangan karakter siswa
export async function GET(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canViewCounseling) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get("studentId") || undefined;
    const kelas = searchParams.get("kelas") || undefined;
    const aspekPengamatan = searchParams.get("aspekPengamatan") || undefined;

    const logs = await getStudentMonitoringLogs({
      studentId,
      kelas,
      aspekPengamatan,
    });

    return NextResponse.json(logs);
  } catch (error) {
    console.error("Error fetching monitoring logs:", error);
    return NextResponse.json(
      { error: "Gagal mengambil catatan pemantauan siswa" },
      { status: 500 }
    );
  }
}

// POST /api/counseling/monitoring — Menambahkan catatan pemantauan baru
export async function POST(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageCounseling) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole } = authCtx;
    const appRole = primaryRole.toLowerCase();

    const parsed = await parseJsonBody(req, monitoringCreateSchema);
    if (!parsed.success) return parsed.response;
    const {
      studentId,
      tanggal,
      aspekPengamatan,
      catatanPerkembangan,
      rekomendasi,
      recordedByCustom,
    } = parsed.data;

    const recordedBy = recordedByCustom || session.user.name || "Guru Pendamping";
    const realDate = tanggal || getLocalIsoDate();

    const created = await createStudentMonitoringLog({
      studentId,
      recordedBy,
      tanggal: realDate,
      aspekPengamatan,
      catatanPerkembangan,
      rekomendasi,
    });

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Guru Pendamping",
      userRole: appRole || "guru",
      action: "CREATE",
      module: "KONSELING_BK",
      targetId: studentId,
      targetName: "Catatan Pantauan Siswa",
      description: `Menambahkan catatan pantauan karakter (${aspekPengamatan})`,
      details: { monitoringId: created.id, aspekPengamatan },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Error creating monitoring log:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan catatan pemantauan siswa" },
      { status: 500 }
    );
  }
}

// DELETE /api/counseling/monitoring?id=... — Menghapus catatan pantauan karakter siswa
export async function DELETE(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageCounseling) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole } = authCtx;
    const appRole = primaryRole.toLowerCase();

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { error: "ID catatan pantauan wajib diisi" },
        { status: 400 }
      );
    }

    const deleted = await deleteStudentMonitoringLog(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Catatan pantauan tidak ditemukan" },
        { status: 404 }
      );
    }

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Guru Pendamping",
      userRole: appRole || "guru",
      action: "DELETE",
      module: "KONSELING_BK",
      targetId: deleted.studentId,
      targetName: deleted.studentName || "Siswa",
      description: `Menghapus catatan pantauan (${deleted.aspekPengamatan}) milik siswa ${deleted.studentName || "Siswa"}`,
      details: {
        monitoringId: deleted.id,
        aspekPengamatan: deleted.aspekPengamatan,
        tanggal: deleted.tanggal,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Catatan pantauan berhasil dihapus",
    });
  } catch (error) {
    console.error("Error deleting monitoring log:", error);
    return NextResponse.json(
      { error: "Gagal menghapus catatan pantauan siswa" },
      { status: 500 }
    );
  }
}
