"use client";

import { GraduationCap, ShieldCheck, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_CONFIGS, type AppRole } from "@/lib/rbac";
import type { RoleAssignmentDetail } from "@/components/layout/module-access-context";

const LIGHT_EXTRA_BADGE: Partial<Record<AppRole, string>> = {
  WALI_KELAS: "bg-cyan-50 text-cyan-800 border-cyan-200",
  GURU_BK: "bg-pink-50 text-pink-800 border-pink-200",
  GURU_PIKET: "bg-emerald-50 text-emerald-800 border-emerald-200",
  PEMBINA_EKSKUL: "bg-orange-50 text-orange-800 border-orange-200",
};

const DARK_EXTRA_BADGE: Partial<Record<AppRole, string>> = {
  WALI_KELAS: "bg-cyan-400/15 text-cyan-200 border-cyan-400/25",
  GURU_BK: "bg-pink-400/15 text-pink-200 border-pink-400/25",
  GURU_PIKET: "bg-emerald-400/15 text-emerald-200 border-emerald-400/25",
  PEMBINA_EKSKUL: "bg-orange-400/15 text-orange-200 border-orange-400/25",
};

interface RoleBadgesStripProps {
  primaryRole: AppRole;
  additionalRoles: AppRole[];
  additionalRoleDetails?: RoleAssignmentDetail[];
  homeroomClasses?: string[];
  teachingSubjects?: string[];
  variant?: "light" | "dark";
  showDescriptions?: boolean;
  className?: string;
}

export function formatRoleAssignmentSuffix(
  role: AppRole,
  detail?: RoleAssignmentDetail,
  homeroomClasses: string[] = [],
  teachingSubjects: string[] = []
): string | null {
  if (role === "WALI_KELAS") {
    const fromDetail = (detail?.kelas || "")
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    const merged = Array.from(
      new Set([
        ...homeroomClasses.map((k) => k.trim()).filter(Boolean),
        ...fromDetail,
      ])
    );
    return merged.length > 0 ? `Kelas ${merged.join(", ")}` : null;
  }
  if (role === "PEMBINA_EKSKUL") {
    return detail?.ekskul?.trim() || null;
  }
  if (role === "GURU") {
    const uniqueSubjects = Array.from(
      new Set(
        teachingSubjects
          .map((s) => s.trim())
          .filter((s) => Boolean(s) && s !== "Semua Mapel (Admin)")
      )
    );
    if (uniqueSubjects.length === 0) return null;
    if (uniqueSubjects.length <= 2) return uniqueSubjects.join(", ");
    return `${uniqueSubjects.length} Mapel`;
  }
  return null;
}

/**
 * Menampilkan status peran utama & seluruh peran tambahan beserta detail penugasan
 * secara konsisten pada halaman Profil (variant="light") maupun Beranda (variant="dark").
 */
