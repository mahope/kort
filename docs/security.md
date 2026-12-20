# Sikkerhed

## Headere

Sættes i `next.config.ts` for alle ruter (Cloudflare foran).

| Header | Værdi / formål |
|---|---|
| `Content-Security-Policy` | Begrænset til kendte origins, se nedenfor |
| `Strict-Transport-Security` | 2 år, `includeSubDomains`, `preload` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` / `frame-ancestors` | `SAMEORIGIN` / `'self'` |
| `Permissions-Policy` | kun `geolocation=(self)` |
| `Cross-Origin-Opener-Policy` | `same-origin` (målt: ingen popups eller `window.opener` bruges) |
| `X-Powered-By` | slået fra (`poweredByHeader: false`) |

### CSP

- `connect-src`, `img-src`: `'self'` plus `api.dataforsyningen.dk`, `cdn.dataforsyningen.dk`,
  `tile.openstreetmap.org`, `ows.emodnet-bathymetry.eu` og `tiles.openseamap.org` (img og connect; de to sidste er de valgfrie havlag),
  `cache.kartverket.no`, `wms.geonorge.no` og `tile.opentopomap.org` (kortene over Norge og Sverige),
  `gis.lmi.is` (Iceland WMS),
  `api.kartverket.no` (norske stednavne i søgningen, kun connect),
  `adressevaelger.dk`, `tiles.mahoje.dk` (PMTiles, `NEXT_PUBLIC_CONTOURS_URL`, `NEXT_PUBLIC_OKORT_URL`, `NEXT_PUBLIC_SOEKORT_URL`) og `stats.mahoje.dk` (Umami: trackerscript i `script-src`, hændelser i `connect-src`).
  `img-src` har desuden `data:` og `blob:`.
- `font-src`: `'self' data:`. Kortets skrifttyper hentes som `.pbf`-glyphs via `connect-src`.
- `script-src`: `'self' 'unsafe-inline'`. `'unsafe-eval'` er fjernet; MapLibre 5 kører uden
  (verificeret med røgtesten nedenfor: 0 `securitypolicyviolation`). `'unsafe-inline'` er nødvendig
  for to inline scripts (tema og JSON-LD).
- De danske rasterlag fra Datafordeleren hentes via vores egen `/api/tiles` (same-origin, dækket af `'self'`), så `wms.datafordeler.dk` og `wmts.datafordeler.dk` står bevidst **ikke** i CSP'en. Browseren må ikke tale direkte med Datafordeleren.
- Nyt eksternt domæne i koden kræver, at det tilføjes i `next.config.ts`.
  `src/config/securityHeaders.test.ts` fejler ved bart `https:`/`*`, `unsafe-eval` eller `X-Powered-By`.

### Røgtest

`scripts/csp-smoke.mjs` kører mod en LOKAL server (aldrig produktion) og dækker 6 basiskort, 4 overlays,
adresse- og stednavnesøgning, GPX-import, analytics-kald (mod mock) og PDF-download. Den fejler ved
`securitypolicyviolation` og har en kanariefugl, der beviser at detektoren virker.

```
npm run build && npx next start -p 3871 &
PLAYWRIGHT_DIR=<node_modules med playwright> BASE_URL=http://localhost:3871 node scripts/csp-smoke.mjs
```

## Flise-routen `/api/tiles`

Lægger Datafordeler-nøglen på hos serveren (se `docs/tokens.md`). Tilladelsesliste over lag og format,
z/x/y fra stien (heltal, z 0-22, inden for Danmark), ingen query-parametre, kun kendte værter, ingen
redirects, svar kun når upstream sender det forventede billedformat, højst 4 MB (læsningen stopper ved
grænsen, også uden `Content-Length`). Upstream-kaldet bruger den oprindelige fetch, som Next har wrappet, fordi Nexts
OpenTelemetry-spans ellers gemmer hele URL'en med nøglen i `http.url` og span-navnet. Rate limit: 3.000
fliser pr. minut pr. klient med samme nøgle og tabel som nedenfor; et A4-print i 300 dpi er 88-352 fliser
pr. lag, og en spejdergruppe kan dele én IP.

## Rate limit på `/api/stednavne`

60 forespørgsler pr. minut pr. klient. Nøglen er `CF-Connecting-IP` (sat af Cloudflare), ellers
**sidste** `X-Forwarded-For`-værdi (den første kan klienten selv sætte). Ved overløb af nøgletabellen
fjernes kun de ældste vinduer. Tælleren ligger i processens hukommelse og nulstilles ved genstart.

### North Atlantic and Finnish maps

Only gis.lmi.is is a new browser origin (CORS WMS and WFS, img-src and connect-src).
api.dataforsyningen.dk, gis.us.fo, www.mapant.fi and
avoin-karttakuva.maanmittauslaitos.fi are contacted by the tile route for
these layers. The latter three need no browser CSP permission. /api/nls
reveals only Finnish and Swedish configuration flags. The server alone
contacts maps.lantmateriet.se with Basic authentication. Swedish tiles
use no-store and are excluded from offline saving. GeoNames is a local snapshot.
