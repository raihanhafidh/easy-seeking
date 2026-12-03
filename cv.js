/* Easy Seeking — CV Builder.
 * Editor terstruktur + pratinjau ATS satu kolom + cek kualitas lokal + AI (Claude, lewat Apps Script milik pengguna).
 * Data CV tersimpan di tab "CV" pada Google Sheet masing-masing. */
(() => {
const ES = window.ES; if (!ES) return;
const { $, $$, esc, toast } = ES;

/* ---------- Panduan per latar belakang ---------- */
const GUIDES = [
  { name: "Hukum", re: /hukum|law|legal|syariah|notari|paralegal|advokat/i,
    verbs: ["Menyusun", "Meninjau", "Menganalisis", "Meriset", "Mendampingi", "Merancang"],
    proof: "berapa kontrak/dokumen yang disusun atau ditinjau, jenis perkara, regulasi yang diteliti, peringkat moot court, magang di kantor hukum/notaris/pengadilan, judul skripsi",
    kw: ["legal drafting", "contract review", "legal research", "due diligence", "compliance", "litigasi", "perizinan", "MS Word (track changes)"],
    ex: "Menyusun 12 draf perjanjian kerja sama dan meninjau klausul risiko bersama advokat pendamping selama magang 3 bulan." },
  { name: "Kesehatan", re: /kesehatan|kesmas|farmasi|apoteker|gizi|keperawatan|perawat|bidan|kedokteran|medis|klinik|epidemi|k3/i,
    verbs: ["Melaksanakan", "Mengedukasi", "Mendata", "Mengolah", "Memantau", "Mengoordinasikan"],
    proof: "jumlah peserta penyuluhan, cakupan program/posyandu, jumlah pasien atau resep, data survei yang diolah, tempat PKL (puskesmas/RS/apotek), alat olah data",
    kw: ["promosi kesehatan", "surveilans", "pengolahan data kesehatan", "SPSS", "pelayanan kefarmasian", "K3", "edukasi pasien"],
    ex: "Melaksanakan penyuluhan gizi untuk 80 ibu balita di 4 posyandu selama PKL, lalu mengolah data hasil pre/post-test di Excel." },
  { name: "Komunikasi & Marketing", re: /komunikasi|marketing|pemasaran|public relation|humas|jurnalis|media|iklan|ads|brand|konten|content|digital/i,
    verbs: ["Merencanakan", "Menjalankan", "Mengoptimasi", "Menganalisis", "Memproduksi", "Mengelola"],
    proof: "reach, CTR, CPC/CPA, ROAS, jumlah leads atau pendaftar, anggaran yang dikelola, jumlah konten, pertumbuhan follower, platform dan periode",
    kw: ["Meta Ads", "Google Ads", "GA4", "Looker Studio", "A/B testing", "content planning", "copywriting", "social media"],
    ex: "Menjalankan kampanye Meta Ads lead generation dengan anggaran Rp5 juta/bulan dan menurunkan CPL dari Rp42 rb ke Rp28 rb dalam 6 minggu." },
  { name: "Ekonomi & Bisnis", re: /akuntansi|ekonomi|manajemen|bisnis|keuangan|finance|accounting|perpajakan|admin/i,
    verbs: ["Mengelola", "Merekap", "Merekonsiliasi", "Menyusun", "Menganalisis", "Memproses"],
    proof: "jumlah transaksi/dokumen per hari, nilai anggaran, akurasi atau selisih yang ditemukan, laporan yang disusun, software yang dipakai",
    kw: ["Excel", "rekonsiliasi", "laporan keuangan", "administrasi", "invoice", "data entry", "accurate/SAP"],
    ex: "Merekap ±150 transaksi harian di Excel dan menemukan selisih Rp3,2 juta saat rekonsiliasi bulanan." },
  { name: "Teknik & IT", re: /teknik|informatika|komputer|sistem informasi|it\b|software|data|elektro|sipil|mesin|industri/i,
    verbs: ["Membangun", "Mengembangkan", "Merancang", "Mengotomasi", "Menguji", "Memperbaiki"],
    proof: "fitur yang dibangun, jumlah pengguna, waktu yang dihemat, bug yang diperbaiki, stack/teknologi, link repo",
    kw: ["SQL", "Python", "Git", "REST API", "dashboard", "QA testing"],
    ex: "Membangun dashboard stok di Google Sheets + Apps Script yang memangkas rekap mingguan dari 3 jam menjadi 20 menit." }
];
const BASE_GUIDE = { name: "Umum", verbs: ["Mengelola", "Menyusun", "Melayani", "Mengoordinasikan", "Menyelesaikan", "Menganalisis"],
  proof: "berapa banyak, seberapa sering, untuk siapa, dan apa hasilnya (waktu hemat, keluhan turun, target tercapai)",
  kw: [], ex: "Melayani ±40 pelanggan per hari dan menjaga rating ulasan toko di 4,8/5 selama 6 bulan." };
function guideFor(p) {
  const hay = [p.major, p.roles, p.interests, p.experience].join(" ");
  return GUIDES.find(g => g.re.test(p.major || "")) || GUIDES.find(g => g.re.test(hay)) || BASE_GUIDE;
}
const guideText = (g, p) => `Background: ${[p.eduLevel, p.major].filter(Boolean).join(" ") || "-"} (${g.name}). Experience level: ${p.level || "-"}. Target roles: ${p.roles || "-"}.
Strong verbs for this field: ${g.verbs.join(", ")}. Proof recruiters in this field look for: ${g.proof}. Common keywords: ${g.kw.join(", ") || "-"}.
Example of a strong bullet in this field (style only, never copy its facts): ${g.ex}`;

/* ---------- Model data ---------- */
const L = {
  id: { summary: "Profil", exp: "Pengalaman Kerja", proj: "Pengalaman Proyek & Organisasi", skills: "Keahlian & Tools", edu: "Pendidikan", certs: "Sertifikasi", now: "Sekarang" },
  en: { summary: "Profile", exp: "Working Experience", proj: "Project Experience", skills: "Skills & Tools", edu: "Education", certs: "Certifications", now: "Present" }
};
const item = () => ({ title: "", org: "", start: "", end: "", location: "", bullets: [] });
const lines = s => String(s || "").split(/\n|•/).map(x => x.replace(/^[\s\-–*·]+/, "").trim()).filter(Boolean);
function fromProfile(p) {
  const exp = lines(p.experience);
  return {
    lang: "id", name: p.name || "", headline: M_first(p.roles) || "",
    contact: { email: "", phone: "", location: [p.domicile || M_first(p.location), /ya|bersedia|yes/i.test(p.relocate || "") ? "Bersedia relokasi" : ""].filter(Boolean).join(" · "), linkedin: /linkedin/i.test(p.portfolio || "") ? p.portfolio : "", portfolio: p.portfolio && !/linkedin/i.test(p.portfolio) ? p.portfolio : "" },
    summary: p.about || "",
    experience: exp.length ? [{ ...item(), title: "", org: "", bullets: exp }] : [],
    projects: [],
    education: p.school || p.major ? [{ school: p.school || "", degree: [p.eduLevel, p.major].filter(Boolean).join(" "), start: "", end: p.gradYear || "", detail: p.gpa ? `IPK ${p.gpa}` : "" }] : [],
    skills: p.skills ? [{ group: "Keahlian", items: p.skills }] : [],
    certs: [], target: { title: "", company: "", jd: "" }
  };
}
const M_first = s => ES.M.list(s)[0] || "";
function normalize(cv, p) {
  const base = fromProfile(p);
  cv = Object.assign(base, cv || {});
  cv.contact = Object.assign(base.contact, cv.contact || {});
  cv.target = Object.assign({ title: "", company: "", jd: "" }, cv.target || {});
  for (const k of ["experience", "projects", "education", "skills", "certs"]) if (!Array.isArray(cv[k])) cv[k] = [];
  cv.experience.forEach(x => { x.bullets = Array.isArray(x.bullets) ? x.bullets : lines(x.bullets); });
  cv.projects.forEach(x => { x.bullets = Array.isArray(x.bullets) ? x.bullets : lines(x.bullets); });
  return cv;
}

const S = { cv: null, saved: "", proposal: null, key: "", touched: false };
const st = () => ES.state;
const dirty = () => S.touched;
const touch = () => { S.touched = true; };
const keyOf = () => { const s = st(); return [s.api || "", JSON.stringify(s.schema.cv || null), s.schema.cv ? "" : JSON.stringify(s.profile)].join("|"); };

/* ---------- Cek kualitas (tanpa AI) ---------- */
const WEAK = /^(bertanggung jawab|responsible for|membantu|helped|assisted|assisting|supporting|terlibat|involved in|ikut|turut|tugas saya|worked on)/i;
const HEDGE = /\b(contributing to|supporting|berkontribusi|membantu dalam)\b/i;
const FLUFF = /\b(passionate|dynamic|hardworking|hard-working|results-driven|team player|go-getter|seamless|robust|leverage|synergy|streamline|unlock|utili[sz]e|pekerja keras|dinamis|bersemangat tinggi|berdedikasi tinggi|disiplin tinggi)\b/i;
const TELLS = /(not just|not only|bukan (hanya|sekadar)|di era digital|in today'?s)/i;
const NUM = /\d/;
function lint(cv, g) {
  const out = [], add = (lv, where, msg) => out.push({ lv, where, msg });
  const sum = cv.summary.trim(), words = sum.split(/\s+/).filter(Boolean).length;
  if (!sum) add("hi", "Profil", "Ringkasan masih kosong. Tulis 2–3 kalimat: siapa kamu di bidang ini, bukti terkuatmu, dan tools yang paling relevan.");
  else {
    if (words > 75) add("mid", "Profil", `Ringkasan ${words} kata. Rekruter membaca sekilas; pangkas ke ±60 kata.`);
    if (FLUFF.test(sum)) add("mid", "Profil", `Kata “${sum.match(FLUFF)[0]}” tidak membuktikan apa-apa. Ganti dengan fakta yang menunjukkannya.`);
    if (/eager|bersemangat|antusias/i.test(sum)) add("low", "Profil", "Kalimat “bersemangat/eager” menunjukkan keinginan, bukan kecocokan. Ganti dengan alasan konkret kamu cocok untuk posisi ini.");
    if (cv.target.company && !new RegExp(cv.target.company.split(/\s+/)[0], "i").test(sum)) add("low", "Profil", `Target lamaran ke ${cv.target.company}, tapi ringkasan belum menyebut perusahaan atau kebutuhan mereka.`);
  }
  const roleList = [...cv.experience.map(x => ["Pengalaman", x]), ...cv.projects.map(x => ["Proyek", x])];
  if (!roleList.length) add("hi", "Pengalaman", "Belum ada pengalaman. Masukkan magang, PKL/KKN, organisasi, kepanitiaan, lomba, atau proyek kuliah sebagai Proyek.");
  let bulletsTotal = 0, withNum = 0;
  roleList.forEach(([sec, x]) => {
    const name = x.title || x.org || sec;
    if (!x.title || !x.org) add("mid", name, "Lengkapi nama posisi dan instansi/perusahaan.");
    if (!x.start && !x.end) add("mid", name, "Tambahkan periode (mis. Jul 2025 – Sekarang).");
    if (x.bullets.length < 2) add("mid", name, "Minimal 2–3 poin pencapaian per pengalaman.");
    if (x.bullets.length > 6) add("low", name, `${x.bullets.length} poin. Pilih 3–5 yang paling relevan dengan target.`);
    x.bullets.forEach((b, i) => {
      bulletsTotal++; if (NUM.test(b)) withNum++;
      const at = `${name} · poin ${i + 1}`;
      if (WEAK.test(b)) add("hi", at, `Dibuka dengan “${b.match(WEAK)[0]}”. Mulai dengan kata kerja yang menunjukkan tindakanmu, mis. ${g.verbs.slice(0, 3).join(", ")}.`);
      else if (HEDGE.test(b)) add("mid", at, `“${b.match(HEDGE)[0]}” mengaburkan peranmu. Tulis apa yang kamu kerjakan dan hasil langsungnya.`);
      if (FLUFF.test(b)) add("mid", at, `Ganti “${b.match(FLUFF)[0]}” dengan fakta.`);
      if (TELLS.test(b)) add("mid", at, "Pola “bukan hanya X tapi Y” terdengar seperti tulisan AI. Sebutkan Y langsung.");
      if (/\bpaid|berbayar|ads\b/i.test(b) && /organic|organik/i.test(b)) add("hi", at, "Kampanye berbayar dikaitkan dengan hasil organik. Rekruter performance akan menanyakan ini; pakai metrik berbayar (CPC, CPL, ROAS) atau pisahkan kalimatnya.");
      if (b.split(/\s+/).length > 38) add("low", at, "Poin terlalu panjang. Pecah jadi dua atau pangkas ke ±30 kata.");
      if (/\[NEED/i.test(b)) add("hi", at, "Masih ada penanda [NEED: …]. Isi dengan data aslimu atau hapus bagian itu sebelum mengunduh.");
    });
  });
  if (bulletsTotal >= 3 && withNum / bulletsTotal < .4) add("mid", "Pengalaman", `Baru ${withNum} dari ${bulletsTotal} poin yang punya angka. Di bidang ${g.name}, yang biasa dihitung: ${g.proof}.`);
  if (!cv.skills.length) add("mid", "Keahlian", `Belum ada keahlian. Kelompokkan per kategori, mis. ${g.kw.slice(0, 4).join(", ") || "tools, bahasa, software"}.`);
  if (!cv.education.length) add("mid", "Pendidikan", "Tambahkan pendidikan terakhir.");
  else if (/fresh|kurang/i.test(st().profile.level || "") && !cv.education.some(e => /ipk|gpa/i.test(e.detail))) add("low", "Pendidikan", "Untuk fresh graduate, IPK ≥ 3,0 layak dicantumkan.");
  if (!cv.contact.email || !cv.contact.phone) add("hi", "Kontak", "Email dan nomor HP wajib ada di CV.");
  if (cv.target.jd) {
    const jd = ES.M.tokens(cv.target.jd), have = new Set(ES.M.tokens(JSON.stringify({ ...cv, target: null })));
    const freq = {}; jd.forEach(t => { if (t.length > 3) freq[t] = (freq[t] || 0) + 1; });
    const miss = Object.keys(freq).filter(t => freq[t] > 1 && !have.has(t)).sort((a, b) => freq[b] - freq[a]).slice(0, 8);
    if (miss.length) add("low", "Lowongan", `Kata kunci yang sering muncul di lowongan tapi belum ada di CV: ${miss.join(", ")}. Tambahkan hanya yang benar-benar kamu kuasai.`);
  }
  const score = scoreCv(cv, roleList.map(r => r[1]), words);
  const rank = { hi: 0, mid: 1, low: 2 };
  out.sort((a, b) => rank[a.lv] - rank[b.lv] || (b.where === "Lowongan") - (a.where === "Lowongan"));
  return { score, items: out };
}

// Skor dibangun dari nol: poin bertambah saat bagian CV terisi (60) dan saat isinya kuat (40).
function scoreCv(cv, roles, words) {
  const c = cv.contact, has = v => !!String(v || "").trim();
  const bullets = roles.flatMap(x => x.bullets), nb = bullets.length;
  let pts = 0;
  pts += has(cv.name) ? 3 : 0;
  pts += has(cv.headline) ? 4 : 0;
  pts += (has(c.email) ? 2.5 : 0) + (has(c.phone) ? 2.5 : 0) + (has(c.location) ? 2 : 0);
  pts += Math.min(words, 30) / 30 * 8;
  pts += roles.some(x => has(x.title) && has(x.org)) ? 8 : 0;
  pts += roles.length && roles.every(x => has(x.start) || has(x.end)) ? 5 : 0;
  pts += Math.min(nb, 6) / 6 * 10;
  pts += cv.education.some(e => has(e.school) && has(e.degree)) ? 6 : cv.education.some(e => has(e.school) || has(e.degree)) ? 3 : 0;
  pts += Math.min(cv.skills.filter(x => has(x.items)).length, 2) / 2 * 6;
  pts += cv.certs.some(x => has(x.name)) ? 3 : 0;
  if (nb) {
    const w = Math.min(nb, 4) / 4; // kualitas baru dihitung penuh setelah ada ±4 poin
    pts += bullets.filter(b => !WEAK.test(b) && !HEDGE.test(b)).length / nb * 12 * w;
    pts += bullets.filter(b => NUM.test(b)).length / nb * 12 * w;
    pts += bullets.every(b => !/\[NEED/i.test(b)) ? 4 * w : 0;
  }
  const text = [cv.summary, ...bullets].join(" ");
  if (has(text)) pts += Math.max(0, 8 - (text.match(new RegExp(FLUFF.source, "gi")) || []).length * 3 - (TELLS.test(text) ? 3 : 0)) * Math.min(1, (words + nb * 10) / 60);
  if (words >= 20 && words <= 75) pts += 4;
  return Math.max(0, Math.min(100, Math.round(pts)));
}

/* ---------- Pratinjau CV (ATS, satu kolom) ---------- */
const mark = s => esc(s).replace(/\[NEED:[^\]]*\]/gi, m => `<mark>${m}</mark>`);
const range = (a, b, now) => [a, b].filter(Boolean).join(" – ") || "";
function paper(cv, opts = {}) {
  const t = L[cv.lang] || L.id, c = cv.contact;
  const contact = [c.email, c.phone, c.linkedin && `<a href="${esc(c.linkedin)}">LinkedIn</a>`, c.portfolio && `<a href="${esc(c.portfolio)}">Portfolio</a>`, c.location]
    .filter(Boolean).map(x => x.startsWith("<a") ? x : esc(x)).join("  |  ");
  const sec = (title, body) => body ? `<section><h5>${title}</h5>${body}</section>` : "";
  const roles = arr => arr.filter(x => x.title || x.org || x.bullets.length).map(x => `<div class="cv-item">
      <div class="cv-row"><b>${mark(x.title)}</b><span>${mark(range(x.start, x.end))}</span></div>
      ${x.org || x.location ? `<div class="cv-org">${mark([x.org, x.location].filter(Boolean).join(", "))}</div>` : ""}
      ${x.bullets.length ? `<ul>${x.bullets.map(b => `<li>${mark(b)}</li>`).join("")}</ul>` : ""}</div>`).join("");
  return `${opts.banner || ""}<header><h3>${esc(cv.name || "Nama Lengkap")}</h3>${cv.headline ? `<p class="cv-head">${mark(cv.headline)}</p>` : ""}${contact ? `<p class="cv-contact">${contact}</p>` : ""}</header>
    ${sec(t.summary, cv.summary && `<p>${mark(cv.summary)}</p>`)}
    ${sec(t.exp, roles(cv.experience))}
    ${sec(t.proj, roles(cv.projects))}
    ${sec(t.skills, cv.skills.filter(s => s.items).map(s => `<p class="cv-skill">${s.group ? `<b>${mark(s.group)}:</b> ` : ""}${mark(s.items)}</p>`).join(""))}
    ${sec(t.edu, cv.education.filter(e => e.school || e.degree).map(e => `<div class="cv-item"><div class="cv-row"><b>${mark(e.school)}</b><span>${mark(range(e.start, e.end))}</span></div>
      ${e.degree || e.detail ? `<div>${mark([e.degree, e.detail].filter(Boolean).join(" | "))}</div>` : ""}</div>`).join(""))}
    ${sec(t.certs, cv.certs.filter(x => x.name).length ? `<ul>${cv.certs.filter(x => x.name).map(x => { const txt = mark([x.name, x.issuer].filter(Boolean).join(" — ") + (x.date ? ` (${x.date})` : "")); return `<li>${x.url ? `<a href="${esc(x.url)}">${txt}</a>` : txt}</li>`; }).join("")}</ul>` : "")}`;
}

/* ---------- Editor ---------- */
const inp = (path, v, ph = "", type = "text") => `<input data-p="${path}" value="${esc(v)}" placeholder="${esc(ph)}" type="${type}">`;
const area = (path, v, ph = "", rows = 3) => `<textarea data-p="${path}" rows="${rows}" placeholder="${esc(ph)}">${esc(v)}</textarea>`;
const lab = (txt, html, wide) => `<label class="${wide ? "wide" : ""}">${txt}${html}</label>`;
function roleBlock(key, x, i, isProj) {
  const p = `${key}.${i}`;
  return `<div class="cv-block"><div class="cv-block-h"><b>${isProj ? "Proyek" : "Pengalaman"} ${i + 1}</b>
      <span><button type="button" class="linkish" data-mv="${p}:-1" aria-label="Naikkan">↑</button><button type="button" class="linkish" data-mv="${p}:1" aria-label="Turunkan">↓</button><button type="button" class="linkish danger" data-del="${p}">Hapus</button></span></div>
    ${lab(isProj ? "Nama proyek / peran" : "Posisi", inp(p + ".title", x.title, isProj ? "Ketua Divisi Acara, Skripsi, Capstone…" : "Legal Intern"))}
    ${lab(isProj ? "Instansi / organisasi" : "Perusahaan", inp(p + ".org", x.org, isProj ? "BEM, kampus, program…" : "PT …"))}
    ${lab("Mulai", inp(p + ".start", x.start, "Jul 2025"))}${lab("Selesai", inp(p + ".end", x.end, "Sekarang"))}
    ${lab("Lokasi (opsional)", inp(p + ".location", x.location, "Yogyakarta"), true)}
    ${lab("Poin pencapaian <small>Satu poin per baris. Kata kerja + apa + skala + hasil.</small>", area(p + ".bullets", x.bullets.join("\n"), "Menyusun … untuk … sehingga …", Math.max(3, x.bullets.length + 1)), true)}</div>`;
}
function editorHtml(cv) {
  const blocks = (key, isProj) => cv[key].map((x, i) => roleBlock(key, x, i, isProj)).join("");
  return `
  <fieldset><legend>Identitas & kontak</legend>
    ${lab("Nama lengkap", inp("name", cv.name))}${lab("Judul / headline", inp("headline", cv.headline, "mis. Legal Staff · Fresh Graduate Ilmu Hukum"))}
    ${lab("Email", inp("contact.email", cv.contact.email, "nama@email.com", "email"))}${lab("No. HP / WA", inp("contact.phone", cv.contact.phone, "08…"))}
    ${lab("Domisili", inp("contact.location", cv.contact.location, "Yogyakarta · Bersedia relokasi"))}${lab("LinkedIn", inp("contact.linkedin", cv.contact.linkedin, "https://linkedin.com/in/…", "url"))}
    ${lab("Portofolio (opsional)", inp("contact.portfolio", cv.contact.portfolio, "https://…", "url"), true)}</fieldset>
  <fieldset><legend>Profil singkat</legend>${lab("Ringkasan <small>2–3 kalimat, ±60 kata. Bukti terkuatmu, bukan kata sifat.</small>", area("summary", cv.summary, "", 4), true)}</fieldset>
  <fieldset><legend>Pengalaman kerja & magang</legend>${blocks("experience")}<button type="button" class="btn-ghost dark" data-add="experience">+ Tambah pengalaman</button></fieldset>
  <fieldset><legend>Proyek, organisasi, PKL/KKN, skripsi</legend>${blocks("projects", true)}<button type="button" class="btn-ghost dark" data-add="projects">+ Tambah proyek</button></fieldset>
  <fieldset><legend>Keahlian & tools</legend>${cv.skills.map((s, i) => `<div class="cv-skillrow">${inp(`skills.${i}.group`, s.group, "Kategori")}${inp(`skills.${i}.items`, s.items, "Item, dipisah koma")}<button type="button" class="linkish danger" data-del="skills.${i}" aria-label="Hapus">×</button></div>`).join("")}
    <button type="button" class="btn-ghost dark" data-add="skills">+ Tambah kategori</button></fieldset>
  <fieldset><legend>Pendidikan</legend>${cv.education.map((e, i) => `<div class="cv-block"><div class="cv-block-h"><b>Pendidikan ${i + 1}</b><span><button type="button" class="linkish danger" data-del="education.${i}">Hapus</button></span></div>
    ${lab("Institusi", inp(`education.${i}.school`, e.school))}${lab("Gelar & jurusan", inp(`education.${i}.degree`, e.degree, "S1 Ilmu Hukum"))}
    ${lab("Mulai", inp(`education.${i}.start`, e.start, "Agu 2021"))}${lab("Selesai", inp(`education.${i}.end`, e.end, "Mar 2025"))}
    ${lab("Detail <small>IPK, predikat, judul skripsi</small>", inp(`education.${i}.detail`, e.detail, "IPK 3,62/4,00"), true)}</div>`).join("")}
    <button type="button" class="btn-ghost dark" data-add="education">+ Tambah pendidikan</button></fieldset>
  <fieldset><legend>Sertifikasi & pelatihan</legend>${cv.certs.map((x, i) => `<div class="cv-skillrow four">${inp(`certs.${i}.name`, x.name, "Nama sertifikat")}${inp(`certs.${i}.issuer`, x.issuer, "Penerbit")}${inp(`certs.${i}.date`, x.date, "Des 2024")}${inp(`certs.${i}.url`, x.url, "Link (opsional)")}<button type="button" class="linkish danger" data-del="certs.${i}" aria-label="Hapus">×</button></div>`).join("")}
    <button type="button" class="btn-ghost dark" data-add="certs">+ Tambah sertifikat</button></fieldset>`;
}
function setPath(o, path, v) {
  const k = path.split("."), last = k.pop();
  const t = k.reduce((a, x) => a[/^\d+$/.test(x) ? +x : x], o);
  t[last] = last === "bullets" ? lines(v) : v;
}
function getArr(path) { const k = path.split("."), i = +k.pop(); return [k.reduce((a, x) => a[x], S.cv), i]; }

/* ---------- Render ---------- */
function render() {
  const sec = $("#cvSec"); if (!sec) return;
  const s = st(), live = s.schema.live, v3 = live && (s.schema.version || 2) >= 3;
  const key = keyOf();
  if (key !== S.key && !S.touched) { // data baru dari sheet (atau profil berubah)
    S.key = key; S.cv = normalize(s.schema.cv ? JSON.parse(JSON.stringify(s.schema.cv)) : null, s.profile);
    S.saved = s.schema.cv ? "1" : ""; S.proposal = null;
    if ($("#cvForm").contains(document.activeElement)) document.activeElement.blur();
  }
  if (!S.cv) S.cv = normalize(null, s.profile);
  const g = guideFor(s.profile);
  $("#cvGuide").innerHTML = `<span class="k">Dipersonalisasi untuk latar ${esc(g.name)}${s.profile.major ? " · " + esc(s.profile.major) : ""}</span>
    <p>Kata kerja yang kuat di bidangmu: <b>${g.verbs.map(esc).join(", ")}</b>. Yang biasa dicari rekruter: ${esc(g.proof)}.</p>
    <p class="muted small">Contoh poin yang kuat (gaya saja, isi dengan faktamu): “${esc(g.ex)}”</p>`;
  $("#cvStatus").innerHTML = !live ? "Hubungkan dashboard ke Google Sheet supaya CV bisa disimpan dan dirapikan AI."
    : !v3 ? "Apps Script-mu masih versi lama. Tempel ulang kode terbaru (Profil → Koneksi → Salin kode) lalu terapkan Versi baru untuk menyimpan CV dan memakai AI."
    : !s.schema.ai ? `AI belum aktif. Di Apps Script: ⚙ Setelan proyek → Properti skrip → tambahkan <code>ANTHROPIC_API_KEY</code>. CV tetap bisa disimpan dan dicek tanpa AI.`
    : "AI aktif · CV tersimpan di tab “CV” pada Google Sheet-mu.";
  $("#cvStatus").className = "cv-status " + (live && v3 && s.schema.ai ? "ok" : "warn");
  $$("[data-lang]").forEach(b => b.classList.toggle("on", b.dataset.lang === S.cv.lang));
  $$("#cvAi, #cvTailorGo").forEach(b => b.disabled = !(v3 && s.schema.ai));
  $("#cvSave").disabled = !v3;
  const t = $("#cvTarget");
  if (document.activeElement?.closest("#cvTarget") == null) { t.elements.title.value = S.cv.target.title; t.elements.company.value = S.cv.target.company; t.elements.jd.value = S.cv.target.jd; }
  const jobs = (ES.scoredJobs?.() || []).slice(0, 30);
  $("#cvJobPick").innerHTML = `<option value="">${jobs.length ? "— ambil dari Lowongan untukmu —" : "Belum ada lowongan di feed"}</option>` + jobs.map((j, i) => `<option value="${i}">${esc(j.title)} · ${esc(j.company || "")} (${j.match}%)</option>`).join("");
  if (!$("#cvForm").contains(document.activeElement)) $("#cvForm").innerHTML = editorHtml(S.cv);
  renderPreview(); renderLint();
}
function renderPreview() {
  const P = S.proposal;
  $("#cvPaper").innerHTML = P ? paper(P.cv, { banner: "" }) : paper(S.cv);
  $("#cvPaper").classList.toggle("proposal", !!P);
  $("#cvReview").hidden = !P;
  if (P) {
    const r = P.result;
    $("#cvReview").innerHTML = `<span class="k">Usulan AI · belum dipakai</span><h4>${P.mode === "tailor" ? `Disesuaikan untuk ${esc(S.cv.target.title || "lowongan")}${S.cv.target.company ? " di " + esc(S.cv.target.company) : ""}` : "CV dirapikan"}</h4>
      ${r.notes?.length ? `<p class="k2">Yang diubah</p><ul>${r.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      ${r.gaps?.length ? `<p class="k2">Lengkapi supaya makin kuat</p><ul class="gaps">${r.gaps.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      ${r.keywords?.matched?.length || r.keywords?.missing?.length ? `<p class="k2">Kata kunci lowongan</p><div class="kw">${(r.keywords.matched || []).map(k => `<span class="hit">✓ ${esc(k)}</span>`).join("")}${(r.keywords.missing || []).map(k => `<span class="miss">${esc(k)}</span>`).join("")}</div>
        ${r.keywords.missing?.length ? `<p class="muted small">Kata kunci abu-abu belum terbukti di CV-mu. Tambahkan lewat catatan hanya jika kamu benar-benar punya pengalamannya.</p>` : ""}` : ""}
      <div class="form-actions"><button class="btn-pill dark" type="button" id="cvApply">Pakai hasil ini</button><button class="btn-ghost dark" type="button" id="cvDiscard">Buang</button></div>`;
  }
  $("#cvDirty").textContent = dirty() ? "Ada perubahan yang belum disimpan" : S.saved ? "Tersimpan di Google Sheet" : "";
}
function renderLint() {
  const g = guideFor(st().profile), { score, items } = lint(S.cv, g);
  const lv = { hi: "Penting", mid: "Perbaiki", low: "Saran" };
  $("#cvLint").innerHTML = `<div class="cv-score" style="--p:${score}"><b>${score}</b><span>Skor CV</span></div>
    <div>${items.length ? `<ul>${items.slice(0, 12).map(x => `<li class="${x.lv}"><em>${lv[x.lv]}</em><b>${esc(x.where)}</b> ${esc(x.msg)}</li>`).join("")}</ul>${items.length > 12 ? `<p class="muted small">+${items.length - 12} catatan lain.</p>` : ""}`
      : `<p>CV-mu sudah rapi menurut cek dasar. Sesuaikan ke lowongan sebelum melamar.</p>`}</div>`;
}

/* ---------- Aksi ---------- */
const aiProfile = p => { const { name, domicile, salary, cv, portfolio, weekly, ...rest } = p; return rest; };
const forAi = cv => { const { name, contact, target, lang, ...rest } = cv; return rest; };
async function runAi(btn, mode) {
  const s = st(), g = guideFor(s.profile);
  if (mode === "tailor" && !S.cv.target.jd.trim()) { toast("Tempel deskripsi lowongan dulu", "err", "AI butuh isi lowongan untuk menyesuaikan CV."); $("#cvTarget").elements.jd.focus(); return; }
  let res;
  const ok = await ES.submitWith(btn, async () => {
    res = await ES.apiPost({ action: "aiCv", mode, lang: S.cv.lang, cv: forAi(S.cv), profile: aiProfile(s.profile), guide: guideText(g, s.profile), target: S.cv.target, note: $("#cvTarget").elements.note.value.trim() });
  }, mode === "tailor" ? "Menyesuaikan…" : "Merapikan…", { load: "AI sedang menulis ulang CV-mu…", loadSub: "Biasanya 20–60 detik", fail: "AI gagal" });
  if (!ok || !res?.result?.cv) return;
  S.proposal = { mode, result: res.result, cv: { ...S.cv, ...res.result.cv } };
  renderPreview(); toast("Usulan AI siap", "ok", "Cek pratinjau, lalu pakai atau buang");
  ES.scrollTo($("#cvReview"));
}
async function save(btn) {
  let ok = await ES.submitWith(btn, () => ES.apiPost({ action: "saveCv", cv: S.cv }), "Menyimpan…");
  if (ok) { S.touched = false; S.saved = "1"; st().schema.cv = JSON.parse(JSON.stringify(S.cv)); S.key = keyOf(); renderPreview(); toast("CV tersimpan", "ok", "Tab “CV” di Google Sheet diperbarui"); }
}
function download() {
  const cv = S.proposal ? S.proposal.cv : S.cv;
  if (/\[NEED/i.test(JSON.stringify(cv)) && !confirm("Masih ada penanda [NEED: …] di CV. Tetap unduh?")) return;
  const title = document.title; document.title = `CV_${(cv.name || "Nama").replace(/\s+/g, "_")}${cv.target.company ? "_" + cv.target.company.replace(/\s+/g, "_") : ""}`;
  document.body.classList.add("print-cv"); window.print();
  setTimeout(() => { document.body.classList.remove("print-cv"); document.title = title; }, 300);
}

function bind() {
  const sec = $("#cvSec"); if (!sec) return;
  let tm;
  $("#cvForm").addEventListener("input", e => {
    const el = e.target.closest("[data-p]"); if (!el) return;
    setPath(S.cv, el.dataset.p, el.value); touch();
    clearTimeout(tm); tm = setTimeout(() => { if (!S.proposal) renderPreview(); else $("#cvDirty").textContent = "Ada perubahan yang belum disimpan"; renderLint(); }, 180);
  });
  $("#cvForm").addEventListener("click", e => {
    const add = e.target.closest("[data-add]"), del = e.target.closest("[data-del]"), mv = e.target.closest("[data-mv]");
    if (add) { const k = add.dataset.add; S.cv[k].push(k === "skills" ? { group: "", items: "" } : k === "education" ? { school: "", degree: "", start: "", end: "", detail: "" } : k === "certs" ? { name: "", issuer: "", date: "", url: "" } : item()); }
    else if (del) { if (!confirm("Hapus bagian ini?")) return; const [a, i] = getArr(del.dataset.del); a.splice(i, 1); }
    else if (mv) { const [p, d] = mv.dataset.mv.split(":"); const [a, i] = getArr(p), j = i + +d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; }
    else return;
    touch(); $("#cvForm").innerHTML = editorHtml(S.cv); renderPreview(); renderLint();
  });
  $$("[data-lang]").forEach(b => b.onclick = () => { S.cv.lang = b.dataset.lang; touch(); render(); });
  $("#cvTarget").addEventListener("input", e => { const f = e.currentTarget.elements; Object.assign(S.cv.target, { title: f.title.value, company: f.company.value, jd: f.jd.value }); touch(); clearTimeout(tm); tm = setTimeout(() => { renderLint(); renderPreview(); }, 250); });
  $("#cvJobPick").onchange = e => {
    const j = (ES.scoredJobs?.() || [])[+e.target.value]; if (!j) return;
    Object.assign(S.cv.target, { title: j.title || "", company: j.company || "", jd: [j.title, j.company, j.location, j.description].filter(Boolean).join("\n") });
    const f = $("#cvTarget").elements; f.title.value = S.cv.target.title; f.company.value = S.cv.target.company; f.jd.value = S.cv.target.jd;
    renderLint(); toast("Lowongan dipilih", "info", "Deskripsi dari feed biasanya terpotong; tempel versi lengkapnya jika ada.");
  };
  $("#cvAi").onclick = e => runAi(e.currentTarget, "polish");
  $("#cvTailorGo").onclick = e => runAi(e.currentTarget, "tailor");
  $("#cvSave").onclick = e => save(e.currentTarget);
  $("#cvPrint").onclick = download;
  $("#cvReset").onclick = () => { if (!confirm("Isi ulang CV dari data Profil? Perubahan yang belum disimpan akan hilang.")) return; S.cv = normalize({ lang: S.cv.lang }, st().profile); S.proposal = null; touch(); $("#cvForm").innerHTML = editorHtml(S.cv); renderPreview(); renderLint(); };
  $("#cvReview").addEventListener("click", e => {
    if (e.target.id === "cvApply") { S.cv = normalize(S.proposal.cv, st().profile); S.proposal = null; touch(); $("#cvForm").innerHTML = editorHtml(S.cv); renderPreview(); renderLint(); toast("Hasil AI dipakai", "ok", "Periksa lagi, lalu tekan Simpan CV"); }
    if (e.target.id === "cvDiscard") { S.proposal = null; renderPreview(); }
  });
  addEventListener("beforeunload", e => { if (S.cv && dirty() && st().schema.live) { e.preventDefault(); e.returnValue = ""; } });
}

window.ESCV = { render, lint, guideFor, paper, normalize };
bind();
})();
