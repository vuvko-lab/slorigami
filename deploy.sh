#!/bin/sh
# Выложить игру на наш сервер, /little-folds: sh deploy.sh (после коммита — его хеш сбрасывает кэш модулей)
set -e; cd "$(dirname "$0")"; [ ! -f .env ] || . ./.env; : "${SITE:?Укажи SITE=пользователь@сервер (в .env или export)}"; V=$(git rev-parse --short HEAD)
rsync -rltz --exclude='.*' --exclude='node_modules/' --exclude='docs/' --exclude='package.json' --exclude='origami3d/' --exclude='*.test.js' --exclude='*.mp4' --exclude='qa/' --exclude='ref/' --exclude='page/' --exclude='server/' --exclude='dist/' --exclude='*.sh' --exclude='README.md' --exclude='index.html' ./ "$SITE":/var/www/little-folds/
sed "s/?v=dev/?v=$V/g" index.html | ssh "$SITE" 'cat > /var/www/little-folds/index.html'
echo "$V"
