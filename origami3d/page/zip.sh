#!/bin/sh
# Игра одним архивом для itch, если заливать руками: page/little-folds.zip (сборка — build.sh)
set -e
cd "$(dirname "$0")/.."; sh build.sh dist
rm -f page/little-folds.zip
(cd dist && zip -qr -X ../page/little-folds.zip . -x '.*')
du -h page/little-folds.zip
