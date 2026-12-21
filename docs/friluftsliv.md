# Friluftsliv: outdoor facilities and access areas

The *Friluftsliv* layers answer "where may I sleep, walk, make a fire, get water,
and what is closed today?" in Denmark. They are built by `scripts/ude/` as one
GeoJSON file per kind plus a `manifest.json`, so the web app and the phone app
(mahope/kort-app) can fetch the same files and keep them offline.

![Gribskov with the Friluftsliv layers and a shelter popup](screenshots/friluftsliv/gribskov-desktop.png)

More screenshots (made with `scripts/capture-friluftsliv.mjs`): [Rold Skov](screenshots/friluftsliv/rold-skov-desktop.png),
mobile ([Rold Skov](screenshots/friluftsliv/rold-skov-mobil.png), [Gribskov](screenshots/friluftsliv/gribskov-mobil.png)),
[closed today](screenshots/friluftsliv/lukket-i-dag-desktop.png), the layer menu
([desktop](screenshots/friluftsliv/menu-desktop.png), [mobile](screenshots/friluftsliv/menu-mobil.png))
and [a PDF on a blank base](screenshots/friluftsliv/gribskov-pdf.png). The base map is grey in
them because the capture machine had no access to the DTK25 tiles.

## Kinds

| id | Menu label (Danish) | GeoFA codes (`facil_ty_k`) | OpenStreetMap complement | Drawn as |
|---|---|---|---|---|
| `shelter` | Shelters | 3012 Shelter | `shelter_type=lean_to`, `amenity=shelter`+`shelter_type=basic_hut`, `tourism=wilderness_hut` (75 m dedupe) | icon |
| `baalplads` | Bålpladser og bålhytter | 1022 Bålplads, 3091 Bålhytte | `leisure=firepit` (50 m) | icon |
| `lejrplads` | Teltpladser og primitiv overnatning | 3031 Teltplads, 3022 Kano/kajak overnatningsplads, 3081 Hængekøjelund | `tourism=camp_site` with `camp_site=basic` or `backcountry=yes` (100 m) | icon |
| `friteltning` | Fri teltning | 3071 Fri teltning (points and areas) | none | area + icon |
| `drikkevand` | Drikkevand | 1222 Vandpost | `amenity=drinking_water`, `amenity=water_point` (30 m) | icon |
| `toilet` | Toiletter | 1012 Toilet | none (OSM has every town toilet) | icon |
| `parkering` | P-pladser ved naturen | 1351 Parkeringsplads, 1291 Holdeplads | none | icon |
| `hundeskov` | Hundeskove | 1191 Hundeskov/Hundepark (points and areas) | `leisure=dog_park` (200 m) | area + icon |
| `statsnatur` | Statens natur (adgang overalt) | 2041 Rekreativt naturområde, registered by Naturstyrelsen | none | area + name |
| `militaer` | Forsvarets øvelses- og skydeterræner | none | `landuse=military`, at least 1 ha | area + name |

GeoFA comes first. An OSM feature is added only when GeoFA has no feature of the
same kind within the distance in brackets, and OSM features tagged
`access=private|no|customers|residents|permit|members` are skipped (not for
military areas, where access tags describe the area). Areas of point kinds
(e.g. a car park drawn as a polygon) become one point on their surface.

Only current, public GeoFA objects are used (`statuskode = 3`, `off_kode = 1`).

## Access rules (plain Danish, shown in popups and in the manifest)

- **Statens natur:** you may walk everywhere, also off the paths, day and night,
  unless signs say otherwise; bikes and horses on roads and paths only; dogs on
  a lead outside dog forests; the forests are not closed during hunts.
  **Private forests** (everything else, as far as the map knows): roads and
  paths only, from 6:00 to sunset. Source: Naturbeskyttelsesloven § 23 and
  Naturstyrelsen's guidance.
- **Fri teltning:** one night in the same place, at most two small tents for at
  most three people each, not on beaches or in open clearings; the sign on site
  rules, and an area can be closed temporarily.
