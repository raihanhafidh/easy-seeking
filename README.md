# ✦ Easy Seeking

Dashboard lamaran kerja yang interaktif, terhubung langsung ke Google Sheet.

- **Ringkasan**: total lamaran, ritme harian, target mingguan, hari beruntun
- **Pipeline**: Terkirim → Tes → Interview HR → Interview User → Offer → Diterima, plus sumber lowongan, cara melamar, bidang, dan dokumen
- **Analisis mendalam**: Skor Seeking, insight otomatis (momentum, konversi, follow-up, sumber terbaik, kesesuaian jurusan), rencana aksi mingguan
- **Tracker**: cari, filter, urutkan; klik baris untuk detail + tips (termasuk template email follow-up)
- **Lowongan untukmu**: rekomendasi posisi sesuai pendidikan, feed lowongan terbaru yang diberi skor kecocokan dengan profil & deskripsi diri, dan pencarian langsung di LinkedIn, JobStreet, Glints, Indeed, Karirhub
- **Profil**: dibaca dari tab Profil di Google Sheet

## Struktur Google Sheet

| Tab | Isi |
|---|---|
| **Profil** | Nama, lokasi, pendidikan, jurusan, pengalaman, target posisi, skill, deskripsi diri, target lamaran per minggu |
| **Lamaran** | Satu baris per lamaran: tanggal, perusahaan, posisi, bidang, sumber lowongan, cara melamar, dokumen, status, update terakhir, dll. Kolom bertanda dropdown |
| **Opsi** | Daftar pilihan dropdown. Tambah/ubah di sini, dropdown di tab lain ikut berubah |

Sheet harus dibagikan **Siapa saja yang memiliki link → Pelihat** supaya dashboard bisa membacanya.

### Pakai untuk orang lain

1. Buat salinan template: https://docs.google.com/spreadsheets/d/1h1Ec4m9irz8QHPqemkbpoVq0e4HBReBwWHqUxC3aUzI/copy
2. Isi tab Profil & Lamaran, lalu bagikan sheet ke "Siapa saja yang memiliki link".
3. Buka dashboard → Profil → tempel link sheet → **Pakai sheet ini & sinkron**. Tombol **Salin link berbagi** membuat link yang langsung memuat sheet tersebut.

## Feed lowongan otomatis

`.github/workflows/jobs.yml` menjalankan `scripts/fetch-jobs.mjs` setiap 8 jam. Skrip membaca tab Profil, mencari lowongan sesuai target posisi + jurusan + lokasi, lalu menyimpan hasilnya di `data/jobs.json`. Dashboard menghitung skor kecocokan di browser dari profil terbaru.

Sumber aktif bila kunci API dipasang sebagai **repository secret** (Settings → Secrets and variables → Actions):

| Secret | Layanan | Catatan |
|---|---|---|
| `RAPIDAPI_KEY` | [JSearch di RapidAPI](https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch) | Mengumpulkan lowongan dari LinkedIn, Indeed, Glints, JobStreet, Glassdoor, dll. lewat Google for Jobs. Paket gratis cukup untuk 2 pencarian per run |
| `JOOBLE_KEY` | [Jooble API](https://jooble.org/api/about) | Opsional, agregator lowongan tambahan |

Untuk feed dari sheet lain, isi repository variable `SHEET_ID`. Jalankan manual lewat tab Actions → Update lowongan → Run workflow.

## Teknis

HTML/CSS/JS statis tanpa build step. Data sheet dibaca di browser lewat endpoint CSV Google Sheets.
Jalankan lokal: `python -m http.server 5173`, lalu buka `http://localhost:5173`.
