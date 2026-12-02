import { db } from "@/db";
import { user, userRoles } from "@/db/auth-schema";
import { classes, teachers } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getUserFullRoles } from "@/lib/rbac-server";
import { parseRoleMetadata } from "@/lib/rbac";
import {
  computeEraporAccessFromRoles,
  type EraporAccessInfo,
} from "@/lib/erapor-utils";

/**
 * Resolves the authoritative E-Rapor RBAC scope for a logged-in user directly from DB.
 * Checks primary role, additional roles (user_roles), metadata.kelas on WALI_KELAS,
 * and homeroom assignment in `classes.waliKelas`.
 */
export async function resolveEraporAccessForUser(
  userId: string
): Promise<EraporAccessInfo> {
  const [{ allRoles }, [userRow], [teacherRow], waliRoleRows, allClasses] =
    await Promise.all([
      getUserFullRoles(userId),
      db
        .select({ name: user.name })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1),
      db
        .select({ namaLengkap: teachers.namaLengkap })
        .from(teachers)
        .where(eq(teachers.userId, userId))
        .limit(1),
      db
        .select({ metadata: userRoles.metadata })
        .from(userRoles)
        .where(
          and(eq(userRoles.userId, userId), eq(userRoles.role, "WALI_KELAS"))
        )
        .all(),
      db
        .select({ namaKelas: classes.namaKelas, waliKelas: classes.waliKelas })
        .from(classes)
        .all(),
    ]);

  const validClassNames = new Set(allClasses.map((c) => c.namaKelas));
  const homeroomSet = new Set<string>();

  // 1. Kelas dari metadata peran tambahan WALI_KELAS
  for (const row of waliRoleRows) {
    const kelasMeta = parseRoleMetadata(row.metadata).kelas?.trim();
    if (kelasMeta && validClassNames.has(kelasMeta)) {
      homeroomSet.add(kelasMeta);
    }
  }

  // 2. Kelas di mana guru tercatat sebagai waliKelas pada tabel `classes`
  const candidateNames = new Set(
    [teacherRow?.namaLengkap, userRow?.name]
      .map((n) => n?.trim().toLowerCase())
      .filter((n): n is string => Boolean(n))
  );

  if (candidateNames.size > 0) {
    for (const cls of allClasses) {
      const assignedWali = cls.waliKelas?.trim().toLowerCase();
      if (assignedWali && candidateNames.has(assignedWali)) {
        homeroomSet.add(cls.namaKelas);
      }
    }
  }

  return computeEraporAccessFromRoles(allRoles, Array.from(homeroomSet));
}
