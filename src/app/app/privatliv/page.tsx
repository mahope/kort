import { LEGACY_HOST } from "@/config/brand";
import type { Metadata } from "next";
import Link from "next/link";
import { LINK_CLASS } from "@/lib/ui/linkClasses";

export const metadata: Metadata = {
  title: "Privatlivspolitik for Kort-appen",
  description:
    "Privatliv i Kort-appen: ingen konto, ingen reklamer og ingen sporing. Købsstatus for Kort Plus kontrolleres via RevenueCat. Position og spor bliver på telefonen.",
  alternates: { canonical: "/app/privatliv" },
};

const UPDATED = "5. december 2026";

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
              Kort har ingen konto, ingen reklamer, ingen analyseværktøjer og ingen sporing. Købsstatus kontrolleres
              via RevenueCat. Se afsnittet Køb i appen. Vores server skriver de tekniske adgangslogs, der er
              beskrevet nedenfor. Din position, dine spor, dine offline-kort og de PDF&apos;er, du laver, bliver på
              din telefon, indtil du selv deler dem.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold mb-2">Køb i appen</h2>
            <p className="text-text-secondary mb-2">
              Kort er gratis at bruge. Det valgfrie engangskøb Kort Plus giver ubegrænsede offline-pakker og
              print i A3 og A2 samt på flere ark. Betalingen håndteres af Apple eller Google. Vi ser aldrig dine
              betalingskortoplysninger.
            </p>
            <p className="text-text-secondary mb-2">
              Ved opstart sender appen et tilfældigt, anonymt app-bruger-id, købshistorik, enhedstype og
              styresystem til RevenueCat, vores databehandler. RevenueCat ser også din IP-adresse. Der er
              ingen konto, og appen sender ikke navn eller e-mail.
            </p>
            <p className="text-text-secondary">
              Oplysningerne bruges kun til at levere og gendanne købet, ikke til sporing, reklamer eller analyse.
              Websitet {LEGACY_HOST} er gratis, har ingen køb og sender ingen oplysninger til RevenueCat.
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
                gennem vores egen server på {LEGACY_HOST}, som henter dem hos Klimadatastyrelsen.
              </li>
              <li>Matrikelskel og dybdemodel hentes direkte hos Klimadatastyrelsen (Dataforsyningen).</li>
              <li>Højdekurver på 5 og 10 m og søkortdata hentes fra tiles.mahoje.dk og {LEGACY_HOST}.</li>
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
              For the Kort app on iPhone, iPad and Android. Updated 5 December 2026.
            </p>
            <p className="text-text-secondary">
              Kort has no account, no ads, no analytics tools and no tracking. Purchase status is checked via
              RevenueCat. See Purchases in the app. Our server keeps the technical access logs described below.
              Your location, tracks, offline maps and the PDFs you make stay on your phone until you share them
              yourself.
            </p>
            <section>
              <h3 className="font-semibold mb-2">Purchases in the app</h3>
              <p className="text-text-secondary mb-2">
                Kort is free to use. The optional one-time purchase Kort Plus unlocks unlimited offline packages
                and printing in A3 and A2 and on multiple sheets. Payment is handled by Apple or Google. We never
                see your payment card details.
              </p>
              <p className="text-text-secondary mb-2">
                At startup, the app sends a random, anonymous app user ID, purchase history, device type and
                operating system to RevenueCat, our data processor. RevenueCat also sees your IP address. There is
                no account, and the app does not send your name or email address.
              </p>
              <p className="text-text-secondary">
                The information is used only to provide and restore the purchase, not for tracking, advertising
                or analytics. The website {LEGACY_HOST} is free, has no purchases and sends no information to RevenueCat.
              </p>
            </section>
            <p className="text-text-secondary">
              <strong>Location.</strong> The app uses your location to show where you are, for the compass, distance and
              bearing, and to record a track. It is used only on the phone and is never sent to us. When you start a
              recording, the app keeps using your location with the screen off until you stop it. Android shows a
              notification while recording, and the iPhone status bar shows that location is in use.
            </p>
            <p className="text-text-secondary">
              <strong>Map tiles and search.</strong> To show the map, the app downloads map tiles. The provider sees
              your IP address and which tiles are requested, as with any web map. Danish maps come through our server at
              {LEGACY_HOST} from the Danish Agency for Climate Data; other layers come from Dataforsyningen,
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
