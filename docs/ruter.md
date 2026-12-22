# Route catalogue (Ruter)

Ready-made routes for the map: Danish routes from GeoFA and waymarked hiking
trails abroad from OpenStreetMap. The pipeline in `scripts/ruter` builds static
files; the web app (`src/lib/ruter`, the *Ruter* panel, `/ruter/<country>/<slug>`)
and later the phone app (mahope/kort-app) read the same files.

## Sources

| Source | What | Licence and credit |
|---|---|---|
| GeoFA, table `fkg.t_5802_fac_li` (Facilitet linje), SQL API `https://geofa.geodanmark.dk/api/v2/sql/fkg` | Danish routes registered by municipalities, the Danish Nature Agency and others. Types (`rute_ty_k`): 5 hiking and 11 recreational path → `hiking`, 2 and 6 → `running`, 3 `cycle`, 4 `mtb`, 8 `riding`, 9 `paddle`. Skiing, car, diving and "other" are left out. Only status 3 (in force) or 0 (unknown); drafts, proposals and cancelled routes are not published | CC BY 4.0 ([GeoDanmark terms](https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/): "credit GeoDanmark by writing "@geodanmark", linking to this page") plus the registering body (`cvr_navn`) |
| OpenStreetMap route relations via [Geofabrik](https://download.geofabrik.de/) country extracts | `type=route|superroute`, `route=hiking|foot`, `network=iwn|nwn|rwn|lwn`, with a name or ref. Not `state=proposed|disused|abandoned`, not `network:type=node_network|basic_network` (legs between numbered junctions, e.g. 59,000 in the Netherlands) | ODbL; the route files are a derivative database. Credit "© OpenStreetMap-bidragydere" |

The anonymous GeoFA API only returns rows marked public. Two columns hold
personal data (`bruger_id`, often a person's name, and `kontak_ved`, mail or
phone): `scripts/ruter/geofa-client.mjs` refuses to select them, and a test checks it.
Only the short description (`beskrivels`) is used, never the long HTML text.

Looked at and left out: **Copernicus DEM** (would give climb abroad). The public
GLO-30 is offered under a licence whose text (ESA CCM licence, 2025 PDF on
dataspace.copernicus.eu) restricts some users to non-commercial use; the terms
are unclear for us, so it is not used.

## Data model

One route (`scripts/ruter/model.mjs`, `finishRoute`):

| Field | |
|---|---|
| `id` | `geofa-<objekt_id>` or `osm-r<relation id>`; stable. Unique with the country: the key `<country>/<id>` |
| `slug` | name slug + a stable piece of the id (`gudenaastien-3d34101c`, `kungsleden-r1657661`), so slugs never collide or change when another route appears |
| `name`, `kind`, `network`, `country` | OSM: a short `ref` not in the name goes in front ("GR 20 …") |
| `lengthKm` | from the geometry (0.1 km) |
| `ascentM`, `descentM`, `elevationSource` | `dem` (terrain model), `osm` (the relation's `ascent` tag) or null = not known |
| `loop` | the source's flag (GeoFA `rundtur`, OSM `roundtrip`) or one line ending within 250 m of its start |
| `start`, `bbox` | first point; [w, s, e, n] |
| `source`, `sourceUrl`, `owner`, `description`, `link` | `owner`: GeoFA's registering body, OSM `operator` |
| `updatedAt` | GeoFA `systid_fra`; OSM: the build date when the route last changed (extracts have no per-route date) |
| `gaps`, `complete` | pieces minus one; false when members were missing from the extract (part of a cross-border route) |

OSM relations are assembled from their way members (`chainWays` in `osm.mjs`):
child relations are followed (E-paths made of stages), side roles
(alternative, excursion, approach …) are skipped, unsorted and reversed ways are
joined on shared end nodes, and real gaps stay separate lines.

A relation in several extracts is kept in the country where it is longest; if
that copy is incomplete, copies of at least 20 km stay in their countries too,
so a long international trail has its part in each country.

## Output files

Under one base URL (`NEXT_PUBLIC_RUTER_URL`, default `https://tiles.mahoje.dk/ruter`):

| File | |
|---|---|
| `manifest.json` | format version, countries with count, km, bbox, index file and source, credits |
| `ruter.pmtiles` | vector tiles, layer `ruter`, zoom 3-13, attributes `id` (`<country>/<id>`), `kind` and `net` (positions in the manifest's `kinds`/`networks`). International routes from zoom 3, national 5, regional 7, local 9 |
| `<cc>/index.json.gz` | search index: `fields` once, one array per route, owners listed once (`buildIndex`) |
| `<cc>/r/<id>.geojson` | the route: one Feature with all fields, `credit`, `profile` ([km, m] or null) and the full geometry (simplified 2 m) |
| `<cc>/r/<id>.gpx` | GPX 1.1, one track, one segment per piece, the credit in the metadata |
| `<cc>/hashes.json`, `changes.json`, `stats.json` | change detection between runs and counts |

The format version is `v: 1` in every file; the app refuses other versions.

### Numbers (build of 21 Dec 2026)

| Country | Routes | km | Source |
|---|---:|---:|---|
| Denmark | 6,109 (hiking 4,155, cycle 1,019, riding 286, MTB 284, paddle 194, running 171) | 63,835 | GeoFA |
| Germany | 35,064 | 493,262 | OSM |
| Italy | 33,354 | 279,336 | OSM |
| France | 13,307 | 289,643 | OSM |
| Austria | 11,051 | 117,742 | OSM |
| Switzerland | 9,011 | 49,065 | OSM |
| Spain | 6,187 | 151,615 | OSM |
| Netherlands | 5,772 | 79,172 | OSM |
| Great Britain | 4,786 | 98,640 | OSM |
| Sweden | 3,438 | 60,878 | OSM |
| Norway | 2,944 | 52,478 | OSM |
| Finland | 702 | 10,675 | OSM |
| **Total** | **131,725** | **1,746,341** | |

Sizes: `ruter.pmtiles` 204 MB, indexes 6.3 MB gzipped in all (Denmark 0.37 MB),
route files 2.6 GB (131,725 GeoJSON + as many GPX). Climb is known for 17,929
foreign routes (OSM `ascent` tag) and none in Denmark until the DHM step runs.

## Running it

Needs Node 22+, `osmium-tool` 1.16+, `tippecanoe` 2.49+ (writes PMTiles when the
output name ends in `.pmtiles`), `curl`, and GDAL only for climb.

```sh
export WORK=/mnt/HC_Volume_107237308/mads/ruter-work   # agent-worker data volume; extracts, caches, output in $WORK/out
scripts/ruter/osm-extract.sh            # one country at a time; PBF deleted after filtering
node --max-old-space-size=6000 scripts/ruter/build.mjs   # [--countries dk,de] [--cached] [--no-tiles]
```

The extracts need about 5 GB of disk at a time (France and Germany are the
largest downloads, 4-5 GB each, deleted after filtering); the filtered
`<cc>.opl.gz` files are 0.65 GB together. `osm-extract.sh` stops when less
than `MIN_FREE_GB` (default 80) is free under `WORK`, so keep `WORK` on the
data volume, not the system disk (the default `~/dev/ruter-work` is only for
small test runs, with `MIN_FREE_GB` set lower). A full build takes about 4 minutes and
5 GB of RAM. `--cached` reuses the last GeoFA download.

`--countries` is for test runs only: `manifest.json` and `ruter.pmtiles` then
hold only the chosen countries. Never upload the output of a partial run, or
the other countries disappear from the map, the route pages and the sitemaps.

`scripts/ruter/refresh.sh` is the weekly run: new extracts (an extract younger
than 5 days is reused, so a rerun resumes), GeoFA fetched again, everything
rebuilt, `changes.json` printed. Route files that did not change are not
rewritten, and removed routes' files are deleted, so a sync only moves changes.

### Climb (Højde)

`DEM=<raster> node scripts/ruter/build.mjs` samples every 25 m with GDAL's
`gdallocationinfo` (countries in `DEM_COUNTRIES`, default `dk`) and stores
climb, descent and a profile; unchanged routes keep last run's values. For
Denmark the raster should be DHM Terræn, for example a VRT over Datafordeler
GeoTIFF tiles fetched with the key (`scripts/okort/dtm.mjs` has the download).
Dataforsyningen's keyless DHM services closed on 26 Nov 2026, so this step was
**not run** for the first build: Danish routes have no climb yet, and the climb
filter only appears when some loaded routes have it.

## Hosting proposal

Nothing has been installed. Suggested, like the other files on `tiles.mahoje.dk`:

1. Put the output under the `kort-tiles` nginx (`/opt/kort-tiles/html/ruter/`),
   which already sends CORS and answers range requests for PMTiles. Add MIME
   types and compression for the text files:

   ```nginx
   types { application/geo+json geojson; application/gpx+xml gpx; application/json json; application/octet-stream pmtiles gz; }
   gzip on; gzip_types application/geo+json application/gpx+xml application/json;
   ```

   The indexes are stored gzipped and the app unpacks them itself, so no
   `Content-Encoding` header is needed for `.json.gz`.
2. Publish in an order where readers never see an index pointing at missing files:
   route files first (`rsync -a --checksum out/ host:/opt/kort-tiles/html/ruter/`
   without `--delete`), then `ruter.pmtiles` as `.ny` + `mv`, then `manifest.json`
   last, then a second `rsync --delete` to remove routes that are gone.
3. Run `refresh.sh` weekly on agent-worker (osmium and tippecanoe there) and the
   upload from the same job. If the route files outgrow the main node's disk
   (2.6 GB now, more with more countries), move `r/` to an object storage bucket
   like the orienteering archives and proxy `/ruter/` to it from `tiles.mahoje.dk`.

The app's server reads the manifest, indexes and route files for the route
pages, `/ruter`, the sitemaps and the GPX download (cached for a day), so the
base URL must be reachable from the app container too.

Readers ask for an index as `<cc>/index.json.gz?v=<generated>`, with `generated`
from the manifest. Cloudflare in front of the host keeps a 404 for a day, so an
index requested before its first upload would otherwise look missing long after it
is there (#151). Other readers of these files (the phone app) should do the same.

The route sitemaps (`/ruter/sitemap/<cc>.xml`) exist for every country in the
code's list (`CATALOGUE_COUNTRIES` in `src/lib/ruter/present.ts`), whether the
data is uploaded or not; a country that is not in the manifest gives an empty
sitemap. They are rendered per request, so a build works without the catalogue.
The server keeps each country's parsed index in memory until the manifest has a
new `generated`: Next's data cache takes at most 2 MB per entry, and the German
index is larger. Next therefore logs "items over 2MB can not be cached" when it
reads that index, normally once per server start and catalogue build for the
sitemaps and once for the route pages (Next loads the module separately for each).
If the manifest or a listed index cannot be read, the sitemap answers 500 and
the error is in the server log; it is never cached as empty. `robots.txt` lists
those in the live manifest. A new country therefore needs the code change and a
deploy as well as the data.

## Web app

- *Ruter* section in the sidebar (both brands): search by name or owner, filters
  for type, length, loop, climb and country, the 40 nearest to the map centre
  first. Opening it shows the route lines (`RouteLayers.tsx`); with filters beyond
  the type the map shows only the matching routes. Click a line or a result:
  highlighted route with start dot and direction arrows, facts, profile (when
  there is climb data), GPX (`/api/ruter/<cc>/<id>/gpx`, sent as an attachment)
  and *Print ruten*, which adds the route as an imported layer (the PDF draws it
  and lists its credit) and fits the print frame and scale to it.
- `?rute=<cc>/<id>` opens a route; `?ruter=1` opens the section.
- Topokortet only: `/ruter` and `/ruter/<cc>/<slug>` with a static map (DTK25
  through the tile route in Denmark from zoom 11, OpenStreetMap tiles otherwise),
  facts, description, nearby routes, credit, canonical and JSON-LD. Sitemaps per
  country (`/ruter/sitemap/<cc>.xml`, listed in `robots.txt`): all Danish routes,
  abroad only international, national and regional ones.

Screenshots: `docs/screenshots/ruter/` (`scripts/capture-ruter.mjs`).