export function RoleBadgesStrip({
  primaryRole,
  additionalRoles,
  additionalRoleDetails = [],
  homeroomClasses = [],
  teachingSubjects = [],
  variant = "light",
  showDescriptions = false,
  className,
}: RoleBadgesStripProps) {
  const detailMap = new Map<AppRole, RoleAssignmentDetail>();
  for (const d of additionalRoleDetails) {
    detailMap.set(d.role, d);
  }

  // Merge homeroomClasses-based WALI_KELAS if teacher is assigned in classes.waliKelas
  const mergedExtras: AppRole[] = [...additionalRoles];
  if (
    primaryRole !== "WALI_KELAS" &&
    homeroomClasses.length > 0 &&
    !mergedExtras.includes("WALI_KELAS")
  ) {
    mergedExtras.unshift("WALI_KELAS");
  }

  const primaryCfg = ROLE_CONFIGS[primaryRole];
  const primaryLabel = primaryCfg?.label || primaryRole;
  const primarySuffix = formatRoleAssignmentSuffix(
    primaryRole,
    undefined,
    homeroomClasses,
    teachingSubjects
  );
  const cleanTeachingSubjects = Array.from(
    new Set(
      teachingSubjects
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && s !== "Semua Mapel (Admin)")
    )
  );
  const primaryTitle =
    primaryRole === "GURU" && cleanTeachingSubjects.length > 0
      ? `Guru Mapel: ${cleanTeachingSubjects.join(", ")}`
      : undefined;
  const isAdminPrimary =
    primaryRole === "SUPERADMIN" ||
    primaryRole === "ADMIN" ||
    primaryRole === "KEPALA_SEKOLAH" ||
    primaryRole === "STAF_PERPUS" ||
    primaryRole === "STAF_SARPRAS";

  const PrimaryIcon = isAdminPrimary ? ShieldCheck : GraduationCap;

  if (variant === "dark") {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-start gap-1.5",
          className
        )}
      >
        <span
          title={primaryTitle}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.10] border border-white/20 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs"
        >
          <PrimaryIcon className="h-3 w-3 text-blue-300 shrink-0" />
          <span>{primaryLabel}</span>
          {primarySuffix && (
            <>
              <span className="h-3 w-px bg-white/25 mx-0.5" aria-hidden="true" />
              <span className="text-blue-200/90 font-medium">
                {primarySuffix}
              </span>
            </>
          )}
        </span>

        {mergedExtras.map((extraRole) => {
          const cfg = ROLE_CONFIGS[extraRole];
          const suffix = formatRoleAssignmentSuffix(
            extraRole,
            detailMap.get(extraRole),
            homeroomClasses
          );
          return (
            <span
              key={extraRole}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold backdrop-blur-xs",
                DARK_EXTRA_BADGE[extraRole] ||
                  "bg-white/[0.08] text-slate-200 border-white/15"
              )}
            >
              <span>+{cfg?.label || extraRole}</span>
              {suffix && (
                <>
                  <span className="h-3 w-px bg-current opacity-25 mx-0.5" aria-hidden="true" />
                  <span className="opacity-85 font-medium">{suffix}</span>
                </>
              )}
            </span>
          );
        })}
      </div>
    );
  }

  return (
    <div className={cn("space-y-2.5", className)}>
      <div className="flex flex-wrap items-center justify-start gap-1.5">
        <span
          title={primaryTitle}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-50 text-[#1e3a8a] border border-blue-200"
        >
          <PrimaryIcon className="h-3.5 w-3.5 shrink-0" />
          <span>{primaryLabel}</span>
          {primarySuffix && (
            <>
              <span className="h-3 w-px bg-blue-300/80 mx-0.5" aria-hidden="true" />
              <span className="text-blue-700/80 font-medium">
                {primarySuffix}
              </span>
            </>
          )}
        </span>

        {mergedExtras.map((extraRole) => {
          const cfg = ROLE_CONFIGS[extraRole];
          const suffix = formatRoleAssignmentSuffix(
            extraRole,
            detailMap.get(extraRole),
            homeroomClasses
          );
          return (
            <span
              key={extraRole}
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border",
                LIGHT_EXTRA_BADGE[extraRole] ||
                  "bg-slate-100 text-slate-700 border-slate-200"
              )}
            >
              <span>+{cfg?.label || extraRole}</span>
              {suffix && (
                <>
                  <span className="h-3 w-px bg-current opacity-25 mx-0.5" aria-hidden="true" />
                  <span className="opacity-80 font-medium">{suffix}</span>
                </>
              )}
            </span>
          );
        })}
      </div>

      {showDescriptions && (
        <div className="space-y-1.5 pt-1">
          {primaryCfg?.description && (
            <p className="text-[11px] text-slate-500 leading-relaxed">
              <span className="font-semibold text-slate-700">
                {primaryLabel}:
              </span>{" "}
              {primaryCfg.description}
            </p>
          )}
          {mergedExtras.map((extraRole) => {
            const cfg = ROLE_CONFIGS[extraRole];
            if (!cfg?.description) return null;
            const suffix = formatRoleAssignmentSuffix(
              extraRole,
              detailMap.get(extraRole),
              homeroomClasses
            );
            return (
              <p
                key={`desc-${extraRole}`}
                className="text-[11px] text-slate-500 leading-relaxed flex items-start gap-1.5"
              >
                <Sparkles className="h-3 w-3 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  <span className="font-semibold text-slate-700">
                    {cfg.label}
                    {suffix ? ` (${suffix})` : ""}:
                  </span>{" "}
                  {cfg.description}
                </span>
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}
