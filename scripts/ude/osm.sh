#!/bin/bash
# OpenStreetMap part of the outdoor layers: download the Geofabrik Denmark
# extract (only when it has changed) and pull out the few tags we use with GDAL,
# in the pinned GDAL image the søkort build already uses.
#
#   osm.sh <workdir>   ->  <workdir>/osm-points.geojsonl, osm-areas-as-points.geojsonl, osm-areas.geojsonl
#
# Data © OpenStreetMap contributors, ODbL. Geofabrik's extracts are made for
# downloads like this one (one file, at most daily).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
W=${1:?workdir}
mkdir -p "$W"
PBF="$W/denmark-latest.osm.pbf"
URL=https://download.geofabrik.de/europe/denmark-latest.osm.pbf
UA="kort-mahoje-build (+https://github.com/mahope/kort)"

if [ -f "$PBF" ]; then
  curl -fsSL -A "$UA" -z "$PBF" -o "$PBF.new" "$URL"
  # curl -z writes nothing when the file has not changed.
  if [ -s "$PBF.new" ]; then mv "$PBF.new" "$PBF"; else rm -f "$PBF.new"; fi
else
  curl -fsSL -A "$UA" -o "$PBF.new" "$URL" && mv "$PBF.new" "$PBF"
fi
# The extract's own date, for the manifest.
date -u -r "$PBF" +%Y-%m-%d > "$W/osm-date.txt"

docker build -q -t kort-ddm "$HERE/../soekort/ddm-pmtiles" > /dev/null
run() { docker run --rm -u "$(id -u):$(id -g)" -v "$W:/work" -v "$HERE:/scripts:ro" -e OSM_CONFIG_FILE=/scripts/osmconf-ude.ini -w /work kort-ddm "$@"; }

COLS="name, amenity, leisure, tourism, shelter_type, backcountry, camp_site, drinking_water, description, website, landuse, military, access"
FACILITY="amenity IN ('shelter','drinking_water','water_point') OR leisure = 'firepit' OR tourism IN ('camp_site','wilderness_hut')"

rm -f "$W"/osm-*.geojsonl
run ogr2ogr -f GeoJSONSeq /work/osm-points.geojsonl /work/denmark-latest.osm.pbf -dialect SQLite \
  -sql "SELECT osm_id, $COLS, geometry FROM points WHERE $FACILITY OR leisure = 'dog_park'"
run ogr2ogr -f GeoJSONSeq /work/osm-areas-as-points.geojsonl /work/denmark-latest.osm.pbf -dialect SQLite \
  -sql "SELECT osm_id AS osm_rel_id, osm_way_id, $COLS, ST_PointOnSurface(geometry) AS geometry FROM multipolygons WHERE $FACILITY"
# About 5 m tolerance in degrees; dog parks and Forsvaret's areas stay areas.
run ogr2ogr -f GeoJSONSeq /work/osm-areas.geojsonl /work/denmark-latest.osm.pbf -dialect SQLite \
  -sql "SELECT osm_id AS osm_rel_id, osm_way_id, $COLS, ST_SimplifyPreserveTopology(geometry, 0.00005) AS geometry FROM multipolygons WHERE leisure = 'dog_park' OR landuse = 'military'"
wc -l "$W"/osm-*.geojsonl
