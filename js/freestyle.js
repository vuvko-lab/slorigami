// Freestyle: fold a square with no hole, then export the fold (a PDF with the level inside it, or JSON) and
// import one back as a level whose hole is the finished outline.
import * as F from './engine.js';
import * as X from './export.js';

export const SQ = [[0, 0], [2, 0], [2, 2], [0, 2]];
export const FREE = {
  name: 'Freestyle', chapter: 'Freestyle', free: true, paper: SQ, limit: Infinity, par: 0,
  hint: 'Fold anything you like: there is no hole and no fold limit. Export it as a PDF with step-by-step instructions, or import a fold to play it as a level.'
};

// Papers to choose from: a colour for each side and an optional pattern (all from the game's palette).
export const PAPERS = [
  { name: 'Teal and sage', front: '569082', back: 'c9dab8' },
  { name: 'Wine dots', front: '86c1a3', back: '732d72', pattern: { back: 'dots' } },
  { name: 'Cream waves', front: 'ffddcb', back: '53315a', pattern: { front: 'waves' } },
  { name: 'Rose stripes', front: 'cd7a87', back: 'ffddcb', pattern: { front: 'stripes' } },
  { name: 'Night and peach', front: '331541', back: 'f3b5a8', pattern: { front: 'dots' } }
];
const HUES = ['569082', 'c9dab8', '86c1a3', '732d72', 'ffddcb', '53315a', 'cd7a87', '331541', 'f3b5a8', 'b37fa1', 'a75b80', '2d535b'];
const KINDS = [null, 'dots', 'waves', 'stripes'];
// A random paper: two colours that differ clearly in lightness, and a pattern on one side or none.
export function shufflePaper(rand = Math.random) {
  const lum = h => [0, 2, 4].reduce((s, i) => s + parseInt(h.slice(i, i + 2), 16), 0);
  let a, b;
  do { a = HUES[Math.floor(rand() * HUES.length)]; b = HUES[Math.floor(rand() * HUES.length)]; } while (Math.abs(lum(a) - lum(b)) < 180);
  const k = KINDS[Math.floor(rand() * KINDS.length)], side = rand() < 0.5 ? 'front' : 'back';
  return { name: 'Shuffled', front: a, back: b, ...(k ? { pattern: { [side]: k } } : {}) };
}

// The steps the player made, as a reference solution on the paper at its own coordinates
// (fold points minus where the sheet started; turns in degrees; moves as shifts).
export function toSolution(rec, off) {
  const sh = p => [+(p[0] - off[0]).toFixed(9), +(p[1] - off[1]).toFixed(9)];
  return rec.map(({ op }) => op.kind === 'fold' ? ['fold', sh(op.from), sh(op.to)]
    : op.kind === 'rotate' ? ['turn', op.deg] : op.kind === 'turn' ? ['flip', op.dir || 'h'] : ['shift', op.d[0], op.d[1]]);
}

// Replay a solution from the flat sheet: the frames for the instructions and the finished state.
const CAP = { rotate: d => `Turn it ${Math.abs(d)}° ${d > 0 ? 'anticlockwise' : 'clockwise'}.` };
export function replay(paper, solution, name = 'My fold') {
  let st = F.makeSheet(paper); const steps = []; let folds = 0;
  for (const [k, a, b] of solution) {
    if (k === 'fold') {
      const pf = F.foldDrag(st, a, b);
      if (!pf || !pf.ok) throw new Error('A fold in this file does not work on the paper.');
      folds++; steps.push({ st, op: { kind: 'fold', from: a, to: b, moving: pf.moving }, say: folds === 1 ? 'Fold the circled point onto the arrow tip.' : 'Fold the circled point onto the arrow tip.' });
      st = pf.result;
    } else if (k === 'turn') { steps.push({ st, op: { kind: 'rotate', deg: a }, say: CAP.rotate(a) }); st = F.rotateState(st, a * Math.PI / 180); }
    else if (k === 'flip') { steps.push({ st, op: { kind: 'turn' }, say: 'Turn the model over.' }); st = F.flip(st, a); }
    else if (k === 'shift') st = F.translateState(st, a, b);
  }
  steps.push({ st, op: { kind: 'done' }, say: name });
  return { steps: X.frames(steps), final: st, folds };
}

