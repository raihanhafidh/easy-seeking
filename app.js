/* Easy Seeking — dashboard lamaran kerja (vanilla JS, tanpa build step) */
(() => {
"use strict";

/* ---------- Konfigurasi bawaan ---------- */
const DEFAULT_SHEET = "https://docs.google.com/spreadsheets/d/1jxp4xgO8mVy23-HSZC1b8GjGGg5xCiRzZAWhn-0sCik/edit";
const TEMPLATE_ID = "1h1Ec4m9irz8QHPqemkbpoVq0e4HBReBwWHqUxC3aUzI"; // template kosong untuk pengguna lain
const STORE = "easy-seeking.v2";
const FEED_URL = /localhost|127\.0\.0\.1/.test(location.hostname) ? "data/jobs.json" : "https://raw.githubusercontent.com/raihanhafidh/easy-seeking/main/data/jobs.json";
const DAY = 864e5;
const M = window.ESMatch;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const fmtDate = (d, o = { day: "numeric", month: "short", year: "numeric" }) => d ? d.toLocaleDateString("id-ID", o) : "—";

/* ---------- Sumber sheet (link disimpan lokal, profil dari tab Profil) ---------- */
function loadSheetUrl() {
  let s = DEFAULT_SHEET;
  try { s = JSON.parse(localStorage.getItem(STORE) || "{}").sheet || s; } catch (e) {}
  const q = new URLSearchParams(location.search).get("sheet");
  if (q) s = q.startsWith("http") ? q : `https://docs.google.com/spreadsheets/d/${q}/edit`;
  return s;
}
function sheetParts(url) {
  const id = (String(url).match(/\/d\/([a-zA-Z0-9-_]+)/) || [])[1] || (/^[a-zA-Z0-9-_]{30,}$/.test(url) ? url : null);
  return { id };
}

/* ---------- CSV ---------- */
function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim()));
}
async function fetchTab(id, sheet) {
  const url = `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=0${sheet ? `&sheet=${encodeURIComponent(sheet)}` : ""}&_=${Date.now()}`;
  let res;
  try { res = await fetch(url); }
  catch (e) { throw new Error("Sheet belum bisa diakses. Ubah berbagi Google Sheet ke “Siapa saja yang memiliki link dapat melihat”, lalu tekan Sinkron."); }
  if (!res.ok) throw new Error("Sheet tidak bisa dibaca. Pastikan aksesnya “Siapa saja yang memiliki link dapat melihat”.");
  const txt = await res.text();
  if (/^\s*</.test(txt)) throw new Error("Sheet masih privat. Ubah akses ke “Siapa saja yang memiliki link dapat melihat”.");
  return parseCSV(txt);
}

/* ---------- Tab Profil ---------- */
const PROFILE_KEYS = [
  ["name", /nama/i], ["domicile", /domisili/i], ["location", /lokasi/i], ["relocate", /relokasi/i],
  ["eduLevel", /pendidikan terakhir|jenjang/i], ["major", /jurusan|program studi|prodi/i], ["school", /institusi|kampus|sekolah|universitas/i],
  ["gradYear", /tahun lulus/i], ["gpa", /ipk|nilai/i], ["level", /level pengalaman/i], ["experience", /pengalaman kerja|organisasi/i],
  ["roles", /target posisi/i], ["interests", /bidang yang diminati|minat/i], ["skills", /skill|keahlian/i], ["languages", /bahasa/i],
  ["jobType", /tipe pekerjaan/i], ["workMode", /sistem kerja/i], ["salary", /gaji/i], ["weekly", /target lamaran/i],
  ["about", /deskripsi diri|tentang saya|about/i], ["cv", /link cv/i], ["portfolio", /portofolio|linkedin/i]
];
function parseProfile(rows) {
  const p = {};
  for (const r of rows) {
    const label = r[0] || ""; if (!label || /^data$/i.test(label)) continue;
    const hit = PROFILE_KEYS.find(([k, re]) => p[k] === undefined && re.test(label));
    if (hit) p[hit[0]] = (r[1] || "").trim();
  }
  p.weekly = parseInt(p.weekly, 10) || 10;
  return p;
}

