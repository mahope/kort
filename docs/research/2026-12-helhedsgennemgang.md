# Helhedsgennemgang af kort.mahoje.dk, december 2026

Gennemgang 16. december 2026 af `origin/main` (2d4e168, samme version som kører på
kort.mahoje.dk) og de to ufusionerede søkortgrene. Kun læsning: intet er pushet,
merget eller deployet. Billeder: [`2026-12-helhedsgennemgang/`](2026-12-helhedsgennemgang/).
"main" er prod (kort.mahoje.dk), "fase2" er `origin/feat/soekort-fase2` (063eb9d)
bygget lokalt med `next build`, hvor flise-ruten `/api/tiles` blev sendt videre til prod
(der er ingen Datafordeler-nøgle på web-4). A4-billederne er side 1 af appens egen
PDF i 300 dpi, rasteriseret med PyMuPDF. "udsnit" er 1400 x 900 px i 100 % fra sidens
midte (119 x 76 mm papir).

## Kort fortalt

1. **Skærmkortet er dødt i prod, og det rammer søkortet hårdest.** `cdn.dataforsyningen.dk`
   findes ikke længere i DNS (ingen A-post, SOA-serie 2026121101). Vælger man
   "Skærmkort", får man et helt hvidt kort uden fejlbesked
   ([billede](2026-12-helhedsgennemgang/skaermkort-test-main-skaerm.webp)), og gamle links med `l=sk` gør det samme.
   Fase 2's dybdebånd tegnes *kun* oven på skærmkortet (de skal ligge under dets land), så
   i dag viser fase 2 aldrig sine blå bånd, kun tynde kurver og få tal.
2. **Prod (main) har ikke et søkort, men et blåt slør.** Dybdemodellen kommer som WMS-billede
   (mørk = dybt, modsat et søkort), 50 m-celler ses som bløde pletter, der er ingen kurver og
   ingen dybdetal, og OpenSeaMap lægger ulæselige fyrkarakterer ("Fl.R.3s5m4.5M") oven i
   hinanden på papiret.
3. **De to grene er to forskellige produkter, der konflikter.** Fase 2 er et *overlag* på
   `soekort.pmtiles` (online, 64,6 MB, DDM50, byte-præcis den fil grenen forventer) og
   merger rent i main. Vektorstilen er et helt *basiskort* "Søkort" på `soekort-v1.pmtiles`,
   som ikke er uploadet (404), bygget af EMODnet (115 m) og ikke DDM50, og den konflikter
   med main i 4 filer og med fase 2 i 11.
4. **Vektorstilen er den, der ligner et søkort** (bånd, kurver, dybdetal med decimal,
   vrag, havne; se grenens egne billeder), men den har intet terræn på land og er bygget på
   grovere data. Fase 2 har de bedre data og passer ind i appen, men uden skærmkort ser den
   ikke ud af meget.
