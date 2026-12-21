#!/bin/sh
# Запустить игру: ./play.sh — меню, ./play.sh ws=crane — мастерская с журавликом, ./play.sh demo — бой играет сам.
# Сервер поднимается один раз и живёт до перезагрузки. Остановить: pkill -f 'http.server 8765'
cd "$(dirname "$0")" || exit 1
P=${PORT:-8765}; U="http://127.0.0.1:$P/"
up() { curl -s "$U" | grep -q 'Shape Up'; }
if ! up; then
  nohup python3 -m http.server "$P" --bind 127.0.0.1 >/dev/null 2>&1 &
  i=0
  until up; do
    i=$((i + 1)); [ $i -gt 50 ] && { echo "Сервер не поднялся, порт $P занят? Другой порт: PORT=8770 $0" >&2; exit 1; }
    sleep 0.2
  done
fi
open "$U${1:+#$1}"
