// One-pointer input on an element, in CSS pixels relative to it.
// Reports down/move/up with how far the pointer travelled, and whether it was a tap.
export function pointer(el, h) {
  let id = null, d = null;
  const pos = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  el.addEventListener('pointerdown', e => {
    if (id !== null || e.button > 0) return;
    id = e.pointerId; el.setPointerCapture(id);
    const p = pos(e);
    d = { p0: p, t0: performance.now(), type: e.pointerType, moved: 0 };
    h.down?.(p, d); e.preventDefault();
  });
  el.addEventListener('pointermove', e => {
    const p = pos(e);
    if (e.pointerId !== id) { if (id === null) h.hover?.(p, e.pointerType); return; }
    d.moved = Math.max(d.moved, Math.hypot(p[0] - d.p0[0], p[1] - d.p0[1]));
    h.move?.(p, d);
  });
  const end = (e, cancel) => {
    if (e.pointerId !== id) return;
    id = null; const p = pos(e), info = d; d = null;
    info.tap = !cancel && info.moved < 10 && performance.now() - info.t0 < 600;
    h.up?.(p, info, cancel);
  };
  el.addEventListener('pointerup', e => end(e, false));
  el.addEventListener('pointercancel', e => end(e, true));
  el.addEventListener('pointerleave', () => { if (id === null) h.leave?.(); });
}
