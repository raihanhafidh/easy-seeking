// Easy Seeking — pengumpul lowongan terjadwal (dijalankan GitHub Actions).
// Membaca tab Profil di Google Sheet, mencari lowongan via API, lalu menulis data/jobs.json.
//
// Sumber (aktif jika kunci tersedia sebagai repository secret):
//   RAPIDAPI_KEY  → JSearch (agregat Google for Jobs: LinkedIn, Indeed, Glints, JobStreet, Glassdoor, dll.)
//   JOOBLE_KEY    → Jooble (agregator lowongan, termasuk Indonesia)
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const { ESMatch: M } = require("../match.js");

// Robot mengecek profil tiap 2 jam, tapi kuota gratis JSearch ~200 request/bulan. Jadi:
// - pencarian rutin dijatah DAILY per hari, dibagi rata ke semua orang (yang paling lama tidak diperbarui didahulukan)
// - profil yang baru berubah langsung dicarikan, boleh memakai EXTRA per hari
// - total sebulan tidak melewati MONTHLY
const DAILY = +(process.env.JSEARCH_DAILY || 5), EXTRA = 3, MONTHLY = +(process.env.JSEARCH_MONTHLY || 190);
const KEEP_DAYS = 21, MAX_JOBS = 250, HOUR = 3600e3;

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
    level: get(/level pengalaman/i), workMode: get(/sistem kerja/i), skills: get(/skill/i), interests: get(/bidang yang diminati/i), about: ""
  };
}

