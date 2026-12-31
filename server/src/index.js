import { newKeys, send, b64 } from './push.js';
import { tmdb } from './tmdb.js';
export { Circle } from './circle.js';

const PUSH_HOSTS = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const HOUR = 36e5, MAX_DEVICES = 10, MAX_SHOWS = 500, PER_RUN = 15;

// Each KV key has one writer, so that runs never overwrite each other:
// "keys" once, "d:…" (a device) by the app's requests, "state" by the timer.
const devices = async env => {
  const { keys } = await env.DATA.list({ prefix: 'd:' });
  return (await Promise.all(keys.map(async k => ({ key: k.name, ...await env.DATA.get(k.name, 'json') })))).filter(d => d.sub);
};
async function pushKeys(env) {
  let k = await env.DATA.get('keys', 'json');
  if (!k) { k = await newKeys(); await env.DATA.put('keys', JSON.stringify(k)); }
  return k;
}
const idOf = async endpoint => 'd:' + b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)));

function validSub(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.test(u.hostname) && s.endpoint.length < 1000 && /^[\w-]{87}$/.test(s.keys.p256dh) && /^[\w-]{22}$/.test(s.keys.auth);
  } catch { return false; }
}
function localHour(tz, now) {
  try { return Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now)); } catch { return 12; }
}
export const awake = (tz, now) => { const h = localHour(tz, now); return h >= 9 && h < 23; };

export function message(items) {
  const code = e => `עונה ${e.s}, פרק ${e.n}`;
  if (items.length === 1) return { title: items[0].name, body: `פרק חדש יצא: ${code(items[0])}`, id: items[0].id };
  return { title: `${items.length} פרקים חדשים יצאו`, body: items.map(e => e.name).slice(0, 6).join(', '), id: null };
}

