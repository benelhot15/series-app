// Notifications on this device. The service learns only show ids, show names and the device's push address.
import { PUSH } from './config.js';
const read = () => { try { return JSON.parse(localStorage.getItem('push')); } catch { return null; } };
const write = v => v ? localStorage.setItem('push', JSON.stringify(v)) : localStorage.removeItem('push');
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function call(path, body) {
  const r = await fetch(PUSH + path, { signal: AbortSignal.timeout(15000), ...(body && { method: 'POST', body: JSON.stringify(body) }) });
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
  return r.json();
}
const current = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
const list = shows => shows.map(s => ({ id: s.id, name: s.name })).sort((a, b) => a.id - b.id);

// 'hidden' no service, 'install' iPhone outside the home-screen app, 'none' not supported, 'denied', 'on', 'off'
export function state() {
  if (!PUSH) return 'hidden';
  if (!('PushManager' in window) || !('Notification' in window) || !navigator.serviceWorker)
    return /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone ? 'install' : 'none';
  if (Notification.permission === 'denied') return 'denied';
  return read() && Notification.permission === 'granted' ? 'on' : 'off';
}
async function subscribe(shows) {
  const { key } = await call('/key'), old = await current();
  if (old) await old.unsubscribe();
  const sub = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  await send(sub, key, shows);
}
async function send(sub, key, shows) {
  const body = list(shows);
  await call('/sync', { sub, key, shows: body, tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  write({ key, sig: JSON.stringify(body), at: Date.now() });
}
// The permission question must come first: iPhones allow it only straight from a tap.
export async function enable(shows) {
  if (await Notification.requestPermission() !== 'granted') return false;
  await subscribe(shows); return true;
}
export async function disable() {
  const sub = await current().catch(() => null);
  write(null);
  if (sub) { await call('/off', { sub }).catch(() => {}); await sub.unsubscribe(); }
}
export const trial = async () => call('/test', { sub: await current() });

let running = false, again = null;
// Tells the service when the list changed, and once a day so that it knows the device is alive.
export async function sync(shows) {
  if (state() !== 'on') return;
  if (running) { again = shows; return; }
  running = true;
  try {
    const was = read(), sub = await current();
    if (!sub) await subscribe(shows);
    else if (was.sig !== JSON.stringify(list(shows)) || Date.now() - was.at > 864e5)
      await send(sub, was.key, shows).catch(e => { if (e.status === 409) return subscribe(shows); throw e; });
  } catch { /* offline or service down: the next change or opening tries again */ }
  running = false;
  if (again) { const s = again; again = null; sync(s); }
}
