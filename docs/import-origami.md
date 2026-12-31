# Translate an origami instruction into Slorigami

A prompt for an AI agent. Give the agent this file together with an instruction (PDF, pictures or a web page).
It returns a code that Slorigami opens as a level and puts on the shelf.

---

You are given an origami instruction. Rewrite it as Slorigami fold steps, check every step with the game's own folding engine, and return the code. Work through the sections in order.

## 1. Get the engine

You need Node 20 or newer and the game's source:

```sh
git clone --depth 1 https://github.com/vuvko-lab/slorigami
```

Only read from it. Don't copy a recipe from `models.js`: translate the instruction you were given, even if the game already has a similar model. Save the checker from section 6 as `check.mjs` in the folder that holds `slorigami`.

If you can't run code, still write the steps, but say clearly that they are **unchecked**.

## 2. Read the whole instruction first

- **PDF:** turn the pages into images and look at them (`pdftoppm -r 150 -png file.pdf page`). Measure points in pixels when the text gives no size.
- **Web page:** read the full text and the pictures. A tool that summarises pages drops details such as "front layer only".
- **A PDF saved from Slorigami** usually holds the code already. If the file contains the text `SHAPE-UP-FOLD`, it opens in the game as it is, and there is nothing to translate.

List its steps in plain words before you write any numbers. For each step write: which point or edge moves, where it lands, how many layers move, and whether the paper goes to the front, to the back or inside. Look at the **next** picture too: it shows the result of the step.

Then sort the steps:

| In the instruction | In Slorigami |
| --- | --- |
| Fold and unfold, only to mark a crease | Skip it. Use the crease as a line when you work out later points |
| Fold, unfold, and fold the same again later | Skip the first time. Write it where it is folded for good |
| Rotate the paper | Skip it. The paper keeps its coordinates, so turn the later pictures back in your head |
| Turn over | `{ flip: true }` |
| Valley fold | `{ from, to }` |
| Mountain fold, fold behind | `{ from, to, mountain: true }` |
| Inside reverse fold | `{ from, to, place: 'inside' }` |
| Outside reverse fold | `{ from, to, place: 'outside' }` |
| Squash fold | `{ op: 'squash', from }`, with `to` if two flaps meet there |
| Petal fold | `{ op: 'petal', from }` |
| Unfold a flap | An ordinary fold that takes the point back |
| Repeat on the other side, or behind | Write those steps out: flip, fold, flip back |
| Shape it, spread the wings, make it stand | Skip it. The player does this by hand in the game |
| Sink, rabbit ear, twist, cutting, gluing, inflating, several sheets | Not supported. See section 5 |

## 3. Coordinates

`x` grows to the right, `y` grows up. The plain side starts facing you and the coloured side is underneath. If the instruction starts with the coloured side up, begin with `{ flip: true }`. The first fold always shows the side that was underneath: start with the plain side up and the flap is coloured.

| `sheet` | Corners of the flat sheet |
| --- | --- |
| `square` (default) | A **diamond**: top `[0, 1]`, right `[1, 0]`, bottom `[0, -1]`, left `[-1, 0]`. The centre is `[0, 0]` |
| `a4` | A portrait rectangle, corners `[±0.5946, ±0.8409]` |
| `strip`, `tri`, `hex`, `oct` | Print them with `SHEETS` from `models.js` |

**A square drawn with flat sides** has to be turned by 45°. Use one rule for every point. With `k = 0.5` and the drawn square running from −1 to 1 on both axes, drawn `(u, v)` becomes `[k * (u - v), k * (u + v)]`. So the drawn top right corner is `[0, 1]`, top left is `[-1, 0]`, bottom left is `[0, -1]` and bottom right is `[1, 0]`. To read the checker's corners as drawn ones, go back with `u = x + y`, `v = y - x` (for `k = 0.5`). The finished model comes out turned by 45°, which is fine: the player can turn it. Write `say` for the instruction's own view.

