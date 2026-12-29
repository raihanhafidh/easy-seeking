# ✦ Easy Seeking

Dashboard lamaran kerja yang interaktif. Profil dan lamaran diisi langsung di web; Google Sheet jadi tempat penyimpanannya.

- **Ringkasan**: total lamaran, ritme harian, target mingguan, hari beruntun
- **Pipeline**: Terkirim → Tes → Interview HR → Interview User → Offer → Diterima, plus sumber lowongan, cara melamar, bidang, dan dokumen
- **Analisis mendalam**: Skor Seeking, insight otomatis (momentum, konversi, follow-up, sumber terbaik, kesesuaian jurusan), rencana aksi mingguan
- **Tracker**: tambah, ubah, hapus lamaran dari web; cari, filter, urutkan; klik baris untuk detail + tips (termasuk template email follow-up)
- **Lowongan untukmu**: rekomendasi posisi sesuai pendidikan, feed lowongan terbaru yang diberi skor kecocokan dengan profil & deskripsi diri, dan pencarian langsung di LinkedIn, JobStreet, Glints, Indeed, Karirhub
- **Profil**: diisi dan diedit langsung di dashboard

## Struktur Google Sheet

| Tab | Isi |
|---|---|
| **Profil** | Nama, lokasi, pendidikan, jurusan, pengalaman, target posisi, skill, deskripsi diri, target lamaran per minggu |
| **Lamaran** | Satu baris per lamaran: tanggal, perusahaan, posisi, bidang, sumber lowongan, cara melamar, dokumen, status, update terakhir, dll. Kolom bertanda dropdown |
| **Opsi** | Daftar pilihan dropdown. Tambah/ubah di sini, dropdown di tab lain ikut berubah |

### Satu website, banyak pengguna

Tiap orang punya Google Sheet sendiri, Apps Script sendiri, PIN sendiri, dan link pribadi sendiri.
Halaman utama tidak menampilkan data siapa pun; data hanya terbuka lewat link pribadi + PIN.

1. Buat salinan template: https://docs.google.com/spreadsheets/d/1h1Ec4m9irz8QHPqemkbpoVq0e4HBReBwWHqUxC3aUzI/copy
2. Di salinan itu: **Ekstensi → Apps Script**, hapus isi `Code.gs`, tempel [`apps-script/Code.gs`](apps-script/Code.gs).
3. Ganti `ganti-pin-ini` dengan PIN pilihan (beda untuk tiap orang), lalu **Simpan**.
4. **Terapkan → Deployment baru** → jenis **Aplikasi web**, jalankan sebagai **Saya**, akses **Siapa saja** → **Terapkan** dan izinkan.
5. Buka dashboard, tempel URL `/exec` di Profil → Hubungkan, lalu **Salin link pribadi**. Link itu membuka dashboard orang tersebut di perangkat mana pun (tetap minta PIN).

Melihat, menyimpan, dan menghapus data wajib PIN. Tanpa PIN, Apps Script hanya memberi kata kunci pencarian lowongan
(posisi, jurusan, pendidikan, lokasi, level, skill) untuk robot feed. Sheet boleh tetap privat.

Memperbarui Apps Script: tempel kode baru, isi PIN lagi, Simpan, lalu **Terapkan → Kelola deployment → ✎ Edit → Versi: Versi baru → Terapkan** (URL tetap sama).

## Feed lowongan otomatis

`.github/workflows/jobs.yml` menjalankan `scripts/fetch-jobs.mjs` tiap 2 jam (mengecek profil; pencarian dijatah ±5 kata kunci per hari, dibagi rata, supaya kuota gratis JSearch cukup. Profil yang baru berubah didahulukan). Untuk tiap URL Apps Script di secret `FEEDS`,
skrip membaca kata kunci pencarian, mencari lowongan, lalu menyimpan `data/jobs-<sidik>.json`. Nama file adalah potongan hash SHA-256
dari URL Apps Script, jadi URL-nya tidak dipublikasikan. Dashboard menghitung skor kecocokan di browser dari profil lengkap.

| Secret | Isi |
|---|---|
| `FEEDS` | URL Apps Script `/exec`, satu per baris (satu per orang) |
| `RAPIDAPI_KEY` | Kunci [JSearch di RapidAPI](https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch): LinkedIn, Indeed, Glints, JobStreet, dll. Kuota gratis dibagi rata ke semua orang |
| `JOOBLE_KEY` | Opsional, [Jooble API](https://jooble.org/api/about) |

Jalankan manual lewat tab Actions → Update lowongan → Run workflow.

## Teknis

HTML/CSS/JS statis tanpa build step. Data sheet dibaca di browser lewat endpoint CSV Google Sheets.
Jalankan lokal: `python -m http.server 5173`, lalu buka `http://localhost:5173`.

## CV Builder (bagian VII)

- Editor CV terstruktur di bawah Profil, pratinjau ATS satu kolom, unduh PDF (Ctrl/Cmd+P → Simpan sebagai PDF).
- **Cek kualitas** berjalan di browser tanpa AI: kata kerja lemah, kata sifat kosong, poin tanpa angka, hasil yang tidak nyambung (iklan berbayar → reach organik), penanda `[NEED: …]`, kata kunci lowongan yang belum tercakup. Panduannya menyesuaikan jurusan (Hukum, Kesehatan, Komunikasi/Marketing, Ekonomi, Teknik/IT, umum).
- **AI (opsional)** lewat Claude, dipanggil dari Apps Script milik masing-masing orang:
  1. Perbarui `Code.gs` ke versi 3 (tempel ulang, isi PIN, Simpan, Kelola deployment → Edit → Versi baru).
  2. Apps Script → ⚙ Setelan proyek → Properti skrip → `ANTHROPIC_API_KEY` = kunci dari console.anthropic.com.
  3. Model diatur di `AI_MODEL` / `AI_EFFORT` di baris atas `Code.gs`.
- AI tidak menerima nama, email, nomor HP, atau gaji. AI dilarang mengarang angka; data yang kurang ditandai `[NEED: …]` dan ditanyakan balik.
- CV tersimpan sebagai JSON di tab `CV` pada Google Sheet masing-masing.
