import type { Metadata } from "next";
import Link from "next/link";
import { LINK_CLASS } from "@/lib/ui/linkClasses";

export const metadata: Metadata = {
  title: "Privatlivspolitik for Kort-appen",
  description:
    "Hvad Kort-appen til iPhone, iPad og Android gør med dine oplysninger: ingen konto, ingen reklamer og ingen sporing. Position og spor bliver på telefonen.",
  alternates: { canonical: "/app/privatliv" },
};

const UPDATED = "3. december 2026";

export default function AppPrivacyPage() {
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

        <h1 className="text-3xl font-bold mb-2">Privatlivspolitik for Kort-appen</h1>
        <p className="text-text-secondary mb-10">
          Gælder appen Kort til iPhone, iPad og Android. Opdateret {UPDATED}.{" "}
          <a href="#english" className={LINK_CLASS}>
            English below
          </a>
          .
        </p>

        <div className="space-y-8 text-[15px] leading-relaxed">
          <section>
            <h2 className="text-lg font-semibold mb-2">Kort kort</h2>
            <p className="text-text-secondary">
              Kort har ingen konto, ingen reklamer, ingen statistik og ingen sporing. Vi gemmer kun de tekniske
              adgangslogs, der er beskrevet nedenfor. Din position, dine spor, dine offline-kort og de PDF&apos;er, du
              laver, bliver på din telefon, indtil du selv deler dem.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold mb-2">Din position</h2>
            <p className="text-text-secondary mb-2">
              Appen bruger din position til at vise, hvor du er på kortet, til kompas, afstand og retning, og til at
              optage et spor. Positionen bruges kun på telefonen og sendes ikke til os.
            </p>
            <p className="text-text-secondary">
              Når du selv starter en sporoptagelse, bruger appen din position, også når skærmen er slukket, indtil du
              stopper optagelsen. På Android vises en notifikation, så længe optagelsen kører, og på iPhone viser
              statuslinjen, at positionen bruges. Uden optagelse bruger appen kun positionen, mens den er åben.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold mb-2">Det, der bliver på telefonen</h2>
            <p className="text-text-secondary">
              Spor, importerede GPX-, GeoJSON- og KML-filer, hentede offline-områder og PDF&apos;er gemmes i appens egen
              mappe på telefonen. De kan komme med i telefonens egen sikkerhedskopi (iCloud eller Google). Sletter du
              appen, sletter du også dem.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold mb-2">Når appen henter kort og søger</h2>
            <p className="text-text-secondary mb-2">
              For at vise kortet henter appen kortfelter over internettet. Den udbyder, der leverer kortet, ser derfor
              din IP-adresse og hvilke kortfelter der hentes, ligesom når du ser et kort i en browser. Vi sender ingen
              oplysninger om dig med, ingen id&apos;er og ingen cookies.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-text-secondary mb-2">
              <li>
                Danske kort (topografisk kort, ortofoto, målebordsblade, stednavne, højdekurver og terrænskygge) hentes
                gennem vores egen server på kort.mahoje.dk, som henter dem hos Klimadatastyrelsen.
              </li>
              <li>Matrikelskel og dybdemodel hentes direkte hos Klimadatastyrelsen (Dataforsyningen).</li>
              <li>Højdekurver på 5 og 10 m og søkortdata hentes fra tiles.mahoje.dk og kort.mahoje.dk.</li>
              <li>
                Andre lag hentes hos deres udgivere: OpenStreetMap, OpenTopoMap, Kartverket (Norge), EMODnet og
                OpenSeaMap.
              </li>
              <li>
                Når du søger, sendes søgeteksten til Klimadatastyrelsens Adressevælger, til vores egen stednavnesøgning
                eller til Kartverkets stednavnesøgning.
              </li>
            </ul>
            <p className="text-text-secondary">
              Vores server skriver almindelige tekniske adgangslogs (IP-adresse, tidspunkt og den adresse, der blev
              hentet) til drift og for at stoppe misbrug. De bruges ikke til at følge dig, deles ikke og slettes
              løbende. Se også{" "}
              <Link href="/kilder" prefetch={false} className={LINK_CLASS}>
                datakilderne
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold mb-2">Dataansvarlig og kontakt</h2>
            <p className="text-text-secondary">
              Mahope v/ Mads Holst Jensen, CVR 39413892. Skriv til{" "}
              <a href="mailto:mads@mahoje.dk" className={LINK_CLASS}>
                mads@mahoje.dk
              </a>
              , hvis du har spørgsmål. Du kan altid klage til Datatilsynet.
            </p>
          </section>

          <hr className="border-border" />

          <section id="english" lang="en" className="space-y-4">
            <h2 className="text-2xl font-bold">Kort app privacy policy</h2>
            <p className="text-text-secondary">
              For the Kort app on iPhone, iPad and Android. Updated 3 December 2026.
            </p>
            <p className="text-text-secondary">
              Kort has no account, no ads, no analytics and no tracking. We keep only the technical access logs
              described below. Your location, tracks, offline maps and the PDFs you make stay on your phone until you
              share them yourself.
            </p>
            <p className="text-text-secondary">
              <strong>Location.</strong> The app uses your location to show where you are, for the compass, distance and
              bearing, and to record a track. It is used only on the phone and is never sent to us. When you start a
              recording, the app keeps using your location with the screen off until you stop it. Android shows a
              notification while recording, and the iPhone status bar shows that location is in use.
            </p>
            <p className="text-text-secondary">
              <strong>Map tiles and search.</strong> To show the map, the app downloads map tiles. The provider sees
              your IP address and which tiles are requested, as with any web map. Danish maps come through our server at
              kort.mahoje.dk from the Danish Agency for Climate Data; other layers come from Dataforsyningen,
              tiles.mahoje.dk, OpenStreetMap, OpenTopoMap, Kartverket, EMODnet and OpenSeaMap. Search text goes to the
              Danish address service, our place name search or Kartverket&apos;s place name search. Our server keeps
              ordinary technical access logs (IP address, time and requested address) for operations and abuse
              prevention. They are not used to follow you, not shared, and deleted routinely.
            </p>
            <p className="text-text-secondary">
              <strong>Controller.</strong> Mahope, Mads Holst Jensen, CVR 39413892, Denmark. Contact{" "}
              <a href="mailto:mads@mahoje.dk" className={LINK_CLASS}>
                mads@mahoje.dk
              </a>
              .
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
