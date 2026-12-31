// One localStorage entry per show or movie, so that a mark rewrites only itself.
const PRE = 'show:';
export const all = () => Object.keys(localStorage).filter(k => k.startsWith(PRE)).flatMap(k => {
  try { return [JSON.parse(localStorage.getItem(k))]; } catch { return []; }
});
export const put = s => localStorage.setItem(PRE + s.id, JSON.stringify(s));
export const drop = id => localStorage.removeItem(PRE + id);

const MOVIE = 'movie:';
export const movies = () => Object.keys(localStorage).filter(k => k.startsWith(MOVIE)).flatMap(k => {
  try { return [JSON.parse(localStorage.getItem(k))]; } catch { return []; }
});
export const putMovie = m => localStorage.setItem(MOVIE + m.id, JSON.stringify(m));
export const dropMovie = id => localStorage.removeItem(MOVIE + id);
