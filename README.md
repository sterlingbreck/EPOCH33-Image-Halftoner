# Halftoner v2

Browser-based halftone print-prep tool for screen printing and DTF. Converts an
uploaded image into a halftone rendering and exports a transparent PNG at true
print resolution (or SVG). All processing runs client-side in a Web Worker —
images never leave the device.

**Live:** https://halftoner.pages.dev

## Commands

```bash
npm run dev       # Vite dev server
npm test          # engine unit tests (vitest)
npm run build     # tsc + vite build → dist/
npm run deploy    # build + wrangler pages deploy dist
```

## Architecture

- `src/engine/` — pure halftone math, no DOM/React imports, unit-tested headless.
  Rotated-grid cell iteration (`grid.ts`), summed-area-table sampling (`tone.ts`),
  coverage/shape geometry (`dots.ts`), per-cell color sampling (`cellColor.ts`),
  Canvas 2D renderer (`renderRaster.ts`), SVG generator (`renderSvg.ts`),
  streaming banded PNG encoder with pHYs DPI chunk (`png.ts`).
- `src/worker/` — module worker running all rendering; the client coalesces
  preview requests and supports cancellable, progress-reporting exports.
- `src/ui/` + `src/hooks/` — React 19 UI. Single params object, URL-hash
  bookmarkable state, localStorage presets.

Key behaviors:
- Print-native units: inches × DPI (150/300/600), LPI 20–85, screen angle 0–90°.
- **Color** by default: each dot is filled with its cell's average image color
  (dot *size* still comes from luminance). **Grayscale** mode is the single-ink
  alternative, and is the only mode where the ink color applies. Color output is
  a single composite — one grid, one screen angle, no CMYK separations or plates.
- Anti-aliasing **on** by default (DTF); off → strict 0/255 alpha for
  screen-print positives (per-dot colors survive the alpha cut). Mirror toggle
  for DTF film.
- Exports ≤32 MP use a single canvas + pHYs splice; larger (600 DPI) stream
  through a banded custom PNG encoder so a 9600×12000 export never holds the
  full canvas in memory.
- Diamonds are drawn as rects under an extra 45° rotation — polygon subpaths
  (`moveTo`/`lineTo`) are ~80× slower to fill than rects in Chromium.
- Color mode does not change the dot loop: it draws the same single-`fillStyle`
  batched mask, then colorizes it with one `source-in` blit of a
  one-texel-per-cell grid. Per-dot `fillStyle` would mean ~650k fill calls.
  The color source is capped separately (4 MP, `Uint32` SATs ≈ 48 MB) because
  per-cell color averages are far lower-frequency than the luma detail that
  drives dot size.

See `HALFTONE_SPEC.md` for the full specification.
