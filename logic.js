// Pure rules: no DOM, no network, no storage.

export const packEpisode = e => ({
  id: e.id, s: e.season, n: e.number, t: e.name || '',
  at: e.airstamp || e.airdate || null, r: e.runtime || null,
  i: e.image?.medium?.replace(/^http:/, 'https:') || null,
});

export function packShow(raw) {
  return {
    id: raw.id, name: raw.name, status: raw.status || '',
    year: raw.premiered ? raw.premiered.slice(0, 4) : '',
    where: raw.webChannel?.name || raw.network?.name || '',
    img: raw.image?.medium?.replace(/^http:/, 'https:') || null,
    genres: raw.genres || [],
    about: (raw.summary || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').trim(),
    eps: raw._embedded?.episodes?.map(packEpisode).sort((a, b) => a.s - b.s || a.n - b.n) || [],
  };
}

// An old episode can lack a date: it counts as aired when a later one has aired.
export function airedIds(eps, now) {
  const out = new Set();
  let later = false;
  for (let i = eps.length - 1; i >= 0; i--) {
    const e = eps[i], t = e.at ? Date.parse(e.at) : NaN;
    if (Number.isNaN(t) ? later : t <= now) { out.add(e.id); later = true; }
  }
  return out;
}

export function progress(show, now) {
  const aired = airedIds(show.eps, now);
  const list = show.eps.filter(e => aired.has(e.id));
  const left = list.filter(e => !show.watched[e.id]);
  const upcoming = show.eps.find(e => !aired.has(e.id) && e.at && Date.parse(e.at) > now) || null;
  return { aired, total: list.length, seen: list.length - left.length, left: left.length, next: left[0] || null, upcoming };
}

// Aired, unwatched episodes that come before the given one.
export function unseenBefore(show, id, now) {
  const aired = airedIds(show.eps, now), i = show.eps.findIndex(e => e.id === id);
  return show.eps.slice(0, Math.max(i, 0)).filter(e => aired.has(e.id) && !show.watched[e.id]).map(e => e.id);
}

export function mark(show, ids, on, now) {
  const watched = { ...show.watched };
  for (const id of ids) { if (!on) delete watched[id]; else watched[id] ??= now; }
  return { ...show, watched };
}

// New facts from the service; what the person marked always stays.
export const refresh = (old, fresh, now) =>
  ({ ...fresh, eps: fresh.eps.length ? fresh.eps : old.eps, watched: old.watched, added: old.added, fetched: now });

export const isStale = (show, now) =>
  now - (show.fetched || 0) > (show.status === 'Ended' ? 7 * 864e5 : 6 * 36e5);

const lastSeen = s => Math.max(0, ...Object.values(s.watched));
export function sections(shows, now) {
  const all = shows.map(show => ({ show, p: progress(show, now) }));
  const recent = (a, b) => (lastSeen(b.show) || b.show.added) - (lastSeen(a.show) || a.show.added);
  return {
    going: all.filter(x => x.p.next && x.p.seen).sort(recent),
    fresh: all.filter(x => x.p.next && !x.p.seen).sort(recent),
    waiting: all.filter(x => !x.p.next && x.p.upcoming).sort((a, b) => Date.parse(a.p.upcoming.at) - Date.parse(b.p.upcoming.at)),
    done: all.filter(x => !x.p.next && !x.p.upcoming).sort(recent),
  };
}

// Dated episodes from today on, grouped by local day.
export function calendar(shows, now, max = 120) {
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const all = shows.flatMap(show => show.eps.filter(e => e.at && Date.parse(e.at) >= start).map(ep => ({ show, ep })))
    .sort((a, b) => Date.parse(a.ep.at) - Date.parse(b.ep.at) || a.show.id - b.show.id || a.ep.n - b.ep.n).slice(0, max);
  const days = new Map();
  for (const x of all) { const k = new Date(x.ep.at).toDateString(); days.set(k, [...days.get(k) || [], x]); }
  return [...days.values()];
}

export function readBackup(text) {
  const d = JSON.parse(text);
  if (d?.app !== 'series-tracker' || !Array.isArray(d.shows)) throw new Error('not a backup');
  for (const s of d.shows)
    if (!Number.isInteger(s?.id) || typeof s.name !== 'string' || !Array.isArray(s.eps) || !s.watched || typeof s.watched !== 'object') throw new Error('bad show');
  return d.shows;
}
// Restoring never loses marks made since the backup.
export const mergeShow = (cur, old) => cur ? { ...cur, watched: { ...old.watched, ...cur.watched } } : old;

export const isHebrew = q => /[\u05d0-\u05ea]/.test(q);
const bare = t => t.replace(/\s*\([^)]*\)\s*$/, '').trim();
const plain = t => bare(t).toLowerCase().normalize('NFKD').replace(/[\p{M}'’‘`"׳״]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Names from the built-in list: whole-name matches alone when there are any,
// otherwise names that start with what was typed, with or without a leading ה.
export function localTitles(names, q) {
  const k = plain(q), short = t => t.replace(/^ה/, '');
  if (k.length < 2) return { exact: false, titles: [] };
  const same = names.filter(([he]) => short(plain(he)) === short(k));
  const hits = same.length ? same : names.filter(([he]) => plain(he).startsWith(k) || short(plain(he)).startsWith(k));
  return { exact: same.length > 0, titles: [...new Set(hits.map(n => n[1]))].slice(0, 4) };
}

// English names to look for, from Hebrew Wikipedia pages; likely series come first.
export function englishTitles(pages, q, max = 4) {
  const rank = p => {
    const en = p.langlinks[0].title, tv = /סדר(ה|ת)/.test(p.title + (p.description || '')) || /TV series|miniseries/i.test(en);
    return (plain(p.title) === plain(q) ? 0 : plain(p.title).startsWith(plain(q)) ? 2 : 4) + (tv ? 0 : 1);
  };
  const names = pages.filter(p => p.langlinks?.[0]?.title)
    .filter(p => !/^list of|\bseason \d|\((film|video game|actor|actress)[^)]*\)$/i.test(p.langlinks[0].title))
    .sort((a, b) => rank(a) - rank(b) || a.index - b.index).map(p => bare(p.langlinks[0].title));
  return [...new Map(names.map(n => [plain(n), n])).values()].slice(0, max);
}
// Direct finds, then exact matches of each English name, then near ones for the likeliest name.
export function mergeHits(direct, titles, lists) {
  const exact = titles.flatMap((t, i) => lists[i].filter(s => plain(s.name) === plain(t)));
  const near = (lists[0] || []).slice(0, 4);
  return [...new Map([...direct, ...exact, ...near].map(s => [s.id, s])).values()];
}
