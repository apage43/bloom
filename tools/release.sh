#!/usr/bin/env bash
# Makes a release of the browser version and uploads nothing.
#
#   bash tools/release.sh
#
# From the last commit of `main`, with nothing changed or added beside it; or, to
# mend what is published without bringing all of `main` along, from a branch
# `repair-SOMETHING` that starts at the tag of a published version. The
# result is releases/VERSION/: `site` is what goes on the server, `wrangler.jsonc`
# says how, `own.txt` lists the files this version itself asks for.
# docs/web/RELEASE.md has the whole way, in order.
#
# Every file but the two pages (index.html, licences/) carries a hash of its
# contents in its name. A server may let browsers keep those for good, and the
# page, which it must not, names each one: so nobody gets parts of two versions.
# Somebody who opened the page just before a release still asks for the files of
# the one before, so the last few releases' files are laid beside the new ones.
set -euo pipefail
cd "$(dirname "$0")/.."
KEEP=5 # releases whose files go along, this one counted
SITE=bloom.plausiblyreliable.com
no() { echo "No release: $*" >&2; exit 1; }

case $(git symbolic-ref --short -q HEAD) in
    main) ;;
    repair-*) echo "A repair of $(git describe --tags --abbrev=0 --match 'web-*' 2>/dev/null || no "nothing published is in this branch.")" || exit 1;;
    *) no "this is not the branch main.";;
esac
[ -z "$(git status --porcelain)" ] || no "there are changes that are not committed (git status)."
version=$(git show -s --format=%cd --date=format:%Y-%m-%d)-$(git rev-parse --short=7 HEAD)
out=releases/$version
[ ! -e "$out" ] || no "$out is there already. The same commit gives the same files."

# naga turns the shaders into the browser's language. Any worktree's will do.
if [ -z "${NAGA:-}" ]; then
    while read -r tree; do [ -x "$tree/.blood/web/cargo/bin/naga" ] && NAGA=$tree/.blood/web/cargo/bin/naga && break; done < <(git worktree list --porcelain | sed -n 's/^worktree //p')
fi
[ -x "${NAGA:-}" ] || no "naga is missing. The head of web/build.py says how to get it."
for tool in clang glslangValidator spirv-opt brotli node; do command -v "$tool" > /dev/null || no "$tool is missing."; done

# Built from the commit itself, in a copy, so that nothing else can get in.
mkdir -p .blood releases
copy=$(mktemp -d "$PWD/.blood/release.XXXXXX")
trap 'rm -rf -- "${copy:?}"' EXIT
git archive HEAD | tar x -C "$copy"
mkdir -p "$copy/.blood/web"
NAGA=$NAGA BLOOM_VERSION=$version nice python3 "$copy/web/build.py"

new=$copy/release; mkdir "$new"
mv "$copy/web/dist" "$new/site"
(cd "$new/site" && find . -type f -printf '%P\n' | sort) > "$new/own.txt"
n=1
for old in $(ls -t releases); do
    [ -f "releases/$old/own.txt" ] || continue
    [ $((n+=1)) -le "$KEEP" ] || break
    while read -r file; do
        case $file in index.html|licences/index.html) continue;; esac
        [ -e "$new/site/$file" ] || { mkdir -p "$new/site/$(dirname "$file")"; cp -l "releases/$old/site/$file" "$new/site/$file"; }
    done < "releases/$old/own.txt"
    echo "with the files of $old"
done
# One rule for each name with a hash and none for the rest: what is not there
# must never be kept as "not there", and the pages are asked for every time.
(cd "$new/site" && for file in *.*; do
    case $file in index.html) continue;; page.*) file+='/*';; esac
    printf '/%s\n  Cache-Control: public, max-age=31536000, immutable\n' "$file"
done) > "$new/_headers"
mv "$new/_headers" "$new/site/_headers"
cat > "$new/wrangler.jsonc" <<J
{
  "name": "bloom",
  "compatibility_date": "2026-12-01",
  // Files only, no program of ours on the server. A file that is not there is a
  // plain 404, which the page understands.
  "assets": { "directory": "./site", "not_found_handling": "none" },
  "routes": [{ "pattern": "$SITE", "custom_domain": true }],
  "workers_dev": false,
  "preview_urls": false,
  "send_metrics": false
}
J

# Cloudflare's limits, as read on 26 December 2026: docs/web/RELEASE.md.
big=$(find "$new/site" -type f -size +26214400c -printf '%P ')
[ -z "$big" ] || no "larger than 25 MiB: $big"
files=$(find "$new/site" -type f | wc -l); rules=$(grep -c '^/' "$new/site/_headers")
[ "$files" -le 20000 ] || no "$files files, and 20,000 is the most."
[ "$rules" -le 100 ] || no "$rules rules in _headers, and 100 is the most."
grep -q "data-version=\"$version\"" "$new/site/index.html" || no "the page does not say its version."
card=$(sed -n "s|.*og:image\" content=\"https://$SITE/\([^\"]*\)\".*|\1|p" "$new/site/index.html")
[ -n "$card" ] && [ -f "$new/site/$card" ] || no "the picture beside a link is not where the page says."

mv "$new" "$out"
size() { echo "$1" | awk '{printf "%.1f MB", $1/1e6}'; }
own=$(cd "$out/site" && xargs -d '\n' stat -c %s < ../own.txt | awk '{s+=$1} END{print s}')
largest=$(find "$out/site" -type f -printf '%s %P\n' | sort -n | tail -1)
echo
echo "Version  $version"
echo "Folder   $PWD/$out/site"
echo "Size     $(size "$own"), $(wc -l < "$out/own.txt") files; $(size "$(find "$out/site" -type f -printf '%s\n' | awk '{s+=$1} END{print s}')"), $files files with those of earlier releases"
echo "Largest  ${largest#* }, $(size "${largest%% *}") of 26.2"
echo "Nothing has been uploaded. Next: docs/web/RELEASE.md, step 3."
