#!/usr/bin/env bash
# Hiking route relations from Geofabrik country extracts, one country at a time.
#
#   scripts/ruter/osm-extract.sh [cc ...]      default: every country in COUNTRIES below
#
# For each country: download the extract (resumable, md5-checked), keep only
# route=hiking|foot relations with their member ways and nodes, add node
# locations to the ways, and write $WORK/osm/<cc>.opl.gz. The country extract
# is deleted afterwards, so the disk only ever holds one of them.
# Countries with a <cc>.opl.gz younger than MAX_AGE_DAYS are skipped.
# Needs osmium-tool (1.16+), curl and md5sum. No Overpass: one download per
# country and week, as Geofabrik's extracts are meant to be used.
set -euo pipefail

# On agent-worker, set WORK to the data volume (/mnt/HC_Volume_107237308/mads/ruter-work),
# not the system disk. The disk under WORK must keep MIN_FREE_GB free.
WORK=${WORK:-$HOME/dev/ruter-work}
MIN_FREE_GB=${MIN_FREE_GB:-80}
# An extract younger than this is reused, so a rerun after a failure resumes.
MAX_AGE_DAYS=${MAX_AGE_DAYS:-5}
mkdir -p "$WORK/osm" "$WORK/dl"

# Country code and Geofabrik path. Order matters for routes found in two
# extracts: the first country that holds the route complete keeps it.
COUNTRIES=(
  "de europe/germany" "se europe/sweden" "no europe/norway" "fi europe/finland"
  "nl europe/netherlands" "ch europe/switzerland" "at europe/austria"
  "it europe/italy" "fr europe/france" "es europe/spain" "gb europe/united-kingdom"
)

path_for() {
  local cc=$1 entry
  for entry in "${COUNTRIES[@]}"; do
    if [ "${entry%% *}" = "$cc" ]; then echo "${entry#* }"; return 0; fi
  done
  echo "Unknown country: $cc" >&2
  return 1
}

free_gb() { df -BG --output=avail "$WORK" | tail -1 | tr -dc '0-9'; }

extract() {
  local cc=$1 path out pbf url
  path=$(path_for "$cc")
  out="$WORK/osm/$cc.opl.gz"
  if [ -s "$out" ] && [ -z "$(find "$out" -mtime +"$MAX_AGE_DAYS")" ]; then
    echo "$cc: $out is less than $MAX_AGE_DAYS days old, skipped"
    return 0
  fi
  if [ "$(free_gb)" -lt "$MIN_FREE_GB" ]; then
    echo "$cc: less than $MIN_FREE_GB GB free in $WORK, stopping" >&2
    return 1
  fi
  url="https://download.geofabrik.de/$path-latest.osm.pbf"
  pbf="$WORK/dl/$cc.osm.pbf"
  echo "$cc: downloading $url"
  curl -fsSL --retry 5 -o "$pbf.md5" "$url.md5"
  # A complete earlier download (or one fetched by another tool) is reused.
  if [ ! -f "$pbf" ] || [ "$(cut -d' ' -f1 < "$pbf.md5")" != "$(md5sum "$pbf" | cut -d' ' -f1)" ]; then
    curl -fsSL --retry 5 --retry-delay 10 -C - -o "$pbf" "$url"
  fi
  if [ "$(cut -d' ' -f1 < "$pbf.md5")" != "$(md5sum "$pbf" | cut -d' ' -f1)" ]; then
    echo "$cc: md5 mismatch, deleting the download" >&2
    rm -f "$pbf" "$pbf.md5"
    return 1
  fi
  echo "$cc: filtering route relations"
  # tags-filter keeps the members of matching relations (also nested route
  # relations); add-locations-to-ways drops the untagged nodes it inlined.
  osmium tags-filter --overwrite -o "$WORK/dl/$cc.routes.pbf" "$pbf" r/route=hiking,foot
  osmium add-locations-to-ways --overwrite -o "$WORK/dl/$cc.loc.pbf" "$WORK/dl/$cc.routes.pbf"
  osmium cat -f opl,locations_on_ways=true,add_metadata=false "$WORK/dl/$cc.loc.pbf" -t relation -t way | gzip -6 > "$out.part"
  # The file date of the extract, for updatedAt and change detection.
  osmium fileinfo -g header.option.osmosis_replication_timestamp "$pbf" > "$WORK/osm/$cc.timestamp" || true
  mv "$out.part" "$out"
  rm -f "$pbf" "$pbf.md5" "$WORK/dl/$cc.routes.pbf" "$WORK/dl/$cc.loc.pbf"
  echo "$cc: $(du -h "$out" | cut -f1) written"
}

if [ $# -eq 0 ]; then
  set -- $(for e in "${COUNTRIES[@]}"; do echo "${e%% *}"; done)
fi
for cc in "$@"; do extract "$cc"; done
