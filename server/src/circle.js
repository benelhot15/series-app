// Friends. One Durable Object holds, for each person who chose to share: a name, a list, and who may see it.
// Only the two sides of an accepted invitation see each other. The secret stays on the phone; here is only its hash.
const DAY = 864e5, WEEKS = 14 * DAY, MAX_FRIENDS = 50, MAX_INVITES = 20, MAX_ITEMS = 1500, NEW_PER_DAY = 200;
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const hash = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const newCode = () => [...crypto.getRandomValues(new Uint8Array(10))].map(x => LETTERS[x % 32]).join('');
const text = (s, max) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : '';
const whole = (n, max) => Number.isInteger(n) && n >= 0 && n <= max ? n : 0;
const picture = s => typeof s === 'string' && s.length < 300 && /^https:\/\/(static\.tvmaze\.com|image\.tmdb\.org)\/[\w./-]+$/.test(s) ? s : null;

// A small square JPEG made on the phone, one of the app's drawings, or a character's picture from TVmaze.
const photo = s => typeof s === 'string' && (s.length < 60000 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(s) || /^avatars\/[a-z]{2,12}\.svg$/.test(s) || s.startsWith('https://static.tvmaze.com/') && picture(s)) ? s : null;

// Keeps only the known fields, so that nothing else reaches a friend's phone.
export function clean(list, now) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_ITEMS).filter(x => Number.isInteger(x?.id) && x.id > 0 && text(x.name, 120)).map(x => ({
    k: x.k === 'm' ? 'm' : 's', id: x.id, name: text(x.name, 120), img: picture(x.img), seen: whole(x.seen, 1e5), total: whole(x.total, 1e5),
    at: whole(x.at, now + DAY), s: whole(x.s, 1e5), n: whole(x.n, 1e5), rate: whole(x.rate, 5), fav: x.fav === true,
  }));
}

export const totals = s => s && typeof s === 'object' ? { min: whole(s.min, 1e8), eps: whole(s.eps, 1e7), movies: whole(s.movies, 1e6), recent: whole(s.recent, 1e6) } : null;

export class Circle {
  constructor(ctx) {
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, secret TEXT NOT NULL, name TEXT NOT NULL, list TEXT NOT NULL DEFAULT '[]', at INTEGER NOT NULL, made INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS pairs (a TEXT NOT NULL, b TEXT NOT NULL, PRIMARY KEY (a, b))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS invites (code TEXT PRIMARY KEY, person TEXT NOT NULL, made INTEGER NOT NULL)`);
    const has = this.all('PRAGMA table_info(people)').map(c => c.name);
    for (const c of ['photo', 'sums']) if (!has.includes(c)) this.sql.exec(`ALTER TABLE people ADD COLUMN ${c} TEXT`);
  }
  all(q, ...v) { return this.sql.exec(q, ...v).toArray(); }
  friends(id) {
    return this.all('SELECT p.id, p.name, p.photo, p.list, p.sums, p.at FROM pairs JOIN people p ON p.id = pairs.b WHERE pairs.a = ? ORDER BY p.at DESC', id).map(p => ({ ...p, list: JSON.parse(p.list), sums: JSON.parse(p.sums) }));
  }
  count(id) { return this.all('SELECT count(*) AS n FROM pairs WHERE a = ?', id)[0].n; }
  async fetch(req) {
    const [status, body] = await this.answer(new URL(req.url).pathname, await req.json());
    return Response.json(body, { status });
  }
  // Nothing is awaited after the person is known, so each request changes the tables as one step.
  async answer(path, b, now = Date.now()) {
    const no = (status, error) => [status, { error }];
    const code = text(b.code, 20).toUpperCase().replace(/[^0-9A-Z]/g, '');
    const invite = () => this.all('SELECT i.person, p.name, p.photo FROM invites i JOIN people p ON p.id = i.person WHERE i.code = ? AND i.made > ?', code, now - WEEKS)[0];
    if (path === '/f/peek') { const i = invite(); return i ? [200, { name: i.name, photo: i.photo }] : no(404, 'invite'); }
    const name = text(b.name, 30);
    if (path === '/f/create') {
      if (!name) return no(400, 'name');
      const id = random(12), secret = random(32), kept = await hash(secret);
      if (this.all('SELECT count(*) AS n FROM people WHERE made > ?', now - DAY)[0].n >= NEW_PER_DAY) return no(429, 'busy');
      this.all('INSERT INTO people (id, secret, name, at, made) VALUES (?, ?, ?, ?, ?)', id, kept, name, now, now);
      return [200, { id, secret, name }];
    }
    const given = await hash(text(b.secret, 100)), me = this.all('SELECT id, name FROM people WHERE id = ? AND secret = ?', text(b.id, 40), given)[0];
    if (!me) return no(401, 'who');
    if (path === '/f/me') {
      if (name) this.all('UPDATE people SET name = ? WHERE id = ?', name, me.id);
      if ('photo' in b) this.all('UPDATE people SET photo = ? WHERE id = ?', photo(b.photo), me.id);
      if (b.list) this.all('UPDATE people SET list = ?, at = ? WHERE id = ?', JSON.stringify(clean(b.list, now)), now, me.id);
      if ('sums' in b) this.all('UPDATE people SET sums = ? WHERE id = ?', JSON.stringify(totals(b.sums)), me.id);
      return [200, { ok: true }];
    }
    if (path === '/f/invite') {
      this.all('DELETE FROM invites WHERE made <= ?', now - WEEKS);
      if (this.all('SELECT count(*) AS n FROM invites WHERE person = ?', me.id)[0].n >= MAX_INVITES) this.all('DELETE FROM invites WHERE code = (SELECT code FROM invites WHERE person = ? ORDER BY made LIMIT 1)', me.id);
      const fresh = newCode();
      this.all('INSERT INTO invites (code, person, made) VALUES (?, ?, ?)', fresh, me.id, now);
      return [200, { code: fresh }];
    }
    if (path === '/f/accept') {
      const i = invite();
      if (!i) return no(404, 'invite');
      if (i.person === me.id) return no(400, 'self');
      if (this.count(me.id) >= MAX_FRIENDS || this.count(i.person) >= MAX_FRIENDS) return no(409, 'full');
      this.all('INSERT OR IGNORE INTO pairs (a, b) VALUES (?, ?), (?, ?)', me.id, i.person, i.person, me.id);
      this.all('DELETE FROM invites WHERE code = ?', code); // an invitation serves one friend
      return [200, { friends: this.friends(me.id), id: i.person }];
    }
    if (path === '/f/friends') return [200, { friends: this.friends(me.id), waiting: this.all('SELECT count(*) AS n FROM invites WHERE person = ? AND made > ?', me.id, now - WEEKS)[0].n }];
    if (path === '/f/remove') {
      const other = text(b.friend, 40);
      this.all('DELETE FROM pairs WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', me.id, other, other, me.id);
      return [200, { friends: this.friends(me.id) }];
    }
    if (path === '/f/leave') {
      this.all('DELETE FROM pairs WHERE a = ? OR b = ?', me.id, me.id);
      this.all('DELETE FROM invites WHERE person = ?', me.id);
      this.all('DELETE FROM people WHERE id = ?', me.id);
      return [200, { ok: true }];
    }
    return no(404, 'not found');
  }
}
