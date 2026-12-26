/** Poignée du panneau des dossiers : tirer pour élargir ou rabattre, toucher pour ouvrir ou fermer. */
import { useRef, useState } from 'react'

const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* facultatif */ } }

export interface Panel {
  open: boolean
  /** Aperçu pendant que l'on tire. */
  setOpen(value: boolean): void
  /** Choix final de l'utilisateur. */
  choose(value: boolean): void
  setWidth(value: number): void
}

/** Largeur choisie, retenue d'une fois à l'autre (0 : celle d'origine). */
export function useWidth(key: string) {
  const [width, setWidth] = useState(() => Number(read(key)) || 0)
  return { key, width, setWidth }
}

export function useSidePanel() {
  const [open, setOpen] = useState(() => (innerWidth > 900 ? read('cn:panel') !== 'false' : false))
  const size = useWidth('cn:panelWidth')
  const choose = (value: boolean) => { setOpen(value); keep('cn:panel', String(value)) }
  return { open, setOpen, choose, ...size }
}

interface Props { panel: Panel & { key: string }; min: number; label: string }

export function Grip({ panel, min, label }: Props) {
  const drag = useRef<{ left: number; from: number; moved: boolean; width: number } | null>(null)
  const down = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { left: e.currentTarget.parentElement!.getBoundingClientRect().left, from: e.clientX, moved: false, width: 0 }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || (!d.moved && Math.abs(e.clientX - d.from) < 8)) return
    d.moved = true
    d.width = Math.max(0, Math.min(e.clientX - d.left - 8, Math.min(520, innerWidth * 0.6)))
    panel.setOpen(d.width > 40)
    panel.setWidth(Math.max(60, d.width))
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved) return panel.choose(!panel.open)
    // Rabattu : la largeur d'avant est conservée pour la prochaine ouverture.
    if (d.width < min - 50) { panel.setWidth(Number(read(panel.key)) || 0); return panel.choose(false) }
    const width = Math.round(Math.max(min, d.width))
    panel.setWidth(width); keep(panel.key, String(width)); panel.choose(true)
  }
  return (
    <button className="side-grip" aria-label={`${panel.open ? 'Rabattre' : 'Tirer'} ${label}`} aria-expanded={panel.open}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onClick={(e) => { if (e.detail === 0) panel.choose(!panel.open) }}><span aria-hidden="true" /></button>
  )
}
