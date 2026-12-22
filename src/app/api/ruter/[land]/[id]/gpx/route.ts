import { NextResponse, type NextRequest } from "next/server";
import { clientKey } from "@/lib/api/clientKey";
import { isCountryCode, isRouteId, routeFileUrl } from "@/lib/ruter/catalogue";
import { createRateLimiter } from "@/lib/stednavne/rateLimit";

// A catalogue route's GPX as a download. The file lives on the catalogue host;
// a cross-origin link cannot force a download, so this route passes it on with
// Content-Disposition. Only <country>/<id> from the catalogue's own patterns,
// one fixed host: not an open proxy.
export const runtime = "nodejs";

const limiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
const NO_STORE = { "Cache-Control": "no-store" };
/** GPX files of the longest trails are a few MB; anything larger is not ours. */
const MAX_BYTES = 20_000_000;

export async function GET(req: NextRequest, { params }: { params: Promise<{ land: string; id: string }> }) {
  const { land, id } = await params;
  if (!isCountryCode(land) || !isRouteId(id)) {
    return NextResponse.json({ error: "Ukendt rute" }, { status: 404, headers: NO_STORE });
  }
  const rate = limiter.hit(clientKey(req));
  if (!rate.ok) {
    return NextResponse.json(
      { error: "For mange forespørgsler" },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }
  let upstream: Response;
  try {
    upstream = await fetch(routeFileUrl(land, id, "gpx"), { next: { revalidate: 86400 } });
  } catch {
    return NextResponse.json({ error: "Rutekataloget svarer ikke" }, { status: 502, headers: NO_STORE });
  }
  if (upstream.status === 404) return NextResponse.json({ error: "Ukendt rute" }, { status: 404, headers: NO_STORE });
  if (!upstream.ok) return NextResponse.json({ error: "Rutekataloget svarer ikke" }, { status: 502, headers: NO_STORE });
  const body = await upstream.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return NextResponse.json({ error: "Filen er for stor" }, { status: 502, headers: NO_STORE });
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/gpx+xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${land}-${id}.gpx"`,
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
