/**
 * Easy Seeking — penghubung dashboard ↔ Google Sheet.
 *
 * Pasang: buka Google Sheet → Ekstensi → Apps Script → hapus isi Code.gs → tempel file ini.
 * Ganti PIN di bawah, Simpan, lalu Terapkan → Deployment baru → Jenis: Aplikasi web
 *   Jalankan sebagai: Saya · Yang memiliki akses: Siapa saja → Terapkan → salin URL /exec.
 * Tempel URL itu di dashboard (Profil → Koneksi).
 *
 * Melihat, menyimpan, dan menghapus data wajib PIN.
 * Tanpa PIN hanya kata kunci pencarian lowongan (posisi, jurusan, lokasi) yang bisa dibaca,
 * dipakai robot feed lowongan. Nama, deskripsi diri, dan data lamaran tidak ikut.
 *
 * Versi 2. Kalau memperbarui dari versi lama: tempel ulang, isi PIN lagi, Simpan,
 * lalu Terapkan → Kelola deployment → ✎ Edit → Versi: Versi baru → Terapkan (URL tetap sama).
 */
const PIN = "ganti-pin-ini";          // ← ganti dengan PIN rahasia, minimal 4 karakter
const TAB_PROFIL = "Profil", TAB_LAMARAN = "Lamaran";
const PROFIL_HEADER_ROW = 4;          // baris "Data | Isi | Petunjuk"

function doGet(e) {
  return run_(() => {
    if (e && e.parameter && e.parameter.action === "terms") return searchTerms_();
    throw new Error("Butuh PIN. Buka dashboard Easy Seeking untuk melihat data.");
  });
}

function doPost(e) {
  return run_(() => {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!PIN || PIN === "ganti-pin-ini") throw new Error("PIN belum diatur di Apps Script. Ganti PIN di baris paling atas, lalu terapkan ulang.");
    if (String(body.pin || "") !== PIN) throw new Error("PIN salah.");
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (body.action === "checkPin") return { ok: true };
      if (body.action === "read") return read_();
      if (body.action === "saveProfile") return saveProfile_(body.values || {});
      if (body.action === "saveApp") return saveApp_(body);
      if (body.action === "deleteApp") return deleteApp_(body);
      throw new Error("Aksi tidak dikenal: " + body.action);
    } finally { lock.releaseLock(); }
  });
}

function run_(fn) {
  let out;
  try { out = Object.assign({ ok: true }, fn()); }
  catch (err) { out = { ok: false, error: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error("Tab " + name + " tidak ditemukan.");
  return sh;
}

/** Pilihan dropdown dari aturan validasi sebuah sel. */
function options_(rule) {
  if (!rule) return null;
  const t = rule.getCriteriaType(), v = rule.getCriteriaValues();
  if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) return v[0].map(String);
  if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_RANGE) {
    return v[0].getDisplayValues().map(r => r[0]).filter(String);
  }
  return null;
}
function isDateRule_(rule) {
  return !!rule && rule.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.DATE_IS_VALID_DATE;
}

function read_() {
  const ss = SpreadsheetApp.getActive();
  // Profil: label, isi, petunjuk, pilihan
  const pf = sheet_(TAB_PROFIL), pLast = pf.getLastRow();
  const profile = [];
  if (pLast > PROFIL_HEADER_ROW) {
    const n = pLast - PROFIL_HEADER_ROW;
    const vals = pf.getRange(PROFIL_HEADER_ROW + 1, 1, n, 3).getDisplayValues();
    const rules = pf.getRange(PROFIL_HEADER_ROW + 1, 2, n, 1).getDataValidations();
    vals.forEach((r, i) => { if (r[0]) profile.push({ label: r[0], value: r[1], hint: r[2], options: options_(rules[i][0]) }); });
  }
  // Lamaran: header, baris (dengan nomor baris sheet), pilihan per kolom
  const lm = sheet_(TAB_LAMARAN), lastCol = lm.getLastColumn(), lastRow = lm.getLastRow();
  const headers = lm.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  const rules = lm.getRange(2, 1, 1, lastCol).getDataValidations()[0];
  const columns = headers.map((h, i) => ({ name: h, options: options_(rules[i]), date: isDateRule_(rules[i]) }));
  const rows = lastRow > 1 ? lm.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues()
    .map((r, i) => ({ row: i + 2, values: r })).filter(x => x.values.some(String)) : [];
  return { name: ss.getName(), url: ss.getUrl(), profile, columns, rows, updatedAt: new Date().toISOString() };
}

