#!/bin/sh
# Игра одним архивом для itch: page/little-folds.zip (index.html в корне, коммит вместо ?v=dev)
set -e
cd "$(dirname "$0")/.."; V=$(git rev-parse --short HEAD); D=$(mktemp -d)
rsync -rl --exclude='*.test.js' --exclude='*.mp4' --exclude='qa/' --exclude='ref/' --exclude='page/' --exclude='play.sh' --exclude='README.md' --exclude='.gitignore' ./ "$D/"
sed "s/?v=dev/?v=$V/g" index.html > "$D/index.html"
[ -e page/little-folds.zip ] && mv page/little-folds.zip "$D-old.zip"
(cd "$D" && zip -qr -X "$OLDPWD/page/little-folds.zip" . -x '.*')
echo "$V $(du -h page/little-folds.zip | cut -f1) $D"