/* ---------- Tab Lamaran ---------- */
const COLS = {
  date: /tanggal daftar|^tanggal$|^date|tgl|last activity/i,
  updated: /update|diperbarui/i,
  company: /perusahaan|company|instansi/i,
  role: /posisi|role|jabatan|position/i,
  field: /^bidang/i,
  location: /lokasi|location|kota/i,
  workMode: /sistem kerja|work mode/i,
  jobType: /tipe pekerjaan|job type/i,
  source: /sumber|source|platform/i,
  channel: /cara|channel|via/i,
  docs: /dokumen|berkas|document/i,
  status: /status|keterangan|stage|tahap/i,
  priority: /prioritas|priority/i,
  link: /link|url/i,
  contact: /kontak|contact/i,
  salary: /gaji|salary/i,
  notes: /catatan|notes?/i
};
const MONTHS = { jan: 0, januari: 0, january: 0, feb: 1, februari: 1, february: 1, mar: 2, maret: 2, march: 2, apr: 3, april: 3, mei: 4, may: 4, jun: 5, juni: 5, june: 5, jul: 6, juli: 6, july: 6, agu: 7, agt: 7, agustus: 7, aug: 7, august: 7, sep: 8, sept: 8, september: 8, okt: 9, oktober: 9, oct: 9, october: 9, nov: 10, nopember: 10, november: 10, des: 11, desember: 11, dec: 11, december: 11 };
function parseDate(s) {
  s = String(s || "").trim(); if (!s || s === "-") return null;
  let m = s.match(/^(\d{1,2})\s+([a-zA-Z]+)\.?\s+(\d{4})/);
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) return new Date(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) return new Date(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(s); return isNaN(d) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
const STATUS = [
  { key: "ghost", label: "Tidak ada kabar", re: /tidak ada kabar|no response|ghost|tanpa kabar/i },
  { key: "ditolak", label: "Ditolak", re: /tolak|decline|reject|gagal|tidak lolos|not pass|failed/i },
  { key: "diterima", label: "Diterima", re: /diterima|accepted|hired/i },
  { key: "offer", label: "Offer", re: /offer|penawaran/i },
  { key: "user", label: "Interview User", re: /user|final|direktur|director/i },
  { key: "hr", label: "Interview HR", re: /hr|interview|wawancara|psikotes/i },
  { key: "tes", label: "Tes / Assessment", re: /tes|test|assessment|ujian/i },
  { key: "draft", label: "Belum dikirim", re: /draft|belum|akan|rencana/i },
  { key: "terkirim", label: "Terkirim", re: /.*/ }
];
const STAGE_RANK = { draft: 0, terkirim: 1, tes: 2, hr: 3, user: 4, offer: 5, diterima: 6, ditolak: -1, ghost: -2 };
const normStatus = s => STATUS.find(x => x.re.test(String(s || ""))) || STATUS[STATUS.length - 1];

const CLUSTERS = [
  { name: "Customer Service", re: /customer|\bcs\b|support|service|call ?center|helpdesk/i, related: ["Customer Service", "Customer Support", "Admin Online Shop", "Customer Success"] },
  { name: "Admin & Operasional", re: /admin|administrasi|pengadministrasian|operasional|data entry|sekretaris|office/i, related: ["Staf Administrasi", "Admin Marketplace", "Data Entry", "Admin Kantor"] },
  { name: "Konten & Kreatif", re: /content|konten|creator|social media|sosmed|copywrit|video|kreatif|creative|strategist/i, related: ["Content Creator", "Social Media Specialist", "Copywriter", "Video Editor"] },
  { name: "Marketing", re: /marketing|ads|pemasaran|brand|digital|performance|e-?commerce|communication|komunikasi/i, related: ["Digital Marketing", "Marketing Executive", "Corporate Communication"] },
  { name: "Pendidikan", re: /guru|pengajar|tutor|teacher|pendidik/i, related: ["Tutor", "Admin Sekolah", "Guru"] },
  { name: "Sales", re: /sales|account exec|business dev|penjualan/i, related: ["Sales Executive", "Account Executive"] },
  { name: "Keuangan & Akuntansi", re: /finance|akunt|accounting|keuangan|kasir|pajak|tax/i, related: ["Staf Keuangan", "Admin Finance"] },
  { name: "HR", re: /\bhr\b|human|recruit|rekrut/i, related: ["HR Staff", "Recruiter"] },
  { name: "Desain", re: /desain|design|grafis/i, related: ["Graphic Designer", "UI Designer"] },
  { name: "Program & Trainee", re: /program|trainee|pcpm|management trainee/i, related: ["Management Trainee"] }
];
const cluster = role => (CLUSTERS.find(x => x.re.test(role || "")) || { name: "Lainnya" }).name;
const DOCS = [
  ["CV", /cv|resume|riwayat/i], ["Surat Lamaran", /surat lamaran|cover letter|lamaran kerja/i], ["Portofolio", /porto|portfolio/i],
  ["Pas Foto", /foto|photo/i], ["Tes / Assessment", /tes|test|assessment/i], ["Ijazah / Transkrip", /ijazah|transkrip|transcript/i],
  ["Sertifikat", /sertifikat|certificate/i], ["KTP / Identitas", /ktp|identitas/i]
];
function normChannel(s) {
  s = String(s || "").trim(); if (!s || s === "-") return "Tidak dicatat";
  if (/email|e-mail|surel/i.test(s)) return "Email";
  if (/link|form|submit/i.test(s)) return "Form / link online";
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const normSource = s => { s = String(s || "").trim(); return !s || s === "-" ? "Tidak dicatat" : s; };

function toApps(rows) {
  const hi = rows.findIndex(r => r.filter(c => [COLS.company, COLS.role, COLS.status, COLS.date].some(re => re.test(c))).length >= 2);
  if (hi < 0) throw new Error("Header kolom tab Lamaran tidak ditemukan.");
  const head = rows[hi], idx = {}, used = new Set();
  for (const [k, re] of Object.entries(COLS)) {
    const i = head.findIndex((h, j) => h && re.test(h) && !used.has(j));
    if (i >= 0) { idx[k] = i; used.add(i); }
  }
  const t0 = today0();
  return rows.slice(hi + 1).filter(r => idx.company !== undefined && r[idx.company]).map((r, n) => {
    const g = k => idx[k] !== undefined ? (r[idx[k]] || "").trim() : "";
    const st = normStatus(g("status")), date = parseDate(g("date")), updated = parseDate(g("updated")) || date;
    const role = g("role") === "-" ? "" : g("role");
    return {
      id: n, company: g("company"), role, docsRaw: g("docs"), channel: normChannel(g("channel")), source: normSource(g("source")),
      statusRaw: g("status"), status: st.key, statusLabel: st.label, date, updated,
      age: date ? Math.round((t0 - date) / DAY) : null, sinceUpdate: updated ? Math.round((t0 - updated) / DAY) : null,
      location: g("location"), workMode: g("workMode"), jobType: g("jobType"), priority: g("priority"), link: g("link"),
      contact: g("contact"), salary: g("salary"), notes: g("notes"),
      cluster: g("field") || cluster(role + " " + g("company")),
      docs: DOCS.filter(([, re]) => re.test(g("docs"))).map(([d]) => d)
    };
  });
}

async function fetchAll(sheetUrl) {
  const { id } = sheetParts(sheetUrl);
  if (!id) throw new Error("Link Google Sheet tidak valid.");
  let profile = {}, apps;
  const [pr, lr] = await Promise.allSettled([fetchTab(id, "Profil"), fetchTab(id, "Lamaran")]);
  if (lr.status === "rejected") throw lr.reason;
  try { apps = toApps(lr.value); }
  catch (e) { apps = toApps(await fetchTab(id)); } // sheet lama tanpa tab "Lamaran"
  if (pr.status === "fulfilled" && pr.value.some(r => /target posisi|jurusan|deskripsi diri/i.test(r[0] || ""))) profile = parseProfile(pr.value);
  return { profile, apps };
}

/* ---------- Analisis ---------- */
const RESPONDED = ["tes", "hr", "user", "offer", "diterima", "ditolak"];
function analyze(apps, profile) {
  const t0 = today0(), N = apps.length;
  const dated = apps.filter(a => a.date).sort((a, b) => a.date - b.date);
  const first = dated[0]?.date;
  const spanDays = first ? Math.max(1, Math.round((t0 - first) / DAY) + 1) : 1;
  const week = apps.filter(a => a.age !== null && a.age >= 0 && a.age < 7).length, prevWeek = apps.filter(a => a.age >= 7 && a.age < 14).length;
  const dayCounts = {}; dated.forEach(a => { const k = +a.date; dayCounts[k] = (dayCounts[k] || 0) + 1; });
  let streak = 0; { let d = new Date(t0); if (!dayCounts[+d]) d = new Date(+d - DAY); while (dayCounts[+d]) { streak++; d = new Date(+d - DAY); } }
  const active14 = Object.keys(dayCounts).filter(k => (t0 - k) / DAY < 14).length;

  const sent = apps.filter(a => a.status !== "draft");
  const responded = sent.filter(a => RESPONDED.includes(a.status));
  const interviews = sent.filter(a => ["hr", "user", "offer", "diterima"].includes(a.status));
  const rejected = sent.filter(a => a.status === "ditolak"), ghosted = sent.filter(a => a.status === "ghost");
  const waiting = sent.filter(a => a.status === "terkirim");
  const followUp = waiting.filter(a => a.sinceUpdate !== null && a.sinceUpdate >= 7 && a.sinceUpdate < 21);
  const cold = waiting.filter(a => a.sinceUpdate !== null && a.sinceUpdate >= 21);
  const reached = k => sent.filter(a => STAGE_RANK[a.status] >= STAGE_RANK[k] || (a.status === "ditolak" && k === "terkirim") || (a.status === "ghost" && k === "terkirim")).length;

  const count = (arr, f) => { const m = {}; arr.forEach(a => [].concat(f(a)).forEach(v => { if (v) m[v] = (m[v] || 0) + 1; })); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const channels = count(apps, a => a.channel), sources = count(apps, a => a.source), clusters = count(apps, a => a.cluster), docs = count(apps, a => a.docs);
  const sourceEff = sources.filter(([s]) => s !== "Tidak dicatat").map(([s, n]) => {
    const g = sent.filter(a => a.source === s && (a.age === null || a.age >= 10));
    return { s, n, mature: g.length, resp: g.filter(a => RESPONDED.includes(a.status)).length };
  });
  const mature = sent.filter(a => a.age === null || a.age >= 10).length;
  const respRate = pct(responded.length, sent.length), intRate = pct(interviews.length, sent.length);

  const realSources = sources.filter(([s]) => s !== "Tidak dicatat").length;
  const s_momentum = clamp(week / profile.weekly);
  const s_konsist = clamp(active14 / Math.min(10, spanDays));
  const s_divers = clamp((Math.min(Math.max(realSources, channels.length), 4) / 4) * .5 + (Math.min(clusters.length, 3) / 3) * .5);
  const s_konv = mature < 5 ? .5 : clamp(respRate / 25);
  const score = Math.round((s_momentum * .3 + s_konsist * .2 + s_divers * .2 + s_konv * .3) * 100);
  return { N, first, spanDays, week, prevWeek, streak, active14, dayCounts, sent, responded, interviews, rejected, ghosted, waiting, followUp, cold,
    reached, channels, sources, realSources, sourceEff, clusters, docs, respRate, intRate, mature, score,
    parts: { s_momentum, s_konsist, s_divers, s_konv }, perDay: dated.length ? dated.length / spanDays : 0 };
}

function buildInsights(A, p) {
  const out = [], fmt = n => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });
  if (A.week >= p.weekly) out.push({ t: "good", tag: "Momentum", h: `Target minggu ini tercapai: ${A.week} lamaran.`, p: `Ritmemu ${fmt(A.perDay)} lamaran per hari. Sekarang alihkan sebagian energi ke kualitas: sesuaikan CV untuk posisi prioritas.` });
  else out.push({ t: A.week >= p.weekly / 2 ? "info" : "warn", tag: "Momentum", h: `${A.week} dari ${p.weekly} lamaran minggu ini.`, p: `Kurang ${p.weekly - A.week} lagi. Dengan ritme ${fmt(A.perDay)}/hari, sisihkan blok waktu tetap (mis. 45 menit tiap pagi) supaya jumlahnya konsisten.` });
  if (A.mature < 5) out.push({ t: "info", tag: "Konversi", h: "Masih terlalu dini menilai tingkat respon.", p: `HR biasanya merespon dalam 1–3 minggu. Baru ${A.sent.length} lamaran terkirim; angka respon lebih bermakna setelah ±10 lamaran berumur di atas 10 hari.` });
  else if (A.respRate < 10) out.push({ t: "bad", tag: "Konversi", h: `Tingkat respon ${A.respRate}%, di bawah rata-rata.`, p: "Rata-rata pelamar mendapat respon dari 10–20% lamaran. Revisi CV agar memuat kata kunci dari deskripsi lowongan, tambahkan hasil terukur, dan prioritaskan posisi yang syaratnya paling cocok." });
  else out.push({ t: "good", tag: "Konversi", h: `Tingkat respon ${A.respRate}%, interview ${A.intRate}%.`, p: "CV-mu sudah lolos screening di sebagian perusahaan. Fokus berikutnya: siapkan 5 cerita STAR (Situasi, Tugas, Aksi, Hasil) untuk interview." });
  if (A.followUp.length) out.push({ t: "warn", tag: "Follow-up", h: `${A.followUp.length} lamaran menunggu lebih dari seminggu.`, p: `${A.followUp.slice(0, 3).map(a => a.company).join(", ")}${A.followUp.length > 3 ? " dan lainnya" : ""}. Kirim email follow-up singkat; klik barisnya di Tracker untuk contoh pesan.` });
  if (A.cold.length) out.push({ t: "bad", tag: "Dingin", h: `${A.cold.length} lamaran tanpa kabar lebih dari 3 minggu.`, p: "Ubah statusnya jadi “Tidak ada kabar” di sheet supaya pipeline tetap akurat, lalu fokus ke lowongan baru." });
  // Sumber lowongan
  const best = A.sourceEff.filter(x => x.mature >= 3).sort((a, b) => b.resp / b.mature - a.resp / a.mature)[0];
  if (best && best.resp) out.push({ t: "good", tag: "Sumber terbaik", h: `${best.s} paling sering membalas.`, p: `${best.resp} dari ${best.mature} lamaran via ${best.s} mendapat respon. Prioritaskan portal ini dan aktifkan notifikasi lowongannya.` });
  else if (A.realSources < 2) out.push({ t: "warn", tag: "Sumber", h: A.realSources ? `Lowongan baru datang dari ${A.sources[0][0]}.` : "Sumber lowongan belum dicatat.", p: A.realSources ? "Tambah 2–3 portal lain (LinkedIn, Glints, JobStreet, Karirhub Kemnaker) dan minta referral dari kenalan; referral punya peluang interview jauh lebih tinggi." : "Isi kolom Sumber Lowongan di sheet (LinkedIn, Glints, Instagram, dll.) supaya dashboard bisa menghitung portal mana yang paling efektif." });
  else out.push({ t: "good", tag: "Sumber", h: `${A.realSources} sumber lowongan aktif.`, p: "Variasi sumber membantu menjangkau lebih banyak rekruter. Setelah ada respon, bagian ini akan menunjukkan portal yang paling efektif." });
  // Bidang & pendidikan
  const [topC, topCn] = A.clusters[0] || [];
  const edu = M.eduInfo(p.major, p.eduLevel);
  if (edu.label && p.major) {
    const fit = A.clusters.filter(([c]) => edu.roles.some(r => cluster(r) === c)).reduce((s, [, n]) => s + n, 0);
    out.push({ t: "info", tag: "Pendidikan", h: `${pct(fit, A.N)}% lamaran sejalan dengan jurusan ${p.major}.`, p: `Posisi yang biasanya cocok untuk ${edu.label}: ${edu.roles.slice(0, 4).join(", ")}. Lihat bagian Lowongan untuk rekomendasi lengkap.` });
  } else out.push({ t: "info", tag: "Pendidikan", h: "Lengkapi jurusan di tab Profil.", p: "Dengan jurusan dan deskripsi diri, dashboard bisa menyarankan posisi yang sesuai latar belakangmu dan mencocokkan lowongan baru secara otomatis." });
  if (topC) {
    const share = pct(topCn, A.N);
    out.push({ t: share > 70 ? "warn" : "info", tag: "Fokus bidang", h: share > 70 ? `${share}% lamaran di ${topC}.` : `Lamaranmu tersebar di ${A.clusters.length} bidang.`,
      p: share > 70 ? `Bidang tetangga seperti ${(CLUSTERS.find(c => c.name === topC)?.related || []).slice(1, 3).join(" atau ")} punya syarat serupa dan bisa memperluas peluang.`
        : `Terbanyak: ${A.clusters.slice(0, 3).map(([n, c]) => `${n} (${c})`).join(", ")}. Pilih 1–2 bidang utama agar CV dan portofolio lebih tajam.` });
  }
  out.push({ t: "info", tag: "Dokumen", h: "Siapkan paket dokumen siap kirim.", p: `Paling sering diminta: ${A.docs.slice(0, 4).map(([d, c]) => `${d} (${c}×)`).join(", ") || "—"}.${A.docs.find(d => d[0] === "Portofolio") ? " Buat portofolio PDF ringkas 5–8 halaman." : ""}${A.docs.find(d => d[0] === "Tes / Assessment") ? " Ada tes keterampilan; latih kecepatan mengetik & Excel dasar." : ""}` });
  if (!p.about) out.push({ t: "warn", tag: "Profil", h: "Deskripsi diri masih kosong.", p: "Tulis 3–6 kalimat di tab Profil. Deskripsi ini dipakai untuk menilai seberapa cocok tiap lowongan baru dengan dirimu." });
  if (A.streak >= 3) out.push({ t: "good", tag: "Konsistensi", h: `${A.streak} hari berturut-turut melamar.`, p: "Konsistensi adalah prediktor terbaik keberhasilan mencari kerja. Jaga streak ini, tapi beri jeda sehari tiap minggu." });
  return out;
}
function buildActions(A, p, topJobs) {
  const acts = [], need = Math.max(0, p.weekly - A.week);
  if (need) acts.push(`Kirim <b>${need} lamaran lagi</b> minggu ini untuk mencapai target ${p.weekly}.`);
  topJobs.slice(0, 2).forEach(j => acts.push(`Lamar <b>${esc(j.title)}</b> di ${esc(j.company)} (cocok ${j.match}%) <a href="${esc(j.url)}" target="_blank" rel="noopener">buka ↗</a>`));
  A.followUp.slice(0, 3).forEach(a => acts.push(`Follow-up ke <b>${esc(a.company)}</b> (${esc(a.role || "posisi")}), sudah ${a.sinceUpdate} hari.`));
  if (!p.about || !p.major) acts.push("Lengkapi <b>jurusan</b> dan <b>deskripsi diri</b> di tab Profil supaya rekomendasi lebih akurat.");
  if (A.realSources < 3) acts.push("Coba satu sumber baru: LinkedIn, Glints, atau minta referral dari 2 kenalan.");
  acts.push("Perbarui CV dengan 2–3 kata kunci dari lowongan yang paling kamu incar.");
  if (A.interviews.length) acts.push("Latih jawaban interview dengan metode STAR untuk proses yang sedang berjalan.");
  return acts.slice(0, 6);
}

/* ---------- Lowongan ---------- */
function suggestRoles(apps, p) {
  const base = M.list(p.roles), edu = M.eduInfo(p.major, p.eduLevel).roles;
  const fromApps = [...new Set(apps.map(a => a.role).filter(Boolean).map(r => r.replace(/\s*\(.*?\)\s*/g, "").split("/")[0].trim()))].slice(0, 4);
  const related = [], cl = {};
  apps.forEach(a => cl[a.cluster] = (cl[a.cluster] || 0) + 1);
  Object.entries(cl).sort((a, b) => b[1] - a[1]).slice(0, 2).forEach(([n]) => (CLUSTERS.find(c => c.name === n)?.related || []).forEach(r => related.push(r)));
  const seen = new Set(), out = [];
  [...base.map(r => ({ r, s: "profil" })), ...edu.map(r => ({ r, s: "jurusan" })), ...fromApps.map(r => ({ r, s: "tracker" })), ...related.map(r => ({ r, s: "saran" }))]
    .forEach(x => { const k = x.r.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(x); } });
  return out.slice(0, 12);
}
function portals(role, loc, level) {
  const k = encodeURIComponent(role), l = encodeURIComponent(loc || "Indonesia");
  const slug = s => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const fresh = /fresh|kurang/i.test(level || "") || !level;
  const exp = fresh ? "&f_E=1%2C2" : "&f_E=2%2C3%2C4";
  return [
    { name: "Google Lowongan", sub: "Agregat semua portal", url: `https://www.google.com/search?q=${encodeURIComponent(`lowongan ${role}${fresh ? " fresh graduate" : ""} ${loc || ""}`)}&ibp=htl;jobs`, feature: true },
    { name: "LinkedIn", sub: "7 hari terakhir", url: `https://www.linkedin.com/jobs/search/?keywords=${k}&location=${l}&f_TPR=r604800${exp}` },
    { name: "JobStreet", sub: "Diposting ≤ 7 hari", url: `https://id.jobstreet.com/id/${slug(role)}-jobs${loc ? `/in-${slug(loc)}` : ""}?daterange=7` },
    { name: "Glints", sub: "Update minggu ini", url: `https://glints.com/id/opportunities/jobs/explore?keyword=${k}&locationName=${l}&lastUpdated=PAST_WEEK` },
    { name: "Indeed", sub: "Diposting ≤ 7 hari", url: `https://id.indeed.com/jobs?q=${k}&l=${l}&fromage=7` },
    { name: "Karirhub Kemnaker", sub: "Lowongan resmi pemerintah", url: `https://karirhub.kemnaker.go.id/lowongan-dalam-negeri/lowongan?keyword=${k}` }
  ];
}
function scoredJobs() {
  const T = M.profileTerms(state.profile);
  const applied = new Set(state.apps.map(a => (a.company + "|" + a.role).toLowerCase()));
  return (state.feed?.jobs || []).map(j => { const r = M.scoreJob(j, T); return { ...j, match: r.score, reasons: r.reasons, applied: applied.has((j.company + "|" + j.title).toLowerCase()) }; })
    .sort((a, b) => b.match - a.match || new Date(b.postedAt || 0) - new Date(a.postedAt || 0));
}

