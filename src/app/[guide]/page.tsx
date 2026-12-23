import { AppStoreLink } from "@/components/ui/AppStoreLink";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBrand } from "@/config/brand";
import { guides } from "@/config/guides";
import { DDM_TERMS_URL, KDS_LICENCE_URL, SOEKORT_CREDITS } from "@/lib/map/sources";
import { OKORT_CREDIT } from "@/lib/map/okort";
import { LINK_CLASS } from "@/lib/ui/linkClasses";

type Props = { params: Promise<{ guide: string }> };
export const dynamicParams = false;

export function generateStaticParams() {
  return getBrand().id === "mahoje" ? guides.map(({ slug }) => ({ guide: slug })) : [];
}

async function getGuide({ params }: Props) {
  const { guide } = await params;
  const entry = guides.find(({ slug }) => slug === guide);
  if (!entry || getBrand().id !== "mahoje") notFound();
  return entry;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { title, intro: description, slug, imageAlt } = await getGuide(props);
  const url = "/" + slug;
  const images = [{ url: `/guides/${slug}-og.jpg`, width: 1200, height: 630, alt: imageAlt }];
  return {
    title, description,
    alternates: { canonical: url },
    openGraph: { title, description, url, locale: "da_DK", type: "article", images },
    twitter: { title, description, card: "summary_large_image", images },
  };
}

export default async function GuidePage(props: Props) {
  const { title, intro, imageAlt, maps, steps, faq, slug } = await getGuide(props);
  const schema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    url: getBrand().baseUrl + "/" + slug,
    mainEntity: faq.map(([name, text]) => ({
      "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text },
    })),
  };

  return (
    <main className="mx-auto max-w-3xl px-6 pb-12 text-foreground sm:px-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />
      <header className="flex items-baseline gap-2 border-b border-border py-4">
        <Link prefetch={false} href="/" className="inline-flex min-h-11 items-center font-display text-2xl">Topokortet</Link>
        <span className="text-sm text-text-secondary">af Mahoje</span>
      </header>
      <article className="space-y-5 py-9 leading-relaxed sm:py-12">
        <h1 className="text-4xl leading-tight text-balance sm:text-5xl">{title}</h1>
        <p className="text-lg leading-relaxed">{intro}</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-4">
          {maps.map(([label, query], index) => (
            <a key={query} href={`/?${query}`} className={index === 0
              ? "inline-flex min-h-12 items-center rounded bg-primary px-5 font-semibold text-on-primary hover:bg-primary-hover"
              : `inline-flex min-h-11 items-center ${LINK_CLASS}`}>{label}</a>
          ))}
        </div>
        <Image
          src={`/guides/${slug}.webp`}
          alt={imageAlt}
          width={1376}
          height={918}
          sizes="(min-width: 768px) 688px, 100vw"
          className="h-auto w-full rounded border border-border"
          preload
        />
        {steps.map((text) => <p key={text}>{text}</p>)}
        {faq.map(([question, answer]) => (
          <section className="border-t border-border pt-5" key={question}>
            <h2 className="mb-2 text-2xl">{question}</h2>
            <p>{answer}</p>
          </section>
        ))}
        {slug === "kort-app" && <AppStoreLink placering="guide" />}
        {slug === "kort-app" && <Link prefetch={false} className={LINK_CLASS} href="/app/hjaelp">Hjælp til Kort-appen</Link>}
      </article>
      <nav aria-label="Flere kort" className="border-y border-border py-5">
        <h2 className="mb-3 text-2xl">Flere kort</h2>
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {guides.filter((g) => g.slug !== slug).map((g) => (
            <li key={g.slug}><a className={`inline-flex min-h-11 items-center ${LINK_CLASS}`} href={`/${g.slug}`}>{g.title}</a></li>
          ))}
          <li><Link prefetch={false} href="/topografisk-kort-print" className={`inline-flex min-h-11 items-center ${LINK_CLASS}`}>Udskriv topografiske kort</Link></li>
        </ul>
      </nav>
      <footer className="space-y-3 pt-6 text-sm leading-relaxed text-text-secondary">
        <p>Kortdata © Klimadatastyrelsen, <a className={LINK_CLASS} href={KDS_LICENCE_URL}>CC BY 4.0</a>.</p>
        {slug === "orienteringskort" && <p>{OKORT_CREDIT}</p>}
        {slug === "soekort" && (
          <p>{SOEKORT_CREDITS.ddm} (<a className={LINK_CLASS} href={DDM_TERMS_URL}>vilkår</a>).
            {" "}{SOEKORT_CREDITS.emodnet}. {SOEKORT_CREDITS.novana}. Kyst, søer og sømærker © OpenStreetMap-bidragydere (ODbL) og OpenSeaMap.</p>
        )}
        <Link prefetch={false} className={`inline-flex min-h-11 items-center ${LINK_CLASS}`} href="/kilder">Datakilder og licenser</Link>
      </footer>
    </main>
  );
}
