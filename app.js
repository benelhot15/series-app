import * as L from './logic.js';
import * as api from './api.js';
import * as store from './store.js';
import * as push from './push.js';
import * as tmdb from './tmdb.js';
import * as friends from './friends.js';
import { edgeBack } from './swipe.js';
import { SERVICES, GENRES, mine as myServices, choose } from './services.js';

const $ = id => document.getElementById(id);
const main = $('main');
let shows = new Map(store.all().map(s => [s.id, s]));
let movies = new Map(store.movies().map(m => [m.id, m]));
let view = 'watch', from = 'watch', trail = [], kind = 'shows', film = null, openId = null, preview = null, openSeason = null, openEp = null, filter = 'all';
let query = '', results = null, films = null, searching = false, searchError = false, token = 0, timer;

// Text always goes in as text, never as markup.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
  return el;
}
const ICONS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', back: '<path d="M9 5l7 7-7 7"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', trash: '<path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.500 11v5M13.500 11v5"/>', close: '<path d="M7 7l10 10M17 7L7 17"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0112 7.2a4.3 4.3 0 017.5 2.6C19.5 15.4 12 20 12 20z"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
  camera: '<path d="M4 8.500h3.500L9 6h6l1.500 2.500H20v10H4z"/><circle cx="12" cy="13" r="3"/>',
  people: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.500c.6-3.600 3-5.500 6.500-5.500s5.900 1.900 6.500 5.500M16 5.300a3.500 3.500 0 010 6.400M18 14.500c1.900.8 3.100 2.500 3.500 5"/>',
  bell: '<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 21h4"/>',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICONS[name];
  return s;
}
const code = e => `עונה ${e.s}, פרק ${e.n}`;
const date = at => new Date(at).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
function until(at) {
  const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const n = Math.round((day(new Date(at)) - day(new Date())) / 864e5);
  return n <= 0 ? 'היום' : n === 1 ? 'מחר' : n === 2 ? 'בעוד יומיים' : n < 31 ? `בעוד ${n} ${n > 10 ? 'יום' : 'ימים'}` : date(at);
}
function release(at) {
  if (!at) return 'תאריך היציאה עוד לא פורסם';
  const u = until(at), d = date(at);
  return u === d ? `יוצא ב-${d}` : `יוצא ${u} · ${d}`;
}
const hue = s => `--h:${s.id * 47 % 360}`;
const poster = (s, cls = 'poster') => s.img
  ? h('img', { class: cls, src: s.img, alt: '', loading: 'lazy', decoding: 'async' })
  : h('div', { class: cls + ' blank', style: hue(s), 'aria-hidden': 'true' }, h('span', { dir: 'auto' }, s.name));
// The small picture shows at once; the full-size one fades in over it.
const sharp = new Set();
function backdrop(s) {
  if (!s.img) return h('div', { class: 'art blank', style: hue(s), 'aria-hidden': 'true' });
  const big = h('img', { src: s.img.replace('medium_portrait', 'original_untouched').replace('/w342/', '/w780/'), alt: '', class: 'big' });
  const ready = () => { big.classList.add('in'); sharp.add(big.src); };
  if (sharp.has(big.src)) big.classList.add('in'); // already seen: no second fade
  big.addEventListener('load', ready); if (big.complete && big.naturalWidth) ready();
  return h('div', { class: 'art', 'aria-hidden': 'true' }, h('img', { src: s.img, alt: '' }), big);
}
const bar = p => h('div', { class: 'bar' }, h('i', { style: `width:${p.total ? p.seen / p.total * 100 : 0}%` }));

let toastTimer;
function toast(text, label, act) {
  clearTimeout(toastTimer);
  const t = $('toast');
  t.replaceChildren(h('span', {}, text), label ? h('button', { onclick: () => { t.hidden = true; act(); } }, label) : '');
  t.hidden = false;
  toastTimer = setTimeout(() => { t.hidden = true; }, label ? 7000 : 3500);
}
function save(s) {
  try { store.put(s); } catch { toast('האחסון במכשיר מלא, השינוי לא נשמר'); return false; }
  const isNew = !shows.has(s.id);
  shows.set(s.id, s);
  if (isNew) push.sync([...shows.values()]);
  return true;
}
function setMarks(id, ids, on) {
  const s = shows.get(id);
  if (!save(L.mark(s, ids, on, Date.now()))) return;
  render();
  const undo = () => { save({ ...shows.get(id), watched: s.watched }); render(); };
  const before = on && ids.length === 1 ? L.unseenBefore(s, ids[0], Date.now()) : [];
  if (before.length && view === 'show')
    toast(before.length === 1 ? 'יש פרק קודם שלא סומן' : `יש ${before.length} פרקים קודמים שלא סומנו`, 'לסמן גם אותם', () => setMarks(id, before, true));
  else toast(on ? (ids.length > 1 ? `${ids.length} פרקים סומנו` : 'סומן כנצפה') : 'הסימון הוסר', 'ביטול', undo);
}
async function add(id, btn) {
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  try {
    const now = Date.now();
    if (!save({ ...await api.load(id), watched: {}, added: now, fetched: now })) return render();
    navigator.storage?.persist?.().catch(() => {});
    toast('הסדרה נוספה לרשימה');
  } catch { toast('ההוספה נכשלה. כדאי לבדוק את החיבור ולנסות שוב'); }
  render();
}
function remove(list) {
  for (const s of list) { store.drop(s.id); shows.delete(s.id); }
  push.sync([...shows.values()]); go('shows');
  toast(list.length > 1 ? `${list.length} סדרות נמחקו` : `${list[0].name} נמחקה`, 'ביטול', () => { list.every(save); render(); });
}
// A tab starts afresh; a show or movie remembers what it was opened from.
let canSwipe = () => {};
function go(v) {
  if (v === 'search' && (from === 'shows' || from === 'movies')) kind = from; // the search opens on what was just being looked at
  trail = []; from = v; turn(v);
}
function enter(v, id) { trail.push({ view, id: openId, y: scrollY, nodes: [...main.childNodes] }); turn(v, id); }
function back() {
  const t = trail.pop() || { view: from };
  if (t.view === 'show') openShow(t.id, true); else if (t.view === 'movie') openMovie(t.id, true); else turn(t.view, t.id);
  scrollTo(0, t.y || 0);
}
function turn(v, id = null) {
  leaving = null; if (['me', 'friends', 'friend'].includes(v)) setTimeout(meet);
  picked = null; if (dialog.open) dialog.close();
  view = v; openId = id; openSeason = null; openEp = null; $('toast').hidden = true;
  render(); scrollTo(0, 0);
  main.classList.add('enter');
}
async function openShow(id, returning) {
  const known = shows.has(id);
  preview = known ? null : results?.find(r => r.id === id) || null;
  (returning ? turn : enter)('show', id);
  if (known) return loadExtra(shows.get(id));
  try {
    const s = await api.load(id);
    if (openId === id && view === 'show') { preview = s; render(); loadExtra(s); }
  } catch { if (openId === id) toast('לא הצלחתי לטעון את הפרקים'); }
}

const stars = (value, label, set) => h('div', { class: 'stars', role: 'group', 'aria-label': label }, [1, 2, 3, 4, 5].map(n =>
  h('button', { class: n <= value ? 'on' : null, 'aria-pressed': String(n === value), 'aria-label': n === 1 ? 'כוכב אחד' : `${n} כוכבים`, onclick: () => set(n === value ? 0 : n) }, icon('star'))));
function edit(id, change) { if (save({ ...shows.get(id), ...change(shows.get(id)) })) render(); }
const rateEp = (id, ep, n) => edit(id, s => { const rates = { ...s.rates }; if (n) rates[ep] = n; else delete rates[ep]; return { rates }; });
const empty = (title, text, label, act) => h('div', { class: 'empty' }, h('img', { class: 'logo', src: 'logo-512.png', alt: '', width: 148, height: 148 }),
  h('h2', {}, title), h('p', {}, text), label && h('button', { class: 'cta', onclick: act }, icon('search'), label));
const left = p => p.left === 1 ? 'נשאר פרק אחד' : `נשארו ${p.left} פרקים`;
const tickNext = (s, p, cls, ...kids) => h('button', { class: cls, 'aria-label': `סימון ${s.name}, ${code(p.next)} כנצפה`, onclick: () => setMarks(s.id, [p.next.id], true) }, icon('check'), kids);

const feature = ({ show: s, p }) => h('section', { class: 'hero next' }, backdrop(s), h('div', { class: 'over' },
  h('h1', { dir: 'auto' }, s.name), h('p', { class: 'ep' }, h('b', {}, code(p.next)), p.next.t && ' · ', p.next.t && h('bdi', {}, p.next.t)),
  h('div', { class: 'acts' }, tickNext(s, p, 'cta tick', 'צפיתי בפרק'), h('button', { class: 'glass', onclick: () => openShow(s.id) }, 'כל הפרקים')),
  p.seen > 0 && bar(p), h('small', {}, p.seen ? left(p) : 'עוד לא התחלת')));
const row = ({ show: s, p }) => h('article', { class: 'next row' }, h('button', { class: 'body', onclick: () => openShow(s.id) }, poster(s),
  h('span', { class: 'txt' }, h('strong', { dir: 'auto' }, s.name), h('span', {}, code(p.next)), bar(p), h('small', {}, left(p)))), tickNext(s, p, 'tick round'));
const tile = (s, line, badge) => h('button', { class: 'tile', onclick: () => openShow(s.id) },
  h('span', { class: 'frame' }, poster(s), badge), h('strong', { dir: 'auto' }, s.name), h('small', {}, line));

