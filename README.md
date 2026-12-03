# ✦ Easy Seeking

Dashboard lamaran kerja yang interaktif, langsung terhubung ke Google Sheet.

- **Ringkasan**: total lamaran, ritme harian, target mingguan, jumlah hari beruntun
- **Pipeline**: dari Terkirim → Tes → Interview HR → Interview User → Offer → Diterima, plus cara melamar, bidang posisi, dan dokumen yang diminta
- **Analisis mendalam**: Skor Seeking (momentum, konsistensi, diversifikasi, konversi), insight otomatis, pengingat follow-up, dan rencana aksi mingguan
- **Tracker**: cari, filter, urutkan, lalu klik baris untuk detail + tips (termasuk template email follow-up)
- **Lowongan untukmu**: tautan pencarian live (≤ 7 hari terakhir) di Google Jobs, LinkedIn, JobStreet, Glints, Indeed, dan Kalibrr, disusun dari profil dan pola lamaran
- **Profil**: setiap pengguna bisa memakai Google Sheet miliknya sendiri; tersimpan di browser masing-masing

## Pakai sheet sendiri

1. Buat Google Sheet dengan kolom: `Nama Perusahaan | Posisi | Dokumen | Cara melamar | Keterangan | Tanggal Daftar`
   (opsional: `Lokasi`, `Catatan`). Format tanggal: `3 Desember 2026` atau `03/12/2026`.
2. Isi kolom **Keterangan** dengan status: `Done`/`Terkirim`, `Tes`, `Interview HR`, `Interview User`, `Offer`, `Diterima`, `Ditolak`.
3. Bagikan sheet: **Siapa saja yang memiliki link → Pelihat**.
4. Buka dashboard → **Profil** → tempel link sheet → **Simpan & sinkron**.
5. Tekan **Salin link berbagi** untuk membagikan dashboard yang sudah terisi sheet & profilmu.

Link juga bisa disusun manual: `?sheet=<ID_SHEET>&name=Nama&loc=Yogyakarta&roles=Admin,Customer%20Service&weekly=10`

## Teknis

HTML/CSS/JS statis tanpa build step. Data dibaca di browser dari endpoint CSV Google Sheets, tidak ada server atau database.
Jalankan lokal: `python -m http.server 5173`, lalu buka `http://localhost:5173`.
