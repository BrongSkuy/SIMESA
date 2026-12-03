"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ChevronDown, LayoutDashboard, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/lib/mock-data";
import {
  getPortalForRole,
  ROLE_CONFIGS,
  computeModuleAccess,
  type AppRole,
  type ModuleAccessFlags,
} from "@/lib/rbac";
import {
  ADMIN_DROPDOWN_GROUPS,
  GURU_DROPDOWN_GROUPS,
  SISWA_DROPDOWN_GROUPS,
  filterNavGroupsForAccess,
} from "@/components/layout/topbar";

interface SidebarProps {
  role: UserRole;
  collapsed?: boolean;
  onToggle: () => void;
  canAccessErapor?: boolean;
  moduleAccess?: ModuleAccessFlags;
}

export function Sidebar({
  role,
  onToggle,
  canAccessErapor,
  moduleAccess,
}: SidebarProps) {
  const pathname = usePathname();
  const currentPortal = getPortalForRole(role);
  const homeHref = currentPortal;
  const roleConfig = ROLE_CONFIGS[role as AppRole];

  const primaryAppRole = String(role || "SISWA").toUpperCase() as AppRole;
  const resolvedCanAccessErapor =
    canAccessErapor ??
    ["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH", "WALI_KELAS"].includes(
      primaryAppRole
    );
  const resolvedModuleAccess =
    moduleAccess ??
    computeModuleAccess([primaryAppRole], resolvedCanAccessErapor);
  const visibleAdminGroups = filterNavGroupsForAccess(ADMIN_DROPDOWN_GROUPS, {
    moduleAccess: resolvedModuleAccess,
  });
  const visibleGuruGroups = filterNavGroupsForAccess(GURU_DROPDOWN_GROUPS, {
    moduleAccess: resolvedModuleAccess,
  });

  const isPortalAdmin = currentPortal === "/admin";
  const isPortalGuru = currentPortal === "/guru";
  const activeGroups = isPortalAdmin
    ? visibleAdminGroups
    : isPortalGuru
      ? visibleGuruGroups
      : SISWA_DROPDOWN_GROUPS;

  const isRouteActive = (href: string) => {
    if (href === homeHref) return pathname === homeHref;
    return pathname === href || pathname.startsWith(href + "/");
  };

  // Simpan status buka/tutup per grup; default membuka grup halaman aktif (atau grup pertama bila di Beranda)
  const [toggledGroups, setToggledGroups] = useState<Record<string, boolean>>({});

  const isGroupOpen = (groupLabel: string, hasActiveItem: boolean, index: number) => {
    if (groupLabel in toggledGroups) {
      return toggledGroups[groupLabel];
    }
    if (hasActiveItem) return true;
    const anyGroupActive = activeGroups.some((g) =>
      g.items.some((item) => isRouteActive(item.href))
    );
    return !anyGroupActive && index === 0;
  };

  const toggleGroup = (groupLabel: string, currentlyOpen: boolean) => {
    setToggledGroups((prev) => ({
      ...prev,
      [groupLabel]: !currentlyOpen,
    }));
  };

  const activeLinkClass = "bg-white/14 text-white font-semibold shadow-2xs";
  const inactiveLinkClass =
    "text-slate-300 hover:bg-white/[0.08] hover:text-white font-medium";

  const showLeaderboardLink =
    (isPortalGuru && resolvedModuleAccess.canViewLeaderboard) ||
    (!isPortalAdmin && !isPortalGuru);
  const leaderboardHref = isPortalGuru ? "/guru/leaderboard" : "/siswa/leaderboard";

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0F172A] text-white">
      {/* Header Brand (pr-12 agar tidak bertabrakan dengan tombol tutup Sheet) */}
      <div className="flex items-center gap-3 border-b border-slate-800 px-4 pr-12 h-16 shrink-0">
        <div className="relative h-8 w-8 shrink-0 rounded-lg bg-white/[0.06] border border-white/10 p-1">
          <Image
            src="/logo.png?v=2"
            alt="Logo SMK Penerbangan Dirgantara"
            fill
            sizes="32px"
            unoptimized
            className="object-contain"
          />
        </div>
        <div className="min-w-0">
          <span className="text-sm font-bold tracking-tight text-white block leading-tight">
            SIMESA
          </span>
          <p className="text-[11px] text-slate-400 truncate mt-0.5">
            {roleConfig ? roleConfig.label : "Portal Pengguna"}
          </p>
        </div>
      </div>

      {/* Scrollable Navigation Links dengan Accordion Dropdown seragam Desktop */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-3 pb-8">
        <nav className="px-3 space-y-1.5" aria-label="Navigasi utama mobile">
          {/* Beranda */}
          <Link
            href={homeHref}
            onClick={onToggle}
            className={cn(
              "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs transition-colors",
              pathname === homeHref ? activeLinkClass : inactiveLinkClass
            )}
          >
            <LayoutDashboard
              className={cn(
                "w-4 h-4 shrink-0",
                pathname === homeHref ? "text-amber-300" : "text-slate-400"
              )}
            />
            <span>Beranda</span>
          </Link>

          {/* Grup Dropdown / Accordion (Mirror Topbar Desktop) */}
          {activeGroups.map((group, idx) => {
            const GroupIcon = group.icon;
            const hasActiveItem = group.items.some((item) =>
              isRouteActive(item.href)
            );
            const open = isGroupOpen(group.label, hasActiveItem, idx);

            return (
              <div
                key={group.label}
                className="rounded-xl border border-white/[0.06] bg-white/[0.02] overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggleGroup(group.label, open)}
                  className={cn(
                    "w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer",
                    hasActiveItem
                      ? "bg-white/[0.09] text-white"
                      : "text-slate-200 hover:bg-white/[0.07] hover:text-white"
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <GroupIcon
                      className={cn(
                        "w-4 h-4 shrink-0",
                        hasActiveItem ? "text-amber-300" : "text-slate-400"
                      )}
                    />
                    <span className="truncate">{group.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {hasActiveItem && !open && (
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-amber-300"
                      />
                    )}
                    <ChevronDown
                      className={cn(
                        "w-3.5 h-3.5 text-slate-400 transition-transform duration-200",
                        open && "rotate-180 text-white"
                      )}
                    />
                  </span>
                </button>

                {open && (
                  <div className="px-2 pb-2 pt-1 space-y-0.5 border-t border-white/[0.06] bg-[#0B1222]/60">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isRouteActive(item.href);

                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onToggle}
                          className={cn(
                            "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors",
                            item.dividerBefore &&
                              "mt-1.5 pt-2 border-t border-white/[0.06] rounded-t-none",
                            active ? activeLinkClass : inactiveLinkClass
                          )}
                        >
                          <Icon
                            className={cn(
                              "w-3.5 h-3.5 shrink-0",
                              active ? "text-amber-300" : "text-slate-400"
                            )}
                          />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Leaderboard (khusus Portal Guru & Siswa seperti Topbar Desktop) */}
          {showLeaderboardLink && (
            <Link
              href={leaderboardHref}
              onClick={onToggle}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs transition-colors",
                pathname === leaderboardHref ? activeLinkClass : inactiveLinkClass
              )}
            >
              <Trophy
                className={cn(
                  "w-4 h-4 shrink-0",
                  pathname === leaderboardHref ? "text-amber-300" : "text-slate-400"
                )}
              />
              <span>Leaderboard</span>
            </Link>
          )}
        </nav>
      </div>
    </div>
  );
}
