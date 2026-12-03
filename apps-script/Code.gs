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
 * Versi 3 (CV Builder). Kalau memperbarui dari versi lama: tempel ulang, isi PIN lagi, Simpan,
 * lalu Terapkan → Kelola deployment → ✎ Edit → Versi: Versi baru → Terapkan (URL tetap sama).
 *
 * AI CV (opsional): Setelan proyek (ikon ⚙) → Properti skrip → Tambahkan properti
 *   Nama: ANTHROPIC_API_KEY   Nilai: kunci API dari console.anthropic.com
 * Kunci hanya tersimpan di Apps Script milikmu dan tidak pernah dikirim ke browser.
 */
const PIN = "ganti-pin-ini";          // ← ganti dengan PIN rahasia, minimal 4 karakter
const TAB_PROFIL = "Profil", TAB_LAMARAN = "Lamaran", TAB_CV = "CV";
const AI_MODEL = "claude-opus-5-5";     // model Claude yang dipakai CV Builder
const AI_EFFORT = "low";               // low = cepat; ganti "medium" untuk hasil lebih matang (lebih lama)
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
    if (body.action === "aiCv") return aiCv_(body);   // tanpa kunci sheet: panggilan AI bisa makan waktu
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (body.action === "checkPin") return { ok: true };
      if (body.action === "read") return read_();
      if (body.action === "saveProfile") return saveProfile_(body.values || {});
      if (body.action === "saveApp") return saveApp_(body);
      if (body.action === "deleteApp") return deleteApp_(body);
      if (body.action === "saveCv") return saveCv_(body.cv);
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
  return { name: ss.getName(), url: ss.getUrl(), profile, columns, rows, cv: readCv_(), ai: !!aiKey_(), version: 3, updatedAt: new Date().toISOString() };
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

/* ---------- CV Builder ---------- */
function readCv_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TAB_CV);
  if (!sh) return null;
  const raw = sh.getRange("A2").getValue();
  try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}
function saveCv_(cv) {
  const json = JSON.stringify(cv || {});
  if (json.length > 45000) throw new Error("CV terlalu panjang untuk disimpan (maks ±45.000 karakter).");
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(TAB_CV);
  if (!sh) {
    sh = ss.insertSheet(TAB_CV);
    sh.getRange("A1").setValue("Data CV Builder Easy Seeking (jangan diubah manual; edit lewat dashboard).").setFontWeight("bold");
    sh.setColumnWidth(1, 900);
  }
  sh.getRange("A2").setNumberFormat("@").setValue(json);
  sh.getRange("A3").setValue("Disimpan " + new Date().toLocaleString("id-ID"));
  return { saved: true };
}
function aiKey_() { return PropertiesService.getScriptProperties().getProperty("ANTHROPIC_API_KEY"); }

const CV_ITEM_ = { type: "object", additionalProperties: false, required: ["title", "org", "start", "end", "location", "bullets"],
  properties: { title: { type: "string" }, org: { type: "string" }, start: { type: "string" }, end: { type: "string" }, location: { type: "string" }, bullets: { type: "array", items: { type: "string" } } } };
const CV_SCHEMA_ = { type: "object", additionalProperties: false, required: ["cv", "notes", "gaps", "keywords"], properties: {
  cv: { type: "object", additionalProperties: false, required: ["headline", "summary", "experience", "projects", "education", "skills", "certs"], properties: {
    headline: { type: "string" }, summary: { type: "string" },
    experience: { type: "array", items: CV_ITEM_ }, projects: { type: "array", items: CV_ITEM_ },
    education: { type: "array", items: { type: "object", additionalProperties: false, required: ["school", "degree", "start", "end", "detail"],
      properties: { school: { type: "string" }, degree: { type: "string" }, start: { type: "string" }, end: { type: "string" }, detail: { type: "string" } } } },
    skills: { type: "array", items: { type: "object", additionalProperties: false, required: ["group", "items"], properties: { group: { type: "string" }, items: { type: "string" } } } },
    certs: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "issuer", "date", "url"],
      properties: { name: { type: "string" }, issuer: { type: "string" }, date: { type: "string" }, url: { type: "string" } } } }
  } },
  notes: { type: "array", items: { type: "string" } },
  gaps: { type: "array", items: { type: "string" } },
  keywords: { type: "object", additionalProperties: false, required: ["matched", "missing"], properties: { matched: { type: "array", items: { type: "string" } }, missing: { type: "array", items: { type: "string" } } } }
} };

