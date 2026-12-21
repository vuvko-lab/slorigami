// Страница с подменёнными часами: кадры идут по команде __tick(мс), картинка не зависит от скорости машины.
export async function open(url, W, H, scale = 1) {
  const t = await (await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const pend = new Map(), logs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 500)); if (d.method === 'Runtime.consoleAPICalled' && /error|warn/.test(d.params.type)) logs.push(d.params.type + ' ' + d.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300)); };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result?.result?.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: scale, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let now = 0, id = 1; const raf = new Map(), timers = new Map(), real = setTimeout;
    performance.now = () => now; Date.now = () => 1.7e12 + now; window.__real = real;
    window.requestAnimationFrame = cb => (raf.set(id, cb), id++); window.cancelAnimationFrame = i => raf.delete(i);
    window.setTimeout = (cb, ms = 0, ...a) => (timers.set(id, { at: now + ms, cb: () => cb(...a) }), id++); window.clearTimeout = i => timers.delete(i);
    window.__tick = dt => { now += dt; for (const [i, t] of [...timers]) if (t.at <= now) { timers.delete(i); t.cb(); } const q = [...raf.values()]; raf.clear(); q.forEach(cb => cb(now)); }; })()` });
  await send('Page.navigate', { url });
  for (let i = 0; i < 200; i++) { if (await ev('!!(window.ori && ori.desk)').catch(() => false)) break; await new Promise(r => setTimeout(r, 50)); }
  return { send, ev, logs, close: () => fetch('http://127.0.0.1:9333/json/close/' + t.id) };
}
