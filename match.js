/* Easy Seeking — rekomendasi pendidikan & pencocokan lowongan.
   Dipakai di browser (window.ESMatch) dan di skrip GitHub Actions (require). */
(function (root) {
"use strict";

// Jurusan → posisi yang relevan + kata kunci yang biasa muncul di lowongan
const EDU = [
  { re: /komunikasi|jurnalis|broadcast|humas|public relation|penyiaran/i, label: "Komunikasi", roles: ["Content Creator", "Social Media Specialist", "Public Relations", "Copywriter", "Marketing Communication"], kw: ["komunikasi", "communication", "public relations", "media"] },
  { re: /akuntansi|accounting|keuangan|finance|perbankan|pajak|perpajakan/i, label: "Akuntansi & Keuangan", roles: ["Staf Akuntansi", "Admin Finance", "Staf Pajak", "Teller Bank", "Staf Keuangan"], kw: ["akuntansi", "accounting", "keuangan", "finance"] },
  { re: /manajemen|management|bisnis|business|niaga|kewirausahaan|entrepreneur/i, label: "Manajemen & Bisnis", roles: ["Staf Administrasi", "Marketing Executive", "HR Staff", "Business Development", "Management Trainee"], kw: ["manajemen", "management", "bisnis", "business"] },
  { re: /ekonomi|economics/i, label: "Ekonomi", roles: ["Admin Finance", "Marketing Executive", "Research Analyst", "Staf Administrasi"], kw: ["ekonomi", "economics"] },
  { re: /psikologi|psychology/i, label: "Psikologi", roles: ["HR Staff", "Recruiter", "Customer Service", "Konselor"], kw: ["psikologi", "psychology"] },
  { re: /pendidikan|keguruan|pgsd|paud|tarbiyah|education|fkip/i, label: "Pendidikan", roles: ["Guru", "Tutor", "Admin Sekolah", "Content Edukasi"], kw: ["pendidikan", "education", "guru", "mengajar"] },
  { re: /farmasi|kedokteran|keperawatan|kebidanan|gizi|kesehatan|kesmas|nutrition|medis|herbal/i, label: "Kesehatan", roles: ["Admin Klinik", "Asisten Apoteker", "Medical Representative", "Staf Kesehatan"], kw: ["kesehatan", "health", "farmasi", "klinik"] },
  { re: /informatika|sistem informasi|ilmu komputer|computer|teknologi informasi|\bti\b|\bit\b|software/i, label: "Teknologi Informasi", roles: ["IT Support", "Web Developer", "Data Analyst", "QA Tester"], kw: ["informatika", "computer", "it", "software"] },
  { re: /desain|dkv|design|seni|multimedia|film|animasi/i, label: "Desain & Kreatif", roles: ["Graphic Designer", "Content Creator", "Video Editor", "UI Designer"], kw: ["desain", "design", "kreatif", "creative"] },
  { re: /hukum|law|syariah/i, label: "Hukum", roles: ["Legal Staff", "Legal Officer", "Paralegal", "Legal Admin", "Staf Notaris PPAT", "Compliance Officer", "Contract Administrator", "Legal Drafter", "Industrial Relations", "Claim Analyst"],
    kw: ["hukum", "law", "legal", "kontrak", "contract", "perjanjian", "compliance", "kepatuhan", "litigasi", "litigation", "notaris", "ppat", "perizinan", "regulasi", "regulation", "drafting", "advokat", "paralegal", "corporate"] },
  { re: /sastra|bahasa|english|inggris|linguistik|literature/i, label: "Bahasa & Sastra", roles: ["Content Writer", "Penerjemah", "English Tutor", "Customer Service"], kw: ["bahasa", "english", "writing", "sastra"] },
  { re: /statistik|matematika|statistics|mathematics|aktuaria/i, label: "Statistika & Matematika", roles: ["Data Analyst", "Research Analyst", "Data Entry"], kw: ["statistik", "statistics", "data"] },
  { re: /pariwisata|perhotelan|hospitality|tourism|hotel/i, label: "Pariwisata & Perhotelan", roles: ["Front Office", "Guest Relation", "Travel Consultant", "Reservation Staff"], kw: ["hotel", "hospitality", "pariwisata"] },
  { re: /hubungan internasional|ilmu politik|sosiologi|antropologi|administrasi publik|administrasi negara|ilmu sosial|kesejahteraan sosial/i, label: "Ilmu Sosial", roles: ["Staf Administrasi", "Public Relations", "Research Assistant", "Community Officer"], kw: ["sosial", "social", "research"] },
  { re: /pertanian|agri|kehutanan|biologi|peternakan|perikanan|kimia|fisika|lingkungan/i, label: "Sains & Pertanian", roles: ["Quality Control", "Staf Laboratorium", "Field Officer"], kw: ["laboratorium", "quality control", "lab"] },
  { re: /teknik|engineering|arsitektur/i, label: "Teknik", roles: ["Engineer", "Drafter", "Quality Control", "PPIC Staff"], kw: ["teknik", "engineering"] }
];
const BASIC = ["Admin", "Customer Service", "Sales", "Kasir", "Staf Gudang"];

function eduInfo(major, level) {
  const m = String(major || "");
  const hit = m ? EDU.find(e => e.re.test(m)) : null;
  if (hit) return { label: hit.label, roles: hit.roles, kw: hit.kw, major: m };
  return { label: level ? `Lulusan ${level}` : null, roles: level ? BASIC : [], kw: [], major: m };
}

// Normalisasi istilah Indonesia/Inggris supaya "administrasi" ≈ "admin", dst.
const SYN = {
  administrasi: "admin", administrative: "admin", administration: "admin", administrator: "admin", pengadministrasian: "admin", administratif: "admin",
  konten: "content", kreator: "creator", pelayanan: "service", pelanggan: "customer", cs: "customer service",
  pemasaran: "marketing", penjualan: "sales", akuntansi: "accounting", keuangan: "finance", desainer: "designer", desain: "design",
  staf: "staff", karyawan: "staff", magang: "intern", internship: "intern", sosmed: "social media", penulis: "writer",
  guru: "teacher", pengajar: "teacher", tutor: "teacher", sekretaris: "secretary", resepsionis: "receptionist", gudang: "warehouse"
};
const STOP = new Set("dan atau yang di ke dari untuk dengan pada dalam ini itu sebagai akan adalah serta juga saya aku kami kamu dapat bisa memiliki punya sudah telah lebih tidak bukan oleh para setiap secara tersebut agar karena sangat mampu baik the and or of to in for with on at a an as is are be by from this that you your our we will have has can able work job jobs kerja pekerjaan lowongan perusahaan company team tim".split(" "));

function norm(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}+#\s/&-]/gu, " "); }
function tokens(s) {
  return norm(s).split(/[\s/&-]+/).map(t => SYN[t] || t).join(" ").split(/\s+/).filter(t => t.length > 1 && !STOP.has(t));
}
function list(s) { return String(s || "").split(/[,;\n]/).map(x => x.trim()).filter(Boolean); }

function profileTerms(p) {
  const edu = eduInfo(p.major, p.eduLevel);
  const roles = [...new Set([...list(p.roles), ...edu.roles.slice(0, 6)])];
  const skills = list(p.skills);
  const freq = {};
  tokens([p.about, p.experience, p.interests].join(" ")).forEach(t => freq[t] = (freq[t] || 0) + 1);
  const about = Object.keys(freq).sort((a, b) => freq[b] - freq[a]).slice(0, 40);
  const locs = list(p.location).map(l => l.toLowerCase());
  return { edu, roles, skills, about, locs, fresh: /fresh|kurang dari 1|< ?1/i.test(p.level || "") || !p.level, remote: /remote/i.test(p.workMode || "") };
}

const SENIOR = /\b(senior|sr\.?|lead|head|manager|manajer|supervisor|spv|direktur|director|principal|kepala)\b/i;
const ENTRY = /fresh ?grad|lulusan baru|entry|junior|jr\.?|magang|intern|trainee|tanpa pengalaman|no experience/i;

function scoreJob(job, T) {
  const title = tokens(job.title), titleSet = new Set(title);
  const body = new Set(tokens(`${job.title} ${job.description || ""} ${job.company || ""}`));
  const reasons = [];
  // 1) kemiripan judul dengan target posisi / posisi dari jurusan (maks 45)
  let best = 0, bestRole = null;
  for (const r of T.roles) {
    const rt = tokens(r); if (!rt.length) continue;
    const hit = rt.filter(t => titleSet.has(t)).length / rt.length;
    if (hit > best) { best = hit; bestRole = r; }
  }
  const sTitle = best * 45;
  if (best >= .5) reasons.push(`posisi mirip ${bestRole}`);
  // 2) skill yang disebut di lowongan (maks 22)
  const skillHits = T.skills.filter(s => { const st = tokens(s); return st.length && st.every(t => body.has(t)); });
  const sSkill = Math.min(1, skillHits.length / 3) * 22;
  if (skillHits.length) reasons.push(`skill ${skillHits.slice(0, 3).join(", ")}`);
  // 3) kecocokan deskripsi diri (maks 15)
  const aboutHits = T.about.filter(t => body.has(t));
  const sAbout = Math.min(1, aboutHits.length / 8) * 15;
  if (aboutHits.length >= 3) reasons.push(`deskripsi diri (${aboutHits.slice(0, 4).join(", ")})`);
  // 4) pendidikan (maks 10)
  const eduHit = T.edu.kw.some(k => body.has(SYN[k] || k)) || /semua jurusan|all major|any major|segala jurusan/i.test(job.description || "");
  const sEdu = eduHit ? 10 : 0;
  if (eduHit && T.edu.label) reasons.push(`sesuai ${T.edu.label}`);
  // 5) lokasi (maks 8)
  const loc = String(job.location || "").toLowerCase();
  const locHit = T.locs.some(l => l && loc.includes(l)) || (T.remote && job.remote);
  const sLoc = locHit ? 8 : 0;
  if (locHit) reasons.push(job.remote && T.remote ? "remote" : `lokasi ${job.location}`);
  // 6) level pengalaman
  let adj = 0;
  if (T.fresh && SENIOR.test(job.title)) adj -= 25;
  if (T.fresh && ENTRY.test(`${job.title} ${job.description || ""}`)) { adj += 6; reasons.push("terbuka untuk fresh graduate"); }
  const score = Math.max(0, Math.min(100, Math.round(sTitle + sSkill + sAbout + sEdu + sLoc + adj)));
  return { score, reasons };
}

root.ESMatch = { EDU, eduInfo, profileTerms, scoreJob, tokens, list };
})(typeof module !== "undefined" && module.exports ? module.exports : window);
