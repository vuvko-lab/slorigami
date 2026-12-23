// Renders sample exports (diagram sheet, postcard, phone strip, crease pattern) for the tulip and the crane.
// Run: node tools/export-samples.mjs <out-dir>   → <name>-<variant>.svg
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
globalThis.ClipperLib = createRequire(import.meta.url)('clipper-lib');
const F = await import('../js/engine.js');
const X = await import('../js/export.js');
const C = await import('../js/crane.js');
const { FIGURES } = await import('../js/figures.js');
const out = process.argv[2] || 'exports'; mkdirSync(out, { recursive: true });
const FONT = 'Atkinson Hyperlegible, sans-serif';

// ---- sequences -------------------------------------------------------------------------------------------
function tulip() {
  const L = FIGURES.find(f => f.name === 'Tulip'), say = ['Fold in half, corner to corner.', 'Turn so the long edge is on top.', 'Fold the left corner up past the middle.', 'Fold the right corner up the same way.'];
  let st = F.makeSheet(L.paper), k = 0; const steps = [];
  for (const [kind, a, b] of L.solution) {
    if (kind === 'fold') { const pf = F.foldDrag(st, a, b); steps.push({ st, op: { kind: 'fold', from: a, to: b, moving: pf.moving }, say: say[k++] }); st = pf.result; }
    else if (kind === 'turn') { steps.push({ st, op: { kind: 'rotate', deg: a }, say: say[k++] }); st = F.rotateState(st, a * Math.PI / 180); }
  }
  steps.push({ st, op: { kind: 'done' }, say: 'Tulip' });
  return { name: 'Tulip', print: L.print, paper: L.paper, start: 'Start with a square, coloured side down.', steps: X.frames(steps), final: st, folds: L.par };
}
function crane() {
  let st = C.squareBase(); const steps = [];
  for (const stage of C.CRANE_STAGES) for (const mv of stage.moves) {
    if (mv.turn) { steps.push({ st, op: { kind: 'turn' }, say: mv.say }); st = F.flip(st, 'h'); continue; }
    const pl = C.placeMove(st, mv), pf = C.applyMove(st, mv, pl);
    steps.push({ st, op: { kind: 'fold', from: pl.from, to: pl.to, moving: pf.moving, tuck: !!mv.tuck }, say: mv.say }); st = pf.result;
  }
  steps.push({ st, op: { kind: 'done' }, say: 'Crane' });
  const folds = steps.filter(s => s.op.kind === 'fold').length;
  return { name: 'Crane', print: { front: '569082', back: 'c9dab8' }, paper: [[0, 0], [2, 0], [2, 2], [0, 2]], start: 'Start with a square base, open end at the bottom.', steps: X.frames(steps), final: st, folds };
}

// ---- variants --------------------------------------------------------------------------------------------
const svg = (w, h, body, bg = '#fffaf5') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}"><rect width="${w}" height="${h}" fill="${bg}"/>${body}</svg>`;
const legend = (x, y) => `<g transform="translate(${x} ${y})" font-size="13" fill="${X.LEGEND.INK}">
  <line x1="0" y1="0" x2="38" y2="0" stroke="${X.LEGEND.VALLEY}" stroke-width="2.2" stroke-dasharray="8 5"/><text x="46" y="4">Valley fold</text>
  <line x1="150" y1="0" x2="188" y2="0" stroke="${X.LEGEND.MOUNTAIN}" stroke-width="2.2" stroke-dasharray="9 4 2 4"/><text x="196" y="4">Reverse / mountain fold</text>
  <g transform="translate(400 0)" fill="none" stroke="${X.LEGEND.ARROW}" stroke-width="2.2" stroke-linecap="round"><path d="M-14 4a14 9 0 1 0 14 -12"/><path d="M-2 -13l3 5-6 1" fill="${X.LEGEND.ARROW}"/></g><text x="424" y="4">Turn over</text></g>`;

// A: a printed diagram sheet: numbered steps in a grid, symbols, captions, legend.
function sheet(m, cols) {
  const cw = 220, ch = 250, rows = Math.ceil(m.steps.length / cols), W = cols * cw + 40, H = 120 + rows * ch + 60, id = m.name.toLowerCase() + 'S';
  const fit = X.fitter(m.steps.map(s => s.st), cw, ch - 62, 22);
  let body = `<defs>${X.defs(id, m.print)}</defs>
    <text x="20" y="52" font-size="38" font-weight="700" fill="${X.LEGEND.INK}">${m.name}</text>
    <text x="22" y="80" font-size="15" fill="#53315a">${m.folds} folds · ${m.start}</text>
    <line x1="20" y1="98" x2="${W - 20}" y2="98" stroke="#d9c6c0"/>`;
  m.steps.forEach((fr, i) => {
    const x = 20 + (i % cols) * cw, y = 110 + Math.floor(i / cols) * ch;
    body += `<g transform="translate(${x} ${y})"><rect x="3" y="3" width="${cw - 6}" height="${ch - 6}" fill="#fff" stroke="#eadcd6"/>${X.cell(fr, fr.op.kind === 'done' ? '' : i + 1, cw, ch, fit(fr.st), id, m.print)}</g>`;
  });
  return svg(W, H, body + legend(30, H - 28));
}