/* ---------- Render ---------- */
let state = { apps: [], A: null, profile: { weekly: 10 }, sheet: loadSheetUrl(), feed: null, sort: { k: "date", asc: false }, role: null, feedShown: 12 };

function countUp(el, to, dur = 1400, suffix = "") {
  const t0 = performance.now();
  const step = t => { const k = clamp((t - t0) / dur), e = 1 - Math.pow(1 - k, 4); el.textContent = Math.round(to * e) + suffix; if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function onVisible(el, fn) {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { fn(); io.disconnect(); } }), { threshold: .25 });
  io.observe(el);
}

function renderAll() {
  const { apps, profile: p } = state, A = state.A = analyze(apps, p);
  $("#heroName").textContent = p.name || "kamu";
  $("#heroLede").textContent = A.N
    ? `${A.N} lamaran tercatat sejak ${fmtDate(A.first, { day: "numeric", month: "long" })}. ${A.waiting.length} masih menunggu kabar, ${A.interviews.length} sudah sampai tahap interview.`
    : "Belum ada lamaran di sheet. Tambahkan baris pertamamu, lalu tekan Sinkron.";
  $("#heroStats").innerHTML = [[A.N, "Total lamaran"], [A.week, "Minggu ini"], [A.streak, "Hari beruntun"], [A.score, "Skor Seeking"]]
    .map(([v, l]) => `<div class="hstat"><b data-v="${v}">0</b><span>${l}</span></div>`).join("");
  $$("#heroStats b").forEach(b => countUp(b, +b.dataset.v));
  const trend = A.week - A.prevWeek;
  $("#kpis").innerHTML = [
    [A.N, "Total lamaran", `${A.spanDays} hari mencari`],
    [A.week, "7 hari terakhir", trend === 0 ? "sama dengan minggu lalu" : `${trend > 0 ? "+" : ""}${trend} vs minggu lalu`],
    [A.respRate, "Tingkat respon", A.mature < 5 ? "masih terlalu dini" : `${A.responded.length} perusahaan merespon`, "%"],
    [A.waiting.length, "Menunggu kabar", `${A.followUp.length} perlu follow-up`],
    [A.interviews.length, "Tahap interview", `${A.rejected.length} ditolak · ${A.ghosted.length} tanpa kabar`]
  ].map(([v, l, s, suf = ""]) => `<div class="kpi reveal"><b data-v="${v}" data-s="${suf}">0${suf}</b><span>${l}</span><small>${s}</small></div>`).join("");
  $$("#kpis b").forEach(b => onVisible(b, () => countUp(b, +b.dataset.v, 1400, b.dataset.s)));
  renderPace(A); renderRing(A, p); renderFunnel(A); renderBars(A);
  renderScore(A); renderLowongan(); renderInsights(A, p); renderTable(); renderProfile();
  observeReveals();
}

