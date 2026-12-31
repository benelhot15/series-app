// Back by dragging from the right edge to the left, as iPhones do in Hebrew.
// Returns a function that turns it on and off.
// page: the element that moves. under(): a node showing what lies beneath, or null when there is nowhere to go back to.
const EDGE = 32, still = matchMedia('(prefers-reduced-motion: reduce)');
export function edgeBack(page, under, back) {
  let start = null, below = null, dx = 0, last = null, speed = 0, settling = false;
  const place = (x, ms = 0) => { page.style.transition = ms ? `transform ${ms}ms ease-out` : 'none'; page.style.transform = x ? `translateX(${-x}px)` : 'none'; };
  const clear = () => { page.style.transition = page.style.transform = ''; document.body.classList.remove('swiping'); below?.remove(); below = null; settling = false; };
  const settle = (x, then) => {
    const ms = still.matches ? 0 : 200;
    settling = true; place(x, ms);
    setTimeout(() => { then?.(); clear(); }, ms);
  };
  document.addEventListener('touchstart', e => {
    start = null;
    if (settling || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (innerWidth - t.clientX <= EDGE) { start = { x: t.clientX, y: t.clientY }; last = { x: t.clientX, at: e.timeStamp }; dx = speed = 0; }
  }, { passive: true });
  const move = e => {
    if (!start) return;
    const t = e.touches[0], x = start.x - t.clientX, y = Math.abs(t.clientY - start.y);
    if (!below) {
      if (Math.max(Math.abs(x), y) < 8) return;
      const node = x > y ? under() : null;
      if (!node) { start = null; return; } // a scroll, or nothing to go back to
      below = node; document.body.append(node); document.body.classList.add('swiping');
    }
    if (e.cancelable) e.preventDefault();
    if (e.timeStamp > last.at) speed = (last.x - t.clientX) / (e.timeStamp - last.at);
    last = { x: t.clientX, at: e.timeStamp };
    dx = Math.max(0, x); place(dx);
  };
  const end = cancelled => {
    if (start && below) {
      if (!cancelled && (dx > innerWidth * 0.35 || (speed > 0.4 && dx > 30))) settle(innerWidth, back); else settle(0);
    }
    start = null;
  };
  document.addEventListener('touchend', () => end(false));
  document.addEventListener('touchcancel', () => end(true));
  // A listener that may block scrolling makes the phone wait for it on every scroll, so it is there only where one can go back.
  let on = false;
  return want => { if (on !== want) { on = want; document[on ? 'addEventListener' : 'removeEventListener']('touchmove', move, { passive: false }); } };
}