**After a flip** the whole picture is mirrored: a point at `[x, y]` is now at `[-x, y]`. All later steps use the mirrored coordinates.

## 4. Write the steps

`from` is the point you hold and `to` is where that same point lands. The crease is the line halfway between them, at a right angle to the move. The side with `from` moves.

- **Corner to corner, corner to edge:** use the two points as they are.
- **Edge to a line** ("bring the left edge to the centre line"): the crease goes through the point where the edge and the line meet. Take a corner on the edge and use `over(corner, a, b)`, which gives its mirror image in the line through `a` and `b`. Pick `a` and `b` on the crease, which halves the angle.
- **Crease through two known points `a` and `b`:** hold any corner `p` on the moving side and write `{ from: p, to: over(p, a, b) }`.
- **A place judged by eye** ("about a third of the way"): measure it on the picture and use a simple fraction.
- **Exact numbers matter.** Write `Math.SQRT2 - 1`, not `0.41`. Points that should meet must meet exactly.

**Layers.** With no `layers`, everything under `from` moves. `layers: 1` moves the top one, `layers: 2` the top two (for a mountain fold, count from the back). "One flap", "the top layer" and "the front layer" mean `layers: 1`. "All layers", and "both layers" where the paper is only two thick, mean no `layers`. Paper joined to the flap, or lying on top of it, moves too. If two flaps have their tips at the same `from`, add `at: [x, y]`, a point inside the flap you mean.

**Reverse folds** need a flap of two layers with a folded edge between them. `from` is the tip of the flap and `to` is where the tip ends up.

**Squash and petal** find the creases themselves, so they take only `from`. `layers` and `at` do nothing here.

- **Squash:** hold a corner of the flap that opens. If two flaps meet at that corner, the engine picks one of them and still prints `ok`, so compare the corners with the picture. To choose, add `to`: the place where the held corner ends up, roughly is enough.
- **Petal:** hold the open corner of the top layer.
- **One step drawn as two pictures** ("crease along each line and unfold", then "open and squash" or "petal") is one step here.
- Take the next `from` from the corners the checker prints. After a petal the new tip is rarely at a round number.

If the checker says there is nothing to open, try another corner of the same flap.

**What each step says:** add `say`, a short line of your own in English, such as `say: 'Left corner to the top'`. Don't copy sentences from the source.

Save the model as `model.mjs`. This one is a cat's face:

```js
export default ({ over }) => ({
  name: 'Cat',            // up to 40 characters
  paper: 'red',           // red, teal, plum, ink, dots, stars, waves, sakura, koi, ginkgo ...
  steps: [
    { from: [0, 1], to: [0, -1], say: 'Top corner to the bottom' },
    { from: [0, -1], to: [0, -0.6], say: 'Chin up a little' },
    { flip: true },
    { from: [1, 0], to: over([1, 0], [0.5, 0], [0.55, -0.45]), say: 'Right ear up' },
    { from: [-1, 0], to: over([-1, 0], [-0.5, 0], [-0.55, -0.45]), say: 'Left ear up' },
  ],
});
```

## 5. Check, look, fix

```sh
node check.mjs model.mjs                  # the model can be in another folder: node check.mjs cat/model.mjs
```

For every step it prints `ok`, `SAME` (the paper allows it but nothing changed, so the step is probably wrong) or `FAIL` with the reason. Under it are the corners after the step: `[0,-1]x3` means three layers at that point.

It also writes `steps.svg` next to the model. Each picture shows the paper **before** its step, with the move drawn on it, and the last one is the finished model. The blue line is the crease: dashed for a fold to the front, dash-dot for a fold behind or a reverse fold. The coloured side is always drawn red.

