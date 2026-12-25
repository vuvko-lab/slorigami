// Порядки рецептов для graphs.js: node qa/graphs.mjs. Запускать, если поменялись шаги моделей (тест «порядки» напомнит).
import { writeFileSync } from 'node:fs'; import { sheet, step, recipeGraph } from '../paper.js'; import { MODELS } from '../models.js';
export function orders(m) {   // узлы вне порядка рецепта: [набор сделанных шагов, какой шаг сделан последним], в порядке, в каком нашлись
  const path = m.steps.reduce((a, s) => [...a, step(a.at(-1), s)], [(m.pre ?? []).reduce(step, sheet(m.paper))]), by = new Map();
  return [...recipeGraph(m.steps, path, null, by).keys()].filter(k => by.has(k)).map(k => [k, by.get(k)]);
}
if (process.argv[1]?.endsWith('graphs.mjs')) {
  const out = Object.fromEntries(Object.entries(MODELS).map(([id, m]) => [id, orders(m)]));
  writeFileSync(new URL('../graphs.js', import.meta.url), '// Сделано qa/graphs.mjs: в каком порядке ещё складываются рецепты (paper.recipeGraph)\nexport const GRAPHS = {\n' + Object.entries(out).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},\n`).join('') + '};\n');
  console.log(Object.values(out).flat().length, 'узлов');
}
