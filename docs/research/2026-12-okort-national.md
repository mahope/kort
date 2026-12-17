# Planning a Danish orienteering map, 17 December 2026

Only the catalogue and a 2 × 2 km Rold Skov sample were exercised. No country
download, national rendering, infrastructure provisioning or publication took
place. The [operator instructions](../../scripts/okort/README.md) cover the
commands and directory layout. The [pilot](2026-12-okort-pilot.md) explains
the map style and fieldwork limitations. Map data © Klimadatastyrelsen,
DHM 2023 and GeoDanmark, CC BY 4.0. Terrain rendered with Karttapullautin.

## Size and scheduling

The 502 metadata pages of GetAvailablePointCloudFileDownloads for Punktsky2023
contained 50,135 distinct kilometre sheets, 14,377,341,613,330 bytes. The mean is
287 MB, median 272 MB, p90 475 MB and maximum 1,558 MB. Use the catalogue
sizes for scheduling. The pilot forest average of 470 MB overstates national
input. All storage and throughput figures below use decimal units.

Group southwest corners by taking the floor of each EPSG:25832 kilometre
coordinate divided by ten. Add every existing sheet touching a target by
edge or corner once per block. Coastal blocks can have fewer than 100 targets.
Keep the full catalogue when selecting a region so its boundary retains context.

| Plan | Jobs | Repeated ring sheets | LAZ including rings | Jobs above 54 GB |
|---|---:|---:|---:|---:|
| 10 km | 660 | 21,730 | 20.695 TB | 277 |
| Split oversized blocks once at 5 km | 1,491 | 36,049 | 25.753 TB | 1 |

The first plan has 341 complete blocks. Ring traffic adds 43.94%. The mean
download is 31.36 GB, median 35.41 GB, p90 54.21 GB and maximum 80.30 GB.
An idealised full block with 144 average inputs downloads 41.3 GB and emits
100 sheet pairs. Using the pilot's 188 MB for 29 sheets gives about 648 MB
per full block and 325 GB nationwide. Measure again across land uses.

The proposed small workers have 4 vCPU, 8 GB RAM, 54 GB free and roughly
1.2 Gbit/s links. The preflight requires uncached LAZ plus 16 times the
largest target LAZ for temporary point data, 30 MB per target for WFS and maps,
and 2 GB reserve. This heuristic reflects concurrent XYZ staging and copies.
It cannot guarantee a bound on decompression or memory. For cold 10 km jobs,
median required space is 50.38 GB, p90 74.08 GB and maximum 105.18 GB.
Check free bytes **after** setup. Under the split plan send 6160_500 to a
larger disk (56.28 GB required). Splitting costs another 5.06 TB. Keep plans,
scratch directories and manifests separate.

### Throughput

One connection delivered about 1 MB/s and eight on one host each held that rate
in the initial measurement. At that rate the theoretical transfer floor in
hours is total bytes / (3.6 billion × N), with N active connections across all
workers. This assumes provider approval and no shared bottleneck.

| Connections | 10 km plan | Split plan |
|---:|---:|---:|
| 8 | 718.6 h | 894.2 h |
| 80 | 71.9 h | 89.4 h |
| 800 | 7.2 h | 8.9 h |

These are arithmetic scenarios, not recommended connection counts. A typical
full block takes about 86 minutes of transfer at eight connections. A worker
downloads before rendering, so add render wall time, WFS, upload, retries and
the final central pack. Stragglers reduce effective connection utilisation.

The original forest pilot used 36 CPU seconds/km², about one CPU-hour per full
block and 501 CPU-hours nationwide. At 1.4 CPU seconds/km² packing adds about
19.5 CPU-hours before verification. These old numbers exclude neighbour
decompression. Each 2 × 2 render group reads up to 16 inputs. Adjacent groups
share the disk cache but decompress overlapping LAZ again.

## Edge experiment

The southwest target is 6294_550. Compare the four interior joins against the
same four original pilot PNGs. For each of 2,400 positions on each join, take
the absolute difference between the two adjacent pixels in each RGB channel
and average all 28,800 values (0–255). This measures abrupt changes, including
legitimate linework. It cannot certify geometric continuity or field accuracy.

| Join | Isolated | Padded |
|---|---:|---:|
| Vertical, south | 41.48 | 15.70 |
| Vertical, north | 35.90 | 14.35 |
| Horizontal, west | 37.22 | 16.91 |
| Horizontal, east | 29.79 | 14.69 |
| Mean | 36.10 | 15.41 |

All four improved, with a 57.3% drop overall. In the inspected crop the brown
contour below the building crosses the centre more smoothly. Small steps and
changes in green shading remain. Padding reduces joins without guaranteeing
identical pixels or consistent local contour classification.

Reproduce from a copy of the old sheets and the completed worker directory:

```sh
node scripts/okort/seams.mjs "$OLD" "$WORK/6294_550" 550 6294 docs/screenshots/okort
```

[Before](../screenshots/okort/seam-before.png) and
[after](../screenshots/okort/seam-after.png) show the same 600 × 800 pixel crop
across the southern vertical join. The boundary runs down the centre.

