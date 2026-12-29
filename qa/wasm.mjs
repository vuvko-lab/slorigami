// Горячая часть мягкой бумаги: qa/soft.c → softcore.js. node qa/wasm.mjs (нужны clang и wasm-ld с целью wasm32).
import { execFileSync } from 'node:child_process'; import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'; import { createHash } from 'node:crypto'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const out = join(mkdtempSync(join(tmpdir(), 'soft-')), 'soft.wasm'), src = new URL('soft.c', import.meta.url).pathname;
// без fast-math и без слияния умножения со сложением: числа обязаны совпасть с JS
execFileSync(process.env.CLANG ?? 'clang', ['--target=wasm32', '-O2', '-fno-unroll-loops', '-ffp-contract=off', '-fno-builtin', '-nostdlib', '-Wl,--no-entry', '-Wl,--strip-all', '-Wl,-z,stack-size=65536', '-o', out, src], { stdio: 'inherit' });
const b = readFileSync(out);
writeFileSync(new URL('../softcore.js', import.meta.url), `// Сделано qa/wasm.mjs из qa/soft.c, ${b.length} байт\nexport const OF = '${createHash('sha256').update(readFileSync(src)).digest('hex')}';   // из какого soft.c\nexport const CORE = '${b.toString('base64')}';\n`); console.log(b.length, 'байт');
