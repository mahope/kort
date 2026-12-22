# Topokortet: print-ready topographic maps of Denmark and the Nordic region

Free, print-ready topographic maps of Denmark and the Nordic region as PDF. Pick a scale, paper size
and grid, and download. No login, no cookies.

**Topokortet:** [topokortet.dk](https://topokortet.dk) and [kort.mahoje.dk](https://kort.mahoje.dk), also available as
[kort.solaris.dk](https://kort.solaris.dk) for the scout group Solaris

**Kort mobile app:** Topokortet shows App Store and Google Play badges at the
bottom of the map sidebar and on [the app guide](https://topokortet.dk/kort-app).
Set the build argument `NEXT_PUBLIC_APP_LINKS=off` and rebuild to hide the
badges and iOS structured data. Solaris never displays them. See
[store click measurement](docs/domain-move.md#store-clicks-on-both-origins).

The [map guides](src/config/guides.ts) are pre-rendered with FAQ structured
data and link to specific map views. Solaris keeps its existing pages.

[![CI](https://github.com/mahope/kort/actions/workflows/ci.yml/badge.svg)](https://github.com/mahope/kort/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Kort on desktop: the 1:25,000 topographic map of Mols Bjerge with an A4 print frame](docs/screenshots/readme/desktop.webp)

## Who it is for

- **Scouts and scout leaders** who need a proper paper map for a hike, a night
  game or for teaching kids to read a map.
- **Orienteering** clubs and trainers: a white map with 5 m contours and a UTM
  grid in a few clicks.
- **Hikers, paddlers and sailors** who want a map in their pocket that never
  runs out of battery.

I'm a scout myself and kept missing a simple, free way to print a decent
topographic map of Denmark, so I built one. It is free and will stay free.

The interface is in Danish.

## Screenshots

| Choose scale and paper size | Mobile |
|---|---|
| ![Changing scale and paper size](docs/screenshots/readme/scale-and-paper.gif) | ![Kort on a phone, with the bottom sheet](docs/screenshots/readme/mobile.webp) |

| Orienteering style: no base map, 5 m contours, UTM grid | The PDF (A4, 1:25,000) |
|---|---|
| ![White map with contours and a UTM grid](docs/screenshots/readme/orienteering.webp) | ![First page of a generated PDF with scale bar, north arrow, declination diagram and credits](docs/screenshots/readme/pdf-page.webp) |

Example PDF: [example-a4-1-25000.pdf](https://github.com/mahope/kort/releases/download/v0.1.0/example-a4-1-25000.pdf)
(A4, 1:25,000, Mols Bjerge).

## Features

- **Map layers:** the 1:25,000 topographic map (DTK25), orthophoto, OpenStreetMap,
  two series of historic maps (1842-1971) or no base map at all. Skærmkort (four styles)
  is switched off until Klimadatastyrelsen reopens it on Datafordeleren in Q1 2027
  (`SKAERMKORT_AVAILABLE` in `src/lib/map/styles.ts`); `l=sk` links open DTK25.
  Label glyphs (Open Sans) are served by the app from `public/glyphs`.
- **Orienteering map (beta):** generated from the elevation model and GeoDanmark for the area the archive covers (the national run covers about 18,100 km², mostly Jutland; the pilot covers Rold Skov and Silkeborg Vesterskov). Both layer pickers always list it in Denmark; outside its coverage it is disabled with a hint, and opening the map's layer picker, pointing at the option or choosing it draws the covered area as a purple outline on the map (never in the PDF). If you pan out of coverage with it chosen, it stays chosen, the topographic map shows instead, and a note on the map says where to go. Only the pilot can be saved offline (one file from tiles.mahoje.dk). Field mapping is required before competition use.
- **Overlays:** contours (0.5 m to 10 m, with height labels), hillshade, cadastre,
  place names, our own depth layer *Søkort* (depth bands, contours and soundings
  for Danish waters and 80 lakes, in a classic style or a shallow-water style with a band and a numbered contour
  for each metre down to 5 m for canoe, kayak and dinghy), seabed relief, sea marks (chart symbols for buoys, beacons and lights on Danish charts,
  OpenSeaMap tiles otherwise),
  wrecks and historic lake charts (marked *not for navigation*).
- **Friluftsliv** (Denmark, a collapsed group in both layer menus): shelters, fire
  places, tent sites, free-tenting areas, drinking water, toilets, car parks at
  nature areas, dog forests, state land where you may walk off the paths and
  Forsvaret's training and firing areas. Mostly from GeoFA (municipalities and
  Naturstyrelsen), gaps filled from OpenStreetMap. Facilities closed today (out
  of season) are grey with a red slash. A click shows the name, the access rule
  in plain Danish and the source. See [docs/friluftsliv.md](docs/friluftsliv.md).
- **Layer opacity:** every active overlay gets a compact *Synlighed* slider in
  *Kortlag* (5 % steps with the arrow keys); the value travels in the link
  (`ov=hs-50`). *Luftfoto under kortet* draws the orthophoto under the chosen
  Danish raster map and gives the map its own slider (`lu=60` = map at 60 %).
  *O-kort over luftfoto* is the one-tap combination for the orienteering map.
  The PDF prints the same blend.
- **Then and now:** *Sammenlign to kort* shows a second base map left of a
  draggable divider (mouse, touch, or the arrow keys on the handle), e.g.
  Høje Målebordsblade on the left and DTK25 or the orthophoto on the right.
  Both sides move together. Links keep it as `sw=<left>,<right>,<position>`
  (`sw=hh,dtk,50`). The PDF prints the right-hand map.
- **Scales** 1:5,000 to 1:500,000, or any custom scale from 1:1,000 to 1:1,000,000.
- **Paper sizes** A5 to A2 in portrait or landscape, plus A1 and A0 as one sheet for a print shop.
- **Multi-page prints and floor maps:** up to 5 × 5 sheets with overlap, an
  overview page, corner marks and sheet labels.
- **Coordinate grids:** UTM, MGRS and DKTM1-4 on screen and in the PDF, plus a
  readout of the coordinate under the crosshair. When grid labels are enabled,
  lines that meet the map frame are labelled on each sheet, including lines
  clipped at the edge of the frame.
- **Magnetic declination** (WMM2025) on screen and as a diagram in the PDF.
- **Norway and Sweden:** Kartverket covers Norway. Sweden uses Lantmäteriet
  when licensed and configured, otherwise OpenTopoMap.
- **North Atlantic and Finland:** the centre selects Greenland's Åbent land,
  Faroese topo_20, Iceland's LMI_Kort with labelled IS 50V contours in detailed PDFs or Finland's Maastokartta. Finland uses
  OpenTopoMap without a key. MapAnt Finland is offered only where the centre selects Finland.
  Panning offshore switches both the map and print summary to standard topography.
- **Routes (Ruter):** a catalogue of ready-made routes: Danish hiking, running, cycle, MTB, riding and
  canoe routes registered by municipalities in GeoFA, and waymarked hiking trails from OpenStreetMap in
  Germany, the Nordics, the Netherlands, the Alps countries, France, Spain and Great Britain. Search by name
  or municipality, filter by type, length, loop, climb and country, nearest to the map first. The chosen
  route is highlighted with its start and direction, can be printed (the print frame fits it and the PDF
  credits it) and downloaded as GPX. Each route has an indexable page `/ruter/<country>/<slug>`. Data is
  built weekly by [scripts/ruter](docs/ruter.md) and served as static files.
- **Import and draw:** GPX, GeoJSON and KML files; draw routes and measure distances.
- **Search** Danish addresses and Nordic place names (except Sweden).
  If the bundled Nordic index fails to load, Danish results remain available
  and the partial response is never cached.
- **Share** a map view as a URL; bookmarks and print history in the browser.
- **PWA:** installable, works offline with cached tiles, and can save an area for offline use.
  After the first online map visit and worker installation, `/om` and `/topografisk-kort-print` also open offline without a prior visit.
  Updates keep the previous offline page until its replacement assets are cached.
  Deletion waits for cache key migration and keeps the entry if the worker removes nothing and exclusive tiles remain.
  If migration stops, deletion checks only legacy keys listed in the cache.
- **No account, no cookies.** Anonymous, cookieless visitor counts via self-hosted Umami (stats.mahoje.dk), only on production domains.
- Light and dark theme, desktop sidebar and mobile bottom sheet.

## Tech stack

| | |
|---|---|
| Framework | [Next.js 16](https://nextjs.org/) (App Router, Turbopack), [React 19](https://react.dev/), TypeScript |
| Map | [MapLibre GL JS 6](https://maplibre.org/) via [react-map-gl](https://visgl.github.io/react-map-gl/), [PMTiles](https://github.com/protomaps/PMTiles) for our contours and orienteering pilot |
| PDF | [jsPDF](https://github.com/parallax/jsPDF), rendered in the browser |
| State | [Zustand](https://zustand.docs.pmnd.rs/) with localStorage persistence |
| Styling | [Tailwind CSS 4](https://tailwindcss.com/) (CSS-first config) |
| Drawing | [Terra Draw](https://github.com/JamesLMilner/terra-draw) |
| Tests | [Vitest](https://vitest.dev/), ESLint, oxlint, TypeScript 7 for fast type checks |
| Hosting | Docker (Node 22, Next.js standalone) on [Dokploy](https://dokploy.com/) |

## Run locally

Requires Node.js 22 and npm.

```bash
git clone https://github.com/mahope/kort.git
cd kort
cp .env.example .env.local   # optional, every variable has a default
npm ci --ignore-scripts
npm run dev                  # http://localhost:3000
```

Checks (the same as CI):

```bash
npm run lint        # ESLint (authoritative); npm run lint:fast runs oxlint
npm run typecheck   # TypeScript 7 (native tsc); Next and ESLint still use TypeScript 6
npx vitest run      # unit tests
npm run build       # production build
```

Check on-demand loading of jsPDF, Terra Draw and the map bundle against a local
production server with `BASE=http://localhost:3000 PLAYWRIGHT_DIR=/path/to/node_modules node tests/e2e/bundle.mjs`.

With the same environment variables and a default mahoje build, run
`node tests/e2e/move-banner.mjs` to check the legacy host with saved offline
areas and the sea warning on mobile and desktop. The test routes the old host
to the local server and blocks tile requests.

Unused code is checked with `npx knip@6.44.1`; `knip.json` lists the known
false positives.

On touch devices, the map and About page use 44 px targets and the map's
text-entry fields use at least 16 px type. The open sheet reserves space for the
PDF button, bottom safe area and scrollable controls in landscape. See the
[touch audit](docs/screenshots/issue-23/NOTES.md) for the Playwright checks
and screenshots for both brands.

## Environment variables

All are optional. The `NEXT_PUBLIC_*` values are public and baked into the
client bundle at build time; `DATAFORDELER_API_KEY` is a server-side secret
read at runtime. See [.env.example](.env.example) and [docs/tokens.md](docs/tokens.md).

| Variable | Default | Purpose |
|---|---|---|
| `NEXT_PUBLIC_BRAND` | `mahoje` | `mahoje` (topokortet.dk and kort.mahoje.dk) or `solaris` (kort.solaris.dk): name, logo, colours, domain |
| `NEXT_PUBLIC_SITE_URL` | `https://topokortet.dk` | Canonical origin for the mahoje build. Solaris always uses its own origin. |
| `NEXT_PUBLIC_DATAFORSYNINGEN_TOKEN` | fallback in `src/lib/map/styles.ts` | Map tiles and WMS from Dataforsyningen. Get your own free token at [dataforsyningen.dk](https://dataforsyningen.dk/) if you deploy a copy |
| `NEXT_PUBLIC_ADRESSEVAELGER_TOKEN` | fallback in `src/lib/api/address.ts` | Address search (Adressevælger) |
| `NEXT_PUBLIC_CONTOURS_URL` | `https://tiles.mahoje.dk/kurver-5m.pmtiles` | PMTiles file for the 5 m / 10 m contours |
| `NEXT_PUBLIC_SOEKORT_URL` | `https://tiles.mahoje.dk/soekort-v2.pmtiles` | PMTiles file for the depth layer *Søkort* (built by `scripts/soekort/ddm-pmtiles`; v2 is clipped to coast and lakes, the legacy `soekort.pmtiles` stays online). Offline saving only works for files on `tiles.mahoje.dk` (`OFFLINE_FILE_HOSTS` in `public/sw.js`) |
| `NEXT_PUBLIC_RUTER_URL` | `https://tiles.mahoje.dk/ruter` | Base URL of the [route catalogue](docs/ruter.md) (manifest, PMTiles, indexes, route files). Also read by the route pages and the GPX download on the server |
| `LANTMATERIET_API_KEY` | empty: OpenTopoMap | Server-only Swedish system account (`username:password`). Paid access, see below. |
| `NLS_API_KEY` | empty: OpenTopoMap | Server-only runtime key for Finnish Maastokartta. |
| `NEXT_PUBLIC_OKORT_URL` | `https://tiles.mahoje.dk/okort-pilot.pmtiles` | [Orienteering map](scripts/okort/README.md), listed everywhere in Denmark and selectable inside covered cells only. Tiles are PNG or near-lossless WebP (about half the size; see [tile format](scripts/okort/README.md#tile-format)). A Docker build arg, so a deploy can point at a national archive (`https://tiles.mahoje.dk/okort-<date>-<id>.pmtiles`, proxied from the bucket; `https://tiles.mahoje.dk/okort-latest.json` names the newest). Only the pilot can be saved whole for offline use. High-DPI screens get one zoom level deeper from zoom 15 ([high-DPI screens](scripts/okort/README.md#high-dpi-screens)) |
| `NEXT_PUBLIC_UDE_URL` | `/data/ude` (the snapshot in `public/data/ude`) | Folder with the *Friluftsliv* files and `manifest.json` (built by `scripts/ude`). Set it to the published copy, e.g. `https://tiles.mahoje.dk/ude`, once that is set up ([docs/friluftsliv.md](docs/friluftsliv.md)) |
| `DATAFORDELER_API_KEY` | empty: same tiles from Dataforsyningen's older services | **Server-side, runtime.** Datafordeler API key for the Danish raster layers (DTK25, orthophoto, historic maps, place names, DHM). The tile route `/api/tiles` adds it on the server, so it never reaches the browser. Without it the app works as before, until Dataforsyningen closes those services on 26 Nov 2026 |

Never give a secret a `NEXT_PUBLIC_` name. A service that needs a private key
must be called through a server-side route.

### Swedish maps

1. Sign in as an organisation in [Geotorget](https://geotorget.lantmateriet.se/).
   Create or choose a [system account](https://www.lantmateriet.se/sv/geotorget-produktstod/guider/konton-och-behorigheter/)
   under **Mitt konto → Behörigheter → Systemkonto**.
2. Open [Topografisk webbkarta Visning, cache](https://geotorget.lantmateriet.se/geodataprodukter/topografisk-webbkarta-visning-cache-api)
   → **Beställning**. Select that system account, check the fee and confirm
   the agreement covers public display, proxy delivery and downloadable PDFs
   for the relevant domains before ordering. Verify the grant under **Mitt konto → Behörigheter**.
3. Set `LANTMATERIET_API_KEY` to the system account's literal `username:password`
   in the server runtime secrets for each licensed deployment. The WMTS uses
   HTTP Basic. A personal login or a free overview token will not work.
   Restart the application and check `/api/nls` for `lantmaterietEnabled: true`,
   then verify PNG responses from `/api/tiles/se/` in Sweden and the PDF credit.
   The flag checks configuration only. On rejected credentials, remove the
   variable and restart to restore OpenTopoMap. Failed tiles never silently
   switch providers under the wrong credit.

See [sample A4 prints and screenshots](docs/screenshots/island-sverige/).
The Swedish examples use OpenTopoMap without credentials.

### Finnish maps

Register in [NLS My Account (OmaTili)](https://omatili.maanmittauslaitos.fi/),
create an API key for open interfaces and add it as `NLS_API_KEY` in the
Dokploy application's runtime environment. Save and redeploy each brand.
Never use a build argument or a `NEXT_PUBLIC_` variable. Check that `/api/nls`
includes `"enabled":true` and that Helsinki loads PNGs from `/api/tiles/fi/`.
MapAnt needs no key. See [Nordic sources and print limits](docs/nordic.md).

## Deploy

```bash
docker build -t kort \
  --build-arg NEXT_PUBLIC_BRAND=mahoje \
  --build-arg NEXT_PUBLIC_DATAFORSYNINGEN_TOKEN=your_token .
docker run -p 3000:3000 kort
```

Or `docker compose up` with the variables in your environment. The public
tokens are build arguments: changing them needs a new build, not just a
restart. `DATAFORDELER_API_KEY` is the opposite: pass it at runtime
(`docker run -e DATAFORDELER_API_KEY=…`), never as a build argument.

Analytics runs on self-hosted Umami (stats.mahoje.dk). topokortet.dk and kort.mahoje.dk report to the same Umami website, so the history continues across the move (split by hostname); kort.solaris.dk has its own. The website ids live in `src/config/brand.ts`, and the tracker only reports on the exact production hostnames. History from Plausible is imported with the `mahope/analytics` importer. See [domain migration](docs/domain-move.md).

Production runs on Dokploy. Both kort.mahoje.dk and kort.solaris.dk build the
`Dockerfile` from `main` and deploy automatically on every merge. CI
(`.github/workflows/ci.yml`) runs build, lint, typecheck, tests, a non-blocking dependency
audit and a gitleaks secret scan on every pull request; it does not deploy.

## Architecture

```
src/
├── app/            Next.js routes: / (map), /om, /kilder, /topografisk-kort-print, /ruter, /ruter/<country>/<slug>, /api/stednavne, /api/tiles, /api/ruter
├── components/     map/, sidebar/, search/, print/, ui/, about/
├── lib/
│   ├── map/        map styles, sources and credits, our own vector overlays
│   ├── pdf/        PDF layout, off-screen renderer, generator, multi-page assembly
│   ├── geo/        UTM/MGRS/DKTM, declination (WMM2025), regions, print-area maths
│   ├── api/        search clients (Adressevælger, /api/stednavne, Kartverket)
│   ├── stednavne/  place-name index, search and rate limit
│   ├── import/     GPX, GeoJSON and KML import
│   ├── offline/    offline areas and tile cache (with public/sw.js)
│   ├── ruter/      route catalogue: file formats, loading, filters, route page helpers
│   ├── tiles/      the tile route's layer list and upstream URLs (Datafordeleren)
│   └── url/        shareable URL state
├── stores/         Zustand stores (map, print, ui, import, draw, history, bookmarks, offline)
├── constants/      scales, paper formats, data sources (shown on /kilder)
└── config/         brand config (mahoje / solaris)
```

- **Map:** Web Mercator (EPSG:3857) throughout, rendered directly by MapLibre;
  no reprojection. The Danish raster layers (DTK25, orthophoto, historic maps,
  place names, DHM) come from Datafordeleren through our own tile route
  `/api/tiles/<layer>/<z>/<x>/<y>.<png|jpg>`, which adds the API key on the
  server, refuses anything but known layers and tiles inside Denmark, and sets
  long `Cache-Control` headers. Skærmkort, the cadastre and the seabed relief
  still load straight from Dataforsyningen with the public token.
- **Then/now swipe:** one MapLibre map, not two synced ones. The left map is
  an extra raster layer just above the base map, between two custom layers that
  switch the WebGL scissor test on and off, so only that layer is clipped to
  the left of the divider (`src/components/map/SwipeLayers.tsx`,
  `src/lib/map/swipe.ts`). One WebGL context and one camera means no sync lag
  while panning on a phone, overlays and the print frame stay on top across both
  halves, and dragging the divider only redraws tiles already on the GPU. Two
  maps would double the GPU memory and the per-frame work of the shared layers.
  `tests/e2e/swipe.mjs` checks the clipping pixel by pixel.
- **PDF:** the browser creates a hidden MapLibre instance at the target
  resolution (up to 300 dpi), waits for every tile, and adds the image to jsPDF
  with grid, scale bar, north arrow, declination diagram and credits. The scale
  bar and print calibration line have matching white boxes for legibility.
  On sheets with a neighbour below, both boxes sit above the overlap strip.
  PDF export requires internet even for saved areas. An offline click explains
  this before downloading the PDF code. Nothing is rendered on the server.
- **Search:** addresses come from Adressevælger. Place names are searched in our
  own `/api/stednavne` over a snapshot of Danske Stednavne
  (`data/stednavne.tsv.gz`), because DAWA closed in October 2026 and no live
  replacement offers free-text place-name search.
- **Own data:** wrecks and the lake chart index are small GeoJSON files in
  `public/data/soekort/`, and the *Friluftsliv* layers one GeoJSON file per kind
  in `public/data/ude/` (`scripts/ude`, with a shared GeoFA client in `scripts/geofa`). The PMTiles archives on `tiles.mahoje.dk` include
  the 5 m and 10 m contours, derived from the Danish elevation model, and the
  depth layer *Søkort*, derived from Danmarks Dybdemodel, EMODnet and the NOVANA
  lake surveys (`scripts/soekort/ddm-pmtiles`). Version 2 clips the sea to OSM land
  polygons and lakes to mapped water, so fills also work above raster maps
  and on blank paper. Lavt vand is the default, with metre bands down to 5 m at zoom 9 and above.
  Until the v2 URL is configured, uncut bands are hidden
  except under vector land. Old links to the depth layers it replaces
  (`ov=dd`, `ov=hd`, `ov=sd`) open *Søkort*. It is the one sea layer that can be
  saved offline: the service worker stores the whole file (sized via HEAD) and
  answers the map's range requests from it. Saved areas retain their archive URL
  (v1 for older entries). After a version change, use *Opdater søkort* in the
  offline panel to replace the shared archive without downloading base tiles again.
  Saves, deletions, eviction checks and upgrades reload the stored list under a
  shared Web Lock where supported. Areas store token-free archive keys and track
  whether the download included the chart so upgrades can repair partial saves.
  PDF sheets and overviews use their own zoom and visible sources for the depth
  scale, with separate keys for EMODnet and Danish data on mixed sheets.
  Credits and their links sit in the side margins. See the [phase 3 comparison](docs/research/2026-12-soekort-fase3.md)
  for coverage gaps and examples on both topographic and blank bases.
  The optional [orienteering pilot](scripts/okort/README.md) uses
  `okort-pilot.pmtiles` on the same host. Enable HTTP Range requests and CORS
  for all three app origins. The layer picker retries unavailable coverage when
  reopened or when the browser comes back online. The [national run study](docs/research/2026-12-okort-national.md)
  covers neighbour rendering, block sizing and storage requirements.

More detail: [Norway and Sweden](docs/nordic.md) ·
[grids and declination](docs/grids-and-declination.md) ·
[security headers and CSP](docs/security.md) ·
[public tokens](docs/tokens.md) ·
[dependency policy](docs/dependency-security.md) ·
[maintenance](docs/maintenance.md) ·
[offline tests](docs/offline-tests.md) ·
[Friluftsliv data](docs/friluftsliv.md)

## Roadmap

Open ideas and known bugs live in [GitHub issues](https://github.com/mahope/kort/issues).
Bigger themes right now: our own map tiles behind a CDN instead of live WMS
([#39](https://github.com/mahope/kort/issues/39)), more offline areas before
a trip ([#36](https://github.com/mahope/kort/issues/36)) and moving map layers
to Datafordeleren as Dataforsyningen closes services ([#5](https://github.com/mahope/kort/issues/5)).

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Release notes are in [CHANGELOG.md](CHANGELOG.md).

## License and data attribution

The code is released under the [MIT License](LICENSE), © 2026 Mads Holst Jensen / Mahope.

The map data is **not** covered by the MIT License. Danish map data comes from
[Klimadatastyrelsen](https://www.klimadatastyrelsen.dk/) (cadastre: Geodatastyrelsen) via
[Datafordeleren](https://datafordeler.dk/) and [Dataforsyningen](https://dataforsyningen.dk/) under CC BY 4.0, which requires
credit. The app shows it on the map, in the PDF footer and on the
[/kilder](https://topokortet.dk/kilder) page, and so must your copy. Outside
Denmark: © [Kartverket](https://www.kartverket.no/) (CC BY 4.0) and
© Lantmäteriet (when licensed), [OpenTopoMap](https://opentopomap.org/) (CC-BY-SA) with data from ©
OpenStreetMap contributors and elevation data from SRTM and
[Sonny](https://sonny.4lima.de/).

The *Friluftsliv* layers use GeoFA (GeoDanmark, CC BY 4.0, credited as
"@geodanmark" with a link to its terms) and OpenStreetMap (ODbL).

Every data source, font and library with its licence is listed in
[NOTICE.md](NOTICE.md). Fonts (Brygada 1918, Schibsted Grotesk) are under the
SIL Open Font License.

## Made by

Kort is built by **Mads Holst Jensen**, a freelance web developer from Odense,
Denmark. Day to day I help businesses with WordPress, WooCommerce, SEO and
performance at [mahoje.dk](https://mahoje.dk).
