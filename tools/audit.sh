#!/bin/bash
# World audit. Run in the project directory, after `blood build --release -o bloom`.
#
#   bash tools/audit.sh runs            six whole pilot runs with the live audit on
#   bash tools/audit.sh drawn           both roads and the way home, every picture
#                                       drawn small and thrown away: `runs` draws
#                                       nothing, so it can't see drawing go wrong
#   bash tools/audit.sh map [STATES]    drawn world against collision world
#   bash tools/audit.sh look VIEWS DIR  photographs of places (a file of views,
#                                       one per line) and a contact sheet
#   bash tools/audit.sh tour N DIR [STATE]
#                                       N places spread over all a player can
#                                       reach near the routes, six looks each
#   bash tools/audit.sh all             runs, then map
#
# STATES is a list like "0 1 2 3": as found, all opened, daylight, halfway.
# It defaults to 1. Results land in $AUDIT, by default /tmp/bloom-audit-<folder>.
# `runs` comes first: it also writes down where the routes go, and map and
# tour use that. Each step is a minute or two and uses up to eight threads.
set -e
T=$(dirname "$(realpath "$0")"); O=${AUDIT:-/tmp/bloom-audit-$(basename "$PWD")}; mkdir -p "$O"
export BLOOM_NOSAVE=1
export SDL_VIDEO_DRIVER=offscreen SDL_AUDIO_DRIVER=dummy  # never a window on the desktop, never a sound
runs() {
    r() { n=$1; shift; env BLOOM_TRACE=1 BLOOM_AUDIT=1 BLOOM_REPLAY=sound "$@" ./bloom > /dev/null 2> "$O/run-$n.log" || echo "$n stopped with an error, see $O/run-$n.log"; }
    r upper & r lower BLOOM_ROUTE=lower & r upper-sun BLOOM_CAST=sunflower & r lower-sun BLOOM_ROUTE=lower BLOOM_CAST=sunflower &
    r home BLOOM_SCENIC=1 & r home-lower BLOOM_SCENIC=1 BLOOM_ROUTE=lower & wait
    python3 "$T/audit.py" runs "$O"
}
drawn() {
    d() { n=$1; shift; env BLOOM_SCENIC=1 BLOOM_REPLAY=video BLOOM_SIZE=480x270 "$@" ./bloom > /dev/null 2> "$O/drawn-$n.log" || { echo "$n stopped with an error, see $O/drawn-$n.log"; grep -a 'trap\|error' "$O/drawn-$n.log"; return 1; }; }
    # In parts side by side; the last goes on to the end by itself.
    ok=0; all=
    for road in upper lower; do for part in 0:110 110:205 205:275 275:360 360:3000; do
        d "$road-${part%:*}" BLOOM_ROUTE=$road BLOOM_RANGE=$part & all="$all $!"
    done; done
    for one in $all; do wait "$one" || ok=1; done
    for road in upper lower; do echo "$road ends with $(grep -a '^t=' "$O/drawn-$road-360.log" | tail -1 | cut -d' ' -f1-2)"; done
    return $ok
}
map() {
    ls "$O"/run-*.log > /dev/null 2>&1 || { echo "run 'runs' first"; exit 1; }
    [ "$O/audit" -nt "$T/audit.c" ] || cc -O3 -march=native -ffast-math -fopenmp "$T/audit.c" -lm -o "$O/audit"
    for s in $1; do
        D="$O/drawn$s"; mkdir -p "$D"
        V=$(python3 "$T/audit.py" views "$O" "$s")
        BLOOM_STATE=$s BLOOM_REPLAY=audit ./bloom > /dev/null 2> "$O/chart$s.txt" &
        BLOOM_REPLAY=tour BLOOM_SIZE=480x270 BLOOM_DUMP="$D" BLOOM_VIEWS="$V" ./bloom > /dev/null 2> "$O/drawn$s.log" &
        wait
        OMP_NUM_THREADS=8 "$O/audit" "$D" "$O/chart$s.txt" "$s" "$(tr ';' '\n' <<< "$V" | wc -l)" > "$O/map$s.txt"
        python3 "$T/audit.py" map "$O" "$s"
    done
}
look() { python3 "$T/audit.py" look "$1" "$2"; }
case "$1" in
    runs) runs;;
    drawn) drawn;;
    map) map "${2:-1}";;
    look) look "$2" "$3";;
    tour) python3 "$T/audit.py" tour "$O" "$2" "$O/tour.txt" "${4:-1}"; look "$O/tour.txt" "$3";;
    all) runs; map "${2:-1}";;
    *) sed -n '2,/^set/p' "$0" | sed '$d;s/^# \?//';;
esac
