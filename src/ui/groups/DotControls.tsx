import type { ColorMode, DotShape, HalftoneParams } from '../../engine/types'
import { Group } from './Group'
import { ColorInput } from '../controls/ColorInput'
import { Select } from '../controls/Select'
import { Slider } from '../controls/Slider'
import { Toggle } from '../controls/Toggle'

interface Props {
  params: HalftoneParams
  update: (patch: Partial<HalftoneParams>) => void
}

const SHAPE_OPTIONS: { value: DotShape; label: string }[] = [
  { value: 'circle', label: 'Circle' },
  { value: 'ellipse', label: 'Ellipse' },
  { value: 'square', label: 'Square' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'line', label: 'Line' },
]

const COLOR_MODE_OPTIONS: { value: ColorMode; label: string }[] = [
  { value: 'color', label: 'Color' },
  { value: 'grayscale', label: 'Grayscale (single ink)' },
]

export function DotControls({ params, update }: Props) {
  return (
    <Group title="Dots">
      <Select label="Dot shape" value={params.shape} options={SHAPE_OPTIONS} onChange={(shape) => update({ shape })} />
      <Select
        label="Color mode"
        value={params.colorMode}
        options={COLOR_MODE_OPTIONS}
        hint="Color tints each dot with its cell's average image color"
        onChange={(colorMode) => update({ colorMode })}
      />
      {params.colorMode === 'grayscale' && (
        <ColorInput label="Ink color" value={params.inkColor} onChange={(inkColor) => update({ inkColor })} />
      )}
      <Toggle
        label="Invert (negative)"
        hint="Flips dot size only; for white-ink-on-dark-garment workflows"
        checked={params.invert}
        onChange={(invert) => update({ invert })}
      />
      <Slider
        label="Min dot"
        value={params.minDotPct}
        min={0}
        max={20}
        unit="%"
        hint="Cells below this render nothing (highlight dropout)"
        onChange={(minDotPct) => update({ minDotPct })}
      />
      <Slider
        label="Max dot"
        value={params.maxDotPct}
        min={80}
        max={100}
        unit="%"
        hint="Cells above this render solid"
        onChange={(maxDotPct) => update({ maxDotPct })}
      />
      <Slider label="Dot scale" value={params.dotScalePct} min={50} max={150} unit="%" onChange={(dotScalePct) => update({ dotScalePct })} />
      <Toggle
        label="Anti-aliasing"
        hint="On for DTF; off for hard-edged screen-print positives"
        checked={params.antiAlias}
        onChange={(antiAlias) => update({ antiAlias })}
      />
    </Group>
  )
}
