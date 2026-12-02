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
  const [{ primaryRole, additionalRoles, allRoles }, eraporAccess] =
    await Promise.all([
      getUserFullRoles(userId),
      resolveEraporAccessForUser(userId),
    ]);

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
    allRoles,
    rolesInfo,
    eraporAccess,
    moduleAccess,
  });
}

