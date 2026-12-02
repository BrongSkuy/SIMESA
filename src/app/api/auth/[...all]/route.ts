import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

const handler = toNextJsHandler(auth);

function isPublicSignUpPath(pathname: string): boolean {
  const normalized = pathname.toLowerCase();
  return (
    normalized.includes("/api/auth/sign-up") ||
    normalized.includes("/api/auth/signup")
  );
}

export async function GET(request: NextRequest) {
  if (isPublicSignUpPath(request.nextUrl.pathname)) {
    return NextResponse.json(
      { error: "Pendaftaran akun publik dinonaktifkan. Hubungi Administrator." },
      { status: 403 }
    );
  }
  return handler.GET(request);
}

export async function POST(request: NextRequest) {
  if (isPublicSignUpPath(request.nextUrl.pathname)) {
    return NextResponse.json(
      { error: "Pendaftaran akun publik dinonaktifkan. Hubungi Administrator." },
      { status: 403 }
    );
  }
  return handler.POST(request);
}
