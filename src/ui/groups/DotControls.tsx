import type { DotShape, HalftoneParams } from '../../engine/types'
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

export function DotControls({ params, update }: Props) {
  return (
    <Group title="Dots">
      <Select label="Dot shape" value={params.shape} options={SHAPE_OPTIONS} onChange={(shape) => update({ shape })} />
      <ColorInput label="Ink color" value={params.inkColor} onChange={(inkColor) => update({ inkColor })} />
      <Toggle
        label="Invert (negative)"
        hint="For white-ink-on-dark-garment workflows"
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
