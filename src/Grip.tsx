/** Poignée du panneau des dossiers : tirer pour élargir ou rabattre, toucher pour ouvrir ou fermer. */
import { useRef, useState } from 'react'

const MIN = 180, CLOSE_UNDER = 130
const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* facultatif */ } }

export function useSidePanel() {
  const [open, setOpen] = useState(() => (innerWidth > 900 ? read('cn:panel') !== 'false' : false))
  const [width, setWidth] = useState(() => Number(read('cn:panelWidth')) || 0)
  /** Choix de l'utilisateur, retenu d'une fois à l'autre. */
  const choose = (value: boolean) => { setOpen(value); keep('cn:panel', String(value)) }
  return { open, setOpen, choose, width, setWidth }
}

export function Grip({ panel }: { panel: ReturnType<typeof useSidePanel> }) {
  const drag = useRef<{ left: number; from: number; moved: boolean; width: number } | null>(null)
  const down = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { left: e.currentTarget.parentElement!.getBoundingClientRect().left, from: e.clientX, moved: false, width: 0 }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || (!d.moved && Math.abs(e.clientX - d.from) < 8)) return
    d.moved = true
    d.width = Math.max(0, Math.min(e.clientX - d.left - 8, Math.min(520, innerWidth * 0.75)))
    panel.setOpen(d.width > 40)
    panel.setWidth(Math.max(60, d.width))
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved) return panel.choose(!panel.open)
    const stored = Number(read('cn:panelWidth')) || 0
    // Rabattu : la largeur d'avant est conservée pour la prochaine ouverture.
    if (d.width < CLOSE_UNDER) { panel.setWidth(stored); return panel.choose(false) }
    const width = Math.round(Math.max(MIN, d.width))
    panel.setWidth(width); keep('cn:panelWidth', String(width)); panel.choose(true)
  }
  return (
    <button className="side-grip" aria-label={panel.open ? 'Rabattre les dossiers' : 'Tirer les dossiers'} aria-expanded={panel.open}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onClick={(e) => { if (e.detail === 0) panel.choose(!panel.open) }}><span aria-hidden="true" /></button>
  )
}
