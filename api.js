// Shows and episodes. TVmaze: free, no key, CC BY-SA.
import { faces, packShow, isHebrew, localTitles, mergeHits } from './logic.js';
import { NAMES } from './names.js';
import * as tmdb from './tmdb.js';
const BASE = 'https://api.tvmaze.com';
const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(path, tries = 3) {
  const r = await fetch(BASE + path, { signal: AbortSignal.timeout(15000) });
  if (r.status === 429 && tries > 1) { await wait(4000); return get(path, tries - 1); }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
const find = async q => (await get('/search/shows?q=' + encodeURIComponent(q))).map(x => packShow(x.show));

const casts = new Map();
export async function cast(id) {
  if (!casts.has(id)) casts.set(id, faces(await get(`/shows/${id}/cast`)));
  return casts.get(id);
}

// The TVmaze show behind a TMDB one, or null.
export async function fromTmdb(id) {
  const { imdb, tvdb } = await tmdb.ids(id);
  for (const q of [imdb && 'imdb=' + imdb, tvdb && 'thetvdb=' + tvdb].filter(Boolean)) {
    try { return packShow(await get('/lookup/shows?' + q)); } catch (e) { if (e.message !== 'HTTP 404') throw e; }
  }
  return null;
}
// TVmaze knows few Hebrew names: names.js covers well-known shows, TMDB the rest. `extra` is TMDB's own search.
export async function search(q, extra) {
  if (!isHebrew(q)) return find(q);
  const own = localTitles(NAMES, q);
  const more = own.exact ? [] : extra.then(r => Promise.all(r.shows.slice(0, 4).map(c => fromTmdb(c.id).catch(() => null))));
  let failed = false;
  const [direct, others, ...lists] = await Promise.all([find(q), Promise.resolve(more).catch(() => { failed = true; return []; }), ...own.titles.map(t => find(t).catch(() => []))]);
  return Object.assign(mergeHits([...others.filter(Boolean), ...direct], own.titles, lists), { failed });
}
export const load = async id => packShow(await get(`/shows/${Number(id)}?embed=episodes`));
