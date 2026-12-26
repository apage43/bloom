#!/bin/bash
# Starts the browser version many times, each a first visit by a player who does
# not wait: the game runs while shaders are still being built, until the last one
# is there. Counts how often the graphics driver fell over on the way.
#
#   bash web/tools/starts.sh OUTDIR HOW_MANY AT_ONCE [NAME=VALUE ...]
#
# One line a start: how long it took, how often the page started over, and how
# many complaints of the driver the kernel wrote down for it. How long it takes
# counts for nothing: a start that is still going after an hour is `not known`.
out=$1 n=$2 wide=$3; shift 3
ulimit -c 0 # a crash of the driver leaves 50 MB each time otherwise
play=$(dirname "$(realpath "$0")")/play.mjs
mkdir -p "$out"
one() {
    d=$1/$2; shift 2
    nice node "$PLAY" "$d" --time 3600 BLOOM_REPLAY=live BLOOM_NOSAVE=1 BLOOM_SIZE=1280x720 BLOOM_RANGE=0:60 eager=1 only=built "$@" > "$d.txt" 2>&1
    left=$? # 124: the guard against hangs ended it, so nothing is known
    again=$(grep -c '^starting over' "$d/log.txt")
    echo "$left $(tail -1 "$d.txt" | cut -c1-60) | again $again | $(grep '^first picture' "$d/log.txt" | tail -1) | $(grep '^animals' "$d/log.txt" | tail -1) | $(grep '^everything' "$d/log.txt" | tail -1) | $(grep -m1 '^starting over' "$d/log.txt" | cut -c1-120)"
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
told = {k: med(k + r' after (\d+) ms') for k in ('first picture', 'animals ready', 'everything ready')}
log = subprocess.run(['journalctl', '-k', '--since', sys.argv[2], '--no-pager'], capture_output=True, text=True).stdout
pids = {m for m in re.findall(r'Xid.*pid=(\d+), name=chrome', log)}
print(f'{len(rows)} starts: {sum(a > 0 for a in again)} started over ({sum(again)} times), {sum(not r.startswith(("0 ", "124 ")) for r in rows)} never got there, {sum(r.startswith("124 ") for r in rows)} not known; driver complained about {len(pids)} browsers')
print('without a fault, middle value: ' + ', '.join(f'{k} {st.median(v):.0f} ms' for k, v in told.items() if v))
P
