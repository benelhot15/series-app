// A narrow window onto TMDB: the key stays here, and the app gets only the fields it uses.
const API = 'https://api.themoviedb.org/3', LANG = 'he-IL', REGION = 'IL';
async function get(env, path, params = {}) {
  const u = new URL(API + path), v4 = env.TMDB_KEY.length > 60;
  for (const [k, v] of Object.entries({ language: LANG, ...params, ...(!v4 && { api_key: env.TMDB_KEY.trim() }) })) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { accept: 'application/json', ...(v4 && { authorization: 'Bearer ' + env.TMDB_KEY.trim() }) }, cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw Object.assign(new Error('TMDB ' + r.status), { status: r.status });
  return r.json();
}
const card = kind => x => ({ kind, id: x.id, name: x.title || x.name, orig: x.original_title || x.original_name || '', year: (x.release_date || x.first_air_date || '').slice(0, 4), img: x.poster_path || null });
const cards = (list, kind, max = 12) => (list?.results || []).filter(x => x.poster_path && !x.adult).slice(0, max).map(card(kind));
function providers(w) {
  const il = w?.results?.[REGION];
  if (!il) return null;
  const pick = (...keys) => [...new Map(keys.flatMap(k => il[k] || []).map(p => [p.provider_id, { name: p.provider_name, logo: p.logo_path }])).values()].slice(0, 8);
  return { stream: pick('flatrate', 'free', 'ads'), rent: pick('rent', 'buy'), link: il.link || null };
}
const EXTRA = { append_to_response: 'watch/providers,recommendations' };

export async function tmdb(path, query, env) {
  let m;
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
