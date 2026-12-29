#!/bin/sh
# На сервере: поставить bin/little-folds.new на место, перезапустить, проверить; не ответил — вернуть прошлый.
# Запускает .github/workflows/deploy-site.yml: ssh … 'sh -s' < update.sh. Данные (data/schemes.json) не трогает.
set -eu
B=${DIR:-/opt/little-folds}/bin; URL=${URL:-http://127.0.0.1:18096/schemes}
answers() { i=0; while [ $i -lt 15 ]; do curl -fsS -m 3 -o /dev/null "$URL" 2>/dev/null && return 0; i=$((i + 1)); sleep 1; done; return 1; }
[ -s "$B/little-folds.new" ] || { echo "Нет $B/little-folds.new" >&2; exit 1; }
chmod 755 "$B/little-folds.new"
[ ! -f "$B/little-folds" ] || cp -p "$B/little-folds" "$B/little-folds.old"
mv "$B/little-folds.new" "$B/little-folds"
if systemctl restart little-folds && answers; then echo "gallery updated and answering"; exit 0; fi
echo "The new gallery does not answer" >&2
if [ -f "$B/little-folds.old" ]; then
  cp -p "$B/little-folds.old" "$B/little-folds.back"; mv "$B/little-folds.back" "$B/little-folds"
  systemctl restart little-folds && answers && echo "previous version is back" >&2
fi
exit 1
