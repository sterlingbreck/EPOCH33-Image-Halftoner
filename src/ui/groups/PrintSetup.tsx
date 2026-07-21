import type { Dpi, HalftoneParams } from '../../engine/types'
import { MAX_PRINT_H_IN, MAX_PRINT_W_IN, cellSizePx } from '../../engine/params'
import type { LoadedImage } from '../../hooks/useHalftone'
import { Group } from './Group'
import { NumberField } from '../controls/NumberField'
import { Select } from '../controls/Select'
import { Slider } from '../controls/Slider'

interface Props {
  params: HalftoneParams
  image: LoadedImage
  update: (patch: Partial<HalftoneParams>) => void
}

const DPI_OPTIONS = [
  { value: 150 as Dpi, label: '150 DPI' },
  { value: 300 as Dpi, label: '300 DPI' },
  { value: 600 as Dpi, label: '600 DPI' },
]

export function PrintSetup({ params, image, update }: Props) {
  const aspect = image.height / image.width

  return (
    <Group title="Print Setup">
      <div className="grid grid-cols-2 gap-3">
        <NumberField
          label="Width (in)"
          value={params.widthIn}
          min={0.5}
          max={MAX_PRINT_W_IN}
          onChange={(w) =>
            update({
              widthIn: w,
              heightIn: Math.min(MAX_PRINT_H_IN, Math.round(w * aspect * 100) / 100),
            })
          }
        />
        <NumberField
          label="Height (in)"
          value={params.heightIn}
          min={0.5}
          max={MAX_PRINT_H_IN}
          onChange={(h) =>
            update({
              heightIn: h,
              widthIn: Math.min(MAX_PRINT_W_IN, Math.round((h / aspect) * 100) / 100),
            })
          }
        />
      </div>
      <Select label="Resolution" value={params.dpi} options={DPI_OPTIONS} onChange={(dpi) => update({ dpi })} />
      <Slider
        label="Screen frequency"
        value={params.lpi}
        min={20}
        max={85}
        unit=" LPI"
        hint={`Cell size: ${cellSizePx(params).toFixed(1)} px`}
        onChange={(lpi) => update({ lpi })}
      />
      <Slider
        label="Screen angle"
        value={params.angleDeg}
        min={0}
        max={90}
        step={0.5}
        unit="°"
        hint="22.5° or 61° minimizes moiré against mesh; 45° for the classic look"
        onChange={(angleDeg) => update({ angleDeg })}
      />
    </Group>
  )
}