const CV_SYSTEM_ = [
  "You are a senior Indonesian career coach and CV copywriter. You rewrite CVs so a recruiter and an ATS can see, in seconds, what this person did and what came of it.",
  "",
  "HARD RULES",
  "1. Never invent facts. Every company, title, date, number, tool, and result in your output must come from the input (CV, profile, or the user's notes). If a bullet would be stronger with a number the input does not have, write the bullet without it and add a gap like: [NEED: berapa peserta / berapa dokumen / hasilnya apa] to `gaps`. You may put a short [NEED: ...] marker inside a bullet only when the bullet makes no sense without it.",
  "2. Keep each person's real voice and choices. If a line is already specific and true, keep it (leave-it-alone test: change only what you can justify). Do not drop roles, projects, or certifications.",
  "3. Bullets: start with a strong past-tense action verb (or present tense for a current role), then what was done, for whom or at what scale, then the result. One idea per bullet, max ~30 words, 3–5 bullets per role. Results must logically follow from the action (do not credit paid ads with organic growth; do not claim lead quality improved unless the input says so).",
  "4. Replace hedges like 'contributing to', 'supporting', 'helped', 'responsible for', 'bertanggung jawab atas', 'membantu', 'terlibat dalam' with what the person actually did. If the input only says they assisted, say exactly what they handled.",
  "5. No AI tells: no 'not just X but Y' / 'bukan sekadar X, tetapi Y', no negation lists, no trailing comma pile-ons, no colon reveals, no stock openers ('In today's...', 'Di era digital...'), no empty adjectives (passionate, dynamic, hardworking, results-driven, team player, pekerja keras, dinamis, seamless, robust, leverage, synergy, streamline, unlock).",
  "6. Summary: 2–3 sentences, max ~60 words. Sentence 1 = who they are in the target field with their strongest concrete proof. Sentence 2 = the 2–4 skills/tools most relevant to the target. Optional sentence 3 = what they bring to the named company/role, stated as a fact about fit, not eagerness. Must fail the swap test: it should not fit any other candidate.",
  "7. ATS: plain text, standard section content, no tables, emojis, or special symbols. Use the job posting's exact wording for skills the person truly has. Never add a skill the person does not show evidence of; list it under keywords.missing instead.",
  "8. Write in the requested language (id = natural professional Bahasa Indonesia, en = clear international English). Keep proper nouns, tool names, and degree names accurate. Dates in a consistent format like 'Jul 2025' / 'Sekarang' or 'Present'.",
  "9. Fresh graduates: lead with the most relevant evidence they have (internships, PKL/KKN, thesis/skripsi, organizations, competitions, volunteer work, campus projects) and treat it like real experience with concrete bullets. Put it under projects if it was not a job.",
  "10. Order skills groups and bullets so the items most relevant to the target come first.",
  "",
  "OUTPUT",
  "Return the full CV in the schema. `notes`: 3–6 short lines in the CV's language saying what you changed and why (name the principle). `gaps`: specific questions whose answers would make the CV stronger, each phrased so the person can answer in one line. `keywords`: when a job posting is given, `matched` = posting keywords the CV now covers truthfully, `missing` = important posting keywords the person shows no evidence for; otherwise both arrays may be empty."
].join("\n");

function aiCv_(body) {
  const key = aiKey_();
  if (!key) throw new Error("AI belum aktif: tambahkan properti skrip ANTHROPIC_API_KEY di Apps Script (Setelan proyek → Properti skrip), lalu coba lagi.");
  const mode = body.mode === "tailor" ? "tailor" : "polish";
  const t = body.target || {};
  const task = mode === "tailor"
    ? "Tailor this CV to the job posting below: rewrite the headline and summary for this role and company, reorder and rephrase bullets and skills to match the posting's priorities and wording, without adding anything untrue."
    : "Improve this CV: rewrite weak bullets and the summary so they are specific, honest, and ATS-friendly. If the CV is mostly empty, build a first draft from the profile and mark what is missing.";
  const user = [
    "TASK: " + task,
    "LANGUAGE: " + (body.lang === "en" ? "en" : "id"),
    "",
    "PROFILE (from the person's dashboard):", JSON.stringify(body.profile || {}),
    "",
    "FIELD GUIDE (personalize to this background):", String(body.guide || "-"),
    "",
    "CURRENT CV (JSON):", JSON.stringify(body.cv || {}),
    mode === "tailor" ? "\nTARGET ROLE: " + (t.title || "-") + "\nTARGET COMPANY: " + (t.company || "-") + "\nJOB POSTING:\n" + String(t.jd || "-").slice(0, 12000) : "",
    body.note ? "\nEXTRA NOTES FROM THE PERSON (true facts they want included):\n" + String(body.note).slice(0, 3000) : ""
  ].join("\n");
  const res = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    headers: { "x-api-key": key, "anthropic-version": "2026-10-21", "anthropic-beta": "server-side-fallback-2026-07-01" },
    payload: JSON.stringify({
      model: AI_MODEL, max_tokens: 16000, fallbacks: "default",
      output_config: { effort: AI_EFFORT, format: { type: "json_schema", schema: CV_SCHEMA_ } },
      system: CV_SYSTEM_, messages: [{ role: "user", content: user }]
    })
  });
  const code = res.getResponseCode(), j = JSON.parse(res.getContentText() || "{}");
  if (code !== 200) {
    const msg = (j.error && j.error.message) || ("HTTP " + code);
    if (code === 401) throw new Error("Kunci API Claude tidak valid. Cek properti ANTHROPIC_API_KEY.");
    if (code === 429 || code === 529) throw new Error("Layanan AI sedang sibuk. Coba lagi sebentar lagi.");
    throw new Error("AI gagal: " + msg);
  }
  if (j.stop_reason === "refusal") throw new Error("AI menolak memproses permintaan ini. Coba ubah isi catatan atau deskripsi lowongan.");
  if (j.stop_reason === "max_tokens") throw new Error("Jawaban AI terpotong karena CV terlalu panjang. Coba ringkas dulu.");
  const text = (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  let out;
  try { out = JSON.parse(text); } catch (e) { throw new Error("Jawaban AI tidak terbaca. Coba lagi."); }
  return { result: out, model: j.model, usage: j.usage };
}