1. **Fix the first step that fails** before you look at later ones. The usual causes are the wrong layer count, a missed flip, or `from` and `to` swapped.
2. **Compare every picture with the instruction.** "The paper allows it" doesn't mean "it is the right fold". Turn `steps.svg` into a PNG and look at it, if you can view images (`rsvg-convert steps.svg -o steps.png`). Otherwise compare the printed corners with the shape you expect. Check the outline, which side is up and which flap is on top.
3. **If a step isn't supported,** look for ordinary folds with the same flat result. If there are none, stop at the last step that is right and say so. Never invent steps to reach the final shape.

## 6. The checker

```js
// check.mjs: node check.mjs model.mjs [path to slorigami, if it isn't next to this file]
import { writeFileSync, rmSync } from 'node:fs'; import { resolve, dirname } from 'node:path'; import { pathToFileURL } from 'node:url';
const at = p => pathToFileURL(resolve(p)).href, repo = process.argv[3] ?? resolve(import.meta.dirname, 'slorigami'), out = dirname(resolve(process.argv[2]));
rmSync(`${out}/slorigami-code.txt`, { force: true });   // no stale code after a failed run
const P = await import(at(`${repo}/paper.js`)), S = await import(at(`${repo}/share.js`));
const over = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], t = 2 * ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2); return [2 * a[0] - p[0] + t * d[0], 2 * a[1] - p[1] + t * d[1]]; };
const make = (await import(at(process.argv[2]))).default, M = typeof make === 'function' ? make({ over }) : make;
const n3 = v => +v.toFixed(3) + 0, pt = p => `[${p.map(n3)}]`, laid = st => st.facets.map(f => ({ q: f.poly.map(p => P.ap(f.m, p)), layer: f.layer, plain: f.m[0] * f.m[3] - f.m[1] * f.m[2] > 0 }));
const inside = (q, p) => { const s = q.map((a, i) => { const b = q[(i + 1) % q.length]; return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); }); return s.every(v => v > -1e-6) || s.every(v => v < 1e-6); };
const WHY = { thick: 'too many layers for so small a flap', tear: 'the paper would tear', pierce: 'the crease would cut through a layer', cross: 'two creases would pass through each other', twist: 'layers would pass through each other' };
let st = P.sheet(S.piecesOf({ sheet: M.sheet })), bad = 0; const shots = [], done = [];
const corners = st => { const L = laid(st), all = [...new Map(L.flatMap(f => f.q).map(p => [pt(p), p])).values()].sort((a, b) => b[1] - a[1] || a[0] - b[0]); return all.map(p => `${pt(p)}x${L.filter(f => inside(f.q, p)).length}`).join('  '); };
console.log('start', corners(st));
for (const [i, s] of M.steps.entries()) {
  const name = `${i + 1}. ${s.flip ? 'Turn over' : s.say ?? s.op ?? 'Fold'}`; let next = null, why = '';
  if (s.op) { const l = P.openings(st, s.from), o = l.find(o => o.op === s.op); next = o && P.step(st, { op: s.op, from: s.from, to: s.to }); why = `nothing to ${s.op} at ${pt(s.from)}${l.length ? `, but ${l.map(o => o.op)} works there` : ''}`; }
  else { next = P.step(st, s); if (!next) { const f = s.from && s.to && P.fold(st, s.from, s.to, s), k = f && P.check(f)[0]?.k; why = f ? WHY[k] ?? k : 'the crease misses the paper, moves all of it, or there is no paper at "from"'; } }
  if (!next) { console.log(`FAIL ${name}: ${why}`); shots.push({ st, s, name: `${name} FAILS` }); bad++; break; }
  const moved = next.facets.length - st.facets.length, same = !s.flip && P.shapeKey(st) === P.shapeKey(next);
  console.log(`${same ? 'SAME' : 'ok  '} ${name}  (${next.facets.length} pieces, +${moved})\n     ${corners(next)}`);
  shots.push({ st, s, name }); st = next; done.push(s);
}
shots.push({ st, name: bad ? 'Last good state' : 'Finished' });
const W = 260, cols = 4, svg = shots.map(({ st, s, name }, i) => {
  const L = laid(st).sort((a, b) => a.layer - b.layer), x0 = i % cols * W + W / 2, y0 = Math.floor(i / cols) * (W + 24) + W / 2 + 24, k = W / 2.6, X = p => `${(x0 + p[0] * k).toFixed(1)},${(y0 - p[1] * k).toFixed(1)}`;
  const top = Math.max(...L.map(f => f.layer), 1), body = L.map(f => `<polygon points="${f.q.map(X).join(' ')}" fill="${f.plain ? '#fff6e6' : `hsl(4 62% ${44 + 14 * f.layer / top}%)`}" stroke="#333" stroke-width="1"/>`).join('');
  let mark = ''; if (s?.from && s.to) { const c = [0, 1].map(j => (s.from[j] + s.to[j]) / 2), d = [s.to[1] - s.from[1], s.from[0] - s.to[0]], l = Math.hypot(...d), u = [d[0] / l, d[1] / l], side = p => (p[0] - c[0]) * u[1] - (p[1] - c[1]) * u[0], along = p => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1];
    const cut = L.flatMap(({ q }) => q.flatMap((p, i) => { const r = q[(i + 1) % q.length], m = side(p), n = side(r); return m * n <= 0 && m !== n ? [along(p) + (along(r) - along(p)) * m / (m - n)] : []; })), lo = Math.min(...cut, 0) - 0.08, hi = Math.max(...cut, 0) + 0.08, a = X([c[0] + u[0] * lo, c[1] + u[1] * lo]).split(','), b = X([c[0] + u[0] * hi, c[1] + u[1] * hi]).split(','), f = X(s.from).split(','), t = X(s.to).split(','); mark = `<path d="M${a}L${b}" stroke="#06c" stroke-width="2" stroke-dasharray="${s.mountain || s.place ? '9 3 2 3' : '7 4'}"/><path d="M${f}L${t}" stroke="#0a0" stroke-width="2.5" marker-end="url(#h)"/><circle cx="${f[0]}" cy="${f[1]}" r="5" fill="none" stroke="#0a0" stroke-width="2"/>`; }
  else if (s?.from) mark = `<circle cx="${X(s.from).split(',')[0]}" cy="${X(s.from).split(',')[1]}" r="6" fill="none" stroke="#0a0" stroke-width="3"/>`;
  return `<text x="${x0 - W / 2 + 6}" y="${y0 - W / 2 - 6}" font-size="12" font-family="sans-serif">${(name.length > 38 ? name.slice(0, 37) + '…' : name).replace(/[<&]/g, '')}</text>${body}${mark}`;
}).join('');
const H = Math.ceil(shots.length / cols) * (W + 24); writeFileSync(`${out}/steps.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * W}" height="${H}"><defs><marker id="h" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0L7,3L0,6z" fill="#0a0"/></marker></defs><rect width="100%" height="100%" fill="#fff"/>${svg}</svg>`);
if (!bad) { const code = S.levelCode(S.levelData(M.name, M.paper ?? 'red', done, M.sheet)); S.stepsOf(S.readLevel(code)); writeFileSync(`${out}/slorigami-code.txt`, code); console.log(`\nAll ${done.length} steps fold. Code: slorigami-code.txt`); } else process.exitCode = 1;
```

## 7. Hand over

Give the person:

1. `slorigami-code.txt`, as a file. The whole line is the code, starting with `SHAPE-UP-FOLD`.
2. How to use it. For the shelf: **Shelf → Add → From a PDF or code**. To fold it as a level: **Play → Open from a PDF or code**. To get a printable PDF, save it from the game afterwards. That PDF holds the code too, so it opens in the game again.
3. A short list of what you left out or judged by eye, and any step you are not sure about.
4. The source, its author and any terms it states. Many traditional models have no known owner, but a designer's own model does. In that case tell the person to ask the designer before they publish it in Net.
