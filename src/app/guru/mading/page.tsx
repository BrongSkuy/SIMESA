import type { Metadata } from "next";
import { MadingBoardView } from "@/components/mading/mading-board-view";

export const metadata: Metadata = {
  title: "Mading Sekolah | Guru SIMESA",
  description:
    "Papan informasi digital sekolah, publikasi agenda kegiatan dan prestasi, serta moderasi karya literasi siswa.",
};

export default function GuruMadingPage() {
  return <MadingBoardView portalMode="guru" />;
}