// The level file. `format` lets the game recognise it inside a PDF or on its own.
export function levelData(name, paper, solution, print) {
  return { format: 'fold-to-fit-level', version: 1, name, paper, solution, print: print || null, folds: solution.filter(s => s[0] === 'fold').length };
}

// A playable level from a level file: the hole is the finished outline; fold limit is 10% over the folds used,
// at least one more than none.
export function makeLevel(data) {
  if (!data || data.format !== 'fold-to-fit-level' || !Array.isArray(data.paper) || !Array.isArray(data.solution)) throw new Error('This is not a Fold to fit level.');
  const r = replay(data.paper, data.solution, data.name);
  const outs = F.metrics(r.final, [data.paper]).outline;
  if (!outs || !outs.length) throw new Error('The folded shape has no outline.');
  const hole = outs.reduce((a, b) => (Math.abs(F.area(b)) > Math.abs(F.area(a)) ? b : a));
  const folds = r.folds;
  return {
    name: String(data.name || 'Imported fold').slice(0, 40), chapter: 'Your levels', custom: true,
    paper: data.paper, hole, solution: data.solution, print: data.print || null,
    limit: Math.max(1, Math.ceil(folds * 1.1)), par: folds,
    hint: `Someone folded this in freestyle, in ${folds} fold${folds === 1 ? '' : 's'}. Fold the square to fill the outline.`
  };
}

// ---- files ---------------------------------------------------------------------------------------------
const MARK = '%FOLD-TO-FIT-LEVEL ';
const b64 = s => btoa(unescape(encodeURIComponent(s)));
const unb64 = s => decodeURIComponent(escape(atob(s)));

// Read a level from a PDF made by the game (the level rides at its end, as a PDF comment) or a JSON file.
export async function readLevelFile(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let text = ''; for (let i = 0; i < buf.length; i += 0x8000) text += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  const k = text.lastIndexOf(MARK);
  if (k >= 0) return JSON.parse(unb64(text.slice(k + MARK.length).split(/\s/)[0]));
  return JSON.parse(new TextDecoder().decode(buf));
}
export const readLevelText = t => { const s = t.trim(); const k = s.indexOf(MARK); return JSON.parse(k >= 0 ? unb64(s.slice(k + MARK.length).split(/\s/)[0]) : s); };

// An SVG drawn onto a canvas, as a PNG data URL (for the PDF).
function rasterize(svg, w, h, scale = 2) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => { const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale; const x = c.getContext('2d'); x.scale(scale, scale); x.drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url); res(c.toDataURL('image/png')); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not draw the page.')); };
    img.src = url;
  });
}
let pdfLib = null;
function loadPdfLib() {
  if (pdfLib) return pdfLib;
  pdfLib = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
    s.onload = () => res(window.jspdf.jsPDF); s.onerror = () => { pdfLib = null; rej(new Error('Could not load the PDF maker.')); };
    document.head.appendChild(s);
  });
  return pdfLib;
}

// The PDF: page 1 the postcard, then the phone strip, four steps a page. The level is appended at the end.
export async function makePdf(data) {
  const jsPDF = await loadPdfLib(), r = replay(data.paper, data.solution, data.name);
  const m = { name: data.name, print: data.print || undefined, paper: data.paper, start: 'Start with a square.', steps: r.steps, final: r.final, folds: r.folds };
  if (!m.print) delete m.print;
  const doc = new jsPDF({ unit: 'pt', format: [540, 675] });
  doc.setProperties({ title: `${data.name}: Fold to fit`, subject: 'Origami folding instructions', creator: 'Fold to fit' });
  doc.addImage(await rasterize(X.postcard(m), 540, 675), 'PNG', 0, 0, 540, 675);
  const per = 5;
  for (let i = 0; i < m.steps.length; i += per) {
    const svg = X.strip(m, i, Math.min(m.steps.length, i + per), i === 0), h = +svg.match(/height="(\d+(?:\.\d+)?)"/)[1];
    doc.addPage([390, h]); doc.addImage(await rasterize(svg, 390, h), 'PNG', 0, 0, 390, h);
  }
  const pdf = new Uint8Array(doc.output('arraybuffer')), tail = new TextEncoder().encode('\n' + MARK + b64(JSON.stringify(data)) + '\n');
  const out = new Uint8Array(pdf.length + tail.length); out.set(pdf); out.set(tail, pdf.length);
  return out;
}
export const levelText = data => MARK + b64(JSON.stringify(data));
