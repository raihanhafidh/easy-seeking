/* Easy Seeking — dashboard lamaran kerja (vanilla JS, tanpa build step) */
(() => {
"use strict";

/* ---------- Konfigurasi bawaan ---------- */
const DEFAULT_SHEET = "https://docs.google.com/spreadsheets/d/1C8RtA9vxV0QVUxQ6MeEz0vMH1etwZIan3ADds_cWLBM/edit";
const DEFAULT_PROFILE = {
  name: "", location: "Yogyakarta", roles: "", skills: "",
  level: "fresh", weekly: 10, sheet: DEFAULT_SHEET
};
const STORE = "easy-seeking.profile.v1";
const DAY = 864e5;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/* ---------- Profil ---------- */
function loadProfile() {
  let p = { ...DEFAULT_PROFILE };
  try { Object.assign(p, JSON.parse(localStorage.getItem(STORE) || "{}")); } catch (e) {}
  const q = new URLSearchParams(location.search);
  if (q.get("sheet")) p.sheet = q.get("sheet").startsWith("http") ? q.get("sheet") : `https://docs.google.com/spreadsheets/d/${q.get("sheet")}/edit`;
  if (q.get("name")) p.name = q.get("name");
  if (q.get("loc")) p.location = q.get("loc");
  if (q.get("roles")) p.roles = q.get("roles");
  if (q.get("weekly")) p.weekly = +q.get("weekly") || p.weekly;
  p.weekly = +p.weekly || 10;
  return p;
}
function saveProfile(p) { localStorage.setItem(STORE, JSON.stringify(p)); }
function sheetParts(url) {
  const id = (String(url).match(/\/d\/([a-zA-Z0-9-_]+)/) || [])[1] || (/^[a-zA-Z0-9-_]{30,}$/.test(url) ? url : null);
  const gid = (String(url).match(/[#&?]gid=(\d+)/) || [])[1];
  return { id, gid };
}

/* ---------- Data ---------- */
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

const COLS = {
  company: /perusahaan|company|instansi|nama\s*pt/i,
  role: /posisi|role|jabatan|position/i,
  docs: /dokumen|berkas|document/i,
  channel: /cara|source|sumber|platform|via|channel/i,
  status: /keterangan|status|stage|tahap/i,
  date: /tanggal|date|last\s*activity|tgl/i,
  location: /lokasi|location|kota/i,
  salary: /gaji|salary/i,
  notes: /catatan|notes?|note/i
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
  { key: "ditolak", label: "Ditolak", re: /tolak|decline|reject|gagal|tidak lolos|not pass|failed/i },
  { key: "diterima", label: "Diterima", re: /diterima|accepted|hired|lolos akhir/i },
  { key: "offer", label: "Offer", re: /offer|penawaran/i },
  { key: "user", label: "Interview User", re: /user|final|direktur|director|interview 2/i },
  { key: "hr", label: "Interview HR", re: /hr|interview|wawancara|psikotes|psikotest/i },
  { key: "tes", label: "Tes / Assessment", re: /tes|test|assessment|ujian/i },
  { key: "draft", label: "Belum dikirim", re: /draft|belum|akan|plan|rencana/i },
  { key: "terkirim", label: "Terkirim", re: /.*/ }
];
const STAGE_RANK = { draft: 0, terkirim: 1, tes: 2, hr: 3, user: 4, offer: 5, diterima: 6, ditolak: -1 };
function normStatus(s) { s = String(s || ""); return STATUS.find(x => x.re.test(s)) || STATUS[STATUS.length - 1]; }

const CLUSTERS = [
  { name: "Customer Service", re: /customer|cs\b|support|service|call ?center|helpdesk/i, related: ["Customer Service", "Customer Support", "Admin Online Shop", "Customer Success"] },
  { name: "Admin & Operasional", re: /admin|administrasi|pengadministrasian|operasional|data entry|sekretaris|office|back ?office/i, related: ["Staf Administrasi", "Admin Marketplace", "Data Entry", "Admin Kantor"] },
  { name: "Konten & Kreatif", re: /content|konten|creator|social media|sosmed|desain|design|copywrit|video|kreatif|creative|strategist/i, related: ["Content Creator", "Social Media Specialist", "Copywriter", "Graphic Designer"] },
  { name: "Marketing", re: /marketing|ads|pemasaran|brand|digital|performance|e-?commerce|pr\b|communication|komunikasi/i, related: ["Digital Marketing", "Marketing Executive", "Performance Marketing", "Corporate Communication"] },
  { name: "Pendidikan", re: /guru|pengajar|tutor|teacher|pendidik|edukasi/i, related: ["Tutor", "Admin Sekolah", "Guru"] },
  { name: "Sales", re: /sales|account|business dev|penjualan/i, related: ["Sales Executive", "Account Executive"] },
  { name: "Keuangan", re: /finance|akunt|accounting|keuangan|kasir|pajak|tax/i, related: ["Staf Keuangan", "Admin Finance"] },
  { name: "HR", re: /\bhr\b|human|recruit|rekrut|people/i, related: ["HR Staff", "Recruiter"] },
  { name: "Program & Trainee", re: /program|trainee|pcpm|mt\b|management trainee|impact/i, related: ["Management Trainee"] }
];
function cluster(role) { const c = CLUSTERS.find(x => x.re.test(role || "")); return c ? c.name : "Lainnya"; }

const DOCS = [
  ["CV", /cv|resume|riwayat/i], ["Surat Lamaran", /surat lamaran|cover letter|lamaran kerja/i],
  ["Portofolio", /porto|portfolio/i], ["Pas Foto", /foto|photo/i], ["Tes / Assessment", /tes|test|assessment/i],
  ["Ijazah / Transkrip", /ijazah|transkrip|transcript/i], ["Sertifikat", /sertifikat|certificate/i], ["KTP / Identitas", /ktp|identitas/i]
];

function normChannel(s) {
  s = String(s || "").trim(); if (!s || s === "-") return "Tidak dicatat";
  if (/email|e-mail|surel/i.test(s)) return "Email";
  if (/linkedin/i.test(s)) return "LinkedIn";
  if (/glints/i.test(s)) return "Glints";
  if (/jobstreet/i.test(s)) return "JobStreet";
  if (/link|form|google form|submit/i.test(s)) return "Link / Form online";
  if (/website|web|career/i.test(s)) return "Website perusahaan";
  if (/walk|langsung|datang/i.test(s)) return "Datang langsung";
  if (/wa|whatsapp/i.test(s)) return "WhatsApp";
  if (/refer|teman|kenalan/i.test(s)) return "Referral";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function toApps(rows) {
  const hi = rows.findIndex(r => r.filter(c => Object.values(COLS).some(re => re.test(c))).length >= 2);
  if (hi < 0) throw new Error("Header kolom tidak ditemukan di sheet.");
  const head = rows[hi], idx = {};
  for (const [k, re] of Object.entries(COLS)) {
    const i = head.findIndex((h, j) => re.test(h) && !Object.values(idx).includes(j));
    if (i >= 0) idx[k] = i;
  }
  const t0 = today0();
  return rows.slice(hi + 1).filter(r => idx.company !== undefined && r[idx.company]).map((r, n) => {
    const g = k => idx[k] !== undefined ? (r[idx[k]] || "").trim() : "";
    const st = normStatus(g("status"));
    const date = parseDate(g("date"));
    const role = g("role") === "-" ? "" : g("role");
    return {
      id: n, company: g("company"), role, docsRaw: g("docs"), channel: normChannel(g("channel")),
      statusRaw: g("status"), status: st.key, statusLabel: st.label, date,
      age: date ? Math.round((t0 - date) / DAY) : null, location: g("location"), salary: g("salary"),
      notes: g("notes"), cluster: cluster(role + " " + g("company")),
      docs: DOCS.filter(([, re]) => re.test(g("docs"))).map(([d]) => d)
    };
  });
}

async function fetchApps(sheetUrl) {
  const { id, gid } = sheetParts(sheetUrl);
  if (!id) throw new Error("Link Google Sheet tidak valid.");
  const url = `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv${gid ? `&gid=${gid}` : ""}&_=${Date.now()}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Sheet tidak bisa dibaca. Pastikan aksesnya “Siapa saja yang memiliki link”.");
  const txt = await res.text();
  if (/^\s*</.test(txt)) throw new Error("Sheet bersifat privat. Ubah akses ke “Siapa saja yang memiliki link dapat melihat”.");
  return toApps(parseCSV(txt));
}

/* ---------- Analisis ---------- */
function analyze(apps, profile) {
  const t0 = today0(), N = apps.length;
  const dated = apps.filter(a => a.date).sort((a, b) => a.date - b.date);
  const first = dated[0]?.date, last = dated[dated.length - 1]?.date;
  const spanDays = first ? Math.max(1, Math.round((t0 - first) / DAY) + 1) : 1;
  const inLast = d => apps.filter(a => a.age !== null && a.age >= 0 && a.age < d).length;
  const week = inLast(7), prevWeek = apps.filter(a => a.age >= 7 && a.age < 14).length;
  const dayCounts = {}; dated.forEach(a => { const k = +a.date; dayCounts[k] = (dayCounts[k] || 0) + 1; });
  let streak = 0; { let d = new Date(t0); if (!dayCounts[+d]) d = new Date(+d - DAY); while (dayCounts[+d]) { streak++; d = new Date(+d - DAY); } }
  const active14 = Object.keys(dayCounts).filter(k => (t0 - k) / DAY < 14).length;

  const sent = apps.filter(a => a.status !== "draft");
  const responded = sent.filter(a => !["terkirim"].includes(a.status));
  const interviews = sent.filter(a => ["hr", "user", "offer", "diterima"].includes(a.status));
  const rejected = sent.filter(a => a.status === "ditolak");
  const waiting = sent.filter(a => a.status === "terkirim");
  const followUp = waiting.filter(a => a.age !== null && a.age >= 7 && a.age < 21);
  const cold = waiting.filter(a => a.age !== null && a.age >= 21);
  const reached = k => sent.filter(a => STAGE_RANK[a.status] >= STAGE_RANK[k] || (a.status === "ditolak" && k === "terkirim")).length;

  const count = (arr, f) => { const m = {}; arr.forEach(a => [].concat(f(a)).forEach(v => { if (v) m[v] = (m[v] || 0) + 1; })); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const channels = count(apps, a => a.channel), clusters = count(apps, a => a.cluster), docs = count(apps, a => a.docs);

  const mature = sent.filter(a => a.age === null || a.age >= 10).length; // lamaran yang sudah cukup umur untuk dapat respon
  const respRate = pct(responded.length, sent.length);
  const intRate = pct(interviews.length, sent.length);

  // Skor kesiapan (0–100)
  const s_momentum = clamp(week / profile.weekly);
  const s_konsist = clamp(active14 / Math.min(10, spanDays));
  const s_divers = clamp((Math.min(channels.length, 4) / 4) * .5 + (Math.min(clusters.length, 3) / 3) * .5);
  const s_konv = mature < 5 ? .5 : clamp(respRate / 25);
  const score = Math.round((s_momentum * .3 + s_konsist * .2 + s_divers * .2 + s_konv * .3) * 100);

  return { N, first, last, spanDays, week, prevWeek, streak, active14, dayCounts, sent, responded, interviews, rejected, waiting, followUp, cold,
    reached, channels, clusters, docs, respRate, intRate, mature, score, parts: { s_momentum, s_konsist, s_divers, s_konv },
    perDay: dated.length ? (dated.length / spanDays) : 0 };
}

function buildInsights(A, apps, p) {
  const out = [], fmt = n => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });
  // Momentum
  if (A.week >= p.weekly) out.push({ t: "good", tag: "Momentum", h: `Target minggu ini tercapai — ${A.week} lamaran.`, p: `Ritmemu ${fmt(A.perDay)} lamaran per hari sejak lamaran pertama. Pertahankan, tapi mulai alihkan sebagian energi ke kualitas: sesuaikan CV untuk tiap posisi prioritas.` });
  else out.push({ t: A.week >= p.weekly / 2 ? "info" : "warn", tag: "Momentum", h: `${A.week} dari ${p.weekly} lamaran minggu ini.`, p: `Kurang ${p.weekly - A.week} lagi untuk target mingguan. Dengan ritme ${fmt(A.perDay)}/hari, sisihkan blok waktu tetap (mis. 45 menit tiap pagi) supaya jumlahnya konsisten.` });
  // Respon / konversi
  if (A.mature < 5) out.push({ t: "info", tag: "Konversi", h: "Masih terlalu dini untuk menilai tingkat respon.", p: `Umumnya HR merespon dalam 1–3 minggu. Baru ${A.sent.length} lamaran terkirim dan sebagian besar masih baru — angka respon akan lebih bermakna setelah ±10 lamaran berumur di atas 10 hari.` });
  else if (A.respRate < 10) out.push({ t: "bad", tag: "Konversi", h: `Tingkat respon ${A.respRate}% — di bawah rata-rata.`, p: "Rata-rata pelamar mendapat respon dari 10–20% lamaran. Coba revisi CV agar memuat kata kunci dari deskripsi lowongan, tambahkan hasil terukur, dan prioritaskan posisi yang syaratnya paling cocok." });
  else out.push({ t: "good", tag: "Konversi", h: `Tingkat respon ${A.respRate}%, interview ${A.intRate}%.`, p: "CV-mu sudah lolos screening di sebagian perusahaan. Fokus berikutnya: persiapan interview — siapkan 5 cerita STAR (Situasi, Tugas, Aksi, Hasil) yang relevan dengan posisi incaran." });
  // Follow up
  if (A.followUp.length) out.push({ t: "warn", tag: "Follow-up", h: `${A.followUp.length} lamaran menunggu lebih dari seminggu.`, p: `${A.followUp.slice(0, 3).map(a => a.company).join(", ")}${A.followUp.length > 3 ? " dan lainnya" : ""}. Kirim email follow-up singkat dan sopan — ini menaikkan peluang dilirik HR.` });
  if (A.cold.length) out.push({ t: "bad", tag: "Dingin", h: `${A.cold.length} lamaran tanpa kabar > 3 minggu.`, p: "Anggap sebagai tidak lanjut agar tidak menggantung pikiran, dan alihkan energi ke lowongan baru." });
  // Fokus bidang
  const [topC, topCn] = A.clusters[0] || [];
  if (topC) {
    const share = pct(topCn, A.N);
    out.push({ t: share > 70 ? "warn" : "info", tag: "Fokus bidang", h: share > 70 ? `${share}% lamaran di ${topC}.` : `Lamaranmu tersebar di ${A.clusters.length} bidang.`,
      p: share > 70 ? `Fokus itu bagus, tapi bidang tetangga seperti ${(CLUSTERS.find(c => c.name === topC)?.related || []).slice(1, 3).join(" atau ")} punya syarat serupa dan bisa memperluas peluang.`
        : `Terbanyak: ${A.clusters.slice(0, 3).map(([n, c]) => `${n} (${c})`).join(", ")}. Pertimbangkan memilih 1–2 bidang utama agar CV dan portofolio bisa lebih tajam.` });
  }
  // Channel
  const [topCh, topChN] = A.channels[0] || [];
  if (topCh) out.push({ t: A.channels.length < 3 ? "warn" : "good", tag: "Saluran", h: A.channels.length < 3 ? `Hanya ${A.channels.length} cara melamar dipakai.` : `${A.channels.length} saluran melamar aktif.`,
    p: A.channels.length < 3 ? `Sebagian besar via ${topCh} (${pct(topChN, A.N)}%). Tambahkan portal seperti LinkedIn, Glints, atau JobStreet, dan minta referral dari kenalan — referral punya peluang interview jauh lebih tinggi.` : "Variasi saluran membantu menjangkau lebih banyak rekruter. Catat saluran mana yang paling sering membalas, lalu gandakan di sana." });
  // Dokumen
  const needPorto = A.docs.find(d => d[0] === "Portofolio"), needTes = A.docs.find(d => d[0] === "Tes / Assessment");
  out.push({ t: "info", tag: "Dokumen", h: "Siapkan paket dokumen siap kirim.", p: `Dokumen paling sering diminta: ${A.docs.slice(0, 4).map(([d, c]) => `${d} (${c}×)`).join(", ") || "—"}. ${needPorto ? "Portofolio mulai diminta — buat versi PDF ringkas 5–8 halaman. " : ""}${needTes ? "Ada tes keterampilan; latih kecepatan mengetik & Excel dasar." : ""}` });
  // Streak
  if (A.streak >= 3) out.push({ t: "good", tag: "Konsistensi", h: `${A.streak} hari berturut-turut melamar.`, p: "Konsistensi adalah prediktor terbaik keberhasilan mencari kerja. Jaga streak ini, tapi beri jeda sehari tiap minggu supaya tidak burnout." });
  return out;
}

function buildActions(A, p) {
  const acts = [];
  const need = Math.max(0, p.weekly - A.week);
  if (need) acts.push(`Kirim <b>${need} lamaran lagi</b> minggu ini untuk mencapai target ${p.weekly}.`);
  A.followUp.slice(0, 3).forEach(a => acts.push(`Follow-up ke <b>${esc(a.company)}</b> (${esc(a.role || "posisi")}) — sudah ${a.age} hari.`));
  const roles = splitList(p.roles); const r = roles[0] || (A.clusters[0] && A.clusters[0][0]);
  if (r) acts.push(`Cek lowongan baru <b>${esc(r)}</b> di bagian Lowongan, filter 7 hari terakhir.`);
  if (A.channels.length < 3) acts.push("Coba satu saluran baru: LinkedIn Easy Apply atau minta referral dari 2 kenalan.");
  acts.push("Perbarui CV dengan 2–3 kata kunci dari lowongan yang paling kamu incar.");
  if (A.interviews.length) acts.push("Latih jawaban interview dengan metode STAR untuk proses yang sedang berjalan.");
  return acts.slice(0, 6);
}

/* ---------- Lowongan ---------- */
function splitList(s) { return String(s || "").split(/[,;\n]/).map(x => x.trim()).filter(Boolean); }
function suggestRoles(apps, p) {
  const base = splitList(p.roles);
  const fromApps = [...new Set(apps.map(a => a.role).filter(Boolean).map(r => r.replace(/\s*\(.*?\)\s*/g, "").split("/")[0].trim()))].slice(0, 4);
  const related = [];
  const cl = {}; apps.forEach(a => cl[a.cluster] = (cl[a.cluster] || 0) + 1);
  Object.entries(cl).sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([n]) => (CLUSTERS.find(c => c.name === n)?.related || []).forEach(r => related.push(r)));
  const seen = new Set(), list = [];
  [...base.map(r => ({ r, s: "profil" })), ...fromApps.map(r => ({ r, s: "tracker" })), ...related.map(r => ({ r, s: "saran" }))].forEach(x => {
    const k = x.r.toLowerCase(); if (!seen.has(k)) { seen.add(k); list.push(x); }
  });
  return list.slice(0, 10);
}
function portals(role, loc, level) {
  const k = encodeURIComponent(role), l = encodeURIComponent(loc || "Indonesia");
  const slug = s => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const exp = level === "fresh" ? "&f_E=1%2C2" : level === "junior" ? "&f_E=2%2C3" : "&f_E=3%2C4";
  const lvl = level === "fresh" ? " fresh graduate" : "";
  return [
    { name: "Google Lowongan", sub: "Agregat semua portal", url: `https://www.google.com/search?q=${encodeURIComponent(`lowongan ${role}${lvl} ${loc}`)}&ibp=htl;jobs`, feature: true },
    { name: "LinkedIn", sub: "7 hari terakhir · level sesuai profil", url: `https://www.linkedin.com/jobs/search/?keywords=${k}&location=${l}&f_TPR=r604800${exp}` },
    { name: "JobStreet", sub: "Diposting ≤ 7 hari", url: `https://id.jobstreet.com/id/${slug(role)}-jobs${loc ? `/in-${slug(loc)}` : ""}?daterange=7` },
    { name: "Glints", sub: "Update minggu ini", url: `https://glints.com/id/opportunities/jobs/explore?keyword=${k}&locationName=${l}&lastUpdated=PAST_WEEK` },
    { name: "Indeed", sub: "Diposting ≤ 7 hari", url: `https://id.indeed.com/jobs?q=${k}&l=${l}&fromage=7` },
    { name: "Kalibrr", sub: "Startup & korporat", url: `https://www.kalibrr.id/id-ID/home/te/${k}` }
  ];
}

/* ---------- Render ---------- */
let state = { apps: [], A: null, profile: loadProfile(), sort: { k: "date", asc: false }, role: null };

function countUp(el, to, dur = 1400, suffix = "") {
  const from = 0, t0 = performance.now();
  const step = t => { const k = clamp((t - t0) / dur); const e = 1 - Math.pow(1 - k, 4);
    el.textContent = Math.round(from + (to - from) * e) + suffix; if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function onVisible(el, fn) {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { fn(); io.disconnect(); } }), { threshold: .25 });
  io.observe(el);
}

function renderAll() {
  const { apps, profile: p } = state, A = state.A = analyze(apps, p);
  const nm = p.name || "kamu";
  $("#heroName").textContent = nm;
  $("#heroLede").textContent = A.N
    ? `${A.N} lamaran tercatat sejak ${A.first ? A.first.toLocaleDateString("id-ID", { day: "numeric", month: "long" }) : "awal"}. ${A.waiting.length} masih menunggu kabar, ${A.interviews.length} sudah sampai tahap interview.`
    : "Belum ada lamaran di sheet. Tambahkan baris pertamamu, lalu tekan Sinkron.";

  // Hero stats
  $("#heroStats").innerHTML = [[A.N, "Total lamaran"], [A.week, "Minggu ini"], [A.streak, "Hari beruntun"], [A.score, "Skor Seeking"]]
    .map(([v, l]) => `<div class="hstat"><b data-v="${v}">0</b><span>${l}</span></div>`).join("");
  $$("#heroStats b").forEach(b => countUp(b, +b.dataset.v));

  // KPIs
  const trend = A.week - A.prevWeek;
  $("#kpis").innerHTML = [
    [A.N, "Total lamaran", `${A.spanDays} hari mencari`],
    [A.week, "7 hari terakhir", trend === 0 ? "sama dengan minggu lalu" : `${trend > 0 ? "+" : ""}${trend} vs minggu lalu`],
    [A.respRate, "Tingkat respon", A.mature < 5 ? "masih terlalu dini" : `${A.responded.length} perusahaan merespon`, "%"],
    [A.waiting.length, "Menunggu kabar", `${A.followUp.length} perlu follow-up`],
    [A.interviews.length, "Tahap interview", `${A.rejected.length} ditolak`]
  ].map(([v, l, s, suf = ""]) => `<div class="kpi reveal"><b data-v="${v}" data-s="${suf}">0${suf}</b><span>${l}</span><small>${s}</small></div>`).join("");
  $$("#kpis b").forEach(b => onVisible(b, () => countUp(b, +b.dataset.v, 1400, b.dataset.s)));

  renderPace(A); renderRing(A, p); renderFunnel(A); renderBars(A);
  renderScore(A); renderInsights(A, apps, p); renderTable(); renderJobs(); fillProfileForm();
  observeReveals();
}

function renderPace(A) {
  const t0 = today0(), days = 21, vals = [];
  for (let i = days - 1; i >= 0; i--) { const d = new Date(+t0 - i * DAY); vals.push({ d, v: A.dayCounts[+d] || 0 }); }
  const max = Math.max(1, ...vals.map(x => x.v));
  const el = $("#paceChart");
  el.innerHTML = vals.map((x, i) => `<div class="b ${x.v ? "" : "zero"} ${i === days - 1 ? "today" : ""}" data-h="${x.v / max * 100}" data-t="${x.d.toLocaleDateString("id-ID", { day: "numeric", month: "short" })}: ${x.v} lamaran"></div>`).join("");
  el.insertAdjacentHTML("afterend", "");
  const ax = el.nextElementSibling?.classList.contains("spark-axis") ? el.nextElementSibling : el.insertAdjacentElement("afterend", Object.assign(document.createElement("div"), { className: "spark-axis" }));
  ax.innerHTML = `<span>${vals[0].d.toLocaleDateString("id-ID", { day: "numeric", month: "short" })}</span><span>puncak ${max}/hari</span><span>Hari ini</span>`;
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
    + `<p class="muted small" style="margin-top:10px">Ditolak: ${A.rejected.length} · Menunggu kabar: ${A.waiting.length}. Tahap dihitung kumulatif — lamaran di tahap Interview User juga terhitung lolos tahap sebelumnya.</p>`;
  onVisible($("#funnel"), () => $$("#funnel .fill").forEach((f, i) => setTimeout(() => f.style.width = Math.max(f.dataset.w, f.dataset.w > 0 ? 1.5 : 0) + "%", i * 120)));
}
function hbars(sel, data, total) {
  const max = Math.max(1, ...data.map(d => d[1]));
  $(sel).innerHTML = data.length ? data.slice(0, 6).map(([n, c]) => `<div class="hb"><span>${esc(n)}</span><b>${c}<span class="muted"> · ${pct(c, total)}%</span></b><div class="t"><i data-w="${c / max * 100}"></i></div></div>`).join("") : `<p class="muted">Belum ada data.</p>`;
  onVisible($(sel), () => $$(sel + " i").forEach((f, i) => setTimeout(() => f.style.width = f.dataset.w + "%", i * 90)));
}
function renderBars(A) { hbars("#channelChart", A.channels, A.N); hbars("#clusterChart", A.clusters, A.N); hbars("#docChart", A.docs, A.N); }

function renderScore(A) {
  const lbl = A.score >= 75 ? "Sangat baik — terus jaga ritmenya." : A.score >= 55 ? "On track — ada ruang untuk naik." : A.score >= 35 ? "Mulai panas — perlu dorongan konsistensi." : "Baru mulai — bangun momentum dulu.";
  const parts = [["Momentum", A.parts.s_momentum], ["Konsistensi", A.parts.s_konsist], ["Diversifikasi", A.parts.s_divers], ["Konversi", A.parts.s_konv]];
  $("#score").innerHTML = `<div class="score-num"><span data-v="${A.score}">0</span><sup>/100</sup></div>
    <div class="score-txt"><h3>Skor Seeking: ${lbl}</h3><p class="muted">Gabungan ritme 7 hari terhadap target, konsistensi harian, variasi bidang & saluran, dan tingkat respon perusahaan.</p>
    <div class="score-bars">${parts.map(([n, v]) => `<div>${n} · ${Math.round(v * 100)}<span><i data-w="${v * 100}"></i></span></div>`).join("")}</div></div>`;
  onVisible($("#score"), () => { countUp($("#score [data-v]"), A.score, 1800); $$("#score i").forEach(i => i.style.width = i.dataset.w + "%"); });
}
function renderInsights(A, apps, p) {
  $("#insights").innerHTML = buildInsights(A, apps, p).map(x => `<article class="ins ${x.t} reveal"><span class="tag">${x.tag}</span><h4>${esc(x.h)}</h4><p>${esc(x.p)}</p></article>`).join("");
  $("#actionList").innerHTML = buildActions(A, p).map(a => `<li><span>${a}</span></li>`).join("");
}

function renderTable() {
  const q = $("#q").value.toLowerCase(), fs = $("#fStatus").value, fc = $("#fChannel").value;
  const fill = (sel, vals, cur) => { const s = $(sel); const first = s.options[0].outerHTML; s.innerHTML = first + vals.map(v => `<option ${v === cur ? "selected" : ""}>${esc(v)}</option>`).join(""); };
  fill("#fStatus", [...new Set(state.apps.map(a => a.statusLabel))], fs);
  fill("#fChannel", [...new Set(state.apps.map(a => a.channel))], fc);
  const { k, asc } = state.sort;
  const rows = state.apps.filter(a => (!q || (a.company + " " + a.role).toLowerCase().includes(q)) && (!fs || a.statusLabel === fs) && (!fc || a.channel === fc))
    .sort((a, b) => { let x = a[k], y = b[k]; if (k === "date") { x = +x || 0; y = +y || 0; } if (k === "status") { x = STAGE_RANK[a.status]; y = STAGE_RANK[b.status]; }
      return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1); });
  $("#rows").innerHTML = rows.map(a => {
    const ageCls = a.status === "terkirim" && a.age >= 21 ? "age-old" : a.status === "terkirim" && a.age >= 7 ? "age-warn" : "";
    return `<tr data-id="${a.id}"><td>${esc(a.company)}</td><td>${esc(a.role || "—")}</td><td>${esc(a.cluster)}</td><td>${esc(a.channel)}</td>
      <td><span class="pill s-${a.status}">${a.statusLabel}</span></td><td>${a.date ? a.date.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
      <td class="${ageCls}">${a.age === null ? "—" : a.age === 0 ? "hari ini" : a.age + " hr"}</td></tr>`;
  }).join("");
  $("#emptyRows").hidden = rows.length > 0;
  $$(".tbl th").forEach(th => { th.classList.toggle("sorted", th.dataset.k === k); th.classList.toggle("asc", th.dataset.k === k && asc); });
  const { id } = sheetParts(state.profile.sheet); $("#openSheet").href = id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : "#";
}

function openDrawer(a) {
  let tip;
  if (a.status === "terkirim" && a.age >= 21) tip = ["Saatnya move on", "Sudah lebih dari 3 minggu tanpa kabar. Tandai sebagai tidak lanjut jika belum ada respon setelah satu follow-up, lalu fokus ke lowongan baru."];
  else if (a.status === "terkirim" && a.age >= 7) tip = ["Kirim follow-up", `Contoh: “Selamat siang, saya ${state.profile.name || "[nama]"}, pelamar posisi ${a.role || "[posisi]"} yang mengirim lamaran pada ${a.date?.toLocaleDateString("id-ID", { day: "numeric", month: "long" })}. Saya ingin menanyakan perkembangan proses seleksi. Terima kasih.”`];
  else if (a.status === "terkirim") tip = ["Tunggu dulu", "Lamaran masih baru. Sambil menunggu, pelajari profil perusahaan dan siapkan jawaban “Kenapa ingin bekerja di sini?”."];
  else if (a.status === "tes") tip = ["Persiapan tes", "Latih soal sejenis dan pastikan koneksi/perangkat siap. Kerjakan di jam ketika kamu paling fokus."];
  else if (["hr", "user"].includes(a.status)) tip = ["Persiapan interview", "Siapkan 3–5 cerita STAR, riset produk/layanan perusahaan, dan 2 pertanyaan cerdas untuk pewawancara."];
  else if (a.status === "ditolak") tip = ["Ambil pelajarannya", "Minta feedback singkat bila memungkinkan. Penolakan adalah bagian normal — rata-rata butuh puluhan lamaran untuk satu offer."];
  else tip = ["Selamat!", "Pelajari detail offer (gaji, benefit, masa percobaan) sebelum menerima."];
  $("#drawerBody").innerHTML = `<p class="muted small">${esc(a.cluster)}</p><h3 id="dTitle">${esc(a.company)}</h3><p>${esc(a.role || "—")}</p>
    <dl><dt>Status</dt><dd><span class="pill s-${a.status}">${a.statusLabel}</span> <span class="muted small">${esc(a.statusRaw)}</span></dd>
    <dt>Tanggal</dt><dd>${a.date ? a.date.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "—"}</dd>
    <dt>Umur lamaran</dt><dd>${a.age === null ? "—" : a.age + " hari"}</dd><dt>Cara melamar</dt><dd>${esc(a.channel)}</dd>
    <dt>Dokumen</dt><dd>${esc(a.docsRaw || "—")}</dd>${a.location ? `<dt>Lokasi</dt><dd>${esc(a.location)}</dd>` : ""}${a.notes ? `<dt>Catatan</dt><dd>${esc(a.notes)}</dd>` : ""}</dl>
    <div class="tip"><b>${tip[0]}</b>${esc(tip[1])}</div>`;
  $("#drawer").hidden = false; $("#drawerClose").focus();
}

function renderJobs() {
  const p = state.profile, list = suggestRoles(state.apps, p);
  if (!state.role || !list.find(x => x.r === state.role)) state.role = list[0]?.r || "Admin";
  $("#roleChips").innerHTML = list.map(x => `<button class="chip ${x.r === state.role ? "on" : ""}" data-r="${esc(x.r)}" title="Dari ${x.s}">${x.s === "saran" ? "✦ " : ""}${esc(x.r)}</button>`).join("");
  $("#jobs").innerHTML = portals(state.role, p.location, p.level).map((j, i) =>
    `<a class="job card ${j.feature ? "feature" : ""} reveal in" style="transition-delay:${i * 60}ms" href="${j.url}" target="_blank" rel="noopener">
      <div><div class="portal"><span>${j.name}</span><span>${String(i + 1).padStart(2, "0")}</span></div>
      <h4>${esc(state.role)}</h4><p>${esc(p.location || "Indonesia")} · ${j.sub}</p></div>
      <div class="go">Lihat lowongan terbaru <span>→</span></div></a>`).join("");
}

function fillProfileForm() {
  const f = $("#profileForm"), p = state.profile;
  for (const k of ["name", "location", "roles", "skills", "level", "weekly", "sheet"]) if (f.elements[k]) f.elements[k].value = p[k] ?? "";
  if (!p.roles) f.elements.roles.placeholder = suggestRoles(state.apps, p).slice(0, 3).map(x => x.r).join(", ") || "Admin, Customer Service";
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
async function sync(showToast) {
  $("#refreshBtn").textContent = "↻ Memuat…";
  try {
    state.apps = await fetchApps(state.profile.sheet);
    renderAll();
    const t = new Date();
    $("#syncStamp").textContent = `Sinkron ${t.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`;
    if (showToast) toast(`✦ ${state.apps.length} lamaran disinkronkan`);
  } catch (err) {
    console.error(err);
    $("#heroLede").textContent = err.message; toast(err.message);
    state.apps = []; renderAll();
  } finally { $("#refreshBtn").textContent = "↻ Sinkron"; }
}

function bind() {
  $("#refreshBtn").onclick = () => sync(true);
  $("#q").oninput = renderTable; $("#fStatus").onchange = renderTable; $("#fChannel").onchange = renderTable;
  $$(".tbl th").forEach(th => th.onclick = () => { const k = th.dataset.k; state.sort = { k, asc: state.sort.k === k ? !state.sort.asc : k !== "date" && k !== "age" ? true : false }; renderTable(); });
  $("#rows").onclick = e => { const tr = e.target.closest("tr"); if (tr) openDrawer(state.apps.find(a => a.id === +tr.dataset.id)); };
  const close = () => $("#drawer").hidden = true;
  $("#drawerClose").onclick = close; $("#drawer").onclick = e => { if (e.target.id === "drawer") close(); };
  addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  $("#roleChips").onclick = e => { const b = e.target.closest(".chip"); if (b) { state.role = b.dataset.r; renderJobs(); } };
  $("#profileForm").onsubmit = e => {
    e.preventDefault(); const f = new FormData(e.target), p = { ...state.profile };
    for (const [k, v] of f) p[k] = String(v).trim();
    p.weekly = +p.weekly || 10; if (!p.sheet) p.sheet = DEFAULT_SHEET;
    state.profile = p; saveProfile(p); state.role = null;
    history.replaceState(null, "", location.pathname + location.hash);
    sync(true);
  };
  $("#resetBtn").onclick = () => { localStorage.removeItem(STORE); history.replaceState(null, "", location.pathname); state.profile = loadProfile(); sync(true); };
  $("#shareBtn").onclick = async () => {
    const p = state.profile, { id, gid } = sheetParts(p.sheet), q = new URLSearchParams();
    if (id) q.set("sheet", gid ? `https://docs.google.com/spreadsheets/d/${id}/edit#gid=${gid}` : id);
    if (p.name) q.set("name", p.name); if (p.location) q.set("loc", p.location); if (p.roles) q.set("roles", p.roles); q.set("weekly", p.weekly);
    const url = `${location.origin}${location.pathname}?${q}`;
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
