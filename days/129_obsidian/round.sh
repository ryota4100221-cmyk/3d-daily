#!/bin/zsh
# usage: round.sh NN
cd $(dirname $0) && npm run build >/dev/null 2>&1 || { echo BUILD FAIL; exit 1; }
cd ../.. && node scripts/shoot.mjs mine days/129_obsidian 2>&1 | tail -1 && python3 scripts/sidebyside.py days/129_obsidian/ref/ref.png days/129_obsidian/shots/mine.png days/129_obsidian/shots/round-$1.png