function queries(p) {
  const roles = M.list(p.roles).slice(0, 5), edu = M.eduInfo(p.major, p.eduLevel).roles;
  // target posisi didahulukan; posisi dari jurusan melengkapi sampai 6 kata kunci supaya hasilnya bervariasi
  const all = [...roles, ...(roles.length ? [] : M.list(p.interests).slice(0, 2)), ...edu], seen = new Set();
  return all.filter(r => { const k = r.toLowerCase(); return !seen.has(k) && seen.add(k); }).slice(0, 6);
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

const readJson = async (url, dflt) => { try { return JSON.parse(await readFile(url, "utf8")); } catch { return dflt; } };
const DATA = new URL("../data/", import.meta.url);
const feedFile = id => new URL(`jobs-${id}.json`, DATA);

/** Siapa yang dicarikan pada run ini, dan berapa kata kunci. Dipisah supaya mudah diuji. */
export function plan(feeds, usage, now) {
  const active = feeds.filter(f => f.qs.length), out = [];
  let used = usage.used, month = usage.monthUsed;
  const take = (f, n, cap) => {
    n = Math.max(0, Math.min(n, f.qs.length, cap - used, MONTHLY - month));
    used += n; month += n; out.push({ ...f, take: n });
  };
  const last = f => f.prev.searchedAt ? new Date(f.prev.searchedAt).getTime() : 0;
  const changed = active.filter(f => f.prev.profileKey !== f.key).sort((a, b) => last(a) - last(b));
  changed.forEach(f => take(f, 2, DAILY + EXTRA));
  const gap = 24 * HOUR / DAILY * active.length - HOUR; // jarak antarpencarian per orang
  active.filter(f => !changed.includes(f) && now - last(f) >= gap).sort((a, b) => last(a) - last(b)).slice(0, 1).forEach(f => take(f, 1, DAILY));
  return out;
}

async function runFeed(f, usage) {
  const { id, p, qs, prev, key } = f, changed = prev.profileKey !== key;
  const loc = M.list(p.location)[0] || "Indonesia", fresh = /fresh|kurang/i.test(p.level) || !p.level;
  const start = changed ? 0 : (prev.cursor || 0), pick = Array.from({ length: f.take }, (_, i) => qs[(start + i) % qs.length]);
  const status = {}, found = [];
  let done = 0;
  if (!process.env.RAPIDAPI_KEY) status.jsearch = "no-key";
  else if (!pick.length) status.jsearch = "menunggu jatah kuota";
  else {
    try { for (const q of pick) { usage.used++; usage.monthUsed++; found.push(...await jsearch(q, loc, fresh)); done++; } status.jsearch = `ok: ${pick.join(", ")}`; }
    catch (e) { status.jsearch = `error: ${e.message}`; }
  }
  if (process.env.JOOBLE_KEY) {
    try { for (const q of qs) found.push(...await jooble(q, loc)); status.jooble = "ok"; done++; }
    catch (e) { status.jooble = `error: ${e.message}`; }
  } else status.jooble = "no-key";
  if (!done) { console.log(`[${id}] tidak diperbarui`, status); return; } // coba lagi di run berikutnya

  const now = new Date().toISOString(), cutoff = Date.now() - KEEP_DAYS * 864e5, map = new Map(), T = M.profileTerms(p);
  // profil berubah: lowongan lama yang tidak cocok lagi dibuang
  const old = (prev.jobs || []).filter(j => !changed || !prev.profileKey || M.scoreJob(j, T).score >= 30);
  const had = new Set(old.map(j => j.id || idOf(j)));
  for (const j of [...old, ...found.map(j => ({ ...j, firstSeen: now }))]) {
    if (!j.title || !j.url) continue;
    const jid = idOf(j), seen = new Date(j.postedAt || j.firstSeen || now).getTime();
    if (seen < cutoff) continue;
    map.set(jid, { ...map.get(jid), ...j, id: jid, firstSeen: map.get(jid)?.firstSeen || j.firstSeen || now });
  }
  const jobs = [...map.values()].map(j => ({ ...j, score: M.scoreJob(j, T).score }))
    .sort((a, b) => b.score - a.score || new Date(b.postedAt || b.firstSeen) - new Date(a.postedAt || a.firstSeen)).slice(0, MAX_JOBS);
  const added = jobs.filter(j => !had.has(j.id)).length;
  await writeFile(feedFile(id), JSON.stringify({ generatedAt: now, searchedAt: now, profileKey: key, cursor: (start + pick.length) % qs.length, location: loc, queries: qs, status, added, jobs }, null, 1));
  console.log(`[${id}] queries=${qs.join(" | ")} loc=${loc} found=${found.length} baru=${added} total=${jobs.length}`, status);
}

async function main() {
  if (!FEEDS.length) { console.log("FEEDS kosong: isi repository secret FEEDS dengan URL Apps Script (satu per baris)."); return; }
  await mkdir(DATA, { recursive: true });
  const feeds = [];
  let failed = 0;
  for (const api of [...new Set(FEEDS)]) {
    const id = feedId(api);
    try {
      const p = await readProfile(api), qs = queries(p);
      if (!qs.length) { console.log(`[${id}] profil belum diisi, dilewati`); continue; }
      const key = createHash("sha256").update(JSON.stringify([p.location, p.level, qs])).digest("hex").slice(0, 12);
      feeds.push({ id, p, qs, key, prev: await readJson(feedFile(id), { jobs: [] }) });
    } catch (e) { failed++; console.error(`::warning::[${id}] gagal: ${e.message}`); }
  }
  const usageFile = new URL("usage.json", DATA), day = new Date().toISOString().slice(0, 10), u = await readJson(usageFile, {});
  const usage = { day, used: u.day === day ? u.used : 0, monthUsed: (u.day || "").slice(0, 7) === day.slice(0, 7) ? u.monthUsed : 0 };
  const before = usage.used, todo = plan(feeds, usage, Date.now());
  if (!todo.length) console.log("Semua feed masih segar.");
  for (const f of todo) {
    try { await runFeed(f, usage); } catch (e) { failed++; console.error(`::warning::[${f.id}] gagal: ${e.message}`); }
  }
  if (usage.used !== before) await writeFile(usageFile, JSON.stringify(usage));
  if (failed && failed >= FEEDS.length) process.exit(1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e); process.exit(1); });
