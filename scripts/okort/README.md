# Orienteering maps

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
an absolute scratch/output directory (default ~/dev/okort-out), JOBS the download concurrency
(default 2), PULLAUTA the absolute binary path. GRID can name a JSON array of
unique [easting km, northing km] pairs in EPSG:25832 or triples with fileSizeInBytes. The downloader queries the
[point cloud API](https://datafordeler.dk/dataoversigt/danmarks-hoejdemodel-dhm/dhm-fildownload-punktsky/)
by inset bounds and verifies the 2023 sheet name, LAS signature and catalog length.
SHEET_IDS can name an absolute path to a JSON object mapping `<north>_<east>` to the
catalogue's file id (`--catalog` writes it as `denmark-ids.json`). For sheets with a known
size the downloader then skips the per-sheet lookup, which fails with HTTP 500 when many
workers query it at once. The map is trusted: on that path only the LAS signature and
size are checked, not the sheet name. Failed requests are retried with exponential
backoff and jitter (ATTEMPTS, default 9, two to six minutes in total), honouring a
Retry-After given in seconds. Client errors other than 408 and 429 are not retried, and
an invalid body (LAZ or WFS) gets two more tries.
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

## OpenStreetMap paths

GeoDanmark misses many small forest paths. In 25 km² of Rold Skov OSM had about
31 km of `highway=path` and 4 km of bridleways more than 10 m from any GeoDanmark
centre line, while tracks were almost all in GeoDanmark already. The renderer
therefore draws optional `<north>_<east>.osm.json` beside the WFS files: paths,
footways, bridleways and steps as GeoDanmark paths, tracks a little wider. OSM
lines within 8 m of a GeoDanmark road or path are masked out, so GeoDanmark wins
and nothing is drawn twice. Without the files the output is unchanged.

```sh
ogr2ogr -f GeoJSON -t_srs EPSG:25832 -lco COORDINATE_PRECISION=2 -lco RFC7946=NO \
  -where "highway IN ('path','footway','bridleway','track','steps')" -select highway \
  stier.geojson denmark-latest.osm.pbf lines
BLOCKS="$WORK/blocks.json" node scripts/okort/osm.mjs stier.geojson 6290_550 ...
```

Use the [Geofabrik Denmark extract](https://download.geofabrik.de/europe/denmark.html)
(GeoJSONSeq is always WGS 84, so use GeoJSON). osm.mjs writes
`$WORK/wfs/<block>/<north>_<east>.osm.json` for each target sheet (+5 m), so a
whole country can be split once and kept per block. The renderer reads
`$WORK/<block>/data/<north>_<east>.osm.json` (the block WORK block.mjs uses,
beside the LAZ and WFS files), so copy them in before rendering:

```sh
mkdir -p "$WORK/6290_550/data" && cp "$WORK"/wfs/6290_550/*.osm.json "$WORK/6290_550/data/"
```

A sheet without the file renders without OSM paths, and nothing warns about it.
The data is © OpenStreetMap contributors under the ODbL; the credit in the PDF,
in `dataSources.ts` and in NOTICE.md says so, and the map attribution links to
openstreetmap.org/copyright.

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
zooms from 2×2 tiles and streams the tiles (PNG, or WebP with TILE_FORMAT=webp, see
[Tile format](#tile-format)) into a PMTiles v3 file in Hilbert order.
Header bounds cover both forests. The cells metadata excludes the intervening
gap. Verify compares every tile byte for byte with the staged tile via pmtiles.
Publish the archive separately from the app. It must support CORS and HTTP Range.

## Neighbour rendering

Use a fresh WORK for new inputs. Put LAZ files in `$WORK/data/<north>_<east>.laz`
and GeoDanmark JSON for the requested cells beside them. Set GRID to just the
requested cells. The renderer includes available immediate neighbours, including
diagonals, and only publishes requested cells. A missing neighbour is indistinguishable
from ocean in standalone mode. Use the planner and worker for complete input checks.

Karttapullautin 2.16.1 reads LAS bounds, builds overlap dependencies and then drops
existing output targets (`src/plan.rs`). Empty `out/<id>.png` markers in disposable
scratch leave ring files available as sources. Batch extraction adds 127 m
(`src/constants.rs`, `src/process.rs`). Each 2 × 2 group shares decompression.
Two renderer threads crop to LAS bounds and write `<id>_depr.png` and its PGW.
We remove the two extra canvas pixels, position the raster by its pixel centre,
overlay WFS and publish `sheets/<id>/map.png` (2400²) with `map.pgw` (EPSG:25832).
Inspect remaining edge differences with the [national study](../../docs/research/2026-12-okort-national.md).

## Plan from metadata only

Use the full catalogue even for a single test block. The following commands do
not download LAZ or run workers. Keep each frozen plan in its own workspace.

```sh
export WORK="$HOME/okort-plan" KEY_FILE="$HOME/.config/kort/datafordeler.key"
node scripts/okort/download.mjs --catalog
node scripts/okort/blocks.mjs "$WORK/denmark.json" > "$WORK/blocks.json"
node scripts/okort/blocks.mjs "$WORK/denmark.json" 2 > "$WORK/test.json"
node scripts/okort/blocks.mjs "$WORK/denmark.json" 10 54000000000 > "$WORK/fit.json"
```

The planner requires sized triples. Refresh legacy pair lists with --catalog.
IDs name the southwest kilometre in north_east order. Each JSON entry includes
size, target sheets, distinct touching ring sheets, total LAZ bytes, requiredBytes
and cpuSeconds (the original 36 s/sheet baseline, excluding extra neighbour work).
The optional byte limit subdivides oversized 10 km blocks into 5 km blocks once.
Check requiredBytes again. Route remaining exceptions to larger disks.
Never combine plans by ID. Different sizes can share an origin.

## One Linux worker

On a fresh Ubuntu 24.04+ checkout run `scripts/okort/worker-setup.sh` as the
worker account with sudo or as root. It installs OS tools, Node if needed, the
locked Sharp graph only and a checksum-pinned separate GPL renderer. Provision
the key file with mode 0600 and copy the chosen JSON plan. For the 2 km example:

```sh
export WORK="$HOME/okort-test" BLOCKS="$HOME/okort-plan/test.json"
export KEY_FILE="$HOME/.config/kort/datafordeler.key"
unset UPLOAD
node scripts/okort/block.mjs 6294_550
```

JOBS defaults to eight downloads. Each process owns `$WORK/<id>`. Allow a single
writer per block. Stop the whole process group before restarting. Retry the same
command with unchanged inputs. Incomplete transfers restart per file. Completed
LAZ are checked by size and LAS signature. Only targets request the five WFS
layers. Verified outputs skip rendering. A failed stage leaves LAZ for retry.
The worker publishes the complete block manifest without replacing an existing
plan. It atomically updates metrics.json after each successful stage. A retry
keeps the previous disk peak and timings for reused downloads and renders.
Disk samples can miss files renamed or removed during measurement. Other
sampling errors are reported after the running command exits. A retry clears
the private batch directory even when all sheets are complete.
Successful verification and optional upload leave the sheet pairs, WFS cache,
block manifest and metrics.json and remove only the planned LAZ files.

UPLOAD is a trusted shell command executed inside the block directory with
BLOCK_ID set. For example, `export UPLOAD='rsync -a sheets/ storage:/srv/run-01/sheets/'`.
Use SSH agent authentication and a verified host key. Keep secrets out of the
command. Require a zero exit only after durable transfer. Retries can repeat
an upload. Without UPLOAD the local sheets are the only copy.

## DTM fallback (no point cloud)

Datafordeler closed point-cloud downloads from 18 Dec 2026 to late January 2027.
Its raster downloads of DHM Terræn (0.4 m, CC BY 4.0) still work, so the remaining
blocks can be rendered from the terrain model alone. Such sheets have contours,
knolls, cliffs and the GeoDanmark overlay but no vegetation: a DTM has only ground,
which Karttapullautin 2.16.1 would count as open land everywhere. `SOURCE=dtm`
therefore raises `yellowthresold` to 9 in the renderer, leaving a white background.
Label these sheets "uden vegetation" wherever they are shown, and replace them
with point-cloud sheets when those exist.

```sh
export WORK="$HOME/okort-dtm/6290_550" GRID="$WORK/inputs.json" BLOCKS="$HOME/okort-plan/blocks.json"
node scripts/okort/dtm.mjs --catalog      # Terræn tiles for the GRID's extent
node scripts/okort/dtm.mjs --tiles        # $WORK/dtm/<north>_<east>.tif
node scripts/okort/dtm.mjs --wfs 6290_550 # $WORK/wfs/<block>/<north>_<east>.<layer>.json
node scripts/okort/dtm.mjs --laz          # $WORK/data/<north>_<east>.laz, needs PDAL
```

GRID lists the block's sheets and ring. `--laz` turns every cell centre into a
single-return ground point (class 2) with PDAL (`PDAL` may name a wrapper, for
example a container that mounts WORK), so the unmodified batch reads it. A 1 km
tile becomes about 3 MB of LAZ in seven seconds. `--wfs` asks for each layer once
per block (+5 m) and splits the result into per-sheet files in the layout
download.mjs uses. The split is by bounding box, so a sheet may carry a few more
features than a per-sheet request would return; the renderer clips them. A box
the server does not return in full is split in four.
Copy them into `data/` beside the LAZ. `--block <id>` prints the BLOCKS entry
re-planned with the LAZ sizes, which lets block.mjs accept the staged inputs.
Then render with `OFFLINE=1 SOURCE=dtm`: OFFLINE never reads the key and fails
instead of downloading anything that is missing.

`--catalog`, `--tiles` and `--wfs` go through `fetch.mjs`, whose limits come from
the shutdown of our first user on 18 Dec 2026 and are not tuning knobs: new
requests start only between 22:00 and 04:45 Copenhagen time and any transfer
still running at 05:00 is aborted, at most two are in flight (JOBS ≤ 2),
CALLS_PER_MIN defaults to 20 (≤ 60) and every body, JSON included, counts
towards MAX_MBPS for the whole process (default and ceiling 4 MB/s). Every 429
or 5xx halves the request rate for the rest of the run, and a 401/403 aborts
every open request at once. Exit code 3 means 401/403 or an unreadable key file: stop everything and alert a
human. Exit code 4 means the window closed; rerun the next night. The catalogue
must name 1 km GeoTIFFs (`…_1km_<north>_<east>.tif`); cells without a tile
(open sea) are skipped like a missing neighbour.

## Vegetation from the surface model

Prototype, December 2026. DHM Overflade (the surface model, 0.4 m, 2023, CC BY 4.0)
minus DHM Terræn gives the height of whatever stands on the ground: trees,
bushes, crops, buildings. That can bring back the vegetation the DTM fallback
lacks, until the point cloud is downloadable again.

`dsm.mjs --laz` turns the two rasters into a synthetic point cloud that the
unmodified Karttapullautin batch renders with the same `pullauta.ini`. Per
0.8 m cell (`STEP`) it writes one ground point (class 2) at the mean DTM height.
Where the canopy (highest DSM minus mean DTM) is at least 0.5 m (`MIN_HEIGHT`),
it also writes a first return of two at the canopy top (class 3, 4 or 5). It
writes nothing where the DTM has no data. In `vegetation.rs` that becomes:

* open land: every point is ground or lower than `yellowheight` (1.15 m), so
  the yellow ratio is 1 and the cell is yellow;
* vegetation from 1 to 3.4 m (`zone1`, `zone2`) and young stands from 3.4 to
  5.5 m under an 8 m roof (`zone3`): green hits, so the cell is green;
* taller canopy: only "high" hits and a ground return of one in two, so the
  cell is neither yellow nor green but white.

Buildings are not vegetation. GeoDanmark `bygning` polygons
(`$WORK/data/<n>_<e>.bygning.json` or `$WORK/wfs/<block>/…`, from
`dtm.mjs --wfs`) are rasterised at pixel centres, grown by 1.2 m for roof
overhang and counted as bare ground. A sheet without a building file is still
converted, but the log line says `NO BUILDING MASK`. A sheet that already has
`data/<n>_<e>.laz` (or `.empty`) is skipped with a `skip` line, so a DTM-only
`.laz` from `dtm.mjs --laz` is never mistaken for a DSM sheet: use a fresh
`WORK` or delete it. A missing DTM or DSM tile gives a `WARN` line and a hole.
`STEP` must be a whole multiple of the tiles' pixel size, which is read from
the GeoTIFF, not assumed to be 0.4 m. The output is LAS 1.2,
point format 1. With `PDAL` set as for `dtm.mjs` it is compressed to LAZ;
without it, it stays uncompressed under the `.laz` name, which 2.16.1 reads too
(`las` decides by header), at 52–87 MB per km². `dsm.mjs --raster` writes the
plain canopy classes (open < 0.5 m, low 0.5–3 m, forest > 3 m) as a 0.8 m PNG for
statistics. Neither mode uses the network.

`dsm-fixture.mjs` builds a synthetic 3 × 3 km area (field, 18 m forest, 2 m
scrub, 4.5 m plantation, a 9 m building), so the chain can be checked without
data:

```sh
export WORK="$HOME/okort-dsm-fixture" GRID="$HOME/okort-dsm-fixture/grid.json"
node scripts/okort/dsm-fixture.mjs && node scripts/okort/dsm.mjs --laz
GRID=<(echo '[[600,6000]]') node scripts/okort/render.mjs   # sheets/6000_600/map.png
```

On 2.16.1 the centre sheet renders as expected: the field yellow, the forest
white, the scrub dark green, the plantation light green, and the building black
on yellow, not as forest. Converting one of the synthetic (uncompressed) sheets
takes about 0.3 s.

### Pilot on block 6290_550

Fetch the surface model the same way as the Terræn tiles: same key, same night
window, same limits. Reuse the DTM pilot's Terræn tiles and WFS instead of
downloading them again. `DTM_DATASET=Overflade` writes to `dsm-catalog.json`
and `dsm/`, and `--catalog` fails if the catalogue returns no 1 km tiles, which
is what an unknown data set name looks like. Check the name with `--catalog`
first; it has not been confirmed against Datafordeler yet.

```sh
export WORK="$HOME/okort-dsm/6290_550" GRID="$HOME/okort-dtm/6290_550/inputs.json"
mkdir -p "$WORK/data" && ln -s "$HOME/okort-dtm/6290_550/dtm" "$WORK/dtm"
DTM_DATASET=Overflade node scripts/okort/dtm.mjs --catalog
DTM_DATASET=Overflade node scripts/okort/dtm.mjs --tiles    # $WORK/dsm/<north>_<east>.tif
cp "$HOME"/okort-dtm/6290_550/wfs/6290_550/*.json "$WORK/data/"
node scripts/okort/dsm.mjs --laz
GRID=targets.json node scripts/okort/render.mjs  # JSON of the 100 target sheets; no SOURCE=dtm
node scripts/okort/dsm-compare.mjs "$WORK/sheets" <pilot images> <out>
```

`dsm-compare.mjs` builds the comparison page: point cloud, surface model and
DTM only, for the whole block and the five sheets of the DTM pilot. It links the
point-cloud and DTM images from `../okort-dtm-pilot/`, so the output can be
published beside the DTM pilot as `okort-dsm-pilot/`. Its table comes from
`vegscore.mjs`. That script classes every pixel as white, yellow or green by
Karttapullautin's colours (contours, roads and water do not count) and reports
the share that matches the point-cloud render, per pixel and by majority over
10 × 10 m cells.

Baseline, DTM only against the point cloud on block 6290_550 (pilot images,
pixel / 10 m cell): whole block 11 % / 14 %, sheets 6294_551 41 %, 6295_553
46 %, 6296_550 36 %, 6292_556 4 %, 6298_558 3 %. The point-cloud block is 66 %
yellow, 24 % green and 11 % white, and the DTM map is all white, so the
baseline only measures how much of the block is white forest.

What to expect: the surface model sees only the top of the vegetation. Open
land against forest, forest edges, hedgerows, clearings, scrub and young
plantations should come out close to the point cloud. Green under a closed
canopy cannot: in the point cloud that is undergrowth seen through gaps (low
returns under tall trees, `thresold5`). On the surface model, mature forest is
white whether or not it is passable. Leaf-off scanning and the 0.4 m DSM's
highest-hit rule may also leave thin deciduous crowns lower than they are. Vegetation from 0.5 to 1.2 m (heather, tall grass) can trigger
the undergrowth marking (`undergrowth=0.35`), as low returns do in the point
cloud; `MIN_HEIGHT=1.2` turns that off. The
thresholds are pilot hypotheses, like the rest of `pullauta.ini`. If the
pilot is good enough to use, label these sheets in the app, the PDF,
`dataSources.ts` and NOTICE.md as vegetation from the surface model, not
"uden vegetation", and keep replacing them with point-cloud sheets.

## Central pack

On a separate machine use the full app lockfile (`npm ci --ignore-scripts`).
Collect all blocks into one run-specific sheets directory, with no block level
between sheets and the cell ID. Freeze the inputs before starting. Set GRID to
exactly the cells whose `sheets/<north>_<east>/map.png` is present (the packer
reads every one). Use a fresh xyz directory.

Point-cloud sheets always win. Fill only the cells that still lack one with DTM
sheets (block tars carry `source.json` with `"vegetation": false`) and list
those cells as `[east, north]` pairs in a JSON file named by `DTM_CELLS`, for
both pack and verify. The app shows an "uden vegetation" note in the legend
when the map centre is on such a sheet, and the PDF adds the same note when the
print touches one. Rebuilding after more point-cloud blocks shrinks the list,
which replaces the DTM sheets.

```sh
export WORK=/srv/run-01 GRID=/srv/run-01/grid.json ARCHIVE=okort-2023.pmtiles TILE_FORMAT=webp
node scripts/okort/pack.mjs --crs EPSG:25832
node scripts/okort/verify.mjs
```

z17 renders in worker threads (JOBS, default up to 8; each holds about 200 MB
of decoded sheets, so use 3–4 on a shared machine). JOBS also sizes libuv's
thread pool (`threads.mjs`), which caps how many sharp encodes run at once; an
explicit UV_THREADPOOL_SIZE wins. Lower zooms are assembled
from 2×2 children. The packer checks dimensions and hashes the ordered inputs
before reusing staged tiles. It shards xyz by groups of 4096 Hilbert IDs.
Verification compares every staged tile with the PMTiles reader. Legacy flat pilot
staging remains readable by verify. Do not publish a national archive through
the pilot's whole-archive offline download.

### Tile format

`TILE_FORMAT` (pack and verify alike) is `png` (default) or `webp`. PNG output
is byte-identical to archives packed before the option existed, so the pilot can
be rebuilt exactly. `webp` is lossless WebP with libwebp's near-lossless
preprocessing (`nearLossless: true, quality: 60, effort: 6`): each colour
channel may move by at most a few levels, alpha stays exact, and the archive is
about half the size. `WEBP_EFFORT` (0-6, default 6) trades CPU for size: 6 is
about 170 ms per tile, 4 about 100 ms for roughly one percentage point more.
The header's tile type is WebP and the metadata gains
`"format": "webp"`; the app reads both types.

The whole pyramid is still built from lossless PNG staging. Only after the last
zoom level is staged is each PNG encoded once to WebP and replaced, so lower zooms
never decode an already near-lossless child and the error does not compound.
A resumed run skips tiles already encoded. The digest of the inputs includes
the encoder settings, so PNG and WebP runs never share a staging area.

Measured on block 6160_520 (100 sheets, 4,694 tiles, JOBS=8), colours compared
premultiplied by alpha:

| | PNG | WebP near-lossless 60 |
|---|---|---|
| archive | 203.4 MB | 104.0 MB (51 %) |
| max channel difference per zoom (z8–z17) | 0 | 2.0–3.98 |
| mean channel difference per zoom | 0 | 0.01–0.62 |
| alpha changed on fully transparent or opaque pixels | – | 0 |
| pack CPU time (user) | 114 s | 897 s |

Encoding costs about 170 ms CPU per tile at effort 6 (effort 4: about 100 ms
for one percentage point more), so a national repack needs roughly 0.17 s ×
tiles / JOBS extra wall time. Why near-lossless and not lossy: on 200 random
tiles of the 2026-12 archive lossless WebP gave 74 % of PNG, near-lossless 60
gave 52 % with at most 4 levels of difference (PSNR 51.9 dB), while lossy WebP
q95 (31 %, edges blurred, max 119) and AVIF q90 (32 %, max 40) soften the thin
lines an orienteering map is made of.

### High-DPI screens

MapLibre picks a raster source's tile zoom from CSS pixels, so on a 2× screen
each pixel of a 256 px tile fills 2×2 device pixels and the o-map looks soft,
although the sheets (2,400 px per km, about 0.42 m/px) hold more detail than
z16 shows. On screens with `devicePixelRatio` ≥ 1.5 the app therefore adds a
second source over the same archive declared with 128 px tiles, which makes
MapLibre fetch one zoom level deeper (`okortScreenLayers` in
`src/lib/map/okort.ts`). It is only drawn from view zoom 15, with a half-level
overlap below so zooming across never shows an empty map, and not when the
browser asks to save data (`navigator.connection.saveData`). Above zoom 15.5
both sources fetch z17 and overzoom, so there is no gain or cost. The PDF
renders at `pixelRatio: 1` at print resolution and keeps 256 px tiles.

Measured with `tests/e2e/okort-retina.mjs` at Silkeborg Vesterskov on a 2×
screen, cold cache, 10 Mbit/s and 40 ms RTT: archive requests, bytes and
median time until the archive requests stop, before → after.

| view zoom | phone 390×844 | desktop 1366×900 |
|---|---|---|
| 13 | 19, 2.6 MB, 3.6 s → unchanged | 24, 3.5 MB, 4.1 s → unchanged |
| 14 | 19, 2.4 MB, 3.3 s → unchanged | 29, 3.8 MB, 4.4 s → unchanged |
| 14.75 (overlap) | 19, 1.7 MB, 2.6 s → 65, 4.7 MB, 5.0 s | 34, 3.8 MB, 4.3 s → 145, 10.9 MB, 10.2 s |
| 15 | 12, 1.1 MB, 2.3 s → 36, 2.2 MB, 2.9 s | 29, 3.1 MB, 3.7 s → 76, 4.6 MB, 5.2 s |
| 16.5 | 10, 0.4 MB, 1.7 s → unchanged | 20, 1.0 MB, 2.1 s → unchanged |

Using the deeper level on every zoom cost 1.5× (phone) and 2.5× (desktop,
10.9 MB) at zoom 13 for little visible gain, and starting at zoom 14 put the
search's landing zoom and an overlap band at 1.9×–3.1× on the desktop, hence 15.
A cold load inside the overlap band is the worst case; zooming in through it
already has the 256 px tiles.

### Metadata

`cellRuns` lists the covered cells as runs along each row, `[east, north, count]`
for cells east … east + count − 1 (`cellruns.mjs`); `dtmCellRuns` does the same
for the DTM cells. For 17,740 cells that is 1.6 KB gzipped instead of 40 KB as
pairs. `blocks` (from the JSON file named by MANIFEST) records the render ID and
the point-cloud and DTM blocks that went in. Readers accept the pilot's `cells`
and `dtmCells` pairs too (`cellKeys` in `src/lib/map/okort.ts`).

### Incremental mode

Sheets, staging and archive are each about the size of the sheets (a PNG archive
is about 1.02 × the sheet PNG bytes, 1.5–2 MB per km²; WebP about half that), so a
one-shot run needs three times the sheets. The PNG staging is at its largest before
the WebP encode starts shrinking it. Incremental mode needs a little more than one:

- `DELETE_SHEETS=1` deletes each sheet once every z17 chunk up to its last use
  is staged.
- `DELETE_STAGING=1` deletes each staged tile as soon as it is copied into the
  archive and writes `<archive>.tiles.json` (tile count and SHA-256 over all tile
  bytes in ID order). verify then walks the directories itself, reads every tile
  through the PMTiles reader and compares count and digest.
- `MIN_FREE_GB=n` aborts as soon as the volume has less than n GB free. It is
  checked before the first tile, every 256 tiles at every zoom and every 4,096
  tiles while writing the archive, so other jobs filling the volume mid-level are
  caught too. Each check also reserves 64 MB per 256-tile portion still in
  flight (one per worker), so the writes after a check stay above the floor.

Both delete modes need an empty xyz directory: a crashed run starts again from
the block tars. The output is byte-identical to a one-shot run.

### Hosting and weekly repack

Archives live in the Hetzner Object Storage bucket `mahope-okort-tiles` (nbg1),
readable by object name without credentials (bucket policy `s3:GetObject` only;
listing is refused), with CORS for GET/HEAD and HTTP Range:
`https://mahope-okort-tiles.nbg1.your-objectstorage.com/okort-<YYYYMMDD>-<hash>.pmtiles`.
The hash is the first six hex digits of the SHA-256 over the block list and tar
sizes, so a new archive name means new inputs. Archives are immutable and never
overwritten. `okort-<id>.json` beside each archive holds its block manifest, and
`latest.json` names the newest archive (no-cache). The previous archive stays
until the app has switched.

A weekly job on the render coordinator (Sunday 01:00 UTC) lists the finished
point-cloud and DTM block tars, stops if the set matches `latest.json` (read
with the key; an unreadable or malformed `latest.json` stops the run with an
alert, only a missing one counts as the first publication), and
otherwise unpacks them one tar at a time, packs in incremental mode with an
80 GiB floor, verifies, uploads multipart (64 MiB parts) and compares the
bucket's ETag with the MD5 of the local parts before writing `latest.json`. A
failure leaves `latest.json` alone and raises an alert. The coordinator script
and its credentials are kept outside this repository.

