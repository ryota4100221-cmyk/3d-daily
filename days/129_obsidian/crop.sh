#!/bin/zsh
# 石（主役）の拡大並べ図
cd $(dirname $0)/../.. ; D=days/129_obsidian
python3 scripts/sidebyside.py $D/ref/ref.png $D/shots/mine.png $D/shots/crop-01.png --crop 0.25,0.42,0.75,0.95 0.25,0.42,0.75,0.95
