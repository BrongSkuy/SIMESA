"use client";

import Link from "next/link";
import { Loader2, ShieldAlert, ArrowLeft } from "lucide-react";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { LmsTeacherView } from "@/components/lms/lms-teacher-view";

export function AdminLmsRouter() {
  const { access, loading } = useModuleAccess();

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-[#1e3a8a]" />
        <p className="text-xs font-medium">Memuat modul LMS...</p>
      </div>
    );
  }

  if (access.isAdmin) {
    return <LmsTeacherView portalMode="admin" forceReadOnly={false} />;
  }

  if (access.isExecutiveReadOnly) {
    return <LmsTeacherView portalMode="admin" forceReadOnly={true} />;
  }

  return (
    <ModulePageShell
      title="Akses Modul Dibatasi"
      description="Halaman supervisi LMS dan Tugas khusus untuk Administrator, Superadmin, serta Kepala Sekolah."
      icon={ShieldAlert}
      theme="navy"
      backdropSrc="/school-building.jpg"
    >
      <div className="p-8 sm:p-12 flex flex-col items-center justify-center text-center gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 border border-rose-200 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <div className="space-y-1 max-w-md">
          <h2 className="text-base font-bold text-slate-900">
            Anda Tidak Memiliki Akses ke Supervisi LMS
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Peran Anda saat ini tidak mencakup pengelolaan atau supervisi
            pembelajaran daring. Silakan kembali ke beranda portal utama Anda.
          </p>
        </div>
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a8a] hover:bg-[#172554] px-4 py-2 text-xs font-semibold text-white transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Beranda
        </Link>
      </div>
    </ModulePageShell>
  );
}
