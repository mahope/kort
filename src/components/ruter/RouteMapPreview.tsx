import { routePreview } from "@/lib/ruter/preview";
import { ROUTE_HIGHLIGHT, type RouteDetail } from "@/lib/ruter/catalogue";

/** A static map of the route for its page (tiles + SVG line, no MapLibre). */
export function RouteMapPreview({ route }: { route: RouteDetail }) {
  const lines = route.geometry.type === "LineString" ? [route.geometry.coordinates] : route.geometry.coordinates;
  const p = routePreview(route.bbox, lines);
  return (
    <figure className="space-y-1">
      <svg
        viewBox={`${p.x} ${p.y} ${p.width} ${p.height}`}
        className="h-auto w-full rounded-lg border border-border bg-surface-secondary"
        role="img"
        aria-label={`Kort over ${route.name}`}
      >
        {p.tiles.map((t) => (
          <image key={t.href} href={t.href} x={t.x} y={t.y} width={256} height={256} />
        ))}
        <path d={p.path} fill="none" stroke="#ffffff" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.9} />
        <path d={p.path} fill="none" stroke={ROUTE_HIGHLIGHT} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={p.start[0]} cy={p.start[1]} r={7} fill="#15803d" stroke="#ffffff" strokeWidth={2.5} />
      </svg>
      <figcaption className="text-xs text-text-muted">
        Grøn prik: start. Baggrundskort:{" "}
        {p.credit === "kds" ? "© Klimadatastyrelsen, CC BY 4.0" : "© OpenStreetMap-bidragydere"}.
      </figcaption>
    </figure>
  );
}
