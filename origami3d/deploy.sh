#!/bin/sh
# Выложить игру на example.com/little-folds: sh deploy.sh (после коммита — его хеш сбрасывает кэш модулей)
set -e; cd "$(dirname "$0")"; V=$(git rev-parse --short HEAD)
rsync -rltz --exclude='*.test.js' --exclude='*.mp4' --exclude='qa/' --exclude='ref/' --exclude='page/' --exclude='server/' --exclude='dist/' --exclude='*.sh' --exclude='README.md' --exclude='.gitignore' --exclude='index.html' ./ user@example.com:/var/www/little-folds/
sed "s/?v=dev/?v=$V/g" index.html | ssh user@example.com 'cat > /var/www/little-folds/index.html'
echo "$V"
