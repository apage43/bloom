#!/usr/bin/env bash
# shoot.sh NAME START:END [ENV...]   drawn at 4K, kept at 1080p60, with the effects alone
set -e -o pipefail; n=$1; r=$2; shift 2; o=$HOME/.cache/bloom-trailer/shots/$n; size=${SIZE:-3840x2160}
export SDL_VIDEO_DRIVER=offscreen SDL_AUDIO_DRIVER=dummy BLOOM_NOSAVE=1 BLOOM_NOHUD=1 BLOOM_REPLAY=video BLOOM_FPS=60 BLOOM_SIZE=$size BLOOM_MUSIC=0 BLOOM_AUDIO_OUT=$o.raw BLOOM_RANGE=$r
env "$@" ./bloom 2>$o.log | ffmpeg -v error -y -f rawvideo -pix_fmt rgba -s $size -r 60 -i - -vf "vflip,scale=1920:1080:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset fast -crf 12 -g 30 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv $o.mp4
ffmpeg -v error -y -f s16le -ar 48000 -ac 2 -i $o.raw $o.wav && rm $o.raw
! grep -iE "error C|undefined|failed|trap" $o.log
