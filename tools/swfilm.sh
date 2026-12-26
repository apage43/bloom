#!/usr/bin/env bash
# [SIZE=WxH] swfilm.sh OUT.mp4 START:END [ENV=VAL...]  silent film drawn by the processor, for when the graphics card is full. Run in a built project folder.
set -e -o pipefail; o=$1; r=$2; shift 2
env __EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/egl_vendor.d/50_mesa.json LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=16 SDL_VIDEO_DRIVER=offscreen SDL_AUDIO_DRIVER=dummy BLOOM_NOSAVE=1 BLOOM_REPLAY=video BLOOM_SIZE=${SIZE:-640x360} BLOOM_RANGE=$r "$@" ./bloom 2>"$o.log" | ffmpeg -v error -y -f rawvideo -pix_fmt rgba -s ${SIZE:-640x360} -r 30 -i - -vf vflip -c:v libx264 -preset veryfast -crf 20 -threads 4 -pix_fmt yuv420p "$o"
grep -iE "error|undefined|fail|BAD_ALLOC" "$o.log" && exit 1; echo "$(basename $o) ok"
