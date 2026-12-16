import type { Metadata } from "next";
import Link from "next/link";
import { LINK_CLASS } from "@/lib/ui/linkClasses";

export const metadata: Metadata = {
  title: "Hjælp til Kort-appen",
  description:
    "Hjælp og kontakt for Kort-appen: position og kompas, sporoptagelse, offline-kort og print af kort som PDF.",
  alternates: { canonical: "/app/hjaelp" },
};

const QA: { q: string; a: string }[] = [
  {
    q: "Kortet viser ikke min position",
    a: "Giv Kort adgang til din position under Indstillinger på telefonen. Under åben himmel finder GPS'en dig hurtigst.",
  },
  {
    q: "Sporet stopper, når skærmen slukker",
    a: "På iPhone skal Kort altid have adgang til positionen, mens du optager. På Android skal du lade notifikationen fra Kort stå, og batterispareren må ikke begrænse appen.",
  },
  {
    q: "Offline-kort",
    a: "Zoom ind på området, vælg Offline og hent det. Kun danske kort fra Klimadatastyrelsen kan hentes til offline brug. Andre lag vises kun med internet.",
  },
  {
    q: "Print og PDF",
    a: "Vælg Print, papirformat, målestok og om du vil have UTM-gitter og spor med. PDF'en laves på telefonen og kan deles eller udskrives. Udskriv i 100 % (faktisk størrelse), så målestokken passer.",
  },
  {
    q: "Søkort og havdybder",
    a: "Hav- og søkortlagene er ikke godkendte søkort og må ikke bruges til navigation.",
  },
];

const QA_EN: { q: string; a: string }[] = [
  {
    q: "The map does not show my location",
    a: "Allow Kort to use your location in the phone's Settings. GPS finds you fastest under open sky.",
  },
  {
    q: "Recording stops when the screen turns off",
    a: "On iPhone, set Kort's location access to Always while you record. On Android, keep Kort's notification and make sure battery saving does not restrict the app.",
  },
  {
    q: "Offline maps",
    a: "Zoom in on the area, choose Offline and download it. Only Danish maps from the Danish Agency for Climate Data can be saved offline.",
  },
  {
    q: "Printing and PDF",
    a: "Choose Print, the paper size, scale, UTM grid and tracks. The PDF is made on the phone. Print at 100% (actual size) so the scale is right.",
  },
  {
    q: "Sea charts and depths",
    a: "The sea and lake layers are not official nautical charts and must not be used for navigation.",
  },
];

export default function AppHelpPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-2xl px-6 py-16">
        <Link
          href="/"
          prefetch={false}
          className="inline-flex items-center gap-1.5 text-sm text-primary hover:text-primary-hover transition-colors mb-10"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Til kortet
        </Link>

        <h1 className="text-3xl font-bold mb-2">Hjælp til Kort-appen</h1>
        <p className="text-text-secondary mb-10">
          Kort er en gratis app til iPhone, iPad og Android med danske topografiske kort, GPS, kompas, UTM og MGRS,
          sporoptagelse, offline-kort og print af kort som PDF. Med det valgfrie engangskøb Kort Plus får du
          ubegrænsede offline-pakker og print i A3 og A2 samt på flere ark.{" "}
          <a href="#english" className={LINK_CLASS}>
            English below
          </a>
          .
        </p>

        <div className="space-y-8 text-[15px] leading-relaxed">
          <section>
            <h2 className="text-lg font-semibold mb-2">Skriv til mig</h2>
            <p className="text-text-secondary">
              Har du et spørgsmål, en fejl eller en idé? Skriv til{" "}
              <a href="mailto:mads@mahoje.dk?subject=Kort-appen" className={LINK_CLASS}>
                mads@mahoje.dk
              </a>
              , så svarer jeg, så snart jeg kan. Skriv gerne, hvilken telefon du bruger.
            </p>
          </section>

          {QA.map(({ q, a }) => (
            <section key={q}>
              <h2 className="text-lg font-semibold mb-2">{q}</h2>
              <p className="text-text-secondary">{a}</p>
            </section>
          ))}

          <section>
            <h2 className="text-lg font-semibold mb-2">Privatliv og kilder</h2>
            <p className="text-text-secondary">
              Appen har ingen konto og ingen sporing. Købsstatus kontrolleres via RevenueCat. Læs{" "}
              <Link href="/app/privatliv" prefetch={false} className={LINK_CLASS}>
                privatlivspolitikken
              </Link>{" "}
              og{" "}
              <Link href="/kilder" prefetch={false} className={LINK_CLASS}>
                hvor kortene kommer fra
              </Link>
              .
            </p>
          </section>

          <hr className="border-border" />

          <section id="english" lang="en" className="space-y-6">
            <h2 className="text-2xl font-bold">Kort app help</h2>
            <p className="text-text-secondary">
              Questions, bugs or ideas: write to{" "}
              <a href="mailto:mads@mahoje.dk?subject=Kort%20app" className={LINK_CLASS}>
                mads@mahoje.dk
              </a>
              . The app is free to use, with an optional one-time purchase of Kort Plus for unlimited offline packages
              and printing in A3 and A2 and on multiple sheets. Purchase status is checked via RevenueCat. Privacy:{" "}
              <Link href="/app/privatliv#english" prefetch={false} className={LINK_CLASS}>
                Kort app privacy policy
              </Link>
              .
            </p>
            {QA_EN.map(({ q, a }) => (
              <div key={q}>
                <h3 className="font-semibold mb-1">{q}</h3>
                <p className="text-text-secondary">{a}</p>
              </div>
            ))}
          </section>
        </div>
      </div>
    </main>
  );
}
