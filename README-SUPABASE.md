# Fridgy + Supabase Setup

Aplikasi **Fridgy** ini berbasis HTML/CSS/JS statis (tanpa perlu `npm install` atau proses build Next.js) dan sudah dilengkapi integrasi **Supabase**, **PWA** (`manifest.json` + `service-worker.js`), serta cadangan otomatis **`localStorage`** jika sedang offline.

## Langkah Menghubungkan Database Supabase

1. Buka [Supabase Dashboard](https://supabase.com/dashboard) lalu pilih proyek Anda (`pqvdeprmymtqkacepsyi`).
2. Masuk ke menu **SQL Editor** → **New query**.
3. Salin seluruh isi file [`supabase-schema.sql`](./supabase-schema.sql), tempel ke SQL Editor, lalu klik **Run**.
4. Pastikan file [`supabase-config.js`](./supabase-config.js) berisi URL dan Publishable Key proyek Anda (sudah terisi otomatis):
   - URL: `https://pqvdeprmymtqkacepsyi.supabase.co`
   - Publishable Key: `sb_publishable_8iaBWJo0JHkS8biR5vI1rQ_c8CH8aGn`
5. Jalankan aplikasi melalui server lokal (agar fitur PWA & Service Worker aktif):
   - **VS Code Live Server**: klik kanan `index.html` → *Open with Live Server*, atau
   - **Python**: `python -m http.server 8000` di dalam folder `fridgy`, lalu buka `http://localhost:8000`.
6. Masuk dengan username (gunakan username yang sama di HP & laptop, atau nama ruang keluarga bersama) — data otomatis tersinkron ke Supabase dan tetap aman di `localStorage` saat offline.

## Catatan Tentang Snippet Next.js

Snippet `utils/supabase/server.ts`, `client.ts`, `middleware.ts`, dan `.env.local` dari modal *Connect* Supabase ditujukan untuk proyek **Next.js**. Karena struktur awal `fridgy.zip` adalah SPA statis (`index.html`, `app.js`, `style.css`), koneksi Supabase langsung menggunakan SDK resmi `@supabase/supabase-js` v2 dari CDN yang dikonfigurasi lewat `supabase-config.js`.
