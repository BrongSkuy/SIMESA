"use client";

import { Loader2 } from "lucide-react";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { LibraryManagementView } from "@/components/library/library-management-view";
import { LibraryCatalogView } from "@/components/library/library-catalog-view";
import { authClient } from "@/lib/auth-client";
import { ROLE_CONFIGS } from "@/lib/rbac";

export function AdminLibraryRouter() {
  const { access, primaryRole, loading } = useModuleAccess();
  const { data: session } = authClient.useSession();
  const resolvedActorName =
    session?.user?.name || ROLE_CONFIGS[primaryRole]?.label || "Staf Perpustakaan";

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
        <p className="text-xs font-medium">Memuat modul perpustakaan...</p>
      </div>
    );
  }

  if (access.canManageLibrary) {
    return (
      <LibraryManagementView
        readOnly={false}
        actorName={resolvedActorName}
      />
    );
  }

  if (access.isExecutiveReadOnly) {
    return (
      <LibraryManagementView
        readOnly={true}
        actorName={session?.user?.name || "Kepala Sekolah"}
      />
    );
  }

  return <LibraryCatalogView portalLabel="Portal Staf Layanan" />;
}