function renderPace(A) {
  const t0 = today0(), days = 21, vals = [];
  for (let i = days - 1; i >= 0; i--) { const d = new Date(+t0 - i * DAY); vals.push({ d, v: A.dayCounts[+d] || 0 }); }
  const max = Math.max(1, ...vals.map(x => x.v)), el = $("#paceChart");
  el.innerHTML = vals.map((x, i) => `<div class="b ${x.v ? "" : "zero"} ${i === days - 1 ? "today" : ""}" data-h="${x.v / max * 100}" data-t="${fmtDate(x.d, { day: "numeric", month: "short" })}: ${x.v} lamaran"></div>`).join("");
  const ax = el.nextElementSibling?.classList.contains("spark-axis") ? el.nextElementSibling : el.insertAdjacentElement("afterend", Object.assign(document.createElement("div"), { className: "spark-axis" }));
  ax.innerHTML = `<span>${fmtDate(vals[0].d, { day: "numeric", month: "short" })}</span><span>puncak ${max}/hari</span><span>Hari ini</span>`;
  onVisible(el, () => $$(".b", el).forEach((b, i) => setTimeout(() => b.style.height = b.dataset.h + "%", i * 30)));
}
function renderRing(A, p) {
  const r = 62, C = 2 * Math.PI * r, k = clamp(A.week / p.weekly);
  $("#targetRing").innerHTML = `<svg viewBox="0 0 150 150"><circle class="ring-bg" cx="75" cy="75" r="${r}" fill="none" stroke-width="12"/>
    <circle class="ring-fg" cx="75" cy="75" r="${r}" fill="none" stroke-width="12" stroke-dasharray="${C}" stroke-dashoffset="${C}" transform="rotate(-90 75 75)"/>
    <text x="75" y="83" text-anchor="middle" font-size="28" font-weight="700" font-family="Inter Tight">${pct(A.week, p.weekly)}%</text></svg>
    <p><big>${A.week}/${p.weekly}</big>lamaran dalam 7 hari terakhir.<br><span class="muted">${A.week >= p.weekly ? "Target tercapai ✦" : `Kurang ${p.weekly - A.week} lagi.`}</span></p>`;
  onVisible($("#targetRing"), () => $("#targetRing .ring-fg").style.strokeDashoffset = C * (1 - k));
}
function renderFunnel(A) {
  const total = A.sent.length || 1;
  const steps = [["Terkirim", "terkirim"], ["Tes / Assessment", "tes"], ["Interview HR", "hr"], ["Interview User", "user"], ["Offer", "offer"], ["Diterima", "diterima"]];
  $("#funnel").innerHTML = steps.map(([l, k]) => { const n = A.reached(k); return `<div class="fstep"><span class="lbl">${l}</span><div class="track"><div class="fill" data-w="${n / total * 100}"></div></div><span class="num">${n}<small>${pct(n, total)}%</small></span></div>`; }).join("")
    + `<p class="muted small" style="margin-top:10px">Ditolak: ${A.rejected.length} · Tidak ada kabar: ${A.ghosted.length} · Menunggu: ${A.waiting.length}. Tahap dihitung kumulatif.</p>`;
  onVisible($("#funnel"), () => $$("#funnel .fill").forEach((f, i) => setTimeout(() => f.style.width = Math.max(f.dataset.w, f.dataset.w > 0 ? 1.5 : 0) + "%", i * 120)));
}
function hbars(sel, data, total) {
  const max = Math.max(1, ...data.map(d => d[1]));
  $(sel).innerHTML = data.length ? data.slice(0, 6).map(([n, c]) => `<div class="hb"><span>${esc(n)}</span><b>${c}<span class="muted"> · ${pct(c, total)}%</span></b><div class="t"><i data-w="${c / max * 100}"></i></div></div>`).join("") : `<p class="muted">Belum ada data.</p>`;
  onVisible($(sel), () => $$(sel + " i").forEach((f, i) => setTimeout(() => f.style.width = f.dataset.w + "%", i * 90)));
}
function renderBars(A) { hbars("#sourceChart", A.sources, A.N); hbars("#channelChart", A.channels, A.N); hbars("#clusterChart", A.clusters, A.N); hbars("#docChart", A.docs, A.N); }
function renderScore(A) {
  const lbl = A.score >= 75 ? "Sangat baik, terus jaga ritmenya." : A.score >= 55 ? "On track, ada ruang untuk naik." : A.score >= 35 ? "Mulai panas, perlu dorongan konsistensi." : "Baru mulai, bangun momentum dulu.";
  const parts = [["Momentum", A.parts.s_momentum], ["Konsistensi", A.parts.s_konsist], ["Diversifikasi", A.parts.s_divers], ["Konversi", A.parts.s_konv]];
  $("#score").innerHTML = `<div class="score-num"><span data-v="${A.score}">0</span><sup>/100</sup></div>
    <div class="score-txt"><h3>Skor Seeking: ${lbl}</h3><p class="muted">Gabungan ritme 7 hari terhadap target, konsistensi harian, variasi bidang & sumber lowongan, dan tingkat respon perusahaan.</p>
    <div class="score-bars">${parts.map(([n, v]) => `<div>${n} · ${Math.round(v * 100)}<span><i data-w="${v * 100}"></i></span></div>`).join("")}</div></div>`;
  onVisible($("#score"), () => { countUp($("#score [data-v]"), A.score, 1800); $$("#score i").forEach(i => i.style.width = i.dataset.w + "%"); });
}
function renderInsights(A, p) {
  $("#insights").innerHTML = buildInsights(A, p).map(x => `<article class="ins ${x.t} reveal"><span class="tag">${x.tag}</span><h4>${esc(x.h)}</h4><p>${esc(x.p)}</p></article>`).join("");
  const top = scoredJobs().filter(j => !j.applied && j.match >= 50);
  $("#actionList").innerHTML = buildActions(A, p, top).map(a => `<li><span>${a}</span></li>`).join("");
}

