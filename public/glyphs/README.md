# Map label glyphs

Signed-distance-field glyph ranges for **Open Sans Regular**, used by MapLibre for every label the app draws itself (contour numbers, sea-chart depths, overlays). Served from `/glyphs/{fontstack}/{range}.pbf` (see `glyphsUrl()` in `src/lib/map/sources.ts`).

- Source: https://github.com/openmaptiles/fonts (branch `gh-pages`), fetched 16 Dec 2026.
- Font licence: Open Sans by Steve Matteson, SIL Open Font License 1.1 (https://openfontlicense.org).
- Ranges included: Latin, Latin Extended A/B, IPA and Greek/Coptic start (0-1023), Latin Extended Additional (7680-7935), General Punctuation (8192-8447), Letterlike Symbols (8448-8703), Mathematical Operators (8704-8959), Box Drawing and Misc Symbols (9472-9983). That covers Danish, Faroese, Icelandic, Finnish, Kalaallisut and Norwegian/Swedish names. A missing range only drops those characters.

Why self-hosted: the glyphs used to come from `cdn.dataforsyningen.dk`, which stopped resolving in December 2026.
