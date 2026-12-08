import type { Metadata } from "next";
import { AdminLibraryRouter } from "@/components/library/admin-library-router";

export const metadata: Metadata = {
  title: "Perpustakaan Digital | Admin SIMESA",
  description:
    "Manajemen katalog buku fisik dan E-Book, peminjaman dan pengembalian, cetak label barcode Code-128, serta aturan denda perpustakaan SIMESA.",
};

export default function AdminPerpustakaanPage() {
  return <AdminLibraryRouter />;
}
