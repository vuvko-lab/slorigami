// The tool panel: drag it by its grip and it latches to an edge.
// Modes: 'right' / 'left' (a vertical rail that keeps the height it was dropped at), 'bottom' (the full-width
// dock), 'mini-r' / 'mini-l' (a small puck in a top corner showing the current tool). Released anywhere else it
// springs to the nearest of these, so it never floats over the paper. The choice is kept per orientation.
// After each layout change onLayout gets the space the panel takes from each side of the stage.
const KEY = 'fold-dock', DEFAULT = { mode: 'right', ry: 0.62 };
const EDGE = 84, BOTTOM = 120, TOP = 140;     // drop zone sizes, px

export function initDock(stage, dock, { onLayout, onLatch }) {
  const grip = dock.querySelector('#grip'), zones = stage.querySelector('#zones');
  let saved = {}, cur = { ...DEFAULT }, drag = null, mode = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { /* storage may be blocked */ }
  const orient = () => (stage.clientWidth > stage.clientHeight ? 'land' : 'port');
  const load = () => { cur = { ...DEFAULT, ...(saved[orient()] || {}) }; };
  const store = () => { saved[orient()] = cur; try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ } };

  // A rail needs the stage to be tall enough. Too short (a phone in landscape): try the compact three-column
  // rail; still too short: show the bottom dock instead (the player's choice is kept for later).
  function fits(m) {
    delete dock.dataset.wide;
    if (m !== 'left' && m !== 'right') return true;
    dock.dataset.mode = m;
    if (dock.offsetHeight + 16 <= stage.clientHeight) return true;
    dock.dataset.wide = '';
    if (dock.offsetHeight + 16 <= stage.clientHeight) return true;
    delete dock.dataset.wide; return false;
  }
  function place(m, ry) {
    mode = fits(m) ? m : 'bottom';
    dock.dataset.mode = mode; dock.style.top = '';
    if (mode === 'left' || mode === 'right') {
      const free = stage.clientHeight - dock.offsetHeight - 16;
      dock.style.top = Math.round(8 + Math.max(0, Math.min(1, ry)) * free) + 'px';
    }
    report();
  }
  function report() {
    const s = stage.getBoundingClientRect(), d = dock.getBoundingClientRect();
    const ins = { t: 0, r: 0, b: 0, l: 0 };
    if (mode === 'bottom') ins.b = s.bottom - d.top;
    else if (mode === 'right') ins.r = s.right - d.left;
    else if (mode === 'left') ins.l = d.right - s.left;
    else ins.t = d.bottom - s.top;          // mini: keep the hint card below it
    for (const k in ins) stage.style.setProperty('--i' + k, Math.max(0, Math.round(ins[k])) + 'px');
    onLayout?.(ins, mode);
  }
  // Which zone a point (relative to the stage) falls in; elsewhere, the nearest edge.
  function zoneAt(x, y, W, H) {
    if (y > H - BOTTOM) return 'bottom';
    if (y < TOP && x < W * 0.3) return 'mini-l';
    if (y < TOP && x > W * 0.7) return 'mini-r';
    if (x < EDGE) return 'left';
    if (x > W - EDGE) return 'right';
    const d = { left: x, right: W - x, bottom: H - y };
    return Object.keys(d).reduce((a, b) => (d[b] < d[a] ? b : a));
  }
  // Slide from where the panel was to where it latched (FLIP), unless motion is reduced.
  function animateFrom(r0) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r1 = dock.getBoundingClientRect();
    dock.animate([{ transform: `translate(${r0.left - r1.left}px, ${r0.top - r1.top}px)` }, { transform: 'none' }],
      { duration: 260, easing: 'cubic-bezier(.3,1.4,.5,1)' });
  }

  grip.addEventListener('pointerdown', e => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId);
    const r = dock.getBoundingClientRect();
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false, zone: mode };
  });
  grip.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
    const s = stage.getBoundingClientRect();
    if (!drag.moved) { drag.moved = true; dock.classList.add('lifted'); zones.hidden = false; }
    const x = e.clientX - s.left, y = e.clientY - s.top, z = zoneAt(x, y, s.width, s.height);
    if (z !== drag.zone) { drag.zone = z; dock.dataset.mode = fits(z) ? z : 'bottom'; zones.dataset.on = z; }
    // the panel follows the finger, keeping the grip under it
    const g = grip.getBoundingClientRect(), d = dock.getBoundingClientRect();
    const gx = g.left - d.left + g.width / 2, gy = g.top - d.top + g.height / 2;
    dock.style.left = '0px'; dock.style.top = '0px'; dock.style.right = 'auto'; dock.style.bottom = 'auto';
    dock.style.transform = `translate(${x - gx}px, ${y - gy}px)`;
    drag.y = y; drag.H = s.height;
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.moved) { onLatch?.(null); return; }        // a tap on the grip: just say how it works
    const r0 = dock.getBoundingClientRect();
    dock.classList.remove('lifted'); zones.hidden = true;
    dock.style.left = dock.style.top = dock.style.right = dock.style.bottom = dock.style.transform = '';
    const ry = (d.y - 60) / Math.max(1, d.H - 120);
    cur = { mode: d.zone, ry: d.zone === 'left' || d.zone === 'right' ? ry : cur.ry };
    place(cur.mode, cur.ry); store(); animateFrom(r0);
    onLatch?.(mode);
  };
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  dock.querySelector('#dockOpen').addEventListener('click', () => {
    const r0 = dock.getBoundingClientRect();
    cur = { mode: mode === 'mini-l' ? 'left' : 'right', ry: 0.1 }; place(cur.mode, cur.ry); store(); animateFrom(r0);
  });

  load();
  return {
    layout() { load(); place(cur.mode, cur.ry); },
    reset() { saved = {}; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } load(); place(cur.mode, cur.ry); },
    get mode() { return mode; }
  };
}
