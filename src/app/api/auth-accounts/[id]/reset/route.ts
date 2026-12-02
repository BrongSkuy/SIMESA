import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, authAccountResetPasswordSchema } from "@/lib/api-validation";
import { db } from "@/db";
import { user, account } from "@/db/auth-schema";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { hashPassword } from "better-auth/crypto";
import { getUserFullRoles } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";

// PUT /api/auth-accounts/[id]/reset — reset password directly using Better Auth's scrypt hashPassword
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { primaryRole, allRoles } = await getUserFullRoles(session.user.id);
  const isSuperadmin = allRoles.includes("SUPERADMIN");
  if (!isSuperadmin && !allRoles.includes("ADMIN")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, authAccountResetPasswordSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    const [targetUser] = await db
      .select({ name: user.name, email: user.email, appRole: user.appRole })
      .from(user)
      .where(eq(user.id, id));

    if (!targetUser) {
      return NextResponse.json({ error: "User tidak ditemukan" }, { status: 404 });
    }

    if (
      !isSuperadmin &&
      String(targetUser.appRole || "").toUpperCase() === "SUPERADMIN"
    ) {
      return NextResponse.json(
        {
          error:
            "Akses ditolak. Hanya Superadmin yang dapat mengatur ulang kata sandi akun Superadmin.",
        },
        { status: 403 }
      );
    }

    const hashedPassword = await hashPassword(String(body.newPassword));

    const [updated] = await db
      .update(account)
      .set({ password: hashedPassword })
      .where(eq(account.userId, id))
      .returning();

    if (!updated) {
      return NextResponse.json(
        {
          error:
            "Account credentials tidak ditemukan (pengguna mungkin tidak mendaftar menggunakan password)",
        },
        { status: 404 }
      );
    }

    // Catat ke riwayat aktivitas (audit trail)
    const reqHeaders = await headers();
    const ipAddress =
      reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      reqHeaders.get("x-real-ip") ||
      "127.0.0.1";

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Administrator",
      userRole: primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "MANAJEMEN_PENGGUNA",
      targetId: id,
      targetName: targetUser?.name || "Pengguna",
      description: `Mengatur ulang kata sandi akun pengguna ${targetUser?.name || "Pengguna"}`,
      details: { id },
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: "Password berhasil di-reset",
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal me-reset password";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
