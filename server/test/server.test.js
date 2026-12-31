import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { handle, tick, awake, message } from '../src/index.js';
import { unb64 } from '../src/push.js';

const NOW = Date.parse('2027-01-03T12:10:00Z'), H = 36e5, ORIGIN = 'https://benelhot15.github.io';
const kv = () => { const m = new Map(); return { m, get: async k => m.has(k) ? JSON.parse(m.get(k)) : null, put: async (k, v) => void m.set(k, v), delete: async k => void m.delete(k), list: async ({ prefix }) => ({ keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }) }; };
const env = () => ({ DATA: kv(), ORIGIN, SAVE_GAP: 0 });
const phone = (n = 1) => { const ec = createECDH('prime256v1'); ec.generateKeys(); const auth = randomBytes(16); return { ec, auth, sub: { endpoint: 'https://web.push.apple.com/p' + n, keys: { p256dh: ec.getPublicKey('base64url'), auth: auth.toString('base64url') } } }; };
// Independent decryption with node:crypto, as a phone does it.
function open(p, body) {
  body = Buffer.from(body);
  const salt = body.subarray(0, 16), pub = body.subarray(21, 86), data = body.subarray(86);
  const ikm = hkdfSync('sha256', p.ec.computeSecret(pub), p.auth, Buffer.concat([Buffer.from('WebPush: info\0'), p.ec.getPublicKey(), pub]), 32);
  const k = (i, n) => Buffer.from(hkdfSync('sha256', Buffer.from(ikm), salt, Buffer.from(i), n));
  const d = createDecipheriv('aes-128-gcm', k('Content-Encoding: aes128gcm\0', 16), k('Content-Encoding: nonce\0', 12));
  d.setAuthTag(data.subarray(-16));
  const text = Buffer.concat([d.update(data.subarray(0, -16)), d.final()]);
  assert.equal(text.at(-1), 2);
  return JSON.parse(text.subarray(0, -1).toString());
}
const post = (e, path, body, now = NOW, origin = ORIGIN) => handle(new Request('https://x.dev' + path, { method: 'POST', headers: { origin }, body: JSON.stringify(body) }), e, now);
const net = (eps, pushes, status = () => 201) => { globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('tvmaze')) { const at = eps[u.match(/shows\/(\d+)/)[1]]; return Response.json({ _embedded: at ? { nextepisode: { season: 1, number: 3, airstamp: at } } : undefined }); }
  pushes.push({ u, ...o }); return new Response('', { status: status() });
}; };
async function join(e, p, shows, tz = 'Asia/Jerusalem') {
  const { key } = await (await handle(new Request('https://x.dev/key', { headers: { origin: ORIGIN } }), e)).json();
  const r = await post(e, '/sync', { sub: p.sub, shows, tz, key }); assert.equal(r.status, 200); return key;
}

