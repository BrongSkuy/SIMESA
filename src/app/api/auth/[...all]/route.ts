import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";
import {
  checkLoginStatus,
  recordFailedAttempt,
  resetLoginAttempts,
} from "@/lib/rate-limiter";

const handler = toNextJsHandler(auth);

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip") || "127.0.0.1";
}

function getBlockedAuthReason(pathname: string): string | null {
  const normalized = pathname.toLowerCase();
  if (
    normalized.includes("/api/auth/sign-up") ||
    normalized.includes("/api/auth/signup")
  ) {
    return "Pendaftaran akun publik dinonaktifkan. Hubungi Administrator.";
  }
  if (
    normalized === "/api/auth/admin" ||
    normalized.startsWith("/api/auth/admin/")
  ) {
    return "Akses langsung endpoint admin Better Auth dinonaktifkan. Gunakan /api/auth-accounts.";
  }
  if (
    normalized === "/api/auth/update-user" ||
    normalized.startsWith("/api/auth/update-user/")
  ) {
    return "Pembaruan profil dilakukan melalui endpoint resmi /api/user/profile.";
  }
  return null;
}

function isSignInPath(pathname: string): boolean {
  const normalized = pathname.toLowerCase();
  return (
    normalized === "/api/auth/sign-in/username" ||
    normalized === "/api/auth/sign-in/email"
  );
}

export async function GET(request: NextRequest) {
  const blocked = getBlockedAuthReason(request.nextUrl.pathname);
  if (blocked) {
    return NextResponse.json({ error: blocked }, { status: 403 });
  }
  return handler.GET(request);
}

export async function POST(request: NextRequest) {
  const blocked = getBlockedAuthReason(request.nextUrl.pathname);
  if (blocked) {
    return NextResponse.json({ error: blocked }, { status: 403 });
  }

  // Server-side brute-force rate limiting pada endpoint sign-in
  if (isSignInPath(request.nextUrl.pathname)) {
    const ip = getClientIp(request);
    let identifier = "";
    try {
      const cloned = request.clone();
      const body = (await cloned.json()) as Record<string, unknown>;
      identifier = String(body?.username || body?.email || "").trim();
    } catch {
      identifier = "";
    }

    if (identifier) {
      const status = await checkLoginStatus(identifier, ip);
      if (status.isLocked) {
        return NextResponse.json(
          {
            error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${status.remainingSeconds} detik.`,
            code: "TOO_MANY_ATTEMPTS",
            remainingSeconds: status.remainingSeconds,
          },
          { status: 429 }
        );
      }
    }

    const response = await handler.POST(request);

    if (identifier) {
      if (response.status >= 400) {
        await recordFailedAttempt(identifier, ip).catch(() => {});
      } else if (response.ok) {
        await resetLoginAttempts(identifier, ip).catch(() => {});
      }
    }

    return response;
  }

  return handler.POST(request);
}
