#!/usr/bin/env bash
# merge3.sh BASE THEIRS INTO LABEL  (absolute paths). Three-way merges source changes from THEIRS into INTO.
set -u; base=$1 theirs=$2 into=$3 label=$4
list() { (cd "$1" && find . -type f -not -path './.blood/*' -not -path './captures/*' -not -path '*/__pycache__/*' -not -name bloom -not -name '*.o' | sort); }
sort -u <(list "$base") <(list "$theirs") | while read -r f; do
  b=$base/$f t=$theirs/$f i=$into/$f
  cmp -s "$b" "$t" && continue
  if [ ! -e "$t" ]; then
    if [ ! -e "$i" ]; then :; elif cmp -s "$b" "$i"; then rm -- "$i"; echo "removed   $f"; else echo "CONFLICT  $f (deleted there, changed here)"; fi; continue; fi
  if [ ! -e "$i" ]; then
    if [ -e "$b" ]; then echo "CONFLICT  $f (changed there, deleted here)"; else mkdir -p "$(dirname "$i")"; cp --reflink=auto -p "$t" "$i"; echo "added     $f"; fi; continue; fi
  cmp -s "$t" "$i" && continue
  if [ -e "$b" ] && cmp -s "$b" "$i"; then cp --reflink=auto -p "$t" "$i"; echo "updated   $f"; continue; fi
  if ! grep -Iq . "$t"; then echo "CONFLICT  $f (binary)"; continue; fi
  o=$b; [ -e "$o" ] || o=/dev/null
  tmp=$(mktemp); if git merge-file -p --diff3 -L into -L base -L "$label" "$i" "$o" "$t" >"$tmp"; then echo "merged    $f"; else echo "CONFLICT  $f"; fi
  cat "$tmp" >"$i"; rm "$tmp"
done