function watchView() {
  if (!shows.size) return [empty('מה רואים עכשיו?', 'מוסיפים סדרה, מסמנים פרקים, והפרק הבא תמיד יחכה כאן.', 'חיפוש סדרה', () => go('search'))];
  const s = L.sections([...shows.values()], Date.now());
  const top = s.going.shift() || s.fresh.shift();
  const out = [top ? feature(top) : empty('ראית הכול', 'אין כרגע פרקים שמחכים לך.', 'חיפוש סדרה', () => go('search'))];
  if (s.going.length) out.push(h('h2', {}, 'ממשיכים לצפות'), h('div', { class: 'rows' }, s.going.map(row)));
  if (s.waiting.length) out.push(h('h2', {}, 'בקרוב'), h('div', { class: 'rail' }, s.waiting.map(({ show, p }) => tile(show, code(p.upcoming), h('em', {}, until(p.upcoming.at))))));
  if (s.fresh.length) out.push(h('h2', {}, 'עוד לא התחלת'), h('div', { class: 'rail' }, s.fresh.map(({ show, p }) => tile(show, p.total === 1 ? 'פרק אחד' : `${p.total} פרקים`))));
  return out;
}
let busy = false;
async function pushAct(act, ok, bad) {
  busy = true; render();
  try { if (await act() !== false && ok) toast(ok); } catch { toast(bad); }
  busy = false; render();
}
function pushCard() {
  const st = push.state(), box = (title, text, ...acts) => h('section', { class: 'pcard' }, icon('bell'), h('div', {}, h('b', {}, title), h('small', {}, text), acts.length > 0 && h('div', { class: 'acts' }, acts)));
  const net = 'זה לא הצליח. כדאי לבדוק את החיבור ולנסות שוב';
  return {
    install: () => box('רוצה התראה כשיוצא פרק?', 'באייפון זה עובד רק כשפותחים את האפליקציה מהאייקון במסך הבית.'),
    none: () => box('אין כאן התראות', 'הדפדפן הזה לא תומך בהתראות. באייפון צריך iOS 16.4 ומעלה.'),
    denied: () => box('ההתראות חסומות', 'אפשר לאשר אותן בהגדרות המכשיר, תחת התראות, בשם האפליקציה.'),
    off: () => box('רוצה התראה כשיוצא פרק?', 'על כל סדרה ברשימה, בין 9:00 ל-23:00.', h('button', { class: 'cta', disabled: busy, onclick: () => pushAct(() => push.enable([...shows.values()]), 'ההתראות הופעלו', net) }, busy ? 'מפעיל…' : 'הפעלת התראות')),
    on: () => box('ההתראות פועלות', 'פרק שיוצא בלילה יחכה לשעה 9:00.', h('button', { class: 'glass', disabled: busy, onclick: () => pushAct(push.trial, 'התראת ניסיון בדרך', net) }, 'התראת ניסיון'), h('button', { class: 'glass', disabled: busy, onclick: () => pushAct(push.disable, 'ההתראות כובו', net) }, 'כיבוי')),
  }[st]?.();
}
function calendarView() {
  const days = L.calendar([...shows.values()], Date.now());
  const day = at => { const u = until(at), d = new Date(at).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }); return ['היום', 'מחר'].includes(u) ? [u, d] : [d, u.startsWith('בעוד') ? u : '']; };
  return [h('h1', { class: 'page' }, 'לוח פרקים'), pushCard(),
    !days.length && h('p', { class: 'note' }, shows.size ? 'לסדרות שברשימה עוד לא פורסמו תאריכים של פרקים חדשים.' : 'כאן יופיעו הפרקים הקרובים של הסדרות שברשימה.'),
    days.flatMap(list => { const [a, b] = day(list[0].ep.at); return [h('h2', {}, a, b && h('small', {}, b)), h('div', { class: 'rows' }, list.map(({ show, ep }) =>
      h('article', { class: 'row' }, h('button', { class: 'body', onclick: () => openShow(show.id) }, poster(show), h('span', { class: 'txt' }, h('strong', { dir: 'auto' }, show.name), h('span', {}, code(ep)), ep.t && ep.t !== 'TBA' && h('small', {}, h('bdi', {}, ep.t)))))))]; })];
}
function seriesView() {
  const out = [listHead('הסדרות שלי', shows.size > 0)];
  if (!shows.size) out.push(empty('הרשימה ריקה', 'כל סדרה שתתווסף תופיע כאן.', 'חיפוש סדרה', () => go('search')));
  const every = [...shows.values()], sec = L.sections(every, Date.now()), only = l => l.map(x => x.show);
  const by = { all: ['הכול', every], fav: ['מועדפות', every.filter(s => s.fav)], going: ['בצפייה', only(sec.going)], fresh: ['טרם התחלתי', only(sec.fresh)],
    seen: ['הכול נצפה', only([...sec.waiting, ...sec.done]).filter(s => Object.keys(s.watched).length)] };
  if (shows.size) out.push(h('div', { class: 'pills', role: 'group', 'aria-label': 'סינון' }, Object.entries(by).map(([k, [name, l]]) =>
    h('button', { 'aria-pressed': String(k === filter), onclick: () => { filter = k; picked?.clear(); render(); } }, `${name} ${l.length}`))));
  const list = by[filter][1].sort((a, b) => a.name.localeCompare(b.name));
  if (shows.size && !list.length) out.push(h('p', { class: 'note' }, filter === 'fav' ? 'כדי להוסיף סדרה למועדפות, לוחצים על הלב בדף הסדרה.' : 'אין כאן סדרות כרגע.'));
  out.push(pickWall(list, s => {
    const p = L.progress(s, Date.now());
    return tile(s, `${p.seen} מתוך ${p.total}`, p.total && !p.left ? h('em', { class: 'full', 'aria-label': 'הושלמה' }, icon('check')) : bar(p));
  }), pickBar(list));
  return out;
}
const num = n => Math.round(n).toLocaleString('he-IL');
const myStats = () => L.withMovies(L.stats([...shows.values()], Date.now()), [...movies.values()]);
const time = m => m < 60 ? `${num(m)} דק׳` : `${num(m / 60)} שע׳`;
// Me next to my friends. Mine stands out in colour; the names and numbers say the rest.
const MEASURES = { min: ['זמן', 'זמן צפייה', time], eps: ['פרקים', 'פרקים', num], movies: ['סרטים', 'סרטים', num], recent: ['30 יום', 'פרקים ב-30 הימים האחרונים', num] };
let measure = 'min';
function board() {
  const all = friends.list();
  if (!all.length) return null;
  const now = Date.now(), [, title, say] = MEASURES[measure];
  const people = L.ranking([{ me: true, name: 'אני', sums: L.sums(myStats()) }, ...all.map(f => ({ f, name: f.name, sums: L.friendSums(f, now) }))], measure);
  const top = Math.max(1, ...people.map(p => p.sums[measure] ?? 0)), unknown = people.some(p => p.sums[measure] == null);
  return h('section', { class: 'board' }, h('h2', {}, 'אני והחברים', h('small', {}, `מקום ${1 + people.filter(p => (p.sums[measure] ?? -1) > people.find(x => x.me).sums[measure]).length} מתוך ${people.length}`)),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'מה להשוות' }, Object.entries(MEASURES).map(([k, [short, long]]) => h('button', { 'aria-pressed': String(k === measure), 'aria-label': long, onclick: () => { measure = k; refresh(); } }, short))),
    h('ul', { class: 'tops' }, people.map(p => {
      const n = p.sums[measure], inner = [p.me ? selfFace() : face(p.f), h('div', {}, h('span', {}, h('bdi', {}, p.name), h('b', {}, n == null ? 'עוד לא ידוע' : say(n))), h('i', { style: `width:${(n ?? 0) / top * 100}%` }))];
      return h('li', { class: p.me ? 'mine-row' : null }, p.me ? h('div', { class: 'person' }, inner) : h('button', { class: 'person', onclick: () => enter('friend', p.f.id) }, inner));
    })),
    h('small', {}, [title, unknown && 'מה שעוד לא ידוע יופיע אחרי שהאפליקציה של החבר תתעדכן'].filter(Boolean).join('. ') + '.'));
}
function versus(f) {
  const a = L.sums(myStats()), b = L.friendSums(f, Date.now());
  const both = f.list.filter(x => x.k === 's' && shows.has(x.id)).map(x => ({ x, seen: L.progress(shows.get(x.id), Date.now()).seen })).filter(c => c.seen || c.x.seen).slice(0, 6);
  return [h('h2', {}, 'אני מול ', h('bdi', {}, f.name)),
    h('ul', { class: 'versus' }, Object.entries(MEASURES).map(([k, [, title, say]]) => h('li', {}, h('span', {}, h('b', {}, say(a[k])), h('small', {}, title), h('b', {}, b[k] == null ? '?' : say(b[k]))),
      h('div', { 'aria-hidden': 'true' }, a[k] > 0 && b[k] != null && h('i', { style: `flex:${a[k]}` }), b[k] > 0 && h('i', { style: `flex:${b[k]}` }))))),
    h('p', { class: 'key' }, h('i'), 'אני', h('i'), h('bdi', {}, f.name)),
    both.length > 0 && [h('h2', {}, 'סדרות משותפות'), h('div', { class: 'rows' }, both.map(({ x, seen }) => h('article', { class: 'row' }, h('button', { class: 'body', onclick: () => openShow(x.id) }, poster(x),
      h('span', { class: 'txt' }, h('strong', { dir: 'auto' }, x.name), h('span', {}, seen === x.seen ? `באותו מקום, אחרי ${num(seen)} פרקים` : `אני ${num(seen)} · `, seen !== x.seen && [h('bdi', {}, f.name), ` ${num(x.seen)}`]), h('small', {}, `מתוך ${num(x.total)} פרקים`))))))]];
}
function meView() {
  const s = myStats(), hrs = s.minutes / 60, max = Math.max(1, ...s.months.map(m => m.n));
  const data = () => [
    h('section', { class: 'total' }, h('strong', {}, hrs < 1 ? num(s.minutes) : num(hrs)), h('span', {}, hrs < 1 ? 'דקות צפייה' : hrs >= 48 ? `שעות צפייה, שהן כ-${num(hrs / 24)} ימים` : 'שעות צפייה')),
    h('dl', { class: 'figs' }, [[s.eps, 'פרקים'], [s.shows, 'סדרות'], [s.movies, 'סרטים']].map(([n, t]) => h('div', {}, h('dt', {}, t), h('dd', {}, num(n))))),
    s.unknown > 0 && h('small', {}, `הזמן לא כולל ${num(s.unknown)} פרקים שאורכם לא ידוע.`),
    h('h2', {}, 'פרקים לפי חודש'),
    s.months.some(m => m.n) ? h('ul', { class: 'cols' }, s.months.map(m => h('li', {}, h('b', {}, num(m.n)), h('i', { style: `height:${m.n / max * 120}px` }), h('small', {}, m.at.toLocaleDateString('he-IL', { month: 'short' }))))) : h('p', { class: 'note' }, 'עוד אין צפייה שוטפת להציג.'),
    s.bulk > 0 && h('small', {}, 'פרקים שסומנו בבת אחת, כמו עונה שלמה, נספרים בסך הכול אבל לא בגרף.'),
    s.top.length > 0 && [h('h2', {}, 'הכי הרבה זמן'), h('ul', { class: 'tops' }, s.top.map(({ show, minutes }) => h('li', {}, h('button', { onclick: () => openShow(show.id) },
      h('span', {}, h('bdi', {}, show.name), h('b', {}, time(minutes))), h('i', { style: `width:${minutes / s.top[0].minutes * 100}%` })))))],
  ];
  return [h('div', { class: 'mehead' }, h('h1', { class: 'page' }, 'הצפייה שלי'), friends.on && h('button', { class: 'self', 'aria-label': friends.photo() ? 'החלפת התמונה שלי' : 'הוספת תמונה שלי', onclick: pickPhoto }, selfFace(), h('i', {}, icon('camera')))), friendsCard(), board(),
    s.eps || s.movies ? data() : h('p', { class: 'note' }, 'אחרי שיסומנו פרקים או סרטים, כאן יופיעו הנתונים שלך.'),
    h('section', { class: 'backup' }, h('h2', {}, 'גיבוי'),
    h('p', {}, 'הסימונים נשמרים רק במכשיר הזה. כדאי לשמור עותק מדי פעם. הקובץ כולל גם את החיבור לחברים, אז הוא רק בשבילך.'),
    h('div', { class: 'acts' }, h('button', { class: 'glass', onclick: backup, disabled: !shows.size && !movies.size }, 'שמירת גיבוי'),
      h('button', { class: 'glass', onclick: () => $('file').click() }, 'שחזור מגיבוי')),
    h('small', {}, 'הסדרות והפרקים מאת ', h('a', { href: 'https://www.tvmaze.com' }, 'TVmaze'), ', ברישיון CC BY-SA. מידע על שירותי צפייה מאת JustWatch. גרסה 26.'),
    h('p', { class: 'credit', dir: 'ltr' }, h('img', { src: 'tmdb.svg', alt: 'TMDB', width: 70 }), h('small', {}, 'This product uses the TMDB API but is not endorsed or certified by TMDB.')))];
}
// Friends. Everything a friend sent is drawn as text.
let joining = {}, nameDraft = null, inviting = null, waiting = false, leaving = null, shareTimer;
function share(wait = 3000) {
  if (!friends.me()) return;
  clearTimeout(shareTimer);
  const send = () => friends.share(L.snapshot([...shows.values()], [...movies.values()], Date.now()), L.sums(myStats()));
  if (wait) shareTimer = setTimeout(send, wait); else send(); // at once: the app may be about to close
}
async function meet(soon) {
  const fresh = await friends.refresh(soon).catch(() => null);
  if (!fresh) return;
  if (['me', 'friends', 'friend'].includes(view) && !main.contains(document.activeElement?.closest('input'))) refresh();
  if (fresh.length) toast(`${fresh.join(', ')} עכשיו ברשימת החברים שלך`);
}
async function attempt(act, errors = {}) {
  if (waiting) return;
  waiting = true; render();
  try { await act(); } catch (e) { toast(errors[e.status] || 'זה לא הצליח. כדאי לבדוק את החיבור ולנסות שוב'); }
  waiting = false; render();
}
const face = f => f.photo ? h('img', { class: 'face', src: f.photo, alt: '' }) : h('span', { class: 'face', style: `--h:${[...f.id].reduce((n, c) => n * 31 + c.charCodeAt(0) >>> 0, 7) % 360}`, 'aria-hidden': 'true' }, [...f.name][0]);
const ago = at => { const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5 + 0.5); return d <= 0 ? 'היום' : d === 1 ? 'אתמול' : d === 2 ? 'לפני יומיים' : d < 31 ? `לפני ${d} ${d > 10 ? 'יום' : 'ימים'}` : date(at); };
const lastLine = x => x.k === 'm' ? 'סרט' : x.s ? code(x) : `${x.seen} פרקים`;
function friendRow(f) {
  const last = f.list.find(x => x.at);
  return h('article', { class: 'row' }, h('button', { class: 'body', onclick: () => enter('friend', f.id) }, face(f), h('span', { class: 'txt' }, h('strong', { dir: 'auto' }, f.name),
    h('small', {}, last ? [h('bdi', {}, last.name), ` · ${ago(last.at)}`] : 'עוד לא סומן כלום'))));
}
function friendsCard() {
  if (!friends.on) return null;
  const all = friends.list();
  const waiting = friends.waiting() > 0 && !all.length && h('small', { class: 'sub' }, waitingText());
  if (all.length) return h('section', { class: 'circle' }, h('div', { class: 'lhead' }, h('h2', {}, h('button', { onclick: () => enter('friends') }, h('span', {}, 'חברים'), icon('back')))), h('div', { class: 'rows' }, all.slice(0, 4).map(friendRow)));
  return h('section', { class: 'pcard' }, icon('people'), h('div', {}, h('b', {}, 'מה חברים שלך רואים?'), h('small', {}, 'מזמינים חבר, ואחרי האישור כל אחד רואה את הבחירות של השני.'), waiting,
    h('div', { class: 'acts' }, h('button', { class: 'cta', onclick: () => enter('friends') }, 'הזמנת חבר'), h('button', { class: 'glass', onclick: () => { joining = {}; enter('join'); } }, 'יש לי קוד'))));
}
const waitingText = () => friends.waiting() === 1 ? 'הזמנה אחת עוד מחכה לאישור. עד שהחבר ידביק את הקוד באפליקציה שלו ויאשר, אין מה לראות.' : `${friends.waiting()} הזמנות עוד מחכות לאישור. עד שחבר ידביק את הקוד באפליקציה שלו ויאשר, הרשימה שלו לא מופיעה.`;
const SHARED = 'חברים שאישרת רואים את השם והתמונה שלך, את הסדרות והסרטים ברשימה שלך, מה נצפה ומתי, כמה זמן צפייה הצטבר, ואת הדירוגים. רק הם.';
const pickPhoto = () => enter('avatar');
const selfFace = () => { const m = friends.me(), p = friends.photo(); return p || m ? face({ id: m?.id || 'me', name: m?.name || '?', photo: p }) : h('span', { class: 'face none' }, icon('people')); };
// Cuts the middle square and shrinks it. Drawing it anew also drops what the camera wrote in the file, such as the place.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 240; g.fillStyle = '#2a2426'; g.fillRect(0, 0, 240, 240); g.imageSmoothingQuality = 'high';
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 240, 240);
    for (const q of [0.85, 0.7, 0.5]) { const s = c.toDataURL('image/jpeg', q); if (s.length < 50000) return s; }
    throw new Error('too big');
  } finally { URL.revokeObjectURL(url); }
}
// Choosing one's picture: funny drawings of our own, characters from one's shows, or a picture from the phone.
const DRAWN = { popcorn: 'פופקורן במשקפי שמש', telly: 'טלוויזיה קורצת', cat: 'חתול במשקפי תלת־ממד', ghost: 'רוח מבוהלת', owl: 'ינשוף עייף', alien: 'חייזר מבולבל', vampire: 'ערפד עם שן אחת', duck: 'ברווז בלש', robot: 'רובוט מאוהב', toast: 'מלך הטוסט', zombie: 'זומבי', dragon: 'דרקון' };
const KNOWN = [[526, 'המשרד'], [431, 'חברים'], [216, 'ריק ומורטי'], [84, 'איש משפחה'], [169, 'שובר שורות'], [2993, 'דברים מוזרים'], [82, 'משחקי הכס'], [66, 'המפץ הגדול'], [171, 'איך פגשתי את אמא']];
function wear(p) { friends.setPhoto(p); share(0); back(); toast('התמונה נשמרה'); }
const pick = (src, name) => h('button', { class: 'pick', 'aria-label': name, 'aria-pressed': String(friends.photo() === src), onclick: () => wear(src) }, h('img', { class: 'face', src, alt: '', loading: 'lazy', decoding: 'async' }));
function castRow(id, title) {
  const rail = h('div', { class: 'rail picks' }, [1, 2, 3, 4].map(() => h('span', { class: 'pick' }, h('span', { class: 'face ghost' })))), box = h('section', { class: 'castrow' }, h('h2', {}, h('bdi', {}, title)), rail);
  whenNear(box, () => api.cast(id).then(l => l.length ? rail.replaceChildren(...l.map(c => { const b = pick(c.img, c.name); b.append(h('small', { dir: 'auto' }, c.name.split(' ')[0])); return b; })) : box.remove(), () => box.remove()));
  return box;
}
function avatarView() {
  const own = L.seeds([...shows.values()], 12), rest = KNOWN.filter(([id]) => !own.some(s => s.id === id));
  return [backButton(), h('h1', { class: 'page' }, 'התמונה שלי'), h('div', { class: 'mine-now' }, selfFace(), h('div', { class: 'acts' }, h('button', { class: 'glass', onclick: () => $('photo').click() }, icon('camera'), 'מהטלפון'),
      friends.photo() && h('button', { class: 'glass', onclick: () => { friends.setPhoto(null); share(0); render(); toast('התמונה הוסרה'); } }, 'הסרה'))),
    h('h2', {}, 'מצחיקות'), h('div', { class: 'drawn' }, Object.entries(DRAWN).map(([k, name]) => pick(`avatars/${k}.svg`, name))),
    own.map(s => castRow(s.id, s.name)), rest.map(([id, name]) => castRow(id, name))];
}
const photoField = () => h('div', { class: 'line photo' }, selfFace(), h('button', { class: 'glass', onclick: pickPhoto }, friends.photo() ? 'החלפת תמונה' : 'בחירת תמונה'));
// The name field keeps what was typed when the screen is drawn again.
const nameField = () => h('label', { class: 'line' }, h('span', {}, 'השם שחברים יראו'), h('input', { value: nameDraft ?? friends.me()?.name ?? '', maxlength: 30, autocomplete: 'given-name', enterkeyhint: 'done', oninput: e => { nameDraft = e.target.value; } }));
const typedName = () => (nameDraft ?? friends.me()?.name ?? '').trim();
async function ensureName() { if (!friends.me() || typedName() !== friends.me().name) await friends.name(typedName()); share(0); }
async function sendInvite() {
  const url = friends.link(inviting), text = `אני רוצה שנראה אחד לשני מה אנחנו רואים באפליקציה TV Check. הקוד להצטרפות: ${friends.pretty(inviting)}`;
  if (navigator.share) return navigator.share({ text, url }).catch(() => {});
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('ההזמנה הועתקה'); } catch { toast('לא הצלחתי להעתיק. אפשר לשלוח את הקוד ביד'); }
}
function friendsView() {
  const mine = friends.me(), all = friends.list();
  const invite = () => { if (!typedName()) return toast('צריך לכתוב שם'); attempt(async () => { await ensureName(); inviting = await friends.invite(); }); };
  return [backButton(), h('h1', { class: 'page' }, 'חברים'), all.length > 0 && h('div', { class: 'rows' }, all.map(friendRow)), friends.waiting() > 0 && h('p', { class: 'soon' }, icon('bell'), h('span', {}, waitingText())),
    h('section', { class: 'ask' }, h('h2', {}, inviting ? 'ההזמנה מוכנה' : all.length ? 'להזמין עוד חבר' : 'להזמין חבר'),
      inviting ? [h('p', {}, 'שולחים לחבר את הקישור. ההזמנה טובה לחבר אחד, למשך שבועיים.'), h('b', { class: 'code', dir: 'ltr' }, friends.pretty(inviting)),
        h('div', { class: 'acts' }, h('button', { class: 'cta', onclick: sendInvite }, 'שליחת ההזמנה'), h('button', { class: 'glass', disabled: waiting, onclick: invite }, 'הזמנה לחבר נוסף'))]
      : [h('p', {}, SHARED), !mine && [photoField(), nameField()], h('div', { class: 'acts' }, h('button', { class: 'cta', disabled: waiting, onclick: invite }, waiting ? 'רגע…' : 'יצירת הזמנה'), h('button', { class: 'glass', onclick: () => { joining = {}; enter('join'); } }, 'יש לי קוד'))]),
    mine && h('section', { class: 'backup' }, h('h2', {}, 'השיתוף שלי'), h('p', {}, SHARED), photoField(), nameField(),
      h('div', { class: 'acts' }, h('button', { class: 'glass', disabled: waiting, onclick: () => { if (!typedName()) return toast('צריך לכתוב שם'); attempt(async () => { await ensureName(); toast('השם נשמר'); }); } }, 'שמירת השם'),
        h('button', { class: 'glass', disabled: waiting, onclick: () => { if (leaving !== 'all') { leaving = 'all'; return render(); } leaving = null; attempt(async () => { await friends.leave(); inviting = nameDraft = null; toast('השיתוף הופסק, והמידע נמחק מהשרת'); }); } }, leaving === 'all' ? 'כן, להפסיק ולמחוק' : 'הפסקת השיתוף')),
      leaving === 'all' && h('small', {}, 'כל החברים יוסרו, ומה ששיתפת יימחק מהשרת. הרשימה שלך במכשיר נשארת.'))];
}
const inBrowser = () => /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
function joinView() {
  const j = joining;
  const look = () => attempt(async () => { ({ name: j.from, photo: j.photo } = await friends.peek(j.code)); }, { 404: 'הקוד לא מוכר, כבר נוצל או שפג תוקפו' });
  if (j.code && !j.from && !j.asked) { j.asked = true; setTimeout(look); }
  const enterCode = [h('p', {}, 'הקוד נמצא בהודעה שקיבלת מהחבר.'), h('label', { class: 'line' }, h('span', {}, 'קוד הזמנה'), h('input', { value: j.typed ?? j.code ?? '', dir: 'ltr', maxlength: 12, autocapitalize: 'characters', autocomplete: 'off', oninput: e => { j.typed = e.target.value; } })),
    h('div', { class: 'acts' }, h('button', { class: 'cta', disabled: waiting, onclick: () => { j.code = (j.typed ?? j.code ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase(); if (j.code.length !== 10) return toast('בקוד יש 10 אותיות ומספרים'); look(); } }, waiting ? 'רגע…' : 'המשך'))];
  const known = () => [j.photo && h('img', { class: 'face big-face', src: j.photo, alt: '' }), h('h2', {}, 'הזמנה מ-', h('bdi', {}, j.from)),
    inBrowser() && !j.stay ? [h('p', {}, 'קודם כדאי להתקין את האפליקציה, כי מה שמסמנים כאן בדפדפן לא עובר אליה:'),
      h('ol', { class: 'steps' }, ['מעתיקים את הקוד שכאן למטה.', 'לוחצים על כפתור השיתוף של Safari ואז על "הוספה למסך הבית".', 'פותחים את האפליקציה מהאייקון, נכנסים ל"אני", לוחצים על "יש לי קוד" ומדביקים.'].map(t => h('li', {}, t))),
      h('b', { class: 'code', dir: 'ltr' }, friends.pretty(j.code)),
      h('div', { class: 'acts' }, h('button', { class: 'cta', onclick: async () => { try { await navigator.clipboard.writeText(friends.pretty(j.code)); toast('הקוד הועתק'); } catch { toast('לא הצלחתי להעתיק. אפשר לרשום את הקוד'); } } }, 'העתקת הקוד'), h('button', { class: 'glass', onclick: () => { j.stay = true; render(); } }, 'להמשיך בדפדפן'))]
    : [h('p', {}, 'אחרי האישור תראו זה את הבחירות של זה. ', SHARED), photoField(), nameField(),
      h('div', { class: 'acts' }, h('button', { class: 'cta', disabled: waiting, onclick: () => { if (!typedName()) return toast('צריך לכתוב שם'); attempt(async () => { await ensureName(); const id = await friends.accept(j.code); joining = {}; go('me'); enter('friend', id); }, { 400: 'זו הזמנה שיצרת בעצמך. צריך לשלוח אותה לחבר', 404: 'ההזמנה כבר נוצלה או שפג תוקפה', 409: 'רשימת החברים מלאה' }); } }, waiting ? 'רגע…' : 'אישור ושיתוף'), h('button', { class: 'glass', onclick: back }, 'לא עכשיו'))]];
  return [backButton(), h('h1', { class: 'page' }, 'הצטרפות לחבר'), h('img', { class: 'logo', src: 'logo-512.png', alt: '', width: 104, height: 104 }), h('section', { class: 'ask' }, j.from ? known() : enterCode)];
}
function friendView() {
  const f = friends.list().find(x => x.id === openId);
  if (!f) return [backButton(), h('h1', { class: 'page' }, 'חברים'), h('p', { class: 'note' }, 'החבר הזה כבר לא ברשימה.')];
  const open = x => x.k === 'm' ? openMovie(x.id) : openShow(x.id), has = x => (x.k === 'm' ? movies : shows).has(x.id);
  const mark = x => has(x) ? h('em', {}, 'גם אצלך') : null, starsOf = x => x.rate ? h('span', { class: 'mine', role: 'img', 'aria-label': `דירוג ${x.rate} מתוך 5` }, '★'.repeat(x.rate)) : null;
  const wall = (title, list, line) => list.length > 0 && [h('h2', {}, title, h('small', {}, String(list.length))), h('div', { class: 'wall' }, list.map(x => cardTile(x, open, [line(x), starsOf(x) && [' ', starsOf(x)]].flat(), mark(x))))];
  const s = f.list.filter(x => x.k === 's'), m = f.list.filter(x => x.k === 'm'), recent = f.list.filter(x => x.at).slice(0, 8), both = f.list.filter(has).length;
  return [backButton(), h('div', { class: 'who' }, face(f), h('div', {}, h('h1', { dir: 'auto' }, f.name), h('small', {}, [s.length === 1 ? 'סדרה אחת' : `${s.length} סדרות`, m.length === 1 ? 'סרט אחד' : `${m.length} סרטים`, both && `${both} גם אצלך`].filter(Boolean).join(' · ')))),
    h('div', { class: 'shead' }, h('small', {}, `עודכן ${ago(f.at)}, ב-${new Date(f.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`), h('button', { class: 'all', disabled: waiting, onclick: () => attempt(async () => { await meet(3000); }) }, waiting ? 'רגע…' : 'רענון')),
    !f.list.length && h('section', { class: 'pcard' }, icon('people'), h('div', {}, h('b', {}, 'אתם מחוברים, אבל הרשימה כאן ריקה'), h('small', {}, 'או שעוד לא נוספו סדרות וסרטים, או שהאישור נעשה בדפדפן והסימונים נעשים באפליקציה המותקנת. במקרה כזה שולחים הזמנה חדשה ומאשרים אותה מתוך האפליקציה שבמסך הבית.'))),
    f.list.length > 0 && versus(f),
    recent.length > 0 && [h('h2', {}, 'נצפה לאחרונה'), h('div', { class: 'rows' }, recent.map(x => h('article', { class: 'row' }, h('button', { class: 'body', onclick: () => open(x) }, poster(x),
      h('span', { class: 'txt' }, h('strong', { dir: 'auto' }, x.name), h('span', {}, lastLine(x)), h('small', {}, ago(x.at), starsOf(x) && ' · ', starsOf(x)))))))],
    wall('סדרות', s, x => x.total && x.seen >= x.total ? 'הכול נצפה' : x.seen ? `${x.seen} מתוך ${x.total}` : 'לא התחילה עדיין'),
    wall('סרטים', m, x => x.seen ? 'נצפה' : 'לצפייה'),
    h('div', { class: 'acts end' }, h('button', { class: 'glass', disabled: waiting, onclick: () => { if (leaving !== f.id) { leaving = f.id; return render(); } leaving = null; attempt(async () => { await friends.remove(f.id); back(); toast('הוסר מרשימת החברים'); }); } }, leaving === f.id ? 'כן, להסיר' : 'הסרה מהחברים')),
    leaving === f.id && h('small', {}, 'אחרי ההסרה אף אחד משניכם לא יראה את השני.')];
}
const hits = () => {
  if (query.trim().length < 2) return discover();
  if (kind === 'movies') return films === undefined ? h('p', { class: 'note' }, 'מחפש…') : filmHits();
  if (searching) return h('p', { class: 'note' }, 'מחפש…');
  if (searchError) return h('p', { class: 'note' }, 'החיפוש נכשל. כדאי לבדוק את החיבור ולנסות שוב.');
  if (!results) return null;
  if (!results.length && results.failed) return h('p', { class: 'note' }, 'התרגום מעברית לא זמין כרגע. אפשר לחפש את השם באנגלית.');
  if (!results.length) return h('p', { class: 'note' }, 'לא נמצאה סדרה בשם הזה. כדאי לנסות את השם המקורי באנגלית.');
  return h('div', { class: 'rows' }, results.map(s => h('article', { class: 'row' },
    h('button', { class: 'body', onclick: () => openShow(s.id) }, poster(s),
      h('span', { class: 'txt' }, h('strong', { dir: 'auto' }, s.name), h('small', {}, [s.year, s.where].filter(Boolean).join(' · ')))),
    shows.has(s.id) ? h('span', { class: 'round on in', role: 'img', 'aria-label': 'כבר ברשימה' }, icon('check'))
      : h('button', { class: 'round add', 'aria-label': `הוספת ${s.name}`, onclick: e => add(s.id, e.currentTarget) }, icon('plus')))));
};
const drawHits = () => $('hits')?.replaceChildren(...[segment(), hits()].flat().filter(Boolean));
function onType(e) {
  query = e.target.value; $('clear').hidden = !query; clearTimeout(timer); const mine = ++token, q = query.trim();
  searchError = false;
  if (q.length < 2) { results = films = null; searching = false; return drawHits(); }
  timer = setTimeout(async () => {
    searching = true; films = undefined; drawHits();
    // Each kind shows as soon as it arrives, so that one slow service holds up only its own list.
    const extra = tmdb.on ? tmdb.search(q) : Promise.reject(new Error('off'));
    extra.then(x => x.movies, () => null).then(f => { if (mine === token) { films = f; if (kind === 'movies') drawHits(); } });
    let r = null, bad = false;
    try { r = await api.search(q, extra); } catch { bad = true; }
    if (mine !== token) return;
    searching = false; searchError = bad; results = r; drawHits();
  }, L.isHebrew(q) ? 600 : 350);
}
const searchView = () => [h('h1', { class: 'page' }, 'חיפוש'),
  h('label', { class: 'field' }, icon('search'), h('input', { id: 'q', type: 'search', dir: 'auto', placeholder: 'סדרה או סרט', 'aria-label': 'חיפוש סדרה או סרט', value: query, autocomplete: 'off', oninput: onType }),
    h('button', { id: 'clear', type: 'button', 'aria-label': 'מחיקת החיפוש', hidden: !query, onclick: () => { const q = $('q'); q.value = ''; onType({ target: q }); q.focus(); } }, h('span', {}, icon('close')))),
  h('div', { id: 'hits', 'aria-live': 'polite' }, segment(), hits())];

// Movies
function saveMovie(m) {
  try { store.putMovie(m); } catch { toast('האחסון במכשיר מלא, השינוי לא נשמר'); return false; }
  movies.set(m.id, m); share(); return true;
}
const keep = m => ({ id: m.id, name: m.name, orig: m.orig, year: m.year, img: m.img, release: m.release || null, runtime: m.runtime || null, watched: 0, rate: 0, fav: false, added: Date.now() });
function editMovie(id, change, text) {
  const was = movies.get(id);
  if (!saveMovie({ ...was, ...change })) return;
  render();
  if (text) toast(text, 'ביטול', () => { saveMovie(was); render(); });
}
async function addMovie(id, change = {}, btn) {
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  try {
    if (saveMovie({ ...keep(await tmdb.movie(id)), ...change })) toast(change.watched ? 'הסרט סומן כנצפה' : 'הסרט נוסף לרשימה');
  } catch { toast('ההוספה נכשלה. כדאי לבדוק את החיבור ולנסות שוב'); }
  render();
}
function removeMovies(list) {
  for (const m of list) { store.dropMovie(m.id); movies.delete(m.id); }
  go('movies');
  toast(list.length > 1 ? `${list.length} סרטים נמחקו` : `${list[0].name} נמחק`, 'ביטול', () => { list.every(saveMovie); render(); });
}
async function openMovie(id, returning) {
  film = movies.get(id) || films?.find(m => m.id === id) || null;
  (returning ? turn : enter)('movie', id);
  try {
    const m = await tmdb.movie(id), mine = movies.get(id);
    if (mine && (mine.release !== m.release || mine.runtime !== m.runtime || mine.img !== m.img)) saveMovie({ ...mine, release: m.release, runtime: m.runtime, img: m.img });
    if (view === 'movie' && openId === id) { film = m; refresh(); }
  } catch { if (view === 'movie' && openId === id) toast('לא הצלחתי לטעון את פרטי הסרט'); }
}
async function openTv(c, btn) {
  btn.classList.add('busy');
  let s = null, bad = false;
  try { s = await api.fromTmdb(c.id); } catch { bad = true; }
  btn.classList.remove('busy');
  if (!btn.isConnected) return;
  if (s) openShow(s.id); else toast(bad ? 'לא הצלחתי לפתוח. כדאי לבדוק את החיבור' : 'לסדרה הזאת עוד אין רשימת פרקים');
}
const out = m => !m.release || Date.parse(m.release) <= Date.now();
const segment = () => tmdb.on && h('div', { class: 'seg', role: 'group', 'aria-label': 'סוג' }, [['shows', 'סדרות'], ['movies', 'סרטים']].map(([k, t]) =>
  h('button', { 'aria-pressed': String(kind === k), onclick: () => { kind = k; drawHits(); } }, t)));
// Deleting is always confirmed in the middle of the screen. After that it can still be undone.
const dialog = h('dialog', { 'aria-labelledby': 'dq', onclick: e => { if (e.target === dialog) dialog.close(); } });
document.body.append(dialog);
function confirmRemove(list, film) {
  const one = list.length === 1, names = list.slice(0, 3).map(x => x.name).join(', ') + (list.length > 3 ? ` ועוד ${list.length - 3}` : '');
  const lost = film ? 'הסימון והדירוג' : 'סימוני הפרקים והדירוגים';
  dialog.replaceChildren(h('div', { class: 'box' },
    h('div', { class: 'fan', 'aria-hidden': 'true' }, list.slice(0, 3).map(x => poster(x))),
    h('h2', { id: 'dq' }, one ? ['למחוק את ', h('bdi', {}, list[0].name), '?'] : `למחוק ${list.length} ${film ? 'סרטים' : 'סדרות'}?`),
    h('p', {}, one ? `גם ${lost} יימחקו.` : [h('bdi', {}, names), h('br'), `גם ${lost} ${film ? 'שלהם' : 'שלהן'} יימחקו.`]),
    h('div', { class: 'acts' }, h('button', { class: 'glass', autofocus: true, onclick: () => dialog.close() }, 'ביטול'),
      h('button', { class: 'cta danger', onclick: () => { dialog.close(); (film ? removeMovies : remove)(list); } }, icon('trash'), 'מחיקה'))));
  dialog.showModal();
}
const removeButton = (x, film) => h('button', { class: 'back remove', 'aria-label': 'מחיקה מהרשימה', onclick: () => confirmRemove([x], film) }, icon('trash'));

// Edit mode: tapping a poster marks it instead of opening it, and a bar takes the place of the tabs.
let picked = null;
const editing = on => { picked = on ? new Set() : null; render(); };
const listHead = (title, some) => h('div', { class: 'mehead' }, h('h1', { class: 'page' }, title),
  some && h('button', { class: 'glass edit', onclick: () => editing(!picked) }, picked ? 'סיום' : 'עריכה'));
function pickWall(list, tileOf) {
  const wall = h('div', { class: 'wall' }, list.map(tileOf));
  if (!picked) return wall;
  [...wall.children].forEach((t, i) => { t.dataset.id = list[i].id; t.setAttribute('aria-pressed', picked.has(list[i].id)); t.querySelector('.frame').append(h('i', { class: 'chosen' }, icon('check'))); });
  wall.addEventListener('click', e => {
    const t = e.target.closest('.tile'), id = Number(t?.dataset.id);
    e.stopPropagation();
    if (!t) return;
    if (!picked.delete(id)) picked.add(id);
    marked();
  }, true);
  return wall;
}
let marked = () => {};
function pickBar(list, film) {
  if (!picked) return null;
  const all = h('button', { onclick: () => { const full = picked.size === list.length; picked = new Set(full ? [] : list.map(x => x.id)); marked(); } });
  const del = h('button', { class: 'cta danger', onclick: () => confirmRemove(list.filter(x => picked.has(x.id)), film) });
  marked = () => {
    for (const t of main.querySelectorAll('.tile[data-id]')) t.setAttribute('aria-pressed', picked.has(Number(t.dataset.id)));
    all.textContent = picked.size && picked.size === list.length ? 'ניקוי הבחירה' : 'בחירת הכול';
    del.disabled = !picked.size; del.replaceChildren(icon('trash'), picked.size ? `מחיקה (${picked.size})` : 'מחיקה');
  };
  marked();
  return h('div', { class: 'pickbar', role: 'group', 'aria-label': 'עריכת הרשימה' }, all, del);
}
const backButton = () => h('button', { class: 'back', 'aria-label': 'חזרה', onclick: back }, icon('back'));
const cardTile = (c, open, line, badge) => h('button', { class: 'tile', onclick: e => open(c, e.currentTarget) }, h('span', { class: 'frame' }, poster(c), badge), h('strong', { dir: 'auto' }, c.name), h('small', {}, line ?? c.year));
const showMovie = c => openMovie(c.id);
const rail = (title, list, open) => list?.length > 0 && [h('h2', {}, title), h('div', { class: 'rail' }, list.map(c => cardTile(c, open)))];
function watchOn(p) {
  const have = myServices();
  const chips = list => h('div', { class: 'chips' }, list.map(x => {
    const inner = [x.logo && h('img', { src: tmdb.picture(x.logo, 'w92'), alt: '' }), x.name], known = SERVICES.find(k => k.id === x.id);
    if (have?.includes(x.id)) return h('span', { class: 'own' }, inner, h('small', {}, 'יש לך'));
    return known && have ? h('a', { href: known.url, target: '_blank', rel: 'noopener' }, inner, h('small', {}, 'להצטרפות')) : h('span', {}, inner);
  }));
  return [h('h2', {}, 'איפה צופים'), p?.stream.length || p?.rent.length ? [p.stream.length > 0 && chips(p.stream), p.rent.length > 0 && [h('small', { class: 'sub' }, 'השכרה או קנייה'), chips(p.rent)]].flat()
    : h('p', { class: 'note' }, 'לא נמצא שירות צפייה בישראל.')].flat();
}
function movieView() {
  const mine = movies.get(openId), m = film || mine;
  if (!m) return [backButton(), h('p', { class: 'note' }, 'טוען…')];
  const time = m.runtime && (m.runtime < 60 ? `${m.runtime} דקות` : `${Math.floor(m.runtime / 60)}:${String(m.runtime % 60).padStart(2, '0')} שעות`);
  const seen = e => mine ? editMovie(m.id, { watched: Date.now() }, 'הסרט סומן כנצפה') : addMovie(m.id, { watched: Date.now() }, e.currentTarget);
  return [backButton(), mine && h('button', { class: 'back heart' + (mine.fav ? ' on' : ''), 'aria-label': 'מועדף', 'aria-pressed': String(!!mine.fav), onclick: () => editMovie(m.id, { fav: !mine.fav }) }, icon('heart')), mine && removeButton(mine, true),
    h('section', { class: 'hero' }, backdrop(m), h('div', { class: 'over' }, h('h1', { dir: 'auto' }, m.name), m.orig && m.orig !== m.name && h('p', { class: 'ep' }, h('bdi', {}, m.orig)),
      h('p', { class: 'ep' }, [m.year, time, m.genres?.slice(0, 2).join(', ')].filter(Boolean).join(' · ')),
      h('div', { class: 'acts' }, mine?.watched ? h('button', { class: 'glass', onclick: () => editMovie(m.id, { watched: 0 }, 'הסימון הוסר') }, icon('check'), 'נצפה')
        : [out(m) && h('button', { class: 'cta', onclick: seen }, icon('check'), 'ראיתי'), !mine && h('button', { class: out(m) ? 'glass' : 'cta', onclick: e => addMovie(m.id, {}, e.currentTarget) }, icon('plus'), 'רוצה לראות')].filter(Boolean)))),
    !out(m) && h('p', { class: 'soon' }, icon('bell'), h('span', {}, h('b', {}, release(m.release)))),
    mine?.watched > 0 && h('div', { class: 'rate' }, h('span', {}, mine.rate ? 'הדירוג שלי' : 'מה דעתך על הסרט?'), stars(mine.rate || 0, 'דירוג הסרט', n => editMovie(m.id, { rate: n }))),
    m.about && h('p', { class: 'plot', dir: 'auto' }, m.about),
    m.genres && watchOn(m.providers), rail('סרטים דומים', m.more, showMovie)];
}
function moviesView() {
  const all = [...movies.values()].sort((a, b) => b.added - a.added), want = all.filter(m => !m.watched), seen = all.filter(m => m.watched).sort((a, b) => b.watched - a.watched);
  const wall = (title, list, tileOf) => list.length > 0 && [h('h2', {}, title, h('small', {}, String(list.length))), pickWall(list, tileOf)];
  return [listHead('הסרטים שלי', all.length > 0),
    !all.length && empty('עוד אין כאן סרטים', 'מחפשים סרט, ומסמנים אם כבר ראית או שבא לך לראות.', 'חיפוש סרט', () => go('search')),
    wall('רוצה לראות', want, m => cardTile(m, showMovie, null, !out(m) && h('em', {}, until(m.release)))),
    wall('ראיתי', seen, m => cardTile(m, showMovie, m.rate ? '★'.repeat(m.rate) : m.year, m.fav && h('em', { class: 'full', 'aria-label': 'מועדף' }, icon('heart')))), pickBar(all, true)].flat();
}
function filmHits() {
  if (!films) return h('p', { class: 'note' }, 'חיפוש הסרטים לא זמין כרגע. כדאי לנסות שוב.');
  if (!films.length) return h('p', { class: 'note' }, 'לא נמצא סרט בשם הזה.');
  return h('div', { class: 'rows' }, films.map(m => h('article', { class: 'row' }, h('button', { class: 'body', onclick: () => openMovie(m.id) }, poster(m),
    h('span', { class: 'txt' }, h('strong', { dir: 'auto' }, m.name), m.orig !== m.name && h('small', {}, h('bdi', {}, m.orig)), h('small', {}, m.year))),
    movies.has(m.id) ? h('span', { class: 'round on in', role: 'img', 'aria-label': 'כבר ברשימה' }, icon('check')) : h('button', { class: 'round add', 'aria-label': `הוספת ${m.name}`, onclick: async e => { await addMovie(m.id, {}, e.currentTarget); } }, icon('plus')))));
}

// Suggestions, shown while nothing is searched. A feed is one endless list, shown as a row and, in full, on a page of its own.
const feeds = new Map(); // key -> feed, fresh for an hour
let picking = null, genre = { tv: 0, movie: 0 }, logos = null;
function feed(key, title, load, tv = kind !== 'movies') {
  const old = feeds.get(key);
  if (old && Date.now() - old.at < 36e5) return old;
  const f = { key, title, tv, at: Date.now(), list: [], page: 0, more: true, busy: null };
  // Adds the next page. Pages overlap at times, so repeats are dropped.
  f.next = () => f.busy ||= load(f.page + 1).then(r => {
    const have = new Set(f.list.map(c => c.id));
    f.list.push(...r.list.filter(c => !have.has(c.id))); f.page++; f.more = r.more;
  }).finally(() => { f.busy = null; });
  // What is not in the list of shows or movies yet; asks for more pages until `count` are there.
  f.fill = async count => { for (let i = 0; i < 4 && f.more && f.shown().length < count; i++) await f.next(); };
  f.shown = () => {
    const own = tv ? [...shows.values()] : [...movies.values()];
    return L.unowned(f.list, own.map(x => x.name), new Set(own.map(x => tv ? x.tmdb : x.id)));
  };
  feeds.set(key, f); return f;
}
const feedTile = f => c => cardTile(c, f.tv ? openTv : showMovie, c.release && Date.parse(c.release) > Date.now() ? date(c.release) : null);
const ghosts = n => Array.from({ length: n }, () => h('div', { class: 'tile', 'aria-hidden': 'true' }, h('span', { class: 'frame ghost' })));
// Runs once when the element comes near the screen, so that rows further down cost nothing until then.
const nearby = new WeakMap();
const sight = new IntersectionObserver(all => { for (const e of all) if (e.isIntersecting) { sight.unobserve(e.target); nearby.get(e.target)?.(); } }, { rootMargin: '500px 0px' });
const whenNear = (el, act) => { nearby.set(el, act); sight.observe(el); };
function lane(f, side) {
  const rail = h('div', { class: 'rail' }), box = h('section', { class: 'lane' },
    h('div', { class: 'lhead' }, h('h2', {}, h('button', { onclick: () => enter('browse', f.key) }, h('span', {}, f.title), icon('back'))), side), rail);
  if (f.page && !f.more && !f.shown().length) return null;
  const tail = ghosts(2);
  let drawn = 0;
  // Draws up to `count` tiles; the rest wait until the row is scrolled.
  const draw = count => { const l = f.shown().slice(0, count); if (!drawn) rail.replaceChildren(...tail); tail[0].before(...l.slice(drawn).map(feedTile(f))); drawn = Math.max(drawn, l.length); if (!f.more && f.shown().length <= drawn) tail.forEach(g => g.remove()); };
  const grow = count => (f.page && f.shown().length >= count ? Promise.resolve() : f.fill(count)).then(() => { draw(count); if (!drawn) box.remove(); }, () => { if (!drawn) box.remove(); });
  rail.append(...ghosts(3));
  whenNear(box, () => { if (f.page) draw(10); if (drawn < 10) grow(10); });
  let busy = false, moved = false;
  // Once a row is being scrolled, its posters load ahead of being seen.
  const ahead = () => { for (const i of rail.querySelectorAll('img[loading=lazy]')) i.loading = 'eager'; };
  // In a Hebrew page scrollLeft runs from 0 down to a negative end.
  rail.addEventListener('scroll', () => {
    if (!moved) { moved = true; ahead(); }
    if (busy || !drawn || !(f.more || f.shown().length > drawn) || rail.scrollWidth - rail.clientWidth - Math.abs(rail.scrollLeft) > 1100) return;
    busy = true; grow(drawn + 10).finally(() => { busy = false; ahead(); });
  }, { passive: true });
  return box;
}
let watcher = null;
function browseView() {
  const f = feeds.get(openId);
  if (!f) return [backButton(), h('p', { class: 'note' }, 'הרשימה התרעננה. אפשר לחזור לחיפוש ולפתוח אותה שוב.')];
  const wall = h('div', { class: 'wall' }), end = h('div', { class: 'wall end' }, ghosts(6));
  let drawn = 0;
  const draw = () => { const l = f.shown(); wall.append(...l.slice(drawn).map(feedTile(f))); drawn = l.length; end.hidden = !f.more; };
  draw();
  watcher?.disconnect();
  watcher = new IntersectionObserver(async ([e]) => {
    if (!e.isIntersecting || !f.more || f.busy) return;
    try { await f.fill(drawn + 18); draw(); } catch { end.replaceChildren(h('button', { class: 'glass', onclick: render }, 'טעינה נוספת נכשלה. לנסות שוב')); return; }
    if (end.isConnected && f.more) { watcher.unobserve(end); watcher.observe(end); } // still in sight: goes on
  }, { rootMargin: '900px' });
  watcher.observe(end);
  return [backButton(), h('h1', { class: 'page' }, f.title), wall, end];
}
// The ten hottest today, as ranked, including what is already in the list.
function topTen(tv) {
  const type = tv ? 'tv' : 'movie', f = feed('day:' + type, 'חם עכשיו', p => tmdb.row('day', type, p)), rail = h('div', { class: 'rail ranks' }, ghosts(4));
  const box = h('section', { class: 'lane' }, h('div', { class: 'lhead' }, h('h2', {}, h('button', { onclick: () => enter('browse', f.key) }, h('span', {}, '10 הכי חמים היום'), icon('back')))), rail);
  const draw = () => rail.replaceChildren(...f.list.slice(0, 10).map((c, i) => { const t = feedTile(f)(c); t.firstChild.append(h('b', { class: 'rank' }, String(i + 1))); return t; }));
  if (f.page) draw(); else f.next().then(draw, () => box.remove());
  return box;
}
const all = list => ({ list, more: false });
function personal(tv) {
  const type = tv ? 'tv' : 'movie';
  const likes = tv ? L.seeds([...shows.values()], 8) : [...movies.values()].filter(m => m.watched || m.fav).sort((a, b) => (b.fav ? 2 : 0) + (b.rate || 2.5) - (a.fav ? 2 : 0) - (a.rate || 2.5) || b.watched - a.watched).slice(0, 8);
  const liked = likes.filter(x => x.fav || x.rate >= 4), one = L.daily(liked.length ? liked : likes, Date.now());
  const like = async x => (tv ? (await extraFor(x))?.more : (await tmdb.movie(x.id)).more) || [];
  const id = async x => tv ? (await extraFor(x))?.id : x.id;
  if (!one) return [];
  return [lane(feed(`you:${type}:${likes.map(x => x.id)}`, 'חם עכשיו ומתאים לך', async p => {
      const [near, ...hot] = await Promise.all([Promise.all(likes.slice(0, 5).map(x => like(x).catch(() => []))), ...[1, 2, 3].map(n => tmdb.row('week', type, (p - 1) * 3 + n))]);
      return { list: L.forYou(hot.flatMap(r => r.list), near), more: p < 5 && hot.at(-1).more };
    })),
    lane(feed(`like:${type}:${one.id}`, (liked.length ? 'כי אהבת את ' : 'כי צפית ב-') + one.name, async p => { const n = await id(one); return n ? tmdb.row('like', type, p, 'id=' + n) : all([]); }))];
}
function askServices() {
  const now = new Set(picking || []);
  const chip = s => { const b = h('button', { 'aria-pressed': String(now.has(s.id)), onclick: () => { now.has(s.id) ? now.delete(s.id) : now.add(s.id); picking = [...now]; b.setAttribute('aria-pressed', String(now.has(s.id))); } },
    logos?.get(s.id) && h('img', { src: tmdb.picture(logos.get(s.id), 'w92'), alt: '' }), s.name); return b; };
  const done = ids => { choose(ids); picking = null; drawHits(); };
  if (!logos) { logos = new Map(); tmdb.services().then(l => { logos = new Map(l.map(x => [x.id, x.logo])); if (view === 'search' && $('ask')) $('ask').replaceWith(askServices()); }, () => { logos = null; }); }
  return h('section', { id: 'ask', class: 'ask' }, h('h2', {}, 'אילו שירותי צפייה יש לך?'), h('p', {}, 'כך נדע להראות מה חדש אצלך, ומה שווה להכיר בשאר. שום דבר לא יוסתר.'),
    h('div', { class: 'chips' }, SERVICES.map(chip)), h('div', { class: 'acts' }, h('button', { class: 'cta', onclick: () => done([...now]) }, 'שמירה'), myServices() ? h('button', { class: 'glass', onclick: () => { picking = null; drawHits(); } }, 'ביטול') : h('button', { class: 'glass', onclick: () => done([]) }, 'דילוג')));
}
function genreRow(type) {
  const list = GENRES[type], box = h('section', { class: 'lane' });
  const row = () => { const [id, name] = list[genre[type]]; return h('div', {}, lane(feed(`g:${type}:${id}`, 'חם עכשיו: ' + name, p => tmdb.row('genre', type, p, 'genre=' + id)))); };
  box.append(h('h2', {}, 'לפי ז׳אנר'), h('div', { class: 'pills', role: 'group', 'aria-label': 'ז׳אנר' }, list.map(([, name], i) => h('button', { 'aria-pressed': String(i === genre[type]), onclick: e => {
    genre[type] = i;
    for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    box.lastChild.replaceWith(row());
  } }, name))), row());
  return box;
}
let linked = false;
// Learns which suggestion each show in the list matches, so that it isn't suggested again.
async function linkShows() {
  if (linked) return;
  linked = true;
  for (const s of [...shows.values()].filter(s => !s.tmdb).slice(0, 40)) await extraFor(s).catch(() => {});
}
function discover() {
  if (!tmdb.on) return h('p', { class: 'note' }, 'אפשר לחפש בעברית או באנגלית.');
  linkShows();
  const tv = kind !== 'movies', type = tv ? 'tv' : 'movie', have = myServices(), mineList = SERVICES.filter(s => have?.includes(s.id));
  const others = have ? SERVICES.filter(s => !have.includes(s.id)) : [], a = L.daily(others, Date.now()), b = others.length > 1 ? others[(others.indexOf(a) + 1) % others.length] : null;
  const on = list => 'on=' + list.map(s => s.id).join(), chosen = mineList.length ? mineList : SERVICES;
  const row = (key, title, name, query, side) => lane(feed(`${key}:${type}`, title, p => tmdb.row(name, type, p, query)), side);
  const inService = s => row('h' + s.id, 'חם עכשיו ב-' + s.name, 'hot', on([s]));
  const invite = s => s && row('o' + s.id, 'שווה להכיר: ' + s.name, 'hot', on([s]), h('a', { href: s.url, target: '_blank', rel: 'noopener' }, 'להצטרפות'));
  return [(!have || picking) && askServices(), topTen(tv), ...personal(tv),
    row('week', 'פופולרי השבוע', 'week'),
    !tv && row('cinema', 'עכשיו בקולנוע', 'cinema'),
    have && row('n' + have, mineList.length ? 'חדש בשירותים שלך' : 'חדש בשירותי הצפייה', 'new', on(chosen), h('button', { onclick: () => { picking = have; drawHits(); scrollTo(0, 0); } }, 'השירותים שלי')),
    genreRow(type), ...mineList.map(inService), invite(a), !tv && row('soon', 'בקרוב בקולנוע', 'soon'),
    row('il', tv ? 'סדרות ישראליות' : 'סרטים ישראליים', 'israel'), invite(b), row('top', 'הכי מדורגים בכל הזמנים', 'top')];
}
const extras = new Map();
async function extraFor(s) {
  if (extras.has(s.id)) return extras.get(s.id);
  let ids = s;
  if (s.imdb === undefined) { // saved before these ids were kept
    ids = await api.load(s.id);
    if (shows.has(s.id)) save(L.refresh(shows.get(s.id), ids, Date.now()));
  }
  const x = await tmdb.show(ids);
  extras.set(s.id, x);
  if (x && shows.has(s.id) && shows.get(s.id).tmdb !== x.id) save({ ...shows.get(s.id), tmdb: x.id });
  return x;
}
async function loadExtra(s) {
  if (!tmdb.on || extras.has(s.id)) return;
  try { await extraFor(s); } catch { return; }
  if (view === 'show' && openId === s.id) refresh();
}

function showView() {
  const mine = shows.get(openId), s = mine || preview;
  const close = backButton();
  if (!s) return [close, h('p', { class: 'note' }, 'טוען…')];
  const x = extras.get(s.id), about = x?.about || s.about;
  const now = Date.now(), full = mine || { ...s, watched: {} }, p = L.progress(full, now);
  const seasons = [...new Set(s.eps.map(e => e.s))];
  openSeason ??= (p.next || p.upcoming || s.eps.at(-1))?.s ?? null;
  const eps = s.eps.filter(e => e.s === openSeason), aired = eps.filter(e => p.aired.has(e.id));
  const all = aired.length > 0 && aired.every(e => full.watched[e.id]);
  return [close, mine && h('button', { class: 'back heart' + (mine.fav ? ' on' : ''), 'aria-label': 'מועדפת', 'aria-pressed': String(!!mine.fav), onclick: () => edit(s.id, x => ({ fav: !x.fav })) }, icon('heart')), mine && removeButton(mine),
    h('section', { class: 'hero' }, backdrop(s), h('div', { class: 'over' }, h('h1', { dir: 'auto' }, s.name), x?.name && x.name !== s.name && h('p', { class: 'ep' }, x.name),
      h('p', { class: 'ep' }, [s.year, s.where].filter(Boolean).join(' · ')),
      mine ? [bar(p), h('small', {}, `${p.seen} מתוך ${p.total} פרקים`)] : h('div', { class: 'acts' }, h('button', { class: 'cta', onclick: e => add(s.id, e.currentTarget) }, icon('plus'), 'הוספה לרשימה')))),
    p.upcoming && h('p', { class: 'soon' }, icon('bell'), h('span', {}, h('b', {}, `פרק חדש ${until(p.upcoming.at)}`), h('small', {}, code(p.upcoming)))),
    mine && h('div', { class: 'rate' }, h('span', {}, mine.rate ? 'הדירוג שלי' : 'מה דעתך על הסדרה?'), stars(mine.rate || 0, 'דירוג הסדרה', n => edit(s.id, () => ({ rate: n })))),
    about && h('details', { class: 'about' }, h('summary', {}, 'על הסדרה'), h('p', { dir: 'auto' }, about)),
    x && watchOn(x.providers),
    seasons.length > 0 && h('div', { class: 'pills', role: 'group', 'aria-label': 'עונות' }, seasons.map(n => h('button', { 'aria-pressed': String(n === openSeason), onclick: () => { openSeason = n; openEp = null; render(); } }, `עונה ${n}`))),
    aired.length > 0 && h('div', { class: 'shead' }, h('small', {}, `${aired.filter(e => full.watched[e.id]).length} מתוך ${eps.length} נצפו`),
      mine && h('button', { class: 'all', onclick: () => setMarks(s.id, aired.filter(e => all || !full.watched[e.id]).map(e => e.id), !all) }, all ? 'ביטול סימון העונה' : 'סימון כל העונה')),
    h('ol', {}, eps.map(e => {
      const on = !!full.watched[e.id], ok = p.aired.has(e.id), mark = mine?.rates?.[e.id] || 0, wide = mine && ok && openEp === e.id;
      const line = [h('span', { class: 'still' }, e.i ? h('img', { src: e.i, alt: '', loading: 'lazy' }) : h('b', {}, String(e.n))),
        h('span', { class: 'txt' }, h('strong', {}, h('span', { class: 'n' }, String(e.n)), h('bdi', {}, e.t || `פרק ${e.n}`)), h('small', { class: ok ? null : 'when' }, ok ? (e.at ? date(e.at) : 'אין תאריך') : release(e.at)), mark > 0 && h('small', { class: 'mine', 'aria-label': `דירגת ${mark} מתוך 5` }, '★'.repeat(mark)))];
      return h('li', { class: on ? 'seen' : ok ? null : 'future' }, mine && ok ? h('button', { class: 'body', 'aria-expanded': String(wide), onclick: () => { openEp = wide ? null : e.id; render(); } }, line) : h('span', { class: 'body' }, line),
        mine && ok && h('button', { class: 'round tick' + (on ? ' on' : ''), 'aria-pressed': String(on), 'aria-label': `${code(e)} נצפה`, onclick: () => setMarks(s.id, [e.id], !on) }, icon('check')),
        wide && h('div', { class: 'more' }, h('small', {}, on ? `סומן ב-${date(full.watched[e.id])}` : 'מה דעתך על הפרק?'), stars(mark, `דירוג ${code(e)}`, n => rateEp(s.id, e.id, n))));
    })),
    x && rail('אולי יעניין אותך', x.more, openTv)];
}

function backup() {
  const text = JSON.stringify({ app: 'series-tracker', v: 1, shows: [...shows.values()], movies: [...movies.values()], friend: friends.me(), services: myServices(), photo: friends.photo() });
  const file = new File([text], `series-backup-${new Date().toLocaleDateString('sv')}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) return void navigator.share({ files: [file] }).catch(() => {});
  const a = h('a', { href: URL.createObjectURL(file), download: file.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('photo').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { friends.setPhoto(await shrink(f)); } catch { return toast('לא הצלחתי לפתוח את התמונה הזאת. אפשר לנסות אחרת'); }
  share(0); if (view === 'avatar') back(); else render(); toast('התמונה נשמרה');
});
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const { shows: list, movies: old, friend, services, photo } = L.readBackup(await f.text());
    for (const s of list) if (!save(L.mergeShow(shows.get(s.id), s))) return render();
    for (const m of old) if (!saveMovie(L.mergeMovie(movies.get(m.id), m))) return render();
    if (services && !myServices()) choose(services);
    if (photo && !friends.photo()) friends.setPhoto(photo);
    if (friend && !friends.me()) { friends.restore(friend); meet(); share(0); }
    render(); toast(old.length ? `שוחזרו ${list.length} סדרות ו-${old.length} סרטים` : `שוחזרו ${list.length} סדרות`);
  } catch { toast('הקובץ הזה אינו גיבוי של האפליקציה'); }
});

const VIEWS = { watch: watchView, shows: seriesView, movies: moviesView, calendar: calendarView, me: meView, search: searchView, show: showView, movie: movieView, browse: browseView, friends: friendsView, friend: friendView, join: joinView, avatar: avatarView };
const build = () => VIEWS[view]().flat(3).filter(Boolean);
const looks = n => (n.outerHTML ?? String(n)).replaceAll('"big in"', '"big"');
let drawn = []; // how each part of the screen looked when it was built
function render() {
  const made = build();
  drawn = made.map(looks);
  main.replaceChildren(...made);
  main.className = view;
  finish();
}
// For changes that nobody asked for just now (coming back to the app, news from the network):
// only the parts that really look different are replaced, so the screen doesn't jump.
function refresh() {
  if (picked || view === 'browse' || view === 'avatar') return;
  const made = build(), now = made.map(looks), old = [...main.childNodes];
  if (now.length !== drawn.length || old.length !== now.length) return render();
  const other = made.map((n, i) => i).filter(i => now[i] !== drawn[i]);
  if (!other.length) return;
  main.classList.remove('enter');
  for (const i of other) old[i].replaceWith(made[i]);
  drawn = now;
  finish();
}
function finish() {
  document.body.classList.toggle('editing', !!picked); document.body.classList.remove('boot');
  const pills = main.querySelector('.pills'), cur = pills?.querySelector('[aria-pressed=true]');
  if (cur) pills.scrollLeft = cur.offsetLeft - pills.clientWidth / 2 + cur.clientWidth / 2;
  for (const b of document.querySelectorAll('nav button')) b.toggleAttribute('aria-current', b.dataset.v === from);
  canSwipe(trail.length > 0);
  share();
}
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => { go(b.dataset.v); if (view === 'search') $('q').focus(); });

const TYPING = ['search', 'join', 'friends']; // screens with a text field, not redrawn while someone may be typing
let updating = false;
async function update() {
  if (updating || !navigator.onLine) return;
  updating = true;
  let changed = false;
  for (const { id } of [...shows.values()].filter(s => L.isStale(s, Date.now()))) {
    try {
      const fresh = await api.load(id);
      if (shows.has(id)) changed = save(L.refresh(shows.get(id), fresh, Date.now())) || changed;
    } catch { /* the saved copy still works; tried again next time */ }
    await new Promise(r => setTimeout(r, 600));
  }
  updating = false;
  if (changed && !TYPING.includes(view)) refresh();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (!TYPING.includes(view)) refresh(); update(); meet(); } else share(0); });
render(); update(); meet();
// While a page is dragged away, the one it was opened from shows beneath it as it was.
canSwipe = edgeBack(main, () => {
  const t = trail.at(-1);
  if (!t || dialog.open) return null;
  const old = h('main', { class: t.view, style: `top:${-t.y}px` }, t.nodes);
  return h('div', { class: 'under', 'aria-hidden': 'true', inert: true }, old);
}, () => { back(); main.classList.remove('enter'); });
canSwipe(trail.length > 0);
function follow(id) { if (shows.has(id)) openShow(id); else go('calendar'); }
const at = location.hash.match(/^#(?:show-(\d+)|calendar)$/);
if (at) { history.replaceState(null, '', './'); follow(Number(at[1])); }
// An invitation link. The address is cleaned, so that opening the app again doesn't ask again.
function invited() {
  const code = location.hash.match(/^#friend-([0-9A-Za-z-]{10,12})$/)?.[1];
  if (!code) return;
  history.replaceState(null, '', './'); joining = { code }; go('me'); enter('join');
}
invited(); addEventListener('hashchange', invited);
navigator.serviceWorker?.addEventListener('message', e => { if ('open' in (e.data || {})) follow(e.data.open); });
push.sync([...shows.values()]);
// A new version is looked for on opening and on each return to the app. It never redraws the screen under someone's
// hands: it takes over when the app is left or opened anew, or at once by the button.
let renewed = false;
const renew = () => { if (document.hidden) return location.reload(); renewed = true; toast('יש גרסה חדשה', 'רענון', () => location.reload()); };
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', renew, { once: true });
navigator.serviceWorker?.register('./sw.js').then(reg => {
  let checked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (renewed) location.reload(); return; }
    if (Date.now() - checked > 60000) { checked = Date.now(); reg.update().catch(() => {}); }
  });
}).catch(() => {});
