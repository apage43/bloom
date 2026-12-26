#!/bin/bash
# Starts the browser version many times, each a first visit, as far as the
# first animal, and counts how often the graphics driver fell over on the way.
#
#   bash web/tools/starts.sh OUTDIR HOW_MANY AT_ONCE [NAME=VALUE ...]
#
# One line a start: how long it took, how often the page started over, and how
# many complaints of the driver the kernel wrote down for it.
out=$1 n=$2 wide=$3; shift 3
ulimit -c 0 # a crash of the driver leaves 50 MB each time otherwise
play=$(dirname "$(realpath "$0")")/play.mjs
mkdir -p "$out"
one() {
    d=$1/$2; shift 2
    timeout 75 nice node "$PLAY" "$d" --time 60 BLOOM_REPLAY=1 BLOOM_NOSAVE=1 BLOOM_SIZE=1280x720 BLOOM_RANGE=0:1.3 "$@" > "$d.txt" 2>&1
    again=$(grep -c '^starting over' "$d/log.txt")
    echo "$(tail -1 "$d.txt" | cut -c1-60) | again $again | $(grep '^ready' "$d/log.txt" | tail -1) | $(grep '^everything ready' "$d/log.txt" | tail -1) | $(grep -m1 '^starting over' "$d/log.txt" | cut -c1-120)"
    rm -rf "$d" "$d.txt"
}
export -f one; export PLAY=$play
since=$(date '+%F %T')
seq "$n" | xargs -P "$wide" -I{} bash -c 'one "$@"' _ "$out" {} "$@" | tee "$out/starts.txt" | tail -3
python3 - "$out/starts.txt" "$since" <<'P'
import re, subprocess, sys, statistics as st
rows = open(sys.argv[1]).read().splitlines()
again = [int(re.search(r'again (\d+)', r)[1]) for r in rows]
med = lambda k: [int(m[1]) for r in rows if (m := re.search(k, r)) and 'again 0' in r]
room, animals = med(r'all (\d+) ms'), med(r'ready after (\d+) ms')
log = subprocess.run(['journalctl', '-k', '--since', sys.argv[2], '--no-pager'], capture_output=True, text=True).stdout
pids = {m for m in re.findall(r'Xid.*pid=(\d+), name=chrome', log)}
print(f'{len(rows)} starts: {sum(a > 0 for a in again)} started over ({sum(again)} times), {sum(not r.startswith("done") for r in rows)} never got there; driver complained about {len(pids)} browsers')
if room: print(f'without a fault: room ready {st.median(room):.0f} ms, all {st.median(animals) if animals else 0:.0f} ms')
P
