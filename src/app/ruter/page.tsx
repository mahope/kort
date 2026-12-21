import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBrand } from "@/config/brand";
import { countryLabel } from "@/lib/ruter/present";
import { fetchManifest } from "@/lib/ruter/server";
import { LINK_CLASS } from "@/lib/ui/linkClasses";

// Rendered per request so a build without the catalogue host never freezes an
// empty list; the manifest itself is cached for a day (src/lib/ruter/server.ts).
export const dynamic = "force-dynamic";

const title = "Vandreruter i Danmark og Europa";
const description =
  "Find officielle danske vandre-, cykel-, MTB-, ride- og kanoruter fra kommunerne og afmærkede vandreruter i nabolandene, Norden og Alperne. Se dem på et topografisk kort, hent GPX og print.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/ruter" },
  openGraph: { title, description, url: "/ruter", locale: "da_DK", type: "website", images: ["/opengraph-image"] },
};

export default async function RuterPage() {
  if (getBrand().id !== "mahoje") notFound();
  const manifest = await fetchManifest().catch(() => null);
  const countries = Object.entries(manifest?.countries ?? {}).sort(([a], [b]) => (a === "dk" ? -1 : b === "dk" ? 1 : countryLabel(a).localeCompare(countryLabel(b), "da")));

  return (
    <main className="mx-auto max-w-3xl px-6 pb-12 text-foreground sm:px-10">
      <header className="flex items-baseline gap-2 border-b border-border py-4">
        <Link prefetch={false} href="/" className="inline-flex min-h-11 items-center font-display text-2xl">Topokortet</Link>
        <span className="text-sm text-text-secondary">af Mahoje</span>
      </header>
      <article className="space-y-5 py-9 leading-relaxed sm:py-12">
        <h1 className="text-4xl leading-tight text-balance sm:text-5xl">{title}</h1>
        <p className="text-lg">
          Rutekataloget samler de ruter, kommunerne og Naturstyrelsen har registreret i GeoFA, og de afmærkede
          vandreruter i OpenStreetMap uden for Danmark. Find en rute nær dig under Ruter i kortets menu, se den
          fremhævet med start og retning, og print den som topografisk kort eller hent den som GPX.
        </p>
        <Link prefetch={false} href="/?ruter=1" className="inline-flex min-h-12 items-center rounded bg-primary px-5 font-semibold text-on-primary hover:bg-primary-hover">
          Find ruter på kortet
        </Link>
        {countries.length > 0 && (
          <section>
            <h2 className="mb-3 text-2xl">Lande i kataloget</h2>
            <ul className="divide-y divide-border border-y border-border">
              {countries.map(([cc, c]) => {
                const lng = (c.bbox[0] + c.bbox[2]) / 2;
                const lat = (c.bbox[1] + c.bbox[3]) / 2;
                return (
                  <li key={cc} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                    <Link prefetch={false} className={`inline-flex min-h-11 items-center ${LINK_CLASS}`} href={`/?c=${lat.toFixed(3)},${lng.toFixed(3)},${cc === "dk" ? 7 : 6}&ruter=1`}>
                      {countryLabel(cc)}
                    </Link>
                    <span className="text-sm text-text-secondary">
                      {c.count.toLocaleString("da-DK")} ruter, {c.km.toLocaleString("da-DK")} km, fra {c.source}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <p className="text-sm text-text-secondary">
          Ruterne følger kildernes data, som kan være forældede. Følg altid skiltningen på stedet. Hver rute har sin
          egen side med kort, fakta og kreditering; dem finder du fra ruten i kortets menu.
        </p>
      </article>
      <footer className="space-y-3 border-t border-border pt-6 text-sm leading-relaxed text-text-secondary">
        <p>
          Danske ruter: GeoFA, <a className={LINK_CLASS} href="https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/">@geodanmark</a> og den
          registrerende kommune eller myndighed, CC BY 4.0. Ruter uden for Danmark: © OpenStreetMap-bidragydere,{" "}
          <a className={LINK_CLASS} href="https://www.openstreetmap.org/copyright">ODbL</a>.
        </p>
        <Link prefetch={false} className={`inline-flex min-h-11 items-center ${LINK_CLASS}`} href="/kilder">Datakilder og licenser</Link>
      </footer>
    </main>
  );
}
