# SIMESA WhatsApp Bot Worker (Vercel Daemon)

Worker latar belakang mandiri berbasis `@whiskeysockets/baileys` yang menghubungkan nomor WhatsApp pengirim sekolah langsung ke sistem SIMESA tanpa layanan gateway pihak ketiga.

## Cara Kerja

1. **Penyimpanan Sesi Terenkripsi di Turso:** Kredensial sesi Baileys dienkripsi dengan AES-256-GCM menggunakan `BETTER_AUTH_SECRET` dan disimpan pada tabel `whatsapp_auth_state`.
2. **Kontrol dari Panel Admin SIMESA:** Worker membaca permintaan tautan (`CONNECT_QR`, `CONNECT_PAIRING`, `DISCONNECT`) dari tabel `whatsapp_session_status` setiap 8 detik dan menuliskan kode QR atau kode tautan 8 digit secara otomatis ke database.
3. **Pengiriman Antrean Otomatis:** Worker mengambil pesan berstatus `Antrean` baik melalui Vercel Queue (`whatsapp-attendance-dispatch`) maupun polling database Turso setiap 5 detik, lalu mengirimkannya dengan jeda acak 2 hingga 4 detik agar aman dari pembatasan WhatsApp.

## Variabel Lingkungan yang Dibutuhkan

- `TURSO_DATABASE_URL` — URL koneksi database Turso (`libsql://...`) atau SQLite lokal.
- `TURSO_AUTH_TOKEN` — Token autentikasi Turso Cloud.
- `BETTER_AUTH_SECRET` — Kunci enkripsi sesi yang sama dengan aplikasi Next.js SIMESA.
- `VERCEL_REGION` — Opsional, default `sin1`.

## Menjalankan Secara Lokal

```bash
cd workers/whatsapp-bot
npm install
npm start
```

## Deploy di Vercel

Worker ini sudah dideklarasikan di `vercel.json` pada bagian `daemons["whatsapp-bot"]` di region `sin1` dengan alokasi memori `1Gi` dan grace period `30` detik.
