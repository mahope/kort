# Danish depth charts, 16 December 2026

The largest improvement is visible in the narrow water at Svendborg and
Lillebælt. The channel now has a recognisable shape even with the base turned
off. In phase 2 the blue on topographic prints came mostly from the background
map. The old source box covered part of the upper left corner. The new warning
and credits run down the sides, with the colour key above the map. This leaves
more space for the map but the rotated credits are small on A4.

## Review checks

At 1:500,000 off Anholt, the [printed key](../screenshots/soekort-fase3/kattegat-legende.webp)
shows the darkest blue as 0–2 m for DDM and 0–10 m for EMODnet.
A two-sheet print at 1:250,000 showed those same ranges on the overview,
then 0–1 m for DDM on both sheets and 0–5 m for EMODnet on the eastern sheet.

The [offline panel](../screenshots/soekort-fase3/offline-opdatering.webp)
keeps areas saved with v1. In a local browser test a failed update left the
old cache entry in place. Retrying with the local v2 file replaced it, and
deleting the last area removed the file.

## Screen and print comparisons

The first link in each row is the earlier review's A4 page. The new pairs
show the app at 1440 × 900 and the entire downloaded portrait A4 page rendered
at 300 dpi. Both Søkort and Sømærker were enabled. The frames are centred on
the water being tested and may differ from the earlier review.

| Area | Phase 2 | Topografisk kort | Intet basiskort |
| --- | --- | --- | --- |
| Svendborgsund 1:25,000 | [A4](2026-12-helhedsgennemgang/svendborgsund-fase2-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/svendborgsund-topo-skaerm.webp) / [A4](../screenshots/soekort-fase3/svendborgsund-topo-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/svendborgsund-intet-skaerm.webp) / [A4](../screenshots/soekort-fase3/svendborgsund-intet-a4-300dpi.webp) |
| Lillebælt 1:50,000 | [A4](2026-12-helhedsgennemgang/lillebaelt-fase2-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/lillebaelt-topo-skaerm.webp) / [A4](../screenshots/soekort-fase3/lillebaelt-topo-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/lillebaelt-intet-skaerm.webp) / [A4](../screenshots/soekort-fase3/lillebaelt-intet-a4-300dpi.webp) |
| Limfjorden 1:50,000 | [A4](2026-12-helhedsgennemgang/limfjorden-fase2-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/limfjorden-topo-skaerm.webp) / [A4](../screenshots/soekort-fase3/limfjorden-topo-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/limfjorden-intet-skaerm.webp) / [A4](../screenshots/soekort-fase3/limfjorden-intet-a4-300dpi.webp) |
| Kattegat / Anholt 1:100,000 | [A4](2026-12-helhedsgennemgang/kattegat-anholt-fase2-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/kattegat-anholt-topo-skaerm.webp) / [A4](../screenshots/soekort-fase3/kattegat-anholt-topo-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/kattegat-anholt-intet-skaerm.webp) / [A4](../screenshots/soekort-fase3/kattegat-anholt-intet-a4-300dpi.webp) |
| Furesø 1:25,000 | [A4](2026-12-helhedsgennemgang/furesoe-fase2-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/furesoe-topo-skaerm.webp) / [A4](../screenshots/soekort-fase3/furesoe-topo-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/furesoe-intet-skaerm.webp) / [A4](../screenshots/soekort-fase3/furesoe-intet-a4-300dpi.webp) |
| Vejlesø 1:10,000 | [A4](2026-12-helhedsgennemgang/vejlesoe-fase2-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/vejlesoe-topo-skaerm.webp) / [A4](../screenshots/soekort-fase3/vejlesoe-topo-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/vejlesoe-intet-skaerm.webp) / [A4](../screenshots/soekort-fase3/vejlesoe-intet-a4-300dpi.webp) |
| Mossø, Rold Skov 1:5,000 | [A4](2026-12-helhedsgennemgang/rold-mossoe-fase2-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/mossoe-topo-skaerm.webp) / [A4](../screenshots/soekort-fase3/mossoe-topo-a4-300dpi.webp) | [Screen](../screenshots/soekort-fase3/mossoe-intet-skaerm.webp) / [A4](../screenshots/soekort-fase3/mossoe-intet-a4-300dpi.webp) |

- **Svendborgsund** has a continuous pale channel between darker shallows.
  The coloured buoys stand out without long light descriptions. Soundings are
  still sparse in the narrowest parts.
- **Lillebælt** shows the steep change near the shore. In the tightest bends
  several metre bands merge visually at this scale.
- **Limfjorden** shows a clear difference between the broad shallow shelf and
  the channel. The regular spacing of numbers on the shelf looks mechanical.
- **Anholt** has a distinct dark reef extending east of the island. Water
  deeper than 10 m is nearly white in the shallow-water style. Contours and
  numbers carry the detail there. The island now selects the Danish base.
- **Furesø and Vejlesø** have no survey in this NOVANA extract. The topographic
  map still shows its original water colour. With no base the frame is empty.
  The PDF says “Ingen dybdedata i udsnittet”. A survey is needed to improve
  these two locations.
- **Mossø in Rold Skov** is the additional lake control. Its small footprint
  makes the nested depth bands easy to inspect on the blank base. A narrow
  white strip remains along the east shore where the coloured bands end
  inside the lake outline.

MapLibre places depth text with halos and collision checks. It cannot detect
letters baked into a raster. Filled water can mask names or bridges in the
base image, and coastlines from two sources can disagree at quays. The OSM
cut improves the shoreline, but the 50 m model cannot resolve small harbour
features. Coastal fill extends nearby model values up to 1 km before clipping.
The marks are a static OSM extract. **Use official charts for navigation.**

## Archive checks and reproduction

The [builder](../../scripts/soekort/ddm-pmtiles/README.md) produced
`~/dev/soekort-out/soekort-v2.pmtiles` (90,735,284 bytes, zoom 5–14,
170,271 tile entries, SHA-256
`bceaf4adbbcafe80391dc645c1aebfa74f07d3ba012b0e042fe2d2f937e4b4a1`).
The old file is 64,584,452 bytes. The new header's tile offset plus length
matches the file size.

Counting distinct sounding coordinates in a 5 × 5 tile window at z14 around
Svendborgsund gave 2 before and 76 after. At z11, 3 × 3 windows at Lillebælt
and Anholt went from zero to 1,600 and 3,551 respectively. These counts
precede collision filtering and cover more than the print. Sampled z10 tiles
around Skagerrak and Bornholm contain 30 and 50 m contours. Some detailed
DDM tiles already had both levels in phase 2. Phase 3 emphasises them and
adds the missing 30 m lines to overview and EMODnet data.

Build with the intended URL and run the local capture from the repository root.

```sh
NEXT_PUBLIC_SOEKORT_URL=https://tiles.mahoje.dk/soekort-v2.pmtiles npm run build
node scripts/capture-soekort.mjs --fase3
```

The script uses Playwright from ~/dev/shots, the local Datafordeler key and
the builder's kort-ddm image. It serves the local archive through intercepted
HTTP ranges, bypassing the service worker. PDFs stay in ~/dev/soekort-out/pdf/.
Use `ONLY=lillebaelt` to repeat one pair. This checks rendering and export.
Service worker behaviour is covered by unit tests. Remote CORS, byte ranges
and HEAD still need checking when the file is published.
