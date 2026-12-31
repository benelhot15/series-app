import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';
const now = Date.parse('2026-06-01T12:00:00Z');
const ep = (id, s, n, at) => ({ id, s, n, t: 'E' + id, at });
const show = (eps, watched = {}, x = {}) => ({ id: 1, name: 'A', eps, watched, added: 1, ...x });
const eps = [ep(1, 1, 1, '2026-01-01'), ep(2, 1, 2, null), ep(3, 2, 1, '2026-05-01'), ep(4, 2, 2, '2026-07-01'), ep(5, 2, 3, null)];

test('aired: undated counts only when a later one aired', () => assert.deepEqual([...L.airedIds(eps, now)].sort(), [1, 2, 3]));
test('progress gives next and upcoming', () => {
  const p = L.progress(show(eps, { 1: 9 }), now);
  assert.deepEqual([p.seen, p.total, p.left, p.next.id, p.upcoming.id], [1, 3, 2, 2, 4]);
});
test('unseenBefore lists the gap', () => assert.deepEqual(L.unseenBefore(show(eps, { 1: 9 }), 3, now), [2]));
test('mark keeps the first date, unmark removes, input unchanged', () => {
  const a = show(eps, { 1: 5 }), b = L.mark(a, [1, 2], true, 8);
  assert.deepEqual(b.watched, { 1: 5, 2: 8 });
  assert.deepEqual(L.mark(b, [1], false, 9).watched, { 2: 8 });
  assert.deepEqual(a.watched, { 1: 5 });
});
test('refresh keeps marks, and episodes when the answer has none', () => {
  const r = L.refresh(show(eps, { 1: 5 }), { id: 1, name: 'B', eps: [] }, now);
  assert.equal(r.name, 'B'); assert.equal(r.eps.length, 5); assert.deepEqual(r.watched, { 1: 5 });
});
test('sections split', () => {
  const s = L.sections([show(eps, { 1: 5 }), show(eps, {}, { id: 2 }), show(eps, { 1: 1, 2: 1, 3: 1 }, { id: 3 }), show(eps.slice(0, 1), { 1: 1 }, { id: 4 })], now);
  assert.deepEqual([s.going, s.fresh, s.waiting, s.done].map(x => x.map(y => y.show.id)), [[1], [2], [3], [4]]);
});
test('packShow handles missing fields', () => {
  const p = L.packShow({ id: 7, name: 'X', premiered: null, image: null, network: null, webChannel: null, summary: '<p>a &amp; b</p>' });
  assert.deepEqual([p.year, p.img, p.where, p.about, p.eps], ['', null, '', 'a & b', []]);
});
test('backup: rejects others, merge keeps both', () => {
  assert.throws(() => L.readBackup('{}'));
  assert.throws(() => L.readBackup('{"app":"series-tracker","shows":[{"id":"x"}]}'));
  assert.deepEqual(L.mergeShow(show(eps, { 1: 5 }), show(eps, { 1: 2, 2: 2 })).watched, { 1: 5, 2: 2 });
});

test('movies join the totals, backup carries them', () => {
  const s = L.withMovies(L.stats([], now), [{ id: 1, watched: 5, runtime: 90, rate: 4 }, { id: 2, watched: 0, runtime: 100 }]);
  assert.deepEqual([s.movies, s.minutes], [1, 90]);
  assert.deepEqual(L.readBackup('{"app":"series-tracker","shows":[]}'), { shows: [], movies: [], friend: null, services: null, photo: null });
  const b = L.readBackup('{"app":"series-tracker","shows":[],"friend":{"id":"a","secret":"b","name":"c"},"services":[8,"x"]}');
  assert.equal(b.friend.secret, 'b'); assert.deepEqual(b.services, [8]);
  assert.equal(L.readBackup('{"app":"series-tracker","shows":[],"friend":{"id":1}}').friend, null);
  assert.equal(L.mergeMovie({ id: 1, watched: 0 }, { id: 1, watched: 7, rate: 3 }).watched, 7);
});
test('suggestions: owned out, hot ones that fit first', () => {
  const c = (id, name, g) => ({ id, name, orig: name, g });
  assert.deepEqual(L.unowned([c(1, 'A'), c(2, 'B'), c(3, 'Mine!')], ['mine'], new Set([2])).map(x => x.id), [1]);
  assert.deepEqual(L.forYou([c(1, 'A', [35]), c(2, 'B', [80]), c(3, 'C', [80])], [[c(3, 'C', [80]), c(9, 'Z', [80])]]).map(x => x.id), [3, 2, 1]);
  assert.deepEqual(L.forYou([], []), []);
  assert.deepEqual(L.seeds([show(eps, { 1: 1 }, { id: 1 }), show(eps, {}, { id: 2 }), show(eps, { 1: 2 }, { id: 3, rate: 5 })]).map(s => s.id), [3, 1]);
});
test('mergeHits keeps order and drops repeats', () => {
  const s = (id, name) => ({ id, name });
  assert.deepEqual(L.mergeHits([s(9, 'Z')], ['A', 'B'], [[s(2, 'A x'), s(1, 'A')], [s(3, 'B'), s(4, 'B y')]]).map(x => x.id), [9, 1, 3, 2]);
});

