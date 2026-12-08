"use client";

import { Printer } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Code128Barcode } from "@/components/library/code128-barcode";
import { buildBarcodeLabelsPrintHtml, type LibraryBookDTO } from "@/lib/library";
import { printIsolatedHtmlDocument } from "@/lib/school-letterhead";

interface LibraryBarcodeDialogProps {
  book: LibraryBookDTO | null;
  onOpenChange: (open: boolean) => void;
}

export function LibraryBarcodeDialog({
  book,
  onOpenChange,
}: LibraryBarcodeDialogProps) {
  const handlePrintSingle = () => {
    if (!book) return;
    const html = buildBarcodeLabelsPrintHtml([
      {
        kodeBuku: book.kodeBuku,
        judul: book.judul,
        kategori: book.kategori,
        lokasiRak: book.lokasiRak,
        copies: 3,
      },
    ]);
    printIsolatedHtmlDocument(html);
  };

  return (
    <Dialog open={Boolean(book)} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900">
            Barcode Pustaka Code-128
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Pindai label ini dengan pemindai barcode USB untuk transaksi cepat.
          </DialogDescription>
        </DialogHeader>

        {book && (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2 text-center">
              <p className="text-xs font-bold text-slate-900 line-clamp-2">
                {book.judul}
              </p>
              <p className="text-[11px] text-slate-500">
                {book.kategori}
                {book.lokasiRak ? ` · ${book.lokasiRak}` : ""}
              </p>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <Code128Barcode value={book.kodeBuku} height={58} moduleWidth={1.8} />
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="cursor-pointer"
          >
            Tutup
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handlePrintSingle}
            className="gap-1.5 bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak 3 Stiker
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
