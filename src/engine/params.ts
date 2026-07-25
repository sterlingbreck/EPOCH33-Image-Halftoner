import type { ColorMode, Dpi, DotShape, HalftoneParams } from './types'

export const MAX_PRINT_W_IN = 16
export const MAX_PRINT_H_IN = 20

export const DEFAULT_PARAMS: HalftoneParams = {
  widthIn: 12,
  heightIn: 12,
  dpi: 300,
  lpi: 45,
  angleDeg: 22.5,
  shape: 'circle',
  colorMode: 'color',
  inkColor: '#000000',
  invert: false,
  minDotPct: 5,
  maxDotPct: 95,
  dotScalePct: 100,
  antiAlias: true, // DTF-first default
  mirror: false,
  brightness: 0,
  contrast: 0,
  gamma: 1,
  levelsBlack: 0,
  levelsWhite: 255,
}

export const cellSizePx = (p: Pick<HalftoneParams, 'dpi' | 'lpi'>): number => p.dpi / p.lpi

export const outputPx = (
  p: Pick<HalftoneParams, 'widthIn' | 'heightIn' | 'dpi'>,
): { w: number; h: number } => ({
  w: Math.round(p.widthIn * p.dpi),
  h: Math.round(p.heightIn * p.dpi),
})

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/** Fit a print size to the image aspect ratio within the max print area. */
export function fitPrintSize(
  imgW: number,
  imgH: number,
  maxW = MAX_PRINT_W_IN,
  maxH = MAX_PRINT_H_IN,
): { widthIn: number; heightIn: number } {
  const scale = Math.min(maxW / imgW, maxH / imgH)
  const round = (v: number) => Math.round(v * 100) / 100
  return { widthIn: round(imgW * scale), heightIn: round(imgH * scale) }
}

const DPI_VALUES: Dpi[] = [150, 300, 600]
const SHAPES: DotShape[] = ['circle', 'ellipse', 'square', 'diamond', 'line']
const COLOR_MODES: ColorMode[] = ['color', 'grayscale']

/** Clamp every field to its legal range; invalid values fall back to defaults. */
export function clampParams(p: HalftoneParams): HalftoneParams {
  const black = clamp(Math.round(p.levelsBlack), 0, 254)
  return {
    widthIn: clamp(p.widthIn, 0.5, MAX_PRINT_W_IN),
    heightIn: clamp(p.heightIn, 0.5, MAX_PRINT_H_IN),
    dpi: DPI_VALUES.includes(p.dpi) ? p.dpi : DEFAULT_PARAMS.dpi,
    lpi: clamp(p.lpi, 20, 85),
    angleDeg: clamp(p.angleDeg, 0, 90),
    shape: SHAPES.includes(p.shape) ? p.shape : DEFAULT_PARAMS.shape,
    colorMode: COLOR_MODES.includes(p.colorMode) ? p.colorMode : DEFAULT_PARAMS.colorMode,
    inkColor: /^#[0-9a-fA-F]{6}$/.test(p.inkColor) ? p.inkColor.toLowerCase() : '#000000',
    invert: !!p.invert,
    minDotPct: clamp(p.minDotPct, 0, 20),
    maxDotPct: clamp(p.maxDotPct, 80, 100),
    dotScalePct: clamp(p.dotScalePct, 50, 150),
    antiAlias: !!p.antiAlias,
    mirror: !!p.mirror,
    brightness: clamp(p.brightness, -100, 100),
    contrast: clamp(p.contrast, -100, 100),
    gamma: clamp(p.gamma, 0.2, 3),
    levelsBlack: black,
    levelsWhite: clamp(Math.round(p.levelsWhite), black + 1, 255),
  }
}

// --- URL-hash serialization -------------------------------------------------
// Compact k=v pairs, only for fields that differ from defaults.

const HASH_KEYS: Record<string, keyof HalftoneParams> = {
  w: 'widthIn',
  h: 'heightIn',
  dpi: 'dpi',
  lpi: 'lpi',
  ang: 'angleDeg',
  shape: 'shape',
  cm: 'colorMode',
  ink: 'inkColor',
  inv: 'invert',
  min: 'minDotPct',
  max: 'maxDotPct',
  scale: 'dotScalePct',
  aa: 'antiAlias',
  mir: 'mirror',
  br: 'brightness',
  con: 'contrast',
  gam: 'gamma',
  lb: 'levelsBlack',
  lw: 'levelsWhite',
}

export function serializeParams(p: HalftoneParams): string {
  const parts: string[] = []
  for (const [key, field] of Object.entries(HASH_KEYS)) {
    if (field === 'colorMode') continue // always emitted below, default or not
    const value = p[field]
    if (value === DEFAULT_PARAMS[field]) continue
    const encoded =
      typeof value === 'boolean' ? (value ? '1' : '0') : String(value).replace('#', '')
    parts.push(`${key}=${encoded}`)
  }
  // Color mode is the one field we spell out even at its default, so that a
  // link written before color mode existed stays distinguishable from one that
  // deliberately chose color — see parseParams. An all-defaults hash is still ''.
  if (parts.length > 0 || p.colorMode !== DEFAULT_PARAMS.colorMode) {
    parts.unshift(`cm=${p.colorMode}`)
  }
  return parts.join('&')
}

export function parseParams(hash: string): HalftoneParams {
  const p = { ...DEFAULT_PARAMS } as unknown as Record<string, unknown>
  let recognized = 0
  let sawColorMode = false
  for (const pair of hash.replace(/^#/, '').split('&')) {
    const eq = pair.indexOf('=')
    if (eq < 0) continue
    const field = HASH_KEYS[pair.slice(0, eq)]
    if (!field) continue
    recognized++
    if (field === 'colorMode') sawColorMode = true
    const raw = pair.slice(eq + 1)
    const current = DEFAULT_PARAMS[field]
    if (typeof current === 'boolean') {
      p[field] = raw === '1'
    } else if (typeof current === 'number') {
      const n = Number(raw)
      if (Number.isFinite(n)) p[field] = n
    } else if (field === 'inkColor') {
      p[field] = `#${raw}`
    } else {
      p[field] = raw
    }
  }
  // A hash that carries real settings but no `cm` predates color mode, and back
  // then every render was single-ink. Recoloring someone's saved screen-print
  // positive link would be a silent, invisible regression.
  if (recognized > 0 && !sawColorMode) p.colorMode = 'grayscale'
  return clampParams(p as unknown as HalftoneParams)
}
