// The only file that knows the data service. TVmaze: free, no key, CC BY-SA.
import { packShow } from './logic.js';
const BASE = 'https://api.tvmaze.com';
const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(path, tries = 3) {
  const r = await fetch(BASE + path, { signal: AbortSignal.timeout(15000) });
  if (r.status === 429 && tries > 1) { await wait(4000); return get(path, tries - 1); }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
export const search = async q => (await get('/search/shows?q=' + encodeURIComponent(q))).map(x => packShow(x.show));
export const load = async id => packShow(await get(`/shows/${Number(id)}?embed=episodes`));
