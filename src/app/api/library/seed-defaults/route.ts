import { NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { seedDefaultLibraryCatalog } from "@/lib/library-server";
import { logActivity } from "@/lib/audit-server";

export async function POST() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.isAdmin) {
    return NextResponse.json(
      { error: "Hanya Administrator atau Superadmin yang dapat memuat katalog contoh awal" },
      { status: 403 }
    );
  }

  try {
    const actorName = authCtx.session.user.name || "Staf Perpustakaan";
    const result = await seedDefaultLibraryCatalog();

    await logActivity({
      userId: authCtx.userId,
      userName: actorName,
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "PERPUSTAKAAN",
      targetId: "seed-defaults",
      targetName: "Katalog Contoh Perpustakaan",
      description: `Memuat katalog contoh awal (${result.insertedBooks} buku dan ${result.insertedLoans} transaksi pinjaman ditambahkan)`,
      details: result,
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memuat katalog contoh perpustakaan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
