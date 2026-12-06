import type { Metadata } from "next";
import { WhatsappManagementView } from "@/components/whatsapp/whatsapp-management-view";

export const metadata: Metadata = {
  title: "Notifikasi WhatsApp | Admin SIMESA",
  description:
    "Pengaturan pengirim, penerima orang tua, jadwal otomatis, template pesan, siaran pengumuman, dan riwayat pengiriman notifikasi WhatsApp SIMESA.",
};

export default function AdminWhatsappPage() {
  return <WhatsappManagementView />;
}
