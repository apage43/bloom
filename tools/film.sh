#!/usr/bin/env bash
# film.sh OUT.mp4 [ENV=VAL...]  run in a built project folder. Hidden, 1080p, with sound. Fails on shader errors.
set -e -o pipefail; o=$(realpath -m "$1"); S=$(dirname "$o"); n=$(basename "$o" .mp4); shift; mkdir -p "$S"
export SDL_VIDEO_DRIVER=offscreen SDL_AUDIO_DRIVER=dummy BLOOM_NOSAVE=1 BLOOM_REPLAY=video BLOOM_SIZE=1920x1080 BLOOM_AUDIO_OUT=$S/$n.raw
# Encoded on the processor: the graphics card's memory is often full.
env "$@" ./bloom 2>"$S/$n.log" | ffmpeg -v error -y -f rawvideo -pix_fmt rgba -s 1920x1080 -r 30 -i - -vf vflip -c:v libx264 -preset veryfast -crf 20 -threads 12 -pix_fmt yuv420p "$S/$n-v.mp4"
grep -i "error C\|undefined\|failed" "$S/$n.log" && exit 1
ffmpeg -v error -y -i "$S/$n-v.mp4" -f s16le -ar 48000 -ac 2 -i "$S/$n.raw" -c:v copy -c:a aac -b:a 256k -shortest "$S/$n.mp4" && rm "$S/$n-v.mp4" "$S/$n.raw"
