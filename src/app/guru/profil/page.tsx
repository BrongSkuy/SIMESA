"use client";

import { useState, useRef } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  KeyRound,
  Loader2,
  Eye,
  EyeOff,
  Camera,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { ModulePageShell } from "@/components/shared/module-page-shell";
import { useModuleAccess } from "@/components/layout/module-access-context";
import { RoleBadgesStrip } from "@/components/shared/role-badges-strip";
import { ROLE_CONFIGS, type AppRole } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { AvatarCropModal } from "@/components/shared/avatar-crop-modal";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB source image before crop

function getInitials(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "GR"
  );
}

function calculateStrength(pass: string): {
  score: number;
  label: string;
  color: string;
} {
  if (!pass) return { score: 0, label: "", color: "" };
  let score = 0;
  if (pass.length >= 6) score += 1;
  if (pass.length >= 8) score += 1;
  if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1;
  if (/[0-9]/.test(pass)) score += 1;
  if (/[^A-Za-z0-9]/.test(pass)) score += 1;

  if (score <= 2) {
    return { score: 1, label: "Lemah", color: "bg-rose-500 text-rose-600" };
  }
  if (score <= 3) {
    return { score: 2, label: "Sedang", color: "bg-amber-500 text-amber-600" };
  }
  return { score: 3, label: "Kuat", color: "bg-emerald-500 text-emerald-600" };
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes("invalid password") ||
    lower.includes("incorrect password") ||
    lower.includes("current password")
  ) {
    return "Kata sandi saat ini tidak sesuai.";
  }
  if (lower.includes("too short") || lower.includes("at least")) {
    return "Kata sandi baru minimal 4 karakter.";
  }
  return message;
}

