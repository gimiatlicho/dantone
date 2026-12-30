# Kapellenhaus

Static site for the Kapellenhaus (Bad Ramwald, Onach/Onies, St. Lorenzen — 1314 m).

- Plain HTML/CSS + a small ES5 script ([index.html](index.html), [assets/css/style.css](assets/css/style.css), [assets/js/main.js](assets/js/main.js)) — no framework, no build step.
- The [plans](assets/plans/) use the registered layout and photographs. The terrace is at the top. Measurements, furnishings and cellar areas are approximate. Room labels are positioned in the page as percentages of the SVG viewBox.
- The original filenames remain for existing links. The four levels from bottom to top are cellar (2. UG, `keller.svg`), living and terrace (1. UG, `eg.svg`), bedrooms and garden (EG, `og1.svg`) and attic (1. OG, `og2.svg`). The roof is a separate view.
- Share a view with `?lang=en&plan=attic#grundrisse`. Available values are `cellar`, `living`, `bedrooms`, `attic`, `roof` and `model`.
- The [3D viewer](3d/) runs independently or inside the floor-plan section, and accepts `?lang=en` or `?lang=it`. The two compressed GLBs, lighting and local Three.js module load only on opening the viewer. Ten local WebP views with the site and six house-only views provide a fallback. The terrain switch works in both modes. Use [the house-only link](3d/?terrain=off) to start without terrain. See [credits](3d/credits.txt).
- German is the default language; the DE/EN/IT switch in the header updates the page and viewer. Use `?lang=it` or `?lang=en` to share a translated page.

Preview via a local HTTP server so that ES modules and model requests load, e.g. `python3 -m http.server 8000`.

Deployed via GitHub Pages from the `main` branch root.
