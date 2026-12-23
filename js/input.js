// Pointer input on an element, in CSS pixels relative to it.
// One pointer: down/move/up with how far it travelled, and whether it was a tap; two taps close together make a
// double tap. Two touches: the single gesture is cancelled and pinch reports the centre and how the spread changed.
export function pointer(el, h) {
  let id = null, d = null, lastTap = null;
  const touches = new Map(); let pinch = null;
  const pos = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const spread = () => { const [a, b] = [...touches.values()]; return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], r: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; };
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') touches.set(e.pointerId, pos(e));
    if (touches.size === 2 && h.pinch) {
      // a second finger: drop the one-finger gesture and start pinching
      if (id !== null) { const info = d; id = null; d = null; h.up?.(pos(e), info, true); }
      for (const k of touches.keys()) try { el.setPointerCapture(k); } catch (err) { /* ignore */ }
      pinch = spread(); e.preventDefault(); return;
    }
    if (pinch || id !== null || e.button > 0) return;
    id = e.pointerId; el.setPointerCapture(id);
    const p = pos(e);
    d = { p0: p, t0: performance.now(), type: e.pointerType, moved: 0 };
    h.down?.(p, d); e.preventDefault();
  });
  el.addEventListener('pointermove', e => {
    const p = pos(e);
    if (touches.has(e.pointerId)) touches.set(e.pointerId, p);
    if (pinch && touches.size === 2) { const now = spread(); h.pinch(now.c, now.r / pinch.r, [now.c[0] - pinch.c[0], now.c[1] - pinch.c[1]]); pinch = now; return; }
    if (e.pointerId !== id) { if (id === null && !pinch) h.hover?.(p, e.pointerType); return; }
    d.moved = Math.max(d.moved, Math.hypot(p[0] - d.p0[0], p[1] - d.p0[1]));
    h.move?.(p, d);
  });
  const end = (e, cancel) => {
    touches.delete(e.pointerId);
    if (pinch) { if (touches.size < 2) { pinch = null; h.pinchEnd?.(); } return; }
    if (e.pointerId !== id) return;
    id = null; const p = pos(e), info = d; d = null;
    info.tap = !cancel && info.moved < 10 && performance.now() - info.t0 < 600;
    if (info.tap && lastTap && performance.now() - lastTap.t < 320 && Math.hypot(p[0] - lastTap.p[0], p[1] - lastTap.p[1]) < 28) {
      lastTap = null; info.tap = false; h.up?.(p, info, true); h.double?.(p, info); return;
    }
    if (info.tap) lastTap = { t: performance.now(), p };
    h.up?.(p, info, cancel);
  };
  el.addEventListener('pointerup', e => end(e, false));
  el.addEventListener('pointercancel', e => end(e, true));
  el.addEventListener('pointerleave', () => { if (id === null) h.leave?.(); });
}