## Real worker measurement

One run on agent-worker used JOBS=8 and no UPLOAD. Eight ring files were
preseeded from copies of the pilot to exercise resume. The other eight LAZ
files were fetched and matched the original copies byte for byte. All 20 WFS
responses were requested live. One partial LAZ restarted. The reported rate
is useful LAZ bytes over the entire download stage, including retry and WFS
time. It excludes retransmitted bytes and WFS payload sizes.

| Stage | Seconds | CPU seconds | Bytes |
|---|---:|---:|---:|
| Download | 770.396 | 116.50 | 3,795,401,931 |
| Render | 336.434 | 554.29 | 14,495,744 |
| Verify | 0.221 | 0.23 | 14,495,744 |

Total LAZ input was 7,605,557,066 bytes. Effective download rate was 4.927 MB/s.
The block directory peaked at 13,119,254,528 allocated bytes sampled every two
seconds. Short spikes can be missed. Render and verify report allocated sheet
space, including directories. CPU includes waited-for children on Linux. Only
four PNG/PGW pairs were emitted. No LAZ remained. A second check of the copied
pairs with no key skipped both download and render. Central packing verified
259 tiles at z8–17 with 15,188,821 bytes of tile data.

The measured 138.6 CPU seconds per target imply **3.85 CPU-hours per full
forest block** or **about 1,930 CPU-hours** if repeated across the country,
before download CPU, packing and verification. At perfect four-core utilisation
that is 58 minutes per full block. The observed render wall rate instead implies
140 minutes per 100 sheets. This small, dense sample on a shared host cannot
predict throughput on a dedicated worker. Use the higher padded cost for early
budgeting and recalibrate the planner's historical cpuSeconds baseline after
the regional trial. At 3.62 MB per finished sheet pair the sample implies
about 182 GB of sheets nationwide. Retain the larger pilot storage allowance.

## Central pack and storage

Plan for about 325 GB of pilot-style rendered outputs, 183 GB of staged PNGs
and a 183 GB archive, about 691 GB before allocation overhead. Use at least
1 TB free and three million free inodes for a new build. Retaining a previous
archive or a second staging tree requires additional room. The worker's final
PNG plus PGW layout may use substantially less than the pilot directory,
which also retained intermediate terrain. Avoid storing LAZ centrally.

A coordinate-only enumeration yielded 1,725,169 z17 tiles and 2,309,578 total
at z8–17. With synthetic tile lengths the directory calculation produced 564
leaves and a 1,664-byte compressed root. The actual length depends on content.
The packer checks the PMTiles 16 KiB initial range limit. It hashes the source
images, uses a 12-sheet raster cache, stages at most 4,096 tiles per shard and
writes directory batches in Hilbert order. Verification streams directory
entries and compares tile payloads with the archive through the app reader.
A full-scale I/O or RAM benchmark is still needed.

DDKN edges cut through Web Mercator tiles. A future distributed z17 pass would
need a single owner per global tile, access to every intersecting rendered
neighbour and identical reprojection. Resolve boundary tiles before building
parents from all four global children, including transparent sea. Merging
independent partial pyramids after resampling would preserve clipped seams.
Keep one central pass for now.

## Release gates

1. **One block.** Confirm the provider's bulk-use conditions and permitted
   aggregate concurrency. On a clean worker test setup, one complete 10 km
   block, interrupted transfers, upload to isolated storage, checksums and
   recovery. Measure memory, disk, CPU and wall time on the intended hardware.
   Exercise tiny coastal returns separately. The catalogue contains 298 files
   below 10 kB. Sparse LAS bounds or insufficient terrain can break rendering.
   Quarantine failures and review coverage before accepting output.
2. **One region.** Freeze catalogue, code revision, renderer and settings.
   Select adjacent blocks from one plan including forest, towns, coast and
   farmland. Review joins across worker boundaries and compare survey samples.
   Capture HTTP error counts, throttling, retry cost, disk peaks and WFS
   completeness. Test packing, byte verification, Range reads, CORS and print
   on a regional archive. Stop on provider limits or invalid sheets.
3. **Country, only after approval.** Schedule with one owner per ID and a
   global rate limit. Retry failed jobs in place. Reconcile all 50,135 pairs
   and checksums with the frozen plan before locking central inputs. Verify
   the complete archive, inspect regional samples and retain the prior version
   for rollback. Publish separately only after hosting and offline policy review.

The 10 km plan implies 71,865 point-file fetches plus individual ID lookups
without retries. Five GeoDanmark layers per target mean 250,675 WFS requests.
Avoid WFS for rings. Confirm quotas, bulk alternatives, attribution and snapshot
consistency with the provider. Pause scheduling on 429s or persistent failures.
Do not infer permission from the eight-connection measurement.

Budget storage and egress for a roughly 183 GB versioned object, HTTP Range
support and correct cross-origin headers. Check range caching and maximum file
sizes at every proxy. Keep the pilot URL unchanged. Replace the whole-file
offline workflow with bounded regional downloads before enabling national use.