- **Forsvarets områder:** you are welcome in many places, but not during firing
  and exercises; watch for signs and red balloons or flags (Forsvaret,
  <https://www.forsvaret.dk/da/arealer/>).

There is no open data on private forest ownership, so the map shows state land
and says in the popup what applies elsewhere.

## Closures

| Closure | Machine-readable open source? | What the map does |
|---|---|---|
| Season (camp sites, shelters, toilets that close in winter) | Yes: GeoFA `saeson_k = 2` with `saeson_st`/`saeson_sl` | `season: "MM-DD/MM-DD"` per feature; the client marks it closed today (grey icon with a red slash and "Lukket") |
| Hunting days in state forests | No. Naturstyrelsen does not close its forests during hunts | Says so in the popup and on /kilder |
| Firing on military ranges | No. Forsvaret publishes PDF schedules per area under [Øvelsesaktiviteter](https://www.forsvaret.dk/da/oevelsesaktiviteter/) | Links to the page from every military area |
| Forsvaret's own terrain maps | Their ArcGIS portal (egis.etabgis.dk) refused our anonymous request (403); we stopped there | OpenStreetMap instead |

"Today" is the date in Europe/Copenhagen. The PDF uses the print date.

## File format (for the apps)

All files are UTF-8 GeoJSON in EPSG:4326, coordinates rounded to 5 decimals.

`manifest.json`:

```json
{
  "schema": 1,
  "generatedAt": "2026-12-21T19:46:00.000Z",
  "sources": {
    "geofa": { "name": "…", "retrieved": "2026-12-21", "licence": "CC BY 4.0", "licenceUrl": "…", "credit": "…" },
    "osm":   { "name": "…", "retrieved": "2026-12-21", "licence": "ODbL 1.0", "licenceUrl": "…", "credit": "…" }
  },
  "closures": { "seasonal": "…", "hunting": "…", "shooting": "…" },
  "kinds": [
    { "id": "shelter", "label": "Shelters", "group": "facilitet", "file": "shelter.geojson",
      "bytes": 1016208, "sha256": "…", "count": 3323, "counts": { "geofa": 1838, "osm": 1485 },
      "rule": "… (only kinds with an access rule)", "infoUrl": "… (only some kinds)" }
  ]
}
```

Each `<kind>.geojson` is a FeatureCollection sorted by `id`, so an unchanged
source gives the same bytes and the same `sha256` (re-download only when it
changes). Feature properties:

| Property | Always | Meaning |
|---|---|---|
| `id` | yes | `geofa:<objekt_id>` or `osm:node/<id>`, `osm:way/<id>`, `osm:relation/<id>` |
| `kind` | yes | one of the kind ids above |
| `name` | no | as registered |
| `description` | no | at most about 160 characters; e-mail addresses, phone numbers and web addresses removed |
| `source` | yes | `GeoFA, <registering authority>` (the credit GeoFA asks for) or `OpenStreetMap` |
| `url` | no | the registered link, or the OSM object page |
| `updatedAt` | yes | `YYYY-MM-DD`: GeoFA's `systid_fra`, or the date of the OSM extract |
| `season` | no | `MM-DD/MM-DD`, the days it is open (both included; may run over new year) |

Geometry: `Point` for facilities, `Polygon`/`MultiPolygon` for areas (areas
are simplified with a 5 m tolerance).

Credit wherever the data is shown: "@geodanmark" linking to
<https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/>
(GeoFA, CC BY 4.0) and "© OpenStreetMap contributors" (ODbL), as the web app
does on the map, in the PDF footer and on /kilder.

## Sources and licences

- **GeoFA** (Geografiske Fagdata i GeoDanmark): the national database where
  municipalities and Naturstyrelsen register outdoor facilities. Open SQL API
  without a token, `POST https://geofa.geodanmark.dk/api/v4/sql/database/fkg`
  ([API guide](https://github.com/GeoDanmarkGeoFA/Vejledninger/blob/main/api.md)).
  Terms: "Som bruger af GeoDanmark grunddata og de Geografiske fagdata i
  GeoDanmark er du underlagt CC BY 4.0 licens. … Du krediterer GeoDanmark ved at
  skrive “@geodanmark”, hvor du skal linke til denne side."
  ([vilkår](https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/));
  the API guide says "Generelt stilles GeoFA data til fri afbenyttelse (under
  reglerne for Creative Commons CCBY)." Commercial apps are allowed under CC BY.
- **OpenStreetMap**: Geofabrik's Denmark extract, ODbL
  ([copyright](https://www.openstreetmap.org/copyright)). The public Overpass
  servers were down when this was built, and an extract is kinder to shared
  infrastructure for a weekly job anyway.

### Being polite to the services

- GeoFA: one request at a time, at least 2 s apart, results in pages of 2,000
  rows; a 5xx is retried twice with a growing pause; 401, 403 and 429 stop the
  run at once (`scripts/geofa/client.mjs`). A full run is about 16 requests.
- Geofabrik: one download, only when the file has changed (`curl -z`).

## Building

```bash
scripts/ude/osm.sh ~/ude-work                       # OSM extract -> ~/ude-work/osm-*.geojsonl (Docker, GDAL)
node scripts/ude/build.mjs public/data/ude --osm ~/ude-work   # GeoFA + OSM -> one file per kind + manifest.json
node scripts/ude/build.mjs public/data/ude --only geofa       # GeoFA only, reusing the OSM part already there
```

`osm.sh` uses the pinned GDAL image from `scripts/soekort/ddm-pmtiles`. The
build refuses to publish when a kind drops below half of its previous GeoFA
count (a broken source, not a real change). Tests: `npx vitest run scripts/ude scripts/geofa src/lib/ude`.

The web app reads the snapshot in `public/data/ude` (update `UDE_RETRIEVED` in
`src/lib/ude/kinds.ts` with it) unless `NEXT_PUBLIC_UDE_URL` points at the
published copy.

## Hosting and refresh (proposal, not installed)

Same pattern as the orienteering archives: the public bucket
`mahope-okort-tiles`, proxied by `tiles.mahoje.dk`, which today only passes
`okort-*`. Proposed nginx addition on the tiles host:

```nginx
# Friluftsliv files (scripts/ude/refresh.sh): small GeoJSON, overwritten in place.
location ^~ /ude/ {
    limit_except GET HEAD { deny all; }
    proxy_pass https://mahope-okort-tiles.nbg1.your-objectstorage.com/ude/;
    proxy_set_header Host mahope-okort-tiles.nbg1.your-objectstorage.com;
    proxy_ssl_server_name on;
    gzip on;
    gzip_proxied any;
    gzip_types application/json application/geo+json application/octet-stream;
    add_header Access-Control-Allow-Origin "*" always;
    add_header Cache-Control "public, max-age=3600" always;
    location = /ude/manifest.json {
        proxy_pass https://mahope-okort-tiles.nbg1.your-objectstorage.com/ude/manifest.json;
        proxy_set_header Host mahope-okort-tiles.nbg1.your-objectstorage.com;
        proxy_ssl_server_name on;
        add_header Access-Control-Allow-Origin "*" always;
        add_header Cache-Control "no-cache" always;
    }
}
```

The files gzip to about a fifth (6.5 MB raw, 1.4 MB gzipped for all ten), so
compression matters more than caching. Then set
`NEXT_PUBLIC_UDE_URL=https://tiles.mahoje.dk/ude` for the web build (the CSP
already allows `tiles.mahoje.dk` in `connect-src`), and let the phone app read
`https://tiles.mahoje.dk/ude/manifest.json`.

Proposed cron lines on the render coordinator (UTC), with `UPLOAD` set to the
bucket upload described in `scripts/ude/refresh.sh` and credentials kept
outside this repository:

```cron
# Friluftsliv: GeoFA daily (seasons, new and closed facilities), OSM weekly.
15 3 * * 1-6  cd /srv/kort && UDE_WORK=/srv/ude-work scripts/ude/refresh.sh daily  >> /var/log/ude-refresh.log 2>&1
15 3 * * 0    cd /srv/kort && UDE_WORK=/srv/ude-work scripts/ude/refresh.sh weekly >> /var/log/ude-refresh.log 2>&1
```

Run `weekly` once by hand first: `daily` refuses to run without a previous
full build. "Closed today" is computed on the device from the season dates,
so it stays right between refreshes.

## Counts (Denmark, 21 December 2026)

| Kind | Total | From GeoFA | Added from OSM |
|---|---:|---:|---:|
| shelter | 3,323 | 1,838 | 1,485 |
| baalplads | 3,521 | 1,532 | 1,989 |
| lejrplads | 1,019 | 599 | 420 |
| friteltning | 347 | 347 | 0 |
| drikkevand | 1,490 | 520 | 970 |
| toilet | 2,273 | 2,273 | 0 |
| parkering | 4,107 | 4,107 | 0 |
| hundeskov | 659 | 506 | 153 |
| statsnatur | 642 | 642 | 0 |
| militaer | 128 | 0 | 128 |

GeoFA's 642 Naturstyrelsen areas cover about 178,000 ha (Naturstyrelsen manages
about 212,000 ha; the rest is not registered in GeoFA as a recreational area).
