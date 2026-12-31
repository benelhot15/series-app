// Streaming services one can join in Israel that TMDB has data on: its id, name, and where to join.
export const SERVICES = [
  [8, 'Netflix', 'https://www.netflix.com/il/'], [337, 'Disney Plus', 'https://www.disneyplus.com/'], [1899, 'HBO Max', 'https://www.hbomax.com/'],
  [350, 'Apple TV', 'https://tv.apple.com/'], [119, 'Prime Video', 'https://www.primevideo.com/'], [283, 'Crunchyroll', 'https://www.crunchyroll.com/'], [11, 'MUBI', 'https://mubi.com/'],
].map(([id, name, url]) => ({ id, name, url }));
// null: not asked yet. An empty list: skipped, or none.
export function mine() { try { const v = JSON.parse(localStorage.getItem('services')); return Array.isArray(v) ? v : null; } catch { return null; } }
export const choose = ids => localStorage.setItem('services', JSON.stringify(ids));
export const GENRES = {
  tv: [[9648, 'מתח ומסתורין'], [80, 'פשע'], [35, 'קומדיה'], [10765, 'מד״ב ופנטזיה'], [18, 'דרמה'], [10759, 'אקשן'], [16, 'אנימציה'], [99, 'דוקו']],
  movie: [[53, 'מתח'], [35, 'קומדיה'], [878, 'מדע בדיוני'], [28, 'אקשן'], [80, 'פשע'], [27, 'אימה'], [10749, 'רומנטיקה'], [18, 'דרמה'], [16, 'אנימציה'], [99, 'דוקו']],
};
