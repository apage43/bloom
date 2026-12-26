#!/usr/bin/env bash
# render.sh PROJECT OUT   pictures in three parts at once, sound mastered whole, joined without loss
W=$HOME/.cache/bloom-trailer; p=$W/edit/$1.json; o=$W/edit/$2; . $W/env.sh; export PATH=$W/ff8/bin:$PATH; cd $W/bloodshot
end=$(python3 -c "import json;print(max(c['at']+c['duration'] for c in json.load(open('$p'))['clips']))"); r() { ./scripts/bloodshot project render $p --engine vulkan --codec h264_nvenc --video-mbps 40 --no-audio --replace --from $1 --to $2 -o $o.$3.mp4 >$o.$3.log 2>&1; }
r f0 f$((end/3)) a & r f$((end/3)) f$((end*2/3)) b & r f$((end*2/3)) f$end c &
rm -f "${o:?}".wav; $W/bs/bloodshot project loudness $p --target -13 --ceiling -1 --master-out $o.wav >$o.s.log 2>&1 &
wait; for x in a b c; do echo "file '$o.$x.mp4'"; done >$o.txt
ffmpeg -v error -y -f concat -safe 0 -i $o.txt -i $o.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 320k -movflags +faststart $o.mp4
cut -c1-400 $o.*.log; ffprobe -v error -show_entries stream=codec_name,nb_frames,r_frame_rate,duration,bit_rate -of compact $o.mp4
