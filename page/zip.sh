#!/bin/sh
# Игра одним архивом для itch, если заливать руками: page/slorigami.zip (сборка — build.sh)
set -e
cd "$(dirname "$0")/.."; sh build.sh dist
rm -f page/slorigami.zip
(cd dist && zip -qr -X ../page/slorigami.zip . -x '.*')
du -h page/slorigami.zip
