import type { Metadata } from "next";
import { MadingBoardView } from "@/components/mading/mading-board-view";

export const metadata: Metadata = {
  title: "Mading Sekolah | Admin SIMESA",
  description:
    "Pengelolaan papan mading digital, pengumuman resmi, agenda kegiatan, prestasi sekolah, moderasi karya literasi siswa, dan siaran WhatsApp.",
};

export default function AdminMadingPage() {
  return <MadingBoardView portalMode="admin" />;
}
