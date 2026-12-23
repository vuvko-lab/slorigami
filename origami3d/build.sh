#!/bin/sh
# Собрать игру для itch и архива: sh build.sh [папка, по умолчанию dist]. Берётся только то, что нужно игре:
# сервер, тесты, qa/, ref/ и page/ в сборку не попадают. Коммит вместо ?v=dev сбрасывает кэш модулей.
set -eu
cd "$(dirname "$0")"
G=${GALLERY_URL:-}; D=${1:-dist}; V=${VERSION:-$(git rev-parse --short HEAD)}
[ -e "$D" ] && [ -n "$(ls -A "$D")" ] && [ ! -f "$D/.little-folds-build" ] && { echo "Папка $D не пустая и собрана не этим скриптом" >&2; exit 1; }
rm -rf "$D"; mkdir -p "$D/vendor"; : > "$D/.little-folds-build"
for f in *.js; do case $f in *.test.js) ;; *) cp "$f" "$D/" ;; esac; done
cp vendor/* "$D/vendor/"; cp music.mp3 music-credits.txt ../LICENSE "$D/"
sed "s/?v=dev/?v=$V/g" index.html > "$D/index.html"
# воркер не видит importmap: версию ему и движку в нём ставим прямо в адрес
sed "s#new URL('./points.js', import.meta.url)#new URL('./points.js?v=$V', import.meta.url)#" main.js > "$D/main.js"
sed "s#from './paper.js'#from './paper.js?v=$V'#" points.js > "$D/points.js"
grep -q "points.js?v=$V" "$D/main.js" && grep -q "paper.js?v=$V" "$D/points.js"
# адрес галереи — снаружи (GALLERY_URL=https://…/), в репозитории его нет
if [ -n "$G" ]; then sed "s#__GALLERY_URL__#${G%/}/#" net.js > "$D/net.js"; else echo "GALLERY_URL не задан: в сборке для itch не будет галереи" >&2; fi
# прототип ещё не вышел: в комментариях сборки его имени быть не должно
for f in "$D"/*.js "$D/index.html"; do sed 's/«Fold to fit»/прототип/g; s/Fold to fit/прототип/g' "$f" > "$D/tmp"; mv "$D/tmp" "$f"; done
# всё, что импортируется, есть в сборке
for m in $(sed -n "s/.*from '\.\/\([^'?]*\)[^']*'.*/\1/p" "$D"/*.js | sort -u); do [ -f "$D/$m" ] || { echo "Нет модуля $m" >&2; exit 1; }; done
echo "$V $(du -sh "$D" | cut -f1) $D"
