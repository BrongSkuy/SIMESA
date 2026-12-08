import type { Metadata } from "next";
import { LibraryCatalogView } from "@/components/library/library-catalog-view";

export const metadata: Metadata = {
  title: "Perpustakaan Digital | Portal Guru SIMESA",
  description:
    "Katalog koleksi buku, akses baca E-Book digital, dan riwayat peminjaman pribadi guru di SMK Penerbangan Dirgantara.",
};

export default function GuruPerpustakaanPage() {
  return <LibraryCatalogView portalLabel="Portal Guru" />;
}