test('localTitles: spelling, leading ה, typing in progress', async () => {
  const { NAMES } = await import('../names.js');
  const f = q => L.localTitles(NAMES, q);
  for (const q of ['הארי פוטר', 'הארי פוט']) assert.deepEqual(f(q).titles, ['Harry Potter']);
  assert.deepEqual(f('כתר').titles, ['The Crown']);
  assert.deepEqual(f('סטריינגר ת׳ינגס').titles, ['Stranger Things']);
  assert.deepEqual(f('קשקוש'), { exact: false, titles: [] });
  assert.ok(NAMES.every(n => n.length === 2 && n[0] && n[1]));
});
test('accents do not break an exact match', () => assert.equal(L.mergeHits([], ['Berlin'], [[{ id: 1, name: 'x' }, { id: 2, name: 'Berlín' }]])[0].id, 2));
test('calendar: today on, grouped by day, undated left out', () => {
  const d = L.calendar([show([ep(1, 1, 1, '2026-05-01T12:00:00Z'), ep(2, 1, 2, '2026-06-01T10:00:00Z'), ep(3, 1, 3, '2026-06-03T12:00:00Z'), ep(4, 1, 4, null)]), show([ep(9, 1, 1, '2026-06-03T11:00:00Z')], {}, { id: 2 })], now);
  assert.deepEqual(d.map(x => x.map(y => y.ep.id)), [[2], [9, 3]]);
});
test('refresh and restore keep ratings and favourite', () => {
  const s = show(eps, { 1: 5 }, { rate: 4, rates: { 1: 3 }, fav: true });
  const r = L.refresh(s, { id: 1, name: 'B', eps }, now); assert.deepEqual([r.rate, r.rates, r.fav, r.fetched], [4, { 1: 3 }, true, now]);
  const m = L.mergeShow(show(eps, {}, { rates: { 2: 5 }, fav: false }), s); assert.deepEqual([m.rate, m.rates, m.fav], [4, { 1: 3, 2: 5 }, false]);
});
test('stats: time, bulk marks left out of the months', () => {
  const at = Date.parse('2026-05-20T12:00:00Z'), e = [1, 2, 3, 4, 5, 6].map(i => ({ ...ep(i, 1, i, '2026-01-01'), r: i === 6 ? null : 60 }));
  const s = L.stats([show(e, { 1: at, 2: at, 3: at, 4: at, 5: at + 1, 6: at + 2 }, { status: 'Ended', rate: 3 })], now);
  assert.deepEqual([s.eps, s.minutes, s.bulk, s.recent, s.months.map(m => m.n)], [6, 360, 4, now - at <= 30 * 864e5 ? 2 : 0, [0, 0, 0, 0, 2, 0]]);
  assert.deepEqual(L.stats([], now).top, []);
});
test('daily changes with the day; owned ids are left out', () => {
  assert.notEqual(L.daily([1, 2, 3], now), L.daily([1, 2, 3], now + 864e5)); assert.equal(L.daily([], now), null);
});
test('snapshot: how far, last episode, newest first', () => {
  const s = { id: 1, name: 'A', img: null, rate: 4, eps: [{ id: 11, s: 1, n: 1, at: '2020-01-01' }, { id: 12, s: 1, n: 2, at: '2020-01-02' }], watched: { 11: 50, 12: 50 } };
  const r = L.snapshot([{ ...s, id: 2, watched: {} }, s], [{ id: 9, name: 'M', img: null, watched: 70 }], now);
  assert.deepEqual(r.map(x => [x.k, x.id, x.seen, x.s, x.n]), [['m', 9, 1, 0, 0], ['s', 1, 2, 1, 2], ['s', 2, 0, 0, 0]]);
});
test('comparing with friends: old apps have no time, a long silence means nothing lately', () => {
  const list = [{ k: 's', seen: 5 }, { k: 's', seen: 2 }, { k: 'm', seen: 1 }, { k: 'm', seen: 0 }], sums = { min: 90, eps: 7, movies: 1, recent: 4 };
  assert.deepEqual(L.friendSums({ list, at: now }, now), { min: null, eps: 7, movies: 1, recent: null });
  assert.equal(L.friendSums({ list, at: now, sums }, now).recent, 4); assert.equal(L.friendSums({ list, at: now - 40 * 864e5, sums }, now).recent, 0);
  assert.deepEqual(L.ranking([{ n: 'a', sums: { min: null } }, { n: 'b', sums: { min: 0 } }, { n: 'c', sums: { min: 9 } }], 'min').map(x => x.n), ['c', 'b', 'a']);
});
test('faces: only characters with a picture, each once', () => {
  const c = (name, medium) => ({ character: { name, image: medium ? { medium } : null } });
  assert.deepEqual(L.faces([c('A', 'http://static.tvmaze.com/a.jpg'), c('A', 'x'), c('B'), c('C', 'c')]), [{ name: 'A', img: 'https://static.tvmaze.com/a.jpg' }, { name: 'C', img: 'c' }]);
});
