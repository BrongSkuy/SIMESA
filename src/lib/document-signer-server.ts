import { db } from "@/db";
import { user, userRoles } from "@/db/auth-schema";
import {
  resolveDocumentCreatorRole,
  type DocumentContext,
} from "@/lib/document-signer";
import type { AppRole } from "@/lib/rbac";

export interface UserRoleLookupEntry {
  primaryRole: string;
  allRoles: string[];
}

/**
 * Membangun peta lookup nama pengguna (lowercase) -> daftar role dari database,
 * dipakai sebagai fallback untuk dokumen lama yang belum menyimpan kolom role penerbit.
 */
export async function buildUserRoleLookupMap(): Promise<
  Map<string, UserRoleLookupEntry>
> {
  const [usersRows, extraRolesRows] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        appRole: user.appRole,
      })
      .from(user)
      .all(),
    db
      .select({
        userId: userRoles.userId,
        role: userRoles.role,
      })
      .from(userRoles)
      .all(),
  ]);

  const extraByUserId = new Map<string, string[]>();
  for (const r of extraRolesRows) {
    let list = extraByUserId.get(r.userId);
    if (!list) {
      list = [];
      extraByUserId.set(r.userId, list);
    }
    list.push(r.role);
  }

  const map = new Map<string, UserRoleLookupEntry>();
  for (const u of usersRows) {
    const key = u.name.trim().toLowerCase();
    if (!key) continue;
    const primary = u.appRole || "GURU";
    const extras = extraByUserId.get(u.id) || [];
    map.set(key, {
      primaryRole: primary,
      allRoles: [primary, ...extras],
    });
  }

  return map;
}

/**
 * Menentukan role penerbit dari kolom tersimpan, atau fallback via lookup nama user.
 */
export function resolveStoredOrInferredRole(
  storedRole: string | null | undefined,
  creatorName: string | null | undefined,
  lookup: Map<string, UserRoleLookupEntry>,
  context: DocumentContext
): AppRole | null {
  if (storedRole && storedRole.trim()) {
    return resolveDocumentCreatorRole(storedRole.trim(), [], context);
  }
  const raw = creatorName?.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  // 1. Cek kecocokan langsung nama akun di tabel user
  const direct = lookup.get(lower);
  if (direct) {
    return resolveDocumentCreatorRole(direct.primaryRole, direct.allRoles, context);
  }

  // 2. Cek petunjuk peran dalam tanda kurung pada arsip lama (mis. "Ahmad Fauzi, S.Pd. (Guru Piket)")
  if (/\(guru piket\)/i.test(raw)) return "GURU_PIKET";
  if (/\(guru bk|bimbingan konseling\)/i.test(raw)) return "GURU_BK";
  if (/\(wali kelas\)/i.test(raw)) return "WALI_KELAS";
  if (/\(kepala sekolah\)/i.test(raw)) return "KEPALA_SEKOLAH";
  if (/\(admin|administrator\)/i.test(raw)) return "ADMIN";

  // 3. Coba cocokkan nama dasar setelah menghapus akhiran "(...)"
  const baseName = lower.replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (baseName && baseName !== lower) {
    const byBase = lookup.get(baseName);
    if (byBase) {
      return resolveDocumentCreatorRole(byBase.primaryRole, byBase.allRoles, context);
    }
  }

  return null;
}
