import { useEffect, useRef, useState } from 'react'
import { imageFor, onAssetReady } from './assets'
import type { ImageElement } from './model'
import { drawImage } from './render'

/** Recadrage, rotation et luminosité : la photo d'origine reste intacte. */
export function ImageEditor({ image, onApply, onCancel }: { image: ImageElement; onApply(e: ImageElement): void; onCancel(): void }) {
  const [e, setE] = useState(image)
  const [, setReady] = useState(0)
  const preview = useRef<HTMLCanvasElement>(null)
  useEffect(() => onAssetReady(() => setReady((n) => n + 1)), [])

  /** Proportions affichées après rotation et recadrage. */
  function size(el: ImageElement) {
    const img = imageFor(el.asset)
    if (!img) return { w: el.w, h: el.h }
    const side = el.rotate % 180 !== 0
    return { w: (side ? img.height : img.width) * (1 - el.crop.l - el.crop.r), h: (side ? img.width : img.height) * (1 - el.crop.t - el.crop.b) }
  }

  useEffect(() => {
    const cv = preview.current!, s = size(e), k = Math.min(360 / s.w, 300 / s.h)
    cv.width = s.w * k; cv.height = s.h * k
    drawImage(cv.getContext('2d')!, { ...e, x: 0, y: 0, w: cv.width, h: cv.height }, imageFor(e.asset))
  })

  const apply = () => {
    const s = size(e), before = size(image)
    const scale = image.w / before.w // même échelle qu'avant : le recadrage ne grossit pas la photo
    const turned = e.rotate % 180 !== image.rotate % 180
    const k = turned ? image.h / before.w : scale
    onApply({ ...e, w: s.w * k, h: s.h * k })
  }

  const crop = (label: string, key: 'l' | 't' | 'r' | 'b') => (
    <label>{label}
      <input type="range" aria-label={`Recadrer ${label.toLowerCase()}`} min={0} max={0.45} step={0.01} value={e.crop[key]} onChange={(ev) => setE({ ...e, crop: { ...e.crop, [key]: +ev.target.value } })} />
    </label>
  )
  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true">
        <h2>Retoucher la photo</h2>
        <canvas ref={preview} className="preview" />
        <button type="button" onClick={() => setE({ ...e, rotate: ((e.rotate + 90) % 360) as ImageElement['rotate'], crop: { l: e.crop.b, t: e.crop.l, r: e.crop.t, b: e.crop.r } })}>↻ Tourner de 90°</button>
        {crop('Gauche', 'l')}{crop('Droite', 'r')}{crop('Haut', 't')}{crop('Bas', 'b')}
        <label>Luminosité
          <input type="range" aria-label="Luminosité" min={0.5} max={1.8} step={0.05} value={e.brightness} onChange={(ev) => setE({ ...e, brightness: +ev.target.value })} />
        </label>
        <div className="actions">
          <button type="button" onClick={() => setE({ ...image, rotate: 0, crop: { l: 0, t: 0, r: 0, b: 0 }, brightness: 1 })}>Original</button>
          <button type="button" onClick={onCancel}>Annuler</button>
          <button type="button" className="primary" onClick={apply}>Appliquer</button>
        </div>
      </div>
    </div>
  )
}
