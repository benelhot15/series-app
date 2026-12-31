// One localStorage entry per show, so that a mark rewrites only its own show.
const PRE = 'show:';
export const all = () => Object.keys(localStorage).filter(k => k.startsWith(PRE)).flatMap(k => {
  try { return [JSON.parse(localStorage.getItem(k))]; } catch { return []; }
});
export const put = s => localStorage.setItem(PRE + s.id, JSON.stringify(s));
export const drop = id => localStorage.removeItem(PRE + id);
