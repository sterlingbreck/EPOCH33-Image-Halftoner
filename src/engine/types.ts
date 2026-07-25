export type DotShape = 'circle' | 'ellipse' | 'square' | 'diamond' | 'line'

export type Dpi = 150 | 300 | 600

/** 'color' fills each dot with its cell's average image color; 'grayscale' uses inkColor. */
export type ColorMode = 'color' | 'grayscale'

export interface HalftoneParams {
  /** Print size in inches */
  widthIn: number
  heightIn: number
  dpi: Dpi
  /** Screen frequency, lines per inch */
  lpi: number
  /** Screen angle in degrees, 0–90 */
  angleDeg: number
  shape: DotShape
  colorMode: ColorMode
  /** Ink color as #rrggbb — grayscale mode only; ignored when colorMode is 'color' */
  inkColor: string
  invert: boolean
  /** Cells below this coverage % render nothing (0–20) */
  minDotPct: number
  /** Cells at/above this coverage % render solid (80–100) */
  maxDotPct: number
  /** Global linear multiplier on dot dimensions, 50–150 */
  dotScalePct: number
  /** AA on = soft alpha edges (DTF); off = strict 0/255 alpha (screen print) */
  antiAlias: boolean
  /** Horizontal flip for DTF film output */
  mirror: boolean

  // Tonal pipeline (pre-screening)
  brightness: number // −100…100
  contrast: number // −100…100
  gamma: number // 0.2–3.0
  levelsBlack: number // 0–254
  levelsWhite: number // 1–255
}

/** Subset of params that affects the tone LUT / summed-area table */
export type ToneParams = Pick<
  HalftoneParams,
  'brightness' | 'contrast' | 'gamma' | 'levelsBlack' | 'levelsWhite'
>

export interface ClipRect {
  x: number
  y: number
  w: number
  h: number
}

export interface ViewSpec {
  /** Draw scale relative to full print resolution (1 = export res) */
  scale: number
  /** Optional clip in full-resolution pixel coords (bands, inspector viewport) */
  clip?: ClipRect
}

export interface RenderStats {
  cells: number
  drawn: number
  ms: number
}

export interface SourceImage {
  /** Grayscale luminance, one byte per pixel, working resolution */
  luma: Uint8Array
  width: number
  height: number
}

/**
 * Opaque RGBA copy of the image at color-working resolution — a lower cap than
 * `SourceImage`, since per-cell color averages are far lower-frequency than the
 * luma detail that drives dot size. Already composited over white.
 */
export interface ColorSource {
  rgba: Uint8ClampedArray
  width: number
  height: number
}
