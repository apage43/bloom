#!/usr/bin/env bash
# the title as a clear picture with a soft dark halo: bloodshot 0.1.1 sets type with jagged edges on Linux
mkdir -p letters
magick -size 1920x1080 xc:none -font /usr/share/fonts/noto/NotoSans-Light.ttf -pointsize 300 -kerning 14 -fill '#fff8e8' -gravity center -annotate +0-220 BLOOM \
  \( +clone -background black -shadow 85x26+0+0 \) \( -clone 0 -background black -shadow 95x7+0+4 \) -reverse -background none -layers merge \
  -gravity center -extent 1920x1080 +repage -strip -define png:exclude-chunks=all PNG32:letters/bloom.png
