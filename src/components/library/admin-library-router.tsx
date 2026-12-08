"use client";

import { Loader2 } from "lucide-react";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { LibraryManagementView } from "@/components/library/library-management-view";
import { LibraryCatalogView } from "@/components/library/library-catalog-view";
import { ROLE_CONFIGS } from "@/lib/rbac";

export function AdminLibraryRouter() {
  const { access, primaryRole, loading } = useModuleAccess();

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
        actorName={ROLE_CONFIGS[primaryRole]?.label || "Staf Perpustakaan"}
      />
    );
  }

  if (access.isExecutiveReadOnly) {
    return (
      <LibraryManagementView
        readOnly={true}
        actorName="Kepala Sekolah"
      />
    );
  }

  return <LibraryCatalogView portalLabel="Portal Staf Layanan" />;
}
