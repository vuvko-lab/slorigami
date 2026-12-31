// Страница с подменёнными часами: кадры идут по команде __tick(мс), картинка не зависит от скорости машины.
const HOST = `http://127.0.0.1:${process.env.CDP ?? 9333}`;   // порт Chrome
export async function open(url, W, H, scale = 1, make = null) {   // make — вкладка из своего хранилища (profile)
  const t = make ? await make() : await (await fetch(HOST + '/json/new?about:blank', { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const pend = new Map(), logs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 500)); if (d.method === 'Runtime.consoleAPICalled' && /error|warn/.test(d.params.type)) logs.push(d.params.type + ' ' + d.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300)); };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result?.result?.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });   // рядом другие окна: без этого скрытое ждёт кадра секундами на каждое движение мыши
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: scale, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let now = 0, id = 1; const raf = new Map(), timers = new Map(), real = setTimeout;
    Object.defineProperty(BaseAudioContext.prototype, 'destination', { get() { return this.__out ??= (window.__audio = this, this.createAnalyser()); } });   // проверка молчит: звук уходит в измеритель, а не в колонки
    performance.now = () => now; Date.now = () => 1.7e12 + now; window.__real = real;
    window.requestAnimationFrame = cb => (raf.set(id, cb), id++); window.cancelAnimationFrame = i => raf.delete(i);
    window.setTimeout = (cb, ms = 0, ...a) => (timers.set(id, { at: now + ms, cb: () => cb(...a) }), id++); window.clearTimeout = i => timers.delete(i);
    window.__tick = dt => { now += dt; for (const [i, t] of [...timers]) if (t.at <= now) { timers.delete(i); t.cb(); } const q = [...raf.values()]; raf.clear(); q.forEach(cb => cb(now)); }; })()` });
  await send('Page.navigate', { url });
  for (let i = 0; i < 200; i++) { if (await ev('!!(window.ori && ori.desk)').catch(() => false)) break; await new Promise(r => setTimeout(r, 50)); }
  return { send, ev, logs, close: () => fetch(HOST + '/json/close/' + t.id) };
}

// Отдельное хранилище (свой localStorage): части проверки идут рядом и не мешают друг другу. → { open, close }
let root = null;
const browser = () => root ??= (async () => {
  const { webSocketDebuggerUrl } = await (await fetch(HOST + '/json/version')).json(), ws = new WebSocket(webSocketDebuggerUrl), pend = new Map(); let id = 0;
  await new Promise(r => { ws.onopen = r; }); ws.onmessage = m => { const d = JSON.parse(m.data); pend.get(d.id)?.(d); pend.delete(d.id); };
  return (method, params = {}) => new Promise((yes, no) => { const i = ++id; pend.set(i, d => (d.error ? no(new Error(method + ': ' + d.error.message)) : yes(d.result))); ws.send(JSON.stringify({ id: i, method, params })); });
})();
export async function profile() {
  const send = await browser(), { browserContextId } = await send('Target.createBrowserContext');
  const make = async () => { const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId, newWindow: true }); return { id: targetId, webSocketDebuggerUrl: `ws://${HOST.slice(7)}/devtools/page/${targetId}` }; };
  return { open: (url, W, H, scale = 1) => open(url, W, H, scale, make), close: () => send('Target.disposeBrowserContext', { browserContextId }) };
}
// Части — рядом, каждая в своём хранилище; строки части печатаются вместе. Упавшая часть — тоже провал. → число провалов
export async function parallel(parts) {
  const res = await Promise.all(parts.map(async ([name, fn]) => {
    const { open, close } = await profile(), out = [], t0 = performance.now(); let bad = 0;
    const ok = (what, cond, extra) => { if (!cond) bad++; out.push(`${cond ? '✓' : '✗'} ${what}${extra === undefined ? '' : ' — ' + extra}`); };
    try { await fn(open, ok); } catch (e) { bad++; out.push(`✗ часть упала: ${e.stack}`); } finally { await close().catch(() => {}); }
    console.log(`— ${name}, ${((performance.now() - t0) / 1000).toFixed(0)} с\n${out.join('\n')}`);
    return bad;
  }));
  return res.reduce((a, b) => a + b, 0);
}