// B: a postcard of the finished model on the wall, with a strip of small steps.
function postcard(m) {
  const W = 540, H = 675, id = m.name.toLowerCase() + 'P';
  const big = X.fitter([m.final], W - 120, 380, 10)(m.final);
  const thumbs = m.steps.filter(s => s.op.kind !== 'done'), tw = Math.min(64, (W - 60) / thumbs.length), fit = X.fitter(thumbs.map(s => s.st), tw, tw, 4);
  let body = `<defs>${X.defs(id, m.print)}<pattern id="foam" width="40" height="40" patternUnits="userSpaceOnUse"><circle cx="6" cy="8" r="1.3" fill="#ffddcb"/><circle cx="27" cy="18" r="1" fill="#cd7a87" opacity=".5"/><circle cx="15" cy="33" r="1.4" fill="#ffddcb"/></pattern></defs>
    <rect width="${W}" height="${H}" fill="#f3b5a8"/><rect width="${W}" height="${H}" fill="url(#foam)"/>
    <g transform="translate(60 70)"><g filter="drop-shadow(0 6px 6px rgba(83,49,90,.35))">${X.model(m.final, big, id, m.print, { line: 1.6 })}</g></g>
    <text x="${W / 2}" y="500" text-anchor="middle" font-size="44" font-weight="700" fill="#100b27">${m.name}</text>
    <text x="${W / 2}" y="530" text-anchor="middle" font-size="16" fill="#53315a">Folded in ${m.folds} folds · Fold to fit</text>`;
  thumbs.forEach((fr, i) => { const x = 30 + i * tw + (W - 60 - thumbs.length * tw) / 2; body += `<g transform="translate(${x} 570)">${X.model(fr.st, fit(fr.st), id, m.print, { line: .8 })}</g>`; });
  return svg(W, H, body);
}

// C: a phone strip: one step per row, picture left, number and caption right.
function strip(m) {
  const W = 390, rh = 150, H = 96 + m.steps.length * rh, id = m.name.toLowerCase() + 'R';
  const fit = X.fitter(m.steps.map(s => s.st), 170, rh - 10, 12);
  let body = `<defs>${X.defs(id, m.print)}</defs><text x="20" y="46" font-size="30" font-weight="700" fill="#100b27">${m.name}</text><text x="20" y="72" font-size="14" fill="#53315a">${m.start}</text>`;
  m.steps.forEach((fr, i) => {
    const y = 90 + i * rh;
    body += `<g transform="translate(10 ${y})"><rect x="0" y="0" width="${W - 20}" height="${rh - 8}" fill="#fff" stroke="#eadcd6"/>` +
      X.picture(fr, fit(fr.st), 170, rh - 10, id, m.print) +
      `<text x="186" y="40" font-size="22" font-weight="700" fill="#732d72">${fr.op.kind === 'done' ? '✓' : i + 1}</text>` +
      X.wrap(fr.say, 22).slice(0, 5).map((l, k) => `<text x="186" y="${64 + k * 18}" font-size="14.5" fill="#100b27">${l.replace(/&/g, '&amp;')}</text>`).join('') + '</g>';
  });
  return svg(W, H, body);
}

// D: crease pattern beside the finished model.
function cp(m) {
  const W = 900, H = 470, id = m.name.toLowerCase() + 'C', fin = X.fitter([m.final], 400, 330, 10)(m.final);
  const body = `<defs>${X.defs(id, m.print)}</defs>
    <text x="30" y="50" font-size="32" font-weight="700" fill="#100b27">${m.name}: crease pattern</text>
    <g transform="translate(30 80)">${X.creasePattern(m.final, m.paper, 340, id)}</g>
    <path d="M400 250h60M450 240l12 10-12 10" stroke="#b37fa1" stroke-width="3" fill="none"/>
    <g transform="translate(470 80)">${X.model(m.final, fin, id, m.print, { line: 1.4 })}</g>
    ${legend(30, H - 26).replace(/<g transform="translate\(400 0\)".*?<\/text><\/g>$/s, '</g>')}`;
  return svg(W, H, body);
}

for (const m of [tulip(), crane()]) {
  const n = m.name.toLowerCase();
  writeFileSync(`${out}/${n}-sheet.svg`, sheet(m, m.steps.length > 6 ? 4 : 3));
  writeFileSync(`${out}/${n}-postcard.svg`, X.postcard(m));
  writeFileSync(`${out}/${n}-strip.svg`, X.strip(m));
  writeFileSync(`${out}/${n}-cp.svg`, cp(m));
  console.log(m.name, m.steps.length, 'frames,', m.folds, 'folds');
}
