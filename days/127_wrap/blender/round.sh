#!/bin/zsh
# 使い方: blender/round.sh NN   （ビルド→撮影→並べ図）
set -e
cd ${0:a:h}/.. && npm run build >/dev/null 2>&1 && cd ../..
node scripts/shoot.mjs mine days/127_wrap
python3 scripts/sidebyside.py days/127_wrap/ref/ref.png days/127_wrap/shots/mine.png days/127_wrap/shots/round-$1.png
