# HALFTONE_SPEC.md
## Halftone Print-Prep Tool — Build Specification

**Purpose:** Browser-based tool that converts an uploaded image into a halftone rendering suitable for print production (screen printing / DTF), exporting a **transparent PNG** (dots only, single ink color, alpha background) at true print resolution. Secondary export: SVG vector.

**Prior art:** The author has a previous halftone project. Before scaffolding, check for an existing repo or folder the user points you to and review its approach (parameter names, rendering method, anything reusable). If none is provided, proceed fresh.

---

## 1. Architecture

- **Hosting:** Cloudflare Pages (static site). No backend in v1. Must stay within Cloudflare free tier.
- **Processing:** 100% client-side via Canvas 2D (OffscreenCanvas + Web Worker for large images so the UI never blocks). Images never leave the device — surface this in the UI as a privacy note.
- **Stack:** Vite + vanilla TypeScript or lightweight framework (builder's choice; no heavy runtime). No server-side image libraries, no WASM required for v1.
- **v2 (out of scope now, design for it):** Optional Cloudflare Worker + R2 for shareable links; multi-ink color separations.

## 2. Core Workflow

1. Upload image (drag-drop or file picker; JPEG/PNG/WebP; also accept paste from clipboard).
2. Set **print dimensions** and **resolution** → determines output pixel size.
3. Adjust tonal + halftone parameters with **live preview**.
4. Export transparent PNG at full print resolution (and/or SVG).

## 3. Print-Native Units (important)

All halftone math derives from print units, not raw pixels:

- **Output size:** width × height in inches (or cm), default from image aspect ratio, max print area configurable (default 14 × 16 in, typical garment platen).
- **Resolution (DPI):** default **300**, options 150 / 300 / 600. Output canvas = inches × DPI.
- **Screen frequency (LPI):** the primary density control. Cell size in pixels = DPI / LPI.
  - Range: 20–85 LPI, default **45 LPI** (typical for screen printing on garments).
  - Show computed cell size in px as a read-only hint.

## 4. Halftone Parameters

| Parameter | Options / Range | Default | Notes |
|---|---|---|---|
| Screen angle | 0–90° | **22.5°** | 22.5° or 61° minimizes moiré against mesh; 45° classic look |
| Dot shape | circle, ellipse, square, diamond, line | circle | Line = classic linear screen |
| Color mode | color, grayscale | **color** | Color fills each dot with its cell's average image color; grayscale is single-ink |
| Ink color | any hex | #000000 | Grayscale mode only — all dots one color; background transparent |
| Invert (negative) | toggle | off | Flips dot *size* only (not color) — for white-ink-on-dark-garment workflows |
| Min dot % | 0–20% | 5% | Cells below this render nothing (highlight dropout — controls dot gain in highlights) |
| Max dot % | 80–100% | 95% | Cells above this render solid (shadows bridge together) |
| Dot scale | 50–150% | 100% | Global multiplier on computed dot size |
| Anti-aliasing | toggle | **on** | DTF-first default; off gives hard 1-bit edges for print positives |

## 5. Tonal Pipeline (pre-screening)

Applied to the source image before halftone sampling, in order:

1. Grayscale conversion via luminance (Rec. 709 weights).
2. Brightness (−100…+100), Contrast (−100…+100), Gamma (0.2–3.0, default 1.0).
3. Optional levels: black point / white point sliders.

Sampling rule: each halftone cell samples the **average luminance of all pixels in the cell** (not a single point) to avoid noise on detailed images. Dot area is proportional to darkness (ink coverage), clamped by min/max dot %.

In color mode the same cell box is additionally averaged over R, G and B — with the same tone LUT applied per channel — to give the dot its fill color. Dot *size* still comes from luminance alone, so switching modes never changes the geometry. The color source is capped at 4 MP independently of the luma working resolution: cell color averages are far lower-frequency than the detail that drives dot size.

## 6. Rendering & Export

- **Preview canvas:** downscaled for speed, but rendered with the *same* cell grid math as the export so what you see is what you print. Provide a 100%-zoom inspector (click to view actual pixels).
- **PNG export:** full print resolution, straight alpha, everything that is not a dot fully transparent. With AA off, alpha must be strictly 0 or 255 (1-bit style edges) — in color mode the alpha cut applies but each dot keeps its own color. Color exports a **single composite**; separations/plates are not generated.
- **SVG export:** dots as `<circle>`/`<rect>`/`<path>` elements in a single group, document sized in real-world units (inches), so it opens correctly in Illustrator for screen-print separations. Grayscale puts the ink color on the group; color puts a `fill` on each element so the vector matches the PNG exactly. Warn if element count exceeds ~200k.
- **Filename:** `{original}-halftone-{lpi}lpi-{angle}deg.png`.

## 7. UI Layout

- Left: preview (checkerboard behind transparency), fit/100% zoom toggle, before/after hold-to-compare.
- Right: control panel grouped as **Print Setup** (size, DPI, LPI, angle) / **Tone** (brightness, contrast, gamma, levels) / **Dots** (shape, color mode, ink color, invert, min/max %, scale, AA) / **Export**. Ink color is shown only in grayscale mode, where it is the only mode it affects.
- All controls update the preview live (debounced ~100ms). Parameter state encoded in URL hash so a setup can be bookmarked. Presets saved to localStorage.
- Mobile-usable but desktop-first.

## 8. Performance Requirements

- 4000×5000 px source at 300 DPI must preview in < 1s on a mid-range laptop; full-res export in < 5s.
- Halftone computation runs in a Web Worker; UI thread never blocks > 50ms.
- Memory: process export in horizontal bands if the full-res canvas would exceed browser canvas limits (guard at ~16k px per side).

## 9. Acceptance Criteria

1. Uploading a photo and exporting with defaults yields a transparent PNG whose dots print cleanly at 45 LPI / 300 DPI.
2. Changing LPI, angle, and dot shape visibly and correctly alters the grid (verify angle with a ruler overlay at 45°).
3. With AA off, exported PNG contains only fully-opaque and fully-transparent pixels (no partial alpha) — in both color and grayscale mode.
3b. In color mode, dots over a region of solid source color carry exactly that color, and grayscale mode still produces a single-ink output.
4. Invert mode produces a correct negative suitable for white-ink printing.
5. Min/max dot % verifiably drops highlights to nothing and bridges shadows to solid.
6. SVG export opens in Illustrator/Inkscape at correct physical size with editable dot geometry.
7. Site deploys on Cloudflare Pages free tier; no network calls during image processing.

## 10. Open Questions (confirm with user before building)

- [ ] Default max print area — 14×16 in correct for the garment workflow?
- [ ] Is DTF a target (would justify AA-on default and a "mirror image" toggle), or strictly screen-print positives?
- [ ] Ellipse dot orientation: follow screen angle, or independent control?
- [ ] Should v1 include a duotone preview mode (simulate garment color behind the ink) purely for visualization?
- [ ] Reference project: repo path/URL to review for reusable logic?

## 11. Explicitly Out of Scope (v1)

CMYK/multi-channel separations, R2 share links, user accounts, server-side processing, raster effects beyond halftone (no dithering/stochastic screening — could be v2).

**Note:** color mode (added after v1) is *not* a separation feature. It keeps one grid and one screen angle and tints each dot with its cell's color, producing a single composite. Per-channel screens at classic angles, rosettes, and per-plate export files remain out of scope.
