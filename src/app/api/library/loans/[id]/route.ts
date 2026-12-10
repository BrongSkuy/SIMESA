import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, libraryLoanActionSchema } from "@/lib/api-validation";
import {
  LibraryServiceError,
  deleteLibraryLoan,
  processLibraryLoanAction,
} from "@/lib/library-server";
import { logActivity } from "@/lib/audit-server";
import { formatRupiah } from "@/lib/library";

const ACTION_AUDIT_TEXT: Record<
  "return" | "extend" | "mark_lost" | "pay_fine" | "waive_fine",
  { action: "UPDATE" | "APPROVE"; label: string }
> = {
  return: { action: "UPDATE", label: "Memproses pengembalian buku" },
  extend: { action: "UPDATE", label: "Memperpanjang masa pinjam buku" },
  mark_lost: { action: "UPDATE", label: "Menandai buku hilang" },
  pay_fine: { action: "APPROVE", label: "Mencatat pelunasan denda perpustakaan" },
  waive_fine: { action: "APPROVE", label: "Membebaskan denda perpustakaan" },
};

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, libraryLoanActionSchema);
  if (!parsed.success) return parsed.response;

  try {
    const actorName = authCtx.session.user.name || "Staf Perpustakaan";
    const loan = await processLibraryLoanAction(id, parsed.data, {
      userId: authCtx.userId,
      name: actorName,
    });

    const auditMeta = ACTION_AUDIT_TEXT[parsed.data.action];
    await logActivity({
      userId: authCtx.userId,
      userName: actorName,
      userRole: authCtx.primaryRole.toLowerCase(),
      action: auditMeta.action,
      module: "PERPUSTAKAAN",
      targetId: loan.id,
      targetName: `${loan.kodePeminjaman} · ${loan.borrowerName}`,
      description: `${auditMeta.label} "${loan.bookJudul}" (${loan.kodePeminjaman}), status ${loan.status}${loan.dendaNominal > 0 ? `, denda ${formatRupiah(loan.dendaNominal)} (${loan.statusDenda})` : ""}`,
      details: {
        action: parsed.data.action,
        status: loan.status,
        hariTerlambat: loan.hariTerlambat,
        dendaNominal: loan.dendaNominal,
        statusDenda: loan.statusDenda,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ loan });
  } catch (error: unknown) {
    if (error instanceof LibraryServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memproses transaksi peminjaman";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.isAdmin) {
    return NextResponse.json(
      { error: "Penghapusan arsip transaksi hanya diizinkan untuk Administrator atau Superadmin" },
      { status: 403 }
    );
  }

  const { id } = await params;
  try {
    const deleted = await deleteLibraryLoan(id);

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Staf Perpustakaan",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "PERPUSTAKAAN",
      targetId: deleted.id,
      targetName: `${deleted.kodePeminjaman} · ${deleted.borrowerName}`,
      description: `Menghapus arsip riwayat peminjaman ${deleted.kodePeminjaman} atas nama ${deleted.borrowerName}`,
      details: { kodePeminjaman: deleted.kodePeminjaman },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true, deleted });
  } catch (error: unknown) {
    if (error instanceof LibraryServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Gagal menghapus riwayat pinjaman";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