test('an episode is announced once, readable, signed', async () => {
  const e = env(), p = phone(), pushes = []; const key = await join(e, p, [{ id: 7, name: 'Harry Potter' }]);
  net({ 7: '2027-01-03T12:00:00Z' }, pushes); await tick(e, NOW - H); assert.equal(pushes.length, 0);
  net({ 7: '2027-01-03T12:00:00Z' }, pushes); await tick(e, NOW); await tick(e, NOW + H); await tick(e, NOW + 14 * H + H * 8);
  assert.equal(pushes.length, 1);
  assert.deepEqual(open(p, pushes[0].body), { title: 'Harry Potter', body: 'פרק חדש יצא: עונה 1, פרק 3', id: 7 });
  const [, t, k] = pushes[0].headers.authorization.match(/^vapid t=(\S+), k=(\S+)$/); assert.equal(k, key);
  const [h, c, s] = t.split('.'), claims = JSON.parse(Buffer.from(c, 'base64url')); assert.equal(claims.aud, 'https://web.push.apple.com');
  const pub = await crypto.subtle.importKey('raw', unb64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64(s), new TextEncoder().encode(h + '.' + c)));
});
test('night waits for the morning, several become one message', async () => {
  const e = env(), p = phone(), pushes = []; await join(e, p, [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]);
  const night = Date.parse('2027-01-04T01:30:00Z'); net({ 1: '2027-01-04T01:00:00Z', 2: '2027-01-04T01:00:00Z' }, pushes);
  await tick(e, night - H); await tick(e, night); assert.equal(pushes.length, 0);
  await tick(e, night + 6 * H); assert.equal(pushes.length, 1); assert.deepEqual(open(p, pushes[0].body), { title: '2 פרקים חדשים יצאו', body: 'A, B', id: null });
});
test('failure is retried, a gone device is removed', async () => {
  const e = env(), p = phone(), pushes = []; let st = 500; await join(e, p, [{ id: 7, name: 'A' }]);
  net({ 7: '2027-01-03T12:00:00Z' }, pushes, () => st); await tick(e, NOW - H); await tick(e, NOW); st = 410; await tick(e, NOW + H / 4);
  assert.equal(pushes.length, 2); assert.equal([...e.DATA.m.keys()].filter(k => k.startsWith('d:')).length, 0);
});
test('requests: other origins, other hosts, stale key, off, device cap', async () => {
  const e = env(), p = phone(); const key = await join(e, p, []);
  assert.equal((await post(e, '/sync', { sub: p.sub, key }, NOW, 'https://evil.example')).status, 403);
  assert.equal((await post(e, '/test', { sub: { ...p.sub, endpoint: 'https://127.0.0.1/x' } })).status, 400);
  assert.equal((await post(e, '/sync', { sub: p.sub, key: 'old', shows: [] })).status, 409);
  for (let i = 2; i < 16; i++) await post(e, '/sync', { sub: phone(i).sub, key, shows: [] }, NOW + i);
  assert.equal([...e.DATA.m.keys()].filter(k => k.startsWith('d:')).length, 10);
  const last = phone(99); await post(e, '/sync', { sub: last.sub, key, shows: [] }, NOW + 99); await post(e, '/off', { sub: last.sub });
  assert.equal([...e.DATA.m.keys()].filter(k => k.startsWith('d:')).length, 9);
});
test('awake', () => { assert.ok(awake('Asia/Jerusalem', NOW)); assert.ok(!awake('Asia/Jerusalem', NOW + 10 * H)); assert.ok(awake('nonsense', NOW)); assert.equal(message([{ s: 1, n: 1, name: 'x', id: 1 }]).id, 1); });
test('TMDB: key stays on the server, only known paths, IL providers', async () => {
  const seen = []; globalThis.fetch = async (u, o) => { u = new URL(u); seen.push(u); return Response.json(u.pathname.includes('/find/') ? { tv_results: [{ id: 5 }] } : { id: 5, name: 'א', poster_path: '/p.jpg', overview: 'x', 'watch/providers': { results: { IL: { flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/n.jpg' }], ads: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/n.jpg' }] }, US: { flatrate: [{ provider_id: 1, provider_name: 'Hulu' }] } } } }); };
  const e = { ...env(), TMDB_KEY: 'k'.repeat(32) }, go = p => handle(new Request('https://x.dev' + p, { headers: { origin: ORIGIN } }), e);
  const r = await go('/t/show?imdb=tt1234567'), t = await r.text();
  assert.ok(!t.includes('kkkk')); assert.deepEqual(JSON.parse(t).providers.stream, [{ id: 8, name: 'Netflix', logo: '/n.jpg' }]);
  assert.equal(seen[0].searchParams.get('api_key'), e.TMDB_KEY);
  const n = seen.length; assert.equal((await go('/t/account')).status, 404); assert.equal((await go('/t/show?imdb=../x')).status, 200); assert.equal(seen.length, n);
  assert.equal((await handle(new Request('https://x.dev/t/trending'), e)).status, 403);
});

test('rows: only numbers reach TMDB, unknown rows are refused', async () => {
  const seen = []; globalThis.fetch = async u => { seen.push(new URL(u)); return Response.json({ results: [{ id: 1, title: 'x', poster_path: '/p', release_date: '2000-01-01' }] }); };
  const e = { ...env(), TMDB_KEY: 'k'.repeat(32) }, go = async p => { const r = await handle(new Request('https://x.dev' + p, { headers: { origin: ORIGIN } }), e); return [r.status, await r.json()]; };
  assert.equal((await go('/t/row/new/tv?on=8,337,x%26y'))[1].list.length, 1);
  assert.equal(seen[0].searchParams.get('with_watch_providers'), '8|337');
  assert.deepEqual((await go('/t/row/soon/movie'))[1].list, []);
  for (const p of ['new/tv', 'cinema/tv', 'other/tv', 'like/tv?id=1,2', 'like/tv?id=../x']) assert.equal((await go('/t/row/' + p))[0], 404);
});

test('genre: hot ones first, then the rest', async () => {
  const seen = []; globalThis.fetch = async u => { u = new URL(u); seen.push(u.pathname + '?' + u.searchParams.get('page')); return Response.json({ total_pages: 9, results: [{ id: 1, name: 'x', poster_path: '/p', genre_ids: [80] }, { id: 2, name: 'y', poster_path: '/p', genre_ids: [35] }, { id: 3, name: '化物語', poster_path: '/p', genre_ids: [80] }] }); };
  const e = { ...env(), TMDB_KEY: 'k'.repeat(32) }, go = async p => (await handle(new Request('https://x.dev/t/row/genre/tv?genre=80&page=' + p, { headers: { origin: ORIGIN } }), e)).json();
  const a = await go(1); assert.ok(a.more && a.list.every(c => c.id === 1)); seen.length = 0;
  await go(2); assert.deepEqual(seen, ['/3/discover/tv?1']);
});
