// Easy Seeking — pengumpul lowongan terjadwal (dijalankan GitHub Actions).
// Membaca tab Profil di Google Sheet, mencari lowongan via API, lalu menulis data/jobs.json.
//
// Sumber (aktif jika kunci tersedia sebagai repository secret):
//   RAPIDAPI_KEY  → JSearch (agregat Google for Jobs: LinkedIn, Indeed, Glints, JobStreet, Glassdoor, dll.)
//   JOOBLE_KEY    → Jooble (agregator lowongan, termasuk Indonesia)
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
const require = createRequire(import.meta.url);
const { ESMatch: M } = require("../match.js");

// Kuota gratis JSearch ~200 request/bulan = ±2 per run (3 run/hari). Dibagi rata ke semua orang.
const JSEARCH_BUDGET = +(process.env.JSEARCH_QUERIES_PER_RUN || 2);
const KEEP_DAYS = 30, MAX_JOBS = 250;

function parseCSV(t) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
// Daftar URL Apps Script (satu per orang), dari repository secret FEEDS: dipisah baris baru, spasi, atau koma.
const FEEDS = String(process.env.FEEDS || "").split(/[\s,]+/).filter(u => /^https:\/\/script\.google\.com\//.test(u));
const feedId = url => createHash("sha256").update(url.trim()).digest("hex").slice(0, 16);

async function readProfile(api) {
  // v2: ?action=terms (tanpa PIN, hanya kata kunci pencarian). v1: ?action=read.
  const getJson = async url => {
    const r = await fetch(url), t = await r.text();
    try { return JSON.parse(t); }
    catch { throw new Error(`bukan JSON (HTTP ${r.status}, halaman: "${(t.match(/<title>([^<]*)/i) || [])[1] || t.slice(0, 80)}")`); }
  };
  let j = await getJson(`${api}?action=terms`);
  if (!j.ok || !j.profile) j = await getJson(`${api}?action=read`);
  if (!j.ok || !j.profile) throw new Error(`profil tidak terbaca (${j.error || "format tidak dikenal"})`);
  const rows = j.profile.map(f => [f.label, f.value]);
  const get = re => (rows.find(row => re.test(row[0] || "")) || [])[1]?.trim() || "";
  return {
    location: get(/lokasi/i), roles: get(/target posisi/i), major: get(/jurusan/i), eduLevel: get(/pendidikan terakhir/i),
    level: get(/level pengalaman/i), workMode: get(/sistem kerja/i), skills: get(/skill/i), about: get(/deskripsi diri/i)
  };
}

function queries(p) {
  const roles = [...new Set([...M.list(p.roles).slice(0, 4), ...M.eduInfo(p.major, p.eduLevel).roles.slice(0, 2)])];
  return roles.length ? roles : ["Admin", "Customer Service"];
}
const clean = s => String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const idOf = j => (j.url || `${j.company}|${j.title}`).toLowerCase().replace(/[?#].*$/, "");

async function jsearch(role, loc, fresh) {
  // Filter date_posted/language di JSearch v2 justru mengosongkan hasil Indonesia; umur lowongan disaring lewat KEEP_DAYS.
  const q = new URLSearchParams({ query: `${role}${fresh ? " fresh graduate" : ""} jobs in ${loc}`, page: "1", num_pages: "1", country: "id" });
  const headers = { "x-rapidapi-key": process.env.RAPIDAPI_KEY, "x-rapidapi-host": "jsearch.p.rapidapi.com" };
  let r;
  for (const path of ["search-v2", "search"]) { // JSearch pernah mengganti nama endpoint
    r = await fetch(`https://jsearch.p.rapidapi.com/${path}?${q}`, { headers });
    if (r.status !== 404) break;
  }
  if (!r.ok) throw new Error(`JSearch ${r.status} ${(await r.text()).slice(0, 160)}`);
  const body = await r.json();
  const data = Array.isArray(body.data) ? body.data : body.data?.jobs || body.jobs || [];
  if (!data.length) console.log(`JSearch "${role}" kosong; bentuk respon:`, JSON.stringify(body).slice(0, 300));
  return data.map(j => ({
    title: j.job_title, company: j.employer_name, location: [j.job_city, j.job_state].filter(Boolean).join(", ") || j.job_country,
    url: j.job_apply_link || j.job_google_link, source: "JSearch", via: j.job_publisher || "Google Jobs",
    postedAt: j.job_posted_at_datetime_utc || null, type: j.job_employment_type || "", remote: !!j.job_is_remote,
    description: clean(j.job_description).slice(0, 900), query: role
  }));
}
async function jooble(role, loc) {
  const host = process.env.JOOBLE_HOST || "jooble.org";
  const r = await fetch(`https://${host}/api/${process.env.JOOBLE_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keywords: role, location: loc, page: "1" }) });
  if (!r.ok) throw new Error(`Jooble ${r.status}`);
  const { jobs = [] } = await r.json();
  return jobs.map(j => ({
    title: clean(j.title), company: j.company, location: j.location, url: j.link, source: "Jooble", via: j.source || "Jooble",
    postedAt: j.updated || null, type: j.type || "", remote: /remote/i.test(`${j.title} ${j.location}`),
    description: clean(j.snippet).slice(0, 900), salary: j.salary || "", query: role
  }));
}

async function runFeed(api, perRun) {
  const OUT = new URL(`../data/jobs-${feedId(api)}.json`, import.meta.url);
  let prev = { jobs: [] };
  try { prev = JSON.parse(await readFile(OUT, "utf8")); } catch {}
  const p = await readProfile(api);
  const loc = M.list(p.location)[0] || "Indonesia";
  const qs = queries(p), fresh = /fresh|kurang/i.test(p.level) || !p.level;
  const status = {}, found = [];

  if (process.env.RAPIDAPI_KEY) {
    // rotasi query antar-run supaya semua posisi kebagian tanpa menghabiskan kuota
    const slot = Math.floor(Date.now() / (8 * 3600e3));
    const pick = Array.from({ length: Math.min(perRun, qs.length) }, (_, i) => qs[(slot * perRun + i) % qs.length]);
    try { for (const q of pick) found.push(...await jsearch(q, loc, fresh)); status.jsearch = `ok: ${pick.join(", ")}`; }
    catch (e) { status.jsearch = `error: ${e.message}`; }
  } else status.jsearch = "no-key";
  if (process.env.JOOBLE_KEY) {
    try { for (const q of qs) found.push(...await jooble(q, loc)); status.jooble = "ok"; }
    catch (e) { status.jooble = `error: ${e.message}`; }
  } else status.jooble = "no-key";

  const now = new Date().toISOString(), cutoff = Date.now() - KEEP_DAYS * 864e5, map = new Map();
  for (const j of [...prev.jobs, ...found.map(j => ({ ...j, firstSeen: now }))]) {
    if (!j.title || !j.url) continue;
    const id = idOf(j), seen = new Date(j.postedAt || j.firstSeen || now).getTime();
    if (seen < cutoff) continue;
    map.set(id, { ...map.get(id), ...j, id, firstSeen: map.get(id)?.firstSeen || j.firstSeen || now });
  }
  const T = M.profileTerms(p);
  const jobs = [...map.values()].map(j => ({ ...j, score: M.scoreJob(j, T).score }))
    .sort((a, b) => b.score - a.score || new Date(b.postedAt || b.firstSeen) - new Date(a.postedAt || a.firstSeen)).slice(0, MAX_JOBS);
  await writeFile(OUT, JSON.stringify({ generatedAt: now, location: loc, queries: qs, status, added: found.length, jobs }, null, 1));
  console.log(`[${feedId(api)}] queries=${qs.join(" | ")} loc=${loc} found=${found.length} total=${jobs.length}`, status);
}

async function main() {
  if (!FEEDS.length) { console.log("FEEDS kosong: isi repository secret FEEDS dengan URL Apps Script (satu per baris)."); return; }
  await mkdir(new URL("../data/", import.meta.url), { recursive: true });
  const perRun = Math.max(1, Math.floor(JSEARCH_BUDGET / FEEDS.length));
  let failed = 0;
  for (const api of FEEDS) {
    try { await runFeed(api, perRun); }
    catch (e) { failed++; console.error(`[${feedId(api)}] gagal: ${e.message}`); }
  }
  if (failed === FEEDS.length) process.exit(1);
}
main().catch(e => { console.error(e); process.exit(1); });
