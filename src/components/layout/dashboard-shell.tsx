"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, ShieldAlert } from "lucide-react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar, type TopbarUser } from "@/components/layout/topbar";
import {
  ModuleAccessProvider,
  type RoleAssignmentDetail,
} from "@/components/layout/module-access-context";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { authClient, isSigningOut } from "@/lib/auth-client";
import type { UserRole } from "@/lib/mock-data";
import {
  canAccessNavHref,
  computeModuleAccess,
  getPortalForRole,
  ROLE_CONFIGS,
  type AppRole,
  type ModuleAccessFlags,
} from "@/lib/rbac";

interface DashboardShellProps {
  children: React.ReactNode;
  role: UserRole;
}

export function DashboardShell({ children, role }: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [extraRoles, setExtraRoles] = useState<AppRole[]>([]);
  const [extraRoleDetails, setExtraRoleDetails] = useState<
    RoleAssignmentDetail[]
  >([]);
  const [homeroomClasses, setHomeroomClasses] = useState<string[]>([]);
  const [canAccessErapor, setCanAccessErapor] = useState<boolean | undefined>(
    undefined
  );
  const [moduleAccess, setModuleAccess] = useState<
    ModuleAccessFlags | undefined
  >(undefined);
  const [rolesLoaded, setRolesLoaded] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const redirectingRef = useRef(false);

  const { data: session, isPending } = authClient.useSession();

  useEffect(() => {
    if (!session?.user?.id) return;
    let cancelled = false;
    fetch("/api/user/roles")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data) {
          if (Array.isArray(data.additionalRoles)) {
            setExtraRoles(data.additionalRoles);
          }
          if (Array.isArray(data.additionalRoleDetails)) {
            setExtraRoleDetails(data.additionalRoleDetails);
          }
          if (Array.isArray(data.homeroomClasses)) {
            setHomeroomClasses(data.homeroomClasses);
          }
          if (typeof data.eraporAccess?.canAccessManagement === "boolean") {
            setCanAccessErapor(data.eraporAccess.canAccessManagement);
          }
          if (data.moduleAccess && typeof data.moduleAccess === "object") {
            setModuleAccess(data.moduleAccess as ModuleAccessFlags);
          }
        }
        setRolesLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setRolesLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (isPending || isSigningOut() || redirectingRef.current) return;

    if (!session) {
      redirectingRef.current = true;
      router.replace("/login");
    } else {
      const userRole = (session?.user as Record<string, unknown>)?.appRole as string | undefined;
      if (userRole) {
        const userPortal = getPortalForRole(userRole);
        const expectedPortal = getPortalForRole(role);
        if (userPortal !== expectedPortal) {
          redirectingRef.current = true;
          router.replace(userPortal);
        }
      }
    }
  }, [isPending, session, role, router]);

  const rawRole = (session?.user as Record<string, unknown>)?.appRole as string | undefined;
  const user: TopbarUser = {
    id: session?.user?.id || "",
    nama: session?.user?.name || "Pengguna",
    username:
      ((session?.user as Record<string, unknown>)?.username as string) || "",
    email: session?.user?.email || "",
    role: (rawRole as UserRole) || role,
    image: session?.user?.image || null,
  };

  if (isPending || isSigningOut()) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="relative h-12 w-12">
            <Image
              src="/logo.png?v=3"
              alt="Logo SMK Penerbangan Dirgantara"
              fill
              sizes="48px"
              unoptimized
              className="object-contain"
            />
          </div>
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-[#1e3a8a]" />
          <p className="text-xs font-medium text-slate-500">
            {isSigningOut() ? "Mengakhiri sesi SIMESA..." : "Memuat SIMESA..."}
          </p>
        </div>
      </div>
    );
  }

  const userRole = (session?.user as Record<string, unknown>)?.appRole as string | undefined;
  if (!session || (userRole && getPortalForRole(userRole) !== getPortalForRole(role))) {
    return null;
  }

  const primaryAppRole = String(user.role || "SISWA").toUpperCase() as AppRole;
  const fallbackCanAccessErapor = [
    "SUPERADMIN",
    "ADMIN",
    "KEPALA_SEKOLAH",
    "WALI_KELAS",
  ].includes(primaryAppRole);
  const resolvedCanAccessErapor = canAccessErapor ?? fallbackCanAccessErapor;
  const allRoles: AppRole[] = Array.from(
    new Set<AppRole>([primaryAppRole, ...extraRoles])
  );
  const resolvedModuleAccess =
    moduleAccess ??
    computeModuleAccess(allRoles, resolvedCanAccessErapor);

  const isEraporRoute =
    pathname === "/admin/erapor" || pathname === "/guru/erapor";
  const isRouteAllowed = canAccessNavHref(pathname, resolvedModuleAccess);
  const waitingForRestrictedRoute = !rolesLoaded && !isRouteAllowed && !isEraporRoute;
  const blockedByRouteGuard = rolesLoaded && !isRouteAllowed && !isEraporRoute;
  const homeHref = getPortalForRole(primaryAppRole);
  const roleLabel = ROLE_CONFIGS[primaryAppRole]?.label || primaryAppRole;

  return (
    <ModuleAccessProvider
      value={{
        primaryRole: primaryAppRole,
        additionalRoles: extraRoles,
        additionalRoleDetails: extraRoleDetails,
        homeroomClasses,
        allRoles,
        access: resolvedModuleAccess,
        loading: !rolesLoaded,
      }}
    >
      <TooltipProvider>
        <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800 overflow-x-clip">
          {/* Sticky Dark Enterprise Top Navigation Bar */}
          <Topbar
            user={user}
            onMenuClick={() => setMobileOpen(true)}
            extraRoles={extraRoles}
            canAccessErapor={resolvedCanAccessErapor}
            moduleAccess={resolvedModuleAccess}
          />

          {/* Mobile Dark Navigation Drawer (< lg) */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetContent
              side="left"
              closeButtonClassName="text-white hover:text-white hover:bg-white/15 focus-visible:ring-white/30"
              className="h-dvh max-h-dvh w-[290px] max-w-[85vw] gap-0 overflow-hidden p-0 bg-[#0F172A] border-slate-800 text-white"
            >
              <SheetTitle className="sr-only">Menu Navigasi SIMESA SMK Penerbangan Dirgantara</SheetTitle>
              <Sidebar
                role={user.role}
                onToggle={() => setMobileOpen(false)}
                canAccessErapor={resolvedCanAccessErapor}
                moduleAccess={resolvedModuleAccess}
              />
            </SheetContent>
          </Sheet>

          {/* Centered Full-Width Enterprise Main Area */}
          <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 xl:px-10 py-6 flex flex-col justify-between gap-8">
            <div className="space-y-6">
              {waitingForRestrictedRoute ? (
                <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500">
                  <Loader2 className="h-6 w-6 animate-spin text-[#1e3a8a]" />
                  <p className="text-xs font-medium">
                    Memeriksa hak akses halaman...
                  </p>
                </div>
              ) : blockedByRouteGuard ? (
                <ModulePageShell
                  title="Akses Halaman Dibatasi"
                  eyebrow="Kontrol Akses Peran | SIMESA"
                  description="Halaman ini tidak termasuk dalam kewenangan peran akun Anda."
                  icon={ShieldAlert}
                  theme="obsidian"
                  sheetClassName="p-8 sm:p-12"
                >
                  <div className="max-w-md mx-auto text-center space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 border border-amber-200 text-amber-600">
                      <ShieldAlert className="h-6 w-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-base font-bold text-slate-900">
                        Tidak Memiliki Izin untuk Modul Ini
                      </h2>
                      <p className="text-xs leading-relaxed text-slate-600">
                        Akun Anda masuk sebagai <strong>{roleLabel}</strong> dan
                        tidak memiliki wewenang untuk membuka halaman{" "}
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                          {pathname}
                        </code>
                        . Hubungi Administrator apabila Anda memerlukan peran
                        tambahan.
                      </p>
                    </div>
                    <div className="pt-2 flex items-center justify-center">
                      <Link
                        href={homeHref}
                        className={buttonVariants({
                          variant: "outline",
                          size: "sm",
                          className: "gap-1.5",
                        })}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Kembali ke Beranda
                      </Link>
                    </div>
                  </div>
                </ModulePageShell>
              ) : (
                children
              )}
            </div>

            {/* Institutional SIMESA Footer */}
            <footer className="max-w-7xl mx-auto w-full pt-4 pb-2 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-center sm:text-left text-xs text-slate-500 gap-2">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2.5 gap-y-0.5">
                <span className="font-semibold text-slate-700">SIMESA</span>
                <span className="h-3 w-px bg-slate-200" aria-hidden="true" />
                <span>SMK Penerbangan Dirgantara</span>
                <span className="hidden md:inline-block h-3 w-px bg-slate-200" aria-hidden="true" />
                <span className="hidden md:inline">Sistem Informasi Manajemen Elektronik Sekolah dan Administrasi</span>
              </div>
              <span className="shrink-0">
                &copy; {new Date().getFullYear()} SIMESA. Hak Cipta Dilindungi.
              </span>
            </footer>
          </main>
        </div>
      </TooltipProvider>
    </ModuleAccessProvider>
  );
}
