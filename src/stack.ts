/** Les pages d'un document les unes sous les autres, comme dans les logiciels de notes. Unités : celles de la feuille. */
import { MM, type Page } from './model'

export const GAP = 14

export interface Sheet { top: number; left: number; width: number; height: number }

/** Place de chaque page par rapport à la page « anchor », centrées les unes sur les autres. */
export function stackLayout(pages: Page[], anchor: number): Sheet[] {
  const tops: number[] = []
  let y = 0
  for (const p of pages) { tops.push(y); y += p.paper.height * MM + GAP }
  const base = tops[anchor] ?? 0, width = (pages[anchor]?.paper.width ?? 0) * MM
  return pages.map((p, i) => ({ top: tops[i] - base, left: (width - p.paper.width * MM) / 2, width: p.paper.width * MM, height: p.paper.height * MM }))
}

/** Première et dernière pages touchant la bande [from, to]. */
export function visible(sheets: Sheet[], from: number, to: number): [number, number] {
  let low = 0, high = sheets.length - 1
  while (low < high) { const mid = (low + high) >> 1; if (sheets[mid].top + sheets[mid].height <= from) low = mid + 1; else high = mid }
  let last = low
  while (last + 1 < sheets.length && sheets[last + 1].top < to) last++
  return [low, last]
}

/** Page située à la hauteur y (la plus proche dans un intervalle). */
export function pageAt(sheets: Sheet[], y: number): number {
  const [first] = visible(sheets, y, y)
  const before = sheets[first - 1]
  return before && y < sheets[first].top && y - (before.top + before.height) < sheets[first].top - y ? first - 1 : first
}

/** Borne le déplacement de la feuille (pixels d'écran) : on ne perd jamais le document hors de l'écran. */
export function clampView(view: { s: number; x: number; y: number }, sheets: Sheet[], anchor: number, width: number, height: number) {
  const { s } = view, page = sheets[anchor], first = sheets[0], last = sheets[sheets.length - 1]
  const x = page.width * s <= width ? (width - page.width * s) / 2 : Math.min(12, Math.max(width - page.width * s - 12, view.x))
  const highest = 12 - first.top * s, lowest = Math.min(highest, height - 12 - (last.top + last.height) * s)
  return { s, x, y: Math.min(highest, Math.max(lowest, view.y)) }
}
