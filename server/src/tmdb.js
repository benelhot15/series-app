// A narrow window onto TMDB: the key stays here, and the app gets only the fields it uses.
const API = 'https://api.themoviedb.org/3', LANG = 'he-IL', REGION = 'IL';
async function get(env, path, params = {}) {
  const u = new URL(API + path), v4 = env.TMDB_KEY.length > 60;
  for (const [k, v] of Object.entries({ language: LANG, ...params, ...(!v4 && { api_key: env.TMDB_KEY.trim() }) })) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { accept: 'application/json', ...(v4 && { authorization: 'Bearer ' + env.TMDB_KEY.trim() }) }, cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw Object.assign(new Error('TMDB ' + r.status), { status: r.status });
  return r.json();
}
const card = kind => x => ({ kind, id: x.id, name: x.title || x.name, orig: x.original_title || x.original_name || '', year: (x.release_date || x.first_air_date || '').slice(0, 4), img: x.poster_path || null, release: x.release_date || null, g: x.genre_ids || [] });
const cards = (list, kind, max = 12) => (list?.results || []).filter(x => x.poster_path && !x.adult).slice(0, max).map(card(kind));
function providers(w) {
  const il = w?.results?.[REGION];
  if (!il) return null;
  const pick = (...keys) => [...new Map(keys.flatMap(k => il[k] || []).map(p => [p.provider_id, { id: p.provider_id, name: p.provider_name, logo: p.logo_path }])).values()].slice(0, 8);
  return { stream: pick('flatrate', 'free', 'ads'), rent: pick('rent', 'buy'), link: il.link || null };
}
const EXTRA = { append_to_response: 'watch/providers,recommendations' };

