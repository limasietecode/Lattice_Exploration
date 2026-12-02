# Lattice Explorer

A live, in-browser explorer for the **8-fold ornament** Grasshopper script (Rhino 8 C# component).
Move any `RunScript` input with a slider and see the module update instantly, then lay it out as a
rectangular array from 1×1 up to 20×20 and export it as an SVG in millimetres.

The geometry kernel (`js/geometry.js`) is a line-by-line port of the C# script:

- the same 1/8 wedge, built from segments **A–I** (bulb arc, neck blend, outer arc, end cap, hole arc,
  flow blend, petal arc, spine wall, corner fillet), mirrored across the diagonal, vertical and horizontal axes;
- the same Bezier blends: **G1** cubic or **G2** quintic (matches the curvature of the neighbouring arcs);
- the same defaults, clamps, errors and warnings. Errors are shown on the canvas instead of in the Rhino
  command line, and the last valid shape stays on screen, faded.

## Features

- Every `RunScript` input as a slider with an exact number field (ratios also show their value in mm).
  Double-click a label to reset that input.
- **Module** view with construction geometry: mirror axes, bounding square, the bulb / outer / cap / hole /
  petal / fillet circles, blend control polygons, coloured segments A–I and the 17 key points.
- **Array** view: columns and rows 1–20, spacing as a multiple of Size (1.00 = tips touch).
- Pan (drag), zoom (scroll or pinch), double-click or **F** to fit. **1** / **2** switch views.
- **Random** (Shift+R, top of the parameter panel) picks every input except Size anywhere in its slider range,
  retrying until the shape builds without errors or warnings.
- **Play** (Space) keeps pressing Random at the chosen speed until you press it again (or Esc).
  Every shape goes into the undo history, so ⌘Z steps back through them.
- Undo / redo (⌘Z / ⇧⌘Z). **Variation** (R) nudges every input a little and keeps only valid results.
- Export **SVG** (mm, true arcs, blends as cubic curves) and **PNG**; save / load presets as JSON.
- **Copy values** copies every input as `Name<TAB>value` to set the same values back in Grasshopper.
- The state is stored in the URL, so **Copy share link** reproduces exactly what you see.

`BasePlane` is not exposed: the web app always draws on World XY.

## Run locally

No build step, no dependencies. Either open `index.html` directly in a browser, or serve the folder:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Publish with GitHub Pages

1. Push these files to the default branch of the repository (`main`).
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to *Deploy from a branch*, pick `main` and the folder
   **/ (root)**, then press **Save**.
4. After a minute the site is live at **https://limasietecode.github.io/Lattice_Exploration/**

The empty `.nojekyll` file tells Pages to serve the files as they are.

## Files

```
index.html         layout
css/styles.css     styles (light, system font, laid out for 1920×1080)
js/geometry.js     geometry kernel, port of the C# script (also runs in Node)
js/app.js          UI, rendering, interaction, export
```

## Use the kernel from Node

```js
const Ornament = require('./js/geometry.js');
const r = Ornament.build({ Size: 200, CapAngle: -70 });
if (r.ok) console.log(Ornament.pathData(r.outline));   // SVG path data
else console.log(r.error);
```
