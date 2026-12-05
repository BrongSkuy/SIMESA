import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getUserFullRoles } from "@/lib/rbac-server";
import { parseJsonBody, loginSecurityPostSchema } from "@/lib/api-validation";
import {
  checkLoginStatus,
  resetLoginAttempts,
} from "@/lib/rate-limiter";

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip") || "127.0.0.1";
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const identifier = searchParams.get("identifier");

  if (!identifier) {
    return NextResponse.json(
      { error: "Parameter identifier wajib diisi" },
      { status: 400 }
    );
  }

  const ip = getClientIp(request);
  const status = await checkLoginStatus(identifier, ip);

  return NextResponse.json(status);
}

export async function POST(request: NextRequest) {
  try {
    const parsed = await parseJsonBody(request, loginSecurityPostSchema);
    if (!parsed.success) return parsed.response;
    const { action, identifier } = parsed.data;

    const ip = getClientIp(request);

    if (action === "failed") {
      // Percobaan gagal kini dicatat langsung di server saat /api/auth/sign-in gagal
      // (mencegah Lockout DoS tanpa autentikasi). Kembalikan status terkini untuk UI.
      const status = await checkLoginStatus(identifier, ip);
      return NextResponse.json(status);
    }

    if (action === "reset") {
      const session = await auth.api.getSession({ headers: await headers() });
      if (!session) {
        return NextResponse.json(
          { error: "Unauthorized" },
          { status: 401 }
        );
      }

      const sessionUser = session.user as {
        id: string;
        email?: string | null;
        username?: string | null;
      };
      const normId = identifier.trim().toLowerCase();
      const matchesOwnAccount =
        sessionUser.username?.toLowerCase() === normId ||
        sessionUser.email?.toLowerCase() === normId;

      if (!matchesOwnAccount) {
        const { allRoles } = await getUserFullRoles(session.user.id);
        const isAdmin =
          allRoles.includes("SUPERADMIN") || allRoles.includes("ADMIN");
        if (!isAdmin) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }

      await resetLoginAttempts(identifier, ip);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { error: "Aksi tidak dikenali. Gunakan 'failed' atau 'reset'." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Error in login-security route:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal pada server keamanan" },
      { status: 500 }
    );
  }
}

