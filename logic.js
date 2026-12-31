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
    imdb: raw.externals?.imdb || null, tvdb: raw.externals?.thetvdb || null,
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

// New facts from the service; everything the person added (marks, ratings, favourite) stays.
export const refresh = (old, fresh, now) =>
  ({ ...old, ...fresh, eps: fresh.eps.length ? fresh.eps : old.eps, fetched: now });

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
  const movies = Array.isArray(d.movies) ? d.movies : [];
  for (const m of movies) if (!Number.isInteger(m?.id) || typeof m.name !== 'string') throw new Error('bad movie');
  const f = d.friend, friend = ['id', 'secret', 'name'].every(k => typeof f?.[k] === 'string' && f[k]) ? f : null;
  const services = Array.isArray(d.services) ? d.services.filter(Number.isInteger) : null;
  const photo = typeof d.photo === 'string' && /^(data:image\/jpeg;base64,|avatars\/[a-z]+\.svg$|https:\/\/static\.tvmaze\.com\/)/.test(d.photo) ? d.photo : null;
  return { shows: d.shows, movies, friend, services, photo };
}
export const mergeMovie = (cur, old) => cur ? { ...cur, watched: cur.watched || old.watched || 0, rate: cur.rate || old.rate || 0, fav: cur.fav || old.fav || false } : old;
// Restoring never loses marks made since the backup.
export const mergeShow = (cur, old) => cur ? { ...cur, watched: { ...old.watched, ...cur.watched }, rates: { ...old.rates, ...cur.rates }, rate: cur.rate || old.rate || 0, fav: cur.fav ?? old.fav ?? false } : old;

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

// Direct finds, then exact matches of each English name, then near ones for the likeliest name.
export function mergeHits(direct, titles, lists) {
  const exact = titles.flatMap((t, i) => lists[i].filter(s => plain(s.name) === plain(t)));
  const near = (lists[0] || []).slice(0, 4);
  return [...new Map([...direct, ...exact, ...near].map(s => [s.id, s])).values()];
}

// Four or more marks of one show at the same moment are history being filled in, not viewing.
const BULK = 4;
export function stats(shows, now, monthsBack = 6) {
  const start = new Date(now), months = [];
  for (let i = monthsBack - 1; i >= 0; i--) months.push({ at: new Date(start.getFullYear(), start.getMonth() - i, 1), n: 0 });
  const key = d => d.getFullYear() * 12 + d.getMonth(), days = new Map();
  let eps = 0, minutes = 0, unknown = 0, finished = 0, rated = 0, bulk = 0;
  const top = [];
  for (const s of shows) {
    const seen = s.eps.filter(e => s.watched[e.id]), known = s.eps.filter(e => e.r > 0);
    const mean = known.length ? known.reduce((a, e) => a + e.r, 0) / known.length : 0;
    const mins = seen.reduce((a, e) => a + (e.r || mean), 0), same = new Map();
    for (const e of seen) same.set(s.watched[e.id], (same.get(s.watched[e.id]) || 0) + 1);
    for (const e of seen) {
      const t = s.watched[e.id];
      if (same.get(t) >= BULK) { bulk++; continue; }
      const d = new Date(t), m = months.find(x => key(x.at) === key(d));
      if (m) m.n++;
      days.set(d.toDateString(), (days.get(d.toDateString()) || 0) + 1);
    }
    eps += seen.length; minutes += mins; if (!mean) unknown += seen.length;
    rated += Object.keys(s.rates || {}).length + (s.rate ? 1 : 0);
    if (s.status === 'Ended' && seen.length && !progress(s, now).left) finished++;
    if (mins) top.push({ show: s, minutes: mins });
  }
  top.sort((a, b) => b.minutes - a.minutes);
  return { eps, minutes, unknown, finished, rated, bulk, months, top: top.slice(0, 5), bestDay: Math.max(0, ...days.values()), shows: shows.length };
}
export function withMovies(s, movies) {
  const seen = movies.filter(m => m.watched);
  return { ...s, movies: seen.length, minutes: s.minutes + seen.reduce((a, m) => a + (m.runtime || 0), 0), rated: s.rated + movies.filter(m => m.rate).length };
}
// Suggestions without what is already in the list, by id or by name.
export function unowned(cards, names, ids = new Set()) {
  const have = new Set(names.map(plain));
  return cards.filter(c => !ids.has(c.id) && !have.has(plain(c.name)) && !have.has(plain(c.orig)));
}
// The liked title a row is built around changes every day; the other seeds feed the general row.
export function daily(list, now) {
  const d = new Date(now), day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  return list.length ? list[day % list.length] : null;
}
// What is hot now, reordered by how well it fits: the genres of titles like the liked ones, and being one of them.
export function forYou(hot, lists) {
  const near = new Set(lists.flat().map(c => c.id)), taste = new Map();
  let total = 0;
  for (const c of lists.flat()) for (const g of c.g || []) { taste.set(g, (taste.get(g) || 0) + 1); total++; }
  const fit = c => (c.g?.length ? c.g.reduce((a, g) => a + (taste.get(g) || 0), 0) / c.g.length / (total || 1) * 4 : 0) + (near.has(c.id) ? 1 : 0);
  return hot.map((c, i) => ({ c, score: fit(c) + (1 - i / hot.length) * 0.6 })).sort((a, b) => b.score - a.score).map(x => x.c);
}
export const seeds = (shows, max = 3) => shows.filter(s => Object.keys(s.watched).length || s.fav)
  .sort((a, b) => (b.fav ? 2 : 0) + (b.rate || 2.5) - (a.fav ? 2 : 0) - (a.rate || 2.5) || lastSeen(b) - lastSeen(a)).slice(0, max);