export async function handle(req, env, now = Date.now()) {
  const cors = { 'access-control-allow-origin': env.ORIGIN, 'access-control-allow-headers': 'content-type', vary: 'origin' };
  const reply = (o, status = 200) => Response.json(o, { status, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const path = new URL(req.url).pathname;
  if (req.method === 'GET' && path === '/') return reply({ app: 'series-notify', ok: true });
  if (req.headers.get('origin') !== env.ORIGIN) return reply({ error: 'origin' }, 403);
  if (req.method === 'GET' && path === '/key') return reply({ key: (await pushKeys(env)).pub });
  if (req.method === 'GET' && path.startsWith('/t/')) {
    if (!env.TMDB_KEY) return reply({ error: 'no key' }, 503);
    try {
      const o = await tmdb(path, new URL(req.url).searchParams, env);
      return o ? Response.json(o, { headers: { ...cors, 'cache-control': 'private, max-age=3600' } }) : reply({ error: 'not found' }, 404);
    } catch (e) { console.log(e.message); return reply({ error: 'tmdb', status: e.status || 0 }, e.status === 404 ? 404 : 502); }
  }
  if (req.method !== 'POST') return reply({ error: 'not found' }, 404);

  const text = await req.text();
  let b;
  if (path.startsWith('/f/')) {
    if (!env.CIRCLE) return reply({ error: 'off' }, 503);
    if (text.length > 600000) return reply({ error: 'too big' }, 413);
    try { b = JSON.parse(text); } catch { b = null; }
    if (!b || typeof b !== 'object') return reply({ error: 'bad request' }, 400);
    const r = await env.CIRCLE.get(env.CIRCLE.idFromName('all')).fetch('https://circle' + path, { method: 'POST', body: text });
    return reply(await r.json(), r.status);
  }
  try { b = text.length < 100000 ? JSON.parse(text) : null; } catch { b = null; }
  if (!validSub(b?.sub)) return reply({ error: 'bad subscription' }, 400);
  const key = await idOf(b.sub.endpoint);
  if (path === '/off') { await env.DATA.delete(key); return reply({ ok: true }); }

  const keys = await pushKeys(env);
  if (path === '/sync') {
    if (b.key !== keys.pub) return reply({ error: 'key changed' }, 409);
    const shows = Array.isArray(b.shows) ? b.shows.filter(s => Number.isInteger(s?.id) && typeof s.name === 'string').slice(0, MAX_SHOWS).map(s => ({ id: s.id, name: s.name.slice(0, 120) })) : [];
    const others = (await devices(env)).filter(d => d.key !== key).sort((a, z) => a.at - z.at);
    for (const d of others.slice(0, Math.max(0, others.length - MAX_DEVICES + 1))) await env.DATA.delete(d.key);
    const sub = { endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth } };
    await env.DATA.put(key, JSON.stringify({ sub, shows, tz: String(b.tz || '').slice(0, 60), at: now }));
    return reply({ ok: true });
  }
  if (path === '/test') {
    const how = await send(b.sub, { title: 'ההתראות פועלות', body: 'כאן תופיע הודעה כשיוצא פרק חדש.', id: null }, keys, env.ORIGIN + '/series-app/', now);
    return reply({ ok: how === 'ok' }, how === 'ok' ? 200 : 502);
  }
  return reply({ error: 'not found' }, 404);
}

export async function tick(env, now = Date.now()) {
  const devs = await devices(env);
  if (!devs.length) return;
  const saved = await env.DATA.get('state', 'json') || { next: {}, queue: {} };
  const before = JSON.stringify(saved);
  const wanted = new Set(devs.flatMap(d => d.shows.map(s => s.id)));
  const next = Object.fromEntries(Object.entries(saved.next).filter(([id]) => wanted.has(Number(id))));
  const queue = Object.fromEntries(devs.map(d => [d.key, (saved.queue[d.key] || []).filter(e => now - e.at < 48 * HOUR)]));

  // 1. What came out since the last run goes to the queue of each device that follows it.
  for (const [id, n] of Object.entries(next)) {
    if (!n.ep || n.ep.at > now) continue;
    if (now - n.ep.at < 24 * HOUR) for (const d of devs) {
      const show = d.shows.find(s => s.id === Number(id));
      if (show) queue[d.key].push({ ...n.ep, id: show.id, name: show.name });
    }
    next[id] = { ep: null, seen: 0 };
  }
  // 2. The least recently checked shows are looked up again.
  const due = [...wanted].filter(id => now - (next[id]?.seen || 0) > 12 * HOUR).sort((a, z) => (next[a]?.seen || 0) - (next[z]?.seen || 0)).slice(0, PER_RUN);
  await Promise.all(due.map(async id => {
    try {
      const r = await fetch(`https://api.tvmaze.com/shows/${id}?embed=nextepisode`);
      if (r.status === 404) { next[id] = { ep: null, seen: now }; return; }
      if (!r.ok) return;
      const e = (await r.json())._embedded?.nextepisode, at = Date.parse(e?.airstamp || e?.airdate || '');
      // An answer that still names an episode already out would announce it twice.
      next[id] = { ep: at > now ? { at, s: e.season, n: e.number } : null, seen: now };
    } catch { /* tried again on the next run */ }
  }));
  // 3. The queue is emptied and saved before sending, so that a crash can't repeat a message.
  const out = devs.filter(d => queue[d.key].length && awake(d.tz, now)).map(d => ({ d, items: queue[d.key].splice(0) }));
  const save = () => env.DATA.put('state', JSON.stringify({ next, queue }));
  if (JSON.stringify({ next, queue }) !== before) await save();
  if (!out.length) return;
  const keys = await pushKeys(env);
  let again = false;
  for (const { d, items } of out) {
    const how = await send(d.sub, message(items), keys, env.ORIGIN + '/series-app/', now);
    if (how === 'gone') await env.DATA.delete(d.key);
    if (how === 'retry') { queue[d.key] = items; again = true; }
  }
  if (again) { await new Promise(r => setTimeout(r, env.SAVE_GAP ?? 1100)); await save(); } // KV takes one write a second per key
}

export default {
  fetch: (req, env) => handle(req, env),
  scheduled: (event, env, ctx) => ctx.waitUntil(tick(env)),
};
