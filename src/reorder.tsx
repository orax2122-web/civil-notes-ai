/** Classer des vignettes en les faisant glisser, au stylet, au doigt ou à la souris. */
import type { PointerEvent } from 'react'

/** Place l'élément « from » à la position de « to ». */
export function moveTo<T>(list: T[], from: T, to: T): T[] {
  const a = list.indexOf(from), b = list.indexOf(to)
  if (a < 0 || b < 0 || a === b) return list
  const next = list.slice()
  next.splice(a, 1)
  next.splice(b, 0, from)
  return next
}

/** Poignée d'une vignette ; chaque vignette porte « data-key ». */
export function Grip({ id, name, onMove }: { id: string; name: string; onMove(from: string, to: string): void }) {
  function start(e: PointerEvent<HTMLButtonElement>) {
    const grid = e.currentTarget.closest('ol'), card = e.currentTarget.closest('li')
    if (!grid || !card) return
    e.preventDefault()
    const pointer = e.pointerId
    let x = e.clientX, y = e.clientY
    card.classList.add('dragged')
    const place = () => {
      const key = document.elementFromPoint(x, y)?.closest<HTMLElement>('li[data-key]')
      if (key && grid.contains(key) && key.dataset.key !== id) onMove(id, key.dataset.key!)
    }
    // Près d'un bord, la liste défile pour atteindre les places hors de vue.
    const scroll = setInterval(() => {
      const box = grid.getBoundingClientRect()
      const step = y < box.top + 40 ? -18 : y > box.bottom - 40 ? 18 : 0
      if (step) { grid.scrollTop += step; place() }
    }, 40)
    const move = (ev: globalThis.PointerEvent) => { if (ev.pointerId === pointer) { x = ev.clientX; y = ev.clientY; place() } }
    const end = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== pointer) return
      clearInterval(scroll)
      card.classList.remove('dragged')
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end)
    }
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  }
  return <button type="button" className="grip" aria-label={`Glisser ${name}`} onPointerDown={start}>⠿ Glisser</button>
}
