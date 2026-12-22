#!/usr/bin/env bash
# Weekly refresh of the route catalogue (see docs/ruter.md): new OSM extracts,
# GeoFA fetched again, everything rebuilt with change detection. Prints what
# changed. Uploading $OUT is a separate step, so a bad build never goes live
# on its own.
#
#   WORK=/mnt/HC_Volume_107237308/mads/ruter-work [DEM=/path/dhm.vrt] scripts/ruter/refresh.sh
#
# Stops when less than MIN_FREE_GB (default 80) is free under WORK.
set -euo pipefail
cd "$(dirname "$0")/../.."
export WORK=${WORK:-$HOME/dev/ruter-work}
scripts/ruter/osm-extract.sh
node --max-old-space-size=6000 scripts/ruter/build.mjs
cat "${OUT:-$WORK/out}/changes.json"
