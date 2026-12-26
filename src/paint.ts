/** Ne redessiner que la partie de la feuille qui change : indispensable sur une page chargée. */
import type { Element } from './model'

export type Box = [number, number, number, number]

const boxes = new WeakMap<Element, Box>()
/** Rectangle qui contient sûrement tout le dessin d'un élément (volontairement un peu large). */
export function elementBox(e: Element): Box {
  let box = boxes.get(e)
  if (box) return box
  if (e.type === 'stroke' || e.type === 'shape') {
    // Une ellipse est définie par deux coins, comme un rectangle : ses points suffisent.
    const pad = e.size * 1.5 + 2
    box = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [x, y] of e.pts) box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)]
    box = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad]
  } else if (e.type === 'text') {
    const lines = e.text.split('\n')
    box = [e.x - e.size, e.y - e.size, e.x + (Math.max(...lines.map((l) => l.length)) + 2) * e.size, e.y + (lines.length + 1) * e.size * 1.3]
  } else if (e.type === 'comment') box = [e.x - 4, e.y - 4, e.x + e.size + 4, e.y + e.size + 4]
  // La marge d'un post-it couvre son ombre.
  else if (e.type === 'note') box = [e.x - 16, e.y - 16, e.x + e.w + 16, e.y + e.h + 16]
  else box = [e.x - 2, e.y - 2, e.x + e.w + 2, e.y + e.h + 2]
  boxes.set(e, box)
  return box
}

export const overlaps = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1]

/** Ce qui sépare deux états d'une page : rien, une zone à refaire, ou tout (ordre modifié). */
export function changedArea(before: Element[], after: Element[]): 'none' | 'all' | Box {
  if (before === after) return 'none'
  const old = new Set(before), now = new Set(after)
  const kept = before.filter((e) => now.has(e)), still = after.filter((e) => old.has(e))
  if (kept.length !== still.length || kept.some((e, i) => e !== still[i])) return 'all'
  let area: Box | null = null
  for (const e of [...before.filter((x) => !now.has(x)), ...after.filter((x) => !old.has(x))]) {
    const b = elementBox(e)
    area = area ? [Math.min(area[0], b[0]), Math.min(area[1], b[1]), Math.max(area[2], b[2]), Math.max(area[3], b[3])] : [...b]
  }
  return area ?? 'none'
}
