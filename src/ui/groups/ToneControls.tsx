import type { HalftoneParams } from '../../engine/types'
import { Group } from './Group'
import { Slider } from '../controls/Slider'

interface Props {
  params: HalftoneParams
  update: (patch: Partial<HalftoneParams>) => void
}

export function ToneControls({ params, update }: Props) {
  return (
    <Group title="Tone">
      <Slider label="Brightness" value={params.brightness} min={-100} max={100} onChange={(brightness) => update({ brightness })} />
      <Slider label="Contrast" value={params.contrast} min={-100} max={100} onChange={(contrast) => update({ contrast })} />
      <Slider label="Gamma" value={params.gamma} min={0.2} max={3} step={0.05} onChange={(gamma) => update({ gamma })} />
      <Slider label="Black point" value={params.levelsBlack} min={0} max={254} onChange={(levelsBlack) => update({ levelsBlack })} />
      <Slider label="White point" value={params.levelsWhite} min={1} max={255} onChange={(levelsWhite) => update({ levelsWhite })} />
    </Group>
  )
}