function renderTable() {
  const q = $("#q").value.toLowerCase(), fs = $("#fStatus").value, fc = $("#fChannel").value;
  const fill = (sel, vals, cur) => { const s = $(sel), first = s.options[0].outerHTML; s.innerHTML = first + vals.map(v => `<option ${v === cur ? "selected" : ""}>${esc(v)}</option>`).join(""); };
  fill("#fStatus", [...new Set(state.apps.map(a => a.statusLabel))], fs);
  fill("#fChannel", [...new Set(state.apps.map(a => a.source))], fc);
  const { k, asc } = state.sort;
  const rows = state.apps.filter(a => (!q || (a.company + " " + a.role).toLowerCase().includes(q)) && (!fs || a.statusLabel === fs) && (!fc || a.source === fc))
    .sort((a, b) => { let x = a[k], y = b[k]; if (k === "date") { x = +x || 0; y = +y || 0; } if (k === "status") { x = STAGE_RANK[a.status]; y = STAGE_RANK[b.status]; }
      return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1); });
  $("#rows").innerHTML = rows.map(a => {
    const ageCls = a.status === "terkirim" && a.sinceUpdate >= 21 ? "age-old" : a.status === "terkirim" && a.sinceUpdate >= 7 ? "age-warn" : "";
    return `<tr data-id="${a.id}"><td>${esc(a.company)}</td><td>${esc(a.role || "—")}</td><td>${esc(a.cluster)}</td><td>${esc(a.source)}</td>
      <td><span class="pill s-${a.status}">${a.statusLabel}</span></td><td>${fmtDate(a.date)}</td>
      <td class="${ageCls}">${a.age === null ? "—" : a.age === 0 ? "hari ini" : a.age + " hr"}</td></tr>`;
  }).join("");
  $("#emptyRows").hidden = rows.length > 0;
  $$(".tbl th").forEach(th => { th.classList.toggle("sorted", th.dataset.k === k); th.classList.toggle("asc", th.dataset.k === k && asc); });
  const { id } = sheetParts(state.sheet); $("#openSheet").href = id ? `https://docs.google.com/spreadsheets/d/${id}/edit#gid=0` : "#";
}

