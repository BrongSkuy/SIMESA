"use client";

import { GraduationCap, ShieldCheck, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_CONFIGS, getRoleBadgeClass, type AppRole } from "@/lib/rbac";
import type { RoleAssignmentDetail } from "@/components/layout/module-access-context";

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
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold backdrop-blur-xs",
            getRoleBadgeClass(primaryRole, "dark")
          )}
        >
          <PrimaryIcon className="h-3 w-3 opacity-90 shrink-0" />
          <span>{primaryLabel}</span>
          {primarySuffix && (
            <>
              <span
                className="h-3 w-px bg-current opacity-30 mx-0.5"
                aria-hidden="true"
              />
              <span className="opacity-85 font-medium">{primarySuffix}</span>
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
                getRoleBadgeClass(extraRole, "dark")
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
          className={cn(
            "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border",
            getRoleBadgeClass(primaryRole, "light")
          )}
        >
          <PrimaryIcon className="h-3.5 w-3.5 shrink-0 opacity-90" />
          <span>{primaryLabel}</span>
          {primarySuffix && (
            <>
              <span
                className="h-3 w-px bg-current opacity-30 mx-0.5"
                aria-hidden="true"
              />
              <span className="opacity-80 font-medium">{primarySuffix}</span>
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
                getRoleBadgeClass(extraRole, "light")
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
