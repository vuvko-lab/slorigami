// Общие схемы: список, выложить свою, голос за и против (сервер — server/main.go). Адрес подставляет
// build.sh (GALLERY_URL): на itch игра живёт на чужом домене. Не подставлен — галерея ищется рядом с самой игрой. Тело уходит text/plain — простой запрос, без предварительного OPTIONS.
const local = /^(localhost|127\.)/.test(location.hostname);
const HOME = '__GALLERY_URL__', given = HOME.startsWith('http');
export const SITE = given && !local ? HOME : new URL('.', location.origin + location.pathname).href;
export const online = local || given || !/itch|hwcdn/.test(location.hostname);   // сборка для itch без адреса — без галереи
const API = local ? 'http://127.0.0.1:18096/schemes' : SITE + 'api/schemes';
const who = () => { try { return localStorage['origami.who'] ||= crypto.randomUUID(); } catch { return 'no-storage'; } };   // один браузер — один голос
async function ask(path, body) {
  const r = await fetch(API + path, body && { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw Object.assign(new Error(`${r.status}`), { status: r.status });
  return r.json();
}
export const list = (from = 0) => ask(`?sort=mix&from=${from}`);
export const one = id => ask('/' + encodeURIComponent(id));
export const add = data => ask('', data);
export const vote = (id, kind, on) => ask(`/${id}/${kind}`, { who: who(), on });   // kind: like | dis
