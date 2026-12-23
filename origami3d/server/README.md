# Общие схемы: сервер

Один бинарь Go без зависимостей, данные — `data/schemes.json`. Проверка: `go test ./...`, весь путь в игре — `node qa/net.mjs`.
Стоит на нашем сервере: `/opt/little-folds`, юнит `little-folds.service`, порт 127.0.0.1:18096, снаружи `/little-folds/api/` (`nginx.conf`, ограничения — `nginx-limits.conf`). Нагрузка на одном ядре с полным хранилищем (8 МБ): 2300 списков/с, 940 лайков/с, пик памяти 76 МБ при потолке 128.

    # SITE — пользователь@сервер, в репозитории его нет: export SITE=…
    # обновить
    GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags='-s -w' -o /tmp/little-folds . && scp /tmp/little-folds "$SITE":/opt/little-folds/bin/little-folds.new
    ssh "$SITE" 'mv /opt/little-folds/bin/little-folds.new /opt/little-folds/bin/little-folds && systemctl restart little-folds'

Net отдаёт вперемешку любимые и новые; сильно заминусованные (−3 и ниже) уходят в конец. Голос один с браузера, выкладывать можно 30 фигурок в час и 100 в сутки с адреса.
Модерация — `/little-folds/mod/` под паролем (второй порт сервера, `MOD=127.0.0.1:18099`): «Убрать» прячет фигурку ото всех и не даёт выложить её же снова, «Вернуть» возвращает.
