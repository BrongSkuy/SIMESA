"use client";

import { useEffect, useState } from "react";
import { ClipboardList, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  EVALUATION_ASPECTS,
  type EvaluationAspect,
  type EvaluationQuestionItem,
} from "@/lib/evaluations";

interface EvaluationQuestionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingQuestion?: EvaluationQuestionItem | null;
  suggestedNextOrder: number;
  onSaved: () => void;
}

export function EvaluationQuestionDialog({
  open,
  onOpenChange,
  editingQuestion,
  suggestedNextOrder,
  onSaved,
}: EvaluationQuestionDialogProps) {
  const [urutan, setUrutan] = useState(1);
  const [aspek, setAspek] = useState<EvaluationAspect>("Penguasaan Materi");
  const [pertanyaan, setPertanyaan] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingQuestion) {
      setUrutan(editingQuestion.urutan);
      setAspek(editingQuestion.aspek);
      setPertanyaan(editingQuestion.pertanyaan);
      setIsActive(editingQuestion.isActive);
    } else {
      setUrutan(suggestedNextOrder);
      setAspek("Penguasaan Materi");
      setPertanyaan("");
      setIsActive(true);
    }
  }, [open, editingQuestion, suggestedNextOrder]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pertanyaan.trim().length < 10) {
      toast.error("Teks pertanyaan minimal 10 karakter");
      return;
    }

    setSaving(true);
    try {
      const url = editingQuestion
        ? `/api/evaluations/questions/${editingQuestion.id}`
        : "/api/evaluations/questions";
      const method = editingQuestion ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          urutan: Number(urutan) || 1,
          aspek,
          pertanyaan: pertanyaan.trim(),
          isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan pertanyaan evaluasi");
      }

      toast.success(
        editingQuestion
          ? "Pertanyaan kuesioner berhasil diperbarui"
          : "Pertanyaan kuesioner baru berhasil ditambahkan"
      );
      onOpenChange(false);
      onSaved();
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : "Gagal menyimpan pertanyaan evaluasi";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ClipboardList className="w-4 h-4 text-indigo-600" />
            {editingQuestion
              ? "Ubah Pertanyaan Kuesioner"
              : "Tambah Pertanyaan Kuesioner"}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Pertanyaan yang berstatus aktif akan otomatis tampil pada formulir
            evaluasi siswa dengan skala penilaian 1 sampai 5.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label
                htmlFor="eval-q-order"
                className="text-xs font-semibold"
              >
                Nomor Urutan
              </Label>
              <Input
                id="eval-q-order"
                type="number"
                min={1}
                max={200}
                value={urutan}
                onChange={(e) => setUrutan(Number(e.target.value) || 1)}
                required
                className="rounded-xl font-mono text-xs"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold">Aspek Pengajaran</Label>
              <Select
                value={aspek}
                onValueChange={(v) => {
                  if (v) setAspek(v as EvaluationAspect);
                }}
              >
                <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs cursor-pointer">
                  <SelectValue placeholder="Pilih aspek" />
                </SelectTrigger>
                <SelectContent>
                  {EVALUATION_ASPECTS.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="eval-q-text" className="text-xs font-semibold">
                Pernyataan Evaluasi
              </Label>
              <span className="text-[11px] font-mono text-slate-400">
                {pertanyaan.trim().length} dari 400
              </span>
            </div>
            <Textarea
              id="eval-q-text"
              value={pertanyaan}
              onChange={(e) => setPertanyaan(e.target.value)}
              rows={4}
              maxLength={400}
              required
              placeholder="Contoh: Guru menjelaskan materi pelajaran dengan runtut dan mudah dipahami oleh siswa."
              className="rounded-xl text-xs sm:text-sm resize-none"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 cursor-pointer">
            <Checkbox
              checked={isActive}
              onCheckedChange={(checked) => setIsActive(Boolean(checked))}
              className="mt-0.5"
            />
            <div className="space-y-0.5">
              <span className="text-xs font-semibold text-slate-900 block">
                Tampilkan pertanyaan pada kuesioner siswa
              </span>
              <span className="text-[11px] text-slate-500 block">
                Nonaktifkan jika pertanyaan tidak ingin muncul lagi pada
                pengisian berikutnya tanpa menghapus riwayat laporan lama.
              </span>
            </div>
          </label>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => onOpenChange(false)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5 mr-1.5" />
              )}
              {editingQuestion ? "Simpan Perubahan" : "Tambah Pertanyaan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