export default function ProfilGuruPage() {
  const router = useRouter();
  const { data: session, refetch } = authClient.useSession();
  const {
    primaryRole: ctxPrimaryRole,
    additionalRoles,
    additionalRoleDetails,
    homeroomClasses,
  } = useModuleAccess();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Use null/undefined sentinels so clearing input never snaps back to session value
  const [editedName, setEditedName] = useState<string | null>(null);
  const [editedPhoto, setEditedPhoto] = useState<string | null | undefined>(
    undefined
  );
  const [savingName, setSavingName] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [removePhotoOpen, setRemovePhotoOpen] = useState(false);

  // Avatar Crop Modal state
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [selectedImageSrc, setSelectedImageSrc] = useState<string | null>(null);

  // Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const sessionName = session?.user?.name || "";
  const sessionPhoto = session?.user?.image || null;
  const displayName = editedName ?? sessionName;
  const photoPreview =
    editedPhoto !== undefined ? editedPhoto : sessionPhoto;

  // Handle Photo Selection -> Buka Interactive Crop Modal
  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("File yang dipilih harus berupa gambar.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("Ukuran gambar maksimal 5 MB.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      setSelectedImageSrc(event.target?.result as string);
      setCropModalOpen(true);
    };
    reader.readAsDataURL(file);

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Simpan hasil potongan foto profil ke server
  const handleApplyCroppedPhoto = async (croppedDataUrl: string) => {
    setUploadingPhoto(true);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: croppedDataUrl }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Gagal memperbarui foto profil");
      }

      setEditedPhoto(croppedDataUrl);
      await refetch();
      router.refresh();
      toast.success("Foto profil berhasil diperbarui!");
      setCropModalOpen(false);
      setSelectedImageSrc(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal mengunggah foto";
      toast.error(msg);
    } finally {
      setUploadingPhoto(false);
    }
  };

  // Handle Remove Photo
  const handleRemovePhoto = async () => {
    setUploadingPhoto(true);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: null }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Gagal menghapus foto profil");
      }

      setEditedPhoto(null);
      await refetch();
      router.refresh();
      setRemovePhotoOpen(false);
      toast.success("Foto profil berhasil dihapus!");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal menghapus foto";
      toast.error(msg);
    } finally {
      setUploadingPhoto(false);
    }
  };

  // Handle Save Name
  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      toast.error("Nama lengkap tidak boleh kosong.");
      return;
    }

    setSavingName(true);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Gagal memperbarui nama");
      }

      setEditedName(trimmed);
      await refetch();
      router.refresh();
      toast.success("Nama profil berhasil disimpan!");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan nama";
      toast.error(msg);
    } finally {
      setSavingName(false);
    }
  };

  // Handle Password Change
  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentPassword) {
      toast.error("Masukkan kata sandi saat ini.");
      return;
    }

    if (newPassword.length < 4) {
      toast.error("Kata sandi baru minimal 4 karakter.");
      return;
    }

    if (newPassword === currentPassword) {
      toast.error(
        "Kata sandi baru tidak boleh sama dengan kata sandi saat ini."
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setSavingPassword(true);
    try {
      const { error } = await authClient.changePassword({
        newPassword,
        currentPassword,
        revokeOtherSessions: true,
      });

      if (error) {
        throw new Error(error.message || "Gagal mengubah kata sandi.");
      }

      toast.success("Kata sandi berhasil diperbarui!");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : "Terjadi kesalahan.";
      toast.error(translateAuthError(rawMsg));
    } finally {
      setSavingPassword(false);
    }
  };

  const username =
    ((session?.user as Record<string, unknown>)?.username as string) || "-";
  const appRole = (
    ((session?.user as Record<string, unknown>)?.appRole as string) ||
    ctxPrimaryRole ||
    "GURU"
  ).toUpperCase() as AppRole;
  const primaryRoleLabel = ROLE_CONFIGS[appRole]?.label || appRole;
  const effectiveExtraCount =
    additionalRoles.length +
    (appRole !== "WALI_KELAS" &&
    homeroomClasses.length > 0 &&
    !additionalRoles.includes("WALI_KELAS")
      ? 1
      : 0);

  const strength = calculateStrength(newPassword);
  const isNameUnchanged =
    !displayName.trim() || displayName.trim() === sessionName.trim();

  return (
    <ModulePageShell
      theme="obsidian"
      eyebrow="Akun Saya | Portal Guru"
      title="Profil & Keamanan Akun Guru"
      description="Kelola identitas, foto profil pengajar, dan perbarui kata sandi akun Anda."
      stats={[
        {
          label: "Peran Aktif",
          value: primaryRoleLabel,
          sublabel:
            effectiveExtraCount > 0
              ? `+${effectiveExtraCount} tugas tambahan`
              : "Peran utama",
        },
        { label: "Portal", value: "Dewan Guru", tone: "blue" },
        { label: "Status Akun", value: "Aktif", tone: "emerald" },
      ]}
      sheetClassName="p-5 sm:p-6"
    >
      <div className="grid gap-6 md:grid-cols-5">
        {/* Kolom Identitas & Foto */}
        <div className="md:col-span-2 md:border-r border-slate-200 md:pr-8 space-y-6">
          <div className="space-y-5">
            {/* Foto Profil & Info Identitas Bersatu */}
            <div className="flex items-center gap-3.5">
              <div className="relative group shrink-0">
                <div className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center shadow-xs">
                  {photoPreview ? (
                    <Image
                      src={photoPreview}
                      alt="Foto Profil"
                      fill
                      sizes="64px"
                      unoptimized
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-[#1e3a8a] text-white font-bold text-xl flex items-center justify-center">
                      {getInitials(displayName || sessionName || "Guru")}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingPhoto}
                  className="absolute -bottom-1 -right-1 p-1 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow border-2 border-white transition-all cursor-pointer"
                  title="Ubah Foto Profil"
                >
                  {uploadingPhoto ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Camera className="w-3 h-3" />
                  )}
                </button>
              </div>

              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-slate-900 truncate">
                  {displayName || sessionName || "Guru Pengajar"}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tenaga Pendidik · {primaryRoleLabel}
                </p>

                <div className="flex items-center gap-2 mt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs px-2.5 gap-1.5 border-slate-300"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingPhoto}
                  >
                    <Camera className="w-3 h-3 text-blue-600" />
                    {photoPreview ? "Ganti Foto" : "Unggah Foto"}
                  </Button>
                  {photoPreview && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 bg-rose-50/70 border-rose-200 text-rose-600 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-xs cursor-pointer"
                      onClick={() => setRemovePhotoOpen(true)}
                      disabled={uploadingPhoto}
                      title="Hapus Foto Profil"
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png, image/jpeg, image/jpg, image/webp"
              className="hidden"
              onChange={handlePhotoChange}
            />

            {/* AlertDialog Hapus Foto Profil */}
            <AlertDialog
              open={removePhotoOpen}
              onOpenChange={setRemovePhotoOpen}
            >
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Hapus Foto Profil?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Foto profil Anda akan dihapus dan kembali menggunakan inisial
                    nama. Anda dapat mengunggah foto baru kapan saja.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={uploadingPhoto}>
                    Batal
                  </AlertDialogCancel>
                  <AlertDialogAction
                    disabled={uploadingPhoto}
                    onClick={(e) => {
                      e.preventDefault();
                      handleRemovePhoto();
                    }}
                    className="bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    {uploadingPhoto ? "Menghapus..." : "Ya, Hapus Foto"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            {/* Modal Dialog Interaktif untuk Penyesuaian Foto Profil (Crop, Zoom, Geser) */}
            <AvatarCropModal
              open={cropModalOpen}
              imageSrc={selectedImageSrc}
              onClose={() => {
                setCropModalOpen(false);
                setSelectedImageSrc(null);
              }}
              onApply={handleApplyCroppedPhoto}
              isSaving={uploadingPhoto}
            />

            {/* Form Ubah Nama Lengkap */}
            <form
              onSubmit={handleSaveName}
              className="space-y-3 pt-4 border-t border-slate-100"
            >
              <div className="space-y-1.5">
                <Label
                  htmlFor="displayName"
                  className="text-xs font-semibold text-slate-700"
                >
                  Nama Lengkap &amp; Gelar
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="displayName"
                    value={displayName}
                    onChange={(e) => setEditedName(e.target.value)}
                    placeholder="Nama Lengkap Guru"
                    className="h-9 text-xs"
                    required
                  />
                  <Button
                    type="submit"
                    size="sm"
                    className="h-9 text-xs shrink-0"
                    disabled={savingName || isNameUnchanged}
                  >
                    {savingName ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      "Simpan"
                    )}
                  </Button>
                </div>
              </div>
            </form>

            {/* Detail Kredensial & Peran */}
            <div className="space-y-3 pt-3 border-t border-slate-100 text-xs">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  NIP atau Username Login
                </p>
                <p className="font-mono text-sm text-slate-800 mt-1 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-md w-fit">
                  {username}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                  Peran &amp; Tugas Aktif
                </p>
                <RoleBadgesStrip
                  primaryRole={appRole}
                  additionalRoles={additionalRoles}
                  additionalRoleDetails={additionalRoleDetails}
                  homeroomClasses={homeroomClasses}
                  variant="light"
                  showDescriptions
                />
              </div>
            </div>
          </div>

          <div className="border border-slate-200 bg-slate-50 p-3.5 rounded-md text-xs text-slate-500 leading-relaxed">
            Pastikan kata sandi Anda dirahasiakan untuk menjaga integritas data
            presensi dan penilaian siswa.
          </div>
        </div>

        {/* Kolom Update Password */}
        <div className="md:col-span-3 space-y-4">
          <div className="pb-3 border-b border-slate-200">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <KeyRound className="h-4 w-4 text-blue-600" /> Perbarui Kata Sandi
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ubah kata sandi bawaan (NIP) Anda secara berkala untuk menjaga
              keamanan akun
            </p>
          </div>

          <div className="pt-2">
            <div className="mb-5 border border-slate-200 bg-slate-50 p-3.5 rounded-md text-xs text-slate-600">
              <p className="font-semibold text-slate-800 mb-1 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-blue-600" /> Catatan
                Keamanan:
              </p>
              <ul className="list-disc pl-4 space-y-1 text-xs">
                <li>
                  Kata sandi terenkripsi secara kriptografis dan tidak dapat
                  ditampilkan dalam teks biasa.
                </li>
                <li>
                  Sandi bawaan awal akun adalah nomor NIP. Disarankan
                  menggantinya dengan sandi pribadi yang kuat.
                </li>
              </ul>
            </div>

            <form onSubmit={handlePasswordChange} className="space-y-4">
              {/* Kata Sandi Saat Ini */}
              <div className="space-y-1.5">
                <Label htmlFor="current" className="text-xs font-medium">
                  Kata Sandi Saat Ini
                </Label>
                <div className="relative">
                  <Input
                    id="current"
                    type={showCurrent ? "text" : "password"}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Masukkan sandi lama"
                    className="pr-10 h-9 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent(!showCurrent)}
                    aria-label={
                      showCurrent
                        ? "Sembunyikan kata sandi saat ini"
                        : "Tampilkan kata sandi saat ini"
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showCurrent ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Kata Sandi Baru */}
              <div className="space-y-1.5">
                <Label htmlFor="new" className="text-xs font-medium">
                  Kata Sandi Baru
                </Label>
                <div className="relative">
                  <Input
                    id="new"
                    type={showNew ? "text" : "password"}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 4 karakter"
                    className="pr-10 h-9 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew(!showNew)}
                    aria-label={
                      showNew
                        ? "Sembunyikan kata sandi baru"
                        : "Tampilkan kata sandi baru"
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showNew ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Password Strength Indicator */}
                {newPassword && (
                  <div className="pt-1.5 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">Kekuatan Sandi:</span>
                      <span
                        className={`font-semibold ${strength.color.split(" ")[1]}`}
                      >
                        {strength.label}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex gap-1">
                      <div
                        className={`h-full rounded-full transition-all ${
                          strength.score >= 1
                            ? strength.color.split(" ")[0]
                            : "bg-transparent"
                        }`}
                        style={{ width: "33%" }}
                      />
                      <div
                        className={`h-full rounded-full transition-all ${
                          strength.score >= 2
                            ? strength.color.split(" ")[0]
                            : "bg-transparent"
                        }`}
                        style={{ width: "33%" }}
                      />
                      <div
                        className={`h-full rounded-full transition-all ${
                          strength.score >= 3
                            ? strength.color.split(" ")[0]
                            : "bg-transparent"
                        }`}
                        style={{ width: "34%" }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Konfirmasi Kata Sandi Baru */}
              <div className="space-y-1.5">
                <Label htmlFor="confirm" className="text-xs font-medium">
                  Konfirmasi Kata Sandi Baru
                </Label>
                <div className="relative">
                  <Input
                    id="confirm"
                    type={showConfirm ? "text" : "password"}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi sandi baru"
                    className="pr-10 h-9 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm(!showConfirm)}
                    aria-label={
                      showConfirm
                        ? "Sembunyikan konfirmasi kata sandi"
                        : "Tampilkan konfirmasi kata sandi"
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showConfirm ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {confirmPassword && newPassword && (
                  <p
                    className={`text-[11px] flex items-center gap-1 ${
                      newPassword === confirmPassword
                        ? "text-emerald-600"
                        : "text-rose-600"
                    }`}
                  >
                    {newPassword === confirmPassword ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> Konfirmasi sandi
                        cocok
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3 h-3" /> Sandi belum cocok
                      </>
                    )}
                  </p>
                )}
              </div>

              <Button type="submit" className="w-full" disabled={savingPassword}>
                {savingPassword ? (
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                ) : null}
                Simpan Kata Sandi Baru
              </Button>
            </form>
          </div>
        </div>
      </div>
    </ModulePageShell>
  );
}
