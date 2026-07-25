import { useCallback, useState } from 'react'
import type { HalftoneParams } from '../engine/types'
import { DEFAULT_PARAMS, clampParams } from '../engine/params'

export interface Preset {
  name: string
  params: HalftoneParams
  builtIn?: boolean
}

const STORAGE_KEY = 'halftoner.presets'

export const BUILT_IN_PRESETS: Preset[] = [
  { name: 'DTF default', params: { ...DEFAULT_PARAMS }, builtIn: true },
  {
    // A screen-print positive is single-ink by definition.
    name: 'Screen-print 45 LPI',
    params: { ...DEFAULT_PARAMS, colorMode: 'grayscale', angleDeg: 22.5, antiAlias: false, mirror: false },
    builtIn: true,
  },
  {
    name: 'Line screen',
    params: { ...DEFAULT_PARAMS, shape: 'line', lpi: 35, angleDeg: 45 },
    builtIn: true,
  },
]

function loadStored(): Preset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Preset[]
    return parsed.map((p) => ({
      name: String(p.name),
      // A preset saved before color mode existed was single-ink when it was
      // saved, and inheriting the new color default would silently change
      // someone's deliberately-tuned setup.
      params: clampParams({
        ...DEFAULT_PARAMS,
        ...(p.params && 'colorMode' in p.params ? null : { colorMode: 'grayscale' as const }),
        ...p.params,
      }),
    }))
  } catch {
    return []
  }
}

export function usePresets() {
  const [stored, setStored] = useState<Preset[]>(loadStored)

  const persist = useCallback((next: Preset[]) => {
    setStored(next)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }, [])

  const save = useCallback(
    (name: string, params: HalftoneParams) => {
      persist([...stored.filter((p) => p.name !== name), { name, params }])
    },
    [stored, persist],
  )

  const remove = useCallback(
    (name: string) => persist(stored.filter((p) => p.name !== name)),
    [stored, persist],
  )

  return { presets: [...BUILT_IN_PRESETS, ...stored], save, remove }
}