export const badges = s => [
  ['ערב סרט', 'סרט ראשון', s.movies || 0, 1], ['אוהבי קולנוע', '25 סרטים', s.movies || 0, 25],
  ['ההתחלה', 'פרק ראשון', s.eps, 1], ['נכנסים לקצב', '50 פרקים', s.eps, 50], ['אין כמו ספה', '250 פרקים', s.eps, 250], ['אלוף המסך', '1,000 פרקים', s.eps, 1000],
  ['יממה שלמה', '24 שעות צפייה', Math.floor(s.minutes / 60), 24], ['מאה שעות', '100 שעות צפייה', Math.floor(s.minutes / 60), 100],
  ['עד הסוף', 'סדרה שהסתיימה נצפתה במלואה', s.finished, 1], ['סוגרים מעגל', '5 סדרות עד הסוף', s.finished, 5],
  ['בינג׳', '5 פרקים ביום אחד', s.bestDay, 5], ['אוספים', '10 סדרות ברשימה', s.shows, 10],
  ['דעה משלי', 'דירוג ראשון', s.rated, 1], ['מבקרי הטלוויזיה', '25 דירוגים', s.rated, 25],
].map(([name, text, have, need]) => ({ name, text, have: Math.min(have, need), need, got: have >= need }));

// What friends may see: each show and movie in the list, how far along, the last episode marked, and the rating.
export function snapshot(shows, movies, now) {
  const s = shows.map(x => {
    const p = progress(x, now), at = Math.max(0, ...Object.values(x.watched)), last = x.eps.filter(e => x.watched[e.id] === at).at(-1);
    return { k: 's', id: x.id, name: x.name, img: x.img, seen: p.seen, total: p.total, at, s: last?.s || 0, n: last?.n || 0, rate: x.rate || 0, fav: !!x.fav };
  });
  const m = movies.map(x => ({ k: 'm', id: x.id, name: x.name, img: x.img, seen: x.watched ? 1 : 0, total: 1, at: x.watched || 0, s: 0, n: 0, rate: x.rate || 0, fav: !!x.fav }));
  return [...s, ...m].sort((a, b) => b.at - a.at || a.id - b.id);
}

// Characters that have a picture, each once: the same one can appear for several actors.
export function faces(cast, max = 20) {
  const seen = new Set();
  return cast.map(x => x.character).filter(c => c?.image?.medium && !seen.has(c.name) && seen.add(c.name)).slice(0, max)
    .map(c => ({ name: c.name, img: c.image.medium.replace(/^http:/, 'https:') }));
}
