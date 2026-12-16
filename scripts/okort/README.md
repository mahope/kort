# Orienteering pilot

Use Node 22.23+, the app lockfile (including sharp and pmtiles), and the upstream
[Karttapullautin v2.16.1](https://github.com/karttapullautin/karttapullautin/releases/tag/v2.16.1)
source under ~/dev/tools/karttapullautin-2.16.1. Build there with
`cargo +stable build --release --locked --no-default-features`. This is a separate GPL-3
executable. No Finnish shapefiles or code from the renderer are linked into Kort.

From the repo root, with the Datafordeler API key in ~/.config/kort/datafordeler.key (0600):

```sh
node scripts/okort/download.mjs
node scripts/okort/render.mjs
```

The default grid is 25 km² in Rold Skov and 4 km² south of Silkeborg. WORK sets
an absolute scratch/output directory (default ~/dev/okort-out), JOBS the concurrency
(default 2), PULLAUTA the absolute binary path. GRID can name a JSON array of
unique [easting km, northing km] pairs in EPSG:25832. The downloader queries the
[point cloud API](https://datafordeler.dk/dataoversigt/danmarks-hoejdemodel-dhm/dhm-fildownload-punktsky/)
by inset bounds and verifies the 2023 sheet name, LAS signature and catalog length.
GetPointCloudFile currently sends raw LAZ labelled application/zip. WFS requests
use a 5 m bleed to include strokes across boundaries. Hidden stream links and pipes are excluded using synligVandloebsmidte. Only shapes and path
classification are retained. Rerun after interruption. Use a fresh WORK when
changing settings or refreshing data. Never run two writers on the same cell.

## Settings relative to 2.16.1

* yellowheight 1.15 m instead of 0.9 and yellowthresold 0.82 instead of 0.9
  tolerate low crops and scattered high returns on otherwise open fields.
* medianboxsize 7 instead of 9 preserves narrower plantation edges.
* thresold5 0.14 instead of 0.1 needs more low returns under trees over 20 m
  before marking mature stands green.
* contour_interval 2.5 m instead of 5 shows low relief, with 12.5 m index lines.
* output_dxf 0 skips text CAD exports. GeoDanmark paths, roads, fences, buildings,
  streams and lakes are drawn in metres on the georeferenced raster. The CLI's
  --crs option applies only to vectortiles. Raster mode preserves the input CRS.

These are pilot hypotheses, not field-calibrated passability estimates.

## Archive and local preview

```sh
node scripts/okort/pack.mjs --crs EPSG:25832
node scripts/okort/verify.mjs
node scripts/okort/preview.mjs
```

Open the printed Next URL on 127.0.0.1 with
`/?c=56.8000,9.8470,16&s=10000&f=A4&o=p&d=300&l=ok`. The preview starts a
loopback Range server and passes NEXT_PUBLIC_OKORT_URL to Next. Stop with Ctrl+C.
Use a fresh xyz directory for a different grid or new source imagery. The packer
samples UTM at Web Mercator pixel centres (bilinear at z17), assembles lower
zooms from 2×2 tiles and streams PNGs into a PMTiles v3 file in Hilbert order.
Header bounds cover both forests. The cells metadata excludes the intervening
gap. Verify compares every tile byte for byte with the staging PNG via pmtiles.
Publish the archive separately from the app. It must support CORS and HTTP Range.

## National batch (not run)

```sh
export WORK=/mnt/batch/okort-2023 JOBS=3
node scripts/okort/download.mjs --catalog
export GRID="$WORK/denmark.json"
node scripts/okort/download.mjs && node scripts/okort/render.mjs &&
  node scripts/okort/pack.mjs --crs EPSG:25832 && node scripts/okort/verify.mjs
```

The catalog command pages through metadata only. Freeze that list before
splitting it into disjoint JSON batches for multiple machines. Render locally,
retain the sheets, then pack once with the complete grid. Do not mix partial
pyramids at batch boundaries. Budget for millions of files and enough inodes.
A national archive needs a new filename and a different offline policy.

The catalog reported 50,135 sheets on 2026-12-16. Scaling 29 forest sheets
(13.66 GB inputs, 188 MB rendered, 106 MB each for the pyramid and archive)
gives about 23.6 TB input, 325 GB sheets, 183 GB each for PNGs and PMTiles,
or 24.3 TB together plus scratch and filesystem overhead. Allow at least 26 TB
if retaining all LAZ. Staging one batch at a time reduces this substantially.
Measured render CPU was about 36 s/km² plus 1.4 s/km² to pack, about 520
CPU-hours nationwide excluding downloads and verification. Coastal and open
cells may be much smaller. Tune concurrency against RAM, bandwidth and provider
limits before scaling. Single-sheet rendering can interrupt contours and create
vegetation seams. Add buffered neighbours before a national release.