const day = shift => new Date(Date.now() + shift * 864e5).toISOString().slice(0, 10);
const PAGES = 25;
// A title with neither a Hebrew nor a Latin name can't be read by most people here, so rows leave it out. Search still finds it.
const readable = s => !/[^\p{Script=Hebrew}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(s);
// One page of a row. Everything that reaches TMDB is a number or picked here.
async function row(env, type, kind, query) {
  const tv = kind === 'tv', ids = s => (s || '').split(',').filter(x => /^\d{1,9}$/.test(x)).slice(0, 20).join('|');
  const page = Math.min(Math.max(parseInt(query.get('page')) || 1, 1), PAGES);
  const discover = (p, n = page) => get(env, '/discover/' + kind, { sort_by: 'popularity.desc', include_adult: 'false', page: n, ...p });
  const trend = (span, n) => get(env, `/trending/${kind}/${span}`, { page: n });
  const trending = async () => (await Promise.all([1, 2, 3, 4, 5, 6].map(n => trend('week', n)))).flatMap(r => r.results);
  const services = ids(query.get('on')), genre = ids(query.get('genre')), id = ids(query.get('id'));
  const on = { watch_region: REGION, with_watch_providers: services, with_watch_monetization_types: 'flatrate|free|ads' };
  const since = n => tv ? { 'air_date.gte': day(-n), 'air_date.lte': day(0) } : { 'primary_release_date.gte': day(-n), 'primary_release_date.lte': day(0) };
  // Page 1 holds what is hot now, the pages after it everything else, most popular first.
  const hotFirst = async (hot, rest) => page === 1 ? { results: (await hot()).results, total_pages: PAGES } : discover(rest, page - 1);
  if (type === 'day' || type === 'week') return trend(type, page);
  if (type === 'like' && id && !id.includes('|')) return get(env, `/${kind}/${id}/recommendations`, { page });
  // Trending titles that the service has, then what is popular on it.
  if (type === 'hot' && services) return hotFirst(async () => {
    const [week, has] = await Promise.all([trending(), Promise.all([1, 2, 3, 4, 5, 6].map(n => discover(on, n)))]);
    const there = new Set(has.flatMap(r => r.results).map(x => x.id));
    return { results: week.filter(x => there.has(x.id)) };
  }, on);
  if (type === 'new' && services) return discover({ ...on, ...(tv ? { 'first_air_date.gte': day(-270), 'first_air_date.lte': day(0), 'vote_count.gte': 5 } : since(270)) });
  if (type === 'top') return discover({ sort_by: 'vote_average.desc', 'vote_count.gte': tv ? 1500 : 5000 });
  if (type === 'israel') { const il = tv ? { with_origin_country: REGION } : { with_original_language: 'he' }; return hotFirst(() => discover({ ...il, ...since(400) }, 1), il); }
  if (type === 'genre' && genre) return hotFirst(async () => ({ results: (await trending()).filter(x => x.genre_ids?.includes(Number(genre))) }), { with_genres: genre, 'vote_count.gte': 100 });
  if (type === 'cinema' && !tv) {
    const r = await get(env, '/movie/now_playing', { region: REGION, page });
    return { ...r, results: r.results.filter(x => x.release_date >= day(-120)) }; // old films shown again are left out
  }
  if (type === 'soon' && !tv) {
    const r = await discover({ region: REGION, with_release_type: '2|3', 'release_date.gte': day(1), 'release_date.lte': day(180) });
    return { ...r, results: r.results.filter(x => x.release_date >= day(1)) };
  }
  return null;
}

export async function tmdb(path, query, env) {
  let m;
  if ((m = path.match(/^\/t\/row\/([a-z]+)\/(tv|movie)$/))) {
    const r = await row(env, m[1], m[2], query);
    const page = parseInt(query.get('page')) || 1;
    return r && { list: cards(r, m[2], 60).filter(c => readable(c.name)), more: page < Math.min(r.total_pages || 1, PAGES) };
  }
  if (path === '/t/services') {
    const r = await get(env, '/watch/providers/tv', { watch_region: REGION });
    return { list: r.results.sort((a, b) => (a.display_priorities?.[REGION] ?? 999) - (b.display_priorities?.[REGION] ?? 999)).slice(0, 30).map(p => ({ id: p.provider_id, name: p.provider_name, logo: p.logo_path })) };
  }
  if (path === '/t/search') {
    const q = (query.get('q') || '').trim().slice(0, 100);
    if (q.length < 2) return { movies: [], shows: [] };
    const [a, b] = await Promise.all([get(env, '/search/movie', { query: q, region: REGION }), get(env, '/search/tv', { query: q })]);
    return { movies: cards(a, 'movie', 20), shows: cards(b, 'tv', 6) };
  }
  if (path === '/t/trending') {
    const [a, b] = await Promise.all([get(env, '/trending/movie/week'), get(env, '/trending/tv/week')]);
    return { movies: cards(a, 'movie', 15), shows: cards(b, 'tv', 15) };
  }
  if ((m = path.match(/^\/t\/movie\/(\d{1,9})$/))) {
    const x = await get(env, '/movie/' + m[1], EXTRA);
    return { ...card('movie')(x), back: x.backdrop_path || null, about: x.overview || '', runtime: x.runtime || null, release: x.release_date || null, genres: (x.genres || []).map(g => g.name), providers: providers(x['watch/providers']), more: cards(x.recommendations, 'movie') };
  }
  // A show's TVmaze ids lead to its TMDB page.
  if (path === '/t/show') {
    const imdb = query.get('imdb') || '', tvdb = query.get('tvdb') || '';
    let id = null;
    for (const [v, ok, source] of [[imdb, /^tt\d{5,12}$/, 'imdb_id'], [tvdb, /^\d{1,9}$/, 'tvdb_id']])
      if (!id && ok.test(v)) id = (await get(env, '/find/' + v, { external_source: source })).tv_results?.[0]?.id || null;
    if (!id) return { id: null };
    const x = await get(env, '/tv/' + id, EXTRA);
    return { ...card('tv')(x), about: x.overview || '', providers: providers(x['watch/providers']), more: cards(x.recommendations, 'tv') };
  }
  if ((m = path.match(/^\/t\/ids\/(\d{1,9})$/))) {
    const x = await get(env, `/tv/${m[1]}/external_ids`);
    return { imdb: x.imdb_id || null, tvdb: x.tvdb_id || null };
  }
  return null;
}
