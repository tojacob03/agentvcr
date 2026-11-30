// Collects public usage numbers once a day and merges them into a JSON file
// that https://tojacob03.github.io/agentvcr/stats/ draws. Run by
// .github/workflows/stats.yml, which keeps the file on the `stats` branch.
//
//   node scripts/stats.mjs <stats.json>
//
// npm:     daily downloads, kept forever by npm, backfilled on the first run.
// GitHub:  clones and views, which GitHub keeps for 14 days only, so they are
//          saved here day by day. Needs STATS_TOKEN (fine-grained, this repo,
//          Administration: read-only); without it these are skipped.
// Also:    stars and forks, and public repositories that use the Action.
// Nothing here measures people: no analytics, cookies or pings anywhere.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const REPO = 'tojacob03/agentvcr';
const PKG = 'agentvcr-cli';
const file = process.argv[2] || 'stats.json';
const token = process.env.STATS_TOKEN || '';
const fallbackToken = process.env.GITHUB_TOKEN || '';

const day = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return day(d); };
const yesterday = addDays(day(new Date()), -1);

const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
data.package = PKG;
data.repo = REPO;
data.daily ??= {};
data.snapshots ??= {};
data.notes ??= [];
const row = (d) => (data.daily[d] ??= {});

async function get(url, auth) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'agentvcr-stats' };
  if (auth) headers.Authorization = `Bearer ${auth}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const hint = res.status === 403 && url.includes('/traffic/')
      ? ' (STATS_TOKEN needs access to this repository and the permission Administration: read-only)' : '';
    throw new Error(`${res.status} ${url}${hint}`);
  }
  return res.json();
}

// npm: from the day after the last recorded day (or the first publish) to yesterday,
// in chunks under npm's 18-month limit.
async function npm() {
  const known = Object.keys(data.daily).filter((d) => data.daily[d].npm !== undefined).sort();
  let start = known.length ? addDays(known.at(-1), -3) : null; // re-read the last days: npm fills them in late
  if (!start) start = (await get(`https://registry.npmjs.org/${PKG}`)).time.created.slice(0, 10);
  while (start <= yesterday) {
    const end = [addDays(start, 500), yesterday].sort()[0];
    const r = await get(`https://api.npmjs.org/downloads/range/${start}:${end}/${PKG}`);
    for (const { day: d, downloads } of r.downloads) row(d).npm = downloads;
    start = addDays(end, 1);
  }
}

// GitHub traffic: the last 14 days, per day. Newer reads overwrite older ones.
async function traffic() {
  if (!token) { console.log('traffic: no STATS_TOKEN, skipped'); return; }
  const today = day(new Date());
  for (const kind of ['clones', 'views']) {
    const r = await get(`https://api.github.com/repos/${REPO}/traffic/${kind}?per=day`, token);
    // Totals over the whole 14 days: a person who clones on three days counts once here.
    (data.snapshots[today] ??= {})[`${kind}14`] = r.count;
    data.snapshots[today][`${kind}Unique14`] = r.uniques;
    for (const t of r[kind]) {
      const d = t.timestamp.slice(0, 10);
      if (d > yesterday) continue; // today is still counting
      row(d)[kind] = t.count;
      row(d)[`${kind}Unique`] = t.uniques;
    }
  }
}

async function snapshot() {
  const today = day(new Date());
  const repo = await get(`https://api.github.com/repos/${REPO}`, token || fallbackToken);
  const snap = { stars: repo.stargazers_count, forks: repo.forks_count, watchers: repo.subscribers_count };
  // Public workflows that use the Action, other than this repository's own.
  try {
    const q = encodeURIComponent(`"${REPO}@" path:.github/workflows -repo:${REPO}`);
    const r = await get(`https://api.github.com/search/code?q=${q}&per_page=100`, token || fallbackToken);
    snap.actionRepos = new Set(r.items.map((i) => i.repository.full_name)).size;
  } catch (e) {
    console.log(`action search skipped: ${e.message}`);
  }
  data.snapshots[today] = { ...data.snapshots[today], ...snap };
}

for (const [name, step] of [['npm', npm], ['traffic', traffic], ['snapshot', snapshot]]) {
  try { await step(); } catch (e) { console.log(`${name} failed: ${e.message}`); process.exitCode = 1; }
}

data.updated = new Date().toISOString();
data.daily = Object.fromEntries(Object.entries(data.daily).sort(([a], [b]) => a.localeCompare(b)));
data.snapshots = Object.fromEntries(Object.entries(data.snapshots).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
const days = Object.keys(data.daily);
console.log(`stats: ${days.length} days (${days[0]} to ${days.at(-1)}), snapshot ${JSON.stringify(data.snapshots[day(new Date())] || {})}`);