function openDrawer(a) {
  let tip;
  if (a.status === "terkirim" && a.sinceUpdate >= 21) tip = ["Saatnya move on", "Sudah lebih dari 3 minggu tanpa kabar. Jika satu follow-up belum dibalas, ubah status jadi “Tidak ada kabar” dan fokus ke lowongan baru."];
  else if (a.status === "terkirim" && a.sinceUpdate >= 7) tip = ["Kirim follow-up", `Contoh: “Selamat siang, saya ${state.profile.name || "[nama]"}, pelamar posisi ${a.role || "[posisi]"} yang mengirim lamaran pada ${fmtDate(a.date, { day: "numeric", month: "long" })}. Saya ingin menanyakan perkembangan proses seleksi. Terima kasih.”`];
  else if (a.status === "terkirim") tip = ["Tunggu dulu", "Lamaran masih baru. Sambil menunggu, pelajari profil perusahaan dan siapkan jawaban “Kenapa ingin bekerja di sini?”."];
  else if (a.status === "tes") tip = ["Persiapan tes", "Latih soal sejenis dan pastikan koneksi/perangkat siap. Kerjakan di jam ketika kamu paling fokus."];
  else if (["hr", "user"].includes(a.status)) tip = ["Persiapan interview", "Siapkan 3–5 cerita STAR, riset produk/layanan perusahaan, dan 2 pertanyaan untuk pewawancara."];
  else if (a.status === "ditolak") tip = ["Ambil pelajarannya", "Minta feedback singkat bila memungkinkan. Penolakan itu normal; rata-rata butuh puluhan lamaran untuk satu offer."];
  else if (a.status === "ghost") tip = ["Lanjut ke berikutnya", "Tidak ada kabar bukan cerminan kemampuanmu. Simpan kontak perusahaan ini untuk lowongan berikutnya."];
  else if (a.status === "draft") tip = ["Selesaikan lamaran", "Siapkan dokumen yang diminta lalu kirim secepatnya; lowongan baru biasanya ramai pelamar di minggu pertama."];
  else tip = ["Selamat!", "Pelajari detail offer (gaji, benefit, masa percobaan) sebelum menerima."];
  const row = (k, v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : "";
  $("#drawerBody").innerHTML = `<p class="muted small">${esc(a.cluster)}${a.priority ? ` · Prioritas ${esc(a.priority)}` : ""}</p><h3 id="dTitle">${esc(a.company)}</h3><p>${esc(a.role || "—")}</p>
    <dl><dt>Status</dt><dd><span class="pill s-${a.status}">${a.statusLabel}</span></dd>
    ${row("Tanggal daftar", fmtDate(a.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}
    ${row("Update terakhir", a.updated ? `${fmtDate(a.updated, { day: "numeric", month: "long" })} (${a.sinceUpdate} hari lalu)` : "")}
    ${row("Sumber", esc(a.source))}${row("Cara melamar", esc(a.channel))}${row("Dokumen", esc(a.docsRaw))}
    ${row("Lokasi", esc([a.location, a.workMode, a.jobType].filter(Boolean).join(" · ")))}${row("Gaji", esc(a.salary))}${row("Kontak HR", esc(a.contact))}
    ${row("Lowongan", a.link ? `<a href="${esc(a.link)}" target="_blank" rel="noopener">Buka link ↗</a>` : "")}${row("Catatan", esc(a.notes))}</dl>
    <div class="tip"><b>${tip[0]}</b>${esc(tip[1])}</div>`;
  $("#drawer").hidden = false; $("#drawerClose").focus();
}

function renderLowongan() {
  const p = state.profile, edu = M.eduInfo(p.major, p.eduLevel);
  // Kartu pendidikan
  $("#eduCard").innerHTML = edu.label
    ? `<div><span class="k">Rekomendasi sesuai pendidikan</span><h4>${esc([p.eduLevel, p.major].filter(Boolean).join(" ") || edu.label)}</h4>
        <p>${p.school ? esc(p.school) + ". " : ""}Lulusan ${esc(edu.label)} biasanya cocok untuk posisi di samping. Klik untuk mencari lowongannya.</p></div>
       <div class="roles">${edu.roles.map(r => `<button type="button" data-r="${esc(r)}">${esc(r)} →</button>`).join("")}</div>`
    : `<div><span class="k">Rekomendasi sesuai pendidikan</span><h4>Isi pendidikan & jurusan di tab Profil.</h4>
        <p>Dashboard akan menyarankan posisi yang sesuai latar belakangmu, dan memakai deskripsi dirimu untuk menilai tiap lowongan baru.</p></div>
       <div class="roles"><a class="btn-pill" href="${profileUrl()}" target="_blank" rel="noopener">Buka tab Profil ↗</a></div>`;
  renderFeed();
  renderJobs();
}
function renderFeed() {
  const f = state.feed, all = scoredJobs(), src = $("#fSource").value, min = +$("#fMin").value;
  const sources = [...new Set(all.map(j => j.via || j.source))].sort();
  $("#fSource").innerHTML = `<option value="">Semua portal</option>` + sources.map(s => `<option ${s === src ? "selected" : ""}>${esc(s)}</option>`).join("");
  const list = all.filter(j => (!src || (j.via || j.source) === src) && j.match >= min);
  if (!f || !f.jobs?.length) {
    $("#feedMeta").textContent = f?.generatedAt ? `Terakhir diperbarui ${new Date(f.generatedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}` : "";
    $("#feed").innerHTML = `<div class="feed-empty"><h4>Feed lowongan otomatis belum aktif.</h4><p class="muted">Lowongan dari LinkedIn, Glints, Indeed, dan portal lain akan muncul di sini dan diperbarui otomatis setiap 8 jam setelah kunci API job search dipasang di repo. Sementara itu, pakai pencarian langsung di bawah.</p></div>`;
    $("#moreJobs").hidden = true; return;
  }
  $("#feedMeta").textContent = `${f.jobs.length} lowongan terkumpul · diperbarui otomatis ${new Date(f.generatedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })} · skor dihitung dari target posisi, jurusan, skill, deskripsi diri, dan lokasi di tab Profil`;
  const shown = list.slice(0, state.feedShown);
  $("#feed").innerHTML = shown.length ? shown.map(j => `<a class="jc" href="${esc(j.url)}" target="_blank" rel="noopener">
      <div class="m" style="--p:${j.match}"><span>${j.match}%</span></div>
      <div><h4>${esc(j.title)}</h4><p class="co">${esc(j.company || "—")} · ${esc(j.location || "Indonesia")}</p>
      <p class="why">${j.reasons.length ? "Cocok karena " + esc(j.reasons.join(", ")) : "Kecocokan rendah dengan profilmu."}</p>
      <div class="tags"><span class="src">${esc(j.via || j.source)}</span>${j.postedAt ? `<span>${ago(j.postedAt)}</span>` : ""}${j.type ? `<span>${esc(j.type)}</span>` : ""}${j.remote ? "<span>Remote</span>" : ""}${j.applied ? "<span>Sudah dilamar</span>" : ""}</div></div></a>`).join("")
    : `<div class="feed-empty"><h4>Belum ada yang cocok dengan filter ini.</h4><p class="muted">Turunkan batas kecocokan atau tambah target posisi di tab Profil.</p></div>`;
  $("#moreJobs").hidden = list.length <= state.feedShown;
}
function ago(iso) {
  const d = Math.round((Date.now() - new Date(iso)) / DAY);
  return d <= 0 ? "hari ini" : d === 1 ? "kemarin" : `${d} hari lalu`;
}
function renderJobs() {
  const p = state.profile, list = suggestRoles(state.apps, p);
  if (!state.role || !list.find(x => x.r === state.role)) state.role = list[0]?.r || "Admin";
  const loc = M.list(p.location)[0] || "";
  $("#roleChips").innerHTML = list.map(x => `<button class="chip ${x.r === state.role ? "on" : ""}" data-r="${esc(x.r)}" title="Dari ${x.s}">${x.s === "saran" || x.s === "jurusan" ? "✦ " : ""}${esc(x.r)}</button>`).join("");
  $("#jobs").innerHTML = portals(state.role, loc, p.level).map((j, i) =>
    `<a class="job card ${j.feature ? "feature" : ""} reveal in" style="transition-delay:${i * 60}ms" href="${j.url}" target="_blank" rel="noopener">
      <div><div class="portal"><span>${j.name}</span><span>${String(i + 1).padStart(2, "0")}</span></div>
      <h4>${esc(state.role)}</h4><p>${esc(loc || "Indonesia")} · ${j.sub}</p></div>
      <div class="go">Lihat lowongan terbaru <span>→</span></div></a>`).join("");
}
function profileUrl() { const { id } = sheetParts(state.sheet); return id ? `https://docs.google.com/spreadsheets/d/${id}/edit#gid=101` : "#"; }
function renderProfile() {
  const p = state.profile, f = $("#profileForm");
  const item = (k, v, cls = "") => `<div class="${cls}"><dt>${k}</dt><dd class="${v ? (cls.includes("about") ? "about" : "") : "empty"}">${v ? esc(v) : "belum diisi"}</dd></div>`;
  $("#profileView").innerHTML = [
    item("Nama", p.name), item("Lokasi dicari", p.location), item("Level pengalaman", p.level),
    item("Pendidikan", [p.eduLevel, p.major].filter(Boolean).join(" ")), item("Institusi", [p.school, p.gradYear].filter(Boolean).join(", ")), item("Target / minggu", p.weekly ? p.weekly + " lamaran" : ""),
    item("Target posisi", p.roles, "wide"), item("Skill", p.skills, "wide"), item("Deskripsi diri", p.about, "wide about")
  ].join("");
  f.elements.sheet.value = state.sheet;
  $("#editProfile").href = profileUrl();
  $("#copyTemplate").href = `https://docs.google.com/spreadsheets/d/${TEMPLATE_ID}/copy`;
}

/* ---------- Visual & animasi ---------- */
function stars() {
  const c = $("#stars"), x = c.getContext("2d"); let W, H, S = [], dpr = Math.min(2, devicePixelRatio || 1);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const resize = () => { W = c.width = innerWidth * dpr; H = c.height = innerHeight * dpr;
    S = Array.from({ length: Math.round(innerWidth * innerHeight / 5200) }, () => ({ x: Math.random() * W, y: Math.random() * H * 1.6, r: Math.random() ** 3 * 9 * dpr + .6 * dpr, p: Math.random() * 6.28, s: .4 + Math.random() * 1.4, z: .2 + Math.random() * .8 })); };
  resize(); addEventListener("resize", resize);
  const draw = t => {
    x.clearRect(0, 0, W, H); const sy = scrollY * dpr;
    for (const s of S) {
      const y = ((s.y - sy * s.z * .35) % (H * 1.6) + H * 1.6) % (H * 1.6) - H * .3; if (y < -20 || y > H + 20) continue;
      const a = .35 + .65 * Math.abs(Math.sin(t / 1000 * s.s + s.p)), r = s.r * (.7 + .3 * a);
      x.globalAlpha = a * .9; x.fillStyle = "#f4f0e6";
      if (r > 3 * dpr) { x.beginPath(); x.moveTo(s.x, y - r); x.quadraticCurveTo(s.x, y, s.x + r * .22, y); x.quadraticCurveTo(s.x, y, s.x, y + r); x.quadraticCurveTo(s.x, y, s.x - r * .22, y); x.quadraticCurveTo(s.x, y, s.x, y - r); x.fill();
        x.beginPath(); x.moveTo(s.x - r * .7, y); x.quadraticCurveTo(s.x, y, s.x, y - r * .14); x.quadraticCurveTo(s.x, y, s.x + r * .7, y); x.quadraticCurveTo(s.x, y, s.x, y + r * .14); x.fill();
        x.globalAlpha = a * .25; x.beginPath(); x.arc(s.x, y, r * .35, 0, 6.28); x.fill(); }
      else { x.beginPath(); x.arc(s.x, y, r * .35, 0, 6.28); x.fill(); }
    }
    if (!reduce) requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
function introScroll() {
  const intro = $("#intro"), mega = $("#mega"), geo = $(".geo"), idx = $(".index"), frame = $("#frame"), hint = $(".scroll-hint"), kicker = $(".kicker");
  const chapters = $$(".chapter"), links = $$(".index li a");
  let ticking = false;
  // Intro ikut ter-scroll ke atas secara natural; hanya parallax halus (transform + opacity, tanpa zoom/layout)
  const update = () => {
    ticking = false;
    const y = scrollY, h = intro.offsetHeight, k = clamp(y / h);
    if (k < 1) {
      frame.style.transform = `translate3d(0,${(y * .45).toFixed(1)}px,0)`;
      frame.style.opacity = clamp(1 - k * 1.4).toFixed(3);
      const inner = `translate3d(0,${(-y * .1).toFixed(1)}px,0)`;
      mega.style.transform = inner; kicker.style.transform = inner;
      geo.style.transform = `translate3d(0,${(y * .25).toFixed(1)}px,0)`;
      geo.style.opacity = (1 - k * .9).toFixed(3);
    }
    hint.style.opacity = y > 20 ? 0 : .6;
    idx.classList.toggle("on", y > h * .6);
    let cur = null; for (const s of chapters) if (s.getBoundingClientRect().top < innerHeight * .4) cur = s.id;
    links.forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#" + cur));
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll); update();
}
// Scroll halus ber-inersia (Lenis); fallback ke scroll native bila CDN gagal atau reduced-motion
let lenis = null;
function smoothScroll() {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (window.Lenis && !reduce) {
    lenis = new Lenis({ duration: 1.15, easing: t => 1 - Math.pow(1 - t, 4), smoothWheel: true, wheelMultiplier: .9 });
    const raf = t => { lenis.raf(t); requestAnimationFrame(raf); }; requestAnimationFrame(raf);
  } else document.documentElement.style.scrollBehavior = "smooth";
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const t = a.getAttribute("href") === "#top" ? 0 : $(a.getAttribute("href")); if (t === null) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(t, { offset: t === 0 ? 0 : -70, duration: 1.6 });
    else if (t === 0) scrollTo({ top: 0 }); else t.scrollIntoView();
  });
}
function tear() {
  let d = "M0 80 L0 40", x = 0;
  while (x < 1440) { x += 8 + Math.random() * 26; d += ` L${Math.min(1440, x).toFixed(0)} ${(18 + Math.random() * 48).toFixed(0)}`; }
  $("#tearPath").setAttribute("d", d + " L1440 80 Z");
}
let revealIO;
function observeReveals() {
  revealIO = revealIO || new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); revealIO.unobserve(e.target); } }), { threshold: .12, rootMargin: "0px 0px -6% 0px" });
  $$(".reveal:not(.in)").forEach((el, i) => { el.style.transitionDelay = el.style.transitionDelay || `${(i % 4) * 70}ms`; revealIO.observe(el); });
}
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 3200); }

