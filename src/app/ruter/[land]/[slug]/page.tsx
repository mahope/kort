import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBrand } from "@/config/brand";
import { ProfileChart } from "@/components/sidebar/ElevationProfile";
import { RouteMapPreview } from "@/components/ruter/RouteMapPreview";
import { gpxDownloadPath, KIND_LABELS, routePagePath, type RouteDetail, type RouteSummary, ROUTE_HIGHLIGHT } from "@/lib/ruter/catalogue";
import { distanceToBboxKm, formatKm } from "@/lib/ruter/filter";
import { countryLabel, profileData, routeFacts, routeNotes, summaryLine } from "@/lib/ruter/present";
import { fetchCountryIndex, fetchRouteDetail } from "@/lib/ruter/server";
import { LINK_CLASS } from "@/lib/ui/linkClasses";

type Props = { params: Promise<{ land: string; slug: string }> };

// Rendered on first request and kept for a day; the catalogue changes weekly.
export const revalidate = 86400;
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

async function getRoute({ params }: Props): Promise<{ route: RouteDetail; nearby: RouteSummary[] }> {
  const { land, slug } = await params;
  if (getBrand().id !== "mahoje") notFound();
  const index = await fetchCountryIndex(land);
  const summary = index?.find((r) => r.slug === slug);
  if (!index || !summary) notFound();
  const route = await fetchRouteDetail(land, summary.id);
  if (!route) notFound();
  const nearby = index
    .filter((r) => r.id !== route.id && r.kind === route.kind)
    .map((r) => ({ r, d: distanceToBboxKm(route.start[0], route.start[1], r.bbox) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 8)
    .map(({ r }) => r);
  return { route, nearby };
}

function kindNoun(route: RouteDetail): string {
  return { hiking: "vandrerute", running: "løberute", cycle: "cykelrute", mtb: "mountainbikerute", riding: "riderute", paddle: "kano- og kajakrute" }[route.kind];
}

function lead(route: RouteDetail): string {
  const where = route.country === "dk" && route.owner ? `, registreret af ${route.owner}` : ` i ${countryLabel(route.country)}`;
  return `${route.loop ? "Rundtur" : "Rute"} på ${formatKm(route.lengthKm)}${where}. Se ruten på et topografisk kort, hent den som GPX eller print den.`;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { route } = await getRoute(props);
  const title = `${route.name}: ${formatKm(route.lengthKm)} ${kindNoun(route)}`;
  const description = (route.description ?? lead(route)).slice(0, 160);
  const url = routePagePath(route);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, locale: "da_DK", type: "article", images: ["/opengraph-image"] },
    twitter: { title, description, card: "summary_large_image", images: ["/opengraph-image"] },
  };
}

export default async function RoutePage(props: Props) {
  const { route, nearby } = await getRoute(props);
  const baseUrl = getBrand().baseUrl;
  const mapHref = `/?rute=${route.key}`;
  const profile = profileData(route);
  const schema = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Ruter", item: `${baseUrl}/ruter` },
        { "@type": "ListItem", position: 2, name: route.name, item: baseUrl + routePagePath(route) },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "Place",
      name: route.name,
      description: route.description ?? lead(route),
      geo: { "@type": "GeoCoordinates", longitude: route.start[0], latitude: route.start[1] },
    },
  ];

  return (
    <main className="mx-auto max-w-3xl px-6 pb-12 text-foreground sm:px-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />
      <header className="flex items-baseline gap-2 border-b border-border py-4">
        <Link prefetch={false} href="/" className="inline-flex min-h-11 items-center font-display text-2xl">Topokortet</Link>
        <span className="text-sm text-text-secondary">af Mahoje</span>
      </header>
      <nav aria-label="Brødkrummer" className="pt-4 text-sm text-text-secondary">
        <Link prefetch={false} href="/ruter" className={LINK_CLASS}>Ruter</Link> › {countryLabel(route.country)} › {KIND_LABELS[route.kind]}
      </nav>
      <article className="space-y-5 py-6 leading-relaxed sm:py-8">
        <h1 className="text-4xl leading-tight text-balance sm:text-5xl">{route.name}</h1>
        <p className="text-lg leading-relaxed">{lead(route)}</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <a href={mapHref} className="inline-flex min-h-12 items-center rounded bg-primary px-5 font-semibold text-on-primary hover:bg-primary-hover">
            Vis på kortet og print
          </a>
          <a href={gpxDownloadPath(route)} className={`inline-flex min-h-11 items-center ${LINK_CLASS}`}>Hent GPX</a>
        </div>
        <RouteMapPreview route={route} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5">
          {routeFacts(route).map((f) => (
            <div key={f.label} className="contents">
              <dt className="text-text-secondary">{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
        {profile && <ProfileChart profile={{ name: "Højdeprofil", data: profile, color: ROUTE_HIGHLIGHT }} />}
        {route.description && (
          <section>
            <h2 className="mb-2 text-2xl">Om ruten</h2>
            <p>{route.description}</p>
            <p className="mt-1 text-sm text-text-secondary">Beskrivelsen er fra {route.source === "GeoFA" ? `GeoFA${route.owner ? ` (${route.owner})` : ""}` : "OpenStreetMap"}.</p>
          </section>
        )}
        {routeNotes(route).map((n) => <p key={n} className="text-sm text-text-secondary">{n}</p>)}
        <p className="text-sm text-text-secondary">
          Følg skiltningen på stedet: ruter kan være lagt om, siden data blev hentet{route.updatedAt ? ` (sidst ændret ${new Date(route.updatedAt).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" })})` : ""}.
          {route.link && <> <a className={LINK_CLASS} href={route.link} rel="nofollow noopener" target="_blank">Mere om ruten hos den ansvarlige</a>.</>}
        </p>
      </article>
      {nearby.length > 0 && (
        <nav aria-label="Ruter i nærheden" className="border-y border-border py-5">
          <h2 className="mb-3 text-2xl">{KIND_LABELS[route.kind]} i nærheden</h2>
          <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {nearby.map((r) => (
              <li key={r.key}>
                <Link prefetch={false} className={`inline-flex min-h-11 flex-col justify-center ${LINK_CLASS}`} href={routePagePath(r)}>
                  {r.name}
                  <span className="text-xs text-text-secondary no-underline">{summaryLine(r)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <footer className="space-y-3 pt-6 text-sm leading-relaxed text-text-secondary">
        <p>
          {route.credit.replace(/\s*\(https?:[^)]*\)/g, "")}.{" "}
          <a className={LINK_CLASS} href={route.sourceUrl} rel="noopener" target="_blank">
            {route.source === "GeoFA" ? "Om GeoFA" : "Ruten på OpenStreetMap"}
          </a>
          {route.source === "GeoFA" && <> · <a className={LINK_CLASS} href="https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/">Vilkår</a></>}
          {route.source === "OpenStreetMap" && <> · <a className={LINK_CLASS} href="https://www.openstreetmap.org/copyright">ODbL</a></>}
        </p>
        <Link prefetch={false} className={`inline-flex min-h-11 items-center ${LINK_CLASS}`} href="/kilder">Datakilder og licenser</Link>
      </footer>
    </main>
  );
}
