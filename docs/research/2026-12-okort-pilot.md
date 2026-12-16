# Automatic orienteering map pilot, 16 December 2026

**Useful for reconnaissance and as a fieldwork draft.** There is no measured
80% accuracy claim. Both the Danish pilot and the Finnish reference are
machine-generated. Neither one validates a Danish path or its runnability.

[Build instructions, thresholds and national estimate](../../scripts/okort/README.md)
cover the 2023 LAZ and current GeoDanmark WFS inputs. Rold Skov covers
E549–554 km, N6293–6298 km. The Silkeborg control covers E532–534 km,
N6220–6222 km, all in EPSG:25832 with exclusive upper limits. Total 29 km².
The control includes forest, slopes, buildings and the edge of town.

## Visual review

I compared the app and print with a [MapAnt forest sample](https://www.mapant.fi/image.php?west=363000&south=6689000&east=364000&north=6690000&width=1000&height=1000&zoom=1)
and a [built-up sample](https://www.mapant.fi/image.php?west=374000&south=6678000&east=375000&north=6679000&width=800&height=800&zoom=1).
These are style references from different terrain. The Finnish samples are
not redistributed here.

* [Rold z14](../screenshots/okort/rold-z14.webp) shows the relief and clearings
  well. The 2.5 m lines and intermediate form lines compete for space on the
  slopes. The repeated parallel blue lines west of the lake are classified
  visible channels. Check these ditches in the field. The first render also
  had spokes across open water. Filtering invisible water-network links removed
  112 of 348 features in sheet 6295_552, including pipes and through-lake links.
* [Rold z16](../screenshots/okort/rold-z16.webp) shows a useful contrast between
  the rectangular stand, white woodland and open ground. The green is more
  continuous and mottled than in the Finnish forest sample. Canopy returns
  cannot establish how easily a runner can cross the stand. Yellow is pale
  and can include road clearings. Independent sheet edges need buffered rendering.
* [Rold z17](../screenshots/okort/rold-z17.webp) makes the stream bend, road
  junction and depression marks easy to inspect. Stepped vegetation and heavy
  brown lines are visible. Zooming further cannot recover detail. GeoDanmark
  paths use black dashes and roads use solid lines. MapAnt has more road classes,
  clearer width differences, marsh symbols and restricted areas. A black line
  does not establish access rights or the condition of a track.
* [Silkeborg z15](../screenshots/okort/silkeborg-z15.webp) separates steep wooded
  slopes from buildings and small paths, but private gardens remain easy to
  confuse with open forest. A lack of green is no proof of fast running.
* [A4 PDF](../screenshots/okort/rold-a4-10000-300dpi.pdf) and
  [page preview](../screenshots/okort/rold-a4-10000-300dpi.webp) were exported
  from Kort at 1:10,000. The 190 × 277 mm map contains 2244 × 3272 pixels,
  consistent with 300 dpi. At 56.8° N a z17 pixel spans about 0.65 m, below
  the 0.85 m paper pixel. The print has enough pixels. The density of small
  brown features still calls for generalisation. Print at actual size.
  See also [touch layout](../screenshots/okort/mobile.webp) and
  [Solaris](../screenshots/okort/solaris-z16.webp).

## What remains before competition use

Survey paths, fences, crossings, access, marshes and seasonal undergrowth.
Check every cliff and depression against terrain, add missing boulders and
small point features, and mark private land. Calibrate green against timed
runs in mature forest, plantations and farmland. Compare both sides of sheet
edges with overlapping LiDAR buffers. Generalise dense slopes and review
symbol dimensions, minimum separations, magnetic north and print colours with
an orienteering mapper. No field visit, matching surveyed course map, physical
print or ISOM compliance review was performed.

## Reproduction and checks

* Output outside Git at `~/dev/okort-out/okort-pilot.pmtiles`, 106,010,220 bytes,
  SHA-256 `d2b56dff5b6616235b11296ff9a95daa76109117b4f96f9364b887db86f31b7e`.
  Verified all 1,542 PNGs at z8–17 using the application's PMTiles reader.
* Sandbox-enabled Playwright against local production builds using the archive
  over HTTP Range. Both brands selected the layer in Rold, hid it between the
  sites and fell back to DTK25 for a missing archive. Offline tests used a mock
  cache and the real service worker code with network disabled. The first 16 KiB
  matched the final archive. Production hosting and device storage remain untested.
* A national run is a separate job. Extrapolation from forest sheets gives
  roughly 520 CPU-hours, 23.6 TB input and 183 GB final output. Use staged
  processing and revisit offline caching before expanding coverage.
