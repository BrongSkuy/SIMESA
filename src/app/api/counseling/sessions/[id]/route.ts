import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";
import {
  getCounselingSessionById,
  updateCounselingSession,
  deleteCounselingSession,
} from "@/lib/counseling-server";
import {
  isPrivateCounselingSession,
  maskStudentName,
} from "@/lib/counseling";
import {
  parseJsonBody,
  counselingSessionPatchSchema,
} from "@/lib/api-validation";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!authCtx.access.canViewCounseling) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const sessionData = await getCounselingSessionById(id);
    if (!sessionData) {
      return NextResponse.json({ error: "Data sesi konseling tidak ditemukan" }, { status: 404 });
    }

    if (
      sessionData.tingkatKerahasiaan === "Rahasia" &&
      !authCtx.access.canViewConfidentialCounseling
    ) {
      return NextResponse.json(
        { error: "Akses ditolak: Sesi konseling ini bersifat Rahasia." },
        { status: 403 }
      );
    }

    return NextResponse.json(sessionData);
  } catch (error) {
    console.error("Error fetching counseling session:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data sesi konseling" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!authCtx.access.canManageCounseling) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Guru BK atau Administrator yang dapat mengubah sesi konseling." },
        { status: 403 }
      );
    }

    const { session, primaryRole } = authCtx;
    const { id } = await params;
    const parsed = await parseJsonBody(req, counselingSessionPatchSchema);
    if (!parsed.success) return parsed.response;

    const existing = await getCounselingSessionById(id);
    if (!existing) {
      return NextResponse.json({ error: "Data sesi konseling tidak ditemukan" }, { status: 404 });
    }

    const updated = await updateCounselingSession(id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "Data sesi konseling tidak ditemukan" }, { status: 404 });
    }

    const changedKeys = Object.keys(parsed.data);
    const isStatusOnly =
      changedKeys.length === 1 && changedKeys[0] === "statusKasus";
    const rawStudentName = existing.studentName || "Siswa";
    const auditStudentName = isPrivateCounselingSession({
      tingkatKerahasiaan: updated.tingkatKerahasiaan,
      kategori: updated.kategori,
    })
      ? maskStudentName(rawStudentName)
      : rawStudentName;

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Guru BK",
      userRole: primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "KONSELING_BK",
      targetId: updated.studentId,
      targetName: auditStudentName,
      description: isStatusOnly
        ? `Memperbarui status sesi konseling siswa ${auditStudentName} menjadi ${updated.statusKasus}`
        : `Memperbarui catatan sesi konseling (${updated.kategori}) siswa ${auditStudentName}`,
      details: {
        sessionId: id,
        statusKasus: updated.statusKasus,
        updatedFields: changedKeys,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating counseling session:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui data sesi konseling" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!authCtx.access.canManageCounseling) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Guru BK atau Administrator yang dapat menghapus sesi konseling." },
        { status: 403 }
      );
    }

    const { session, primaryRole } = authCtx;
    const { id } = await params;
    const existing = await getCounselingSessionById(id);
    if (!existing) {
      return NextResponse.json(
        { error: "Data sesi konseling tidak ditemukan" },
        { status: 404 }
      );
    }

    await deleteCounselingSession(id);

    const rawStudentName = existing.studentName || "Siswa";
    const auditStudentName = isPrivateCounselingSession({
      tingkatKerahasiaan: existing.tingkatKerahasiaan,
      kategori: existing.kategori,
    })
      ? maskStudentName(rawStudentName)
      : rawStudentName;

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Guru BK",
      userRole: primaryRole.toLowerCase(),
      action: "DELETE",
      module: "KONSELING_BK",
      targetId: existing.studentId,
      targetName: auditStudentName,
      description: `Menghapus catatan sesi konseling siswa ${auditStudentName}`,
      details: { sessionId: id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting counseling session:", error);
    return NextResponse.json(
      { error: "Gagal menghapus data sesi konseling" },
      { status: 500 }
    );
  }
}
