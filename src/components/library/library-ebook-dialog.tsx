"use client";

import { ExternalLink, FileText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { validateEbookUrl, type LibraryBookDTO } from "@/lib/library";

interface LibraryEbookDialogProps {
  book: LibraryBookDTO | null;
  onOpenChange: (open: boolean) => void;
}

export function LibraryEbookDialog({
  book,
  onOpenChange,
}: LibraryEbookDialogProps) {
  const checked = validateEbookUrl(book?.ebookUrl);
  const safeUrl = checked.valid ? checked.normalized : null;
  const isInternalPdf = Boolean(safeUrl && safeUrl.startsWith("/api/library/files/"));
  const isDirectPdf = Boolean(
    isInternalPdf || (safeUrl && /\.pdf(\?|#|$)/i.test(safeUrl))
  );

  return (
    <Dialog open={Boolean(book)} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileText className="h-4 w-4 text-emerald-700 shrink-0" />
            <span className="truncate">{book?.judul || "Baca E-Book"}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {book?.penulis}
            {book?.kodeBuku ? ` · ${book.kodeBuku}` : ""}
          </DialogDescription>
        </DialogHeader>

        {safeUrl ? (
          isDirectPdf ? (
            <div className="space-y-2">
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 h-[65vh]">
                <iframe
                  src={safeUrl}
                  title={`Pratinjau E-Book ${book?.judul || ""}`}
                  className="h-full w-full border-0"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Apabila dokumen PDF tidak tampil otomatis di peramban, buka di tab baru melalui tombol di bawah.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-6 text-center space-y-3">
              <p className="text-xs sm:text-sm font-medium text-slate-700">
                E-Book ini tersimpan pada tautan referensi eksternal resmi sekolah.
              </p>
              <p className="text-xs font-mono text-slate-500 break-all">{safeUrl}</p>
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka E-Book di Tab Baru
              </a>
            </div>
          )
        ) : (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-center text-xs text-rose-700">
            Tautan E-Book tidak tersedia atau tidak memenuhi standar keamanan.
          </div>
        )}

        <DialogFooter>
          {safeUrl && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Buka Tab Baru
            </a>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="cursor-pointer"
          >
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
