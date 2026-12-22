// Готовые позы фигурок, чьё тело раскрывает мягкая бумага, — для полки: node qa/bake.mjs. Запускать, если поменялись их рецепты,
// настройки soft.js или сетка.
import { writeFileSync } from 'node:fs'; import { sheet, step } from '../paper.js'; import { MODELS } from '../models.js'; import { soften, tick, pack } from '../soft.js';
const out = {};
for (const [id, m] of Object.entries(MODELS)) { const st = m.steps?.reduce(step, sheet(m.paper)); if (!st?.soft) continue; const S = soften(st); for (let i = 0; i < 260; i++) tick(S); out[id] = pack(S); }
writeFileSync(new URL('../poses.js', import.meta.url), '// Сделано qa/bake.mjs: позы раскрытых фигурок (soft.pack)\nexport const POSES = ' + JSON.stringify(out, null, 1) + ';\n');
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.length}`).join(', '));