/** Hanya data yang dibutuhkan untuk mencari lowongan. */
function searchTerms_() {
  const keep = /lokasi|target posisi|jurusan|pendidikan terakhir|level pengalaman|sistem kerja|skill|bidang yang diminati/i;
  const pf = sheet_(TAB_PROFIL), n = pf.getLastRow() - PROFIL_HEADER_ROW;
  const vals = n > 0 ? pf.getRange(PROFIL_HEADER_ROW + 1, 1, n, 2).getDisplayValues() : [];
  return { profile: vals.filter(r => keep.test(r[0])).map(r => ({ label: r[0], value: r[1] })) };
}

function saveProfile_(values) {
  const pf = sheet_(TAB_PROFIL), last = pf.getLastRow(), n = last - PROFIL_HEADER_ROW;
  const labels = pf.getRange(PROFIL_HEADER_ROW + 1, 1, n, 1).getDisplayValues().map(r => r[0]);
  let changed = 0;
  Object.keys(values).forEach(label => {
    const i = labels.indexOf(label);
    if (i < 0) return;
    const cell = pf.getRange(PROFIL_HEADER_ROW + 1 + i, 2);
    cell.setNumberFormat("@").setValue(String(values[label] == null ? "" : values[label]).slice(0, 5000));
    changed++;
  });
  return { changed };
}

/** Ubah "2026-12-04" jadi Date supaya format tanggal sheet tetap terpakai. */
function cellValue_(v, isDate) {
  v = v == null ? "" : String(v).slice(0, 5000);
  const m = isDate && v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  if (/^[=+\-@]/.test(v)) return "'" + v;      // cegah input dibaca sebagai rumus
  return v;
}

function checkRow_(lm, row, expect, companyCol) {
  if (!row || row < 2 || row > lm.getLastRow()) throw new Error("Baris tidak ditemukan. Tekan Sinkron lalu coba lagi.");
  const now = lm.getRange(row, companyCol + 1).getDisplayValue();
  if (expect != null && now !== expect) throw new Error("Data di sheet sudah berubah. Tekan Sinkron lalu coba lagi.");
}

function saveApp_(body) {
  const lm = sheet_(TAB_LAMARAN), lastCol = lm.getLastColumn();
  const headers = lm.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  const rules = lm.getRange(2, 1, 1, lastCol).getDataValidations()[0];
  const companyCol = headers.findIndex(h => /perusahaan/i.test(h));
  const values = body.values || {};
  if (companyCol >= 0 && !String(values[headers[companyCol]] || "").trim()) throw new Error("Nama perusahaan wajib diisi.");
  let row = +body.row || 0;
  if (row) checkRow_(lm, row, body.expect, companyCol);
  else {
    // baris kosong pertama setelah data terakhir di kolom perusahaan
    const col = lm.getRange(2, companyCol + 1, Math.max(lm.getLastRow(), 2), 1).getDisplayValues();
    let last = 1; col.forEach((r, i) => { if (r[0]) last = i + 2; });
    row = last + 1;
  }
  const current = lm.getRange(row, 1, 1, lastCol).getValues()[0];
  const next = headers.map((h, i) => Object.prototype.hasOwnProperty.call(values, h) ? cellValue_(values[h], isDateRule_(rules[i])) : current[i]);
  lm.getRange(row, 1, 1, lastCol).setValues([next]);
  return { row };
}

function deleteApp_(body) {
  const lm = sheet_(TAB_LAMARAN);
  const headers = lm.getRange(1, 1, 1, lm.getLastColumn()).getDisplayValues()[0];
  const companyCol = headers.findIndex(h => /perusahaan/i.test(h));
  checkRow_(lm, +body.row, body.expect, companyCol);
  lm.deleteRow(+body.row);
  return { deleted: +body.row };
}
