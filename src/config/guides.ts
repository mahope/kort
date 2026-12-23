import { LEGACY_HOST, TOPO_HOST } from "./brand";

interface Guide {
  slug: string;
  title: string;
  intro: string;
  /** Alt text for the map cutout in public/guides/<slug>.webp. */
  imageAlt: string;
  steps: string[];
  maps: [label: string, query: string][];
  faq: [question: string, answer: string][];
}

export const guides: Guide[] = [
  {
    slug: "historiske-kort",
    title: "Historiske kort over Danmark",
    intro: "Følg Odense Å gennem byen på gamle kort. Sammenlign Høje og Lave Målebordsblade med et luftfoto fra samme sted.",
    imageAlt: "Kort over Odense delt i to: Høje Målebordsblade til venstre og luftfoto fra i dag til højre",
    maps: [
      ["Høje Målebordsblade", "c=55.397,10.392,14&l=hh"],
      ["Lave Målebordsblade", "c=55.397,10.392,14&l=hl"],
      ["Luftfoto i dag", "c=55.397,10.392,14&l=of"],
      ["Før og nu med skillelinje", "c=55.397,10.392,14&sw=hh,of,50"],
    ],
    steps: [
      "Find kirken eller en gammel bro, som du kan genkende på alle tre kort. Brug den som fast punkt, når du sammenligner åens løb og gaderne omkring den.",
      "Søg efter din egen by, og skift basiskort uden at flytte udsnittet. Læg mærke til, hvor marker er blevet til boligkvarterer, eller hvor en vej har fået et nyt forløb.",
      "Slå »Sammenlign to kort« til under Basiskort for at se det gamle kort til venstre og et nyt til højre. Træk skillelinjen hen over byen, eller flyt den med piletasterne. PDF’en bruger kortet til højre.",
    ],
    faq: [
      ["Hvor gamle er målebordsbladene?", "De høje blade er fra 1842–1899 og de lave fra 1901–1971. Årene gælder hele serien. To naboblade kan være opmålt på forskellige tidspunkter."],
      ["Hvorfor passer bygningerne ikke helt oven på hinanden?", "Opmåling, tegnemetode og tilpasning af de gamle kort kan forskyde detaljer. Brug flere kendte punkter, før du konkluderer, at noget er flyttet."],
    ],
  },
  {
    slug: "soekort",
    title: "Søkort med dybder og bøjer",
    intro: "Se, hvordan den dybe rende snor sig gennem Svendborg Sund mellem Fyn og Tåsinge. Kortet er til planlægning og må ikke bruges til navigation.",
    imageAlt: "Kort over Svendborg Sund med dybdekurver, farvebånd og sømærker omkring broen",
    maps: [["Se Svendborg Sund", "c=55.048,10.61,13&l=dtk&ov=sk,sm"]],
    steps: [
      "Start ved broen og følg farvebåndene mod øst. Læs dybderne i meter på skalaen. Skift mellem Lavt vand og Klassisk i kortlagene for at se forskel på de lave områder.",
      "Slå sømærker fra, hvis du vil se dybdekurverne under symbolerne. Slå dem til igen for at sammenligne bøjerne med rendens forløb.",
    ],
    faq: [
      ["Er dybden ved en bestemt bøje præcis?", "Nej. Den danske havmodel har 50 m mellem målepunkterne i gitteret. Små grunde kan mangle, og modellen viser ikke den aktuelle vandstand."],
      ["Kan jeg bruge det i båden?", "Brug officielle, opdaterede søkort til navigation. Hverken dybder eller afmærkning her kan bruges til at afgøre, hvor det er sikkert at sejle."],
    ],
  },
  {
    slug: "ortofoto",
    title: "Ortofoto og luftfoto over Danmark",
    intro: "Se marker, bygninger og stier fra oven. Åbn et ortofoto af Kalø Slotsruin, og følg den smalle dæmning fra fastlandet ud til ruinen.",
    imageAlt: "Luftfoto af Kalø med den smalle dæmning ud til slotsruinen",
    maps: [["Se Kalø fra luften", "c=56.278,10.4725,13&l=of"], ["Sammenlign med kortet", "c=56.278,10.4725,13&l=dtk"]],
    steps: [
      "Find et sted med søgefeltet. Zoom ind, til du kan skelne markskel og trækroner. Under Tegn og mål kan du følge et sving med flere korte linjestykker.",
      "Skift til topografisk kort for at finde navne eller en sti, der forsvinder under træerne. Behold samme målestok, hvis du printer begge udgaver.",
    ],
    faq: [
      ["Hvad er et ortofoto?", "Det er et luftfoto, der er rettet op for terræn og kameraets hældning, så det kan bruges sammen med et kort. Høje bygninger kan stadig se skæve ud."],
      ["Er billedet direkte fra i dag?", "Nej. Fotoet viser forholdene ved optagelsen. Vejarbejde, vandstand og bevoksning kan have ændret sig siden."],
    ],
  },
  {
    slug: "skovkort",
    title: "Skovkort med stier og terræn",
    intro: "Planlæg en tur i Rold Skov på det topografiske kort DTK25. Skovveje, lysninger og højdeforskelle hjælper dig med at genkende et stikryds.",
    imageAlt: "Topografisk kort over skovveje, stier og lysninger i den nordlige del af Rold Skov",
    maps: [["Åbn Rold Skov", "c=56.80449,9.82769,14&l=dtk&s=25000"]],
    steps: [
      "Vælg et let genkendeligt startpunkt ved skovkanten. Følg en bred vej ind i skoven, og tæl sidevejene frem til første sving.",
      "Skift til ortofoto, hvis du vil se lysningens form. Gå tilbage til DTK25 for at følge stier under tæt løv. Markér et alternativ, hvis turen skal afkortes.",
    ],
    faq: [["Er alle skovstier med?", "Nej. Kortet viser et udvalg af veje og stier, og et spor på kortet fortæller ikke, om der er adgang. Følg skiltningen på stedet."]],
  },
  {
    slug: "hoejdekurver",
    title: "Kort med højdekurver og skyggekort",
    intro: "Undersøg bakkerne ved Agri Bavnehøj i Mols Bjerge. Vælg 2,5 m mellem kurverne for overblik eller 0,5 m til små terrænformer.",
    imageAlt: "Kort med tætte højdekurver og terrænskygge omkring Agri Bavnehøj",
    maps: [["Kurver for hver 2,5 m", "c=56.23044,10.53662,14&l=dtk&ov=c2,hs"], ["Kurver for hver 0,5 m", "c=56.23044,10.53662,16&l=n&ov=co,hs"]],
    steps: [
      "Find den side af bakken, hvor linjerne ligger tættest. Her stiger terrænet hurtigst. Følg en kurve på tværs af skråningen for at finde en mere jævn vej.",
      "Skru ned for skyggekortet under kortlag, hvis skyggerne gør det svært at se stierne. På papir i 1:25.000 er kurver med 2,5 m interval som regel lettest at skelne.",
    ],
    faq: [["Hvordan beregner jeg højdeforskellen?", "Tæl mellemrummene fra den ene kurve til den anden på en ubrudt stigning. Fire mellemrum på 2,5 m giver 10 m. Fire mellemrum på 0,5 m giver 2 m."]],
  },
  {
    slug: "kort-til-print",
    title: "Kort til print på A4, A3 og A2",
    intro: "Hent et danmarkskort til print som PDF. Prøv først et A4-ark over Himmelbjerget med en målestok på 1:25.000.",
    imageAlt: "Kort over Himmelbjerget og Julsø, hvor rammen viser, hvad der kommer med på et A4-ark",
    maps: [["Indstil dit print", "c=56.105,9.685,13&l=dtk&s=25000&f=A4"]],
    steps: [
      "Flyt kortet, så ruten ligger inden for den røde ramme. Vælg liggende papir til en østvendt rute. Skift til A3 eller A2, hvis du vil have mere med i samme målestok.",
      "Vælg Download PDF, og print filen i faktisk størrelse (100 %). Mål kontrollinjen på papiret med en lineal, før du bruger kortet til afstandsmåling.",
    ],
    faq: [["Hvad gør jeg, hvis jeg kun har en A4-printer?", "Vælg Flere ark, og fordel ruten over flere A4-sider med overlap. Så behøver du ikke formindske et stort ark for at få plads til det."]],
  },
  {
    slug: "4-cm-kort",
    title: "4 cm-kort i målestok 1:25.000",
    intro: "På et 4 cm-kort svarer fire centimeter på papiret til én kilometer i landskabet. Prøv at måle en rute langs Silkeborgsøerne.",
    imageAlt: "Topografisk kort over Østerskov og Borresø ved Silkeborg",
    maps: [["Åbn kortet i 1:25.000", "c=56.13,9.58,13&l=dtk&s=25000"]],
    steps: [
      "Sæt en lineal mellem to punkter på udskriften. Gang antal centimeter med 250 for at få afstanden i meter. En strækning på 6 cm svarer til 1.500 m.",
      "Læg en snor langs en snoet sti, ret snoren ud og mål længden. Du kan også tegne ruten med måleværktøjet på skærmen og sammenligne resultaterne.",
    ],
    faq: [["Gælder de fire centimeter også på telefonen?", "Nej. Skærmens størrelse og zoom ændrer forholdet. Brug målestokken på skærmen eller print PDF’en ved 100 % og kontrollér målelinjen."]],
  },
  {
    slug: "orienteringskort",
    title: "Orienteringskort til træning i o-løb",
    intro: "Prøv et automatisk tegnet o-løbskort i Rold Skov eller Silkeborg Vesterskov. Kortet er i beta og kræver kontrol i terrænet før konkurrencer.",
    imageAlt: "Automatisk tegnet orienteringskort over Rold Skov med brune højdekurver og grøn vegetation",
    maps: [
      ["Rold Skov", "c=56.80449,9.82769,15&l=ok&s=10000"],
      ["Silkeborg Vesterskov", "c=56.13624,9.51995,15&l=ok&s=10000"],
      ["O-kort over luftfoto", "c=56.13500,9.53000,15&l=ok&lu=60&s=10000"],
    ],
    steps: [
      "Start ved en tydelig vejforgrening. Følg de brune højdekurver og de sorte stier frem til næste kryds. Kontrollér stikrydset i skoven, før du sætter en post.",
      "Se efter mærket »uden vegetation«. I de områder viser kortet terræn, men mangler oplysninger om skov, krat og åbent land. Hvidt betyder derfor ikke skov.",
    ],
    faq: [["Kan jeg se luftfotoet under o-løbskortet?", "Ja. Tryk på »O-kort over luftfoto« under Basiskort. O-løbskortet lægges så med 60 % synlighed over luftfotoet, og du kan skrue op og ned med skyderen. PDF’en kommer ud på samme måde."], ["Hvorfor kan jeg ikke vælge o-løbskortet overalt?", "Kortet findes endnu kun i dele af Danmark. Uden for dækningen står det gråt i Kortlag, og en lilla kant på kortet viser, hvor det findes. Brug det topografiske kort uden for dækningen."]],
  },
  {
    slug: "vandrekort",
    title: "Vandrekort til ture i Danmark",
    intro: "Planlæg en vandretur om Almindsø ved Silkeborg. Se stier og højdekurver på samme kort, og vælg, hvad der skal med i rygsækken.",
    imageAlt: "Topografisk kort over Almindsø ved Silkeborg med stier og højdekurver",
    maps: [["Se stierne ved Almindsø", "c=56.148,9.54,14&l=dtk&ov=c2&s=25000"]],
    steps: [
      "Start ved en parkeringsplads og tegn turen langs stierne med Tegn og mål. Følg søens sving, så afstanden bliver mere præcis end en lige linje mellem to punkter.",
      "Se efter stejle stykker, hvor kurverne ligger tæt. Vælg en kortere vej tilbage, og få den med på samme print eller i det område, du gemmer offline.",
    ],
    faq: [["Kan jeg bruge et GPX-spor?", "Ja. Importér filen via GPX og KML, og tjek, at hele sporet er inden for rammen, før du henter PDF’en."]],
  },
  {
    slug: "offline-kort",
    title: "Gem offlinekort inden turen",
    intro: "Tag et kort over Mols Bjerge med uden mobildækning. Gem området på den telefon og i den browser, du vil bruge på turen.",
    imageAlt: "Topografisk kort over veje og bakker i Mols Bjerge",
    maps: [["Vælg område i Mols Bjerge", "c=56.21867,10.54802,14&l=dtk"]],
    steps: [
      "Åbn Gem offline, mens du har forbindelse. Tjek området og størrelsen, vælg Gem området, og vent til alle kortfliser er hentet. Vælg et mindre udsnit, hvis pakken er for stor.",
      "Slå flytilstand til, åbn siden igen og prøv at zoome langs ruten. Lav også PDF’en hjemmefra, da den kræver internet.",
    ],
    faq: [["Hvorfor mangler mine gemte kort efter flytningen?", `Browseren gemmer kort pr. webadresse. Områder fra ${LEGACY_HOST} bliver dér. Hent dem igen på ${TOPO_HOST}, mens du har forbindelse.`]],
  },
  {
    slug: "kort-app",
    title: "Kort som app på telefonen",
    intro: "Brug Topokortet fra hjemmeskærmen, eller brug Kort-appen til at følge din position og optage spor. Prøv først kortet omkring Rebild Bakker.",
    imageAlt: "Topografisk kort over Rebild Bakker med stier og højdekurver",
    maps: [["Se Rebild Bakker", "c=56.83,9.84,14&l=dtk&ov=c2"]],
    steps: [
      "Åbn kortet i telefonens browser. På iPhone vælger du Del i Safari og Føj til hjemmeskærm. På Android kan du finde installation eller Føj til startskærm i browserens menu.",
      "Giv adgang til din position, hvis du vil finde dig selv på kortet. Gem området separat før en tur uden dækning. En genvej alene henter ikke kortfliserne.",
    ],
    faq: [["Er genvejen og Kort-appen det samme?", "Genvejen åbner webkortet. Kort-appen har sin egen lagring og funktioner til blandt andet kompas og spor. Gem kortene der, hvor du skal bruge dem."]],
  },
];
