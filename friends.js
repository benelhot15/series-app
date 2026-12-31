// Friends: what one shares with the people one approved, and what they share back. Nothing is sent before a name is given.
import { PUSH } from './config.js';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch { /* full: friends are fetched again next time */ } };
export const me = () => read('friend-me');
export const list = () => read('friend-list') || [];
export const on = !!PUSH;
// One's own picture stays on this phone until one shares with friends.
export const photo = () => read('friend-photo');
export const setPhoto = p => write('friend-photo', p);
async function call(path, body = {}) {
  const r = await fetch(PUSH + '/f/' + path, { method: 'POST', signal: AbortSignal.timeout(15000), body: JSON.stringify(body) });
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
  return r.json();
}
const mine = (path, more) => { const { id, secret } = me(); return call(path, { id, secret, ...more }); };
const keep = r => { write('friend-list', r.friends); if ('waiting' in r) write('friend-waiting', r.waiting); return r; };
export const waiting = () => read('friend-waiting') || 0; // invitations nobody has accepted yet

export async function name(n) {
  if (me()) { await mine('me', { name: n }); write('friend-me', { ...me(), name: n }); } else write('friend-me', await call('create', { name: n }));
}
export const restore = f => write('friend-me', { id: f.id, secret: f.secret, name: f.name });
export const peek = code => call('peek', { code });
export const invite = async () => (await mine('invite')).code;
export const accept = async code => keep(await mine('accept', { code })).id;
export const remove = async friend => { keep(await mine('remove', { friend })); };
export async function leave() {
  await mine('leave').catch(e => { if (e.status !== 401) throw e; });
  for (const k of ['friend-me', 'friend-list', 'friend-sent', 'friend-waiting', 'friend-photo-sent']) write(k, null);
}
let asked = 0;
// Fetches the friends, at most twice a minute unless asked for by hand; returns the names of those who are new, or null when nothing was asked.
export async function refresh(soon = 30000) {
  if (!me() || Date.now() - asked < soon) return null;
  asked = Date.now();
  const had = new Set(list().map(f => f.id));
  return keep(await mine('friends')).friends.filter(f => !had.has(f.id)).map(f => f.name);
}
// Sends the list when it differs from what was sent last.
let busy = false, after = null;
export async function share(snapshot, sums) {
  if (!me()) return;
  if (busy) { after = [snapshot, sums]; return; } // the latest one goes out when the current one is done
  const now = JSON.stringify([snapshot, sums]), pic = photo(), body = {};
  if (now !== localStorage.getItem('friend-sent')) Object.assign(body, { list: snapshot, sums });
  if (pic !== read('friend-photo-sent')) body.photo = pic || '';
  if (!Object.keys(body).length) return;
  busy = true;
  try { await mine('me', body); if (me()) { localStorage.setItem('friend-sent', now); write('friend-photo-sent', pic); } } catch { /* the next change or opening tries again */ }
  busy = false;
  if (after) { const s = after; after = null; await share(...s); }
}
export const link = code => new URL('./#friend-' + code, location.href).href;
export const pretty = code => code.slice(0, 5) + '-' + code.slice(5);