5. **Anbefaling:** merge fase 2 nu (den er bedre end prod over DTK25, og den fjerner
   afhængigheden af DDM-WMS'en), klip båndene til kysten i byggeriet, så de kan vises over
   DTK25/OSM/intet basiskort, og self-host glyphs. Byg derefter vektorstilen om oven på fase
   2's DDM-fil i stedet for EMODnet. Detaljer og størrelser i A3.
6. **Resten af appen er sund:** typecheck, 628 tests og ESLint er grønne på main. Største
   UX-gæld er lagmenuen (basiskort står to steder, 15 ekstralag i én lang liste) og de 45
   gamle grene.

---

## Del A: Søkort

### A1. Hvad prod giver i dag (main)

Søkortlagene på main (`src/lib/map/sources.ts`, `SEA_OVERLAYS`): Havdybder Danmark
(DDM-WMS `ddm_50m_dybde`, maxzoom 11), Havbundens relief (DDM-skyggekort), Havdybder
Europa (EMODnet-WMS), Sømærker (OpenSeaMap-raster fra zoom 11,5), Sødybder (NOVANA-GeoJSON,
80 søer), Historiske indsøkort (punkter med link) og Skibsvrag (EMODnet). DDM-WMS'en svarer
stadig med den offentlige token (200, testet i dag).

| Sted | Skærm | A4 300 dpi, udsnit | Hele siden |
| --- | --- | --- | --- |
| Svendborgsund 1:25.000 | [skærm](2026-12-helhedsgennemgang/svendborgsund-main-skaerm.webp), [mobil](2026-12-helhedsgennemgang/svendborgsund-main-mobil.webp) | [udsnit](2026-12-helhedsgennemgang/svendborgsund-main-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/svendborgsund-main-a4-300dpi.webp) |
| Lillebælt (Middelfart) 1:50.000 | [skærm](2026-12-helhedsgennemgang/lillebaelt-main-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/lillebaelt-main-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/lillebaelt-main-a4-300dpi.webp) |
| Limfjorden (Løgstør) 1:50.000 | [skærm](2026-12-helhedsgennemgang/limfjorden-main-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/limfjorden-main-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/limfjorden-main-a4-300dpi.webp) |
| Kattegat/Anholt 1:100.000 | [skærm](2026-12-helhedsgennemgang/kattegat-anholt-main-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/kattegat-anholt-main-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/kattegat-anholt-main-a4-300dpi.webp) |
| Furesø 1:25.000 | [skærm](2026-12-helhedsgennemgang/furesoe-main-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/furesoe-main-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/furesoe-main-a4-300dpi.webp) |
| Vejlesø 1:10.000 | [skærm](2026-12-helhedsgennemgang/vejlesoe-main-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/vejlesoe-main-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/vejlesoe-main-a4-300dpi.webp) |

Vurdering mod et godt søkort:

- **Dybder:** ét blødt farveforløb, mørkest i det dybe (Lillebælts rende er mørkeblå,
  lavvandet lyst). På et søkort er det omvendt: det lave er det farlige og skal stå ud. På
  papir ses 50 m-cellerne som skyer; Kattegat-siden er et akvarel uden én eneste tal.
- **Kurver og tal:** ingen. Man kan ikke aflæse "hvor er der under 2 m", som er det kajak-
  og jollesejlere spørger om.
- **Land:** DTK25 er fint, men WMS-sløret ligger også hen over kysten og bleger stednavne i
  vandet ("SVENDBORG" bliver grå).
- **Sømærker:** OpenSeaMap-rasteret er det mest søkort-agtige på siden, men i 300 dpi
  bliver fyrkaraktererne bittesmå og står oven i hinanden (Svendborgsund ved Bratten:
  seks linjer tekst i én klump). Det er et skærm-raster, der ikke er lavet til tryk.
- **Søer:** Furesø og Vejlesø har ingen dybder overhovedet, kun en lilla prik
  "Historisk indsøkort 1917/1960". Det er rigtigt nok (ingen NOVANA-data), men man får intet
  at vide om dybden.
- **Kreditering og advarsel:** korrekt og fyldestgørende, men boksen øverst til venstre
  fylder 8-9 linjer og dækker en stor del af kortet på A4 (se Kattegat-siden).
- **Legende:** ingen. Der er ingen forklaring på farver eller symboler i PDF'en.

### A2. Hvad de to grene tilføjer, og hvordan de hænger sammen

| | `feat/soekort-fase2` (8 commits) | `feat/soekort-vektorstil` (6 commits) |
| --- | --- | --- |
| Hvad | Nyt **overlag** `soekort` (kode `sk`), der erstatter Havdybder Danmark/Europa og Sødybder; varianter Klassisk og Lavt vand (`sv=lv`) | Nyt **basiskort** "Søkort" med eget land, by, skov, Natura 2000, vrag, havne, sejlrender |
| Data | `soekort.pmtiles`, DDM50 (hentet 23.11.2026) + EMODnet + NOVANA, 4 m-niveau | `soekort-v1.pmtiles`, EMODnet DTM (115 m) + OSM; DDM-fletning kun afprøvet på syntetiske data |
| Fil online? | **Ja**, 206, 64.584.452 byte = grenens `SOEKORT_BYTES` | **Nej**, 404. Grenen skjuler "Søkort", til filen svarer (`availability.ts`) |
| CSP | Udvidet (`next.config.ts`, følger `NEXT_PUBLIC_SOEKORT_URL`) | Udvidet på samme måde |
| Offline | Hele PMTiles-filen gemmes af service workeren (`public/sw.js`, +139 linjer) og tjekkes ved læsning | Ingen offline |
| PDF | Kreditering pr. kilde, kun de kilder der er i rammen | Kreditering for basiskortet |
| Tests | 62 filer / 667 tests grønne, typecheck grøn (kørt i dag) | Ikke kørt (filen mangler alligevel) |
| Merge mod main | **Ren** (`git merge-tree`) | Konflikter i README, `MapContainer.tsx`, `SeaNotice.tsx`, `sources.ts` |
| Mod hinanden | | 11 filer i konflikt (bl.a. `sources.ts`, `contours.ts`, `renderer.ts`, `next.config.ts`) |
| Glyphs | `cdn.dataforsyningen.dk` (død, MapLibre 6 tegner tallene med en lokal skrift i stedet) | Samme døde værtsnavn i `style.ts` |

Hvad blokerer:

- **Fase 2:** teknisk intet; den er reviewet, testet og filen ligger online. Men dens
  vigtigste visuelle del, båndene, afhænger af skærmkortets lag (`soekortAnchors`); over
  alt andet tegnes kun kurver og tal (`bands: anchors !== null`). Med skærmkortet væk til
  Q1 2027 (måske længere, nu hvor også CDN'et er væk) får brugerne aldrig båndene.
  Grenen er 3 uger gammel; main har fået app-privatliv og App Store-link siden, uden
  overlap.
- **Vektorstilen:** (1) filen er ikke bygget/uploadet, (2) den bygger på EMODnet i stedet
  for DDM50, selv om fase 1-researchen viste, at DDM50-GeoTIFF'en kan hentes uden login
  (grenens README siger det modsatte; den er ældre), (3) konflikter med både main og fase
  2, (4) to næsten ens navne `soekort.pmtiles` og `soekort-v1.pmtiles` med forskellige
  skemaer (`depth_areas` mod `dybde`), som er let at forveksle.

### A3. Visuel kvalitet: fase 2 mod main

| Sted | Skærm | A4 300 dpi, udsnit | Hele siden |
| --- | --- | --- | --- |
| Svendborgsund 1:25.000, Klassisk | [skærm](2026-12-helhedsgennemgang/svendborgsund-fase2-skaerm.webp), [mobil](2026-12-helhedsgennemgang/svendborgsund-fase2-mobil.webp) | [udsnit](2026-12-helhedsgennemgang/svendborgsund-fase2-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/svendborgsund-fase2-a4-300dpi.webp) |
| Svendborgsund, Lavt vand, uden sømærker | [skærm](2026-12-helhedsgennemgang/svendborgsund-lavvande-fase2-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/svendborgsund-lavvande-fase2-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/svendborgsund-lavvande-fase2-a4-300dpi.webp) |
| Svendborgsund, intet basiskort / OSM | [intet](2026-12-helhedsgennemgang/svendborgsund-intet-basiskort-fase2-skaerm.webp), [OSM](2026-12-helhedsgennemgang/svendborgsund-osm-fase2-skaerm.webp) | | |
| Lillebælt 1:50.000 | [skærm](2026-12-helhedsgennemgang/lillebaelt-fase2-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/lillebaelt-fase2-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/lillebaelt-fase2-a4-300dpi.webp) |
| Limfjorden 1:50.000 | [skærm](2026-12-helhedsgennemgang/limfjorden-fase2-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/limfjorden-fase2-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/limfjorden-fase2-a4-300dpi.webp) |
| Kattegat/Anholt 1:100.000 | [skærm](2026-12-helhedsgennemgang/kattegat-anholt-fase2-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/kattegat-anholt-fase2-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/kattegat-anholt-fase2-a4-300dpi.webp) |
| Furesø 1:25.000 | [skærm](2026-12-helhedsgennemgang/furesoe-fase2-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/furesoe-fase2-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/furesoe-fase2-a4-300dpi.webp) |
| Vejlesø 1:10.000 | [skærm](2026-12-helhedsgennemgang/vejlesoe-fase2-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/vejlesoe-fase2-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/vejlesoe-fase2-a4-300dpi.webp) |
| Mossø (NOVANA) 1:10.000 | [skærm](2026-12-helhedsgennemgang/rold-mossoe-fase2-skaerm.webp) | [udsnit](2026-12-helhedsgennemgang/rold-mossoe-fase2-a4-300dpi-udsnit.webp) | [side](2026-12-helhedsgennemgang/rold-mossoe-fase2-a4-300dpi.webp) |

Vektorstilens egne billeder ligger på grenen i `docs/screenshots/soekort-vektor/`
(Smålandsfarvandet, Isefjorden, Løgstør, Mossø); de kunne ikke tages om, fordi filen ikke
er online.

Ærlig vurdering:

- **Fase 2 er bedre end prod, men langt fra et søkort.** Kattegat-siden er det klareste
  eksempel: i stedet for et blåt slør er der nu skarpe 2, 5 og 20 m-kurver med tal, og
  DTK25's egne navne (KATTEGAT, PAKHUSBUGTEN, NORDVESTREV) står rent. Over DTK25 er vandet
  dog stadig ét ensartet lyseblåt; det lave ses kun som et net af linjer.
- **Tallene er for få og for små.** Kurvetal kommer sjældent (Svendborgsund: en håndfuld
  "1", "2", "3" på hele udsnittet), grundtal og gittertal ses ikke på DTK25-siderne, og
  tallene tegnes med en lokal reserveskrift, fordi glyph-serveren er væk. I Lillebælt
  slutter kurverne ved 20 m, så midten af bæltet (op til ca. 80 m) er tom.
- **Kurverne kolliderer med DTK25's tekst** ("SVENDBORG", "Mosegrund"), fordi de ligger
  ovenpå; der er ingen halo-brud om DTK25's navne, for de er en del af rasteret.
- **Sømærker** er uændret OpenSeaMap-raster med samme rod på papir.
- **Søer:** Mossø får pæne kurver (ingen tal på 1:10.000-udsnittet), men Furesø og
  Vejlesø har stadig ingen data. Der findes ingen dybdekilde for dem ud over de
  historiske indsøkort.
- **Mobil:** samme billede, lagene fylder ikke mere end i dag.
- **Vektorstilen** er det eneste, der *ligner* et søkort: dybdebånd med lavt vand
  mørkest, kurver, tal med decimal som sænket skrift, vrag, havne og Natura 2000-grænser.
  Men land er fladt (ingen højdekurver, veje eller bebyggelse i DTK-detalje), dybderne er
  EMODnet (kysten og de lave bånd er grovere end DDM50), og grundtallene er så tætte i åbent
  vand (Smålandsfarvandet-udsnittet), at de bliver støj.

### A4. Hvad der gør det "ikke godt nok", rangeret

| # | Problem | Forslag | Str. |
| --- | --- | --- | --- |
| 1 | Dybdebåndene vises aldrig i dag: de afhænger af skærmkortet, som er væk | Klip båndene til en rigtig kystlinje i byggeriet (`scripts/soekort/ddm-pmtiles/build.py`; OSM land polygons ODbL, eller GeoDanmark/DAGI når de kan hentes), og tegn dem over DTK25/OSM/intet basiskort med let gennemsigtighed (fx 60-70 %) under DTK25's tekst. Det var punkt 3 i fase 1-planen | M |
| 2 | Lavt vand ses ikke på et øjeblik | Følger af 1: "Lavt vand"-varianten med 0-1-2-3 m-bånd i kraftig blå er præcis det kajakbrugere mangler. Gør den til standard for søer og kyst ved 1:25.000 og større | S (efter 1) |
| 3 | For få og for små tal; ingen grundtal på DTK25-siderne | Hæv tætheden af kurvetal (`symbol-spacing`) og vis grundtal fra ca. 1:50.000 også over raster; tal 2,0 mm i stedet for 1,6-1,75 mm. Tjek på rigtig printer | S |
| 4 | Glyphs fra `cdn.dataforsyningen.dk` (død) | Læg Open Sans-glyphs (pbf) på `tiles.mahoje.dk` eller i `public/`, og peg `blankStyle`, fase 2 og vektorstilen dertil. Også en CSP-oprydning | S |
| 5 | Ingen legende på PDF'en | En lille dybdeskala (farve pr. bånd + "dybder i m, DDM50, hentet ...") i hjørnet, når søkortlaget er med. Kan erstatte en del af den lange kreditboks | M |
| 6 | Krediteringsboksen dækker kortet (8-9 linjer øverst til venstre) | Flyt kildeteksten til sidefoden/bagsiden og behold kun advarslen på kortet | S |
| 7 | OpenSeaMap-raster er ulæseligt på papir | Udtræk sømærker fra OSM (`seamark:*`, ODbL) som vektor i samme PMTiles, med egne simple symboler (rød/grøn/kardinal) og *uden* fyrkarakterer under 1:25.000. Vektorstilens `osm_layers.py` gør allerede noget lignende for havne og render | M |
| 8 | Dybt vand er tomt (kurver stopper ved 20 m) | Tilføj 30/50 m-kurver i de laveste zoomtrin og grundtal i dybt vand | S |
| 9 | To konkurrerende grene og to filnavne | Beslut retning (anbefaling: fase 2 først, vektorstilen bygges om på fase 2's DDM-fil og bliver en "Søkort"-stil senere), og luk den anden gren eller rebase den | S (beslutning) / L (ombygning) |
| 10 | Søer uden data (Furesø, Esrum, Vejlesø) | Kun de historiske indsøkort findes. Mulighed: digitalisér kurverne fra indsøkortene for de 5-10 mest brugte søer (CC BY 4.0, Geodatastyrelsen). Ellers tydelig tekst "ingen dybdedata for denne sø" | L |
| 11 | DDM-WMS'en (prod i dag) skal på login fra 30/11 ifølge researchen, men svarer stadig | Mere grund til at merge fase 2 før den lukker | S |

Anbefalet rækkefølge: merge fase 2 (efter en frisk rebase og et kig på at varianten
"Linjer" ikke findes i grenen, kun Klassisk og Lavt vand) -> 4 -> 1+2 -> 3, 6, 8 -> 5 -> 7.
Vektorstilen gemmes som et senere "fuldt søkort"-basiskort på DDM-data.

---

## Del B: Resten af appen

### Status for tjek (main, 16.12.2026)

- `npm run typecheck` (TypeScript 7): grøn.
- `npx vitest run`: 61 filer, 628 tests, alle grønne (6,8 s).
- `npm run lint` (ESLint): grøn, ingen advarsler.
- Fase 2: 62 filer, 667 tests grønne, typecheck grøn, `next build` grøn.

### Fund

| Prio | Fund | Forslag | Str. |
| --- | --- | --- | --- |
| **P1** | **Skærmkortet er dødt**: `cdn.dataforsyningen.dk` findes ikke (DNS uden svar). "Skærmkort" i begge basiskortvælgere giver et hvidt kort uden fejl, også i gamle links (`l=sk`) og i PDF'en. Konsollen viser `AJAXError: Failed to fetch ... 3857_skaermkort_klassisk.json` | Skjul "Skærmkort" (som vektorstilen gør med sin probe), send `l=sk` til DTK25 med en kort besked, og gør det samme hvis CDN'et kommer igen. Opdatér tidsplanen i `2026-11-datafordeleren-migration.md` | S |
| P2 | Glyphs og sprites på samme døde vært: alle egne vektortal (højdekurver 5/10 m, sødybder, vrag, indsøkort) tegnes med en lokal reserveskrift, som afhænger af brugerens system | Self-host glyphs (se A4 #4) | S |
| P2 | Lagmenuen er for lang: basiskort står **to gange** (i sidepanelet og i "Kortlag"-pop-op'en, [billede](2026-12-helhedsgennemgang/lagpanel-main-skaerm.webp)), og 15 ekstralag står i én liste uden grupper; på mobil er arket 1.535 px højt ([billede](2026-12-helhedsgennemgang/lagpanel-main-mobil.webp)) | Ét sted til basiskort. Ekstralag i tre foldbare grupper: Terræn (4 højdekurvelag slås sammen til ét valg med interval 0,5/2,5/5/10 m + skyggekort), Vand og hav (ét "Søkort"-lag med variant, sømærker, vrag, indsøkort), Andet (stednavne, matrikel). Det giver ca. 7 rækker i stedet for 15 | M |
| P2 | 45 grene på GitHub er fuldt merget og kan slettes; 10 har ufusionerede commits (fase2, vektorstil, `iap/kort-privatliv` (1), `research/39-raadata-port` (4), `poc/39-pmtiles`, `poc/40-vite`, `poc/38-misvisning`, `feat/38-misvisning`, `issue/29-dependency-security-tooling-ci`, `docs/audit-2026-11-05`) | Slet de merget, luk POC'erne med en kommentar, og afgør `iap/kort-privatliv` | S |
| P2 | Sverige bruger OpenTopoMap: pænt på skærm ([fjeld](2026-12-helhedsgennemgang/sverige-fjaell-main-skaerm.webp), [skærgård](2026-12-helhedsgennemgang/sverige-skaergaard-main-skaerm.webp)), men et 256 px-raster med lille tekst, maks zoom 17, ingen dybder i skærgården, og tile-politikken tillader ikke masse-/offline-brug. Godt nok som "noget", ikke til tryk i 1:25.000 | Undersøg Lantmäteriets åbne data (Topografi 50/10 som vektor eller "Topowebb" via Geotorget; licens og nøglekrav skal tjekkes) som rigtigt svensk basiskort | M (research) / L |
| P2 | #25 Bundle: forsiden henter 19 JS-filer, 1,8 MB ukomprimeret; `/om` henter 490 KB JS, selv om den er en tekstside. Jeg fandt ikke "jsPDF"/"TerraDraw" som tekst i de hentede filer, så en del af issuet kan være løst, men det skal måles med bundle-analyse, ikke tekstsøgning | Kør `next build --experimental-analyze` (eller `@next/bundle-analyzer`) og opdatér issuet med tal | S |
| P3 | PDF: kreditboksen dækker kortet, og der er ingen legende (se A4 #5 og #6); målestoksstreg, kontrol-linje og misvisning er gode | Se A4 | S-M |
| P3 | Åbne issues: #99, #94 (offline-sletning, edge cases), #90 (PDF-knap skubbes ud på lave liggende skærme), #57, #52 (offline-fejlsider) og 5 dependabot-PR'er (#101, #105, #107, #109, #110) samt POC-PR #60 (pmtiles-testside, overhalet af kurver og søkort) | Merge dependabot efter review, luk #60, saml #94/#99 i én offline-rettelse | S |
| P3 | Kodens hotspots: `src/lib/pdf/generator.ts` (886 linjer), `sources.ts` (582), `renderer.ts` (480). Fase 2 og vektorstil rører alle tre, hvilket er grunden til konflikterne | Split `sources.ts` i basiskort / overlag / kreditering, før vektorstilen genoptages | M |
| P3 | To lag fik 403 fra `api.dataforsyningen.dk` ved Furesø og Vejlesø (sødybder + indsøkort valgt); kortet så rigtigt ud, så det er formentlig et ikke-synligt lag, men ikke undersøgt | Kig i netværksfanen | S |

Mobil: bundarket, "Download PDF"-knappen og kortknapperne fungerer på 390 x 844; den
eneste kendte mangel er #90.

## Metode og forbehold

- Billeder: eget Playwright-script (Chromium 1.66, 1440 x 900 og 390 x 844 @2x), PDF via
  appens egen "Download PDF"-knap, A4 stående, 300 dpi, basiskort DTK25. Prod-lag: `dd,hb,sm,vr`
  (`hd` ved Kattegat) og `sd,ik` for søer. Fase 2: `sk,sm,vr` og `sk,ik`.
- Fase 2 kørte lokalt uden Datafordeler-nøgle; DTK25-fliser kom fra prods flise-rute, så
  billederne viser samme DTK25 som prod.
- Skærmkort-varianten af fase 2 (bånd under land) kunne ikke vises, fordi skærmkortet er
  væk. Fase 1's prøvebilleder i `2026-11-egen-soekortstil/` viser, hvordan den så ud.
- Udsnittene er fra sidens midte; ved Kattegat ligger Anholt lidt over midten.
