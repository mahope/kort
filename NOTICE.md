# Notice: data, fonts and third-party software

The source code in this repository is licensed under the [MIT License](LICENSE),
© 2026 Mads Holst Jensen / Mahope.

The MIT License covers **the code only**. The map data, fonts and libraries the
app uses keep their own licences, listed below. If you run your own copy, you
must keep the credits the data licences ask for (see "What you must keep").

## Map and geodata

The full, authoritative list with the exact credit text for each layer is
`src/constants/dataSources.ts`, shown to users on the `/kilder` page. A test
(`src/constants/__tests__/dataSources.test.ts`) fails if a base map or overlay is missing from it.

| Data | Provider | Licence |
|---|---|---|
| DTK25 topographic map, orthophoto, historic maps (Høje/Lave Målebordsblade), elevation model (DHM), Danske Stednavne | [Klimadatastyrelsen](https://www.klimadatastyrelsen.dk/) via [Datafordeleren](https://datafordeler.dk/) (through the app's own tile route; Dataforsyningen when no key is set) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (free geodata since 16 May 2024) |
| Skærmkort vector tiles, Adressevælger | [Klimadatastyrelsen](https://www.klimadatastyrelsen.dk/) via [Dataforsyningen](https://dataforsyningen.dk/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Cadastre (Matrikelskel) | [Geodatastyrelsen](https://gst.dk/) via Dataforsyningen (`wms/forvaltning2`) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); the terms ask for credit to **Geodatastyrelsen** ([Datafordeler terms for MAT](https://datafordeler.dk/vejledning/brugervilkaar/ejendomsoplysninger-ebr-og-mat/)) |
| 5 m and 10 m contours (`tiles.mahoje.dk`) | Derived by kort.mahoje.dk from Klimadatastyrelsen's DHM | CC BY 4.0 (derived work) |
| Anholt outline, coast and lake masks (soekort-v2.pmtiles), buoys and lights (soemaerker.geojson) | © OpenStreetMap contributors via osmdata.openstreetmap.de and Geofabrik | [ODbL](https://www.openstreetmap.org/copyright) |
| Orienteering maps (beta) | Derived from Klimadatastyrelsen’s DHM Punktsky 2023 (or, without vegetation, DHM Terræn) and GeoDanmark with [Karttapullautin](https://github.com/karttapullautin/karttapullautin) (GPL-3, external tool); small paths GeoDanmark lacks from © OpenStreetMap contributors via Geofabrik | CC BY 4.0 (derived map); OSM paths ODbL |
| Depth bands, contours and soundings (*Søkort*, `tiles.mahoje.dk/soekort.pmtiles`) | Derived by kort.mahoje.dk from DDM50 (downloaded 23 Nov 2026), EMODnet Bathymetry and the NOVANA lake surveys | The terms of the three sources below. The file carries the DDM50 credit with the download date and a link to its terms in its attribution |
| Danmarks Dybdemodel 50 m (DDM50) | Geodatastyrelsen via Dataforsyningen (WMS) and its open download (GeoTIFF) | **Not CC BY.** Geodatastyrelsen's [terms for DDM50](https://dataforsyningen.dk/asset/PDF/rettigheder_vilkaar/Vilk%C3%A5r%20og%20betingelser%20for%20brug%20af%20marine%20data%20indeholdt%20i%20Danmarks%20Dybdemodel%2050%20m%20opl%C3%B8sning.pdf) (May 2024): free, also commercially, with a required credit sentence, the terms made available, and "not suitable for navigation" |
| Historic lake charts (indsøkort) | Geodatastyrelsen via Dataforsyningen | CC BY 4.0 |
| Lake depth contours (NOVANA) | Miljøstyrelsen via Danmarks Miljøportal | Terms for Danish public data (Danmarks Miljøportal): free, may be modified and used commercially |
| Bathymetry and wrecks outside Denmark | [EMODnet](https://emodnet.ec.europa.eu/en/terms-use-emodnet-online-services-data-and-data-products) (EU); wreck data from UK Hydrographic Office | CC BY 4.0; UKHO data under Open Government Licence v3.0 |
| Sea marks | [OpenSeaMap](https://openseamap.org/) and OpenStreetMap contributors | Tiles CC BY-SA 2.0, data ODbL |
| Outdoor facilities and access areas (*Friluftsliv*: shelters, fire places, tent sites, free-tenting areas, drinking water, toilets, car parks, dog forests, Naturstyrelsen's land; `public/data/ude`) | [GeoFA](https://www.geodanmark.dk/home/vejledninger/geofa/) (Geografiske Fagdata i GeoDanmark), registered by the municipalities and Naturstyrelsen; gaps filled from © OpenStreetMap contributors via Geofabrik | GeoFA: [CC BY 4.0](https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/), credit "@geodanmark" with a link to the terms; OSM: ODbL |
| Forsvaret's training and firing areas (*Friluftsliv*) | © OpenStreetMap contributors via Geofabrik (`landuse=military`) | [ODbL](https://www.openstreetmap.org/copyright) |
| OpenStreetMap base map | [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | Data ODbL, tiles CC BY-SA 2.0 |
| Norway: topographic map, contours, place names (SSR) | [Kartverket](https://www.kartverket.no/api-og-data/vilkar-for-bruk) | CC BY 4.0 |
| Greenland: Åbent land | Klimadatastyrelsen via Dataforsyningen | CC BY 4.0 |
| Faroe Islands | Data from the Faroese Environment Agency, Umhvørvisstovan: topo_20, webservice | [Terms](https://www.foroyakort.fo/um-foeroyakort/terms-and-conditions-in-english) |
| Iceland: IS 50V, including [Hæðarlínur](https://www.natt.is/is/midlun/opin-gogn) restyled for print | © Náttúrufræðistofnun Íslands | CC BY 4.0 |
| Finland: Maastokartta | [Maanmittauslaitos](https://www.maanmittauslaitos.fi/en) | CC BY 4.0 |
| Finland: orienteering | [MapAnt.fi](https://www.mapant.fi/about.php), National Land Survey of Finland laser scanning and topographic database, 2016 | CC BY 4.0 |
| North Atlantic and Finnish place names | [GeoNames](https://download.geonames.org/export/dump/), filtered and indexed | CC BY 4.0 |
| Sweden: Topografisk webbkarta Visning, cache | © Lantmäteriet | [Contract terms and fees](https://www.lantmateriet.se/sv/geodata/vara-produkter/Villkor-och-avgifter/), optional |
| Sweden and Finland: OpenTopoMap | [OpenTopoMap](https://opentopomap.org/about), OSM contributors, SRTM and [Sonny](https://sonny.4lima.de/) | Map style CC-BY-SA, data ODbL |
| Route catalogue, Denmark (`tiles.mahoje.dk/ruter`) | The registering municipality, the Danish Nature Agency or another body, via [GeoFA](https://www.geodanmark.dk/home/vejledninger/geofa/) (GeoDanmark's Geografiske Fagdata) | [CC BY 4.0](https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/); credit "@geodanmark" with a link to the terms, plus the registering body |
| Route catalogue, outside Denmark (`tiles.mahoje.dk/ruter`) | © OpenStreetMap contributors (hiking route relations) via Geofabrik extracts | [ODbL](https://www.openstreetmap.org/copyright); the published route files are a Derivative Database under ODbL |
| Magnetic declination (WMM2025) | NOAA/NCEI and British Geological Survey | Public domain (US government work) |
| Country outlines for region detection | Natural Earth | Public domain |

The snapshots committed to this repo (`data/stednavne.tsv.gz`,
`data/wmm/WMM2025.COF`, `public/data/soekort/`) and the map cutouts in
`public/guides/` are redistributed under the licences above. The share images
(`*-og.jpg`) carry their credit in the picture; the guide page credits the rest.

**Not for navigation.** The sea and lake layers are not nautical charts. The app
says so on the map, in the PDF and on every lake chart page. Keep that warning.

### What you must keep

If you deploy your own copy:

1. Keep the on-map attribution (MapLibre's attribution control and the link to
   `/kilder`) and the credit line in the PDF footer
   (`kdsPrintCredit` / `nordicPrintCredit` in `src/lib/map/sources.ts`).
2. Keep the `/kilder` page, or another page that lists the same sources and licences.
3. Use your own Dataforsyningen token (see `.env.example`) instead of ours, and
   follow [Dataforsyningen's terms](https://dataforsyningen.dk/). For the
   Danish raster layers, create your own Datafordeler API key and set it as the
   server-side `DATAFORDELER_API_KEY`; never put it in a `NEXT_PUBLIC_` variable.
4. Respect the tile usage policies of OpenStreetMap, OpenTopoMap and Kartverket:
   no bulk downloads, no offline caching of OpenTopoMap or Kartverket tiles
   (the offline feature already skips them), and no Geovekst/FKB data in PDFs
   for Norway.
5. Keep the DDM50 credit sentence, the link to its terms and the "not for
   navigation" warning wherever the sea-depth layers are shown or printed.
   With your own build of the depth tiles, put your own download date in
   `SOEKORT_DDM_RETRIEVED` (`src/lib/map/sources.ts`); the WMS layers say
   "Indeholder WMS-tjeneste" instead.
6. Analytics: `src/lib/analytics.ts` only reports on topokortet.dk, kort.mahoje.dk and
   kort.solaris.dk. Point it at your own Umami (or remove it) if you want
   statistics for your copy.

## Fonts

Both fonts are bundled in `src/fonts/` and are licensed under the
[SIL Open Font License 1.1](https://openfontlicense.org/). The licence texts are in
`src/fonts/og/`.

- **Brygada 1918**, © 2020 The Brygada 1918 Project Authors
- **Schibsted Grotesk**, © 2023 The Schibsted Grotesk Project Authors

Map labels use the glyphs served by Dataforsyningen (`cdn.dataforsyningen.dk`).

## Icons and images

The interface icons are inline SVGs written for this project and are covered by
the MIT License. So are the map symbols drawn in code (sea marks in
`src/lib/map/seamarkIcons.ts`, outdoor icons in `src/lib/map/udeIcons.ts`). The Solaris logo in `public/brand/solaris/` belongs to the scout
group Solaris. It is **not** covered by the MIT
License; delete `public/brand/solaris/` in your own deployment. The Mahoje name
and logo (`public/icons/icon.svg`, the wordmark) are not covered either: give
your copy its own name and logo in `src/config/brand.ts`.

## Runtime libraries

| Library | Licence |
|---|---|
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) | BSD-3-Clause |
| [PMTiles](https://github.com/protomaps/PMTiles) | BSD-3-Clause |
| [@tmcw/togeojson](https://github.com/placemark/togeojson) | BSD-2-Clause |
| [Next.js](https://nextjs.org/), [React](https://react.dev/), [react-map-gl](https://visgl.github.io/react-map-gl/), [jsPDF](https://github.com/parallax/jsPDF), [Zustand](https://github.com/pmndrs/zustand), [Terra Draw](https://github.com/JamesLMilner/terra-draw), [mgrs](https://github.com/proj4js/mgrs) | MIT |

Run `npx license-checker --production --summary` for the full transitive list.

## Store badges

The official Danish [App Store badge](https://tools.applemediaservices.com/api/badges/download-on-the-app-store/black/da-dk?size=250x83)
and [Google Play badge](https://play.google.com/intl/en_us/badges/static/images/badges/da_badge_web_generic.png)
in public/badges are vendor assets outside the MIT licence.
App Store is a service mark of Apple Inc. Google Play and the Google Play logo are trademarks of Google LLC.
