import type { Metadata } from "next";
import { MadingBoardView } from "@/components/mading/mading-board-view";

export const metadata: Metadata = {
  title: "Mading Sekolah | Portal Siswa SIMESA",
  description:
    "Baca pengumuman resmi sekolah, agenda kegiatan mendatang, prestasi sekolah, dan kirimkan karya literasi siswa.",
};

export default function SiswaMadingPage() {
  return <MadingBoardView portalMode="siswa" />;
}
