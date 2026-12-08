import type { Metadata } from "next";
import { LibraryCatalogView } from "@/components/library/library-catalog-view";

export const metadata: Metadata = {
  title: "Perpustakaan Digital | Portal Siswa SIMESA",
  description:
    "Katalog koleksi buku, baca E-Book digital, cek ketersediaan rak, dan pantau riwayat peminjaman buku siswa.",
};

export default function SiswaPerpustakaanPage() {
  return <LibraryCatalogView portalLabel="Portal Siswa" />;
}
