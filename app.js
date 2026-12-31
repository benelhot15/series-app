import * as L from './logic.js';
import * as api from './api.js';
import * as store from './store.js';
import * as push from './push.js';

const $ = id => document.getElementById(id);
const main = $('main');
let shows = new Map(store.all().map(s => [s.id, s]));
let view = 'watch', from = 'watch', openId = null, preview = null, openSeason = null;
let query = '', results = null, searching = false, searchError = false, token = 0, timer;

// Text always goes in as text, never as markup.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}
const ICONS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', back: '<path d="M9 5l7 7-7 7"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', bell: '<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 21h4"/>',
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
  ? h('img', { class: cls, src: s.img, alt: '', loading: 'lazy' })
  : h('div', { class: cls + ' blank', style: hue(s), 'aria-hidden': 'true' }, h('span', { dir: 'auto' }, s.name));
// The small picture shows at once; the full-size one fades in over it.
function backdrop(s) {
  if (!s.img) return h('div', { class: 'art blank', style: hue(s), 'aria-hidden': 'true' });
  const big = h('img', { src: s.img.replace('medium_portrait', 'original_untouched'), alt: '', class: 'big' });
  const ready = () => big.classList.add('in');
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
function remove(s) {
  store.drop(s.id); shows.delete(s.id); push.sync([...shows.values()]); go('shows');
  toast(`${s.name} הוסרה מהרשימה`, 'ביטול', () => { save(s); render(); });
}
function go(v, id = null) {
  if (v === 'show' && view !== 'show') from = view;
  view = v; openId = id; openSeason = null; $('toast').hidden = true;
  render(); scrollTo(0, 0);
  main.classList.add('enter');
}
async function openShow(id) {
  const known = shows.has(id);
  preview = known ? null : results?.find(r => r.id === id) || null;
  go('show', id);
  if (known) return;
  try {
    const s = await api.load(id);
    if (openId === id && view === 'show') { preview = s; render(); }
  } catch { if (openId === id) toast('לא הצלחתי לטעון את הפרקים'); }
}

const empty = (title, text, label, act) => h('div', { class: 'empty' }, h('div', { class: 'fan', 'aria-hidden': 'true' }, h('i'), h('i'), h('i', {}, icon('check'))),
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
    denied: () => box('ההתראות חסומות', 'אפשר לאשר אותן בהגדרות המכשיר, תחת התראות, "הפרק הבא".'),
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
function showsView() {
  const out = [h('h1', { class: 'page' }, 'הסדרות שלי')];
  if (!shows.size) out.push(empty('הרשימה ריקה', 'כל סדרה שתתווסף תופיע כאן.', 'חיפוש סדרה', () => go('search')));
  const list = [...shows.values()].sort((a, b) => a.name.localeCompare(b.name));
  out.push(h('div', { class: 'wall' }, list.map(s => {
    const p = L.progress(s, Date.now());
    return tile(s, `${p.seen} מתוך ${p.total}`, p.total && !p.left ? h('em', { class: 'full', 'aria-label': 'הושלמה' }, icon('check')) : bar(p));
  })));
  out.push(h('section', { class: 'backup' }, h('h2', {}, 'גיבוי'),
    h('p', {}, 'הרשימה נשמרת רק במכשיר הזה. כדאי לשמור עותק מדי פעם.'),
    h('div', { class: 'acts' }, h('button', { class: 'glass', onclick: backup, disabled: !shows.size }, 'שמירת גיבוי'),
      h('button', { class: 'glass', onclick: () => $('file').click() }, 'שחזור מגיבוי')),
    h('small', {}, 'המידע והתמונות מאת ', h('a', { href: 'https://www.tvmaze.com' }, 'TVmaze'), ', ברישיון CC BY-SA. חיפוש בעברית נעזר בוויקיפדיה. גרסה 4.')));
  return out;
}
const hits = () => {
  if (searching) return h('p', { class: 'note' }, 'מחפש…');
  if (searchError) return h('p', { class: 'note' }, 'החיפוש נכשל. כדאי לבדוק את החיבור ולנסות שוב.');
  if (!results) return h('p', { class: 'note' }, 'אפשר לחפש בעברית או באנגלית.');
  if (!results.length && results.failed) return h('p', { class: 'note' }, 'התרגום מעברית לא זמין כרגע. אפשר לחפש את השם באנגלית.');
  if (!results.length) return h('p', { class: 'note' }, 'לא נמצאה סדרה בשם הזה. כדאי לנסות את השם המקורי באנגלית.');
  return h('div', { class: 'rows' }, results.map(s => h('article', { class: 'row' },
    h('button', { class: 'body', onclick: () => openShow(s.id) }, poster(s),
      h('span', { class: 'txt' }, h('strong', { dir: 'auto' }, s.name), h('small', {}, [s.year, s.where].filter(Boolean).join(' · ')))),
    shows.has(s.id) ? h('span', { class: 'round on in', role: 'img', 'aria-label': 'כבר ברשימה' }, icon('check'))
      : h('button', { class: 'round add', 'aria-label': `הוספת ${s.name}`, onclick: e => add(s.id, e.currentTarget) }, icon('plus')))));
};
const drawHits = () => $('hits')?.replaceChildren(hits());
function onType(e) {
  query = e.target.value; clearTimeout(timer); const mine = ++token, q = query.trim();
  searchError = false;
  if (q.length < 2) { results = null; searching = false; return drawHits(); }
  timer = setTimeout(async () => {
    searching = true; drawHits();
    let r = null, bad = false;
    try { r = await api.search(q); } catch { bad = true; }
    if (mine !== token) return;
    searching = false; searchError = bad; results = r; drawHits();
  }, L.isHebrew(q) ? 600 : 350);
}
const searchView = () => [h('h1', { class: 'page' }, 'חיפוש'),
  h('label', { class: 'field' }, icon('search'), h('input', { id: 'q', type: 'search', dir: 'auto', placeholder: 'שם הסדרה', 'aria-label': 'חיפוש סדרה', value: query, autocomplete: 'off', oninput: onType })),
  h('div', { id: 'hits', 'aria-live': 'polite' }, hits())];

function showView() {
  const mine = shows.get(openId), s = mine || preview;
  const back = h('button', { class: 'back', 'aria-label': 'חזרה', onclick: () => go(from) }, icon('back'));
  if (!s) return [back, h('p', { class: 'note' }, 'טוען…')];
  const now = Date.now(), full = mine || { ...s, watched: {} }, p = L.progress(full, now);
  const seasons = [...new Set(s.eps.map(e => e.s))];
  openSeason ??= (p.next || p.upcoming || s.eps.at(-1))?.s ?? null;
  const eps = s.eps.filter(e => e.s === openSeason), aired = eps.filter(e => p.aired.has(e.id));
  const all = aired.length > 0 && aired.every(e => full.watched[e.id]);
  return [back, h('section', { class: 'hero' }, backdrop(s), h('div', { class: 'over' }, h('h1', { dir: 'auto' }, s.name),
      h('p', { class: 'ep' }, [s.year, s.where].filter(Boolean).join(' · ')),
      mine ? [bar(p), h('small', {}, `${p.seen} מתוך ${p.total} פרקים`)] : h('div', { class: 'acts' }, h('button', { class: 'cta', onclick: e => add(s.id, e.currentTarget) }, icon('plus'), 'הוספה לרשימה')))),
    p.upcoming && h('p', { class: 'soon' }, icon('bell'), h('span', {}, h('b', {}, `פרק חדש ${until(p.upcoming.at)}`), h('small', {}, code(p.upcoming)))),
    s.about && h('details', { class: 'about' }, h('summary', {}, 'על הסדרה'), h('p', { dir: 'auto' }, s.about)),
    seasons.length > 0 && h('div', { class: 'pills', role: 'group', 'aria-label': 'עונות' }, seasons.map(n => h('button', { 'aria-pressed': String(n === openSeason), onclick: () => { openSeason = n; render(); } }, `עונה ${n}`))),
    aired.length > 0 && h('div', { class: 'shead' }, h('small', {}, `${aired.filter(e => full.watched[e.id]).length} מתוך ${eps.length} נצפו`),
      mine && h('button', { class: 'all', onclick: () => setMarks(s.id, aired.filter(e => all || !full.watched[e.id]).map(e => e.id), !all) }, all ? 'ביטול סימון העונה' : 'סימון כל העונה')),
    h('ol', {}, eps.map(e => {
      const on = !!full.watched[e.id], ok = p.aired.has(e.id);
      return h('li', { class: on ? 'seen' : ok ? null : 'future' }, h('span', { class: 'still' }, e.i ? h('img', { src: e.i, alt: '', loading: 'lazy' }) : h('b', {}, String(e.n))),
        h('span', { class: 'txt' }, h('strong', {}, h('span', { class: 'n' }, String(e.n)), h('bdi', {}, e.t || `פרק ${e.n}`)), h('small', { class: ok ? null : 'when' }, ok ? (e.at ? date(e.at) : 'אין תאריך') : release(e.at))),
        mine && ok && h('button', { class: 'round tick' + (on ? ' on' : ''), 'aria-pressed': String(on), 'aria-label': `${code(e)} נצפה`, onclick: () => setMarks(s.id, [e.id], !on) }, icon('check')));
    })),
    mine && h('button', { class: 'remove', onclick: () => remove(mine) }, 'הסרה מהרשימה')];
}

function backup() {
  const text = JSON.stringify({ app: 'series-tracker', v: 1, shows: [...shows.values()] });
  const file = new File([text], `series-backup-${new Date().toLocaleDateString('sv')}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) return void navigator.share({ files: [file] }).catch(() => {});
  const a = h('a', { href: URL.createObjectURL(file), download: file.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const list = L.readBackup(await f.text());
    for (const s of list) if (!save(L.mergeShow(shows.get(s.id), s))) return render();
    render(); toast(`שוחזרו ${list.length} סדרות`);
  } catch { toast('הקובץ הזה אינו גיבוי של האפליקציה'); }
});

function render() {
  const made = { watch: watchView, shows: showsView, calendar: calendarView, search: searchView, show: showView }[view]();
  main.replaceChildren(...made.flat().filter(Boolean));
  main.className = view;
  const pills = main.querySelector('.pills'), cur = pills?.querySelector('[aria-pressed=true]');
  if (cur) pills.scrollLeft = cur.offsetLeft - pills.clientWidth / 2 + cur.clientWidth / 2;
  for (const b of document.querySelectorAll('nav button')) b.toggleAttribute('aria-current', b.dataset.v === (view === 'show' ? from : view));
}
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => { go(b.dataset.v); if (view === 'search') $('q').focus(); });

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
  if (changed && view !== 'search') render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (view !== 'search') render(); update(); } });
render(); update();
function follow(id) { if (shows.has(id)) openShow(id); else go('calendar'); }
const at = location.hash.match(/^#(?:show-(\d+)|calendar)$/);
if (at) { history.replaceState(null, '', './'); follow(Number(at[1])); }
navigator.serviceWorker?.addEventListener('message', e => { if ('open' in (e.data || {})) follow(e.data.open); });
push.sync([...shows.values()]);
// A new version takes over by itself, except on the very first visit.
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
navigator.serviceWorker?.register('./sw.js').catch(() => {});
