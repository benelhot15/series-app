import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handle, Circle } from '../src/index.js';

const ORIGIN = 'https://benelhot15.github.io';
export function circleEnv() {
  const db = new DatabaseSync(':memory:');
  const exec = (q, ...v) => { const s = db.prepare(q), rows = s.columns().length ? s.all(...v) : (s.run(...v), []); return { toArray: () => rows }; };
  const one = new Circle({ storage: { sql: { exec } } });
  return { ORIGIN, one, CIRCLE: { idFromName: n => n, get: () => ({ fetch: (u, o) => one.fetch(new Request(u, o)) }) } };
}
const caller = env => async (path, body, origin = ORIGIN) => {
  const r = await handle(new Request('https://x.dev/f/' + path, { method: 'POST', headers: { origin }, body: JSON.stringify(body) }), env);
  return { status: r.status, ...await r.json() };
};
const show = (id, more) => ({ k: 's', id, name: 'Show ' + id, img: 'https://static.tvmaze.com/a/b.jpg', seen: 3, total: 9, at: 5, s: 1, n: 3, rate: 4, fav: true, ...more });

test('only an accepted invitation lets two people see each other, and it works once', async () => {
  const f = caller(circleEnv()), a = await f('create', { name: 'אלון' }), b = await f('create', { name: 'Bar' }), c = await f('create', { name: 'C' });
  await f('me', { ...a, list: [show(1)] });
  assert.deepEqual((await f('friends', b)).friends, []);
  const { code } = await f('invite', a);
  assert.equal((await f('peek', { code })).name, 'אלון'); assert.equal((await f('friends', a)).waiting, 1);
  assert.equal((await f('accept', { ...a, code })).status, 400);
  const got = await f('accept', { ...b, code: code.slice(0, 5).toLowerCase() + '-' + code.slice(5) });
  assert.equal(got.friends[0].list[0].name, 'Show 1');
  assert.ok(!JSON.stringify(got).includes(a.secret) && !('secret' in got.friends[0]));
  const now = await f('friends', a); assert.equal(now.friends[0].name, 'Bar'); assert.equal(now.waiting, 0);
  assert.equal((await f('accept', { ...c, code })).status, 404);
  assert.deepEqual((await f('friends', c)).friends, []);
});
test('a wrong secret opens nothing; removing works for both; leaving deletes all', async () => {
  const env = circleEnv(), f = caller(env), a = await f('create', { name: 'A' }), b = await f('create', { name: 'B' });
  const link = async () => f('accept', { ...b, code: (await f('invite', a)).code });
  await link();
  for (const p of ['me', 'friends', 'invite', 'accept', 'remove', 'leave']) for (const secret of ['x', undefined, b.secret]) assert.equal((await f(p, { id: a.id, secret, friend: b.id })).status, 401);
  assert.deepEqual((await f('remove', { ...a, friend: b.id })).friends, []);
  assert.deepEqual((await f('friends', b)).friends, []);
  await link(); await f('leave', a);
  assert.deepEqual((await f('friends', b)).friends, []);
  assert.equal((await f('friends', a)).status, 401);
  assert.equal(env.one.all('SELECT count(*) AS n FROM people')[0].n, 1);
});
test('invitations run out; odd input is cleaned; other sites are refused', async () => {
  const env = circleEnv(), f = caller(env), a = await f('create', { name: '  A\u202e ' }), b = await f('create', { name: 'B' });
  assert.equal(a.name, 'A'); assert.equal((await f('create', { name: '  ' })).status, 400);
  const { code } = await f('invite', a);
  assert.equal((await env.one.answer('/f/peek', { code }, Date.now() + 15 * 864e5))[0], 404);
  await f('accept', { ...b, code });
  await f('me', { ...a, list: [show(1, { img: 'javascript:alert(1)', rate: 99, extra: 'x' }), { id: 'x' }, null, show(2, { name: 7 })] });
  const [x, ...rest] = (await f('friends', b)).friends[0].list;
  assert.equal(rest.length, 0); assert.equal(x.img, null); assert.equal(x.rate, 0); assert.ok(!('extra' in x));
  assert.equal((await f('create', { name: 'Z' }, 'https://evil.example')).status, 403);
  assert.equal((await f('nothing', a)).status, 404); assert.equal((await f('peek', {})).status, 404);
});

test('a photo reaches friends and the invited; anything but a small JPEG is dropped', async () => {
  const f = caller(circleEnv()), a = await f('create', { name: 'A' }), b = await f('create', { name: 'B' }), ok = 'data:image/jpeg;base64,/9j/AAAA', { code } = await f('invite', a);
  await f('me', { ...a, photo: ok });
  assert.equal((await f('peek', { code })).photo, ok);
  assert.equal((await f('accept', { ...b, code })).friends[0].photo, ok);
  for (const good of ['avatars/owl.svg', 'https://static.tvmaze.com/uploads/images/medium_portrait/0/3.jpg', ok]) { await f('me', { ...a, photo: good }); assert.equal((await f('friends', b)).friends[0].photo, good); }
  await f('me', { ...a, list: [] }); assert.equal((await f('friends', b)).friends[0].photo, ok);
  assert.equal((await f('friends', b)).friends[0].sums, null); await f('me', { ...a, sums: { min: 90, eps: -1, movies: '<b>', recent: 3, extra: 1 } });
  assert.deepEqual((await f('friends', b)).friends[0].sums, { min: 90, eps: 0, movies: 0, recent: 3 });
  for (const bad of ['', 'https://x.example/a.jpg', 'avatars/../x.svg', 'https://static.tvmaze.com.evil.example/a.jpg', 'data:image/svg+xml;base64,/9j/AA', ok + 'A'.repeat(60000), 5]) { await f('me', { ...a, photo: ok }); await f('me', { ...a, photo: bad }); assert.equal((await f('friends', b)).friends[0].photo, null); }
});
