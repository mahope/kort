#!/bin/bash
# Refresh the Friluftsliv files and publish them to the bucket behind
# tiles.mahoje.dk/ude/ (see docs/friluftsliv.md for the cron lines and the nginx
# location). Not installed anywhere by this repo.
#
#   refresh.sh daily    GeoFA only (seasons, new and closed facilities); reuses the last OSM part
#   refresh.sh weekly   GeoFA and a fresh OpenStreetMap extract
#
# Environment:
#   UDE_WORK   work directory (default ~/ude-work): OSM extract, built files, lock
#   UPLOAD     trusted shell command run in the output directory after a good
#              build, with the file names to publish as its arguments ("$@"), e.g.
#              'for f; do rclone copyto "$f" hetzner:mahope-okort-tiles/ude/"$f" --header-upload "Cache-Control: max-age=3600"; done'
#              It runs twice: the data files, then manifest.json. Without it the files stay local.
set -euo pipefail
MODE=${1:?daily or weekly}
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
W=${UDE_WORK:-$HOME/ude-work}
OUT="$W/out"
mkdir -p "$OUT"

# One run at a time: a slow weekly OSM run must not overlap the daily one.
exec 9>"$W/lock"
flock -n 9 || { echo "another refresh is running" >&2; exit 0; }

case "$MODE" in
  weekly)
    "$HERE/osm.sh" "$W"
    node "$REPO/scripts/ude/build.mjs" "$OUT" --osm "$W"
    ;;
  daily)
    node "$REPO/scripts/ude/build.mjs" "$OUT" --only geofa
    ;;
  *)
    echo "usage: refresh.sh daily|weekly" >&2
    exit 2
    ;;
esac

# Sanity check before anything is published: every file parses and the manifest lists them all.
node -e '
const fs = require("fs");
const m = JSON.parse(fs.readFileSync(process.argv[1] + "/manifest.json", "utf8"));
for (const k of m.kinds) {
  const fc = JSON.parse(fs.readFileSync(process.argv[1] + "/" + k.file, "utf8"));
  if (fc.features.length !== k.count) throw new Error(k.id + ": count mismatch");
}
console.log("ok:", m.kinds.map((k) => k.id + "=" + k.count).join(" "));
' "$OUT"

if [ -n "${UPLOAD:-}" ]; then
  # Data files first, manifest last, so a reader never sees a manifest whose hashes the files do not match yet.
  (cd "$OUT" && bash -c "$UPLOAD" upload ./*.geojson && bash -c "$UPLOAD" upload manifest.json)
fi