/* ---------- Alur utama ---------- */
async function loadFeed() {
  // raw.githubusercontent selalu memuat commit terbaru dari bot; fallback ke salinan di Pages
  const srcs = [FEED_URL, `data/jobs.json?_=${Date.now()}`];
  for (const u of srcs) {
    try { const r = await fetch(u, { cache: "no-store" }); if (r.ok) { state.feed = await r.json(); return; } } catch (e) {}
  }
  state.feed = null;
}
async function sync(showToast) {
  $("#refreshBtn").textContent = "↻ Memuat…";
  try {
    const [{ profile, apps }] = await Promise.all([fetchAll(state.sheet), loadFeed()]);
    state.apps = apps; state.profile = { weekly: 10, ...profile };
    renderAll();
    $("#syncStamp").textContent = `Sinkron ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`;
    if (showToast) toast(`✦ ${apps.length} lamaran & profil disinkronkan`);
  } catch (err) {
    console.error(err);
    state.apps = []; renderAll();
    $("#heroLede").textContent = err.message; toast(err.message);
  } finally { $("#refreshBtn").textContent = "↻ Sinkron"; }
}

function bind() {
  $("#refreshBtn").onclick = () => sync(true);
  $("#q").oninput = renderTable; $("#fStatus").onchange = renderTable; $("#fChannel").onchange = renderTable;
  $$(".tbl th").forEach(th => th.onclick = () => { const k = th.dataset.k; state.sort = { k, asc: state.sort.k === k ? !state.sort.asc : !["date", "age"].includes(k) }; renderTable(); });
  $("#rows").onclick = e => { const tr = e.target.closest("tr"); if (tr) openDrawer(state.apps.find(a => a.id === +tr.dataset.id)); };
  const close = () => $("#drawer").hidden = true;
  $("#drawerClose").onclick = close; $("#drawer").onclick = e => { if (e.target.id === "drawer") close(); };
  addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  $("#roleChips").onclick = e => { const b = e.target.closest(".chip"); if (b) { state.role = b.dataset.r; renderJobs(); } };
  $("#eduCard").onclick = e => {
    const b = e.target.closest("button[data-r]"); if (!b) return;
    state.role = b.dataset.r;
    const list = suggestRoles(state.apps, state.profile); if (!list.find(x => x.r === state.role)) state.role = list[0]?.r;
    renderJobs(); const t = $("#roleChips"); lenis ? lenis.scrollTo(t, { offset: -120 }) : t.scrollIntoView({ behavior: "smooth" });
  };
  $("#fSource").onchange = () => { state.feedShown = 12; renderFeed(); };
  $("#fMin").onchange = () => { state.feedShown = 12; renderFeed(); };
  $("#moreJobs").onclick = () => { state.feedShown += 12; renderFeed(); };
  $("#profileForm").onsubmit = e => {
    e.preventDefault();
    state.sheet = String(new FormData(e.target).get("sheet") || "").trim() || DEFAULT_SHEET;
    localStorage.setItem(STORE, JSON.stringify({ sheet: state.sheet }));
    history.replaceState(null, "", location.pathname + location.hash);
    state.role = null; sync(true);
  };
  $("#resetBtn").onclick = () => { localStorage.removeItem(STORE); history.replaceState(null, "", location.pathname); state.sheet = loadSheetUrl(); sync(true); };
  $("#shareBtn").onclick = async () => {
    const { id } = sheetParts(state.sheet), url = `${location.origin}${location.pathname}${id && state.sheet !== DEFAULT_SHEET ? `?sheet=${id}` : ""}`;
    try { await navigator.clipboard.writeText(url); toast("Link berbagi disalin ✦"); } catch { prompt("Salin link ini:", url); }
  };
}

function init() {
  const d = new Date(); $("#edition").textContent = `Edisi ${d.toLocaleDateString("id-ID", { month: "long" })} ’${String(d.getFullYear()).slice(2)}`;
  tear(); stars(); smoothScroll(); introScroll(); bind(); observeReveals();
  $$(".chap-head h2, .serif-xl").forEach(h => h.classList.add("reveal"));
  sync(false);
}
document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", init) : init();
})();
