// The only file that knows the data services. TVmaze: free, no key, CC BY-SA.
import { packShow, isHebrew, englishTitles, mergeHits } from './logic.js';
const BASE = 'https://api.tvmaze.com';
const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(path, tries = 3) {
  const r = await fetch(BASE + path, { signal: AbortSignal.timeout(15000) });
  if (r.status === 429 && tries > 1) { await wait(4000); return get(path, tries - 1); }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
const find = async q => (await get('/search/shows?q=' + encodeURIComponent(q))).map(x => packShow(x.show));

// TVmaze knows few Hebrew names, so Hebrew Wikipedia supplies the English one.
async function hebrewTitles(q) {
  const p = new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: q + ' סדרת טלוויזיה', gsrlimit: 10,
    prop: 'langlinks|description', lllang: 'en', lllimit: 'max', format: 'json', formatversion: 2, origin: '*' });
  const r = await fetch('https://he.wikipedia.org/w/api.php?' + p, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return englishTitles((await r.json()).query?.pages || [], q);
}
export async function search(q) {
  if (!isHebrew(q)) return find(q);
  const [direct, titles] = await Promise.all([find(q), hebrewTitles(q).catch(() => [])]);
  const lists = await Promise.all(titles.map(t => find(t).catch(() => [])));
  return mergeHits(direct, titles, lists);
}
export const load = async id => packShow(await get(`/shows/${Number(id)}?embed=episodes`));
