import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getUserFullRoles } from "@/lib/rbac-server";
import { resolveEraporAccessForUser } from "@/lib/erapor-auth";
import {
  computeModuleAccess,
  ROLE_CONFIGS,
  ROLE_PERMISSIONS,
} from "@/lib/rbac";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id;
  const [
    { primaryRole, additionalRoles, additionalRoleDetails, allRoles },
    eraporAccess,
  ] = await Promise.all([
    getUserFullRoles(userId),
    resolveEraporAccessForUser(userId),
  ]);

  const homeroomClasses =
    eraporAccess.scope === "homeroom" ? eraporAccess.allowedClasses : [];

  // Enrich WALI_KELAS detail by merging metadata kelas + actual classes.waliKelas
  const enrichedAdditionalRoleDetails = additionalRoleDetails.map((detail) => {
    if (detail.role === "WALI_KELAS") {
      const fromMeta = (detail.kelas || "")
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);
      const merged = Array.from(new Set([...homeroomClasses, ...fromMeta]));
      if (merged.length > 0) {
        return { ...detail, kelas: merged.join(", ") };
      }
    }
    return detail;
  });

  const rolesInfo = allRoles.map((role) => ({
    role,
    config: ROLE_CONFIGS[role],
    permissions: ROLE_PERMISSIONS[role] || [],
  }));

  const moduleAccess = computeModuleAccess(
    allRoles,
    eraporAccess.canAccessManagement
  );

  return NextResponse.json({
    primaryRole,
    additionalRoles,
    additionalRoleDetails: enrichedAdditionalRoleDetails,
    homeroomClasses,
    allRoles,
    rolesInfo,
    eraporAccess,
    moduleAccess,
  });
}

