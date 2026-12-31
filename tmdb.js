// Movies, Hebrew texts, streaming services and suggestions, through the service in server/ that holds the TMDB key.
import { PUSH } from './config.js';
export const on = !!PUSH;
const memo = new Map();
async function get(path) {
  const hit = memo.get(path);
  if (hit && Date.now() - hit.at < 36e5) return hit.data;
  const r = await fetch(PUSH + '/t' + path, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const data = await r.json();
  if (memo.size > 200) memo.clear();
  memo.set(path, { at: Date.now(), data });
  return data;
}
export const picture = (path, size = 'w342') => path ? `https://image.tmdb.org/t/p/${size}${path}` : null;
const card = c => ({ ...c, img: picture(c.img) });
export const search = async q => { const r = await get('/search?q=' + encodeURIComponent(q)); return { movies: r.movies.map(card), shows: r.shows.map(card) }; };
export const trending = async () => { const r = await get('/trending'); return { movies: r.movies.map(card), shows: r.shows.map(card) }; };
export const movie = async id => { const r = await get('/movie/' + Number(id)); return { ...card(r), more: r.more.map(card) }; };
export const show = async s => { const r = await get(`/show?imdb=${encodeURIComponent(s.imdb || '')}&tvdb=${encodeURIComponent(s.tvdb || '')}`); return r.id ? { ...r, more: r.more.map(card) } : null; };
export const ids = id => get('/ids/' + Number(id));
export const row = async (type, kind, query = '') => (await get(`/row/${type}/${kind}${query && '?' + query}`)).list.map(card);
export const services = async () => (await get('/services')).list;
