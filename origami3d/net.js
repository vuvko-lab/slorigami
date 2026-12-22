// Общие схемы: список, выложить свою, «нравится» (сервер — server/main.go). Адрес полный: на itch игра живёт на чужом
// домене. Тело уходит text/plain — простой запрос, без предварительного OPTIONS.
const local = /^(localhost|127\.)/.test(location.hostname);
export const SITE = local ? location.origin + location.pathname : 'https://example.com/little-folds/';
const API = local ? 'http://127.0.0.1:18096/schemes' : SITE + 'api/schemes';
const who = () => { try { return localStorage['origami.who'] ||= crypto.randomUUID(); } catch { return 'no-storage'; } };   // один браузер — одно «нравится»
async function ask(path, body) {
  const r = await fetch(API + path, body && { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw Object.assign(new Error(`${r.status}`), { status: r.status });
  return r.json();
}
export const list = (sort, from = 0) => ask(`?sort=${sort}&from=${from}`);
export const one = id => ask('/' + encodeURIComponent(id));
export const add = data => ask('', data);
export const like = (id, on) => ask(`/${id}/like`, { who: who(), on });
