import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, libraryLoanCreateSchema } from "@/lib/api-validation";
import {
  LibraryServiceError,
  createLibraryLoan,
  listLibraryLoans,
} from "@/lib/library-server";
import { logActivity } from "@/lib/audit-server";

export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const canSeeAll =
      authCtx.access.canManageLibrary || authCtx.access.isExecutiveReadOnly;

    const requestedScope = searchParams.get("scope");
    const borrowerUserId =
      !canSeeAll || requestedScope === "mine" ? authCtx.userId : undefined;

    const loans = await listLibraryLoans({
      borrowerUserId,
      status: searchParams.get("status") || undefined,
      statusDenda: searchParams.get("statusDenda") || undefined,
      search: searchParams.get("search") || undefined,
      activeOnly: searchParams.get("activeOnly") === "true",
    });

    return NextResponse.json({ loans });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memuat daftar peminjaman buku";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, libraryLoanCreateSchema);
  if (!parsed.success) return parsed.response;

  try {
    const actorName = authCtx.session.user.name || "Staf Perpustakaan";
    const loan = await createLibraryLoan(parsed.data, {
      userId: authCtx.userId,
      name: actorName,
    });

    await logActivity({
      userId: authCtx.userId,
      userName: actorName,
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "PERPUSTAKAAN",
      targetId: loan.id,
      targetName: `${loan.kodePeminjaman} · ${loan.borrowerName}`,
      description: `Mencatat peminjaman buku "${loan.bookJudul}" (${loan.bookKode}) oleh ${loan.borrowerName} hingga ${loan.tanggalJatuhTempo}`,
      details: {
        kodePeminjaman: loan.kodePeminjaman,
        bookKode: loan.bookKode,
        borrowerName: loan.borrowerName,
        borrowerType: loan.borrowerType,
        tanggalJatuhTempo: loan.tanggalJatuhTempo,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ loan }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof LibraryServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Gagal mencatat peminjaman";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
