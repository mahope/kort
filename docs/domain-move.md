# Moving Topokortet

## Phase 1. Serve both origins

1. Save the current image digest and routing settings. Keep the existing DNS record and certificate for kort.mahoje.dk. Add topokortet.dk in Cloudflare and as a second HTTPS host on the same Dokploy service. Leave topokortet.com parked. Do not redirect.
2. Build with NEXT_PUBLIC_BRAND=mahoje and NEXT_PUBLIC_SITE_URL=https://topokortet.dk. Keep the separate Solaris build unchanged. Before sending traffic, add the new origin to tile CORS (including HEAD and Range), token restrictions and monitoring. Analytics: topokortet.dk reports to the same Umami website as kort.mahoje.dk, so no new site is needed.
3. Check both hosts return 200 without a Location header. Inspect the canonical, OG image, manifest and sitemap. Test map tiles, search, a shared position, PDF credits and offline reload. Verify both properties in Search Console and submit https://topokortet.dk/sitemap.xml.
4. Offline packages, service workers, bookmarks and storage belong to their origin. Keep the old site usable and tell users to download packages again on the new site before travelling. Never clear old storage or rename caches. For rollback restore the previous image and routes, keeping the old origin online.

## Phase 2. Only with explicit approval from Mads

1. Confirm the transition window for installed PWAs has elapsed. A redirect of the start URL can strand an installed app online even though its packages remain stored. Test an existing installation before rollout.
2. On kort.mahoje.dk only, bypass redirects for /app/privatliv and /app/hjaelp (including trailing slashes), /api and everything under /api/. These are permanent store and native app endpoints. Also keep /sw.js, /manifest.webmanifest, /_next/ and offline assets on the original origin. Restrict redirects to GET and HEAD for public HTML pages.
3. Test the rule temporarily with 302 and no caching. Set the destination to https://topokortet.dk plus the original path and full query, leaving the fragment to the browser. Check a deep map link in a browser and inspect headers with curl -I. Verify both support pages and a real API request still work directly. Switch to 301, check for a single hop and verify the destination returns 200.
4. In the old Search Console property open Settings, Change of address, select topokortet.dk and validate the move. Monitor indexing, errors, old endpoints and traffic on both origins. Keep DNS and TLS active for the app endpoints indefinitely.

Rollback: disable the rule, purge cached redirects on the old host and verify direct 200 responses again. Cancel the address change in the old property if submitted. Keep both origins serving the same content for clients with cached 301s. To reverse the canonical move as well, rebuild with the old origin, remove the move notice and resubmit the old sitemap.

## Store clicks on both origins

The map sidebar footer (`sidebar_bund`) and `/kort-app` (`guide`) use the same
store URLs from `src/config/brand.ts`. App Store gets `ct=<placement>`.
Google Play keeps the package ID and gets a URL-encoded `referrer` containing
`utm_source=web&utm_content=<placement>`.

On either production host, each badge click reports both `Outbound Link: Click`
with the destination URL and `app_butik_klik` with `butik` (`ios` or `android`)
and `placering` from the badge wrapper. Unknown placements use `andet`.
The shared Umami funnel measures outgoing clicks, not installs. Check the
build argument if the badges are missing. An explicit `NEXT_PUBLIC_APP_LINKS=off`
overrides the default.
